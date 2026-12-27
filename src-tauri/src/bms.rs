//! MAYA DECK Virtual BMS — App Integration Layer (`bms.rs`)
//!
//! Bridges the Tauri application, zero-idle-CPU Win32 Raw Input sink thread,
//! Phase 1 pure functional core (`bms_core`), and Phase 0 40-column dual-channel
//! CSV logger (`bms_logger`).

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::ffi::OsStr;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::os::windows::ffi::OsStrExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU16, AtomicU32, AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use crate::bms_core::{
    active_base_current_ua, band_key, bms_step, calculate_confidence_score_pct, edge_boundary,
    idle_awake_current_ua, profile_hash, q_rf, true_soc, BmsInput,
    BmsParams, BmsState, Confidence, ProfileSnapshot,
};
use crate::bms_logger::{BmsLogger, GapHistogram, LogRow};
use crate::hid_protocol::ConnectionMode;
use crate::models::{MouseTelemetry, ProfileConfig};

// ============================================================================
// Lock-Free Cumulative Raw Input Atomic Counters (Monotonic since Boot)
// ============================================================================

static CUM_PKTS: AtomicU64 = AtomicU64::new(0);
static CUM_L1_COUNTS: AtomicU64 = AtomicU64::new(0);
static CUM_CLICKS: AtomicU64 = AtomicU64::new(0);
static CUM_SCROLLS: AtomicU64 = AtomicU64::new(0);
static CUM_ACTIVE_US: AtomicU64 = AtomicU64::new(0);

static GAP_LT1MS: AtomicU64 = AtomicU64::new(0);
static GAP_1_10MS: AtomicU64 = AtomicU64::new(0);
static GAP_10_120MS: AtomicU64 = AtomicU64::new(0);
static GAP_120MS_1S: AtomicU64 = AtomicU64::new(0);
static GAP_1_10S: AtomicU64 = AtomicU64::new(0);
static GAP_10_35S: AtomicU64 = AtomicU64::new(0);
static GAP_GT35S: AtomicU64 = AtomicU64::new(0);

static LAST_PACKET_MONO_MS: AtomicU64 = AtomicU64::new(0);
static OBSERVED_HZ_TIER: AtomicU16 = AtomicU16::new(1000);
static ACTIVE_DPI: AtomicU32 = AtomicU32::new(1600);
static CHARGE_TARGET_ENABLED: AtomicBool = AtomicBool::new(false);
static CHARGE_TARGET_PCT: AtomicU32 = AtomicU32::new(80);
static WAKE_ANCHOR_REQUESTED: AtomicBool = AtomicBool::new(false);
static HW_CONFIG_RESYNC_NEEDED: AtomicBool = AtomicBool::new(false);
static RAW_INPUT_STARTED: AtomicBool = AtomicBool::new(false);

// Packed active profile config for lock-free reads:
// bits 0..15: cfg_hz (125..8000)
// bits 16..31: sleep_sec (10..1800)
// bit 32: hyper
// bit 33: fps20k
// bit 34: msync
// bits 36..37: lod_code (0=0.7mm, 1=1mm, 2=2mm)
// bit 38: is_wired
// bits 40..47: notify_threshold_pct (1..99)
static PACKED_PROFILE_CFG: AtomicU64 =
    AtomicU64::new(1000 | (60 << 16) | (1 << 34) | (1 << 36) | (20 << 40));

fn unpack_profile_snapshot() -> (ProfileSnapshot, bool) {
    let packed = PACKED_PROFILE_CFG.load(Ordering::Relaxed);
    let active_dpi = ACTIVE_DPI.load(Ordering::Relaxed).clamp(50, 50000) as u16;
    let prof = ProfileSnapshot {
        cfg_hz: ((packed & 0xFFFF) as u16).clamp(125, 8000),
        sleep_sec: (((packed >> 16) & 0xFFFF) as u16).clamp(10, 1800),
        hyper: ((packed >> 32) & 1) != 0,
        fps20k: ((packed >> 33) & 1) != 0,
        msync: ((packed >> 34) & 1) != 0,
        lod_code: ((packed >> 36) & 3) as u8,
        notify_threshold_pct: (((packed >> 40) & 0xFF) as u8).clamp(1, 99),
        active_dpi,
    };
    let is_wired = ((packed >> 38) & 1) != 0;
    (prof, is_wired)
}

pub fn sync_notify_threshold(threshold_pct: u8) {
    let th = (threshold_pct.clamp(1, 99) as u64) << 40;
    let mask = !(0xFFu64 << 40);
    let _ = PACKED_PROFILE_CFG.try_update(Ordering::Relaxed, Ordering::Relaxed, |cur| {
        Some((cur & mask) | th)
    });
}

pub fn sync_active_dpi(dpi: u32) {
    ACTIVE_DPI.store(dpi.clamp(50, 50000), Ordering::Relaxed);
}

pub fn sync_charge_target(enabled: bool, pct: u8) {
    CHARGE_TARGET_ENABLED.store(enabled, Ordering::Relaxed);
    CHARGE_TARGET_PCT.store(pct.clamp(50, 99) as u32, Ordering::Relaxed);
}

pub fn sync_active_profile_to_bms(profile: &ProfileConfig, mode: ConnectionMode) {
    let hz = match mode {
        ConnectionMode::Wireless24G => profile.performance.polling_rate_wireless,
        ConnectionMode::Wired => profile.performance.polling_rate_wired,
        ConnectionMode::Bluetooth => 125,
    }
    .clamp(125, 8000) as u64;
    let sleep_sec = crate::models::sleep_label_to_sec(&profile.performance.sleep_time) as u64;
    let hyper = u64::from(profile.performance.hyper_mode);
    let fps20k = u64::from(profile.performance.hyper_mode && profile.performance.fps20k);
    let msync = u64::from(profile.performance.motion_sync);
    let lod_code = match profile.performance.lod.as_str() {
        "0.7mm" => 0u64,
        "2mm" => 2u64,
        _ => 1u64,
    };
    let wired = u64::from(mode == ConnectionMode::Wired);
    let prev_th = ((PACKED_PROFILE_CFG.load(Ordering::Relaxed) >> 40) & 0xFF).clamp(1, 99);

    let packed = (hz & 0xFFFF)
        | ((sleep_sec & 0xFFFF) << 16)
        | (hyper << 32)
        | (fps20k << 33)
        | (msync << 34)
        | (lod_code << 36)
        | (wired << 38)
        | (prev_th << 40);
    PACKED_PROFILE_CFG.store(packed, Ordering::Relaxed);

    if let Some(stage) = profile.stages.get(profile.active_stage_index) {
        ACTIVE_DPI.store((stage.x as u32).clamp(50, 50000), Ordering::Relaxed);
    }
}

pub fn take_wake_anchor_request() -> bool {
    WAKE_ANCHOR_REQUESTED.swap(false, Ordering::AcqRel)
}

pub fn take_hw_config_resync_needed() -> bool {
    HW_CONFIG_RESYNC_NEEDED.swap(false, Ordering::AcqRel)
}

pub fn observed_polling_hz() -> u16 {
    OBSERVED_HZ_TIER.load(Ordering::Relaxed)
}

// ============================================================================
// Persistence (`bms_state.json`) & Runtime
// ============================================================================

