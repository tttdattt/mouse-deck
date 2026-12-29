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

const REMOTE_IMAGE_BASE: &str = "https://mouse-deck.dr3ko.workers.dev/mouse-images/";

static TMP_SEQ: AtomicU64 = AtomicU64::new(1);

/// Injected into Tauri WebView windows so `/mouse-images/*.webp` loads via `mdasset.localhost`
/// with automatic `crossOrigin = "anonymous"` (keeping Canvas export & Compare SVG outlines untainted).
pub const MDASSET_INIT_SCRIPT: &str = r#"
(function() {
  if (window.__mdassetHooked) return;
  window.__mdassetHooked = true;
  var LOCAL_PREFIX = '/mouse-images/';
  var REMOTE_PREFIX = 'https://mouse-deck.dr3ko.workers.dev/mouse-images/';
  var SCHEME_PREFIX = 'http://mdasset.localhost/mouse-images/';

  function rewriteUrl(val) {
    if (typeof val !== 'string') return null;
    if (val.startsWith(LOCAL_PREFIX)) {
      return SCHEME_PREFIX + val.slice(LOCAL_PREFIX.length);
    }
    if (val.startsWith(REMOTE_PREFIX)) {
      return SCHEME_PREFIX + val.slice(REMOTE_PREFIX.length);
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

/// Strictly validates a relative `/mouse-images/<rel_path>` string.
/// Allows only `[a-zA-Z0-9/_-]+\.webp` and rejects traversal segments.
pub fn sanitize_mouse_image_rel_path(raw: &str) -> Option<String> {
    let trimmed = raw
        .split('?')
        .next()
        .unwrap_or("")
        .split('#')
        .next()
        .unwrap_or("")
        .trim_start_matches('/');
    let rel = trimmed.strip_prefix("mouse-images/").unwrap_or(trimmed);
    if rel.is_empty() || rel.len() > 220 || !rel.ends_with(".webp") {
        return None;
    }
    if rel.contains("..") || rel.contains('\\') || rel.starts_with('/') || rel.contains("//") {
        return None;
    }
    if !rel
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'/' | b'_' | b'-' | b'.'))
    {
        return None;
    }
    Some(rel.to_string())
}

fn cache_file_path(app_data_dir: &Path, rel: &str) -> PathBuf {
    let mut path = app_data_dir.join("image_cache").join("mouse-images");
    for seg in rel.split('/') {
        path.push(seg);
    }
    path
}

fn dev_repo_image_path(app_data_dir: &Path, rel: &str) -> Option<PathBuf> {
    let parent = app_data_dir.parent()?;
    let mut path = parent.join("public").join("mouse-images");
    for seg in rel.split('/') {
        path.push(seg);
    }
    if path.is_file() {
        Some(path)
    } else {
        None
    }
}

fn is_valid_webp(bytes: &[u8]) -> bool {
    bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP"
}

fn fetch_remote_and_cache(cache_path: &Path, rel: &str) -> Option<Vec<u8>> {
    let parent = cache_path.parent()?;
    fs::create_dir_all(parent).ok()?;
    let seq = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp_path = parent.join(format!(
        ".tmp_{}_{}.webp",
        std::process::id(),
        seq
    ));
    let url = format!("{REMOTE_IMAGE_BASE}{rel}");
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
        Ok(b) if is_valid_webp(&b) => b,
        _ => {
            let _ = fs::remove_file(&tmp_path);
            return None;
        }
    };
    let _ = fs::rename(&tmp_path, cache_path);
    let _ = fs::remove_file(&tmp_path);
    Some(bytes)
}

/// Resolves a mouse image from local disk cache (or local repo in dev mode),
/// falling back to HTTPS download + atomic disk caching.
pub fn resolve_or_fetch_mouse_image(app_data_dir: &Path, raw_path: &str) -> Option<Vec<u8>> {
    let rel = sanitize_mouse_image_rel_path(raw_path)?;
    let cached = cache_file_path(app_data_dir, &rel);
    if let Ok(bytes) = fs::read(&cached) {
        if is_valid_webp(&bytes) {
            return Some(bytes);
        }
    }
    if let Some(local_dev) = dev_repo_image_path(app_data_dir, &rel) {
        if let Ok(bytes) = fs::read(&local_dev) {
            if is_valid_webp(&bytes) {
                return Some(bytes);
            }
        }
    }
    fetch_remote_and_cache(&cached, &rel)
}

/// Prefetches a list of `/mouse-images/*.webp` URLs in the background so registered
/// collection mice remain available 100% offline.
pub fn prefetch_mouse_images_bg(app_data_dir: PathBuf, urls: Vec<String>) {
    let rels: Vec<String> = urls
        .into_iter()
        .filter_map(|u| {
            let stripped = u
                .strip_prefix(REMOTE_IMAGE_BASE)
                .map(|s| s.to_string())
                .unwrap_or(u);
            sanitize_mouse_image_rel_path(&stripped)
        })
        .collect();
    if rels.is_empty() {
        return;
    }
    std::thread::spawn(move || {
        for rel in rels {
            let cached = cache_file_path(&app_data_dir, &rel);
            if cached.is_file() || dev_repo_image_path(&app_data_dir, &rel).is_some() {
                continue;
            }
            let _ = fetch_remote_and_cache(&cached, &rel);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::sanitize_mouse_image_rel_path;

    #[test]
    fn sanitize_accepts_valid_webp_paths() {
        assert_eq!(
            sanitize_mouse_image_rel_path("/mouse-images/lamzu-maya.webp"),
            Some("lamzu-maya.webp".to_string())
        );
        assert_eq!(
            sanitize_mouse_image_rel_path("/mouse-images/colors/lamzu-maya-black.webp?v=1"),
            Some("colors/lamzu-maya-black.webp".to_string())
        );
    }

    #[test]
    fn sanitize_rejects_traversal_and_invalid_extensions() {
        assert_eq!(sanitize_mouse_image_rel_path("../secret.webp"), None);
        assert_eq!(sanitize_mouse_image_rel_path("/mouse-images/a\\b.webp"), None);
        assert_eq!(sanitize_mouse_image_rel_path("/mouse-images/foo.png"), None);
        assert_eq!(sanitize_mouse_image_rel_path("/mouse-images//dup.webp"), None);
    }
}
