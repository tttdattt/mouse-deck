//! Native USB HID protocol driver for Pwnage gaming mice (3 Pwnage-native sub-families, 12 models).
//!
//! Primary-source wire specifications verified directly from:
//! - Live official Pwnage Web Hub (`hub-3.5.4.min.js` + `rust_app_bg.wasm` `stormbreaker_1_*`)
//! - Extracted official Windows drivers (`PwnageStormBreaker2v132.exe` + 9 legacy InnoSetup installers)
//!
//! 1. **Pwnage Hub (`PwnageSubFamily::Hub`)** — 5 models (VID `0x3662`, 64B Feature Report `0x00`):
//!    - `pwnage-stormbreaker-v2` (`0x2001`/`0x2002`)
//!    - `pwnage-stormbreaker-max-cf` (`0x2003`/`0x2004`)
//!    - `pwnage-trinity-cf` (`0x2005`/`0x2006`)
//!    - `pwnage-stormbreaker-v3` (`0x2007`/`0x2008`)
//!    - `pwnage-vanta` (`0x200B`/`0x200A`, Vanta battery response layout `r[2]=pct, r[3]=charging`)
//!
//! 2. **StormBreaker V1 (`PwnageSubFamily::SbV1`)** — 1 model (VID `0x3662`, `UP=0xFF1C U=0x0092`, 17B Output/Input Report):
//!    - `pwnage-stormbreaker` (`0x0001`/`0x0003` wired, `0x0002`/`0x0004` wireless 2K/4K, ACROX nRF52840+52820)
//!
//! 3. **SinoWealth (`PwnageSubFamily::Sinowealth`)** — 6 models (`UP=0xFF00`, Feature Reports `0x05`/`0x04`/`0x06`):
//!    - `pwnage-ultra-custom-wireless-ergo` (`0x25A7:0xFA3F`/`0xFA40`, PAW3335)
//!    - `pwnage-ultra-custom-wireless-symm` (`0x25A7:0xFA3F`/`0xFA40`, PAW3335)
//!    - `pwnage-ultra-custom-wired-ergo` (`0x2EA8:0x2203`, PMW3389, wired-only)
//!    - `pwnage-ultra-custom-wired-symm` (`0x2EA8:0x2203`, PMW3389, wired-only)
//!    - `pwnage-ultra-custom-wired-symm-2` (`0x2EA8:0x2203`, PMW3389, wired-only)
//!    - `pwnage-altier` (`0x258A:0x1007`, PMW3360, `FwProtocol=7`, wired-only)
//!
//! Note: The 5 CompX-based Pwnage models (`pwnage-ultra-custom-pro-symm-3` on `0x3662:0x2011/0x2012`
//! and 4x Ultra Custom Wireless PAW3370 on `0x25A7:0xFA7B/0xFA7C` CID=7 MID 1..4) use `compx_protocol.rs`.
//! Pwnage Zenblade 65 / V2 keyboards (`0x3662:0x1001/0x1002`) and bootloaders (`0xB001..0xB00B`) are explicitly excluded.

use crate::hid_protocol::ConnectionMode;
use hidapi::{HidApi, HidDevice};
use std::thread;
use std::time::Duration;

pub const PWNAGE_VID: u16 = 0x3662;
pub const PWNAGE_SINOWEALTH_WIRELESS_VID: u16 = 0x25A7;
pub const PWNAGE_SINOWEALTH_WIRED_VID: u16 = 0x2EA8;
pub const PWNAGE_ALTIER_VID: u16 = 0x258A;

// Usage Pages & Usages
pub const SB_V1_USAGE_PAGE: u16 = 0xFF1C;
pub const SB_V1_USAGE: u16 = 0x0092;
pub const SINOWEALTH_USAGE_PAGE: u16 = 0xFF00;

/// Zenblade 65 / Zenblade 65 V2 keyboards on VID 0x3662 — MUST NEVER be matched as mice.
pub const PWNAGE_EXCLUDED_KEYBOARD_PIDS: &[u16] = &[0x1001, 0x1002];

/// Firmware bootloader PIDs on VID 0x3662 — excluded from normal HID enumeration.
pub const PWNAGE_EXCLUDED_BOOTLOADER_PIDS: &[u16] = &[
    0xB001, 0xB002, 0xB003, 0xB004, 0xB005, 0xB006, 0xB007, 0xB008, 0xB00A, 0xB00B,
];

