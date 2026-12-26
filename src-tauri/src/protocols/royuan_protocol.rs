//! Royuan / Yichip (`VID 0x3151`) 65-byte USB HID Feature Report driver.
//!
//! Primary-source wire specification extracted from `https://iotdriver.qmk.top/` (`main_a9c2014d.js`):
//! - Vendor ID: `0x3151` (12625 — Yichip Microelectronics / Rongyuan OEM)
//! - Attack Shark X3 Pro (`mouse_x3_8k`): Wired `0x402A`, Wireless 8K Dongle `0x402D`
//! - Attack Shark X1 PAN1080 alternate revision: `0x5031` / `0x5032`
//! - HID Interface: Usage Page `0xFFFF`, Usage `0x02`, 65-byte Feature Report (`Report ID 0x00` + 64B payload).
//! - Checksum (`CheckSumType.BIT7`): `payload[7] = (0xFFu8).wrapping_sub(sum(payload[0..7]))`.
//! - Commands:
//!   - `0x53` / `0xD3`: `FEA_CMD_MOUSE_SET_OPTIONPARAM0` / `GET` (profile, polling rate, LOD, flags, debounce)
//!   - `0x54` / `0xD4`: `FEA_CMD_MOUSE_SET_OPTIONPARAM1` / `GET` (active DPI, stage count, 8x X/Y u16 LE DPI, 8x RGB)
//!   - `0x83` / `0x82`: `FEA_CMD_GET_BATTERY` (`resp[1]` = %, `resp[2]` = state 0/1/2)
//!   - `0x11` / `0x91`: `FEA_CMD_SET_DEBOUNCE` / `GET`
//!   - `0x12` / `0x92`: `FEA_CMD_SET_SLEEPTIME` / `GET` (`time_bt`, `time_24`, `deepTime_bt`, `deepTime_24` u16 LE)

use crate::hid_protocol::ConnectionMode;
use hidapi::{HidApi, HidDevice};
use std::thread;
use std::time::Duration;

pub const ROYUAN_VID: u16 = 0x3151;
pub const ROYUAN_USAGE_PAGE: u16 = 0xFFFF;
pub const ROYUAN_USAGE: u16 = 0x0002;
pub const ROYUAN_REPORT_LEN: usize = 65; // Report ID 0x00 + 64-byte payload

pub const CMD_SET_DEBOUNCE: u8 = 0x11;
pub const CMD_SET_SLEEPTIME: u8 = 0x12;
pub const CMD_MOUSE_SET_OPT0: u8 = 0x53;
pub const CMD_MOUSE_SET_OPT1: u8 = 0x54;
pub const CMD_GET_BATTERY_ALT: u8 = 0x82;
pub const CMD_GET_BATTERY: u8 = 0x83;
pub const CMD_GET_DEBOUNCE: u8 = 0x91;
pub const CMD_GET_SLEEPTIME: u8 = 0x92;
pub const CMD_MOUSE_GET_OPT0: u8 = 0xD3;
pub const CMD_MOUSE_GET_OPT1: u8 = 0xD4;

#[derive(Debug, Clone)]
pub struct RoyuanDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
}

pub struct RoyuanHidClient {
    device: HidDevice,
    pub info: RoyuanDeviceInfo,
}

pub fn is_royuan_device_kind(kind: &str) -> bool {
    crate::mouse_specs::get_spec_for_device(kind).protocol == "royuan"
}

/// Computes Royuan `CheckSumType.BIT7` header checksum over payload bytes `[0..7]`.
pub fn royuan_bit7_checksum(payload: &[u8; 64]) -> u8 {
    let mut sum = 0u8;
    for &b in &payload[..7] {
        sum = sum.wrapping_add(b);
    }
    0xFFu8.wrapping_sub(sum)
}

/// Builds a 65-byte Feature Report (`[0x00, payload[0..64]]`) with optional `BIT7` checksum at `payload[7]`.
pub fn build_royuan_feature(payload: &[u8; 64], apply_bit7: bool) -> [u8; ROYUAN_REPORT_LEN] {
    let mut p = *payload;
    if apply_bit7 {
        p[7] = royuan_bit7_checksum(&p);
    }
    let mut report = [0u8; ROYUAN_REPORT_LEN];
    report[0] = 0x00;
    report[1..65].copy_from_slice(&p);
    report
}

