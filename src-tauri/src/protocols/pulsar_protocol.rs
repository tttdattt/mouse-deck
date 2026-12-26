//! Multi-generation USB HID protocol driver for Pulsar gaming mice.
//!
//! Primary-source wire specifications verified from:
//! - `OpenMouse-Project/mouse-protocol` (`src/pulsar/index.ts`, `src/drivers/pulsar/*.ts`)
//! - `packerlschupfer/pulsar-mouse-linux` (`drivers/{nordic,x2a,xlite_v4,xlite_v4_wireless,fusion2_8k_dongle,feinmann8k,x2_crazylight,x2_areson_wireless}.py`)
//! - Official Pulsar Bibimbap (`https://bbb.pulsar.gg/` CID `0x57` device table)
//!
//! Covers all 5 Pulsar HID protocol families (71 `full_hid` models; the 9 OLED eS models are pure driverless):
//! 1. **Areson JM03 (`P1`)**: VID `0x25A7` (`0xFA7B`/`0xFA7C`), 17-byte Feature Report `0x08` / Input Report `0x09`, flat 50-DPI encoding.
//! 2. **Nordic (`P2`)**: VID `0x3554` (`0xF507`/`0xF508`/`0xF509`), CID `0x06`, 17-byte Output/Input Report `0x08`, flat 50-DPI, sleep at `0x00B7`.
//! 3. **Sonix / Fusion 2 / XS-1 (`P3`)**: VID `0x3710`, 64-byte Feature Report `0x00`, LE16 checksum at `[62..64]`.
//! 4. **Bibimbap XS-1 (`P4a`) & XS-2 (`P4b`)**: VID `0x3710`, CID `0x57`, 17-byte Output/Input Report `0x08` (XS-1 10-step+`dpiEx` at `0x000C`; XS-2 1-DPI 42k at `0x1B00`).
//! 5. **Pulsar Pro (`P5`)**: VID `0x3710` (`0x7401`/`0x5405`), 64-byte Output/Input Report `0x00`, commands `0xA0..0xC6` + `0xC3` save.

use crate::hid_protocol::ConnectionMode;
use hidapi::{HidApi, HidDevice};
use std::thread;
use std::time::{Duration, Instant};

pub const PULSAR_VID: u16 = 0x3710;
pub const PULSAR_NORDIC_VID: u16 = 0x3554;
pub const PULSAR_ARESON_VID: u16 = 0x25A7;

pub const PULSAR_REPORT8_ID: u8 = 0x08;
pub const PULSAR_ARESON_RESP_ID: u8 = 0x09;
pub const PULSAR_REPORT8_LEN: usize = 17;
pub const PULSAR_FUSION2_LEN: usize = 64;
pub const PULSAR_PRO_LEN: usize = 64;

// Report-8 commands
const R8_CMD_IDENTIFY: u8 = 0x01;
const R8_CMD_ONLINE: u8 = 0x03;
const R8_CMD_BATTERY: u8 = 0x04;
const R8_CMD_WRITE_FLASH: u8 = 0x07;
const R8_CMD_READ_FLASH: u8 = 0x08;
const R8_CMD_NOTIFY: u8 = 0x0A;

// Report-8 flash addresses
const R8_ADDR_POLLING: u16 = 0x0000;
const R8_ADDR_ACTIVE_DPI: u16 = 0x0004;
const R8_ADDR_LOD: u16 = 0x000A;
const R8_ADDR_DPI_TABLE: u16 = 0x000C;
const R8_ADDR_DEBOUNCE: u16 = 0x00A9;
const R8_ADDR_SLEEP: u16 = 0x00AD;
const R8_ADDR_SLEEP_NORDIC: u16 = 0x00B7;
const R8_ADDR_DPI_XS2_TABLE: u16 = 0x1B00;

// Pulsar Pro commands
const PRO_CMD_DPI: u8 = 0xB1;
const PRO_CMD_POLLING: u8 = 0xB2;
const PRO_CMD_LOD: u8 = 0xB3;
const PRO_CMD_BATTERY: u8 = 0xB4;
const PRO_CMD_SLEEP: u8 = 0xC2;
const PRO_CMD_SAVE_ALLOW: u8 = 0xC3;
const PRO_CMD_DEBOUNCE: u8 = 0xC5;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PulsarProtocolFamily {
    AresonJm03,
    Nordic3554,
    Fusion2Xs1,
    BibimbapXs1,
    BibimbapXs2,
    PulsarPro,
}

#[derive(Debug, Clone)]
pub struct PulsarDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
    pub family: PulsarProtocolFamily,
}

pub struct PulsarHidClient {
    device: HidDevice,
    pub info: PulsarDeviceInfo,
}

/// Returns `true` for the 9 OLED eS models that are officially pure driverless (no PC/WebHID software).
pub fn is_pulsar_driverless_es(device_kind: &str) -> bool {
    matches!(
        device_kind,
        "pulsar-x2a-es"
            | "pulsar-x2h-es"
            | "pulsar-xlite-v3-es"
            | "pulsar-x2-v3-es-mini"
            | "pulsar-x2a-v3-es-mini"
            | "pulsar-x2h-v3-es"
            | "pulsar-x2h-v3-es-mini"
            | "pulsar-xlite-v4-es"
            | "pulsar-xlite-v4-es-mini"
    )
}

/// Returns `true` for shared Pulsar Report-8 dongles that support `R8_CMD_IDENTIFY` (`0x01`)
/// to disambiguate paired models via `(cid, mid)` (`0x3710:0x5406` Bibimbap & `0x3554:0xF507/08/09` Nordic).
pub fn is_pulsar_shared_r8_dongle(vid: u16, pid: u16) -> bool {
    (vid == PULSAR_VID && pid == 0x5406)
        || (vid == PULSAR_NORDIC_VID && matches!(pid, 0xF507 | 0xF508 | 0xF509))
}

/// Parses a 17-byte `R8_CMD_IDENTIFY` (`0x01`) response into `(cid, mid)` (`rsp[10]`, `rsp[11]`).
pub fn parse_r8_identify_response(rsp: &[u8]) -> Option<(u8, u8)> {
    if rsp.len() < PULSAR_REPORT8_LEN
        || rsp[0] != PULSAR_REPORT8_ID
        || rsp[1] != R8_CMD_IDENTIFY
        || rsp[2] != 0
    {
        return None;
    }
    Some((rsp[10], rsp[11]))
}

