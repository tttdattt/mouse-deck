//! MAYA DECK Virtual BMS — ChargeEta v1.22 Pure Functional Core (`charge_eta.rs`)
//!
//! Strictly adheres to `ChargeEta v1.22` (AI #2 Final Freeze Go):
//! - Zero internal clock, I/O, heap allocation, or floating-point math in core step
//!   (IPC boundary `confidence_pct: Option<f64>` conversion is the only exception).
//! - Write-Only Sink relative to discharge BMS (never modifies Kalman, q_eff, h_disp_hours).
//! - Fixed-point integer arithmetic (`u32`/`u64`/`i64`/`i128`/`u128`) with rounding.

use serde::{Deserialize, Serialize};
use std::path::Path;

pub const MAX_ETA_MS: u64 = 86_400_000;
pub const MAX_SLEW_DT_MS: u64 = 30_000;
pub const HID_STALE_MS: u64 = 30_000;
pub const STOP_DEBOUNCE_MS: u64 = 5_000;
pub const WARMUP_MS: u64 = 60_000;
pub const MODEL_VERSION: u16 = 1;
pub const CALIBRATION_VERSION: u16 = 1;

// provisional: 0..80% calibrated from real LAMZU MAYA log (17-21s/% at 38-40%),
// 80..100% CV taper and tail_ms are provisional until full-charge log calibration.
pub const INITIAL_SHAPE_MS: [u32; 20] = [
    20_000, 20_000, 20_000, 20_000, // 0..20%
    20_000, 20_000, 20_000, 20_000, // 20..40%
    20_000, 20_000, 20_000, 20_000, // 40..60%
    20_000, 20_000, 20_000, 20_000, // 60..80%
    32_000, 32_000,                 // 80..90% (provisional)
    50_000,                         // 90..95% (provisional)
    85_000,                         // 95..100% (provisional)
];
pub const INITIAL_TAIL_MS: u32 = 300_000; // provisional (5 min)

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum ChargeStatus {
    Inactive,
    Calibrating,
    Estimating,
    Finishing,
    Done,
    Paused,
}

impl ChargeStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Inactive => "Inactive",
            Self::Calibrating => "Calibrating",
            Self::Estimating => "Estimating",
            Self::Finishing => "Finishing",
            Self::Done => "Done",
            Self::Paused => "Paused",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum PauseReason {
    Contradiction,
    NotCharging,
    Suspended,
    Stalled,
}

