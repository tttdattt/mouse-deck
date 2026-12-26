//! Keychron & Lemokey Mouse HID Protocol Driver
//!
//! Supports all 27 commercially released Keychron (`VID 0x3434`) and Lemokey (`VID 0x362D`)
//! mice across Keychron's native WebHID / ZGM / ZMK / Sonix protocol families:
//! - `0xFFC1` (`keychron_8k`): 63-byte 0xB3/0xB4 & 20-byte 0xB5/0xB6 reports
//! - `0x008C` (`keychron_1k`): 20-byte Feature Report 0x51 & 64-byte 0x52
//! - `0xFF0A` (`keychron_4k`): 64-byte DMS v1 framing (0xA1 checksum, 0x40 routed)
//! - `0xFF0A` (`keychron_8k_nordic`): 64-byte DMS v2 framing (nRF54L / Ultra-Link)
//! - `0xFF60` (`keychron_nape_via`): 32-byte VIA raw HID + 0xA7 misc (Nape Pro 0x0440)
//! - `0x3434:0x0500` (`keychron_m1_wired_sonix`): Sonix SN32F26x wired M1

use hidapi::{HidApi, HidDevice};

pub const KEYCHRON_VID: u16 = 0x3434;
pub const LEMOKEY_VID: u16 = 0x362D;
pub const BOOTLOADER_STM32_VID: u16 = 0x0483;
pub const BOOTLOADER_STM32_PID: u16 = 0xDF11;

pub const USAGE_PAGE_8K: u16 = 0xFFC1;
pub const USAGE_PAGE_1K: u16 = 0x008C;
pub const USAGE_PAGE_4K_NORDIC: u16 = 0xFF0A;
pub const USAGE_PAGE_NAPE_VIA: u16 = 0xFF60;

