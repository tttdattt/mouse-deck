//! Native USB HID protocol driver for ASUS ROG gaming mice (39 models across 2015–2026).
//!
//! Primary-source wire specifications verified directly from:
//! - Live official ASUS Gear Link WebHID portal (`gearlink.asus.com`: `hid-whitelist.json`,
//!   per-PID `manifest.json`, and device protocol JS chunks for 0x1DB0 / 0x1C69 / 0x1C8F / 0x1ACE / 0x1AD0)
//! - Official Windows driver `ROG_Armoury_v30044.zip` (`ACDeviceList.ini`)
//! - OSS references: `seerge/g-helper` (`AsusMouse.cs`, `PeripheralsProvider.cs`), `libratbag` (`driver-asus.c`),
//!   and `OpenRGB` (`AsusAuraMouseController`, `AsusAuraMouseGen1Controller`).
//!
//! Two protocol families on VID `0x0B05` (ASUSTek Computer, Inc.):
//! 1. **Unified ASUS ROG 64-byte HID (`AsusRogFamily::Unified64`)** — 38 models (2015–2026):
//!    - Control collection on Usage Page `0xFF00`/`0xFF01`/`0xFF02` (Usage `0x0001`),
//!      64-byte Output/Input Report (`0x12` read, `0x51` write, `0x50` profile switch/save).
//!    - Direct USB / dedicated 2.4GHz RF uses Report ID `0x00` (on `mi_00`, or `mi_02` for legacy Gladius II / Pugio / Strix Impact).
//!    - **ROG Omni Receiver (`0x1ACE`)** queries paired device PIDs on `mi_02&col01` with `[0x01, 0xA0, 0x00, 0x00]`
//!      and talks to the paired mouse on `mi_02&col03` with Report ID `0x03` (plus AC09 Polling Rate Booster query `[0x03, 0x7D, 0x20, 0x02]`).
//!    - **ROG SpeedNova 8K Gen I (`0x1AD0`)** talks on `mi_02&col03` with Report ID `0x03` and disambiguates
//!      `ROG Harpe II Extreme Edition 20` vs `ROG Harpe II Ace` via USB Product Name string.
//!    - **ROG SpeedNova 8K Gen II** (2026 65K models) uses dedicated per-model RF PIDs (`0x1DBF`, `0x1E32`, `0x1E4B`, `0x1E4F`, `0x1E52`, `0x1DE0`).
//! 2. **Gen1 9-byte Feature Report (`AsusRogFamily::Gen1Feature0C`)** — 1 model (`ROG Spatha` 1st gen, `0x181C`/`0x1824`):
//!    - Usage Page `0x0008`, Interface 1, 9-byte Feature Report ID `0x0C` (`0xC4`/`0xDF` commands).
//!
//! Non-mouse devices on VID `0x0B05` (TUF Gaming / ProArt / TX mice, ROG keyboards, headsets,
//! gamepads, Balteus mousepads, laptop N-KEY & AURA LED controllers) are strictly excluded.

use crate::hid_protocol::ConnectionMode;
use hidapi::{HidApi, HidDevice};
use std::thread;
use std::time::Duration;

pub const ASUS_ROG_VID: u16 = 0x0B05;

/// Shared wireless receiver PIDs on VID 0x0B05.
pub const ASUS_OMNI_RECEIVER_PID: u16 = 0x1ACE;
pub const ASUS_OMNI_RECEIVER_BOOTLOADER_PID: u16 = 0x1ACF;
pub const ASUS_SPEEDNOVA_8K_PID: u16 = 0x1AD0;
pub const ASUS_SPEEDNOVA_8K_BOOTLOADER_PID: u16 = 0x1AD1;

/// Vendor-defined control usage pages used by ASUS ROG mice.
pub const ASUS_CONTROL_USAGE_PAGES: &[u16] = &[0xFF00, 0xFF01, 0xFF02, 0xFF13];
pub const ASUS_GEN1_USAGE_PAGE: u16 = 0x0008;

/// Non-mouse / non-ROG PIDs on VID 0x0B05 — MUST NEVER be matched as ASUS ROG gaming mice.
pub const ASUS_ROG_EXCLUDED_PIDS: &[u16] = &[
    // Non-ROG ASUS mice (TUF Gaming, ProArt, TX Gaming, general ASUS)
    0x1898, // TUF Gaming M5
    0x1910, // TUF Gaming M3
    0x1973, // ProArt Mouse MD300
    0x1A03, // TUF Gaming M4 Air
    0x1A24, // ASUS Mouse MD200
    0x1A2A, // TUF Gaming Mouse X Demon Slayer
    0x1A8D, // TX Gaming Mouse
    0x1A9B, // TUF Gaming M3 Gen II
    0x1C56, // TUF Gaming Mini WL Mouse Hatsune Miku
    0x1C57, // TUF Gaming Mini WL Mouse Hatsune Miku
    0x1CD3, // ProArt Mouse MD301 RF
    0x1CD5, // ProArt Mouse MD301 USB
    // ROG Keyboards
    0x18F8, 0x1A07, 0x1A83, 0x1A85, 0x1AAE, 0x1AAF, 0x1AB0, 0x1AB5, 0x1AB6, 0x1B3F, 0x1B40,
    0x1B42, 0x1B7E, 0x1B7F, 0x1C10, 0x1C11, 0x1C12, 0x1C24, 0x1C25, 0x1C26, 0x1C2F, 0x1C30,
    0x1C7D, 0x1CE8, 0x1CEF, 0x1D1D, 0x1D9E, 0x1DA2, 0x1DEF, 0x1DF1, 0x1E03, 0x1E05, 0x1E0A,
    0x1E0B, 0x1E0C, 0x1E3B, 0x1E3D, 0x1E3F, 0x1E41, 0x1E5B, 0x1E5C, 0x1E5D,
    // ROG Gamepads, Handhelds, Headsets, Docks, Mousepads, Laptop N-KEY & AURA LEDs
    0x1A38, 0x1ABB, 0x1ABD, 0x1ABE, 0x1B4C, 0x1C64, 0x1C91, 0x1C92, 0x1C96, 0x1D04, 0x1AFA,
    0x1B82, 0x1B84, 0x1DE5, 0x1E1B, 0x1E1D, 0x1E55, 0x1E6B, 0x1890, 0x1891, 0x1866, 0x18C6,
    0x19B6, 0x1A30, 0x1867, 0x1872, 0x18A3, 0x18A5, 0x18B8, 0x18BB, 0x18F3, 0x1939, 0x19AF,
    0x1A99,
    // Bootloaders
    ASUS_OMNI_RECEIVER_BOOTLOADER_PID,
    ASUS_SPEEDNOVA_8K_BOOTLOADER_PID,
];

