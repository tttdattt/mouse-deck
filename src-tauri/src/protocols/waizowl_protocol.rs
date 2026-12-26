//! Native USB HID protocol driver for Waizowl gaming mice.
//!
//! Primary-source wire specifications verified directly from live official Waizowl WebHID portals:
//! 1. **`OwlNest`** (`https://owlnest.waizowl.com/assets/js/index-BRQYaWvg.js`):
//!    - Vendor ID: `0x1915` (Nordic Semiconductor)
//!    - HID Collection: **Usage Page `0xFF0A`, Usage `0x0001`**, Output/Input Report ID `0x00` (64B)
//!      - Note: Usage Page `0xFF0A` cleanly isolates Waizowl from Ninjutso Legacy Nordic (`0x1915`, UP `0xFFA0`).
//!    - Models (6):
//!      - `waizowl-triaina`: Wired `0x3302`, 8K Dongle `0x3301` (`Triaina` layout)
//!      - `waizowl-ogm-pro-v2`: Wired `0x07A0` (Mech) / `0x07A2` (Optical), 8K Dongle `0x0728`
//!        (DeviceID `f3070000` Mech / `f5070000` Optical, `OldDefault` layout)
//!      - `waizowl-ogm-cloud-3950`: Wired `0x07A1`, 8K Dongle `0x0728` (DeviceID `f4070000`, `OldDefault` layout)
//!      - `waizowl-ogm-cloud-xs`: Wired `0x07A3`, 8K Dongle `0x0728` (DeviceID `f6070000`, `OldDefault` layout)
//!      - `waizowl-ogm-cloud`: Wired `0x072C`, 1K Dongle `0x0727` / 4K-8K Dongle `0x0728`
//!        (DeviceID `f2070000`, `Cloud3395` layout)
//!      - `waizowl-ogm-pro`: Wired `0x0726`, 1K Dongle `0x0727` / 4K-8K Dongle `0x0728`
//!        (DeviceID `b0070000`, `OgmPro` layout)
//!    - Shared 1K/8K dongles (`0x0727` / `0x0728`) are disambiguated by querying `DRIVER_NOTIFY_VERSION`
//!      (`[0x00, 0x00, 0x81, 0x00]`) and reading the 4-byte DeviceID, plus Product Name guards against
//!      Darmoshark (`0x1915:0x0728`).
//! 2. **`Uwb`** (`https://uwb.waizowl.com/js/app.4bc24381.js`):
//!    - Model (1): `waizowl-cloud-ultra` (SPARK Microsystems UWB 8K)
//!    - Vendor ID: `0x1FC9` (NXP), PIDs: `0x00A4`, `0x00A5`, `0x00A7`
//!    - Transport: Unencrypted **Feature Report ID `0x02`** (63-byte body / 64B with report ID).
//!
//! Note: `waizowl-ogm-one` (`VID 0x1D57`, Wired `0xFA60`, 2.4GHz Dongle `0xFA61`) reuses `x11_protocol.rs`.

use crate::hid_protocol::ConnectionMode;
use hidapi::{HidApi, HidDevice};
use std::thread;
use std::time::Duration;

pub const WAIZOWL_OWLNEST_VID: u16 = 0x1915;
pub const WAIZOWL_OWLNEST_USAGE_PAGE: u16 = 0xFF0A;
pub const WAIZOWL_OWLNEST_USAGE: u16 = 0x0001;
pub const WAIZOWL_OWLNEST_FRAME_LEN: usize = 64;

pub const WAIZOWL_UWB_VID: u16 = 0x1FC9;
pub const WAIZOWL_UWB_PIDS: &[u16] = &[0x00A4, 0x00A5, 0x00A7];
pub const WAIZOWL_UWB_REPORT_ID: u8 = 0x02;
pub const WAIZOWL_UWB_REPORT_LEN: usize = 64; // 1B report ID + 63B payload

// OwlNest USB / Dongle PIDs (VID 0x1915)
pub const PID_OGM_PRO_WIRED: u16 = 0x0726;
pub const PID_OGM_1K_DONGLE: u16 = 0x0727;
pub const PID_OGM_8K_DONGLE: u16 = 0x0728;
pub const PID_OGM_CLOUD_WIRED: u16 = 0x072C;
pub const PID_OGM_PRO_V2_MECH_WIRED: u16 = 0x07A0;
pub const PID_OGM_CLOUD_3950_WIRED: u16 = 0x07A1;
pub const PID_OGM_PRO_V2_OPTICAL_WIRED: u16 = 0x07A2;
pub const PID_OGM_CLOUD_XS_WIRED: u16 = 0x07A3;
pub const PID_TRIAINA_8K_DONGLE: u16 = 0x3301;
pub const PID_TRIAINA_WIRED: u16 = 0x3302;

// OwlNest 4-byte hex DeviceIDs returned in version/notify packets on shared 1K/8K dongles
pub const DEVID_OGM_PRO: &str = "b0070000";
pub const DEVID_OGM_CLOUD: &str = "f2070000";
pub const DEVID_OGM_PRO_V2_MECH: &str = "f3070000";
pub const DEVID_OGM_CLOUD_3950: &str = "f4070000";
pub const DEVID_OGM_PRO_V2_OPTICAL: &str = "f5070000";
pub const DEVID_OGM_CLOUD_XS: &str = "f6070000";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WaizowlProtocolFamily {
    /// TRIAINA (`0x3301`/`0x3302`) — nRF54L15 OwlNest v2 sensor/system layout.
    OwlNestTriaina,
    /// OGM Pro V2 (`f3070000`/`f5070000`), Cloud 3950 (`f4070000`), Cloud XS (`f6070000`) — `oldDefault` layout (LOD@28, angle@29).
    OwlNestOldDefault,
    /// OGM Cloud 3395 (`f2070000`) — `default` layout (LOD@36, angle@37).
    OwlNestCloud3395,
    /// OGM Pro v1 (`b0070000`) — `OGMPro1k`/`OGMPro8k` layout.
    OwlNestOgmPro,
    /// Cloud Ultra (`VID 0x1FC9`, Feature Report ID 2, 63B) — SPARK UWB.
    UwbCloudUltra,
}

