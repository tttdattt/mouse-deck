//! CompX Report-8 (17-byte) HID protocol driver for LAMZU legacy & Crystal Wireless mice:
//! - NORDIC VERSION (`VID 0x3554`: Wired `0xF50F`, 1K `0xF50D`, 4K `0xF510`)
//! - CRYSTAL WIRELESS (`VID 0x3554`: Wired `0xF50F`, 1K `0xF50D`, 4K `0xF510`, 8K `0xF517`)
//! - BK Version (`VID 0x25A7`: `0xFA7B`, `0xFA7C` — Atlantis OG V1/V2 & Atlantis MINI)
//!
//! Verified against LAMZU official `Config.ini` / `Cfg.ini` and open-source CompX Report-8 specs.

use crate::hid_protocol::ConnectionMode;
use crate::models::{ButtonsConfig, DpiStage, PerformanceConfig, ProfileConfig};
use hidapi::{HidApi, HidDevice};
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};

pub const COMPX_VID: u16 = 0x3554;
pub const COMPX_WIRED_PID: u16 = 0xF50F;
pub const COMPX_1K_DONGLE_PID: u16 = 0xF50D;
pub const COMPX_4K_DONGLE_PID: u16 = 0xF510;
pub const COMPX_8K_CRYSTAL_PID: u16 = 0xF517;

pub const BK_VID: u16 = 0x25A7;
pub const BK_WIRED_PID: u16 = 0xFA7B;
pub const BK_DONGLE_PID: u16 = 0xFA7C;

const REPORT_ID: u8 = 0x08;
const FRAME_LEN: usize = 17;

static LAST_RESOLVED_COMPX_KIND: OnceLock<Mutex<Option<(u16, u16, &'static str)>>> =
    OnceLock::new();

fn last_compx_kind_lock() -> &'static Mutex<Option<(u16, u16, &'static str)>> {
    LAST_RESOLVED_COMPX_KIND.get_or_init(|| Mutex::new(None))
}

#[derive(Debug, Clone)]
pub struct CompxDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
}

pub struct CompxHidClient {
    device: HidDevice,
    pub info: CompxDeviceInfo,
}

pub fn is_compx_or_bk_device_kind(kind: &str) -> bool {
    matches!(
        kind,
        "lamzu-atlantis-og-v2-pro"
            | "lamzu-atlantis-mini-pro"
            | "lamzu-thorn-4k"
            | "lamzu-maya-4k"
            | "lamzu-paro-crystal"
            | "lamzu-atlantis-mini-champion"
            | "lamzu-maya-crystal"
            | "lamzu-atlantis-og-bk"
            | "lamzu-atlantis-mini-bk"
    )
}

/// Maps official `Config.ini` / `Cfg.ini` Model ID (`MID`) to `device_kind`.
pub fn device_kind_from_mid(vid: u16, mid: u8) -> &'static str {
    if vid == BK_VID {
        return match mid {
            2 => "lamzu-atlantis-mini-bk",
            _ => "lamzu-atlantis-og-bk",
        };
    }
    match mid {
        1 | 9 => "lamzu-atlantis-og-v2-pro",
        2 => "lamzu-atlantis-mini-pro",
        3 => "lamzu-thorn-4k",
        4 => "lamzu-maya-4k",
        5 => "lamzu-paro-crystal",
        6 => "lamzu-atlantis-mini-champion",
        7 => "lamzu-maya-crystal",
        8 => "lamzu-maya-x",
        _ => "lamzu-atlantis-og-v2-pro",
    }
}

fn default_kind_for_vid_pid(vid: u16, pid: u16) -> &'static str {
    if vid == BK_VID {
        "lamzu-atlantis-og-bk"
    } else if pid == COMPX_8K_CRYSTAL_PID {
        "lamzu-atlantis-mini-champion"
    } else {
        "lamzu-atlantis-og-v2-pro"
    }
}

/// Computes the CompX Report-8 17-byte additive checksum (`(0x55 - sum(buf[0..16])) & 0xFF`).
pub fn compx_checksum(buf: &[u8; FRAME_LEN]) -> u8 {
    let sum: u8 = buf[..16]
        .iter()
        .fold(0u8, |acc, &b| acc.wrapping_add(b));
    0x55u8.wrapping_sub(sum)
}