/// Resolves a Pulsar `R8_CMD_IDENTIFY` `(cid, mid)` pair to a `device_kind`.
/// Verified against official Pulsar Bibimbap (`https://bbb.pulsar.gg/cMouse/devicename.json`, `cid = 0x57`)
/// and Nordic `0x3554` (`cid = 0x06`) firmware tables.
pub fn resolve_pulsar_r8_identify(cid: u8, mid: u8) -> Option<&'static str> {
    match cid {
        0x57 => match mid {
            1..=6 | 9 | 10 | 12..=16 | 43 | 44 | 82 | 85 | 86 | 95 | 96 | 130..=132 => {
                Some("pulsar-x2-crazylight-mini")
            }
            7 | 8 | 37 | 40 => Some("pulsar-tenz-signature-edition"),
            17 | 18 | 116 => Some("pulsar-xlite-crazylight-mini"),
            19 | 20 | 102 => Some("pulsar-x3-crazylight-mini"),
            21 | 22 => Some("pulsar-x3-lhd-crazylight-mini"),
            23 | 24 | 97 => Some("pulsar-x2h-crazylight-mini"),
            25 | 26 | 105 => Some("pulsar-x2n-crazylight-mini"),
            27 | 70 | 79..=81 | 83 | 84 | 87..=90 | 109 => Some("pulsar-x2-crazylight-medium"),
            29 | 76 | 98 | 119 => Some("pulsar-x2h-crazylight-medium"),
            34 | 71 | 118 => Some("pulsar-xlite-crazylight-medium"),
            36 | 67 => Some("pulsar-lab-x2f"),
            38 => Some("pulsar-pro-series-jv-x"),
            39 => Some("pulsar-pro-series-susanto-x"),
            68 | 69 | 100 => Some("pulsar-zywoo-the-chosen-mouse-gen-2"),
            72 | 73 | 103 => Some("pulsar-x3-crazylight-medium"),
            74 | 75 | 104 => Some("pulsar-x3-lhd-crazylight-medium"),
            77 | 78 | 106 => Some("pulsar-x2n-crazylight-medium"),
            91 | 127..=129 => Some("pulsar-es-fs-1"),
            92 => Some("pulsar-pro-series-buzz-x"),
            93 => Some("pulsar-pro-series-sta-x"),
            94 => Some("pulsar-pro-series-carpe-x"),
            99 => Some("pulsar-pro-series-jinggg-x"),
            _ => None,
        },
        0x06 => match mid {
            7 => Some("pulsar-xlite-v3"),
            8 => Some("pulsar-x2a"),
            9 => Some("pulsar-x2a-mini"),
            10 => Some("pulsar-x2v2"),
            11 => Some("pulsar-x2v2-mini"),
            12 => Some("pulsar-x2h"),
            13 => Some("pulsar-x2h-mini"),
            14 => Some("pulsar-xlite-v3-mini"),
            15 => Some("pulsar-xlite-v3-large"),
            _ => None,
        },
        _ => None,
    }
}

/// Returns `true` if the `MouseSpec` protocol field routes this device to the Pulsar driver.
pub fn is_pulsar_device_kind(kind: &str) -> bool {
    if is_pulsar_driverless_es(kind) {
        return false;
    }
    let proto = crate::mouse_specs::get_spec_for_device(kind).protocol;
    proto == "pulsar" || proto.starts_with("pulsar_")
}

/// Classifies a Pulsar model into its wire-level protocol family.
/// Returns `None` for pure driverless OLED eS models or non-Pulsar device kinds.
pub fn classify_pulsar_family(
    device_kind: &str,
    vid: u16,
    pid: u16,
) -> Option<PulsarProtocolFamily> {
    if is_pulsar_driverless_es(device_kind) {
        return None;
    }
    if vid == PULSAR_ARESON_VID {
        return Some(PulsarProtocolFamily::AresonJm03);
    }
    if vid == PULSAR_NORDIC_VID {
        return Some(PulsarProtocolFamily::Nordic3554);
    }
    if vid == PULSAR_VID && matches!(pid, 0x7401 | 0x5405) {
        return Some(PulsarProtocolFamily::PulsarPro);
    }
    match device_kind {
        // P1: Areson JM03 (0x25A7)
        "pulsar-xlite-wireless"
        | "pulsar-xlite-v2"
        | "pulsar-xlite-v2-mini"
        | "pulsar-x2"
        | "pulsar-x2-mini" => Some(PulsarProtocolFamily::AresonJm03),

        // P2: Nordic (0x3554)
        "pulsar-x2v2"
        | "pulsar-x2v2-mini"
        | "pulsar-x2h"
        | "pulsar-x2h-mini"
        | "pulsar-x2a"
        | "pulsar-x2a-mini"
        | "pulsar-xlite-v3"
        | "pulsar-xlite-v3-mini"
        | "pulsar-xlite-v3-large" => Some(PulsarProtocolFamily::Nordic3554),

        // P3: Sonix / Fusion 2 / XS-1 (64-byte Feature Report 0x00)
        "pulsar-xlite-wired-2021"
        | "pulsar-xlite-v3-wired"
        | "pulsar-x2-wired"
        | "pulsar-x2h-wired"
        | "pulsar-x2a-wired"
        | "pulsar-feinmann-f01"
        | "pulsar-x2-v3"
        | "pulsar-x2-v3-mini"
        | "pulsar-x2a-v3"
        | "pulsar-x2a-v3-mini"
        | "pulsar-x2h-v3"
        | "pulsar-x2h-v3-mini"
        | "pulsar-x3"
        | "pulsar-x3-mini"
        | "pulsar-x3-lhd"
        | "pulsar-xlite-v4"
        | "pulsar-xlite-v4-mini"
        | "pulsar-xlite-v4-large" => Some(PulsarProtocolFamily::Fusion2Xs1),

        // P5: Pulsar Pro (64-byte Output/Input Report 0x00)
        "pulsar-zywoo-the-chosen-mouse" | "pulsar-zywoo-the-chosen-mouse-mini" => {
            Some(PulsarProtocolFamily::PulsarPro)
        }

        // P4b: Bibimbap XS-2 (42,000 DPI, 1-DPI step at 0x1B00)
        "pulsar-es-xlite"
        | "pulsar-la-2-crazylight"
        | "pulsar-lab-x2f-crazylight"
        | "pulsar-pro-series-susanto-x-2-0"
        | "pulsar-pro-series-susanto-x-2-0-large"
        | "pulsar-tenz-signature-edition-2-0"
        | "pulsar-tenz-signature-edition-2-0-mini"
        | "pulsar-x2-crazylight-2-mini"
        | "pulsar-x2-crazylight-2-medium"
        | "pulsar-x2n-crazylight-2-mini"
        | "pulsar-x2n-crazylight-2-medium"
        | "pulsar-x5"
        | "pulsar-zywoo-the-chosen-mouse-gen-3"
        | "pulsar-zywoo-the-chosen-mouse-gen-3-mini" => Some(PulsarProtocolFamily::BibimbapXs2),

        // P4a: Bibimbap XS-1 (32,000 DPI, 10-step + dpiEx at 0x000C)
        k if k.starts_with("pulsar-") => Some(PulsarProtocolFamily::BibimbapXs1),
        _ => None,
    }
}

// ---------------------------------------------------------------------------
// Wire-level codec helpers (pure functions)
// ---------------------------------------------------------------------------

/// Computes Report-8 packet checksum: `(0x55 - sum(bytes[0..16])) & 0xFF`.
pub fn pulsar_report8_checksum(report: &[u8; PULSAR_REPORT8_LEN]) -> u8 {
    let sum: u32 = report[..16].iter().map(|&b| b as u32).sum();
    0x55u8.wrapping_sub((sum & 0xFF) as u8)
}

/// Computes inner flash record checksum: `(0x55 - sum(data)) & 0xFF`.
pub fn pulsar_data_checksum(data: &[u8]) -> u8 {
    let sum: u32 = data.iter().map(|&b| b as u32).sum();
    0x55u8.wrapping_sub((sum & 0xFF) as u8)
}

/// Builds a 17-byte Report-8 request (including leading Report ID `0x08`).
pub fn build_report8_packet(cmd: u8, addr: u16, data: &[u8]) -> [u8; PULSAR_REPORT8_LEN] {
    let mut buf = [0u8; PULSAR_REPORT8_LEN];
    buf[0] = PULSAR_REPORT8_ID;
    buf[1] = cmd;
    buf[2] = 0x00;
    buf[3] = (addr >> 8) as u8;
    buf[4] = (addr & 0xFF) as u8;
    let n = data.len().min(10);
    buf[5] = n as u8;
    buf[6..6 + n].copy_from_slice(&data[..n]);
    buf[16] = pulsar_report8_checksum(&buf);
    buf
}

/// Encodes polling rate (Hz) for Report-8 families (`P1`/`P2`/`P4`).
pub fn pulsar_encode_polling_rate_r8(hz: u16) -> Option<u8> {
    match hz {
        125 => Some(0x08),
        250 => Some(0x04),
        500 => Some(0x02),
        1000 => Some(0x01),
        2000 => Some(0x10),
        4000 => Some(0x20),
        8000 => Some(0x40),
        _ => None,
    }
}

