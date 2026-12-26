//! USB HID protocol driver for G-Wolves gaming mice.
//!
//! Primary-source wire specifications verified from:
//! - `mouse.xyz` WebHID bundle (`Config/env-models.json` v1.0.0.56 & `index-B5GXBerr.js`)
//! - Official G-Wolves Windows driver packages (BY8801, BY-COMBO3, Sonix NeoUsb, CompX JM01/JM03)
//! - `OpenMouse-Project/mouse-protocol` & `maximelonguepe/gwolves-battery-overlay`
//!
//! Supports all G-Wolves protocol families:
//! 1. **XVI=1 (`XviNew` & `XviOld`)**: VID `0x33E4`, 64-byte Feature Report `0x00` + Input Report `0x04`.
//! 2. **CompX XVI=0 (`0x33E4:0x3854` Receiver RS & `0x33E4:0x3850`) + JM01 (`0x25A7`) + JM03 (`0x33E4:0x001A/00AA`)**:
//!    Disambiguated by `(vid, pid, mid)` so shared MIDs (`11`, `12`, `23`) never collide across `0x3854` and `0x3850`.
//! 3. **SinoWealth (`BY-COMBO3` & `BY8801`)**: `0x258A` (`0x0017`, `0x0027`, `0x003E`, `0x0043`) &
//!    `0x33E4` (`0x0016..0x0022`, `0x6101..0x6102`), Usage Page `0xFF00`.
//! 4. **Sonix/Microdia NeoUsb**: VID `0x0C45` (`0x6553`, `0x6556`, `0x7643`), Usage Page `0x000C`, Usage `0x0001`.

use crate::hid_protocol::ConnectionMode;
use hidapi::{HidApi, HidDevice};
use std::thread;
use std::time::Duration;

pub const GWOLVES_VID: u16 = 0x33E4;
pub const GWOLVES_COMPX_RS_DONGLE_PID: u16 = 0x3854;
pub const GWOLVES_COMPX_840_DONGLE_PID: u16 = 0x3850;
pub const GWOLVES_JM03_DONGLE_PID: u16 = 0x001A;
pub const GWOLVES_JM03_WIRED_PID: u16 = 0x00AA;
pub const GWOLVES_JM03_CID: u8 = 0x03;

pub const GWOLVES_SINOWEALTH_VID: u16 = 0x258A;
pub const GWOLVES_SONIX_VID: u16 = 0x0C45;
pub const GWOLVES_COMPX_LEGACY_VID: u16 = 0x25A7;

pub const GWOLVES_XVI_REPORT_LEN: usize = 64;
pub const GWOLVES_XVI_DEVICE_ID: u8 = 0x02;
pub const GWOLVES_XVI_STATUS_OK: u8 = 0xA1;
pub const SONIX_CHECK_DEVICE_CMD: [u8; 8] = [0xAA, 0x55, 0xA5, 0x5A, 0xFF, 0x00, 0x33, 0xCC];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GwolvesProtocolFamily {
    XviNew,
    XviOld,
    SinoWealthByCombo3,
    SinoWealthBy8801,
    SonixNeoUsb,
}

impl GwolvesProtocolFamily {
    /// Returns `true` for wired-only G-Wolves families (SinoWealth BY-COMBO3/BY8801 and Sonix NeoUsb).
    pub fn is_wired_only(self) -> bool {
        matches!(
            self,
            Self::SinoWealthByCombo3 | Self::SinoWealthBy8801 | Self::SonixNeoUsb
        )
    }
}

#[derive(Debug, Clone)]
pub struct GwolvesDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
    pub family: GwolvesProtocolFamily,
}

pub struct GwolvesHidClient {
    device: HidDevice,
    pub info: GwolvesDeviceInfo,
}

/// Returns `true` if the `MouseSpec` protocol field routes this device to the G-Wolves driver.
pub fn is_gwolves_device_kind(kind: &str) -> bool {
    let proto = crate::mouse_specs::get_spec_for_device(kind).protocol;
    proto == "gwolves" || proto.starts_with("gwolves_")
}