#[derive(Clone, Debug, Serialize, Deserialize)]
struct PersistedBmsFile {
    state: BmsState,
    #[serde(default)]
    pending_ev_drops: u64,
    #[serde(default)]
    pending_tk_drops: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BmsDailySummary {
    pub date: String,
    pub usage_seconds: f64,
    pub battery_drain_pct: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BmsEstimateBasis {
    pub polling_hz: u16,
    pub mode_label: String,
    pub official_max_hours_1000hz: Option<f64>,
    pub expected_hours_at_current_hz: Option<f64>,
    pub active_duty_pct: f64,
    pub calibration_tier: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct DailyUsageState {
    date: String,
    usage_seconds: f64,
    battery_drain_pct: f64,
    #[serde(default)]
    history: Vec<BmsDailySummary>,
    #[serde(default)]
    charge_cycles: f64,
    #[serde(default)]
    last_full_charge_at: Option<String>,
    #[serde(skip)]
    last_soc_pct: Option<f64>,
    #[serde(skip)]
    was_full_charged: bool,
}

impl DailyUsageState {
    fn new_for_date(date: String) -> Self {
        Self {
            date,
            usage_seconds: 0.0,
            battery_drain_pct: 0.0,
            history: Vec::new(),
            charge_cycles: 0.0,
            last_full_charge_at: None,
            last_soc_pct: None,
            was_full_charged: false,
        }
    }

    fn rollover_to(&mut self, next_date: &str) {
        if !self.date.is_empty() && (self.usage_seconds > 0.0 || self.battery_drain_pct > 0.0) {
            let summary = BmsDailySummary {
                date: self.date.clone(),
                usage_seconds: self.usage_seconds.round(),
                battery_drain_pct: (self.battery_drain_pct * 10.0).round() / 10.0,
            };
            if let Some(existing) = self.history.iter_mut().find(|h| h.date == summary.date) {
                *existing = summary;
            } else {
                self.history.push(summary);
            }
            if self.history.len() > 6 {
                let excess = self.history.len() - 6;
                self.history.drain(0..excess);
            }
        }
        self.date = next_date.to_string();
        self.usage_seconds = 0.0;
        self.battery_drain_pct = 0.0;
        self.last_soc_pct = None;
    }

    fn weekly_history_including_today(&self) -> Vec<BmsDailySummary> {
        let mut list = self.history.clone();
        list.push(BmsDailySummary {
            date: self.date.clone(),
            usage_seconds: self.usage_seconds.round(),
            battery_drain_pct: (self.battery_drain_pct * 10.0).round() / 10.0,
        });
        if list.len() > 7 {
            let excess = list.len() - 7;
            list.drain(0..excess);
        }
        list
    }

    /// Updates today's active usage seconds and discharging battery drain %.
    /// Returns `true` if a date rollover occurred (caller should persist immediately).
    fn record_tick(
        &mut self,
        today: &str,
        dt_ms: u64,
        is_online: bool,
        is_sleeping: bool,
        is_charging_or_wired: bool,
        soc_pct: Option<f64>,
    ) -> bool {
        let mut rolled_over = false;
        if self.date != today {
            self.rollover_to(today);
            rolled_over = true;
        }

        if is_online && !is_sleeping && dt_ms > 0 && dt_ms <= 15_000 {
            self.usage_seconds += (dt_ms as f64) / 1000.0;
        }

        if is_online && !is_charging_or_wired {
            if let Some(cur) = soc_pct.filter(|v| v.is_finite() && (0.0..=100.0).contains(v)) {
                if let Some(prev) = self.last_soc_pct {
                    let drop = prev - cur;
                    if drop > 0.0 && drop <= 10.0 {
                        self.battery_drain_pct += drop;
                        self.charge_cycles += drop / 100.0;
                    }
                }
                self.last_soc_pct = Some(cur);
            }
        } else {
            self.last_soc_pct = None;
        }

        rolled_over
    }

    fn record_full_charge_if_reached(&mut self, is_charging: bool, hw_pct: u8, epoch_ms: u64) -> bool {
        if !is_charging || hw_pct < 95 {
            self.was_full_charged = false;
            return false;
        }
        if is_charging && hw_pct >= 100 && !self.was_full_charged {
            self.was_full_charged = true;
            self.last_full_charge_at = Some(format_utc_iso_from_epoch_ms(epoch_ms));
            return true;
        }
        false
    }
}

fn format_utc_iso_from_epoch_ms(epoch_ms: u64) -> String {
    let secs = (epoch_ms / 1000) as i64;
    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    let hour = rem / 3600;
    let minute = (rem % 3600) / 60;
    let second = rem % 60;
    // Howard Hinnant civil_from_days
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = y + if m <= 2 { 1 } else { 0 };
    format!("{year:04}-{m:02}-{d:02}T{hour:02}:{minute:02}:{second:02}Z")
}

fn daily_usage_path_for_device(app_data_dir: &Path, device_kind: &str) -> PathBuf {
    let safe: String = device_kind
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    app_data_dir.join(format!("daily_usage_{safe}.json"))
}

fn load_daily_usage(path: &Path, today: &str) -> DailyUsageState {
    if let Ok(raw) = fs::read_to_string(path) {
        if let Ok(mut parsed) = serde_json::from_str::<DailyUsageState>(&raw) {
            if parsed.usage_seconds.is_finite()
                && parsed.usage_seconds >= 0.0
                && parsed.battery_drain_pct.is_finite()
                && parsed.battery_drain_pct >= 0.0
            {
                parsed.last_soc_pct = None;
                parsed.was_full_charged = false;
                if parsed.date != today {
                    parsed.rollover_to(today);
                }
                return parsed;
            }
        }
    }
    DailyUsageState::new_for_date(today.to_string())
}

fn save_daily_usage_atomic(path: &Path, state: &DailyUsageState) {
    if let Ok(json) = serde_json::to_string(state) {
        let tmp = path.with_extension("json.tmp");
        if fs::write(&tmp, json).is_ok() {
            let _ = fs::rename(&tmp, path);
        }
    }
}

struct BmsRuntime {
    active_device_kind: String,
    state: BmsState,
    params: BmsParams,
    app_data_dir: PathBuf,
    storage_path: PathBuf,
    charge_model_path: PathBuf,
    daily_usage_path: PathBuf,
    daily_usage: DailyUsageState,
    last_daily_usage_save: Instant,
    charge_diag_date: String,
    log_dir: PathBuf,
    logger: BmsLogger,
    last_disk_save: Instant,
    last_snapshot_mono_ms: u64,
    last_hid_err_mono_ms: Option<u64>,
    prev_cum_pkts: u64,
    prev_cum_l1: u64,
    prev_cum_clicks: u64,
    prev_cum_scrolls: u64,
    prev_cum_active_us: u64,
    prev_dpi: u32,
    prev_profile: ProfileSnapshot,
    prev_logged_cc_cv_charge: bool,
    prev_logged_charge_load_comp: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BmsBandInfo {
    pub key: String,
    pub label: String,
    pub q_eff_mah: f64,
    pub rho: f64,
    pub update_count: u32,
    pub initialized: bool,
    pub active: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BmsUsageSnapshot {
    pub d_pred: f64,
    pub d_short: f64,
    pub d_long: f64,
    pub f_sleep: f64,
    pub i_ewma_ma: f64,
    pub i_kin_ewma_ma: f64,
    pub cum_pkts: u64,
    pub cum_l1_counts: u64,
    pub cum_clicks: u64,
    pub cum_scrolls: u64,
    pub cum_active_sec: f64,
    pub idle_gap_sec: f64,
    pub unplug_guard_rem_sec: f64,
    pub active_dpi: u32,
    pub cfg_hz: u16,
    pub hyper_mode: bool,
    pub fps20k: bool,
    pub log_dir: String,
    pub current_date: String,
    pub accuracy_pct: f64,
    pub bands: Vec<BmsBandInfo>,
    pub weekly_history: Vec<BmsDailySummary>,
    pub charge_cycles: f64,
    pub last_full_charge_at: Option<String>,
    pub estimate_basis: BmsEstimateBasis,
}

static BMS_RUNTIME: OnceLock<Mutex<BmsRuntime>> = OnceLock::new();
static MONO_ORIGIN: OnceLock<Instant> = OnceLock::new();

#[inline]
fn monotonic_ms() -> u64 {
    let origin = MONO_ORIGIN.get_or_init(Instant::now);
    origin.elapsed().as_millis() as u64
}

#[inline]
fn current_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

static SAVE_TMP_SEQ: AtomicU64 = AtomicU64::new(0);

fn save_bms_atomic(path: &Path, payload: &PersistedBmsFile) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    // Determination D: strip session-local monotonic clock & volatile candidate fields on disk persistence only
    let stripped = PersistedBmsFile {
        state: payload.state.strip_monotonic_for_disk(),
        pending_ev_drops: payload.pending_ev_drops,
        pending_tk_drops: payload.pending_tk_drops,
    };
    let pid = std::process::id();
    let seq = SAVE_TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("bms_state.json");
    let tmp_path = path.with_file_name(format!("{file_name}.tmp.{pid}.{seq}"));
    let Ok(bytes) = serde_json::to_vec_pretty(&stripped) else {
        return;
    };
    let write_ok = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&tmp_path)
        .and_then(|mut f| {
            f.write_all(&bytes)?;
            f.flush()?;
            f.sync_all()
        })
        .is_ok();
    if !write_ok {
        let _ = fs::remove_file(&tmp_path);
        return;
    }

    const MOVEFILE_REPLACE_EXISTING: u32 = 0x01;
    const MOVEFILE_WRITE_THROUGH: u32 = 0x08;
    let src_w = to_wide(&tmp_path.to_string_lossy());
    let dst_w = to_wide(&path.to_string_lossy());
    let mut replaced = false;
    for attempt in 0..3 {
        let ok = unsafe {
            MoveFileExW(
                src_w.as_ptr(),
                dst_w.as_ptr(),
                MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
            )
        };
        if ok != 0 {
            replaced = true;
            break;
        }
        if attempt < 2 {
            std::thread::sleep(Duration::from_millis(20));
        }
    }
    if !replaced {
        // Preserve existing `bms_state.json` completely intact; clean up orphan temp file only.
        log::warn!(
            "save_bms_atomic: MoveFileExW failed after 3 attempts; preserving existing {}",
            path.display()
        );
        let _ = fs::remove_file(&tmp_path);
    }
}

fn load_bms_file(
    path: &Path,
    init_prof: ProfileSnapshot,
    params: &BmsParams,
) -> Result<PersistedBmsFile, crate::bms_core::RestoreError> {
    if let Ok(text) = fs::read_to_string(path) {
        // Pre-check schema version before full deserialization so unknown future schemas (> v6)
        // with changed/added fields are rejected with UnsupportedSchemaVersion instead of
        // silently falling back to BmsState::new (V16 §1-B.8).
        if let Ok(raw) = serde_json::from_str::<serde_json::Value>(&text) {
            if let Some(sv) = raw
                .get("state")
                .and_then(|s| s.get("state_schema_version"))
                .and_then(|v| v.as_u64())
            {
                if sv > crate::bms_core::STATE_SCHEMA_VERSION as u64 {
                    return Err(crate::bms_core::RestoreError::UnsupportedSchemaVersion(
                        u32::try_from(sv).unwrap_or(u32::MAX),
                    ));
                }
            }
        }
        if let Ok(mut parsed) = serde_json::from_str::<PersistedBmsFile>(&text) {
            if parsed.state.state_schema_version == 5
                && crate::bms_core::STATE_SCHEMA_VERSION >= 6
            {
                let bak = path.with_file_name("bms_state.v5.bak.json");
                if !bak.exists() {
                    let _ = fs::write(&bak, &text);
                }
            }
            parsed.state =
                crate::bms_core::try_sanitize_restored_state(parsed.state, init_prof, params)?;
            return Ok(parsed);
        }
    }
    Ok(PersistedBmsFile {
        state: BmsState::new(init_prof, params),
        pending_ev_drops: 0,
        pending_tk_drops: 0,
    })
}

const LOG_DIR_CONFIG_FILE: &str = "bms_log_dir.txt";
const LOG_DIR_MARKER_FILE: &str = "フォルダ追従用マーカー（消さないで）.txt";
const LEGACY_LOG_DIR_MARKER_FILE: &str = ".mayadeck_log_dir";

fn dir_contains_bms_logs(dir: &Path) -> bool {
    if dir.join(LOG_DIR_MARKER_FILE).exists() || dir.join(LEGACY_LOG_DIR_MARKER_FILE).exists() {
        return true;
    }
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if (name.starts_with("bms_ticks_") || name.starts_with("bms_events_"))
                && name.ends_with(".csv")
            {
                return true;
            }
        }
    }
    false
}

fn scan_parent_for_renamed_log_dir(parent: &Path) -> Option<PathBuf> {
    let entries = fs::read_dir(parent).ok()?;
    // Prefer folder with marker file first, then any folder containing bms CSVs
    let mut fallback: Option<PathBuf> = None;
    for entry in entries.flatten() {
        let p = entry.path();
        if !p.is_dir() {
            continue;
        }
        if p.join(LOG_DIR_MARKER_FILE).exists() || p.join(LEGACY_LOG_DIR_MARKER_FILE).exists() {
            return Some(p);
        }
        if fallback.is_none() && dir_contains_bms_logs(&p) {
            fallback = Some(p);
        }
    }
    fallback
}

fn ensure_marker_file(dir: &Path) {
    let _ = fs::create_dir_all(dir);
    let legacy = dir.join(LEGACY_LOG_DIR_MARKER_FILE);
    if legacy.exists() {
        let _ = fs::remove_file(&legacy);
    }
    let marker = dir.join(LOG_DIR_MARKER_FILE);
    if !marker.exists() {
        let _ = fs::write(
            marker,
            "MOUSE DECK のログ保存フォルダを自動追従するための目印ファイルです。削除しないでください。\r\n",
        );
    }
}

fn save_log_dir_config(app_data_dir: &Path, dir: &Path) {
    let _ = fs::create_dir_all(app_data_dir);
    let _ = fs::write(
        app_data_dir.join(LOG_DIR_CONFIG_FILE),
        dir.to_string_lossy().as_bytes(),
    );
}

/// Resolves the BMS log directory, automatically following manual folder renames
/// inside the parent folder instead of recreating the old folder name.
fn resolve_bms_log_dir(app_data_dir: &Path) -> PathBuf {
    let cfg_path = app_data_dir.join(LOG_DIR_CONFIG_FILE);
    let configured = fs::read_to_string(&cfg_path)
        .ok()
        .map(|s| PathBuf::from(s.trim_start_matches('\u{FEFF}').trim()))
        .filter(|p| !p.as_os_str().is_empty());

    if let Some(ref dir) = configured {
        if dir.exists() {
            ensure_marker_file(dir);
            return dir.clone();
        }
        if let Some(parent) = dir.parent() {
            if let Some(found) = scan_parent_for_renamed_log_dir(parent) {
                ensure_marker_file(&found);
                save_log_dir_config(app_data_dir, &found);
                return found;
            }
        }
        ensure_marker_file(dir);
        return dir.clone();
    }

    let chosen = app_data_dir.join("MOUSE_DECK_Logs");
    ensure_marker_file(&chosen);
    save_log_dir_config(app_data_dir, &chosen);
    chosen
}

const SUBDIR_BATTERY_LOGS: &str = "battery_logs";
const SUBDIR_CHARGE_LOGS: &str = "charge_logs";
const SUBDIR_CHARGE_SNAPSHOTS: &str = "charge_snapshots";

fn move_or_merge_file(src: &Path, dst: &Path, is_csv_with_header: bool) {
    if dst.exists() {
        if let Ok(src_txt) = fs::read_to_string(src) {
            let body: String = if is_csv_with_header {
                src_txt.lines().skip(1).map(|l| format!("{l}\n")).collect()
            } else {
                src_txt
            };
            if !body.is_empty() {
                if let Ok(mut f) = OpenOptions::new().append(true).open(dst) {
                    let _ = f.write_all(body.as_bytes());
                }
            }
            let _ = fs::remove_file(src);
        }
    } else if fs::rename(src, dst).is_err() {
        if fs::copy(src, dst).is_ok() {
            let _ = fs::remove_file(src);
        }
    }
}

fn ensure_log_subdirs(root: &Path) {
    let bat_dir = root.join(SUBDIR_BATTERY_LOGS);
    let chg_dir = root.join(SUBDIR_CHARGE_LOGS);
    let snap_dir = root.join(SUBDIR_CHARGE_SNAPSHOTS);
    let _ = fs::create_dir_all(&bat_dir);
    let _ = fs::create_dir_all(&chg_dir);
    let _ = fs::create_dir_all(&snap_dir);

    // Migrate any legacy root-level log files into their dedicated subfolders
    if let Ok(entries) = fs::read_dir(root) {
        for entry in entries.flatten() {
            let p = entry.path();
            if !p.is_file() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if (name.starts_with("bms_events_") || name.starts_with("bms_ticks_"))
                && name.ends_with(".csv")
            {
                move_or_merge_file(&p, &bat_dir.join(&name), true);
            } else if name.starts_with("bms_charge_") && name.ends_with(".csv") {
                move_or_merge_file(&p, &chg_dir.join(&name), true);
            } else if name.starts_with("bms_charge_snapshots_") && name.ends_with(".jsonl") {
                move_or_merge_file(&p, &snap_dir.join(&name), false);
            }
        }
    }
}

pub fn init_bms(app_data_dir: &Path) {
    let _ = MONO_ORIGIN.set(Instant::now());
    start_raw_input_coulomb_thread();

    let initial_kind = crate::commands::detect_any_connected_hardware()
        .0
        .unwrap_or("lamzu-maya");
    crate::mouse_specs::ensure_spec_loaded_for_device(app_data_dir, initial_kind);
    let initial_spec = crate::mouse_specs::get_spec_for_device(initial_kind);
    let storage_path = bms_state_path_for_device(app_data_dir, initial_kind);
    let charge_model_path = charge_model_path_for_device(app_data_dir, initial_kind);
    let log_dir = resolve_bms_log_dir(app_data_dir);
    ensure_log_subdirs(&log_dir);
    let params = bms_params_for_spec(&initial_spec);
    let (init_prof, _) = unpack_profile_snapshot();
    let mut loaded = match load_bms_file(&storage_path, init_prof, &params) {
        Ok(f) => f,
        Err(e) => {
            eprintln!("[BMS] Refusing to start with unsupported schema: {e}");
            return;
        }
    };
    let charge_model = crate::charge_eta::load_charge_model_for_spec(
        &charge_model_path,
        initial_spec.typical_full_charge_minutes,
    );
    loaded.state.charge_eta = crate::charge_eta::ChargeEtaState::from_persisted(charge_model);
    loaded.state.prev_enable_cc_cv_charge = false;

    let boot_id = current_epoch_ms();
    let session_id = 1u64;
    let logger = BmsLogger::start(
        log_dir.join(SUBDIR_BATTERY_LOGS),
        boot_id,
        session_id,
        loaded.pending_ev_drops,
        loaded.pending_tk_drops,
    );

    let mono_ms = monotonic_ms();
    let epoch_ms = current_epoch_ms();
    let mut init_row = LogRow {
        sample_sequence: 0,
        boot_id,
        session_id,
        mono_ms,
        epoch_ms,
        dt_ms: 0,
        event_type: "STATE_SNAPSHOT".to_string(),
        hid_sample_arrived: false,
        hid_ok: false,
        raw_hw_pct: loaded.state.session_min_hw_pct,
        is_charging: loaded.state.prev_is_charging,
        is_wired: loaded.state.prev_is_wired,
        is_connected: false,
        raw_hid_hex: String::new(),
        cum_pkts: 0,
        cum_l1_counts: 0,
        cum_clicks: 0,
        cum_scrolls: 0,
        cum_active_us: 0,
        gaps: GapHistogram::default(),
        idle_gap_ms: 0,
        active_dpi: ACTIVE_DPI.load(Ordering::Relaxed),
        cfg_hz: init_prof.cfg_hz,
        obs_hz: init_prof.cfg_hz,
        hyper: init_prof.hyper,
        fps20k: init_prof.fps20k,
        lod_code: init_prof.lod_code,
        msync: init_prof.msync,
        sleep_sec: init_prof.sleep_sec,
        notify_threshold_pct: init_prof.notify_threshold_pct,
        live_output_digest: 0,
        high_prio_dropped: 0,
        tick_dropped: 0,
        detail: String::new(),
    };
    let init_date = crate::bms_logger::current_local_date_str();
    logger.flush_pending_gap_for_date(&init_date, &init_row);
    init_row.sample_sequence = logger.next_seq();
    logger.send_state_snapshot_for_date(&init_date, &init_row, &loaded.state, &params);

    let init_cc_cv = params.flags.enable_cc_cv_charge;
    let init_load_comp = params.flags.enable_charge_load_comp;

    let daily_usage_path = daily_usage_path_for_device(app_data_dir, initial_kind);
    let daily_usage = load_daily_usage(&daily_usage_path, &init_date);

    let _ = BMS_RUNTIME.set(Mutex::new(BmsRuntime {
        active_device_kind: initial_kind.to_string(),
        state: loaded.state,
        params,
        app_data_dir: app_data_dir.to_path_buf(),
        storage_path,
        charge_model_path,
        daily_usage_path,
        daily_usage,
        last_daily_usage_save: Instant::now(),
        charge_diag_date: init_date,
        log_dir,
        logger,
        last_disk_save: Instant::now(),
        last_snapshot_mono_ms: mono_ms,
        last_hid_err_mono_ms: None,
        prev_cum_pkts: 0,
        prev_cum_l1: 0,
        prev_cum_clicks: 0,
        prev_cum_scrolls: 0,
        prev_cum_active_us: 0,
        prev_dpi: ACTIVE_DPI.load(Ordering::Relaxed),
        prev_profile: init_prof,
        prev_logged_cc_cv_charge: init_cc_cv,
        prev_logged_charge_load_comp: init_load_comp,
    }));
}

pub fn shutdown_bms() {
    if let Some(mutex) = BMS_RUNTIME.get() {
        if let Ok(mut rt) = mutex.lock() {
            let (ev_d, tk_d) = rt.logger.shutdown();
            let file = PersistedBmsFile {
                state: rt.state.clone(),
                pending_ev_drops: ev_d,
                pending_tk_drops: tk_d,
            };
            save_bms_atomic(&rt.storage_path, &file);
            save_daily_usage_atomic(&rt.daily_usage_path, &rt.daily_usage);
            crate::charge_eta::save_charge_model_atomic(
                &rt.charge_model_path,
                &rt.state.charge_eta.to_persisted(),
            );
        }
    }
}

fn append_charge_diag_csv(log_dir: &Path, date: &str, d: &crate::charge_eta::ChargeDiagRow) {
    use std::io::Write;
    let dir = log_dir.join(SUBDIR_CHARGE_LOGS);
    let _ = fs::create_dir_all(&dir);
    let path = dir.join(format!("bms_charge_{date}.csv"));
    let need_header = !path.exists();
    if let Ok(mut f) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
    {
        if need_header {
            let _ = writeln!(
                f,
                "mono_ms,wall_ms,charge_status,pause_reason,done_reason,raw_hw_pct,accepted_hw_pct,max_hw_pct,disp_eta_ms,estimated_charge_minutes,confidence_pct,k_session_q,valid_transitions,phase_unknown,step_elapsed_ms,tail_elapsed_ms,learn_excluded_reason"
            );
        }
        let _ = writeln!(
            f,
            "{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{}",
            d.mono_ms,
            d.wall_ms,
            d.charge_status.as_str(),
            d.pause_reason.map(|r| r.as_str()).unwrap_or(""),
            d.done_reason.as_opt_str().unwrap_or(""),
            d.raw_hw_pct,
            d.accepted_hw_pct,
            d.max_hw_pct,
            d.disp_eta_ms.map(|v| v.to_string()).unwrap_or_default(),
            d.estimated_charge_minutes
                .map(|v| v.to_string())
                .unwrap_or_default(),
            d.confidence_pct.map(|v| v.to_string()).unwrap_or_default(),
            d.k_session_q,
            d.valid_transitions,
            if d.phase_unknown { 1 } else { 0 },
            d.step_elapsed_ms,
            d.tail_elapsed_ms,
            d.learn_excluded_reason.map(|r| r.as_str()).unwrap_or(""),
        );
    }
}

fn append_charge_snapshot_jsonl(
    log_dir: &Path,
    date: &str,
    mono_ms: u64,
    wall_ms: i64,
    reasons: &[&str],
    enable_cc_cv_charge: bool,
    state: &crate::charge_eta::ChargeEtaState,
) {
    use std::io::Write;
    if reasons.is_empty() {
        return;
    }
    let dir = log_dir.join(SUBDIR_CHARGE_SNAPSHOTS);
    let _ = fs::create_dir_all(&dir);
    let path = dir.join(format!("bms_charge_snapshots_{date}.jsonl"));
    let payload = serde_json::json!({
        "csv_date": date,
        "mono_ms": mono_ms,
        "wall_ms": wall_ms,
        "snapshot_reasons": reasons,
        "enable_cc_cv_charge": enable_cc_cv_charge,
        "state": state,
    });
    if let Ok(line) = serde_json::to_string(&payload) {
        if let Ok(mut f) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&path)
        {
            let _ = writeln!(f, "{line}");
        }
    }
}

