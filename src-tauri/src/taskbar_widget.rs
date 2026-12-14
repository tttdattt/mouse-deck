use std::ffi::OsStr;
use std::os::windows::ffi::OsStrExt;
use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
use std::sync::{Mutex, OnceLock};
use std::thread;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TaskbarClickAction {
    CycleMode,        // 🖱 clicked: Off -> 競技モード -> 20Kモード -> Off
    ClickBattery,     // 85% clicked: Focus app
    CycleDpi,         // 800 clicked: Next DPI stage
    CyclePollingRate, // 4K clicked: Next polling rate
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TaskbarHoverEvent {
    BatteryEnter { anchor_x: i32, taskbar_top_y: i32 },
    BatteryLeave,
}

#[derive(Clone, PartialEq, Eq)]
pub struct WidgetData {
    pub visible: bool,
    pub show_battery: bool,
    pub show_dpi: bool,
    pub show_polling: bool,
    pub click_through: bool,
    pub battery_percent: u8,
    pub sub_percent_frac_x100: u8, // 0..100 for 1px sub-percent coulomb bar
    pub is_charging: bool,
    pub low_threshold: u8,
    pub hyper_mode: bool,
    pub fps20k: bool,
    pub active_dpi: u16,
    pub polling_hz: u16,
}

impl Default for WidgetData {
    fn default() -> Self {
        Self {
            visible: false,
            show_battery: true,
            show_dpi: true,
            show_polling: true,
            click_through: false,
            battery_percent: 84,
            sub_percent_frac_x100: 50,
            is_charging: false,
            low_threshold: 20,
            hyper_mode: false,
            fps20k: false,
            active_dpi: 800,
            polling_hz: 1000,
        }
    }
}

#[derive(Clone, Copy, Default)]
struct SegmentHitBoxes {
    icon_x: (i32, i32),
    battery_x: (i32, i32),
    dpi_x: (i32, i32),
    polling_x: (i32, i32),
}

static WIDGET_DATA: OnceLock<Mutex<WidgetData>> = OnceLock::new();
static HIT_BOXES: OnceLock<Mutex<SegmentHitBoxes>> = OnceLock::new();
static CLICK_HANDLER: OnceLock<Box<dyn Fn(TaskbarClickAction) + Send + Sync>> = OnceLock::new();
static HOVER_HANDLER: OnceLock<Box<dyn Fn(TaskbarHoverEvent) + Send + Sync>> = OnceLock::new();
static BATTERY_HOVERING: AtomicBool = AtomicBool::new(false);
static CLICK_THROUGH: AtomicBool = AtomicBool::new(false);
static WIDGET_STARTED: AtomicBool = AtomicBool::new(false);
static WIDGET_HWND: AtomicIsize = AtomicIsize::new(0);

fn state() -> &'static Mutex<WidgetData> {
    WIDGET_DATA.get_or_init(|| Mutex::new(WidgetData::default()))
}

fn hit_boxes() -> &'static Mutex<SegmentHitBoxes> {
    HIT_BOXES.get_or_init(|| Mutex::new(SegmentHitBoxes::default()))
}

pub fn set_click_handler<F>(handler: F)
where
    F: Fn(TaskbarClickAction) + Send + Sync + 'static,
{
    let _ = CLICK_HANDLER.set(Box::new(handler));
}

pub fn set_hover_handler<F>(handler: F)
where
    F: Fn(TaskbarHoverEvent) + Send + Sync + 'static,
{
    let _ = HOVER_HANDLER.set(Box::new(handler));
}

pub fn update_widget_full(data: WidgetData) {
    CLICK_THROUGH.store(data.click_through, Ordering::Release);
    if data.click_through {
        clear_battery_hover();
    }
    if let Ok(mut guard) = state().lock() {
        *guard = data;
    }
    let hwnd = WIDGET_HWND.load(Ordering::Acquire);
    if hwnd != 0 {
        unsafe {
            let _ = PostMessageW(hwnd, WM_APP_REFRESH, 0, 0);
        }
    }
}

