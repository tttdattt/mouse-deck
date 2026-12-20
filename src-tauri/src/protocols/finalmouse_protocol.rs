//! Finalmouse XPANEL USB HID TLV driver (`VID 0x361D`, `UsagePage 0xFF00`).
//!
//! Protocol verified directly from live official `https://xpanel.finalmouse.com/` JS bundles
//! (`BtGpoDQ4.js`, `DExQzSHn.js`) and cross-checked with `OpenMouse-Project/mouse-protocol`:
//! - **ULX Family** (6 models: Cheetah, Lion, Tiger, Competition Small/Medium/Classic):
//!   - Wireless Dongle PID `0x0100`: Output `0x04` / Input `0x05` (dongle-local `0x02`/`0x03`)
//!   - Wired Mouse PID `0x0102`: Output `0x02` / Input `0x03`
//! - **SLX Family** (Starlight X):
//!   - Wireless Dongle PIDs `0x0300`, `0x0301`: Output `0x01` / Input `0x02`
//!   - Wired Mouse PIDs `0x0310`, `0x0311`: Output `0x01` / Input `0x02`
//! - 64-byte HID Output/Input TLV framing:
//!   - TX: `[report_id, 2 + payload.len(), 0x80 | cmd_id, payload.len(), payload...]`
//!   - RX: `[report_id, inner_len, cmd_id, payload_len, payload...]`
//! - Note: Starlight-12 & Starlight Pro (`VID 0x1915`) are strictly pure-driverless (not handled here).

use crate::hid_protocol::ConnectionMode;
use hidapi::{HidApi, HidDevice};
use std::time::{Duration, Instant};

pub const FINALMOUSE_VID: u16 = 0x361D;
pub const FINALMOUSE_USAGE_PAGE: u16 = 0xFF00;
pub const FINALMOUSE_REPORT_LEN: usize = 64;

// Product IDs
pub const ULX_DONGLE_PID: u16 = 0x0100;
pub const ULX_MOUSE_PID: u16 = 0x0102;
pub const SLX_DONGLE_PIDS: [u16; 2] = [0x0300, 0x0301];
pub const SLX_MOUSE_PIDS: [u16; 2] = [0x0310, 0x0311];

// Report IDs
pub const RPT_SLX_OUT: u8 = 0x01;
pub const RPT_SLX_IN: u8 = 0x02;
pub const RPT_ULX_WIRED_OUT: u8 = 0x02;
pub const RPT_ULX_WIRED_IN: u8 = 0x03;
pub const RPT_ULX_DONGLE_OUT: u8 = 0x04;
pub const RPT_ULX_DONGLE_IN: u8 = 0x05;

// XPANEL Command IDs
pub const CMD_DPI: u8 = 16;
pub const CMD_POLLING_RATE: u8 = 17;
pub const CMD_MOTION_SYNC: u8 = 18;
pub const CMD_LOD_ULX: u8 = 21;
pub const CMD_LOD_SLX_PAW: u8 = 25;
pub const CMD_WAKE_ALL: u8 = 96;

// Telemetry Response Command IDs
pub const RX_ULX_DPI: u8 = 3;
pub const RX_ULX_POLLING: u8 = 4;
pub const RX_BATTERY_MV: u8 = 5;
pub const RX_CHARGING: u8 = 37;
pub const RX_BATTERY_SOC: u8 = 38;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FinalmouseFamily {
    UlxDongle,
    UlxMouse,
    SlxDongle,
    SlxMouse,
}

impl FinalmouseFamily {
    pub fn tx_report_id(self) -> u8 {
        match self {
            Self::UlxDongle => RPT_ULX_DONGLE_OUT,
            Self::UlxMouse => RPT_ULX_WIRED_OUT,
            Self::SlxDongle | Self::SlxMouse => RPT_SLX_OUT,
        }
    }

    pub fn rx_report_id(self) -> u8 {
        match self {
            Self::UlxDongle => RPT_ULX_DONGLE_IN,
            Self::UlxMouse => RPT_ULX_WIRED_IN,
            Self::SlxDongle | Self::SlxMouse => RPT_SLX_IN,
        }
    }

