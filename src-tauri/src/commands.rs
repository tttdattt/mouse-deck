use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};
use tauri::{Emitter, Manager, State};

use crate::protocols::compx_protocol::{is_compx_or_bk_device_kind, CompxHidClient};
use crate::protocols::hid_protocol::{ConnectionMode, MayaHidClient};
use crate::models::{
    button_key_to_hw_id, decode_bottom_dpi_btn, decode_button_assignment, encode_bottom_dpi_btn,
    encode_button_assignment, encode_macro_events, sleep_label_to_sec, sleep_sec_to_label,
    AppUpdateInfo, ButtonAssignment, ButtonsConfig, DeviceSettings, DpiStage, MacroSlot,
    MonitorInfo, MouseHubState, MouseTelemetry, PerformanceConfig, ProfileConfig,
};
use crate::protocols::x11_protocol::{X11Event, X11HidClient, BATTERY_CHARGING, BATTERY_FULL};

pub struct AppState {
    pub client: Mutex<Option<MayaHidClient>>,
    pub compx_client: Mutex<Option<CompxHidClient>>,
    pub x11_client: Mutex<Option<X11HidClient>>,
    pub x11_last_battery: Mutex<Option<(bool, u8)>>,
    pub settings: Mutex<DeviceSettings>,
    pub low_battery_notified: Mutex<bool>,
    pub full_battery_notified: Mutex<bool>,
    pub charge_target_notified: Mutex<bool>,
    pub macros_lock: Mutex<()>,
    pub wireless_polling_rates: Mutex<HashMap<u8, u16>>,
    pub bottom_dpi_overrides: Mutex<HashMap<String, String>>,
    pub user_disconnected: AtomicBool,
    pub last_synced_profiles: Mutex<HashMap<u8, ProfileConfig>>,
    pub last_synced_active_profile: Mutex<Option<u8>>,
    pub last_user_write: Mutex<Option<Instant>>,
    pub shared_active_stage: Mutex<Option<(u8, u8)>>,
    pub last_telemetry: Mutex<Option<MouseTelemetry>>,
    pub collection: Mutex<crate::collection::CollectionRuntime>,
    pub main_window_hidden_since: Mutex<Option<Instant>>,
    pub account_session_token: Mutex<Option<String>>,
    pub app_data_dir: PathBuf,
}

impl AppState {
    pub fn new(app_data_dir: PathBuf) -> Self {
        let _ = fs::create_dir_all(&app_data_dir);
        let settings = load_settings_from_disk(&app_data_dir).unwrap_or_default();
        let wireless_polling_rates = load_wireless_polling_rates_from_disk(&app_data_dir);
        let bottom_dpi_overrides = load_bottom_dpi_overrides_from_disk(&app_data_dir);
        let mut persisted_collection = crate::collection::load_collection_from_disk(&app_data_dir);
        let connected = crate::collection::enumerate_all_connected_devices();
        let now = crate::collection::now_unix_secs();
        let _ = crate::collection::reconcile_connected_devices(
            &mut persisted_collection,
            &connected,
            now,
        );
        crate::collection::resolve_startup_view(
            &mut persisted_collection,
            &settings.startup_behavior,
        );
        crate::collection::save_collection_to_disk(&app_data_dir, &persisted_collection);
        let account_session_token = crate::account_notify::load_session_token(&app_data_dir);
        let collection_runtime = crate::collection::CollectionRuntime {
            persisted: persisted_collection,
            live_batteries: HashMap::new(),
        };
        Self {
            client: Mutex::new(None),
            compx_client: Mutex::new(None),
            x11_client: Mutex::new(None),
            x11_last_battery: Mutex::new(None),
            settings: Mutex::new(settings),
            low_battery_notified: Mutex::new(false),
            full_battery_notified: Mutex::new(false),
            charge_target_notified: Mutex::new(false),
            macros_lock: Mutex::new(()),
            wireless_polling_rates: Mutex::new(wireless_polling_rates),
            bottom_dpi_overrides: Mutex::new(bottom_dpi_overrides),
            user_disconnected: AtomicBool::new(false),
            last_synced_profiles: Mutex::new(HashMap::new()),
            last_synced_active_profile: Mutex::new(None),
            last_user_write: Mutex::new(None),
            shared_active_stage: Mutex::new(None),
            last_telemetry: Mutex::new(None),
            collection: Mutex::new(collection_runtime),
            main_window_hidden_since: Mutex::new(None),
            account_session_token: Mutex::new(account_session_token),
            app_data_dir,
        }
    }

    pub fn is_in_collection_view(&self) -> bool {
        self.collection
            .lock()
            .map(|c| c.persisted.in_collection_view)
            .unwrap_or(false)
    }

    pub fn active_device_kind(&self) -> Option<String> {
        self.collection
            .lock()
            .ok()
            .and_then(|c| c.persisted.active_device_kind.clone())
    }

    /// True when the user is on a device settings view OR has an active mouse selected
    /// (so returning to Collection keeps HID + Virtual BMS + tray/overlay alive until another mouse is picked).
    pub fn has_active_monitor_target(&self) -> bool {
        !self.is_in_collection_view() || self.active_device_kind().is_some()
    }

    pub fn record_active_eid(&self, device_kind: &str, eid: u16) {
        let to_save = if let Ok(mut col) = self.collection.lock() {
            if crate::collection::record_device_eid(&mut col.persisted, device_kind, eid) {
                Some(col.persisted.clone())
            } else {
                None
            }
        } else {
            None
        };
        if let Some(p) = to_save {
            crate::collection::save_collection_to_disk(&self.app_data_dir, &p);
        }
    }

    pub fn record_active_battery(
        &self,
        device_kind: &str,
        battery_percent: u8,
        is_charging: bool,
        mode: ConnectionMode,
    ) {
        let to_save = if let Ok(mut col) = self.collection.lock() {
            let changed = crate::collection::record_battery_reading(
                &mut col,
                device_kind,
                battery_percent,
                is_charging,
                mode,
            );
            if changed {
                Some(col.persisted.clone())
            } else {
                None
            }
        } else {
            None
        };
        if let Some(p) = to_save {
            crate::collection::save_collection_to_disk(&self.app_data_dir, &p);
        }
    }

    pub fn remember_wireless_polling_rate(&self, profile_id: u8, hz: u16) {
        if !matches!(hz, 125 | 250 | 500 | 1000 | 2000 | 4000 | 8000) {
            return;
        }
        let mut changed = false;
        let snapshot = if let Ok(mut map) = self.wireless_polling_rates.lock() {
            if map.get(&profile_id).copied() != Some(hz) {
                map.insert(profile_id, hz);
                changed = true;
            }
            if changed {
                Some(map.clone())
            } else {
                None
            }
        } else {
            None
        };
        if let Some(map) = snapshot {
            save_wireless_polling_rates_to_disk(&self.app_data_dir, &map);
        }
    }

    pub fn get_saved_wireless_polling_rate(&self, profile_id: u8) -> Option<u16> {
        self.wireless_polling_rates
            .lock()
            .ok()
            .and_then(|m| m.get(&profile_id).copied())
    }

    pub fn is_user_disconnected(&self) -> bool {
        self.user_disconnected.load(Ordering::Relaxed)
    }

    pub fn set_user_disconnected(&self, disconnected: bool) {
        self.user_disconnected.store(disconnected, Ordering::Relaxed);
    }

    pub fn get_bottom_dpi_override(&self, device_kind: &str) -> Option<String> {
        self.bottom_dpi_overrides
            .lock()
            .ok()
            .and_then(|m| m.get(device_kind).cloned())
    }

    pub fn set_bottom_dpi_override(&self, device_kind: &str, func: &str) {
        let normalized = match func {
            "PollingRate" | "LOD" | "GameMode" => func,
            _ => "DPILoop",
        };
        let snapshot = if let Ok(mut map) = self.bottom_dpi_overrides.lock() {
            if map.get(device_kind).map(|s| s.as_str()) == Some(normalized) {
                None
            } else {
                map.insert(device_kind.to_string(), normalized.to_string());
                Some(map.clone())
            }
        } else {
            None
        };
        if let Some(map) = snapshot {
            save_bottom_dpi_overrides_to_disk(&self.app_data_dir, &map);
        }
    }

    pub fn mark_user_write(&self) {
        if let Ok(mut w) = self.last_user_write.lock() {
            *w = Some(Instant::now());
        }
    }

    pub fn is_in_write_cooldown(&self, cooldown: Duration) -> bool {
        if let Ok(w) = self.last_user_write.lock() {
            if let Some(inst) = *w {
                return inst.elapsed() < cooldown;
            }
        }
        false
    }
}

pub fn build_telemetry(
    active_device_kind: Option<&str>,
    connection_mode: ConnectionMode,
    is_charging: bool,
    battery_percent: u8,
) -> MouseTelemetry {
    build_telemetry_ex(
        active_device_kind,
        connection_mode,
        is_charging,
        battery_percent,
        false,
        false,
        false,
    )
}

pub fn build_telemetry_with_anchor(
    active_device_kind: Option<&str>,
    connection_mode: ConnectionMode,
    is_charging: bool,
    battery_percent: u8,
    is_relaxed_anchor_poll: bool,
) -> MouseTelemetry {
    build_telemetry_ex(
        active_device_kind,
        connection_mode,
        is_charging,
        battery_percent,
        is_relaxed_anchor_poll,
        true,
        true,
    )
}

pub fn detect_any_connected_presence_for_active(
    active_kind: Option<&str>,
) -> Option<crate::hid_protocol::ConnectedDevicePresence> {
    let connected = crate::collection::enumerate_all_connected_devices();
    if let Some(target) = active_kind {
        return connected.into_iter().find(|d| d.device_kind == target);
    }
    connected.into_iter().next()
}

pub fn detect_any_connected_hardware_for_active(
    active_kind: Option<&str>,
) -> (Option<&'static str>, bool, bool) {
    if let Some(target) = active_kind {
        let connected = crate::collection::enumerate_all_connected_devices();
        if let Some(found) = connected.into_iter().find(|d| d.device_kind == target) {
            return (Some(found.device_kind), found.dongle_connected, found.wired_connected);
        }
        return (None, false, false);
    }
    detect_any_connected_hardware()
}

pub fn detect_any_connected_hardware() -> (Option<&'static str>, bool, bool) {
    let connected = crate::collection::enumerate_all_connected_devices();
    if let Some(first) = connected.into_iter().next() {
        return (
            Some(first.device_kind),
            first.dongle_connected,
            first.wired_connected,
        );
    }
    (None, false, false)
}

/// Formats the unified official device display name (`<Official Model Name> — <Edition / Color Name>`)
/// without mixing connection suffixes (e.g. `8K RECEIVER` / `WIRED`), since connection type is shown
/// separately in the connection badge (`Wired` / `2.4GHz` / `Bluetooth`).
fn format_connected_device_name(
    spec: &crate::mouse_specs::MouseSpec,
    edition_or_color: Option<&str>,
) -> String {
    spec.format_full_display_name(edition_or_color)
}

fn is_direct_spec_protocol(proto: &str) -> bool {
    matches!(
        proto,
        "razer"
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
    )
}

fn parse_lod_mm(lod: &str) -> Option<f32> {
    let trimmed = lod.trim().trim_end_matches("mm").trim_end_matches("MM").trim();
    trimmed.parse::<f32>().ok().filter(|v| v.is_finite() && *v > 0.0)
}

/// Best-effort lookup of the connected mouse's USB VID/PID for diagnostics & support.
pub fn detect_connected_vid_pid(
    device_kind: Option<&str>,
    connection_mode: ConnectionMode,
) -> (Option<u16>, Option<u16>) {
    let Some(kind) = device_kind else {
        return (None, None);
    };
    let Ok(api) = hidapi::HidApi::new() else {
        return (None, None);
    };
    let prefer_wired = connection_mode == ConnectionMode::Wired;
    let mut fallback: Option<(u16, u16)> = None;
    let spec = crate::mouse_specs::get_spec_for_device(kind);
    let spec_vid = spec.vendor_id_u16();
    let spec_wired_pids = spec.wired_pids_u16();
    let spec_wireless_pids = spec.wireless_pids_u16();

    // Dynamic enumerators hoisted outside the HID device loop (O(N), not O(N^2))
    match spec.protocol.as_str() {
        "asus_rog" => {
            for dev_info in crate::protocols::asus_rog_protocol::enumerate_asus_rog_devices(&api) {
                if dev_info.device_kind == kind {
                    let is_wired = dev_info.connection_mode == ConnectionMode::Wired;
                    if is_wired == prefer_wired {
                        return (Some(dev_info.vid), Some(dev_info.pid));
                    }
                    fallback.get_or_insert((dev_info.vid, dev_info.pid));
                }
            }
        }
        "darmoshark" => {
            for dinfo in
                crate::protocols::darmoshark_protocol::DarmosharkHidClient::detect_devices(&api)
            {
                if dinfo.device_kind == kind {
                    let is_wired = dinfo.connection_mode == ConnectionMode::Wired;
                    if is_wired == prefer_wired {
                        return (Some(dinfo.vid), Some(dinfo.pid));
                    }
                    fallback.get_or_insert((dinfo.vid, dinfo.pid));
                }
            }
        }
        "keychron" => {
            for (kvid, kpid, dk) in
                crate::protocols::keychron_protocol::probe_connected_keychron_devices(&api)
            {
                if dk == kind {
                    let is_wired =
                        !crate::protocols::keychron_protocol::is_keychron_shared_receiver(kvid, kpid);
                    if is_wired == prefer_wired {
                        return (Some(kvid), Some(kpid));
                    }
                    fallback.get_or_insert((kvid, kpid));
                }
            }
        }
        "rawm_hub2" => {
            if let Ok(client) = crate::rawm_protocol::RawmHidClient::open_for_kind(
                &api,
                kind,
                Some(connection_mode),
            ) {
                return (Some(client.info.vid), Some(client.info.pid));
            }
        }
        _ => {}
    }

    for dev in api.device_list() {
        let vid = dev.vendor_id();
        let pid = dev.product_id();
        if crate::compx_protocol::is_compx_or_bk_device_kind(kind) {
            if crate::mouse_specs::is_pulsar_only_compx_vid_pid(vid, pid) {
                continue;
            }
            let pid_matches_spec =
                spec_vid == Some(vid) && (spec_wired_pids.contains(&pid) || spec_wireless_pids.contains(&pid));
            let vid_matches_compx = vid == crate::compx_protocol::COMPX_VID
                || vid == crate::compx_protocol::ATK_VID
                || vid == crate::compx_protocol::VGN_VID
                || vid == crate::compx_protocol::BK_VID;
            if pid_matches_spec || (spec_vid == Some(vid) && vid_matches_compx) {
                let is_wired = spec_wired_pids.contains(&pid)
                    || pid == crate::compx_protocol::COMPX_WIRED_PID
                    || pid == crate::compx_protocol::BK_WIRED_PID
                    || (vid == crate::compx_protocol::PWNAGE_VID
                        && pid == crate::compx_protocol::PWNAGE_SYMM3_WIRED_PID);
                if is_wired == prefer_wired {
                    return (Some(vid), Some(pid));
                }
                fallback.get_or_insert((vid, pid));
            }
        } else if spec.protocol == "aurora" {
            if spec_vid == Some(vid)
                && (vid == crate::hid_protocol::LAMZU_VID
                    || vid == crate::hid_protocol::LAMZU_MAYA_X_VID
                    || vid == crate::hid_protocol::WLMOUSE_VID)
            {
                if let Some(is_wired) = crate::hid_protocol::is_aurora_wired_pid(vid, pid) {
                    if is_wired == prefer_wired {
                        return (Some(vid), Some(pid));
                    }
                }
                fallback.get_or_insert((vid, pid));
            }
        } else if spec.protocol == "mchose" {
            let pname = dev.product_string();
            if let Some(entry) =
                crate::protocols::mchose_protocol::lookup_mchose_entry_by_vid_pid(vid, pid, pname)
            {
                if entry.device_kind == kind {
                    if entry.is_wired == prefer_wired {
                        return (Some(vid), Some(pid));
                    }
                    fallback.get_or_insert((vid, pid));
                }
            }
        } else if spec.protocol == "asus_rog" && vid == crate::protocols::asus_rog_protocol::ASUS_ROG_VID {
            if let Some(entry) = crate::protocols::asus_rog_protocol::lookup_direct_pid(
                pid,
                dev.product_string().unwrap_or(""),
            ) {
                if entry.device_kind == kind {
                    if entry.is_wired == prefer_wired {
                        return (Some(vid), Some(pid));
                    }
                    fallback.get_or_insert((vid, pid));
                }
            }
        } else if spec_vid == Some(vid) {
            let is_wired = spec_wired_pids.contains(&pid);
            let is_wireless = spec_wireless_pids.contains(&pid);
            if is_wired || is_wireless {
                if is_wired == prefer_wired {
                    return (Some(vid), Some(pid));
                }
                fallback.get_or_insert((vid, pid));
            }
        }
    }

    match fallback {
        Some((v, p)) => (Some(v), Some(p)),
        None => (None, None),
    }
}

pub fn build_telemetry_ex(
    active_device_kind: Option<&str>,
    connection_mode: ConnectionMode,
    is_charging: bool,
    battery_percent: u8,
    is_relaxed_anchor_poll: bool,
    hid_sample_arrived: bool,
    hid_ok: bool,
) -> MouseTelemetry {
    let presence = detect_any_connected_presence_for_active(active_device_kind);
    let device_kind = presence.as_ref().map(|p| p.device_kind);
    let dongle_connected = presence.as_ref().map(|p| p.dongle_connected).unwrap_or(false);
    let wired_connected = presence.as_ref().map(|p| p.wired_connected).unwrap_or(false);
    let bluetooth_connected = presence.as_ref().map(|p| p.bluetooth_connected).unwrap_or(false);
    let effective_mode = if bluetooth_connected && !wired_connected && !dongle_connected {
        ConnectionMode::Bluetooth
    } else {
        connection_mode
    };
    let (vid, pid) = detect_connected_vid_pid(device_kind, effective_mode);
    let edition_label = device_kind.and_then(crate::collection::cached_edition_label_for);
    let device_name = match device_kind {
        Some(kind) => {
            let spec = crate::mouse_specs::get_spec_for_device(kind);
            format_connected_device_name(&spec, edition_label.as_deref())
        }
        None => "NO DEVICE CONNECTED".to_string(),
    };
    let base = MouseTelemetry {
        device_name,
        device_kind: device_kind.map(|s| s.to_string()),
        edition_label,
        vid,
        pid,
        connection_mode: effective_mode,
        dongle_connected,
        wired_connected,
        bluetooth_connected,
        battery_percent,
        is_charging,
        virtual_battery_percent: None,
        remaining_hours: None,
        remaining_hours_active: None,
        current_draw_ma: None,
        sensor_power_state: None,
        estimated_capacity_mah: None,
        equivalent_cycles: None,
        bms_confidence: None,
        today_usage_seconds: None,
        today_battery_drain_pct: None,
        estimated_charge_minutes: None,
        estimated_charge_minutes_to_target: None,
        charge_status: None,
        charge_pause_reason: None,
        charge_confidence_pct: None,
    };
    crate::bms::enrich_telemetry_with_bms_ex(
        base,
        is_relaxed_anchor_poll,
        hid_sample_arrived,
        hid_ok,
    )
}

fn settings_path(dir: &PathBuf) -> PathBuf {
    dir.join("settings.json")
}

fn macros_path(dir: &PathBuf) -> PathBuf {
    dir.join("macros.json")
}

fn wireless_polling_rates_path(dir: &PathBuf) -> PathBuf {
    dir.join("wireless_polling_rates.json")
}

fn load_wireless_polling_rates_from_disk(dir: &PathBuf) -> HashMap<u8, u16> {
    if let Ok(raw) = fs::read_to_string(wireless_polling_rates_path(dir)) {
        if let Ok(map) = serde_json::from_str::<HashMap<u8, u16>>(&raw) {
            return map;
        }
    }
    HashMap::new()
}

fn save_wireless_polling_rates_to_disk(dir: &PathBuf, map: &HashMap<u8, u16>) {
    if let Ok(json) = serde_json::to_string_pretty(map) {
        write_text_atomic(&wireless_polling_rates_path(dir), &json);
    }
}

fn bottom_dpi_overrides_path(dir: &PathBuf) -> PathBuf {
    dir.join("bottom_dpi_overrides.json")
}

fn load_bottom_dpi_overrides_from_disk(dir: &PathBuf) -> HashMap<String, String> {
    if let Ok(raw) = fs::read_to_string(bottom_dpi_overrides_path(dir)) {
        if let Ok(map) = serde_json::from_str::<HashMap<String, String>>(&raw) {
            return map;
        }
    }
    HashMap::new()
}

fn save_bottom_dpi_overrides_to_disk(dir: &PathBuf, map: &HashMap<String, String>) {
    if let Ok(json) = serde_json::to_string_pretty(map) {
        write_text_atomic(&bottom_dpi_overrides_path(dir), &json);
    }
}

fn load_settings_from_disk(dir: &PathBuf) -> Option<DeviceSettings> {
    let raw = fs::read_to_string(settings_path(dir)).ok()?;
    let mut settings: DeviceSettings = serde_json::from_str(&raw).ok()?;
    settings.low_battery_threshold = settings.low_battery_threshold.clamp(1, 99);
    settings.charge_target_pct = settings.charge_target_pct.clamp(50, 99);
    let stable_anon_id = if settings.anon_id_custom {
        None
    } else {
        crate::models::resolve_persistent_anon_id()
    };
    let mut needs_anon_persist =
        !raw.contains("\"anonId\"") || settings.anon_id.trim().len() < 6;
    if let Some(stable) = stable_anon_id {
        if settings.anon_id != stable {
            let old = settings.anon_id.trim().to_string();
            if old.len() >= 6 && settings.previous_anon_id.is_none() {
                settings.previous_anon_id = Some(old);
            }
            settings.anon_id = stable;
            needs_anon_persist = true;
        }
    } else if settings.anon_id.trim().len() < 6 {
        settings.anon_id = if settings.anon_id_custom {
            crate::models::generate_random_anon_id()
        } else {
            crate::models::generate_anon_id()
        };
        needs_anon_persist = true;
    }
    if needs_anon_persist {
        save_settings_to_disk(dir, &settings);
    }
    Some(settings)
}

pub fn clear_previous_anon_id(state: &AppState) {
    if let Ok(mut guard) = state.settings.lock() {
        if guard.previous_anon_id.take().is_some() {
            save_settings_to_disk(&state.app_data_dir, &guard);
        }
    }
}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn MoveFileExW(
        lp_existing_file_name: *const u16,
        lp_new_file_name: *const u16,
        dw_flags: u32,
    ) -> i32;
}

static WRITE_TMP_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

pub(crate) fn write_text_atomic(path: &std::path::Path, content: &str) {
    use std::io::Write;
    use std::os::windows::ffi::OsStrExt;
    use std::sync::atomic::Ordering;
    const MOVEFILE_REPLACE_EXISTING: u32 = 0x1;
    const MOVEFILE_WRITE_THROUGH: u32 = 0x8;

    let pid = std::process::id();
    let seq = WRITE_TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let fname = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("config.json");
    let tmp = path.with_file_name(format!("{fname}.tmp.{pid}.{seq}"));
    let ok = fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&tmp)
        .and_then(|mut f| {
            f.write_all(content.as_bytes())?;
            f.flush()?;
            f.sync_all()
        })
        .is_ok();
    if !ok {
        let _ = fs::remove_file(&tmp);
        return;
    }

    let src_w: Vec<u16> = tmp
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let dst_w: Vec<u16> = path
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let mut moved = false;
    for attempt in 0..3 {
        let res = unsafe {
            MoveFileExW(
                src_w.as_ptr(),
                dst_w.as_ptr(),
                MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
            )
        };
        if res != 0 {
            moved = true;
            break;
        }
        if attempt < 2 {
            std::thread::sleep(Duration::from_millis(20));
        }
    }
    if !moved {
        let _ = fs::remove_file(&tmp);
    }
}

/// V16 P2-12 6-step deterministic ProfileConfig normalization.
fn normalize_profile_config_for_spec(
    mut profile: ProfileConfig,
    spec: &crate::mouse_specs::MouseSpec,
) -> ProfileConfig {
    let max_stages_u8 = spec.max_dpi_stages.clamp(1, 6);
    let max_stages = max_stages_u8 as usize;
    // 1. Guarantee stages.len() == max_stages (5 for LAMZU, 6 for WLMOUSE)
    profile.stages.truncate(max_stages);
    while profile.stages.len() < max_stages {
        let id = (profile.stages.len() + 1) as u8;
        profile.stages.push(DpiStage {
            id,
            x: 800,
            y: 800,
            color: "#FF5500".to_string(),
        });
    }
    // 2. Clamp and snap all stages to spec.min_dpi..=spec.max_dpi in spec.dpi_step increments
    let min_dpi: u16 = (spec.min_dpi as u16).clamp(50, 10_000);
    let max_dpi: u16 = (spec.max_dpi as u16).clamp(min_dpi.max(100), 65_000);
    let step: u16 = (spec.dpi_step as u16).max(1);
    for (idx, st) in profile.stages.iter_mut().enumerate() {
        st.id = (idx + 1) as u8;
        let clamp_snap = |v: u16| -> u16 {
            ((v.clamp(min_dpi, max_dpi) + step / 2) / step * step).clamp(min_dpi, max_dpi)
        };
        st.x = clamp_snap(st.x);
        st.y = clamp_snap(st.y);
    }
    // 3. Clamp stage_count to 1..=spec.max_dpi_stages
    profile.stage_count = profile.stage_count.clamp(1, max_stages_u8);
    // 4. Clamp active_stage_index < stage_count
    profile.active_stage_index = profile
        .active_stage_index
        .min(profile.stage_count.saturating_sub(1) as usize);
    // 5. Normalize polling rates against MouseSpec capabilities
    if !spec
        .wireless_polling_rates
        .contains(&profile.performance.polling_rate_wireless)
    {
        profile.performance.polling_rate_wireless = spec
            .wireless_polling_rates
            .iter()
            .copied()
            .find(|&r| r == 1000)
            .or_else(|| spec.wireless_polling_rates.last().copied())
            .unwrap_or(1000);
    }
    if !spec
        .wired_polling_rates
        .contains(&profile.performance.polling_rate_wired)
    {
        profile.performance.polling_rate_wired = spec
            .wired_polling_rates
            .iter()
            .copied()
            .find(|&r| r == 1000)
            .or_else(|| spec.wired_polling_rates.last().copied())
            .unwrap_or(1000);
    }
    let db_min = spec.debounce_min_ms;
    let db_max = spec.debounce_max_ms.max(db_min);
    let db_step = spec.debounce_step_ms.max(1);
    let db_clamped = profile.performance.debounce_ms.clamp(db_min, db_max);
    let db_offset = db_clamped.saturating_sub(db_min);
    let db_snapped = db_min.saturating_add(((db_offset + db_step / 2) / db_step) * db_step);
    profile.performance.debounce_ms = db_snapped.clamp(db_min, db_max);
    profile.performance.angle_tune_deg = profile.performance.angle_tune_deg.clamp(-30, 30);
    if !spec.supports_precise_lod {
        profile.performance.precise_lod_mode = None;
    }
    let valid_lods: &[String] = if spec.supports_precise_lod
        && profile.performance.precise_lod_mode == Some(true)
        && !spec.precise_lod_options.is_empty()
    {
        &spec.precise_lod_options
    } else {
        &spec.lod_options
    };
    if !valid_lods.is_empty() && !valid_lods.iter().any(|l| l == &profile.performance.lod) {
        profile.performance.lod = valid_lods
            .iter()
            .find(|l| l.as_str() == "1mm" || l.as_str() == "1.0mm")
            .or_else(|| valid_lods.first())
            .cloned()
            .unwrap_or_else(|| "1mm".to_string());
    }
    if !spec.supports_button_combinations {
        profile.performance.button_combinations = None;
    }
    if !spec.supports_hyper_mode {
        profile.performance.hyper_mode = false;
        profile.performance.fps20k = false;
    } else if !spec.supports_20k_fps || !profile.performance.hyper_mode {
        profile.performance.fps20k = false;
    }
    profile
}

#[cfg(test)]
fn normalize_profile_config_for_device(profile: ProfileConfig, is_x11: bool) -> ProfileConfig {
    let spec = crate::mouse_specs::builtin_spec(if is_x11 {
        "attack-shark-x11"
    } else {
        "lamzu-maya"
    });
    normalize_profile_config_for_spec(profile, &spec)
}

#[cfg(test)]
fn normalize_profile_config(profile: ProfileConfig) -> ProfileConfig {
    normalize_profile_config_for_device(profile, false)
}

pub fn save_settings_to_disk(dir: &PathBuf, settings: &DeviceSettings) {
    if let Ok(json) = serde_json::to_string_pretty(settings) {
        write_text_atomic(&settings_path(dir), &json);
    }
}

fn load_macros_from_disk(dir: &PathBuf) -> Vec<MacroSlot> {
    if let Ok(raw) = fs::read_to_string(macros_path(dir)) {
        if let Ok(list) = serde_json::from_str::<Vec<MacroSlot>>(&raw) {
            if list.len() == 30 {
                return list;
            }
        }
    }
    default_macros()
}

