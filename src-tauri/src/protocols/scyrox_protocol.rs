//! Scyrox Gen 2 (S-Center 2.0, `VID 0x395A`) 64-byte USB HID protocol driver.
//!
//! Primary-source wire specification verified directly against Scyrox's official
//! `S-Center 2.0` WebHID portal (`https://gaming.scyrox.net/protocol.js?v=1.0.61`,
//! `products.js?v=1.0.61`, `app.js?v=1.0.61`):
//! - Vendor ID: `0x395A` (14682 — Shenzhen Scyrox Electronic Co., Ltd.)
//! - Usage Page: `0xFF00` (65280), Report ID: `0x08`, 64-byte unencrypted HID frames.
//! - PID convention: odd PID = wired USB-C mouse, even PID = 2.4GHz receiver / dock:
//!   - `scyrox-v12l`: Wired `0x0003` / 8K Receiver `0x0004`; Ultra Wired `0x0007` / Charging Dock `0x0008`
//!   - `scyrox-v12m`: Wired `0x0005` / 8K Receiver `0x0006`; Ultra Wired `0x0009` / Charging Dock `0x000A`
//!   - `scyrox-v6s`:  Wired `0x000B` / Turbo 8K Receiver `0x000C`
//!   - `scyrox-v8s`:  Wired `0x000D` / Turbo 8K Receiver `0x000E`
//! - Frame layout (64 bytes):
//!   `[0]=0x08, [1]=cmd, [2]=sub, [3]=len, [4..62]=payload, [62]=status (RX 0=OK), [63]=sum(buf[0..63]) & 0xFF`

use crate::hid_protocol::ConnectionMode;
use hidapi::{HidApi, HidDevice};
use std::time::{Duration, Instant};

pub const SCYROX_GEN2_VID: u16 = 0x395A;
pub const SCYROX_USAGE_PAGE: u16 = 0xFF00;
pub const SCYROX_REPORT_ID: u8 = 0x08;
pub const SCYROX_FRAME_LEN: usize = 64;

// Commands (verified from gaming.scyrox.net/protocol.js & app.js)
pub const CMD_SYNC_CONFIG: u8 = 0x01; // 1: Stream full profile config
pub const CMD_SET_DPI: u8 = 0x0A; // 10: Set DPI stages + active level
pub const CMD_GET_DPI: u8 = 0x0B; // 11: Read DPI stages
pub const CMD_SET_POLLING: u8 = 0x0C; // 12: Set polling rate index (0..6)
pub const CMD_NOTIFY_BATTERY: u8 = 0x0E; // 14: Unsolicited battery update
pub const CMD_FACTORY_RESET: u8 = 0x10; // 16: Factory reset
pub const CMD_SET_LOD: u8 = 0x11; // 17: Set LOD index (0..10 => 0.7..1.7 mm)
pub const CMD_SET_PERFORMANCE: u8 = 0x12; // 18: Set performance mode (0=Normal, 1=Competitive)
pub const CMD_SET_DEBOUNCE: u8 = 0x13; // 19: Set debounce [ms, 0] (0..30 ms)
pub const CMD_SET_SLEEP: u8 = 0x15; // 21: Set sleep time (u32 LE ms)
pub const CMD_SET_MOTION_SYNC: u8 = 0x16; // 22: Set Motion Sync (0/1)
pub const CMD_SET_ANGLE_TUNE: u8 = 0x17; // 23: Set Sensor Angle (-30..30 as i8)
pub const CMD_SWITCH_PROFILE: u8 = 0x1E; // 30: Switch active onboard profile (0..3)
pub const CMD_NOTIFY_CHARGING: u8 = 0x20; // 32: Unsolicited charging update
pub const CMD_SET_XY_DPI: u8 = 0x23; // 35: Set X/Y DPI values
pub const CMD_SET_XY_FLAGS: u8 = 0x25; // 37: Set X/Y independent enable flags
pub const CMD_SET_20K_FPS: u8 = 0x27; // 39: Set 20K FPS mode (0/1)
pub const CMD_SET_ANGLE_SNAP: u8 = 0x28; // 40: Set Angle Snapping (0/1)
pub const CMD_NOTIFY_WIRELESS: u8 = 0x2A; // 42: Unsolicited wireless connect/disconnect
pub const CMD_DEVICE_CARD: u8 = 0x2E; // 46: Battery, charging, online, FW, paired VID/PID, serial
pub const CMD_SET_RIPPLE: u8 = 0x3C; // 60: Set Ripple Control (0/1)