/// Classifies a G-Wolves `device_kind` into its wire protocol family.
pub fn classify_gwolves_family(device_kind: &str) -> GwolvesProtocolFamily {
    match device_kind {
        "g-wolves-g302" => GwolvesProtocolFamily::SinoWealthBy8801,
        "g-wolves-g602-wired" | "g-wolves-skoll-sk-l-wired" => GwolvesProtocolFamily::SonixNeoUsb,
        "g-wolves-skoll-mini-sk-s-wired"
        | "g-wolves-hati-htm-classic-wired"
        | "g-wolves-hati-htm-ace-wired"
        | "g-wolves-hati-s-hts-ace-wired"
        | "g-wolves-hati-s-classic-wired"
        | "g-wolves-hsk-wired" => GwolvesProtocolFamily::SinoWealthByCombo3,
        "g-wolves-hts-plus-ace"
        | "g-wolves-htx-ace"
        | "g-wolves-hsk-pro-ace"
        | "g-wolves-hsk-plus-lite"
        | "g-wolves-hsk-plus-ace-2" => GwolvesProtocolFamily::XviOld,
        _ => GwolvesProtocolFamily::XviNew,
    }
}

/// Disambiguates G-Wolves CompX `XVI=0` and `JM03` shared dongles by `(vid, pid, mid)`.
/// Note: `0x33E4:0x3854` (Receiver RS) and `0x33E4:0x3850` (nRF52840 CompX) share MIDs `11`, `12`, `23`
/// for different models, so `pid` MUST be included in the match.
pub fn resolve_gwolves_compx_kind(vid: u16, pid: u16, mid: u8) -> Option<&'static str> {
    if vid != GWOLVES_VID {
        return None;
    }
    match pid {
        GWOLVES_COMPX_RS_DONGLE_PID => match mid {
            2 | 8 => Some("g-wolves-hts-plus-8k"),
            4 | 6 => Some("g-wolves-lycan-8k"),
            5 | 7 => Some("g-wolves-htx-ultra-8k"),
            9 => Some("g-wolves-fenrir-pro-8k"),
            10 => Some("g-wolves-htx-mini-8k"),
            11 => Some("g-wolves-hts-plus-pro-8k"),
            12 => Some("g-wolves-warg-8k"),
            13 => Some("g-wolves-htx-mini-asym-8k"),
            17 => Some("g-wolves-fenrir-asym-8k"),
            20 => Some("g-wolves-hsk-pro-v2-8k"),
            21 => Some("g-wolves-fen-max-asym-8k"),
            23 => Some("g-wolves-lupine-ii-8k"),
            // MID 15 is unreleased VUK Mini (explicitly excluded)
            _ => None,
        },
        GWOLVES_COMPX_840_DONGLE_PID => match mid {
            11 => Some("g-wolves-hts-ultra-8k"),
            12 => Some("g-wolves-fenrir-asym-8k"),
            23 => Some("g-wolves-htx-mini-8k"),
            _ => None,
        },
        GWOLVES_JM03_DONGLE_PID | GWOLVES_JM03_WIRED_PID => match mid {
            1 => Some("g-wolves-hati-s-ace-wireless"),
            2 => Some("g-wolves-hsk-plus-wireless"),
            3 => Some("g-wolves-hati-m-ace-wireless"),
            4 => Some("g-wolves-hts-plus-classic"),
            _ => None,
        },
        _ => None,
    }
}

/// Disambiguates shared SinoWealth `0x258A:0x0027` without hijacking Darmoshark `N1-6400` or other OEMs.
pub fn resolve_gwolves_sinowealth_0027(
    product_name: Option<&str>,
    sensor_code: Option<u16>,
) -> Option<&'static str> {
    if let Some(name) = product_name {
        let lower = name.to_ascii_lowercase();
        if lower.contains("darmoshark") || lower.contains("n1") || lower.contains("dream") || lower.contains("fantech") {
            return None;
        }
        if lower.contains("skoll") || lower.contains("sk-l") {
            return Some("g-wolves-skoll-sk-l-wired");
        }
        if lower.contains("htm") || lower.contains("hati") {
            return match sensor_code {
                Some(0x3389) => Some("g-wolves-hati-htm-ace-wired"),
                Some(0x3360) | None => Some("g-wolves-hati-htm-classic-wired"),
                _ => None,
            };
        }
    }
    match sensor_code {
        Some(0x3389) => Some("g-wolves-hati-htm-ace-wired"),
        Some(0x3360) => Some("g-wolves-hati-htm-classic-wired"),
        _ => None,
    }
}

// ---------------------------------------------------------------------------
// XVI=1 64-byte Feature Report wire-level codec helpers
// ---------------------------------------------------------------------------