pub fn start_taskbar_widget_thread() {
    if WIDGET_STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    thread::spawn(|| {
        run_widget_loop();
    });
}

// --- Win32 FFI ---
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
#[derive(Clone, Copy, Default, PartialEq, Eq)]
struct RECT {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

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

const WS_CHILD: u32 = 0x4000_0000;
const WS_CLIPSIBLINGS: u32 = 0x0400_0000;
const WS_EX_TRANSPARENT: u32 = 0x0000_0020;
const WS_EX_LAYERED: u32 = 0x0008_0000;
const WS_EX_NOACTIVATE: u32 = 0x0800_0000;

const SW_HIDE: i32 = 0;
const SW_SHOWNOACTIVATE: i32 = 4;
const HWND_TOP: HWND = 0;
const SWP_NOACTIVATE: u32 = 0x0010;
const SWP_SHOWWINDOW: u32 = 0x0040;
const ULW_ALPHA: u32 = 0x0000_0002;
const AC_SRC_OVER: u8 = 0x00;
const AC_SRC_ALPHA: u8 = 0x01;
const PM_REMOVE: u32 = 0x0001;
const TRANSPARENT_BK: i32 = 1;
const CLEARTYPE_QUALITY: u32 = 5;

#[repr(C)]
struct TRACKMOUSEEVENT {
    cb_size: u32,
    dw_flags: u32,
    hwnd_track: HWND,
    dw_hover_time: u32,
}

const WM_NCHITTEST: u32 = 0x0084;
const HTTRANSPARENT: LRESULT = -1;
const WM_MOUSEACTIVATE: u32 = 0x0021;
const WM_MOUSEMOVE: u32 = 0x0200;
const WM_LBUTTONUP: u32 = 0x0202;
const WM_MOUSELEAVE: u32 = 0x02A3;
const WM_APP_REFRESH: u32 = 0x8001;
const TME_LEAVE: u32 = 0x0000_0002;
const QS_ALLINPUT: u32 = 0x04FF;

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
    fn DestroyWindow(h_wnd: HWND) -> i32;
    fn IsWindow(h_wnd: HWND) -> i32;
    fn DefWindowProcW(hwnd: HWND, msg: u32, w_param: WPARAM, l_param: LPARAM) -> LRESULT;
    fn PeekMessageW(
        lp_msg: *mut MSG,
        h_wnd: HWND,
        w_msg_filter_min: u32,
        w_msg_filter_max: u32,
        w_remove_msg: u32,
    ) -> i32;
    fn TranslateMessage(lp_msg: *const MSG) -> i32;
    fn DispatchMessageW(lp_msg: *const MSG) -> LRESULT;
    fn PostMessageW(h_wnd: HWND, msg: u32, w_param: WPARAM, l_param: LPARAM) -> i32;
    fn MsgWaitForMultipleObjects(
        n_count: u32,
        p_handles: *const isize,
        b_wait_all: i32,
        dw_milliseconds: u32,
        dw_wake_mask: u32,
    ) -> u32;
    fn FindWindowW(lp_class_name: *const u16, lp_window_name: *const u16) -> HWND;
    fn FindWindowExW(
        h_wnd_parent: HWND,
        h_wnd_child_after: HWND,
        lpsz_class: *const u16,
        lpsz_window: *const u16,
    ) -> HWND;
    fn GetWindowRect(h_wnd: HWND, lp_rect: *mut RECT) -> i32;
    fn GetClientRect(h_wnd: HWND, lp_rect: *mut RECT) -> i32;
    fn ScreenToClient(h_wnd: HWND, lp_point: *mut POINT) -> i32;
    fn IsWindowVisible(h_wnd: HWND) -> i32;
    fn GetDpiForWindow(hwnd: HWND) -> u32;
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
    fn GetWindow(h_wnd: HWND, u_cmd: u32) -> HWND;
    fn GetDC(h_wnd: HWND) -> HDC;
    fn ReleaseDC(h_wnd: HWND, h_dc: HDC) -> i32;
    fn LoadCursorW(h_instance: HINSTANCE, lp_cursor_name: *const u16) -> isize;
    fn TrackMouseEvent(lp_event_track: *mut TRACKMOUSEEVENT) -> i32;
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
    fn GetTextFaceW(hdc: HDC, c: i32, lp_name: *mut u16) -> i32;
}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetModuleHandleW(lp_module_name: *const u16) -> HINSTANCE;
}

