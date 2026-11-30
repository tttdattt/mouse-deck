use std::ffi::OsStr;
use std::os::windows::ffi::OsStrExt;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};

#[derive(Clone)]
enum OsdPlacement {
    TopRight,
    AboveTaskbar { anchor_x: i32, taskbar_top_y: i32 },
}

#[derive(Clone)]
struct OsdMessage {
    title: String,
    value: String,
    accent_rgb: [u8; 3],
    expires_at: Option<Instant>, // None = persistent while hovered
    placement: OsdPlacement,
    seq: u64,
}

static OSD_STATE: OnceLock<Mutex<Option<OsdMessage>>> = OnceLock::new();
static OSD_STARTED: AtomicBool = AtomicBool::new(false);
static OSD_SEQ: AtomicU64 = AtomicU64::new(0);

fn state() -> &'static Mutex<Option<OsdMessage>> {
    OSD_STATE.get_or_init(|| Mutex::new(None))
}

pub fn show_osd(enabled: bool, title: &str, value: &str, accent_rgb: [u8; 3]) {
    if !enabled {
        return;
    }
    start_osd_thread();
    let seq = OSD_SEQ.fetch_add(1, Ordering::Relaxed) + 1;
    if let Ok(mut guard) = state().lock() {
        *guard = Some(OsdMessage {
            title: title.to_string(),
            value: value.to_string(),
            accent_rgb,
            expires_at: Some(Instant::now() + Duration::from_millis(1500)),
            placement: OsdPlacement::TopRight,
            seq,
        });
    }
}

pub fn show_hover_card(
    anchor_x: i32,
    taskbar_top_y: i32,
    title: &str,
    value: &str,
    accent_rgb: [u8; 3],
) {
    start_osd_thread();
    let seq = OSD_SEQ.fetch_add(1, Ordering::Relaxed) + 1;
    if let Ok(mut guard) = state().lock() {
        *guard = Some(OsdMessage {
            title: title.to_string(),
            value: value.to_string(),
            accent_rgb,
            expires_at: None,
            placement: OsdPlacement::AboveTaskbar {
                anchor_x,
                taskbar_top_y,
            },
            seq,
        });
    }
}

pub fn hide_hover_card() {
    if let Ok(mut guard) = state().lock() {
        if let Some(m) = guard.as_ref() {
            if matches!(m.placement, OsdPlacement::AboveTaskbar { .. }) {
                *guard = None;
            }
        }
    }
}

fn start_osd_thread() {
    if OSD_STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    thread::spawn(|| {
        run_osd_loop();
    });
}

type HWND = isize;
type HDC = isize;
type HBITMAP = isize;
type HFONT = isize;
type HGDIOBJ = isize;
type HINSTANCE = isize;
type LRESULT = isize;
type WPARAM = usize;
type LPARAM = isize;

