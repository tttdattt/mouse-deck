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

/// Enumerates ALL physically connected supported mice across every supported protocol family.
pub fn enumerate_all_connected_devices() -> Vec<ConnectedDevicePresence> {
    let mut list = MayaHidClient::enumerate_connected_aurora_devices();

    let (compx_kind, compx_dongle, compx_wired) = CompxHidClient::detect_connected_compx_device();
    if compx_dongle || compx_wired {
        let kind = compx_kind.unwrap_or("lamzu-atlantis-og-v2-pro");
        if !list.iter().any(|d| d.device_kind == kind) {
            list.push(ConnectedDevicePresence {
                device_kind: kind,
                dongle_connected: compx_dongle,
                wired_connected: compx_wired,
                bluetooth_connected: false,
                vid: crate::compx_protocol::COMPX_VID,
                pid: if compx_wired {
                    crate::compx_protocol::COMPX_WIRED_PID
                } else {
                    0
                },
            });
        }
    }

    let (x11_dongle, x11_wired) = X11HidClient::detect_connected_hardware();
    if (x11_dongle || x11_wired) && !list.iter().any(|d| d.device_kind == "attack-shark-x11") {
        list.push(ConnectedDevicePresence {
            device_kind: "attack-shark-x11",
            dongle_connected: x11_dongle,
            wired_connected: x11_wired,
            bluetooth_connected: false,
            vid: crate::x11_protocol::X11_VENDOR_ID,
            pid: if x11_wired {
                crate::x11_protocol::X11_PID_WIRED
            } else {
                crate::x11_protocol::X11_PID_DONGLE
            },
        });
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

/// Resolves edition-specific official WebP URL when a known EID image exists,
/// falling back to the model's default official WebP URL.
pub fn resolve_edition_image_url(
    spec: &crate::mouse_specs::MouseSpec,
    eid: Option<u16>,
) -> String {
    if let Some(id) = eid {
        let has_edition_asset = matches!(
            (spec.device_kind.as_str(), id),
            ("lamzu-maya", 1 | 2 | 4)
                | ("lamzu-maya-x", 1..=11)
                | ("lamzu-maya-x-v2", 1..=7)
                | ("lamzu-maya-s-v2", 1..=5)
                | ("lamzu-paro-aurora", 1 | 3 | 4)
                | ("lamzu-thorn-aurora", 1 | 3)
                | ("lamzu-inca", 1..=3)
                | ("lamzu-tachi", 1..=3)
                | ("lamzu-atlantis-mini-aurora", 1)
                | ("wlmouse-beast-x", 1..=6)
                | ("wlmouse-sword-x", 1..=4)
                | ("wlmouse-beast-max", 65281..=65284)
                | ("wlmouse-beast-mini-pro", 65281..=65282)
                | ("wlmouse-beast-x-pro", 65281..=65282)
        );
        if has_edition_asset {
            return format!(
                "https://mouse-deck.dr3ko.workers.dev/mouse-images/{}-eid{}.webp",
                spec.device_kind, id
            );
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
    ALL_SUPPORTED_DEVICE_KINDS
        .iter()
        .map(|kind| {
            let spec = get_spec_for_device(kind);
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
            let battery_percent = live
                .map(|l| l.battery_percent)
                .or(entry.last_battery_percent);
            let is_charging = if online {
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
            let display_name = spec.format_full_display_name(edition_label.as_deref());

            CollectionDeviceView {
                device_kind: entry.device_kind.clone(),
                display_name,
                brand: spec.brand_name().to_string(),
                eid: entry.eid,
                edition_label,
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
    if device_kind == "attack-shark-x11" || crate::compx_protocol::is_compx_or_bk_device_kind(device_kind) {
        // Compx / X11 use stateful interrupt channels that are best probed when active;
        // skip aggressive open/close on them during background sweep.
        return None;
    }
    MayaHidClient::probe_battery_for_kind(device_kind)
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
        assert!(urls.contains(&"https://mouse-deck.dr3ko.workers.dev/mouse-images/lamzu-maya-eid1.webp"));
        assert!(urls.contains(&"https://mouse-deck.dr3ko.workers.dev/mouse-images/lamzu-maya-eid4.webp"));

        // WLMOUSE EID resolution & dead CompX EID removal
        let beast_max = get_spec_for_device("wlmouse-beast-max");
        assert_eq!(
            resolve_edition_image_url(&beast_max, Some(0xFF01)),
            "https://mouse-deck.dr3ko.workers.dev/mouse-images/wlmouse-beast-max-eid65281.webp"
        );
        let atlantis = get_spec_for_device("lamzu-atlantis-og-v2-pro");
        assert_eq!(
            resolve_edition_image_url(&atlantis, Some(1)),
            atlantis.effective_image_url()
        );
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
}
