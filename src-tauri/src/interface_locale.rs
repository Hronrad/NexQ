//! Locale for desktop chrome. Recognition and transcript translation use their own settings.

use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::AppHandle;
use tauri_plugin_store::StoreExt;

pub(crate) const KEY: &str = "interfaceLanguage";
pub(crate) const EVENT: &str = "interface-language-changed";
const STORE_FILE: &str = "config.json";
static CHINESE: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize)]
pub enum InterfaceLanguage {
    #[default]
    #[serde(rename = "system")]
    System,
    #[serde(rename = "en")]
    English,
    #[serde(rename = "zh-CN")]
    SimplifiedChinese,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub enum InterfaceLocale {
    #[serde(rename = "en")]
    English,
    #[serde(rename = "zh-CN")]
    SimplifiedChinese,
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct InterfaceLanguageState {
    pub preference: InterfaceLanguage,
    pub locale: InterfaceLocale,
}

fn resolve_system_locale(locale: Option<&str>) -> InterfaceLocale {
    let Some(locale) = locale else {
        return InterfaceLocale::English;
    };
    let normalized = locale
        .split(['.', '@'])
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    let parts: Vec<_> = normalized.split(['-', '_']).collect();
    if parts.first() != Some(&"zh") || parts.contains(&"hant") {
        return InterfaceLocale::English;
    }
    if parts.len() == 1 || parts.contains(&"hans") || parts.contains(&"cn") || parts.contains(&"sg") {
        InterfaceLocale::SimplifiedChinese
    } else {
        InterfaceLocale::English
    }
}

fn state_for(preference: InterfaceLanguage) -> InterfaceLanguageState {
    let locale = match preference {
        InterfaceLanguage::System => resolve_system_locale(tauri_plugin_os::locale().as_deref()),
        InterfaceLanguage::English => InterfaceLocale::English,
        InterfaceLanguage::SimplifiedChinese => InterfaceLocale::SimplifiedChinese,
    };
    InterfaceLanguageState { preference, locale }
}

pub(crate) fn saved_state(app: &AppHandle) -> Result<InterfaceLanguageState, String> {
    let store = app.store(STORE_FILE).map_err(|e| e.to_string())?;
    let preference = store
        .get(KEY)
        .and_then(|value| serde_json::from_value(value).ok())
        .unwrap_or_default();
    Ok(state_for(preference))
}

pub(crate) fn save(app: &AppHandle, preference: InterfaceLanguage) -> Result<InterfaceLanguageState, String> {
    let store = app.store(STORE_FILE).map_err(|e| e.to_string())?;
    let previous = store.get(KEY);
    store.set(KEY, serde_json::to_value(preference).map_err(|e| e.to_string())?);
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

pub(crate) fn set_current(locale: InterfaceLocale) {
    CHINESE.store(locale == InterfaceLocale::SimplifiedChinese, Ordering::Relaxed);
}

pub(crate) fn is_chinese() -> bool {
    CHINESE.load(Ordering::Relaxed)
}

pub(crate) fn text<'a>(english: &'a str, chinese: &'a str) -> &'a str {
    if is_chinese() {
        chinese
    } else {
        english
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn follows_system_without_using_simplified_for_traditional_chinese() {
        use InterfaceLocale::*;
        for locale in ["zh", "zh_CN.UTF-8", "zh-SG", "zh-Hans-HK"] {
            assert_eq!(
                resolve_system_locale(Some(locale)),
                SimplifiedChinese,
                "{locale}"
            );
        }
        for locale in [
            "zh-Hant", "zh-Hant-CN", "zh-HK", "zh_TW.UTF-8", "zh-MO", "de-DE", "en-US",
        ] {
            assert_eq!(resolve_system_locale(Some(locale)), English, "{locale}");
        }
        assert_eq!(resolve_system_locale(None), English);
    }
}
