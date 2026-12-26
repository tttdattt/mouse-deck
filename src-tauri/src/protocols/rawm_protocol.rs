//! Native USB HID protocol driver for RAWM HUB 2.0 gaming mice.
//!
//! Primary-source wire specifications verified directly from:
//! - `https://www.rawmtech.com/hub.html` (Miracletek HUB 2.0)
//! - `https://www.miracletek.net/game/device.php?os=4&v=9&c=0&a=pc-rawmhub.game&ta=pc-rawmhub.game&mac=0&lang=1`
//! - `RAWMHUB_2.0.0.3_x64-setup.exe` (extracted Inno Setup binary)
//! - `OpenMouse-Project/mouse-protocol` (`src/rawm/index.ts`) & `thinhphoenix/better-rawmhub` (`src/hid.js`)
//!
//! Transport & 2-Stage Shared Receiver Probing:
//! - Vendor ID: `0x1915` (Nordic Semiconductor ASA)
//! - HID Collection: **Usage Page `0xFF00`, Usage `0x0001`**, 64-byte Output/Input reports (Report ID `0x00`)
//!   - Usage Page `0xFF00` cleanly isolates RAWM from Waizowl (`0xFF0A`) and Ninjutso Legacy Nordic (`0xFFA0`).
//! - Direct / Wired framing: `[0x80 | chunk_len, frame_bytes...]`
//! - Receiver Channel 0 framing (2-stage):
//!   1. Query the receiver directly (`[0x80 | len, 0x11, 0x0C, 0x03, 0x00, 0x00, <7B LE unix_ts>]`).
//!   2. Parse `CMD.QUERY_RESULT (0x02)` / `NOTIFY.INFO (0x0C)` JSON stream for `pi` (paired mouse PID),
//!      `dn` (device name), `battery`, `chg`, `cpi`, `polling`, and `crc` (1 = wrap commands with CRC-16/CCITT-FALSE).
//!   3. Route subsequent mouse commands through channel 0 prefix `0xC0`: `[0xC0, 0x80 | chunk_len, frame_bytes...]`.
//! - Note: `rawm-leviathan-v4-gt` (`0x373E:0x0098` wired, `0x373E:0x0099` 8K) uses the Aurora 64-byte Feature
//!   Report protocol in `hid_protocol.rs` (`protocol = "aurora"`).

use crate::hid_protocol::ConnectionMode;
use hidapi::{HidApi, HidDevice};
use serde_json::Value;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub const RAWM_HUB2_VID: u16 = 0x1915;
pub const RAWM_HUB2_USAGE_PAGE: u16 = 0xFF00;
pub const RAWM_HUB2_USAGE: u16 = 0x0001;
pub const RAWM_HUB2_REPORT_LEN: usize = 64;

// HUB 2.0 Command / Config / Notify IDs
pub const CMD_QUERY: u8 = 0x01;
pub const CMD_QUERY_RESULT: u8 = 0x02;
pub const CMD_CONFIG: u8 = 0x03;
pub const CMD_ACTION: u8 = 0x06;
pub const CMD_NOTIFY: u8 = 0x0B;

pub const CFG_MOUSE_PARAM: u8 = 0x15;
pub const CFG_SLEEP_TIME: u8 = 0x21;
pub const CFG_CRC: u8 = 0x24;

pub const ACTION_SAVE_TO_FDS: u8 = 0x34;
pub const NOTIFY_INFO: u8 = 0x0C;

// Wired / Internal Mouse PIDs (VID 0x1915)
pub const PID_RAWM_KNIFE: u16 = 0x2328;
pub const PID_SA_ML01: u16 = 0x2329;
pub const PID_SA_MH01: u16 = 0x232C;
pub const PID_SA_SL01: u16 = 0x232D;
pub const PID_SA_SH01_A: u16 = 0x232E;
pub const PID_SA_SH01_B: u16 = 0x232F;
pub const PID_SA_SH01_PRO_A: u16 = 0x2330;
pub const PID_SA_MH01_PRO: u16 = 0x2331;
pub const PID_SA_SH01_PRO_B: u16 = 0x2332;
pub const PID_ES21: u16 = 0x2333;
pub const PID_ES21_PRO_A: u16 = 0x2334;
pub const PID_ES21_M: u16 = 0x2337;
pub const PID_ER21_PRO: u16 = 0x2338;
pub const PID_SH01S: u16 = 0x233E;
pub const PID_ER21: u16 = 0x233F;
pub const PID_SA_SL01C: u16 = 0x2340;
pub const PID_ES21_PRO_KARUBI: u16 = 0x2349;
pub const PID_LEVIATHAN_V4_WIRED: u16 = 0x234A;
pub const PID_ES21_PRO_B: u16 = 0x2352;