/// Decodes Report-8 polling rate byte to Hz.
pub fn pulsar_decode_polling_rate_r8(code: u8) -> Option<u16> {
    match code {
        0x08 => Some(125),
        0x04 => Some(250),
        0x02 => Some(500),
        0x01 => Some(1000),
        0x10 => Some(2000),
        0x20 => Some(4000),
        0x40 => Some(8000),
        _ => None,
    }
}

/// Encodes DPI for P1 (Areson) and P2 (Nordic `0x3554`): flat 50-DPI step (50..=26000).
pub fn pulsar_encode_dpi_flat50(dpi: u16) -> Option<[u8; 4]> {
    if !(50..=26000).contains(&dpi) || dpi % 50 != 0 {
        return None;
    }
    let enc = (dpi / 50) - 1;
    let low = (enc & 0xFF) as u8;
    let high = ((enc >> 8) & 0x03) as u8;
    let flags = (high << 2) | (high << 6);
    let cksum = pulsar_data_checksum(&[low, low, flags]);
    Some([low, low, flags, cksum])
}

/// Decodes a 4-byte flat 50-DPI record (P1/P2).
pub fn pulsar_decode_dpi_flat50(data: &[u8; 4]) -> Option<u16> {
    if data[0] != data[1] || pulsar_data_checksum(&data[..3]) != data[3] {
        return None;
    }
    let high = ((data[2] >> 2) & 0x03) as u16;
    let enc = (high << 8) | (data[0] as u16);
    Some((enc + 1) * 50)
}

/// Encodes DPI for P4a (Bibimbap XS-1): 10-step <=10000, 50-step <=30000, 100-step <=32000.
pub fn pulsar_encode_dpi_xs1(dpi: u16) -> Option<[u8; 4]> {
    if !(10..=32000).contains(&dpi) {
        return None;
    }
    let (raw, dpi_ex): (u16, u8) = if dpi >= 30100 {
        if dpi % 100 != 0 {
            return None;
        }
        ((dpi / 2 - 10050) / 50, 0x33)
    } else if dpi >= 10050 {
        if dpi % 50 != 0 {
            return None;
        }
        ((dpi - 10050) / 50, 0x22)
    } else {
        if dpi % 10 != 0 {
            return None;
        }
        (dpi / 10 - 1, 0x00)
    };
    let low = (raw & 0xFF) as u8;
    let high = ((raw >> 8) & 0x03) as u8;
    let flags = (high << 2) | (high << 6) | dpi_ex | (dpi_ex << 4);
    let cksum = pulsar_data_checksum(&[low, low, flags]);
    Some([low, low, flags, cksum])
}

/// Decodes a 4-byte Bibimbap XS-1 DPI record (P4a).
pub fn pulsar_decode_dpi_xs1(data: &[u8; 4]) -> Option<u16> {
    if data[0] != data[1] || pulsar_data_checksum(&data[..3]) != data[3] {
        return None;
    }
    let flags = data[2];
    let raw = (data[0] as u32) + ((((flags & 0x0C) >> 2) as u32) << 8);
    let mut dpi = (raw + 1) * 10;
    if (flags & 0x02) != 0 {
        dpi = dpi * 5 + 10000;
    }
    if (flags & 0x01) != 0 {
        dpi *= 2;
    }
    u16::try_from(dpi).ok()
}

/// Encodes DPI for P4b (Bibimbap XS-2, 50..=42000, 1-DPI step, 6-byte record at `0x1B00`).
pub fn pulsar_encode_dpi_xs2(dpi_x: u16, dpi_y: u16) -> Option<[u8; 6]> {
    if !(50..=42000).contains(&dpi_x) || !(50..=42000).contains(&dpi_y) {
        return None;
    }
    let vx = (dpi_x - 1).to_le_bytes();
    let vy = (dpi_y - 1).to_le_bytes();
    let body = [vx[0], vx[1], vy[0], vy[1], 0x00];
    let cksum = pulsar_data_checksum(&body);
    Some([body[0], body[1], body[2], body[3], body[4], cksum])
}

/// Decodes a 6-byte Bibimbap XS-2 DPI record into `(dpi_x, dpi_y)`.
pub fn pulsar_decode_dpi_xs2(data: &[u8; 6]) -> Option<(u16, u16)> {
    if pulsar_data_checksum(&data[..5]) != data[5] {
        return None;
    }
    let x = u16::from_le_bytes([data[0], data[1]]).checked_add(1)?;
    let y = u16::from_le_bytes([data[2], data[3]]).checked_add(1)?;
    Some((x, y))
}

/// Computes Sonix / Fusion 2 16-bit LE checksum over `packet[0..62]`.
pub fn pulsar_fusion2_checksum(packet: &[u8; PULSAR_FUSION2_LEN]) -> u16 {
    let sum: u32 = packet[..62].iter().map(|&b| b as u32).sum();
    (sum & 0xFFFF) as u16
}

/// Builds a 64-byte Sonix / Fusion 2 Feature Report packet (without leading Report ID `0x00`).
pub fn build_fusion2_packet(
    cat: u8,
    reg: u8,
    sub: u8,
    profile: u8,
    payload: &[u8],
) -> [u8; PULSAR_FUSION2_LEN] {
    let mut buf = [0u8; PULSAR_FUSION2_LEN];
    buf[0] = 0x00;
    buf[1] = cat;
    buf[2] = reg;
    buf[3] = sub;
    buf[6] = profile;
    let n = payload.len().min(55);
    buf[7..7 + n].copy_from_slice(&payload[..n]);
    let cs = pulsar_fusion2_checksum(&buf).to_le_bytes();
    buf[62] = cs[0];
    buf[63] = cs[1];
    buf
}

/// Encodes polling rate (Hz) for Sonix / Fusion 2 (`0x01..0x40` bitmask).
pub fn pulsar_encode_polling_rate_fusion2(hz: u16) -> Option<u8> {
    match hz {
        125 => Some(0x01),
        250 => Some(0x02),
        500 => Some(0x04),
        1000 => Some(0x08),
        2000 => Some(0x10),
        4000 => Some(0x20),
        8000 => Some(0x40),
        _ => None,
    }
}

/// Decodes Sonix / Fusion 2 polling rate byte to Hz.
pub fn pulsar_decode_polling_rate_fusion2(code: u8) -> Option<u16> {
    match code {
        0x01 => Some(125),
        0x02 => Some(250),
        0x04 => Some(500),
        0x08 => Some(1000),
        0x10 => Some(2000),
        0x20 => Some(4000),
        0x40 => Some(8000),
        _ => None,
    }
}

/// Builds a 64-byte Pulsar Pro command packet (`P5`, Report ID `0x00`, no checksum).
pub fn build_pro_packet(cmd: u8, is_write: bool, params: &[u8]) -> [u8; PULSAR_PRO_LEN] {
    let mut buf = [0u8; PULSAR_PRO_LEN];
    buf[0] = cmd;
    buf[1] = if is_write { 1 } else { 0 };
    let n = params.len().min(PULSAR_PRO_LEN - 2);
    buf[2..2 + n].copy_from_slice(&params[..n]);
    buf
}

// ---------------------------------------------------------------------------
// PulsarHidClient implementation
// ---------------------------------------------------------------------------