/// Returns true if `(vid, pid)` is an excluded non-mouse or non-ROG device on VID 0x0B05.
pub fn is_excluded_asus_pid(vid: u16, pid: u16) -> bool {
    vid == ASUS_ROG_VID && ASUS_ROG_EXCLUDED_PIDS.contains(&pid)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AsusRogFamily {
    /// Unified 64-byte ASUS ROG HID protocol (`0x12` read / `0x51` write / `0x50` profile/save).
    Unified64,
    /// Gen1 9-byte Feature Report `0x0C` protocol (`ROG Spatha` 1st gen).
    Gen1Feature0C,
}

#[derive(Debug, Clone, Copy)]
pub struct AsusRogDeviceEntry {
    pub device_kind: &'static str,
    pub pid: u16,
    pub is_wired: bool,
    pub is_wired_only: bool,
    pub family: AsusRogFamily,
    pub interface_hint: &'static str,
    pub report_id: u8,
    pub max_dpi: u32,
    pub max_polling_hz: u16,
    pub dpi_stages: u8,
    pub double_dpi: bool,
    pub strix_profile: bool,
    pub supports_xy_dpi: bool,
    pub supports_motion_sync: bool,
    pub supports_precise_lod: bool,
    pub supports_20k_fps: bool,
}

const fn entry(
    device_kind: &'static str,
    pid: u16,
    is_wired: bool,
    is_wired_only: bool,
    interface_hint: &'static str,
    max_dpi: u32,
    max_polling_hz: u16,
) -> AsusRogDeviceEntry {
    AsusRogDeviceEntry {
        device_kind,
        pid,
        is_wired,
        is_wired_only,
        family: AsusRogFamily::Unified64,
        interface_hint,
        report_id: 0x00,
        max_dpi,
        max_polling_hz,
        dpi_stages: 4,
        double_dpi: false,
        strix_profile: false,
        supports_xy_dpi: true,
        supports_motion_sync: false,
        supports_precise_lod: false,
        supports_20k_fps: false,
    }
}

/// Static lookup table of direct USB/2.4GHz ASUS ROG mouse PIDs (all 39 models; Omni-only `0x1AD7`
/// is also resolved via `resolve_omni_mouse_kind`).
pub const ASUS_ROG_DEVICES: &[AsusRogDeviceEntry] = &[
    // --- 2026 65K Gear Link Gen II ---
    AsusRogDeviceEntry { supports_motion_sync: true, supports_precise_lod: true, supports_20k_fps: true, ..entry("asus-rog-harpe-ii-ace-mini", 0x1E2F, true, false, "mi_00", 65000, 8000) },
    AsusRogDeviceEntry { supports_motion_sync: true, supports_precise_lod: true, supports_20k_fps: true, ..entry("asus-rog-harpe-ii-ace-mini", 0x1E32, false, false, "mi_00", 65000, 8000) },
    AsusRogDeviceEntry { supports_motion_sync: true, supports_precise_lod: true, supports_20k_fps: true, ..entry("asus-rog-harpe-ii-ace-mini", 0x1E51, true, false, "mi_00", 65000, 8000) },
    AsusRogDeviceEntry { supports_motion_sync: true, supports_precise_lod: true, supports_20k_fps: true, ..entry("asus-rog-harpe-ii-ace-mini", 0x1E52, false, false, "mi_00", 65000, 8000) },

    AsusRogDeviceEntry { supports_motion_sync: true, supports_precise_lod: true, supports_20k_fps: true, ..entry("asus-rog-gladius-iv-ace-max", 0x1E4E, true, false, "mi_00", 65000, 8000) },
    AsusRogDeviceEntry { supports_motion_sync: true, supports_precise_lod: true, supports_20k_fps: true, ..entry("asus-rog-gladius-iv-ace-max", 0x1E4F, false, false, "mi_00", 65000, 8000) },

    AsusRogDeviceEntry { supports_motion_sync: true, supports_precise_lod: true, supports_20k_fps: true, ..entry("asus-rog-gladius-iv-ace", 0x1DB0, true, false, "mi_00", 65000, 8000) },
    AsusRogDeviceEntry { supports_motion_sync: true, supports_precise_lod: true, supports_20k_fps: true, ..entry("asus-rog-gladius-iv-ace", 0x1DBF, false, false, "mi_03", 65000, 8000) },

    AsusRogDeviceEntry { supports_motion_sync: true, supports_precise_lod: true, ..entry("asus-rog-spatha-x-65k", 0x1DDE, true, false, "mi_00", 65000, 1000) },
    AsusRogDeviceEntry { supports_motion_sync: true, supports_precise_lod: true, ..entry("asus-rog-spatha-x-65k", 0x1DDF, true, false, "mi_00", 65000, 1000) },
    AsusRogDeviceEntry { supports_motion_sync: true, supports_precise_lod: true, ..entry("asus-rog-spatha-x-65k", 0x1DE0, false, false, "mi_00", 65000, 1000) },
    AsusRogDeviceEntry { supports_motion_sync: true, supports_precise_lod: true, ..entry("asus-rog-spatha-x-65k", 0x1DE1, false, false, "mi_00", 65000, 1000) },

    AsusRogDeviceEntry { supports_motion_sync: true, supports_precise_lod: true, supports_20k_fps: true, ..entry("asus-rog-harpe-ii-extreme-edition-20", 0x1D7A, true, false, "mi_00", 65000, 8000) },
    AsusRogDeviceEntry { supports_motion_sync: true, supports_precise_lod: true, supports_20k_fps: true, ..entry("asus-rog-harpe-ii-extreme-edition-20", 0x1D7B, true, false, "mi_00", 65000, 8000) },
    AsusRogDeviceEntry { supports_motion_sync: true, supports_precise_lod: true, supports_20k_fps: true, ..entry("asus-rog-harpe-ii-extreme-edition-20", 0x1D7C, false, false, "mi_00", 65000, 8000) },

    // --- 2025 42K Native 8K & Core ---
    AsusRogDeviceEntry { supports_motion_sync: true, ..entry("asus-rog-harpe-ii-ace", 0x1C69, true, false, "mi_00", 42000, 8000) },
    AsusRogDeviceEntry { supports_motion_sync: true, ..entry("asus-rog-harpe-ii-ace", 0x1C6B, false, false, "mi_00", 42000, 8000) },
    AsusRogDeviceEntry { supports_motion_sync: true, ..entry("asus-rog-harpe-ii-ace", 0x1E4A, true, false, "mi_00", 42000, 8000) },
    AsusRogDeviceEntry { supports_motion_sync: true, ..entry("asus-rog-harpe-ii-ace", 0x1E4B, false, false, "mi_00", 42000, 8000) },
    AsusRogDeviceEntry { supports_motion_sync: true, ..entry("asus-rog-harpe-ii-ace", 0x1E4D, false, false, "mi_00", 42000, 8000) },

    entry("asus-rog-harpe-mini-core", 0x1C8F, true, true, "mi_00", 12000, 1000),
    entry("asus-rog-gladius-iii-core", 0x1C8D, true, true, "mi_00", 12000, 1000),

    // --- 2024–2025 42K AimPoint Pro + Omni ---
    AsusRogDeviceEntry { supports_motion_sync: true, ..entry("asus-rog-keris-ii-origin", 0x1C0C, true, false, "mi_00", 42000, 8000) },
    AsusRogDeviceEntry { supports_motion_sync: true, ..entry("asus-rog-keris-ii-origin", 0x1D4C, true, false, "mi_00", 42000, 8000) },
    AsusRogDeviceEntry { supports_motion_sync: true, ..entry("asus-rog-harpe-ace-mini", 0x1B63, true, false, "mi_00", 42000, 8000) },
    AsusRogDeviceEntry { supports_motion_sync: true, ..entry("asus-rog-harpe-ace-extreme", 0x1B67, true, false, "mi_00", 42000, 8000) },
    AsusRogDeviceEntry { supports_motion_sync: true, ..entry("asus-rog-keris-ii-ace", 0x1B16, true, false, "mi_00", 42000, 8000) },

    // --- 2022–2024 36K AimPoint & Impact III ---
    entry("asus-rog-strix-impact-iii-wireless", 0x1AD7, false, false, "mi_02&col03", 36000, 1000),
    entry("asus-rog-harpe-ace-aim-lab-edition", 0x1A92, true, false, "mi_00", 36000, 1000),
    entry("asus-rog-harpe-ace-aim-lab-edition", 0x1A94, false, false, "mi_00", 36000, 1000),
    entry("asus-rog-strix-impact-iii", 0x1A88, true, true, "mi_00", 12000, 1000),

    entry("asus-rog-gladius-iii-wireless-aimpoint", 0x1A70, true, false, "mi_00", 36000, 1000),
    entry("asus-rog-gladius-iii-wireless-aimpoint", 0x1A72, false, false, "mi_00", 36000, 1000),
    entry("asus-rog-gladius-iii-wireless-aimpoint", 0x1B0A, true, false, "mi_00", 36000, 1000),
    entry("asus-rog-gladius-iii-wireless-aimpoint", 0x1B0C, false, false, "mi_00", 36000, 1000),

    entry("asus-rog-keris-wireless-aimpoint", 0x1A66, true, false, "mi_00", 36000, 1000),
    entry("asus-rog-keris-wireless-aimpoint", 0x1A68, false, false, "mi_00", 36000, 1000),

    AsusRogDeviceEntry { double_dpi: true, ..entry("asus-rog-chakram-x-origin", 0x1A18, true, false, "mi_00", 36000, 8000) },
    AsusRogDeviceEntry { double_dpi: true, ..entry("asus-rog-chakram-x-origin", 0x1A1A, false, false, "mi_00", 36000, 1000) },
    AsusRogDeviceEntry { double_dpi: true, ..entry("asus-rog-chakram-x-origin", 0x1A1C, false, false, "mi_00", 36000, 1000) },

    entry("asus-rog-spatha-x", 0x1977, true, false, "mi_00", 19000, 1000),
    entry("asus-rog-spatha-x", 0x1979, false, false, "mi_00", 19000, 1000),

    // --- 2016–2022 Major EOL ---
    entry("asus-rog-gladius-iii-wireless", 0x197D, true, false, "mi_00", 26000, 1000),
    entry("asus-rog-gladius-iii-wireless", 0x197F, false, false, "mi_00", 26000, 1000),
    entry("asus-rog-gladius-iii", 0x197B, true, true, "mi_00", 26000, 1000),

    AsusRogDeviceEntry { double_dpi: true, ..entry("asus-rog-keris-wireless", 0x195E, true, false, "mi_00", 16000, 1000) },
    AsusRogDeviceEntry { double_dpi: true, ..entry("asus-rog-keris-wireless", 0x1960, false, false, "mi_00", 16000, 1000) },
    AsusRogDeviceEntry { double_dpi: true, ..entry("asus-rog-keris-wireless", 0x1A57, true, false, "mi_00", 16000, 1000) },
    AsusRogDeviceEntry { double_dpi: true, ..entry("asus-rog-keris-wireless", 0x1A59, false, false, "mi_00", 16000, 1000) },
    AsusRogDeviceEntry { double_dpi: true, ..entry("asus-rog-keris", 0x195C, true, true, "mi_00", 16000, 1000) },

    AsusRogDeviceEntry { double_dpi: true, strix_profile: true, ..entry("asus-rog-chakram-core", 0x1958, true, true, "mi_00", 16000, 1000) },
    AsusRogDeviceEntry { double_dpi: true, strix_profile: true, ..entry("asus-rog-chakram", 0x18E3, true, false, "mi_00", 16000, 1000) },
    AsusRogDeviceEntry { double_dpi: true, strix_profile: true, ..entry("asus-rog-chakram", 0x18E5, false, false, "mi_00", 16000, 1000) },

    entry("asus-rog-pugio-ii", 0x1906, true, false, "mi_00", 16000, 1000),
    entry("asus-rog-pugio-ii", 0x1908, false, false, "mi_00", 16000, 1000),

    entry("asus-rog-strix-impact-ii-wireless", 0x1947, true, false, "mi_00", 16000, 1000),
    entry("asus-rog-strix-impact-ii-wireless", 0x1949, false, false, "mi_00", 16000, 1000),

    entry("asus-rog-strix-impact-ii", 0x18E1, true, true, "mi_00", 6200, 1000),
    entry("asus-rog-strix-impact-ii", 0x19D2, true, true, "mi_00", 6200, 1000),
    entry("asus-rog-strix-impact-ii", 0x1956, true, true, "mi_00", 6200, 1000),
    entry("asus-rog-strix-impact-ii", 0x199F, true, true, "mi_00", 6200, 1000),

    entry("asus-rog-gladius-ii-core", 0x18DD, true, true, "mi_00", 6200, 1000),
    AsusRogDeviceEntry { strix_profile: true, ..entry("asus-rog-strix-carry", 0x18B4, false, false, "mi_01", 7200, 1000) },

    entry("asus-rog-gladius-ii-wireless", 0x189E, true, false, "mi_02", 16000, 1000),
    entry("asus-rog-gladius-ii-wireless", 0x18A0, false, false, "mi_02", 16000, 1000),

    AsusRogDeviceEntry { double_dpi: true, ..entry("asus-rog-gladius-ii-origin", 0x1877, true, true, "mi_02", 12000, 1000) },
    AsusRogDeviceEntry { double_dpi: true, ..entry("asus-rog-gladius-ii-origin", 0x18CD, true, true, "mi_02", 12000, 1000) },
    AsusRogDeviceEntry { double_dpi: true, ..entry("asus-rog-gladius-ii-origin", 0x18B1, true, true, "mi_02", 12000, 1000) },

    entry("asus-rog-gladius-ii", 0x1845, true, true, "mi_02", 12000, 1000),
    entry("asus-rog-pugio", 0x1846, true, true, "mi_02", 7200, 1000),
    AsusRogDeviceEntry { dpi_stages: 2, supports_xy_dpi: false, ..entry("asus-rog-strix-impact", 0x1847, true, true, "mi_02", 5000, 1000) },
    AsusRogDeviceEntry { dpi_stages: 2, supports_xy_dpi: false, ..entry("asus-rog-strix-evolve", 0x185B, true, true, "mi_00", 7200, 1000) },

    // --- 2016 Gen1 Feature Report 0x0C (ROG Spatha 1st Gen) ---
    AsusRogDeviceEntry {
        family: AsusRogFamily::Gen1Feature0C,
        report_id: 0x0C,
        supports_xy_dpi: false,
        ..entry("asus-rog-spatha", 0x181C, true, false, "mi_01", 8200, 2000)
    },
    AsusRogDeviceEntry {
        family: AsusRogFamily::Gen1Feature0C,
        report_id: 0x0C,
        supports_xy_dpi: false,
        ..entry("asus-rog-spatha", 0x1824, false, false, "mi_01", 8200, 1000)
    },

    // --- 2015 libratbag-verified ---
    AsusRogDeviceEntry { supports_xy_dpi: false, ..entry("asus-rog-gx860-buzzard", 0x1816, true, true, "mi_00", 8200, 1000) },
];

/// Map a logical paired mouse PID returned by the ROG Omni Receiver (`0x1ACE`) pair-list query
/// `[0x01, 0xA0, 0x00, 0x00]` to its MOUSE DECK `deviceKind`.
pub fn resolve_omni_mouse_kind(logical_pid: u16) -> Option<&'static str> {
    match logical_pid {
        0x1A68 | 0x1A6A => Some("asus-rog-keris-wireless-aimpoint"),
        0x1A72 => Some("asus-rog-gladius-iii-wireless-aimpoint"),
        0x1A94 => Some("asus-rog-harpe-ace-aim-lab-edition"),
        0x1AD7 => Some("asus-rog-strix-impact-iii-wireless"),
        0x1B18 | 0x1B1A => Some("asus-rog-keris-ii-ace"),
        0x1B65 => Some("asus-rog-harpe-ace-mini"),
        0x1B68 | 0x1B69 => Some("asus-rog-harpe-ace-extreme"),
        0x1C0E | 0x1D4E => Some("asus-rog-keris-ii-origin"),
        _ => None,
    }
}

