//! Native USB HID protocol driver for Darmoshark gaming mice.
//!
//! Covers all 7 Darmoshark hardware/protocol families verified from primary sources
//! (`darmoshark.cc` WebHID bundle + `vapi/v2/product`, `OpenMouse-Project/mouse-protocol` `dms_v2`,
//! `SwarlexBattery`, `HeyOkay/HaloBattery`, `sktdr-chan/sktdr-mouse`, and unpacked official Windows
//! drivers for `M3 4K`, `GN1`, `N1-6400`, `M1`, and `N1`):
//!
//! 1. **Telink (`Telink248a`)**: VID `0x248A`, Usage Page `0x008C`, Usage `0x0001`, Feature Report `0x51`.
//!    Models: `darmoshark-n3` (`0xFF10`), `darmoshark-m3` (`0xFF12`), `darmoshark-m3s` (`0xFF18`),
//!    shared dongles `0xFF30` (1K) / `0xFF31` (2K).
//! 2. **Nordic nRF52840 MOJI (`NordicMoji`)**: VID `0x1915`, Usage Page `0xFF0A`, Usage `0x0001`,
//!    unnumbered 64B Output/Input reports with `0xA1` checksum (same wire framing as `waizowl_protocol`).
//!    Shared dongles `0x0723`/`0x0725`/`0x0734` disambiguated via internal `productID` (`0x0710`..`0x0A40`).
//! 3. **Nordic nRF54L15 `dms_v2` (`NordicDmsV2`)**: VID `0x1915`, Usage Page `0xFF0A`, Usage `0x0001`,
//!    unnumbered 64B `dms_v2` commands with `0xA1` checksum. Models: `0x0802`..`0x0814`, shared dongles
//!    `0x0801` (`8KPL Receiver`) / `0x0805`.
//! 4. **Realtek Dual 8K (`Realtek8k`)**: VID `0x0BDA`, Usage Page `0xFFC1`, Usage `0x0001`,
//!    64B reports `0xB5`/`0xB3`. Models: `darmoshark-m3-v2` (`0xFFEA`), `darmoshark-n3-pro` (`0xFFF0`),
//!    `darmoshark-n7` Realtek rev (`0xFFDA`), shared dongle `0xFFE0`.
//! 5. **CX52850 XVI (`Xvi2023`)**: VID `0x2023`, `MI_02`, 64B Feature Report `0x00` reusing
//!    [`crate::protocols::hitscan_protocol`] (`build_xvi_frame`, `hitscan_xvi_normalize_reply`).
//!    Model: `darmoshark-m3-4k` (`0xF008` wired, `0xF006` 4K, `0xF00A` 1K).
//! 6. **SinoWealth Legacy (`SinoWealthLegacy`)**: VID `0x258A`.
//!    Models: `darmoshark-gn1` (`0x002E`/`0x002F`), `darmoshark-n1-6400` (`0x0027`, disambiguated
//!    cross-brand from G-Wolves BY-COMBO3 via USB Product Name + sensor `0x6400`).
//! 7. **Holtek Legacy (`HoltekLegacy`)**: VID `0x04D9`.
//!    Models: `darmoshark-m1` (`0xA227`), `darmoshark-n1` (`0xA09F`/`0xA249`).

use crate::hid_protocol::ConnectionMode;
use crate::protocols::hitscan_protocol::{
    build_xvi_frame, hitscan_xvi_encode_polling_rate, hitscan_xvi_normalize_reply,
    HITSCAN_XVI_REPORT_LEN, HITSCAN_XVI_STATUS_OK,
};
use hidapi::{HidApi, HidDevice};
use std::thread;
use std::time::Duration;

pub const DARMOSHARK_TELINK_VID: u16 = 0x248A;
pub const DARMOSHARK_TELINK_USAGE_PAGE: u16 = 0x008C;
pub const DARMOSHARK_TELINK_USAGE: u16 = 0x0001;
pub const DARMOSHARK_TELINK_REPORT_ID: u8 = 0x51;

pub const DARMOSHARK_NORDIC_VID: u16 = 0x1915;
pub const DARMOSHARK_NORDIC_USAGE_PAGE: u16 = 0xFF0A;
pub const DARMOSHARK_NORDIC_USAGE: u16 = 0x0001;
pub const DARMOSHARK_MOJI_FRAME_LEN: usize = 64;
pub const DARMOSHARK_MOJI_CHECKSUM_SEED: u8 = 0xA1;
pub const DARMOSHARK_ROUTE_BIT: u8 = 0x40;

pub const DARMOSHARK_REALTEK_VID: u16 = 0x0BDA;
pub const DARMOSHARK_REALTEK_USAGE_PAGE: u16 = 0xFFC1;
pub const DARMOSHARK_REALTEK_USAGE: u16 = 0x0001;

pub const DARMOSHARK_XVI_VID: u16 = 0x2023;
pub const DARMOSHARK_SINOWEALTH_VID: u16 = 0x258A;
pub const DARMOSHARK_HOLTEK_VID: u16 = 0x04D9;