#[derive(Debug, Clone)]
pub struct WaizowlDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
    pub family: WaizowlProtocolFamily,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WaizowlStatusSnapshot {
    pub battery_percent: u8,
    pub is_charging: bool,
    pub active_profile: u8,
    pub active_dpi_index: u8,
    pub polling_hz: u16,
    pub sleep_status: u8,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WaizowlSensorSnapshot {
    pub dpi_stages: [(u16, u16); 5],
    pub active_dpi_index: u8,
    pub dpi_enabled_mask: u8,
    pub lod_mm: u8,
    pub angle_tune: i8,
    pub motion_sync: bool,
    pub ripple_control: bool,
    pub angle_snap: bool,
    pub full_speed: bool,
    pub max_speed_20k: bool,
    pub sleep_minutes: u16,
    pub debounce_ms: u8,
    pub polling_hz: u16,
}

pub struct WaizowlHidClient {
    device: HidDevice,
    pub info: WaizowlDeviceInfo,
}

/// Returns `true` for all Waizowl models driven by `waizowl_protocol.rs` (OwlNest + UWB).
pub fn is_waizowl_device_kind(kind: &str) -> bool {
    crate::mouse_specs::get_spec_for_device(kind).protocol == "waizowl"
}

/// Maps a Waizowl `device_kind` slug to its wire-level protocol family.
pub fn classify_waizowl_family(device_kind: &str) -> Option<WaizowlProtocolFamily> {
    match device_kind {
        "waizowl-triaina" => Some(WaizowlProtocolFamily::OwlNestTriaina),
        "waizowl-ogm-pro-v2" | "waizowl-ogm-cloud-3950" | "waizowl-ogm-cloud-xs" => {
            Some(WaizowlProtocolFamily::OwlNestOldDefault)
        }
        "waizowl-ogm-cloud" => Some(WaizowlProtocolFamily::OwlNestCloud3395),
        "waizowl-ogm-pro" => Some(WaizowlProtocolFamily::OwlNestOgmPro),
        "waizowl-cloud-ultra" => Some(WaizowlProtocolFamily::UwbCloudUltra),
        _ => None,
    }
}

/// Resolves an unambiguous wired or dedicated dongle VID:PID to its canonical `device_kind`.
/// Shared OGM 1K (`0x0727`) and 8K (`0x0728`) dongles return `None` here and MUST be resolved via
/// [`resolve_owlnest_device_id`] or product name hints.
pub fn resolve_unambiguous_waizowl_kind(vid: u16, pid: u16) -> Option<&'static str> {
    match (vid, pid) {
        (WAIZOWL_OWLNEST_VID, PID_TRIAINA_WIRED | PID_TRIAINA_8K_DONGLE) => Some("waizowl-triaina"),
        (WAIZOWL_OWLNEST_VID, PID_OGM_PRO_V2_MECH_WIRED | PID_OGM_PRO_V2_OPTICAL_WIRED) => {
            Some("waizowl-ogm-pro-v2")
        }
        (WAIZOWL_OWLNEST_VID, PID_OGM_CLOUD_3950_WIRED) => Some("waizowl-ogm-cloud-3950"),
        (WAIZOWL_OWLNEST_VID, PID_OGM_CLOUD_XS_WIRED) => Some("waizowl-ogm-cloud-xs"),
        (WAIZOWL_OWLNEST_VID, PID_OGM_CLOUD_WIRED) => Some("waizowl-ogm-cloud"),
        (WAIZOWL_OWLNEST_VID, PID_OGM_PRO_WIRED) => Some("waizowl-ogm-pro"),
        (WAIZOWL_UWB_VID, 0x00A4 | 0x00A5 | 0x00A7) => Some("waizowl-cloud-ultra"),
        _ => None,
    }
}

/// Returns `true` for Waizowl OwlNest shared 1K/8K dongles (`0x1915:0x0727` / `0x0728`).
pub fn is_waizowl_shared_dongle(vid: u16, pid: u16) -> bool {
    vid == WAIZOWL_OWLNEST_VID && matches!(pid, PID_OGM_1K_DONGLE | PID_OGM_8K_DONGLE)
}

/// Parses an OwlNest `DRIVER_NOTIFY_VERSION` (`[0x00, 0x00, 0x81, 0x00]`) 64-byte response
/// and maps its 4-byte DeviceID `[4..8]` via [`resolve_owlnest_device_id`].
pub fn parse_owlnest_version_device_id(resp: &[u8]) -> Option<&'static str> {
    if resp.len() < 8 {
        return None;
    }
    let hex = format!("{:02x}{:02x}{:02x}{:02x}", resp[4], resp[5], resp[6], resp[7]);
    resolve_owlnest_device_id(&hex)
}

/// Maps the 4-byte lowercase hex DeviceID returned by OwlNest shared 1K/8K dongles (`0x0727`/`0x0728`)
/// to its canonical `device_kind`.
pub fn resolve_owlnest_device_id(hex_id: &str) -> Option<&'static str> {
    match hex_id.to_ascii_lowercase().as_str() {
        DEVID_OGM_PRO => Some("waizowl-ogm-pro"),
        DEVID_OGM_CLOUD => Some("waizowl-ogm-cloud"),
        DEVID_OGM_PRO_V2_MECH | DEVID_OGM_PRO_V2_OPTICAL => Some("waizowl-ogm-pro-v2"),
        DEVID_OGM_CLOUD_3950 => Some("waizowl-ogm-cloud-3950"),
        DEVID_OGM_CLOUD_XS => Some("waizowl-ogm-cloud-xs"),
        _ => None,
    }
}

