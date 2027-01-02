//! Windows taskbar overlay badge (`ITaskbarList3::SetOverlayIcon`) for unread
//! support tickets and personal notifications.
//!
//! Implemented with pure Win32 / COM FFI (zero extra crate dependencies).

use std::sync::atomic::{AtomicU32, Ordering};
use tauri::{AppHandle, Manager};

static LAST_BADGE_COUNT: AtomicU32 = AtomicU32::new(0);

pub fn last_badge_count() -> u32 {
    LAST_BADGE_COUNT.load(Ordering::Acquire)
}

pub fn set_taskbar_unread_badge(app: &AppHandle, count: u32) {
    let clamped = count.min(999);
    LAST_BADGE_COUNT.store(clamped, Ordering::Release);
    apply_badge_to_main_window(app, clamped);
}

pub fn reapply_taskbar_unread_badge(app: &AppHandle) {
    let count = LAST_BADGE_COUNT.load(Ordering::Acquire);
    if count > 0 {
        apply_badge_to_main_window(app, count);
    }
}

/// Format badge text (`"1"`..`"99"`, or `"99+"` when `count > 99`).
pub fn format_badge_label(count: u32) -> String {
    if count > 99 {
        "99+".to_string()
    } else {
        count.to_string()
    }
}

/// Compact 3x5 bitmap glyphs for digits and `+` (scaled cleanly onto 32x32 ARGB).
fn glyph_rows(ch: char) -> [u8; 5] {
    match ch {
        '0' => [0b111, 0b101, 0b101, 0b101, 0b111],
        '1' => [0b010, 0b110, 0b010, 0b010, 0b111],
        '2' => [0b111, 0b001, 0b111, 0b100, 0b111],
        '3' => [0b111, 0b001, 0b111, 0b001, 0b111],
        '4' => [0b101, 0b101, 0b111, 0b001, 0b001],
        '5' => [0b111, 0b100, 0b111, 0b001, 0b111],
        '6' => [0b111, 0b100, 0b111, 0b101, 0b111],
        '7' => [0b111, 0b001, 0b010, 0b010, 0b010],
        '8' => [0b111, 0b101, 0b111, 0b101, 0b111],
        '9' => [0b111, 0b101, 0b111, 0b001, 0b111],
        '+' => [0b000, 0b010, 0b111, 0b010, 0b000],
        _ => [0; 5],
    }
}

/// Render a 32x32 BGRA pixel buffer (antialiased red badge circle + dark rim + crisp white count).
pub fn render_badge_bgra32(count: u32) -> [u8; 32 * 32 * 4] {
    let mut buf = [0u8; 32 * 32 * 4];
    if count == 0 {
        return buf;
    }

    let label = format_badge_label(count);
    let chars: Vec<char> = label.chars().collect();

    let is_pill = chars.len() >= 3;
    let cx = 15.5_f32;
    let cy = 15.5_f32;
    let outer_r = if is_pill { 13.0_f32 } else { 14.0_f32 };
    let inner_r = outer_r - 1.5_f32;
    let half_span_x = if is_pill { 3.0_f32 } else { 0.0_f32 };

    // 1) Antialiased pill/circle with dark rim for contrast on any taskbar color
    for y in 0..32_usize {
        for x in 0..32_usize {
            let px = x as f32;
            let py = y as f32;
            let clamped_x = px.clamp(cx - half_span_x, cx + half_span_x);
            let dx = px - clamped_x;
            let dy = py - cy;
            let dist = (dx * dx + dy * dy).sqrt();

            let cov_outer = (outer_r + 0.5 - dist).clamp(0.0, 1.0);
            if cov_outer <= 0.0 {
                continue;
            }
            let cov_inner = (inner_r + 0.5 - dist).clamp(0.0, 1.0);
            // Red fill (#EF4444) inside, dark rim (#111113) around the edge
            let r = (239.0_f32 * cov_inner + 17.0_f32 * (1.0 - cov_inner)).round() as u8;
            let g = (68.0_f32 * cov_inner + 17.0_f32 * (1.0 - cov_inner)).round() as u8;
            let b = (68.0_f32 * cov_inner + 19.0_f32 * (1.0 - cov_inner)).round() as u8;
            let a = (cov_outer * 255.0).round().clamp(0.0, 255.0) as u8;

            let idx = (y * 32 + x) * 4;
            buf[idx] = b;
            buf[idx + 1] = g;
            buf[idx + 2] = r;
            buf[idx + 3] = a;
        }
    }

    // 2) White bitmap digits centered inside the badge
    let (scale_x, scale_y, gap) = match chars.len() {
        1 => (3_usize, 3_usize, 0_usize),
        2 => (2_usize, 3_usize, 2_usize),
        _ => (2_usize, 2_usize, 1_usize),
    };
    let glyph_w = 3 * scale_x;
    let glyph_h = 5 * scale_y;
    let total_w = chars.len() * glyph_w + chars.len().saturating_sub(1) * gap;
    let start_x = (32_usize.saturating_sub(total_w)) / 2;
    let start_y = (32_usize.saturating_sub(glyph_h)) / 2;

    for (ci, ch) in chars.iter().enumerate() {
        let rows = glyph_rows(*ch);
        let gx = start_x + ci * (glyph_w + gap);
        for (ry, bits) in rows.iter().enumerate() {
            for rx in 0..3_usize {
                if (bits & (1 << (2 - rx))) == 0 {
                    continue;
                }
                for sy in 0..scale_y {
                    for sx in 0..scale_x {
                        let px = gx + rx * scale_x + sx;
                        let py = start_y + ry * scale_y + sy;
                        if px < 32 && py < 32 {
                            let idx = (py * 32 + px) * 4;
                            buf[idx] = 0xFF;
                            buf[idx + 1] = 0xFF;
                            buf[idx + 2] = 0xFF;
                            buf[idx + 3] = 0xFF;
                        }
                    }
                }
            }
        }
    }

    buf
}

