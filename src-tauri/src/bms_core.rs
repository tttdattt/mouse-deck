//! MAYA DECK Virtual BMS — Phase 1 Pure Functional Core (`bms_core.rs`)
//!
//! Strictly adheres to Virtual BMS v2.26-rev17 frozen specification:
//! - Zero internal clock, I/O, or OS API calls (`bms_step` is a pure function).
//! - Fixed-size `[BandState; 4]` (zero per-tick heap allocation).
//! - Guard ordering G0 -> G1 -> G2 -> G3 -> G4 -> G5 and exclusive Branch 1/2/3a/3b.
//! - SOH 3-state machine (`NeverDisplayed` / `HealthyDisplayed` / `RecoveryBlocked`).

use serde::{Deserialize, Serialize};
use std::fmt;

// ============================================================================
// 1.0 Shared Version & Polling Constants (v2.26-rev17)
// ============================================================================

/// Model revision recorded in `STATE_SNAPSHOT` for deterministic replay contract (V16).
pub const BMS_MODEL_REV: u32 = 229;

/// Persisted `bms_state.json` schema version (`v2 -> v3 -> v4 -> v5 -> v6`).
pub const STATE_SCHEMA_VERSION: u32 = 6;

/// Parameter hash format version (No. 1 in 571-byte `compute_param_hash`).
pub const PARAM_HASH_FORMAT_VERSION: u32 = 2;

/// Shared HID battery polling cadence constants (referenced by both `lib.rs` and `BmsParams`).
pub const DEFAULT_HID_POLL_INTERVAL_MS: u32 = 8_000;
pub const BATTERY_POLL_TICK_DIVISOR: u32 = 14;
pub const DEFAULT_HID_FRESH_MULT: u64 = 2;
pub const DEFAULT_HID_COMM_TIMEOUT_MS: u64 = 25_000;
pub const DEFAULT_SOH_MAX_STEP_PCT: f64 = 2.0;
pub const DEFAULT_SOH_SLEW_K_PER_HW_PCT: f64 = 0.25;
pub const DEFAULT_SOH_MAX_CYCLE_DELTA_PCT: f64 = 5.0;
pub const RESYNC_CAND_EXPIRY_MS: u64 = 30_000;
pub const EXT_CHG_CAND_EXPIRY_MS: u64 = 30_000;
pub const TAU_Z_DISPLAY_FAST_SEC: f64 = 12.0;
/// Minimum upward hardware battery jump (%) that triggers immediate hot-swap cell resync
/// when `BmsParams::hot_swap_battery` is enabled.
pub const HOT_SWAP_JUMP_MIN_PCT: u8 = 20;

/// Valid profile enable bitmask (bits 0..11).
pub const VALID_PROFILE_MASK: u32 = 0x0FFF;
/// Phase A allowed profile bitmask: 1K/OFF/OFF (bit 0), 4K (bits 6..8), 8K (bits 9..11, primary bit 11).
pub const PHASE_A_ALLOWED_MASK: u32 =
    (1 << 0) | (1 << 6) | (1 << 7) | (1 << 8) | (1 << 9) | (1 << 10) | (1 << 11);
/// Phase A forbidden profile bitmask (1K hyper/20K + 2K all modes).
pub const PHASE_A_FORBIDDEN_MASK: u32 = VALID_PROFILE_MASK & !PHASE_A_ALLOWED_MASK;

/// Exact-match profile bit for SOH learning enablement (V16 §1-B.6).
#[inline]
pub fn profile_enable_bit(eff_hz: u16, hyper: bool, fps20k: bool) -> u32 {
    let freq_idx: u32 = match eff_hz {
        1000 => 0,
        2000 => 1,
        4000 => 2,
        8000 => 3,
        _ => return 0,
    };
    let mode_idx: u32 = match (hyper, fps20k) {
        (false, false) => 0,
        (true, false) => 1,
        (true, true) => 2,
        (false, true) => return 0,
    };
    1u32 << (freq_idx * 3 + mode_idx)
}

/// Validates a candidate production `soh_enabled_profile_mask` against V16 rules.
#[inline]
pub fn validate_candidate_profile_mask(
    mask: u32,
    passed_gates_mask: u32,
    require_primary: bool,
) -> bool {
    (mask & !VALID_PROFILE_MASK) == 0
        && (mask & !PHASE_A_ALLOWED_MASK) == 0
        && (mask & !passed_gates_mask) == 0
        && (!require_primary || (mask & (1 << 11)) != 0)
}

// ============================================================================
// 1.1 64-bit FNV-1a Hashing Conventions
// ============================================================================

const FNV_OFFSET_BASIS: u64 = 0xcbf29ce484222325;
const FNV_PRIME: u64 = 0x100000001b3;

#[derive(Clone, Copy)]
struct Fnv1a {
    hash: u64,
    bytes_written: usize,
}

impl Fnv1a {
    #[inline]
    fn new() -> Self {
        Self {
            hash: FNV_OFFSET_BASIS,
            bytes_written: 0,
        }
    }

    #[inline]
    fn write_bytes(&mut self, bytes: &[u8]) {
        for &b in bytes {
            self.hash ^= b as u64;
            self.hash = self.hash.wrapping_mul(FNV_PRIME);
        }
        self.bytes_written += bytes.len();
    }

    #[inline]
    fn write_u8(&mut self, v: u8) {
        self.write_bytes(&[v]);
    }

    #[inline]
    fn write_bool(&mut self, v: bool) {
        self.write_u8(if v { 1 } else { 0 });
    }

    #[inline]
    fn write_u16(&mut self, v: u16) {
        self.write_bytes(&v.to_le_bytes());
    }

    #[inline]
    fn write_u32(&mut self, v: u32) {
        self.write_bytes(&v.to_le_bytes());
    }

    #[inline]
    fn write_u64(&mut self, v: u64) {
        self.write_bytes(&v.to_le_bytes());
    }

    #[inline]
    fn write_i64(&mut self, v: i64) {
        self.write_bytes(&v.to_le_bytes());
    }

    #[inline]
    fn finish(self) -> u64 {
        self.hash
    }
}

/// Canonical `f64` bit representation (§2.5-1):
/// - Any `NaN` -> `0x7ff8_0000_0000_0000`
/// - `+Inf` / `-Inf` -> IEEE-754 bits
/// - `+0.0` / `-0.0` -> `0`
/// - Other finite values -> `x.to_bits()`
#[inline]
pub fn norm_f64_bits(x: f64) -> u64 {
    if x.is_nan() {
        0x7ff8_0000_0000_0000
    } else if x == f64::INFINITY {
        f64::INFINITY.to_bits()
    } else if x == f64::NEG_INFINITY {
        f64::NEG_INFINITY.to_bits()
    } else if x == 0.0 {
        0
    } else {
        x.to_bits()
    }
}

/// Deterministic `f64 -> i64` quantization for `compute_live_output_digest_v228` (§2.5-4).
#[inline]
pub fn quantize_digest_f64(x: f64) -> i64 {
    if x.is_finite() {
        (x * 10_000.0).round().clamp(-1e12, 1e12) as i64
    } else {
        i64::MIN
    }
}

#[inline]
fn write_opt_f64(h: &mut Fnv1a, opt: Option<f64>) {
    match opt {
        None => h.write_u8(0x00),
        Some(v) if !v.is_finite() => h.write_u8(0x02),
        Some(v) => {
            h.write_u8(0x01);
            h.write_u64(norm_f64_bits(v));
        }
    }
}

/// 8-byte profile hash excluding `active_dpi` and `notify_threshold_pct` (managed independently).
#[inline]
pub fn profile_hash(p: ProfileSnapshot) -> u64 {
    let mut h = Fnv1a::new();
    h.write_u16(p.cfg_hz);
    h.write_bool(p.hyper);
    h.write_bool(p.fps20k);
    h.write_u8(p.lod_code);
    h.write_bool(p.msync);
    h.write_u16(p.sleep_sec);
    h.finish()
}

/// Legacy 32-byte live output digest over `[z_true, h_raw.unwrap_or(-1.0), q_eff_active, d_pred]`.
/// Preserved untouched for legacy unit test compatibility.
#[inline]
pub fn compute_live_output_digest(
    z_true: f64,
    h_raw: Option<f64>,
    q_eff_active: f64,
    d_pred: f64,
) -> u64 {
    let vals = [z_true, h_raw.unwrap_or(-1.0), q_eff_active, d_pred];
    let mut h = Fnv1a::new();
    for x in vals {
        let q = if x.is_finite() {
            (x * 10_000.0).round().clamp(-1e12, 1e12) as i64
        } else {
            i64::MIN
        };
        h.write_i64(q);
    }
    h.finish()
}

/// Deterministic rev228 live output digest (§2.5-4).
#[inline]
pub fn compute_live_output_digest_v228(
    z_true: f64,
    h_raw: Option<f64>,
    q_eff_active: f64,
    d_pred: f64,
    battery_health_pct: Option<f64>,
    battery_health_status: SohStatus,
) -> u64 {
    let mut h = Fnv1a::new();
    h.write_i64(quantize_digest_f64(z_true));
    h.write_i64(quantize_digest_f64(q_eff_active));
    h.write_i64(quantize_digest_f64(d_pred));
    write_opt_f64(&mut h, h_raw);
    write_opt_f64(&mut h, battery_health_pct);
    h.write_u8(battery_health_status as u8);
    h.finish()
}

// ============================================================================
// 1.2 Frozen Core Data Types
// ============================================================================

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[repr(u8)]
pub enum SohStatus {
    Uncalibrated = 0,
    Provisional = 1,
    Calibrated = 2,
}