/// Encodes polling rate (Hz) to Royuan `_RateToNum` code.
pub fn encode_royuan_polling(hz: u16) -> u8 {
    match hz {
        8000..=u16::MAX => 129, // 0x81
        4000..=7999 => 130,     // 0x82
        2000..=3999 => 132,     // 0x84
        1000..=1999 => 1,
        500..=999 => 2,
        250..=499 => 4,
        _ => 8,
    }
}

/// Decodes Royuan `_NumToRate` code to Hz.
pub fn decode_royuan_polling(code: u8) -> u16 {
    match code {
        129 => 8000,
        130 => 4000,
        132 => 2000,
        1 => 1000,
        2 => 500,
        4 => 250,
        8 => 125,
        _ => 1000,
    }
}

/// Builds a 64-byte `FEA_CMD_MOUSE_SET_OPTIONPARAM1` payload setting DPI on the active stage.
pub fn build_royuan_dpi_payload(
    profile: u8,
    active_stage: u8,
    stage_count: u8,
    dpi_stages: &[u16],
) -> [u8; 64] {
    let mut p = [0u8; 64];
    p[0] = CMD_MOUSE_SET_OPT1;
    p[1] = profile;
    p[2] = active_stage.min(7);
    p[3] = stage_count.clamp(1, 8);
    for (i, &dpi) in dpi_stages.iter().take(8).enumerate() {
        let [lo, hi] = dpi.clamp(50, 42_000).to_le_bytes();
        p[8 + i * 2] = lo;
        p[8 + i * 2 + 1] = hi;
        p[24 + i * 2] = lo;
        p[24 + i * 2 + 1] = hi;
    }
    p
}

/// Builds a 64-byte `FEA_CMD_SET_SLEEPTIME` payload with light & deep sleep timeouts in seconds.
pub fn build_royuan_sleep_payload(sleep_secs: u16) -> [u8; 64] {
    let mut p = [0u8; 64];
    p[0] = CMD_SET_SLEEPTIME;
    let light = sleep_secs.clamp(30, 3600);
    let deep = light.saturating_mul(5).min(7200);
    let [lt_lo, lt_hi] = light.to_le_bytes();
    let [dp_lo, dp_hi] = deep.to_le_bytes();
    // time_bt [8..10], time_24 [10..12], deepTime_bt [12..14], deepTime_24 [14..16]
    p[8] = lt_lo;
    p[9] = lt_hi;
    p[10] = lt_lo;
    p[11] = lt_hi;
    p[12] = dp_lo;
    p[13] = dp_hi;
    p[14] = dp_lo;
    p[15] = dp_hi;
    p
}

impl RoyuanHidClient {
    pub fn open_for_device_kind(
        target_kind: &str,
        preferred: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        Self::connect_for_kind(target_kind, preferred)
    }

    pub fn connect_for_kind(
        target_kind: &str,
        preferred: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        if preferred == Some(ConnectionMode::Bluetooth) {
            return Err("Bluetooth mode does not use Royuan USB HID".to_string());
        }
        let spec = crate::mouse_specs::get_spec_for_device(target_kind);
        if spec.protocol != "royuan" {
            return Err(format!("{target_kind} is not a Royuan protocol device"));
        }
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
                .filter(|d| d.vendor_id() == ROYUAN_VID && d.product_id() == pid)
                .collect();
            devs.sort_by_key(|d| {
                let exact = if d.usage_page() == ROYUAN_USAGE_PAGE && d.usage() == ROYUAN_USAGE {
                    0
                } else if d.usage_page() >= 0xFF00 {
                    1
                } else {
                    2
                };
                (exact, d.interface_number(), d.usage())
            });

            for dev_info in devs {
                if dev_info.usage_page() < 0xFF00 {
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
                    return Ok(Self {
                        device,
                        info: RoyuanDeviceInfo {
                            vid: ROYUAN_VID,
                            pid,
                            connection_mode: mode,
                            device_kind: target_kind.to_string(),
                            product_name,
                        },
                    });
                }
            }
        }