#[repr(C)]
#[derive(Clone, Copy)]
struct POINT {
    x: i32,
    y: i32,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct SIZE {
    cx: i32,
    cy: i32,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct BLENDFUNCTION {
    blend_op: u8,
    blend_flags: u8,
    source_constant_alpha: u8,
    alpha_format: u8,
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
    bi_y_pels_per_meter: u32,
    bi_clr_used: u32,
    bi_clr_important: u32,
}

#[repr(C)]
struct BITMAPINFO {
    bmi_header: BITMAPINFOHEADER,
    bmi_colors: [u32; 1],
}

#[repr(C)]
struct WNDCLASSEXW {
    cb_size: u32,
    style: u32,
    lpfn_wnd_proc: extern "system" fn(HWND, u32, WPARAM, LPARAM) -> LRESULT,
    cb_cls_extra: i32,
    cb_wnd_extra: i32,
    h_instance: HINSTANCE,
    h_icon: isize,
    h_cursor: isize,
    h_br_background: isize,
    lpsz_menu_name: *const u16,
    lpsz_class_name: *const u16,
    h_icon_sm: isize,
}

#[repr(C)]
struct MSG {
    hwnd: HWND,
    message: u32,
    w_param: WPARAM,
    l_param: LPARAM,
    time: u32,
    pt: POINT,
}

const WS_POPUP: u32 = 0x8000_0000;
const WS_EX_LAYERED: u32 = 0x0008_0000;
const WS_EX_TRANSPARENT: u32 = 0x0000_0020;
const WS_EX_TOPMOST: u32 = 0x0000_0008;
const WS_EX_TOOLWINDOW: u32 = 0x0000_0080;
const WS_EX_NOACTIVATE: u32 = 0x0800_0000;
const SW_HIDE: i32 = 0;
const SW_SHOWNOACTIVATE: i32 = 4;
const HWND_TOPMOST: HWND = -1;
const SWP_NOACTIVATE: u32 = 0x0010;
const SWP_SHOWWINDOW: u32 = 0x0040;
const ULW_ALPHA: u32 = 0x0000_0002;
const AC_SRC_OVER: u8 = 0x00;
const AC_SRC_ALPHA: u8 = 0x01;
const PM_REMOVE: u32 = 0x0001;
type HMONITOR = isize;

#[repr(C)]
#[derive(Clone, Copy, Default)]
struct RECT {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

#[repr(C)]
struct MONITORINFO {
    cb_size: u32,
    rc_monitor: RECT,
    rc_work: RECT,
    dw_flags: u32,
}

const SM_CXSCREEN: i32 = 0;
const SM_CYSCREEN: i32 = 1;
const MONITOR_DEFAULTTONEAREST: u32 = 2;
const TRANSPARENT_BK: i32 = 1;
const CLEARTYPE_QUALITY: u32 = 5;

#[link(name = "user32")]
unsafe extern "system" {
    fn RegisterClassExW(lpwcx: *const WNDCLASSEXW) -> u16;
    fn CreateWindowExW(
        dw_ex_style: u32,
        lp_class_name: *const u16,
        lp_window_name: *const u16,
        dw_style: u32,
        x: i32,
        y: i32,
        n_width: i32,
        n_height: i32,
        h_wnd_parent: HWND,
        h_menu: isize,
        h_instance: HINSTANCE,
        lp_param: isize,
    ) -> HWND;
    fn DefWindowProcW(hwnd: HWND, msg: u32, w_param: WPARAM, l_param: LPARAM) -> LRESULT;
    fn PeekMessageW(
        lp_msg: *mut MSG,
        h_wnd: HWND,
        w_msg_min: u32,
        w_msg_max: u32,
        w_remove_msg: u32,
    ) -> i32;
    fn TranslateMessage(lp_msg: *const MSG) -> i32;
    fn DispatchMessageW(lp_msg: *const MSG) -> LRESULT;
    fn ShowWindow(h_wnd: HWND, n_cmd_show: i32) -> i32;
    fn SetWindowPos(
        h_wnd: HWND,
        h_wnd_insert_after: HWND,
        x: i32,
        y: i32,
        cx: i32,
        cy: i32,
        u_flags: u32,
    ) -> i32;
    fn GetSystemMetrics(n_index: i32) -> i32;
    fn MonitorFromPoint(pt: POINT, dw_flags: u32) -> HMONITOR;
    fn GetMonitorInfoW(h_monitor: HMONITOR, lpmi: *mut MONITORINFO) -> i32;
    fn GetDC(h_wnd: HWND) -> HDC;
    fn ReleaseDC(h_wnd: HWND, h_dc: HDC) -> i32;
    fn UpdateLayeredWindow(
        h_wnd: HWND,
        hdc_dst: HDC,
        ppt_dst: *const POINT,
        psize: *const SIZE,
        hdc_src: HDC,
        ppt_src: *const POINT,
        cr_key: u32,
        pblend: *const BLENDFUNCTION,
        dw_flags: u32,
    ) -> i32;
}

#[link(name = "gdi32")]
unsafe extern "system" {
    fn CreateCompatibleDC(hdc: HDC) -> HDC;
    fn DeleteDC(hdc: HDC) -> i32;
    fn CreateDIBSection(
        hdc: HDC,
        pbmi: *const BITMAPINFO,
        usage: u32,
        ppv_bits: *mut *mut u8,
        h_section: isize,
        offset: u32,
    ) -> HBITMAP;
    fn SelectObject(hdc: HDC, h: HGDIOBJ) -> HGDIOBJ;
    fn DeleteObject(ho: HGDIOBJ) -> i32;
    fn CreateFontW(
        c_height: i32,
        c_width: i32,
        c_escapement: i32,
        c_orientation: i32,
        c_weight: i32,
        b_italic: u32,
        b_underline: u32,
        b_strike_out: u32,
        i_char_set: u32,
        i_out_precision: u32,
        i_clip_precision: u32,
        i_quality: u32,
        i_pitch_and_family: u32,
        psz_face_name: *const u16,
    ) -> HFONT;
    fn SetBkMode(hdc: HDC, mode: i32) -> i32;
    fn SetTextColor(hdc: HDC, color: u32) -> u32;
    fn TextOutW(hdc: HDC, x: i32, y: i32, lp_string: *const u16, c: i32) -> i32;
    fn GetTextExtentPoint32W(hdc: HDC, lp_string: *const u16, c: i32, psizl: *mut SIZE) -> i32;
}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetModuleHandleW(lp_module_name: *const u16) -> HINSTANCE;
}

extern "system" fn osd_wnd_proc(hwnd: HWND, msg: u32, w_param: WPARAM, l_param: LPARAM) -> LRESULT {
    unsafe { DefWindowProcW(hwnd, msg, w_param, l_param) }
}

fn to_wide(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
}

/// Measures text width dynamically and paints the crisp `#111113` pill with 0 clipping.
/// Returns `(x, y, w, h)` placed on screen.
fn paint_osd_dynamic(hwnd: HWND, msg: &OsdMessage) -> (i32, i32, i32, i32) {
    unsafe {
        let screen_dc = GetDC(0);
        let mem_dc = CreateCompatibleDC(screen_dc);

        let font_title = CreateFontW(
            -12,
            0,
            0,
            0,
            500,
            0,
            0,
            0,
            1,
            0,
            0,
            CLEARTYPE_QUALITY,
            0,
            to_wide("Segoe UI").as_ptr(),
        );
        let font_val = CreateFontW(
            -14,
            0,
            0,
            0,
            600,
            0,
            0,
            0,
            1,
            0,
            0,
            CLEARTYPE_QUALITY,
            0,
            to_wide("Segoe UI").as_ptr(),
        );

        let title_u16: Vec<u16> = msg.title.encode_utf16().collect();
        let val_u16: Vec<u16> = msg.value.encode_utf16().collect();

        let mut sz_title = SIZE { cx: 0, cy: 0 };
        let mut sz_val = SIZE { cx: 0, cy: 0 };
        let old_f = SelectObject(mem_dc, font_title);
        GetTextExtentPoint32W(mem_dc, title_u16.as_ptr(), title_u16.len() as i32, &mut sz_title);
        SelectObject(mem_dc, font_val);
        GetTextExtentPoint32W(mem_dc, val_u16.as_ptr(), val_u16.len() as i32, &mut sz_val);
        SelectObject(mem_dc, old_f);

        let w = (sz_title.cx.max(sz_val.cx) + 34).clamp(160, 420);
        let h = 48;

        let get_work_area = |pt: POINT| -> RECT {
            let hmon = MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST);
            if hmon != 0 {
                let mut mi = MONITORINFO {
                    cb_size: std::mem::size_of::<MONITORINFO>() as u32,
                    rc_monitor: RECT::default(),
                    rc_work: RECT::default(),
                    dw_flags: 0,
                };
                if GetMonitorInfoW(hmon, &mut mi) != 0 {
                    return mi.rc_work;
                }
            }
            RECT {
                left: 0,
                top: 0,
                right: GetSystemMetrics(SM_CXSCREEN).max(800),
                bottom: GetSystemMetrics(SM_CYSCREEN).max(600),
            }
        };

        let (x, y) = match msg.placement {
            OsdPlacement::TopRight => {
                let work = get_work_area(POINT { x: 0, y: 0 });
                let cx = (work.right - w - 24).max(work.left + 8);
                let cy = work.top + 24;
                (cx, cy)
            }
            OsdPlacement::AboveTaskbar {
                anchor_x,
                taskbar_top_y,
            } => {
                let work = get_work_area(POINT {
                    x: anchor_x,
                    y: taskbar_top_y,
                });
                let min_x = work.left + 8;
                let max_x = (work.right - w - 8).max(min_x);
                let cx = (anchor_x - w / 2).clamp(min_x, max_x);
                let min_y = work.top + 8;
                let max_y = (work.bottom - h - 8).max(min_y);
                let cy = if taskbar_top_y <= work.top + 8 {
                    // Top-docked taskbar: place card just below the taskbar (inside top of work area)
                    min_y
                } else {
                    (taskbar_top_y - h - 8).clamp(min_y, max_y)
                };
                (cx, cy)
            }
        };

        let bmi = BITMAPINFO {
            bmi_header: BITMAPINFOHEADER {
                bi_size: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                bi_width: w,
                bi_height: -h,
                bi_planes: 1,
                bi_bit_count: 32,
                bi_compression: 0,
                bi_size_image: 0,
                bi_x_pels_per_meter: 0,
                bi_y_pels_per_meter: 0,
                bi_clr_used: 0,
                bi_clr_important: 0,
            },
            bmi_colors: [0],
        };
        let mut bits: *mut u8 = std::ptr::null_mut();
        let hbmp = CreateDIBSection(mem_dc, &bmi, 0, &mut bits, 0, 0);
        if hbmp == 0 || bits.is_null() {
            DeleteObject(font_title);
            DeleteObject(font_val);
            DeleteDC(mem_dc);
            ReleaseDC(0, screen_dc);
            return (x, y, w, h);
        }
        let old_bmp = SelectObject(mem_dc, hbmp);
        let slice = std::slice::from_raw_parts_mut(bits, (w * h * 4) as usize);
        slice.fill(0);

        SetBkMode(mem_dc, TRANSPARENT_BK);
        SetTextColor(mem_dc, 0x00FF_FFFF);

        let old_f2 = SelectObject(mem_dc, font_title);
        TextOutW(mem_dc, 16, 8, title_u16.as_ptr(), title_u16.len() as i32);
        SelectObject(mem_dc, font_val);
        TextOutW(mem_dc, 16, 24, val_u16.as_ptr(), val_u16.len() as i32);
        SelectObject(mem_dc, old_f2);
        DeleteObject(font_title);
        DeleteObject(font_val);

        let mut text_mask = vec![0u8; (w * h) as usize];
        for i in 0..(w * h) as usize {
            let idx = i * 4;
            text_mask[i] = slice[idx].max(slice[idx + 1]).max(slice[idx + 2]);
        }

        let bg_a = 238u16;
        for py in 0..h {
            for px in 0..w {
                let idx = ((py * w + px) * 4) as usize;
                let is_accent = px < 3;
                let is_border = py == 0 || py == h - 1 || px == w - 1;
                let (r, g, b, a) = if is_accent {
                    (msg.accent_rgb[0], msg.accent_rgb[1], msg.accent_rgb[2], 255u16)
                } else if is_border {
                    (58u8, 58u8, 66u8, 242u16)
                } else {
                    (17u8, 17u8, 19u8, bg_a)
                };

                let tm = text_mask[(py * w + px) as usize] as u16;
                if tm > 0 && !is_accent {
                    let (tr, tg, tb) = if py < 23 {
                        (180u16, 180u16, 190u16)
                    } else {
                        (244u16, 244u16, 246u16)
                    };
                    let inv = 255 - tm;
                    let out_r = (tr * tm + r as u16 * inv) / 255;
                    let out_g = (tg * tm + g as u16 * inv) / 255;
                    let out_b = (tb * tm + b as u16 * inv) / 255;
                    slice[idx] = ((out_b * 248) / 255) as u8;
                    slice[idx + 1] = ((out_g * 248) / 255) as u8;
                    slice[idx + 2] = ((out_r * 248) / 255) as u8;
                    slice[idx + 3] = 248;
                } else {
                    slice[idx] = ((b as u16 * a) / 255) as u8;
                    slice[idx + 1] = ((g as u16 * a) / 255) as u8;
                    slice[idx + 2] = ((r as u16 * a) / 255) as u8;
                    slice[idx + 3] = a as u8;
                }
            }
        }

        let pt_dst = POINT { x, y };
        let sz = SIZE { cx: w, cy: h };
        let pt_src = POINT { x: 0, y: 0 };
        let blend = BLENDFUNCTION {
            blend_op: AC_SRC_OVER,
            blend_flags: 0,
            source_constant_alpha: 255,
            alpha_format: AC_SRC_ALPHA,
        };
        UpdateLayeredWindow(
            hwnd,
            screen_dc,
            &pt_dst,
            &sz,
            mem_dc,
            &pt_src,
            0,
            &blend,
            ULW_ALPHA,
        );

        SelectObject(mem_dc, old_bmp);
        DeleteObject(hbmp);
        DeleteDC(mem_dc);
        ReleaseDC(0, screen_dc);
        (x, y, w, h)
    }
}

fn run_osd_loop() {
    unsafe {
        let h_inst = GetModuleHandleW(std::ptr::null());
        let cls = to_wide("MayaDeckOsdOverlay");
        let wc = WNDCLASSEXW {
            cb_size: std::mem::size_of::<WNDCLASSEXW>() as u32,
            style: 0,
            lpfn_wnd_proc: osd_wnd_proc,
            cb_cls_extra: 0,
            cb_wnd_extra: 0,
            h_instance: h_inst,
            h_icon: 0,
            h_cursor: 0,
            h_br_background: 0,
            lpsz_menu_name: std::ptr::null(),
            lpsz_class_name: cls.as_ptr(),
            h_icon_sm: 0,
        };
        RegisterClassExW(&wc);

        let hwnd = CreateWindowExW(
            WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
            cls.as_ptr(),
            to_wide("").as_ptr(),
            WS_POPUP,
            0,
            0,
            200,
            48,
            0,
            0,
            h_inst,
            0,
        );
        if hwnd == 0 {
            return;
        }

        let mut shown = false;
        let mut last_seq = 0u64;

        loop {
            let mut msg: MSG = std::mem::zeroed();
            while PeekMessageW(&mut msg, 0, 0, 0, PM_REMOVE) != 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }

            let active_msg = state().lock().ok().and_then(|mut g| {
                if let Some(m) = g.as_ref() {
                    if let Some(exp) = m.expires_at {
                        if Instant::now() >= exp {
                            *g = None;
                            return None;
                        }
                    }
                    Some(m.clone())
                } else {
                    None
                }
            });

            if let Some(m) = active_msg {
                if !shown || m.seq != last_seq {
                    let (x, y, w, h) = paint_osd_dynamic(hwnd, &m);
                    SetWindowPos(
                        hwnd,
                        HWND_TOPMOST,
                        x,
                        y,
                        w,
                        h,
                        SWP_NOACTIVATE | SWP_SHOWWINDOW,
                    );
                    if !shown {
                        ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                        shown = true;
                    }
                    last_seq = m.seq;
                }
            } else if shown {
                ShowWindow(hwnd, SW_HIDE);
                shown = false;
            }

            thread::sleep(Duration::from_millis(45));
        }
    }
}
