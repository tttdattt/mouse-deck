//! Lightweight GitHub Releases update checker & Windows self-updater for MOUSE DECK.

use std::os::windows::process::CommandExt;
use std::process::Command;

use crate::models::AppUpdateInfo;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const GITHUB_REPO: &str = "tttdattt/mouse-deck";
pub const SITE_LATEST_RELEASE_API: &str =
    "https://mouse-deck.dr3ko.workers.dev/api/latest-release";

static CACHED_UPDATE_INFO: std::sync::OnceLock<std::sync::Mutex<Option<AppUpdateInfo>>> =
    std::sync::OnceLock::new();

pub fn get_cached_update_info() -> Option<AppUpdateInfo> {
    CACHED_UPDATE_INFO
        .get_or_init(|| std::sync::Mutex::new(None))
        .lock()
        .ok()
        .and_then(|g| g.clone())
}

fn set_cached_update_info(info: &AppUpdateInfo) {
    if let Ok(mut guard) = CACHED_UPDATE_INFO
        .get_or_init(|| std::sync::Mutex::new(None))
        .lock()
    {
        *guard = Some(info.clone());
    }
}

fn curl_exe_path() -> &'static str {
    const SYS_CURL: &str = r"C:\Windows\System32\curl.exe";
    if std::path::Path::new(SYS_CURL).exists() {
        SYS_CURL
    } else {
        "curl.exe"
    }
}

/// Strictly allow only official GitHub release download hosts over HTTPS.
pub fn is_allowed_download_url(url: &str) -> bool {
    let trimmed = url.trim();
    if !trimmed.starts_with("https://")
        || trimmed.chars().any(|c| c.is_control() || c.is_whitespace())
    {
        return false;
    }
    let rest = &trimmed["https://".len()..];
    let host = rest.split('/').next().unwrap_or("").to_ascii_lowercase();
    matches!(
        host.as_str(),
        "github.com" | "objects.githubusercontent.com" | "release-assets.githubusercontent.com"
    ) && (!host.eq("github.com")
        || rest.starts_with(&format!("github.com/{GITHUB_REPO}/releases/")))
}

/// Pure-Rust FIPS 180-4 SHA-256 implementation (zero extra crate dependencies).
pub fn sha256_bytes_hex(data: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
        0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
        0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
        0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
        0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
        0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
        0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
        0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
        0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
        0x5be0cd19,
    ];
    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut msg = Vec::with_capacity(((data.len() + 9 + 63) / 64) * 64);
    msg.extend_from_slice(data);
    msg.push(0x80);
    while msg.len() % 64 != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in msg.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }
        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let t1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let t2 = s0.wrapping_add(maj);
            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(t1);
            d = c;
            c = b;
            b = a;
            a = t1.wrapping_add(t2);
        }
        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }
    let mut out = String::with_capacity(64);
    for word in h {
        out.push_str(&format!("{word:08x}"));
    }
    out
}

pub fn parse_sha256_text(raw: &str) -> Option<String> {
    let token = raw.split_whitespace().next()?.trim().to_ascii_lowercase();
    if token.len() == 64 && token.bytes().all(|b| b.is_ascii_hexdigit()) {
        Some(token)
    } else {
        None
    }
}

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

