//! My Mouse Collection persistence & Stage 2 simultaneous multi-mouse monitoring.
//!
//! - Persists registered mice, active selection, favorite (1 max), and custom local images
//!   in `<app_data_dir>/collection.json` and `<app_data_dir>/custom_images/`.
//! - Enumerates all physically connected mice across LAMZU Aurora, WLMOUSE, LAMZU Compx,
//!   and Attack Shark X11 simultaneously.
//! - Provides lightweight Stage 2 background battery probing for non-active online mice
//!   while preserving last known battery % when a mouse is sleeping (`0xA0` / `0%`).

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::compx_protocol::CompxHidClient;
use crate::hid_protocol::{ConnectedDevicePresence, ConnectionMode, MayaHidClient};
use crate::models::{
    CollectionDeviceEntry, CollectionDeviceView, CollectionPersistedState, CollectionSnapshot,
    SupportedDeviceCatalogItem,
};
use crate::mouse_specs::{get_spec_for_device, ALL_SUPPORTED_DEVICE_KINDS};
use crate::x11_protocol::X11HidClient;

const MAX_CUSTOM_IMAGE_BYTES: u64 = 4 * 1024 * 1024; // 4 MiB safety cap

#[derive(Debug, Clone)]
pub struct LiveDeviceBattery {
    pub battery_percent: u8,
    pub is_charging: bool,
    pub connection_mode: ConnectionMode,
}

#[derive(Debug, Default)]
pub struct CollectionRuntime {
    pub persisted: CollectionPersistedState,
    pub live_batteries: HashMap<String, LiveDeviceBattery>,
}

pub fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn collection_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("collection.json")
}

fn custom_images_dir(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("custom_images")
}

static EDITION_LABEL_CACHE: OnceLock<Mutex<HashMap<String, Option<String>>>> = OnceLock::new();

fn edition_label_cache() -> &'static Mutex<HashMap<String, Option<String>>> {
    EDITION_LABEL_CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Synchronizes the process-wide `(device_kind -> resolved edition/color label)` cache
/// from persisted collection entries so telemetry, header, tray, and overlay always reflect
/// the exact same official model + edition/color name.
pub fn sync_edition_label_cache(persisted: &CollectionPersistedState) {
    let Ok(mut map) = edition_label_cache().lock() else {
        return;
    };
    map.clear();
    for entry in &persisted.devices {
        let spec = get_spec_for_device(&entry.device_kind);
        let resolved = spec
            .resolve_edition_label(entry.eid, entry.preset_label.as_deref())
            .map(|s| s.to_string());
        // Prefer entries that have a concrete label (or keep active/first entry)
        let should_insert = match map.get(&entry.device_kind) {
            None => true,
            Some(None) => resolved.is_some(),
            Some(Some(_)) => false,
        };
        if should_insert {
            map.insert(entry.device_kind.clone(), resolved);
        }
    }
}

/// Returns the cached official edition/color label for `device_kind` (if any).
pub fn cached_edition_label_for(device_kind: &str) -> Option<String> {
    edition_label_cache()
        .lock()
        .ok()
        .and_then(|map| map.get(device_kind).cloned().flatten())
}

pub fn load_collection_from_disk(app_data_dir: &Path) -> CollectionPersistedState {
    let path = collection_path(app_data_dir);
    let Ok(raw) = fs::read_to_string(&path) else {
        return CollectionPersistedState::default();
    };
    let mut state: CollectionPersistedState = serde_json::from_str(&raw).unwrap_or_default();
    // Normalize persisted display_name to the latest official MouseSpec v4 naming
    for entry in &mut state.devices {
        let spec = get_spec_for_device(&entry.device_kind);
        entry.display_name = spec.resolve_display_name(entry.eid, entry.preset_label.as_deref());
        entry.brand = spec.brand_name().to_string();
    }
    sync_edition_label_cache(&state);
    state
}

pub fn save_collection_to_disk(app_data_dir: &Path, state: &CollectionPersistedState) {
    sync_edition_label_cache(state);
    let path = collection_path(app_data_dir);
    if let Ok(json) = serde_json::to_string_pretty(state) {
        let _ = crate::commands::write_text_atomic(&path, &json);
    }
}

/// Resolves initial `(active_device_kind, in_collection_view)` on app startup based on `startup_behavior`.
pub fn resolve_startup_view(
    persisted: &mut CollectionPersistedState,
    startup_behavior: &str,
) {
    match startup_behavior {
        "collection" => {
            persisted.in_collection_view = true;
        }
        "favorite" => {
            if let Some(fav) = persisted
                .devices
                .iter()
                .find(|d| d.is_favorite)
                .map(|d| d.device_kind.clone())
            {
                persisted.active_device_kind = Some(fav);
                persisted.in_collection_view = false;
            } else {
                persisted.in_collection_view = true;
            }
        }
        _ => {
            // "last_active" (default): preserve whatever screen the user exited on.
            // If exited in collection view, stay in collection view; if exited on a mouse,
            // resume that mouse directly without bouncing back to collection.
            if persisted.active_device_kind.is_none() {
                persisted.in_collection_view = true;
            }
        }
    }
}

static DONGLE_OVERRIDES_CACHE: std::sync::OnceLock<
    std::sync::RwLock<HashMap<(u16, u16), &'static str>>,
> = std::sync::OnceLock::new();

static REMOTE_DONGLE_OVERRIDES_CACHE: std::sync::OnceLock<
    std::sync::RwLock<HashMap<(u16, u16), &'static str>>,
> = std::sync::OnceLock::new();

const REMOTE_OVERRIDES_URL: &str =
    "https://mouse-deck-telemetry.dr3ko.workers.dev/api/device-id-overrides";
const REMOTE_OVERRIDES_FILE: &str = "remote_dongle_overrides.json";

fn dongle_overrides_cache() -> &'static std::sync::RwLock<HashMap<(u16, u16), &'static str>> {
    DONGLE_OVERRIDES_CACHE.get_or_init(|| std::sync::RwLock::new(HashMap::new()))
}

fn remote_dongle_overrides_cache() -> &'static std::sync::RwLock<HashMap<(u16, u16), &'static str>> {
    REMOTE_DONGLE_OVERRIDES_CACHE.get_or_init(|| std::sync::RwLock::new(HashMap::new()))
}

fn parse_dongle_key_hex(raw: &str) -> Option<(u16, u16)> {
    let mut parts = raw.split(':');
    let v = u16::from_str_radix(
        parts.next()?.trim().trim_start_matches("0x").trim_start_matches("0X"),
        16,
    )
    .ok()?;
    let p = u16::from_str_radix(
        parts.next()?.trim().trim_start_matches("0x").trim_start_matches("0X"),
        16,
    )
    .ok()?;
    if v == 0 || p == 0 {
        return None;
    }
    Some((v, p))
}

pub fn init_dongle_overrides(app_data_dir: &Path) {
    let path = app_data_dir.join("dongle_overrides.json");
    let Ok(raw) = std::fs::read_to_string(path) else {
        return;
    };
    let Ok(map) = serde_json::from_str::<HashMap<String, String>>(&raw) else {
        return;
    };
    let Ok(mut guard) = dongle_overrides_cache().write() else {
        return;
    };
    for (k, v) in map {
        if let Some((vid, pid)) = parse_dongle_key_hex(&k) {
            if let Some(&static_kind) = ALL_SUPPORTED_DEVICE_KINDS.iter().find(|&&s| s == v) {
                guard.insert((vid, pid), static_kind);
            }
        }
    }
}

pub fn set_dongle_override(vid: u16, pid: u16, device_kind: &str) {
    if vid == 0 || pid == 0 {
        return;
    }
    let Some(&static_kind) = ALL_SUPPORTED_DEVICE_KINDS.iter().find(|&&s| s == device_kind) else {
        return;
    };
    if let Ok(mut guard) = dongle_overrides_cache().write() {
        guard.insert((vid, pid), static_kind);
    }
}

