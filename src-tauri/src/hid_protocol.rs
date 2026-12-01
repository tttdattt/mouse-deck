use hidapi::{HidApi, HidDevice};
use serde::{Deserialize, Serialize};
use std::thread;
use std::time::Duration;

pub const LAMZU_VID: u16 = 0x37B0;
pub const MAYA_8K_DONGLE_PID: u16 = 0x0015;
pub const MAYA_WIRED_PID: u16 = 0x0011;
pub const MAYA_1K_DONGLE_PID: u16 = 0x0013;

const COMMON_DELAY_MS: u64 = 15;
const WIRELESS_MIN_DELAY_MS: u64 = 35;
const REPORT_LEN: usize = 65;

/// Strips the leading Windows HID report ID byte (`buf[0]`) deterministically
/// and rejects truncated reports (`n < 11`).
fn parse_feature_report(buf: &[u8; REPORT_LEN], n: usize) -> Result<[u8; 64], String> {
    if n < 11 {
        return Err(format!("HID feature report too short (n={n})"));
    }
    let mut out = [0u8; 64];
    let copy_len = n.min(REPORT_LEN) - 1;
    out[..copy_len].copy_from_slice(&buf[1..1 + copy_len]);
    Ok(out)
}

/// Validates that a 64-byte HID response matches the request's target/group/opcode
/// (and profile byte for profile-scoped reads), rejecting stale or `0x02` packets.
fn resp_matches_request(req: &[u8; 64], resp: &[u8; 64]) -> bool {
    if resp[0] != 0xA1 {
        return false;
    }
    if resp[2] != req[2] || resp[4] != req[4] || resp[5] != req[5] {
        return false;
    }
    // Profile-scoped read commands (opcodes >= 128 with non-zero profile byte in req[6])
    // echo the profile ID in resp[6].
    if req[5] >= 128 && req[6] != 0 && resp[6] != req[6] {
        return false;
    }
    true
}