pub fn build_cmd_frame(cmd: u8) -> [u8; FRAME_LEN] {
    let mut buf = [0u8; FRAME_LEN];
    buf[0] = REPORT_ID;
    buf[1] = cmd;
    buf[16] = compx_checksum(&buf);
    buf
}

pub fn build_read_frame(addr: u16, len: u8) -> [u8; FRAME_LEN] {
    let mut buf = [0u8; FRAME_LEN];
    buf[0] = REPORT_ID;
    buf[1] = 0x08; // ReadFlash
    buf[3] = (addr >> 8) as u8;
    buf[4] = (addr & 0xFF) as u8;
    buf[5] = len.min(10);
    buf[16] = compx_checksum(&buf);
    buf
}

pub fn build_write_pair_frame(addr: u16, val: u8) -> [u8; FRAME_LEN] {
    let mut buf = [0u8; FRAME_LEN];
    buf[0] = REPORT_ID;
    buf[1] = 0x07; // WriteFlash
    buf[3] = (addr >> 8) as u8;
    buf[4] = (addr & 0xFF) as u8;
    buf[5] = 2;
    buf[6] = val;
    buf[7] = 0x55u8.wrapping_sub(val);
    buf[16] = compx_checksum(&buf);
    buf
}

pub fn build_write_bytes_frame(addr: u16, data: &[u8]) -> [u8; FRAME_LEN] {
    let mut buf = [0u8; FRAME_LEN];
    buf[0] = REPORT_ID;
    buf[1] = 0x07;
    buf[3] = (addr >> 8) as u8;
    buf[4] = (addr & 0xFF) as u8;
    let n = data.len().min(10);
    buf[5] = n as u8;
    buf[6..6 + n].copy_from_slice(&data[..n]);
    buf[16] = compx_checksum(&buf);
    buf
}

pub fn polling_rate_to_code(hz: u16) -> u8 {
    match hz {
        125 => 0x08,
        250 => 0x04,
        500 => 0x02,
        1000 => 0x01,
        2000 => 0x10,
        4000 => 0x20,
        8000 => 0x40,
        _ => 0x01,
    }
}

pub fn code_to_polling_rate(code: u8) -> u16 {
    match code {
        0x08 => 125,
        0x04 => 250,
        0x02 => 500,
        0x01 => 1000,
        0x10 => 2000,
        0x20 => 4000,
        0x40 => 8000,
        _ => 1000,
    }
}

/// Encodes a LAMZU CompX DPI stage (`50..=30000`, step 50) into `[x_low, y_low, high, check]`.
/// Formula from `nordic-mice.md`: `DPI = (low + 1 + 256 * page) * 50`, `high = (page << 4) | page`.
pub fn encode_compx_dpi_stage(x_dpi: u16, y_dpi: u16) -> [u8; 4] {
    let x_steps = (x_dpi.clamp(50, 30_000) / 50).saturating_sub(1);
    let y_steps = (y_dpi.clamp(50, 30_000) / 50).saturating_sub(1);
    let x_page = ((x_steps >> 8) & 0x03) as u8;
    let y_page = ((y_steps >> 8) & 0x03) as u8;
    let x_low = (x_steps & 0xFF) as u8;
    let y_low = (y_steps & 0xFF) as u8;
    // `high` packs y_page in upper nibble and x_page in lower nibble (symmetric when X == Y).
    let high = ((y_page << 4) | x_page) & 0x33;
    let check = 0x55u8
        .wrapping_sub(x_low)
        .wrapping_sub(y_low)
        .wrapping_sub(high);
    [x_low, y_low, high, check]
}

/// Decodes a 4-byte CompX DPI stage record `[x_low, y_low, high, check]` into `(x_dpi, y_dpi)`.
pub fn decode_compx_dpi_stage(rec: &[u8]) -> Option<(u16, u16)> {
    if rec.len() < 4 {
        return None;
    }
    let x_low = rec[0];
    let y_low = rec[1];
    let high = rec[2];
    let x_page = (high & 0x03) as u16;
    let y_page = ((high >> 4) & 0x03) as u16;
    let x = ((x_low as u16) + 1 + 256 * x_page).saturating_mul(50).clamp(50, 30_000);
    let y = ((y_low as u16) + 1 + 256 * y_page).saturating_mul(50).clamp(50, 30_000);
    Some((x, y))
}