pub const KEYCHRON_M1_WIRED_PID: u16 = 0x0500;
pub const KEYCHRON_NAPE_PRO_PID: u16 = 0x0440;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum KeychronSubProtocol {
    Protocol8k0xFFC1,
    Protocol1k0x008C,
    Protocol4k0xFF0A,
    Protocol8kNordic0xFF0A,
    ProtocolNapeVia0xFF60,
    ProtocolM1WiredSonix,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KeychronStatus {
    pub profile: u8,
    pub battery_percent: u8,
    pub charging: bool,
    pub active_dpi_stage: u8,
    pub dpi_stages: [u16; 5],
    pub dpi_stage_count: u8,
    pub polling_hz: u16,
    pub lod_code: u8,
    pub ripple_control: bool,
    pub angle_snapping: bool,
    pub motion_sync: bool,
    pub debounce_ms: u8,
    pub sleep_minutes: u8,
}

/// Returns true if `(vid, pid)` belongs to Keychron (`0x3434`) or Lemokey (`0x362D`).
pub fn is_keychron_or_lemokey_vid(vid: u16) -> bool {
    vid == KEYCHRON_VID || vid == LEMOKEY_VID
}

/// Strict keyboard PID range exclusion (`0x0100..=0x12FF` and `0xFE00..=0xFEFF`),
/// explicitly exempting `0x3434:0x0500` (M1 Wired) and `0x3434:0x0440` (Nape Pro).
/// Also excludes STM32 DFU bootloaders (`0x0483:0xDF11`).
pub fn is_excluded_keyboard_or_bootloader(vid: u16, pid: u16) -> bool {
    if vid == BOOTLOADER_STM32_VID && pid == BOOTLOADER_STM32_PID {
        return true;
    }
    if vid == KEYCHRON_VID && (pid == KEYCHRON_M1_WIRED_PID || pid == KEYCHRON_NAPE_PRO_PID) {
        return false;
    }
    if is_keychron_or_lemokey_vid(vid) {
        return (0x0100..=0x12FF).contains(&pid) || (0xFE00..=0xFEFF).contains(&pid);
    }
    false
}

/// Returns true if `(vid, pid)` is a shared 2.4GHz wireless receiver (Keychron Link / Ultra-Link / TurboLink).
pub fn is_keychron_shared_receiver(vid: u16, pid: u16) -> bool {
    match vid {
        KEYCHRON_VID => matches!(
            pid,
            0xD024
                | 0xD026
                | 0xD027
                | 0xD028
                | 0xD029
                | 0xD030
                | 0xD031
                | 0xD038
                | 0xD05A
                | 0xD05B
                | 0xD05C
                | 0xD078
        ),
        LEMOKEY_VID => matches!(pid, 0xD021 | 0xD023 | 0xD025 | 0xD028 | 0xD030 | 0xD042),
        _ => false,
    }
}

/// Resolves a direct wired mouse `(vid, pid)` to its `deviceKind`.
/// Returns `None` for shared receivers (which must be probed via child device query)
/// and for excluded keyboard/bootloader PIDs.
pub fn resolve_wired_device_kind(vid: u16, pid: u16) -> Option<&'static str> {
    if is_excluded_keyboard_or_bootloader(vid, pid) || is_keychron_shared_receiver(vid, pid) {
        return None;
    }
    match (vid, pid) {
        (KEYCHRON_VID, 0x0500) => Some("keychron-m1-wired"),
        (KEYCHRON_VID, 0xD035 | 0xD059) => Some("keychron-m1-wireless"),
        (KEYCHRON_VID, 0xD03B | 0xD045 | 0xD052) => Some("keychron-m2"),
        (KEYCHRON_VID, 0xD03D | 0xD04D | 0xD055) => Some("keychron-m2-mini"),
        (KEYCHRON_VID, 0xD033 | 0xD03C | 0xD04A | 0xD04C | 0xD04E | 0xD050 | 0xD076) => {
            Some("keychron-m3")
        }
        (KEYCHRON_VID, 0xD036 | 0xD037 | 0xD04F | 0xD051) => Some("keychron-m3-mini"),
        (KEYCHRON_VID, 0xD041) => Some("keychron-m3-mini-metal"),
        (KEYCHRON_VID, 0xD040 | 0xD043 | 0xD053) => Some("keychron-m4"),
        (KEYCHRON_VID, 0xD048 | 0xD068 | 0xD073) => Some("keychron-m5"),
        (KEYCHRON_VID, 0xD03F | 0xD046 | 0xD049 | 0xD060 | 0xD064 | 0xD067) => Some("keychron-m6"),
        (KEYCHRON_VID, 0xD044 | 0xD056 | 0xD069) => Some("keychron-m7"),
        (KEYCHRON_VID, 0xD091) => Some("keychron-m8-he-8k"),
        (KEYCHRON_VID, 0xD06E) => Some("keychron-g3"),
        (KEYCHRON_VID, 0xD06D) => Some("keychron-g4"),
        (KEYCHRON_VID, 0xD06F) => Some("keychron-g5"),
        (KEYCHRON_VID, 0xD074 | 0xD083 | 0xD0A3) => Some("keychron-g3-he-8k"),
        (KEYCHRON_VID, 0xD087) => Some("keychron-g5-he-8k"),
        (KEYCHRON_VID, 0xD086 | 0xD09D | 0xD0A2) => Some("keychron-g6-he"),
        (KEYCHRON_VID, 0xD07D) => Some("keychron-g24-he-haptic"),
        (KEYCHRON_VID, 0xD058) => Some("keychron-bm22"),
        (KEYCHRON_VID, 0xD061) => Some("keychron-bm24"),
        (KEYCHRON_VID, 0xD062) => Some("keychron-bm25"),
        (KEYCHRON_VID, 0xD070) => Some("keychron-bm27"),
        (KEYCHRON_VID, 0x0440) => Some("keychron-nape-pro"),
        (KEYCHRON_VID, 0xD084 | 0xD0A8) => Some("keychron-t1-he"),
        (LEMOKEY_VID, 0xD032 | 0xD033) => Some("lemokey-g1"),
        (LEMOKEY_VID, 0xD034 | 0xD035) => Some("lemokey-g2"),
        _ => None,
    }
}

/// Resolves Keychron 4K DMS v1 `modelId` returned in version reply `[4..5]` over `0xFF0A`.
pub fn resolve_4k_model_id(model_id: u16) -> Option<&'static str> {
    match model_id {
        0x0620 => Some("keychron-m3-mini"),
        0x0621 => Some("keychron-m4"),
        0x0622 => Some("keychron-m3-mini-metal"),
        0x0623 => Some("keychron-m2"),
        0x0624 => Some("keychron-m6"),
        0x07A0 => Some("keychron-m3"),
        _ => None,
    }
}

/// Computes the Orbital/Keychron 4K & 8K-Nordic DMS checksum (`byte[63] = 0xA1 - sum(0..63)`).
pub fn compute_dms_checksum(pkt: &[u8; 64]) -> u8 {
    let sum: u8 = pkt[..63].iter().fold(0u8, |acc, &b| acc.wrapping_add(b));
    0xA1u8.wrapping_sub(sum)
}

