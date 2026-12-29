//! Per-mouse hardware & battery specification registry (`MouseSpec` v4).
//!
//! Each supported mouse has a standalone spec JSON in the GitHub repository (`specs/<device_kind>.json`).
//! At runtime, MOUSE DECK fetches ONLY the spec for the currently connected mouse in the background,
//! caches it under `<app_data_dir>/specs/<device_kind>.json`, and falls back seamlessly to the
//! built-in baseline embedded from `specs/<device_kind>.json` when offline.

use serde::{Deserialize, Deserializer, Serialize};

fn null_to_default<'de, D, T>(deserializer: D) -> Result<T, D::Error>
where
    T: Default + Deserialize<'de>,
    D: Deserializer<'de>,
{
    Ok(Option::<T>::deserialize(deserializer)?.unwrap_or_default())
}
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, OnceLock};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const GITHUB_SPEC_BASE_URL: &str =
    "https://raw.githubusercontent.com/tttdattt/mouse-deck/main/specs";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DimensionsMm {
    pub length: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct UsbPids {
    #[serde(default)]
    pub wired: Vec<String>,
    #[serde(default)]
    pub wireless: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MouseSpec {
    #[serde(default = "default_schema_version")]
    pub schema_version: u32,
    pub device_kind: String,
    #[serde(default)]
    pub brand: Option<String>,
    pub display_name: String,
    #[serde(default)]
    pub short_display_name: Option<String>,
    #[serde(default)]
    pub wireless_receiver_label: Option<String>,
    #[serde(default)]
    pub wired_label: Option<String>,
    #[serde(default)]
    pub image_url: Option<String>,
    pub vendor_id: String,
    #[serde(default = "default_support_level")]
    pub support_level: String,
    #[serde(default = "default_protocol")]
    pub protocol: String,
    #[serde(default)]
    pub usb_pids: UsbPids,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub usb_product_name_hints: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub compx_cid: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub compx_mid: Option<u8>,
    #[serde(default, deserialize_with = "null_to_default")]
    pub sensor: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mcu: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_ips: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_accel_g: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub main_switch: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub side_switch: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub encoder: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub weight_grams: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub weight_label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dimensions_mm: Option<DimensionsMm>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shape: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size_class: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shell_material: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub coating: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub feet: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub button_count: Option<u8>,
    #[serde(default)]
    pub connectivity: Vec<String>,
    #[serde(default)]
    pub supports_bluetooth: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bluetooth_version: Option<String>,
    #[serde(default)]
    pub bluetooth_device_names: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub included_dongle: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cable: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub release_year: Option<u16>,
    #[serde(default, skip_serializing_if = "HashMap::is_empty")]
    pub editions: HashMap<String, String>,
    #[serde(default, deserialize_with = "null_to_default")]
    pub battery_capacity_mah: u32,
    #[serde(default = "default_bms_calibration_tier")]
    pub bms_calibration_tier: String,
    #[serde(default, rename = "officialMaxHours1000Hz", deserialize_with = "null_to_default")]
    pub official_max_hours_1000hz: f64,
    #[serde(default, rename = "communityMaxHours1000Hz", deserialize_with = "null_to_default")]
    pub community_max_hours_1000hz: f64,
    #[serde(default, deserialize_with = "null_to_default")]
    pub max_hours_at_100_pct: f64,
    #[serde(default)]
    pub hours_by_hz: HashMap<String, f64>,
    #[serde(default)]
    pub typical_full_charge_minutes: Option<u16>,
    #[serde(default, deserialize_with = "null_to_default")]
    pub max_polling_hz_wireless: u16,
    #[serde(default, deserialize_with = "null_to_default")]
    pub max_polling_hz_wired: u16,
    #[serde(default = "default_wireless_rates")]
    pub wireless_polling_rates: Vec<u16>,
    #[serde(default = "default_wired_rates")]
    pub wired_polling_rates: Vec<u16>,
    #[serde(default = "default_min_dpi")]
    pub min_dpi: u32,
    pub max_dpi: u32,
    #[serde(default = "default_dpi_step")]
    pub dpi_step: u32,
    #[serde(default = "default_max_dpi_stages")]
    pub max_dpi_stages: u8,
    #[serde(default = "default_true")]
    pub supports_xy_independent: bool,
    #[serde(default)]
    pub supports_hyper_mode: bool,
    #[serde(default)]
    pub supports_20k_fps: bool,
    #[serde(default)]
    pub supports_lod: bool,
    #[serde(default = "default_lod_options")]
    pub lod_options: Vec<String>,
    #[serde(default)]
    pub supports_precise_lod: bool,
    #[serde(default)]
    pub precise_lod_options: Vec<String>,
    #[serde(default)]
    pub supports_button_combinations: bool,
    #[serde(default = "default_debounce_min_ms")]
    pub debounce_min_ms: u8,
    #[serde(default = "default_debounce_max_ms")]
    pub debounce_max_ms: u8,
    #[serde(default = "default_debounce_step_ms")]
    pub debounce_step_ms: u8,
    #[serde(default = "default_sleep_time_options")]
    pub sleep_time_options: Vec<String>,
    #[serde(default = "default_true")]
    pub supports_ripple_control: bool,
    #[serde(default = "default_true")]
    pub supports_angle_snap: bool,
    #[serde(default)]
    pub supports_motion_sync: bool,
    #[serde(default)]
    pub supports_angle_tune: bool,
    #[serde(default)]
    pub supports_bottom_dpi_switch: bool,
    #[serde(default)]
    pub bottom_dpi_mode: Option<String>,
    #[serde(default)]
    pub bottom_dpi_options: Vec<String>,
    #[serde(default = "default_assignable_categories")]
    pub assignable_categories: Vec<String>,
    #[serde(default)]
    pub supports_onboard_macros: bool,
    #[serde(default)]
    pub onboard_macro_slots: u8,
    #[serde(default = "default_profile_count")]
    pub profile_count: u8,
    #[serde(default)]
    pub supports_soh: bool,
    #[serde(default)]
    pub has_charging_dock: bool,
    #[serde(default)]
    pub wireless_only: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shared_wireless_receiver: Option<bool>,
    #[serde(default)]
    pub hot_swap_battery: bool,
    #[serde(default, deserialize_with = "null_to_default")]
    pub calibration_source: String,
    #[serde(default, deserialize_with = "null_to_default")]
    pub notes: String,
}

fn default_schema_version() -> u32 {
    4
}

fn default_support_level() -> String {
    "detect_only".to_string()
}

fn default_protocol() -> String {
    "driverless".to_string()
}

fn default_bms_calibration_tier() -> String {
    "spec_baseline".to_string()
}

fn default_wireless_rates() -> Vec<u16> {
    vec![125, 250, 500, 1000]
}

fn default_wired_rates() -> Vec<u16> {
    vec![125, 250, 500, 1000]
}

fn default_min_dpi() -> u32 {
    50
}

fn default_dpi_step() -> u32 {
    50
}

fn default_max_dpi_stages() -> u8 {
    5
}

fn default_true() -> bool {
    true
}

fn default_lod_options() -> Vec<String> {
    vec!["0.7mm".to_string(), "1mm".to_string(), "2mm".to_string()]
}

fn default_debounce_min_ms() -> u8 {
    0
}

fn default_debounce_max_ms() -> u8 {
    15
}

fn default_debounce_step_ms() -> u8 {
    1
}

fn default_sleep_time_options() -> Vec<String> {
    vec![
        "10s".to_string(),
        "30s".to_string(),
        "1min".to_string(),
        "5min".to_string(),
        "10min".to_string(),
        "30min".to_string(),
    ]
}

fn default_assignable_categories() -> Vec<String> {
    vec![
        "Mouse".to_string(),
        "XClick".to_string(),
        "Keyboard".to_string(),
        "Media".to_string(),
        "ShortCut".to_string(),
        "DPI".to_string(),
        "Macro".to_string(),
        "Disable".to_string(),
    ]
}

fn default_profile_count() -> u8 {
    3
}

static SPEC_CACHE: OnceLock<Mutex<HashMap<String, MouseSpec>>> = OnceLock::new();
static FETCH_ATTEMPTED: OnceLock<Mutex<HashMap<String, bool>>> = OnceLock::new();

fn cache_map() -> &'static Mutex<HashMap<String, MouseSpec>> {
    SPEC_CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn fetch_map() -> &'static Mutex<HashMap<String, bool>> {
    FETCH_ATTEMPTED.get_or_init(|| Mutex::new(HashMap::new()))
}

pub const ALL_SUPPORTED_DEVICE_KINDS: &[&str] = &[
    // LAMZU Aurora & Compx
    "lamzu-maya",
    "lamzu-maya-x",
    "lamzu-maya-x-v2",
    "lamzu-maya-s-v2",
    "lamzu-paro-aurora",
    "lamzu-inca",
    "lamzu-tachi",
    "lamzu-thorn-aurora",
    "lamzu-thorn-v2",
    "lamzu-atlantis-mini-aurora",
    "lamzu-orcus",
    "lamzu-mini-v2",
    "lamzu-atlantis-og-v2-pro",
    "lamzu-atlantis-mini-pro",
    "lamzu-thorn-4k",
    "lamzu-maya-4k",
    "lamzu-paro-crystal",
    "lamzu-atlantis-mini-champion",
    "lamzu-maya-crystal",
    "lamzu-atlantis-og-bk",
    "lamzu-atlantis-mini-bk",
    // WLMOUSE
    "wlmouse-beast-x",
    "wlmouse-beast-mini",
    "wlmouse-beast-max",
    "wlmouse-beast-x-pro",
    "wlmouse-beast-mini-pro",
    "wlmouse-beast-miao",
    "wlmouse-sword-x",
    "wlmouse-strider",
    "wlmouse-ying",
    "wlmouse-beast-g",
    "wlmouse-beast-x-v2",
    "wlmouse-huan",
    "wlmouse-huan-m",
    // Attack Shark (CompX Report-8 + Beken-OEM)
    "attack-shark-x11",
    "attack-shark-x11-se",
    "attack-shark-x11-pro-v2",
    "attack-shark-x11-ultra",
    "attack-shark-x1",
    "attack-shark-x3",
    "attack-shark-x3-pro",
    "attack-shark-x3-max",
    "attack-shark-x6",
    "attack-shark-x8-se",
    "attack-shark-x8-plus",
    "attack-shark-x8-pro",
    "attack-shark-x8-ultra",
    "attack-shark-x8-ultimate",
    "attack-shark-r1",
    "attack-shark-r2",
    "attack-shark-r3",
    "attack-shark-r5-ultra",
    "attack-shark-r5-turbo",
    "attack-shark-r6",
    "attack-shark-r11-ultra",
    "attack-shark-rs3-ultra",
    "attack-shark-rs6-ultra",
    "attack-shark-v2-air",
    "attack-shark-v3",
    "attack-shark-v3-pro",
    "attack-shark-v5",
    "attack-shark-v6",
    "attack-shark-v8",
    "attack-shark-f1",
    "attack-shark-f1-air",
    "attack-shark-g3",
    "attack-shark-g3-pro",
    "attack-shark-mega-b2",
    // Endgame Gear
    "egg-xm1",
    "egg-xm1-rgb",
    "egg-xm1r",
    "egg-xm2we",
    "egg-xm2-8k",
    "egg-xm2w-4k",
    "egg-xm2-8k-v2",
    "egg-xm2w-4k-v2",
    "egg-op1",
    "egg-op1-rgb",
    "egg-op1we",
    "egg-op1-8k",
    "egg-op1w-4k",
    "egg-op1-8k-v2",
    "egg-op1w-4k-v2",
    "egg-el1",
    // ATK GEAR
    "atk-f1-pro",
    "atk-f1-pro-max",
    "atk-f1-ultimate",
    "atk-f1-extreme",
    "atk-f1-v2-ultra-max",
    "atk-f1-v2-ultimate",
    "atk-f1-v2-extreme",
    "atk-f1-v3-ultimate-plus",
    "atk-f1-v3-ultimate-plus-frosted",
    "atk-f1-v3-extreme-plus",
    "atk-x1-se",
    "atk-x1-s",
    "atk-x1",
    "atk-x1-pro",
    "atk-x1-pro-max",
    "atk-x1-ultra",
    "atk-x1-ultimate",
    "atk-x1-v2-ultra-max",
    "atk-x1-v2-ultimate",
    "atk-x1-v2-ultimate-plus",
    "atk-x1-v2-extreme",
    "atk-x1-v2-extreme-plus",
    "atk-x1-v2-air-plus",
    "atk-a9-se",
    "atk-a9",
    "atk-a9-plus",
    "atk-a9-pro",
    "atk-a9-pro-max",
    "atk-a9-ultra",
    "atk-a9-ultra-max-2-0",
    "atk-a9-ultimate",
    "atk-a9-ultimate-plus",
    "atk-a9-ultimate-plus-mag",
    "atk-a9-air",
    "atk-a9-air-plus",
    "atk-a9-mini",
    "atk-a9-mini-plus",
    "atk-a9-nb-ultra",
    "atk-z1-pro",
    "atk-z1-pro-max",
    "atk-z1-ultra",
    "atk-z1-v2-ultimate",
    "atk-z1-v2-ultimate-plus",
    "atk-u2-plus",
    "atk-u2-pro",
    "atk-u2-pro-max",
    "atk-u2-ultra",
    "atk-u2-ultimate",
    "atk-u2-mini",
    "atk-u2-v2-ultimate",
    "atk-u2-v2-ultimate-plus",
    "atk-u2-v2-mini",
    "atk-u2-v2-mini-plus",
    "atk-y9-pro-max",
    "atk-y9-ultimate",
    "atk-duckbill",
    "atk-zero",
    "atk-zero-plus",
    "atk-zero-extreme",
    "atk-zero-extreme-plus",
    "atk-ghost-ultimate",
    "atk-ghost-ultimate-plus",
    "atk-ghost-extreme",
    "atk-ghost-extreme-plus",
    "atk-phantom-ultimate",
    "atk-fierce-x",
    // VXE
    "vxe-r1-s",
    "vxe-r1-n",
    "vxe-r1-se",
    "vxe-r1-se-plus",
    "vxe-r1",
    "vxe-r1-pro",
    "vxe-r1-pro-max",
    "vxe-mad-r",
    "vxe-mad-r-plus",
    "vxe-mad-r-major",
    "vxe-mad-r-major-plus",
    "vxe-v3",
    "vxe-v3-pro",
    "vxe-x3",
    "vxe-x3-pro",
    "vxe-x3-turbo",
    // HITSCAN
    "hitscan-hyperlight",
    "hitscan-hyperlight-x",
    "hitscan-hyperlight-n",
    // AIM1
    "aim1-shigure",
    "aim1-vela",
    // Ninjutso
    "ninjutso-origin-one-x",
    "ninjutso-katana",
    "ninjutso-katana-superlight",
    "ninjutso-sora",
    "ninjutso-sora-4k",
    "ninjutso-sora-v2",
    "ninjutso-sora-v2-8k",
    "ninjutso-vaxee-sora-4k",
    "ninjutso-ten",
    "ninjutso-ten-air",
    "ninjutso-sora-v3",
    "ninjutso-ten-air-pro",
    // Logitech G
    "logitech-pro-x3-superstrike",
    "logitech-pro-x2-superstrike",
    "logitech-pro-x-superlight-2",
    "logitech-pro-x-superlight-2-se",
    "logitech-pro-x-superlight-2c",
    "logitech-pro-x-superlight-2c-se",
    "logitech-pro-x-superlight-2-dex",
    "logitech-pro-x-superlight-2-dex-se",
    "logitech-pro-x-superlight",
    "logitech-pro-2-lightspeed",
    "logitech-pro-wireless",
    "logitech-g-pro-wired",
    "logitech-g502-x-plus-2026",
    "logitech-g502-x-plus",
    "logitech-g502-x-lightspeed",
    "logitech-g502-x",
    "logitech-g502-lightspeed",
    "logitech-g502-hero",
    "logitech-g502-proteus-spectrum",
    "logitech-g305-x-superlight",
    "logitech-g304-x-lightspeed",
    "logitech-g305-lightspeed",
    "logitech-g309-lightspeed",
    "logitech-g303-shroud-edition",
    "logitech-g705",
    "logitech-g703-lightspeed",
    "logitech-g903-lightspeed",
    "logitech-g604-lightspeed",
    "logitech-g603-lightspeed",
    "logitech-g403-hero",
    "logitech-g402-hyperion-fury",
    "logitech-g203-lightsync",
    "logitech-g600-mmo",
    // Razer
    "razer-deathadder-v4-pro",
    "razer-deathadder-v3-pro",
    "razer-deathadder-v3-hyperspeed",
    "razer-deathadder-v3",
    "razer-deathadder-v2-x-hyperspeed",
    "razer-deathadder-essential",
    "razer-viper-v4-pro",
    "razer-viper-v3-pro",
    "razer-viper-v3-pro-se",
    "razer-viper-v3-hyperspeed",
    "razer-viper-v2-pro",
    "razer-viper-mini-signature-edition",
    "razer-basilisk-v4-pro",
    "razer-basilisk-v4-hyperspeed",
    "razer-basilisk-mobile",
    "razer-basilisk-v3-pro-35k",
    "razer-basilisk-v3-35k",
    "razer-basilisk-v3-pro",
    "razer-basilisk-v3-x-hyperspeed",
    "razer-basilisk-v3",
    "razer-cobra-hyperspeed",
    "razer-cobra-pro",
    "razer-cobra",
    "razer-naga-v3-pro",
    "razer-naga-v2-pro",
    "razer-naga-v2-hyperspeed",
    "razer-naga-left-handed-edition",
    "razer-orochi-v2",
    "razer-pro-click-v2",
    "razer-pro-click-v2-vertical-edition",
    "razer-pro-click-mini",
    "razer-boomslang-20th-anniversary-edition",
    // Pulsar
    "pulsar-xlite-wired-2021",
    "pulsar-xlite-wireless",
    "pulsar-xlite-v2",
    "pulsar-xlite-v2-mini",
    "pulsar-xlite-v3-mini",
    "pulsar-xlite-v3",
    "pulsar-xlite-v3-large",
    "pulsar-xlite-v3-es",
    "pulsar-xlite-v3-wired",
    "pulsar-xlite-v4-mini",
    "pulsar-xlite-v4",
    "pulsar-xlite-v4-large",
    "pulsar-xlite-v4-es-mini",
    "pulsar-xlite-v4-es",
    "pulsar-xlite-crazylight-mini",
    "pulsar-xlite-crazylight-medium",
    "pulsar-x2",
    "pulsar-x2-mini",
    "pulsar-x2v2",
    "pulsar-x2v2-mini",
    "pulsar-x2-wired",
    "pulsar-x2-v3-mini",
    "pulsar-x2-v3",
    "pulsar-x2-v3-es-mini",
    "pulsar-x2-crazylight-mini",
    "pulsar-x2-crazylight-medium",
    "pulsar-x2-crazylight-2-mini",
    "pulsar-x2-crazylight-2-medium",
    "pulsar-x2h-mini",
    "pulsar-x2h",
    "pulsar-x2h-es",
    "pulsar-x2h-wired",
    "pulsar-x2h-v3-mini",
    "pulsar-x2h-v3",
    "pulsar-x2h-v3-es-mini",
    "pulsar-x2h-v3-es",
    "pulsar-x2h-crazylight-mini",
    "pulsar-x2h-crazylight-medium",
    "pulsar-x2a-mini",
    "pulsar-x2a",
    "pulsar-x2a-es",
    "pulsar-x2a-wired",
    "pulsar-x2a-v3-mini",
    "pulsar-x2a-v3",
    "pulsar-x2a-v3-es-mini",
    "pulsar-x2n-crazylight-mini",
    "pulsar-x2n-crazylight-medium",
    "pulsar-x2n-crazylight-2-mini",
    "pulsar-x2n-crazylight-2-medium",
    "pulsar-lab-x2f",
    "pulsar-lab-x2f-crazylight",
    "pulsar-la-2-crazylight",
    "pulsar-x3-mini",
    "pulsar-x3",
    "pulsar-x3-lhd",
    "pulsar-x3-crazylight-mini",
    "pulsar-x3-crazylight-medium",
    "pulsar-x3-lhd-crazylight-mini",
    "pulsar-x3-lhd-crazylight-medium",
    "pulsar-x5",
    "pulsar-feinmann-f01",
    "pulsar-es-fs-1",
    "pulsar-es-xlite",
    "pulsar-tenz-signature-edition",
    "pulsar-tenz-signature-edition-2-0-mini",
    "pulsar-tenz-signature-edition-2-0",
    "pulsar-zywoo-the-chosen-mouse-mini",
    "pulsar-zywoo-the-chosen-mouse",
    "pulsar-zywoo-the-chosen-mouse-gen-2-mini",
    "pulsar-zywoo-the-chosen-mouse-gen-2",
    "pulsar-zywoo-the-chosen-mouse-gen-3-mini",
    "pulsar-zywoo-the-chosen-mouse-gen-3",
    "pulsar-pro-series-jv-x",
    "pulsar-pro-series-susanto-x",
    "pulsar-pro-series-susanto-x-2-0",
    "pulsar-pro-series-susanto-x-2-0-large",
    "pulsar-pro-series-buzz-x",
    "pulsar-pro-series-sta-x",
    "pulsar-pro-series-jinggg-x",
    "pulsar-pro-series-carpe-x",
    // Finalmouse
    "finalmouse-tournament-pro",
    "finalmouse-scream-one",
    "finalmouse-ultralight-pro",
    "finalmouse-air58-ninja",
    "finalmouse-ultralight-2-cape-town",
    "finalmouse-starlight-12-small",
    "finalmouse-starlight-12-medium",
    "finalmouse-starlight-pro-small",
    "finalmouse-starlight-pro-medium",
    "finalmouse-ultralightx-cheetah",
    "finalmouse-ultralightx-lion",
    "finalmouse-ultralightx-tiger",
    "finalmouse-ulx-competition-small",
    "finalmouse-ulx-competition-medium",
    "finalmouse-ulx-competition-classic",
    "finalmouse-slx",
    // ZOWIE
    "zowie-u2-ew",
    "zowie-fk2-ew",
    "zowie-ec1-ew",
    "zowie-ec2-ew",
    "zowie-ec3-ew",
    "zowie-za13-ew",
    "zowie-fk1-dw",
    "zowie-za12-dw",
    "zowie-ec1-dw",
    "zowie-ec2-dw",
    "zowie-ec3-dw",
    "zowie-u2-dw",
    "zowie-fk2-dw",
    "zowie-s2-dw",
    "zowie-za13-dw",
    "zowie-u2",
    "zowie-ec1-cw",
    "zowie-ec2-cw",
    "zowie-ec3-cw",
    "zowie-ec1-c",
    "zowie-ec2-c",
    "zowie-ec3-c",
    "zowie-fk1-c",
    "zowie-fk1plus-c",
    "zowie-fk2-c",
    "zowie-s1-c",
    "zowie-s2-c",
    "zowie-za11-c",
    "zowie-za12-c",
    "zowie-za13-c",
    "zowie-ec1-b",
    "zowie-ec2-b",
    "zowie-fk1-b",
    "zowie-fk1plus-b",
    "zowie-fk2-b",
    "zowie-s1",
    "zowie-s2",
    "zowie-za11-b",
    "zowie-za12-b",
    "zowie-za13-b",
    "zowie-ec1-a",
    "zowie-ec2-a",
    "zowie-fk1",
    "zowie-fk1plus",
    "zowie-fk2",
    "zowie-za11",
    "zowie-za12",
    "zowie-za13",
    // GravaStar
    "gravastar-mercury-m1-pro",
    "gravastar-mercury-m2",
    "gravastar-mercury-x",
    "gravastar-mercury-x-pro",
    "gravastar-mercury-x-air",
    // VAXEE
    "vaxee-np-01-ergo-wireless",
    "vaxee-np-01s-v3-wireless",
    "vaxee-np-01s-ergo-wireless",
    "vaxee-xe-v2-wireless",
    "vaxee-np-01s-v2-wireless",
    "vaxee-e1-wireless",
    "vaxee-xe-s-l-wireless",
    "vaxee-xe-s-wireless",
    "vaxee-np-01-wireless",
    "vaxee-outset-ax-wireless",
    "vaxee-np-01s-wireless",
    "vaxee-xe-wireless",
    "vaxee-xe",
    "vaxee-np-01s",
    "vaxee-outset-ax",
    "vaxee-np-01",
    // SONY INZONE
    "sony-inzone-mouse-a",
    // AJAZZ (68 models)
    "ajazz-aj159-pro",
    "ajazz-aj159-apex",
    "ajazz-aj179-pro",
    "ajazz-aj179-apex",
    "ajazz-aj139-v2-max",
    "ajazz-aj159",
    "ajazz-aj159p",
    "ajazz-aj159-mc",
    "ajazz-aj159p-mc",
    "ajazz-aj159p-3950",
    "ajazz-aj179",
    "ajazz-aj179p",
    "ajazz-aj179p-3950",
    "ajazz-aj179-v2",
    "ajazz-aj179-v2-max",
    "ajazz-aj139-pro",
    "ajazz-aj139-v2-pro",
    "ajazz-am3",
    "ajazz-am3-pro",
    "ajazz-am3-max",
    "ajazz-aj139",
    "ajazz-aj139-pro-4k",
    "ajazz-aj139-max",
    "ajazz-aj139-v2-apex",
    "ajazz-aj179-v2-titan",
    "ajazz-aj199",
    "ajazz-aj199-4k",
    "ajazz-aj199-mc",
    "ajazz-aj199-max",
    "ajazz-aj199-carbon-fiber",
    "ajazz-aj200-nl-ai-mc",
    "ajazz-aj200p-nl-ai-mc",
    "ajazz-aj200-nl-ai-pro-plus",
    "ajazz-aj200p-nl-ai-ultra",
    "ajazz-aj200p-nl-ai-ultra-plus",
    "ajazz-aj200p-nl-ai-ultra-3955",
    "ajazz-aj200p-ai-master",
    "ajazz-aj200p-nl-ai-s-ultra",
    "ajazz-aj139-v2-mc",
    "ajazz-aj139p-v3-mc",
    "ajazz-aj139p-v3-max",
    "ajazz-aj139-ai-se",
    "ajazz-aj159-v2-se",
    "ajazz-aj179p-v3-mc",
    "ajazz-aj039-v2",
    "ajazz-aj039-v3",
    "ajazz-nj07",
    "ajazz-nj07-mc",
    "ajazz-nj07-mc-pro",
    "ajazz-nj07-v2",
    "ajazz-nj08",
    "ajazz-nj08-mc",
    "ajazz-nj08-mc-pro",
    "ajazz-nj08-v2",
    "ajazz-nj08p-se",
    "ajazz-aj159-nl",
    "ajazz-aj159-nlp",
    "ajazz-aj179-nl",
    "ajazz-aj179-nlp",
    "ajazz-aj179-v2-nl",
    "ajazz-aj179-v2-nlp",
    "ajazz-aj139-v2-nl",
    "ajazz-aj139-v2-nlp",
    "ajazz-aj159-v2",
    "ajazz-aj159-v2-mc",
    "ajazz-aj159-v2-max",
    "ajazz-aj159-v2-ultra",
    "ajazz-aj159-v2-ultra-3955",
    // Scyrox (6 base models / 8 commercial SKUs)
    "scyrox-v8",
    "scyrox-v6",
    "scyrox-v8s",
    "scyrox-v6s",
    "scyrox-v12m",
    "scyrox-v12l",
    // SteelSeries (34 commercial optical/UWB models, 63 verified colorways/editions)
    "steelseries-sensei-pro",
    "steelseries-sensei-pro-mini",
    "steelseries-rival-pro",
    "steelseries-rival-pro-mini",
    "steelseries-aerox-3-wireless-gen-2",
    "steelseries-rival-3-gen-2",
    "steelseries-rival-3-wireless-gen-2",
    "steelseries-aerox-3-2022",
    "steelseries-aerox-3-wireless-2022",
    "steelseries-aerox-5",
    "steelseries-aerox-5-wireless",
    "steelseries-aerox-9-wireless",
    "steelseries-prime",
    "steelseries-prime-plus",
    "steelseries-prime-mini",
    "steelseries-prime-wireless",
    "steelseries-prime-mini-wireless",
    "steelseries-rival-3",
    "steelseries-rival-3-wireless",
    "steelseries-rival-5",
    "steelseries-sensei-ten",
    "steelseries-rival-600",
    "steelseries-rival-650-wireless",
    "steelseries-rival-710",
    "steelseries-rival-310",
    "steelseries-sensei-310",
    "steelseries-rival-110",
    "steelseries-rival-106",
    "steelseries-rival-105",
    "steelseries-rival-300s",
    "steelseries-rival-500",
    "steelseries-rival-700",
    "steelseries-rival-300",
    "steelseries-rival-100",
    "wallhack-m-001",
    "waizowl-triaina",
    "waizowl-cloud-ultra",
    "waizowl-ogm-cloud-xs",
    "waizowl-ogm-cloud-3950",
    "waizowl-ogm-pro-v2",
    "waizowl-ogm-cloud",
    "waizowl-ogm-pro",
    "waizowl-ogm-one",
    // VGN (22 CompX + 22 VGN-native across YJX/KC2/RY/Bytech/LD/King)
    "vgn-dragonfly-f1-pro",
    "vgn-dragonfly-f1-pro-max",
    "vgn-dragonfly-f1-moba",
    "vgn-dragonfly-f1-se",
    "vgn-dragonfly-f1-v2-se",
    "vgn-dragonfly-f1-v2-se-plus",
    "vgn-dragonfly-f1-v2-pro",
    "vgn-dragonfly-f1-v2-pro-plus",
    "vgn-dragonfly-f1-v2-pro-max",
    "vgn-dragonfly-f1-v5-turbo",
    "vgn-dragonfly-f1-v5-turbo-plus",
    "vgn-dragonfly-f1-v5-ultra",
    "vgn-dragonfly-f2-pro-max",
    "vgn-dragonfly-f2-ultra-plus",
    "vgn-dragonfly-f2-master",
    "vgn-dragonfly-f2-master-plus",
    "vgn-dragonfly-f2-master-gt",
    "vgn-dragonfly-f2-turbo",
    "vgn-dragonfly-f2-turbo-plus",
    "vgn-dragonfly-y2-pro",
    "vgn-dragonfly-y2-pro-plus",
    "vgn-dragonfly-y2-ultra",
    "vgn-dragonfly-y2-ultra-plus",
    "vgn-dragonfly-y2-pro-max",
    "vgn-dragonfly-y2-master",
    "vgn-dragonfly-y2-master-plus",
    "vgn-dragonfly-y2-v2-plus",
    "vgn-dragonfly-y2-v2-pro",
    "vgn-dragonfly-y2-v2-pro-max",
    "vgn-dragonfly-y2-v2-master-gt",
    "vgn-dragonfly-3-se",
    "vgn-dragonfly-3-pro",
    "vgn-dragonfly-3-pro-max",
    "vgn-dragonfly-3-master",
    "vgn-dragonfly-3-master-plus",
    "vgn-dragonfly-3-ultra",
    "vgn-dragonfly-3-master-gt",
    "vgn-dragonfly-3-turbo",
    "vgn-dragonfly-3-turbo-plus",
    "vgn-dragonfly-3-mini-turbo",
    "vgn-dragonfly-3-mini-turbo-plus",
    "vgn-dragonfly-king",
    "vgn-falcon-3-extreme",
    "vgn-falcon-3-extreme-plus",
    // Pwnage (5 CompX + 12 Pwnage-native across Hub/SbV1/Sinowealth)
    "pwnage-vanta",
    "pwnage-ultra-custom-pro-symm-3",
    "pwnage-trinity-cf",
    "pwnage-stormbreaker-v3",
    "pwnage-stormbreaker-max-cf",
    "pwnage-stormbreaker-v2",
    "pwnage-stormbreaker",
    "pwnage-ultra-custom-wireless-ambi",
    "pwnage-ultra-custom-wireless-ergo-gen-2",
    "pwnage-ultra-custom-wireless-symm-1-gen-2",
    "pwnage-ultra-custom-wireless-symm-2",
    "pwnage-ultra-custom-wired-symm-2",
    "pwnage-ultra-custom-wired-symm",
    "pwnage-ultra-custom-wireless-symm",
    "pwnage-ultra-custom-wired-ergo",
    "pwnage-ultra-custom-wireless-ergo",
    "pwnage-altier",
    // MCHOSE (44 models)
    "mchose-a5-ultra",
    "mchose-a5-v2-ultra",
    "mchose-a5-v3",
    "mchose-ax5-v2",
    "mchose-a7",
    "mchose-a7-pro",
    "mchose-a7-ultra",
    "mchose-a7-ultra-re",
    "mchose-a7-v2-pro",
    "mchose-a7-v2-ultra",
    "mchose-a7x-ultra",
    "mchose-l7",
    "mchose-l7-pro",
    "mchose-l7-ultra",
    "mchose-l7-pro-plus",
    "mchose-l7-ultra-plus",
    "mchose-m7",
    "mchose-m7-pro",
    "mchose-m7-ultra",
    "mchose-k7-ultra",
    "mchose-g3-ultra",
    "mchose-a5-v3-pro",
    "mchose-a5-v3-ultra-plus",
    "mchose-a7-v3",
    "mchose-a7-v3-pro",
    "mchose-a7-v3-ultra-plus",
    "mchose-k7-v2-pro",
    "mchose-k7-v2-pro-plus",
    "mchose-k7-v2-ultra-plus",
    "mchose-k5-pro",
    "mchose-k5-ultra",
    "mchose-v7",
    "mchose-v7-pro",
    "mchose-g3-v3",
    "mchose-g3-a",
    "mchose-g3-v2",
    "mchose-g3-v2-pro",
    "mchose-g7",
    "mchose-g7-pro",
    "mchose-g7-max",
    "mchose-a5-pro",
    "mchose-a5-pro-max",
    "mchose-ax5-pro",
    "mchose-ax5-pro-max",
    // ASUS ROG (39 models)
    "asus-rog-chakram",
    "asus-rog-chakram-core",
    "asus-rog-chakram-x",
    "asus-rog-chakram-x-origin",
    "asus-rog-gladius-ii",
    "asus-rog-gladius-ii-core",
    "asus-rog-gladius-ii-origin",
    "asus-rog-gladius-ii-wireless",
    "asus-rog-gladius-iii",
    "asus-rog-gladius-iii-core",
    "asus-rog-gladius-iii-wireless",
    "asus-rog-gladius-iii-wireless-aimpoint",
    "asus-rog-gladius-iv-ace",
    "asus-rog-gladius-iv-ace-max",
    "asus-rog-gx860-buzzard",
    "asus-rog-harpe-ace-aim-lab-edition",
    "asus-rog-harpe-ace-extreme",
    "asus-rog-harpe-ace-mini",
    "asus-rog-harpe-ii-ace",
    "asus-rog-harpe-ii-ace-mini",
    "asus-rog-harpe-ii-extreme-edition-20",
    "asus-rog-harpe-mini-core",
    "asus-rog-keris",
    "asus-rog-keris-ii-ace",
    "asus-rog-keris-ii-origin",
    "asus-rog-keris-wireless",
    "asus-rog-keris-wireless-aimpoint",
    "asus-rog-pugio",
    "asus-rog-pugio-ii",
    "asus-rog-spatha",
    "asus-rog-spatha-x",
    "asus-rog-spatha-x-65k",
    "asus-rog-strix-carry",
    "asus-rog-strix-evolve",
    "asus-rog-strix-impact",
    "asus-rog-strix-impact-ii",
    "asus-rog-strix-impact-ii-wireless",
    "asus-rog-strix-impact-iii",
    "asus-rog-strix-impact-iii-wireless",
    "darmoshark-air28",
    "darmoshark-gn1",
    "darmoshark-m1",
    "darmoshark-m2",
    "darmoshark-m2-air",
    "darmoshark-m2-pro",
    "darmoshark-m2-se",
    "darmoshark-m3",
    "darmoshark-m3-4k",
    "darmoshark-m3-micro",
    "darmoshark-m3-micro-pro",
    "darmoshark-m3-micro-v2",
    "darmoshark-m3-pro",
    "darmoshark-m3-pro-max",
    "darmoshark-m3-ultra",
    "darmoshark-m3-v2",
    "darmoshark-m3-xs",
    "darmoshark-m3-xs-pro",
    "darmoshark-m3s",
    "darmoshark-m3s-max",
    "darmoshark-m3s-pro",
    "darmoshark-m5",
    "darmoshark-m5-air",
    "darmoshark-m5-air-v2",
    "darmoshark-m5-pro",
    "darmoshark-m5-v2",
    "darmoshark-m6",
    "darmoshark-m6-ultra",
    "darmoshark-m9",
    "darmoshark-n1",
    "darmoshark-n1-6400",
    "darmoshark-n3",
    "darmoshark-n3-pro",
    "darmoshark-n5",
    "darmoshark-n7",
    "darmoshark-n7-max",
    "g-wolves-fen-max-asym-8k",
    "g-wolves-fenrir-asym-8k",
    "g-wolves-fenrir-max-8k",
    "g-wolves-fenrir-pro-8k",
    "g-wolves-g302",
    "g-wolves-g602-wired",
    "g-wolves-g602-wireless",
    "g-wolves-hati-htm-ace-wired",
    "g-wolves-hati-htm-classic-wired",
    "g-wolves-hati-m-ace-wireless",
    "g-wolves-hati-s-ace-wireless",
    "g-wolves-hati-s-classic-wired",
    "g-wolves-hati-s-classic-wireless",
    "g-wolves-hati-s-hts-ace-wired",
    "g-wolves-hati-s-open-source-wireless",
    "g-wolves-hsk-plus-4k",
    "g-wolves-hsk-plus-ace-2",
    "g-wolves-hsk-plus-lite",
    "g-wolves-hsk-plus-wireless",
    "g-wolves-hsk-pro-4k",
    "g-wolves-hsk-pro-ace",
    "g-wolves-hsk-pro-v2-8k",
    "g-wolves-hsk-wired",
    "g-wolves-ht-s2-8k",
    "g-wolves-ht-s2-pro-8k",
    "g-wolves-htm-plus-8k",
    "g-wolves-htr-8k",
    "g-wolves-htr-pro-8k",
    "g-wolves-hts-plus-4k",
    "g-wolves-hts-plus-8k",
    "g-wolves-hts-plus-ace",
    "g-wolves-hts-plus-classic",
    "g-wolves-hts-plus-pro-8k",
    "g-wolves-hts-ultra-8k",
    "g-wolves-htx-4k",
    "g-wolves-htx-8k",
    "g-wolves-htx-ace",
    "g-wolves-htx-mini-8k",
    "g-wolves-htx-mini-asym-8k",
    "g-wolves-htx-ultra-8k",
    "g-wolves-lupine-ii-8k",
    "g-wolves-lycan-8k",
    "g-wolves-skoll-mini-sk-s-wired",
    "g-wolves-skoll-sk-l-wired",
    "g-wolves-vuk-8k",
    "g-wolves-warg-8k",
    "keychron-bm22",
    "keychron-bm24",
    "keychron-bm25",
    "keychron-bm27",
    "keychron-g24-he-haptic",
    "keychron-g3",
    "keychron-g3-he-8k",
    "keychron-g4",
    "keychron-g5",
    "keychron-g5-he-8k",
    "keychron-g6-he",
    "keychron-m1-wired",
    "keychron-m1-wireless",
    "keychron-m2",
    "keychron-m2-mini",
    "keychron-m3",
    "keychron-m3-mini",
    "keychron-m3-mini-metal",
    "keychron-m4",
    "keychron-m5",
    "keychron-m6",
    "keychron-m7",
    "keychron-m8-he-8k",
    "keychron-nape-pro",
    "keychron-t1-he",
    "lemokey-g1",
    "lemokey-g2",
    "rawm-er21",
    "rawm-er21pro",
    "rawm-es21",
    "rawm-es21m",
    "rawm-es21pro",
    "rawm-knife",
    "rawm-leviathan-v4",
    "rawm-leviathan-v4-gt",
    "rawm-sa-mh01",
    "rawm-sa-mh01-pro",
    "rawm-sa-ml01",
    "rawm-sa-sh01",
    "rawm-sa-sh01-pro",
    "rawm-sa-sl01",
    "rawm-sa-sl01c",
    "rawm-sh01s",
];

fn embedded_spec_json(device_kind: &str) -> &'static str {
    match device_kind {
        "attack-shark-x11" => include_str!("../../specs/attack-shark-x11.json"),
        "attack-shark-x11-se" => include_str!("../../specs/attack-shark-x11-se.json"),
        "attack-shark-x11-pro-v2" => include_str!("../../specs/attack-shark-x11-pro-v2.json"),
        "attack-shark-x11-ultra" => include_str!("../../specs/attack-shark-x11-ultra.json"),
        "attack-shark-x1" => include_str!("../../specs/attack-shark-x1.json"),
        "attack-shark-x3" => include_str!("../../specs/attack-shark-x3.json"),
        "attack-shark-x3-pro" => include_str!("../../specs/attack-shark-x3-pro.json"),
        "attack-shark-x3-max" => include_str!("../../specs/attack-shark-x3-max.json"),
        "attack-shark-x6" => include_str!("../../specs/attack-shark-x6.json"),
        "attack-shark-x8-se" => include_str!("../../specs/attack-shark-x8-se.json"),
        "attack-shark-x8-plus" => include_str!("../../specs/attack-shark-x8-plus.json"),
        "attack-shark-x8-pro" => include_str!("../../specs/attack-shark-x8-pro.json"),
        "attack-shark-x8-ultra" => include_str!("../../specs/attack-shark-x8-ultra.json"),
        "attack-shark-x8-ultimate" => include_str!("../../specs/attack-shark-x8-ultimate.json"),
        "attack-shark-r1" => include_str!("../../specs/attack-shark-r1.json"),
        "attack-shark-r2" => include_str!("../../specs/attack-shark-r2.json"),
        "attack-shark-r3" => include_str!("../../specs/attack-shark-r3.json"),
        "attack-shark-r5-ultra" => include_str!("../../specs/attack-shark-r5-ultra.json"),
        "attack-shark-r5-turbo" => include_str!("../../specs/attack-shark-r5-turbo.json"),
        "attack-shark-r6" => include_str!("../../specs/attack-shark-r6.json"),
        "attack-shark-r11-ultra" => include_str!("../../specs/attack-shark-r11-ultra.json"),
        "attack-shark-rs3-ultra" => include_str!("../../specs/attack-shark-rs3-ultra.json"),
        "attack-shark-rs6-ultra" => include_str!("../../specs/attack-shark-rs6-ultra.json"),
        "attack-shark-v2-air" => include_str!("../../specs/attack-shark-v2-air.json"),
        "attack-shark-v3" => include_str!("../../specs/attack-shark-v3.json"),
        "attack-shark-v3-pro" => include_str!("../../specs/attack-shark-v3-pro.json"),
        "attack-shark-v5" => include_str!("../../specs/attack-shark-v5.json"),
        "attack-shark-v6" => include_str!("../../specs/attack-shark-v6.json"),
        "attack-shark-v8" => include_str!("../../specs/attack-shark-v8.json"),
        "attack-shark-f1" => include_str!("../../specs/attack-shark-f1.json"),
        "attack-shark-f1-air" => include_str!("../../specs/attack-shark-f1-air.json"),
        "attack-shark-g3" => include_str!("../../specs/attack-shark-g3.json"),
        "attack-shark-g3-pro" => include_str!("../../specs/attack-shark-g3-pro.json"),
        "attack-shark-mega-b2" => include_str!("../../specs/attack-shark-mega-b2.json"),
        "lamzu-maya-x" => include_str!("../../specs/lamzu-maya-x.json"),
        "lamzu-paro-aurora" => include_str!("../../specs/lamzu-paro-aurora.json"),
        "lamzu-inca" => include_str!("../../specs/lamzu-inca.json"),
        "lamzu-tachi" => include_str!("../../specs/lamzu-tachi.json"),
        "lamzu-thorn-aurora" => include_str!("../../specs/lamzu-thorn-aurora.json"),
        "lamzu-atlantis-mini-aurora" => include_str!("../../specs/lamzu-atlantis-mini-aurora.json"),
        "lamzu-maya-x-v2" => include_str!("../../specs/lamzu-maya-x-v2.json"),
        "lamzu-maya-s-v2" => include_str!("../../specs/lamzu-maya-s-v2.json"),
        "lamzu-thorn-v2" => include_str!("../../specs/lamzu-thorn-v2.json"),
        "lamzu-orcus" => include_str!("../../specs/lamzu-orcus.json"),
        "lamzu-mini-v2" => include_str!("../../specs/lamzu-mini-v2.json"),
        "lamzu-atlantis-og-v2-pro" => include_str!("../../specs/lamzu-atlantis-og-v2-pro.json"),
        "lamzu-atlantis-mini-pro" => include_str!("../../specs/lamzu-atlantis-mini-pro.json"),
        "lamzu-thorn-4k" => include_str!("../../specs/lamzu-thorn-4k.json"),
        "lamzu-maya-4k" => include_str!("../../specs/lamzu-maya-4k.json"),
        "lamzu-paro-crystal" => include_str!("../../specs/lamzu-paro-crystal.json"),
        "lamzu-atlantis-mini-champion" => {
            include_str!("../../specs/lamzu-atlantis-mini-champion.json")
        }
        "lamzu-maya-crystal" => include_str!("../../specs/lamzu-maya-crystal.json"),
        "lamzu-atlantis-og-bk" => include_str!("../../specs/lamzu-atlantis-og-bk.json"),
        "lamzu-atlantis-mini-bk" => include_str!("../../specs/lamzu-atlantis-mini-bk.json"),
        "wlmouse-beast-x" => include_str!("../../specs/wlmouse-beast-x.json"),
        "wlmouse-beast-mini" => include_str!("../../specs/wlmouse-beast-mini.json"),
        "wlmouse-beast-max" => include_str!("../../specs/wlmouse-beast-max.json"),
        "wlmouse-beast-x-pro" => include_str!("../../specs/wlmouse-beast-x-pro.json"),
        "wlmouse-beast-mini-pro" => include_str!("../../specs/wlmouse-beast-mini-pro.json"),
        "wlmouse-beast-miao" => include_str!("../../specs/wlmouse-beast-miao.json"),
        "wlmouse-sword-x" => include_str!("../../specs/wlmouse-sword-x.json"),
        "wlmouse-strider" => include_str!("../../specs/wlmouse-strider.json"),
        "wlmouse-ying" => include_str!("../../specs/wlmouse-ying.json"),
        "wlmouse-beast-g" => include_str!("../../specs/wlmouse-beast-g.json"),
        "wlmouse-beast-x-v2" => include_str!("../../specs/wlmouse-beast-x-v2.json"),
        "wlmouse-huan" => include_str!("../../specs/wlmouse-huan.json"),
        "wlmouse-huan-m" => include_str!("../../specs/wlmouse-huan-m.json"),
        "egg-xm1" => include_str!("../../specs/egg-xm1.json"),
        "egg-xm1-rgb" => include_str!("../../specs/egg-xm1-rgb.json"),
        "egg-xm1r" => include_str!("../../specs/egg-xm1r.json"),
        "egg-xm2we" => include_str!("../../specs/egg-xm2we.json"),
        "egg-xm2-8k" => include_str!("../../specs/egg-xm2-8k.json"),
        "egg-xm2w-4k" => include_str!("../../specs/egg-xm2w-4k.json"),
        "egg-xm2-8k-v2" => include_str!("../../specs/egg-xm2-8k-v2.json"),
        "egg-xm2w-4k-v2" => include_str!("../../specs/egg-xm2w-4k-v2.json"),
        "egg-op1" => include_str!("../../specs/egg-op1.json"),
        "egg-op1-rgb" => include_str!("../../specs/egg-op1-rgb.json"),
        "egg-op1we" => include_str!("../../specs/egg-op1we.json"),
        "egg-op1-8k" => include_str!("../../specs/egg-op1-8k.json"),
        "egg-op1w-4k" => include_str!("../../specs/egg-op1w-4k.json"),
        "egg-op1-8k-v2" => include_str!("../../specs/egg-op1-8k-v2.json"),
        "egg-op1w-4k-v2" => include_str!("../../specs/egg-op1w-4k-v2.json"),
        "egg-el1" => include_str!("../../specs/egg-el1.json"),
        "atk-f1-pro" => include_str!("../../specs/atk-f1-pro.json"),
        "atk-f1-pro-max" => include_str!("../../specs/atk-f1-pro-max.json"),
        "atk-f1-ultimate" => include_str!("../../specs/atk-f1-ultimate.json"),
        "atk-f1-extreme" => include_str!("../../specs/atk-f1-extreme.json"),
        "atk-f1-v2-ultra-max" => include_str!("../../specs/atk-f1-v2-ultra-max.json"),
        "atk-f1-v2-ultimate" => include_str!("../../specs/atk-f1-v2-ultimate.json"),
        "atk-f1-v2-extreme" => include_str!("../../specs/atk-f1-v2-extreme.json"),
        "atk-f1-v3-ultimate-plus" => include_str!("../../specs/atk-f1-v3-ultimate-plus.json"),
        "atk-f1-v3-ultimate-plus-frosted" => {
            include_str!("../../specs/atk-f1-v3-ultimate-plus-frosted.json")
        }
        "atk-f1-v3-extreme-plus" => include_str!("../../specs/atk-f1-v3-extreme-plus.json"),
        "atk-x1-se" => include_str!("../../specs/atk-x1-se.json"),
        "atk-x1-s" => include_str!("../../specs/atk-x1-s.json"),
        "atk-x1" => include_str!("../../specs/atk-x1.json"),
        "atk-x1-pro" => include_str!("../../specs/atk-x1-pro.json"),
        "atk-x1-pro-max" => include_str!("../../specs/atk-x1-pro-max.json"),
        "atk-x1-ultra" => include_str!("../../specs/atk-x1-ultra.json"),
        "atk-x1-ultimate" => include_str!("../../specs/atk-x1-ultimate.json"),
        "atk-x1-v2-ultra-max" => include_str!("../../specs/atk-x1-v2-ultra-max.json"),
        "atk-x1-v2-ultimate" => include_str!("../../specs/atk-x1-v2-ultimate.json"),
        "atk-x1-v2-ultimate-plus" => include_str!("../../specs/atk-x1-v2-ultimate-plus.json"),
        "atk-x1-v2-extreme" => include_str!("../../specs/atk-x1-v2-extreme.json"),
        "atk-x1-v2-extreme-plus" => include_str!("../../specs/atk-x1-v2-extreme-plus.json"),
        "atk-x1-v2-air-plus" => include_str!("../../specs/atk-x1-v2-air-plus.json"),
        "atk-a9-se" => include_str!("../../specs/atk-a9-se.json"),
        "atk-a9" => include_str!("../../specs/atk-a9.json"),
        "atk-a9-plus" => include_str!("../../specs/atk-a9-plus.json"),
        "atk-a9-pro" => include_str!("../../specs/atk-a9-pro.json"),
        "atk-a9-pro-max" => include_str!("../../specs/atk-a9-pro-max.json"),
        "atk-a9-ultra" => include_str!("../../specs/atk-a9-ultra.json"),
        "atk-a9-ultra-max-2-0" => include_str!("../../specs/atk-a9-ultra-max-2-0.json"),
        "atk-a9-ultimate" => include_str!("../../specs/atk-a9-ultimate.json"),
        "atk-a9-ultimate-plus" => include_str!("../../specs/atk-a9-ultimate-plus.json"),
        "atk-a9-ultimate-plus-mag" => include_str!("../../specs/atk-a9-ultimate-plus-mag.json"),
        "atk-a9-air" => include_str!("../../specs/atk-a9-air.json"),
        "atk-a9-air-plus" => include_str!("../../specs/atk-a9-air-plus.json"),
        "atk-a9-mini" => include_str!("../../specs/atk-a9-mini.json"),
        "atk-a9-mini-plus" => include_str!("../../specs/atk-a9-mini-plus.json"),
        "atk-a9-nb-ultra" => include_str!("../../specs/atk-a9-nb-ultra.json"),
        "atk-z1-pro" => include_str!("../../specs/atk-z1-pro.json"),
        "atk-z1-pro-max" => include_str!("../../specs/atk-z1-pro-max.json"),
        "atk-z1-ultra" => include_str!("../../specs/atk-z1-ultra.json"),
        "atk-z1-v2-ultimate" => include_str!("../../specs/atk-z1-v2-ultimate.json"),
        "atk-z1-v2-ultimate-plus" => include_str!("../../specs/atk-z1-v2-ultimate-plus.json"),
        "atk-u2-plus" => include_str!("../../specs/atk-u2-plus.json"),
        "atk-u2-pro" => include_str!("../../specs/atk-u2-pro.json"),
        "atk-u2-pro-max" => include_str!("../../specs/atk-u2-pro-max.json"),
        "atk-u2-ultra" => include_str!("../../specs/atk-u2-ultra.json"),
        "atk-u2-ultimate" => include_str!("../../specs/atk-u2-ultimate.json"),
        "atk-u2-mini" => include_str!("../../specs/atk-u2-mini.json"),
        "atk-u2-v2-ultimate" => include_str!("../../specs/atk-u2-v2-ultimate.json"),
        "atk-u2-v2-ultimate-plus" => include_str!("../../specs/atk-u2-v2-ultimate-plus.json"),
        "atk-u2-v2-mini" => include_str!("../../specs/atk-u2-v2-mini.json"),
        "atk-u2-v2-mini-plus" => include_str!("../../specs/atk-u2-v2-mini-plus.json"),
        "atk-y9-pro-max" => include_str!("../../specs/atk-y9-pro-max.json"),
        "atk-y9-ultimate" => include_str!("../../specs/atk-y9-ultimate.json"),
        "atk-duckbill" => include_str!("../../specs/atk-duckbill.json"),
        "atk-zero" => include_str!("../../specs/atk-zero.json"),
        "atk-zero-plus" => include_str!("../../specs/atk-zero-plus.json"),
        "atk-zero-extreme" => include_str!("../../specs/atk-zero-extreme.json"),
        "atk-zero-extreme-plus" => include_str!("../../specs/atk-zero-extreme-plus.json"),
        "atk-ghost-ultimate" => include_str!("../../specs/atk-ghost-ultimate.json"),
        "atk-ghost-ultimate-plus" => include_str!("../../specs/atk-ghost-ultimate-plus.json"),
        "atk-ghost-extreme" => include_str!("../../specs/atk-ghost-extreme.json"),
        "atk-ghost-extreme-plus" => include_str!("../../specs/atk-ghost-extreme-plus.json"),
        "atk-phantom-ultimate" => include_str!("../../specs/atk-phantom-ultimate.json"),
        "atk-fierce-x" => include_str!("../../specs/atk-fierce-x.json"),
        "vxe-r1-s" => include_str!("../../specs/vxe-r1-s.json"),
        "vxe-r1-n" => include_str!("../../specs/vxe-r1-n.json"),
        "vxe-r1-se" => include_str!("../../specs/vxe-r1-se.json"),
        "vxe-r1-se-plus" => include_str!("../../specs/vxe-r1-se-plus.json"),
        "vxe-r1" => include_str!("../../specs/vxe-r1.json"),
        "vxe-r1-pro" => include_str!("../../specs/vxe-r1-pro.json"),
        "vxe-r1-pro-max" => include_str!("../../specs/vxe-r1-pro-max.json"),
        "vxe-mad-r" => include_str!("../../specs/vxe-mad-r.json"),
        "vxe-mad-r-plus" => include_str!("../../specs/vxe-mad-r-plus.json"),
        "vxe-mad-r-major" => include_str!("../../specs/vxe-mad-r-major.json"),
        "vxe-mad-r-major-plus" => include_str!("../../specs/vxe-mad-r-major-plus.json"),
        "vxe-v3" => include_str!("../../specs/vxe-v3.json"),
        "vxe-v3-pro" => include_str!("../../specs/vxe-v3-pro.json"),
        "vxe-x3" => include_str!("../../specs/vxe-x3.json"),
        "vxe-x3-pro" => include_str!("../../specs/vxe-x3-pro.json"),
        "vxe-x3-turbo" => include_str!("../../specs/vxe-x3-turbo.json"),
        "hitscan-hyperlight" => include_str!("../../specs/hitscan-hyperlight.json"),
        "hitscan-hyperlight-x" => include_str!("../../specs/hitscan-hyperlight-x.json"),
        "hitscan-hyperlight-n" => include_str!("../../specs/hitscan-hyperlight-n.json"),
        "aim1-shigure" => include_str!("../../specs/aim1-shigure.json"),
        "aim1-vela" => include_str!("../../specs/aim1-vela.json"),
        "ninjutso-origin-one-x" => include_str!("../../specs/ninjutso-origin-one-x.json"),
        "ninjutso-katana" => include_str!("../../specs/ninjutso-katana.json"),
        "ninjutso-katana-superlight" => include_str!("../../specs/ninjutso-katana-superlight.json"),
        "ninjutso-sora" => include_str!("../../specs/ninjutso-sora.json"),
        "ninjutso-sora-4k" => include_str!("../../specs/ninjutso-sora-4k.json"),
        "ninjutso-sora-v2" => include_str!("../../specs/ninjutso-sora-v2.json"),
        "ninjutso-sora-v2-8k" => include_str!("../../specs/ninjutso-sora-v2-8k.json"),
        "ninjutso-vaxee-sora-4k" => include_str!("../../specs/ninjutso-vaxee-sora-4k.json"),
        "ninjutso-ten" => include_str!("../../specs/ninjutso-ten.json"),
        "ninjutso-ten-air" => include_str!("../../specs/ninjutso-ten-air.json"),
        "ninjutso-sora-v3" => include_str!("../../specs/ninjutso-sora-v3.json"),
        "ninjutso-ten-air-pro" => include_str!("../../specs/ninjutso-ten-air-pro.json"),
        "logitech-pro-x3-superstrike" => include_str!("../../specs/logitech-pro-x3-superstrike.json"),
        "logitech-pro-x2-superstrike" => include_str!("../../specs/logitech-pro-x2-superstrike.json"),
        "logitech-pro-x-superlight-2" => include_str!("../../specs/logitech-pro-x-superlight-2.json"),
        "logitech-pro-x-superlight-2-se" => {
            include_str!("../../specs/logitech-pro-x-superlight-2-se.json")
        }
        "logitech-pro-x-superlight-2c" => {
            include_str!("../../specs/logitech-pro-x-superlight-2c.json")
        }
        "logitech-pro-x-superlight-2c-se" => {
            include_str!("../../specs/logitech-pro-x-superlight-2c-se.json")
        }
        "logitech-pro-x-superlight-2-dex" => {
            include_str!("../../specs/logitech-pro-x-superlight-2-dex.json")
        }
        "logitech-pro-x-superlight-2-dex-se" => {
            include_str!("../../specs/logitech-pro-x-superlight-2-dex-se.json")
        }
        "logitech-pro-x-superlight" => include_str!("../../specs/logitech-pro-x-superlight.json"),
        "logitech-pro-2-lightspeed" => include_str!("../../specs/logitech-pro-2-lightspeed.json"),
        "logitech-pro-wireless" => include_str!("../../specs/logitech-pro-wireless.json"),
        "logitech-g-pro-wired" => include_str!("../../specs/logitech-g-pro-wired.json"),
        "logitech-g502-x-plus-2026" => include_str!("../../specs/logitech-g502-x-plus-2026.json"),
        "logitech-g502-x-plus" => include_str!("../../specs/logitech-g502-x-plus.json"),
        "logitech-g502-x-lightspeed" => include_str!("../../specs/logitech-g502-x-lightspeed.json"),
        "logitech-g502-x" => include_str!("../../specs/logitech-g502-x.json"),
        "logitech-g502-lightspeed" => include_str!("../../specs/logitech-g502-lightspeed.json"),
        "logitech-g502-hero" => include_str!("../../specs/logitech-g502-hero.json"),
        "logitech-g502-proteus-spectrum" => {
            include_str!("../../specs/logitech-g502-proteus-spectrum.json")
        }
        "logitech-g305-x-superlight" => include_str!("../../specs/logitech-g305-x-superlight.json"),
        "logitech-g304-x-lightspeed" => include_str!("../../specs/logitech-g304-x-lightspeed.json"),
        "logitech-g305-lightspeed" => include_str!("../../specs/logitech-g305-lightspeed.json"),
        "logitech-g309-lightspeed" => include_str!("../../specs/logitech-g309-lightspeed.json"),
        "logitech-g303-shroud-edition" => {
            include_str!("../../specs/logitech-g303-shroud-edition.json")
        }
        "logitech-g705" => include_str!("../../specs/logitech-g705.json"),
        "logitech-g703-lightspeed" => include_str!("../../specs/logitech-g703-lightspeed.json"),
        "logitech-g903-lightspeed" => include_str!("../../specs/logitech-g903-lightspeed.json"),
        "logitech-g604-lightspeed" => include_str!("../../specs/logitech-g604-lightspeed.json"),
        "logitech-g603-lightspeed" => include_str!("../../specs/logitech-g603-lightspeed.json"),
        "logitech-g403-hero" => include_str!("../../specs/logitech-g403-hero.json"),
        "logitech-g402-hyperion-fury" => include_str!("../../specs/logitech-g402-hyperion-fury.json"),
        "logitech-g203-lightsync" => include_str!("../../specs/logitech-g203-lightsync.json"),
        "logitech-g600-mmo" => include_str!("../../specs/logitech-g600-mmo.json"),
        "razer-deathadder-v4-pro" => include_str!("../../specs/razer-deathadder-v4-pro.json"),
        "razer-deathadder-v3-pro" => include_str!("../../specs/razer-deathadder-v3-pro.json"),
        "razer-deathadder-v3-hyperspeed" => {
            include_str!("../../specs/razer-deathadder-v3-hyperspeed.json")
        }
        "razer-deathadder-v3" => include_str!("../../specs/razer-deathadder-v3.json"),
        "razer-deathadder-v2-x-hyperspeed" => {
            include_str!("../../specs/razer-deathadder-v2-x-hyperspeed.json")
        }
        "razer-deathadder-essential" => include_str!("../../specs/razer-deathadder-essential.json"),
        "razer-viper-v4-pro" => include_str!("../../specs/razer-viper-v4-pro.json"),
        "razer-viper-v3-pro" => include_str!("../../specs/razer-viper-v3-pro.json"),
        "razer-viper-v3-pro-se" => include_str!("../../specs/razer-viper-v3-pro-se.json"),
        "razer-viper-v3-hyperspeed" => include_str!("../../specs/razer-viper-v3-hyperspeed.json"),
        "razer-viper-v2-pro" => include_str!("../../specs/razer-viper-v2-pro.json"),
        "razer-viper-mini-signature-edition" => {
            include_str!("../../specs/razer-viper-mini-signature-edition.json")
        }
        "razer-basilisk-v4-pro" => include_str!("../../specs/razer-basilisk-v4-pro.json"),
        "razer-basilisk-v4-hyperspeed" => {
            include_str!("../../specs/razer-basilisk-v4-hyperspeed.json")
        }
        "razer-basilisk-mobile" => include_str!("../../specs/razer-basilisk-mobile.json"),
        "razer-basilisk-v3-pro-35k" => include_str!("../../specs/razer-basilisk-v3-pro-35k.json"),
        "razer-basilisk-v3-35k" => include_str!("../../specs/razer-basilisk-v3-35k.json"),
        "razer-basilisk-v3-pro" => include_str!("../../specs/razer-basilisk-v3-pro.json"),
        "razer-basilisk-v3-x-hyperspeed" => {
            include_str!("../../specs/razer-basilisk-v3-x-hyperspeed.json")
        }
        "razer-basilisk-v3" => include_str!("../../specs/razer-basilisk-v3.json"),
        "razer-cobra-hyperspeed" => include_str!("../../specs/razer-cobra-hyperspeed.json"),
        "razer-cobra-pro" => include_str!("../../specs/razer-cobra-pro.json"),
        "razer-cobra" => include_str!("../../specs/razer-cobra.json"),
        "razer-naga-v3-pro" => include_str!("../../specs/razer-naga-v3-pro.json"),
        "razer-naga-v2-pro" => include_str!("../../specs/razer-naga-v2-pro.json"),
        "razer-naga-v2-hyperspeed" => include_str!("../../specs/razer-naga-v2-hyperspeed.json"),
        "razer-naga-left-handed-edition" => {
            include_str!("../../specs/razer-naga-left-handed-edition.json")
        }
        "razer-orochi-v2" => include_str!("../../specs/razer-orochi-v2.json"),
        "razer-pro-click-v2" => include_str!("../../specs/razer-pro-click-v2.json"),
        "razer-pro-click-v2-vertical-edition" => {
            include_str!("../../specs/razer-pro-click-v2-vertical-edition.json")
        }
        "razer-pro-click-mini" => include_str!("../../specs/razer-pro-click-mini.json"),
        "razer-boomslang-20th-anniversary-edition" => {
            include_str!("../../specs/razer-boomslang-20th-anniversary-edition.json")
        }
        "pulsar-xlite-wired-2021" => include_str!("../../specs/pulsar-xlite-wired-2021.json"),
        "pulsar-xlite-wireless" => include_str!("../../specs/pulsar-xlite-wireless.json"),
        "pulsar-xlite-v2" => include_str!("../../specs/pulsar-xlite-v2.json"),
        "pulsar-xlite-v2-mini" => include_str!("../../specs/pulsar-xlite-v2-mini.json"),
        "pulsar-xlite-v3-mini" => include_str!("../../specs/pulsar-xlite-v3-mini.json"),
        "pulsar-xlite-v3" => include_str!("../../specs/pulsar-xlite-v3.json"),
        "pulsar-xlite-v3-large" => include_str!("../../specs/pulsar-xlite-v3-large.json"),
        "pulsar-xlite-v3-es" => include_str!("../../specs/pulsar-xlite-v3-es.json"),
        "pulsar-xlite-v3-wired" => include_str!("../../specs/pulsar-xlite-v3-wired.json"),
        "pulsar-xlite-v4-mini" => include_str!("../../specs/pulsar-xlite-v4-mini.json"),
        "pulsar-xlite-v4" => include_str!("../../specs/pulsar-xlite-v4.json"),
        "pulsar-xlite-v4-large" => include_str!("../../specs/pulsar-xlite-v4-large.json"),
        "pulsar-xlite-v4-es-mini" => include_str!("../../specs/pulsar-xlite-v4-es-mini.json"),
        "pulsar-xlite-v4-es" => include_str!("../../specs/pulsar-xlite-v4-es.json"),
        "pulsar-xlite-crazylight-mini" => {
            include_str!("../../specs/pulsar-xlite-crazylight-mini.json")
        }
        "pulsar-xlite-crazylight-medium" => {
            include_str!("../../specs/pulsar-xlite-crazylight-medium.json")
        }
        "pulsar-x2" => include_str!("../../specs/pulsar-x2.json"),
        "pulsar-x2-mini" => include_str!("../../specs/pulsar-x2-mini.json"),
        "pulsar-x2v2" => include_str!("../../specs/pulsar-x2v2.json"),
        "pulsar-x2v2-mini" => include_str!("../../specs/pulsar-x2v2-mini.json"),
        "pulsar-x2-wired" => include_str!("../../specs/pulsar-x2-wired.json"),
        "pulsar-x2-v3-mini" => include_str!("../../specs/pulsar-x2-v3-mini.json"),
        "pulsar-x2-v3" => include_str!("../../specs/pulsar-x2-v3.json"),
        "pulsar-x2-v3-es-mini" => include_str!("../../specs/pulsar-x2-v3-es-mini.json"),
        "pulsar-x2-crazylight-mini" => include_str!("../../specs/pulsar-x2-crazylight-mini.json"),
        "pulsar-x2-crazylight-medium" => {
            include_str!("../../specs/pulsar-x2-crazylight-medium.json")
        }
        "pulsar-x2-crazylight-2-mini" => {
            include_str!("../../specs/pulsar-x2-crazylight-2-mini.json")
        }
        "pulsar-x2-crazylight-2-medium" => {
            include_str!("../../specs/pulsar-x2-crazylight-2-medium.json")
        }
        "pulsar-x2h-mini" => include_str!("../../specs/pulsar-x2h-mini.json"),
        "pulsar-x2h" => include_str!("../../specs/pulsar-x2h.json"),
        "pulsar-x2h-es" => include_str!("../../specs/pulsar-x2h-es.json"),
        "pulsar-x2h-wired" => include_str!("../../specs/pulsar-x2h-wired.json"),
        "pulsar-x2h-v3-mini" => include_str!("../../specs/pulsar-x2h-v3-mini.json"),
        "pulsar-x2h-v3" => include_str!("../../specs/pulsar-x2h-v3.json"),
        "pulsar-x2h-v3-es-mini" => include_str!("../../specs/pulsar-x2h-v3-es-mini.json"),
        "pulsar-x2h-v3-es" => include_str!("../../specs/pulsar-x2h-v3-es.json"),
        "pulsar-x2h-crazylight-mini" => include_str!("../../specs/pulsar-x2h-crazylight-mini.json"),
        "pulsar-x2h-crazylight-medium" => {
            include_str!("../../specs/pulsar-x2h-crazylight-medium.json")
        }
        "pulsar-x2a-mini" => include_str!("../../specs/pulsar-x2a-mini.json"),
        "pulsar-x2a" => include_str!("../../specs/pulsar-x2a.json"),
        "pulsar-x2a-es" => include_str!("../../specs/pulsar-x2a-es.json"),
        "pulsar-x2a-wired" => include_str!("../../specs/pulsar-x2a-wired.json"),
        "pulsar-x2a-v3-mini" => include_str!("../../specs/pulsar-x2a-v3-mini.json"),
        "pulsar-x2a-v3" => include_str!("../../specs/pulsar-x2a-v3.json"),
        "pulsar-x2a-v3-es-mini" => include_str!("../../specs/pulsar-x2a-v3-es-mini.json"),
        "pulsar-x2n-crazylight-mini" => include_str!("../../specs/pulsar-x2n-crazylight-mini.json"),
        "pulsar-x2n-crazylight-medium" => {
            include_str!("../../specs/pulsar-x2n-crazylight-medium.json")
        }
        "pulsar-x2n-crazylight-2-mini" => {
            include_str!("../../specs/pulsar-x2n-crazylight-2-mini.json")
        }
        "pulsar-x2n-crazylight-2-medium" => {
            include_str!("../../specs/pulsar-x2n-crazylight-2-medium.json")
        }
        "pulsar-lab-x2f" => include_str!("../../specs/pulsar-lab-x2f.json"),
        "pulsar-lab-x2f-crazylight" => include_str!("../../specs/pulsar-lab-x2f-crazylight.json"),
        "pulsar-la-2-crazylight" => include_str!("../../specs/pulsar-la-2-crazylight.json"),
        "pulsar-x3-mini" => include_str!("../../specs/pulsar-x3-mini.json"),
        "pulsar-x3" => include_str!("../../specs/pulsar-x3.json"),
        "pulsar-x3-lhd" => include_str!("../../specs/pulsar-x3-lhd.json"),
        "pulsar-x3-crazylight-mini" => include_str!("../../specs/pulsar-x3-crazylight-mini.json"),
        "pulsar-x3-crazylight-medium" => {
            include_str!("../../specs/pulsar-x3-crazylight-medium.json")
        }
        "pulsar-x3-lhd-crazylight-mini" => {
            include_str!("../../specs/pulsar-x3-lhd-crazylight-mini.json")
        }
        "pulsar-x3-lhd-crazylight-medium" => {
            include_str!("../../specs/pulsar-x3-lhd-crazylight-medium.json")
        }
        "pulsar-x5" => include_str!("../../specs/pulsar-x5.json"),
        "pulsar-feinmann-f01" => include_str!("../../specs/pulsar-feinmann-f01.json"),
        "pulsar-es-fs-1" => include_str!("../../specs/pulsar-es-fs-1.json"),
        "pulsar-es-xlite" => include_str!("../../specs/pulsar-es-xlite.json"),
        "pulsar-tenz-signature-edition" => {
            include_str!("../../specs/pulsar-tenz-signature-edition.json")
        }
        "pulsar-tenz-signature-edition-2-0-mini" => {
            include_str!("../../specs/pulsar-tenz-signature-edition-2-0-mini.json")
        }
        "pulsar-tenz-signature-edition-2-0" => {
            include_str!("../../specs/pulsar-tenz-signature-edition-2-0.json")
        }
        "pulsar-zywoo-the-chosen-mouse-mini" => {
            include_str!("../../specs/pulsar-zywoo-the-chosen-mouse-mini.json")
        }
        "pulsar-zywoo-the-chosen-mouse" => {
            include_str!("../../specs/pulsar-zywoo-the-chosen-mouse.json")
        }
        "pulsar-zywoo-the-chosen-mouse-gen-2-mini" => {
            include_str!("../../specs/pulsar-zywoo-the-chosen-mouse-gen-2-mini.json")
        }
        "pulsar-zywoo-the-chosen-mouse-gen-2" => {
            include_str!("../../specs/pulsar-zywoo-the-chosen-mouse-gen-2.json")
        }
        "pulsar-zywoo-the-chosen-mouse-gen-3-mini" => {
            include_str!("../../specs/pulsar-zywoo-the-chosen-mouse-gen-3-mini.json")
        }
        "pulsar-zywoo-the-chosen-mouse-gen-3" => {
            include_str!("../../specs/pulsar-zywoo-the-chosen-mouse-gen-3.json")
        }
        "pulsar-pro-series-jv-x" => include_str!("../../specs/pulsar-pro-series-jv-x.json"),
        "pulsar-pro-series-susanto-x" => {
            include_str!("../../specs/pulsar-pro-series-susanto-x.json")
        }
        "pulsar-pro-series-susanto-x-2-0" => {
            include_str!("../../specs/pulsar-pro-series-susanto-x-2-0.json")
        }
        "pulsar-pro-series-susanto-x-2-0-large" => {
            include_str!("../../specs/pulsar-pro-series-susanto-x-2-0-large.json")
        }
        "pulsar-pro-series-buzz-x" => include_str!("../../specs/pulsar-pro-series-buzz-x.json"),
        "pulsar-pro-series-sta-x" => include_str!("../../specs/pulsar-pro-series-sta-x.json"),
        "pulsar-pro-series-jinggg-x" => include_str!("../../specs/pulsar-pro-series-jinggg-x.json"),
        "pulsar-pro-series-carpe-x" => include_str!("../../specs/pulsar-pro-series-carpe-x.json"),
        "finalmouse-tournament-pro" => include_str!("../../specs/finalmouse-tournament-pro.json"),
        "finalmouse-scream-one" => include_str!("../../specs/finalmouse-scream-one.json"),
        "finalmouse-ultralight-pro" => include_str!("../../specs/finalmouse-ultralight-pro.json"),
        "finalmouse-air58-ninja" => include_str!("../../specs/finalmouse-air58-ninja.json"),
        "finalmouse-ultralight-2-cape-town" => {
            include_str!("../../specs/finalmouse-ultralight-2-cape-town.json")
        }
        "finalmouse-starlight-12-small" => {
            include_str!("../../specs/finalmouse-starlight-12-small.json")
        }
        "finalmouse-starlight-12-medium" => {
            include_str!("../../specs/finalmouse-starlight-12-medium.json")
        }
        "finalmouse-starlight-pro-small" => {
            include_str!("../../specs/finalmouse-starlight-pro-small.json")
        }
        "finalmouse-starlight-pro-medium" => {
            include_str!("../../specs/finalmouse-starlight-pro-medium.json")
        }
        "finalmouse-ultralightx-cheetah" => {
            include_str!("../../specs/finalmouse-ultralightx-cheetah.json")
        }
        "finalmouse-ultralightx-lion" => {
            include_str!("../../specs/finalmouse-ultralightx-lion.json")
        }
        "finalmouse-ultralightx-tiger" => {
            include_str!("../../specs/finalmouse-ultralightx-tiger.json")
        }
        "finalmouse-ulx-competition-small" => {
            include_str!("../../specs/finalmouse-ulx-competition-small.json")
        }
        "finalmouse-ulx-competition-medium" => {
            include_str!("../../specs/finalmouse-ulx-competition-medium.json")
        }
        "finalmouse-ulx-competition-classic" => {
            include_str!("../../specs/finalmouse-ulx-competition-classic.json")
        }
        "finalmouse-slx" => include_str!("../../specs/finalmouse-slx.json"),
        "zowie-u2-ew" => include_str!("../../specs/zowie-u2-ew.json"),
        "zowie-fk2-ew" => include_str!("../../specs/zowie-fk2-ew.json"),
        "zowie-ec1-ew" => include_str!("../../specs/zowie-ec1-ew.json"),
        "zowie-ec2-ew" => include_str!("../../specs/zowie-ec2-ew.json"),
        "zowie-ec3-ew" => include_str!("../../specs/zowie-ec3-ew.json"),
        "zowie-za13-ew" => include_str!("../../specs/zowie-za13-ew.json"),
        "zowie-fk1-dw" => include_str!("../../specs/zowie-fk1-dw.json"),
        "zowie-za12-dw" => include_str!("../../specs/zowie-za12-dw.json"),
        "zowie-ec1-dw" => include_str!("../../specs/zowie-ec1-dw.json"),
        "zowie-ec2-dw" => include_str!("../../specs/zowie-ec2-dw.json"),
        "zowie-ec3-dw" => include_str!("../../specs/zowie-ec3-dw.json"),
        "zowie-u2-dw" => include_str!("../../specs/zowie-u2-dw.json"),
        "zowie-fk2-dw" => include_str!("../../specs/zowie-fk2-dw.json"),
        "zowie-s2-dw" => include_str!("../../specs/zowie-s2-dw.json"),
        "zowie-za13-dw" => include_str!("../../specs/zowie-za13-dw.json"),
        "zowie-u2" => include_str!("../../specs/zowie-u2.json"),
        "zowie-ec1-cw" => include_str!("../../specs/zowie-ec1-cw.json"),
        "zowie-ec2-cw" => include_str!("../../specs/zowie-ec2-cw.json"),
        "zowie-ec3-cw" => include_str!("../../specs/zowie-ec3-cw.json"),
        "zowie-ec1-c" => include_str!("../../specs/zowie-ec1-c.json"),
        "zowie-ec2-c" => include_str!("../../specs/zowie-ec2-c.json"),
        "zowie-ec3-c" => include_str!("../../specs/zowie-ec3-c.json"),
        "zowie-fk1-c" => include_str!("../../specs/zowie-fk1-c.json"),
        "zowie-fk1plus-c" => include_str!("../../specs/zowie-fk1plus-c.json"),
        "zowie-fk2-c" => include_str!("../../specs/zowie-fk2-c.json"),
        "zowie-s1-c" => include_str!("../../specs/zowie-s1-c.json"),
        "zowie-s2-c" => include_str!("../../specs/zowie-s2-c.json"),
        "zowie-za11-c" => include_str!("../../specs/zowie-za11-c.json"),
        "zowie-za12-c" => include_str!("../../specs/zowie-za12-c.json"),
        "zowie-za13-c" => include_str!("../../specs/zowie-za13-c.json"),
        "zowie-ec1-b" => include_str!("../../specs/zowie-ec1-b.json"),
        "zowie-ec2-b" => include_str!("../../specs/zowie-ec2-b.json"),
        "zowie-fk1-b" => include_str!("../../specs/zowie-fk1-b.json"),
        "zowie-fk1plus-b" => include_str!("../../specs/zowie-fk1plus-b.json"),
        "zowie-fk2-b" => include_str!("../../specs/zowie-fk2-b.json"),
        "zowie-s1" => include_str!("../../specs/zowie-s1.json"),
        "zowie-s2" => include_str!("../../specs/zowie-s2.json"),
        "zowie-za11-b" => include_str!("../../specs/zowie-za11-b.json"),
        "zowie-za12-b" => include_str!("../../specs/zowie-za12-b.json"),
        "zowie-za13-b" => include_str!("../../specs/zowie-za13-b.json"),
        "zowie-ec1-a" => include_str!("../../specs/zowie-ec1-a.json"),
        "zowie-ec2-a" => include_str!("../../specs/zowie-ec2-a.json"),
        "zowie-fk1" => include_str!("../../specs/zowie-fk1.json"),
        "zowie-fk1plus" => include_str!("../../specs/zowie-fk1plus.json"),
        "zowie-fk2" => include_str!("../../specs/zowie-fk2.json"),
        "zowie-za11" => include_str!("../../specs/zowie-za11.json"),
        "zowie-za12" => include_str!("../../specs/zowie-za12.json"),
        "zowie-za13" => include_str!("../../specs/zowie-za13.json"),
        "gravastar-mercury-m1-pro" => include_str!("../../specs/gravastar-mercury-m1-pro.json"),
        "gravastar-mercury-m2" => include_str!("../../specs/gravastar-mercury-m2.json"),
        "gravastar-mercury-x" => include_str!("../../specs/gravastar-mercury-x.json"),
        "gravastar-mercury-x-pro" => include_str!("../../specs/gravastar-mercury-x-pro.json"),
        "gravastar-mercury-x-air" => include_str!("../../specs/gravastar-mercury-x-air.json"),
        "vaxee-np-01-ergo-wireless" => include_str!("../../specs/vaxee-np-01-ergo-wireless.json"),
        "vaxee-np-01s-v3-wireless" => include_str!("../../specs/vaxee-np-01s-v3-wireless.json"),
        "vaxee-np-01s-ergo-wireless" => include_str!("../../specs/vaxee-np-01s-ergo-wireless.json"),
        "vaxee-xe-v2-wireless" => include_str!("../../specs/vaxee-xe-v2-wireless.json"),
        "vaxee-np-01s-v2-wireless" => include_str!("../../specs/vaxee-np-01s-v2-wireless.json"),
        "vaxee-e1-wireless" => include_str!("../../specs/vaxee-e1-wireless.json"),
        "vaxee-xe-s-l-wireless" => include_str!("../../specs/vaxee-xe-s-l-wireless.json"),
        "vaxee-xe-s-wireless" => include_str!("../../specs/vaxee-xe-s-wireless.json"),
        "vaxee-np-01-wireless" => include_str!("../../specs/vaxee-np-01-wireless.json"),
        "vaxee-outset-ax-wireless" => include_str!("../../specs/vaxee-outset-ax-wireless.json"),
        "vaxee-np-01s-wireless" => include_str!("../../specs/vaxee-np-01s-wireless.json"),
        "vaxee-xe-wireless" => include_str!("../../specs/vaxee-xe-wireless.json"),
        "vaxee-xe" => include_str!("../../specs/vaxee-xe.json"),
        "vaxee-np-01s" => include_str!("../../specs/vaxee-np-01s.json"),
        "vaxee-outset-ax" => include_str!("../../specs/vaxee-outset-ax.json"),
        "vaxee-np-01" => include_str!("../../specs/vaxee-np-01.json"),
        "sony-inzone-mouse-a" => include_str!("../../specs/sony-inzone-mouse-a.json"),
        "ajazz-aj159-pro" => include_str!("../../specs/ajazz-aj159-pro.json"),
        "ajazz-aj159-apex" => include_str!("../../specs/ajazz-aj159-apex.json"),
        "ajazz-aj179-pro" => include_str!("../../specs/ajazz-aj179-pro.json"),
        "ajazz-aj179-apex" => include_str!("../../specs/ajazz-aj179-apex.json"),
        "ajazz-aj139-v2-max" => include_str!("../../specs/ajazz-aj139-v2-max.json"),
        "ajazz-aj159" => include_str!("../../specs/ajazz-aj159.json"),
        "ajazz-aj159p" => include_str!("../../specs/ajazz-aj159p.json"),
        "ajazz-aj159-mc" => include_str!("../../specs/ajazz-aj159-mc.json"),
        "ajazz-aj159p-mc" => include_str!("../../specs/ajazz-aj159p-mc.json"),
        "ajazz-aj159p-3950" => include_str!("../../specs/ajazz-aj159p-3950.json"),
        "ajazz-aj179" => include_str!("../../specs/ajazz-aj179.json"),
        "ajazz-aj179p" => include_str!("../../specs/ajazz-aj179p.json"),
        "ajazz-aj179p-3950" => include_str!("../../specs/ajazz-aj179p-3950.json"),
        "ajazz-aj179-v2" => include_str!("../../specs/ajazz-aj179-v2.json"),
        "ajazz-aj179-v2-max" => include_str!("../../specs/ajazz-aj179-v2-max.json"),
        "ajazz-aj139-pro" => include_str!("../../specs/ajazz-aj139-pro.json"),
        "ajazz-aj139-v2-pro" => include_str!("../../specs/ajazz-aj139-v2-pro.json"),
        "ajazz-am3" => include_str!("../../specs/ajazz-am3.json"),
        "ajazz-am3-pro" => include_str!("../../specs/ajazz-am3-pro.json"),
        "ajazz-am3-max" => include_str!("../../specs/ajazz-am3-max.json"),
        "ajazz-aj139" => include_str!("../../specs/ajazz-aj139.json"),
        "ajazz-aj139-pro-4k" => include_str!("../../specs/ajazz-aj139-pro-4k.json"),
        "ajazz-aj139-max" => include_str!("../../specs/ajazz-aj139-max.json"),
        "ajazz-aj139-v2-apex" => include_str!("../../specs/ajazz-aj139-v2-apex.json"),
        "ajazz-aj179-v2-titan" => include_str!("../../specs/ajazz-aj179-v2-titan.json"),
        "ajazz-aj199" => include_str!("../../specs/ajazz-aj199.json"),
        "ajazz-aj199-4k" => include_str!("../../specs/ajazz-aj199-4k.json"),
        "ajazz-aj199-mc" => include_str!("../../specs/ajazz-aj199-mc.json"),
        "ajazz-aj199-max" => include_str!("../../specs/ajazz-aj199-max.json"),
        "ajazz-aj199-carbon-fiber" => include_str!("../../specs/ajazz-aj199-carbon-fiber.json"),
        "ajazz-aj200-nl-ai-mc" => include_str!("../../specs/ajazz-aj200-nl-ai-mc.json"),
        "ajazz-aj200p-nl-ai-mc" => include_str!("../../specs/ajazz-aj200p-nl-ai-mc.json"),
        "ajazz-aj200-nl-ai-pro-plus" => include_str!("../../specs/ajazz-aj200-nl-ai-pro-plus.json"),
        "ajazz-aj200p-nl-ai-ultra" => include_str!("../../specs/ajazz-aj200p-nl-ai-ultra.json"),
        "ajazz-aj200p-nl-ai-ultra-plus" => include_str!("../../specs/ajazz-aj200p-nl-ai-ultra-plus.json"),
        "ajazz-aj200p-nl-ai-ultra-3955" => include_str!("../../specs/ajazz-aj200p-nl-ai-ultra-3955.json"),
        "ajazz-aj200p-ai-master" => include_str!("../../specs/ajazz-aj200p-ai-master.json"),
        "ajazz-aj200p-nl-ai-s-ultra" => include_str!("../../specs/ajazz-aj200p-nl-ai-s-ultra.json"),
        "ajazz-aj139-v2-mc" => include_str!("../../specs/ajazz-aj139-v2-mc.json"),
        "ajazz-aj139p-v3-mc" => include_str!("../../specs/ajazz-aj139p-v3-mc.json"),
        "ajazz-aj139p-v3-max" => include_str!("../../specs/ajazz-aj139p-v3-max.json"),
        "ajazz-aj139-ai-se" => include_str!("../../specs/ajazz-aj139-ai-se.json"),
        "ajazz-aj159-v2-se" => include_str!("../../specs/ajazz-aj159-v2-se.json"),
        "ajazz-aj179p-v3-mc" => include_str!("../../specs/ajazz-aj179p-v3-mc.json"),
        "ajazz-aj039-v2" => include_str!("../../specs/ajazz-aj039-v2.json"),
        "ajazz-aj039-v3" => include_str!("../../specs/ajazz-aj039-v3.json"),
        "ajazz-nj07" => include_str!("../../specs/ajazz-nj07.json"),
        "ajazz-nj07-mc" => include_str!("../../specs/ajazz-nj07-mc.json"),
        "ajazz-nj07-mc-pro" => include_str!("../../specs/ajazz-nj07-mc-pro.json"),
        "ajazz-nj07-v2" => include_str!("../../specs/ajazz-nj07-v2.json"),
        "ajazz-nj08" => include_str!("../../specs/ajazz-nj08.json"),
        "ajazz-nj08-mc" => include_str!("../../specs/ajazz-nj08-mc.json"),
        "ajazz-nj08-mc-pro" => include_str!("../../specs/ajazz-nj08-mc-pro.json"),
        "ajazz-nj08-v2" => include_str!("../../specs/ajazz-nj08-v2.json"),
        "ajazz-nj08p-se" => include_str!("../../specs/ajazz-nj08p-se.json"),
        "ajazz-aj159-nl" => include_str!("../../specs/ajazz-aj159-nl.json"),
        "ajazz-aj159-nlp" => include_str!("../../specs/ajazz-aj159-nlp.json"),
        "ajazz-aj179-nl" => include_str!("../../specs/ajazz-aj179-nl.json"),
        "ajazz-aj179-nlp" => include_str!("../../specs/ajazz-aj179-nlp.json"),
        "ajazz-aj179-v2-nl" => include_str!("../../specs/ajazz-aj179-v2-nl.json"),
        "ajazz-aj179-v2-nlp" => include_str!("../../specs/ajazz-aj179-v2-nlp.json"),
        "ajazz-aj139-v2-nl" => include_str!("../../specs/ajazz-aj139-v2-nl.json"),
        "ajazz-aj139-v2-nlp" => include_str!("../../specs/ajazz-aj139-v2-nlp.json"),
        "ajazz-aj159-v2" => include_str!("../../specs/ajazz-aj159-v2.json"),
        "ajazz-aj159-v2-mc" => include_str!("../../specs/ajazz-aj159-v2-mc.json"),
        "ajazz-aj159-v2-max" => include_str!("../../specs/ajazz-aj159-v2-max.json"),
        "ajazz-aj159-v2-ultra" => include_str!("../../specs/ajazz-aj159-v2-ultra.json"),
        "ajazz-aj159-v2-ultra-3955" => include_str!("../../specs/ajazz-aj159-v2-ultra-3955.json"),
        "scyrox-v8" => include_str!("../../specs/scyrox-v8.json"),
        "scyrox-v6" => include_str!("../../specs/scyrox-v6.json"),
        "scyrox-v8s" => include_str!("../../specs/scyrox-v8s.json"),
        "scyrox-v6s" => include_str!("../../specs/scyrox-v6s.json"),
        "scyrox-v12m" => include_str!("../../specs/scyrox-v12m.json"),
        "scyrox-v12l" => include_str!("../../specs/scyrox-v12l.json"),
        "steelseries-sensei-pro" => include_str!("../../specs/steelseries-sensei-pro.json"),
        "steelseries-sensei-pro-mini" => include_str!("../../specs/steelseries-sensei-pro-mini.json"),
        "steelseries-rival-pro" => include_str!("../../specs/steelseries-rival-pro.json"),
        "steelseries-rival-pro-mini" => include_str!("../../specs/steelseries-rival-pro-mini.json"),
        "steelseries-aerox-3-wireless-gen-2" => include_str!("../../specs/steelseries-aerox-3-wireless-gen-2.json"),
        "steelseries-rival-3-gen-2" => include_str!("../../specs/steelseries-rival-3-gen-2.json"),
        "steelseries-rival-3-wireless-gen-2" => include_str!("../../specs/steelseries-rival-3-wireless-gen-2.json"),
        "steelseries-aerox-3-2022" => include_str!("../../specs/steelseries-aerox-3-2022.json"),
        "steelseries-aerox-3-wireless-2022" => include_str!("../../specs/steelseries-aerox-3-wireless-2022.json"),
        "steelseries-aerox-5" => include_str!("../../specs/steelseries-aerox-5.json"),
        "steelseries-aerox-5-wireless" => include_str!("../../specs/steelseries-aerox-5-wireless.json"),
        "steelseries-aerox-9-wireless" => include_str!("../../specs/steelseries-aerox-9-wireless.json"),
        "steelseries-prime" => include_str!("../../specs/steelseries-prime.json"),
        "steelseries-prime-plus" => include_str!("../../specs/steelseries-prime-plus.json"),
        "steelseries-prime-mini" => include_str!("../../specs/steelseries-prime-mini.json"),
        "steelseries-prime-wireless" => include_str!("../../specs/steelseries-prime-wireless.json"),
        "steelseries-prime-mini-wireless" => include_str!("../../specs/steelseries-prime-mini-wireless.json"),
        "steelseries-rival-3" => include_str!("../../specs/steelseries-rival-3.json"),
        "steelseries-rival-3-wireless" => include_str!("../../specs/steelseries-rival-3-wireless.json"),
        "steelseries-rival-5" => include_str!("../../specs/steelseries-rival-5.json"),
        "steelseries-sensei-ten" => include_str!("../../specs/steelseries-sensei-ten.json"),
        "steelseries-rival-600" => include_str!("../../specs/steelseries-rival-600.json"),
        "steelseries-rival-650-wireless" => include_str!("../../specs/steelseries-rival-650-wireless.json"),
        "steelseries-rival-710" => include_str!("../../specs/steelseries-rival-710.json"),
        "steelseries-rival-310" => include_str!("../../specs/steelseries-rival-310.json"),
        "steelseries-sensei-310" => include_str!("../../specs/steelseries-sensei-310.json"),
        "steelseries-rival-110" => include_str!("../../specs/steelseries-rival-110.json"),
        "steelseries-rival-106" => include_str!("../../specs/steelseries-rival-106.json"),
        "steelseries-rival-105" => include_str!("../../specs/steelseries-rival-105.json"),
        "steelseries-rival-300s" => include_str!("../../specs/steelseries-rival-300s.json"),
        "steelseries-rival-500" => include_str!("../../specs/steelseries-rival-500.json"),
        "steelseries-rival-700" => include_str!("../../specs/steelseries-rival-700.json"),
        "steelseries-rival-300" => include_str!("../../specs/steelseries-rival-300.json"),
        "steelseries-rival-100" => include_str!("../../specs/steelseries-rival-100.json"),
        "wallhack-m-001" => include_str!("../../specs/wallhack-m-001.json"),
        "waizowl-triaina" => include_str!("../../specs/waizowl-triaina.json"),
        "waizowl-cloud-ultra" => include_str!("../../specs/waizowl-cloud-ultra.json"),
        "waizowl-ogm-cloud-xs" => include_str!("../../specs/waizowl-ogm-cloud-xs.json"),
        "waizowl-ogm-cloud-3950" => include_str!("../../specs/waizowl-ogm-cloud-3950.json"),
        "waizowl-ogm-pro-v2" => include_str!("../../specs/waizowl-ogm-pro-v2.json"),
        "waizowl-ogm-cloud" => include_str!("../../specs/waizowl-ogm-cloud.json"),
        "waizowl-ogm-pro" => include_str!("../../specs/waizowl-ogm-pro.json"),
        "waizowl-ogm-one" => include_str!("../../specs/waizowl-ogm-one.json"),
        "vgn-dragonfly-f1-pro" => include_str!("../../specs/vgn-dragonfly-f1-pro.json"),
        "vgn-dragonfly-f1-pro-max" => include_str!("../../specs/vgn-dragonfly-f1-pro-max.json"),
        "vgn-dragonfly-f1-moba" => include_str!("../../specs/vgn-dragonfly-f1-moba.json"),
        "vgn-dragonfly-f1-se" => include_str!("../../specs/vgn-dragonfly-f1-se.json"),
        "vgn-dragonfly-f1-v2-se" => include_str!("../../specs/vgn-dragonfly-f1-v2-se.json"),
        "vgn-dragonfly-f1-v2-se-plus" => include_str!("../../specs/vgn-dragonfly-f1-v2-se-plus.json"),
        "vgn-dragonfly-f1-v2-pro" => include_str!("../../specs/vgn-dragonfly-f1-v2-pro.json"),
        "vgn-dragonfly-f1-v2-pro-plus" => include_str!("../../specs/vgn-dragonfly-f1-v2-pro-plus.json"),
        "vgn-dragonfly-f1-v2-pro-max" => include_str!("../../specs/vgn-dragonfly-f1-v2-pro-max.json"),
        "vgn-dragonfly-f1-v5-turbo" => include_str!("../../specs/vgn-dragonfly-f1-v5-turbo.json"),
        "vgn-dragonfly-f1-v5-turbo-plus" => include_str!("../../specs/vgn-dragonfly-f1-v5-turbo-plus.json"),
        "vgn-dragonfly-f1-v5-ultra" => include_str!("../../specs/vgn-dragonfly-f1-v5-ultra.json"),
        "vgn-dragonfly-f2-pro-max" => include_str!("../../specs/vgn-dragonfly-f2-pro-max.json"),
        "vgn-dragonfly-f2-ultra-plus" => include_str!("../../specs/vgn-dragonfly-f2-ultra-plus.json"),
        "vgn-dragonfly-f2-master" => include_str!("../../specs/vgn-dragonfly-f2-master.json"),
        "vgn-dragonfly-f2-master-plus" => include_str!("../../specs/vgn-dragonfly-f2-master-plus.json"),
        "vgn-dragonfly-f2-master-gt" => include_str!("../../specs/vgn-dragonfly-f2-master-gt.json"),
        "vgn-dragonfly-f2-turbo" => include_str!("../../specs/vgn-dragonfly-f2-turbo.json"),
        "vgn-dragonfly-f2-turbo-plus" => include_str!("../../specs/vgn-dragonfly-f2-turbo-plus.json"),
        "vgn-dragonfly-y2-pro" => include_str!("../../specs/vgn-dragonfly-y2-pro.json"),
        "vgn-dragonfly-y2-pro-plus" => include_str!("../../specs/vgn-dragonfly-y2-pro-plus.json"),
        "vgn-dragonfly-y2-ultra" => include_str!("../../specs/vgn-dragonfly-y2-ultra.json"),
        "vgn-dragonfly-y2-ultra-plus" => include_str!("../../specs/vgn-dragonfly-y2-ultra-plus.json"),
        "vgn-dragonfly-y2-pro-max" => include_str!("../../specs/vgn-dragonfly-y2-pro-max.json"),
        "vgn-dragonfly-y2-master" => include_str!("../../specs/vgn-dragonfly-y2-master.json"),
        "vgn-dragonfly-y2-master-plus" => include_str!("../../specs/vgn-dragonfly-y2-master-plus.json"),
        "vgn-dragonfly-y2-v2-plus" => include_str!("../../specs/vgn-dragonfly-y2-v2-plus.json"),
        "vgn-dragonfly-y2-v2-pro" => include_str!("../../specs/vgn-dragonfly-y2-v2-pro.json"),
        "vgn-dragonfly-y2-v2-pro-max" => include_str!("../../specs/vgn-dragonfly-y2-v2-pro-max.json"),
        "vgn-dragonfly-y2-v2-master-gt" => include_str!("../../specs/vgn-dragonfly-y2-v2-master-gt.json"),
        "vgn-dragonfly-3-se" => include_str!("../../specs/vgn-dragonfly-3-se.json"),
        "vgn-dragonfly-3-pro" => include_str!("../../specs/vgn-dragonfly-3-pro.json"),
        "vgn-dragonfly-3-pro-max" => include_str!("../../specs/vgn-dragonfly-3-pro-max.json"),
        "vgn-dragonfly-3-master" => include_str!("../../specs/vgn-dragonfly-3-master.json"),
        "vgn-dragonfly-3-master-plus" => include_str!("../../specs/vgn-dragonfly-3-master-plus.json"),
        "vgn-dragonfly-3-ultra" => include_str!("../../specs/vgn-dragonfly-3-ultra.json"),
        "vgn-dragonfly-3-master-gt" => include_str!("../../specs/vgn-dragonfly-3-master-gt.json"),
        "vgn-dragonfly-3-turbo" => include_str!("../../specs/vgn-dragonfly-3-turbo.json"),
        "vgn-dragonfly-3-turbo-plus" => include_str!("../../specs/vgn-dragonfly-3-turbo-plus.json"),
        "vgn-dragonfly-3-mini-turbo" => include_str!("../../specs/vgn-dragonfly-3-mini-turbo.json"),
        "vgn-dragonfly-3-mini-turbo-plus" => include_str!("../../specs/vgn-dragonfly-3-mini-turbo-plus.json"),
        "vgn-dragonfly-king" => include_str!("../../specs/vgn-dragonfly-king.json"),
        "vgn-falcon-3-extreme" => include_str!("../../specs/vgn-falcon-3-extreme.json"),
        "vgn-falcon-3-extreme-plus" => include_str!("../../specs/vgn-falcon-3-extreme-plus.json"),
        "pwnage-vanta" => include_str!("../../specs/pwnage-vanta.json"),
        "pwnage-ultra-custom-pro-symm-3" => include_str!("../../specs/pwnage-ultra-custom-pro-symm-3.json"),
        "pwnage-trinity-cf" => include_str!("../../specs/pwnage-trinity-cf.json"),
        "pwnage-stormbreaker-v3" => include_str!("../../specs/pwnage-stormbreaker-v3.json"),
        "pwnage-stormbreaker-max-cf" => include_str!("../../specs/pwnage-stormbreaker-max-cf.json"),
        "pwnage-stormbreaker-v2" => include_str!("../../specs/pwnage-stormbreaker-v2.json"),
        "pwnage-stormbreaker" => include_str!("../../specs/pwnage-stormbreaker.json"),
        "pwnage-ultra-custom-wireless-ambi" => include_str!("../../specs/pwnage-ultra-custom-wireless-ambi.json"),
        "pwnage-ultra-custom-wireless-ergo-gen-2" => include_str!("../../specs/pwnage-ultra-custom-wireless-ergo-gen-2.json"),
        "pwnage-ultra-custom-wireless-symm-1-gen-2" => include_str!("../../specs/pwnage-ultra-custom-wireless-symm-1-gen-2.json"),
        "pwnage-ultra-custom-wireless-symm-2" => include_str!("../../specs/pwnage-ultra-custom-wireless-symm-2.json"),
        "pwnage-ultra-custom-wired-symm-2" => include_str!("../../specs/pwnage-ultra-custom-wired-symm-2.json"),
        "pwnage-ultra-custom-wired-symm" => include_str!("../../specs/pwnage-ultra-custom-wired-symm.json"),
        "pwnage-ultra-custom-wireless-symm" => include_str!("../../specs/pwnage-ultra-custom-wireless-symm.json"),
        "pwnage-ultra-custom-wired-ergo" => include_str!("../../specs/pwnage-ultra-custom-wired-ergo.json"),
        "pwnage-ultra-custom-wireless-ergo" => include_str!("../../specs/pwnage-ultra-custom-wireless-ergo.json"),
        "pwnage-altier" => include_str!("../../specs/pwnage-altier.json"),
        "mchose-a5-ultra" => include_str!("../../specs/mchose-a5-ultra.json"),
        "mchose-a5-v2-ultra" => include_str!("../../specs/mchose-a5-v2-ultra.json"),
        "mchose-a5-v3" => include_str!("../../specs/mchose-a5-v3.json"),
        "mchose-ax5-v2" => include_str!("../../specs/mchose-ax5-v2.json"),
        "mchose-a7" => include_str!("../../specs/mchose-a7.json"),
        "mchose-a7-pro" => include_str!("../../specs/mchose-a7-pro.json"),
        "mchose-a7-ultra" => include_str!("../../specs/mchose-a7-ultra.json"),
        "mchose-a7-ultra-re" => include_str!("../../specs/mchose-a7-ultra-re.json"),
        "mchose-a7-v2-pro" => include_str!("../../specs/mchose-a7-v2-pro.json"),
        "mchose-a7-v2-ultra" => include_str!("../../specs/mchose-a7-v2-ultra.json"),
        "mchose-a7x-ultra" => include_str!("../../specs/mchose-a7x-ultra.json"),
        "mchose-l7" => include_str!("../../specs/mchose-l7.json"),
        "mchose-l7-pro" => include_str!("../../specs/mchose-l7-pro.json"),
        "mchose-l7-ultra" => include_str!("../../specs/mchose-l7-ultra.json"),
        "mchose-l7-pro-plus" => include_str!("../../specs/mchose-l7-pro-plus.json"),
        "mchose-l7-ultra-plus" => include_str!("../../specs/mchose-l7-ultra-plus.json"),
        "mchose-m7" => include_str!("../../specs/mchose-m7.json"),
        "mchose-m7-pro" => include_str!("../../specs/mchose-m7-pro.json"),
        "mchose-m7-ultra" => include_str!("../../specs/mchose-m7-ultra.json"),
        "mchose-k7-ultra" => include_str!("../../specs/mchose-k7-ultra.json"),
        "mchose-g3-ultra" => include_str!("../../specs/mchose-g3-ultra.json"),
        "mchose-a5-v3-pro" => include_str!("../../specs/mchose-a5-v3-pro.json"),
        "mchose-a5-v3-ultra-plus" => include_str!("../../specs/mchose-a5-v3-ultra-plus.json"),
        "mchose-a7-v3" => include_str!("../../specs/mchose-a7-v3.json"),
        "mchose-a7-v3-pro" => include_str!("../../specs/mchose-a7-v3-pro.json"),
        "mchose-a7-v3-ultra-plus" => include_str!("../../specs/mchose-a7-v3-ultra-plus.json"),
        "mchose-k7-v2-pro" => include_str!("../../specs/mchose-k7-v2-pro.json"),
        "mchose-k7-v2-pro-plus" => include_str!("../../specs/mchose-k7-v2-pro-plus.json"),
        "mchose-k7-v2-ultra-plus" => include_str!("../../specs/mchose-k7-v2-ultra-plus.json"),
        "mchose-k5-pro" => include_str!("../../specs/mchose-k5-pro.json"),
        "mchose-k5-ultra" => include_str!("../../specs/mchose-k5-ultra.json"),
        "mchose-v7" => include_str!("../../specs/mchose-v7.json"),
        "mchose-v7-pro" => include_str!("../../specs/mchose-v7-pro.json"),
        "mchose-g3-v3" => include_str!("../../specs/mchose-g3-v3.json"),
        "mchose-g3-a" => include_str!("../../specs/mchose-g3-a.json"),
        "mchose-g3-v2" => include_str!("../../specs/mchose-g3-v2.json"),
        "mchose-g3-v2-pro" => include_str!("../../specs/mchose-g3-v2-pro.json"),
        "mchose-g7" => include_str!("../../specs/mchose-g7.json"),
        "mchose-g7-pro" => include_str!("../../specs/mchose-g7-pro.json"),
        "mchose-g7-max" => include_str!("../../specs/mchose-g7-max.json"),
        "mchose-a5-pro" => include_str!("../../specs/mchose-a5-pro.json"),
        "mchose-a5-pro-max" => include_str!("../../specs/mchose-a5-pro-max.json"),
        "mchose-ax5-pro" => include_str!("../../specs/mchose-ax5-pro.json"),
        "mchose-ax5-pro-max" => include_str!("../../specs/mchose-ax5-pro-max.json"),
        "asus-rog-chakram" => include_str!("../../specs/asus-rog-chakram.json"),
        "asus-rog-chakram-core" => include_str!("../../specs/asus-rog-chakram-core.json"),
        "asus-rog-chakram-x" => include_str!("../../specs/asus-rog-chakram-x.json"),
        "asus-rog-chakram-x-origin" => include_str!("../../specs/asus-rog-chakram-x-origin.json"),
        "asus-rog-gladius-ii" => include_str!("../../specs/asus-rog-gladius-ii.json"),
        "asus-rog-gladius-ii-core" => include_str!("../../specs/asus-rog-gladius-ii-core.json"),
        "asus-rog-gladius-ii-origin" => include_str!("../../specs/asus-rog-gladius-ii-origin.json"),
        "asus-rog-gladius-ii-wireless" => include_str!("../../specs/asus-rog-gladius-ii-wireless.json"),
        "asus-rog-gladius-iii" => include_str!("../../specs/asus-rog-gladius-iii.json"),
        "asus-rog-gladius-iii-core" => include_str!("../../specs/asus-rog-gladius-iii-core.json"),
        "asus-rog-gladius-iii-wireless" => include_str!("../../specs/asus-rog-gladius-iii-wireless.json"),
        "asus-rog-gladius-iii-wireless-aimpoint" => include_str!("../../specs/asus-rog-gladius-iii-wireless-aimpoint.json"),
        "asus-rog-gladius-iv-ace" => include_str!("../../specs/asus-rog-gladius-iv-ace.json"),
        "asus-rog-gladius-iv-ace-max" => include_str!("../../specs/asus-rog-gladius-iv-ace-max.json"),
        "asus-rog-gx860-buzzard" => include_str!("../../specs/asus-rog-gx860-buzzard.json"),
        "asus-rog-harpe-ace-aim-lab-edition" => include_str!("../../specs/asus-rog-harpe-ace-aim-lab-edition.json"),
        "asus-rog-harpe-ace-extreme" => include_str!("../../specs/asus-rog-harpe-ace-extreme.json"),
        "asus-rog-harpe-ace-mini" => include_str!("../../specs/asus-rog-harpe-ace-mini.json"),
        "asus-rog-harpe-ii-ace" => include_str!("../../specs/asus-rog-harpe-ii-ace.json"),
        "asus-rog-harpe-ii-ace-mini" => include_str!("../../specs/asus-rog-harpe-ii-ace-mini.json"),
        "asus-rog-harpe-ii-extreme-edition-20" => include_str!("../../specs/asus-rog-harpe-ii-extreme-edition-20.json"),
        "asus-rog-harpe-mini-core" => include_str!("../../specs/asus-rog-harpe-mini-core.json"),
        "asus-rog-keris" => include_str!("../../specs/asus-rog-keris.json"),
        "asus-rog-keris-ii-ace" => include_str!("../../specs/asus-rog-keris-ii-ace.json"),
        "asus-rog-keris-ii-origin" => include_str!("../../specs/asus-rog-keris-ii-origin.json"),
        "asus-rog-keris-wireless" => include_str!("../../specs/asus-rog-keris-wireless.json"),
        "asus-rog-keris-wireless-aimpoint" => include_str!("../../specs/asus-rog-keris-wireless-aimpoint.json"),
        "asus-rog-pugio" => include_str!("../../specs/asus-rog-pugio.json"),
        "asus-rog-pugio-ii" => include_str!("../../specs/asus-rog-pugio-ii.json"),
        "asus-rog-spatha" => include_str!("../../specs/asus-rog-spatha.json"),
        "asus-rog-spatha-x" => include_str!("../../specs/asus-rog-spatha-x.json"),
        "asus-rog-spatha-x-65k" => include_str!("../../specs/asus-rog-spatha-x-65k.json"),
        "asus-rog-strix-carry" => include_str!("../../specs/asus-rog-strix-carry.json"),
        "asus-rog-strix-evolve" => include_str!("../../specs/asus-rog-strix-evolve.json"),
        "asus-rog-strix-impact" => include_str!("../../specs/asus-rog-strix-impact.json"),
        "asus-rog-strix-impact-ii" => include_str!("../../specs/asus-rog-strix-impact-ii.json"),
        "asus-rog-strix-impact-ii-wireless" => include_str!("../../specs/asus-rog-strix-impact-ii-wireless.json"),
        "asus-rog-strix-impact-iii" => include_str!("../../specs/asus-rog-strix-impact-iii.json"),
        "asus-rog-strix-impact-iii-wireless" => include_str!("../../specs/asus-rog-strix-impact-iii-wireless.json"),
        "darmoshark-air28" => include_str!("../../specs/darmoshark-air28.json"),
        "darmoshark-gn1" => include_str!("../../specs/darmoshark-gn1.json"),
        "darmoshark-m1" => include_str!("../../specs/darmoshark-m1.json"),
        "darmoshark-m2" => include_str!("../../specs/darmoshark-m2.json"),
        "darmoshark-m2-air" => include_str!("../../specs/darmoshark-m2-air.json"),
        "darmoshark-m2-pro" => include_str!("../../specs/darmoshark-m2-pro.json"),
        "darmoshark-m2-se" => include_str!("../../specs/darmoshark-m2-se.json"),
        "darmoshark-m3" => include_str!("../../specs/darmoshark-m3.json"),
        "darmoshark-m3-4k" => include_str!("../../specs/darmoshark-m3-4k.json"),
        "darmoshark-m3-micro" => include_str!("../../specs/darmoshark-m3-micro.json"),
        "darmoshark-m3-micro-pro" => include_str!("../../specs/darmoshark-m3-micro-pro.json"),
        "darmoshark-m3-micro-v2" => include_str!("../../specs/darmoshark-m3-micro-v2.json"),
        "darmoshark-m3-pro" => include_str!("../../specs/darmoshark-m3-pro.json"),
        "darmoshark-m3-pro-max" => include_str!("../../specs/darmoshark-m3-pro-max.json"),
        "darmoshark-m3-ultra" => include_str!("../../specs/darmoshark-m3-ultra.json"),
        "darmoshark-m3-v2" => include_str!("../../specs/darmoshark-m3-v2.json"),
        "darmoshark-m3-xs" => include_str!("../../specs/darmoshark-m3-xs.json"),
        "darmoshark-m3-xs-pro" => include_str!("../../specs/darmoshark-m3-xs-pro.json"),
        "darmoshark-m3s" => include_str!("../../specs/darmoshark-m3s.json"),
        "darmoshark-m3s-max" => include_str!("../../specs/darmoshark-m3s-max.json"),
        "darmoshark-m3s-pro" => include_str!("../../specs/darmoshark-m3s-pro.json"),
        "darmoshark-m5" => include_str!("../../specs/darmoshark-m5.json"),
        "darmoshark-m5-air" => include_str!("../../specs/darmoshark-m5-air.json"),
        "darmoshark-m5-air-v2" => include_str!("../../specs/darmoshark-m5-air-v2.json"),
        "darmoshark-m5-pro" => include_str!("../../specs/darmoshark-m5-pro.json"),
        "darmoshark-m5-v2" => include_str!("../../specs/darmoshark-m5-v2.json"),
        "darmoshark-m6" => include_str!("../../specs/darmoshark-m6.json"),
        "darmoshark-m6-ultra" => include_str!("../../specs/darmoshark-m6-ultra.json"),
        "darmoshark-m9" => include_str!("../../specs/darmoshark-m9.json"),
        "darmoshark-n1" => include_str!("../../specs/darmoshark-n1.json"),
        "darmoshark-n1-6400" => include_str!("../../specs/darmoshark-n1-6400.json"),
        "darmoshark-n3" => include_str!("../../specs/darmoshark-n3.json"),
        "darmoshark-n3-pro" => include_str!("../../specs/darmoshark-n3-pro.json"),
        "darmoshark-n5" => include_str!("../../specs/darmoshark-n5.json"),
        "darmoshark-n7" => include_str!("../../specs/darmoshark-n7.json"),
        "darmoshark-n7-max" => include_str!("../../specs/darmoshark-n7-max.json"),
        "g-wolves-fen-max-asym-8k" => include_str!("../../specs/g-wolves-fen-max-asym-8k.json"),
        "g-wolves-fenrir-asym-8k" => include_str!("../../specs/g-wolves-fenrir-asym-8k.json"),
        "g-wolves-fenrir-max-8k" => include_str!("../../specs/g-wolves-fenrir-max-8k.json"),
        "g-wolves-fenrir-pro-8k" => include_str!("../../specs/g-wolves-fenrir-pro-8k.json"),
        "g-wolves-g302" => include_str!("../../specs/g-wolves-g302.json"),
        "g-wolves-g602-wired" => include_str!("../../specs/g-wolves-g602-wired.json"),
        "g-wolves-g602-wireless" => include_str!("../../specs/g-wolves-g602-wireless.json"),
        "g-wolves-hati-htm-ace-wired" => include_str!("../../specs/g-wolves-hati-htm-ace-wired.json"),
        "g-wolves-hati-htm-classic-wired" => include_str!("../../specs/g-wolves-hati-htm-classic-wired.json"),
        "g-wolves-hati-m-ace-wireless" => include_str!("../../specs/g-wolves-hati-m-ace-wireless.json"),
        "g-wolves-hati-s-ace-wireless" => include_str!("../../specs/g-wolves-hati-s-ace-wireless.json"),
        "g-wolves-hati-s-classic-wired" => include_str!("../../specs/g-wolves-hati-s-classic-wired.json"),
        "g-wolves-hati-s-classic-wireless" => include_str!("../../specs/g-wolves-hati-s-classic-wireless.json"),
        "g-wolves-hati-s-hts-ace-wired" => include_str!("../../specs/g-wolves-hati-s-hts-ace-wired.json"),
        "g-wolves-hati-s-open-source-wireless" => include_str!("../../specs/g-wolves-hati-s-open-source-wireless.json"),
        "g-wolves-hsk-plus-4k" => include_str!("../../specs/g-wolves-hsk-plus-4k.json"),
        "g-wolves-hsk-plus-ace-2" => include_str!("../../specs/g-wolves-hsk-plus-ace-2.json"),
        "g-wolves-hsk-plus-lite" => include_str!("../../specs/g-wolves-hsk-plus-lite.json"),
        "g-wolves-hsk-plus-wireless" => include_str!("../../specs/g-wolves-hsk-plus-wireless.json"),
        "g-wolves-hsk-pro-4k" => include_str!("../../specs/g-wolves-hsk-pro-4k.json"),
        "g-wolves-hsk-pro-ace" => include_str!("../../specs/g-wolves-hsk-pro-ace.json"),
        "g-wolves-hsk-pro-v2-8k" => include_str!("../../specs/g-wolves-hsk-pro-v2-8k.json"),
        "g-wolves-hsk-wired" => include_str!("../../specs/g-wolves-hsk-wired.json"),
        "g-wolves-ht-s2-8k" => include_str!("../../specs/g-wolves-ht-s2-8k.json"),
        "g-wolves-ht-s2-pro-8k" => include_str!("../../specs/g-wolves-ht-s2-pro-8k.json"),
        "g-wolves-htm-plus-8k" => include_str!("../../specs/g-wolves-htm-plus-8k.json"),
        "g-wolves-htr-8k" => include_str!("../../specs/g-wolves-htr-8k.json"),
        "g-wolves-htr-pro-8k" => include_str!("../../specs/g-wolves-htr-pro-8k.json"),
        "g-wolves-hts-plus-4k" => include_str!("../../specs/g-wolves-hts-plus-4k.json"),
        "g-wolves-hts-plus-8k" => include_str!("../../specs/g-wolves-hts-plus-8k.json"),
        "g-wolves-hts-plus-ace" => include_str!("../../specs/g-wolves-hts-plus-ace.json"),
        "g-wolves-hts-plus-classic" => include_str!("../../specs/g-wolves-hts-plus-classic.json"),
        "g-wolves-hts-plus-pro-8k" => include_str!("../../specs/g-wolves-hts-plus-pro-8k.json"),
        "g-wolves-hts-ultra-8k" => include_str!("../../specs/g-wolves-hts-ultra-8k.json"),
        "g-wolves-htx-4k" => include_str!("../../specs/g-wolves-htx-4k.json"),
        "g-wolves-htx-8k" => include_str!("../../specs/g-wolves-htx-8k.json"),
        "g-wolves-htx-ace" => include_str!("../../specs/g-wolves-htx-ace.json"),
        "g-wolves-htx-mini-8k" => include_str!("../../specs/g-wolves-htx-mini-8k.json"),
        "g-wolves-htx-mini-asym-8k" => include_str!("../../specs/g-wolves-htx-mini-asym-8k.json"),
        "g-wolves-htx-ultra-8k" => include_str!("../../specs/g-wolves-htx-ultra-8k.json"),
        "g-wolves-lupine-ii-8k" => include_str!("../../specs/g-wolves-lupine-ii-8k.json"),
        "g-wolves-lycan-8k" => include_str!("../../specs/g-wolves-lycan-8k.json"),
        "g-wolves-skoll-mini-sk-s-wired" => include_str!("../../specs/g-wolves-skoll-mini-sk-s-wired.json"),
        "g-wolves-skoll-sk-l-wired" => include_str!("../../specs/g-wolves-skoll-sk-l-wired.json"),
        "g-wolves-vuk-8k" => include_str!("../../specs/g-wolves-vuk-8k.json"),
        "g-wolves-warg-8k" => include_str!("../../specs/g-wolves-warg-8k.json"),
        "keychron-bm22" => include_str!("../../specs/keychron-bm22.json"),
        "keychron-bm24" => include_str!("../../specs/keychron-bm24.json"),
        "keychron-bm25" => include_str!("../../specs/keychron-bm25.json"),
        "keychron-bm27" => include_str!("../../specs/keychron-bm27.json"),
        "keychron-g24-he-haptic" => include_str!("../../specs/keychron-g24-he-haptic.json"),
        "keychron-g3" => include_str!("../../specs/keychron-g3.json"),
        "keychron-g3-he-8k" => include_str!("../../specs/keychron-g3-he-8k.json"),
        "keychron-g4" => include_str!("../../specs/keychron-g4.json"),
        "keychron-g5" => include_str!("../../specs/keychron-g5.json"),
        "keychron-g5-he-8k" => include_str!("../../specs/keychron-g5-he-8k.json"),
        "keychron-g6-he" => include_str!("../../specs/keychron-g6-he.json"),
        "keychron-m1-wired" => include_str!("../../specs/keychron-m1-wired.json"),
        "keychron-m1-wireless" => include_str!("../../specs/keychron-m1-wireless.json"),
        "keychron-m2" => include_str!("../../specs/keychron-m2.json"),
        "keychron-m2-mini" => include_str!("../../specs/keychron-m2-mini.json"),
        "keychron-m3" => include_str!("../../specs/keychron-m3.json"),
        "keychron-m3-mini" => include_str!("../../specs/keychron-m3-mini.json"),
        "keychron-m3-mini-metal" => include_str!("../../specs/keychron-m3-mini-metal.json"),
        "keychron-m4" => include_str!("../../specs/keychron-m4.json"),
        "keychron-m5" => include_str!("../../specs/keychron-m5.json"),
        "keychron-m6" => include_str!("../../specs/keychron-m6.json"),
        "keychron-m7" => include_str!("../../specs/keychron-m7.json"),
        "keychron-m8-he-8k" => include_str!("../../specs/keychron-m8-he-8k.json"),
        "keychron-nape-pro" => include_str!("../../specs/keychron-nape-pro.json"),
        "keychron-t1-he" => include_str!("../../specs/keychron-t1-he.json"),
        "lemokey-g1" => include_str!("../../specs/lemokey-g1.json"),
        "lemokey-g2" => include_str!("../../specs/lemokey-g2.json"),
        "rawm-er21" => include_str!("../../specs/rawm-er21.json"),
        "rawm-er21pro" => include_str!("../../specs/rawm-er21pro.json"),
        "rawm-es21" => include_str!("../../specs/rawm-es21.json"),
        "rawm-es21m" => include_str!("../../specs/rawm-es21m.json"),
        "rawm-es21pro" => include_str!("../../specs/rawm-es21pro.json"),
        "rawm-knife" => include_str!("../../specs/rawm-knife.json"),
        "rawm-leviathan-v4" => include_str!("../../specs/rawm-leviathan-v4.json"),
        "rawm-leviathan-v4-gt" => include_str!("../../specs/rawm-leviathan-v4-gt.json"),
        "rawm-sa-mh01" => include_str!("../../specs/rawm-sa-mh01.json"),
        "rawm-sa-mh01-pro" => include_str!("../../specs/rawm-sa-mh01-pro.json"),
        "rawm-sa-ml01" => include_str!("../../specs/rawm-sa-ml01.json"),
        "rawm-sa-sh01" => include_str!("../../specs/rawm-sa-sh01.json"),
        "rawm-sa-sh01-pro" => include_str!("../../specs/rawm-sa-sh01-pro.json"),
        "rawm-sa-sl01" => include_str!("../../specs/rawm-sa-sl01.json"),
        "rawm-sa-sl01c" => include_str!("../../specs/rawm-sa-sl01c.json"),
        "rawm-sh01s" => include_str!("../../specs/rawm-sh01s.json"),
        _ => include_str!("../../specs/lamzu-maya.json"),
    }
}