        Err(format!("No matching Royuan HID device found for {target_kind}"))
    }

    fn query_feature(&self, payload: &[u8; 64], apply_bit7: bool) -> Result<[u8; 64], String> {
        let report = build_royuan_feature(payload, apply_bit7);
        self.device
            .send_feature_report(&report)
            .map_err(|e| format!("Royuan send_feature_report(0x{:02X}) failed: {e}", payload[0]))?;
        thread::sleep(Duration::from_millis(20));
        let mut resp = [0u8; ROYUAN_REPORT_LEN];
        resp[0] = 0x00;
        let n = self
            .device
            .get_feature_report(&mut resp)
            .map_err(|e| format!("Royuan get_feature_report(0x{:02X}) failed: {e}", payload[0]))?;
        if n < 8 {
            return Err(format!("Royuan short response ({n} bytes)"));
        }
        let mut out = [0u8; 64];
        let start = if n == ROYUAN_REPORT_LEN { 1 } else { 0 };
        let copy_len = (n - start).min(64);
        out[..copy_len].copy_from_slice(&resp[start..start + copy_len]);
        Ok(out)
    }

    fn write_feature(&self, payload: &[u8; 64], apply_bit7: bool) -> Result<(), String> {
        let report = build_royuan_feature(payload, apply_bit7);
        self.device
            .send_feature_report(&report)
            .map_err(|e| format!("Royuan write_feature(0x{:02X}) failed: {e}", payload[0]))?;
        thread::sleep(Duration::from_millis(20));
        Ok(())
    }

    fn read_opt0(&self) -> Result<[u8; 64], String> {
        let mut req = [0u8; 64];
        req[0] = CMD_MOUSE_GET_OPT0;
        self.query_feature(&req, true)
    }

    fn read_opt1(&self, profile: u8) -> Result<[u8; 64], String> {
        let mut req = [0u8; 64];
        req[0] = CMD_MOUSE_GET_OPT1;
        req[1] = profile;
        self.query_feature(&req, true)
    }

    pub fn get_battery(&self) -> Option<(bool, u8)> {
        for cmd in [CMD_GET_BATTERY, CMD_GET_BATTERY_ALT] {
            let mut req = [0u8; 64];
            req[0] = cmd;
            if let Ok(resp) = self.query_feature(&req, true) {
                let pct = resp[1];
                let state = resp[2];
                if pct <= 100 && (pct > 0 || state != 0) {
                    let charging = state == 1 || state == 2;
                    return Some((charging, pct));
                }
            }
        }
        // AJAZZ 8K OLED dock fallback: SET_FEATURE 0xF7 status poll, settle 30ms, GET_FEATURE report 0x05
        let mut poll = [0u8; 64];
        poll[0] = 0xF7;
        if self.write_feature(&poll, false).is_ok() {
            thread::sleep(Duration::from_millis(30));
            let mut resp = [0u8; ROYUAN_REPORT_LEN];
            resp[0] = 0x05;
            if let Ok(n) = self.device.get_feature_report(&mut resp) {
                if let Some(res) = parse_ajazz_f7_battery(&resp[..n]) {
                    return Some(res);
                }
            }
        }
        None
    }

    pub fn get_dpi(&self) -> Option<u16> {
        let opt1 = self.read_opt1(0).ok()?;
        let active = (opt1[2] as usize).min(7);
        let dpi = u16::from_le_bytes([opt1[8 + active * 2], opt1[8 + active * 2 + 1]]);
        if (50..=42_000).contains(&dpi) {
            Some(dpi)
        } else {
            None
        }
    }

    pub fn set_dpi(&self, dpi: u16) -> Result<(), String> {
        let mut payload = self.read_opt1(0).unwrap_or_else(|_| {
            build_royuan_dpi_payload(0, 0, 4, &[400, 800, 1600, 3200])
        });
        payload[0] = CMD_MOUSE_SET_OPT1;
        let active = (payload[2] as usize).min(7);
        if payload[3] == 0 {
            payload[3] = 1;
        }
        let [lo, hi] = dpi.clamp(50, 42_000).to_le_bytes();
        payload[8 + active * 2] = lo;
        payload[8 + active * 2 + 1] = hi;
        payload[24 + active * 2] = lo;
        payload[24 + active * 2 + 1] = hi;
        self.write_feature(&payload, true)
    }

    pub fn get_polling_rate(&self) -> Option<u16> {
        let opt0 = self.read_opt0().ok()?;
        Some(decode_royuan_polling(opt0[9]))
    }

    pub fn set_polling_rate(&self, hz: u16) -> Result<(), String> {
        let mut opt0 = self.read_opt0().unwrap_or([0u8; 64]);
        opt0[0] = CMD_MOUSE_SET_OPT0;
        opt0[9] = encode_royuan_polling(hz);
        self.write_feature(&opt0, true)
    }

    pub fn set_lod(&self, lod_mm: u8) -> Result<(), String> {
        let mut opt0 = self.read_opt0().unwrap_or([0u8; 64]);
        opt0[0] = CMD_MOUSE_SET_OPT0;
        opt0[10] = lod_mm.clamp(1, 2);
        self.write_feature(&opt0, true)
    }

    pub fn set_debounce(&self, ms: u8) -> Result<(), String> {
        let mut req = [0u8; 64];
        req[0] = CMD_SET_DEBOUNCE;
        req[2] = ms.min(30);
        self.write_feature(&req, false)
    }

    pub fn set_sleep_secs(&self, secs: u16) -> Result<(), String> {
        let req = build_royuan_sleep_payload(secs);
        self.write_feature(&req, false)
    }

    /// Enumerates connected Royuan (`VID 0x3151`) mice/receivers, probing `GET_USB_VERSION` (`0x8F`)
    /// -> [`resolve_ajazz_royuan_device_id`] and falling back to unique `product_string` matching.
    pub fn detect_connected_royuan_devices(api: &HidApi) -> Vec<(u16, u16, &'static str, bool)> {
        let mut out = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for dev_info in api.device_list() {
            let vid = dev_info.vendor_id();
            let pid = dev_info.product_id();
            if vid != ROYUAN_VID
                || dev_info.usage_page() != ROYUAN_USAGE_PAGE
                || dev_info.usage() != ROYUAN_USAGE
            {
                continue;
            }
            if !seen.insert(pid) {
                continue;
            }
            let mut resolved: Option<(&'static str, bool)> = None;
            if let Ok(device) = dev_info.open_device(api) {
                let client = Self {
                    device,
                    info: RoyuanDeviceInfo {
                        vid,
                        pid,
                        connection_mode: ConnectionMode::Wireless24G,
                        device_kind: String::new(),
                        product_name: dev_info.product_string().unwrap_or("").to_string(),
                    },
                };
                let mut req = [0u8; 64];
                req[0] = 0x8F;
                if let Ok(resp) = client.query_feature(&req, true) {
                    let dev_id = u16::from_le_bytes([resp[1], resp[2]]);
                    if let Some(kind) = resolve_ajazz_royuan_device_id(dev_id) {
                        let is_wired = crate::mouse_specs::get_spec_for_device(kind)
                            .wired_pids_u16()
                            .contains(&pid);
                        resolved = Some((kind, is_wired));
                    }
                }
            }
            if resolved.is_none() {
                resolved = crate::mouse_specs::find_spec_for_usb_device(
                    vid,
                    pid,
                    dev_info.product_string(),
                );
            }
            if let Some((kind, is_wired)) = resolved {
                out.push((vid, pid, kind, is_wired));
            }
        }
        out
    }
}