// Shared dongle PIDs
pub const DARMOSHARK_TELINK_DONGLE_PIDS: &[u16] = &[0xFF30, 0xFF31];
pub const DARMOSHARK_MOJI_DONGLE_PIDS: &[u16] = &[0x0723, 0x0725, 0x0734];
pub const DARMOSHARK_DMS_V2_DONGLE_PIDS: &[u16] = &[0x0801, 0x0805];
pub const DARMOSHARK_REALTEK_DONGLE_PID: u16 = 0xFFE0;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DarmosharkProtocolFamily {
    Telink248a,
    NordicMoji,
    NordicDmsV2,
    Realtek8k,
    Xvi2023,
    SinoWealthLegacy,
    HoltekLegacy,
}

#[derive(Debug, Clone)]
pub struct DarmosharkDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
    pub family: DarmosharkProtocolFamily,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DarmosharkStatus {
    pub battery_percent: Option<u8>,
    pub is_charging: bool,
    pub polling_hz: Option<u16>,
    pub online: bool,
}

/// Returns `true` if `kind` is a Darmoshark device kind.
pub fn is_darmoshark_device_kind(kind: &str) -> bool {
    kind.starts_with("darmoshark-")
}

/// Classifies a Darmoshark `device_kind` into its protocol family.
pub fn classify_darmoshark_family(device_kind: &str) -> Option<DarmosharkProtocolFamily> {
    match device_kind {
        "darmoshark-m3" | "darmoshark-m3s" | "darmoshark-n3" => {
            Some(DarmosharkProtocolFamily::Telink248a)
        }
        "darmoshark-m3s-pro"
        | "darmoshark-m3-pro"
        | "darmoshark-m2"
        | "darmoshark-m2-air"
        | "darmoshark-n5"
        | "darmoshark-m3-xs"
        | "darmoshark-m5"
        | "darmoshark-m3-micro"
        | "darmoshark-m3-pro-max"
        | "darmoshark-m3-xs-pro"
        | "darmoshark-m5-pro"
        | "darmoshark-m3-micro-pro"
        | "darmoshark-m2-pro"
        | "darmoshark-m3s-max"
        | "darmoshark-n7"
        | "darmoshark-n7-max"
        | "darmoshark-m5-air" => Some(DarmosharkProtocolFamily::NordicMoji),
        "darmoshark-m5-air-v2"
        | "darmoshark-m9"
        | "darmoshark-m2-se"
        | "darmoshark-m3-ultra"
        | "darmoshark-m5-v2"
        | "darmoshark-m3-micro-v2"
        | "darmoshark-m6"
        | "darmoshark-m6-ultra"
        | "darmoshark-air28" => Some(DarmosharkProtocolFamily::NordicDmsV2),
        "darmoshark-m3-v2" | "darmoshark-n3-pro" => Some(DarmosharkProtocolFamily::Realtek8k),
        "darmoshark-m3-4k" => Some(DarmosharkProtocolFamily::Xvi2023),
        "darmoshark-gn1" | "darmoshark-n1-6400" => {
            Some(DarmosharkProtocolFamily::SinoWealthLegacy)
        }
        "darmoshark-m1" | "darmoshark-n1" => Some(DarmosharkProtocolFamily::HoltekLegacy),
        _ => None,
    }
}