/// Built-in offline fallback spec for each supported mouse kind (Single Source of Truth from `specs/*.json`).
fn builtin_spec_cache() -> &'static HashMap<String, MouseSpec> {
    static BUILTIN_CACHE: OnceLock<HashMap<String, MouseSpec>> = OnceLock::new();
    BUILTIN_CACHE.get_or_init(|| {
        let mut map = HashMap::with_capacity(ALL_SUPPORTED_DEVICE_KINDS.len() + 1);
        for &kind in ALL_SUPPORTED_DEVICE_KINDS {
            let spec: MouseSpec = serde_json::from_str(embedded_spec_json(kind))
                .expect("embedded specs/*.json must be valid MouseSpec JSON");
            map.insert(kind.to_string(), spec);
        }
        map
    })
}

/// Zero-clone reference to a built-in `MouseSpec` cached once for the lifetime of the process.
pub fn builtin_spec_ref(device_kind: &str) -> Option<&'static MouseSpec> {
    builtin_spec_cache().get(device_kind)
}

/// Precomputed O(1) lookup index from `(vid, pid)` to matching `(&'static str, is_wired, &'static MouseSpec)`.
fn usb_vid_pid_index() -> &'static HashMap<(u16, u16), Vec<(&'static str, bool, &'static MouseSpec)>> {
    static USB_INDEX: OnceLock<HashMap<(u16, u16), Vec<(&'static str, bool, &'static MouseSpec)>>> =
        OnceLock::new();
    USB_INDEX.get_or_init(|| {
        let mut map: HashMap<(u16, u16), Vec<(&'static str, bool, &'static MouseSpec)>> =
            HashMap::new();
        for &kind in ALL_SUPPORTED_DEVICE_KINDS {
            let Some(spec) = builtin_spec_ref(kind) else {
                continue;
            };
            let Some(vid) = spec.vendor_id_u16() else {
                continue;
            };
            for pid in spec.wired_pids_u16() {
                map.entry((vid, pid)).or_default().push((kind, true, spec));
            }
            for pid in spec.wireless_pids_u16() {
                if !spec.wired_pids_u16().contains(&pid) {
                    map.entry((vid, pid)).or_default().push((kind, false, spec));
                }
            }
        }
        map
    })
}

