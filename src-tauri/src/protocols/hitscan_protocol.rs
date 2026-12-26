//! Dual-generation USB HID protocol driver for HITSCAN gaming mice (VID `0x3770`).
//!
//! Primary-source wire specifications verified from:
//! - `fayewave/hyperlight-tray` (`PROTOCOL.md`, `src/hid.rs`) — hardware-verified Gen 1
//! - `OpenMouse-Project/mouse-protocol` (`docs/hitscan-protocol.md`, `docs/hitscan-web-protocol.md`,
//!   `src/hitscan/{index,settings,xvi}.ts`)
//!
//! Supports all 3 HITSCAN models:
//! 1. **Gen 1 (`H1` — `hitscan-hyperlight`)**: VID `0x3770`, PIDs `0x0100` (wired), `0x0200` (1K),
//!    `0x0300` (8K). Interface `MI_01`, Usage Page `0xFF02`, Usage `0x0002`, 17-byte Output/Input
//!    Report ID `0x08`, `0x55`-complement checksum, two-range PAW3395 DPI encoder.
//! 2. **Gen 2 XVI (`H2` — `hitscan-hyperlight-x`, `hitscan-hyperlight-n`)**: VID `0x3770`, PIDs
//!    `0x0136` (Hyperlight X wired), `0x0194` (Hyperlight N wired), `0x0300` (shared 8K receiver).
//!    64-byte Feature Report ID `0x00`, `0xA1` status byte, big-endian 16-bit DPI & auto-sleep.

use crate::hid_protocol::ConnectionMode;
use hidapi::{HidApi, HidDevice};
use std::thread;
use std::time::{Duration, Instant};

pub const HITSCAN_VID: u16 = 0x3770;
pub const HITSCAN_GEN1_WIRED_PID: u16 = 0x0100;
pub const HITSCAN_GEN1_1K_PID: u16 = 0x0200;
pub const HITSCAN_SHARED_8K_PID: u16 = 0x0300;
pub const HITSCAN_HYPERLIGHT_X_PID: u16 = 0x0136;
pub const HITSCAN_HYPERLIGHT_N_PID: u16 = 0x0194;

pub const HITSCAN_GEN1_USAGE_PAGE: u16 = 0xFF02;
pub const HITSCAN_GEN1_USAGE: u16 = 0x0002;
pub const HITSCAN_GEN1_REPORT_ID: u8 = 0x08;
pub const HITSCAN_GEN1_REPORT_LEN: usize = 17;

pub const HITSCAN_XVI_REPORT_LEN: usize = 64;
pub const HITSCAN_XVI_DEVICE_ID: u8 = 0x02;
pub const HITSCAN_XVI_STATUS_OK: u8 = 0xA1;
pub const HITSCAN_XVI_STATUS_ASLEEP: u8 = 0x02;

// Gen 1 commands & flash addresses
const G1_CMD_ONLINE: u8 = 0x03;
const G1_CMD_BATTERY: u8 = 0x04;
const G1_CMD_WRITE: u8 = 0x07;
const G1_CMD_READ: u8 = 0x08;
const G1_CMD_NOTIFY: u8 = 0x0A;

const G1_ADDR_POLLING: u16 = 0x0000;
const G1_ADDR_ACTIVE_DPI: u16 = 0x0004;
const G1_ADDR_LOD: u16 = 0x000A;
const G1_ADDR_DPI_TABLE: u16 = 0x000C;
const G1_ADDR_DEBOUNCE: u16 = 0x00A9;
const G1_ADDR_SLEEP: u16 = 0x00B7;

// Gen 2 XVI classes & commands
const XVI_CLASS_CONFIG: u8 = 0x00;
const XVI_CLASS_SENSOR: u8 = 0x01;

const XVI_CMD_BATTERY: u8 = 0x83;
const XVI_CMD_PROFILE_GET: u8 = 0x85;
const XVI_CMD_DEVICE_PID_GET: u8 = 0x8B;
const XVI_CMD_SLEEP_SET: u8 = 0x07;
const XVI_CMD_TIMINGS_GET: u8 = 0x88;
const XVI_CMD_TIMINGS_SET: u8 = 0x08;

const XVI_CMD_POLLING_SET: u8 = 0x00;
const XVI_CMD_POLLING_GET: u8 = 0x80;
const XVI_CMD_DPI_STAGES_SET: u8 = 0x01;
const XVI_CMD_DPI_STAGES_GET: u8 = 0x81;
const XVI_CMD_DPI_ACTIVE_GET: u8 = 0x82;
const XVI_CMD_LOD_SET: u8 = 0x08;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HitscanProtocolFamily {
    Gen1Report8,
    Gen2Xvi,
}

#[derive(Debug, Clone)]
pub struct HitscanDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
    pub family: HitscanProtocolFamily,
}

pub struct HitscanHidClient {
    device: HidDevice,
    pub info: HitscanDeviceInfo,
}

/// Returns `true` if the `MouseSpec` protocol field routes this device to the HITSCAN driver.
pub fn is_hitscan_device_kind(kind: &str) -> bool {
    let proto = crate::mouse_specs::get_spec_for_device(kind).protocol;
    proto == "hitscan" || proto.starts_with("hitscan_")
}

/// Returns `true` for the shared HITSCAN 8K dongle (`0x3770:0x0300`).
pub fn is_hitscan_shared_dongle(vid: u16, pid: u16) -> bool {
    vid == HITSCAN_VID && pid == HITSCAN_SHARED_8K_PID
}