pub const POLLING_RATES_HZ: [u16; 7] = [125, 250, 500, 1000, 2000, 4000, 8000];

#[derive(Debug, Clone)]
pub struct ScyroxDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ScyroxDeviceCard {
    pub battery_percent: u8,
    pub is_charging: bool,
    pub wireless_connected: bool,
    pub fw_major: u16,
    pub fw_minor: u16,
    pub body_color_code: u8,
    pub paired_vid: u16,
    pub paired_mouse_pid: u16,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ScyroxProfileSnapshot {
    pub active_profile: u8,
    pub active_dpi_index: u8,
    pub dpi_stage_count: u8,
    pub dpi_stages: [u16; 5],
    pub polling_hz: u16,
    pub lod_index: u8,
    pub performance_mode: u8,
    pub debounce_ms: u8,
    pub sleep_ms: u32,
    pub motion_sync: bool,
    pub angle_tune: i8,
    pub ripple_control: bool,
    pub angle_snap: bool,
    pub fps_20k: bool,
}

pub struct ScyroxHidClient {
    device: HidDevice,
    pub info: ScyroxDeviceInfo,
}

pub fn is_scyrox_gen2_device_kind(kind: &str) -> bool {
    crate::mouse_specs::get_spec_for_device(kind).protocol == "scyrox_gen2"
}

/// Resolves a Scyrox Gen 2 (`VID 0x395A`) mouse or receiver PID to its canonical `device_kind`.
pub fn resolve_scyrox_gen2_kind(pid: u16) -> Option<&'static str> {
    match pid {
        0x0003 | 0x0004 | 0x0007 | 0x0008 => Some("scyrox-v12l"),
        0x0005 | 0x0006 | 0x0009 | 0x000A => Some("scyrox-v12m"),
        0x000B | 0x000C => Some("scyrox-v6s"),
        0x000D | 0x000E => Some("scyrox-v8s"),
        _ => None,
    }
}

/// Enumerates connected Scyrox Gen 2 (`VID 0x395A`) mice and receivers via [`resolve_scyrox_gen2_kind`].
pub fn detect_connected_scyrox_gen2_devices(api: &HidApi) -> Vec<(u16, u16, &'static str, bool)> {
    let mut out = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for dev_info in api.device_list() {
        let vid = dev_info.vendor_id();
        let pid = dev_info.product_id();
        if vid != SCYROX_GEN2_VID {
            continue;
        }
        if let Some(kind) = resolve_scyrox_gen2_kind(pid) {
            if seen.insert(pid) {
                let is_wired = pid % 2 == 1;
                out.push((vid, pid, kind, is_wired));
            }
        }
    }
    out
}

/// Computes the 8-bit additive checksum over bytes `[0..63]` (`sum & 0xFF`).
pub fn scyrox_checksum(buf: &[u8; SCYROX_FRAME_LEN]) -> u8 {
    buf[..63].iter().fold(0u8, |acc, &b| acc.wrapping_add(b))
}

/// Validates a 64-byte Scyrox Gen 2 report frame (Report ID `0x08` + additive checksum).
pub fn validate_frame(buf: &[u8; SCYROX_FRAME_LEN]) -> bool {
    buf[0] == SCYROX_REPORT_ID && buf[63] == scyrox_checksum(buf)
}