/// Builds the 63-byte `0xB3` receiver child-device query for `0xFFC1` (`keychron_8k`).
pub fn build_8k_receiver_probe() -> [u8; 64] {
    let mut pkt = [0u8; 64];
    pkt[0] = 0xB3;
    pkt[1] = 0x03;
    pkt
}

/// Decodes the `0x03` receiver reply: `[0x03, count, vid_lo, vid_hi, pid_lo, pid_hi, state, ...]`.
/// Returns `Some((vid, pid))` ONLY if `state == 1` AND the child PID is a known mouse (not a keyboard!).
pub fn decode_8k_receiver_probe(reply: &[u8]) -> Option<(u16, u16)> {
    if reply.len() < 7 || reply[0] != 0x03 {
        return None;
    }
    let count = (reply[1] as usize).min((reply.len() - 2) / 5);
    for i in 0..count {
        let off = 2 + i * 5;
        let vid = u16::from_le_bytes([reply[off], reply[off + 1]]);
        let pid = u16::from_le_bytes([reply[off + 2], reply[off + 3]]);
        let state = reply[off + 4];
        if state == 1
            && !is_excluded_keyboard_or_bootloader(vid, pid)
            && resolve_wired_device_kind(vid, pid).is_some()
        {
            return Some((vid, pid));
        }
    }
    None
}

/// Builds the 20-byte `0x51` feature report `0x06` identity query for `0x008C` (`keychron_1k`).
pub fn build_1k_identity_probe() -> [u8; 20] {
    let mut pkt = [0u8; 20];
    pkt[0] = 0x51;
    pkt[1] = 0x06;
    pkt
}

/// Decodes `0x06` identity reply from `0x008C`: `[0x06, pv_lo, pv_hi, vid_lo, vid_hi, pid_lo, pid_hi, ...]`.
pub fn decode_1k_identity_probe(reply: &[u8]) -> Option<(u16, u16)> {
    if reply.len() < 7 || reply[0] != 0x06 {
        return None;
    }
    let vid = u16::from_le_bytes([reply[3], reply[4]]);
    let pid = u16::from_le_bytes([reply[5], reply[6]]);
    if !is_excluded_keyboard_or_bootloader(vid, pid)
        && resolve_wired_device_kind(vid, pid).is_some()
    {
        Some((vid, pid))
    } else {
        None
    }
}

/// Builds the 64-byte `0xFF0A` DMS v1 version probe (routed via `0x40` on byte 0).
pub fn build_4k_version_probe(routed_receiver: bool) -> [u8; 64] {
    let mut pkt = [0u8; 64];
    pkt[0] = if routed_receiver { 0x40 } else { 0x00 };
    pkt[2] = 0x81;
    pkt[3] = 0x00;
    pkt[63] = compute_dms_checksum(&pkt);
    pkt
}

/// Decodes `0xFF0A` 4K version reply `[4..5]` -> `modelId` -> `deviceKind`.
pub fn decode_4k_version_reply(reply: &[u8]) -> Option<&'static str> {
    if reply.len() < 6 || (reply[0] & 0x3F) != 0x00 || reply[3] != 0x00 {
        return None;
    }
    let model_id = u16::from_le_bytes([reply[4], reply[5]]);
    resolve_4k_model_id(model_id)
}

/// Decodes the 63-byte `0x06` status report from `0xFFC1` (`keychron_8k`).
pub fn decode_8k_status_report(bytes: &[u8], work_mode: usize) -> Option<KeychronStatus> {
    if bytes.len() < 20 || bytes[0] != 0x06 {
        return None;
    }
    let profile = bytes[1];
    let level_byte = bytes[2 + work_mode.min(2)];
    let active_dpi_stage = level_byte & 0x0F;
    let polling_gear = ((level_byte >> 4) & 0x0F) as usize;
    let mut dpi_stages = [0u16; 5];
    for i in 0..5 {
        dpi_stages[i] = u16::from_le_bytes([bytes[5 + i * 2], bytes[6 + i * 2]]);
    }
    let flags = bytes[15];
    let dpi_stage_count = bytes[16].clamp(1, 5);
    let debounce_ms = bytes[17];
    let sleep_minutes = bytes[18];
    let bat_raw = bytes[19];
    let charging = (bat_raw & 0x80) != 0;
    let battery_percent = (bat_raw & 0x7F).min(100);

    const RATES: [u16; 6] = [125, 500, 1000, 2000, 4000, 8000];
    let polling_hz = *RATES.get(polling_gear).unwrap_or(&1000);

    Some(KeychronStatus {
        profile,
        battery_percent,
        charging,
        active_dpi_stage,
        dpi_stages,
        dpi_stage_count,
        polling_hz,
        lod_code: flags & 0x03,
        ripple_control: (flags & 0x04) != 0,
        angle_snapping: (flags & 0x08) != 0,
        motion_sync: (flags & 0x10) != 0,
        debounce_ms,
        sleep_minutes,
    })
}