pub fn enrich_telemetry_with_bms(
    tel: MouseTelemetry,
    is_relaxed_anchor_poll: bool,
) -> MouseTelemetry {
    enrich_telemetry_with_bms_ex(tel, is_relaxed_anchor_poll, false, false)
}

/// Preserves sub-minute precision below 1 hour so UI & taskbar minute formatting
/// steps smoothly by 1 minute (and preserves `< 1 min`), while rounding to 0.1h at >= 1h.
/// Per-mouse BMS state path (`lamzu-maya` keeps legacy `bms_state.json`; other mice use isolated files).
pub(crate) fn bms_state_path_for_device(app_data_dir: &Path, device_kind: &str) -> PathBuf {
    if device_kind == "lamzu-maya" || device_kind.is_empty() {
        return app_data_dir.join("bms_state.json");
    }
    let safe = device_kind
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect::<String>();
    app_data_dir.join(format!("bms_state_{safe}.json"))
}

/// Per-mouse Charge ETA model path (`lamzu-maya` keeps legacy `charge_eta_model.json`; other mice use isolated files).
pub(crate) fn charge_model_path_for_device(app_data_dir: &Path, device_kind: &str) -> PathBuf {
    if device_kind == "lamzu-maya" || device_kind.is_empty() {
        return app_data_dir.join("charge_eta_model.json");
    }
    let safe = device_kind
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect::<String>();
    app_data_dir.join(format!("charge_eta_model_{safe}.json"))
}

/// Builds per-device `BmsParams` without altering `BmsParams::default()` or its frozen 571-byte
/// `compute_param_hash` layout. Empirical MAYA (`lamzu-maya`) stays bit-for-bit identical to V16.
pub(crate) fn bms_params_for_spec(spec: &crate::mouse_specs::MouseSpec) -> BmsParams {
    let mut params = BmsParams::default();
    params.wireless_only = spec.wireless_only;
    params.hot_swap_battery = spec.hot_swap_battery;
    params.flags.enable_cc_cv_charge = !spec.wireless_only;
    if spec.device_kind == "lamzu-maya" || spec.bms_calibration_tier == "empirical" {
        return params.with_recomputed_hash();
    }
    let q_init = (spec.battery_capacity_mah as f64).clamp(100.0, 1500.0);
    params.q_eff_init_mah = q_init;
    params.q_eff_min_mah = (q_init * 0.45).max(50.0);
    params.q_eff_max_mah = (q_init * 1.40).max(q_init + 50.0);
    params.flags.enable_lipo_knots = false;
    params.soh_enabled_profile_mask = if spec.supports_soh { 1 << 11 } else { 0 };
    params.with_recomputed_hash()
}

