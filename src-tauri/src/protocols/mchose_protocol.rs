//! MCHOSE Native HID Protocol Driver (5 Verified Dialects, 44 Models).
//!
//! Primary sources verified from MCHOSE official M-HUB WebHID (`mchose.com.cn`),
//! `/gmouse/`, `/g7max/assets/useDevices-AlCna605.js`, unpacked Windows driver
//! `A5_AX5_Pro_ProMax_Drive_Ver2066.exe`, and open-source HID traces:
//!
//! 1. **Classic (`mchose_classic`)** — VIDs `0x5253`, `0x3837`, `0x0BDA`, `0x41E4`,
//!    Usage Page `0xFF01`, Usage `0x0001`. Feature Reports `0x11` (20B) & `0x12` (64B)
//!    with every payload byte XORed with `0xFF`.
//! 2. **V3 (`mchose_v3`)** — VID `0x3837`, Usage Page `0xFF01`, Usage `0x0001`.
//!    Output/Input Report ID `0x4D` (64B total) with XOR checksum at `[8 + len]`.
//! 3. **GMouse (`mchose_gmouse`)** — VIDs `0x3837` (`0x4012`/`0x4013`/`0x4042`/`0x1008`,
//!    `0x418C`/`0x4245`) & `0xA8A4`/`0xA8A5` (`0x2255` — guarded by `"MCHOSE"` product name).
//!    Usage Page `0xFF01`, unnumbered 64B Interrupt OUT (`0x55`) / IN (`0xAA`).
//! 4. **G7Max (`mchose_g7max`)** — VID `0x41E4` (`0x1204`/`0x1001`/`0x1003`),
//!    Usage Page `0xFF00`. Feature Report ID `0x03`, 63B body with
//!    `checksum = 255 - ((3 + sum(body[0..62])) % 256)` at index 62.
//! 5. **Legacy2023 (`mchose_legacy_2023`)** — VID `0x2023`, Usage Page `0xFFFF`.
//!    Feature Report ID `0x00` (64B payload `[0, 0, route, len, page, cmd, data...]`),
//!    reply status `0xA1` OK.

use hidapi::{HidApi, HidDevice};
use std::thread;
use std::time::Duration;

use crate::protocols::hid_protocol::ConnectionMode;

pub const MCHOSE_VID_3837: u16 = 0x3837;
pub const MCHOSE_VID_5253: u16 = 0x5253;
pub const MCHOSE_VID_0BDA: u16 = 0x0BDA;
pub const MCHOSE_VID_41E4: u16 = 0x41E4;
pub const MCHOSE_VID_2023: u16 = 0x2023;
pub const MCHOSE_VID_A8A4: u16 = 0xA8A4;
pub const MCHOSE_VID_A8A5: u16 = 0xA8A5;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MchoseDialect {
    Classic,
    V3,
    GMouse,
    G7Max,
    Legacy2023,
}

#[derive(Debug, Clone, Copy)]
pub struct MchoseDeviceEntry {
    pub device_kind: &'static str,
    pub vid: u16,
    pub pid: u16,
    pub is_wired: bool,
    pub dialect: MchoseDialect,
    pub is_50k_lod: bool,
    pub require_mchose_name: bool,
}

/// Verified non-mouse MCHOSE USB PIDs (keyboards, headsets, charging dock).
/// Must NEVER be opened or matched as a mouse.
pub fn is_blacklisted_non_mouse_pid(vid: u16, pid: u16) -> bool {
    match vid {
        MCHOSE_VID_3837 => matches!(
            pid,
            // Keyboards (note 0x1015 sits right between V3 mouse dongles 0x1014 and 0x1016!)
            0x1015 | 0x200E | 0x2020 | 0x300D | 0x3016 | 0x3033
            // Headsets
            | 0x6008 | 0x600A | 0x600D | 0x6011 | 0x6013 | 0x6044 | 0x6045
            // Charging dock
            | 0x1012
        ),
        MCHOSE_VID_41E4 => matches!(
            pid,
            // Keyboards & headset
            0x2001 | 0x2004 | 0x2201 | 0x3402
        ),
        _ => false,
    }
}

