//! Transparent, always-on-top Desktop Overlay window manager (Tauri v2).
//!
//! Manages a dedicated `"overlay"` WebviewWindow rendering `index.html?overlay=1`,
//! supporting multi-monitor placement, 4-corner presets, custom percentage coordinates,
//! and click-through toggling (`set_ignore_cursor_events`).

use tauri::{Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl, WebviewWindowBuilder};

use crate::models::{MonitorInfo, OverlayConfig};

pub const OVERLAY_WINDOW_LABEL: &str = "overlay";

/// Enumerate connected monitors with logical dimensions and primary flag.
pub fn list_monitors_info(app: &tauri::AppHandle) -> Vec<MonitorInfo> {
    let primary_name = app
        .primary_monitor()
        .ok()
        .flatten()
        .and_then(|m| m.name().cloned());
    let primary_pos = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| (m.position().x, m.position().y));

    let monitors = app.available_monitors().unwrap_or_default();
    if monitors.is_empty() {
        return vec![MonitorInfo {
            index: 0,
            name: "Monitor 1".to_string(),
            width: 1920,
            height: 1080,
            is_primary: true,
        }];
    }

    monitors
        .into_iter()
        .enumerate()
        .map(|(index, m)| {
            let scale = m.scale_factor().max(0.5);
            let phys = m.size();
            let width = ((phys.width as f64) / scale).round() as u32;
            let height = ((phys.height as f64) / scale).round() as u32;
            let is_primary = match (&primary_name, primary_pos) {
                (Some(pn), _) if m.name() == Some(pn) => true,
                (_, Some((px, py))) => m.position().x == px && m.position().y == py,
                _ => index == 0,
            };
            let label = format!("Monitor {}", index + 1);
            MonitorInfo {
                index,
                name: label,
                width,
                height,
                is_primary,
            }
        })
        .collect()
}

/// Synchronize the `"overlay"` WebviewWindow with the current `OverlayConfig`.
pub fn sync_overlay_window(app: &tauri::AppHandle, cfg: &OverlayConfig) {
    if !cfg.enabled {
        if let Some(win) = app.get_webview_window(OVERLAY_WINDOW_LABEL) {
            let _ = win.hide();
        }
        return;
    }

    let monitors = app.available_monitors().unwrap_or_default();
    let target_mon = monitors
        .get(cfg.monitor_index)
        .or_else(|| monitors.first());

    let (mon_x, mon_y, mon_w, mon_h) = if let Some(m) = target_mon {
        let scale = m.scale_factor().max(0.5);
        let pos = m.position();
        let size = m.size();
        (
            (pos.x as f64) / scale,
            (pos.y as f64) / scale,
            (size.width as f64) / scale,
            (size.height as f64) / scale,
        )
    } else {
        (0.0, 0.0, 1920.0, 1080.0)
    };

    let scale = cfg.scale.clamp(0.6, 2.0);
    // Compute tight bounding box of enabled tiles only so empty editor frame space
    // never creates dead click zones on the desktop when unlocked.
    const TILE_W: f64 = 128.0;
    const TILE_H: f64 = 32.0;
    let enabled_tiles: Vec<_> = cfg.tiles.iter().filter(|t| t.enabled).collect();
    if enabled_tiles.is_empty() {
        if let Some(win) = app.get_webview_window(OVERLAY_WINDOW_LABEL) {
            let _ = win.hide();
        }
        return;
    }
    let mut min_x = f64::INFINITY;
    let mut min_y = f64::INFINITY;
    let mut max_x = f64::NEG_INFINITY;
    let mut max_y = f64::NEG_INFINITY;
    for t in &enabled_tiles {
        min_x = min_x.min(t.x);
        min_y = min_y.min(t.y);
        max_x = max_x.max(t.x + TILE_W);
        max_y = max_y.max(t.y + TILE_H);
    }
    let tight_w = (max_x - min_x).max(TILE_W);
    let tight_h = (max_y - min_y).max(TILE_H);
    let scaled_w = (tight_w * scale).round();
    let scaled_h = (tight_h * scale).round();
    let has_battery_tile = enabled_tiles.iter().any(|t| t.id == "battery");

    // Locked (click-through): cover full monitor so positioning & animations never clip.
    // Unlocked (clickable): tight box around enabled tiles (plus compact popout space only if battery is enabled).
    let (win_x, win_y, win_w, win_h) = if cfg.locked {
        (mon_x, mon_y, mon_w, mon_h)
    } else {
        let pad_w = if has_battery_tile { 110.0 } else { 16.0 };
        let pad_h = if has_battery_tile { 120.0 } else { 16.0 };
        let w = (scaled_w + pad_w).min(mon_w);
        let h = (scaled_h + pad_h).min(mon_h);
        let margin = 16.0;
        let (x, y) = match cfg.anchor.as_str() {
            "top-left" => (mon_x + margin, mon_y + margin),
            "top-right" => (mon_x + (mon_w - w - margin).max(0.0), mon_y + margin),
            "bottom-left" => (mon_x + margin, mon_y + (mon_h - h - margin).max(0.0)),
            "bottom-right" => (
                mon_x + (mon_w - w - margin).max(0.0),
                mon_y + (mon_h - h - margin).max(0.0),
            ),
            _ => {
                let px = cfg.pos_x.clamp(0.0, 100.0) / 100.0;
                let py = cfg.pos_y.clamp(0.0, 100.0) / 100.0;
                (
                    mon_x + ((mon_w - w).max(0.0) * px),
                    mon_y + ((mon_h - h).max(0.0) * py),
                )
            }
        };
        (x, y, w, h)
    };

    let win = if let Some(existing) = app.get_webview_window(OVERLAY_WINDOW_LABEL) {
        existing
    } else {
        match WebviewWindowBuilder::new(
            app,
            OVERLAY_WINDOW_LABEL,
            WebviewUrl::App("index.html?overlay=1".into()),
        )
        .title("MOUSE DECK Overlay")
        .transparent(true)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .shadow(false)
        .resizable(false)
        .focused(false)
        .visible(false)
        .inner_size(win_w, win_h)
        .position(win_x, win_y)
        .build()
        {
            Ok(w) => w,
            Err(e) => {
                log::warn!("Failed to create overlay window: {e}");
                return;
            }
        }
    };

    let _ = win.set_always_on_top(true);
    let _ = win.set_size(LogicalSize::new(win_w, win_h));
    let _ = win.set_position(LogicalPosition::new(win_x, win_y));
    let _ = win.set_ignore_cursor_events(cfg.locked);
    let _ = win.show();
    let _ = win.emit("overlay-config-synced", cfg);
}