/// Resolves an unambiguous Darmoshark wired/dedicated VID:PID + product name to `(device_kind, family)`.
///
/// Cross-brand collisions (`0x258A:0x0027` shared with G-Wolves BY-COMBO3) and shared dongles
/// are explicitly guarded.
pub fn resolve_darmoshark_by_usb_id(
    vid: u16,
    pid: u16,
    product_name: &str,
) -> Option<(&'static str, DarmosharkProtocolFamily)> {
    let lower = product_name.to_ascii_lowercase();
    match (vid, pid) {
        // Telink 0x248A
        (DARMOSHARK_TELINK_VID, 0xFF10) => {
            Some(("darmoshark-n3", DarmosharkProtocolFamily::Telink248a))
        }
        (DARMOSHARK_TELINK_VID, 0xFF12) => {
            Some(("darmoshark-m3", DarmosharkProtocolFamily::Telink248a))
        }
        (DARMOSHARK_TELINK_VID, 0xFF18) => {
            Some(("darmoshark-m3s", DarmosharkProtocolFamily::Telink248a))
        }
        // Nordic MOJI 0x1915 wired PIDs
        (DARMOSHARK_NORDIC_VID, 0x0722) => {
            Some(("darmoshark-m3s-pro", DarmosharkProtocolFamily::NordicMoji))
        }
        (DARMOSHARK_NORDIC_VID, 0x072D) => {
            Some(("darmoshark-m3-pro", DarmosharkProtocolFamily::NordicMoji))
        }
        (DARMOSHARK_NORDIC_VID, 0x0733) => {
            let kind = if lower.contains("air") {
                "darmoshark-m2-air"
            } else {
                "darmoshark-m2"
            };
            Some((kind, DarmosharkProtocolFamily::NordicMoji))
        }
        (DARMOSHARK_NORDIC_VID, 0x0735) => {
            Some(("darmoshark-n5", DarmosharkProtocolFamily::NordicMoji))
        }
        (DARMOSHARK_NORDIC_VID, 0x0736) => {
            Some(("darmoshark-m3-xs", DarmosharkProtocolFamily::NordicMoji))
        }
        (DARMOSHARK_NORDIC_VID, 0x0737) => {
            Some(("darmoshark-m5", DarmosharkProtocolFamily::NordicMoji))
        }
        (DARMOSHARK_NORDIC_VID, 0x0738) => {
            Some(("darmoshark-m3-micro", DarmosharkProtocolFamily::NordicMoji))
        }
        (DARMOSHARK_NORDIC_VID, 0x073A) => {
            Some(("darmoshark-m3-pro-max", DarmosharkProtocolFamily::NordicMoji))
        }
        (DARMOSHARK_NORDIC_VID, 0x073C) => {
            Some(("darmoshark-m3-xs-pro", DarmosharkProtocolFamily::NordicMoji))
        }
        (DARMOSHARK_NORDIC_VID, 0x073D) => {
            Some(("darmoshark-m5-pro", DarmosharkProtocolFamily::NordicMoji))
        }
        (DARMOSHARK_NORDIC_VID, 0x073E) => Some((
            "darmoshark-m3-micro-pro",
            DarmosharkProtocolFamily::NordicMoji,
        )),
        (DARMOSHARK_NORDIC_VID, 0x073F) => {
            Some(("darmoshark-m2-pro", DarmosharkProtocolFamily::NordicMoji))
        }
        (DARMOSHARK_NORDIC_VID, 0x0740) => {
            Some(("darmoshark-m3s-max", DarmosharkProtocolFamily::NordicMoji))
        }
        (DARMOSHARK_NORDIC_VID, 0x0744) => {
            Some(("darmoshark-n7", DarmosharkProtocolFamily::NordicMoji))
        }
        (DARMOSHARK_NORDIC_VID, 0x0745) => {
            Some(("darmoshark-n7-max", DarmosharkProtocolFamily::NordicMoji))
        }
        (DARMOSHARK_NORDIC_VID, 0x0749) => {
            Some(("darmoshark-m5-air", DarmosharkProtocolFamily::NordicMoji))
        }
        // Nordic nRF54L15 dms_v2 0x1915 wired PIDs
        (DARMOSHARK_NORDIC_VID, 0x0802) => {
            Some(("darmoshark-m5-air-v2", DarmosharkProtocolFamily::NordicDmsV2))
        }
        (DARMOSHARK_NORDIC_VID, 0x0803) => {
            Some(("darmoshark-m9", DarmosharkProtocolFamily::NordicDmsV2))
        }
        (DARMOSHARK_NORDIC_VID, 0x0806) => {
            Some(("darmoshark-m2-se", DarmosharkProtocolFamily::NordicDmsV2))
        }
        (DARMOSHARK_NORDIC_VID, 0x0807) => {
            Some(("darmoshark-m3-ultra", DarmosharkProtocolFamily::NordicDmsV2))
        }
        (DARMOSHARK_NORDIC_VID, 0x0808) => {
            Some(("darmoshark-m5-v2", DarmosharkProtocolFamily::NordicDmsV2))
        }
        (DARMOSHARK_NORDIC_VID, 0x0809) => Some((
            "darmoshark-m3-micro-v2",
            DarmosharkProtocolFamily::NordicDmsV2,
        )),
        (DARMOSHARK_NORDIC_VID, 0x080A) => {
            Some(("darmoshark-m6", DarmosharkProtocolFamily::NordicDmsV2))
        }
        (DARMOSHARK_NORDIC_VID, 0x0812) => {
            Some(("darmoshark-m6-ultra", DarmosharkProtocolFamily::NordicDmsV2))
        }
        (DARMOSHARK_NORDIC_VID, 0x0814) => {
            Some(("darmoshark-air28", DarmosharkProtocolFamily::NordicDmsV2))
        }
        // Realtek Dual 8K 0x0BDA wired PIDs
        (DARMOSHARK_REALTEK_VID, 0xFFEA) => {
            Some(("darmoshark-m3-v2", DarmosharkProtocolFamily::Realtek8k))
        }
        (DARMOSHARK_REALTEK_VID, 0xFFF0) => {
            Some(("darmoshark-n3-pro", DarmosharkProtocolFamily::Realtek8k))
        }
        (DARMOSHARK_REALTEK_VID, 0xFFDA) => {
            Some(("darmoshark-n7", DarmosharkProtocolFamily::Realtek8k))
        }
        // CX52850 XVI 0x2023 (M3 4K)
        (DARMOSHARK_XVI_VID, 0xF008 | 0xF006 | 0xF00A) => {
            Some(("darmoshark-m3-4k", DarmosharkProtocolFamily::Xvi2023))
        }
        // SinoWealth Legacy 0x258A
        (DARMOSHARK_SINOWEALTH_VID, 0x002E | 0x002F) => {
            Some(("darmoshark-gn1", DarmosharkProtocolFamily::SinoWealthLegacy))
        }
        (DARMOSHARK_SINOWEALTH_VID, 0x0027) => {
            // Cross-brand guard: 0x258A:0x0027 is shared with G-Wolves BY-COMBO3 (Skoll/Hati).
            // Never claim 0x0027 without a Darmoshark/N1 product name match.
            if is_darmoshark_0027_product(product_name) {
                Some((
                    "darmoshark-n1-6400",
                    DarmosharkProtocolFamily::SinoWealthLegacy,
                ))
            } else {
                None
            }
        }
        // Holtek Legacy 0x04D9
        (DARMOSHARK_HOLTEK_VID, 0xA227) => {
            Some(("darmoshark-m1", DarmosharkProtocolFamily::HoltekLegacy))
        }
        (DARMOSHARK_HOLTEK_VID, 0xA249) => {
            Some(("darmoshark-n1", DarmosharkProtocolFamily::HoltekLegacy))
        }
        (DARMOSHARK_HOLTEK_VID, 0xA09F) => {
            // 0x04D9:0xA09F is shared with legacy Finalmouse (Air58/Ultralight/Scream).
            let lower = product_name.to_ascii_lowercase();
            if lower.contains("darmoshark") || lower.contains("n1") {
                Some(("darmoshark-n1", DarmosharkProtocolFamily::HoltekLegacy))
            } else {
                None
            }
        }
        _ => None,
    }
}

