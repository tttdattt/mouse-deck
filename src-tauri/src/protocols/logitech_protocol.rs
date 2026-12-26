//! Logitech HID++ 2.0 driver for Logitech G gaming mice (VID `0x046D`).
//!
//! Protocol specification verified from `libratbag` & `pwr-Solaar/Solaar`:
//! - HID++ 2.0 Short Report (`0x10`, 7 bytes) and Long Report (`0x11`, 20 bytes) on usage page `0xFF00`.
//! - `device_index`: `0xFF` for direct USB wired mice, `0x01` for LIGHTSPEED receiver paired mouse.
//! - Feature discovery via `IRoot (0x0000)` function `0`:
//!   - `0x1004` UnifiedBattery (battery %, charging state)
//!   - `0x1000` BatteryStatus (legacy battery %, charging state)
//!   - `0x2201` AdjustableDpi (get/set DPI)
//!   - `0x8060` ReportRate / `0x8061` ExtendedAdjustableReportRate (get/set polling rate)

use crate::hid_protocol::ConnectionMode;
use hidapi::{HidApi, HidDevice};

pub const LOGITECH_VID: u16 = 0x046D;
const HIDPP_SHORT_ID: u8 = 0x10;
const HIDPP_LONG_ID: u8 = 0x11;
const HIDPP_LONG_LEN: usize = 20;
const SW_ID: u8 = 0x0A;

pub const FEAT_DEVICE_NAME_TYPE: u16 = 0x0005;
pub const FEAT_UNIFIED_BATTERY: u16 = 0x1004;
pub const FEAT_BATTERY_STATUS: u16 = 0x1000;
pub const FEAT_ADJUSTABLE_DPI: u16 = 0x2201;
pub const FEAT_REPORT_RATE: u16 = 0x8060;
pub const FEAT_EXTENDED_REPORT_RATE: u16 = 0x8061;

/// Shared Logitech LIGHTSPEED receiver PIDs that pair with multiple mouse models.
pub const LOGITECH_SHARED_RECEIVER_PIDS: &[u16] = &[0xC53F, 0xC547, 0xC539];
/// Shared Logitech G wired USB-C PID (`0x046D:0xC09B`, GPX2 / GPX2 DEX / PRO X 2).
pub const LOGITECH_WIRED_SHARED_PID: u16 = 0xC09B;

pub fn is_logitech_shared_receiver(vid: u16, pid: u16) -> bool {
    vid == LOGITECH_VID && LOGITECH_SHARED_RECEIVER_PIDS.contains(&pid)
}

pub fn is_logitech_shared_wired_pid(vid: u16, pid: u16) -> bool {
    vid == LOGITECH_VID && pid == LOGITECH_WIRED_SHARED_PID
}

