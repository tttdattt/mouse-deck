//! CompX Report-8 (17-byte) HID protocol driver for LAMZU legacy & Crystal Wireless mice:
//! - NORDIC VERSION (`VID 0x3554`: Wired `0xF50F`, 1K `0xF50D`, 4K `0xF510`)
//! - CRYSTAL WIRELESS (`VID 0x3554`: Wired `0xF50F`, 1K `0xF50D`, 4K `0xF510`, 8K `0xF517`)
//! - BK Version (`VID 0x25A7`: `0xFA7B`, `0xFA7C` — Atlantis OG V1/V2 & Atlantis MINI)
//!
//! Verified against LAMZU official `Config.ini` / `Cfg.ini` and open-source CompX Report-8 specs.

use crate::hid_protocol::ConnectionMode;
use crate::models::{
    sleep_label_to_sec, sleep_sec_to_label, ButtonAssignment, ButtonsConfig, DpiStage,
    KeyModifiers, PerformanceConfig, ProfileConfig,
};
use hidapi::{HidApi, HidDevice};
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};

pub const COMPX_VID: u16 = 0x3554;
pub const ATK_VID: u16 = 0x373B;
pub const VGN_VID: u16 = 0x391D;
pub const PWNAGE_VID: u16 = 0x3662;
pub const PWNAGE_SYMM3_WIRED_PID: u16 = 0x2011;
pub const PWNAGE_SYMM3_WIRELESS_PID: u16 = 0x2012;
pub const PWNAGE_COMPX_CID: u8 = 7;
pub const PULSAR_COMPX_CID: u8 = 0x06;
pub const LAMZU_BK_COMPX_CID: u8 = 0x27;
pub const COMPX_WIRED_PID: u16 = 0xF50F;
pub const COMPX_1K_DONGLE_PID: u16 = 0xF50D;
pub const COMPX_4K_DONGLE_PID: u16 = 0xF510;
pub const COMPX_8K_CRYSTAL_PID: u16 = 0xF517;
// Attack Shark CompX (cid = 124 / 0x7C) additional PIDs from controlhub.top/AttackShark/cfg.json
pub const ATTACK_SHARK_COMPX_CID: u8 = 124;
// Scyrox Gen 1 CompX (cid = 62 / 0x3E) from www.scyrox.net/cfg.json (V8 mid=[1,10,11], V6 mid=[2,12,13])
pub const SCYROX_COMPX_CID: u8 = 62;
// VGN CompX (cid = 2 for Dragonfly F1 series; cid = 118 / 0x76 for F1 SE / F2 / Y2 / Dragonfly 3 Master)
pub const VGN_F1_COMPX_CID: u8 = 2;
pub const VGN_COMPX_CID: u8 = 118;
// AIM1 CompX (cid = 100 for AIM1 VELA: mid 3=Black, 4=White)
pub const AIM1_COMPX_CID: u8 = 100;
// ATK / VXE CompX v2 (cid = 1 on VID 0x373B)
pub const ATK_V2_COMPX_CID: u8 = 1;
// GravaStar Mercury CompX (cid = 18 on VID 0x3554, verified from GravaStar_v1.2.1.0_2025.12.09_setup.exe Config.ini + Online0..4.png)
pub const GRAVASTAR_COMPX_CID: u8 = 18;
pub const COMPX_AS_WIRED_PIDS: &[u16] = &[0xF5F6, 0xF515, 0xF50E, 0xF516];
pub const COMPX_AS_WIRELESS_PIDS: &[u16] = &[0xFB43, 0xFB44];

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

pub fn clear_cached_compx_kind() {
    if let Ok(mut g) = last_compx_kind_lock().lock() {
        *g = None;
    }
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
    let spec = crate::mouse_specs::get_spec_for_device(kind);
    matches!(spec.protocol.as_str(), "compx" | "compx_bk")
}

/// Returns `true` if `(vid, pid)` is exclusively owned and enumerated by `CompxHidClient`.
/// Prevents the generic `collection.rs` USB loop from bypassing CID/MID disambiguation.
pub fn is_compx_managed_usb_device(vid: u16, pid: u16) -> bool {
    if crate::mouse_specs::is_pulsar_only_compx_vid_pid(vid, pid) {
        return false;
    }
    matches!(vid, COMPX_VID | ATK_VID | VGN_VID)
        || (vid == BK_VID && matches!(pid, BK_WIRED_PID | BK_DONGLE_PID))
        || (vid == PWNAGE_VID && matches!(pid, PWNAGE_SYMM3_WIRED_PID | PWNAGE_SYMM3_WIRELESS_PID))
        || (vid == 0x33E4 && matches!(pid, 0x3854 | 0x3850 | 0x001A | 0x00AA))
}

/// Returns `true` if `(vid, pid)` is a wireless CompX/ATK/VGN/BK/G-Wolves receiver whose paired
/// model MUST be identified by live hardware CID/MID query (never guessed from PID alone).
pub fn is_cid_mid_required_wireless_receiver(vid: u16, pid: u16) -> bool {
    if crate::mouse_specs::is_pulsar_only_compx_vid_pid(vid, pid) {
        return false;
    }
    if vid == 0x33E4 && matches!(pid, 0x3854 | 0x3850) {
        return true;
    }
    if vid == BK_VID && pid == BK_DONGLE_PID {
        return true;
    }
    // Single-model dedicated dongles without CID/MID sharing
    if vid == COMPX_VID && pid == 0xFB1A {
        return false; // AIM1 Shigure dedicated dongle
    }
    if vid == PWNAGE_VID && pid == PWNAGE_SYMM3_WIRELESS_PID {
        return false;
    }
    static RECEIVER_SET: OnceLock<std::collections::HashSet<(u16, u16)>> = OnceLock::new();
    let set = RECEIVER_SET.get_or_init(|| {
        let mut s = std::collections::HashSet::new();
        for &kind in crate::mouse_specs::ALL_SUPPORTED_DEVICE_KINDS {
            let spec = crate::mouse_specs::get_spec_for_device(kind);
            if !matches!(spec.protocol.as_str(), "compx" | "compx_bk") {
                continue;
            }
            if let Some(svid) = spec.vendor_id_u16() {
                if matches!(svid, COMPX_VID | ATK_VID | VGN_VID) {
                    for wpid in spec.wireless_pids_u16() {
                        if !(svid == COMPX_VID && wpid == 0xFB1A) {
                            s.insert((svid, wpid));
                        }
                    }
                }
            }
        }
        // Known multi-model / alternate hardware revision receivers
        s.insert((ATK_VID, 0x10C9));
        s.insert((ATK_VID, 0x1216));
        s.insert((ATK_VID, 0x1085));
        s.insert((ATK_VID, 0x101A));
        s.insert((ATK_VID, 0x101B));
        s.insert((COMPX_VID, 0xFB58));
        s.insert((VGN_VID, 0x1A32));
        s.insert((COMPX_VID, 0xF58A));
        s.insert((COMPX_VID, 0xF58E));
        s.insert((COMPX_VID, 0xF590));
        s
    });
    set.contains(&(vid, pid))
}

fn is_lamzu_legacy_compx_pid(vid: u16, pid: u16) -> bool {
    (vid == COMPX_VID
        && matches!(
            pid,
            COMPX_WIRED_PID | COMPX_1K_DONGLE_PID | COMPX_4K_DONGLE_PID | COMPX_8K_CRYSTAL_PID
        ))
        || (vid == BK_VID && matches!(pid, BK_WIRED_PID | BK_DONGLE_PID))
}

/// Parses CompX `GetMouseCIDMID` (`0x10`) 17-byte reply -> `Some((cid, mid))`.
/// Real hardware capture (e.g. ATK A9 Plus NK):
///   `08 10 00 00 00 02 02 53 ... e6` -> `Some((2, 83))`
pub fn parse_compx_cid_mid_0x10_reply(resp: &[u8; FRAME_LEN]) -> Option<(u8, u8)> {
    if resp[0] == REPORT_ID
        && resp[1] == 0x10
        && resp[2] == 0x00
        && resp[5] >= 2
        && (resp[6] != 0 || resp[7] != 0)
    {
        Some((resp[6], resp[7]))
    } else {
        None
    }
}

/// Builds a 64-byte ATK BITMOUSE `0x4A` CID/MID request (`usagePage 0xFF05, usage 0x0001, report 0x08`).
pub fn build_bitmouse_cid_mid_request(target: u8) -> [u8; 64] {
    let mut buf = [0u8; 64];
    buf[0] = REPORT_ID;
    buf[2] = 0x72;
    buf[3] = 0x08;
    buf[4] = 0x00;
    buf[5] = target;
    buf[6] = 0x4A;
    buf[7] = 0x06;
    buf[1] = 0x72u8
        .wrapping_add(0x08)
        .wrapping_add(target)
        .wrapping_add(0x4A)
        .wrapping_add(0x06);
    buf
}

/// Parses a 64-byte ATK BITMOUSE `0x4A` CID/MID reply -> `Some((cid, mid))`.
/// Real hardware capture (`VXE R1 NK` `0x373B:0x1216`):
///   `08 72 00 0a 00 4a 06 00 02 08 ...` -> `Some((2, 8))`
pub fn parse_bitmouse_cid_mid_reply(resp: &[u8]) -> Option<(u8, u8)> {
    if resp.len() >= 10
        && resp[0] == REPORT_ID
        && resp[1] == 0x72
        && resp[2] == 0x00
        && resp[5] == 0x4A
        && resp[6] >= 0x03
        && (resp[8] != 0 || resp[9] != 0)
    {
        Some((resp[8], resp[9]))
    } else {
        None
    }
}