/// Guard against Darmoshark (`VID 0x1915`, PID `0x0723`/`0x0728`) collisions on shared Nordic VID.
pub fn is_non_waizowl_nordic_product(product_name: &str) -> bool {
    let lower = product_name.to_ascii_lowercase();
    lower.contains("darmoshark") || lower.contains("ninjutso") || lower.contains("sora")
}

/// Encodes polling rate (Hz) to OwlNest wire code.
pub fn encode_owlnest_polling_hz(hz: u16) -> u8 {
    match hz {
        0..=187 => 8,      // 125 Hz
        188..=375 => 4,    // 250 Hz
        376..=750 => 2,    // 500 Hz
        751..=1500 => 1,   // 1000 Hz
        1501..=3000 => 16, // 2000 Hz
        3001..=6000 => 32, // 4000 Hz
        _ => 64,           // 8000 Hz
    }
}

/// Decodes OwlNest wire polling rate code to Hz.
pub fn decode_owlnest_polling_code(code: u8) -> u16 {
    match code {
        8 => 125,
        4 => 250,
        2 => 500,
        1 => 1000,
        16 => 2000,
        32 => 4000,
        64 => 8000,
        _ => 1000,
    }
}

/// Encodes Cloud Ultra UWB polling rate (Hz) to Feature Report byte[15]/byte[16].
/// Verified from `uwb.waizowl.com/js/app.4bc24381.js`: `{3:0 (1K), 2:1 (2K), 1:2 (4K), 0:3 (8K)}`.
pub fn encode_uwb_polling_hz(hz: u16) -> u8 {
    match hz {
        0..=1500 => 3,    // 1000 Hz
        1501..=3000 => 2, // 2000 Hz
        3001..=6000 => 1, // 4000 Hz
        _ => 0,           // 8000 Hz
    }
}

/// Decodes Cloud Ultra UWB Feature Report byte[15] to Hz.
pub fn decode_uwb_polling_code(code: u8) -> u16 {
    match code {
        3 => 1000,
        2 => 2000,
        1 => 4000,
        0 => 8000,
        _ => 1000,
    }
}

// ---------------------------------------------------------------------------
// OwlNest (VID 0x1915, UP 0xFF0A) Packet Builders & Parsers
// ---------------------------------------------------------------------------

/// Builds a 65-byte hidapi write buffer (`[0x00 report_id] + 64B payload`) for OwlNest.
/// For wireless dongles, bit 6 (`0x40`) is OR'd into command byte `payload[0]` (except version `0x00`).
pub fn build_owlnest_cmd(cmd: &[u8], is_wireless: bool) -> [u8; WAIZOWL_OWLNEST_FRAME_LEN + 1] {
    let mut buf = [0u8; WAIZOWL_OWLNEST_FRAME_LEN + 1];
    buf[0] = 0x00; // Report ID 0
    for (i, &b) in cmd.iter().take(WAIZOWL_OWLNEST_FRAME_LEN).enumerate() {
        buf[1 + i] = if i == 0 && is_wireless && b != 0x00 && (b & 0x40) == 0 {
            b | 0x40
        } else {
            b
        };
    }
    buf
}

/// Parses OwlNest `DRIVER_NOTIFY_DATA` response payload (64B, without leading report ID).
pub fn parse_owlnest_notify(
    payload: &[u8],
    family: WaizowlProtocolFamily,
) -> Option<WaizowlStatusSnapshot> {
    if payload.len() < 21 {
        return None;
    }
    match family {
        WaizowlProtocolFamily::OwlNestTriaina => Some(WaizowlStatusSnapshot {
            sleep_status: payload[4],
            battery_percent: payload[11].min(100),
            is_charging: false,
            active_profile: payload[12].saturating_add(1),
            active_dpi_index: payload[13],
            polling_hz: decode_owlnest_polling_code(payload[20]),
        }),
        WaizowlProtocolFamily::OwlNestOldDefault
        | WaizowlProtocolFamily::OwlNestCloud3395
        | WaizowlProtocolFamily::OwlNestOgmPro => Some(WaizowlStatusSnapshot {
            sleep_status: 1,
            battery_percent: payload[6].min(100),
            is_charging: false,
            active_profile: payload[7].saturating_add(1),
            active_dpi_index: payload[8],
            polling_hz: decode_owlnest_polling_code(payload[9]),
        }),
        WaizowlProtocolFamily::UwbCloudUltra => None,
    }
}

