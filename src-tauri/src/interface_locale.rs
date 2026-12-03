//! Locale for desktop chrome. Recognition and transcript translation use their own settings.

use icu_locale_core::Locale;
use serde::{de, Deserialize, Deserializer, Serialize, Serializer};
use serde_json::Value;
use std::{
    collections::{BTreeMap, HashMap},
    sync::{OnceLock, RwLock},
};
use tauri::{AppHandle, Manager};
use tauri_plugin_store::StoreExt;

const KEY: &str = "interfaceLanguage";
const LEGACY_KEY: &str = "uiLanguage";
pub(crate) const EVENT: &str = "interface-language-changed";
const STORE_FILE: &str = "config.json";
const ENGLISH: InterfaceLocale = InterfaceLocale("en");
static CURRENT: RwLock<InterfaceLocale> = RwLock::new(ENGLISH);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(transparent)]
pub struct InterfaceLocale(&'static str);

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum InterfaceLanguage {
    #[default]
    System,
    Selected(InterfaceLocale),
}

impl InterfaceLanguage {
    fn parse(value: &str) -> Option<Self> {
        if value == "system" {
            return Some(Self::System);
        }
        supported_locales()
            .get_key_value(value)
            .map(|(&id, _)| Self::Selected(InterfaceLocale(id)))
    }

    fn as_str(self) -> &'static str {
        match self {
            Self::System => "system",
            Self::Selected(locale) => locale.0,
        }
    }
}

impl<'de> Deserialize<'de> for InterfaceLanguage {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        Self::parse(&value).ok_or_else(|| de::Error::custom("Unsupported interface language"))
    }
}

impl Serialize for InterfaceLanguage {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(self.as_str())
    }
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct InterfaceLanguageState {
    pub preference: InterfaceLanguage,
    pub locale: InterfaceLocale,
}

#[derive(Deserialize)]
struct LocaleEntry<'a> {
    language: &'a str,
    script: Option<&'a str>,
    #[serde(default, borrow)]
    regions: Vec<&'a str>,
}

fn supported_locales() -> &'static BTreeMap<&'static str, LocaleEntry<'static>> {
    static SUPPORTED: OnceLock<BTreeMap<&'static str, LocaleEntry<'static>>> = OnceLock::new();
    SUPPORTED.get_or_init(|| {
        serde_json::from_str(include_str!("../../src/i18n/locales.json"))
            .expect("Invalid supported interface language manifest")
    })
}

pub(crate) fn resolve_system_locale(value: Option<&str>) -> InterfaceLocale {
    let Some(value) = value else {
        return ENGLISH;
    };
    // Normalize POSIX forms such as de_AT.UTF-8 before ICU parses the language tag.
    let base = value.trim().split(['.', '@']).next().unwrap_or_default();
    let Ok(locale) = base.replace('_', "-").parse::<Locale>() else {
        return ENGLISH;
    };
    let locale = locale.id;
    let supported = supported_locales();
    if let Some((&id, _)) = supported.get_key_value(locale.to_string().as_str()) {
        return InterfaceLocale(id);
    }
    let language = locale.language.as_str();
    let script = locale.script.as_ref().map(|script| script.as_str());
    let region = locale.region.as_ref().map(|region| region.as_str());

    supported
        .iter()
        .find(|(_, entry)| {
            if entry.language != language {
                return false;
            }
            if let (Some(wanted), Some(candidate)) = (script, entry.script) {
                return candidate == wanted;
            }
            if let Some(wanted_region) = region {
                return entry.regions.is_empty() || entry.regions.contains(&wanted_region);
            }
            true
        })
        .map_or(ENGLISH, |(&id, _)| InterfaceLocale(id))
}

fn state_for(preference: InterfaceLanguage) -> InterfaceLanguageState {
    let locale = match preference {
        InterfaceLanguage::System => resolve_system_locale(tauri_plugin_os::locale().as_deref()),
        InterfaceLanguage::Selected(locale) => locale,
    };
    InterfaceLanguageState {
        preference,
        locale,
    }
}

/// Preserve the Russian fork's explicit choice when upgrading an existing installation.
fn read_preference(current: Option<&Value>, legacy: Option<&Value>) -> (InterfaceLanguage, bool) {
    if let Some(preference) = current
        .and_then(Value::as_str)
        .and_then(InterfaceLanguage::parse)
    {
        return (preference, false);
    }
    let legacy = legacy
        .and_then(Value::as_str)
        .filter(|value| matches!(*value, "en" | "ru"))
        .and_then(InterfaceLanguage::parse);
    legacy.map_or((InterfaceLanguage::System, false), |preference| {
        (preference, true)
    })
}

pub(crate) fn saved_state(app: &AppHandle) -> Result<InterfaceLanguageState, String> {
    let store = app.store(STORE_FILE).map_err(|e| e.to_string())?;
    let (preference, _) = read_preference(store.get(KEY).as_ref(), store.get(LEGACY_KEY).as_ref());
    Ok(state_for(preference))
}

pub(crate) fn save(
    app: &AppHandle,
    preference: InterfaceLanguage,
) -> Result<InterfaceLanguageState, String> {
    let store = app.store(STORE_FILE).map_err(|e| e.to_string())?;
    let previous = store.get(KEY);
    store.set(KEY, preference.as_str());
    if let Err(error) = store.save() {
        if let Some(previous) = previous {
            store.set(KEY, previous);
        } else {
            store.delete(KEY);
        }
        return Err(error.to_string());
    }
    Ok(state_for(preference))
}