/// Builds a 64-byte Scyrox Gen 2 HID command frame (`v(cmd, len, payload, sub)`).
pub fn build_packet(cmd: u8, len: u8, payload: &[u8], sub: u8) -> [u8; SCYROX_FRAME_LEN] {
    let mut buf = [0u8; SCYROX_FRAME_LEN];
    buf[0] = SCYROX_REPORT_ID;
    buf[1] = cmd;
    buf[2] = sub;
    buf[3] = len;
    let copy_len = payload.len().min(58);
    buf[4..4 + copy_len].copy_from_slice(&payload[..copy_len]);
    buf[63] = scyrox_checksum(&buf);
    buf
}

pub fn encode_polling_rate(hz: u16) -> u8 {
    match hz {
        0..=187 => 0,
        188..=375 => 1,
        376..=750 => 2,
        751..=1500 => 3,
        1501..=3000 => 4,
        3001..=6000 => 5,
        _ => 6,
    }
}

pub fn decode_polling_rate(idx: u8) -> u16 {
    POLLING_RATES_HZ.get(idx as usize).copied().unwrap_or(1000)
}

/// Encodes LOD in mm (`0.7..=1.7`) to Scyrox Gen 2 index (`0..=10`).
pub fn encode_lod_mm(lod_mm: f32) -> u8 {
    let tenths = (lod_mm * 10.0).round() as i32;
    (tenths - 7).clamp(0, 10) as u8
}

/// Decodes Scyrox Gen 2 LOD index (`0..=10`) to display string (`"0.7mm"`..`"1.7mm"`).
pub fn decode_lod_index(idx: u8) -> String {
    let clamped = idx.min(10);
    let tenths = 7 + clamped;
    format!("{}.{}mm", tenths / 10, tenths % 10)
}

/// Parses a `CMD_DEVICE_CARD` (`0x2E`) 64-byte response.
pub fn parse_device_card(buf: &[u8; SCYROX_FRAME_LEN], pid: u16) -> Option<ScyroxDeviceCard> {
    if !validate_frame(buf) || buf[1] != CMD_DEVICE_CARD || buf[62] != 0 {
        return None;
    }
    let is_wired = pid % 2 == 1;
    let paired_vid = u16::from_le_bytes([buf[12], buf[13]]);
    let paired_mouse_pid = u16::from_le_bytes([buf[14], buf[15]]);
    Some(ScyroxDeviceCard {
        battery_percent: buf[4].min(100),
        is_charging: buf[5] == 1,
        wireless_connected: if is_wired { true } else { buf[6] == 1 },
        fw_major: u16::from_le_bytes([buf[7], buf[8]]),
        fw_minor: u16::from_le_bytes([buf[9], buf[10]]),
        body_color_code: buf[11],
        paired_vid,
        paired_mouse_pid,
    })
}

/// Parses the first packet of `CMD_SYNC_CONFIG` (`cmd == 0x01 && len > 0`).
pub fn parse_sync_first_packet(buf: &[u8; SCYROX_FRAME_LEN]) -> Option<ScyroxProfileSnapshot> {
    if !validate_frame(buf) || buf[1] != CMD_SYNC_CONFIG || buf[3] == 0 || buf[62] != 0 {
        return None;
    }
    let mut dpi_stages = [400, 800, 1600, 3200, 6400];
    for (i, slot) in dpi_stages.iter_mut().enumerate() {
        let v = u16::from_le_bytes([buf[8 + i * 2], buf[9 + i * 2]]);
        if (100..=50_000).contains(&v) {
            *slot = v;
        }
    }
    let mut angle = buf[32] as i8;
    if angle > 30 && angle <= 61 {
        angle -= 31;
    }
    let ripple = buf[3] >= 35 && buf[39] == 1;
    Some(ScyroxProfileSnapshot {
        active_profile: buf[4].min(3),
        active_dpi_index: buf[6].min(4),
        dpi_stage_count: buf[7].clamp(1, 5),
        dpi_stages,
        polling_hz: decode_polling_rate(buf[18]),
        lod_index: buf[23].min(10),
        performance_mode: buf[24].min(2),
        debounce_ms: buf[25].min(30),
        sleep_ms: u32::from_le_bytes([buf[27], buf[28], buf[29], buf[30]]),
        motion_sync: buf[31] != 0,
        angle_tune: angle.clamp(-30, 30),
        ripple_control: ripple,
        angle_snap: false,
        fps_20k: false,
    })
}