/// Builds a 64-byte XVI=1 Feature Report frame (`Report ID 0x00` omitted for `hidapi` buffer `[0..64]`,
/// or index-aligned to `mouse.xyz` `Uint8Array(64)` where `buf[2] = device_id`, `buf[3] = class`,
/// `buf[4] = sub`, `buf[5] = cmd`).
pub fn build_xvi_frame(class: u8, sub: u8, cmd: u8, payload: &[u8]) -> [u8; GWOLVES_XVI_REPORT_LEN] {
    let mut buf = [0u8; GWOLVES_XVI_REPORT_LEN];
    buf[2] = GWOLVES_XVI_DEVICE_ID;
    buf[3] = class;
    buf[4] = sub;
    buf[5] = cmd;
    let n = payload.len().min(GWOLVES_XVI_REPORT_LEN - 6);
    buf[6..6 + n].copy_from_slice(&payload[..n]);
    buf
}

/// Builds XVI=1 firmware version query (`class=0x10, sub=0x00, cmd=0x81`).
pub fn build_xvi_fw_version_frame(device_id: u8) -> [u8; GWOLVES_XVI_REPORT_LEN] {
    let mut buf = build_xvi_frame(0x10, 0x00, 0x81, &[]);
    buf[2] = device_id;
    buf
}

/// Parses XVI=1 firmware version response (`hidIndex=0` at `buf[6]==0x81` or `hidIndex=1` at `buf[5]==0x81`).
pub fn parse_xvi_fw_version(buf: &[u8; GWOLVES_XVI_REPORT_LEN]) -> Option<(u8, String)> {
    if buf[6] == 0x81 {
        Some((0, format!("{}.{}.{}.{}", buf[7], buf[8], buf[9], buf[10])))
    } else if buf[5] == 0x81 {
        Some((1, format!("{}.{}.{}.{}", buf[6], buf[7], buf[8], buf[9])))
    } else {
        None
    }
}

/// Builds XVI=1 polling rate setter (`class=0x02, sub=0x01, cmd=0x00`).
pub fn build_xvi_polling_set(profile: u8, code: u8, is_new_protocol: bool) -> [u8; GWOLVES_XVI_REPORT_LEN] {
    if is_new_protocol {
        build_xvi_frame(0x02, 0x01, 0x00, &[profile, code])
    } else {
        build_xvi_frame(0x02, 0x01, 0x00, &[code])
    }
}

/// Builds XVI=1 LOD setter (`class=0x02, sub=0x01, cmd=0x08`).
/// Encodes `< 1.0 mm` (e.g. `0.7 mm`) as `(mm * 10) | 0x80` per `mouse.xyz` (`r>=1 ? r : r*10|128`).
pub fn build_xvi_lod_set(profile: u8, lod_mm: f32, is_new_protocol: bool) -> [u8; GWOLVES_XVI_REPORT_LEN] {
    let lod_byte = if lod_mm >= 1.0 {
        lod_mm.round() as u8
    } else {
        ((lod_mm * 10.0).round() as u8) | 0x80
    };
    if is_new_protocol {
        build_xvi_frame(0x02, 0x01, 0x08, &[profile, lod_byte])
    } else {
        build_xvi_frame(0x02, 0x01, 0x08, &[lod_byte])
    }
}

/// Builds XVI=1 sleep timer setter (`class=0x03, sub=0x00, cmd=0x07`), big-endian seconds.
pub fn build_xvi_sleep_set(profile: u8, seconds: u16, is_new_protocol: bool) -> [u8; GWOLVES_XVI_REPORT_LEN] {
    let hi = (seconds >> 8) as u8;
    let lo = (seconds & 0xFF) as u8;
    if is_new_protocol {
        build_xvi_frame(0x03, 0x00, 0x07, &[profile, hi, lo])
    } else {
        build_xvi_frame(0x03, 0x00, 0x07, &[hi, lo])
    }
}

/// Builds XVI=1 legacy (`setReportOld`) battery query (`buf[1]=2, buf[2]=143 (0x8F), buf[3]=0`).
pub fn build_xvi_old_battery_frame() -> [u8; GWOLVES_XVI_REPORT_LEN] {
    let mut buf = [0u8; GWOLVES_XVI_REPORT_LEN];
    buf[1] = 0x02;
    buf[2] = 0x8F;
    buf[3] = 0x00;
    buf
}

