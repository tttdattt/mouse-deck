//! Unified AJAZZ multi-dialect USB HID protocol driver.
//!
//! Covers all 4 AJAZZ-specific unencrypted USB HID dialects verified from primary sources
//! (official AJAZZ WebHID bundles, unpacked `AJAZZ Driver (X)` / `AJAZZ Driver (W1)` installers,
//! `OpenMouse-Project/mouse-protocol`, `Rockeyxx/aj179-linux`, `Aiacos/ajazz-control-center`):
//!
//! 1. **Driver (X) / XCGaming (`AjazzDialect::DriverX`)**
//!    - VID `0x248A` (wired `0x5C2E`/`0x5D2E`/`0x5E2E`, dongle `0x5C2F`) & alt dongle VID `0x249A` (`0x5C2F`)
//!    - Interface `MI_02` (or Usage Page `0xFF01`, Usage `0x0010`), unnumbered 32-byte input/output reports
//!    - Models: AJ159/P/MC/P MC/P-3950, AJ179/P/P-3950/V2/V2 MAX, AJ139 PRO/V2 PRO
//! 2. **YJX2012 / NACODEX / K-snake (`AjazzDialect::Yjx2012`)**
//!    - Wired VID `0xA8A4` / `0xA8A7`, Dongle VID `0xA8A5` / `0xA8A9`
//!    - Usage Page `0xFF01`, Usage `0x0010`, Output Report `0xF0` (63-byte body)
//!    - Models: AJ139 V2 MC, AJ139P V3 MC/MAX, AJ139 AI SE, AJ159 V2 SE, AJ179P V3 MC,
//!      AJ039 V2/V3, NJ07/MC/MC PRO/V2, NJ08/MC/MC PRO/V2/NJ08P SE
//! 3. **NearLink / Driver (W1) (`AjazzDialect::NearLinkW1`)**
//!    - VID `0x7768`, Interface `MI_01` (HiSilicon BS25/BS2X), 64-byte Feature Reports
//!    - Unique PIDs per model (`0x6D25/0x6425`..`0x6D32/0x6432`) — zero keyboard collisions
//!    - Models: AJ159 NL/NLP, AJ179 NL/NLP, AJ179 V2 NL/NLP, AJ139 V2 NL/NLP
//! 4. **AJ200 / AJ200P AI (`AjazzDialect::Aj200Ai`)**
//!    - VID `0x363C`, Usage Page `0xFFA0`, Usage `0x0002`, Output Report `0x0B` (127-byte body)
//!    - Unique PIDs per model (`0xED00`..`0xFC26`)
//!    - Models: all 8 AJ200 / AJ200P NL AI SKUs
//!
//! Note: AJAZZ CompX (`VID 0x3554` CID=20 MID 1..19), Royuan (`VID 0x3151`), and SZSLXD (`VID 0x1D57`/`0x25A7`)
//! models are handled by `compx_protocol.rs`, `royuan_protocol.rs`, and `x11_protocol.rs` respectively.

use crate::hid_protocol::ConnectionMode;
use hidapi::{HidApi, HidDevice};
use std::thread;
use std::time::Duration;

// Primary-source Vendor IDs
pub const AJAZZ_DRIVER_X_VID: u16 = 0x248A;
pub const AJAZZ_DRIVER_X_ALT_DONGLE_VID: u16 = 0x249A;
pub const AJAZZ_YJX_WIRED_VID: u16 = 0xA8A4;
pub const AJAZZ_YJX_DONGLE_VID: u16 = 0xA8A5;
pub const AJAZZ_YJX_ALT_WIRED_VID: u16 = 0xA8A7;
pub const AJAZZ_YJX_ALT_DONGLE_VID: u16 = 0xA8A9;
pub const AJAZZ_NEARLINK_W1_VID: u16 = 0x7768;
pub const AJAZZ_AJ200_VID: u16 = 0x363C;

// Usage pages / usages
pub const YJX_USAGE_PAGE: u16 = 0xFF01;
pub const YJX_USAGE: u16 = 0x0010;
pub const AJ200_USAGE_PAGE: u16 = 0xFFA0;
pub const AJ200_USAGE: u16 = 0x0002;

// Report sizes & IDs
pub const DRIVER_X_REPORT_LEN: usize = 33; // Report ID 0x00 + 32-byte payload
pub const YJX_REPORT_ID: u8 = 0xF0;
pub const YJX_REPORT_LEN: usize = 64; // Report ID 0xF0 + 63-byte body
pub const NEARLINK_REPORT_LEN: usize = 65; // Report ID 0x00 + 64-byte payload
pub const AJ200_REPORT_ID: u8 = 0x0B;
pub const AJ200_REPORT_LEN: usize = 128; // Report ID 0x0B + 127-byte body

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AjazzDialect {
    DriverX,
    Yjx2012,
    NearLinkW1,
    Aj200Ai,
}

#[derive(Debug, Clone)]
pub struct AjazzDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub dialect: AjazzDialect,
    pub connection_mode: ConnectionMode,
    pub device_kind: String,
    pub product_name: String,
}

pub struct AjazzHidClient {
    device: HidDevice,
    pub info: AjazzDeviceInfo,
}

