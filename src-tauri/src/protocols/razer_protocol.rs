//! OpenRazer 90-byte USB HID Feature Report driver for Razer gaming mice (VID `0x1532`).
//!
//! Protocol specification verified from `openrazer/openrazer` (`driver/razercommon.c`, `razermouse_driver.c`):
//! - 90-byte payload prefixed with Report ID `0x00` (91 bytes total for `send_feature_report` / `get_feature_report`):
//!   - `[0]` status (`0x00` new command, `0x02` success, `0x01` busy, `0x03` failure)
//!   - `[1]` transaction_id (`0x1F` for modern wireless/HyperSpeed/8K, `0x3F` for legacy)
//!   - `[2..4]` remaining_packets (u16 BE)
//!   - `[4]` protocol_type (`0x00`)
//!   - `[5]` data_size
//!   - `[6]` command_class
//!   - `[7]` command_id
//!   - `[8..88]` arguments (80 bytes)
//!   - `[88]` crc = XOR(payload[2..88])
//!   - `[89]` reserved (`0x00`)

use crate::hid_protocol::ConnectionMode;
use hidapi::{HidApi, HidDevice};
use std::thread;
use std::time::Duration;

pub const RAZER_VID: u16 = 0x1532;
const REPORT_LEN: usize = 90;

#[derive(Debug, Clone)]
pub struct RazerDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
}

pub struct RazerHidClient {
    device: HidDevice,
    pub info: RazerDeviceInfo,
    transaction_id: u8,
}

pub fn is_razer_device_kind(kind: &str) -> bool {
    crate::mouse_specs::get_spec_for_device(kind).protocol == "razer"
}

/// Computes OpenRazer XOR checksum over payload bytes `[2..88]`.
pub fn razer_crc(payload: &[u8; REPORT_LEN]) -> u8 {
    let mut crc = 0u8;
    for &b in &payload[2..88] {
        crc ^= b;
    }
    crc
}

/// Builds a 90-byte OpenRazer command payload.
pub fn build_razer_report(
    transaction_id: u8,
    command_class: u8,
    command_id: u8,
    data_size: u8,
    args: &[u8],
) -> [u8; REPORT_LEN] {
    let mut buf = [0u8; REPORT_LEN];
    buf[0] = 0x00; // status: new command
    buf[1] = transaction_id;
    buf[5] = data_size;
    buf[6] = command_class;
    buf[7] = command_id;
    let copy_len = args.len().min(80);
    buf[8..8 + copy_len].copy_from_slice(&args[..copy_len]);
    buf[88] = razer_crc(&buf);
    buf
}

/// Converts raw Razer battery byte (`0..=255`) to percentage (`0..=100`).
pub fn razer_raw_battery_to_percent(raw: u8) -> u8 {
    (((raw as u16) * 100 + 127) / 255).min(100) as u8
}

/// Encodes polling rate (Hz) to Razer standard byte (`1000->1, 500->2, 125->8`).
pub fn razer_encode_polling_rate(hz: u16) -> u8 {
    match hz {
        1000..=u16::MAX => 0x01,
        500..=999 => 0x02,
        250..=499 => 0x04,
        _ => 0x08,
    }
}

/// Decodes Razer standard polling rate byte to Hz.
pub fn razer_decode_polling_rate(code: u8) -> u16 {
    match code {
        0x01 => 1000,
        0x02 => 500,
        0x04 => 250,
        0x08 => 125,
        _ => 1000,
    }
}