#[cfg(not(windows))]
fn apply_badge_to_main_window(_app: &AppHandle, _count: u32) {}

#[cfg(windows)]
fn apply_badge_to_main_window(app: &AppHandle, count: u32) {
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    let Ok(hwnd_val) = win.hwnd() else {
        return;
    };
    let hwnd = hwnd_val.0 as isize;
    if hwnd == 0 {
        return;
    }

    let desc = if count > 0 {
        Some(format!("{} unread notifications", format_badge_label(count)))
    } else {
        None
    };

    // COM ITaskbarList3 must run on a thread with CoInitializeEx initialized.
    let _ = std::thread::spawn(move || unsafe {
        win32::set_window_overlay_badge(hwnd, count, desc.as_deref());
    })
    .join();
}

#[cfg(windows)]
mod win32 {
    use super::render_badge_bgra32;
    use std::ffi::c_void;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr;

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct GUID {
        data1: u32,
        data2: u16,
        data3: u16,
        data4: [u8; 8],
    }

    #[repr(C)]
    struct BITMAPINFOHEADER {
        bi_size: u32,
        bi_width: i32,
        bi_height: i32,
        bi_planes: u16,
        bi_bit_count: u16,
        bi_compression: u32,
        bi_size_image: u32,
        bi_x_pels_per_meter: i32,
        bi_y_pels_per_meter: i32,
        bi_clr_used: u32,
        bi_clr_important: u32,
    }

    #[repr(C)]
    struct BITMAPINFO {
        bmi_header: BITMAPINFOHEADER,
        bmi_colors: [u32; 1],
    }

    #[repr(C)]
    struct ICONINFO {
        f_icon: i32,
        x_hotspot: u32,
        y_hotspot: u32,
        hbm_mask: isize,
        hbm_color: isize,
    }

    #[repr(C)]
    struct ITaskbarList3Vtbl {
        _query_interface: usize,
        _add_ref: usize,
        release: unsafe extern "system" fn(*mut c_void) -> u32,
        hr_init: unsafe extern "system" fn(*mut c_void) -> i32,
        _add_tab: usize,
        _delete_tab: usize,
        _activate_tab: usize,
        _set_active_alt: usize,
        _mark_fullscreen_window: usize,
        _set_progress_value: usize,
        _set_progress_state: usize,
        _register_tab: usize,
        _unregister_tab: usize,
        _set_tab_order: usize,
        _set_tab_active: usize,
        _thumb_bar_add_buttons: usize,
        _thumb_bar_update_buttons: usize,
        _thumb_bar_set_image_list: usize,
        set_overlay_icon: unsafe extern "system" fn(*mut c_void, isize, isize, *const u16) -> i32,
        _set_thumbnail_tooltip: usize,
        _set_thumbnail_clip: usize,
    }

    const CLSID_TASKBAR_LIST: GUID = GUID {
        data1: 0x56FD_F344,
        data2: 0xFD6D,
        data3: 0x11D0,
        data4: [0x95, 0x8A, 0x00, 0x60, 0x97, 0xC9, 0xA0, 0x90],
    };
    const IID_ITASKBAR_LIST3: GUID = GUID {
        data1: 0xEA1A_FB91,
        data2: 0x9E28,
        data3: 0x4B86,
        data4: [0x90, 0xE9, 0x9E, 0x9F, 0x8A, 0x5E, 0xEF, 0xAF],
    };

    const COINIT_APARTMENTTHREADED: u32 = 0x2;
    const CLSCTX_INPROC_SERVER: u32 = 0x1;
    const BI_RGB: u32 = 0;
    const DIB_RGB_COLORS: u32 = 0;

    #[link(name = "ole32")]
    unsafe extern "system" {
        fn CoInitializeEx(pv_reserved: *mut c_void, dw_co_init: u32) -> i32;
        fn CoUninitialize();
        fn CoCreateInstance(
            rclsid: *const GUID,
            p_unk_outer: *mut c_void,
            dw_cls_context: u32,
            riid: *const GUID,
            ppv: *mut *mut c_void,
        ) -> i32;
    }