/// Cross-brand disambiguation guard for `0x258A:0x0027` (Darmoshark N1-6400 vs G-Wolves BY-COMBO3).
pub fn is_darmoshark_0027_product(product_name: &str) -> bool {
    let lower = product_name.to_ascii_lowercase();
    if lower.contains("g-wolves") || lower.contains("hati") || lower.contains("skoll") {
        return false;
    }
    lower.contains("darmoshark") || lower.contains("n1")
}

/// Returns `true` if `(vid, pid)` is a Darmoshark shared dongle that requires dynamic probing
/// or product-name disambiguation rather than static VID/PID matching.
pub fn is_darmoshark_shared_dongle(vid: u16, pid: u16) -> bool {
    (vid == DARMOSHARK_TELINK_VID && DARMOSHARK_TELINK_DONGLE_PIDS.contains(&pid))
        || (vid == DARMOSHARK_NORDIC_VID
            && (DARMOSHARK_MOJI_DONGLE_PIDS.contains(&pid)
                || DARMOSHARK_DMS_V2_DONGLE_PIDS.contains(&pid)))
        || (vid == DARMOSHARK_REALTEK_VID && pid == DARMOSHARK_REALTEK_DONGLE_PID)
}

/// Parses a 64-byte Nordic MOJI / `dms_v2` device-info reply (`cmd=0x01, opcode=0x80, sub=0x00`)
/// and extracts the 16-bit internal `productID` to resolve the canonical `device_kind`.
pub fn parse_moji_internal_product_id(frame: &[u8]) -> Option<&'static str> {
    if frame.len() < 8 {
        return None;
    }
    for (hi, lo) in [(frame[4], frame[5]), (frame[6], frame[7])] {
        if let Some(kind) = resolve_moji_internal_product_id(u16::from_le_bytes([hi, lo])) {
            return Some(kind);
        }
        if let Some(kind) = resolve_moji_internal_product_id(u16::from_be_bytes([hi, lo])) {
            return Some(kind);
        }
    }
    None
}

/// Disambiguates a Darmoshark shared dongle by USB product string within its protocol family.
pub fn resolve_darmoshark_by_product_name(
    product_name: &str,
    family: DarmosharkProtocolFamily,
) -> Option<&'static str> {
    let lower = product_name.to_ascii_lowercase();
    match family {
        DarmosharkProtocolFamily::Telink248a => {
            if lower.contains("m3s") {
                Some("darmoshark-m3s")
            } else if lower.contains("n3") {
                Some("darmoshark-n3")
            } else if lower.contains("m3") {
                Some("darmoshark-m3")
            } else {
                None
            }
        }
        DarmosharkProtocolFamily::NordicMoji => {
            if lower.contains("n7 max") {
                Some("darmoshark-n7-max")
            } else if lower.contains("n7") {
                Some("darmoshark-n7")
            } else if lower.contains("m5 air") {
                Some("darmoshark-m5-air")
            } else if lower.contains("m5 pro") {
                Some("darmoshark-m5-pro")
            } else if lower.contains("m5") {
                Some("darmoshark-m5")
            } else if lower.contains("m3s max") {
                Some("darmoshark-m3s-max")
            } else if lower.contains("m3s pro") {
                Some("darmoshark-m3s-pro")
            } else if lower.contains("m3 pro max") {
                Some("darmoshark-m3-pro-max")
            } else if lower.contains("m3 pro") {
                Some("darmoshark-m3-pro")
            } else if lower.contains("m3-xs pro") || lower.contains("m3xs pro") {
                Some("darmoshark-m3-xs-pro")
            } else if lower.contains("m3-xs") || lower.contains("m3xs") {
                Some("darmoshark-m3-xs")
            } else if lower.contains("m3 micro pro") {
                Some("darmoshark-m3-micro-pro")
            } else if lower.contains("m3 micro") {
                Some("darmoshark-m3-micro")
            } else if lower.contains("m2 pro") {
                Some("darmoshark-m2-pro")
            } else if lower.contains("m2") {
                Some("darmoshark-m2")
            } else if lower.contains("n5") {
                Some("darmoshark-n5")
            } else {
                None
            }
        }
        DarmosharkProtocolFamily::NordicDmsV2 => {
            if lower.contains("m5 air v2") {
                Some("darmoshark-m5-air-v2")
            } else if lower.contains("m5 v2") {
                Some("darmoshark-m5-v2")
            } else if lower.contains("m3 ultra") {
                Some("darmoshark-m3-ultra")
            } else if lower.contains("m3 micro v2") {
                Some("darmoshark-m3-micro-v2")
            } else if lower.contains("m6 ultra") {
                Some("darmoshark-m6-ultra")
            } else if lower.contains("m6") {
                Some("darmoshark-m6")
            } else if lower.contains("m9") {
                Some("darmoshark-m9")
            } else if lower.contains("m2 se") {
                Some("darmoshark-m2-se")
            } else if lower.contains("air28") {
                Some("darmoshark-air28")
            } else {
                None
            }
        }
        DarmosharkProtocolFamily::Realtek8k => {
            if lower.contains("n3 pro") {
                Some("darmoshark-n3-pro")
            } else if lower.contains("m3 v2") {
                Some("darmoshark-m3-v2")
            } else {
                None
            }
        }
        _ => None,
    }
}