/// Disambiguates AJAZZ Royuan / GearHub-V5 shared PIDs (`0x3151:0x4026/0x402D/0x5007/0x5008`)
/// via `GET_USB_VERSION` device ID extracted from `iotdriver.qmk.top`.
pub fn resolve_ajazz_royuan_device_id(device_id: u16) -> Option<&'static str> {
    match device_id {
        1754 => Some("ajazz-aj159-pro"),
        1755 | 2349 => Some("ajazz-aj159-apex"),
        1851 => Some("ajazz-aj179-pro"),
        1852 | 2360 | 2725 => Some("ajazz-aj179-apex"),
        2070 => Some("ajazz-aj139-v2-max"),
        1660 => Some("attack-shark-x3-pro"),
        _ => None,
    }
}

/// Parses AJAZZ 8K OLED dock `0xF7` -> GET_FEATURE report `0x05` battery frame.
/// Windows hidapi keeps report-id `0x05` at byte 0 (`05 00 00 64 01 01 01 02`), so charge is at byte 3.
pub fn parse_ajazz_f7_battery(frame: &[u8]) -> Option<(bool, u8)> {
    let (charge_idx, status_idx) = if frame.first() == Some(&0x05) {
        if frame.len() < 5 || frame[1] != 0x00 {
            return None;
        }
        (3usize, 4usize)
    } else {
        if frame.len() < 4 || frame[0] != 0x00 {
            return None;
        }
        (2usize, 3usize)
    };
    let pct = frame[charge_idx];
    if pct == 0 || pct > 100 {
        return None;
    }
    let charging = frame[status_idx] == 2;
    Some((charging, pct))
}

