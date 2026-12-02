//! Per-mouse hardware & battery specification registry (`MouseSpec`).
//!
//! Each supported mouse has a standalone spec JSON in the GitHub repository (`specs/<device_kind>.json`).
//! At runtime, MOUSE DECK fetches ONLY the spec for the currently connected mouse in the background,
//! caches it under `<app_data_dir>/specs/<device_kind>.json`, and falls back seamlessly to the
//! built-in baseline when offline.

use serde::{Deserialize, Serialize};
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
pub struct MouseSpec {
    #[serde(default = "default_schema_version")]
    pub schema_version: u32,
    pub device_kind: String,
    pub display_name: String,
    pub vendor_id: String,
    pub sensor: String,
    pub battery_capacity_mah: u32,
    #[serde(rename = "officialMaxHours1000Hz")]
    pub official_max_hours_1000hz: f64,
    #[serde(rename = "communityMaxHours1000Hz")]
    pub community_max_hours_1000hz: f64,
    pub max_hours_at_100_pct: f64,
    pub max_polling_hz_wireless: u16,
    pub max_polling_hz_wired: u16,
    #[serde(default = "default_wireless_rates")]
    pub wireless_polling_rates: Vec<u16>,
    #[serde(default = "default_wired_rates")]
    pub wired_polling_rates: Vec<u16>,
    pub max_dpi: u32,
    #[serde(default = "default_dpi_step")]
    pub dpi_step: u32,
    #[serde(default)]
    pub supports_hyper_mode: bool,
    #[serde(default)]
    pub supports_20k_fps: bool,
    #[serde(default)]
    pub supports_lod: bool,
    #[serde(default)]
    pub supports_motion_sync: bool,
    #[serde(default)]
    pub supports_angle_tune: bool,
    #[serde(default)]
    pub supports_bottom_dpi_switch: bool,
    #[serde(default)]
    pub supports_onboard_macros: bool,
    #[serde(default)]
    pub supports_soh: bool,
    #[serde(default)]
    pub calibration_source: String,
    #[serde(default)]
    pub notes: String,
}

fn default_schema_version() -> u32 {
    2
}

fn default_wireless_rates() -> Vec<u16> {
    vec![125, 250, 500, 1000]
}

fn default_wired_rates() -> Vec<u16> {
    vec![125, 250, 500, 1000]
}

fn default_dpi_step() -> u32 {
    50
}

static SPEC_CACHE: OnceLock<Mutex<HashMap<String, MouseSpec>>> = OnceLock::new();
static FETCH_ATTEMPTED: OnceLock<Mutex<HashMap<String, bool>>> = OnceLock::new();

fn cache_map() -> &'static Mutex<HashMap<String, MouseSpec>> {
    SPEC_CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn fetch_map() -> &'static Mutex<HashMap<String, bool>> {
    FETCH_ATTEMPTED.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Built-in offline fallback spec for each supported mouse kind.