/// Parse the 64-byte response from Omni Receiver `[0x01, 0xA0, 0x00, 0x00]` and return the first
/// paired mouse's `(logical_pid, device_kind)`.
pub fn parse_omni_pair_list_response(resp: &[u8]) -> Option<(u16, &'static str)> {
    let mut off = 5usize;
    while off + 3 < resp.len() {
        let pid = u16::from_le_bytes([resp[off], resp[off + 1]]);
        if pid == 0 {
            break;
        }
        if let Some(kind) = resolve_omni_mouse_kind(pid) {
            return Some((pid, kind));
        }
        off += 4;
    }
    None
}

/// Disambiguate ROG SpeedNova 8K Receiver (`0x1AD0`) using its USB product string.
/// Returns `None` for generic receiver strings so we never guess Extreme vs Ace.
pub fn resolve_speednova_8k_kind(product_name: &str) -> Option<&'static str> {
    let upper = product_name.to_ascii_uppercase();
    if upper.contains("EXTREME") {
        Some("asus-rog-harpe-ii-extreme-edition-20")
    } else if upper.contains("ACE") {
        Some("asus-rog-harpe-ii-ace")
    } else {
        None
    }
}

/// Lookup direct PID entry (with optional product-name disambiguation for shared Chakram X / X Origin PIDs).
pub fn lookup_direct_pid(pid: u16, product_name: &str) -> Option<AsusRogDeviceEntry> {
    if is_excluded_asus_pid(ASUS_ROG_VID, pid) {
        return None;
    }
    if pid == 0x1A18 || pid == 0x1A1A {
        let upper = product_name.to_ascii_uppercase();
        if upper.contains("ORIGIN") {
            return ASUS_ROG_DEVICES.iter().copied().find(|d| d.pid == pid);
        } else if upper.contains("CHAKRAM X") {
            let mut e = ASUS_ROG_DEVICES.iter().copied().find(|d| d.pid == pid)?;
            e.device_kind = "asus-rog-chakram-x";
            return Some(e);
        } else {
            return None;
        }
    }
    ASUS_ROG_DEVICES.iter().copied().find(|d| d.pid == pid)
}