/// Validates and parses a battery response packet (`op = 131`), rejecting corrupt
/// charging flags (`> 1`) or out-of-range percentages (`> 100`) instead of clamping `0xFF -> 100%`.
fn parse_battery_response(resp: &[u8; 64]) -> Option<(bool, u8)> {
    if resp[0] == 0xA1
        && resp[2] == 2
        && resp[3] == 2
        && resp[4] == 0
        && resp[5] == 131
        && resp[6] <= 1
        && resp[7] <= 100
    {
        Some((resp[6] == 1, resp[7]))
    } else {
        None
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ConnectionMode {
    #[serde(rename = "2.4GHz")]
    Wireless24G,
    #[serde(rename = "Wired")]
    Wired,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceConnectionInfo {
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub product_name: String,
}

pub struct MayaHidClient {
    device: HidDevice,
    pub info: DeviceConnectionInfo,
}

impl MayaHidClient {
    /// Detects whether the 8K/1K wireless receiver and/or wired mouse are physically connected.
    pub fn detect_connected_hardware() -> (bool, bool) {
        let Ok(api) = HidApi::new() else {
            return (false, false);
        };
        let mut dongle_connected = false;
        let mut wired_connected = false;
        for d in api.device_list() {
            if d.vendor_id() == LAMZU_VID {
                match d.product_id() {
                    MAYA_8K_DONGLE_PID | MAYA_1K_DONGLE_PID => dongle_connected = true,
                    MAYA_WIRED_PID => wired_connected = true,
                    _ => {}
                }
            }
        }
        (dongle_connected, wired_connected)
    }

    pub fn connect() -> Result<Self, String> {
        Self::connect_with_mode(None)
    }

    pub fn connect_with_mode(preferred: Option<ConnectionMode>) -> Result<Self, String> {
        let api = HidApi::new().map_err(|e| format!("HidApi init failed: {e}"))?;

        let target_pids: Vec<u16> = match preferred {
            Some(ConnectionMode::Wired) => vec![MAYA_WIRED_PID],
            Some(ConnectionMode::Wireless24G) => vec![MAYA_8K_DONGLE_PID, MAYA_1K_DONGLE_PID],
            None => vec![MAYA_WIRED_PID, MAYA_8K_DONGLE_PID, MAYA_1K_DONGLE_PID],
        };

        for pid in target_pids {
            let candidates: Vec<_> = api
                .device_list()
                .filter(|d| d.vendor_id() == LAMZU_VID && d.product_id() == pid)
                .collect();

            if candidates.is_empty() {
                continue;
            }

            let mut sorted = candidates.clone();
            sorted.sort_by_key(|d| if d.usage_page() >= 0xFF00 { 0 } else { 1 });

            for dev_info in sorted {
                if let Ok(dev) = dev_info.open_device(&api) {
                    let mut req = [0u8; REPORT_LEN];
                    req[3] = if pid == MAYA_WIRED_PID { 2 } else { 0 };
                    req[4] = 16;
                    req[6] = 129;

                    if dev.send_feature_report(&req).is_ok() {
                        thread::sleep(Duration::from_millis(10));
                        let mut resp = [0u8; REPORT_LEN];
                        resp[0] = 0x00;
                        if let Ok(n) = dev.get_feature_report(&mut resp) {
                            if n >= 11 && (resp[1] == 0xA1 || resp[2] == 0xA1 || resp[6] == 129 || resp[7] == 129) {
                                let mode = if pid == MAYA_WIRED_PID {
                                    ConnectionMode::Wired
                                } else {
                                    ConnectionMode::Wireless24G
                                };
                                let product_name = dev_info
                                    .product_string()
                                    .unwrap_or("LAMZU MAYA")
                                    .to_string();
                                return Ok(Self {
                                    device: dev,
                                    info: DeviceConnectionInfo {
                                        vid: LAMZU_VID,
                                        pid,
                                        connection_mode: mode,
                                        product_name,
                                    },
                                });
                            }
                        }
                    }
                }
            }
        }

        Err("LAMZU MAYA (VID: 0x37B0) not found. Please check the connection.".to_string())
    }

    fn set_report(&self, payload: &[u8; 64]) -> Result<(), String> {
        let mut buf = [0u8; REPORT_LEN];
        buf[0] = 0x00;
        buf[1..65].copy_from_slice(payload);
        self.device
            .send_feature_report(&buf)
            .map_err(|e| format!("send_feature_report failed: {e}"))
    }

    fn get_report(&self) -> Result<[u8; 64], String> {
        let mut buf = [0u8; REPORT_LEN];
        buf[0] = 0x00;
        let n = self
            .device
            .get_feature_report(&mut buf)
            .map_err(|e| format!("get_feature_report failed: {e}"))?;
        parse_feature_report(&buf, n)
    }

    fn send_and_receive(&self, payload: &[u8; 64], delay_ms: u64) -> Result<[u8; 64], String> {
        let wait_ms = match self.info.connection_mode {
            ConnectionMode::Wireless24G => delay_ms.max(WIRELESS_MIN_DELAY_MS),
            ConnectionMode::Wired => delay_ms,
        };
        let poll_ms = match self.info.connection_mode {
            ConnectionMode::Wireless24G => 20,
            ConnectionMode::Wired => delay_ms.max(10),
        };

        self.set_report(payload)?;
        thread::sleep(Duration::from_millis(wait_ms));
        let mut resp = self.get_report()?;

        if resp_matches_request(payload, &resp) {
            return Ok(resp);
        }

        for _ in 0..3 {
            if resp[0] > 0xA1 {
                thread::sleep(Duration::from_millis(wait_ms));
                self.set_report(payload)?;
                thread::sleep(Duration::from_millis(wait_ms));
                resp = self.get_report()?;
                if resp_matches_request(payload, &resp) {
                    return Ok(resp);
                }
            } else {
                for _ in 0..10 {
                    thread::sleep(Duration::from_millis(poll_ms));
                    resp = self.get_report()?;
                    if resp_matches_request(payload, &resp) {
                        return Ok(resp);
                    }
                    if resp[0] > 0xA1 {
                        break;
                    }
                }
                thread::sleep(Duration::from_millis(wait_ms));
                self.set_report(payload)?;
                thread::sleep(Duration::from_millis(wait_ms));
                resp = self.get_report()?;
                if resp_matches_request(payload, &resp) {
                    return Ok(resp);
                }
            }
        }

        Err(format!(
            "HID response mismatch/timeout (status=0x{:02X}, got=({},{},{}), want=({},{},{}))",
            resp[0], resp[2], resp[4], resp[5], payload[2], payload[4], payload[5]
        ))
    }

    pub fn get_firmware_version(&self) -> Result<String, String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 16;
        req[5] = 129;
        let resp = self.send_and_receive(&req, 50)?;
        if resp[5] == 129 {
            Ok(format!("{}.{}.{}.{}", resp[6], resp[7], resp[8], resp[9]))
        } else {
            Ok("0.0.0.0".to_string())
        }
    }

    pub fn get_dongle_firmware_version(&self) -> Result<String, String> {
        if self.info.connection_mode == ConnectionMode::Wired {
            return Ok("Wired".to_string());
        }
        let mut req = [0u8; 64];
        req[2] = 0;
        req[3] = 16;
        req[5] = 129;
        let resp = self.send_and_receive(&req, 50)?;
        if resp[5] == 129 {
            Ok(format!("{}.{}.{}.{}", resp[6], resp[7], resp[8], resp[9]))
        } else {
            Ok("0.0.0.0".to_string())
        }
    }

    pub fn get_battery(&self) -> Result<(bool, u8), String> {
        self.get_battery_fast()
    }

    /// Reliable battery poll: waits for RF round-trip on Wireless24G before reading `get_report`,
    /// polls while dongle is `0xA0` (RF pending), and returns exact hardware percentage (0..=100).
    pub fn get_battery_fast(&self) -> Result<(bool, u8), String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[5] = 131;
        let (max_retries, initial_wait_ms, polls_per_retry, poll_interval_ms) =
            match self.info.connection_mode {
                ConnectionMode::Wired => (2, 15, 3, 12),
                ConnectionMode::Wireless24G => (3, 50, 6, 25),
            };
        for _ in 0..max_retries {
            self.set_report(&req)?;
            thread::sleep(Duration::from_millis(initial_wait_ms));
            for poll_idx in 0..polls_per_retry {
                if poll_idx > 0 {
                    thread::sleep(Duration::from_millis(poll_interval_ms));
                }
                let resp = self.get_report()?;
                if let Some((charging, pct)) = parse_battery_response(&resp) {
                    return Ok((charging, pct));
                }
                if resp[0] > 0xA1 {
                    break;
                }
            }
        }
        Err("Battery poll timeout".to_string())
    }

    pub fn get_profile_id(&self) -> Result<u8, String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 1;
        req[5] = 133;
        let resp = self.send_and_receive(&req, COMMON_DELAY_MS)?;
        if resp[0] == 0xA1 && resp[5] == 133 {
            Ok(resp[6].clamp(1, 3))
        } else {
            Err("Invalid profile ID response".to_string())
        }
    }

    pub fn get_active_dpi_stage(&self, profile: u8) -> Result<u8, String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 130;
        req[6] = profile;
        let resp = self.send_and_receive(&req, COMMON_DELAY_MS)?;
        if resp[0] == 0xA1 && resp[5] == 130 {
            Ok(resp[7].clamp(1, 5))
        } else {
            Err("Invalid active DPI stage response".to_string())
        }
    }

    /// Ultra-fast active DPI stage poll (~10-45ms) for responsive bottom DPI button sync.
    pub fn get_active_dpi_stage_fast(&self, profile: u8) -> Result<u8, String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 130;
        req[6] = profile;
        self.set_report(&req)?;
        let (max_polls, interval_ms) = match self.info.connection_mode {
            ConnectionMode::Wired => (2, 10),
            ConnectionMode::Wireless24G => (5, 15),
        };
        for _ in 0..max_polls {
            thread::sleep(Duration::from_millis(interval_ms));
            let resp = self.get_report()?;
            if resp[0] == 0xA1 && resp[2] == 2 && resp[4] == 1 && resp[5] == 130 && resp[6] == profile {
                return Ok(resp[7].clamp(1, 5));
            }
            if resp[0] > 0xA1 {
                break;
            }
        }
        Err("Active DPI stage poll timeout".to_string())
    }

    pub fn get_dpi_stage_info(&self, profile: u8) -> Result<(u8, Vec<(u16, u16)>), String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 10;
        req[4] = 1;
        req[5] = 129;
        req[6] = profile;
        req[7] = 6;
        let resp = self.send_and_receive(&req, 50)?;
        if resp[0] == 0xA1 && resp[4] == 1 && resp[5] == 129 && resp[6] == profile {
            let count = resp[7].clamp(1, 5);
            let mut stages = Vec::with_capacity(5);
            for i in 0..5 {
                let base = 8 + i * 4;
                let x = ((resp[base] as u16) << 8) | (resp[base + 1] as u16);
                let y = ((resp[base + 2] as u16) << 8) | (resp[base + 3] as u16);
                stages.push((x, y));
            }
            Ok((count, stages))
        } else {
            Err("Failed to read DPI stage info".to_string())
        }
    }

    pub fn get_dpi_xy_on_off(&self, profile: u8) -> Result<bool, String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 141;
        req[6] = profile;
        let resp = self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(resp[7] == 1)
    }

    pub fn get_dpi_stage_colors(&self, profile: u8) -> Result<Vec<String>, String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 19;
        req[4] = 2;
        req[5] = 129;
        req[6] = profile;
        let resp = self.send_and_receive(&req, 30)?;
        let mut colors = Vec::with_capacity(5);
        for i in 0..5 {
            let base = 7 + i * 3;
            colors.push(format!("#{:02X}{:02X}{:02X}", resp[base], resp[base + 1], resp[base + 2]));
        }
        Ok(colors)
    }

    pub fn get_polling_rate_hz(&self, profile: u8) -> Result<u16, String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 128;
        req[6] = profile;
        let resp = self.send_and_receive(&req, COMMON_DELAY_MS)?;
        let raw = if resp[7] == 16 { 1 } else { resp[7] };
        let hz = match raw {
            8 => 125,
            4 => 250,
            2 => 500,
            1 => 1000,
            32 => 2000,
            64 => 4000,
            128 => 8000,
            other => {
                return Err(format!("Unknown polling rate code: 0x{other:02X}"));
            }
        };
        Ok(hz)
    }

    pub fn get_lod(&self, profile: u8) -> Result<String, String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 136;
        req[6] = profile;
        let resp = self.send_and_receive(&req, COMMON_DELAY_MS)?;
        let raw = resp[7];
        if raw == 135 || raw == 0x87 {
            Ok("0.7mm".to_string())
        } else if raw == 2 {
            Ok("2mm".to_string())
        } else {
            Ok("1mm".to_string())
        }
    }

    pub fn get_debounce_time(&self, profile: u8) -> Result<u8, String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[5] = 136;
        req[6] = profile;
        let resp = self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(resp[7].min(15))
    }

    pub fn get_angle_tune(&self, profile: u8) -> Result<i8, String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 148;
        req[6] = profile;
        let resp = self.send_and_receive(&req, COMMON_DELAY_MS)?;
        let raw = resp[7] as i8;
        Ok(raw.clamp(-30, 30))
    }

    pub fn get_sleep_time_sec(&self, profile: u8) -> Result<u16, String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 3;
        req[5] = 135;
        req[6] = profile;
        let resp = self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(((resp[7] as u16) << 8) | (resp[8] as u16))
    }

    pub fn get_hyper_mode(&self, profile: u8) -> Result<bool, String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 139;
        req[6] = profile;
        let resp = self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(resp[7] == 1)
    }

    pub fn get_tracking_mode_20k(&self, profile: u8) -> Result<bool, String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 147;
        req[6] = profile;
        let resp = self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(resp[7] == 1)
    }

    pub fn get_motion_sync(&self, profile: u8) -> Result<bool, String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 137;
        req[6] = profile;
        let resp = self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(resp[7] == 1)
    }

    pub fn get_angle_snap(&self, profile: u8) -> Result<bool, String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 132;
        req[6] = profile;
        let resp = self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(resp[7] == 1)
    }

    pub fn get_ripple_control(&self, profile: u8) -> Result<bool, String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 138;
        req[6] = profile;
        let resp = self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(resp[7] == 1)
    }

    pub fn get_button(&self, profile: u8, button_id: u8) -> Result<(u8, Vec<u8>), String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 15;
        req[4] = 3;
        req[5] = 128;
        req[6] = profile;
        req[7] = button_id;
        req[8] = 0;
        req[9] = 255;
        req[10] = 10;
        let resp = self.send_and_receive(&req, COMMON_DELAY_MS)?;
        let func_type = resp[9];
        let len = (resp[10] as usize).min(16);
        let data = resp[11..11 + len].to_vec();
        Ok((func_type, data))
    }

    pub fn set_profile_id(&self, profile: u8) -> Result<(), String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 1;
        req[5] = 5;
        req[6] = profile;
        self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(())
    }

    pub fn set_active_dpi_stage(&self, profile: u8, stage_1based: u8) -> Result<(), String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 2;
        req[6] = profile;
        req[7] = stage_1based;
        self.set_report(&req)?;
        thread::sleep(Duration::from_millis(COMMON_DELAY_MS));
        let _ = self.get_report();
        thread::sleep(Duration::from_millis(COMMON_DELAY_MS));
        Ok(())
    }

    pub fn set_dpi_stage_info(&self, profile: u8, stage_count: u8, stages: &[(u16, u16)]) -> Result<(), String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 26;
        req[4] = 1;
        req[5] = 1;
        req[6] = profile;
        req[7] = stage_count;
        for (i, &(x, y)) in stages.iter().take(5).enumerate() {
            let base = 8 + i * 4;
            req[base] = (x >> 8) as u8;
            req[base + 1] = (x & 0xFF) as u8;
            req[base + 2] = (y >> 8) as u8;
            req[base + 3] = (y & 0xFF) as u8;
        }
        self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(())
    }

    pub fn set_dpi_xy_on_off(&self, profile: u8, enabled: bool) -> Result<(), String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 13;
        req[6] = profile;
        req[7] = if enabled { 1 } else { 0 };
        self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(())
    }

    pub fn set_dpi_stage_colors(&self, profile: u8, rgb_bytes: &[u8]) -> Result<(), String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 19;
        req[4] = 2;
        req[5] = 1;
        req[6] = profile;
        for (i, &b) in rgb_bytes.iter().take(18).enumerate() {
            req[7 + i] = b;
        }
        self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(())
    }

    pub fn set_polling_rate_hz(&self, profile: u8, hz: u16) -> Result<(), String> {
        let val = match hz {
            125 => 8,
            250 => 4,
            500 => 2,
            1000 => 1,
            2000 => 32,
            4000 => 64,
            8000 => 128,
            _ => 1,
        };
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 0;
        req[6] = profile;
        req[7] = val;
        self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(())
    }

    pub fn set_lod(&self, profile: u8, lod: &str) -> Result<(), String> {
        let val = match lod {
            "0.7mm" => 7 | 128,
            "2mm" => 2,
            _ => 1,
        };
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 8;
        req[6] = profile;
        req[7] = val;
        self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(())
    }

    pub fn set_debounce_time(&self, profile: u8, ms: u8) -> Result<(), String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[5] = 8;
        req[6] = profile;
        req[7] = ms.min(15);
        self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(())
    }

    pub fn set_angle_tune(&self, profile: u8, deg: i8) -> Result<(), String> {
        let val = deg.clamp(-30, 30) as u8;
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 20;
        req[6] = profile;
        req[7] = val;
        self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(())
    }

    pub fn set_sleep_time_sec(&self, profile: u8, sec: u16) -> Result<(), String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 3;
        req[5] = 7;
        req[6] = profile;
        req[7] = (sec >> 8) as u8;
        req[8] = (sec & 0xFF) as u8;
        self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(())
    }

    pub fn set_hyper_mode(&self, profile: u8, enabled: bool) -> Result<(), String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 11;
        req[6] = profile;
        req[7] = if enabled { 1 } else { 0 };
        self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(())
    }

    pub fn set_tracking_mode_20k(&self, profile: u8, enabled: bool) -> Result<(), String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 19;
        req[6] = profile;
        req[7] = if enabled { 1 } else { 0 };
        self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(())
    }

    pub fn set_motion_sync(&self, profile: u8, enabled: bool) -> Result<(), String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 9;
        req[6] = profile;
        req[7] = if enabled { 1 } else { 0 };
        self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(())
    }

    pub fn set_angle_snap(&self, profile: u8, enabled: bool) -> Result<(), String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 4;
        req[6] = profile;
        req[7] = if enabled { 1 } else { 0 };
        self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(())
    }

    pub fn set_ripple_control(&self, profile: u8, enabled: bool) -> Result<(), String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 1;
        req[5] = 10;
        req[6] = profile;
        req[7] = if enabled { 1 } else { 0 };
        self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(())
    }

    pub fn set_button(&self, profile: u8, button_id: u8, func_type: u8, data: &[u8]) -> Result<(), String> {
        let len = data.len().min(50);
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 5 + len as u8;
        req[4] = 3;
        req[5] = 0;
        req[6] = profile;
        req[7] = button_id;
        req[8] = 0;
        req[9] = func_type;
        req[10] = len as u8;
        req[11..11 + len].copy_from_slice(&data[..len]);
        self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(())
    }

    pub fn allocate_macro_data_size(&self, macro_id: u16, total_bytes: u32) -> Result<bool, String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 6;
        req[4] = 4;
        req[5] = 1;
        req[6] = (macro_id >> 8) as u8;
        req[7] = (macro_id & 0xFF) as u8;
        req[8..12].copy_from_slice(&total_bytes.to_be_bytes());
        thread::sleep(Duration::from_millis(30));
        let resp = self.send_and_receive(&req, 30)?;
        Ok(resp[0] == 0xA1)
    }

    pub fn set_macro_data(&self, macro_id: u16, offset: u32, chunk: &[u8]) -> Result<bool, String> {
        let len = chunk.len().min(51);
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 7 + len as u8;
        req[4] = 4;
        req[5] = 3;
        req[6] = (macro_id >> 8) as u8;
        req[7] = (macro_id & 0xFF) as u8;
        req[8..12].copy_from_slice(&offset.to_be_bytes());
        req[12] = len as u8;
        req[13..13 + len].copy_from_slice(&chunk[..len]);
        let resp = self.send_and_receive(&req, 30)?;
        Ok(resp[0] == 0xA1)
    }

    pub fn delete_macro(&self, macro_id: u16) -> Result<(), String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 4;
        req[5] = 2;
        req[6] = (macro_id >> 8) as u8;
        req[7] = (macro_id & 0xFF) as u8;
        let _ = self.send_and_receive(&req, 30)?;
        Ok(())
    }

    pub fn factory_reset(&self) -> Result<(), String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 0;
        req[5] = 0;
        req[6] = 192;
        req[7] = 1;
        self.set_report(&req)?;
        thread::sleep(Duration::from_millis(COMMON_DELAY_MS));
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn debug_battery_probe() {
        let hw = MayaHidClient::detect_connected_hardware();
        println!("detect_connected_hardware: dongle={}, wired={}", hw.0, hw.1);

        let api = HidApi::new().unwrap();
        for d in api.device_list().filter(|d| d.vendor_id() == LAMZU_VID) {
            println!(
                "Device PID=0x{:04X}, usage_page=0x{:04X}, usage=0x{:04X}, iface={}",
                d.product_id(),
                d.usage_page(),
                d.usage(),
                d.interface_number()
            );
        }

        for mode in [ConnectionMode::Wired, ConnectionMode::Wireless24G] {
            match MayaHidClient::connect_with_mode(Some(mode)) {
                Ok(client) => {
                    println!("=== Connected {:?} (PID 0x{:04X}) ===", mode, client.info.pid);
                    println!("FW: {:?}, Dongle FW: {:?}", client.get_firmware_version(), client.get_dongle_firmware_version());
                    let mut req = [0u8; 64];
                    req[2] = 2;
                    req[3] = 2;
                    req[5] = 131;
                    for attempt in 1..=5 {
                        let _ = client.set_report(&req);
                        thread::sleep(Duration::from_millis(40));
                        if let Ok(raw) = client.get_report() {
                            println!("  Attempt {attempt} raw[0..12]: {:02X?}", &raw[0..12]);
                        }
                    }
                    println!("  get_battery(): {:?}", client.get_battery());
                    println!("  get_battery_fast(): {:?}", client.get_battery_fast());
                    if let Ok(pid) = client.get_profile_id() {
                        println!(
                            "  profile={pid}, hz={:?}, hyper={:?}, 20k={:?}, sleep={:?}, dpi={:?}, btn1={:?}",
                            client.get_polling_rate_hz(pid),
                            client.get_hyper_mode(pid),
                            client.get_tracking_mode_20k(pid),
                            client.get_sleep_time_sec(pid),
                            client.get_dpi_stage_info(pid).map(|(c, _)| c),
                            client.get_button(pid, 1).map(|(ft, _)| ft),
                        );
                    }
                }
                Err(e) => {
                    println!("=== Mode {:?} not connected: {} ===", mode, e);
                }
            }
        }
    }

    #[test]
    fn hid_report_parsing_and_validation_rejects_stale_and_corrupt_packets() {
        // 1) Truncated report (< 11 bytes) must be rejected instead of zero-filled/shifted
        let mut buf = [0u8; REPORT_LEN];
        assert!(parse_feature_report(&buf, 0).is_err());
        assert!(parse_feature_report(&buf, 10).is_err());

        // 2) Pending status 0xA0 followed by 0xA1 payload byte must NOT shift left to spoof 0xA1
        buf[0] = 0x00;
        buf[1] = 0xA0;
        buf[2] = 0xA1;
        let parsed = parse_feature_report(&buf, 65).unwrap();
        assert_eq!(parsed[0], 0xA0);
        assert_eq!(parsed[1], 0xA1);

        // 3) resp_matches_request rejects 0x02, mismatched group/opcode, and mismatched profile
        let mut req = [0u8; 64];
        req[2] = 2;
        req[4] = 1;
        req[5] = 128; // get_polling_rate_hz
        req[6] = 2;   // profile 2
        let mut resp = [0u8; 64];
        resp[0] = 0xA1;
        resp[2] = 2;
        resp[4] = 1;
        resp[5] = 128;
        resp[6] = 2;
        assert!(resp_matches_request(&req, &resp));

        let mut resp_02 = resp;
        resp_02[0] = 0x02;
        assert!(!resp_matches_request(&req, &resp_02));

        let mut resp_wrong_op = resp;
        resp_wrong_op[5] = 131; // stale battery packet
        assert!(!resp_matches_request(&req, &resp_wrong_op));

        let mut resp_wrong_prof = resp;
        resp_wrong_prof[6] = 1;
        assert!(!resp_matches_request(&req, &resp_wrong_prof));

        // 4) parse_battery_response rejects corrupt 0xFF (never clamps to 100%) and invalid charging flag
        let mut bat = [0u8; 64];
        bat[0] = 0xA1;
        bat[2] = 2;
        bat[3] = 2;
        bat[4] = 0;
        bat[5] = 131;
        bat[6] = 0;
        bat[7] = 85;
        assert_eq!(parse_battery_response(&bat), Some((false, 85)));

        let mut bat_ff = bat;
        bat_ff[7] = 0xFF;
        assert_eq!(parse_battery_response(&bat_ff), None);

        let mut bat_bad_chg = bat;
        bat_bad_chg[6] = 2;
        assert_eq!(parse_battery_response(&bat_bad_chg), None);
    }
}