impl PulsarHidClient {
    pub fn open_for_device_kind(
        device_kind: &str,
        preferred: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        if preferred == Some(ConnectionMode::Bluetooth) {
            return Err("Bluetooth mode does not use Pulsar USB HID".to_string());
        }
        if is_pulsar_driverless_es(device_kind) {
            return Err(format!("{device_kind} is a pure driverless OLED eS model"));
        }
        let spec = crate::mouse_specs::get_spec_for_device(device_kind);
        let spec_vid = spec.vendor_id_u16().unwrap_or(PULSAR_VID);
        let api = HidApi::new().map_err(|e| format!("HidApi init failed: {e}"))?;

        let mut candidates: Vec<(u16, u16, bool)> = Vec::new();
        if preferred != Some(ConnectionMode::Wireless24G) {
            for pid in spec.wired_pids_u16() {
                candidates.push((spec_vid, pid, true));
            }
        }
        if preferred != Some(ConnectionMode::Wired) {
            for pid in spec.wireless_pids_u16() {
                candidates.push((spec_vid, pid, false));
            }
        }

        for (vid, pid, is_wired) in candidates {
            let Some(family) = classify_pulsar_family(device_kind, vid, pid) else {
                continue;
            };
            let mut devs: Vec<_> = api
                .device_list()
                .filter(|d| d.vendor_id() == vid && d.product_id() == pid)
                .collect();
            devs.sort_by_key(|d| match family {
                PulsarProtocolFamily::Fusion2Xs1 => (
                    if d.usage_page() == 0xFFFF && d.usage() == 0x0001 {
                        0
                    } else if d.interface_number() == 3 {
                        1
                    } else {
                        2
                    },
                    d.interface_number(),
                ),
                PulsarProtocolFamily::PulsarPro => (
                    if d.usage_page() == 0x0001 && d.usage() == 0x0000 {
                        0
                    } else {
                        1
                    },
                    d.interface_number(),
                ),
                _ => (
                    if d.interface_number() == 1 { 0 } else { 1 },
                    d.interface_number(),
                ),
            });

            for dev_info in devs {
                if let Ok(device) = dev_info.open_device(&api) {
                    let product_name = dev_info
                        .product_string()
                        .unwrap_or(&spec.display_name)
                        .to_string();
                    let mode = if is_wired {
                        ConnectionMode::Wired
                    } else {
                        ConnectionMode::Wireless24G
                    };
                    let client = Self {
                        device,
                        info: PulsarDeviceInfo {
                            vid,
                            pid,
                            connection_mode: mode,
                            device_kind: device_kind.to_string(),
                            product_name,
                            family,
                        },
                    };
                    if client.probe_alive() {
                        return Ok(client);
                    }
                }
            }
        }

        Err(format!("No Pulsar USB HID device found for {device_kind}"))
    }

    pub fn connect_for_kind(
        target_kind: &str,
        preferred: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        Self::open_for_device_kind(target_kind, preferred)
    }

    fn probe_alive(&self) -> bool {
        match self.info.family {
            PulsarProtocolFamily::AresonJm03
            | PulsarProtocolFamily::Nordic3554
            | PulsarProtocolFamily::BibimbapXs1
            | PulsarProtocolFamily::BibimbapXs2 => {
                self.r8_identify().is_ok() || self.get_dpi().is_some()
            }
            PulsarProtocolFamily::Fusion2Xs1 => {
                self.get_polling_rate().is_some() || self.get_battery().is_some()
            }
            PulsarProtocolFamily::PulsarPro => {
                self.get_polling_rate().is_some() || self.get_battery().is_some()
            }
        }
    }

    // -----------------------------------------------------------------------
    // Report-8 transport (P1 / P2 / P4a / P4b)
    // -----------------------------------------------------------------------

    fn r8_exchange(&self, req: &[u8; PULSAR_REPORT8_LEN]) -> Result<[u8; PULSAR_REPORT8_LEN], String> {
        if self.info.family == PulsarProtocolFamily::AresonJm03 {
            self.device
                .send_feature_report(req)
                .map_err(|e| format!("Pulsar Areson feature write failed: {e}"))?;
        } else {
            self.device
                .write(req)
                .map_err(|e| format!("Pulsar Report-8 write failed: {e}"))?;
        }

        let expected_id = if self.info.family == PulsarProtocolFamily::AresonJm03 {
            PULSAR_ARESON_RESP_ID
        } else {
            PULSAR_REPORT8_ID
        };
        let cmd = req[1];
        let deadline = Instant::now() + Duration::from_millis(600);
        let mut raw = [0u8; 64];

        while Instant::now() < deadline {
            let n = self
                .device
                .read_timeout(&mut raw, 80)
                .map_err(|e| format!("Pulsar Report-8 read failed: {e}"))?;
            if n < PULSAR_REPORT8_LEN {
                continue;
            }
            if raw[0] != expected_id && raw[0] != PULSAR_REPORT8_ID {
                continue;
            }
            if raw[1] == R8_CMD_NOTIFY {
                continue;
            }
            if raw[1] == cmd {
                let mut out = [0u8; PULSAR_REPORT8_LEN];
                out.copy_from_slice(&raw[..PULSAR_REPORT8_LEN]);
                return Ok(out);
            }
        }
        Err(format!("Pulsar Report-8 timeout on cmd 0x{cmd:02X}"))
    }

    fn r8_identify(&self) -> Result<(u8, u8), String> {
        let req = build_report8_packet(R8_CMD_IDENTIFY, 0, &[0x12, 0x34, 0x56, 0x78, 0, 0, 0, 0]);
        let rsp = self.r8_exchange(&req)?;
        if rsp[2] != 0 {
            return Err(format!("Pulsar identify rejected (status {})", rsp[2]));
        }
        Ok((rsp[10], rsp[11]))
    }

    fn r8_set_online(&self, enable: bool) -> Result<(), String> {
        let mut req = build_report8_packet(R8_CMD_ONLINE, 0, &[if enable { 1 } else { 0 }]);
        req[5] = 0;
        req[6] = if enable { 1 } else { 0 };
        req[16] = pulsar_report8_checksum(&req);
        for _ in 0..10 {
            let rsp = self.r8_exchange(&req)?;
            if rsp[2] != 0 {
                return Err(format!("Pulsar online cmd rejected (status {})", rsp[2]));
            }
            if rsp[10] != 1 {
                if enable && rsp[6] != 1 {
                    return Err("Pulsar mouse is offline/asleep".to_string());
                }
                return Ok(());
            }
            thread::sleep(Duration::from_millis(10));
        }
        Err("Pulsar receiver stayed busy".to_string())
    }

    fn r8_read_flash(&self, addr: u16, len: usize) -> Result<Vec<u8>, String> {
        let mut out = vec![0u8; len];
        let mut offset = 0;
        while offset < len {
            let chunk = (len - offset).min(10);
            let mut req = [0u8; PULSAR_REPORT8_LEN];
            req[0] = PULSAR_REPORT8_ID;
            req[1] = R8_CMD_READ_FLASH;
            let cur = addr + offset as u16;
            req[3] = (cur >> 8) as u8;
            req[4] = (cur & 0xFF) as u8;
            req[5] = chunk as u8;
            req[16] = pulsar_report8_checksum(&req);
            let rsp = self.r8_exchange(&req)?;
            if rsp[2] != 0 {
                return Err(format!("Pulsar flash read rejected at 0x{cur:04X}"));
            }
            out[offset..offset + chunk].copy_from_slice(&rsp[6..6 + chunk]);
            offset += chunk;
        }
        Ok(out)
    }

    fn r8_write_flash(&self, addr: u16, data: &[u8]) -> Result<(), String> {
        let mut offset = 0;
        while offset < data.len() {
            let chunk = (data.len() - offset).min(10);
            let cur = addr + offset as u16;
            let req = build_report8_packet(
                R8_CMD_WRITE_FLASH,
                cur,
                &data[offset..offset + chunk],
            );
            let rsp = self.r8_exchange(&req)?;
            if rsp[2] != 0 {
                return Err(format!("Pulsar flash write rejected at 0x{cur:04X}"));
            }
            offset += chunk;
        }
        Ok(())
    }

