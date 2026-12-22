//! Native USB HID protocol driver for VGN gaming mice (6 VGN-native sub-families).
//!
//! Primary-source wire specifications verified directly from live official VGN V-HUB JS bundles
//! (`hub.vgnlab.com/assets/index-t0bwHwFj.js` and `vendor-bytech-Chc84dq5.js`):
//!
//! 1. **YJX (`VgnSubFamily::Yjx`, class `od`)** — 6 models:
//!    - VID `0x391D` (and alt `0x3837` for Dragonfly 3 SE)
//!    - Usage Page `0xFF01`, Usage `0x0010` (16), Report ID `0x00`, 64-byte Interrupt OUT/IN (`0x55` magic header)
//!    - Models: `vgn-dragonfly-3-se`, `vgn-dragonfly-3-pro`, `vgn-dragonfly-f1-v2-se`,
//!      `vgn-dragonfly-f1-v2-pro`, `vgn-dragonfly-y2-v2-plus`, `vgn-dragonfly-y2-v2-pro`
//!
//! 2. **KC2 (`VgnSubFamily::Kc2`, class `fr`)** — 6 models:
//!    - VID `0x391D`, Usage Page `0xFFC1` (or `0x008C` on dongle), Usage `0x0001`, Report ID `0xB5` (181) / `0xB3` (179)
//!    - Models: `vgn-dragonfly-f1-v5-turbo`, `vgn-dragonfly-f1-v5-turbo-plus`,
//!      `vgn-dragonfly-3-turbo`, `vgn-dragonfly-3-turbo-plus`,
//!      `vgn-dragonfly-3-mini-turbo`, `vgn-dragonfly-3-mini-turbo-plus`
//!
//! 3. **RY V2 (`VgnSubFamily::Ry`, class `ng`)** — 5 models:
//!    - VID `0x391D`, Usage Page `0xFFFF`, Usage `0x0002`, Report ID `0x00`, 64-byte Feature Report + `0xFF - sum` CRC
//!    - Distinct from legacy `0x3151` `royuan_protocol.rs`; supports 2.4GHz dongle `0xF7`/`0xFC` handshake
//!    - Models: `vgn-dragonfly-f1-v2-pro-max`, `vgn-dragonfly-f1-v5-ultra`,
//!      `vgn-dragonfly-y2-v2-pro-max`, `vgn-dragonfly-3-pro-max`, `vgn-dragonfly-3-ultra`
//!
//! 4. **Bytech (`VgnSubFamily::Bytech`, class `hg` + `vendor-bytech`)** — 2 models:
//!    - VID `0x391D`, Usage Page `0xFF04`, Usage `0x0001`, Report ID `0x08`, short-packet `[main, sub, flags, len, payload..., crc]`
//!    - Models: `vgn-dragonfly-f1-v2-se-plus`, `vgn-dragonfly-f1-v2-pro-plus`
//!
//! 5. **LD / Airoha AB1623 (`VgnSubFamily::Ld`, class `Wr`)** — 2 models:
//!    - VID `0x391D`, Usage Page `0xFFA0`, Usage `0x0002`, Report ID `0xA0` (160), 32B/63B Interrupt OUT/IN
//!    - Models: `vgn-falcon-3-extreme`, `vgn-falcon-3-extreme-plus`
//!
//! 6. **King / Sparklink NearLink (`VgnSubFamily::King`, class `Zd`)** — 1 model:
//!    - VID `0x9981` (`0x6002`/`0x7002`) & alt VID `0x372E` (`0x10AC`/`0x10AD`)
//!    - Usage Page `0xFF10`, Usage `0x0010` (16), Report ID `0x20` (32), 63B body with 7B `[0x11, 0, len, 1, 0, 1, 0]` header
//!    - Model: `vgn-dragonfly-king`
//!
//! Note: The 22 CompX-based VGN models (Dragonfly F1/F1 SE/F2/Y2/Dragonfly 3 Master etc.) use `compx_protocol.rs`.

use crate::hid_protocol::ConnectionMode;
use hidapi::{HidApi, HidDevice};
use std::thread;
use std::time::Duration;

pub const VGN_VID: u16 = 0x391D;
pub const VGN_YJX_ALT_VID: u16 = 0x3837;
pub const VGN_KING_VID: u16 = 0x9981;
pub const VGN_KING_ALT_VID: u16 = 0x372E;

// Usage Pages & Usages
pub const YJX_USAGE_PAGE: u16 = 0xFF01;
pub const YJX_USAGE: u16 = 0x0010;

pub const KC2_USAGE_PAGE: u16 = 0xFFC1;
pub const KC2_ALT_USAGE_PAGE: u16 = 0x008C;
pub const KC2_USAGE: u16 = 0x0001;
pub const KC2_REPORT_ID_SHORT: u8 = 0xB5; // 181
pub const KC2_REPORT_ID_LONG: u8 = 0xB3; // 179

pub const RY_USAGE_PAGE: u16 = 0xFFFF;
pub const RY_USAGE: u16 = 0x0002;

pub const BYTECH_USAGE_PAGE: u16 = 0xFF04;
pub const BYTECH_USAGE: u16 = 0x0001;
pub const BYTECH_REPORT_ID: u8 = 0x08;

pub const LD_USAGE_PAGE: u16 = 0xFFA0;
pub const LD_USAGE: u16 = 0x0002;
pub const LD_REPORT_ID: u8 = 0xA0; // 160

pub const KING_USAGE_PAGE: u16 = 0xFF10;
pub const KING_USAGE: u16 = 0x0010;
pub const KING_REPORT_ID: u8 = 0x20; // 32

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VgnSubFamily {
    Yjx,
    Kc2,
    Ry,
    Bytech,
    Ld,
    King,
}

#[derive(Debug, Clone, Copy)]
pub struct VgnDeviceEntry {
    pub device_kind: &'static str,
    pub vid: u16,
    pub pid: u16,
    pub is_wired: bool,
    pub family: VgnSubFamily,
    pub is_3955: bool,
    pub is_3950: bool,
    pub dpi_step: u16,
}