impl SohStatus {
    #[inline]
    pub fn as_str(&self) -> &'static str {
        match self {
            SohStatus::Uncalibrated => "Uncalibrated",
            SohStatus::Provisional => "Provisional",
            SohStatus::Calibrated => "Calibrated",
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[repr(u8)]
pub enum RfLinkCalibrationStatus {
    /// 0..=1499 Hz (1K): baseline model (0 uA added)
    Baseline = 0,
    /// 3000..=5999 Hz (4K): calibrated-on: 11-21/22 (pending independent validation)
    EmpiricalCalibrated = 1,
    /// 2K / 8K: provisional extrapolation (pending dedicated discharge logs)
    ProvisionalExtrapolated = 2,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct RfLinkSpec {
    pub link_ua: u32,
    pub calibration: RfLinkCalibrationStatus,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[repr(u8)]
pub enum BandKey {
    LowHzStd = 0,
    LowHzComp = 1,
    HighHzStd = 2,
    HighHzComp = 3,
}

pub const ALL_BAND_KEYS: [BandKey; 4] = [
    BandKey::LowHzStd,
    BandKey::LowHzComp,
    BandKey::HighHzStd,
    BandKey::HighHzComp,
];

#[inline]
pub fn band_key(eff_hz: u16, hyper: bool) -> BandKey {
    match (eff_hz < 1500, hyper) {
        (true, false) => BandKey::LowHzStd,
        (true, true) => BandKey::LowHzComp,
        (false, false) => BandKey::HighHzStd,
        (false, true) => BandKey::HighHzComp,
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[repr(u8)]
pub enum Confidence {
    Calibrating = 0,
    Locked = 1,
    Low = 2,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[repr(u8)]
pub enum QuantMode {
    Floor = 0,
    Round = 1,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct BandState {
    pub key: BandKey,
    pub q_eff_mah: f64,
    pub p_var: f64,
    pub rho: f64,
    pub update_count: u32,
    pub initialized: bool,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct EdgeAnchor {
    pub hw_pct: u8,
    pub z_anchor_true: f64,
    pub i_ewma_ma: f64,
    pub band_key: BandKey,
    pub delta_q_mah: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProfileSnapshot {
    pub cfg_hz: u16,
    pub hyper: bool,
    pub fps20k: bool,
    pub lod_code: u8,
    pub msync: bool,
    pub sleep_sec: u16,
    pub active_dpi: u16,
    pub notify_threshold_pct: u8,
}

impl Default for ProfileSnapshot {
    fn default() -> Self {
        Self {
            cfg_hz: 1000,
            hyper: false,
            fps20k: false,
            lod_code: 1,
            msync: true,
            sleep_sec: 60,
            active_dpi: 1600,
            notify_threshold_pct: 20,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct BmsFeatureFlags {
    pub enable_lipo_knots: bool,
    pub enable_kalman_q_eff: bool,
    pub enable_velocity_shutter: bool,
    pub enable_thevenin_rc: bool,
    pub enable_rebound_rint: bool,
    pub enable_cc_cv_charge: bool,
    #[serde(default)]
    pub enable_charge_load_comp: bool,
}

impl Default for BmsFeatureFlags {
    fn default() -> Self {
        Self {
            enable_lipo_knots: true,
            enable_kalman_q_eff: true,
            enable_velocity_shutter: false,
            enable_thevenin_rc: false,
            enable_rebound_rint: false,
            enable_cc_cv_charge: false,
            enable_charge_load_comp: false,
        }
    }
}

fn default_hid_comm_timeout_ms() -> u64 {
    DEFAULT_HID_COMM_TIMEOUT_MS
}

fn default_soh_max_step_pct() -> f64 {
    DEFAULT_SOH_MAX_STEP_PCT
}

fn default_soh_slew_k_per_hw_pct() -> f64 {
    DEFAULT_SOH_SLEW_K_PER_HW_PCT
}

fn default_soh_max_cycle_delta_pct() -> f64 {
    DEFAULT_SOH_MAX_CYCLE_DELTA_PCT
}

fn default_soh_q_est_mah() -> f64 {
    300.0
}

fn default_soh_p_var() -> f64 {
    3600.0
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BmsParams {
    pub param_hash: u64,
    pub flags: BmsFeatureFlags,
    pub quant_mode: QuantMode,
    pub knots: [(f64, f64); 7],
    pub z_cut_true_soc: f64,
    pub hid_poll_interval_ms: u32,
    pub hid_fresh_mult: u64,
    #[serde(default = "default_hid_comm_timeout_ms")]
    pub hid_comm_timeout_ms: u64,
    pub tau_z_normal_sec: f64,
    pub tau_z_fast_sec: f64,
    pub post_rest_trigger_sec: f64,
    pub post_rest_window_sec: f64,
    pub post_unplug_min_sec: f64,
    pub post_unplug_min_mah: f64,
    pub low_load_ma_thresh: f64,
    pub max_edge_load_diff_ma: f64,
    pub min_edge_delta_z: f64,
    pub mid_band_lo_pct: u8,
    pub mid_band_hi_pct: u8,
    pub tau_i_ewma_sec: f64,
    pub tau_d_short_sec: f64,
    pub tau_d_long_sec: f64,
    pub tau_rho_sec: f64,
    pub rho_min: f64,
    pub rho_min_active_sec: f64,
    pub tau_f_sleep_sec: f64,
    pub f_sleep_max: f64,
    pub away_pause_sec: f64,
    pub long_away_reset_sec: f64,
    pub discontinuity_mono_sec: f64,
    pub clock_jump_wall_sec: f64,
    pub disc_resync_pct_diff: f64,
    pub q_eff_init_mah: f64,
    pub q_eff_min_mah: f64,
    pub q_eff_max_mah: f64,
    pub p_var_init: f64,
    pub p_var_min: f64,
    pub p_var_max: f64,
    pub p_var_profile_bump: f64,
    pub q_proc_var: f64,
    pub r_meas_edge_num: f64,
    pub r_meas_model_frac: f64,
    pub k_min: f64,
    pub k_max: f64,
    pub huber_delta_mah: f64,
    pub anom_r_thresh: f64,
    pub normal_r_thresh: f64,
    pub anom_consec_trip: u8,
    pub same_sign_slow_trip: u8,
    pub normal_consec_recover: u8,
    pub slow_gain_scale: f64,
    pub display_i_min_ma: f64,
    pub display_i_max_ma: f64,
    pub slew_rel_per_min: f64,
    pub slew_min_h_per_min: f64,
    pub max_clicks_per_tick: u64,
    pub max_scrolls_per_tick: u64,
    #[serde(default = "default_soh_max_step_pct")]
    pub soh_max_step_pct: f64,
    #[serde(default = "default_soh_slew_k_per_hw_pct")]
    pub soh_slew_k_per_hw_pct: f64,
    #[serde(default = "default_soh_max_cycle_delta_pct")]
    pub soh_max_cycle_delta_pct: f64,
    #[serde(default)]
    pub soh_enabled_profile_mask: u32,
    #[serde(default)]
    pub wireless_only: bool,
    #[serde(default)]
    pub hot_swap_battery: bool,
}

impl BmsParams {
    fn compute_param_hash_with_len(&self) -> (u64, usize) {
        let BmsParams {
            param_hash: _,
            flags,
            quant_mode,
            knots,
            z_cut_true_soc,
            hid_poll_interval_ms,
            hid_fresh_mult,
            hid_comm_timeout_ms,
            tau_z_normal_sec,
            tau_z_fast_sec,
            post_rest_trigger_sec,
            post_rest_window_sec,
            post_unplug_min_sec,
            post_unplug_min_mah,
            low_load_ma_thresh,
            max_edge_load_diff_ma,
            min_edge_delta_z,
            mid_band_lo_pct,
            mid_band_hi_pct,
            tau_i_ewma_sec,
            tau_d_short_sec,
            tau_d_long_sec,
            tau_rho_sec,
            rho_min,
            rho_min_active_sec,
            tau_f_sleep_sec,
            f_sleep_max,
            away_pause_sec,
            long_away_reset_sec,
            discontinuity_mono_sec,
            clock_jump_wall_sec,
            disc_resync_pct_diff,
            q_eff_init_mah,
            q_eff_min_mah,
            q_eff_max_mah,
            p_var_init,
            p_var_min,
            p_var_max,
            p_var_profile_bump,
            q_proc_var,
            r_meas_edge_num,
            r_meas_model_frac,
            k_min,
            k_max,
            huber_delta_mah,
            anom_r_thresh,
            normal_r_thresh,
            anom_consec_trip,
            same_sign_slow_trip,
            normal_consec_recover,
            slow_gain_scale,
            display_i_min_ma,
            display_i_max_ma,
            slew_rel_per_min,
            slew_min_h_per_min,
            max_clicks_per_tick,
            max_scrolls_per_tick,
            soh_max_step_pct,
            soh_slew_k_per_hw_pct,
            soh_max_cycle_delta_pct,
            soh_enabled_profile_mask,
            wireless_only: _,
            hot_swap_battery: _,
        } = self;

        let BmsFeatureFlags {
            enable_lipo_knots,
            enable_kalman_q_eff,
            enable_velocity_shutter,
            enable_thevenin_rc,
            enable_rebound_rint,
            enable_cc_cv_charge: _,
            enable_charge_load_comp: _,
        } = *flags;

        let mut h = Fnv1a::new();
        // No. 1 (4B) -> 4B
        h.write_u32(PARAM_HASH_FORMAT_VERSION);
        // No. 2..6 (5B) -> 9B
        h.write_bool(enable_lipo_knots);
        h.write_bool(enable_kalman_q_eff);
        h.write_bool(enable_velocity_shutter);
        h.write_bool(enable_thevenin_rc);
        h.write_bool(enable_rebound_rint);
        // No. 7 (1B) -> 10B
        h.write_u8(*quant_mode as u8);
        // No. 8 (112B) -> 122B
        for &(x, y) in knots {
            h.write_u64(norm_f64_bits(x));
            h.write_u64(norm_f64_bits(y));
        }
        // No. 9..12 -> 150B
        h.write_u64(norm_f64_bits(*z_cut_true_soc));
        h.write_u32(*hid_poll_interval_ms);
        h.write_u64(*hid_fresh_mult);
        h.write_u64(*hid_comm_timeout_ms);
        // No. 13..21 -> 222B
        h.write_u64(norm_f64_bits(*tau_z_normal_sec));
        h.write_u64(norm_f64_bits(*tau_z_fast_sec));
        h.write_u64(norm_f64_bits(*post_rest_trigger_sec));
        h.write_u64(norm_f64_bits(*post_rest_window_sec));
        h.write_u64(norm_f64_bits(*post_unplug_min_sec));
        h.write_u64(norm_f64_bits(*post_unplug_min_mah));
        h.write_u64(norm_f64_bits(*low_load_ma_thresh));
        h.write_u64(norm_f64_bits(*max_edge_load_diff_ma));
        h.write_u64(norm_f64_bits(*min_edge_delta_z));
        // No. 22..23 -> 224B
        h.write_u8(*mid_band_lo_pct);
        h.write_u8(*mid_band_hi_pct);
        // No. 24..51 -> 448B
        h.write_u64(norm_f64_bits(*tau_i_ewma_sec));
        h.write_u64(norm_f64_bits(*tau_d_short_sec));
        h.write_u64(norm_f64_bits(*tau_d_long_sec));
        h.write_u64(norm_f64_bits(*tau_rho_sec));
        h.write_u64(norm_f64_bits(*rho_min));
        h.write_u64(norm_f64_bits(*rho_min_active_sec));
        h.write_u64(norm_f64_bits(*tau_f_sleep_sec));
        h.write_u64(norm_f64_bits(*f_sleep_max));
        h.write_u64(norm_f64_bits(*away_pause_sec));
        h.write_u64(norm_f64_bits(*long_away_reset_sec));
        h.write_u64(norm_f64_bits(*discontinuity_mono_sec));
        h.write_u64(norm_f64_bits(*clock_jump_wall_sec));
        h.write_u64(norm_f64_bits(*disc_resync_pct_diff));
        h.write_u64(norm_f64_bits(*q_eff_init_mah));
        h.write_u64(norm_f64_bits(*q_eff_min_mah));
        h.write_u64(norm_f64_bits(*q_eff_max_mah));
        h.write_u64(norm_f64_bits(*p_var_init));
        h.write_u64(norm_f64_bits(*p_var_min));
        h.write_u64(norm_f64_bits(*p_var_max));
        h.write_u64(norm_f64_bits(*p_var_profile_bump));
        h.write_u64(norm_f64_bits(*q_proc_var));
        h.write_u64(norm_f64_bits(*r_meas_edge_num));
        h.write_u64(norm_f64_bits(*r_meas_model_frac));
        h.write_u64(norm_f64_bits(*k_min));
        h.write_u64(norm_f64_bits(*k_max));
        h.write_u64(norm_f64_bits(*huber_delta_mah));
        h.write_u64(norm_f64_bits(*anom_r_thresh));
        h.write_u64(norm_f64_bits(*normal_r_thresh));
        // No. 52..54 -> 451B
        h.write_u8(*anom_consec_trip);
        h.write_u8(*same_sign_slow_trip);
        h.write_u8(*normal_consec_recover);
        // No. 55..62 -> 515B
        h.write_u64(norm_f64_bits(*slow_gain_scale));
        h.write_u64(norm_f64_bits(*display_i_min_ma));
        h.write_u64(norm_f64_bits(*display_i_max_ma));
        h.write_u64(norm_f64_bits(*slew_rel_per_min));
        h.write_u64(norm_f64_bits(*slew_min_h_per_min));
        h.write_u64(*max_clicks_per_tick);
        h.write_u64(*max_scrolls_per_tick);
        h.write_u64(norm_f64_bits(*soh_max_step_pct));
        // No. 63 (32B) -> 547B
        for hz in [1000u16, 2000, 4000, 8000] {
            h.write_u32(rf_link_spec(hz).link_ua);
            h.write_u32(q_rf(hz));
        }
        // No. 64 (8B) -> 555B
        h.write_u64(norm_f64_bits(*soh_slew_k_per_hw_pct));
        // No. 65 (8B) -> 563B
        h.write_u64(norm_f64_bits(*soh_max_cycle_delta_pct));
        // No. 66 (4B) -> 567B
        h.write_u32(*soh_enabled_profile_mask);
        // No. 67 (4B) -> 571B total
        for hz in [1000u16, 2000, 4000, 8000] {
            h.write_u8(rf_link_spec(hz).calibration as u8);
        }
        let len = h.bytes_written;
        (h.finish(), len)
    }

    pub fn compute_param_hash(&self) -> u64 {
        self.compute_param_hash_with_len().0
    }

    pub fn with_recomputed_hash(mut self) -> Self {
        self.param_hash = self.compute_param_hash();
        self
    }
}

impl Default for BmsParams {
    fn default() -> Self {
        let p = Self {
            param_hash: 0,
            flags: BmsFeatureFlags::default(),
            quant_mode: QuantMode::Floor,
            knots: [
                (0.0, 0.0),
                (10.0, 2.65),
                (20.0, 11.41),
                (35.0, 48.79),
                (75.0, 77.01),
                (88.0, 84.48),
                (100.0, 100.0),
            ],
            z_cut_true_soc: 0.45,
            hid_poll_interval_ms: DEFAULT_HID_POLL_INTERVAL_MS,
            hid_fresh_mult: DEFAULT_HID_FRESH_MULT,
            hid_comm_timeout_ms: DEFAULT_HID_COMM_TIMEOUT_MS,
            tau_z_normal_sec: 60.0,
            tau_z_fast_sec: 10.0,
            post_rest_trigger_sec: 35.0,
            post_rest_window_sec: 90.0,
            // Time-based unplug relaxation guard (45 min default, calibratable from log #3)
            post_unplug_min_sec: 2700.0,
            post_unplug_min_mah: 0.0,
            low_load_ma_thresh: 1.2,
            max_edge_load_diff_ma: 10.0,
            min_edge_delta_z: 5.0,
            mid_band_lo_pct: 15,
            mid_band_hi_pct: 90,
            tau_i_ewma_sec: 45.0,
            tau_d_short_sec: 420.0,
            tau_d_long_sec: 3600.0,
            tau_rho_sec: 600.0,
            rho_min: 0.02,
            rho_min_active_sec: 0.05,
            tau_f_sleep_sec: 3600.0,
            f_sleep_max: 0.85,
            away_pause_sec: 900.0,
            long_away_reset_sec: 7200.0,
            discontinuity_mono_sec: 20.0,
            clock_jump_wall_sec: 25.0,
            disc_resync_pct_diff: 1.5,
            q_eff_init_mah: 300.0,
            q_eff_min_mah: 140.0,
            q_eff_max_mah: 420.0,
            p_var_init: 3600.0,
            p_var_min: 25.0,
            p_var_max: 6400.0,
            p_var_profile_bump: 900.0,
            q_proc_var: 1.2,
            r_meas_edge_num: 45.0,
            r_meas_model_frac: 0.12,
            k_min: 0.04,
            k_max: 0.35,
            huber_delta_mah: 35.0,
            anom_r_thresh: 2.5,
            normal_r_thresh: 2.0,
            anom_consec_trip: 2,
            same_sign_slow_trip: 3,
            normal_consec_recover: 2,
            slow_gain_scale: 0.25,
            display_i_min_ma: 0.085,
            display_i_max_ma: 45.0,
            slew_rel_per_min: 0.03,
            slew_min_h_per_min: 0.10,
            max_clicks_per_tick: 1000,
            max_scrolls_per_tick: 1000,
            soh_max_step_pct: DEFAULT_SOH_MAX_STEP_PCT,
            soh_slew_k_per_hw_pct: DEFAULT_SOH_SLEW_K_PER_HW_PCT,
            soh_max_cycle_delta_pct: DEFAULT_SOH_MAX_CYCLE_DELTA_PCT,
            soh_enabled_profile_mask: 1 << 11, // V16 Part 2 calibrated primary profile (8000Hz / hyper / 20K)
            wireless_only: false,
            hot_swap_battery: false,
        };
        p.with_recomputed_hash()
    }
}

#[derive(Clone, Copy, Debug)]
pub struct BmsInput {
    pub mono_ms: u64,
    pub epoch_ms: u64,
    pub hid_sample_arrived: bool,
    pub hid_ok: bool,
    pub hw_pct: u8,
    pub is_charging: bool,
    pub is_wired: bool,
    pub is_connected: bool,
    pub pkt_count: u64,
    pub l1_counts: u64,
    pub clicks: u64,
    pub scrolls: u64,
    pub active_us: u64,
    pub obs_hz: u16,
    pub profile: ProfileSnapshot,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum SohReconcileSource {
    TickG2,
    ApplySohS0,
    MigrationV4ToV5,
    RestoreV5,
    MigrationV5ToV6,
    RestoreV6,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum ExtChgEvent {
    Cand,
    Drop,
    Confirmed,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum RestoreError {
    UnsupportedSchemaVersion(u32),
}

impl fmt::Display for RestoreError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            RestoreError::UnsupportedSchemaVersion(v) => {
                write!(
                    f,
                    "Unsupported BMS state schema version {v} (max supported: {STATE_SCHEMA_VERSION})"
                )
            }
        }
    }
}

impl std::error::Error for RestoreError {}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BmsState {
    pub state_schema_version: u32,
    pub initialized_from_hw: bool,
    pub last_mono_ms: Option<u64>,
    pub last_epoch_ms: Option<u64>,
    pub last_valid_hid_mono_ms: Option<u64>,
    pub z_true: f64,
    pub session_min_hw_pct: u8,
    pub prev_hw_pct: Option<u8>,
    pub prev_is_charging: bool,
    pub prev_is_wired: bool,
    #[serde(default)]
    pub prev_is_connected: bool,
    pub prev_band_key: BandKey,
    pub prev_profile_hash: u64,
    pub prev_notify_threshold_pct: u8,
    pub bands: [BandState; 4],
    pub anchor: Option<EdgeAnchor>,
    pub post_unplug_elapsed_sec: f64,
    pub post_unplug_mah: f64,
    pub i_ewma_ma: f64,
    pub i_kin_ewma_ma: f64,
    pub d_short: f64,
    pub d_long: f64,
    pub f_sleep: f64,
    pub g_idle_prev_sec: f64,
    pub post_rest_rem_sec: f64,
    pub h_disp_hours: Option<f64>,
    pub h_disp_to_th_hours: Option<f64>,
    pub consec_anom_count: u8,
    pub consec_same_sign_anom: u8,
    pub last_anom_sign: i8,
    pub consec_normal_count: u8,
    pub confidence: Confidence,
    #[serde(default)]
    pub prev_enable_cc_cv_charge: bool,
    #[serde(default)]
    pub charge_cum_active_us: u64,
    #[serde(default)]
    pub charge_eta: crate::charge_eta::ChargeEtaState,
    #[serde(default)]
    pub hid_comm_stalled: bool,
    #[serde(default)]
    pub soh_disp_pct: Option<f64>,
    #[serde(default)]
    pub soh_display_initialized: bool,
    #[serde(default)]
    pub soh_display_ever_initialized: bool,
    #[serde(default)]
    pub soh_display_last_valid_pct: Option<f64>,
    #[serde(default)]
    pub soh_display_recovery_blocked: bool,
    // Schema v6 persisted independent SOH estimator & Two-Plane Split fields (10)
    #[serde(default = "default_soh_q_est_mah")]
    pub soh_q_est_mah: f64,
    #[serde(default = "default_soh_p_var")]
    pub soh_p_var: f64,
    #[serde(default)]
    pub soh_update_count: u32,
    #[serde(default)]
    pub soh_cum_clean_hw_pct: u32,
    #[serde(default)]
    pub soh_soc_band_mask: u8,
    #[serde(default)]
    pub soh_stable_step_streak: u8,
    #[serde(default)]
    pub soh_cycle_cum_delta_pct: f64,
    #[serde(default)]
    pub soh_cycle_min_hw_pct: Option<u8>,
    #[serde(default)]
    pub needs_hw_resync: bool,
    #[serde(default)]
    pub guard_min_hw_pct: Option<u8>,
    // Schema v6 volatile candidate fields (5: stripped on disk save, included in STATE_SNAPSHOT & states_bit_equal)
    #[serde(default)]
    pub ext_chg_cand_hw_pct: Option<u8>,
    #[serde(default)]
    pub ext_chg_cand_base_hw_pct: Option<u8>,
    #[serde(default)]
    pub ext_chg_cand_mono_ms: Option<u64>,
    #[serde(default)]
    pub resync_cand_hw_pct: Option<u8>,
    #[serde(default)]
    pub resync_cand_mono_ms: Option<u64>,
}

#[derive(Clone, Copy, Debug)]
pub struct BmsOutput {
    pub virtual_soc_pct: f64,
    pub z_true: f64,
    pub raw_remaining_hours: Option<f64>,
    pub display_remaining_hours: Option<f64>,
    pub raw_to_threshold_hours: Option<f64>,
    pub display_to_threshold_hours: Option<f64>,
    pub avg_current_ma: f64,
    pub raw_current_ma: f64,
    pub q_eff_active_band_mah: f64,
    pub d_pred: f64,
    pub confidence: Confidence,
    pub battery_health_pct: Option<f64>,
    pub battery_health_status: SohStatus,
    pub edge_event: bool,
    pub kalman_updated: bool,
    pub kalman_judged: bool,
    pub clock_jump_event: bool,
    pub ext_chg_event: Option<ExtChgEvent>,
    pub display_resync_event: bool,
    pub live_output_digest: u64,
    pub charge_eta: Option<crate::charge_eta::ChargeEtaOutput>,
}

#[inline]
pub fn default_f_sleep(sleep_sec: u16) -> f64 {
    (0.60 * (-(sleep_sec.clamp(10, 1800) as f64) / 180.0).exp()).clamp(0.0, 0.60)
}

#[inline]
fn default_band_rho(idx: usize) -> f64 {
    if idx <= 1 { 0.95 } else { 0.85 }
}

impl BmsState {
    pub fn new(init_prof: ProfileSnapshot, params: &BmsParams) -> Self {
        let bands = [
            BandState {
                key: BandKey::LowHzStd,
                q_eff_mah: params.q_eff_init_mah,
                p_var: params.p_var_init,
                rho: 0.95,
                update_count: 0,
                initialized: false,
            },
            BandState {
                key: BandKey::LowHzComp,
                q_eff_mah: params.q_eff_init_mah,
                p_var: params.p_var_init,
                rho: 0.95,
                update_count: 0,
                initialized: false,
            },
            BandState {
                key: BandKey::HighHzStd,
                q_eff_mah: params.q_eff_init_mah,
                p_var: params.p_var_init,
                rho: 0.85,
                update_count: 0,
                initialized: false,
            },
            BandState {
                key: BandKey::HighHzComp,
                q_eff_mah: params.q_eff_init_mah,
                p_var: params.p_var_init,
                rho: 0.85,
                update_count: 0,
                initialized: false,
            },
        ];

        Self {
            state_schema_version: STATE_SCHEMA_VERSION,
            initialized_from_hw: false,
            last_mono_ms: None,
            last_epoch_ms: None,
            last_valid_hid_mono_ms: None,
            z_true: 50.0,
            session_min_hw_pct: 100,
            prev_hw_pct: None,
            prev_is_charging: false,
            prev_is_wired: false,
            prev_is_connected: false,
            prev_band_key: band_key(init_prof.cfg_hz.clamp(125, 8000), init_prof.hyper),
            prev_profile_hash: profile_hash(init_prof),
            prev_notify_threshold_pct: init_prof.notify_threshold_pct.clamp(1, 99),
            bands,
            anchor: None,
            post_unplug_elapsed_sec: 9999.0,
            post_unplug_mah: 9999.0,
            i_ewma_ma: 4.0,
            i_kin_ewma_ma: 0.15,
            d_short: 0.45,
            d_long: 0.45,
            f_sleep: default_f_sleep(init_prof.sleep_sec),
            g_idle_prev_sec: 0.0,
            post_rest_rem_sec: 0.0,
            h_disp_hours: None,
            h_disp_to_th_hours: None,
            consec_anom_count: 0,
            consec_same_sign_anom: 0,
            last_anom_sign: 0,
            consec_normal_count: 0,
            confidence: Confidence::Calibrating,
            prev_enable_cc_cv_charge: false,
            charge_cum_active_us: 0,
            charge_eta: crate::charge_eta::ChargeEtaState::default(),
            hid_comm_stalled: false,
            soh_disp_pct: None,
            soh_display_initialized: false,
            soh_display_ever_initialized: false,
            soh_display_last_valid_pct: None,
            soh_display_recovery_blocked: false,
            soh_q_est_mah: params.q_eff_init_mah,
            soh_p_var: params.p_var_init,
            soh_update_count: 0,
            soh_cum_clean_hw_pct: 0,
            soh_soc_band_mask: 0,
            soh_stable_step_streak: 0,
            soh_cycle_cum_delta_pct: 0.0,
            soh_cycle_min_hw_pct: None,
            needs_hw_resync: false,
            guard_min_hw_pct: None,
            ext_chg_cand_hw_pct: None,
            ext_chg_cand_base_hw_pct: None,
            ext_chg_cand_mono_ms: None,
            resync_cand_hw_pct: None,
            resync_cand_mono_ms: None,
        }
    }

    /// Returns a clone with session-local monotonic clock & volatile candidate fields stripped for disk persistence (`bms_state.json`).
    pub fn strip_monotonic_for_disk(&self) -> Self {
        let mut s = self.clone();
        s.last_mono_ms = None;
        s.last_valid_hid_mono_ms = None;
        s.hid_comm_stalled = false;
        s.ext_chg_cand_hw_pct = None;
        s.ext_chg_cand_base_hw_pct = None;
        s.ext_chg_cand_mono_ms = None;
        s.resync_cand_hw_pct = None;
        s.resync_cand_mono_ms = None;
        s
    }
}

#[inline]
fn opt_f64_bit_eq(a: Option<f64>, b: Option<f64>) -> bool {
    match (a, b) {
        (None, None) => true,
        (Some(x), Some(y)) => norm_f64_bits(x) == norm_f64_bits(y),
        _ => false,
    }
}

/// Deterministic bit-exact equality between two `BmsState` instances (§2.5-3 continuous replay check).
/// All `f64` fields are normalized via `norm_f64_bits`.
pub fn states_bit_equal(a: &BmsState, b: &BmsState) -> bool {
    let BmsState {
        state_schema_version: a_sv,
        initialized_from_hw: a_ihw,
        last_mono_ms: a_lm,
        last_epoch_ms: a_le,
        last_valid_hid_mono_ms: a_lvh,
        z_true: a_zt,
        session_min_hw_pct: a_sm,
        prev_hw_pct: a_phw,
        prev_is_charging: a_pic,
        prev_is_wired: a_piw,
        prev_is_connected: a_picon,
        prev_band_key: a_pbk,
        prev_profile_hash: a_pph,
        prev_notify_threshold_pct: a_pnt,
        bands: a_bands,
        anchor: a_anc,
        post_unplug_elapsed_sec: a_pue,
        post_unplug_mah: a_pum,
        i_ewma_ma: a_iewma,
        i_kin_ewma_ma: a_ikin,
        d_short: a_ds,
        d_long: a_dl,
        f_sleep: a_fs,
        g_idle_prev_sec: a_gi,
        post_rest_rem_sec: a_prr,
        h_disp_hours: a_hdh,
        h_disp_to_th_hours: a_hdth,
        consec_anom_count: a_cac,
        consec_same_sign_anom: a_cssa,
        last_anom_sign: a_las,
        consec_normal_count: a_cnc,
        confidence: a_conf,
        prev_enable_cc_cv_charge: a_pecc,
        charge_cum_active_us: a_ccau,
        charge_eta: a_ce,
        hid_comm_stalled: a_hcs,
        soh_disp_pct: a_sdp,
        soh_display_initialized: a_sdi,
        soh_display_ever_initialized: a_sdei,
        soh_display_last_valid_pct: a_sdlv,
        soh_display_recovery_blocked: a_sdrb,
        soh_q_est_mah: a_sqe,
        soh_p_var: a_spv,
        soh_update_count: a_suc,
        soh_cum_clean_hw_pct: a_scch,
        soh_soc_band_mask: a_ssbm,
        soh_stable_step_streak: a_ssss,
        soh_cycle_cum_delta_pct: a_sccd,
        soh_cycle_min_hw_pct: a_scmh,
        needs_hw_resync: a_nhr,
        guard_min_hw_pct: a_gmh,
        ext_chg_cand_hw_pct: a_ech,
        ext_chg_cand_base_hw_pct: a_ecb,
        ext_chg_cand_mono_ms: a_ecm,
        resync_cand_hw_pct: a_rch,
        resync_cand_mono_ms: a_rcm,
    } = a;

    let BmsState {
        state_schema_version: b_sv,
        initialized_from_hw: b_ihw,
        last_mono_ms: b_lm,
        last_epoch_ms: b_le,
        last_valid_hid_mono_ms: b_lvh,
        z_true: b_zt,
        session_min_hw_pct: b_sm,
        prev_hw_pct: b_phw,
        prev_is_charging: b_pic,
        prev_is_wired: b_piw,
        prev_is_connected: b_picon,
        prev_band_key: b_pbk,
        prev_profile_hash: b_pph,
        prev_notify_threshold_pct: b_pnt,
        bands: b_bands,
        anchor: b_anc,
        post_unplug_elapsed_sec: b_pue,
        post_unplug_mah: b_pum,
        i_ewma_ma: b_iewma,
        i_kin_ewma_ma: b_ikin,
        d_short: b_ds,
        d_long: b_dl,
        f_sleep: b_fs,
        g_idle_prev_sec: b_gi,
        post_rest_rem_sec: b_prr,
        h_disp_hours: b_hdh,
        h_disp_to_th_hours: b_hdth,
        consec_anom_count: b_cac,
        consec_same_sign_anom: b_cssa,
        last_anom_sign: b_las,
        consec_normal_count: b_cnc,
        confidence: b_conf,
        prev_enable_cc_cv_charge: b_pecc,
        charge_cum_active_us: b_ccau,
        charge_eta: b_ce,
        hid_comm_stalled: b_hcs,
        soh_disp_pct: b_sdp,
        soh_display_initialized: b_sdi,
        soh_display_ever_initialized: b_sdei,
        soh_display_last_valid_pct: b_sdlv,
        soh_display_recovery_blocked: b_sdrb,
        soh_q_est_mah: b_sqe,
        soh_p_var: b_spv,
        soh_update_count: b_suc,
        soh_cum_clean_hw_pct: b_scch,
        soh_soc_band_mask: b_ssbm,
        soh_stable_step_streak: b_ssss,
        soh_cycle_cum_delta_pct: b_sccd,
        soh_cycle_min_hw_pct: b_scmh,
        needs_hw_resync: b_nhr,
        guard_min_hw_pct: b_gmh,
        ext_chg_cand_hw_pct: b_ech,
        ext_chg_cand_base_hw_pct: b_ecb,
        ext_chg_cand_mono_ms: b_ecm,
        resync_cand_hw_pct: b_rch,
        resync_cand_mono_ms: b_rcm,
    } = b;

    if a_sv != b_sv
        || a_ihw != b_ihw
        || a_lm != b_lm
        || a_le != b_le
        || a_lvh != b_lvh
        || norm_f64_bits(*a_zt) != norm_f64_bits(*b_zt)
        || a_sm != b_sm
        || a_phw != b_phw
        || a_pic != b_pic
        || a_piw != b_piw
        || a_picon != b_picon
        || a_pbk != b_pbk
        || a_pph != b_pph
        || a_pnt != b_pnt
        || norm_f64_bits(*a_pue) != norm_f64_bits(*b_pue)
        || norm_f64_bits(*a_pum) != norm_f64_bits(*b_pum)
        || norm_f64_bits(*a_iewma) != norm_f64_bits(*b_iewma)
        || norm_f64_bits(*a_ikin) != norm_f64_bits(*b_ikin)
        || norm_f64_bits(*a_ds) != norm_f64_bits(*b_ds)
        || norm_f64_bits(*a_dl) != norm_f64_bits(*b_dl)
        || norm_f64_bits(*a_fs) != norm_f64_bits(*b_fs)
        || norm_f64_bits(*a_gi) != norm_f64_bits(*b_gi)
        || norm_f64_bits(*a_prr) != norm_f64_bits(*b_prr)
        || !opt_f64_bit_eq(*a_hdh, *b_hdh)
        || !opt_f64_bit_eq(*a_hdth, *b_hdth)
        || a_cac != b_cac
        || a_cssa != b_cssa
        || a_las != b_las
        || a_cnc != b_cnc
        || a_conf != b_conf
        || a_pecc != b_pecc
        || a_ccau != b_ccau
        || a_hcs != b_hcs
        || !opt_f64_bit_eq(*a_sdp, *b_sdp)
        || a_sdi != b_sdi
        || a_sdei != b_sdei
        || !opt_f64_bit_eq(*a_sdlv, *b_sdlv)
        || a_sdrb != b_sdrb
        || norm_f64_bits(*a_sqe) != norm_f64_bits(*b_sqe)
        || norm_f64_bits(*a_spv) != norm_f64_bits(*b_spv)
        || a_suc != b_suc
        || a_scch != b_scch
        || a_ssbm != b_ssbm
        || a_ssss != b_ssss
        || norm_f64_bits(*a_sccd) != norm_f64_bits(*b_sccd)
        || a_scmh != b_scmh
        || a_nhr != b_nhr
        || a_gmh != b_gmh
        || a_ech != b_ech
        || a_ecb != b_ecb
        || a_ecm != b_ecm
        || a_rch != b_rch
        || a_rcm != b_rcm
    {
        return false;
    }

    for k in 0..4 {
        let ba = &a_bands[k];
        let bb = &b_bands[k];
        if ba.key != bb.key
            || norm_f64_bits(ba.q_eff_mah) != norm_f64_bits(bb.q_eff_mah)
            || norm_f64_bits(ba.p_var) != norm_f64_bits(bb.p_var)
            || norm_f64_bits(ba.rho) != norm_f64_bits(bb.rho)
            || ba.update_count != bb.update_count
            || ba.initialized != bb.initialized
        {
            return false;
        }
    }

    let anc_eq = match (a_anc, b_anc) {
        (None, None) => true,
        (Some(x), Some(y)) => {
            x.hw_pct == y.hw_pct
                && norm_f64_bits(x.z_anchor_true) == norm_f64_bits(y.z_anchor_true)
                && norm_f64_bits(x.i_ewma_ma) == norm_f64_bits(y.i_ewma_ma)
                && x.band_key == y.band_key
                && norm_f64_bits(x.delta_q_mah) == norm_f64_bits(y.delta_q_mah)
        }
        _ => false,
    };
    if !anc_eq {
        return false;
    }

    // Compare ChargeEtaState deterministically via JSON serialization (all integer/enum/option fields)
    serde_json::to_string(a_ce).ok() == serde_json::to_string(b_ce).ok()
}

#[inline]
fn sanitize_f64(x: f64, default: f64, min: f64, max: f64) -> f64 {
    if !x.is_finite() {
        default
    } else {
        x.clamp(min, max)
    }
}

/// Panic-zero safe parameter bounds for restoration, migration & runtime SOH estimator (V16 §1-B.6).
#[derive(Clone, Copy, Debug)]
pub struct SafeParamBounds {
    pub rho_min_safe: f64,
    pub q_min_safe: f64,
    pub q_max_safe: f64,
    pub q_init_safe: f64,
    pub p_min_safe: f64,
    pub p_max_safe: f64,
    pub p_init_safe: f64,
    pub k_min_safe: f64,
    pub k_max_safe: f64,
    pub mid_lo_safe: u8,
    pub mid_hi_safe: u8,
    pub max_edge_hw_per_update: u32,
    pub q_proc_safe: f64,
    pub huber_safe: f64,
    pub i_min_safe: f64,
    pub f_sleep_max_safe: f64,
    pub soh_slew_k_safe: f64,
    pub soh_max_cycle_safe: f64,
    pub soh_max_step_safe: f64,
}

#[inline]
pub fn safe_param_bounds(params: &BmsParams) -> SafeParamBounds {
    let rho_min_safe = if params.rho_min.is_finite() {
        params.rho_min.clamp(0.0, 1.0)
    } else {
        0.02
    };
    let (q_min_safe, q_max_safe) = if params.q_eff_min_mah.is_finite()
        && params.q_eff_max_mah.is_finite()
        && params.q_eff_min_mah > 0.0
        && params.q_eff_max_mah >= params.q_eff_min_mah
    {
        (params.q_eff_min_mah, params.q_eff_max_mah)
    } else {
        (140.0, 420.0)
    };
    let q_init_safe = if params.q_eff_init_mah.is_finite() {
        params.q_eff_init_mah.clamp(q_min_safe, q_max_safe)
    } else {
        300.0_f64.clamp(q_min_safe, q_max_safe)
    };
    let (p_min_safe, p_max_safe) = if params.p_var_min.is_finite()
        && params.p_var_max.is_finite()
        && params.p_var_min >= 1e-6
        && params.p_var_max >= params.p_var_min
    {
        (params.p_var_min, params.p_var_max)
    } else {
        (25.0, 6400.0)
    };
    let p_init_safe = if params.p_var_init.is_finite() {
        params.p_var_init.clamp(p_min_safe, p_max_safe)
    } else {
        3600.0_f64.clamp(p_min_safe, p_max_safe)
    };
    let (k_min_safe, k_max_safe) = if params.k_min.is_finite()
        && params.k_max.is_finite()
        && params.k_min >= 0.0
        && params.k_max <= 1.0
        && params.k_max >= params.k_min
    {
        (params.k_min, params.k_max)
    } else {
        (0.04, 0.35)
    };
    let (mid_lo_safe, mid_hi_safe) = if params.mid_band_lo_pct < params.mid_band_hi_pct
        && params.mid_band_hi_pct <= 100
    {
        (params.mid_band_lo_pct, params.mid_band_hi_pct)
    } else {
        (15, 90)
    };
    let max_edge_hw_per_update = (mid_hi_safe - mid_lo_safe) as u32;
    let q_proc_safe = if params.q_proc_var.is_finite() && params.q_proc_var >= 0.0 {
        params.q_proc_var
    } else {
        1.2
    };
    let huber_safe = if params.huber_delta_mah.is_finite() && params.huber_delta_mah > 0.0 {
        params.huber_delta_mah
    } else {
        35.0
    };
    let i_min_safe = if params.display_i_min_ma.is_finite() {
        params.display_i_min_ma.clamp(0.0, 100.0)
    } else {
        0.085
    };
    let f_sleep_max_safe = if params.f_sleep_max.is_finite() {
        params.f_sleep_max.clamp(0.0, 1.0)
    } else {
        0.85
    };
    let soh_slew_k_safe =
        if params.soh_slew_k_per_hw_pct.is_finite() && params.soh_slew_k_per_hw_pct >= 0.0 {
            params.soh_slew_k_per_hw_pct.min(2.0)
        } else {
            DEFAULT_SOH_SLEW_K_PER_HW_PCT
        };
    let soh_max_cycle_safe =
        if params.soh_max_cycle_delta_pct.is_finite() && params.soh_max_cycle_delta_pct > 0.0 {
            params.soh_max_cycle_delta_pct.min(20.0)
        } else {
            DEFAULT_SOH_MAX_CYCLE_DELTA_PCT
        };
    let soh_max_step_safe =
        if params.soh_max_step_pct.is_finite() && params.soh_max_step_pct > 0.0 {
            params.soh_max_step_pct.min(DEFAULT_SOH_MAX_STEP_PCT)
        } else {
            DEFAULT_SOH_MAX_STEP_PCT
        };
    SafeParamBounds {
        rho_min_safe,
        q_min_safe,
        q_max_safe,
        q_init_safe,
        p_min_safe,
        p_max_safe,
        p_init_safe,
        k_min_safe,
        k_max_safe,
        mid_lo_safe,
        mid_hi_safe,
        max_edge_hw_per_update,
        q_proc_safe,
        huber_safe,
        i_min_safe,
        f_sleep_max_safe,
        soh_slew_k_safe,
        soh_max_cycle_safe,
        soh_max_step_safe,
    }
}

#[inline]
fn reset_soh_estimator_fields(state: &mut BmsState, bnd: &SafeParamBounds) {
    state.soh_q_est_mah = bnd.q_init_safe;
    state.soh_p_var = bnd.p_init_safe;
    state.soh_update_count = 0;
    state.soh_cum_clean_hw_pct = 0;
    state.soh_soc_band_mask = 0;
    state.soh_stable_step_streak = 0;
    state.soh_cycle_cum_delta_pct = 0.0;
    state.soh_cycle_min_hw_pct = None;
}

#[inline]
fn sanitize_all_bands(bands: &mut [BandState; 4], bnd: &SafeParamBounds) {
    for (k, band) in bands.iter_mut().enumerate() {
        band.key = ALL_BAND_KEYS[k];
        band.update_count = band.update_count.min(1_000_000);
        band.q_eff_mah = sanitize_f64(
            band.q_eff_mah,
            bnd.q_init_safe,
            bnd.q_min_safe,
            bnd.q_max_safe,
        );
        band.p_var = sanitize_f64(
            band.p_var,
            bnd.p_init_safe,
            bnd.p_min_safe,
            bnd.p_max_safe,
        );
        band.rho = sanitize_f64(
            band.rho,
            default_band_rho(k).clamp(bnd.rho_min_safe, 1.0),
            bnd.rho_min_safe,
            1.0,
        );
    }
}

/// Fallible restoration sanitizer & `v2 -> v3 -> v4 -> v5` migration (`v2.26-rev17` §2.4).
/// Rejects unknown future schema versions (`> STATE_SCHEMA_VERSION`) with `UnsupportedSchemaVersion`.
pub fn try_sanitize_restored_state(
    mut loaded: BmsState,
    init_prof: ProfileSnapshot,
    params: &BmsParams,
) -> Result<BmsState, RestoreError> {
    if loaded.state_schema_version > STATE_SCHEMA_VERSION {
        return Err(RestoreError::UnsupportedSchemaVersion(
            loaded.state_schema_version,
        ));
    }
    if loaded.state_schema_version < 2 {
        return Ok(BmsState::new(init_prof, params));
    }

    let bnd = safe_param_bounds(params);

    // Save pre-clear prev_hw_pct for v5 -> v6 soh_cycle_min_hw_pct migration
    let saved_prev_hw_pct = loaded.prev_hw_pct.map(|p| p.min(100));

    // Session-transient & volatile candidate fields always reset on process restart
    loaded.last_mono_ms = None;
    loaded.last_epoch_ms = None;
    loaded.last_valid_hid_mono_ms = None;
    loaded.hid_comm_stalled = false;
    loaded.anchor = None;
    loaded.prev_hw_pct = None;
    loaded.g_idle_prev_sec = 0.0;
    loaded.post_rest_rem_sec = 0.0;
    loaded.h_disp_hours = None;
    loaded.h_disp_to_th_hours = None;
    loaded.ext_chg_cand_hw_pct = None;
    loaded.ext_chg_cand_base_hw_pct = None;
    loaded.ext_chg_cand_mono_ms = None;
    loaded.resync_cand_hw_pct = None;
    loaded.resync_cand_mono_ms = None;

    // Integer / bool / enum validation
    // Preserve prev_is_charging / prev_is_wired / prev_is_connected across app restarts
    loaded.session_min_hw_pct = loaded.session_min_hw_pct.min(100);
    loaded.prev_notify_threshold_pct = loaded.prev_notify_threshold_pct.clamp(1, 99);

    // Step A: v2 -> v3 automatic migration (§2.4)
    if loaded.state_schema_version == 2 {
        for (k, band) in loaded.bands.iter_mut().enumerate() {
            band.key = ALL_BAND_KEYS[k];
            band.q_eff_mah = bnd.q_init_safe;
            band.p_var = bnd.p_init_safe;
            band.update_count = 0;
            band.initialized = false;
            band.rho = sanitize_f64(
                band.rho,
                default_band_rho(k).clamp(bnd.rho_min_safe, 1.0),
                bnd.rho_min_safe,
                1.0,
            );
        }
        loaded.state_schema_version = 3;
        loaded.soh_disp_pct = None;
        loaded.soh_display_initialized = false;
        loaded.soh_display_ever_initialized = false;
        loaded.soh_display_last_valid_pct = None;
        loaded.soh_display_recovery_blocked = false;
        loaded.confidence = Confidence::Calibrating;
        loaded.consec_anom_count = 0;
        loaded.consec_same_sign_anom = 0;
        loaded.last_anom_sign = 0;
        loaded.consec_normal_count = 0;
        if !loaded.prev_is_charging && !loaded.prev_is_wired {
            loaded.post_unplug_elapsed_sec = 9999.0;
            loaded.post_unplug_mah = 9999.0;
        } else {
            loaded.post_unplug_elapsed_sec = 0.0;
            loaded.post_unplug_mah = 0.0;
        }
        let eff_hz = init_prof.cfg_hz.clamp(125, 8000);
        let wireless_discharging =
            !loaded.prev_is_charging && !loaded.prev_is_wired && loaded.prev_is_connected;
        loaded.i_ewma_ma =
            active_base_current_ua(init_prof, eff_hz, wireless_discharging) as f64 / 1000.0;
    } else {
        loaded.consec_anom_count = loaded.consec_anom_count.min(100);
        loaded.consec_same_sign_anom = loaded.consec_same_sign_anom.min(100);
        loaded.consec_normal_count = loaded.consec_normal_count.min(100);
        loaded.last_anom_sign = if [-1, 0, 1].contains(&loaded.last_anom_sign) {
            loaded.last_anom_sign
        } else {
            0
        };
        sanitize_all_bands(&mut loaded.bands, &bnd);
        if loaded.bands[loaded.prev_band_key as usize].update_count == 0
            && loaded.confidence == Confidence::Locked
        {
            loaded.confidence = Confidence::Calibrating;
        }
    }

    // Step B: v3 -> v4 automatic migration (full 12-combination truth table, §2.4)
    if loaded.state_schema_version == 3 {
        sanitize_all_bands(&mut loaded.bands, &bnd);
        let total_updates = loaded
            .bands
            .iter()
            .fold(0u32, |acc, b| acc.saturating_add(b.update_count));
        let soh_min = soh_min_pct(params);
        let valid_disp = loaded
            .soh_disp_pct
            .filter(|&v| v.is_finite() && soh_min <= v && v <= 100.0);

        if total_updates == 0 {
            if loaded.soh_disp_pct.is_none() && !loaded.soh_display_initialized {
                // Pure NeverDisplayed
                loaded.soh_disp_pct = None;
                loaded.soh_display_initialized = false;
                loaded.soh_display_ever_initialized = false;
                loaded.soh_display_last_valid_pct = None;
                loaded.soh_display_recovery_blocked = false;
            } else {
                // History vs counter inconsistency -> RecoveryBlocked (never erase to NeverDisplayed)
                loaded.soh_disp_pct = None;
                loaded.soh_display_initialized = false;
                loaded.soh_display_ever_initialized = true;
                loaded.soh_display_last_valid_pct = None;
                loaded.soh_display_recovery_blocked = true;
            }
        } else if let Some(v4_value) = valid_disp {
            // HealthyDisplayed (valid v3 checkpoint exists)
            loaded.soh_disp_pct = Some(v4_value);
            loaded.soh_display_initialized = true;
            loaded.soh_display_ever_initialized = true;
            loaded.soh_display_last_valid_pct = Some(v4_value);
            loaded.soh_display_recovery_blocked = false;
        } else if loaded.soh_disp_pct.is_none() && !loaded.soh_display_initialized {
            // Learned but never displayed -> NeverDisplayed (isomorphic with §2.3-2)
            loaded.soh_disp_pct = None;
            loaded.soh_display_initialized = false;
            loaded.soh_display_ever_initialized = false;
            loaded.soh_display_last_valid_pct = None;
            loaded.soh_display_recovery_blocked = false;
        } else {
            // Missing/corrupt display value with history -> RecoveryBlocked
            loaded.soh_disp_pct = None;
            loaded.soh_display_initialized = false;
            loaded.soh_display_ever_initialized = true;
            loaded.soh_display_last_valid_pct = None;
            loaded.soh_display_recovery_blocked = true;
        }
        loaded.state_schema_version = 4;
    }

    // Step C: v4 -> v5 automatic migration
    if loaded.state_schema_version == 4 {
        sanitize_all_bands(&mut loaded.bands, &bnd);
        loaded.state_schema_version = 5;
    }

    // Step D: v5 -> v6 automatic migration (V16 §1-B.8)
    if loaded.state_schema_version == 5 {
        for (k, band) in loaded.bands.iter_mut().enumerate() {
            band.key = ALL_BAND_KEYS[k];
            band.q_eff_mah = bnd.q_init_safe;
            band.p_var = bnd.p_init_safe;
            band.update_count = 0;
            band.initialized = false;
            band.rho = sanitize_f64(
                band.rho,
                default_band_rho(k).clamp(bnd.rho_min_safe, 1.0),
                bnd.rho_min_safe,
                1.0,
            );
        }
        reset_soh_estimator_fields(&mut loaded, &bnd);
        loaded.soh_cycle_min_hw_pct = saved_prev_hw_pct;
        loaded.needs_hw_resync = true;
        loaded.guard_min_hw_pct = None;
        loaded.confidence = Confidence::Calibrating;
        loaded.consec_anom_count = 0;
        loaded.consec_same_sign_anom = 0;
        loaded.last_anom_sign = 0;
        loaded.consec_normal_count = 0;
        set_soh_never_displayed(&mut loaded);
        loaded.state_schema_version = STATE_SCHEMA_VERSION;
    } else {
        // v6 startup sanitization: bands first, then u64 soh_consistent check + panic-zero clamp + display reconcile
        sanitize_all_bands(&mut loaded.bands, &bnd);

        let u_raw: u64 = loaded.soh_update_count as u64;
        let cum_raw: u64 = loaded.soh_cum_clean_hw_pct as u64;
        let mask_raw: u8 = loaded.soh_soc_band_mask;
        let streak_raw: u64 = loaded.soh_stable_step_streak as u64;
        let cycle_cum_raw = loaded.soh_cycle_cum_delta_pct;
        let max_edge = bnd.max_edge_hw_per_update as u64;

        let soh_consistent = if u_raw == 0 {
            cum_raw == 0
                && mask_raw == 0
                && streak_raw == 0
                && cycle_cum_raw.is_finite()
                && cycle_cum_raw == 0.0
                && loaded.soh_q_est_mah.is_finite()
                && loaded.soh_q_est_mah >= bnd.q_min_safe
                && loaded.soh_q_est_mah <= bnd.q_max_safe
                && loaded.soh_p_var.is_finite()
                && loaded.soh_p_var >= bnd.p_min_safe
                && loaded.soh_p_var <= bnd.p_max_safe
        } else {
            let max_cum = u_raw.saturating_mul(max_edge);
            loaded.soh_q_est_mah.is_finite()
                && loaded.soh_q_est_mah >= bnd.q_min_safe
                && loaded.soh_q_est_mah <= bnd.q_max_safe
                && loaded.soh_p_var.is_finite()
                && loaded.soh_p_var >= bnd.p_min_safe
                && loaded.soh_p_var <= bnd.p_max_safe
                && (mask_raw & !0b111) == 0
                && mask_raw != 0
                && (mask_raw.count_ones() as u64) <= u_raw
                && streak_raw <= u_raw.saturating_sub(1)
                && cum_raw >= u_raw
                && cum_raw <= max_cum
                && cycle_cum_raw.is_finite()
                && cycle_cum_raw >= 0.0
                && cycle_cum_raw <= bnd.soh_max_cycle_safe
        };

        if !soh_consistent {
            reset_soh_estimator_fields(&mut loaded, &bnd);
        } else {
            // Panic-zero upper clamp (idempotent for u = 1_000_000 / 1_000_001 / u32::MAX)
            let u_c = loaded.soh_update_count.min(1_000_000);
            loaded.soh_update_count = u_c;
            if u_c > 0 {
                let max_cum_u32 = u_c.saturating_mul(bnd.max_edge_hw_per_update);
                loaded.soh_cum_clean_hw_pct =
                    loaded.soh_cum_clean_hw_pct.clamp(u_c, max_cum_u32);
                loaded.soh_stable_step_streak = loaded
                    .soh_stable_step_streak
                    .min((u_c - 1).min(u8::MAX as u32) as u8);
            }
            loaded.soh_cycle_min_hw_pct = loaded.soh_cycle_min_hw_pct.map(|v| v.min(100));
            loaded.soh_cycle_cum_delta_pct = sanitize_f64(
                loaded.soh_cycle_cum_delta_pct,
                0.0,
                0.0,
                bnd.soh_max_cycle_safe,
            );
        }

        reconcile_soh_display_record(&mut loaded, params, SohReconcileSource::RestoreV6);
    }

    // Float field sanitization (panic-zero safe bounds)
    loaded.z_true = sanitize_f64(loaded.z_true, 50.0, 0.0, 100.0);
    loaded.post_unplug_elapsed_sec =
        sanitize_f64(loaded.post_unplug_elapsed_sec, 9999.0, 0.0, 9999.0);
    loaded.post_unplug_mah = sanitize_f64(loaded.post_unplug_mah, 9999.0, 0.0, 9999.0);

    // Reconcile guard_min_hw_pct with post-sanitization in_unplug_guard (V16 §1-B.4)
    let in_guard_after_restore = is_in_unplug_guard(&loaded, params);
    loaded.guard_min_hw_pct = if in_guard_after_restore {
        loaded
            .guard_min_hw_pct
            .map(|v| v.min(100))
            .or(Some(loaded.session_min_hw_pct.min(100)))
    } else {
        None
    };
    loaded.i_ewma_ma = sanitize_f64(
        loaded.i_ewma_ma,
        4.0_f64.clamp(bnd.i_min_safe, 100.0),
        bnd.i_min_safe,
        100.0,
    );
    loaded.i_kin_ewma_ma = sanitize_f64(loaded.i_kin_ewma_ma, 0.15, 0.0, 20.0);
    loaded.d_short = sanitize_f64(loaded.d_short, 0.45, 0.0, 1.0);
    loaded.d_long = sanitize_f64(loaded.d_long, 0.45, 0.0, 1.0);
    loaded.f_sleep = sanitize_f64(
        loaded.f_sleep,
        default_f_sleep(init_prof.sleep_sec).clamp(0.0, bnd.f_sleep_max_safe),
        0.0,
        bnd.f_sleep_max_safe,
    );

    Ok(loaded)
}

/// Convenience wrapper for callers that already expect `BmsState` on known schema versions (`<= 5`).
/// Prefer `try_sanitize_restored_state` at persistence boundaries to handle `UnsupportedSchemaVersion`.
pub fn sanitize_restored_state(
    loaded: BmsState,
    init_prof: ProfileSnapshot,
    params: &BmsParams,
) -> BmsState {
    try_sanitize_restored_state(loaded, init_prof, params)
        .unwrap_or_else(|_| BmsState::new(init_prof, params))
}

// ============================================================================
// 1.3 Current Table, True-SOC / Inverse-Knots & Quantization Intervals
// ============================================================================

#[inline]
pub fn i_lod_ua(lod_code: u8) -> u32 {
    match lod_code {
        0 => 0,
        1 => 200,
        _ => 650,
    }
}

#[inline]
pub fn i_sensor_ua(hyper: bool, fps20k: bool) -> u32 {
    if !hyper {
        1600
    } else if !fps20k {
        4800
    } else {
        7200
    }
}

#[inline]
pub fn i_base_act(p: ProfileSnapshot) -> u32 {
    1000 + i_sensor_ua(p.hyper, p.fps20k) + i_lod_ua(p.lod_code) + if p.msync { 200 } else { 0 }
}

#[inline]
pub fn i_idle_awake(p: ProfileSnapshot) -> u32 {
    if !p.hyper {
        450
    } else {
        650 + i_sensor_ua(p.hyper, p.fps20k) + i_lod_ua(p.lod_code) + 850
    }
}

#[inline]
pub fn rf_link_spec(hz: u16) -> RfLinkSpec {
    match hz {
        0..=1499 => RfLinkSpec {
            link_ua: 0,
            calibration: RfLinkCalibrationStatus::Baseline,
        },
        1500..=2999 => RfLinkSpec {
            link_ua: 5_500, // provisional
            calibration: RfLinkCalibrationStatus::ProvisionalExtrapolated,
        },
        3000..=5999 => RfLinkSpec {
            link_ua: 15_500, // calibrated-on: 11-21/22 (pending independent validation)
            calibration: RfLinkCalibrationStatus::EmpiricalCalibrated,
        },
        _ => RfLinkSpec {
            link_ua: 17_000, // V16 Part 2 calibrated-on: Cycle A (validated on Cycle B + Run 2 AC)
            calibration: RfLinkCalibrationStatus::EmpiricalCalibrated,
        },
    }
}

#[inline]
pub fn i_rf_link_ua(hz: u16) -> u32 {
    rf_link_spec(hz).link_ua
}

/// Single-source active base current (MCU + sensor + LOD + MSync + wireless RF link).
#[inline]
pub fn active_base_current_ua(p: ProfileSnapshot, eff_hz: u16, wireless_discharging: bool) -> u32 {
    i_base_act(p).saturating_add(if wireless_discharging {
        i_rf_link_ua(eff_hz)
    } else {
        0
    })
}

/// Single-source idle-awake current (sensor/MCU awake + wireless RF link).
#[inline]
pub fn idle_awake_current_ua(p: ProfileSnapshot, eff_hz: u16, wireless_discharging: bool) -> u32 {
    i_idle_awake(p).saturating_add(if wireless_discharging {
        i_rf_link_ua(eff_hz)
    } else {
        0
    })
}

/// Incremental dynamic charge per actual non-zero motion packet [nC/pkt] (= 1.0 uC/pkt).
#[inline]
pub fn q_rf(hz: u16) -> u32 {
    match hz {
        0..=1499 => 1000,
        _ => 1000, // provisional (extrapolated from 1K; pending rho >= 0.5 high-load validation)
    }
}

/// Lower SOH clamp aligned with Kalman `q_eff_min_mah / q_eff_init_mah` (140 / 300 = 46.67%).
/// Always finite and within `[0.0, 100.0]` (§2.3-6.1).
#[inline]
pub fn soh_min_pct(params: &BmsParams) -> f64 {
    let denom = if params.q_eff_init_mah.is_finite() && params.q_eff_init_mah > 1e-6 {
        params.q_eff_init_mah
    } else {
        300.0
    };
    let min_q = if params.q_eff_min_mah.is_finite() {
        params.q_eff_min_mah
    } else {
        140.0
    };
    let ratio_pct = (min_q / denom) * 100.0;
    if ratio_pct.is_finite() {
        ratio_pct.clamp(0.0, 100.0)
    } else if ratio_pct.is_sign_positive() {
        100.0
    } else {
        0.0
    }
}

/// Inverse-variance weighted mean capacity for a tier of bands with full-chain finiteness guards.
pub fn tier_weighted_q(
    bands: &[BandState; 4],
    indices: &[usize],
    params: &BmsParams,
) -> Option<(f64, u32)> {
    let p_floor = if params.p_var_min.is_finite() {
        params.p_var_min.max(1e-6)
    } else {
        1e-6
    };
    let mut sum_w = 0.0f64;
    let mut sum_wq = 0.0f64;
    let mut total_n = 0u32;

    for &idx in indices {
        let b = &bands[idx];
        if b.update_count == 0 || !b.q_eff_mah.is_finite() || !b.p_var.is_finite() {
            continue;
        }
        let p_safe = b.p_var.max(p_floor);
        let w = 1.0 / p_safe;
        let wq = w * b.q_eff_mah;
        if !w.is_finite() || w <= 0.0 || !wq.is_finite() {
            continue;
        }
        sum_w += w;
        sum_wq += wq;
        if !sum_w.is_finite() || !sum_wq.is_finite() {
            return None;
        }
        total_n = total_n.saturating_add(b.update_count);
    }

    if total_n == 0 || !sum_w.is_finite() || sum_w <= 0.0 || !sum_wq.is_finite() {
        return None;
    }
    let q_tier = sum_wq / sum_w;
    if !q_tier.is_finite() {
        return None;
    }
    Some((q_tier, total_n))
}

#[inline]
fn set_soh_never_displayed(state: &mut BmsState) {
    state.soh_disp_pct = None;
    state.soh_display_initialized = false;
    state.soh_display_ever_initialized = false;
    state.soh_display_last_valid_pct = None;
    state.soh_display_recovery_blocked = false;
}

#[inline]
fn set_soh_healthy_displayed(state: &mut BmsState, v: f64) {
    state.soh_disp_pct = Some(v);
    state.soh_display_initialized = true;
    state.soh_display_ever_initialized = true;
    state.soh_display_last_valid_pct = Some(v);
    state.soh_display_recovery_blocked = false;
}

#[inline]
fn set_soh_recovery_blocked(state: &mut BmsState) {
    state.soh_disp_pct = None;
    state.soh_display_initialized = false;
    state.soh_display_ever_initialized = true;
    state.soh_display_last_valid_pct = None;
    state.soh_display_recovery_blocked = true;
}

/// SOC band bit for independent SOH estimator coverage tracking (V16 §1-B.6).
#[inline]
pub fn soc_band_bit(hw_pct: u8) -> u8 {
    match hw_pct {
        65..=100 => 0b001,
        35..=64 => 0b010,
        _ => 0b100,
    }
}

/// Returns true iff the independent SOH estimator has met all 3 calibration prerequisites.
#[inline]
pub fn is_soh_calibrated(state: &BmsState) -> bool {
    state.soh_update_count >= 6
        && state.soh_cum_clean_hw_pct >= 30
        && state.soh_soc_band_mask.count_ones() >= 2
}

/// Diagnostic-only bitmask of remaining SOH initial display prerequisites (V16 §1-B.6).
#[inline]
pub fn soh_init_pending_flags(state: &BmsState) -> u8 {
    let mut flags = 0u8;
    if state.soh_update_count < 6 {
        flags |= 1 << 0;
    }
    if state.soh_cum_clean_hw_pct < 30 {
        flags |= 1 << 1;
    }
    if state.soh_soc_band_mask.count_ones() < 2 {
        flags |= 1 << 2;
    }
    if state.soh_stable_step_streak < 3 {
        flags |= 1 << 3;
    }
    flags
}

/// Single unified SOH display record reconciler used by G2, S0, migration, and v6 restore (V16 §1-B.6).
/// `_source` is for diagnostic context only and never affects reconciliation rules.
pub fn reconcile_soh_display_record(
    state: &mut BmsState,
    params: &BmsParams,
    _source: SohReconcileSource,
) {
    if state.soh_display_recovery_blocked {
        set_soh_recovery_blocked(state);
        return;
    }

    if !is_soh_calibrated(state) {
        if !state.soh_display_initialized
            && !state.soh_display_ever_initialized
            && state.soh_disp_pct.is_none()
            && state.soh_display_last_valid_pct.is_none()
        {
            set_soh_never_displayed(state);
        } else {
            set_soh_recovery_blocked(state);
        }
        return;
    }

    if !state.soh_display_initialized
        && !state.soh_display_ever_initialized
        && state.soh_disp_pct.is_none()
        && state.soh_display_last_valid_pct.is_none()
    {
        set_soh_never_displayed(state);
        return;
    }

    let soh_min = soh_min_pct(params);
    let valid_disp = state
        .soh_disp_pct
        .filter(|&x| x.is_finite() && soh_min <= x && x <= 100.0);
    let valid_last = state
        .soh_display_last_valid_pct
        .filter(|&x| x.is_finite() && soh_min <= x && x <= 100.0);

    match (valid_disp, valid_last) {
        (Some(a), Some(b)) if a.to_bits() == b.to_bits() => set_soh_healthy_displayed(state, a),
        (Some(a), None) => set_soh_healthy_displayed(state, a),
        (None, Some(b)) => set_soh_healthy_displayed(state, b),
        _ => set_soh_recovery_blocked(state),
    }
}

/// Explicit user/maintenance-only transactional reset of band learning state, SOH estimator, and SOH display record.
/// Must NEVER be called from normal ticks, startup sanitization, or log replay.
pub fn reset_soh_learning_state(state: &mut BmsState, params: &BmsParams) {
    let bnd = safe_param_bounds(params);
    for (k, band) in state.bands.iter_mut().enumerate() {
        band.key = ALL_BAND_KEYS[k];
        band.q_eff_mah = bnd.q_init_safe;
        band.p_var = bnd.p_init_safe;
        band.update_count = 0;
        band.initialized = false;
    }
    reset_soh_estimator_fields(state, &bnd);
    set_soh_never_displayed(state);
}

/// Pure read-only SOH output helper shared across all `build_output` return paths (V16 §1-B.6).
/// Never mutates `state`. Returns `(None, SohStatus::Uncalibrated)` if any of the 7 disqualifying conditions hold.
pub fn soh_output(state: &BmsState, params: &BmsParams) -> (Option<f64>, SohStatus) {
    if state.soh_display_recovery_blocked {
        return (None, SohStatus::Uncalibrated);
    }
    if !is_soh_calibrated(state) {
        return (None, SohStatus::Uncalibrated);
    }
    if !state.soh_display_initialized || !state.soh_display_ever_initialized {
        return (None, SohStatus::Uncalibrated);
    }
    let soh_min = soh_min_pct(params);
    let Some(v) = state.soh_disp_pct else {
        return (None, SohStatus::Uncalibrated);
    };
    if !v.is_finite() || v < soh_min || v > 100.0 {
        return (None, SohStatus::Uncalibrated);
    }
    let Some(lv) = state.soh_display_last_valid_pct else {
        return (None, SohStatus::Uncalibrated);
    };
    if !lv.is_finite() || lv < soh_min || lv > 100.0 {
        return (None, SohStatus::Uncalibrated);
    }
    if v.to_bits() != lv.to_bits() {
        return (None, SohStatus::Uncalibrated);
    }
    if !state.soh_q_est_mah.is_finite() {
        return (None, SohStatus::Uncalibrated);
    }

    (Some(v), SohStatus::Calibrated)
}

/// Single-denominator independent SOH target and status (V16 §1-B.6).
pub fn compute_soh_target(state: &BmsState, params: &BmsParams) -> (Option<f64>, SohStatus) {
    if state.soh_update_count == 0 {
        return (None, SohStatus::Uncalibrated);
    }
    let status = if is_soh_calibrated(state) {
        SohStatus::Calibrated
    } else {
        SohStatus::Provisional
    };
    let soh_min = soh_min_pct(params);
    if !state.soh_q_est_mah.is_finite()
        || !params.q_eff_init_mah.is_finite()
        || params.q_eff_init_mah <= 1e-6
    {
        return (None, status);
    }
    let raw_pct = (state.soh_q_est_mah / params.q_eff_init_mah) * 100.0;
    if !raw_pct.is_finite() {
        return (None, status);
    }
    let clamped_pct = raw_pct.clamp(soh_min, 100.0);
    if !clamped_pct.is_finite() {
        return (None, status);
    }
    (Some(clamped_pct), status)
}

/// Independent SOH estimator step invoked strictly when `kalman_judged == true` (V16 §1-B.6 & G6).
/// Returns `true` iff `soh_q_est_mah` was seeded or updated on this step.
#[allow(clippy::too_many_arguments)]
pub fn soh_estimator_step(
    state: &mut BmsState,
    eff_hz: u16,
    hyper: bool,
    fps20k: bool,
    hw_pct: u8,
    edge_delta_hw_pct: u32,
    q_meas: f64,
    delta_z_anc: f64,
    band_q_before: f64,
    kalman_updated: bool,
    params: &BmsParams,
) -> bool {
    let bnd = safe_param_bounds(params);
    let pbit = profile_enable_bit(eff_hz, hyper, fps20k);
    let profile_allowed = pbit != 0
        && (params.soh_enabled_profile_mask & VALID_PROFILE_MASK & PHASE_A_ALLOWED_MASK & pbit)
            != 0;
    let e_band = q_meas - band_q_before;
    let adopt_4_conds = profile_allowed
        && kalman_updated
        && state.confidence != Confidence::Low
        && band_q_before.is_finite()
        && e_band.is_finite()
        && e_band.abs() <= bnd.huber_safe
        && q_meas.is_finite()
        && q_meas > 0.0
        && delta_z_anc.is_finite()
        && delta_z_anc > 0.0;

    let r_params_valid = params.r_meas_edge_num.is_finite()
        && (1.0..=500.0).contains(&params.r_meas_edge_num)
        && params.r_meas_model_frac.is_finite()
        && (0.0..=1.0).contains(&params.r_meas_model_frac);

    if !adopt_4_conds || !r_params_valid {
        state.soh_stable_step_streak = 0;
        return false;
    }

    let clamped_edge_hw = edge_delta_hw_pct.clamp(1, bnd.max_edge_hw_per_update.max(1));

    if state.soh_update_count == 0 {
        if (bnd.q_min_safe..=bnd.q_max_safe).contains(&q_meas) {
            state.soh_q_est_mah = q_meas;
            state.soh_p_var = bnd.p_init_safe;
            state.soh_update_count = 1;
            state.soh_cum_clean_hw_pct = state
                .soh_cum_clean_hw_pct
                .saturating_add(clamped_edge_hw);
            state.soh_soc_band_mask |= soc_band_bit(hw_pct);
            state.soh_stable_step_streak = 0;
            true
        } else {
            state.soh_stable_step_streak = 0;
            false
        }
    } else {
        let r_meas_raw = (params.r_meas_edge_num / delta_z_anc).powi(2)
            + (params.r_meas_model_frac * state.soh_q_est_mah).powi(2);
        if !r_meas_raw.is_finite() {
            state.soh_stable_step_streak = 0;
            return false;
        }
        let r_meas = r_meas_raw.max(1.0);
        let e_soh = q_meas - state.soh_q_est_mah;
        if !e_soh.is_finite() {
            state.soh_stable_step_streak = 0;
            return false;
        }
        let e_clamped = e_soh.clamp(-bnd.huber_safe, bnd.huber_safe);
        let p_pred = (state.soh_p_var + bnd.q_proc_safe).clamp(bnd.p_min_safe, bnd.p_max_safe);
        let k = (p_pred / (p_pred + r_meas)).clamp(bnd.k_min_safe, bnd.k_max_safe);
        let dq = k * e_clamped;
        if !dq.is_finite() {
            state.soh_stable_step_streak = 0;
            return false;
        }
        state.soh_q_est_mah = (state.soh_q_est_mah + dq).clamp(bnd.q_min_safe, bnd.q_max_safe);
        state.soh_p_var = ((1.0 - k) * p_pred).clamp(bnd.p_min_safe, bnd.p_max_safe);
        state.soh_update_count = state.soh_update_count.saturating_add(1).min(1_000_000);
        let max_cum = state
            .soh_update_count
            .saturating_mul(bnd.max_edge_hw_per_update.max(1));
        state.soh_cum_clean_hw_pct = state
            .soh_cum_clean_hw_pct
            .saturating_add(clamped_edge_hw)
            .min(max_cum);
        state.soh_soc_band_mask |= soc_band_bit(hw_pct);

        if e_soh.abs() <= bnd.huber_safe && e_soh.abs() <= 15.0 && dq.abs() <= 5.0 {
            state.soh_stable_step_streak = state.soh_stable_step_streak.saturating_add(1);
        } else {
            state.soh_stable_step_streak = 0;
        }
        true
    }
}

/// Updates SOH display record (`S0..S3`, V16 §1-B.6) with per-step and per-cycle slew budgets.
pub fn apply_soh_update(
    state: &mut BmsState,
    soh_est_updated: bool,
    soh_delta_hw_pct: f64,
    params: &BmsParams,
) {
    // S0: Reconcile SOH display record before any update
    reconcile_soh_display_record(state, params, SohReconcileSource::ApplySohS0);
    if state.soh_display_recovery_blocked {
        return;
    }
    if !state.soh_display_ever_initialized && !is_soh_calibrated(state) {
        return;
    }

    // S1: Compute target; if None, preserve existing display record without modification
    let (target, _) = compute_soh_target(state, params);
    let Some(t_clamped) = target else {
        return;
    };

    // S2: Only update on independent SOH estimator update ticks
    if !soh_est_updated {
        return;
    }

    // S3: Slew-limited & cycle-budgeted update (zero `expect`, atomic 5-field transition)
    let soh_min = soh_min_pct(params);
    let bnd = safe_param_bounds(params);

    if !state.soh_display_ever_initialized {
        if !is_soh_calibrated(state) || state.soh_stable_step_streak < 3 {
            return;
        }
        let next = t_clamped.clamp(soh_min, 100.0);
        if next.is_finite() {
            set_soh_healthy_displayed(state, next);
        } else {
            set_soh_recovery_blocked(state);
        }
        return;
    }

    let Some(prev) = state.soh_display_last_valid_pct else {
        set_soh_recovery_blocked(state);
        return;
    };
    let cum_safe = if state.soh_cycle_cum_delta_pct.is_finite()
        && state.soh_cycle_cum_delta_pct >= 0.0
    {
        state.soh_cycle_cum_delta_pct
    } else {
        0.0
    };
    let rem_budget = (bnd.soh_max_cycle_safe - cum_safe).max(0.0);
    let cap_hi = bnd.soh_max_step_safe.min(rem_budget).max(0.0);
    let dh = if soh_delta_hw_pct.is_finite() {
        soh_delta_hw_pct.max(0.0)
    } else {
        0.0
    };
    let max_step = (bnd.soh_slew_k_safe * dh).clamp(0.0, cap_hi);

    let delta = t_clamped - prev;
    if !delta.is_finite() {
        set_soh_recovery_blocked(state);
        return;
    }
    let stepped = (prev + delta.clamp(-max_step, max_step)).clamp(soh_min, 100.0);
    if stepped.is_finite() {
        let actual_move = (stepped - prev).abs();
        state.soh_cycle_cum_delta_pct = (cum_safe + actual_move).min(bnd.soh_max_cycle_safe);
        set_soh_healthy_displayed(state, stepped);
    } else {
        set_soh_recovery_blocked(state);
    }
}

#[inline]
pub fn interp_knots(x: f64, knots: &[(f64, f64); 7]) -> f64 {
    let x = x.clamp(0.0, 100.0);
    for w in knots.windows(2) {
        let (x0, y0) = w[0];
        let (x1, y1) = w[1];
        if x <= x1 {
            let denom = (x1 - x0).max(1e-12);
            return y0 + ((x - x0) / denom) * (y1 - y0);
        }
    }
    100.0
}

#[inline]
pub fn inv_knots(z: f64, knots: &[(f64, f64); 7]) -> f64 {
    let z = z.clamp(0.0, 100.0);
    for w in knots.windows(2) {
        let (x0, y0) = w[0];
        let (x1, y1) = w[1];
        if z <= y1 {
            let denom = (y1 - y0).max(1e-12);
            return x0 + ((z - y0) / denom) * (x1 - x0);
        }
    }
    100.0
}

#[inline]
pub fn true_soc(x: f64, params: &BmsParams) -> f64 {
    if !params.flags.enable_lipo_knots {
        x.clamp(0.0, 100.0)
    } else {
        interp_knots(x, &params.knots)
    }
}

#[inline]
pub fn quant_interval_hw(p: u8, mode: QuantMode) -> (f64, f64) {
    let pf = p.min(100) as f64;
    match mode {
        QuantMode::Floor => {
            if p >= 100 {
                (99.0, 100.0)
            } else {
                (pf, (pf + 1.0).min(100.0))
            }
        }
        QuantMode::Round => {
            if p == 0 {
                (0.0, 0.5)
            } else if p >= 100 {
                (99.5, 100.0)
            } else {
                (pf - 0.5, pf + 0.5)
            }
        }
    }
}

#[inline]
pub fn edge_boundary(p: u8, mode: QuantMode) -> f64 {
    let pf = p.min(100) as f64;
    match mode {
        QuantMode::Floor => (pf + 1.0).min(100.0),
        QuantMode::Round => (pf + 0.5).min(100.0),
    }
}

#[inline]
pub fn mid_soc(hw_pct: u8, params: &BmsParams) -> f64 {
    let (x_lo, x_hi) = quant_interval_hw(hw_pct, params.quant_mode);
    0.5 * (true_soc(x_lo, params) + true_soc(x_hi, params))
}

// ============================================================================
// 2.1 Common Helpers
// ============================================================================

pub fn ensure_band_initialized(state: &mut BmsState, k: BandKey, params: &BmsParams) {
    let idx = k as usize;
    if state.bands[idx].initialized {
        return;
    }
    let mut sum_w: u64 = 0;
    let mut sum_wq: f64 = 0.0;
    for b in state.bands.iter() {
        if b.initialized && b.update_count > 0 {
            sum_w += b.update_count as u64;
            sum_wq += b.q_eff_mah * (b.update_count as f64);
        }
    }
    let q_init = if sum_w > 0 {
        (sum_wq / sum_w as f64).clamp(params.q_eff_min_mah, params.q_eff_max_mah)
    } else {
        params.q_eff_init_mah
    };
    state.bands[idx] = BandState {
        key: k,
        q_eff_mah: q_init,
        p_var: params.p_var_init,
        rho: default_band_rho(idx),
        update_count: 0,
        initialized: true,
    };
}

fn on_profile_or_band_change(
    state: &mut BmsState,
    cur_band: BandKey,
    cur_hash: u64,
    cur_th: u8,
    params: &BmsParams,
    bypass_slew: &mut bool,
    bypass_slew_to_th: &mut bool,
) {
    let idx = cur_band as usize;
    let was_initialized = state.bands[idx].initialized;
    if !was_initialized {
        ensure_band_initialized(state, cur_band, params);
    }
    if cur_band != state.prev_band_key || cur_hash != state.prev_profile_hash {
        state.anchor = None;
        if was_initialized {
            state.bands[idx].p_var =
                (state.bands[idx].p_var + params.p_var_profile_bump).min(params.p_var_max);
        }
        state.consec_anom_count = 0;
        state.consec_same_sign_anom = 0;
        state.last_anom_sign = 0;
        state.consec_normal_count = 0;
        state.confidence = if state.bands[idx].update_count >= 1 {
            Confidence::Locked
        } else {
            Confidence::Calibrating
        };
        *bypass_slew = true;
        *bypass_slew_to_th = true;
    }
    if cur_th != state.prev_notify_threshold_pct {
        *bypass_slew_to_th = true;
    }
}

/// Used exclusively on Priority 1.5 (post-restore initial tick) and Priority 3
/// (first valid HID tick) where `dt` is unavailable.
fn compute_remaining_only(
    state: &mut BmsState,
    input: &BmsInput,
    eff_hz: u16,
    cur_band: BandKey,
    cur_th: u8,
    bypass_slew: bool,
    bypass_slew_to_th: bool,
    params: &BmsParams,
) -> (f64, f64, f64) {
    let idx = cur_band as usize;
    let wireless_discharging = !input.is_wired && !input.is_charging && input.is_connected;
    let d_pred = state.d_short.max(state.d_long).clamp(0.0, 1.0);
    let i_active_pred = active_base_current_ua(input.profile, eff_hz, wireless_discharging) as f64
        / 1000.0
        + (eff_hz as f64 * q_rf(eff_hz) as f64 / 1_000_000.0) * state.bands[idx].rho
        + state.i_kin_ewma_ma;
    let i_idle_pred = ((1.0 - state.f_sleep)
        * idle_awake_current_ua(input.profile, eff_hz, wireless_discharging) as f64
        + state.f_sleep * 85.0)
        / 1000.0;
    let i_mixed_pred = d_pred * i_active_pred + (1.0 - d_pred) * i_idle_pred;
    let q_eff = state.bands[idx].q_eff_mah;
    let target_th = true_soc(edge_boundary(cur_th, params.quant_mode), params);
    let denom = i_mixed_pred.max(params.display_i_min_ma);
    let h_raw = (q_eff * (state.z_true - params.z_cut_true_soc).max(0.0) / 100.0) / denom;
    let h_to_th = (q_eff * (state.z_true - target_th).max(0.0) / 100.0) / denom;
    if bypass_slew || state.h_disp_hours.is_none() {
        state.h_disp_hours = Some(h_raw);
    }
    if bypass_slew_to_th || state.h_disp_to_th_hours.is_none() {
        state.h_disp_to_th_hours = Some(h_to_th);
    }
    (h_raw, h_to_th, d_pred)
}

#[inline]
pub fn z_target_for_hw(hw_pct: u8, params: &BmsParams) -> f64 {
    if hw_pct >= 100 {
        100.0
    } else {
        mid_soc(hw_pct, params)
    }
}

#[inline]
pub fn is_in_unplug_guard(state: &BmsState, params: &BmsParams) -> bool {
    state.post_unplug_elapsed_sec < params.post_unplug_min_sec
        || (params.post_unplug_min_mah > 0.0 && state.post_unplug_mah < params.post_unplug_min_mah)
}

#[inline]
fn clear_ext_chg_cand(state: &mut BmsState) {
    state.ext_chg_cand_hw_pct = None;
    state.ext_chg_cand_base_hw_pct = None;
    state.ext_chg_cand_mono_ms = None;
}

#[inline]
fn clear_resync_cand(state: &mut BmsState) {
    state.resync_cand_hw_pct = None;
    state.resync_cand_mono_ms = None;
}

#[inline]
fn arm_unplug_guard(state: &mut BmsState, hw_opt: Option<u8>, params: &BmsParams) {
    state.post_unplug_elapsed_sec = 0.0;
    state.post_unplug_mah = 0.0;
    state.post_rest_rem_sec = params.post_rest_window_sec;
    state.guard_min_hw_pct = hw_opt
        .map(|h| h.min(100))
        .or_else(|| state.prev_hw_pct.map(|p| p.min(100)))
        .or(Some(state.session_min_hw_pct.min(100)));
}

fn apply_external_charge_sync(
    state: &mut BmsState,
    hw_pct: u8,
    cur_band: BandKey,
    params: &BmsParams,
    bypass_slew: &mut bool,
    bypass_slew_to_th: &mut bool,
) {
    state.z_true = z_target_for_hw(hw_pct, params);
    state.session_min_hw_pct = hw_pct;
    state.anchor = None;
    clear_ext_chg_cand(state);
    clear_resync_cand(state);
    state.needs_hw_resync = false;
    arm_unplug_guard(state, Some(hw_pct), params);
    state.h_disp_hours = None;
    state.h_disp_to_th_hours = None;
    *bypass_slew = true;
    *bypass_slew_to_th = true;
    state.soh_stable_step_streak = 0;
    if hw_pct >= 95 {
        state.soh_cycle_cum_delta_pct = 0.0;
    }
    state.soh_cycle_min_hw_pct = Some(hw_pct);
    if hw_pct == 100 {
        state.consec_anom_count = 0;
        state.consec_same_sign_anom = 0;
        state.last_anom_sign = 0;
        state.consec_normal_count = 0;
        state.confidence = if state.bands[cur_band as usize].update_count >= 1 {
            Confidence::Locked
        } else {
            Confidence::Calibrating
        };
    }
}

/// Safely resyncs the BMS discharge session when a hot-swap battery mouse jumps up
/// by >= `HOT_SWAP_JUMP_MIN_PCT` (fresh cell inserted during wireless discharge).
/// Preserves Kalman `q_eff` / `p_var` and avoids tripping `Confidence::Low`.
fn apply_hot_swap_battery_resync(
    state: &mut BmsState,
    hw_pct: u8,
    cur_band: BandKey,
    in_unplug_guard: bool,
    params: &BmsParams,
    bypass_slew: &mut bool,
    bypass_slew_to_th: &mut bool,
) {
    state.z_true = z_target_for_hw(hw_pct, params);
    state.session_min_hw_pct = hw_pct;
    state.anchor = None;
    clear_ext_chg_cand(state);
    clear_resync_cand(state);
    state.needs_hw_resync = false;
    state.guard_min_hw_pct = if in_unplug_guard { Some(hw_pct) } else { None };
    state.h_disp_hours = None;
    state.h_disp_to_th_hours = None;
    *bypass_slew = true;
    *bypass_slew_to_th = true;
    state.consec_anom_count = 0;
    state.consec_same_sign_anom = 0;
    state.last_anom_sign = 0;
    state.consec_normal_count = 0;
    if state.confidence == Confidence::Low {
        state.confidence = if state.bands[cur_band as usize].update_count >= 1 {
            Confidence::Locked
        } else {
            Confidence::Calibrating
        };
    }
    state.soh_stable_step_streak = 0;
    if hw_pct >= 95 {
        state.soh_cycle_cum_delta_pct = 0.0;
    }
    state.soh_cycle_min_hw_pct = Some(hw_pct);
}

#[allow(clippy::too_many_arguments)]
fn build_output(
    state: &BmsState,
    cur_band: BandKey,
    h_raw: Option<f64>,
    h_to_th: Option<f64>,
    i_raw: f64,
    i_avg: f64,
    d_pred: f64,
    edge_event: bool,
    kalman_updated: bool,
    kalman_judged: bool,
    clock_jump_event: bool,
    ext_chg_event: Option<ExtChgEvent>,
    display_resync_event: bool,
    params: &BmsParams,
) -> BmsOutput {
    let q_eff_active = state.bands[cur_band as usize].q_eff_mah;
    let virtual_soc_pct = if params.flags.enable_lipo_knots {
        (inv_knots(state.z_true, &params.knots) * 100.0).round() / 100.0
    } else {
        (state.z_true * 100.0).round() / 100.0
    };
    let (battery_health_pct, battery_health_status) = soh_output(state, params);
    let live_output_digest = compute_live_output_digest_v228(
        state.z_true,
        h_raw,
        q_eff_active,
        d_pred,
        battery_health_pct,
        battery_health_status,
    );
    BmsOutput {
        virtual_soc_pct,
        z_true: state.z_true,
        raw_remaining_hours: h_raw,
        display_remaining_hours: state.h_disp_hours,
        raw_to_threshold_hours: h_to_th,
        display_to_threshold_hours: state.h_disp_to_th_hours,
        avg_current_ma: i_avg,
        raw_current_ma: i_raw,
        q_eff_active_band_mah: q_eff_active,
        d_pred,
        confidence: state.confidence,
        battery_health_pct,
        battery_health_status,
        edge_event,
        kalman_updated,
        kalman_judged,
        clock_jump_event,
        ext_chg_event,
        display_resync_event,
        live_output_digest,
        charge_eta: None,
    }
}

fn finish_tick(
    state: &mut BmsState,
    input: &BmsInput,
    cur_band: BandKey,
    cur_hash: u64,
    cur_th: u8,
) {
    state.prev_is_charging = input.is_charging;
    state.prev_is_wired = input.is_wired;
    state.prev_is_connected = true;
    state.prev_band_key = cur_band;
    state.prev_profile_hash = cur_hash;
    state.prev_notify_threshold_pct = cur_th;
    state.last_mono_ms = Some(input.mono_ms);
    state.last_epoch_ms = Some(input.epoch_ms);
}

/// On disconnected ticks (`!input.is_connected`), preserve the last-connected
/// `prev_is_charging`, `prev_is_wired`, `prev_band_key`, `prev_profile_hash`,
/// and `prev_notify_threshold_pct` so USB-unplug -> brief disconnect -> wireless
/// reconnect reliably triggers Priority 7 (post-unplug guard).
fn finish_tick_disconnected(state: &mut BmsState, input: &BmsInput) {
    state.prev_is_connected = false;
    state.last_mono_ms = Some(input.mono_ms);
    state.last_epoch_ms = Some(input.epoch_ms);
}

#[inline]
fn apply_interval_obs(
    state: &mut BmsState,
    hw_pct: u8,
    dt_hid: f64,
    params: &BmsParams,
) {
    let (x_lo, x_hi) = quant_interval_hw(hw_pct, params.quant_mode);
    let lo = true_soc(x_lo, params);
    let hi = true_soc(x_hi, params);
    let d = if state.z_true < lo {
        lo - state.z_true
    } else if state.z_true > hi {
        hi - state.z_true
    } else {
        0.0
    };
    let tau_z = if state.post_rest_rem_sec > 0.0 || state.i_ewma_ma < params.low_load_ma_thresh {
        params.tau_z_fast_sec
    } else {
        params.tau_z_normal_sec
    };
    let alpha_z = 1.0 - (-dt_hid / tau_z).exp();
    state.z_true = (state.z_true + alpha_z * d).clamp(0.0, 100.0);
}

// ============================================================================
// 2.2 & 2.3 Pure Functional Step (`bms_step`)
// ============================================================================

pub fn bms_step(state: &BmsState, input: &BmsInput, params: &BmsParams) -> (BmsState, BmsOutput) {
    let mut state = state.clone();
    let eff_hz = input.profile.cfg_hz.max(input.obs_hz).clamp(125, 8000);
    let cur_band = band_key(eff_hz, input.profile.hyper);

    // G0 (highest priority): 2-clock retrograde monotonic detection (§2.1-2).
    // Strictly mutates ONLY `hid_comm_stalled = true` and `anchor = None`, then returns immediately
    // without running G1..G5 (no SOH reconciliation, no ChargeEta, no Priorities).
    if state.last_mono_ms.is_some_and(|t| input.mono_ms < t)
        || state
            .last_valid_hid_mono_ms
            .is_some_and(|t| input.mono_ms < t)
    {
        state.hid_comm_stalled = true;
        state.anchor = None;
        let d_p = state.d_short.max(state.d_long).clamp(0.0, 1.0);
        let out = build_output(
            &state,
            cur_band,
            None,
            None,
            0.0,
            params.display_i_min_ma,
            d_p,
            false,
            false,
            false,
            false,
            None,
            false,
            params,
        );
        return (state, out);
    }

    // G1: Duplicate timestamp (when no retrograde clock exists) -> 0-bit state immutability (§2.1-2).
    if state.last_mono_ms == Some(input.mono_ms) {
        let d_p = state.d_short.max(state.d_long).clamp(0.0, 1.0);
        let out = build_output(
            &state,
            cur_band,
            None,
            None,
            0.0,
            params.display_i_min_ma,
            d_p,
            false,
            false,
            false,
            false,
            None,
            false,
            params,
        );
        return (state, out);
    }

    // G2: Reconcile SOH display record on forward-progressing ticks (§2.1-2, §2.3-2).
    reconcile_soh_display_record(&mut state, params, SohReconcileSource::TickG2);

    // G3: HID communication timeout promotion (> hid_comm_timeout_ms, guaranteed mono_ms >= t by G0).
    if state
        .last_valid_hid_mono_ms
        .is_some_and(|t| (input.mono_ms - t) > params.hid_comm_timeout_ms)
    {
        state.hid_comm_stalled = true;
        state.anchor = None;
    }

    // Spec-driven wireless-only protection (no USB port):
    // Sanitize any false wired/charging flags before ChargeEta (G4) and discharge BMS priorities.
    let effective_input = if params.wireless_only {
        state.prev_is_charging = false;
        state.prev_is_wired = false;
        BmsInput {
            is_wired: false,
            is_charging: false,
            ..*input
        }
    } else {
        *input
    };

    // G4: ChargeEta v1.22 Write-Only Sink called once per non-duplicate forward tick.
    let charge_eta_out = if params.flags.enable_cc_cv_charge {
        if !state.prev_enable_cc_cv_charge {
            crate::charge_eta::charge_eta_on_enable(&mut state.charge_eta);
        }
        state.prev_enable_cc_cv_charge = true;
        state.charge_cum_active_us = state
            .charge_cum_active_us
            .saturating_add(effective_input.active_us);
        let chg_in = crate::charge_eta::ChargeEtaInput {
            mono_ms: effective_input.mono_ms,
            wall_ms: effective_input.epoch_ms as i64,
            is_connected: effective_input.is_connected,
            is_wired: effective_input.is_wired,
            is_charging: effective_input.is_charging,
            wireless_only: params.wireless_only,
            hid_sample_arrived: effective_input.hid_sample_arrived,
            hid_ok: effective_input.hid_ok,
            raw_hw_pct: effective_input.hw_pct,
            cum_active_us: state.charge_cum_active_us,
        };
        Some(crate::charge_eta::charge_eta_step(&mut state.charge_eta, &chg_in))
    } else {
        state.prev_enable_cc_cv_charge = false;
        None
    };

    let (next_state, mut out) = bms_step_after_priority1(state, &effective_input, params);
    out.charge_eta = charge_eta_out;
    (next_state, out)
}

fn bms_step_after_priority1(
    mut state: BmsState,
    input: &BmsInput,
    params: &BmsParams,
) -> (BmsState, BmsOutput) {
    let hw_pct = input.hw_pct.min(100);
    let eff_hz = input.profile.cfg_hz.max(input.obs_hz).clamp(125, 8000);
    let cur_band = band_key(eff_hz, input.profile.hyper);
    let cur_hash = profile_hash(input.profile);
    let cur_th = input.profile.notify_threshold_pct.clamp(1, 99);
    let mut bypass_slew = false;
    let mut bypass_slew_to_th = false;
    let mut clock_jump_event = false;
    let mut edge_event = false;
    let mut kalman_updated = false;
    let mut kalman_judged = false;
    let mut ext_chg_event: Option<ExtChgEvent> = None;
    let mut display_resync_event = false;

    // Priority 2 (evaluated before profile hook): Disconnected ticks preserve
    // last-connected prev_is_charging / prev_is_wired / prev_band_key / prev_profile_hash
    // so USB-unplug -> brief disconnect -> wireless reconnect reliably triggers Priority 7.
    if !input.is_connected {
        state.anchor = None;
        state.prev_hw_pct = None;
        state.h_disp_hours = None;
        state.h_disp_to_th_hours = None;
        clear_ext_chg_cand(&mut state);
        clear_resync_cand(&mut state);
        state.needs_hw_resync = true;
        finish_tick_disconnected(&mut state, input);
        let d_p = state.d_short.max(state.d_long).clamp(0.0, 1.0);
        let out = build_output(
            &state,
            state.prev_band_key,
            None,
            None,
            0.0,
            params.display_i_min_ma,
            d_p,
            false,
            false,
            false,
            false,
            None,
            false,
            params,
        );
        return (state, out);
    }

    // Single unified profile/band change check right after Priority 1 & disconnect
    // so changes across sleep/discontinuity/charging/wired are never lost without double-bumping P.
    on_profile_or_band_change(
        &mut state,
        cur_band,
        cur_hash,
        cur_th,
        params,
        &mut bypass_slew,
        &mut bypass_slew_to_th,
    );

    // Priority 1.5: First tick of session (`last_mono_ms.is_none()`)
    if state.last_mono_ms.is_none() {
        if !state.initialized_from_hw {
            state.anchor = None;
            clear_ext_chg_cand(&mut state);
            clear_resync_cand(&mut state);
            if input.hid_sample_arrived && input.hid_ok {
                state.z_true = z_target_for_hw(hw_pct, params);
                state.session_min_hw_pct = hw_pct;
                state.prev_hw_pct = Some(hw_pct);
                state.last_valid_hid_mono_ms = Some(input.mono_ms);
                state.hid_comm_stalled = false;
                state.initialized_from_hw = true;
                state.needs_hw_resync = false;
                state.soh_cycle_min_hw_pct = Some(hw_pct);
                if !input.is_charging && !input.is_wired {
                    let (hr, ht, dp) = compute_remaining_only(
                        &mut state, input, eff_hz, cur_band, cur_th, true, true, params,
                    );
                    finish_tick(&mut state, input, cur_band, cur_hash, cur_th);
                    let out = build_output(
                        &state,
                        cur_band,
                        Some(hr),
                        Some(ht),
                        0.0,
                        params.display_i_min_ma,
                        dp,
                        false,
                        false,
                        false,
                        false,
                        None,
                        false,
                        params,
                    );
                    return (state, out);
                }
            }
            state.h_disp_hours = None;
            state.h_disp_to_th_hours = None;
            finish_tick(&mut state, input, cur_band, cur_hash, cur_th);
            let d_p = state.d_short.max(state.d_long).clamp(0.0, 1.0);
            let out = build_output(
                &state,
                cur_band,
                None,
                None,
                0.0,
                params.display_i_min_ma,
                d_p,
                false,
                false,
                false,
                false,
                None,
                false,
                params,
            );
            return (state, out);
        }

        // Restored state (`initialized_from_hw == true`)
        state.anchor = None;
        state.prev_hw_pct = None;
        clear_ext_chg_cand(&mut state);
        clear_resync_cand(&mut state);
        bypass_slew = true;
        bypass_slew_to_th = true;
        // If unplugged across an app restart, arm the post-unplug relaxation guard
        if (state.prev_is_charging || state.prev_is_wired)
            && !input.is_charging
            && !input.is_wired
        {
            arm_unplug_guard(
                &mut state,
                if input.hid_sample_arrived && input.hid_ok {
                    Some(hw_pct)
                } else {
                    None
                },
                params,
            );
        }
        if input.hid_sample_arrived && input.hid_ok {
            let target = z_target_for_hw(hw_pct, params);
            if (target - state.z_true).abs() >= params.disc_resync_pct_diff {
                state.z_true = target;
            }
            state.session_min_hw_pct = hw_pct;
            state.prev_hw_pct = Some(hw_pct);
            state.last_valid_hid_mono_ms = Some(input.mono_ms);
            state.hid_comm_stalled = false;
        }
        if input.is_charging || input.is_wired {
            state.h_disp_hours = None;
            state.h_disp_to_th_hours = None;
            if input.is_charging {
                state.soh_stable_step_streak = 0;
            }
            state.guard_min_hw_pct = None;
            finish_tick(&mut state, input, cur_band, cur_hash, cur_th);
            let d_p = state.d_short.max(state.d_long).clamp(0.0, 1.0);
            let out = build_output(
                &state,
                cur_band,
                None,
                None,
                0.0,
                params.display_i_min_ma,
                d_p,
                false,
                false,
                false,
                false,
                None,
                false,
                params,
            );
            return (state, out);
        }
        let (hr, ht, dp) = compute_remaining_only(
            &mut state,
            input,
            eff_hz,
            cur_band,
            cur_th,
            bypass_slew,
            bypass_slew_to_th,
            params,
        );
        finish_tick(&mut state, input, cur_band, cur_hash, cur_th);
        let out = build_output(
            &state,
            cur_band,
            Some(hr),
            Some(ht),
            0.0,
            params.display_i_min_ma,
            dp,
            false,
            false,
            false,
            false,
            None,
            false,
            params,
        );
        return (state, out);
    }

    // Priority 3: Not yet initialized from valid HW sample
    if !state.initialized_from_hw {
        state.anchor = None;
        clear_ext_chg_cand(&mut state);
        clear_resync_cand(&mut state);
        if input.hid_sample_arrived && input.hid_ok {
            state.z_true = z_target_for_hw(hw_pct, params);
            state.session_min_hw_pct = hw_pct;
            state.prev_hw_pct = Some(hw_pct);
            state.last_valid_hid_mono_ms = Some(input.mono_ms);
            state.hid_comm_stalled = false;
            state.initialized_from_hw = true;
            state.needs_hw_resync = false;
            state.soh_cycle_min_hw_pct = Some(hw_pct);
            if !input.is_charging && !input.is_wired {
                let (hr, ht, dp) = compute_remaining_only(
                    &mut state, input, eff_hz, cur_band, cur_th, true, true, params,
                );
                finish_tick(&mut state, input, cur_band, cur_hash, cur_th);
                let out = build_output(
                    &state,
                    cur_band,
                    Some(hr),
                    Some(ht),
                    0.0,
                    params.display_i_min_ma,
                    dp,
                    false,
                    false,
                    false,
                    false,
                    None,
                    false,
                    params,
                );
                return (state, out);
            }
        }
        state.h_disp_hours = None;
        state.h_disp_to_th_hours = None;
        finish_tick(&mut state, input, cur_band, cur_hash, cur_th);
        let d_p = state.d_short.max(state.d_long).clamp(0.0, 1.0);
        let out = build_output(
            &state,
            cur_band,
            None,
            None,
            0.0,
            params.display_i_min_ma,
            d_p,
            false,
            false,
            false,
            false,
            None,
            false,
            params,
        );
        return (state, out);
    }

    // Priority 4: Time delta, discontinuity (> discont_sec), and wall-clock jump (> 25s)
    let pm = state.last_mono_ms.unwrap();
    let pe = state.last_epoch_ms.unwrap_or(input.epoch_ms);
    let raw_dt_sec = (input.mono_ms - pm) as f64 / 1000.0;
    let wall_dt_sec = (input.epoch_ms as i64 - pe as i64) as f64 / 1000.0;
    let discont_sec = if params.discontinuity_mono_sec.is_finite()
        && params.discontinuity_mono_sec >= 0.0
    {
        params.discontinuity_mono_sec
    } else {
        20.0
    };

    if raw_dt_sec > discont_sec {
        state.anchor = None;
        state.prev_hw_pct = None;
        state.g_idle_prev_sec = 0.0;
        state.h_disp_hours = None;
        state.h_disp_to_th_hours = None;
        clear_ext_chg_cand(&mut state);
        clear_resync_cand(&mut state);
        state.needs_hw_resync = true;
        if (state.prev_is_charging || state.prev_is_wired)
            && !input.is_charging
            && !input.is_wired
        {
            arm_unplug_guard(
                &mut state,
                if input.hid_sample_arrived && input.hid_ok {
                    Some(hw_pct)
                } else {
                    None
                },
                params,
            );
        } else if !state.prev_is_charging
            && !state.prev_is_wired
            && !input.is_charging
            && !input.is_wired
            && raw_dt_sec.is_finite()
            && raw_dt_sec > 0.0
        {
            // V16 §1-B.5: Advance monotonic sleep elapsed time toward post-unplug relaxation guard
            // without modifying post_unplug_mah or consulting wall_dt_sec.
            state.post_unplug_elapsed_sec =
                (state.post_unplug_elapsed_sec + raw_dt_sec).min(9999.0);
            if !is_in_unplug_guard(&state, params) {
                state.guard_min_hw_pct = None;
            }
        }
        let gap_sec = raw_dt_sec.max(wall_dt_sec.max(0.0));
        if gap_sec >= params.long_away_reset_sec {
            state.d_short = state.d_long;
        }
        if input.hid_sample_arrived && input.hid_ok {
            let target = z_target_for_hw(hw_pct, params);
            if (target - state.z_true).abs() >= params.disc_resync_pct_diff {
                state.z_true = target;
            }
            state.session_min_hw_pct = hw_pct;
            state.prev_hw_pct = Some(hw_pct);
            state.last_valid_hid_mono_ms = Some(input.mono_ms);
            state.hid_comm_stalled = false;
        }
        finish_tick(&mut state, input, cur_band, cur_hash, cur_th);
        let d_p = state.d_short.max(state.d_long).clamp(0.0, 1.0);
        let out = build_output(
            &state,
            cur_band,
            None,
            None,
            0.0,
            params.display_i_min_ma,
            d_p,
            false,
            false,
            false,
            false,
            None,
            false,
            params,
        );
        return (state, out);
    }

    if wall_dt_sec.abs() > params.clock_jump_wall_sec {
        clock_jump_event = true;
    }
    let dt = raw_dt_sec; // Guaranteed > 0.0

    // Priority 5: Charging
    if input.is_charging {
        state.anchor = None;
        state.session_min_hw_pct = 100;
        state.h_disp_hours = None;
        state.h_disp_to_th_hours = None;
        clear_ext_chg_cand(&mut state);
        clear_resync_cand(&mut state);
        state.guard_min_hw_pct = None;
        state.soh_stable_step_streak = 0;
        if input.hid_sample_arrived && input.hid_ok {
            state.z_true = z_target_for_hw(hw_pct, params);
            state.prev_hw_pct = Some(hw_pct);
            state.last_valid_hid_mono_ms = Some(input.mono_ms);
            state.hid_comm_stalled = false;
            state.needs_hw_resync = false;
            if hw_pct >= 95 {
                state.soh_cycle_cum_delta_pct = 0.0;
                state.soh_cycle_min_hw_pct =
                    Some(state.soh_cycle_min_hw_pct.map_or(hw_pct, |p| p.max(hw_pct)));
            }
            if hw_pct == 100 {
                state.consec_anom_count = 0;
                state.consec_same_sign_anom = 0;
                state.last_anom_sign = 0;
                state.consec_normal_count = 0;
                state.confidence = if state.bands[cur_band as usize].update_count >= 1 {
                    Confidence::Locked
                } else {
                    Confidence::Calibrating
                };
            }
        }
        finish_tick(&mut state, input, cur_band, cur_hash, cur_th);
        let d_p = state.d_short.max(state.d_long).clamp(0.0, 1.0);
        let out = build_output(
            &state,
            cur_band,
            None,
            None,
            0.0,
            params.display_i_min_ma,
            d_p,
            false,
            false,
            false,
            clock_jump_event,
            None,
            false,
            params,
        );
        return (state, out);
    }

    // Priority 6: Wired (non-charging) — V16 P1-5: discard candidates & require Fresh 2-sample resync
    if input.is_wired {
        state.anchor = None;
        state.h_disp_hours = None;
        state.h_disp_to_th_hours = None;
        clear_ext_chg_cand(&mut state);
        clear_resync_cand(&mut state);
        state.needs_hw_resync = true;
        state.guard_min_hw_pct = None;
        if input.hid_sample_arrived && input.hid_ok {
            state.session_min_hw_pct = hw_pct;
            state.prev_hw_pct = Some(hw_pct);
            state.last_valid_hid_mono_ms = Some(input.mono_ms);
            state.hid_comm_stalled = false;
        }
        finish_tick(&mut state, input, cur_band, cur_hash, cur_th);
        let d_p = state.d_short.max(state.d_long).clamp(0.0, 1.0);
        let out = build_output(
            &state,
            cur_band,
            None,
            None,
            0.0,
            params.display_i_min_ma,
            d_p,
            false,
            false,
            false,
            clock_jump_event,
            None,
            false,
            params,
        );
        return (state, out);
    }

    // Priority 7: Unplug transition (charging/wired -> wireless discharge)
    if state.prev_is_charging || state.prev_is_wired {
        state.anchor = None;
        clear_ext_chg_cand(&mut state);
        clear_resync_cand(&mut state);
        state.needs_hw_resync = true;
        arm_unplug_guard(
            &mut state,
            if input.hid_sample_arrived && input.hid_ok {
                Some(hw_pct)
            } else {
                None
            },
            params,
        );
        state.h_disp_hours = None;
        state.h_disp_to_th_hours = None;
        if input.hid_sample_arrived && input.hid_ok {
            state.z_true = z_target_for_hw(hw_pct, params);
            state.session_min_hw_pct = hw_pct;
            state.prev_hw_pct = Some(hw_pct);
            state.last_valid_hid_mono_ms = Some(input.mono_ms);
            state.hid_comm_stalled = false;
        } else {
            state.session_min_hw_pct = state.prev_hw_pct.unwrap_or(100);
        }
        finish_tick(&mut state, input, cur_band, cur_hash, cur_th);
        let d_p = state.d_short.max(state.d_long).clamp(0.0, 1.0);
        let out = build_output(
            &state,
            cur_band,
            None,
            None,
            0.0,
            params.display_i_min_ma,
            d_p,
            false,
            false,
            false,
            clock_jump_event,
            None,
            false,
            params,
        );
        return (state, out);
    }

    // ========================================================================
    // Priority 8: Wireless Discharge (Steps 1..5, V16 Two-Plane Split)
    // ========================================================================

    // Step 1: Activity split, Coulomb integration, and load EWMA
    let t_act = (input.active_us as f64 / 1_000_000.0).clamp(0.0, dt);
    let t_idle = (dt - t_act).max(0.0);
    let t_idle_awake = (input.profile.sleep_sec as f64 - state.g_idle_prev_sec).clamp(0.0, t_idle);
    let t_idle_sleep = t_idle - t_idle_awake;
    let gap_before_activity_sec = state.g_idle_prev_sec + t_idle;

    state.post_rest_rem_sec = (state.post_rest_rem_sec - dt).max(0.0);
    if t_act > 0.0 {
        if gap_before_activity_sec >= params.post_rest_trigger_sec {
            state.post_rest_rem_sec = params.post_rest_window_sec;
        }
        state.g_idle_prev_sec = 0.0;
    } else {
        state.g_idle_prev_sec += dt;
    }

    let clk = input.clicks.min(params.max_clicks_per_tick);
    let scr = input.scrolls.min(params.max_scrolls_per_tick);
    let wireless_discharging = !input.is_wired && !input.is_charging && input.is_connected;
    let q_rf_uas = (input.pkt_count as f64 * q_rf(eff_hz) as f64) / 1000.0;
    let q_kin_uas = ((4500 * clk + 1500 * scr) as f64) / 1000.0;
    let delta_q_mah = (t_act * active_base_current_ua(input.profile, eff_hz, wireless_discharging) as f64
        + t_idle_awake * idle_awake_current_ua(input.profile, eff_hz, wireless_discharging) as f64
        + t_idle_sleep * 85.0
        + q_rf_uas
        + q_kin_uas)
        / 3_600_000.0;

    let i_raw_ma = delta_q_mah * 3600.0 / dt;
    let avg_current_ma = i_raw_ma.clamp(params.display_i_min_ma, params.display_i_max_ma);
    state.i_ewma_ma += (1.0 - (-dt / params.tau_i_ewma_sec).exp()) * (i_raw_ma - state.i_ewma_ma);
    state.post_unplug_elapsed_sec = (state.post_unplug_elapsed_sec + dt).min(9999.0);
    state.post_unplug_mah = (state.post_unplug_mah + delta_q_mah).min(9999.0);

    // Step 2: Anchor charge accumulation
    if let Some(a) = &mut state.anchor {
        a.delta_q_mah += delta_q_mah;
    }

    // Step 3: SOC prediction
    let idx = cur_band as usize;
    state.z_true = (state.z_true - (delta_q_mah / state.bands[idx].q_eff_mah) * 100.0)
        .clamp(0.0, 100.0);

    let in_unplug_guard = is_in_unplug_guard(&state, params);
    if !in_unplug_guard {
        state.guard_min_hw_pct = None;
    }

    // Step 4: Hardware Observation -> Step 4-0 ExternalChargeSync -> Step 4-1 DisplayResync -> Step 4-2 Learning Plane
    let mut soh_est_updated = false;
    let mut soh_delta_hw_pct = 0.0f64;

    if input.hid_sample_arrived && !input.hid_ok {
        // Invalid HID observation: break DisplayResync continuity and drop ExternalChargeSync candidate
        clear_resync_cand(&mut state);
        if state.ext_chg_cand_hw_pct.is_some() {
            clear_ext_chg_cand(&mut state);
            ext_chg_event = Some(ExtChgEvent::Drop);
        }
    } else if input.hid_sample_arrived && input.hid_ok {
        let fresh_limit_ms = params
            .hid_fresh_mult
            .saturating_mul(params.hid_poll_interval_ms as u64);

        // Strict mutually exclusive 4-way classification:
        // Branch 1: hid_comm_stalled == true (StallRecovery)
        // Branch 2: !hid_comm_stalled && last_valid_hid_mono_ms.is_none() (InitSync)
        // Branch 3a: !hid_comm_stalled && Some(t) && age_ms <= fresh_limit_ms (Fresh)
        // Branch 3b: !hid_comm_stalled && Some(t) && age_ms > fresh_limit_ms (Stale)
        if state.hid_comm_stalled {
            // Branch 1 (StallRecovery)
            let hot_swap_base = state
                .prev_hw_pct
                .map_or(state.session_min_hw_pct, |p| p.min(state.session_min_hw_pct));
            if params.hot_swap_battery
                && hw_pct >= hot_swap_base.saturating_add(HOT_SWAP_JUMP_MIN_PCT)
            {
                apply_hot_swap_battery_resync(
                    &mut state,
                    hw_pct,
                    cur_band,
                    in_unplug_guard,
                    params,
                    &mut bypass_slew,
                    &mut bypass_slew_to_th,
                );
                display_resync_event = true;
            } else {
                clear_resync_cand(&mut state);
                if state.ext_chg_cand_hw_pct.is_some() {
                    clear_ext_chg_cand(&mut state);
                    ext_chg_event = Some(ExtChgEvent::Drop);
                }
                state.anchor = None;
            }
        } else if let Some(t_hid) = state.last_valid_hid_mono_ms {
            let age_ms = input.mono_ms - t_hid; // guaranteed >= 0 by G0
            if age_ms <= fresh_limit_ms {
                // ============================================================
                // Branch 3a (Fresh): Strict Step 4-0 -> Step 4-1 -> Step 4-2
                // ============================================================
                let dt_hid = (age_ms as f64 / 1000.0).clamp(0.0, discont_sec);
                let mut ext_chg_confirmed_this_tick = false;

                // Step 4-0 (Highest priority): Hot-Swap Battery Resync (if spec enabled)
                // or ExternalChargeSync (+2%, 2-sample confirm, checked_sub <= 30s)
                let base_min = if in_unplug_guard {
                    state.guard_min_hw_pct.unwrap_or(state.session_min_hw_pct)
                } else {
                    state.session_min_hw_pct
                };
                let hot_swap_base = state.prev_hw_pct.map_or(base_min, |p| p.min(base_min));
                let hot_swap_resynced = params.hot_swap_battery
                    && hw_pct >= hot_swap_base.saturating_add(HOT_SWAP_JUMP_MIN_PCT);
                if hot_swap_resynced {
                    apply_hot_swap_battery_resync(
                        &mut state,
                        hw_pct,
                        cur_band,
                        in_unplug_guard,
                        params,
                        &mut bypass_slew,
                        &mut bypass_slew_to_th,
                    );
                    display_resync_event = true;
                } else {
                    let is_upward = hw_pct >= base_min.saturating_add(2);

                    if let (Some(cand_hw), Some(cand_base), Some(cand_mono)) = (
                        state.ext_chg_cand_hw_pct,
                        state.ext_chg_cand_base_hw_pct,
                        state.ext_chg_cand_mono_ms,
                    ) {
                        let within_window = input
                            .mono_ms
                            .checked_sub(cand_mono)
                            .is_some_and(|d| d <= EXT_CHG_CAND_EXPIRY_MS);
                        if within_window
                            && hw_pct >= cand_hw
                            && hw_pct >= cand_base.saturating_add(2)
                            && is_upward
                        {
                            apply_external_charge_sync(
                                &mut state,
                                hw_pct,
                                cur_band,
                                params,
                                &mut bypass_slew,
                                &mut bypass_slew_to_th,
                            );
                            ext_chg_event = Some(ExtChgEvent::Confirmed);
                            ext_chg_confirmed_this_tick = true;
                        } else {
                            clear_ext_chg_cand(&mut state);
                            ext_chg_event = Some(ExtChgEvent::Drop);
                        }
                    } else if is_upward {
                        state.ext_chg_cand_hw_pct = Some(hw_pct);
                        state.ext_chg_cand_base_hw_pct = Some(base_min);
                        state.ext_chg_cand_mono_ms = Some(input.mono_ms);
                        ext_chg_event = Some(ExtChgEvent::Cand);
                    }
                }

                // Step 4-1 (Next priority, skipped if HotSwapResync or ExternalChargeSync confirmed on this tick): DisplayResync
                if !hot_swap_resynced && !ext_chg_confirmed_this_tick {
                    let z_tgt = z_target_for_hw(hw_pct, params);
                    let err = z_tgt - state.z_true;

                    if state.needs_hw_resync {
                        match (state.resync_cand_hw_pct, state.resync_cand_mono_ms) {
                            (Some(cand), Some(cand_mono))
                                if input
                                    .mono_ms
                                    .checked_sub(cand_mono)
                                    .is_some_and(|d| d <= RESYNC_CAND_EXPIRY_MS) =>
                            {
                                if hw_pct.abs_diff(cand) <= 2 {
                                    state.z_true = z_tgt;
                                    state.needs_hw_resync = false;
                                    clear_resync_cand(&mut state);
                                    bypass_slew = true;
                                    bypass_slew_to_th = true;
                                    display_resync_event = true;
                                } else {
                                    // Mismatch (e.g. 1%->100%, 50%->60%): replace candidate with current hw_pct
                                    state.resync_cand_hw_pct = Some(hw_pct);
                                    state.resync_cand_mono_ms = Some(input.mono_ms);
                                }
                            }
                            _ => {
                                state.resync_cand_hw_pct = Some(hw_pct);
                                state.resync_cand_mono_ms = Some(input.mono_ms);
                            }
                        }
                    } else {
                        let low_rebound = hw_pct <= 10 && err > 0.0;
                        if err.abs() > 4.5 && !low_rebound {
                            state.needs_hw_resync = true;
                            state.resync_cand_hw_pct = Some(hw_pct);
                            state.resync_cand_mono_ms = Some(input.mono_ms);
                        } else if err.abs() > 1.5 && !low_rebound {
                            if !(hw_pct == 100 && state.z_true >= 98.0) {
                                let alpha = 1.0 - (-dt_hid / TAU_Z_DISPLAY_FAST_SEC).exp();
                                state.z_true = (state.z_true + alpha * err).clamp(0.0, 100.0);
                            }
                        }
                    }

                    // Step 4-2 (Learning Plane): Guarded vs Normal Case A/B/C + Independent SOH Estimator
                    if in_unplug_guard {
                        state.anchor = None;
                        // Step ③ of guard_min_hw_pct lifecycle: update minimum strictly AFTER candidate evaluation
                        state.guard_min_hw_pct = Some(
                            state.guard_min_hw_pct.map_or(hw_pct, |m| m.min(hw_pct)),
                        );
                    } else {
                        // SOH cycle baseline Step A (outside unplug guard, every valid Fresh HID)
                        match state.soh_cycle_min_hw_pct {
                            None => state.soh_cycle_min_hw_pct = Some(hw_pct),
                            Some(prev_min) if hw_pct >= 95 && hw_pct > prev_min => {
                                state.soh_cycle_cum_delta_pct = 0.0;
                                state.soh_cycle_min_hw_pct = Some(hw_pct);
                            }
                            Some(prev_min) if hw_pct < 95 && hw_pct > prev_min.saturating_add(3) => {
                                state.soh_cycle_min_hw_pct = Some(hw_pct);
                            }
                            _ => {}
                        }

                        let mut anchor_mutated_this_tick = false;
                        let mut edge_delta_hw_pct: u32 = 0;

                        let is_exact_minus_one = state
                            .prev_hw_pct
                            .is_some_and(|p| p.checked_sub(1) == Some(hw_pct));

                        if is_exact_minus_one && hw_pct < state.session_min_hw_pct {
                            // Case A: Exact -1 running-minimum edge
                            edge_event = true;
                            state.session_min_hw_pct = hw_pct;
                            let z_anc_cur =
                                true_soc(edge_boundary(hw_pct, params.quant_mode), params);
                            state.z_true = z_anc_cur;

                            if hw_pct > params.mid_band_hi_pct || hw_pct < params.mid_band_lo_pct {
                                state.anchor = None;
                                anchor_mutated_this_tick = true;
                            } else if state.anchor.is_none()
                                || state.anchor.unwrap().band_key != cur_band
                            {
                                state.anchor = Some(EdgeAnchor {
                                    hw_pct,
                                    z_anchor_true: z_anc_cur,
                                    i_ewma_ma: state.i_ewma_ma,
                                    band_key: cur_band,
                                    delta_q_mah: 0.0,
                                });
                                anchor_mutated_this_tick = true;
                            } else {
                                let a = state.anchor.unwrap();
                                let delta_z_anc = a.z_anchor_true - z_anc_cur;
                                if delta_z_anc >= params.min_edge_delta_z {
                                    let q_meas = a.delta_q_mah / (delta_z_anc / 100.0);
                                    edge_delta_hw_pct = a.hw_pct.saturating_sub(hw_pct) as u32;
                                    if a.delta_q_mah.is_finite()
                                        && a.delta_q_mah > 0.0
                                        && q_meas.is_finite()
                                        && (state.i_ewma_ma - a.i_ewma_ma).abs()
                                            <= params.max_edge_load_diff_ma
                                        && params.flags.enable_kalman_q_eff
                                    {
                                        kalman_judged = true;
                                        let band_q_before = state.bands[idx].q_eff_mah;
                                        let p_minus = (state.bands[idx].p_var + params.q_proc_var)
                                            .min(params.p_var_max);
                                        let r_meas = (params.r_meas_edge_num / delta_z_anc).powi(2)
                                            + (params.r_meas_model_frac
                                                * state.bands[idx].q_eff_mah)
                                                .powi(2);
                                        let e = q_meas - state.bands[idx].q_eff_mah;
                                        let r = e / (p_minus + r_meas).sqrt();

                                        if r.abs() <= params.normal_r_thresh {
                                            state.consec_anom_count = 0;
                                            state.consec_same_sign_anom = 0;
                                            state.last_anom_sign = 0;
                                            state.consec_normal_count =
                                                state.consec_normal_count.saturating_add(1);
                                            if state.confidence == Confidence::Low
                                                && state.consec_normal_count
                                                    >= params.normal_consec_recover
                                            {
                                                state.confidence =
                                                    if state.bands[idx].update_count >= 1 {
                                                        Confidence::Locked
                                                    } else {
                                                        Confidence::Calibrating
                                                    };
                                            }
                                        } else if r.abs() > params.anom_r_thresh {
                                            state.consec_normal_count = 0;
                                            state.consec_anom_count =
                                                state.consec_anom_count.saturating_add(1);
                                            let s: i8 = if e >= 0.0 { 1 } else { -1 };
                                            if s == state.last_anom_sign {
                                                state.consec_same_sign_anom =
                                                    state.consec_same_sign_anom.saturating_add(1);
                                            } else {
                                                state.consec_same_sign_anom = 1;
                                                state.last_anom_sign = s;
                                            }
                                            if state.consec_anom_count >= params.anom_consec_trip {
                                                state.confidence = Confidence::Low;
                                            }
                                        } else {
                                            state.consec_anom_count = 0;
                                            state.consec_same_sign_anom = 0;
                                            state.last_anom_sign = 0;
                                            state.consec_normal_count = 0;
                                        }

                                        let gain_mult = if state.confidence == Confidence::Low {
                                            if state.consec_same_sign_anom
                                                >= params.same_sign_slow_trip
                                            {
                                                Some(params.slow_gain_scale)
                                            } else {
                                                None
                                            }
                                        } else if r.abs() > params.anom_r_thresh {
                                            None
                                        } else {
                                            Some(1.0)
                                        };

                                        if let Some(gm) = gain_mult {
                                            let k = (p_minus / (p_minus + r_meas))
                                                .clamp(params.k_min, params.k_max);
                                            let w_h = (params.huber_delta_mah / e.abs().max(1e-9))
                                                .min(1.0);
                                            let k_use = k * w_h * gm;
                                            let q_cand = state.bands[idx].q_eff_mah + k_use * e;
                                            state.bands[idx].q_eff_mah = q_cand
                                                .clamp(params.q_eff_min_mah, params.q_eff_max_mah);
                                            state.bands[idx].p_var =
                                                if q_cand <= params.q_eff_min_mah
                                                    || q_cand >= params.q_eff_max_mah
                                                {
                                                    p_minus
                                                } else {
                                                    ((1.0 - k_use).powi(2) * p_minus
                                                        + k_use.powi(2) * r_meas)
                                                        .clamp(params.p_var_min, params.p_var_max)
                                                };
                                            state.bands[idx].update_count += 1;
                                            kalman_updated = true;
                                            if state.confidence == Confidence::Calibrating
                                                && state.bands[idx].update_count >= 1
                                            {
                                                state.confidence = Confidence::Locked;
                                            }
                                        }

                                        // V16 Independent SOH Estimator step (strictly inside kalman_judged == true)
                                        soh_est_updated = soh_estimator_step(
                                            &mut state,
                                            eff_hz,
                                            input.profile.hyper,
                                            input.profile.fps20k,
                                            hw_pct,
                                            edge_delta_hw_pct,
                                            q_meas,
                                            delta_z_anc,
                                            band_q_before,
                                            kalman_updated,
                                            params,
                                        );
                                    }
                                    // Intentionally advance anchor even if Kalman was skipped
                                    state.anchor = Some(EdgeAnchor {
                                        hw_pct,
                                        z_anchor_true: z_anc_cur,
                                        i_ewma_ma: state.i_ewma_ma,
                                        band_key: cur_band,
                                        delta_q_mah: 0.0,
                                    });
                                    anchor_mutated_this_tick = true;
                                }
                            }
                        } else if hw_pct < state.session_min_hw_pct {
                            // Case B: Multi-step drop (-2 or more) -> invalidate anchor & interval obs
                            state.session_min_hw_pct = hw_pct;
                            state.anchor = None;
                            anchor_mutated_this_tick = true;
                            apply_interval_obs(&mut state, hw_pct, dt_hid, params);
                        } else {
                            // Case C: Non-new-minimum valid HID -> interval obs
                            apply_interval_obs(&mut state, hw_pct, dt_hid, params);
                        }

                        // SOH cycle baseline Step B (3-way exhaustive partition)
                        let prev_min = state.soh_cycle_min_hw_pct.unwrap_or(hw_pct);
                        if kalman_judged {
                            soh_delta_hw_pct = prev_min
                                .saturating_sub(hw_pct)
                                .min(edge_delta_hw_pct.min(100) as u8)
                                as f64;
                            state.soh_cycle_min_hw_pct = Some(prev_min.min(hw_pct));
                        } else if state.anchor.is_none() || anchor_mutated_this_tick {
                            soh_delta_hw_pct = 0.0;
                            state.soh_cycle_min_hw_pct = Some(prev_min.min(hw_pct));
                        } else {
                            soh_delta_hw_pct = 0.0;
                        }
                    }
                }
            } else {
                // Branch 3b (Stale: fresh_limit_ms < age_ms <= hid_comm_timeout_ms):
                // Break DisplayResync continuity; retain ExternalChargeSync candidate iff checked_sub <= 30s
                let hot_swap_base = state
                    .prev_hw_pct
                    .map_or(state.session_min_hw_pct, |p| p.min(state.session_min_hw_pct));
                if params.hot_swap_battery
                    && hw_pct >= hot_swap_base.saturating_add(HOT_SWAP_JUMP_MIN_PCT)
                {
                    apply_hot_swap_battery_resync(
                        &mut state,
                        hw_pct,
                        cur_band,
                        in_unplug_guard,
                        params,
                        &mut bypass_slew,
                        &mut bypass_slew_to_th,
                    );
                    display_resync_event = true;
                } else {
                    clear_resync_cand(&mut state);
                    if let Some(cand_mono) = state.ext_chg_cand_mono_ms {
                        let within_window = input
                            .mono_ms
                            .checked_sub(cand_mono)
                            .is_some_and(|d| d <= EXT_CHG_CAND_EXPIRY_MS);
                        if !within_window {
                            clear_ext_chg_cand(&mut state);
                            ext_chg_event = Some(ExtChgEvent::Drop);
                        }
                    }
                    state.anchor = None;
                    if !in_unplug_guard {
                        state.session_min_hw_pct = state.session_min_hw_pct.min(hw_pct);
                    }
                }
            }
        } else {
            // Branch 2 (InitSync: !hid_comm_stalled && last_valid_hid_mono_ms.is_none())
            let hot_swap_base = state
                .prev_hw_pct
                .map_or(state.session_min_hw_pct, |p| p.min(state.session_min_hw_pct));
            if params.hot_swap_battery
                && hw_pct >= hot_swap_base.saturating_add(HOT_SWAP_JUMP_MIN_PCT)
            {
                apply_hot_swap_battery_resync(
                    &mut state,
                    hw_pct,
                    cur_band,
                    in_unplug_guard,
                    params,
                    &mut bypass_slew,
                    &mut bypass_slew_to_th,
                );
                display_resync_event = true;
            } else {
                clear_resync_cand(&mut state);
                if state.ext_chg_cand_hw_pct.is_some() {
                    clear_ext_chg_cand(&mut state);
                    ext_chg_event = Some(ExtChgEvent::Drop);
                }
                state.anchor = None;
            }
        }

        // Common tail for all valid HID observations (also clears hid_comm_stalled on recovery)
        state.prev_hw_pct = Some(hw_pct);
        state.last_valid_hid_mono_ms = Some(input.mono_ms);
        state.hid_comm_stalled = false;
    }

    // Step 4.5: Update displayed SOH inside bms_step right after independent SOH estimator
    apply_soh_update(&mut state, soh_est_updated, soh_delta_hw_pct, params);

    // Step 5: Per-band rho, sleep fraction, duty cycle & remaining hours
    if gap_before_activity_sec >= params.long_away_reset_sec && t_act > 0.0 {
        state.d_short = state.d_long;
    }
    let rho_min_safe = if params.rho_min.is_finite() {
        params.rho_min.clamp(0.0, 1.0)
    } else {
        0.02
    };
    let min_act_sec = if params.rho_min_active_sec.is_finite() && params.rho_min_active_sec > 0.0 {
        params.rho_min_active_sec
    } else {
        0.05
    };
    let tau_rho_safe = if params.tau_rho_sec.is_finite() && params.tau_rho_sec > 0.0 {
        params.tau_rho_sec
    } else {
        600.0
    };
    if t_act >= min_act_sec {
        let alpha_a = 1.0 - (-t_act / tau_rho_safe).exp();
        let rho_obs = (input.pkt_count as f64 / (t_act * eff_hz as f64)).clamp(rho_min_safe, 1.0);
        state.bands[idx].rho = (state.bands[idx].rho + alpha_a * (rho_obs - state.bands[idx].rho))
            .clamp(rho_min_safe, 1.0);
        let i_kin_obs = q_kin_uas / (t_act * 1000.0);
        state.i_kin_ewma_ma += alpha_a * (i_kin_obs - state.i_kin_ewma_ma);
    }
    if t_idle > 0.0 && gap_before_activity_sec <= params.away_pause_sec {
        let f_obs = t_idle_sleep / t_idle;
        let alpha_f = 1.0 - (-t_idle / params.tau_f_sleep_sec).exp();
        state.f_sleep = (state.f_sleep + alpha_f * (f_obs - state.f_sleep))
            .clamp(0.0, params.f_sleep_max);
    }
    if gap_before_activity_sec <= params.away_pause_sec {
        let a_t = (t_act / dt).clamp(0.0, 1.0);
        state.d_short += (1.0 - (-dt / params.tau_d_short_sec).exp()) * (a_t - state.d_short);
        state.d_long += (1.0 - (-dt / params.tau_d_long_sec).exp()) * (a_t - state.d_long);
    }

    let d_pred = state.d_short.max(state.d_long).clamp(0.0, 1.0);
    let i_active_pred = active_base_current_ua(input.profile, eff_hz, wireless_discharging) as f64
        / 1000.0
        + (eff_hz as f64 * q_rf(eff_hz) as f64 / 1_000_000.0) * state.bands[idx].rho
        + state.i_kin_ewma_ma;
    let i_idle_pred = ((1.0 - state.f_sleep)
        * idle_awake_current_ua(input.profile, eff_hz, wireless_discharging) as f64
        + state.f_sleep * 85.0)
        / 1000.0;
    let i_mixed_pred = d_pred * i_active_pred + (1.0 - d_pred) * i_idle_pred;
    let q_eff = state.bands[idx].q_eff_mah;
    let target_th = true_soc(edge_boundary(cur_th, params.quant_mode), params);
    let denom = i_mixed_pred.max(params.display_i_min_ma);
    let h_raw = (q_eff * (state.z_true - params.z_cut_true_soc).max(0.0) / 100.0) / denom;
    let h_to_th = (q_eff * (state.z_true - target_th).max(0.0) / 100.0) / denom;

    state.h_disp_hours = Some(if bypass_slew || state.h_disp_hours.is_none() {
        h_raw
    } else {
        let p = state.h_disp_hours.unwrap();
        let lim = (params.slew_rel_per_min * p).max(params.slew_min_h_per_min) * (dt / 60.0);
        p + (h_raw - p).clamp(-lim, lim)
    });
    state.h_disp_to_th_hours = Some(if bypass_slew_to_th || state.h_disp_to_th_hours.is_none() {
        h_to_th
    } else {
        let p = state.h_disp_to_th_hours.unwrap();
        let lim = (params.slew_rel_per_min * p).max(params.slew_min_h_per_min) * (dt / 60.0);
        p + (h_to_th - p).clamp(-lim, lim)
    });

    finish_tick(&mut state, input, cur_band, cur_hash, cur_th);
    let out = build_output(
        &state,
        cur_band,
        Some(h_raw),
        Some(h_to_th),
        i_raw_ma,
        avg_current_ma,
        d_pred,
        edge_event,
        kalman_updated,
        kalman_judged,
        clock_jump_event,
        ext_chg_event,
        display_resync_event,
        params,
    );
    (state, out)
}

/// Calculates the real-time confidence score (`0.0..=99.0%`) from `BmsState`
/// and `BmsParams` (AI #1 & AI #2 agreed multiplicative model with pre-NaN check
/// and `params`-linked HID freshness grace window).
pub fn calculate_confidence_score_pct(
    state: &BmsState,
    cur_band: BandKey,
    mono_ms: u64,
    params: &BmsParams,
) -> f64 {
    let band = &state.bands[cur_band as usize];
    let p_raw = band.p_var;
    let q_raw = band.q_eff_mah;
    let d_short = state.d_short;
    let d_long = state.d_long;

    // Pre-check finiteness before `.max()` because `f64::max` swallows NaN
    if !p_raw.is_finite()
        || !q_raw.is_finite()
        || !d_short.is_finite()
        || !d_long.is_finite()
        || !state.post_unplug_elapsed_sec.is_finite()
        || !state.post_unplug_mah.is_finite()
    {
        return 50.0;
    }

    let p = p_raw.max(0.0);
    let q = q_raw.max(1.0);
    let s_q = 1.0 / (1.0 + (p / (q * q)) / 0.04);

    let delta_d = (d_short - d_long).abs();
    let s_d = (-0.5 * (delta_d / 0.15).powi(2)).exp();

    let s_conf = match state.confidence {
        Confidence::Calibrating | Confidence::Locked => 1.0,
        Confidence::Low => 0.85,
    };

    let in_unplug_guard = state.post_unplug_elapsed_sec < params.post_unplug_min_sec
        || (params.post_unplug_min_mah > 0.0 && state.post_unplug_mah < params.post_unplug_min_mah);
    let s_guard = if in_unplug_guard { 0.90 } else { 1.0 };

    let fresh_window_sec =
        (params.hid_fresh_mult * params.hid_poll_interval_ms as u64) as f64 / 1000.0;
    let hid_age_sec = state
        .last_valid_hid_mono_ms
        .map(|t| mono_ms.saturating_sub(t) as f64 / 1000.0)
        .unwrap_or(999.0);
    let excess_sec = (hid_age_sec - fresh_window_sec).max(0.0);
    let s_hid = (-excess_sec / 30.0).exp().max(0.25);

    let score = 100.0 * s_q * s_d * s_conf * s_guard * s_hid;
    if score.is_finite() {
        score.clamp(0.0, 99.0)
    } else {
        50.0
    }
}

// ============================================================================
// Unit Tests (Phase 1 Invariants & Edge Cases)
// ============================================================================

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_input(mono_ms: u64, hw_pct: u8, hid_arrived: bool) -> BmsInput {
        BmsInput {
            mono_ms,
            epoch_ms: 1_700_000_000_000 + mono_ms,
            hid_sample_arrived: hid_arrived,
            hid_ok: hid_arrived,
            hw_pct,
            is_charging: false,
            is_wired: false,
            is_connected: true,
            pkt_count: 500,
            l1_counts: 100,
            clicks: 0,
            scrolls: 0,
            active_us: 500_000,
            obs_hz: 1000,
            profile: ProfileSnapshot::default(),
        }
    }

    #[test]
    fn profile_hash_excludes_notify_threshold_and_active_dpi() {
        let mut p1 = ProfileSnapshot::default();
        assert_eq!(p1.active_dpi, 1600);
        let mut p2 = p1;
        p2.notify_threshold_pct = 35;
        p2.active_dpi = 3200;
        assert_eq!(profile_hash(p1), profile_hash(p2));
        p1.cfg_hz = 4000;
        assert_ne!(profile_hash(p1), profile_hash(p2));
    }

    #[test]
    fn priority1_duplicate_timestamp_discards_and_recovers() {
        let params = BmsParams::default();
        let prof = ProfileSnapshot::default();
        let s0 = BmsState::new(prof, &params);
        let (s1, o1) = bms_step(&s0, &mk_input(1000, 80, true), &params);
        assert!(s1.initialized_from_hw);
        assert!(o1.raw_remaining_hours.is_some());

        // Duplicate timestamp -> discarded, state unchanged
        let (s_dup, o_dup) = bms_step(&s1, &mk_input(1000, 79, true), &params);
        assert_eq!(s_dup.last_mono_ms, Some(1000));
        assert_eq!(s_dup.prev_hw_pct, Some(80));
        assert!(o_dup.raw_remaining_hours.is_none());

        // Monotonic increase -> recovers cleanly
        let (s2, o2) = bms_step(&s_dup, &mk_input(2000, 80, true), &params);
        assert_eq!(s2.last_mono_ms, Some(2000));
        assert!(o2.raw_remaining_hours.is_some());
    }

    #[test]
    fn unplug_guard_suppresses_snap_and_interval_pull() {
        let mut params = BmsParams::default();
        params.post_unplug_min_sec = 10.0;
        let prof = ProfileSnapshot::default();
        let mut s = BmsState::new(prof, &params);

        // Init while charging at 100%
        let mut inp = mk_input(1000, 100, true);
        inp.is_charging = true;
        inp.is_wired = true;
        (s, _) = bms_step(&s, &inp, &params);
        assert_eq!(s.prev_is_charging, true);

        // Unplug at t=2000ms
        let (s_unplug, _) = bms_step(&s, &mk_input(2000, 100, true), &params);
        s = s_unplug;
        assert_eq!(s.post_unplug_elapsed_sec, 0.0);

        // During guard (t=4000ms): hw_pct drops 100->99 due to surface relaxation
        let z_before = s.z_true;
        let (s_guard, o_guard) = bms_step(&s, &mk_input(4000, 99, true), &params);
        assert!(!o_guard.edge_event, "edge snap must be suppressed in guard");
        assert_eq!(s_guard.session_min_hw_pct, 100);
        assert!(s_guard.anchor.is_none());
        // z_true should only drop by tiny coulomb delta, not snapped to edge_boundary(99)
        assert!((z_before - s_guard.z_true).abs() < 0.05);
        assert_eq!(s_guard.prev_hw_pct, Some(99));
    }

    #[test]
    fn case_a_kalman_joseph_and_saturation_hold() {
        let mut params = BmsParams::default();
        params.post_unplug_min_sec = 0.0;
        let mut prof = ProfileSnapshot::default();
        prof.cfg_hz = 8000;
        let mut s = BmsState::new(prof, &params);
        let mk_8k = |mono_ms: u64, hw_pct: u8| {
            let mut inp = mk_input(mono_ms, hw_pct, true);
            inp.profile = prof;
            inp.obs_hz = 8000;
            inp.active_us = 2_000_000; // 100% active over 2s tick
            inp.pkt_count = 16_000;
            inp
        };
        // Init at 80% and warm up i_ewma_ma to steady 8K load (~26.5mA)
        (s, _) = bms_step(&s, &mk_8k(1000, 80), &params);
        let mut t = 1000u64;
        for _ in 0..90 {
            t += 2000;
            (s, _) = bms_step(&s, &mk_8k(t, 80), &params);
        }
        // Drop to 79% -> sets first anchor at steady load
        t += 2000;
        let (s1, o1) = bms_step(&s, &mk_8k(t, 79), &params);
        assert!(o1.edge_event);
        assert!(s1.anchor.is_some());
        s = s1;

        // Simulate realistic 8K discharge (~25.7 mA -> ~420s per 1% True SOC) down to 70% (first edge with delta_z >= 5.0%)
        let idx = BandKey::HighHzStd as usize;
        for pct in (70..=78).rev() {
            for _ in 0..140 {
                t += 2000;
                (s, _) = bms_step(&s, &mk_8k(t, pct + 1), &params);
            }
            t += 2000;
            if pct == 70 {
                // Capture pre-update state for exact Joseph-form p_var & saturation-hold checks
                let p_before = s.bands[idx].p_var;
                let q_before = s.bands[idx].q_eff_mah;
                let anchor_before = s.anchor.unwrap();

                // Saturation hold at upper bound (q_eff_max_mah)
                let mut s_hi = s.clone();
                s_hi.bands[idx].q_eff_mah = params.q_eff_max_mah - 0.5;
                s_hi.bands[idx].p_var = 1000.0;
                s_hi.anchor.as_mut().unwrap().delta_q_mah = 25.0;
                let (s_hi_after, o_hi) = bms_step(&s_hi, &mk_8k(t, pct), &params);
                assert!(o_hi.kalman_updated);
                assert_eq!(s_hi_after.bands[idx].q_eff_mah, params.q_eff_max_mah);
                assert!(
                    (s_hi_after.bands[idx].p_var - (1000.0 + params.q_proc_var)).abs() < 1e-12,
                    "p_var must hold at p_minus on upper q_eff saturation"
                );

                // Saturation hold at lower bound (q_eff_min_mah)
                let mut s_lo = s.clone();
                s_lo.bands[idx].q_eff_mah = params.q_eff_min_mah + 0.5;
                s_lo.bands[idx].p_var = 1000.0;
                s_lo.anchor.as_mut().unwrap().delta_q_mah = 6.0;
                let (s_lo_after, o_lo) = bms_step(&s_lo, &mk_8k(t, pct), &params);
                assert!(o_lo.kalman_updated);
                assert_eq!(s_lo_after.bands[idx].q_eff_mah, params.q_eff_min_mah);
                assert!(
                    (s_lo_after.bands[idx].p_var - (1000.0 + params.q_proc_var)).abs() < 1e-12,
                    "p_var must hold at p_minus on lower q_eff saturation"
                );

                // Exact Joseph-form p_var verification on the nominal 74% edge (v2.26 2-component RF)
                let q_rf_uas = (16_000.0 * q_rf(8000) as f64) / 1000.0;
                let dq_tick = (2.0 * active_base_current_ua(prof, 8000, true) as f64 + q_rf_uas)
                    / 3_600_000.0;
                let total_dq = anchor_before.delta_q_mah + dq_tick;
                let z_anc_cur = true_soc(edge_boundary(pct, params.quant_mode), &params);
                let delta_z_anc = anchor_before.z_anchor_true - z_anc_cur;
                let q_meas = total_dq / (delta_z_anc / 100.0);
                let p_minus = (p_before + params.q_proc_var).min(params.p_var_max);
                let r_meas = (params.r_meas_edge_num / delta_z_anc).powi(2)
                    + (params.r_meas_model_frac * q_before).powi(2);
                let e = q_meas - q_before;
                let k = (p_minus / (p_minus + r_meas)).clamp(params.k_min, params.k_max);
                let w_h = (params.huber_delta_mah / e.abs().max(1e-9)).min(1.0);
                let k_use = k * w_h;
                let expected_p = ((1.0 - k_use).powi(2) * p_minus + k_use.powi(2) * r_meas)
                    .clamp(params.p_var_min, params.p_var_max);

                let (sn, on) = bms_step(&s, &mk_8k(t, pct), &params);
                s = sn;
                assert!(on.edge_event);
                assert!(on.kalman_judged);
                assert!(on.kalman_updated);
                assert_eq!(s.bands[idx].update_count, 1);
                assert_eq!(s.confidence, Confidence::Locked);
                assert!(
                    (s.bands[idx].p_var - expected_p).abs() < 1e-9,
                    "Joseph-form p_var mismatch: got {}, expected {}",
                    s.bands[idx].p_var,
                    expected_p
                );
            } else {
                let (sn, _) = bms_step(&s, &mk_8k(t, pct), &params);
                s = sn;
            }
        }
    }

    #[test]
    fn sanitize_restored_state_fixes_corrupt_values() {
        let params = BmsParams::default();
        let prof = ProfileSnapshot::default();
        let mut s = BmsState::new(prof, &params);
        s.z_true = f64::NAN;
        s.bands[0].key = BandKey::HighHzComp; // corrupted index
        s.bands[0].q_eff_mah = f64::INFINITY;
        s.bands[0].update_count = 0;
        s.confidence = Confidence::Locked;
        s.last_anom_sign = 42;
        s.session_min_hw_pct = 250;

        let clean = sanitize_restored_state(s, prof, &params);
        assert_eq!(clean.z_true, 50.0);
        assert_eq!(clean.bands[0].key, BandKey::LowHzStd);
        assert_eq!(clean.bands[0].q_eff_mah, params.q_eff_init_mah);
        assert_eq!(clean.confidence, Confidence::Calibrating);
        assert_eq!(clean.last_anom_sign, 0);
        assert_eq!(clean.session_min_hw_pct, 100);

        // Schema version != 2 && != 3 triggers full reset to BmsState::new (v3)
        let mut old_schema = BmsState::new(prof, &params);
        old_schema.state_schema_version = 1;
        old_schema.initialized_from_hw = true;
        old_schema.z_true = 77.0;
        old_schema.bands[0].update_count = 5;
        let reset = sanitize_restored_state(old_schema, prof, &params);
        assert_eq!(reset.state_schema_version, STATE_SCHEMA_VERSION);
        assert!(!reset.initialized_from_hw);
        assert_eq!(reset.z_true, 50.0);
        assert_eq!(reset.bands[0].update_count, 0);

        // AI #3: preserve prev_is_charging / prev_is_wired across restart and arm guard in P1.5
        let mut persisted = BmsState::new(prof, &params);
        persisted.initialized_from_hw = true;
        persisted.prev_is_charging = true;
        persisted.prev_is_wired = true;
        persisted.last_mono_ms = Some(50_000);
        persisted.post_unplug_elapsed_sec = 9999.0;
        persisted.post_unplug_mah = 9999.0;
        let restored = sanitize_restored_state(persisted, prof, &params);
        assert!(restored.prev_is_charging);
        assert!(restored.prev_is_wired);
        assert!(restored.last_mono_ms.is_none());

        // First wireless tick after restart -> Priority 1.5 arms post-unplug guard
        let (after_restart, out_restart) = bms_step(&restored, &mk_input(1000, 99, true), &params);
        assert_eq!(after_restart.post_unplug_elapsed_sec, 0.0);
        assert_eq!(after_restart.post_unplug_mah, 0.0);
        assert_eq!(after_restart.post_rest_rem_sec, params.post_rest_window_sec);
        assert!(out_restart.raw_remaining_hours.is_some());
    }

    #[test]
    fn unplug_across_disconnect_and_profile_change_on_reconnect() {
        let mut params = BmsParams::default();
        params.post_unplug_min_sec = 60.0;
        let prof = ProfileSnapshot::default();
        let mut s = BmsState::new(prof, &params);

        // Connected & charging on 1K
        let mut inp_chg = mk_input(1000, 100, true);
        inp_chg.is_charging = true;
        inp_chg.is_wired = true;
        (s, _) = bms_step(&s, &inp_chg, &params);
        assert!(s.prev_is_charging);
        assert!(s.prev_is_wired);
        let orig_hash = s.prev_profile_hash;
        let orig_th = s.prev_notify_threshold_pct;
        let p_before_disc = s.bands[BandKey::LowHzStd as usize].p_var;

        // User unplugs USB -> 10 seconds of disconnected ticks (with default/false input)
        for sec in 2..=11u64 {
            let mut inp_disc = mk_input(sec * 1000, 0, false);
            inp_disc.is_connected = false;
            inp_disc.is_charging = false;
            inp_disc.is_wired = false;
            inp_disc.profile.cfg_hz = 8000;
            inp_disc.profile.notify_threshold_pct = 30;
            inp_disc.obs_hz = 8000;
            (s, _) = bms_step(&s, &inp_disc, &params);
            // Disconnected ticks must preserve last-connected fields without bumping p_var
            assert!(s.prev_is_charging);
            assert!(s.prev_is_wired);
            assert_eq!(s.prev_band_key, BandKey::LowHzStd);
            assert_eq!(s.prev_profile_hash, orig_hash);
            assert_eq!(s.prev_notify_threshold_pct, orig_th);
            assert_eq!(s.bands[BandKey::LowHzStd as usize].p_var, p_before_disc);
            assert!(!s.bands[BandKey::HighHzStd as usize].initialized);
        }

        // Wireless reconnect on 8K -> triggers Priority 7 (post-unplug guard) AND band switch!
        let mut inp_reconn = mk_input(12_000, 100, true);
        inp_reconn.profile.cfg_hz = 8000;
        inp_reconn.obs_hz = 8000;
        (s, _) = bms_step(&s, &inp_reconn, &params);
        assert_eq!(s.post_unplug_elapsed_sec, 0.0, "post-unplug guard must arm after disconnect!");
        assert_eq!(s.prev_band_key, BandKey::HighHzStd);
        assert!(s.bands[BandKey::HighHzStd as usize].initialized);
    }

    #[test]
    fn priority4_discontinuity_wall_clock_jump_and_unplug_across_gap() {
        let params = BmsParams::default();
        let prof = ProfileSnapshot::default();
        let mut s = BmsState::new(prof, &params);
        (s, _) = bms_step(&s, &mk_input(1000, 80, true), &params);

        // 1. Discontinuity (> 20s): clears anchor/g_idle_prev_sec, resyncs z_true when diff >= 1.5%
        s.anchor = Some(EdgeAnchor {
            hw_pct: 79,
            z_anchor_true: 82.7,
            i_ewma_ma: 4.0,
            band_key: BandKey::LowHzStd,
            delta_q_mah: 2.0,
        });
        s.g_idle_prev_sec = 12.0;
        let (s_disc, o_disc) = bms_step(&s, &mk_input(30_000, 70, true), &params);
        assert!(s_disc.anchor.is_none());
        assert_eq!(s_disc.g_idle_prev_sec, 0.0);
        assert!(o_disc.raw_remaining_hours.is_none());
        assert!((s_disc.z_true - mid_soc(70, &params)).abs() < 1e-9);

        // 2. Long away gap (>= 7200s): resets d_short = d_long
        let mut s_away = s_disc.clone();
        s_away.d_short = 0.90;
        s_away.d_long = 0.25;
        let (s_away_after, _) = bms_step(&s_away, &mk_input(30_000 + 7_300_000, 70, true), &params);
        assert_eq!(s_away_after.d_short, 0.25);

        // 3. Wall-clock jump (|wall_dt| > 25s while raw_dt <= 20s)
        let mut inp_jump = mk_input(32_000, 70, true);
        inp_jump.epoch_ms = s_disc.last_epoch_ms.unwrap() + 60_000;
        let (s_jump, o_jump) = bms_step(&s_disc, &inp_jump, &params);
        assert!(o_jump.clock_jump_event);
        let mut inp_back = mk_input(34_000, 70, true);
        inp_back.epoch_ms = s_jump.last_epoch_ms.unwrap() - 60_000;
        let (_, o_back) = bms_step(&s_jump, &inp_back, &params);
        assert!(o_back.clock_jump_event);

        // 4. Unplug across discontinuity (> 20s) arms post-unplug relaxation guard
        let mut s_chg = BmsState::new(prof, &params);
        let mut inp_chg = mk_input(1000, 100, true);
        inp_chg.is_charging = true;
        inp_chg.is_wired = true;
        (s_chg, _) = bms_step(&s_chg, &inp_chg, &params);
        assert!(s_chg.prev_is_charging);
        let (s_unplug_gap, _) = bms_step(&s_chg, &mk_input(30_000, 99, true), &params);
        assert_eq!(s_unplug_gap.post_unplug_elapsed_sec, 0.0);
        assert_eq!(s_unplug_gap.post_unplug_mah, 0.0);
        assert_eq!(s_unplug_gap.post_rest_rem_sec, params.post_rest_window_sec);
        assert!(!s_unplug_gap.prev_is_charging);
        assert!(!s_unplug_gap.prev_is_wired);
    }

    #[test]
    fn case_b_multi_step_drop_and_checked_sub_at_zero() {
        let mut params = BmsParams::default();
        params.post_unplug_min_sec = 0.0;
        let prof = ProfileSnapshot::default();
        let mut s = BmsState::new(prof, &params);

        // Init at 80%, step to 79% (Case A sets anchor), then drop 79% -> 77% (Case B)
        (s, _) = bms_step(&s, &mk_input(1000, 80, true), &params);
        let (s_a, o_a) = bms_step(&s, &mk_input(3000, 79, true), &params);
        assert!(o_a.edge_event);
        assert!(s_a.anchor.is_some());

        let (s_b, o_b) = bms_step(&s_a, &mk_input(5000, 77, true), &params);
        assert!(!o_b.edge_event);
        assert_eq!(s_b.session_min_hw_pct, 77);
        assert!(s_b.anchor.is_none());

        // checked_sub(1) at hw_pct == 0 must not underflow/panic
        let mut s0 = BmsState::new(prof, &params);
        (s0, _) = bms_step(&s0, &mk_input(1000, 1, true), &params);
        let (s_at0, o_at0) = bms_step(&s0, &mk_input(3000, 0, true), &params);
        assert!(o_at0.edge_event);
        assert_eq!(s_at0.prev_hw_pct, Some(0));
        assert_eq!(s_at0.session_min_hw_pct, 0);

        let (s_still0, o_still0) = bms_step(&s_at0, &mk_input(5000, 0, true), &params);
        assert!(!o_still0.edge_event);
        assert_eq!(s_still0.prev_hw_pct, Some(0));
        assert_eq!(s_still0.session_min_hw_pct, 0);
    }

    #[test]
    fn stale_hid_preserves_anchor_when_hw_pct_unchanged_and_clears_on_change() {
        let mut params = BmsParams::default();
        params.post_unplug_min_sec = 0.0;
        let prof = ProfileSnapshot::default();
        let mut s = BmsState::new(prof, &params);

        // Init at 80% and drop to 79% (fresh within 16s) -> anchor set
        (s, _) = bms_step(&s, &mk_input(1000, 80, true), &params);
        (s, _) = bms_step(&s, &mk_input(9000, 79, true), &params);
        assert!(s.anchor.is_some());

        // Within 16s freshness window (12s gap) with unchanged hw_pct == 79 -> anchor preserved
        for t in [13_000u64, 17_000] {
            (s, _) = bms_step(&s, &mk_input(t, 79, false), &params);
        }
        let (s_fresh, o_fresh) = bms_step(&s, &mk_input(21_000, 79, true), &params);
        assert!(s_fresh.anchor.is_some());
        assert!(!o_fresh.edge_event);

        // Stage 1b: stale gap (18s: 16s < age <= 25s) clears anchor immediately & suppresses edge_event
        let mut s2 = s_fresh;
        for t in [25_000u64, 29_000, 33_000, 37_000] {
            (s2, _) = bms_step(&s2, &mk_input(t, 79, false), &params);
        }
        let (s_chg, o_chg) = bms_step(&s2, &mk_input(39_000, 78, true), &params);
        assert!(s_chg.anchor.is_none());
        assert!(!o_chg.edge_event);
    }

    #[test]
    fn ensure_band_initialized_weighted_transfer() {
        let params = BmsParams::default();
        let prof = ProfileSnapshot::default();
        let mut s = BmsState::new(prof, &params);

        // Fallback to q_eff_init_mah when no band has update_count > 0
        ensure_band_initialized(&mut s, BandKey::HighHzComp, &params);
        assert!(s.bands[BandKey::HighHzComp as usize].initialized);
        assert_eq!(s.bands[BandKey::HighHzComp as usize].q_eff_mah, params.q_eff_init_mah);

        // Weighted average transfer from initialized bands with update_count > 0
        s.bands[BandKey::LowHzStd as usize].initialized = true;
        s.bands[BandKey::LowHzStd as usize].update_count = 3;
        s.bands[BandKey::LowHzStd as usize].q_eff_mah = 280.0;
        s.bands[BandKey::HighHzStd as usize].initialized = true;
        s.bands[BandKey::HighHzStd as usize].update_count = 1;
        s.bands[BandKey::HighHzStd as usize].q_eff_mah = 320.0;

        ensure_band_initialized(&mut s, BandKey::LowHzComp, &params);
        let dst = s.bands[BandKey::LowHzComp as usize];
        assert!(dst.initialized);
        assert!((dst.q_eff_mah - 290.0).abs() < 1e-12);
        assert_eq!(dst.p_var, params.p_var_init);
        assert_eq!(dst.update_count, 0);
        assert_eq!(dst.rho, 0.95);
    }

    #[test]
    fn quant_mode_round_intervals_and_edges() {
        assert_eq!(quant_interval_hw(0, QuantMode::Round), (0.0, 0.5));
        assert_eq!(quant_interval_hw(50, QuantMode::Round), (49.5, 50.5));
        assert_eq!(quant_interval_hw(100, QuantMode::Round), (99.5, 100.0));
        assert_eq!(edge_boundary(0, QuantMode::Round), 0.5);
        assert_eq!(edge_boundary(50, QuantMode::Round), 50.5);
        assert_eq!(edge_boundary(100, QuantMode::Round), 100.0);

        let mut params = BmsParams::default();
        params.quant_mode = QuantMode::Round;
        let expected_mid = 0.5 * (true_soc(49.5, &params) + true_soc(50.5, &params));
        assert!((mid_soc(50, &params) - expected_mid).abs() < 1e-12);
    }

    #[test]
    fn compute_live_output_digest_handles_nan_inf_and_clamps() {
        let d_none = compute_live_output_digest(50.0, None, 300.0, 0.45);
        let d_neg1 = compute_live_output_digest(50.0, Some(-1.0), 300.0, 0.45);
        assert_eq!(d_none, d_neg1);

        // NaN, +Inf, -Inf all quantize to i64::MIN and differ from finite 0.0
        let d_nan = compute_live_output_digest(f64::NAN, Some(10.0), 300.0, 0.45);
        let d_pos_inf = compute_live_output_digest(f64::INFINITY, Some(10.0), 300.0, 0.45);
        let d_neg_inf = compute_live_output_digest(f64::NEG_INFINITY, Some(10.0), 300.0, 0.45);
        let d_zero = compute_live_output_digest(0.0, Some(10.0), 300.0, 0.45);
        assert_eq!(d_nan, d_pos_inf);
        assert_eq!(d_nan, d_neg_inf);
        assert_ne!(d_nan, d_zero);

        // Extreme finite values clamp at +/-1e12
        let d_clamp1 = compute_live_output_digest(1e15, Some(10.0), 300.0, 0.45);
        let d_clamp2 = compute_live_output_digest(1e20, Some(10.0), 300.0, 0.45);
        assert_eq!(d_clamp1, d_clamp2);
    }

    #[test]
    fn confidence_score_pct_matches_spec_and_guards_nan() {
        let params = BmsParams::default();
        let prof = ProfileSnapshot::default();
        let mut s = BmsState::new(prof, &params);
        s.last_valid_hid_mono_ms = Some(10_000);

        // Initial: P=3600, Q=300, ΔD=0 -> 50.0%
        let sc_init = calculate_confidence_score_pct(&s, BandKey::LowHzStd, 12_000, &params);
        assert!((sc_init - 50.0).abs() < 0.05, "sc_init={sc_init}");

        // Converged: P=25, Q=300 -> 99.3% -> capped at 99.0%
        s.bands[0].p_var = 25.0;
        let sc_conv = calculate_confidence_score_pct(&s, BandKey::LowHzStd, 12_000, &params);
        assert!((sc_conv - 99.0).abs() < 1e-6, "sc_conv={sc_conv}");

        // Band switch: P=925 -> ~79.6%
        s.bands[0].p_var = 925.0;
        let sc_sw = calculate_confidence_score_pct(&s, BandKey::LowHzStd, 12_000, &params);
        assert!((sc_sw - 79.56).abs() < 0.2, "sc_sw={sc_sw}");

        // ΔD=0.15 -> ~60.2%
        s.bands[0].p_var = 25.0;
        s.d_short = 0.60;
        s.d_long = 0.45;
        let sc_dd = calculate_confidence_score_pct(&s, BandKey::LowHzStd, 12_000, &params);
        assert!((sc_dd - 60.24).abs() < 0.2, "sc_dd={sc_dd}");
        s.d_short = 0.45;

        // Low confidence -> ~84.4%
        s.confidence = Confidence::Low;
        let sc_low = calculate_confidence_score_pct(&s, BandKey::LowHzStd, 12_000, &params);
        assert!((sc_low - 84.41).abs() < 0.2, "sc_low={sc_low}");
        s.confidence = Confidence::Locked;

        // Unplug guard -> ~89.4%
        s.post_unplug_elapsed_sec = 100.0;
        let sc_ug = calculate_confidence_score_pct(&s, BandKey::LowHzStd, 12_000, &params);
        assert!((sc_ug - 89.38).abs() < 0.2, "sc_ug={sc_ug}");
        s.post_unplug_elapsed_sec = 9999.0;

        // HID 46s stale (16s grace + 30s excess -> excess=30s) -> ~36.5%
        let sc_hid = calculate_confidence_score_pct(&s, BandKey::LowHzStd, 56_000, &params);
        assert!((sc_hid - 36.51).abs() < 0.2, "sc_hid={sc_hid}");

        // NaN / +Inf inputs must return exact 50.0 (never swallowed by f64::max)
        s.bands[0].p_var = f64::NAN;
        assert_eq!(calculate_confidence_score_pct(&s, BandKey::LowHzStd, 12_000, &params), 50.0);
        s.bands[0].p_var = 25.0;
        s.bands[0].q_eff_mah = f64::INFINITY;
        assert_eq!(calculate_confidence_score_pct(&s, BandKey::LowHzStd, 12_000, &params), 50.0);
    }

    #[test]
    fn charge_eta_on_off_preserves_discharge_fields_and_digest_bit_for_bit() {
        let prof = ProfileSnapshot::default();
        let params_off = BmsParams::default();
        let mut params_on = BmsParams::default();
        params_on.flags.enable_cc_cv_charge = true;

        let mut s_off = BmsState::new(prof, &params_off);
        let mut s_on = BmsState::new(prof, &params_on);

        for i in 1u64..=30 {
            let charging = i >= 10 && i <= 20;
            let inp = BmsInput {
                mono_ms: i * 5_000,
                epoch_ms: 1_700_000_000_000 + i * 5_000,
                hid_sample_arrived: true,
                hid_ok: true,
                hw_pct: if charging { (40 + (i - 10)) as u8 } else { 50 },
                is_charging: charging,
                is_wired: charging,
                is_connected: true,
                pkt_count: 100,
                l1_counts: 500,
                clicks: 2,
                scrolls: 0,
                active_us: 200_000,
                obs_hz: 1000,
                profile: prof,
            };
            let (ns_off, o_off) = bms_step(&s_off, &inp, &params_off);
            let (ns_on, o_on) = bms_step(&s_on, &inp, &params_on);
            s_off = ns_off;
            s_on = ns_on;

            assert_eq!(o_off.live_output_digest, o_on.live_output_digest);
            assert_eq!(o_off.z_true.to_bits(), o_on.z_true.to_bits());
            assert_eq!(o_off.display_remaining_hours, o_on.display_remaining_hours);
            assert_eq!(o_off.q_eff_active_band_mah.to_bits(), o_on.q_eff_active_band_mah.to_bits());
            assert!(o_off.charge_eta.is_none());
            assert!(o_on.charge_eta.is_some());
        }
    }

    // ========================================================================
    // Virtual BMS v2.26-rev4 Acceptance Tests
    // ========================================================================

    #[test]
    fn v226_rf_independent_expected_values_and_calibration_status() {
        // Verify RfLinkCalibrationStatus per band (AI #2 P1-4)
        assert_eq!(rf_link_spec(1000).calibration, RfLinkCalibrationStatus::Baseline);
        assert_eq!(rf_link_spec(1000).link_ua, 0);
        assert_eq!(rf_link_spec(2000).calibration, RfLinkCalibrationStatus::ProvisionalExtrapolated);
        assert_eq!(rf_link_spec(2000).link_ua, 5_500);
        assert_eq!(rf_link_spec(4000).calibration, RfLinkCalibrationStatus::EmpiricalCalibrated);
        assert_eq!(rf_link_spec(4000).link_ua, 15_500);
        assert_eq!(rf_link_spec(8000).calibration, RfLinkCalibrationStatus::EmpiricalCalibrated);
        assert_eq!(rf_link_spec(8000).link_ua, 17_000);

        // Hardcoded independent expected-value table from §2.2 + V16 Part 2 8K calibration (hyper=1, fps20k=1, lod=0, msync=0)
        // (hz, act_rho002_ma, act_rho100_ma, idle_awake_ma, idle_sleep_ma)
        let table: [(u16, f64, f64, f64, f64); 4] = [
            (1000, 8.22, 9.20, 8.70, 0.085),
            (2000, 13.74, 15.70, 14.20, 0.085),
            (4000, 23.78, 27.70, 24.20, 0.085),
            (8000, 25.36, 33.20, 25.70, 0.085),
        ];

        let params = BmsParams::default();
        for &(hz, exp_act_002, exp_act_100, exp_iaw, exp_slp) in &table {
            let prof = ProfileSnapshot {
                cfg_hz: hz,
                hyper: true,
                fps20k: true,
                lod_code: 0,
                msync: false,
                sleep_sec: 10,
                notify_threshold_pct: 20,
                active_dpi: 1600,
            };

            // 1) Active at rho=0.02 (dt=1s, pkt_count = 0.02 * hz)
            let mut s = BmsState::new(prof, &params);
            let mut init_inp = mk_input(1000, 80, true);
            init_inp.profile = prof;
            init_inp.obs_hz = hz;
            (s, _) = bms_step(&s, &init_inp, &params);
            let mut inp_act002 = init_inp;
            inp_act002.mono_ms = 2000;
            inp_act002.epoch_ms = 1_700_000_002_000;
            inp_act002.hid_sample_arrived = false;
            inp_act002.hid_ok = false;
            inp_act002.active_us = 1_000_000;
            inp_act002.pkt_count = (hz as u64 * 2) / 100;
            let (_, o002) = bms_step(&s, &inp_act002, &params);
            assert!(
                (o002.raw_current_ma - exp_act_002).abs() < 1e-6,
                "hz={hz} rho=0.02: got {} expected {}",
                o002.raw_current_ma,
                exp_act_002
            );

            // 2) Active at rho=1.00 (dt=1s, pkt_count = hz)
            let mut inp_act100 = inp_act002;
            inp_act100.pkt_count = hz as u64;
            let (_, o100) = bms_step(&s, &inp_act100, &params);
            assert!(
                (o100.raw_current_ma - exp_act_100).abs() < 1e-6,
                "hz={hz} rho=1.00: got {} expected {}",
                o100.raw_current_ma,
                exp_act_100
            );

            // 3) IdleAwake (dt=1s, active_us=0, pkt_count=0, g_idle_prev=0 < sleep_sec=10)
            let mut inp_iaw = inp_act002;
            inp_iaw.active_us = 0;
            inp_iaw.pkt_count = 0;
            let (_, o_iaw) = bms_step(&s, &inp_iaw, &params);
            assert!(
                (o_iaw.raw_current_ma - exp_iaw).abs() < 1e-6,
                "hz={hz} IdleAwake: got {} expected {}",
                o_iaw.raw_current_ma,
                exp_iaw
            );

            // 4) IdleSleep (g_idle_prev >= sleep_sec=10 -> 100% sleep -> 0.085 mA)
            let mut s_slp = s.clone();
            s_slp.g_idle_prev_sec = 20.0;
            let (_, o_slp) = bms_step(&s_slp, &inp_iaw, &params);
            assert!(
                (o_slp.raw_current_ma - exp_slp).abs() < 1e-6,
                "hz={hz} IdleSleep: got {} expected {}",
                o_slp.raw_current_ma,
                exp_slp
            );

            // 5) Wireless-only link guard: wired must NOT add i_rf_link_ua
            assert_eq!(active_base_current_ua(prof, hz, false), i_base_act(prof));
            assert_eq!(idle_awake_current_ua(prof, hz, false), i_idle_awake(prof));
        }
    }

    #[test]
    fn v226_rf_dynamic_transients_five_cases() {
        let params = BmsParams::default();
        let prof = ProfileSnapshot {
            cfg_hz: 4000,
            hyper: true,
            fps20k: true,
            lod_code: 0,
            msync: false,
            sleep_sec: 1800,
            notify_threshold_pct: 20,
            active_dpi: 1600,
        };
        let idx = BandKey::HighHzComp as usize;
        let mut s = BmsState::new(prof, &params);
        let mut init = mk_input(1000, 80, true);
        init.profile = prof;
        init.obs_hz = 4000;
        (s, _) = bms_step(&s, &init, &params);

        // Case 1: Start from high load (rho=1.0), then pkt_count=0 active tick ->
        // actual tick dynamic RF = 0 mA, while predicted EWMA residual decays smoothly
        s.bands[idx].rho = 1.0;
        let mut inp_zero = init;
        inp_zero.mono_ms = 2000;
        inp_zero.epoch_ms = 1_700_000_002_000;
        inp_zero.hid_sample_arrived = false;
        inp_zero.hid_ok = false;
        inp_zero.active_us = 1_000_000;
        inp_zero.pkt_count = 0;
        let (s1, o1) = bms_step(&s, &inp_zero, &params);
        assert!((o1.raw_current_ma - 23.70).abs() < 1e-6); // 8.2 + 15.5 + 0.0
        assert!(s1.bands[idx].rho < 1.0 && s1.bands[idx].rho > params.rho_min);

        // Case 2: rho clamped at rho_min (0.02) -> floor residual = 4000 * 1e-3 * 0.02 = 0.08 mA
        let mut s_min = s1.clone();
        s_min.bands[idx].rho = params.rho_min;
        let mut inp_min = inp_zero;
        inp_min.mono_ms = 3000;
        inp_min.epoch_ms = 1_700_000_003_000;
        let (s_min2, o_min2) = bms_step(&s_min, &inp_min, &params);
        assert!((s_min2.bands[idx].rho - params.rho_min).abs() < 1e-12);
        let pred_dyn_ma = (4000.0 * q_rf(4000) as f64 / 1_000_000.0) * s_min2.bands[idx].rho;
        assert!((pred_dyn_ma - 0.08).abs() < 1e-9);
        assert!((o_min2.raw_current_ma - 23.70).abs() < 1e-6);

        // Case 3 & 4: Step up (rho_obs=1.0) and step down (rho_obs=0.02) mid-EWMA comparison
        let mut inp_up = inp_min;
        inp_up.mono_ms = 4000;
        inp_up.epoch_ms = 1_700_000_004_000;
        inp_up.pkt_count = 4000;
        let (s_up, o_up) = bms_step(&s_min2, &inp_up, &params);
        assert!((o_up.raw_current_ma - 27.70).abs() < 1e-6);
        assert!(s_up.bands[idx].rho > s_min2.bands[idx].rho);
        let mut inp_dn = inp_up;
        inp_dn.mono_ms = 5000;
        inp_dn.epoch_ms = 1_700_000_005_000;
        inp_dn.pkt_count = 0;
        let (s_dn, o_dn) = bms_step(&s_up, &inp_dn, &params);
        assert!((o_dn.raw_current_ma - 23.70).abs() < 1e-6);
        assert!(s_dn.bands[idx].rho < s_up.bands[idx].rho);

        // Case 5: Active -> IdleAwake transition (dynamic RF = 0, static RF link 15.5mA stays active)
        let mut inp_iaw = inp_dn;
        inp_iaw.mono_ms = 6000;
        inp_iaw.epoch_ms = 1_700_000_006_000;
        inp_iaw.active_us = 0;
        inp_iaw.pkt_count = 0;
        let (_, o_iaw) = bms_step(&s_dn, &inp_iaw, &params);
        assert!((o_iaw.raw_current_ma - 24.20).abs() < 1e-6);
    }

    #[test]
    fn v226_hid_freshness_12s_15s_18s_30s_and_mono_backward_recovery() {
        let mut params = BmsParams::default();
        params.post_unplug_min_sec = 0.0;
        let prof = ProfileSnapshot::default();
        let mut s = BmsState::new(prof, &params);

        // Init at 85%
        (s, _) = bms_step(&s, &mk_input(10_000, 85, true), &params);

        // 12s gap -> fresh (<= 16s) -> sets anchor on 85->84
        let (s12, o12) = bms_step(&s, &mk_input(22_000, 84, true), &params);
        assert!(o12.edge_event);
        assert!(s12.anchor.is_some());

        // 15s gap -> fresh (<= 16s) -> keeps anchor and fires edge 84->83
        let (s15, o15) = bms_step(&s12, &mk_input(37_000, 83, true), &params);
        assert!(o15.edge_event);
        assert!(s15.anchor.is_some());

        // 18s gap (Stage 1b: 16s < age <= 25s) -> NOT stalled, NOT fresh, anchor immediately cleared
        // even when hw_pct is unchanged!
        let mut s18 = s15.clone();
        (s18, _) = bms_step(&s18, &mk_input(45_000, 83, false), &params);
        let (s18_arr, o18_arr) = bms_step(&s18, &mk_input(55_000, 83, true), &params);
        assert!(!s18_arr.hid_comm_stalled);
        assert!(s18_arr.anchor.is_none());
        assert!(!o18_arr.edge_event);
        assert!(!o18_arr.kalman_updated);

        // 30s stall (Stage 1a: > 25s) -> hid_comm_stalled = true & anchor = None immediately
        let mut s_st = s15.clone();
        (s_st, _) = bms_step(&s_st, &mk_input(50_000, 83, false), &params);
        (s_st, _) = bms_step(&s_st, &mk_input(63_000, 83, false), &params); // 26s since 37_000
        assert!(s_st.hid_comm_stalled);
        assert!(s_st.anchor.is_none());

        // Stage 2 & 3: recovery sample #1 (-1% drop 83->82) must NOT learn and must clear stalled flag
        let (s_rec1, o_rec1) = bms_step(&s_st, &mk_input(67_000, 82, true), &params);
        assert!(!s_rec1.hid_comm_stalled);
        assert!(!o_rec1.edge_event);
        assert!(!o_rec1.kalman_updated);
        assert!(s_rec1.anchor.is_none());
        assert_eq!(s_rec1.prev_hw_pct, Some(82));

        // Stage 4: next fresh -1% edge (82->81 within 8s) builds fresh anchor
        let (s_rec2, o_rec2) = bms_step(&s_rec1, &mk_input(75_000, 81, true), &params);
        assert!(o_rec2.edge_event);
        assert!(s_rec2.anchor.is_some());

        // mono_backward check: retrograde mono_ms marks hid_comm_stalled=true & clears anchor
        let (s_back, o_back) = bms_step(&s_rec2, &mk_input(70_000, 80, true), &params);
        assert!(s_back.hid_comm_stalled);
        assert!(s_back.anchor.is_none());
        assert!(!o_back.kalman_updated);
    }

    #[test]
    fn v226_soh_invariance_all_path_slew_and_nan_safety() {
        let params = BmsParams::default();
        let prof_1k = ProfileSnapshot::default();

        // 1) Uncalibrated -> None
        let mut s = BmsState::new(prof_1k, &params);
        let (t0, st0) = compute_soh_target(&s, &params);
        assert_eq!(t0, None);
        assert_eq!(st0, SohStatus::Uncalibrated);

        // 2) Lower clamp alignment: 140 / 300 * 100 = 46.6666...%
        assert!((soh_min_pct(&params) - (140.0 / 300.0 * 100.0)).abs() < 1e-9);

        // 3) V16 independent SOH estimator: calibrated + streak >= 3 unlocks initial display
        s.soh_q_est_mah = 240.0; // 80.0%
        s.soh_p_var = 100.0;
        s.soh_update_count = 6;
        s.soh_cum_clean_hw_pct = 30;
        s.soh_soc_band_mask = 0b011;
        s.soh_stable_step_streak = 3;
        apply_soh_update(&mut s, true, 5.0, &params);
        assert!((s.soh_disp_pct.unwrap() - 80.0).abs() < 1e-9);
        assert_eq!(compute_soh_target(&s, &params).1, SohStatus::Calibrated);

        // Band switch without SOH estimator update: ΔSOH == 0.0%
        let before_sw = s.soh_disp_pct;
        apply_soh_update(&mut s, false, 5.0, &params);
        assert_eq!(s.soh_disp_pct, before_sw);

        // Slew limit per step: target 100.0%, delta_hw_pct = 8.0 -> 0.25 * 8 = 2.0%
        s.soh_q_est_mah = 300.0;
        for _ in 0..3 {
            let prev = s.soh_disp_pct.unwrap();
            apply_soh_update(&mut s, true, 8.0, &params);
            let cur = s.soh_disp_pct.unwrap();
            assert!((cur - prev).abs() <= params.soh_max_step_pct + 1e-12);
        }
        // Cycle budget cap: total move in cycle <= 5.0%
        assert!((s.soh_disp_pct.unwrap() - 85.0).abs() < 1e-9);

        // 4) Numerical safety: NaN/Inf/u32::MAX must never panic
        let mut s_bad = BmsState::new(prof_1k, &params);
        s_bad.soh_q_est_mah = f64::NAN;
        s_bad.soh_p_var = 0.0;
        s_bad.soh_update_count = u32::MAX;
        let (t_bad, _) = compute_soh_target(&s_bad, &params);
        assert_eq!(t_bad, None);
        apply_soh_update(&mut s_bad, true, f64::NAN, &params);
        assert_eq!(s_bad.soh_disp_pct, None);
    }

    #[test]
    fn v226_migration_v2_to_v3_and_continuity() {
        let params = BmsParams::default();
        let mut prof = ProfileSnapshot::default();
        prof.cfg_hz = 4000;
        prof.hyper = true;
        prof.fps20k = true;

        // Build distorted v2 state with populated charge_eta & observed rho
        let mut v2 = BmsState::new(prof, &params);
        v2.state_schema_version = 2;
        v2.initialized_from_hw = true;
        v2.z_true = 65.0;
        v2.prev_is_charging = false;
        v2.prev_is_wired = false;
        v2.bands[3].q_eff_mah = 180.0;
        v2.bands[3].p_var = 50.0;
        v2.bands[3].update_count = 7;
        v2.bands[3].rho = 0.03;
        v2.soh_disp_pct = Some(60.0);
        v2.charge_eta.tail_ms = 420_000;
        v2.charge_eta.tail_count = 4;

        let migrated = sanitize_restored_state(v2.clone(), prof, &params);
        assert_eq!(migrated.state_schema_version, STATE_SCHEMA_VERSION);
        assert_eq!(migrated.bands[3].q_eff_mah, params.q_eff_init_mah);
        assert_eq!(migrated.bands[3].p_var, params.p_var_init);
        assert_eq!(migrated.bands[3].update_count, 0);
        assert!((migrated.bands[3].rho - 0.03).abs() < 1e-12);
        assert_eq!(migrated.soh_disp_pct, None);
        assert_eq!(migrated.charge_eta.tail_ms, 420_000);
        assert_eq!(migrated.charge_eta.tail_count, 4);
        assert_eq!(migrated.post_unplug_elapsed_sec, 9999.0);
        assert_eq!(migrated.post_unplug_mah, 9999.0);

        // Continuity check: immediate wireless ticks produce positive non-zero current & remaining hours
        let mut inp1 = mk_input(1000, 65, true);
        inp1.profile = prof;
        inp1.obs_hz = 4000;
        let (s1, o1) = bms_step(&migrated, &inp1, &params);
        assert!(o1.display_remaining_hours.unwrap_or(0.0) > 1.0);
        let mut inp2 = inp1;
        inp2.mono_ms = 2000;
        inp2.epoch_ms = 1_700_000_002_000;
        inp2.active_us = 500_000;
        inp2.pkt_count = 50;
        let (_, o2) = bms_step(&s1, &inp2, &params);
        assert!(o2.avg_current_ma > 20.0);
        assert!(o2.display_remaining_hours.unwrap_or(0.0) > 1.0);
        assert_eq!(o2.battery_health_pct, None);
        assert_eq!(o2.battery_health_status, SohStatus::Uncalibrated);

        // v3 -> v6 migration resets to clean NeverDisplayed with needs_hw_resync = true
        let mut v3_bad = BmsState::new(prof, &params);
        v3_bad.state_schema_version = 3;
        v3_bad.soh_disp_pct = Some(150.0);
        let v3_bad_res = sanitize_restored_state(v3_bad, prof, &params);
        assert_eq!(v3_bad_res.state_schema_version, STATE_SCHEMA_VERSION);
        assert_eq!(v3_bad_res.soh_disp_pct, None);
        assert!(v3_bad_res.needs_hw_resync);

        let mut v3_nan = BmsState::new(prof, &params);
        v3_nan.state_schema_version = 3;
        v3_nan.bands[0].update_count = 3;
        v3_nan.soh_disp_pct = Some(f64::NAN);
        let v3_nan_res = sanitize_restored_state(v3_nan, prof, &params);
        assert_eq!(v3_nan_res.soh_disp_pct, None);
        assert!(v3_nan_res.needs_hw_resync);
    }

    #[test]
    fn v226_synthetic_multi_edge_90_to_70_updates_at_least_twice() {
        let mut params = BmsParams::default();
        params.post_unplug_min_sec = 0.0;
        let prof = ProfileSnapshot {
            cfg_hz: 4000,
            hyper: true,
            fps20k: true,
            lod_code: 0,
            msync: false,
            sleep_sec: 1800,
            notify_threshold_pct: 20,
            active_dpi: 1600,
        };
        let mut s = BmsState::new(prof, &params);
        let mut t = 8_000u64;
        let mut init = mk_input(t, 91, true);
        init.profile = prof;
        init.obs_hz = 4000;
        (s, _) = bms_step(&s, &init, &params);

        // Simulate realistic 8s HID polling cadence at 4K (~24 mA -> ~450s per 1% True SOC) from 90% -> 70%
        let mut prev_soh: Option<f64> = None;
        for pct in (70u8..=90u8).rev() {
            let dz = (true_soc(edge_boundary(pct + 1, params.quant_mode), &params)
                - true_soc(edge_boundary(pct, params.quant_mode), &params))
            .max(0.2);
            let ticks = ((dz * 450.0 / 8.0).round() as usize).max(10);
            for _ in 0..ticks {
                t += 8_000;
                let mut inp = mk_input(t, pct + 1, true);
                inp.profile = prof;
                inp.obs_hz = 4000;
                inp.active_us = 2_400_000; // 30% active
                inp.pkt_count = 180;
                (s, _) = bms_step(&s, &inp, &params);
            }
            t += 8_000;
            let mut edge_inp = mk_input(t, pct, true);
            edge_inp.profile = prof;
            edge_inp.obs_hz = 4000;
            edge_inp.active_us = 2_400_000;
            edge_inp.pkt_count = 180;
            let (ns, out) = bms_step(&s, &edge_inp, &params);
            s = ns;
            if let (Some(p), Some(c)) = (prev_soh, out.battery_health_pct) {
                assert!((c - p).abs() <= params.soh_max_step_pct + 1e-9);
            }
            if out.battery_health_pct.is_some() {
                prev_soh = out.battery_health_pct;
            }
        }
        let idx = BandKey::HighHzComp as usize;
        assert!(
            s.bands[idx].update_count >= 2,
            "expected >= 2 Kalman updates over 90%->70% synthetic 4K discharge, got {}",
            s.bands[idx].update_count
        );
        assert!(s.bands[idx].q_eff_mah >= 250.0 && s.bands[idx].q_eff_mah <= 350.0);
        // Under V16 Part 2 default soh_enabled_profile_mask == (1 << 11) (8K only), 4K SOH display remains safely uncalibrated
        assert_eq!(s.soh_disp_pct, None);
    }

    // ========================================================================
    // Virtual BMS v2.26-rev17 Acceptance Tests (§3.2 - §3.5)
    // ========================================================================

    #[test]
    fn v226_rev17_g0_two_clock_retrograde_and_g1_duplicate_immutability() {
        let mut params = BmsParams::default();
        params.flags.enable_cc_cv_charge = true;
        let prof = ProfileSnapshot::default();

        // G0 priority over G1: last_mono_ms=Some(100), last_valid_hid_mono_ms=Some(120), input.mono_ms=100
        // plus unnormalized SOH (Some(85.0), initialized=false)
        let mut s = BmsState::new(prof, &params);
        s.initialized_from_hw = true;
        s.last_mono_ms = Some(100);
        s.last_epoch_ms = Some(1_700_000_000_100);
        s.last_valid_hid_mono_ms = Some(120);
        s.hid_comm_stalled = false;
        s.anchor = Some(EdgeAnchor {
            hw_pct: 80,
            z_anchor_true: 83.0,
            i_ewma_ma: 8.0,
            band_key: BandKey::LowHzStd,
            delta_q_mah: 1.5,
        });
        s.bands[0].update_count = 2;
        s.soh_disp_pct = Some(85.0);
        s.soh_display_initialized = false; // intentionally unnormalized
        s.soh_display_ever_initialized = false;
        s.soh_display_last_valid_pct = None;
        let before = s.clone();

        let (s_g0, o_g0) = bms_step(&s, &mk_input(100, 79, true), &params);
        // Only hid_comm_stalled and anchor may change
        assert!(s_g0.hid_comm_stalled);
        assert!(s_g0.anchor.is_none());
        assert_eq!(s_g0.last_mono_ms, before.last_mono_ms);
        assert_eq!(s_g0.last_valid_hid_mono_ms, before.last_valid_hid_mono_ms);
        assert_eq!(s_g0.last_epoch_ms, before.last_epoch_ms);
        assert_eq!(s_g0.soh_disp_pct, before.soh_disp_pct);
        assert_eq!(s_g0.soh_display_initialized, before.soh_display_initialized);
        assert_eq!(s_g0.soh_display_ever_initialized, before.soh_display_ever_initialized);
        assert_eq!(s_g0.soh_display_recovery_blocked, before.soh_display_recovery_blocked);
        assert_eq!(s_g0.charge_cum_active_us, before.charge_cum_active_us);
        assert!(o_g0.charge_eta.is_none());
        assert!(!o_g0.edge_event && !o_g0.kalman_updated && !o_g0.kalman_judged);
        // Unnormalized SOH -> read-only soh_output must return (None, Uncalibrated)
        assert_eq!(o_g0.battery_health_pct, None);
        assert_eq!(o_g0.battery_health_status, SohStatus::Uncalibrated);

        // G1 duplicate immutability fixture 1: unlearned -> (None, Uncalibrated), 0-bit mutation
        let mut s_un = BmsState::new(prof, &params);
        s_un.initialized_from_hw = true;
        s_un.last_mono_ms = Some(5000);
        s_un.last_valid_hid_mono_ms = Some(5000);
        let (s_un_dup, o_un_dup) = bms_step(&s_un, &mk_input(5000, 79, true), &params);
        assert!(states_bit_equal(&s_un, &s_un_dup));
        assert_eq!(o_un_dup.battery_health_pct, None);
        assert_eq!(o_un_dup.battery_health_status, SohStatus::Uncalibrated);
        assert!(o_un_dup.charge_eta.is_none());

        // G1 duplicate immutability fixture 2a: calibrated SOH -> Calibrated, 0-bit mutation
        let mut s_cal = s_un.clone();
        s_cal.soh_q_est_mah = 270.0;
        s_cal.soh_update_count = 6;
        s_cal.soh_cum_clean_hw_pct = 30;
        s_cal.soh_soc_band_mask = 0b011;
        set_soh_healthy_displayed(&mut s_cal, 90.0);
        let (s_cal_dup, o_cal_dup) = bms_step(&s_cal, &mk_input(5000, 79, true), &params);
        assert!(states_bit_equal(&s_cal, &s_cal_dup));
        assert_eq!(o_cal_dup.battery_health_pct, Some(90.0));
        assert_eq!(o_cal_dup.battery_health_status, SohStatus::Calibrated);

        // G1 with corrupt/inconsistent SOH: state 0-bit immutable and soh_output returns None/Uncalibrated
        let mut s_corrupt = s_cal.clone();
        s_corrupt.soh_display_last_valid_pct = Some(88.0); // mismatch with 90.0
        let (s_corrupt_dup, o_corrupt_dup) = bms_step(&s_corrupt, &mk_input(5000, 79, true), &params);
        assert!(states_bit_equal(&s_corrupt, &s_corrupt_dup));
        assert_eq!(o_corrupt_dup.battery_health_pct, None);
        assert_eq!(o_corrupt_dup.battery_health_status, SohStatus::Uncalibrated);
    }

    #[test]
    fn v226_rev17_branch1_vs_branch2_and_non_fresh_no_interval_obs() {
        let mut params = BmsParams::default();
        params.post_unplug_min_sec = 0.0;
        let prof = ProfileSnapshot::default();

        // 1) last_mono_ms=Some(100), last_valid_hid_mono_ms=None -> G0 retrograde -> next valid HID
        // Case 1a: !initialized_from_hw -> SOC init allowed, anchor=None, hid_comm_stalled=false
        let mut s_uninit = BmsState::new(prof, &params);
        s_uninit.last_mono_ms = Some(100);
        s_uninit.last_valid_hid_mono_ms = None;
        let (s_uninit, _) = bms_step(&s_uninit, &mk_input(90, 80, false), &params);
        assert!(s_uninit.hid_comm_stalled);
        let (s_init_ok, o_init_ok) = bms_step(&s_uninit, &mk_input(110, 80, true), &params);
        assert!(s_init_ok.initialized_from_hw);
        assert!((s_init_ok.z_true - mid_soc(80, &params)).abs() < 1e-12);
        assert!(s_init_ok.anchor.is_none());
        assert!(!s_init_ok.hid_comm_stalled);
        assert!(!o_init_ok.kalman_updated);

        // Helper to compute exact Step 3 z_true prediction for a non-HID tick
        let step3_pred = |st: &BmsState, inp: &BmsInput| {
            let mut no_hid = *inp;
            no_hid.hid_sample_arrived = false;
            no_hid.hid_ok = false;
            bms_step(st, &no_hid, &params).0.z_true
        };

        // Case 1b: Branch 1 (StallRecovery) with last_valid_hid_mono_ms = None and Some(t)
        // Must NOT call apply_interval_obs (z_true equals exact Step 3 prediction) and session_min unchanged
        for lvh in [None, Some(1_000u64)] {
            let mut s_b1 = BmsState::new(prof, &params);
            s_b1.initialized_from_hw = true;
            s_b1.z_true = 60.0; // far from hw_pct=80 so apply_interval_obs would pull z_true noticeably
            s_b1.session_min_hw_pct = 85;
            s_b1.last_mono_ms = Some(5_000);
            s_b1.last_epoch_ms = Some(1_700_000_005_000);
            s_b1.last_valid_hid_mono_ms = lvh;
            s_b1.hid_comm_stalled = true;
            s_b1.anchor = Some(EdgeAnchor {
                hw_pct: 85,
                z_anchor_true: 88.0,
                i_ewma_ma: 8.0,
                band_key: BandKey::LowHzStd,
                delta_q_mah: 1.0,
            });
            let inp = mk_input(7_000, 80, true);
            let expected_z = step3_pred(&s_b1, &inp);
            let (ns, out) = bms_step(&s_b1, &inp, &params);
            assert_eq!(ns.z_true.to_bits(), expected_z.to_bits(), "Branch 1 must not call apply_interval_obs");
            assert_eq!(ns.session_min_hw_pct, 85, "Branch 1 must not update session_min_hw_pct");
            assert!(ns.anchor.is_none());
            assert!(!ns.hid_comm_stalled);
            assert_eq!(ns.prev_hw_pct, Some(80));
            assert_eq!(ns.last_valid_hid_mono_ms, Some(7_000));
            assert!(!out.edge_event && !out.kalman_updated && !out.kalman_judged);
        }

        // Case 2: Branch 2 (InitSync: !stalled && last_valid_hid_mono_ms == None) -> no apply_interval_obs, session_min unchanged
        let mut s_b2 = BmsState::new(prof, &params);
        s_b2.initialized_from_hw = true;
        s_b2.z_true = 60.0;
        s_b2.session_min_hw_pct = 85;
        s_b2.last_mono_ms = Some(5_000);
        s_b2.last_epoch_ms = Some(1_700_000_005_000);
        s_b2.last_valid_hid_mono_ms = None;
        s_b2.hid_comm_stalled = false;
        let inp_b2 = mk_input(7_000, 80, true);
        let expected_z_b2 = step3_pred(&s_b2, &inp_b2);
        let (ns_b2, out_b2) = bms_step(&s_b2, &inp_b2, &params);
        assert_eq!(ns_b2.z_true.to_bits(), expected_z_b2.to_bits());
        assert_eq!(ns_b2.session_min_hw_pct, 85);
        assert!(ns_b2.anchor.is_none());
        assert!(!out_b2.edge_event && !out_b2.kalman_updated && !out_b2.kalman_judged);

        // Case 3: Branch 3b (Stale: 16s < age <= 25s) -> no apply_interval_obs, anchor=None, ONLY session_min = min(hw_pct)
        let mut s_b3b = BmsState::new(prof, &params);
        s_b3b.initialized_from_hw = true;
        s_b3b.z_true = 60.0;
        s_b3b.session_min_hw_pct = 85;
        s_b3b.last_mono_ms = Some(20_000);
        s_b3b.last_epoch_ms = Some(1_700_000_020_000);
        s_b3b.last_valid_hid_mono_ms = Some(3_000); // age at 21_000 = 18_000ms (Branch 3b)
        s_b3b.hid_comm_stalled = false;
        s_b3b.anchor = Some(EdgeAnchor {
            hw_pct: 85,
            z_anchor_true: 88.0,
            i_ewma_ma: 8.0,
            band_key: BandKey::LowHzStd,
            delta_q_mah: 2.0,
        });
        let inp_b3b = mk_input(21_000, 80, true);
        let expected_z_b3b = step3_pred(&s_b3b, &inp_b3b);
        let (ns_b3b, out_b3b) = bms_step(&s_b3b, &inp_b3b, &params);
        assert_eq!(ns_b3b.z_true.to_bits(), expected_z_b3b.to_bits(), "Branch 3b must not call apply_interval_obs");
        assert_eq!(ns_b3b.session_min_hw_pct, 80, "Branch 3b updates session_min_hw_pct to min(hw_pct)");
        assert!(ns_b3b.anchor.is_none());
        assert!(!out_b3b.edge_event && !out_b3b.kalman_updated && !out_b3b.kalman_judged);

        // Case 4: Priority 4 (dt > 20s and age > 25s): non-HID keeps hid_comm_stalled=true,
        // valid HID resyncs z_true and clears hid_comm_stalled=false; subsequent Priority 8 non-Fresh preserves post-P4 z_true
        let mut s_p4 = BmsState::new(prof, &params);
        s_p4.initialized_from_hw = true;
        s_p4.z_true = 60.0;
        s_p4.last_mono_ms = Some(10_000);
        s_p4.last_epoch_ms = Some(1_700_000_010_000);
        s_p4.last_valid_hid_mono_ms = Some(10_000);
        let (s_p4_nohid, _) = bms_step(&s_p4, &mk_input(40_000, 80, false), &params);
        assert!(s_p4_nohid.hid_comm_stalled, "P4 non-HID must retain G3 hid_comm_stalled=true");
        let (s_p4_hid, _) = bms_step(&s_p4, &mk_input(40_000, 80, true), &params);
        assert!(!s_p4_hid.hid_comm_stalled, "P4 valid HID must clear hid_comm_stalled");
        assert!((s_p4_hid.z_true - mid_soc(80, &params)).abs() < 1e-12);

        // Subsequent Priority 8 non-Fresh (Branch 3b at +18s) preserves Step 3 prediction from post-P4 z_true
        let mut s_after_p4 = s_p4_hid;
        (s_after_p4, _) = bms_step(&s_after_p4, &mk_input(50_000, 80, false), &params);
        let inp_post_p4 = mk_input(58_000, 75, true); // age = 18s (Branch 3b)
        let exp_post_p4_z = step3_pred(&s_after_p4, &inp_post_p4);
        let (ns_post_p4, _) = bms_step(&s_after_p4, &inp_post_p4, &params);
        assert_eq!(ns_post_p4.z_true.to_bits(), exp_post_p4_z.to_bits());
    }

    #[test]
    fn v226_rev17_param_hash_547_bytes_order_and_digest_v228() {
        let p = BmsParams::default();
        let (h0, len) = p.compute_param_hash_with_len();
        assert_eq!(len, 571, "V16 compute_param_hash must feed exact 571 bytes");
        assert_eq!(h0, p.param_hash);

        // Runtime-only flags excluded from param_hash
        let mut p_rt = p.clone();
        p_rt.flags.enable_cc_cv_charge = !p_rt.flags.enable_cc_cv_charge;
        p_rt.flags.enable_charge_load_comp = !p_rt.flags.enable_charge_load_comp;
        assert_eq!(p_rt.compute_param_hash(), h0);

        // Swapping adjacent same-type fields must change hash
        let mut p_sw1 = p.clone();
        std::mem::swap(&mut p_sw1.tau_z_normal_sec, &mut p_sw1.tau_z_fast_sec);
        assert_ne!(p_sw1.compute_param_hash(), h0);

        let mut p_sw2 = p.clone();
        std::mem::swap(&mut p_sw2.k_min, &mut p_sw2.k_max);
        assert_ne!(p_sw2.compute_param_hash(), h0);

        let mut p_sw3 = p.clone();
        p_sw3.flags.enable_lipo_knots = false;
        p_sw3.flags.enable_velocity_shutter = true;
        let h_sw3a = p_sw3.compute_param_hash();
        let mut p_sw3b = p.clone();
        p_sw3b.flags.enable_lipo_knots = true;
        p_sw3b.flags.enable_velocity_shutter = false;
        assert_ne!(h_sw3a, p_sw3b.compute_param_hash());

        // norm_f64_bits canonicalization
        assert_eq!(norm_f64_bits(0.0), 0);
        assert_eq!(norm_f64_bits(-0.0), 0);
        assert_eq!(norm_f64_bits(f64::NAN), 0x7ff8_0000_0000_0000);
        assert_eq!(norm_f64_bits(-f64::NAN), 0x7ff8_0000_0000_0000);
        assert_eq!(norm_f64_bits(f64::from_bits(0x7ff8_0000_0000_1234)), 0x7ff8_0000_0000_0000);
        assert_eq!(norm_f64_bits(f64::INFINITY), f64::INFINITY.to_bits());
        assert_eq!(norm_f64_bits(f64::NEG_INFINITY), f64::NEG_INFINITY.to_bits());

        // quantize_digest_f64
        assert_eq!(quantize_digest_f64(12.34567), 123_457);
        assert_eq!(quantize_digest_f64(-0.0), 0);
        assert_eq!(quantize_digest_f64(1e308), 1_000_000_000_000);
        assert_eq!(quantize_digest_f64(-1e308), -1_000_000_000_000);
        assert_eq!(quantize_digest_f64(f64::NAN), i64::MIN);
        assert_eq!(quantize_digest_f64(f64::INFINITY), i64::MIN);
        assert_eq!(quantize_digest_f64(f64::NEG_INFINITY), i64::MIN);

        // compute_live_output_digest_v228 distinguishes h_raw None vs Some(-1.0) vs Some(NaN)
        let d_none = compute_live_output_digest_v228(50.0, None, 300.0, 0.45, None, SohStatus::Uncalibrated);
        let d_neg1 = compute_live_output_digest_v228(50.0, Some(-1.0), 300.0, 0.45, None, SohStatus::Uncalibrated);
        let d_nan = compute_live_output_digest_v228(50.0, Some(f64::NAN), 300.0, 0.45, None, SohStatus::Uncalibrated);
        assert_ne!(d_none, d_neg1);
        assert_ne!(d_none, d_nan);
        assert_ne!(d_neg1, d_nan);
    }

    #[test]
    fn v226_rev17_soh_state_machine_recovery_blocked_and_soh_output_contract() {
        let params = BmsParams::default();
        let prof = ProfileSnapshot::default();

        // 1) NeverDisplayed (calibrated + streak >= 3) allows unrestricted first display
        let mut s = BmsState::new(prof, &params);
        s.soh_q_est_mah = 240.0; // 80.0%
        s.soh_p_var = 100.0;
        s.soh_update_count = 6;
        s.soh_cum_clean_hw_pct = 30;
        s.soh_soc_band_mask = 0b011;
        s.soh_stable_step_streak = 3;
        reconcile_soh_display_record(&mut s, &params, SohReconcileSource::TickG2);
        assert!(!s.soh_display_recovery_blocked && !s.soh_display_ever_initialized);
        apply_soh_update(&mut s, true, 5.0, &params);
        assert_eq!(s.soh_disp_pct, Some(80.0));
        assert_eq!(s.soh_display_last_valid_pct, Some(80.0));
        assert!(s.soh_display_initialized && s.soh_display_ever_initialized && !s.soh_display_recovery_blocked);

        // 2) Single-side corruption recovery (only disp valid or only last_valid valid)
        let mut s_disp_only = s.clone();
        s_disp_only.soh_display_last_valid_pct = None;
        s_disp_only.soh_display_initialized = false;
        reconcile_soh_display_record(&mut s_disp_only, &params, SohReconcileSource::TickG2);
        assert_eq!(s_disp_only.soh_disp_pct, Some(80.0));
        assert_eq!(s_disp_only.soh_display_last_valid_pct, Some(80.0));
        assert!(s_disp_only.soh_display_initialized && s_disp_only.soh_display_ever_initialized && !s_disp_only.soh_display_recovery_blocked);

        let mut s_lv_only = s.clone();
        s_lv_only.soh_disp_pct = Some(f64::NAN);
        s_lv_only.soh_display_ever_initialized = false;
        reconcile_soh_display_record(&mut s_lv_only, &params, SohReconcileSource::TickG2);
        assert_eq!(s_lv_only.soh_disp_pct, Some(80.0));
        assert_eq!(s_lv_only.soh_display_last_valid_pct, Some(80.0));
        assert!(s_lv_only.soh_display_initialized && s_lv_only.soh_display_ever_initialized && !s_lv_only.soh_display_recovery_blocked);

        // 3) Both valid but bit-mismatched -> RecoveryBlocked
        let mut s_mismatch = s.clone();
        s_mismatch.soh_display_last_valid_pct = Some(81.0);
        reconcile_soh_display_record(&mut s_mismatch, &params, SohReconcileSource::TickG2);
        assert!(s_mismatch.soh_display_recovery_blocked);
        assert_eq!(s_mismatch.soh_disp_pct, None);
        assert_eq!(soh_output(&s_mismatch, &params), (None, SohStatus::Uncalibrated));

        // 4) RecoveryBlocked persists across normal updates & zeroed counters, cleared ONLY by reset_soh_learning_state
        let mut s_blk = s_mismatch.clone();
        s_blk.bands[2].rho = 0.42;
        apply_soh_update(&mut s_blk, true, 5.0, &params);
        assert!(s_blk.soh_display_recovery_blocked);
        s_blk.soh_update_count = 0;
        reconcile_soh_display_record(&mut s_blk, &params, SohReconcileSource::RestoreV6);
        assert!(s_blk.soh_display_recovery_blocked);

        reset_soh_learning_state(&mut s_blk, &params);
        assert!(!s_blk.soh_display_recovery_blocked);
        assert!(!s_blk.soh_display_ever_initialized);
        assert!(!s_blk.soh_display_initialized);
        assert_eq!(s_blk.soh_disp_pct, None);
        assert_eq!(s_blk.soh_display_last_valid_pct, None);
        assert_eq!(s_blk.soh_update_count, 0);
        assert_eq!(s_blk.soh_q_est_mah, params.q_eff_init_mah);
        assert!((s_blk.bands[2].rho - 0.42).abs() < 1e-12, "reset_soh_learning_state must preserve rho");

        // 5) soh_max_step_pct cap & fallback (0.5 / 2.0 / 3.0 / NaN / Inf / 0.0) with large delta_hw_pct
        for (cfg_step, expected_step) in [
            (0.5, 0.5),
            (2.0, 2.0),
            (3.0, 2.0),
            (f64::NAN, 2.0),
            (f64::INFINITY, 2.0),
            (0.0, 2.0),
        ] {
            let mut p_step = params.clone();
            p_step.soh_max_step_pct = cfg_step;
            let mut st = s.clone(); // currently 80.0%
            st.soh_q_est_mah = 300.0; // target 100.0%
            apply_soh_update(&mut st, true, 10.0, &p_step);
            assert!(
                (st.soh_disp_pct.unwrap() - (80.0 + expected_step)).abs() < 1e-12,
                "cfg_step={cfg_step}: got {:?}",
                st.soh_disp_pct
            );
        }

        // 6) soh_output 7 disqualifying conditions (pure read-only, 0-bit mutation)
        let mut healthy = BmsState::new(prof, &params);
        healthy.soh_q_est_mah = 270.0;
        healthy.soh_update_count = 6;
        healthy.soh_cum_clean_hw_pct = 30;
        healthy.soh_soc_band_mask = 0b011;
        set_soh_healthy_displayed(&mut healthy, 90.0);
        assert_eq!(soh_output(&healthy, &params), (Some(90.0), SohStatus::Calibrated));

        let cases: Vec<(&str, Box<dyn Fn(&mut BmsState)>)> = vec![
            ("1: recovery_blocked=true", Box::new(|st| st.soh_display_recovery_blocked = true)),
            ("2: !is_soh_calibrated", Box::new(|st| st.soh_update_count = 5)),
            ("3: initialized=false", Box::new(|st| st.soh_display_initialized = false)),
            ("4: ever_initialized=false", Box::new(|st| st.soh_display_ever_initialized = false)),
            ("5a: soh_disp_pct=None", Box::new(|st| st.soh_disp_pct = None)),
            ("5b: soh_disp_pct=NaN", Box::new(|st| st.soh_disp_pct = Some(f64::NAN))),
            ("5c: soh_disp_pct out-of-range", Box::new(|st| st.soh_disp_pct = Some(101.0))),
            ("6a: last_valid=None", Box::new(|st| st.soh_display_last_valid_pct = None)),
            ("6b: last_valid=Inf", Box::new(|st| st.soh_display_last_valid_pct = Some(f64::INFINITY))),
            ("6c: last_valid out-of-range", Box::new(|st| st.soh_display_last_valid_pct = Some(10.0))),
            ("7a: bit mismatch", Box::new(|st| st.soh_display_last_valid_pct = Some(89.9))),
            ("7b: soh_q_est_mah NaN", Box::new(|st| st.soh_q_est_mah = f64::NAN)),
        ];
        for (name, mutate) in cases {
            let mut bad = healthy.clone();
            mutate(&mut bad);
            let snap = bad.clone();
            assert_eq!(
                soh_output(&bad, &params),
                (None, SohStatus::Uncalibrated),
                "soh_output must disqualify case: {name}"
            );
            assert!(states_bit_equal(&bad, &snap), "soh_output must be strictly read-only");
        }

        // 7) Overflow & abnormal params non-panic
        for bad_rho_min in [f64::NAN, 1.5, -0.5] {
            let mut p_bad = params.clone();
            p_bad.rho_min = bad_rho_min;
            let mut st = BmsState::new(prof, &p_bad);
            (st, _) = bms_step(&st, &mk_input(1_000, 80, true), &p_bad);
            let (st2, _) = bms_step(&st, &mk_input(2_000, 80, false), &p_bad);
            assert!(st2.bands[0].rho.is_finite());
        }
    }

    #[test]
    fn v226_rev17_migration_v3_to_v4_all_12_cases_and_v5_restore() {
        let params = BmsParams::default();
        let prof = ProfileSnapshot::default();

        // v5 -> v6 migration resets bands & SOH display cleanly and sets needs_hw_resync = true
        let mut v5 = BmsState::new(prof, &params);
        v5.state_schema_version = 5;
        v5.bands[0].update_count = 4;
        v5.bands[0].q_eff_mah = 250.0;
        v5.prev_hw_pct = Some(77);
        set_soh_healthy_displayed(&mut v5, 85.0);
        let mig = try_sanitize_restored_state(v5, prof, &params).unwrap();
        assert_eq!(mig.state_schema_version, 6);
        assert_eq!(mig.bands[0].update_count, 0);
        assert_eq!(mig.bands[0].q_eff_mah, params.q_eff_init_mah);
        assert_eq!(mig.soh_disp_pct, None);
        assert!(!mig.soh_display_recovery_blocked);
        assert!(!mig.soh_display_ever_initialized);
        assert_eq!(mig.soh_cycle_min_hw_pct, Some(77));
        assert!(mig.needs_hw_resync);
        assert_eq!(mig.guard_min_hw_pct, None);

        // Unknown future schema version (> 6) -> Err(UnsupportedSchemaVersion(7))
        let mut future = BmsState::new(prof, &params);
        future.state_schema_version = 7;
        assert_eq!(
            try_sanitize_restored_state(future, prof, &params).unwrap_err(),
            RestoreError::UnsupportedSchemaVersion(7)
        );

        // v2 -> v3 -> v4 -> v5 -> v6 i_ewma_ma 3-condition wireless_discharging check
        let prof_4k = ProfileSnapshot {
            cfg_hz: 4000,
            hyper: true,
            fps20k: true,
            lod_code: 0,
            msync: false,
            sleep_sec: 1800,
            notify_threshold_pct: 20,
            active_dpi: 1600,
        };
        let mut v2_disc = BmsState::new(prof_4k, &params);
        v2_disc.state_schema_version = 2;
        v2_disc.prev_is_connected = false;
        let m_disc = try_sanitize_restored_state(v2_disc, prof_4k, &params).unwrap();
        assert!((m_disc.i_ewma_ma - 8.20).abs() < 1e-9);

        let mut v2_conn = BmsState::new(prof_4k, &params);
        v2_conn.state_schema_version = 2;
        v2_conn.prev_is_connected = true;
        let m_conn = try_sanitize_restored_state(v2_conn, prof_4k, &params).unwrap();
        assert!((m_conn.i_ewma_ma - 23.70).abs() < 1e-9);

        // Panic-zero with corrupt params (min > max, NaN)
        let mut bad_p = params.clone();
        bad_p.q_eff_min_mah = 500.0;
        bad_p.q_eff_max_mah = 100.0;
        bad_p.p_var_min = f64::NAN;
        bad_p.rho_min = 2.0;
        bad_p.f_sleep_max = f64::NAN;
        let v6_in = BmsState::new(prof, &params);
        let res = try_sanitize_restored_state(v6_in, prof, &bad_p).unwrap();
        assert!(res.bands[0].q_eff_mah.is_finite());
        assert!(res.bands[0].p_var.is_finite());
        assert!(res.bands[0].rho.is_finite());
        assert!(res.f_sleep.is_finite());
    }

    #[test]
    fn v226_rev17_charge_eta_on_off_with_retrograde_recovery() {
        let prof = ProfileSnapshot::default();
        let params_off = BmsParams::default();
        let mut params_on = BmsParams::default();
        params_on.flags.enable_cc_cv_charge = true;
        params_on = params_on.with_recomputed_hash();

        let mut s_off = BmsState::new(prof, &params_off);
        let mut s_on = BmsState::new(prof, &params_on);

        // Normal -> retrograde (G0) -> duplicate (G1) -> recovery
        let times = [5_000u64, 10_000, 8_000, 10_000, 15_000, 20_000];
        for &t in &times {
            let inp = mk_input(t, 80, true);
            let (ns_off, o_off) = bms_step(&s_off, &inp, &params_off);
            let (ns_on, o_on) = bms_step(&s_on, &inp, &params_on);
            s_off = ns_off;
            s_on = ns_on;
            assert_eq!(o_off.live_output_digest, o_on.live_output_digest);
            assert_eq!(o_off.z_true.to_bits(), o_on.z_true.to_bits());
            if t == 8_000 || (t == 10_000 && s_on.hid_comm_stalled) {
                assert!(o_on.charge_eta.is_none());
            }
        }
    }

    #[test]
    fn off_pc_external_charge_jump_resyncs_even_in_unplug_guard_and_after_stall() {
        let mut params = BmsParams::default();
        params.post_unplug_min_sec = 2700.0;
        let prof = ProfileSnapshot::default();

        // Case 1: Stale 1% on wake-up followed by 2 Fresh 100% samples while unplug_guard is still active
        let mut s = BmsState::new(prof, &params);
        (s, _) = bms_step(&s, &mk_input(1_000, 1, true), &params);
        s.z_true = 0.0;
        s.session_min_hw_pct = 1;
        s.guard_min_hw_pct = Some(1);
        s.post_unplug_elapsed_sec = 500.0; // still in 2700s guard
        s.h_disp_hours = Some(0.1);

        let (s1, o1) = bms_step(&s, &mk_input(2_000, 100, true), &params);
        assert_eq!(o1.ext_chg_event, Some(ExtChgEvent::Cand));
        let (s2, o2) = bms_step(&s1, &mk_input(3_000, 100, true), &params);
        assert_eq!(o2.ext_chg_event, Some(ExtChgEvent::Confirmed));
        assert_eq!(s2.z_true, 100.0, "2-sample off-PC charge 1%->100%->100% must snap z_true to 100% even in unplug_guard");
        assert_eq!(s2.session_min_hw_pct, 100);
        assert_eq!(s2.guard_min_hw_pct, Some(100));
        assert_eq!(s2.post_unplug_elapsed_sec, 0.0);
        assert!(o2.display_remaining_hours.unwrap_or(0.0) > 1.0, "remaining hours must bypass slew immediately");

        // Case 2: PC stayed awake -> hid_comm_stalled during off-PC charge -> recovery at 100%
        let mut s_st = BmsState::new(prof, &params);
        (s_st, _) = bms_step(&s_st, &mk_input(1_000, 1, true), &params);
        s_st.z_true = 0.0;
        s_st.session_min_hw_pct = 1;
        s_st.hid_comm_stalled = true;
        // Tick 1 (Branch 1 StallRecovery): clears stall, does NOT violate Branch 1 contract
        let (s_st1, _) = bms_step(&s_st, &mk_input(2_000, 100, true), &params);
        assert!(!s_st1.hid_comm_stalled);
        assert_eq!(s_st1.session_min_hw_pct, 1);
        // Tick 2 & 3 (Fresh 2-sample confirm): detects off-PC charge and resyncs
        let (s_st2, o_st2) = bms_step(&s_st1, &mk_input(2_500, 100, true), &params);
        assert_eq!(o_st2.ext_chg_event, Some(ExtChgEvent::Cand));
        let (s_st3, o_st3) = bms_step(&s_st2, &mk_input(3_000, 100, true), &params);
        assert_eq!(o_st3.ext_chg_event, Some(ExtChgEvent::Confirmed));
        assert_eq!(s_st3.z_true, 100.0);
        assert_eq!(s_st3.session_min_hw_pct, 100);
        assert!(o_st3.display_remaining_hours.unwrap_or(0.0) > 1.0);

        // Case 3: Small off-PC top-up (+5%: 90% -> 95% -> 95%) and full top-up (+2%: 98% -> 100% -> 100%) resync
        let mut s_top = BmsState::new(prof, &params);
        (s_top, _) = bms_step(&s_top, &mk_input(1_000, 90, true), &params);
        s_top.post_unplug_elapsed_sec = 9999.0;
        let (s_top1, _) = bms_step(&s_top, &mk_input(2_000, 95, true), &params);
        let (s_top2, o_top2) = bms_step(&s_top1, &mk_input(3_000, 95, true), &params);
        assert_eq!(o_top2.ext_chg_event, Some(ExtChgEvent::Confirmed));
        assert_eq!(s_top2.session_min_hw_pct, 95, "+5% off-PC top-up (90->95->95) must resync");
        assert!((s_top2.z_true - mid_soc(95, &params)).abs() < 0.01);

        let mut s_full = BmsState::new(prof, &params);
        (s_full, _) = bms_step(&s_full, &mk_input(1_000, 98, true), &params);
        s_full.post_unplug_elapsed_sec = 9999.0;
        let (s_full1, _) = bms_step(&s_full, &mk_input(2_000, 100, true), &params);
        let (s_full2, o_full2) = bms_step(&s_full1, &mk_input(3_000, 100, true), &params);
        assert_eq!(o_full2.ext_chg_event, Some(ExtChgEvent::Confirmed));
        assert_eq!(s_full2.session_min_hw_pct, 100, "+2% top-up to 100% (98->100->100) must resync");
        assert_eq!(s_full2.z_true, 100.0);

        // Case 4: Single-sample glitch (50% -> 90% -> 50%) drops cleanly without resync
        let mut s_glitch = BmsState::new(prof, &params);
        (s_glitch, _) = bms_step(&s_glitch, &mk_input(1_000, 50, true), &params);
        s_glitch.post_unplug_elapsed_sec = 9999.0;
        let (sg1, og1) = bms_step(&s_glitch, &mk_input(2_000, 90, true), &params);
        assert_eq!(og1.ext_chg_event, Some(ExtChgEvent::Cand));
        let (sg2, og2) = bms_step(&sg1, &mk_input(3_000, 50, true), &params);
        assert_eq!(og2.ext_chg_event, Some(ExtChgEvent::Drop));
        assert_eq!(sg2.session_min_hw_pct, 50);
    }

    #[test]
    fn v16_g6_param_hash_571_bytes_and_profile_mask_contract() {
        let p = BmsParams::default();
        let (h0, len) = p.compute_param_hash_with_len();
        assert_eq!(len, 571);
        assert_eq!(h0, p.param_hash);

        // Fields 64, 65, 66 must each change the hash
        let mut p64 = p.clone();
        p64.soh_slew_k_per_hw_pct = 0.5;
        assert_ne!(p64.compute_param_hash(), h0);

        let mut p65 = p.clone();
        p65.soh_max_cycle_delta_pct = 4.0;
        assert_ne!(p65.compute_param_hash(), h0);

        let mut p66 = p.clone();
        p66.soh_enabled_profile_mask = 0;
        assert_ne!(p66.compute_param_hash(), h0);

        // Exact-match profile_enable_bit & PHASE_A_ALLOWED_MASK (0x0FC1)
        assert_eq!(PHASE_A_ALLOWED_MASK, 0x0FC1);
        assert_eq!(PHASE_A_FORBIDDEN_MASK, 0x003E);
        assert_eq!(profile_enable_bit(1000, false, false), 1 << 0);
        assert_eq!(profile_enable_bit(1000, true, false), 1 << 1);
        assert_eq!(profile_enable_bit(2000, false, false), 1 << 3);
        assert_eq!(profile_enable_bit(4000, true, true), 1 << 8);
        assert_eq!(profile_enable_bit(8000, true, true), 1 << 11);
        assert_eq!(profile_enable_bit(500, false, false), 0);
        assert_eq!(profile_enable_bit(8000, false, true), 0);

        // validate_candidate_profile_mask (G6 #11)
        assert!(validate_candidate_profile_mask(1 << 11, 1 << 11, true));
        assert!(!validate_candidate_profile_mask(1 << 0, 1 << 0, true)); // missing primary bit 11
        assert!(!validate_candidate_profile_mask(1 << 1, 0x0FFF, false)); // forbidden 1K hyper
        assert!(!validate_candidate_profile_mask(1 << 3, 0x0FFF, false)); // forbidden 2K
        assert!(!validate_candidate_profile_mask(1 << 12, 0xFFFF, false)); // out of VALID_PROFILE_MASK
        assert!(!validate_candidate_profile_mask(1 << 11, 0, true)); // not passed gates
    }

    #[test]
    fn v16_g6_14_numerical_boundary_cases_and_splitmix64_convergence() {
        let mut params = BmsParams::default();
        params.soh_enabled_profile_mask = 1 << 11; // 8000Hz / hyper ON / 20K ON
        let prof = ProfileSnapshot {
            cfg_hz: 8000,
            hyper: true,
            fps20k: true,
            ..ProfileSnapshot::default()
        };

        // Case 1a: count >= 1, band_q_before=140/420, q_meas=120/440 (|e|=20<=35) -> updated & clamped
        for (q_bef, q_m, exp_clamp) in [(140.0, 120.0, 140.0), (420.0, 440.0, 420.0)] {
            let mut s = BmsState::new(prof, &params);
            s.soh_update_count = 1;
            s.soh_q_est_mah = q_bef;
            s.soh_cum_clean_hw_pct = 5;
            s.soh_soc_band_mask = 0b001;
            let upd = soh_estimator_step(&mut s, 8000, true, true, 50, 5, q_m, 6.0, q_bef, true, &params);
            assert!(upd);
            assert_eq!(s.soh_q_est_mah, exp_clamp);
        }

        // Case 1b: count == 0, q_meas=120/440 (out of [140, 420]) -> rejected
        for q_m in [120.0, 440.0] {
            let mut s = BmsState::new(prof, &params);
            let upd = soh_estimator_step(&mut s, 8000, true, true, 50, 5, q_m, 6.0, q_m, true, &params);
            assert!(!upd);
            assert_eq!(s.soh_update_count, 0);
            assert_eq!(s.soh_stable_step_streak, 0);
        }

        // Case 1c: Huber saturation on band side (|e_band| > 35) -> rejected, streak = 0
        let mut s1c = BmsState::new(prof, &params);
        s1c.soh_update_count = 2;
        s1c.soh_stable_step_streak = 2;
        assert!(!soh_estimator_step(&mut s1c, 8000, true, true, 50, 5, 100.0, 6.0, 300.0, true, &params));
        assert_eq!(s1c.soh_stable_step_streak, 0);

        // Case 2: r_meas_raw < 1.0 -> clamped to 1.0, normal update
        let mut p2 = params.clone();
        p2.r_meas_edge_num = 1.0;
        p2.r_meas_model_frac = 0.0;
        let mut s2 = BmsState::new(prof, &p2);
        s2.soh_update_count = 1;
        s2.soh_q_est_mah = 280.0;
        assert!(soh_estimator_step(&mut s2, 8000, true, true, 50, 5, 290.0, 5.0, 280.0, true, &p2));
        assert!(s2.soh_q_est_mah > 280.0 && s2.soh_q_est_mah <= 290.0);

        // Case 3: r_meas_edge_num or r_meas_model_frac NaN / out-of-range -> rejected before max(1.0)
        for (edge_num, frac) in [(f64::NAN, 0.12), (-1.0, 0.12), (1000.0, 0.12), (45.0, f64::NAN), (45.0, 1.5)] {
            let mut p3 = params.clone();
            p3.r_meas_edge_num = edge_num;
            p3.r_meas_model_frac = frac;
            let mut s3 = BmsState::new(prof, &p3);
            s3.soh_update_count = 1;
            s3.soh_stable_step_streak = 2;
            assert!(!soh_estimator_step(&mut s3, 8000, true, true, 50, 5, 290.0, 5.0, 290.0, true, &p3));
            assert_eq!(s3.soh_stable_step_streak, 0);
        }

        // Case 4 & 5 & 6: p_pred bounds, k_min > k_max pair fallback, q_proc_var = NaN/-5.0 fallback
        let mut p456 = params.clone();
        p456.k_min = 0.8;
        p456.k_max = 0.2; // invalid pair -> fallback (0.04, 0.35)
        p456.q_proc_var = f64::NAN; // fallback 1.2
        let mut s456 = BmsState::new(prof, &p456);
        s456.soh_update_count = 1;
        s456.soh_p_var = 10_000.0;
        assert!(soh_estimator_step(&mut s456, 8000, true, true, 50, 5, 295.0, 6.0, 295.0, true, &p456));
        assert!(s456.soh_p_var >= 25.0 && s456.soh_p_var <= 6400.0);

        // Case 7: q_meas <= 0 / NaN or delta_z_anc <= 0 / NaN -> rejected, streak = 0
        for (qm, dz) in [(0.0, 6.0), (f64::NAN, 6.0), (290.0, 0.0), (290.0, f64::NAN)] {
            let mut s7 = BmsState::new(prof, &params);
            s7.soh_update_count = 1;
            s7.soh_stable_step_streak = 2;
            assert!(!soh_estimator_step(&mut s7, 8000, true, true, 50, 5, qm, dz, 290.0, true, &params));
            assert_eq!(s7.soh_stable_step_streak, 0);
        }

        // Case 8: soh_update_count = 1_000_000 / 1_000_001 / u32::MAX -> panic-zero & idempotent sanitize
        for u in [1_000_000u32, 1_000_001, u32::MAX] {
            let mut s8 = BmsState::new(prof, &params);
            s8.soh_update_count = u;
            s8.soh_cum_clean_hw_pct = u;
            s8.soh_soc_band_mask = 0b011;
            s8.soh_stable_step_streak = 10;
            let c1 = try_sanitize_restored_state(s8, prof, &params).unwrap();
            let c2 = try_sanitize_restored_state(c1.clone(), prof, &params).unwrap();
            assert_eq!(c1.soh_update_count, 1_000_000);
            assert!(states_bit_equal(&c1, &c2));
        }

        // Case 9: q/p pair anomalies (6 types) -> finite min <= max
        for (qmin, qmax, pmin, pmax) in [
            (500.0, 100.0, 100.0, 50.0),
            (f64::NAN, 420.0, 25.0, f64::INFINITY),
            (-10.0, 420.0, 0.0, 6400.0),
            (140.0, f64::NEG_INFINITY, f64::NAN, f64::NAN),
            (f64::INFINITY, f64::INFINITY, -1.0, -5.0),
            (140.0, 420.0, 25.0, 6400.0),
        ] {
            let mut p9 = params.clone();
            p9.q_eff_min_mah = qmin;
            p9.q_eff_max_mah = qmax;
            p9.p_var_min = pmin;
            p9.p_var_max = pmax;
            let b = safe_param_bounds(&p9);
            assert!(b.q_min_safe.is_finite() && b.q_max_safe.is_finite() && b.q_min_safe <= b.q_max_safe);
            assert!(b.p_min_safe.is_finite() && b.p_max_safe.is_finite() && b.p_min_safe <= b.p_max_safe);
        }

        // Case 10: v6 multi-field inconsistent restore -> SOH 8 fields reset + Uncalibrated + idempotent
        let mut s10 = BmsState::new(prof, &params);
        s10.soh_update_count = 6;
        s10.soh_cum_clean_hw_pct = 1_000_000; // exceeds 6 * 75 = 450
        s10.soh_soc_band_mask = 0b011;
        s10.soh_stable_step_streak = 100;
        set_soh_healthy_displayed(&mut s10, 92.0);
        let c10a = try_sanitize_restored_state(s10, prof, &params).unwrap();
        let c10b = try_sanitize_restored_state(c10a.clone(), prof, &params).unwrap();
        assert_eq!(c10a.soh_update_count, 0);
        assert_eq!(soh_output(&c10a, &params), (None, SohStatus::Uncalibrated));
        assert!(c10a.soh_display_recovery_blocked);
        assert!(states_bit_equal(&c10a, &c10b));

        // Case 12: streak counterexample (2 stable -> non-judged -> failed judged -> 1 stable < 3 -> +2 stable -> unlocked)
        let mut s12 = BmsState::new(prof, &params);
        s12.soh_q_est_mah = 280.0;
        s12.soh_p_var = 200.0;
        s12.soh_update_count = 5;
        s12.soh_cum_clean_hw_pct = 25;
        s12.soh_soc_band_mask = 0b011;
        // 2 stable steps
        assert!(soh_estimator_step(&mut s12, 8000, true, true, 50, 5, 282.0, 6.0, 282.0, true, &params));
        assert!(soh_estimator_step(&mut s12, 8000, true, true, 45, 5, 281.0, 6.0, 281.0, true, &params));
        assert_eq!(s12.soh_stable_step_streak, 2);
        // Failed judged resets streak to 0
        assert!(!soh_estimator_step(&mut s12, 8000, true, true, 40, 5, 281.0, 6.0, 281.0, false, &params));
        assert_eq!(s12.soh_stable_step_streak, 0);
        // 1 stable step -> streak == 1 < 3 -> still cannot unlock display
        assert!(soh_estimator_step(&mut s12, 8000, true, true, 35, 5, 281.0, 6.0, 281.0, true, &params));
        assert_eq!(s12.soh_stable_step_streak, 1);
        apply_soh_update(&mut s12, true, 5.0, &params);
        assert_eq!(s12.soh_disp_pct, None);
        // 2 more consecutive stable steps -> streak == 3 -> unlocks display!
        assert!(soh_estimator_step(&mut s12, 8000, true, true, 30, 5, 281.0, 6.0, 281.0, true, &params));
        assert!(soh_estimator_step(&mut s12, 8000, true, true, 25, 5, 281.0, 6.0, 281.0, true, &params));
        assert_eq!(s12.soh_stable_step_streak, 3);
        apply_soh_update(&mut s12, true, 5.0, &params);
        assert!(s12.soh_disp_pct.is_some());

        // G2 SplitMix64 + Box-Muller deterministic non-deadlock convergence check (300 mAh & 200 mAh)
        for q_true in [300.0_f64, 200.0_f64] {
            let mut seed: u64 = 0x5EED_2026_1127;
            let mut next_u = || -> f64 {
                seed = seed.wrapping_add(0x9E37_79B9_7F4A_7C15);
                let mut z = (seed ^ (seed >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
                z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
                let out = z ^ (z >> 31);
                ((out >> 11) as f64 + 0.5) / (1u64 << 53) as f64
            };
            let mut st = BmsState::new(prof, &params);
            let mut unlocked = false;
            for edge_idx in 0..14 {
                let u1 = next_u();
                let u2 = next_u();
                let r = (-2.0 * u1.ln()).sqrt();
                let th = 2.0 * std::f64::consts::PI * u2;
                let z0 = r * th.cos();
                let q_meas = q_true + 8.0 * z0;
                let hw = 85u8.saturating_sub((edge_idx * 5) as u8).max(15);
                let upd = soh_estimator_step(&mut st, 8000, true, true, hw, 5, q_meas, 6.0, q_meas, true, &params);
                apply_soh_update(&mut st, upd, 5.0, &params);
                if st.soh_disp_pct.is_some() {
                    unlocked = true;
                }
            }
            assert!(unlocked, "SplitMix64 convergence must unlock display for Q_true={q_true}");
            assert!((st.soh_q_est_mah - q_true).abs() < 15.0, "Q_est={} too far from {q_true}", st.soh_q_est_mah);
        }
    }

    #[test]
    fn v16_two_plane_split_display_resync_and_external_charge_sync() {
        let mut params = BmsParams::default();
        params.post_unplug_min_sec = 2700.0;
        let prof = ProfileSnapshot::default();

        // 1a) Wake cache 80% -> 60% -> 61% DisplayResync candidate replacement (P0-2)
        let mut s = BmsState::new(prof, &params);
        (s, _) = bms_step(&s, &mk_input(1_000, 80, true), &params);
        s.needs_hw_resync = true;
        s.z_true = 80.0;
        let (s1, o1) = bms_step(&s, &mk_input(2_000, 80, true), &params);
        assert_eq!(s1.resync_cand_hw_pct, Some(80));
        assert!(!o1.display_resync_event);
        // Mismatch 80% -> 60% replaces candidate with 60%
        let (s2, o2) = bms_step(&s1, &mk_input(3_000, 60, true), &params);
        assert_eq!(s2.resync_cand_hw_pct, Some(60));
        assert!(s2.needs_hw_resync);
        assert!(!o2.display_resync_event);
        // Next sample 61% (abs_diff(60, 61) == 1 <= 2) confirms DisplayResync!
        let (s3, o3) = bms_step(&s2, &mk_input(4_000, 61, true), &params);
        assert!(o3.display_resync_event);
        assert!(!s3.needs_hw_resync);
        assert_eq!(s3.resync_cand_hw_pct, None);
        assert!((s3.z_true - mid_soc(61, &params)).abs() < 1e-12);

        // 1b) Wake cache 1% -> 100% -> 100% when session drained to 1%: ExternalChargeSync wins over DisplayResync (P0-3)
        let mut sw = BmsState::new(prof, &params);
        (sw, _) = bms_step(&sw, &mk_input(1_000, 1, true), &params);
        sw.needs_hw_resync = true;
        sw.z_true = 1.0;
        let (sw1, _) = bms_step(&sw, &mk_input(2_000, 1, true), &params);
        assert_eq!(sw1.resync_cand_hw_pct, Some(1));
        let (sw2, ow2) = bms_step(&sw1, &mk_input(3_000, 100, true), &params);
        assert_eq!(ow2.ext_chg_event, Some(ExtChgEvent::Cand));
        assert_eq!(sw2.resync_cand_hw_pct, Some(100));
        let (sw3, ow3) = bms_step(&sw2, &mk_input(4_000, 100, true), &params);
        assert_eq!(ow3.ext_chg_event, Some(ExtChgEvent::Confirmed));
        assert!(!ow3.display_resync_event);
        assert!(!sw3.needs_hw_resync);
        assert_eq!(sw3.z_true, 100.0);

        // 2) Same-tick priority (P0-3): ExternalChargeSync wins over DisplayResync (no double execution)
        let mut s_both = BmsState::new(prof, &params);
        (s_both, _) = bms_step(&s_both, &mk_input(1_000, 20, true), &params);
        s_both.needs_hw_resync = true;
        s_both.resync_cand_hw_pct = Some(90);
        s_both.resync_cand_mono_ms = Some(1_000);
        s_both.ext_chg_cand_hw_pct = Some(90);
        s_both.ext_chg_cand_base_hw_pct = Some(20);
        s_both.ext_chg_cand_mono_ms = Some(1_000);
        s_both.soh_stable_step_streak = 4;
        s_both.soh_update_count = 7;
        let (sb_next, ob_next) = bms_step(&s_both, &mk_input(2_000, 90, true), &params);
        assert_eq!(ob_next.ext_chg_event, Some(ExtChgEvent::Confirmed));
        assert!(!ob_next.display_resync_event, "DisplayResync must NOT double-fire when ExternalChargeSync confirms");
        assert!(!sb_next.needs_hw_resync);
        assert_eq!(sb_next.resync_cand_hw_pct, None);
        assert_eq!(sb_next.soh_stable_step_streak, 0, "ExternalChargeSync must reset streak");
        assert_eq!(sb_next.soh_update_count, 7, "ExternalChargeSync must preserve cumulative SOH count");

        // 3) Guard 3-step order: 100 -> 99 -> 100 (+1%) does NOT trigger; 100 -> 85 -> 95 -> 95 DOES trigger
        let mut s_g = BmsState::new(prof, &params);
        let mut chg_in = mk_input(1_000, 100, true);
        chg_in.is_charging = true;
        chg_in.is_wired = true;
        (s_g, _) = bms_step(&s_g, &chg_in, &params);
        // Unplug (Priority 7)
        (s_g, _) = bms_step(&s_g, &mk_input(2_000, 100, true), &params);
        assert_eq!(s_g.guard_min_hw_pct, Some(100));
        // 100 -> 99 -> 100 (+1% < +2%) must NOT trigger
        (s_g, _) = bms_step(&s_g, &mk_input(3_000, 99, true), &params);
        assert_eq!(s_g.guard_min_hw_pct, Some(99));
        let (s_g2, o_g2) = bms_step(&s_g, &mk_input(4_000, 100, true), &params);
        assert_eq!(o_g2.ext_chg_event, None);
        // Drop to 85% then external charge to 95% -> 95%
        let (s_g3, _) = bms_step(&s_g2, &mk_input(5_000, 85, true), &params);
        assert_eq!(s_g3.guard_min_hw_pct, Some(85));
        let (s_g4, o_g4) = bms_step(&s_g3, &mk_input(6_000, 95, true), &params);
        assert_eq!(o_g4.ext_chg_event, Some(ExtChgEvent::Cand));
        let (s_g5, o_g5) = bms_step(&s_g4, &mk_input(7_000, 95, true), &params);
        assert_eq!(o_g5.ext_chg_event, Some(ExtChgEvent::Confirmed));
        assert_eq!(s_g5.session_min_hw_pct, 95);
        assert_eq!(s_g5.guard_min_hw_pct, Some(95));

        // 4) Branch 3b (Stale) breaks DisplayResync cand while retaining ExternalChargeSync cand within 30s
        let mut s_st = BmsState::new(prof, &params);
        (s_st, _) = bms_step(&s_st, &mk_input(1_000, 50, true), &params);
        s_st.needs_hw_resync = true;
        s_st.resync_cand_hw_pct = Some(80);
        s_st.resync_cand_mono_ms = Some(1_000);
        s_st.ext_chg_cand_hw_pct = Some(80);
        s_st.ext_chg_cand_base_hw_pct = Some(50);
        s_st.ext_chg_cand_mono_ms = Some(1_000);
        (s_st, _) = bms_step(&s_st, &mk_input(12_000, 80, false), &params);
        // At 19_000: age from last_valid_hid (1_000) is 18_000ms (> 16_000ms fresh_limit, <= 25_000ms timeout -> Branch 3b)
        let (s_st_after, _) = bms_step(&s_st, &mk_input(19_000, 80, true), &params);
        assert_eq!(s_st_after.resync_cand_hw_pct, None, "Branch 3b must break DisplayResync continuity");
        assert_eq!(s_st_after.ext_chg_cand_hw_pct, Some(80), "Branch 3b must retain ExternalChargeSync cand within 30s");

        // 5) Priority 4 107-minute sleep test (P1-6): elapsed=340.0s + 6423.549s == 6763.549s
        let mut s_slp = BmsState::new(prof, &params);
        (s_slp, _) = bms_step(&s_slp, &mk_input(1_000, 90, true), &params);
        s_slp.post_unplug_elapsed_sec = 340.0;
        s_slp.post_unplug_mah = 1.25;
        s_slp.guard_min_hw_pct = Some(90);
        let (s_slp_after, _) = bms_step(&s_slp, &mk_input(1_000 + 6_423_549, 90, true), &params);
        assert!((s_slp_after.post_unplug_elapsed_sec - 6763.549).abs() < 1e-6);
        assert!((s_slp_after.post_unplug_mah - 1.25).abs() < 1e-12, "Priority 4 must not modify post_unplug_mah");
        assert!(!is_in_unplug_guard(&s_slp_after, &params));
        assert_eq!(s_slp_after.guard_min_hw_pct, None);
        assert!(s_slp_after.needs_hw_resync);

        // 6) Priority 6 (Wired non-charging) discards candidates & sets needs_hw_resync = true (P1-5)
        let mut s_w = BmsState::new(prof, &params);
        (s_w, _) = bms_step(&s_w, &mk_input(1_000, 80, true), &params);
        s_w.resync_cand_hw_pct = Some(80);
        s_w.resync_cand_mono_ms = Some(1_000);
        s_w.needs_hw_resync = false;
        let mut wired_in = mk_input(2_000, 80, true);
        wired_in.is_wired = true;
        wired_in.is_charging = false;
        let (s_w_after, _) = bms_step(&s_w, &wired_in, &params);
        assert!(s_w_after.needs_hw_resync);
        assert_eq!(s_w_after.resync_cand_hw_pct, None);
        assert_eq!(s_w_after.ext_chg_cand_hw_pct, None);

        // 7) Priority 5 (PC charging) resets soh_stable_step_streak = 0 while preserving cumulative history
        let mut s_chg = BmsState::new(prof, &params);
        (s_chg, _) = bms_step(&s_chg, &mk_input(1_000, 80, true), &params);
        s_chg.soh_stable_step_streak = 5;
        s_chg.soh_update_count = 8;
        s_chg.soh_cum_clean_hw_pct = 40;
        s_chg.soh_soc_band_mask = 0b011;
        let mut chg_in2 = mk_input(2_000, 96, true);
        chg_in2.is_charging = true;
        chg_in2.is_wired = true;
        let (s_chg_after, _) = bms_step(&s_chg, &chg_in2, &params);
        assert_eq!(s_chg_after.soh_stable_step_streak, 0);
        assert_eq!(s_chg_after.soh_update_count, 8);
        assert_eq!(s_chg_after.soh_cum_clean_hw_pct, 40);
        assert_eq!(s_chg_after.soh_soc_band_mask, 0b011);
        assert_eq!(s_chg_after.soh_cycle_cum_delta_pct, 0.0);
    }

    #[test]
    fn hot_swap_battery_large_jump_resyncs_cleanly_without_low_confidence_or_kalman_corruption() {
        let mut params = BmsParams::default();
        params.hot_swap_battery = true;
        params.flags.enable_lipo_knots = false;
        let prof = ProfileSnapshot::default();
        let cur_band = band_key(prof.cfg_hz, prof.hyper);
        let idx = cur_band as usize;

        // 1) Branch 3a (Fresh): discharge down to 30%, establish active anchor & Locked confidence,
        // then swap in a fresh cell (30% -> 95%, +65% >= 20%)
        let mut s = BmsState::new(prof, &params);
        (s, _) = bms_step(&s, &mk_input(1_000, 32, true), &params);
        s.bands[idx].q_eff_mah = 280.0;
        s.bands[idx].update_count = 3;
        s.confidence = Confidence::Locked;
        s.consec_anom_count = 1;
        // Exact -1 step 32 -> 31 -> 30 to arm an EdgeAnchor
        (s, _) = bms_step(&s, &mk_input(2_000, 31, true), &params);
        (s, _) = bms_step(&s, &mk_input(3_000, 30, true), &params);
        assert!(s.anchor.is_some());
        assert_eq!(s.session_min_hw_pct, 30);
        let q_before = s.bands[idx].q_eff_mah;
        let p_before = s.bands[idx].p_var;

        let (s_swap, o_swap) = bms_step(&s, &mk_input(4_000, 95, true), &params);
        assert!(o_swap.display_resync_event);
        assert_eq!(o_swap.ext_chg_event, None);
        assert_eq!(s_swap.session_min_hw_pct, 95);
        assert!(s_swap.anchor.is_none());
        assert!((s_swap.z_true - z_target_for_hw(95, &params)).abs() < 1e-6);
        assert_eq!(s_swap.confidence, Confidence::Locked);
        assert_eq!(s_swap.consec_anom_count, 0);
        assert_eq!(s_swap.bands[idx].q_eff_mah, q_before);
        assert_eq!(s_swap.bands[idx].p_var, p_before);
        assert!(!o_swap.kalman_updated);
        assert!(!o_swap.kalman_judged);

        // Next tick drops 95 -> 94: fresh session tracks cleanly without Low confidence
        let (s_after, o_after) = bms_step(&s_swap, &mk_input(5_000, 94, true), &params);
        assert_eq!(s_after.session_min_hw_pct, 94);
        assert_eq!(s_after.confidence, Confidence::Locked);
        assert_eq!(s_after.bands[idx].q_eff_mah, q_before);
        assert!(!o_after.kalman_updated);

        // 2) Small rebound (+5% < 20%) does NOT trigger immediate hot-swap resync
        let (s_small, o_small) = bms_step(&s, &mk_input(4_000, 35, true), &params);
        assert!(!o_small.display_resync_event);
        assert_eq!(s_small.session_min_hw_pct, 30);

        // 3) Branch 3b (Stale: 16s < age <= 25s) with >= 20% jump also resyncs cleanly
        let mut s_stale = s.clone();
        s_stale.last_valid_hid_mono_ms = Some(3_000);
        s_stale.last_mono_ms = Some(20_000);
        let (s_stale_after, o_stale_after) =
            bms_step(&s_stale, &mk_input(21_000, 100, true), &params);
        assert!(o_stale_after.display_resync_event);
        assert_eq!(s_stale_after.session_min_hw_pct, 100);
        assert!(s_stale_after.anchor.is_none());
        assert!((s_stale_after.z_true - z_target_for_hw(100, &params)).abs() < 1e-6);
        assert_eq!(s_stale_after.bands[idx].q_eff_mah, q_before);

        // 4) Branch 1 (StallRecovery) with >= 20% jump also resyncs cleanly
        let mut s_stall = s.clone();
        s_stall.hid_comm_stalled = true;
        let (s_stall_after, o_stall_after) =
            bms_step(&s_stall, &mk_input(4_000, 90, true), &params);
        assert!(o_stall_after.display_resync_event);
        assert_eq!(s_stall_after.session_min_hw_pct, 90);
        assert!(s_stall_after.anchor.is_none());
        assert!((s_stall_after.z_true - z_target_for_hw(90, &params)).abs() < 1e-6);
        assert_eq!(s_stall_after.bands[idx].q_eff_mah, q_before);
    }

    #[test]
    fn wireless_only_ignores_false_wired_and_charging_signals() {
        let mut params = BmsParams::default();
        params.wireless_only = true;
        params.flags.enable_cc_cv_charge = true;
        params.flags.enable_lipo_knots = false;
        let prof = ProfileSnapshot::default();

        let mut s = BmsState::new(prof, &params);
        (s, _) = bms_step(&s, &mk_input(1_000, 80, true), &params);
        let charge_model_before = s.charge_eta.to_persisted();

        // Inject bogus wired + charging flags during wireless discharge
        let mut bogus = mk_input(2_000, 79, true);
        bogus.is_wired = true;
        bogus.is_charging = true;
        let (s2, o2) = bms_step(&s, &bogus, &params);

        // BMS must stay in wireless discharge mode, never entering Priority 5/6/7
        assert!(!s2.prev_is_wired);
        assert!(!s2.prev_is_charging);
        assert_eq!(s2.session_min_hw_pct, 79);
        assert!(o2.raw_remaining_hours.is_some());
        assert!(!is_in_unplug_guard(&s2, &params));

        // ChargeEta must stay Inactive and never corrupt or request persist
        let chg = o2.charge_eta.expect("charge_eta output present when flag enabled");
        assert_eq!(chg.status, crate::charge_eta::ChargeStatus::Inactive);
        assert!(!chg.persist_request);
        assert!(!s2.charge_eta.session_active);
        assert_eq!(s2.charge_eta.to_persisted(), charge_model_before);
    }

    #[test]
    fn normal_mouse_non_regression_without_wireless_only_or_hot_swap() {
        let params = BmsParams::default();
        assert!(!params.wireless_only);
        assert!(!params.hot_swap_battery);
        let (_, len) = params.compute_param_hash_with_len();
        assert_eq!(len, 571);

        let prof = ProfileSnapshot::default();
        let mut s = BmsState::new(prof, &params);
        (s, _) = bms_step(&s, &mk_input(1_000, 30, true), &params);

        // Normal mouse: +65% jump on 1st sample is only ExternalChargeSync Cand, NOT immediate hot-swap resync
        let (s1, o1) = bms_step(&s, &mk_input(2_000, 95, true), &params);
        assert_eq!(o1.ext_chg_event, Some(ExtChgEvent::Cand));
        assert!(!o1.display_resync_event);
        assert_eq!(s1.session_min_hw_pct, 30);

        // Normal mouse: wired + charging still enters Priority 5 charging state
        let mut chg_in = mk_input(3_000, 95, true);
        chg_in.is_wired = true;
        chg_in.is_charging = true;
        let (s2, o2) = bms_step(&s1, &chg_in, &params);
        assert!(s2.prev_is_wired);
        assert!(s2.prev_is_charging);
        assert!(o2.raw_remaining_hours.is_none());
    }
}
