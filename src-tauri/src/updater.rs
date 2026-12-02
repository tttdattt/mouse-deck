//! Lightweight GitHub Releases update checker & Windows self-updater for MOUSE DECK.

use std::os::windows::process::CommandExt;
use std::process::Command;

use crate::models::AppUpdateInfo;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const GITHUB_REPO: &str = "tttdattt/mouse-deck";

/// Parse `"v1.2.3"` or `"1.2.3"` into `(major, minor, patch)`.
pub fn parse_semver(raw: &str) -> Option<(u32, u32, u32)> {
    let clean = raw.trim().trim_start_matches(['v', 'V']);
    let core = clean.split('-').next()?;
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u32>().ok()?;
    let minor = parts.next().unwrap_or("0").parse::<u32>().ok()?;
    let patch = parts.next().unwrap_or("0").parse::<u32>().ok()?;
    Some((major, minor, patch))
}

/// Returns `true` if `latest` is strictly newer than `current`.
pub fn is_newer_version(current: &str, latest: &str) -> bool {
    match (parse_semver(current), parse_semver(latest)) {
        (Some(c), Some(l)) => l > c,
        _ => false,
    }
}

/// Query GitHub Releases API (`latest`) without adding heavy HTTP crate dependencies.
pub fn check_github_latest_release() -> AppUpdateInfo {
    let current = format!("v{}", APP_VERSION);
    let url = format!("https://api.github.com/repos/{GITHUB_REPO}/releases/latest");
    let now_str = format!("{}", std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0));

    let out = Command::new("curl.exe")
        .args([
            "-sSL",
            "--max-time",
            "10",
            "-H",
            "User-Agent: MOUSE-DECK-Updater",
            "-H",
            "Accept: application/vnd.github+json",
            &url,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    let Ok(output) = out else {
        return AppUpdateInfo {
            available: false,
            current_version: current,
            latest_version: None,
            update_available: false,
            release_notes: None,
            download_url: Some(format!("https://github.com/{GITHUB_REPO}/releases/latest")),
            checked_at: Some(now_str),
            error: Some("Failed to invoke curl.exe".to_string()),
        };
    };

    if !output.status.success() {
        return AppUpdateInfo {
            available: false,
            current_version: current,
            latest_version: None,
            update_available: false,
            release_notes: None,
            download_url: Some(format!("https://github.com/{GITHUB_REPO}/releases/latest")),
            checked_at: Some(now_str),
            error: Some(format!("Network request failed (exit {:?})", output.status.code())),
        };
    }

    let body = String::from_utf8_lossy(&output.stdout);
    let Ok(json) = serde_json::from_str::<serde_json::Value>(&body) else {
        return AppUpdateInfo {
            available: false,
            current_version: current,
            latest_version: None,
            update_available: false,
            release_notes: None,
            download_url: Some(format!("https://github.com/{GITHUB_REPO}/releases/latest")),
            checked_at: Some(now_str),
            error: Some("Invalid JSON from GitHub Releases API".to_string()),
        };
    };

    let Some(tag) = json.get("tag_name").and_then(|v| v.as_str()) else {
        return AppUpdateInfo {
            available: false,
            current_version: current,
            latest_version: None,
            update_available: false,
            release_notes: None,
            download_url: Some(format!("https://github.com/{GITHUB_REPO}/releases/latest")),
            checked_at: Some(now_str),
            error: Some("No release tag found".to_string()),
        };
    };

    let release_notes = json
        .get("body")
        .and_then(|v| v.as_str())
        .map(|s| truncate_release_notes(s, 600));

    let exe_asset_url = json
        .get("assets")
        .and_then(|v| v.as_array())
        .and_then(|arr| {
            arr.iter().find_map(|a| {
                let name = a.get("name")?.as_str()?;
                if name.to_ascii_lowercase().ends_with(".exe") {
                    a.get("browser_download_url")?.as_str().map(|s| s.to_string())
                } else {
                    None
                }
            })
        });

    let html_url = json
        .get("html_url")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| format!("https://github.com/{GITHUB_REPO}/releases/latest"));

    let update_available = is_newer_version(&current, tag);

    AppUpdateInfo {
        available: update_available,
        current_version: current,
        latest_version: Some(tag.to_string()),
        update_available,
        release_notes,
        download_url: Some(exe_asset_url.unwrap_or(html_url)),
        checked_at: Some(now_str),
        error: None,
    }
}

