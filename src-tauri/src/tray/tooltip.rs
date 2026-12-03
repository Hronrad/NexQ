use crate::interface_locale::{current, translate, InterfaceLocale};
use std::time::Instant;

/// Format elapsed time as "MM:SS" or "H:MM:SS".
pub fn format_elapsed(start: Instant) -> String {
    let secs = start.elapsed().as_secs();
    let h = secs / 3600;
    let m = (secs % 3600) / 60;
    let s = secs % 60;
    if h > 0 {
        format!("{}:{:02}:{:02}", h, m, s)
    } else {
        format!("{:02}:{:02}", m, s)
    }
}

/// Build tooltip text based on current state.
pub fn build_tooltip(
    state: super::TrayState,
    meeting_start: Option<Instant>,
    is_muted: bool,
    custom_text: Option<&str>,
) -> String {
    build_tooltip_for(current(), state, meeting_start, is_muted, custom_text)
}

fn build_tooltip_for(
    locale: InterfaceLocale,
    state: super::TrayState,
    meeting_start: Option<Instant>,
    is_muted: bool,
    custom_text: Option<&str>,
) -> String {
    use super::TrayState;

    let elapsed = || meeting_start.map_or_else(|| "00:00".to_string(), format_elapsed);
    let message = |key| translate(locale, key);
    match state {
        TrayState::Idle => match custom_text {
            Some(detail) => message("tray.tip.idle_detail").replace("{detail}", detail),
            None => message("tray.tip.idle").into(),
        },
        TrayState::Muted => message("tray.tip.muted").replace("{elapsed}", &elapsed()),
        TrayState::Recording if is_muted => {
            message("tray.tip.muted").replace("{elapsed}", &elapsed())
        }
        TrayState::Recording => message("tray.tip.recording").replace("{elapsed}", &elapsed()),
        TrayState::Stealth => message("tray.tip.overlay_hidden").replace("{elapsed}", &elapsed()),
        TrayState::AiProcessing => message("tray.tip.processing").into(),
        TrayState::Indexing => match custom_text {
            Some(detail) => message("tray.tip.indexing_detail").replace("{detail}", detail),
            None => message("tray.tip.indexing").into(),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{interface_locale::resolve_system_locale, tray::TrayState};

    #[test]
    fn native_tooltip_preserves_custom_text_and_localizes_the_recording_state() {
        let ru = resolve_system_locale(Some("ru"));
        let de = resolve_system_locale(Some("de"));
        assert_eq!(
            build_tooltip_for(ru, TrayState::Idle, None, false, Some("User {detail}")),
            "NexQ — Ожидание · User {detail}"
        );
        assert_eq!(
            build_tooltip_for(de, TrayState::Recording, None, true, None),
            "NexQ — Aufnahme läuft (Mikrofon stumm) · 00:00 vergangen"
        );
    }
}