    pub fn is_slx(self) -> bool {
        matches!(self, Self::SlxDongle | Self::SlxMouse)
    }
}

#[derive(Debug, Clone, Default)]
pub struct FinalmouseTelemetry {
    pub dpi: Option<u16>,
    pub polling_rate_hz: Option<u16>,
    pub battery_soc: Option<u8>,
    pub battery_mv: Option<u16>,
    pub charging: Option<bool>,
    pub motion_sync: Option<bool>,
    pub lod_mm: Option<f32>,
}

#[derive(Debug, Clone)]
pub struct FinalmouseDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub family: FinalmouseFamily,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
}

pub struct FinalmouseHidClient {
    device: HidDevice,
    pub info: FinalmouseDeviceInfo,
}

pub fn is_finalmouse_device_kind(kind: &str) -> bool {
    let spec = crate::mouse_specs::get_spec_for_device(kind);
    matches!(
        spec.protocol.as_str(),
        "finalmouse" | "finalmouse_xpanel" | "finalmouse_ulx" | "finalmouse_slx"
    )
}

/// Classifies a Finalmouse `(vid, pid)` into its XPANEL family.
pub fn classify_finalmouse_family(vid: u16, pid: u16) -> Option<FinalmouseFamily> {
    if vid != FINALMOUSE_VID {
        return None;
    }
    match pid {
        ULX_DONGLE_PID => Some(FinalmouseFamily::UlxDongle),
        ULX_MOUSE_PID => Some(FinalmouseFamily::UlxMouse),
        0x0300 | 0x0301 => Some(FinalmouseFamily::SlxDongle),
        0x0310 | 0x0311 => Some(FinalmouseFamily::SlxMouse),
        _ => None,
    }
}

/// Builds a 64-byte Finalmouse XPANEL Output Report TLV packet.
pub fn build_finalmouse_tlv(report_id: u8, cmd_id: u8, payload: &[u8]) -> [u8; FINALMOUSE_REPORT_LEN] {
    let mut buf = [0u8; FINALMOUSE_REPORT_LEN];
    let plen = payload.len().min(FINALMOUSE_REPORT_LEN - 4);
    buf[0] = report_id;
    buf[1] = (2 + plen) as u8;
    buf[2] = 0x80 | (cmd_id & 0x7F);
    buf[3] = plen as u8;
    buf[4..4 + plen].copy_from_slice(&payload[..plen]);
    buf
}

/// Official XPANEL ULX battery voltage (mV) -> percentage calibration curve (`BtGpoDQ4.js`).
pub fn finalmouse_mv_to_percent(mv: u16) -> u8 {
    if mv == 0 {
        return 0;
    }
    const VOLTAGES: [f32; 7] = [3000.0, 3620.0, 3660.0, 3740.0, 3880.0, 4170.0, 4380.0];
    const PERCENTS: [f32; 7] = [0.2, 5.0, 10.0, 25.0, 50.0, 75.0, 100.0];
    let v = mv as f32;
    if v <= VOLTAGES[0] {
        return 0;
    }
    if v >= VOLTAGES[6] {
        return 100;
    }
    for i in 0..6 {
        if v >= VOLTAGES[i] && v <= VOLTAGES[i + 1] {
            let frac = (v - VOLTAGES[i]) / (VOLTAGES[i + 1] - VOLTAGES[i]);
            return (PERCENTS[i] + (PERCENTS[i + 1] - PERCENTS[i]) * frac).round() as u8;
        }
    }
    100
}

/// Encodes SLX PAW lift-off distance (mm) to raw byte: presets `1.0->2`, `2.0->3`, custom `0.7..=1.7->7..=17`.
pub fn encode_slx_paw_lod(lod_mm: f32) -> u8 {
    if (lod_mm - 1.0).abs() < 0.05 {
        return 2;
    }
    if (lod_mm - 2.0).abs() < 0.05 {
        return 3;
    }
    (lod_mm.clamp(0.7, 1.7) * 10.0).round().clamp(7.0, 17.0) as u8
}