/// Builds a `CMD_SET_DPI` (`0x0A`) packet for 5 DPI stages (`100..=50000`).
pub fn build_set_dpi_packet(
    active_index: u8,
    stage_count: u8,
    stages: &[u16; 5],
) -> [u8; SCYROX_FRAME_LEN] {
    let count = stage_count.clamp(1, 5);
    let level = active_index.min(count - 1);
    let mut payload = Vec::with_capacity(12);
    payload.push(level);
    payload.push(count);
    for &dpi in stages {
        let clamped = dpi.clamp(100, 50_000);
        payload.extend_from_slice(&clamped.to_le_bytes());
    }
    build_packet(CMD_SET_DPI, 12, &payload, 0)
}

impl ScyroxHidClient {
    pub fn connect_for_kind(
        device_kind: &str,
        preferred_mode: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        let spec = crate::mouse_specs::get_spec_for_device(device_kind);
        if spec.protocol != "scyrox_gen2" {
            return Err(format!("{device_kind} is not a scyrox_gen2 device"));
        }
        let vid = spec.vendor_id_u16().unwrap_or(SCYROX_GEN2_VID);
        let wired_pids = spec.wired_pids_u16();
        let wireless_pids = spec.wireless_pids_u16();

        let mut candidates: Vec<(u16, ConnectionMode)> = Vec::new();
        match preferred_mode {
            Some(ConnectionMode::Wired) => {
                for p in &wired_pids {
                    candidates.push((*p, ConnectionMode::Wired));
                }
            }
            Some(ConnectionMode::Wireless24G) => {
                for p in &wireless_pids {
                    candidates.push((*p, ConnectionMode::Wireless24G));
                }
            }
            Some(ConnectionMode::Bluetooth) => return Err("Scyrox has no Bluetooth".to_string()),
            None => {
                for p in &wired_pids {
                    candidates.push((*p, ConnectionMode::Wired));
                }
                for p in &wireless_pids {
                    candidates.push((*p, ConnectionMode::Wireless24G));
                }
            }
        }

        let api = HidApi::new().map_err(|e| format!("HID init failed: {e}"))?;
        for (target_pid, mode) in candidates {
            for info in api.device_list() {
                if info.vendor_id() != vid || info.product_id() != target_pid {
                    continue;
                }
                if info.usage_page() != SCYROX_USAGE_PAGE {
                    continue;
                }
                if let Ok(device) = info.open_device(&api) {
                    let product_name = info
                        .product_string()
                        .unwrap_or(&spec.display_name)
                        .to_string();
                    return Ok(Self {
                        device,
                        info: ScyroxDeviceInfo {
                            vid,
                            pid: target_pid,
                            connection_mode: mode,
                            device_kind: device_kind.to_string(),
                            product_name,
                        },
                    });
                }
            }
        }
        Err(format!("Scyrox Gen 2 device not found for {device_kind}"))
    }

