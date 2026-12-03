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
    use super::TrayState;
    use crate::interface_locale::is_chinese;

    if is_chinese() {
        let elapsed = || meeting_start.map(format_elapsed).unwrap_or_else(|| "00:00".into());
        return match state {
            TrayState::Idle => match custom_text {
                Some(detail) => format!("NexQ — 待机 · {detail}"),
                None => "NexQ — 待机".into(),
            },
            TrayState::Muted => format!("NexQ — 会议进行中（麦克风已静音）· 已持续 {}", elapsed()),
            TrayState::Recording if is_muted => format!("NexQ — 会议进行中（麦克风已静音）· 已持续 {}", elapsed()),
            TrayState::Recording => format!("NexQ — 会议进行中 · 已持续 {}", elapsed()),
            TrayState::Stealth => format!("NexQ — 会议进行中（悬浮窗已隐藏）· 已持续 {}", elapsed()),
            TrayState::AiProcessing => "NexQ — AI 正在处理…".into(),
            TrayState::Indexing => match custom_text {
                Some(detail) => format!("NexQ — {detail}"),
                None => "NexQ — 正在为文件建立索引…".into(),
            },
        };
    }

    match state {
        TrayState::Idle => {
            if let Some(text) = custom_text {
                format!("NexQ — Idle · {}", text)
            } else {
                "NexQ — Idle".to_string()
            }
        }
        TrayState::Recording => {
            let elapsed = meeting_start
                .map(|s| format_elapsed(s))
                .unwrap_or_else(|| "00:00".to_string());
            if is_muted {
                format!("NexQ — Recording (Mic Muted) · {} elapsed", elapsed)
            } else {
                format!("NexQ — Recording · {} elapsed", elapsed)
            }
        }
        TrayState::Muted => {
            let elapsed = meeting_start
                .map(|s| format_elapsed(s))
                .unwrap_or_else(|| "00:00".to_string());
            format!("NexQ — Recording (Mic Muted) · {} elapsed", elapsed)
        }
        TrayState::Stealth => {
            let elapsed = meeting_start
                .map(|s| format_elapsed(s))
                .unwrap_or_else(|| "00:00".to_string());
            format!("NexQ — Recording (Overlay Hidden) · {} elapsed", elapsed)
        }
        TrayState::AiProcessing => "NexQ — AI Processing...".to_string(),
        TrayState::Indexing => {
            if let Some(text) = custom_text {
                format!("NexQ — {}", text)
            } else {
                "NexQ — Indexing files...".to_string()
            }
        }
    }
}