/// Resolves a HITSCAN Gen 2 XVI `GetDevicePID (0x8B)` hardware PID to its `device_kind`.
pub fn resolve_hitscan_gen2_pid(device_pid: u16) -> Option<&'static str> {
    match device_pid {
        HITSCAN_HYPERLIGHT_X_PID => Some("hitscan-hyperlight-x"),
        HITSCAN_HYPERLIGHT_N_PID => Some("hitscan-hyperlight-n"),
        _ => None,
    }
}

/// Parses a 64-byte normalized XVI `GetDevicePID (0x8B)` response into the paired mouse PID.
pub fn parse_xvi_device_pid(rsp: &[u8; HITSCAN_XVI_REPORT_LEN]) -> Option<u16> {
    if rsp[0] != HITSCAN_XVI_STATUS_OK
        || rsp[4] != XVI_CLASS_CONFIG
        || rsp[5] != XVI_CMD_DEVICE_PID_GET
    {
        return None;
    }
    let pid = u16::from_be_bytes([rsp[10], rsp[11]]);
    if pid == 0 {
        None
    } else {
        Some(pid)
    }
}

/// Classifies a HITSCAN device kind into Gen 1 (`Report8`) or Gen 2 (`XVI`).
pub fn classify_hitscan_family(device_kind: &str) -> Option<HitscanProtocolFamily> {
    match device_kind {
        "hitscan-hyperlight" => Some(HitscanProtocolFamily::Gen1Report8),
        "hitscan-hyperlight-x" | "hitscan-hyperlight-n" => Some(HitscanProtocolFamily::Gen2Xvi),
        _ => None,
    }
}

// ---------------------------------------------------------------------------
// Gen 1 (H1) Wire-level codec helpers
// ---------------------------------------------------------------------------

/// Computes Gen 1 Report-8 checksum: `(0x55 - sum(report[0..16])) & 0xFF`.
pub fn hitscan_gen1_checksum(report: &[u8; HITSCAN_GEN1_REPORT_LEN]) -> u8 {
    let sum: u32 = report[..16].iter().map(|&b| b as u32).sum();
    0x55u8.wrapping_sub((sum & 0xFF) as u8)
}

/// Computes inner flash record checksum: `(0x55 - sum(data)) & 0xFF`.
pub fn hitscan_data_checksum(data: &[u8]) -> u8 {
    let sum: u32 = data.iter().map(|&b| b as u32).sum();
    0x55u8.wrapping_sub((sum & 0xFF) as u8)
}

/// Builds a 17-byte Gen 1 Output Report (including leading Report ID `0x08`).
pub fn build_gen1_packet(cmd: u8, addr: u16, data: &[u8]) -> [u8; HITSCAN_GEN1_REPORT_LEN] {
    let mut buf = [0u8; HITSCAN_GEN1_REPORT_LEN];
    buf[0] = HITSCAN_GEN1_REPORT_ID;
    buf[1] = cmd;
    buf[2] = 0x00;
    buf[3] = (addr >> 8) as u8;
    buf[4] = (addr & 0xFF) as u8;
    let n = data.len().min(10);
    buf[5] = n as u8;
    buf[6..6 + n].copy_from_slice(&data[..n]);
    buf[16] = hitscan_gen1_checksum(&buf);
    buf
}

/// Validates a 17-byte Gen 1 Input Report checksum and Report ID.
pub fn hitscan_gen1_validate_reply(reply: &[u8; HITSCAN_GEN1_REPORT_LEN]) -> bool {
    reply[0] == HITSCAN_GEN1_REPORT_ID && hitscan_gen1_checksum(reply) == reply[16]
}

/// Parses Gen 1 `0x04` battery reply into `(is_charging, percent, millivolts)`.
pub fn hitscan_gen1_parse_battery(reply: &[u8; HITSCAN_GEN1_REPORT_LEN]) -> Option<(bool, u8, u16)> {
    if !hitscan_gen1_validate_reply(reply) || reply[1] != G1_CMD_BATTERY {
        return None;
    }
    let pct = reply[6].min(100);
    let charging = reply[7] != 0;
    let mv = u16::from_be_bytes([reply[8], reply[9]]);
    Some((charging, pct, mv))
}

/// Encodes Gen 1 polling rate (Hz) to flash byte.
pub fn hitscan_gen1_encode_polling_rate(hz: u16) -> Option<u8> {
    match hz {
        125 => Some(8),
        250 => Some(4),
        500 => Some(2),
        1000 => Some(1),
        2000 => Some(16),
        4000 => Some(32),
        8000 => Some(64),
        _ => None,
    }
}

/// Decodes Gen 1 polling rate flash byte to Hz.
pub fn hitscan_gen1_decode_polling_rate(code: u8) -> Option<u16> {
    match code {
        8 => Some(125),
        4 => Some(250),
        2 => Some(500),
        1 => Some(1000),
        16 => Some(2000),
        32 => Some(4000),
        64 => Some(8000),
        _ => None,
    }
}

