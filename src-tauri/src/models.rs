use serde::{Deserialize, Serialize};
use std::collections::HashMap;

use crate::hid_protocol::ConnectionMode;

fn default_true() -> bool {
    true
}

fn default_auto_start_mode() -> String {
    "tray".to_string()
}

fn default_charge_target_pct() -> u8 {
    80
}

fn default_language() -> String {
    "en".to_string()
}

fn default_startup_behavior() -> String {
    "last_active".to_string()
}

const ANON_ID_HASH_SALT: &str = "mouse-deck-anon-v1:";

pub fn derive_anon_id_from_machine_guid(guid: &str) -> String {
    let normalized = guid.trim().to_ascii_lowercase();
    let payload = format!("{ANON_ID_HASH_SALT}{normalized}");
    let digest = crate::updater::sha256_bytes_hex(payload.as_bytes());
    format!("md_{}", &digest[..12])
}

#[cfg(target_os = "windows")]
fn read_windows_machine_guid() -> Option<String> {
    use std::ffi::c_void;

    #[link(name = "advapi32")]
    unsafe extern "system" {
        fn RegGetValueW(
            hkey: *mut c_void,
            lp_sub_key: *const u16,
            lp_value: *const u16,
            dw_flags: u32,
            pdw_type: *mut u32,
            pv_data: *mut c_void,
            pcb_data: *mut u32,
        ) -> i32;
    }

    const HKEY_LOCAL_MACHINE: *mut c_void = 0x8000_0002_usize as *mut c_void;
    const RRF_RT_REG_SZ: u32 = 0x0000_0002;
    const RRF_SUBKEY_WOW6464KEY: u32 = 0x0001_0000;

    let sub_key: Vec<u16> = "SOFTWARE\\Microsoft\\Cryptography\0".encode_utf16().collect();
    let value_name: Vec<u16> = "MachineGuid\0".encode_utf16().collect();
    let mut buf = [0u16; 128];
    let mut byte_len = (buf.len() * std::mem::size_of::<u16>()) as u32;

    let status = unsafe {
        RegGetValueW(
            HKEY_LOCAL_MACHINE,
            sub_key.as_ptr(),
            value_name.as_ptr(),
            RRF_RT_REG_SZ | RRF_SUBKEY_WOW6464KEY,
            std::ptr::null_mut(),
            buf.as_mut_ptr() as *mut c_void,
            &mut byte_len,
        )
    };
    if status != 0 || byte_len == 0 {
        return None;
    }

    let u16_len = (byte_len as usize) / std::mem::size_of::<u16>();
    let slice = &buf[..u16_len.min(buf.len())];
    let trimmed_len = slice.iter().position(|&c| c == 0).unwrap_or(slice.len());
    let guid = String::from_utf16_lossy(&slice[..trimmed_len]).trim().to_string();
    if guid.len() >= 8 {
        Some(guid)
    } else {
        None
    }
}

#[cfg(not(target_os = "windows"))]
fn read_windows_machine_guid() -> Option<String> {
    None
}

pub fn resolve_persistent_anon_id() -> Option<String> {
    read_windows_machine_guid().map(|guid| derive_anon_id_from_machine_guid(&guid))
}

pub fn generate_random_anon_id() -> String {
    use std::collections::hash_map::RandomState;
    use std::hash::{BuildHasher, Hasher};
    use std::time::{SystemTime, UNIX_EPOCH};

    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let pid = std::process::id();
    let mut h1 = RandomState::new().build_hasher();
    h1.write_u128(nanos);
    h1.write_u32(pid);
    let v1 = h1.finish();
    let mut h2 = RandomState::new().build_hasher();
    h2.write_u64(v1 ^ 0x9E37_79B9_7F4A_7C15);
    h2.write_u128(nanos.rotate_left(17));
    let v2 = h2.finish();
    format!("md_{:06x}{:06x}", v1 & 0xFF_FFFF, v2 & 0xFF_FFFF)
}

pub fn generate_anon_id() -> String {
    resolve_persistent_anon_id().unwrap_or_else(generate_random_anon_id)
}

fn default_overlay_anchor() -> String {
    "top-right".to_string()
}

fn default_overlay_opacity() -> f64 {
    0.88
}

fn default_overlay_scale() -> f64 {
    1.0
}