/// Compute device-spec remaining-hours ceiling from `mouse_specs` (scaled by current SOC).
#[cfg(test)]
pub(crate) fn clamp_x11_remaining_hours(hours: f64, virtual_soc_pct: f64) -> f64 {
    let ceiling =
        crate::mouse_specs::max_remaining_hours_for_soc("attack-shark-x11", 1000, virtual_soc_pct);
    round_remaining_hours(hours.min(ceiling))
}

fn parse_raw_input_vid(upper_name: &str) -> Option<u16> {
    let idx = upper_name.find("VID_")?;
    let hex = upper_name.get(idx + 4..idx + 8)?;
    u16::from_str_radix(hex, 16).ok()
}

fn is_supported_raw_input_device_name(upper_name: &str) -> bool {
    parse_raw_input_vid(upper_name)
        .is_some_and(|vid| crate::mouse_specs::all_registered_usb_vendor_ids().contains(&vid))
}

fn round_remaining_hours(h: f64) -> f64 {
    if !h.is_finite() || h <= 0.0 {
        return 0.0;
    }
    if h < 1.0 {
        (h * 1000.0).round() / 1000.0
    } else {
        (h * 10.0).round() / 10.0
    }
}

pub fn enrich_telemetry_with_bms_ex(
    mut tel: MouseTelemetry,
    _is_relaxed_anchor_poll: bool,
    hid_sample_arrived: bool,
    hid_ok: bool,
) -> MouseTelemetry {
    let Some(mutex) = BMS_RUNTIME.get() else {
        return tel;
    };
    let Ok(mut rt) = mutex.lock() else {
        return tel;
    };

    let mono_ms = monotonic_ms();
    let epoch_ms = current_epoch_ms();

    let (prof, _packed_wired) = unpack_profile_snapshot();
    // Isolate BMS learning state & Charge ETA model per mouse model so swapping mice on the same PC never mixes data.
    let Some(resolved_kind) = tel.device_kind.as_deref() else {
        return tel;
    };
    let device_spec = crate::mouse_specs::get_spec_for_device(resolved_kind);
    if device_spec.is_wired_only() {
        tel.battery_percent = 0;
        tel.is_charging = false;
        tel.virtual_battery_percent = None;
        tel.remaining_hours = None;
        tel.remaining_hours_active = None;
        tel.current_draw_ma = None;
        tel.sensor_power_state = None;
        tel.estimated_capacity_mah = None;
        tel.equivalent_cycles = None;
        tel.bms_confidence = None;
        tel.estimated_charge_minutes = None;
        tel.estimated_charge_minutes_to_target = None;
        tel.charge_status = None;
        tel.charge_pause_reason = None;
        tel.charge_confidence_pct = None;
        tel.today_usage_seconds = None;
        tel.today_battery_drain_pct = None;
        return tel;
    }
    if device_spec.wireless_only {
        tel.is_charging = false;
        tel.wired_connected = false;
    }
    let is_wired = !device_spec.wireless_only && tel.connection_mode == ConnectionMode::Wired;
    let is_charging = !device_spec.wireless_only && tel.is_charging;
    let is_connected = tel.dongle_connected || tel.wired_connected;
    let hw_pct = tel.battery_percent.min(100);
    if is_connected {
        crate::mouse_specs::ensure_spec_loaded_for_device(&rt.app_data_dir, resolved_kind);
        if rt.active_device_kind != resolved_kind {
            let (pending_ev_drops, pending_tk_drops) = rt.logger.pending_drops();
            let prev_file = PersistedBmsFile {
                state: rt.state.clone(),
                pending_ev_drops,
                pending_tk_drops,
            };
            save_bms_atomic(&rt.storage_path, &prev_file);
            save_daily_usage_atomic(&rt.daily_usage_path, &rt.daily_usage);
            crate::charge_eta::save_charge_model_atomic(
                &rt.charge_model_path,
                &rt.state.charge_eta.to_persisted(),
            );

            let next_spec = crate::mouse_specs::get_spec_for_device(resolved_kind);
            let next_params = bms_params_for_spec(&next_spec);
            let next_path = bms_state_path_for_device(&rt.app_data_dir, resolved_kind);
            let next_charge_path = charge_model_path_for_device(&rt.app_data_dir, resolved_kind);
            let next_daily_path = daily_usage_path_for_device(&rt.app_data_dir, resolved_kind);
            let today_str = crate::bms_logger::current_local_date_str();
            if let Ok(mut next_loaded) = load_bms_file(&next_path, prof, &next_params) {
                let charge_model = crate::charge_eta::load_charge_model_for_spec(
                    &next_charge_path,
                    next_spec.typical_full_charge_minutes,
                );
                next_loaded.state.charge_eta =
                    crate::charge_eta::ChargeEtaState::from_persisted(charge_model);
                next_loaded.state.prev_enable_cc_cv_charge = false;
                rt.state = next_loaded.state;
                rt.params = next_params;
                rt.storage_path = next_path;
                rt.charge_model_path = next_charge_path;
                rt.daily_usage_path = next_daily_path.clone();
                rt.daily_usage = load_daily_usage(&next_daily_path, &today_str);
                rt.last_daily_usage_save = Instant::now();
                rt.active_device_kind = resolved_kind.to_string();
                rt.last_disk_save = Instant::now();
            }
        }
    }

    let dt_ms = rt
        .state
        .last_mono_ms
        .map(|prev| mono_ms.saturating_sub(prev))
        .unwrap_or(0);

    // Snapshot monotonic Raw Input cumulative counters
    let cum_pkts = CUM_PKTS.load(Ordering::Relaxed);
    let cum_l1 = CUM_L1_COUNTS.load(Ordering::Relaxed);
    let cum_clicks = CUM_CLICKS.load(Ordering::Relaxed);
    let cum_scrolls = CUM_SCROLLS.load(Ordering::Relaxed);
    let cum_active_us = CUM_ACTIVE_US.load(Ordering::Relaxed);

    // Capture pre-increment cumulative counters for pre-step STATE_SNAPSHOT (§2.5-3)
    let pre_cum_pkts = rt.prev_cum_pkts;
    let pre_cum_l1 = rt.prev_cum_l1;
    let pre_cum_clicks = rt.prev_cum_clicks;
    let pre_cum_scrolls = rt.prev_cum_scrolls;
    let pre_cum_active_us = rt.prev_cum_active_us;

    let pkt_count = cum_pkts.saturating_sub(pre_cum_pkts);
    let l1_counts = cum_l1.saturating_sub(pre_cum_l1);
    let clicks = cum_clicks.saturating_sub(pre_cum_clicks);
    let scrolls = cum_scrolls.saturating_sub(pre_cum_scrolls);
    let active_us = cum_active_us.saturating_sub(pre_cum_active_us);

    rt.prev_cum_pkts = cum_pkts;
    rt.prev_cum_l1 = cum_l1;
    rt.prev_cum_clicks = cum_clicks;
    rt.prev_cum_scrolls = cum_scrolls;
    rt.prev_cum_active_us = cum_active_us;

    let gaps = GapHistogram {
        lt1ms: GAP_LT1MS.load(Ordering::Relaxed),
        ms1_10: GAP_1_10MS.load(Ordering::Relaxed),
        ms10_120: GAP_10_120MS.load(Ordering::Relaxed),
        ms120_1s: GAP_120MS_1S.load(Ordering::Relaxed),
        s1_10: GAP_1_10S.load(Ordering::Relaxed),
        s10_35: GAP_10_35S.load(Ordering::Relaxed),
        gt35s: GAP_GT35S.load(Ordering::Relaxed),
    };

    let last_pkt_mono = LAST_PACKET_MONO_MS.load(Ordering::Relaxed);
    let idle_gap_ms = if last_pkt_mono == 0 {
        0
    } else {
        mono_ms.saturating_sub(last_pkt_mono)
    };

    // Per spec 1.3: when cfg_hz is known via HID, obs_hz = cfg_hz so rho keeps physical meaning
    let obs_hz = prof.cfg_hz;

    let prev_charging = rt.state.prev_is_charging;
    let prev_wired = rt.state.prev_is_wired;
    let prev_hash = rt.state.prev_profile_hash;
    let cur_hash = profile_hash(prof);
    let active_dpi = ACTIVE_DPI.load(Ordering::Relaxed);

    let input = BmsInput {
        mono_ms,
        epoch_ms,
        hid_sample_arrived,
        hid_ok,
        hw_pct,
        is_charging,
        is_wired,
        is_connected,
        pkt_count,
        l1_counts,
        clicks,
        scrolls,
        active_us,
        obs_hz,
        profile: prof,
    };

    let cur_date = crate::bms_logger::current_local_date_str();
    let day_rollover = cur_date != rt.charge_diag_date;
    let flag_changed = rt.params.flags.enable_cc_cv_charge != rt.state.prev_enable_cc_cv_charge;
    let session_starting = rt.params.flags.enable_cc_cv_charge
        && is_wired
        && is_charging
        && !rt.state.charge_eta.session_active;
    if day_rollover || flag_changed || session_starting {
        let mut reasons: Vec<&str> = Vec::with_capacity(3);
        if day_rollover {
            reasons.push("day_rollover");
            rt.charge_diag_date = cur_date.clone();
        }
        if flag_changed {
            reasons.push("flag_changed");
        }
        if session_starting {
            reasons.push("session_start");
        }
        append_charge_snapshot_jsonl(
            &rt.log_dir,
            &cur_date,
            mono_ms,
            epoch_ms as i64,
            &reasons,
            rt.params.flags.enable_cc_cv_charge,
            &rt.state.charge_eta,
        );
    }

    let bms_flag_changed = (rt.params.flags.enable_cc_cv_charge != rt.prev_logged_cc_cv_charge)
        || (rt.params.flags.enable_charge_load_comp != rt.prev_logged_charge_load_comp);
    if day_rollover || bms_flag_changed {
        let mut pre_snap_row = LogRow {
            sample_sequence: 0,
            boot_id: rt.logger.boot_id(),
            session_id: rt.logger.session_id(),
            mono_ms,
            epoch_ms,
            dt_ms,
            event_type: "STATE_SNAPSHOT".to_string(),
            hid_sample_arrived: false,
            hid_ok: false,
            raw_hw_pct: hw_pct,
            is_charging,
            is_wired,
            is_connected,
            raw_hid_hex: String::new(),
            cum_pkts: pre_cum_pkts,
            cum_l1_counts: pre_cum_l1,
            cum_clicks: pre_cum_clicks,
            cum_scrolls: pre_cum_scrolls,
            cum_active_us: pre_cum_active_us,
            gaps: gaps.clone(),
            idle_gap_ms,
            active_dpi,
            cfg_hz: prof.cfg_hz,
            obs_hz,
            hyper: prof.hyper,
            fps20k: prof.fps20k,
            lod_code: prof.lod_code,
            msync: prof.msync,
            sleep_sec: prof.sleep_sec,
            notify_threshold_pct: prof.notify_threshold_pct,
            live_output_digest: 0,
            high_prio_dropped: 0,
            tick_dropped: 0,
            detail: String::new(),
        };
        rt.logger.flush_pending_gap_for_date(&cur_date, &pre_snap_row);
        pre_snap_row.sample_sequence = rt.logger.next_seq();
        rt.logger
            .send_state_snapshot_for_date(&cur_date, &pre_snap_row, &rt.state, &rt.params);
        rt.prev_logged_cc_cv_charge = rt.params.flags.enable_cc_cv_charge;
        rt.prev_logged_charge_load_comp = rt.params.flags.enable_charge_load_comp;
    }

    let (next_state, out) = bms_step(&rt.state, &input, &rt.params);
    rt.state = next_state;

    if let Some(chg) = out.charge_eta {
        if chg.persist_request {
            crate::charge_eta::save_charge_model_atomic(
                &rt.charge_model_path,
                &rt.state.charge_eta.to_persisted(),
            );
        }
        if let Some(diag) = chg.diag_row {
            append_charge_diag_csv(&rt.log_dir, &cur_date, &diag);
        }
    }

    let mut row = LogRow {
        sample_sequence: 0,
        boot_id: rt.logger.boot_id(),
        session_id: rt.logger.session_id(),
        mono_ms,
        epoch_ms,
        dt_ms,
        event_type: "TICK".to_string(),
        hid_sample_arrived,
        hid_ok,
        raw_hw_pct: hw_pct,
        is_charging,
        is_wired,
        is_connected,
        raw_hid_hex: String::new(),
        cum_pkts,
        cum_l1_counts: cum_l1,
        cum_clicks,
        cum_scrolls,
        cum_active_us,
        gaps,
        idle_gap_ms,
        active_dpi,
        cfg_hz: prof.cfg_hz,
        obs_hz,
        hyper: prof.hyper,
        fps20k: prof.fps20k,
        lod_code: prof.lod_code,
        msync: prof.msync,
        sleep_sec: prof.sleep_sec,
        notify_threshold_pct: prof.notify_threshold_pct,
        live_output_digest: out.live_output_digest,
        high_prio_dropped: 0,
        tick_dropped: 0,
        detail: String::new(),
    };

    // Flush any pending LOG_GAP before allocating sequence numbers for high-priority events
    rt.logger.flush_pending_gap_for_date(&cur_date, &row);

    // Emit high-priority events in frozen priority order (allocating sequence numbers BEFORE TICK)
    if dt_ms > (rt.params.discontinuity_mono_sec * 1000.0) as u64 {
        let mut ev = row.clone();
        ev.sample_sequence = rt.logger.next_seq();
        ev.event_type = "SLEEP_RESUME".to_string();
        ev.detail = format!("dt_ms={dt_ms}");
        rt.logger.send_event_for_date(&cur_date, &ev);
    }
    if out.clock_jump_event {
        let mut ev = row.clone();
        ev.sample_sequence = rt.logger.next_seq();
        ev.event_type = "CLOCK_JUMP".to_string();
        rt.logger.send_event_for_date(&cur_date, &ev);
    }
    if is_connected && (is_charging != prev_charging || is_wired != prev_wired) {
        let mut ev = row.clone();
        ev.sample_sequence = rt.logger.next_seq();
        ev.event_type = "PLUG_CHANGE".to_string();
        ev.detail = format!("chg={is_charging};wired={is_wired}");
        rt.logger.send_event_for_date(&cur_date, &ev);
    }
    if is_connected && cur_hash != prev_hash {
        let pp = rt.prev_profile;
        let mut diffs = Vec::new();
        if pp.cfg_hz != prof.cfg_hz {
            diffs.push(format!("hz:{}->{}", pp.cfg_hz, prof.cfg_hz));
        }
        if pp.hyper != prof.hyper {
            diffs.push(format!("hyper:{}->{}", pp.hyper, prof.hyper));
        }
        if pp.fps20k != prof.fps20k {
            diffs.push(format!("fps20k:{}->{}", pp.fps20k, prof.fps20k));
        }
        if pp.lod_code != prof.lod_code {
            diffs.push(format!("lod:{}->{}", pp.lod_code, prof.lod_code));
        }
        if pp.msync != prof.msync {
            diffs.push(format!("msync:{}->{}", pp.msync, prof.msync));
        }
        if pp.sleep_sec != prof.sleep_sec {
            diffs.push(format!("sleep:{}->{}", pp.sleep_sec, prof.sleep_sec));
        }
        rt.prev_profile = prof;
        let mut ev = row.clone();
        ev.sample_sequence = rt.logger.next_seq();
        ev.event_type = "PROFILE_CHANGE".to_string();
        ev.detail = if diffs.is_empty() {
            format!("hz={};hyper={};fps20k={}", prof.cfg_hz, prof.hyper, prof.fps20k)
        } else {
            diffs.join(";")
        };
        rt.logger.send_event_for_date(&cur_date, &ev);
    }
    if active_dpi != rt.prev_dpi {
        rt.prev_dpi = active_dpi;
        let mut ev = row.clone();
        ev.sample_sequence = rt.logger.next_seq();
        ev.event_type = "DPI_CHANGE".to_string();
        ev.detail = format!("dpi={active_dpi}");
        rt.logger.send_event_for_date(&cur_date, &ev);
    }
    if out.edge_event {
        let mut ev = row.clone();
        ev.sample_sequence = rt.logger.next_seq();
        ev.event_type = "HW_PCT_EDGE".to_string();
        ev.detail = format!(
            "q_eff={:.2};k_upd={}",
            out.q_eff_active_band_mah, out.kalman_updated
        );
        rt.logger.send_event_for_date(&cur_date, &ev);
    }
    if let Some(ext_ev) = out.ext_chg_event {
        let mut ev = row.clone();
        ev.sample_sequence = rt.logger.next_seq();
        ev.event_type = match ext_ev {
            crate::bms_core::ExtChgEvent::Cand => "EXT_CHG_CAND",
            crate::bms_core::ExtChgEvent::Drop => "EXT_CHG_DROP",
            crate::bms_core::ExtChgEvent::Confirmed => "EXT_CHG_CONFIRMED",
        }
        .to_string();
        ev.detail = format!("hw_pct={hw_pct};z_true={:.2}", out.z_true);
        rt.logger.send_event_for_date(&cur_date, &ev);
    }
    if out.display_resync_event {
        let mut ev = row.clone();
        ev.sample_sequence = rt.logger.next_seq();
        ev.event_type = "DISPLAY_RESYNC".to_string();
        ev.detail = format!("hw_pct={hw_pct};z_true={:.2}", out.z_true);
        rt.logger.send_event_for_date(&cur_date, &ev);
    }
    if hid_sample_arrived && !hid_ok {
        let should_emit = rt
            .last_hid_err_mono_ms
            .map(|prev| mono_ms.saturating_sub(prev) >= 10_000)
            .unwrap_or(true);
        if should_emit {
            rt.last_hid_err_mono_ms = Some(mono_ms);
            let mut ev = row.clone();
            ev.sample_sequence = rt.logger.next_seq();
            ev.event_type = "HID_ERROR".to_string();
            ev.detail = "hid_battery_read_failed".to_string();
            rt.logger.send_event_for_date(&cur_date, &ev);
        }
    }

    // Always emit TICK row after high-priority events (routed with producer cur_date)
    row.sample_sequence = rt.logger.next_seq();
    row.event_type = "TICK".to_string();
    rt.logger.send_tick_for_date(&cur_date, &row);

    // Periodic 6-hour post-step STATE_SNAPSHOT (seq > tick_seq so replay won't double-apply this tick)
    if mono_ms.saturating_sub(rt.last_snapshot_mono_ms) >= 6 * 3600 * 1000 {
        rt.last_snapshot_mono_ms = mono_ms;
        let mut snap = row.clone();
        rt.logger.flush_pending_gap_for_date(&cur_date, &snap);
        snap.sample_sequence = rt.logger.next_seq();
        rt.logger
            .send_state_snapshot_for_date(&cur_date, &snap, &rt.state, &rt.params);
    }

    // Periodic atomic state persistence (on edge or every 15 minutes)
    if out.edge_event || rt.last_disk_save.elapsed() >= Duration::from_secs(900) {
        let (pending_ev_drops, pending_tk_drops) = rt.logger.pending_drops();
        let file = PersistedBmsFile {
            state: rt.state.clone(),
            pending_ev_drops,
            pending_tk_drops,
        };
        save_bms_atomic(&rt.storage_path, &file);
        rt.last_disk_save = Instant::now();
    }

    // Map pure core output back to UI telemetry
    let state_label = if is_wired {
        "WIRED"
    } else if idle_gap_ms > (prof.sleep_sec as u64) * 1000 {
        "SLEEP"
    } else if active_us == 0 {
        "REST"
    } else if prof.hyper && prof.fps20k {
        "RUN_20K"
    } else if prof.hyper {
        "RUN_COMP"
    } else {
        "RUN"
    };

    let conf_label = match out.confidence {
        Confidence::Calibrating => "Calibrating",
        Confidence::Locked => "Locked",
        Confidence::Low => "Low",
    };

    let device_kind = tel
        .device_kind
        .as_deref()
        .unwrap_or(&rt.active_device_kind);
    if let Some(app_data_dir) = rt.storage_path.parent() {
        crate::mouse_specs::ensure_spec_loaded_for_device(app_data_dir, device_kind);
    }

    let eff_hz_for_ceiling = prof.cfg_hz.clamp(125, 8000);
    let clamp_for_device = |h: f64| -> f64 {
        let ceiling = crate::mouse_specs::max_remaining_hours_for_soc(
            device_kind,
            eff_hz_for_ceiling,
            out.virtual_soc_pct,
        );
        round_remaining_hours(h.min(ceiling))
    };

    tel.virtual_battery_percent = Some(out.virtual_soc_pct);
    tel.remaining_hours = out.display_remaining_hours.map(clamp_for_device);
    tel.remaining_hours_active = out.raw_remaining_hours.map(clamp_for_device);
    tel.current_draw_ma = Some((out.avg_current_ma * 100.0).round() / 100.0);
    tel.sensor_power_state = Some(state_label.to_string());
    tel.estimated_capacity_mah = Some(out.q_eff_active_band_mah.round());
    tel.equivalent_cycles = Some(0.0);
    tel.bms_confidence = Some(conf_label.to_string());

    let is_online_now = tel.wired_connected || tel.dongle_connected || tel.bluetooth_connected;
    let is_sleeping_now = state_label == "SLEEP";
    let is_charging_or_wired_now =
        !device_spec.wireless_only && (tel.is_charging || tel.wired_connected);
    let today_date = crate::bms_logger::current_local_date_str();
    let rolled_over = rt.daily_usage.record_tick(
        &today_date,
        dt_ms,
        is_online_now,
        is_sleeping_now,
        is_charging_or_wired_now,
        Some(out.virtual_soc_pct),
    );
    let full_charge_recorded = if device_spec.wireless_only {
        false
    } else {
        rt.daily_usage
            .record_full_charge_if_reached(tel.is_charging, tel.battery_percent, epoch_ms)
    };
    if rolled_over
        || full_charge_recorded
        || rt.last_daily_usage_save.elapsed() >= Duration::from_secs(60)
    {
        save_daily_usage_atomic(&rt.daily_usage_path, &rt.daily_usage);
        rt.last_daily_usage_save = Instant::now();
    }
    tel.equivalent_cycles = Some((rt.daily_usage.charge_cycles * 10.0).round() / 10.0);
    tel.today_usage_seconds = Some(rt.daily_usage.usage_seconds.round() as u64);
    tel.today_battery_drain_pct = Some((rt.daily_usage.battery_drain_pct * 10.0).round() / 10.0);
    if let Some(chg) = out.charge_eta {
        tel.estimated_charge_minutes = chg.estimated_charge_minutes;
        tel.charge_status = Some(chg.status.as_str().to_string());
        tel.charge_pause_reason = chg.pause_reason.map(|r| r.as_str().to_string());
        tel.charge_confidence_pct = chg.confidence_pct;
        if CHARGE_TARGET_ENABLED.load(Ordering::Relaxed) {
            let target_pct = CHARGE_TARGET_PCT.load(Ordering::Relaxed).clamp(50, 99) as u8;
            tel.estimated_charge_minutes_to_target = crate::charge_eta::estimate_minutes_to_target(
                &rt.state.charge_eta,
                &chg,
                mono_ms,
                target_pct,
            );
        } else {
            tel.estimated_charge_minutes_to_target = None;
        }
    }
    tel
}