/// Encodes a `0x40` DPI settings write packet (20 bytes on `0xB5` or `0x51`).
pub fn encode_dpi_packet(
    report_id: u8,
    active_stage: u8,
    stages: &[u16; 5],
    stage_count: u8,
) -> [u8; 21] {
    let mut pkt = [0u8; 21];
    pkt[0] = report_id;
    pkt[1] = 0x40;
    pkt[2] = active_stage;
    pkt[3] = active_stage;
    pkt[4] = active_stage;
    for i in 0..5 {
        let le = stages[i].to_le_bytes();
        pkt[5 + i * 2] = le[0];
        pkt[6 + i * 2] = le[1];
    }
    pkt[15] = stage_count.clamp(1, 5);
    pkt
}

/// Probes connected HID devices for any Keychron/Lemokey mouse (direct or via shared receiver).
pub fn probe_connected_keychron_devices(api: &HidApi) -> Vec<(u16, u16, String)> {
    let mut found = Vec::new();
    let mut probed_receivers = std::collections::HashSet::new();
    for dev in api.device_list() {
        let vid = dev.vendor_id();
        let pid = dev.product_id();
        if !is_keychron_or_lemokey_vid(vid) || is_excluded_keyboard_or_bootloader(vid, pid) {
            continue;
        }
        if let Some(dk) = resolve_wired_device_kind(vid, pid) {
            found.push((vid, pid, dk.to_string()));
        } else if is_keychron_shared_receiver(vid, pid) && !probed_receivers.contains(&(vid, pid)) {
            let dk = match dev.usage_page() {
                USAGE_PAGE_8K => api
                    .open_path(dev.path())
                    .ok()
                    .and_then(|h| probe_receiver_child(&h)),
                USAGE_PAGE_1K => api
                    .open_path(dev.path())
                    .ok()
                    .and_then(|h| probe_1k_receiver_child(&h)),
                USAGE_PAGE_4K_NORDIC => api
                    .open_path(dev.path())
                    .ok()
                    .and_then(|h| probe_4k_receiver_child(&h)),
                _ => None,
            };
            if let Some(kind) = dk {
                probed_receivers.insert((vid, pid));
                found.push((vid, pid, kind.to_string()));
            }
        }
    }
    found
}

fn probe_1k_receiver_child(device: &HidDevice) -> Option<&'static str> {
    let pkt = build_1k_identity_probe();
    device.send_feature_report(&pkt).ok()?;
    let mut buf = [0u8; 20];
    buf[0] = 0x51;
    let n = device.get_feature_report(&mut buf).ok()?;
    if n >= 7 {
        let slice = if buf[0] == 0x51 {
            &buf[1..n]
        } else {
            &buf[..n]
        };
        if let Some((cvid, cpid)) = decode_1k_identity_probe(slice) {
            return resolve_wired_device_kind(cvid, cpid);
        }
    }
    None
}

fn probe_4k_receiver_child(device: &HidDevice) -> Option<&'static str> {
    let pkt = build_4k_version_probe(true);
    device.write(&pkt).ok()?;
    let mut buf = [0u8; 64];
    let n = device.read_timeout(&mut buf, 250).ok()?;
    decode_4k_version_reply(&buf[..n])
}