pub fn is_ajazz_device_kind(kind: &str) -> bool {
    crate::mouse_specs::get_spec_for_device(kind).protocol == "ajazz"
}

/// Returns `true` if `(vid, pid)` belongs to a shared AJAZZ Driver (X) or YJX2012 endpoint
/// (including alt dongle VIDs `0x249A`, `0xA8A5`, `0xA8A9`) that requires dynamic ID probing.
pub fn is_ajazz_shared_usb_device(vid: u16, pid: u16) -> bool {
    vid == AJAZZ_DRIVER_X_ALT_DONGLE_VID
        || (vid == AJAZZ_DRIVER_X_VID && matches!(pid, 0x5C2E | 0x5D2E | 0x5E2E | 0x5C2F))
        || matches!(
            vid,
            AJAZZ_YJX_WIRED_VID
                | AJAZZ_YJX_DONGLE_VID
                | AJAZZ_YJX_ALT_WIRED_VID
                | AJAZZ_YJX_ALT_DONGLE_VID
        )
}

/// Extracts an ASCII identifier from a Driver (X) `GET_DEV_ID` response and maps it via `resolve_driver_x_dev_id`.
pub fn parse_driver_x_dev_id_response(resp: &[u8]) -> Option<&'static str> {
    if resp.len() < 6 {
        return None;
    }
    let slice = &resp[4..resp.len().min(20)];
    let end = slice.iter().position(|&b| b == 0).unwrap_or(slice.len());
    let s = std::str::from_utf8(&slice[..end]).ok()?.trim();
    resolve_driver_x_dev_id(s)
}

/// Extracts an ASCII firmware ID from a YJX2012 `0xF0` `GET_FW_ID` response and maps it via `resolve_yjx_fw_id`.
pub fn parse_yjx_fw_id_response(resp: &[u8]) -> Option<&'static str> {
    if resp.len() < 6 {
        return None;
    }
    let off = if resp[0] == YJX_REPORT_ID { 1 } else { 0 };
    let start = off + 2;
    if start >= resp.len() {
        return None;
    }
    let slice = &resp[start..resp.len().min(start + 32)];
    let end = slice.iter().position(|&b| b == 0).unwrap_or(slice.len());
    let s = std::str::from_utf8(&slice[..end]).ok()?.trim();
    resolve_yjx_fw_id(s)
}

/// Determines the AJAZZ HID dialect from a USB Vendor ID.
pub fn dialect_for_vid(vid: u16) -> Option<AjazzDialect> {
    match vid {
        AJAZZ_DRIVER_X_VID | AJAZZ_DRIVER_X_ALT_DONGLE_VID => Some(AjazzDialect::DriverX),
        AJAZZ_YJX_WIRED_VID
        | AJAZZ_YJX_DONGLE_VID
        | AJAZZ_YJX_ALT_WIRED_VID
        | AJAZZ_YJX_ALT_DONGLE_VID => Some(AjazzDialect::Yjx2012),
        AJAZZ_NEARLINK_W1_VID => Some(AjazzDialect::NearLinkW1),
        AJAZZ_AJ200_VID => Some(AjazzDialect::Aj200Ai),
        _ => None,
    }
}

/// Returns candidate `(vid, pid, is_wired)` tuples for a given AJAZZ spec.
pub fn candidate_usb_pairs(spec: &crate::mouse_specs::MouseSpec) -> Vec<(u16, u16, bool)> {
    let Some(base_vid) = spec.vendor_id_u16() else {
        return Vec::new();
    };
    let mut vids_wired = vec![base_vid];
    let mut vids_wireless = vec![base_vid];
    match base_vid {
        AJAZZ_DRIVER_X_VID => {
            vids_wireless.push(AJAZZ_DRIVER_X_ALT_DONGLE_VID);
        }
        AJAZZ_YJX_WIRED_VID => {
            vids_wireless = vec![AJAZZ_YJX_DONGLE_VID];
        }
        AJAZZ_YJX_ALT_WIRED_VID => {
            vids_wireless = vec![AJAZZ_YJX_ALT_DONGLE_VID];
        }
        _ => {}
    }
    let _ = &mut vids_wired;
    let mut out = Vec::new();
    for &v in &vids_wired {
        for pid in spec.wired_pids_u16() {
            out.push((v, pid, true));
        }
    }
    for &v in &vids_wireless {
        for pid in spec.wireless_pids_u16() {
            out.push((v, pid, false));
        }
    }
    out
}

/// Disambiguates Driver (X) shared VID/PID (`0x248A:0x5C2E/5D2E/5E2E`, `0x248A/0x249A:0x5C2F`)
/// using the `dev_id` string returned by the device (`M129`, `M620`, `M630`, `M179`, `M603`, `M139`, `P630`, `P179`).
pub fn resolve_driver_x_dev_id(dev_id: &str) -> Option<&'static str> {
    match dev_id.trim().to_ascii_uppercase().as_str() {
        "M129" => Some("ajazz-aj139-pro"),
        "M139" => Some("ajazz-aj139-v2-pro"),
        "M620" => Some("ajazz-aj159"),
        "M620P" => Some("ajazz-aj159p"),
        "M630" => Some("ajazz-aj159-mc"),
        "M630P" => Some("ajazz-aj159p-mc"),
        "P630" => Some("ajazz-aj159p-3950"),
        "M179" | "M603" => Some("ajazz-aj179"),
        "M179P" => Some("ajazz-aj179p"),
        "P179" => Some("ajazz-aj179p-3950"),
        "M179V2" => Some("ajazz-aj179-v2"),
        "M179V2MAX" => Some("ajazz-aj179-v2-max"),
        _ => None,
    }
}