    pub fn exchange(
        &self,
        packet: &[u8; SCYROX_FRAME_LEN],
        timeout_ms: i32,
    ) -> Result<[u8; SCYROX_FRAME_LEN], String> {
        self.device
            .write(packet)
            .map_err(|e| format!("Scyrox HID write failed: {e}"))?;
        let deadline = Instant::now() + Duration::from_millis(timeout_ms.max(200) as u64);
        let mut raw = [0u8; SCYROX_FRAME_LEN];
        while Instant::now() < deadline {
            let rem = deadline
                .saturating_duration_since(Instant::now())
                .as_millis()
                .min(250) as i32;
            match self.device.read_timeout(&mut raw, rem.max(20)) {
                Ok(n) if n == SCYROX_FRAME_LEN => {
                    if validate_frame(&raw) && raw[1] == packet[1] {
                        if raw[62] == 0 {
                            return Ok(raw);
                        }
                        return Err(format!("Scyrox rejected cmd 0x{:02X} (status {})", packet[1], raw[62]));
                    }
                }
                Ok(_) => continue,
                Err(e) => return Err(format!("Scyrox HID read failed: {e}")),
            }
        }
        Err(format!("Scyrox timeout waiting for cmd 0x{:02X}", packet[1]))
    }

    pub fn get_device_card(&self) -> Option<ScyroxDeviceCard> {
        let tx = build_packet(CMD_DEVICE_CARD, 0, &[], 0);
        let rx = self.exchange(&tx, 800).ok()?;
        parse_device_card(&rx, self.info.pid)
    }

    pub fn get_battery(&self) -> Option<(bool, u8)> {
        let card = self.get_device_card()?;
        if !card.wireless_connected {
            return None;
        }
        Some((card.is_charging, card.battery_percent))
    }

    pub fn sync_profile(&self) -> Option<ScyroxProfileSnapshot> {
        let tx = build_packet(CMD_SYNC_CONFIG, 0, &[], 0);
        self.device.write(&tx).ok()?;
        let deadline = Instant::now() + Duration::from_millis(2500);
        let mut raw = [0u8; SCYROX_FRAME_LEN];
        let mut snap: Option<ScyroxProfileSnapshot> = None;
        while Instant::now() < deadline {
            match self.device.read_timeout(&mut raw, 180) {
                Ok(n) if n == SCYROX_FRAME_LEN && validate_frame(&raw) && raw[62] == 0 => {
                    match raw[1] {
                        CMD_SYNC_CONFIG if raw[3] == 0 => break,
                        CMD_SYNC_CONFIG => {
                            snap = parse_sync_first_packet(&raw);
                        }
                        CMD_SET_20K_FPS => {
                            if let Some(ref mut s) = snap {
                                s.fps_20k = raw[4] != 0;
                            }
                        }
                        CMD_SET_ANGLE_SNAP => {
                            if let Some(ref mut s) = snap {
                                s.angle_snap = raw[4] != 0;
                            }
                        }
                        CMD_SET_RIPPLE => {
                            if let Some(ref mut s) = snap {
                                s.ripple_control = raw[4] != 0;
                            }
                        }
                        _ => {}
                    }
                }
                Ok(0) if snap.is_some() => break,
                Ok(_) => continue,
                Err(_) => break,
            }
        }
        snap
    }

    pub fn set_dpi_stages(&self, active_idx: u8, count: u8, stages: &[u16; 5]) -> Result<(), String> {
        let tx = build_set_dpi_packet(active_idx, count, stages);
        self.exchange(&tx, 1000).map(|_| ())
    }

    pub fn set_polling_rate(&self, hz: u16) -> Result<(), String> {
        let tx = build_packet(CMD_SET_POLLING, 1, &[encode_polling_rate(hz)], 0);
        self.exchange(&tx, 1000).map(|_| ())
    }

    pub fn set_lod(&self, lod_mm: f32) -> Result<(), String> {
        let tx = build_packet(CMD_SET_LOD, 1, &[encode_lod_mm(lod_mm)], 0);
        self.exchange(&tx, 1000).map(|_| ())
    }

    pub fn set_performance_mode(&self, competitive: bool) -> Result<(), String> {
        let tx = build_packet(CMD_SET_PERFORMANCE, 1, &[u8::from(competitive)], 0);
        self.exchange(&tx, 1000).map(|_| ())
    }