#[derive(Debug, Clone, Copy)]
struct WirelessOwner {
    device_kind: &'static str,
    protocol: &'static str,
}

struct WirelessReceiverIndex {
    wireless_owners: HashMap<(u16, u16), Vec<WirelessOwner>>,
    shared_wireless_pairs: std::collections::HashSet<(u16, u16)>,
    dedicated_wireless_pairs: std::collections::HashSet<(u16, u16)>,
    pulsar_only_compx_pairs: std::collections::HashSet<(u16, u16)>,
    all_usb_vids: std::collections::HashSet<u16>,
}

fn wireless_receiver_index() -> &'static WirelessReceiverIndex {
    static INDEX: OnceLock<WirelessReceiverIndex> = OnceLock::new();
    INDEX.get_or_init(|| {
        let mut wireless_owners: HashMap<(u16, u16), Vec<WirelessOwner>> = HashMap::new();
        let mut shared_wireless_pairs: std::collections::HashSet<(u16, u16)> =
            std::collections::HashSet::new();
        let mut dedicated_wireless_pairs: std::collections::HashSet<(u16, u16)> =
            std::collections::HashSet::new();
        let mut all_usb_vids: std::collections::HashSet<u16> = std::collections::HashSet::new();
        let mut explicitly_shared: std::collections::HashSet<(u16, u16)> =
            std::collections::HashSet::new();

        for &kind in ALL_SUPPORTED_DEVICE_KINDS {
            let Some(spec) = builtin_spec_ref(kind) else {
                continue;
            };
            let Some(vid) = spec.vendor_id_u16() else {
                continue;
            };
            all_usb_vids.insert(vid);
            let protocol_str: &'static str = match spec.protocol.as_str() {
                "aurora" => "aurora",
                "compx" => "compx",
                "compx_bk" => "compx_bk",
                "x11" => "x11",
                "logitech" => "logitech",
                "razer" => "razer",
                "steelseries" => "steelseries",
                "pulsar" => "pulsar",
                "finalmouse" => "finalmouse",
                "egg" => "egg",
                "hitscan" => "hitscan",
                "ninjutso" => "ninjutso",
                "waizowl" => "waizowl",
                "gravastar" => "gravastar",
                "wallhack" => "wallhack",
                "ajazz" => "ajazz",
                "royuan" => "royuan",
                "scyrox" => "scyrox",
                "vgn" => "vgn",
                "pwnage" => "pwnage",
                "mchose" => "mchose",
                "asus_rog" => "asus_rog",
                "darmoshark" => "darmoshark",
                "gwolves" => "gwolves",
                "keychron" => "keychron",
                "rawm_hub2" => "rawm_hub2",
                "driverless" => "driverless",
                _ => "other",
            };
            let is_vxe = spec.brand_name().eq_ignore_ascii_case("VXE");
            for wpid in spec.wireless_pids_u16() {
                let pair = (vid, wpid);
                wireless_owners.entry(pair).or_default().push(WirelessOwner {
                    device_kind: kind,
                    protocol: protocol_str,
                });
                if spec.shared_wireless_receiver == Some(true) {
                    explicitly_shared.insert(pair);
                }
                if protocol_str != "driverless" {
                    dedicated_wireless_pairs.insert(pair);
                }
                // Cross-VID revision: VXE models (0x3554) also share ATK NearLink receivers (0x373B:0x10xx..0x13xx)
                if vid == crate::compx_protocol::COMPX_VID
                    && is_vxe
                    && (0x1000..=0x13FF).contains(&wpid)
                {
                    let atk_pair = (crate::compx_protocol::ATK_VID, wpid);
                    wireless_owners.entry(atk_pair).or_default().push(WirelessOwner {
                        device_kind: kind,
                        protocol: protocol_str,
                    });
                    if protocol_str != "driverless" {
                        dedicated_wireless_pairs.insert(atk_pair);
                    }
                }
            }
        }

        // Known multi-VID protocol USB vendor IDs (covers cross-VID revisions such as ATK/VXE/BK/VGN)
        for known_vid in [
            0x3554u16, 0x373B, 0x391D, 0x25A7, 0x1D57, 0x37B0, 0x373E, 0x33E4, 0x3662, 0x046D,
            0x1532, 0x1038, 0x0B05, 0x3710, 0x361D, 0x3770, 0x3434,
        ] {
            all_usb_vids.insert(known_vid);
        }

        let mut pulsar_only_compx_pairs = std::collections::HashSet::new();
        for (&pair, owners) in &wireless_owners {
            let distinct_kinds: std::collections::HashSet<&'static str> =
                owners.iter().map(|o| o.device_kind).collect();
            let distinct_protocols: std::collections::HashSet<&'static str> =
                owners.iter().map(|o| o.protocol).collect();
            if distinct_kinds.len() >= 2
                || distinct_protocols.len() >= 2
                || explicitly_shared.contains(&pair)
            {
                shared_wireless_pairs.insert(pair);
            }
            if pair.0 == crate::compx_protocol::COMPX_VID
                && !owners.is_empty()
                && owners.iter().all(|o| o.protocol == "pulsar")
            {
                pulsar_only_compx_pairs.insert(pair);
            }
        }
        // Explicitly guard Pulsar Nordic 0x3554:0xF507/08/09 from CompX double-enumeration
        for p in [0xF507u16, 0xF508, 0xF509] {
            pulsar_only_compx_pairs.insert((crate::compx_protocol::COMPX_VID, p));
            shared_wireless_pairs.insert((crate::compx_protocol::COMPX_VID, p));
            dedicated_wireless_pairs.insert((crate::compx_protocol::COMPX_VID, p));
        }

        WirelessReceiverIndex {
            wireless_owners,
            shared_wireless_pairs,
            dedicated_wireless_pairs,
            pulsar_only_compx_pairs,
            all_usb_vids,
        }
    })
}