/// Parses XVI=1 legacy battery response (`0xA1 0x02 0x8F` at offset 0 or 1) -> `(percent, is_charging)`.
pub fn parse_xvi_old_battery(buf: &[u8; GWOLVES_XVI_REPORT_LEN]) -> Option<(u8, bool)> {
    if buf[1] == GWOLVES_XVI_STATUS_OK && buf[2] == 0x02 && buf[3] == 0x8F {
        Some((buf[5].min(100), buf[6] != 0))
    } else if buf[0] == GWOLVES_XVI_STATUS_OK && buf[1] == 0x02 && buf[2] == 0x8F {
        Some((buf[4].min(100), buf[5] != 0))
    } else {
        None
    }
}

/// Builds XVI=1 new-protocol battery query (`class=0x00, sub=0x00, cmd=0x83`).
pub fn build_xvi_new_battery_frame() -> [u8; GWOLVES_XVI_REPORT_LEN] {
    build_xvi_frame(0x00, 0x00, 0x83, &[])
}

/// Parses XVI=1 new-protocol battery response (`hidIndex=0` at `buf[6]==0x83` or `hidIndex=1` at `buf[5]==0x83`) -> `(is_charging, percent)`.
pub fn parse_xvi_new_battery(buf: &[u8; GWOLVES_XVI_REPORT_LEN]) -> Option<(bool, u8)> {
    if buf[6] == 0x83 && buf[7] <= 100 {
        Some((buf[8] != 0, buf[7]))
    } else if buf[5] == 0x83 && buf[6] <= 100 {
        Some((buf[7] != 0, buf[6]))
    } else {
        None
    }
}

impl GwolvesHidClient {
    pub fn open_for_device(api: &HidApi, device_kind: &str) -> Result<Self, String> {
        let spec = crate::mouse_specs::get_spec_for_device(device_kind);
        let vid = spec
            .vendor_id_u16()
            .ok_or_else(|| format!("Missing vendorId for {device_kind}"))?;
        let family = classify_gwolves_family(device_kind);

        let mut target_pids: Vec<(u16, ConnectionMode)> = Vec::new();
        for p in spec.wired_pids_u16() {
            target_pids.push((p, ConnectionMode::Wired));
        }
        for p in spec.wireless_pids_u16() {
            target_pids.push((p, ConnectionMode::Wireless24G));
        }

        for dev_info in api.device_list() {
            if dev_info.vendor_id() != vid {
                continue;
            }
            let pid = dev_info.product_id();
            let Some((_, mode)) = target_pids.iter().find(|(p, _)| *p == pid) else {
                continue;
            };
            let up = dev_info.usage_page();
            let matches_interface = match family {
                GwolvesProtocolFamily::SonixNeoUsb => up == 0x000C && dev_info.usage() == 0x0001,
                GwolvesProtocolFamily::SinoWealthByCombo3 | GwolvesProtocolFamily::SinoWealthBy8801 => {
                    up == 0xFF00
                }
                GwolvesProtocolFamily::XviNew | GwolvesProtocolFamily::XviOld => up >= 0xFF00,
            };
            if !matches_interface {
                continue;
            }
            let device = dev_info
                .open_device(api)
                .map_err(|e| format!("Failed to open G-Wolves HID {vid:04X}:{pid:04X}: {e}"))?;
            let product_name = dev_info
                .product_string()
                .unwrap_or(&spec.display_name)
                .to_string();
            return Ok(Self {
                device,
                info: GwolvesDeviceInfo {
                    vid,
                    pid,
                    connection_mode: *mode,
                    device_kind: device_kind.to_string(),
                    product_name,
                    family,
                },
            });
        }

        Err(format!("No matching G-Wolves HID interface found for {device_kind}"))
    }