/// Run before frontend commands can write preferences.
pub(crate) fn initialize(app: &AppHandle) {
    let (preference, migrate) = app
        .store(STORE_FILE)
        .map(|store| read_preference(store.get(KEY).as_ref(), store.get(LEGACY_KEY).as_ref()))
        .unwrap_or_default();
    if migrate {
        if let Err(error) = save(app, preference) {
            log::warn!("Could not migrate the interface language preference: {error}");
        }
    }
    set_current(state_for(preference).locale);
    update_window_titles(app);
}

pub(crate) fn set_current(locale: InterfaceLocale) {
    *CURRENT
        .write()
        .unwrap_or_else(|poison| poison.into_inner()) = locale;
}

pub(crate) fn current() -> InterfaceLocale {
    *CURRENT.read().unwrap_or_else(|poison| poison.into_inner())
}

type Catalogs = HashMap<String, HashMap<String, String>>;

fn catalogs() -> &'static Catalogs {
    static MESSAGES: OnceLock<Catalogs> = OnceLock::new();
    MESSAGES.get_or_init(|| {
        serde_json::from_str(include_str!("interface_messages.json"))
            .expect("Invalid native interface language catalog")
    })
}

pub(crate) fn translate(locale: InterfaceLocale, key: &str) -> &str {
    let entries = catalogs();
    entries
        .get(locale.0)
        .and_then(|catalog| catalog.get(key))
        .or_else(|| entries.get(ENGLISH.0).and_then(|catalog| catalog.get(key)))
        .map_or(key, String::as_str)
}

pub(crate) fn text(key: &str) -> &str {
    translate(current(), key)
}

pub(crate) fn update_window_titles(app: &AppHandle) {
    let locale = current();
    for (label, key) in [
        ("overlay", "window.overlay"),
        (
            crate::meeting_detect::PROMPT_WINDOW,
            "window.meeting_detected",
        ),
    ] {
        if let Some(window) = app.get_webview_window(label) {
            let _ = window.set_title(translate(locale, key));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn follows_system_language_and_respects_chinese_script() {
        for (system, expected) in [
            ("zh", "zh-CN"),
            ("zh_CN.UTF-8", "zh-CN"),
            ("zh-SG", "zh-CN"),
            ("zh-Hans-HK", "zh-CN"),
            ("zh-Hans-u-nu-latn", "zh-CN"),
            ("zh-Hant", "en"),
            ("zh-Hant-CN", "en"),
            ("zh-HK", "en"),
            ("zh_TW.UTF-8", "en"),
            ("zh-MO", "en"),
            ("de-CH", "de"),
            ("de_AT.UTF-8", "de"),
            ("de_DE.UTF-8@euro", "de"),
            ("ru_RU.UTF-8", "ru"),
            ("ru-KZ", "ru"),
            ("ru-RU-u-nu-latn", "ru"),
            ("ru-not-a-locale", "en"),
            ("en-US", "en"),
            ("fr-CA", "en"),
        ] {
            assert_eq!(
                resolve_system_locale(Some(system)),
                InterfaceLocale(expected),
                "{system}"
            );
        }
        assert_eq!(resolve_system_locale(None), ENGLISH);
    }

    #[test]
    fn recognizes_the_old_preference_only_when_the_new_choice_is_missing_or_invalid() {
        let ru = json!("ru");
        let de = json!("de");
        let system = json!("system");
        let invalid = json!(17);
        let russian = InterfaceLanguage::Selected(InterfaceLocale("ru"));
        let german = InterfaceLanguage::Selected(InterfaceLocale("de"));
        assert_eq!(read_preference(None, Some(&ru)), (russian, true));
        assert_eq!(read_preference(Some(&invalid), Some(&ru)), (russian, true));
        assert_eq!(read_preference(Some(&de), Some(&ru)), (german, false));
        assert_eq!(
            read_preference(Some(&system), Some(&ru)),
            (InterfaceLanguage::System, false)
        );
        assert_eq!(
            read_preference(None, Some(&invalid)),
            (InterfaceLanguage::System, false)
        );
    }

    #[test]
    fn wire_values_stay_strings_and_follow_manifest() {
        for &id in supported_locales().keys() {
            let preference: InterfaceLanguage = serde_json::from_value(json!(id)).unwrap();
            assert_eq!(
                preference,
                InterfaceLanguage::Selected(InterfaceLocale(id))
            );
            assert_eq!(
                serde_json::to_value(state_for(preference)).unwrap(),
                json!({"preference": id, "locale": id})
            );
        }
        assert!(serde_json::from_value::<InterfaceLanguage>(json!("fr")).is_err());
    }

    #[test]
    fn native_catalogs_use_english_for_unknown_locales() {
        assert_eq!(translate(InterfaceLocale("de"), "tray.quit"), "NexQ beenden");
        assert_eq!(translate(InterfaceLocale("ru"), "tray.quit"), "Выйти из NexQ");
        assert_eq!(translate(InterfaceLocale("xx"), "tray.quit"), "Quit NexQ");
    }
}