/// Returns true if `(vid, pid)` is a known excluded Pwnage keyboard or bootloader device.
pub fn is_excluded_pwnage_pid(vid: u16, pid: u16) -> bool {
    vid == PWNAGE_VID
        && (PWNAGE_EXCLUDED_KEYBOARD_PIDS.contains(&pid)
            || PWNAGE_EXCLUDED_BOOTLOADER_PIDS.contains(&pid))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PwnageSubFamily {
    Hub,
    SbV1,
    Sinowealth,
}

#[derive(Debug, Clone, Copy)]
pub struct PwnageDeviceEntry {
    pub device_kind: &'static str,
    pub vid: u16,
    pub pid: u16,
    pub is_wired: bool,
    pub is_wired_only: bool,
    pub family: PwnageSubFamily,
    pub is_vanta: bool,
    pub max_dpi: u16,
    pub max_polling_hz: u16,
}

/// Complete static table of all 12 Pwnage-native models (explicit mouse PIDs only; keyboards excluded).
pub const PWNAGE_NATIVE_DEVICES: &[PwnageDeviceEntry] = &[
    // --- Pwnage Hub (5 models, 64B Feature Report 0x00) ---
    PwnageDeviceEntry {
        device_kind: "pwnage-stormbreaker-v2",
        vid: PWNAGE_VID,
        pid: 0x2001,
        is_wired: true,
        is_wired_only: false,
        family: PwnageSubFamily::Hub,
        is_vanta: false,
        max_dpi: 26000,
        max_polling_hz: 8000,
    },
    PwnageDeviceEntry {
        device_kind: "pwnage-stormbreaker-v2",
        vid: PWNAGE_VID,
        pid: 0x2002,
        is_wired: false,
        is_wired_only: false,
        family: PwnageSubFamily::Hub,
        is_vanta: false,
        max_dpi: 26000,
        max_polling_hz: 8000,
    },
    PwnageDeviceEntry {
        device_kind: "pwnage-stormbreaker-max-cf",
        vid: PWNAGE_VID,
        pid: 0x2003,
        is_wired: true,
        is_wired_only: false,
        family: PwnageSubFamily::Hub,
        is_vanta: false,
        max_dpi: 36000,
        max_polling_hz: 8000,
    },
    PwnageDeviceEntry {
        device_kind: "pwnage-stormbreaker-max-cf",
        vid: PWNAGE_VID,
        pid: 0x2004,
        is_wired: false,
        is_wired_only: false,
        family: PwnageSubFamily::Hub,
        is_vanta: false,
        max_dpi: 36000,
        max_polling_hz: 8000,
    },
    PwnageDeviceEntry {
        device_kind: "pwnage-trinity-cf",
        vid: PWNAGE_VID,
        pid: 0x2005,
        is_wired: true,
        is_wired_only: false,
        family: PwnageSubFamily::Hub,
        is_vanta: false,
        max_dpi: 36000,
        max_polling_hz: 8000,
    },
    PwnageDeviceEntry {
        device_kind: "pwnage-trinity-cf",
        vid: PWNAGE_VID,
        pid: 0x2006,
        is_wired: false,
        is_wired_only: false,
        family: PwnageSubFamily::Hub,
        is_vanta: false,
        max_dpi: 36000,
        max_polling_hz: 8000,
    },
    PwnageDeviceEntry {
        device_kind: "pwnage-stormbreaker-v3",
        vid: PWNAGE_VID,
        pid: 0x2007,
        is_wired: true,
        is_wired_only: false,
        family: PwnageSubFamily::Hub,
        is_vanta: false,
        max_dpi: 36000,
        max_polling_hz: 8000,
    },
    PwnageDeviceEntry {
        device_kind: "pwnage-stormbreaker-v3",
        vid: PWNAGE_VID,
        pid: 0x2008,
        is_wired: false,
        is_wired_only: false,
        family: PwnageSubFamily::Hub,
        is_vanta: false,
        max_dpi: 36000,
        max_polling_hz: 8000,
    },
    PwnageDeviceEntry {
        device_kind: "pwnage-vanta",
        vid: PWNAGE_VID,
        pid: 0x200B,
        is_wired: true,
        is_wired_only: false,
        family: PwnageSubFamily::Hub,
        is_vanta: true,
        max_dpi: 36000,
        max_polling_hz: 8000,
    },
    PwnageDeviceEntry {
        device_kind: "pwnage-vanta",
        vid: PWNAGE_VID,
        pid: 0x200A,
        is_wired: false,
        is_wired_only: false,
        family: PwnageSubFamily::Hub,
        is_vanta: true,
        max_dpi: 36000,
        max_polling_hz: 8000,
    },
    // --- StormBreaker V1 (1 model, UP=0xFF1C U=0x0092, 17B Output/Input Report) ---
    PwnageDeviceEntry {
        device_kind: "pwnage-stormbreaker",
        vid: PWNAGE_VID,
        pid: 0x0001,
        is_wired: true,
        is_wired_only: false,
        family: PwnageSubFamily::SbV1,
        is_vanta: false,
        max_dpi: 26000,
        max_polling_hz: 1000,
    },
    PwnageDeviceEntry {
        device_kind: "pwnage-stormbreaker",
        vid: PWNAGE_VID,
        pid: 0x0003,
        is_wired: true,
        is_wired_only: false,
        family: PwnageSubFamily::SbV1,
        is_vanta: false,
        max_dpi: 26000,
        max_polling_hz: 1000,
    },
    PwnageDeviceEntry {
        device_kind: "pwnage-stormbreaker",
        vid: PWNAGE_VID,
        pid: 0x0002,
        is_wired: false,
        is_wired_only: false,
        family: PwnageSubFamily::SbV1,
        is_vanta: false,
        max_dpi: 26000,
        max_polling_hz: 4000,
    },
    PwnageDeviceEntry {
        device_kind: "pwnage-stormbreaker",
        vid: PWNAGE_VID,
        pid: 0x0004,
        is_wired: false,
        is_wired_only: false,
        family: PwnageSubFamily::SbV1,
        is_vanta: false,
        max_dpi: 26000,
        max_polling_hz: 4000,
    },
    // --- SinoWealth (6 models, UP=0xFF00, Feature Reports 0x05/0x04/0x06) ---
    PwnageDeviceEntry {
        device_kind: "pwnage-ultra-custom-wireless-ergo",
        vid: PWNAGE_SINOWEALTH_WIRELESS_VID,
        pid: 0xFA3F,
        is_wired: true,
        is_wired_only: false,
        family: PwnageSubFamily::Sinowealth,
        is_vanta: false,
        max_dpi: 16000,
        max_polling_hz: 1000,
    },
    PwnageDeviceEntry {
        device_kind: "pwnage-ultra-custom-wireless-ergo",
        vid: PWNAGE_SINOWEALTH_WIRELESS_VID,
        pid: 0xFA40,
        is_wired: false,
        is_wired_only: false,
        family: PwnageSubFamily::Sinowealth,
        is_vanta: false,
        max_dpi: 16000,
        max_polling_hz: 1000,
    },
    PwnageDeviceEntry {
        device_kind: "pwnage-ultra-custom-wireless-symm",
        vid: PWNAGE_SINOWEALTH_WIRELESS_VID,
        pid: 0xFA3F,
        is_wired: true,
        is_wired_only: false,
        family: PwnageSubFamily::Sinowealth,
        is_vanta: false,
        max_dpi: 16000,
        max_polling_hz: 1000,
    },
    PwnageDeviceEntry {
        device_kind: "pwnage-ultra-custom-wireless-symm",
        vid: PWNAGE_SINOWEALTH_WIRELESS_VID,
        pid: 0xFA40,
        is_wired: false,
        is_wired_only: false,
        family: PwnageSubFamily::Sinowealth,
        is_vanta: false,
        max_dpi: 16000,
        max_polling_hz: 1000,
    },
    PwnageDeviceEntry {
        device_kind: "pwnage-ultra-custom-wired-ergo",
        vid: PWNAGE_SINOWEALTH_WIRED_VID,
        pid: 0x2203,
        is_wired: true,
        is_wired_only: true,
        family: PwnageSubFamily::Sinowealth,
        is_vanta: false,
        max_dpi: 16000,
        max_polling_hz: 1000,
    },
    PwnageDeviceEntry {
        device_kind: "pwnage-ultra-custom-wired-symm",
        vid: PWNAGE_SINOWEALTH_WIRED_VID,
        pid: 0x2203,
        is_wired: true,
        is_wired_only: true,
        family: PwnageSubFamily::Sinowealth,
        is_vanta: false,
        max_dpi: 16000,
        max_polling_hz: 1000,
    },
    PwnageDeviceEntry {
        device_kind: "pwnage-ultra-custom-wired-symm-2",
        vid: PWNAGE_SINOWEALTH_WIRED_VID,
        pid: 0x2203,
        is_wired: true,
        is_wired_only: true,
        family: PwnageSubFamily::Sinowealth,
        is_vanta: false,
        max_dpi: 16000,
        max_polling_hz: 1000,
    },
    PwnageDeviceEntry {
        device_kind: "pwnage-altier",
        vid: PWNAGE_ALTIER_VID,
        pid: 0x1007,
        is_wired: true,
        is_wired_only: true,
        family: PwnageSubFamily::Sinowealth,
        is_vanta: false,
        max_dpi: 12000,
        max_polling_hz: 1000,
    },
];

#[derive(Debug, Clone)]
pub struct PwnageDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
    pub family: PwnageSubFamily,
    pub is_vanta: bool,
    pub is_wired_only: bool,
    pub max_dpi: u16,
    pub max_polling_hz: u16,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PwnageSettingsSnapshot {
    pub dpi_stages: Vec<(u16, u16)>,
    pub active_dpi_index: u8,
    pub polling_hz: u16,
    pub lod_mm_x10: u8,
    pub debounce_ms: u8,
    pub debounce_break_ms: u8,
    pub sleep_secs: u16,
    pub light_sleep_secs: u16,
    pub motion_sync: bool,
    pub angle_snap: bool,
    pub ripple_control: bool,
    pub angle_tune_deg: i8,
    pub hyper_mode: bool,
    pub slam_click: bool,
    pub active_profile: u8,
    pub battery_percent: Option<u8>,
    pub is_charging: bool,
    pub firmware_version: Option<String>,
}

impl Default for PwnageSettingsSnapshot {
    fn default() -> Self {
        Self {
            dpi_stages: vec![(400, 400), (800, 800), (1600, 1600), (3200, 3200)],
            active_dpi_index: 1,
            polling_hz: 1000,
            lod_mm_x10: 10,
            debounce_ms: 4,
            debounce_break_ms: 4,
            sleep_secs: 300,
            light_sleep_secs: 60,
            motion_sync: false,
            angle_snap: false,
            ripple_control: false,
            angle_tune_deg: 0,
            hyper_mode: false,
            slam_click: false,
            active_profile: 0,
            battery_percent: None,
            is_charging: false,
            firmware_version: None,
        }
    }
}

pub struct PwnageHidClient {
    device: HidDevice,
    pub info: PwnageDeviceInfo,
}

pub fn is_pwnage_device_kind(kind: &str) -> bool {
    crate::mouse_specs::get_spec_for_device(kind).protocol == "pwnage"
}

pub fn lookup_pwnage_entry_by_vid_pid(vid: u16, pid: u16) -> Option<&'static PwnageDeviceEntry> {
    if is_excluded_pwnage_pid(vid, pid) {
        return None;
    }
    PWNAGE_NATIVE_DEVICES
        .iter()
        .find(|e| e.vid == vid && e.pid == pid)
}

pub fn lookup_pwnage_family_for_kind(kind: &str) -> Option<PwnageSubFamily> {
    PWNAGE_NATIVE_DEVICES
        .iter()
        .find(|e| e.device_kind == kind)
        .map(|e| e.family)
}

pub fn matches_subfamily_interface(family: PwnageSubFamily, usage_page: u16, usage: u16) -> bool {
    match family {
        PwnageSubFamily::Hub => usage_page >= 0xFF00,
        PwnageSubFamily::SbV1 => usage_page == SB_V1_USAGE_PAGE && usage == SB_V1_USAGE,
        PwnageSubFamily::Sinowealth => usage_page == SINOWEALTH_USAGE_PAGE,
    }
}

// ============================================================================
// 1. Pwnage Hub (`pwnage_hub`, VID 0x3662, 64B Feature Report 0x00)
// ============================================================================