/// Computes exact predicted remaining hours until the battery reaches `threshold_pct`
/// using the exact same formula as `bms_core::bms_step`.
pub fn estimate_hours_to_threshold(threshold_pct: u8) -> Option<f64> {
    let mutex = BMS_RUNTIME.get()?;
    let rt = mutex.lock().ok()?;
    if rt.state.prev_is_charging || rt.state.prev_is_wired {
        return None;
    }
    let (prof, _) = unpack_profile_snapshot();
    let eff_hz = prof.cfg_hz.clamp(125, 8000);
    let cur_band = band_key(eff_hz, prof.hyper);
    let idx = cur_band as usize;
    let d_pred = rt.state.d_short.max(rt.state.d_long).clamp(0.0, 1.0);
    let i_active_pred = active_base_current_ua(prof, eff_hz, true) as f64 / 1000.0
        + (eff_hz as f64 * q_rf(eff_hz) as f64 / 1_000_000.0) * rt.state.bands[idx].rho
        + rt.state.i_kin_ewma_ma;
    let i_idle_pred =
        ((1.0 - rt.state.f_sleep) * idle_awake_current_ua(prof, eff_hz, true) as f64
            + rt.state.f_sleep * 85.0)
            / 1000.0;
    let i_mixed_pred = d_pred * i_active_pred + (1.0 - d_pred) * i_idle_pred;
    let q_eff = rt.state.bands[idx].q_eff_mah;
    let target_th = true_soc(
        edge_boundary(threshold_pct.clamp(1, 99), rt.params.quant_mode),
        &rt.params,
    );
    let delta_soc = (rt.state.z_true - target_th).max(0.0);
    let hours = (q_eff * delta_soc / 100.0)
        / i_mixed_pred.max(rt.params.display_i_min_ma);
    let ceiling = crate::mouse_specs::max_remaining_hours_for_soc(
        &rt.active_device_kind,
        eff_hz,
        delta_soc,
    );
    Some(round_remaining_hours(hours.min(ceiling)))
}