/// Parses OwlNest sensor config response (`DRIVER_PERFORMANCE_CMD_SENSOR`, 64B payload).
pub fn parse_owlnest_sensor(
    payload: &[u8],
    family: WaizowlProtocolFamily,
) -> Option<WaizowlSensorSnapshot> {
    if payload.len() < 48 {
        return None;
    }
    match family {
        WaizowlProtocolFamily::OwlNestTriaina => {
            let mut dpi_stages = [(800u16, 800u16); 5];
            for (i, slot) in dpi_stages.iter_mut().enumerate() {
                let off = 15 + i * 4;
                let x = u16::from_le_bytes([payload[off], payload[off + 1]]);
                let y = u16::from_le_bytes([payload[off + 2], payload[off + 3]]);
                *slot = (x, y);
            }
            let angle = if payload[12] > 100 {
                (payload[12] as i16 - 256) as i8
            } else {
                payload[12] as i8
            };
            Some(WaizowlSensorSnapshot {
                dpi_stages,
                active_dpi_index: payload[13],
                dpi_enabled_mask: (payload[14] & 31).max(1),
                lod_mm: payload[11].clamp(1, 2),
                angle_tune: angle,
                motion_sync: payload[6] != 0,
                ripple_control: payload[5] != 0,
                angle_snap: payload[4] != 0,
                full_speed: payload[7] != 0,
                max_speed_20k: payload[8] != 0,
                sleep_minutes: 5,
                debounce_ms: 2,
                polling_hz: 1000,
            })
        }
        WaizowlProtocolFamily::OwlNestOldDefault
        | WaizowlProtocolFamily::OwlNestCloud3395
        | WaizowlProtocolFamily::OwlNestOgmPro => {
            let mut dpi_stages = [(800u16, 800u16); 5];
            for (i, slot) in dpi_stages.iter_mut().enumerate() {
                let off = 8 + i * 4;
                let x = u16::from_le_bytes([payload[off], payload[off + 1]]);
                let y = u16::from_le_bytes([payload[off + 2], payload[off + 3]]);
                *slot = (x, y);
            }
            let (lod_idx, angle_idx) = if family == WaizowlProtocolFamily::OwlNestCloud3395 {
                (36usize, 37usize)
            } else {
                (28usize, 29usize)
            };
            let raw_angle = payload[angle_idx];
            let angle = if raw_angle > 100 {
                (raw_angle as i16 - 256) as i8
            } else {
                raw_angle as i8
            };
            let sleep_sec = u16::from_le_bytes([payload[43], payload[44]]);
            Some(WaizowlSensorSnapshot {
                dpi_stages,
                active_dpi_index: payload[7],
                dpi_enabled_mask: (payload[6] & 31).max(1),
                lod_mm: payload[lod_idx].clamp(1, 2),
                angle_tune: angle,
                motion_sync: ((payload[4] >> 5) & 1) != 0,
                ripple_control: ((payload[4] >> 4) & 1) != 0,
                angle_snap: (payload[4] & 1) != 0,
                full_speed: ((payload[4] >> 6) & 1) != 0,
                max_speed_20k: ((payload[4] >> 1) & 1) != 0,
                sleep_minutes: (sleep_sec / 60).max(1),
                debounce_ms: payload[47],
                polling_hz: decode_owlnest_polling_code(payload[5]),
            })
        }
        WaizowlProtocolFamily::UwbCloudUltra => None,
    }
}

/// Packs updated OwlNest sensor fields onto an existing 64B sensor payload (read-modify-write).
pub fn pack_owlnest_sensor(
    base: &[u8; WAIZOWL_OWLNEST_FRAME_LEN],
    snap: &WaizowlSensorSnapshot,
    family: WaizowlProtocolFamily,
) -> [u8; WAIZOWL_OWLNEST_FRAME_LEN] {
    let mut out = *base;
    out[3] = 2; // Write subcommand
    match family {
        WaizowlProtocolFamily::OwlNestTriaina => {
            out[4] = u8::from(snap.angle_snap);
            out[5] = u8::from(snap.ripple_control);
            out[6] = u8::from(snap.motion_sync);
            out[7] = u8::from(snap.full_speed);
            out[8] = u8::from(snap.max_speed_20k);
            out[11] = snap.lod_mm.clamp(1, 2);
            out[12] = snap.angle_tune as u8;
            out[13] = snap.active_dpi_index;
            out[14] = (out[14] & 0xE0) | (snap.dpi_enabled_mask & 0x1F).max(1);
            for (i, &(x, y)) in snap.dpi_stages.iter().enumerate() {
                let off = 15 + i * 4;
                let xb = x.to_le_bytes();
                let yb = y.to_le_bytes();
                out[off] = xb[0];
                out[off + 1] = xb[1];
                out[off + 2] = yb[0];
                out[off + 3] = yb[1];
            }
        }
        WaizowlProtocolFamily::OwlNestOldDefault
        | WaizowlProtocolFamily::OwlNestCloud3395
        | WaizowlProtocolFamily::OwlNestOgmPro => {
            let flags = (out[4] & !0x73)
                | (if snap.full_speed { 64 } else { 0 })
                | (if snap.motion_sync { 32 } else { 0 })
                | (if snap.ripple_control { 16 } else { 0 })
                | (if snap.max_speed_20k { 2 } else { 0 })
                | (if snap.angle_snap { 1 } else { 0 });
            out[4] = flags;
            out[5] = encode_owlnest_polling_hz(snap.polling_hz);
            out[6] = (out[6] & 0xE0) | (snap.dpi_enabled_mask & 0x1F).max(1);
            out[7] = snap.active_dpi_index;
            let (lod_idx, angle_idx) = if family == WaizowlProtocolFamily::OwlNestCloud3395 {
                (36usize, 37usize)
            } else {
                (28usize, 29usize)
            };
            out[lod_idx] = snap.lod_mm.clamp(1, 2);
            out[angle_idx] = snap.angle_tune as u8;
            for (i, &(x, y)) in snap.dpi_stages.iter().enumerate() {
                let off = 8 + i * 4;
                let xb = x.to_le_bytes();
                let yb = y.to_le_bytes();
                out[off] = xb[0];
                out[off + 1] = xb[1];
                out[off + 2] = yb[0];
                out[off + 3] = yb[1];
            }
            let sleep_sec = snap.sleep_minutes.saturating_mul(60).to_le_bytes();
            out[43] = sleep_sec[0];
            out[44] = sleep_sec[1];
            out[47] = snap.debounce_ms;
        }
        WaizowlProtocolFamily::UwbCloudUltra => {}
    }
    out
}

// ---------------------------------------------------------------------------
// Cloud Ultra UWB (VID 0x1FC9, Feature Report ID 2, 63B) Parsers & Packers
// ---------------------------------------------------------------------------