impl CompxHidClient {
    /// Detects any connected LAMZU CompX (`0x3554`) or BK (`0x25A7`) mouse/receiver.
    pub fn detect_connected_compx_device() -> (Option<&'static str>, bool, bool) {
        let Ok(api) = HidApi::new() else {
            return (None, false, false);
        };
        let mut dongle_connected = false;
        let mut wired_connected = false;
        let mut primary_vid_pid: Option<(u16, u16)> = None;

        for d in api.device_list() {
            let vid = d.vendor_id();
            let pid = d.product_id();
            if vid == COMPX_VID {
                match pid {
                    COMPX_WIRED_PID => {
                        wired_connected = true;
                        primary_vid_pid = Some((vid, pid));
                    }
                    COMPX_1K_DONGLE_PID | COMPX_4K_DONGLE_PID | COMPX_8K_CRYSTAL_PID => {
                        dongle_connected = true;
                        primary_vid_pid.get_or_insert((vid, pid));
                    }
                    _ => {}
                }
            } else if vid == BK_VID {
                match pid {
                    BK_WIRED_PID => {
                        wired_connected = true;
                        primary_vid_pid = Some((vid, pid));
                    }
                    BK_DONGLE_PID => {
                        dongle_connected = true;
                        primary_vid_pid.get_or_insert((vid, pid));
                    }
                    _ => {}
                }
            }
        }

        if !dongle_connected && !wired_connected {
            if let Ok(mut g) = last_compx_kind_lock().lock() {
                *g = None;
            }
            return (None, false, false);
        }

        let (vid, pid) = primary_vid_pid.unwrap_or((COMPX_VID, COMPX_1K_DONGLE_PID));
        let resolved = last_compx_kind_lock()
            .lock()
            .ok()
            .and_then(|g| g.and_then(|(cv, cp, k)| if cv == vid && cp == pid { Some(k) } else { None }))
            .unwrap_or_else(|| default_kind_for_vid_pid(vid, pid));
        (Some(resolved), dongle_connected, wired_connected)
    }

    pub fn connect_with_mode(preferred: Option<ConnectionMode>) -> Result<Self, String> {
        let api = HidApi::new().map_err(|e| format!("HidApi init failed: {e}"))?;

        let candidates_list: Vec<(u16, u16, bool)> = match preferred {
            Some(ConnectionMode::Wired) => vec![
                (COMPX_VID, COMPX_WIRED_PID, true),
                (BK_VID, BK_WIRED_PID, true),
            ],
            Some(ConnectionMode::Wireless24G) => vec![
                (COMPX_VID, COMPX_8K_CRYSTAL_PID, false),
                (COMPX_VID, COMPX_4K_DONGLE_PID, false),
                (COMPX_VID, COMPX_1K_DONGLE_PID, false),
                (BK_VID, BK_DONGLE_PID, false),
            ],
            None => vec![
                (COMPX_VID, COMPX_WIRED_PID, true),
                (COMPX_VID, COMPX_8K_CRYSTAL_PID, false),
                (COMPX_VID, COMPX_4K_DONGLE_PID, false),
                (COMPX_VID, COMPX_1K_DONGLE_PID, false),
                (BK_VID, BK_WIRED_PID, true),
                (BK_VID, BK_DONGLE_PID, false),
            ],
        };

        for (vid, pid, is_wired) in candidates_list {
            let mut devs: Vec<_> = api
                .device_list()
                .filter(|d| d.vendor_id() == vid && d.product_id() == pid)
                .collect();
            if devs.is_empty() {
                continue;
            }
            // Prefer Interface 1 / vendor usage page >= 0xFF00 (control interface)
            devs.sort_by_key(|d| {
                (
                    if d.interface_number() == 1 { 0 } else { 1 },
                    if d.usage_page() >= 0xFF00 { 0 } else { 1 },
                )
            });

            for dev_info in devs {
                if let Ok(dev) = dev_info.open_device(&api) {
                    let mode = if is_wired {
                        ConnectionMode::Wired
                    } else {
                        ConnectionMode::Wireless24G
                    };
                    let product_name = dev_info
                        .product_string()
                        .unwrap_or("LAMZU COMPX")
                        .to_string();
                    let mut client = Self {
                        device: dev,
                        info: CompxDeviceInfo {
                            vid,
                            pid,
                            connection_mode: mode,
                            device_kind: default_kind_for_vid_pid(vid, pid).to_string(),
                            product_name,
                        },
                    };
                    // Probe battery or firmware to confirm control interface
                    let probe_ok = client.get_battery().is_some()
                        || client.get_firmware_version().is_ok();
                    if probe_ok {
                        let resolved = client
                            .query_model_id()
                            .map(|mid| device_kind_from_mid(vid, mid))
                            .or_else(|| {
                                last_compx_kind_lock().lock().ok().and_then(|g| {
                                    g.and_then(|(cv, cp, k)| {
                                        if cv == vid && cp == pid { Some(k) } else { None }
                                    })
                                })
                            })
                            .unwrap_or_else(|| default_kind_for_vid_pid(vid, pid));
                        client.info.device_kind = resolved.to_string();
                        if let Ok(mut g) = last_compx_kind_lock().lock() {
                            *g = Some((vid, pid, resolved));
                        }
                        return Ok(client);
                    }
                }
            }
        }

        Err("No LAMZU CompX/BK device (VID 0x3554 / 0x25A7) found.".to_string())
    }