fn probe_bitmouse_cid_mid(device: &HidDevice, is_wired: bool) -> Option<(u8, u8)> {
    let targets = if is_wired { [0u8, 1u8] } else { [1u8, 0u8] };
    for target in targets {
        let req = build_bitmouse_cid_mid_request(target);
        let mut drain = [0u8; 64];
        while device.read_timeout(&mut drain, 2).unwrap_or(0) > 0 {}
        if device.write(&req).is_err() {
            continue;
        }
        let start = Instant::now();
        let mut buf = [0u8; 64];
        while start.elapsed() < Duration::from_millis(160) {
            if let Ok(n) = device.read_timeout(&mut buf, 25) {
                if let Some(pair) = parse_bitmouse_cid_mid_reply(&buf[..n]) {
                    return Some(pair);
                }
            }
        }
    }
    None
}

fn resolve_compx_by_cid_mid_only(vid: u16, pid: u16, cid: u8, mid: u8) -> Option<&'static str> {
    if let Some(kind) = crate::mouse_specs::find_spec_for_compx_cid_mid(vid, cid, mid) {
        return Some(kind);
    }
    if vid == COMPX_VID && cid == AIM1_COMPX_CID && matches!(mid, 3 | 4) {
        return Some("aim1-vela");
    }
    if cid == PWNAGE_COMPX_CID {
        if let Some(kind) = pwnage_device_kind_from_mid(mid) {
            return Some(kind);
        }
    }
    if cid == ATTACK_SHARK_COMPX_CID {
        if let Some(kind) = attack_shark_device_kind_from_mid(mid) {
            return Some(kind);
        }
    }
    if cid == SCYROX_COMPX_CID {
        if let Some(kind) = scyrox_device_kind_from_mid(mid) {
            return Some(kind);
        }
    }
    if cid == GRAVASTAR_COMPX_CID {
        if let Some(kind) = gravastar_device_kind_from_mid(mid) {
            return Some(kind);
        }
    }
    if let Some(kind) = vxe_atk_device_kind_from_cid_mid(vid, pid, cid, mid) {
        return Some(kind);
    }
    if cid == VGN_F1_COMPX_CID || cid == VGN_COMPX_CID {
        if let Some(kind) = vgn_device_kind_from_cid_mid(cid, mid) {
            return Some(kind);
        }
    }
    let is_lamzu_shared_pid = (vid == COMPX_VID
        && matches!(
            pid,
            COMPX_WIRED_PID | COMPX_1K_DONGLE_PID | COMPX_4K_DONGLE_PID | COMPX_8K_CRYSTAL_PID
        )
        && cid != PULSAR_COMPX_CID)
        || (vid == BK_VID
            && matches!(pid, BK_WIRED_PID | BK_DONGLE_PID)
            && cid != PULSAR_COMPX_CID);
    if is_lamzu_shared_pid {
        if let Some(kind) = device_kind_from_mid(vid, mid) {
            return Some(kind);
        }
    }
    None
}

/// Collects all deduplicated `(vid, pid, is_wired)` tuples across all `compx` / `compx_bk` specs.
pub fn collect_compx_candidates(preferred: Option<ConnectionMode>) -> Vec<(u16, u16, bool)> {
    let mut wired: Vec<(u16, u16, bool)> = Vec::new();
    let mut wireless: Vec<(u16, u16, bool)> = Vec::new();
    for &kind in crate::mouse_specs::ALL_SUPPORTED_DEVICE_KINDS {
        let spec = crate::mouse_specs::get_spec_for_device(kind);
        if !matches!(spec.protocol.as_str(), "compx" | "compx_bk") {
            continue;
        }
        let Some(vid) = spec.vendor_id_u16() else {
            continue;
        };
        for pid in spec.wired_pids_u16() {
            if !wired.contains(&(vid, pid, true)) {
                wired.push((vid, pid, true));
            }
        }
        for pid in spec.wireless_pids_u16() {
            if !wireless.contains(&(vid, pid, false)) {
                wireless.push((vid, pid, false));
            }
        }
    }
    // Additional VGN CompX hardware revisions (alternate VID/PIDs)
    for &(vid, pid, is_w) in &[
        (COMPX_VID, 0xFB59, true),  // VGN Dragonfly 3 Master / Master+ alt wired
        (COMPX_VID, 0xFB58, false), // VGN Dragonfly 3 Master / Master+ alt 8K dongle
        (VGN_VID, 0x1038, true),    // VGN Dragonfly F1 V2 SE+ CompX rev wired
        (VGN_VID, 0x1A32, false),   // VGN Dragonfly F1 V2 SE+ CompX rev wireless
    ] {
        let target = if is_w { &mut wired } else { &mut wireless };
        if !target.contains(&(vid, pid, is_w)) {
            target.push((vid, pid, is_w));
        }
    }
    // G-Wolves CompX / JM03 shared dongles & wired PIDs
    for &(vid, pid, is_w) in &[
        (0x33E4, 0x3854, false), // G-Wolves Receiver RS 8K dongle
        (0x33E4, 0x3850, false), // G-Wolves nRF52840 CompX dongle
        (0x33E4, 0x001A, false), // G-Wolves JM03 3370 dongle
        (0x33E4, 0x00AA, true),  // G-Wolves JM03 3370 wired
    ] {
        let target = if is_w { &mut wired } else { &mut wireless };
        if !target.contains(&(vid, pid, is_w)) {
            target.push((vid, pid, is_w));
        }
    }
    match preferred {
        Some(ConnectionMode::Wired) => wired,
        Some(ConnectionMode::Wireless24G) => wireless,
        Some(ConnectionMode::Bluetooth) => Vec::new(),
        None => {
            wired.extend(wireless);
            wired
        }
    }
}

/// Resolves a CompX `(vid, pid, cid, mid, product_name)` to the exact `device_kind` without
/// guessing or falling back to a hardcoded default model. Returns `None` when a shared wireless
/// receiver does not reply with a valid `(CID, MID)`.
pub fn try_resolve_compx_device_kind(
    vid: u16,
    pid: u16,
    cid_mid: Option<(u8, u8)>,
    product_name: Option<&str>,
) -> Option<&'static str> {
    if vid == PWNAGE_VID
        && matches!(pid, PWNAGE_SYMM3_WIRED_PID | PWNAGE_SYMM3_WIRELESS_PID)
    {
        return Some("pwnage-ultra-custom-pro-symm-3");
    }
    if vid == crate::protocols::gwolves_protocol::GWOLVES_VID {
        if let Some((_, mid)) = cid_mid {
            if let Some(kind) =
                crate::protocols::gwolves_protocol::resolve_gwolves_compx_kind(vid, pid, mid)
            {
                return Some(kind);
            }
        }
        return None;
    }
    if let Some((cid, mid)) = cid_mid {
        if let Some(kind) = resolve_compx_by_cid_mid_only(vid, pid, cid, mid) {
            return Some(kind);
        }
    }
    // NEVER guess a shared wireless receiver from USB PID or generic product name when CID/MID
    // is unavailable OR returns an unrecognized (cid, mid) pair.
    // Exception: Pulsar Areson P1 (0x25A7:0xFA7C, CID=0x06) carries an explicit non-dongle product name.
    let is_pulsar_bk_explicit = vid == BK_VID
        && matches!(cid_mid, Some((PULSAR_COMPX_CID, _)))
        && product_name.is_some_and(|s| !s.trim().is_empty());
    if !is_pulsar_bk_explicit
        && (is_cid_mid_required_wireless_receiver(vid, pid)
            || crate::mouse_specs::is_spec_shared_wireless_receiver(vid, pid))
    {
        return None;
    }
    if let Some((kind, _)) = crate::mouse_specs::find_spec_for_usb_device(vid, pid, product_name) {
        return Some(kind);
    }
    None
}