fn clear_battery_hover() {
    if BATTERY_HOVERING.swap(false, Ordering::AcqRel) {
        if let Some(cb) = HOVER_HANDLER.get() {
            cb(TaskbarHoverEvent::BatteryLeave);
        }
    }
}

const WM_DESTROY: u32 = 0x0002;

extern "system" fn wnd_proc(hwnd: HWND, msg: u32, w_param: WPARAM, l_param: LPARAM) -> LRESULT {
    match msg {
        WM_NCHITTEST if CLICK_THROUGH.load(Ordering::Acquire) => HTTRANSPARENT,
        WM_MOUSEACTIVATE => 3, // MA_NOACTIVATE
        WM_MOUSEMOVE if !CLICK_THROUGH.load(Ordering::Acquire) => {
            unsafe {
                let mut tme = TRACKMOUSEEVENT {
                    cb_size: std::mem::size_of::<TRACKMOUSEEVENT>() as u32,
                    dw_flags: TME_LEAVE,
                    hwnd_track: hwnd,
                    dw_hover_time: 0,
                };
                TrackMouseEvent(&mut tme);
            }
            let hover_x = (l_param & 0xFFFF) as i16 as i32;
            let bat_range = hit_boxes().lock().ok().map(|hb| hb.battery_x);
            let over_bat = bat_range
                .map(|(x0, x1)| x1 > x0 && hover_x >= x0 && hover_x < x1)
                .unwrap_or(false);

            if over_bat {
                if !BATTERY_HOVERING.swap(true, Ordering::AcqRel) {
                    let mut wr = RECT::default();
                    unsafe {
                        GetWindowRect(hwnd, &mut wr);
                    }
                    let (x0, x1) = bat_range.unwrap_or((0, 0));
                    let anchor_x = wr.left + (x0 + x1) / 2;
                    let taskbar_top_y = wr.top;
                    if let Some(cb) = HOVER_HANDLER.get() {
                        cb(TaskbarHoverEvent::BatteryEnter {
                            anchor_x,
                            taskbar_top_y,
                        });
                    }
                }
            } else if BATTERY_HOVERING.swap(false, Ordering::AcqRel) {
                if let Some(cb) = HOVER_HANDLER.get() {
                    cb(TaskbarHoverEvent::BatteryLeave);
                }
            }
            0
        }
        WM_MOUSELEAVE | WM_DESTROY => {
            clear_battery_hover();
            0
        }
        WM_LBUTTONUP if !CLICK_THROUGH.load(Ordering::Acquire) => {
            let click_x = (l_param & 0xFFFF) as i16 as i32;
            let action = if let Ok(hb) = hit_boxes().lock() {
                if click_x >= hb.icon_x.0 && click_x < hb.icon_x.1 {
                    Some(TaskbarClickAction::CycleMode)
                } else if click_x >= hb.battery_x.0 && click_x < hb.battery_x.1 {
                    Some(TaskbarClickAction::ClickBattery)
                } else if click_x >= hb.dpi_x.0 && click_x < hb.dpi_x.1 {
                    Some(TaskbarClickAction::CycleDpi)
                } else if click_x >= hb.polling_x.0 && click_x < hb.polling_x.1 {
                    Some(TaskbarClickAction::CyclePollingRate)
                } else {
                    None
                }
            } else {
                None
            };

            if let Some(act) = action {
                if let Some(cb) = CLICK_HANDLER.get() {
                    cb(act);
                }
            }
            0
        }
        WM_APP_REFRESH => 0,
        _ => unsafe { DefWindowProcW(hwnd, msg, w_param, l_param) },
    }
}

