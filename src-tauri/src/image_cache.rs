//! On-demand mouse image fetcher, local PC disk cache, and `mdasset://` protocol handler.
//!
//! Keeps all 2,261+ `.webp` mouse images out of the Windows `.exe` binary (cutting release
//! size from ~114 MB to ~15 MB) while transparently caching viewed and registered-collection
//! mice under `<app_data_dir>/image_cache/mouse-images/` for instant offline display.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const REMOTE_ASSET_BASE: &str = "https://mouse-deck.dr3ko.workers.dev/";

static TMP_SEQ: AtomicU64 = AtomicU64::new(1);

/// Injected into Tauri WebView windows so `/mouse-images/*.webp` and `/screenshots/*` load via `mdasset.localhost`
/// with automatic `crossOrigin = "anonymous"` (keeping Canvas export & Compare SVG outlines untainted).
pub const MDASSET_INIT_SCRIPT: &str = r#"
(function() {
  if (window.__mdassetHooked) return;
  window.__mdassetHooked = true;
  var LOCAL_PREFIXES = ['/mouse-images/', '/screenshots/'];
  var REMOTE_ORIGIN = 'https://mouse-deck.dr3ko.workers.dev';
  var SCHEME_ORIGIN = 'http://mdasset.localhost';

  function rewriteUrl(val) {
    if (typeof val !== 'string') return null;
    for (var i = 0; i < LOCAL_PREFIXES.length; i++) {
      var p = LOCAL_PREFIXES[i];
      if (val.startsWith(p)) {
        return SCHEME_ORIGIN + val;
      }
      var rp = REMOTE_ORIGIN + p;
      if (val.startsWith(rp)) {
        return SCHEME_ORIGIN + val.slice(REMOTE_ORIGIN.length);
      }
    }
    return null;
  }

  var desc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  if (desc && desc.set && desc.get) {
    Object.defineProperty(HTMLImageElement.prototype, 'src', {
      configurable: true,
      enumerable: true,
      get: function() { return desc.get.call(this); },
      set: function(v) {
        var rewritten = rewriteUrl(v);
        if (rewritten) {
          if (!this.crossOrigin) this.crossOrigin = 'anonymous';
          return desc.set.call(this, rewritten);
        }
        return desc.set.call(this, v);
      }
    });
  }

  var origSetAttr = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function(name, value) {
    if (this instanceof HTMLImageElement && typeof name === 'string' && name.toLowerCase() === 'src') {
      var rewritten = rewriteUrl(value);
      if (rewritten) {
        if (!this.crossOrigin) origSetAttr.call(this, 'crossorigin', 'anonymous');
        return origSetAttr.call(this, name, rewritten);
      }
    }
    return origSetAttr.call(this, name, value);
  };

  if (typeof window.fetch === 'function') {
    var origFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
      if (typeof input === 'string') {
        var rewritten = rewriteUrl(input);
        if (rewritten) return origFetch(rewritten, init);
      } else if (input && typeof input.url === 'string') {
        var r2 = rewriteUrl(input.url);
        if (r2) return origFetch(new Request(r2, input), init);
      }
      return origFetch(input, init);
    };
  }
})();
"#;

/// Strictly validates a relative `/mouse-images/<rel>` or `/screenshots/<rel>` string.
/// Allows only safe ASCII filenames ending in `.webp` or `.png` and rejects traversal segments.
pub fn sanitize_cached_asset_rel_path(raw: &str) -> Option<(String, &'static str)> {
    let trimmed = raw
        .split('?')
        .next()
        .unwrap_or("")
        .split('#')
        .next()
        .unwrap_or("")
        .trim_start_matches('/');
    let rel = if trimmed.starts_with("mouse-images/") || trimmed.starts_with("screenshots/") {
        trimmed.to_string()
    } else {
        format!("mouse-images/{trimmed}")
    };
    if rel.len() > 240 {
        return None;
    }
    let mime = if rel.ends_with(".webp") {
        "image/webp"
    } else if rel.ends_with(".png") && rel.starts_with("screenshots/") {
        "image/png"
    } else {
        return None;
    };
    if rel.contains("..") || rel.contains('\\') || rel.starts_with('/') || rel.contains("//") {
        return None;
    }
    if !rel
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'/' | b'_' | b'-' | b'.'))
    {
        return None;
    }
    Some((rel, mime))
}

pub fn sanitize_mouse_image_rel_path(raw: &str) -> Option<String> {
    let (rel, _) = sanitize_cached_asset_rel_path(raw)?;
    rel.strip_prefix("mouse-images/").map(|s| s.to_string())
}

fn cache_file_path(app_data_dir: &Path, rel: &str) -> PathBuf {
    let mut path = app_data_dir.join("image_cache");
    for seg in rel.split('/') {
        path.push(seg);
    }
    path
}

fn dev_repo_image_path(app_data_dir: &Path, rel: &str) -> Option<PathBuf> {
    let parent = app_data_dir.parent()?;
    let mut path = parent.join("public");
    for seg in rel.split('/') {
        path.push(seg);
    }
    if path.is_file() {
        Some(path)
    } else {
        None
    }
}

fn is_valid_image_bytes(bytes: &[u8], mime: &str) -> bool {
    if mime == "image/png" {
        bytes.len() >= 8 && &bytes[0..8] == b"\x89PNG\r\n\x1a\n"
    } else {
        bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP"
    }
}

