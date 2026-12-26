//! Multi-generation USB HID protocol driver for Ninjutso gaming mice.
//!
//! Primary-source wire specifications verified from:
//! - Official NinjaForce WebHID (`https://ninjaforce.co/_nuxt/*.js`)
//! - `Nuitfanee/ClickSync` (`src/protocols/protocol_api_ninjutso.js`)
//! - `Fan4Metal/Sora_tray` (`sora_tray.py`) & Gist `qsenn35/af9ec5f4ee9ce294b22d3dee2eeb265b`
//! - `OpenMouse-Project/mouse-protocol` (`src/ninjutso/index.ts`, `src/drivers/ninjutso/hid.ts`)
//! - Official legacy Windows installers recovered from Ninjutso Shopify CDN via Wayback Machine:
//!   - `Katana_Superlight_Software_V1.1.23.exe` (`Kanata_Wireless.exe`) + `bakapear/katbat`
//!   - `Ninjutso_Sora_Software_V1.1.28.exe` (`Ninjutso_Wireless.exe`)
//!   - `Katana_2b0cd8b7-ce19-44aa-8301-bdb57eebbb05.exe` (`MouseDriver.exe`, `hiddll.dll`, `Data.ini`)
//!
//! Covers all 4 Ninjutso native HID protocol families (9 `full_hid` models; `ninjutso-sora-4k` uses
//! `compx_protocol`, while `ninjutso-vaxee-sora-4k` and `ninjutso-origin-one-x` are pure driverless):
//! 1. **`LegacyNordic`** (`VID 0x1915`, UP `0xFFA0`, Report `0x05` 32B / `0x04` 74B or 704B):
//!    `ninjutso-sora-v2`, `ninjutso-sora-v2-8k`.
//! 2. **`PixArt`** (`VID 0x093A`, Report `0x06` 16B + Control `0x03` 64B unlock/lock for types 0/1):
//!    `ninjutso-sora-v3` (type 0), `ninjutso-ten` & `ninjutso-ten-air` (type 1), `ninjutso-ten-air-pro` (type 2).
//! 3. **`Cx248a`** (`VID 0x248A`, PID `0x5B2E`/`0x5B2F`, UP `0xFF00:0x0001`, 33B Feature Report `0x0C`):
//!    `ninjutso-katana-superlight` (PAW3370), `ninjutso-sora` (PAW3395).
//! 4. **`HoltekWired`** (`VID 0x04D9`, PID `0xA23A`, 9B Feature Report `0x00`, PMW3389):
//!    `ninjutso-katana`.

use crate::hid_protocol::ConnectionMode;
use hidapi::{HidApi, HidDevice};
use std::sync::atomic::{AtomicU8, Ordering};
use std::thread;
use std::time::Duration;

pub const NINJUTSO_NORDIC_VID: u16 = 0x1915;
pub const NINJUTSO_PIXART_VID: u16 = 0x093A;
pub const NINJUTSO_CX_VID: u16 = 0x248A;
pub const NINJUTSO_HOLTEK_VID: u16 = 0x04D9;

pub const NINJUTSO_LEGACY_USAGE_PAGE: u16 = 0xFFA0;
pub const NINJUTSO_CX_USAGE_PAGE: u16 = 0xFF00;

pub const LEGACY_RID_CMD: u8 = 0x05;
pub const LEGACY_RID_DUMP: u8 = 0x04;
pub const LEGACY_CMD_LEN: usize = 32;
pub const LEGACY_DUMP_LEN_STD: usize = 704;
pub const LEGACY_DUMP_LEN_8K: usize = 74;

pub const PIXART_RID_CMD: u8 = 0x06;
pub const PIXART_RID_CTRL: u8 = 0x03;
pub const PIXART_CMD_LEN: usize = 16;
pub const PIXART_CTRL_LEN: usize = 64;
pub const PIXART_CMD_GET_PID: u8 = 0xA7;

pub const CX_RID_CMD: u8 = 0x0C;
pub const CX_REPORT_LEN: usize = 33;

pub const HOLTEK_RID: u8 = 0x00;
pub const HOLTEK_REPORT_LEN: usize = 9;

static CX_SEQ: AtomicU8 = AtomicU8::new(1);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NinjutsoProtocolFamily {
    /// NinjaForce Legacy Nordic (`VID 0x1915`): Sora V2 (`is_8k = false`) & Sora V2 8K (`is_8k = true`).
    LegacyNordic { is_8k: bool },
    /// NinjaForce PixArt (`VID 0x093A`): `device_type` 0 = Sora V3, 1 = Ten / Ten Air, 2 = Ten Air Pro.
    PixArt { device_type: u8 },
    /// Legacy CompX CX52850 (`VID 0x248A`, Report `0x0C` 33B): Katana Superlight (`is_paw3370 = true`) & OG Sora (`is_paw3370 = false`).
    Cx248a { is_paw3370: bool },
    /// Legacy Holtek HT68FB560 wired (`VID 0x04D9:0xA23A`, Report `0x00` 9B): Katana Wired.
    HoltekWired,
}