fn to_wide(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
}

unsafe fn make_font(px: i32, weight: i32, faces: &[&str]) -> HFONT {
    unsafe {
        for (idx, face) in faces.iter().enumerate() {
            let wide = to_wide(face);
            let h = CreateFontW(
                -px,
                0,
                0,
                0,
                weight,
                0,
                0,
                0,
                1,
                0,
                0,
                CLEARTYPE_QUALITY,
                0,
                wide.as_ptr(),
            );
            if h != 0 {
                let dc = CreateCompatibleDC(0);
                let old = SelectObject(dc, h);
                let mut got = [0u16; 64];
                let len = GetTextFaceW(dc, 64, got.as_mut_ptr());
                SelectObject(dc, old);
                DeleteDC(dc);
                let got_str = if len > 0 {
                    String::from_utf16_lossy(&got[..(len as usize - 1).min(63)])
                } else {
                    String::new()
                };
                if got_str.eq_ignore_ascii_case(face) || idx + 1 == faces.len() {
                    return h;
                }
                DeleteObject(h);
            }
        }
    }
    0
}

unsafe fn render_glyph_mask(ch: &[u16], font: HFONT) -> (i32, i32, Vec<u8>) {
    unsafe {
        let dc = CreateCompatibleDC(0);
        let old_font = SelectObject(dc, font);
        let mut sz = SIZE { cx: 0, cy: 0 };
        GetTextExtentPoint32W(dc, ch.as_ptr(), ch.len() as i32, &mut sz);
        let w = (sz.cx + 8).max(8);
        let h = (sz.cy + 8).max(8);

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
        let bmp = CreateDIBSection(dc, &bmi, 0, &mut bits, 0, 0);
        if bmp == 0 || bits.is_null() {
            if bmp != 0 {
                DeleteObject(bmp);
            }
            SelectObject(dc, old_font);
            DeleteDC(dc);
            return (0, 0, Vec::new());
        }
        let old_bmp = SelectObject(dc, bmp);
        let slice = std::slice::from_raw_parts_mut(bits, (w * h * 4) as usize);
        slice.fill(0);
        SetBkMode(dc, TRANSPARENT_BK);
        SetTextColor(dc, 0x00FF_FFFF);
        TextOutW(dc, 4, 4, ch.as_ptr(), ch.len() as i32);

        let mut min_x = w;
        let mut min_y = h;
        let mut max_x = -1;
        let mut max_y = -1;
        for y in 0..h {
            for x in 0..w {
                let idx = ((y * w + x) * 4) as usize;
                let lum = slice[idx].max(slice[idx + 1]).max(slice[idx + 2]);
                if lum > 0 {
                    min_x = min_x.min(x);
                    min_y = min_y.min(y);
                    max_x = max_x.max(x);
                    max_y = max_y.max(y);
                }
            }
        }

        let out = if max_x >= min_x && max_y >= min_y {
            let cw = max_x - min_x + 1;
            let ch_h = max_y - min_y + 1;
            let mut alpha = vec![0u8; (cw * ch_h) as usize];
            for y in 0..ch_h {
                for x in 0..cw {
                    let idx = (((min_y + y) * w + (min_x + x)) * 4) as usize;
                    alpha[(y * cw + x) as usize] =
                        slice[idx].max(slice[idx + 1]).max(slice[idx + 2]);
                }
            }
            (cw, ch_h, alpha)
        } else {
            (0, 0, Vec::new())
        };

        SelectObject(dc, old_bmp);
        DeleteObject(bmp);
        SelectObject(dc, old_font);
        DeleteDC(dc);
        out
    }
}