pub fn get_dongle_override(vid: u16, pid: u16) -> Option<&'static str> {
    if vid == 0 || pid == 0 {
        return None;
    }
    if let Some(local) = dongle_overrides_cache().read().ok().and_then(|g| g.get(&(vid, pid)).copied()) {
        return Some(local);
    }
    remote_dongle_overrides_cache().read().ok()?.get(&(vid, pid)).copied()
}

pub fn parse_remote_overrides_json(raw: &str) -> HashMap<(u16, u16), &'static str> {
    let mut parsed = HashMap::new();
    let Ok(val) = serde_json::from_str::<serde_json::Value>(raw) else {
        return parsed;
    };
    let Some(map) = val.get("overrides").and_then(|v| v.as_object()) else {
        return parsed;
    };
    for (_key, entry) in map {
        let status = entry.get("status").and_then(|v| v.as_str()).unwrap_or("");
        if status != "confirmed" {
            continue;
        }
        let Some(vid_raw) = entry.get("vid").and_then(|v| v.as_str()) else {
            continue;
        };
        let Some(pid_raw) = entry.get("pid").and_then(|v| v.as_str()) else {
            continue;
        };
        let Some(dk_raw) = entry.get("deviceKind").and_then(|v| v.as_str()) else {
            continue;
        };
        let Some((vid, pid)) = parse_dongle_key_hex(&format!("{vid_raw}:{pid_raw}")) else {
            continue;
        };
        if let Some(&static_kind) = ALL_SUPPORTED_DEVICE_KINDS.iter().find(|&&s| s == dk_raw) {
            parsed.insert((vid, pid), static_kind);
        }
    }
    parsed
}

pub fn init_remote_dongle_overrides(app_data_dir: &Path) {
    let path = app_data_dir.join(REMOTE_OVERRIDES_FILE);
    let Ok(raw) = std::fs::read_to_string(path) else {
        return;
    };
    let parsed = parse_remote_overrides_json(&raw);
    if parsed.is_empty() {
        return;
    }
    if let Ok(mut guard) = remote_dongle_overrides_cache().write() {
        *guard = parsed;
    }
}