/// Decodes SLX PAW raw LOD byte to millimetres.
pub fn decode_slx_paw_lod(raw: u8) -> Option<f32> {
    match raw {
        1 => Some(0.7),
        2 => Some(1.0),
        3 => Some(2.0),
        7..=17 => Some(raw as f32 / 10.0),
        _ => None,
    }
}

/// Parses a single 64-byte Finalmouse Input Report TLV packet into `telemetry`.
pub fn parse_finalmouse_tlv(buf: &[u8], expected_report_id: u8, telemetry: &mut FinalmouseTelemetry) -> bool {
    if buf.len() < 4 || buf[0] != expected_report_id {
        return false;
    }
    let inner_len = (buf[1] as usize).min(buf.len() - 2);
    if inner_len < 2 {
        return false;
    }
    let cmd = buf[2];
    let plen = (buf[3] as usize).min(inner_len.saturating_sub(2));
    if buf.len() < 4 + plen {
        return false;
    }
    let payload = &buf[4..4 + plen];

    match cmd {
        RX_ULX_DPI | CMD_DPI if payload.len() >= 2 => {
            telemetry.dpi = Some(u16::from_le_bytes([payload[0], payload[1]]));
            true
        }
        RX_ULX_POLLING | CMD_POLLING_RATE if payload.len() >= 2 => {
            telemetry.polling_rate_hz = Some(u16::from_le_bytes([payload[0], payload[1]]));
            true
        }
        RX_BATTERY_MV if payload.len() >= 2 => {
            let mv = u16::from_le_bytes([payload[0], payload[1]]);
            telemetry.battery_mv = Some(mv);
            if telemetry.battery_soc.is_none() {
                telemetry.battery_soc = Some(finalmouse_mv_to_percent(mv));
            }
            true
        }
        RX_BATTERY_SOC if payload.len() >= 3 => {
            telemetry.battery_soc = Some(payload[0].min(100));
            telemetry.battery_mv = Some(u16::from_le_bytes([payload[1], payload[2]]));
            true
        }
        RX_CHARGING if !payload.is_empty() => {
            telemetry.charging = Some(payload[0] == 1);
            true
        }
        CMD_MOTION_SYNC if !payload.is_empty() => {
            telemetry.motion_sync = Some(payload[0] == 1);
            true
        }
        CMD_LOD_ULX if !payload.is_empty() => {
            telemetry.lod_mm = Some(payload[0] as f32);
            true
        }
        CMD_LOD_SLX_PAW if !payload.is_empty() => {
            if let Some(mm) = decode_slx_paw_lod(payload[0]) {
                telemetry.lod_mm = Some(mm);
                return true;
            }
            false
        }
        _ => false,
    }
}