/// Parses Cloud Ultra Feature Report ID `2` (63B payload after report ID `0x02`).
pub fn parse_uwb_feature_report(payload: &[u8]) -> Option<(WaizowlStatusSnapshot, WaizowlSensorSnapshot)> {
    if payload.len() < 28 {
        return None;
    }
    let mut dpi_stages = [(800u16, 800u16); 5];
    for (i, slot) in dpi_stages.iter_mut().enumerate() {
        let off = 2 + i * 2;
        let dpi = u16::from_le_bytes([payload[off], payload[off + 1]]);
        *slot = (dpi, dpi);
    }
    let bitmask = payload[20];
    // Bit layout verified from `uwb.waizowl.com/js/app.4bc24381.js`:
    // `0` + bit6(scroll) + bit5(highSpeed) + bit4(h) + bit3(LOD: 0=1mm, 1=2mm) + bit2(ripple) + bit1(angleSnap) + bit0(motionSync)
    let motion_sync = (bitmask & 0x01) != 0;
    let angle_snap = (bitmask & 0x02) != 0;
    let ripple_control = (bitmask & 0x04) != 0;
    let lod_mm = if (bitmask & 0x08) == 0 { 1 } else { 2 };
    let full_speed = (bitmask & 0x20) != 0;
    let angle = if payload[22] > 44 {
        (payload[22] as i16 - 256) as i8
    } else {
        payload[22] as i8
    };
    let sleep_min = if payload[18] == 0 { 10 } else { payload[18] as u16 };
    let polling_hz = decode_uwb_polling_code(payload[15]);
    let status = WaizowlStatusSnapshot {
        battery_percent: payload[12].min(100),
        is_charging: payload[24] == 1,
        active_profile: 1,
        active_dpi_index: payload[1],
        polling_hz,
        sleep_status: if payload[19] == 0xFF { 0 } else { 1 },
    };
    let sensor = WaizowlSensorSnapshot {
        dpi_stages,
        active_dpi_index: payload[1],
        dpi_enabled_mask: 0x1F,
        lod_mm,
        angle_tune: angle,
        motion_sync,
        ripple_control,
        angle_snap,
        full_speed,
        max_speed_20k: full_speed,
        sleep_minutes: sleep_min,
        debounce_ms: 0,
        polling_hz,
    };
    Some((status, sensor))
}

/// Packs updated DPI stages + active index onto a Cloud Ultra 63B Feature Report ID `2` payload.
pub fn pack_uwb_dpi(
    base: &[u8; 63],
    active_index: u8,
    dpi_stages: &[u16; 5],
) -> [u8; WAIZOWL_UWB_REPORT_LEN] {
    let mut out = [0u8; WAIZOWL_UWB_REPORT_LEN];
    out[0] = WAIZOWL_UWB_REPORT_ID;
    out[1..64].copy_from_slice(base);
    out[1 + 1] = active_index.min(4);
    for (i, &dpi) in dpi_stages.iter().enumerate() {
        let clamped = dpi.clamp(50, 30000);
        let le = clamped.to_le_bytes();
        out[1 + 2 + i * 2] = le[0];
        out[1 + 3 + i * 2] = le[1];
    }
    out[1 + 26] = 2;
    out[1 + 27] = 0;
    out
}

/// Packs updated polling rate onto a Cloud Ultra 63B Feature Report ID `2` payload.
pub fn pack_uwb_polling(base: &[u8; 63], hz: u16) -> [u8; WAIZOWL_UWB_REPORT_LEN] {
    let mut out = [0u8; WAIZOWL_UWB_REPORT_LEN];
    out[0] = WAIZOWL_UWB_REPORT_ID;
    out[1..64].copy_from_slice(base);
    let code = encode_uwb_polling_hz(hz);
    out[1 + 14] = 0;
    out[1 + 15] = code;
    out[1 + 16] = code;
    out[1 + 17] = 0;
    out[1 + 26] = 0;
    out[1 + 27] = 0;
    out
}

/// Packs updated performance fields (LOD, sleep, angle, motionSync/ripple/angleSnap/highSpeed) onto Cloud Ultra Feature Report `2`.
pub fn pack_uwb_performance(
    base: &[u8; 63],
    snap: &WaizowlSensorSnapshot,
) -> [u8; WAIZOWL_UWB_REPORT_LEN] {
    let mut out = [0u8; WAIZOWL_UWB_REPORT_LEN];
    out[0] = WAIZOWL_UWB_REPORT_ID;
    out[1..64].copy_from_slice(base);
    out[1 + 18] = snap.sleep_minutes.clamp(1, 30) as u8;
    let existing_high = out[1 + 20] & 0xD0;
    let lod_bit = if snap.lod_mm >= 2 { 0x08 } else { 0x00 };
    let hs_bit = if snap.full_speed { 0x20 } else { 0x00 };
    out[1 + 20] = (existing_high & !0x20)
        | hs_bit
        | lod_bit
        | (if snap.ripple_control { 0x04 } else { 0 })
        | (if snap.angle_snap { 0x02 } else { 0 })
        | (if snap.motion_sync { 0x01 } else { 0 });
    out[1 + 21] = u8::from(snap.angle_tune != 0);
    out[1 + 22] = snap.angle_tune as u8;
    out[1 + 23] = 0;
    out[1 + 26] = 0;
    out[1 + 27] = 0;
    out
}

// ---------------------------------------------------------------------------
// Live HID Client
// ---------------------------------------------------------------------------

impl WaizowlHidClient {
    /// Convenience wrapper that initializes `HidApi` and opens the requested Waizowl device.
    pub fn connect_for_kind(
        target_kind: &str,
        preferred: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        let api = HidApi::new().map_err(|e| format!("HidApi::new failed: {e}"))?;
        Self::open_for_kind(&api, target_kind, preferred)
    }

    /// Background battery probe matching `collection.rs` / `commands.rs` signature:
    /// `Option<(is_charging, battery_percent, connection_mode, voltage_mv)>`.
    pub fn probe_battery_for_kind(
        target_kind: &str,
    ) -> Option<(bool, u8, ConnectionMode, Option<u16>)> {
        let client = Self::connect_for_kind(target_kind, None).ok()?;
        let mode = client.info.connection_mode;
        let (pct, charging) = client.read_battery().ok()?;
        Some((charging, pct, mode, None))
    }