fn default_overlay_bg_color() -> String {
    "#0E0E11".to_string()
}

fn default_overlay_text_color() -> String {
    "#F4F4F6".to_string()
}

fn default_overlay_frame_width() -> u32 {
    280
}

fn default_overlay_frame_height() -> u32 {
    124
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverlayTileLayout {
    pub id: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default)]
    pub x: f64,
    #[serde(default)]
    pub y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverlayConfig {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_true")]
    pub locked: bool,
    #[serde(default = "default_true")]
    pub auto_arrange: bool,
    #[serde(default)]
    pub monitor_index: usize,
    #[serde(default = "default_overlay_anchor")]
    pub anchor: String,
    #[serde(default)]
    pub pos_x: f64,
    #[serde(default)]
    pub pos_y: f64,
    #[serde(default = "default_overlay_opacity")]
    pub opacity: f64,
    #[serde(default = "default_overlay_scale")]
    pub scale: f64,
    #[serde(default = "default_overlay_bg_color")]
    pub bg_color: String,
    #[serde(default = "default_true")]
    pub show_background: bool,
    #[serde(default = "default_overlay_text_color")]
    pub text_color: String,
    #[serde(default = "default_true")]
    pub show_border: bool,
    #[serde(default = "default_overlay_frame_width")]
    pub frame_width: u32,
    #[serde(default = "default_overlay_frame_height")]
    pub frame_height: u32,
    #[serde(default)]
    pub tiles: Vec<OverlayTileLayout>,
}

