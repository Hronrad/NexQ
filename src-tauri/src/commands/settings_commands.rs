use crate::interface_locale::{self, InterfaceLanguage, InterfaceLanguageState};
use tauri::{command, AppHandle, Emitter, Manager};
use tauri_plugin_store::StoreExt;

const STORE_FILE: &str = "config.json";
static LANGUAGE_CHANGE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

#[command]
pub async fn get_config(key: String, app: AppHandle) -> Result<Option<String>, String> {
    let store = app
        .store(STORE_FILE)
        .map_err(|e| format!("Failed to open config store: {}", e))?;

    let value = store.get(&key);

    match value {
        Some(val) => {
            // Return the JSON value as a string
            let s = serde_json::to_string(&val)
                .map_err(|e| format!("Failed to serialize config value: {}", e))?;
            Ok(Some(s))
        }
        None => Ok(None),
    }
}

#[command]
pub async fn set_config(key: String, value: String, app: AppHandle) -> Result<(), String> {
    let store = app
        .store(STORE_FILE)
        .map_err(|e| format!("Failed to open config store: {}", e))?;

    // Parse the value as a JSON value so it's stored properly
    let json_value: serde_json::Value = serde_json::from_str(&value).unwrap_or_else(|_| {
        // If it's not valid JSON, store as a plain string
        serde_json::Value::String(value.clone())
    });

    store.set(key, json_value);

    Ok(())
}

/// The settings files that could not be read at start and what was done
/// (see `store_guard`). Returned once: the UI shows it and it is cleared.
#[tauri::command]
pub fn take_store_recovery(state: tauri::State<'_, crate::state::AppState>) -> Vec<crate::store_guard::StoreRecovery> {
    state.store_findings.lock().map(|mut f| std::mem::take(&mut *f)).unwrap_or_default()
}

#[command]
pub fn get_interface_language(app: AppHandle) -> Result<InterfaceLanguageState, String> {
    interface_locale::saved_state(&app)
}

#[command]
pub async fn set_interface_language(
    app: AppHandle,
    preference: InterfaceLanguage,
) -> Result<InterfaceLanguageState, String> {
    // Tray commands can wait for the main thread. Serialize on a worker so
    // an active meeting's tray updates can still complete.
    let _change = LANGUAGE_CHANGE.lock().await;
    let state = interface_locale::save(&app, preference)?;
    interface_locale::set_current(state.locale);
    if let Some(overlay) = app.get_webview_window("overlay") {
        let _ = overlay.set_title(interface_locale::text("NexQ Overlay", "NexQ 悬浮窗"));
    }
    super::tray_commands::refresh_language(&app);
    if let Err(error) = app.emit(interface_locale::EVENT, state) {
        log::warn!("Could not notify windows of the interface language change: {error}");
    }
    Ok(state)
}
