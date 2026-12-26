//! Endgame Gear unified USB HID driver (`VID 0x3367` & `VID 0x22D4`).
//!
//! Covers all 16 Endgame Gear mice across 5 verified protocol families:
//! 1. **F1 4K Wireless** (`XM2w 4k`, `XM2w 4k v2`, `OP1w 4k`, `OP1w 4k v2`):
//!    `0xFF01:0x0002`, Feature `0xA1` (64B) / `0xA0` (1041B), `0x0F` wireless-only wake,
//!    `0x0E` mouse-PID disambiguation behind `0x1970`/`0x1969`, `0xB4` battery, `0x12` read blob,
//!    `0x14` sensor & `0x15` power/polling block writes.
//! 2. **F2 8K Wired** (`OP1 8k`, `OP1 8k v2`, `XM2 8k`, `XM2 8k v2`, `EL1`):
//!    `0xFF01:0x0002`, Feature `0xA1` (64B) / `0xA0` (1041B), `0x12` load / `0x11` whole-blob RMW store,
//!    including EL1 (`0x1988`) PAW3955 register-encoded LOD (`0xC2..0xD9`).
//! 3. **F3 WE Series** (`XM2we`, `OP1we`):
//!    `0xFF02`, Feature `0x08` (17B) / Input `0x09` (17B), `0x55` complement checksum,
//!    `0x04` battery, `0x08`/`0x07` EEPROM RMW (`0x00..0xB4`).
//! 4. **F4 OT Platform** (`XM1r`, `OP1`, `OP1 RGB`):
//!    `0xFFA1:0x00A5`, Feature `0x00` (65B), 32B password handshake (`GEGJGYIKDCGBE9DWDKB27EAA7K9Z5J1P`),
//!    strict send whitelist `[17, 19, 51, 52]`, 6-block 118B `OtEffect` RMW.
//! 5. **F5 XM1 2020** (`XM1`, `XM1 RGB`, `VID 0x22D4`, `PID 0x1803`):
//!    `0xFF01:0x0002`, Feature `0xA1` / `0xA0`, `0x07` load / `0x03`+`0x08`+`0x04` echo-guarded write
//!    restricted to the 23 hardware-verified byte offsets.

use crate::hid_protocol::ConnectionMode;
use hidapi::{HidApi, HidDevice};
use std::thread;
use std::time::Duration;

pub const EGG_VID: u16 = 0x3367;
pub const EGG_XM1_VID: u16 = 0x22D4;

// Shared 4K/8K/XM1 Feature Report constants
pub const EGG_RPT_BULK: u8 = 0xA0;
pub const EGG_RPT_CMD: u8 = 0xA1;
pub const EGG_CMD_LEN: usize = 64;
pub const EGG_BULK_LEN: usize = 1041;
pub const EGG_BLOB_LEN: usize = 1024;
pub const EGG_BLOB_OFFSET: usize = 16;

// WE Series constants
pub const WE_RPT_OUT: u8 = 0x08;
pub const WE_RPT_IN: u8 = 0x09;
pub const WE_FRAME_LEN: usize = 17;
pub const WE_CHECKSUM_TARGET: u8 = 0x55;
pub const WE_CMD_BATTERY: u8 = 0x04;
pub const WE_CMD_EE_WRITE: u8 = 0x07;
pub const WE_CMD_EE_READ: u8 = 0x08;
pub const WE_CMD_CID_MID: u8 = 0x10;
pub const WE_CID: u8 = 0x35;
pub const WE_DONGLE_PID: u16 = 0x1961;

// OT Platform constants
pub const OT_USAGE_PAGE: u16 = 0xFFA1;
pub const OT_USAGE: u16 = 0x00A5;
pub const OT_PACKET_LEN: usize = 65; // report ID 0x00 + 64B packet
pub const OT_EFFECT_LEN: usize = 118;
pub const OT_PASSWORD: &[u8; 32] = b"GEGJGYIKDCGBE9DWDKB27EAA7K9Z5J1P";
pub const OT_COM_QUERY_FW: u8 = 17;
pub const OT_COM_SET_PASSWD: u8 = 19;
pub const OT_COM_ACK: u8 = 20;
pub const OT_COM_RESPONSE: u8 = 21;
pub const OT_COM_QUERY_PROFILE: u8 = 51;
pub const OT_COM_SET_PROFILE: u8 = 52;

/// Strict whitelist of safe OT commands (excludes flash-erase & firmware-upgrade opcodes).
pub const OT_SAFE_COMMAND_WHITELIST: [u8; 4] = [
    OT_COM_QUERY_FW,
    OT_COM_SET_PASSWD,
    OT_COM_QUERY_PROFILE,
    OT_COM_SET_PROFILE,
];

/// Hardware-diff verified writable blob offsets for XM1 / XM1 RGB (23 bytes total).
pub const XM1_WRITABLE_OFFSETS: [usize; 23] = [
    0x032, // active stage (0..3)
    0x033, 0x034, 0x035, 0x036, 0x037, // stage 0 enable + X/Y
    0x03C, 0x03D, 0x03E, 0x03F, 0x040, // stage 1 enable + X/Y
    0x046, // lift cut-off (5*mm - 4)
    0x051, 0x052, 0x053, 0x054, 0x055, // stage 2 enable + X/Y
    0x057, // ripple control
    0x05B, 0x05C, 0x05D, 0x05E, 0x05F, // stage 3 enable + X/Y
];

/// EL1 (PAW3955) register-encoded LOD table: `[0.7, 1.0, 1.2, 1.5, 1.7]` mm.
pub const EL1_LOD_TABLE: [(f32, u8); 5] = [
    (0.7, 0xC2),
    (1.0, 0xC7),
    (1.2, 0xCE),
    (1.5, 0xD2),
    (1.7, 0xD9),
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EggFamily {
    Wireless4kV1,
    Wireless4kV2,
    Wired8kV1,
    Wired8kV2,
    Wired8kEl1,
    WeSeries,
    OtPlatform,
    Xm1Legacy,
}

#[derive(Debug, Clone)]
pub struct EggDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub mouse_pid: u16,
    pub family: EggFamily,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
}

pub struct EggHidClient {
    device: HidDevice,
    pub info: EggDeviceInfo,
}

pub fn is_egg_device_kind(kind: &str) -> bool {
    let spec = crate::mouse_specs::get_spec_for_device(kind);
    matches!(
        spec.protocol.as_str(),
        "endgame_gear" | "egg" | "egg_4k" | "egg_8k" | "egg_we" | "egg_ot" | "egg_xm1"
    )
}

/// Classifies an Endgame Gear `(vid, pid)` into its wire protocol family.
pub fn classify_egg_family(vid: u16, pid: u16) -> Option<EggFamily> {
    if vid == EGG_XM1_VID && pid == 0x1803 {
        return Some(EggFamily::Xm1Legacy);
    }
    if vid != EGG_VID {
        return None;
    }
    match pid {
        0x1968 | 0x1967 | 0x1972 | 0x1971 => Some(EggFamily::Wireless4kV1),
        0x1982 | 0x1981 | 0x1984 | 0x1983 | 0x1970 | 0x1969 => Some(EggFamily::Wireless4kV2),
        0x1964 | 0x1966 | 0x1976 => Some(EggFamily::Wired8kV1),
        0x1978 | 0x1980 => Some(EggFamily::Wired8kV2),
        0x1988 => Some(EggFamily::Wired8kEl1),
        0x1960 | 0x1962 | 0x1961 => Some(EggFamily::WeSeries),
        0x1903 | 0x1905 | 0x1906 => Some(EggFamily::OtPlatform),
        _ => None,
    }
}