/// Returns `true` when `specs/*.json` declares `(vid, pid)` as a shared wireless receiver
/// (2+ models, cross-protocol sharing, or explicit `sharedWirelessReceiver: true`).
pub fn is_spec_shared_wireless_receiver(vid: u16, pid: u16) -> bool {
    wireless_receiver_index().shared_wireless_pairs.contains(&(vid, pid))
}

/// Returns `true` when `(vid, pid)` is a wireless receiver belonging to any non-driverless
/// dedicated protocol across all registered brands (automatically covers 32nd+ brands).
pub fn is_spec_dedicated_wireless_usb_device(vid: u16, pid: u16) -> bool {
    wireless_receiver_index().dedicated_wireless_pairs.contains(&(vid, pid))
}

/// Returns `true` for Pulsar Nordic `0x3554` PIDs (`0xF507`/`0xF508`/`0xF509` or any `0x3554`
/// PID owned exclusively by `protocol == "pulsar"`) so CompX does not double-enumerate them.
pub fn is_pulsar_only_compx_vid_pid(vid: u16, pid: u16) -> bool {
    wireless_receiver_index().pulsar_only_compx_pairs.contains(&(vid, pid))
}

/// Returns all USB vendor IDs across every registered `MouseSpec` (used by BMS Raw Input).
pub fn all_registered_usb_vendor_ids() -> &'static std::collections::HashSet<u16> {
    &wireless_receiver_index().all_usb_vids
}