    /// Enumerates connected Waizowl OwlNest (`0x1915` UP `0xFF0A`) and UWB (`0x1FC9`) mice,
    /// dynamically probing shared 1K/8K dongles (`0x0727` / `0x0728`) via `DRIVER_NOTIFY_VERSION` (`0x81`).
    pub fn detect_connected_waizowl_devices(
        api: &HidApi,
    ) -> Vec<(u16, u16, &'static str, ConnectionMode)> {
        let mut out = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for dev_info in api.device_list() {
            let vid = dev_info.vendor_id();
            let pid = dev_info.product_id();
            if is_waizowl_shared_dongle(vid, pid) {
                if dev_info.usage_page() != WAIZOWL_OWLNEST_USAGE_PAGE
                    || dev_info.usage() != WAIZOWL_OWLNEST_USAGE
                {
                    continue;
                }
                let prod = dev_info.product_string().unwrap_or("");
                if is_non_waizowl_nordic_product(prod) {
                    continue;
                }
                if !seen.insert((vid, pid)) {
                    continue;
                }
                if let Ok(device) = dev_info.open_device(api) {
                    let tx = build_owlnest_cmd(&[0x00, 0x00, 0x81, 0x00], true);
                    if device.write(&tx).is_ok() {
                        let mut rx = [0u8; WAIZOWL_OWLNEST_FRAME_LEN];
                        if let Ok(n) = device.read_timeout(&mut rx, 300) {
                            if n >= 8 {
                                if let Some(kind) = parse_owlnest_version_device_id(&rx[..n]) {
                                    out.push((vid, pid, kind, ConnectionMode::Wireless24G));
                                    continue;
                                }
                            }
                        }
                    }
                    if let Some((kind, _)) =
                        crate::mouse_specs::find_spec_for_usb_device(vid, pid, dev_info.product_string())
                    {
                        if is_waizowl_device_kind(kind) {
                            out.push((vid, pid, kind, ConnectionMode::Wireless24G));
                        }
                    }
                }
            } else if let Some(kind) = resolve_unambiguous_waizowl_kind(vid, pid) {
                let mode = if pid == PID_TRIAINA_8K_DONGLE {
                    ConnectionMode::Wireless24G
                } else {
                    ConnectionMode::Wired
                };
                if seen.insert((vid, pid)) {
                    out.push((vid, pid, kind, mode));
                }
            }
        }
        out
    }

    /// Opens a Waizowl HID device (`waizowl_owlnest` on UP `0xFF0A` or `waizowl_uwb` on `0x1FC9`).
    pub fn open_for_kind(
        api: &HidApi,
        target_kind: &str,
        preferred: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        let family = classify_waizowl_family(target_kind)
            .ok_or_else(|| format!("Unsupported Waizowl device kind: {target_kind}"))?;
        let spec = crate::mouse_specs::get_spec_for_device(target_kind);
        let target_vid = spec.vendor_id_u16().unwrap_or(match family {
            WaizowlProtocolFamily::UwbCloudUltra => WAIZOWL_UWB_VID,
            _ => WAIZOWL_OWLNEST_VID,
        });

        let mut candidates: Vec<(u16, bool)> = Vec::new();
        if preferred != Some(ConnectionMode::Wireless24G) {
            for pid in spec.wired_pids_u16() {
                candidates.push((pid, true));
            }
        }
        if preferred != Some(ConnectionMode::Wired) {
            for pid in spec.wireless_pids_u16() {
                candidates.push((pid, false));
            }
        }

        for (pid, is_wired) in candidates {
            for dev_info in api
                .device_list()
                .filter(|d| d.vendor_id() == target_vid && d.product_id() == pid)
            {
                let product_name = dev_info
                    .product_string()
                    .unwrap_or(&spec.display_name)
                    .to_string();
                if target_vid == WAIZOWL_OWLNEST_VID {
                    if is_non_waizowl_nordic_product(&product_name) {
                        continue;
                    }
                    if dev_info.usage_page() != WAIZOWL_OWLNEST_USAGE_PAGE
                        || dev_info.usage() != WAIZOWL_OWLNEST_USAGE
                    {
                        continue;
                    }
                } else if dev_info.usage_page() < 0xFF00 {
                    continue;
                }

                if let Ok(device) = dev_info.open_device(api) {
                    let mode = if is_wired {
                        ConnectionMode::Wired
                    } else {
                        ConnectionMode::Wireless24G
                    };
                    return Ok(Self {
                        device,
                        info: WaizowlDeviceInfo {
                            vid: target_vid,
                            pid,
                            connection_mode: mode,
                            device_kind: target_kind.to_string(),
                            product_name,
                            family,
                        },
                    });
                }
            }
        }

        Err(format!("No matching Waizowl HID device found for {target_kind}"))
    }

    fn is_wireless(&self) -> bool {
        self.info.connection_mode == ConnectionMode::Wireless24G
    }

    fn owlnest_exchange(&self, cmd: &[u8]) -> Result<[u8; WAIZOWL_OWLNEST_FRAME_LEN], String> {
        let tx = build_owlnest_cmd(cmd, self.is_wireless());
        self.device
            .write(&tx)
            .map_err(|e| format!("Waizowl OwlNest write failed: {e}"))?;
        let mut rx = [0u8; WAIZOWL_OWLNEST_FRAME_LEN];
        let n = self
            .device
            .read_timeout(&mut rx, 500)
            .map_err(|e| format!("Waizowl OwlNest read failed: {e}"))?;
        if n == 0 {
            return Err("Waizowl OwlNest read timed out".to_string());
        }
        Ok(rx)
    }

    fn uwb_read_report(&self) -> Result<[u8; 63], String> {
        let mut buf = [0u8; WAIZOWL_UWB_REPORT_LEN];
        buf[0] = WAIZOWL_UWB_REPORT_ID;
        self.device
            .get_feature_report(&mut buf)
            .map_err(|e| format!("Waizowl UWB get_feature_report(2) failed: {e}"))?;
        let mut out = [0u8; 63];
        out.copy_from_slice(&buf[1..64]);
        Ok(out)
    }