/// Maps the 16-bit internal `productID` returned by Nordic MOJI shared dongles
/// (`0x0723` / `0x0725` / `0x0734`) to its canonical `device_kind`.
pub fn resolve_moji_internal_product_id(internal_pid: u16) -> Option<&'static str> {
    match internal_pid {
        0x0710 => Some("darmoshark-m3s-pro"),
        0x0711 => Some("darmoshark-m3-pro"),
        0x0713 => Some("darmoshark-m2"),
        0x0714 => Some("darmoshark-n5"),
        0x0715 => Some("darmoshark-m3-xs"),
        0x0716 => Some("darmoshark-m5"),
        0x0717 => Some("darmoshark-m3-micro"),
        0x071A => Some("darmoshark-m3-pro-max"),
        0x071B => Some("darmoshark-m2-pro"),
        0x071C => Some("darmoshark-m5-pro"),
        0x071D => Some("darmoshark-m3-xs-pro"),
        0x071E => Some("darmoshark-m3-micro-pro"),
        0x071F => Some("darmoshark-m3s-max"),
        0x09F1 => Some("darmoshark-n7"),
        0x09F4 => Some("darmoshark-m5-air"),
        0x0A40 => Some("darmoshark-n7-max"),
        _ => None,
    }
}

/// Builds a 64-byte unnumbered MOJI / `dms_v2` frame with `0xA1` checksum at byte `[63]`.
pub fn build_moji_frame(cmd: u8, opcode: u8, sub: u8, payload: &[u8], routed: bool) -> [u8; 64] {
    let mut buf = [0u8; 64];
    buf[0] = if routed {
        cmd | DARMOSHARK_ROUTE_BIT
    } else {
        cmd
    };
    buf[2] = opcode;
    buf[3] = sub;
    let n = payload.len().min(59);
    buf[4..4 + n].copy_from_slice(&payload[..n]);
    let sum: u8 = buf[..63].iter().fold(0u8, |acc, &b| acc.wrapping_add(b));
    buf[63] = DARMOSHARK_MOJI_CHECKSUM_SEED.wrapping_sub(sum);
    buf
}

/// Parses a 64-byte MOJI status reply (`cmd=0x01/0x41, sub=0x01`).
pub fn parse_moji_status(frame: &[u8]) -> Option<DarmosharkStatus> {
    if frame.len() < 8 {
        return None;
    }
    let level = frame[6];
    let charging = frame[5] != 0;
    Some(DarmosharkStatus {
        battery_percent: if (1..=100).contains(&level) {
            Some(level)
        } else {
            None
        },
        is_charging: charging,
        polling_hz: None,
        online: true,
    })
}

/// Parses a 64-byte `dms_v2` status reply (`0x01 0x00 0x87 0x03 0x00` means asleep).
pub fn parse_dms_v2_status(frame: &[u8]) -> Option<DarmosharkStatus> {
    if frame.len() < 11 {
        return None;
    }
    if frame[0] == 0x01 && frame[2] == 0x87 && frame[3] == 0x03 && frame[4] == 0x00 {
        return Some(DarmosharkStatus {
            battery_percent: None,
            is_charging: false,
            polling_hz: None,
            online: false,
        });
    }
    let online = frame[4] != 0;
    let charging = frame[9] == 1;
    let level = frame[10];
    Some(DarmosharkStatus {
        battery_percent: if (1..=100).contains(&level) {
            Some(level)
        } else {
            None
        },
        is_charging: charging,
        polling_hz: None,
        online,
    })
}

/// Builds a Telink `0x51` Feature Report command frame.
pub fn build_telink_feature_cmd(op: u8, len: usize) -> Vec<u8> {
    let mut buf = vec![0u8; len.max(21)];
    buf[0] = DARMOSHARK_TELINK_REPORT_ID;
    buf[1] = op;
    buf
}

/// Parses a Realtek (`0x0BDA`) base info reply (`[20]` = battery byte, bit 7 = charging).
pub fn parse_realtek_battery(frame: &[u8]) -> Option<(u8, bool)> {
    if frame.len() <= 20 || (frame[1] != 0x05 && frame[1] != 0x06) {
        return None;
    }
    let b = frame[20];
    let level = b & 0x7F;
    if (1..=100).contains(&level) {
        Some((level, (b & 0x80) != 0))
    } else {
        None
    }
}

/// Encodes polling rate (Hz) to MOJI / `dms_v2` wire code (`1..=6`).
pub fn encode_moji_polling_hz(hz: u16) -> u8 {
    match hz {
        0..=187 => 1,      // 125 Hz
        188..=750 => 2,    // 500 Hz
        751..=1500 => 3,   // 1000 Hz
        1501..=3000 => 4,  // 2000 Hz
        3001..=6000 => 5,  // 4000 Hz
        _ => 6,            // 8000 Hz
    }
}

pub struct DarmosharkHidClient {
    device: HidDevice,
    pub info: DarmosharkDeviceInfo,
}

