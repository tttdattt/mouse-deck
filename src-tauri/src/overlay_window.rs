//! Transparent, always-on-top Desktop Overlay window manager (Tauri v2).
//!
//! Uses a full-monitor transparent `"overlay"` WebviewWindow paired with:
//! - `set_ignore_cursor_events(true)` when Locked (100% click-through)
//! - Win32 `SetWindowRgn` clipped strictly to the union of enabled tile rectangles
//!   when Unlocked so empty canvas space NEVER blocks desktop/game clicks!

use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
#[cfg(not(windows))]
use tauri::{PhysicalPosition, PhysicalSize};

use crate::models::{MonitorInfo, OverlayConfig};

pub const OVERLAY_WINDOW_LABEL: &str = "overlay";

#[cfg(windows)]
mod win_rgn {
    use core::ffi::c_void;

    const RGN_OR: i32 = 2;
    const GWL_STYLE: i32 = -16;
    const GWL_EXSTYLE: i32 = -20;
    const WS_EX_DLGMODALFRAME: u32 = 0x0000_0001;
    const WS_EX_TOPMOST: u32 = 0x0000_0008;
    const WS_EX_TRANSPARENT: u32 = 0x0000_0020;
    const WS_EX_TOOLWINDOW: u32 = 0x0000_0080;
    const WS_EX_WINDOWEDGE: u32 = 0x0000_0100;
    const WS_EX_CLIENTEDGE: u32 = 0x0000_0200;
    const WS_EX_STATICEDGE: u32 = 0x0002_0000;
    const WS_EX_APPWINDOW: u32 = 0x0004_0000;
    const WS_EX_LAYERED: u32 = 0x0008_0000;
    const WS_EX_NOACTIVATE: u32 = 0x0800_0000;
    const WS_POPUP: u32 = 0x8000_0000;
    const WS_VISIBLE: u32 = 0x1000_0000;
    const WS_CLIPSIBLINGS: u32 = 0x0400_0000;
    const WS_CLIPCHILDREN: u32 = 0x0200_0000;
    const SWP_NOACTIVATE: u32 = 0x0010;
    const SWP_FRAMECHANGED: u32 = 0x0020;
    const SWP_SHOWWINDOW: u32 = 0x0040;
    const SW_HIDE: i32 = 0;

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
        fn ShowWindow(hwnd: isize, n_cmd_show: i32) -> i32;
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

    /// Compute pure `WS_POPUP` style and borderless extended style masks,
    /// stripping caption/system-menu/thick-frame/edge/appwindow flags while
    /// enforcing `WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE` and
    /// toggling `WS_EX_TRANSPARENT | WS_EX_LAYERED` according to `locked`.
    pub fn compute_popup_style_masks(
        current_style: u32,
        current_ex_style: u32,
        locked: bool,
    ) -> (u32, u32) {
        let desired_style =
            WS_POPUP | WS_CLIPSIBLINGS | WS_CLIPCHILDREN | (current_style & WS_VISIBLE);
        let mut desired_ex_style = (current_ex_style
            & !(WS_EX_DLGMODALFRAME
                | WS_EX_WINDOWEDGE
                | WS_EX_CLIENTEDGE
                | WS_EX_STATICEDGE
                | WS_EX_APPWINDOW
                | WS_EX_TRANSPARENT
                | WS_EX_LAYERED))
            | WS_EX_TOPMOST
            | WS_EX_TOOLWINDOW
            | WS_EX_NOACTIVATE;
        if locked {
            desired_ex_style |= WS_EX_TRANSPARENT | WS_EX_LAYERED;
        }
        (desired_style, desired_ex_style)
    }

    /// Hide the overlay window directly via Win32 `ShowWindow(SW_HIDE)` without
    /// going through `tao`'s `apply_diff` (which re-injects `WS_CAPTION`).
    pub fn hide_window(hwnd: *mut c_void) {
        unsafe {
            let _ = ShowWindow(hwnd as isize, SW_HIDE);
        }
    }