// Shared 2.4GHz Receiver PIDs (VID 0x1915)
pub const RAWM_SHARED_RECEIVER_PIDS: &[u16] = &[
    0x232A, // Standard 1K Receiver
    0x232B, // 8K Receiver (Primary)
    0x2335, // 8K Receiver (Alternate)
    0x2336, // DH8 Desktop 8K Receiver
    0x233B, // HS Receiver
    0x233C, // 2.4G Receiver
    0x2346, // HS Receiver (8K, Leviathan V4)
    0x234B, // 2.4G Receiver
];

// Excluded non-mouse keyboards & 3rd-party OEM / unreleased PIDs on VID 0x1915
pub const RAWM_EXCLUDED_PIDS: &[u16] = &[
    0x2339, // ER21M (unreleased)
    0x233A, // G11 (OEM)
    0x2341, // ES11 (unreleased)
    0x2342, // Z68A keyboard
    0x2343, // G11 Plus (OEM)
    0x2344, // G11 Pro (OEM)
    0x2345, // AK60 keyboard
    0x2347, // SADES Dagger Receiver (3rd-party OEM)
    0x2348, // SADES Dagger Mouse (3rd-party OEM)
];

#[derive(Debug, Clone)]
pub struct RawmDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
    pub is_receiver: bool,
    pub crc_supported: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RawmIdentitySnapshot {
    pub device_kind: Option<String>,
    pub device_name: Option<String>,
    pub internal_pid: Option<u16>,
    pub battery_percent: u8,
    pub is_charging: bool,
    pub current_dpi: u16,
    pub polling_hz: u16,
    pub dpi_levels: Vec<u16>,
    pub lod_code: u8,
    pub motion_sync: bool,
    pub angle_snap: bool,
    pub ripple_control: bool,
    pub angle_tune: i8,
    pub sleep_seconds: u16,
    pub crc_supported: bool,
}

pub struct RawmHidClient {
    device: HidDevice,
    pub info: RawmDeviceInfo,
}

/// Returns `true` for all RAWM HUB 2.0 models driven by `rawm_protocol.rs`.
pub fn is_rawm_hub2_device_kind(kind: &str) -> bool {
    crate::mouse_specs::get_spec_for_device(kind).protocol == "rawm_hub2"
}

/// Returns `true` if the `0x1915` PID is a known RAWM keyboard, 3rd-party OEM, or unreleased model.
pub fn is_excluded_rawm_pid(pid: u16) -> bool {
    RAWM_EXCLUDED_PIDS.contains(&pid)
}

/// Returns `true` if the `0x1915` PID is a shared 2.4GHz RAWM receiver.
pub fn is_rawm_shared_receiver(pid: u16) -> bool {
    RAWM_SHARED_RECEIVER_PIDS.contains(&pid)
}

/// Resolves an unambiguous RAWM HUB 2.0 wired/internal mouse PID (`0x1915`) to its `device_kind`.
/// Returns `None` for excluded PIDs (keyboards/OEMs) and shared receivers.
pub fn resolve_rawm_hub2_pid(pid: u16) -> Option<&'static str> {
    if is_excluded_rawm_pid(pid) || is_rawm_shared_receiver(pid) {
        return None;
    }
    match pid {
        PID_RAWM_KNIFE => Some("rawm-knife"),
        PID_SA_ML01 => Some("rawm-sa-ml01"),
        PID_SA_MH01 => Some("rawm-sa-mh01"),
        PID_SA_SL01 => Some("rawm-sa-sl01"),
        PID_SA_SH01_A | PID_SA_SH01_B => Some("rawm-sa-sh01"),
        PID_SA_SH01_PRO_A | PID_SA_SH01_PRO_B => Some("rawm-sa-sh01-pro"),
        PID_SA_MH01_PRO => Some("rawm-sa-mh01-pro"),
        PID_ES21 => Some("rawm-es21"),
        PID_ES21_PRO_A | PID_ES21_PRO_B | PID_ES21_PRO_KARUBI => Some("rawm-es21pro"),
        PID_ES21_M => Some("rawm-es21m"),
        PID_ER21_PRO => Some("rawm-er21pro"),
        PID_SH01S => Some("rawm-sh01s"),
        PID_ER21 => Some("rawm-er21"),
        PID_SA_SL01C => Some("rawm-sa-sl01c"),
        PID_LEVIATHAN_V4_WIRED => Some("rawm-leviathan-v4"),
        _ => None,
    }
}