/// Encodes Gen 1 PAW3395 two-range DPI (`50..=4050` in 50-steps, `4100..=26000` in 100-steps).
/// Returns `(checksummed_4byte_record, effective_dpi)`.
pub fn hitscan_gen1_encode_3395_dpi(dpi: u16) -> Option<([u8; 4], u16)> {
    if !(50..=26000).contains(&dpi) || dpi % 50 != 0 {
        return None;
    }
    let scale: u16 = if dpi > 4050 { 2 } else { 1 };
    let encoded = (dpi / (scale * 50)) - 1;
    let flags = (if scale == 2 { 0x11 } else { 0x00 }) | (((encoded >> 8) as u8) * 0x44);
    let low = (encoded & 0xFF) as u8;
    let cksum = hitscan_data_checksum(&[low, low, flags]);
    let effective = (encoded + 1) * scale * 50;
    Some(([low, low, flags, cksum], effective))
}

/// Decodes a canonical 4-byte Gen 1 PAW3395 DPI record.
pub fn hitscan_gen1_decode_3395_dpi(data: &[u8; 4]) -> Option<u16> {
    if hitscan_data_checksum(&data[..3]) != data[3] || data[0] != data[1] {
        return None;
    }
    let flags = data[2];
    if !matches!(flags, 0x00 | 0x11 | 0x55) {
        return None;
    }
    let encoded = (data[0] as u16) + if (flags & 0x04) != 0 { 256 } else { 0 };
    let dpi = (encoded + 1) * if (flags & 0x01) != 0 { 100 } else { 50 };
    if !(50..=26000).contains(&dpi) {
        return None;
    }
    Some(dpi)
}

// ---------------------------------------------------------------------------
// Gen 2 XVI (H2) Wire-level codec helpers
// ---------------------------------------------------------------------------

/// Builds a 64-byte Gen 2 XVI Feature Report frame (without leading Report ID `0x00`).
pub fn build_xvi_frame(
    length: u8,
    class: u8,
    cmd: u8,
    data: &[u8],
    device_id: u8,
) -> [u8; HITSCAN_XVI_REPORT_LEN] {
    let mut buf = [0u8; HITSCAN_XVI_REPORT_LEN];
    buf[2] = device_id;
    buf[3] = length;
    buf[4] = class;
    buf[5] = cmd;
    let n = data.len().min(HITSCAN_XVI_REPORT_LEN - 6);
    buf[6..6 + n].copy_from_slice(&data[..n]);
    buf
}

/// Normalizes a Gen 2 XVI Feature Report reply (stripping optional leading `0x00` report ID).
pub fn hitscan_xvi_normalize_reply(raw: &[u8]) -> Option<[u8; HITSCAN_XVI_REPORT_LEN]> {
    let slice = if raw.len() > HITSCAN_XVI_REPORT_LEN
        || (!raw.is_empty() && raw[0] == 0x00 && raw.len() >= HITSCAN_XVI_REPORT_LEN + 1)
    {
        &raw[1..]
    } else {
        raw
    };
    if slice.len() < HITSCAN_XVI_REPORT_LEN {
        return None;
    }
    let mut out = [0u8; HITSCAN_XVI_REPORT_LEN];
    out.copy_from_slice(&slice[..HITSCAN_XVI_REPORT_LEN]);
    Some(out)
}

/// Encodes Gen 2 XVI polling rate (Hz) to protocol code.
pub fn hitscan_xvi_encode_polling_rate(hz: u16) -> Option<u8> {
    match hz {
        125 => Some(8),
        250 => Some(4),
        500 => Some(2),
        1000 => Some(1),
        2000 => Some(32),
        4000 => Some(64),
        8000 => Some(128),
        _ => None,
    }
}

/// Decodes Gen 2 XVI polling rate code to Hz (`16` is the receiver's alternate 1 kHz code).
pub fn hitscan_xvi_decode_polling_rate(code: u8) -> Option<u16> {
    match code {
        8 => Some(125),
        4 => Some(250),
        2 => Some(500),
        1 | 16 => Some(1000),
        32 => Some(2000),
        64 => Some(4000),
        128 => Some(8000),
        _ => None,
    }
}

/// Encodes Gen 2 XVI LOD (`0.7mm -> 0x87`, `1mm -> 0x01`, `2mm -> 0x02`).
pub fn hitscan_xvi_encode_lod(mm: f32) -> Option<u8> {
    if (mm - 0.7).abs() < 0.15 {
        Some(7 | 0x80)
    } else if (mm - 1.0).abs() < 0.25 {
        Some(1)
    } else if (mm - 2.0).abs() < 0.25 {
        Some(2)
    } else {
        None
    }
}

/// Decodes Gen 2 XVI LOD byte to millimetres.
pub fn hitscan_xvi_decode_lod(raw: u8) -> Option<f32> {
    let mm = if (raw & 0x80) != 0 {
        (raw & 0x7F) as f32 / 10.0
    } else {
        raw as f32
    };
    if (mm - 0.7).abs() < 0.05 || (mm - 1.0).abs() < 0.05 || (mm - 2.0).abs() < 0.05 {
        Some(mm)
    } else {
        None
    }
}

// ---------------------------------------------------------------------------
// HitscanHidClient implementation
// ---------------------------------------------------------------------------