    fn r8_write_checked_byte(&self, addr: u16, value: u8) -> Result<(), String> {
        let pair = [value, pulsar_data_checksum(&[value])];
        self.r8_write_flash(addr, &pair)
    }

    // -----------------------------------------------------------------------
    // Fusion 2 / Sonix 64-byte Feature Report transport (P3)
    // -----------------------------------------------------------------------

    fn fusion2_transact(
        &self,
        cat: u8,
        reg: u8,
        sub: u8,
        profile: u8,
        payload: &[u8],
    ) -> Result<[u8; PULSAR_FUSION2_LEN], String> {
        let body = build_fusion2_packet(cat, reg, sub, profile, payload);
        let mut out = [0u8; PULSAR_FUSION2_LEN + 1];
        out[0] = 0x00;
        out[1..].copy_from_slice(&body);
        self.device
            .send_feature_report(&out)
            .map_err(|e| format!("Pulsar Fusion2 feature write failed: {e}"))?;

        let deadline = Instant::now() + Duration::from_millis(900);
        let mut raw = [0u8; PULSAR_FUSION2_LEN + 1];
        while Instant::now() < deadline {
            raw[0] = 0x00;
            if let Ok(n) = self.device.get_feature_report(&mut raw) {
                if n >= PULSAR_FUSION2_LEN {
                    let offset = if n == PULSAR_FUSION2_LEN + 1 { 1 } else { 0 };
                    let mut rsp = [0u8; PULSAR_FUSION2_LEN];
                    rsp.copy_from_slice(&raw[offset..offset + PULSAR_FUSION2_LEN]);
                    if rsp[1] == cat && rsp[2] == reg {
                        if rsp[0] == 0x05 {
                            return Err("Pulsar Fusion2 mouse asleep / no RF link".to_string());
                        }
                        if rsp[0] == 0x01 {
                            if (reg & 0x80) == 0 {
                                thread::sleep(Duration::from_millis(30));
                            }
                            return Ok(rsp);
                        }
                    }
                }
            }
            thread::sleep(Duration::from_millis(15));
        }
        Err(format!("Pulsar Fusion2 timeout on 0x{cat:02X}/0x{reg:02X}"))
    }

    // -----------------------------------------------------------------------
    // Pulsar Pro 64-byte Output/Input transport (P5)
    // -----------------------------------------------------------------------

    fn pro_exchange(
        &self,
        cmd: u8,
        is_write: bool,
        params: &[u8],
    ) -> Result<[u8; PULSAR_PRO_LEN], String> {
        let body = build_pro_packet(cmd, is_write, params);
        let mut out = [0u8; PULSAR_PRO_LEN + 1];
        out[0] = 0x00;
        out[1..].copy_from_slice(&body);

        for _ in 0..8 {
            self.device
                .write(&out)
                .map_err(|e| format!("Pulsar Pro write failed: {e}"))?;
            let deadline = Instant::now() + Duration::from_millis(500);
            let mut raw = [0u8; PULSAR_PRO_LEN + 1];
            let mut retry_busy = false;
            while Instant::now() < deadline {
                let n = self
                    .device
                    .read_timeout(&mut raw, 80)
                    .map_err(|e| format!("Pulsar Pro read failed: {e}"))?;
                if n < PULSAR_PRO_LEN {
                    continue;
                }
                let offset = if n == PULSAR_PRO_LEN + 1 && raw[0] == 0x00 {
                    1
                } else {
                    0
                };
                let mut rsp = [0u8; PULSAR_PRO_LEN];
                rsp.copy_from_slice(&raw[offset..offset + PULSAR_PRO_LEN]);
                if rsp[0] == 0xA6 {
                    return Err(format!("Pulsar Pro rejected cmd 0x{cmd:02X}"));
                }
                if rsp[0] == 0xA7 {
                    retry_busy = true;
                    break;
                }
                if rsp[0] == cmd {
                    return Ok(rsp);
                }
            }
            if !retry_busy {
                return Err(format!("Pulsar Pro timeout on cmd 0x{cmd:02X}"));
            }
            thread::sleep(Duration::from_millis(50));
        }
        Err(format!("Pulsar Pro stayed busy on cmd 0x{cmd:02X}"))
    }

    fn pro_commit_if_wireless(&self) -> Result<(), String> {
        if self.info.connection_mode == ConnectionMode::Wireless24G {
            let _ = self.pro_exchange(PRO_CMD_SAVE_ALLOW, true, &[])?;
        }
        Ok(())
    }

    // -----------------------------------------------------------------------
    // Unified Public API
    // -----------------------------------------------------------------------

    /// Reads `(is_charging, battery_percent)`.
    pub fn get_battery(&self) -> Option<(bool, u8)> {
        match self.info.family {
            PulsarProtocolFamily::AresonJm03
            | PulsarProtocolFamily::Nordic3554
            | PulsarProtocolFamily::BibimbapXs1
            | PulsarProtocolFamily::BibimbapXs2 => {
                let req = build_report8_packet(R8_CMD_BATTERY, 0, &[]);
                let rsp = self.r8_exchange(&req).ok()?;
                if rsp[2] != 0 || rsp[6] > 100 {
                    return None;
                }
                Some((rsp[7] == 1, rsp[6]))
            }
            PulsarProtocolFamily::Fusion2Xs1 => {
                let pct_rsp = self.fusion2_transact(0x08, 0x81, 0x01, 0x00, &[]).ok()?;
                let pct = pct_rsp[6];
                if pct > 100 {
                    return None;
                }
                let chg = self
                    .fusion2_transact(0x08, 0x83, 0x01, 0x00, &[])
                    .map(|r| r[6] != 0)
                    .unwrap_or(false);
                Some((chg, pct))
            }
            PulsarProtocolFamily::PulsarPro => {
                let rsp = self.pro_exchange(PRO_CMD_BATTERY, false, &[]).ok()?;
                let pct = rsp[1].min(100);
                let chg = rsp[6] == 1;
                Some((chg, pct))
            }
        }
    }

    /// Reads active `(dpi_x, dpi_y)`.
    pub fn get_dpi(&self) -> Option<(u16, u16)> {
        match self.info.family {
            PulsarProtocolFamily::AresonJm03
            | PulsarProtocolFamily::Nordic3554
            | PulsarProtocolFamily::BibimbapXs1 => {
                let _ = self.r8_set_online(true);
                let res = (|| {
                    let cur = self.r8_read_flash(R8_ADDR_ACTIVE_DPI, 2).ok()?;
                    let stage = (cur[0] as u16).min(7);
                    let raw = self.r8_read_flash(R8_ADDR_DPI_TABLE + stage * 4, 4).ok()?;
                    let rec: [u8; 4] = raw.try_into().ok()?;
                    let dpi = if self.info.family == PulsarProtocolFamily::BibimbapXs1 {
                        pulsar_decode_dpi_xs1(&rec)?
                    } else {
                        pulsar_decode_dpi_flat50(&rec)?
                    };
                    Some((dpi, dpi))
                })();
                let _ = self.r8_set_online(false);
                res
            }
            PulsarProtocolFamily::BibimbapXs2 => {
                let _ = self.r8_set_online(true);
                let res = (|| {
                    let cur = self.r8_read_flash(R8_ADDR_ACTIVE_DPI, 2).ok()?;
                    let stage = (cur[0] as u16).min(5);
                    let raw = self
                        .r8_read_flash(R8_ADDR_DPI_XS2_TABLE + stage * 6, 6)
                        .ok()?;
                    let rec: [u8; 6] = raw.try_into().ok()?;
                    pulsar_decode_dpi_xs2(&rec)
                })();
                let _ = self.r8_set_online(false);
                res
            }
            PulsarProtocolFamily::Fusion2Xs1 => {
                let prof = self
                    .fusion2_transact(0x02, 0x86, 0x01, 0x00, &[])
                    .map(|r| r[6].max(1))
                    .unwrap_or(1);
                let rsp = self.fusion2_transact(0x05, 0x84, 0x15, prof, &[]).ok()?;
                let active = rsp[7].saturating_sub(1) as usize;
                let count = rsp[8] as usize;
                if active >= count || 9 + active * 5 + 5 > PULSAR_FUSION2_LEN {
                    return None;
                }
                let base = 9 + active * 5;
                let x = u16::from_le_bytes([rsp[base + 1], rsp[base + 2]]);
                let y = u16::from_le_bytes([rsp[base + 3], rsp[base + 4]]);
                Some((x, y))
            }
            PulsarProtocolFamily::PulsarPro => {
                let rsp = self.pro_exchange(PRO_CMD_DPI, false, &[]).ok()?;
                let count = rsp[2] as usize;
                let idx = rsp[3] as usize;
                if count == 0 || idx >= count || 4 + idx * 4 + 4 > PULSAR_PRO_LEN {
                    return None;
                }
                let base = 4 + idx * 4;
                let x = u16::from_le_bytes([rsp[base], rsp[base + 1]]);
                let y = u16::from_le_bytes([rsp[base + 2], rsp[base + 3]]);
                Some((x, y))
            }
        }
    }