/// Maps a HID++ 2.0 `DeviceNameType (0x0005)` device name + shared receiver PID to its canonical `device_kind`.
pub fn resolve_logitech_device_name(name: &str, receiver_pid: u16) -> Option<&'static str> {
    let lower = name.to_ascii_lowercase();
    if lower.contains("x3 superstrike") {
        return Some("logitech-pro-x3-superstrike");
    }
    if lower.contains("x2 superstrike") {
        return Some("logitech-pro-x2-superstrike");
    }
    if lower.contains("superlight 2c se") {
        return Some("logitech-pro-x-superlight-2c-se");
    }
    if lower.contains("superlight 2c") {
        return Some("logitech-pro-x-superlight-2c");
    }
    if lower.contains("superlight 2 dex se") {
        return Some("logitech-pro-x-superlight-2-dex-se");
    }
    if lower.contains("superlight 2 dex") {
        return Some("logitech-pro-x-superlight-2-dex");
    }
    if lower.contains("superlight 2 se") {
        return Some("logitech-pro-x-superlight-2-se");
    }
    if lower.contains("superlight 2") {
        return Some("logitech-pro-x-superlight-2");
    }
    if lower.contains("g305 x") {
        return Some("logitech-g305-x-superlight");
    }
    if lower.contains("superlight") {
        return Some("logitech-pro-x-superlight");
    }
    if lower.contains("pro 2 lightspeed") {
        return Some("logitech-pro-2-lightspeed");
    }
    if lower.contains("pro wireless") {
        return Some("logitech-pro-wireless");
    }
    if lower.contains("g502 x plus 2026") {
        return Some("logitech-g502-x-plus-2026");
    }
    if lower.contains("g502 x plus") {
        return Some("logitech-g502-x-plus");
    }
    if lower.contains("g502 x lightspeed") || lower.contains("g502 x") {
        return Some("logitech-g502-x-lightspeed");
    }
    if lower.contains("g502 lightspeed") {
        return Some("logitech-g502-lightspeed");
    }
    if lower.contains("g304 x") {
        return Some("logitech-g304-x-lightspeed");
    }
    if lower.contains("g305") || lower.contains("g304") {
        return Some("logitech-g305-lightspeed");
    }
    if lower.contains("g309") {
        return Some("logitech-g309-lightspeed");
    }
    if lower.contains("g303") {
        return Some("logitech-g303-shroud-edition");
    }
    if lower.contains("g703") {
        return Some("logitech-g703-lightspeed");
    }
    if lower.contains("g705") {
        return Some("logitech-g705");
    }
    if lower.contains("g903") {
        return Some("logitech-g903-lightspeed");
    }
    if lower.contains("g603") {
        return Some("logitech-g603-lightspeed");
    }
    if lower.contains("g604") {
        return Some("logitech-g604-lightspeed");
    }
    match receiver_pid {
        0xC53F => Some("logitech-g305-lightspeed"),
        0xC539 => Some("logitech-g502-lightspeed"),
        0xC547 => Some("logitech-pro-x-superlight-2"),
        _ => None,
    }
}

#[derive(Debug, Clone)]
pub struct LogitechDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
    pub device_index: u8,
}

pub struct LogitechHidClient {
    device: HidDevice,
    pub info: LogitechDeviceInfo,
}

pub fn is_logitech_device_kind(kind: &str) -> bool {
    crate::mouse_specs::get_spec_for_device(kind).protocol == "logitech_hidpp"
}

/// Builds a 20-byte HID++ 2.0 long report.
pub fn build_hidpp_long(
    device_index: u8,
    feature_index: u8,
    function_id: u8,
    params: &[u8],
) -> [u8; HIDPP_LONG_LEN] {
    let mut buf = [0u8; HIDPP_LONG_LEN];
    buf[0] = HIDPP_LONG_ID;
    buf[1] = device_index;
    buf[2] = feature_index;
    buf[3] = ((function_id & 0x0F) << 4) | (SW_ID & 0x0F);
    let n = params.len().min(16);
    buf[4..4 + n].copy_from_slice(&params[..n]);
    buf
}

/// Decodes HID++ `0x1004` UnifiedBattery `get_status` response into `(is_charging, percent)`.
pub fn parse_unified_battery_response(resp: &[u8]) -> Option<(bool, u8)> {
    if resp.len() < 7 {
        return None;
    }
    let pct = resp[4].min(100);
    // charging_status: 1 = recharging, 2 = almost full, 3 = full, 4 = slow recharge
    let charging = matches!(resp[6], 1 | 2 | 3 | 4);
    Some((charging, pct))
}

/// Encodes polling rate (Hz) into HID++ `0x8060` interval ms (`1000->1, 500->2, 250->4, 125->8`).
pub fn hidpp_encode_report_rate_ms(hz: u16) -> u8 {
    match hz {
        1000..=u16::MAX => 1,
        500..=999 => 2,
        250..=499 => 4,
        _ => 8,
    }
}

/// Decodes HID++ `0x8060` interval ms to Hz.
pub fn hidpp_decode_report_rate_ms(ms: u8) -> u16 {
    match ms {
        1 => 1000,
        2 => 500,
        4 => 250,
        8 => 125,
        _ => 1000,
    }
}

