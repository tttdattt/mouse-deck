//! SONY INZONE Mouse-A (`MSE-G500` / `YY2991`) 64-byte USB HID protocol driver.
//!
//! Primary-source wire specification extracted directly from Sony's official
//! `INZONE Hub for Web` (`https://inzone-hub-for-web.sony.net/static/js/main.b792e1a8.js`)
//! and cross-checked with hardware-verified OSS (`HAK5t0n/inzone-mac`, `HeyOkay/HaloBattery`,
//! `patyhank/linzone-hub`):
//! - Vendor ID: `0x054C` (1356 — Sony Corporation)
//! - Wired USB-C PID: `0x0FAE` (4014, `HDX2991`) — IF2 Usage Page `0xFF00`, Usage `0x0001`
//! - Wireless 8K Dongle PID: `0x0FAF` (4015, `HDX2991Dongle`) — IF2 Usage Page `0xFF90`, Usage `0xFF00`
//! - Bootloader PIDs (excluded): `0x0FB1` (mouse), `0x0FB2` (dongle)
//! - Both Standard Black (`mouseColorSku = 0`) and Fnatic Edition Orange (`mouseColorSku = 1`)
//!   share the exact same VID/PID and are differentiated via `GET 0xA0 0x00` (`deviceInformation`).
//! - Frame format (64-byte report, no Report ID; 65 bytes with leading `0x00` on Windows `hidapi`):
//!   `[cmd, index, packet ((profile << 4) | sub_packet), length, data...]` (no checksum).

use crate::hid_protocol::ConnectionMode;
use hidapi::{HidApi, HidDevice};
use std::thread;
use std::time::Duration;

pub const SONY_VID: u16 = 0x054C;
pub const INZONE_MOUSE_A_WIRED_PID: u16 = 0x0FAE;
pub const INZONE_MOUSE_A_DONGLE_PID: u16 = 0x0FAF;

pub const INZONE_WIRED_USAGE_PAGE: u16 = 0xFF00;
pub const INZONE_WIRED_USAGE: u16 = 0x0001;
pub const INZONE_DONGLE_USAGE_PAGE: u16 = 0xFF90;
pub const INZONE_DONGLE_USAGE: u16 = 0xFF00;

pub const INZONE_REPORT_LEN: usize = 65; // Report ID 0x00 + 64-byte payload

pub const CMD_SET: u8 = 0x20;
pub const CMD_NOTIFICATION: u8 = 0x99;
pub const CMD_GET: u8 = 0xA0;

// GET (0xA0) indices
pub const GET_DEVICE_INFO: u8 = 0x00;
pub const GET_PROFILE_ENABLE: u8 = 0x01;
pub const GET_WIRELESS_STATUS: u8 = 0x03;
pub const GET_BATTERY_INFO: u8 = 0x04;
pub const GET_PROFILE_FUNCTION: u8 = 0x05;
pub const GET_CHARGE_STATUS: u8 = 0x09;

// SET (0x20) indices
pub const SET_PROFILE_NUMBER: u8 = 0x00;
pub const SET_LOD_LEVEL: u8 = 0x03;
pub const SET_LED_LIGHTING: u8 = 0x05;
pub const SET_SENSOR_SNAP: u8 = 0x06;
pub const SET_DPI_LEVEL: u8 = 0x07;
pub const SET_MOTION_SYNC: u8 = 0x08;
pub const SET_REPORT_RATE: u8 = 0x10;
pub const SET_SAVE_TO_PROFILE: u8 = 0x50;

// Status & enum values
pub const WIRELESS_CONNECTED: u8 = 0xCC;
pub const WIRELESS_DISCONNECTED: u8 = 0xDD;
pub const ACK_OK_LO: u8 = 0xEC;
pub const ACK_OK_HI: u8 = 0xAC;

pub const COLOR_SKU_BLACK: u8 = 0;
pub const COLOR_SKU_ORANGE_FNATIC: u8 = 1;

