//! Transparent, always-on-top Desktop Overlay window manager (Tauri v2).
//!
//! Uses a full-monitor transparent `"overlay"` WebviewWindow paired with:
//! - `set_ignore_cursor_events(true)` when Locked (100% click-through)
//! - Win32 `SetWindowRgn` clipped strictly to the union of enabled tile rectangles
//!   when Unlocked so empty canvas space NEVER blocks desktop/game clicks!

use tauri::{Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

use crate::models::{MonitorInfo, OverlayConfig};

pub const OVERLAY_WINDOW_LABEL: &str = "overlay";

#[cfg(windows)]
mod win_rgn {
    use core::ffi::c_void;

    const RGN_OR: i32 = 2;
    const GWL_STYLE: i32 = -16;
    const GWL_EXSTYLE: i32 = -20;
    const WS_EX_DLGMODALFRAME: u32 = 0x0000_0001;
    const WS_EX_WINDOWEDGE: u32 = 0x0000_0100;
    const WS_EX_CLIENTEDGE: u32 = 0x0000_0200;
    const WS_EX_STATICEDGE: u32 = 0x0002_0000;
    const WS_POPUP: u32 = 0x8000_0000;
    const WS_VISIBLE: u32 = 0x1000_0000;
    const WS_CLIPSIBLINGS: u32 = 0x0400_0000;
    const WS_CLIPCHILDREN: u32 = 0x0200_0000;
    const SWP_NOACTIVATE: u32 = 0x0010;
    const SWP_FRAMECHANGED: u32 = 0x0020;

    #[link(name = "gdi32")]
    unsafe extern "system" {
        fn CreateRectRgn(x1: i32, y1: i32, x2: i32, y2: i32) -> *mut c_void;
        fn CombineRgn(
            hrgn_dest: *mut c_void,
            hrgn_src1: *mut c_void,
            hrgn_src2: *mut c_void,
            fn_combine_mode: i32,
        ) -> i32;
        fn DeleteObject(ho: isize) -> i32;
    }

    #[link(name = "user32")]
    unsafe extern "system" {
        fn SetWindowRgn(hwnd: *mut c_void, hrgn: *mut c_void, b_redraw: i32) -> i32;
        fn GetWindowLongW(hwnd: *mut c_void, n_index: i32) -> i32;
        fn SetWindowLongW(hwnd: *mut c_void, n_index: i32, dw_new_long: i32) -> i32;
        fn SetWindowPos(
            hwnd: isize,
            hwnd_insert_after: isize,
            x: i32,
            y: i32,
            cx: i32,
            cy: i32,
            u_flags: u32,
        ) -> i32;
    }

    /// Force pure `WS_POPUP` style (no `WS_CAPTION`, no `WS_THICKFRAME`, no `WS_BORDER`)
    /// and apply exact physical monitor bounds in one atomic `SetWindowPos` call so
    /// Windows DWM can never draw a classic titlebar and WebView2 never drifts past the monitor edge.
    pub fn enforce_pure_popup_bounds(
        hwnd: *mut c_void,
        phys_x: i32,
        phys_y: i32,
        phys_w: i32,
        phys_h: i32,
    ) {
        const HWND_TOPMOST: isize = -1;
        unsafe {
            let current = GetWindowLongW(hwnd, GWL_STYLE) as u32;
            let desired =
                WS_POPUP | WS_CLIPSIBLINGS | WS_CLIPCHILDREN | (current & WS_VISIBLE);
            let cur_ex = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
            let des_ex = cur_ex
                & !(WS_EX_DLGMODALFRAME | WS_EX_WINDOWEDGE | WS_EX_CLIENTEDGE | WS_EX_STATICEDGE);
            let mut flags = SWP_NOACTIVATE;
            if current != desired {
                SetWindowLongW(hwnd, GWL_STYLE, desired as i32);
                flags |= SWP_FRAMECHANGED;
            }
            if cur_ex != des_ex {
                SetWindowLongW(hwnd, GWL_EXSTYLE, des_ex as i32);
                flags |= SWP_FRAMECHANGED;
            }
            SetWindowPos(
                hwnd as isize,
                HWND_TOPMOST,
                phys_x,
                phys_y,
                phys_w,
                phys_h,
                flags,
            );
        }
    }

    pub fn clear_window_region(hwnd: *mut c_void) {
        unsafe {
            let _ = SetWindowRgn(hwnd, core::ptr::null_mut(), 1);
        }
    }

    pub fn apply_rects_region(hwnd: *mut c_void, rects: &[(i32, i32, i32, i32)]) {
        if rects.is_empty() {
            clear_window_region(hwnd);
            return;
        }
        unsafe {
            let (l0, t0, r0, b0) = rects[0];
            let acc = CreateRectRgn(l0, t0, r0, b0);
            if acc.is_null() {
                return;
            }
            for &(l, t, r, b) in &rects[1..] {
                let next = CreateRectRgn(l, t, r, b);
                if !next.is_null() {
                    let _ = CombineRgn(acc, acc, next, RGN_OR);
                    let _ = DeleteObject(next as isize);
                }
            }
            // Ownership of `acc` transfers to Windows on success; free only if SetWindowRgn fails.
            if SetWindowRgn(hwnd, acc, 1) == 0 {
                let _ = DeleteObject(acc as isize);
            }
        }
    }
}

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
    sync_overlay_window_with_hover(app, cfg, false);
}