/// Returns `true` if `(vid, pid)` is a known wireless receiver PID for `device_kind`.
pub fn is_wireless_receiver_pid_for_kind(device_kind: &str, vid: u16, pid: u16) -> bool {
    let spec = get_spec_for_device(device_kind);
    if spec.wired_pids_u16().contains(&pid) {
        return false;
    }
    if spec.vendor_id_u16() == Some(vid) && spec.wireless_pids_u16().contains(&pid) {
        return true;
    }
    is_spec_shared_wireless_receiver(vid, pid)
        || crate::compx_protocol::is_cid_mid_required_wireless_receiver(vid, pid)
}

pub fn builtin_spec(device_kind: &str) -> MouseSpec {
    if let Some(spec) = builtin_spec_cache().get(device_kind) {
        return spec.clone();
    }
    serde_json::from_str(embedded_spec_json(device_kind))
        .expect("embedded specs/*.json must be valid MouseSpec JSON")
}

fn spec_cache_path(app_data_dir: &Path, device_kind: &str) -> PathBuf {
    let safe = device_kind
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect::<String>();
    app_data_dir.join("specs").join(format!("{safe}.json"))
}

/// Return the best available `MouseSpec` for `device_kind` (in-memory cache -> built-in fallback).
pub fn get_spec_for_device(device_kind: &str) -> MouseSpec {
    if let Ok(guard) = cache_map().lock() {
        if let Some(spec) = guard.get(device_kind) {
            return spec.clone();
        }
    }
    builtin_spec(device_kind)
}

impl MouseSpec {
    /// Returns `"hardware"`, `"software"`, or `None` when bottom DPI switch is unsupported.
    pub fn effective_bottom_dpi_mode(&self) -> Option<&str> {
        if !self.supports_bottom_dpi_switch {
            return None;
        }
        match self.bottom_dpi_mode.as_deref() {
            Some("software") => Some("software"),
            _ => Some("hardware"),
        }
    }

    /// Returns true when this model is wired-only (no 2.4GHz wireless and no Bluetooth, or 0 mAh battery).
    pub fn is_wired_only(&self) -> bool {
        if self.wireless_only {
            return false;
        }
        !self.supports_bluetooth && !self.connectivity.iter().any(|c| c == "wireless24g")
    }