#[derive(Debug, Clone)]
pub struct NinjutsoDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
    pub family: NinjutsoProtocolFamily,
}

pub struct NinjutsoHidClient {
    device: HidDevice,
    pub info: NinjutsoDeviceInfo,
}

/// Returns `true` if the device kind uses the native Ninjutso HID protocol driver.
pub fn is_ninjutso_device_kind(kind: &str) -> bool {
    crate::mouse_specs::get_spec_for_device(kind).protocol == "ninjutso"
}

/// Classifies a Ninjutso model slug into its wire-level protocol family.
pub fn classify_ninjutso_family(device_kind: &str) -> Option<NinjutsoProtocolFamily> {
    match device_kind {
        "ninjutso-sora-v2" => Some(NinjutsoProtocolFamily::LegacyNordic { is_8k: false }),
        "ninjutso-sora-v2-8k" => Some(NinjutsoProtocolFamily::LegacyNordic { is_8k: true }),
        "ninjutso-sora-v3" => Some(NinjutsoProtocolFamily::PixArt { device_type: 0 }),
        "ninjutso-ten" | "ninjutso-ten-air" => {
            Some(NinjutsoProtocolFamily::PixArt { device_type: 1 })
        }
        "ninjutso-ten-air-pro" => Some(NinjutsoProtocolFamily::PixArt { device_type: 2 }),
        "ninjutso-katana-superlight" => {
            Some(NinjutsoProtocolFamily::Cx248a { is_paw3370: true })
        }
        "ninjutso-sora" => Some(NinjutsoProtocolFamily::Cx248a { is_paw3370: false }),
        "ninjutso-katana" => Some(NinjutsoProtocolFamily::HoltekWired),
        _ => None,
    }
}

// ---------------------------------------------------------------------------
// Legacy Nordic (VID 0x1915, Report 0x05 / 0x04) packet builders & codecs
// ---------------------------------------------------------------------------

pub fn build_legacy_cmd(cmd: u8, profile: u8, len_hint: u8, data: &[u8]) -> [u8; LEGACY_CMD_LEN] {
    let mut buf = [0u8; LEGACY_CMD_LEN];
    buf[0] = LEGACY_RID_CMD;
    buf[1] = cmd;
    buf[4] = 0x01;
    buf[6] = profile;
    buf[7] = len_hint;
    let copy_len = data.len().min(LEGACY_CMD_LEN - 9);
    buf[9..9 + copy_len].copy_from_slice(&data[..copy_len]);
    buf
}

pub fn legacy_dump_checksum(buf: &[u8]) -> u16 {
    if buf.len() < 3 {
        return 0;
    }
    let mut sum: u32 = 0;
    for &b in &buf[..buf.len() - 2] {
        sum = sum.wrapping_add(b as u32);
    }
    (sum & 0xFFFF) as u16
}

pub fn verify_legacy_dump_checksum(buf: &[u8]) -> bool {
    if buf.len() < 4 {
        return false;
    }
    let expected = u16::from_le_bytes([buf[buf.len() - 2], buf[buf.len() - 1]]);
    legacy_dump_checksum(buf) == expected
}

pub fn encode_legacy_dpi_raw(dpi: u16) -> u16 {
    let clamped = dpi.clamp(50, 30_000);
    (clamped / 50).saturating_sub(1)
}

pub fn decode_legacy_dpi_raw(raw: u16) -> u16 {
    raw.saturating_add(1).saturating_mul(50).clamp(50, 30_000)
}

pub fn encode_legacy_polling(hz: u16) -> u8 {
    match hz {
        8000..=u16::MAX => 3,
        4000..=7999 => 2,
        2000..=3999 => 1,
        _ => 0,
    }
}

pub fn decode_legacy_polling(code: u8) -> u16 {
    match code {
        3 => 8000,
        2 => 4000,
        1 => 2000,
        _ => 1000,
    }
}

// ---------------------------------------------------------------------------
// PixArt (VID 0x093A, Report 0x06 / 0x03) packet builders & codecs
// ---------------------------------------------------------------------------

pub fn build_pixart_cmd(cmd: u8, profile: u8, args: &[u8]) -> [u8; PIXART_CMD_LEN] {
    let mut buf = [0u8; PIXART_CMD_LEN];
    buf[0] = PIXART_RID_CMD;
    buf[1] = cmd;
    buf[4] = 0x01;
    let copy_len = args.len().min(PIXART_CMD_LEN - 8);
    buf[6] = copy_len as u8;
    buf[7] = profile;
    buf[8..8 + copy_len].copy_from_slice(&args[..copy_len]);
    buf
}