    pub fn query_xvi_firmware(&self) -> Result<String, String> {
        let mut tx = [0u8; GWOLVES_XVI_REPORT_LEN + 1];
        let frame = build_xvi_fw_version_frame(GWOLVES_XVI_DEVICE_ID);
        tx[1..].copy_from_slice(&frame);
        self.device
            .send_feature_report(&tx)
            .map_err(|e| format!("XVI send_feature_report failed: {e}"))?;
        thread::sleep(Duration::from_millis(100));
        let mut rx = [0u8; GWOLVES_XVI_REPORT_LEN + 1];
        let n = self
            .device
            .get_feature_report(&mut rx)
            .map_err(|e| format!("XVI get_feature_report failed: {e}"))?;
        if n < GWOLVES_XVI_REPORT_LEN {
            return Err(format!("Short XVI feature report ({n} bytes)"));
        }
        let mut body = [0u8; GWOLVES_XVI_REPORT_LEN];
        body.copy_from_slice(&rx[1..=GWOLVES_XVI_REPORT_LEN]);
        parse_xvi_fw_version(&body)
            .map(|(_, ver)| ver)
            .ok_or_else(|| "Unrecognized XVI firmware response".to_string())
    }

    /// Queries `(is_charging, battery_percent)` for wireless XVI G-Wolves mice.
    /// Returns `None` for wired-only SinoWealth/Sonix models or if the mouse is asleep/unreachable.
    pub fn get_battery(&self) -> Option<(bool, u8)> {
        if self.info.family.is_wired_only() {
            return None;
        }
        let frame = match self.info.family {
            GwolvesProtocolFamily::XviOld => build_xvi_old_battery_frame(),
            GwolvesProtocolFamily::XviNew => build_xvi_new_battery_frame(),
            _ => return None,
        };
        let mut tx = [0u8; GWOLVES_XVI_REPORT_LEN + 1];
        tx[1..].copy_from_slice(&frame);
        self.device.send_feature_report(&tx).ok()?;
        thread::sleep(Duration::from_millis(40));
        let mut rx = [0u8; GWOLVES_XVI_REPORT_LEN + 1];
        let n = self.device.get_feature_report(&mut rx).ok()?;
        if n < GWOLVES_XVI_REPORT_LEN {
            return None;
        }
        let mut body = [0u8; GWOLVES_XVI_REPORT_LEN];
        body.copy_from_slice(&rx[1..=GWOLVES_XVI_REPORT_LEN]);
        match self.info.family {
            GwolvesProtocolFamily::XviOld => {
                parse_xvi_old_battery(&body).map(|(pct, chg)| (chg, pct))
            }
            GwolvesProtocolFamily::XviNew => parse_xvi_new_battery(&body),
            _ => None,
        }
    }