    /// Sets active DPI stage to `(dpi_x, dpi_y)`.
    pub fn set_dpi(&self, dpi_x: u16, dpi_y: u16) -> Result<(), String> {
        match self.info.family {
            PulsarProtocolFamily::AresonJm03
            | PulsarProtocolFamily::Nordic3554
            | PulsarProtocolFamily::BibimbapXs1 => {
                let rec = if self.info.family == PulsarProtocolFamily::BibimbapXs1 {
                    pulsar_encode_dpi_xs1(dpi_x)
                } else {
                    pulsar_encode_dpi_flat50(dpi_x)
                }
                .ok_or_else(|| format!("Unsupported Pulsar DPI: {dpi_x}"))?;
                self.r8_set_online(true)?;
                let res = (|| {
                    let cur = self.r8_read_flash(R8_ADDR_ACTIVE_DPI, 2)?;
                    let stage = (cur[0] as u16).min(7);
                    self.r8_write_flash(R8_ADDR_DPI_TABLE + stage * 4, &rec)
                })();
                let _ = self.r8_set_online(false);
                res
            }
            PulsarProtocolFamily::BibimbapXs2 => {
                let rec = pulsar_encode_dpi_xs2(dpi_x, dpi_y)
                    .ok_or_else(|| format!("Unsupported Pulsar XS-2 DPI: {dpi_x}x{dpi_y}"))?;
                self.r8_set_online(true)?;
                let res = (|| {
                    let cur = self.r8_read_flash(R8_ADDR_ACTIVE_DPI, 2)?;
                    let stage = (cur[0] as u16).min(5);
                    self.r8_write_flash(R8_ADDR_DPI_XS2_TABLE + stage * 6, &rec)
                })();
                let _ = self.r8_set_online(false);
                res
            }
            PulsarProtocolFamily::Fusion2Xs1 => {
                let prof = self
                    .fusion2_transact(0x02, 0x86, 0x01, 0x00, &[])
                    .map(|r| r[6].max(1))
                    .unwrap_or(1);
                let rsp = self.fusion2_transact(0x05, 0x84, 0x15, prof, &[])?;
                let active = rsp[7].max(1);
                let count = rsp[8].clamp(1, 6);
                let mut payload = Vec::with_capacity(2 + (count as usize) * 5);
                payload.push(active);
                payload.push(count);
                for i in 0..(count as usize) {
                    let base = 9 + i * 5;
                    let (x, y) = if (i as u8 + 1) == active {
                        (dpi_x, dpi_y)
                    } else {
                        (
                            u16::from_le_bytes([rsp[base + 1], rsp[base + 2]]),
                            u16::from_le_bytes([rsp[base + 3], rsp[base + 4]]),
                        )
                    };
                    payload.push((i + 1) as u8);
                    payload.extend_from_slice(&x.to_le_bytes());
                    payload.extend_from_slice(&y.to_le_bytes());
                }
                self.fusion2_transact(0x05, 0x04, 0x21, prof, &payload)?;
                Ok(())
            }
            PulsarProtocolFamily::PulsarPro => {
                let cur = self.pro_exchange(PRO_CMD_DPI, false, &[])?;
                let count = cur[2].clamp(1, 6);
                let idx = cur[3].min(count - 1);
                let mut params = Vec::with_capacity(2 + (count as usize) * 4);
                params.push(count);
                params.push(idx);
                for i in 0..(count as usize) {
                    let base = 4 + i * 4;
                    let (x, y) = if i == idx as usize {
                        (dpi_x, dpi_y)
                    } else {
                        (
                            u16::from_le_bytes([cur[base], cur[base + 1]]),
                            u16::from_le_bytes([cur[base + 2], cur[base + 3]]),
                        )
                    };
                    params.extend_from_slice(&x.to_le_bytes());
                    params.extend_from_slice(&y.to_le_bytes());
                }
                self.pro_exchange(PRO_CMD_DPI, true, &params)?;
                self.pro_commit_if_wireless()
            }
        }
    }

    /// Reads polling rate in Hz.
    pub fn get_polling_rate(&self) -> Option<u16> {
        match self.info.family {
            PulsarProtocolFamily::AresonJm03
            | PulsarProtocolFamily::Nordic3554
            | PulsarProtocolFamily::BibimbapXs1
            | PulsarProtocolFamily::BibimbapXs2 => {
                let _ = self.r8_set_online(true);
                let res = self
                    .r8_read_flash(R8_ADDR_POLLING, 2)
                    .ok()
                    .and_then(|b| pulsar_decode_polling_rate_r8(b[0]));
                let _ = self.r8_set_online(false);
                res
            }
            PulsarProtocolFamily::Fusion2Xs1 => {
                let rsp = self.fusion2_transact(0x01, 0x89, 0x02, 0x00, &[]).ok()?;
                pulsar_decode_polling_rate_fusion2(rsp[7])
            }
            PulsarProtocolFamily::PulsarPro => {
                let rsp = self.pro_exchange(PRO_CMD_POLLING, false, &[]).ok()?;
                Some(u16::from_le_bytes([rsp[2], rsp[3]]))
            }
        }
    }

    /// Sets polling rate in Hz.
    pub fn set_polling_rate(&self, hz: u16) -> Result<(), String> {
        match self.info.family {
            PulsarProtocolFamily::AresonJm03
            | PulsarProtocolFamily::Nordic3554
            | PulsarProtocolFamily::BibimbapXs1
            | PulsarProtocolFamily::BibimbapXs2 => {
                let code = pulsar_encode_polling_rate_r8(hz)
                    .ok_or_else(|| format!("Unsupported Pulsar polling rate: {hz} Hz"))?;
                self.r8_set_online(true)?;
                let res = self.r8_write_checked_byte(R8_ADDR_POLLING, code);
                let _ = self.r8_set_online(false);
                res
            }
            PulsarProtocolFamily::Fusion2Xs1 => {
                let code = pulsar_encode_polling_rate_fusion2(hz)
                    .ok_or_else(|| format!("Unsupported Pulsar Fusion2 polling rate: {hz} Hz"))?;
                self.fusion2_transact(0x01, 0x09, 0x02, 0x00, &[code])?;
                Ok(())
            }
            PulsarProtocolFamily::PulsarPro => {
                self.pro_exchange(PRO_CMD_POLLING, true, &hz.to_le_bytes())?;
                self.pro_commit_if_wireless()
            }
        }
    }