/// Disambiguates YJX2012 / NACODEX shared PIDs (`0x2255`, `0x2266`) via firmware ID string.
pub fn resolve_yjx_fw_id(fw_id: &str) -> Option<&'static str> {
    let s = fw_id.trim();
    match s {
        "20250903170105" | "20260924151905" => Some("ajazz-aj139-v2-mc"),
        "20251009180436" => Some("ajazz-aj139p-v3-mc"),
        "20251008133336" => Some("ajazz-aj139p-v3-max"),
        "2026063016290000-M3-S203" => Some("ajazz-aj139-ai-se"),
        "202606161502000-G90-S203" => Some("ajazz-aj159-v2-se"),
        "20251226101006" => Some("ajazz-aj179p-v3-mc"),
        "20260317180000-AJ39-S203" => Some("ajazz-aj039-v2"),
        "20261008160300-M4V2-S203" => Some("ajazz-aj039-v3"),
        "20251225102600-NJ07-S203" | "20260414201800-NJ07-S203" => Some("ajazz-nj07"),
        "20251225102600-NJ07-3311" | "20251225102600-NJ07-3315" => Some("ajazz-nj07-mc"),
        "20260112173700-ARJ2-3311" => Some("ajazz-nj07-mc-pro"),
        "20260519181800-ARJ2-3311" => Some("ajazz-nj07-v2"),
        "20251225190900-NJ08-S203" => Some("ajazz-nj08"),
        "20251225102600-NJ08-3311" => Some("ajazz-nj08-mc"),
        "20260112173700-ARJ3-3311" => Some("ajazz-nj08-mc-pro"),
        "20260519103100-ARJ3-3311" => Some("ajazz-nj08-v2"),
        "20260601000000-NJ08P-SE" => Some("ajazz-nj08p-se"),
        _ => None,
    }
}

/// Encodes polling rate (Hz) to Driver (X) / NearLink W1 code.
pub fn encode_driver_x_polling(hz: u16) -> u8 {
    match hz {
        8000..=u16::MAX => 0x06,
        4000..=7999 => 0x05,
        2000..=3999 => 0x04,
        1000..=1999 => 0x03,
        500..=999 => 0x02,
        250..=499 => 0x01,
        _ => 0x00,
    }
}

/// Decodes Driver (X) / NearLink W1 polling rate code to Hz.
pub fn decode_driver_x_polling(code: u8) -> u16 {
    match code {
        0x06 => 8000,
        0x05 => 4000,
        0x04 => 2000,
        0x03 => 1000,
        0x02 => 500,
        0x01 => 250,
        0x00 => 125,
        _ => 1000,
    }
}

/// Encodes polling rate (Hz) to YJX2012 / NACODEX V1 code (`0x01`=1000, `0x02`=500, `0x04`=250, `0x08`=125).
pub fn encode_yjx_polling(hz: u16) -> u8 {
    match hz {
        1000..=u16::MAX => 0x01,
        500..=999 => 0x02,
        250..=499 => 0x04,
        _ => 0x08,
    }
}

/// Decodes YJX2012 / NACODEX V1 polling rate code to Hz.
pub fn decode_yjx_polling(code: u8) -> u16 {
    match code {
        0x01 => 1000,
        0x02 => 500,
        0x04 => 250,
        0x08 => 125,
        _ => 1000,
    }
}

/// Builds a Driver (X) 33-byte Windows `hidapi` write packet (`[0x00, cmd, sub, len, payload...]`).
pub fn build_driver_x_frame(cmd: u8, sub: u8, payload: &[u8]) -> [u8; DRIVER_X_REPORT_LEN] {
    let mut buf = [0u8; DRIVER_X_REPORT_LEN];
    buf[0] = 0x00;
    buf[1] = cmd;
    buf[2] = sub;
    let len = payload.len().min(28);
    buf[3] = len as u8;
    buf[4..4 + len].copy_from_slice(&payload[..len]);
    // Byte 32: simple additive checksum over bytes 1..32
    let mut sum = 0u8;
    for &b in &buf[1..32] {
        sum = sum.wrapping_add(b);
    }
    buf[32] = sum;
    buf
}

/// Builds a YJX2012 / NACODEX 64-byte Output Report (`Report ID 0xF0` + 63-byte body).
pub fn build_yjx_frame(cmd: u8, payload: &[u8]) -> [u8; YJX_REPORT_LEN] {
    let mut buf = [0u8; YJX_REPORT_LEN];
    buf[0] = YJX_REPORT_ID;
    buf[1] = cmd;
    let len = payload.len().min(61);
    buf[2..2 + len].copy_from_slice(&payload[..len]);
    buf
}