fn blend_mask(
    buf: &mut [u8],
    buf_w: i32,
    buf_h: i32,
    dx: i32,
    dy: i32,
    mw: i32,
    mh: i32,
    mask: &[u8],
    r: u8,
    g: u8,
    b: u8,
) {
    for y in 0..mh {
        let py = dy + y;
        if py < 0 || py >= buf_h {
            continue;
        }
        for x in 0..mw {
            let px = dx + x;
            if px < 0 || px >= buf_w {
                continue;
            }
            let a = mask[(y * mw + x) as usize];
            if a == 0 {
                continue;
            }
            let idx = ((py * buf_w + px) * 4) as usize;
            let dst_a = buf[idx + 3] as u32;
            let src_a = a as u32;
            let inv = 255 - src_a;
            buf[idx] = ((b as u32 * src_a + buf[idx] as u32 * inv) / 255) as u8;
            buf[idx + 1] = ((g as u32 * src_a + buf[idx + 1] as u32 * inv) / 255) as u8;
            buf[idx + 2] = ((r as u32 * src_a + buf[idx + 2] as u32 * inv) / 255) as u8;
            buf[idx + 3] = (src_a + (dst_a * inv) / 255).min(255) as u8;
        }
    }
}

fn fill_round_badge(
    buf: &mut [u8],
    buf_w: i32,
    buf_h: i32,
    x0: i32,
    y0: i32,
    rw: i32,
    rh: i32,
    r: u8,
    g: u8,
    b: u8,
    a: u8,
) {
    let rad = 3i32;
    for y in y0..(y0 + rh) {
        if y < 0 || y >= buf_h {
            continue;
        }
        for x in x0..(x0 + rw) {
            if x < 0 || x >= buf_w {
                continue;
            }
            let dx = if x < x0 + rad {
                x0 + rad - x
            } else if x >= x0 + rw - rad {
                x - (x0 + rw - rad - 1)
            } else {
                0
            };
            let dy = if y < y0 + rad {
                y0 + rad - y
            } else if y >= y0 + rh - rad {
                y - (y0 + rh - rad - 1)
            } else {
                0
            };
            if dx * dx + dy * dy <= rad * rad {
                let idx = ((y * buf_w + x) * 4) as usize;
                let aa = a as u32;
                buf[idx] = ((b as u32 * aa) / 255) as u8;
                buf[idx + 1] = ((g as u32 * aa) / 255) as u8;
                buf[idx + 2] = ((r as u32 * aa) / 255) as u8;
                buf[idx + 3] = a;
            }
        }
    }
}

fn format_polling_k(hz: u16) -> String {
    match hz {
        8000 => "8K".to_string(),
        4000 => "4K".to_string(),
        2000 => "2K".to_string(),
        1000 => "1K".to_string(),
        500 => "0.5K".to_string(),
        250 => "0.25K".to_string(),
        125 => "0.125K".to_string(),
        other => format!("{other}"),
    }
}