    /// Sets lift-off distance in millimetres (e.g., `0.7`, `1.0`, `2.0`).
    pub fn set_lod(&self, lod_mm: f32) -> Result<(), String> {
        match self.info.family {
            PulsarProtocolFamily::AresonJm03 | PulsarProtocolFamily::Nordic3554 => {
                let code = if lod_mm >= 1.5 { 2 } else { 1 };
                self.r8_set_online(true)?;
                let res = self.r8_write_checked_byte(R8_ADDR_LOD, code);
                let _ = self.r8_set_online(false);
                res
            }
            PulsarProtocolFamily::BibimbapXs1 => {
                let code = if lod_mm < 0.85 {
                    3
                } else if lod_mm < 1.5 {
                    1
                } else {
                    2
                };
                self.r8_set_online(true)?;
                let res = self.r8_write_checked_byte(R8_ADDR_LOD, code);
                let _ = self.r8_set_online(false);
                res
            }
            PulsarProtocolFamily::BibimbapXs2 => {
                let tenths = (lod_mm * 10.0).round().clamp(7.0, 17.0) as u8;
                let code = tenths - 6; // 0.7mm -> 0x01 .. 1.7mm -> 0x0B
                self.r8_set_online(true)?;
                let res = self.r8_write_checked_byte(R8_ADDR_LOD, code);
                let _ = self.r8_set_online(false);
                res
            }
            PulsarProtocolFamily::Fusion2Xs1 => {
                let prof = self
                    .fusion2_transact(0x02, 0x86, 0x01, 0x00, &[])
                    .map(|r| r[6].max(1))
                    .unwrap_or(1);
                let is_legacy_wired = matches!(self.info.pid, 0x1401..=0x1404);
                let payload = if is_legacy_wired {
                    let v = if lod_mm >= 1.5 { 1 } else { 0 };
                    [v, v]
                } else {
                    let tenths = (lod_mm * 10.0).round().clamp(7.0, 20.0) as u8;
                    [0x02, tenths]
                };
                self.fusion2_transact(0x07, 0x02, 0x03, prof, &payload)?;
                Ok(())
            }
            PulsarProtocolFamily::PulsarPro => {
                let code = if lod_mm < 0.85 {
                    1
                } else if lod_mm < 1.5 {
                    2
                } else {
                    3
                };
                self.pro_exchange(PRO_CMD_LOD, true, &[code])?;
                self.pro_commit_if_wireless()
            }
        }
    }

    /// Sets click debounce time in milliseconds.
    pub fn set_debounce(&self, ms: u8) -> Result<(), String> {
        let clamped = ms.min(20);
        match self.info.family {
            PulsarProtocolFamily::AresonJm03
            | PulsarProtocolFamily::Nordic3554
            | PulsarProtocolFamily::BibimbapXs1
            | PulsarProtocolFamily::BibimbapXs2 => {
                self.r8_set_online(true)?;
                let res = self.r8_write_checked_byte(R8_ADDR_DEBOUNCE, clamped);
                let _ = self.r8_set_online(false);
                res
            }
            PulsarProtocolFamily::Fusion2Xs1 => {
                self.fusion2_transact(0x04, 0x03, 0x03, 0x00, &[clamped.min(15)])?;
                Ok(())
            }
            PulsarProtocolFamily::PulsarPro => {
                self.pro_exchange(PRO_CMD_DEBOUNCE, true, &[clamped])?;
                self.pro_commit_if_wireless()
            }
        }
    }

    /// Sets wireless auto-sleep timeout in seconds.
    pub fn set_sleep_secs(&self, secs: u16) -> Result<(), String> {
        match self.info.family {
            PulsarProtocolFamily::AresonJm03 => {
                let units = (secs / 10).clamp(1, 180) as u8;
                self.r8_set_online(true)?;
                let res = self.r8_write_checked_byte(R8_ADDR_SLEEP, units);
                let _ = self.r8_set_online(false);
                res
            }
            PulsarProtocolFamily::Nordic3554 => {
                let units = (secs / 10).clamp(1, 180) as u8;
                self.r8_set_online(true)?;
                let res = self.r8_write_checked_byte(R8_ADDR_SLEEP_NORDIC, units);
                let _ = self.r8_set_online(false);
                res
            }
            PulsarProtocolFamily::BibimbapXs1 | PulsarProtocolFamily::BibimbapXs2 => {
                let units = (secs / 10).clamp(1, 180) as u8;
                self.r8_set_online(true)?;
                let res = self
                    .r8_write_checked_byte(R8_ADDR_SLEEP, units)
                    .and_then(|_| self.r8_write_checked_byte(R8_ADDR_SLEEP_NORDIC, units));
                let _ = self.r8_set_online(false);
                res
            }
            PulsarProtocolFamily::Fusion2Xs1 => {
                let clamped = secs.clamp(30, 900);
                self.fusion2_transact(0x08, 0x05, 0x03, 0x00, &clamped.to_le_bytes())?;
                Ok(())
            }
            PulsarProtocolFamily::PulsarPro => {
                let ms: u32 = (secs.clamp(10, 1800) as u32) * 1000;
                self.pro_exchange(PRO_CMD_SLEEP, true, &ms.to_le_bytes())?;
                self.pro_commit_if_wireless()
            }
        }
    }

    pub fn detect_connected_pulsar_r8_devices(api: &HidApi) -> Vec<(u16, u16, &'static str, bool)> {
        let mut results = Vec::new();
        let mut seen_vp: std::collections::HashSet<(u16, u16)> = std::collections::HashSet::new();

        let mut devs: Vec<_> = api
            .device_list()
            .filter(|d| is_pulsar_shared_r8_dongle(d.vendor_id(), d.product_id()))
            .collect();
        devs.sort_by_key(|d| (if d.interface_number() == 1 { 0 } else { 1 }, d.interface_number()));

        for dev_info in devs {
            let vid = dev_info.vendor_id();
            let pid = dev_info.product_id();
            if seen_vp.contains(&(vid, pid)) {
                continue;
            }
            let Ok(device) = dev_info.open_device(api) else {
                continue;
            };
            let family = if vid == PULSAR_NORDIC_VID {
                PulsarProtocolFamily::Nordic3554
            } else {
                PulsarProtocolFamily::BibimbapXs1
            };
            let client = Self {
                device,
                info: PulsarDeviceInfo {
                    vid,
                    pid,
                    connection_mode: ConnectionMode::Wireless24G,
                    device_kind: String::new(),
                    product_name: dev_info.product_string().unwrap_or("").to_string(),
                    family,
                },
            };
            if let Ok((cid, mid)) = client.r8_identify() {
                if let Some(kind) = resolve_pulsar_r8_identify(cid, mid) {
                    seen_vp.insert((vid, pid));
                    results.push((vid, pid, kind, false));
                }
            }
        }
        results
    }