    /// Background battery probe for `collection.rs::probe_background_battery`.
    pub fn probe_battery_for_kind(
        device_kind: &str,
    ) -> Option<(bool, u8, ConnectionMode, Option<u16>)> {
        if classify_gwolves_family(device_kind).is_wired_only() {
            return None;
        }
        let api = HidApi::new().ok()?;
        let client = Self::open_for_device(&api, device_kind).ok()?;
        let mode = client.info.connection_mode;
        let (chg, pct) = client.get_battery()?;
        Some((chg, pct, mode, None))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compx_shared_dongles_disambiguate_colliding_mids() {
        // MID 11, 12, 23 exist on BOTH 0x3854 (Receiver RS) and 0x3850 (nRF52840 CompX)
        assert_eq!(resolve_gwolves_compx_kind(0x33E4, 0x3854, 11), Some("g-wolves-hts-plus-pro-8k"));
        assert_eq!(resolve_gwolves_compx_kind(0x33E4, 0x3850, 11), Some("g-wolves-hts-ultra-8k"));

        assert_eq!(resolve_gwolves_compx_kind(0x33E4, 0x3854, 12), Some("g-wolves-warg-8k"));
        assert_eq!(resolve_gwolves_compx_kind(0x33E4, 0x3850, 12), Some("g-wolves-fenrir-asym-8k"));

        assert_eq!(resolve_gwolves_compx_kind(0x33E4, 0x3854, 23), Some("g-wolves-lupine-ii-8k"));
        assert_eq!(resolve_gwolves_compx_kind(0x33E4, 0x3850, 23), Some("g-wolves-htx-mini-8k"));

        // Unreleased VUK Mini (MID 15) must remain excluded
        assert_eq!(resolve_gwolves_compx_kind(0x33E4, 0x3854, 15), None);

        // LYCAN 8K (PAW3950 MID 4, PAW3955 MID 6)
        assert_eq!(resolve_gwolves_compx_kind(0x33E4, 0x3854, 4), Some("g-wolves-lycan-8k"));
        assert_eq!(resolve_gwolves_compx_kind(0x33E4, 0x3854, 6), Some("g-wolves-lycan-8k"));

        // JM03 3370 quartet on 0x33E4:0x001A / 0x00AA
        assert_eq!(resolve_gwolves_compx_kind(0x33E4, 0x001A, 1), Some("g-wolves-hati-s-ace-wireless"));
        assert_eq!(resolve_gwolves_compx_kind(0x33E4, 0x00AA, 2), Some("g-wolves-hsk-plus-wireless"));
        assert_eq!(resolve_gwolves_compx_kind(0x33E4, 0x001A, 3), Some("g-wolves-hati-m-ace-wireless"));
        assert_eq!(resolve_gwolves_compx_kind(0x33E4, 0x00AA, 4), Some("g-wolves-hts-plus-classic"));
    }

    #[test]
    fn sinowealth_0027_never_hijacks_darmoshark_or_other_oems() {
        assert_eq!(resolve_gwolves_sinowealth_0027(Some("Darmoshark N1-6400"), Some(0x3360)), None);
        assert_eq!(resolve_gwolves_sinowealth_0027(Some("Fantech Helios UX3"), None), None);
        assert_eq!(
            resolve_gwolves_sinowealth_0027(Some("G-Wolves Skoll SK-L"), Some(0x3360)),
            Some("g-wolves-skoll-sk-l-wired")
        );
        assert_eq!(
            resolve_gwolves_sinowealth_0027(Some("G-Wolves Hati HTM"), Some(0x3389)),
            Some("g-wolves-hati-htm-ace-wired")
        );
    }

    #[test]
    fn xvi_wire_codecs_roundtrip() {
        let mut resp = [0u8; GWOLVES_XVI_REPORT_LEN];
        resp[6] = 0x81;
        resp[7] = 1;
        resp[8] = 0;
        resp[9] = 0;
        resp[10] = 39;
        assert_eq!(parse_xvi_fw_version(&resp), Some((0, "1.0.0.39".to_string())));

        let lod_07 = build_xvi_lod_set(0, 0.7, true);
        assert_eq!(lod_07[5], 0x08);
        assert_eq!(lod_07[7], 7 | 0x80);

        let sleep = build_xvi_sleep_set(0, 300, true);
        assert_eq!(sleep[7], 0x01);
        assert_eq!(sleep[8], 0x2C);

        let mut bat = [0u8; GWOLVES_XVI_REPORT_LEN];
        bat[1] = GWOLVES_XVI_STATUS_OK;
        bat[2] = 0x02;
        bat[3] = 0x8F;
        bat[5] = 85;
        bat[6] = 1;
        assert_eq!(parse_xvi_old_battery(&bat), Some((85, true)));

        let mut new_bat = [0u8; GWOLVES_XVI_REPORT_LEN];
        new_bat[0] = GWOLVES_XVI_STATUS_OK;
        new_bat[5] = 0x83;
        new_bat[6] = 72;
        new_bat[7] = 1;
        assert_eq!(parse_xvi_new_battery(&new_bat), Some((true, 72)));
        assert!(GwolvesProtocolFamily::SinoWealthByCombo3.is_wired_only());
        assert!(GwolvesProtocolFamily::SonixNeoUsb.is_wired_only());
        assert!(!GwolvesProtocolFamily::XviNew.is_wired_only());
    }

    #[test]
    fn all_gwolves_shared_dongle_full_hid_specs_are_reachable() {
        let shared_dongle_pids = [
            GWOLVES_COMPX_RS_DONGLE_PID,
            GWOLVES_COMPX_840_DONGLE_PID,
            GWOLVES_JM03_DONGLE_PID,
            GWOLVES_JM03_WIRED_PID,
        ];
        for kind in crate::mouse_specs::ALL_SUPPORTED_DEVICE_KINDS {
            let spec = crate::mouse_specs::get_spec_for_device(kind);
            if spec.brand_name() != "G-Wolves" || spec.support_level != "full_hid" || spec.protocol != "compx" {
                continue;
            }
            for pid in spec.wireless_pids_u16() {
                if shared_dongle_pids.contains(&pid) {
                    let reachable = (0u8..=255).any(|mid| resolve_gwolves_compx_kind(GWOLVES_VID, pid, mid) == Some(*kind));
                    assert!(
                        reachable,
                        "G-Wolves full_hid compx spec '{kind}' lists shared dongle PID 0x{pid:04X} but is unreachable in resolve_gwolves_compx_kind"
                    );
                }
            }
        }
    }
}