    /// Returns normalized brand name (`"LAMZU"`, `"WLMOUSE"`, `"Attack Shark"`, etc.).
    pub fn brand_name(&self) -> &str {
        if let Some(ref b) = self.brand {
            if !b.trim().is_empty() {
                return b.as_str();
            }
        }
        if self.device_kind.starts_with("wlmouse-") {
            "WLMOUSE"
        } else if self.device_kind.starts_with("attack-shark-") {
            "Attack Shark"
        } else if self.device_kind.starts_with("egg-") {
            "Endgame Gear"
        } else if self.device_kind.starts_with("atk-") {
            "ATK"
        } else if self.device_kind.starts_with("vxe-") {
            "VXE"
        } else if self.device_kind.starts_with("ninjutso-") {
            "Ninjutso"
        } else if self.device_kind.starts_with("logitech-") {
            "Logitech G"
        } else if self.device_kind.starts_with("razer-") {
            "Razer"
        } else if self.device_kind.starts_with("pulsar-") {
            "Pulsar"
        } else if self.device_kind.starts_with("finalmouse-") {
            "Finalmouse"
        } else if self.device_kind.starts_with("zowie-") {
            "ZOWIE"
        } else if self.device_kind.starts_with("gravastar-") {
            "GravaStar"
        } else if self.device_kind.starts_with("vaxee-") {
            "VAXEE"
        } else if self.device_kind.starts_with("vgn-") {
            "VGN"
        } else if self.device_kind.starts_with("pwnage-") {
            "Pwnage"
        } else {
            "LAMZU"
        }
    }

    /// Returns the default official WebP image URL for this mouse.
    pub fn effective_image_url(&self) -> String {
        if let Some(ref u) = self.image_url {
            if !u.trim().is_empty() {
                return u.clone();
            }
        }
        format!("/mouse-images/{}.webp", self.device_kind)
    }

    /// Resolves the official edition / colorway label for a hardware EID from `spec.editions`.
    pub fn edition_label_for_eid(&self, eid: Option<u16>) -> Option<&str> {
        let id = eid?;
        self.editions
            .get(&id.to_string())
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
    }

    /// Resolves the active edition / colorway label:
    /// explicit user preset label takes precedence over hardware EID edition label.
    pub fn resolve_edition_label<'a>(
        &'a self,
        eid: Option<u16>,
        selected_preset_label: Option<&'a str>,
    ) -> Option<&'a str> {
        selected_preset_label
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .or_else(|| self.edition_label_for_eid(eid))
    }

    /// Formats the unified official display name:
    /// `<Official Model Name> — <Official Edition / Color Name>` when an edition/color is known,
    /// otherwise `<Official Model Name>`.
    pub fn format_full_display_name(&self, edition_or_color: Option<&str>) -> String {
        let base = self.display_name.trim();
        match edition_or_color.map(|s| s.trim()).filter(|s| !s.is_empty()) {
            Some(label) => format!("{base} — {label}"),
            None => base.to_string(),
        }
    }

    /// Unified Single Source of Truth display name resolver used across header, collection,
    /// device info, tray, overlay, and notifications.
    pub fn resolve_display_name(
        &self,
        eid: Option<u16>,
        selected_preset_label: Option<&str>,
    ) -> String {
        let label = self.resolve_edition_label(eid, selected_preset_label);
        self.format_full_display_name(label)
    }

    /// Spec-driven generic Bluetooth device name matcher (no hardcoded device checks).
    pub fn matches_bluetooth_device_name(&self, product_name: &str) -> bool {
        if !self.supports_bluetooth {
            return false;
        }
        let candidate = product_name.trim().to_ascii_lowercase();
        if candidate.is_empty() {
            return false;
        }
        self.bluetooth_device_names.iter().any(|name| {
            let target = name.trim().to_ascii_lowercase();
            !target.is_empty()
                && (candidate == target
                    || candidate.starts_with(&format!("{target} "))
                    || candidate.ends_with(&format!(" {target}"))
                    || candidate.contains(&format!(" {target} ")))
        })
    }
}

/// Parses a hexadecimal USB ID string such as `"0x3554"` or `"3554"` into `u16`.
pub fn parse_hex_u16(raw: &str) -> Option<u16> {
    let trimmed = raw.trim();
    let hex = trimmed
        .strip_prefix("0x")
        .or_else(|| trimmed.strip_prefix("0X"))
        .unwrap_or(trimmed);
    if hex.is_empty() || hex.len() > 4 {
        return None;
    }
    u16::from_str_radix(hex, 16).ok()
}

impl MouseSpec {
    pub fn vendor_id_u16(&self) -> Option<u16> {
        parse_hex_u16(&self.vendor_id).filter(|&v| v != 0)
    }

    pub fn wired_pids_u16(&self) -> Vec<u16> {
        self.usb_pids
            .wired
            .iter()
            .filter_map(|s| parse_hex_u16(s))
            .filter(|&p| p != 0)
            .collect()
    }

    pub fn wireless_pids_u16(&self) -> Vec<u16> {
        self.usb_pids
            .wireless
            .iter()
            .filter_map(|s| parse_hex_u16(s))
            .filter(|&p| p != 0)
            .collect()
    }

    pub fn has_any_usb_pid(&self) -> bool {
        !self.wired_pids_u16().is_empty() || !self.wireless_pids_u16().is_empty()
    }

    pub fn is_full_hid(&self) -> bool {
        self.support_level == "full_hid"
    }
}

/// Finds a supported `device_kind` and connection type (`is_wired`) matching a USB `(vid, pid)`
/// using `MouseSpec.vendor_id`, `MouseSpec.usb_pids`, and optional `product_name` disambiguation.
pub fn find_spec_for_usb_device(
    vid: u16,
    pid: u16,
    product_name: Option<&str>,
) -> Option<(&'static str, bool)> {
    if vid == 0 || pid == 0 {
        return None;
    }
    if crate::protocols::mchose_protocol::is_blacklisted_non_mouse_pid(vid, pid) {
        return None;
    }
    if crate::protocols::asus_rog_protocol::is_excluded_asus_pid(vid, pid) {
        return None;
    }
    if crate::protocols::keychron_protocol::is_excluded_keyboard_or_bootloader(vid, pid) {
        return None;
    }
    if vid == crate::protocols::rawm_protocol::RAWM_HUB2_VID
        && crate::protocols::rawm_protocol::is_excluded_rawm_pid(pid)
    {
        return None;
    }
    if vid == 0x258A && pid == 0x0027 {
        let pname = product_name.unwrap_or("");
        if crate::protocols::darmoshark_protocol::is_darmoshark_0027_product(pname) {
            return Some(("darmoshark-n1-6400", true));
        }
        if let Some(gk) = crate::protocols::gwolves_protocol::resolve_gwolves_sinowealth_0027(product_name, None) {
            return Some((gk, true));
        }
    }
    if vid == crate::protocols::asus_rog_protocol::ASUS_ROG_VID
        && pid == crate::protocols::asus_rog_protocol::ASUS_SPEEDNOVA_8K_PID
    {
        return crate::protocols::asus_rog_protocol::resolve_speednova_8k_kind(
            product_name.unwrap_or(""),
        )
        .map(|k| (k, false));
    }
    let matches: Vec<(&'static str, bool, &'static MouseSpec)> = usb_vid_pid_index()
        .get(&(vid, pid))
        .map(|entries| {
            entries
                .iter()
                .copied()
                .filter(|(kind, _, _)| {
                    !(*kind == "mchose-g3-a"
                        && vid == 0x3837
                        && pid == 0x4042
                        && !crate::protocols::mchose_protocol::is_mchose_product_name(product_name))
                })
                .collect()
        })
        .unwrap_or_default();
    if matches.is_empty() {
        // Fallback for multi-VID VGN native & CompX hardware revisions
        if let Some(entry) = crate::protocols::vgn_protocol::lookup_vgn_entry_by_vid_pid(vid, pid) {
            return Some((entry.device_kind, entry.is_wired));
        }
        if vid == 0x3554 && (pid == 0xFB59 || pid == 0xFB58) {
            let is_wired = pid == 0xFB59;
            let lower = product_name.unwrap_or("").to_ascii_lowercase();
            if lower.contains("master+") || lower.contains("master plus") {
                return Some(("vgn-dragonfly-3-master-plus", is_wired));
            } else if lower.contains("master") {
                return Some(("vgn-dragonfly-3-master", is_wired));
            }
            return None;
        }
        if vid == 0x391D && (pid == 0x1038 || pid == 0x1A32) {
            return Some(("vgn-dragonfly-f1-v2-se-plus", pid == 0x1038));
        }
        // Fallback for multi-VID MCHOSE hardware revisions
        if let Some(entry) =
            crate::protocols::mchose_protocol::lookup_mchose_entry_by_vid_pid(vid, pid, product_name)
        {
            return Some((entry.device_kind, entry.is_wired));
        }
        if let Some((kind, _)) = crate::protocols::darmoshark_protocol::resolve_darmoshark_by_usb_id(
            vid,
            pid,
            product_name.unwrap_or(""),
        ) {
            let is_wired = !crate::protocols::darmoshark_protocol::DARMOSHARK_TELINK_DONGLE_PIDS.contains(&pid)
                && !crate::protocols::darmoshark_protocol::DARMOSHARK_MOJI_DONGLE_PIDS.contains(&pid)
                && !crate::protocols::darmoshark_protocol::DARMOSHARK_DMS_V2_DONGLE_PIDS.contains(&pid)
                && pid != crate::protocols::darmoshark_protocol::DARMOSHARK_REALTEK_DONGLE_PID;
            return Some((kind, is_wired));
        }
        if let Some(kind) = crate::protocols::keychron_protocol::resolve_wired_device_kind(vid, pid) {
            return Some((kind, true));
        }
        if vid == crate::protocols::rawm_protocol::RAWM_HUB2_VID {
            if let Some(kind) = crate::protocols::rawm_protocol::resolve_rawm_hub2_pid(pid) {
                return Some((kind, true));
            }
        }
        return None;
    }
    if matches.len() == 1 {
        let (kind, is_wired, ref spec) = matches[0];
        if !is_wired
            && (is_spec_shared_wireless_receiver(vid, pid)
                || spec.shared_wireless_receiver == Some(true)
                || crate::compx_protocol::is_cid_mid_required_wireless_receiver(vid, pid))
        {
            let pnorm = product_name.unwrap_or("").trim().to_ascii_lowercase();
            let disp = spec.display_name.to_ascii_lowercase();
            let explicit_match = !pnorm.is_empty()
                && (pnorm == disp
                    || pnorm.contains(&disp)
                    || spec.usb_product_name_hints.iter().any(|h| {
                        let hn = h.trim().to_ascii_lowercase();
                        !hn.is_empty()
                            && hn.len() >= 4
                            && !hn.contains("dongle")
                            && !hn.contains("receiver")
                            && pnorm.contains(&hn)
                    }));
            if !explicit_match {
                return None;
            }
        }
        return Some((kind, is_wired));
    }
    if let Some(pname) = product_name {
        let pnorm = pname.trim().to_ascii_lowercase();
        if !pnorm.is_empty() {
            // Longest hint match wins (e.g., "r1se+" beats "r1se" beats "r1", "pro max" beats "pro").
            // If two distinct models tie for the highest score, return None rather than guessing.
            let mut best: Option<(&'static str, bool, usize)> = None;
            let mut tied = false;
            for (kind, is_wired, spec) in &matches {
                let mut kind_best: Option<usize> = None;
                for hint in &spec.usb_product_name_hints {
                    let h = hint.trim().to_ascii_lowercase();
                    if !h.is_empty() && pnorm.contains(&h) {
                        let score = h.len() * 10 + if h == pnorm { 1000 } else { 0 };
                        if kind_best.map_or(true, |s| score > s) {
                            kind_best = Some(score);
                        }
                    }
                }
                let disp = spec.display_name.to_ascii_lowercase();
                let disp_score = if pnorm == disp {
                    Some(2000 + disp.len())
                } else if pnorm.contains(&disp) {
                    Some(500 + disp.len())
                } else if disp.contains(&pnorm) {
                    Some(400usize.saturating_sub(disp.len().saturating_sub(pnorm.len())))
                } else {
                    None
                };
                if let Some(ds) = disp_score {
                    if kind_best.map_or(true, |s| ds > s) {
                        kind_best = Some(ds);
                    }
                }
                if let Some(score) = kind_best {
                    match best {
                        None => {
                            best = Some((*kind, *is_wired, score));
                            tied = false;
                        }
                        Some((best_kind, _, best_score)) => {
                            if score > best_score {
                                best = Some((*kind, *is_wired, score));
                                tied = false;
                            } else if score == best_score && *kind != best_kind {
                                tied = true;
                            }
                        }
                    }
                }
            }
            if !tied {
                if let Some((k, w, _)) = best {
                    return Some((k, w));
                }
            }
        }
    }
    None
}

/// Lists all supported `MouseSpec` entries matching a USB `(vid, pid)` (wired or wireless).
/// For shared wireless receivers whose spec list has fewer than 2 direct PID matches, expands to
/// the brand/protocol family's wireless models so the candidate selection modal always opens
/// instead of silently dropping or guessing a model.
pub fn list_candidates_for_usb_device(vid: u16, pid: u16) -> Vec<MouseSpec> {
    if vid == 0 || pid == 0 {
        return Vec::new();
    }
    let mut out = Vec::new();
    let mut seen = std::collections::HashSet::new();
    if let Some(entries) = usb_vid_pid_index().get(&(vid, pid)) {
        for &(_, _, spec) in entries {
            if seen.insert(spec.device_kind.clone()) {
                out.push(spec.clone());
            }
        }
    }
    if out.len() < 2 {
        let is_shared_rx = is_spec_shared_wireless_receiver(vid, pid)
            || crate::compx_protocol::is_cid_mid_required_wireless_receiver(vid, pid)
            || crate::logitech_protocol::is_logitech_shared_receiver(vid, pid)
            || (vid == crate::protocols::asus_rog_protocol::ASUS_ROG_VID
                && matches!(
                    pid,
                    crate::protocols::asus_rog_protocol::ASUS_OMNI_RECEIVER_PID
                        | crate::protocols::asus_rog_protocol::ASUS_SPEEDNOVA_8K_PID
                ))
            || (vid == crate::steelseries_protocol::STEELSERIES_VID
                && crate::steelseries_protocol::is_uwb_shared_pid(pid))
            || crate::protocols::keychron_protocol::is_keychron_shared_receiver(vid, pid)
            || (vid == crate::protocols::rawm_protocol::RAWM_HUB2_VID
                && crate::protocols::rawm_protocol::is_rawm_shared_receiver(pid))
            || (vid == crate::protocols::egg_protocol::EGG_VID
                && (crate::protocols::egg_protocol::is_egg_4k_dongle_pid(pid)
                    || crate::protocols::egg_protocol::is_egg_we_dongle_pid(pid)))
            || crate::protocols::waizowl_protocol::is_waizowl_shared_dongle(vid, pid)
            || crate::protocols::darmoshark_protocol::is_darmoshark_shared_dongle(vid, pid)
            || crate::protocols::pulsar_protocol::is_pulsar_shared_r8_dongle(vid, pid);
        if is_shared_rx {
            let is_atk_vxe_shared = vid == crate::compx_protocol::ATK_VID;
            let owner_protos: std::collections::HashSet<&'static str> = wireless_receiver_index()
                .wireless_owners
                .get(&(vid, pid))
                .map(|owners| owners.iter().map(|o| o.protocol).collect())
                .unwrap_or_default();
            for &kind in ALL_SUPPORTED_DEVICE_KINDS {
                let spec = get_spec_for_device(kind);
                let brand_match = spec.vendor_id_u16() == Some(vid)
                    || (is_atk_vxe_shared
                        && spec.brand_name().eq_ignore_ascii_case("VXE")
                        && !spec.is_wired_only())
                    || (!owner_protos.is_empty()
                        && owner_protos.contains(spec.protocol.as_str())
                        && spec.vendor_id_u16() == Some(vid));
                if brand_match && !spec.is_wired_only() && seen.insert(spec.device_kind.clone()) {
                    out.push(spec);
                }
            }
        }
    }
    out
}

/// Resolves a CompX `(vid, cid, mid)` tuple to a `device_kind` from `MouseSpec` metadata.
pub fn find_spec_for_compx_cid_mid(vid: u16, cid: u8, mid: u8) -> Option<&'static str> {
    for &kind in ALL_SUPPORTED_DEVICE_KINDS {
        let spec = get_spec_for_device(kind);
        if (spec.protocol == "compx" || spec.protocol == "compx_bk")
            && spec.vendor_id_u16() == Some(vid)
            && spec.compx_cid == Some(cid)
            && spec.compx_mid == Some(mid)
        {
            return Some(kind);
        }
    }
    None
}

/// Finds a supported `device_kind` whose `MouseSpec` declares Bluetooth support matching `product_name`.
/// Uses exact / longest-name scoring so generic short names (e.g. `"R1"`) never hijack specific names (e.g. `"VXE R1"`).
pub fn find_spec_for_bluetooth_device(product_name: &str) -> Option<&'static str> {
    let candidate = product_name.trim().to_ascii_lowercase();
    if candidate.is_empty() {
        return None;
    }
    let mut best: Option<(&'static str, usize)> = None;
    for &kind in ALL_SUPPORTED_DEVICE_KINDS {
        let Some(spec) = builtin_spec_ref(kind) else {
            continue;
        };
        if !spec.supports_bluetooth {
            continue;
        }
        for name in &spec.bluetooth_device_names {
            let target = name.trim().to_ascii_lowercase();
            if target.is_empty() {
                continue;
            }
            let matched = candidate == target
                || candidate.starts_with(&format!("{target} "))
                || candidate.ends_with(&format!(" {target}"))
                || candidate.contains(&format!(" {target} "));
            if matched {
                let score = target.len() * 10 + if candidate == target { 1000 } else { 0 };
                if best.map_or(true, |(_, s)| score > s) {
                    best = Some((kind, score));
                }
            }
        }
    }
    best.map(|(k, _)| k)
}

/// Strict sanity/bounds validation for cached or remotely fetched `MouseSpec` JSON.
/// Rejects corrupted or out-of-range specs so they can never poison HID writes or BMS.
pub fn validate_remote_spec(spec: &MouseSpec, expected_kind: &str) -> bool {
    const ALLOWED_RATES: [u16; 7] = [125, 250, 500, 1000, 2000, 4000, 8000];
    if spec.schema_version < 4 || spec.device_kind != expected_kind {
        return false;
    }
    if !(1..=100_000).contains(&spec.min_dpi)
        || !(50..=100_000).contains(&spec.max_dpi)
        || spec.min_dpi > spec.max_dpi
        || !(1..=1000).contains(&spec.dpi_step)
    {
        return false;
    }
    if !(1..=8).contains(&spec.max_dpi_stages) || !(1..=5).contains(&spec.profile_count) {
        return false;
    }
    if spec.debounce_min_ms > spec.debounce_max_ms
        || spec.debounce_max_ms > 50
        || spec.debounce_step_ms == 0
    {
        return false;
    }
    let is_wired_only = !spec.supports_bluetooth
        && !spec.connectivity.iter().any(|c| c == "wireless24g");
    if is_wired_only {
        if spec.battery_capacity_mah != 0
            || !spec.max_hours_at_100_pct.is_finite()
            || spec.max_hours_at_100_pct < 0.0
        {
            return false;
        }
    } else if (spec.battery_capacity_mah != 0 && !(50..=2000).contains(&spec.battery_capacity_mah))
        || !spec.max_hours_at_100_pct.is_finite()
        || spec.max_hours_at_100_pct < 0.0
        || spec.max_hours_at_100_pct > 1000.0
    {
        return false;
    }
    if !spec.wireless_polling_rates.iter().all(|r| ALLOWED_RATES.contains(r))
        || !spec.wired_polling_rates.iter().all(|r| ALLOWED_RATES.contains(r))
    {
        return false;
    }
    if let Some(ref mode) = spec.bottom_dpi_mode {
        if mode != "hardware" && mode != "software" && mode != "cycle" {
            return false;
        }
    }
    true
}

/// Load cached disk spec (if any) immediately and trigger a one-time non-blocking remote fetch
/// for ONLY the connected `device_kind`.
pub fn ensure_spec_loaded_for_device(app_data_dir: &Path, device_kind: &str) {
    let kind = device_kind.to_string();
    let path = spec_cache_path(app_data_dir, &kind);

    // 1. Load local cached JSON synchronously if not yet in memory
    let already_in_mem = cache_map()
        .lock()
        .ok()
        .map(|g| g.contains_key(&kind))
        .unwrap_or(false);
    if !already_in_mem {
        if let Ok(raw) = std::fs::read_to_string(&path) {
            if let Ok(parsed) = serde_json::from_str::<MouseSpec>(&raw) {
                if validate_remote_spec(&parsed, &kind) {
                    if let Ok(mut guard) = cache_map().lock() {
                        guard.insert(kind.clone(), parsed);
                    }
                }
            }
        }
    }

    // 2. Spawn one-time background fetch for ONLY this connected mouse
    let should_fetch = if let Ok(mut attempted) = fetch_map().lock() {
        if attempted.get(&kind).copied().unwrap_or(false) {
            false
        } else {
            attempted.insert(kind.clone(), true);
            true
        }
    } else {
        false
    };

    if !should_fetch {
        return;
    }

    std::thread::spawn(move || {
        let url = format!("{GITHUB_SPEC_BASE_URL}/{kind}.json");
        let curl = if Path::new(r"C:\Windows\System32\curl.exe").exists() {
            r"C:\Windows\System32\curl.exe"
        } else {
            "curl.exe"
        };
        let mut cmd = Command::new(curl);
        cmd.args([
            "-sSL",
            "--proto",
            "=https",
            "--proto-redir",
            "=https",
            "--fail",
            "--max-time",
            "8",
            "-H",
            "User-Agent: MOUSE-DECK",
            &url,
        ]);
        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW);

        if let Ok(output) = cmd.output() {
            if output.status.success() {
                if let Ok(text) = String::from_utf8(output.stdout) {
                    if let Ok(parsed) = serde_json::from_str::<MouseSpec>(&text) {
                        if validate_remote_spec(&parsed, &kind) {
                            if let Some(parent) = path.parent() {
                                let _ = std::fs::create_dir_all(parent);
                            }
                            let tmp = path.with_extension("json.tmp");
                            if std::fs::write(&tmp, &text).is_ok() {
                                let _ = std::fs::rename(&tmp, &path);
                            }
                            if let Ok(mut guard) = cache_map().lock() {
                                guard.insert(kind, parsed);
                            }
                        }
                    }
                }
            }
        }
    });
}