/// Complete static table of all 22 VGN-native models (including alternate VIDs).
pub const VGN_NATIVE_DEVICES: &[VgnDeviceEntry] = &[
    // --- YJX (6 models) ---
    VgnDeviceEntry { device_kind: "vgn-dragonfly-3-se", vid: VGN_VID, pid: 0x1001, is_wired: true, family: VgnSubFamily::Yjx, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-3-se", vid: VGN_VID, pid: 0x1A01, is_wired: false, family: VgnSubFamily::Yjx, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-3-se", vid: VGN_YJX_ALT_VID, pid: 0x4042, is_wired: false, family: VgnSubFamily::Yjx, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-3-pro", vid: VGN_VID, pid: 0x1003, is_wired: true, family: VgnSubFamily::Yjx, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-3-pro", vid: VGN_VID, pid: 0x1A03, is_wired: false, family: VgnSubFamily::Yjx, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-f1-v2-se", vid: VGN_VID, pid: 0x1019, is_wired: true, family: VgnSubFamily::Yjx, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-f1-v2-se", vid: VGN_VID, pid: 0x1A16, is_wired: false, family: VgnSubFamily::Yjx, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-f1-v2-pro", vid: VGN_VID, pid: 0x1017, is_wired: true, family: VgnSubFamily::Yjx, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-f1-v2-pro", vid: VGN_VID, pid: 0x1A14, is_wired: false, family: VgnSubFamily::Yjx, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-y2-v2-plus", vid: VGN_VID, pid: 0x100B, is_wired: true, family: VgnSubFamily::Yjx, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-y2-v2-plus", vid: VGN_VID, pid: 0x1A0A, is_wired: false, family: VgnSubFamily::Yjx, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-y2-v2-pro", vid: VGN_VID, pid: 0x100A, is_wired: true, family: VgnSubFamily::Yjx, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-y2-v2-pro", vid: VGN_VID, pid: 0x1A09, is_wired: false, family: VgnSubFamily::Yjx, is_3955: false, is_3950: false, dpi_step: 50 },
    // --- KC2 (6 models) ---
    VgnDeviceEntry { device_kind: "vgn-dragonfly-f1-v5-turbo", vid: VGN_VID, pid: 0x1025, is_wired: true, family: VgnSubFamily::Kc2, is_3955: false, is_3950: true, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-f1-v5-turbo", vid: VGN_VID, pid: 0x1A22, is_wired: false, family: VgnSubFamily::Kc2, is_3955: false, is_3950: true, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-f1-v5-turbo-plus", vid: VGN_VID, pid: 0x1026, is_wired: true, family: VgnSubFamily::Kc2, is_3955: true, is_3950: false, dpi_step: 1 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-f1-v5-turbo-plus", vid: VGN_VID, pid: 0x1A23, is_wired: false, family: VgnSubFamily::Kc2, is_3955: true, is_3950: false, dpi_step: 1 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-3-turbo", vid: VGN_VID, pid: 0x1023, is_wired: true, family: VgnSubFamily::Kc2, is_3955: false, is_3950: true, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-3-turbo", vid: VGN_VID, pid: 0x1A20, is_wired: false, family: VgnSubFamily::Kc2, is_3955: false, is_3950: true, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-3-turbo-plus", vid: VGN_VID, pid: 0x1024, is_wired: true, family: VgnSubFamily::Kc2, is_3955: true, is_3950: false, dpi_step: 1 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-3-turbo-plus", vid: VGN_VID, pid: 0x1A21, is_wired: false, family: VgnSubFamily::Kc2, is_3955: true, is_3950: false, dpi_step: 1 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-3-mini-turbo", vid: VGN_VID, pid: 0x103C, is_wired: true, family: VgnSubFamily::Kc2, is_3955: false, is_3950: true, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-3-mini-turbo", vid: VGN_VID, pid: 0x1A35, is_wired: false, family: VgnSubFamily::Kc2, is_3955: false, is_3950: true, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-3-mini-turbo-plus", vid: VGN_VID, pid: 0x103D, is_wired: true, family: VgnSubFamily::Kc2, is_3955: true, is_3950: false, dpi_step: 1 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-3-mini-turbo-plus", vid: VGN_VID, pid: 0x1A36, is_wired: false, family: VgnSubFamily::Kc2, is_3955: true, is_3950: false, dpi_step: 1 },
    // --- RY V2 (5 models) ---
    VgnDeviceEntry { device_kind: "vgn-dragonfly-f1-v2-pro-max", vid: VGN_VID, pid: 0x1015, is_wired: true, family: VgnSubFamily::Ry, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-f1-v2-pro-max", vid: VGN_VID, pid: 0x1A13, is_wired: false, family: VgnSubFamily::Ry, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-f1-v5-ultra", vid: VGN_VID, pid: 0x102F, is_wired: true, family: VgnSubFamily::Ry, is_3955: false, is_3950: true, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-f1-v5-ultra", vid: VGN_VID, pid: 0x1A2B, is_wired: false, family: VgnSubFamily::Ry, is_3955: false, is_3950: true, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-y2-v2-pro-max", vid: VGN_VID, pid: 0x1008, is_wired: true, family: VgnSubFamily::Ry, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-y2-v2-pro-max", vid: VGN_VID, pid: 0x1A08, is_wired: false, family: VgnSubFamily::Ry, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-3-pro-max", vid: VGN_VID, pid: 0x1004, is_wired: true, family: VgnSubFamily::Ry, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-3-pro-max", vid: VGN_VID, pid: 0x1A04, is_wired: false, family: VgnSubFamily::Ry, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-3-ultra", vid: VGN_VID, pid: 0x1028, is_wired: true, family: VgnSubFamily::Ry, is_3955: false, is_3950: true, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-3-ultra", vid: VGN_VID, pid: 0x1A25, is_wired: false, family: VgnSubFamily::Ry, is_3955: false, is_3950: true, dpi_step: 50 },
    // --- Bytech (2 models) ---
    VgnDeviceEntry { device_kind: "vgn-dragonfly-f1-v2-se-plus", vid: VGN_VID, pid: 0x1033, is_wired: true, family: VgnSubFamily::Bytech, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-f1-v2-se-plus", vid: VGN_VID, pid: 0x1A2E, is_wired: false, family: VgnSubFamily::Bytech, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-f1-v2-pro-plus", vid: VGN_VID, pid: 0x103E, is_wired: true, family: VgnSubFamily::Bytech, is_3955: false, is_3950: false, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-f1-v2-pro-plus", vid: VGN_VID, pid: 0x1A37, is_wired: false, family: VgnSubFamily::Bytech, is_3955: false, is_3950: false, dpi_step: 50 },
    // --- LD / Airoha AB1623 (2 models) ---
    VgnDeviceEntry { device_kind: "vgn-falcon-3-extreme", vid: VGN_VID, pid: 0x102E, is_wired: true, family: VgnSubFamily::Ld, is_3955: false, is_3950: true, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-falcon-3-extreme", vid: VGN_VID, pid: 0x1A2A, is_wired: false, family: VgnSubFamily::Ld, is_3955: false, is_3950: true, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-falcon-3-extreme-plus", vid: VGN_VID, pid: 0x1037, is_wired: true, family: VgnSubFamily::Ld, is_3955: true, is_3950: false, dpi_step: 1 },
    VgnDeviceEntry { device_kind: "vgn-falcon-3-extreme-plus", vid: VGN_VID, pid: 0x1A29, is_wired: false, family: VgnSubFamily::Ld, is_3955: true, is_3950: false, dpi_step: 1 },
    // --- King / Sparklink NearLink (1 model, 2 VIDs) ---
    VgnDeviceEntry { device_kind: "vgn-dragonfly-king", vid: VGN_KING_VID, pid: 0x6002, is_wired: true, family: VgnSubFamily::King, is_3955: false, is_3950: true, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-king", vid: VGN_KING_VID, pid: 0x7002, is_wired: false, family: VgnSubFamily::King, is_3955: false, is_3950: true, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-king", vid: VGN_KING_ALT_VID, pid: 0x10AC, is_wired: true, family: VgnSubFamily::King, is_3955: false, is_3950: true, dpi_step: 50 },
    VgnDeviceEntry { device_kind: "vgn-dragonfly-king", vid: VGN_KING_ALT_VID, pid: 0x10AD, is_wired: false, family: VgnSubFamily::King, is_3955: false, is_3950: true, dpi_step: 50 },
];

#[derive(Debug, Clone)]
pub struct VgnDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
    pub family: VgnSubFamily,
    pub is_3955: bool,
    pub is_3950: bool,
    pub dpi_step: u16,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VgnSettingsSnapshot {
    pub dpi_stages: Vec<(u16, u16)>,
    pub active_dpi_index: u8,
    pub polling_hz: u16,
    pub lod_mm_x10: u8, // e.g., 7 = 0.7mm, 10 = 1.0mm, 20 = 2.0mm
    pub debounce_ms: u8,
    pub sleep_secs: u16,
    pub motion_sync: bool,
    pub angle_snap: bool,
    pub ripple_control: bool,
    pub angle_tune_deg: i8,
    pub hyper_mode: bool,
    pub fps_20k: bool,
    pub active_profile: u8,
    pub battery_percent: Option<u8>,
    pub is_charging: bool,
}

impl Default for VgnSettingsSnapshot {
    fn default() -> Self {
        Self {
            dpi_stages: vec![(400, 400), (800, 800), (1600, 1600), (3200, 3200)],
            active_dpi_index: 1,
            polling_hz: 1000,
            lod_mm_x10: 10,
            debounce_ms: 8,
            sleep_secs: 180,
            motion_sync: false,
            angle_snap: false,
            ripple_control: false,
            angle_tune_deg: 0,
            hyper_mode: false,
            fps_20k: false,
            active_profile: 0,
            battery_percent: None,
            is_charging: false,
        }
    }
}

pub struct VgnHidClient {
    device: HidDevice,
    pub info: VgnDeviceInfo,
}

pub fn is_vgn_device_kind(kind: &str) -> bool {
    crate::mouse_specs::get_spec_for_device(kind).protocol == "vgn"
}

pub fn lookup_vgn_entry_by_vid_pid(vid: u16, pid: u16) -> Option<&'static VgnDeviceEntry> {
    VGN_NATIVE_DEVICES
        .iter()
        .find(|e| e.vid == vid && e.pid == pid)
}

pub fn lookup_vgn_family_for_kind(kind: &str) -> Option<VgnSubFamily> {
    VGN_NATIVE_DEVICES
        .iter()
        .find(|e| e.device_kind == kind)
        .map(|e| e.family)
}

pub fn matches_subfamily_interface(family: VgnSubFamily, usage_page: u16, usage: u16) -> bool {
    match family {
        VgnSubFamily::Yjx => usage_page == YJX_USAGE_PAGE && usage == YJX_USAGE,
        VgnSubFamily::Kc2 => {
            (usage_page == KC2_USAGE_PAGE || usage_page == KC2_ALT_USAGE_PAGE)
                && usage == KC2_USAGE
        }
        VgnSubFamily::Ry => usage_page == RY_USAGE_PAGE && usage == RY_USAGE,
        VgnSubFamily::Bytech => usage_page == BYTECH_USAGE_PAGE && usage == BYTECH_USAGE,
        VgnSubFamily::Ld => usage_page == LD_USAGE_PAGE && usage == LD_USAGE,
        VgnSubFamily::King => usage_page == KING_USAGE_PAGE && usage == KING_USAGE,
    }
}

// ============================================================================
// 1. YJX (`class od`, up=0xFF01 u=16 rid=0) Packet Builders & Parsers
// ============================================================================

pub mod yjx {
    use super::*;

    pub const CMD_DEVICE_INFO: u8 = 3;
    pub const CMD_GET_KEY_MATRIX: u8 = 8;
    pub const CMD_SET_KEY_MATRIX: u8 = 9;
    pub const CMD_GET_PERFORMANCE: u8 = 14;
    pub const CMD_SET_PERFORMANCE: u8 = 15;
    pub const CMD_GET_BATTERY: u8 = 48;
    pub const CMD_MOUSE_ONLINE: u8 = 237;

    pub fn build_frame(cmd_hdr: &[u8; 7], payload: &[u8]) -> [u8; 65] {
        let mut buf = [0u8; 65];
        buf[0] = 0x00; // Report ID 0
        buf[1] = 0x55; // YJX magic byte
        buf[2..9].copy_from_slice(cmd_hdr);
        let n = payload.len().min(56);
        buf[9..9 + n].copy_from_slice(&payload[..n]);
        buf
    }

    pub fn polling_hz_to_code(hz: u16) -> u8 {
        match hz {
            125 => 1,
            250 => 2,
            500 => 3,
            _ => 4, // 1000Hz
        }
    }

    pub fn code_to_polling_hz(code: u8) -> u16 {
        match code {
            1 => 125,
            2 => 250,
            3 => 500,
            _ => 1000,
        }
    }

    pub fn decode_battery(rx: &[u8]) -> Option<(u8, bool)> {
        if rx.len() < 10 || rx[1] != CMD_GET_BATTERY {
            return None;
        }
        let d = &rx[8..];
        let is_charging = d[1] == 1;
        let pct = d[0].min(100);
        Some((pct, is_charging))
    }

    pub fn decode_performance(d: &[u8]) -> Option<VgnSettingsSnapshot> {
        if d.len() < 46 {
            return None;
        }
        let max_stages = (d[3] as usize).clamp(1, 6);
        let active = d[4].saturating_sub(1).min((max_stages - 1) as u8);
        let mut stages = Vec::with_capacity(max_stages);
        for i in 0..max_stages {
            let off = 5 + 2 * i;
            let dpi = u16::from_le_bytes([d[off], d[off + 1]]).max(50);
            stages.push((dpi, dpi));
        }
        let flags = d[42];
        Some(VgnSettingsSnapshot {
            dpi_stages: stages,
            active_dpi_index: active,
            polling_hz: code_to_polling_hz(d[2]),
            lod_mm_x10: if d[41] >= 2 { 20 } else { 10 },
            debounce_ms: d[43],
            sleep_secs: (d[44] as u16).saturating_mul(60),
            angle_snap: (flags & 0x01) != 0,
            ripple_control: (flags & 0x10) != 0,
            motion_sync: (flags & 0x20) != 0,
            hyper_mode: d[45] == 1,
            ..Default::default()
        })
    }

    pub fn encode_performance(base: &[u8; 56], snap: &VgnSettingsSnapshot) -> [u8; 56] {
        let mut out = *base;
        out[2] = polling_hz_to_code(snap.polling_hz);
        let count = snap.dpi_stages.len().clamp(1, 6);
        out[3] = count as u8;
        out[4] = snap.active_dpi_index.min((count - 1) as u8) + 1;
        for (i, &(x, _)) in snap.dpi_stages.iter().take(6).enumerate() {
            let [lo, hi] = x.to_le_bytes();
            out[5 + 2 * i] = lo;
            out[6 + 2 * i] = hi;
        }
        out[41] = if snap.lod_mm_x10 >= 15 { 2 } else { 1 };
        let mut flags = out[42] & !(0x01 | 0x10 | 0x20);
        if snap.angle_snap {
            flags |= 0x01;
        }
        if snap.ripple_control {
            flags |= 0x10;
        }
        if snap.motion_sync {
            flags |= 0x20;
        }
        out[42] = flags;
        out[43] = snap.debounce_ms;
        out[44] = ((snap.sleep_secs / 60).clamp(1, 30)) as u8;
        out[45] = if snap.hyper_mode { 1 } else { 0 };
        out
    }

    pub fn build_set_performance_frame(perf_buf: &[u8; 56]) -> [u8; 65] {
        build_frame(&[CMD_SET_PERFORMANCE, 0, 0, 46, 1, 1, 0], perf_buf)
    }
}

// ============================================================================
// 2. KC2 (`class fr`, up=0xFFC1/0x008C u=1 rid=0xB5/0xB3) Packet Builders & Parsers
// ============================================================================

pub mod kc2 {
    use super::*;

    pub const CMD_CONN_STATUS: u8 = 3;
    pub const CMD_GET_DEVICE_INFO: u8 = 6;
    pub const CMD_SLEEP_TIME: u8 = 10;
    pub const CMD_SET_PROFILE: u8 = 14;
    pub const CMD_SET_REPORT_RATE: u8 = 65;
    pub const CMD_SET_PERFORMANCE: u8 = 66;
    pub const CMD_SET_DEBOUNCE: u8 = 67;
    pub const CMD_SET_DPI: u8 = 72;
    pub const CMD_GET_DPI: u8 = 73;

    pub fn polling_hz_to_code(hz: u16) -> u8 {
        match hz {
            125 => 0,
            250 => 6,
            500 => 1,
            1000 => 2,
            2000 => 3,
            4000 => 4,
            8000 => 5,
            _ => 2,
        }
    }

    pub fn code_to_polling_hz(code: u8) -> u16 {
        match code {
            0 => 125,
            6 => 250,
            1 => 500,
            2 => 1000,
            3 => 2000,
            4 => 4000,
            5 => 8000,
            _ => 1000,
        }
    }

    pub fn debounce_for_set(ms: u8) -> u8 {
        if ms <= 2 {
            ms + 2
        } else {
            ms
        }
    }

    pub fn debounce_for_get(raw: u8) -> u8 {
        if raw <= 4 {
            raw.saturating_sub(2)
        } else {
            raw
        }
    }

    pub fn lod_mm_x10_to_code(mm_x10: u8, is_3955: bool) -> u8 {
        if is_3955 {
            // 0.7..1.7mm -> 1..11
            mm_x10.clamp(7, 17) - 6
        } else {
            match mm_x10 {
                0..=8 => 3,  // 0.7mm
                9..=14 => 1, // 1.0mm
                _ => 2,      // 2.0mm
            }
        }
    }

    pub fn code_to_lod_mm_x10(code: u8, is_3955: bool) -> u8 {
        if is_3955 {
            code.clamp(1, 11) + 6
        } else {
            match code {
                3 => 7,
                2 => 20,
                _ => 10,
            }
        }
    }

    pub fn build_long_cmd(cmd: u8) -> [u8; 64] {
        let mut buf = [0u8; 64];
        buf[0] = KC2_REPORT_ID_LONG;
        buf[1] = cmd;
        buf
    }

    pub fn build_set_report_rate(hz: u16) -> [u8; 21] {
        let code = polling_hz_to_code(hz);
        let mut buf = [0u8; 21];
        buf[0] = KC2_REPORT_ID_SHORT;
        buf[1] = CMD_SET_REPORT_RATE;
        buf[2] = code;
        buf[3] = code;
        buf[4] = 0;
        buf[5] = 1;
        buf[6] = 2;
        buf[7] = 3;
        buf[8] = 4;
        buf[9] = 5;
        buf[10] = 7;
        buf[11] = 6;
        buf
    }

    pub fn build_set_debounce(ms: u8) -> [u8; 21] {
        let mut buf = [0u8; 21];
        buf[0] = KC2_REPORT_ID_SHORT;
        buf[1] = CMD_SET_DEBOUNCE;
        buf[2] = debounce_for_set(ms);
        buf
    }

    pub fn build_set_sleep_minutes(mins: u8) -> [u8; 21] {
        let mut buf = [0u8; 21];
        buf[0] = KC2_REPORT_ID_SHORT;
        buf[1] = CMD_SLEEP_TIME;
        buf[2] = 1;
        buf[3] = mins.clamp(1, 10);
        buf[5] = mins.clamp(1, 10);
        buf
    }

    pub fn build_set_performance(snap: &VgnSettingsSnapshot, is_3955: bool) -> [u8; 21] {
        let mut buf = [0u8; 21];
        buf[0] = KC2_REPORT_ID_SHORT;
        buf[1] = CMD_SET_PERFORMANCE;
        let lod_code = lod_mm_x10_to_code(snap.lod_mm_x10, is_3955);
        buf[2] = if is_3955 { 0 } else { lod_code };
        buf[3] = if snap.ripple_control { 1 } else { 2 };
        buf[4] = if snap.angle_snap { 1 } else { 2 };
        buf[5] = if snap.motion_sync { 1 } else { 2 };
        buf[6] = 0;
        buf[7] = 1;
        buf[8] = if snap.hyper_mode { 2 } else { 1 };
        buf[9] = if snap.fps_20k { 2 } else { 1 };
        buf[10] = 2;
        buf[11] = snap.angle_tune_deg as u8;
        buf[12] = if is_3955 { lod_code } else { 0 };
        buf
    }

    pub fn build_set_dpi(base_63: &[u8; 63], snap: &VgnSettingsSnapshot) -> [u8; 64] {
        let mut buf = [0u8; 64];
        buf[0] = KC2_REPORT_ID_LONG;
        buf[1..64].copy_from_slice(base_63);
        let count = snap.dpi_stages.len().clamp(1, 6);
        let active = snap.active_dpi_index.min((count - 1) as u8);
        buf[1] = CMD_SET_DPI;
        buf[2] = active;
        buf[3] = active;
        buf[4] = active;
        buf[5] = count as u8;
        for (i, &(x, y)) in snap.dpi_stages.iter().take(6).enumerate() {
            let [xlo, xhi] = x.to_le_bytes();
            let [ylo, yhi] = y.to_le_bytes();
            buf[1 + 5 + 2 * i] = xlo;
            buf[1 + 6 + 2 * i] = xhi;
            buf[1 + 21 + 2 * i] = ylo;
            buf[1 + 22 + 2 * i] = yhi;
        }
        buf
    }

    pub fn decode_device_info(body: &[u8], is_wired: bool, is_3955: bool, snap: &mut VgnSettingsSnapshot) -> bool {
        if body.len() < 62 || body[0] != CMD_GET_DEVICE_INFO {
            return false;
        }
        snap.active_profile = body[1];
        let rate_byte = if is_wired { body[2] } else { body[3] };
        snap.polling_hz = code_to_polling_hz((rate_byte >> 4) & 0x0F);
        let f = body[15];
        snap.ripple_control = (f & 0x04) != 0;
        snap.angle_snap = (f & 0x08) != 0;
        snap.motion_sync = (f & 0x10) != 0;
        snap.hyper_mode = (f & 0x80) != 0;
        snap.battery_percent = Some((body[19] & 0x7F).min(100));
        snap.debounce_ms = debounce_for_get(body[30]);
        snap.fps_20k = body[52] == 1;
        snap.angle_tune_deg = body[55] as i8;
        snap.lod_mm_x10 = if is_3955 {
            code_to_lod_mm_x10(body[61], true)
        } else {
            code_to_lod_mm_x10(f & 0x03, false)
        };
        true
    }

    pub fn decode_dpi_info(body: &[u8], snap: &mut VgnSettingsSnapshot) -> bool {
        if body.len() < 36 || body[0] != CMD_GET_DPI {
            return false;
        }
        let count = (body[4] as usize).clamp(1, 6);
        snap.active_dpi_index = body[1].min((count - 1) as u8);
        let mut stages = Vec::with_capacity(count);
        for i in 0..count {
            let x = u16::from_le_bytes([body[5 + 2 * i], body[6 + 2 * i]]).max(50);
            let y = u16::from_le_bytes([body[21 + 2 * i], body[22 + 2 * i]]).max(50);
            stages.push((x, y));
        }
        snap.dpi_stages = stages;
        true
    }
}

// ============================================================================
// 3. RY V2 (`class ng`, up=0xFFFF u=2 rid=0, Feature Report 64B)
// ============================================================================

pub mod ry {
    use super::*;

    pub const CMD_SET_PROFILE: u8 = 2;
    pub const CMD_SET_DEBOUNCE: u8 = 4;
    pub const CMD_SET_SLEEP: u8 = 6;
    pub const CMD_SET_BLU_SLEEP: u8 = 7;
    pub const CMD_SET_REPORT_RATE: u8 = 8;
    pub const CMD_SET_DPI: u8 = 16;
    pub const CMD_SET_LOD: u8 = 17;
    pub const CMD_SET_ANGLE: u8 = 18;
    pub const CMD_SET_RIPPLE: u8 = 19;
    pub const CMD_SET_MOTION_SYNC: u8 = 20;
    pub const CMD_SET_FPS: u8 = 21;
    pub const CMD_SET_ANGLE_VALUE: u8 = 24;

    pub const CMD_GET_POWER: u8 = 138; // 0x8A
    pub const CMD_GET_DPI: u8 = 144; // 0x90
    pub const CMD_GET_FPS: u8 = 149; // 0x95
    pub const CMD_GET_ANGLE_VALUE: u8 = 152; // 0x98
    pub const CMD_GET_CONFIG: u8 = 159; // 0x9F

    pub const CMD_DONGLE_STATUS: u8 = 247; // 0xF7
    pub const CMD_DONGLE_INIT: u8 = 246; // 0xF6
    pub const CMD_DONGLE_FETCH: u8 = 252; // 0xFC

    pub fn checksum(hdr: &[u8]) -> u8 {
        let sum = hdr.iter().fold(0u8, |acc, &b| acc.wrapping_add(b));
        0xFFu8.wrapping_sub(sum)
    }

    pub fn build_feature_report(hdr: &[u8], extra: &[u8]) -> [u8; 65] {
        let mut buf = [0u8; 65];
        buf[0] = 0x00; // Report ID 0
        let hlen = hdr.len().min(63);
        buf[1..1 + hlen].copy_from_slice(&hdr[..hlen]);
        buf[1 + hlen] = checksum(&hdr[..hlen]);
        let start = 1 + hlen + 1;
        let max_extra = 65usize.saturating_sub(start);
        let elen = extra.len().min(max_extra);
        buf[start..start + elen].copy_from_slice(&extra[..elen]);
        buf
    }

    pub fn polling_hz_to_code(hz: u16) -> u8 {
        match hz {
            125 => 8,
            250 => 4,
            500 => 2,
            1000 => 1,
            2000 => 132,
            4000 => 130,
            8000 => 129,
            _ => 1,
        }
    }

    pub fn code_to_polling_hz(code: u8) -> u16 {
        match code {
            8 => 125,
            4 => 250,
            2 => 500,
            1 => 1000,
            132 => 2000,
            130 => 4000,
            129 => 8000,
            _ => 1000,
        }
    }

    pub fn lod_mm_x10_to_code(mm_x10: u8, is_3950: bool) -> u8 {
        if is_3950 {
            match mm_x10 {
                0..=8 => 0,  // 0.7mm
                9..=14 => 1, // 1.0mm
                _ => 2,      // 2.0mm
            }
        } else if mm_x10 >= 15 {
            1 // 2mm
        } else {
            0 // 1mm
        }
    }

    pub fn code_to_lod_mm_x10(code: u8, is_3950: bool) -> u8 {
        if is_3950 {
            match code {
                0 => 7,
                2 => 20,
                _ => 10,
            }
        } else if code >= 1 {
            20
        } else {
            10
        }
    }

    pub fn decode_config(resp: &[u8], is_3950: bool, snap: &mut VgnSettingsSnapshot) -> bool {
        if resp.len() < 20 {
            return false;
        }
        snap.active_profile = resp[8];
        snap.debounce_ms = resp[9];
        snap.sleep_secs = u16::from_le_bytes([resp[11], resp[12]]);
        snap.polling_hz = code_to_polling_hz(resp[15]);
        snap.lod_mm_x10 = code_to_lod_mm_x10(resp[16], is_3950);
        snap.angle_snap = resp[17] == 1;
        snap.ripple_control = resp[18] == 1;
        snap.motion_sync = resp[19] == 1;
        true
    }

    pub fn decode_dpi(resp: &[u8], snap: &mut VgnSettingsSnapshot) -> bool {
        if resp.len() < 40 {
            return false;
        }
        let count = (resp[3] as usize).clamp(1, 6);
        snap.active_dpi_index = resp[2].min((count - 1) as u8);
        let mut stages = Vec::with_capacity(count);
        for i in 0..count {
            let x = u16::from_le_bytes([resp[8 + 2 * i], resp[9 + 2 * i]]).max(50);
            let y = u16::from_le_bytes([resp[24 + 2 * i], resp[25 + 2 * i]]).max(50);
            stages.push((x, y));
        }
        snap.dpi_stages = stages;
        true
    }

    pub fn build_set_dpi_report(base_64: &[u8; 64], snap: &VgnSettingsSnapshot) -> [u8; 65] {
        let mut buf = *base_64;
        let count = snap.dpi_stages.len().clamp(1, 6);
        buf[0] = CMD_SET_DPI;
        buf[2] = snap.active_dpi_index.min((count - 1) as u8);
        buf[3] = count as u8;
        for (i, &(x, y)) in snap.dpi_stages.iter().take(6).enumerate() {
            let [xlo, xhi] = x.to_le_bytes();
            let [ylo, yhi] = y.to_le_bytes();
            buf[8 + 2 * i] = xlo;
            buf[9 + 2 * i] = xhi;
            buf[24 + 2 * i] = ylo;
            buf[25 + 2 * i] = yhi;
        }
        build_feature_report(&buf[0..7], &buf[8..64])
    }
}

// ============================================================================
// 4. Bytech (`class hg` + `vendor_bytech.js`, up=0xFF04 u=1 rid=0x08)
// ============================================================================

pub mod bytech {
    use super::*;

    pub const MAIN_BASE_GET: u8 = 0x01;
    pub const MAIN_STATUS_GET: u8 = 0x02;
    pub const MAIN_BASE_SET: u8 = 0x04;
    pub const MAIN_PERF_GET: u8 = 0x21;
    pub const MAIN_PERF_SET: u8 = 0x22;
    pub const MAIN_KEY_GET: u8 = 0x23;
    pub const MAIN_KEY_SET: u8 = 0x24;
    pub const MAIN_SLEEP_GET: u8 = 0x25;
    pub const MAIN_SLEEP_SET: u8 = 0x26;

    pub fn checksum(report_id: u8, bytes: &[u8]) -> u8 {
        let sum = bytes
            .iter()
            .fold(report_id, |acc, &b| acc.wrapping_add(b));
        0xFFu8.wrapping_sub(sum)
    }

    pub fn build_short_packet(main_cmd: u8, sub_cmd: u8, payload: &[u8]) -> [u8; 64] {
        let mut buf = [0u8; 64];
        buf[0] = BYTECH_REPORT_ID;
        buf[1] = main_cmd;
        buf[2] = sub_cmd;
        buf[3] = 0x00; // flags: deviceType=0 (Mouse), short packet, rollingCode=0
        let len = payload.len().min(57);
        buf[4] = len as u8;
        buf[5..5 + len].copy_from_slice(&payload[..len]);
        buf[5 + len] = checksum(BYTECH_REPORT_ID, &buf[1..5 + len]);
        buf
    }

    pub fn parse_short_response<'a>(body: &'a [u8], expected_main: u8, expected_sub: u8) -> Option<&'a [u8]> {
        if body.len() < 5 || body[0] != expected_main || body[1] != expected_sub {
            return None;
        }
        if (body[3] & 0x80) != 0 {
            return Some(&[]); // ACK
        }
        let plen = (body[3] & 0x7F) as usize;
        if 4 + plen > body.len() {
            return None;
        }
        Some(&body[4..4 + plen])
    }

    pub fn polling_hz_to_code(hz: u16) -> u8 {
        match hz {
            125 => 0,
            250 => 1,
            500 => 2,
            _ => 3, // 1000Hz
        }
    }

    pub fn code_to_polling_hz(code: u8) -> u16 {
        match code {
            0 => 125,
            1 => 250,
            2 => 500,
            _ => 1000,
        }
    }

    pub fn decode_device_status(payload: &[u8]) -> Option<(u8, bool)> {
        if payload.len() < 3 {
            return None;
        }
        let b = payload[2];
        let is_charging = (b & 0x80) != 0;
        let pct = (b & 0x7F).min(100);
        Some((pct, is_charging))
    }

    pub fn decode_sensor_info(payload: &[u8], is_wired: bool, snap: &mut VgnSettingsSnapshot) -> bool {
        if payload.len() < 5 {
            return false;
        }
        let rate_code = if is_wired {
            payload[1] >> 4
        } else {
            payload[1] & 0x0F
        };
        snap.polling_hz = code_to_polling_hz(rate_code);
        snap.active_dpi_index = (payload[2] >> 4).saturating_sub(1);
        snap.lod_mm_x10 = if payload[3] >= 2 { 20 } else { 10 };
        snap.angle_snap = (payload[4] & 0x01) != 0;
        snap.motion_sync = (payload[4] & 0x04) != 0;
        snap.ripple_control = (payload[4] & 0x08) != 0;
        true
    }

    pub fn decode_all_dpi(payload: &[u8], max_stages: usize, snap: &mut VgnSettingsSnapshot) -> bool {
        if payload.len() < 28 {
            return false;
        }
        let count = max_stages.clamp(1, 7);
        let mut stages = Vec::with_capacity(count);
        for i in 0..count {
            let x = u16::from_be_bytes([payload[2 * i], payload[2 * i + 1]]).max(50);
            let y = u16::from_be_bytes([payload[14 + 2 * i], payload[15 + 2 * i]]).max(50);
            stages.push((x, y));
        }
        snap.dpi_stages = stages;
        true
    }

    pub fn build_set_dpi_stage(level_1based: u8, x: u16, y: u16, rgb: [u8; 3]) -> [u8; 64] {
        let [xhi, xlo] = x.to_be_bytes();
        let [yhi, ylo] = y.to_be_bytes();
        build_short_packet(
            MAIN_PERF_SET,
            0x01,
            &[level_1based, xhi, xlo, yhi, ylo, rgb[0], rgb[1], rgb[2]],
        )
    }
}