/// CRC-16/CCITT-FALSE (`poly=0x1021`, `init=0xFFFF`) used by RAWM HUB 2.0 when `crc == 1`.
pub fn rawm_crc16(bytes: &[u8]) -> u16 {
    let mut crc: u16 = 0xFFFF;
    for &b in bytes {
        crc = (crc >> 8) | (crc << 8);
        crc ^= u16::from(b);
        crc ^= (crc & 0xFF) >> 4;
        crc ^= crc << 12;
        crc ^= (crc & 0xFF) << 5;
    }
    crc
}

/// Frames a RAWM HUB 2.0 command packet (`[len_hi|cmd, len_lo, payload...]`).
pub fn build_rawm_frame(cmd: u8, payload: &[u8]) -> Vec<u8> {
    let len = payload.len() + 2;
    let mut out = Vec::with_capacity(len);
    out.push((((len >> 4) as u8) & 0xF0) | (cmd & 0x0F));
    out.push((len & 0xFF) as u8);
    out.extend_from_slice(payload);
    out
}

/// Wraps a framed RAWM command in `CMD_CONFIG (0x03) / CFG_CRC (0x24)` with 2-byte LE CRC-16.
pub fn wrap_rawm_crc16(packet: &[u8]) -> Vec<u8> {
    let total = packet.len() + 5;
    let crc = rawm_crc16(packet);
    let mut out = Vec::with_capacity(total);
    out.push((((total >> 4) as u8) & 0xF0) | (CMD_CONFIG & 0x0F));
    out.push((total & 0xFF) as u8);
    out.push(CFG_CRC);
    out.push((crc & 0xFF) as u8);
    out.push((crc >> 8) as u8);
    out.extend_from_slice(packet);
    out
}

/// Builds the 12-byte `CMD_QUERY (0x01)` frame (`[0x03, 0x00, 0x00, <7B LE unix_ts>]`).
pub fn build_query_frame(unix_secs: u64) -> Vec<u8> {
    let mut payload = [0u8; 10];
    payload[0] = 0x03; // OS_PC
    let mut v = unix_secs;
    for slot in &mut payload[3..10] {
        *slot = (v & 0xFF) as u8;
        v >>= 8;
    }
    build_rawm_frame(CMD_QUERY, &payload)
}

/// Builds a `CFG_SLEEP_TIME (0x21)` command frame.
pub fn build_sleep_frame(seconds: u16, crc_supported: bool) -> Vec<u8> {
    let pkt = build_rawm_frame(
        CMD_CONFIG,
        &[CFG_SLEEP_TIME, (seconds & 0xFF) as u8, (seconds >> 8) as u8],
    );
    if crc_supported {
        wrap_rawm_crc16(&pkt)
    } else {
        pkt
    }
}

/// Chunks a RAWM command into 65-byte hidapi write buffers (`[0x00 report_id] + 64B`).
/// When `channel` is `Some(ch)` (e.g., `Some(0)` after receiver query), prepends `0xC0 | (ch & 0x3F)`.
pub fn chunk_rawm_reports(body: &[u8], channel: Option<u8>) -> Vec<[u8; RAWM_HUB2_REPORT_LEN + 1]> {
    let prefix = usize::from(channel.is_some());
    let max_chunk = RAWM_HUB2_REPORT_LEN - prefix - 1;
    let mut reports = Vec::new();
    for chunk in body.chunks(max_chunk.max(1)) {
        let mut buf = [0u8; RAWM_HUB2_REPORT_LEN + 1];
        buf[0] = 0x00; // Report ID 0
        let mut off = 1;
        if let Some(ch) = channel {
            buf[off] = 0xC0 | (ch & 0x3F);
            off += 1;
        }
        buf[off] = 0x80 | (chunk.len() as u8);
        buf[off + 1..off + 1 + chunk.len()].copy_from_slice(chunk);
        reports.push(buf);
    }
    reports
}