pub mod hub {
    pub const PACKET_LEN: usize = 64;
    pub const REPORT_LEN: usize = 65; // Report ID 0x00 + 64B payload
    pub const STATUS_OK_A1: u8 = 0xA1;
    pub const STATUS_OK_02: u8 = 0x02;
    pub const STATUS_SPECIAL_A2: u8 = 0xA2;

    /// Builds a 65-byte hidapi Feature Report buffer (`[0x00, cmd...]`).
    pub fn build_feature_report(cmd: &[u8]) -> [u8; REPORT_LEN] {
        let mut buf = [0u8; REPORT_LEN];
        buf[0] = 0x00; // Report ID 0
        let n = cmd.len().min(PACKET_LEN);
        buf[1..1 + n].copy_from_slice(&cmd[..n]);
        buf
    }

    #[derive(Debug, Clone, Copy, PartialEq, Eq)]
    pub enum ResponseStatus {
        Ok,
        Busy,
        Error,
        Mismatch,
    }

    /// Validates a 64-byte response payload (without Report ID byte) against the sent command.
    pub fn check_response(cmd: &[u8], resp: &[u8]) -> ResponseStatus {
        if cmd.len() < 6 || resp.len() < 6 {
            return ResponseStatus::Mismatch;
        }
        if resp[4] != cmd[4] || resp[5] != cmd[5] {
            return ResponseStatus::Mismatch;
        }
        let status = resp[0];
        if status == STATUS_OK_A1
            || status == STATUS_OK_02
            || (status == STATUS_SPECIAL_A2 && resp[4] == 4 && resp[5] == 129)
        {
            ResponseStatus::Ok
        } else if status < STATUS_OK_A1 {
            ResponseStatus::Busy
        } else {
            ResponseStatus::Error
        }
    }

    pub fn polling_hz_to_code(hz: u16) -> u8 {
        match hz {
            125 => 0x08,
            250 => 0x04,
            500 => 0x02,
            1000 => 0x01,
            2000 => 0x20,
            4000 => 0x40,
            8000 => 0x80,
            _ => 0x01,
        }
    }

    pub fn code_to_polling_hz(code: u8) -> u16 {
        match code {
            0x08 => 125,
            0x04 => 250,
            0x02 => 500,
            0x01 => 1000,
            0x20 => 2000,
            0x40 => 4000,
            0x80 => 8000,
            _ => 1000,
        }
    }

    pub fn lod_mm_x10_to_code(lod_mm_x10: u8) -> u8 {
        match lod_mm_x10 {
            0..=8 => 0,  // 0.7mm
            9..=14 => 1, // 1.0mm
            _ => 2,      // 2.0mm
        }
    }

    pub fn code_to_lod_mm_x10(code: u8) -> u8 {
        match code {
            0 => 7,
            1 => 10,
            _ => 20,
        }
    }

    pub fn cmd_get_battery() -> [u8; 6] {
        [0x00, 0x00, 0x02, 0x02, 0x00, 0x83]
    }

    pub fn decode_battery(resp: &[u8], is_vanta: bool) -> Option<(u8, bool)> {
        if is_vanta {
            if resp.len() < 4 {
                return None;
            }
            let pct = resp[2].min(100);
            let charging = resp[3] == 1;
            Some((pct, charging))
        } else {
            if resp.len() < 8 {
                return None;
            }
            let charging = resp[6] == 1;
            let pct = resp[7].min(100);
            Some((pct, charging))
        }
    }

    pub fn cmd_get_firmware_version(target: u8) -> [u8; 6] {
        [0x00, 0x00, target, 0x06, 0x00, 0x81]
    }

    pub fn decode_firmware_version(resp: &[u8]) -> Option<String> {
        if resp.len() < 10 {
            return None;
        }
        Some(format!("{}.{}.{}.{}", resp[6], resp[7], resp[8], resp[9]))
    }

    pub fn cmd_get_profile() -> [u8; 6] {
        [0x00, 0x00, 0x02, 0x01, 0x00, 0x85]
    }

    pub fn cmd_set_profile(profile_0based: u8) -> [u8; 7] {
        [0x00, 0x00, 0x02, 0x01, 0x00, 0x05, profile_0based.saturating_add(1)]
    }

    pub fn cmd_get_polling_rate(profile_0based: u8) -> [u8; 7] {
        [0x00, 0x00, 0x02, 0x02, 0x01, 0x80, profile_0based.saturating_add(1)]
    }

    pub fn cmd_set_polling_rate(profile_0based: u8, hz: u16) -> [u8; 8] {
        [
            0x00,
            0x00,
            0x02,
            0x02,
            0x01,
            0x00,
            profile_0based.saturating_add(1),
            polling_hz_to_code(hz),
        ]
    }

    pub fn cmd_get_active_dpi_stage(profile_0based: u8) -> [u8; 7] {
        [0x00, 0x00, 0x02, 0x02, 0x01, 0x82, profile_0based.saturating_add(1)]
    }

    pub fn cmd_set_active_dpi_stage(profile_0based: u8, stage_0based: u8) -> [u8; 8] {
        [
            0x00,
            0x00,
            0x02,
            0x02,
            0x01,
            0x02,
            profile_0based.saturating_add(1),
            stage_0based.saturating_add(1),
        ]
    }

    pub fn cmd_get_dpi_stages(profile_0based: u8, count: u8) -> [u8; 8] {
        [
            0x00,
            0x00,
            0x02,
            0x1A,
            0x01,
            0x81,
            profile_0based.saturating_add(1),
            count.clamp(1, 6),
        ]
    }

    pub fn decode_dpi_stages(resp: &[u8]) -> Option<Vec<(u16, u16)>> {
        if resp.len() < 12 {
            return None;
        }
        let count = (resp[7] as usize).clamp(1, 6);
        let mut stages = Vec::with_capacity(count);
        for i in 0..count {
            let d = 8 + 4 * i;
            if d + 3 >= resp.len() {
                break;
            }
            let x = u16::from_be_bytes([resp[d], resp[d + 1]]);
            let y = u16::from_be_bytes([resp[d + 2], resp[d + 3]]);
            if x >= 50 {
                stages.push((x, if y >= 50 { y } else { x }));
            }
        }
        if stages.is_empty() {
            None
        } else {
            Some(stages)
        }
    }

    pub fn build_set_dpi_stages(profile_0based: u8, stages: &[(u16, u16)], max_dpi: u16) -> Vec<u8> {
        let count = stages.len().clamp(1, 6);
        let mut cmd = Vec::with_capacity(8 + 4 * count);
        cmd.extend_from_slice(&[
            0x00,
            0x00,
            0x02,
            0x1A,
            0x01,
            0x01,
            profile_0based.saturating_add(1),
            count as u8,
        ]);
        for &(x, y) in stages.iter().take(count) {
            let cx = x.clamp(50, max_dpi);
            let cy = y.clamp(50, max_dpi);
            cmd.extend_from_slice(&cx.to_be_bytes());
            cmd.extend_from_slice(&cy.to_be_bytes());
        }
        cmd
    }

    pub fn cmd_get_lod(profile_0based: u8) -> [u8; 7] {
        [0x00, 0x00, 0x02, 0x02, 0x01, 0x88, profile_0based.saturating_add(1)]
    }

    pub fn cmd_set_lod(profile_0based: u8, lod_code: u8) -> [u8; 8] {
        [0x00, 0x00, 0x02, 0x02, 0x01, 0x08, profile_0based.saturating_add(1), lod_code]
    }

    pub fn cmd_get_motion_sync(profile_0based: u8) -> [u8; 7] {
        [0x00, 0x00, 0x02, 0x02, 0x01, 0x89, profile_0based.saturating_add(1)]
    }

    pub fn cmd_set_motion_sync(profile_0based: u8, enabled: bool) -> [u8; 8] {
        [0x00, 0x00, 0x02, 0x02, 0x01, 0x09, profile_0based.saturating_add(1), u8::from(enabled)]
    }

    pub fn cmd_get_angle_snap(profile_0based: u8) -> [u8; 7] {
        [0x00, 0x00, 0x02, 0x02, 0x01, 0x84, profile_0based.saturating_add(1)]
    }

    pub fn cmd_set_angle_snap(profile_0based: u8, enabled: bool) -> [u8; 8] {
        [0x00, 0x00, 0x02, 0x02, 0x01, 0x04, profile_0based.saturating_add(1), u8::from(enabled)]
    }