#[derive(Debug, Clone)]
pub struct InzoneDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InzoneFirmwareInfo {
    pub pid: u16,
    pub vid: u16,
    pub mouse_fw: [u8; 4],
    pub usb_dongle_fw: [u8; 4],
    pub rf_dongle_fw: [u8; 4],
    pub current_profile: u8,
    pub mouse_color_sku: u8,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InzoneProfileFunction {
    pub report_rate_code: u8,
    pub polling_hz: u16,
    pub angle_snap: bool,
    pub lod_code: u8,
    pub dpi: u16,
    pub motion_sync: bool,
    pub led_alpha: u8,
    pub led_rgb: [u8; 3],
}

pub struct InzoneHidClient {
    device: HidDevice,
    pub info: InzoneDeviceInfo,
}

pub fn is_inzone_device_kind(kind: &str) -> bool {
    crate::mouse_specs::get_spec_for_device(kind).protocol == "inzone"
}

/// Builds a 65-byte Windows `hidapi` Output Report (`[0x00, cmd, index, packet, len, data...]`).
pub fn build_inzone_report(
    cmd: u8,
    index: u8,
    profile: u8,
    sub_packet: u8,
    data: &[u8],
) -> [u8; INZONE_REPORT_LEN] {
    let mut buf = [0u8; INZONE_REPORT_LEN];
    buf[0] = 0x00; // Report ID 0 (no report ID on wire)
    buf[1] = cmd;
    buf[2] = index;
    buf[3] = ((profile & 0x0F) << 4) | (sub_packet & 0x0F);
    let len = data.len().min(60);
    buf[4] = len as u8;
    buf[5..5 + len].copy_from_slice(&data[..len]);
    buf
}

/// Maps discrete 4-step Sony INZONE battery level (`0=low, 1=moderate, 2=good, 3=high`)
/// to approximate percentage (`15 / 40 / 65 / 90`), matching Sony INZONE Hub & HaloBattery.
pub fn decode_battery_step(step: u8) -> Option<u8> {
    match step {
        0 => Some(15),
        1 => Some(40),
        2 => Some(65),
        3 => Some(90),
        _ => None,
    }
}

/// Encodes DPI (`100..=30000`, step `50`) to INZONE 16-bit LE code (`dpi / 50 - 1`).
pub fn encode_inzone_dpi(dpi: u16) -> [u8; 2] {
    let clamped = dpi.clamp(100, 30_000);
    let snapped = ((clamped + 25) / 50) * 50;
    let code = (snapped / 50).saturating_sub(1);
    code.to_le_bytes()
}

/// Decodes INZONE 16-bit LE DPI code (`50 * (code + 1)`), validating `100..=30000`.
pub fn decode_inzone_dpi(lo: u8, hi: u8) -> Option<u16> {
    let raw = u16::from_le_bytes([lo, hi]);
    let dpi = raw.checked_add(1)?.checked_mul(50)?;
    if (100..=30_000).contains(&dpi) {
        Some(dpi)
    } else {
        None
    }
}

/// Encodes polling rate (Hz) to Sony INZONE code (`0=500, 1=1000, 2=2000, 3=4000, 4=8000`).
pub fn encode_inzone_polling(hz: u16) -> u8 {
    match hz {
        8000..=u16::MAX => 4,
        4000..=7999 => 3,
        2000..=3999 => 2,
        1000..=1999 => 1,
        _ => 0,
    }
}

/// Decodes Sony INZONE polling rate code to Hz.
pub fn decode_inzone_polling(code: u8) -> Option<u16> {
    match code {
        0 => Some(500),
        1 => Some(1000),
        2 => Some(2000),
        3 => Some(4000),
        4 => Some(8000),
        _ => None,
    }
}

/// Encodes LOD in mm (`0.7mm -> 0`, `1mm -> 1`, `2mm -> 2`).
pub fn encode_inzone_lod(lod_mm: f32) -> u8 {
    if lod_mm <= 0.85 {
        0 // short (0.7mm)
    } else if lod_mm <= 1.5 {
        1 // middle (1mm)
    } else {
        2 // long (2mm)
    }
}

/// Decodes Sony INZONE LOD code (`0..=2`) to display string.
pub fn decode_inzone_lod(code: u8) -> Option<&'static str> {
    match code {
        0 => Some("0.7mm"),
        1 => Some("1mm"),
        2 => Some("2mm"),
        _ => None,
    }
}

/// Maps `mouseColorSku` from `GET 0xA0 0x00` to MOUSE DECK color/edition ID.
pub fn color_sku_to_edition_id(sku: u8) -> &'static str {
    match sku {
        COLOR_SKU_ORANGE_FNATIC => "fnatic-edition",
        _ => "black",
    }
}