pub fn get_bms_usage_snapshot() -> Option<BmsUsageSnapshot> {
    let mutex = BMS_RUNTIME.get()?;
    let rt = mutex.lock().ok()?;
    let spec = crate::mouse_specs::get_spec_for_device(&rt.active_device_kind);
    if spec.is_wired_only() {
        return None;
    }
    let (prof, _) = unpack_profile_snapshot();
    let eff_hz = prof.cfg_hz.clamp(125, 8000);
    let cur_band = band_key(eff_hz, prof.hyper);
    let mono_ms = monotonic_ms();
    let last_pkt_mono = LAST_PACKET_MONO_MS.load(Ordering::Relaxed);
    let idle_gap_sec = if last_pkt_mono == 0 {
        0.0
    } else {
        mono_ms.saturating_sub(last_pkt_mono) as f64 / 1000.0
    };
    let unplug_guard_rem_sec = if rt.state.prev_is_charging || rt.state.prev_is_wired {
        0.0
    } else {
        (rt.params.post_unplug_min_sec - rt.state.post_unplug_elapsed_sec)
            .max(0.0)
            .round()
    };

    let band_labels = [
        ("LowHzStd", "1K 以下 · 通常"),
        ("LowHzComp", "1K 以下 · 競技"),
        ("HighHzStd", "2K〜8K · 通常"),
        ("HighHzComp", "2K〜8K · 競技"),
    ];
    let bands = rt
        .state
        .bands
        .iter()
        .enumerate()
        .map(|(i, b)| BmsBandInfo {
            key: band_labels[i].0.to_string(),
            label: band_labels[i].1.to_string(),
            q_eff_mah: (b.q_eff_mah * 10.0).round() / 10.0,
            rho: (b.rho * 1000.0).round() / 1000.0,
            update_count: b.update_count,
            initialized: b.initialized,
            active: i == cur_band as usize,
        })
        .collect();

    let accuracy_pct =
        (calculate_confidence_score_pct(&rt.state, cur_band, mono_ms, &rt.params) * 10.0).round()
            / 10.0;

    let mode_label = if prof.hyper && prof.fps20k && spec.supports_20k_fps {
        "20K FPS".to_string()
    } else if prof.hyper && spec.supports_hyper_mode {
        "Hyper".to_string()
    } else {
        "Standard".to_string()
    };
    let expected_hours_at_current_hz = spec
        .hours_by_hz
        .get(&eff_hz.to_string())
        .copied()
        .or_else(|| {
            if spec.official_max_hours_1000hz > 0.0 {
                Some(spec.official_max_hours_1000hz)
            } else {
                None
            }
        });
    let active_duty_pct = (rt.state.d_short.max(rt.state.d_long).clamp(0.0, 1.0) * 100.0).round();

    Some(BmsUsageSnapshot {
        d_pred: rt.state.d_short.max(rt.state.d_long).clamp(0.0, 1.0),
        d_short: rt.state.d_short.clamp(0.0, 1.0),
        d_long: rt.state.d_long.clamp(0.0, 1.0),
        f_sleep: rt.state.f_sleep.clamp(0.0, 1.0),
        i_ewma_ma: (rt.state.i_ewma_ma * 100.0).round() / 100.0,
        i_kin_ewma_ma: (rt.state.i_kin_ewma_ma * 100.0).round() / 100.0,
        cum_pkts: CUM_PKTS.load(Ordering::Relaxed),
        cum_l1_counts: CUM_L1_COUNTS.load(Ordering::Relaxed),
        cum_clicks: CUM_CLICKS.load(Ordering::Relaxed),
        cum_scrolls: CUM_SCROLLS.load(Ordering::Relaxed),
        cum_active_sec: CUM_ACTIVE_US.load(Ordering::Relaxed) as f64 / 1_000_000.0,
        idle_gap_sec,
        unplug_guard_rem_sec,
        active_dpi: ACTIVE_DPI.load(Ordering::Relaxed),
        cfg_hz: prof.cfg_hz,
        hyper_mode: prof.hyper,
        fps20k: prof.fps20k,
        log_dir: rt.log_dir.to_string_lossy().to_string(),
        current_date: crate::bms_logger::current_local_date_str(),
        accuracy_pct,
        bands,
        weekly_history: rt.daily_usage.weekly_history_including_today(),
        charge_cycles: (rt.daily_usage.charge_cycles * 10.0).round() / 10.0,
        last_full_charge_at: rt.daily_usage.last_full_charge_at.clone(),
        estimate_basis: BmsEstimateBasis {
            polling_hz: eff_hz,
            mode_label,
            official_max_hours_1000hz: if spec.official_max_hours_1000hz > 0.0 {
                Some(spec.official_max_hours_1000hz)
            } else {
                None
            },
            expected_hours_at_current_hz,
            active_duty_pct,
            calibration_tier: spec.bms_calibration_tier.clone(),
        },
    })
}

pub fn log_user_label(label: &str) -> bool {
    let Some(mutex) = BMS_RUNTIME.get() else {
        return false;
    };
    let Ok(rt) = mutex.lock() else {
        return false;
    };
    let trimmed = label.trim();
    if trimmed.is_empty() {
        return false;
    }
    let mono_ms = monotonic_ms();
    let epoch_ms = current_epoch_ms();
    let (prof, is_wired) = unpack_profile_snapshot();
    let row = LogRow {
        sample_sequence: rt.logger.next_seq(),
        boot_id: rt.logger.boot_id(),
        session_id: rt.logger.session_id(),
        mono_ms,
        epoch_ms,
        dt_ms: 0,
        event_type: "USER_LABEL".to_string(),
        hid_sample_arrived: false,
        hid_ok: false,
        raw_hw_pct: rt.state.session_min_hw_pct,
        is_charging: rt.state.prev_is_charging,
        is_wired,
        is_connected: true,
        raw_hid_hex: String::new(),
        cum_pkts: CUM_PKTS.load(Ordering::Relaxed),
        cum_l1_counts: CUM_L1_COUNTS.load(Ordering::Relaxed),
        cum_clicks: CUM_CLICKS.load(Ordering::Relaxed),
        cum_scrolls: CUM_SCROLLS.load(Ordering::Relaxed),
        cum_active_us: CUM_ACTIVE_US.load(Ordering::Relaxed),
        gaps: GapHistogram {
            lt1ms: GAP_LT1MS.load(Ordering::Relaxed),
            ms1_10: GAP_1_10MS.load(Ordering::Relaxed),
            ms10_120: GAP_10_120MS.load(Ordering::Relaxed),
            ms120_1s: GAP_120MS_1S.load(Ordering::Relaxed),
            s1_10: GAP_1_10S.load(Ordering::Relaxed),
            s10_35: GAP_10_35S.load(Ordering::Relaxed),
            gt35s: GAP_GT35S.load(Ordering::Relaxed),
        },
        idle_gap_ms: 0,
        active_dpi: ACTIVE_DPI.load(Ordering::Relaxed),
        cfg_hz: prof.cfg_hz,
        obs_hz: prof.cfg_hz,
        hyper: prof.hyper,
        fps20k: prof.fps20k,
        lod_code: prof.lod_code,
        msync: prof.msync,
        sleep_sec: prof.sleep_sec,
        notify_threshold_pct: prof.notify_threshold_pct,
        live_output_digest: 0,
        high_prio_dropped: 0,
        tick_dropped: 0,
        detail: trimmed.to_string(),
    };
    rt.logger.send_event(&row);
    true
}

pub fn current_bms_log_dir() -> Option<PathBuf> {
    let mutex = BMS_RUNTIME.get()?;
    let rt = mutex.lock().ok()?;
    Some(rt.log_dir.clone())
}

/// Switches the active BMS log directory at runtime, moving/merging existing
/// CSV logs from the previous folder and persisting the new path.
pub fn change_bms_log_dir(new_dir: PathBuf) -> Result<String, String> {
    let Some(mutex) = BMS_RUNTIME.get() else {
        return Err("BMS runtime not initialized".to_string());
    };
    let mut rt = mutex.lock().map_err(|e| e.to_string())?;
    if rt.log_dir == new_dir {
        return Ok(new_dir.to_string_lossy().to_string());
    }

    ensure_marker_file(&new_dir);
    ensure_log_subdirs(&new_dir);
    let (ev_d, tk_d) = rt.logger.shutdown();

    // Move or merge existing logs from old root & 3 subfolders to new folder's 3 subfolders
    let subdirs = [
        (SUBDIR_BATTERY_LOGS, true),
        (SUBDIR_CHARGE_LOGS, true),
        (SUBDIR_CHARGE_SNAPSHOTS, false),
    ];
    for (sub, is_csv) in subdirs {
        let old_sub = rt.log_dir.join(sub);
        let new_sub = new_dir.join(sub);
        if let Ok(entries) = fs::read_dir(&old_sub) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_file() {
                    let name = entry.file_name().to_string_lossy().to_string();
                    move_or_merge_file(&p, &new_sub.join(&name), is_csv);
                }
            }
        }
    }
    let _ = fs::remove_file(rt.log_dir.join(LOG_DIR_MARKER_FILE));
    let _ = fs::remove_file(rt.log_dir.join(LEGACY_LOG_DIR_MARKER_FILE));

    save_log_dir_config(&rt.app_data_dir, &new_dir);
    let boot_id = current_epoch_ms();
    let mono_ms = monotonic_ms();
    let cur_date = crate::bms_logger::current_local_date_str();
    rt.logger = BmsLogger::start(new_dir.join(SUBDIR_BATTERY_LOGS), boot_id, 1, ev_d, tk_d);
    rt.log_dir = new_dir.clone();
    rt.last_snapshot_mono_ms = mono_ms;

    // Emit initial seed STATE_SNAPSHOT for the new boot_id immediately so subsequent ticks are replayable
    let mut init_snap = LogRow {
        sample_sequence: 0,
        boot_id,
        session_id: 1,
        mono_ms,
        epoch_ms: boot_id,
        dt_ms: 0,
        event_type: "STATE_SNAPSHOT".to_string(),
        hid_sample_arrived: false,
        hid_ok: false,
        raw_hw_pct: rt.state.session_min_hw_pct,
        is_charging: rt.state.prev_is_charging,
        is_wired: rt.state.prev_is_wired,
        is_connected: rt.state.prev_is_connected,
        raw_hid_hex: String::new(),
        cum_pkts: rt.prev_cum_pkts,
        cum_l1_counts: rt.prev_cum_l1,
        cum_clicks: rt.prev_cum_clicks,
        cum_scrolls: rt.prev_cum_scrolls,
        cum_active_us: rt.prev_cum_active_us,
        gaps: GapHistogram::default(),
        idle_gap_ms: 0,
        active_dpi: rt.prev_dpi,
        cfg_hz: rt.prev_profile.cfg_hz,
        obs_hz: rt.prev_profile.cfg_hz,
        hyper: rt.prev_profile.hyper,
        fps20k: rt.prev_profile.fps20k,
        lod_code: rt.prev_profile.lod_code,
        msync: rt.prev_profile.msync,
        sleep_sec: rt.prev_profile.sleep_sec,
        notify_threshold_pct: rt.prev_profile.notify_threshold_pct,
        live_output_digest: 0,
        high_prio_dropped: 0,
        tick_dropped: 0,
        detail: String::new(),
    };
    rt.logger.flush_pending_gap_for_date(&cur_date, &init_snap);
    init_snap.sample_sequence = rt.logger.next_seq();
    rt.logger
        .send_state_snapshot_for_date(&cur_date, &init_snap, &rt.state, &rt.params);

    Ok(new_dir.to_string_lossy().to_string())
}