/// Verify that a downloaded update file exists, is at least 1 MB, and starts with the Windows PE `"MZ"` header.
fn is_valid_pe_executable(path: &std::path::Path) -> bool {
    let Ok(meta) = std::fs::metadata(path) else {
        return false;
    };
    if meta.len() < 1_000_000 {
        return false;
    }
    let Ok(mut file) = std::fs::File::open(path) else {
        return false;
    };
    let mut magic = [0u8; 2];
    std::io::Read::read_exact(&mut file, &mut magic).is_ok() && &magic == b"MZ"
}

/// Download the latest `.exe` and launch a detached self-replace script, or open the release page.
pub fn install_update(app: &tauri::AppHandle) -> Result<String, String> {
    let info = check_github_latest_release();
    let Some(url) = info.download_url else {
        return Err("Download URL not found".to_string());
    };

    if !info.update_available {
        return Ok("Already up to date".to_string());
    }

    // If URL is a direct .exe asset, download & swap cleanly on restart; otherwise open browser
    if url.to_ascii_lowercase().ends_with(".exe") {
        let current_exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let staged_exe = std::env::temp_dir().join("mouse-deck-update.exe");
        let staged_str = staged_exe.to_string_lossy().to_string();

        let dl = Command::new("curl.exe")
            .args(["-sSL", "--fail", "--max-time", "120", "-o", &staged_str, &url])
            .creation_flags(CREATE_NO_WINDOW)
            .status()
            .map_err(|e| format!("Download failed: {e}"))?;

        if !dl.success() || !is_valid_pe_executable(&staged_exe) {
            let _ = std::fs::remove_file(&staged_exe);
            let _ = Command::new("cmd")
                .args(["/C", "start", "", &format!("https://github.com/{GITHUB_REPO}/releases/latest")])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
            return Ok("Opened GitHub Releases page".to_string());
        }

        let pid = std::process::id();
        let target_esc = current_exe.to_string_lossy().replace('\'', "''");
        let staged_esc = staged_str.replace('\'', "''");
        let ps = format!(
            "Start-Sleep -Milliseconds 900; \
             try {{ Wait-Process -Id {pid} -Timeout 15 -ErrorAction SilentlyContinue }} catch {{}}; \
             Copy-Item -Path '{staged_esc}' -Destination '{target_esc}' -Force; \
             Remove-Item -Path '{staged_esc}' -Force -ErrorAction SilentlyContinue; \
             Start-Process -FilePath '{target_esc}'"
        );

        Command::new("powershell")
            .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to spawn updater script: {e}"))?;

        crate::bms::shutdown_bms();
        app.exit(0);
        Ok("Updating and restarting...".to_string())
    } else {
        let _ = Command::new("cmd")
            .args(["/C", "start", "", &url])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();
        Ok("Opened release download page".to_string())
    }
}

/// Truncate release notes at a character boundary with `"..."` appended when truncated.
pub fn truncate_release_notes(raw: &str, max_chars: usize) -> String {
    let mut chars = raw.chars();
    let prefix: String = chars.by_ref().take(max_chars).collect();
    if chars.next().is_some() {
        format!("{prefix}...")
    } else {
        prefix
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_comparison_works() {
        assert!(is_newer_version("v1.0.0", "v1.1.0"));
        assert!(is_newer_version("1.1.0", "v1.1.1"));
        assert!(is_newer_version("v1.1.0", "v2.0.0"));
        assert!(!is_newer_version("v1.1.0", "v1.1.0"));
        assert!(!is_newer_version("v1.2.0", "v1.1.9"));
    }

    #[test]
    fn truncate_release_notes_appends_ellipsis_only_when_truncated() {
        assert_eq!(truncate_release_notes("short", 10), "short");
        assert_eq!(truncate_release_notes("0123456789", 10), "0123456789");
        assert_eq!(truncate_release_notes("0123456789X", 10), "0123456789...");
        assert_eq!(truncate_release_notes("あいうえお", 3), "あいう...");
    }
}