    pub fn cmd_get_ripple_control(profile_0based: u8) -> [u8; 7] {
        [0x00, 0x00, 0x02, 0x02, 0x01, 0x8A, profile_0based.saturating_add(1)]
    }

    pub fn cmd_set_ripple_control(profile_0based: u8, enabled: bool) -> [u8; 8] {
        [0x00, 0x00, 0x02, 0x02, 0x01, 0x0A, profile_0based.saturating_add(1), u8::from(enabled)]
    }

    pub fn cmd_get_angle_tune(profile_0based: u8) -> [u8; 7] {
        [0x00, 0x00, 0x02, 0x02, 0x01, 0x94, profile_0based.saturating_add(1)]
    }

    pub fn cmd_set_angle_tune(profile_0based: u8, deg: i8) -> [u8; 8] {
        [0x00, 0x00, 0x02, 0x02, 0x01, 0x14, profile_0based.saturating_add(1), deg as u8]
    }

    pub fn cmd_get_hyper_mode(profile_0based: u8) -> [u8; 7] {
        [0x00, 0x00, 0x02, 0x02, 0x01, 0x8B, profile_0based.saturating_add(1)]
    }

    pub fn cmd_set_hyper_mode(profile_0based: u8, enabled: bool) -> [u8; 8] {
        [0x00, 0x00, 0x02, 0x02, 0x01, 0x0B, profile_0based.saturating_add(1), u8::from(enabled)]
    }

    pub fn cmd_get_debounce(profile_0based: u8) -> [u8; 7] {
        [0x00, 0x00, 0x02, 0x03, 0x00, 0x88, profile_0based.saturating_add(1)]
    }

    pub fn cmd_set_debounce(profile_0based: u8, make_ms: u8, break_ms: u8) -> [u8; 9] {
        [
            0x00,
            0x00,
            0x02,
            0x03,
            0x00,
            0x08,
            profile_0based.saturating_add(1),
            make_ms,
            break_ms,
        ]
    }

    pub fn cmd_get_deep_sleep(profile_0based: u8) -> [u8; 7] {
        [0x00, 0x00, 0x02, 0x03, 0x00, 0x87, profile_0based.saturating_add(1)]
    }

    pub fn cmd_set_deep_sleep(profile_0based: u8, secs: u16) -> [u8; 9] {
        let [hi, lo] = secs.to_be_bytes();
        [0x00, 0x00, 0x02, 0x03, 0x00, 0x07, profile_0based.saturating_add(1), hi, lo]
    }

    pub fn cmd_get_light_sleep(profile_0based: u8) -> [u8; 7] {
        [0x00, 0x00, 0x02, 0x04, 0x00, 0x96, profile_0based.saturating_add(1)]
    }

    pub fn cmd_set_light_sleep(profile_0based: u8, secs: u16) -> [u8; 9] {
        let [hi, lo] = secs.to_be_bytes();
        [0x00, 0x00, 0x02, 0x04, 0x00, 0x16, profile_0based.saturating_add(1), hi, lo]
    }

    pub fn cmd_get_slam_click(profile_0based: u8) -> [u8; 7] {
        [0x00, 0x00, 0x02, 0x02, 0x00, 0x94, profile_0based.saturating_add(1)]
    }

    pub fn cmd_set_slam_click(profile_0based: u8, enabled: bool) -> [u8; 8] {
        [0x00, 0x00, 0x02, 0x02, 0x00, 0x14, profile_0based.saturating_add(1), u8::from(enabled)]
    }
}

// ============================================================================
// 2. StormBreaker V1 (`pwnage_sb_v1`, UP=0xFF1C U=0x0092, 17B Output/Input)
// ============================================================================

pub mod sb_v1 {
    pub const REPORT_ID: u8 = 0x08;
    pub const FRAME_LEN: usize = 17;

    pub const CMD_GET_BATTERY: u8 = 0x04;
    pub const CMD_WRITE_FLASH: u8 = 0x07;
    pub const CMD_READ_FLASH: u8 = 0x08;

    pub const ADDR_POLLING_RATE: u16 = 0x0000;
    pub const ADDR_MAX_DPI_STAGE: u16 = 0x0002;
    pub const ADDR_ACTIVE_DPI: u16 = 0x0004;
    pub const ADDR_LOD: u16 = 0x000A;
    pub const ADDR_DPI_VALUES: u16 = 0x000C;
    pub const ADDR_DEBOUNCE: u16 = 0x00A9;
    pub const ADDR_MOTION_SYNC: u16 = 0x00AB;
    pub const ADDR_SLEEP: u16 = 0x00AD;
    pub const ADDR_ANGLE_SNAP: u16 = 0x00AF;
    pub const ADDR_RIPPLE: u16 = 0x00B1;

    pub fn checksum(buf: &[u8; FRAME_LEN]) -> u8 {
        let sum: u8 = buf[..16].iter().fold(0u8, |acc, &b| acc.wrapping_add(b));
        0x55u8.wrapping_sub(sum)
    }

    pub fn verify_checksum(buf: &[u8]) -> bool {
        if buf.len() < FRAME_LEN {
            return false;
        }
        let sum: u8 = buf[..FRAME_LEN].iter().fold(0u8, |acc, &b| acc.wrapping_add(b));
        sum == 0x55
    }

    pub fn build_cmd(cmd: u8) -> [u8; FRAME_LEN] {
        let mut buf = [0u8; FRAME_LEN];
        buf[0] = REPORT_ID;
        buf[1] = cmd;
        buf[16] = checksum(&buf);
        buf
    }

    pub fn build_read_flash(addr: u16, len: u8) -> [u8; FRAME_LEN] {
        let mut buf = [0u8; FRAME_LEN];
        buf[0] = REPORT_ID;
        buf[1] = CMD_READ_FLASH;
        let [hi, lo] = addr.to_be_bytes();
        buf[3] = hi;
        buf[4] = lo;
        buf[5] = len.min(10);
        buf[16] = checksum(&buf);
        buf
    }

    pub fn build_write_pair(addr: u16, value: u8) -> [u8; FRAME_LEN] {
        let mut buf = [0u8; FRAME_LEN];
        buf[0] = REPORT_ID;
        buf[1] = CMD_WRITE_FLASH;
        let [hi, lo] = addr.to_be_bytes();
        buf[3] = hi;
        buf[4] = lo;
        buf[5] = 2;
        buf[6] = value;
        buf[7] = 0x55u8.wrapping_sub(value);
        buf[16] = checksum(&buf);
        buf
    }

    pub fn build_write_bytes(addr: u16, data: &[u8]) -> [u8; FRAME_LEN] {
        let mut buf = [0u8; FRAME_LEN];
        buf[0] = REPORT_ID;
        buf[1] = CMD_WRITE_FLASH;
        let [hi, lo] = addr.to_be_bytes();
        buf[3] = hi;
        buf[4] = lo;
        let n = data.len().min(10);
        buf[5] = n as u8;
        buf[6..6 + n].copy_from_slice(&data[..n]);
        buf[16] = checksum(&buf);
        buf
    }

    pub fn polling_hz_to_code(hz: u16) -> u8 {
        match hz {
            125 => 0x08,
            250 => 0x04,
            500 => 0x02,
            1000 => 0x01,
            2000 => 0x10,
            4000 => 0x20,
            _ => 0x01,
        }
    }

    pub fn code_to_polling_hz(code: u8) -> u16 {
        match code {
            0x08 => 125,
            0x04 => 250,
            0x02 => 500,
            0x01 => 1000,
            0x10 => 2000,
            0x20 => 4000,
            _ => 1000,
        }
    }

    /// Encodes a PAW3395 DPI stage `(x, y)` (50..=26000, step 50) into 4 bytes.
    pub fn encode_dpi_stage(x: u16, y: u16) -> [u8; 4] {
        let vx = (x.clamp(50, 26000) / 50).saturating_sub(1);
        let vy = (y.clamp(50, 26000) / 50).saturating_sub(1);
        let b0 = (vx & 0xFF) as u8;
        let b1 = (vy & 0xFF) as u8;
        let b2 = (((vx >> 8) as u8) << 2) | (((vy >> 8) as u8) << 6);
        let b3 = 0x55u8.wrapping_sub(b0.wrapping_add(b1).wrapping_add(b2));
        [b0, b1, b2, b3]
    }