pub fn build_pixart_get_pid_cmd() -> [u8; PIXART_CMD_LEN] {
    build_pixart_cmd(PIXART_CMD_GET_PID, 0, &[])
}

pub fn parse_pixart_get_pid_response(rsp: &[u8]) -> Option<u16> {
    if rsp.len() < 10 || rsp[0] != PIXART_RID_CMD || rsp[1] != PIXART_CMD_GET_PID {
        return None;
    }
    let pid = u16::from_le_bytes([rsp[8], rsp[9]]);
    if pid == 0 {
        None
    } else {
        Some(pid)
    }
}

pub fn build_pixart_ctrl(unlock: bool) -> [u8; PIXART_CTRL_LEN] {
    let mut buf = [0u8; PIXART_CTRL_LEN];
    buf[0] = PIXART_RID_CTRL;
    if unlock {
        buf[1] = 0x1B;
        buf[2] = 0x1A;
    } else {
        buf[1] = 0x1C;
        buf[2] = 0x1B;
    }
    buf[5] = 0x01;
    buf
}

pub fn encode_pixart_polling(hz: u16) -> u8 {
    match hz {
        8000..=u16::MAX => 4,
        4000..=7999 => 3,
        2000..=3999 => 2,
        _ => 1,
    }
}

pub fn decode_pixart_polling(code: u8) -> u16 {
    match code {
        4 => 8000,
        3 => 4000,
        2 => 2000,
        _ => 1000,
    }
}

pub fn encode_pixart_debounce(ms: u8) -> u8 {
    if ms <= 2 {
        0
    } else if ms <= 6 {
        1
    } else {
        2
    }
}

// ---------------------------------------------------------------------------
// CompX CX52850 Report 0x0C (VID 0x248A, 33B Feature Report)
// ---------------------------------------------------------------------------

pub fn build_cx_report(cmd: u8, seq: u8, payload: &[u8]) -> [u8; CX_REPORT_LEN] {
    let mut buf = [0u8; CX_REPORT_LEN];
    buf[0] = CX_RID_CMD;
    buf[1] = 0x01;
    buf[2] = cmd;
    buf[3] = 0x00;
    buf[4] = seq;
    let copy_len = payload.len().min(CX_REPORT_LEN - 5);
    buf[5..5 + copy_len].copy_from_slice(&payload[..copy_len]);
    buf
}

/// Encodes DPI for Katana Superlight (PAW3370, 50..19000) or OG Sora (PAW3395, 50..26000).
pub fn encode_cx_dpi_raw(dpi: u16, is_paw3370: bool) -> u16 {
    if is_paw3370 {
        let clamped = dpi.clamp(50, 19_000) as u32;
        let quantized = if clamped > 10_000 {
            (clamped / 100) * 100
        } else {
            (clamped / 50) * 50
        };
        let over = quantized.saturating_sub(10_000);
        ((quantized / 50) - (over / 100) - 1) as u16
    } else {
        let clamped = dpi.clamp(50, 26_000);
        (clamped / 50).saturating_sub(1)
    }
}

pub fn build_cx_dpi_report(dpi: u16, is_paw3370: bool, seq: u8) -> [u8; CX_REPORT_LEN] {
    let raw = encode_cx_dpi_raw(dpi, is_paw3370);
    let [lo, hi] = raw.to_le_bytes();
    let mut payload = [0u8; 28];
    payload[0] = 0x01;
    // Single active DPI slot: len=0x06, active=1/count=1 (0x11), enabled mask=0x01
    payload[1] = 0x06;
    payload[2] = 0x11;
    payload[3] = 0x01;
    // X-DPI slot 0 at buf[9..11] -> payload[4..6]
    payload[4] = lo;
    payload[5] = hi;
    // Y-DPI slot 0 at buf[21..23] -> payload[16..18]
    payload[16] = lo;
    payload[17] = hi;
    build_cx_report(0x05, seq, &payload)
}

pub fn encode_cx_polling_divider(hz: u16) -> u8 {
    let clamped = hz.clamp(125, 1000);
    (1000 / clamped).clamp(1, 8) as u8
}

// ---------------------------------------------------------------------------
// Holtek Wired HT68FB560 (VID 0x04D9:0xA23A, 9B Feature Report 0x00)
// ---------------------------------------------------------------------------

pub fn build_holtek_feature(cmd: u8, payload: &[u8]) -> [u8; HOLTEK_REPORT_LEN] {
    let mut buf = [0u8; HOLTEK_REPORT_LEN];
    buf[0] = HOLTEK_RID;
    buf[1] = cmd;
    let copy_len = payload.len().min(HOLTEK_REPORT_LEN - 2);
    buf[2..2 + copy_len].copy_from_slice(&payload[..copy_len]);
    buf
}

