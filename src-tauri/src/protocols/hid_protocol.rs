use hidapi::{HidApi, HidDevice};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::Duration;

pub const LAMZU_VID: u16 = 0x37B0;
pub const LAMZU_MAYA_X_VID: u16 = 0x373E;
pub const WLMOUSE_VID: u16 = 0x36A7;
pub const MAYA_8K_DONGLE_PID: u16 = 0x0015;
pub const MAYA_WIRED_PID: u16 = 0x0011;
pub const MAYA_1K_DONGLE_PID: u16 = 0x0013;

#[derive(Debug, Clone, Copy)]
struct AuroraPidEntry {
    vid: u16,
    pid: u16,
    is_wired: bool,
    is_shared_dongle: bool,
    device_kind: &'static str,
}

/// Official LAMZU Aurora Web Driver VID/PID table (`https://www.lamzu.net/Config/env-models.json` v1.0.40).
/// All entries use the 64-byte Aurora HID Feature Report protocol (`IsNewProtocol = 1, IsCompx = 0`).
const AURORA_PID_TABLE: &[AuroraPidEntry] = &[
    // Original LAMZU MAYA (OG / 8K / Champion)
    AuroraPidEntry { vid: 0x37B0, pid: 0x0011, is_wired: true,  is_shared_dongle: false, device_kind: "lamzu-maya" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x0015, is_wired: false, is_shared_dongle: false, device_kind: "lamzu-maya" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x0013, is_wired: false, is_shared_dongle: false, device_kind: "lamzu-maya" },
    // LAMZU MAYA X (+ Fnatic MAYA X 8K)
    AuroraPidEntry { vid: 0x373E, pid: 0x001C, is_wired: true,  is_shared_dongle: false, device_kind: "lamzu-maya-x" },
    AuroraPidEntry { vid: 0x373E, pid: 0x001E, is_wired: false, is_shared_dongle: false, device_kind: "lamzu-maya-x" },
    AuroraPidEntry { vid: 0x373E, pid: 0x001D, is_wired: false, is_shared_dongle: false, device_kind: "lamzu-maya-x" },
    // LAMZU PARO AURORA (+ SE / REJECT PARO 8K)
    AuroraPidEntry { vid: 0x37B0, pid: 0x0007, is_wired: true,  is_shared_dongle: false, device_kind: "lamzu-paro-aurora" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x000E, is_wired: false, is_shared_dongle: false, device_kind: "lamzu-paro-aurora" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x000D, is_wired: false, is_shared_dongle: false, device_kind: "lamzu-paro-aurora" },
    // LAMZU INCA
    AuroraPidEntry { vid: 0x37B0, pid: 0x0009, is_wired: true,  is_shared_dongle: false, device_kind: "lamzu-inca" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x0010, is_wired: false, is_shared_dongle: false, device_kind: "lamzu-inca" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x000F, is_wired: false, is_shared_dongle: false, device_kind: "lamzu-inca" },
    // LAMZU TACHI & Tachi Lite
    // LAMZU TACHI
    AuroraPidEntry { vid: 0x37B0, pid: 0x0005, is_wired: true,  is_shared_dongle: false, device_kind: "lamzu-tachi" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x000C, is_wired: false, is_shared_dongle: false, device_kind: "lamzu-tachi" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x000B, is_wired: false, is_shared_dongle: false, device_kind: "lamzu-tachi" },
    // LAMZU THORN Aurora
    AuroraPidEntry { vid: 0x37B0, pid: 0x0017, is_wired: true,  is_shared_dongle: false, device_kind: "lamzu-thorn-aurora" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x001B, is_wired: false, is_shared_dongle: false, device_kind: "lamzu-thorn-aurora" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x0019, is_wired: false, is_shared_dongle: false, device_kind: "lamzu-thorn-aurora" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x0021, is_wired: true,  is_shared_dongle: false, device_kind: "lamzu-thorn-aurora" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x0023, is_wired: false, is_shared_dongle: false, device_kind: "lamzu-thorn-aurora" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x0003, is_wired: false, is_shared_dongle: false, device_kind: "lamzu-thorn-aurora" },
    // LAMZU Atlantis Mini Aurora
    AuroraPidEntry { vid: 0x37B0, pid: 0x0028, is_wired: true,  is_shared_dongle: false, device_kind: "lamzu-atlantis-mini-aurora" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x002A, is_wired: false, is_shared_dongle: false, device_kind: "lamzu-atlantis-mini-aurora" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x002B, is_wired: false, is_shared_dongle: false, device_kind: "lamzu-atlantis-mini-aurora" },
    // LAMZU MAYA X V2 (LM20 / V2)
    AuroraPidEntry { vid: 0x37B0, pid: 0x0044, is_wired: true,  is_shared_dongle: false, device_kind: "lamzu-maya-x-v2" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x001F, is_wired: true,  is_shared_dongle: false, device_kind: "lamzu-maya-x-v2" },
    AuroraPidEntry { vid: 0x373E, pid: 0x0016, is_wired: false, is_shared_dongle: false, device_kind: "lamzu-maya-x-v2" },
    // LAMZU MAYA S V2 (LM20)
    AuroraPidEntry { vid: 0x37B0, pid: 0x0050, is_wired: true,  is_shared_dongle: false, device_kind: "lamzu-maya-s-v2" },
    // LAMZU THORN V2 (54H20)
    AuroraPidEntry { vid: 0x37B0, pid: 0x0030, is_wired: true,  is_shared_dongle: false, device_kind: "lamzu-thorn-v2" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x0032, is_wired: false, is_shared_dongle: false, device_kind: "lamzu-thorn-v2" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x0040, is_wired: true,  is_shared_dongle: false, device_kind: "lamzu-thorn-v2" },
    // LAMZU ORCUS (54H20) & Orcus V2 (LM20)
    AuroraPidEntry { vid: 0x37B0, pid: 0x0042, is_wired: true,  is_shared_dongle: false, device_kind: "lamzu-orcus" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x0056, is_wired: true,  is_shared_dongle: false, device_kind: "lamzu-orcus" },
    // LAMZU Atlantis Mini V2 (LM20)
    AuroraPidEntry { vid: 0x37B0, pid: 0x0046, is_wired: true,  is_shared_dongle: false, device_kind: "lamzu-mini-v2" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x0054, is_wired: false, is_shared_dongle: false, device_kind: "lamzu-mini-v2" },
    // Shared Orbiter / 8K V2 dongles (disambiguated via GetDevicePID command 0x8B)
    AuroraPidEntry { vid: 0x37B0, pid: 0x0048, is_wired: false, is_shared_dongle: true,  device_kind: "lamzu-maya-x-v2" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x002E, is_wired: false, is_shared_dongle: true,  device_kind: "lamzu-thorn-v2" },
    AuroraPidEntry { vid: 0x37B0, pid: 0x0036, is_wired: false, is_shared_dongle: true,  device_kind: "lamzu-orcus" },
    // -------------------------------------------------------------------------
    // Official WLMOUSE Web Hub (`https://gm.wlmouse.gg/static/json/env-models-*.json` v1.0.47)
    // Uses the identical 64-byte DriverCore HID Feature Report protocol (VID 0x36A7, IsNewProtocol = 1).
    // -------------------------------------------------------------------------
    // WLMOUSE BEAST X 8K
    AuroraPidEntry { vid: 0x36A7, pid: 0xA884, is_wired: true,  is_shared_dongle: false, device_kind: "wlmouse-beast-x" },
    AuroraPidEntry { vid: 0x36A7, pid: 0xA883, is_wired: false, is_shared_dongle: false, device_kind: "wlmouse-beast-x" },
    // WLMOUSE BEAST X MINI
    AuroraPidEntry { vid: 0x36A7, pid: 0xA886, is_wired: true,  is_shared_dongle: false, device_kind: "wlmouse-beast-mini" },
    AuroraPidEntry { vid: 0x36A7, pid: 0xA885, is_wired: false, is_shared_dongle: false, device_kind: "wlmouse-beast-mini" },
    // WLMOUSE BEAST X MAX
    AuroraPidEntry { vid: 0x36A7, pid: 0xA881, is_wired: true,  is_shared_dongle: false, device_kind: "wlmouse-beast-max" },
    AuroraPidEntry { vid: 0x36A7, pid: 0xA880, is_wired: false, is_shared_dongle: false, device_kind: "wlmouse-beast-max" },
    // WLMOUSE BEAST X PRO
    AuroraPidEntry { vid: 0x36A7, pid: 0xA871, is_wired: true,  is_shared_dongle: false, device_kind: "wlmouse-beast-x-pro" },
    AuroraPidEntry { vid: 0x36A7, pid: 0xA870, is_wired: false, is_shared_dongle: false, device_kind: "wlmouse-beast-x-pro" },
    // WLMOUSE BEAST X MINI PRO
    AuroraPidEntry { vid: 0x36A7, pid: 0xA869, is_wired: true,  is_shared_dongle: false, device_kind: "wlmouse-beast-mini-pro" },
    AuroraPidEntry { vid: 0x36A7, pid: 0xA868, is_wired: false, is_shared_dongle: false, device_kind: "wlmouse-beast-mini-pro" },
    // WLMOUSE BEAST MIAO
    AuroraPidEntry { vid: 0x36A7, pid: 0xA867, is_wired: true,  is_shared_dongle: false, device_kind: "wlmouse-beast-miao" },
    AuroraPidEntry { vid: 0x36A7, pid: 0xA866, is_wired: false, is_shared_dongle: false, device_kind: "wlmouse-beast-miao" },
    // WLMOUSE SWORD X
    AuroraPidEntry { vid: 0x36A7, pid: 0xA879, is_wired: true,  is_shared_dongle: false, device_kind: "wlmouse-sword-x" },
    AuroraPidEntry { vid: 0x36A7, pid: 0xA878, is_wired: false, is_shared_dongle: false, device_kind: "wlmouse-sword-x" },
    // WLMOUSE STRIDER
    AuroraPidEntry { vid: 0x36A7, pid: 0xA873, is_wired: true,  is_shared_dongle: false, device_kind: "wlmouse-strider" },
    AuroraPidEntry { vid: 0x36A7, pid: 0xA872, is_wired: false, is_shared_dongle: false, device_kind: "wlmouse-strider" },
    // WLMOUSE YING / YING Magnesium
    AuroraPidEntry { vid: 0x36A7, pid: 0xA875, is_wired: true,  is_shared_dongle: false, device_kind: "wlmouse-ying" },
    AuroraPidEntry { vid: 0x36A7, pid: 0xA874, is_wired: false, is_shared_dongle: false, device_kind: "wlmouse-ying" },
    // WLMOUSE BEAST G / G Mini (Nordic nRF54L15)
    AuroraPidEntry { vid: 0x36A7, pid: 0xA861, is_wired: true,  is_shared_dongle: false, device_kind: "wlmouse-beast-g" },
    AuroraPidEntry { vid: 0x36A7, pid: 0xA860, is_wired: false, is_shared_dongle: false, device_kind: "wlmouse-beast-g" },
    // WLMOUSE BEAST X V2 (Nordic nRF54LM20 · PAW3955HS)
    AuroraPidEntry { vid: 0x36A7, pid: 0xA857, is_wired: true,  is_shared_dongle: false, device_kind: "wlmouse-beast-x-v2" },
    AuroraPidEntry { vid: 0x36A7, pid: 0xA856, is_wired: false, is_shared_dongle: false, device_kind: "wlmouse-beast-x-v2" },
    // WLMOUSE HUAN & HUAN M (Wired unique PIDs; 8K dongle 0xA863 is shared and disambiguated via GetDevicePID 0x8B)
    AuroraPidEntry { vid: 0x36A7, pid: 0xA864, is_wired: true,  is_shared_dongle: false, device_kind: "wlmouse-huan" },
    AuroraPidEntry { vid: 0x36A7, pid: 0xA859, is_wired: true,  is_shared_dongle: false, device_kind: "wlmouse-huan-m" },
    AuroraPidEntry { vid: 0x36A7, pid: 0xA863, is_wired: false, is_shared_dongle: true,  device_kind: "wlmouse-huan" },
    // WLMOUSE Shared 1K Dongle (disambiguated via GetDevicePID 0x8B)
    AuroraPidEntry { vid: 0x36A7, pid: 0xA882, is_wired: false, is_shared_dongle: true,  device_kind: "wlmouse-beast-x-pro" },
    // RAWM Leviathan V4 GT (Aurora / DriverCore HID)
    AuroraPidEntry { vid: 0x373E, pid: 0x0098, is_wired: true,  is_shared_dongle: false, device_kind: "rawm-leviathan-v4-gt" },
    AuroraPidEntry { vid: 0x373E, pid: 0x0099, is_wired: false, is_shared_dongle: false, device_kind: "rawm-leviathan-v4-gt" },
];