pub fn probe_battery_for_kind(
    target_kind: &str,
    preferred: Option<ConnectionMode>,
) -> Option<(bool, u8)> {
    let client = RoyuanHidClient::connect_for_kind(target_kind, preferred).ok()?;
    client.get_battery()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn royuan_bit7_checksum_and_feature_framing() {
        let mut p = [0u8; 64];
        p[0] = CMD_MOUSE_GET_OPT0; // 0xD3
        let report = build_royuan_feature(&p, true);
        assert_eq!(report[0], 0x00);
        assert_eq!(report[1], 0xD3);
        assert_eq!(report[8], 0xFFu8.wrapping_sub(0xD3));
    }

    #[test]
    fn royuan_polling_codec_roundtrips_all_rates() {
        for hz in [125u16, 250, 500, 1000, 2000, 4000, 8000] {
            assert_eq!(decode_royuan_polling(encode_royuan_polling(hz)), hz);
        }
    }

    #[test]
    fn royuan_dpi_and_sleep_payloads() {
        let p = build_royuan_dpi_payload(0, 1, 4, &[400, 1600, 3200, 6400]);
        assert_eq!(p[0], CMD_MOUSE_SET_OPT1);
        assert_eq!(p[2], 1);
        assert_eq!(p[3], 4);
        assert_eq!(u16::from_le_bytes([p[10], p[11]]), 1600);
        assert_eq!(u16::from_le_bytes([p[26], p[27]]), 1600);

        let sl = build_royuan_sleep_payload(120);
        assert_eq!(sl[0], CMD_SET_SLEEPTIME);
        assert_eq!(u16::from_le_bytes([sl[8], sl[9]]), 120);
        assert_eq!(u16::from_le_bytes([sl[10], sl[11]]), 120);
        assert_eq!(u16::from_le_bytes([sl[12], sl[13]]), 600);
    }

    #[test]
    fn ajazz_royuan_device_id_and_f7_battery() {
        assert_eq!(resolve_ajazz_royuan_device_id(1754), Some("ajazz-aj159-pro"));
        assert_eq!(resolve_ajazz_royuan_device_id(1755), Some("ajazz-aj159-apex"));
        assert_eq!(resolve_ajazz_royuan_device_id(1851), Some("ajazz-aj179-pro"));
        assert_eq!(resolve_ajazz_royuan_device_id(1852), Some("ajazz-aj179-apex"));
        assert_eq!(resolve_ajazz_royuan_device_id(2070), Some("ajazz-aj139-v2-max"));
        assert_eq!(resolve_ajazz_royuan_device_id(1660), Some("attack-shark-x3-pro"));
        assert_eq!(resolve_ajazz_royuan_device_id(65535), None);
        assert_eq!(
            parse_ajazz_f7_battery(&[0x05, 0x00, 0x00, 0x64, 0x01, 0x01, 0x01, 0x02]),
            Some((false, 100))
        );
        assert_eq!(
            parse_ajazz_f7_battery(&[0x05, 0x00, 0x00, 0x4B, 0x02, 0x01, 0x01, 0x02]),
            Some((true, 75))
        );
    }
}