    fn uwb_write_report(&self, frame: &[u8; WAIZOWL_UWB_REPORT_LEN]) -> Result<(), String> {
        self.device
            .send_feature_report(frame)
            .map_err(|e| format!("Waizowl UWB send_feature_report(2) failed: {e}"))?;
        thread::sleep(Duration::from_millis(25));
        Ok(())
    }

    /// Reads current battery percentage & charging status.
    pub fn read_battery(&self) -> Result<(u8, bool), String> {
        match self.info.family {
            WaizowlProtocolFamily::UwbCloudUltra => {
                let raw = self.uwb_read_report()?;
                let (status, _) = parse_uwb_feature_report(&raw)
                    .ok_or_else(|| "Invalid Cloud Ultra Feature Report".to_string())?;
                Ok((status.battery_percent, status.is_charging))
            }
            _ => {
                let rx = self.owlnest_exchange(&[0x01, 0x00, 0x81, 0x01])?;
                let status = parse_owlnest_notify(&rx, self.info.family)
                    .ok_or_else(|| "Invalid OwlNest notify response".to_string())?;
                Ok((status.battery_percent, status.is_charging))
            }
        }
    }

    /// Reads sensor configuration snapshot (DPI stages, polling, LOD, Motion Sync, etc.).
    pub fn read_sensor(&self) -> Result<WaizowlSensorSnapshot, String> {
        match self.info.family {
            WaizowlProtocolFamily::UwbCloudUltra => {
                let raw = self.uwb_read_report()?;
                let (_, sensor) = parse_uwb_feature_report(&raw)
                    .ok_or_else(|| "Invalid Cloud Ultra Feature Report".to_string())?;
                Ok(sensor)
            }
            _ => {
                let rx = self.owlnest_exchange(&[0x04, 0x00, 0x81, 0x01])?;
                parse_owlnest_sensor(&rx, self.info.family)
                    .ok_or_else(|| "Invalid OwlNest sensor response".to_string())
            }
        }
    }