/// Parses 64-byte payload of `GET 0xA0 0x00` (`deviceInformation`, 18 data bytes).
pub fn parse_device_info(payload: &[u8]) -> Option<InzoneFirmwareInfo> {
    if payload.len() < 22 || payload[0] != CMD_GET || payload[1] != GET_DEVICE_INFO || payload[3] < 18
    {
        return None;
    }
    let d = &payload[4..22];
    let current_profile = d[16];
    let mouse_color_sku = d[17];
    if !(1..=4).contains(&current_profile) || mouse_color_sku > 1 {
        return None;
    }
    Some(InzoneFirmwareInfo {
        pid: u16::from_le_bytes([d[0], d[1]]),
        vid: u16::from_le_bytes([d[2], d[3]]),
        mouse_fw: [d[4], d[5], d[6], d[7]],
        usb_dongle_fw: [d[8], d[9], d[10], d[11]],
        rf_dongle_fw: [d[12], d[13], d[14], d[15]],
        current_profile,
        mouse_color_sku,
    })
}

/// Parses 64-byte payload of `GET 0xA0 0x05` (`profileFunction`, 10 data bytes).
pub fn parse_profile_function(payload: &[u8]) -> Option<InzoneProfileFunction> {
    if payload.len() < 14
        || payload[0] != CMD_GET
        || payload[1] != GET_PROFILE_FUNCTION
        || payload[3] < 10
    {
        return None;
    }
    let d = &payload[4..14];
    let report_rate_code = d[0];
    let polling_hz = decode_inzone_polling(report_rate_code)?;
    let angle_snap = d[1] != 0;
    let lod_code = d[2];
    decode_inzone_lod(lod_code)?;
    let dpi = decode_inzone_dpi(d[3], d[4])?;
    let motion_sync = d[5] != 0;
    let led_alpha = d[6];
    let led_rgb = [d[7], d[8], d[9]];
    Some(InzoneProfileFunction {
        report_rate_code,
        polling_hz,
        angle_snap,
        lod_code,
        dpi,
        motion_sync,
        led_alpha,
        led_rgb,
    })
}

/// Serializes `InzoneProfileFunction` into the 10-byte `saveToProfile` sub-packet 0 payload.
pub fn build_save_profile_function_data(pf: &InzoneProfileFunction) -> [u8; 10] {
    let [dpi_lo, dpi_hi] = encode_inzone_dpi(pf.dpi);
    [
        pf.report_rate_code.min(4),
        u8::from(pf.angle_snap),
        pf.lod_code.min(2),
        dpi_lo,
        dpi_hi,
        u8::from(pf.motion_sync),
        pf.led_alpha.min(100),
        pf.led_rgb[0],
        pf.led_rgb[1],
        pf.led_rgb[2],
    ]
}

/// Checks whether a SET response payload carries Sony's `0xACEC` (`EC AC`) OK status.
pub fn is_inzone_ack_ok(payload: &[u8], expected_index: u8) -> bool {
    payload.len() >= 6
        && payload[0] == CMD_SET
        && payload[1] == expected_index
        && payload[4] == ACK_OK_LO
        && payload[5] == ACK_OK_HI
}

impl InzoneHidClient {
    /// Connects to a SONY INZONE Mouse-A over USB-C wired (`0x0FAE`, `0xFF00:0x0001`)
    /// or 2.4 GHz 8K dongle (`0x0FAF`, `0xFF90:0xFF00`).
    pub fn connect_for_kind(
        device_kind: &str,
        preferred_mode: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        let api = HidApi::new().map_err(|e| format!("HidApi::new failed: {e}"))?;
        let spec = crate::mouse_specs::get_spec_for_device(device_kind);
        let vid = spec.vendor_id_u16().unwrap_or(SONY_VID);
        let wired_pids = spec.wired_pids_u16();
        let wireless_pids = spec.wireless_pids_u16();

        let try_modes: [ConnectionMode; 2] = match preferred_mode {
            Some(ConnectionMode::Wired) => [ConnectionMode::Wired, ConnectionMode::Wireless24G],
            Some(ConnectionMode::Wireless24G) => {
                [ConnectionMode::Wireless24G, ConnectionMode::Wired]
            }
            _ => [ConnectionMode::Wired, ConnectionMode::Wireless24G],
        };

        for mode in try_modes {
            let (pids, target_page, target_usage) = if mode == ConnectionMode::Wired {
                (&wired_pids, INZONE_WIRED_USAGE_PAGE, INZONE_WIRED_USAGE)
            } else {
                (&wireless_pids, INZONE_DONGLE_USAGE_PAGE, INZONE_DONGLE_USAGE)
            };

            for dev_info in api.device_list() {
                if dev_info.vendor_id() != vid || !pids.contains(&dev_info.product_id()) {
                    continue;
                }
                let page_match = dev_info.usage_page() == target_page
                    && (dev_info.usage() == target_usage || dev_info.usage() == 0);
                let fallback_vendor_page =
                    dev_info.usage_page() >= 0xFF00 && dev_info.interface_number() == 2;
                if !page_match && !fallback_vendor_page {
                    continue;
                }
                if let Ok(device) = dev_info.open_device(&api) {
                    let product_name = dev_info
                        .product_string()
                        .unwrap_or("INZONE Mouse-A")
                        .to_string();
                    return Ok(Self {
                        device,
                        info: InzoneDeviceInfo {
                            vid,
                            pid: dev_info.product_id(),
                            connection_mode: mode,
                            device_kind: device_kind.to_string(),
                            product_name,
                        },
                    });
                }
            }
        }

        Err(format!(
            "SONY INZONE HID interface not found for {device_kind} (VID 0x{vid:04X})"
        ))
    }