// ============================================================================
// Zero-Idle-CPU Win32 Raw Input Sink Thread
// ============================================================================

type HWND = isize;
type HANDLE = isize;
type HINSTANCE = isize;
type LRESULT = isize;
type WPARAM = usize;
type LPARAM = isize;

#[repr(C)]
struct WNDCLASSEXW {
    cb_size: u32,
    style: u32,
    lpfn_wnd_proc: extern "system" fn(HWND, u32, WPARAM, LPARAM) -> LRESULT,
    cb_cls_extra: i32,
    cb_wnd_extra: i32,
    h_instance: HINSTANCE,
    h_icon: isize,
    h_cursor: isize,
    h_br_background: isize,
    lpsz_menu_name: *const u16,
    lpsz_class_name: *const u16,
    h_icon_sm: isize,
}

#[repr(C)]
struct POINT {
    x: i32,
    y: i32,
}

#[repr(C)]
struct MSG {
    hwnd: HWND,
    message: u32,
    w_param: WPARAM,
    l_param: LPARAM,
    time: u32,
    pt: POINT,
}

#[repr(C)]
struct RAWINPUTDEVICE {
    us_usage_page: u16,
    us_usage: u16,
    dw_flags: u32,
    hwnd_target: HWND,
}

#[repr(C)]
struct RAWINPUTHEADER {
    dw_type: u32,
    dw_size: u32,
    h_device: HANDLE,
    w_param: WPARAM,
}

#[repr(C)]
struct RAWMOUSE {
    us_flags: u16,
    ul_buttons: u32,
    ul_raw_buttons: u32,
    l_last_x: i32,
    l_last_y: i32,
    ul_extra_information: u32,
}

#[repr(C)]
struct RAWINPUT {
    header: RAWINPUTHEADER,
    mouse: RAWMOUSE,
}

const HWND_MESSAGE: HWND = -3;
const WM_INPUT: u32 = 0x00FF;
const RIDEV_INPUTSINK: u32 = 0x0000_0100;
const RID_INPUT: u32 = 0x1000_0003;
const RIDI_DEVICENAME: u32 = 0x2000_0007;
const PM_REMOVE: u32 = 0x0001;

#[link(name = "user32")]
unsafe extern "system" {
    fn RegisterClassExW(lpwcx: *const WNDCLASSEXW) -> u16;
    fn CreateWindowExW(
        dw_ex_style: u32,
        lp_class_name: *const u16,
        lp_window_name: *const u16,
        dw_style: u32,
        x: i32,
        y: i32,
        n_width: i32,
        n_height: i32,
        h_wnd_parent: HWND,
        h_menu: isize,
        h_instance: HINSTANCE,
        lp_param: isize,
    ) -> HWND;
    fn DefWindowProcW(hwnd: HWND, msg: u32, w_param: WPARAM, l_param: LPARAM) -> LRESULT;
    fn GetMessageW(lp_msg: *mut MSG, h_wnd: HWND, w_msg_min: u32, w_msg_max: u32) -> i32;
    fn PeekMessageW(
        lp_msg: *mut MSG,
        h_wnd: HWND,
        w_msg_min: u32,
        w_msg_max: u32,
        w_remove_msg: u32,
    ) -> i32;
    fn RegisterRawInputDevices(
        p_raw_input_devices: *const RAWINPUTDEVICE,
        ui_num_devices: u32,
        cb_size: u32,
    ) -> i32;
    fn GetRawInputData(
        h_raw_input: LPARAM,
        ui_command: u32,
        p_data: *mut u8,
        pcb_size: *mut u32,
        cb_size_header: u32,
    ) -> u32;
    fn GetRawInputDeviceInfoW(
        h_device: HANDLE,
        ui_command: u32,
        p_data: *mut u16,
        pcb_size: *mut u32,
    ) -> u32;
}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetModuleHandleW(lp_module_name: *const u16) -> HINSTANCE;
    fn QueryPerformanceCounter(lp_performance_count: *mut i64) -> i32;
    fn QueryPerformanceFrequency(lp_frequency: *mut i64) -> i32;
    fn MoveFileExW(lp_existing_file_name: *const u16, lp_new_file_name: *const u16, dw_flags: u32) -> i32;
}

extern "system" fn raw_wnd_proc(hwnd: HWND, msg: u32, w_param: WPARAM, l_param: LPARAM) -> LRESULT {
    unsafe { DefWindowProcW(hwnd, msg, w_param, l_param) }
}