/// Query the official site cached `/api/latest-release` endpoint first (immune to GitHub 60 req/hr limit),
/// falling back to the direct GitHub Releases API if unavailable or incomplete.
pub fn check_github_latest_release() -> AppUpdateInfo {
    let current = format!("v{}", APP_VERSION);
    let now_str = format!(
        "{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0)
    );

    if let Some(info) = fetch_release_from_site_cache(&current, &now_str) {
        set_cached_update_info(&info);
        return info;
    }

    let url = format!("https://api.github.com/repos/{GITHUB_REPO}/releases/latest");
    let out = Command::new(curl_exe_path())
        .args([
            "-sSL",
            "--proto",
            "=https",
            "--proto-redir",
            "=https",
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
        .map(|s| truncate_release_notes(s, 6000));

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

    let info = AppUpdateInfo {
        available: update_available,
        current_version: current,
        latest_version: Some(tag.to_string()),
        update_available,
        release_notes,
        download_url: Some(exe_asset_url.unwrap_or(html_url)),
        checked_at: Some(now_str),
        error: None,
    };
    set_cached_update_info(&info);
    info
}

fn fetch_release_from_site_cache(current: &str, now_str: &str) -> Option<AppUpdateInfo> {
    let out = Command::new(curl_exe_path())
        .args([
            "-sSL",
            "--proto",
            "=https",
            "--proto-redir",
            "=https",
            "--max-time",
            "8",
            "-H",
            "User-Agent: MOUSE-DECK-Updater",
            "-H",
            "Accept: application/json",
            SITE_LATEST_RELEASE_API,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let json = serde_json::from_slice::<serde_json::Value>(&out.stdout).ok()?;
    let tag = json
        .get("tagName")
        .or_else(|| json.get("version"))
        .and_then(|v| v.as_str())?
        .trim();
    if tag.is_empty() || parse_semver(tag).is_none() {
        return None;
    }
    let release_notes = json
        .get("releaseNotes")
        .and_then(|v| v.as_str())
        .map(|s| truncate_release_notes(s, 6000));
    let download_url = json
        .get("assetDownloadUrl")
        .and_then(|v| v.as_str())
        .filter(|u| is_allowed_download_url(u))
        .map(|s| s.to_string())
        .unwrap_or_else(|| format!("https://github.com/{GITHUB_REPO}/releases/latest"));
    let update_available = is_newer_version(current, tag);

    Some(AppUpdateInfo {
        available: update_available,
        current_version: current.to_string(),
        latest_version: Some(tag.to_string()),
        update_available,
        release_notes,
        download_url: Some(download_url),
        checked_at: Some(now_str.to_string()),
        error: None,
    })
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

    // If URL is a direct .exe asset from an allowed GitHub host, download, verify PE + SHA-256, & swap safely
    if url.to_ascii_lowercase().ends_with(".exe") && is_allowed_download_url(&url) {
        let current_exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let staged_exe = std::env::temp_dir().join("mouse-deck-update.exe");
        let staged_str = staged_exe.to_string_lossy().to_string();

        let dl = Command::new(curl_exe_path())
            .args([
                "-sSL",
                "--proto",
                "=https",
                "--proto-redir",
                "=https",
                "--fail",
                "--max-time",
                "120",
                "-o",
                &staged_str,
                &url,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .status()
            .map_err(|e| format!("Download failed: {e}"))?;

        let mut verified = dl.success() && is_valid_pe_executable(&staged_exe);

        // Verify SHA-256 checksum against companion `.sha256` release asset when published
        if verified {
            let sha_url = format!("{url}.sha256");
            if is_allowed_download_url(&sha_url) {
                if let Ok(sha_out) = Command::new(curl_exe_path())
                    .args([
                        "-sSL",
                        "--proto",
                        "=https",
                        "--proto-redir",
                        "=https",
                        "--fail",
                        "--max-time",
                        "15",
                        &sha_url,
                    ])
                    .creation_flags(CREATE_NO_WINDOW)
                    .output()
                {
                    if sha_out.status.success() {
                        let expected_opt = parse_sha256_text(&String::from_utf8_lossy(&sha_out.stdout));
                        if let Some(expected) = expected_opt {
                            match std::fs::read(&staged_exe) {
                                Ok(bytes) => {
                                    let actual = sha256_bytes_hex(&bytes);
                                    if actual != expected {
                                        log::error!(
                                            "[Updater] SHA-256 mismatch: expected={expected} actual={actual}"
                                        );
                                        verified = false;
                                    }
                                }
                                Err(_) => {
                                    verified = false;
                                }
                            }
                        }
                    }
                }
            }
        }

        if !verified {
            let _ = std::fs::remove_file(&staged_exe);
            return Err("Update verification failed (invalid PE or SHA-256 mismatch)".to_string());
        }

        let pid = std::process::id();
        let target_esc = current_exe.to_string_lossy().replace('\'', "''");
        let backup_esc = format!("{target_esc}.bak");
        let staged_esc = staged_str.replace('\'', "''");
        let ps = format!(
            "Start-Sleep -Milliseconds 900; \
             try {{ Wait-Process -Id {pid} -Timeout 15 -ErrorAction SilentlyContinue }} catch {{}}; \
             try {{ \
               Copy-Item -Path '{target_esc}' -Destination '{backup_esc}' -Force -ErrorAction SilentlyContinue; \
               Copy-Item -Path '{staged_esc}' -Destination '{target_esc}' -Force; \
               Remove-Item -Path '{staged_esc}' -Force -ErrorAction SilentlyContinue; \
               Remove-Item -Path '{backup_esc}' -Force -ErrorAction SilentlyContinue; \
             }} catch {{ \
               if (Test-Path '{backup_esc}') {{ Copy-Item -Path '{backup_esc}' -Destination '{target_esc}' -Force -ErrorAction SilentlyContinue }} \
             }}; \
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

    #[test]
    fn sha256_and_download_host_allowlist_work() {
        assert_eq!(
            sha256_bytes_hex(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert_eq!(
            parse_sha256_text("BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD  MOUSE-DECK.exe\n"),
            Some("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad".to_string())
        );
        assert!(parse_sha256_text("not-a-hash").is_none());
        assert!(is_allowed_download_url(
            "https://github.com/tttdattt/mouse-deck/releases/download/v1.7.0/MOUSE-DECK-v1.7.0-win-x64.exe"
        ));
        assert!(!is_allowed_download_url("http://github.com/tttdattt/mouse-deck/releases/latest"));
        assert!(!is_allowed_download_url("https://evil.example.com/payload.exe"));
        assert!(!is_allowed_download_url("https://github.com/other/repo/releases/download/v1/a.exe"));
    }
}