impl FinalmouseHidClient {
    pub fn open_for_device_kind(
        device_kind: &str,
        preferred: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        if preferred == Some(ConnectionMode::Bluetooth) {
            return Err("Finalmouse mice do not use Bluetooth HID".to_string());
        }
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
            let Some(family) = classify_finalmouse_family(FINALMOUSE_VID, pid) else {
                continue;
            };
            let devs: Vec<_> = api
                .device_list()
                .filter(|d| {
                    d.vendor_id() == FINALMOUSE_VID
                        && d.product_id() == pid
                        && d.usage_page() == FINALMOUSE_USAGE_PAGE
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
                    return Ok(Self {
                        device,
                        info: FinalmouseDeviceInfo {
                            vid: FINALMOUSE_VID,
                            pid,
                            family,
                            connection_mode: mode,
                            device_kind: device_kind.to_string(),
                            product_name,
                        },
                    });
                }
            }
        }
        Err(format!("No Finalmouse XPANEL HID device found for {device_kind}"))
    }

    fn send_cmd(&self, cmd_id: u8, payload: &[u8]) -> Result<(), String> {
        let pkt = build_finalmouse_tlv(self.info.family.tx_report_id(), cmd_id, payload);
        self.device
            .write(&pkt)
            .map(|_| ())
            .map_err(|e| format!("Finalmouse HID write cmd {cmd_id} failed: {e}"))
    }

    /// Triggers `CMD_WAKE_ALL (96)` and drains the telemetry reply burst.
    pub fn read_telemetry(&self) -> Result<FinalmouseTelemetry, String> {
        let mut drain = [0u8; FINALMOUSE_REPORT_LEN];
        while self.device.read_timeout(&mut drain, 1).unwrap_or(0) > 0 {}

        if self.info.family.is_slx() {
            let _ = self.send_cmd(CMD_LOD_SLX_PAW, &[]);
        } else {
            let _ = self.send_cmd(CMD_LOD_ULX, &[]);
        }
        self.send_cmd(CMD_WAKE_ALL, &[])?;

        let rx_id = self.info.family.rx_report_id();
        let mut telemetry = FinalmouseTelemetry::default();
        let deadline = Instant::now() + Duration::from_millis(650);
        let mut buf = [0u8; FINALMOUSE_REPORT_LEN];
        let mut last_hit = Instant::now();

        while Instant::now() < deadline {
            let n = self.device.read_timeout(&mut buf, 45).unwrap_or(0);
            if n >= 4 && parse_finalmouse_tlv(&buf[..n], rx_id, &mut telemetry) {
                last_hit = Instant::now();
            } else if telemetry.dpi.is_some()
                && telemetry.polling_rate_hz.is_some()
                && last_hit.elapsed() >= Duration::from_millis(90)
            {
                break;
            }
        }
        Ok(telemetry)
    }

    pub fn get_battery(&self) -> Option<(bool, u8)> {
        let t = self.read_telemetry().ok()?;
        let pct = t.battery_soc?;
        let charging = t
            .charging
            .unwrap_or(self.info.connection_mode == ConnectionMode::Wired);
        Some((charging, pct))
    }

    pub fn get_dpi(&self) -> Option<u16> {
        self.read_telemetry().ok()?.dpi
    }

    pub fn set_dpi(&self, dpi: u16) -> Result<(), String> {
        let clamped = dpi.clamp(50, 26000);
        self.send_cmd(CMD_DPI, &clamped.to_le_bytes())
    }

    pub fn get_polling_rate(&self) -> Option<u16> {
        self.read_telemetry().ok()?.polling_rate_hz
    }

    pub fn set_polling_rate(&self, hz: u16) -> Result<(), String> {
        if self.info.family.is_slx() {
            return Err("Starlight X uses fixed PerfectPolling; polling rate is read-only".to_string());
        }
        let valid = match hz {
            8000..=u16::MAX => 8000u16,
            4000..=7999 => 4000,
            2000..=3999 => 2000,
            1000..=1999 => 1000,
            _ => 500,
        };
        self.send_cmd(CMD_POLLING_RATE, &valid.to_le_bytes())
    }

    pub fn set_lod(&self, lod_mm: f32) -> Result<(), String> {
        if self.info.family.is_slx() {
            let raw = encode_slx_paw_lod(lod_mm);
            self.send_cmd(CMD_LOD_SLX_PAW, &[raw])
        } else {
            let mm: u8 = if lod_mm >= 1.5 { 2 } else { 1 };
            self.send_cmd(CMD_LOD_ULX, &[mm])
        }
    }

    pub fn set_debounce(&self, _ms: u8) -> Result<(), String> {
        Err("Finalmouse XPANEL does not expose a generic debounce ms register".to_string())
    }

    pub fn set_sleep_secs(&self, _secs: u16) -> Result<(), String> {
        Err("Finalmouse XPANEL does not expose a configurable sleep timer".to_string())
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
    fn finalmouse_family_and_report_ids_match_xpanel() {
        assert_eq!(classify_finalmouse_family(FINALMOUSE_VID, ULX_DONGLE_PID), Some(FinalmouseFamily::UlxDongle));
        assert_eq!(classify_finalmouse_family(FINALMOUSE_VID, ULX_MOUSE_PID), Some(FinalmouseFamily::UlxMouse));
        assert_eq!(classify_finalmouse_family(FINALMOUSE_VID, 0x0300), Some(FinalmouseFamily::SlxDongle));
        assert_eq!(classify_finalmouse_family(FINALMOUSE_VID, 0x0301), Some(FinalmouseFamily::SlxDongle));
        assert_eq!(classify_finalmouse_family(FINALMOUSE_VID, 0x0310), Some(FinalmouseFamily::SlxMouse));
        assert_eq!(classify_finalmouse_family(FINALMOUSE_VID, 0x0311), Some(FinalmouseFamily::SlxMouse));
        assert_eq!(classify_finalmouse_family(0x1915, 0x0001), None); // Starlight-12 is pure-driverless

        assert_eq!(FinalmouseFamily::UlxDongle.tx_report_id(), 0x04);
        assert_eq!(FinalmouseFamily::UlxDongle.rx_report_id(), 0x05);
        assert_eq!(FinalmouseFamily::UlxMouse.tx_report_id(), 0x02);
        assert_eq!(FinalmouseFamily::UlxMouse.rx_report_id(), 0x03);
        assert_eq!(FinalmouseFamily::SlxDongle.tx_report_id(), 0x01);
        assert_eq!(FinalmouseFamily::SlxDongle.rx_report_id(), 0x02);
    }

    #[test]
    fn finalmouse_tlv_build_and_parse_roundtrip() {
        let pkt = build_finalmouse_tlv(RPT_ULX_DONGLE_OUT, CMD_DPI, &1600u16.to_le_bytes());
        assert_eq!(pkt[0], 0x04);
        assert_eq!(pkt[1], 4);
        assert_eq!(pkt[2], 0x80 | CMD_DPI);
        assert_eq!(pkt[3], 2);
        assert_eq!(u16::from_le_bytes([pkt[4], pkt[5]]), 1600);

        let mut tel = FinalmouseTelemetry::default();
        // ULX DPI response (cmd 3)
        let mut rx_dpi = [0u8; FINALMOUSE_REPORT_LEN];
        rx_dpi[0] = RPT_ULX_DONGLE_IN;
        rx_dpi[1] = 4;
        rx_dpi[2] = RX_ULX_DPI;
        rx_dpi[3] = 2;
        rx_dpi[4..6].copy_from_slice(&800u16.to_le_bytes());
        assert!(parse_finalmouse_tlv(&rx_dpi, RPT_ULX_DONGLE_IN, &mut tel));
        assert_eq!(tel.dpi, Some(800));

        // Battery SoC response (cmd 38)
        let mut rx_batt = [0u8; FINALMOUSE_REPORT_LEN];
        rx_batt[0] = RPT_ULX_DONGLE_IN;
        rx_batt[1] = 5;
        rx_batt[2] = RX_BATTERY_SOC;
        rx_batt[3] = 3;
        rx_batt[4] = 87;
        rx_batt[5..7].copy_from_slice(&4100u16.to_le_bytes());
        assert!(parse_finalmouse_tlv(&rx_batt, RPT_ULX_DONGLE_IN, &mut tel));
        assert_eq!(tel.battery_soc, Some(87));
        assert_eq!(tel.battery_mv, Some(4100));
    }

    #[test]
    fn finalmouse_battery_curve_and_slx_lod_match_xpanel() {
        assert_eq!(finalmouse_mv_to_percent(2900), 0);
        assert_eq!(finalmouse_mv_to_percent(3880), 50);
        assert_eq!(finalmouse_mv_to_percent(4380), 100);
        assert_eq!(encode_slx_paw_lod(1.0), 2);
        assert_eq!(encode_slx_paw_lod(2.0), 3);
        assert_eq!(encode_slx_paw_lod(1.3), 13);
        assert_eq!(decode_slx_paw_lod(2), Some(1.0));
        assert_eq!(decode_slx_paw_lod(13), Some(1.3));
    }
}