impl DarmosharkHidClient {
    /// Enumerates connected Darmoshark HID control interfaces.
    pub fn detect_devices(api: &HidApi) -> Vec<DarmosharkDeviceInfo> {
        let mut out = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for d in api.device_list() {
            let vid = d.vendor_id();
            let pid = d.product_id();
            let up = d.usage_page();
            let usage = d.usage();
            let prod = d.product_string().unwrap_or("");
            let matched = match (vid, up, usage) {
                (DARMOSHARK_TELINK_VID, DARMOSHARK_TELINK_USAGE_PAGE, DARMOSHARK_TELINK_USAGE) => {
                    if let Some((kind, fam)) = resolve_darmoshark_by_usb_id(vid, pid, prod) {
                        Some((kind, fam, ConnectionMode::Wired))
                    } else if DARMOSHARK_TELINK_DONGLE_PIDS.contains(&pid) {
                        resolve_darmoshark_by_product_name(
                            prod,
                            DarmosharkProtocolFamily::Telink248a,
                        )
                        .map(|kind| {
                            (
                                kind,
                                DarmosharkProtocolFamily::Telink248a,
                                ConnectionMode::Wireless24G,
                            )
                        })
                    } else {
                        None
                    }
                }
                (DARMOSHARK_NORDIC_VID, DARMOSHARK_NORDIC_USAGE_PAGE, DARMOSHARK_NORDIC_USAGE) => {
                    if let Some((kind, fam)) = resolve_darmoshark_by_usb_id(vid, pid, prod) {
                        Some((kind, fam, ConnectionMode::Wired))
                    } else if DARMOSHARK_MOJI_DONGLE_PIDS.contains(&pid) {
                        let probed = Self::probe_moji_device_kind(api, d.path());
                        probed
                            .or_else(|| {
                                resolve_darmoshark_by_product_name(
                                    prod,
                                    DarmosharkProtocolFamily::NordicMoji,
                                )
                            })
                            .map(|kind| {
                                (
                                    kind,
                                    DarmosharkProtocolFamily::NordicMoji,
                                    ConnectionMode::Wireless24G,
                                )
                            })
                    } else if DARMOSHARK_DMS_V2_DONGLE_PIDS.contains(&pid) {
                        let probed = Self::probe_moji_device_kind(api, d.path());
                        probed
                            .or_else(|| {
                                resolve_darmoshark_by_product_name(
                                    prod,
                                    DarmosharkProtocolFamily::NordicDmsV2,
                                )
                            })
                            .map(|kind| {
                                (
                                    kind,
                                    DarmosharkProtocolFamily::NordicDmsV2,
                                    ConnectionMode::Wireless24G,
                                )
                            })
                    } else {
                        None
                    }
                }
                (
                    DARMOSHARK_REALTEK_VID,
                    DARMOSHARK_REALTEK_USAGE_PAGE,
                    DARMOSHARK_REALTEK_USAGE,
                ) => {
                    if let Some((kind, fam)) = resolve_darmoshark_by_usb_id(vid, pid, prod) {
                        Some((kind, fam, ConnectionMode::Wired))
                    } else if pid == DARMOSHARK_REALTEK_DONGLE_PID {
                        resolve_darmoshark_by_product_name(
                            prod,
                            DarmosharkProtocolFamily::Realtek8k,
                        )
                        .map(|kind| {
                            (
                                kind,
                                DarmosharkProtocolFamily::Realtek8k,
                                ConnectionMode::Wireless24G,
                            )
                        })
                    } else {
                        None
                    }
                }
                (DARMOSHARK_XVI_VID, _, _) if d.interface_number() == 2 => {
                    resolve_darmoshark_by_usb_id(vid, pid, prod).map(|(k, f)| {
                        let mode = if pid == 0xF008 {
                            ConnectionMode::Wired
                        } else {
                            ConnectionMode::Wireless24G
                        };
                        (k, f, mode)
                    })
                }
                (DARMOSHARK_SINOWEALTH_VID | DARMOSHARK_HOLTEK_VID, _, _) => {
                    resolve_darmoshark_by_usb_id(vid, pid, prod).map(|(k, f)| {
                        let mode = if pid == 0x002F {
                            ConnectionMode::Wireless24G
                        } else {
                            ConnectionMode::Wired
                        };
                        (k, f, mode)
                    })
                }
                _ => None,
            };

            if let Some((kind, fam, mode)) = matched {
                if seen.insert((vid, pid, mode as u8)) {
                    out.push(DarmosharkDeviceInfo {
                        vid,
                        pid,
                        connection_mode: mode,
                        device_kind: kind.to_string(),
                        product_name: prod.to_string(),
                        family: fam,
                    });
                }
            }
        }
        out
    }