    fn send_and_query(&self, frame: &[u8; FRAME_LEN], expected_cmd: u8, timeout_ms: u64) -> Option<[u8; FRAME_LEN]> {
        // Drain stale input
        let mut drain = [0u8; 64];
        while self.device.read_timeout(&mut drain, 2).unwrap_or(0) > 0 {}

        let sent = self.device.write(frame).is_ok()
            || self.device.send_feature_report(frame).is_ok();
        if !sent {
            return None;
        }

        let start = Instant::now();
        let mut buf = [0u8; 64];
        while start.elapsed() < Duration::from_millis(timeout_ms) {
            if let Ok(n) = self.device.read_timeout(&mut buf, 25) {
                if n >= 8 && buf[0] == REPORT_ID && buf[1] == expected_cmd {
                    let mut out = [0u8; FRAME_LEN];
                    let copy = n.min(FRAME_LEN);
                    out[..copy].copy_from_slice(&buf[..copy]);
                    return Some(out);
                }
            }
        }

        // Feature report fallback
        let mut feat = [0u8; FRAME_LEN];
        feat[0] = REPORT_ID;
        if let Ok(n) = self.device.get_feature_report(&mut feat) {
            if n >= 8 && feat[0] == REPORT_ID && feat[1] == expected_cmd {
                return Some(feat);
            }
        }
        None
    }

    /// Queries the device's `MID` (Model ID) via CompX command `0x03` (online/model status) or `0x01`.
    pub fn query_model_id(&self) -> Option<u8> {
        for cmd in [0x03u8, 0x01u8] {
            let pkt = build_cmd_frame(cmd);
            if let Some(resp) = self.send_and_query(&pkt, cmd, 120) {
                // In CompX status replies, CID/MID sit in payload bytes 6..10; accept valid LAMZU MID 1..=9
                for &b in &resp[6..10] {
                    if (1..=9).contains(&b) {
                        return Some(b);
                    }
                }
            }
        }
        None
    }

    /// Reads battery percentage (`0..=100`) and charging flag via CompX command `0x04`.
    pub fn get_battery(&self) -> Option<(bool, u8)> {
        let pkt = build_cmd_frame(0x04);
        let resp = self.send_and_query(&pkt, 0x04, 200)?;
        let pct = resp[6];
        let state = resp[7];
        if pct <= 100 {
            Some((state == 1, pct))
        } else {
            None
        }
    }

    pub fn get_firmware_version(&self) -> Result<String, String> {
        let pkt = build_cmd_frame(0x12);
        let resp = self
            .send_and_query(&pkt, 0x12, 150)
            .ok_or_else(|| "CompX firmware query timeout".to_string())?;
        Ok(format!("{:x}.{:02x}", resp[6], resp[7]))
    }