/// Maps verified ATK / VXE CompX `(vid, pid, cid, mid)` tuples (ATK HUB v3.2.38 `GetMouseCIDMID`)
/// to exact `device_kind`.
pub fn vxe_atk_device_kind_from_cid_mid(
    vid: u16,
    pid: u16,
    cid: u8,
    mid: u8,
) -> Option<&'static str> {
    match (vid, cid, mid) {
        // VID 0x3554 (CompX) ATK & VXE models
        (COMPX_VID, VGN_F1_COMPX_CID, 1 | 2) if pid == 0xF503 => Some("atk-f1-pro"),
        (COMPX_VID, VGN_F1_COMPX_CID, 104) => Some("atk-f1-pro"),
        (COMPX_VID, VGN_F1_COMPX_CID, 3 | 4) if pid == 0xF505 => Some("atk-f1-pro-max"),
        (COMPX_VID, VGN_F1_COMPX_CID, 105) => Some("atk-f1-pro-max"),
        (COMPX_VID, VGN_F1_COMPX_CID, 7 | 8) => Some("vxe-r1-pro"),
        (COMPX_VID, VGN_F1_COMPX_CID, 11 | 12) => Some("vxe-r1"),
        (COMPX_VID, VGN_F1_COMPX_CID, 27 | 28 | 34) => Some("vxe-r1-pro-max"),
        (COMPX_VID, VGN_F1_COMPX_CID, 29 | 30) => Some("vxe-r1-se"),
        (COMPX_VID, VGN_F1_COMPX_CID, 31 | 32 | 116) => Some("vxe-r1-se-plus"),

        // VID 0x373B (ATK) CID 1 (Gen 2 / Air / Mini / V2 / V3 / Zero / Ghost / Duckbill / Phantom)
        // Specific PID disambiguations before generic CID/MID arms:
        (ATK_VID, ATK_V2_COMPX_CID, 8) if pid == 0x129E => Some("atk-zero-plus"),
        (ATK_VID, 8, 1) if pid == 0x129E => Some("atk-zero-plus"),
        (ATK_VID, ATK_V2_COMPX_CID, 24) if pid == 0x1331 => Some("atk-zero-plus"),
        (ATK_VID, ATK_V2_COMPX_CID, 17) if pid == 0x1304 => Some("atk-f1-v3-ultimate-plus-frosted"),
        (ATK_VID, ATK_V2_COMPX_CID, 18) if pid == 0x1308 => Some("atk-f1-v3-ultimate-plus-frosted"),
        (ATK_VID, ATK_V2_COMPX_CID, 28) if pid == 0x1345 => Some("atk-f1-v3-ultimate-plus-frosted"),
        (ATK_VID, ATK_V2_COMPX_CID, 63 | 64) if matches!(pid, 0x12A7 | 0x12A8 | 0x12A9) => {
            Some("atk-f1-v3-ultimate-plus-frosted")
        }
        (ATK_VID, ATK_V2_COMPX_CID, 2) => Some("atk-duckbill"),
        (ATK_VID, ATK_V2_COMPX_CID, 3) => Some("atk-a9-ultimate"),
        (ATK_VID, ATK_V2_COMPX_CID, 4) => Some("atk-zero-extreme"),
        (ATK_VID, ATK_V2_COMPX_CID, 5) => Some("atk-y9-ultimate"),
        (ATK_VID, ATK_V2_COMPX_CID, 6 | 38) => Some("atk-a9-ultra-max-2-0"),
        (ATK_VID, ATK_V2_COMPX_CID, 7) => Some("atk-f1-v2-extreme"),
        (ATK_VID, ATK_V2_COMPX_CID, 8) => Some("atk-f1-v2-ultimate"),
        (ATK_VID, ATK_V2_COMPX_CID, 9) => Some("atk-x1-v2-extreme"),
        (ATK_VID, ATK_V2_COMPX_CID, 10) => Some("atk-x1-v2-ultimate"),
        (ATK_VID, ATK_V2_COMPX_CID, 11 | 32 | 87) => Some("atk-x1-v2-ultra-max"),
        (ATK_VID, ATK_V2_COMPX_CID, 12 | 33) => Some("atk-f1-v2-ultra-max"),
        (ATK_VID, ATK_V2_COMPX_CID, 16) => Some("atk-u2-v2-ultimate"),
        (ATK_VID, ATK_V2_COMPX_CID, 17) => Some("atk-u2-v2-mini"),
        (ATK_VID, ATK_V2_COMPX_CID, 19) => Some("atk-z1-v2-ultimate"),
        (ATK_VID, ATK_V2_COMPX_CID, 21) => Some("atk-a9-air"),
        (ATK_VID, ATK_V2_COMPX_CID, 23) => Some("atk-ghost-extreme"),
        (ATK_VID, ATK_V2_COMPX_CID, 24) => Some("atk-ghost-ultimate"),
        (ATK_VID, ATK_V2_COMPX_CID, 26) => Some("atk-zero"),
        (ATK_VID, ATK_V2_COMPX_CID, 27 | 28) => Some("atk-a9-mini"),
        (ATK_VID, ATK_V2_COMPX_CID, 31 | 52) => Some("atk-a9-mini-plus"),
        (ATK_VID, ATK_V2_COMPX_CID, 39 | 53) => Some("atk-a9-ultimate-plus"),
        (ATK_VID, ATK_V2_COMPX_CID, 40 | 54) => Some("atk-a9-air-plus"),
        (ATK_VID, ATK_V2_COMPX_CID, 42 | 61) => Some("atk-x1-v2-air-plus"),
        (ATK_VID, ATK_V2_COMPX_CID, 45) => Some("atk-x1-v2-extreme-plus"),
        (ATK_VID, ATK_V2_COMPX_CID, 46) => Some("atk-x1-v2-ultimate-plus"),
        (ATK_VID, ATK_V2_COMPX_CID, 47) => Some("atk-zero-extreme-plus"),
        (ATK_VID, ATK_V2_COMPX_CID, 48) => Some("atk-ghost-extreme-plus"),
        (ATK_VID, ATK_V2_COMPX_CID, 49) => Some("atk-ghost-ultimate-plus"),
        (ATK_VID, ATK_V2_COMPX_CID, 50) => Some("atk-u2-v2-ultimate-plus"),
        (ATK_VID, ATK_V2_COMPX_CID, 51) => Some("atk-u2-v2-mini-plus"),
        (ATK_VID, ATK_V2_COMPX_CID, 55) => Some("atk-phantom-ultimate"),
        (ATK_VID, ATK_V2_COMPX_CID, 58) => Some("atk-f1-v3-extreme-plus"),
        (ATK_VID, ATK_V2_COMPX_CID, 62 | 63 | 64) => Some("atk-f1-v3-ultimate-plus"),
        (ATK_VID, ATK_V2_COMPX_CID, 67) => Some("atk-z1-v2-ultimate-plus"),

        // VID 0x373B (ATK) CID 2 (Gen 1 A9 / F1 / Fierce X / U2 / X1 / Y9 / Z1 & VXE)
        (ATK_VID, VGN_F1_COMPX_CID, 8) if matches!(pid, 0x124C | 0x1216) => Some("vxe-r1-n"),
        (ATK_VID, VGN_F1_COMPX_CID, 28) if matches!(pid, 0x1311 | 0x1216) => Some("vxe-r1-n"),
        (ATK_VID, VGN_F1_COMPX_CID, 43) if matches!(pid, 0x135C | 0x1216) => Some("vxe-r1-n"),
        (ATK_VID, VGN_F1_COMPX_CID, 57 | 67) if matches!(pid, 0x1065 | 0x10C7 | 0x1216) => {
            Some("vxe-r1-n")
        }
        (ATK_VID, VGN_F1_COMPX_CID, 36) => Some("atk-f1-pro"),
        (ATK_VID, VGN_F1_COMPX_CID, 37) => Some("atk-f1-pro-max"),
        (ATK_VID, VGN_F1_COMPX_CID, 38) => Some("atk-x1-pro"),
        (ATK_VID, VGN_F1_COMPX_CID, 39) => Some("atk-x1-pro-max"),
        (ATK_VID, VGN_F1_COMPX_CID, 40) => Some("atk-z1-pro"),
        (ATK_VID, VGN_F1_COMPX_CID, 41) => Some("atk-z1-pro-max"),
        (ATK_VID, VGN_F1_COMPX_CID, 42) => Some("atk-f1-ultimate"),
        (ATK_VID, VGN_F1_COMPX_CID, 43) => Some("atk-x1-ultra"),
        (ATK_VID, VGN_F1_COMPX_CID, 44) => Some("atk-fierce-x"),
        (ATK_VID, VGN_F1_COMPX_CID, 46) => Some("atk-x1-ultimate"),
        (ATK_VID, VGN_F1_COMPX_CID, 47) => Some("vxe-mad-r-major"),
        (ATK_VID, VGN_F1_COMPX_CID, 49) => Some("vxe-mad-r"),
        (ATK_VID, VGN_F1_COMPX_CID, 50) => Some("atk-f1-extreme"),
        (ATK_VID, VGN_F1_COMPX_CID, 53) => Some("atk-z1-ultra"),
        (ATK_VID, VGN_F1_COMPX_CID, 54 | 133) => Some("vxe-mad-r-plus"),
        (ATK_VID, VGN_F1_COMPX_CID, 55) => Some("vxe-mad-r-major-plus"),
        (ATK_VID, VGN_F1_COMPX_CID, 57 | 67 | 127) => Some("vxe-r1"),
        (ATK_VID, VGN_F1_COMPX_CID, 64) => Some("atk-u2-mini"),
        (ATK_VID, VGN_F1_COMPX_CID, 65) => Some("atk-u2-ultimate"),
        (ATK_VID, VGN_F1_COMPX_CID, 66) => Some("atk-u2-ultra"),
        (ATK_VID, VGN_F1_COMPX_CID, 72) => Some("vxe-v3"),
        (ATK_VID, VGN_F1_COMPX_CID, 73) => Some("vxe-v3-pro"),
        (ATK_VID, VGN_F1_COMPX_CID, 76 | 132) => Some("atk-x1-s"),
        (ATK_VID, VGN_F1_COMPX_CID, 77) => Some("atk-x1-se"),
        (ATK_VID, VGN_F1_COMPX_CID, 78 | 124) => Some("atk-u2-plus"),
        (ATK_VID, VGN_F1_COMPX_CID, 83) => Some("atk-a9-plus"),
        (ATK_VID, VGN_F1_COMPX_CID, 84 | 99) => Some("atk-a9"),
        (ATK_VID, VGN_F1_COMPX_CID, 85) => Some("atk-a9-pro-max"),
        (ATK_VID, VGN_F1_COMPX_CID, 87) => Some("atk-a9-ultra"),
        (ATK_VID, VGN_F1_COMPX_CID, 88) => Some("atk-a9-se"),
        (ATK_VID, VGN_F1_COMPX_CID, 100 | 128) => Some("atk-u2-pro-max"),
        (ATK_VID, VGN_F1_COMPX_CID, 108) => Some("atk-y9-pro-max"),
        (ATK_VID, VGN_F1_COMPX_CID, 115) => Some("atk-a9-nb-ultra"),
        (ATK_VID, VGN_F1_COMPX_CID, 117) => Some("vxe-r1-s"),
        (ATK_VID, VGN_F1_COMPX_CID, 121) => Some("vxe-x3"),
        (ATK_VID, VGN_F1_COMPX_CID, 122) => Some("vxe-x3-pro"),
        (ATK_VID, VGN_F1_COMPX_CID, 123) => Some("vxe-x3-turbo"),
        (ATK_VID, VGN_F1_COMPX_CID, 125) => Some("vxe-r1-pro"),
        (ATK_VID, VGN_F1_COMPX_CID, 126) => Some("vxe-r1-pro-max"),
        (ATK_VID, VGN_F1_COMPX_CID, 134) => Some("atk-a9-ultimate-plus-mag"),
        (ATK_VID, VGN_F1_COMPX_CID, 136) => Some("vxe-r1-se-plus"),
        _ => None,
    }
}