static LAST_RESOLVED_AURORA_KIND: OnceLock<Mutex<HashMap<(u16, u16), &'static str>>> =
    OnceLock::new();

fn last_aurora_kind_lock() -> &'static Mutex<HashMap<(u16, u16), &'static str>> {
    LAST_RESOLVED_AURORA_KIND.get_or_init(|| Mutex::new(HashMap::new()))
}

fn get_cached_shared_dongle_kind(vid: u16, pid: u16) -> Option<&'static str> {
    last_aurora_kind_lock()
        .lock()
        .ok()
        .and_then(|g| g.get(&(vid, pid)).copied())
}

fn set_cached_shared_dongle_kind(vid: u16, pid: u16, kind: &'static str) {
    if let Ok(mut g) = last_aurora_kind_lock().lock() {
        g.insert((vid, pid), kind);
    }
}

pub fn clear_cached_aurora_kind() {
    if let Ok(mut g) = last_aurora_kind_lock().lock() {
        g.clear();
    }
}

fn lookup_aurora_entry(vid: u16, pid: u16) -> Option<&'static AuroraPidEntry> {
    AURORA_PID_TABLE.iter().find(|e| e.vid == vid && e.pid == pid)
}

/// Resolves a paired mouse's `(p_vid, p_pid)` reported by a shared dongle (`GetDevicePID`).
/// Tries exact `(p_vid, p_pid)` first, then falls back to matching `p_pid` within the same vendor
/// when `p_vid == 0` or mismatched.
fn lookup_paired_aurora_entry(
    dongle_vid: u16,
    p_vid: u16,
    p_pid: u16,
) -> Option<&'static AuroraPidEntry> {
    if p_vid != 0 {
        if let Some(entry) = lookup_aurora_entry(p_vid, p_pid) {
            return Some(entry);
        }
    }
    if let Some(entry) = lookup_aurora_entry(dongle_vid, p_pid) {
        return Some(entry);
    }
    if dongle_vid == LAMZU_VID || dongle_vid == LAMZU_MAYA_X_VID {
        AURORA_PID_TABLE
            .iter()
            .find(|e| (e.vid == LAMZU_VID || e.vid == LAMZU_MAYA_X_VID) && e.pid == p_pid)
    } else {
        None
    }
}