impl RazerHidClient {
    pub fn connect_for_kind(
        target_kind: &str,
        preferred: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        if preferred == Some(ConnectionMode::Bluetooth) {
            return Err("Bluetooth mode does not use Razer USB HID".to_string());
        }
        let spec = crate::mouse_specs::get_spec_for_device(target_kind);
        if spec.protocol != "razer" {
            return Err(format!("{target_kind} is not a Razer protocol device"));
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
                .filter(|d| d.vendor_id() == RAZER_VID && d.product_id() == pid)
                .collect();
            devs.sort_by_key(|d| (if d.interface_number() == 0 { 0 } else { 1 }, d.interface_number()));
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
                        info: RazerDeviceInfo {
                            vid: RAZER_VID,
                            pid,
                            connection_mode: mode,
                            device_kind: target_kind.to_string(),
                            product_name,
                        },
                        transaction_id: 0x1F,
                    };
                    // Probe with transaction_id 0x1F then fallback 0x3F
                    if client.get_dpi().is_some() || client.get_battery().is_some() {
                        return Ok(client);
                    }
                    client.transaction_id = 0x3F;
                    if client.get_dpi().is_some() || client.get_battery().is_some() {
                        return Ok(client);
                    }
                }
            }
        }
        Err(format!("No Razer USB HID device found for {target_kind}"))
    }

    fn send_feature_command(&self, payload: &[u8; REPORT_LEN]) -> Option<[u8; REPORT_LEN]> {
        let mut out = [0u8; REPORT_LEN + 1];
        out[0] = 0x00; // Report ID 0
        out[1..].copy_from_slice(payload);
        self.device.send_feature_report(&out).ok()?;
        thread::sleep(Duration::from_millis(8));
        let mut resp = [0u8; REPORT_LEN + 1];
        resp[0] = 0x00;
        let n = self.device.get_feature_report(&mut resp).ok()?;
        if n < REPORT_LEN {
            return None;
        }
        let mut body = [0u8; REPORT_LEN];
        let offset = if n == REPORT_LEN + 1 { 1 } else { 0 };
        body.copy_from_slice(&resp[offset..offset + REPORT_LEN]);
        if body[0] == 0x02 {
            Some(body)
        } else {
            None
        }
    }

    /// Reads `(is_charging, battery_percent)` via OpenRazer `0x07/0x80` & `0x07/0x84`.
    pub fn get_battery(&self) -> Option<(bool, u8)> {
        let batt_req = build_razer_report(self.transaction_id, 0x07, 0x80, 0x02, &[]);
        let batt_resp = self.send_feature_command(&batt_req)?;
        let pct = razer_raw_battery_to_percent(batt_resp[9]);

        let chg_req = build_razer_report(self.transaction_id, 0x07, 0x84, 0x02, &[]);
        let is_charging = self
            .send_feature_command(&chg_req)
            .map(|r| r[9] != 0)
            .unwrap_or(false);
        Some((is_charging, pct))
    }

    /// Reads active `(dpi_x, dpi_y)` via OpenRazer `0x04/0x85`.
    pub fn get_dpi(&self) -> Option<(u16, u16)> {
        let req = build_razer_report(self.transaction_id, 0x04, 0x85, 0x07, &[0x01]);
        let resp = self.send_feature_command(&req)?;
        let x = u16::from_be_bytes([resp[9], resp[10]]);
        let y = u16::from_be_bytes([resp[11], resp[12]]);
        if x >= 100 && x <= 45000 {
            Some((x, if y >= 100 { y } else { x }))
        } else {
            None
        }
    }

    /// Sets active `(dpi_x, dpi_y)` via OpenRazer `0x04/0x05`.
    pub fn set_dpi(&self, dpi_x: u16, dpi_y: u16) -> Result<(), String> {
        let mut args = [0u8; 7];
        args[0] = 0x01; // variable storage
        args[1..3].copy_from_slice(&dpi_x.to_be_bytes());
        args[3..5].copy_from_slice(&dpi_y.to_be_bytes());
        let req = build_razer_report(self.transaction_id, 0x04, 0x05, 0x07, &args);
        self.send_feature_command(&req)
            .map(|_| ())
            .ok_or_else(|| "Razer set_dpi command rejected".to_string())
    }

    /// Reads polling rate (Hz) via OpenRazer `0x00/0x85`.
    pub fn get_polling_rate(&self) -> Option<u16> {
        let req = build_razer_report(self.transaction_id, 0x00, 0x85, 0x01, &[]);
        let resp = self.send_feature_command(&req)?;
        Some(razer_decode_polling_rate(resp[8]))
    }

    /// Sets polling rate (Hz) via OpenRazer `0x00/0x05`.
    pub fn set_polling_rate(&self, hz: u16) -> Result<(), String> {
        let code = razer_encode_polling_rate(hz);
        let req = build_razer_report(self.transaction_id, 0x00, 0x05, 0x01, &[code]);
        self.send_feature_command(&req)
            .map(|_| ())
            .ok_or_else(|| "Razer set_polling_rate command rejected".to_string())
    }

    /// Sets wireless idle sleep time in seconds via OpenRazer `0x07/0x03`.
    pub fn set_idle_time_sec(&self, secs: u16) -> Result<(), String> {
        let clamped = secs.clamp(60, 900);
        let req = build_razer_report(self.transaction_id, 0x07, 0x03, 0x02, &clamped.to_be_bytes());
        self.send_feature_command(&req)
            .map(|_| ())
            .ok_or_else(|| "Razer set_idle_time command rejected".to_string())
    }

    pub fn probe_battery_for_kind(
        device_kind: &str,
    ) -> Option<(bool, u8, ConnectionMode, Option<u16>)> {
        let client = Self::connect_for_kind(device_kind, None).ok()?;
        let (is_charging, pct) = client.get_battery()?;
        Some((is_charging, pct, client.info.connection_mode, None))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn razer_report_crc_and_scaling_are_valid() {
        let r = build_razer_report(0x1F, 0x07, 0x80, 0x02, &[]);
        assert_eq!(r[1], 0x1F);
        assert_eq!(r[5], 0x02);
        assert_eq!(r[6], 0x07);
        assert_eq!(r[7], 0x80);
        assert_eq!(r[88], 0x02 ^ 0x07 ^ 0x80);
        assert_eq!(razer_raw_battery_to_percent(0), 0);
        assert_eq!(razer_raw_battery_to_percent(128), 50);
        assert_eq!(razer_raw_battery_to_percent(255), 100);
        assert_eq!(razer_decode_polling_rate(razer_encode_polling_rate(1000)), 1000);
        assert_eq!(razer_decode_polling_rate(razer_encode_polling_rate(500)), 500);
        assert_eq!(razer_decode_polling_rate(razer_encode_polling_rate(125)), 125);
    }
}