    pub fn get_active_profile(&self) -> u8 {
        let pkt = build_cmd_frame(0x0E);
        self.send_and_query(&pkt, 0x0E, 120)
            .map(|r| (r[6] + 1).clamp(1, 3))
            .unwrap_or(1)
    }

    fn read_eeprom_byte(&self, addr: u16) -> Option<u8> {
        let pkt = build_read_frame(addr, 2);
        let resp = self.send_and_query(&pkt, 0x08, 150)?;
        if resp[3] == (addr >> 8) as u8 && resp[4] == (addr & 0xFF) as u8 {
            Some(resp[6])
        } else {
            None
        }
    }

    fn write_eeprom_pair(&self, addr: u16, val: u8) -> Result<(), String> {
        let pkt = build_write_pair_frame(addr, val);
        let _ = self.send_and_query(&pkt, 0x07, 150);
        thread::sleep(Duration::from_millis(12));
        Ok(())
    }

    pub fn get_polling_rate_hz(&self) -> u16 {
        self.read_eeprom_byte(0x00)
            .map(code_to_polling_rate)
            .unwrap_or(1000)
    }

    pub fn set_polling_rate_hz(&self, hz: u16) -> Result<(), String> {
        self.write_eeprom_pair(0x00, polling_rate_to_code(hz))
    }

    pub fn get_active_dpi_stage(&self) -> usize {
        self.read_eeprom_byte(0x04)
            .map(|v| (v as usize).min(4))
            .unwrap_or(1)
    }

    pub fn set_active_dpi_stage(&self, idx: usize) -> Result<(), String> {
        self.write_eeprom_pair(0x04, (idx.min(4)) as u8)
    }

    pub fn read_profile_config(&self, spec: &crate::mouse_specs::MouseSpec) -> ProfileConfig {
        let rate_hz = self.get_polling_rate_hz();
        let stage_count = self.read_eeprom_byte(0x02).unwrap_or(5).clamp(1, 5);
        let active_stage_index = self.get_active_dpi_stage().min((stage_count - 1) as usize);
        let default_colors = ["#FF5500", "#38BDF8", "#A3E635", "#E4E4E7", "#F43F5E"];
        let default_dpis = [400u16, 800, 1600, 3200, 6400];

        let mut stages = Vec::with_capacity(5);
        for i in 0..5usize {
            let addr = 0x0C + (i as u16) * 4;
            let pkt = build_read_frame(addr, 4);
            let (x, y) = self
                .send_and_query(&pkt, 0x08, 120)
                .and_then(|r| decode_compx_dpi_stage(&r[6..10]))
                .unwrap_or((default_dpis[i], default_dpis[i]));
            let max_d = (spec.max_dpi as u16).clamp(100, 50_000);
            stages.push(DpiStage {
                id: (i + 1) as u8,
                x: x.clamp(50, max_d),
                y: y.clamp(50, max_d),
                color: default_colors[i].to_string(),
            });
        }

        let lod = match self.read_eeprom_byte(0x0A).unwrap_or(1) {
            3 => "0.7mm",
            2 => "2mm",
            _ => "1mm",
        }
        .to_string();
        let debounce_ms = self.read_eeprom_byte(0xA9).unwrap_or(4).min(15);
        let motion_sync = self.read_eeprom_byte(0xAB).unwrap_or(1) != 0;
        let angle_snap = self.read_eeprom_byte(0xAF).unwrap_or(0) != 0;
        let ripple_control = self.read_eeprom_byte(0xB1).unwrap_or(0) != 0;

        let (wireless_hz, wired_hz) = match self.info.connection_mode {
            ConnectionMode::Wired => (1000, rate_hz.min(1000)),
            ConnectionMode::Wireless24G => (rate_hz, 1000),
        };

        ProfileConfig {
            id: self.get_active_profile(),
            name: "Profile 1".to_string(),
            stage_count,
            active_stage_index,
            xy_independent: stages.iter().any(|s| s.x != s.y),
            stages,
            performance: PerformanceConfig {
                polling_rate_wireless: wireless_hz,
                polling_rate_wired: wired_hz,
                lod,
                hyper_mode: false,
                fps20k: false,
                debounce_ms,
                sleep_time: "1min".to_string(),
                angle_tune_deg: 0,
                motion_sync,
                angle_snap,
                ripple_control,
            },
            buttons: ButtonsConfig {
                main: HashMap::new(),
                btn_dpi: "DPILoop".to_string(),
            },
        }
    }