/// Renders the multi-segment interactive strip:
/// `[🖱] [85%⚡] [800] [4K]`
fn paint_strip(hwnd: HWND, bar_h: i32, dpi: u32, data: &WidgetData) -> i32 {
    unsafe {
        let scale = dpi as f32 / 96.0;
        let px = |v: f32| -> i32 { (v * scale).round() as i32 };

        let icon_font = make_font(px(15.0), 400, &["Segoe Fluent Icons", "Segoe MDL2 Assets"]);
        let bolt_font = make_font(px(10.5), 400, &["Segoe Fluent Icons", "Segoe MDL2 Assets"]);
        let text_font = make_font(px(12.0), 500, &["Segoe UI Variable Text", "Segoe UI"]);

        let mouse_glyph: [u16; 1] = [0xE962];
        let (mw, mh, mmask) = render_glyph_mask(&mouse_glyph, icon_font);

        let pct = data.battery_percent.min(100);
        let (lw, lh, lmask) = if data.show_battery {
            let s = format!("{}%", pct);
            let u: Vec<u16> = s.encode_utf16().collect();
            render_glyph_mask(&u, text_font)
        } else {
            (0, 0, Vec::new())
        };

        let bolt_glyph: [u16; 1] = [if pct >= 100 { 0xE73E } else { 0xE945 }];
        let (bw, bh, bmask) = if data.show_battery && data.is_charging {
            render_glyph_mask(&bolt_glyph, bolt_font)
        } else {
            (0, 0, Vec::new())
        };

        let (dw, dh, dmask) = if data.show_dpi {
            let s = format!("{}", data.active_dpi);
            let u: Vec<u16> = s.encode_utf16().collect();
            render_glyph_mask(&u, text_font)
        } else {
            (0, 0, Vec::new())
        };

        let (pw, ph, pmask) = if data.show_polling {
            let s = format_polling_k(data.polling_hz);
            let u: Vec<u16> = s.encode_utf16().collect();
            render_glyph_mask(&u, text_font)
        } else {
            (0, 0, Vec::new())
        };

        if icon_font != 0 {
            DeleteObject(icon_font);
        }
        if bolt_font != 0 {
            DeleteObject(bolt_font);
        }
        if text_font != 0 {
            DeleteObject(text_font);
        }

        let pad_x = px(6.0);
        let seg_gap = px(7.0);
        let bolt_gap = px(2.5);

        let mut total_w = pad_x + mw;
        if data.show_battery {
            total_w += px(5.0) + lw + if bw > 0 { bolt_gap + bw } else { 0 };
        }
        if data.show_dpi {
            total_w += seg_gap + dw;
        }
        if data.show_polling {
            total_w += seg_gap + pw;
        }
        total_w += pad_x;

        let w = total_w.max(24);
        let h = bar_h.max(24);

        let screen_dc = GetDC(0);
        let mem_dc = CreateCompatibleDC(screen_dc);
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
            DeleteDC(mem_dc);
            ReleaseDC(0, screen_dc);
            return w;
        }
        let old_bmp = SelectObject(mem_dc, hbmp);
        let slice = std::slice::from_raw_parts_mut(bits, (w * h * 4) as usize);
        // 0x01000000 per-pixel alpha when clickable so the entire strip receives clicks;
        // 0x00000000 when click-through so every pixel passes straight through to the taskbar behind it.
        let bg_alpha: u8 = if data.click_through { 0 } else { 1 };
        for p in slice.chunks_exact_mut(4) {
            p[0] = 0;
            p[1] = 0;
            p[2] = 0;
            p[3] = bg_alpha;
        }

        let mut boxes = SegmentHitBoxes::default();
        let mut cur_x = pad_x;

        // 1. Mouse Icon Segment:
        // - Off: White (255, 255, 255)
        // - 競技モード (hyper_mode && !fps20k): Black (17, 17, 19) inside a crisp light badge so it pops on dark taskbar
        // - 20Kモード (hyper_mode && fps20k): LAMZU Orange #FF5500 (255, 85, 0)
        let icon_start = 0;
        let iy = (h - mh) / 2;
        if data.hyper_mode && data.fps20k {
            blend_mask(slice, w, h, cur_x, iy, mw, mh, &mmask, 255, 85, 0);
        } else if data.hyper_mode {
            let bpad = px(2.5);
            fill_round_badge(
                slice,
                w,
                h,
                cur_x - bpad,
                iy - bpad,
                mw + bpad * 2,
                mh + bpad * 2,
                235,
                235,
                240,
                235,
            );
            blend_mask(slice, w, h, cur_x, iy, mw, mh, &mmask, 15, 15, 18);
        } else {
            blend_mask(slice, w, h, cur_x, iy, mw, mh, &mmask, 255, 255, 255);
        }
        cur_x += mw;
        boxes.icon_x = (icon_start, cur_x + px(3.0));

        // 2. Battery Segment
        if data.show_battery {
            let bat_start = cur_x + px(3.0);
            cur_x += px(5.0);
            let is_low = !data.is_charging && pct <= data.low_threshold;
            let (tr, tg, tb) = if is_low {
                (255u8, 85u8, 0u8)
            } else {
                (255u8, 255u8, 255u8)
            };
            let ly = (h - lh) / 2;
            blend_mask(slice, w, h, cur_x, ly, lw, lh, &lmask, tr, tg, tb);

            // 1px Sub-Percent Virtual Coulomb Micro-Bar right underneath the battery % digits
            let bar_y = (ly + lh + px(2.0)).min(h - 2);
            let fill_px = ((lw * (data.sub_percent_frac_x100.min(100) as i32)) + 50) / 100;
            for bx in 0..lw {
                let px_x = cur_x + bx;
                if px_x >= 0 && px_x < w && bar_y >= 0 && bar_y < h {
                    let idx = ((bar_y * w + px_x) * 4) as usize;
                    if bx < fill_px {
                        let pct_bar = data.sub_percent_frac_x100.min(100);
                        let (cr, cg, cb) = if pct_bar >= 90 {
                            (34u8, 197u8, 94u8)   // 90%以上: 緑
                        } else if pct_bar > 30 {
                            (244u8, 244u8, 246u8) // 31〜89%: 白
                        } else if pct_bar > 20 {
                            (250u8, 204u8, 21u8)  // 21〜30%: 黄
                        } else {
                            (239u8, 68u8, 68u8)   // 20%以下: 赤
                        };
                        slice[idx] = cb;
                        slice[idx + 1] = cg;
                        slice[idx + 2] = cr;
                        slice[idx + 3] = 210;
                    } else {
                        slice[idx] = 60;
                        slice[idx + 1] = 60;
                        slice[idx + 2] = 65;
                        slice[idx + 3] = 85;
                    }
                }
            }

            cur_x += lw;
            if bw > 0 {
                cur_x += bolt_gap;
                blend_mask(
                    slice,
                    w,
                    h,
                    cur_x,
                    (h - bh) / 2,
                    bw,
                    bh,
                    &bmask,
                    34,
                    197,
                    94,
                );
                cur_x += bw;
            }
            boxes.battery_x = (bat_start, cur_x + px(3.0));
        }

        // 3. DPI Segment (number only, 1-click cycles stage)
        if data.show_dpi {
            let dpi_start = cur_x + px(3.0);
            cur_x += seg_gap;
            blend_mask(
                slice,
                w,
                h,
                cur_x,
                (h - dh) / 2,
                dw,
                dh,
                &dmask,
                235,
                235,
                242,
            );
            cur_x += dw;
            boxes.dpi_x = (dpi_start, cur_x + px(3.0));
        }

        // 4. Polling Rate Segment (K notation, 1-click cycles rate)
        if data.show_polling {
            let poll_start = cur_x + px(3.0);
            cur_x += seg_gap;
            let (pr, pg, pb) = if data.polling_hz >= 4000 {
                (255u8, 125u8, 55u8)
            } else {
                (210u8, 210u8, 220u8)
            };
            blend_mask(slice, w, h, cur_x, (h - ph) / 2, pw, ph, &pmask, pr, pg, pb);
            boxes.polling_x = (poll_start, w);
        }

        if let Ok(mut hb) = hit_boxes().lock() {
            *hb = boxes;
        }

        let size = SIZE { cx: w, cy: h };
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
            std::ptr::null(),
            &size,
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
        w
    }
}