// ============================================================================
// 5. LD / Airoha AB1623 (`class Wr`, up=0xFFA0 u=2 rid=0xA0)
// ============================================================================

pub mod ld {
    use super::*;

    pub const CMD_GET_DEVICE_INFO: u8 = 2;
    pub const CMD_SET_REPORT_RATE: u8 = 64;
    pub const CMD_GET_REPORT_RATE: u8 = 65;
    pub const CMD_SET_SLEEP: u8 = 66;
    pub const CMD_GET_SLEEP: u8 = 67;
    pub const CMD_SET_LOD: u8 = 76;
    pub const CMD_GET_LOD: u8 = 77;
    pub const CMD_SET_DEBOUNCE: u8 = 78;
    pub const CMD_GET_DEBOUNCE: u8 = 79;
    pub const CMD_SET_DEVICE_CONFIG: u8 = 101;
    pub const CMD_GET_DEVICE_CONFIG: u8 = 102;
    pub const CMD_SET_DPI: u8 = 182;
    pub const CMD_GET_DPI: u8 = 183;

    pub fn build_packet(data: &[u8]) -> [u8; 64] {
        let mut buf = [0u8; 64];
        buf[0] = LD_REPORT_ID;
        let n = data.len().min(63);
        buf[1..1 + n].copy_from_slice(&data[..n]);
        buf
    }