/// Returns true if `pid` is a 4K wireless dongle (`0x1970` or `0x1969`).
pub fn is_egg_4k_dongle_pid(pid: u16) -> bool {
    matches!(pid, 0x1970 | 0x1969)
}

/// Returns true if `pid` is the shared Endgame Gear WE wireless dongle (`0x1961`).
pub fn is_egg_we_dongle_pid(pid: u16) -> bool {
    pid == WE_DONGLE_PID
}

/// Maps Endgame Gear WE Series `(cid, mid)` (`Cfg.ini`: `CID=0x35`, `MID=0x01` XM2we, `MID=0x02` OP1we)
/// to its canonical `device_kind`. Returns `None` for unknown `(cid, mid)`.
pub fn resolve_egg_we_cid_mid(cid: u8, mid: u8) -> Option<&'static str> {
    match (cid, mid) {
        (WE_CID, 0x01) => Some("egg-xm2we"),
        (WE_CID, 0x02) => Some("egg-op1we"),
        _ => None,
    }
}

/// Maps an Endgame Gear 4K mouse PID returned by `egg_4k_read_mouse_pid()` (`0x0E`)
/// to its canonical `device_kind`. Returns `None` for unknown PIDs.
pub fn resolve_egg_4k_mouse_pid(mouse_pid: u16) -> Option<&'static str> {
    match mouse_pid {
        0x1967 | 0x1968 => Some("egg-xm2w-4k"),
        0x1971 | 0x1972 => Some("egg-op1w-4k"),
        0x1981 | 0x1982 => Some("egg-xm2w-4k-v2"),
        0x1983 | 0x1984 => Some("egg-op1w-4k-v2"),
        _ => None,
    }
}

/// Builds a 64-byte Feature Report `0xA1` frame for EGG 4K / 8K / XM1.
pub fn build_egg_cmd_frame(
    cmd: u8,
    target: u8,
    declared_len: u8,
    chunk: u8,
    payload: &[u8],
) -> [u8; EGG_CMD_LEN] {
    let mut buf = [0u8; EGG_CMD_LEN];
    buf[0] = EGG_RPT_CMD;
    buf[1] = cmd;
    buf[2] = target;
    buf[3] = declared_len;
    buf[6] = chunk;
    let copy_len = payload.len().min(EGG_CMD_LEN - EGG_BLOB_OFFSET);
    buf[EGG_BLOB_OFFSET..EGG_BLOB_OFFSET + copy_len].copy_from_slice(&payload[..copy_len]);
    buf
}

/// Extracts the 1024-byte config blob from a 1041-byte `0xA0` response buffer,
/// handling both standard (`buf[1]==0x01`, blob@16) and v2 echo (`buf[1]==0xA1 && buf[2]==0x01`, blob@17).
pub fn extract_egg_blob(resp: &[u8]) -> Option<[u8; EGG_BLOB_LEN]> {
    let (status, off) = if resp.len() >= 17 + EGG_BLOB_LEN && resp[1] == EGG_RPT_CMD && resp[2] == 0x01 {
        (0x01u8, 17usize)
    } else if resp.len() >= EGG_BLOB_OFFSET + EGG_BLOB_LEN {
        (resp[1], EGG_BLOB_OFFSET)
    } else {
        return None;
    };
    if status != 0x01 {
        return None;
    }
    let mut blob = [0u8; EGG_BLOB_LEN];
    blob.copy_from_slice(&resp[off..off + EGG_BLOB_LEN]);
    Some(blob)
}

/// Encodes 4K wireless polling rate (Hz) to EGG enum byte.
pub fn egg_4k_encode_polling(hz: u16, is_v2: bool) -> u8 {
    match hz {
        4000..=u16::MAX => 0x02,
        2000..=3999 => 0x04,
        1000..=1999 => 0x08,
        _ if is_v2 => 0x40, // 125 Hz Office Mode (v2 only)
        _ => 0x08,
    }
}

/// Decodes 4K wireless polling enum byte to Hz.
pub fn egg_4k_decode_polling(code: u8) -> u16 {
    match code {
        0x02 => 4000,
        0x04 => 2000,
        0x08 | 0x80 => 1000,
        0x40 => 125,
        _ => 1000,
    }
}

/// Encodes 8K wired polling rate (Hz) to divider (`8000 / hz`).
pub fn egg_8k_encode_polling(hz: u16) -> u8 {
    match hz {
        8000..=u16::MAX => 1,
        4000..=7999 => 2,
        2000..=3999 => 4,
        1000..=1999 => 8,
        500..=999 => 16,
        250..=499 => 32,
        _ => 64,
    }
}

/// Decodes 8K wired polling divider to Hz.
pub fn egg_8k_decode_polling(div: u8) -> u16 {
    match div {
        1 => 8000,
        2 => 4000,
        4 => 2000,
        8 => 1000,
        16 => 500,
        32 => 250,
        64 => 125,
        _ => 1000,
    }
}

/// Encodes LOD (mm) for 4K/8K/EL1/XM1 families.
pub fn egg_encode_lod(family: EggFamily, lod_mm: f32, glass_mode: bool) -> u8 {
    match family {
        EggFamily::Wired8kEl1 => EL1_LOD_TABLE
            .iter()
            .min_by(|a, b| (a.0 - lod_mm).abs().total_cmp(&(b.0 - lod_mm).abs()))
            .map(|x| x.1)
            .unwrap_or(0xC7),
        EggFamily::Wireless4kV1 => {
            if lod_mm >= 1.5 { 2 } else { 1 }
        }
        EggFamily::Wired8kV1 => {
            if lod_mm < 0.85 {
                0
            } else if lod_mm < 1.5 {
                1
            } else {
                2
            }
        }
        EggFamily::Wireless4kV2 | EggFamily::Wired8kV2 => {
            if glass_mode {
                if lod_mm >= 1.5 { 2 } else { 1 }
            } else {
                let tenths = (lod_mm.clamp(0.7, 1.7) * 10.0).round() as i32;
                (tenths - 7).clamp(0, 10) as u8
            }
        }
        EggFamily::Xm1Legacy => {
            let v = (lod_mm.clamp(1.0, 3.0) * 5.0).round() as i32 - 4;
            v.clamp(1, 15) as u8
        }
        EggFamily::WeSeries | EggFamily::OtPlatform => {
            if lod_mm >= 1.5 { 2 } else { 1 }
        }
    }
}

/// Builds 4K cmd `0x14` (28B sensor & CPI payload) from a 1024B config blob.
pub fn build_egg_4k_sensor_payload(blob: &[u8; EGG_BLOB_LEN]) -> [u8; 28] {
    let mut p = [0u8; 28];
    p[0] = blob[0x07];
    p[1] = blob[0x08];
    p[2] = blob[0x09];
    p[3] = blob[0x0A];
    p[4] = blob[0x0B];
    p[5] = blob[0x01]; // angle tuning
    p[6] = blob[0x0E]; // cpi levels
    p[7] = blob[0x0D]; // active stage
    p[8..28].copy_from_slice(&blob[0x23..0x37]);
    p
}

/// Builds 4K cmd `0x15` (10B on v1, 11B on v2; `len_byte` is ALWAYS `0x0A`).
pub fn build_egg_4k_power_payload(blob: &[u8; EGG_BLOB_LEN], is_v2: bool) -> Vec<u8> {
    let mut p = vec![
        blob[0x0C], // motion sync
        blob[0x05], // polling
        blob[0x06], // flags
        blob[0x04], // power saving
        blob[0x3D], // L click filter
        blob[0x44], // R click filter
        blob[0x4B], // M click filter
        blob[0x52], // Back click filter
        blob[0x59], // Fwd click filter
        blob[0x03], // deep sleep
    ];
    if is_v2 {
        p.push(blob[0x6F]); // glass mode (11th byte)
    }
    p
}

