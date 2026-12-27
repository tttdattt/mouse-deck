//! Attack Shark X11 (Standard, PAW3311 / BK3633) USB HID Protocol Driver
//!
//! Integrated from Shark Deck into MOUSE DECK.
//! Verified against `VID 0x1D57`, Wireless 2.4GHz Dongle `PID 0xFA60`, Wired USB-C `PID 0xFA55`.
//! Implements:
//! - `0xA0` Read-Grant handshake (SET_FEATURE -> delay -> GET_FEATURE grant -> GET_FEATURE payload)
//! - `0x04` DPI (6 user stages / 8 slots, PAW3311 table codec, stage RGB, ripple control, angle snap)
//! - `0x05` Lighting (7 modes, brightness 1..8, speed 1..5, RGB), 2-stage sleep, debounce
//! - `0x06` Polling rate (125 / 250 / 500 / 1000 Hz)
//! - `0x08` Button mapping (18 slots, main buttons 1..5 mapped cleanly)
//! - `0x0B` Firmware version
//! - `0x0C` Active profile selection
//! - `0x03` Interrupt-IN unsolicited events (Battery 0..100%, Charging/Full/Discharging, DPI cycle, Profile change)

use hidapi::{HidApi, HidDevice};
use std::collections::HashMap;
use std::thread;
use std::time::Duration;

use crate::hid_protocol::ConnectionMode;
use crate::models::{
    sleep_label_to_sec, sleep_sec_to_label, ButtonAssignment, ButtonsConfig, DpiStage,
    PerformanceConfig, ProfileConfig,
};

pub const X11_VENDOR_ID: u16 = 0x1D57;
pub const X11_PID_DONGLE: u16 = 0xFA60;
pub const X11_PID_DONGLE_ALT: u16 = 0xFA62;
pub const X11_PID_DONGLE_4K: u16 = 0xFA65;
pub const X11_PID_WIRED: u16 = 0xFA55;

/// All verified wired USB PIDs across Attack Shark Beken X11-family models (`VID 0x1D57`).
pub const X11_ALL_WIRED_PIDS: &[u16] = &[
    0xFA55, 0xFA61, 0xFA50, 0xFA56, 0x201C, 0x2120, 0x2122, 0x2124, 0x2125, 0x2126, 0x212C,
    0x2155, 0x2158, 0x215A, 0x2224, 0x2298, 0x2299, 0x22A9, 0x22D7, 0x22D8, 0x22D9, 0x22DA,
    0x22DB, 0x22DC, 0x22DD, 0x2414, 0x2416,
];

/// Resolves an Attack Shark / AJAZZ Beken (`VID 0x1D57`) `deviceNo` / `model_byte`
/// to its `device_kind`. Verified from official `szslxd-tech.com` WebDriver table.
pub fn resolve_x11_device_no(device_no: u8) -> Option<&'static str> {
    match device_no {
        1 => Some("attack-shark-x3-pro"),
        2 => Some("attack-shark-x8-se"),
        4 => Some("attack-shark-g3"),
        6 => Some("attack-shark-x8-plus"),
        7 => Some("attack-shark-x11-se"),
        8 => Some("attack-shark-x8-pro"),
        14 => Some("attack-shark-g3-pro"),
        16 => Some("attack-shark-r1"),
        36 => Some("attack-shark-v6"),
        77 => Some("attack-shark-x3"),
        78 => Some("attack-shark-x3-max"),
        85 => Some("attack-shark-x11"),
        98 => Some("ajazz-aj159-v2-ultra"),
        101 => Some("ajazz-aj159-v2-mc"),
        133 => Some("attack-shark-x6"),
        158 => Some("ajazz-aj159-v2-max"),
        177 => Some("attack-shark-x1"),
        190 => Some("attack-shark-x11-pro-v2"),
        203 => Some("ajazz-aj159-v2"),
        204 => Some("ajazz-aj159-v2-ultra-3955"),
        229 => Some("attack-shark-v3-pro"),
        234 => Some("attack-shark-v3"),
        _ => None,
    }
}

/// Returns true for all Attack Shark Beken-OEM (`VID 0x1D57`) models sharing the X11 HID protocol.
pub fn is_beken_x11_device_kind(kind: &str) -> bool {
    crate::mouse_specs::get_spec_for_device(kind).protocol == "x11"
}

/// Returns true for Beken X11 models that pack LOD/Ripple into `buf[3]` and AngleSnap/MotionSync
/// into `buf[4]` of Report `0x04` (`x8-pro`, `x8-plus`, `f1`, `x6`).
pub fn uses_lod_sensor_layout(kind: &str) -> bool {
    matches!(
        kind,
        "attack-shark-x8-pro" | "attack-shark-x8-plus" | "attack-shark-f1" | "attack-shark-x6"
    )
}

/// Returns true for wired/wireless PIDs belonging to `usesLodSensorLayout` models.
pub fn pid_uses_lod_sensor_layout(pid: u16) -> bool {
    matches!(pid, 0x2126 | 0xFA65 | 0x2124 | 0x2416 | 0x22DD | 0xFA56 | 0xFA62)
}

// Feature Report IDs
pub const RID_DPI: u8 = 0x04;
pub const RID_LIGHT: u8 = 0x05;
pub const RID_POLL: u8 = 0x06;
pub const RID_BUTTONS: u8 = 0x08;
pub const RID_VERSION: u8 = 0x0B;
pub const RID_PROFILE_SET: u8 = 0x0C;
pub const RID_READ_GRANT: u8 = 0xA0;

// Interrupt-IN Event Report ID
pub const RID_EVENT: u8 = 0x03;

// Vendor logical lengths
pub const DPI_LEN: usize = 0x38; // 56
pub const LIGHT_LEN: usize = 0x0F; // 15
pub const POLL_LEN: usize = 0x09; // 9
pub const BUTTON_LEN: usize = 0x3B; // 59
pub const VERSION_LEN: usize = 0x08; // 8
pub const PROFILE_SET_LEN: usize = 0x0A; // 10
pub const GRANT_LEN: usize = 0x08; // 8