pub fn refresh_remote_dongle_overrides_from_server(app_data_dir: &Path) -> usize {
    let curl_bin = if cfg!(windows) {
        let sys = r"C:\Windows\System32\curl.exe";
        if Path::new(sys).exists() { sys } else { "curl.exe" }
    } else {
        "curl"
    };
    let mut cmd = std::process::Command::new(curl_bin);
    cmd.args([
        "-sSL",
        "--proto",
        "=https",
        "--proto-redir",
        "=https",
        "--max-time",
        "10",
        "-H",
        "User-Agent: MOUSE-DECK-App/1.0",
        "-H",
        "Accept: application/json",
        REMOTE_OVERRIDES_URL,
    ]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let Ok(out) = cmd.output() else {
        return 0;
    };
    if !out.status.success() {
        return 0;
    }
    let raw = String::from_utf8_lossy(&out.stdout);
    let parsed = parse_remote_overrides_json(&raw);
    if parsed.is_empty() {
        return 0;
    }
    let count = parsed.len();
    if let Ok(mut guard) = remote_dongle_overrides_cache().write() {
        *guard = parsed;
    }
    let _ = std::fs::create_dir_all(app_data_dir);
    let _ = std::fs::write(app_data_dir.join(REMOTE_OVERRIDES_FILE), raw.as_bytes());
    count
}

/// Returns `true` if `(vid, pid)` is exclusively owned by a dedicated protocol enumerator
/// (Aurora, CompX/ATK/VGN/BK, ASUS ROG, X11, or a dynamic shared-dongle prober) and MUST be
/// skipped by the generic USB VID/PID loop so it can never bypass hardware ID disambiguation.
pub fn is_dedicated_enumerator_usb_device(vid: u16, pid: u16) -> bool {
    crate::hid_protocol::is_aurora_usb_device(vid, pid)
        || crate::compx_protocol::is_compx_managed_usb_device(vid, pid)
        || vid == crate::protocols::asus_rog_protocol::ASUS_ROG_VID
        || crate::protocols::keychron_protocol::is_keychron_shared_receiver(vid, pid)
        || crate::protocols::keychron_protocol::is_excluded_keyboard_or_bootloader(vid, pid)
        || (vid == crate::protocols::rawm_protocol::RAWM_HUB2_VID
            && (crate::protocols::rawm_protocol::is_excluded_rawm_pid(pid)
                || crate::protocols::rawm_protocol::is_rawm_shared_receiver(pid)))
        || crate::protocols::darmoshark_protocol::is_darmoshark_shared_dongle(vid, pid)
        || crate::protocols::waizowl_protocol::is_waizowl_shared_dongle(vid, pid)
        || (vid == crate::protocols::egg_protocol::EGG_VID
            && (crate::protocols::egg_protocol::is_egg_4k_dongle_pid(pid)
                || crate::protocols::egg_protocol::is_egg_we_dongle_pid(pid)))
        || crate::protocols::hitscan_protocol::is_hitscan_shared_dongle(vid, pid)
        || crate::protocols::pulsar_protocol::is_pulsar_shared_r8_dongle(vid, pid)
        || crate::ajazz_protocol::is_ajazz_shared_usb_device(vid, pid)
        || (vid == crate::steelseries_protocol::STEELSERIES_VID
            && crate::steelseries_protocol::is_uwb_shared_pid(pid))
        || crate::logitech_protocol::is_logitech_shared_receiver(vid, pid)
        || crate::logitech_protocol::is_logitech_shared_wired_pid(vid, pid)
        || vid == crate::protocols::royuan_protocol::ROYUAN_VID
        || vid == crate::protocols::scyrox_protocol::SCYROX_GEN2_VID
        || vid == crate::x11_protocol::X11_VENDOR_ID
        || crate::mouse_specs::is_spec_dedicated_wireless_usb_device(vid, pid)
}

/// Spec-driven generic USB HID detector for all non-Aurora / non-CompX / non-X11 brands
/// (Razer, Logitech G, Pulsar, Finalmouse, Endgame Gear, HITSCAN, Ninjutso, ZOWIE, VAXEE, etc.).
pub fn enumerate_connected_spec_usb_devices() -> Vec<ConnectedDevicePresence> {
    let Ok(api) = hidapi::HidApi::new() else {
        return Vec::new();
    };
    enumerate_connected_spec_usb_devices_with_api(&api).0
}

fn enumerate_connected_spec_usb_devices_with_api(
    api: &hidapi::HidApi,
) -> (Vec<ConnectedDevicePresence>, std::collections::HashSet<(u16, u16)>) {
    let mut by_kind: HashMap<&'static str, ConnectedDevicePresence> = HashMap::new();
    let mut seen_usb_pairs: std::collections::HashSet<(u16, u16)> = std::collections::HashSet::new();
    for d in api.device_list() {
        let path_lower = d.path().to_string_lossy().to_ascii_lowercase();
        let is_bt = matches!(d.bus_type(), hidapi::BusType::Bluetooth)
            || path_lower.contains("bthledevice")
            || path_lower.contains("bthenum")
            || path_lower.contains("{00001812-0000-1000-8000-00805f9b34fb}");
        if is_bt {
            continue;
        }
        let vid = d.vendor_id();
        let pid = d.product_id();
        if vid != 0 && pid != 0 {
            seen_usb_pairs.insert((vid, pid));
        }
        // Single-owner USB dispatch: skip every VID/PID owned by a dedicated protocol enumerator.
        if is_dedicated_enumerator_usb_device(vid, pid) {
            continue;
        }
        let pname = d.product_string();
        let Some((kind, is_wired)) =
            crate::mouse_specs::find_spec_for_usb_device(vid, pid, pname)
        else {
            continue;
        };
        let entry = by_kind.entry(kind).or_insert(ConnectedDevicePresence {
            device_kind: kind,
            dongle_connected: false,
            wired_connected: false,
            bluetooth_connected: false,
            vid,
            pid,
        });
        if is_wired {
            entry.wired_connected = true;
            entry.vid = vid;
            entry.pid = pid;
        } else {
            entry.dongle_connected = true;
        }
    }
    // Dynamic ROG Omni Receiver (0x0B05:0x1ACE) & ASUS ROG HID enumeration
    for rog in crate::protocols::asus_rog_protocol::enumerate_asus_rog_devices(&api) {
        let entry = by_kind
            .entry(rog.device_kind)
            .or_insert(ConnectedDevicePresence {
                device_kind: rog.device_kind,
                dongle_connected: false,
                wired_connected: false,
                bluetooth_connected: false,
                vid: rog.vid,
                pid: rog.pid,
            });
        if rog.connection_mode == ConnectionMode::Wired {
            entry.wired_connected = true;
            entry.vid = rog.vid;
            entry.pid = rog.pid;
        } else {
            entry.dongle_connected = true;
        }
    }
    // Dynamic Keychron / Lemokey wired & 2-stage shared receiver probing
    for (kvid, kpid, kkind) in crate::protocols::keychron_protocol::probe_connected_keychron_devices(&api) {
        if let Some(&static_kind) = crate::mouse_specs::ALL_SUPPORTED_DEVICE_KINDS
            .iter()
            .find(|&&s| s == kkind)
        {
            let is_dongle = crate::protocols::keychron_protocol::is_keychron_shared_receiver(kvid, kpid);
            let entry = by_kind.entry(static_kind).or_insert(ConnectedDevicePresence {
                device_kind: static_kind,
                dongle_connected: false,
                wired_connected: false,
                bluetooth_connected: false,
                vid: kvid,
                pid: kpid,
            });
            if is_dongle {
                entry.dongle_connected = true;
            } else {
                entry.wired_connected = true;
                entry.vid = kvid;
                entry.pid = kpid;
            }
        }
    }
    // Dynamic Darmoshark HID enumeration (Telink / Nordic MOJI / dms_v2 / Realtek / XVI / SinoWealth / Holtek)
    for dinfo in crate::protocols::darmoshark_protocol::DarmosharkHidClient::detect_devices(&api) {
        if let Some(&static_kind) = crate::mouse_specs::ALL_SUPPORTED_DEVICE_KINDS
            .iter()
            .find(|&&s| s == dinfo.device_kind)
        {
            let entry = by_kind.entry(static_kind).or_insert(ConnectedDevicePresence {
                device_kind: static_kind,
                dongle_connected: false,
                wired_connected: false,
                bluetooth_connected: false,
                vid: dinfo.vid,
                pid: dinfo.pid,
            });
            if dinfo.connection_mode == ConnectionMode::Wired {
                entry.wired_connected = true;
                entry.vid = dinfo.vid;
                entry.pid = dinfo.pid;
            } else {
                entry.dongle_connected = true;
            }
        }
    }
    // Dynamic SteelSeries UWB (0x1038:0x1880 / 0x1882) 0xC4 model enumeration
    for (ss_kind, ss_vid, ss_pid, ss_mode) in
        crate::steelseries_protocol::SteelSeriesHidClient::enumerate_uwb_devices(&api)
    {
        let entry = by_kind.entry(ss_kind).or_insert(ConnectedDevicePresence {
            device_kind: ss_kind,
            dongle_connected: false,
            wired_connected: false,
            bluetooth_connected: false,
            vid: ss_vid,
            pid: ss_pid,
        });
        if ss_mode == ConnectionMode::Wired {
            entry.wired_connected = true;
        } else {
            entry.dongle_connected = true;
        }
    }
    // Dynamic Logitech shared LIGHTSPEED receiver (0xC53F / 0xC547 / 0xC539) DeviceNameType (0x0005)
    for (logi_kind, logi_vid, logi_pid) in
        crate::logitech_protocol::LogitechHidClient::enumerate_shared_receiver_devices(&api)
    {
        let entry = by_kind.entry(logi_kind).or_insert(ConnectedDevicePresence {
            device_kind: logi_kind,
            dongle_connected: false,
            wired_connected: false,
            bluetooth_connected: false,
            vid: logi_vid,
            pid: logi_pid,
        });
        entry.dongle_connected = true;
    }
    // Dynamic Logitech shared wired USB-C (0x046D:0xC09B) DeviceNameType (0x0005)
    for (logi_kind, logi_vid, logi_pid) in
        crate::logitech_protocol::LogitechHidClient::enumerate_shared_wired_devices(&api)
    {
        let entry = by_kind.entry(logi_kind).or_insert(ConnectedDevicePresence {
            device_kind: logi_kind,
            dongle_connected: false,
            wired_connected: false,
            bluetooth_connected: false,
            vid: logi_vid,
            pid: logi_pid,
        });
        entry.wired_connected = true;
        entry.vid = logi_vid;
        entry.pid = logi_pid;
    }
    // Dynamic RAWM HUB 2.0 shared receiver identity probing (0x01 query -> pi)
    for (rvid, rpid, rkind, r_is_wired) in
        crate::protocols::rawm_protocol::RawmHidClient::detect_connected_rawm_devices(&api)
    {
        let entry = by_kind.entry(rkind).or_insert(ConnectedDevicePresence {
            device_kind: rkind,
            dongle_connected: false,
            wired_connected: false,
            bluetooth_connected: false,
            vid: rvid,
            pid: rpid,
        });
        if r_is_wired {
            entry.wired_connected = true;
            entry.vid = rvid;
            entry.pid = rpid;
        } else {
            entry.dongle_connected = true;
        }
    }
    // Dynamic Waizowl OwlNest shared 1K/8K dongle probing (0x0727 / 0x0728 -> DeviceID)
    for (wvid, wpid, wkind, wmode) in
        crate::protocols::waizowl_protocol::WaizowlHidClient::detect_connected_waizowl_devices(&api)
    {
        let entry = by_kind.entry(wkind).or_insert(ConnectedDevicePresence {
            device_kind: wkind,
            dongle_connected: false,
            wired_connected: false,
            bluetooth_connected: false,
            vid: wvid,
            pid: wpid,
        });
        if wmode == ConnectionMode::Wired {
            entry.wired_connected = true;
            entry.vid = wvid;
            entry.pid = wpid;
        } else {
            entry.dongle_connected = true;
        }
    }
    // Dynamic Endgame Gear 4K & WE shared dongle mouse probing
    for (evid, epid, ekind) in crate::protocols::egg_protocol::EggHidClient::detect_connected_egg_4k_devices(&api)
        .into_iter()
        .chain(crate::protocols::egg_protocol::EggHidClient::detect_connected_egg_we_devices(&api))
    {
        let entry = by_kind.entry(ekind).or_insert(ConnectedDevicePresence {
            device_kind: ekind,
            dongle_connected: false,
            wired_connected: false,
            bluetooth_connected: false,
            vid: evid,
            pid: epid,
        });
        entry.dongle_connected = true;
    }
    // Dynamic MCHOSE Classic / V3 (mouse_vid, mouse_pid) disambiguation
    for (mvid, mpid, mkind, m_is_wired) in
        crate::protocols::mchose_protocol::MchoseHidClient::detect_connected_mchose_devices(&api)
    {
        let entry = by_kind.entry(mkind).or_insert(ConnectedDevicePresence {
            device_kind: mkind,
            dongle_connected: false,
            wired_connected: false,
            bluetooth_connected: false,
            vid: mvid,
            pid: mpid,
        });
        if m_is_wired {
            entry.wired_connected = true;
            entry.vid = mvid;
            entry.pid = mpid;
        } else {
            entry.dongle_connected = true;
        }
    }
    // Dynamic HITSCAN shared 8K dongle Gen1 vs Gen2 XVI probing (0x3770:0x0300)
    if let Some(hkind) =
        crate::protocols::hitscan_protocol::HitscanHidClient::detect_connected_hitscan_dongle(&api)
    {
        let entry = by_kind.entry(hkind).or_insert(ConnectedDevicePresence {
            device_kind: hkind,
            dongle_connected: false,
            wired_connected: false,
            bluetooth_connected: false,
            vid: crate::protocols::hitscan_protocol::HITSCAN_VID,
            pid: crate::protocols::hitscan_protocol::HITSCAN_SHARED_8K_PID,
        });
        entry.dongle_connected = true;
    }
    // Dynamic Pulsar Report-8 R8_CMD_IDENTIFY (0x01) probing for shared 0x3710:0x5406 & 0x3554:0xF507/08/09
    for (pvid, ppid, pkind, p_is_wired) in
        crate::protocols::pulsar_protocol::PulsarHidClient::detect_connected_pulsar_r8_devices(&api)
    {
        let entry = by_kind.entry(pkind).or_insert(ConnectedDevicePresence {
            device_kind: pkind,
            dongle_connected: false,
            wired_connected: false,
            bluetooth_connected: false,
            vid: pvid,
            pid: ppid,
        });
        if p_is_wired {
            entry.wired_connected = true;
            entry.vid = pvid;
            entry.pid = ppid;
        } else {
            entry.dongle_connected = true;
        }
    }
    // Dynamic Royuan (0x3151) GET_USB_VERSION (0x8F) device ID probing
    for (rv_vid, rv_pid, rv_kind, rv_is_wired) in
        crate::protocols::royuan_protocol::RoyuanHidClient::detect_connected_royuan_devices(&api)
    {
        let entry = by_kind.entry(rv_kind).or_insert(ConnectedDevicePresence {
            device_kind: rv_kind,
            dongle_connected: false,
            wired_connected: false,
            bluetooth_connected: false,
            vid: rv_vid,
            pid: rv_pid,
        });
        if rv_is_wired {
            entry.wired_connected = true;
            entry.vid = rv_vid;
            entry.pid = rv_pid;
        } else {
            entry.dongle_connected = true;
        }
    }
    // Dynamic Scyrox Gen 2 (0x395A) enumeration
    for (svid, spid, skind, s_is_wired) in
        crate::protocols::scyrox_protocol::detect_connected_scyrox_gen2_devices(&api)
    {
        let entry = by_kind.entry(skind).or_insert(ConnectedDevicePresence {
            device_kind: skind,
            dongle_connected: false,
            wired_connected: false,
            bluetooth_connected: false,
            vid: svid,
            pid: spid,
        });
        if s_is_wired {
            entry.wired_connected = true;
            entry.vid = svid;
            entry.pid = spid;
        } else {
            entry.dongle_connected = true;
        }
    }
    // Dynamic AJAZZ enumeration (DriverX dev_id, YJX2012 fw_id, dongle VIDs 0x249A / 0xA8A5 / 0xA8A9)
    for aj_info in crate::ajazz_protocol::AjazzHidClient::detect_devices(&api) {
        if let Some(&static_kind) = crate::mouse_specs::ALL_SUPPORTED_DEVICE_KINDS
            .iter()
            .find(|&&s| s == aj_info.device_kind)
        {
            let entry = by_kind.entry(static_kind).or_insert(ConnectedDevicePresence {
                device_kind: static_kind,
                dongle_connected: false,
                wired_connected: false,
                bluetooth_connected: false,
                vid: aj_info.vid,
                pid: aj_info.pid,
            });
            if aj_info.connection_mode == ConnectionMode::Wired {
                entry.wired_connected = true;
                entry.vid = aj_info.vid;
                entry.pid = aj_info.pid;
            } else {
                entry.dongle_connected = true;
            }
        }
    }
    let mut list: Vec<ConnectedDevicePresence> = by_kind.into_values().collect();
    list.sort_by_key(|p| p.device_kind);
    (list, seen_usb_pairs)
}

/// Enumerates ALL physically connected supported mice across every supported protocol family.
pub fn enumerate_all_connected_devices() -> Vec<ConnectedDevicePresence> {
    let mut list = MayaHidClient::enumerate_connected_aurora_devices();

    for compx in CompxHidClient::enumerate_connected_compx_devices() {
        if let Some(existing) = list.iter_mut().find(|d| d.device_kind == compx.device_kind) {
            existing.dongle_connected |= compx.dongle_connected;
            existing.wired_connected |= compx.wired_connected;
        } else {
            list.push(compx);
        }
    }

    for (x11_kind, x11_dongle, x11_wired, x11_pid) in X11HidClient::detect_connected_devices() {
        if let Some(existing) = list.iter_mut().find(|d| d.device_kind == x11_kind) {
            existing.dongle_connected |= x11_dongle;
            existing.wired_connected |= x11_wired;
        } else {
            list.push(ConnectedDevicePresence {
                device_kind: x11_kind,
                dongle_connected: x11_dongle,
                wired_connected: x11_wired,
                bluetooth_connected: false,
                vid: crate::x11_protocol::X11_VENDOR_ID,
                pid: x11_pid,
            });
        }
    }

    // Spec-driven USB HID detection covering Razer, Logitech G, Pulsar, Finalmouse,
    // Endgame Gear, HITSCAN, Ninjutso, ZOWIE, VAXEE, and non-CompX Attack Shark devices.
    let (spec_usb, seen_usb_pairs) = if let Ok(api) = hidapi::HidApi::new() {
        enumerate_connected_spec_usb_devices_with_api(&api)
    } else {
        (Vec::new(), std::collections::HashSet::new())
    };
    for usb in spec_usb {
        if let Some(existing) = list.iter_mut().find(|d| d.device_kind == usb.device_kind) {
            existing.dongle_connected |= usb.dongle_connected;
            existing.wired_connected |= usb.wired_connected;
        } else {
            list.push(usb);
        }
    }

    // Apply saved user overrides (local first, then confirmed remote overrides) for unresolved shared dongles
    let local_overrides = dongle_overrides_cache().read().ok().map(|g| g.clone()).unwrap_or_default();
    let remote_overrides = remote_dongle_overrides_cache().read().ok().map(|g| g.clone()).unwrap_or_default();
    if !local_overrides.is_empty() || !remote_overrides.is_empty() {
        let resolved_pairs: std::collections::HashSet<(u16, u16)> = list
            .iter()
            .filter(|d| d.vid != 0 && d.pid != 0)
            .map(|d| (d.vid, d.pid))
            .collect();
        for &(vid, pid) in &seen_usb_pairs {
            if resolved_pairs.contains(&(vid, pid)) {
                continue;
            }
            let override_kind_opt = local_overrides
                .get(&(vid, pid))
                .copied()
                .or_else(|| remote_overrides.get(&(vid, pid)).copied());
            if let Some(override_kind) = override_kind_opt {
                if !crate::mouse_specs::is_wireless_receiver_pid_for_kind(override_kind, vid, pid)
                {
                    continue;
                }
                if let Some(existing) = list.iter_mut().find(|d| d.device_kind == override_kind) {
                    existing.dongle_connected = true;
                } else {
                    list.push(ConnectedDevicePresence {
                        device_kind: override_kind,
                        dongle_connected: true,
                        wired_connected: false,
                        bluetooth_connected: false,
                        vid,
                        pid,
                    });
                }
            }
        }
    }

    // Spec-driven generic Bluetooth HID / BLE HOGP detection
    for bt in MayaHidClient::enumerate_connected_bluetooth_devices() {
        if let Some(existing) = list.iter_mut().find(|d| d.device_kind == bt.device_kind) {
            existing.bluetooth_connected = true;
        } else {
            list.push(bt);
        }
    }

    list
}

/// Auto-registers any newly connected supported mouse into the collection and updates `last_connected_at`.
/// Returns `true` if `persisted` was modified.
pub fn reconcile_connected_devices(
    persisted: &mut CollectionPersistedState,
    connected: &[ConnectedDevicePresence],
    now: u64,
) -> bool {
    let mut changed = false;
    for dev in connected {
        if let Some(entry) = persisted
            .devices
            .iter_mut()
            .find(|e| e.device_kind == dev.device_kind)
        {
            let mode = if dev.wired_connected {
                ConnectionMode::Wired
            } else if dev.dongle_connected {
                ConnectionMode::Wireless24G
            } else {
                ConnectionMode::Bluetooth
            };
            if entry.last_connection_mode != Some(mode) {
                entry.last_connection_mode = Some(mode);
                changed = true;
            }
            if entry.last_connected_at.unwrap_or(0).saturating_add(30) <= now {
                entry.last_connected_at = Some(now);
                changed = true;
            }
        } else {
            let spec = get_spec_for_device(dev.device_kind);
            let mode = if dev.wired_connected {
                ConnectionMode::Wired
            } else if dev.dongle_connected {
                ConnectionMode::Wireless24G
            } else {
                ConnectionMode::Bluetooth
            };
            persisted.devices.push(CollectionDeviceEntry {
                device_kind: dev.device_kind.to_string(),
                display_name: spec.resolve_display_name(None, None),
                brand: spec.brand_name().to_string(),
                eid: None,
                custom_image_path: None,
                preset_image_url: None,
                preset_label: None,
                is_favorite: false,
                added_at: now,
                last_connected_at: Some(now),
                last_battery_percent: None,
                last_is_charging: false,
                last_connection_mode: Some(mode),
            });
            changed = true;
        }
    }
    changed
}

/// Records a fresh battery reading for a device in both live memory and persisted cache.
/// Never overwrites last known battery % with 0 (sleep protection).
pub fn record_battery_reading(
    runtime: &mut CollectionRuntime,
    device_kind: &str,
    battery_percent: u8,
    is_charging: bool,
    connection_mode: ConnectionMode,
) -> bool {
    if battery_percent == 0 || battery_percent > 100 {
        return false;
    }
    runtime.live_batteries.insert(
        device_kind.to_string(),
        LiveDeviceBattery {
            battery_percent,
            is_charging,
            connection_mode,
        },
    );
    let mut persisted_changed = false;
    if let Some(entry) = runtime
        .persisted
        .devices
        .iter_mut()
        .find(|d| d.device_kind == device_kind)
    {
        if entry.last_battery_percent != Some(battery_percent)
            || entry.last_is_charging != is_charging
            || entry.last_connection_mode != Some(connection_mode)
        {
            entry.last_battery_percent = Some(battery_percent);
            entry.last_is_charging = is_charging;
            entry.last_connection_mode = Some(connection_mode);
            persisted_changed = true;
        }
    }
    persisted_changed
}

pub fn add_device_manually(
    persisted: &mut CollectionPersistedState,
    device_kind: &str,
    now: u64,
) -> Result<bool, String> {
    if !ALL_SUPPORTED_DEVICE_KINDS.contains(&device_kind) {
        return Err(format!("Unsupported device_kind: {device_kind}"));
    }
    if persisted.devices.iter().any(|d| d.device_kind == device_kind) {
        return Ok(false);
    }
    let spec = get_spec_for_device(device_kind);
    persisted.devices.push(CollectionDeviceEntry {
        device_kind: device_kind.to_string(),
        display_name: spec.resolve_display_name(None, None),
        brand: spec.brand_name().to_string(),
        eid: None,
        custom_image_path: None,
        preset_image_url: None,
        preset_label: None,
        is_favorite: false,
        added_at: now,
        last_connected_at: None,
        last_battery_percent: None,
        last_is_charging: false,
        last_connection_mode: None,
    });
    Ok(true)
}

/// Records the hardware edition/color ID (`EID`) for a collection device.
/// Keys entries by `(device_kind, eid)` so multiple editions of the same model coexist
/// as separate cards:
/// - If `(device_kind, Some(eid))` already exists, keeps it as-is.
/// - Else if `(device_kind, None)` exists, upgrades it in place to `Some(eid)`.
/// - Else creates a new `CollectionDeviceEntry` for this edition.
pub fn record_device_eid(
    persisted: &mut CollectionPersistedState,
    device_kind: &str,
    eid: u16,
) -> bool {
    if eid == 0 || eid == 0xFFFF {
        return false;
    }
    if persisted
        .devices
        .iter()
        .any(|d| d.device_kind == device_kind && d.eid == Some(eid))
    {
        return false;
    }
    if let Some(entry) = persisted
        .devices
        .iter_mut()
        .find(|d| d.device_kind == device_kind && d.eid.is_none())
    {
        let spec = get_spec_for_device(device_kind);
        entry.eid = Some(eid);
        entry.display_name = spec.resolve_display_name(Some(eid), entry.preset_label.as_deref());
        sync_edition_label_cache(persisted);
        return true;
    }
    let spec = get_spec_for_device(device_kind);
    let display_name = spec.resolve_display_name(Some(eid), None);
    let now = now_unix_secs();
    persisted.devices.push(CollectionDeviceEntry {
        device_kind: device_kind.to_string(),
        display_name,
        brand: spec.brand_name().to_string(),
        eid: Some(eid),
        custom_image_path: None,
        preset_image_url: None,
        preset_label: None,
        is_favorite: false,
        added_at: now,
        last_connected_at: Some(now),
        last_battery_percent: None,
        last_is_charging: false,
        last_connection_mode: None,
    });
    sync_edition_label_cache(persisted);
    true
}

/// Returns true when hardware uniquely identifies the edition / colorway
/// (e.g. a resolved `spec.editions` entry or a known WLMOUSE EID shell variant).
pub fn is_edition_locked_by_hardware(
    spec: &crate::mouse_specs::MouseSpec,
    eid: Option<u16>,
) -> bool {
    let Some(id) = eid else {
        return false;
    };
    let is_known_shell_variant =
        (65281..=65284).contains(&id) && spec.device_kind.starts_with("wlmouse-");
    spec.edition_label_for_eid(Some(id)).is_some() || is_known_shell_variant
}

/// Resolves edition-specific official WebP URL when a known EID image exists,
/// falling back to the model's default official WebP URL.
pub fn resolve_edition_image_url(
    spec: &crate::mouse_specs::MouseSpec,
    eid: Option<u16>,
) -> String {
    if let Some(id) = eid {
        if is_edition_locked_by_hardware(spec, Some(id)) {
            return format!("/mouse-images/{}-eid{}.webp", spec.device_kind, id);
        }
    }
    spec.effective_image_url()
}

pub fn set_preset_image_url(
    persisted: &mut CollectionPersistedState,
    device_kind: &str,
    eid: Option<u16>,
    url: Option<String>,
    preset_label: Option<String>,
) -> Result<bool, String> {
    if let Some(ref u) = url {
        const REMOTE_PREFIX: &str = "https://mouse-deck.dr3ko.workers.dev/mouse-images/";
        const LOCAL_PREFIX: &str = "/mouse-images/";
        let rest = u
            .strip_prefix(REMOTE_PREFIX)
            .or_else(|| u.strip_prefix(LOCAL_PREFIX))
            .ok_or_else(|| {
                "Preset image URL must start with https://mouse-deck.dr3ko.workers.dev/mouse-images/ or /mouse-images/".to_string()
            })?;
        if rest.is_empty() || u.contains("..") || u.chars().any(char::is_whitespace) {
            return Err("Invalid preset image URL".to_string());
        }
    }

    let normalized_label = if url.is_some() {
        preset_label
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    } else {
        None
    };

    let target_idx = if let Some(target_eid) = eid {
        persisted
            .devices
            .iter()
            .position(|d| d.device_kind == device_kind && d.eid == Some(target_eid))
            .or_else(|| {
                persisted
                    .devices
                    .iter()
                    .position(|d| d.device_kind == device_kind)
            })
    } else {
        persisted
            .devices
            .iter()
            .position(|d| d.device_kind == device_kind && d.eid.is_none())
            .or_else(|| {
                persisted
                    .devices
                    .iter()
                    .position(|d| d.device_kind == device_kind)
            })
    };

    let Some(idx) = target_idx else {
        return Ok(false);
    };

    let entry = &mut persisted.devices[idx];
    if entry.preset_image_url == url && entry.preset_label == normalized_label {
        return Ok(false);
    }
    let spec = get_spec_for_device(&entry.device_kind);
    entry.preset_image_url = url;
    entry.preset_label = normalized_label;
    entry.display_name = spec.resolve_display_name(entry.eid, entry.preset_label.as_deref());
    sync_edition_label_cache(persisted);
    Ok(true)
}

pub fn set_favorite(persisted: &mut CollectionPersistedState, target_kind: Option<&str>) {
    for entry in &mut persisted.devices {
        entry.is_favorite = target_kind.is_some_and(|k| entry.device_kind == k);
    }
}

pub fn remove_device(persisted: &mut CollectionPersistedState, target_kind: &str) -> bool {
    let before = persisted.devices.len();
    persisted.devices.retain(|d| d.device_kind != target_kind);
    if persisted.active_device_kind.as_deref() == Some(target_kind) {
        persisted.active_device_kind = None;
        persisted.in_collection_view = true;
    }
    persisted.devices.len() != before
}

pub fn copy_custom_image(
    app_data_dir: &Path,
    device_kind: &str,
    source_path: &Path,
) -> Result<String, String> {
    let meta = fs::metadata(source_path).map_err(|e| format!("Failed to read image: {e}"))?;
    if meta.len() == 0 || meta.len() > MAX_CUSTOM_IMAGE_BYTES {
        return Err("Image file must be non-empty and under 4 MB.".to_string());
    }
    let ext = source_path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if !matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp") {
        return Err("Only PNG, JPG, and WebP images are supported.".to_string());
    }
    let safe_kind: String = device_kind
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    let dir = custom_images_dir(app_data_dir);
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create custom_images dir: {e}"))?;
    let dest = dir.join(format!("{safe_kind}.{ext}"));
    fs::copy(source_path, &dest).map_err(|e| format!("Failed to copy image: {e}"))?;
    Ok(dest.to_string_lossy().to_string())
}

fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((input.len() + 2) / 3 * 4);
    let mut i = 0;
    while i < input.len() {
        let b0 = input[i];
        let b1 = if i + 1 < input.len() { input[i + 1] } else { 0 };
        let b2 = if i + 2 < input.len() { input[i + 2] } else { 0 };
        out.push(TABLE[(b0 >> 2) as usize] as char);
        out.push(TABLE[(((b0 & 0x03) << 4) | (b1 >> 4)) as usize] as char);
        if i + 1 < input.len() {
            out.push(TABLE[(((b1 & 0x0F) << 2) | (b2 >> 6)) as usize] as char);
        } else {
            out.push('=');
        }
        if i + 2 < input.len() {
            out.push(TABLE[(b2 & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        i += 3;
    }
    out
}

pub fn load_custom_image_data_url(path_str: &str) -> Option<String> {
    let path = Path::new(path_str);
    let bytes = fs::read(path).ok()?;
    if bytes.is_empty() || bytes.len() as u64 > MAX_CUSTOM_IMAGE_BYTES {
        return None;
    }
    let mime = match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("png") => "image/png",
        Some("webp") => "image/webp",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        _ => return None,
    };
    Some(format!("data:{mime};base64,{}", encode_base64(&bytes)))
}

pub fn build_catalog() -> Vec<SupportedDeviceCatalogItem> {
    static CATALOG_CACHE: OnceLock<Vec<SupportedDeviceCatalogItem>> = OnceLock::new();
    CATALOG_CACHE
        .get_or_init(|| {
            ALL_SUPPORTED_DEVICE_KINDS
                .iter()
                .map(|kind| {
                    let spec = crate::mouse_specs::builtin_spec_ref(kind)
                        .cloned()
                        .unwrap_or_else(|| get_spec_for_device(kind));
                    SupportedDeviceCatalogItem {
                        device_kind: spec.device_kind.clone(),
                        display_name: spec.display_name.clone(),
                        brand: spec.brand_name().to_string(),
                        sensor: spec.sensor.clone(),
                        max_polling_hz_wireless: spec.max_polling_hz_wireless,
                        image_url: spec.effective_image_url(),
                        spec,
                    }
                })
                .collect()
        })
        .clone()
}

pub fn build_snapshot(
    runtime: &CollectionRuntime,
    connected: &[ConnectedDevicePresence],
) -> CollectionSnapshot {
    let connected_map: HashMap<&str, &ConnectedDevicePresence> = connected
        .iter()
        .map(|d| (d.device_kind, d))
        .collect();

    let mut devices: Vec<CollectionDeviceView> = runtime
        .persisted
        .devices
        .iter()
        .map(|entry| {
            let spec = get_spec_for_device(&entry.device_kind);
            let presence = connected_map.get(entry.device_kind.as_str()).copied();
            let online = presence.is_some();
            let dongle_connected = presence.map(|p| p.dongle_connected).unwrap_or(false);
            let wired_connected = presence.map(|p| p.wired_connected).unwrap_or(false);
            let bluetooth_connected = presence.map(|p| p.bluetooth_connected).unwrap_or(false);
            let live = runtime.live_batteries.get(&entry.device_kind);
            let connection_mode = if let Some(p) = presence {
                Some(if p.wired_connected {
                    ConnectionMode::Wired
                } else if p.dongle_connected {
                    ConnectionMode::Wireless24G
                } else {
                    ConnectionMode::Bluetooth
                })
            } else {
                entry.last_connection_mode
            };
            let wired_only = spec.is_wired_only();
            let battery_percent = if wired_only {
                None
            } else {
                live.map(|l| l.battery_percent)
                    .or(entry.last_battery_percent)
            };
            let is_charging = if wired_only {
                false
            } else if online {
                live.map(|l| l.is_charging).unwrap_or(entry.last_is_charging)
            } else {
                false
            };
            let custom_data_url = entry
                .custom_image_path
                .as_deref()
                .and_then(load_custom_image_data_url);
            let has_custom_image = custom_data_url.is_some() || entry.preset_image_url.is_some();
            let image_url = entry
                .preset_image_url
                .clone()
                .unwrap_or_else(|| resolve_edition_image_url(&spec, entry.eid));
            let edition_label = spec
                .resolve_edition_label(entry.eid, entry.preset_label.as_deref())
                .map(|s| s.to_string());
            let edition_locked_by_hardware = is_edition_locked_by_hardware(&spec, entry.eid);
            let display_name = spec.format_full_display_name(edition_label.as_deref());

            CollectionDeviceView {
                device_kind: entry.device_kind.clone(),
                display_name,
                brand: spec.brand_name().to_string(),
                eid: entry.eid,
                edition_label,
                edition_locked_by_hardware,
                image_url,
                preset_image_url: entry.preset_image_url.clone(),
                custom_image_data_url: custom_data_url,
                has_custom_image,
                is_favorite: entry.is_favorite,
                is_active: runtime.persisted.active_device_kind.as_deref()
                    == Some(entry.device_kind.as_str()),
                online,
                dongle_connected,
                wired_connected,
                bluetooth_connected,
                connection_mode,
                battery_percent,
                is_charging,
                sensor: spec.sensor.clone(),
                max_polling_hz_wireless: spec.max_polling_hz_wireless,
                last_connected_at: entry.last_connected_at,
                spec,
            }
        })
        .collect();

    // Sort: Favorite first, then Online first, then Active, then display name
    devices.sort_by(|a, b| {
        b.is_favorite
            .cmp(&a.is_favorite)
            .then_with(|| b.online.cmp(&a.online))
            .then_with(|| b.is_active.cmp(&a.is_active))
            .then_with(|| a.display_name.cmp(&b.display_name))
    });

    CollectionSnapshot {
        devices,
        active_device_kind: runtime.persisted.active_device_kind.clone(),
        in_collection_view: runtime.persisted.in_collection_view,
        catalog: build_catalog(),
    }
}

/// Stage 2 background battery probe for a single non-active connected mouse.
/// Returns `Some((is_charging, battery_percent, connection_mode, eid))` on success.
pub fn probe_background_battery(device_kind: &str) -> Option<(bool, u8, ConnectionMode, Option<u16>)> {
    let spec = get_spec_for_device(device_kind);
    if spec.is_wired_only() {
        return None;
    }
    match spec.protocol.as_str() {
        "aurora" => MayaHidClient::probe_battery_for_kind(device_kind),
        "razer" => crate::razer_protocol::RazerHidClient::probe_battery_for_kind(device_kind),
        "logitech_hidpp" => {
            crate::logitech_protocol::LogitechHidClient::probe_battery_for_kind(device_kind)
        }
        "pulsar" => crate::pulsar_protocol::PulsarHidClient::probe_battery_for_kind(device_kind),
        "hitscan" => crate::hitscan_protocol::HitscanHidClient::probe_battery_for_kind(device_kind),
        "endgame_gear" => crate::egg_protocol::EggHidClient::probe_battery_for_kind(device_kind),
        "finalmouse" => {
            crate::finalmouse_protocol::FinalmouseHidClient::probe_battery_for_kind(device_kind)
        }
        "ninjutso" => {
            crate::ninjutso_protocol::NinjutsoHidClient::connect_for_kind(device_kind, None)
                .ok()
                .and_then(|c| {
                    let mode = c.info.connection_mode;
                    c.get_battery().map(|(chg, pct)| (chg, pct, mode, None))
                })
        }
        "royuan" => crate::royuan_protocol::RoyuanHidClient::connect_for_kind(device_kind, None)
            .ok()
            .and_then(|c| {
                let mode = c.info.connection_mode;
                c.get_battery().map(|(chg, pct)| (chg, pct, mode, None))
            }),
        "inzone" => crate::inzone_protocol::InzoneHidClient::probe_battery_for_kind(device_kind),
        "scyrox_gen2" => {
            crate::scyrox_protocol::ScyroxHidClient::probe_battery_for_kind(device_kind, None)
        }
        "steelseries" => {
            crate::steelseries_protocol::SteelSeriesHidClient::probe_battery_for_kind(device_kind)
        }
        "wallhack" => {
            crate::wallhack_protocol::WallhackHidClient::probe_battery_for_kind(device_kind)
        }
        "waizowl" => {
            crate::waizowl_protocol::WaizowlHidClient::probe_battery_for_kind(device_kind)
        }
        "vgn" => {
            crate::protocols::vgn_protocol::VgnHidClient::probe_battery_for_kind(device_kind)
        }
        "pwnage" => {
            crate::protocols::pwnage_protocol::PwnageHidClient::probe_battery_for_kind(device_kind)
        }
        "mchose" => {
            crate::protocols::mchose_protocol::MchoseHidClient::probe_battery_for_kind(device_kind)
        }
        "asus_rog" => {
            crate::protocols::asus_rog_protocol::AsusRogHidConnection::probe_battery_for_kind(
                device_kind,
            )
        }
        "rawm_hub2" => {
            crate::rawm_protocol::RawmHidClient::probe_battery_for_kind(device_kind)
        }
        "gwolves" => {
            crate::protocols::gwolves_protocol::GwolvesHidClient::probe_battery_for_kind(
                device_kind,
            )
        }
        "darmoshark" => {
            let api = hidapi::HidApi::new().ok()?;
            let info = crate::protocols::darmoshark_protocol::DarmosharkHidClient::detect_devices(&api)
                .into_iter()
                .find(|d| d.device_kind == device_kind)?;
            let mode = info.connection_mode;
            let client = crate::protocols::darmoshark_protocol::DarmosharkHidClient::open(&api, info).ok()?;
            let st = client.get_status().ok()?;
            let pct = st.battery_percent?;
            Some((st.is_charging, pct, mode, None))
        }
        "ajazz" => crate::ajazz_protocol::AjazzHidClient::connect_for_kind(device_kind, None)
            .ok()
            .and_then(|c| {
                let mode = c.info.connection_mode;
                c.get_battery().map(|(chg, pct)| (chg, pct, mode, None))
            }),
        // CompX / X11 use stateful interrupt channels best probed when active; driverless has no HID battery.
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn collection_auto_register_favorite_and_startup_resolution() {
        let mut persisted = CollectionPersistedState::default();
        let connected = vec![
            ConnectedDevicePresence {
                device_kind: "lamzu-maya",
                dongle_connected: true,
                wired_connected: false,
                bluetooth_connected: false,
                vid: 0x37B0,
                pid: 0x0015,
            },
            ConnectedDevicePresence {
                device_kind: "wlmouse-beast-x-pro",
                dongle_connected: true,
                wired_connected: false,
                bluetooth_connected: false,
                vid: 0x36A7,
                pid: 0xA870,
            },
        ];

        assert!(reconcile_connected_devices(&mut persisted, &connected, 1000));
        assert_eq!(persisted.devices.len(), 2);
        assert_eq!(persisted.devices[0].brand, "LAMZU");
        assert_eq!(persisted.devices[1].brand, "WLMOUSE");

        // Favorite is strictly exclusive (1 mouse max)
        set_favorite(&mut persisted, Some("lamzu-maya"));
        assert!(persisted.devices.iter().find(|d| d.device_kind == "lamzu-maya").unwrap().is_favorite);
        set_favorite(&mut persisted, Some("wlmouse-beast-x-pro"));
        assert!(!persisted.devices.iter().find(|d| d.device_kind == "lamzu-maya").unwrap().is_favorite);
        assert!(persisted.devices.iter().find(|d| d.device_kind == "wlmouse-beast-x-pro").unwrap().is_favorite);

        // Startup behavior: favorite jumps directly to favorite mouse
        resolve_startup_view(&mut persisted, "favorite");
        assert_eq!(persisted.active_device_kind.as_deref(), Some("wlmouse-beast-x-pro"));
        assert!(!persisted.in_collection_view);

        // Startup behavior: collection always lands in collection view
        resolve_startup_view(&mut persisted, "collection");
        assert!(persisted.in_collection_view);

        // Startup behavior: last_active preserves collection view if user exited in collection view
        resolve_startup_view(&mut persisted, "last_active");
        assert!(persisted.in_collection_view);

        // Startup behavior: last_active resumes active mouse directly if user exited on mouse view
        persisted.in_collection_view = false;
        resolve_startup_view(&mut persisted, "last_active");
        assert!(!persisted.in_collection_view);
        assert_eq!(persisted.active_device_kind.as_deref(), Some("wlmouse-beast-x-pro"));

        // Removing active mouse clears active and returns to collection
        assert!(remove_device(&mut persisted, "wlmouse-beast-x-pro"));
        assert_eq!(persisted.active_device_kind, None);
        assert!(persisted.in_collection_view);
    }

    #[test]
    fn sleep_zero_percent_preserves_last_known_battery() {
        let mut runtime = CollectionRuntime::default();
        add_device_manually(&mut runtime.persisted, "wlmouse-beast-x-v2", 100).unwrap();
        assert!(record_battery_reading(
            &mut runtime,
            "wlmouse-beast-x-v2",
            74,
            false,
            ConnectionMode::Wireless24G
        ));
        // 0% sleep reading must be ignored
        assert!(!record_battery_reading(
            &mut runtime,
            "wlmouse-beast-x-v2",
            0,
            false,
            ConnectionMode::Wireless24G
        ));
        assert_eq!(runtime.persisted.devices[0].last_battery_percent, Some(74));
    }

    #[test]
    fn multi_edition_cards_coexist_and_upgrade_from_none() {
        let mut runtime = CollectionRuntime::default();
        // Initial auto-registration has eid = None
        let connected = vec![ConnectedDevicePresence {
            device_kind: "lamzu-maya",
            dongle_connected: true,
            wired_connected: false,
            bluetooth_connected: false,
            vid: 0x37B0,
            pid: 0x0015,
        }];
        assert!(reconcile_connected_devices(&mut runtime.persisted, &connected, 1000));
        assert_eq!(runtime.persisted.devices.len(), 1);
        assert_eq!(runtime.persisted.devices[0].eid, None);

        // First EID upgrades the None entry in place without duplicating
        assert!(record_device_eid(&mut runtime.persisted, "lamzu-maya", 1));
        assert_eq!(runtime.persisted.devices.len(), 1);
        assert_eq!(runtime.persisted.devices[0].eid, Some(1));
        assert_eq!(
            runtime.persisted.devices[0].display_name,
            "LAMZU MAYA 8K — Light Pink"
        );

        // Recording the same EID again is a no-op
        assert!(!record_device_eid(&mut runtime.persisted, "lamzu-maya", 1));
        assert_eq!(runtime.persisted.devices.len(), 1);

        // Connecting a second edition (e.g. Purple Shadow, eid = 4) creates a separate card
        assert!(record_device_eid(&mut runtime.persisted, "lamzu-maya", 4));
        assert_eq!(runtime.persisted.devices.len(), 2);
        assert_eq!(runtime.persisted.devices[1].eid, Some(4));
        assert_eq!(
            runtime.persisted.devices[1].display_name,
            "LAMZU MAYA 8K — Purple Shadow"
        );

        // Snapshot exposes both cards with distinct edition image URLs
        let snap = build_snapshot(&runtime, &connected);
        assert_eq!(snap.devices.len(), 2);
        let urls: Vec<&str> = snap.devices.iter().map(|d| d.image_url.as_str()).collect();
        assert!(urls.contains(&"/mouse-images/lamzu-maya-eid1.webp"));
        assert!(urls.contains(&"/mouse-images/lamzu-maya-eid4.webp"));

        // Fnatic MAYA X EID=255 resolves official edition label and bundled image
        let maya_x = get_spec_for_device("lamzu-maya-x");
        assert_eq!(
            maya_x.edition_label_for_eid(Some(255)),
            Some("FNATIC SPECIAL EDITION")
        );
        assert_eq!(
            resolve_edition_image_url(&maya_x, Some(255)),
            "/mouse-images/lamzu-maya-x-eid255.webp"
        );

        // WLMOUSE EID resolution & dead CompX EID removal
        let beast_max = get_spec_for_device("wlmouse-beast-max");
        assert_eq!(
            resolve_edition_image_url(&beast_max, Some(0xFF01)),
            "/mouse-images/wlmouse-beast-max-eid65281.webp"
        );
        let atlantis = get_spec_for_device("lamzu-atlantis-og-v2-pro");
        assert_eq!(
            resolve_edition_image_url(&atlantis, Some(1)),
            atlantis.effective_image_url()
        );
        assert!(is_edition_locked_by_hardware(&maya_x, Some(255)));
        assert!(is_edition_locked_by_hardware(&beast_max, Some(0xFF01)));
        assert!(!is_edition_locked_by_hardware(&beast_max, None));
        assert!(!is_edition_locked_by_hardware(&atlantis, Some(1)));
        assert!(snap.devices.iter().all(|d| d.edition_locked_by_hardware));
    }

    #[test]
    fn preset_image_url_validation_persistence_precedence_and_clear() {
        let mut runtime = CollectionRuntime::default();
        add_device_manually(&mut runtime.persisted, "wlmouse-beast-x-pro", 100).unwrap();
        let default_url = get_spec_for_device("wlmouse-beast-x-pro").effective_image_url();

        // Reject invalid URLs (external host, path traversal, whitespace, empty filename)
        assert!(set_preset_image_url(
            &mut runtime.persisted,
            "wlmouse-beast-x-pro",
            None,
            Some("https://evil.example.com/mouse-images/a.webp".to_string()),
            None,
        )
        .is_err());
        assert!(set_preset_image_url(
            &mut runtime.persisted,
            "wlmouse-beast-x-pro",
            None,
            Some("/mouse-images/../secret.webp".to_string()),
            None,
        )
        .is_err());
        assert!(set_preset_image_url(
            &mut runtime.persisted,
            "wlmouse-beast-x-pro",
            None,
            Some("/mouse-images/has space.webp".to_string()),
            None,
        )
        .is_err());
        assert!(set_preset_image_url(
            &mut runtime.persisted,
            "wlmouse-beast-x-pro",
            None,
            Some("/mouse-images/".to_string()),
            None,
        )
        .is_err());

        // Accept valid official remote URL + label and verify override precedence + unified display name
        let remote_preset =
            "https://mouse-deck.dr3ko.workers.dev/mouse-images/wlmouse-beast-x-pro-noez-foxx.webp"
                .to_string();
        assert!(set_preset_image_url(
            &mut runtime.persisted,
            "wlmouse-beast-x-pro",
            None,
            Some(remote_preset.clone()),
            Some("NOEZ FOXX Edition".to_string()),
        )
        .unwrap());
        // Setting identical URL & label is a no-op
        assert!(!set_preset_image_url(
            &mut runtime.persisted,
            "wlmouse-beast-x-pro",
            None,
            Some(remote_preset.clone()),
            Some("NOEZ FOXX Edition".to_string()),
        )
        .unwrap());

        let snap = build_snapshot(&runtime, &[]);
        assert_eq!(snap.devices[0].image_url, remote_preset);
        assert_eq!(snap.devices[0].preset_image_url.as_deref(), Some(remote_preset.as_str()));
        assert_eq!(snap.devices[0].edition_label.as_deref(), Some("NOEZ FOXX Edition"));
        assert_eq!(
            snap.devices[0].display_name,
            "WLMOUSE Beast X Pro — NOEZ FOXX Edition"
        );
        assert!(snap.devices[0].has_custom_image);

        // Verify JSON persistence round-trip
        let json = serde_json::to_string(&runtime.persisted).unwrap();
        let reloaded: CollectionPersistedState = serde_json::from_str(&json).unwrap();
        assert_eq!(
            reloaded.devices[0].preset_image_url.as_deref(),
            Some(remote_preset.as_str())
        );
        assert_eq!(
            reloaded.devices[0].preset_label.as_deref(),
            Some("NOEZ FOXX Edition")
        );

        // Accept valid local /mouse-images/ URL and verify (device_kind, eid) matching with fallback
        let local_preset = "/mouse-images/wlmouse-beast-x-pro-red.webp".to_string();
        assert!(set_preset_image_url(
            &mut runtime.persisted,
            "wlmouse-beast-x-pro",
            Some(999), // falls back to device_kind since entry has eid=None
            Some(local_preset.clone()),
            Some("Red".to_string()),
        )
        .unwrap());
        let snap2 = build_snapshot(&runtime, &[]);
        assert_eq!(snap2.devices[0].image_url, local_preset);
        assert_eq!(snap2.devices[0].display_name, "WLMOUSE Beast X Pro — Red");
        assert!(snap2.devices[0].has_custom_image);

        // Clearing restores default image, clears label, and has_custom_image = false
        assert!(set_preset_image_url(
            &mut runtime.persisted,
            "wlmouse-beast-x-pro",
            None,
            None,
            None,
        )
        .unwrap());
        let snap3 = build_snapshot(&runtime, &[]);
        assert_eq!(snap3.devices[0].image_url, default_url);
        assert_eq!(snap3.devices[0].preset_image_url, None);
        assert_eq!(snap3.devices[0].edition_label, None);
        assert_eq!(snap3.devices[0].display_name, "WLMOUSE Beast X Pro");
        assert!(!snap3.devices[0].has_custom_image);
    }

    #[test]
    fn single_owner_dispatch_and_dongle_override_roundtrip() {
        // Dedicated protocol enumerators must own these VIDs/PIDs exclusively
        assert!(is_dedicated_enumerator_usb_device(0x373B, 0x10C9));
        assert!(is_dedicated_enumerator_usb_device(0x373B, 0x1216));
        assert!(is_dedicated_enumerator_usb_device(0x3554, 0xF58E));
        assert!(is_dedicated_enumerator_usb_device(0x391D, 0x1032));
        assert!(is_dedicated_enumerator_usb_device(0x37B0, 0x0013));
        assert!(is_dedicated_enumerator_usb_device(0x0B05, 0x1AD0));
        assert!(is_dedicated_enumerator_usb_device(0x1D57, 0xFA60));
        assert!(is_dedicated_enumerator_usb_device(0x046D, 0xC547));
        assert!(is_dedicated_enumerator_usb_device(0x1038, 0x1880));

        // Override store roundtrip
        set_dongle_override(0x373B, 0x10C9, "vxe-r1");
        assert_eq!(get_dongle_override(0x373B, 0x10C9), Some("vxe-r1"));
    }
}