    pub fn set_debounce(&self, ms: u8) -> Result<(), String> {
        let tx = build_packet(CMD_SET_DEBOUNCE, 2, &[ms.min(30), 0], 0);
        self.exchange(&tx, 1000).map(|_| ())
    }

    pub fn set_sleep_secs(&self, secs: u32) -> Result<(), String> {
        let ms = secs.saturating_mul(1000).clamp(1_000, 86_400_000);
        let tx = build_packet(CMD_SET_SLEEP, 4, &ms.to_le_bytes(), 0);
        self.exchange(&tx, 1000).map(|_| ())
    }

    pub fn set_motion_sync(&self, enabled: bool) -> Result<(), String> {
        let tx = build_packet(CMD_SET_MOTION_SYNC, 1, &[u8::from(enabled)], 0);
        self.exchange(&tx, 1000).map(|_| ())
    }

    pub fn set_angle_tune(&self, angle: i8) -> Result<(), String> {
        let tx = build_packet(CMD_SET_ANGLE_TUNE, 1, &[angle.clamp(-30, 30) as u8], 0);
        self.exchange(&tx, 1000).map(|_| ())
    }

    pub fn set_20k_fps(&self, enabled: bool) -> Result<(), String> {
        let tx = build_packet(CMD_SET_20K_FPS, 0, &[u8::from(enabled)], 0);
        self.exchange(&tx, 1000).map(|_| ())
    }

    pub fn set_angle_snap(&self, enabled: bool) -> Result<(), String> {
        let tx = build_packet(CMD_SET_ANGLE_SNAP, 0, &[u8::from(enabled)], 0);
        self.exchange(&tx, 1000).map(|_| ())
    }

    pub fn set_ripple_control(&self, enabled: bool) -> Result<(), String> {
        let tx = build_packet(CMD_SET_RIPPLE, 1, &[u8::from(enabled)], 0);
        self.exchange(&tx, 1000).map(|_| ())
    }