/// Parses a RAWM HUB 2.0 JSON identity payload (`QUERY_RESULT` or `NOTIFY_INFO`).
pub fn parse_hub2_json_identity(json_str: &str) -> Option<RawmIdentitySnapshot> {
    let v: Value = serde_json::from_str(json_str).ok()?;
    let pi = v.get("pi").and_then(|x| x.as_u64()).map(|x| x as u16);
    let dn = v.get("dn").and_then(|x| x.as_str()).map(ToString::to_string);
    let device_kind = pi.and_then(resolve_rawm_hub2_pid).map(ToString::to_string);

    let dpi_levels = v
        .get("cpi_l")
        .and_then(|x| x.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|n| n.as_u64().map(|u| u as u16))
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    let angle_raw = v.get("at").and_then(|x| x.as_u64()).unwrap_or(0) as u8;
    let angle_tune = angle_raw as i8;

    Some(RawmIdentitySnapshot {
        device_kind,
        device_name: dn,
        internal_pid: pi,
        battery_percent: v.get("battery").and_then(|x| x.as_u64()).unwrap_or(0).min(100) as u8,
        is_charging: v.get("chg").or_else(|| v.get("chr")).and_then(|x| x.as_u64()).unwrap_or(0) != 0,
        current_dpi: v.get("cpi").and_then(|x| x.as_u64()).unwrap_or(800) as u16,
        polling_hz: v.get("polling").and_then(|x| x.as_u64()).unwrap_or(1000) as u16,
        dpi_levels,
        lod_code: v.get("lod").and_then(|x| x.as_u64()).unwrap_or(1) as u8,
        motion_sync: v.get("ms").and_then(|x| x.as_u64()).unwrap_or(0) != 0,
        angle_snap: v.get("as").and_then(|x| x.as_u64()).unwrap_or(0) != 0,
        ripple_control: v.get("rctrl").and_then(|x| x.as_u64()).unwrap_or(0) != 0,
        angle_tune,
        sleep_seconds: v.get("st").and_then(|x| x.as_u64()).unwrap_or(60) as u16,
        crc_supported: v.get("crc").and_then(|x| x.as_u64()).unwrap_or(0) != 0,
    })
}

/// Extracts a JSON object substring `{...}` from a RAWM HUB 2.0 stream buffer if complete.
pub fn extract_complete_json(stream: &[u8]) -> Option<&str> {
    let start = stream.iter().position(|&b| b == b'{')?;
    let end = stream.iter().rposition(|&b| b == b'}')?;
    if end <= start {
        return None;
    }
    std::str::from_utf8(&stream[start..=end]).ok()
}