impl HitscanHidClient {
    pub fn open_for_device_kind(
        device_kind: &str,
        preferred: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        if preferred == Some(ConnectionMode::Bluetooth) {
            return Err("Bluetooth mode does not use HITSCAN USB HID".to_string());
        }
        let family = classify_hitscan_family(device_kind)
            .ok_or_else(|| format!("{device_kind} is not a HITSCAN device"))?;
        let spec = crate::mouse_specs::get_spec_for_device(device_kind);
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
            let mut devs: Vec<_> = api
                .device_list()
                .filter(|d| d.vendor_id() == HITSCAN_VID && d.product_id() == pid)
                .collect();
            devs.sort_by_key(|d| match family {
                HitscanProtocolFamily::Gen1Report8 => (
                    if d.usage_page() == HITSCAN_GEN1_USAGE_PAGE
                        && d.usage() == HITSCAN_GEN1_USAGE
                    {
                        0
                    } else if d.interface_number() == 1 {
                        1
                    } else {
                        2
                    },
                    d.interface_number(),
                ),
                HitscanProtocolFamily::Gen2Xvi => (
                    if d.usage_page() >= 0xFF00 { 0 } else { 1 },
                    d.interface_number(),
                ),
            });

            for dev_info in devs {
                if family == HitscanProtocolFamily::Gen1Report8
                    && dev_info.usage_page() != HITSCAN_GEN1_USAGE_PAGE
                    && dev_info.usage_page() != 0
                {
                    continue;
                }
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
                        info: HitscanDeviceInfo {
                            vid: HITSCAN_VID,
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

        Err(format!("No HITSCAN USB HID device found for {device_kind}"))
    }

    pub fn connect_for_kind(
        target_kind: &str,
        preferred: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        Self::open_for_device_kind(target_kind, preferred)
    }

    fn probe_alive(&self) -> bool {
        match self.info.family {
            HitscanProtocolFamily::Gen1Report8 => {
                self.g1_exchange(&build_gen1_packet(G1_CMD_ONLINE, 0, &[]))
                    .is_ok()
                    || self.get_battery().is_some()
            }
            HitscanProtocolFamily::Gen2Xvi => {
                self.xvi_exchange(2, XVI_CLASS_CONFIG, XVI_CMD_BATTERY, &[], HITSCAN_XVI_DEVICE_ID)
                    .is_ok()
                    || self.get_polling_rate().is_some()
            }
        }
    }

    // -----------------------------------------------------------------------
    // Gen 1 (H1) transport
    // -----------------------------------------------------------------------

    fn g1_exchange(
        &self,
        req: &[u8; HITSCAN_GEN1_REPORT_LEN],
    ) -> Result<[u8; HITSCAN_GEN1_REPORT_LEN], String> {
        let cmd = req[1];
        for _attempt in 0..3 {
            self.device
                .write(req)
                .map_err(|e| format!("HITSCAN Gen1 write failed: {e}"))?;
            let deadline = Instant::now() + Duration::from_millis(150);
            let mut raw = [0u8; 64];
            while Instant::now() < deadline {
                let n = self
                    .device
                    .read_timeout(&mut raw, 50)
                    .map_err(|e| format!("HITSCAN Gen1 read failed: {e}"))?;
                if n < HITSCAN_GEN1_REPORT_LEN {
                    continue;
                }
                let mut rsp = [0u8; HITSCAN_GEN1_REPORT_LEN];
                rsp.copy_from_slice(&raw[..HITSCAN_GEN1_REPORT_LEN]);
                if !hitscan_gen1_validate_reply(&rsp) || rsp[1] == G1_CMD_NOTIFY {
                    continue;
                }
                if rsp[1] != cmd {
                    continue;
                }
                if cmd == G1_CMD_WRITE && rsp != *req {
                    continue;
                }
                if cmd == G1_CMD_READ && (rsp[3] != req[3] || rsp[4] != req[4] || rsp[5] != req[5])
                {
                    continue;
                }
                return Ok(rsp);
            }
        }
        Err(format!("HITSCAN Gen1 timeout on cmd 0x{cmd:02X}"))
    }

    fn g1_ensure_awake(&self) -> Result<(), String> {
        if self.info.connection_mode == ConnectionMode::Wired {
            return Ok(());
        }
        let rsp = self.g1_exchange(&build_gen1_packet(G1_CMD_ONLINE, 0, &[]))?;
        if rsp[6] == 0 {
            return Err("HITSCAN mouse is asleep; move it to wake before writing".to_string());
        }
        Ok(())
    }

    fn g1_read_flash(&self, addr: u16, len: usize) -> Result<Vec<u8>, String> {
        let mut out = vec![0u8; len];
        let mut offset = 0;
        while offset < len {
            let chunk = (len - offset).min(10);
            let cur = addr + offset as u16;
            let mut req = [0u8; HITSCAN_GEN1_REPORT_LEN];
            req[0] = HITSCAN_GEN1_REPORT_ID;
            req[1] = G1_CMD_READ;
            req[3] = (cur >> 8) as u8;
            req[4] = (cur & 0xFF) as u8;
            req[5] = chunk as u8;
            req[16] = hitscan_gen1_checksum(&req);
            let rsp = self.g1_exchange(&req)?;
            out[offset..offset + chunk].copy_from_slice(&rsp[6..6 + chunk]);
            offset += chunk;
        }
        Ok(out)
    }

    fn g1_write_flash(&self, addr: u16, data: &[u8]) -> Result<(), String> {
        self.g1_ensure_awake()?;
        let mut offset = 0;
        while offset < data.len() {
            let chunk = (data.len() - offset).min(10);
            let cur = addr + offset as u16;
            let req = build_gen1_packet(G1_CMD_WRITE, cur, &data[offset..offset + chunk]);
            self.g1_exchange(&req)?;
            offset += chunk;
        }
        Ok(())
    }

    fn g1_write_scalar(&self, addr: u16, val: u8) -> Result<(), String> {
        self.g1_write_flash(addr, &[val, hitscan_data_checksum(&[val])])
    }

    // -----------------------------------------------------------------------
    // Gen 2 XVI (H2) transport
    // -----------------------------------------------------------------------

    fn xvi_exchange(
        &self,
        length: u8,
        class: u8,
        cmd: u8,
        data: &[u8],
        device_id: u8,
    ) -> Result<[u8; HITSCAN_XVI_REPORT_LEN], String> {
        let frame = build_xvi_frame(length, class, cmd, data, device_id);
        let mut out = [0u8; HITSCAN_XVI_REPORT_LEN + 1];
        out[0] = 0x00;
        out[1..].copy_from_slice(&frame);

        for _send_try in 0..5 {
            self.device
                .send_feature_report(&out)
                .map_err(|e| format!("HITSCAN XVI feature write failed: {e}"))?;
            thread::sleep(Duration::from_millis(20));

            let mut raw = [0u8; HITSCAN_XVI_REPORT_LEN + 1];
            for _poll in 0..30 {
                raw[0] = 0x00;
                if let Ok(n) = self.device.get_feature_report(&mut raw) {
                    if let Some(rsp) = hitscan_xvi_normalize_reply(&raw[..n]) {
                        if rsp[4] == class && rsp[5] == cmd {
                            if rsp[0] == HITSCAN_XVI_STATUS_ASLEEP {
                                return Err("HITSCAN XVI mouse is asleep".to_string());
                            }
                            if rsp[0] == HITSCAN_XVI_STATUS_OK {
                                return Ok(rsp);
                            }
                        }
                    }
                }
                thread::sleep(Duration::from_millis(10));
            }
        }
        Err(format!("HITSCAN XVI timeout on class {class} cmd 0x{cmd:02X}"))
    }

    fn xvi_active_profile(&self) -> u8 {
        self.xvi_exchange(1, XVI_CLASS_CONFIG, XVI_CMD_PROFILE_GET, &[], HITSCAN_XVI_DEVICE_ID)
            .map(|r| r[6].clamp(1, 10))
            .unwrap_or(1)
    }

    // -----------------------------------------------------------------------
    // Unified Public API
    // -----------------------------------------------------------------------

    /// Reads `(is_charging, battery_percent)`.
    pub fn get_battery(&self) -> Option<(bool, u8)> {
        match self.info.family {
            HitscanProtocolFamily::Gen1Report8 => {
                let rsp = self
                    .g1_exchange(&build_gen1_packet(G1_CMD_BATTERY, 0, &[]))
                    .ok()?;
                let (charging, pct, _mv) = hitscan_gen1_parse_battery(&rsp)?;
                Some((charging, pct))
            }
            HitscanProtocolFamily::Gen2Xvi => {
                let rsp = self
                    .xvi_exchange(2, XVI_CLASS_CONFIG, XVI_CMD_BATTERY, &[], HITSCAN_XVI_DEVICE_ID)
                    .ok()?;
                let charging = rsp[6] != 0;
                let pct = rsp[7].min(100);
                Some((charging, pct))
            }
        }
    }

    /// Reads active `(dpi_x, dpi_y)`.
    pub fn get_dpi(&self) -> Option<(u16, u16)> {
        match self.info.family {
            HitscanProtocolFamily::Gen1Report8 => {
                let active = self.g1_read_flash(G1_ADDR_ACTIVE_DPI, 2).ok()?;
                let stage = (active[0] as u16).min(3);
                let raw = self.g1_read_flash(G1_ADDR_DPI_TABLE + stage * 4, 4).ok()?;
                let rec: [u8; 4] = raw.try_into().ok()?;
                let dpi = hitscan_gen1_decode_3395_dpi(&rec)?;
                Some((dpi, dpi))
            }
            HitscanProtocolFamily::Gen2Xvi => {
                let prof = self.xvi_active_profile();
                let act = self
                    .xvi_exchange(2, XVI_CLASS_SENSOR, XVI_CMD_DPI_ACTIVE_GET, &[prof], HITSCAN_XVI_DEVICE_ID)
                    .ok()?;
                let stage_idx = act[7].saturating_sub(1) as usize;
                let stg = self
                    .xvi_exchange(10, XVI_CLASS_SENSOR, XVI_CMD_DPI_STAGES_GET, &[prof, 6], HITSCAN_XVI_DEVICE_ID)
                    .ok()?;
                let count = stg[7] as usize;
                if stage_idx >= count || 8 + stage_idx * 4 + 4 > HITSCAN_XVI_REPORT_LEN {
                    return None;
                }
                let base = 8 + stage_idx * 4;
                let x = u16::from_be_bytes([stg[base], stg[base + 1]]);
                let y = u16::from_be_bytes([stg[base + 2], stg[base + 3]]);
                Some((x, y))
            }
        }
    }

    /// Sets active DPI stage to `(dpi_x, dpi_y)`.
    pub fn set_dpi(&self, dpi_x: u16, dpi_y: u16) -> Result<(), String> {
        match self.info.family {
            HitscanProtocolFamily::Gen1Report8 => {
                let (rec, _effective) = hitscan_gen1_encode_3395_dpi(dpi_x)
                    .ok_or_else(|| format!("Unsupported HITSCAN Gen1 DPI: {dpi_x}"))?;
                let active = self.g1_read_flash(G1_ADDR_ACTIVE_DPI, 2)?;
                let stage = (active[0] as u16).min(3);
                self.g1_write_flash(G1_ADDR_DPI_TABLE + stage * 4, &rec)
            }
            HitscanProtocolFamily::Gen2Xvi => {
                if !(50..=30000).contains(&dpi_x)
                    || !(50..=30000).contains(&dpi_y)
                    || dpi_x % 50 != 0
                    || dpi_y % 50 != 0
                {
                    return Err(format!("Unsupported HITSCAN XVI DPI: {dpi_x}x{dpi_y}"));
                }
                let prof = self.xvi_active_profile();
                let act = self.xvi_exchange(
                    2,
                    XVI_CLASS_SENSOR,
                    XVI_CMD_DPI_ACTIVE_GET,
                    &[prof],
                    HITSCAN_XVI_DEVICE_ID,
                )?;
                let stage_idx = act[7].saturating_sub(1) as usize;
                let stg = self.xvi_exchange(
                    10,
                    XVI_CLASS_SENSOR,
                    XVI_CMD_DPI_STAGES_GET,
                    &[prof, 6],
                    HITSCAN_XVI_DEVICE_ID,
                )?;
                let count = stg[7].clamp(1, 4) as usize;
                let mut data = Vec::with_capacity(2 + count * 4);
                data.push(prof);
                data.push(count as u8);
                for i in 0..count {
                    let base = 8 + i * 4;
                    let (x, y) = if i == stage_idx {
                        (dpi_x, dpi_y)
                    } else {
                        (
                            u16::from_be_bytes([stg[base], stg[base + 1]]),
                            u16::from_be_bytes([stg[base + 2], stg[base + 3]]),
                        )
                    };
                    data.extend_from_slice(&x.to_be_bytes());
                    data.extend_from_slice(&y.to_be_bytes());
                }
                self.xvi_exchange(
                    26,
                    XVI_CLASS_SENSOR,
                    XVI_CMD_DPI_STAGES_SET,
                    &data,
                    HITSCAN_XVI_DEVICE_ID,
                )?;
                Ok(())
            }
        }
    }

    /// Reads polling rate in Hz.
    pub fn get_polling_rate(&self) -> Option<u16> {
        match self.info.family {
            HitscanProtocolFamily::Gen1Report8 => {
                let raw = self.g1_read_flash(G1_ADDR_POLLING, 2).ok()?;
                hitscan_gen1_decode_polling_rate(raw[0])
            }
            HitscanProtocolFamily::Gen2Xvi => {
                let prof = self.xvi_active_profile();
                let rsp = self
                    .xvi_exchange(
                        2,
                        XVI_CLASS_SENSOR,
                        XVI_CMD_POLLING_GET,
                        &[prof],
                        HITSCAN_XVI_DEVICE_ID,
                    )
                    .ok()?;
                hitscan_xvi_decode_polling_rate(rsp[7])
            }
        }
    }

    /// Sets polling rate in Hz.
    pub fn set_polling_rate(&self, hz: u16) -> Result<(), String> {
        match self.info.family {
            HitscanProtocolFamily::Gen1Report8 => {
                let code = hitscan_gen1_encode_polling_rate(hz)
                    .ok_or_else(|| format!("Unsupported HITSCAN Gen1 polling rate: {hz} Hz"))?;
                self.g1_write_scalar(G1_ADDR_POLLING, code)
            }
            HitscanProtocolFamily::Gen2Xvi => {
                let code = hitscan_xvi_encode_polling_rate(hz)
                    .ok_or_else(|| format!("Unsupported HITSCAN XVI polling rate: {hz} Hz"))?;
                let prof = self.xvi_active_profile();
                self.xvi_exchange(
                    2,
                    XVI_CLASS_SENSOR,
                    XVI_CMD_POLLING_SET,
                    &[prof, code],
                    HITSCAN_XVI_DEVICE_ID,
                )?;
                Ok(())
            }
        }
    }

    /// Sets lift-off distance in millimetres (`1.0`/`2.0` on Gen 1; `0.7`/`1.0`/`2.0` on Gen 2).
    pub fn set_lod(&self, lod_mm: f32) -> Result<(), String> {
        match self.info.family {
            HitscanProtocolFamily::Gen1Report8 => {
                let code = if lod_mm >= 1.5 { 2 } else { 1 };
                self.g1_write_scalar(G1_ADDR_LOD, code)
            }
            HitscanProtocolFamily::Gen2Xvi => {
                let enc = hitscan_xvi_encode_lod(lod_mm)
                    .ok_or_else(|| format!("Unsupported HITSCAN XVI LOD: {lod_mm} mm"))?;
                let prof = self.xvi_active_profile();
                self.xvi_exchange(
                    2,
                    XVI_CLASS_SENSOR,
                    XVI_CMD_LOD_SET,
                    &[prof, enc],
                    HITSCAN_XVI_DEVICE_ID,
                )?;
                Ok(())
            }
        }
    }

    /// Sets click debounce time in milliseconds (`0..=8` ms on Gen 1; `0..=50` ms on Gen 2).
    pub fn set_debounce(&self, ms: u8) -> Result<(), String> {
        match self.info.family {
            HitscanProtocolFamily::Gen1Report8 => self.g1_write_scalar(G1_ADDR_DEBOUNCE, ms.min(8)),
            HitscanProtocolFamily::Gen2Xvi => {
                let prof = self.xvi_active_profile();
                let clamped = ms.min(50);
                // Read existing 4 click timings if available, update afterPress/afterRelease, keep trailing 3
                let (bp, br) = self
                    .xvi_exchange(
                        6,
                        XVI_CLASS_CONFIG,
                        XVI_CMD_TIMINGS_GET,
                        &[prof, 0, 0, 0, 0, 0],
                        HITSCAN_XVI_DEVICE_ID,
                    )
                    .map(|r| (r[7], r[8]))
                    .unwrap_or((0, 0));
                self.xvi_exchange(
                    6,
                    XVI_CLASS_CONFIG,
                    XVI_CMD_TIMINGS_SET,
                    &[prof, bp, br, clamped, clamped, 3],
                    HITSCAN_XVI_DEVICE_ID,
                )?;
                Ok(())
            }
        }
    }

    /// Sets auto-sleep timeout in seconds (`0` = never on Gen 2 XVI).
    pub fn set_sleep_secs(&self, secs: u16) -> Result<(), String> {
        match self.info.family {
            HitscanProtocolFamily::Gen1Report8 => {
                let units = (secs / 10).clamp(1, 180) as u8;
                self.g1_write_scalar(G1_ADDR_SLEEP, units)
            }
            HitscanProtocolFamily::Gen2Xvi => {
                let prof = self.xvi_active_profile();
                let val = if secs == 0 { 0xFFFF } else { secs };
                let be = val.to_be_bytes();
                self.xvi_exchange(
                    3,
                    XVI_CLASS_CONFIG,
                    XVI_CMD_SLEEP_SET,
                    &[prof, be[0], be[1]],
                    HITSCAN_XVI_DEVICE_ID,
                )?;
                Ok(())
            }
        }
    }

    pub fn probe_battery_for_kind(
        device_kind: &str,
    ) -> Option<(bool, u8, ConnectionMode, Option<u16>)> {
        let client = Self::open_for_device_kind(device_kind, None).ok()?;
        let (is_charging, pct) = client.get_battery()?;
        Some((is_charging, pct, client.info.connection_mode, None))
    }

    /// Probes the shared HITSCAN 8K dongle (`0x3770:0x0300`) to distinguish Gen1 Report-8
    /// (`hitscan-hyperlight`) from Gen2 XVI (`hitscan-hyperlight-x` / `hitscan-hyperlight-n`).
    /// For Gen2 XVI, relies on `product_string()` to distinguish X vs N and returns `None` if generic.
    pub fn detect_connected_hitscan_dongle(api: &HidApi) -> Option<&'static str> {
        let devs: Vec<_> = api
            .device_list()
            .filter(|d| is_hitscan_shared_dongle(d.vendor_id(), d.product_id()))
            .collect();
        if devs.is_empty() {
            return None;
        }
        // Try Gen1 Report-8 first on its dedicated usage page
        for dev_info in devs.iter().filter(|d| {
            d.usage_page() == HITSCAN_GEN1_USAGE_PAGE && d.usage() == HITSCAN_GEN1_USAGE
        }) {
            if let Ok(device) = dev_info.open_device(api) {
                let client = Self {
                    device,
                    info: HitscanDeviceInfo {
                        vid: HITSCAN_VID,
                        pid: HITSCAN_SHARED_8K_PID,
                        connection_mode: ConnectionMode::Wireless24G,
                        device_kind: "hitscan-hyperlight".to_string(),
                        product_name: dev_info.product_string().unwrap_or("").to_string(),
                        family: HitscanProtocolFamily::Gen1Report8,
                    },
                };
                if client.probe_alive() {
                    return Some("hitscan-hyperlight");
                }
            }
        }
        // Otherwise check Gen2 XVI on vendor usage page
        for dev_info in devs.iter().filter(|d| d.usage_page() >= 0xFF00) {
            if let Ok(device) = dev_info.open_device(api) {
                let client = Self {
                    device,
                    info: HitscanDeviceInfo {
                        vid: HITSCAN_VID,
                        pid: HITSCAN_SHARED_8K_PID,
                        connection_mode: ConnectionMode::Wireless24G,
                        device_kind: String::new(),
                        product_name: dev_info.product_string().unwrap_or("").to_string(),
                        family: HitscanProtocolFamily::Gen2Xvi,
                    },
                };
                if let Ok(rsp) = client.xvi_exchange(
                    0x06,
                    XVI_CLASS_CONFIG,
                    XVI_CMD_DEVICE_PID_GET,
                    &[0x02],
                    0x01,
                ) {
                    if let Some(kind) = parse_xvi_device_pid(&rsp).and_then(resolve_hitscan_gen2_pid) {
                        return Some(kind);
                    }
                }
                if client.probe_alive() {
                    return crate::mouse_specs::find_spec_for_usb_device(
                        HITSCAN_VID,
                        HITSCAN_SHARED_8K_PID,
                        dev_info.product_string(),
                    )
                    .map(|(k, _)| k);
                }
            }
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gen1_checksum_and_captured_battery_reply() {
        // Real hardware reply from fayewave/hyperlight-tray: 25%, not charging, 3729 mV
        let reply: [u8; 17] = [
            0x08, 0x04, 0x00, 0x00, 0x00, 0x02, 0x19, 0x00, 0x0E, 0x91, 0, 0, 0, 0, 0, 0, 0x8F,
        ];
        assert!(hitscan_gen1_validate_reply(&reply));
        assert_eq!(hitscan_gen1_parse_battery(&reply), Some((false, 25, 3729)));

        // Captured polling write (1000 -> 500 Hz): 08 07 00 00 00 02 02 53 ... ef
        let req = build_gen1_packet(G1_CMD_WRITE, G1_ADDR_POLLING, &[0x02, 0x53]);
        assert_eq!(req[16], 0xEF);
    }

    #[test]
    fn gen1_two_range_3395_dpi_codec() {
        for dpi in [50u16, 400, 800, 1600, 4050, 4100, 8000, 16000, 26000] {
            let (rec, eff) = hitscan_gen1_encode_3395_dpi(dpi).expect("encode 3395");
            assert_eq!(eff, dpi);
            assert_eq!(hitscan_gen1_decode_3395_dpi(&rec), Some(dpi));
        }
        // Above 4050, 4150 quantizes to 4100 matching Hitscan Utility 1.0.2
        let (rec, eff) = hitscan_gen1_encode_3395_dpi(4150).expect("quantize 4150");
        assert_eq!(eff, 4100);
        assert_eq!(hitscan_gen1_decode_3395_dpi(&rec), Some(4100));
    }

    #[test]
    fn gen2_xvi_framing_and_codecs() {
        let frame = build_xvi_frame(2, XVI_CLASS_SENSOR, XVI_CMD_POLLING_SET, &[1, 128], 2);
        assert_eq!(&frame[..8], &[0, 0, 2, 2, 1, 0, 1, 128]);

        // Polling rate roundtrip including alternate 16 -> 1000 Hz read code
        for hz in [125u16, 250, 500, 1000, 2000, 4000, 8000] {
            let code = hitscan_xvi_encode_polling_rate(hz).expect("xvi rate");
            assert_eq!(hitscan_xvi_decode_polling_rate(code), Some(hz));
        }
        assert_eq!(hitscan_xvi_decode_polling_rate(16), Some(1000));

        // LOD roundtrip
        assert_eq!(hitscan_xvi_encode_lod(0.7), Some(0x87));
        assert_eq!(hitscan_xvi_decode_lod(0x87), Some(0.7));
        assert_eq!(hitscan_xvi_encode_lod(1.0), Some(1));
        assert_eq!(hitscan_xvi_encode_lod(2.0), Some(2));

        // Normalize reply with leading report ID 0x00 stripped
        let mut raw = [0u8; 65];
        raw[0] = 0x00;
        raw[1] = HITSCAN_XVI_STATUS_OK;
        raw[5] = XVI_CLASS_CONFIG;
        raw[6] = XVI_CMD_BATTERY;
        let norm = hitscan_xvi_normalize_reply(&raw).expect("normalize");
        assert_eq!(norm[0], HITSCAN_XVI_STATUS_OK);
        assert_eq!(norm[4], XVI_CLASS_CONFIG);
        assert_eq!(norm[5], XVI_CMD_BATTERY);
    }

    #[test]
    fn family_classification_all_3_models() {
        assert_eq!(
            classify_hitscan_family("hitscan-hyperlight"),
            Some(HitscanProtocolFamily::Gen1Report8)
        );
        assert_eq!(
            classify_hitscan_family("hitscan-hyperlight-x"),
            Some(HitscanProtocolFamily::Gen2Xvi)
        );
        assert_eq!(
            classify_hitscan_family("hitscan-hyperlight-n"),
            Some(HitscanProtocolFamily::Gen2Xvi)
        );
        assert_eq!(classify_hitscan_family("pulsar-x2"), None);
        assert!(is_hitscan_shared_dongle(HITSCAN_VID, HITSCAN_SHARED_8K_PID));
        assert!(!is_hitscan_shared_dongle(HITSCAN_VID, 0x0100));
    }

    #[test]
    fn gen2_xvi_get_device_pid_0x8b_resolves_x_and_n() {
        let frame = build_xvi_frame(0x06, XVI_CLASS_CONFIG, XVI_CMD_DEVICE_PID_GET, &[0x02], 0x01);
        assert_eq!(frame[2], 0x01);
        assert_eq!(frame[3], 0x06);
        assert_eq!(frame[4], XVI_CLASS_CONFIG);
        assert_eq!(frame[5], XVI_CMD_DEVICE_PID_GET);
        assert_eq!(frame[6], 0x02);

        let mut rsp = [0u8; HITSCAN_XVI_REPORT_LEN];
        rsp[0] = HITSCAN_XVI_STATUS_OK;
        rsp[4] = XVI_CLASS_CONFIG;
        rsp[5] = XVI_CMD_DEVICE_PID_GET;
        rsp[10] = 0x01;
        rsp[11] = 0x36;
        let pid_x = parse_xvi_device_pid(&rsp).unwrap();
        assert_eq!(pid_x, 0x0136);
        assert_eq!(resolve_hitscan_gen2_pid(pid_x), Some("hitscan-hyperlight-x"));

        rsp[10] = 0x01;
        rsp[11] = 0x94;
        let pid_n = parse_xvi_device_pid(&rsp).unwrap();
        assert_eq!(pid_n, 0x0194);
        assert_eq!(resolve_hitscan_gen2_pid(pid_n), Some("hitscan-hyperlight-n"));

        assert_eq!(resolve_hitscan_gen2_pid(0x9999), None);
        rsp[10] = 0;
        rsp[11] = 0;
        assert_eq!(parse_xvi_device_pid(&rsp), None);
    }
}