    pub fn decode_dpi_stage(rec: &[u8]) -> Option<(u16, u16)> {
        if rec.len() < 4 {
            return None;
        }
        let sum = rec[0]
            .wrapping_add(rec[1])
            .wrapping_add(rec[2])
            .wrapping_add(rec[3]);
        if sum != 0x55 {
            return None;
        }
        let x_hi = ((rec[2] >> 2) & 0x03) as u16;
        let y_hi = ((rec[2] >> 6) & 0x03) as u16;
        let vx = (x_hi << 8) | rec[0] as u16;
        let vy = (y_hi << 8) | rec[1] as u16;
        Some(((vx + 1) * 50, (vy + 1) * 50))
    }

    pub fn decode_battery(resp: &[u8]) -> Option<(u8, bool)> {
        if resp.len() < 8 || resp[1] != CMD_GET_BATTERY {
            return None;
        }
        let pct = resp[6].min(100);
        let charging = resp[7] == 1;
        Some((pct, charging))
    }
}

// ============================================================================
// 3. SinoWealth (`pwnage_sinowealth`, UP=0xFF00, Feature Reports 0x05/0x04/0x06)
// ============================================================================

pub mod sinowealth {
    use super::*;

    pub const RID_CONFIG: u8 = 0x04;
    pub const RID_CMD: u8 = 0x05;
    pub const RID_SETTINGS: u8 = 0x06;

    pub const CMD_GET_FW_VERSION: u8 = 0x11;
    pub const CMD_GET_CONFIG: u8 = 0x11;
    pub const CMD_GET_BATTERY: u8 = 0x04;

    pub const CMD_REPORT_LEN: usize = 6;
    pub const CONFIG_REPORT_LEN: usize = 64;
    pub const SETTINGS_REPORT_LEN: usize = 16;

    pub fn build_cmd_report(cmd: u8, arg: u8) -> [u8; CMD_REPORT_LEN] {
        [RID_CMD, cmd, arg, 0x00, 0x00, 0x00]
    }

    pub fn polling_hz_to_code(hz: u16) -> u8 {
        match hz {
            125 => 0x01,
            250 => 0x02,
            500 => 0x03,
            _ => 0x04, // 1000Hz
        }
    }

    pub fn code_to_polling_hz(code: u8) -> u16 {
        match code {
            0x01 => 125,
            0x02 => 250,
            0x03 => 500,
            _ => 1000,
        }
    }

    pub fn decode_battery(buf: &[u8]) -> Option<(u8, bool)> {
        if buf.len() < 4 || (buf[0] != RID_SETTINGS && buf[0] != RID_CMD) {
            return None;
        }
        let charging = buf[1] == 1;
        let pct = buf[2].min(100);
        Some((pct, charging))
    }

    pub fn decode_config(buf: &[u8], max_dpi: u16) -> Option<PwnageSettingsSnapshot> {
        if buf.len() < 16 || buf[0] != RID_CONFIG {
            return None;
        }
        let active_profile = buf[1].min(3);
        let polling_hz = code_to_polling_hz(buf[2]);
        let active_dpi_index = ((buf[3] >> 4) & 0x0F).saturating_sub(1).min(5);
        let stage_count = ((buf[3] & 0x0F) as usize).clamp(1, 6);
        let mut dpi_stages = Vec::with_capacity(stage_count);
        for i in 0..stage_count {
            let raw = buf[4 + i] as u16;
            let dpi = (raw * 100).clamp(100, max_dpi);
            dpi_stages.push((dpi, dpi));
        }
        let lod_mm_x10 = if buf[11] >= 2 { 20 } else { 10 };
        let debounce_ms = (buf[12].clamp(1, 10)) * 2;
        Some(PwnageSettingsSnapshot {
            dpi_stages,
            active_dpi_index,
            polling_hz,
            lod_mm_x10,
            debounce_ms,
            debounce_break_ms: debounce_ms,
            active_profile,
            ..Default::default()
        })
    }

    pub fn encode_config(
        base: &[u8; CONFIG_REPORT_LEN],
        snap: &PwnageSettingsSnapshot,
        max_dpi: u16,
    ) -> [u8; CONFIG_REPORT_LEN] {
        let mut out = *base;
        out[0] = RID_CONFIG;
        out[1] = snap.active_profile.min(3);
        out[2] = polling_hz_to_code(snap.polling_hz);
        let count = snap.dpi_stages.len().clamp(1, 6) as u8;
        let active_1based = (snap.active_dpi_index + 1).clamp(1, count);
        out[3] = (active_1based << 4) | (count & 0x0F);
        for i in 0..6 {
            let dpi = snap
                .dpi_stages
                .get(i)
                .map(|&(x, _)| x)
                .unwrap_or(800)
                .clamp(100, max_dpi);
            out[4 + i] = ((dpi / 100).clamp(1, 255)) as u8;
        }
        out[11] = if snap.lod_mm_x10 >= 15 { 2 } else { 1 };
        out[12] = (snap.debounce_ms / 2).clamp(1, 10);
        out
    }
}

// ============================================================================
// High-Level PwnageHidClient (connect, battery probe, read/write settings)
// ============================================================================

impl PwnageHidClient {
    pub fn connect_for_kind(
        device_kind: &str,
        preferred: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        let api = HidApi::new().map_err(|e| format!("HID init failed: {e}"))?;
        let entries: Vec<&'static PwnageDeviceEntry> = PWNAGE_NATIVE_DEVICES
            .iter()
            .filter(|e| e.device_kind == device_kind)
            .collect();
        if entries.is_empty() {
            return Err(format!("Unsupported Pwnage native device kind: {device_kind}"));
        }

        let ordered_modes: Vec<bool> = match preferred {
            Some(ConnectionMode::Wired) => vec![true, false],
            Some(ConnectionMode::Wireless24G) => vec![false, true],
            _ => vec![true, false],
        };

        for want_wired in ordered_modes {
            for entry in entries.iter().filter(|e| e.is_wired == want_wired) {
                if is_excluded_pwnage_pid(entry.vid, entry.pid) {
                    continue;
                }
                for dev_info in api.device_list() {
                    if dev_info.vendor_id() != entry.vid || dev_info.product_id() != entry.pid {
                        continue;
                    }
                    if !matches_subfamily_interface(
                        entry.family,
                        dev_info.usage_page(),
                        dev_info.usage(),
                    ) {
                        continue;
                    }
                    if let Ok(dev) = dev_info.open_device(&api) {
                        let _ = dev.set_blocking_mode(false);
                        let product_name = dev_info
                            .product_string()
                            .unwrap_or(entry.device_kind)
                            .to_string();
                        return Ok(Self {
                            device: dev,
                            info: PwnageDeviceInfo {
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
                                is_vanta: entry.is_vanta,
                                is_wired_only: entry.is_wired_only,
                                max_dpi: entry.max_dpi,
                                max_polling_hz: entry.max_polling_hz,
                            },
                        });
                    }
                }
            }
        }
        Err(format!("Pwnage HID device not connected: {device_kind}"))
    }

    pub fn probe_battery_for_kind(
        device_kind: &str,
    ) -> Option<(bool, u8, ConnectionMode, Option<u16>)> {
        let client = Self::connect_for_kind(device_kind, None).ok()?;
        if client.info.is_wired_only {
            return None;
        }
        let mode = client.info.connection_mode;
        let (pct, charging) = client.read_battery().ok()?;
        Some((charging, pct, mode, None))
    }

    fn hub_xfer(&self, cmd: &[u8]) -> Result<[u8; hub::PACKET_LEN], String> {
        let tx = hub::build_feature_report(cmd);
        self.device
            .send_feature_report(&tx)
            .map_err(|e| format!("Pwnage Hub send_feature_report failed: {e}"))?;

        for _ in 0..8 {
            thread::sleep(Duration::from_millis(15));
            let mut rx = [0u8; hub::REPORT_LEN];
            rx[0] = 0x00;
            if let Ok(n) = self.device.get_feature_report(&mut rx) {
                if n >= hub::PACKET_LEN {
                    let payload = if n == hub::REPORT_LEN {
                        &rx[1..hub::REPORT_LEN]
                    } else {
                        &rx[0..hub::PACKET_LEN]
                    };
                    match hub::check_response(cmd, payload) {
                        hub::ResponseStatus::Ok => {
                            let mut out = [0u8; hub::PACKET_LEN];
                            out.copy_from_slice(payload);
                            return Ok(out);
                        }
                        hub::ResponseStatus::Busy => continue,
                        hub::ResponseStatus::Error => {
                            return Err(format!(
                                "Pwnage Hub command error: status=0x{:02X}",
                                payload[0]
                            ));
                        }
                        hub::ResponseStatus::Mismatch => continue,
                    }
                }
            }
        }
        Err("Pwnage Hub feature report timeout".to_string())
    }