    pub fn polling_hz_to_code(hz: u16) -> u8 {
        match hz {
            125 => 0,
            250 => 1,
            500 => 2,
            1000 => 3,
            2000 => 4,
            4000 => 5,
            8000 => 6,
            _ => 3,
        }
    }

    pub fn code_to_polling_hz(code: u8) -> u16 {
        match code {
            0 => 125,
            1 => 250,
            2 => 500,
            3 => 1000,
            4 => 2000,
            5 => 4000,
            6 => 8000,
            _ => 1000,
        }
    }

    pub fn lod_mm_x10_to_code(mm_x10: u8, is_3955: bool) -> u8 {
        if is_3955 {
            mm_x10.clamp(7, 17) - 7
        } else {
            match mm_x10 {
                0..=8 => 0,  // 0.7mm
                9..=14 => 1, // 1.0mm
                _ => 2,      // 2.0mm
            }
        }
    }

    pub fn code_to_lod_mm_x10(code: u8, is_3955: bool) -> u8 {
        if is_3955 {
            code.min(10) + 7
        } else {
            match code {
                0 => 7,
                2 => 20,
                _ => 10,
            }
        }
    }

    pub fn decode_dpi_response(body: &[u8], dpi_step: u16, snap: &mut VgnSettingsSnapshot) -> bool {
        if body.len() < 35 || body[0] != CMD_GET_DPI {
            return false;
        }
        let step = dpi_step.max(1);
        let count = (body[2] as usize).clamp(1, 7);
        snap.active_dpi_index = body[1].saturating_sub(1).min((count - 1) as u8);
        let mut stages = Vec::with_capacity(count);
        for i in 0..count {
            let off = 7 + 4 * i;
            let x = u16::from_le_bytes([body[off], body[off + 1]]).saturating_mul(step);
            let y = u16::from_le_bytes([body[off + 2], body[off + 3]]).saturating_mul(step);
            if x > 0 || y > 0 {
                stages.push((x.max(50), y.max(50)));
            }
        }
        if !stages.is_empty() {
            snap.dpi_stages = stages;
        }
        true
    }

    pub fn build_set_dpi_packet(snap: &VgnSettingsSnapshot, dpi_step: u16) -> [u8; 64] {
        let step = dpi_step.max(1);
        let mut body = [0u8; 52];
        body[0] = CMD_SET_DPI;
        let count = snap.dpi_stages.len().clamp(1, 7);
        body[1] = snap.active_dpi_index.min((count - 1) as u8) + 1;
        for (i, &(x, y)) in snap.dpi_stages.iter().take(7).enumerate() {
            let [xlo, xhi] = (x / step).to_le_bytes();
            let [ylo, yhi] = (y / step).to_le_bytes();
            let off = 2 + 4 * i;
            body[off] = xlo;
            body[off + 1] = xhi;
            body[off + 2] = ylo;
            body[off + 3] = yhi;
        }
        build_packet(&body)
    }
}

// ============================================================================
// 6. King / Sparklink NearLink (`class Zd`, up=0xFF10 u=16 rid=0x20)
// ============================================================================

pub mod king {
    use super::*;

    pub const CMD_DEVICE_INFO: u8 = 1;
    pub const CMD_GET_MOUSE_CFG: u8 = 8;
    pub const CMD_GET_USER_DPI: u8 = 9;
    pub const CMD_SET_MOUSE_CFG: u8 = 136; // 0x88
    pub const CMD_SET_USER_DPI: u8 = 137; // 0x89