/// Validates that an XM1 patched blob only modifies bytes inside `XM1_WRITABLE_OFFSETS`.
pub fn validate_xm1_blob_patch(original: &[u8; EGG_BLOB_LEN], patched: &[u8; EGG_BLOB_LEN]) -> bool {
    for i in 0..EGG_BLOB_LEN {
        if original[i] != patched[i] && !XM1_WRITABLE_OFFSETS.contains(&i) {
            return false;
        }
    }
    true
}

/// Computes WE-series 0x55 complement checksum over a byte slice.
pub fn we_checksum(bytes: &[u8]) -> u8 {
    let sum = bytes.iter().fold(0u8, |acc, &b| acc.wrapping_add(b));
    WE_CHECKSUM_TARGET.wrapping_sub(sum)
}

/// Builds a 17-byte WE-series Feature Report `0x08` frame with `0x55` checksum at `[16]`.
pub fn build_we_frame(opcode: u8, payload: &[u8]) -> [u8; WE_FRAME_LEN] {
    let mut frame = [0u8; WE_FRAME_LEN];
    frame[0] = WE_RPT_OUT;
    frame[1] = opcode;
    frame[2] = 0x00;
    let n = payload.len().min(13);
    frame[3..3 + n].copy_from_slice(&payload[..n]);
    frame[16] = we_checksum(&frame[..16]);
    frame
}

/// Verifies a 17-byte WE-series frame (`sum(frame[0..17]) & 0xFF == 0x55`).
pub fn verify_we_frame(frame: &[u8]) -> bool {
    frame.len() >= WE_FRAME_LEN
        && frame[..WE_FRAME_LEN]
            .iter()
            .fold(0u8, |acc, &b| acc.wrapping_add(b))
            == WE_CHECKSUM_TARGET
}

/// Encodes a WE-series CPI stage `[x_lo, y_lo, mul_hi, crc]` (50..=19000).
pub fn we_encode_cpi_record(x_cpi: u16, y_cpi: u16) -> [u8; 4] {
    let enc = |v: u16| -> (u8, u8, u8) {
        let clamped = v.clamp(50, 19000);
        if clamped <= 10000 {
            let hw = ((clamped + 25) / 50).saturating_sub(1);
            ((hw & 0xFF) as u8, ((hw >> 8) & 0x03) as u8, 0u8)
        } else {
            let hw = ((clamped + 50) / 100).saturating_sub(1).min(1023);
            ((hw & 0xFF) as u8, ((hw >> 8) & 0x03) as u8, 1u8)
        }
    };
    let (x_lo, x_hi, x_mul) = enc(x_cpi);
    let (y_lo, y_hi, y_mul) = enc(y_cpi);
    let m = (x_mul & 0x03) | ((x_hi & 0x03) << 2) | ((y_mul & 0x03) << 4) | ((y_hi & 0x03) << 6);
    [x_lo, y_lo, m, we_checksum(&[x_lo, y_lo, m])]
}

/// Decodes a WE-series 4-byte CPI record into `(x_cpi, y_cpi)` after CRC check.
pub fn we_decode_cpi_record(rec: &[u8; 4]) -> Option<(u16, u16)> {
    if we_checksum(&rec[..3]) != rec[3] {
        return None;
    }
    let m = rec[2];
    let x_hw = ((((m & 0x0C) as u16) << 6) | (rec[0] as u16)) + 1;
    let y_hw = ((((m & 0xC0) as u16) << 2) | (rec[1] as u16)) + 1;
    let step_x: u16 = if (m & 0x03) != 0 { 100 } else { 50 };
    let step_y: u16 = if ((m >> 4) & 0x03) != 0 { 100 } else { 50 };
    Some((x_hw.saturating_mul(step_x), y_hw.saturating_mul(step_y)))
}

/// Builds a 65-byte Windows `hidapi` Feature Report `0x00` packet for OT platform.
/// Enforces `OT_SAFE_COMMAND_WHITELIST` so flash/firmware commands can never be sent.
pub fn build_ot_packet(comtype: u8, packet_id: u8, payload: &[u8]) -> Result<[u8; OT_PACKET_LEN], String> {
    if !OT_SAFE_COMMAND_WHITELIST.contains(&comtype) {
        return Err(format!("Blocked non-whitelisted OT command {comtype}"));
    }
    let mut buf = [0u8; OT_PACKET_LEN];
    buf[0] = 0x00; // Report ID 0
    buf[1] = 0x00; // Logical packet[0]
    buf[2] = comtype;
    buf[3] = packet_id;
    let n = payload.len().min(OT_PACKET_LEN - 4);
    buf[4..4 + n].copy_from_slice(&payload[..n]);
    Ok(buf)
}

/// Builds the 6 OT `kComSetProfileData` packets in vendor order `[1, 2, 3, 4, 6, 0]`.
pub fn build_ot_profile_write_packets(effect: &[u8; OT_EFFECT_LEN]) -> Result<Vec<[u8; OT_PACKET_LEN]>, String> {
    const BLOCKS: [(u8, usize, usize); 6] = [
        (1, 50, 21),  // keyboard
        (2, 71, 32),  // name
        (3, 103, 8),  // cpiY
        (4, 111, 1),  // wireless
        (6, 112, 6),  // rgb
        (0, 0, 50),   // main (last)
    ];
    let mut out = Vec::with_capacity(6);
    for (block, off, len) in BLOCKS {
        let mut payload = [0u8; 61];
        if block == 0 {
            payload[..50].copy_from_slice(&effect[..50]);
        } else {
            payload[..4].copy_from_slice(&effect[..4]);
            payload[4..4 + len].copy_from_slice(&effect[off..off + len]);
            payload[0] = block;
        }
        out.push(build_ot_packet(OT_COM_SET_PROFILE, 0, &payload)?);
    }
    Ok(out)
}