fn save_macros_to_disk(dir: &PathBuf, macros: &[MacroSlot]) {
    if let Ok(json) = serde_json::to_string_pretty(macros) {
        write_text_atomic(&macros_path(dir), &json);
    }
}

fn default_macros() -> Vec<MacroSlot> {
    (1..=30)
        .map(|slot_id| MacroSlot {
            slot_id,
            name: format!("Macro {slot_id}"),
            created: false,
            delay_mode: "RecordDelay".to_string(),
            custom_sub_mode: "Fixed".to_string(),
            custom_fixed_delay_ms: 50,
            events: vec![],
        })
        .collect()
}

pub(crate) fn ensure_connected_for_kind<'a>(
    guard: &'a mut Option<MayaHidClient>,
    last_synced_profiles: Option<&Mutex<HashMap<u8, ProfileConfig>>>,
    preferred_kind: Option<&str>,
) -> Result<&'a MayaHidClient, String> {
    let (expected_kind, dongle_connected, wired_connected) = if let Some(target) = preferred_kind {
        let all = MayaHidClient::enumerate_connected_aurora_devices();
        if let Some(found) = all.into_iter().find(|d| d.device_kind == target) {
            (Some(found.device_kind), found.dongle_connected, found.wired_connected)
        } else {
            (None, false, false)
        }
    } else {
        MayaHidClient::detect_connected_aurora_device()
    };
    if !dongle_connected && !wired_connected {
        *guard = None;
        return Err("Device not connected".to_string());
    }
    let target_mode = if wired_connected {
        ConnectionMode::Wired
    } else {
        ConnectionMode::Wireless24G
    };
    let prev_kind = guard.as_ref().map(|c| c.info.device_kind.clone());
    let need_switch = match guard.as_ref() {
        None => true,
        Some(c) => {
            c.info.connection_mode != target_mode
                || expected_kind.is_some_and(|k| c.info.device_kind != k)
        }
    };
    if need_switch {
        *guard = None;
        let client = if let Some(target) = preferred_kind {
            MayaHidClient::connect_for_kind(target, Some(target_mode))?
        } else {
            MayaHidClient::connect_with_mode(Some(target_mode))?
        };
        *guard = Some(client);
        if let (Some(prev), Some(curr)) = (prev_kind.as_deref(), guard.as_ref()) {
            if prev != curr.info.device_kind {
                if let Some(profiles) = last_synced_profiles {
                    if let Ok(mut map) = profiles.lock() {
                        map.clear();
                    }
                }
            }
        }
    }
    guard
        .as_ref()
        .ok_or_else(|| "Device not connected".to_string())
}

fn read_profile_from_device(
    client: &MayaHidClient,
    profile_id: u8,
    saved_wireless_pr: Option<u16>,
) -> Result<ProfileConfig, String> {
    let spec = crate::mouse_specs::get_spec_for_device(&client.info.device_kind);
    let (stage_count, stage_tuples) = client.get_dpi_stage_info(profile_id)?;
    let active_stage_1based = client.get_active_dpi_stage(profile_id).unwrap_or(1);
    let xy_independent = client.get_dpi_xy_on_off(profile_id).unwrap_or(false);
    let colors = client
        .get_dpi_stage_colors(profile_id)
        .unwrap_or_else(|_| {
            vec![
                "#E4E4E7".to_string(),
                "#FF5500".to_string(),
                "#38BDF8".to_string(),
                "#A3E635".to_string(),
                "#F43F5E".to_string(),
                "#A855F7".to_string(),
            ]
        });

    let max_stages = spec.max_dpi_stages.clamp(1, 6) as usize;
    let stage_count = stage_count.clamp(1, max_stages as u8);
    let min_dpi = spec.min_dpi.clamp(50, u16::MAX as u32) as u16;
    let max_dpi = spec.max_dpi.clamp(min_dpi as u32, u16::MAX as u32) as u16;
    let stages: Vec<DpiStage> = (0..max_stages)
        .map(|i| {
            let (x, y) = stage_tuples.get(i).copied().unwrap_or((800, 800));
            let color = colors
                .get(i)
                .cloned()
                .unwrap_or_else(|| "#FF5500".to_string());
            DpiStage {
                id: (i + 1) as u8,
                x: x.clamp(min_dpi, max_dpi),
                y: y.clamp(min_dpi, max_dpi),
                color,
            }
        })
        .collect();

    let pr = client.get_polling_rate_hz(profile_id)?;
    let (lod, precise_lod_mode) = if spec.supports_precise_lod {
        match client.get_lod_ex(profile_id) {
            Ok((l, p)) => (l, Some(p)),
            Err(_) => ("1mm".to_string(), Some(false)),
        }
    } else {
        (
            client.get_lod(profile_id).unwrap_or_else(|_| "1mm".to_string()),
            None,
        )
    };
    let button_combinations = if spec.supports_button_combinations {
        Some(client.get_button_combine(profile_id).unwrap_or(true))
    } else {
        None
    };
    let debounce_ms = client.get_debounce_time(profile_id).unwrap_or(2);
    let angle_tune_deg = client.get_angle_tune(profile_id).unwrap_or(0);
    let sleep_sec = client.get_sleep_time_sec(profile_id)?;
    let hyper_mode = client.get_hyper_mode(profile_id)?;
    let fps20k = if spec.supports_20k_fps && hyper_mode {
        client.get_tracking_mode_20k(profile_id).unwrap_or(false)
    } else {
        false
    };
    let motion_sync = client.get_motion_sync(profile_id).unwrap_or(false);
    let angle_snap = client.get_angle_snap(profile_id).unwrap_or(false);
    let ripple_control = client.get_ripple_control(profile_id).unwrap_or(false);

    let default_wired_pr = if spec.wired_polling_rates.contains(&1000) {
        1000
    } else {
        spec.wired_polling_rates.first().copied().unwrap_or(1000)
    };
    let default_wireless_pr = if spec.wireless_polling_rates.contains(&1000) {
        1000
    } else {
        spec.wireless_polling_rates.first().copied().unwrap_or(1000)
    };
    let valid_wireless_pr = |hz: u16| -> u16 {
        if !spec.wireless_polling_rates.is_empty() && spec.wireless_polling_rates.contains(&hz) {
            hz
        } else if spec.wireless_polling_rates.is_empty() && hz > 0 {
            hz
        } else {
            default_wireless_pr
        }
    };
    let valid_wired_pr = |hz: u16| -> u16 {
        if !spec.wired_polling_rates.is_empty() && spec.wired_polling_rates.contains(&hz) {
            hz
        } else if spec.wired_polling_rates.is_empty() && hz > 0 && hz <= spec.max_polling_hz_wired {
            hz
        } else {
            default_wired_pr
        }
    };
    let (pr_wireless, pr_wired) = match client.info.connection_mode {
        ConnectionMode::Wireless24G | ConnectionMode::Bluetooth => (valid_wireless_pr(pr), default_wired_pr),
        ConnectionMode::Wired => (
            valid_wireless_pr(saved_wireless_pr.unwrap_or(default_wireless_pr)),
            valid_wired_pr(pr),
        ),
    };

    let mut main_buttons = HashMap::new();
    for key in ["btnLeft", "btnRight", "btnMiddle", "btnForward", "btnBack"] {
        if let Some(hw_id) = button_key_to_hw_id(key) {
            let assignment = match client.get_button(profile_id, hw_id) {
                Ok((ft, data)) => decode_button_assignment(ft, &data),
                Err(_) => ButtonAssignment {
                    category: "Mouse".to_string(),
                    mouse_func: Some(
                        match key {
                            "btnLeft" => "LeftClick",
                            "btnRight" => "RightClick",
                            "btnMiddle" => "MiddleClick",
                            "btnForward" => "Forward",
                            "btnBack" => "Back",
                            _ => "LeftClick",
                        }
                        .to_string(),
                    ),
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
                },
            };
            main_buttons.insert(key.to_string(), assignment);
        }
    }

    let btn_dpi = if spec.supports_bottom_dpi_switch {
        match client.get_button(profile_id, 20) {
            Ok((ft, _)) => decode_bottom_dpi_btn(ft),
            Err(_) => "DPILoop".to_string(),
        }
    } else {
        "DPILoop".to_string()
    };

    Ok(ProfileConfig {
        id: profile_id,
        name: format!("Profile {profile_id}"),
        active_stage_index: (active_stage_1based.saturating_sub(1) as usize)
            .min(stage_count.saturating_sub(1) as usize),
        stage_count,
        xy_independent,
        stages,
        performance: PerformanceConfig {
            polling_rate_wireless: pr_wireless,
            polling_rate_wired: pr_wired,
            lod,
            precise_lod_mode,
            button_combinations,
            debounce_ms,
            angle_tune_deg,
            sleep_time: sleep_sec_to_label(sleep_sec),
            hyper_mode,
            fps20k,
            motion_sync,
            angle_snap,
            ripple_control,
        },
        buttons: ButtonsConfig {
            main: main_buttons,
            btn_dpi,
        },
    })
}