    pub fn probe_battery_for_kind(
        device_kind: &str,
        preferred_mode: Option<ConnectionMode>,
    ) -> Option<(bool, u8, ConnectionMode, Option<u16>)> {
        let client = Self::connect_for_kind(device_kind, preferred_mode).ok()?;
        let mode = client.info.connection_mode;
        let (chg, pct) = client.get_battery()?;
        Some((chg, pct, mode, None))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checksum_and_packet_validation() {
        let pkt = build_packet(CMD_DEVICE_CARD, 0, &[], 0);
        assert_eq!(pkt[0], SCYROX_REPORT_ID);
        assert_eq!(pkt[1], 46);
        assert_eq!(pkt[63], (8u8).wrapping_add(46));
        assert!(validate_frame(&pkt));

        let mut bad = pkt;
        bad[63] ^= 0x01;
        assert!(!validate_frame(&bad));
    }

    #[test]
    fn polling_and_lod_roundtrip() {
        for (idx, &hz) in POLLING_RATES_HZ.iter().enumerate() {
            assert_eq!(encode_polling_rate(hz), idx as u8);
            assert_eq!(decode_polling_rate(idx as u8), hz);
        }
        assert_eq!(encode_lod_mm(0.7), 0);
        assert_eq!(encode_lod_mm(1.0), 3);
        assert_eq!(encode_lod_mm(1.7), 10);
        assert_eq!(decode_lod_index(0), "0.7mm");
        assert_eq!(decode_lod_index(3), "1.0mm");
        assert_eq!(decode_lod_index(10), "1.7mm");
    }

    #[test]
    fn parse_device_card_extracts_battery_and_paired_pid() {
        let mut payload = [0u8; 58];
        payload[0] = 87; // battery %
        payload[1] = 1; // charging
        payload[2] = 1; // wireless connected
        payload[3..5].copy_from_slice(&1u16.to_le_bytes()); // fw major
        payload[5..7].copy_from_slice(&22u16.to_le_bytes()); // fw minor
        payload[7] = 5; // orange
        payload[8..10].copy_from_slice(&SCYROX_GEN2_VID.to_le_bytes());
        payload[10..12].copy_from_slice(&0x0005u16.to_le_bytes()); // V12M wired PID
        let rx = build_packet(CMD_DEVICE_CARD, 25, &payload, 0);
        let card = parse_device_card(&rx, 0x0006).expect("valid card");
        assert_eq!(card.battery_percent, 87);
        assert!(card.is_charging);
        assert!(card.wireless_connected);
        assert_eq!(card.paired_vid, 0x395A);
        assert_eq!(card.paired_mouse_pid, 0x0005);
        assert_eq!(resolve_scyrox_gen2_kind(card.paired_mouse_pid), Some("scyrox-v12m"));
    }

    #[test]
    fn all_gen2_pids_resolve_uniquely() {
        assert_eq!(resolve_scyrox_gen2_kind(0x0003), Some("scyrox-v12l"));
        assert_eq!(resolve_scyrox_gen2_kind(0x0004), Some("scyrox-v12l"));
        assert_eq!(resolve_scyrox_gen2_kind(0x0007), Some("scyrox-v12l"));
        assert_eq!(resolve_scyrox_gen2_kind(0x0008), Some("scyrox-v12l"));
        assert_eq!(resolve_scyrox_gen2_kind(0x0005), Some("scyrox-v12m"));
        assert_eq!(resolve_scyrox_gen2_kind(0x0006), Some("scyrox-v12m"));
        assert_eq!(resolve_scyrox_gen2_kind(0x0009), Some("scyrox-v12m"));
        assert_eq!(resolve_scyrox_gen2_kind(0x000A), Some("scyrox-v12m"));
        assert_eq!(resolve_scyrox_gen2_kind(0x000B), Some("scyrox-v6s"));
        assert_eq!(resolve_scyrox_gen2_kind(0x000C), Some("scyrox-v6s"));
        assert_eq!(resolve_scyrox_gen2_kind(0x000D), Some("scyrox-v8s"));
        assert_eq!(resolve_scyrox_gen2_kind(0x000E), Some("scyrox-v8s"));
        // Unreleased internal IDs must NOT match
        assert_eq!(resolve_scyrox_gen2_kind(0x000F), None);
        assert_eq!(resolve_scyrox_gen2_kind(0x0010), None);
    }

    #[test]
    fn parse_sync_first_packet_decodes_profile() {
        let mut payload = [0u8; 58];
        payload[0] = 2; // active_profile
        payload[2] = 1; // active_dpi_index
        payload[3] = 5; // dpi_stage_count
        for (i, &dpi) in [400u16, 800, 1600, 3200, 6400].iter().enumerate() {
            payload[4 + i * 2..6 + i * 2].copy_from_slice(&dpi.to_le_bytes());
        }
        payload[14] = 6; // 8000 Hz
        payload[19] = 3; // 1.0 mm
        payload[20] = 1; // Competitive
        payload[21] = 2; // 2 ms debounce
        payload[23..27].copy_from_slice(&60_000u32.to_le_bytes()); // 60s sleep
        payload[27] = 1; // motion sync ON
        payload[28] = (-5i8) as u8; // angle -5
        payload[35] = 1; // ripple ON
        let rx = build_packet(CMD_SYNC_CONFIG, 36, &payload, 0);
        let snap = parse_sync_first_packet(&rx).expect("valid sync");
        assert_eq!(snap.active_profile, 2);
        assert_eq!(snap.dpi_stages, [400, 800, 1600, 3200, 6400]);
        assert_eq!(snap.polling_hz, 8000);
        assert_eq!(snap.lod_index, 3);
        assert_eq!(snap.performance_mode, 1);
        assert_eq!(snap.debounce_ms, 2);
        assert_eq!(snap.sleep_ms, 60_000);
        assert!(snap.motion_sync);
        assert_eq!(snap.angle_tune, -5);
        assert!(snap.ripple_control);
    }
}
