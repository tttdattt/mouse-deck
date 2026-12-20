//! Pure, PII-free anonymous HID diagnostic snapshot collector.
//!
//! Enumerates connected mouse-relevant HID interfaces (VID/PID, usage page/usage,
//! interface number, sanitized product/manufacturer strings, and matched `MouseSpec`
//! metadata) for troubleshooting misdetections and unsupported mice.
//!
//! Privacy contract (strictly enforced):
//! - Serial numbers are NEVER read or stored.
//! - Raw OS HID device paths (`\\?\hid#...`, `/dev/hidraw...`, Bluetooth MAC/UUID paths)
//!   are NEVER stored or returned (only inspected locally as a boolean Bluetooth hint).
//! - OS usernames, PC/host names, file paths, UUIDs, MAC addresses, emails, and long
//!   serial-like tokens are stripped from product/manufacturer strings.

use serde::{Deserialize, Serialize};
use std::collections::HashSet;

use crate::mouse_specs::{
    find_spec_for_bluetooth_device, find_spec_for_usb_device, get_spec_for_device,
};

const HID_DIAGNOSTIC_SCHEMA_VERSION: u32 = 1;
const HID_USAGE_PAGE_GENERIC_DESKTOP: u16 = 0x0001;
const HID_USAGE_MOUSE: u16 = 0x0002;
const MAX_SANITIZED_STRING_LEN: usize = 64;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HidDiagnosticEntry {
    pub vid: String,
    pub pid: String,
    pub usage_page: String,
    pub usage: String,
    pub interface_number: i32,
    pub bus_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub product_string: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub manufacturer_string: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub matched_spec_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub support_level: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub connection_mode: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HidDiagnosticSnapshot {
    pub schema_version: u32,
    pub os: String,
    pub arch: String,
    pub total_hid_interfaces: usize,
    pub mouse_interface_count: usize,
    pub entries: Vec<HidDiagnosticEntry>,
}

/// Internal intermediate representation of a single enumerated HID interface.
/// Intentionally omits serial numbers and raw OS device paths.
#[derive(Debug, Clone)]
struct RawHidDevice {
    vid: u16,
    pid: u16,
    usage_page: u16,
    usage: u16,
    interface_number: i32,
    bus_type: &'static str,
    is_bluetooth: bool,
    product_string: Option<String>,
    manufacturer_string: Option<String>,
}

pub fn format_hex_u16(value: u16) -> String {
    format!("0x{value:04X}")
}

fn classify_bus_type(bus_type: hidapi::BusType, path_is_bt: bool) -> (&'static str, bool) {
    if path_is_bt || matches!(bus_type, hidapi::BusType::Bluetooth) {
        return ("Bluetooth", true);
    }
    match bus_type {
        hidapi::BusType::Usb => ("USB", false),
        hidapi::BusType::Bluetooth => ("Bluetooth", true),
        hidapi::BusType::I2c => ("I2C", false),
        hidapi::BusType::Spi => ("SPI", false),
        _ => ("Unknown", false),
    }
}

fn collect_env_pii_tokens() -> Vec<String> {
    let mut tokens = Vec::new();
    for key in ["USERNAME", "USER", "LOGNAME", "COMPUTERNAME", "HOSTNAME"] {
        if let Ok(val) = std::env::var(key) {
            let trimmed = val.trim();
            if trimmed.len() >= 3 {
                tokens.push(trimmed.to_string());
            }
        }
    }
    tokens
}

fn looks_like_uuid(token: &str) -> bool {
    let s = token.trim_matches(|c: char| matches!(c, '{' | '}' | '(' | ')' | '[' | ']' | ',' | ';'));
    if s.len() != 36 {
        return false;
    }
    let bytes = s.as_bytes();
    for (idx, &b) in bytes.iter().enumerate() {
        if matches!(idx, 8 | 13 | 18 | 23) {
            if b != b'-' {
                return false;
            }
        } else if !b.is_ascii_hexdigit() {
            return false;
        }
    }
    true
}

fn looks_like_mac_address(token: &str) -> bool {
    let s = token.trim_matches(|c: char| matches!(c, '(' | ')' | '[' | ']' | ',' | ';'));
    if s.len() != 17 {
        return false;
    }
    let bytes = s.as_bytes();
    let sep = bytes[2];
    if sep != b':' && sep != b'-' {
        return false;
    }
    for (idx, &b) in bytes.iter().enumerate() {
        if matches!(idx, 2 | 5 | 8 | 11 | 14) {
            if b != sep {
                return false;
            }
        } else if !b.is_ascii_hexdigit() {
            return false;
        }
    }
    true
}

fn looks_like_os_path(token: &str) -> bool {
    let lower = token.to_ascii_lowercase();
    lower.starts_with("\\\\?\\")
        || lower.starts_with("\\\\.\\")
        || lower.starts_with("/dev/")
        || lower.starts_with("/users/")
        || lower.starts_with("/home/")
        || lower.contains("\\users\\")
        || lower.contains(":\\")
        || lower.contains("hid#vid_")
        || lower.contains("bthledevice")
}

fn looks_like_serial_token(token: &str) -> bool {
    let cleaned = token
        .trim_matches(|c: char| matches!(c, '(' | ')' | '[' | ']' | ',' | ';'))
        .to_ascii_lowercase();
    if cleaned.starts_with("sn:")
        || cleaned.starts_with("sn=")
        || cleaned.starts_with("s/n:")
        || cleaned.starts_with("serial:")
        || cleaned.starts_with("serial=")
    {
        return true;
    }
    // Strip standalone long hex/digit-heavy identifiers (12+ chars) that look like hardware serials
    if cleaned.len() >= 12 {
        let hex_only = cleaned.bytes().all(|b| b.is_ascii_hexdigit());
        let digit_count = cleaned.bytes().filter(|b| b.is_ascii_digit()).count();
        if hex_only && digit_count >= 4 {
            return true;
        }
    }
    false
}

fn looks_like_email(token: &str) -> bool {
    if let Some((local, domain)) = token.split_once('@') {
        !local.is_empty() && domain.contains('.') && !domain.ends_with('.')
    } else {
        false
    }
}

fn contains_env_pii(token: &str, env_pii: &[&str]) -> bool {
    let token_lower = token.to_ascii_lowercase();
    for &pii in env_pii {
        let p = pii.trim().to_ascii_lowercase();
        if p.len() < 3 {
            continue;
        }
        // Match exact token or possessive/delimited forms (e.g. "Alice's", "DESKTOP-XYZ")
        if token_lower == p
            || token_lower.starts_with(&format!("{p}'s"))
            || token_lower.starts_with(&format!("{p}_"))
            || token_lower.starts_with(&format!("{p}-"))
            || token_lower.ends_with(&format!("_{p}"))
            || token_lower.ends_with(&format!("-{p}"))
        {
            return true;
        }
    }
    false
}

/// Sanitizes an HID product or manufacturer string so it never exposes PII,
/// OS paths, UUIDs, MAC addresses, emails, serial numbers, usernames, or PC names.
pub fn sanitize_hid_string(raw: Option<&str>, env_pii: &[&str]) -> Option<String> {
    let raw = raw?;
    let cleaned_chars: String = raw
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();

    let mut kept_tokens: Vec<&str> = Vec::new();
    for token in cleaned_chars.split_whitespace() {
        if looks_like_os_path(token)
            || looks_like_uuid(token)
            || looks_like_mac_address(token)
            || looks_like_email(token)
            || looks_like_serial_token(token)
            || contains_env_pii(token, env_pii)
        {
            continue;
        }
        kept_tokens.push(token);
    }

    if kept_tokens.is_empty() {
        return None;
    }

    let joined = kept_tokens.join(" ");
    let truncated: String = joined.chars().take(MAX_SANITIZED_STRING_LEN).collect();
    let final_str = truncated.trim().to_string();
    if final_str.is_empty() {
        None
    } else {
        Some(final_str)
    }
}

fn has_mouse_product_keyword(product_string: Option<&str>) -> bool {
    let Some(s) = product_string else {
        return false;
    };
    let lower = s.to_ascii_lowercase();
    lower.contains("mouse") || lower.contains("dongle") || lower.contains("receiver")
}

fn match_spec_for_raw(dev: &RawHidDevice) -> Option<(&'static str, String, &'static str)> {
    if dev.is_bluetooth {
        let pname = dev.product_string.as_deref()?;
        let kind = find_spec_for_bluetooth_device(pname)?;
        let spec = get_spec_for_device(kind);
        return Some((kind, spec.support_level, "Bluetooth"));
    }

    let (kind, is_wired) =
        find_spec_for_usb_device(dev.vid, dev.pid, dev.product_string.as_deref())?;
    let spec = get_spec_for_device(kind);
    let mode = if is_wired { "Wired" } else { "2.4GHz" };
    Some((kind, spec.support_level, mode))
}

fn build_snapshot_from_raw(raw_devices: &[RawHidDevice], env_pii: &[&str]) -> HidDiagnosticSnapshot {
    let total_hid_interfaces = raw_devices.len();

    // Pass 1: Identify mouse-relevant (vid, pid, is_bluetooth) device groups.
    // A device group is mouse-relevant if:
    //  - any interface on it matches a known MouseSpec (USB or Bluetooth), OR
    //  - any interface on it exposes Generic Desktop Mouse usage (0x0001:0x0002), OR
    //  - its product string explicitly indicates a mouse / wireless mouse dongle/receiver.
    let mut relevant_groups: HashSet<(u16, u16, bool)> = HashSet::new();
    for dev in raw_devices {
        let is_mouse_usage =
            dev.usage_page == HID_USAGE_PAGE_GENERIC_DESKTOP && dev.usage == HID_USAGE_MOUSE;
        let is_spec_match = match_spec_for_raw(dev).is_some();
        let is_keyword_match = has_mouse_product_keyword(dev.product_string.as_deref());
        if is_mouse_usage || is_spec_match || is_keyword_match {
            relevant_groups.insert((dev.vid, dev.pid, dev.is_bluetooth));
        }
    }

    // Pass 2: Build deduplicated, PII-free entries for all interfaces in relevant groups.
    let mut seen_keys: HashSet<(u16, u16, u16, u16, i32, &'static str)> = HashSet::new();
    let mut sortable: Vec<((u16, u16, i32, u16, u16), HidDiagnosticEntry)> = Vec::new();

    for dev in raw_devices {
        if !relevant_groups.contains(&(dev.vid, dev.pid, dev.is_bluetooth)) {
            continue;
        }
        let dedup_key = (
            dev.vid,
            dev.pid,
            dev.usage_page,
            dev.usage,
            dev.interface_number,
            dev.bus_type,
        );
        if !seen_keys.insert(dedup_key) {
            continue;
        }

        let spec_match = match_spec_for_raw(dev);
        let (matched_spec_id, support_level, connection_mode) = match spec_match {
            Some((kind, level, mode)) => (
                Some(kind.to_string()),
                Some(level),
                Some(mode.to_string()),
            ),
            None => (
                None,
                None,
                if dev.is_bluetooth {
                    Some("Bluetooth".to_string())
                } else {
                    None
                },
            ),
        };

        let entry = HidDiagnosticEntry {
            vid: format_hex_u16(dev.vid),
            pid: format_hex_u16(dev.pid),
            usage_page: format_hex_u16(dev.usage_page),
            usage: format_hex_u16(dev.usage),
            interface_number: dev.interface_number,
            bus_type: dev.bus_type.to_string(),
            product_string: sanitize_hid_string(dev.product_string.as_deref(), env_pii),
            manufacturer_string: sanitize_hid_string(dev.manufacturer_string.as_deref(), env_pii),
            matched_spec_id,
            support_level,
            connection_mode,
        };
        sortable.push((
            (
                dev.vid,
                dev.pid,
                dev.interface_number,
                dev.usage_page,
                dev.usage,
            ),
            entry,
        ));
    }

    sortable.sort_by_key(|(k, _)| *k);
    let entries: Vec<HidDiagnosticEntry> = sortable.into_iter().map(|(_, e)| e).collect();
    let mouse_interface_count = entries.len();

    HidDiagnosticSnapshot {
        schema_version: HID_DIAGNOSTIC_SCHEMA_VERSION,
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        total_hid_interfaces,
        mouse_interface_count,
        entries,
    }
}

/// Collects a pure, PII-free anonymous HID diagnostic snapshot of all connected
/// mouse-relevant HID interfaces on this host.
pub fn collect_anonymous_hid_snapshot() -> HidDiagnosticSnapshot {
    let env_pii_owned = collect_env_pii_tokens();
    let env_pii_refs: Vec<&str> = env_pii_owned.iter().map(String::as_str).collect();

    let Ok(api) = hidapi::HidApi::new() else {
        return build_snapshot_from_raw(&[], &env_pii_refs);
    };

    let raw_devices: Vec<RawHidDevice> = api
        .device_list()
        .map(|d| {
            // Inspect path ONLY as a boolean Bluetooth hint; never store or return it.
            let path_lower = d.path().to_string_lossy().to_ascii_lowercase();
            let path_is_bt = path_lower.contains("bthledevice")
                || path_lower.contains("bthenum")
                || path_lower.contains("{00001812-0000-1000-8000-00805f9b34fb}");
            let (bus_type, is_bluetooth) = classify_bus_type(d.bus_type(), path_is_bt);
            RawHidDevice {
                vid: d.vendor_id(),
                pid: d.product_id(),
                usage_page: d.usage_page(),
                usage: d.usage(),
                interface_number: d.interface_number(),
                bus_type,
                is_bluetooth,
                product_string: d.product_string().map(str::to_string),
                manufacturer_string: d.manufacturer_string().map(str::to_string),
            }
        })
        .collect();

    build_snapshot_from_raw(&raw_devices, &env_pii_refs)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::mouse_specs::builtin_spec;

    #[test]
    fn format_hex_u16_formats_uppercase_four_digits() {
        assert_eq!(format_hex_u16(0x0001), "0x0001");
        assert_eq!(format_hex_u16(0x3554), "0x3554");
        assert_eq!(format_hex_u16(0xF5D5), "0xF5D5");
        assert_eq!(format_hex_u16(0xFF00), "0xFF00");
    }

    #[test]
    fn sanitize_hid_string_strips_pii_paths_uuids_macs_emails_serials_and_env_tokens() {
        let env_pii = ["AliceUser", "DESKTOP-SECRET99"];

        assert_eq!(
            sanitize_hid_string(Some("  LAMZU   MAYA 8K\tDongle\n"), &env_pii),
            Some("LAMZU MAYA 8K Dongle".to_string())
        );

        // Strips Windows/Unix paths, UUIDs, MAC addresses, emails, serials, username & PC name
        let dirty = concat!(
            "AliceUser's ",
            "LAMZU MAYA ",
            "C:\\Users\\AliceUser\\secret ",
            "\\\\?\\hid#vid_3554&pid_f5d5#8&12345 ",
            "{00001812-0000-1000-8000-00805f9b34fb} ",
            "AA:BB:CC:DD:EE:FF ",
            "alice@example.com ",
            "SN:998877665544 ",
            "0123456789ABCDEF ",
            "DESKTOP-SECRET99 ",
            "8K"
        );
        assert_eq!(
            sanitize_hid_string(Some(dirty), &env_pii),
            Some("LAMZU MAYA 8K".to_string())
        );

        // String containing only PII becomes None
        assert_eq!(
            sanitize_hid_string(Some("AA:BB:CC:DD:EE:FF alice@example.com"), &env_pii),
            None
        );

        // Long strings are safely truncated to MAX_SANITIZED_STRING_LEN
        let long = "A".repeat(120);
        let sanitized = sanitize_hid_string(Some(&long), &env_pii).unwrap();
        assert_eq!(sanitized.len(), MAX_SANITIZED_STRING_LEN);
    }

    #[test]
    fn build_snapshot_filters_non_mouse_and_matches_specs() {
        let maya_spec = builtin_spec("lamzu-maya");
        let maya_vid = maya_spec.vendor_id_u16().expect("maya vid");
        let maya_wireless_pid = maya_spec
            .wireless_pids_u16()
            .into_iter()
            .next()
            .expect("maya wireless pid");

        let raw = vec![
            // Matched LAMZU MAYA wireless mouse (both standard mouse interface and vendor config interface)
            RawHidDevice {
                vid: maya_vid,
                pid: maya_wireless_pid,
                usage_page: 0x0001,
                usage: 0x0002,
                interface_number: 0,
                bus_type: "USB",
                is_bluetooth: false,
                product_string: Some("LAMZU MAYA 8K Dongle".to_string()),
                manufacturer_string: Some("LAMZU".to_string()),
            },
            RawHidDevice {
                vid: maya_vid,
                pid: maya_wireless_pid,
                usage_page: 0xFF00,
                usage: 0x0001,
                interface_number: 1,
                bus_type: "USB",
                is_bluetooth: false,
                product_string: Some("LAMZU MAYA 8K Dongle".to_string()),
                manufacturer_string: Some("LAMZU".to_string()),
            },
            // Unrelated keyboard (must be excluded)
            RawHidDevice {
                vid: 0x1234,
                pid: 0x5678,
                usage_page: 0x0001,
                usage: 0x0006,
                interface_number: 0,
                bus_type: "USB",
                is_bluetooth: false,
                product_string: Some("Mechanical Keyboard".to_string()),
                manufacturer_string: Some("KeyCo".to_string()),
            },
            // Unsupported mouse (must be included, including its vendor interface)
            RawHidDevice {
                vid: 0xBEEF,
                pid: 0x0042,
                usage_page: 0x0001,
                usage: 0x0002,
                interface_number: 0,
                bus_type: "USB",
                is_bluetooth: false,
                product_string: Some("Unknown Gaming Mouse".to_string()),
                manufacturer_string: Some("NewVendor".to_string()),
            },
            RawHidDevice {
                vid: 0xBEEF,
                pid: 0x0042,
                usage_page: 0xFF02,
                usage: 0x0002,
                interface_number: 2,
                bus_type: "USB",
                is_bluetooth: false,
                product_string: Some("Unknown Gaming Mouse".to_string()),
                manufacturer_string: Some("NewVendor".to_string()),
            },
        ];

        let snap = build_snapshot_from_raw(&raw, &["TestUser", "MY-PC-01"]);
        assert_eq!(snap.schema_version, 1);
        assert_eq!(snap.total_hid_interfaces, 5);
        assert_eq!(snap.mouse_interface_count, 4);
        assert_eq!(snap.entries.len(), 4);

        let maya_entry = snap
            .entries
            .iter()
            .find(|e| e.vid == format_hex_u16(maya_vid) && e.usage_page == "0xFF00")
            .expect("maya vendor interface");
        assert_eq!(maya_entry.matched_spec_id.as_deref(), Some("lamzu-maya"));
        assert_eq!(
            maya_entry.support_level.as_deref(),
            Some(maya_spec.support_level.as_str())
        );
        assert_eq!(maya_entry.connection_mode.as_deref(), Some("2.4GHz"));

        let unknown_vendor = snap
            .entries
            .iter()
            .find(|e| e.vid == "0xBEEF" && e.usage_page == "0xFF02")
            .expect("unknown mouse vendor interface");
        assert_eq!(unknown_vendor.matched_spec_id, None);
        assert_eq!(unknown_vendor.support_level, None);
        assert_eq!(unknown_vendor.interface_number, 2);
    }

    #[test]
    fn build_snapshot_deduplicates_sorts_and_never_leaks_pii_in_json() {
        let raw = vec![
            RawHidDevice {
                vid: 0x2222,
                pid: 0x0002,
                usage_page: 0x0001,
                usage: 0x0002,
                interface_number: 1,
                bus_type: "Bluetooth",
                is_bluetooth: true,
                product_string: Some(
                    "TaroYamada's X11 AA:BB:CC:DD:EE:FF SN:998877665544".to_string(),
                ),
                manufacturer_string: Some("C:\\Users\\TaroYamada\\dev WORKSTATION-01".to_string()),
            },
            // Exact duplicate should be dropped
            RawHidDevice {
                vid: 0x2222,
                pid: 0x0002,
                usage_page: 0x0001,
                usage: 0x0002,
                interface_number: 1,
                bus_type: "Bluetooth",
                is_bluetooth: true,
                product_string: Some("TaroYamada's X11".to_string()),
                manufacturer_string: None,
            },
            RawHidDevice {
                vid: 0x1111,
                pid: 0x0001,
                usage_page: 0x0001,
                usage: 0x0002,
                interface_number: 0,
                bus_type: "USB",
                is_bluetooth: false,
                product_string: Some("First Mouse".to_string()),
                manufacturer_string: None,
            },
        ];

        let snap = build_snapshot_from_raw(&raw, &["TaroYamada", "WORKSTATION-01"]);
        assert_eq!(snap.entries.len(), 2);
        assert_eq!(snap.entries[0].vid, "0x1111");
        assert_eq!(snap.entries[1].vid, "0x2222");
        assert_eq!(snap.entries[1].connection_mode.as_deref(), Some("Bluetooth"));

        let json = serde_json::to_string(&snap).expect("serialize snapshot");
        for forbidden in [
            "TaroYamada",
            "WORKSTATION-01",
            "AA:BB:CC:DD:EE:FF",
            "998877665544",
            "C:\\Users",
            "serialNumber",
            "devicePath",
        ] {
            assert!(
                !json.contains(forbidden),
                "serialized snapshot must not contain PII token: {forbidden}"
            );
        }
    }
}