    pub fn sync_profile_config(&self, profile: &ProfileConfig) -> Result<(), String> {
        let target_hz = match self.info.connection_mode {
            ConnectionMode::Wired => profile.performance.polling_rate_wired.min(1000),
            ConnectionMode::Wireless24G => profile.performance.polling_rate_wireless,
        };
        self.set_polling_rate_hz(target_hz)?;
        self.write_eeprom_pair(0x02, profile.stage_count.clamp(1, 5))?;
        self.set_active_dpi_stage(profile.active_stage_index)?;

        for (i, st) in profile.stages.iter().take(5).enumerate() {
            let rec = encode_compx_dpi_stage(st.x, if profile.xy_independent { st.y } else { st.x });
            let pkt = build_write_bytes_frame(0x0C + (i as u16) * 4, &rec);
            let _ = self.send_and_query(&pkt, 0x07, 150);
            thread::sleep(Duration::from_millis(12));
        }

        let lod_code = match profile.performance.lod.as_str() {
            "0.7mm" => 3,
            "2mm" => 2,
            _ => 1,
        };
        self.write_eeprom_pair(0x0A, lod_code)?;
        self.write_eeprom_pair(0xA9, profile.performance.debounce_ms.min(15))?;
        self.write_eeprom_pair(0xAB, u8::from(profile.performance.motion_sync))?;
        self.write_eeprom_pair(0xAF, u8::from(profile.performance.angle_snap))?;
        self.write_eeprom_pair(0xB1, u8::from(profile.performance.ripple_control))?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compx_checksum_and_frame_layout_match_spec() {
        let bat = build_cmd_frame(0x04);
        assert_eq!(bat[0], 0x08);
        assert_eq!(bat[1], 0x04);
        // 0x55 - (0x08 + 0x04) = 0x49
        assert_eq!(bat[16], 0x49);

        let rate = build_write_pair_frame(0x00, 0x20); // 4000Hz
        assert_eq!(rate[6], 0x20);
        assert_eq!(rate[7], 0x35);
        let sum: u8 = rate.iter().fold(0u8, |a, &b| a.wrapping_add(b));
        assert_eq!(sum, 0x55);
    }

    #[test]
    fn compx_dpi_codec_roundtrips_full_paw3395_and_paw3950_range() {
        for &dpi in &[50u16, 400, 800, 1600, 3200, 12800, 26000, 30000] {
            let rec = encode_compx_dpi_stage(dpi, dpi);
            let (dx, dy) = decode_compx_dpi_stage(&rec).expect("decode dpi");
            assert_eq!(dx, dpi);
            assert_eq!(dy, dpi);
        }
    }

    #[test]
    fn compx_mid_table_maps_all_nordic_crystal_and_bk_models() {
        assert_eq!(device_kind_from_mid(COMPX_VID, 1), "lamzu-atlantis-og-v2-pro");
        assert_eq!(device_kind_from_mid(COMPX_VID, 2), "lamzu-atlantis-mini-pro");
        assert_eq!(device_kind_from_mid(COMPX_VID, 3), "lamzu-thorn-4k");
        assert_eq!(device_kind_from_mid(COMPX_VID, 4), "lamzu-maya-4k");
        assert_eq!(device_kind_from_mid(COMPX_VID, 5), "lamzu-paro-crystal");
        assert_eq!(device_kind_from_mid(COMPX_VID, 6), "lamzu-atlantis-mini-champion");
        assert_eq!(device_kind_from_mid(COMPX_VID, 7), "lamzu-maya-crystal");
        assert_eq!(device_kind_from_mid(BK_VID, 1), "lamzu-atlantis-og-bk");
        assert_eq!(device_kind_from_mid(BK_VID, 2), "lamzu-atlantis-mini-bk");
    }
}