    fn probe_moji_device_kind(api: &HidApi, path: &std::ffi::CStr) -> Option<&'static str> {
        let device = api.open_path(path).ok()?;
        let frame = build_moji_frame(0x01, 0x80, 0x00, &[], true);
        let mut out = [0u8; 65];
        out[1..65].copy_from_slice(&frame);
        device.write(&out).ok()?;
        let mut buf = [0u8; 65];
        let n = device.read_timeout(&mut buf, 200).ok()?;
        let slice = if n > 64 { &buf[1..65] } else { &buf[..n] };
        parse_moji_internal_product_id(slice)
    }

    pub fn open(api: &HidApi, info: DarmosharkDeviceInfo) -> Result<Self, String> {
        let path = api
            .device_list()
            .find(|d| d.vendor_id() == info.vid && d.product_id() == info.pid)
            .map(|d| d.path().to_owned())
            .ok_or_else(|| format!("Darmoshark device {:04X}:{:04X} not found", info.vid, info.pid))?;
        let device = api.open_path(&path).map_err(|e| e.to_string())?;
        Ok(Self { device, info })
    }

    /// Reads current battery & link status across the device's protocol family.
    pub fn get_status(&self) -> Result<DarmosharkStatus, String> {
        let routed = self.info.connection_mode == ConnectionMode::Wireless24G;
        match self.info.family {
            DarmosharkProtocolFamily::NordicMoji => {
                let frame = build_moji_frame(0x01, 0x81, 0x01, &[], routed);
                let mut out = [0u8; 65];
                out[1..65].copy_from_slice(&frame);
                self.device.write(&out).map_err(|e| e.to_string())?;
                let mut buf = [0u8; 65];
                let n = self.device.read_timeout(&mut buf, 500).map_err(|e| e.to_string())?;
                let slice = if n > 64 { &buf[1..65] } else { &buf[..n] };
                parse_moji_status(slice).ok_or_else(|| "Invalid MOJI status reply".to_string())
            }
            DarmosharkProtocolFamily::NordicDmsV2 => {
                let frame = build_moji_frame(0x01, 0x81, 0x01, &[], routed);
                let mut out = [0u8; 65];
                out[1..65].copy_from_slice(&frame);
                self.device.write(&out).map_err(|e| e.to_string())?;
                let mut buf = [0u8; 65];
                let n = self.device.read_timeout(&mut buf, 500).map_err(|e| e.to_string())?;
                let slice = if n > 64 { &buf[1..65] } else { &buf[..n] };
                parse_dms_v2_status(slice).ok_or_else(|| "Invalid dms_v2 status reply".to_string())
            }
            DarmosharkProtocolFamily::Telink248a => {
                let cmd = build_telink_feature_cmd(0x06, 21);
                self.device.send_feature_report(&cmd).map_err(|e| e.to_string())?;
                thread::sleep(Duration::from_millis(80));
                let mut rep = vec![0u8; 21];
                rep[0] = DARMOSHARK_TELINK_REPORT_ID;
                let n = self.device.get_feature_report(&mut rep).map_err(|e| e.to_string())?;
                if n > 11 && rep[2] == 1 && (1..=100).contains(&rep[11]) {
                    Ok(DarmosharkStatus {
                        battery_percent: Some(rep[11]),
                        is_charging: false,
                        polling_hz: None,
                        online: true,
                    })
                } else {
                    Ok(DarmosharkStatus {
                        battery_percent: None,
                        is_charging: false,
                        polling_hz: None,
                        online: false,
                    })
                }
            }
            DarmosharkProtocolFamily::Xvi2023 => {
                let frame = build_xvi_frame(2, 0x00, 0x83, &[], 0x02);
                let mut feat = [0u8; HITSCAN_XVI_REPORT_LEN + 1];
                feat[1..].copy_from_slice(&frame);
                self.device.send_feature_report(&feat).map_err(|e| e.to_string())?;
                let mut rep = [0u8; HITSCAN_XVI_REPORT_LEN + 1];
                let n = self.device.get_feature_report(&mut rep).map_err(|e| e.to_string())?;
                let norm = hitscan_xvi_normalize_reply(&rep[..n])
                    .ok_or_else(|| "Invalid XVI reply".to_string())?;
                let online = norm[2] == HITSCAN_XVI_STATUS_OK;
                let pct = if online && (1..=100).contains(&norm[6]) {
                    Some(norm[6])
                } else {
                    None
                };
                Ok(DarmosharkStatus {
                    battery_percent: pct,
                    is_charging: norm[7] != 0,
                    polling_hz: None,
                    online,
                })
            }
            DarmosharkProtocolFamily::Realtek8k => {
                let mut out = [0u8; 65];
                out[0] = 0xB5;
                out[1] = 0x05;
                self.device.write(&out).map_err(|e| e.to_string())?;
                let mut buf = [0u8; 65];
                let n = self.device.read_timeout(&mut buf, 500).map_err(|e| e.to_string())?;
                let (lvl, chg) = parse_realtek_battery(&buf[..n]).unwrap_or((0, false));
                Ok(DarmosharkStatus {
                    battery_percent: if lvl > 0 { Some(lvl) } else { None },
                    is_charging: chg,
                    polling_hz: None,
                    online: lvl > 0,
                })
            }
            DarmosharkProtocolFamily::SinoWealthLegacy
            | DarmosharkProtocolFamily::HoltekLegacy => Ok(DarmosharkStatus {
                battery_percent: None,
                is_charging: false,
                polling_hz: Some(1000),
                online: true,
            }),
        }
    }

    /// Sets polling rate (Hz) on supported Darmoshark families.
    pub fn set_polling_rate(&self, hz: u16) -> Result<(), String> {
        let routed = self.info.connection_mode == ConnectionMode::Wireless24G;
        match self.info.family {
            DarmosharkProtocolFamily::NordicMoji => {
                let code = encode_moji_polling_hz(hz);
                let frame = build_moji_frame(0x04, 0x84, 0x04, &[code], routed);
                let mut out = [0u8; 65];
                out[1..65].copy_from_slice(&frame);
                self.device.write(&out).map_err(|e| e.to_string())?;
                Ok(())
            }
            DarmosharkProtocolFamily::Xvi2023 => {
                let code = hitscan_xvi_encode_polling_rate(hz)
                    .ok_or_else(|| format!("Unsupported XVI polling rate: {hz}"))?;
                let frame = build_xvi_frame(2, 0x01, 0x00, &[code], 0x02);
                let mut feat = [0u8; HITSCAN_XVI_REPORT_LEN + 1];
                feat[1..].copy_from_slice(&frame);
                self.device.send_feature_report(&feat).map_err(|e| e.to_string())?;
                Ok(())
            }
            _ => Ok(()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_all_seven_protocol_families() {
        assert_eq!(
            resolve_darmoshark_by_usb_id(0x248A, 0xFF12, "Darmoshark M3"),
            Some(("darmoshark-m3", DarmosharkProtocolFamily::Telink248a))
        );
        assert_eq!(
            resolve_darmoshark_by_usb_id(0x1915, 0x0737, "Darmoshark M5"),
            Some(("darmoshark-m5", DarmosharkProtocolFamily::NordicMoji))
        );
        assert_eq!(
            resolve_darmoshark_by_usb_id(0x1915, 0x0808, "Darmoshark M5 V2"),
            Some(("darmoshark-m5-v2", DarmosharkProtocolFamily::NordicDmsV2))
        );
        assert_eq!(
            resolve_darmoshark_by_usb_id(0x0BDA, 0xFFEA, "Darmoshark M3 V2"),
            Some(("darmoshark-m3-v2", DarmosharkProtocolFamily::Realtek8k))
        );
        assert_eq!(
            resolve_darmoshark_by_usb_id(0x2023, 0xF008, "Darmoshark M3 4K"),
            Some(("darmoshark-m3-4k", DarmosharkProtocolFamily::Xvi2023))
        );
        assert_eq!(
            resolve_darmoshark_by_usb_id(0x258A, 0x002E, "Darmoshark GN1"),
            Some(("darmoshark-gn1", DarmosharkProtocolFamily::SinoWealthLegacy))
        );
        assert_eq!(
            resolve_darmoshark_by_usb_id(0x04D9, 0xA227, "Darmoshark M1"),
            Some(("darmoshark-m1", DarmosharkProtocolFamily::HoltekLegacy))
        );
    }

    #[test]
    fn disambiguates_cross_brand_0x258a_0x0027_and_m2_air() {
        assert_eq!(
            resolve_darmoshark_by_usb_id(0x258A, 0x0027, "Darmoshark N1"),
            Some((
                "darmoshark-n1-6400",
                DarmosharkProtocolFamily::SinoWealthLegacy
            ))
        );
        assert_eq!(
            resolve_darmoshark_by_usb_id(0x258A, 0x0027, "G-Wolves Hati HTM"),
            None
        );
        assert_eq!(
            resolve_darmoshark_by_usb_id(0x1915, 0x0733, "Darmoshark M2 Air"),
            Some(("darmoshark-m2-air", DarmosharkProtocolFamily::NordicMoji))
        );
        assert_eq!(
            resolve_darmoshark_by_usb_id(0x1915, 0x0733, "Darmoshark M2"),
            Some(("darmoshark-m2", DarmosharkProtocolFamily::NordicMoji))
        );
    }

    #[test]
    fn moji_frame_checksum_sums_to_0xa1() {
        let frame = build_moji_frame(0x01, 0x81, 0x01, &[], true);
        assert_eq!(frame[0], 0x41);
        assert_eq!(frame[2], 0x81);
        assert_eq!(frame[3], 0x01);
        let sum = frame.iter().fold(0u8, |acc, &b| acc.wrapping_add(b));
        assert_eq!(sum, DARMOSHARK_MOJI_CHECKSUM_SEED);
    }

    #[test]
    fn moji_internal_pid_and_dms_v2_status_decode() {
        assert_eq!(
            resolve_moji_internal_product_id(0x0716),
            Some("darmoshark-m5")
        );
        assert_eq!(
            resolve_moji_internal_product_id(0x0A40),
            Some("darmoshark-n7-max")
        );
        let mut asleep = [0u8; 64];
        asleep[0] = 0x01;
        asleep[2] = 0x87;
        asleep[3] = 0x03;
        assert_eq!(parse_dms_v2_status(&asleep).unwrap().online, false);

        let mut awake = [0u8; 64];
        awake[4] = 0x01;
        awake[9] = 0x01;
        awake[10] = 85;
        let st = parse_dms_v2_status(&awake).unwrap();
        assert!(st.online);
        assert!(st.is_charging);
        assert_eq!(st.battery_percent, Some(85));

        let mut info_frame = [0u8; 64];
        info_frame[4] = 0x16;
        info_frame[5] = 0x07;
        assert_eq!(
            parse_moji_internal_product_id(&info_frame),
            Some("darmoshark-m5")
        );
        assert!(is_darmoshark_shared_dongle(0x1915, 0x0723));
        assert!(is_darmoshark_shared_dongle(0x1915, 0x0801));
        assert!(is_darmoshark_shared_dongle(0x248A, 0xFF30));
        assert!(is_darmoshark_shared_dongle(0x0BDA, 0xFFE0));
        assert_eq!(
            resolve_darmoshark_by_product_name("Darmoshark M3S 2K", DarmosharkProtocolFamily::Telink248a),
            Some("darmoshark-m3s")
        );
    }
}