/// Builds a NearLink W1 65-byte Feature Report (`Report ID 0x00` + 64-byte payload).
pub fn build_nearlink_frame(cmd: u8, payload: &[u8]) -> [u8; NEARLINK_REPORT_LEN] {
    let mut buf = [0u8; NEARLINK_REPORT_LEN];
    buf[0] = 0x00;
    buf[1] = cmd;
    let len = payload.len().min(62);
    buf[2..2 + len].copy_from_slice(&payload[..len]);
    buf
}

/// Builds an AJ200 / AJ200P AI 128-byte Output Report (`Report ID 0x0B` + 127-byte body).
pub fn build_aj200_frame(cmd: u8, payload: &[u8]) -> [u8; AJ200_REPORT_LEN] {
    let mut buf = [0u8; AJ200_REPORT_LEN];
    buf[0] = AJ200_REPORT_ID;
    buf[1] = cmd;
    let len = payload.len().min(125);
    buf[2..2 + len].copy_from_slice(&payload[..len]);
    buf
}

impl AjazzHidClient {
    /// Dynamically enumerates connected AJAZZ devices, probing Driver (X) `dev_id` and YJX2012
    /// `fw_id` on shared VID/PIDs (including dongle VIDs `0x249A`, `0xA8A5`, `0xA8A9`).
    pub fn detect_devices(api: &HidApi) -> Vec<AjazzDeviceInfo> {
        let mut out = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for dev_info in api.device_list() {
            let vid = dev_info.vendor_id();
            let pid = dev_info.product_id();
            let Some(dialect) = dialect_for_vid(vid) else {
                continue;
            };
            if vid == AJAZZ_DRIVER_X_VID && !matches!(pid, 0x5C2E | 0x5D2E | 0x5E2E | 0x5C2F) {
                continue;
            }
            let iface_ok = match dialect {
                AjazzDialect::Yjx2012 => {
                    (dev_info.usage_page() == YJX_USAGE_PAGE && dev_info.usage() == YJX_USAGE)
                        || dev_info.usage_page() >= 0xFF00
                }
                AjazzDialect::Aj200Ai => {
                    (dev_info.usage_page() == AJ200_USAGE_PAGE && dev_info.usage() == AJ200_USAGE)
                        || dev_info.usage_page() >= 0xFF00
                }
                AjazzDialect::DriverX => {
                    dev_info.interface_number() == 2 || dev_info.usage_page() >= 0xFF00
                }
                AjazzDialect::NearLinkW1 => {
                    dev_info.interface_number() == 1 || dev_info.usage_page() >= 0xFF00
                }
            };
            if !iface_ok {
                continue;
            }
            let prod = dev_info.product_string().unwrap_or("");
            let (kind, mode) = match dialect {
                AjazzDialect::DriverX => {
                    let is_dongle = vid == AJAZZ_DRIVER_X_ALT_DONGLE_VID || pid == 0x5C2F;
                    let mode = if is_dongle {
                        ConnectionMode::Wireless24G
                    } else {
                        ConnectionMode::Wired
                    };
                    let probed = dev_info.open_device(api).ok().and_then(|dev| {
                        let req = build_driver_x_frame(0x02, 0x00, &[]);
                        dev.write(&req).ok()?;
                        thread::sleep(Duration::from_millis(20));
                        let mut resp = [0u8; 32];
                        let n = dev.read_timeout(&mut resp, 120).ok()?;
                        parse_driver_x_dev_id_response(&resp[..n])
                    });
                    let kind = probed
                        .or_else(|| {
                            crate::mouse_specs::find_spec_for_usb_device(
                                AJAZZ_DRIVER_X_VID,
                                pid,
                                Some(prod),
                            )
                            .map(|(k, _)| k)
                        })
                        .unwrap_or("ajazz-aj159");
                    (kind, mode)
                }
                AjazzDialect::Yjx2012 => {
                    let is_dongle = matches!(vid, AJAZZ_YJX_DONGLE_VID | AJAZZ_YJX_ALT_DONGLE_VID);
                    let mode = if is_dongle {
                        ConnectionMode::Wireless24G
                    } else {
                        ConnectionMode::Wired
                    };
                    let probed = dev_info.open_device(api).ok().and_then(|dev| {
                        let req = build_yjx_frame(0x01, &[]);
                        dev.write(&req).ok()?;
                        thread::sleep(Duration::from_millis(20));
                        let mut resp = [0u8; 64];
                        let n = dev.read_timeout(&mut resp, 120).ok()?;
                        parse_yjx_fw_id_response(&resp[..n])
                    });
                    let lookup_vid = if vid == AJAZZ_YJX_DONGLE_VID {
                        AJAZZ_YJX_WIRED_VID
                    } else if vid == AJAZZ_YJX_ALT_DONGLE_VID {
                        AJAZZ_YJX_ALT_WIRED_VID
                    } else {
                        vid
                    };
                    let kind = probed
                        .or_else(|| {
                            crate::mouse_specs::find_spec_for_usb_device(
                                lookup_vid,
                                pid,
                                Some(prod),
                            )
                            .map(|(k, _)| k)
                        })
                        .unwrap_or("ajazz-aj139-v2-mc");
                    (kind, mode)
                }
                AjazzDialect::NearLinkW1 | AjazzDialect::Aj200Ai => {
                    let Some((k, is_wired)) =
                        crate::mouse_specs::find_spec_for_usb_device(vid, pid, Some(prod))
                    else {
                        continue;
                    };
                    let mode = if is_wired {
                        ConnectionMode::Wired
                    } else {
                        ConnectionMode::Wireless24G
                    };
                    (k, mode)
                }
            };
            if seen.insert((kind, vid, pid, mode as u8)) {
                out.push(AjazzDeviceInfo {
                    vid,
                    pid,
                    dialect,
                    connection_mode: mode,
                    device_kind: kind.to_string(),
                    product_name: prod.to_string(),
                });
            }
        }
        out
    }