impl LogitechHidClient {
    pub fn connect_for_kind(
        target_kind: &str,
        preferred: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        if preferred == Some(ConnectionMode::Bluetooth) {
            return Err("Bluetooth mode does not use Logitech USB HID++".to_string());
        }
        let spec = crate::mouse_specs::get_spec_for_device(target_kind);
        if spec.protocol != "logitech_hidpp" {
            return Err(format!("{target_kind} is not a Logitech HID++ device"));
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
                .filter(|d| d.vendor_id() == LOGITECH_VID && d.product_id() == pid)
                .collect();
            devs.sort_by_key(|d| (if d.usage_page() == 0xFF00 { 0 } else { 1 }, d.usage()));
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
                    let dev_indices: &[u8] = if is_wired { &[0xFF, 0x01] } else { &[0x01, 0xFF] };
                    for &device_index in dev_indices {
                        let client = Self {
                            device,
                            info: LogitechDeviceInfo {
                                vid: LOGITECH_VID,
                                pid,
                                connection_mode: mode,
                                device_kind: target_kind.to_string(),
                                product_name: product_name.clone(),
                                device_index,
                            },
                        };
                        if client.get_feature_index(FEAT_ADJUSTABLE_DPI).is_some()
                            || client.get_feature_index(FEAT_UNIFIED_BATTERY).is_some()
                            || client.get_feature_index(FEAT_BATTERY_STATUS).is_some()
                        {
                            return Ok(client);
                        }
                        break;
                    }
                }
            }
        }
        Err(format!("No Logitech HID++ device found for {target_kind}"))
    }

    fn query_hidpp(
        &self,
        feature_index: u8,
        function_id: u8,
        params: &[u8],
    ) -> Option<[u8; HIDPP_LONG_LEN]> {
        let req = build_hidpp_long(self.info.device_index, feature_index, function_id, params);
        // Drain stale input
        let mut drain = [0u8; 32];
        while self.device.read_timeout(&mut drain, 1).unwrap_or(0) > 0 {}

        self.device.write(&req).ok()?;
        let mut buf = [0u8; 32];
        for _ in 0..8 {
            let n = self.device.read_timeout(&mut buf, 40).ok()?;
            if n >= 7
                && (buf[0] == HIDPP_LONG_ID || buf[0] == HIDPP_SHORT_ID)
                && buf[1] == self.info.device_index
                && buf[2] == feature_index
                && (buf[3] & 0x0F) == SW_ID
            {
                let mut out = [0u8; HIDPP_LONG_LEN];
                let cp = n.min(HIDPP_LONG_LEN);
                out[..cp].copy_from_slice(&buf[..cp]);
                return Some(out);
            }
        }
        None
    }

    /// Queries HID++ 2.0 `IRoot (0x0000)` to resolve a 16-bit feature ID to its runtime feature index.
    pub fn get_feature_index(&self, feature_id: u16) -> Option<u8> {
        let resp = self.query_hidpp(0x00, 0x00, &feature_id.to_be_bytes())?;
        let idx = resp[4];
        if idx != 0 { Some(idx) } else { None }
    }

    pub fn get_battery(&self) -> Option<(bool, u8)> {
        if let Some(idx) = self.get_feature_index(FEAT_UNIFIED_BATTERY) {
            if let Some(resp) = self.query_hidpp(idx, 0x01, &[]) {
                return parse_unified_battery_response(&resp);
            }
        }
        if let Some(idx) = self.get_feature_index(FEAT_BATTERY_STATUS) {
            if let Some(resp) = self.query_hidpp(idx, 0x00, &[]) {
                let pct = resp[4].min(100);
                let charging = matches!(resp[6], 1 | 2 | 3);
                return Some((charging, pct));
            }
        }
        None
    }

    pub fn get_dpi(&self) -> Option<u16> {
        let idx = self.get_feature_index(FEAT_ADJUSTABLE_DPI)?;
        let resp = self.query_hidpp(idx, 0x02, &[0x00])?;
        let dpi = u16::from_be_bytes([resp[5], resp[6]]);
        if (100..=44000).contains(&dpi) {
            Some(dpi)
        } else {
            None
        }
    }

    pub fn set_dpi(&self, dpi: u16) -> Result<(), String> {
        let idx = self
            .get_feature_index(FEAT_ADJUSTABLE_DPI)
            .ok_or_else(|| "AdjustableDpi (0x2201) not supported".to_string())?;
        let mut params = [0u8; 3];
        params[0] = 0x00; // sensor 0
        params[1..3].copy_from_slice(&dpi.to_be_bytes());
        self.query_hidpp(idx, 0x03, &params)
            .map(|_| ())
            .ok_or_else(|| "HID++ set_dpi failed".to_string())
    }

    pub fn get_polling_rate(&self) -> Option<u16> {
        let idx = self.get_feature_index(FEAT_REPORT_RATE)?;
        let resp = self.query_hidpp(idx, 0x01, &[])?;
        Some(hidpp_decode_report_rate_ms(resp[4]))
    }

    pub fn set_polling_rate(&self, hz: u16) -> Result<(), String> {
        let idx = self
            .get_feature_index(FEAT_REPORT_RATE)
            .ok_or_else(|| "ReportRate (0x8060) not supported".to_string())?;
        let ms = hidpp_encode_report_rate_ms(hz);
        self.query_hidpp(idx, 0x02, &[ms])
            .map(|_| ())
            .ok_or_else(|| "HID++ set_polling_rate failed".to_string())
    }

    pub fn probe_battery_for_kind(
        device_kind: &str,
    ) -> Option<(bool, u8, ConnectionMode, Option<u16>)> {
        let client = Self::connect_for_kind(device_kind, None).ok()?;
        let (is_charging, pct) = client.get_battery()?;
        Some((is_charging, pct, client.info.connection_mode, None))
    }

    /// Reads the paired device's UTF-8 marketing name via HID++ 2.0 `DeviceNameType (0x0005)`.
    pub fn get_device_name_hidpp(&self) -> Option<String> {
        let idx = self.get_feature_index(FEAT_DEVICE_NAME_TYPE)?;
        let count_resp = self.query_hidpp(idx, 0x00, &[])?;
        let total_len = (count_resp[4] as usize).min(64);
        if total_len == 0 {
            return None;
        }
        let mut bytes = Vec::with_capacity(total_len);
        let mut offset = 0usize;
        while offset < total_len {
            let chunk = self.query_hidpp(idx, 0x01, &[offset as u8])?;
            let take = (total_len - offset).min(16);
            bytes.extend_from_slice(&chunk[4..4 + take]);
            offset += take;
        }
        let s = String::from_utf8_lossy(&bytes)
            .trim_end_matches('\0')
            .trim()
            .to_string();
        if s.is_empty() { None } else { Some(s) }
    }

    /// Dynamically disambiguates shared LIGHTSPEED receivers (`0xC53F`, `0xC547`, `0xC539`)
    /// using HID++ 2.0 `DeviceNameType (0x0005)`.
    pub fn enumerate_shared_receiver_devices(api: &HidApi) -> Vec<(&'static str, u16, u16)> {
        let mut out = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for &pid in LOGITECH_SHARED_RECEIVER_PIDS {
            let mut devs: Vec<_> = api
                .device_list()
                .filter(|d| d.vendor_id() == LOGITECH_VID && d.product_id() == pid)
                .collect();
            if devs.is_empty() {
                continue;
            }
            devs.sort_by_key(|d| (if d.usage_page() == 0xFF00 { 0 } else { 1 }, d.usage()));
            let mut resolved_kind: Option<&'static str> = None;
            for dev_info in devs {
                if let Ok(device) = dev_info.open_device(api) {
                    let client = Self {
                        device,
                        info: LogitechDeviceInfo {
                            vid: LOGITECH_VID,
                            pid,
                            connection_mode: ConnectionMode::Wireless24G,
                            device_kind: String::new(),
                            product_name: dev_info
                                .product_string()
                                .unwrap_or("Logitech LIGHTSPEED Receiver")
                                .to_string(),
                            device_index: 0x01,
                        },
                    };
                    if let Some(name) = client.get_device_name_hidpp() {
                        if let Some(kind) = resolve_logitech_device_name(&name, pid) {
                            resolved_kind = Some(kind);
                            break;
                        }
                    }
                }
            }
            let kind = resolved_kind.or_else(|| resolve_logitech_device_name("", pid));
            if let Some(k) = kind {
                if seen.insert((k, pid)) {
                    out.push((k, LOGITECH_VID, pid));
                }
            }
        }
        out
    }

    /// Dynamically disambiguates shared Logitech G wired USB-C (`0x046D:0xC09B`)
    /// using HID++ 2.0 `DeviceNameType (0x0005)` on `device_index = 0xFF`.
    pub fn enumerate_shared_wired_devices(api: &HidApi) -> Vec<(&'static str, u16, u16)> {
        let mut out = Vec::new();
        let mut devs: Vec<_> = api
            .device_list()
            .filter(|d| is_logitech_shared_wired_pid(d.vendor_id(), d.product_id()))
            .collect();
        if devs.is_empty() {
            return out;
        }
        devs.sort_by_key(|d| (if d.usage_page() == 0xFF00 { 0 } else { 1 }, d.usage()));
        for dev_info in devs {
            if let Ok(device) = dev_info.open_device(api) {
                let client = Self {
                    device,
                    info: LogitechDeviceInfo {
                        vid: LOGITECH_VID,
                        pid: LOGITECH_WIRED_SHARED_PID,
                        connection_mode: ConnectionMode::Wired,
                        device_kind: String::new(),
                        product_name: dev_info
                            .product_string()
                            .unwrap_or("Logitech G Wired Mouse")
                            .to_string(),
                        device_index: 0xFF,
                    },
                };
                if let Some(name) = client.get_device_name_hidpp() {
                    if let Some(kind) = resolve_logitech_device_name(&name, LOGITECH_WIRED_SHARED_PID) {
                        out.push((kind, LOGITECH_VID, LOGITECH_WIRED_SHARED_PID));
                        break;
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
    fn hidpp_framing_and_battery_parsing_are_valid() {
        let f = build_hidpp_long(0x01, 0x00, 0x00, &FEAT_UNIFIED_BATTERY.to_be_bytes());
        assert_eq!(f[0], HIDPP_LONG_ID);
        assert_eq!(f[1], 0x01);
        assert_eq!(f[3], SW_ID);
        assert_eq!(f[4], 0x10);
        assert_eq!(f[5], 0x04);

        let mut resp = [0u8; HIDPP_LONG_LEN];
        resp[4] = 84;
        resp[6] = 1; // recharging
        assert_eq!(parse_unified_battery_response(&resp), Some((true, 84)));
        assert_eq!(hidpp_decode_report_rate_ms(hidpp_encode_report_rate_ms(1000)), 1000);
        assert_eq!(hidpp_decode_report_rate_ms(hidpp_encode_report_rate_ms(250)), 250);
    }

    #[test]
    fn shared_lightspeed_receiver_disambiguation_maps_device_names() {
        assert!(is_logitech_shared_receiver(LOGITECH_VID, 0xC53F));
        assert!(is_logitech_shared_receiver(LOGITECH_VID, 0xC547));
        assert!(is_logitech_shared_receiver(LOGITECH_VID, 0xC539));
        assert!(!is_logitech_shared_receiver(LOGITECH_VID, 0xC094));
        assert!(is_logitech_shared_wired_pid(LOGITECH_VID, LOGITECH_WIRED_SHARED_PID));
        assert_eq!(
            resolve_logitech_device_name("Unknown Future Logitech Mouse", LOGITECH_WIRED_SHARED_PID),
            None
        );

        assert_eq!(
            resolve_logitech_device_name("PRO X SUPERLIGHT 2", 0xC547),
            Some("logitech-pro-x-superlight-2")
        );
        assert_eq!(
            resolve_logitech_device_name("PRO X SUPERLIGHT 2 DEX", 0xC547),
            Some("logitech-pro-x-superlight-2-dex")
        );
        assert_eq!(
            resolve_logitech_device_name("PRO X SUPERLIGHT 2c", 0xC547),
            Some("logitech-pro-x-superlight-2c")
        );
        assert_eq!(
            resolve_logitech_device_name("G305 LIGHTSPEED", 0xC53F),
            Some("logitech-g305-lightspeed")
        );
        assert_eq!(
            resolve_logitech_device_name("G502 LIGHTSPEED", 0xC539),
            Some("logitech-g502-lightspeed")
        );
        assert_eq!(
            resolve_logitech_device_name("G703 LIGHTSPEED", 0xC539),
            Some("logitech-g703-lightspeed")
        );
        // Fallback when mouse is asleep / name unavailable
        assert_eq!(
            resolve_logitech_device_name("", 0xC53F),
            Some("logitech-g305-lightspeed")
        );
    }
}