/// Parses a `GetDevicePID` (opcode `0x8B`) response, normalizing known firmware quirks:
/// - WLMOUSE shared dongles occasionally swap VID/PID words so `pid == dongle_vid`.
/// - LAMZU MAYA X reports paired VID `0x37B0` with PID `0x001C` on VID `0x373E`.
fn parse_paired_device_vid_pid(dongle_vid: u16, resp: &[u8; 64]) -> Option<(u16, u16)> {
    if resp[0] != 0xA1 {
        return None;
    }
    let mut vid = ((resp[8] as u16) << 8) | (resp[9] as u16);
    let mut pid = ((resp[10] as u16) << 8) | (resp[11] as u16);
    if pid == dongle_vid && vid != 0 && vid != dongle_vid {
        std::mem::swap(&mut vid, &mut pid);
    }
    if dongle_vid == LAMZU_MAYA_X_VID && vid == 0x37B0 && pid == 0x001C {
        vid = 0x373E;
    }
    if pid == 0 {
        None
    } else {
        Some((vid, pid))
    }
}

/// Parses a `getEID` (opcode `0x82`) response packet.
/// - LAMZU (`is_wlmouse == false`): 1-byte EID in `resp[6]` (`1..=255`; note `255` is used by Fnatic MAYA X).
/// - WLMOUSE (`is_wlmouse == true`): matches `wlmouse-webhub/hid_driver_raw.js`:
///   if `resp[7]` is `0` or `255`, returns `resp[6]` (when `1..=254`);
///   otherwise returns big-endian `((resp[6] as u16) << 8) | (resp[7] as u16)` (e.g. `0xFF01..=0xFF04`).
fn parse_eid_response(is_wlmouse: bool, resp: &[u8; 64]) -> Option<u16> {
    if resp[5] != 130 {
        return None;
    }
    let b1 = resp[6];
    if !is_wlmouse {
        return if b1 == 0 {
            None
        } else {
            Some(b1 as u16)
        };
    }
    let b2 = resp[7];
    if b2 == 0 || b2 == 255 {
        if b1 == 0 || b1 == 255 {
            None
        } else {
            Some(b1 as u16)
        }
    } else {
        let eid = ((b1 as u16) << 8) | (b2 as u16);
        if eid == 0 || eid == 0xFFFF {
            None
        } else {
            Some(eid)
        }
    }
}

pub fn is_aurora_wired_pid(vid: u16, pid: u16) -> Option<bool> {
    lookup_aurora_entry(vid, pid).map(|e| e.is_wired)
}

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
/// (and profile/button byte where echoed), rejecting stale or `0x02` packets.
fn resp_matches_request(req: &[u8; 64], resp: &[u8; 64]) -> bool {
    if resp[0] != 0xA1 {
        return false;
    }
    if resp[2] != req[2] || resp[4] != req[4] || resp[5] != req[5] {
        return false;
    }
    // Skip profile-echo check for GetDevicePID (req[2]=1, req[5]=139) where req[6]=2 is not a profile ID.
    let is_get_device_pid = req[2] == 1 && req[5] == 139;
    // Profile-scoped read commands (opcodes >= 128 with non-zero profile byte in req[6])
    // echo the profile ID in resp[6].
    if !is_get_device_pid && req[5] >= 128 && req[6] != 0 && resp[6] != req[6] {
        return false;
    }
    // get_button (group 3, opcode 128) echoes button_id in resp[7].
    if req[4] == 3 && req[5] == 128 && resp[7] != req[7] {
        return false;
    }
    true
}

/// Validates and parses a battery response packet (`op = 131`), rejecting corrupt
/// charging flags (`> 1`), out-of-range percentages (`> 100`), or sleep/uninitialized `0%`
/// packets (WLMOUSE / Aurora report 0% while sleeping; caller must preserve last known %).
fn parse_battery_response(resp: &[u8; 64]) -> Option<(bool, u8)> {
    if resp[0] == 0xA1
        && resp[2] == 2
        && resp[3] == 2
        && resp[4] == 0
        && resp[5] == 131
        && resp[6] <= 1
        && resp[7] >= 1
        && resp[7] <= 100
    {
        Some((resp[6] == 1, resp[7]))
    } else {
        None
    }
}

