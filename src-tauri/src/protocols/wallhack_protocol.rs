//! USB HID protocol driver for WALLHACK gaming mice (VID `0x3879`).
//!
//! Primary-source wire specifications verified from:
//! - Live `WALLHACK Terminal` WebHID app (`https://terminal.wallhack.com/assets/index-C-TJHIje.js`)
//! - `OpenMouse-Project/mouse-protocol` (`src/wallhack/index.ts`, `src/drivers/wallhack/mouse-hid.ts`)
//!
//! Supported hardware:
//! - **WALLHACK M-001** (`wallhack-m-001`): VID `0x3879` (14457), 8K Desktop Receiver Dock PID
//!   `0x1110` (4368). Wireless-only mouse with no USB port on the mouse body and 2× 250 mAh
//!   hot-swappable batteries (1 in mouse, 1 charging in receiver dock).
//! - Command HID interface: Usage Page `0xFF1C` (65308), Usage `0x92` (146).
//! - Framing: Report ID `0x04`, 63-byte body (64-byte `hidapi` buffer with leading `0x04`),
//!   unencrypted, zero-padded.
//! - Explicitly excludes sibling keyboard **WALLHACK K-001** (`0x3879:0x0806` / `0x1CAA:0x0806`,
//!   Usage Page `0xFFA0`).

use crate::hid_protocol::ConnectionMode;
use hidapi::{HidApi, HidDevice};
use std::time::{Duration, Instant};

pub const WALLHACK_VID: u16 = 0x3879;
pub const WALLHACK_M001_PID: u16 = 0x1110;
pub const WALLHACK_K001_PID: u16 = 0x0806;

pub const WALLHACK_MOUSE_USAGE_PAGE: u16 = 0xFF1C;
pub const WALLHACK_MOUSE_USAGE: u16 = 0x0092;

pub const WALLHACK_REPORT_ID: u8 = 0x04;
pub const WALLHACK_BODY_LEN: usize = 63;
pub const WALLHACK_HIDAPI_REPORT_LEN: usize = 64;

// Command codes (`Lt` in live WALLHACK Terminal)
pub const CMD_CHECK_CONN: u8 = 0xA0;
pub const CMD_GET_BASIC_INFO: u8 = 0xA3;
pub const CMD_READ_FUNCTION_AREA: u8 = 0xA4;
pub const CMD_WRITE_FUNCTION_AREA: u8 = 0xA5;
pub const CMD_GET_KEYS: u8 = 0xA7;
pub const CMD_SET_KEYS: u8 = 0xA8;
pub const CMD_FACTORY_RESET: u8 = 0xAB;
pub const CMD_READ_MOUSE_CHIP_ID: u8 = 0xB8;
pub const CMD_READ_DONGLE_CHIP_ID: u8 = 0xB9;
pub const CMD_BATTERY: u8 = 0xBA;
pub const CMD_READ_VERSION: u8 = 0xBC;

// Function area config offsets (`en` in live WALLHACK Terminal)
pub const ADDR_PROFILE_INDEX: u16 = 0;
pub const ADDR_REPORT_ESB: u16 = 10;
pub const ADDR_DPI_RANK: u16 = 12;
pub const ADDR_DPI_8_BLOCK: u16 = 77;
pub const ADDR_REPORT_USER: u16 = 104;
pub const ADDR_SLEEP_TIME: u16 = 105;
pub const ADDR_DEEP_SLEEP_TIME: u16 = 107;
pub const ADDR_KEY_DEBOUNCE_TIME: u16 = 109;
pub const ADDR_SILENT_HEIGHT: u16 = 110;
pub const ADDR_ANGLE_SNAP_ENABLE: u16 = 111;
pub const ADDR_RIPPLE_CONTROL_ENABLE: u16 = 112;
pub const ADDR_MOTION_SYNC_ENABLE: u16 = 113;
pub const ADDR_TURN_OFF_AUTO_SLEEP: u16 = 114;
pub const ADDR_ANGLE_TUNE_VALUE: u16 = 115;
pub const ADDR_GAME_MODE: u16 = 116;
pub const ADDR_DYNAMIC_DPI_ENABLE: u16 = 117;
pub const ADDR_DYNAMIC_DPI_MODE: u16 = 118;
pub const ADDR_DYNAMIC_DPI_COORD_REPORT: u16 = 119;