    /// Force pure `WS_POPUP` style (no `WS_CAPTION`, no `WS_THICKFRAME`, no `WS_BORDER`),
    /// update click-through (`WS_EX_TRANSPARENT | WS_EX_LAYERED`), clip `SetWindowRgn`
    /// BEFORE showing, and apply exact physical monitor bounds in one atomic `SetWindowPos`
    /// call. Never invokes `tao` setters (`set_ignore_cursor_events`/`show`/`set_size`),
    /// so `tao`'s `apply_diff` can never re-inject `WS_CAPTION | WS_SYSMENU | WS_EX_WINDOWEDGE`,
    /// and never sets `DWMNCRP_DISABLED` (which forces Windows Classic titlebar rendering).
    pub fn sync_pure_popup_window(
        hwnd: *mut c_void,
        phys_x: i32,
        phys_y: i32,
        phys_w: i32,
        phys_h: i32,
        locked: bool,
        rects: &[(i32, i32, i32, i32)],
    ) {
        const HWND_TOPMOST: isize = -1;
        unsafe {
            let current = GetWindowLongW(hwnd, GWL_STYLE) as u32;
            let cur_ex = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
            let (desired, des_ex) = compute_popup_style_masks(current, cur_ex, locked);
            let mut flags = SWP_NOACTIVATE | SWP_SHOWWINDOW;
            if current != desired {
                SetWindowLongW(hwnd, GWL_STYLE, desired as i32);
                flags |= SWP_FRAMECHANGED;
            }
            if cur_ex != des_ex {
                SetWindowLongW(hwnd, GWL_EXSTYLE, des_ex as i32);
                flags |= SWP_FRAMECHANGED;
            }
            if locked {
                clear_window_region(hwnd);
            } else {
                apply_rects_region(hwnd, rects);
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

fn hide_overlay_window(app: &tauri::AppHandle, win: &tauri::WebviewWindow) {
    #[cfg(windows)]
    {
        let win_for_main = win.clone();
        let _ = app.run_on_main_thread(move || {
            if let Ok(hwnd) = win_for_main.hwnd() {
                win_rgn::hide_window(hwnd.0 as *mut core::ffi::c_void);
            }
        });
    }
    #[cfg(not(windows))]
    {
        let _ = app;
        let _ = win.hide();
    }
}

/// Synchronize the `"overlay"` WebviewWindow, optionally expanding the Win32 region for the battery hover card.
pub fn sync_overlay_window_with_hover(
    app: &tauri::AppHandle,
    cfg: &OverlayConfig,
    battery_hovered: bool,
) {
    if !cfg.enabled {
        if let Some(win) = app.get_webview_window(OVERLAY_WINDOW_LABEL) {
            hide_overlay_window(app, &win);
        }
        return;
    }

    const TILE_W: f64 = 76.0;
    const TILE_H: f64 = 24.0;
    let enabled_tiles: Vec<_> = cfg.tiles.iter().filter(|t| t.enabled).collect();
    if enabled_tiles.is_empty() {
        if let Some(win) = app.get_webview_window(OVERLAY_WINDOW_LABEL) {
            hide_overlay_window(app, &win);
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
        .minimizable(false)
        .maximizable(false)
        .closable(false)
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

    #[cfg(not(windows))]
    {
        let _ = dpi_scale;
        let _ = battery_hovered;
        let _ = win.set_always_on_top(true);
        let _ = win.set_position(PhysicalPosition::new(phys_x, phys_y));
        let _ = win.set_size(PhysicalSize::new(phys_w, phys_h));
        let _ = win.set_ignore_cursor_events(cfg.locked);
        let _ = win.show();
    }

    #[cfg(windows)]
    {
        let rects: Vec<(i32, i32, i32, i32)> = if cfg.locked {
            Vec::new()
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

            let mut out: Vec<(i32, i32, i32, i32)> = Vec::with_capacity(enabled_tiles.len() + 1);
            for t in &enabled_tiles {
                let lx = anchor_x + (t.x - min_x) * scale;
                let ly = anchor_y + (t.y - min_y) * scale;
                let lw = TILE_W * scale;
                let lh = TILE_H * scale;
                let l = (lx * dpi_scale).floor() as i32;
                let top = (ly * dpi_scale).floor() as i32;
                let r = ((lx + lw) * dpi_scale).ceil() as i32;
                let b = ((ly + lh) * dpi_scale).ceil() as i32;
                out.push((l, top, r, b));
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
                out.push((pl, pt, pr, pb));
            }
            out
        };

        // Manage style, click-through, region clipping, bounds, and visibility purely via
        // Win32 on the main UI thread so `tao`'s `apply_diff` is NEVER triggered after
        // creation and can never re-inject `WS_CAPTION | WS_SYSMENU | WS_EX_WINDOWEDGE`.
        let win_for_main = win.clone();
        let locked = cfg.locked;
        let _ = app.run_on_main_thread(move || {
            if let Ok(hwnd) = win_for_main.hwnd() {
                let raw_hwnd = hwnd.0 as *mut core::ffi::c_void;
                win_rgn::sync_pure_popup_window(
                    raw_hwnd,
                    phys_x,
                    phys_y,
                    phys_w as i32,
                    phys_h as i32,
                    locked,
                    &rects,
                );
            }
        });
    }
    let _ = win.emit("overlay-config-synced", cfg);
}

#[cfg(all(test, windows))]
mod tests {
    use super::win_rgn::compute_popup_style_masks;

    #[test]
    fn compute_popup_style_masks_strips_tao_caption_and_edges_while_preserving_overlay_flags() {
        const WS_CAPTION: u32 = 0x00C0_0000;
        const WS_SYSMENU: u32 = 0x0008_0000;
        const WS_THICKFRAME: u32 = 0x0004_0000;
        const WS_MINIMIZEBOX: u32 = 0x0002_0000;
        const WS_MAXIMIZEBOX: u32 = 0x0001_0000;
        const WS_VISIBLE: u32 = 0x1000_0000;
        const WS_POPUP: u32 = 0x8000_0000;
        const WS_CLIPSIBLINGS: u32 = 0x0400_0000;
        const WS_CLIPCHILDREN: u32 = 0x0200_0000;

        const WS_EX_DLGMODALFRAME: u32 = 0x0000_0001;
        const WS_EX_TOPMOST: u32 = 0x0000_0008;
        const WS_EX_TRANSPARENT: u32 = 0x0000_0020;
        const WS_EX_TOOLWINDOW: u32 = 0x0000_0080;
        const WS_EX_WINDOWEDGE: u32 = 0x0000_0100;
        const WS_EX_CLIENTEDGE: u32 = 0x0000_0200;
        const WS_EX_STATICEDGE: u32 = 0x0002_0000;
        const WS_EX_APPWINDOW: u32 = 0x0004_0000;
        const WS_EX_LAYERED: u32 = 0x0008_0000;
        const WS_EX_NOACTIVATE: u32 = 0x0800_0000;

        let tao_style = WS_CAPTION
            | WS_SYSMENU
            | WS_THICKFRAME
            | WS_MINIMIZEBOX
            | WS_MAXIMIZEBOX
            | WS_CLIPSIBLINGS
            | WS_VISIBLE;
        let tao_ex_style = WS_EX_TOPMOST
            | WS_EX_APPWINDOW
            | WS_EX_WINDOWEDGE
            | WS_EX_DLGMODALFRAME
            | WS_EX_CLIENTEDGE
            | WS_EX_STATICEDGE;

        // Locked: click-through enabled via WS_EX_TRANSPARENT | WS_EX_LAYERED
        let (locked_style, locked_ex) = compute_popup_style_masks(tao_style, tao_ex_style, true);
        assert_eq!(
            locked_style,
            WS_POPUP | WS_CLIPSIBLINGS | WS_CLIPCHILDREN | WS_VISIBLE
        );
        assert_eq!(
            locked_style & (WS_CAPTION | WS_SYSMENU | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX),
            0
        );
        assert_eq!(
            locked_ex,
            WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT | WS_EX_LAYERED
        );
        assert_eq!(
            locked_ex
                & (WS_EX_WINDOWEDGE
                    | WS_EX_DLGMODALFRAME
                    | WS_EX_CLIENTEDGE
                    | WS_EX_STATICEDGE
                    | WS_EX_APPWINDOW),
            0
        );

        // Unlocked: click-through cleared, still pure WS_POPUP + TOOLWINDOW + NOACTIVATE
        let (unlocked_style, unlocked_ex) =
            compute_popup_style_masks(tao_style, locked_ex, false);
        assert_eq!(
            unlocked_style,
            WS_POPUP | WS_CLIPSIBLINGS | WS_CLIPCHILDREN | WS_VISIBLE
        );
        assert_eq!(
            unlocked_ex,
            WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE
        );
        assert_eq!(unlocked_ex & (WS_EX_TRANSPARENT | WS_EX_LAYERED), 0);
    }
}