fn run_widget_loop() {
    unsafe {
        let h_instance = GetModuleHandleW(std::ptr::null());
        let class_name = to_wide("MayaDeckTaskbarBatteryChild");
        // IDC_HAND = 32649 so hovering over clickable segments shows a hand cursor
        let h_cursor = LoadCursorW(0, 32649 as *const u16);
        let wnd_class = WNDCLASSEXW {
            cb_size: std::mem::size_of::<WNDCLASSEXW>() as u32,
            style: 0,
            lpfn_wnd_proc: wnd_proc,
            cb_cls_extra: 0,
            cb_wnd_extra: 0,
            h_instance,
            h_icon: 0,
            h_cursor,
            h_br_background: 0,
            lpsz_menu_name: std::ptr::null(),
            lpsz_class_name: class_name.as_ptr(),
            h_icon_sm: 0,
        };
        RegisterClassExW(&wnd_class);

        let shell_tray_cls = to_wide("Shell_TrayWnd");
        let tray_notify_cls = to_wide("TrayNotifyWnd");

        let mut hwnd: HWND = 0;
        let mut attached_taskbar: HWND = 0;
        let mut last_data = WidgetData::default();
        let mut last_w = 0i32;
        let mut last_h = 0i32;
        let mut last_x = i32::MIN;
        let mut is_shown = false;
        let mut last_click_through = false;

        loop {
            let mut msg: MSG = std::mem::zeroed();
            while PeekMessageW(&mut msg, 0, 0, 0, PM_REMOVE) != 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }

            let data = state().lock().map(|g| g.clone()).unwrap_or_default();
            let hwnd_tray = FindWindowW(shell_tray_cls.as_ptr(), std::ptr::null());
            let hwnd_notify = if hwnd_tray != 0 {
                FindWindowExW(hwnd_tray, 0, tray_notify_cls.as_ptr(), std::ptr::null())
            } else {
                0
            };

            if hwnd != 0
                && (hwnd_tray != attached_taskbar
                    || IsWindow(hwnd) == 0
                    || data.click_through != last_click_through)
            {
                clear_battery_hover();
                WIDGET_HWND.store(0, Ordering::Release);
                DestroyWindow(hwnd);
                hwnd = 0;
                attached_taskbar = 0;
                is_shown = false;
                last_x = i32::MIN;
            }

            if hwnd == 0 && hwnd_tray != 0 {
                let ex_style = WS_EX_LAYERED
                    | WS_EX_NOACTIVATE
                    | if data.click_through {
                        WS_EX_TRANSPARENT
                    } else {
                        0
                    };
                hwnd = CreateWindowExW(
                    ex_style,
                    class_name.as_ptr(),
                    to_wide("").as_ptr(),
                    WS_CHILD | WS_CLIPSIBLINGS,
                    0,
                    0,
                    1,
                    1,
                    hwnd_tray,
                    0,
                    h_instance,
                    0,
                );
                WIDGET_HWND.store(hwnd, Ordering::Release);
                attached_taskbar = hwnd_tray;
                last_click_through = data.click_through;
                is_shown = false;
                last_x = i32::MIN;
            }

            let mut tray_rect = RECT::default();
            let mut notify_rect = RECT::default();
            let got_rects = hwnd != 0
                && hwnd_tray != 0
                && hwnd_notify != 0
                && GetClientRect(hwnd_tray, &mut tray_rect) != 0
                && GetWindowRect(hwnd_notify, &mut notify_rect) != 0;

            if !data.visible || !got_rects || IsWindowVisible(hwnd_tray) == 0 {
                if hwnd != 0 && is_shown {
                    clear_battery_hover();
                    ShowWindow(hwnd, SW_HIDE);
                    is_shown = false;
                    last_x = i32::MIN;
                }
            } else {
                let dpi = GetDpiForWindow(hwnd_tray).max(96);
                let bar_h = (tray_rect.bottom - tray_rect.top).max(24);
                if !is_shown || data != last_data || bar_h != last_h {
                    last_w = paint_strip(hwnd, bar_h, dpi, &data);
                    last_h = bar_h;
                    last_data = data;
                }

                let mut pt = POINT {
                    x: notify_rect.left,
                    y: 0,
                };
                ScreenToClient(hwnd_tray, &mut pt);
                let gap = (2.0 * dpi as f32 / 96.0).round() as i32;
                let x = (pt.x - last_w - gap).max(0);

                let covered = GetWindow(hwnd, 3) != 0;
                if !is_shown || x != last_x || covered {
                    SetWindowPos(
                        hwnd,
                        HWND_TOP,
                        x,
                        0,
                        last_w,
                        bar_h,
                        SWP_NOACTIVATE | SWP_SHOWWINDOW,
                    );
                    if !is_shown {
                        ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                    }
                    last_x = x;
                    is_shown = true;
                }
            }

            MsgWaitForMultipleObjects(0, std::ptr::null(), 0, 80, QS_ALLINPUT);
        }
    }
}