    #[link(name = "gdi32")]
    unsafe extern "system" {
        #[allow(clashing_extern_declarations)]
        fn CreateDIBSection(
            hdc: isize,
            pbmi: *const BITMAPINFO,
            usage: u32,
            ppv_bits: *mut *mut u8,
            h_section: isize,
            offset: u32,
        ) -> isize;
        fn CreateBitmap(
            n_width: i32,
            n_height: i32,
            n_planes: u32,
            n_bit_count: u32,
            lp_bits: *const c_void,
        ) -> isize;
        fn DeleteObject(ho: isize) -> i32;
    }

    #[link(name = "user32")]
    unsafe extern "system" {
        fn CreateIconIndirect(piconinfo: *const ICONINFO) -> isize;
        fn DestroyIcon(hicon: isize) -> i32;
    }

    unsafe fn create_badge_hicon(count: u32) -> isize {
        let pixels = render_badge_bgra32(count);
        let bmi = BITMAPINFO {
            bmi_header: BITMAPINFOHEADER {
                bi_size: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                bi_width: 32,
                bi_height: -32, // top-down DIB
                bi_planes: 1,
                bi_bit_count: 32,
                bi_compression: BI_RGB,
                bi_size_image: 0,
                bi_x_pels_per_meter: 0,
                bi_y_pels_per_meter: 0,
                bi_clr_used: 0,
                bi_clr_important: 0,
            },
            bmi_colors: [0],
        };
        let mut bits_ptr: *mut u8 = ptr::null_mut();
        let hbm_color = unsafe {
            CreateDIBSection(0, &bmi, DIB_RGB_COLORS, &mut bits_ptr, 0, 0)
        };
        if hbm_color == 0 || bits_ptr.is_null() {
            if hbm_color != 0 {
                unsafe {
                    DeleteObject(hbm_color);
                }
            }
            return 0;
        }
        unsafe {
            ptr::copy_nonoverlapping(pixels.as_ptr(), bits_ptr, pixels.len());
        }
        // Monochrome mask (32x32, 1bpp = 4 bytes/row * 32 = 128 bytes); 0 = use alpha channel
        let mask_bits = [0u8; 128];
        let hbm_mask = unsafe { CreateBitmap(32, 32, 1, 1, mask_bits.as_ptr() as *const c_void) };
        if hbm_mask == 0 {
            unsafe {
                DeleteObject(hbm_color);
            }
            return 0;
        }
        let info = ICONINFO {
            f_icon: 1,
            x_hotspot: 0,
            y_hotspot: 0,
            hbm_mask,
            hbm_color,
        };
        let hicon = unsafe { CreateIconIndirect(&info) };
        unsafe {
            DeleteObject(hbm_mask);
            DeleteObject(hbm_color);
        }
        hicon
    }

    pub unsafe fn set_window_overlay_badge(hwnd: isize, count: u32, desc: Option<&str>) {
        let hr_init_com = unsafe { CoInitializeEx(ptr::null_mut(), COINIT_APARTMENTTHREADED) };
        let should_uninit = hr_init_com >= 0;

        let mut obj: *mut c_void = ptr::null_mut();
        let hr_create = unsafe {
            CoCreateInstance(
                &CLSID_TASKBAR_LIST,
                ptr::null_mut(),
                CLSCTX_INPROC_SERVER,
                &IID_ITASKBAR_LIST3,
                &mut obj,
            )
        };
        if hr_create >= 0 && !obj.is_null() {
            let vtbl = unsafe { *(obj as *const *const ITaskbarList3Vtbl) };
            let _ = unsafe { ((*vtbl).hr_init)(obj) };

            let hicon = if count > 0 {
                unsafe { create_badge_hicon(count) }
            } else {
                0
            };
            let wide_desc: Option<Vec<u16>> = desc.map(|s| {
                std::ffi::OsStr::new(s)
                    .encode_wide()
                    .chain(std::iter::once(0))
                    .collect()
            });
            let desc_ptr = wide_desc
                .as_ref()
                .map(|v| v.as_ptr())
                .unwrap_or(ptr::null());

            let _ = unsafe { ((*vtbl).set_overlay_icon)(obj, hwnd, hicon, desc_ptr) };
            if hicon != 0 {
                unsafe {
                    DestroyIcon(hicon);
                }
            }
            unsafe {
                ((*vtbl).release)(obj);
            }
        }

        if should_uninit {
            unsafe {
                CoUninitialize();
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn format_badge_label_clamps_over_99() {
        assert_eq!(format_badge_label(1), "1");
        assert_eq!(format_badge_label(12), "12");
        assert_eq!(format_badge_label(99), "99");
        assert_eq!(format_badge_label(100), "99+");
    }

    #[test]
    fn render_badge_bgra32_produces_red_circle_and_white_digits() {
        assert!(render_badge_bgra32(0).iter().all(|&b| b == 0));
        let buf = render_badge_bgra32(5);
        let has_red = buf.chunks_exact(4).any(|p| p[2] > 200 && p[1] < 100 && p[3] > 200);
        let has_white = buf.chunks_exact(4).any(|p| p[0] == 255 && p[1] == 255 && p[2] == 255 && p[3] == 255);
        assert!(has_red);
        assert!(has_white);
    }
}