// Interrupt-IN Event Codes (Report 0x03)
pub const MSG_DPI_CYCLE: u8 = 0x10;
pub const MSG_BATTERY: u8 = 0x40;
pub const MSG_BATTERY_ALT: u8 = 0x41;
pub const MSG_CMD_CONFIRM: u8 = 0x50;
pub const MSG_PROFILE_CHANGED: u8 = 0x80;

// Battery states in param1 of BatteryEvent
pub const BATTERY_DISCHARGING: u8 = 0x01;
pub const BATTERY_FULL: u8 = 0x02;
pub const BATTERY_CHARGING: u8 = 0x03;

// PAW3311 sensitivity lookup table
const DPI_3311: [u8; 220] = [
    0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x08, 0x09, 0x0A, 0x0B, 0x0C, 0x0E, 0x0F, 0x10, 0x11, 0x12,
    0x13, 0x15, 0x16, 0x17, 0x18, 0x19, 0x1B, 0x1C, 0x1D, 0x1E, 0x1F, 0x20, 0x22, 0x23, 0x24, 0x25,
    0x26, 0x27, 0x29, 0x2A, 0x2B, 0x2C, 0x2D, 0x2F, 0x30, 0x31, 0x32, 0x33, 0x34, 0x36, 0x37, 0x38,
    0x39, 0x3A, 0x3B, 0x3D, 0x3E, 0x3F, 0x40, 0x41, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x4A, 0x4B,
    0x4C, 0x4D, 0x4E, 0x4F, 0x51, 0x52, 0x53, 0x54, 0x55, 0x57, 0x58, 0x59, 0x5A, 0x5B, 0x5C, 0x5E,
    0x5F, 0x60, 0x61, 0x62, 0x63, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6B, 0x6C, 0x6D, 0x6E, 0x6F, 0x70,
    0x72, 0x73, 0x74, 0x75, 0x76, 0x77, 0x79, 0x7A, 0x7B, 0x7C, 0x7D, 0x7F, 0x80, 0x81, 0x82, 0x83,
    0x84, 0x86, 0x87, 0x88, 0x89, 0x8A, 0x8B, 0x8D, 0x8E, 0x8F, 0x90, 0x91, 0x93, 0x94, 0x95, 0x96,
    0x97, 0x98, 0x9A, 0x9B, 0x9C, 0x9D, 0x9E, 0x9F, 0xA1, 0xA2, 0xA3, 0xA4, 0xA5, 0xA7, 0xA8, 0xA9,
    0xAA, 0xAB, 0xAC, 0xAE, 0xAF, 0xB0, 0xB1, 0xB2, 0xB3, 0xB5, 0xB6, 0xB7, 0xB8, 0xB9, 0xBB, 0xBC,
    0xBD, 0xBE, 0xBF, 0xC0, 0xC2, 0xC3, 0xC4, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCC, 0xCD, 0xCF,
    0xD0, 0xD1, 0xD2, 0xD3, 0xD4, 0xD6, 0xD7, 0xD8, 0xD9, 0xDA, 0xDB, 0xDD, 0xDE, 0xDF, 0xE0, 0xE1,
    0xE3, 0xE4, 0xE5, 0xE6, 0xE7, 0xE8, 0xEA, 0xEB, 0x76, 0x77, 0x79, 0x7A, 0x7B, 0x7C, 0x7D, 0x7F,
    0x80, 0x81, 0x82, 0x83, 0x84, 0x86, 0x87, 0x88, 0x89, 0x8A, 0x8B, 0x8D,
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum X11Event {
    Battery { state: u8, percent: u8 },
    DpiCycle { stage_1based: u8 },
    ProfileChanged { profile_1based: u8 },
    CommandConfirm { report_id: u8, ok: bool },
}

#[derive(Debug, Clone)]
pub struct X11DeviceInfo {
    pub connection_mode: ConnectionMode,
    pub pid: u16,
    pub device_kind: String,
}

pub struct X11HidClient {
    pub device: HidDevice,
    pub info: X11DeviceInfo,
}

fn parse_hex_rgb(hex: &str) -> (u8, u8, u8) {
    let s = hex.trim_start_matches('#');
    if s.len() >= 6 {
        let r = u8::from_str_radix(&s[0..2], 16).unwrap_or(255);
        let g = u8::from_str_radix(&s[2..4], 16).unwrap_or(85);
        let b = u8::from_str_radix(&s[4..6], 16).unwrap_or(0);
        (r, g, b)
    } else {
        (255, 85, 0)
    }
}

fn format_hex_rgb(r: u8, g: u8, b: u8) -> String {
    format!("#{r:02X}{g:02X}{b:02X}")
}

pub fn snap_x11_debounce(ms: u8) -> u8 {
    let clamped = ms.clamp(4, 50);
    if clamped % 2 == 0 {
        clamped
    } else {
        clamped + 1
    }
}

pub fn checksum16_be(buf: &[u8], start: usize, end: usize) -> u16 {
    let mut sum: u32 = 0;
    for &b in &buf[start..end] {
        sum = sum.wrapping_add(b as u32);
    }
    (sum & 0xFFFF) as u16
}

pub fn dpi_to_bytes(dpi: u16) -> (u8, u8, bool) {
    if dpi == 0 {
        return (0, 0, false);
    }
    let val = dpi.clamp(50, 26000) as usize;
    if val == 20100 {
        return (0xEB, 0x01, true);
    }
    let (target, is_double) = if val > 10000 {
        ((val + 1) / 2, true)
    } else {
        (val, false)
    };
    if target > 22000 {
        let combined = 199 + (target - 10100) / 100;
        return ((combined & 0xFF) as u8, ((combined >> 8) & 0xFF) as u8, is_double);
    }
    if target > 5000 && target % 100 == 0 {
        let idx = (target / 100).saturating_sub(1).min(DPI_3311.len() - 1);
        return (DPI_3311[idx], 0x01, is_double);
    }
    let idx = ((target.saturating_sub(50)) / 50).min(DPI_3311.len() - 1);
    (DPI_3311[idx], 0x00, is_double)
}

pub fn bytes_to_dpi(x_byte: u8, y_byte: u8, is_double: bool) -> u16 {
    if x_byte == 0 && y_byte == 0 {
        return 0;
    }
    let mut value: usize = if y_byte == 0 {
        DPI_3311
            .iter()
            .position(|&b| b == x_byte)
            .map(|i| i * 50 + 50)
            .unwrap_or(50)
    } else if y_byte == 1 {
        DPI_3311
            .iter()
            .position(|&b| b == x_byte)
            .map(|i| i * 100 + 100)
            .unwrap_or(100)
    } else {
        let combined = ((y_byte as usize) << 8) | (x_byte as usize);
        10100usize.saturating_add(combined.saturating_sub(199) * 100)
    };
    if is_double {
        if x_byte == 0xEB {
            return 20100;
        }
        value *= 2;
    }
    value.min(26000) as u16
}

pub fn poll_hz_to_byte(hz: u16) -> u8 {
    match hz {
        125 => 0x08,
        250 => 0x04,
        500 => 0x02,
        _ => 0x01, // 1000Hz
    }
}

pub fn byte_to_poll_hz(b: u8) -> u16 {
    match b {
        0x08 => 125,
        0x04 => 250,
        0x02 => 500,
        0x01 => 1000,
        _ => 1000,
    }
}

pub fn decode_event_report(buf: &[u8]) -> Option<X11Event> {
    if buf.len() < 5 || buf[0] != RID_EVENT {
        return None;
    }
    let model_byte = buf[1];
    let code = buf[2];
    let p1 = buf[3];
    let p2 = buf[4];
    match code {
        MSG_BATTERY | MSG_BATTERY_ALT => {
            // Model byte 0x10 (R1 / X6) reports battery in tens (0..=10 -> 0..=100%).
            let percent = if model_byte == 0x10 && p2 <= 10 {
                p2.saturating_mul(10).min(100)
            } else {
                p2.min(100)
            };
            Some(X11Event::Battery { state: p1, percent })
        }
        MSG_DPI_CYCLE => Some(X11Event::DpiCycle {
            stage_1based: p1.max(1),
        }),
        MSG_PROFILE_CHANGED => Some(X11Event::ProfileChanged {
            profile_1based: p1.saturating_add(1).clamp(1, 3),
        }),
        MSG_CMD_CONFIRM => Some(X11Event::CommandConfirm {
            report_id: p2,
            ok: p1 == 0x00,
        }),
        _ => None,
    }
}

pub fn build_dpi_frame(profile: &ProfileConfig, base_raw: Option<&[u8; DPI_LEN]>) -> [u8; DPI_LEN] {
    build_dpi_frame_for_layout(profile, base_raw, false)
}

pub fn build_dpi_frame_for_layout(
    profile: &ProfileConfig,
    base_raw: Option<&[u8; DPI_LEN]>,
    uses_lod_layout: bool,
) -> [u8; DPI_LEN] {
    let mut buf = base_raw.copied().unwrap_or([0u8; DPI_LEN]);
    buf[0] = RID_DPI;
    buf[1] = DPI_LEN as u8;
    buf[2] = profile.id.clamp(1, 3);

    if uses_lod_layout {
        let lod_nibble: u8 = if profile.performance.lod.contains('2') { 0x02 } else { 0x01 };
        let ripple: u8 = if profile.performance.ripple_control { 0x01 } else { 0x00 };
        let angle_snap: u8 = if profile.performance.angle_snap { 0x01 } else { 0x00 };
        let motion_sync: u8 = if profile.performance.motion_sync { 0x01 } else { 0x00 };
        buf[3] = ((lod_nibble & 0x0F) << 4) | (ripple & 0x0F);
        buf[4] = ((angle_snap & 0x0F) << 4) | (motion_sync & 0x0F);
    } else {
        let lod = buf[3] & 0xF0;
        buf[3] = lod | if profile.performance.angle_snap { 0x01 } else { 0x00 };

        let msync = buf[4] & 0xF0;
        buf[4] = msync | if profile.performance.ripple_control { 0x01 } else { 0x00 };
    }

    let cnt = profile.stage_count.clamp(1, 5);
    buf[5] = ((1u16 << cnt) - 1) as u8;

    let mut double_mask: u8 = 0;
    for i in 0..8 {
        let dpi_val = profile.stages.get(i).map(|s| s.x.clamp(50, 22000)).unwrap_or(0);
        let (xb, yb, is_dbl) = dpi_to_bytes(dpi_val);
        buf[8 + i] = xb;
        buf[16 + i] = yb;
        if is_dbl {
            double_mask |= 1 << i;
        }
        if let Some(st) = profile.stages.get(i) {
            let (r, g, b) = parse_hex_rgb(&st.color);
            buf[25 + 3 * i] = r;
            buf[25 + 3 * i + 1] = g;
            buf[25 + 3 * i + 2] = b;
        }
    }
    buf[6] = double_mask;
    buf[7] = double_mask;
    buf[24] = (profile.active_stage_index.min((cnt - 1) as usize) + 1) as u8;
    if buf[49] == 0 {
        buf[49] = 0x02;
    }
    let csum = checksum16_be(&buf, 3, 50);
    buf[50] = (csum >> 8) as u8;
    buf[51] = (csum & 0xFF) as u8;
    buf
}

pub fn build_sleep_debounce_frame(
    profile: &ProfileConfig,
    base_raw: Option<&[u8; LIGHT_LEN]>,
) -> [u8; LIGHT_LEN] {
    let mut buf = base_raw.copied().unwrap_or([0u8; LIGHT_LEN]);
    buf[0] = RID_LIGHT;
    buf[1] = LIGHT_LEN as u8;
    buf[2] = profile.id.clamp(1, 3);

    let sleep_sec = sleep_label_to_sec(&profile.performance.sleep_time);
    let light_sleep_min = ((sleep_sec as f64) / 60.0).clamp(0.5, 30.0);
    let sleep_byte = (light_sleep_min * 2.0).round().clamp(1.0, 60.0) as u8;
    let debounce_ms = snap_x11_debounce(profile.performance.debounce_ms).clamp(4, 50);

    // Preserve existing LED mode/speed/brightness/color/deep_sleep if base_raw was read
    if base_raw.is_none() {
        buf[3] = 0x00; // LED off
        buf[4] = 0x03;
        buf[5] = 0xA8; // deep sleep 10m, brightness 8
    }
    buf[9] = sleep_byte;
    buf[10] = debounce_ms / 2;

    let csum = checksum16_be(&buf, 3, 11);
    buf[11] = (csum >> 8) as u8;
    buf[12] = (csum & 0xFF) as u8;
    buf
}

pub fn build_poll_frame(profile_id: u8, hz: u16) -> [u8; POLL_LEN] {
    build_poll_frame_for_pid(profile_id, hz, X11_PID_DONGLE)
}

/// Builds Report `0x06` polling frame. For X8 Pro 8K dongle (`0xFA65`), duplicates the rate nibble
/// into both high and low nibbles: `buf[3] = ((rate & 0x0F) << 4) | (rate & 0x0F)`.
pub fn build_poll_frame_for_pid(profile_id: u8, hz: u16, pid: u16) -> [u8; POLL_LEN] {
    let rate = poll_hz_to_byte(hz);
    let encoded = if pid == X11_PID_DONGLE_4K {
        ((rate & 0x0F) << 4) | (rate & 0x0F)
    } else {
        rate
    };
    let mut buf = [0u8; POLL_LEN];
    buf[0] = RID_POLL;
    buf[1] = POLL_LEN as u8;
    buf[2] = profile_id.clamp(1, 3);
    buf[3] = encoded;
    buf[4] = 0xFFu8.wrapping_sub(encoded);
    buf
}

/// Builds an 8K dongle (`0x1D57:0xFA65`) output-report commit frame (`0xC0` CRC / `0xC1` exec).
pub fn build_8k_dongle_ack_frame(cmd: u8, payload: &[u8]) -> [u8; 64] {
    let mut buf = [0u8; 64];
    buf[0] = cmd; // 0xC0 or 0xC1
    let len = payload.len().min(63);
    buf[1..1 + len].copy_from_slice(&payload[..len]);
    buf
}

pub fn build_profile_set_frame(current: u8, maximum: u8) -> [u8; PROFILE_SET_LEN] {
    let cur = current.clamp(1, 3);
    let max_p = maximum.clamp(1, 5);
    let mut buf = [0u8; PROFILE_SET_LEN];
    buf[0] = RID_PROFILE_SET;
    buf[1] = PROFILE_SET_LEN as u8;
    buf[2] = cur;
    buf[3] = !cur;
    buf[4] = max_p;
    buf[5] = !max_p;
    buf
}

fn key_name_to_hid_usage(name: &str) -> u8 {
    let up = name.trim().to_uppercase();
    if up.len() == 1 {
        let b = up.as_bytes()[0];
        if (b'A'..=b'Z').contains(&b) {
            return 0x04 + (b - b'A');
        }
        if (b'1'..=b'9').contains(&b) {
            return 0x1E + (b - b'1');
        }
        if b == b'0' {
            return 0x27;
        }
    }
    match up.as_str() {
        "ENTER" | "RETURN" => 0x28,
        "ESC" | "ESCAPE" => 0x29,
        "BACKSPACE" => 0x2A,
        "TAB" => 0x2B,
        "SPACE" => 0x2C,
        "F1" => 0x3A,
        "F2" => 0x3B,
        "F3" => 0x3C,
        "F4" => 0x3D,
        "F5" => 0x3E,
        "F6" => 0x3F,
        "F7" => 0x40,
        "F8" => 0x41,
        "F9" => 0x42,
        "F10" => 0x43,
        "F11" => 0x44,
        "F12" => 0x45,
        _ => 0x04,
    }
}

pub fn encode_button_slot(btn: &ButtonAssignment) -> (u8, u8, u8) {
    match btn.category.as_str() {
        "Disable" => (0x01, 0x00, 0x00),
        "Mouse" => {
            let code = match btn.mouse_func.as_deref() {
                Some("LeftClick") => 0x02,
                Some("RightClick") => 0x03,
                Some("MiddleClick") => 0x04,
                Some("Back") => 0x05,
                Some("Forward") => 0x06,
                Some("ScrollUp") => 0x09,
                Some("ScrollDown") => 0x0A,
                _ => 0x02,
            };
            (code, 0x00, 0x00)
        }
        "XClick" => (0x08, 0x00, 0x00),
        "DPI" => {
            let code = match btn.dpi_op.as_deref() {
                Some("DPIUp") => 0x0E,
                Some("DPIDown") => 0x0F,
                _ => 0x0D,
            };
            (code, 0x00, 0x00)
        }
        "Media" => {
            let code = match btn.media_func.as_deref() {
                Some("PrevTrack") => 0x16,
                Some("NextTrack") => 0x17,
                Some("PlayPause") => 0x18,
                Some("Stop") => 0x19,
                Some("Mute") => 0x1A,
                Some("VolumeUp") => 0x1B,
                Some("VolumeDown") => 0x1C,
                _ => 0x18,
            };
            (code, 0x00, 0x00)
        }
        "ShortCut" => match btn.short_cut_func.as_deref() {
            Some("ShowDesktop") => (0x11, 0x08, 0x07),
            _ => (0x1D, 0x00, 0x00),
        },
        "Keyboard" => {
            let mut mods: u8 = 0;
            if let Some(m) = &btn.keyboard_modifiers {
                if m.ctrl {
                    mods |= 0x01;
                }
                if m.shift {
                    mods |= 0x02;
                }
                if m.alt {
                    mods |= 0x04;
                }
                if m.win {
                    mods |= 0x08;
                }
            }
            let usage = key_name_to_hid_usage(btn.keyboard_key.as_deref().unwrap_or("A"));
            (0x11, mods, usage)
        }
        "Macro" => (0x12, 0x00, btn.macro_slot_id.unwrap_or(1) as u8),
        _ => (0x01, 0x00, 0x00),
    }
}

fn button_key_to_x11_slot(key: &str) -> Option<usize> {
    match key {
        "btnLeft" => Some(1),
        "btnRight" => Some(2),
        "btnMiddle" => Some(3),
        "btnForward" => Some(7),
        "btnBack" => Some(8),
        _ => None,
    }
}

pub fn build_buttons_frame(
    profile: &ProfileConfig,
    base_raw: Option<&[u8; BUTTON_LEN]>,
) -> [u8; BUTTON_LEN] {
    let mut buf = base_raw.copied().unwrap_or_else(|| {
        let mut d = [0u8; BUTTON_LEN];
        let defaults: [(usize, u8); 8] = [
            (1, 0x02),
            (2, 0x03),
            (3, 0x04),
            (6, 0x0D),
            (7, 0x06),
            (8, 0x05),
            (17, 0x09),
            (18, 0x0A),
        ];
        for i in 1..=18 {
            d[3 + 3 * (i - 1)] = 0x01;
        }
        for (slot, act) in defaults {
            d[3 + 3 * (slot - 1)] = act;
        }
        d
    });
    buf[0] = RID_BUTTONS;
    buf[1] = BUTTON_LEN as u8;
    buf[2] = profile.id.clamp(1, 3);

    for (key, btn) in &profile.buttons.main {
        if let Some(slot) = button_key_to_x11_slot(key) {
            let off = 3 + 3 * (slot - 1);
            let (act, mods, usage) = encode_button_slot(btn);
            buf[off] = act;
            buf[off + 1] = mods;
            buf[off + 2] = usage;
        }
    }
    let csum = checksum16_be(&buf, 3, 57);
    buf[58] = (csum & 0xFF) as u8;
    buf
}

fn default_main_buttons() -> HashMap<String, ButtonAssignment> {
    let mut main = HashMap::new();
    for (k, func) in [
        ("btnLeft", "LeftClick"),
        ("btnRight", "RightClick"),
        ("btnMiddle", "MiddleClick"),
        ("btnForward", "Forward"),
        ("btnBack", "Back"),
    ] {
        main.insert(
            k.to_string(),
            ButtonAssignment {
                category: "Mouse".to_string(),
                mouse_func: Some(func.to_string()),
                x_click_count: None,
                x_click_interval_ms: None,
                keyboard_modifiers: None,
                keyboard_key: None,
                media_func: None,
                short_cut_func: None,
                dpi_op: None,
                dpi_lock_value: None,
                macro_slot_id: None,
                macro_exec_mode: None,
                macro_repeat_count: None,
            },
        );
    }
    main
}

impl X11HidClient {
    pub fn detect_connected_hardware() -> (bool, bool) {
        let Ok(api) = HidApi::new() else {
            return (false, false);
        };
        let mut dongle = false;
        let mut wired = false;
        for d in api.device_list() {
            if d.vendor_id() == X11_VENDOR_ID {
                let pid = d.product_id();
                if pid == X11_PID_DONGLE || pid == X11_PID_DONGLE_4K || pid == X11_PID_DONGLE_ALT {
                    dongle = true;
                } else if X11_ALL_WIRED_PIDS.contains(&pid) {
                    wired = true;
                }
            }
        }
        (dongle, wired)
    }

    /// Resolves `(device_kind, dongle_connected, wired_connected, primary_pid)` for all connected
    /// Beken X11-protocol devices (`VID 0x1D57`), using `find_spec_for_usb_device` with fallback
    /// `"attack-shark-x11"` only when unmatched.
    pub fn detect_connected_devices() -> Vec<(&'static str, bool, bool, u16)> {
        let Ok(api) = HidApi::new() else {
            return Vec::new();
        };
        let mut by_kind: std::collections::HashMap<&'static str, (bool, bool, u16)> =
            std::collections::HashMap::new();
        let mut probed_by_pid: std::collections::HashMap<u16, Option<&'static str>> =
            std::collections::HashMap::new();

        for d in api.device_list() {
            if d.vendor_id() != X11_VENDOR_ID {
                continue;
            }
            let pid = d.product_id();
            let is_dongle =
                pid == X11_PID_DONGLE || pid == X11_PID_DONGLE_4K || pid == X11_PID_DONGLE_ALT;
            let is_wired = X11_ALL_WIRED_PIDS.contains(&pid);
            if !is_dongle && !is_wired {
                continue;
            }

            let resolved_kind = if let Some(cached) = probed_by_pid.get(&pid).copied().flatten() {
                Some(cached)
            } else if d.usage_page() >= 0xFF00 || d.interface_number() == 2 {
                let mut found = None;
                if let Ok(device) = d.open_device(&api) {
                    let _ = device.set_blocking_mode(false);
                    let temp = Self {
                        device,
                        info: X11DeviceInfo {
                            connection_mode: if is_wired {
                                ConnectionMode::Wired
                            } else {
                                ConnectionMode::Wireless24G
                            },
                            pid,
                            device_kind: String::new(),
                        },
                    };
                    if let Some(dev_no) = temp.probe_device_no() {
                        found = resolve_x11_device_no(dev_no);
                    }
                }
                if found.is_some() {
                    probed_by_pid.insert(pid, found);
                }
                found
            } else {
                None
            };

            let kind = if let Some(k) = resolved_kind {
                k
            } else if let Some((k, _)) = crate::mouse_specs::find_spec_for_usb_device(
                X11_VENDOR_ID,
                pid,
                d.product_string(),
            ) {
                k
            } else {
                continue;
            };
            let entry = by_kind.entry(kind).or_insert((false, false, pid));
            if is_wired {
                entry.1 = true;
                entry.2 = pid;
            }
            if is_dongle {
                entry.0 = true;
            }
        }
        by_kind
            .into_iter()
            .map(|(k, (d, w, p))| (k, d, w, p))
            .collect()
    }

    pub fn connect_with_mode(preferred: Option<ConnectionMode>) -> Result<Self, String> {
        let api = HidApi::new().map_err(|e| format!("HID init failed: {e}"))?;
        let mut target_pids: Vec<(u16, ConnectionMode)> = Vec::new();
        match preferred {
            Some(ConnectionMode::Wired) => {
                for &p in X11_ALL_WIRED_PIDS {
                    target_pids.push((p, ConnectionMode::Wired));
                }
            }
            Some(ConnectionMode::Wireless24G) => {
                target_pids.push((X11_PID_DONGLE_4K, ConnectionMode::Wireless24G));
                target_pids.push((X11_PID_DONGLE, ConnectionMode::Wireless24G));
                target_pids.push((X11_PID_DONGLE_ALT, ConnectionMode::Wireless24G));
            }
            Some(ConnectionMode::Bluetooth) => {
                return Err("Bluetooth mode does not use X11 USB HID".to_string())
            }
            None => {
                for &p in X11_ALL_WIRED_PIDS {
                    target_pids.push((p, ConnectionMode::Wired));
                }
                target_pids.push((X11_PID_DONGLE_4K, ConnectionMode::Wireless24G));
                target_pids.push((X11_PID_DONGLE, ConnectionMode::Wireless24G));
                target_pids.push((X11_PID_DONGLE_ALT, ConnectionMode::Wireless24G));
            }
        };

        for (pid, mode) in target_pids {
            let mut candidates: Vec<_> = api
                .device_list()
                .filter(|d| d.vendor_id() == X11_VENDOR_ID && d.product_id() == pid)
                .collect();
            candidates.sort_by_key(|d| {
                let vendor_page = if d.usage_page() >= 0xFF00 { 0 } else { 1 };
                let iface_rank = if d.interface_number() == 2 { 0 } else { 1 };
                (vendor_page, iface_rank, d.usage())
            });
            for dev_info in candidates {
                if dev_info.usage_page() < 0xFF00 && dev_info.interface_number() != 2 {
                    continue;
                }
                if let Ok(device) = dev_info.open_device(&api) {
                    let _ = device.set_blocking_mode(false);
                    let mut client = Self {
                        device,
                        info: X11DeviceInfo {
                            connection_mode: mode,
                            pid,
                            device_kind: String::new(),
                        },
                    };
                    let resolved = client
                        .probe_device_no()
                        .and_then(resolve_x11_device_no)
                        .or_else(|| crate::collection::get_dongle_override(X11_VENDOR_ID, pid))
                        .or_else(|| {
                            crate::mouse_specs::find_spec_for_usb_device(
                                X11_VENDOR_ID,
                                pid,
                                dev_info.product_string(),
                            )
                            .map(|(k, _)| k)
                        });
                    let Some(device_kind) = resolved else {
                        continue;
                    };
                    client.info.device_kind = device_kind.to_string();
                    return Ok(client);
                }
            }
        }
        Err("ATTACK SHARK X11 device not found".to_string())
    }

    fn send_feature_with_fallback(
        &self,
        full: &[u8],
        wire_trim_len: Option<usize>,
    ) -> Result<(), String> {
        if let Some(trim) = wire_trim_len {
            if trim < full.len() && self.device.send_feature_report(&full[..trim]).is_ok() {
                return Ok(());
            }
        }
        self.device
            .send_feature_report(full)
            .map_err(|e| format!("X11 send_feature_report (0x{:02X}) failed: {e}", full[0]))
    }

    fn read_granted_feature(
        &self,
        rid: u8,
        declared_len: usize,
        param: u8,
    ) -> Result<Vec<u8>, String> {
        let mut grant = [0u8; GRANT_LEN];
        grant[0] = RID_READ_GRANT;
        grant[1] = rid;
        grant[2] = declared_len as u8;
        grant[3] = 0x00;
        grant[4] = param;
        self.device
            .send_feature_report(&grant)
            .map_err(|e| format!("X11 0xA0 grant send failed: {e}"))?;

        thread::sleep(Duration::from_millis(220));

        let mut ack = [0u8; GRANT_LEN];
        ack[0] = RID_READ_GRANT;
        let _ = self.device.get_feature_report(&mut ack);
        if ack[1] != 0x01 {
            thread::sleep(Duration::from_millis(80));
            let _ = self.device.get_feature_report(&mut ack);
        }

        let mut buf = vec![0u8; declared_len];
        buf[0] = rid;
        let n = self
            .device
            .get_feature_report(&mut buf)
            .map_err(|e| format!("X11 get_feature_report(0x{rid:02X}) failed: {e}"))?;
        if n == 0 {
            return Err(format!("X11 empty feature report 0x{rid:02X}"));
        }
        Ok(buf)
    }

    pub fn drain_events(&self) -> Vec<X11Event> {
        let mut out = Vec::new();
        let mut buf = [0u8; 64];
        for _ in 0..16 {
            match self.device.read_timeout(&mut buf, 0) {
                Ok(n) if n >= 5 => {
                    if let Some(ev) = decode_event_report(&buf[..n]) {
                        out.push(ev);
                    }
                }
                _ => break,
            }
        }
        out
    }

    /// Probes `deviceNo` / `model_byte` via `0x0B` (`RID_VERSION`) `raw[1]`,
    /// falling back to any pending `0x03` (`RID_EVENT`) `buf[1]` if available.
    pub fn probe_device_no(&self) -> Option<u8> {
        if let Ok(raw) = self.read_granted_feature(RID_VERSION, VERSION_LEN, 0x01) {
            if raw.len() >= 2 && raw[0] == RID_VERSION && raw[1] != 0 && resolve_x11_device_no(raw[1]).is_some() {
                return Some(raw[1]);
            }
        }
        let mut buf = [0u8; 64];
        for _ in 0..4 {
            match self.device.read_timeout(&mut buf, 10) {
                Ok(n) if n >= 2 && buf[0] == RID_EVENT && buf[1] != 0 => {
                    if resolve_x11_device_no(buf[1]).is_some() {
                        return Some(buf[1]);
                    }
                }
                _ => break,
            }
        }
        None
    }

    pub fn get_firmware_version(&self) -> Result<String, String> {
        let raw = self.read_granted_feature(RID_VERSION, VERSION_LEN, 0x01)?;
        if raw.len() >= 6 && (raw[2] != 0 || raw[3] != 0) {
            Ok(format!("v{}.{}.{}", raw[2], raw[3], raw[4]))
        } else {
            Ok("v1.0.0".to_string())
        }
    }

    pub fn read_dpi_raw(&self, profile_id: u8) -> Result<[u8; DPI_LEN], String> {
        let v = self.read_granted_feature(RID_DPI, DPI_LEN, profile_id.clamp(1, 3))?;
        let mut out = [0u8; DPI_LEN];
        let len = v.len().min(DPI_LEN);
        out[..len].copy_from_slice(&v[..len]);
        Ok(out)
    }

    pub fn read_light_raw(&self, profile_id: u8) -> Result<[u8; LIGHT_LEN], String> {
        let v = self.read_granted_feature(RID_LIGHT, LIGHT_LEN, profile_id.clamp(1, 3))?;
        let mut out = [0u8; LIGHT_LEN];
        let len = v.len().min(LIGHT_LEN);
        out[..len].copy_from_slice(&v[..len]);
        Ok(out)
    }

    pub fn read_poll_hz(&self, profile_id: u8) -> Result<u16, String> {
        let v = self.read_granted_feature(RID_POLL, POLL_LEN, profile_id.clamp(1, 3))?;
        if v.len() >= 4 {
            Ok(byte_to_poll_hz(v[3]))
        } else {
            Ok(1000)
        }
    }

    pub fn read_buttons_raw(&self, profile_id: u8) -> Result<[u8; BUTTON_LEN], String> {
        let v = self.read_granted_feature(RID_BUTTONS, BUTTON_LEN, profile_id.clamp(1, 3))?;
        let mut out = [0u8; BUTTON_LEN];
        let len = v.len().min(BUTTON_LEN);
        out[..len].copy_from_slice(&v[..len]);
        Ok(out)
    }

    pub fn set_dpi_profile(&self, profile: &ProfileConfig) -> Result<(), String> {
        let base_dpi = self.read_dpi_raw(profile.id).ok();
        let dpi_frame = build_dpi_frame_for_layout(
            profile,
            base_dpi.as_ref(),
            pid_uses_lod_sensor_layout(self.info.pid),
        );
        self.send_feature_with_fallback(&dpi_frame, Some(52))
    }

    pub fn set_polling_rate_hz(&self, profile_id: u8, hz: u16) -> Result<(), String> {
        let poll_frame = build_poll_frame_for_pid(profile_id, hz.min(1000), self.info.pid);
        self.send_feature_with_fallback(&poll_frame, None)
    }

    pub fn write_profile(&self, profile: &ProfileConfig) -> Result<(), String> {
        let base_dpi = self.read_dpi_raw(profile.id).ok();
        let dpi_frame = build_dpi_frame_for_layout(
            profile,
            base_dpi.as_ref(),
            pid_uses_lod_sensor_layout(self.info.pid),
        );
        self.send_feature_with_fallback(&dpi_frame, Some(52))?;

        let base_light = self.read_light_raw(profile.id).ok();
        let light_frame = build_sleep_debounce_frame(profile, base_light.as_ref());
        self.send_feature_with_fallback(&light_frame, Some(13))?;

        let hz = match self.info.connection_mode {
            ConnectionMode::Wireless24G | ConnectionMode::Bluetooth => profile.performance.polling_rate_wireless.min(1000),
            ConnectionMode::Wired => profile.performance.polling_rate_wired.min(1000),
        };
        let poll_frame = build_poll_frame_for_pid(profile.id, hz, self.info.pid);
        self.send_feature_with_fallback(&poll_frame, None)?;

        let base_btns = self.read_buttons_raw(profile.id).ok();
        let btn_frame = build_buttons_frame(profile, base_btns.as_ref());
        self.send_feature_with_fallback(&btn_frame, None)?;

        let pset = build_profile_set_frame(profile.id, 3);
        let trim = if self.info.connection_mode == ConnectionMode::Wired {
            Some(6)
        } else {
            None
        };
        let _ = self.send_feature_with_fallback(&pset, trim);
        Ok(())
    }

    pub fn read_profile_config(&self, profile_id: u8) -> ProfileConfig {
        let mut stages: Vec<DpiStage> = [
            (1, 400, "#E4E4E7"),
            (2, 800, "#FF5500"),
            (3, 1600, "#38BDF8"),
            (4, 3200, "#A3E635"),
            (5, 6400, "#F43F5E"),
        ]
        .into_iter()
        .map(|(id, dpi, color)| DpiStage {
            id,
            x: dpi,
            y: dpi,
            color: color.to_string(),
        })
        .collect();
        let mut stage_count = 5u8;
        let mut active_stage_index = 1usize;
        let mut angle_snap = false;
        let mut ripple_control = false;
        let mut debounce_ms = 8u8;
        let mut sleep_sec = 60u16;

        if let Ok(raw) = self.read_dpi_raw(profile_id) {
            let expected = ((raw[50] as u16) << 8) | (raw[51] as u16);
            let actual = checksum16_be(&raw, 3, 50);
            if expected == actual && raw[5] > 0 {
                angle_snap = (raw[3] & 0x0F) == 0x01;
                ripple_control = (raw[4] & 0x0F) == 0x01;
                stage_count = (raw[5] & 0x3F).count_ones().clamp(1, 5) as u8;
                active_stage_index =
                    (raw[24].saturating_sub(1) as usize).min((stage_count - 1) as usize);
                stages = (0..5)
                    .map(|i| {
                        let is_dbl = ((raw[6] >> i) & 1) != 0;
                        let dpi = bytes_to_dpi(raw[8 + i], raw[16 + i], is_dbl).clamp(50, 22000);
                        let color =
                            format_hex_rgb(raw[25 + 3 * i], raw[26 + 3 * i], raw[27 + 3 * i]);
                        DpiStage {
                            id: (i + 1) as u8,
                            x: dpi,
                            y: dpi,
                            color,
                        }
                    })
                    .collect();
            }
        }

        if let Ok(raw) = self.read_light_raw(profile_id) {
            let expected = ((raw[11] as u16) << 8) | (raw[12] as u16);
            let actual = checksum16_be(&raw, 3, 11);
            if expected == actual {
                let sleep_min = (raw[9].clamp(1, 60) as f64) * 0.5;
                sleep_sec = (sleep_min * 60.0).round() as u16;
                debounce_ms = snap_x11_debounce(raw[10].saturating_mul(2)).min(50);
            }
        }

        let hz = self.read_poll_hz(profile_id).unwrap_or(1000).min(1000);

        ProfileConfig {
            id: profile_id,
            name: format!("Profile {profile_id}"),
            active_stage_index,
            stage_count,
            xy_independent: false,
            stages,
            performance: PerformanceConfig {
                polling_rate_wireless: hz,
                polling_rate_wired: hz,
                lod: "1mm".to_string(),
                precise_lod_mode: None,
                button_combinations: None,
                debounce_ms,
                angle_tune_deg: 0,
                sleep_time: sleep_sec_to_label(sleep_sec),
                hyper_mode: false,
                fps20k: false,
                motion_sync: false,
                angle_snap,
                ripple_control,
            },
            buttons: ButtonsConfig {
                main: default_main_buttons(),
                btn_dpi: "DPILoop".to_string(),
            },
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn x11_dpi_codec_roundtrips_standard_values() {
        for dpi in [50u16, 400, 800, 1600, 2400, 3200, 5000, 10000, 16000, 22000] {
            let (x, y, dbl) = dpi_to_bytes(dpi);
            let decoded = bytes_to_dpi(x, y, dbl);
            assert_eq!(decoded, dpi, "DPI {dpi} failed roundtrip");
        }
    }

    #[test]
    fn x11_poll_frame_uses_ones_complement() {
        let f1000 = build_poll_frame(1, 1000);
        assert_eq!(&f1000[..5], &[0x06, 0x09, 0x01, 0x01, 0xFE]);
        let f125 = build_poll_frame(1, 125);
        assert_eq!(&f125[..5], &[0x06, 0x09, 0x01, 0x08, 0xF7]);
    }

    #[test]
    fn x11_event_0x03_decodes_battery_and_dpi() {
        let bat = decode_event_report(&[0x03, 0x55, 0x40, 0x03, 0x54]).unwrap();
        assert_eq!(bat, X11Event::Battery { state: 0x03, percent: 84 });

        let dpi = decode_event_report(&[0x03, 0x55, 0x10, 0x02, 0x00]).unwrap();
        assert_eq!(dpi, X11Event::DpiCycle { stage_1based: 2 });

        // Model byte 0x10 (R1 / X6) scales tens 0..=10 -> 0..=100%
        let bat_r1 = decode_event_report(&[0x03, 0x10, 0x40, 0x01, 0x07]).unwrap();
        assert_eq!(bat_r1, X11Event::Battery { state: 0x01, percent: 70 });
    }

    #[test]
    fn x11_8k_dongle_poll_frame_duplicates_nibble_and_lod_layout() {
        let f8k = build_poll_frame_for_pid(1, 1000, X11_PID_DONGLE_4K);
        assert_eq!(&f8k[..5], &[0x06, 0x09, 0x01, 0x11, 0xEE]);

        assert!(uses_lod_sensor_layout("attack-shark-x8-pro"));
        assert!(uses_lod_sensor_layout("attack-shark-f1"));
        assert!(!uses_lod_sensor_layout("attack-shark-x11"));
    }

    #[test]
    fn x11_device_no_resolves_all_verified_models_and_rejects_unknown() {
        assert_eq!(resolve_x11_device_no(1), Some("attack-shark-x3-pro"));
        assert_eq!(resolve_x11_device_no(2), Some("attack-shark-x8-se"));
        assert_eq!(resolve_x11_device_no(4), Some("attack-shark-g3"));
        assert_eq!(resolve_x11_device_no(6), Some("attack-shark-x8-plus"));
        assert_eq!(resolve_x11_device_no(7), Some("attack-shark-x11-se"));
        assert_eq!(resolve_x11_device_no(8), Some("attack-shark-x8-pro"));
        assert_eq!(resolve_x11_device_no(14), Some("attack-shark-g3-pro"));
        assert_eq!(resolve_x11_device_no(16), Some("attack-shark-r1"));
        assert_eq!(resolve_x11_device_no(36), Some("attack-shark-v6"));
        assert_eq!(resolve_x11_device_no(77), Some("attack-shark-x3"));
        assert_eq!(resolve_x11_device_no(78), Some("attack-shark-x3-max"));
        assert_eq!(resolve_x11_device_no(85), Some("attack-shark-x11"));
        assert_eq!(resolve_x11_device_no(98), Some("ajazz-aj159-v2-ultra"));
        assert_eq!(resolve_x11_device_no(101), Some("ajazz-aj159-v2-mc"));
        assert_eq!(resolve_x11_device_no(133), Some("attack-shark-x6"));
        assert_eq!(resolve_x11_device_no(158), Some("ajazz-aj159-v2-max"));
        assert_eq!(resolve_x11_device_no(177), Some("attack-shark-x1"));
        assert_eq!(resolve_x11_device_no(190), Some("attack-shark-x11-pro-v2"));
        assert_eq!(resolve_x11_device_no(203), Some("ajazz-aj159-v2"));
        assert_eq!(resolve_x11_device_no(204), Some("ajazz-aj159-v2-ultra-3955"));
        assert_eq!(resolve_x11_device_no(229), Some("attack-shark-v3-pro"));
        assert_eq!(resolve_x11_device_no(234), Some("attack-shark-v3"));

        // Unknown deviceNo -> None
        assert_eq!(resolve_x11_device_no(0), None);
        assert_eq!(resolve_x11_device_no(3), None);
        assert_eq!(resolve_x11_device_no(255), None);
    }
}