    pub fn probe_battery_for_kind(
        device_kind: &str,
    ) -> Option<(bool, u8, ConnectionMode, Option<u16>)> {
        let client = Self::open_for_device_kind(device_kind, None).ok()?;
        let (is_charging, pct) = client.get_battery()?;
        Some((is_charging, pct, client.info.connection_mode, None))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn report8_packet_framing_and_checksum() {
        let pkt = build_report8_packet(R8_CMD_BATTERY, 0, &[]);
        assert_eq!(pkt[0], 0x08);
        assert_eq!(pkt[1], 0x04);
        assert_eq!(pkt[16], 0x55u8.wrapping_sub(0x0C));
        let sum: u32 = pkt.iter().map(|&b| b as u32).sum();
        assert_eq!(sum & 0xFF, 0x55);
    }

    #[test]
    fn report8_dpi_codecs_roundtrip() {
        // P1/P2 flat 50-DPI
        for dpi in [50u16, 400, 800, 1600, 3200, 16000, 26000] {
            let rec = pulsar_encode_dpi_flat50(dpi).expect("flat50 encode");
            assert_eq!(pulsar_decode_dpi_flat50(&rec), Some(dpi));
        }
        assert!(pulsar_encode_dpi_flat50(75).is_none());

        // P4a Bibimbap XS-1 (10-step <=10000, 50-step <=30000, 100-step <=32000)
        // Verified against CrazyLight hardware captures: 800 -> [0x4F, 0x4F, 0x00, 0xB7]
        let rec800 = pulsar_encode_dpi_xs1(800).expect("xs1 800");
        assert_eq!(rec800, [0x4F, 0x4F, 0x00, 0xB7]);
        for dpi in [10u16, 400, 800, 1600, 3200, 10000, 12800, 25600, 30100, 32000] {
            let rec = pulsar_encode_dpi_xs1(dpi).expect("xs1 encode");
            assert_eq!(pulsar_decode_dpi_xs1(&rec), Some(dpi));
        }

        // P4b Bibimbap XS-2 (1-DPI, 50..=42000 at 0x1B00)
        // Verified against Feinmann Noctua capture: 400 -> [0x8F, 0x01, 0x8F, 0x01, 0x00, 0x35]
        let xs2_400 = pulsar_encode_dpi_xs2(400, 400).expect("xs2 400");
        assert_eq!(xs2_400, [0x8F, 0x01, 0x8F, 0x01, 0x00, 0x35]);
        let xs2_42k = pulsar_encode_dpi_xs2(42000, 28393).expect("xs2 42k");
        assert_eq!(pulsar_decode_dpi_xs2(&xs2_42k), Some((42000, 28393)));
    }

    #[test]
    fn polling_rate_codecs_roundtrip() {
        for hz in [125u16, 250, 500, 1000, 2000, 4000, 8000] {
            let r8 = pulsar_encode_polling_rate_r8(hz).expect("r8 rate");
            assert_eq!(pulsar_decode_polling_rate_r8(r8), Some(hz));
            let f2 = pulsar_encode_polling_rate_fusion2(hz).expect("f2 rate");
            assert_eq!(pulsar_decode_polling_rate_fusion2(f2), Some(hz));
        }
    }

    #[test]
    fn fusion2_and_pro_packet_framing() {
        let f2 = build_fusion2_packet(0x01, 0x09, 0x02, 0x00, &[0x40]);
        assert_eq!(f2[0], 0x00);
        assert_eq!(f2[1], 0x01);
        assert_eq!(f2[2], 0x09);
        assert_eq!(f2[7], 0x40);
        let expected_cs = (0x01u16 + 0x09 + 0x02 + 0x40).to_le_bytes();
        assert_eq!(&f2[62..64], &expected_cs);

        let pro = build_pro_packet(PRO_CMD_POLLING, true, &8000u16.to_le_bytes());
        assert_eq!(pro[0], PRO_CMD_POLLING);
        assert_eq!(pro[1], 1);
        assert_eq!(u16::from_le_bytes([pro[2], pro[3]]), 8000);
    }

    #[test]
    fn family_classification_covers_all_generations_and_driverless_es() {
        assert_eq!(
            classify_pulsar_family("pulsar-x2", PULSAR_ARESON_VID, 0xFA7C),
            Some(PulsarProtocolFamily::AresonJm03)
        );
        assert_eq!(
            classify_pulsar_family("pulsar-x2v2", PULSAR_NORDIC_VID, 0xF508),
            Some(PulsarProtocolFamily::Nordic3554)
        );
        assert_eq!(
            classify_pulsar_family("pulsar-xlite-v4", PULSAR_VID, 0x5402),
            Some(PulsarProtocolFamily::Fusion2Xs1)
        );
        assert_eq!(
            classify_pulsar_family("pulsar-x2-crazylight-mini", PULSAR_VID, 0x5406),
            Some(PulsarProtocolFamily::BibimbapXs1)
        );
        assert_eq!(
            classify_pulsar_family("pulsar-es-fs-1", PULSAR_VID, 0x5406),
            Some(PulsarProtocolFamily::BibimbapXs1)
        );
        assert_eq!(
            classify_pulsar_family("pulsar-es-xlite", PULSAR_VID, 0x5406),
            Some(PulsarProtocolFamily::BibimbapXs2)
        );
        assert_eq!(
            classify_pulsar_family("pulsar-zywoo-the-chosen-mouse", PULSAR_VID, 0x5405),
            Some(PulsarProtocolFamily::PulsarPro)
        );
        assert_eq!(
            classify_pulsar_family("pulsar-x2h-es", PULSAR_VID, 0x5402),
            None
        );
        assert!(is_pulsar_driverless_es("pulsar-xlite-v4-es-mini"));
        assert!(!is_pulsar_driverless_es("pulsar-es-fs-1"));
    }

    #[test]
    fn r8_identify_resolves_bibimbap_and_nordic_and_rejects_unknown() {
        // Bibimbap CID 0x57
        assert_eq!(resolve_pulsar_r8_identify(0x57, 91), Some("pulsar-es-fs-1"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 129), Some("pulsar-es-fs-1"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 36), Some("pulsar-lab-x2f"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 92), Some("pulsar-pro-series-buzz-x"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 94), Some("pulsar-pro-series-carpe-x"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 99), Some("pulsar-pro-series-jinggg-x"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 93), Some("pulsar-pro-series-sta-x"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 38), Some("pulsar-pro-series-jv-x"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 39), Some("pulsar-pro-series-susanto-x"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 7), Some("pulsar-tenz-signature-edition"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 1), Some("pulsar-x2-crazylight-mini"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 27), Some("pulsar-x2-crazylight-medium"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 23), Some("pulsar-x2h-crazylight-mini"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 29), Some("pulsar-x2h-crazylight-medium"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 25), Some("pulsar-x2n-crazylight-mini"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 77), Some("pulsar-x2n-crazylight-medium"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 19), Some("pulsar-x3-crazylight-mini"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 72), Some("pulsar-x3-crazylight-medium"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 21), Some("pulsar-x3-lhd-crazylight-mini"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 74), Some("pulsar-x3-lhd-crazylight-medium"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 17), Some("pulsar-xlite-crazylight-mini"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 34), Some("pulsar-xlite-crazylight-medium"));
        assert_eq!(resolve_pulsar_r8_identify(0x57, 68), Some("pulsar-zywoo-the-chosen-mouse-gen-2"));

        // Nordic CID 0x06
        assert_eq!(resolve_pulsar_r8_identify(0x06, 7), Some("pulsar-xlite-v3"));
        assert_eq!(resolve_pulsar_r8_identify(0x06, 10), Some("pulsar-x2v2"));
        assert_eq!(resolve_pulsar_r8_identify(0x06, 15), Some("pulsar-xlite-v3-large"));

        // Unknown CID / MID -> None
        assert_eq!(resolve_pulsar_r8_identify(0x57, 0), None);
        assert_eq!(resolve_pulsar_r8_identify(0x57, 255), None);
        assert_eq!(resolve_pulsar_r8_identify(0x06, 6), None);
        assert_eq!(resolve_pulsar_r8_identify(0x06, 16), None);
        assert_eq!(resolve_pulsar_r8_identify(0x99, 1), None);

        // Response parser
        let mut rsp = [0u8; PULSAR_REPORT8_LEN];
        rsp[0] = PULSAR_REPORT8_ID;
        rsp[1] = R8_CMD_IDENTIFY;
        rsp[2] = 0;
        rsp[10] = 0x57;
        rsp[11] = 91;
        assert_eq!(parse_r8_identify_response(&rsp), Some((0x57, 91)));
        rsp[2] = 1;
        assert_eq!(parse_r8_identify_response(&rsp), None);
    }
}