/// Maps Pwnage Ultra Custom Wireless PAW3370 CompX/BK (`cid == 7`, VID `0x25A7`) `mid` to exact `device_kind`.
pub fn pwnage_device_kind_from_mid(mid: u8) -> Option<&'static str> {
    match mid {
        1 => Some("pwnage-ultra-custom-wireless-symm-1-gen-2"),
        2 => Some("pwnage-ultra-custom-wireless-symm-2"),
        3 => Some("pwnage-ultra-custom-wireless-ergo-gen-2"),
        4 => Some("pwnage-ultra-custom-wireless-ambi"),
        _ => None,
    }
}

/// Maps Attack Shark ControlHub CompX (`cid == 124`) `mid` to `device_kind`.
pub fn attack_shark_device_kind_from_mid(mid: u8) -> Option<&'static str> {
    match mid {
        1 => Some("attack-shark-r2"),
        2 => Some("attack-shark-r3"),
        3 => Some("attack-shark-r5-ultra"),
        4 => Some("attack-shark-r6"),
        5 => Some("attack-shark-v8"),
        10 => Some("attack-shark-r11-ultra"),
        12 => Some("attack-shark-v5"),
        13 => Some("attack-shark-x11-ultra"),
        14 => Some("attack-shark-rs3-ultra"),
        15 => Some("attack-shark-x8-ultra"),
        16 | 17 => Some("attack-shark-rs6-ultra"),
        18 => Some("attack-shark-x8-ultimate"),
        19 => Some("attack-shark-v2-air"),
        20 => Some("attack-shark-f1-air"),
        23 => Some("attack-shark-mega-b2"),
        24 => Some("attack-shark-r5-turbo"),
        _ => None,
    }
}

/// Maps Scyrox Gen 1 S-Center CompX (`cid == 62`) `mid` to `device_kind`.
pub fn scyrox_device_kind_from_mid(mid: u8) -> Option<&'static str> {
    match mid {
        2 | 12 | 13 => Some("scyrox-v6"),
        1 | 10 | 11 => Some("scyrox-v8"),
        _ => None,
    }
}

/// Maps GravaStar Mercury CompX (`cid == 18`, VID `0x3554`) `mid` to exact `device_kind`.
pub fn gravastar_device_kind_from_mid(mid: u8) -> Option<&'static str> {
    match mid {
        1 => Some("gravastar-mercury-m2"),
        2 => Some("gravastar-mercury-m1-pro"),
        3 => Some("gravastar-mercury-x-pro"),
        4 => Some("gravastar-mercury-x"),
        5 => Some("gravastar-mercury-x-air"),
        _ => None,
    }
}

/// Maps VGN V-HUB CompX (`cid == 2` or `cid == 118`) `mid` to exact `device_kind`.
pub fn vgn_device_kind_from_cid_mid(cid: u8, mid: u8) -> Option<&'static str> {
    match (cid, mid) {
        // Dragonfly F1 Gen 1 (cid=2, VID 0x3554)
        (VGN_F1_COMPX_CID, 1 | 2 | 23 | 24) => Some("vgn-dragonfly-f1-pro"),
        (VGN_F1_COMPX_CID, 3 | 4 | 25 | 26 | 48 | 52) => Some("vgn-dragonfly-f1-pro-max"),
        (VGN_F1_COMPX_CID, 5 | 6 | 33) => Some("vgn-dragonfly-f1-moba"),
        // VGN Gen 2 / F1 SE / F2 / Y2 / Dragonfly 3 Master (cid=118, VID 0x3554 & 0x391D)
        (VGN_COMPX_CID, 1 | 6 | 7 | 8) => Some("vgn-dragonfly-f2-ultra-plus"),
        (VGN_COMPX_CID, 2) => Some("vgn-dragonfly-y2-ultra"),
        (VGN_COMPX_CID, 3) => Some("vgn-dragonfly-y2-ultra-plus"),
        (VGN_COMPX_CID, 4) => Some("vgn-dragonfly-y2-pro"),
        (VGN_COMPX_CID, 5) => Some("vgn-dragonfly-y2-pro-plus"),
        (VGN_COMPX_CID, 9 | 10 | 11 | 12) => Some("vgn-dragonfly-f2-pro-max"),
        (VGN_COMPX_CID, 13 | 14 | 15 | 16) => Some("vgn-dragonfly-f1-se"),
        (VGN_COMPX_CID, 17 | 18 | 19 | 20 | 55) => Some("vgn-dragonfly-y2-master"),
        (VGN_COMPX_CID, 21 | 22 | 23 | 24 | 56) => Some("vgn-dragonfly-y2-master-plus"),
        (VGN_COMPX_CID, 25 | 26 | 27) => Some("vgn-dragonfly-y2-pro-max"),
        (VGN_COMPX_CID, 28 | 29 | 30 | 31 | 37) => Some("vgn-dragonfly-f2-master"),
        (VGN_COMPX_CID, 32 | 33 | 34 | 35 | 36 | 38 | 39 | 46) => Some("vgn-dragonfly-f2-master-plus"),
        (VGN_COMPX_CID, 40 | 41 | 42 | 48) => Some("vgn-dragonfly-3-master-plus"),
        (VGN_COMPX_CID, 43 | 44 | 45 | 47) => Some("vgn-dragonfly-3-master"),
        (VGN_COMPX_CID, 57 | 58 | 59 | 60 | 61) => Some("vgn-dragonfly-3-master-gt"),
        (VGN_COMPX_CID, 62 | 63) => Some("vgn-dragonfly-y2-v2-master-gt"),
        (VGN_COMPX_CID, 64 | 65 | 66) => Some("vgn-dragonfly-f2-master-gt"),
        (VGN_COMPX_CID, 71 | 72 | 73 | 74) => Some("vgn-dragonfly-f2-turbo-plus"),
        (VGN_COMPX_CID, 75 | 76) => Some("vgn-dragonfly-f2-turbo"),
        (VGN_COMPX_CID, 77 | 78 | 79) => Some("vgn-dragonfly-f1-v2-se-plus"),
        _ => None,
    }
}