    fn exchange(
        &self,
        cmd: u8,
        index: u8,
        profile: u8,
        sub_packet: u8,
        data: &[u8],
    ) -> Option<[u8; 64]> {
        let report = build_inzone_report(cmd, index, profile, sub_packet, data);
        if self.device.write(&report).is_err() {
            return None;
        }
        // Official INZONE Hub for Web uses 40ms pacing for mouse packets.
        thread::sleep(Duration::from_millis(25));
        let mut buf = [0u8; 65];
        for _ in 0..6 {
            let n = self.device.read_timeout(&mut buf, 120).ok()?;
            if n == 0 {
                return None;
            }
            let slice = if n == 65 && buf[0] == 0x00 {
                &buf[1..65]
            } else if n >= 64 {
                &buf[0..64]
            } else {
                continue;
            };
            if slice[0] == cmd && slice[1] == index {
                let mut out = [0u8; 64];
                out.copy_from_slice(slice);
                return Some(out);
            }
        }
        None
    }

    pub fn get_device_info(&self) -> Option<InzoneFirmwareInfo> {
        let resp = self.exchange(CMD_GET, GET_DEVICE_INFO, 0, 0, &[])?;
        parse_device_info(&resp)
    }

    pub fn is_wireless_mouse_connected(&self) -> bool {
        if self.info.connection_mode == ConnectionMode::Wired {
            return true;
        }
        self.exchange(CMD_GET, GET_WIRELESS_STATUS, 0, 0, &[])
            .map(|r| r[3] >= 1 && r[4] == WIRELESS_CONNECTED)
            .unwrap_or(false)
    }

    /// Reads `(is_charging, battery_percent)` via `GET 0x04` (4-step) and `GET 0x09` (charge).
    pub fn get_battery(&self) -> Option<(bool, u8)> {
        if self.info.connection_mode == ConnectionMode::Wireless24G
            && !self.is_wireless_mouse_connected()
        {
            return None;
        }
        let bat_resp = self.exchange(CMD_GET, GET_BATTERY_INFO, 0, 0, &[])?;
        if bat_resp[3] < 1 {
            return None;
        }
        let pct = decode_battery_step(bat_resp[4])?;
        let is_charging = self
            .exchange(CMD_GET, GET_CHARGE_STATUS, 0, 0, &[])
            .map(|r| r[3] >= 1 && r[4] == 1)
            .unwrap_or(false);
        Some((is_charging, pct))
    }

    pub fn get_profile_function(&self, profile: u8) -> Option<InzoneProfileFunction> {
        let p = profile.clamp(1, 4);
        let resp = self.exchange(CMD_GET, GET_PROFILE_FUNCTION, p, 0, &[])?;
        parse_profile_function(&resp)
    }

    pub fn set_dpi(&self, profile: u8, dpi: u16) -> Result<(), String> {
        let data = encode_inzone_dpi(dpi);
        let resp = self
            .exchange(CMD_SET, SET_DPI_LEVEL, profile.clamp(1, 4), 0, &data)
            .ok_or_else(|| "INZONE set_dpi no response".to_string())?;
        if is_inzone_ack_ok(&resp, SET_DPI_LEVEL) {
            Ok(())
        } else {
            Err("INZONE set_dpi rejected".to_string())
        }
    }

    pub fn set_polling_rate(&self, profile: u8, hz: u16) -> Result<(), String> {
        let code = encode_inzone_polling(hz);
        let resp = self
            .exchange(CMD_SET, SET_REPORT_RATE, profile.clamp(1, 4), 0, &[code])
            .ok_or_else(|| "INZONE set_polling_rate no response".to_string())?;
        if is_inzone_ack_ok(&resp, SET_REPORT_RATE) {
            Ok(())
        } else {
            Err("INZONE set_polling_rate rejected".to_string())
        }
    }