impl EggHidClient {
    pub fn open_for_device_kind(
        device_kind: &str,
        preferred: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        if preferred == Some(ConnectionMode::Bluetooth) {
            return Err("Endgame Gear mice do not use Bluetooth HID".to_string());
        }
        let spec = crate::mouse_specs::get_spec_for_device(device_kind);
        let vid = spec.vendor_id_u16().unwrap_or(EGG_VID);
        let api = HidApi::new().map_err(|e| format!("HidApi init failed: {e}"))?;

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
            let Some(mut family) = classify_egg_family(vid, pid) else {
                continue;
            };
            let (want_up, want_u) = match family {
                EggFamily::WeSeries => (0xFF02u16, None),
                EggFamily::OtPlatform => (OT_USAGE_PAGE, Some(OT_USAGE)),
                _ => (0xFF01u16, Some(0x0002u16)),
            };

            let devs: Vec<_> = api
                .device_list()
                .filter(|d| {
                    d.vendor_id() == vid
                        && d.product_id() == pid
                        && d.usage_page() == want_up
                        && want_u.map_or(true, |u| d.usage() == u)
                })
                .collect();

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
                    let mut client = Self {
                        device,
                        info: EggDeviceInfo {
                            vid,
                            pid,
                            mouse_pid: pid,
                            family,
                            connection_mode: mode,
                            device_kind: device_kind.to_string(),
                            product_name,
                        },
                    };

                    match family {
                        EggFamily::Wireless4kV1 | EggFamily::Wireless4kV2 => {
                            if is_egg_4k_dongle_pid(pid) {
                                let _ = client.egg_4k_wake();
                                if let Some(mpid) = client.egg_4k_read_mouse_pid() {
                                    client.info.mouse_pid = mpid;
                                    if let Some(resolved) = classify_egg_family(EGG_VID, mpid) {
                                        family = resolved;
                                        client.info.family = family;
                                    }
                                }
                            }
                            return Ok(client);
                        }
                        EggFamily::OtPlatform => {
                            if client.ot_handshake().is_ok() {
                                return Ok(client);
                            }
                        }
                        _ => return Ok(client),
                    }
                }
            }
        }
        Err(format!("No Endgame Gear HID device found for {device_kind}"))
    }

    // ---- 4K / 8K / XM1 Feature Transport ----

    fn egg_4k_transact(&self, cmd: u8, target: u8, declared_len: u8, payload: &[u8], pace_ms: u64) -> Result<[u8; EGG_CMD_LEN], String> {
        let req = build_egg_cmd_frame(cmd, target, declared_len, 0, payload);
        for attempt in 0..4 {
            if let Err(e) = self.device.send_feature_report(&req) {
                if attempt == 3 {
                    return Err(format!("EGG 0x{cmd:02X} send_feature_report failed: {e}"));
                }
                thread::sleep(Duration::from_millis(50));
                continue;
            }
            thread::sleep(Duration::from_millis(pace_ms));
            let mut resp = [0u8; EGG_CMD_LEN];
            resp[0] = EGG_RPT_CMD;
            match self.device.get_feature_report(&mut resp) {
                Ok(n) if n >= 2 => match resp[1] {
                    0x01 => return Ok(resp),
                    0x03 => {
                        thread::sleep(Duration::from_millis(200 * (attempt as u64 + 1)));
                        continue;
                    }
                    code => return Err(format!("EGG 0x{cmd:02X} status 0x{code:02X}")),
                },
                Ok(_) => thread::sleep(Duration::from_millis(50)),
                Err(e) if attempt == 3 => return Err(format!("EGG 0x{cmd:02X} get_feature_report failed: {e}")),
                Err(_) => thread::sleep(Duration::from_millis(50)),
            }
        }
        Err(format!("EGG 0x{cmd:02X} timed out"))
    }

    fn egg_4k_wake(&self) -> Result<(), String> {
        if !is_egg_4k_dongle_pid(self.info.pid) {
            return Ok(());
        }
        if self.egg_4k_transact(0x0F, 0x01, 0, &[], 120).is_ok() {
            return Ok(());
        }
        self.egg_4k_transact(0x0F, 0x0F, 0, &[], 120).map(|_| ())
    }

    fn egg_4k_read_mouse_pid(&self) -> Option<u16> {
        let resp = self.egg_4k_transact(0x0E, 0x00, 0, &[], 120).ok()?;
        let vid = u16::from_le_bytes([resp[16], resp[17]]);
        let pid = u16::from_le_bytes([resp[18], resp[19]]);
        if vid == EGG_VID && pid != 0 { Some(pid) } else { None }
    }

    fn egg_4k_read_blob(&self) -> Result<[u8; EGG_BLOB_LEN], String> {
        if is_egg_4k_dongle_pid(self.info.pid) {
            let _ = self.egg_4k_wake();
        }
        for _ in 0..4 {
            let _ = self.egg_4k_transact(0x12, 0x00, 0, &[], 250);
            for i in 0..3 {
                let mut resp = vec![0u8; EGG_BULK_LEN];
                resp[0] = EGG_RPT_BULK;
                if let Ok(n) = self.device.get_feature_report(&mut resp) {
                    if let Some(blob) = extract_egg_blob(&resp[..n]) {
                        return Ok(blob);
                    }
                    if n >= 2 && resp[1] == 0x03 {
                        thread::sleep(Duration::from_millis(280 + i * 100));
                        continue;
                    }
                }
                thread::sleep(Duration::from_millis(120));
            }
        }
        Err("Failed to read EGG 4K config blob".to_string())
    }

    fn egg_8k_read_raw_frame(&self) -> Result<[u8; EGG_BULK_LEN], String> {
        let req = build_egg_cmd_frame(0x12, 0x00, 0, 0, &[]);
        for _ in 0..3 {
            self.device
                .send_feature_report(&req)
                .map_err(|e| format!("EGG 8K LOAD failed: {e}"))?;
            thread::sleep(Duration::from_millis(80));
            let mut delay = 60u64;
            for _ in 0..6 {
                let mut resp = [0u8; EGG_BULK_LEN];
                resp[0] = EGG_RPT_BULK;
                if let Ok(n) = self.device.get_feature_report(&mut resp) {
                    if n >= EGG_BLOB_OFFSET + EGG_BLOB_LEN && resp[1] == 0x01 {
                        return Ok(resp);
                    }
                }
                thread::sleep(Duration::from_millis(delay));
                delay = (delay * 2).min(400);
            }
        }
        Err("Failed to read EGG 8K config frame".to_string())
    }

    fn egg_8k_store_raw_frame(&self, mut frame: [u8; EGG_BULK_LEN]) -> Result<(), String> {
        frame[0] = EGG_RPT_BULK;
        frame[1] = 0x11; // STORE
        let mut last_err = None;
        for _ in 0..4 {
            match self.device.send_feature_report(&frame) {
                Ok(()) => {
                    last_err = None;
                    break;
                }
                Err(e) => {
                    last_err = Some(e.to_string());
                    thread::sleep(Duration::from_millis(50));
                }
            }
        }
        if let Some(e) = last_err {
            return Err(format!("EGG 8K STORE failed: {e}"));
        }
        thread::sleep(Duration::from_millis(300));
        for i in 0..8 {
            let mut ack = [0u8; EGG_CMD_LEN];
            ack[0] = EGG_RPT_CMD;
            if let Ok(n) = self.device.get_feature_report(&mut ack) {
                if n >= 2 && ack[1] == 0x01 {
                    return Ok(());
                }
            }
            thread::sleep(Duration::from_millis(60 + i * 40));
        }
        Err("EGG 8K STORE ACK timed out".to_string())
    }

    fn xm1_read_blob(&self) -> Result<[u8; EGG_BLOB_LEN], String> {
        let req = build_egg_cmd_frame(0x07, 0, 0, 0, &[]);
        for _ in 0..4 {
            if self.device.send_feature_report(&req).is_err() {
                thread::sleep(Duration::from_millis(200));
                continue;
            }
            thread::sleep(Duration::from_millis(80));
            let mut resp = vec![0u8; EGG_BULK_LEN];
            resp[0] = EGG_RPT_BULK;
            if let Ok(n) = self.device.get_feature_report(&mut resp) {
                if let Some(blob) = extract_egg_blob(&resp[..n]) {
                    return Ok(blob);
                }
            }
            thread::sleep(Duration::from_millis(250));
        }
        Err("Failed to read XM1 config blob".to_string())
    }

    fn xm1_write_blob(&self, original: &[u8; EGG_BLOB_LEN], patched: &[u8; EGG_BLOB_LEN]) -> Result<(), String> {
        if !validate_xm1_blob_patch(original, patched) {
            return Err("XM1 write rejected: attempted to modify non-whitelisted byte".to_string());
        }
        // Step 1: handshake 0x03
        let hs = build_egg_cmd_frame(0x03, 0, 0, 0, &[]);
        let _ = self.device.send_feature_report(&hs);
        thread::sleep(Duration::from_millis(50));
        let mut dummy = [0u8; EGG_CMD_LEN];
        dummy[0] = EGG_RPT_CMD;
        let _ = self.device.get_feature_report(&mut dummy);

        // Step 2: write 1041B blob via 0xA0 cmd 0x08
        let mut out = [0u8; EGG_BULK_LEN];
        out[0] = EGG_RPT_BULK;
        out[1] = 0x08;
        out[5] = original[0];
        out[EGG_BLOB_OFFSET..EGG_BLOB_OFFSET + EGG_BLOB_LEN].copy_from_slice(patched);
        self.device
            .send_feature_report(&out)
            .map_err(|e| format!("XM1 blob write failed: {e}"))?;
        thread::sleep(Duration::from_millis(80));
        let _ = self.device.get_feature_report(&mut dummy);

        // Step 3: commit byte 0x04 with blob[0]
        let mut commit = [0u8; EGG_CMD_LEN];
        commit[0] = EGG_RPT_CMD;
        commit[1] = 0x04;
        commit[5] = original[0];
        self.device
            .send_feature_report(&commit)
            .map_err(|e| format!("XM1 commit byte failed: {e}"))?;
        thread::sleep(Duration::from_millis(80));
        Ok(())
    }

    // ---- WE Series Transport ----

    fn we_transact(&self, opcode: u8, payload: &[u8]) -> Result<[u8; WE_FRAME_LEN], String> {
        let req = build_we_frame(opcode, payload);
        let mut drain = [0u8; 32];
        while self.device.read_timeout(&mut drain, 1).unwrap_or(0) > 0 {}
        self.device
            .send_feature_report(&req)
            .map_err(|e| format!("WE send_feature_report failed: {e}"))?;
        let mut buf = [0u8; 32];
        for _ in 0..12 {
            let n = self.device.read_timeout(&mut buf, 100).unwrap_or(0);
            if n >= WE_FRAME_LEN && buf[0] == WE_RPT_IN && buf[1] == opcode && verify_we_frame(&buf[..WE_FRAME_LEN]) {
                let mut out = [0u8; WE_FRAME_LEN];
                out.copy_from_slice(&buf[..WE_FRAME_LEN]);
                return Ok(out);
            }
        }
        Err(format!("WE opcode 0x{opcode:02X} timed out"))
    }

    fn we_ee_read(&self, addr: u16, len: u8) -> Result<Vec<u8>, String> {
        let resp = self.we_transact(WE_CMD_EE_READ, &[(addr >> 8) as u8, (addr & 0xFF) as u8, len])?;
        let got_addr = u16::from_be_bytes([resp[3], resp[4]]);
        if got_addr != addr || resp[5] != len {
            return Err("WE EEPROM read echo mismatch".to_string());
        }
        if self.info.connection_mode == ConnectionMode::Wireless24G {
            thread::sleep(Duration::from_millis(35));
        }
        Ok(resp[6..6 + len as usize].to_vec())
    }

    fn we_ee_write(&self, addr: u16, data: &[u8]) -> Result<(), String> {
        let mut payload = Vec::with_capacity(3 + data.len());
        payload.push((addr >> 8) as u8);
        payload.push((addr & 0xFF) as u8);
        payload.push(data.len() as u8);
        payload.extend_from_slice(data);
        let _ = self.we_transact(WE_CMD_EE_WRITE, &payload)?;
        if self.info.connection_mode == ConnectionMode::Wireless24G {
            thread::sleep(Duration::from_millis(35));
        }
        Ok(())
    }

    // ---- OT Platform Transport ----

    fn ot_exchange(&self, pkt: &[u8; OT_PACKET_LEN], expect_response: bool) -> Result<[u8; OT_PACKET_LEN], String> {
        for _ in 0..10 {
            if self.device.send_feature_report(pkt).is_err() {
                thread::sleep(Duration::from_millis(15));
                continue;
            }
            for _ in 0..10 {
                let mut resp = [0u8; OT_PACKET_LEN];
                resp[0] = 0x00;
                if let Ok(n) = self.device.get_feature_report(&mut resp) {
                    if n >= 4 && resp[2] != 0x00 {
                        if expect_response {
                            if resp[2] == OT_COM_ACK {
                                continue;
                            }
                            return Ok(resp);
                        } else if resp[2] == OT_COM_ACK || resp[2] == OT_COM_RESPONSE {
                            return Ok(resp);
                        }
                    }
                }
                thread::sleep(Duration::from_millis(10));
            }
        }
        Err("OT feature exchange failed".to_string())
    }

    fn ot_handshake(&self) -> Result<(), String> {
        let pwd = build_ot_packet(OT_COM_SET_PASSWD, 0, OT_PASSWORD)?;
        let _ = self.ot_exchange(&pwd, false)?;
        let fw = build_ot_packet(OT_COM_QUERY_FW, 0, &[])?;
        let _ = self.ot_exchange(&fw, true);
        Ok(())
    }

    fn ot_read_effect(&self) -> Result<[u8; OT_EFFECT_LEN], String> {
        let mut effect = [0u8; OT_EFFECT_LEN];
        const BLOCKS: [(u8, usize, usize); 6] = [
            (0, 0, 50),
            (1, 50, 21),
            (2, 71, 32),
            (3, 103, 8),
            (4, 111, 1),
            (6, 112, 6),
        ];
        for (block, off, len) in BLOCKS {
            let req = build_ot_packet(OT_COM_QUERY_PROFILE, 0, &[block, 0])?;
            let resp = self.ot_exchange(&req, true)?;
            if block == 0 {
                effect[..50].copy_from_slice(&resp[4..54]);
            } else {
                effect[off..off + len].copy_from_slice(&resp[8..8 + len]);
            }
        }
        Ok(effect)
    }

    fn ot_write_effect(&self, effect: &[u8; OT_EFFECT_LEN]) -> Result<(), String> {
        for pkt in build_ot_profile_write_packets(effect)? {
            self.ot_exchange(&pkt, false)?;
        }
        Ok(())
    }

    // ---- Public High-Level API ----

    /// Reads `(is_charging, battery_percent)` for wireless models (`4K Wireless` & `WE Series`).
    pub fn get_battery(&self) -> Option<(bool, u8)> {
        match self.info.family {
            EggFamily::Wireless4kV1 | EggFamily::Wireless4kV2 => {
                if is_egg_4k_dongle_pid(self.info.pid) {
                    let _ = self.egg_4k_wake();
                }
                let resp = self.egg_4k_transact(0xB4, 0x00, 0, &[], 120).ok()?;
                let pct = resp[16];
                if pct <= 100 {
                    let charging = self.info.connection_mode == ConnectionMode::Wired;
                    Some((charging, pct))
                } else {
                    None
                }
            }
            EggFamily::WeSeries => {
                let resp = self.we_transact(WE_CMD_BATTERY, &[]).ok()?;
                let len = resp[5];
                if len >= 1 && resp[6] <= 100 {
                    let charging = len > 1 && resp[7] != 0;
                    Some((charging, resp[6]))
                } else {
                    None
                }
            }
            _ => None, // Wired-only families
        }
    }

    /// Reads active DPI (X axis).
    pub fn get_dpi(&self) -> Option<u16> {
        match self.info.family {
            EggFamily::Wireless4kV1 | EggFamily::Wireless4kV2 => {
                let blob = self.egg_4k_read_blob().ok()?;
                let active = (blob[0x0D] as usize).min(3);
                let off = 0x23 + active * 5;
                Some(u16::from_le_bytes([blob[off + 1], blob[off + 2]]))
            }
            EggFamily::Wired8kV1 | EggFamily::Wired8kV2 | EggFamily::Wired8kEl1 => {
                let frame = self.egg_8k_read_raw_frame().ok()?;
                let blob = &frame[EGG_BLOB_OFFSET..EGG_BLOB_OFFSET + EGG_BLOB_LEN];
                let active = (blob[0x0D] as usize).min(3);
                let off = 0x23 + active * 5;
                Some(u16::from_le_bytes([blob[off + 1], blob[off + 2]]))
            }
            EggFamily::WeSeries => {
                let active_pair = self.we_ee_read(0x04, 2).ok()?;
                let active = if we_checksum(&[active_pair[0]]) == active_pair[1] {
                    (active_pair[0] as usize).min(7)
                } else {
                    0
                };
                let rec = self.we_ee_read(0x0C + (active as u16) * 4, 4).ok()?;
                let arr: [u8; 4] = rec.try_into().ok()?;
                we_decode_cpi_record(&arr).map(|(x, _)| x)
            }
            EggFamily::OtPlatform => {
                let effect = self.ot_read_effect().ok()?;
                let idx = (effect[16] as usize).min(3);
                let off = 4 + idx * 2;
                Some(u16::from_le_bytes([effect[off], effect[off + 1]]))
            }
            EggFamily::Xm1Legacy => {
                let blob = self.xm1_read_blob().ok()?;
                let active = (blob[0x032] as usize).min(3);
                let offs = [0x034usize, 0x03D, 0x052, 0x05C];
                let o = offs[active];
                Some(u16::from_le_bytes([blob[o], blob[o + 1]]))
            }
        }
    }

    /// Sets active stage DPI across all 5 EGG families.
    pub fn set_dpi(&self, dpi: u16) -> Result<(), String> {
        match self.info.family {
            EggFamily::Wireless4kV1 | EggFamily::Wireless4kV2 => {
                let mut blob = self.egg_4k_read_blob()?;
                let active = (blob[0x0D] as usize).min(3);
                let off = 0x23 + active * 5;
                blob[off] = 0; // linked X/Y
                blob[off + 1..off + 3].copy_from_slice(&dpi.to_le_bytes());
                blob[off + 3..off + 5].copy_from_slice(&dpi.to_le_bytes());
                let payload = build_egg_4k_sensor_payload(&blob);
                let settle = if is_egg_4k_dongle_pid(self.info.pid) { 880 } else { 500 };
                self.egg_4k_transact(0x14, 0x0F, 0x1C, &payload, settle)?;
                Ok(())
            }
            EggFamily::Wired8kV1 | EggFamily::Wired8kV2 | EggFamily::Wired8kEl1 => {
                let mut frame = self.egg_8k_read_raw_frame()?;
                let blob = &mut frame[EGG_BLOB_OFFSET..EGG_BLOB_OFFSET + EGG_BLOB_LEN];
                let active = (blob[0x0D] as usize).min(3);
                let off = 0x23 + active * 5;
                blob[off] = 0;
                blob[off + 1..off + 3].copy_from_slice(&dpi.to_le_bytes());
                blob[off + 3..off + 5].copy_from_slice(&dpi.to_le_bytes());
                self.egg_8k_store_raw_frame(frame)
            }
            EggFamily::WeSeries => {
                let active_pair = self.we_ee_read(0x04, 2)?;
                let active = if we_checksum(&[active_pair[0]]) == active_pair[1] {
                    (active_pair[0] as u16).min(7)
                } else {
                    0
                };
                let rec = we_encode_cpi_record(dpi, dpi);
                self.we_ee_write(0x0C + active * 4, &rec)
            }
            EggFamily::OtPlatform => {
                let mut effect = self.ot_read_effect()?;
                let idx = (effect[16] as usize).min(3);
                let off_x = 4 + idx * 2;
                let off_y = 103 + idx * 2;
                effect[off_x..off_x + 2].copy_from_slice(&dpi.to_le_bytes());
                effect[off_y..off_y + 2].copy_from_slice(&dpi.to_le_bytes());
                self.ot_write_effect(&effect)
            }
            EggFamily::Xm1Legacy => {
                let original = self.xm1_read_blob()?;
                let mut patched = original;
                let active = (patched[0x032] as usize).min(3);
                let offs = [0x034usize, 0x03D, 0x052, 0x05C];
                let o = offs[active];
                let clamped = ((dpi.clamp(50, 16000) + 25) / 50) * 50;
                patched[o..o + 2].copy_from_slice(&clamped.to_le_bytes());
                patched[o + 2..o + 4].copy_from_slice(&clamped.to_le_bytes());
                self.xm1_write_blob(&original, &patched)
            }
        }
    }

    /// Reads current polling rate (Hz). Returns `None` on XM1 (hardware switch only).
    pub fn get_polling_rate(&self) -> Option<u16> {
        match self.info.family {
            EggFamily::Wireless4kV1 | EggFamily::Wireless4kV2 => {
                let blob = self.egg_4k_read_blob().ok()?;
                Some(egg_4k_decode_polling(blob[0x05]))
            }
            EggFamily::Wired8kV1 | EggFamily::Wired8kV2 | EggFamily::Wired8kEl1 => {
                let frame = self.egg_8k_read_raw_frame().ok()?;
                Some(egg_8k_decode_polling(frame[EGG_BLOB_OFFSET + 0x05]))
            }
            EggFamily::WeSeries => {
                let pair = self.we_ee_read(0x00, 2).ok()?;
                if we_checksum(&[pair[0]]) != pair[1] || pair[0] == 0 {
                    return None;
                }
                match pair[0] {
                    0x01 => Some(1000),
                    0x02 => Some(500),
                    0x04 => Some(250),
                    0x08 => Some(125),
                    _ => None,
                }
            }
            EggFamily::OtPlatform => {
                let effect = self.ot_read_effect().ok()?;
                match effect[17] {
                    0 => Some(1000),
                    1 => Some(500),
                    2 => Some(250),
                    3 => Some(125),
                    _ => None,
                }
            }
            EggFamily::Xm1Legacy => None,
        }
    }

    /// Sets polling rate (Hz).
    pub fn set_polling_rate(&self, hz: u16) -> Result<(), String> {
        match self.info.family {
            EggFamily::Wireless4kV1 | EggFamily::Wireless4kV2 => {
                let is_v2 = self.info.family == EggFamily::Wireless4kV2;
                let mut blob = self.egg_4k_read_blob()?;
                blob[0x05] = egg_4k_encode_polling(hz, is_v2);
                let payload = build_egg_4k_power_payload(&blob, is_v2);
                let settle = if is_egg_4k_dongle_pid(self.info.pid) { 880 } else { 500 };
                // Note: declared length is ALWAYS 0x0A even when sending 11B on v2!
                self.egg_4k_transact(0x15, 0x0F, 0x0A, &payload, settle)?;
                Ok(())
            }
            EggFamily::Wired8kV1 | EggFamily::Wired8kV2 | EggFamily::Wired8kEl1 => {
                let mut frame = self.egg_8k_read_raw_frame()?;
                frame[EGG_BLOB_OFFSET + 0x05] = egg_8k_encode_polling(hz);
                self.egg_8k_store_raw_frame(frame)
            }
            EggFamily::WeSeries => {
                let mask: u8 = match hz {
                    1000..=u16::MAX => 0x01,
                    500..=999 => 0x02,
                    250..=499 => 0x04,
                    _ => 0x08,
                };
                self.we_ee_write(0x00, &[mask, we_checksum(&[mask])])
            }
            EggFamily::OtPlatform => {
                let idx: u8 = match hz {
                    1000..=u16::MAX => 0,
                    500..=999 => 1,
                    250..=499 => 2,
                    _ => 3,
                };
                let mut effect = self.ot_read_effect()?;
                effect[17] = idx;
                self.ot_write_effect(&effect)
            }
            EggFamily::Xm1Legacy => {
                Err("XM1 / XM1 RGB polling rate is controlled by the physical bottom switch".to_string())
            }
        }
    }

    /// Sets lift-off distance in millimetres (e.g. `1.0`, `2.0`, `0.7..=1.7`).
    pub fn set_lod(&self, lod_mm: f32) -> Result<(), String> {
        match self.info.family {
            EggFamily::Wireless4kV1 | EggFamily::Wireless4kV2 => {
                let is_v2 = self.info.family == EggFamily::Wireless4kV2;
                let mut blob = self.egg_4k_read_blob()?;
                let glass = is_v2 && blob[0x6F] != 0;
                blob[0x09] = egg_encode_lod(self.info.family, lod_mm, glass);
                let payload = build_egg_4k_sensor_payload(&blob);
                let settle = if is_egg_4k_dongle_pid(self.info.pid) { 880 } else { 500 };
                self.egg_4k_transact(0x14, 0x0F, 0x1C, &payload, settle)?;
                Ok(())
            }
            EggFamily::Wired8kV1 | EggFamily::Wired8kV2 | EggFamily::Wired8kEl1 => {
                let mut frame = self.egg_8k_read_raw_frame()?;
                let glass = self.info.family == EggFamily::Wired8kV2 && frame[EGG_BLOB_OFFSET + 0x6F] != 0;
                frame[EGG_BLOB_OFFSET + 0x09] = egg_encode_lod(self.info.family, lod_mm, glass);
                self.egg_8k_store_raw_frame(frame)
            }
            EggFamily::WeSeries => {
                let v = egg_encode_lod(EggFamily::WeSeries, lod_mm, false);
                self.we_ee_write(0x0A, &[v, we_checksum(&[v])])
            }
            EggFamily::OtPlatform => {
                let mut effect = self.ot_read_effect()?;
                effect[23] = egg_encode_lod(EggFamily::OtPlatform, lod_mm, false);
                self.ot_write_effect(&effect)
            }
            EggFamily::Xm1Legacy => {
                let original = self.xm1_read_blob()?;
                let mut patched = original;
                patched[0x046] = egg_encode_lod(EggFamily::Xm1Legacy, lod_mm, false);
                self.xm1_write_blob(&original, &patched)
            }
        }
    }

    /// Sets click debounce / multiclick filter in milliseconds.
    pub fn set_debounce(&self, ms: u8) -> Result<(), String> {
        match self.info.family {
            EggFamily::Wireless4kV1 | EggFamily::Wireless4kV2 => {
                let is_v2 = self.info.family == EggFamily::Wireless4kV2;
                let mut blob = self.egg_4k_read_blob()?;
                let clamped = ms.min(25);
                for off in [0x3Dusize, 0x44, 0x4B, 0x52, 0x59] {
                    blob[off] = clamped;
                }
                let payload = build_egg_4k_power_payload(&blob, is_v2);
                let settle = if is_egg_4k_dongle_pid(self.info.pid) { 880 } else { 500 };
                self.egg_4k_transact(0x15, 0x0F, 0x0A, &payload, settle)?;
                Ok(())
            }
            EggFamily::Wired8kV1 | EggFamily::Wired8kV2 | EggFamily::Wired8kEl1 => {
                let mut frame = self.egg_8k_read_raw_frame()?;
                let clamped = ms.min(25);
                for i in 0..5 {
                    frame[EGG_BLOB_OFFSET + 0x3D + i * 7 + 6] = clamped;
                }
                self.egg_8k_store_raw_frame(frame)
            }
            EggFamily::WeSeries => {
                self.we_ee_write(0xA9, &[ms, we_checksum(&[ms])])
            }
            EggFamily::OtPlatform | EggFamily::Xm1Legacy => {
                Err("Debounce setting is not exposed on this Endgame Gear protocol family".to_string())
            }
        }
    }

    /// Sets deep-sleep timeout in seconds (`0` disables deep sleep).
    pub fn set_sleep_secs(&self, secs: u16) -> Result<(), String> {
        match self.info.family {
            EggFamily::Wireless4kV1 | EggFamily::Wireless4kV2 => {
                let is_v2 = self.info.family == EggFamily::Wireless4kV2;
                let mut blob = self.egg_4k_read_blob()?;
                blob[0x03] = if secs == 0 {
                    0x80
                } else {
                    ((secs + 59) / 60).clamp(1, 120) as u8
                };
                let payload = build_egg_4k_power_payload(&blob, is_v2);
                let settle = if is_egg_4k_dongle_pid(self.info.pid) { 880 } else { 500 };
                self.egg_4k_transact(0x15, 0x0F, 0x0A, &payload, settle)?;
                Ok(())
            }
            EggFamily::WeSeries => {
                let raw = ((secs + 9) / 10).clamp(1, 255) as u8;
                self.we_ee_write(0xAD, &[raw, we_checksum(&[raw])])
            }
            _ => Err("Sleep timer is only supported on wireless Endgame Gear mice".to_string()),
        }
    }

    pub fn probe_battery_for_kind(
        device_kind: &str,
    ) -> Option<(bool, u8, ConnectionMode, Option<u16>)> {
        let client = Self::open_for_device_kind(device_kind, None).ok()?;
        let (is_charging, pct) = client.get_battery()?;
        Some((is_charging, pct, client.info.connection_mode, None))
    }

    /// Probes connected Endgame Gear 4K shared dongles (`0x3367:0x1969` / `0x1970`) via
    /// `egg_4k_read_mouse_pid()` (`0x0E`) -> [`resolve_egg_4k_mouse_pid`].
    pub fn detect_connected_egg_4k_devices(api: &HidApi) -> Vec<(u16, u16, &'static str)> {
        let mut out = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for dev_info in api.device_list() {
            let vid = dev_info.vendor_id();
            let pid = dev_info.product_id();
            if vid != EGG_VID || !is_egg_4k_dongle_pid(pid) {
                continue;
            }
            if dev_info.usage_page() != 0xFF01 || dev_info.usage() != 0x0002 {
                continue;
            }
            if !seen.insert(pid) {
                continue;
            }
            if let Ok(device) = dev_info.open_device(api) {
                let client = Self {
                    device,
                    info: EggDeviceInfo {
                        vid,
                        pid,
                        mouse_pid: pid,
                        family: EggFamily::Wireless4kV2,
                        connection_mode: ConnectionMode::Wireless24G,
                        device_kind: String::new(),
                        product_name: dev_info.product_string().unwrap_or("").to_string(),
                    },
                };
                let _ = client.egg_4k_wake();
                if let Some(mpid) = client.egg_4k_read_mouse_pid() {
                    if let Some(kind) = resolve_egg_4k_mouse_pid(mpid) {
                        out.push((vid, pid, kind));
                    }
                }
            }
        }
        out
    }

    /// Probes connected Endgame Gear WE shared dongles (`0x3367:0x1961`) via
    /// `WE_CMD_CID_MID` (`0x10`) -> [`resolve_egg_we_cid_mid`].
    pub fn detect_connected_egg_we_devices(api: &HidApi) -> Vec<(u16, u16, &'static str)> {
        let mut out = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for dev_info in api.device_list() {
            let vid = dev_info.vendor_id();
            let pid = dev_info.product_id();
            if vid != EGG_VID || !is_egg_we_dongle_pid(pid) || dev_info.usage_page() != 0xFF02 {
                continue;
            }
            if !seen.insert(pid) {
                continue;
            }
            if let Ok(device) = dev_info.open_device(api) {
                let client = Self {
                    device,
                    info: EggDeviceInfo {
                        vid,
                        pid,
                        mouse_pid: pid,
                        family: EggFamily::WeSeries,
                        connection_mode: ConnectionMode::Wireless24G,
                        device_kind: String::new(),
                        product_name: dev_info.product_string().unwrap_or("").to_string(),
                    },
                };
                if let Ok(resp) = client.we_transact(WE_CMD_CID_MID, &[]) {
                    if let Some(kind) = resolve_egg_we_cid_mid(resp[10], resp[11]) {
                        out.push((vid, pid, kind));
                    }
                }
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn egg_family_classification_covers_all_16_models() {
        assert_eq!(classify_egg_family(EGG_VID, 0x1968), Some(EggFamily::Wireless4kV1));
        assert_eq!(classify_egg_family(EGG_VID, 0x1972), Some(EggFamily::Wireless4kV1));
        assert_eq!(classify_egg_family(EGG_VID, 0x1982), Some(EggFamily::Wireless4kV2));
        assert_eq!(classify_egg_family(EGG_VID, 0x1984), Some(EggFamily::Wireless4kV2));
        assert_eq!(classify_egg_family(EGG_VID, 0x1970), Some(EggFamily::Wireless4kV2));
        assert_eq!(classify_egg_family(EGG_VID, 0x1964), Some(EggFamily::Wired8kV1));
        assert_eq!(classify_egg_family(EGG_VID, 0x1966), Some(EggFamily::Wired8kV1));
        assert_eq!(classify_egg_family(EGG_VID, 0x1978), Some(EggFamily::Wired8kV2));
        assert_eq!(classify_egg_family(EGG_VID, 0x1980), Some(EggFamily::Wired8kV2));
        assert_eq!(classify_egg_family(EGG_VID, 0x1988), Some(EggFamily::Wired8kEl1));
        assert_eq!(classify_egg_family(EGG_VID, 0x1960), Some(EggFamily::WeSeries));
        assert_eq!(classify_egg_family(EGG_VID, 0x1962), Some(EggFamily::WeSeries));
        assert_eq!(classify_egg_family(EGG_VID, 0x1961), Some(EggFamily::WeSeries));
        assert_eq!(classify_egg_family(EGG_VID, 0x1903), Some(EggFamily::OtPlatform));
        assert_eq!(classify_egg_family(EGG_VID, 0x1905), Some(EggFamily::OtPlatform));
        assert_eq!(classify_egg_family(EGG_VID, 0x1906), Some(EggFamily::OtPlatform));
        assert_eq!(classify_egg_family(EGG_XM1_VID, 0x1803), Some(EggFamily::Xm1Legacy));
        assert_eq!(classify_egg_family(0x1234, 0x1968), None);
        assert_eq!(resolve_egg_4k_mouse_pid(0x1967), Some("egg-xm2w-4k"));
        assert_eq!(resolve_egg_4k_mouse_pid(0x1971), Some("egg-op1w-4k"));
        assert_eq!(resolve_egg_4k_mouse_pid(0x1981), Some("egg-xm2w-4k-v2"));
        assert_eq!(resolve_egg_4k_mouse_pid(0x1983), Some("egg-op1w-4k-v2"));
        assert_eq!(resolve_egg_4k_mouse_pid(0xFFFF), None);
    }

    #[test]
    fn egg_4k_and_8k_framing_and_polling_roundtrip() {
        let frame = build_egg_cmd_frame(0x14, 0x0F, 0x1C, 0, &[1, 2, 3]);
        assert_eq!(frame[0], 0xA1);
        assert_eq!(frame[1], 0x14);
        assert_eq!(frame[2], 0x0F);
        assert_eq!(frame[3], 0x1C);
        assert_eq!(&frame[16..19], &[1, 2, 3]);

        // Both standard and v2-echo blob extraction
        let mut raw_std = [0u8; EGG_BULK_LEN];
        raw_std[0] = EGG_RPT_CMD;
        raw_std[1] = 0x01;
        raw_std[16 + 0x0E] = 4;
        assert_eq!(extract_egg_blob(&raw_std).unwrap()[0x0E], 4);

        let mut raw_echo = [0u8; EGG_BULK_LEN + 1];
        raw_echo[0] = EGG_RPT_BULK;
        raw_echo[1] = EGG_RPT_CMD;
        raw_echo[2] = 0x01;
        raw_echo[17 + 0x0E] = 3;
        assert_eq!(extract_egg_blob(&raw_echo).unwrap()[0x0E], 3);

        for hz in [125u16, 1000, 2000, 4000] {
            assert_eq!(egg_4k_decode_polling(egg_4k_encode_polling(hz, true)), hz);
        }
        for hz in [125u16, 250, 500, 1000, 2000, 4000, 8000] {
            assert_eq!(egg_8k_decode_polling(egg_8k_encode_polling(hz)), hz);
        }
    }

    #[test]
    fn egg_lod_encodings_match_primary_sources() {
        assert_eq!(egg_encode_lod(EggFamily::Wired8kEl1, 0.7, false), 0xC2);
        assert_eq!(egg_encode_lod(EggFamily::Wired8kEl1, 1.0, false), 0xC7);
        assert_eq!(egg_encode_lod(EggFamily::Wired8kEl1, 1.7, false), 0xD9);
        assert_eq!(egg_encode_lod(EggFamily::Wireless4kV2, 1.0, false), 3);
        assert_eq!(egg_encode_lod(EggFamily::Wireless4kV2, 1.5, false), 8);
        assert_eq!(egg_encode_lod(EggFamily::Wireless4kV2, 2.0, true), 2);
        assert_eq!(egg_encode_lod(EggFamily::Xm1Legacy, 2.0, false), 0x06);
        assert_eq!(egg_encode_lod(EggFamily::Xm1Legacy, 3.0, false), 0x0B);
    }

    #[test]
    fn we_series_checksum_and_cpi_codec_are_valid() {
        let f = build_we_frame(WE_CMD_BATTERY, &[]);
        assert!(verify_we_frame(&f));
        assert_eq!(f[0], WE_RPT_OUT);
        assert_eq!(f[1], WE_CMD_BATTERY);

        let rec = we_encode_cpi_record(800, 1600);
        assert_eq!(we_decode_cpi_record(&rec), Some((800, 1600)));

        let rec_hi = we_encode_cpi_record(16000, 19000);
        assert_eq!(we_decode_cpi_record(&rec_hi), Some((16000, 19000)));
    }

    #[test]
    fn ot_whitelist_and_xm1_guard_block_unsafe_writes() {
        assert!(build_ot_packet(OT_COM_SET_PASSWD, 0, OT_PASSWORD).is_ok());
        assert!(build_ot_packet(35, 0, &[]).is_err()); // kComclearFlash blocked
        assert!(build_ot_packet(48, 0, &[]).is_err()); // kComFirmwareUpgrade blocked

        let effect = [0u8; OT_EFFECT_LEN];
        let pkts = build_ot_profile_write_packets(&effect).unwrap();
        assert_eq!(pkts.len(), 6);
        assert_eq!(pkts[0][4], 1); // keyboard first
        assert_eq!(pkts[5][4], 0); // main last

        let orig = [0u8; EGG_BLOB_LEN];
        let mut ok_patch = orig;
        ok_patch[0x046] = 0x06;
        assert!(validate_xm1_blob_patch(&orig, &ok_patch));

        let mut bad_patch = orig;
        bad_patch[0x000] = 0xFF;
        assert!(!validate_xm1_blob_patch(&orig, &bad_patch));
    }

    #[test]
    fn egg_we_cid_mid_resolves_xm2we_and_op1we_and_rejects_unknown() {
        assert_eq!(resolve_egg_we_cid_mid(WE_CID, 0x01), Some("egg-xm2we"));
        assert_eq!(resolve_egg_we_cid_mid(WE_CID, 0x02), Some("egg-op1we"));
        assert_eq!(resolve_egg_we_cid_mid(WE_CID, 0x99), None);
        assert_eq!(resolve_egg_we_cid_mid(0x00, 0x01), None);
    }
}