impl RawmHidClient {
    /// Connects to a RAWM HUB 2.0 device (`VID 0x1915`, `UP 0xFF00`, `Usage 0x0001`).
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
        let id = client.query_identity().ok()?;
        Some((id.is_charging, id.battery_percent, mode, None))
    }

    /// Enumerates connected RAWM HUB 2.0 devices (`VID 0x1915`), dynamically probing shared
    /// receivers (`0x232A/232B/2335/2336/233B/233C/2346/234B`) via `query_identity()` -> `pi`.
    pub fn detect_connected_rawm_devices(api: &HidApi) -> Vec<(u16, u16, &'static str, bool)> {
        let mut out = Vec::new();
        let mut seen_pids = std::collections::HashSet::new();
        for dev_info in api.device_list() {
            let vid = dev_info.vendor_id();
            let pid = dev_info.product_id();
            if vid != RAWM_HUB2_VID || is_excluded_rawm_pid(pid) {
                continue;
            }
            if is_rawm_shared_receiver(pid) {
                if dev_info.usage_page() != RAWM_HUB2_USAGE_PAGE
                    || dev_info.usage() != RAWM_HUB2_USAGE
                    || !seen_pids.insert(pid)
                {
                    continue;
                }
                if let Ok(device) = dev_info.open_device(api) {
                    let client = Self {
                        device,
                        info: RawmDeviceInfo {
                            vid,
                            pid,
                            connection_mode: ConnectionMode::Wireless24G,
                            device_kind: String::new(),
                            product_name: dev_info
                                .product_string()
                                .unwrap_or("RAWM Receiver")
                                .to_string(),
                            is_receiver: true,
                            crc_supported: false,
                        },
                    };
                    if let Ok(id) = client.query_identity() {
                        if let Some(kind) = id.internal_pid.and_then(resolve_rawm_hub2_pid) {
                            out.push((vid, pid, kind, false));
                        }
                    }
                }
            } else if let Some(kind) = resolve_rawm_hub2_pid(pid) {
                if seen_pids.insert(pid) {
                    out.push((vid, pid, kind, true));
                }
            }
        }
        out
    }

    /// Opens a RAWM HUB 2.0 wired mouse or 2-stage shared receiver matching `target_kind`.
    pub fn open_for_kind(
        api: &HidApi,
        target_kind: &str,
        preferred: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        if !is_rawm_hub2_device_kind(target_kind) {
            return Err(format!("Unsupported RAWM HUB 2.0 device kind: {target_kind}"));
        }
        let spec = crate::mouse_specs::get_spec_for_device(target_kind);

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
            if is_excluded_rawm_pid(pid) {
                continue;
            }
            for dev_info in api.device_list().filter(|d| {
                d.vendor_id() == RAWM_HUB2_VID
                    && d.product_id() == pid
                    && d.usage_page() == RAWM_HUB2_USAGE_PAGE
                    && d.usage() == RAWM_HUB2_USAGE
            }) {
                let Ok(device) = dev_info.open_device(api) else {
                    continue;
                };
                let is_receiver = !is_wired && is_rawm_shared_receiver(pid);
                let product_name = dev_info
                    .product_string()
                    .unwrap_or(&spec.display_name)
                    .to_string();
                let mut client = Self {
                    device,
                    info: RawmDeviceInfo {
                        vid: RAWM_HUB2_VID,
                        pid,
                        connection_mode: if is_wired {
                            ConnectionMode::Wired
                        } else {
                            ConnectionMode::Wireless24G
                        },
                        device_kind: target_kind.to_string(),
                        product_name,
                        is_receiver,
                        crc_supported: false,
                    },
                };
                if is_receiver {
                    if let Ok(id) = client.query_identity() {
                        client.info.crc_supported = id.crc_supported;
                        if id.device_kind.as_deref() == Some(target_kind) {
                            return Ok(client);
                        }
                    }
                    continue;
                }
                return Ok(client);
            }
        }

        Err(format!("No connected RAWM HUB 2.0 device found for {target_kind}"))
    }

    /// Queries device identity & telemetry via `CMD_QUERY (0x01)`.
    pub fn query_identity(&self) -> Result<RawmIdentitySnapshot, String> {
        let secs = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let frame = build_query_frame(secs);
        for report in chunk_rawm_reports(&frame, None) {
            self.device
                .write(&report)
                .map_err(|e| format!("RAWM HID write failed: {e}"))?;
            thread::sleep(Duration::from_millis(20));
        }

        let mut stream = Vec::new();
        let mut buf = [0u8; RAWM_HUB2_REPORT_LEN + 1];
        for _ in 0..24 {
            match self.device.read_timeout(&mut buf, 60) {
                Ok(n) if n > 1 => {
                    // Inbound dongle frames start with [0x80|len]; wired 0x52 has 18B header
                    if buf[0] == 0x52 && n > 19 {
                        stream.extend_from_slice(&buf[19..n]);
                    } else if (buf[0] & 0x80) != 0 {
                        let chunk_len = (buf[0] & 0x3F) as usize;
                        let end = (1 + chunk_len).min(n);
                        stream.extend_from_slice(&buf[1..end]);
                    } else {
                        stream.extend_from_slice(&buf[..n]);
                    }
                    if let Some(json_str) = extract_complete_json(&stream) {
                        if let Some(snap) = parse_hub2_json_identity(json_str) {
                            return Ok(snap);
                        }
                    }
                }
                Ok(_) => {}
                Err(e) => return Err(format!("RAWM HID read failed: {e}")),
            }
        }
        Err("RAWM HUB 2.0 query timed out".to_string())
    }

    /// Sends a sleep timeout update (routed via channel 0 `0xC0` on wireless receivers).
    pub fn set_sleep_seconds(&self, seconds: u16) -> Result<(), String> {
        let frame = build_sleep_frame(seconds, self.info.crc_supported);
        let channel = if self.info.is_receiver { Some(0) } else { None };
        for report in chunk_rawm_reports(&frame, channel) {
            self.device
                .write(&report)
                .map_err(|e| format!("RAWM sleep write failed: {e}"))?;
            thread::sleep(Duration::from_millis(20));
        }
        let save = build_rawm_frame(CMD_ACTION, &[ACTION_SAVE_TO_FDS]);
        let save_wrapped = if self.info.crc_supported {
            wrap_rawm_crc16(&save)
        } else {
            save
        };
        for report in chunk_rawm_reports(&save_wrapped, channel) {
            self.device
                .write(&report)
                .map_err(|e| format!("RAWM save write failed: {e}"))?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_all_hub2_models_and_karubi_and_knife() {
        assert_eq!(resolve_rawm_hub2_pid(0x2328), Some("rawm-knife"));
        assert_eq!(resolve_rawm_hub2_pid(0x2329), Some("rawm-sa-ml01"));
        assert_eq!(resolve_rawm_hub2_pid(0x232C), Some("rawm-sa-mh01"));
        assert_eq!(resolve_rawm_hub2_pid(0x232D), Some("rawm-sa-sl01"));
        assert_eq!(resolve_rawm_hub2_pid(0x232E), Some("rawm-sa-sh01"));
        assert_eq!(resolve_rawm_hub2_pid(0x232F), Some("rawm-sa-sh01"));
        assert_eq!(resolve_rawm_hub2_pid(0x2330), Some("rawm-sa-sh01-pro"));
        assert_eq!(resolve_rawm_hub2_pid(0x2331), Some("rawm-sa-mh01-pro"));
        assert_eq!(resolve_rawm_hub2_pid(0x2332), Some("rawm-sa-sh01-pro"));
        assert_eq!(resolve_rawm_hub2_pid(0x2333), Some("rawm-es21"));
        assert_eq!(resolve_rawm_hub2_pid(0x2334), Some("rawm-es21pro"));
        assert_eq!(resolve_rawm_hub2_pid(0x2352), Some("rawm-es21pro"));
        assert_eq!(resolve_rawm_hub2_pid(0x2349), Some("rawm-es21pro")); // Akami Karubi collab
        assert_eq!(resolve_rawm_hub2_pid(0x2337), Some("rawm-es21m"));
        assert_eq!(resolve_rawm_hub2_pid(0x2338), Some("rawm-er21pro"));
        assert_eq!(resolve_rawm_hub2_pid(0x233E), Some("rawm-sh01s"));
        assert_eq!(resolve_rawm_hub2_pid(0x233F), Some("rawm-er21"));
        assert_eq!(resolve_rawm_hub2_pid(0x2340), Some("rawm-sa-sl01c"));
        assert_eq!(resolve_rawm_hub2_pid(0x234A), Some("rawm-leviathan-v4"));
    }

    #[test]
    fn excludes_keyboards_oems_and_shared_receivers() {
        for pid in [0x2342, 0x2345, 0x2347, 0x2348, 0x233A, 0x2343, 0x2344, 0x2339, 0x2341] {
            assert!(is_excluded_rawm_pid(pid));
            assert_eq!(resolve_rawm_hub2_pid(pid), None);
        }
        for rpid in RAWM_SHARED_RECEIVER_PIDS {
            assert!(is_rawm_shared_receiver(*rpid));
            assert_eq!(resolve_rawm_hub2_pid(*rpid), None);
        }
        // Zero collision with Waizowl / Ninjutso on 0x1915
        assert_eq!(resolve_rawm_hub2_pid(0x3301), None);
        assert_eq!(resolve_rawm_hub2_pid(0x0728), None);
        assert_eq!(resolve_rawm_hub2_pid(0xAE1C), None);
    }

    #[test]
    fn receiver_channel_zero_and_crc16_framing() {
        let sleep = build_sleep_frame(60, true);
        assert_eq!(sleep[2], CFG_CRC);
        let direct = chunk_rawm_reports(&sleep, None);
        assert_eq!(direct[0][0], 0x00);
        assert_eq!(direct[0][1] & 0x80, 0x80);

        let routed = chunk_rawm_reports(&sleep, Some(0));
        assert_eq!(routed[0][0], 0x00);
        assert_eq!(routed[0][1], 0xC0);
        assert_eq!(routed[0][2] & 0x80, 0x80);
    }

    #[test]
    fn parses_hub2_json_identity_for_karubi() {
        let sample = r#"{"dn":"ES21Pro(AkamiKarubi Model)","pi":9033,"battery":87,"chg":0,"cpi":1600,"polling":4000,"cpi_l":[400,800,1600,3200],"lod":1,"ms":1,"at":0,"as":0,"rctrl":0,"st":60,"crc":1}"#;
        let parsed = parse_hub2_json_identity(sample).expect("valid JSON");
        assert_eq!(parsed.internal_pid, Some(0x2349));
        assert_eq!(parsed.device_kind.as_deref(), Some("rawm-es21pro"));
        assert_eq!(parsed.battery_percent, 87);
        assert_eq!(parsed.polling_hz, 4000);
        assert!(parsed.crc_supported);
    }
}
