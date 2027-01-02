//! Background personal notification & support ticket toast poller for Tauri.
//!
//! Works even while the main WebView2 window is destroyed in tray residency mode,
//! so users (and admin `md_db407c53fb0e`) receive Windows Toast alerts promptly.

use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const TOKEN_FILE: &str = "account_token.txt";
const SEEN_FILE: &str = "seen_personal_notifs.json";
const PERSONAL_NOTIFS_URL: &str =
    "https://mouse-deck.dr3ko.workers.dev/api/notifications/personal";
const MAX_SEEN_IDS: usize = 200;

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemotePersonalNotification {
    pub id: String,
    pub kind: String,
    pub title_ja: String,
    pub title_en: String,
    pub body_ja: String,
    pub body_en: String,
    #[serde(default)]
    pub ticket_id: Option<String>,
    #[serde(default)]
    pub link_url: Option<String>,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub read: bool,
}

#[derive(Debug, Deserialize)]
struct PersonalNotificationsResponse {
    #[serde(default)]
    notifications: Vec<RemotePersonalNotification>,
}

fn token_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join(TOKEN_FILE)
}

fn seen_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join(SEEN_FILE)
}

pub fn load_session_token(app_data_dir: &Path) -> Option<String> {
    let raw = fs::read_to_string(token_path(app_data_dir)).ok()?;
    let trimmed = raw.trim().to_string();
    if trimmed.is_empty() || trimmed.len() > 512 {
        None
    } else {
        Some(trimmed)
    }
}

pub fn save_session_token(app_data_dir: &Path, token: Option<&str>) {
    let path = token_path(app_data_dir);
    match token.map(|s| s.trim()).filter(|s| !s.is_empty()) {
        Some(t) => {
            let _ = fs::create_dir_all(app_data_dir);
            let _ = fs::write(&path, t);
        }
        None => {
            let _ = fs::remove_file(&path);
        }
    }
}

pub fn load_seen_ids(app_data_dir: &Path) -> (Vec<String>, bool) {
    let path = seen_path(app_data_dir);
    if !path.is_file() {
        return (Vec::new(), false);
    }
    let list = fs::read_to_string(&path)
        .ok()
        .and_then(|s| serde_json::from_str::<Vec<String>>(&s).ok())
        .unwrap_or_default();
    (list, true)
}

pub fn save_seen_ids(app_data_dir: &Path, ids: &[String]) {
    let start = ids.len().saturating_sub(MAX_SEEN_IDS);
    if let Ok(json) = serde_json::to_string(&ids[start..]) {
        let _ = fs::create_dir_all(app_data_dir);
        let _ = fs::write(seen_path(app_data_dir), json);
    }
}

pub fn fetch_personal_notifications(token: &str) -> Option<Vec<RemotePersonalNotification>> {
    let curl_bin = if cfg!(windows) { "curl.exe" } else { "curl" };
    let auth_header = format!("Authorization: Bearer {token}");
    let mut cmd = Command::new(curl_bin);
    cmd.args([
        "-fsS",
        "--max-time",
        "10",
        "-H",
        &auth_header,
        "-H",
        "Accept: application/json",
        PERSONAL_NOTIFS_URL,
    ]);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let parsed: PersonalNotificationsResponse = serde_json::from_slice(&out.stdout).ok()?;
    Some(parsed.notifications)
}

/// Returns newly arrived unread notifications while updating persisted seen IDs.
pub fn diff_new_unread(
    app_data_dir: &Path,
    fetched: &[RemotePersonalNotification],
) -> Vec<RemotePersonalNotification> {
    let (mut seen_order, had_file) = load_seen_ids(app_data_dir);
    let mut seen_set: HashSet<String> = seen_order.iter().cloned().collect();

    if !had_file {
        // Seed initial state on first run so existing historical alerts don't flood toasts.
        for n in fetched {
            if seen_set.insert(n.id.clone()) {
                seen_order.push(n.id.clone());
            }
        }
        save_seen_ids(app_data_dir, &seen_order);
        return Vec::new();
    }

    let mut fresh = Vec::new();
    let mut dirty = false;
    for n in fetched {
        if seen_set.insert(n.id.clone()) {
            seen_order.push(n.id.clone());
            dirty = true;
            if !n.read {
                fresh.push(n.clone());
            }
        }
    }
    if dirty {
        save_seen_ids(app_data_dir, &seen_order);
    }
    fresh
}

#[cfg(test)]
mod tests {
    use super::{diff_new_unread, RemotePersonalNotification};

    fn make_notif(id: &str, read: bool) -> RemotePersonalNotification {
        RemotePersonalNotification {
            id: id.to_string(),
            kind: "ticket_reply".to_string(),
            title_ja: "t".to_string(),
            title_en: "t".to_string(),
            body_ja: "b".to_string(),
            body_en: "b".to_string(),
            ticket_id: None,
            link_url: None,
            created_at: "2026-12-29T00:00:00Z".to_string(),
            read,
        }
    }

    #[test]
    fn diff_new_unread_seeds_once_then_reports_only_new_unread() {
        let dir = std::env::temp_dir().join(format!(
            "md_acc_notif_test_{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);

        let initial = vec![make_notif("n1", false), make_notif("n2", true)];
        assert!(diff_new_unread(&dir, &initial).is_empty());

        let next = vec![
            make_notif("n1", false),
            make_notif("n2", true),
            make_notif("n3", true),
            make_notif("n4", false),
        ];
        let fresh = diff_new_unread(&dir, &next);
        assert_eq!(fresh.len(), 1);
        assert_eq!(fresh[0].id, "n4");

        // Repeating returns empty.
        assert!(diff_new_unread(&dir, &next).is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