/// Returns true if `(vid, pid)` is a known ASUS ROG mouse or shared ROG mouse receiver.
pub fn is_asus_rog_mouse_pid(vid: u16, pid: u16) -> bool {
    if vid != ASUS_ROG_VID || is_excluded_asus_pid(vid, pid) {
        return false;
    }
    pid == ASUS_OMNI_RECEIVER_PID
        || pid == ASUS_SPEEDNOVA_8K_PID
        || ASUS_ROG_DEVICES.iter().any(|d| d.pid == pid)
}

/// Unified 64-byte ASUS ROG HID wire codec (`0x12` read / `0x51` write / `0x50` profile & save).
pub mod unified {
    pub const PACKET_LEN: usize = 65; // [report_id, payload[0..64]]

    pub const CMD_READ: u8 = 0x12;
    pub const CMD_PROFILE: u8 = 0x50;
    pub const CMD_WRITE: u8 = 0x51;

    pub const SUB_INFO: u8 = 0x00;
    pub const SUB_LED_READ: u8 = 0x03;
    pub const SUB_PERF_READ: u8 = 0x04;
    pub const SUB_BUTTON_READ: u8 = 0x05;
    pub const SUB_CALIB_READ: u8 = 0x06;
    pub const SUB_BATTERY: u8 = 0x07;

    pub const SUB_BUTTON_WRITE: u8 = 0x21;
    pub const SUB_LED_WRITE: u8 = 0x28;
    pub const SUB_PERF_WRITE: u8 = 0x31;
    pub const SUB_CALIB_WRITE: u8 = 0x35;
    pub const SUB_POWER_WRITE: u8 = 0x37;

    pub fn build_packet(report_id: u8, bytes: &[u8]) -> [u8; PACKET_LEN] {
        let mut buf = [0u8; PACKET_LEN];
        buf[0] = report_id;
        let n = bytes.len().min(PACKET_LEN - 1);
        buf[1..1 + n].copy_from_slice(&bytes[..n]);
        buf
    }

    /// Returns true if the response indicates ASUS error/sleep (`0xFF 0xAA`).
    pub fn is_error_response(resp: &[u8]) -> bool {
        (resp.len() >= 2 && resp[0] == 0xFF && resp[1] == 0xAA)
            || (resp.len() >= 3 && resp[1] == 0xFF && resp[2] == 0xAA)
    }

    /// Strip optional leading report ID so byte 0 is always the command byte (`0x12`/`0x51`/`0x50`).
    pub fn payload_slice(resp: &[u8], expected_cmd: u8) -> Option<&[u8]> {
        if resp.len() >= 4 && resp[0] == expected_cmd {
            Some(resp)
        } else if resp.len() >= 5 && resp[1] == expected_cmd {
            Some(&resp[1..])
        } else {
            None
        }
    }

    // --- Read command builders ---
    pub fn cmd_get_device_info(rid: u8) -> [u8; PACKET_LEN] {
        build_packet(rid, &[CMD_READ, SUB_INFO])
    }

    pub fn cmd_get_battery(rid: u8) -> [u8; PACKET_LEN] {
        build_packet(rid, &[CMD_READ, SUB_BATTERY])
    }

    pub fn cmd_get_performance(rid: u8) -> [u8; PACKET_LEN] {
        build_packet(rid, &[CMD_READ, SUB_PERF_READ, 0x00])
    }

    pub fn cmd_get_split_xy_dpi(rid: u8) -> [u8; PACKET_LEN] {
        build_packet(rid, &[CMD_READ, SUB_PERF_READ, 0x02])
    }

    pub fn cmd_get_motion_sync(rid: u8) -> [u8; PACKET_LEN] {
        build_packet(rid, &[CMD_READ, SUB_PERF_READ, 0x04])
    }

    pub fn cmd_get_sensor_mode_fps(rid: u8) -> [u8; PACKET_LEN] {
        build_packet(rid, &[CMD_READ, SUB_PERF_READ, 0x05])
    }

    pub fn cmd_get_calibration_lod(rid: u8) -> [u8; PACKET_LEN] {
        build_packet(rid, &[CMD_READ, SUB_CALIB_READ, 0x01])
    }

    pub fn cmd_omni_pair_list() -> [u8; PACKET_LEN] {
        build_packet(0x01, &[0xA0, 0x00, 0x00])
    }

    pub fn cmd_omni_booster_check() -> [u8; PACKET_LEN] {
        build_packet(0x03, &[0x7D, 0x20, 0x02])
    }

    // --- Encoders / Decoders ---
    pub fn encode_dpi(dpi: u32, step: u32, double_dpi: bool) -> u16 {
        let effective = if double_dpi { dpi / 2 } else { dpi };
        let s = step.max(50);
        (effective / s).saturating_sub(1).min(u16::MAX as u32) as u16
    }

    pub fn decode_dpi(raw: u16, step: u32, double_dpi: bool) -> u32 {
        let base = (raw as u32 + 1) * step.max(50);
        if double_dpi { base * 2 } else { base }
    }

    pub fn polling_hz_to_code(hz: u16) -> u8 {
        match hz {
            0..=187 => 0,     // 125 Hz
            188..=375 => 1,   // 250 Hz
            376..=750 => 2,   // 500 Hz
            751..=1500 => 3,  // 1000 Hz
            1501..=3000 => 4, // 2000 Hz
            3001..=6000 => 5, // 4000 Hz
            _ => 6,           // 8000 Hz
        }
    }