    fn sb_v1_xfer(&self, frame: &[u8; sb_v1::FRAME_LEN], expected_cmd: u8) -> Result<[u8; sb_v1::FRAME_LEN], String> {
        self.device
            .write(frame)
            .map_err(|e| format!("StormBreaker V1 write failed: {e}"))?;
        let mut rx = [0u8; 64];
        for _ in 0..10 {
            match self.device.read_timeout(&mut rx, 40) {
                Ok(n) if n >= sb_v1::FRAME_LEN => {
                    let slice = &rx[..sb_v1::FRAME_LEN];
                    if slice[1] == expected_cmd && sb_v1::verify_checksum(slice) {
                        let mut out = [0u8; sb_v1::FRAME_LEN];
                        out.copy_from_slice(slice);
                        return Ok(out);
                    }
                }
                _ => {}
            }
        }
        Err("StormBreaker V1 response timeout".to_string())
    }

    pub fn read_battery(&self) -> Result<(u8, bool), String> {
        if self.info.is_wired_only {
            return Err("Wired-only Pwnage mouse has no battery".to_string());
        }
        match self.info.family {
            PwnageSubFamily::Hub => {
                let resp = self.hub_xfer(&hub::cmd_get_battery())?;
                hub::decode_battery(&resp, self.info.is_vanta)
                    .ok_or_else(|| "Failed to decode Pwnage Hub battery".to_string())
            }
            PwnageSubFamily::SbV1 => {
                let req = sb_v1::build_cmd(sb_v1::CMD_GET_BATTERY);
                let resp = self.sb_v1_xfer(&req, sb_v1::CMD_GET_BATTERY)?;
                sb_v1::decode_battery(&resp)
                    .ok_or_else(|| "Failed to decode StormBreaker V1 battery".to_string())
            }
            PwnageSubFamily::Sinowealth => {
                let cmd = sinowealth::build_cmd_report(sinowealth::CMD_GET_BATTERY, 0);
                let _ = self.device.send_feature_report(&cmd);
                thread::sleep(Duration::from_millis(15));
                let mut rx = [0u8; sinowealth::SETTINGS_REPORT_LEN];
                rx[0] = sinowealth::RID_SETTINGS;
                let n = self
                    .device
                    .get_feature_report(&mut rx)
                    .map_err(|e| format!("SinoWealth battery read failed: {e}"))?;
                sinowealth::decode_battery(&rx[..n])
                    .ok_or_else(|| "Failed to decode SinoWealth battery".to_string())
            }
        }
    }

    pub fn read_settings(&self) -> Result<PwnageSettingsSnapshot, String> {
        match self.info.family {
            PwnageSubFamily::Hub => {
                let mut snap = PwnageSettingsSnapshot::default();
                if let Ok(r) = self.hub_xfer(&hub::cmd_get_profile()) {
                    snap.active_profile = r[6].saturating_sub(1);
                }
                let p = snap.active_profile;
                if let Ok(r) = self.hub_xfer(&hub::cmd_get_polling_rate(p)) {
                    snap.polling_hz = hub::code_to_polling_hz(r[7]);
                }
                if let Ok(r) = self.hub_xfer(&hub::cmd_get_active_dpi_stage(p)) {
                    snap.active_dpi_index = r[7].saturating_sub(1);
                }
                if let Ok(r) = self.hub_xfer(&hub::cmd_get_dpi_stages(p, 6)) {
                    if let Some(stages) = hub::decode_dpi_stages(&r) {
                        snap.dpi_stages = stages;
                    }
                }
                if let Ok(r) = self.hub_xfer(&hub::cmd_get_lod(p)) {
                    snap.lod_mm_x10 = hub::code_to_lod_mm_x10(r[7]);
                }
                if let Ok(r) = self.hub_xfer(&hub::cmd_get_motion_sync(p)) {
                    snap.motion_sync = r[7] == 1;
                }
                if let Ok(r) = self.hub_xfer(&hub::cmd_get_angle_snap(p)) {
                    snap.angle_snap = r[7] == 1;
                }
                if let Ok(r) = self.hub_xfer(&hub::cmd_get_ripple_control(p)) {
                    snap.ripple_control = r[7] == 1;
                }
                if let Ok(r) = self.hub_xfer(&hub::cmd_get_angle_tune(p)) {
                    snap.angle_tune_deg = r[7] as i8;
                }
                if let Ok(r) = self.hub_xfer(&hub::cmd_get_hyper_mode(p)) {
                    snap.hyper_mode = r[7] == 1;
                }
                if let Ok(r) = self.hub_xfer(&hub::cmd_get_debounce(p)) {
                    snap.debounce_ms = r[7];
                    snap.debounce_break_ms = r[8];
                }
                if let Ok(r) = self.hub_xfer(&hub::cmd_get_deep_sleep(p)) {
                    let secs = u16::from_be_bytes([r[7], r[8]]);
                    if secs != 0xFFFF {
                        snap.sleep_secs = secs;
                    }
                }
                if let Ok(r) = self.hub_xfer(&hub::cmd_get_light_sleep(p)) {
                    snap.light_sleep_secs = u16::from_be_bytes([r[7], r[8]]);
                }
                if let Ok(r) = self.hub_xfer(&hub::cmd_get_slam_click(p)) {
                    snap.slam_click = r[7] == 1;
                }
                if let Ok(r) = self.hub_xfer(&hub::cmd_get_firmware_version(2)) {
                    snap.firmware_version = hub::decode_firmware_version(&r);
                }
                if let Ok((pct, chg)) = self.read_battery() {
                    snap.battery_percent = Some(pct);
                    snap.is_charging = chg;
                }
                Ok(snap)
            }
            PwnageSubFamily::SbV1 => {
                let mut snap = PwnageSettingsSnapshot::default();
                if let Ok(r) = self.sb_v1_xfer(
                    &sb_v1::build_read_flash(sb_v1::ADDR_POLLING_RATE, 6),
                    sb_v1::CMD_READ_FLASH,
                ) {
                    snap.polling_hz = sb_v1::code_to_polling_hz(r[6]);
                    let count = (r[8] as usize).clamp(1, 6);
                    snap.active_dpi_index = r[10].min((count - 1) as u8);
                    let mut stages = Vec::with_capacity(count);
                    for i in 0..count {
                        let addr = sb_v1::ADDR_DPI_VALUES + (i as u16) * 4;
                        if let Ok(dr) = self.sb_v1_xfer(
                            &sb_v1::build_read_flash(addr, 4),
                            sb_v1::CMD_READ_FLASH,
                        ) {
                            if let Some(pair) = sb_v1::decode_dpi_stage(&dr[6..10]) {
                                stages.push(pair);
                            }
                        }
                    }
                    if !stages.is_empty() {
                        snap.dpi_stages = stages;
                    }
                }
                if let Ok(r) = self.sb_v1_xfer(
                    &sb_v1::build_read_flash(sb_v1::ADDR_LOD, 2),
                    sb_v1::CMD_READ_FLASH,
                ) {
                    snap.lod_mm_x10 = if r[6] >= 2 { 20 } else { 10 };
                }
                if let Ok(r) = self.sb_v1_xfer(
                    &sb_v1::build_read_flash(sb_v1::ADDR_DEBOUNCE, 10),
                    sb_v1::CMD_READ_FLASH,
                ) {
                    snap.debounce_ms = r[6];
                    snap.debounce_break_ms = r[6];
                    snap.motion_sync = r[8] != 0;
                    snap.sleep_secs = (r[10] as u16).saturating_mul(10).max(10);
                    snap.angle_snap = r[12] != 0;
                    snap.ripple_control = r[14] != 0;
                }
                if let Ok((pct, chg)) = self.read_battery() {
                    snap.battery_percent = Some(pct);
                    snap.is_charging = chg;
                }
                Ok(snap)
            }
            PwnageSubFamily::Sinowealth => {
                let cmd = sinowealth::build_cmd_report(sinowealth::CMD_GET_CONFIG, 0);
                let _ = self.device.send_feature_report(&cmd);
                thread::sleep(Duration::from_millis(15));
                let mut rx = [0u8; sinowealth::CONFIG_REPORT_LEN];
                rx[0] = sinowealth::RID_CONFIG;
                let n = self
                    .device
                    .get_feature_report(&mut rx)
                    .map_err(|e| format!("SinoWealth config read failed: {e}"))?;
                let mut snap = sinowealth::decode_config(&rx[..n], self.info.max_dpi)
                    .ok_or_else(|| "Failed to decode SinoWealth config".to_string())?;
                if !self.info.is_wired_only {
                    if let Ok((pct, chg)) = self.read_battery() {
                        snap.battery_percent = Some(pct);
                        snap.is_charging = chg;
                    }
                }
                Ok(snap)
            }
        }
    }