pub fn encode_holtek_pmw3389_dpi(dpi: u16) -> u8 {
    let clamped = dpi.clamp(100, 16_000);
    ((clamped / 50).saturating_sub(1)).min(255) as u8
}

pub fn encode_holtek_polling(hz: u16) -> u8 {
    match hz {
        1000..=u16::MAX => 0x04,
        500..=999 => 0x03,
        250..=499 => 0x02,
        _ => 0x01,
    }
}

fn next_cx_seq() -> u8 {
    CX_SEQ.fetch_add(1, Ordering::Relaxed)
}

impl NinjutsoHidClient {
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
            return Err("Bluetooth mode does not use Ninjutso USB HID".to_string());
        }
        let spec = crate::mouse_specs::get_spec_for_device(target_kind);
        if spec.protocol != "ninjutso" {
            return Err(format!("{target_kind} is not a Ninjutso protocol device"));
        }
        let family = classify_ninjutso_family(target_kind)
            .ok_or_else(|| format!("Unsupported Ninjutso device kind: {target_kind}"))?;
        let target_vid = spec.vendor_id_u16().unwrap_or(match family {
            NinjutsoProtocolFamily::LegacyNordic { .. } => NINJUTSO_NORDIC_VID,
            NinjutsoProtocolFamily::PixArt { .. } => NINJUTSO_PIXART_VID,
            NinjutsoProtocolFamily::Cx248a { .. } => NINJUTSO_CX_VID,
            NinjutsoProtocolFamily::HoltekWired => NINJUTSO_HOLTEK_VID,
        });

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
                .filter(|d| d.vendor_id() == target_vid && d.product_id() == pid)
                .collect();

            devs.sort_by_key(|d| {
                let up = d.usage_page();
                let preferred_up = match family {
                    NinjutsoProtocolFamily::LegacyNordic { .. } => {
                        if up == NINJUTSO_LEGACY_USAGE_PAGE {
                            0
                        } else if up >= 0xFF00 {
                            1
                        } else {
                            2
                        }
                    }
                    NinjutsoProtocolFamily::Cx248a { .. } => {
                        if up == NINJUTSO_CX_USAGE_PAGE && d.usage() == 0x0001 {
                            0
                        } else if up >= 0xFF00 {
                            1
                        } else {
                            2
                        }
                    }
                    NinjutsoProtocolFamily::PixArt { .. }
                    | NinjutsoProtocolFamily::HoltekWired => {
                        if up >= 0xFF00 {
                            0
                        } else {
                            1
                        }
                    }
                };
                (preferred_up, d.interface_number(), d.usage())
            });

            for dev_info in devs {
                if dev_info.usage_page() < 0xFF00
                    && !matches!(family, NinjutsoProtocolFamily::HoltekWired)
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
                    return Ok(Self {
                        device,
                        info: NinjutsoDeviceInfo {
                            vid: target_vid,
                            pid,
                            connection_mode: mode,
                            device_kind: target_kind.to_string(),
                            product_name,
                            family,
                        },
                    });
                }
            }
        }

        Err(format!("No matching Ninjutso HID device found for {target_kind}"))
    }

    // --- Internal transport helpers ---

    fn legacy_query(&self, cmd: u8, profile: u8, len_hint: u8) -> Result<[u8; LEGACY_CMD_LEN], String> {
        let req = build_legacy_cmd(cmd, profile, len_hint, &[]);
        self.device
            .send_feature_report(&req)
            .map_err(|e| format!("Ninjutso legacy send(0x{cmd:02X}) failed: {e}"))?;
        thread::sleep(Duration::from_millis(30));
        let mut resp = [0u8; LEGACY_CMD_LEN];
        resp[0] = LEGACY_RID_CMD;
        self.device
            .get_feature_report(&mut resp)
            .map_err(|e| format!("Ninjutso legacy get(0x{cmd:02X}) failed: {e}"))?;
        Ok(resp)
    }

    fn legacy_dump(&self, profile: u8, is_8k: bool) -> Result<Vec<u8>, String> {
        let dump_len = if is_8k {
            LEGACY_DUMP_LEN_8K
        } else {
            LEGACY_DUMP_LEN_STD
        };
        let mut req = [0u8; LEGACY_CMD_LEN];
        req[0] = LEGACY_RID_DUMP;
        req[1] = 0x26; // 38
        req[4] = 0x01;
        req[6] = profile;
        self.device
            .send_feature_report(&req)
            .map_err(|e| format!("Ninjutso legacy dump send failed: {e}"))?;
        thread::sleep(Duration::from_millis(90));
        let mut resp = vec![0u8; dump_len];
        resp[0] = LEGACY_RID_DUMP;
        self.device
            .get_feature_report(&mut resp)
            .map_err(|e| format!("Ninjutso legacy dump get failed: {e}"))?;
        Ok(resp)
    }

    fn pixart_query(&self, cmd: u8, profile: u8, args: &[u8]) -> Result<[u8; PIXART_CMD_LEN], String> {
        let req = build_pixart_cmd(cmd, profile, args);
        self.device
            .send_feature_report(&req)
            .map_err(|e| format!("Ninjutso PixArt send(0x{cmd:02X}) failed: {e}"))?;
        for attempt in 0..4 {
            thread::sleep(Duration::from_millis(if attempt == 0 { 30 } else { 60 }));
            let mut resp = [0u8; PIXART_CMD_LEN];
            resp[0] = PIXART_RID_CMD;
            if self.device.get_feature_report(&mut resp).is_ok() && resp[1] == cmd {
                return Ok(resp);
            }
        }
        Err(format!("Ninjutso PixArt command 0x{cmd:02X} timed out"))
    }

    fn pixart_write(&self, cmd: u8, profile: u8, args: &[u8]) -> Result<(), String> {
        let req = build_pixart_cmd(cmd, profile, args);
        self.device
            .send_feature_report(&req)
            .map_err(|e| format!("Ninjutso PixArt write(0x{cmd:02X}) failed: {e}"))?;
        thread::sleep(Duration::from_millis(20));
        Ok(())
    }

    fn pixart_unlock(&self, device_type: u8, unlock: bool) {
        if device_type < 2 {
            let ctrl = build_pixart_ctrl(unlock);
            let _ = self.device.send_feature_report(&ctrl);
            thread::sleep(Duration::from_millis(15));
        }
    }

    /// Queries the hardware PID via PixArt `getPid()` (`Report 0x06`, cmd `0xA7`).
    pub fn pixart_get_pid(&self) -> Option<u16> {
        let rsp = self.pixart_query(PIXART_CMD_GET_PID, 0, &[]).ok()?;
        parse_pixart_get_pid_response(&rsp)
    }

    // --- Public high-level API ---

    /// Returns `Some((is_charging, percent_0_to_100))` for wireless models; `None` for wired-only or unavailable.
    pub fn get_battery(&self) -> Option<(bool, u8)> {
        match self.info.family {
            NinjutsoProtocolFamily::LegacyNordic { .. } => {
                for _ in 0..2 {
                    if let Ok(resp) = self.legacy_query(0x15, 0, 4) {
                        let pct = resp[9];
                        let charging = resp[10] != 0 || self.info.connection_mode == ConnectionMode::Wired;
                        if pct > 0 && pct <= 100 {
                            return Some((charging, pct));
                        }
                    }
                    thread::sleep(Duration::from_millis(40));
                }
                None
            }
            NinjutsoProtocolFamily::PixArt { .. } => {
                let pct = self.pixart_query(0x12, 0, &[]).ok()?[8].min(100);
                let charging = self
                    .pixart_query(0x11, 0, &[])
                    .map(|r| r[8] != 0)
                    .unwrap_or(self.info.connection_mode == ConnectionMode::Wired);
                Some((charging, pct))
            }
            NinjutsoProtocolFamily::Cx248a { .. } => {
                let req = build_cx_report(0x20, next_cx_seq(), &[]);
                self.device.send_feature_report(&req).ok()?;
                thread::sleep(Duration::from_millis(15));
                let mut resp = [0u8; CX_REPORT_LEN];
                resp[0] = CX_RID_CMD;
                self.device.get_feature_report(&mut resp).ok()?;
                let charging = resp[14] != 0;
                let pct = resp[15].min(100);
                Some((charging, pct))
            }
            NinjutsoProtocolFamily::HoltekWired => None,
        }
    }

    pub fn get_dpi(&self) -> Option<u16> {
        match self.info.family {
            NinjutsoProtocolFamily::LegacyNordic { is_8k } => {
                let dump = self.legacy_dump(0, is_8k).ok()?;
                if dump.len() < 35 {
                    return None;
                }
                let a = &dump[9..];
                let active_idx = (a[20] as usize).min(3);
                let off = 12 + active_idx * 2;
                let raw = u16::from_le_bytes([a[off], a[off + 1]]);
                Some(decode_legacy_dpi_raw(raw))
            }
            NinjutsoProtocolFamily::PixArt { device_type } => {
                let active_slot = self.pixart_query(0x1C, 1, &[]).ok()?[8].min(3);
                let resp = self.pixart_query(0x04, 1, &[active_slot]).ok()?;
                if device_type == 0 {
                    let dpi = u16::from_le_bytes([resp[8], resp[9]]);
                    Some(dpi.clamp(50, 45_000))
                } else if device_type == 1 {
                    let raw = u16::from_le_bytes([resp[8], resp[9]]);
                    Some(decode_legacy_dpi_raw(raw))
                } else {
                    let raw = u16::from_le_bytes([resp[9], resp[10]]);
                    Some(decode_legacy_dpi_raw(raw))
                }
            }
            NinjutsoProtocolFamily::Cx248a { .. } | NinjutsoProtocolFamily::HoltekWired => None,
        }
    }

    pub fn set_dpi(&self, dpi: u16) -> Result<(), String> {
        match self.info.family {
            NinjutsoProtocolFamily::LegacyNordic { .. } => {
                let raw = encode_legacy_dpi_raw(dpi);
                let [lo, hi] = raw.to_le_bytes();
                let mut data = [0u8; 9];
                data[0] = 1; // 1 active stage
                data[1] = lo;
                data[2] = hi;
                let req = build_legacy_cmd(0x05, 0, 22, &data);
                self.device
                    .send_feature_report(&req)
                    .map_err(|e| format!("Ninjutso legacy set_dpi failed: {e}"))?;
                let sel = build_legacy_cmd(0x0E, 0, 22, &[0]);
                let _ = self.device.send_feature_report(&sel);
                Ok(())
            }
            NinjutsoProtocolFamily::PixArt { device_type } => {
                let active_slot = self
                    .pixart_query(0x1C, 1, &[])
                    .map(|r| r[8].min(3))
                    .unwrap_or(0);
                self.pixart_unlock(device_type, true);
                let res = if device_type == 0 {
                    let clamped = dpi.clamp(1, 45_000);
                    let [lo, hi] = clamped.to_le_bytes();
                    self.pixart_write(0x03, 1, &[active_slot, lo, hi, 0])
                } else {
                    let raw = encode_legacy_dpi_raw(dpi);
                    let [lo, hi] = raw.to_le_bytes();
                    self.pixart_write(0x03, 1, &[active_slot, lo, hi])
                };
                self.pixart_unlock(device_type, false);
                res
            }
            NinjutsoProtocolFamily::Cx248a { is_paw3370 } => {
                let req = build_cx_dpi_report(dpi, is_paw3370, next_cx_seq());
                self.device
                    .send_feature_report(&req)
                    .map_err(|e| format!("Ninjutso CX set_dpi failed: {e}"))
            }
            NinjutsoProtocolFamily::HoltekWired => {
                let code = encode_holtek_pmw3389_dpi(dpi);
                let req = build_holtek_feature(0x04, &[0x01, code, code]);
                self.device
                    .send_feature_report(&req)
                    .map_err(|e| format!("Ninjutso Holtek set_dpi failed: {e}"))
            }
        }
    }

    pub fn get_polling_rate(&self) -> Option<u16> {
        match self.info.family {
            NinjutsoProtocolFamily::LegacyNordic { is_8k } => {
                let dump = self.legacy_dump(0, is_8k).ok()?;
                if dump.len() < 34 {
                    return None;
                }
                Some(decode_legacy_polling(dump[9 + 24]))
            }
            NinjutsoProtocolFamily::PixArt { .. } => {
                let code = self.pixart_query(0x06, 1, &[]).ok()?[8];
                Some(decode_pixart_polling(code))
            }
            NinjutsoProtocolFamily::Cx248a { .. } | NinjutsoProtocolFamily::HoltekWired => None,
        }
    }

    pub fn set_polling_rate(&self, hz: u16) -> Result<(), String> {
        match self.info.family {
            NinjutsoProtocolFamily::LegacyNordic { .. } => {
                let req = build_legacy_cmd(0x0A, 0, 22, &[encode_legacy_polling(hz)]);
                self.device
                    .send_feature_report(&req)
                    .map_err(|e| format!("Ninjutso legacy set_polling_rate failed: {e}"))
            }
            NinjutsoProtocolFamily::PixArt { .. } => {
                self.pixart_write(0x05, 1, &[encode_pixart_polling(hz)])
            }
            NinjutsoProtocolFamily::Cx248a { .. } => {
                let div = encode_cx_polling_divider(hz);
                let req = build_cx_report(0x07, next_cx_seq(), &[0x01, 0x01, div]);
                self.device
                    .send_feature_report(&req)
                    .map_err(|e| format!("Ninjutso CX set_polling_rate failed: {e}"))
            }
            NinjutsoProtocolFamily::HoltekWired => {
                let code = encode_holtek_polling(hz);
                let req = build_holtek_feature(0x01, &[code]);
                self.device
                    .send_feature_report(&req)
                    .map_err(|e| format!("Ninjutso Holtek set_polling_rate failed: {e}"))
            }
        }
    }

    pub fn set_lod(&self, lod_mm: u8) -> Result<(), String> {
        match self.info.family {
            NinjutsoProtocolFamily::LegacyNordic { is_8k } => {
                let code = match lod_mm {
                    0 => if is_8k { 0 } else { 1 },
                    1 => 1,
                    _ => 2,
                };
                let req = build_legacy_cmd(0x0B, 0, 22, &[code]);
                self.device
                    .send_feature_report(&req)
                    .map_err(|e| format!("Ninjutso legacy set_lod failed: {e}"))
            }
            NinjutsoProtocolFamily::PixArt { .. } => {
                let code = lod_mm.min(2);
                self.pixart_write(0x07, 1, &[code])
            }
            NinjutsoProtocolFamily::Cx248a { .. } => {
                let dist = lod_mm.clamp(1, 2);
                let req = build_cx_report(0x09, next_cx_seq(), &[0x01, 0x01, dist]);
                self.device
                    .send_feature_report(&req)
                    .map_err(|e| format!("Ninjutso CX set_lod failed: {e}"))
            }
            NinjutsoProtocolFamily::HoltekWired => {
                let dist = lod_mm.min(2);
                let req = build_holtek_feature(0x09, &[dist]);
                self.device
                    .send_feature_report(&req)
                    .map_err(|e| format!("Ninjutso Holtek set_lod failed: {e}"))
            }
        }
    }

    pub fn set_debounce(&self, ms: u8) -> Result<(), String> {
        match self.info.family {
            NinjutsoProtocolFamily::LegacyNordic { .. } => {
                let level = encode_pixart_debounce(ms);
                let req = build_legacy_cmd(0x2D, 0, 22, &[level]);
                self.device
                    .send_feature_report(&req)
                    .map_err(|e| format!("Ninjutso legacy set_debounce failed: {e}"))
            }
            NinjutsoProtocolFamily::PixArt { .. } => {
                self.pixart_write(0x29, 1, &[encode_pixart_debounce(ms)])
            }
            NinjutsoProtocolFamily::Cx248a { .. } => {
                let clamped = ms.min(16);
                let req = build_cx_report(0x0A, next_cx_seq(), &[0x01, 0x01, clamped]);
                self.device
                    .send_feature_report(&req)
                    .map_err(|e| format!("Ninjutso CX set_debounce failed: {e}"))
            }
            NinjutsoProtocolFamily::HoltekWired => {
                let req = build_holtek_feature(0x0A, &[ms.clamp(2, 20)]);
                self.device
                    .send_feature_report(&req)
                    .map_err(|e| format!("Ninjutso Holtek set_debounce failed: {e}"))
            }
        }
    }

    pub fn set_sleep_secs(&self, secs: u16) -> Result<(), String> {
        match self.info.family {
            NinjutsoProtocolFamily::LegacyNordic { .. }
            | NinjutsoProtocolFamily::HoltekWired => Ok(()),
            NinjutsoProtocolFamily::PixArt { .. } => {
                let mins = ((secs + 59) / 60).clamp(1, 15) as u8;
                self.pixart_write(0x18, 1, &[mins])
            }
            NinjutsoProtocolFamily::Cx248a { .. } => {
                let mins = ((secs + 59) / 60).min(60) as u8;
                let req = build_cx_report(0x0B, next_cx_seq(), &[0x01, 0x02, mins, 0x01]);
                self.device
                    .send_feature_report(&req)
                    .map_err(|e| format!("Ninjutso CX set_sleep_secs failed: {e}"))
            }
        }
    }
}