/// Hardware-spec physical ceiling for remaining hours scaled by current SOC.
/// Prefers per-Hz `hoursByHz[eff_hz]` when available, falling back to `maxHoursAt100Pct`.
pub fn max_remaining_hours_for_soc(device_kind: &str, eff_hz: u16, virtual_soc_pct: f64) -> f64 {
    let spec = get_spec_for_device(device_kind);
    let hz_key = eff_hz.to_string();
    let max_h = spec
        .hours_by_hz
        .get(&hz_key)
        .copied()
        .filter(|h| h.is_finite() && *h > 0.0)
        .unwrap_or_else(|| {
            if spec.max_hours_at_100_pct.is_finite() && spec.max_hours_at_100_pct > 0.0 {
                spec.max_hours_at_100_pct
            } else {
                spec.official_max_hours_1000hz.max(20.0)
            }
        });
    max_h * (virtual_soc_pct.clamp(0.0, 100.0) / 100.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builtin_specs_match_repo_json_files() {
        for kind in ALL_SUPPORTED_DEVICE_KINDS {
            let spec = builtin_spec(kind);
            assert_eq!(spec.device_kind, *kind, "mismatch for {kind}");
            assert_eq!(spec.schema_version, 4);
            let is_wired_only = !spec.supports_bluetooth
                && !spec.connectivity.iter().any(|c| c == "wireless24g");
            if is_wired_only {
                assert_eq!(spec.battery_capacity_mah, 0, "wired-only mouse {kind} should have 0 mAh");
            } else {
                if spec.battery_capacity_mah > 0 {
                    assert!(spec.battery_capacity_mah >= 50, "wireless mouse {kind} battery too low");
                }
            }
            assert!(validate_remote_spec(&spec, kind), "validate_remote_spec failed for {kind}");
        }

        let beast_x_v2 = builtin_spec("wlmouse-beast-x-v2");
        assert_eq!(beast_x_v2.brand_name(), "WLMOUSE");
        assert_eq!(beast_x_v2.max_dpi, 50000);
        assert_eq!(beast_x_v2.dpi_step, 1);
        assert!(beast_x_v2.supports_precise_lod);
        assert_eq!(beast_x_v2.precise_lod_options.len(), 11);
        assert!(beast_x_v2.supports_button_combinations);
        assert!(!beast_x_v2.supports_bottom_dpi_switch);

        let beast_g = builtin_spec("wlmouse-beast-g");
        assert_eq!(beast_g.official_max_hours_1000hz, 180.0);
        assert_eq!(beast_g.max_polling_hz_wired, 8000);

        let maya = builtin_spec("lamzu-maya");
        assert_eq!(maya.bms_calibration_tier, "empirical");
        assert_eq!(maya.battery_capacity_mah, 300);

        let x11 = builtin_spec("attack-shark-x11");
        assert_eq!(x11.debounce_min_ms, 4);
        assert_eq!(x11.debounce_max_ms, 50);
        assert_eq!(x11.debounce_step_ms, 2);
        assert!(x11.has_charging_dock);

        let maya_x_v2 = builtin_spec("lamzu-maya-x-v2");
        assert_eq!(maya_x_v2.max_dpi, 50000);
        assert_eq!(maya_x_v2.max_polling_hz_wired, 8000);
        assert_eq!(maya_x_v2.max_hours_at_100_pct, 180.0);

        let vxe_r1_pro = builtin_spec("vxe-r1-pro");
        assert_eq!(vxe_r1_pro.brand_name(), "VXE");
        assert!(!vxe_r1_pro.is_wired_only());

        let egg_op1_8k = builtin_spec("egg-op1-8k");
        assert!(egg_op1_8k.is_wired_only());

        let hitscan_hl = builtin_spec("hitscan-hyperlight");
        assert_eq!(hitscan_hl.brand_name(), "HITSCAN");
        assert_eq!(hitscan_hl.max_dpi, 26000);
        assert!(!hitscan_hl.is_wired_only());

        let hitscan_hl_x = builtin_spec("hitscan-hyperlight-x");
        assert_eq!(hitscan_hl_x.max_dpi, 30000);
        assert_eq!(hitscan_hl_x.battery_capacity_mah, 200);

        let hitscan_hl_n = builtin_spec("hitscan-hyperlight-n");
        assert_eq!(hitscan_hl_n.weight_grams, Some(37.0));
        assert_eq!(hitscan_hl_n.dimensions_mm.as_ref().map(|d| d.length), Some(121.0));

        let aim1_shigure = builtin_spec("aim1-shigure");
        assert_eq!(aim1_shigure.brand_name(), "AIM1");
        assert_eq!(aim1_shigure.display_name, "AIM1 時雨");
        assert_eq!(aim1_shigure.max_dpi, 26000);
        assert!(!aim1_shigure.is_wired_only());

        let aim1_vela = builtin_spec("aim1-vela");
        assert_eq!(aim1_vela.max_dpi, 30000);
        assert!(aim1_vela.supports_20k_fps);
        assert_eq!(aim1_vela.max_dpi_stages, 8);

        let ninjutso_katana = builtin_spec("ninjutso-katana");
        assert_eq!(ninjutso_katana.brand_name(), "Ninjutso");
        assert!(ninjutso_katana.is_wired_only());
        assert_eq!(ninjutso_katana.battery_capacity_mah, 0);

        let ninjutso_sora_v3 = builtin_spec("ninjutso-sora-v3");
        assert_eq!(ninjutso_sora_v3.brand_name(), "Ninjutso");
        assert_eq!(ninjutso_sora_v3.max_dpi, 45000);
        assert!(!ninjutso_sora_v3.is_wired_only());

        let ninjutso_ten_air_pro = builtin_spec("ninjutso-ten-air-pro");
        assert_eq!(ninjutso_ten_air_pro.max_dpi, 50000);
        assert_eq!(ninjutso_ten_air_pro.battery_capacity_mah, 306);

        let ninjutso_vaxee_sora_4k = builtin_spec("ninjutso-vaxee-sora-4k");
        assert_eq!(ninjutso_vaxee_sora_4k.brand_name(), "Ninjutso");
        assert_eq!(ninjutso_vaxee_sora_4k.sensor, "PixArt PAW3950");
        assert_eq!(ninjutso_vaxee_sora_4k.max_polling_hz_wireless, 4000);

        let logitech_g502_hero = builtin_spec("logitech-g502-hero");
        assert_eq!(logitech_g502_hero.brand_name(), "Logitech G");
        assert!(logitech_g502_hero.is_wired_only());
        assert_eq!(logitech_g502_hero.battery_capacity_mah, 0);

        let logitech_g203 = builtin_spec("logitech-g203-lightsync");
        assert_eq!(logitech_g203.brand_name(), "Logitech G");
        assert!(logitech_g203.is_wired_only());
        assert_eq!(logitech_g203.battery_capacity_mah, 0);

        let logitech_g305_x = builtin_spec("logitech-g305-x-superlight");
        assert_eq!(logitech_g305_x.brand_name(), "Logitech G");
        assert!(!logitech_g305_x.is_wired_only());
        assert!(logitech_g305_x.supports_bluetooth);
        assert!(logitech_g305_x.matches_bluetooth_device_name("G305 X"));
        assert_eq!(logitech_g305_x.max_dpi, 44000);

        let logitech_pro_x3 = builtin_spec("logitech-pro-x3-superstrike");
        assert_eq!(logitech_pro_x3.brand_name(), "Logitech G");
        assert!(!logitech_pro_x3.is_wired_only());
        assert_eq!(logitech_pro_x3.max_dpi, 48000);
        assert_eq!(logitech_pro_x3.max_polling_hz_wireless, 8000);
        assert_eq!(logitech_pro_x3.max_polling_hz_wired, 8000);
        assert_eq!(logitech_pro_x3.official_max_hours_1000hz, 135.0);

        let razer_da_v4 = builtin_spec("razer-deathadder-v4-pro");
        assert_eq!(razer_da_v4.brand_name(), "Razer");
        assert!(!razer_da_v4.is_wired_only());
        assert_eq!(razer_da_v4.max_dpi, 45000);
        assert_eq!(razer_da_v4.max_polling_hz_wireless, 8000);
        assert_eq!(razer_da_v4.max_polling_hz_wired, 8000);

        let razer_viper_v4 = builtin_spec("razer-viper-v4-pro");
        assert_eq!(razer_viper_v4.brand_name(), "Razer");
        assert_eq!(razer_viper_v4.max_dpi, 50000);
        assert_eq!(razer_viper_v4.official_max_hours_1000hz, 180.0);

        let razer_da_v3_wired = builtin_spec("razer-deathadder-v3");
        assert_eq!(razer_da_v3_wired.brand_name(), "Razer");
        assert!(razer_da_v3_wired.is_wired_only());
        assert_eq!(razer_da_v3_wired.battery_capacity_mah, 0);
        assert_eq!(razer_da_v3_wired.max_polling_hz_wired, 8000);

        let razer_basilisk_v4 = builtin_spec("razer-basilisk-v4-pro");
        assert_eq!(razer_basilisk_v4.brand_name(), "Razer");
        assert!(razer_basilisk_v4.supports_bluetooth);
        assert!(razer_basilisk_v4.matches_bluetooth_device_name("Basilisk V4 Pro"));
        assert_eq!(ALL_SUPPORTED_DEVICE_KINDS.len(), 800);

        let pulsar_xlite_wired = builtin_spec("pulsar-xlite-wired-2021");
        assert_eq!(pulsar_xlite_wired.brand_name(), "Pulsar");
        assert!(pulsar_xlite_wired.is_wired_only());
        assert_eq!(pulsar_xlite_wired.battery_capacity_mah, 0);

        let pulsar_x2_wired = builtin_spec("pulsar-x2-wired");
        assert_eq!(pulsar_x2_wired.brand_name(), "Pulsar");
        assert!(pulsar_x2_wired.is_wired_only());
        assert_eq!(pulsar_x2_wired.battery_capacity_mah, 0);

        let pulsar_x5 = builtin_spec("pulsar-x5");
        assert_eq!(pulsar_x5.brand_name(), "Pulsar");
        assert!(!pulsar_x5.is_wired_only());
        assert!(pulsar_x5.supports_bluetooth);
        assert!(pulsar_x5.matches_bluetooth_device_name("Pulsar X5"));
        assert_eq!(pulsar_x5.max_dpi, 42000);
        assert_eq!(pulsar_x5.max_polling_hz_wireless, 8000);
        assert_eq!(pulsar_x5.max_polling_hz_wired, 8000);

        let fm_ul2 = builtin_spec("finalmouse-ultralight-2-cape-town");
        assert_eq!(fm_ul2.brand_name(), "Finalmouse");
        assert!(fm_ul2.is_wired_only());
        assert_eq!(fm_ul2.battery_capacity_mah, 0);
        assert_eq!(fm_ul2.max_polling_hz_wired, 500);

        let fm_sl12 = builtin_spec("finalmouse-starlight-12-small");
        assert_eq!(fm_sl12.brand_name(), "Finalmouse");
        assert!(!fm_sl12.is_wired_only());
        assert_eq!(fm_sl12.battery_capacity_mah, 250);
        assert_eq!(fm_sl12.official_max_hours_1000hz, 160.0);

        let fm_ulx = builtin_spec("finalmouse-ultralightx-cheetah");
        assert_eq!(fm_ulx.brand_name(), "Finalmouse");
        assert_eq!(fm_ulx.vendor_id, "0x361D");
        assert_eq!(fm_ulx.max_dpi, 26000);
        assert_eq!(fm_ulx.max_polling_hz_wireless, 8000);

        let fm_slx = builtin_spec("finalmouse-slx");
        assert_eq!(fm_slx.brand_name(), "Finalmouse");
        assert_eq!(fm_slx.release_year, Some(2026));
        assert_eq!(fm_slx.max_polling_hz_wireless, 8000);
        assert_eq!(fm_slx.weight_grams, Some(38.0));

        let zowie_u2_ew = builtin_spec("zowie-u2-ew");
        assert_eq!(zowie_u2_ew.brand_name(), "ZOWIE");
        assert!(!zowie_u2_ew.is_wired_only());
        assert!(!zowie_u2_ew.supports_bluetooth);
        assert_eq!(zowie_u2_ew.release_year, Some(2026));
        assert_eq!(zowie_u2_ew.max_dpi, 42000);
        assert_eq!(zowie_u2_ew.max_polling_hz_wireless, 8000);
        assert_eq!(zowie_u2_ew.max_polling_hz_wired, 8000);
        assert_eq!(zowie_u2_ew.official_max_hours_1000hz, 143.0);

        let zowie_ec2_dw = builtin_spec("zowie-ec2-dw");
        assert_eq!(zowie_ec2_dw.brand_name(), "ZOWIE");
        assert!(!zowie_ec2_dw.is_wired_only());
        assert_eq!(zowie_ec2_dw.max_polling_hz_wireless, 4000);
        assert_eq!(zowie_ec2_dw.official_max_hours_1000hz, 80.0);

        let zowie_ec2_cw = builtin_spec("zowie-ec2-cw");
        assert_eq!(zowie_ec2_cw.brand_name(), "ZOWIE");
        assert!(!zowie_ec2_cw.is_wired_only());
        assert_eq!(zowie_ec2_cw.battery_capacity_mah, 300);
        assert_eq!(zowie_ec2_cw.official_max_hours_1000hz, 70.0);

        let zowie_ec2_c = builtin_spec("zowie-ec2-c");
        assert_eq!(zowie_ec2_c.brand_name(), "ZOWIE");
        assert!(zowie_ec2_c.is_wired_only());
        assert_eq!(zowie_ec2_c.battery_capacity_mah, 0);
        assert_eq!(zowie_ec2_c.max_polling_hz_wired, 1000);

        let zowie_fk2 = builtin_spec("zowie-fk2");
        assert_eq!(zowie_fk2.brand_name(), "ZOWIE");
        assert!(zowie_fk2.is_wired_only());
        assert_eq!(zowie_fk2.battery_capacity_mah, 0);

        let gs_m1_pro = builtin_spec("gravastar-mercury-m1-pro");
        assert_eq!(gs_m1_pro.brand_name(), "GravaStar");
        assert!(!gs_m1_pro.is_wired_only());
        assert!(gs_m1_pro.supports_bluetooth);
        assert!(gs_m1_pro.matches_bluetooth_device_name("GravaStar M1"));
        assert_eq!(gs_m1_pro.vendor_id, "0x3554");
        assert_eq!(gs_m1_pro.max_polling_hz_wireless, 4000);
        assert_eq!(gs_m1_pro.battery_capacity_mah, 400);
        assert_eq!(gs_m1_pro.official_max_hours_1000hz, 146.0);

        let gs_m2 = builtin_spec("gravastar-mercury-m2");
        assert_eq!(gs_m2.brand_name(), "GravaStar");
        assert!(!gs_m2.is_wired_only());
        assert!(gs_m2.supports_bluetooth);
        assert_eq!(gs_m2.max_polling_hz_wireless, 1000);
        assert_eq!(gs_m2.battery_capacity_mah, 300);

        let gs_x = builtin_spec("gravastar-mercury-x");
        assert_eq!(gs_x.brand_name(), "GravaStar");
        assert!(!gs_x.is_wired_only());
        assert!(gs_x.supports_bluetooth);
        assert!(gs_x.matches_bluetooth_device_name("GravaStar X"));
        assert_eq!(gs_x.max_dpi, 32000);
        assert_eq!(gs_x.weight_grams, Some(49.0));

        let gs_x_pro = builtin_spec("gravastar-mercury-x-pro");
        assert_eq!(gs_x_pro.brand_name(), "GravaStar");
        assert!(!gs_x_pro.is_wired_only());
        assert!(gs_x_pro.supports_bluetooth);
        assert_eq!(gs_x_pro.max_dpi, 32000);
        assert_eq!(gs_x_pro.max_polling_hz_wireless, 8000);
        assert_eq!(gs_x_pro.max_polling_hz_wired, 8000);
        assert_eq!(gs_x_pro.battery_capacity_mah, 400);

        let gs_x_air = builtin_spec("gravastar-mercury-x-air");
        assert_eq!(gs_x_air.brand_name(), "GravaStar");
        assert!(!gs_x_air.is_wired_only());
        assert!(gs_x_air.supports_bluetooth);
        assert_eq!(gs_x_air.release_year, Some(2026));
        assert_eq!(gs_x_air.max_polling_hz_wireless, 8000);
        assert_eq!(gs_x_air.weight_grams, Some(56.0));

        let vaxee_np01_ergo = builtin_spec("vaxee-np-01-ergo-wireless");
        assert_eq!(vaxee_np01_ergo.brand_name(), "VAXEE");
        assert!(!vaxee_np01_ergo.is_wired_only());
        assert!(!vaxee_np01_ergo.supports_bluetooth);
        assert_eq!(vaxee_np01_ergo.release_year, Some(2026));
        assert_eq!(vaxee_np01_ergo.max_dpi, 42000);
        assert_eq!(vaxee_np01_ergo.max_polling_hz_wireless, 8000);
        assert_eq!(vaxee_np01_ergo.max_polling_hz_wired, 8000);
        assert_eq!(vaxee_np01_ergo.battery_capacity_mah, 400);
        assert_eq!(vaxee_np01_ergo.official_max_hours_1000hz, 98.0);

        let vaxee_np01s_v3 = builtin_spec("vaxee-np-01s-v3-wireless");
        assert_eq!(vaxee_np01s_v3.brand_name(), "VAXEE");
        assert!(!vaxee_np01s_v3.is_wired_only());
        assert_eq!(vaxee_np01s_v3.release_year, Some(2026));
        assert_eq!(vaxee_np01s_v3.max_polling_hz_wireless, 8000);
        assert_eq!(vaxee_np01s_v3.weight_grams, Some(59.0));

        let vaxee_e1 = builtin_spec("vaxee-e1-wireless");
        assert_eq!(vaxee_e1.brand_name(), "VAXEE");
        assert!(!vaxee_e1.is_wired_only());
        assert_eq!(vaxee_e1.max_polling_hz_wireless, 4000);
        assert_eq!(vaxee_e1.max_dpi, 30000);
        assert_eq!(vaxee_e1.battery_capacity_mah, 400);

        let vaxee_xe_wired = builtin_spec("vaxee-xe");
        assert_eq!(vaxee_xe_wired.brand_name(), "VAXEE");
        assert!(vaxee_xe_wired.is_wired_only());
        assert_eq!(vaxee_xe_wired.battery_capacity_mah, 0);
        assert_eq!(vaxee_xe_wired.max_polling_hz_wireless, 0);
        assert_eq!(vaxee_xe_wired.max_polling_hz_wired, 1000);

        let vaxee_outset_ax = builtin_spec("vaxee-outset-ax");
        assert_eq!(vaxee_outset_ax.brand_name(), "VAXEE");
        assert!(vaxee_outset_ax.is_wired_only());
        assert_eq!(vaxee_outset_ax.battery_capacity_mah, 0);
        assert_eq!(vaxee_outset_ax.release_year, Some(2021));
    }

    #[test]
    fn v2_json_deserializes_with_compatible_defaults() {
        let v2_json = r#"{
          "schemaVersion": 2,
          "deviceKind": "legacy-mouse",
          "displayName": "Legacy Mouse",
          "vendorId": "0x37B0",
          "sensor": "PAW3395",
          "batteryCapacityMah": 300,
          "officialMaxHours1000Hz": 70.0,
          "communityMaxHours1000Hz": 60.0,
          "maxHoursAt100Pct": 70.0,
          "maxPollingHzWireless": 1000,
          "maxPollingHzWired": 1000,
          "maxDpi": 26000
        }"#;
        let parsed: MouseSpec = serde_json::from_str(v2_json).expect("v2 json must parse");
        assert_eq!(parsed.min_dpi, 50);
        assert_eq!(parsed.max_dpi_stages, 5);
        assert_eq!(parsed.debounce_min_ms, 0);
        assert_eq!(parsed.debounce_max_ms, 15);
        assert_eq!(parsed.debounce_step_ms, 1);
        assert_eq!(parsed.profile_count, 3);
        assert_eq!(parsed.bms_calibration_tier, "spec_baseline");
        assert!(parsed.hours_by_hz.is_empty());
    }

    #[test]
    fn max_remaining_hours_scales_with_soc_and_hz() {
        assert!(
            (max_remaining_hours_for_soc("attack-shark-x11", 1000, 100.0) - 65.0).abs() < 1e-6
        );
        assert!((max_remaining_hours_for_soc("attack-shark-x11", 1000, 50.0) - 32.5).abs() < 1e-6);
        assert!((max_remaining_hours_for_soc("lamzu-maya", 500, 100.0) - 85.0).abs() < 1e-6);
        assert!((max_remaining_hours_for_soc("lamzu-maya", 8000, 100.0) - 17.0).abs() < 1e-6);
        assert!((max_remaining_hours_for_soc("lamzu-maya-x-v2", 8000, 100.0) - 40.0).abs() < 1e-6);
        assert!(
            (max_remaining_hours_for_soc("lamzu-maya-x-v2", 1000, 100.0) - 180.0).abs() < 1e-6
        );
    }

    #[test]
    fn remote_spec_validation_rejects_corrupted_or_out_of_bounds_specs() {
        let valid = builtin_spec("lamzu-maya");
        assert!(validate_remote_spec(&valid, "lamzu-maya"));
        assert_eq!(valid.effective_bottom_dpi_mode(), Some("hardware"));

        let x11 = builtin_spec("attack-shark-x11");
        assert!(validate_remote_spec(&x11, "attack-shark-x11"));
        assert_eq!(x11.effective_bottom_dpi_mode(), Some("software"));

        let compx = builtin_spec("lamzu-atlantis-og-v2-pro");
        assert!(validate_remote_spec(&compx, "lamzu-atlantis-og-v2-pro"));
        assert_eq!(compx.effective_bottom_dpi_mode(), Some("software"));

        // Wrong device kind
        assert!(!validate_remote_spec(&valid, "attack-shark-x11"));

        // Out-of-bounds DPI
        let mut bad_dpi = valid.clone();
        bad_dpi.max_dpi = 999_999;
        assert!(!validate_remote_spec(&bad_dpi, "lamzu-maya"));

        // Out-of-bounds debounce
        let mut bad_db = valid.clone();
        bad_db.debounce_max_ms = 200;
        assert!(!validate_remote_spec(&bad_db, "lamzu-maya"));

        // Invalid polling rate
        let mut bad_rate = valid.clone();
        bad_rate.wireless_polling_rates.push(16000);
        assert!(!validate_remote_spec(&bad_rate, "lamzu-maya"));

        // Invalid bottom_dpi_mode
        let mut bad_mode = valid.clone();
        bad_mode.bottom_dpi_mode = Some("invalid".to_string());
        assert!(!validate_remote_spec(&bad_mode, "lamzu-maya"));
    }

    #[test]
    fn all_models_have_verified_usb_bt_detection_and_protocol_wiring() {
        const PURE_DRIVERLESS_BRANDS: &[&str] = &["ZOWIE", "VAXEE"];
        const PURE_DRIVERLESS_KINDS: &[&str] = &[
            // Finalmouse legacy pure-driverless (5) + Starlight-12 / Starlight Pro (4)
            "finalmouse-air58-ninja",
            "finalmouse-scream-one",
            "finalmouse-tournament-pro",
            "finalmouse-ultralight-2-cape-town",
            "finalmouse-ultralight-pro",
            "finalmouse-starlight-12-small",
            "finalmouse-starlight-12-medium",
            "finalmouse-starlight-pro-small",
            "finalmouse-starlight-pro-medium",
            // Pulsar OLED eS pure-driverless series (9)
            "pulsar-x2a-es",
            "pulsar-x2h-es",
            "pulsar-xlite-v3-es",
            "pulsar-x2-v3-es-mini",
            "pulsar-x2a-v3-es-mini",
            "pulsar-x2h-v3-es",
            "pulsar-x2h-v3-es-mini",
            "pulsar-xlite-v4-es",
            "pulsar-xlite-v4-es-mini",
            // Ninjutso pure-driverless (2)
            "ninjutso-vaxee-sora-4k",
            "ninjutso-origin-one-x",
            // G-Wolves open-source firmware edition (no proprietary driver/WebHID)
            "g-wolves-hati-s-open-source-wireless",
        ];

        let mut full_hid_count = 0usize;
        let mut detect_only_count = 0usize;

        for &kind in ALL_SUPPORTED_DEVICE_KINDS {
            let Some(spec) = builtin_spec_ref(kind) else {
                continue;
            };
            assert!(
                spec.vendor_id_u16().is_some(),
                "{kind} must have non-zero hex vendorId (got {})",
                spec.vendor_id
            );
            if spec.protocol != "driverless" {
                assert!(
                    spec.has_any_usb_pid(),
                    "{kind} must have at least one wired or wireless USB PID"
                );
            }
            match spec.support_level.as_str() {
                "full_hid" => {
                    full_hid_count += 1;
                    assert_ne!(
                        spec.protocol, "driverless",
                        "{kind} cannot be full_hid with driverless protocol"
                    );
                }
                "detect_only" => {
                    let is_whitelisted = PURE_DRIVERLESS_BRANDS.contains(&spec.brand_name())
                        || PURE_DRIVERLESS_KINDS.contains(&kind);
                    assert!(
                        is_whitelisted,
                        "{kind} ({}) is detect_only but NOT in the pure-driverless whitelist",
                        spec.brand_name()
                    );
                    assert_eq!(
                        spec.protocol, "driverless",
                        "pure-driverless {kind} must use protocol=\"driverless\""
                    );
                    detect_only_count += 1;
                }
                other => panic!("{kind} has invalid support_level: {other}"),
            }
            assert!(
                matches!(
                    spec.protocol.as_str(),
                    "aurora"
                        | "compx"
                        | "compx_bk"
                        | "x11"
                        | "razer"
                        | "logitech_hidpp"
                        | "pulsar"
                        | "hitscan"
                        | "endgame_gear"
                        | "finalmouse"
                        | "ninjutso"
                        | "royuan"
                        | "inzone"
                        | "ajazz"
                        | "scyrox_gen2"
                        | "steelseries"
                        | "waizowl"
                        | "wallhack"
                        | "vgn"
                        | "pwnage"
                        | "mchose"
                        | "asus_rog"
                        | "darmoshark"
                        | "gwolves"
                        | "keychron"
                        | "rawm_hub2"
                        | "driverless"
                ),
                "{kind} has unknown protocol: {}",
                spec.protocol
            );
            if spec.is_wired_only() {
                assert!(
                    spec.wireless_pids_u16().is_empty(),
                    "wired-only {kind} must not define wireless PIDs"
                );
                assert_eq!(spec.battery_capacity_mah, 0);
            }
            if spec.supports_bluetooth {
                assert!(
                    !spec.bluetooth_device_names.is_empty(),
                    "BT-capable {kind} must have non-empty bluetooth_device_names"
                );
            }
        }

        assert_eq!(full_hid_count + detect_only_count, ALL_SUPPORTED_DEVICE_KINDS.len());
        assert_eq!(detect_only_count, 85, "expected exactly 85 pure-driverless models, got {detect_only_count}");
        assert_eq!(full_hid_count, 715, "expected exactly 715 full_hid models, got {full_hid_count}");

        // ASUS ROG VID/PID, excluded non-mouse/bootloader PID, and SpeedNova 8K disambiguation tests (39 models)
        let rog_kinds: Vec<&str> = ALL_SUPPORTED_DEVICE_KINDS
            .iter()
            .copied()
            .filter(|k| k.starts_with("asus-rog-"))
            .collect();
        assert_eq!(rog_kinds.len(), 39);
        for kind in &rog_kinds {
            let sp = builtin_spec(kind);
            assert_eq!(sp.brand_name(), "ASUS ROG");
            assert_eq!(sp.support_level, "full_hid");
            assert_eq!(sp.protocol, "asus_rog");
        }
        assert_eq!(
            find_spec_for_usb_device(0x0B05, 0x1ACF, Some("ROG OMNI BOOTLOADER")),
            None
        );
        assert_eq!(
            find_spec_for_usb_device(0x0B05, 0x1AD0, Some("ROG HARPE II EXTREME EDITION 20")),
            Some(("asus-rog-harpe-ii-extreme-edition-20", false))
        );
        assert_eq!(
            find_spec_for_usb_device(0x0B05, 0x1AD0, Some("ROG HARPE II ACE")),
            Some(("asus-rog-harpe-ii-ace", false))
        );
        assert_eq!(
            find_spec_for_usb_device(0x0B05, 0x1C69, Some("ROG HARPE II ACE")),
            Some(("asus-rog-harpe-ii-ace", true))
        );

        // MCHOSE VID/PID, blacklist exclusion, and shared-PID disambiguation tests (44 models, 0 collisions)
        let mchose_kinds: Vec<&str> = ALL_SUPPORTED_DEVICE_KINDS
            .iter()
            .copied()
            .filter(|k| k.starts_with("mchose-"))
            .collect();
        assert_eq!(mchose_kinds.len(), 44);
        for kind in &mchose_kinds {
            let sp = builtin_spec(kind);
            assert_eq!(sp.brand_name(), "MCHOSE");
            assert_eq!(sp.support_level, "full_hid");
            assert_eq!(sp.protocol, "mchose");
        }
        assert_eq!(find_spec_for_usb_device(0x3837, 0x1015, Some("MCHOSE Keyboard")), None);
        assert_eq!(
            find_spec_for_usb_device(0xA8A4, 0x2255, Some("MCHOSE G7 Gaming Mouse")),
            Some(("mchose-g7", true))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3837, 0x4033, Some("MCHOSE A7 V3 Ultra+")),
            Some(("mchose-a7-v3-ultra-plus", true))
        );

        // Pwnage VID/PID, wired-only, keyboard exclusion, and CompX CID=7 disambiguation tests (17 models, 0 collisions)
        let pwnage_kinds: Vec<&str> = ALL_SUPPORTED_DEVICE_KINDS
            .iter()
            .copied()
            .filter(|k| k.starts_with("pwnage-"))
            .collect();
        assert_eq!(pwnage_kinds.len(), 17);
        let mut pwnage_wired_only = 0usize;
        for kind in &pwnage_kinds {
            let sp = builtin_spec(kind);
            assert_eq!(sp.brand_name(), "Pwnage");
            assert_eq!(sp.support_level, "full_hid");
            assert!(sp.protocol == "compx" || sp.protocol == "pwnage");
            assert!(!sp.supports_bluetooth, "{kind} must be Bluetooth-free");
            if sp.is_wired_only() {
                pwnage_wired_only += 1;
            }
            let vid = sp.vendor_id_u16().expect("pwnage vendor_id");
            for pid in sp.wired_pids_u16() {
                assert!(
                    find_spec_for_usb_device(vid, pid, Some(&sp.display_name)).is_some(),
                    "failed to resolve Pwnage wired {kind} ({vid:04X}:{pid:04X})"
                );
            }
            for pid in sp.wireless_pids_u16() {
                assert!(
                    find_spec_for_usb_device(vid, pid, Some(&sp.display_name)).is_some(),
                    "failed to resolve Pwnage wireless {kind} ({vid:04X}:{pid:04X})"
                );
            }
        }
        assert_eq!(pwnage_wired_only, 4);
        // Zenblade 65 keyboards MUST NEVER match as mice
        assert_eq!(find_spec_for_usb_device(0x3662, 0x1001, Some("Zenblade 65")), None);
        assert_eq!(find_spec_for_usb_device(0x3662, 0x1002, Some("Zenblade 65 V2")), None);
        // Pwnage Hub & Symm 3 direct VID/PID resolution
        assert_eq!(find_spec_for_usb_device(0x3662, 0x200B, None), Some(("pwnage-vanta", true)));
        assert_eq!(find_spec_for_usb_device(0x3662, 0x200A, None), Some(("pwnage-vanta", false)));
        assert_eq!(find_spec_for_usb_device(0x3662, 0x2011, None), Some(("pwnage-ultra-custom-pro-symm-3", true)));
        assert_eq!(find_spec_for_usb_device(0x3662, 0x2012, None), Some(("pwnage-ultra-custom-pro-symm-3", false)));
        assert_eq!(find_spec_for_usb_device(0x3662, 0x0001, None), Some(("pwnage-stormbreaker", true)));
        assert_eq!(find_spec_for_usb_device(0x3662, 0x0004, None), Some(("pwnage-stormbreaker", false)));
        assert_eq!(find_spec_for_usb_device(0x258A, 0x1007, None), Some(("pwnage-altier", true)));
        // Shared BK 0x25A7:FA7B/0xFA7C zero-collision check: Pwnage (CID=7) vs LAMZU (CID=0x27) vs Pulsar (CID=0x06)
        assert_eq!(
            crate::compx_protocol::try_resolve_compx_device_kind(0x25A7, 0xFA7B, Some((7, 1)), None),
            Some("pwnage-ultra-custom-wireless-symm-1-gen-2")
        );
        assert_eq!(
            crate::compx_protocol::try_resolve_compx_device_kind(0x25A7, 0xFA7C, Some((7, 2)), None),
            Some("pwnage-ultra-custom-wireless-symm-2")
        );
        assert_eq!(
            crate::compx_protocol::try_resolve_compx_device_kind(0x25A7, 0xFA7B, Some((7, 3)), None),
            Some("pwnage-ultra-custom-wireless-ergo-gen-2")
        );
        assert_eq!(
            crate::compx_protocol::try_resolve_compx_device_kind(0x25A7, 0xFA7C, Some((7, 4)), None),
            Some("pwnage-ultra-custom-wireless-ambi")
        );
        assert_eq!(
            crate::compx_protocol::try_resolve_compx_device_kind(0x25A7, 0xFA7B, Some((0x27, 1)), None),
            Some("lamzu-atlantis-og-bk")
        );
        assert_eq!(
            crate::compx_protocol::try_resolve_compx_device_kind(0x25A7, 0xFA7C, Some((0x27, 2)), None),
            Some("lamzu-atlantis-mini-bk")
        );
        assert_eq!(
            crate::compx_protocol::try_resolve_compx_device_kind(0x25A7, 0xFA7B, Some((0x06, 1)), Some("Pulsar X2")),
            Some("pulsar-x2")
        );

        // VGN VID/PID, alt-VID, BT, and CompX CID/MID disambiguation tests (44 models, 0 collisions)
        let vgn_kinds: Vec<&str> = ALL_SUPPORTED_DEVICE_KINDS
            .iter()
            .copied()
            .filter(|k| k.starts_with("vgn-"))
            .collect();
        assert_eq!(vgn_kinds.len(), 44);
        for kind in &vgn_kinds {
            let sp = builtin_spec(kind);
            assert_eq!(sp.brand_name(), "VGN");
            assert_eq!(sp.support_level, "full_hid");
            assert!(sp.protocol == "compx" || sp.protocol == "vgn");
            let vid = sp.vendor_id_u16().expect("vgn vendor_id");
            for pid in sp.wired_pids_u16() {
                assert!(
                    find_spec_for_usb_device(vid, pid, Some(&sp.display_name)).is_some(),
                    "failed to resolve VGN wired {kind} ({vid:04X}:{pid:04X})"
                );
            }
            for pid in sp.wireless_pids_u16() {
                assert!(
                    find_spec_for_usb_device(vid, pid, Some(&sp.display_name)).is_some(),
                    "failed to resolve VGN wireless {kind} ({vid:04X}:{pid:04X})"
                );
            }
            if sp.supports_bluetooth {
                let first_bt = sp.bluetooth_device_names.first().expect("vgn bt name");
                assert_eq!(
                    find_spec_for_bluetooth_device(first_bt),
                    Some(*kind),
                    "BT name {first_bt} must resolve to {kind}"
                );
            }
        }
        // Alt-VID hardware revisions
        assert_eq!(find_spec_for_usb_device(0x3837, 0x4042, None), Some(("vgn-dragonfly-3-se", false)));
        assert_eq!(find_spec_for_usb_device(0x372E, 0x10AC, None), Some(("vgn-dragonfly-king", true)));
        assert_eq!(find_spec_for_usb_device(0x372E, 0x10AD, None), Some(("vgn-dragonfly-king", false)));
        assert_eq!(find_spec_for_usb_device(0x3554, 0xFB59, Some("VGN Dragonfly 3 Master")), Some(("vgn-dragonfly-3-master", true)));
        assert_eq!(find_spec_for_usb_device(0x3554, 0xFB58, Some("VGN Dragonfly 3 Master+")), Some(("vgn-dragonfly-3-master-plus", false)));
        assert_eq!(find_spec_for_usb_device(0x391D, 0x1038, None), Some(("vgn-dragonfly-f1-v2-se-plus", true)));
        // Shared 0x3554:0xF511 disambiguation: VGN F1 SE (cid=118) vs AJAZZ (cid=20)
        assert_eq!(
            find_spec_for_usb_device(0x3554, 0xF511, Some("VGN Dragonfly F1 SE")),
            Some(("vgn-dragonfly-f1-se", true))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3554, 0xF511, Some("AJAZZ AJ199")),
            Some(("ajazz-aj199", true))
        );
        assert_eq!(
            crate::compx_protocol::try_resolve_compx_device_kind(0x3554, 0xF511, Some((118, 13)), None),
            Some("vgn-dragonfly-f1-se")
        );
        assert_eq!(
            crate::compx_protocol::try_resolve_compx_device_kind(0x3554, 0xF511, Some((20, 0)), None),
            Some("ajazz-aj199")
        );
        assert_eq!(
            crate::compx_protocol::try_resolve_compx_device_kind(0x3554, 0xF502, Some((2, 1)), None),
            Some("vgn-dragonfly-f1-pro")
        );
        assert_eq!(
            crate::compx_protocol::try_resolve_compx_device_kind(0x3554, 0xF502, Some((2, 5)), None),
            Some("vgn-dragonfly-f1-moba")
        );
        assert_eq!(
            crate::compx_protocol::try_resolve_compx_device_kind(0x391D, 0x1032, Some((118, 64)), None),
            Some("vgn-dragonfly-f2-master-gt")
        );

        // Waizowl VID/PID resolution tests (OwlNest 0x1915, UWB 0x1FC9, OGM One x11 0x1D57)
        assert_eq!(find_spec_for_usb_device(0x1915, 0x3302, Some("WAIZOWL TRIAINA")), Some(("waizowl-triaina", true)));
        assert_eq!(find_spec_for_usb_device(0x1915, 0x3301, Some("WAIZOWL TRIAINA")), Some(("waizowl-triaina", false)));
        assert_eq!(find_spec_for_usb_device(0x1FC9, 0x00A4, Some("Waizowl Cloud Ultra")), Some(("waizowl-cloud-ultra", true)));
        assert_eq!(find_spec_for_usb_device(0x1915, 0x07A0, Some("WAIZOWL OGM PRO V2")), Some(("waizowl-ogm-pro-v2", true)));
        assert_eq!(find_spec_for_usb_device(0x1915, 0x07A2, Some("WAIZOWL OGM PRO V2")), Some(("waizowl-ogm-pro-v2", true)));
        assert_eq!(find_spec_for_usb_device(0x1D57, 0xFA60, Some("WAIZOWL OGM ONE")), Some(("waizowl-ogm-one", false)));

        // WALLHACK VID 0x3879 resolution tests (must match M-001 0x1110 wireless-only and NOT K-001 0x0806)
        assert_eq!(find_spec_for_usb_device(0x3879, 0x1110, Some("WALLHACK M-001")), Some(("wallhack-m-001", false)));
        assert_eq!(find_spec_for_usb_device(0x3879, 0x0806, Some("WALLHACK K-001")), None);
        let wh = builtin_spec("wallhack-m-001");
        assert_eq!(wh.brand_name(), "WALLHACK");
        assert!(wh.wireless_only);
        assert!(wh.hot_swap_battery);
        assert!(wh.has_charging_dock);
        assert!(!wh.is_wired_only());
        assert_eq!(wh.battery_capacity_mah, 250);

        // SteelSeries VID 0x1038 resolution tests (must NOT match Acer Predator 0x1714 or Arctis 0x2206)
        assert_eq!(find_spec_for_usb_device(0x1038, 0x1892, Some("Aerox 3 Wireless Gen 2")), Some(("steelseries-aerox-3-wireless-gen-2", true)));
        assert_eq!(find_spec_for_usb_device(0x1038, 0x1890, Some("Aerox 3 Wireless Gen 2")), Some(("steelseries-aerox-3-wireless-gen-2", false)));
        assert_eq!(find_spec_for_usb_device(0x1038, 0x1870, Some("Rival 3 Gen 2")), Some(("steelseries-rival-3-gen-2", true)));
        assert_eq!(find_spec_for_usb_device(0x1038, 0x1872, Some("Rival 3 Wireless Gen 2")), Some(("steelseries-rival-3-wireless-gen-2", false)));
        assert_eq!(find_spec_for_usb_device(0x1038, 0x182E, Some("Prime")), Some(("steelseries-prime", true)));
        assert_eq!(find_spec_for_usb_device(0x1038, 0x1832, Some("Sensei Ten")), Some(("steelseries-sensei-ten", true)));
        assert_eq!(find_spec_for_usb_device(0x1038, 0x1714, Some("Predator Gaming Mouse")), None);
        assert_eq!(find_spec_for_usb_device(0x1038, 0x2206, Some("Arctis Nova 7X")), None);

        // Scyrox Gen 1 (CompX CID 62) & Gen 2 (VID 0x395A) resolution tests
        assert_eq!(find_spec_for_compx_cid_mid(0x3554, 62, 1), Some("scyrox-v8"));
        assert_eq!(find_spec_for_compx_cid_mid(0x3554, 62, 2), Some("scyrox-v6"));
        assert_eq!(find_spec_for_usb_device(0x395A, 0x000B, None), Some(("scyrox-v6s", true)));
        assert_eq!(find_spec_for_usb_device(0x395A, 0x000C, None), Some(("scyrox-v6s", false)));
        assert_eq!(find_spec_for_usb_device(0x395A, 0x000D, None), Some(("scyrox-v8s", true)));
        assert_eq!(find_spec_for_usb_device(0x395A, 0x000E, None), Some(("scyrox-v8s", false)));
        assert_eq!(find_spec_for_usb_device(0x395A, 0x0005, None), Some(("scyrox-v12m", true)));
        assert_eq!(find_spec_for_usb_device(0x395A, 0x000A, None), Some(("scyrox-v12m", false)));
        assert_eq!(find_spec_for_usb_device(0x395A, 0x0003, None), Some(("scyrox-v12l", true)));
        assert_eq!(find_spec_for_usb_device(0x395A, 0x0008, None), Some(("scyrox-v12l", false)));

        // SONY INZONE Mouse-A USB resolution (must NOT match INZONE KBD-H75 0x0FB0)
        assert_eq!(
            find_spec_for_usb_device(0x054C, 0x0FAE, Some("INZONE Mouse-A")),
            Some(("sony-inzone-mouse-a", true))
        );
        assert_eq!(
            find_spec_for_usb_device(0x054C, 0x0FAF, Some("INZONE Mouse-A")),
            Some(("sony-inzone-mouse-a", false))
        );
        assert_eq!(
            find_spec_for_usb_device(0x054C, 0x0FB0, Some("INZONE KBD-H75")),
            None
        );

        // Direct USB & CompX resolution tests (VXE R1 series must NEVER be misidentified as LAMZU)
        assert_eq!(
            find_spec_for_usb_device(0x3554, 0xF58F, Some("VXE R1")),
            Some(("vxe-r1", true))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3554, 0xF58F, Some("VXE R1SE+")),
            Some(("vxe-r1-se-plus", true))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3554, 0xF58F, Some("VXE R1SE")),
            Some(("vxe-r1-se", true))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3554, 0xF58C, Some("VXE R1 Pro Max")),
            Some(("vxe-r1-pro-max", true))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3554, 0xF58E, Some("VXE R1")),
            Some(("vxe-r1", false))
        );
        assert_eq!(
            crate::compx_protocol::try_resolve_compx_device_kind(0x3554, 0xF58F, None, Some("VXE R1")),
            Some("vxe-r1")
        );
        assert_eq!(find_spec_for_bluetooth_device("VXE R1"), Some("vxe-r1"));
        assert_eq!(
            find_spec_for_usb_device(0x1532, 0x00C1, Some("Razer Viper V3 Pro")),
            Some(("razer-viper-v3-pro", false))
        );
        assert_eq!(
            find_spec_for_usb_device(0x046D, 0xC09B, Some("Logitech G PRO X SUPERLIGHT 2")),
            Some(("logitech-pro-x-superlight-2", true))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3057, 0x1010, Some("VAXEE E1")),
            Some(("vaxee-e1-wireless", true))
        );
    }

    #[test]
    fn newly_wired_brands_resolve_usb_vid_pid_cleanly() {
        // Pulsar P1-P5
        assert_eq!(
            find_spec_for_usb_device(0x3710, 0x1401, Some("Pulsar Xlite Wired (2021)")),
            Some(("pulsar-xlite-wired-2021", true))
        );
        assert_eq!(
            find_spec_for_usb_device(0x25A7, 0xFA7C, Some("Pulsar X2")),
            Some(("pulsar-x2", false))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3554, 0xF508, Some("Pulsar X2V2")),
            Some(("pulsar-x2v2", false))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3710, 0x5402, Some("Pulsar X2 v3")),
            Some(("pulsar-x2-v3", false))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3710, 0x5406, Some("Pulsar X2 CrazyLight Mini")),
            Some(("pulsar-x2-crazylight-mini", false))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3710, 0x5406, Some("Pulsar Pro Series Susanto-X")),
            Some(("pulsar-pro-series-susanto-x", false))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3710, 0x5404, Some("Pulsar Feinmann F01")),
            Some(("pulsar-feinmann-f01", false))
        );

        // HITSCAN Gen1 / Gen2
        assert_eq!(
            find_spec_for_usb_device(0x3770, 0x0100, Some("HITSCAN Hyperlight")),
            Some(("hitscan-hyperlight", true))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3770, 0x0136, Some("HITSCAN Hyperlight X")),
            Some(("hitscan-hyperlight-x", true))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3770, 0x0194, Some("HITSCAN Hyperlight N")),
            Some(("hitscan-hyperlight-n", true))
        );

        // Endgame Gear F1-F5
        assert_eq!(
            find_spec_for_usb_device(0x3367, 0x1970, Some("Endgame Gear OP1w 4k")),
            Some(("egg-op1w-4k", false))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3367, 0x1964, Some("Endgame Gear OP1 8k")),
            Some(("egg-op1-8k", true))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3367, 0x1988, Some("Endgame Gear EL1")),
            Some(("egg-el1", true))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3367, 0x1961, Some("Endgame Gear XM2we")),
            Some(("egg-xm2we", false))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3367, 0x1903, Some("Endgame Gear XM1r")),
            Some(("egg-xm1r", true))
        );
        assert_eq!(
            find_spec_for_usb_device(0x22D4, 0x1803, Some("Endgame Gear XM1")),
            Some(("egg-xm1", true))
        );

        // Finalmouse ULX / SLX
        assert_eq!(
            find_spec_for_usb_device(0x361D, 0x0100, Some("Finalmouse UltralightX Cheetah (S)")),
            Some(("finalmouse-ultralightx-cheetah", false))
        );
        assert_eq!(
            find_spec_for_usb_device(0x361D, 0x0300, Some("Finalmouse SLX (Starlight X)")),
            Some(("finalmouse-slx", false))
        );

        // Ninjutso Legacy / PixArt / CX248A / Holtek / Sora 4K (CompX)
        assert_eq!(
            find_spec_for_usb_device(0x1915, 0xAE1C, Some("Ninjutso Sora V2")),
            Some(("ninjutso-sora-v2", false))
        );
        assert_eq!(
            find_spec_for_usb_device(0x093A, 0xEB02, Some("Ninjutso Sora V3")),
            Some(("ninjutso-sora-v3", false))
        );
        assert_eq!(
            find_spec_for_usb_device(0x248A, 0x5B2F, Some("Ninjutso Sora")),
            Some(("ninjutso-sora", false))
        );
        assert_eq!(
            find_spec_for_usb_device(0x04D9, 0xA23A, Some("Ninjutso Katana")),
            Some(("ninjutso-katana", true))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3554, 0xF51B, Some("Ninjutso Sora 4K")),
            Some(("ninjutso-sora-4k", false))
        );

        // Attack Shark X11-family & X3 Pro (Royuan)
        assert_eq!(
            find_spec_for_usb_device(0x1D57, 0xFA60, Some("ATTACK SHARK X11")),
            Some(("attack-shark-x11", false))
        );
        assert_eq!(
            find_spec_for_usb_device(0x1D57, 0xFA55, Some("ATTACK SHARK X11")),
            Some(("attack-shark-x11", true))
        );
        assert_eq!(
            find_spec_for_usb_device(0x1D57, 0xFA65, Some("ATTACK SHARK X8 PRO")),
            Some(("attack-shark-x8-pro", false))
        );
        assert_eq!(
            find_spec_for_usb_device(0x3151, 0x402D, Some("ATTACK SHARK X3 PRO")),
            Some(("attack-shark-x3-pro", false))
        );
    }

    #[test]
    fn ajazz_all_protocol_families_resolve_cleanly() {
        // CompX Driver (J) VID 0x3554 CID=20 MID disambiguation
        assert_eq!(find_spec_for_compx_cid_mid(0x3554, 20, 10), Some("ajazz-am3-max"));
        assert_eq!(find_spec_for_compx_cid_mid(0x3554, 20, 9), Some("ajazz-am3-pro"));
        assert_eq!(find_spec_for_compx_cid_mid(0x3554, 20, 2), Some("ajazz-aj139-pro-4k"));
        assert_eq!(find_spec_for_compx_cid_mid(0x3554, 20, 15), Some("ajazz-aj139-v2-apex"));
        assert_eq!(find_spec_for_compx_cid_mid(0x3554, 20, 16), Some("ajazz-aj179-v2-titan"));

        // NearLink Driver (W1) unique PIDs on VID 0x7768
        assert_eq!(
            find_spec_for_usb_device(0x7768, 0x6D26, Some("AJAZZ AJ159 NL")),
            Some(("ajazz-aj159-nl", true))
        );
        assert_eq!(
            find_spec_for_usb_device(0x7768, 0x6425, Some("AJAZZ NearLink")),
            Some(("ajazz-aj159-nlp", false))
        );
        assert_eq!(
            find_spec_for_usb_device(0x7768, 0x642E, Some("AJAZZ NearLink")),
            Some(("ajazz-aj179-nlp", false))
        );

        // AJ200 / AJ200P AI unique PIDs on VID 0x363C
        assert_eq!(
            find_spec_for_usb_device(0x363C, 0xED1B, Some("AJ200P AI MASTER")),
            Some(("ajazz-aj200p-ai-master", true))
        );
        assert_eq!(
            find_spec_for_usb_device(0x363C, 0xED1C, Some("AJ200P AI MASTER")),
            Some(("ajazz-aj200p-ai-master", false))
        );

        // YJX2012 / NACODEX unique PIDs on VID 0xA8A4 / 0xA8A7
        assert_eq!(
            find_spec_for_usb_device(0xA8A7, 0x2222, Some("AJAZZ AJ159 V2 SE")),
            Some(("ajazz-aj159-v2-se", true))
        );
        assert_eq!(
            find_spec_for_usb_device(0xA8A4, 0x2167, Some("NJ07 MC")),
            Some(("ajazz-nj07-mc", true))
        );

        // Bluetooth name resolution
        assert_eq!(find_spec_for_bluetooth_device("AJAZZ AM3 MAX"), Some("ajazz-am3-max"));
        assert_eq!(find_spec_for_bluetooth_device("AJAZZ AJ159 NL"), Some("ajazz-aj159-nl"));
    }

    #[test]
    fn all_full_hid_protocols_and_specs_are_wired() {
        const REAL_HID_PROTOCOLS: &[&str] = &[
            "aurora",
            "compx",
            "compx_bk",
            "x11",
            "razer",
            "logitech_hidpp",
            "pulsar",
            "hitscan",
            "endgame_gear",
            "finalmouse",
            "ninjutso",
            "royuan",
            "inzone",
            "ajazz",
            "scyrox_gen2",
            "steelseries",
            "waizowl",
            "wallhack",
            "vgn",
            "pwnage",
            "mchose",
            "asus_rog",
            "darmoshark",
            "gwolves",
            "keychron",
            "rawm_hub2",
        ];

        let mut unreachable: Vec<String> = Vec::new();
        for &kind in ALL_SUPPORTED_DEVICE_KINDS {
            let Some(spec) = builtin_spec_ref(kind) else {
                continue;
            };
            if spec.support_level != "full_hid" {
                continue;
            }
            assert!(
                REAL_HID_PROTOCOLS.contains(&spec.protocol.as_str()),
                "{kind} is full_hid but has non-real/unknown protocol '{}'",
                spec.protocol
            );
            let vid = spec
                .vendor_id_u16()
                .unwrap_or_else(|| panic!("{kind} has invalid vendor_id {}", spec.vendor_id));
            let pids: Vec<u16> = spec
                .wired_pids_u16()
                .into_iter()
                .chain(spec.wireless_pids_u16())
                .collect();
            assert!(
                !pids.is_empty(),
                "{kind} is full_hid but has no wired or wireless USB PIDs"
            );

            let via_compx_cid_mid = match (spec.compx_cid, spec.compx_mid) {
                (Some(cid), Some(mid)) => find_spec_for_compx_cid_mid(vid, cid, mid) == Some(kind),
                _ => false,
            };

            let via_gwolves_compx = spec.protocol == "gwolves"
                && spec.compx_mid.is_some_and(|mid| {
                    pids.iter().any(|&pid| {
                        crate::protocols::gwolves_protocol::resolve_gwolves_compx_kind(vid, pid, mid)
                            == Some(kind)
                    })
                });

            let via_gwolves_sinowealth = spec.protocol == "gwolves"
                && vid == 0x258A
                && pids.contains(&0x0027)
                && crate::protocols::gwolves_protocol::resolve_gwolves_sinowealth_0027(
                    None,
                    Some(0x3389),
                ) == Some(kind);

            let via_scyrox_gen2 = spec.protocol == "scyrox_gen2"
                && pids.iter().any(|&pid| {
                    crate::protocols::scyrox_protocol::resolve_scyrox_gen2_kind(pid) == Some(kind)
                });

            if via_compx_cid_mid || via_gwolves_compx || via_gwolves_sinowealth || via_scyrox_gen2 {
                continue;
            }

            let hint = spec
                .usb_product_name_hints
                .first()
                .map(|s| s.as_str())
                .unwrap_or(spec.display_name.as_str());

            let via_usb = pids.iter().any(|&pid| {
                matches!(
                    find_spec_for_usb_device(vid, pid, Some(hint)),
                    Some((resolved, _)) if resolved == kind
                ) || matches!(
                    find_spec_for_usb_device(vid, pid, Some(spec.display_name.as_str())),
                    Some((resolved, _)) if resolved == kind
                )
            });

            if !via_usb {
                unreachable.push(format!("{kind} (protocol={}, vid=0x{vid:04X})", spec.protocol));
            }
        }

        assert!(
            unreachable.is_empty(),
            "Unreachable full_hid specs ({}):\n  {}",
            unreachable.len(),
            unreachable.join("\n  ")
        );
    }

    #[test]
    fn shared_pids_without_unique_product_name_return_none() {
        // Shared X11 / Razer / Finalmouse / HITSCAN / ATK / VXE / ASUS / Logitech PIDs must NEVER guess
        assert_eq!(find_spec_for_usb_device(0x1D57, 0xFA60, None), None);
        assert_eq!(find_spec_for_usb_device(0x373B, 0x10C9, None), None);
        assert_eq!(find_spec_for_usb_device(0x373B, 0x10C9, Some("Nearlink Mouse Dongle")), None);
        assert_eq!(find_spec_for_usb_device(0x373B, 0x10C9, Some("NK mouse NANO dongle")), None);
        assert_eq!(find_spec_for_usb_device(0x373B, 0x1216, Some("NK mouse NANO dongle")), None);
        assert_eq!(find_spec_for_usb_device(0x373B, 0x1085, Some("Wireless mouse -1k dongle")), None);
        assert_eq!(find_spec_for_usb_device(0x373B, 0x101A, Some("ATK Mouse 1K Dongle")), None);
        assert_eq!(find_spec_for_usb_device(0x373B, 0x101B, Some("ATK Mouse 8K Dongle")), None);
        assert_eq!(find_spec_for_usb_device(0x3554, 0xF58E, None), None);
        assert_eq!(find_spec_for_usb_device(0x3554, 0xFB58, None), None);
        assert_eq!(find_spec_for_usb_device(0x0B05, 0x1AD0, Some("ROG SPEEDNOVA 8K RECEIVER")), None);
        assert_eq!(find_spec_for_usb_device(0x046D, 0xC53F, None), None);
        assert_eq!(find_spec_for_usb_device(0x046D, 0xC547, None), None);

        // Candidate list for 0x373B:0x10C9 MUST contain both vxe-r1 and atk-a9-plus
        let cands_10c9: Vec<String> = list_candidates_for_usb_device(0x373B, 0x10C9)
            .into_iter()
            .map(|s| s.device_kind)
            .collect();
        assert!(cands_10c9.len() >= 2, "0x10C9 must present candidate selector");
        assert!(cands_10c9.iter().any(|k| k == "vxe-r1"));
        assert!(cands_10c9.iter().any(|k| k == "atk-a9-plus"));
        assert_eq!(
            find_spec_for_usb_device(0x1D57, 0xFA60, Some("Generic Gaming Mouse")),
            None
        );
        assert_eq!(find_spec_for_usb_device(0x1532, 0x00B3, None), None);
        assert_eq!(find_spec_for_usb_device(0x361D, 0x0100, None), None);
        assert_eq!(find_spec_for_usb_device(0x3770, 0x0300, None), None);
        // Unique product_name still resolves
        assert_eq!(
            find_spec_for_usb_device(0x3770, 0x0300, Some("HITSCAN Hyperlight X")),
            Some(("hitscan-hyperlight-x", false))
        );
    }

    #[test]
    fn wireless_receiver_index_isolates_pulsar_nordic_and_covers_all_vids() {
        assert!(is_pulsar_only_compx_vid_pid(0x3554, 0xF507));
        assert!(is_pulsar_only_compx_vid_pid(0x3554, 0xF508));
        assert!(is_pulsar_only_compx_vid_pid(0x3554, 0xF509));
        assert!(!is_pulsar_only_compx_vid_pid(0x3554, 0xF510));
        assert!(!crate::compx_protocol::is_compx_managed_usb_device(0x3554, 0xF507));
        assert!(is_spec_shared_wireless_receiver(0x373B, 0x10C9));
        assert!(is_spec_dedicated_wireless_usb_device(0x3554, 0xF507));
        let vids = all_registered_usb_vendor_ids();
        assert!(vids.contains(&0x046D)); // Logitech
        assert!(vids.contains(&0x1532)); // Razer
        assert!(vids.contains(&0x1038)); // SteelSeries
        assert!(vids.contains(&0x3710)); // Pulsar
        assert!(vids.contains(&0x373B)); // ATK
    }
}