    pub fn build_frame(payload: &[u8]) -> [u8; 64] {
        let mut buf = [0u8; 64];
        buf[0] = KING_REPORT_ID;
        let plen = payload.len().min(56);
        buf[1] = 0x11;
        buf[2] = 0x00;
        buf[3] = plen as u8;
        buf[4] = 0x01;
        buf[5] = 0x00;
        buf[6] = 0x01;
        buf[7] = 0x00;
        buf[8..8 + plen].copy_from_slice(&payload[..plen]);
        buf
    }

    pub fn polling_hz_to_code(hz: u16) -> u8 {
        match hz {
            2000 => 5,
            4000 => 6,
            8000 => 7,
            _ => 4, // 1000Hz
        }
    }

    pub fn code_to_polling_hz(code: u8) -> u16 {
        match code {
            5 => 2000,
            6 => 4000,
            7 => 8000,
            _ => 1000,
        }
    }

    pub fn decode_mouse_cfg(d: &[u8], snap: &mut VgnSettingsSnapshot) -> bool {
        if d.len() < 14 || (d[0] != CMD_GET_MOUSE_CFG && d[0] != CMD_SET_MOUSE_CFG) {
            return false;
        }
        let is_wired = (d[8] & 0x02) == 0;
        snap.polling_hz = code_to_polling_hz(if is_wired { d[1] } else { d[3] });
        snap.debounce_ms = d[7];
        snap.battery_percent = Some(d[9].min(100));
        snap.sleep_secs = (d[11] as u16).saturating_mul(30);
        let flags = d[12];
        snap.ripple_control = (flags & 0x01) != 0;
        snap.angle_snap = (flags & 0x02) != 0;
        snap.motion_sync = (flags & 0x04) != 0;
        snap.hyper_mode = (flags & 0x08) != 0;
        snap.lod_mm_x10 = match d[13] {
            0 => 7,
            2 => 20,
            _ => 10,
        };
        true
    }

    pub fn encode_mouse_cfg(base_41: &[u8; 41], is_wired: bool, snap: &VgnSettingsSnapshot) -> [u8; 41] {
        let mut out = *base_41;
        out[0] = CMD_SET_MOUSE_CFG;
        let rcode = polling_hz_to_code(snap.polling_hz);
        if is_wired {
            out[1] = rcode;
        } else {
            out[3] = rcode;
        }
        out[7] = snap.debounce_ms;
        out[11] = ((snap.sleep_secs / 30).clamp(1, 20)) as u8;
        let mut flags = out[12] & !0x0F;
        if snap.ripple_control {
            flags |= 0x01;
        }
        if snap.angle_snap {
            flags |= 0x02;
        }
        if snap.motion_sync {
            flags |= 0x04;
        }
        if snap.hyper_mode {
            flags |= 0x08;
        }
        out[12] = flags;
        out[13] = match snap.lod_mm_x10 {
            0..=8 => 0,
            9..=14 => 1,
            _ => 2,
        };
        out
    }

    pub fn decode_user_dpi(d: &[u8], snap: &mut VgnSettingsSnapshot) -> bool {
        if d.len() < 10 || (d[0] != CMD_GET_USER_DPI && d[0] != CMD_SET_USER_DPI) {
            return false;
        }
        let count = (d[1] as usize).clamp(1, 7);
        snap.active_dpi_index = d[2].saturating_sub(1).min((count - 1) as u8);
        let mut stages = Vec::with_capacity(count);
        for i in 0..count {
            let off = 3 + 7 * i;
            if off + 4 > d.len() {
                break;
            }
            let x = u16::from_le_bytes([d[off], d[off + 1]]).max(50);
            let y = u16::from_le_bytes([d[off + 2], d[off + 3]]).max(50);
            stages.push((x, y));
        }
        if !stages.is_empty() {
            snap.dpi_stages = stages;
        }
        true
    }

    pub fn encode_user_dpi(base_56: &[u8; 56], snap: &VgnSettingsSnapshot) -> [u8; 56] {
        let mut out = *base_56;
        out[0] = CMD_SET_USER_DPI;
        let count = snap.dpi_stages.len().clamp(1, 7);
        out[1] = count as u8;
        out[2] = snap.active_dpi_index.min((count - 1) as u8) + 1;
        for (i, &(x, y)) in snap.dpi_stages.iter().take(7).enumerate() {
            let [xlo, xhi] = x.to_le_bytes();
            let [ylo, yhi] = y.to_le_bytes();
            let off = 3 + 7 * i;
            out[off] = xlo;
            out[off + 1] = xhi;
            out[off + 2] = ylo;
            out[off + 3] = yhi;
        }
        out
    }
}

// ============================================================================
// Live HID Client Implementation (all 6 sub-families)
// ============================================================================

impl VgnHidClient {
    pub fn connect_for_kind(
        device_kind: &str,
        preferred_mode: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        let api = HidApi::new().map_err(|e| format!("HidApi init failed: {e}"))?;
        let matching_entries: Vec<&VgnDeviceEntry> = VGN_NATIVE_DEVICES
            .iter()
            .filter(|e| e.device_kind == device_kind)
            .collect();
        if matching_entries.is_empty() {
            return Err(format!("Unsupported VGN native device kind: {device_kind}"));
        }

        let mut candidates: Vec<(&VgnDeviceEntry, &hidapi::DeviceInfo)> = Vec::new();
        for dev in api.device_list() {
            let vid = dev.vendor_id();
            let pid = dev.product_id();
            let Some(entry) = matching_entries.iter().find(|e| e.vid == vid && e.pid == pid) else {
                continue;
            };
            if !matches_subfamily_interface(entry.family, dev.usage_page(), dev.usage()) {
                continue;
            }
            if let Some(pref) = preferred_mode {
                let mode = if entry.is_wired {
                    ConnectionMode::Wired
                } else {
                    ConnectionMode::Wireless24G
                };
                if mode != pref {
                    continue;
                }
            }
            candidates.push((entry, dev));
        }

        // Prefer wired if preferred_mode is None
        candidates.sort_by_key(|(e, _)| !e.is_wired);

        for (entry, dev_info) in candidates {
            if let Ok(device) = dev_info.open_device(&api) {
                let product_name = dev_info
                    .product_string()
                    .unwrap_or(entry.device_kind)
                    .to_string();
                return Ok(Self {
                    device,
                    info: VgnDeviceInfo {
                        vid: entry.vid,
                        pid: entry.pid,
                        connection_mode: if entry.is_wired {
                            ConnectionMode::Wired
                        } else {
                            ConnectionMode::Wireless24G
                        },
                        device_kind: entry.device_kind.to_string(),
                        product_name,
                        family: entry.family,
                        is_3955: entry.is_3955,
                        is_3950: entry.is_3950,
                        dpi_step: entry.dpi_step,
                    },
                });
            }
        }

        Err(format!("VGN HID interface not found for {device_kind}"))
    }

    pub fn probe_battery_for_kind(
        device_kind: &str,
    ) -> Option<(bool, u8, ConnectionMode, Option<u16>)> {
        let client = Self::connect_for_kind(device_kind, None).ok()?;
        let mode = client.info.connection_mode;
        let (pct, is_charging) = client.read_battery().ok()?;
        Some((is_charging, pct, mode, None))
    }

    fn read_interrupt_matching(
        &self,
        expected_rid: Option<u8>,
        predicate: impl Fn(&[u8]) -> bool,
        attempts: usize,
    ) -> Option<Vec<u8>> {
        let mut buf = [0u8; 65];
        for _ in 0..attempts {
            match self.device.read_timeout(&mut buf, 120) {
                Ok(n) if n > 0 => {
                    let slice = &buf[..n];
                    let body = if let Some(rid) = expected_rid {
                        if slice[0] == rid {
                            &slice[1..]
                        } else {
                            slice
                        }
                    } else {
                        slice
                    };
                    if predicate(body) {
                        return Some(body.to_vec());
                    }
                }
                _ => {}
            }
        }
        None
    }

    // --- RY V2 Feature Report Helper ---
    fn ry_feature_xfer(&self, hdr: &[u8], extra: &[u8], read_resp: bool) -> Result<[u8; 64], String> {
        let tx = ry::build_feature_report(hdr, extra);
        self.device
            .send_feature_report(&tx)
            .map_err(|e| format!("RY send_feature_report failed: {e}"))?;
        let mut rx = [0u8; 65];
        if read_resp {
            rx[0] = 0x00;
            self.device
                .get_feature_report(&mut rx)
                .map_err(|e| format!("RY get_feature_report failed: {e}"))?;
            let mut out = [0u8; 64];
            out.copy_from_slice(&rx[1..65]);
            return Ok(out);
        }
        Ok([0u8; 64])
    }

    fn ry_dongle_fetch(&self) -> Result<([u8; 64], u8), String> {
        for _ in 0..8 {
            thread::sleep(Duration::from_millis(35));
            let st = self.ry_feature_xfer(&[ry::CMD_DONGLE_STATUS, 0, 0, 0, 0, 0, 0], &[], true)?;
            let bat = st[2];
            if st[4] == 1 {
                return Err("VGN RY mouse is asleep".to_string());
            }
            if st[0] != 0 {
                let data =
                    self.ry_feature_xfer(&[ry::CMD_DONGLE_FETCH, 0, 0, 0, 0, 0, 0], &[], true)?;
                return Ok((data, bat));
            }
        }
        Err("VGN RY dongle fetch timeout".to_string())
    }

    fn ry_dongle_wait_write(&self) -> Result<(), String> {
        for _ in 0..8 {
            let st = self.ry_feature_xfer(&[ry::CMD_DONGLE_STATUS, 0, 0, 0, 0, 0, 0], &[], true)?;
            if st[4] == 1 {
                return Err("VGN RY mouse is asleep".to_string());
            }
            if st[5] != 0 {
                return Ok(());
            }
            thread::sleep(Duration::from_millis(25));
        }
        Ok(())
    }