fn parse_hex_rgb(hex: &str) -> [u8; 3] {
    let s = hex.trim_start_matches('#');
    if s.len() >= 6 {
        let r = u8::from_str_radix(&s[0..2], 16).unwrap_or(255);
        let g = u8::from_str_radix(&s[2..4], 16).unwrap_or(85);
        let b = u8::from_str_radix(&s[4..6], 16).unwrap_or(0);
        [r, g, b]
    } else {
        [255, 85, 0]
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncResult {
    pub ok: bool,
    pub synced_at: String,
}

pub(crate) fn sync_active_profile_from_client(
    state: &AppState,
    client: &MayaHidClient,
) -> Result<(u8, ProfileConfig), String> {
    let active_pid = client.get_profile_id()?;
    let saved_wpr = state.get_saved_wireless_polling_rate(active_pid);
    let prof = read_profile_from_device(client, active_pid, saved_wpr)?;
    if client.info.connection_mode == ConnectionMode::Wireless24G {
        state.remember_wireless_polling_rate(active_pid, prof.performance.polling_rate_wireless);
    }
    let active_1based = ((prof.active_stage_index + 1) as u8)
        .clamp(1, prof.stage_count.clamp(1, 6));
    if let Ok(mut s) = state.shared_active_stage.lock() {
        *s = Some((active_pid, active_1based));
    }
    crate::bms::sync_active_profile_to_bms(&prof, client.info.connection_mode);
    if let Ok(mut synced_map) = state.last_synced_profiles.lock() {
        synced_map.insert(active_pid, prof.clone());
    }
    if let Ok(mut synced_active) = state.last_synced_active_profile.lock() {
        *synced_active = Some(active_pid);
    }
    Ok((active_pid, prof))
}

pub fn get_hub_state_sync(state: &AppState) -> Result<MouseHubState, String> {
    state.set_user_disconnected(false);
    let active_kind_opt = state.active_device_kind();
    let (kind, _, _) = detect_any_connected_hardware_for_active(active_kind_opt.as_deref());
    if let Some(k) = kind.filter(|k| is_compx_or_bk_device_kind(k)) {
        let mut compx_guard = state.compx_client.lock().map_err(|e| e.to_string())?;
        if compx_guard.is_none() {
            *compx_guard = Some(CompxHidClient::connect_with_mode(None)?);
        }
        let client = compx_guard
            .as_ref()
            .ok_or_else(|| "LAMZU CompX/BK device not connected".to_string())?;
        let resolved_kind = client.info.device_kind.as_str();
        let spec_kind = if resolved_kind.is_empty() {
            k
        } else {
            resolved_kind
        };
        let spec = crate::mouse_specs::get_spec_for_device(spec_kind);
        let mouse_fw = client
            .get_firmware_version()
            .unwrap_or_else(|_| "1.00".to_string());
        let (is_charging, battery_percent, hid_ok) = match client.get_battery() {
            Some((chg, pct)) => (chg, pct, true),
            None => (false, 80, false),
        };
        let mut p1 = normalize_profile_config_for_spec(client.read_profile_config(&spec), &spec);
        if spec.effective_bottom_dpi_mode() == Some("software") {
            if let Some(ov) = state.get_bottom_dpi_override(&spec.device_kind) {
                p1.buttons.btn_dpi = ov;
            }
        }
        let active_pid = p1.id.clamp(1, 3);
        let mut profiles = HashMap::new();
        for pid in 1..=3u8 {
            let mut p = p1.clone();
            p.id = pid;
            p.name = format!("Profile {pid}");
            profiles.insert(pid, p);
        }
        let active_1based = ((p1.active_stage_index + 1) as u8).clamp(1, p1.stage_count.clamp(1, 5));
        if let Ok(mut s) = state.shared_active_stage.lock() {
            *s = Some((active_pid, active_1based));
        }
        if let Ok(mut synced_map) = state.last_synced_profiles.lock() {
            *synced_map = profiles.clone();
        }
        if let Ok(mut synced_active) = state.last_synced_active_profile.lock() {
            *synced_active = Some(active_pid);
        }
        crate::bms::sync_active_profile_to_bms(&p1, client.info.connection_mode);
        let settings_snapshot = {
            let mut s = state.settings.lock().map_err(|e| e.to_string())?;
            s.mouse_fw_version = mouse_fw;
            s.dongle_fw_version = if client.info.connection_mode == ConnectionMode::Wired {
                "Wired".to_string()
            } else {
                "CompX/BK".to_string()
            };
            save_settings_to_disk(&state.app_data_dir, &s);
            s.clone()
        };
        let macros = {
            let _mlock = state.macros_lock.lock();
            load_macros_from_disk(&state.app_data_dir)
        };
        if hid_ok {
            state.record_active_battery(
                spec_kind,
                battery_percent,
                is_charging,
                client.info.connection_mode,
            );
        }
        let telemetry = build_telemetry_ex(
            Some(spec_kind),
            client.info.connection_mode,
            is_charging,
            battery_percent,
            false,
            hid_ok,
            hid_ok,
        );
        if let Ok(mut lt) = state.last_telemetry.lock() {
            *lt = Some(telemetry.clone());
        }
        return Ok(MouseHubState {
            device_spec: Some(spec),
            telemetry,
            active_profile_id: active_pid,
            profiles,
            macros,
            settings: settings_snapshot,
        });
    }
    if let Some(x11_kind) = kind.filter(|k| crate::x11_protocol::is_beken_x11_device_kind(k)) {
        let mut x11_guard = state.x11_client.lock().map_err(|e| e.to_string())?;
        if x11_guard.is_none() {
            *x11_guard = Some(X11HidClient::connect_with_mode(None)?);
        }
        let client = x11_guard
            .as_ref()
            .ok_or_else(|| "Attack Shark X11 not connected".to_string())?;
        let mouse_fw = client
            .get_firmware_version()
            .unwrap_or_else(|_| "v1.0.0".to_string());
        let mut is_charging = false;
        let mut battery_percent = 80u8;
        if let Ok(prev) = state.x11_last_battery.lock() {
            if let Some((chg, pct)) = *prev {
                is_charging = chg;
                battery_percent = pct;
            }
        }
        let mut hid_ok = false;
        for ev in client.drain_events() {
            if let X11Event::Battery { state: st, percent } = ev {
                is_charging = st == BATTERY_CHARGING || st == BATTERY_FULL;
                battery_percent = percent;
                hid_ok = true;
                if let Ok(mut prev) = state.x11_last_battery.lock() {
                    *prev = Some((is_charging, battery_percent));
                }
            }
        }

        let x11_spec = crate::mouse_specs::get_spec_for_device(x11_kind);
        let x11_btn_dpi_ov = if x11_spec.effective_bottom_dpi_mode() == Some("software") {
            state.get_bottom_dpi_override(x11_kind)
        } else {
            None
        };
        let mut profiles = HashMap::new();
        for pid in 1..=3 {
            let mut p = client.read_profile_config(pid);
            if let Some(ref ov) = x11_btn_dpi_ov {
                p.buttons.btn_dpi = ov.clone();
            }
            profiles.insert(pid, p);
        }
        let active_profile_id = state
            .last_synced_active_profile
            .lock()
            .ok()
            .and_then(|p| *p)
            .unwrap_or(1)
            .clamp(1, 3);

        if let Some(active_prof) = profiles.get(&active_profile_id) {
            let active_1based = ((active_prof.active_stage_index + 1) as u8)
                .clamp(1, active_prof.stage_count.clamp(1, 5));
            if let Ok(mut s) = state.shared_active_stage.lock() {
                *s = Some((active_profile_id, active_1based));
            }
            crate::bms::sync_active_profile_to_bms(active_prof, client.info.connection_mode);
        }
        if let Ok(mut synced_map) = state.last_synced_profiles.lock() {
            *synced_map = profiles.clone();
        }
        if let Ok(mut synced_active) = state.last_synced_active_profile.lock() {
            *synced_active = Some(active_profile_id);
        }
        let settings_snapshot = {
            let mut settings = state.settings.lock().map_err(|e| e.to_string())?;
            settings.mouse_fw_version = mouse_fw;
            settings.dongle_fw_version = "X11 2.4GHz".to_string();
            settings.clone()
        };
        let macros = {
            let _mlock = state.macros_lock.lock();
            load_macros_from_disk(&state.app_data_dir)
        };
        if hid_ok {
            state.record_active_battery(
                x11_kind,
                battery_percent,
                is_charging,
                client.info.connection_mode,
            );
        }
        let telemetry = build_telemetry_ex(
            Some(x11_kind),
            client.info.connection_mode,
            is_charging,
            battery_percent,
            false,
            hid_ok,
            hid_ok,
        );
        if let Ok(mut lt) = state.last_telemetry.lock() {
            *lt = Some(telemetry.clone());
        }
        return Ok(MouseHubState {
            device_spec: Some(crate::mouse_specs::get_spec_for_device(x11_kind)),
            telemetry,
            active_profile_id,
            profiles,
            macros,
            settings: settings_snapshot,
        });
    }

    if let Some(k) = kind.filter(|k| {
        let proto = crate::mouse_specs::get_spec_for_device(k).protocol;
        is_direct_spec_protocol(proto.as_str())
    }) {
        let spec = crate::mouse_specs::get_spec_for_device(k);
        let (_, dongle_c, wired_c) = detect_any_connected_hardware_for_active(Some(k));
        let mode = if wired_c {
            ConnectionMode::Wired
        } else if dongle_c {
            ConnectionMode::Wireless24G
        } else {
            ConnectionMode::Bluetooth
        };
        let base_profile = ProfileConfig {
            id: 1,
            name: "Profile 1".to_string(),
            active_stage_index: 1,
            stage_count: 4.min(spec.max_dpi_stages.max(1)),
            xy_independent: false,
            stages: vec![
                crate::models::DpiStage { id: 1, x: 400, y: 400, color: "#FF5500".to_string() },
                crate::models::DpiStage { id: 2, x: 800, y: 800, color: "#38BDF8".to_string() },
                crate::models::DpiStage { id: 3, x: 1600, y: 1600, color: "#A3E635".to_string() },
                crate::models::DpiStage { id: 4, x: 3200, y: 3200, color: "#E4E4E7".to_string() },
            ],
            performance: crate::models::PerformanceConfig {
                polling_rate_wireless: spec.max_polling_hz_wireless.min(1000).max(125),
                polling_rate_wired: spec.max_polling_hz_wired.min(1000).max(125),
                lod: spec.lod_options.first().cloned().unwrap_or_else(|| "1mm".to_string()),
                precise_lod_mode: None,
                button_combinations: None,
                debounce_ms: spec.debounce_min_ms.max(2),
                angle_tune_deg: 0,
                sleep_time: spec.sleep_time_options.first().cloned().unwrap_or_else(|| "5min".to_string()),
                hyper_mode: false,
                fps20k: false,
                motion_sync: false,
                angle_snap: false,
                ripple_control: false,
            },
            buttons: crate::models::ButtonsConfig {
                main: HashMap::new(),
                btn_dpi: "DPI".to_string(),
            },
        };
        let mut p1 = normalize_profile_config_for_spec(base_profile, &spec);
        let (is_charging, battery_percent, hid_ok) = match spec.protocol.as_str() {
            "razer" => {
                if let Ok(client) = crate::razer_protocol::RazerHidClient::connect_for_kind(k, Some(mode)) {
                    if let Some((dx, dy)) = client.get_dpi() {
                        if let Some(st) = p1.stages.get_mut(p1.active_stage_index) {
                            st.x = dx;
                            st.y = dy;
                        }
                    }
                    if let Some(hz) = client.get_polling_rate() {
                        if mode == ConnectionMode::Wired {
                            p1.performance.polling_rate_wired = hz;
                        } else {
                            p1.performance.polling_rate_wireless = hz;
                        }
                    }
                    if spec.is_wired_only() {
                        (false, 0, true)
                    } else if let Some((chg, pct)) = client.get_battery() {
                        (chg, pct, true)
                    } else {
                        (false, 80, true)
                    }
                } else {
                    (false, if spec.is_wired_only() { 0 } else { 80 }, false)
                }
            }
            "logitech_hidpp" => {
                if let Ok(client) = crate::logitech_protocol::LogitechHidClient::connect_for_kind(k, Some(mode)) {
                    if let Some(dpi) = client.get_dpi() {
                        if let Some(st) = p1.stages.get_mut(p1.active_stage_index) {
                            st.x = dpi;
                            st.y = dpi;
                        }
                    }
                    if let Some(hz) = client.get_polling_rate() {
                        if mode == ConnectionMode::Wired {
                            p1.performance.polling_rate_wired = hz;
                        } else {
                            p1.performance.polling_rate_wireless = hz;
                        }
                    }
                    if spec.is_wired_only() {
                        (false, 0, true)
                    } else if let Some((chg, pct)) = client.get_battery() {
                        (chg, pct, true)
                    } else {
                        (false, 80, true)
                    }
                } else {
                    (false, if spec.is_wired_only() { 0 } else { 80 }, false)
                }
            }
            "pulsar" => {
                if let Ok(client) = crate::pulsar_protocol::PulsarHidClient::connect_for_kind(k, Some(mode)) {
                    if let Some((dx, dy)) = client.get_dpi() {
                        if let Some(st) = p1.stages.get_mut(p1.active_stage_index) {
                            st.x = dx;
                            st.y = dy;
                        }
                    }
                    if let Some(hz) = client.get_polling_rate() {
                        if mode == ConnectionMode::Wired {
                            p1.performance.polling_rate_wired = hz;
                        } else {
                            p1.performance.polling_rate_wireless = hz;
                        }
                    }
                    if spec.is_wired_only() {
                        (false, 0, true)
                    } else if let Some((chg, pct)) = client.get_battery() {
                        (chg, pct, true)
                    } else {
                        (false, 80, true)
                    }
                } else {
                    (false, if spec.is_wired_only() { 0 } else { 80 }, false)
                }
            }
            "hitscan" => {
                if let Ok(client) = crate::hitscan_protocol::HitscanHidClient::connect_for_kind(k, Some(mode)) {
                    if let Some((dx, dy)) = client.get_dpi() {
                        if let Some(st) = p1.stages.get_mut(p1.active_stage_index) {
                            st.x = dx;
                            st.y = dy;
                        }
                    }
                    if let Some(hz) = client.get_polling_rate() {
                        if mode == ConnectionMode::Wired {
                            p1.performance.polling_rate_wired = hz;
                        } else {
                            p1.performance.polling_rate_wireless = hz;
                        }
                    }
                    if spec.is_wired_only() {
                        (false, 0, true)
                    } else if let Some((chg, pct)) = client.get_battery() {
                        (chg, pct, true)
                    } else {
                        (false, 80, true)
                    }
                } else {
                    (false, if spec.is_wired_only() { 0 } else { 80 }, false)
                }
            }
            "inzone" => {
                if let Ok(client) =
                    crate::inzone_protocol::InzoneHidClient::connect_for_kind(k, Some(mode))
                {
                    let active_profile = client
                        .get_device_info()
                        .map(|info| info.current_profile)
                        .unwrap_or(1);
                    if let Some(pf) = client.get_profile_function(active_profile) {
                        if let Some(st) = p1.stages.get_mut(p1.active_stage_index) {
                            st.x = pf.dpi;
                            st.y = pf.dpi;
                        }
                        if mode == ConnectionMode::Wired {
                            p1.performance.polling_rate_wired = pf.polling_hz.min(1000);
                        } else {
                            p1.performance.polling_rate_wireless = pf.polling_hz;
                        }
                        if let Some(lod_str) =
                            crate::inzone_protocol::decode_inzone_lod(pf.lod_code)
                        {
                            p1.performance.lod = lod_str.to_string();
                        }
                        p1.performance.motion_sync = pf.motion_sync;
                        p1.performance.angle_snap = pf.angle_snap;
                    }
                    if spec.is_wired_only() {
                        (false, 0, true)
                    } else if let Some((chg, pct)) = client.get_battery() {
                        (chg, pct, true)
                    } else {
                        (false, 80, true)
                    }
                } else {
                    (false, if spec.is_wired_only() { 0 } else { 80 }, false)
                }
            }
            "scyrox_gen2" => {
                if let Ok(client) =
                    crate::scyrox_protocol::ScyroxHidClient::connect_for_kind(k, Some(mode))
                {
                    if let Some(snap) = client.sync_profile() {
                        for (i, &dpi) in snap.dpi_stages.iter().enumerate() {
                            if let Some(st) = p1.stages.get_mut(i) {
                                st.x = dpi;
                                st.y = dpi;
                            }
                        }
                        p1.active_stage_index =
                            (snap.active_dpi_index as usize).min(p1.stages.len().saturating_sub(1));
                        if mode == ConnectionMode::Wired {
                            p1.performance.polling_rate_wired = snap.polling_hz;
                        } else {
                            p1.performance.polling_rate_wireless = snap.polling_hz;
                        }
                        p1.performance.lod =
                            crate::scyrox_protocol::decode_lod_index(snap.lod_index);
                        p1.performance.hyper_mode = snap.performance_mode == 1;
                        p1.performance.debounce_ms = snap.debounce_ms;
                        p1.performance.motion_sync = snap.motion_sync;
                        p1.performance.angle_tune_deg = snap.angle_tune;
                        p1.performance.ripple_control = snap.ripple_control;
                        p1.performance.angle_snap = snap.angle_snap;
                        p1.performance.fps20k = snap.fps_20k;
                    }
                    if let Some((chg, pct)) = client.get_battery() {
                        (chg, pct, true)
                    } else {
                        (false, 80, true)
                    }
                } else {
                    (false, 80, false)
                }
            }
            "steelseries" => {
                if let Ok(client) =
                    crate::steelseries_protocol::SteelSeriesHidClient::connect_for_kind(k, Some(mode))
                {
                    if let Some(uwb) = client.read_uwb_settings() {
                        for (i, lv) in uwb.dpi_levels.iter().enumerate() {
                            if let Some(st) = p1.stages.get_mut(i) {
                                st.x = lv.x_dpi;
                                st.y = lv.y_dpi;
                            }
                        }
                        p1.active_stage_index =
                            (uwb.dpi_active_index as usize).min(p1.stages.len().saturating_sub(1));
                        if let Some(prof) = uwb.polling_profiles.get(uwb.polling_active_index as usize) {
                            p1.performance.polling_rate_wireless = prof.polling_rate_hz;
                        }
                        p1.performance.motion_sync = uwb.motion_sync;
                        p1.performance.debounce_ms = uwb.click_response_ms.min(20) as u8;
                        let pct = uwb.battery.mouse_battery_level.unwrap_or(80);
                        (uwb.battery.is_charging, pct, true)
                    } else if let Some((chg, pct)) = client.get_battery() {
                        (chg, pct, true)
                    } else {
                        (false, if spec.is_wired_only() { 0 } else { 80 }, true)
                    }
                } else {
                    (false, if spec.is_wired_only() { 0 } else { 80 }, false)
                }
            }
            "wallhack" => {
                if let Ok(client) =
                    crate::wallhack_protocol::WallhackHidClient::connect_for_kind(k, Some(mode))
                {
                    if let Some(settings) = client.read_settings() {
                        if let Some(dpi) = settings.dpi {
                            if let Some(st) = p1.stages.get_mut(p1.active_stage_index) {
                                st.x = dpi;
                                st.y = dpi;
                            }
                        }
                        if let Some(hz) = settings.polling_hz {
                            p1.performance.polling_rate_wireless = hz;
                        }
                        if let Some(lod_str) = settings.lod {
                            p1.performance.lod = lod_str.to_string();
                        }
                        if let Some(ms) = settings.motion_sync {
                            p1.performance.motion_sync = ms;
                        }
                        if let Some(asnap) = settings.angle_snap {
                            p1.performance.angle_snap = asnap;
                        }
                        if let Some(rc) = settings.ripple_control {
                            p1.performance.ripple_control = rc;
                        }
                        if let Some(deg) = settings.sensor_angle_deg {
                            p1.performance.angle_tune_deg = deg;
                        }
                        if let Some(hm) = settings.hyper_mode {
                            p1.performance.hyper_mode = hm;
                        }
                    }
                    if let Some(bat) = client.read_battery() {
                        (false, bat.mouse_percent, true)
                    } else {
                        (false, 80, true)
                    }
                } else {
                    (false, 80, false)
                }
            }
            "waizowl" => {
                if let Ok(client) =
                    crate::waizowl_protocol::WaizowlHidClient::connect_for_kind(k, Some(mode))
                {
                    if let Ok(sensor) = client.read_sensor() {
                        for (i, &(x, y)) in sensor.dpi_stages.iter().enumerate() {
                            if let Some(st) = p1.stages.get_mut(i) {
                                if x >= 50 {
                                    st.x = x;
                                    st.y = if y >= 50 { y } else { x };
                                }
                            }
                        }
                        p1.active_stage_index =
                            (sensor.active_dpi_index as usize).min(p1.stages.len().saturating_sub(1));
                        p1.performance.polling_rate_wireless = sensor.polling_hz;
                        p1.performance.lod = format!("{}mm", sensor.lod_mm);
                        p1.performance.motion_sync = sensor.motion_sync;
                        p1.performance.angle_snap = sensor.angle_snap;
                        p1.performance.ripple_control = sensor.ripple_control;
                        p1.performance.angle_tune_deg = sensor.angle_tune;
                        p1.performance.hyper_mode = sensor.full_speed;
                        p1.performance.debounce_ms = sensor.debounce_ms;
                    }
                    if let Ok((pct, chg)) = client.read_battery() {
                        (chg, pct, true)
                    } else {
                        (false, 80, true)
                    }
                } else {
                    (false, 80, false)
                }
            }
            "vgn" => {
                if let Ok(client) =
                    crate::protocols::vgn_protocol::VgnHidClient::connect_for_kind(k, Some(mode))
                {
                    if let Ok(s) = client.read_settings() {
                        for (i, &(x, y)) in s.dpi_stages.iter().enumerate() {
                            if let Some(st) = p1.stages.get_mut(i) {
                                if x >= 50 {
                                    st.x = x;
                                    st.y = if y >= 50 { y } else { x };
                                }
                            }
                        }
                        p1.active_stage_index =
                            (s.active_dpi_index as usize).min(p1.stages.len().saturating_sub(1));
                        if mode == ConnectionMode::Wired {
                            p1.performance.polling_rate_wired = s.polling_hz;
                        } else {
                            p1.performance.polling_rate_wireless = s.polling_hz;
                        }
                        p1.performance.lod = if s.lod_mm_x10 % 10 == 0 {
                            format!("{}mm", s.lod_mm_x10 / 10)
                        } else {
                            format!("{:.1}mm", s.lod_mm_x10 as f32 / 10.0)
                        };
                        p1.performance.motion_sync = s.motion_sync;
                        p1.performance.angle_snap = s.angle_snap;
                        p1.performance.ripple_control = s.ripple_control;
                        p1.performance.angle_tune_deg = s.angle_tune_deg;
                        p1.performance.hyper_mode = s.hyper_mode;
                        p1.performance.debounce_ms = s.debounce_ms;
                        if let Some(pct) = s.battery_percent {
                            (s.is_charging, pct, true)
                        } else if let Ok((pct, chg)) = client.read_battery() {
                            (chg, pct, true)
                        } else {
                            (false, 80, true)
                        }
                    } else if let Ok((pct, chg)) = client.read_battery() {
                        (chg, pct, true)
                    } else {
                        (false, 80, true)
                    }
                } else {
                    (false, 80, false)
                }
            }
            "pwnage" => {
                if let Ok(client) =
                    crate::protocols::pwnage_protocol::PwnageHidClient::connect_for_kind(k, Some(mode))
                {
                    if let Ok(s) = client.read_settings() {
                        for (i, &(x, y)) in s.dpi_stages.iter().enumerate() {
                            if let Some(st) = p1.stages.get_mut(i) {
                                if x >= 50 {
                                    st.x = x;
                                    st.y = if y >= 50 { y } else { x };
                                }
                            }
                        }
                        p1.active_stage_index =
                            (s.active_dpi_index as usize).min(p1.stages.len().saturating_sub(1));
                        if mode == ConnectionMode::Wired {
                            p1.performance.polling_rate_wired = s.polling_hz;
                        } else {
                            p1.performance.polling_rate_wireless = s.polling_hz;
                        }
                        p1.performance.lod = if s.lod_mm_x10 % 10 == 0 {
                            format!("{}mm", s.lod_mm_x10 / 10)
                        } else {
                            format!("{:.1}mm", s.lod_mm_x10 as f32 / 10.0)
                        };
                        p1.performance.motion_sync = s.motion_sync;
                        p1.performance.angle_snap = s.angle_snap;
                        p1.performance.ripple_control = s.ripple_control;
                        p1.performance.angle_tune_deg = s.angle_tune_deg;
                        p1.performance.hyper_mode = s.hyper_mode;
                        p1.performance.debounce_ms = s.debounce_ms;
                        if spec.is_wired_only() {
                            (false, 0, true)
                        } else if let Some(pct) = s.battery_percent {
                            (s.is_charging, pct, true)
                        } else if let Ok((pct, chg)) = client.read_battery() {
                            (chg, pct, true)
                        } else {
                            (false, 80, true)
                        }
                    } else if spec.is_wired_only() {
                        (false, 0, true)
                    } else if let Ok((pct, chg)) = client.read_battery() {
                        (chg, pct, true)
                    } else {
                        (false, 80, true)
                    }
                } else {
                    (false, if spec.is_wired_only() { 0 } else { 80 }, false)
                }
            }
            "mchose" => {
                if let Ok(client) =
                    crate::protocols::mchose_protocol::MchoseHidClient::connect_for_kind(k, Some(mode))
                {
                    if let Ok(s) = client.read_settings() {
                        for (i, &(x, y)) in s.dpi_stages.iter().enumerate() {
                            if let Some(st) = p1.stages.get_mut(i) {
                                if x >= 50 {
                                    st.x = x;
                                    st.y = if y >= 50 { y } else { x };
                                }
                            }
                        }
                        p1.active_stage_index =
                            (s.active_dpi_index as usize).min(p1.stages.len().saturating_sub(1));
                        if mode == ConnectionMode::Wired {
                            p1.performance.polling_rate_wired = s.polling_hz;
                        } else {
                            p1.performance.polling_rate_wireless = s.polling_hz;
                        }
                        p1.performance.lod = if s.lod_mm_x10 % 10 == 0 {
                            format!("{}mm", s.lod_mm_x10 / 10)
                        } else {
                            format!("{:.1}mm", s.lod_mm_x10 as f32 / 10.0)
                        };
                        p1.performance.motion_sync = s.motion_sync;
                        p1.performance.angle_snap = s.angle_snap;
                        p1.performance.ripple_control = s.ripple_control;
                        p1.performance.angle_tune_deg = s.angle_tune_deg;
                        p1.performance.hyper_mode = s.hyper_mode;
                        p1.performance.debounce_ms = s.debounce_ms;
                        if let Some(pct) = s.battery_percent {
                            (s.is_charging, pct, true)
                        } else if let Ok((pct, chg)) = client.read_battery() {
                            (chg, pct, true)
                        } else {
                            (false, 80, true)
                        }
                    } else if let Ok((pct, chg)) = client.read_battery() {
                        (chg, pct, true)
                    } else {
                        (false, 80, true)
                    }
                } else {
                    (false, 80, false)
                }
            }
            "asus_rog" => {
                if let Ok(client) =
                    crate::protocols::asus_rog_protocol::AsusRogHidConnection::connect_for_kind(
                        k,
                        Some(mode),
                    )
                {
                    if let Ok(s) = client.read_settings() {
                        for (i, &(x, y)) in s.dpi_stages.iter().enumerate() {
                            if let Some(st) = p1.stages.get_mut(i) {
                                if x >= 50 {
                                    let x_u16 = x.min(u16::MAX as u32) as u16;
                                    let y_u16 = if y >= 50 {
                                        y.min(u16::MAX as u32) as u16
                                    } else {
                                        x_u16
                                    };
                                    st.x = x_u16;
                                    st.y = y_u16;
                                }
                            }
                        }
                        p1.active_stage_index =
                            (s.active_dpi_index as usize).min(p1.stages.len().saturating_sub(1));
                        if s.polling_hz > 0 {
                            if mode == ConnectionMode::Wired {
                                p1.performance.polling_rate_wired = s.polling_hz;
                            } else {
                                p1.performance.polling_rate_wireless = s.polling_hz;
                            }
                        }
                        if s.lod_mm_x10 > 0 {
                            p1.performance.lod = if s.lod_mm_x10 % 10 == 0 {
                                format!("{}mm", s.lod_mm_x10 / 10)
                            } else {
                                format!("{:.1}mm", s.lod_mm_x10 as f32 / 10.0)
                            };
                        }
                        p1.performance.motion_sync = s.motion_sync;
                        p1.performance.angle_snap = s.angle_snap;
                        p1.performance.angle_tune_deg = s.angle_tune_deg.clamp(-30, 30) as i8;
                        if s.debounce_ms > 0 {
                            p1.performance.debounce_ms = s.debounce_ms;
                        }
                        if spec.is_wired_only() {
                            (false, 0, true)
                        } else if let Some(pct) = s.battery_percent {
                            (s.is_charging, pct, true)
                        } else if let Ok((pct, chg)) = client.read_battery() {
                            (chg, pct, true)
                        } else {
                            (false, 80, true)
                        }
                    } else if spec.is_wired_only() {
                        (false, 0, true)
                    } else if let Ok((pct, chg)) = client.read_battery() {
                        (chg, pct, true)
                    } else {
                        (false, 80, true)
                    }
                } else {
                    (false, if spec.is_wired_only() { 0 } else { 80 }, false)
                }
            }
            "rawm_hub2" => {
                if let Ok(client) = crate::rawm_protocol::RawmHidClient::connect_for_kind(k, Some(mode)) {
                    if let Ok(id) = client.query_identity() {
                        for (i, &dpi) in id.dpi_levels.iter().enumerate() {
                            if let Some(st) = p1.stages.get_mut(i) {
                                if dpi >= 50 {
                                    st.x = dpi;
                                    st.y = dpi;
                                }
                            }
                        }
                        if id.polling_hz > 0 {
                            if mode == ConnectionMode::Wired {
                                p1.performance.polling_rate_wired = id.polling_hz;
                            } else {
                                p1.performance.polling_rate_wireless = id.polling_hz;
                            }
                        }
                        p1.performance.motion_sync = id.motion_sync;
                        p1.performance.angle_snap = id.angle_snap;
                        p1.performance.ripple_control = id.ripple_control;
                        p1.performance.angle_tune_deg = id.angle_tune;
                        if spec.is_wired_only() {
                            (false, 0, true)
                        } else {
                            (id.is_charging, id.battery_percent, true)
                        }
                    } else {
                        (false, if spec.is_wired_only() { 0 } else { 80 }, true)
                    }
                } else {
                    (false, if spec.is_wired_only() { 0 } else { 80 }, false)
                }
            }
            "darmoshark" => {
                if let Ok(api) = hidapi::HidApi::new() {
                    if let Some(info) =
                        crate::protocols::darmoshark_protocol::DarmosharkHidClient::detect_devices(&api)
                            .into_iter()
                            .find(|d| d.device_kind == k)
                    {
                        if let Ok(client) =
                            crate::protocols::darmoshark_protocol::DarmosharkHidClient::open(&api, info)
                        {
                            if let Ok(st) = client.get_status() {
                                if let Some(hz) = st.polling_hz {
                                    if mode == ConnectionMode::Wired {
                                        p1.performance.polling_rate_wired = hz;
                                    } else {
                                        p1.performance.polling_rate_wireless = hz;
                                    }
                                }
                                if spec.is_wired_only() {
                                    (false, 0, true)
                                } else {
                                    (st.is_charging, st.battery_percent.unwrap_or(80), true)
                                }
                            } else {
                                (false, if spec.is_wired_only() { 0 } else { 80 }, true)
                            }
                        } else {
                            (false, if spec.is_wired_only() { 0 } else { 80 }, false)
                        }
                    } else {
                        (false, if spec.is_wired_only() { 0 } else { 80 }, false)
                    }
                } else {
                    (false, if spec.is_wired_only() { 0 } else { 80 }, false)
                }
            }
            "gwolves" => {
                if let Ok(api) = hidapi::HidApi::new() {
                    if let Ok(client) =
                        crate::protocols::gwolves_protocol::GwolvesHidClient::open_for_device(
                            &api, k,
                        )
                    {
                        if spec.is_wired_only() || client.info.family.is_wired_only() {
                            (false, 100, true)
                        } else if let Some((chg, pct)) = client.get_battery() {
                            (chg, pct, true)
                        } else {
                            (false, 80, true)
                        }
                    } else {
                        (false, if spec.is_wired_only() { 100 } else { 80 }, false)
                    }
                } else {
                    (false, if spec.is_wired_only() { 100 } else { 80 }, false)
                }
            }
            "keychron" => {
                if let Ok(api) = hidapi::HidApi::new() {
                    let found =
                        crate::protocols::keychron_protocol::probe_connected_keychron_devices(&api)
                            .into_iter()
                            .any(|(_, _, dk)| dk == k);
                    (false, if spec.is_wired_only() { 0 } else { 80 }, found)
                } else {
                    (false, if spec.is_wired_only() { 0 } else { 80 }, false)
                }
            }
            "endgame_gear" => {
                if let Ok(client) = crate::egg_protocol::EggHidClient::open_for_device_kind(k, Some(mode)) {
                    if let Some(dpi) = client.get_dpi() {
                        if let Some(st) = p1.stages.get_mut(p1.active_stage_index) {
                            st.x = dpi;
                            st.y = dpi;
                        }
                    }
                    if let Some(hz) = client.get_polling_rate() {
                        if mode == ConnectionMode::Wired {
                            p1.performance.polling_rate_wired = hz;
                        } else {
                            p1.performance.polling_rate_wireless = hz;
                        }
                    }
                    if spec.is_wired_only() {
                        (false, 0, true)
                    } else if let Some((chg, pct)) = client.get_battery() {
                        (chg, pct, true)
                    } else {
                        (false, 80, true)
                    }
                } else {
                    (false, if spec.is_wired_only() { 0 } else { 80 }, false)
                }
            }
            "finalmouse" => {
                if let Ok(client) = crate::finalmouse_protocol::FinalmouseHidClient::open_for_device_kind(k, Some(mode)) {
                    if let Some(dpi) = client.get_dpi() {
                        if let Some(st) = p1.stages.get_mut(p1.active_stage_index) {
                            st.x = dpi;
                            st.y = dpi;
                        }
                    }
                    if let Some(hz) = client.get_polling_rate() {
                        if mode == ConnectionMode::Wired {
                            p1.performance.polling_rate_wired = hz;
                        } else {
                            p1.performance.polling_rate_wireless = hz;
                        }
                    }
                    if spec.is_wired_only() {
                        (false, 0, true)
                    } else if let Some((chg, pct)) = client.get_battery() {
                        (chg, pct, true)
                    } else {
                        (false, 80, true)
                    }
                } else {
                    (false, if spec.is_wired_only() { 0 } else { 80 }, false)
                }
            }
            "ninjutso" => {
                if let Ok(client) = crate::ninjutso_protocol::NinjutsoHidClient::connect_for_kind(k, Some(mode)) {
                    if let Some(dpi) = client.get_dpi() {
                        if let Some(st) = p1.stages.get_mut(p1.active_stage_index) {
                            st.x = dpi;
                            st.y = dpi;
                        }
                    }
                    if let Some(hz) = client.get_polling_rate() {
                        if mode == ConnectionMode::Wired {
                            p1.performance.polling_rate_wired = hz;
                        } else {
                            p1.performance.polling_rate_wireless = hz;
                        }
                    }
                    if spec.is_wired_only() {
                        (false, 0, true)
                    } else if let Some((chg, pct)) = client.get_battery() {
                        (chg, pct, true)
                    } else {
                        (false, 80, true)
                    }
                } else {
                    (false, if spec.is_wired_only() { 0 } else { 80 }, false)
                }
            }
            "royuan" => {
                if let Ok(client) = crate::royuan_protocol::RoyuanHidClient::connect_for_kind(k, Some(mode)) {
                    if let Some(dpi) = client.get_dpi() {
                        if let Some(st) = p1.stages.get_mut(p1.active_stage_index) {
                            st.x = dpi;
                            st.y = dpi;
                        }
                    }
                    if let Some(hz) = client.get_polling_rate() {
                        if mode == ConnectionMode::Wired {
                            p1.performance.polling_rate_wired = hz;
                        } else {
                            p1.performance.polling_rate_wireless = hz;
                        }
                    }
                    if spec.is_wired_only() {
                        (false, 0, true)
                    } else if let Some((chg, pct)) = client.get_battery() {
                        (chg, pct, true)
                    } else {
                        (false, 80, true)
                    }
                } else {
                    (false, if spec.is_wired_only() { 0 } else { 80 }, false)
                }
            }
            "ajazz" => {
                if let Ok(client) = crate::ajazz_protocol::AjazzHidClient::connect_for_kind(k, Some(mode)) {
                    if let Some(dpi) = client.get_dpi() {
                        if let Some(st) = p1.stages.get_mut(p1.active_stage_index) {
                            st.x = dpi;
                            st.y = dpi;
                        }
                    }
                    if let Some(hz) = client.get_polling_rate() {
                        if mode == ConnectionMode::Wired {
                            p1.performance.polling_rate_wired = hz;
                        } else {
                            p1.performance.polling_rate_wireless = hz;
                        }
                    }
                    if spec.is_wired_only() {
                        (false, 0, true)
                    } else if let Some((chg, pct)) = client.get_battery() {
                        (chg, pct, true)
                    } else {
                        (false, 80, true)
                    }
                } else {
                    (false, if spec.is_wired_only() { 0 } else { 80 }, false)
                }
            }
            _ => (false, 0, false),
        };
        let mut profiles = HashMap::new();
        for pid in 1..=3u8 {
            let mut p = p1.clone();
            p.id = pid;
            p.name = format!("Profile {pid}");
            profiles.insert(pid, p);
        }
        if hid_ok && !spec.is_wired_only() {
            state.record_active_battery(k, battery_percent, is_charging, mode);
        }
        let settings_snapshot = state.settings.lock().map_err(|e| e.to_string())?.clone();
        let macros = {
            let _mlock = state.macros_lock.lock();
            load_macros_from_disk(&state.app_data_dir)
        };
        let telemetry = build_telemetry_ex(
            Some(k),
            mode,
            is_charging,
            battery_percent,
            false,
            hid_ok || wired_c || dongle_c,
            hid_ok,
        );
        if let Ok(mut lt) = state.last_telemetry.lock() {
            *lt = Some(telemetry.clone());
        }
        return Ok(MouseHubState {
            device_spec: Some(spec),
            telemetry,
            active_profile_id: 1,
            profiles,
            macros,
            settings: settings_snapshot,
        });
    }

    let mut guard = state.client.lock().map_err(|e| e.to_string())?;
    let client = ensure_connected_for_kind(
        &mut guard,
        Some(&state.last_synced_profiles),
        active_kind_opt.as_deref(),
    )?;
    if let Some(eid) = client.get_eid() {
        state.record_active_eid(&client.info.device_kind, eid);
    }

    let mouse_fw = client
        .get_firmware_version()
        .unwrap_or_else(|_| "0.0.0.0".to_string());
    let dongle_fw = client
        .get_dongle_firmware_version()
        .unwrap_or_else(|_| "0.0.0.0".to_string());
    let (hid_ok, is_charging, battery_percent) = match client.get_battery() {
        Ok((chg, pct)) => (true, chg, pct),
        Err(_) => {
            let (prev_chg, prev_pct) = state
                .last_telemetry
                .lock()
                .ok()
                .and_then(|lt| lt.as_ref().map(|t| (t.is_charging, t.battery_percent)))
                .unwrap_or((false, 0));
            (false, prev_chg, prev_pct)
        }
    };
    let active_profile_id = client.get_profile_id().unwrap_or(1);

    let mut profiles = HashMap::new();
    for pid in 1..=3 {
        let saved_wpr = state.get_saved_wireless_polling_rate(pid);
        match read_profile_from_device(client, pid, saved_wpr) {
            Ok(prof) => {
                if client.info.connection_mode == ConnectionMode::Wireless24G {
                    state.remember_wireless_polling_rate(pid, prof.performance.polling_rate_wireless);
                }
                profiles.insert(pid, prof);
            }
            Err(e) => {
                log::warn!("Failed to read profile {pid}: {e}");
            }
        }
    }
    if profiles.is_empty() {
        return Err("Failed to read any profile from device".to_string());
    }
    let active_profile_id = if profiles.contains_key(&active_profile_id) {
        active_profile_id
    } else {
        *profiles.keys().next().unwrap_or(&1)
    };

    if let Some(active_prof) = profiles.get(&active_profile_id) {
        let active_1based = ((active_prof.active_stage_index + 1) as u8)
            .clamp(1, active_prof.stage_count.clamp(1, 5));
        if let Ok(mut s) = state.shared_active_stage.lock() {
            *s = Some((active_profile_id, active_1based));
        }
        crate::bms::sync_active_profile_to_bms(active_prof, client.info.connection_mode);
    }

    if let Ok(mut synced_map) = state.last_synced_profiles.lock() {
        *synced_map = profiles.clone();
    }
    if let Ok(mut synced_active) = state.last_synced_active_profile.lock() {
        *synced_active = Some(active_profile_id);
    }

    let settings_snapshot = {
        let mut settings = state.settings.lock().map_err(|e| e.to_string())?;
        settings.mouse_fw_version = mouse_fw;
        settings.dongle_fw_version = dongle_fw;
        settings.clone()
    };

    let macros = {
        let _mlock = state.macros_lock.lock();
        load_macros_from_disk(&state.app_data_dir)
    };
    if hid_ok {
        state.record_active_battery(
            &client.info.device_kind,
            battery_percent,
            is_charging,
            client.info.connection_mode,
        );
    }
    let telemetry = build_telemetry_ex(
        Some(client.info.device_kind.as_str()),
        client.info.connection_mode,
        is_charging,
        battery_percent,
        false,
        true,
        hid_ok,
    );
    if let Ok(mut lt) = state.last_telemetry.lock() {
        *lt = Some(telemetry.clone());
    }

    Ok(MouseHubState {
        device_spec: Some(crate::mouse_specs::get_spec_for_device(&client.info.device_kind)),
        telemetry,
        active_profile_id,
        profiles,
        macros,
        settings: settings_snapshot,
    })
}

#[tauri::command]
pub async fn get_hub_state(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<MouseHubState, String> {
    let hub = get_hub_state_sync(&state)?;
    if state.has_active_monitor_target() {
        crate::tray_ui::refresh_tray_appearance(&app, &hub.settings, Some(&hub.telemetry));
    }
    Ok(hub)
}

#[tauri::command]
pub async fn get_telemetry(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<MouseTelemetry, String> {
    let tel = {
        let active_kind_opt = state.active_device_kind();
        let (dev_kind, dongle_connected, wired_connected) =
            detect_any_connected_hardware_for_active(active_kind_opt.as_deref());
        if let Some(x11_kind) =
            dev_kind.filter(|k| crate::x11_protocol::is_beken_x11_device_kind(k))
        {
            let x11_mode = if wired_connected {
                ConnectionMode::Wired
            } else {
                ConnectionMode::Wireless24G
            };
            let mut is_charging = false;
            let mut battery_percent = 80u8;
            if let Ok(prev) = state.x11_last_battery.lock() {
                if let Some((chg, pct)) = *prev {
                    is_charging = chg;
                    battery_percent = pct;
                }
            }
            let mut hid_ok = false;
            {
                let mut x11_guard = state.x11_client.lock().map_err(|e| e.to_string())?;
                let need_switch = match x11_guard.as_ref() {
                    None => true,
                    Some(c) => c.info.connection_mode != x11_mode,
                };
                if need_switch {
                    *x11_guard = None;
                    *x11_guard = X11HidClient::connect_with_mode(Some(x11_mode)).ok();
                }
                if let Some(client) = x11_guard.as_ref() {
                    for ev in client.drain_events() {
                        if let X11Event::Battery { state: st, percent } = ev {
                            is_charging = st == BATTERY_CHARGING || st == BATTERY_FULL;
                            battery_percent = percent;
                            hid_ok = true;
                            if let Ok(mut prev) = state.x11_last_battery.lock() {
                                *prev = Some((is_charging, battery_percent));
                            }
                        }
                    }
                }
            }
            if hid_ok {
                state.record_active_battery(
                    x11_kind,
                    battery_percent,
                    is_charging,
                    x11_mode,
                );
            }
            let tel = build_telemetry_ex(
                active_kind_opt.as_deref().or(Some(x11_kind)),
                x11_mode,
                is_charging,
                battery_percent,
                false,
                hid_ok,
                hid_ok,
            );
            if let Ok(mut lt) = state.last_telemetry.lock() {
                *lt = Some(tel.clone());
            }
            tel
        } else if dev_kind.is_some_and(is_compx_or_bk_device_kind) {
            let target_mode = if wired_connected {
                ConnectionMode::Wired
            } else {
                ConnectionMode::Wireless24G
            };
            let mut compx_guard = state.compx_client.lock().map_err(|e| e.to_string())?;
            let need_switch = match compx_guard.as_ref() {
                None => true,
                Some(c) => c.info.connection_mode != target_mode,
            };
            if need_switch {
                *compx_guard = None;
                *compx_guard = CompxHidClient::connect_with_mode(Some(target_mode)).ok();
            }
            let resolved_compx_kind = compx_guard
                .as_ref()
                .map(|c| c.info.device_kind.as_str())
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string())
                .or_else(|| dev_kind.map(|s| s.to_string()));
            let (is_charging, battery_percent, hid_ok) = compx_guard
                .as_ref()
                .and_then(|c| c.get_battery())
                .map(|(chg, pct)| (chg, pct, true))
                .unwrap_or((false, 80, false));
            drop(compx_guard);
            if hid_ok {
                if let Some(ref kind_str) = resolved_compx_kind {
                    state.record_active_battery(
                        kind_str,
                        battery_percent,
                        is_charging,
                        target_mode,
                    );
                }
            }
            let tel = build_telemetry_ex(
                active_kind_opt.as_deref().or(resolved_compx_kind.as_deref()),
                target_mode,
                is_charging,
                battery_percent,
                false,
                hid_ok,
                hid_ok,
            );
            if let Ok(mut lt) = state.last_telemetry.lock() {
                *lt = Some(tel.clone());
            }
            tel
        } else if dev_kind.is_some_and(|k| {
            let proto = crate::mouse_specs::get_spec_for_device(k).protocol;
            is_direct_spec_protocol(proto.as_str())
        }) {
            let k = dev_kind.unwrap();
            let spec = crate::mouse_specs::get_spec_for_device(k);
            let target_mode = if wired_connected {
                ConnectionMode::Wired
            } else {
                ConnectionMode::Wireless24G
            };
            let (is_charging, battery_percent, hid_ok) = if spec.is_wired_only() {
                (false, 0, true)
            } else {
                match spec.protocol.as_str() {
                    "razer" => crate::razer_protocol::RazerHidClient::probe_battery_for_kind(k)
                        .map(|(c, p, _, _)| (c, p, true))
                        .unwrap_or((false, 80, false)),
                    "logitech_hidpp" => {
                        crate::logitech_protocol::LogitechHidClient::probe_battery_for_kind(k)
                            .map(|(c, p, _, _)| (c, p, true))
                            .unwrap_or((false, 80, false))
                    }
                    "pulsar" => crate::pulsar_protocol::PulsarHidClient::probe_battery_for_kind(k)
                        .map(|(c, p, _, _)| (c, p, true))
                        .unwrap_or((false, 80, false)),
                    "hitscan" => {
                        crate::hitscan_protocol::HitscanHidClient::probe_battery_for_kind(k)
                            .map(|(c, p, _, _)| (c, p, true))
                            .unwrap_or((false, 80, false))
                    }
                    "endgame_gear" => crate::egg_protocol::EggHidClient::probe_battery_for_kind(k)
                        .map(|(c, p, _, _)| (c, p, true))
                        .unwrap_or((false, 80, false)),
                    "finalmouse" => {
                        crate::finalmouse_protocol::FinalmouseHidClient::probe_battery_for_kind(k)
                            .map(|(c, p, _, _)| (c, p, true))
                            .unwrap_or((false, 80, false))
                    }
                    "ninjutso" => {
                        crate::ninjutso_protocol::probe_battery_for_kind(k, Some(target_mode))
                            .map(|(c, p)| (c, p, true))
                            .unwrap_or((false, 80, false))
                    }
                    "royuan" => {
                        crate::royuan_protocol::probe_battery_for_kind(k, Some(target_mode))
                            .map(|(c, p)| (c, p, true))
                            .unwrap_or((false, 80, false))
                    }
                    "inzone" => {
                        crate::inzone_protocol::InzoneHidClient::probe_battery_for_kind(k)
                            .map(|(c, p, _, _)| (c, p, true))
                            .unwrap_or((false, 80, false))
                    }
                    "ajazz" => {
                        crate::ajazz_protocol::probe_battery_for_kind(k, Some(target_mode))
                            .map(|(c, p)| (c, p, true))
                            .unwrap_or((false, 80, false))
                    }
                    "scyrox_gen2" => {
                        crate::scyrox_protocol::ScyroxHidClient::probe_battery_for_kind(k, Some(target_mode))
                            .map(|(c, p, _, _)| (c, p, true))
                            .unwrap_or((false, 80, false))
                    }
                    "steelseries" => {
                        crate::steelseries_protocol::SteelSeriesHidClient::probe_battery_for_kind(k)
                            .map(|(c, p, _, _)| (c, p, true))
                            .unwrap_or((false, if spec.is_wired_only() { 0 } else { 80 }, false))
                    }
                    "wallhack" => {
                        crate::wallhack_protocol::WallhackHidClient::probe_battery_for_kind(k)
                            .map(|(c, p, _, _)| (c, p, true))
                            .unwrap_or((false, 80, false))
                    }
                    "waizowl" => {
                        crate::waizowl_protocol::WaizowlHidClient::probe_battery_for_kind(k)
                            .map(|(c, p, _, _)| (c, p, true))
                            .unwrap_or((false, 80, false))
                    }
                    "vgn" => {
                        crate::protocols::vgn_protocol::VgnHidClient::probe_battery_for_kind(k)
                            .map(|(c, p, _, _)| (c, p, true))
                            .unwrap_or((false, 80, false))
                    }
                    "pwnage" => {
                        if spec.is_wired_only() {
                            (false, 0, true)
                        } else {
                            crate::protocols::pwnage_protocol::PwnageHidClient::probe_battery_for_kind(k)
                                .map(|(c, p, _, _)| (c, p, true))
                                .unwrap_or((false, 80, false))
                        }
                    }
                    "mchose" => {
                        crate::protocols::mchose_protocol::MchoseHidClient::probe_battery_for_kind(k)
                            .map(|(c, p, _, _)| (c, p, true))
                            .unwrap_or((false, 80, false))
                    }
                    "asus_rog" => {
                        if spec.is_wired_only() {
                            (false, 0, true)
                        } else {
                            crate::protocols::asus_rog_protocol::AsusRogHidConnection::probe_battery_for_kind(k)
                                .map(|(c, p, _, _)| (c, p, true))
                                .unwrap_or((false, 80, false))
                        }
                    }
                    "rawm_hub2" => {
                        if spec.is_wired_only() {
                            (false, 0, true)
                        } else {
                            crate::rawm_protocol::RawmHidClient::probe_battery_for_kind(k)
                                .map(|(c, p, _, _)| (c, p, true))
                                .unwrap_or((false, 80, false))
                        }
                    }
                    "gwolves" => {
                        crate::protocols::gwolves_protocol::GwolvesHidClient::probe_battery_for_kind(
                            k,
                        )
                        .map(|(c, p, _, _)| (c, p, true))
                        .unwrap_or((false, 80, false))
                    }
                    "darmoshark" => {
                        if spec.is_wired_only() {
                            (false, 0, true)
                        } else if let Ok(api) = hidapi::HidApi::new() {
                            crate::protocols::darmoshark_protocol::DarmosharkHidClient::detect_devices(&api)
                                .into_iter()
                                .find(|d| d.device_kind == k)
                                .and_then(|info| {
                                    crate::protocols::darmoshark_protocol::DarmosharkHidClient::open(&api, info)
                                        .ok()
                                })
                                .and_then(|c| c.get_status().ok())
                                .and_then(|st| st.battery_percent.map(|p| (st.is_charging, p, true)))
                                .unwrap_or((false, 80, false))
                        } else {
                            (false, 80, false)
                        }
                    }
                    _ => (false, 0, false),
                }
            };
            if hid_ok && !spec.is_wired_only() {
                state.record_active_battery(k, battery_percent, is_charging, target_mode);
            }
            let tel = build_telemetry_ex(
                active_kind_opt.as_deref().or(Some(k)),
                target_mode,
                is_charging,
                battery_percent,
                false,
                true,
                hid_ok,
            );
            if let Ok(mut lt) = state.last_telemetry.lock() {
                *lt = Some(tel.clone());
            }
            tel
        } else if !dongle_connected && !wired_connected {
            if let Ok(mut guard) = state.client.lock() {
                *guard = None;
            }
            if let Ok(mut cg) = state.compx_client.lock() {
                *cg = None;
            }
            if let Ok(mut xg) = state.x11_client.lock() {
                *xg = None;
            }
            let tel = build_telemetry(
                active_kind_opt.as_deref(),
                ConnectionMode::Wireless24G,
                false,
                0,
            );
            if let Ok(mut lt) = state.last_telemetry.lock() {
                *lt = Some(tel.clone());
            }
            tel
        } else {
            let mut guard = state.client.lock().map_err(|e| e.to_string())?;
            let target_mode = if wired_connected {
                ConnectionMode::Wired
            } else {
                ConnectionMode::Wireless24G
            };
            let prev_kind = guard.as_ref().map(|c| c.info.device_kind.clone());
            let need_switch = match guard.as_ref() {
                None => true,
                Some(c) => {
                    c.info.connection_mode != target_mode
                        || dev_kind.is_some_and(|k| c.info.device_kind != k)
                }
            };
            if need_switch {
                *guard = None;
                let client = if let Some(kind) = dev_kind.or(active_kind_opt.as_deref()) {
                    MayaHidClient::connect_for_kind(kind, Some(target_mode))?
                } else {
                    MayaHidClient::connect_with_mode(Some(target_mode))?
                };
                if let Some(eid) = client.get_eid() {
                    state.record_active_eid(&client.info.device_kind, eid);
                }
                *guard = Some(client);
                if let (Some(prev), Some(curr)) = (prev_kind.as_deref(), guard.as_ref()) {
                    if prev != curr.info.device_kind {
                        if let Ok(mut map) = state.last_synced_profiles.lock() {
                            map.clear();
                        }
                    }
                }
            }

            let client = guard
                .as_ref()
                .ok_or_else(|| "Device not connected".to_string())?;
            match client.get_battery_fast() {
                Ok((is_charging, battery_percent)) => {
                    let kind_str = client.info.device_kind.clone();
                    let conn_mode = client.info.connection_mode;
                    drop(guard);
                    state.record_active_battery(
                        &kind_str,
                        battery_percent,
                        is_charging,
                        conn_mode,
                    );
                    let tel = build_telemetry_with_anchor(
                        active_kind_opt.as_deref().or(Some(kind_str.as_str())),
                        conn_mode,
                        is_charging,
                        battery_percent,
                        false,
                    );
                    if let Ok(mut lt) = state.last_telemetry.lock() {
                        *lt = Some(tel.clone());
                    }
                    tel
                }
                Err(e) => {
                    *guard = None;
                    return Err(e);
                }
            }
        }
    };

    // Release both `client` and `settings` locks BEFORE calling `refresh_tray_appearance`
    // to prevent AB-BA main-thread deadlock with tray/close callbacks.
    if state.has_active_monitor_target() {
        let settings_snap = state.settings.lock().ok().map(|s| s.clone());
        if let Some(s) = settings_snap {
            crate::tray_ui::refresh_tray_appearance(&app, &s, Some(&tel));
        }
    }
    Ok(tel)
}

/// Delta-only (diff-based) profile sync:
/// Compares incoming `profile` with the last synced state for this profile ID,
/// and sends ONLY the specific 64-byte HID command(s) that actually changed!
#[tauri::command]
pub async fn sync_profile_to_device(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    profile: ProfileConfig,
) -> Result<SyncResult, String> {
    state.mark_user_write();
    let active_kind_opt = state.active_device_kind();
    // Fast-path: if we already have an active device_kind and a live connected client,
    // skip the slow 150-300ms full Windows USB HID enumeration on every DPI/setting change!
    let cached_kind: Option<String> = active_kind_opt.as_deref().and_then(|ak| {
        if is_compx_or_bk_device_kind(ak) {
            state.compx_client.lock().ok().and_then(|g| if g.is_some() { Some(ak.to_string()) } else { None })
        } else if crate::x11_protocol::is_beken_x11_device_kind(ak) {
            state.x11_client.lock().ok().and_then(|g| if g.is_some() { Some(ak.to_string()) } else { None })
        } else {
            state.client.lock().ok().and_then(|g| if g.is_some() { Some(ak.to_string()) } else { None })
        }
    });
    let resolved_kind_str: String = match cached_kind {
        Some(k) => k,
        None => {
            let (kind, _, _) = detect_any_connected_hardware_for_active(active_kind_opt.as_deref());
            match kind {
                Some(k) => k.to_string(),
                None => return Err("No connected mouse detected.".to_string()),
            }
        }
    };
    let device_kind = resolved_kind_str.as_str();
    let is_x11 = crate::x11_protocol::is_beken_x11_device_kind(device_kind);
    let spec = crate::mouse_specs::get_spec_for_device(device_kind);
    let profile = normalize_profile_config_for_spec(profile, &spec);

    let pid = profile.id.clamp(1, 3);
    let prev_active_pid = state
        .last_synced_active_profile
        .lock()
        .ok()
        .and_then(|a| *a);

    if is_direct_spec_protocol(spec.protocol.as_str()) {
        let active_idx = profile
            .active_stage_index
            .min(profile.stages.len().saturating_sub(1));
        let (dx, dy) = profile
            .stages
            .get(active_idx)
            .map(|s| (s.x, s.y))
            .unwrap_or((800, 800));
        let hz = if spec.is_wired_only() {
            profile.performance.polling_rate_wired
        } else {
            profile.performance.polling_rate_wireless
        };
        let lod_mm = parse_lod_mm(&profile.performance.lod);
        let debounce_ms = profile.performance.debounce_ms;
        let sleep_secs = crate::models::sleep_label_to_sec(&profile.performance.sleep_time) as u16;
        match spec.protocol.as_str() {
            "razer" => {
                let client =
                    crate::razer_protocol::RazerHidClient::connect_for_kind(device_kind, None)?;
                let _ = client.set_dpi(dx, dy);
                let _ = client.set_polling_rate(hz);
                if !spec.is_wired_only() {
                    let _ = client.set_idle_time_sec(sleep_secs);
                }
            }
            "logitech_hidpp" => {
                let client = crate::logitech_protocol::LogitechHidClient::connect_for_kind(
                    device_kind,
                    None,
                )?;
                let _ = client.set_dpi(dx);
                let _ = client.set_polling_rate(hz);
            }
            "pulsar" => {
                let client =
                    crate::pulsar_protocol::PulsarHidClient::connect_for_kind(device_kind, None)?;
                let _ = client.set_dpi(dx, dy);
                let _ = client.set_polling_rate(hz);
                if let Some(lod) = lod_mm {
                    let _ = client.set_lod(lod);
                }
                let _ = client.set_debounce(debounce_ms);
                if !spec.is_wired_only() {
                    let _ = client.set_sleep_secs(sleep_secs);
                }
            }
            "hitscan" => {
                let client =
                    crate::hitscan_protocol::HitscanHidClient::connect_for_kind(device_kind, None)?;
                let _ = client.set_dpi(dx, dy);
                let _ = client.set_polling_rate(hz);
                if let Some(lod) = lod_mm {
                    let _ = client.set_lod(lod);
                }
                let _ = client.set_debounce(debounce_ms);
                if !spec.is_wired_only() {
                    let _ = client.set_sleep_secs(sleep_secs);
                }
            }
            "endgame_gear" => {
                let client =
                    crate::egg_protocol::EggHidClient::open_for_device_kind(device_kind, None)?;
                let _ = client.set_dpi(dx);
                let _ = client.set_polling_rate(hz);
                if let Some(lod) = lod_mm {
                    let _ = client.set_lod(lod);
                }
                let _ = client.set_debounce(debounce_ms);
                if !spec.is_wired_only() {
                    let _ = client.set_sleep_secs(sleep_secs);
                }
            }
            "finalmouse" => {
                let client = crate::finalmouse_protocol::FinalmouseHidClient::open_for_device_kind(
                    device_kind,
                    None,
                )?;
                let _ = client.set_dpi(dx);
                let _ = client.set_polling_rate(hz);
                if let Some(lod) = lod_mm {
                    let _ = client.set_lod(lod);
                }
            }
            "ninjutso" => {
                let client = crate::ninjutso_protocol::NinjutsoHidClient::connect_for_kind(
                    device_kind,
                    None,
                )?;
                let _ = client.set_dpi(dx);
                let _ = client.set_polling_rate(hz);
                if let Some(lod) = lod_mm {
                    let _ = client.set_lod(lod.round().clamp(1.0, 2.0) as u8);
                }
                let _ = client.set_debounce(debounce_ms);
                if !spec.is_wired_only() {
                    let _ = client.set_sleep_secs(sleep_secs);
                }
            }
            "royuan" => {
                let client =
                    crate::royuan_protocol::RoyuanHidClient::connect_for_kind(device_kind, None)?;
                let _ = client.set_dpi(dx);
                let _ = client.set_polling_rate(hz);
                if let Some(lod) = lod_mm {
                    let _ = client.set_lod(lod.round().clamp(1.0, 2.0) as u8);
                }
                let _ = client.set_debounce(debounce_ms);
                if !spec.is_wired_only() {
                    let _ = client.set_sleep_secs(sleep_secs);
                }
            }
            "inzone" => {
                let client =
                    crate::inzone_protocol::InzoneHidClient::connect_for_kind(device_kind, None)?;
                let active_profile = client
                    .get_device_info()
                    .map(|info| info.current_profile)
                    .unwrap_or(1);
                let mut pf = client.get_profile_function(active_profile).unwrap_or(
                    crate::inzone_protocol::InzoneProfileFunction {
                        report_rate_code: crate::inzone_protocol::encode_inzone_polling(hz),
                        polling_hz: hz,
                        angle_snap: profile.performance.angle_snap,
                        lod_code: lod_mm
                            .map(crate::inzone_protocol::encode_inzone_lod)
                            .unwrap_or(1),
                        dpi: dx,
                        motion_sync: profile.performance.motion_sync,
                        led_alpha: 100,
                        led_rgb: [255, 255, 255],
                    },
                );
                let _ = client.set_dpi(active_profile, dx);
                pf.dpi = dx;
                let _ = client.set_polling_rate(active_profile, hz);
                pf.report_rate_code = crate::inzone_protocol::encode_inzone_polling(hz);
                pf.polling_hz = hz;
                if let Some(lod) = lod_mm {
                    let _ = client.set_lod(active_profile, lod);
                    pf.lod_code = crate::inzone_protocol::encode_inzone_lod(lod);
                }
                let _ = client.set_motion_sync(active_profile, profile.performance.motion_sync);
                pf.motion_sync = profile.performance.motion_sync;
                let _ = client.set_angle_snap(active_profile, profile.performance.angle_snap);
                pf.angle_snap = profile.performance.angle_snap;
                let _ = client.save_profile_function(active_profile, &pf);
            }
            "ajazz" => {
                let client =
                    crate::ajazz_protocol::AjazzHidClient::connect_for_kind(device_kind, None)?;
                let _ = client.set_dpi(dx);
                let _ = client.set_polling_rate(hz);
                if let Some(lod) = lod_mm {
                    let _ = client.set_lod(lod.round().clamp(1.0, 2.0) as u8);
                }
                let _ = client.set_debounce(debounce_ms);
                if !spec.is_wired_only() {
                    let _ = client.set_sleep_secs(sleep_secs);
                }
            }
            "scyrox_gen2" => {
                let client =
                    crate::scyrox_protocol::ScyroxHidClient::connect_for_kind(device_kind, None)?;
                let mut stages_arr = [400u16, 800, 1600, 3200, 6400];
                for (i, st) in profile.stages.iter().take(5).enumerate() {
                    stages_arr[i] = st.x.clamp(100, 50_000);
                }
                let count = profile.stages.len().clamp(1, 5) as u8;
                let active_idx = (profile.active_stage_index as u8).min(count - 1);
                let _ = client.set_dpi_stages(active_idx, count, &stages_arr);
                let _ = client.set_polling_rate(hz);
                if let Some(lod) = lod_mm {
                    let _ = client.set_lod(lod);
                }
                let _ = client.set_performance_mode(profile.performance.hyper_mode);
                let _ = client.set_debounce(debounce_ms);
                let _ = client.set_sleep_secs(sleep_secs.into());
                let _ = client.set_motion_sync(profile.performance.motion_sync);
                let _ = client.set_angle_snap(profile.performance.angle_snap);
                let _ = client.set_ripple_control(profile.performance.ripple_control);
                let _ = client.set_angle_tune(profile.performance.angle_tune_deg);
                let _ = client.set_20k_fps(profile.performance.fps20k);
            }
            "steelseries" => {
                let client =
                    crate::steelseries_protocol::SteelSeriesHidClient::connect_for_kind(device_kind, None)?;
                let stages_vec: Vec<u16> = profile.stages.iter().take(5).map(|s| s.x).collect();
                let _ = client.set_dpi(&stages_vec, profile.active_stage_index);
                let _ = client.set_polling_rate(hz);
                let _ = client.set_motion_sync(profile.performance.motion_sync);
                let _ = client.set_click_response_ms(debounce_ms as u32);
                if !spec.is_wired_only() {
                    let _ = client.set_sleep_timer_ms((sleep_secs as u32).saturating_mul(1000));
                }
                let _ = client.save_to_flash();
            }
            "wallhack" => {
                let client =
                    crate::wallhack_protocol::WallhackHidClient::connect_for_kind(device_kind, None)?;
                let _ = client.set_dpi(dx);
                let _ = client.set_polling_rate(hz);
                if let Some(lod) = lod_mm {
                    let _ = client.set_lod_mm(lod);
                }
                let _ = client.set_motion_sync(profile.performance.motion_sync);
                let _ = client.set_angle_snap(profile.performance.angle_snap);
                let _ = client.set_ripple_control(profile.performance.ripple_control);
                let _ = client.set_sensor_angle(profile.performance.angle_tune_deg);
                let _ = client.set_hyper_mode(profile.performance.hyper_mode);
                let _ = client.set_sleep_secs(sleep_secs);
            }
            "waizowl" => {
                let client =
                    crate::waizowl_protocol::WaizowlHidClient::connect_for_kind(device_kind, None)?;
                let mut dpi_stages = [(dx, dy); 5];
                for (i, st) in profile.stages.iter().take(5).enumerate() {
                    dpi_stages[i] = (st.x, st.y);
                }
                let enabled_mask = ((1u8 << profile.stages.len().clamp(1, 5)) - 1).max(1);
                let snap = crate::waizowl_protocol::WaizowlSensorSnapshot {
                    dpi_stages,
                    active_dpi_index: profile.active_stage_index.min(4) as u8,
                    dpi_enabled_mask: enabled_mask,
                    lod_mm: if lod_mm.unwrap_or(1.0) >= 1.5 { 2 } else { 1 },
                    angle_tune: profile.performance.angle_tune_deg,
                    motion_sync: profile.performance.motion_sync,
                    ripple_control: profile.performance.ripple_control,
                    angle_snap: profile.performance.angle_snap,
                    full_speed: profile.performance.hyper_mode,
                    max_speed_20k: profile.performance.hyper_mode,
                    sleep_minutes: ((sleep_secs / 60).max(1)) as u16,
                    debounce_ms: profile.performance.debounce_ms,
                    polling_hz: hz,
                };
                let _ = client.write_sensor(&snap);
            }
            "vgn" => {
                let client =
                    crate::protocols::vgn_protocol::VgnHidClient::connect_for_kind(device_kind, None)?;
                let dpi_stages: Vec<(u16, u16)> = profile
                    .stages
                    .iter()
                    .take(7)
                    .map(|st| (st.x, st.y))
                    .collect();
                let lod_x10 = (lod_mm.unwrap_or(1.0) * 10.0).round().clamp(7.0, 20.0) as u8;
                let snap = crate::protocols::vgn_protocol::VgnSettingsSnapshot {
                    dpi_stages: if dpi_stages.is_empty() {
                        vec![(dx, dy)]
                    } else {
                        dpi_stages
                    },
                    active_dpi_index: profile.active_stage_index.min(6) as u8,
                    polling_hz: hz,
                    lod_mm_x10: lod_x10,
                    debounce_ms: profile.performance.debounce_ms,
                    sleep_secs: sleep_secs.clamp(30, 1800) as u16,
                    motion_sync: profile.performance.motion_sync,
                    angle_snap: profile.performance.angle_snap,
                    ripple_control: profile.performance.ripple_control,
                    angle_tune_deg: profile.performance.angle_tune_deg,
                    hyper_mode: profile.performance.hyper_mode,
                    fps_20k: profile.performance.hyper_mode,
                    active_profile: profile.id.saturating_sub(1) as u8,
                    battery_percent: None,
                    is_charging: false,
                };
                let _ = client.write_settings(&snap);
            }
            "pwnage" => {
                let client =
                    crate::protocols::pwnage_protocol::PwnageHidClient::connect_for_kind(
                        device_kind,
                        None,
                    )?;
                let dpi_stages: Vec<(u16, u16)> = profile
                    .stages
                    .iter()
                    .take(6)
                    .map(|st| (st.x, st.y))
                    .collect();
                let lod_x10 = (lod_mm.unwrap_or(1.0) * 10.0).round().clamp(7.0, 20.0) as u8;
                let snap = crate::protocols::pwnage_protocol::PwnageSettingsSnapshot {
                    dpi_stages: if dpi_stages.is_empty() {
                        vec![(dx, dy)]
                    } else {
                        dpi_stages
                    },
                    active_dpi_index: profile.active_stage_index.min(5) as u8,
                    polling_hz: hz,
                    lod_mm_x10: lod_x10,
                    debounce_ms: profile.performance.debounce_ms,
                    debounce_break_ms: profile.performance.debounce_ms,
                    sleep_secs: sleep_secs.clamp(30, 1800) as u16,
                    light_sleep_secs: (sleep_secs / 3).clamp(10, 600) as u16,
                    motion_sync: profile.performance.motion_sync,
                    angle_snap: profile.performance.angle_snap,
                    ripple_control: profile.performance.ripple_control,
                    angle_tune_deg: profile.performance.angle_tune_deg,
                    hyper_mode: profile.performance.hyper_mode,
                    slam_click: false,
                    active_profile: profile.id.saturating_sub(1) as u8,
                    battery_percent: None,
                    is_charging: false,
                    firmware_version: None,
                };
                let _ = client.write_settings(&snap);
            }
            "mchose" => {
                let client =
                    crate::protocols::mchose_protocol::MchoseHidClient::connect_for_kind(
                        device_kind,
                        None,
                    )?;
                let dpi_stages: Vec<(u16, u16)> = profile
                    .stages
                    .iter()
                    .take(6)
                    .map(|st| (st.x, st.y))
                    .collect();
                let lod_x10 = (lod_mm.unwrap_or(1.0) * 10.0).round().clamp(7.0, 20.0) as u8;
                let snap = crate::protocols::mchose_protocol::MchoseSettingsSnapshot {
                    dpi_stages: if dpi_stages.is_empty() {
                        vec![(dx, dy)]
                    } else {
                        dpi_stages
                    },
                    active_dpi_index: profile.active_stage_index.min(5) as u8,
                    polling_hz: hz,
                    lod_mm_x10: lod_x10,
                    debounce_ms: profile.performance.debounce_ms,
                    sleep_secs: sleep_secs.clamp(60, 3600) as u16,
                    motion_sync: profile.performance.motion_sync,
                    angle_snap: profile.performance.angle_snap,
                    ripple_control: profile.performance.ripple_control,
                    angle_tune_deg: profile.performance.angle_tune_deg,
                    hyper_mode: profile.performance.hyper_mode,
                    active_profile: profile.id.saturating_sub(1) as u8,
                    battery_percent: None,
                    is_charging: false,
                };
                let _ = client.write_settings(&snap);
            }
            "asus_rog" => {
                let client =
                    crate::protocols::asus_rog_protocol::AsusRogHidConnection::connect_for_kind(
                        device_kind,
                        None,
                    )?;
                let dpi_stages: Vec<(u32, u32)> = profile
                    .stages
                    .iter()
                    .take(4)
                    .map(|st| (st.x as u32, st.y as u32))
                    .collect();
                let lod_x10 = (lod_mm.unwrap_or(1.0) * 10.0).round().clamp(7.0, 20.0) as u8;
                let snap = crate::protocols::asus_rog_protocol::AsusRogSettingsSnapshot {
                    dpi_stages: if dpi_stages.is_empty() {
                        vec![(dx as u32, dy as u32)]
                    } else {
                        dpi_stages
                    },
                    active_dpi_index: profile.active_stage_index.min(3) as u8,
                    polling_hz: hz,
                    debounce_ms: profile.performance.debounce_ms,
                    angle_snap: profile.performance.angle_snap,
                    angle_tune_deg: profile.performance.angle_tune_deg as i16,
                    motion_sync: profile.performance.motion_sync,
                    sensor_20k_fps: false,
                    lod_mm_x10: lod_x10,
                    sleep_secs: sleep_secs.clamp(60, 1800) as u16,
                    low_battery_warn_pct: 25,
                    active_profile: profile.id.saturating_sub(1) as u8,
                    battery_percent: None,
                    is_charging: false,
                    firmware_version: None,
                };
                let _ = client.write_settings(&snap);
            }
            "rawm_hub2" => {
                let client = crate::rawm_protocol::RawmHidClient::connect_for_kind(device_kind, None)?;
                let _ = client.set_sleep_seconds(sleep_secs.clamp(30, 3600) as u16);
            }
            "darmoshark" => {
                if let Ok(api) = hidapi::HidApi::new() {
                    if let Some(info) =
                        crate::protocols::darmoshark_protocol::DarmosharkHidClient::detect_devices(&api)
                            .into_iter()
                            .find(|d| d.device_kind == device_kind)
                    {
                        if let Ok(client) =
                            crate::protocols::darmoshark_protocol::DarmosharkHidClient::open(&api, info)
                        {
                            let _ = client.set_polling_rate(hz);
                        }
                    }
                }
            }
            _ => {}
        }
        if let Ok(mut synced_map) = state.last_synced_profiles.lock() {
            synced_map.insert(pid, profile.clone());
        }
        if let Ok(mut synced_active) = state.last_synced_active_profile.lock() {
            *synced_active = Some(pid);
        }
        state.mark_user_write();
        let _ = app.emit("profile-updated", &profile);
        return Ok(SyncResult {
            ok: true,
            synced_at: "OK".to_string(),
        });
    }

    if is_compx_or_bk_device_kind(device_kind) {
        let conn_mode = {
            let mut cg = state.compx_client.lock().map_err(|e| e.to_string())?;
            if cg.is_none() {
                *cg = Some(CompxHidClient::connect_with_mode(None)?);
            }
            let client = cg
                .as_ref()
                .ok_or_else(|| "LAMZU CompX/BK device not connected".to_string())?;
            client.sync_profile_config(&profile)?;
            client.info.connection_mode
        };
        if spec.effective_bottom_dpi_mode() == Some("software") {
            state.set_bottom_dpi_override(&spec.device_kind, &profile.buttons.btn_dpi);
        }
        let active_1based =
            ((profile.active_stage_index + 1) as u8).clamp(1, profile.stage_count.clamp(1, 5));
        if let Ok(mut s) = state.shared_active_stage.lock() {
            *s = Some((pid, active_1based));
        }
        if let Ok(mut synced_map) = state.last_synced_profiles.lock() {
            synced_map.insert(pid, profile.clone());
        }
        if let Ok(mut synced_active) = state.last_synced_active_profile.lock() {
            *synced_active = Some(pid);
        }
        crate::bms::sync_active_profile_to_bms(&profile, conn_mode);
        state.mark_user_write();
        let settings_snap = state.settings.lock().ok().map(|s| s.clone());
        if let Some(s) = settings_snap {
            let tel_opt = state.last_telemetry.lock().ok().and_then(|t| t.clone());
            crate::tray_ui::refresh_tray_appearance(&app, &s, tel_opt.as_ref());
        }
        let _ = app.emit("profile-updated", &profile);
        return Ok(SyncResult {
            ok: true,
            synced_at: "OK".to_string(),
        });
    }

    if is_x11 {
        let conn_mode = {
            let mut x11_guard = state.x11_client.lock().map_err(|e| e.to_string())?;
            if x11_guard.is_none() {
                *x11_guard = Some(X11HidClient::connect_with_mode(None)?);
            }
            let client = x11_guard
                .as_ref()
                .ok_or_else(|| "Attack Shark X11 not connected".to_string())?;
            if let Err(e) = client.write_profile(&profile) {
                *x11_guard = None;
                return Err(e);
            }
            client.info.connection_mode
        };
        if spec.effective_bottom_dpi_mode() == Some("software") {
            state.set_bottom_dpi_override(&spec.device_kind, &profile.buttons.btn_dpi);
        }
        let active_1based =
            ((profile.active_stage_index + 1) as u8).clamp(1, profile.stage_count.clamp(1, 5));
        if let Ok(mut s) = state.shared_active_stage.lock() {
            *s = Some((pid, active_1based));
        }
        if let Ok(mut synced_map) = state.last_synced_profiles.lock() {
            synced_map.insert(pid, profile.clone());
        }
        if let Ok(mut synced_active) = state.last_synced_active_profile.lock() {
            *synced_active = Some(pid);
        }
        crate::bms::sync_active_profile_to_bms(&profile, conn_mode);
        state.mark_user_write();

        let settings_snap = state.settings.lock().ok().map(|s| s.clone());
        if let Some(s) = settings_snap {
            let tel_opt = state.last_telemetry.lock().ok().and_then(|t| t.clone());
            crate::tray_ui::refresh_tray_appearance(&app, &s, tel_opt.as_ref());
        }
        let _ = app.emit("profile-updated", &profile);

        return Ok(SyncResult {
            ok: true,
            synced_at: "OK".to_string(),
        });
    }

    let mut guard = state.client.lock().map_err(|e| e.to_string())?;

    let active_kind_for_sync = state.active_device_kind();
    let write_res: Result<(ConnectionMode, u8), String> = (|| {
        let client = ensure_connected_for_kind(
            &mut guard,
            Some(&state.last_synced_profiles),
            active_kind_for_sync.as_deref(),
        )?;
        let prev_opt = state
            .last_synced_profiles
            .lock()
            .ok()
            .and_then(|m| m.get(&pid).cloned());

        // 1. Profile ID switch
        if prev_active_pid != Some(pid) {
            client.set_profile_id(pid)?;
            if let Ok(mut a) = state.last_synced_active_profile.lock() {
                *a = Some(pid);
            }
        }

        // 2. X/Y independent toggle
        if prev_opt
            .as_ref()
            .map_or(true, |p| p.xy_independent != profile.xy_independent)
        {
            client.set_dpi_xy_on_off(pid, profile.xy_independent)?;
        }

        let max_stages_u8 = spec.max_dpi_stages.clamp(1, 6);
        let max_stages = max_stages_u8 as usize;

        // 3. DPI stage values & stage count
        let stages_xy_changed = prev_opt.as_ref().map_or(true, |p| {
            if p.stage_count != profile.stage_count || p.xy_independent != profile.xy_independent {
                return true;
            }
            for (s_old, s_new) in p
                .stages
                .iter()
                .take(max_stages)
                .zip(profile.stages.iter().take(max_stages))
            {
                let old_y = if p.xy_independent { s_old.y } else { s_old.x };
                let new_y = if profile.xy_independent { s_new.y } else { s_new.x };
                if s_old.x != s_new.x || old_y != new_y {
                    return true;
                }
            }
            false
        });
        if stages_xy_changed {
            let stages: Vec<(u16, u16)> = profile
                .stages
                .iter()
                .take(max_stages)
                .map(|s| (s.x, if profile.xy_independent { s.y } else { s.x }))
                .collect();
            client.set_dpi_stage_info(pid, profile.stage_count.clamp(1, max_stages_u8), &stages)?;
        }

        // 4. Active DPI stage index
        let active_1based =
            ((profile.active_stage_index + 1) as u8).clamp(1, profile.stage_count.clamp(1, max_stages_u8));
        let active_stage_changed = prev_opt.as_ref().map_or(true, |p| {
            p.active_stage_index != profile.active_stage_index
                || p.stage_count != profile.stage_count
        });
        if active_stage_changed || stages_xy_changed {
            client.set_active_dpi_stage(pid, active_1based)?;
        }

        // 5. DPI stage colors
        let colors_changed = prev_opt.as_ref().map_or(true, |p| {
            p.stages
                .iter()
                .take(max_stages)
                .zip(profile.stages.iter().take(max_stages))
                .any(|(a, b)| a.color != b.color)
        });
        if colors_changed {
            let mut rgb_bytes = Vec::with_capacity(18);
            for s in profile.stages.iter().take(max_stages) {
                rgb_bytes.extend_from_slice(&parse_hex_rgb(&s.color));
            }
            while rgb_bytes.len() < 18 {
                rgb_bytes.extend_from_slice(&[255, 255, 255]);
            }
            client.set_dpi_stage_colors(pid, &rgb_bytes)?;
        }

        // 6. Performance parameters (only write the exact parameter that changed!)
        let conn_mode = client.info.connection_mode;
        let new_pr = match conn_mode {
            ConnectionMode::Wireless24G | ConnectionMode::Bluetooth => profile.performance.polling_rate_wireless,
            ConnectionMode::Wired => profile.performance.polling_rate_wired,
        };
        let pr_changed = prev_opt.as_ref().map_or(true, |p| {
            let old_pr = match conn_mode {
                ConnectionMode::Wireless24G | ConnectionMode::Bluetooth => p.performance.polling_rate_wireless,
                ConnectionMode::Wired => p.performance.polling_rate_wired,
            };
            old_pr != new_pr
        });
        if pr_changed {
            client.set_polling_rate_hz(pid, new_pr)?;
        }

        if prev_opt.as_ref().map_or(true, |p| {
            p.performance.lod != profile.performance.lod
                || p.performance.precise_lod_mode != profile.performance.precise_lod_mode
        }) {
            let precise_arg = if spec.supports_precise_lod {
                Some(profile.performance.precise_lod_mode.unwrap_or(false))
            } else {
                None
            };
            client.set_lod_ex(pid, &profile.performance.lod, precise_arg)?;
        }

        if spec.supports_button_combinations {
            let target_combine = profile.performance.button_combinations.unwrap_or(true);
            let combine_changed = prev_opt
                .as_ref()
                .map_or(true, |p| p.performance.button_combinations != Some(target_combine));
            if combine_changed {
                client.set_button_combine(pid, target_combine)?;
            }
        }

        if prev_opt.as_ref().map_or(true, |p| {
            p.performance.debounce_ms != profile.performance.debounce_ms
        }) {
            client.set_debounce_time(pid, profile.performance.debounce_ms)?;
        }

        if prev_opt.as_ref().map_or(true, |p| {
            p.performance.angle_tune_deg != profile.performance.angle_tune_deg
        }) {
            client.set_angle_tune(pid, profile.performance.angle_tune_deg)?;
        }

        if prev_opt.as_ref().map_or(true, |p| {
            p.performance.sleep_time != profile.performance.sleep_time
        }) {
            client.set_sleep_time_sec(pid, sleep_label_to_sec(&profile.performance.sleep_time))?;
        }

        let hyper = spec.supports_hyper_mode && profile.performance.hyper_mode;
        let target_20k = spec.supports_20k_fps && hyper && profile.performance.fps20k;
        let hyper_changed = prev_opt
            .as_ref()
            .map_or(true, |p| p.performance.hyper_mode != hyper);
        let fps20k_changed = prev_opt.as_ref().map_or(true, |p| {
            (p.performance.hyper_mode && p.performance.fps20k) != target_20k
        });
        if spec.supports_hyper_mode && hyper_changed {
            client.set_hyper_mode(pid, hyper)?;
        }
        if spec.supports_20k_fps && (fps20k_changed || hyper_changed) {
            client.set_tracking_mode_20k(pid, target_20k)?;
        }

        if prev_opt.as_ref().map_or(true, |p| {
            p.performance.motion_sync != profile.performance.motion_sync
        }) {
            client.set_motion_sync(pid, profile.performance.motion_sync)?;
        }

        if prev_opt.as_ref().map_or(true, |p| {
            p.performance.angle_snap != profile.performance.angle_snap
        }) {
            client.set_angle_snap(pid, profile.performance.angle_snap)?;
        }

        if prev_opt.as_ref().map_or(true, |p| {
            p.performance.ripple_control != profile.performance.ripple_control
        }) {
            client.set_ripple_control(pid, profile.performance.ripple_control)?;
        }

        // 7. Main buttons (only write the button(s) that changed!)
        for (key, assignment) in &profile.buttons.main {
            let btn_changed = prev_opt.as_ref().map_or(true, |p| {
                p.buttons.main.get(key) != Some(assignment)
            });
            if btn_changed {
                if let Some(hw_id) = button_key_to_hw_id(key) {
                    let (ft, data) = encode_button_assignment(assignment);
                    client.set_button(pid, hw_id, ft, &data)?;
                }
            }
        }

        // 8. Bottom DPI button
        if spec.supports_bottom_dpi_switch
            && prev_opt
                .as_ref()
                .map_or(true, |p| p.buttons.btn_dpi != profile.buttons.btn_dpi)
        {
            let (dpi_ft, dpi_data) = encode_bottom_dpi_btn(&profile.buttons.btn_dpi);
            client.set_button(pid, 20, dpi_ft, &dpi_data)?;
        }

        Ok((conn_mode, active_1based))
    })();

    let (conn_mode, active_1based) = match write_res {
        Ok(v) => v,
        Err(e) => {
            *guard = None;
            return Err(e);
        }
    };
    drop(guard);

    if let Ok(mut s) = state.shared_active_stage.lock() {
        *s = Some((pid, active_1based));
    }

    if conn_mode == ConnectionMode::Wireless24G {
        state.remember_wireless_polling_rate(pid, profile.performance.polling_rate_wireless);
    }
    crate::bms::sync_active_profile_to_bms(&profile, conn_mode);
    if let Ok(mut synced_map) = state.last_synced_profiles.lock() {
        synced_map.insert(pid, profile.clone());
    }
    state.mark_user_write();

    let settings_snap = state.settings.lock().ok().map(|s| s.clone());
    if let Some(s) = settings_snap {
        let tel_opt = state.last_telemetry.lock().ok().and_then(|t| t.clone());
        crate::tray_ui::refresh_tray_appearance(&app, &s, tel_opt.as_ref());
    }
    let _ = app.emit("profile-updated", &profile);

    Ok(SyncResult {
        ok: true,
        synced_at: "OK".to_string(),
    })
}

#[tauri::command]
pub async fn sync_macro_slot(state: State<'_, AppState>, slot: MacroSlot) -> Result<bool, String> {
    state.mark_user_write();

    {
        let _mlock = state.macros_lock.lock();
        let mut macros = load_macros_from_disk(&state.app_data_dir);
        if let Some(existing) = macros.iter_mut().find(|m| m.slot_id == slot.slot_id) {
            *existing = slot.clone();
        }
        save_macros_to_disk(&state.app_data_dir, &macros);
    }

    // On non-Aurora mice, macros are persisted locally (onboard macro write protocol is Aurora-only).
    let active_kind_opt = state.active_device_kind();
    let (dev_kind, _, _) = detect_any_connected_hardware_for_active(active_kind_opt.as_deref());
    if dev_kind.is_some_and(|k| crate::mouse_specs::get_spec_for_device(k).protocol != "aurora") {
        return Ok(true);
    }

    let mut guard = state.client.lock().map_err(|e| e.to_string())?;
    let write_res: Result<(), String> = (|| {
        let client = ensure_connected_for_kind(
            &mut guard,
            Some(&state.last_synced_profiles),
            active_kind_opt.as_deref(),
        )?;

        let bytes = encode_macro_events(&slot.events);
        if !slot.created || bytes.is_empty() {
            client.delete_macro(slot.slot_id)?;
            return Ok(());
        }

        let mut allocated = false;
        for _ in 0..5 {
            if client.allocate_macro_data_size(slot.slot_id, bytes.len() as u32)? {
                allocated = true;
                break;
            }
        }
        if !allocated {
            return Err("Failed to allocate macro size on device".to_string());
        }

        for (chunk_idx, chunk) in bytes.chunks(51).enumerate() {
            let offset = (chunk_idx * 51) as u32;
            if !client.set_macro_data(slot.slot_id, offset, chunk)? {
                return Err("Failed to write macro data to device".to_string());
            }
        }
        Ok(())
    })();

    if let Err(e) = write_res {
        *guard = None;
        return Err(e);
    }

    state.mark_user_write();
    Ok(true)
}

pub fn sync_windows_autostart(enabled: bool, mode: &str) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const RUN_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
    const VALUE_NAME: &str = "MouseDeck";
    const LEGACY_VALUE_NAME: &str = "MayaDeck";

    // Always clean up legacy "MayaDeck" Run entry so no duplicate autostart remains
    let _ = std::process::Command::new("reg")
        .args(["delete", RUN_KEY, "/v", LEGACY_VALUE_NAME, "/f"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    if enabled {
        let Ok(exe) = std::env::current_exe() else {
            return;
        };
        let cmd_val = match mode {
            "minimized" => format!("\"{}\" --minimized", exe.to_string_lossy()),
            "tray" => format!("\"{}\" --tray", exe.to_string_lossy()),
            _ => format!("\"{}\"", exe.to_string_lossy()),
        };
        let _ = std::process::Command::new("reg")
            .args([
                "add",
                RUN_KEY,
                "/v",
                VALUE_NAME,
                "/t",
                "REG_SZ",
                "/d",
                &cmd_val,
                "/f",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
    } else {
        let _ = std::process::Command::new("reg")
            .args(["delete", RUN_KEY, "/v", VALUE_NAME, "/f"])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
    }
}

#[tauri::command]
pub async fn update_device_settings(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    settings: DeviceSettings,
) -> Result<bool, String> {
    let (
        saved_settings,
        autostart_changed,
        low_notify_changed,
        full_notify_changed,
        target_changed,
    ) = {
        let mut guard = state.settings.lock().map_err(|e| e.to_string())?;
        let next_mode = match settings.auto_start_mode.as_str() {
            "minimized" => "minimized".to_string(),
            "normal" => "normal".to_string(),
            _ => "tray".to_string(),
        };
        let next_target_pct = settings.charge_target_pct.clamp(50, 99);
        let next_low_th = settings.low_battery_threshold.clamp(1, 99);

        let autostart_changed =
            guard.auto_start != settings.auto_start || guard.auto_start_mode != next_mode;
        let low_notify_changed = guard.low_battery_notify != settings.low_battery_notify
            || guard.low_battery_threshold != next_low_th;
        let full_notify_changed = guard.full_battery_notify != settings.full_battery_notify;
        let target_changed = guard.charge_target_enabled != settings.charge_target_enabled
            || guard.charge_target_pct != next_target_pct;

        guard.low_battery_notify = settings.low_battery_notify;
        guard.low_battery_threshold = next_low_th;
        guard.full_battery_notify = settings.full_battery_notify;
        guard.tray_resident_mode = settings.tray_resident_mode;
        guard.taskbar_show_battery = settings.taskbar_show_battery;
        guard.taskbar_show_dpi = settings.taskbar_show_dpi;
        guard.taskbar_show_polling = settings.taskbar_show_polling;
        guard.taskbar_click_through = settings.taskbar_click_through;
        guard.osd_enabled = true;
        guard.auto_start = settings.auto_start;
        guard.auto_start_mode = next_mode;
        guard.charge_target_enabled = settings.charge_target_enabled;
        guard.charge_target_pct = next_target_pct;
        guard.update_notify_enabled = settings.update_notify_enabled;
        guard.support_desktop_notify = settings.support_desktop_notify;
        guard.telemetry_opt_in = settings.telemetry_opt_in;
        guard.startup_behavior = match settings.startup_behavior.as_str() {
            "collection" => "collection".to_string(),
            "favorite" => "favorite".to_string(),
            _ => "last_active".to_string(),
        };
        guard.collection_gray_offline = settings.collection_gray_offline;
        guard.collection_hide_offline = settings.collection_hide_offline;
        guard.collection_gallery_mode = settings.collection_gallery_mode;
        // Preserve guard.anon_id and guard.language (managed exclusively in Rust so omitting
        // them in frontend DeviceSettings never overwrites the persisted values).
        if let Some(ov) = settings.overlay {
            guard.overlay = Some(ov);
        }
        save_settings_to_disk(&state.app_data_dir, &guard);
        (
            guard.clone(),
            autostart_changed,
            low_notify_changed,
            full_notify_changed,
            target_changed,
        )
    };

    if autostart_changed {
        sync_windows_autostart(saved_settings.auto_start, &saved_settings.auto_start_mode);
    }
    crate::bms::sync_notify_threshold(saved_settings.low_battery_threshold);
    crate::bms::sync_charge_target(
        saved_settings.charge_target_enabled,
        saved_settings.charge_target_pct,
    );

    if low_notify_changed {
        if let Ok(mut notified) = state.low_battery_notified.lock() {
            *notified = false;
        }
    }
    if full_notify_changed {
        if let Ok(mut notified) = state.full_battery_notified.lock() {
            *notified = false;
        }
    }
    if target_changed {
        if let Ok(mut notified) = state.charge_target_notified.lock() {
            *notified = false;
        }
    }

    if state.has_active_monitor_target() {
        let tel_opt = state.last_telemetry.lock().ok().and_then(|t| t.clone());
        crate::tray_ui::refresh_tray_appearance(&app, &saved_settings, tel_opt.as_ref());
        if let Some(ov) = saved_settings.overlay.as_ref() {
            crate::overlay_window::sync_overlay_window(&app, ov);
        }
    }
    let _ = app.emit("settings-updated", &saved_settings);

    Ok(true)
}

#[tauri::command]
pub async fn list_monitors(app: tauri::AppHandle) -> Result<Vec<MonitorInfo>, String> {
    Ok(crate::overlay_window::list_monitors_info(&app))
}

#[tauri::command]
pub async fn set_overlay_battery_hover(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    hovered: bool,
) -> Result<(), String> {
    if let Ok(guard) = state.settings.lock() {
        if let Some(ov) = guard.overlay.as_ref() {
            crate::overlay_window::sync_overlay_window_with_hover(&app, ov, hovered);
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn set_app_language(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    lang: String,
) -> Result<(), String> {
    let normalized = if lang == "ja" { "ja" } else { "en" };
    let mut changed = false;
    let updated_settings = if let Ok(mut guard) = state.settings.lock() {
        if guard.language != normalized {
            guard.language = normalized.to_string();
            save_settings_to_disk(&state.app_data_dir, &guard);
            changed = true;
        }
        Some(guard.clone())
    } else {
        None
    };
    if let Some(updated) = updated_settings {
        let tel_opt = if !state.has_active_monitor_target() {
            None
        } else {
            state.last_telemetry.lock().ok().and_then(|t| t.clone())
        };
        crate::tray_ui::refresh_tray_appearance(&app, &updated, tel_opt.as_ref());
        if changed {
            let _ = app.emit("settings-updated", &updated);
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn check_app_update() -> Result<AppUpdateInfo, String> {
    tauri::async_runtime::spawn_blocking(crate::updater::check_github_latest_release)
        .await
        .map_err(|e| format!("Update check task failed: {e}"))
}

#[tauri::command]
pub async fn install_app_update(app: tauri::AppHandle) -> Result<bool, String> {
    let msg = tauri::async_runtime::spawn_blocking(move || crate::updater::install_update(&app))
        .await
        .map_err(|e| format!("Update install task failed: {e}"))??;
    Ok(msg != "Already up to date")
}

#[tauri::command]
pub async fn factory_reset_device(state: State<'_, AppState>) -> Result<MouseHubState, String> {
    state.mark_user_write();
    let active_kind_opt = state.active_device_kind();
    let (dev_kind, _, _) = detect_any_connected_hardware_for_active(active_kind_opt.as_deref());
    if dev_kind.is_some_and(crate::x11_protocol::is_beken_x11_device_kind) {
        if let Ok(mut xg) = state.x11_client.lock() {
            *xg = None;
        }
    } else if dev_kind.is_some_and(is_compx_or_bk_device_kind) {
        if let Ok(mut cg) = state.compx_client.lock() {
            *cg = None;
        }
    } else if dev_kind.is_some_and(|k| {
        is_direct_spec_protocol(crate::mouse_specs::get_spec_for_device(k).protocol.as_str())
    }) {
        // Direct spec-driven protocols do not keep a persistent Aurora handle.
    } else {
        let mut guard = state.client.lock().map_err(|e| e.to_string())?;
        let client = ensure_connected_for_kind(
            &mut guard,
            Some(&state.last_synced_profiles),
            active_kind_opt.as_deref(),
        )?;
        client.factory_reset()?;
        *guard = None;
    }
    if let Ok(mut synced_map) = state.last_synced_profiles.lock() {
        synced_map.clear();
    }
    if let Ok(mut synced_active) = state.last_synced_active_profile.lock() {
        *synced_active = None;
    }
    if let Ok(mut wpr) = state.wireless_polling_rates.lock() {
        wpr.clear();
        save_wireless_polling_rates_to_disk(&state.app_data_dir, &wpr);
    }
    {
        let _mlock = state.macros_lock.lock();
        save_macros_to_disk(&state.app_data_dir, &default_macros());
    }
    thread::sleep(Duration::from_millis(800));
    get_hub_state_sync(&state)
}

#[tauri::command]
pub async fn disconnect_device(state: State<'_, AppState>) -> Result<(), String> {
    state.set_user_disconnected(true);
    if let Ok(mut guard) = state.client.lock() {
        *guard = None;
    }
    if let Ok(mut guard) = state.compx_client.lock() {
        *guard = None;
    }
    if let Ok(mut guard) = state.x11_client.lock() {
        *guard = None;
    }
    if let Ok(mut synced) = state.last_synced_profiles.lock() {
        synced.clear();
    }
    if let Ok(mut synced_active) = state.last_synced_active_profile.lock() {
        *synced_active = None;
    }
    if let Ok(mut stage) = state.shared_active_stage.lock() {
        *stage = None;
    }
    crate::hid_protocol::clear_cached_aurora_kind();
    crate::compx_protocol::clear_cached_compx_kind();
    Ok(())
}

fn is_valid_external_https_url(url: &str) -> bool {
    let trimmed = url.trim();
    trimmed.starts_with("https://")
        && trimmed.len() > 8
        && !trimmed.chars().any(|c| c.is_control() || c.is_whitespace())
}

#[tauri::command]
pub async fn open_external_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !is_valid_external_https_url(trimmed) {
        return Err("Only valid https:// URLs are allowed".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        #[link(name = "shell32")]
        unsafe extern "system" {
            fn ShellExecuteW(
                hwnd: isize,
                lp_operation: *const u16,
                lp_file: *const u16,
                lp_parameters: *const u16,
                lp_directory: *const u16,
                n_show_cmd: i32,
            ) -> isize;
        }
        use std::ffi::OsStr;
        use std::os::windows::ffi::OsStrExt;
        let op: Vec<u16> = OsStr::new("open").encode_wide().chain(Some(0)).collect();
        let target: Vec<u16> = OsStr::new(trimmed).encode_wide().chain(Some(0)).collect();
        // ShellExecuteW passes URLs directly to the default browser handler, preserving `?` and `&` query strings
        // that `explorer.exe` strips or mishandles during OAuth sign-in.
        let rc = unsafe {
            ShellExecuteW(
                0,
                op.as_ptr(),
                target.as_ptr(),
                std::ptr::null(),
                std::ptr::null(),
                1,
            )
        };
        if rc <= 32 {
            return Err(format!("Failed to open browser (ShellExecuteW code {rc})"));
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = trimmed;
        Err("Unsupported platform".to_string())
    }
}

#[tauri::command]
pub async fn get_bms_usage_snapshot() -> Result<Option<crate::bms::BmsUsageSnapshot>, String> {
    Ok(crate::bms::get_bms_usage_snapshot())
}

#[tauri::command]
pub async fn log_user_label(label: String) -> Result<bool, String> {
    Ok(crate::bms::log_user_label(&label))
}

#[tauri::command]
pub async fn select_bms_log_dir(state: State<'_, AppState>) -> Result<Option<String>, String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let is_ja = state
        .settings
        .lock()
        .map(|s| s.language == "ja")
        .unwrap_or(false);

    let initial = crate::bms::current_bms_log_dir()
        .map(|p| p.to_string_lossy().replace('\'', "''"))
        .unwrap_or_default();

    let description = if is_ja {
        "BMS ログの保存先フォルダを選択してください"
    } else {
        "Select a folder to save BMS logs"
    };

    let script = format!(
        "Add-Type -AssemblyName System.Windows.Forms; \
         $d = New-Object System.Windows.Forms.FolderBrowserDialog; \
         $d.Description = '{description}'; \
         $d.ShowNewFolderButton = $true; \
         if ('{initial}' -ne '' -and (Test-Path '{initial}')) {{ $d.SelectedPath = '{initial}' }}; \
         if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {{ Write-Output $d.SelectedPath }}"
    );

    let out = tauri::async_runtime::spawn_blocking(move || {
        std::process::Command::new("powershell")
            .args(["-NoProfile", "-Sta", "-Command", &script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
    })
    .await
    .map_err(|e| {
        if is_ja {
            format!("フォルダ選択タスクに失敗しました: {e}")
        } else {
            format!("Folder picker task failed: {e}")
        }
    })?
    .map_err(|e| {
        if is_ja {
            format!("フォルダ選択の起動に失敗しました: {e}")
        } else {
            format!("Failed to launch folder picker: {e}")
        }
    })?;

    let chosen = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if chosen.is_empty() {
        return Ok(None);
    }
    let updated = crate::bms::change_bms_log_dir(std::path::PathBuf::from(chosen))?;
    Ok(Some(updated))
}

fn hide_active_overlays_for_collection(app: &tauri::AppHandle) {
    let disabled_ov = crate::models::OverlayConfig {
        enabled: false,
        ..Default::default()
    };
    crate::overlay_window::sync_overlay_window(app, &disabled_ov);
    crate::taskbar_widget::update_widget_full(crate::taskbar_widget::WidgetData {
        visible: false,
        ..Default::default()
    });
}

fn close_all_hid_clients(state: &AppState) {
    if let Ok(mut guard) = state.client.lock() {
        *guard = None;
    }
    if let Ok(mut guard) = state.compx_client.lock() {
        *guard = None;
    }
    if let Ok(mut guard) = state.x11_client.lock() {
        *guard = None;
    }
    if let Ok(mut synced) = state.last_synced_profiles.lock() {
        synced.clear();
    }
    if let Ok(mut synced_active) = state.last_synced_active_profile.lock() {
        *synced_active = None;
    }
    if let Ok(mut stage) = state.shared_active_stage.lock() {
        *stage = None;
    }
    crate::hid_protocol::clear_cached_aurora_kind();
    crate::compx_protocol::clear_cached_compx_kind();
}

/// Stage 2 background sweep: auto-registers newly plugged mice and probes battery % of
/// non-active online mice so My Mouse Collection cards stay live in real time.
pub fn poll_collection_stage2(app: &tauri::AppHandle) {
    let state = app.state::<AppState>();
    let connected = crate::collection::enumerate_all_connected_devices();
    let now = crate::collection::now_unix_secs();

    let (in_collection, probe_targets) = {
        let Ok(mut col) = state.collection.lock() else {
            return;
        };
        let changed =
            crate::collection::reconcile_connected_devices(&mut col.persisted, &connected, now);
        if changed {
            crate::collection::save_collection_to_disk(&state.app_data_dir, &col.persisted);
        }
        let in_col = col.persisted.in_collection_view;
        let active = col.persisted.active_device_kind.clone();
        let targets: Vec<&'static str> = connected
            .iter()
            .map(|d| d.device_kind)
            .filter(|k| in_col || active.as_deref() != Some(*k))
            .collect();
        (in_col, targets)
    };

    let mut probed: Vec<(&'static str, bool, u8, ConnectionMode, Option<u16>)> = Vec::new();
    for kind in probe_targets {
        if let Some((charging, pct, mode, eid)) = crate::collection::probe_background_battery(kind) {
            probed.push((kind, charging, pct, mode, eid));
        }
    }

    let snapshot = {
        let Ok(mut col) = state.collection.lock() else {
            return;
        };
        let mut persisted_changed = false;
        for (kind, charging, pct, mode, eid) in probed {
            if crate::collection::record_battery_reading(&mut col, kind, pct, charging, mode) {
                persisted_changed = true;
            }
            if let Some(e) = eid {
                if crate::collection::record_device_eid(&mut col.persisted, kind, e) {
                    persisted_changed = true;
                }
            }
        }
        if persisted_changed {
            crate::collection::save_collection_to_disk(&state.app_data_dir, &col.persisted);
        }
        crate::collection::build_snapshot(&col, &connected)
    };

    if in_collection {
        let _ = app.emit("collection-updated", &snapshot);
    }
}

#[tauri::command]
pub async fn get_collection_state(
    state: State<'_, AppState>,
) -> Result<crate::models::CollectionSnapshot, String> {
    let connected = crate::collection::enumerate_all_connected_devices();
    let now = crate::collection::now_unix_secs();
    let mut col = state.collection.lock().map_err(|e| e.to_string())?;
    let changed = crate::collection::reconcile_connected_devices(&mut col.persisted, &connected, now);
    if changed {
        crate::collection::save_collection_to_disk(&state.app_data_dir, &col.persisted);
    }
    Ok(crate::collection::build_snapshot(&col, &connected))
}

#[tauri::command]
pub async fn rescan_collection_devices(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<crate::models::CollectionSnapshot, String> {
    let connected = crate::collection::enumerate_all_connected_devices();
    let now = crate::collection::now_unix_secs();
    let snapshot = {
        let mut col = state.collection.lock().map_err(|e| e.to_string())?;
        let changed =
            crate::collection::reconcile_connected_devices(&mut col.persisted, &connected, now);
        if changed {
            crate::collection::save_collection_to_disk(&state.app_data_dir, &col.persisted);
        }
        crate::collection::build_snapshot(&col, &connected)
    };
    let _ = app.emit("collection-updated", &snapshot);
    Ok(snapshot)
}

#[derive(Debug, Clone, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SharedDongleCandidateDto {
    pub device_kind: String,
    pub display_name: String,
    pub brand: Option<String>,
    pub image_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AmbiguousDonglePromptDto {
    pub vid: u16,
    pub pid: u16,
    pub dongle_key: Option<String>,
    pub current_device_kind: Option<String>,
    pub identification_source: Option<String>,
    pub candidates: Vec<SharedDongleCandidateDto>,
}

#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DongleCorrectionPayloadDto {
    pub vid: u16,
    pub pid: u16,
    pub dongle_key: Option<String>,
    pub previous_device_kind: Option<String>,
    pub selected_device_kind: String,
    pub identification_source: Option<String>,
    pub is_correction: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DongleActionResultDto {
    pub ok: bool,
    pub snapshot: Option<crate::models::CollectionSnapshot>,
}

fn dongle_overrides_path(app_data_dir: &std::path::Path) -> std::path::PathBuf {
    app_data_dir.join("dongle_overrides.json")
}

fn normalize_dongle_key(vid: u16, pid: u16) -> String {
    format!("0x{vid:04X}:0x{pid:04X}")
}

fn load_local_dongle_overrides(
    app_data_dir: &std::path::Path,
) -> std::collections::HashMap<String, String> {
    let raw: std::collections::HashMap<String, String> =
        std::fs::read_to_string(dongle_overrides_path(app_data_dir))
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
    raw.into_iter()
        .map(|(k, v)| {
            let norm_k = parse_vid_pid_from_key(&k)
                .map(|(vid, pid)| normalize_dongle_key(vid, pid))
                .unwrap_or_else(|| k.trim().to_ascii_uppercase());
            (norm_k, v)
        })
        .collect()
}

fn save_local_dongle_override(
    app_data_dir: &std::path::Path,
    vid: u16,
    pid: u16,
    device_kind: &str,
) {
    static DONGLE_OVERRIDE_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _guard = DONGLE_OVERRIDE_LOCK.lock().ok();
    let key = normalize_dongle_key(vid, pid);
    let mut map = load_local_dongle_overrides(app_data_dir);
    map.insert(key.clone(), device_kind.to_string());
    if let Ok(json) = serde_json::to_string_pretty(&map) {
        write_text_atomic(&dongle_overrides_path(app_data_dir), &json);
    }
    crate::collection::set_dongle_override(vid, pid, device_kind);
}

fn specs_to_candidates(specs: Vec<crate::mouse_specs::MouseSpec>) -> Vec<SharedDongleCandidateDto> {
    specs
        .into_iter()
        .map(|s| SharedDongleCandidateDto {
            device_kind: s.device_kind.clone(),
            display_name: s.display_name.clone(),
            brand: s.brand.clone(),
            image_url: s.image_url.clone(),
        })
        .collect()
}

fn parse_vid_pid_from_key(dongle_key: &str) -> Option<(u16, u16)> {
    let mut parts = dongle_key.split(':');
    let v = u16::from_str_radix(parts.next()?.trim_start_matches("0x").trim_start_matches("0X"), 16).ok()?;
    let p = u16::from_str_radix(parts.next()?.trim_start_matches("0x").trim_start_matches("0X"), 16).ok()?;
    Some((v, p))
}

#[tauri::command]
pub async fn get_pending_dongle_candidates(
    state: State<'_, AppState>,
) -> Result<Option<AmbiguousDonglePromptDto>, String> {
    let connected = crate::collection::enumerate_all_connected_devices();
    let resolved_pairs: std::collections::HashSet<(u16, u16)> = connected
        .iter()
        .filter(|d| d.vid != 0 && d.pid != 0)
        .map(|d| (d.vid, d.pid))
        .collect();
    let overrides = load_local_dongle_overrides(&state.app_data_dir);
    let Ok(api) = hidapi::HidApi::new() else {
        return Ok(None);
    };
    let mut seen = std::collections::HashSet::new();
    for dev in api.device_list() {
        let path_lower = dev.path().to_string_lossy().to_ascii_lowercase();
        if matches!(dev.bus_type(), hidapi::BusType::Bluetooth)
            || path_lower.contains("bthledevice")
            || path_lower.contains("bthenum")
            || path_lower.contains("{00001812-0000-1000-8000-00805f9b34fb}")
        {
            continue;
        }
        let vid = dev.vendor_id();
        let pid = dev.product_id();
        if vid == 0 || pid == 0 || !seen.insert((vid, pid)) {
            continue;
        }
        if resolved_pairs.contains(&(vid, pid)) {
            continue;
        }
        let key = format!("0x{vid:04X}:0x{pid:04X}");
        if overrides.contains_key(&key) {
            continue;
        }
        let needs_hw_id = crate::collection::is_dedicated_enumerator_usb_device(vid, pid)
            || crate::mouse_specs::is_spec_shared_wireless_receiver(vid, pid);
        if !needs_hw_id
            && crate::mouse_specs::find_spec_for_usb_device(vid, pid, dev.product_string()).is_some()
        {
            continue;
        }
        let cands = crate::mouse_specs::list_candidates_for_usb_device(vid, pid);
        if cands.len() >= 2 {
            return Ok(Some(AmbiguousDonglePromptDto {
                vid,
                pid,
                dongle_key: Some(key),
                current_device_kind: None,
                identification_source: Some("ambiguous".to_string()),
                candidates: specs_to_candidates(cands),
            }));
        }
    }
    Ok(None)
}

#[tauri::command]
pub async fn get_shared_dongle_candidates(
    vid: Option<u16>,
    pid: Option<u16>,
    dongle_key: Option<String>,
) -> Result<Vec<SharedDongleCandidateDto>, String> {
    let (v, p) = match (vid, pid) {
        (Some(v), Some(p)) if v != 0 && p != 0 => (v, p),
        _ => dongle_key
            .as_deref()
            .and_then(parse_vid_pid_from_key)
            .unwrap_or((0, 0)),
    };
    Ok(specs_to_candidates(crate::mouse_specs::list_candidates_for_usb_device(v, p)))
}

async fn apply_dongle_selection(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    payload: DongleCorrectionPayloadDto,
    is_correction: bool,
) -> Result<DongleActionResultDto, String> {
    let dk = payload.selected_device_kind.clone();
    let (vid, pid) = if payload.vid != 0 && payload.pid != 0 {
        (payload.vid, payload.pid)
    } else {
        payload
            .dongle_key
            .as_deref()
            .and_then(parse_vid_pid_from_key)
            .unwrap_or((0, 0))
    };
    let key = if vid != 0 && pid != 0 {
        normalize_dongle_key(vid, pid)
    } else {
        payload
            .dongle_key
            .clone()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "0x0000:0x0000".to_string())
    };
    if vid != 0 && pid != 0 {
        save_local_dongle_override(&state.app_data_dir, vid, pid, &dk);
    }

    let anon_id = state
        .settings
        .lock()
        .ok()
        .map(|s| s.anon_id.clone())
        .unwrap_or_default();
    let prev_dk = payload.previous_device_kind.clone();
    if vid != 0 && pid != 0 {
        std::thread::spawn(move || {
            let payload_str = serde_json::json!({
                "dongleKey": key,
                "vid": vid,
                "pid": pid,
                "selectedDeviceKind": dk,
                "previousDeviceKind": prev_dk,
                "isCorrection": is_correction,
                "anonId": anon_id,
            })
            .to_string();
            let mut cmd = std::process::Command::new("curl.exe");
            cmd.args([
                "-sS",
                "-m",
                "6",
                "-X",
                "POST",
                "-H",
                "Content-Type: application/json",
                "-d",
                &payload_str,
                "https://mouse-deck-telemetry.dr3ko.workers.dev/api/device-id-claim",
            ]);
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                cmd.creation_flags(0x0800_0000);
            }
            let _ = cmd.output();
        });
    }

    let snapshot = select_collection_device(app, state, payload.selected_device_kind).await?;
    Ok(DongleActionResultDto {
        ok: true,
        snapshot: Some(snapshot),
    })
}

#[tauri::command]
pub async fn select_dongle_candidate(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    payload: DongleCorrectionPayloadDto,
) -> Result<DongleActionResultDto, String> {
    let is_corr = payload.is_correction;
    apply_dongle_selection(app, state, payload, is_corr).await
}

#[tauri::command]
pub async fn report_dongle_correction(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    payload: DongleCorrectionPayloadDto,
) -> Result<DongleActionResultDto, String> {
    apply_dongle_selection(app, state, payload, true).await
}

#[tauri::command]
pub async fn select_collection_device(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    device_kind: String,
) -> Result<crate::models::CollectionSnapshot, String> {
    if !crate::mouse_specs::ALL_SUPPORTED_DEVICE_KINDS.contains(&device_kind.as_str()) {
        return Err(format!("Unsupported device_kind: {device_kind}"));
    }
    state.set_user_disconnected(false);
    close_all_hid_clients(&state);

    let connected = crate::collection::enumerate_all_connected_devices();
    let now = crate::collection::now_unix_secs();
    let snapshot = {
        let mut col = state.collection.lock().map_err(|e| e.to_string())?;
        let _ = crate::collection::add_device_manually(&mut col.persisted, &device_kind, now);
        col.persisted.active_device_kind = Some(device_kind);
        col.persisted.in_collection_view = false;
        crate::collection::save_collection_to_disk(&state.app_data_dir, &col.persisted);
        crate::collection::build_snapshot(&col, &connected)
    };

    if let Ok(s) = state.settings.lock() {
        if let Some(ref ov) = s.overlay {
            crate::overlay_window::sync_overlay_window(&app, ov);
        }
    }
    let _ = app.emit("collection-updated", &snapshot);
    Ok(snapshot)
}

#[tauri::command]
pub async fn return_to_collection(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<crate::models::CollectionSnapshot, String> {
    // Keep the current mouse's HID connection, Virtual BMS, tray, and overlay alive
    // while viewing Collection until the user explicitly opens a different mouse.
    let connected = crate::collection::enumerate_all_connected_devices();
    let now = crate::collection::now_unix_secs();
    let snapshot = {
        let mut col = state.collection.lock().map_err(|e| e.to_string())?;
        let _ = crate::collection::reconcile_connected_devices(&mut col.persisted, &connected, now);
        col.persisted.in_collection_view = true;
        if col.persisted.active_device_kind.is_none() {
            hide_active_overlays_for_collection(&app);
            if let Ok(s) = state.settings.lock() {
                crate::tray_ui::refresh_tray_appearance(&app, &s, None);
            }
        }
        crate::collection::save_collection_to_disk(&state.app_data_dir, &col.persisted);
        crate::collection::build_snapshot(&col, &connected)
    };
    let _ = app.emit("collection-updated", &snapshot);
    Ok(snapshot)
}

#[tauri::command]
pub async fn set_favorite_device(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    device_kind: Option<String>,
) -> Result<crate::models::CollectionSnapshot, String> {
    let connected = crate::collection::enumerate_all_connected_devices();
    let snapshot = {
        let mut col = state.collection.lock().map_err(|e| e.to_string())?;
        crate::collection::set_favorite(&mut col.persisted, device_kind.as_deref());
        crate::collection::save_collection_to_disk(&state.app_data_dir, &col.persisted);
        crate::collection::build_snapshot(&col, &connected)
    };
    let _ = app.emit("collection-updated", &snapshot);
    Ok(snapshot)
}

#[tauri::command]
pub async fn add_collection_device(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    device_kind: String,
) -> Result<crate::models::CollectionSnapshot, String> {
    let connected = crate::collection::enumerate_all_connected_devices();
    let now = crate::collection::now_unix_secs();
    let snapshot = {
        let mut col = state.collection.lock().map_err(|e| e.to_string())?;
        crate::collection::add_device_manually(&mut col.persisted, &device_kind, now)?;
        crate::collection::save_collection_to_disk(&state.app_data_dir, &col.persisted);
        crate::collection::build_snapshot(&col, &connected)
    };
    let spec = crate::mouse_specs::get_spec_for_device(&device_kind);
    crate::image_cache::prefetch_mouse_images_bg(
        state.app_data_dir.clone(),
        vec![spec.effective_image_url()],
    );
    let _ = app.emit("collection-updated", &snapshot);
    Ok(snapshot)
}

#[tauri::command]
pub async fn remove_collection_device(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    device_kind: String,
) -> Result<crate::models::CollectionSnapshot, String> {
    let was_active = state.active_device_kind().as_deref() == Some(device_kind.as_str());
    if was_active {
        close_all_hid_clients(&state);
        hide_active_overlays_for_collection(&app);
    }
    let connected = crate::collection::enumerate_all_connected_devices();
    let snapshot = {
        let mut col = state.collection.lock().map_err(|e| e.to_string())?;
        crate::collection::remove_device(&mut col.persisted, &device_kind);
        crate::collection::save_collection_to_disk(&state.app_data_dir, &col.persisted);
        crate::collection::build_snapshot(&col, &connected)
    };
    let _ = app.emit("collection-updated", &snapshot);
    Ok(snapshot)
}

#[tauri::command]
pub async fn save_png_image(
    state: State<'_, AppState>,
    default_filename: String,
    png_bytes: Vec<u8>,
) -> Result<Option<String>, String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const PNG_MAGIC: &[u8; 8] = b"\x89PNG\r\n\x1a\n";

    if png_bytes.len() < 8 || &png_bytes[..8] != PNG_MAGIC {
        return Err("Invalid PNG image data".to_string());
    }
    if png_bytes.len() > 32 * 1024 * 1024 {
        return Err("PNG image exceeds 32MB size limit".to_string());
    }

    let safe_name: String = default_filename
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_' || *c == '.')
        .collect();
    let safe_name = if safe_name.is_empty() {
        "mouse-deck-collection.png".to_string()
    } else if safe_name.to_ascii_lowercase().ends_with(".png") {
        safe_name
    } else {
        format!("{safe_name}.png")
    };

    let is_ja = state
        .settings
        .lock()
        .map(|s| s.language == "ja")
        .unwrap_or(false);
    let title = if is_ja {
        "コレクション画像を保存"
    } else {
        "Save collection image"
    };

    let script = format!(
        "Add-Type -AssemblyName System.Windows.Forms; \
         $d = New-Object System.Windows.Forms.SaveFileDialog; \
         $d.Title = '{title}'; \
         $d.Filter = 'PNG Image (*.png)|*.png'; \
         $d.DefaultExt = 'png'; \
         $d.AddExtension = $true; \
         $d.OverwritePrompt = $true; \
         $d.FileName = '{safe_name}'; \
         $pic = [Environment]::GetFolderPath('MyPictures'); \
         if ($pic -and (Test-Path $pic)) {{ $d.InitialDirectory = $pic }}; \
         if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {{ Write-Output $d.FileName }}"
    );

    let out = tauri::async_runtime::spawn_blocking(move || {
        std::process::Command::new("powershell")
            .args(["-NoProfile", "-Sta", "-Command", &script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
    })
    .await
    .map_err(|e| format!("Save dialog task failed: {e}"))?
    .map_err(|e| format!("Failed to launch save dialog: {e}"))?;

    let chosen = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if chosen.is_empty() {
        return Ok(None);
    }

    std::fs::write(&chosen, &png_bytes)
        .map_err(|e| format!("Failed to write PNG file: {e}"))?;

    Ok(Some(chosen))
}

#[tauri::command]
pub async fn pick_collection_device_image(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    device_kind: String,
) -> Result<Option<crate::models::CollectionSnapshot>, String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let is_ja = state
        .settings
        .lock()
        .map(|s| s.language == "ja")
        .unwrap_or(false);
    let title = if is_ja {
        "マウスの画像を選択してください"
    } else {
        "Select a custom mouse image"
    };
    let script = format!(
        "Add-Type -AssemblyName System.Windows.Forms; \
         $d = New-Object System.Windows.Forms.OpenFileDialog; \
         $d.Title = '{title}'; \
         $d.Filter = 'Image Files (*.png;*.jpg;*.jpeg;*.webp)|*.png;*.jpg;*.jpeg;*.webp'; \
         if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {{ Write-Output $d.FileName }}"
    );

    let out = tauri::async_runtime::spawn_blocking(move || {
        std::process::Command::new("powershell")
            .args(["-NoProfile", "-Sta", "-Command", &script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
    })
    .await
    .map_err(|e| format!("Image picker task failed: {e}"))?
    .map_err(|e| format!("Failed to launch image picker: {e}"))?;

    let chosen = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if chosen.is_empty() {
        return Ok(None);
    }

    let copied_path = crate::collection::copy_custom_image(
        &state.app_data_dir,
        &device_kind,
        std::path::Path::new(&chosen),
    )?;
    let connected = crate::collection::enumerate_all_connected_devices();
    let snapshot = {
        let mut col = state.collection.lock().map_err(|e| e.to_string())?;
        if let Some(entry) = col
            .persisted
            .devices
            .iter_mut()
            .find(|d| d.device_kind == device_kind)
        {
            entry.custom_image_path = Some(copied_path);
        }
        crate::collection::save_collection_to_disk(&state.app_data_dir, &col.persisted);
        crate::collection::build_snapshot(&col, &connected)
    };
    let _ = app.emit("collection-updated", &snapshot);
    Ok(Some(snapshot))
}

#[tauri::command]
pub async fn scan_unregistered_devices(
    state: State<'_, AppState>,
) -> Result<Vec<crate::models::DetectedUnregisteredDevice>, String> {
    let connected = crate::collection::enumerate_all_connected_devices();
    let registered_kinds: Vec<String> = {
        let col = state.collection.lock().map_err(|e| e.to_string())?;
        col.persisted
            .devices
            .iter()
            .map(|d| d.device_kind.clone())
            .collect()
    };

    let mut out = Vec::new();
    for dev in connected {
        if registered_kinds.iter().any(|k| k == dev.device_kind) {
            continue;
        }
        let spec = crate::mouse_specs::get_spec_for_device(dev.device_kind);
        let eid = if !dev.bluetooth_connected && spec.protocol == "aurora" {
            crate::collection::probe_background_battery(dev.device_kind).and_then(|(_, _, _, e)| e)
        } else {
            None
        };
        let edition_label = spec.edition_label_for_eid(eid).map(|s| s.to_string());
        let display_name = spec.format_full_display_name(edition_label.as_deref());
        let image_url = crate::collection::resolve_edition_image_url(&spec, eid);
        let connection_mode = if dev.wired_connected {
            ConnectionMode::Wired
        } else if dev.dongle_connected {
            ConnectionMode::Wireless24G
        } else {
            ConnectionMode::Bluetooth
        };
        out.push(crate::models::DetectedUnregisteredDevice {
            device_kind: dev.device_kind.to_string(),
            display_name,
            brand: spec.brand_name().to_string(),
            eid,
            edition_label,
            image_url,
            connection_mode,
            dongle_connected: dev.dongle_connected,
            wired_connected: dev.wired_connected,
            bluetooth_connected: dev.bluetooth_connected,
            spec,
        });
    }
    Ok(out)
}

#[tauri::command]
pub async fn register_detected_device(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    device_kind: String,
    eid: Option<u16>,
    preset_image_url: Option<String>,
    preset_label: Option<String>,
) -> Result<crate::models::CollectionSnapshot, String> {
    let connected = crate::collection::enumerate_all_connected_devices();
    let now = crate::collection::now_unix_secs();
    let snapshot = {
        let mut col = state.collection.lock().map_err(|e| e.to_string())?;
        let _ = crate::collection::add_device_manually(&mut col.persisted, &device_kind, now)?;
        if let Some(eid_val) = eid {
            let _ = crate::collection::record_device_eid(&mut col.persisted, &device_kind, eid_val);
        }
        if preset_image_url.is_some() || preset_label.is_some() {
            let _ = crate::collection::set_preset_image_url(
                &mut col.persisted,
                &device_kind,
                eid,
                preset_image_url,
                preset_label,
            )?;
        }
        if let Some(entry) = col
            .persisted
            .devices
            .iter_mut()
            .find(|d| d.device_kind == device_kind && (eid.is_none() || d.eid == eid))
        {
            entry.last_connected_at = Some(now);
            if let Some(dev) = connected.iter().find(|c| c.device_kind == device_kind) {
                entry.last_connection_mode = Some(if dev.wired_connected {
                    ConnectionMode::Wired
                } else if dev.dongle_connected {
                    ConnectionMode::Wireless24G
                } else {
                    ConnectionMode::Bluetooth
                });
            }
        }
        crate::collection::save_collection_to_disk(&state.app_data_dir, &col.persisted);
        crate::collection::build_snapshot(&col, &connected)
    };
    let _ = app.emit("collection-updated", &snapshot);
    Ok(snapshot)
}

#[tauri::command]
pub fn is_dev_build() -> bool {
    cfg!(debug_assertions)
}

#[tauri::command]
pub fn set_account_session_token(
    state: State<'_, AppState>,
    token: Option<String>,
) -> Result<(), String> {
    let cleaned = token
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && s.len() <= 512);
    crate::account_notify::save_session_token(&state.app_data_dir, cleaned.as_deref());
    if let Ok(mut guard) = state.account_session_token.lock() {
        *guard = cleaned;
    }
    Ok(())
}

fn apply_sync_account_user_id(settings: &mut DeviceSettings, user_id: &str) -> Result<Option<String>, String> {
    let clean = user_id.trim();
    if clean.len() < 3 || clean.len() > 32 || !clean.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return Err("invalid_user_id".to_string());
    }
    let old = settings.anon_id.trim().to_string();
    let prev_to_return = if !old.is_empty() && old != clean {
        settings.previous_anon_id = Some(old.clone());
        Some(old)
    } else {
        None
    };
    settings.anon_id = clean.to_string();
    settings.anon_id_custom = true;
    Ok(prev_to_return)
}

fn apply_rotate_logged_out_anon_id(settings: &mut DeviceSettings) -> String {
    let prev = settings.anon_id.trim().to_string();
    let mut next = crate::models::generate_random_anon_id();
    let mut guard_iter = 0;
    while next == prev && guard_iter < 5 {
        next = crate::models::generate_random_anon_id();
        guard_iter += 1;
    }
    settings.anon_id = next.clone();
    settings.anon_id_custom = true;
    settings.previous_anon_id = None;
    next
}

#[tauri::command]
pub fn sync_account_user_id(
    state: State<'_, AppState>,
    user_id: String,
) -> Result<Option<String>, String> {
    let mut guard = state.settings.lock().map_err(|_| "settings lock poisoned".to_string())?;
    let prev = apply_sync_account_user_id(&mut guard, &user_id)?;
    save_settings_to_disk(&state.app_data_dir, &guard);
    Ok(prev)
}

#[tauri::command]
pub fn rotate_logged_out_anon_id(
    state: State<'_, AppState>,
) -> Result<String, String> {
    let mut guard = state.settings.lock().map_err(|_| "settings lock poisoned".to_string())?;
    let next = apply_rotate_logged_out_anon_id(&mut guard);
    save_settings_to_disk(&state.app_data_dir, &guard);
    Ok(next)
}

#[tauri::command]
pub fn get_anon_id(state: State<'_, AppState>) -> String {
    state
        .settings
        .lock()
        .map(|g| g.anon_id.clone())
        .unwrap_or_default()
}

#[tauri::command]
pub fn set_taskbar_unread_badge(app: tauri::AppHandle, count: u32) {
    crate::taskbar_badge::set_taskbar_unread_badge(&app, count);
}

#[tauri::command]
pub async fn dev_add_models_to_collection(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    device_kinds: Vec<String>,
) -> Result<crate::models::CollectionSnapshot, String> {
    #[cfg(not(debug_assertions))]
    {
        let _ = (app, state, device_kinds);
        return Err("Developer mode is disabled in release builds".to_string());
    }
    #[cfg(debug_assertions)]
    {
        let connected = crate::collection::enumerate_all_connected_devices();
        let now = crate::collection::now_unix_secs();
        let snapshot = {
            let mut col = state.collection.lock().map_err(|e| e.to_string())?;
            for kind in &device_kinds {
                let trimmed = kind.trim();
                if !trimmed.is_empty() {
                    let _ = crate::collection::add_device_manually(&mut col.persisted, trimmed, now);
                }
            }
            crate::collection::save_collection_to_disk(&state.app_data_dir, &col.persisted);
            crate::collection::build_snapshot(&col, &connected)
        };
        let _ = app.emit("collection-updated", &snapshot);
        Ok(snapshot)
    }
}

#[tauri::command]
pub async fn dev_add_all_models_to_collection(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<crate::models::CollectionSnapshot, String> {
    #[cfg(not(debug_assertions))]
    {
        let _ = (app, state);
        return Err("Developer mode is disabled in release builds".to_string());
    }
    #[cfg(debug_assertions)]
    {
        let connected = crate::collection::enumerate_all_connected_devices();
        let now = crate::collection::now_unix_secs();
        let snapshot = {
            let mut col = state.collection.lock().map_err(|e| e.to_string())?;
            for kind in crate::mouse_specs::ALL_SUPPORTED_DEVICE_KINDS {
                let _ = crate::collection::add_device_manually(&mut col.persisted, kind, now);
            }
            crate::collection::save_collection_to_disk(&state.app_data_dir, &col.persisted);
            crate::collection::build_snapshot(&col, &connected)
        };
        let _ = app.emit("collection-updated", &snapshot);
        Ok(snapshot)
    }
}

#[tauri::command]
pub async fn dev_reset_collection(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<crate::models::CollectionSnapshot, String> {
    #[cfg(not(debug_assertions))]
    {
        let _ = (app, state);
        return Err("Developer mode is disabled in release builds".to_string());
    }
    #[cfg(debug_assertions)]
    {
        let connected = crate::collection::enumerate_all_connected_devices();
        let snapshot = {
            let mut col = state.collection.lock().map_err(|e| e.to_string())?;
            col.persisted.devices.clear();
            col.persisted.active_device_kind = None;
            col.persisted.in_collection_view = true;
            crate::collection::save_collection_to_disk(&state.app_data_dir, &col.persisted);
            crate::collection::build_snapshot(&col, &connected)
        };
        let _ = app.emit("collection-updated", &snapshot);
        Ok(snapshot)
    }
}

#[tauri::command]
pub async fn get_device_spec(
    state: State<'_, AppState>,
    device_kind: Option<String>,
) -> Result<crate::mouse_specs::MouseSpec, String> {
    let resolved_kind = device_kind
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| state.active_device_kind())
        .ok_or_else(|| "No active device selected.".to_string())?;
    Ok(crate::mouse_specs::get_spec_for_device(&resolved_kind))
}

#[tauri::command]
pub async fn set_collection_device_preset_image(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    device_kind: String,
    eid: Option<u16>,
    preset_image_url: Option<String>,
    preset_label: Option<String>,
) -> Result<crate::models::CollectionSnapshot, String> {
    let connected = crate::collection::enumerate_all_connected_devices();
    let prefetch_url = preset_image_url.clone();
    let snapshot = {
        let mut col = state.collection.lock().map_err(|e| e.to_string())?;
        let changed = crate::collection::set_preset_image_url(
            &mut col.persisted,
            &device_kind,
            eid,
            preset_image_url,
            preset_label,
        )?;
        if changed {
            crate::collection::save_collection_to_disk(&state.app_data_dir, &col.persisted);
        }
        crate::collection::build_snapshot(&col, &connected)
    };
    if let Some(url) = prefetch_url {
        crate::image_cache::prefetch_mouse_images_bg(state.app_data_dir.clone(), vec![url]);
    }
    let _ = app.emit("collection-updated", &snapshot);
    Ok(snapshot)
}

#[tauri::command]
pub async fn clear_collection_device_image(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    device_kind: String,
) -> Result<crate::models::CollectionSnapshot, String> {
    let connected = crate::collection::enumerate_all_connected_devices();
    let snapshot = {
        let mut col = state.collection.lock().map_err(|e| e.to_string())?;
        if let Some(entry) = col
            .persisted
            .devices
            .iter_mut()
            .find(|d| d.device_kind == device_kind)
        {
            if let Some(old_path) = entry.custom_image_path.take() {
                let _ = fs::remove_file(old_path);
            }
            entry.preset_image_url = None;
            entry.preset_label = None;
            let spec = crate::mouse_specs::get_spec_for_device(&entry.device_kind);
            entry.display_name = spec.resolve_display_name(entry.eid, None);
        }
        crate::collection::save_collection_to_disk(&state.app_data_dir, &col.persisted);
        crate::collection::build_snapshot(&col, &connected)
    };
    let _ = app.emit("collection-updated", &snapshot);
    Ok(snapshot)
}

#[tauri::command]
pub fn get_hid_diagnostic_snapshot() -> crate::hid_diagnostics::HidDiagnosticSnapshot {
    crate::hid_diagnostics::collect_anonymous_hid_snapshot()
}

const UNINSTALL_BMS_LOG_DIR_CONFIG: &str = "bms_log_dir.txt";
const UNINSTALL_BMS_MARKER_FILE: &str = "フォルダ追従用マーカー（消さないで）.txt";
const UNINSTALL_BMS_LEGACY_MARKER_FILE: &str = ".mayadeck_log_dir";
const UNINSTALL_BMS_LOG_SUBDIRS: &[&str] = &["battery_logs", "charge_logs", "charge_snapshots"];
const UNINSTALL_BMS_LOG_PATTERNS: &[&str] = &["bms_events*.csv", "bms_ticks*.csv*"];
const UNINSTALL_BMS_APP_DATA_FILES: &[&str] = &["bms_log_dir.txt"];
const UNINSTALL_BMS_APP_DATA_PATTERNS: &[&str] = &[
    "bms_state*.json",
    "charge_eta*.json",
    "daily_usage*.json",
];
const UNINSTALL_SETTINGS_APP_DATA_FILES: &[&str] = &[
    "settings.json",
    "collection.json",
    "macros.json",
    "wireless_polling_rates.json",
    "bottom_dpi_overrides.json",
    "dongle_overrides.json",
    "mouse-deck-toast-icon.png",
];
const UNINSTALL_SETTINGS_APP_DATA_DIRS: &[&str] = &["custom_images"];
const UNINSTALL_APP_IDENTIFIER: &str = "com.lamzu.maya.hub";

#[derive(Debug, Clone, PartialEq, Eq)]
struct UninstallPlan {
    pid: u32,
    app_data_dir: Option<PathBuf>,
    log_dir: Option<PathBuf>,
    local_app_data_dir: Option<PathBuf>,
    exe_path: Option<PathBuf>,
    shortcut_exe_path: Option<PathBuf>,
    aumid_key: Option<String>,
    remove_settings: bool,
    remove_battery_logs: bool,
}

#[cfg(test)]
fn is_mouse_deck_target_exe_name(leaf_name: &str) -> bool {
    let lower = leaf_name.trim().to_ascii_lowercase();
    if !lower.ends_with(".exe") {
        return false;
    }
    lower == "lamzu-maya-hub.exe"
        || lower == "lamzu_maya_hub.exe"
        || lower.starts_with("mouse-deck-")
        || lower.starts_with("mouse deck")
}

fn is_mouse_deck_shortcut_file_name(lnk_leaf: &str) -> bool {
    let lower = lnk_leaf.trim().to_ascii_lowercase();
    if !lower.ends_with(".lnk") {
        return false;
    }
    lower == "mouse deck.lnk"
        || lower.starts_with("mouse deck (")
        || lower == "lamzu-maya-hub.lnk"
        || lower == "lamzu_maya_hub.lnk"
        || lower.starts_with("mouse-deck-")
}

fn decode_ascii_lowercase(bytes: &[u8]) -> String {
    bytes
        .iter()
        .map(|&b| {
            if b.is_ascii() {
                (b as char).to_ascii_lowercase()
            } else {
                ' '
            }
        })
        .collect()
}

fn decode_utf16le_lowercase(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() / 2);
    for chunk in bytes.chunks_exact(2) {
        let code = u16::from_le_bytes([chunk[0], chunk[1]]);
        if (0x20..=0x7E).contains(&code) {
            out.push((code as u8 as char).to_ascii_lowercase());
        } else {
            out.push(' ');
        }
    }
    out
}

fn lnk_text_references_mouse_deck(text: &str, current_exe_norm: Option<&str>) -> bool {
    if text.contains(UNINSTALL_APP_IDENTIFIER)
        || text.contains("lamzu-maya-hub.exe")
        || text.contains("lamzu_maya_hub.exe")
    {
        return true;
    }
    if let Some(pos) = text.find("mouse-deck-") {
        let tail = &text[pos..];
        let end = tail
            .find(|c: char| matches!(c, '\0' | '"' | '\'' | '<' | '>' | '?' | '*' | '|' | '\r' | '\n'))
            .unwrap_or(tail.len());
        if tail[..end].contains(".exe") {
            return true;
        }
    }
    if let Some(exe_norm) = current_exe_norm
        && !exe_norm.is_empty()
        && text.contains(exe_norm)
    {
        return true;
    }
    false
}

fn lnk_bytes_reference_mouse_deck(bytes: &[u8], current_exe: Option<&std::path::Path>) -> bool {
    let current_exe_norm = current_exe
        .map(normalize_windows_path_for_compare)
        .filter(|s| !s.is_empty());
    let norm_ref = current_exe_norm.as_deref();
    let ascii = decode_ascii_lowercase(bytes);
    if lnk_text_references_mouse_deck(&ascii, norm_ref) {
        return true;
    }
    let utf16_even = decode_utf16le_lowercase(bytes);
    if lnk_text_references_mouse_deck(&utf16_even, norm_ref) {
        return true;
    }
    if bytes.len() >= 3 {
        let utf16_odd = decode_utf16le_lowercase(&bytes[1..]);
        if lnk_text_references_mouse_deck(&utf16_odd, norm_ref) {
            return true;
        }
    }
    false
}

fn is_mouse_deck_lnk_candidate(
    lnk_path: &std::path::Path,
    lnk_bytes: Option<&[u8]>,
    current_exe: Option<&std::path::Path>,
) -> bool {
    if lnk_path
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(is_mouse_deck_shortcut_file_name)
    {
        return true;
    }
    lnk_bytes.is_some_and(|bytes| lnk_bytes_reference_mouse_deck(bytes, current_exe))
}

#[cfg(windows)]
fn unpin_mouse_deck_shortcuts_native(
    app_data_root: Option<&std::path::Path>,
    current_exe: Option<&std::path::Path>,
) {
    use std::ffi::c_void;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr::{null, null_mut};

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct ComGuid {
        data1: u32,
        data2: u16,
        data3: u16,
        data4: [u8; 8],
    }

    #[repr(C)]
    struct IPinnedList3 {
        vtbl: *const IPinnedList3Vtbl,
    }

    #[repr(C)]
    struct IPinnedList3Vtbl {
        _query_interface: *const c_void,
        _add_ref: *const c_void,
        release: unsafe extern "system" fn(this: *mut IPinnedList3) -> u32,
        _other: [*const c_void; 13],
        modify: unsafe extern "system" fn(
            this: *mut IPinnedList3,
            pidl_unpin: *const c_void,
            pidl_pin: *const c_void,
            caller: i32,
        ) -> i32,
    }

    #[link(name = "ole32")]
    unsafe extern "system" {
        fn CoInitializeEx(pv_reserved: *mut c_void, dw_co_init: u32) -> i32;
        fn CoUninitialize();
        fn CoCreateInstance(
            rclsid: *const ComGuid,
            p_unk_outer: *mut c_void,
            dw_cls_context: u32,
            riid: *const ComGuid,
            ppv: *mut *mut c_void,
        ) -> i32;
        fn CoTaskMemFree(pv: *mut c_void);
    }

    #[link(name = "shell32")]
    unsafe extern "system" {
        fn SHParseDisplayName(
            psz_name: *const u16,
            pbc: *mut c_void,
            ppidl: *mut *mut c_void,
            sfgao_in: u32,
            psfgao_out: *mut u32,
        ) -> i32;
        fn SHChangeNotify(
            w_event_id: i32,
            u_flags: u32,
            dw_item1: *const c_void,
            dw_item2: *const c_void,
        );
    }

    const CLSID_TASKBAND_PIN: ComGuid = ComGuid {
        data1: 0x90aa_3a4e,
        data2: 0x1cba,
        data3: 0x4233,
        data4: [0xb8, 0xbb, 0x53, 0x57, 0x73, 0xd4, 0x84, 0x49],
    };
    const IID_IPINNED_LIST3: ComGuid = ComGuid {
        data1: 0x0dd7_9ae2,
        data2: 0xd156,
        data3: 0x45d4,
        data4: [0x9e, 0xeb, 0x3b, 0x54, 0x97, 0x69, 0xe9, 0x40],
    };
    const COINIT_APARTMENTTHREADED: u32 = 0x2;
    const CLSCTX_INPROC_SERVER: u32 = 0x1;
    const PLMC_EXPLORER: i32 = 4;
    const SHCNE_ASSOCCHANGED: i32 = 0x0800_0000;

    let mut targets: Vec<PathBuf> = Vec::new();
    if let Some(root) = app_data_root {
        for rel in [
            r"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar",
            r"Microsoft\Internet Explorer\Quick Launch\User Pinned\StartMenu",
        ] {
            let dir = root.join(rel);
            let Ok(entries) = fs::read_dir(&dir) else {
                continue;
            };
            for entry in entries.flatten() {
                let path = entry.path();
                let is_lnk = path
                    .extension()
                    .and_then(|e| e.to_str())
                    .is_some_and(|e| e.eq_ignore_ascii_case("lnk"));
                if !is_lnk {
                    continue;
                }
                let bytes = fs::read(&path).ok();
                if is_mouse_deck_lnk_candidate(&path, bytes.as_deref(), current_exe) {
                    targets.push(path);
                }
            }
        }
    }

    let mut touched_any = false;
    unsafe {
        let co_hr = CoInitializeEx(null_mut(), COINIT_APARTMENTTHREADED);
        let should_uninit = co_hr == 0 || co_hr == 1;

        let mut raw_list: *mut c_void = null_mut();
        let list_hr = CoCreateInstance(
            &CLSID_TASKBAND_PIN,
            null_mut(),
            CLSCTX_INPROC_SERVER,
            &IID_IPINNED_LIST3,
            &mut raw_list,
        );
        let pinned_list: *mut IPinnedList3 = if list_hr >= 0 && !raw_list.is_null() {
            raw_list as *mut IPinnedList3
        } else {
            null_mut()
        };

        let unpin_path = |path: &std::path::Path| -> bool {
            if pinned_list.is_null() {
                return false;
            }
            let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
            let mut pidl: *mut c_void = null_mut();
            let parse_hr = SHParseDisplayName(wide.as_ptr(), null_mut(), &mut pidl, 0, null_mut());
            if parse_hr < 0 || pidl.is_null() {
                return false;
            }
            let modify_fn = (*(*pinned_list).vtbl).modify;
            let mut hr = modify_fn(pinned_list, pidl, null(), PLMC_EXPLORER);
            if hr < 0 {
                hr = modify_fn(pinned_list, pidl, null(), i32::MAX);
            }
            CoTaskMemFree(pidl);
            hr >= 0
        };

        for lnk in &targets {
            if unpin_path(lnk) {
                touched_any = true;
            }
            if fs::remove_file(lnk).is_ok() {
                touched_any = true;
            }
        }

        if let Some(exe) = current_exe {
            if unpin_path(exe) {
                touched_any = true;
            }
        }

        if !pinned_list.is_null() {
            let release_fn = (*(*pinned_list).vtbl).release;
            release_fn(pinned_list);
        }

        if touched_any {
            SHChangeNotify(SHCNE_ASSOCCHANGED, 0, null(), null());
        }

        if should_uninit {
            CoUninitialize();
        }
    }
}

fn normalize_windows_path_for_compare(path: &std::path::Path) -> String {
    let raw = path.to_string_lossy().replace('/', "\\");
    let stripped = raw.trim().trim_end_matches('\\');
    stripped.to_ascii_lowercase()
}

fn has_parent_dir_component(path: &std::path::Path) -> bool {
    path.components()
        .any(|c| matches!(c, std::path::Component::ParentDir))
}

fn normal_component_count(path: &std::path::Path) -> usize {
    path.components()
        .filter(|c| matches!(c, std::path::Component::Normal(_)))
        .count()
}

fn is_windows_system_or_root_path(
    path: &std::path::Path,
    user_profile: Option<&std::path::Path>,
    app_data_root: Option<&std::path::Path>,
    local_app_data_root: Option<&std::path::Path>,
) -> bool {
    if !path.is_absolute() || has_parent_dir_component(path) {
        return true;
    }
    if normal_component_count(path) == 0 {
        return true;
    }
    let norm = normalize_windows_path_for_compare(path);
    if norm.is_empty() || (norm.len() == 2 && norm.ends_with(':')) {
        return true;
    }

    // Refuse Windows system roots and top-level Program Files / Users directories.
    let system_roots = [
        r"c:\windows",
        r"c:\program files",
        r"c:\program files (x86)",
        r"c:\programdata",
        r"c:\users",
    ];
    for root in system_roots {
        if norm == root {
            return true;
        }
    }
    if norm.starts_with(r"c:\windows\") {
        return true;
    }
    if let Ok(sys_root) = std::env::var("SystemRoot") {
        let sys_norm = normalize_windows_path_for_compare(std::path::Path::new(&sys_root));
        if !sys_norm.is_empty()
            && (norm == sys_norm || norm.starts_with(&format!("{sys_norm}\\")))
        {
            return true;
        }
    }

    if let Some(root) = app_data_root {
        let root_norm = normalize_windows_path_for_compare(root);
        if !root_norm.is_empty() && norm == root_norm {
            return true;
        }
    }
    if let Some(root) = local_app_data_root {
        let root_norm = normalize_windows_path_for_compare(root);
        if !root_norm.is_empty() && norm == root_norm {
            return true;
        }
    }
    if let Some(profile) = user_profile {
        let prof_norm = normalize_windows_path_for_compare(profile);
        if !prof_norm.is_empty() {
            if norm == prof_norm {
                return true;
            }
            for protected_sub in [
                "desktop",
                "documents",
                "downloads",
                "pictures",
                "videos",
                "music",
                "onedrive",
            ] {
                if norm == format!("{prof_norm}\\{protected_sub}") {
                    return true;
                }
            }
        }
    }
    false
}

fn is_safe_cleanup_dir(
    path: &std::path::Path,
    user_profile: Option<&std::path::Path>,
    app_data_root: Option<&std::path::Path>,
    local_app_data_root: Option<&std::path::Path>,
) -> bool {
    !is_windows_system_or_root_path(path, user_profile, app_data_root, local_app_data_root)
}

fn is_safe_local_app_data_dir(
    path: &std::path::Path,
    user_profile: Option<&std::path::Path>,
    app_data_root: Option<&std::path::Path>,
    local_app_data_root: Option<&std::path::Path>,
) -> bool {
    if is_windows_system_or_root_path(path, user_profile, app_data_root, local_app_data_root) {
        return false;
    }
    if normal_component_count(path) < 2 {
        return false;
    }
    path.file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|n| n.eq_ignore_ascii_case(UNINSTALL_APP_IDENTIFIER))
}

fn should_delete_exe(exe_path: &std::path::Path, is_debug_build: bool) -> bool {
    if is_debug_build {
        return false;
    }
    if !exe_path.is_absolute() || has_parent_dir_component(exe_path) {
        return false;
    }
    let is_exe = exe_path
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("exe"));
    if !is_exe {
        return false;
    }
    let norm = normalize_windows_path_for_compare(exe_path);
    if norm.starts_with(r"c:\windows\") {
        return false;
    }
    if let Ok(sys_root) = std::env::var("SystemRoot") {
        let sys_norm = normalize_windows_path_for_compare(std::path::Path::new(&sys_root));
        if !sys_norm.is_empty() && norm.starts_with(&format!("{sys_norm}\\")) {
            return false;
        }
    }
    for ancestor in exe_path.ancestors().skip(1) {
        if ancestor.join("Cargo.toml").exists() {
            return false;
        }
    }
    true
}

fn resolve_uninstall_log_dir(app_data_dir: &std::path::Path) -> PathBuf {
    let cfg_path = app_data_dir.join(UNINSTALL_BMS_LOG_DIR_CONFIG);
    if let Ok(raw) = fs::read_to_string(&cfg_path) {
        let trimmed = raw.trim_start_matches('\u{FEFF}').trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    app_data_dir.join("MOUSE_DECK_Logs")
}

#[allow(clippy::too_many_arguments)]
fn build_uninstall_plan(
    pid: u32,
    app_data_dir: &std::path::Path,
    configured_log_dir: &std::path::Path,
    local_app_data_root: Option<&std::path::Path>,
    app_data_root: Option<&std::path::Path>,
    user_profile: Option<&std::path::Path>,
    exe_path: Option<&std::path::Path>,
    is_debug_build: bool,
    remove_settings: bool,
    remove_battery_logs: bool,
) -> UninstallPlan {
    let safe_app_data_dir =
        is_safe_cleanup_dir(app_data_dir, user_profile, app_data_root, local_app_data_root)
            .then(|| app_data_dir.to_path_buf());

    let safe_log_dir = if remove_battery_logs
        && is_safe_cleanup_dir(
            configured_log_dir,
            user_profile,
            app_data_root,
            local_app_data_root,
        ) {
        Some(configured_log_dir.to_path_buf())
    } else {
        None
    };

    let safe_local_dir = if remove_settings {
        local_app_data_root
            .map(|root| root.join(UNINSTALL_APP_IDENTIFIER))
            .filter(|dir| {
                is_safe_local_app_data_dir(dir, user_profile, app_data_root, local_app_data_root)
            })
    } else {
        None
    };

    let safe_exe_path = exe_path
        .filter(|p| should_delete_exe(p, is_debug_build))
        .map(|p| p.to_path_buf());
    let shortcut_exe_path = exe_path.map(|p| p.to_path_buf());

    let aumid_key = if remove_settings {
        #[cfg(windows)]
        {
            Some(format!(
                r"HKCU\Software\Classes\AppUserModelId\{}",
                crate::APP_AUMID
            ))
        }
        #[cfg(not(windows))]
        {
            Some(format!(
                r"HKCU\Software\Classes\AppUserModelId\{}",
                UNINSTALL_APP_IDENTIFIER
            ))
        }
    } else {
        None
    };

    UninstallPlan {
        pid,
        app_data_dir: safe_app_data_dir,
        log_dir: safe_log_dir,
        local_app_data_dir: safe_local_dir,
        exe_path: safe_exe_path,
        shortcut_exe_path,
        aumid_key,
        remove_settings,
        remove_battery_logs,
    }
}

#[cfg(windows)]
const UNINSTALL_PS_SCRIPT: &str = r#"
$ErrorActionPreference = 'SilentlyContinue'
$pidToWait = 0
if ([int]::TryParse($env:MD_UNINSTALL_PID, [ref]$pidToWait) -and $pidToWait -gt 0) {
  Wait-Process -Id $pidToWait -Timeout 15 -ErrorAction SilentlyContinue
  $stillRunning = Get-Process -Id $pidToWait -ErrorAction SilentlyContinue
  if ($null -ne $stillRunning) {
    Stop-Process -Id $pidToWait -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 300
  }
}
Start-Sleep -Milliseconds 400

function Remove-IfEmpty([string]$dir) {
  if ([string]::IsNullOrWhiteSpace($dir)) { return }
  if (Test-Path -LiteralPath $dir -PathType Container) {
    $items = @(Get-ChildItem -LiteralPath $dir -Force -ErrorAction SilentlyContinue)
    if ($items.Count -eq 0) {
      Remove-Item -LiteralPath $dir -Force -ErrorAction SilentlyContinue
    }
  }
}

function Remove-ChildDirSafely([string]$parent, [string]$childName) {
  if ([string]::IsNullOrWhiteSpace($parent) -or [string]::IsNullOrWhiteSpace($childName)) { return }
  $childPath = Join-Path -Path $parent -ChildPath $childName
  if (Test-Path -LiteralPath $childPath -PathType Container) {
    $item = Get-Item -LiteralPath $childPath -Force -ErrorAction SilentlyContinue
    if ($null -ne $item -and -not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
      Remove-Item -LiteralPath $childPath -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
}

function Remove-MatchingFiles([string]$dir, [string[]]$patterns, [string[]]$exactNames) {
  if ([string]::IsNullOrWhiteSpace($dir) -or -not (Test-Path -LiteralPath $dir -PathType Container)) { return }
  foreach ($name in $exactNames) {
    if ([string]::IsNullOrWhiteSpace($name)) { continue }
    $p = Join-Path -Path $dir -ChildPath $name
    if (Test-Path -LiteralPath $p -PathType Leaf) {
      Remove-Item -LiteralPath $p -Force -ErrorAction SilentlyContinue
    }
  }
  if ($patterns.Count -gt 0) {
    Get-ChildItem -LiteralPath $dir -File -Force -ErrorAction SilentlyContinue | ForEach-Object {
      foreach ($pat in $patterns) {
        if ($_.Name -like $pat) {
          Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue
          break
        }
      }
    }
  }
}

function Test-IsMouseDeckShortcut([string]$lnkPath, [string]$targetPath, [string]$currentExe) {
  if (-not [string]::IsNullOrWhiteSpace($targetPath)) {
    if (-not [string]::IsNullOrWhiteSpace($currentExe) -and [string]::Equals($targetPath, $currentExe, [System.StringComparison]::OrdinalIgnoreCase)) {
      return $true
    }
    $leaf = Split-Path -Leaf $targetPath
    $leafLower = $leaf.ToLowerInvariant()
    if ($leafLower -eq 'lamzu-maya-hub.exe' -or $leafLower -eq 'lamzu_maya_hub.exe' -or ($leafLower.EndsWith('.exe') -and ($leafLower.StartsWith('mouse-deck-') -or $leafLower.StartsWith('mouse deck')))) {
      return $true
    }
  }
  $lnkName = (Split-Path -Leaf $lnkPath).ToLowerInvariant()
  if ($lnkName -eq 'mouse deck.lnk' -or $lnkName.StartsWith('mouse deck (') -or $lnkName -eq 'lamzu-maya-hub.lnk' -or $lnkName -eq 'lamzu_maya_hub.lnk' -or ($lnkName.EndsWith('.lnk') -and $lnkName.StartsWith('mouse-deck-'))) {
    return $true
  }
  try {
    $rawBytes = [System.IO.File]::ReadAllBytes($lnkPath)
    $ascii = [System.Text.Encoding]::ASCII.GetString($rawBytes).ToLowerInvariant()
    $utf16 = [System.Text.Encoding]::Unicode.GetString($rawBytes).ToLowerInvariant()
    if ($ascii.Contains('com.lamzu.maya.hub') -or $utf16.Contains('com.lamzu.maya.hub') -or $ascii.Contains('lamzu_maya_hub.exe') -or $utf16.Contains('lamzu_maya_hub.exe') -or $ascii.Contains('lamzu-maya-hub.exe') -or $utf16.Contains('lamzu-maya-hub.exe')) {
      return $true
    }
  } catch {}
  return $false
}

function Invoke-UnpinTaskbarCom([string]$lnkPath) {
  try {
    if (-not ('MDWin.PinnedListHelper' -as [type])) {
      $cs = @'
using System;
using System.Runtime.InteropServices;
namespace MDWin {
  public static class PinnedListHelper {
    [DllImport("ole32.dll")]
    static extern int CoCreateInstance(ref Guid rclsid, IntPtr pUnkOuter, uint dwClsContext, ref Guid riid, out IntPtr ppv);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    static extern int SHParseDisplayName(string pszName, IntPtr pbc, out IntPtr ppidl, uint sfgaoIn, out uint psfgaoOut);
    [DllImport("ole32.dll")]
    static extern void CoTaskMemFree(IntPtr pv);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int ModifyDel(IntPtr self, IntPtr unpin, IntPtr pin, int caller);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate uint ReleaseDel(IntPtr self);
    public static bool Unpin(string path) {
      if (string.IsNullOrWhiteSpace(path)) return false;
      IntPtr pidl = IntPtr.Zero;
      IntPtr list = IntPtr.Zero;
      try {
        uint attrs;
        if (SHParseDisplayName(path, IntPtr.Zero, out pidl, 0, out attrs) < 0 || pidl == IntPtr.Zero) return false;
        Guid clsid = new Guid("90AA3A4E-1CBA-4233-B8BB-535773D48449");
        Guid iid = new Guid("0DD79AE2-D156-45D4-9EEB-3B549769E940");
        if (CoCreateInstance(ref clsid, IntPtr.Zero, 1, ref iid, out list) < 0 || list == IntPtr.Zero) return false;
        IntPtr vt = Marshal.ReadIntPtr(list);
        var modify = Marshal.GetDelegateForFunctionPointer<ModifyDel>(Marshal.ReadIntPtr(vt, 16 * IntPtr.Size));
        int hr = modify(list, pidl, IntPtr.Zero, 4);
        if (hr < 0) hr = modify(list, pidl, IntPtr.Zero, int.MaxValue);
        return hr >= 0;
      } catch {
        return false;
      } finally {
        if (list != IntPtr.Zero) {
          try {
            IntPtr vt = Marshal.ReadIntPtr(list);
            var release = Marshal.GetDelegateForFunctionPointer<ReleaseDel>(Marshal.ReadIntPtr(vt, 2 * IntPtr.Size));
            release(list);
          } catch {}
        }
        if (pidl != IntPtr.Zero) CoTaskMemFree(pidl);
      }
    }
  }
}
'@
      Add-Type -TypeDefinition $cs -ErrorAction SilentlyContinue
    }
    if ('MDWin.PinnedListHelper' -as [type]) {
      [void][MDWin.PinnedListHelper]::Unpin($lnkPath)
    }
  } catch {}
}

function Invoke-UnpinShortcut([object]$shellApp, [string]$lnkPath) {
  Invoke-UnpinTaskbarCom -lnkPath $lnkPath
  try {
    $parentDir = Split-Path -Parent $lnkPath
    $leafName = Split-Path -Leaf $lnkPath
    $ns = $shellApp.NameSpace($parentDir)
    if ($null -eq $ns) { return }
    $item = $ns.ParseName($leafName)
    if ($null -eq $item) { return }
    foreach ($verb in $item.Verbs()) {
      $vName = ($verb.Name -replace '&', '').Trim()
      if ($vName -match 'unpin' -or $vName -like '*ピン留めを外す*' -or $vName -like '*タスク バーから*' -or $vName -like '*タスクバーから*' -or $vName -like '*スタートから*') {
        try { $verb.DoIt() } catch {}
      }
    }
  } catch {}
}

$exe = $env:MD_EXE_PATH
$shortcutExe = if (-not [string]::IsNullOrWhiteSpace($env:MD_SHORTCUT_EXE_PATH)) { $env:MD_SHORTCUT_EXE_PATH } else { $exe }
if (-not [string]::IsNullOrWhiteSpace($exe)) {
  Get-Process -ErrorAction SilentlyContinue | ForEach-Object {
    try {
      if ($_.Path -and [string]::Equals($_.Path, $exe, [System.StringComparison]::OrdinalIgnoreCase)) {
        Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
      }
    } catch {}
  }
}

$appData = $env:MD_APP_DATA_DIR
$splitChar = [char]124

if ($env:MD_REMOVE_BMS_LOGS -eq '1') {
  $logDir = $env:MD_LOG_DIR
  if (-not [string]::IsNullOrWhiteSpace($logDir) -and (Test-Path -LiteralPath $logDir -PathType Container)) {
    $exactLogFiles = @($env:MD_BMS_MARKER_FILE, $env:MD_BMS_LEGACY_MARKER_FILE)
    $logPatterns = @($env:MD_BMS_LOG_PATTERNS.Split($splitChar) | Where-Object { $_ })
    Remove-MatchingFiles -dir $logDir -patterns $logPatterns -exactNames $exactLogFiles
    $subDirs = @($env:MD_BMS_LOG_SUBDIRS.Split($splitChar) | Where-Object { $_ })
    foreach ($sub in $subDirs) {
      Remove-ChildDirSafely -parent $logDir -childName $sub
    }
    Remove-IfEmpty -dir $logDir
  }
  if (-not [string]::IsNullOrWhiteSpace($appData)) {
    $bmsFiles = @($env:MD_BMS_APP_DATA_FILES.Split($splitChar) | Where-Object { $_ })
    $bmsPatterns = @($env:MD_BMS_APP_DATA_PATTERNS.Split($splitChar) | Where-Object { $_ })
    Remove-MatchingFiles -dir $appData -patterns $bmsPatterns -exactNames $bmsFiles
  }
}

if ($env:MD_REMOVE_SETTINGS -eq '1') {
  if (-not [string]::IsNullOrWhiteSpace($appData)) {
    $settingsFiles = @($env:MD_SETTINGS_APP_DATA_FILES.Split($splitChar) | Where-Object { $_ })
    Remove-MatchingFiles -dir $appData -patterns @() -exactNames $settingsFiles
    $settingsDirs = @($env:MD_SETTINGS_APP_DATA_DIRS.Split($splitChar) | Where-Object { $_ })
    foreach ($sub in $settingsDirs) {
      Remove-ChildDirSafely -parent $appData -childName $sub
    }
  }
  $localDir = $env:MD_LOCAL_APP_DATA_DIR
  if (-not [string]::IsNullOrWhiteSpace($localDir) -and (Test-Path -LiteralPath $localDir -PathType Container)) {
    $item = Get-Item -LiteralPath $localDir -Force -ErrorAction SilentlyContinue
    if ($null -ne $item -and -not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
      Remove-Item -LiteralPath $localDir -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
  $aumidKey = $env:MD_AUMID_KEY
  if (-not [string]::IsNullOrWhiteSpace($aumidKey)) {
    & reg.exe delete $aumidKey /f *> $null
  }
}

Remove-IfEmpty -dir $appData

$removedAnyShortcut = $false
try {
  $wshShell = New-Object -ComObject WScript.Shell
  $shellApp = New-Object -ComObject Shell.Application
  $appDataRoot = [Environment]::GetFolderPath('ApplicationData')
  $pinnedDirs = @()
  if (-not [string]::IsNullOrWhiteSpace($appDataRoot)) {
    $pinnedDirs = @(
      (Join-Path -Path $appDataRoot -ChildPath 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'),
      (Join-Path -Path $appDataRoot -ChildPath 'Microsoft\Internet Explorer\Quick Launch\User Pinned\StartMenu')
    )
  }
  foreach ($pd in $pinnedDirs) {
    if (Test-Path -LiteralPath $pd -PathType Container) {
      Get-ChildItem -LiteralPath $pd -Filter '*.lnk' -Force -ErrorAction SilentlyContinue | ForEach-Object {
        try {
          $sc = $wshShell.CreateShortcut($_.FullName)
          if (Test-IsMouseDeckShortcut -lnkPath $_.FullName -targetPath $sc.TargetPath -currentExe $shortcutExe) {
            Invoke-UnpinShortcut -shellApp $shellApp -lnkPath $_.FullName
            if (Test-Path -LiteralPath $_.FullName -PathType Leaf) {
              Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue
            }
            $removedAnyShortcut = $true
          }
        } catch {}
      }
    }
  }

  $quickLaunchDir = if (-not [string]::IsNullOrWhiteSpace($appDataRoot)) {
    Join-Path -Path $appDataRoot -ChildPath 'Microsoft\Internet Explorer\Quick Launch'
  } else { '' }
  $shortcutDirs = @(
    [Environment]::GetFolderPath('Desktop'),
    [Environment]::GetFolderPath('CommonDesktopDirectory'),
    [Environment]::GetFolderPath('StartMenu'),
    [Environment]::GetFolderPath('CommonStartMenu'),
    [Environment]::GetFolderPath('Programs'),
    [Environment]::GetFolderPath('CommonPrograms'),
    [Environment]::GetFolderPath('Startup'),
    $quickLaunchDir
  ) | Where-Object { -not [string]::IsNullOrWhiteSpace($_) } | Select-Object -Unique
  foreach ($d in $shortcutDirs) {
    if (Test-Path -LiteralPath $d -PathType Container) {
      Get-ChildItem -LiteralPath $d -Filter '*.lnk' -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
        try {
          $sc = $wshShell.CreateShortcut($_.FullName)
          if (Test-IsMouseDeckShortcut -lnkPath $_.FullName -targetPath $sc.TargetPath -currentExe $shortcutExe) {
            Invoke-UnpinShortcut -shellApp $shellApp -lnkPath $_.FullName
            if (Test-Path -LiteralPath $_.FullName -PathType Leaf) {
              Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue
            }
            $removedAnyShortcut = $true
          }
        } catch {}
      }
    }
  }
} catch {}

if (-not [string]::IsNullOrWhiteSpace($shortcutExe)) {
  Invoke-UnpinTaskbarCom -lnkPath $shortcutExe
}

if ($removedAnyShortcut) {
  try {
    Add-Type -Namespace MDWin -Name ShellNotify -MemberDefinition '[System.Runtime.InteropServices.DllImport("shell32.dll")] public static extern void SHChangeNotify(int wEventId, int uFlags, System.IntPtr dwItem1, System.IntPtr dwItem2);' -ErrorAction SilentlyContinue
    [MDWin.ShellNotify]::SHChangeNotify(0x08000000, 0x0000, [System.IntPtr]::Zero, [System.IntPtr]::Zero)
  } catch {}
}

if (-not [string]::IsNullOrWhiteSpace($exe)) {
  for ($i = 0; $i -lt 30; $i++) {
    if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { break }
    Remove-Item -LiteralPath $exe -Force -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $exe -PathType Leaf) { Start-Sleep -Milliseconds 500 }
  }

  if (Test-Path -LiteralPath $exe -PathType Leaf) {
    try {
      Start-Process -FilePath 'cmd.exe' -ArgumentList '/C', ('ping 127.0.0.1 -n 4 >nul & del /f /q "' + $exe + '"') -WindowStyle Hidden
    } catch {}
  }
}
"#;

#[cfg(windows)]
fn spawn_uninstall_cleanup_helper(plan: &UninstallPlan) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    use std::process::Stdio;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;

    let mut cmd = std::process::Command::new("powershell.exe");
    cmd.args([
        "-NoProfile",
        "-NonInteractive",
        "-WindowStyle",
        "Hidden",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        UNINSTALL_PS_SCRIPT,
    ])
    .stdin(Stdio::null())
    .stdout(Stdio::null())
    .stderr(Stdio::null())
    .creation_flags(CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP)
    .env("MD_UNINSTALL_PID", plan.pid.to_string())
    .env(
        "MD_REMOVE_SETTINGS",
        if plan.remove_settings { "1" } else { "0" },
    )
    .env(
        "MD_REMOVE_BMS_LOGS",
        if plan.remove_battery_logs { "1" } else { "0" },
    )
    .env(
        "MD_APP_DATA_DIR",
        plan.app_data_dir
            .as_ref()
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_default(),
    )
    .env(
        "MD_LOG_DIR",
        plan.log_dir
            .as_ref()
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_default(),
    )
    .env(
        "MD_LOCAL_APP_DATA_DIR",
        plan.local_app_data_dir
            .as_ref()
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_default(),
    )
    .env(
        "MD_EXE_PATH",
        plan.exe_path
            .as_ref()
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_default(),
    )
    .env(
        "MD_SHORTCUT_EXE_PATH",
        plan.shortcut_exe_path
            .as_ref()
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_default(),
    )
    .env("MD_AUMID_KEY", plan.aumid_key.clone().unwrap_or_default())
    .env("MD_BMS_MARKER_FILE", UNINSTALL_BMS_MARKER_FILE)
    .env("MD_BMS_LEGACY_MARKER_FILE", UNINSTALL_BMS_LEGACY_MARKER_FILE)
    .env("MD_BMS_LOG_SUBDIRS", UNINSTALL_BMS_LOG_SUBDIRS.join("|"))
    .env("MD_BMS_LOG_PATTERNS", UNINSTALL_BMS_LOG_PATTERNS.join("|"))
    .env(
        "MD_BMS_APP_DATA_FILES",
        UNINSTALL_BMS_APP_DATA_FILES.join("|"),
    )
    .env(
        "MD_BMS_APP_DATA_PATTERNS",
        UNINSTALL_BMS_APP_DATA_PATTERNS.join("|"),
    )
    .env(
        "MD_SETTINGS_APP_DATA_FILES",
        UNINSTALL_SETTINGS_APP_DATA_FILES.join("|"),
    )
    .env(
        "MD_SETTINGS_APP_DATA_DIRS",
        UNINSTALL_SETTINGS_APP_DATA_DIRS.join("|"),
    );

    cmd.spawn()
        .map_err(|e| format!("Failed to spawn uninstall cleanup helper: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn uninstall_app(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    remove_settings: bool,
    remove_battery_logs: bool,
) -> Result<(), String> {
    #[cfg(windows)]
    {
        sync_windows_autostart(false, "tray");
        crate::bms::shutdown_bms();

        let app_data_dir = state.app_data_dir.clone();
        let configured_log_dir = resolve_uninstall_log_dir(&app_data_dir);
        let user_profile = std::env::var_os("USERPROFILE").map(PathBuf::from);
        let app_data_root = std::env::var_os("APPDATA").map(PathBuf::from);
        let local_app_data_root = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
        let exe_path = std::env::current_exe().ok();

        let plan = build_uninstall_plan(
            std::process::id(),
            &app_data_dir,
            &configured_log_dir,
            local_app_data_root.as_deref(),
            app_data_root.as_deref(),
            user_profile.as_deref(),
            exe_path.as_deref(),
            cfg!(debug_assertions),
            remove_settings,
            remove_battery_logs,
        );

        unpin_mouse_deck_shortcuts_native(app_data_root.as_deref(), exe_path.as_deref());
        spawn_uninstall_cleanup_helper(&plan)?;
        app.exit(0);
        Ok(())
    }

    #[cfg(not(windows))]
    {
        let _ = (app, state, remove_settings, remove_battery_logs);
        Err("Uninstall is only supported on Windows.".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn v16_normalize_profile_config_six_step_order() {
        let prof = ProfileConfig {
            id: 0,
            name: "Test".to_string(),
            active_stage_index: 10,
            stage_count: 9,
            xy_independent: false,
            stages: vec![DpiStage {
                id: 1,
                x: 12,
                y: 45_000,
                color: "#112233".to_string(),
            }],
            performance: PerformanceConfig {
                polling_rate_wireless: 3000,
                polling_rate_wired: 4000,
                lod: "1mm".to_string(),
                precise_lod_mode: None,
                button_combinations: None,
                debounce_ms: 99,
                angle_tune_deg: -99,
                sleep_time: "1m".to_string(),
                hyper_mode: false,
                fps20k: true,
                motion_sync: false,
                angle_snap: false,
                ripple_control: false,
            },
            buttons: ButtonsConfig {
                main: std::collections::HashMap::new(),
                btn_dpi: "DPI Cycle".to_string(),
            },
        };

        let prof = normalize_profile_config(prof);

        assert_eq!(prof.stages.len(), 5);
        assert_eq!(prof.stages[0].x, 50);
        assert_eq!(prof.stages[0].y, 30_000);
        assert_eq!(prof.stages[4].x, 800);
        assert_eq!(prof.stages[4].color, "#FF5500");
        assert_eq!(prof.stage_count, 5);
        assert_eq!(prof.active_stage_index, 4);
        assert_eq!(prof.performance.polling_rate_wireless, 1000);
        assert_eq!(prof.performance.polling_rate_wired, 1000);
        assert_eq!(prof.performance.debounce_ms, 15);
        assert_eq!(prof.performance.angle_tune_deg, -30);
        assert!(!prof.performance.fps20k);
    }

    #[test]
    fn normalize_profile_config_x11_preserves_125_250_and_clamps_over_1000() {
        let base = ProfileConfig {
            id: 1,
            name: "Profile 1".to_string(),
            active_stage_index: 0,
            stage_count: 4,
            xy_independent: false,
            stages: vec![],
            performance: PerformanceConfig {
                polling_rate_wireless: 125,
                polling_rate_wired: 250,
                lod: "1mm".to_string(),
                precise_lod_mode: None,
                button_combinations: None,
                debounce_ms: 4,
                angle_tune_deg: 0,
                sleep_time: "1min".to_string(),
                hyper_mode: false,
                fps20k: false,
                motion_sync: false,
                angle_snap: false,
                ripple_control: false,
            },
            buttons: ButtonsConfig {
                main: std::collections::HashMap::new(),
                btn_dpi: "DPILoop".to_string(),
            },
        };

        let p125 = normalize_profile_config_for_device(base.clone(), true);
        assert_eq!(p125.performance.polling_rate_wireless, 125);

        let mut p250 = base.clone();
        p250.performance.polling_rate_wireless = 250;
        assert_eq!(
            normalize_profile_config_for_device(p250, true)
                .performance
                .polling_rate_wireless,
            250
        );

        let mut p4000 = base;
        p4000.performance.polling_rate_wireless = 4000;
        p4000.performance.hyper_mode = true;
        p4000.performance.fps20k = true;
        p4000.stages = vec![DpiStage {
            id: 1,
            x: 30_000,
            y: 28_000,
            color: "#FF5500".to_string(),
        }];
        let norm_x11 = normalize_profile_config_for_device(p4000, true);
        assert_eq!(norm_x11.performance.polling_rate_wireless, 1000);
        assert_eq!(norm_x11.stages[0].x, 22_000);
        assert_eq!(norm_x11.stages[0].y, 22_000);
        assert!(!norm_x11.performance.hyper_mode);
        assert!(!norm_x11.performance.fps20k);

        // Verify X11 debounce 4..50ms step-2 clamping and v3 device display names
        let mut p_db = norm_x11.clone();
        p_db.performance.debounce_ms = 24;
        assert_eq!(normalize_profile_config_for_device(p_db.clone(), true).performance.debounce_ms, 24);
        p_db.performance.debounce_ms = 50;
        assert_eq!(normalize_profile_config_for_device(p_db.clone(), true).performance.debounce_ms, 50);
        p_db.performance.debounce_ms = 5;
        assert_eq!(normalize_profile_config_for_device(p_db, true).performance.debounce_ms, 6);

        let maya_spec = crate::mouse_specs::builtin_spec("lamzu-maya");
        assert_eq!(
            format_connected_device_name(&maya_spec, None),
            "LAMZU MAYA 8K"
        );
        assert_eq!(
            format_connected_device_name(&maya_spec, maya_spec.edition_label_for_eid(Some(2))),
            "LAMZU MAYA 8K — REJECT SPECIAL EDITION"
        );
        let maya_x_v2 = crate::mouse_specs::builtin_spec("lamzu-maya-x-v2");
        assert_eq!(
            format_connected_device_name(&maya_x_v2, None),
            "LAMZU MAYA X V2"
        );
        assert_eq!(
            format_connected_device_name(&maya_x_v2, maya_x_v2.edition_label_for_eid(Some(11))),
            "LAMZU MAYA X V2 — TYLOO Edition"
        );
        assert_eq!(maya_x_v2.edition_label_for_eid(Some(6)), None);
        // Generic spec-driven Bluetooth device name detection
        assert_eq!(
            crate::mouse_specs::find_spec_for_bluetooth_device("X11"),
            Some("attack-shark-x11")
        );
        assert_eq!(
            crate::mouse_specs::find_spec_for_bluetooth_device("ATTACK SHARK X11"),
            Some("attack-shark-x11")
        );
        assert_eq!(
            crate::mouse_specs::find_spec_for_bluetooth_device("Unknown Office Mouse"),
            None
        );
    }

    #[test]
    fn normalize_profile_lod_for_paw3395_and_precise_lod() {
        let base_profile = |lod: &str, precise: Option<bool>| ProfileConfig {
            id: 1,
            name: "Profile 1".to_string(),
            active_stage_index: 0,
            stage_count: 4,
            xy_independent: false,
            stages: vec![],
            performance: PerformanceConfig {
                polling_rate_wireless: 1000,
                polling_rate_wired: 1000,
                lod: lod.to_string(),
                precise_lod_mode: precise,
                button_combinations: None,
                debounce_ms: 2,
                angle_tune_deg: 0,
                sleep_time: "1min".to_string(),
                hyper_mode: false,
                fps20k: false,
                motion_sync: false,
                angle_snap: false,
                ripple_control: false,
            },
            buttons: ButtonsConfig {
                main: std::collections::HashMap::new(),
                btn_dpi: "DPILoop".to_string(),
            },
        };

        // PAW3395 (wlmouse-beast-x): only supports 1mm / 2mm, no 0.7mm and no precise LOD
        let beast_x = crate::mouse_specs::get_spec_for_device("wlmouse-beast-x");
        let norm_3395 = normalize_profile_config_for_spec(base_profile("0.7mm", Some(true)), &beast_x);
        assert_eq!(norm_3395.performance.precise_lod_mode, None);
        assert_eq!(norm_3395.performance.lod, "1mm");

        // Precise LOD enabled on wlmouse-beast-x-v2: 1.2mm is preserved
        let beast_v2 = crate::mouse_specs::get_spec_for_device("wlmouse-beast-x-v2");
        let norm_precise_on =
            normalize_profile_config_for_spec(base_profile("1.2mm", Some(true)), &beast_v2);
        assert_eq!(norm_precise_on.performance.precise_lod_mode, Some(true));
        assert_eq!(norm_precise_on.performance.lod, "1.2mm");

        // Precise LOD disabled on wlmouse-beast-x-v2: 1.2mm snaps back to standard 1mm
        let norm_precise_off =
            normalize_profile_config_for_spec(base_profile("1.2mm", Some(false)), &beast_v2);
        assert_eq!(norm_precise_off.performance.precise_lod_mode, Some(false));
        assert_eq!(norm_precise_off.performance.lod, "1mm");

        // Invalid precise LOD value falls back to 1mm (or first precise option)
        let norm_precise_invalid =
            normalize_profile_config_for_spec(base_profile("9.9mm", Some(true)), &beast_v2);
        assert_eq!(norm_precise_invalid.performance.lod, "1mm");
    }

    #[test]
    fn app_state_keeps_monitor_target_alive_in_collection_when_active_mouse_is_set() {
        let tmp = std::env::temp_dir().join("mouse_deck_test_monitor_target");
        let _ = std::fs::remove_dir_all(&tmp);
        let state = AppState::new(tmp.clone());
        {
            let mut col = state.collection.lock().unwrap();
            col.persisted.in_collection_view = true;
            col.persisted.active_device_kind = None;
        }
        assert!(!state.has_active_monitor_target());

        {
            let mut col = state.collection.lock().unwrap();
            col.persisted.active_device_kind = Some("lamzu-maya-x".to_string());
        }
        assert!(state.has_active_monitor_target());
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn uninstall_safety_guards_reject_roots_system_dirs_and_dev_exe() {
        let profile = PathBuf::from(r"C:\Users\Alice");
        let app_data = PathBuf::from(r"C:\Users\Alice\AppData\Roaming");
        let local_data = PathBuf::from(r"C:\Users\Alice\AppData\Local");

        // Unsafe cleanup directories must be refused
        for unsafe_dir in [
            r"C:\",
            r"C:/",
            r"C:\Windows",
            r"C:\Windows\System32",
            r"C:\Program Files",
            r"C:\Program Files (x86)",
            r"C:\ProgramData",
            r"C:\Users",
            r"C:\Users\Alice",
            r"C:\Users\Alice\Desktop",
            r"C:\Users\Alice\Documents",
            r"C:\Users\Alice\Downloads",
            r"C:\Users\Alice\AppData\Roaming",
            r"C:\Users\Alice\AppData\Local",
            r"C:\Users\Alice\AppData\Roaming\..\Desktop",
            r"relative\path",
        ] {
            assert!(
                !is_safe_cleanup_dir(
                    std::path::Path::new(unsafe_dir),
                    Some(&profile),
                    Some(&app_data),
                    Some(&local_data),
                ),
                "expected unsafe dir to be rejected: {unsafe_dir}"
            );
        }

        // Valid app data & custom log dirs are accepted for selective cleanup
        assert!(is_safe_cleanup_dir(
            std::path::Path::new(r"C:\Users\Alice\AppData\Roaming\com.lamzu.maya.hub"),
            Some(&profile),
            Some(&app_data),
            Some(&local_data),
        ));
        assert!(is_safe_cleanup_dir(
            std::path::Path::new(r"D:\マウスログ\MOUSE_DECK_Logs"),
            Some(&profile),
            Some(&app_data),
            Some(&local_data),
        ));

        // LocalAppData target must end with exact identifier
        assert!(is_safe_local_app_data_dir(
            std::path::Path::new(r"C:\Users\Alice\AppData\Local\com.lamzu.maya.hub"),
            Some(&profile),
            Some(&app_data),
            Some(&local_data),
        ));
        assert!(!is_safe_local_app_data_dir(
            std::path::Path::new(r"C:\Users\Alice\AppData\Local\OtherApp"),
            Some(&profile),
            Some(&app_data),
            Some(&local_data),
        ));

        // Debug builds never delete exe
        let prod_exe = PathBuf::from(r"C:\Users\Alice\AppData\Local\MOUSE DECK\MOUSE-DECK.exe");
        assert!(!should_delete_exe(&prod_exe, true));
        assert!(should_delete_exe(&prod_exe, false));

        // Exe inside a Cargo workspace (any ancestor has Cargo.toml) is refused even in release mode
        let dev_tmp = std::env::temp_dir().join("mouse_deck_test_dev_exe_guard");
        let _ = fs::remove_dir_all(&dev_tmp);
        let target_release = dev_tmp.join("target").join("release");
        fs::create_dir_all(&target_release).unwrap();
        fs::write(dev_tmp.join("Cargo.toml"), "[package]\nname = \"dummy\"\n").unwrap();
        let dev_exe = target_release.join("lamzu-maya-hub.exe");
        assert!(!should_delete_exe(&dev_exe, false));
        let _ = fs::remove_dir_all(&dev_tmp);
    }

    #[test]
    fn uninstall_plan_and_log_dir_resolution() {
        let tmp = std::env::temp_dir().join("mouse_deck_test_uninstall_plan");
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();

        // Default fallback when bms_log_dir.txt is absent
        assert_eq!(resolve_uninstall_log_dir(&tmp), tmp.join("MOUSE_DECK_Logs"));

        // BOM-prefixed custom path with whitespace/Japanese characters
        let custom_dir = r"D:\テスト ログ\MOUSE_DECK_Logs";
        fs::write(
            tmp.join(UNINSTALL_BMS_LOG_DIR_CONFIG),
            format!("\u{FEFF}  {custom_dir}  \r\n"),
        )
        .unwrap();
        assert_eq!(resolve_uninstall_log_dir(&tmp), PathBuf::from(custom_dir));

        let profile = PathBuf::from(r"C:\Users\Alice");
        let app_data = PathBuf::from(r"C:\Users\Alice\AppData\Roaming");
        let local_data = PathBuf::from(r"C:\Users\Alice\AppData\Local");
        let app_dir = app_data.join("com.lamzu.maya.hub");
        let exe = PathBuf::from(r"C:\Tools\MOUSE-DECK.exe");

        // Both flags false: keep logs, local app data, and AUMID; still schedule exe deletion in release
        let plan_none = build_uninstall_plan(
            42,
            &app_dir,
            std::path::Path::new(custom_dir),
            Some(&local_data),
            Some(&app_data),
            Some(&profile),
            Some(&exe),
            false,
            false,
            false,
        );
        assert_eq!(plan_none.log_dir, None);
        assert_eq!(plan_none.local_app_data_dir, None);
        assert_eq!(plan_none.aumid_key, None);
        assert_eq!(plan_none.exe_path, Some(exe.clone()));
        assert_eq!(plan_none.shortcut_exe_path, Some(exe.clone()));

        // Dev/Cargo exe must NOT be deleted, yet shortcut_exe_path must still be retained
        let cargo_root = tmp.join("fake_cargo_proj");
        fs::create_dir_all(cargo_root.join("target").join("release")).unwrap();
        fs::write(cargo_root.join("Cargo.toml"), "[package]\nname = \"test\"\n").unwrap();
        let cargo_exe = cargo_root.join("target").join("release").join("lamzu_maya_hub.exe");
        let plan_cargo = build_uninstall_plan(
            42,
            &app_dir,
            std::path::Path::new(custom_dir),
            Some(&local_data),
            Some(&app_data),
            Some(&profile),
            Some(&cargo_exe),
            false,
            false,
            false,
        );
        assert_eq!(plan_cargo.exe_path, None);
        assert_eq!(plan_cargo.shortcut_exe_path, Some(cargo_exe.clone()));

        // Debug build exe is also protected from deletion while keeping shortcut cleanup
        let plan_debug = build_uninstall_plan(
            42,
            &app_dir,
            std::path::Path::new(custom_dir),
            Some(&local_data),
            Some(&app_data),
            Some(&profile),
            Some(&exe),
            true,
            false,
            false,
        );
        assert_eq!(plan_debug.exe_path, None);
        assert_eq!(plan_debug.shortcut_exe_path, Some(exe.clone()));

        // Shortcut / exe / AUMID matching helpers
        assert!(is_mouse_deck_target_exe_name("MOUSE-DECK-v1.16.2-win-x64.exe"));
        assert!(is_mouse_deck_target_exe_name("MOUSE-DECK-v1.16.1-win-x64 (1).exe"));
        assert!(is_mouse_deck_target_exe_name("lamzu-maya-hub.exe"));
        assert!(is_mouse_deck_target_exe_name("lamzu_maya_hub.exe"));
        assert!(!is_mouse_deck_target_exe_name("Discord.exe"));

        assert!(is_mouse_deck_shortcut_file_name("MOUSE DECK.lnk"));
        assert!(is_mouse_deck_shortcut_file_name("MOUSE DECK (2).lnk"));
        assert!(is_mouse_deck_shortcut_file_name("lamzu_maya_hub.lnk"));
        assert!(!is_mouse_deck_shortcut_file_name("Discord.lnk"));

        let encode_utf16 = |s: &str| -> Vec<u8> {
            s.encode_utf16().flat_map(|c| c.to_le_bytes()).collect()
        };
        let utf16_even_bytes = encode_utf16(r"A:\build\lamzu_maya_hub.exe");
        let mut utf16_odd_bytes = vec![0x4C];
        utf16_odd_bytes.extend_from_slice(&encode_utf16(r"A:\build\lamzu_maya_hub.exe"));
        let aumid_bytes = encode_utf16("com.lamzu.maya.hub");

        assert!(is_mouse_deck_lnk_candidate(
            std::path::Path::new("CustomName.lnk"),
            Some(&utf16_even_bytes),
            None
        ));
        assert!(is_mouse_deck_lnk_candidate(
            std::path::Path::new("CustomName.lnk"),
            Some(&utf16_odd_bytes),
            None
        ));
        assert!(is_mouse_deck_lnk_candidate(
            std::path::Path::new("CustomName.lnk"),
            Some(&aumid_bytes),
            None
        ));
        assert!(!is_mouse_deck_lnk_candidate(
            std::path::Path::new("Discord.lnk"),
            Some(b"C:\\Users\\Alice\\AppData\\Local\\Discord\\Discord.exe"),
            Some(&exe)
        ));

        // Both flags true with unsafe log dir: refuse unsafe log_dir while keeping safe targets
        let plan_unsafe_log = build_uninstall_plan(
            42,
            &app_dir,
            std::path::Path::new(r"C:\Users\Alice\Documents"),
            Some(&local_data),
            Some(&app_data),
            Some(&profile),
            Some(&exe),
            false,
            true,
            true,
        );
        assert_eq!(plan_unsafe_log.log_dir, None);
        assert_eq!(
            plan_unsafe_log.local_app_data_dir,
            Some(local_data.join("com.lamzu.maya.hub"))
        );
        assert!(plan_unsafe_log.aumid_key.is_some());

        // Safe custom log dir included when remove_battery_logs = true
        let plan_all = build_uninstall_plan(
            42,
            &app_dir,
            std::path::Path::new(custom_dir),
            Some(&local_data),
            Some(&app_data),
            Some(&profile),
            Some(&exe),
            false,
            true,
            true,
        );
        assert_eq!(plan_all.log_dir, Some(PathBuf::from(custom_dir)));

        // Exact allowlists match spec
        assert!(UNINSTALL_BMS_LOG_SUBDIRS.contains(&"battery_logs"));
        assert!(UNINSTALL_BMS_LOG_SUBDIRS.contains(&"charge_logs"));
        assert!(UNINSTALL_BMS_LOG_SUBDIRS.contains(&"charge_snapshots"));
        assert!(UNINSTALL_BMS_APP_DATA_FILES.contains(&"bms_log_dir.txt"));
        assert!(UNINSTALL_SETTINGS_APP_DATA_FILES.contains(&"settings.json"));
        assert!(UNINSTALL_SETTINGS_APP_DATA_FILES.contains(&"collection.json"));
        assert!(UNINSTALL_SETTINGS_APP_DATA_FILES.contains(&"mouse-deck-toast-icon.png"));
        assert!(UNINSTALL_SETTINGS_APP_DATA_DIRS.contains(&"custom_images"));

        #[cfg(windows)]
        {
            assert!(UNINSTALL_PS_SCRIPT.contains(r"User Pinned\TaskBar"));
            assert!(UNINSTALL_PS_SCRIPT.contains(r"User Pinned\StartMenu"));
            assert!(UNINSTALL_PS_SCRIPT.contains("MD_SHORTCUT_EXE_PATH"));
            assert!(UNINSTALL_PS_SCRIPT.contains("lamzu_maya_hub.exe"));
            assert!(UNINSTALL_PS_SCRIPT.contains("Invoke-UnpinShortcut"));
            assert!(UNINSTALL_PS_SCRIPT.contains("Invoke-UnpinTaskbarCom"));
            assert!(UNINSTALL_PS_SCRIPT.contains("0DD79AE2-D156-45D4-9EEB-3B549769E940"));
            assert!(UNINSTALL_PS_SCRIPT.contains("SHChangeNotify"));
            assert!(UNINSTALL_PS_SCRIPT.contains("mouse-deck-"));
            assert!(UNINSTALL_PS_SCRIPT.contains("for ($i = 0; $i -lt 30; $i++)"));
            assert!(UNINSTALL_PS_SCRIPT.contains("del /f /q"));

            // Shortcut/pin cleanup must run outside the $exe deletion guard
            let taskbar_pos = UNINSTALL_PS_SCRIPT
                .find(r"User Pinned\TaskBar")
                .expect("TaskBar cleanup present");
            let delete_loop_pos = UNINSTALL_PS_SCRIPT
                .find("for ($i = 0; $i -lt 30; $i++)")
                .expect("exe delete loop present");
            let delete_guard = UNINSTALL_PS_SCRIPT[..delete_loop_pos]
                .rfind("if (-not [string]::IsNullOrWhiteSpace($exe))")
                .expect("exe delete guard present");
            assert!(
                taskbar_pos < delete_guard,
                "TaskBar unpinning must run unconditionally before the $exe deletion guard"
            );
        }

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn sync_and_rotate_anon_id_prevents_old_id_resurrection() {
        let mut s = DeviceSettings::default();
        s.anon_id = "md_temp_prelogin".to_string();
        s.anon_id_custom = false;

        let prev = apply_sync_account_user_id(&mut s, "my_account_id").expect("valid id");
        assert_eq!(prev.as_deref(), Some("md_temp_prelogin"));
        assert_eq!(s.anon_id, "my_account_id");
        assert!(s.anon_id_custom);
        assert_eq!(s.previous_anon_id.as_deref(), Some("md_temp_prelogin"));

        let rotated = apply_rotate_logged_out_anon_id(&mut s);
        assert_ne!(rotated, "my_account_id");
        assert_ne!(rotated, "md_temp_prelogin");
        assert!(rotated.starts_with("md_"));
        assert!(s.anon_id_custom);
        assert!(s.previous_anon_id.is_none());

        let tmp = std::env::temp_dir().join(format!("md_anon_persist_{}", std::process::id()));
        let _ = fs::create_dir_all(&tmp);
        save_settings_to_disk(&tmp, &s);
        let reloaded = load_settings_from_disk(&tmp).expect("reloaded settings");
        assert_eq!(reloaded.anon_id, rotated);
        assert!(reloaded.anon_id_custom);
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn remote_dongle_overrides_accepts_confirmed_only() {
        let raw = r#"{
            "ok": true,
            "overrides": {
                "373B:10C9": { "vid": "373B", "pid": "10C9", "deviceKind": "vxe-r1", "status": "confirmed" },
                "3554:F507": { "vid": "3554", "pid": "F507", "deviceKind": "lamzu-maya", "status": "grace" },
                "3554:F508": { "vid": "3554", "pid": "F508", "deviceKind": "nonexistent-mouse", "status": "confirmed" }
            }
        }"#;
        let parsed = crate::collection::parse_remote_overrides_json(raw);
        assert_eq!(parsed.get(&(0x373B, 0x10C9)).copied(), Some("vxe-r1"));
        assert!(!parsed.contains_key(&(0x3554, 0xF507)));
        assert!(!parsed.contains_key(&(0x3554, 0xF508)));
    }
}