    pub fn code_to_polling_hz(code: u8) -> u16 {
        match code & 0x0F {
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

    pub fn debounce_ms_to_code(ms: u8) -> u8 {
        if ms <= 4 {
            0
        } else {
            ((ms.saturating_sub(4) + 2) / 4).min(7)
        }
    }

    pub fn code_to_debounce_ms(code: u8) -> u8 {
        ((code.min(7)) + 1) * 4
    }

    pub fn sleep_secs_to_code(secs: u16) -> u8 {
        match secs {
            0 => 0xFF, // Never
            1..=90 => 0,    // 1 min
            91..=150 => 1,  // 2 min
            151..=240 => 2, // 3 min
            241..=450 => 3, // 5 min
            _ => 4,         // 10 min
        }
    }

    pub fn code_to_sleep_secs(code: u8) -> u16 {
        match code {
            0 => 60,
            1 => 120,
            2 => 180,
            3 => 300,
            4 => 600,
            0xFF => 0,
            _ => 180,
        }
    }

    /// Decode `[0x12, 0x07]` battery/power response -> `(battery_pct, is_charging, sleep_secs, low_batt_warn_pct)`.
    pub fn decode_battery(resp: &[u8]) -> Option<(u8, bool, u16, u8)> {
        if is_error_response(resp) {
            return None;
        }
        let p = payload_slice(resp, CMD_READ)?;
        if p.len() < 10 || p[1] != SUB_BATTERY {
            return None;
        }
        let pct = p[4].min(100);
        let sleep_secs = code_to_sleep_secs(p[5]);
        let low_warn = p[6];
        let is_charging = p[9] > 0;
        Some((pct, is_charging, sleep_secs, low_warn))
    }

    #[derive(Debug, Clone, Default, PartialEq, Eq)]
    pub struct PerformanceDecoded {
        pub dpi_stages: Vec<(u32, u32)>,
        pub polling_hz: u16,
        pub debounce_ms: u8,
        pub angle_snap: bool,
        pub angle_tune_deg: i16,
    }

    /// Decode `[0x12, 0x04, 0x00]` performance response.
    pub fn decode_performance(
        resp: &[u8],
        stage_count: u8,
        double_dpi: bool,
    ) -> Option<PerformanceDecoded> {
        if is_error_response(resp) {
            return None;
        }
        let p = payload_slice(resp, CMD_READ)?;
        if p.len() < 18 || p[1] != SUB_PERF_READ {
            return None;
        }
        let n = (stage_count as usize).clamp(1, 4);
        let mut stages = Vec::with_capacity(n);
        for i in 0..n {
            let off = 4 + i * 2;
            let raw = u16::from_le_bytes([p[off], p[off + 1]]);
            let d = decode_dpi(raw, 50, double_dpi);
            stages.push((d, d));
        }
        let field_base = 4 + n * 2;
        let poll_word = u16::from_le_bytes([p[field_base], p[field_base + 1]]);
        let debounce_raw = p[field_base + 2];
        let angle_snap = p.get(field_base + 4).copied().unwrap_or(0) != 0;
        let angle_tune_deg = if p.len() >= field_base + 8 {
            i16::from_le_bytes([p[field_base + 6], p[field_base + 7]])
        } else {
            0
        };
        Some(PerformanceDecoded {
            dpi_stages: stages,
            polling_hz: code_to_polling_hz((poll_word & 0x000F) as u8),
            debounce_ms: code_to_debounce_ms(debounce_raw),
            angle_snap,
            angle_tune_deg,
        })
    }

    // --- Write command builders ---
    pub fn cmd_set_dpi_stage(
        rid: u8,
        stage_index_0: u8,
        dpi: u32,
        double_dpi: bool,
        rgb: Option<[u8; 3]>,
    ) -> [u8; PACKET_LEN] {
        let encoded = encode_dpi(dpi, 50, double_dpi);
        let [lo, hi] = encoded.to_le_bytes();
        let [r, g, b] = rgb.unwrap_or([0xFF, 0x00, 0x29]);
        build_packet(
            rid,
            &[CMD_WRITE, SUB_PERF_WRITE, stage_index_0.min(3), 0x00, lo, hi, r, g, b],
        )
    }

    pub fn cmd_set_dpi_stage_count(rid: u8, count: u8) -> [u8; PACKET_LEN] {
        build_packet(rid, &[CMD_WRITE, SUB_PERF_WRITE, 0x0A, 0x00, count.clamp(1, 4)])
    }

    pub fn cmd_set_active_dpi_stage(rid: u8, stage_1_based: u8) -> [u8; PACKET_LEN] {
        build_packet(rid, &[CMD_WRITE, SUB_PERF_WRITE, 0x09, 0x00, stage_1_based.clamp(1, 4)])
    }

    pub fn cmd_set_polling_rate(rid: u8, hz: u16) -> [u8; PACKET_LEN] {
        build_packet(
            rid,
            &[CMD_WRITE, SUB_PERF_WRITE, 0x04, 0x00, polling_hz_to_code(hz), 0x00],
        )
    }

    pub fn cmd_set_debounce(rid: u8, ms: u8) -> [u8; PACKET_LEN] {
        build_packet(
            rid,
            &[CMD_WRITE, SUB_PERF_WRITE, 0x05, 0x00, debounce_ms_to_code(ms), 0x00],
        )
    }

    pub fn cmd_set_angle_snapping(rid: u8, enabled: bool) -> [u8; PACKET_LEN] {
        build_packet(
            rid,
            &[CMD_WRITE, SUB_PERF_WRITE, 0x06, 0x00, if enabled { 1 } else { 0 }],
        )
    }

    pub fn cmd_set_angle_tuning(rid: u8, degrees: i16) -> [u8; PACKET_LEN] {
        let [lo, hi] = degrees.clamp(-30, 30).to_le_bytes();
        build_packet(rid, &[CMD_WRITE, SUB_PERF_WRITE, 0x0B, 0x00, lo, hi])
    }

    pub fn cmd_set_motion_sync(rid: u8, enabled: bool) -> [u8; PACKET_LEN] {
        build_packet(
            rid,
            &[CMD_WRITE, SUB_PERF_WRITE, 0x12, 0x00, if enabled { 1 } else { 0 }],
        )
    }

    pub fn cmd_set_lod_legacy(rid: u8, high: bool) -> [u8; PACKET_LEN] {
        build_packet(
            rid,
            &[CMD_WRITE, SUB_CALIB_WRITE, 0xFF, 0x00, 0xFF, if high { 1 } else { 0 }],
        )
    }

    pub fn cmd_set_lod_precision(
        rid: u8,
        lod_mode: u8,
        normal_lod: u8,
        asym_lift: u8,
        asym_drop: u8,
        manual_lod: u8,
    ) -> [u8; PACKET_LEN] {
        build_packet(
            rid,
            &[
                CMD_WRITE,
                SUB_CALIB_WRITE,
                0x01,
                0x00,
                lod_mode,
                normal_lod,
                asym_lift,
                asym_drop,
                0x00,
                manual_lod,
            ],
        )
    }

    pub fn cmd_set_sleep_and_low_batt(
        rid: u8,
        sleep_secs: u16,
        low_batt_warn_pct: u8,
    ) -> [u8; PACKET_LEN] {
        build_packet(
            rid,
            &[
                CMD_WRITE,
                SUB_POWER_WRITE,
                0x00,
                0x00,
                sleep_secs_to_code(sleep_secs),
                0x00,
                low_batt_warn_pct.clamp(0, 50),
            ],
        )
    }

    pub fn cmd_set_button(
        rid: u8,
        src_code: u8,
        dst_code: u8,
        dst_type: u8,
    ) -> [u8; PACKET_LEN] {
        build_packet(
            rid,
            &[CMD_WRITE, SUB_BUTTON_WRITE, 0x00, 0x00, src_code, 0x01, dst_code, dst_type],
        )
    }

    pub fn cmd_switch_profile(rid: u8, profile_0_based: u8) -> [u8; PACKET_LEN] {
        build_packet(rid, &[CMD_PROFILE, 0x02, profile_0_based])
    }

    pub fn cmd_save_profile(rid: u8) -> [u8; PACKET_LEN] {
        build_packet(rid, &[CMD_PROFILE, 0x03])
    }
}

/// Gen1 9-byte Feature Report `0x0C` codec for `ROG Spatha` 1st gen (`0x181C`/`0x1824`).
pub mod gen1 {
    pub const REPORT_LEN: usize = 9;
    pub const REPORT_ID: u8 = 0x0C;

    pub fn cmd_get_version(is_wireless: bool) -> [u8; REPORT_LEN] {
        [REPORT_ID, 0xC4, 0x08, if is_wireless { 0x02 } else { 0x00 }, 0, 0, 0, 0, 0]
    }

    pub fn cmd_get_active_profile() -> [u8; REPORT_LEN] {
        [REPORT_ID, 0xDF, 0x19, 0, 0, 0, 0, 0, 0]
    }

    pub fn cmd_send_update(key: u8, value: u8) -> [u8; REPORT_LEN] {
        [REPORT_ID, 0xC4, 0x0F, 0x00, key, value, 0, 0, 0]
    }
}

#[derive(Debug, Clone)]
pub struct DetectedAsusRogDevice {
    pub device_kind: &'static str,
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub family: AsusRogFamily,
    pub report_id: u8,
    pub is_wired_only: bool,
    pub max_dpi: u32,
    pub max_polling_hz: u16,
    pub dpi_stages: u8,
    pub double_dpi: bool,
    pub strix_profile: bool,
    pub supports_motion_sync: bool,
    pub supports_precise_lod: bool,
    pub has_polling_booster: bool,
    pub product_name: String,
    pub hid_path: String,
}

#[derive(Debug, Clone, Default)]
pub struct AsusRogSettingsSnapshot {
    pub active_profile: u8,
    pub active_dpi_index: u8,
    pub dpi_stages: Vec<(u32, u32)>,
    pub polling_hz: u16,
    pub debounce_ms: u8,
    pub lod_mm_x10: u8,
    pub angle_snap: bool,
    pub angle_tune_deg: i16,
    pub motion_sync: bool,
    pub sensor_20k_fps: bool,
    pub sleep_secs: u16,
    pub low_battery_warn_pct: u8,
    pub battery_percent: Option<u8>,
    pub is_charging: bool,
    pub firmware_version: Option<String>,
}

fn path_to_lower(raw: &std::ffi::CStr) -> String {
    raw.to_string_lossy().to_ascii_lowercase()
}

fn is_control_usage_page(usage_page: u16, family: AsusRogFamily) -> bool {
    match family {
        AsusRogFamily::Unified64 => ASUS_CONTROL_USAGE_PAGES.contains(&usage_page),
        AsusRogFamily::Gen1Feature0C => usage_page == ASUS_GEN1_USAGE_PAGE,
    }
}

fn omni_instance_key(path_lower: &str) -> String {
    let parts: Vec<&str> = path_lower.split('#').collect();
    if parts.len() < 3 {
        return path_lower.to_string();
    }
    match parts[2].rfind('&') {
        Some(cut) if cut > 0 => parts[2][..cut].to_string(),
        _ => parts[2].to_string(),
    }
}

/// Enumerate all connected ASUS ROG gaming mice (direct USB, dedicated 2.4GHz, Omni Receiver 0x1ACE,
/// and SpeedNova 8K Receiver 0x1AD0).
pub fn enumerate_asus_rog_devices(api: &HidApi) -> Vec<DetectedAsusRogDevice> {
    let mut out = Vec::new();
    let infos: Vec<_> = api
        .device_list()
        .filter(|d| d.vendor_id() == ASUS_ROG_VID && !is_excluded_asus_pid(d.vendor_id(), d.product_id()))
        .collect();

    // 1. Handle ROG Omni Receiver (0x1ACE): query mi_02&col01 -> pair list -> match mi_02&col03
    let omni_ctrl: Vec<_> = infos
        .iter()
        .filter(|d| d.product_id() == ASUS_OMNI_RECEIVER_PID && path_to_lower(d.path()).contains("mi_02&col01"))
        .collect();
    let omni_mouse_eps: Vec<_> = infos
        .iter()
        .filter(|d| d.product_id() == ASUS_OMNI_RECEIVER_PID && path_to_lower(d.path()).contains("mi_02&col03"))
        .collect();

    for ctrl in omni_ctrl {
        let ctrl_inst = omni_instance_key(&path_to_lower(ctrl.path()));
        let Some(mouse_ep) = omni_mouse_eps
            .iter()
            .find(|ep| omni_instance_key(&path_to_lower(ep.path())) == ctrl_inst)
        else {
            continue;
        };
        let Ok(dev) = api.open_path(ctrl.path()) else {
            continue;
        };
        let _ = dev.write(&unified::cmd_omni_pair_list());
        let mut resp = [0u8; 65];
        if let Ok(n) = dev.read_timeout(&mut resp, 200) {
            if n >= 8 {
                let slice = if resp[0] == 0x01 { &resp[..n] } else { &resp[..n] };
                if let Some((_logical_pid, kind)) = parse_omni_pair_list_response(slice) {
                    let mut booster = false;
                    if let Ok(mdev) = api.open_path(mouse_ep.path()) {
                        let _ = mdev.write(&unified::cmd_omni_booster_check());
                        let mut bresp = [0u8; 65];
                        if let Ok(bn) = mdev.read_timeout(&mut bresp, 150) {
                            if bn >= 6 && bresp[5] == 0x01 {
                                booster = true;
                            }
                        }
                    }
                    let base_entry = ASUS_ROG_DEVICES.iter().find(|e| e.device_kind == kind);
                    out.push(DetectedAsusRogDevice {
                        device_kind: kind,
                        vid: ASUS_ROG_VID,
                        pid: ASUS_OMNI_RECEIVER_PID,
                        connection_mode: ConnectionMode::Wireless24G,
                        family: AsusRogFamily::Unified64,
                        report_id: 0x03,
                        is_wired_only: false,
                        max_dpi: base_entry.map(|e| e.max_dpi).unwrap_or(36000),
                        max_polling_hz: if booster { 8000 } else { 1000 },
                        dpi_stages: 4,
                        double_dpi: base_entry.map(|e| e.double_dpi).unwrap_or(false),
                        strix_profile: base_entry.map(|e| e.strix_profile).unwrap_or(false),
                        supports_motion_sync: base_entry.map(|e| e.supports_motion_sync).unwrap_or(false),
                        supports_precise_lod: base_entry.map(|e| e.supports_precise_lod).unwrap_or(false),
                        has_polling_booster: booster,
                        product_name: mouse_ep.product_string().unwrap_or("ROG Omni Receiver").to_string(),
                        hid_path: mouse_ep.path().to_string_lossy().to_string(),
                    });
                }
            }
        }
    }

    // 2. Handle SpeedNova 8K Gen I Receiver (0x1AD0)
    for d in &infos {
        if d.product_id() == ASUS_SPEEDNOVA_8K_PID {
            let pl = path_to_lower(d.path());
            if pl.contains("mi_02&col03") || is_control_usage_page(d.usage_page(), AsusRogFamily::Unified64) {
                let pname = d.product_string().unwrap_or("ROG SpeedNova 8K Receiver").to_string();
                let Some(kind) = resolve_speednova_8k_kind(&pname) else {
                    continue;
                };
                if !out.iter().any(|x| x.device_kind == kind && x.pid == ASUS_SPEEDNOVA_8K_PID) {
                    let is_ext = kind == "asus-rog-harpe-ii-extreme-edition-20";
                    out.push(DetectedAsusRogDevice {
                        device_kind: kind,
                        vid: ASUS_ROG_VID,
                        pid: ASUS_SPEEDNOVA_8K_PID,
                        connection_mode: ConnectionMode::Wireless24G,
                        family: AsusRogFamily::Unified64,
                        report_id: 0x03,
                        is_wired_only: false,
                        max_dpi: if is_ext { 65000 } else { 42000 },
                        max_polling_hz: 8000,
                        dpi_stages: 4,
                        double_dpi: false,
                        strix_profile: false,
                        supports_motion_sync: true,
                        supports_precise_lod: is_ext,
                        has_polling_booster: false,
                        product_name: pname,
                        hid_path: d.path().to_string_lossy().to_string(),
                    });
                }
            }
        }
    }

    // 3. Handle Direct USB / Dedicated 2.4GHz PIDs
    for d in &infos {
        let pid = d.product_id();
        if pid == ASUS_OMNI_RECEIVER_PID || pid == ASUS_SPEEDNOVA_8K_PID {
            continue;
        }
        let pname = d.product_string().unwrap_or("").to_string();
        let Some(e) = lookup_direct_pid(pid, &pname) else {
            continue;
        };
        let pl = path_to_lower(d.path());
        let usage_ok = is_control_usage_page(d.usage_page(), e.family);
        let iface_ok = e.interface_hint.is_empty() || pl.contains(e.interface_hint);
        if !usage_ok && !iface_ok {
            continue;
        }
        if out.iter().any(|x| x.device_kind == e.device_kind && x.pid == pid) {
            continue;
        }
        out.push(DetectedAsusRogDevice {
            device_kind: e.device_kind,
            vid: ASUS_ROG_VID,
            pid,
            connection_mode: if e.is_wired {
                ConnectionMode::Wired
            } else {
                ConnectionMode::Wireless24G
            },
            family: e.family,
            report_id: e.report_id,
            is_wired_only: e.is_wired_only,
            max_dpi: e.max_dpi,
            max_polling_hz: e.max_polling_hz,
            dpi_stages: e.dpi_stages,
            double_dpi: e.double_dpi,
            strix_profile: e.strix_profile,
            supports_motion_sync: e.supports_motion_sync,
            supports_precise_lod: e.supports_precise_lod,
            has_polling_booster: false,
            product_name: pname,
            hid_path: d.path().to_string_lossy().to_string(),
        });
    }

    out
}

pub struct AsusRogHidConnection {
    pub info: DetectedAsusRogDevice,
    device: HidDevice,
}

impl AsusRogHidConnection {
    pub fn open(api: &HidApi, info: DetectedAsusRogDevice) -> Result<Self, String> {
        let cpath = std::ffi::CString::new(info.hid_path.as_str())
            .map_err(|e| format!("Invalid ASUS ROG HID path: {e}"))?;
        let device = api
            .open_path(&cpath)
            .map_err(|e| format!("Failed to open ASUS ROG HID device ({}): {e}", info.device_kind))?;
        Ok(Self { info, device })
    }

    fn drain(&self) {
        let mut tmp = [0u8; 65];
        for _ in 0..4 {
            match self.device.read_timeout(&mut tmp, 2) {
                Ok(n) if n > 0 => continue,
                _ => break,
            }
        }
    }

    fn unified_xfer(
        &self,
        cmd: &[u8; unified::PACKET_LEN],
        expected_cmd: u8,
        expected_sub: u8,
    ) -> Result<Vec<u8>, String> {
        self.drain();
        self.device
            .write(cmd)
            .map_err(|e| format!("ASUS ROG HID write failed: {e}"))?;
        let mut rx = [0u8; 65];
        for _ in 0..6 {
            match self.device.read_timeout(&mut rx, 80) {
                Ok(n) if n >= 4 => {
                    let slice = &rx[..n];
                    if unified::is_error_response(slice) {
                        return Err("ASUS ROG device asleep or command unsupported (0xFF 0xAA)".to_string());
                    }
                    if let Some(p) = unified::payload_slice(slice, expected_cmd) {
                        if p.len() >= 2 && p[1] == expected_sub {
                            return Ok(slice.to_vec());
                        }
                    }
                }
                _ => {}
            }
        }
        Err("ASUS ROG HID response timeout".to_string())
    }

    fn unified_write(&self, cmd: &[u8; unified::PACKET_LEN]) -> Result<(), String> {
        self.device
            .write(cmd)
            .map_err(|e| format!("ASUS ROG HID write failed: {e}"))?;
        thread::sleep(Duration::from_millis(8));
        Ok(())
    }

    pub fn read_battery(&self) -> Result<(u8, bool), String> {
        if self.info.is_wired_only {
            return Err("Wired-only ASUS ROG mouse has no battery".to_string());
        }
        match self.info.family {
            AsusRogFamily::Unified64 => {
                let resp = self.unified_xfer(
                    &unified::cmd_get_battery(self.info.report_id),
                    unified::CMD_READ,
                    unified::SUB_BATTERY,
                )?;
                let (pct, chg, _, _) = unified::decode_battery(&resp)
                    .ok_or_else(|| "Failed to decode ASUS ROG battery response".to_string())?;
                Ok((pct, chg))
            }
            AsusRogFamily::Gen1Feature0C => {
                Err("ROG Spatha Gen1 battery is reported via charging dock telemetry".to_string())
            }
        }
    }

    pub fn read_settings(&self) -> Result<AsusRogSettingsSnapshot, String> {
        let mut snap = AsusRogSettingsSnapshot::default();
        match self.info.family {
            AsusRogFamily::Unified64 => {
                let rid = self.info.report_id;
                if let Ok(resp) = self.unified_xfer(
                    &unified::cmd_get_device_info(rid),
                    unified::CMD_READ,
                    unified::SUB_INFO,
                ) {
                    if let Some(p) = unified::payload_slice(&resp, unified::CMD_READ) {
                        let prof_idx = if self.info.strix_profile { 9 } else { 10 };
                        if p.len() > prof_idx {
                            snap.active_profile = p[prof_idx];
                        }
                        if p.len() > 11 && p[11] > 0 {
                            snap.active_dpi_index = p[11].saturating_sub(1);
                        }
                        if p.len() > 15 {
                            snap.firmware_version = Some(format!("{}.{}.{}", p[15], p[14], p[13]));
                        }
                    }
                }
                if let Ok(resp) = self.unified_xfer(
                    &unified::cmd_get_performance(rid),
                    unified::CMD_READ,
                    unified::SUB_PERF_READ,
                ) {
                    if let Some(perf) =
                        unified::decode_performance(&resp, self.info.dpi_stages, self.info.double_dpi)
                    {
                        snap.dpi_stages = perf.dpi_stages;
                        snap.polling_hz = perf.polling_hz;
                        snap.debounce_ms = perf.debounce_ms;
                        snap.angle_snap = perf.angle_snap;
                        snap.angle_tune_deg = perf.angle_tune_deg;
                    }
                }
                if self.info.supports_motion_sync {
                    if let Ok(resp) = self.unified_xfer(
                        &unified::cmd_get_motion_sync(rid),
                        unified::CMD_READ,
                        unified::SUB_PERF_READ,
                    ) {
                        if let Some(p) = unified::payload_slice(&resp, unified::CMD_READ) {
                            if p.len() >= 5 {
                                snap.motion_sync = p[4] == 1;
                            }
                        }
                    }
                }
                if !self.info.is_wired_only {
                    if let Ok(resp) = self.unified_xfer(
                        &unified::cmd_get_battery(rid),
                        unified::CMD_READ,
                        unified::SUB_BATTERY,
                    ) {
                        if let Some((pct, chg, sleep_secs, low_warn)) = unified::decode_battery(&resp) {
                            snap.battery_percent = Some(pct);
                            snap.is_charging = chg;
                            snap.sleep_secs = sleep_secs;
                            snap.low_battery_warn_pct = low_warn;
                        }
                    }
                }
                Ok(snap)
            }
            AsusRogFamily::Gen1Feature0C => {
                let is_wl = self.info.connection_mode == ConnectionMode::Wireless24G;
                let mut ver_req = gen1::cmd_get_version(is_wl);
                if self.device.send_feature_report(&ver_req).is_ok() {
                    ver_req = [gen1::REPORT_ID, 0, 0, 0, 0, 0, 0, 0, 0];
                    if self.device.get_feature_report(&mut ver_req).is_ok() {
                        snap.firmware_version = Some(format!("1.{}", ver_req[3]));
                    }
                }
                snap.polling_hz = if is_wl { 1000 } else { 2000 };
                Ok(snap)
            }
        }
    }

    pub fn write_settings(&self, snap: &AsusRogSettingsSnapshot) -> Result<(), String> {
        match self.info.family {
            AsusRogFamily::Unified64 => {
                let rid = self.info.report_id;
                if !snap.dpi_stages.is_empty() {
                    let count = snap.dpi_stages.len().min(self.info.dpi_stages as usize) as u8;
                    let _ = self.unified_write(&unified::cmd_set_dpi_stage_count(rid, count));
                    for (idx, &(dx, _dy)) in snap.dpi_stages.iter().take(count as usize).enumerate() {
                        self.unified_write(&unified::cmd_set_dpi_stage(
                            rid,
                            idx as u8,
                            dx,
                            self.info.double_dpi,
                            None,
                        ))?;
                    }
                    let _ = self.unified_write(&unified::cmd_set_active_dpi_stage(
                        rid,
                        snap.active_dpi_index + 1,
                    ));
                }
                if snap.polling_hz > 0 {
                    self.unified_write(&unified::cmd_set_polling_rate(rid, snap.polling_hz))?;
                }
                if snap.debounce_ms > 0 {
                    let _ = self.unified_write(&unified::cmd_set_debounce(rid, snap.debounce_ms));
                }
                let _ = self.unified_write(&unified::cmd_set_angle_snapping(rid, snap.angle_snap));
                let _ = self.unified_write(&unified::cmd_set_angle_tuning(rid, snap.angle_tune_deg));
                if self.info.supports_motion_sync {
                    let _ = self.unified_write(&unified::cmd_set_motion_sync(rid, snap.motion_sync));
                }
                if snap.lod_mm_x10 > 0 {
                    if self.info.supports_precise_lod {
                        let step = snap.lod_mm_x10.saturating_sub(7).min(10);
                        let _ = self.unified_write(&unified::cmd_set_lod_precision(
                            rid, 0, step, step, step, step,
                        ));
                    } else {
                        let _ = self.unified_write(&unified::cmd_set_lod_legacy(
                            rid,
                            snap.lod_mm_x10 >= 15,
                        ));
                    }
                }
                if !self.info.is_wired_only {
                    let _ = self.unified_write(&unified::cmd_set_sleep_and_low_batt(
                        rid,
                        snap.sleep_secs,
                        snap.low_battery_warn_pct,
                    ));
                }
                let _ = self.unified_write(&unified::cmd_save_profile(rid));
                Ok(())
            }
            AsusRogFamily::Gen1Feature0C => {
                let req = gen1::cmd_send_update(0x00, snap.active_profile);
                self.device
                    .send_feature_report(&req)
                    .map_err(|e| format!("ROG Spatha Gen1 feature write failed: {e}"))?;
                Ok(())
            }
        }
    }
}

/// Convenience helper for background battery monitor: probe battery for a specific ASUS ROG kind.
pub fn probe_asus_rog_battery(api: &HidApi, device_kind: &str) -> Option<(u8, bool)> {
    let dev_info = enumerate_asus_rog_devices(api)
        .into_iter()
        .find(|d| d.device_kind == device_kind && !d.is_wired_only)?;
    let conn = AsusRogHidConnection::open(api, dev_info).ok()?;
    conn.read_battery().ok()
}

impl AsusRogHidConnection {
    /// Connects to a specific ASUS ROG `device_kind`, optionally preferring Wired vs Wireless24G.
    pub fn connect_for_kind(
        device_kind: &str,
        preferred_mode: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        let api = HidApi::new().map_err(|e| format!("Failed to initialize HidApi: {e}"))?;
        let mut candidates: Vec<DetectedAsusRogDevice> = enumerate_asus_rog_devices(&api)
            .into_iter()
            .filter(|d| d.device_kind == device_kind)
            .collect();
        if candidates.is_empty() {
            return Err(format!("ASUS ROG device not connected: {device_kind}"));
        }
        candidates.sort_by_key(|d| {
            let mode_rank = match preferred_mode {
                Some(pref) if d.connection_mode == pref => 0u8,
                Some(_) => 1u8,
                None => match d.connection_mode {
                    ConnectionMode::Wired => 0u8,
                    ConnectionMode::Wireless24G => 1u8,
                    ConnectionMode::Bluetooth => 2u8,
                },
            };
            let omni_rank = if d.pid == ASUS_OMNI_RECEIVER_PID { 1u8 } else { 0u8 };
            (mode_rank, omni_rank)
        });
        let mut last_err = format!("Failed to open ASUS ROG device: {device_kind}");
        for info in candidates {
            match Self::open(&api, info) {
                Ok(conn) => return Ok(conn),
                Err(e) => last_err = e,
            }
        }
        Err(last_err)
    }

    /// Probes battery for a specific ASUS ROG `device_kind` in the format expected by
    /// `commands.rs` and `collection.rs`: `Some((is_charging, battery_percent, mode, voltage_mv))`.
    pub fn probe_battery_for_kind(
        device_kind: &str,
    ) -> Option<(bool, u8, ConnectionMode, Option<u16>)> {
        let api = HidApi::new().ok()?;
        let dev_info = enumerate_asus_rog_devices(&api)
            .into_iter()
            .find(|d| d.device_kind == device_kind && !d.is_wired_only)?;
        let mode = dev_info.connection_mode;
        let conn = Self::open(&api, dev_info).ok()?;
        let (pct, is_charging) = conn.read_battery().ok()?;
        Some((is_charging, pct, mode, None))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn no_excluded_pid_in_rog_mouse_table() {
        for d in ASUS_ROG_DEVICES {
            assert!(
                !is_excluded_asus_pid(ASUS_ROG_VID, d.pid),
                "ASUS ROG mouse {} (0x{:04X}) collides with excluded non-mouse PID!",
                d.device_kind,
                d.pid
            );
        }
        assert!(is_excluded_asus_pid(ASUS_ROG_VID, 0x1A83)); // ROG Azoth keyboard
        assert!(is_excluded_asus_pid(ASUS_ROG_VID, 0x1910)); // TUF M3
        assert!(is_excluded_asus_pid(ASUS_ROG_VID, 0x1CD3)); // ProArt MD301
        assert!(!is_asus_rog_mouse_pid(ASUS_ROG_VID, 0x1A83));
        assert!(is_asus_rog_mouse_pid(ASUS_ROG_VID, 0x1E2F));
        assert!(is_asus_rog_mouse_pid(ASUS_ROG_VID, ASUS_OMNI_RECEIVER_PID));
        assert!(is_asus_rog_mouse_pid(ASUS_ROG_VID, ASUS_SPEEDNOVA_8K_PID));
    }

    #[test]
    fn covers_all_39_rog_models() {
        let mut kinds: HashSet<&str> = ASUS_ROG_DEVICES.iter().map(|d| d.device_kind).collect();
        // Chakram X shares 0x1A18/0x1A1A with Chakram X Origin and is disambiguated by product name
        let cx = lookup_direct_pid(0x1A18, "ROG Chakram X").expect("Chakram X must resolve");
        kinds.insert(cx.device_kind);
        assert_eq!(kinds.len(), 39, "Expected 39 distinct ASUS ROG models, got {}", kinds.len());
    }

    #[test]
    fn omni_pair_list_skips_keyboard_and_resolves_mouse() {
        let mut resp = [0u8; 64];
        // Slot 0 @ offset 5: ROG Azoth keyboard (0x1A85 LE)
        resp[5] = 0x85;
        resp[6] = 0x1A;
        // Slot 1 @ offset 9: ROG Harpe Ace Mini (0x1B65 LE)
        resp[9] = 0x65;
        resp[10] = 0x1B;
        assert_eq!(
            parse_omni_pair_list_response(&resp),
            Some((0x1B65, "asus-rog-harpe-ace-mini"))
        );
    }

    #[test]
    fn speednova_8k_disambiguation() {
        assert_eq!(
            resolve_speednova_8k_kind("ROG HARPE II EXTREME EDITION 20"),
            Some("asus-rog-harpe-ii-extreme-edition-20")
        );
        assert_eq!(
            resolve_speednova_8k_kind("ROG HARPE II ACE"),
            Some("asus-rog-harpe-ii-ace")
        );
        assert_eq!(
            resolve_speednova_8k_kind("ROG SPEEDNOVA 8K RECEIVER"),
            None
        );
    }

    #[test]
    fn dpi_polling_debounce_sleep_roundtrip() {
        assert_eq!(unified::encode_dpi(400, 50, false), 7);
        assert_eq!(unified::encode_dpi(800, 50, false), 15);
        assert_eq!(unified::encode_dpi(1600, 50, false), 31);
        assert_eq!(unified::decode_dpi(31, 50, false), 1600);
        // DOUBLE_DPI quirk
        assert_eq!(unified::encode_dpi(1600, 50, true), 15);
        assert_eq!(unified::decode_dpi(15, 50, true), 1600);

        for hz in [125u16, 250, 500, 1000, 2000, 4000, 8000] {
            assert_eq!(unified::code_to_polling_hz(unified::polling_hz_to_code(hz)), hz);
        }
        for ms in [4u8, 8, 12, 16, 20, 24, 28, 32] {
            assert_eq!(unified::code_to_debounce_ms(unified::debounce_ms_to_code(ms)), ms);
        }
        for secs in [0u16, 60, 120, 180, 300, 600] {
            assert_eq!(unified::code_to_sleep_secs(unified::sleep_secs_to_code(secs)), secs);
        }
    }

    #[test]
    fn battery_and_performance_decode() {
        // With report ID 0x03 prefix
        let mut batt = [0u8; 65];
        batt[0] = 0x03;
        batt[1] = 0x12;
        batt[2] = 0x07;
        batt[5] = 84; // 84%
        batt[6] = 2;  // 3 min
        batt[7] = 15; // 15% low batt warn
        batt[10] = 1; // charging
        assert_eq!(unified::decode_battery(&batt), Some((84, true, 180, 15)));

        // Error response 0xFF 0xAA
        let err = [0x03, 0xFF, 0xAA, 0x00, 0x00];
        assert!(unified::is_error_response(&err));
        assert_eq!(unified::decode_battery(&err), None);

        // Performance response (no report ID prefix)
        let mut perf = [0u8; 64];
        perf[0] = 0x12;
        perf[1] = 0x04;
        perf[4..6].copy_from_slice(&7u16.to_le_bytes());   // 400 DPI
        perf[6..8].copy_from_slice(&15u16.to_le_bytes());  // 800 DPI
        perf[8..10].copy_from_slice(&31u16.to_le_bytes()); // 1600 DPI
        perf[10..12].copy_from_slice(&63u16.to_le_bytes()); // 3200 DPI
        perf[12..14].copy_from_slice(&6u16.to_le_bytes()); // 8000 Hz
        perf[14] = 2; // 12ms
        perf[16] = 1; // angle snap ON
        perf[18..20].copy_from_slice(&(-5i16).to_le_bytes()); // -5 deg
        let dec = unified::decode_performance(&perf, 4, false).expect("perf decode");
        assert_eq!(dec.dpi_stages, vec![(400, 400), (800, 800), (1600, 1600), (3200, 3200)]);
        assert_eq!(dec.polling_hz, 8000);
        assert_eq!(dec.debounce_ms, 12);
        assert!(dec.angle_snap);
        assert_eq!(dec.angle_tune_deg, -5);
    }

    #[test]
    fn gen1_spatha_packets() {
        assert_eq!(gen1::cmd_get_version(true)[0..4], [0x0C, 0xC4, 0x08, 0x02]);
        assert_eq!(gen1::cmd_get_version(false)[0..4], [0x0C, 0xC4, 0x08, 0x00]);
        assert_eq!(gen1::cmd_send_update(0x10, 0x01)[0..6], [0x0C, 0xC4, 0x0F, 0x00, 0x10, 0x01]);
    }
}