    /// Applies updated sensor settings (read-modify-write).
    pub fn write_sensor(&self, snap: &WaizowlSensorSnapshot) -> Result<(), String> {
        match self.info.family {
            WaizowlProtocolFamily::UwbCloudUltra => {
                let base = self.uwb_read_report()?;
                let dpis = [
                    snap.dpi_stages[0].0,
                    snap.dpi_stages[1].0,
                    snap.dpi_stages[2].0,
                    snap.dpi_stages[3].0,
                    snap.dpi_stages[4].0,
                ];
                let dpi_frame = pack_uwb_dpi(&base, snap.active_dpi_index, &dpis);
                self.uwb_write_report(&dpi_frame)?;
                let base2 = self.uwb_read_report()?;
                let poll_frame = pack_uwb_polling(&base2, snap.polling_hz);
                self.uwb_write_report(&poll_frame)?;
                let base3 = self.uwb_read_report()?;
                let perf_frame = pack_uwb_performance(&base3, snap);
                self.uwb_write_report(&perf_frame)?;
                Ok(())
            }
            _ => {
                let base = self.owlnest_exchange(&[0x04, 0x00, 0x81, 0x01])?;
                let packed = pack_owlnest_sensor(&base, snap, self.info.family);
                let tx = build_owlnest_cmd(&packed, self.is_wireless());
                self.device
                    .write(&tx)
                    .map_err(|e| format!("Waizowl OwlNest write_sensor failed: {e}"))?;
                Ok(())
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_all_waizowl_families_and_pids_without_collision() {
        assert_eq!(
            resolve_unambiguous_waizowl_kind(WAIZOWL_OWLNEST_VID, PID_TRIAINA_WIRED),
            Some("waizowl-triaina")
        );
        assert_eq!(
            resolve_unambiguous_waizowl_kind(WAIZOWL_OWLNEST_VID, PID_TRIAINA_8K_DONGLE),
            Some("waizowl-triaina")
        );
        assert_eq!(
            resolve_unambiguous_waizowl_kind(WAIZOWL_OWLNEST_VID, PID_OGM_PRO_V2_MECH_WIRED),
            Some("waizowl-ogm-pro-v2")
        );
        assert_eq!(
            resolve_unambiguous_waizowl_kind(WAIZOWL_OWLNEST_VID, PID_OGM_PRO_V2_OPTICAL_WIRED),
            Some("waizowl-ogm-pro-v2")
        );
        assert_eq!(
            resolve_unambiguous_waizowl_kind(WAIZOWL_OWLNEST_VID, PID_OGM_CLOUD_3950_WIRED),
            Some("waizowl-ogm-cloud-3950")
        );
        assert_eq!(
            resolve_unambiguous_waizowl_kind(WAIZOWL_OWLNEST_VID, PID_OGM_CLOUD_XS_WIRED),
            Some("waizowl-ogm-cloud-xs")
        );
        assert_eq!(
            resolve_unambiguous_waizowl_kind(WAIZOWL_OWLNEST_VID, PID_OGM_CLOUD_WIRED),
            Some("waizowl-ogm-cloud")
        );
        assert_eq!(
            resolve_unambiguous_waizowl_kind(WAIZOWL_OWLNEST_VID, PID_OGM_PRO_WIRED),
            Some("waizowl-ogm-pro")
        );
        assert_eq!(
            resolve_unambiguous_waizowl_kind(WAIZOWL_UWB_VID, 0x00A4),
            Some("waizowl-cloud-ultra")
        );
        // Shared dongles must NOT be hardcoded to one model
        assert_eq!(
            resolve_unambiguous_waizowl_kind(WAIZOWL_OWLNEST_VID, PID_OGM_8K_DONGLE),
            None
        );
        assert_eq!(
            resolve_unambiguous_waizowl_kind(WAIZOWL_OWLNEST_VID, PID_OGM_1K_DONGLE),
            None
        );
        // Shared dongle DeviceID disambiguation
        assert_eq!(resolve_owlnest_device_id(DEVID_OGM_PRO), Some("waizowl-ogm-pro"));
        assert_eq!(resolve_owlnest_device_id(DEVID_OGM_CLOUD), Some("waizowl-ogm-cloud"));
        assert_eq!(resolve_owlnest_device_id(DEVID_OGM_PRO_V2_MECH), Some("waizowl-ogm-pro-v2"));
        assert_eq!(resolve_owlnest_device_id(DEVID_OGM_PRO_V2_OPTICAL), Some("waizowl-ogm-pro-v2"));
        assert_eq!(resolve_owlnest_device_id(DEVID_OGM_CLOUD_3950), Some("waizowl-ogm-cloud-3950"));
        assert_eq!(resolve_owlnest_device_id(DEVID_OGM_CLOUD_XS), Some("waizowl-ogm-cloud-xs"));
        assert_eq!(
            parse_owlnest_version_device_id(&[0, 0, 0, 0, 0xB0, 0x07, 0x00, 0x00]),
            Some("waizowl-ogm-pro")
        );
        assert_eq!(
            parse_owlnest_version_device_id(&[0, 0, 0, 0, 0xFF, 0xFF, 0xFF, 0xFF]),
            None
        );
        // Zero collision with Darmoshark / Ninjutso on VID 0x1915
        assert!(is_non_waizowl_nordic_product("Darmoshark N5 8K"));
        assert!(is_non_waizowl_nordic_product("Ninjutso Sora V2"));
        assert!(!is_non_waizowl_nordic_product("WAIZOWL OGM PRO V2"));
    }

    #[test]
    fn owlnest_wireless_bit_and_sensor_roundtrip() {
        let wired = build_owlnest_cmd(&[0x04, 0x00, 0x81, 0x01], false);
        let wireless = build_owlnest_cmd(&[0x04, 0x00, 0x81, 0x01], true);
        assert_eq!(wired[1], 0x04);
        assert_eq!(wireless[1], 0x44);

        let base = [0u8; WAIZOWL_OWLNEST_FRAME_LEN];
        let snap = WaizowlSensorSnapshot {
            dpi_stages: [(400, 400), (800, 800), (1600, 1600), (3200, 3200), (6400, 6400)],
            active_dpi_index: 1,
            dpi_enabled_mask: 0x0F,
            lod_mm: 2,
            angle_tune: -5,
            motion_sync: true,
            ripple_control: true,
            angle_snap: false,
            full_speed: true,
            max_speed_20k: true,
            sleep_minutes: 5,
            debounce_ms: 2,
            polling_hz: 8000,
        };
        let packed = pack_owlnest_sensor(&base, &snap, WaizowlProtocolFamily::OwlNestOldDefault);
        let parsed = parse_owlnest_sensor(&packed, WaizowlProtocolFamily::OwlNestOldDefault).unwrap();
        assert_eq!(parsed.dpi_stages, snap.dpi_stages);
        assert_eq!(parsed.lod_mm, 2);
        assert_eq!(parsed.angle_tune, -5);
        assert_eq!(parsed.polling_hz, 8000);
        assert_eq!(parsed.sleep_minutes, 5);
        assert_eq!(parsed.debounce_ms, 2);
        assert!(parsed.motion_sync && parsed.ripple_control && parsed.full_speed && parsed.max_speed_20k);

        let tri_packed = pack_owlnest_sensor(&base, &snap, WaizowlProtocolFamily::OwlNestTriaina);
        let tri_parsed = parse_owlnest_sensor(&tri_packed, WaizowlProtocolFamily::OwlNestTriaina).unwrap();
        assert_eq!(tri_parsed.dpi_stages, snap.dpi_stages);
        assert_eq!(tri_parsed.lod_mm, 2);
        assert_eq!(tri_parsed.angle_tune, -5);
    }

    #[test]
    fn uwb_cloud_ultra_feature_report_roundtrip() {
        let mut base = [0u8; 63];
        base[12] = 87; // battery %
        base[24] = 1;  // charging
        let dpi_frame = pack_uwb_dpi(&base, 2, &[400, 800, 1600, 3200, 6400]);
        let mut mid = [0u8; 63];
        mid.copy_from_slice(&dpi_frame[1..64]);
        let poll_frame = pack_uwb_polling(&mid, 8000);
        mid.copy_from_slice(&poll_frame[1..64]);
        let perf_snap = WaizowlSensorSnapshot {
            dpi_stages: [(400, 400), (800, 800), (1600, 1600), (3200, 3200), (6400, 6400)],
            active_dpi_index: 2,
            dpi_enabled_mask: 0x1F,
            lod_mm: 2,
            angle_tune: -4,
            motion_sync: true,
            ripple_control: false,
            angle_snap: true,
            full_speed: true,
            max_speed_20k: true,
            sleep_minutes: 10,
            debounce_ms: 0,
            polling_hz: 8000,
        };
        let perf_frame = pack_uwb_performance(&mid, &perf_snap);
        let (status, sensor) = parse_uwb_feature_report(&perf_frame[1..64]).unwrap();
        assert_eq!(status.battery_percent, 87);
        assert!(status.is_charging);
        assert_eq!(status.polling_hz, 8000);
        assert_eq!(sensor.active_dpi_index, 2);
        assert_eq!(sensor.dpi_stages[2], (1600, 1600));
        assert_eq!(sensor.lod_mm, 2);
        assert_eq!(sensor.angle_tune, -4);
        assert!(sensor.motion_sync && !sensor.ripple_control && sensor.angle_snap && sensor.full_speed);
    }
}