impl Default for OverlayConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            locked: true,
            auto_arrange: true,
            monitor_index: 0,
            anchor: default_overlay_anchor(),
            pos_x: 100.0,
            pos_y: 0.0,
            opacity: default_overlay_opacity(),
            scale: default_overlay_scale(),
            bg_color: default_overlay_bg_color(),
            show_background: true,
            text_color: default_overlay_text_color(),
            show_border: true,
            frame_width: default_overlay_frame_width(),
            frame_height: default_overlay_frame_height(),
            tiles: vec![
                OverlayTileLayout { id: "battery".to_string(), enabled: true, x: 8.0, y: 8.0 },
                OverlayTileLayout { id: "dpi".to_string(), enabled: true, x: 144.0, y: 8.0 },
                OverlayTileLayout { id: "polling".to_string(), enabled: true, x: 8.0, y: 46.0 },
                OverlayTileLayout { id: "mode".to_string(), enabled: true, x: 144.0, y: 46.0 },
                OverlayTileLayout { id: "profile".to_string(), enabled: true, x: 8.0, y: 84.0 },
                OverlayTileLayout { id: "connection".to_string(), enabled: true, x: 144.0, y: 84.0 },
            ],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    pub index: usize,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub is_primary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateInfo {
    pub available: bool,
    pub current_version: String,
    pub latest_version: Option<String>,
    pub update_available: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub release_notes: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub download_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub checked_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DpiStage {
    pub id: u8,
    pub x: u16,
    pub y: u16,
    pub color: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PerformanceConfig {
    pub polling_rate_wireless: u16,
    pub polling_rate_wired: u16,
    pub lod: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub precise_lod_mode: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub button_combinations: Option<bool>,
    pub debounce_ms: u8,
    pub angle_tune_deg: i8,
    pub sleep_time: String,
    pub hyper_mode: bool,
    pub fps20k: bool,
    pub motion_sync: bool,
    pub angle_snap: bool,
    pub ripple_control: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct KeyModifiers {
    pub ctrl: bool,
    pub shift: bool,
    pub alt: bool,
    pub win: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ButtonAssignment {
    pub category: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mouse_func: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub x_click_count: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub x_click_interval_ms: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub keyboard_modifiers: Option<KeyModifiers>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub keyboard_key: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub media_func: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub short_cut_func: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dpi_op: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dpi_lock_value: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub macro_slot_id: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub macro_exec_mode: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub macro_repeat_count: Option<u8>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ButtonsConfig {
    pub main: HashMap<String, ButtonAssignment>,
    #[serde(rename = "btnDPI")]
    pub btn_dpi: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileConfig {
    pub id: u8,
    pub name: String,
    pub active_stage_index: usize,
    pub stage_count: u8,
    pub xy_independent: bool,
    pub stages: Vec<DpiStage>,
    pub performance: PerformanceConfig,
    pub buttons: ButtonsConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MacroEvent {
    pub id: String,
    #[serde(rename = "type")]
    pub event_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub delay_ms: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub key_or_button: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub action: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MacroSlot {
    pub slot_id: u16,
    pub name: String,
    pub created: bool,
    pub delay_mode: String,
    pub custom_sub_mode: String,
    pub custom_fixed_delay_ms: u32,
    pub events: Vec<MacroEvent>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceSettings {
    pub low_battery_notify: bool,
    pub low_battery_threshold: u8,
    #[serde(default = "default_true")]
    pub full_battery_notify: bool,
    pub tray_resident_mode: bool,
    #[serde(default = "default_true")]
    pub tray_battery_icon: bool,
    #[serde(default = "default_true")]
    pub taskbar_show_battery: bool,
    #[serde(default = "default_true")]
    pub taskbar_show_dpi: bool,
    #[serde(default = "default_true")]
    pub taskbar_show_polling: bool,
    #[serde(default)]
    pub taskbar_click_through: bool,
    #[serde(default = "default_true")]
    pub osd_enabled: bool,
    #[serde(default = "default_true")]
    pub auto_start: bool,
    #[serde(default = "default_auto_start_mode")]
    pub auto_start_mode: String,
    #[serde(default)]
    pub charge_target_enabled: bool,
    #[serde(default = "default_charge_target_pct")]
    pub charge_target_pct: u8,
    #[serde(default = "default_true", rename = "updateNotify", alias = "updateNotifyEnabled")]
    pub update_notify_enabled: bool,
    #[serde(default = "default_true")]
    pub support_desktop_notify: bool,
    #[serde(default = "default_true")]
    pub telemetry_opt_in: bool,
    #[serde(default = "generate_anon_id")]
    pub anon_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub previous_anon_id: Option<String>,
    #[serde(default)]
    pub anon_id_custom: bool,
    #[serde(default = "default_language")]
    pub language: String,
    #[serde(default = "default_startup_behavior")]
    pub startup_behavior: String,
    #[serde(default)]
    pub collection_gray_offline: bool,
    #[serde(default)]
    pub collection_hide_offline: bool,
    #[serde(default)]
    pub collection_gallery_mode: bool,
    #[serde(default)]
    pub overlay: Option<OverlayConfig>,
    pub mouse_fw_version: String,
    pub dongle_fw_version: String,
}

impl Default for DeviceSettings {
    fn default() -> Self {
        Self {
            low_battery_notify: true,
            low_battery_threshold: 20,
            full_battery_notify: true,
            tray_resident_mode: true,
            tray_battery_icon: true,
            taskbar_show_battery: true,
            taskbar_show_dpi: true,
            taskbar_show_polling: true,
            taskbar_click_through: false,
            osd_enabled: true,
            auto_start: true,
            auto_start_mode: default_auto_start_mode(),
            charge_target_enabled: false,
            charge_target_pct: default_charge_target_pct(),
            update_notify_enabled: true,
            support_desktop_notify: true,
            telemetry_opt_in: true,
            anon_id: generate_anon_id(),
            previous_anon_id: None,
            anon_id_custom: false,
            language: default_language(),
            startup_behavior: default_startup_behavior(),
            collection_gray_offline: false,
            collection_hide_offline: false,
            collection_gallery_mode: false,
            overlay: Some(OverlayConfig::default()),
            mouse_fw_version: "0.0.0.0".to_string(),
            dongle_fw_version: "0.0.0.0".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MouseTelemetry {
    pub device_name: String,
    #[serde(default)]
    pub device_kind: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub edition_label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub vid: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pid: Option<u16>,
    pub connection_mode: ConnectionMode,
    pub dongle_connected: bool,
    pub wired_connected: bool,
    #[serde(default)]
    pub bluetooth_connected: bool,
    pub battery_percent: u8,
    pub is_charging: bool,
    #[serde(default)]
    pub virtual_battery_percent: Option<f64>,
    #[serde(default)]
    pub remaining_hours: Option<f64>,
    #[serde(default)]
    pub remaining_hours_active: Option<f64>,
    #[serde(default)]
    pub current_draw_ma: Option<f64>,
    #[serde(default)]
    pub sensor_power_state: Option<String>,
    #[serde(default)]
    pub estimated_capacity_mah: Option<f64>,
    #[serde(default)]
    pub equivalent_cycles: Option<f64>,
    #[serde(default)]
    pub bms_confidence: Option<String>,
    #[serde(default)]
    pub today_usage_seconds: Option<u64>,
    #[serde(default)]
    pub today_battery_drain_pct: Option<f64>,
    #[serde(default)]
    pub estimated_charge_minutes: Option<u32>,
    #[serde(default)]
    pub estimated_charge_minutes_to_target: Option<u32>,
    #[serde(default)]
    pub charge_status: Option<String>,
    #[serde(default)]
    pub charge_pause_reason: Option<String>,
    #[serde(default)]
    pub charge_confidence_pct: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MouseHubState {
    #[serde(default)]
    pub device_spec: Option<crate::mouse_specs::MouseSpec>,
    pub telemetry: MouseTelemetry,
    pub active_profile_id: u8,
    pub profiles: HashMap<u8, ProfileConfig>,
    pub macros: Vec<MacroSlot>,
    pub settings: DeviceSettings,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionDeviceEntry {
    pub device_kind: String,
    pub display_name: String,
    pub brand: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub eid: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub custom_image_path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub preset_image_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub preset_label: Option<String>,
    #[serde(default)]
    pub is_favorite: bool,
    #[serde(default)]
    pub added_at: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_connected_at: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_battery_percent: Option<u8>,
    #[serde(default)]
    pub last_is_charging: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_connection_mode: Option<ConnectionMode>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionPersistedState {
    #[serde(default)]
    pub devices: Vec<CollectionDeviceEntry>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub active_device_kind: Option<String>,
    #[serde(default)]
    pub in_collection_view: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionDeviceView {
    pub device_kind: String,
    pub display_name: String,
    pub brand: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub eid: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub edition_label: Option<String>,
    #[serde(default)]
    pub edition_locked_by_hardware: bool,
    pub image_url: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub preset_image_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub custom_image_data_url: Option<String>,
    pub has_custom_image: bool,
    pub is_favorite: bool,
    pub is_active: bool,
    pub online: bool,
    pub dongle_connected: bool,
    pub wired_connected: bool,
    #[serde(default)]
    pub bluetooth_connected: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub connection_mode: Option<ConnectionMode>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battery_percent: Option<u8>,
    pub is_charging: bool,
    pub sensor: String,
    pub max_polling_hz_wireless: u16,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_connected_at: Option<u64>,
    pub spec: crate::mouse_specs::MouseSpec,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SupportedDeviceCatalogItem {
    pub device_kind: String,
    pub display_name: String,
    pub brand: String,
    pub sensor: String,
    pub max_polling_hz_wireless: u16,
    pub image_url: String,
    pub spec: crate::mouse_specs::MouseSpec,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedUnregisteredDevice {
    pub device_kind: String,
    pub display_name: String,
    pub brand: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub eid: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub edition_label: Option<String>,
    pub image_url: String,
    pub connection_mode: ConnectionMode,
    pub dongle_connected: bool,
    pub wired_connected: bool,
    pub bluetooth_connected: bool,
    pub spec: crate::mouse_specs::MouseSpec,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionSnapshot {
    pub devices: Vec<CollectionDeviceView>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub active_device_kind: Option<String>,
    pub in_collection_view: bool,
    pub catalog: Vec<SupportedDeviceCatalogItem>,
}

pub fn sleep_sec_to_label(sec: u16) -> String {
    match sec {
        0 | 65280 | 65535 => "Off",
        10 => "10s",
        30 => "30s",
        60 => "1min",
        300 => "5min",
        600 => "10min",
        900 => "15min",
        1200 => "20min",
        1500 => "25min",
        1800 => "30min",
        _ => "1min",
    }
    .to_string()
}

pub fn sleep_label_to_sec(label: &str) -> u16 {
    match label {
        "Off" => 65535,
        "10s" => 10,
        "30s" => 30,
        "1min" => 60,
        "5min" => 300,
        "10min" => 600,
        "15min" => 900,
        "20min" => 1200,
        "25min" => 1500,
        "30min" => 1800,
        _ => 60,
    }
}

pub fn button_key_to_hw_id(key: &str) -> Option<u8> {
    match key {
        "btnLeft" => Some(1),
        "btnRight" => Some(2),
        "btnMiddle" => Some(3),
        "btnBack" => Some(4),
        "btnForward" => Some(5),
        "btnDPI" => Some(20),
        _ => None,
    }
}

pub fn encode_button_assignment(b: &ButtonAssignment) -> (u8, Vec<u8>) {
    match b.category.as_str() {
        "Disable" => (0, vec![]),
        "Mouse" => {
            let code = match b.mouse_func.as_deref() {
                Some("LeftClick") => 1,
                Some("RightClick") => 2,
                Some("MiddleClick") => 3,
                Some("Back") => 4,
                Some("Forward") => 5,
                Some("ScrollUp") => 16,
                Some("ScrollDown") => 17,
                _ => 1,
            };
            (1, vec![code])
        }
        "XClick" => {
            let count = b.x_click_count.unwrap_or(3).clamp(1, 99);
            let interval = b.x_click_interval_ms.unwrap_or(50).max(10);
            (
                2,
                vec![
                    1,
                    1,
                    count,
                    (interval >> 8) as u8,
                    (interval & 0xFF) as u8,
                ],
            )
        }
        "Keyboard" => {
            let mods = b.keyboard_modifiers.as_ref();
            let mut mod_byte = 0u8;
            if let Some(m) = mods {
                if m.ctrl { mod_byte |= 1; }
                if m.shift { mod_byte |= 2; }
                if m.alt { mod_byte |= 4; }
                if m.win { mod_byte |= 8; }
            }
            let key_code = key_name_to_hid_usage(b.keyboard_key.as_deref().unwrap_or("E"));
            (4, vec![mod_byte, key_code])
        }
        "Media" => {
            let usage: u16 = match b.media_func.as_deref() {
                Some("PlayPause") => 205,
                Some("Stop") => 183,
                Some("NextTrack") => 181,
                Some("PrevTrack") => 182,
                Some("VolumeUp") => 233,
                Some("VolumeDown") => 234,
                Some("Mute") => 226,
                _ => 205,
            };
            (5, vec![(usage >> 8) as u8, (usage & 0xFF) as u8])
        }
        "ShortCut" => {
            let usage: u16 = match b.short_cut_func.as_deref() {
                Some("Calculator") => 402,
                Some("MyComputer") => 404,
                Some("Browser") => 406,
                Some("Mail") => 394,
                Some("Search") => 547,
                Some("ShowDesktop") => 551,
                _ => 402,
            };
            (5, vec![(usage >> 8) as u8, (usage & 0xFF) as u8])
        }
        "DPI" => match b.dpi_op.as_deref() {
            Some("DPIUp") => (7, vec![1]),
            Some("DPIDown") => (7, vec![2]),
            Some("DPILock") => {
                let dpi = b.dpi_lock_value.unwrap_or(800).clamp(50, 50000);
                let hi = (dpi >> 8) as u8;
                let lo = (dpi & 0xFF) as u8;
                (7, vec![5, hi, lo, hi, lo])
            }
            _ => (7, vec![6]),
        },
        "Macro" => {
            let slot = b.macro_slot_id.unwrap_or(1).clamp(1, 30);
            let hi = (slot >> 8) as u8;
            let lo = (slot & 0xFF) as u8;
            match b.macro_exec_mode.as_deref() {
                Some("Hold") => (17, vec![hi, lo]),
                Some("Toggle") => (18, vec![hi, lo]),
                _ => {
                    let count = b.macro_repeat_count.unwrap_or(1).clamp(1, 99);
                    (16, vec![hi, lo, count])
                }
            }
        }
        _ => (0, vec![]),
    }
}

pub fn decode_button_assignment(func_type: u8, data: &[u8]) -> ButtonAssignment {
    let mut base = ButtonAssignment {
        category: "Mouse".to_string(),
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

    match func_type {
        0 => base.category = "Disable".to_string(),
        1 => {
            base.category = "Mouse".to_string();
            let code = data.first().copied().unwrap_or(1);
            base.mouse_func = Some(
                match code {
                    1 => "LeftClick",
                    2 => "RightClick",
                    3 => "MiddleClick",
                    4 => "Back",
                    5 => "Forward",
                    16 => "ScrollUp",
                    17 => "ScrollDown",
                    _ => "LeftClick",
                }
                .to_string(),
            );
        }
        2 => {
            base.category = "XClick".to_string();
            base.x_click_count = Some(data.get(2).copied().unwrap_or(3).clamp(1, 99));
            let interval = if data.len() >= 5 {
                ((data[3] as u16) << 8) | (data[4] as u16)
            } else {
                50
            };
            base.x_click_interval_ms = Some(interval.max(10));
        }
        4 => {
            base.category = "Keyboard".to_string();
            let mods = data.first().copied().unwrap_or(0);
            let key = data.get(1).copied().unwrap_or(0x08);
            base.keyboard_modifiers = Some(KeyModifiers {
                ctrl: (mods & 1) != 0,
                shift: (mods & 2) != 0,
                alt: (mods & 4) != 0,
                win: (mods & 8) != 0,
            });
            base.keyboard_key = Some(hid_usage_to_key_name(key));
        }
        5 => {
            let usage = if data.len() >= 2 {
                ((data[0] as u16) << 8) | (data[1] as u16)
            } else {
                205
            };
            match usage {
                402 | 404 | 406 | 394 | 547 | 551 => {
                    base.category = "ShortCut".to_string();
                    base.short_cut_func = Some(
                        match usage {
                            402 => "Calculator",
                            404 => "MyComputer",
                            406 => "Browser",
                            394 => "Mail",
                            547 => "Search",
                            551 => "ShowDesktop",
                            _ => "Calculator",
                        }
                        .to_string(),
                    );
                }
                _ => {
                    base.category = "Media".to_string();
                    base.media_func = Some(
                        match usage {
                            205 => "PlayPause",
                            183 => "Stop",
                            181 => "NextTrack",
                            182 => "PrevTrack",
                            233 => "VolumeUp",
                            234 => "VolumeDown",
                            226 => "Mute",
                            _ => "PlayPause",
                        }
                        .to_string(),
                    );
                }
            }
        }
        7 => {
            base.category = "DPI".to_string();
            let sub = data.first().copied().unwrap_or(6);
            match sub {
                1 => base.dpi_op = Some("DPIUp".to_string()),
                2 => base.dpi_op = Some("DPIDown".to_string()),
                5 => {
                    base.dpi_op = Some("DPILock".to_string());
                    let dpi = if data.len() >= 3 {
                        ((data[1] as u16) << 8) | (data[2] as u16)
                    } else {
                        800
                    };
                    base.dpi_lock_value = Some(dpi.clamp(50, 50000));
                }
                _ => base.dpi_op = Some("DPILoop".to_string()),
            }
        }
        16 | 17 | 18 => {
            base.category = "Macro".to_string();
            let slot = if data.len() >= 2 {
                ((data[0] as u16) << 8) | (data[1] as u16)
            } else {
                1
            };
            base.macro_slot_id = Some(slot.clamp(1, 30));
            base.macro_exec_mode = Some(
                match func_type {
                    17 => "Hold",
                    18 => "Toggle",
                    _ => "Count",
                }
                .to_string(),
            );
            if func_type == 16 {
                base.macro_repeat_count = Some(data.get(2).copied().unwrap_or(1).clamp(1, 99));
            }
        }
        _ => {
            base.category = "Mouse".to_string();
            base.mouse_func = Some("LeftClick".to_string());
        }
    }

    base
}

pub fn encode_bottom_dpi_btn(func: &str) -> (u8, Vec<u8>) {
    match func {
        "LOD" => (14, vec![3]),
        "PollingRate" => (13, vec![3]),
        "GameMode" => (20, vec![0]),
        _ => (7, vec![6]),
    }
}

pub fn decode_bottom_dpi_btn(func_type: u8) -> String {
    match func_type {
        14 => "LOD",
        13 => "PollingRate",
        20 => "GameMode",
        _ => "DPILoop",
    }
    .to_string()
}

pub fn encode_macro_events(events: &[MacroEvent]) -> Vec<u8> {
    let mut out = Vec::with_capacity(events.len() * 4);
    let mut mouse_mask: u8 = 0;

    for ev in events {
        match ev.event_type.as_str() {
            "Delay" => {
                let ms = ev.delay_ms.unwrap_or(10).max(1);
                if ms <= 0xFF {
                    out.push(32);
                    out.push(ms as u8);
                } else if ms <= 0xFFFF {
                    out.push(33);
                    out.push((ms >> 8) as u8);
                    out.push((ms & 0xFF) as u8);
                } else if ms <= 0xFF_FFFF {
                    out.push(34);
                    out.push((ms >> 16) as u8);
                    out.push((ms >> 8) as u8);
                    out.push((ms & 0xFF) as u8);
                } else {
                    out.push(35);
                    out.extend_from_slice(&ms.to_be_bytes());
                }
            }
            "MouseKey" => {
                let btn = ev.key_or_button.as_deref().unwrap_or("LeftClick");
                if btn == "ScrollUp" || btn == "ScrollDown" {
                    out.push(16);
                    out.push(if btn == "ScrollDown" { 255 } else { 1 });
                } else {
                    let bit: u8 = match btn {
                        "LeftClick" => 1,
                        "RightClick" => 2,
                        "MiddleClick" => 4,
                        "Back" => 8,
                        "Forward" => 16,
                        _ => 1,
                    };
                    match ev.action.as_deref() {
                        Some("Down") => {
                            mouse_mask |= bit;
                            out.push(1);
                            out.push(mouse_mask);
                        }
                        Some("Up") => {
                            mouse_mask &= !bit;
                            out.push(1);
                            out.push(mouse_mask);
                        }
                        _ => {
                            mouse_mask |= bit;
                            out.push(1);
                            out.push(mouse_mask);
                            out.push(32);
                            out.push(10);
                            mouse_mask &= !bit;
                            out.push(1);
                            out.push(mouse_mask);
                        }
                    }
                }
            }
            "KeyboardKey" => {
                let key_name = ev.key_or_button.as_deref().unwrap_or("A");
                if let Some(mod_bit) = modifier_name_to_bit(key_name) {
                    match ev.action.as_deref() {
                        Some("Down") => {
                            out.push(9);
                            out.push(mod_bit);
                        }
                        Some("Up") => {
                            out.push(10);
                            out.push(mod_bit);
                        }
                        _ => {
                            out.push(9);
                            out.push(mod_bit);
                            out.push(32);
                            out.push(10);
                            out.push(10);
                            out.push(mod_bit);
                        }
                    }
                } else {
                    let usage = key_name_to_hid_usage(key_name);
                    match ev.action.as_deref() {
                        Some("Down") => {
                            out.push(2);
                            out.push(usage);
                        }
                        Some("Up") => {
                            out.push(3);
                            out.push(usage);
                        }
                        _ => {
                            out.push(2);
                            out.push(usage);
                            out.push(32);
                            out.push(10);
                            out.push(3);
                            out.push(usage);
                        }
                    }
                }
            }
            _ => {}
        }
    }

    out
}

fn modifier_name_to_bit(name: &str) -> Option<u8> {
    match name.to_ascii_lowercase().as_str() {
        "ctrl" | "lctrl" | "control" => Some(1),
        "shift" | "lshift" => Some(2),
        "alt" | "lalt" => Some(4),
        "win" | "lwin" | "meta" => Some(8),
        "rctrl" => Some(16),
        "rshift" => Some(32),
        "ralt" => Some(64),
        "rwin" => Some(128),
        _ => None,
    }
}

pub fn key_name_to_hid_usage(name: &str) -> u8 {
    let upper = name.trim().to_ascii_uppercase();
    if upper.len() == 1 {
        let ch = upper.as_bytes()[0];
        if ch.is_ascii_uppercase() {
            return 0x04 + (ch - b'A');
        }
        if ch.is_ascii_digit() {
            return if ch == b'0' { 0x27 } else { 0x1E + (ch - b'1') };
        }
    }
    match upper.as_str() {
        "ENTER" | "RETURN" => 0x28,
        "ESC" | "ESCAPE" => 0x29,
        "BACKSPACE" | "BS" => 0x2A,
        "TAB" => 0x2B,
        "SPACE" | " " => 0x2C,
        "MINUS" | "-" => 0x2D,
        "EQUAL" | "=" => 0x2E,
        "[" | "BRACKETLEFT" => 0x2F,
        "]" | "BRACKETRIGHT" => 0x30,
        "\\" | "BACKSLASH" => 0x31,
        ";" | "SEMICOLON" => 0x33,
        "'" | "QUOTE" => 0x34,
        "`" | "BACKQUOTE" => 0x35,
        "," | "COMMA" => 0x36,
        "." | "PERIOD" => 0x37,
        "/" | "SLASH" => 0x38,
        "CAPSLOCK" => 0x39,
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
        "INSERT" => 0x49,
        "HOME" => 0x4A,
        "PAGEUP" => 0x4B,
        "DELETE" => 0x4C,
        "END" => 0x4D,
        "PAGEDOWN" => 0x4E,
        "RIGHT" | "ARROWRIGHT" => 0x4F,
        "LEFT" | "ARROWLEFT" => 0x50,
        "DOWN" | "ARROWDOWN" => 0x51,
        "UP" | "ARROWUP" => 0x52,
        _ => 0x08,
    }
}

pub fn hid_usage_to_key_name(usage: u8) -> String {
    match usage {
        0x04..=0x1D => ((b'A' + (usage - 0x04)) as char).to_string(),
        0x1E..=0x26 => ((b'1' + (usage - 0x1E)) as char).to_string(),
        0x27 => "0".to_string(),
        0x28 => "Enter".to_string(),
        0x29 => "Esc".to_string(),
        0x2A => "Backspace".to_string(),
        0x2B => "Tab".to_string(),
        0x2C => "Space".to_string(),
        0x2D => "-".to_string(),
        0x2E => "=".to_string(),
        0x2F => "[".to_string(),
        0x30 => "]".to_string(),
        0x31 => "\\".to_string(),
        0x33 => ";".to_string(),
        0x34 => "'".to_string(),
        0x35 => "`".to_string(),
        0x36 => ",".to_string(),
        0x37 => ".".to_string(),
        0x38 => "/".to_string(),
        0x39 => "CapsLock".to_string(),
        0x3A..=0x45 => format!("F{}", usage - 0x39 + 1),
        0x49 => "Insert".to_string(),
        0x4A => "Home".to_string(),
        0x4B => "PageUp".to_string(),
        0x4C => "Delete".to_string(),
        0x4D => "End".to_string(),
        0x4E => "PageDown".to_string(),
        0x4F => "Right".to_string(),
        0x50 => "Left".to_string(),
        0x51 => "Down".to_string(),
        0x52 => "Up".to_string(),
        _ => "E".to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn derive_anon_id_is_deterministic_and_normalized() {
        let a = derive_anon_id_from_machine_guid("ABCDEF12-3456-7890-ABCD-EF1234567890");
        let b = derive_anon_id_from_machine_guid("  abcdef12-3456-7890-abcd-ef1234567890 \r\n");
        let c = derive_anon_id_from_machine_guid("00000000-0000-0000-0000-000000000000");
        assert_eq!(a, b);
        assert_ne!(a, c);
        assert!(a.starts_with("md_"));
        assert_eq!(a.len(), 15);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn windows_persistent_anon_id_is_stable() {
        let first = resolve_persistent_anon_id().expect("Windows MachineGuid should be readable");
        let second = resolve_persistent_anon_id().expect("Windows MachineGuid should be readable");
        assert_eq!(first, second);
        assert!(first.starts_with("md_"));
        assert_eq!(first.len(), 15);
    }

    #[test]
    fn sleep_time_labels_and_seconds_roundtrip() {
        for (sec, label) in [
            (10, "10s"),
            (30, "30s"),
            (60, "1min"),
            (300, "5min"),
            (600, "10min"),
            (900, "15min"),
            (1200, "20min"),
            (1500, "25min"),
            (1800, "30min"),
            (65535, "Off"),
        ] {
            assert_eq!(sleep_sec_to_label(sec), label);
            assert_eq!(sleep_label_to_sec(label), sec);
        }
        assert_eq!(sleep_sec_to_label(0), "Off");
        assert_eq!(sleep_sec_to_label(65280), "Off");
    }
}