/// Decodes a DriverCore / Aurora / WLMOUSE LOD byte into canonical `"0.7mm"` / `"1mm"` / `"1.2mm"` / `"2mm"` string.
pub fn decode_lod_byte(raw: u8) -> String {
    if raw >= 128 {
        let tenths = raw - 128;
        if tenths == 0 {
            return "1mm".to_string();
        }
        format!("0.{tenths}mm")
    } else if raw == 1 {
        "1mm".to_string()
    } else if raw == 2 {
        "2mm".to_string()
    } else {
        let whole = raw >> 4;
        let frac = raw & 0x0F;
        if whole == 0 {
            "1mm".to_string()
        } else if frac == 0 {
            format!("{whole}mm")
        } else {
            format!("{whole}.{frac}mm")
        }
    }
}

/// Encodes a canonical LOD string (`"0.7mm"`, `"1mm"`, `"1.4mm"`, `"2mm"`, etc.) into the DriverCore protocol byte.
pub fn encode_lod_str(lod: &str) -> u8 {
    let trimmed = lod.trim().trim_end_matches("mm").trim();
    if let Ok(val) = trimmed.parse::<f64>() {
        let tenths = (val * 10.0).round() as i32;
        if tenths < 10 && tenths >= 1 {
            return (tenths as u8) | 0x80;
        }
        if tenths == 10 {
            return 1;
        }
        if tenths == 20 {
            return 2;
        }
        if (11..=19).contains(&tenths) {
            let whole = (tenths / 10) as u8;
            let frac = (tenths % 10) as u8;
            return (whole << 4) | frac;
        }
    }
    match lod {
        "0.7mm" => 7 | 0x80,
        "2mm" => 2,
        _ => 1,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConnectedDevicePresence {
    pub device_kind: &'static str,
    pub dongle_connected: bool,
    pub wired_connected: bool,
    pub bluetooth_connected: bool,
    pub vid: u16,
    pub pid: u16,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ConnectionMode {
    #[serde(rename = "2.4GHz")]
    Wireless24G,
    #[serde(rename = "Wired")]
    Wired,
    #[serde(rename = "Bluetooth")]
    Bluetooth,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceConnectionInfo {
    pub vid: u16,
    pub pid: u16,
    pub connection_mode: ConnectionMode,
    pub product_name: String,
    pub device_kind: String,
}

/// Returns `true` if `(vid, pid)` is owned by the Aurora/WLMOUSE enumerator.
pub fn is_aurora_usb_device(vid: u16, pid: u16) -> bool {
    lookup_aurora_entry(vid, pid).is_some()
}

pub struct MayaHidClient {
    device: HidDevice,
    pub info: DeviceConnectionInfo,
}

impl MayaHidClient {
    /// Detects any connected LAMZU Aurora mouse (wired and/or wireless receiver) and its resolved `device_kind`.
    pub fn detect_connected_aurora_device() -> (Option<&'static str>, bool, bool) {
        let Ok(api) = HidApi::new() else {
            return (None, false, false);
        };
        let mut dongle_connected = false;
        let mut wired_connected = false;
        let mut exact_kind: Option<&'static str> = None;
        let mut shared_dongle: Option<(u16, u16, &'static str)> = None;

        for d in api.device_list() {
            if let Some(entry) = lookup_aurora_entry(d.vendor_id(), d.product_id()) {
                if entry.is_wired {
                    wired_connected = true;
                    exact_kind = Some(entry.device_kind);
                } else {
                    dongle_connected = true;
                    if entry.is_shared_dongle {
                        shared_dongle.get_or_insert((entry.vid, entry.pid, entry.device_kind));
                    } else {
                        exact_kind.get_or_insert(entry.device_kind);
                    }
                }
            }
        }

        if !dongle_connected && !wired_connected {
            clear_cached_aurora_kind();
            return (None, false, false);
        }

        let resolved = exact_kind.or_else(|| {
            let cached = shared_dongle
                .and_then(|(d_vid, d_pid, _)| get_cached_shared_dongle_kind(d_vid, d_pid));
            cached.or_else(|| {
                shared_dongle.and_then(|(d_vid, d_pid, _)| {
                    crate::collection::get_dongle_override(d_vid, d_pid)
                })
            })
        });
        (resolved, dongle_connected, wired_connected)
    }

    /// Enumerates ALL physically connected LAMZU Aurora & WLMOUSE devices (for My Mouse Collection / Stage 2).
    pub fn enumerate_connected_aurora_devices() -> Vec<ConnectedDevicePresence> {
        let Ok(api) = HidApi::new() else {
            return Vec::new();
        };
        let mut by_kind: HashMap<&'static str, ConnectedDevicePresence> = HashMap::new();
        let cached_shared = last_aurora_kind_lock()
            .lock()
            .ok()
            .map(|g| g.clone())
            .unwrap_or_default();
        let mut probed_shared: HashMap<(u16, u16), Option<&'static str>> = HashMap::new();

        for d in api.device_list() {
            if let Some(entry) = lookup_aurora_entry(d.vendor_id(), d.product_id()) {
                let kind = if entry.is_shared_dongle {
                    if let Some(&cached) = cached_shared.get(&(entry.vid, entry.pid)) {
                        cached
                    } else {
                        if probed_shared.get(&(entry.vid, entry.pid)).copied().flatten().is_none()
                            && (d.usage_page() >= 0xFF00
                                || d.interface_number() == 1
                                || d.interface_number() == 2)
                        {
                            let probed = d.open_device(&api).ok().and_then(|device| {
                                let client = Self {
                                    device,
                                    info: DeviceConnectionInfo {
                                        vid: entry.vid,
                                        pid: entry.pid,
                                        connection_mode: if entry.is_wired {
                                            ConnectionMode::Wired
                                        } else {
                                            ConnectionMode::Wireless24G
                                        },
                                        product_name: d
                                            .product_string()
                                            .unwrap_or("")
                                            .to_string(),
                                        device_kind: entry.device_kind.to_string(),
                                    },
                                };
                                let (pvid, ppid) = client.get_paired_device_vid_pid()?;
                                lookup_paired_aurora_entry(entry.vid, pvid, ppid)
                                    .filter(|e| !e.is_shared_dongle)
                                    .map(|e| e.device_kind)
                            });
                            if let Some(k) = probed {
                                if let Ok(mut g) = last_aurora_kind_lock().lock() {
                                    g.insert((entry.vid, entry.pid), k);
                                }
                                probed_shared.insert((entry.vid, entry.pid), Some(k));
                            }
                        }
                        let Some(resolved) =
                            probed_shared.get(&(entry.vid, entry.pid)).copied().flatten()
                        else {
                            continue;
                        };
                        resolved
                    }
                } else {
                    entry.device_kind
                };
                let slot = by_kind.entry(kind).or_insert(ConnectedDevicePresence {
                    device_kind: kind,
                    dongle_connected: false,
                    wired_connected: false,
                    bluetooth_connected: false,
                    vid: entry.vid,
                    pid: entry.pid,
                });
                if entry.is_wired {
                    slot.wired_connected = true;
                    slot.vid = entry.vid;
                    slot.pid = entry.pid;
                } else {
                    slot.dongle_connected = true;
                    if !slot.wired_connected {
                        slot.vid = entry.vid;
                        slot.pid = entry.pid;
                    }
                }
            }
        }
        let mut list: Vec<ConnectedDevicePresence> = by_kind.into_values().collect();
        list.sort_by_key(|p| p.device_kind);
        list
    }

    /// Spec-driven generic Bluetooth HID / BLE HOGP device detector.
    /// Matches any connected Bluetooth HID device against `MouseSpec.bluetooth_device_names`.
    pub fn enumerate_connected_bluetooth_devices() -> Vec<ConnectedDevicePresence> {
        let Ok(api) = HidApi::new() else {
            return Vec::new();
        };
        let mut by_kind: HashMap<&'static str, ConnectedDevicePresence> = HashMap::new();
        for d in api.device_list() {
            let path_lower = d.path().to_string_lossy().to_ascii_lowercase();
            let is_bt = matches!(d.bus_type(), hidapi::BusType::Bluetooth)
                || path_lower.contains("bthledevice")
                || path_lower.contains("bthenum")
                || path_lower.contains("{00001812-0000-1000-8000-00805f9b34fb}");
            if !is_bt {
                continue;
            }
            let Some(product_name) = d.product_string() else {
                continue;
            };
            if let Some(kind) = crate::mouse_specs::find_spec_for_bluetooth_device(product_name) {
                by_kind.entry(kind).or_insert(ConnectedDevicePresence {
                    device_kind: kind,
                    dongle_connected: false,
                    wired_connected: false,
                    bluetooth_connected: true,
                    vid: d.vendor_id(),
                    pid: d.product_id(),
                });
            }
        }
        let mut list: Vec<ConnectedDevicePresence> = by_kind.into_values().collect();
        list.sort_by_key(|p| p.device_kind);
        list
    }

    /// Connects specifically to the requested `device_kind` (supports multi-mouse simultaneous setups).
    pub fn connect_for_kind(
        target_kind: &str,
        preferred: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        let api = HidApi::new().map_err(|e| format!("HidApi init failed: {e}"))?;
        let mut entries: Vec<&'static AuroraPidEntry> = AURORA_PID_TABLE
            .iter()
            .filter(|e| {
                e.device_kind == target_kind
                    || (e.is_shared_dongle
                        && ((target_kind.starts_with("wlmouse-") && e.vid == WLMOUSE_VID)
                            || (target_kind.starts_with("lamzu-") && e.vid == LAMZU_VID)))
            })
            .collect();
        match preferred {
            Some(ConnectionMode::Wired) => entries.retain(|e| e.is_wired),
            Some(ConnectionMode::Wireless24G) => entries.retain(|e| !e.is_wired),
            Some(ConnectionMode::Bluetooth) => return Err("Bluetooth mode does not use Aurora USB HID".to_string()),
            None => {
                // Wired first, then exact wireless, then shared dongle
                entries.sort_by_key(|e| if e.is_wired { 0 } else if !e.is_shared_dongle { 1 } else { 2 });
            }
        }
        entries.dedup_by_key(|e| (e.vid, e.pid));

        for entry in entries {
            let candidates: Vec<_> = api
                .device_list()
                .filter(|d| d.vendor_id() == entry.vid && d.product_id() == entry.pid)
                .collect();
            if candidates.is_empty() {
                continue;
            }
            let mut sorted = candidates;
            sorted.sort_by_key(|d| if d.usage_page() >= 0xFF00 { 0 } else { 1 });

            for dev_info in sorted {
                if let Ok(dev) = dev_info.open_device(&api) {
                    let mut req = [0u8; REPORT_LEN];
                    req[3] = if entry.is_wired { 2 } else { 0 };
                    req[4] = 16;
                    req[6] = 129;

                    if dev.send_feature_report(&req).is_ok() {
                        thread::sleep(Duration::from_millis(10));
                        let mut resp = [0u8; REPORT_LEN];
                        resp[0] = 0x00;
                        if let Ok(n) = dev.get_feature_report(&mut resp) {
                            if n >= 11
                                && (resp[1] == 0xA1
                                    || resp[2] == 0xA1
                                    || resp[6] == 129
                                    || resp[7] == 129)
                            {
                                let mode = if entry.is_wired {
                                    ConnectionMode::Wired
                                } else {
                                    ConnectionMode::Wireless24G
                                };
                                let product_name = dev_info
                                    .product_string()
                                    .unwrap_or(if entry.vid == WLMOUSE_VID {
                                        "WLMOUSE"
                                    } else {
                                        "LAMZU MOUSE"
                                    })
                                    .to_string();
                                let mut client = Self {
                                    device: dev,
                                    info: DeviceConnectionInfo {
                                        vid: entry.vid,
                                        pid: entry.pid,
                                        connection_mode: mode,
                                        product_name,
                                        device_kind: entry.device_kind.to_string(),
                                    },
                                };
                                if entry.is_shared_dongle {
                                    if let Some((p_vid, p_pid)) = client.get_paired_device_vid_pid() {
                                        let resolved = lookup_paired_aurora_entry(entry.vid, p_vid, p_pid)
                                            .map(|paired| paired.device_kind)
                                            .unwrap_or(entry.device_kind);
                                        client.info.device_kind = resolved.to_string();
                                        set_cached_shared_dongle_kind(entry.vid, entry.pid, resolved);
                                    } else if let Some(cached_kind) =
                                        get_cached_shared_dongle_kind(entry.vid, entry.pid)
                                    {
                                        client.info.device_kind = cached_kind.to_string();
                                    }
                                    if client.info.device_kind != target_kind {
                                        continue;
                                    }
                                }
                                return Ok(client);
                            }
                        }
                    }
                }
            }
        }
        Err(format!("Target mouse '{target_kind}' is not connected."))
    }

    /// Lightweight Stage-2 background battery probe for a non-active connected mouse.
    pub fn probe_battery_for_kind(target_kind: &str) -> Option<(bool, u8, ConnectionMode, Option<u16>)> {
        let client = Self::connect_for_kind(target_kind, None).ok()?;
        let mode = client.info.connection_mode;
        let (charging, pct) = client.get_battery_fast().ok()?;
        let eid = client.get_eid();
        Some((charging, pct, mode, eid))
    }

    /// Detects whether any LAMZU Aurora wireless receiver and/or wired mouse are physically connected.
    pub fn detect_connected_hardware() -> (bool, bool) {
        let (_, dongle, wired) = Self::detect_connected_aurora_device();
        (dongle, wired)
    }

    pub fn connect() -> Result<Self, String> {
        Self::connect_with_mode(None)
    }

    pub fn connect_with_mode(preferred: Option<ConnectionMode>) -> Result<Self, String> {
        let api = HidApi::new().map_err(|e| format!("HidApi init failed: {e}"))?;

        // Build ordered candidate entries honoring preferred mode (Wired first when None)
        let mut entries: Vec<&'static AuroraPidEntry> = match preferred {
            Some(ConnectionMode::Wired) => {
                AURORA_PID_TABLE.iter().filter(|e| e.is_wired).collect()
            }
            Some(ConnectionMode::Wireless24G) => {
                AURORA_PID_TABLE.iter().filter(|e| !e.is_wired).collect()
            }
            Some(ConnectionMode::Bluetooth) => return Err("Bluetooth mode does not use Aurora USB HID".to_string()),
            None => {
                let mut v: Vec<&'static AuroraPidEntry> =
                    AURORA_PID_TABLE.iter().filter(|e| e.is_wired).collect();
                v.extend(AURORA_PID_TABLE.iter().filter(|e| !e.is_wired));
                v
            }
        };
        entries.dedup_by_key(|e| (e.vid, e.pid));

        for entry in entries {
            let candidates: Vec<_> = api
                .device_list()
                .filter(|d| d.vendor_id() == entry.vid && d.product_id() == entry.pid)
                .collect();

            if candidates.is_empty() {
                continue;
            }

            let mut sorted = candidates.clone();
            sorted.sort_by_key(|d| if d.usage_page() >= 0xFF00 { 0 } else { 1 });

            for dev_info in sorted {
                if let Ok(dev) = dev_info.open_device(&api) {
                    let mut req = [0u8; REPORT_LEN];
                    req[3] = if entry.is_wired { 2 } else { 0 };
                    req[4] = 16;
                    req[6] = 129;

                    if dev.send_feature_report(&req).is_ok() {
                        thread::sleep(Duration::from_millis(10));
                        let mut resp = [0u8; REPORT_LEN];
                        resp[0] = 0x00;
                        if let Ok(n) = dev.get_feature_report(&mut resp) {
                            if n >= 11
                                && (resp[1] == 0xA1
                                    || resp[2] == 0xA1
                                    || resp[6] == 129
                                    || resp[7] == 129)
                            {
                                let mode = if entry.is_wired {
                                    ConnectionMode::Wired
                                } else {
                                    ConnectionMode::Wireless24G
                                };
                                let product_name = dev_info
                                    .product_string()
                                    .unwrap_or(if entry.vid == WLMOUSE_VID {
                                        "WLMOUSE"
                                    } else {
                                        "LAMZU MOUSE"
                                    })
                                    .to_string();
                                let mut client = Self {
                                    device: dev,
                                    info: DeviceConnectionInfo {
                                        vid: entry.vid,
                                        pid: entry.pid,
                                        connection_mode: mode,
                                        product_name,
                                        device_kind: entry.device_kind.to_string(),
                                    },
                                };
                                let mut resolved_kind: &'static str = entry.device_kind;
                                if entry.is_shared_dongle {
                                    if let Some((p_vid, p_pid)) = client.get_paired_device_vid_pid() {
                                        if let Some(paired) =
                                            lookup_paired_aurora_entry(entry.vid, p_vid, p_pid)
                                        {
                                            resolved_kind = paired.device_kind;
                                            client.info.device_kind = resolved_kind.to_string();
                                        }
                                        set_cached_shared_dongle_kind(
                                            entry.vid,
                                            entry.pid,
                                            resolved_kind,
                                        );
                                    } else if let Some(cached_kind) =
                                        get_cached_shared_dongle_kind(entry.vid, entry.pid)
                                    {
                                        // Mouse may be asleep/off while shared dongle is plugged in:
                                        // preserve any cached kind for this same (vid, pid) instead of clobbering it.
                                        client.info.device_kind = cached_kind.to_string();
                                    } else {
                                        set_cached_shared_dongle_kind(
                                            entry.vid,
                                            entry.pid,
                                            resolved_kind,
                                        );
                                    }
                                }
                                return Ok(client);
                            }
                        }
                    }
                }
            }
        }

        Err("No supported LAMZU Aurora / WLMOUSE mouse (VID: 0x37B0 / 0x373E / 0x36A7) found. Please check the connection.".to_string())
    }

    /// Queries the Aurora receiver for the paired mouse's wired VID/PID (`GetDevicePID`, opcode `0x8B`),
    /// used to disambiguate shared 8K / Orbiter dongles (`0x0048`, `0x0036`, `0x002E`, `0xA863`, `0xA882`).
    pub fn get_paired_device_vid_pid(&self) -> Option<(u16, u16)> {
        let mut req = [0u8; 64];
        req[2] = 1;
        req[3] = 6;
        req[5] = 139;
        req[6] = 2;
        let resp = self.send_and_receive(&req, COMMON_DELAY_MS).ok()?;
        parse_paired_device_vid_pid(self.info.vid, &resp)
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
            ConnectionMode::Wireless24G | ConnectionMode::Bluetooth => delay_ms.max(WIRELESS_MIN_DELAY_MS),
            ConnectionMode::Wired => delay_ms,
        };
        let poll_ms = match self.info.connection_mode {
            ConnectionMode::Wireless24G | ConnectionMode::Bluetooth => 20,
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

    /// Reads the mouse edition / color ID (`getEID`, opcode `0x82`), used by official
    /// LAMZU Aurora & WLMOUSE Web Drivers to distinguish special editions (e.g. REJECT, Fnatic)
    /// and colorways that share the same USB VID/PID.
    pub fn get_eid(&self) -> Option<u16> {
        let is_wlmouse = self.info.vid == WLMOUSE_VID;
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = if is_wlmouse { 2 } else { 1 };
        req[5] = 130; // 0x82
        let resp = self.send_and_receive(&req, 30).ok()?;
        parse_eid_response(is_wlmouse, &resp)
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
                ConnectionMode::Wireless24G | ConnectionMode::Bluetooth => (3, 50, 6, 25),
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
            Ok(resp[7].clamp(1, 6))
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
            ConnectionMode::Wireless24G | ConnectionMode::Bluetooth => (5, 15),
        };
        for _ in 0..max_polls {
            thread::sleep(Duration::from_millis(interval_ms));
            let resp = self.get_report()?;
            if resp[0] == 0xA1 && resp[2] == 2 && resp[4] == 1 && resp[5] == 130 && resp[6] == profile {
                return Ok(resp[7].clamp(1, 6));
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
            let count = resp[7].clamp(1, 6);
            let mut stages = Vec::with_capacity(6);
            for i in 0..6 {
                let base = 8 + i * 4;
                if base + 3 >= resp.len() {
                    break;
                }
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
        let mut colors = Vec::with_capacity(6);
        for i in 0..6 {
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

    pub fn get_lod_ex(&self, profile: u8) -> Result<(String, bool), String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 3;
        req[4] = 1;
        req[5] = 136;
        req[6] = profile;
        let resp = self.send_and_receive(&req, COMMON_DELAY_MS)?;
        let lod = decode_lod_byte(resp[7]);
        let precise_mode = resp[8] == 11;
        Ok((lod, precise_mode))
    }

    pub fn get_lod(&self, profile: u8) -> Result<String, String> {
        self.get_lod_ex(profile).map(|(lod, _)| lod)
    }

    pub fn get_button_combine(&self, profile: u8) -> Result<bool, String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 3;
        req[5] = 129;
        req[6] = profile;
        let resp = self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(resp[7] == 1)
    }

    pub fn set_button_combine(&self, profile: u8, enabled: bool) -> Result<(), String> {
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = 2;
        req[4] = 3;
        req[5] = 1;
        req[6] = profile;
        req[7] = if enabled { 1 } else { 0 };
        self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(())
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
        let wait_ms = match self.info.connection_mode {
            ConnectionMode::Wireless24G | ConnectionMode::Bluetooth => WIRELESS_MIN_DELAY_MS,
            ConnectionMode::Wired => COMMON_DELAY_MS,
        };
        self.set_report(&req)?;
        thread::sleep(Duration::from_millis(wait_ms));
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
        for (i, &(x, y)) in stages.iter().take(6).enumerate() {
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

    pub fn set_lod_ex(&self, profile: u8, lod: &str, precise_mode: Option<bool>) -> Result<(), String> {
        let val = encode_lod_str(lod);
        let mut req = [0u8; 64];
        req[2] = 2;
        req[3] = if precise_mode.is_some() { 3 } else { 2 };
        req[4] = 1;
        req[5] = 8;
        req[6] = profile;
        req[7] = val;
        if let Some(is_precise) = precise_mode {
            req[8] = if is_precise { 11 } else { 3 };
        }
        self.send_and_receive(&req, COMMON_DELAY_MS)?;
        Ok(())
    }

    pub fn set_lod(&self, profile: u8, lod: &str) -> Result<(), String> {
        self.set_lod_ex(profile, lod, None)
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

        // 3b) get_button (group 3, op 128) validates echoed button_id in resp[7]
        let mut btn_req = [0u8; 64];
        btn_req[2] = 2;
        btn_req[4] = 3;
        btn_req[5] = 128;
        btn_req[6] = 1;
        btn_req[7] = 4;
        let mut btn_resp = [0u8; 64];
        btn_resp[0] = 0xA1;
        btn_resp[2] = 2;
        btn_resp[4] = 3;
        btn_resp[5] = 128;
        btn_resp[6] = 1;
        btn_resp[7] = 4;
        assert!(resp_matches_request(&btn_req, &btn_resp));
        let mut btn_resp_stale = btn_resp;
        btn_resp_stale[7] = 3;
        assert!(!resp_matches_request(&btn_req, &btn_resp_stale));

        // 3c) GetDevicePID (target 1, op 139) skips profile-echo check on resp[6]
        let mut pid_req = [0u8; 64];
        pid_req[2] = 1;
        pid_req[5] = 139;
        pid_req[6] = 2;
        let mut pid_resp = [0u8; 64];
        pid_resp[0] = 0xA1;
        pid_resp[2] = 1;
        pid_resp[5] = 139;
        pid_resp[6] = 0; // non-echoed byte must still match
        assert!(resp_matches_request(&pid_req, &pid_resp));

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

        // 5) Sleep / uninitialized 0% battery response must be rejected (preserve last known %)
        let mut bat_zero = bat;
        bat_zero[7] = 0;
        assert_eq!(parse_battery_response(&bat_zero), None);

        let mut bat_sleep_a0 = bat;
        bat_sleep_a0[0] = 0xA0;
        bat_sleep_a0[7] = 0;
        assert_eq!(parse_battery_response(&bat_sleep_a0), None);
    }

    #[test]
    fn precise_lod_and_wlmouse_pid_table_roundtrip() {
        let cases = [
            ("0.7mm", 0x87u8),
            ("0.8mm", 0x88u8),
            ("0.9mm", 0x89u8),
            ("1mm", 1u8),
            ("1.1mm", 0x11u8),
            ("1.2mm", 0x12u8),
            ("1.5mm", 0x15u8),
            ("1.7mm", 0x17u8),
            ("2mm", 2u8),
        ];
        for (label, expected_byte) in cases {
            let encoded = encode_lod_str(label);
            assert_eq!(encoded, expected_byte, "encode failed for {label}");
            let decoded = decode_lod_byte(encoded);
            assert_eq!(decoded, label, "decode failed for {label}");
        }

        // Verify WLMOUSE VID/PID lookups from official gm.wlmouse.gg env-models.json
        assert_eq!(lookup_aurora_entry(WLMOUSE_VID, 0xA856).map(|e| e.device_kind), Some("wlmouse-beast-x-v2"));
        assert_eq!(lookup_aurora_entry(WLMOUSE_VID, 0xA860).map(|e| e.device_kind), Some("wlmouse-beast-g"));
        assert_eq!(lookup_aurora_entry(WLMOUSE_VID, 0xA870).map(|e| e.device_kind), Some("wlmouse-beast-x-pro"));
        assert_eq!(lookup_aurora_entry(WLMOUSE_VID, 0xA859).map(|e| (e.device_kind, e.is_wired)), Some(("wlmouse-huan-m", true)));
        assert_eq!(lookup_aurora_entry(WLMOUSE_VID, 0xA863).map(|e| e.is_shared_dongle), Some(true));
        assert_eq!(lookup_aurora_entry(WLMOUSE_VID, 0xA882).map(|e| e.is_shared_dongle), Some(true));
        // Verify Orcus V2 (LM20) wired PID 0x37B0:0x0056
        assert_eq!(
            lookup_aurora_entry(LAMZU_VID, 0x0056).map(|e| (e.device_kind, e.is_wired)),
            Some(("lamzu-orcus", true))
        );
    }

    #[test]
    fn parse_eid_response_handles_lamzu_and_wlmouse_formats() {
        let mut resp = [0u8; 64];
        resp[0] = 0xA1;
        resp[5] = 130;

        // LAMZU 1-byte EID ignores resp[7] garbage
        resp[6] = 4;
        resp[7] = 0x99;
        assert_eq!(parse_eid_response(false, &resp), Some(4));

        // LAMZU 0 returns None; 255 is valid (e.g. Fnatic MAYA X Device_255)
        resp[6] = 0;
        assert_eq!(parse_eid_response(false, &resp), None);
        resp[6] = 255;
        assert_eq!(parse_eid_response(false, &resp), Some(255));

        // WLMOUSE 1-byte EID with resp[7] == 0 or 255
        resp[6] = 3;
        resp[7] = 0;
        assert_eq!(parse_eid_response(true, &resp), Some(3));
        resp[7] = 255;
        assert_eq!(parse_eid_response(true, &resp), Some(3));

        // WLMOUSE 2-byte big-endian EID (0xFF01..=0xFF04)
        resp[6] = 0xFF;
        resp[7] = 0x01;
        assert_eq!(parse_eid_response(true, &resp), Some(0xFF01));
        resp[6] = 0xFF;
        resp[7] = 0x04;
        assert_eq!(parse_eid_response(true, &resp), Some(0xFF04));

        // WLMOUSE unset/empty values
        resp[6] = 0;
        resp[7] = 0;
        assert_eq!(parse_eid_response(true, &resp), None);
        resp[6] = 0xFF;
        resp[7] = 0xFF;
        assert_eq!(parse_eid_response(true, &resp), None);
        resp[6] = 0xFF;
        resp[7] = 0x00;
        assert_eq!(parse_eid_response(true, &resp), None);

        // Wrong opcode returns None
        resp[5] = 131;
        resp[6] = 3;
        resp[7] = 0;
        assert_eq!(parse_eid_response(true, &resp), None);
        assert_eq!(parse_eid_response(false, &resp), None);
    }

    #[test]
    fn paired_device_vid_pid_handles_wlmouse_swap_and_fallback() {
        // Normal WLMOUSE HUAN M (0x36A7:0xA859)
        let mut resp = [0u8; 64];
        resp[0] = 0xA1;
        resp[8] = 0x36;
        resp[9] = 0xA7;
        resp[10] = 0xA8;
        resp[11] = 0x59;
        let (v, p) = parse_paired_device_vid_pid(WLMOUSE_VID, &resp).unwrap();
        assert_eq!((v, p), (0x36A7, 0xA859));
        assert_eq!(
            lookup_paired_aurora_entry(WLMOUSE_VID, v, p).map(|e| e.device_kind),
            Some("wlmouse-huan-m")
        );

        // Swapped VID/PID quirk: vid=0xA859, pid=0x36A7
        resp[8] = 0xA8;
        resp[9] = 0x59;
        resp[10] = 0x36;
        resp[11] = 0xA7;
        let (v, p) = parse_paired_device_vid_pid(WLMOUSE_VID, &resp).unwrap();
        assert_eq!((v, p), (0x36A7, 0xA859));
        assert_eq!(
            lookup_paired_aurora_entry(WLMOUSE_VID, v, p).map(|e| e.device_kind),
            Some("wlmouse-huan-m")
        );

        // Fallback lookup when vid == 0 or mismatched
        assert_eq!(
            lookup_paired_aurora_entry(WLMOUSE_VID, 0x0000, 0xA859).map(|e| e.device_kind),
            Some("wlmouse-huan-m")
        );
        assert_eq!(
            lookup_paired_aurora_entry(WLMOUSE_VID, 0x1234, 0xA859).map(|e| e.device_kind),
            Some("wlmouse-huan-m")
        );

        // LAMZU Orcus V2 via shared 8K dongle 0x37B0:0x0048
        assert_eq!(
            lookup_paired_aurora_entry(LAMZU_VID, 0x37B0, 0x0056).map(|e| e.device_kind),
            Some("lamzu-orcus")
        );
    }

    #[test]
    fn shared_dongle_cache_is_keyed_per_vid_pid() {
        clear_cached_aurora_kind();
        set_cached_shared_dongle_kind(LAMZU_VID, 0x0048, "lamzu-maya-s-v2");
        set_cached_shared_dongle_kind(WLMOUSE_VID, 0xA863, "wlmouse-huan-m");
        assert_eq!(
            get_cached_shared_dongle_kind(LAMZU_VID, 0x0048),
            Some("lamzu-maya-s-v2")
        );
        assert_eq!(
            get_cached_shared_dongle_kind(WLMOUSE_VID, 0xA863),
            Some("wlmouse-huan-m")
        );
        assert_eq!(get_cached_shared_dongle_kind(LAMZU_VID, 0x002E), None);
        clear_cached_aurora_kind();
    }
}