pub fn probe_battery_for_kind(
    target_kind: &str,
    preferred: Option<ConnectionMode>,
) -> Option<(bool, u8)> {
    let client = NinjutsoHidClient::connect_for_kind(target_kind, preferred).ok()?;
    client.get_battery()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_all_ninjutso_native_families() {
        assert_eq!(
            classify_ninjutso_family("ninjutso-sora-v2"),
            Some(NinjutsoProtocolFamily::LegacyNordic { is_8k: false })
        );
        assert_eq!(
            classify_ninjutso_family("ninjutso-sora-v2-8k"),
            Some(NinjutsoProtocolFamily::LegacyNordic { is_8k: true })
        );
        assert_eq!(
            classify_ninjutso_family("ninjutso-sora-v3"),
            Some(NinjutsoProtocolFamily::PixArt { device_type: 0 })
        );
        assert_eq!(
            classify_ninjutso_family("ninjutso-ten"),
            Some(NinjutsoProtocolFamily::PixArt { device_type: 1 })
        );
        assert_eq!(
            classify_ninjutso_family("ninjutso-ten-air"),
            Some(NinjutsoProtocolFamily::PixArt { device_type: 1 })
        );
        assert_eq!(
            classify_ninjutso_family("ninjutso-ten-air-pro"),
            Some(NinjutsoProtocolFamily::PixArt { device_type: 2 })
        );
        assert_eq!(
            classify_ninjutso_family("ninjutso-katana-superlight"),
            Some(NinjutsoProtocolFamily::Cx248a { is_paw3370: true })
        );
        assert_eq!(
            classify_ninjutso_family("ninjutso-sora"),
            Some(NinjutsoProtocolFamily::Cx248a { is_paw3370: false })
        );
        assert_eq!(
            classify_ninjutso_family("ninjutso-katana"),
            Some(NinjutsoProtocolFamily::HoltekWired)
        );
        // CompX / pure-driverless models are excluded
        assert_eq!(classify_ninjutso_family("ninjutso-sora-4k"), None);
        assert_eq!(classify_ninjutso_family("ninjutso-origin-one-x"), None);
        assert_eq!(classify_ninjutso_family("ninjutso-vaxee-sora-4k"), None);
    }

    #[test]
    fn legacy_nordic_framing_and_checksum() {
        let bat = build_legacy_cmd(0x15, 0, 4, &[]);
        assert_eq!(bat[0], 0x05);
        assert_eq!(bat[1], 0x15);
        assert_eq!(bat[4], 0x01);
        assert_eq!(bat[7], 0x04);

        let mut dump = vec![0u8; LEGACY_DUMP_LEN_8K];
        dump[0] = LEGACY_RID_DUMP;
        dump[9 + 7] = 85;
        let sum = legacy_dump_checksum(&dump);
        let [lo, hi] = sum.to_le_bytes();
        dump[LEGACY_DUMP_LEN_8K - 2] = lo;
        dump[LEGACY_DUMP_LEN_8K - 1] = hi;
        assert!(verify_legacy_dump_checksum(&dump));

        assert_eq!(decode_legacy_dpi_raw(encode_legacy_dpi_raw(800)), 800);
        assert_eq!(decode_legacy_dpi_raw(encode_legacy_dpi_raw(1600)), 1600);
        assert_eq!(decode_legacy_polling(encode_legacy_polling(8000)), 8000);
        assert_eq!(decode_legacy_polling(encode_legacy_polling(4000)), 4000);
    }

    #[test]
    fn pixart_framing_and_ctrl_unlock() {
        let req = build_pixart_cmd(0x05, 1, &[encode_pixart_polling(8000)]);
        assert_eq!(&req[..9], &[0x06, 0x05, 0x00, 0x00, 0x01, 0x00, 0x01, 0x01, 0x04]);

        let unlock = build_pixart_ctrl(true);
        assert_eq!(&unlock[..6], &[0x03, 0x1B, 0x1A, 0x00, 0x00, 0x01]);
        let lock = build_pixart_ctrl(false);
        assert_eq!(&lock[..6], &[0x03, 0x1C, 0x1B, 0x00, 0x00, 0x01]);

        let get_pid = build_pixart_get_pid_cmd();
        assert_eq!(&get_pid[..5], &[0x06, 0xA7, 0x00, 0x00, 0x01]);
        let mut rsp = [0u8; PIXART_CMD_LEN];
        rsp[0] = PIXART_RID_CMD;
        rsp[1] = PIXART_CMD_GET_PID;
        rsp[8] = 0x01;
        rsp[9] = 0xEB;
        assert_eq!(parse_pixart_get_pid_response(&rsp), Some(0xEB01));
        rsp[8] = 0;
        rsp[9] = 0;
        assert_eq!(parse_pixart_get_pid_response(&rsp), None);
    }

    #[test]
    fn cx248a_katana_superlight_and_sora_og_packets() {
        // PAW3370: 800 -> 800/50 - 1 = 15; 12000 -> 12000/50 - 2000/100 - 1 = 219
        assert_eq!(encode_cx_dpi_raw(800, true), 15);
        assert_eq!(encode_cx_dpi_raw(12_000, true), 219);
        // PAW3395: 26000 -> 26000/50 - 1 = 519
        assert_eq!(encode_cx_dpi_raw(26_000, false), 519);

        let dpi_pkt = build_cx_dpi_report(800, true, 7);
        assert_eq!(dpi_pkt[0], 0x0C);
        assert_eq!(dpi_pkt[1], 0x01);
        assert_eq!(dpi_pkt[2], 0x05);
        assert_eq!(dpi_pkt[4], 7);
        assert_eq!(&dpi_pkt[5..11], &[0x01, 0x06, 0x11, 0x01, 15, 0]);
        assert_eq!(&dpi_pkt[21..23], &[15, 0]);

        assert_eq!(encode_cx_polling_divider(1000), 1);
        assert_eq!(encode_cx_polling_divider(500), 2);
        assert_eq!(encode_cx_polling_divider(250), 4);
        assert_eq!(encode_cx_polling_divider(125), 8);
    }

    #[test]
    fn holtek_katana_wired_feature_report() {
        let pkt = build_holtek_feature(0x01, &[encode_holtek_polling(1000)]);
        assert_eq!(pkt.len(), HOLTEK_REPORT_LEN);
        assert_eq!(&pkt[..3], &[0x00, 0x01, 0x04]);
        assert_eq!(encode_holtek_pmw3389_dpi(800), 15);
    }
}