fn probe_receiver_child(device: &HidDevice) -> Option<&'static str> {
    let pkt = build_8k_receiver_probe();
    device.write(&pkt).ok()?;
    let mut buf = [0u8; 64];
    let n = device.read_timeout(&mut buf, 250).ok()?;
    if n >= 7 {
        let slice = if buf[0] == 0xB4 {
            &buf[1..n]
        } else {
            &buf[..n]
        };
        if let Some((cvid, cpid)) = decode_8k_receiver_probe(slice) {
            return resolve_wired_device_kind(cvid, cpid);
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_keyboard_pid_exclusion_and_mouse_exemptions() {
        // Keyboards in 0x0100..=0x12FF and 0xFE00..=0xFEFF must be excluded
        assert!(is_excluded_keyboard_or_bootloader(KEYCHRON_VID, 0x0100));
        assert!(is_excluded_keyboard_or_bootloader(KEYCHRON_VID, 0x0660));
        assert!(is_excluded_keyboard_or_bootloader(KEYCHRON_VID, 0x1061));
        assert!(is_excluded_keyboard_or_bootloader(KEYCHRON_VID, 0xFE06));
        assert!(is_excluded_keyboard_or_bootloader(
            BOOTLOADER_STM32_VID,
            BOOTLOADER_STM32_PID
        ));

        // M1 Wired (0x0500) and Nape Pro (0x0440) MUST be exempted
        assert!(!is_excluded_keyboard_or_bootloader(KEYCHRON_VID, 0x0500));
        assert!(!is_excluded_keyboard_or_bootloader(KEYCHRON_VID, 0x0440));
        assert_eq!(
            resolve_wired_device_kind(KEYCHRON_VID, 0x0500),
            Some("keychron-m1-wired")
        );
        assert_eq!(
            resolve_wired_device_kind(KEYCHRON_VID, 0x0440),
            Some("keychron-nape-pro")
        );
    }

    #[test]
    fn test_shared_receiver_exclusion_from_direct_lookup() {
        assert!(is_keychron_shared_receiver(KEYCHRON_VID, 0xD030));
        assert!(is_keychron_shared_receiver(KEYCHRON_VID, 0xD031));
        assert!(is_keychron_shared_receiver(KEYCHRON_VID, 0xD028));
        assert!(is_keychron_shared_receiver(LEMOKEY_VID, 0xD028));
        assert_eq!(resolve_wired_device_kind(KEYCHRON_VID, 0xD028), None);
        assert_eq!(resolve_wired_device_kind(LEMOKEY_VID, 0xD030), None);
    }

    #[test]
    fn test_8k_receiver_probe_rejects_keyboard_and_accepts_mouse() {
        // Keyboard child 0x3434:0x0660 (Q6 Pro) must be rejected
        let kb_reply = [0x03, 1, 0x34, 0x34, 0x60, 0x06, 1];
        assert_eq!(decode_8k_receiver_probe(&kb_reply), None);

        // Mouse child 0x3434:0xD049 (M6 8K) must be accepted
        let mouse_reply = [0x03, 1, 0x34, 0x34, 0x49, 0xD0, 1];
        assert_eq!(
            decode_8k_receiver_probe(&mouse_reply),
            Some((0x3434, 0xD049))
        );

        // Lemokey G1 child 0x362D:0xD033 must be accepted
        let lemokey_reply = [0x03, 1, 0x2D, 0x36, 0x33, 0xD0, 1];
        assert_eq!(
            decode_8k_receiver_probe(&lemokey_reply),
            Some((0x362D, 0xD033))
        );
    }

    #[test]
    fn test_4k_dms_checksum_and_model_id() {
        let pkt = build_4k_version_probe(true);
        assert_eq!(pkt[0], 0x40);
        let sum: u8 = pkt[..64].iter().fold(0u8, |a, &b| a.wrapping_add(b));
        assert_eq!(sum, 0xA1);
        assert_eq!(resolve_4k_model_id(0x0622), Some("keychron-m3-mini-metal"));
    }

    #[test]
    fn test_8k_status_decode() {
        let mut raw = [0u8; 63];
        raw[0] = 0x06;
        raw[1] = 2; // profile
        raw[2] = 0x51; // USB: gear 5 (8000Hz), stage 1
        raw[5] = 0x20;
        raw[6] = 0x03; // 800 DPI
        raw[15] = 0x1D; // lod=1, ripple=1, angle_snap=1, motion_sync=1
        raw[16] = 5;
        raw[17] = 4; // 4ms debounce
        raw[18] = 15; // 15min sleep
        raw[19] = 0x80 | 82; // charging, 82%
        let st = decode_8k_status_report(&raw, 0).unwrap();
        assert_eq!(st.profile, 2);
        assert_eq!(st.polling_hz, 8000);
        assert_eq!(st.active_dpi_stage, 1);
        assert_eq!(st.dpi_stages[0], 800);
        assert!(st.charging);
        assert_eq!(st.battery_percent, 82);
        assert!(st.motion_sync);
    }
}