    pub fn set_lod(&self, profile: u8, lod_mm: f32) -> Result<(), String> {
        let code = encode_inzone_lod(lod_mm);
        let resp = self
            .exchange(CMD_SET, SET_LOD_LEVEL, profile.clamp(1, 4), 0, &[code])
            .ok_or_else(|| "INZONE set_lod no response".to_string())?;
        if is_inzone_ack_ok(&resp, SET_LOD_LEVEL) {
            Ok(())
        } else {
            Err("INZONE set_lod rejected".to_string())
        }
    }

    pub fn set_motion_sync(&self, profile: u8, enabled: bool) -> Result<(), String> {
        let resp = self
            .exchange(
                CMD_SET,
                SET_MOTION_SYNC,
                profile.clamp(1, 4),
                0,
                &[u8::from(enabled)],
            )
            .ok_or_else(|| "INZONE set_motion_sync no response".to_string())?;
        if is_inzone_ack_ok(&resp, SET_MOTION_SYNC) {
            Ok(())
        } else {
            Err("INZONE set_motion_sync rejected".to_string())
        }
    }

    pub fn set_angle_snap(&self, profile: u8, enabled: bool) -> Result<(), String> {
        let resp = self
            .exchange(
                CMD_SET,
                SET_SENSOR_SNAP,
                profile.clamp(1, 4),
                0,
                &[u8::from(enabled)],
            )
            .ok_or_else(|| "INZONE set_angle_snap no response".to_string())?;
        if is_inzone_ack_ok(&resp, SET_SENSOR_SNAP) {
            Ok(())
        } else {
            Err("INZONE set_angle_snap rejected".to_string())
        }
    }

    /// Commits profile function settings to onboard flash (`SET 0x50` sub-packet 0).
    pub fn save_profile_function(
        &self,
        profile: u8,
        pf: &InzoneProfileFunction,
    ) -> Result<(), String> {
        let data = build_save_profile_function_data(pf);
        let resp = self
            .exchange(CMD_SET, SET_SAVE_TO_PROFILE, profile.clamp(1, 4), 0, &data)
            .ok_or_else(|| "INZONE save_profile_function no response".to_string())?;
        if is_inzone_ack_ok(&resp, SET_SAVE_TO_PROFILE) {
            Ok(())
        } else {
            Err("INZONE save_profile_function rejected".to_string())
        }
    }