    pub fn write_settings(&self, snap: &PwnageSettingsSnapshot) -> Result<(), String> {
        match self.info.family {
            PwnageSubFamily::Hub => {
                let p = snap.active_profile;
                let _ = self.hub_xfer(&hub::cmd_set_profile(p));
                let dpi_cmd = hub::build_set_dpi_stages(p, &snap.dpi_stages, self.info.max_dpi);
                self.hub_xfer(&dpi_cmd)?;
                let _ = self.hub_xfer(&hub::cmd_set_active_dpi_stage(p, snap.active_dpi_index));
                let _ = self.hub_xfer(&hub::cmd_set_polling_rate(
                    p,
                    snap.polling_hz.min(self.info.max_polling_hz),
                ));
                let _ = self.hub_xfer(&hub::cmd_set_lod(p, hub::lod_mm_x10_to_code(snap.lod_mm_x10)));
                let _ = self.hub_xfer(&hub::cmd_set_motion_sync(p, snap.motion_sync));
                let _ = self.hub_xfer(&hub::cmd_set_angle_snap(p, snap.angle_snap));
                let _ = self.hub_xfer(&hub::cmd_set_ripple_control(p, snap.ripple_control));
                let _ = self.hub_xfer(&hub::cmd_set_angle_tune(p, snap.angle_tune_deg));
                let _ = self.hub_xfer(&hub::cmd_set_hyper_mode(p, snap.hyper_mode));
                let _ = self.hub_xfer(&hub::cmd_set_debounce(
                    p,
                    snap.debounce_ms,
                    snap.debounce_break_ms,
                ));
                let _ = self.hub_xfer(&hub::cmd_set_deep_sleep(p, snap.sleep_secs));
                let _ = self.hub_xfer(&hub::cmd_set_light_sleep(p, snap.light_sleep_secs));
                let _ = self.hub_xfer(&hub::cmd_set_slam_click(p, snap.slam_click));
                Ok(())
            }
            PwnageSubFamily::SbV1 => {
                let hz = snap.polling_hz.min(self.info.max_polling_hz);
                self.sb_v1_xfer(
                    &sb_v1::build_write_pair(
                        sb_v1::ADDR_POLLING_RATE,
                        sb_v1::polling_hz_to_code(hz),
                    ),
                    sb_v1::CMD_WRITE_FLASH,
                )?;
                let count = snap.dpi_stages.len().clamp(1, 6);
                let _ = self.sb_v1_xfer(
                    &sb_v1::build_write_pair(sb_v1::ADDR_MAX_DPI_STAGE, count as u8),
                    sb_v1::CMD_WRITE_FLASH,
                );
                let _ = self.sb_v1_xfer(
                    &sb_v1::build_write_pair(
                        sb_v1::ADDR_ACTIVE_DPI,
                        snap.active_dpi_index.min((count - 1) as u8),
                    ),
                    sb_v1::CMD_WRITE_FLASH,
                );
                for (i, &(x, y)) in snap.dpi_stages.iter().take(count).enumerate() {
                    let rec = sb_v1::encode_dpi_stage(x, y);
                    let addr = sb_v1::ADDR_DPI_VALUES + (i as u16) * 4;
                    let _ = self.sb_v1_xfer(
                        &sb_v1::build_write_bytes(addr, &rec),
                        sb_v1::CMD_WRITE_FLASH,
                    );
                }
                let lod = if snap.lod_mm_x10 >= 15 { 2 } else { 1 };
                let _ = self.sb_v1_xfer(
                    &sb_v1::build_write_pair(sb_v1::ADDR_LOD, lod),
                    sb_v1::CMD_WRITE_FLASH,
                );
                let _ = self.sb_v1_xfer(
                    &sb_v1::build_write_pair(sb_v1::ADDR_DEBOUNCE, snap.debounce_ms.min(15)),
                    sb_v1::CMD_WRITE_FLASH,
                );
                let _ = self.sb_v1_xfer(
                    &sb_v1::build_write_pair(sb_v1::ADDR_MOTION_SYNC, u8::from(snap.motion_sync)),
                    sb_v1::CMD_WRITE_FLASH,
                );
                let sleep_units = (snap.sleep_secs / 10).clamp(1, 180) as u8;
                let _ = self.sb_v1_xfer(
                    &sb_v1::build_write_pair(sb_v1::ADDR_SLEEP, sleep_units),
                    sb_v1::CMD_WRITE_FLASH,
                );
                let _ = self.sb_v1_xfer(
                    &sb_v1::build_write_pair(sb_v1::ADDR_ANGLE_SNAP, u8::from(snap.angle_snap)),
                    sb_v1::CMD_WRITE_FLASH,
                );
                let _ = self.sb_v1_xfer(
                    &sb_v1::build_write_pair(sb_v1::ADDR_RIPPLE, u8::from(snap.ripple_control)),
                    sb_v1::CMD_WRITE_FLASH,
                );
                Ok(())
            }
            PwnageSubFamily::Sinowealth => {
                let mut base = [0u8; sinowealth::CONFIG_REPORT_LEN];
                base[0] = sinowealth::RID_CONFIG;
                let _ = self.device.get_feature_report(&mut base);
                let tx = sinowealth::encode_config(&base, snap, self.info.max_dpi);
                self.device
                    .send_feature_report(&tx)
                    .map_err(|e| format!("SinoWealth config write failed: {e}"))?;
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
    fn pwnage_native_table_covers_all_12_models_and_excludes_keyboards_and_bootloaders() {
        let unique_kinds: HashSet<&str> = PWNAGE_NATIVE_DEVICES
            .iter()
            .map(|e| e.device_kind)
            .collect();
        assert_eq!(unique_kinds.len(), 12);

        // Verify sub-family counts: 5 Hub + 1 SbV1 + 6 Sinowealth = 12
        let hub_kinds: HashSet<&str> = PWNAGE_NATIVE_DEVICES
            .iter()
            .filter(|e| e.family == PwnageSubFamily::Hub)
            .map(|e| e.device_kind)
            .collect();
        let sb_v1_kinds: HashSet<&str> = PWNAGE_NATIVE_DEVICES
            .iter()
            .filter(|e| e.family == PwnageSubFamily::SbV1)
            .map(|e| e.device_kind)
            .collect();
        let sw_kinds: HashSet<&str> = PWNAGE_NATIVE_DEVICES
            .iter()
            .filter(|e| e.family == PwnageSubFamily::Sinowealth)
            .map(|e| e.device_kind)
            .collect();
        assert_eq!(hub_kinds.len(), 5);
        assert_eq!(sb_v1_kinds.len(), 1);
        assert_eq!(sw_kinds.len(), 6);

        // Zenblade 65 keyboards MUST be excluded
        assert!(is_excluded_pwnage_pid(PWNAGE_VID, 0x1001));
        assert!(is_excluded_pwnage_pid(PWNAGE_VID, 0x1002));
        assert!(lookup_pwnage_entry_by_vid_pid(PWNAGE_VID, 0x1001).is_none());
        assert!(lookup_pwnage_entry_by_vid_pid(PWNAGE_VID, 0x1002).is_none());

        // Bootloader PIDs MUST be excluded
        for &bpid in PWNAGE_EXCLUDED_BOOTLOADER_PIDS {
            assert!(is_excluded_pwnage_pid(PWNAGE_VID, bpid));
            assert!(lookup_pwnage_entry_by_vid_pid(PWNAGE_VID, bpid).is_none());
        }

        // Symm 3 (0x3662:0x2011/0x2012) belongs to compx_protocol, NOT pwnage_protocol
        assert!(lookup_pwnage_entry_by_vid_pid(PWNAGE_VID, 0x2011).is_none());
        assert!(lookup_pwnage_entry_by_vid_pid(PWNAGE_VID, 0x2012).is_none());

        // Vanta wired/wireless PIDs (0x200B wired, 0x200A wireless)
        let vanta_w = lookup_pwnage_entry_by_vid_pid(PWNAGE_VID, 0x200B).expect("vanta wired");
        assert_eq!(vanta_w.device_kind, "pwnage-vanta");
        assert!(vanta_w.is_wired && vanta_w.is_vanta);
        let vanta_wl = lookup_pwnage_entry_by_vid_pid(PWNAGE_VID, 0x200A).expect("vanta wireless");
        assert_eq!(vanta_wl.device_kind, "pwnage-vanta");
        assert!(!vanta_wl.is_wired && vanta_wl.is_vanta);
    }

    #[test]
    fn pwnage_interface_filters_isolate_all_3_subfamilies() {
        assert!(matches_subfamily_interface(PwnageSubFamily::Hub, 0xFF00, 0x0001));
        assert!(!matches_subfamily_interface(PwnageSubFamily::Hub, 0x0001, 0x0002));
        assert!(matches_subfamily_interface(PwnageSubFamily::SbV1, 0xFF1C, 0x0092));
        assert!(!matches_subfamily_interface(PwnageSubFamily::SbV1, 0xFF1C, 0x0001));
        assert!(matches_subfamily_interface(PwnageSubFamily::Sinowealth, 0xFF00, 0x0001));
        assert!(!matches_subfamily_interface(PwnageSubFamily::Sinowealth, 0xFF1C, 0x0092));
    }

    #[test]
    fn hub_protocol_builders_and_parsers_match_verified_spec() {
        // Response status checks
        let bat_cmd = hub::cmd_get_battery();
        assert_eq!(bat_cmd, [0x00, 0x00, 0x02, 0x02, 0x00, 0x83]);
        let mut resp = [0u8; 64];
        resp[0] = 0xA1;
        resp[4] = 0x00;
        resp[5] = 0x83;
        resp[6] = 1; // charging
        resp[7] = 84; // 84%
        assert_eq!(hub::check_response(&bat_cmd, &resp), hub::ResponseStatus::Ok);
        assert_eq!(hub::decode_battery(&resp, false), Some((84, true)));

        // Vanta battery format: r[2]=pct, r[3]=charging
        let mut vanta_resp = [0u8; 64];
        vanta_resp[0] = 0x02;
        vanta_resp[2] = 91;
        vanta_resp[3] = 1;
        vanta_resp[4] = 0x00;
        vanta_resp[5] = 0x83;
        assert_eq!(hub::check_response(&bat_cmd, &vanta_resp), hub::ResponseStatus::Ok);
        assert_eq!(hub::decode_battery(&vanta_resp, true), Some((91, true)));

        // Busy & Error & Special 0xA2 (4, 129)
        let mut busy = resp;
        busy[0] = 0x50;
        assert_eq!(hub::check_response(&bat_cmd, &busy), hub::ResponseStatus::Busy);
        let mut err = resp;
        err[0] = 0xA3;
        assert_eq!(hub::check_response(&bat_cmd, &err), hub::ResponseStatus::Error);
        let special_cmd = [0x00, 0x00, 0x02, 0x02, 4, 129];
        let mut special_resp = [0u8; 64];
        special_resp[0] = 0xA2;
        special_resp[4] = 4;
        special_resp[5] = 129;
        assert_eq!(hub::check_response(&special_cmd, &special_resp), hub::ResponseStatus::Ok);

        // Polling rate roundtrip (125..8000Hz)
        for &hz in &[125u16, 250, 500, 1000, 2000, 4000, 8000] {
            assert_eq!(hub::code_to_polling_hz(hub::polling_hz_to_code(hz)), hz);
        }

        // DPI stages encode/decode roundtrip
        let stages = vec![(400u16, 400u16), (800, 800), (1600, 1800), (36000, 36000)];
        let tx = hub::build_set_dpi_stages(0, &stages, 36000);
        assert_eq!(&tx[..8], &[0x00, 0x00, 0x02, 0x1A, 0x01, 0x01, 1, 4]);
        let decoded = hub::decode_dpi_stages(&tx).expect("decode hub dpi stages");
        assert_eq!(decoded, stages);

        // Firmware version decode
        let mut fw = [0u8; 16];
        fw[6..10].copy_from_slice(&[3, 5, 4, 1]);
        assert_eq!(hub::decode_firmware_version(&fw).as_deref(), Some("3.5.4.1"));

        // Debounce / Sleep / Angle tune commands
        assert_eq!(hub::cmd_set_debounce(0, 2, 4), [0x00, 0x00, 0x02, 0x03, 0x00, 0x08, 1, 2, 4]);
        assert_eq!(hub::cmd_set_deep_sleep(0, 300), [0x00, 0x00, 0x02, 0x03, 0x00, 0x07, 1, 0x01, 0x2C]);
        assert_eq!(hub::cmd_set_angle_tune(0, -10)[7] as i8, -10);
    }

    #[test]
    fn sb_v1_protocol_checksum_dpi_polling_and_battery_roundtrip() {
        let bat_cmd = sb_v1::build_cmd(sb_v1::CMD_GET_BATTERY);
        assert_eq!(bat_cmd[0], 0x08);
        assert_eq!(bat_cmd[1], 0x04);
        assert!(sb_v1::verify_checksum(&bat_cmd));

        let mut bat_resp = [0u8; 17];
        bat_resp[0] = 0x08;
        bat_resp[1] = sb_v1::CMD_GET_BATTERY;
        bat_resp[6] = 73;
        bat_resp[7] = 1;
        bat_resp[16] = sb_v1::checksum(&bat_resp);
        assert!(sb_v1::verify_checksum(&bat_resp));
        assert_eq!(sb_v1::decode_battery(&bat_resp), Some((73, true)));

        for &hz in &[125u16, 250, 500, 1000, 2000, 4000] {
            assert_eq!(sb_v1::code_to_polling_hz(sb_v1::polling_hz_to_code(hz)), hz);
        }

        for &(dx, dy) in &[(50u16, 50u16), (400, 400), (1600, 1800), (26000, 26000)] {
            let rec = sb_v1::encode_dpi_stage(dx, dy);
            assert_eq!(sb_v1::decode_dpi_stage(&rec), Some((dx, dy)));
        }
    }

    #[test]
    fn sinowealth_protocol_config_and_battery_roundtrip() {
        let snap = PwnageSettingsSnapshot {
            dpi_stages: vec![(400, 400), (800, 800), (1600, 1600), (3200, 3200)],
            active_dpi_index: 2,
            polling_hz: 1000,
            lod_mm_x10: 20,
            debounce_ms: 8,
            active_profile: 1,
            ..Default::default()
        };
        let encoded = sinowealth::encode_config(&[0u8; 64], &snap, 16000);
        assert_eq!(encoded[0], sinowealth::RID_CONFIG);
        let decoded = sinowealth::decode_config(&encoded, 16000).expect("decode sinowealth config");
        assert_eq!(decoded.dpi_stages, snap.dpi_stages);
        assert_eq!(decoded.active_dpi_index, 2);
        assert_eq!(decoded.polling_hz, 1000);
        assert_eq!(decoded.lod_mm_x10, 20);
        assert_eq!(decoded.debounce_ms, 8);
        assert_eq!(decoded.active_profile, 1);

        // Wireless PAW3335 battery decode
        assert_eq!(
            sinowealth::decode_battery(&[sinowealth::RID_SETTINGS, 1, 65, 0]),
            Some((65, true))
        );
        assert_eq!(
            sinowealth::decode_battery(&[sinowealth::RID_SETTINGS, 0, 100, 0]),
            Some((100, false))
        );

        // Wired-only models flagged properly
        let wired_only_kinds: HashSet<&str> = PWNAGE_NATIVE_DEVICES
            .iter()
            .filter(|e| e.is_wired_only)
            .map(|e| e.device_kind)
            .collect();
        assert_eq!(wired_only_kinds.len(), 4);
        assert!(wired_only_kinds.contains("pwnage-ultra-custom-wired-ergo"));
        assert!(wired_only_kinds.contains("pwnage-ultra-custom-wired-symm"));
        assert!(wired_only_kinds.contains("pwnage-ultra-custom-wired-symm-2"));
        assert!(wired_only_kinds.contains("pwnage-altier"));
    }
}