fn fetch_remote_and_cache(cache_path: &Path, rel: &str, mime: &str) -> Option<Vec<u8>> {
    let parent = cache_path.parent()?;
    fs::create_dir_all(parent).ok()?;
    let seq = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let ext = if mime == "image/png" { "png" } else { "webp" };
    let tmp_path = parent.join(format!(
        ".tmp_{}_{}.{}",
        std::process::id(),
        seq,
        ext
    ));
    let url = format!("{REMOTE_ASSET_BASE}{rel}");
    let curl_bin = if cfg!(windows) { "curl.exe" } else { "curl" };
    let mut cmd = Command::new(curl_bin);
    cmd.args([
        "-fsSL",
        "--max-time",
        "15",
        "-o",
        tmp_path.to_string_lossy().as_ref(),
        &url,
    ]);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let ok = cmd.status().map(|s| s.success()).unwrap_or(false);
    if !ok {
        let _ = fs::remove_file(&tmp_path);
        return None;
    }
    let bytes = match fs::read(&tmp_path) {
        Ok(b) if is_valid_image_bytes(&b, mime) => b,
        _ => {
            let _ = fs::remove_file(&tmp_path);
            return None;
        }
    };
    let _ = fs::rename(&tmp_path, cache_path);
    let _ = fs::remove_file(&tmp_path);
    Some(bytes)
}

/// Resolves a mouse image or guide screenshot from local disk cache (or local repo in dev mode),
/// falling back to HTTPS download + atomic disk caching.
pub fn resolve_or_fetch_cached_asset(app_data_dir: &Path, raw_path: &str) -> Option<(Vec<u8>, &'static str)> {
    let (rel, mime) = sanitize_cached_asset_rel_path(raw_path)?;
    let cached = cache_file_path(app_data_dir, &rel);
    if let Ok(bytes) = fs::read(&cached) {
        if is_valid_image_bytes(&bytes, mime) {
            return Some((bytes, mime));
        }
    }
    if let Some(local_dev) = dev_repo_image_path(app_data_dir, &rel) {
        if let Ok(bytes) = fs::read(&local_dev) {
            if is_valid_image_bytes(&bytes, mime) {
                return Some((bytes, mime));
            }
        }
    }
    let bytes = fetch_remote_and_cache(&cached, &rel, mime)?;
    Some((bytes, mime))
}

pub fn resolve_or_fetch_mouse_image(app_data_dir: &Path, raw_path: &str) -> Option<Vec<u8>> {
    resolve_or_fetch_cached_asset(app_data_dir, raw_path).map(|(b, _)| b)
}

/// Prefetches a list of `/mouse-images/*.webp` or `/screenshots/*` URLs in the background so
/// registered collection mice remain available 100% offline.
pub fn prefetch_mouse_images_bg(app_data_dir: PathBuf, urls: Vec<String>) {
    let rels: Vec<(String, &'static str)> = urls
        .into_iter()
        .filter_map(|u| {
            let stripped = u
                .strip_prefix(REMOTE_ASSET_BASE)
                .map(|s| s.to_string())
                .unwrap_or(u);
            sanitize_cached_asset_rel_path(&stripped)
        })
        .collect();
    if rels.is_empty() {
        return;
    }
    std::thread::spawn(move || {
        for (rel, mime) in rels {
            let cached = cache_file_path(&app_data_dir, &rel);
            if cached.is_file() || dev_repo_image_path(&app_data_dir, &rel).is_some() {
                continue;
            }
            let _ = fetch_remote_and_cache(&cached, &rel, mime);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::{sanitize_cached_asset_rel_path, sanitize_mouse_image_rel_path};

    #[test]
    fn sanitize_accepts_valid_webp_and_screenshot_paths() {
        assert_eq!(
            sanitize_mouse_image_rel_path("/mouse-images/lamzu-maya.webp"),
            Some("lamzu-maya.webp".to_string())
        );
        assert_eq!(
            sanitize_mouse_image_rel_path("/mouse-images/colors/lamzu-maya-black.webp?v=1"),
            Some("colors/lamzu-maya-black.webp".to_string())
        );
        assert_eq!(
            sanitize_cached_asset_rel_path("/screenshots/ja/collection.png"),
            Some(("screenshots/ja/collection.png".to_string(), "image/png"))
        );
        assert_eq!(
            sanitize_cached_asset_rel_path("/screenshots/en/guide-export.webp?v=2"),
            Some(("screenshots/en/guide-export.webp".to_string(), "image/webp"))
        );
    }

    #[test]
    fn sanitize_rejects_traversal_and_invalid_extensions() {
        assert_eq!(sanitize_mouse_image_rel_path("../secret.webp"), None);
        assert_eq!(sanitize_mouse_image_rel_path("/mouse-images/a\\b.webp"), None);
        assert_eq!(sanitize_mouse_image_rel_path("/mouse-images/foo.png"), None);
        assert_eq!(sanitize_cached_asset_rel_path("/screenshots/../secret.png"), None);
        assert_eq!(sanitize_cached_asset_rel_path("/screenshots/foo.svg"), None);
        assert_eq!(sanitize_mouse_image_rel_path("/mouse-images//dup.webp"), None);
    }
}