pub fn builtin_spec(device_kind: &str) -> MouseSpec {
    match device_kind {
        "attack-shark-x11" => MouseSpec {
            schema_version: 2,
            device_kind: "attack-shark-x11".to_string(),
            display_name: "Attack Shark X11".to_string(),
            vendor_id: "0x1D57".to_string(),
            sensor: "PAW3311".to_string(),
            battery_capacity_mah: 300,
            official_max_hours_1000hz: 65.0,
            community_max_hours_1000hz: 55.0,
            max_hours_at_100_pct: 65.0,
            max_polling_hz_wireless: 1000,
            max_polling_hz_wired: 1000,
            wireless_polling_rates: vec![125, 250, 500, 1000],
            wired_polling_rates: vec![125, 250, 500, 1000],
            max_dpi: 22000,
            dpi_step: 50,
            supports_hyper_mode: false,
            supports_20k_fps: false,
            supports_lod: false,
            supports_motion_sync: false,
            supports_angle_tune: false,
            supports_bottom_dpi_switch: false,
            supports_onboard_macros: false,
            supports_soh: false,
            calibration_source: "Official Spec (300 mAh / up to 65h) + Community Baseline"
                .to_string(),
            notes: "Attack Shark X11 (PAW3311, 300 mAh, 125-1000Hz wireless/wired).".to_string(),
        },
        _ => MouseSpec {
            schema_version: 2,
            device_kind: "lamzu-maya".to_string(),
            display_name: "LAMZU MAYA".to_string(),
            vendor_id: "0x37B0".to_string(),
            sensor: "PAW3395".to_string(),
            battery_capacity_mah: 250,
            official_max_hours_1000hz: 80.0,
            community_max_hours_1000hz: 72.0,
            max_hours_at_100_pct: 85.0,
            max_polling_hz_wireless: 8000,
            max_polling_hz_wired: 1000,
            wireless_polling_rates: vec![500, 1000, 2000, 4000, 8000],
            wired_polling_rates: vec![125, 250, 500, 1000],
            max_dpi: 30000,
            dpi_step: 50,
            supports_hyper_mode: true,
            supports_20k_fps: true,
            supports_lod: true,
            supports_motion_sync: true,
            supports_angle_tune: true,
            supports_bottom_dpi_switch: true,
            supports_onboard_macros: true,
            supports_soh: true,
            calibration_source: "EmpiricalCalibrated (V16 Real-Hardware Log)".to_string(),
            notes: "Original LAMZU MAYA (OG / V1) calibrated against real-hardware logs."
                .to_string(),
        },
    }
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
                if parsed.device_kind == kind && parsed.max_hours_at_100_pct.is_finite() && parsed.max_hours_at_100_pct > 0.0 {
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
        let mut cmd = Command::new("curl.exe");
        cmd.args([
            "-sSL",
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
                        if parsed.device_kind == kind
                            && parsed.max_hours_at_100_pct.is_finite()
                            && parsed.max_hours_at_100_pct > 0.0
                        {
                            if let Some(parent) = path.parent() {
                                let _ = std::fs::create_dir_all(parent);
                            }
                            let _ = std::fs::write(&path, &text);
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
/// Only applies ceiling clamp for non-empirically-calibrated mice or extreme upper bounds.
pub fn max_remaining_hours_for_soc(device_kind: &str, virtual_soc_pct: f64) -> f64 {
    let spec = get_spec_for_device(device_kind);
    let max_h = if spec.max_hours_at_100_pct.is_finite() && spec.max_hours_at_100_pct > 0.0 {
        spec.max_hours_at_100_pct
    } else {
        spec.official_max_hours_1000hz.max(20.0)
    };
    max_h * (virtual_soc_pct.clamp(0.0, 100.0) / 100.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builtin_specs_match_repo_json_files() {
        let maya_raw = include_str!("../../specs/lamzu-maya.json");
        let x11_raw = include_str!("../../specs/attack-shark-x11.json");
        let maya: MouseSpec = serde_json::from_str(maya_raw).expect("parse lamzu-maya.json");
        let x11: MouseSpec = serde_json::from_str(x11_raw).expect("parse attack-shark-x11.json");

        assert_eq!(maya.device_kind, "lamzu-maya");
        assert_eq!(maya.battery_capacity_mah, 250);
        assert_eq!(maya.max_polling_hz_wireless, 8000);

        assert_eq!(x11.device_kind, "attack-shark-x11");
        assert_eq!(x11.battery_capacity_mah, 300);
        assert_eq!(x11.max_hours_at_100_pct, 65.0);
        assert_eq!(x11.max_polling_hz_wireless, 1000);
    }

    #[test]
    fn max_remaining_hours_scales_with_soc() {
        assert!((max_remaining_hours_for_soc("attack-shark-x11", 100.0) - 65.0).abs() < 1e-6);
        assert!((max_remaining_hours_for_soc("attack-shark-x11", 50.0) - 32.5).abs() < 1e-6);
        assert!((max_remaining_hours_for_soc("lamzu-maya", 100.0) - 85.0).abs() < 1e-6);
    }
}