    pub fn connect_for_kind(
        target_kind: &str,
        preferred: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        if preferred == Some(ConnectionMode::Bluetooth) {
            return Err("Bluetooth mode does not use AJAZZ USB HID".to_string());
        }
        let spec = crate::mouse_specs::get_spec_for_device(target_kind);
        if spec.protocol != "ajazz" {
            return Err(format!("{target_kind} is not an AJAZZ protocol device"));
        }
        let api = HidApi::new().map_err(|e| format!("HidApi init failed: {e}"))?;

        let all_pairs = candidate_usb_pairs(&spec);
        let filtered: Vec<(u16, u16, bool)> = all_pairs
            .into_iter()
            .filter(|(_, _, is_wired)| match preferred {
                Some(ConnectionMode::Wired) => *is_wired,
                Some(ConnectionMode::Wireless24G) => !*is_wired,
                _ => true,
            })
            .collect();

        for (vid, pid, is_wired) in filtered {
            let Some(dialect) = dialect_for_vid(vid) else {
                continue;
            };
            let mut devs: Vec<_> = api
                .device_list()
                .filter(|d| d.vendor_id() == vid && d.product_id() == pid)
                .collect();
            devs.sort_by_key(|d| {
                let rank = match dialect {
                    AjazzDialect::Yjx2012 => {
                        if d.usage_page() == YJX_USAGE_PAGE && d.usage() == YJX_USAGE {
                            0
                        } else if d.usage_page() >= 0xFF00 {
                            1
                        } else {
                            2
                        }
                    }
                    AjazzDialect::Aj200Ai => {
                        if d.usage_page() == AJ200_USAGE_PAGE && d.usage() == AJ200_USAGE {
                            0
                        } else if d.usage_page() >= 0xFF00 {
                            1
                        } else {
                            2
                        }
                    }
                    AjazzDialect::DriverX => {
                        if d.interface_number() == 2 || d.usage_page() >= 0xFF00 {
                            0
                        } else {
                            1
                        }
                    }
                    AjazzDialect::NearLinkW1 => {
                        if d.interface_number() == 1 || d.usage_page() >= 0xFF00 {
                            0
                        } else {
                            1
                        }
                    }
                };
                (rank, d.interface_number(), d.usage())
            });

            for dev_info in devs {
                if dev_info.usage_page() < 0xFF00
                    && dev_info.interface_number() != 2
                    && dev_info.interface_number() != 1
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
                        info: AjazzDeviceInfo {
                            vid,
                            pid,
                            dialect,
                            connection_mode: mode,
                            device_kind: target_kind.to_string(),
                            product_name,
                        },
                    });
                }
            }
        }

        Err(format!("No matching AJAZZ HID device found for {target_kind}"))
    }

    pub fn get_battery(&self) -> Option<(bool, u8)> {
        match self.info.dialect {
            AjazzDialect::DriverX => {
                let req = build_driver_x_frame(0x04, 0x00, &[]);
                self.device.write(&req).ok()?;
                thread::sleep(Duration::from_millis(20));
                let mut resp = [0u8; 32];
                let n = self.device.read_timeout(&mut resp, 150).ok()?;
                if n >= 6 && resp[4] <= 100 {
                    let charging = resp[5] != 0;
                    return Some((charging, resp[4]));
                }
                None
            }
            AjazzDialect::Yjx2012 => {
                // Command 0x02: GET_BATTERY on 0xF0 63-byte body
                let req = build_yjx_frame(0x02, &[]);
                self.device.write(&req).ok()?;
                thread::sleep(Duration::from_millis(20));
                let mut resp = [0u8; 64];
                let n = self.device.read_timeout(&mut resp, 150).ok()?;
                if n >= 5 {
                    let off = if resp[0] == YJX_REPORT_ID { 1 } else { 0 };
                    let pct = resp[off + 2];
                    let chg = resp[off + 3] != 0;
                    if pct <= 100 {
                        return Some((chg, pct));
                    }
                }
                None
            }
            AjazzDialect::NearLinkW1 => {
                let req = build_nearlink_frame(0x04, &[]);
                self.device.send_feature_report(&req).ok()?;
                thread::sleep(Duration::from_millis(25));
                let mut resp = [0u8; NEARLINK_REPORT_LEN];
                let n = self.device.get_feature_report(&mut resp).ok()?;
                if n >= 6 && resp[3] <= 100 {
                    return Some((resp[4] != 0, resp[3]));
                }
                None
            }
            AjazzDialect::Aj200Ai => {
                // Command 0x03: battery status on 0x0B 127-byte body
                let req = build_aj200_frame(0x03, &[]);
                self.device.write(&req).ok()?;
                thread::sleep(Duration::from_millis(20));
                let mut resp = [0u8; 128];
                let n = self.device.read_timeout(&mut resp, 150).ok()?;
                if n >= 6 {
                    let off = if resp[0] == AJ200_REPORT_ID || resp[0] == 0x0A {
                        1
                    } else {
                        0
                    };
                    let pct = resp[off + 2];
                    let chg = resp[off + 3] != 0;
                    if pct <= 100 {
                        return Some((chg, pct));
                    }
                }
                None
            }
        }
    }

    pub fn get_dpi(&self) -> Option<u16> {
        match self.info.dialect {
            AjazzDialect::DriverX => {
                let req = build_driver_x_frame(0x05, 0x00, &[]);
                self.device.write(&req).ok()?;
                thread::sleep(Duration::from_millis(20));
                let mut resp = [0u8; 32];
                let n = self.device.read_timeout(&mut resp, 150).ok()?;
                if n >= 8 {
                    let dpi = u16::from_le_bytes([resp[4], resp[5]]);
                    if (50..=42_000).contains(&dpi) {
                        return Some(dpi);
                    }
                }
                None
            }
            AjazzDialect::Yjx2012 => {
                let req = build_yjx_frame(0x01, &[]);
                self.device.write(&req).ok()?;
                thread::sleep(Duration::from_millis(20));
                let mut resp = [0u8; 64];
                let n = self.device.read_timeout(&mut resp, 150).ok()?;
                if n >= 12 {
                    let off = if resp[0] == YJX_REPORT_ID { 1 } else { 0 };
                    let dpi = u16::from_le_bytes([resp[off + 4], resp[off + 5]]);
                    if (50..=42_000).contains(&dpi) {
                        return Some(dpi);
                    }
                }
                None
            }
            AjazzDialect::NearLinkW1 | AjazzDialect::Aj200Ai => None,
        }
    }

    pub fn get_polling_rate(&self) -> Option<u16> {
        match self.info.dialect {
            AjazzDialect::DriverX => {
                let req = build_driver_x_frame(0x06, 0x00, &[]);
                self.device.write(&req).ok()?;
                thread::sleep(Duration::from_millis(20));
                let mut resp = [0u8; 32];
                let n = self.device.read_timeout(&mut resp, 150).ok()?;
                if n >= 5 {
                    return Some(decode_driver_x_polling(resp[4]));
                }
                None
            }
            AjazzDialect::Yjx2012 => {
                let req = build_yjx_frame(0x03, &[]);
                self.device.write(&req).ok()?;
                thread::sleep(Duration::from_millis(20));
                let mut resp = [0u8; 64];
                let n = self.device.read_timeout(&mut resp, 150).ok()?;
                if n >= 5 {
                    let off = if resp[0] == YJX_REPORT_ID { 1 } else { 0 };
                    return Some(decode_yjx_polling(resp[off + 2]));
                }
                None
            }
            AjazzDialect::NearLinkW1 | AjazzDialect::Aj200Ai => None,
        }
    }

    pub fn set_dpi(&self, dpi: u16) -> Result<(), String> {
        let clamped = dpi.clamp(50, u16::MAX);
        let [lo, hi] = clamped.to_le_bytes();
        match self.info.dialect {
            AjazzDialect::DriverX => {
                let frame = build_driver_x_frame(0x15, 0x00, &[lo, hi, lo, hi]);
                self.device
                    .write(&frame)
                    .map_err(|e| format!("AJAZZ DriverX set_dpi failed: {e}"))?;
            }
            AjazzDialect::Yjx2012 => {
                let frame = build_yjx_frame(0x11, &[lo, hi]);
                self.device
                    .write(&frame)
                    .map_err(|e| format!("AJAZZ YJX set_dpi failed: {e}"))?;
            }
            AjazzDialect::NearLinkW1 => {
                let frame = build_nearlink_frame(0x15, &[lo, hi]);
                self.device
                    .send_feature_report(&frame)
                    .map_err(|e| format!("AJAZZ NearLink set_dpi failed: {e}"))?;
            }
            AjazzDialect::Aj200Ai => {
                let frame = build_aj200_frame(0x11, &[lo, hi]);
                self.device
                    .write(&frame)
                    .map_err(|e| format!("AJAZZ AJ200 set_dpi failed: {e}"))?;
            }
        }
        thread::sleep(Duration::from_millis(15));
        Ok(())
    }

    pub fn set_polling_rate(&self, hz: u16) -> Result<(), String> {
        match self.info.dialect {
            AjazzDialect::DriverX => {
                let code = encode_driver_x_polling(hz);
                let frame = build_driver_x_frame(0x16, 0x00, &[code]);
                self.device
                    .write(&frame)
                    .map_err(|e| format!("AJAZZ DriverX set_polling failed: {e}"))?;
            }
            AjazzDialect::Yjx2012 => {
                let code = encode_yjx_polling(hz);
                let frame = build_yjx_frame(0x13, &[code]);
                self.device
                    .write(&frame)
                    .map_err(|e| format!("AJAZZ YJX set_polling failed: {e}"))?;
            }
            AjazzDialect::NearLinkW1 => {
                let code = encode_driver_x_polling(hz);
                let frame = build_nearlink_frame(0x16, &[code]);
                self.device
                    .send_feature_report(&frame)
                    .map_err(|e| format!("AJAZZ NearLink set_polling failed: {e}"))?;
            }
            AjazzDialect::Aj200Ai => {
                let code = encode_driver_x_polling(hz);
                let frame = build_aj200_frame(0x13, &[code]);
                self.device
                    .write(&frame)
                    .map_err(|e| format!("AJAZZ AJ200 set_polling failed: {e}"))?;
            }
        }
        thread::sleep(Duration::from_millis(15));
        Ok(())
    }

    pub fn set_lod(&self, lod_mm: u8) -> Result<(), String> {
        let code = if lod_mm <= 1 { 0x01 } else { 0x02 };
        match self.info.dialect {
            AjazzDialect::DriverX => {
                let frame = build_driver_x_frame(0x17, 0x00, &[code]);
                self.device
                    .write(&frame)
                    .map_err(|e| format!("AJAZZ DriverX set_lod failed: {e}"))?;
            }
            AjazzDialect::Yjx2012 => {
                let frame = build_yjx_frame(0x14, &[code]);
                self.device
                    .write(&frame)
                    .map_err(|e| format!("AJAZZ YJX set_lod failed: {e}"))?;
            }
            AjazzDialect::NearLinkW1 => {
                let frame = build_nearlink_frame(0x17, &[code]);
                self.device
                    .send_feature_report(&frame)
                    .map_err(|e| format!("AJAZZ NearLink set_lod failed: {e}"))?;
            }
            AjazzDialect::Aj200Ai => {
                let frame = build_aj200_frame(0x14, &[code]);
                self.device
                    .write(&frame)
                    .map_err(|e| format!("AJAZZ AJ200 set_lod failed: {e}"))?;
            }
        }
        Ok(())
    }

    pub fn set_debounce(&self, debounce_ms: u8) -> Result<(), String> {
        let clamped = debounce_ms.clamp(1, 30);
        match self.info.dialect {
            AjazzDialect::DriverX => {
                let frame = build_driver_x_frame(0x18, 0x00, &[clamped]);
                self.device
                    .write(&frame)
                    .map_err(|e| format!("AJAZZ DriverX set_debounce failed: {e}"))?;
            }
            AjazzDialect::Yjx2012 => {
                let frame = build_yjx_frame(0x15, &[clamped]);
                self.device
                    .write(&frame)
                    .map_err(|e| format!("AJAZZ YJX set_debounce failed: {e}"))?;
            }
            AjazzDialect::NearLinkW1 => {
                let frame = build_nearlink_frame(0x18, &[clamped]);
                self.device
                    .send_feature_report(&frame)
                    .map_err(|e| format!("AJAZZ NearLink set_debounce failed: {e}"))?;
            }
            AjazzDialect::Aj200Ai => {
                let frame = build_aj200_frame(0x15, &[clamped]);
                self.device
                    .write(&frame)
                    .map_err(|e| format!("AJAZZ AJ200 set_debounce failed: {e}"))?;
            }
        }
        Ok(())
    }

    pub fn set_sleep_secs(&self, sleep_secs: u16) -> Result<(), String> {
        let mins = (sleep_secs / 60).clamp(1, 60) as u8;
        match self.info.dialect {
            AjazzDialect::DriverX => {
                let frame = build_driver_x_frame(0x19, 0x00, &[mins]);
                self.device
                    .write(&frame)
                    .map_err(|e| format!("AJAZZ DriverX set_sleep failed: {e}"))?;
            }
            AjazzDialect::Yjx2012 => {
                let frame = build_yjx_frame(0x16, &[mins]);
                self.device
                    .write(&frame)
                    .map_err(|e| format!("AJAZZ YJX set_sleep failed: {e}"))?;
            }
            AjazzDialect::NearLinkW1 => {
                let frame = build_nearlink_frame(0x19, &[mins]);
                self.device
                    .send_feature_report(&frame)
                    .map_err(|e| format!("AJAZZ NearLink set_sleep failed: {e}"))?;
            }
            AjazzDialect::Aj200Ai => {
                let frame = build_aj200_frame(0x16, &[mins]);
                self.device
                    .write(&frame)
                    .map_err(|e| format!("AJAZZ AJ200 set_sleep failed: {e}"))?;
            }
        }
        Ok(())
    }
}