/// Complete table of all 44 MCHOSE mouse models and their verified USB (VID, PID) pairs.
pub const MCHOSE_DEVICES: &[MchoseDeviceEntry] = &[
    MchoseDeviceEntry { device_kind: "mchose-a5-ultra", vid: 0x0BDA, pid: 0x2B67, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-ultra", vid: 0x0BDA, pid: 0x4762, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-ultra", vid: 0x3837, pid: 0x100C, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-v2-ultra", vid: 0x41E4, pid: 0x1101, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-v2-ultra", vid: 0x41E4, pid: 0x1102, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-v2-ultra", vid: 0x3837, pid: 0x100C, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-v3", vid: 0x3837, pid: 0x4022, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-v3", vid: 0x3837, pid: 0x100A, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-v3", vid: 0x3837, pid: 0x100B, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-ax5-v2", vid: 0x3837, pid: 0x4010, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-ax5-v2", vid: 0x5253, pid: 0x00A1, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-ax5-v2", vid: 0x3837, pid: 0x1021, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-ax5-v2", vid: 0x5253, pid: 0x1020, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7", vid: 0x5253, pid: 0x0070, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7", vid: 0x5253, pid: 0x1021, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7", vid: 0x5253, pid: 0x1020, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-pro", vid: 0x5253, pid: 0x0010, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-pro", vid: 0x5253, pid: 0x1021, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-pro", vid: 0x5253, pid: 0x1020, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-ultra", vid: 0x5253, pid: 0x0011, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-ultra", vid: 0x5253, pid: 0x1021, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-ultra", vid: 0x5253, pid: 0x1020, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-ultra-re", vid: 0x3837, pid: 0x4110, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-ultra-re", vid: 0x3837, pid: 0x1021, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-ultra-re", vid: 0x5253, pid: 0x1020, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v2-pro", vid: 0x3837, pid: 0x4018, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v2-pro", vid: 0x3837, pid: 0x4023, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v2-pro", vid: 0x3837, pid: 0x100A, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v2-pro", vid: 0x3837, pid: 0x100B, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v2-pro", vid: 0x3837, pid: 0x1020, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v2-ultra", vid: 0x3837, pid: 0x4019, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v2-ultra", vid: 0x3837, pid: 0x4021, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v2-ultra", vid: 0x3837, pid: 0x100A, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v2-ultra", vid: 0x3837, pid: 0x100B, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v2-ultra", vid: 0x3837, pid: 0x1020, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7x-ultra", vid: 0x3837, pid: 0x4011, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7x-ultra", vid: 0x3837, pid: 0x100A, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7x-ultra", vid: 0x3837, pid: 0x1009, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-l7", vid: 0x5253, pid: 0x00C0, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-l7", vid: 0x5253, pid: 0x1021, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-l7", vid: 0x5253, pid: 0x1020, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-l7-pro", vid: 0x5253, pid: 0x00B0, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-l7-pro", vid: 0x5253, pid: 0x1021, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-l7-pro", vid: 0x5253, pid: 0x1020, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-l7-ultra", vid: 0x5253, pid: 0x00B1, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-l7-ultra", vid: 0x5253, pid: 0x1021, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-l7-ultra", vid: 0x5253, pid: 0x1020, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-l7-pro-plus", vid: 0x3837, pid: 0x4015, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-l7-pro-plus", vid: 0x3837, pid: 0x1021, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-l7-pro-plus", vid: 0x5253, pid: 0x1020, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-l7-ultra-plus", vid: 0x3837, pid: 0x4016, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-l7-ultra-plus", vid: 0x3837, pid: 0x1021, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-l7-ultra-plus", vid: 0x5253, pid: 0x1020, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-m7", vid: 0x5253, pid: 0x0020, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-m7", vid: 0x5253, pid: 0x1021, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-m7", vid: 0x5253, pid: 0x1020, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-m7-pro", vid: 0x5253, pid: 0x0030, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-m7-pro", vid: 0x5253, pid: 0x1021, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-m7-pro", vid: 0x5253, pid: 0x1020, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-m7-ultra", vid: 0x5253, pid: 0x0031, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-m7-ultra", vid: 0x5253, pid: 0x1021, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-m7-ultra", vid: 0x5253, pid: 0x1020, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k7-ultra", vid: 0x3837, pid: 0x4150, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k7-ultra", vid: 0x3837, pid: 0x1001, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k7-ultra", vid: 0x3837, pid: 0x1021, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k7-ultra", vid: 0x5253, pid: 0x1020, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g3-ultra", vid: 0x0BDA, pid: 0x4762, is_wired: true, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g3-ultra", vid: 0x0BDA, pid: 0x4762, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g3-ultra", vid: 0x5253, pid: 0x1020, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g3-ultra", vid: 0x3837, pid: 0x100C, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-v3-pro", vid: 0x3837, pid: 0x4035, is_wired: true, dialect: MchoseDialect::V3, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-v3-pro", vid: 0x3837, pid: 0x1014, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-v3-pro", vid: 0x3837, pid: 0x1018, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-v3-ultra-plus", vid: 0x3837, pid: 0x4034, is_wired: true, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-v3-ultra-plus", vid: 0x3837, pid: 0x4026, is_wired: true, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-v3-ultra-plus", vid: 0x3837, pid: 0x1014, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-v3-ultra-plus", vid: 0x3837, pid: 0x1018, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v3", vid: 0x3837, pid: 0x4030, is_wired: true, dialect: MchoseDialect::V3, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v3", vid: 0x3837, pid: 0x1014, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v3", vid: 0x3837, pid: 0x1018, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v3-pro", vid: 0x3837, pid: 0x4031, is_wired: true, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v3-pro", vid: 0x3837, pid: 0x4032, is_wired: true, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v3-pro", vid: 0x3837, pid: 0x1014, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v3-pro", vid: 0x3837, pid: 0x1018, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v3-ultra-plus", vid: 0x3837, pid: 0x4033, is_wired: true, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v3-ultra-plus", vid: 0x3837, pid: 0x403D, is_wired: true, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v3-ultra-plus", vid: 0x3837, pid: 0x403A, is_wired: true, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v3-ultra-plus", vid: 0x3837, pid: 0x1014, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a7-v3-ultra-plus", vid: 0x3837, pid: 0x1018, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k7-v2-pro", vid: 0x3837, pid: 0x403B, is_wired: true, dialect: MchoseDialect::V3, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k7-v2-pro", vid: 0x3837, pid: 0x1014, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k7-v2-pro", vid: 0x3837, pid: 0x1018, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k7-v2-pro-plus", vid: 0x3837, pid: 0x4027, is_wired: true, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k7-v2-pro-plus", vid: 0x3837, pid: 0x1014, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k7-v2-pro-plus", vid: 0x3837, pid: 0x1018, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k7-v2-ultra-plus", vid: 0x3837, pid: 0x4028, is_wired: true, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k7-v2-ultra-plus", vid: 0x3837, pid: 0x403C, is_wired: true, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k7-v2-ultra-plus", vid: 0x3837, pid: 0x1014, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k7-v2-ultra-plus", vid: 0x3837, pid: 0x1018, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k5-pro", vid: 0x3837, pid: 0x4037, is_wired: true, dialect: MchoseDialect::V3, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k5-pro", vid: 0x3837, pid: 0x1014, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k5-pro", vid: 0x3837, pid: 0x1018, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k5-ultra", vid: 0x3837, pid: 0x4038, is_wired: true, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k5-ultra", vid: 0x3837, pid: 0x1014, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-k5-ultra", vid: 0x3837, pid: 0x1018, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-v7", vid: 0x3837, pid: 0x402A, is_wired: true, dialect: MchoseDialect::V3, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-v7", vid: 0x3837, pid: 0x1016, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-v7-pro", vid: 0x3837, pid: 0x403E, is_wired: true, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-v7-pro", vid: 0x3837, pid: 0x101D, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: true, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g3-v3", vid: 0x3837, pid: 0x4029, is_wired: true, dialect: MchoseDialect::V3, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g3-v3", vid: 0x3837, pid: 0x101D, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g3-v3", vid: 0x3837, pid: 0x1016, is_wired: false, dialect: MchoseDialect::V3, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g3-a", vid: 0x3837, pid: 0x4012, is_wired: true, dialect: MchoseDialect::GMouse, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g3-a", vid: 0x3837, pid: 0x4013, is_wired: true, dialect: MchoseDialect::GMouse, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g3-a", vid: 0x3837, pid: 0x4042, is_wired: true, dialect: MchoseDialect::GMouse, is_50k_lod: false, require_mchose_name: true },
    MchoseDeviceEntry { device_kind: "mchose-g3-a", vid: 0x3837, pid: 0x1008, is_wired: false, dialect: MchoseDialect::GMouse, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g3-v2", vid: 0x3837, pid: 0x418C, is_wired: true, dialect: MchoseDialect::GMouse, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g3-v2", vid: 0x3837, pid: 0x4245, is_wired: false, dialect: MchoseDialect::GMouse, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g3-v2-pro", vid: 0x3837, pid: 0x418C, is_wired: true, dialect: MchoseDialect::GMouse, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g3-v2-pro", vid: 0x3837, pid: 0x4245, is_wired: false, dialect: MchoseDialect::GMouse, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g7", vid: 0xA8A4, pid: 0x2255, is_wired: true, dialect: MchoseDialect::GMouse, is_50k_lod: false, require_mchose_name: true },
    MchoseDeviceEntry { device_kind: "mchose-g7", vid: 0xA8A5, pid: 0x2255, is_wired: false, dialect: MchoseDialect::GMouse, is_50k_lod: false, require_mchose_name: true },
    MchoseDeviceEntry { device_kind: "mchose-g7-pro", vid: 0x41E4, pid: 0x1204, is_wired: true, dialect: MchoseDialect::G7Max, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g7-pro", vid: 0x41E4, pid: 0x1001, is_wired: false, dialect: MchoseDialect::G7Max, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g7-pro", vid: 0x41E4, pid: 0x1003, is_wired: false, dialect: MchoseDialect::G7Max, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g7-max", vid: 0x41E4, pid: 0x1204, is_wired: true, dialect: MchoseDialect::G7Max, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g7-max", vid: 0x41E4, pid: 0x1001, is_wired: false, dialect: MchoseDialect::G7Max, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-g7-max", vid: 0x41E4, pid: 0x1003, is_wired: false, dialect: MchoseDialect::G7Max, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-pro", vid: 0x2023, pid: 0xF017, is_wired: true, dialect: MchoseDialect::Legacy2023, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-pro", vid: 0x2023, pid: 0xF013, is_wired: false, dialect: MchoseDialect::Legacy2023, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-pro", vid: 0x2023, pid: 0xF015, is_wired: false, dialect: MchoseDialect::Legacy2023, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-pro-max", vid: 0x2023, pid: 0xF019, is_wired: true, dialect: MchoseDialect::Legacy2023, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-pro-max", vid: 0x2023, pid: 0xF018, is_wired: false, dialect: MchoseDialect::Legacy2023, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-pro-max", vid: 0x2023, pid: 0xF013, is_wired: false, dialect: MchoseDialect::Legacy2023, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-a5-pro-max", vid: 0x2023, pid: 0xF015, is_wired: false, dialect: MchoseDialect::Legacy2023, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-ax5-pro", vid: 0x2023, pid: 0xF026, is_wired: true, dialect: MchoseDialect::Legacy2023, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-ax5-pro", vid: 0x2023, pid: 0xF024, is_wired: false, dialect: MchoseDialect::Legacy2023, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-ax5-pro", vid: 0x2023, pid: 0xF023, is_wired: false, dialect: MchoseDialect::Legacy2023, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-ax5-pro-max", vid: 0x2023, pid: 0xF022, is_wired: true, dialect: MchoseDialect::Legacy2023, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-ax5-pro-max", vid: 0x2023, pid: 0xF024, is_wired: false, dialect: MchoseDialect::Legacy2023, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-ax5-pro-max", vid: 0x2023, pid: 0xF021, is_wired: false, dialect: MchoseDialect::Legacy2023, is_50k_lod: false, require_mchose_name: false },
    MchoseDeviceEntry { device_kind: "mchose-ax5-pro-max", vid: 0x0BDA, pid: 0x4762, is_wired: false, dialect: MchoseDialect::Classic, is_50k_lod: false, require_mchose_name: false },
];

#[derive(Debug, Clone)]
pub struct MchoseDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
    pub dialect: MchoseDialect,
    pub is_50k_lod: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MchoseSettingsSnapshot {
    pub dpi_stages: Vec<(u16, u16)>,
    pub active_dpi_index: u8,
    pub polling_hz: u16,
    pub lod_mm_x10: u8,
    pub debounce_ms: u8,
    pub sleep_secs: u16,
    pub motion_sync: bool,
    pub angle_snap: bool,
    pub ripple_control: bool,
    pub angle_tune_deg: i8,
    pub hyper_mode: bool,
    pub active_profile: u8,
    pub battery_percent: Option<u8>,
    pub is_charging: bool,
}

impl Default for MchoseSettingsSnapshot {
    fn default() -> Self {
        Self {
            dpi_stages: vec![(400, 400), (800, 800), (1600, 1600), (3200, 3200)],
            active_dpi_index: 1,
            polling_hz: 1000,
            lod_mm_x10: 10,
            debounce_ms: 4,
            sleep_secs: 180,
            motion_sync: false,
            angle_snap: false,
            ripple_control: false,
            angle_tune_deg: 0,
            hyper_mode: false,
            active_profile: 0,
            battery_percent: None,
            is_charging: false,
        }
    }
}

pub struct MchoseHidClient {
    device: HidDevice,
    pub info: MchoseDeviceInfo,
}

pub fn is_mchose_device_kind(kind: &str) -> bool {
    crate::mouse_specs::get_spec_for_device(kind).protocol == "mchose"
}

/// Checks if a USB product string belongs to MCHOSE (required on shared `0xA8A4/0xA8A5:0x2255`).
pub fn is_mchose_product_name(product_name: Option<&str>) -> bool {
    product_name
        .map(|p| {
            let low = p.to_ascii_lowercase();
            low.contains("mchose") || low.contains("maicong")
        })
        .unwrap_or(false)
}

/// Resolves a `(vid, pid, product_name)` to a `MchoseDeviceEntry`, respecting the non-mouse
/// blacklist, the `"MCHOSE"` guard on shared `0xA8A4/0xA8A5:0x2255`, and product-name scoring
/// when multiple MCHOSE models share a dongle PID.
pub fn lookup_mchose_entry_by_vid_pid(
    vid: u16,
    pid: u16,
    product_name: Option<&str>,
) -> Option<&'static MchoseDeviceEntry> {
    if is_blacklisted_non_mouse_pid(vid, pid) {
        return None;
    }
    let candidates: Vec<&'static MchoseDeviceEntry> = MCHOSE_DEVICES
        .iter()
        .filter(|e| {
            e.vid == vid
                && e.pid == pid
                && (!e.require_mchose_name || is_mchose_product_name(product_name))
        })
        .collect();
    if candidates.is_empty() {
        return None;
    }
    if candidates.len() == 1 {
        return Some(candidates[0]);
    }
    if let Some(pname) = product_name {
        let pnorm = pname.trim().to_ascii_lowercase();
        if !pnorm.is_empty() {
            let mut best: Option<(&'static MchoseDeviceEntry, usize)> = None;
            for entry in &candidates {
                let spec = crate::mouse_specs::get_spec_for_device(entry.device_kind);
                for hint in &spec.usb_product_name_hints {
                    let h = hint.trim().to_ascii_lowercase();
                    if !h.is_empty() && pnorm.contains(&h) {
                        let score = h.len() * 10 + if h == pnorm { 1000 } else { 0 };
                        if best.map_or(true, |(_, s)| score > s) {
                            best = Some((*entry, score));
                        }
                    }
                }
                let disp = spec.display_name.to_ascii_lowercase();
                if pnorm.contains(&disp) {
                    let score = 500 + disp.len();
                    if best.map_or(true, |(_, s)| score > s) {
                        best = Some((*entry, score));
                    }
                }
            }
            if let Some((e, _)) = best {
                return Some(e);
            }
        }
    }
    None
}

pub fn matches_dialect_interface(dialect: MchoseDialect, usage_page: u16, usage: u16) -> bool {
    match dialect {
        MchoseDialect::Classic | MchoseDialect::V3 => usage_page == 0xFF01 && usage == 0x0001,
        MchoseDialect::GMouse => usage_page == 0xFF01 && (usage == 0x0001 || usage == 0x0010 || usage == 0x0002),
        MchoseDialect::G7Max => usage_page == 0xFF00,
        MchoseDialect::Legacy2023 => usage_page == 0xFFFF,
    }
}

// ============================================================================
// 1. Classic Dialect (`mchose_classic`) — Feature Reports 0x11 (20B) / 0x12 (64B), XOR 0xFF
// ============================================================================

pub mod classic {
    use super::*;

    pub const RID_SHORT: u8 = 0x11;
    pub const RID_LONG: u8 = 0x12;

    pub const CMD_GAME_MODE: u8 = 0x02;
    pub const CMD_LINK_STATUS: u8 = 0x03;
    pub const CMD_FIRMWARE: u8 = 0x04;
    pub const CMD_MOUSE_INFO_BATTERY: u8 = 0x06;
    pub const CMD_SLEEP: u8 = 0x0A;
    pub const CMD_SET_DPI: u8 = 0x40;
    pub const CMD_SET_POLLING: u8 = 0x41;
    pub const CMD_SET_SENSOR: u8 = 0x42;
    pub const CMD_SET_DEBOUNCE: u8 = 0x43;
    pub const CMD_WRITE_CONFIG: u8 = 0x57;
    pub const CMD_SET_PROFILE: u8 = 0x58;
    pub const CMD_READ_CONFIG: u8 = 0x67;

    pub const POLLING_TABLE: [u16; 6] = [125, 500, 1000, 2000, 4000, 8000];

    pub fn polling_hz_to_idx(hz: u16) -> u8 {
        match hz {
            0..=250 => 0,
            251..=750 => 1,
            751..=1500 => 2,
            1501..=3000 => 3,
            3001..=6000 => 4,
            _ => 5,
        }
    }

    pub fn idx_to_polling_hz(idx: u8) -> u16 {
        POLLING_TABLE.get(idx as usize).copied().unwrap_or(1000)
    }

    /// Encodes a Classic feature report buffer: `[rid, (cmd ^ 0xFF), (payload ^ 0xFF)...]`.
    pub fn encode_report(rid: u8, cmd: u8, payload: &[u8]) -> Vec<u8> {
        let body_len = if rid == RID_LONG { 64 } else { 20 };
        let mut buf = vec![0xFFu8; 1 + body_len];
        buf[0] = rid;
        buf[1] = cmd ^ 0xFF;
        let copy_len = payload.len().min(body_len.saturating_sub(1));
        for i in 0..copy_len {
            buf[2 + i] = payload[i] ^ 0xFF;
        }
        buf
    }

    /// Decodes a Classic feature report body (excluding report ID) by XORing every byte with `0xFF`.
    pub fn decode_body(raw_with_rid: &[u8]) -> Vec<u8> {
        let body = if raw_with_rid.first().copied() == Some(RID_SHORT)
            || raw_with_rid.first().copied() == Some(RID_LONG)
        {
            &raw_with_rid[1..]
        } else {
            raw_with_rid
        };
        body.iter().map(|&b| b ^ 0xFF).collect()
    }

    /// Parses `0x11 0x06` response body (already XOR-decoded):
    /// returns `(mouse_vid, mouse_pid, battery_pct, is_charging, is_linked)`.
    pub fn parse_info_battery(decoded: &[u8]) -> Option<(u16, u16, u8, bool, bool)> {
        if decoded.len() < 10 {
            return None;
        }
        let vid = u16::from_le_bytes([decoded[1], decoded[2]]);
        let pid = u16::from_le_bytes([decoded[3], decoded[4]]);
        let flags = decoded[5];
        let is_linked = (flags & 0x08) != 0;
        let is_charging = (flags & 0x01) != 0 || decoded[7] == 1;
        let pct = decoded[6].min(100);
        Some((vid, pid, pct, is_charging, is_linked))
    }

    /// Parses `0x12 0x67` full 64-byte config body (already XOR-decoded).
    pub fn parse_full_config(decoded: &[u8], is_wired: bool) -> Option<MchoseSettingsSnapshot> {
        if decoded.len() < 20 {
            return None;
        }
        let profile = decoded[0].min(3);
        let rate_dpi = if is_wired { decoded[1] } else { decoded[2] };
        let rate_idx = (rate_dpi >> 4) & 0x0F;
        let active_dpi_index = (rate_dpi & 0x0F).min(5);
        let polling_hz = idx_to_polling_hz(rate_idx);

        let dpi_sum = (decoded[16] as usize).clamp(1, 6);
        let mut dpi_stages = Vec::with_capacity(dpi_sum);
        for i in 0..dpi_sum {
            let x_off = 4 + i * 2;
            let dx = if x_off + 1 < decoded.len() {
                u16::from_le_bytes([decoded[x_off], decoded[x_off + 1]])
            } else {
                800
            };
            let y_off = 51 + i * 2;
            let dy = if y_off + 1 < decoded.len() {
                let raw_y = u16::from_le_bytes([decoded[y_off], decoded[y_off + 1]]);
                if raw_y >= 50 && raw_y <= 50000 { raw_y } else { dx }
            } else {
                dx
            };
            dpi_stages.push((dx.clamp(50, 50000), dy.clamp(50, 50000)));
        }

        let sensor = decoded[17];
        let lod_mm_x10 = if (sensor & 0x01) != 0 { 20 } else { 10 };
        let ripple_control = (sensor & 0x02) != 0;
        let angle_snap = (sensor & 0x04) != 0;
        let motion_sync = (sensor & 0x08) != 0;
        let hyper_mode = (sensor & 0x10) != 0;
        let debounce_ms = decoded[18].min(30);
        let sleep_min = decoded[19].max(1) as u16;
        let angle_tune_deg = if decoded.len() > 20 {
            (decoded[20] as i8).clamp(-30, 30)
        } else {
            0
        };

        Some(MchoseSettingsSnapshot {
            dpi_stages,
            active_dpi_index: active_dpi_index.min((dpi_sum.saturating_sub(1)) as u8),
            polling_hz,
            lod_mm_x10,
            debounce_ms,
            sleep_secs: sleep_min * 60,
            motion_sync,
            angle_snap,
            ripple_control,
            angle_tune_deg,
            hyper_mode,
            active_profile: profile,
            battery_percent: None,
            is_charging: false,
        })
    }

    /// Patches a decoded 64-byte config buffer with new settings (Read-Modify-Write)
    /// and returns the encoded `0x12 0x57` write report.
    pub fn build_config_rmw(base_decoded: &[u8], snap: &MchoseSettingsSnapshot, is_wired: bool) -> Vec<u8> {
        let mut cfg = vec![0u8; 63];
        let n = base_decoded.len().min(63);
        cfg[..n].copy_from_slice(&base_decoded[..n]);

        cfg[0] = snap.active_profile.min(3);
        let rate_nibble = (polling_hz_to_idx(snap.polling_hz) & 0x0F) << 4;
        let dpi_nibble = snap.active_dpi_index.min(5) & 0x0F;
        if is_wired {
            cfg[1] = rate_nibble | dpi_nibble;
        } else {
            cfg[2] = rate_nibble | dpi_nibble;
        }

        let count = snap.dpi_stages.len().clamp(1, 6);
        cfg[16] = count as u8;
        for (i, &(dx, dy)) in snap.dpi_stages.iter().take(6).enumerate() {
            let xb = dx.clamp(50, 50000).to_le_bytes();
            cfg[4 + i * 2] = xb[0];
            cfg[5 + i * 2] = xb[1];
            let yb = dy.clamp(50, 50000).to_le_bytes();
            if 51 + i * 2 + 1 < cfg.len() {
                cfg[51 + i * 2] = yb[0];
                cfg[52 + i * 2] = yb[1];
            }
        }

        let mut sensor = cfg[17] & !0x1F;
        if snap.lod_mm_x10 >= 15 {
            sensor |= 0x01;
        }
        if snap.ripple_control {
            sensor |= 0x02;
        }
        if snap.angle_snap {
            sensor |= 0x04;
        }
        if snap.motion_sync {
            sensor |= 0x08;
        }
        if snap.hyper_mode {
            sensor |= 0x10;
        }
        cfg[17] = sensor;
        cfg[18] = snap.debounce_ms.min(30);
        cfg[19] = ((snap.sleep_secs + 59) / 60).clamp(1, 60) as u8;
        cfg[20] = snap.angle_tune_deg.clamp(-30, 30) as u8;

        encode_report(RID_LONG, CMD_WRITE_CONFIG, &cfg)
    }

    pub fn feature_exchange(dev: &HidDevice, rid: u8, cmd: u8, payload: &[u8]) -> Result<Vec<u8>, String> {
        let tx = encode_report(rid, cmd, payload);
        dev.send_feature_report(&tx)
            .map_err(|e| format!("MCHOSE classic send_feature_report(0x{rid:02X}/0x{cmd:02X}) failed: {e}"))?;
        thread::sleep(Duration::from_millis(12));
        let mut rx = vec![0u8; tx.len()];
        rx[0] = rid;
        let n = dev
            .get_feature_report(&mut rx)
            .map_err(|e| format!("MCHOSE classic get_feature_report(0x{rid:02X}/0x{cmd:02X}) failed: {e}"))?;
        Ok(decode_body(&rx[..n]))
    }
}

// ============================================================================
// 2. V3 Dialect (`mchose_v3`) — Output/Input Report ID 0x4D (64B) + XOR Checksum
// ============================================================================

pub mod v3 {
    use super::*;

    pub const RID_V3: u8 = 0x4D;
    pub const CMD_GET_SETTINGS: u16 = 0x0002;
    pub const CMD_SET_SETTINGS: u16 = 0x0102;
    pub const CMD_GET_DPI: u16 = 0x0003;
    pub const CMD_SET_DPI: u16 = 0x0103;
    pub const CMD_GET_LOD_50K: u16 = 0x0009;
    pub const CMD_SET_LOD_50K: u16 = 0x0109;
    pub const CMD_GET_INFO_BATTERY: u16 = 0x0900;
    pub const CMD_GET_FIRMWARE: u16 = 0x0901;
    pub const CMD_SET_PROFILE: u16 = 0x0906;

    pub const POLLING_TABLE: [u16; 6] = [125, 500, 1000, 2000, 4000, 8000];
    pub const LOD_50K_X10: [u8; 5] = [7, 9, 12, 14, 17];

    /// V3 wire polling index skips slot 1 (250Hz):
    /// wire 0 -> 125Hz, wire 2 -> 500Hz, wire 3 -> 1000Hz, ..., wire 6 -> 8000Hz.
    pub fn wire_idx_to_polling_hz(raw: u8) -> u16 {
        let idx = if raw > 1 { raw - 1 } else { raw };
        POLLING_TABLE.get(idx as usize).copied().unwrap_or(1000)
    }

    pub fn polling_hz_to_wire_idx(hz: u16) -> u8 {
        let idx = match hz {
            0..=250 => 0,
            251..=750 => 1,
            751..=1500 => 2,
            1501..=3000 => 3,
            3001..=6000 => 4,
            _ => 5,
        };
        if idx > 0 { idx + 1 } else { idx }
    }

    pub fn lod_x10_to_50k_step(lod_x10: u8) -> u8 {
        let mut best_i = 1u8;
        let mut best_diff = u8::MAX;
        for (i, &v) in LOD_50K_X10.iter().enumerate() {
            let d = lod_x10.abs_diff(v);
            if d < best_diff {
                best_diff = d;
                best_i = i as u8;
            }
        }
        best_i
    }

    pub fn lod_50k_step_to_x10(step: u8) -> u8 {
        LOD_50K_X10.get(step as usize).copied().unwrap_or(10)
    }

    /// Builds a 64-byte V3 packet:
    /// `[0x4D, 0x01, 0x01, len, cmdLo, cmdHi, 0x00, seq, payload..., xor(bytes[2..8+len])]`.
    pub fn build_frame(cmd: u16, payload: &[u8], seq: u8) -> [u8; 64] {
        let mut buf = [0u8; 64];
        let len = payload.len().min(55);
        buf[0] = RID_V3;
        buf[1] = 0x01;
        buf[2] = 0x01;
        buf[3] = len as u8;
        buf[4] = (cmd & 0xFF) as u8;
        buf[5] = ((cmd >> 8) & 0xFF) as u8;
        buf[6] = 0x00;
        buf[7] = seq;
        buf[8..8 + len].copy_from_slice(&payload[..len]);
        let mut x = 0u8;
        for &b in &buf[2..8 + len] {
            x ^= b;
        }
        buf[8 + len] = x;
        buf
    }

    /// Validates XOR checksum and extracts `(cmd, payload)` from a 64-byte V3 response.
    pub fn parse_frame(rx: &[u8]) -> Option<(u16, Vec<u8>)> {
        if rx.len() < 9 || rx[0] != RID_V3 {
            return None;
        }
        let len = rx[3] as usize;
        if 8 + len >= rx.len() {
            return None;
        }
        let mut x = 0u8;
        for &b in &rx[2..8 + len] {
            x ^= b;
        }
        if x != rx[8 + len] {
            return None;
        }
        let cmd = u16::from_le_bytes([rx[4], rx[5]]);
        Some((cmd, rx[8..8 + len].to_vec()))
    }

    /// Parses `0x0900` info + battery payload: `(vid, pid, battery_pct, is_charging)`.
    pub fn parse_info_battery(p: &[u8]) -> Option<(u16, u16, u8, bool)> {
        if p.len() < 13 {
            return None;
        }
        let vid = u16::from_le_bytes([p[0], p[1]]);
        let pid = u16::from_le_bytes([p[2], p[3]]);
        let is_charging = p[11] != 0;
        let pct = p[12].min(100);
        Some((vid, pid, pct, is_charging))
    }

    /// Parses `0x0002` 19-byte settings payload.
    pub fn parse_settings(p: &[u8], is_wired: bool) -> Option<MchoseSettingsSnapshot> {
        if p.len() < 9 {
            return None;
        }
        let profile = p[0].min(3);
        let rate_dpi = if is_wired { p[1] } else { p[2] };
        let wire_rate = (rate_dpi >> 4) & 0x0F;
        let active_dpi_index = (rate_dpi & 0x0F).min(5);
        let polling_hz = wire_idx_to_polling_hz(wire_rate);
        let sleep_secs = (p[3].max(1) as u16) * 60;
        let sensor = p[5];
        let hyper_mode = (sensor & 0x03) >= 1;
        let ripple_control = (sensor & 0x04) != 0;
        let angle_snap = (sensor & 0x08) != 0;
        let motion_sync = (sensor & 0x10) != 0;
        let lod_bits = (sensor >> 5) & 0x03;
        let lod_mm_x10 = match lod_bits {
            0 => 7,
            1 => 10,
            _ => 20,
        };
        let angle_tune_deg = (p[6] as i8).clamp(-30, 30);
        let debounce_ms = p[7].min(30);

        Some(MchoseSettingsSnapshot {
            dpi_stages: vec![(400, 400), (800, 800), (1600, 1600), (3200, 3200)],
            active_dpi_index,
            polling_hz,
            lod_mm_x10,
            debounce_ms,
            sleep_secs,
            motion_sync,
            angle_snap,
            ripple_control,
            angle_tune_deg,
            hyper_mode,
            active_profile: profile,
            battery_percent: None,
            is_charging: false,
        })
    }

    /// Patches the 19-byte `0x0002` settings payload while preserving unknown tail bytes `[9..19]`.
    pub fn build_settings_write_payload(
        base: &[u8],
        snap: &MchoseSettingsSnapshot,
        is_wired: bool,
    ) -> Vec<u8> {
        let mut out = vec![0u8; base.len().max(19)];
        out[..base.len()].copy_from_slice(base);
        out[0] = snap.active_profile.min(3);
        let rate_nibble = (polling_hz_to_wire_idx(snap.polling_hz) & 0x0F) << 4;
        let dpi_nibble = snap.active_dpi_index.min(5) & 0x0F;
        if is_wired {
            out[1] = rate_nibble | dpi_nibble;
        } else {
            out[2] = rate_nibble | dpi_nibble;
        }
        out[3] = ((snap.sleep_secs + 59) / 60).clamp(1, 60) as u8;
        let mut sensor = out[5] & 0x80; // preserve glass bit (bit 7)
        if snap.hyper_mode {
            sensor |= 0x01;
        }
        if snap.ripple_control {
            sensor |= 0x04;
        }
        if snap.angle_snap {
            sensor |= 0x08;
        }
        if snap.motion_sync {
            sensor |= 0x10;
        }
        let lod_bits: u8 = if snap.lod_mm_x10 <= 8 {
            0
        } else if snap.lod_mm_x10 <= 14 {
            1
        } else {
            2
        };
        sensor |= (lod_bits & 0x03) << 5;
        out[5] = sensor;
        out[6] = snap.angle_tune_deg.clamp(-30, 30) as u8;
        out[7] = snap.debounce_ms.min(30);
        out[8] = snap.debounce_ms.min(30);
        out
    }

    /// Parses `0x0003` DPI table response: `[profile, axis, sum, activeIdx, hasY, 6x u16le]`.
    pub fn parse_dpi_table(p: &[u8]) -> Option<(u8, u8, bool, Vec<u16>)> {
        if p.len() < 7 {
            return None;
        }
        let sum = (p[2] as usize).clamp(1, 6);
        let active_idx = p[3].min((sum - 1) as u8);
        let has_y = p[4] != 0;
        let mut vals = Vec::with_capacity(sum);
        for i in 0..sum {
            let off = 5 + i * 2;
            if off + 1 < p.len() {
                vals.push(u16::from_le_bytes([p[off], p[off + 1]]).clamp(50, 50000));
            }
        }
        Some((sum as u8, active_idx, has_y, vals))
    }

    /// Builds `0x0103` DPI write payload — NOTE the verified V3 field order swap vs read:
    /// `[profile, axis, hasY, sum, activeIdx, 6x u16le]`.
    pub fn build_dpi_write_payload(
        profile: u8,
        axis: u8,
        has_y: bool,
        active_idx: u8,
        vals: &[u16],
    ) -> Vec<u8> {
        let sum = vals.len().clamp(1, 6);
        let mut out = vec![0u8; 5 + 12];
        out[0] = profile.min(3);
        out[1] = axis;
        out[2] = u8::from(has_y);
        out[3] = sum as u8;
        out[4] = active_idx.min((sum - 1) as u8);
        for (i, &v) in vals.iter().take(6).enumerate() {
            let b = v.clamp(50, 50000).to_le_bytes();
            out[5 + i * 2] = b[0];
            out[6 + i * 2] = b[1];
        }
        out
    }

    pub fn exchange(dev: &HidDevice, cmd: u16, payload: &[u8]) -> Result<Vec<u8>, String> {
        let frame = build_frame(cmd, payload, 0);
        dev.write(&frame)
            .map_err(|e| format!("MCHOSE V3 write(0x{cmd:04X}) failed: {e}"))?;
        let mut rx = [0u8; 64];
        for _ in 0..8 {
            let n = dev
                .read_timeout(&mut rx, 120)
                .map_err(|e| format!("MCHOSE V3 read(0x{cmd:04X}) failed: {e}"))?;
            if n == 0 {
                continue;
            }
            if let Some((rcmd, rpayload)) = parse_frame(&rx[..n]) {
                if rcmd == cmd {
                    return Ok(rpayload);
                }
            }
        }
        Err(format!("MCHOSE V3 timeout waiting for cmd 0x{cmd:04X}"))
    }
}

// ============================================================================
// 3. GMouse Dialect (`mchose_gmouse`) — 64B Interrupt OUT (0x55) / IN (0xAA)
// ============================================================================

pub mod gmouse {
    use super::*;

    pub const CMD_FW: u8 = 0x03;
    pub const CMD_GET_CONFIG: u8 = 0x0E;
    pub const CMD_SET_CONFIG: u8 = 0x0F;
    pub const CMD_GET_BATTERY: u8 = 0x30;

    pub const HDR_GET_BATTERY: [u8; 8] = [0xA5, 0x0B, 0x2E, 0x01, 0x01, 0x01, 0x00, 0x00];
    pub const HDR_GET_CONFIG: [u8; 8] = [0xA5, 0x0B, 0x30, 0x01, 0x01, 0x01, 0x00, 0x00];
    pub const HDR_SET_CONFIG: [u8; 8] = [0xAE, 0x0A, 0x30, 0x01, 0x01, 0x01, 0x00, 0x00];

    pub fn build_frame(cmd: u8, hdr: &[u8; 8], body: &[u8]) -> [u8; 65] {
        let mut buf = [0u8; 65];
        buf[0] = 0x00; // unnumbered report ID
        buf[1] = 0x55;
        buf[2] = cmd;
        buf[3..11].copy_from_slice(hdr);
        let n = body.len().min(54);
        buf[11..11 + n].copy_from_slice(&body[..n]);
        buf
    }

    pub fn rate_code_to_hz(code: u8) -> u16 {
        match code {
            1 => 125,
            2 => 250,
            3 => 500,
            _ => 1000,
        }
    }

    pub fn hz_to_rate_code(hz: u16) -> u8 {
        match hz {
            0..=180 => 1,
            181..=375 => 2,
            376..=750 => 3,
            _ => 4,
        }
    }

    pub fn parse_battery(rx: &[u8]) -> Option<(u8, bool)> {
        if rx.len() < 10 || rx[0] != 0xAA || rx[1] != CMD_GET_BATTERY {
            return None;
        }
        Some((rx[8].min(100), rx[9] != 0))
    }

    pub fn parse_config(rx: &[u8]) -> Option<MchoseSettingsSnapshot> {
        if rx.len() < 56 || rx[0] != 0xAA || rx[1] != CMD_GET_CONFIG {
            return None;
        }
        let polling_hz = rate_code_to_hz(rx[10]);
        let dpi_sum = (rx[11] as usize).clamp(1, 6);
        let active_dpi_index = rx[12].saturating_sub(1).min((dpi_sum - 1) as u8);
        let mut dpi_stages = Vec::with_capacity(dpi_sum);
        for i in 0..dpi_sum {
            let off = 13 + i * 2;
            let d = u16::from_le_bytes([rx[off], rx[off + 1]]).clamp(50, 26000);
            dpi_stages.push((d, d));
        }
        let lod_mm_x10 = if rx[49] >= 2 { 20 } else { 10 };
        let flags = rx[50];
        let angle_snap = (flags & 0x01) != 0;
        let ripple_control = (flags & 0x10) != 0;
        let motion_sync = (flags & 0x20) != 0;
        let debounce_ms = rx[51].min(30);
        let sleep_secs = (rx[52].max(1) as u16) * 60;
        let hyper_mode = rx[53] != 0;
        let angle_tune_deg = (rx[55] as i8).clamp(-30, 30);

        Some(MchoseSettingsSnapshot {
            dpi_stages,
            active_dpi_index,
            polling_hz,
            lod_mm_x10,
            debounce_ms,
            sleep_secs,
            motion_sync,
            angle_snap,
            ripple_control,
            angle_tune_deg,
            hyper_mode,
            active_profile: 0,
            battery_percent: None,
            is_charging: false,
        })
    }

    pub fn build_config_write(base_rx: &[u8], snap: &MchoseSettingsSnapshot) -> [u8; 65] {
        let mut body = [0u8; 54];
        if base_rx.len() >= 10 {
            let src = &base_rx[10..base_rx.len().min(64)];
            body[..src.len()].copy_from_slice(src);
        }
        body[0] = hz_to_rate_code(snap.polling_hz);
        let count = snap.dpi_stages.len().clamp(1, 6);
        body[1] = count as u8;
        body[2] = (snap.active_dpi_index.min((count - 1) as u8)) + 1;
        for (i, &(dx, _)) in snap.dpi_stages.iter().take(6).enumerate() {
            let b = dx.clamp(50, 26000).to_le_bytes();
            body[3 + i * 2] = b[0];
            body[4 + i * 2] = b[1];
        }
        body[39] = if snap.lod_mm_x10 >= 15 { 2 } else { 1 };
        let mut flags = body[40] & !0x31;
        if snap.angle_snap {
            flags |= 0x01;
        }
        if snap.ripple_control {
            flags |= 0x10;
        }
        if snap.motion_sync {
            flags |= 0x20;
        }
        body[40] = flags;
        body[41] = snap.debounce_ms.min(30);
        body[42] = ((snap.sleep_secs + 59) / 60).clamp(1, 60) as u8;
        body[43] = u8::from(snap.hyper_mode);
        body[45] = snap.angle_tune_deg.clamp(-30, 30) as u8;
        build_frame(CMD_SET_CONFIG, &HDR_SET_CONFIG, &body)
    }

    pub fn exchange(dev: &HidDevice, frame: &[u8; 65], expected_cmd: u8) -> Result<Vec<u8>, String> {
        dev.write(frame)
            .map_err(|e| format!("MCHOSE GMouse write(0x{expected_cmd:02X}) failed: {e}"))?;
        let mut rx = [0u8; 64];
        for _ in 0..8 {
            let n = dev
                .read_timeout(&mut rx, 120)
                .map_err(|e| format!("MCHOSE GMouse read(0x{expected_cmd:02X}) failed: {e}"))?;
            if n >= 2 && rx[0] == 0xAA && rx[1] == expected_cmd {
                return Ok(rx[..n].to_vec());
            }
        }
        Err(format!("MCHOSE GMouse timeout waiting for 0x{expected_cmd:02X}"))
    }
}

// ============================================================================
// 4. G7Max Dialect (`mchose_g7max`) — Feature Report 0x03 (63B body + checksum)
// ============================================================================

pub mod g7max {
    use super::*;

    pub const RID_G7MAX: u8 = 0x03;

    pub const TPL_BASICS: [u8; 6] = [33, 80, 0, 2, 79, 129];
    pub const TPL_REPORT_RATE: [u8; 7] = [184, 80, 1, 49, 53, 1, 0];
    pub const TPL_SLEEP_LEVEL: [u8; 7] = [251, 80, 1, 49, 53, 8, 0];
    pub const TPL_DEBOUNCE: [u8; 9] = [51, 80, 3, 50, 53, 3, 1, 5, 112];
    pub const TPL_PERFORMANCE: [u8; 9] = [241, 80, 3, 50, 53, 3, 2, 3, 0];
    pub const TPL_DPI: [u8; 12] = [254, 80, 9, 80, 58, 0, 22, 7, 2, 255, 255, 255];

    /// Builds a 64-byte Feature Report `0x03` buffer (`[0x03, body[0..62], checksum]`)
    /// where `checksum = 255 - ((3 + sum(body[0..62])) % 256)`.
    pub fn build_feature_report(payload: &[u8]) -> [u8; 64] {
        let mut buf = [0u8; 64];
        buf[0] = RID_G7MAX;
        let n = payload.len().min(62);
        buf[1..1 + n].copy_from_slice(&payload[..n]);
        let mut sum: u32 = RID_G7MAX as u32;
        for &b in &buf[1..63] {
            sum += b as u32;
        }
        buf[63] = (255 - (sum % 256)) as u8;
        buf
    }

    pub fn verify_checksum(raw: &[u8]) -> bool {
        if raw.len() < 64 || raw[0] != RID_G7MAX {
            return false;
        }
        let mut sum: u32 = raw[0] as u32;
        for &b in &raw[1..63] {
            sum += b as u32;
        }
        raw[63] == (255 - (sum % 256)) as u8
    }

    pub fn polling_hz_to_code(hz: u16) -> u8 {
        match hz {
            0..=180 => 0,
            181..=375 => 1,
            376..=750 => 2,
            751..=1500 => 3,
            1501..=3000 => 4,
            3001..=6000 => 5,
            _ => 6,
        }
    }

    pub fn parse_basics_battery(raw: &[u8]) -> Option<(u8, bool)> {
        if raw.len() < 12 {
            return None;
        }
        let pct = raw[7].min(100);
        let is_charging = raw[8] != 0;
        Some((pct, is_charging))
    }

    pub fn exchange(dev: &HidDevice, payload: &[u8]) -> Result<[u8; 64], String> {
        let tx = build_feature_report(payload);
        dev.send_feature_report(&tx)
            .map_err(|e| format!("MCHOSE G7Max send_feature_report failed: {e}"))?;
        thread::sleep(Duration::from_millis(12));
        let mut rx = [0u8; 64];
        rx[0] = RID_G7MAX;
        dev.get_feature_report(&mut rx)
            .map_err(|e| format!("MCHOSE G7Max get_feature_report failed: {e}"))?;
        Ok(rx)
    }
}

// ============================================================================
// 5. Legacy2023 Dialect (`mchose_legacy_2023`) — VID 0x2023, UP 0xFFFF, RID 0x00
// ============================================================================

pub mod legacy2023 {
    use super::*;

    pub const ROUTE_DONGLE: u8 = 0x00;
    pub const ROUTE_PAIR: u8 = 0x01;
    pub const ROUTE_MOUSE: u8 = 0x02;
    pub const REPLY_OK: u8 = 0xA1;

    pub fn build_feature_report(route: u8, page: u8, cmd: u8, data: &[u8]) -> [u8; 65] {
        let mut buf = [0u8; 65];
        let len = data.len().min(58);
        buf[0] = 0x00; // Report ID 0
        buf[1] = 0x00;
        buf[2] = 0x00;
        buf[3] = route;
        buf[4] = len as u8;
        buf[5] = page;
        buf[6] = cmd;
        buf[7..7 + len].copy_from_slice(&data[..len]);
        buf
    }

    pub fn polling_hz_to_mask(hz: u16) -> u8 {
        match hz {
            0..=180 => 0x08,
            181..=375 => 0x04,
            376..=750 => 0x02,
            _ => 0x01,
        }
    }

    pub fn mask_to_polling_hz(mask: u8) -> u16 {
        match mask {
            0x08 => 125,
            0x04 => 250,
            0x02 => 500,
            _ => 1000,
        }
    }

    pub fn parse_battery(resp: &[u8]) -> Option<(u8, bool)> {
        if resp.len() < 8 || resp[0] != REPLY_OK {
            return None;
        }
        let is_charging = resp[6] != 0;
        let pct = resp[7].min(100);
        Some((pct, is_charging))
    }

    pub fn exchange(dev: &HidDevice, route: u8, page: u8, cmd: u8, data: &[u8]) -> Result<Vec<u8>, String> {
        let tx = build_feature_report(route, page, cmd, data);
        dev.send_feature_report(&tx)
            .map_err(|e| format!("MCHOSE Legacy2023 send_feature_report(p={page:02X},c={cmd:02X}) failed: {e}"))?;
        thread::sleep(Duration::from_millis(12));
        let mut rx = [0u8; 65];
        rx[0] = 0x00;
        let n = dev
            .get_feature_report(&mut rx)
            .map_err(|e| format!("MCHOSE Legacy2023 get_feature_report(p={page:02X},c={cmd:02X}) failed: {e}"))?;
        let start = if n == 65 { 1 } else { 0 };
        Ok(rx[start..n].to_vec())
    }
}

// ============================================================================
// Unified MchoseHidClient (Connect / Battery Probe / Read / Write)
// ============================================================================

impl MchoseHidClient {
    pub fn connect_for_kind(
        device_kind: &str,
        preferred_mode: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        let api = HidApi::new().map_err(|e| format!("HidApi init failed: {e}"))?;
        let entries: Vec<&'static MchoseDeviceEntry> = MCHOSE_DEVICES
            .iter()
            .filter(|e| e.device_kind == device_kind)
            .collect();
        if entries.is_empty() {
            return Err(format!("Unknown MCHOSE device_kind: {device_kind}"));
        }

        let mut candidates: Vec<(&hidapi::DeviceInfo, &'static MchoseDeviceEntry, i32)> = Vec::new();
        for dev in api.device_list() {
            let vid = dev.vendor_id();
            let pid = dev.product_id();
            if is_blacklisted_non_mouse_pid(vid, pid) {
                continue;
            }
            let pname = dev.product_string().unwrap_or("");
            for &entry in &entries {
                if entry.vid != vid || entry.pid != pid {
                    continue;
                }
                if entry.require_mchose_name && !is_mchose_product_name(Some(pname)) {
                    continue;
                }
                if !matches_dialect_interface(entry.dialect, dev.usage_page(), dev.usage()) {
                    continue;
                }
                let mut score = 0i32;
                // Prefer wired on GMouse when cabled (dongle does not proxy writes while cabled)
                if entry.dialect == MchoseDialect::GMouse && entry.is_wired {
                    score += 50;
                }
                match preferred_mode {
                    Some(ConnectionMode::Wired) if entry.is_wired => score += 100,
                    Some(ConnectionMode::Wireless24G) if !entry.is_wired => score += 100,
                    None if entry.is_wired => score += 10,
                    _ => {}
                }
                candidates.push((dev, entry, score));
            }
        }
        candidates.sort_by(|a, b| b.2.cmp(&a.2));

        for (dev_info, entry, _) in candidates {
            if let Ok(device) = dev_info.open_device(&api) {
                let mode = if entry.is_wired {
                    ConnectionMode::Wired
                } else {
                    ConnectionMode::Wireless24G
                };
                return Ok(Self {
                    device,
                    info: MchoseDeviceInfo {
                        vid: entry.vid,
                        pid: entry.pid,
                        connection_mode: mode,
                        device_kind: entry.device_kind.to_string(),
                        product_name: dev_info.product_string().unwrap_or("").to_string(),
                        dialect: entry.dialect,
                        is_50k_lod: entry.is_50k_lod,
                    },
                });
            }
        }
        Err(format!("No matching MCHOSE HID interface found for {device_kind}"))
    }

    pub fn probe_battery_for_kind(
        device_kind: &str,
    ) -> Option<(bool, u8, ConnectionMode, Option<u16>)> {
        let client = Self::connect_for_kind(device_kind, None).ok()?;
        let mode = client.info.connection_mode;
        let (pct, is_charging) = client.read_battery().ok()?;
        Some((is_charging, pct, mode, None))
    }

    /// Dynamically probes MCHOSE Classic (`0x11 0x06`) and V3 (`0x0900`) devices/dongles
    /// to read the paired mouse's `(mouse_vid, mouse_pid)` and disambiguate shared dongles.
    pub fn detect_connected_mchose_devices(
        api: &HidApi,
    ) -> Vec<(u16, u16, &'static str, bool)> {
        let mut out = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for dev_info in api.device_list() {
            let vid = dev_info.vendor_id();
            let pid = dev_info.product_id();
            if is_blacklisted_non_mouse_pid(vid, pid) {
                continue;
            }
            let matching_entries: Vec<&'static MchoseDeviceEntry> = MCHOSE_DEVICES
                .iter()
                .filter(|e| {
                    e.vid == vid
                        && e.pid == pid
                        && matches!(e.dialect, MchoseDialect::Classic | MchoseDialect::V3)
                })
                .collect();
            if matching_entries.is_empty() {
                continue;
            }
            let dialect = matching_entries[0].dialect;
            if !matches_dialect_interface(dialect, dev_info.usage_page(), dev_info.usage()) {
                continue;
            }
            if !seen.insert((vid, pid)) {
                continue;
            }
            let is_wired = matching_entries.iter().all(|e| e.is_wired);
            let Ok(device) = dev_info.open_device(api) else {
                continue;
            };
            let mouse_id = match dialect {
                MchoseDialect::Classic => classic::feature_exchange(
                    &device,
                    classic::RID_SHORT,
                    classic::CMD_MOUSE_INFO_BATTERY,
                    &[],
                )
                .ok()
                .and_then(|dec| classic::parse_info_battery(&dec))
                .map(|(mvid, mpid, _, _, _)| (mvid, mpid)),
                MchoseDialect::V3 => v3::exchange(&device, v3::CMD_GET_INFO_BATTERY, &[])
                    .ok()
                    .and_then(|p| v3::parse_info_battery(&p))
                    .map(|(mvid, mpid, _, _)| (mvid, mpid)),
                _ => None,
            };
            if let Some((mvid, mpid)) = mouse_id {
                if let Some(entry) =
                    lookup_mchose_entry_by_vid_pid(mvid, mpid, dev_info.product_string())
                {
                    out.push((vid, pid, entry.device_kind, is_wired));
                }
            }
        }
        out
    }

    pub fn read_battery(&self) -> Result<(u8, bool), String> {
        match self.info.dialect {
            MchoseDialect::Classic => {
                let dec = classic::feature_exchange(
                    &self.device,
                    classic::RID_SHORT,
                    classic::CMD_MOUSE_INFO_BATTERY,
                    &[],
                )?;
                let (_, _, pct, chg, _) = classic::parse_info_battery(&dec)
                    .ok_or_else(|| "MCHOSE classic battery parse failed".to_string())?;
                Ok((pct, chg))
            }
            MchoseDialect::V3 => {
                let p = v3::exchange(&self.device, v3::CMD_GET_INFO_BATTERY, &[])?;
                let (_, _, pct, chg) = v3::parse_info_battery(&p)
                    .ok_or_else(|| "MCHOSE V3 battery parse failed".to_string())?;
                Ok((pct, chg))
            }
            MchoseDialect::GMouse => {
                let frame = gmouse::build_frame(gmouse::CMD_GET_BATTERY, &gmouse::HDR_GET_BATTERY, &[]);
                let rx = gmouse::exchange(&self.device, &frame, gmouse::CMD_GET_BATTERY)?;
                gmouse::parse_battery(&rx)
                    .ok_or_else(|| "MCHOSE GMouse battery parse failed".to_string())
            }
            MchoseDialect::G7Max => {
                let rx = g7max::exchange(&self.device, &g7max::TPL_BASICS)?;
                g7max::parse_basics_battery(&rx)
                    .ok_or_else(|| "MCHOSE G7Max battery parse failed".to_string())
            }
            MchoseDialect::Legacy2023 => {
                let rx = legacy2023::exchange(&self.device, legacy2023::ROUTE_MOUSE, 0x00, 0x83, &[])?;
                legacy2023::parse_battery(&rx)
                    .ok_or_else(|| "MCHOSE Legacy2023 battery parse failed".to_string())
            }
        }
    }

    pub fn read_settings(&self) -> Result<MchoseSettingsSnapshot, String> {
        let is_wired = self.info.connection_mode == ConnectionMode::Wired;
        match self.info.dialect {
            MchoseDialect::Classic => {
                let dec = classic::feature_exchange(
                    &self.device,
                    classic::RID_LONG,
                    classic::CMD_READ_CONFIG,
                    &[],
                )?;
                let mut snap = classic::parse_full_config(&dec, is_wired)
                    .ok_or_else(|| "MCHOSE classic config parse failed".to_string())?;
                if let Ok((pct, chg)) = self.read_battery() {
                    snap.battery_percent = Some(pct);
                    snap.is_charging = chg;
                }
                Ok(snap)
            }
            MchoseDialect::V3 => {
                let sp = v3::exchange(&self.device, v3::CMD_GET_SETTINGS, &[])?;
                let mut snap = v3::parse_settings(&sp, is_wired)
                    .ok_or_else(|| "MCHOSE V3 settings parse failed".to_string())?;
                if let Ok(dp_x) = v3::exchange(&self.device, v3::CMD_GET_DPI, &[snap.active_profile, 0]) {
                    if let Some((_sum, active_idx, has_y, xs)) = v3::parse_dpi_table(&dp_x) {
                        let ys = if has_y {
                            v3::exchange(&self.device, v3::CMD_GET_DPI, &[snap.active_profile, 1])
                                .ok()
                                .and_then(|dp_y| v3::parse_dpi_table(&dp_y).map(|t| t.3))
                        } else {
                            None
                        };
                        snap.dpi_stages = xs
                            .iter()
                            .enumerate()
                            .map(|(i, &x)| {
                                let y = ys.as_ref().and_then(|v| v.get(i).copied()).unwrap_or(x);
                                (x, y)
                            })
                            .collect();
                        snap.active_dpi_index = active_idx;
                    }
                }
                if self.info.is_50k_lod {
                    if let Ok(lp) = v3::exchange(&self.device, v3::CMD_GET_LOD_50K, &[snap.active_profile]) {
                        if let Some(&step) = lp.last() {
                            snap.lod_mm_x10 = v3::lod_50k_step_to_x10(step);
                        }
                    }
                }
                if let Ok((pct, chg)) = self.read_battery() {
                    snap.battery_percent = Some(pct);
                    snap.is_charging = chg;
                }
                Ok(snap)
            }
            MchoseDialect::GMouse => {
                let frame = gmouse::build_frame(gmouse::CMD_GET_CONFIG, &gmouse::HDR_GET_CONFIG, &[]);
                let rx = gmouse::exchange(&self.device, &frame, gmouse::CMD_GET_CONFIG)?;
                let mut snap = gmouse::parse_config(&rx)
                    .ok_or_else(|| "MCHOSE GMouse config parse failed".to_string())?;
                if let Ok((pct, chg)) = self.read_battery() {
                    snap.battery_percent = Some(pct);
                    snap.is_charging = chg;
                }
                Ok(snap)
            }
            MchoseDialect::G7Max => {
                let mut snap = MchoseSettingsSnapshot::default();
                if let Ok((pct, chg)) = self.read_battery() {
                    snap.battery_percent = Some(pct);
                    snap.is_charging = chg;
                }
                Ok(snap)
            }
            MchoseDialect::Legacy2023 => {
                let mut snap = MchoseSettingsSnapshot::default();
                if let Ok(resp) = legacy2023::exchange(&self.device, legacy2023::ROUTE_MOUSE, 0x01, 0x81, &[]) {
                    if resp.len() >= 8 && resp[0] == legacy2023::REPLY_OK {
                        snap.polling_hz = legacy2023::mask_to_polling_hz(resp[6]);
                    }
                }
                if let Ok((pct, chg)) = self.read_battery() {
                    snap.battery_percent = Some(pct);
                    snap.is_charging = chg;
                }
                Ok(snap)
            }
        }
    }

    pub fn write_settings(&self, snap: &MchoseSettingsSnapshot) -> Result<(), String> {
        let is_wired = self.info.connection_mode == ConnectionMode::Wired;
        match self.info.dialect {
            MchoseDialect::Classic => {
                let base = classic::feature_exchange(
                    &self.device,
                    classic::RID_LONG,
                    classic::CMD_READ_CONFIG,
                    &[],
                )
                .unwrap_or_else(|_| vec![0u8; 64]);
                let tx = classic::build_config_rmw(&base, snap, is_wired);
                self.device
                    .send_feature_report(&tx)
                    .map_err(|e| format!("MCHOSE classic write_config failed: {e}"))?;
                let _ = classic::feature_exchange(
                    &self.device,
                    classic::RID_SHORT,
                    classic::CMD_SET_POLLING,
                    &[classic::polling_hz_to_idx(snap.polling_hz)],
                );
                let _ = classic::feature_exchange(
                    &self.device,
                    classic::RID_SHORT,
                    classic::CMD_SET_DEBOUNCE,
                    &[snap.debounce_ms.min(30)],
                );
                let _ = classic::feature_exchange(
                    &self.device,
                    classic::RID_SHORT,
                    classic::CMD_SLEEP,
                    &[((snap.sleep_secs + 59) / 60).clamp(1, 60) as u8],
                );
                Ok(())
            }
            MchoseDialect::V3 => {
                let base = v3::exchange(&self.device, v3::CMD_GET_SETTINGS, &[])
                    .unwrap_or_else(|_| vec![0u8; 19]);
                let sp = v3::build_settings_write_payload(&base, snap, is_wired);
                let _ = v3::exchange(&self.device, v3::CMD_SET_SETTINGS, &sp)?;

                let xs: Vec<u16> = snap.dpi_stages.iter().map(|&(x, _)| x).collect();
                let ys: Vec<u16> = snap.dpi_stages.iter().map(|&(_, y)| y).collect();
                let has_y = snap.dpi_stages.iter().any(|&(x, y)| x != y);
                let dp_x = v3::build_dpi_write_payload(
                    snap.active_profile,
                    0,
                    has_y,
                    snap.active_dpi_index,
                    &xs,
                );
                let _ = v3::exchange(&self.device, v3::CMD_SET_DPI, &dp_x)?;
                if has_y {
                    let dp_y = v3::build_dpi_write_payload(
                        snap.active_profile,
                        1,
                        true,
                        snap.active_dpi_index,
                        &ys,
                    );
                    let _ = v3::exchange(&self.device, v3::CMD_SET_DPI, &dp_y)?;
                }
                if self.info.is_50k_lod {
                    let step = v3::lod_x10_to_50k_step(snap.lod_mm_x10);
                    let _ = v3::exchange(&self.device, v3::CMD_SET_LOD_50K, &[snap.active_profile, step]);
                }
                Ok(())
            }
            MchoseDialect::GMouse => {
                let get_f = gmouse::build_frame(gmouse::CMD_GET_CONFIG, &gmouse::HDR_GET_CONFIG, &[]);
                let base = gmouse::exchange(&self.device, &get_f, gmouse::CMD_GET_CONFIG)
                    .unwrap_or_else(|_| vec![0u8; 64]);
                let set_f = gmouse::build_config_write(&base, snap);
                let _ = gmouse::exchange(&self.device, &set_f, gmouse::CMD_SET_CONFIG)?;
                Ok(())
            }
            MchoseDialect::G7Max => {
                let mut rate_p = g7max::TPL_REPORT_RATE;
                rate_p[6] = g7max::polling_hz_to_code(snap.polling_hz);
                let _ = g7max::exchange(&self.device, &rate_p)?;

                let mut sleep_p = g7max::TPL_SLEEP_LEVEL;
                sleep_p[6] = ((snap.sleep_secs + 59) / 60).clamp(1, 30) as u8;
                let _ = g7max::exchange(&self.device, &sleep_p)?;

                let mut deb_p = g7max::TPL_DEBOUNCE;
                deb_p[7] = snap.debounce_ms.min(30);
                let _ = g7max::exchange(&self.device, &deb_p)?;

                let mut perf_p = g7max::TPL_PERFORMANCE;
                let mut bits = 0u8;
                if snap.motion_sync { bits |= 0x01; }
                if snap.angle_snap { bits |= 0x02; }
                if snap.ripple_control { bits |= 0x04; }
                if snap.lod_mm_x10 >= 15 { bits |= 0x08; }
                perf_p[8] = bits;
                let _ = g7max::exchange(&self.device, &perf_p)?;

                let active = snap
                    .dpi_stages
                    .get(snap.active_dpi_index as usize)
                    .copied()
                    .unwrap_or((800, 800));
                let mut dpi_p = g7max::TPL_DPI;
                dpi_p[5] = snap.active_dpi_index.min(5);
                let db = active.0.clamp(50, 26000).to_le_bytes();
                dpi_p[6] = db[0];
                dpi_p[7] = db[1];
                let _ = g7max::exchange(&self.device, &dpi_p)?;
                Ok(())
            }
            MchoseDialect::Legacy2023 => {
                let mask = legacy2023::polling_hz_to_mask(snap.polling_hz);
                let _ = legacy2023::exchange(&self.device, legacy2023::ROUTE_MOUSE, 0x01, 0x01, &[mask])?;
                let sleep_min = ((snap.sleep_secs + 59) / 60).clamp(1, 60) as u8;
                let _ = legacy2023::exchange(&self.device, legacy2023::ROUTE_MOUSE, 0x00, 0x07, &[sleep_min])?;
                let _ = legacy2023::exchange(&self.device, legacy2023::ROUTE_MOUSE, 0x00, 0x08, &[snap.debounce_ms.min(30)])?;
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
    fn all_44_mchose_models_present_in_device_table() {
        let kinds: HashSet<&str> = MCHOSE_DEVICES.iter().map(|e| e.device_kind).collect();
        assert_eq!(kinds.len(), 44, "MCHOSE_DEVICES must cover all 44 models");
    }

    #[test]
    fn blacklist_rejects_keyboards_headsets_and_dock() {
        assert!(is_blacklisted_non_mouse_pid(0x3837, 0x1015)); // keyboard between V3 dongles
        assert!(is_blacklisted_non_mouse_pid(0x3837, 0x600A)); // headset
        assert!(is_blacklisted_non_mouse_pid(0x3837, 0x1012)); // dock
        assert!(is_blacklisted_non_mouse_pid(0x41E4, 0x2001)); // keyboard
        assert!(!is_blacklisted_non_mouse_pid(0x3837, 0x1014)); // V3 mouse dongle
        assert!(!is_blacklisted_non_mouse_pid(0x3837, 0x1016)); // V3 mouse dongle
        assert!(lookup_mchose_entry_by_vid_pid(0x3837, 0x1015, Some("MCHOSE Keyboard")).is_none());
    }

    #[test]
    fn shared_a8a4_2255_requires_mchose_product_name() {
        assert!(lookup_mchose_entry_by_vid_pid(0xA8A4, 0x2255, Some("AJAZZ AJ159")).is_none());
        assert!(lookup_mchose_entry_by_vid_pid(0xA8A4, 0x2255, None).is_none());
        let hit = lookup_mchose_entry_by_vid_pid(0xA8A4, 0x2255, Some("MCHOSE G7 Gaming Mouse"));
        assert_eq!(hit.map(|e| e.device_kind), Some("mchose-g7"));
    }

    #[test]
    fn shared_v3_dongle_disambiguated_by_product_name() {
        let hit = lookup_mchose_entry_by_vid_pid(0x3837, 0x1018, Some("MCHOSE A7 V3 Ultra+"));
        assert_eq!(hit.map(|e| e.device_kind), Some("mchose-a7-v3-ultra-plus"));
    }

    #[test]
    fn classic_xor_encode_decode_and_config_roundtrip() {
        let tx = classic::encode_report(classic::RID_SHORT, classic::CMD_MOUSE_INFO_BATTERY, &[0x12, 0x34]);
        assert_eq!(tx.len(), 21);
        assert_eq!(tx[0], 0x11);
        assert_eq!(tx[1], 0x06 ^ 0xFF);
        assert_eq!(tx[2], 0x12 ^ 0xFF);
        let dec = classic::decode_body(&tx);
        assert_eq!(dec[0], 0x06);
        assert_eq!(dec[1], 0x12);
        assert_eq!(dec[2], 0x34);

        let snap = MchoseSettingsSnapshot {
            dpi_stages: vec![(800, 800), (1600, 1200)],
            active_dpi_index: 1,
            polling_hz: 4000,
            lod_mm_x10: 20,
            debounce_ms: 2,
            sleep_secs: 300,
            motion_sync: true,
            angle_snap: false,
            ripple_control: true,
            angle_tune_deg: -5,
            hyper_mode: true,
            active_profile: 2,
            battery_percent: None,
            is_charging: false,
        };
        let rmw = classic::build_config_rmw(&vec![0u8; 64], &snap, false);
        let dec_cfg = classic::decode_body(&rmw);
        assert_eq!(dec_cfg[0], classic::CMD_WRITE_CONFIG);
        let parsed = classic::parse_full_config(&dec_cfg[1..], false).unwrap();
        assert_eq!(parsed.polling_hz, 4000);
        assert_eq!(parsed.active_dpi_index, 1);
        assert_eq!(parsed.dpi_stages, vec![(800, 800), (1600, 1200)]);
        assert_eq!(parsed.lod_mm_x10, 20);
        assert_eq!(parsed.debounce_ms, 2);
        assert_eq!(parsed.sleep_secs, 300);
        assert!(parsed.motion_sync && parsed.ripple_control && parsed.hyper_mode && !parsed.angle_snap);
        assert_eq!(parsed.angle_tune_deg, -5);
    }

    #[test]
    fn v3_frame_xor_polling_skip_and_dpi_swap() {
        assert_eq!(v3::polling_hz_to_wire_idx(125), 0);
        assert_eq!(v3::polling_hz_to_wire_idx(500), 2); // skips 1 (250Hz)
        assert_eq!(v3::polling_hz_to_wire_idx(1000), 3);
        assert_eq!(v3::polling_hz_to_wire_idx(8000), 6);
        assert_eq!(v3::wire_idx_to_polling_hz(0), 125);
        assert_eq!(v3::wire_idx_to_polling_hz(2), 500);
        assert_eq!(v3::wire_idx_to_polling_hz(6), 8000);

        let frame = v3::build_frame(v3::CMD_GET_INFO_BATTERY, &[0xAA, 0xBB], 3);
        let (cmd, payload) = v3::parse_frame(&frame).expect("valid V3 frame");
        assert_eq!(cmd, v3::CMD_GET_INFO_BATTERY);
        assert_eq!(payload, vec![0xAA, 0xBB]);

        // Verify DPI write swaps field order to [profile, axis, hasY, sum, activeIdx, ...]
        let w = v3::build_dpi_write_payload(1, 0, true, 2, &[400, 800, 1600]);
        assert_eq!(w[0], 1); // profile
        assert_eq!(w[1], 0); // axis
        assert_eq!(w[2], 1); // hasY
        assert_eq!(w[3], 3); // sum
        assert_eq!(w[4], 2); // activeIdx
        assert_eq!(u16::from_le_bytes([w[5], w[6]]), 400);

        // Verify 50K 5-step LOD
        assert_eq!(v3::lod_x10_to_50k_step(7), 0);
        assert_eq!(v3::lod_x10_to_50k_step(17), 4);
        assert_eq!(v3::lod_50k_step_to_x10(2), 12);

        // Verify tail bytes [9..19] preserved on settings write
        let mut base = vec![0u8; 19];
        base[9] = 0xDE;
        base[18] = 0xAD;
        let out = v3::build_settings_write_payload(&base, &MchoseSettingsSnapshot::default(), false);
        assert_eq!(out[9], 0xDE);
        assert_eq!(out[18], 0xAD);
    }

    #[test]
    fn gmouse_g7max_and_legacy2023_codecs() {
        let mut rx = [0u8; 64];
        rx[0] = 0xAA;
        rx[1] = gmouse::CMD_GET_BATTERY;
        rx[8] = 87;
        rx[9] = 1;
        assert_eq!(gmouse::parse_battery(&rx), Some((87, true)));

        let g7 = g7max::build_feature_report(&g7max::TPL_BASICS);
        assert!(g7max::verify_checksum(&g7));

        let leg = legacy2023::build_feature_report(legacy2023::ROUTE_MOUSE, 0x00, 0x83, &[]);
        assert_eq!(leg[3], 0x02);
        assert_eq!(leg[5], 0x00);
        assert_eq!(leg[6], 0x83);
        let resp = [0xA1, 0, 0, 0, 0, 0, 1, 74];
        assert_eq!(legacy2023::parse_battery(&resp), Some((74, true)));
    }
}