impl PauseReason {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Contradiction => "Contradiction",
            Self::NotCharging => "NotCharging",
            Self::Suspended => "Suspended",
            Self::Stalled => "Stalled",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum DoneReason {
    None,
    FullObserved,
    Inferred98,
    AlreadyFull,
    InferredTimeout,
}

impl DoneReason {
    pub fn as_opt_str(self) -> Option<&'static str> {
        match self {
            Self::None => None,
            Self::FullObserved => Some("FullObserved"),
            Self::Inferred98 => Some("Inferred98"),
            Self::AlreadyFull => Some("AlreadyFull"),
            Self::InferredTimeout => Some("InferredTimeout"),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum LearnExcludedReason {
    PhaseUnknown,
    Warmup,
    ZeroDuration,
    StalledLimit,
    MaxDuration,
    PreviousStalled,
    PreviousSuspended,
    PreviousContradiction,
    NotWired,
    NotCharging,
    DoneLatched,
    NonIncreasingSoc,
    InvalidSoc,
    ZeroPrior,
    ActiveRatio,
    OutOfRange,
    NoTransition,
}

impl LearnExcludedReason {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::PhaseUnknown => "PhaseUnknown",
            Self::Warmup => "Warmup",
            Self::ZeroDuration => "ZeroDuration",
            Self::StalledLimit => "StalledLimit",
            Self::MaxDuration => "MaxDuration",
            Self::PreviousStalled => "PreviousStalled",
            Self::PreviousSuspended => "PreviousSuspended",
            Self::PreviousContradiction => "PreviousContradiction",
            Self::NotWired => "NotWired",
            Self::NotCharging => "NotCharging",
            Self::DoneLatched => "DoneLatched",
            Self::NonIncreasingSoc => "NonIncreasingSoc",
            Self::InvalidSoc => "InvalidSoc",
            Self::ZeroPrior => "ZeroPrior",
            Self::ActiveRatio => "ActiveRatio",
            Self::OutOfRange => "OutOfRange",
            Self::NoTransition => "NoTransition",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ChargeEtaInput {
    pub mono_ms: u64,
    pub wall_ms: i64,
    pub is_connected: bool,
    pub is_wired: bool,
    pub is_charging: bool,
    pub wireless_only: bool,
    pub hid_sample_arrived: bool,
    pub hid_ok: bool,
    pub raw_hw_pct: u8,
    pub cum_active_us: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PersistedChargeModel {
    pub shape_ms_per_pct: [u32; 20],
    pub sample_count: [u32; 20],
    pub tail_ms: u32,
    pub tail_count: u32,
    pub model_version: u16,
    pub calibration_version: u16,
}

impl Default for PersistedChargeModel {
    fn default() -> Self {
        Self {
            shape_ms_per_pct: INITIAL_SHAPE_MS,
            sample_count: [0; 20],
            tail_ms: INITIAL_TAIL_MS,
            tail_count: 0,
            model_version: MODEL_VERSION,
            calibration_version: CALIBRATION_VERSION,
        }
    }
}

impl PersistedChargeModel {
    /// Scales the baseline MAYA (~48.25 min) charge shape for a new device's typical full-charge
    /// duration when no persisted `charge_eta_model_<kind>.json` exists on disk yet.
    pub fn from_typical_charge_minutes(typical_minutes: Option<u16>) -> Self {
        let Some(mins) = typical_minutes.filter(|&m| m >= 15 && m <= 600) else {
            return Self::default();
        };
        let scale = (mins as f64 / 48.25).clamp(0.5, 2.8);
        let mut model = Self::default();
        for b in 0..20 {
            let (lo, hi) = bucket_clamp_bounds(b);
            let scaled = ((INITIAL_SHAPE_MS[b] as f64) * scale).round() as u32;
            model.shape_ms_per_pct[b] = scaled.clamp(lo, hi);
        }
        let scaled_tail = ((INITIAL_TAIL_MS as f64) * scale).round() as u32;
        model.tail_ms = scaled_tail.clamp(30_000, 3_600_000);
        model
    }

    pub fn is_valid(&self) -> bool {
        if self.model_version != MODEL_VERSION || self.calibration_version != CALIBRATION_VERSION {
            return false;
        }
        if self.tail_ms < 30_000 || self.tail_ms > 3_600_000 {
            return false;
        }
        for b in 0..20 {
            let (lo, hi) = bucket_clamp_bounds(b);
            if self.shape_ms_per_pct[b] < lo || self.shape_ms_per_pct[b] > hi {
                return false;
            }
        }
        true
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ChargeEtaState {
    // Persistent model
    pub shape_ms_per_pct: [u32; 20],
    pub sample_count: [u32; 20],
    pub tail_ms: u32,
    pub tail_count: u32,
    pub model_version: u16,
    pub calibration_version: u16,

    // Volatile session state
    pub session_active: bool,
    pub init_pending: bool,
    pub k_reconnect_pending: bool,
    pub session_start_mono_ms: u64,
    pub charge_cycle_start_mono_ms: u64,
    pub k_session_q: u32,
    pub k_window_anchor_q: u32,
    pub k_window_mono_ms: u64,
    pub last_session_k_q: u32,
    pub last_session_end_mono_ms: Option<u64>,
    pub last_session_pct: u8,
    pub raw_hw_pct: u8,
    pub accepted_hw_pct: u8,
    pub prev_accepted_hw_pct: u8,
    pub max_hw_pct: u8,
    pub step_start_mono_ms: u64,
    pub step_active_ms: u64,
    pub tail_start_mono_ms: Option<u64>,
    pub finishing_start_mono_ms: Option<u64>,
    pub charge_stop_candidate_mono_ms: Option<u64>,
    pub charge_started_observed: bool,
    pub full_observed: bool,
    pub tail_measurable: bool,
    pub tail_had_gap: bool,
    pub tail_resumed_debounce: bool,
    pub done_latched: bool,
    pub tail_updated_this_session: bool,
    pub done_reason: DoneReason,
    pub prev_pause_reason: Option<PauseReason>,
    pub valid_transitions: u32,
    pub phase_unknown: bool,
    pub hid_awaiting_resync: bool,
    pub prev_cum_active_us: Option<u64>,
    pub drop_detect_mono_ms: Option<u64>,
    pub drop_stable_count: u8,
    pub drop_candidate_pct: u8,
    pub jump_stable_count: u8,
    pub jump_candidate_pct: u8,
    pub prev_tick_mono_ms: Option<u64>,
    pub prev_tick_wall_ms: Option<i64>,
    pub last_hid_mono_ms: Option<u64>,
    pub prev_is_charging: bool,
    pub disp_eta_ms: Option<u64>,
    pub prev_status: ChargeStatus,
    pub learn_excluded_reason: Option<LearnExcludedReason>,
}

impl Default for ChargeEtaState {
    fn default() -> Self {
        Self::from_persisted(PersistedChargeModel::default())
    }
}

impl ChargeEtaState {
    pub fn from_persisted(m: PersistedChargeModel) -> Self {
        let model = if m.is_valid() {
            m
        } else {
            PersistedChargeModel::default()
        };
        Self {
            shape_ms_per_pct: model.shape_ms_per_pct,
            sample_count: model.sample_count,
            tail_ms: model.tail_ms,
            tail_count: model.tail_count,
            model_version: model.model_version,
            calibration_version: model.calibration_version,
            session_active: false,
            init_pending: true,
            k_reconnect_pending: false,
            session_start_mono_ms: 0,
            charge_cycle_start_mono_ms: 0,
            k_session_q: 10_000,
            k_window_anchor_q: 10_000,
            k_window_mono_ms: 0,
            last_session_k_q: 10_000,
            last_session_end_mono_ms: None,
            last_session_pct: 0,
            raw_hw_pct: 0,
            accepted_hw_pct: 0,
            prev_accepted_hw_pct: 0,
            max_hw_pct: 0,
            step_start_mono_ms: 0,
            step_active_ms: 0,
            tail_start_mono_ms: None,
            finishing_start_mono_ms: None,
            charge_stop_candidate_mono_ms: None,
            charge_started_observed: false,
            full_observed: false,
            tail_measurable: false,
            tail_had_gap: false,
            tail_resumed_debounce: false,
            done_latched: false,
            tail_updated_this_session: false,
            done_reason: DoneReason::None,
            prev_pause_reason: None,
            valid_transitions: 0,
            phase_unknown: true,
            hid_awaiting_resync: false,
            prev_cum_active_us: None,
            drop_detect_mono_ms: None,
            drop_stable_count: 0,
            drop_candidate_pct: 0,
            jump_stable_count: 0,
            jump_candidate_pct: 0,
            prev_tick_mono_ms: None,
            prev_tick_wall_ms: None,
            last_hid_mono_ms: None,
            prev_is_charging: false,
            disp_eta_ms: None,
            prev_status: ChargeStatus::Inactive,
            learn_excluded_reason: None,
        }
    }

    pub fn to_persisted(&self) -> PersistedChargeModel {
        PersistedChargeModel {
            shape_ms_per_pct: self.shape_ms_per_pct,
            sample_count: self.sample_count,
            tail_ms: self.tail_ms,
            tail_count: self.tail_count,
            model_version: self.model_version,
            calibration_version: self.calibration_version,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ChargeDiagRow {
    pub mono_ms: u64,
    pub wall_ms: i64,
    pub charge_status: ChargeStatus,
    pub pause_reason: Option<PauseReason>,
    pub done_reason: DoneReason,
    pub raw_hw_pct: u8,
    pub accepted_hw_pct: u8,
    pub max_hw_pct: u8,
    pub disp_eta_ms: Option<u64>,
    pub estimated_charge_minutes: Option<u32>,
    pub confidence_pct: Option<u8>,
    pub k_session_q: u32,
    pub valid_transitions: u32,
    pub phase_unknown: bool,
    pub step_elapsed_ms: u64,
    pub tail_elapsed_ms: u64,
    pub learn_excluded_reason: Option<LearnExcludedReason>,
}

#[derive(Clone, Copy, Debug)]
pub struct ChargeEtaOutput {
    pub status: ChargeStatus,
    pub pause_reason: Option<PauseReason>,
    pub done_reason: DoneReason,
    pub estimated_charge_minutes: Option<u32>,
    pub confidence_pct: Option<f64>,
    pub persist_request: bool,
    pub diag_row: Option<ChargeDiagRow>,
}

#[inline]
pub fn bucket_clamp_bounds(b: usize) -> (u32, u32) {
    let init = INITIAL_SHAPE_MS[b] as u64;
    if b <= 15 {
        (((init * 3) / 10) as u32, (init * 3) as u32)
    } else {
        ((init / 10) as u32, (init * 10) as u32)
    }
}

#[inline]
pub fn scaled_step_u128(eval_shape: &[u32; 20], bucket: usize, k_session_q: u32) -> u128 {
    (((eval_shape[bucket] as u128) * (k_session_q as u128)) + 5_000) / 10_000
}

#[derive(Clone, Copy)]
struct PavaBlock {
    start: usize,
    end: usize,
    weighted_sum: u128,
    weight_sum: u128,
}

/// Ascending non-decreasing weighted PAVA on evaluation copy buckets `15..=19` (75..100%).
pub fn build_eval_shape(state: &ChargeEtaState) -> [u32; 20] {
    let mut eval = state.shape_ms_per_pct;
    let mut blocks = [PavaBlock {
        start: 0,
        end: 0,
        weighted_sum: 0,
        weight_sum: 1,
    }; 5];
    let mut len = 0usize;

    for b in 15..=19 {
        let w = state.sample_count[b].max(2) as u128;
        let v = eval[b] as u128;
        blocks[len] = PavaBlock {
            start: b,
            end: b,
            weighted_sum: v * w,
            weight_sum: w,
        };
        len += 1;

        while len >= 2 {
            let left = blocks[len - 2];
            let right = blocks[len - 1];
            // Violation when left_avg > right_avg: left.weighted_sum * right.weight_sum > right.weighted_sum * left.weight_sum
            if left.weighted_sum * right.weight_sum > right.weighted_sum * left.weight_sum {
                blocks[len - 2] = PavaBlock {
                    start: left.start,
                    end: right.end,
                    weighted_sum: left.weighted_sum + right.weighted_sum,
                    weight_sum: left.weight_sum + right.weight_sum,
                };
                len -= 1;
            } else {
                break;
            }
        }
    }

    let mut prev_val = 0u32;
    for blk in blocks.iter().take(len) {
        let rounded = ((blk.weighted_sum + (blk.weight_sum / 2)) / blk.weight_sum) as u32;
        let mono_val = rounded.max(prev_val);
        prev_val = mono_val;
        for b in blk.start..=blk.end {
            eval[b] = mono_val;
        }
    }
    eval
}

/// Resets all volatile fields when `enable_cc_cv_charge` transitions OFF -> ON.
pub fn charge_eta_on_enable(state: &mut ChargeEtaState) {
    let persisted = state.to_persisted();
    *state = ChargeEtaState::from_persisted(persisted);
    state.hid_awaiting_resync = true;
}

fn reset_session_volatile(state: &mut ChargeEtaState) {
    state.session_active = false;
    state.init_pending = true;
    state.k_reconnect_pending = false;
    state.session_start_mono_ms = 0;
    state.charge_cycle_start_mono_ms = 0;
    state.raw_hw_pct = 0;
    state.accepted_hw_pct = 0;
    state.prev_accepted_hw_pct = 0;
    state.max_hw_pct = 0;
    state.step_start_mono_ms = 0;
    state.step_active_ms = 0;
    state.tail_start_mono_ms = None;
    state.finishing_start_mono_ms = None;
    state.charge_stop_candidate_mono_ms = None;
    state.charge_started_observed = false;
    state.full_observed = false;
    state.tail_measurable = false;
    state.tail_had_gap = false;
    state.tail_resumed_debounce = false;
    state.done_latched = false;
    state.tail_updated_this_session = false;
    state.done_reason = DoneReason::None;
    state.prev_pause_reason = None;
    state.valid_transitions = 0;
    state.phase_unknown = true;
    state.hid_awaiting_resync = false;
    state.drop_detect_mono_ms = None;
    state.drop_stable_count = 0;
    state.drop_candidate_pct = 0;
    state.jump_stable_count = 0;
    state.jump_candidate_pct = 0;
    state.disp_eta_ms = None;
    state.learn_excluded_reason = None;
}

fn compute_stalled_limit_ms(state: &ChargeEtaState, eval_shape: &[u32; 20], pct: u8) -> u64 {
    if pct >= 100 {
        return u64::MAX;
    }
    let b = (pct / 5) as usize;
    let e_curr = scaled_step_u128(eval_shape, b, state.k_session_q).min(MAX_ETA_MS as u128) as u64;
    let mult: u64 = if state.sample_count[b] < 3 { 10 } else { 3 };
    e_curr.saturating_mul(mult).max(120_000)
}

fn determine_exclusion_reason(
    state: &ChargeEtaState,
    p_prev: u8,
    p_new: u8,
    actual_dt_ms: u64,
    stalled_limit_ms: u64,
    is_wired: bool,
    is_charging: bool,
) -> LearnExcludedReason {
    if !is_wired {
        return LearnExcludedReason::NotWired;
    }
    if !is_charging {
        return LearnExcludedReason::NotCharging;
    }
    if state.done_latched {
        return LearnExcludedReason::DoneLatched;
    }
    if state.prev_status == ChargeStatus::Paused {
        match state.prev_pause_reason {
            Some(PauseReason::Stalled) => return LearnExcludedReason::PreviousStalled,
            Some(PauseReason::Suspended) => return LearnExcludedReason::PreviousSuspended,
            Some(PauseReason::Contradiction) => return LearnExcludedReason::PreviousContradiction,
            _ => {}
        }
    }
    if state.phase_unknown {
        return LearnExcludedReason::PhaseUnknown;
    }
    if state.step_start_mono_ms < state.charge_cycle_start_mono_ms.saturating_add(WARMUP_MS) {
        return LearnExcludedReason::Warmup;
    }
    if p_new <= p_prev {
        return LearnExcludedReason::NonIncreasingSoc;
    }
    if p_new > 100 || p_prev > 99 {
        return LearnExcludedReason::InvalidSoc;
    }
    if actual_dt_ms == 0 {
        return LearnExcludedReason::ZeroDuration;
    }
    if actual_dt_ms > stalled_limit_ms {
        return LearnExcludedReason::StalledLimit;
    }
    if actual_dt_ms > 1_800_000 {
        return LearnExcludedReason::MaxDuration;
    }
    LearnExcludedReason::NoTransition
}

fn check_transition_eligibility(
    state: &ChargeEtaState,
    p_prev: u8,
    p_new: u8,
    actual_dt_ms: u64,
    stalled_limit_ms: u64,
    is_wired: bool,
    is_charging: bool,
) -> bool {
    let blocked_prev_pause = state.prev_status == ChargeStatus::Paused
        && matches!(
            state.prev_pause_reason,
            Some(PauseReason::Stalled)
                | Some(PauseReason::Suspended)
                | Some(PauseReason::Contradiction)
        );
    is_wired
        && is_charging
        && !state.done_latched
        && !state.phase_unknown
        && !blocked_prev_pause
        && actual_dt_ms > 0
        && actual_dt_ms <= stalled_limit_ms
        && actual_dt_ms <= 1_800_000
        && state.step_start_mono_ms >= state.charge_cycle_start_mono_ms.saturating_add(WARMUP_MS)
        && p_new > p_prev
        && p_new <= 100
        && p_prev <= 99
}

fn update_shape_bucket(state: &mut ChargeEtaState, p_prev: u8, actual_dt_ms: u64, k_before: u32) {
    let b = (p_prev / 5) as usize;
    let alpha_q: u128 = (10_000u128 / (state.sample_count[b] as u128 + 2)).max(1_200);
    let x: u128 = ((actual_dt_ms as u128 * 10_000) + (k_before as u128 / 2)) / (k_before as u128);
    let mu = state.shape_ms_per_pct[b] as u128;
    let (lo, hi) = bucket_clamp_bounds(b);
    let mu_new = (((10_000 - alpha_q) * mu + alpha_q * x + 5_000) / 10_000)
        .clamp(lo as u128, hi as u128) as u32;
    state.shape_ms_per_pct[b] = mu_new;
    state.sample_count[b] = state.sample_count[b].saturating_add(1);
}

fn try_learn_transition(
    state: &mut ChargeEtaState,
    eval_shape: &[u32; 20],
    p_prev: u8,
    p_new: u8,
    actual_dt_ms: u64,
) -> bool {
    let delta_pct = p_new - p_prev;
    let e_prior_ms: u128 = (p_prev..p_new)
        .map(|p| eval_shape[(p / 5) as usize] as u128)
        .sum();
    if e_prior_ms == 0 {
        state.learn_excluded_reason = Some(LearnExcludedReason::ZeroPrior);
        return false;
    }

    let k_before = state.k_session_q;
    let ratio_q: u128 = (((actual_dt_ms as u128 * 10_000) + (e_prior_ms / 2)) / e_prior_ms)
        .clamp(3_000, 30_000);
    let denom_k: u128 = 360_000u128 + actual_dt_ms as u128;
    let alpha_q: u128 = ((actual_dt_ms as u128 * 10_000) + (denom_k / 2)) / denom_k;

    if alpha_q > 0 {
        state.k_session_q = (((10_000 - alpha_q) * k_before as u128 + alpha_q * ratio_q + 5_000)
            / 10_000)
            .clamp(3_000, 30_000) as u32;
        state.valid_transitions = state.valid_transitions.saturating_add(1);
    }

    let mut shape_updated = false;
    if delta_pct == 1 && state.valid_transitions >= 3 {
        if (state.step_active_ms as u128) * 100 <= (actual_dt_ms as u128) * 15 {
            update_shape_bucket(state, p_prev, actual_dt_ms, k_before);
            shape_updated = true;
            state.learn_excluded_reason = None;
        } else {
            state.learn_excluded_reason = Some(LearnExcludedReason::ActiveRatio);
        }
    } else {
        state.learn_excluded_reason = None;
    }
    shape_updated
}

fn handle_soc_transition(
    state: &mut ChargeEtaState,
    eval_shape: &[u32; 20],
    p_new: u8,
    now: u64,
    is_wired: bool,
    is_charging: bool,
    persist_request: &mut bool,
) -> bool {
    let p_prev = state.accepted_hw_pct;
    state.prev_accepted_hw_pct = p_prev;
    let actual_dt_ms = now.saturating_sub(state.step_start_mono_ms);
    let stalled_limit_ms = compute_stalled_limit_ms(state, eval_shape, p_prev);

    let eligible = check_transition_eligibility(
        state,
        p_prev,
        p_new,
        actual_dt_ms,
        stalled_limit_ms,
        is_wired,
        is_charging,
    );
    if eligible {
        if try_learn_transition(state, eval_shape, p_prev, p_new, actual_dt_ms) {
            *persist_request = true;
        }
    } else {
        state.learn_excluded_reason = Some(determine_exclusion_reason(
            state,
            p_prev,
            p_new,
            actual_dt_ms,
            stalled_limit_ms,
            is_wired,
            is_charging,
        ));
    }

    if is_wired && is_charging && p_prev < 100 && p_new == 100 {
        state.tail_start_mono_ms = Some(now);
        state.tail_measurable = true;
        state.tail_had_gap = false;
        state.tail_resumed_debounce = false;
    }

    state.phase_unknown = false;
    state.step_start_mono_ms = now;
    state.step_active_ms = 0;
    state.accepted_hw_pct = p_new;
    state.max_hw_pct = state.max_hw_pct.max(p_new);
    p_new > p_prev
}

fn update_tail_ms(state: &mut ChargeEtaState, raw_dur_ms: u64) {
    let measured = raw_dur_ms.clamp(30_000, 3_600_000) as u128;
    let alpha_q: u128 = if state.tail_count < 3 { 5_000 } else { 2_000 };
    state.tail_ms = (((10_000 - alpha_q) * state.tail_ms as u128 + alpha_q * measured + 5_000)
        / 10_000)
        .clamp(30_000, 3_600_000) as u32;
    state.tail_count = state.tail_count.saturating_add(1);
}

/// Pure functional ChargeEta v1.22 step (11-stage strict pipeline).
pub fn charge_eta_step(state: &mut ChargeEtaState, input: &ChargeEtaInput) -> ChargeEtaOutput {
    let now = input.mono_ms;
    let wall = input.wall_ms;
    let mut persist_request = false;

    // Spec-driven wireless-only protection (no USB port):
    // Prevent false wired/charging transitions from starting a charging session
    // or corrupting learned ChargeEta shape/tail parameters.
    if input.wireless_only {
        if state.session_active {
            reset_session_volatile(state);
        }
        state.prev_tick_mono_ms = Some(now);
        state.prev_tick_wall_ms = Some(wall);
        state.prev_is_charging = false;
        state.prev_cum_active_us = Some(input.cum_active_us);
        return ChargeEtaOutput {
            status: ChargeStatus::Inactive,
            pause_reason: None,
            done_reason: DoneReason::None,
            estimated_charge_minutes: None,
            confidence_pct: None,
            persist_request: false,
            diag_row: None,
        };
    }

    // Step 1: monotonic / wall elapsed time
    let (mono_backward, delta_mono_ms) = match state.prev_tick_mono_ms {
        Some(prev) if now < prev => (true, 0),
        Some(prev) => (false, now - prev),
        None => (false, 0),
    };
    let delta_wall_ms: i128 = match state.prev_tick_wall_ms {
        Some(prev) => wall as i128 - prev as i128,
        None => 0,
    };

    // Step 2: monotonic backward & gap detection
    if mono_backward {
        state.last_hid_mono_ms = None;
        state.hid_awaiting_resync = true;
        state.last_session_end_mono_ms = None;
        state.charge_stop_candidate_mono_ms = None;
        state.step_start_mono_ms = now;
        state.step_active_ms = 0;
        state.phase_unknown = true;
        state.k_window_mono_ms = now;
        state.k_window_anchor_q = state.k_session_q;
        state.drop_detect_mono_ms = None;
        state.drop_stable_count = 0;
        if state.session_active {
            state.session_start_mono_ms = now;
            state.charge_cycle_start_mono_ms = now;
        }
        if state.tail_start_mono_ms.is_some() {
            state.tail_had_gap = true;
            state.tail_start_mono_ms = Some(now);
        }
        if state.finishing_start_mono_ms.is_some() {
            state.finishing_start_mono_ms = Some(now);
        }
    }

    let clock_diff = (delta_wall_ms - delta_mono_ms as i128).abs();
    let gap_detected = state.prev_tick_mono_ms.is_some()
        && (mono_backward || delta_mono_ms > 30_000 || clock_diff > 25_000);
    if gap_detected {
        state.phase_unknown = true;
        if !state.done_latched {
            state.init_pending = true;
        }
        state.step_start_mono_ms = now;
        state.step_active_ms = 0;
        state.disp_eta_ms = None;
        if state.tail_start_mono_ms.is_some() {
            state.tail_had_gap = true;
        }
    }

    // Step 3: Physical unplug (!is_connected || (!is_wired && !is_charging))
    if !input.is_connected || (!input.is_wired && !input.is_charging) {
        if state.session_active {
            state.last_session_k_q = state.k_session_q;
            state.last_session_end_mono_ms = Some(now);
            state.last_session_pct = state.accepted_hw_pct;
            persist_request = true;
        }
        reset_session_volatile(state);
    }

    // Step 4: Session start / short-debounce resume / new charging cycle
    if input.is_wired && input.is_charging {
        let mut resumed_from_short_debounce = false;
        if let Some(cand) = state.charge_stop_candidate_mono_ms {
            if now.saturating_sub(cand) < STOP_DEBOUNCE_MS {
                resumed_from_short_debounce = true;
                if state.tail_start_mono_ms.is_some() {
                    state.tail_resumed_debounce = true;
                }
                state.phase_unknown = true;
                state.step_start_mono_ms = now;
                state.step_active_ms = 0;
            }
            state.charge_stop_candidate_mono_ms = None;
        }

        if !state.session_active {
            state.session_active = true;
            state.init_pending = true;
            state.k_reconnect_pending = true;
            state.session_start_mono_ms = now;
            state.charge_cycle_start_mono_ms = now;
            state.charge_started_observed = true;
            state.phase_unknown = true;
            state.step_start_mono_ms = now;
            state.step_active_ms = 0;
            state.k_window_mono_ms = now;
            state.disp_eta_ms = None;
        } else if !resumed_from_short_debounce && !state.prev_is_charging {
            state.charge_cycle_start_mono_ms = now;
            state.phase_unknown = true;
            state.step_start_mono_ms = now;
            state.step_active_ms = 0;
            state.disp_eta_ms = None;
        }
    }

    // Step 5: Wired stop debounce evaluation (before transition handler)
    let mut stop_candidate_active = false;
    let mut stop_confirmed = false;
    if input.is_wired && !input.is_charging {
        if !state.session_active {
            stop_confirmed = true;
        } else {
            let cand = *state.charge_stop_candidate_mono_ms.get_or_insert(now);
            if now.saturating_sub(cand) < STOP_DEBOUNCE_MS {
                stop_candidate_active = true;
            } else {
                stop_confirmed = true;
            }
        }
    }

    // Step 6: HID freshness (immediate recovery: update last_hid_mono_ms before computing age)
    if input.hid_sample_arrived && input.hid_ok {
        state.last_hid_mono_ms = Some(now);
        state.hid_awaiting_resync = false;
    }
    let hid_reference_ms = state.last_hid_mono_ms.unwrap_or(now);
    let hid_age_ms: u64 = if state.hid_awaiting_resync {
        u64::MAX
    } else if now >= hid_reference_ms {
        now - hid_reference_ms
    } else {
        u64::MAX
    };

    // Step 7: Active duration accumulation
    let delta_active_ms = state
        .prev_cum_active_us
        .filter(|&p| input.cum_active_us >= p)
        .map_or(0, |p| {
            ((input.cum_active_us - p) / 1_000).min(delta_mono_ms)
        });
    if state.session_active && input.is_wired && input.is_charging && !state.init_pending {
        state.step_active_ms = state.step_active_ms.saturating_add(delta_active_ms);
    }
    state.prev_cum_active_us = Some(input.cum_active_us);

    // Step 8: Valid HID, SOC update & transition handler
    let mut transition_occurred = false;
    let eval_shape_pre = build_eval_shape(state);

    if !stop_candidate_active
        && input.hid_sample_arrived
        && input.hid_ok
        && input.raw_hw_pct <= 100
        && (input.is_wired || input.is_charging)
    {
        let raw = input.raw_hw_pct;
        state.raw_hw_pct = raw;
        if state.init_pending {
            state.accepted_hw_pct = raw;
            state.prev_accepted_hw_pct = raw;
            state.max_hw_pct = if state.k_reconnect_pending {
                raw
            } else {
                state.max_hw_pct.max(raw)
            };
            state.step_start_mono_ms = now;
            state.step_active_ms = 0;
            state.init_pending = false;

            if state.k_reconnect_pending {
                let can_carry_k = match state.last_session_end_mono_ms {
                    Some(end) if now >= end && now - end <= 60_000 => {
                        raw.abs_diff(state.last_session_pct) <= 2
                    }
                    _ => false,
                };
                if can_carry_k {
                    state.k_session_q = state.last_session_k_q;
                } else {
                    state.k_session_q = 10_000;
                }
                state.k_window_anchor_q = state.k_session_q;
                state.k_window_mono_ms = now;
                state.k_reconnect_pending = false;
            }
        } else if raw > state.accepted_hw_pct {
            state.drop_detect_mono_ms = None;
            state.drop_stable_count = 0;
            if raw - state.accepted_hw_pct >= 20 {
                if state.jump_stable_count > 0 && raw.abs_diff(state.jump_candidate_pct) <= 1 {
                    state.jump_stable_count = state.jump_stable_count.saturating_add(1);
                } else {
                    state.jump_candidate_pct = raw;
                    state.jump_stable_count = 1;
                }
                if state.jump_stable_count >= 3 {
                    state.prev_accepted_hw_pct = state.accepted_hw_pct;
                    state.accepted_hw_pct = raw;
                    state.max_hw_pct = state.max_hw_pct.max(raw);
                    state.step_start_mono_ms = now;
                    state.step_active_ms = 0;
                    state.phase_unknown = true;
                    state.learn_excluded_reason = Some(LearnExcludedReason::OutOfRange);
                    state.jump_stable_count = 0;
                }
            } else {
                state.jump_stable_count = 0;
                transition_occurred = handle_soc_transition(
                    state,
                    &eval_shape_pre,
                    raw,
                    now,
                    input.is_wired,
                    input.is_charging,
                    &mut persist_request,
                );
            }
        } else if raw < state.accepted_hw_pct {
            state.jump_stable_count = 0;
            if state.drop_detect_mono_ms.is_none() {
                state.drop_detect_mono_ms = Some(now);
                state.drop_candidate_pct = raw;
                state.drop_stable_count = 1;
            } else if raw.abs_diff(state.drop_candidate_pct) <= 1 {
                state.drop_stable_count = state.drop_stable_count.saturating_add(1);
            } else {
                state.drop_candidate_pct = raw;
                state.drop_stable_count = 1;
            }
            if let Some(d0) = state.drop_detect_mono_ms {
                if now.saturating_sub(d0) >= 60_000 && state.drop_stable_count >= 3 {
                    state.prev_accepted_hw_pct = state.accepted_hw_pct;
                    state.accepted_hw_pct = raw;
                    state.step_start_mono_ms = now;
                    state.step_active_ms = 0;
                    state.phase_unknown = true;
                    state.learn_excluded_reason = Some(LearnExcludedReason::NonIncreasingSoc);
                    state.drop_detect_mono_ms = None;
                    state.drop_stable_count = 0;
                }
            }
        } else {
            state.drop_detect_mono_ms = None;
            state.drop_stable_count = 0;
            state.jump_stable_count = 0;
        }
    }

    // Step 9: Latch updates, finishing timer, Done latch release, 5-min k window,
    // and pre-evaluation Suspended/Contradiction recovery reset
    if input.is_wired
        && input.is_charging
        && state.charge_started_observed
        && !state.init_pending
        && state.accepted_hw_pct == 100
    {
        state.full_observed = true;
    }

    if !state.init_pending && state.accepted_hw_pct < 98 {
        state.full_observed = false;
    }

    if state.accepted_hw_pct < 100 {
        state.finishing_start_mono_ms = None;
        if !state.done_latched {
            state.tail_start_mono_ms = None;
            state.tail_measurable = false;
        }
    } else if input.is_wired
        && input.is_charging
        && !state.init_pending
        && state.finishing_start_mono_ms.is_none()
    {
        state.finishing_start_mono_ms = Some(now);
    }

    if state.done_latched && state.accepted_hw_pct <= 95 {
        state.done_latched = false;
        state.full_observed = false;
        state.tail_measurable = false;
        state.tail_start_mono_ms = None;
        state.finishing_start_mono_ms = None;
        state.tail_updated_this_session = false;
        state.done_reason = DoneReason::None;
        state.phase_unknown = true;
        state.step_start_mono_ms = now;
        state.step_active_ms = 0;
        state.disp_eta_ms = None;
        state.charge_cycle_start_mono_ms = now;
    }

    if now.saturating_sub(state.k_window_mono_ms) >= 300_000 {
        state.k_window_anchor_q = state.k_session_q;
        state.k_window_mono_ms = now;
    }

    let recovering_from_susp_or_contra = state.prev_status == ChargeStatus::Paused
        && matches!(
            state.prev_pause_reason,
            Some(PauseReason::Suspended) | Some(PauseReason::Contradiction)
        )
        && input.is_wired
        && input.is_charging
        && hid_age_ms <= HID_STALE_MS;

    if recovering_from_susp_or_contra {
        state.disp_eta_ms = None;
        if !transition_occurred {
            state.step_start_mono_ms = now;
            state.step_active_ms = 0;
            state.phase_unknown = true;
        }
    }

    // Step 10: 14-row exhaustive state priority evaluation & edge actions
    let eval_shape = build_eval_shape(state);
    let step_elapsed_ms = now.saturating_sub(state.step_start_mono_ms);
    let finishing_elapsed_ms = state
        .finishing_start_mono_ms
        .map_or(0, |t| now.saturating_sub(t));
    let tail_ms_u64 = state.tail_ms as u64;
    let tail_double_ms = tail_ms_u64.saturating_mul(2);
    let timeout_ms = tail_double_ms.saturating_add(600_000).max(1_800_000);
    let stalled_limit_ms = compute_stalled_limit_ms(state, &eval_shape, state.accepted_hw_pct);

    let (status, pause_reason, done_reason) = evaluate_state_table(
        state,
        input,
        stop_candidate_active,
        stop_confirmed,
        hid_age_ms,
        step_elapsed_ms,
        finishing_elapsed_ms,
        timeout_ms,
        stalled_limit_ms,
    );

    let edge_changed = status != state.prev_status || pause_reason != state.prev_pause_reason;
    if edge_changed && !stop_candidate_active {
        // Finishing -> Done(FullObserved) tail learning
        if state.prev_status == ChargeStatus::Finishing
            && status == ChargeStatus::Done
            && done_reason == DoneReason::FullObserved
        {
            if let (Some(start_ms), Some(stop_ms)) =
                (state.tail_start_mono_ms, state.charge_stop_candidate_mono_ms)
            {
                let can_update = state.tail_measurable
                    && !state.tail_had_gap
                    && !state.tail_resumed_debounce
                    && !state.tail_updated_this_session
                    && input.is_connected
                    && input.is_wired
                    && stop_ms > start_ms;
                if can_update {
                    update_tail_ms(state, stop_ms - start_ms);
                    state.tail_updated_this_session = true;
                    persist_request = true;
                }
            }
        }

        // * -> Done(*)
        if status == ChargeStatus::Done {
            state.done_latched = true;
            state.done_reason = done_reason;
            state.disp_eta_ms = None;
            if done_reason == DoneReason::InferredTimeout {
                state.phase_unknown = true;
                state.step_start_mono_ms = now;
                state.step_active_ms = 0;
            }
        }

        // * -> Paused(Contradiction)
        if status == ChargeStatus::Paused && pause_reason == Some(PauseReason::Contradiction) {
            state.phase_unknown = true;
            state.disp_eta_ms = None;
            if state.tail_start_mono_ms.is_some() {
                state.tail_had_gap = true;
            }
        }

        // * -> Paused(Suspended)
        if status == ChargeStatus::Paused && pause_reason == Some(PauseReason::Suspended) {
            state.phase_unknown = true;
            state.disp_eta_ms = None;
            if state.tail_start_mono_ms.is_some() {
                state.tail_had_gap = true;
            }
        }

        // Paused(Stalled) -> Calibrating | Estimating | Finishing
        if state.prev_status == ChargeStatus::Paused
            && state.prev_pause_reason == Some(PauseReason::Stalled)
            && matches!(
                status,
                ChargeStatus::Calibrating | ChargeStatus::Estimating | ChargeStatus::Finishing
            )
        {
            state.disp_eta_ms = None;
        }

        // Paused(NotCharging) -> Calibrating | Estimating | Finishing
        if state.prev_status == ChargeStatus::Paused
            && state.prev_pause_reason == Some(PauseReason::NotCharging)
            && matches!(
                status,
                ChargeStatus::Calibrating | ChargeStatus::Estimating | ChargeStatus::Finishing
            )
        {
            state.charge_cycle_start_mono_ms = now;
            state.phase_unknown = true;
            state.step_start_mono_ms = now;
            state.step_active_ms = 0;
            state.disp_eta_ms = None;
        }

        // Calibrating -> Estimating first transition resync
        if state.prev_status == ChargeStatus::Calibrating && status == ChargeStatus::Estimating {
            state.disp_eta_ms = None;
        }
    }

    // Step 11: ETA calculation, disp_eta_ms slew, IPC output & previous value save
    let raw_eta_ms: Option<u64> = if stop_candidate_active {
        state.disp_eta_ms
    } else {
        match status {
            ChargeStatus::Calibrating | ChargeStatus::Estimating => {
                if state.init_pending || state.accepted_hw_pct >= 100 {
                    None
                } else {
                    let p = state.accepted_hw_pct;
                    let e_curr_ms = scaled_step_u128(&eval_shape, (p / 5) as usize, state.k_session_q)
                        .min(MAX_ETA_MS as u128) as u64;
                    let t_step_rem = e_curr_ms.saturating_sub(step_elapsed_ms).max(15_000) as u128;
                    let mut t_future = 0u128;
                    for q in (p + 1)..=99 {
                        t_future = t_future.saturating_add(scaled_step_u128(
                            &eval_shape,
                            (q / 5) as usize,
                            state.k_session_q,
                        ));
                    }
                    let t_future = t_future.min(MAX_ETA_MS as u128);
                    Some(
                        (t_step_rem + t_future + state.tail_ms as u128)
                            .min(MAX_ETA_MS as u128) as u64,
                    )
                }
            }
            ChargeStatus::Finishing => {
                if finishing_elapsed_ms < tail_ms_u64 {
                    Some((tail_ms_u64 - finishing_elapsed_ms).max(15_000))
                } else {
                    Some(0)
                }
            }
            ChargeStatus::Inactive | ChargeStatus::Paused | ChargeStatus::Done => None,
        }
    };

    if !stop_candidate_active {
        match (status, raw_eta_ms) {
            (ChargeStatus::Inactive | ChargeStatus::Paused | ChargeStatus::Done, _)
            | (_, None) => {
                state.disp_eta_ms = None;
            }
            (_, Some(raw)) => {
                if state.init_pending {
                    state.disp_eta_ms = None;
                } else if let Some(disp) = state.disp_eta_ms {
                    let dt = delta_mono_ms.min(MAX_SLEW_DT_MS);
                    let d = disp.saturating_sub(dt);
                    let e = raw as i64 - d as i64;
                    let c = if e < 0 {
                        e.max(-(dt as i64))
                    } else {
                        e.min((dt * 3 / 4) as i64)
                    };
                    let mut disp_new = (d as i64 + c).max(0) as u64;
                    if transition_occurred && e > (raw / 4).max(120_000) as i64 {
                        disp_new = disp_new
                            .saturating_add(((e as u64) / 4).min(60_000))
                            .min(MAX_ETA_MS);
                    }
                    state.disp_eta_ms = Some(disp_new.min(MAX_ETA_MS));
                } else {
                    state.disp_eta_ms = Some(raw.min(MAX_ETA_MS));
                }
            }
        }
    }

    let estimated_charge_minutes = match status {
        ChargeStatus::Inactive | ChargeStatus::Paused => None,
        ChargeStatus::Done => Some(0),
        ChargeStatus::Calibrating | ChargeStatus::Estimating => {
            if state.init_pending {
                None
            } else {
                state.disp_eta_ms.map(|ms| {
                    ((ms.min(MAX_ETA_MS).saturating_add(59_999)) / 60_000).max(1) as u32
                })
            }
        }
        ChargeStatus::Finishing => {
            if finishing_elapsed_ms < tail_ms_u64 {
                state.disp_eta_ms.map(|ms| {
                    ((ms.min(MAX_ETA_MS).saturating_add(59_999)) / 60_000).max(1) as u32
                })
            } else {
                Some(0)
            }
        }
    };

    let conf_u8: Option<u8> = match status {
        ChargeStatus::Inactive | ChargeStatus::Paused => None,
        ChargeStatus::Done => Some(100),
        ChargeStatus::Finishing => Some((state.tail_count.saturating_mul(35)).min(100) as u8),
        ChargeStatus::Calibrating | ChargeStatus::Estimating => {
            if state.init_pending || state.accepted_hw_pct >= 100 {
                None
            } else {
                let t_score = (state.valid_transitions.saturating_mul(20)).min(100) as u64;
                let start_b = (state.accepted_hw_pct / 5) as usize;
                let count_b = (20 - start_b) as u64;
                let sum_samples: u64 = (start_b..20).map(|b| state.sample_count[b] as u64).sum();
                let avg_b_score = ((sum_samples / count_b).saturating_mul(25)).min(100);
                let k_stab = 100u64.saturating_sub(
                    (state.k_session_q.abs_diff(state.k_window_anchor_q) as u64 / 50).min(100),
                );
                Some(t_score.min(avg_b_score).min(k_stab) as u8)
            }
        }
    };

    let emit_diag = input.is_wired || input.is_charging || edge_changed;
    let diag_row = if emit_diag {
        Some(ChargeDiagRow {
            mono_ms: now,
            wall_ms: wall,
            charge_status: status,
            pause_reason,
            done_reason,
            raw_hw_pct: state.raw_hw_pct,
            accepted_hw_pct: state.accepted_hw_pct,
            max_hw_pct: state.max_hw_pct,
            disp_eta_ms: state.disp_eta_ms,
            estimated_charge_minutes,
            confidence_pct: conf_u8,
            k_session_q: state.k_session_q,
            valid_transitions: state.valid_transitions,
            phase_unknown: state.phase_unknown,
            step_elapsed_ms,
            tail_elapsed_ms: finishing_elapsed_ms,
            learn_excluded_reason: state.learn_excluded_reason,
        })
    } else {
        None
    };

    state.prev_tick_mono_ms = Some(now);
    state.prev_tick_wall_ms = Some(wall);
    state.prev_is_charging = input.is_charging;
    state.prev_status = status;
    state.prev_pause_reason = pause_reason;

    ChargeEtaOutput {
        status,
        pause_reason,
        done_reason,
        estimated_charge_minutes,
        confidence_pct: conf_u8.map(|v| v as f64),
        persist_request,
        diag_row,
    }
}

/// 14-row exhaustive state table (§4.5). Guaranteed to match exactly one rule for all inputs.
#[allow(clippy::too_many_arguments)]
pub fn evaluate_state_table(
    state: &ChargeEtaState,
    input: &ChargeEtaInput,
    stop_candidate_active: bool,
    stop_confirmed: bool,
    hid_age_ms: u64,
    step_elapsed_ms: u64,
    finishing_elapsed_ms: u64,
    timeout_ms: u64,
    stalled_limit_ms: u64,
) -> (ChargeStatus, Option<PauseReason>, DoneReason) {
    if !input.is_connected || (!input.is_wired && !input.is_charging) {
        return (ChargeStatus::Inactive, None, DoneReason::None);
    }
    if input.is_charging && !input.is_wired {
        return (
            ChargeStatus::Paused,
            Some(PauseReason::Contradiction),
            DoneReason::None,
        );
    }
    if stop_candidate_active {
        return (state.prev_status, state.prev_pause_reason, state.done_reason);
    }
    if state.done_latched && state.accepted_hw_pct > 95 {
        return (ChargeStatus::Done, None, state.done_reason);
    }
    if stop_confirmed {
        if state.full_observed {
            return (ChargeStatus::Done, None, DoneReason::FullObserved);
        }
        if !state.init_pending && state.accepted_hw_pct >= 98 && state.charge_started_observed {
            return (ChargeStatus::Done, None, DoneReason::Inferred98);
        }
        if !state.init_pending && !state.charge_started_observed && state.accepted_hw_pct >= 98 {
            return (ChargeStatus::Done, None, DoneReason::AlreadyFull);
        }
        return (
            ChargeStatus::Paused,
            Some(PauseReason::NotCharging),
            DoneReason::None,
        );
    }
    // Here: input.is_wired && input.is_charging
    if hid_age_ms > HID_STALE_MS {
        return (
            ChargeStatus::Paused,
            Some(PauseReason::Suspended),
            DoneReason::None,
        );
    }
    if !state.init_pending && state.accepted_hw_pct == 100 {
        if finishing_elapsed_ms <= timeout_ms {
            return (ChargeStatus::Finishing, None, DoneReason::None);
        }
        return (ChargeStatus::Done, None, DoneReason::InferredTimeout);
    }
    if !state.init_pending && step_elapsed_ms > stalled_limit_ms {
        return (
            ChargeStatus::Paused,
            Some(PauseReason::Stalled),
            DoneReason::None,
        );
    }
    if state.init_pending || state.valid_transitions == 0 {
        return (ChargeStatus::Calibrating, None, DoneReason::None);
    }
    (ChargeStatus::Estimating, None, DoneReason::None)
}

/// Estimates minutes until an arbitrary user target percentage (`50..=99`).
/// Strictly clamped `<= full_charge_minutes` to prevent UI inversion; returns `Some(0)` once reached.
pub fn estimate_minutes_to_target(
    state: &ChargeEtaState,
    out: &ChargeEtaOutput,
    now_mono_ms: u64,
    target_pct: u8,
) -> Option<u32> {
    let target = target_pct.clamp(50, 99);
    match out.status {
        ChargeStatus::Inactive | ChargeStatus::Paused => return None,
        ChargeStatus::Done | ChargeStatus::Finishing => return Some(0),
        ChargeStatus::Calibrating | ChargeStatus::Estimating => {}
    }
    if state.init_pending {
        return None;
    }
    if state.accepted_hw_pct >= target {
        return Some(0);
    }
    let eval_shape = build_eval_shape(state);
    let p = state.accepted_hw_pct;
    let step_elapsed_ms = now_mono_ms.saturating_sub(state.step_start_mono_ms);
    let e_curr_ms = scaled_step_u128(&eval_shape, (p / 5) as usize, state.k_session_q)
        .min(MAX_ETA_MS as u128) as u64;
    let t_step_rem = e_curr_ms.saturating_sub(step_elapsed_ms).max(15_000) as u128;
    let mut t_future = 0u128;
    for q in (p + 1)..target {
        t_future = t_future.saturating_add(scaled_step_u128(
            &eval_shape,
            (q / 5) as usize,
            state.k_session_q,
        ));
    }
    let raw_target_ms = (t_step_rem + t_future).min(MAX_ETA_MS as u128) as u64;
    let mins = ((raw_target_ms.saturating_add(59_999)) / 60_000).max(1) as u32;
    if let Some(full_mins) = out.estimated_charge_minutes {
        Some(mins.min(full_mins))
    } else {
        Some(mins)
    }
}

/// Atomic persistence helper (§10.3): temp file -> flush/sync -> verify -> atomic rename.
pub fn save_charge_model_atomic(path: &Path, model: &PersistedChargeModel) {
    if !model.is_valid() {
        return;
    }
    let Ok(json) = serde_json::to_string_pretty(model) else {
        return;
    };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let tmp = path.with_extension("json.tmp");
    if let Ok(mut f) = std::fs::File::create(&tmp) {
        use std::io::Write;
        if f.write_all(json.as_bytes()).is_ok()
            && f.flush().is_ok()
            && f.sync_all().is_ok()
        {
            if let Ok(readback) = std::fs::read_to_string(&tmp) {
                if let Ok(parsed) = serde_json::from_str::<PersistedChargeModel>(&readback) {
                    if parsed.is_valid() {
                        let _ = std::fs::rename(&tmp, path);
                        return;
                    }
                }
            }
        }
        let _ = std::fs::remove_file(&tmp);
    }
}

/// Loads persisted charge model with strict full-fallback on corruption/mismatch (§10.4).
pub fn load_charge_model(path: &Path) -> PersistedChargeModel {
    load_charge_model_for_spec(path, None)
}

/// Loads persisted charge model from disk, or initializes a cold-start baseline scaled to
/// `typical_full_charge_minutes` when no valid persisted file exists yet.
pub fn load_charge_model_for_spec(
    path: &Path,
    typical_full_charge_minutes: Option<u16>,
) -> PersistedChargeModel {
    if let Ok(text) = std::fs::read_to_string(path) {
        if let Ok(parsed) = serde_json::from_str::<PersistedChargeModel>(&text) {
            if parsed.is_valid() {
                return parsed;
            }
        }
    }
    PersistedChargeModel::from_typical_charge_minutes(typical_full_charge_minutes)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_in(
        mono_ms: u64,
        is_wired: bool,
        is_charging: bool,
        hid: bool,
        pct: u8,
    ) -> ChargeEtaInput {
        ChargeEtaInput {
            mono_ms,
            wall_ms: 1_700_000_000_000 + mono_ms as i64,
            is_connected: true,
            is_wired,
            is_charging,
            wireless_only: false,
            hid_sample_arrived: hid,
            hid_ok: hid,
            raw_hw_pct: pct,
            cum_active_us: 0,
        }
    }

    #[test]
    fn pava_enforces_ascending_monotonicity_on_75_to_100() {
        let mut s = ChargeEtaState::default();
        s.shape_ms_per_pct[15] = 40_000;
        s.shape_ms_per_pct[16] = 25_000;
        s.shape_ms_per_pct[17] = 30_000;
        s.shape_ms_per_pct[18] = 60_000;
        s.shape_ms_per_pct[19] = 50_000;
        s.sample_count[15] = 4;
        s.sample_count[16] = 4;
        let eval = build_eval_shape(&s);
        for b in 15..19 {
            assert!(eval[b] <= eval[b + 1], "PAVA violation at {b}: {:?}", &eval[15..=19]);
        }
    }

    #[test]
    fn warmup_phase_unknown_and_first_eligible_learning() {
        let mut s = ChargeEtaState::default();
        // Start charging at 40%
        let out0 = charge_eta_step(&mut s, &mk_in(1_000, true, true, true, 40));
        assert_eq!(out0.status, ChargeStatus::Calibrating);
        assert!(s.phase_unknown);
        assert_eq!(s.accepted_hw_pct, 40);

        // Transition during warmup (t = 21s) -> excluded, but phase_unknown becomes false
        charge_eta_step(&mut s, &mk_in(21_000, true, true, true, 41));
        assert_eq!(s.valid_transitions, 0);
        assert!(!s.phase_unknown);
        assert_eq!(s.accepted_hw_pct, 41);

        // Keep ticks regular (<30s) during warmup, then transition whose step_start (21s) < 61s -> still warmup excluded
        charge_eta_step(&mut s, &mk_in(45_000, true, true, true, 41));
        charge_eta_step(&mut s, &mk_in(65_000, true, true, true, 42));
        assert_eq!(s.valid_transitions, 0);
        assert_eq!(s.step_start_mono_ms, 65_000);

        // Next transition: step_start = 65s >= 61s, dt = 25s -> ELIGIBLE for k_session_q (bucket gate requires >= 3)
        let out3 = charge_eta_step(&mut s, &mk_in(90_000, true, true, true, 43));
        assert_eq!(s.valid_transitions, 1);
        assert_eq!(out3.status, ChargeStatus::Estimating);
        assert!(s.k_session_q > 10_000);
        assert_eq!(s.sample_count[42 / 5], 0, "V16 1-D: bucket update gated until valid_transitions >= 3");

        // 2nd & 3rd eligible transitions unlock bucket learning
        charge_eta_step(&mut s, &mk_in(110_000, true, true, true, 44));
        assert_eq!(s.valid_transitions, 2);
        assert_eq!(s.sample_count[43 / 5], 0);
        charge_eta_step(&mut s, &mk_in(130_000, true, true, true, 45));
        assert_eq!(s.valid_transitions, 3);
        assert_eq!(s.sample_count[44 / 5], 1);
    }

    #[test]
    fn normal_99_and_98_to_100_updates_tail_ms_without_5s_bias() {
        for start_pct in [99u8, 98u8] {
            let mut s = ChargeEtaState::default();
            charge_eta_step(&mut s, &mk_in(1_000, true, true, true, start_pct));
            // Arrive at 100% at t = 20_000
            let out_fin = charge_eta_step(&mut s, &mk_in(20_000, true, true, true, 100));
            assert_eq!(out_fin.status, ChargeStatus::Finishing);
            assert!(s.full_observed);
            assert!(s.tail_measurable);
            assert_eq!(s.tail_start_mono_ms, Some(20_000));

            // Advance smoothly in 10s ticks (no >30s gap) until t = 110_000
            let mut t = 30_000;
            while t <= 110_000 {
                charge_eta_step(&mut s, &mk_in(t, true, true, true, 100));
                t += 10_000;
            }

            // First !is_charging at t = 120_000 (100s tail) -> debounce hold
            let out_deb = charge_eta_step(&mut s, &mk_in(120_000, true, false, true, 100));
            assert_eq!(out_deb.status, ChargeStatus::Finishing);
            assert_eq!(s.tail_count, 0);

            // Confirm at t = 125_000 (5s debounce elapsed) -> Done(FullObserved)
            let out_done = charge_eta_step(&mut s, &mk_in(125_000, true, false, true, 100));
            assert_eq!(out_done.status, ChargeStatus::Done);
            assert_eq!(out_done.done_reason, DoneReason::FullObserved);
            assert_eq!(s.tail_count, 1);
            assert!(s.done_latched);
            // Expected tail: 0.5 * 300_000 + 0.5 * 100_000 = 200_000 (no +5s bias!)
            assert_eq!(s.tail_ms, 200_000);
        }
    }

    #[test]
    fn startup_at_100_counts_down_and_reaches_inferred_timeout() {
        let mut s = ChargeEtaState::default();
        let o0 = charge_eta_step(&mut s, &mk_in(1_000, true, true, true, 100));
        assert_eq!(o0.status, ChargeStatus::Finishing);
        assert!(!s.tail_measurable);
        assert_eq!(s.finishing_start_mono_ms, Some(1_000));
        assert_eq!(o0.estimated_charge_minutes, Some(5));

        // Keep HID fresh every 10s past 1_801_000 ms (strictly > 1_800_000 timeout)
        let mut t = 11_000;
        let mut last = o0;
        while t <= 1_820_000 {
            last = charge_eta_step(&mut s, &mk_in(t, true, true, true, 100));
            t += 10_000;
        }
        assert_eq!(last.status, ChargeStatus::Done);
        assert_eq!(last.done_reason, DoneReason::InferredTimeout);
        assert_eq!(s.tail_count, 0); // never learns tail on startup-100
    }

    #[test]
    fn stalled_stays_held_stably_across_consecutive_ticks() {
        let mut s = ChargeEtaState::default();
        charge_eta_step(&mut s, &mk_in(1_000, true, true, true, 50));
        // Advance in 10s steps with constant 50% past mult=10 * 20s = 200s
        let mut t = 11_000;
        let mut stalled_ticks = 0;
        while t <= 260_000 {
            let o = charge_eta_step(&mut s, &mk_in(t, true, true, true, 50));
            if o.status == ChargeStatus::Paused && o.pause_reason == Some(PauseReason::Stalled) {
                stalled_ticks += 1;
                assert_eq!(o.estimated_charge_minutes, None);
            }
            t += 10_000;
        }
        assert!(stalled_ticks >= 4, "Stalled must stay held stably, got {stalled_ticks}");
    }

    #[test]
    fn long_suspended_and_contradiction_recovery_without_stalled_and_exact_learning() {
        for contradiction in [false, true] {
            let mut s = ChargeEtaState::default();
            // Warm up with regular (<30s) ticks and establish 1 valid transition
            charge_eta_step(&mut s, &mk_in(1_000, true, true, true, 40));
            charge_eta_step(&mut s, &mk_in(25_000, true, true, true, 40));
            charge_eta_step(&mut s, &mk_in(45_000, true, true, true, 40));
            charge_eta_step(&mut s, &mk_in(65_000, true, true, true, 41));
            let o = charge_eta_step(&mut s, &mk_in(85_000, true, true, true, 42));
            assert_eq!(o.status, ChargeStatus::Estimating);
            assert_eq!(s.valid_transitions, 1);

            // Enter Suspended (no HID > 30s) or Contradiction (!wired && charging) past stalled_limit (250s)
            let mut t = 95_000;
            while t <= 350_000 {
                let inp = if contradiction {
                    mk_in(t, false, true, true, 42)
                } else {
                    mk_in(t, true, true, false, 42)
                };
                charge_eta_step(&mut s, &inp);
                t += 10_000;
            }
            assert_eq!(s.prev_status, ChargeStatus::Paused);

            // Recover with unchanged SOC (42%): V16 1-D keeps phase_unknown = true so partial step is not learned
            let o_rec = charge_eta_step(&mut s, &mk_in(360_000, true, true, true, 42));
            assert_eq!(o_rec.status, ChargeStatus::Estimating); // NOT Stalled!
            assert!(s.phase_unknown);

            // First upward transition (42 -> 43) syncs phase_unknown = false (excluded)
            charge_eta_step(&mut s, &mk_in(380_000, true, true, true, 43));
            assert!(!s.phase_unknown);
            assert_eq!(s.valid_transitions, 1);

            // Very next full upward transition (43 -> 44 in 20s) MUST learn!
            let o_next = charge_eta_step(&mut s, &mk_in(400_000, true, true, true, 44));
            assert_eq!(o_next.status, ChargeStatus::Estimating);
            assert_eq!(s.valid_transitions, 2);
        }
    }

    #[test]
    fn short_chattering_does_not_reset_warmup_cycle() {
        let mut s = ChargeEtaState::default();
        charge_eta_step(&mut s, &mk_in(1_000, true, true, true, 40));
        let cycle_start = s.charge_cycle_start_mono_ms;
        // Brief 2s drop at t = 30s (with regular <30s ticks)
        charge_eta_step(&mut s, &mk_in(20_000, true, true, true, 40));
        charge_eta_step(&mut s, &mk_in(30_000, true, false, true, 40));
        charge_eta_step(&mut s, &mk_in(32_000, true, true, true, 40));
        assert_eq!(s.charge_cycle_start_mono_ms, cycle_start);

        // Transition at 65s (syncs phase_unknown=false), then 85s learns!
        charge_eta_step(&mut s, &mk_in(50_000, true, true, true, 40));
        charge_eta_step(&mut s, &mk_in(65_000, true, true, true, 41));
        charge_eta_step(&mut s, &mk_in(85_000, true, true, true, 42));
        assert_eq!(s.valid_transitions, 1);
    }

    #[test]
    fn custom_target_pct_is_never_greater_than_full_and_zero_when_reached() {
        let mut s = ChargeEtaState::default();
        let o = charge_eta_step(&mut s, &mk_in(1_000, true, true, true, 50));
        let full = o.estimated_charge_minutes.unwrap();
        let to80 = estimate_minutes_to_target(&s, &o, 1_000, 80).unwrap();
        assert!(to80 > 0 && to80 <= full);
        let to50 = estimate_minutes_to_target(&s, &o, 1_000, 50).unwrap();
        assert_eq!(to50, 0);
    }

    #[test]
    fn state_table_is_total_across_all_input_combinations() {
        let mut s = ChargeEtaState::default();
        for &is_wired in &[false, true] {
            for &is_charging in &[false, true] {
                for &stop_cand in &[false, true] {
                    for &stop_conf in &[false, true] {
                        if stop_cand && stop_conf {
                            continue;
                        }
                        for &done_latched in &[false, true] {
                            for &pct in &[0u8, 50, 95, 98, 100] {
                                s.done_latched = done_latched;
                                s.accepted_hw_pct = pct;
                                s.init_pending = false;
                                let inp = mk_in(10_000, is_wired, is_charging, true, pct);
                                let (st, _, _) = evaluate_state_table(
                                    &s, &inp, stop_cand, stop_conf, 0, 0, 0, 1_800_000, 200_000,
                                );
                                let _ = st.as_str();
                            }
                        }
                    }
                }
            }
        }
    }

    #[test]
    fn v16_1d_charge_eta_patch_invariants() {
        // 1) Finishing past tail_double_ms holds Some(0) (no 20-minute None blackout before InferredTimeout)
        let mut s_fin = ChargeEtaState::default();
        charge_eta_step(&mut s_fin, &mk_in(1_000, true, true, true, 99));
        charge_eta_step(&mut s_fin, &mk_in(20_000, true, true, true, 100));
        let mut t = 30_000;
        let mut last = charge_eta_step(&mut s_fin, &mk_in(t, true, true, true, 100));
        while t <= 900_000 {
            t += 10_000;
            last = charge_eta_step(&mut s_fin, &mk_in(t, true, true, true, 100));
        }
        assert_eq!(last.status, ChargeStatus::Finishing);
        assert_eq!(last.estimated_charge_minutes, Some(0));

        // 2) 100% unplug (!is_connected) never pollutes tail_ms
        let tail_before = s_fin.tail_ms;
        let mut unplug = mk_in(t + 1_000, false, false, false, 100);
        unplug.is_connected = false;
        let out_unplug = charge_eta_step(&mut s_fin, &unplug);
        assert_eq!(out_unplug.status, ChargeStatus::Inactive);
        assert_eq!(s_fin.tail_count, 0);
        assert_eq!(s_fin.tail_ms, tail_before);

        // 3) gap_detected sets init_pending = true when !done_latched, preserves when done_latched
        let mut s_gap = ChargeEtaState::default();
        charge_eta_step(&mut s_gap, &mk_in(1_000, true, true, true, 60));
        assert!(!s_gap.init_pending);
        charge_eta_step(&mut s_gap, &mk_in(60_000, true, true, false, 60));
        assert!(s_gap.init_pending);

        let mut s_done_gap = ChargeEtaState::default();
        charge_eta_step(&mut s_done_gap, &mk_in(1_000, true, true, true, 100));
        s_done_gap.done_latched = true;
        s_done_gap.done_reason = DoneReason::FullObserved;
        charge_eta_step(&mut s_done_gap, &mk_in(60_000, true, false, false, 100));
        assert!(!s_done_gap.init_pending);

        // 4) accepted_hw_pct < 98 clears full_observed
        let mut s_fo = ChargeEtaState::default();
        charge_eta_step(&mut s_fo, &mk_in(1_000, true, true, true, 100));
        assert!(s_fo.full_observed);
        s_fo.accepted_hw_pct = 97;
        charge_eta_step(&mut s_fo, &mk_in(5_000, true, true, false, 97));
        assert!(!s_fo.full_observed);
    }

    #[test]
    fn cold_start_charge_model_scales_within_valid_bounds() {
        let m120 = PersistedChargeModel::from_typical_charge_minutes(Some(120));
        assert!(m120.is_valid());
        assert!(m120.tail_ms > INITIAL_TAIL_MS);
        let m_none = PersistedChargeModel::from_typical_charge_minutes(None);
        assert_eq!(m_none, PersistedChargeModel::default());
    }

    #[test]
    fn wireless_only_never_starts_session_or_corrupts_charge_model() {
        let mut s = ChargeEtaState::default();
        let persisted_before = s.to_persisted();

        // Feed a sequence of bogus wired+charging ticks with rising battery %
        for (i, pct) in [40u8, 41, 42, 43, 100].iter().enumerate() {
            let mut inp = mk_in(1_000 + (i as u64) * 25_000, true, true, true, *pct);
            inp.wireless_only = true;
            let out = charge_eta_step(&mut s, &inp);
            assert_eq!(out.status, ChargeStatus::Inactive);
            assert_eq!(out.pause_reason, None);
            assert_eq!(out.estimated_charge_minutes, None);
            assert!(!out.persist_request);
            assert!(!s.session_active);
            assert!(!s.prev_is_charging);
        }

        assert_eq!(s.to_persisted(), persisted_before);
    }
}