pub const WALLHACK_DPI_MIN: u16 = 100;
pub const WALLHACK_DPI_MAX: u16 = 30000;
pub const WALLHACK_SENSOR_ANGLE_CENTER: i16 = 30;

/// Polling-rate rank (0..=17) to Hz (`Ap` in live WALLHACK Terminal).
pub const WALLHACK_POLLING_BY_RANK: [u16; 18] = [
    125, 250, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500, 5000, 5500, 6000, 6500, 7000,
    7500, 8000,
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WallhackBatteryStatus {
    /// Active battery inside the M-001 mouse (0..=100%).
    pub mouse_percent: u8,
    /// Spare hot-swap battery charging inside the 8K desktop receiver dock (0..=100%).
    pub receiver_percent: u8,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WallhackVersions {
    pub mouse: String,
    pub dongle: String,
    pub nxp: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WallhackDeviceSettings {
    pub dpi: Option<u16>,
    pub polling_hz: Option<u16>,
    pub lod: Option<&'static str>,
    pub motion_sync: Option<bool>,
    pub angle_snap: Option<bool>,
    pub ripple_control: Option<bool>,
    pub sensor_angle_deg: Option<i8>,
    pub hyper_mode: Option<bool>,
    pub sleep_secs: Option<u16>,
    pub auto_sleep_disabled: Option<bool>,
}

#[derive(Debug, Clone)]
pub struct WallhackDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
}

pub struct WallhackHidClient {
    device: HidDevice,
    pub info: WallhackDeviceInfo,
}

/// Returns `true` if the `MouseSpec` protocol field routes this device to the WALLHACK driver.
pub fn is_wallhack_device_kind(kind: &str) -> bool {
    let proto = crate::mouse_specs::get_spec_for_device(kind).protocol;
    proto == "wallhack"
}

/// Returns `true` if a USB `(vid, pid, usage_page)` tuple identifies a supported WALLHACK mouse
/// command interface (and NOT the sibling K-001 keyboard).
pub fn is_wallhack_mouse_interface(vid: u16, pid: u16, usage_page: u16) -> bool {
    vid == WALLHACK_VID && pid == WALLHACK_M001_PID && usage_page == WALLHACK_MOUSE_USAGE_PAGE
}

// ---------------------------------------------------------------------------
// Wire-level packet builders & decoders
// ---------------------------------------------------------------------------

/// Strips leading Report ID `0x04` when `hidapi` returns a 64-byte numbered report.
pub fn strip_report_id(raw: &[u8]) -> &[u8] {
    if raw.len() >= WALLHACK_HIDAPI_REPORT_LEN && raw[0] == WALLHACK_REPORT_ID {
        &raw[1..]
    } else if raw.len() > 3 && raw[0] == WALLHACK_REPORT_ID && raw[1] == 0x00 && raw[2] == 0x00 {
        &raw[1..]
    } else {
        raw
    }
}

/// Builds a 64-byte `hidapi` Output Report (`buf[0] = 0x04`, followed by 63-byte body).
pub fn build_simple_report(cmd: u8, args: &[u8]) -> [u8; WALLHACK_HIDAPI_REPORT_LEN] {
    let mut buf = [0u8; WALLHACK_HIDAPI_REPORT_LEN];
    buf[0] = WALLHACK_REPORT_ID;
    buf[1] = 0x00;
    buf[2] = 0x00;
    buf[3] = cmd;
    let max_args = (WALLHACK_BODY_LEN - 3).min(args.len());
    buf[4..4 + max_args].copy_from_slice(&args[..max_args]);
    buf
}

/// Builds a 64-byte `READ_FUNCTION_AREA` (`0xA4`) Output Report.
pub fn build_function_read(addr: u16, count: u8) -> [u8; WALLHACK_HIDAPI_REPORT_LEN] {
    let mut buf = [0u8; WALLHACK_HIDAPI_REPORT_LEN];
    buf[0] = WALLHACK_REPORT_ID;
    buf[3] = CMD_READ_FUNCTION_AREA;
    buf[4] = count;
    buf[5] = (addr & 0xFF) as u8;
    buf[6] = ((addr >> 8) & 0xFF) as u8;
    buf[7] = 0x00;
    buf
}

/// Builds a 64-byte `WRITE_FUNCTION_AREA` (`0xA5`) Output Report.
pub fn build_function_write(addr: u16, payload: &[u8]) -> [u8; WALLHACK_HIDAPI_REPORT_LEN] {
    let mut buf = [0u8; WALLHACK_HIDAPI_REPORT_LEN];
    let n = payload.len().min(WALLHACK_BODY_LEN - 7);
    buf[0] = WALLHACK_REPORT_ID;
    buf[3] = CMD_WRITE_FUNCTION_AREA;
    buf[4] = n as u8;
    buf[5] = (addr & 0xFF) as u8;
    buf[6] = ((addr >> 8) & 0xFF) as u8;
    buf[7] = 0x00;
    buf[8..8 + n].copy_from_slice(&payload[..n]);
    buf
}

/// Builds a `dpi_8_block` (`77`) write report for custom DPI (`100..=30000`).
pub fn build_set_dpi_report(dpi: u16) -> [u8; WALLHACK_HIDAPI_REPORT_LEN] {
    let clamped = dpi.clamp(WALLHACK_DPI_MIN, WALLHACK_DPI_MAX);
    let [lo, hi] = clamped.to_le_bytes();
    build_function_write(ADDR_DPI_8_BLOCK, &[1, 0, lo, hi, 0x90, 1, 0xFF, 0xFF, 0])
}

/// Returns `true` if `body` (63-byte payload after Report ID) echoes `cmd` at byte 2.
pub fn is_reply_for(body: &[u8], cmd: u8) -> bool {
    body.len() > 2 && body[2] == cmd
}

/// Decodes `CHECK_CONN` (`0xA0`): `0xFF` = online, `0x00` = offline/asleep.
pub fn decode_check_conn(body: &[u8]) -> Option<bool> {
    if !is_reply_for(body, CMD_CHECK_CONN) || body.len() < 8 {
        return None;
    }
    match body[7] {
        0xFF => Some(true),
        0x00 => Some(false),
        _ => None,
    }
}

/// Decodes `BATTERY` (`0xBA`) per live `terminal.wallhack.com` (`Mee`):
/// `body[7]` = mouse battery %, `body[8]` = receiver dock spare battery %.
pub fn decode_battery(body: &[u8]) -> Option<WallhackBatteryStatus> {
    if !is_reply_for(body, CMD_BATTERY) || body.len() < 9 {
        return None;
    }
    Some(WallhackBatteryStatus {
        mouse_percent: body[7].min(100),
        receiver_percent: body[8].min(100),
    })
}

/// Decodes `READ_VERSION` (`0xBC`) into mouse / dongle / NXP version strings.
pub fn decode_versions(body: &[u8]) -> Option<WallhackVersions> {
    if !is_reply_for(body, CMD_READ_VERSION) || body.len() < 13 {
        return None;
    }
    Some(WallhackVersions {
        mouse: format!("{}.{}", body[7], body[8]),
        dongle: format!("{}.{}", body[9], body[10]),
        nxp: format!("{}.{}", body[11], body[12]),
    })
}

/// Decodes DPI from a `READ_FUNCTION_AREA(ADDR_DPI_8_BLOCK, 9)` response.
pub fn decode_dpi(body: &[u8]) -> Option<u16> {
    if !is_reply_for(body, CMD_READ_FUNCTION_AREA) || body.len() < 11 {
        return None;
    }
    let addr = u16::from_le_bytes([body[4], body[5]]);
    if addr != ADDR_DPI_8_BLOCK {
        return None;
    }
    let dpi = u16::from_le_bytes([body[9], body[10]]);
    if (WALLHACK_DPI_MIN..=WALLHACK_DPI_MAX).contains(&dpi) {
        Some(dpi)
    } else {
        None
    }
}

pub fn decode_polling_rank(rank: u8) -> Option<u16> {
    WALLHACK_POLLING_BY_RANK.get(rank as usize).copied()
}

pub fn encode_polling_hz(hz: u16) -> u8 {
    let mut best_idx = 3usize; // 1000 Hz default
    let mut best_diff = u16::MAX;
    for (idx, &rate) in WALLHACK_POLLING_BY_RANK.iter().enumerate() {
        let diff = rate.abs_diff(hz);
        if diff < best_diff {
            best_diff = diff;
            best_idx = idx;
        }
    }
    best_idx as u8
}

pub fn decode_lod_code(code: u8) -> Option<&'static str> {
    match code {
        0 => Some("0.7mm"),
        1 => Some("1mm"),
        2 => Some("2mm"),
        _ => None,
    }
}

pub fn encode_lod_mm(lod_mm: f32) -> u8 {
    if lod_mm <= 0.85 {
        0
    } else if lod_mm <= 1.5 {
        1
    } else {
        2
    }
}

pub fn decode_sensor_angle(raw: u8) -> Option<i8> {
    if raw <= 60 {
        Some((raw as i16 - WALLHACK_SENSOR_ANGLE_CENTER) as i8)
    } else {
        None
    }
}

pub fn encode_sensor_angle(deg: i8) -> u8 {
    let clamped = deg.clamp(-30, 30) as i16;
    (clamped + WALLHACK_SENSOR_ANGLE_CENTER) as u8
}

/// Decodes the combined 16-byte `report_user` block (`ADDR_REPORT_USER` 104..=119).
pub fn decode_report_user_block(body: &[u8]) -> Option<WallhackDeviceSettings> {
    if !is_reply_for(body, CMD_READ_FUNCTION_AREA) || body.len() < 7 + 16 {
        return None;
    }
    let addr = u16::from_le_bytes([body[4], body[5]]);
    if addr != ADDR_REPORT_USER {
        return None;
    }
    let blk = &body[7..23];
    let polling_hz = decode_polling_rank(blk[0]);
    let sleep_secs = u16::from_le_bytes([blk[1], blk[2]]);
    let lod = decode_lod_code(blk[6]);
    let angle_snap = Some(blk[7] != 0);
    let ripple_control = Some(blk[8] != 0);
    let motion_sync = Some(blk[9] != 0);
    let auto_sleep_disabled = Some(blk[10] != 0);
    let sensor_angle_deg = decode_sensor_angle(blk[11]);
    let hyper_mode = Some(blk[12] != 0);

    Some(WallhackDeviceSettings {
        dpi: None,
        polling_hz,
        lod,
        motion_sync,
        angle_snap,
        ripple_control,
        sensor_angle_deg,
        hyper_mode,
        sleep_secs: Some(sleep_secs),
        auto_sleep_disabled,
    })
}

// ---------------------------------------------------------------------------
// HID Client I/O
// ---------------------------------------------------------------------------

impl WallhackHidClient {
    pub fn connect_for_kind(
        device_kind: &str,
        _preferred_mode: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        let api = HidApi::new().map_err(|e| format!("Failed to init HidApi: {e}"))?;
        let spec = crate::mouse_specs::get_spec_for_device(device_kind);
        let target_vid = spec.vendor_id_u16().unwrap_or(WALLHACK_VID);
        let target_pids = spec.wireless_pids_u16();

        for dev in api.device_list() {
            let vid = dev.vendor_id();
            let pid = dev.product_id();
            if vid != target_vid || !target_pids.contains(&pid) {
                continue;
            }
            if dev.usage_page() != WALLHACK_MOUSE_USAGE_PAGE {
                continue;
            }
            if let Ok(opened) = api.open_path(dev.path()) {
                let product_name = dev
                    .product_string()
                    .unwrap_or("WALLHACK M-001")
                    .to_string();
                return Ok(Self {
                    device: opened,
                    info: WallhackDeviceInfo {
                        vid,
                        pid,
                        connection_mode: ConnectionMode::Wireless24G,
                        device_kind: device_kind.to_string(),
                        product_name,
                    },
                });
            }
        }

        Err(format!(
            "WALLHACK HID command interface (0x{:04X}:0x{:04X} UP=0x{:04X}) not found for {}",
            target_vid, WALLHACK_M001_PID, WALLHACK_MOUSE_USAGE_PAGE, device_kind
        ))
    }

    fn exchange(
        &self,
        out_report: &[u8; WALLHACK_HIDAPI_REPORT_LEN],
        expected_cmd: u8,
        expected_addr: Option<u16>,
    ) -> Result<Vec<u8>, String> {
        // Drain any stale queued input reports before issuing a new command.
        let mut drain = [0u8; WALLHACK_HIDAPI_REPORT_LEN];
        for _ in 0..4 {
            match self.device.read_timeout(&mut drain, 5) {
                Ok(0) | Err(_) => break,
                Ok(_) => continue,
            }
        }

        self.device
            .write(out_report)
            .map_err(|e| format!("WALLHACK HID write failed (cmd=0x{expected_cmd:02X}): {e}"))?;

        let deadline = Instant::now() + Duration::from_millis(600);
        let mut buf = [0u8; WALLHACK_HIDAPI_REPORT_LEN];
        while Instant::now() < deadline {
            let remaining = deadline
                .saturating_duration_since(Instant::now())
                .as_millis()
                .min(120) as i32;
            match self.device.read_timeout(&mut buf, remaining.max(10)) {
                Ok(n) if n > 0 => {
                    let body = strip_report_id(&buf[..n]);
                    if !is_reply_for(body, expected_cmd) {
                        continue;
                    }
                    if let Some(addr) = expected_addr {
                        if body.len() < 6 || u16::from_le_bytes([body[4], body[5]]) != addr {
                            continue;
                        }
                    }
                    return Ok(body.to_vec());
                }
                Ok(_) => continue,
                Err(e) => {
                    return Err(format!(
                        "WALLHACK HID read failed (cmd=0x{expected_cmd:02X}): {e}"
                    ))
                }
            }
        }

        Err(format!(
            "WALLHACK HID timeout waiting for reply to cmd 0x{expected_cmd:02X}"
        ))
    }

    pub fn check_mouse_online(&self) -> Option<bool> {
        let req = build_simple_report(CMD_CHECK_CONN, &[]);
        let reply = self.exchange(&req, CMD_CHECK_CONN, None).ok()?;
        decode_check_conn(&reply)
    }

    pub fn read_battery(&self) -> Option<WallhackBatteryStatus> {
        let req = build_simple_report(CMD_BATTERY, &[]);
        let reply = self.exchange(&req, CMD_BATTERY, None).ok()?;
        decode_battery(&reply)
    }

    pub fn read_versions(&self) -> Option<WallhackVersions> {
        let req = build_simple_report(CMD_READ_VERSION, &[]);
        let reply = self.exchange(&req, CMD_READ_VERSION, None).ok()?;
        decode_versions(&reply)
    }

    pub fn read_dpi(&self) -> Option<u16> {
        let req = build_function_read(ADDR_DPI_8_BLOCK, 9);
        let reply = self
            .exchange(&req, CMD_READ_FUNCTION_AREA, Some(ADDR_DPI_8_BLOCK))
            .ok()?;
        decode_dpi(&reply)
    }

    pub fn read_settings(&self) -> Option<WallhackDeviceSettings> {
        let req = build_function_read(ADDR_REPORT_USER, 16);
        let reply = self
            .exchange(&req, CMD_READ_FUNCTION_AREA, Some(ADDR_REPORT_USER))
            .ok()?;
        let mut settings = decode_report_user_block(&reply)?;
        settings.dpi = self.read_dpi();
        Some(settings)
    }

    pub fn set_dpi(&self, dpi: u16) -> Result<(), String> {
        let req = build_set_dpi_report(dpi);
        self.exchange(&req, CMD_WRITE_FUNCTION_AREA, Some(ADDR_DPI_8_BLOCK))?;
        Ok(())
    }

    pub fn set_polling_rate(&self, hz: u16) -> Result<(), String> {
        let rank = encode_polling_hz(hz);
        let req = build_function_write(ADDR_REPORT_USER, &[rank]);
        self.exchange(&req, CMD_WRITE_FUNCTION_AREA, Some(ADDR_REPORT_USER))?;
        Ok(())
    }

    pub fn set_lod_mm(&self, lod_mm: f32) -> Result<(), String> {
        let code = encode_lod_mm(lod_mm);
        let req = build_function_write(ADDR_SILENT_HEIGHT, &[code]);
        self.exchange(&req, CMD_WRITE_FUNCTION_AREA, Some(ADDR_SILENT_HEIGHT))?;
        Ok(())
    }

    pub fn set_motion_sync(&self, enabled: bool) -> Result<(), String> {
        let req = build_function_write(ADDR_MOTION_SYNC_ENABLE, &[u8::from(enabled)]);
        self.exchange(&req, CMD_WRITE_FUNCTION_AREA, Some(ADDR_MOTION_SYNC_ENABLE))?;
        Ok(())
    }

    pub fn set_angle_snap(&self, enabled: bool) -> Result<(), String> {
        let req = build_function_write(ADDR_ANGLE_SNAP_ENABLE, &[u8::from(enabled)]);
        self.exchange(&req, CMD_WRITE_FUNCTION_AREA, Some(ADDR_ANGLE_SNAP_ENABLE))?;
        Ok(())
    }

    pub fn set_ripple_control(&self, enabled: bool) -> Result<(), String> {
        let req = build_function_write(ADDR_RIPPLE_CONTROL_ENABLE, &[u8::from(enabled)]);
        self.exchange(
            &req,
            CMD_WRITE_FUNCTION_AREA,
            Some(ADDR_RIPPLE_CONTROL_ENABLE),
        )?;
        Ok(())
    }

    pub fn set_sensor_angle(&self, degrees: i8) -> Result<(), String> {
        let raw = encode_sensor_angle(degrees);
        let req = build_function_write(ADDR_ANGLE_TUNE_VALUE, &[raw]);
        self.exchange(&req, CMD_WRITE_FUNCTION_AREA, Some(ADDR_ANGLE_TUNE_VALUE))?;
        Ok(())
    }

    pub fn set_hyper_mode(&self, enabled: bool) -> Result<(), String> {
        let req = build_function_write(ADDR_GAME_MODE, &[u8::from(enabled)]);
        self.exchange(&req, CMD_WRITE_FUNCTION_AREA, Some(ADDR_GAME_MODE))?;
        Ok(())
    }

    pub fn set_sleep_secs(&self, secs: u16) -> Result<(), String> {
        if secs == 0 {
            let req = build_function_write(ADDR_TURN_OFF_AUTO_SLEEP, &[1]);
            self.exchange(&req, CMD_WRITE_FUNCTION_AREA, Some(ADDR_TURN_OFF_AUTO_SLEEP))?;
            return Ok(());
        }
        let req_on = build_function_write(ADDR_TURN_OFF_AUTO_SLEEP, &[0]);
        self.exchange(
            &req_on,
            CMD_WRITE_FUNCTION_AREA,
            Some(ADDR_TURN_OFF_AUTO_SLEEP),
        )?;
        let clamped = secs.clamp(60, 1800);
        let [lo, hi] = clamped.to_le_bytes();
        let req_time = build_function_write(ADDR_SLEEP_TIME, &[lo, hi]);
        self.exchange(&req_time, CMD_WRITE_FUNCTION_AREA, Some(ADDR_SLEEP_TIME))?;
        Ok(())
    }

    /// Background / collection battery probe returning `(is_charging, percent, mode, millivolts)`.
    /// M-001 has no USB port on the mouse body (hot-swap battery system), so `is_charging` on the
    /// active mouse battery is always `false`.
    pub fn probe_battery_for_kind(
        device_kind: &str,
    ) -> Option<(bool, u8, ConnectionMode, Option<u16>)> {
        let client = Self::connect_for_kind(device_kind, Some(ConnectionMode::Wireless24G)).ok()?;
        if let Some(false) = client.check_mouse_online() {
            return None;
        }
        let bat = client.read_battery()?;
        Some((false, bat.mouse_percent, ConnectionMode::Wireless24G, None))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wallhack_interface_filter_matches_m001_and_excludes_k001() {
        assert!(is_wallhack_mouse_interface(
            WALLHACK_VID,
            WALLHACK_M001_PID,
            WALLHACK_MOUSE_USAGE_PAGE
        ));
        // K-001 keyboard shares VID 0x3879 but uses PID 0x0806 and Usage Page 0xFFA0
        assert!(!is_wallhack_mouse_interface(
            WALLHACK_VID,
            WALLHACK_K001_PID,
            0xFFA0
        ));
        assert!(!is_wallhack_mouse_interface(
            WALLHACK_VID,
            WALLHACK_K001_PID,
            WALLHACK_MOUSE_USAGE_PAGE
        ));
        assert!(!is_wallhack_mouse_interface(
            WALLHACK_VID,
            WALLHACK_M001_PID,
            0xFFA0
        ));
    }

    #[test]
    fn wallhack_packet_builders_match_live_terminal_wire_format() {
        let bat = build_simple_report(CMD_BATTERY, &[]);
        assert_eq!(bat.len(), 64);
        assert_eq!(&bat[..4], &[0x04, 0x00, 0x00, 0xBA]);

        let read_user = build_function_read(ADDR_REPORT_USER, 16);
        assert_eq!(&read_user[..8], &[0x04, 0x00, 0x00, 0xA4, 16, 104, 0, 0]);

        let set_dpi = build_set_dpi_report(1600);
        assert_eq!(
            &set_dpi[..17],
            &[0x04, 0x00, 0x00, 0xA5, 9, 77, 0, 0, 1, 0, 0x40, 0x06, 0x90, 1, 0xFF, 0xFF, 0]
        );
    }

    #[test]
    fn wallhack_decoders_parse_dual_battery_conn_version_dpi_and_settings() {
        // Dual battery: mouse=82%, receiver spare=100% (clamped from 105)
        let mut bat_raw = [0u8; 64];
        bat_raw[0] = WALLHACK_REPORT_ID;
        bat_raw[3] = CMD_BATTERY;
        bat_raw[8] = 82;
        bat_raw[9] = 105;
        let bat = decode_battery(strip_report_id(&bat_raw)).unwrap();
        assert_eq!(bat.mouse_percent, 82);
        assert_eq!(bat.receiver_percent, 100);

        // CHECK_CONN online / offline
        let mut conn = [0u8; 63];
        conn[2] = CMD_CHECK_CONN;
        conn[7] = 0xFF;
        assert_eq!(decode_check_conn(&conn), Some(true));
        conn[7] = 0x00;
        assert_eq!(decode_check_conn(&conn), Some(false));

        // READ_VERSION
        let mut ver = [0u8; 63];
        ver[2] = CMD_READ_VERSION;
        ver[7..13].copy_from_slice(&[1, 57, 1, 40, 1, 53]);
        let v = decode_versions(&ver).unwrap();
        assert_eq!(v.mouse, "1.57");
        assert_eq!(v.dongle, "1.40");
        assert_eq!(v.nxp, "1.53");

        // DPI read
        let mut dpi_reply = [0u8; 63];
        dpi_reply[2] = CMD_READ_FUNCTION_AREA;
        dpi_reply[4] = ADDR_DPI_8_BLOCK as u8;
        dpi_reply[5] = 0;
        dpi_reply[9..11].copy_from_slice(&3200u16.to_le_bytes());
        assert_eq!(decode_dpi(&dpi_reply), Some(3200));

        // Combined 16-byte report_user block (104..=119)
        let mut blk = [0u8; 63];
        blk[2] = CMD_READ_FUNCTION_AREA;
        blk[4] = ADDR_REPORT_USER as u8;
        blk[7] = 17; // 8000 Hz
        blk[8..10].copy_from_slice(&300u16.to_le_bytes()); // 5 min sleep
        blk[13] = 0; // 0.7mm LOD
        blk[14] = 1; // angle snap ON
        blk[15] = 0; // ripple OFF
        blk[16] = 1; // motion sync ON
        blk[17] = 0; // auto sleep enabled
        blk[18] = 25; // -5 deg
        blk[19] = 1; // ACCEL / hyper mode ON
        let settings = decode_report_user_block(&blk).unwrap();
        assert_eq!(settings.polling_hz, Some(8000));
        assert_eq!(settings.sleep_secs, Some(300));
        assert_eq!(settings.lod, Some("0.7mm"));
        assert_eq!(settings.angle_snap, Some(true));
        assert_eq!(settings.ripple_control, Some(false));
        assert_eq!(settings.motion_sync, Some(true));
        assert_eq!(settings.auto_sleep_disabled, Some(false));
        assert_eq!(settings.sensor_angle_deg, Some(-5));
        assert_eq!(settings.hyper_mode, Some(true));
    }

    #[test]
    fn wallhack_polling_lod_and_angle_roundtrip() {
        assert_eq!(encode_polling_hz(125), 0);
        assert_eq!(encode_polling_hz(1000), 3);
        assert_eq!(encode_polling_hz(8000), 17);
        assert_eq!(decode_polling_rank(17), Some(8000));
        assert_eq!(decode_polling_rank(18), None);

        assert_eq!(encode_lod_mm(0.7), 0);
        assert_eq!(encode_lod_mm(1.0), 1);
        assert_eq!(encode_lod_mm(2.0), 2);
        assert_eq!(decode_lod_code(0), Some("0.7mm"));

        assert_eq!(encode_sensor_angle(-30), 0);
        assert_eq!(encode_sensor_angle(0), 30);
        assert_eq!(encode_sensor_angle(30), 60);
        assert_eq!(decode_sensor_angle(30), Some(0));
    }
}