    pub fn read_battery(&self) -> Result<(u8, bool), String> {
        let is_wired = self.info.connection_mode == ConnectionMode::Wired;
        match self.info.family {
            VgnSubFamily::Yjx => {
                let tx = yjx::build_frame(&[yjx::CMD_GET_BATTERY, 0, 0, 0, 0, 0, 0], &[]);
                self.device.write(&tx).map_err(|e| e.to_string())?;
                let rx = self
                    .read_interrupt_matching(None, |b| b.len() >= 10 && b[1] == yjx::CMD_GET_BATTERY, 8)
                    .ok_or_else(|| "YJX battery read timeout".to_string())?;
                yjx::decode_battery(&rx).ok_or_else(|| "YJX battery decode failed".to_string())
            }
            VgnSubFamily::Kc2 => {
                let tx = kc2::build_long_cmd(kc2::CMD_GET_DEVICE_INFO);
                self.device.write(&tx).map_err(|e| e.to_string())?;
                let rx = self
                    .read_interrupt_matching(
                        Some(KC2_REPORT_ID_LONG),
                        |b| b.len() >= 20 && b[0] == kc2::CMD_GET_DEVICE_INFO,
                        8,
                    )
                    .ok_or_else(|| "KC2 battery read timeout".to_string())?;
                Ok(((rx[19] & 0x7F).min(100), is_wired))
            }
            VgnSubFamily::Ry => {
                let resp = self.ry_feature_xfer(&[ry::CMD_GET_POWER, 0, 0, 0, 0, 0, 0], &[], true)?;
                if is_wired {
                    Ok((resp[1].min(100), true))
                } else {
                    let (_, bat) = self.ry_dongle_fetch()?;
                    Ok((bat.min(100), false))
                }
            }
            VgnSubFamily::Bytech => {
                let tx = bytech::build_short_packet(bytech::MAIN_STATUS_GET, 0x00, &[]);
                self.device.write(&tx).map_err(|e| e.to_string())?;
                let rx = self
                    .read_interrupt_matching(
                        Some(BYTECH_REPORT_ID),
                        |b| bytech::parse_short_response(b, bytech::MAIN_STATUS_GET, 0x00).is_some(),
                        8,
                    )
                    .ok_or_else(|| "Bytech battery read timeout".to_string())?;
                let payload = bytech::parse_short_response(&rx, bytech::MAIN_STATUS_GET, 0x00)
                    .ok_or_else(|| "Bytech status parse failed".to_string())?;
                bytech::decode_device_status(payload)
                    .ok_or_else(|| "Bytech battery decode failed".to_string())
            }
            VgnSubFamily::Ld => {
                let tx = ld::build_packet(&[ld::CMD_GET_DEVICE_INFO, 37, 0, 0, 0, 0, 0]);
                self.device.write(&tx).map_err(|e| e.to_string())?;
                let rx = self
                    .read_interrupt_matching(
                        Some(LD_REPORT_ID),
                        |b| b.len() >= 3 && b[0] == ld::CMD_GET_DEVICE_INFO && b[1] == 37,
                        8,
                    )
                    .ok_or_else(|| "LD battery read timeout".to_string())?;
                Ok((rx[2].min(100), is_wired))
            }
            VgnSubFamily::King => {
                let mut payload = [0u8; 40];
                payload[0] = king::CMD_GET_MOUSE_CFG;
                let tx = king::build_frame(&payload);
                self.device.write(&tx).map_err(|e| e.to_string())?;
                let rx = self
                    .read_interrupt_matching(
                        Some(KING_REPORT_ID),
                        |b| b.len() >= 21 && b[7] == king::CMD_GET_MOUSE_CFG,
                        8,
                    )
                    .ok_or_else(|| "King battery read timeout".to_string())?;
                let d = &rx[7..];
                let wired = (d[8] & 0x02) == 0;
                Ok((d[9].min(100), wired))
            }
        }
    }

    pub fn read_settings(&self) -> Result<VgnSettingsSnapshot, String> {
        let is_wired = self.info.connection_mode == ConnectionMode::Wired;
        let mut snap = VgnSettingsSnapshot::default();
        match self.info.family {
            VgnSubFamily::Yjx => {
                let tx = yjx::build_frame(&[yjx::CMD_GET_PERFORMANCE, 0, 0, 0, 0, 0, 0], &[]);
                self.device.write(&tx).map_err(|e| e.to_string())?;
                let rx = self
                    .read_interrupt_matching(
                        None,
                        |b| b.len() >= 54 && b[1] == yjx::CMD_GET_PERFORMANCE,
                        8,
                    )
                    .ok_or_else(|| "YJX performance read timeout".to_string())?;
                if let Some(s) = yjx::decode_performance(&rx[8..]) {
                    snap = s;
                }
                if let Ok((pct, chg)) = self.read_battery() {
                    snap.battery_percent = Some(pct);
                    snap.is_charging = chg;
                }
                Ok(snap)
            }
            VgnSubFamily::Kc2 => {
                let tx_info = kc2::build_long_cmd(kc2::CMD_GET_DEVICE_INFO);
                self.device.write(&tx_info).map_err(|e| e.to_string())?;
                if let Some(rx) = self.read_interrupt_matching(
                    Some(KC2_REPORT_ID_LONG),
                    |b| b.len() >= 62 && b[0] == kc2::CMD_GET_DEVICE_INFO,
                    8,
                ) {
                    kc2::decode_device_info(&rx, is_wired, self.info.is_3955, &mut snap);
                }
                let tx_dpi = kc2::build_long_cmd(kc2::CMD_GET_DPI);
                self.device.write(&tx_dpi).map_err(|e| e.to_string())?;
                if let Some(rx) = self.read_interrupt_matching(
                    Some(KC2_REPORT_ID_LONG),
                    |b| b.len() >= 36 && b[0] == kc2::CMD_GET_DPI,
                    8,
                ) {
                    kc2::decode_dpi_info(&rx, &mut snap);
                }
                snap.is_charging = is_wired;
                Ok(snap)
            }
            VgnSubFamily::Ry => {
                if !is_wired {
                    let _ = self.ry_feature_xfer(&[ry::CMD_DONGLE_INIT, 5, 0, 0, 0, 0, 0], &[], true);
                }
                let cfg_raw = self.ry_feature_xfer(&[ry::CMD_GET_CONFIG, 0, 0, 0], &[], true)?;
                let cfg = if is_wired {
                    cfg_raw
                } else {
                    let (d, bat) = self.ry_dongle_fetch()?;
                    snap.battery_percent = Some(bat.min(100));
                    d
                };
                ry::decode_config(&cfg, self.info.is_3950, &mut snap);
                let dpi_raw = self.ry_feature_xfer(
                    &[ry::CMD_GET_DPI, snap.active_profile, 0, 0, 0, 0, 0],
                    &[],
                    true,
                )?;
                let dpi = if is_wired {
                    dpi_raw
                } else {
                    self.ry_dongle_fetch()?.0
                };
                ry::decode_dpi(&dpi, &mut snap);
                if is_wired {
                    if let Ok((pct, chg)) = self.read_battery() {
                        snap.battery_percent = Some(pct);
                        snap.is_charging = chg;
                    }
                }
                Ok(snap)
            }
            VgnSubFamily::Bytech => {
                let tx_s = bytech::build_short_packet(bytech::MAIN_PERF_GET, 0x00, &[]);
                self.device.write(&tx_s).map_err(|e| e.to_string())?;
                let mut max_stages = 6usize;
                if let Some(rx) = self.read_interrupt_matching(
                    Some(BYTECH_REPORT_ID),
                    |b| bytech::parse_short_response(b, bytech::MAIN_PERF_GET, 0x00).is_some(),
                    8,
                ) {
                    if let Some(p) = bytech::parse_short_response(&rx, bytech::MAIN_PERF_GET, 0x00) {
                        if p.len() >= 3 {
                            max_stages = ((p[2] & 0x0F) as usize).clamp(1, 7);
                        }
                        bytech::decode_sensor_info(p, is_wired, &mut snap);
                    }
                }
                let tx_d = bytech::build_short_packet(bytech::MAIN_PERF_GET, 0x0D, &[]);
                self.device.write(&tx_d).map_err(|e| e.to_string())?;
                if let Some(rx) = self.read_interrupt_matching(
                    Some(BYTECH_REPORT_ID),
                    |b| bytech::parse_short_response(b, bytech::MAIN_PERF_GET, 0x0D).is_some(),
                    8,
                ) {
                    if let Some(p) = bytech::parse_short_response(&rx, bytech::MAIN_PERF_GET, 0x0D) {
                        bytech::decode_all_dpi(p, max_stages, &mut snap);
                    }
                }
                if let Ok((pct, chg)) = self.read_battery() {
                    snap.battery_percent = Some(pct);
                    snap.is_charging = chg;
                }
                Ok(snap)
            }
            VgnSubFamily::Ld => {
                let tx_dpi = ld::build_packet(&[ld::CMD_GET_DPI, 0, 0, 0, 0, 0, 0]);
                self.device.write(&tx_dpi).map_err(|e| e.to_string())?;
                if let Some(rx) = self.read_interrupt_matching(
                    Some(LD_REPORT_ID),
                    |b| b.len() >= 35 && b[0] == ld::CMD_GET_DPI,
                    8,
                ) {
                    ld::decode_dpi_response(&rx, self.info.dpi_step, &mut snap);
                }
                let tx_rr = ld::build_packet(&[ld::CMD_GET_REPORT_RATE, 0, 0, 0]);
                self.device.write(&tx_rr).map_err(|e| e.to_string())?;
                if let Some(rx) = self.read_interrupt_matching(
                    Some(LD_REPORT_ID),
                    |b| b.len() >= 2 && b[0] == ld::CMD_GET_REPORT_RATE,
                    6,
                ) {
                    snap.polling_hz = ld::code_to_polling_hz(rx[1]);
                }
                let tx_db = ld::build_packet(&[ld::CMD_GET_DEBOUNCE, 0, 0, 0]);
                self.device.write(&tx_db).map_err(|e| e.to_string())?;
                if let Some(rx) = self.read_interrupt_matching(
                    Some(LD_REPORT_ID),
                    |b| b.len() >= 2 && b[0] == ld::CMD_GET_DEBOUNCE,
                    6,
                ) {
                    snap.debounce_ms = rx[1];
                }
                if let Ok((pct, chg)) = self.read_battery() {
                    snap.battery_percent = Some(pct);
                    snap.is_charging = chg;
                }
                Ok(snap)
            }
            VgnSubFamily::King => {
                let mut cfg_req = [0u8; 40];
                cfg_req[0] = king::CMD_GET_MOUSE_CFG;
                self.device
                    .write(&king::build_frame(&cfg_req))
                    .map_err(|e| e.to_string())?;
                if let Some(rx) = self.read_interrupt_matching(
                    Some(KING_REPORT_ID),
                    |b| b.len() >= 21 && b[7] == king::CMD_GET_MOUSE_CFG,
                    8,
                ) {
                    king::decode_mouse_cfg(&rx[7..], &mut snap);
                }
                let mut dpi_req = [0u8; 56];
                dpi_req[0] = king::CMD_GET_USER_DPI;
                self.device
                    .write(&king::build_frame(&dpi_req))
                    .map_err(|e| e.to_string())?;
                if let Some(rx) = self.read_interrupt_matching(
                    Some(KING_REPORT_ID),
                    |b| b.len() >= 20 && b[7] == king::CMD_GET_USER_DPI,
                    8,
                ) {
                    king::decode_user_dpi(&rx[7..], &mut snap);
                }
                snap.is_charging = is_wired;
                Ok(snap)
            }
        }
    }