/// Synchronize the `"overlay"` WebviewWindow, optionally expanding the Win32 region for the battery hover card.
pub fn sync_overlay_window_with_hover(
    app: &tauri::AppHandle,
    cfg: &OverlayConfig,
    battery_hovered: bool,
) {
    if !cfg.enabled {
        if let Some(win) = app.get_webview_window(OVERLAY_WINDOW_LABEL) {
            let _ = win.hide();
        }
        return;
    }

    const TILE_W: f64 = 76.0;
    const TILE_H: f64 = 24.0;
    let enabled_tiles: Vec<_> = cfg.tiles.iter().filter(|t| t.enabled).collect();
    if enabled_tiles.is_empty() {
        if let Some(win) = app.get_webview_window(OVERLAY_WINDOW_LABEL) {
            let _ = win.hide();
        }
        return;
    }

    let monitors = app.available_monitors().unwrap_or_default();
    let target_mon = monitors
        .get(cfg.monitor_index)
        .or_else(|| monitors.first());

    let (phys_x, phys_y, phys_w, phys_h, mon_x, mon_y, mon_w, mon_h, dpi_scale) =
        if let Some(m) = target_mon {
            let s = m.scale_factor().max(0.5);
            let pos = m.position();
            let size = m.size();
            (
                pos.x,
                pos.y,
                size.width,
                size.height,
                (pos.x as f64) / s,
                (pos.y as f64) / s,
                (size.width as f64) / s,
                (size.height as f64) / s,
                s,
            )
        } else {
            (0, 0, 1920, 1080, 0.0, 0.0, 1920.0, 1080.0, 1.0)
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
        .inner_size(mon_w, mon_h)
        .position(mon_x, mon_y)
        .build()
        {
            Ok(w) => w,
            Err(e) => {
                log::warn!("Failed to create overlay window: {e}");
                return;
            }
        }
    };

    #[cfg(windows)]
    if let Ok(hwnd) = win.hwnd() {
        let raw_hwnd = hwnd.0 as *mut core::ffi::c_void;
        win_rgn::enforce_pure_popup_bounds(
            raw_hwnd,
            phys_x,
            phys_y,
            phys_w as i32,
            phys_h as i32,
        );
    }

    let _ = win.set_always_on_top(true);
    let _ = win.set_position(PhysicalPosition::new(phys_x, phys_y));
    let _ = win.set_size(PhysicalSize::new(phys_w, phys_h));
    let _ = win.set_ignore_cursor_events(cfg.locked);

    #[cfg(windows)]
    if let Ok(hwnd) = win.hwnd() {
        let raw_hwnd = hwnd.0 as *mut core::ffi::c_void;
        if cfg.locked {
            // Full monitor click-through; clear region so nothing ever clips.
            win_rgn::clear_window_region(raw_hwnd);
        } else {
            // Clip window strictly to enabled tile rectangles in physical pixels so empty space
            // around or between tiles passes clicks straight through to the desktop/game.
            let scale = cfg.scale.clamp(0.6, 2.0);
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

            let (anchor_x, anchor_y) = match cfg.anchor.as_str() {
                "top-left" => (0.0, 0.0),
                "top-right" => (mon_w - scaled_w, 0.0),
                "bottom-left" => (0.0, mon_h - scaled_h),
                "bottom-right" => (mon_w - scaled_w, mon_h - scaled_h),
                _ => {
                    let px = cfg.pos_x.clamp(0.0, 100.0) / 100.0;
                    let py = cfg.pos_y.clamp(0.0, 100.0) / 100.0;
                    (mon_w * px - scaled_w * px, mon_h * py - scaled_h * py)
                }
            };

            let mut rects: Vec<(i32, i32, i32, i32)> = Vec::with_capacity(enabled_tiles.len() + 1);
            for t in &enabled_tiles {
                let lx = anchor_x + (t.x - min_x) * scale;
                let ly = anchor_y + (t.y - min_y) * scale;
                let lw = TILE_W * scale;
                let lh = TILE_H * scale;
                let l = (lx * dpi_scale).floor() as i32;
                let top = (ly * dpi_scale).floor() as i32;
                let r = ((lx + lw) * dpi_scale).ceil() as i32;
                let b = ((ly + lh) * dpi_scale).ceil() as i32;
                rects.push((l, top, r, b));
            }
            if battery_hovered {
                // Temporarily include generous popover area around the entire overlay bounds while hovered
                // so the battery detail card is never clipped regardless of anchor or language width.
                let pad_x = 280.0;
                let pad_y = 200.0;
                let pl = ((anchor_x - pad_x).max(0.0) * dpi_scale).floor() as i32;
                let pt = ((anchor_y - pad_y).max(0.0) * dpi_scale).floor() as i32;
                let pr = ((anchor_x + scaled_w + pad_x).min(mon_w) * dpi_scale).ceil() as i32;
                let pb = ((anchor_y + scaled_h + pad_y).min(mon_h) * dpi_scale).ceil() as i32;
                rects.push((pl, pt, pr, pb));
            }
            win_rgn::apply_rects_region(raw_hwnd, &rects);
        }
    }

    let _ = win.show();
    #[cfg(windows)]
    if let Ok(hwnd) = win.hwnd() {
        let raw_hwnd = hwnd.0 as *mut core::ffi::c_void;
        win_rgn::enforce_pure_popup_bounds(
            raw_hwnd,
            phys_x,
            phys_y,
            phys_w as i32,
            phys_h as i32,
        );
    }
    let _ = win.emit("overlay-config-synced", cfg);
}