/// Maps official `Config.ini` / `Cfg.ini` Model ID (`MID`) to `device_kind`.
pub fn device_kind_from_mid(vid: u16, mid: u8) -> Option<&'static str> {
    if vid == BK_VID {
        return match mid {
            1 => Some("lamzu-atlantis-og-bk"),
            2 => Some("lamzu-atlantis-mini-bk"),
            _ => None,
        };
    }
    match mid {
        1 | 9 => Some("lamzu-atlantis-og-v2-pro"),
        2 => Some("lamzu-atlantis-mini-pro"),
        3 => Some("lamzu-thorn-4k"),
        4 => Some("lamzu-maya-4k"),
        5 => Some("lamzu-paro-crystal"),
        6 => Some("lamzu-atlantis-mini-champion"),
        7 => Some("lamzu-maya-crystal"),
        8 => Some("lamzu-maya-x"),
        _ => None,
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

/// CompX sleep timer EEPROM unit: 10 seconds per unit (0x00AD + mirror 0x00B7).
pub fn encode_compx_sleep_units(label: &str) -> u8 {
    let sec = sleep_label_to_sec(label);
    (sec / 10).clamp(1, 255) as u8
}

pub fn decode_compx_sleep_units(units: u8) -> String {
    let sec = (units.max(1) as u16).saturating_mul(10);
    sleep_sec_to_label(sec)
}

const COMPX_MAIN_BUTTONS: [(&str, u16, &str); 5] = [
    ("btnLeft", 0x0060, "LeftClick"),
    ("btnRight", 0x0064, "RightClick"),
    ("btnMiddle", 0x0068, "MiddleClick"),
    ("btnBack", 0x006C, "Back"),
    ("btnForward", 0x0070, "Forward"),
];

fn compx_key_name_to_hid_usage(name: &str) -> u8 {
    let up = name.trim().to_uppercase();
    if up.len() == 1 {
        let b = up.as_bytes()[0];
        if (b'A'..=b'Z').contains(&b) {
            return 0x04 + (b - b'A');
        }
        if (b'1'..=b'9').contains(&b) {
            return 0x1E + (b - b'1');
        }
        if b == b'0' {
            return 0x27;
        }
    }
    match up.as_str() {
        "ENTER" | "RETURN" => 0x28,
        "ESC" | "ESCAPE" => 0x29,
        "BACKSPACE" => 0x2A,
        "TAB" => 0x2B,
        "SPACE" => 0x2C,
        "F1" => 0x3A,
        "F2" => 0x3B,
        "F3" => 0x3C,
        "F4" => 0x3D,
        "F5" => 0x3E,
        "F6" => 0x3F,
        "F7" => 0x40,
        "F8" => 0x41,
        "F9" => 0x42,
        "F10" => 0x43,
        "F11" => 0x44,
        "F12" => 0x45,
        _ => 0x04,
    }
}

fn compx_hid_usage_to_key_name(usage: u8) -> String {
    match usage {
        0x04..=0x1D => ((b'A' + (usage - 0x04)) as char).to_string(),
        0x1E..=0x26 => ((b'1' + (usage - 0x1E)) as char).to_string(),
        0x27 => "0".to_string(),
        0x28 => "Enter".to_string(),
        0x29 => "Esc".to_string(),
        0x2A => "Backspace".to_string(),
        0x2B => "Tab".to_string(),
        0x2C => "Space".to_string(),
        0x3A..=0x45 => format!("F{}", usage - 0x3A + 1),
        _ => "A".to_string(),
    }
}

fn default_mouse_button(func: &str) -> ButtonAssignment {
    ButtonAssignment {
        category: "Mouse".to_string(),
        mouse_func: Some(func.to_string()),
        x_click_count: None,
        x_click_interval_ms: None,
        keyboard_modifiers: None,
        keyboard_key: None,
        media_func: None,
        short_cut_func: None,
        dpi_op: None,
        dpi_lock_value: None,
        macro_slot_id: None,
        macro_exec_mode: None,
        macro_repeat_count: None,
    }
}

/// Encode a `ButtonAssignment` into a 4-byte CompX EEPROM record `[type, code, mod, checksum]`.
/// Checksum satisfies `(type + code + mod + checksum) & 0xFF == 0x55`.
pub fn encode_compx_button(btn: &ButtonAssignment) -> [u8; 4] {
    let (ty, code, modifier) = match btn.category.as_str() {
        "Mouse" => {
            let c = match btn.mouse_func.as_deref() {
                Some("LeftClick") => 0x01,
                Some("RightClick") => 0x02,
                Some("MiddleClick") => 0x04,
                Some("Back") => 0x08,
                Some("Forward") => 0x10,
                _ => 0x01,
            };
            (0x01u8, c, 0x00u8)
        }
        "DPI" => {
            let c = match btn.dpi_op.as_deref() {
                Some("DPIUp") => 0x02,
                Some("DPIDown") => 0x03,
                _ => 0x01,
            };
            (0x02u8, c, 0x00u8)
        }
        "Keyboard" => {
            let mut mods = 0u8;
            if let Some(m) = &btn.keyboard_modifiers {
                if m.ctrl {
                    mods |= 0x01;
                }
                if m.shift {
                    mods |= 0x02;
                }
                if m.alt {
                    mods |= 0x04;
                }
                if m.win {
                    mods |= 0x08;
                }
            }
            let usage = compx_key_name_to_hid_usage(btn.keyboard_key.as_deref().unwrap_or("A"));
            (0x05u8, usage, mods)
        }
        "Disable" => (0x07u8, 0x00u8, 0x00u8),
        _ => (0x07u8, 0x00u8, 0x00u8),
    };
    let cksum = 0x55u8.wrapping_sub(ty.wrapping_add(code).wrapping_add(modifier));
    [ty, code, modifier, cksum]
}

/// Decode a 4-byte CompX EEPROM button record `[type, code, mod, checksum]`.
pub fn decode_compx_button(rec: &[u8]) -> Option<ButtonAssignment> {
    if rec.len() < 4 {
        return None;
    }
    let sum = rec[0]
        .wrapping_add(rec[1])
        .wrapping_add(rec[2])
        .wrapping_add(rec[3]);
    if sum != 0x55 {
        return None;
    }
    let mut base = ButtonAssignment {
        category: "Disable".to_string(),
        mouse_func: None,
        x_click_count: None,
        x_click_interval_ms: None,
        keyboard_modifiers: None,
        keyboard_key: None,
        media_func: None,
        short_cut_func: None,
        dpi_op: None,
        dpi_lock_value: None,
        macro_slot_id: None,
        macro_exec_mode: None,
        macro_repeat_count: None,
    };
    match rec[0] {
        0x01 => {
            let func = match rec[1] {
                0x01 => "LeftClick",
                0x02 => "RightClick",
                0x04 => "MiddleClick",
                0x08 => "Back",
                0x10 => "Forward",
                _ => return None,
            };
            base.category = "Mouse".to_string();
            base.mouse_func = Some(func.to_string());
            Some(base)
        }
        0x02 => {
            let op = match rec[1] {
                0x02 => "DPIUp",
                0x03 => "DPIDown",
                _ => "DPILoop",
            };
            base.category = "DPI".to_string();
            base.dpi_op = Some(op.to_string());
            Some(base)
        }
        0x05 => {
            base.category = "Keyboard".to_string();
            base.keyboard_key = Some(compx_hid_usage_to_key_name(rec[1]));
            base.keyboard_modifiers = Some(KeyModifiers {
                ctrl: (rec[2] & 0x01) != 0,
                shift: (rec[2] & 0x02) != 0,
                alt: (rec[2] & 0x04) != 0,
                win: (rec[2] & 0x08) != 0,
            });
            Some(base)
        }
        0x07 => {
            base.category = "Disable".to_string();
            Some(base)
        }
        _ => None,
    }
}

impl CompxHidClient {
    /// Enumerates ALL physically connected CompX (`0x3554` / `0x373B` / `0x391D` / `0x33E4`),
    /// ATK BITMOUSE (`0xFF05`), and BK (`0x25A7`) devices.
    /// Probes EVERY candidate control interface until a valid `(CID, MID)` reply is received
    /// (never caches a negative `None` from the first non-responding collection).
    pub fn enumerate_connected_compx_devices() -> Vec<crate::hid_protocol::ConnectedDevicePresence> {
        let Ok(api) = HidApi::new() else {
            return Vec::new();
        };
        let candidates = collect_compx_candidates(None);
        let mut by_kind: HashMap<&'static str, crate::hid_protocol::ConnectedDevicePresence> =
            HashMap::new();
        let cached = last_compx_kind_lock().lock().ok().and_then(|g| *g);

        // Group HID collections by (vid, pid) so we can try control interfaces in priority order.
        let mut grouped: HashMap<(u16, u16), Vec<&hidapi::DeviceInfo>> = HashMap::new();
        for d in api.device_list() {
            let vid = d.vendor_id();
            let pid = d.product_id();
            if vid == 0 || pid == 0 {
                continue;
            }
            let pname = d.product_string();
            let is_cand = candidates.iter().any(|&(cv, cp, _)| cv == vid && cp == pid);
            let is_spec_compx = crate::mouse_specs::find_spec_for_usb_device(vid, pid, pname)
                .is_some_and(|(k, _)| is_compx_or_bk_device_kind(k));
            let is_known_vid = is_compx_managed_usb_device(vid, pid);
            if !is_cand && !is_spec_compx && !is_known_vid {
                continue;
            }
            grouped.entry((vid, pid)).or_default().push(d);
        }

        for ((vid, pid), mut devs) in grouped {
            // Prioritize vendor control collections:
            //   0: 0xFF02:0x0002 (CompX Report-8 standard)
            //   1: 0xFF05:0x0001 (ATK BITMOUSE 64-byte 0x4A)
            //   2: other vendor usage pages >= 0xFF00
            //   3: interface 1 / 2
            devs.sort_by_key(|d| {
                let rank = if d.usage_page() == 0xFF02 && d.usage() == 0x0002 {
                    0
                } else if vid == ATK_VID && d.usage_page() == 0xFF05 && d.usage() == 0x0001 {
                    1
                } else if d.usage_page() >= 0xFF00 {
                    2
                } else if d.interface_number() == 1 || d.interface_number() == 2 {
                    3
                } else {
                    4
                };
                (rank, d.interface_number(), d.usage_page(), d.usage())
            });

            let pname = devs.iter().find_map(|d| d.product_string());
            let candidate_wired = candidates
                .iter()
                .find(|&&(cv, cp, _)| cv == vid && cp == pid)
                .map(|&(_, _, w)| w);
            let spec_wired = crate::mouse_specs::find_spec_for_usb_device(vid, pid, pname)
                .filter(|(k, _)| is_compx_or_bk_device_kind(k))
                .map(|(_, w)| w);
            let is_wired = spec_wired.or(candidate_wired).unwrap_or(false);

            let mut cid_mid: Option<(u8, u8)> = None;
            for d in &devs {
                if d.usage_page() < 0xFF00
                    && d.interface_number() != 1
                    && d.interface_number() != 2
                {
                    continue;
                }
                let Ok(device) = d.open_device(&api) else {
                    continue;
                };
                if vid == ATK_VID && d.usage_page() == 0xFF05 && d.usage() == 0x0001 {
                    if let Some(pair) = probe_bitmouse_cid_mid(&device, is_wired) {
                        cid_mid = Some(pair);
                        break;
                    }
                    continue;
                }
                let client = Self {
                    device,
                    info: CompxDeviceInfo {
                        vid,
                        pid,
                        connection_mode: if is_wired {
                            ConnectionMode::Wired
                        } else {
                            ConnectionMode::Wireless24G
                        },
                        device_kind: String::new(),
                        product_name: pname.unwrap_or("").to_string(),
                    },
                };
                if let Some(pair) = client.query_cid_and_mid() {
                    cid_mid = Some(pair);
                    break;
                }
            }

            let resolved_kind = try_resolve_compx_device_kind(vid, pid, cid_mid, pname)
                .or_else(|| crate::collection::get_dongle_override(vid, pid))
                .or_else(|| {
                    if is_cid_mid_required_wireless_receiver(vid, pid) {
                        None
                    } else {
                        cached.and_then(|(cv, cp, k)| if cv == vid && cp == pid { Some(k) } else { None })
                    }
                });
            let Some(resolved_kind) = resolved_kind else {
                continue;
            };
            if cid_mid.is_some() {
                if let Ok(mut g) = last_compx_kind_lock().lock() {
                    *g = Some((vid, pid, resolved_kind));
                }
            }
            let entry = by_kind.entry(resolved_kind).or_insert(
                crate::hid_protocol::ConnectedDevicePresence {
                    device_kind: resolved_kind,
                    dongle_connected: false,
                    wired_connected: false,
                    bluetooth_connected: false,
                    vid,
                    pid,
                },
            );
            if is_wired {
                entry.wired_connected = true;
                entry.vid = vid;
                entry.pid = pid;
            } else {
                entry.dongle_connected = true;
            }
        }
        let mut list: Vec<_> = by_kind.into_values().collect();
        list.sort_by_key(|p| p.device_kind);
        list
    }

    /// Detects any connected CompX (`0x3554` / `0x373B`) or BK (`0x25A7`) mouse/receiver.
    pub fn detect_connected_compx_device() -> (Option<&'static str>, bool, bool) {
        let list = Self::enumerate_connected_compx_devices();
        if let Some(first) = list.first() {
            return (
                Some(first.device_kind),
                first.dongle_connected,
                first.wired_connected,
            );
        }
        if let Ok(mut g) = last_compx_kind_lock().lock() {
            *g = None;
        }
        (None, false, false)
    }

    pub fn connect_with_mode(preferred: Option<ConnectionMode>) -> Result<Self, String> {
        if preferred == Some(ConnectionMode::Bluetooth) {
            return Err("Bluetooth mode does not use CompX USB HID".to_string());
        }
        let api = HidApi::new().map_err(|e| format!("HidApi init failed: {e}"))?;
        let candidates_list = collect_compx_candidates(preferred);

        for (vid, pid, is_wired) in candidates_list {
            let mut devs: Vec<_> = api
                .device_list()
                .filter(|d| d.vendor_id() == vid && d.product_id() == pid)
                .collect();
            if devs.is_empty() {
                continue;
            }
            // Prefer 0xFF02:0x0002 -> vendor usage page >= 0xFF00 -> Interface 1
            devs.sort_by_key(|d| {
                (
                    if d.usage_page() == 0xFF02 && d.usage() == 0x0002 {
                        0
                    } else if d.usage_page() >= 0xFF00 {
                        1
                    } else {
                        2
                    },
                    if d.interface_number() == 1 { 0 } else { 1 },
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
                        .unwrap_or("COMPX MOUSE")
                        .to_string();
                    let mut client = Self {
                        device: dev,
                        info: CompxDeviceInfo {
                            vid,
                            pid,
                            connection_mode: mode,
                            device_kind: String::new(),
                            product_name: product_name.clone(),
                        },
                    };
                    // Probe CID/MID, battery, or firmware to confirm control interface
                    let cid_mid = client.query_cid_and_mid();
                    let probe_ok = cid_mid.is_some()
                        || client.get_battery().is_some()
                        || client.get_firmware_version().is_ok();
                    if probe_ok {
                        let resolved = try_resolve_compx_device_kind(
                            vid,
                            pid,
                            cid_mid,
                            Some(&product_name),
                        )
                        .or_else(|| crate::collection::get_dongle_override(vid, pid));
                        let Some(resolved) = resolved else {
                            return Err("Shared CompX receiver requires mouse wake or model selection".to_string());
                        };
                        client.info.device_kind = resolved.to_string();
                        if let Ok(mut g) = last_compx_kind_lock().lock() {
                            *g = Some((vid, pid, resolved));
                        }
                        return Ok(client);
                    }
                }
            }
        }

        Err("No CompX/BK device (VID 0x3554 / 0x373B / 0x25A7) found.".to_string())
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

    /// Queries `(CID, MID)` via:
    /// 1. CompX standard `GetMouseCIDMID` (`0x10`) — retried twice for sleeping wireless mice
    /// 2. CompX `EncryptionData` (`0x01`) — accepts only verified `(cid, mid)` pairs
    /// 3. LAMZU legacy payload (`0x01` / `0x03`, bytes `6..10` in `1..=9`) — strictly scoped to LAMZU PIDs
    pub fn query_cid_and_mid(&self) -> Option<(u8, u8)> {
        // 1. Standard GetMouseCIDMID (0x10) used by ATK / VXE / VGN / GravaStar / Scyrox / Pwnage
        let pkt10 = build_cmd_frame(0x10);
        for _ in 0..2 {
            if let Some(resp) = self.send_and_query(&pkt10, 0x10, 150) {
                if let Some(pair) = parse_compx_cid_mid_0x10_reply(&resp) {
                    return Some(pair);
                }
            }
        }
        // 2. EncryptionData (0x01) / status (0x03) fallback
        for cmd in [0x01u8, 0x03u8] {
            let pkt = build_cmd_frame(cmd);
            if let Some(resp) = self.send_and_query(&pkt, cmd, 120) {
                if resp[2] == 0x00 && (resp[10] != 0 || resp[11] != 0) {
                    if resolve_compx_by_cid_mid_only(
                        self.info.vid,
                        self.info.pid,
                        resp[10],
                        resp[11],
                    )
                    .is_some()
                    {
                        return Some((resp[10], resp[11]));
                    }
                }
                if is_lamzu_legacy_compx_pid(self.info.vid, self.info.pid) {
                    for &b in &resp[6..10] {
                        if (1..=9).contains(&b) {
                            return Some((0, b));
                        }
                    }
                }
            }
        }
        None
    }

    /// Queries the device's `MID` (Model ID) via CompX command `0x03` (online/model status) or `0x01`.
    pub fn query_model_id(&self) -> Option<u8> {
        self.query_cid_and_mid().map(|(_, mid)| mid)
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

    pub fn set_lod(&self, lod: &str) -> Result<(), String> {
        let lod_code = match lod {
            "0.7mm" => 3,
            "2mm" => 2,
            _ => 1,
        };
        self.write_eeprom_pair(0x0A, lod_code)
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
        let sleep_time = self
            .read_eeprom_byte(0xAD)
            .map(decode_compx_sleep_units)
            .unwrap_or_else(|| "1min".to_string());
        let angle_snap = self.read_eeprom_byte(0xAF).unwrap_or(0) != 0;
        let ripple_control = self.read_eeprom_byte(0xB1).unwrap_or(0) != 0;

        let mut main_buttons = HashMap::with_capacity(COMPX_MAIN_BUTTONS.len());
        for &(btn_id, addr, default_func) in &COMPX_MAIN_BUTTONS {
            let pkt = build_read_frame(addr, 4);
            let assigned = self
                .send_and_query(&pkt, 0x08, 120)
                .and_then(|r| decode_compx_button(&r[6..10]))
                .unwrap_or_else(|| default_mouse_button(default_func));
            main_buttons.insert(btn_id.to_string(), assigned);
        }

        let (wireless_hz, wired_hz) = match self.info.connection_mode {
            ConnectionMode::Wired => (1000, rate_hz.min(1000)),
            ConnectionMode::Wireless24G | ConnectionMode::Bluetooth => (rate_hz, 1000),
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
                precise_lod_mode: None,
                button_combinations: None,
                hyper_mode: false,
                fps20k: false,
                debounce_ms,
                sleep_time,
                angle_tune_deg: 0,
                motion_sync,
                angle_snap,
                ripple_control,
            },
            buttons: ButtonsConfig {
                main: main_buttons,
                btn_dpi: "DPILoop".to_string(),
            },
        }
    }

    pub fn sync_profile_config(&self, profile: &ProfileConfig) -> Result<(), String> {
        let target_hz = match self.info.connection_mode {
            ConnectionMode::Wired => profile.performance.polling_rate_wired.min(1000),
            ConnectionMode::Wireless24G | ConnectionMode::Bluetooth => profile.performance.polling_rate_wireless,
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
        let sleep_units = encode_compx_sleep_units(&profile.performance.sleep_time);
        self.write_eeprom_pair(0xAD, sleep_units)?;
        self.write_eeprom_pair(0xB7, sleep_units)?;
        self.write_eeprom_pair(0xAF, u8::from(profile.performance.angle_snap))?;
        self.write_eeprom_pair(0xB1, u8::from(profile.performance.ripple_control))?;

        for &(btn_id, addr, _) in &COMPX_MAIN_BUTTONS {
            if let Some(btn) = profile.buttons.main.get(btn_id) {
                let rec = encode_compx_button(btn);
                let pkt = build_write_bytes_frame(addr, &rec);
                let _ = self.send_and_query(&pkt, 0x07, 150);
                thread::sleep(Duration::from_millis(12));
            }
        }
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
        assert_eq!(device_kind_from_mid(COMPX_VID, 1), Some("lamzu-atlantis-og-v2-pro"));
        assert_eq!(device_kind_from_mid(COMPX_VID, 2), Some("lamzu-atlantis-mini-pro"));
        assert_eq!(device_kind_from_mid(COMPX_VID, 3), Some("lamzu-thorn-4k"));
        assert_eq!(device_kind_from_mid(COMPX_VID, 4), Some("lamzu-maya-4k"));
        assert_eq!(device_kind_from_mid(COMPX_VID, 5), Some("lamzu-paro-crystal"));
        assert_eq!(device_kind_from_mid(COMPX_VID, 6), Some("lamzu-atlantis-mini-champion"));
        assert_eq!(device_kind_from_mid(COMPX_VID, 7), Some("lamzu-maya-crystal"));
        assert_eq!(device_kind_from_mid(COMPX_VID, 99), None);
        assert_eq!(device_kind_from_mid(BK_VID, 1), Some("lamzu-atlantis-og-bk"));
        assert_eq!(device_kind_from_mid(BK_VID, 2), Some("lamzu-atlantis-mini-bk"));
        assert_eq!(device_kind_from_mid(BK_VID, 99), None);
        assert_eq!(attack_shark_device_kind_from_mid(255), None);
        assert_eq!(scyrox_device_kind_from_mid(255), None);
    }

    #[test]
    fn compx_sleep_units_roundtrip_all_options() {
        for &(label, expected_units) in &[
            ("10s", 1u8),
            ("30s", 3u8),
            ("1min", 6u8),
            ("5min", 30u8),
            ("10min", 60u8),
            ("30min", 180u8),
        ] {
            let u = encode_compx_sleep_units(label);
            assert_eq!(u, expected_units, "label={label}");
            assert_eq!(decode_compx_sleep_units(u), label);
        }
    }

    #[test]
    fn compx_button_codec_roundtrips_mouse_dpi_keyboard_and_disable() {
        let left = default_mouse_button("LeftClick");
        assert_eq!(encode_compx_button(&left), [0x01, 0x01, 0x00, 0x53]);
        assert_eq!(
            decode_compx_button(&[0x01, 0x01, 0x00, 0x53])
                .unwrap()
                .mouse_func
                .as_deref(),
            Some("LeftClick")
        );

        let fwd = default_mouse_button("Forward");
        assert_eq!(encode_compx_button(&fwd), [0x01, 0x10, 0x00, 0x44]);
        assert_eq!(
            decode_compx_button(&[0x01, 0x10, 0x00, 0x44])
                .unwrap()
                .mouse_func
                .as_deref(),
            Some("Forward")
        );

        let dpi_up = ButtonAssignment {
            category: "DPI".to_string(),
            dpi_op: Some("DPIUp".to_string()),
            ..default_mouse_button("LeftClick")
        };
        let dpi_rec = encode_compx_button(&dpi_up);
        assert_eq!(dpi_rec, [0x02, 0x02, 0x00, 0x51]);
        let dec_dpi = decode_compx_button(&dpi_rec).unwrap();
        assert_eq!(dec_dpi.category, "DPI");
        assert_eq!(dec_dpi.dpi_op.as_deref(), Some("DPIUp"));

        let kb = ButtonAssignment {
            category: "Keyboard".to_string(),
            mouse_func: None,
            keyboard_key: Some("C".to_string()),
            keyboard_modifiers: Some(KeyModifiers {
                ctrl: true,
                shift: true,
                alt: false,
                win: false,
            }),
            ..default_mouse_button("LeftClick")
        };
        let kb_rec = encode_compx_button(&kb);
        assert_eq!(kb_rec[0], 0x05);
        assert_eq!(kb_rec[1], 0x06);
        assert_eq!(kb_rec[2], 0x03);
        assert_eq!(kb_rec.iter().fold(0u8, |a, &b| a.wrapping_add(b)), 0x55);
        let dec_kb = decode_compx_button(&kb_rec).unwrap();
        assert_eq!(dec_kb.category, "Keyboard");
        assert_eq!(dec_kb.keyboard_key.as_deref(), Some("C"));
        assert!(dec_kb.keyboard_modifiers.as_ref().unwrap().ctrl);
        assert!(dec_kb.keyboard_modifiers.as_ref().unwrap().shift);

        let dis = ButtonAssignment {
            category: "Disable".to_string(),
            mouse_func: None,
            ..default_mouse_button("LeftClick")
        };
        assert_eq!(encode_compx_button(&dis), [0x07, 0x00, 0x00, 0x4E]);
        assert_eq!(
            decode_compx_button(&[0x07, 0x00, 0x00, 0x4E])
                .unwrap()
                .category,
            "Disable"
        );
        assert!(decode_compx_button(&[0x07, 0x00, 0x00, 0x00]).is_none());
    }

    #[test]
    fn scyrox_compx_cid62_disambiguates_from_attack_shark_shared_f5f6() {
        // Shared wired PID 0xF5F6 must resolve to Scyrox when CID=62 and Attack Shark when CID=124
        assert_eq!(
            try_resolve_compx_device_kind(COMPX_VID, 0xF5F6, Some((SCYROX_COMPX_CID, 1)), None),
            Some("scyrox-v8")
        );
        assert_eq!(
            try_resolve_compx_device_kind(COMPX_VID, 0xF5F6, Some((SCYROX_COMPX_CID, 10)), None),
            Some("scyrox-v8")
        );
        assert_eq!(
            try_resolve_compx_device_kind(COMPX_VID, 0xF5F7, Some((SCYROX_COMPX_CID, 2)), None),
            Some("scyrox-v6")
        );
        assert_eq!(
            try_resolve_compx_device_kind(COMPX_VID, 0xF5F7, Some((SCYROX_COMPX_CID, 12)), None),
            Some("scyrox-v6")
        );
        assert_eq!(
            try_resolve_compx_device_kind(COMPX_VID, 0xF5F6, Some((ATTACK_SHARK_COMPX_CID, 3)), None),
            Some("attack-shark-r5-ultra")
        );
        // GravaStar Mercury CID=18 MID=1..5 (verified from official GravaStar_v1.2.1.0_2025.12.09_setup.exe)
        assert_eq!(
            try_resolve_compx_device_kind(COMPX_VID, 0xF576, Some((GRAVASTAR_COMPX_CID, 1)), None),
            Some("gravastar-mercury-m2")
        );
        assert_eq!(
            try_resolve_compx_device_kind(COMPX_VID, 0xF54B, Some((GRAVASTAR_COMPX_CID, 2)), None),
            Some("gravastar-mercury-m1-pro")
        );
        assert_eq!(
            try_resolve_compx_device_kind(COMPX_VID, 0xF54B, Some((GRAVASTAR_COMPX_CID, 3)), None),
            Some("gravastar-mercury-x-pro")
        );
        assert_eq!(
            try_resolve_compx_device_kind(COMPX_VID, 0xF576, Some((GRAVASTAR_COMPX_CID, 4)), None),
            Some("gravastar-mercury-x")
        );
        assert_eq!(
            try_resolve_compx_device_kind(COMPX_VID, 0xF54B, Some((GRAVASTAR_COMPX_CID, 5)), None),
            Some("gravastar-mercury-x-air")
        );
        assert_eq!(
            try_resolve_compx_device_kind(COMPX_VID, 0xF54B, Some((GRAVASTAR_COMPX_CID, 99)), None),
            None
        );
    }

    #[test]
    fn pwnage_compx_symm3_and_bk_cid7_disambiguate_with_zero_collision() {
        // Pwnage Ultra Custom Pro Symm 3 on VID 0x3662 PID 0x2011/0x2012
        assert_eq!(
            try_resolve_compx_device_kind(PWNAGE_VID, PWNAGE_SYMM3_WIRED_PID, None, None),
            Some("pwnage-ultra-custom-pro-symm-3")
        );
        assert_eq!(
            try_resolve_compx_device_kind(PWNAGE_VID, PWNAGE_SYMM3_WIRELESS_PID, None, None),
            Some("pwnage-ultra-custom-pro-symm-3")
        );

        // Shared BK 0x25A7:0xFA7B/0xFA7C: Pwnage CID=7 MID 1..4
        assert_eq!(
            try_resolve_compx_device_kind(BK_VID, BK_WIRED_PID, Some((PWNAGE_COMPX_CID, 1)), None),
            Some("pwnage-ultra-custom-wireless-symm-1-gen-2")
        );
        assert_eq!(
            try_resolve_compx_device_kind(BK_VID, BK_DONGLE_PID, Some((PWNAGE_COMPX_CID, 2)), None),
            Some("pwnage-ultra-custom-wireless-symm-2")
        );
        assert_eq!(
            try_resolve_compx_device_kind(BK_VID, BK_WIRED_PID, Some((PWNAGE_COMPX_CID, 3)), None),
            Some("pwnage-ultra-custom-wireless-ergo-gen-2")
        );
        assert_eq!(
            try_resolve_compx_device_kind(BK_VID, BK_DONGLE_PID, Some((PWNAGE_COMPX_CID, 4)), None),
            Some("pwnage-ultra-custom-wireless-ambi")
        );

        // Zero regression: LAMZU BK CID=0x27 MID 1..2 on same 0x25A7:0xFA7B/0xFA7C
        assert_eq!(
            try_resolve_compx_device_kind(BK_VID, BK_WIRED_PID, Some((LAMZU_BK_COMPX_CID, 1)), None),
            Some("lamzu-atlantis-og-bk")
        );
        assert_eq!(
            try_resolve_compx_device_kind(BK_VID, BK_DONGLE_PID, Some((LAMZU_BK_COMPX_CID, 2)), None),
            Some("lamzu-atlantis-mini-bk")
        );

        // Zero regression: Pulsar Areson P1 CID=0x06 on same 0x25A7:0xFA7C resolves via explicit product name,
        // and returns None when product name is absent.
        assert_eq!(
            try_resolve_compx_device_kind(
                BK_VID,
                BK_DONGLE_PID,
                Some((PULSAR_COMPX_CID, 1)),
                Some("Pulsar X2")
            ),
            Some("pulsar-x2")
        );
        assert_eq!(
            try_resolve_compx_device_kind(
                BK_VID,
                BK_DONGLE_PID,
                Some((PULSAR_COMPX_CID, 1)),
                None
            ),
            None
        );

        // G-Wolves 0x25A7:0xFA0B/0xFA0C and 0xFA77/0xFA78 must never be hijacked to LAMZU BK
        for gwolves_pid in [0xFA0Bu16, 0xFA0C, 0xFA77, 0xFA78] {
            let resolved = try_resolve_compx_device_kind(BK_VID, gwolves_pid, Some((0x00, 1)), None);
            assert_ne!(
                resolved, Some("lamzu-atlantis-og-bk"),
                "0x25A7:0x{gwolves_pid:04X} must not hijack to lamzu-atlantis-og-bk"
            );
            assert_ne!(
                resolved, Some("lamzu-atlantis-mini-bk"),
                "0x25A7:0x{gwolves_pid:04X} must not hijack to lamzu-atlantis-mini-bk"
            );
        }
    }

    #[test]
    fn atk_vxe_aim1_and_unknown_cid_mid_resolve_cleanly() {
        assert_eq!(
            vxe_atk_device_kind_from_cid_mid(ATK_VID, 0x1116, 2, 84),
            Some("atk-a9")
        );
        assert_eq!(
            vxe_atk_device_kind_from_cid_mid(ATK_VID, 0x11B6, 1, 3),
            Some("atk-a9-ultimate")
        );
        assert_eq!(
            vxe_atk_device_kind_from_cid_mid(COMPX_VID, 0xF58F, 2, 11),
            Some("vxe-r1")
        );
        assert_eq!(
            vxe_atk_device_kind_from_cid_mid(ATK_VID, 0x103F, 2, 49),
            Some("vxe-mad-r")
        );
        // Newly wired ATK HUB v3.2.38 models
        assert_eq!(
            vxe_atk_device_kind_from_cid_mid(ATK_VID, 0x129E, 1, 8),
            Some("atk-zero-plus")
        );
        assert_eq!(
            vxe_atk_device_kind_from_cid_mid(ATK_VID, 0x129E, 8, 1),
            Some("atk-zero-plus")
        );
        assert_eq!(
            vxe_atk_device_kind_from_cid_mid(ATK_VID, 0x1331, 1, 24),
            Some("atk-zero-plus")
        );
        assert_eq!(
            vxe_atk_device_kind_from_cid_mid(ATK_VID, 0x1340, 2, 134),
            Some("atk-a9-ultimate-plus-mag")
        );
        assert_eq!(
            vxe_atk_device_kind_from_cid_mid(ATK_VID, 0x1304, 1, 17),
            Some("atk-f1-v3-ultimate-plus-frosted")
        );
        assert_eq!(
            vxe_atk_device_kind_from_cid_mid(ATK_VID, 0x12A8, 1, 63),
            Some("atk-f1-v3-ultimate-plus-frosted")
        );
        assert_eq!(
            vxe_atk_device_kind_from_cid_mid(ATK_VID, 0x124C, 2, 8),
            Some("vxe-r1-n")
        );
        assert_eq!(
            vxe_atk_device_kind_from_cid_mid(ATK_VID, 0x1216, 2, 57),
            Some("vxe-r1-n")
        );
        assert_eq!(
            vxe_atk_device_kind_from_cid_mid(ATK_VID, 0x9999, 99, 255),
            None
        );

        // AIM1 VELA (cid=100, mid=3|4)
        assert_eq!(
            try_resolve_compx_device_kind(COMPX_VID, 0xF517, Some((100, 3)), None),
            Some("aim1-vela")
        );
        assert_eq!(
            try_resolve_compx_device_kind(COMPX_VID, 0xF517, Some((100, 4)), None),
            Some("aim1-vela")
        );
        // Unknown G-Wolves MID must return None (never guess)
        assert_eq!(
            try_resolve_compx_device_kind(0x33E4, 0x3854, Some((0, 255)), None),
            None
        );
        // Unknown ATK VID/PID without product_name must return None
        assert_eq!(
            try_resolve_compx_device_kind(ATK_VID, 0x9999, None, None),
            None
        );
    }

    #[test]
    fn real_hardware_cid_mid_0x10_and_bitmouse_0x4a_and_no_guessing() {
        // Real capture: ATK A9 Plus NK (0x373B:0x10C9) -> CID=2, MID=83 (0x53)
        let a9_reply: [u8; FRAME_LEN] = [
            0x08, 0x10, 0x00, 0x00, 0x00, 0x02, 0x02, 0x53,
            0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xE6,
        ];
        assert_eq!(parse_compx_cid_mid_0x10_reply(&a9_reply), Some((2, 83)));
        assert_eq!(
            try_resolve_compx_device_kind(ATK_VID, 0x10C9, parse_compx_cid_mid_0x10_reply(&a9_reply), None),
            Some("atk-a9-plus")
        );

        // VXE R1 NK-lot on same 0x373B:0x10C9 -> CID=2, MID=57 (0x39)
        let mut r1_reply: [u8; FRAME_LEN] = [0; FRAME_LEN];
        r1_reply[0] = 0x08;
        r1_reply[1] = 0x10;
        r1_reply[2] = 0x00;
        r1_reply[5] = 0x02;
        r1_reply[6] = 0x02;
        r1_reply[7] = 0x39;
        assert_eq!(parse_compx_cid_mid_0x10_reply(&r1_reply), Some((2, 57)));
        assert_eq!(
            try_resolve_compx_device_kind(ATK_VID, 0x10C9, parse_compx_cid_mid_0x10_reply(&r1_reply), None),
            Some("vxe-r1")
        );

        // Non-zero status (sleeping/error) must return None
        let mut sleep_reply = a9_reply;
        sleep_reply[2] = 0x01;
        assert_eq!(parse_compx_cid_mid_0x10_reply(&sleep_reply), None);

        // Real capture: VXE R1 NK Bitmouse 0x4A on 0x373B:0x1216 -> CID=2, MID=8
        let bm_req = build_bitmouse_cid_mid_request(1);
        assert_eq!(bm_req[0], 0x08);
        assert_eq!(bm_req[1], 0xCB);
        assert_eq!(bm_req[2], 0x72);
        assert_eq!(bm_req[5], 0x01);
        assert_eq!(bm_req[6], 0x4A);
        let mut bm_reply = [0u8; 64];
        bm_reply[..10].copy_from_slice(&[0x08, 0x72, 0x00, 0x0A, 0x00, 0x4A, 0x06, 0x00, 0x02, 0x08]);
        assert_eq!(parse_bitmouse_cid_mid_reply(&bm_reply), Some((2, 8)));
        assert_eq!(
            try_resolve_compx_device_kind(ATK_VID, 0x1216, parse_bitmouse_cid_mid_reply(&bm_reply), None),
            Some("vxe-r1-n")
        );

        // NEVER guess any shared CompX/ATK/VGN/BK wireless receiver when CID/MID is None
        for &(vid, pid, pname) in &[
            (ATK_VID, 0x10C9, None),
            (ATK_VID, 0x10C9, Some("Nearlink Mouse Dongle")),
            (ATK_VID, 0x10C9, Some("NK mouse NANO dongle")),
            (ATK_VID, 0x1216, Some("NK mouse NANO dongle")),
            (ATK_VID, 0x1085, Some("Wireless mouse -1k dongle")),
            (ATK_VID, 0x101A, Some("ATK Mouse 1K Dongle")),
            (ATK_VID, 0x101B, Some("ATK Mouse 8K Dongle")),
            (COMPX_VID, 0xF58E, None),
            (COMPX_VID, 0xF510, None),
            (BK_VID, BK_DONGLE_PID, None),
        ] {
            assert_eq!(
                try_resolve_compx_device_kind(vid, pid, None, pname),
                None,
                "0x{vid:04X}:0x{pid:04X} ({pname:?}) must NEVER guess when CID/MID is None"
            );
        }
    }
}