    pub fn write_settings(&self, snap: &VgnSettingsSnapshot) -> Result<(), String> {
        let is_wired = self.info.connection_mode == ConnectionMode::Wired;
        match self.info.family {
            VgnSubFamily::Yjx => {
                // Read current 56-byte performance buffer first so colors/reserved bytes are preserved
                let tx_get = yjx::build_frame(&[yjx::CMD_GET_PERFORMANCE, 0, 0, 0, 0, 0, 0], &[]);
                let _ = self.device.write(&tx_get);
                let mut base = [0u8; 56];
                if let Some(rx) = self.read_interrupt_matching(
                    None,
                    |b| b.len() >= 64 && b[1] == yjx::CMD_GET_PERFORMANCE,
                    6,
                ) {
                    base.copy_from_slice(&rx[8..64]);
                }
                let updated = yjx::encode_performance(&base, snap);
                let tx_set = yjx::build_set_performance_frame(&updated);
                self.device.write(&tx_set).map_err(|e| e.to_string())?;
                Ok(())
            }
            VgnSubFamily::Kc2 => {
                let mut dpi_base = [0u8; 63];
                let _ = self.device.write(&kc2::build_long_cmd(kc2::CMD_GET_DPI));
                if let Some(rx) = self.read_interrupt_matching(
                    Some(KC2_REPORT_ID_LONG),
                    |b| b.len() >= 63 && b[0] == kc2::CMD_GET_DPI,
                    6,
                ) {
                    dpi_base.copy_from_slice(&rx[..63]);
                }
                self.device
                    .write(&kc2::build_set_dpi(&dpi_base, snap))
                    .map_err(|e| e.to_string())?;
                thread::sleep(Duration::from_millis(20));
                self.device
                    .write(&kc2::build_set_report_rate(snap.polling_hz))
                    .map_err(|e| e.to_string())?;
                thread::sleep(Duration::from_millis(20));
                self.device
                    .write(&kc2::build_set_performance(snap, self.info.is_3955))
                    .map_err(|e| e.to_string())?;
                thread::sleep(Duration::from_millis(20));
                self.device
                    .write(&kc2::build_set_debounce(snap.debounce_ms))
                    .map_err(|e| e.to_string())?;
                thread::sleep(Duration::from_millis(20));
                let sleep_min = ((snap.sleep_secs / 60).clamp(1, 10)) as u8;
                self.device
                    .write(&kc2::build_set_sleep_minutes(sleep_min))
                    .map_err(|e| e.to_string())?;
                Ok(())
            }
            VgnSubFamily::Ry => {
                if !is_wired {
                    self.ry_dongle_wait_write()?;
                }
                let dpi_raw = self.ry_feature_xfer(
                    &[ry::CMD_GET_DPI, snap.active_profile, 0, 0, 0, 0, 0],
                    &[],
                    true,
                )?;
                let dpi_base = if is_wired {
                    dpi_raw
                } else {
                    self.ry_dongle_fetch().map(|(d, _)| d).unwrap_or(dpi_raw)
                };
                if !is_wired {
                    let _ = self.ry_dongle_wait_write();
                }
                let dpi_tx = ry::build_set_dpi_report(&dpi_base, snap);
                self.device
                    .send_feature_report(&dpi_tx)
                    .map_err(|e| e.to_string())?;
                let cmds: &[[u8; 7]] = &[
                    [ry::CMD_SET_REPORT_RATE, ry::polling_hz_to_code(snap.polling_hz), 0, 0, 0, 0, 0],
                    [ry::CMD_SET_LOD, ry::lod_mm_x10_to_code(snap.lod_mm_x10, self.info.is_3950), 0, 0, 0, 0, 0],
                    [ry::CMD_SET_ANGLE, u8::from(snap.angle_snap), 0, 0, 0, 0, 0],
                    [ry::CMD_SET_RIPPLE, u8::from(snap.ripple_control), 0, 0, 0, 0, 0],
                    [ry::CMD_SET_MOTION_SYNC, u8::from(snap.motion_sync), 0, 0, 0, 0, 0],
                    [ry::CMD_SET_FPS, u8::from(snap.hyper_mode), 0, 0, 0, 0, 0],
                    [ry::CMD_SET_DEBOUNCE, snap.debounce_ms, 0, 0, 0, 0, 0],
                    [ry::CMD_SET_ANGLE_VALUE, snap.angle_tune_deg as u8, 0, 0, 0, 0, 0],
                ];
                for hdr in cmds {
                    if !is_wired {
                        let _ = self.ry_dongle_wait_write();
                    }
                    let _ = self.ry_feature_xfer(hdr, &[], false);
                    thread::sleep(Duration::from_millis(15));
                }
                let [slo, shi] = snap.sleep_secs.to_le_bytes();
                let _ = self.ry_feature_xfer(&[ry::CMD_SET_SLEEP, slo, shi, 0, 0, 0, 0], &[], false);
                let _ = self.ry_feature_xfer(&[ry::CMD_SET_BLU_SLEEP, slo, shi, 0, 0, 0, 0], &[], false);
                Ok(())
            }
            VgnSubFamily::Bytech => {
                let default_colors: [[u8; 3]; 6] = [
                    [0xFF, 0x00, 0x00],
                    [0x00, 0x00, 0xFF],
                    [0x00, 0xFF, 0x00],
                    [0xFF, 0xFF, 0x00],
                    [0x00, 0xFF, 0xFF],
                    [0xFF, 0x00, 0xFF],
                ];
                for (i, &(x, y)) in snap.dpi_stages.iter().take(6).enumerate() {
                    let tx = bytech::build_set_dpi_stage((i + 1) as u8, x, y, default_colors[i]);
                    let _ = self.device.write(&tx);
                    thread::sleep(Duration::from_millis(15));
                }
                let active = (snap.active_dpi_index as usize)
                    .min(snap.dpi_stages.len().saturating_sub(1)) as u8
                    + 1;
                let _ = self.device.write(&bytech::build_short_packet(
                    bytech::MAIN_PERF_SET,
                    0x0E,
                    &[active],
                ));
                let rcode = bytech::polling_hz_to_code(snap.polling_hz);
                let _ = self.device.write(&bytech::build_short_packet(
                    bytech::MAIN_PERF_SET,
                    0x02,
                    &[(rcode << 4) | (rcode & 0x0F)],
                ));
                let lod = if snap.lod_mm_x10 >= 15 { 2 } else { 1 };
                let _ = self.device.write(&bytech::build_short_packet(
                    bytech::MAIN_PERF_SET,
                    0x04,
                    &[lod],
                ));
                let _ = self.device.write(&bytech::build_short_packet(
                    bytech::MAIN_PERF_SET,
                    0x0A,
                    &[u8::from(snap.ripple_control)],
                ));
                let _ = self.device.write(&bytech::build_short_packet(
                    bytech::MAIN_PERF_SET,
                    0x0B,
                    &[u8::from(snap.angle_snap)],
                ));
                let _ = self.device.write(&bytech::build_short_packet(
                    bytech::MAIN_PERF_SET,
                    0x0C,
                    &[u8::from(snap.motion_sync)],
                ));
                let _ = self.device.write(&bytech::build_short_packet(
                    bytech::MAIN_PERF_SET,
                    0x18,
                    &[snap.angle_tune_deg as u8],
                ));
                let db_us = (snap.debounce_ms as u16).saturating_mul(1000).to_be_bytes();
                let _ = self.device.write(&bytech::build_short_packet(
                    bytech::MAIN_KEY_SET,
                    0x01,
                    &db_us,
                ));
                let sl_be = snap.sleep_secs.to_be_bytes();
                let _ = self.device.write(&bytech::build_short_packet(
                    bytech::MAIN_SLEEP_SET,
                    0x03,
                    &sl_be,
                ));
                Ok(())
            }
            VgnSubFamily::Ld => {
                self.device
                    .write(&ld::build_set_dpi_packet(snap, self.info.dpi_step))
                    .map_err(|e| e.to_string())?;
                thread::sleep(Duration::from_millis(20));
                let [slo, shi] = snap.sleep_secs.to_le_bytes();
                let [alo, ahi] = (snap.angle_tune_deg as i16).to_le_bytes();
                let packets: &[&[u8]] = &[
                    &[ld::CMD_SET_REPORT_RATE, ld::polling_hz_to_code(snap.polling_hz)],
                    &[ld::CMD_SET_DEBOUNCE, snap.debounce_ms],
                    &[ld::CMD_SET_LOD, ld::lod_mm_x10_to_code(snap.lod_mm_x10, self.info.is_3955)],
                    &[ld::CMD_SET_SLEEP, slo, shi],
                    &[ld::CMD_SET_DEVICE_CONFIG, 1, u8::from(snap.motion_sync)],
                    &[ld::CMD_SET_DEVICE_CONFIG, 2, u8::from(snap.ripple_control)],
                    &[ld::CMD_SET_DEVICE_CONFIG, 3, u8::from(snap.angle_snap)],
                    &[ld::CMD_SET_DEVICE_CONFIG, 4, u8::from(snap.hyper_mode)],
                    &[ld::CMD_SET_DEVICE_CONFIG, 7, 1, 1, alo, ahi],
                ];
                for p in packets {
                    let _ = self.device.write(&ld::build_packet(p));
                    thread::sleep(Duration::from_millis(15));
                }
                Ok(())
            }
            VgnSubFamily::King => {
                let mut cfg_base = [0u8; 41];
                let mut cfg_req = [0u8; 40];
                cfg_req[0] = king::CMD_GET_MOUSE_CFG;
                let _ = self.device.write(&king::build_frame(&cfg_req));
                if let Some(rx) = self.read_interrupt_matching(
                    Some(KING_REPORT_ID),
                    |b| b.len() >= 48 && b[7] == king::CMD_GET_MOUSE_CFG,
                    6,
                ) {
                    cfg_base.copy_from_slice(&rx[7..48]);
                }
                let cfg_out = king::encode_mouse_cfg(&cfg_base, is_wired, snap);
                self.device
                    .write(&king::build_frame(&cfg_out))
                    .map_err(|e| e.to_string())?;
                thread::sleep(Duration::from_millis(20));

                let mut dpi_base = [0u8; 56];
                let mut dpi_req = [0u8; 56];
                dpi_req[0] = king::CMD_GET_USER_DPI;
                let _ = self.device.write(&king::build_frame(&dpi_req));
                if let Some(rx) = self.read_interrupt_matching(
                    Some(KING_REPORT_ID),
                    |b| b.len() >= 63 && b[7] == king::CMD_GET_USER_DPI,
                    6,
                ) {
                    dpi_base.copy_from_slice(&rx[7..63]);
                }
                let dpi_out = king::encode_user_dpi(&dpi_base, snap);
                self.device
                    .write(&king::build_frame(&dpi_out))
                    .map_err(|e| e.to_string())?;
                Ok(())
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn vgn_native_table_covers_all_22_models_without_vid_pid_duplicates() {
        let mut unique_kinds = HashSet::new();
        let mut unique_pairs = HashSet::new();
        for e in VGN_NATIVE_DEVICES {
            unique_kinds.insert(e.device_kind);
            assert!(
                unique_pairs.insert((e.vid, e.pid)),
                "Duplicate (VID, PID) in VGN_NATIVE_DEVICES: {:04X}:{:04X}",
                e.vid,
                e.pid
            );
        }
        assert_eq!(unique_kinds.len(), 22);
        // Alt VIDs resolve to exact expected models
        assert_eq!(
            lookup_vgn_entry_by_vid_pid(VGN_YJX_ALT_VID, 0x4042).map(|e| (e.device_kind, e.family)),
            Some(("vgn-dragonfly-3-se", VgnSubFamily::Yjx))
        );
        assert_eq!(
            lookup_vgn_entry_by_vid_pid(VGN_KING_ALT_VID, 0x10AC).map(|e| (e.device_kind, e.family)),
            Some(("vgn-dragonfly-king", VgnSubFamily::King))
        );
        assert_eq!(
            lookup_vgn_entry_by_vid_pid(VGN_KING_ALT_VID, 0x10AD).map(|e| (e.device_kind, e.family)),
            Some(("vgn-dragonfly-king", VgnSubFamily::King))
        );
    }

    #[test]
    fn vgn_interface_filters_isolate_all_6_subfamilies() {
        assert!(matches_subfamily_interface(VgnSubFamily::Yjx, 0xFF01, 16));
        assert!(!matches_subfamily_interface(VgnSubFamily::Yjx, 0xFF02, 2));
        assert!(matches_subfamily_interface(VgnSubFamily::Kc2, 0xFFC1, 1));
        assert!(matches_subfamily_interface(VgnSubFamily::Kc2, 0x008C, 1));
        assert!(!matches_subfamily_interface(VgnSubFamily::Kc2, 0xFF04, 1));
        assert!(matches_subfamily_interface(VgnSubFamily::Ry, 0xFFFF, 2));
        assert!(matches_subfamily_interface(VgnSubFamily::Bytech, 0xFF04, 1));
        assert!(matches_subfamily_interface(VgnSubFamily::Ld, 0xFFA0, 2));
        assert!(matches_subfamily_interface(VgnSubFamily::King, 0xFF10, 16));
    }

    #[test]
    fn yjx_performance_and_battery_codec_roundtrip() {
        let snap = VgnSettingsSnapshot {
            dpi_stages: vec![(400, 400), (800, 800), (1600, 1600), (3200, 3200)],
            active_dpi_index: 2,
            polling_hz: 1000,
            lod_mm_x10: 20,
            debounce_ms: 4,
            sleep_secs: 300,
            motion_sync: true,
            angle_snap: true,
            ripple_control: false,
            hyper_mode: true,
            ..Default::default()
        };
        let encoded = yjx::encode_performance(&[0u8; 56], &snap);
        let frame = yjx::build_set_performance_frame(&encoded);
        assert_eq!(frame[0], 0x00);
        assert_eq!(frame[1], 0x55);
        assert_eq!(frame[2], yjx::CMD_SET_PERFORMANCE);
        let decoded = yjx::decode_performance(&encoded).expect("decode yjx perf");
        assert_eq!(decoded.dpi_stages, snap.dpi_stages);
        assert_eq!(decoded.active_dpi_index, 2);
        assert_eq!(decoded.polling_hz, 1000);
        assert_eq!(decoded.lod_mm_x10, 20);
        assert_eq!(decoded.debounce_ms, 4);
        assert_eq!(decoded.sleep_secs, 300);
        assert!(decoded.motion_sync);
        assert!(decoded.angle_snap);
        assert!(!decoded.ripple_control);
        assert!(decoded.hyper_mode);

        let mut bat_rx = [0u8; 16];
        bat_rx[1] = yjx::CMD_GET_BATTERY;
        bat_rx[8] = 87;
        bat_rx[9] = 1;
        assert_eq!(yjx::decode_battery(&bat_rx), Some((87, true)));
    }

    #[test]
    fn kc2_device_info_and_dpi_codec_roundtrip() {
        let snap = VgnSettingsSnapshot {
            dpi_stages: vec![(800, 800), (1600, 1800), (3200, 3200)],
            active_dpi_index: 1,
            polling_hz: 8000,
            lod_mm_x10: 12,
            debounce_ms: 2,
            sleep_secs: 300,
            motion_sync: true,
            angle_snap: false,
            ripple_control: true,
            angle_tune_deg: -5,
            hyper_mode: true,
            fps_20k: true,
            ..Default::default()
        };
        let dpi_tx = kc2::build_set_dpi(&[0u8; 63], &snap);
        assert_eq!(dpi_tx[0], KC2_REPORT_ID_LONG);
        assert_eq!(dpi_tx[1], kc2::CMD_SET_DPI);
        let mut fake_rx = [0u8; 63];
        fake_rx.copy_from_slice(&dpi_tx[1..64]);
        fake_rx[0] = kc2::CMD_GET_DPI;
        let mut decoded = VgnSettingsSnapshot::default();
        assert!(kc2::decode_dpi_info(&fake_rx, &mut decoded));
        assert_eq!(decoded.dpi_stages, snap.dpi_stages);
        assert_eq!(decoded.active_dpi_index, 1);

        let perf_tx = kc2::build_set_performance(&snap, true);
        assert_eq!(perf_tx[0], KC2_REPORT_ID_SHORT);
        assert_eq!(perf_tx[1], kc2::CMD_SET_PERFORMANCE);
        assert_eq!(perf_tx[11] as i8, -5);
        assert_eq!(perf_tx[12], 6); // 1.2mm -> 12 - 6 = 6

        assert_eq!(kc2::debounce_for_get(kc2::debounce_for_set(2)), 2);
        assert_eq!(kc2::debounce_for_get(kc2::debounce_for_set(8)), 8);
        assert_eq!(kc2::code_to_polling_hz(kc2::polling_hz_to_code(8000)), 8000);
        assert_eq!(kc2::code_to_polling_hz(kc2::polling_hz_to_code(250)), 250);
    }

    #[test]
    fn ry_feature_report_checksum_and_codec_roundtrip() {
        let tx = ry::build_feature_report(&[ry::CMD_GET_CONFIG, 0, 0, 0], &[]);
        assert_eq!(tx[0], 0x00);
        assert_eq!(tx[1], ry::CMD_GET_CONFIG);
        assert_eq!(tx[5], 0xFFu8.wrapping_sub(ry::CMD_GET_CONFIG));

        let snap = VgnSettingsSnapshot {
            dpi_stages: vec![(800, 800), (1600, 2000)],
            active_dpi_index: 1,
            polling_hz: 4000,
            lod_mm_x10: 7,
            debounce_ms: 4,
            sleep_secs: 120,
            motion_sync: true,
            angle_snap: false,
            ripple_control: true,
            ..Default::default()
        };
        let dpi_tx = ry::build_set_dpi_report(&[0u8; 64], &snap);
        let mut decoded = VgnSettingsSnapshot::default();
        assert!(ry::decode_dpi(&dpi_tx[1..65], &mut decoded));
        assert_eq!(decoded.dpi_stages, snap.dpi_stages);
        assert_eq!(decoded.active_dpi_index, 1);
        assert_eq!(ry::code_to_polling_hz(ry::polling_hz_to_code(8000)), 8000);
        assert_eq!(ry::code_to_lod_mm_x10(ry::lod_mm_x10_to_code(7, true), true), 7);
    }

    #[test]
    fn bytech_checksum_matches_vendor_sdk_and_decodes_status_and_dpi() {
        // Verified directly from vendor_bytech.js: init [0xFD, 0x00] with rid=8 -> crc=0xFA
        assert_eq!(bytech::checksum(BYTECH_REPORT_ID, &[0xFD, 0x00]), 0xFA);

        let pkt = bytech::build_set_dpi_stage(2, 1600, 1600, [0xAA, 0xBB, 0xCC]);
        assert_eq!(pkt[0], BYTECH_REPORT_ID);
        assert_eq!(pkt[1], bytech::MAIN_PERF_SET);
        assert_eq!(pkt[2], 0x01);
        assert_eq!(pkt[4], 8);
        assert_eq!(&pkt[5..13], &[0x02, 0x06, 0x40, 0x06, 0x40, 0xAA, 0xBB, 0xCC]);
        assert_eq!(pkt[13], bytech::checksum(BYTECH_REPORT_ID, &pkt[1..13]));

        // Status: byte 2 = 0x80 | 76 -> charging=true, battery=76%
        assert_eq!(bytech::decode_device_status(&[0, 1, 0x80 | 76, 0]), Some((76, true)));
        assert_eq!(bytech::decode_device_status(&[0, 1, 55, 0]), Some((55, false)));
    }

    #[test]
    fn ld_dpi_polling_and_lod_codec_roundtrip() {
        let snap = VgnSettingsSnapshot {
            dpi_stages: vec![(800, 800), (1600, 1800), (3200, 3200)],
            active_dpi_index: 2,
            polling_hz: 8000,
            lod_mm_x10: 13,
            ..Default::default()
        };
        let tx = ld::build_set_dpi_packet(&snap, 50);
        assert_eq!(tx[0], LD_REPORT_ID);
        assert_eq!(tx[1], ld::CMD_SET_DPI);
        assert_eq!(tx[2], 3); // 1-based active index
        // Build matching GetDpiCmd response body (stages start at offset 7)
        let mut rx = [0u8; 63];
        rx[0] = ld::CMD_GET_DPI;
        rx[1] = 3;
        rx[2] = 3;
        rx[7..7 + 12].copy_from_slice(&tx[3..3 + 12]);
        let mut decoded = VgnSettingsSnapshot::default();
        assert!(ld::decode_dpi_response(&rx, 50, &mut decoded));
        assert_eq!(decoded.dpi_stages, snap.dpi_stages);
        assert_eq!(decoded.active_dpi_index, 2);
        assert_eq!(ld::code_to_polling_hz(ld::polling_hz_to_code(8000)), 8000);
        assert_eq!(ld::code_to_lod_mm_x10(ld::lod_mm_x10_to_code(13, true), true), 13);
    }

    #[test]
    fn king_framing_and_cfg_dpi_roundtrip() {
        let snap = VgnSettingsSnapshot {
            dpi_stages: vec![(800, 800), (1600, 1600), (6400, 6400)],
            active_dpi_index: 1,
            polling_hz: 8000,
            lod_mm_x10: 7,
            debounce_ms: 4,
            sleep_secs: 300,
            motion_sync: true,
            angle_snap: false,
            ripple_control: true,
            hyper_mode: true,
            ..Default::default()
        };
        let mut cfg_base = [0u8; 41];
        cfg_base[8] = 0x02; // wireless
        cfg_base[9] = 92; // battery
        let cfg = king::encode_mouse_cfg(&cfg_base, false, &snap);
        let frame = king::build_frame(&cfg);
        assert_eq!(frame[0], KING_REPORT_ID);
        assert_eq!(&frame[1..8], &[0x11, 0x00, 41, 0x01, 0x00, 0x01, 0x00]);
        let mut decoded = VgnSettingsSnapshot::default();
        assert!(king::decode_mouse_cfg(&cfg, &mut decoded));
        assert_eq!(decoded.polling_hz, 8000);
        assert_eq!(decoded.lod_mm_x10, 7);
        assert_eq!(decoded.debounce_ms, 4);
        assert_eq!(decoded.sleep_secs, 300);
        assert_eq!(decoded.battery_percent, Some(92));
        assert!(decoded.motion_sync);
        assert!(!decoded.angle_snap);
        assert!(decoded.ripple_control);
        assert!(decoded.hyper_mode);

        let dpi = king::encode_user_dpi(&[0u8; 56], &snap);
        assert!(king::decode_user_dpi(&dpi, &mut decoded));
        assert_eq!(decoded.dpi_stages, snap.dpi_stages);
        assert_eq!(decoded.active_dpi_index, 1);
    }
}