pub fn probe_battery_for_kind(
    target_kind: &str,
    preferred: Option<ConnectionMode>,
) -> Option<(bool, u8)> {
    let client = AjazzHidClient::connect_for_kind(target_kind, preferred).ok()?;
    client.get_battery()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dialect_mapping_covers_all_four_ajazz_vids() {
        assert_eq!(dialect_for_vid(0x248A), Some(AjazzDialect::DriverX));
        assert_eq!(dialect_for_vid(0x249A), Some(AjazzDialect::DriverX));
        assert_eq!(dialect_for_vid(0xA8A4), Some(AjazzDialect::Yjx2012));
        assert_eq!(dialect_for_vid(0xA8A5), Some(AjazzDialect::Yjx2012));
        assert_eq!(dialect_for_vid(0xA8A7), Some(AjazzDialect::Yjx2012));
        assert_eq!(dialect_for_vid(0xA8A9), Some(AjazzDialect::Yjx2012));
        assert_eq!(dialect_for_vid(0x7768), Some(AjazzDialect::NearLinkW1));
        assert_eq!(dialect_for_vid(0x363C), Some(AjazzDialect::Aj200Ai));
        assert_eq!(dialect_for_vid(0x3151), None);
    }

    #[test]
    fn driver_x_dev_id_disambiguates_shared_pids() {
        assert_eq!(resolve_driver_x_dev_id("M129"), Some("ajazz-aj139-pro"));
        assert_eq!(resolve_driver_x_dev_id("M620"), Some("ajazz-aj159"));
        assert_eq!(resolve_driver_x_dev_id("M630"), Some("ajazz-aj159-mc"));
        assert_eq!(resolve_driver_x_dev_id("M179"), Some("ajazz-aj179"));
        assert_eq!(resolve_driver_x_dev_id("M603"), Some("ajazz-aj179"));
        assert_eq!(resolve_driver_x_dev_id("P630"), Some("ajazz-aj159p-3950"));
        assert_eq!(resolve_driver_x_dev_id("P179"), Some("ajazz-aj179p-3950"));
        assert_eq!(resolve_driver_x_dev_id("M139"), Some("ajazz-aj139-v2-pro"));
    }

    #[test]
    fn yjx_fw_id_disambiguates_shared_pids() {
        assert_eq!(
            resolve_yjx_fw_id("20250903170105"),
            Some("ajazz-aj139-v2-mc")
        );
        assert_eq!(
            resolve_yjx_fw_id("20251008133336"),
            Some("ajazz-aj139p-v3-max")
        );
        assert_eq!(
            resolve_yjx_fw_id("20251009180436"),
            Some("ajazz-aj139p-v3-mc")
        );
        assert_eq!(
            resolve_yjx_fw_id("202606161502000-G90-S203"),
            Some("ajazz-aj159-v2-se")
        );
        assert_eq!(
            resolve_yjx_fw_id("2026063016290000-M3-S203"),
            Some("ajazz-aj139-ai-se")
        );
        assert_eq!(
            resolve_yjx_fw_id("20251225102600-NJ07-3311"),
            Some("ajazz-nj07-mc")
        );
        assert_eq!(
            resolve_yjx_fw_id("20260519103100-ARJ3-3311"),
            Some("ajazz-nj08-v2")
        );
    }

    #[test]
    fn polling_codecs_roundtrip() {
        for hz in [125u16, 250, 500, 1000, 2000, 4000, 8000] {
            assert_eq!(decode_driver_x_polling(encode_driver_x_polling(hz)), hz);
        }
        for hz in [125u16, 250, 500, 1000] {
            assert_eq!(decode_yjx_polling(encode_yjx_polling(hz)), hz);
        }
    }

    #[test]
    fn frame_builders_set_report_ids_and_checksums() {
        let dx = build_driver_x_frame(0x15, 0x00, &[0x40, 0x06]);
        assert_eq!(dx[0], 0x00);
        assert_eq!(dx[1], 0x15);
        assert_eq!(dx[3], 2);
        assert_eq!(dx[32], 0x15u8.wrapping_add(2).wrapping_add(0x40).wrapping_add(0x06));

        let yjx = build_yjx_frame(0x02, &[]);
        assert_eq!(yjx[0], 0xF0);
        assert_eq!(yjx[1], 0x02);

        let nl = build_nearlink_frame(0x04, &[]);
        assert_eq!(nl[0], 0x00);
        assert_eq!(nl[1], 0x04);

        let a200 = build_aj200_frame(0x03, &[]);
        assert_eq!(a200[0], 0x0B);
        assert_eq!(a200[1], 0x03);
    }

    #[test]
    fn shared_dongle_vids_and_response_parsers_work() {
        assert!(is_ajazz_shared_usb_device(0x249A, 0x5C2F));
        assert!(is_ajazz_shared_usb_device(0xA8A5, 0x2255));
        assert!(is_ajazz_shared_usb_device(0xA8A9, 0x2266));
        assert!(!is_ajazz_shared_usb_device(0x248A, 0xFF30)); // Darmoshark Telink

        let mut dx_resp = [0u8; 32];
        dx_resp[4..8].copy_from_slice(b"M620");
        assert_eq!(parse_driver_x_dev_id_response(&dx_resp), Some("ajazz-aj159"));

        let mut yjx_resp = [0u8; 64];
        yjx_resp[0] = YJX_REPORT_ID;
        let fw = b"20251008133336";
        yjx_resp[3..3 + fw.len()].copy_from_slice(fw);
        assert_eq!(
            parse_yjx_fw_id_response(&yjx_resp),
            Some("ajazz-aj139p-v3-max")
        );
    }
}