fn to_wide(s: &str) -> Vec<u16> {
    OsStr::new(s)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

fn is_lamzu_device(h_device: HANDLE, cache: &mut HashMap<HANDLE, bool>) -> bool {
    if h_device == 0 {
        return true;
    }
    if let Some(&cached) = cache.get(&h_device) {
        return cached;
    }
    unsafe {
        let mut chars: u32 = 0;
        GetRawInputDeviceInfoW(h_device, RIDI_DEVICENAME, std::ptr::null_mut(), &mut chars);
        if chars == 0 || chars > 512 {
            cache.insert(h_device, true);
            return true;
        }
        let mut buf = vec![0u16; chars as usize];
        if GetRawInputDeviceInfoW(h_device, RIDI_DEVICENAME, buf.as_mut_ptr(), &mut chars)
            == u32::MAX
        {
            cache.insert(h_device, true);
            return true;
        }
        let name = String::from_utf16_lossy(&buf).to_ascii_uppercase();
        let is_supported = is_supported_raw_input_device_name(&name);
        cache.insert(h_device, is_supported);
        is_supported
    }
}

fn start_raw_input_coulomb_thread() {
    if RAW_INPUT_STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    thread::spawn(|| unsafe {
        let h_inst = GetModuleHandleW(std::ptr::null());
        let cls = to_wide("MayaDeckRawInputCoulombSink");
        let wc = WNDCLASSEXW {
            cb_size: std::mem::size_of::<WNDCLASSEXW>() as u32,
            style: 0,
            lpfn_wnd_proc: raw_wnd_proc,
            cb_cls_extra: 0,
            cb_wnd_extra: 0,
            h_instance: h_inst,
            h_icon: 0,
            h_cursor: 0,
            h_br_background: 0,
            lpsz_menu_name: std::ptr::null(),
            lpsz_class_name: cls.as_ptr(),
            h_icon_sm: 0,
        };
        RegisterClassExW(&wc);

        let hwnd = CreateWindowExW(
            0,
            cls.as_ptr(),
            to_wide("").as_ptr(),
            0,
            0,
            0,
            0,
            0,
            HWND_MESSAGE,
            0,
            h_inst,
            0,
        );
        if hwnd == 0 {
            return;
        }

        let rid = RAWINPUTDEVICE {
            us_usage_page: 0x01,
            us_usage: 0x02,
            dw_flags: RIDEV_INPUTSINK,
            hwnd_target: hwnd,
        };
        if RegisterRawInputDevices(&rid, 1, std::mem::size_of::<RAWINPUTDEVICE>() as u32) == 0 {
            return;
        }

        let mut qpc_freq: i64 = 10_000_000;
        QueryPerformanceFrequency(&mut qpc_freq);
        let qpc_to_us = 1_000_000.0 / (qpc_freq.max(1) as f64);

        let mut dev_cache: HashMap<HANDLE, bool> = HashMap::new();
        let mut prev_qpc: i64 = 0;
        let mut min_dt_us: f64 = 10_000.0;
        let mut burst_count: u32 = 0;

        let mut msg: MSG = std::mem::zeroed();
        while GetMessageW(&mut msg, hwnd, 0, 0) > 0 {
            if msg.message != WM_INPUT {
                continue;
            }

            let mut pkt_count: u64 = 0;
            let mut l1_counts: u64 = 0;
            let mut clicks: u64 = 0;
            let mut scrolls: u64 = 0;

            let mut cur_lparam = msg.l_param;
            loop {
                let mut raw_buf = [0u64; 8]; // 64 bytes, 8-byte aligned for RAWINPUT
                let mut sz = std::mem::size_of_val(&raw_buf) as u32;
                let res = GetRawInputData(
                    cur_lparam,
                    RID_INPUT,
                    raw_buf.as_mut_ptr() as *mut u8,
                    &mut sz,
                    std::mem::size_of::<RAWINPUTHEADER>() as u32,
                );
                if res != u32::MAX && (sz as usize) >= std::mem::size_of::<RAWINPUT>() {
                    let raw = std::ptr::read_unaligned(raw_buf.as_ptr() as *const RAWINPUT);
                    if raw.header.dw_type == 0
                        && is_lamzu_device(raw.header.h_device, &mut dev_cache)
                    {
                        pkt_count += 1;
                        l1_counts +=
                            (raw.mouse.l_last_x.unsigned_abs() + raw.mouse.l_last_y.unsigned_abs())
                                as u64;
                        if (raw.mouse.ul_buttons & 0x0155) != 0 {
                            clicks += 1;
                        }
                        if (raw.mouse.ul_buttons & 0x0400) != 0 {
                            scrolls += 1;
                        }
                    }
                }

                if PeekMessageW(&mut msg, hwnd, WM_INPUT, WM_INPUT, PM_REMOVE) == 0 {
                    break;
                }
                cur_lparam = msg.l_param;
            }

            if pkt_count == 0 {
                continue;
            }

            let mut now_qpc: i64 = 0;
            QueryPerformanceCounter(&mut now_qpc);
            LAST_PACKET_MONO_MS.store(monotonic_ms(), Ordering::Relaxed);

            CUM_PKTS.fetch_add(pkt_count, Ordering::Relaxed);
            CUM_L1_COUNTS.fetch_add(l1_counts, Ordering::Relaxed);
            CUM_CLICKS.fetch_add(clicks, Ordering::Relaxed);
            CUM_SCROLLS.fetch_add(scrolls, Ordering::Relaxed);

            let (prof, _) = unpack_profile_snapshot();
            let cfg_hz = prof.cfg_hz as u32;

            if prev_qpc > 0 && now_qpc > prev_qpc {
                let gap_us = (now_qpc - prev_qpc) as f64 * qpc_to_us;
                let dt_us = gap_us / (pkt_count as f64);

                // 7-bucket gap histogram for Phase 0 logger
                if gap_us < 1_000.0 {
                    GAP_LT1MS.fetch_add(1, Ordering::Relaxed);
                } else if gap_us < 10_000.0 {
                    GAP_1_10MS.fetch_add(1, Ordering::Relaxed);
                } else if gap_us < 120_000.0 {
                    GAP_10_120MS.fetch_add(1, Ordering::Relaxed);
                } else if gap_us < 1_000_000.0 {
                    GAP_120MS_1S.fetch_add(1, Ordering::Relaxed);
                } else if gap_us < 10_000_000.0 {
                    GAP_1_10S.fetch_add(1, Ordering::Relaxed);
                } else if gap_us < 35_000_000.0 {
                    GAP_10_35S.fetch_add(1, Ordering::Relaxed);
                } else {
                    GAP_GT35S.fetch_add(1, Ordering::Relaxed);
                    WAKE_ANCHOR_REQUESTED.store(true, Ordering::Release);
                }

                let active_us = gap_us.min(120_000.0) as u64;
                CUM_ACTIVE_US.fetch_add(active_us, Ordering::Relaxed);

                if dt_us > 60.0 && dt_us < 10_000.0 {
                    min_dt_us = min_dt_us.min(dt_us);
                    burst_count += pkt_count as u32;
                    if burst_count >= 24 {
                        let obs_hz = if min_dt_us <= 165.0 {
                            8000
                        } else if min_dt_us <= 330.0 {
                            4000
                        } else if min_dt_us <= 650.0 {
                            2000
                        } else if min_dt_us <= 1350.0 {
                            1000
                        } else if min_dt_us <= 2600.0 {
                            500
                        } else if min_dt_us <= 5200.0 {
                            250
                        } else {
                            125
                        };
                        OBSERVED_HZ_TIER.store(obs_hz, Ordering::Relaxed);
                        if obs_hz > cfg_hz as u16 {
                            HW_CONFIG_RESYNC_NEEDED.store(true, Ordering::Release);
                        }
                        burst_count = 0;
                        min_dt_us = 10_000.0;
                    }
                }
            } else {
                CUM_ACTIVE_US.fetch_add(1_000_000 / cfg_hz.max(125) as u64, Ordering::Relaxed);
            }
            prev_qpc = now_qpc;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn load_bms_file_rejects_future_schema_even_with_incompatible_fields() {
        let dir = std::env::temp_dir().join(format!(
            "maya_bms_future_schema_test_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("bms_state.json");

        // Future v7 file where existing fields have incompatible types/missing required fields
        let future_json = r#"{
            "state": {
                "state_schema_version": 7,
                "future_only_field": "incompatible"
            },
            "pending_ev_drops": 0,
            "pending_tk_drops": 0
        }"#;
        fs::write(&path, future_json).unwrap();

        let params = BmsParams::default();
        let prof = ProfileSnapshot::default();
        let err = load_bms_file(&path, prof, &params).unwrap_err();
        assert_eq!(err, crate::bms_core::RestoreError::UnsupportedSchemaVersion(7));

        // v5 -> v6 migration creates bms_state.v5.bak.json backup before migrating
        let mut v5_state = BmsState::new(prof, &params);
        v5_state.state_schema_version = 5;
        let v5_file = PersistedBmsFile {
            state: v5_state,
            pending_ev_drops: 0,
            pending_tk_drops: 0,
        };
        save_bms_atomic(&path, &v5_file);
        let migrated = load_bms_file(&path, prof, &params).unwrap();
        assert_eq!(migrated.state.state_schema_version, 6);
        assert!(dir.join("bms_state.v5.bak.json").exists());

        // Extreme u64 (> u32::MAX) must saturate to u32::MAX instead of truncating to 0
        let huge_json = r#"{
            "state": {
                "state_schema_version": 4294967296
            },
            "pending_ev_drops": 0,
            "pending_tk_drops": 0
        }"#;
        fs::write(&path, huge_json).unwrap();
        let err_huge = load_bms_file(&path, prof, &params).unwrap_err();
        assert_eq!(
            err_huge,
            crate::bms_core::RestoreError::UnsupportedSchemaVersion(u32::MAX)
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn flush_pending_gap_before_snapshot_preserves_monotonic_seq_and_date() {
        let dir = std::env::temp_dir().join(format!(
            "maya_bms_gap_seq_test_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();

        let mut logger = BmsLogger::start(dir.clone(), 42, 1, 2, 3);
        let params = BmsParams::default();
        let prof = ProfileSnapshot::default();
        let state = BmsState::new(prof, &params);
        let fixed_date = "2099-12-31";

        let mut snap = LogRow {
            sample_sequence: 0,
            boot_id: 42,
            session_id: 1,
            mono_ms: 1000,
            epoch_ms: 1_700_000_000_000,
            dt_ms: 0,
            event_type: "STATE_SNAPSHOT".to_string(),
            hid_sample_arrived: false,
            hid_ok: false,
            raw_hw_pct: 80,
            is_charging: false,
            is_wired: false,
            is_connected: true,
            raw_hid_hex: String::new(),
            cum_pkts: 0,
            cum_l1_counts: 0,
            cum_clicks: 0,
            cum_scrolls: 0,
            cum_active_us: 0,
            gaps: GapHistogram::default(),
            idle_gap_ms: 0,
            active_dpi: 800,
            cfg_hz: 1000,
            obs_hz: 1000,
            hyper: false,
            fps20k: false,
            lod_code: 1,
            msync: false,
            sleep_sec: 60,
            notify_threshold_pct: 20,
            live_output_digest: 0,
            high_prio_dropped: 0,
            tick_dropped: 0,
            detail: String::new(),
        };
        logger.flush_pending_gap_for_date(fixed_date, &snap);
        snap.sample_sequence = logger.next_seq();
        logger.send_state_snapshot_for_date(fixed_date, &snap, &state, &params);
        let _ = logger.shutdown();

        let csv = fs::read_to_string(dir.join(format!("bms_events_{fixed_date}.csv"))).unwrap();
        let lines: Vec<&str> = csv.lines().skip(1).collect();
        assert_eq!(lines.len(), 2);
        let f0 = crate::bms_logger::parse_csv_line(lines[0]);
        let f1 = crate::bms_logger::parse_csv_line(lines[1]);
        assert_eq!(f0[6], "LOG_GAP");
        assert_eq!(f1[6], "STATE_SNAPSHOT");
        let seq0: u64 = f0[0].parse().unwrap();
        let seq1: u64 = f1[0].parse().unwrap();
        assert!(seq0 < seq1, "LOG_GAP seq ({seq0}) must be < STATE_SNAPSHOT seq ({seq1})");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn round_remaining_hours_preserves_minute_precision_under_1h() {
        assert_eq!(round_remaining_hours(f64::NAN), 0.0);
        assert_eq!(round_remaining_hours(-0.5), 0.0);
        assert_eq!(round_remaining_hours(0.0), 0.0);
        // 14 seconds -> 0.004h preserved (not rounded to 0.0) so UI shows "< 1 min"
        assert_eq!(round_remaining_hours(0.004), 0.004);
        // 17 minutes -> 0.283h (instead of coarse 0.3h = 18m)
        assert_eq!(round_remaining_hours(17.0 / 60.0), 0.283);
        // 59 minutes -> 0.983h
        assert_eq!(round_remaining_hours(59.0 / 60.0), 0.983);
        // >= 1 hour -> 0.1h rounding
        assert_eq!(round_remaining_hours(1.0), 1.0);
        assert_eq!(round_remaining_hours(12.34), 12.3);
    }

    #[test]
    fn x11_bms_ceiling_and_raw_input_vid_support() {
        assert!(is_supported_raw_input_device_name("\\\\?\\HID#VID_37B0&PID_0001"));
        assert!(is_supported_raw_input_device_name("\\\\?\\HID#VID_373E&PID_001E"));
        assert!(is_supported_raw_input_device_name("\\\\?\\HID#VID_1D57&PID_FA60"));
        assert!(is_supported_raw_input_device_name("\\\\?\\HID#VID_046D&PID_C547"));
        assert!(!is_supported_raw_input_device_name("\\\\?\\HID#VID_DEAD&PID_BEEF"));
        assert_eq!(clamp_x11_remaining_hours(140.0, 100.0), 65.0);
        assert_eq!(clamp_x11_remaining_hours(120.0, 50.0), 32.5);
        assert_eq!(clamp_x11_remaining_hours(18.4, 50.0), 18.4);

        let base = Path::new("app_data");
        assert_eq!(
            bms_state_path_for_device(base, "lamzu-maya"),
            base.join("bms_state.json")
        );
        assert_eq!(
            bms_state_path_for_device(base, "attack-shark-x11"),
            base.join("bms_state_attack-shark-x11.json")
        );
        assert_eq!(
            charge_model_path_for_device(base, "lamzu-maya"),
            base.join("charge_eta_model.json")
        );
        assert_eq!(
            charge_model_path_for_device(base, ""),
            base.join("charge_eta_model.json")
        );
        assert_eq!(
            charge_model_path_for_device(base, "attack-shark-x11"),
            base.join("charge_eta_model_attack-shark-x11.json")
        );
    }

    #[test]
    fn bms_params_for_spec_preserves_maya_v16_and_seeds_non_maya() {
        let maya_spec = crate::mouse_specs::builtin_spec("lamzu-maya");
        let mut expected_maya = BmsParams::default();
        expected_maya.flags.enable_cc_cv_charge = true;
        let expected_maya = expected_maya.with_recomputed_hash();
        let actual_maya = bms_params_for_spec(&maya_spec);
        assert_eq!(actual_maya.param_hash, expected_maya.param_hash);
        assert_eq!(actual_maya.q_eff_init_mah, expected_maya.q_eff_init_mah);
        assert!(actual_maya.flags.enable_lipo_knots);

        let x11_spec = crate::mouse_specs::builtin_spec("attack-shark-x11");
        let actual_x11 = bms_params_for_spec(&x11_spec);
        assert_eq!(actual_x11.q_eff_init_mah, 300.0);
        assert!(!actual_x11.flags.enable_lipo_knots);
        assert_eq!(actual_x11.soh_enabled_profile_mask, 0);
        assert!(!actual_x11.wireless_only);
        assert!(!actual_x11.hot_swap_battery);
        assert!(actual_x11.flags.enable_cc_cv_charge);
    }

    #[test]
    fn bms_params_for_spec_wires_wireless_only_and_hot_swap_battery() {
        let mut spec = crate::mouse_specs::builtin_spec("attack-shark-x11");
        spec.wireless_only = true;
        spec.hot_swap_battery = true;
        let params = bms_params_for_spec(&spec);
        assert!(params.wireless_only);
        assert!(params.hot_swap_battery);
        assert!(!params.flags.enable_cc_cv_charge);
    }

    #[test]
    fn daily_usage_tracker_accumulates_usage_and_drain_and_resets_on_new_date() {
        let mut tracker = DailyUsageState::new_for_date("2026-12-08".to_string());
        // Online, active, discharging from 80.0% -> 78.5% -> 77.0%
        assert!(!tracker.record_tick("2026-12-08", 5_000, true, false, false, Some(80.0)));
        assert!(!tracker.record_tick("2026-12-08", 5_000, true, false, false, Some(78.5)));
        assert!(!tracker.record_tick("2026-12-08", 5_000, true, false, false, Some(77.0)));
        // Sleeping tick should not add usage seconds
        assert!(!tracker.record_tick("2026-12-08", 5_000, true, true, false, Some(77.0)));
        // Charging tick should not add drain
        assert!(!tracker.record_tick("2026-12-08", 5_000, true, false, true, Some(95.0)));
        assert!((tracker.usage_seconds - 20.0).abs() < 1e-6);
        assert!((tracker.battery_drain_pct - 3.0).abs() < 1e-6);

        // Date rollover resets both counters
        assert!(tracker.record_tick("2026-12-09", 2_000, true, false, false, Some(95.0)));
        assert!((tracker.usage_seconds - 2.0).abs() < 1e-6);
        assert!((tracker.battery_drain_pct - 0.0).abs() < 1e-6);
    }
}