    pub fn probe_battery_for_kind(
        device_kind: &str,
    ) -> Option<(bool, u8, ConnectionMode, Option<u16>)> {
        let client = Self::connect_for_kind(device_kind, None).ok()?;
        let mode = client.info.connection_mode;
        let (chg, pct) = client.get_battery()?;
        Some((chg, pct, mode, None))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inzone_report_framing_matches_webhid_spec() {
        let rep = build_inzone_report(CMD_GET, GET_PROFILE_FUNCTION, 2, 0, &[]);
        assert_eq!(rep.len(), INZONE_REPORT_LEN);
        assert_eq!(rep[0], 0x00); // hidapi Report ID 0
        assert_eq!(rep[1], 0xA0); // GET
        assert_eq!(rep[2], 0x05); // profileFunction
        assert_eq!(rep[3], 0x20); // profile 2 in high nibble, sub-packet 0
        assert_eq!(rep[4], 0x00); // length 0

        let set_dpi = build_inzone_report(CMD_SET, SET_DPI_LEVEL, 1, 0, &encode_inzone_dpi(1600));
        assert_eq!(set_dpi[1], 0x20);
        assert_eq!(set_dpi[2], 0x07);
        assert_eq!(set_dpi[3], 0x10);
        assert_eq!(set_dpi[4], 2);
        // 1600 / 50 - 1 = 31 = 0x001F
        assert_eq!(set_dpi[5], 0x1F);
        assert_eq!(set_dpi[6], 0x00);
    }

    #[test]
    fn inzone_dpi_polling_lod_battery_codecs_roundtrip() {
        for dpi in [100u16, 400, 800, 1600, 3200, 10000, 30000] {
            let [lo, hi] = encode_inzone_dpi(dpi);
            assert_eq!(decode_inzone_dpi(lo, hi), Some(dpi));
        }
        assert_eq!(decode_inzone_dpi(0, 0), None); // 50 DPI is below 100 DPI min

        for (hz, code) in [(500, 0), (1000, 1), (2000, 2), (4000, 3), (8000, 4)] {
            assert_eq!(encode_inzone_polling(hz), code);
            assert_eq!(decode_inzone_polling(code), Some(hz));
        }
        assert_eq!(decode_inzone_polling(5), None);

        assert_eq!(encode_inzone_lod(0.7), 0);
        assert_eq!(encode_inzone_lod(1.0), 1);
        assert_eq!(encode_inzone_lod(2.0), 2);
        assert_eq!(decode_inzone_lod(0), Some("0.7mm"));
        assert_eq!(decode_inzone_lod(1), Some("1mm"));
        assert_eq!(decode_inzone_lod(2), Some("2mm"));
        assert_eq!(decode_inzone_lod(3), None);

        assert_eq!(decode_battery_step(0), Some(15));
        assert_eq!(decode_battery_step(1), Some(40));
        assert_eq!(decode_battery_step(2), Some(65));
        assert_eq!(decode_battery_step(3), Some(90));
        assert_eq!(decode_battery_step(4), None);
    }

    #[test]
    fn inzone_device_info_parses_black_and_fnatic_edition_sku() {
        let mut payload = [0u8; 64];
        payload[0] = CMD_GET;
        payload[1] = GET_DEVICE_INFO;
        payload[3] = 18;
        // PID 0x0FAF LE, VID 0x054C LE
        payload[4] = 0xAF;
        payload[5] = 0x0F;
        payload[6] = 0x4C;
        payload[7] = 0x05;
        // mouse FW 1.1.12.0 -> 00 12 01 01
        payload[8..12].copy_from_slice(&[0x00, 0x12, 0x01, 0x01]);
        payload[20] = 1; // currentProfile = 1
        payload[21] = COLOR_SKU_ORANGE_FNATIC; // Fnatic Edition Orange

        let info = parse_device_info(&payload).expect("valid device info");
        assert_eq!(info.vid, SONY_VID);
        assert_eq!(info.pid, INZONE_MOUSE_A_DONGLE_PID);
        assert_eq!(info.current_profile, 1);
        assert_eq!(info.mouse_color_sku, COLOR_SKU_ORANGE_FNATIC);
        assert_eq!(
            color_sku_to_edition_id(info.mouse_color_sku),
            "fnatic-edition"
        );
        assert_eq!(color_sku_to_edition_id(COLOR_SKU_BLACK), "black");
    }

    #[test]
    fn inzone_profile_function_roundtrip_and_ack_validation() {
        let pf = InzoneProfileFunction {
            report_rate_code: 4, // 8000 Hz
            polling_hz: 8000,
            angle_snap: true,
            lod_code: 0, // 0.7 mm
            dpi: 1600,
            motion_sync: true,
            led_alpha: 100,
            led_rgb: [255, 89, 0],
        };
        let saved = build_save_profile_function_data(&pf);
        let mut resp = [0u8; 64];
        resp[0] = CMD_GET;
        resp[1] = GET_PROFILE_FUNCTION;
        resp[2] = 0x10;
        resp[3] = 10;
        resp[4..14].copy_from_slice(&saved);

        let parsed = parse_profile_function(&resp).expect("valid profile function");
        assert_eq!(parsed, pf);

        let mut ack = [0u8; 64];
        ack[0] = CMD_SET;
        ack[1] = SET_SAVE_TO_PROFILE;
        ack[3] = 3;
        ack[4] = ACK_OK_LO;
        ack[5] = ACK_OK_HI;
        assert!(is_inzone_ack_ok(&ack, SET_SAVE_TO_PROFILE));
        ack[5] = 0xFA;
        assert!(!is_inzone_ack_ok(&ack, SET_SAVE_TO_PROFILE));
    }

    #[test]
    fn inzone_spec_resolves_wired_and_dongle_pids_without_collision() {
        let spec = crate::mouse_specs::get_spec_for_device("sony-inzone-mouse-a");
        assert_eq!(spec.brand_name(), "SONY INZONE");
        assert_eq!(spec.protocol, "inzone");
        assert_eq!(spec.support_level, "full_hid");
        assert_eq!(spec.vendor_id_u16(), Some(SONY_VID));
        assert!(spec.wired_pids_u16().contains(&INZONE_MOUSE_A_WIRED_PID));
        assert!(spec.wireless_pids_u16().contains(&INZONE_MOUSE_A_DONGLE_PID));
        assert!(is_inzone_device_kind("sony-inzone-mouse-a"));
    }
}
