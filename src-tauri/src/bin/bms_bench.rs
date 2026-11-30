//! MAYA DECK Virtual BMS — Anti-Inverse-Crime Synthetic Benchmark (`bms_bench`)
//!
//! Implements `BMS_SPEC.md` (v2.25) Section 4 + AI #2 & AI #3 final refinements:
//! - 6 systems (`base1`, `base2`, `base_ewma`, `core_no_knots`, `full`, `oracle_d`)
//!   + `full_no_unplug_guard` for post-unplug relaxation comparison.
//! - 14 scenarios, 4 Regimes (A/B/C/D), 2-tier Markov ON/OFF heavy-tailed activity model,
//!   Regime C physically consistent idle sampling & Markov HID drop bursts (10..=60s),
//!   2-RC sag + surface-voltage relaxation model, and 100-cycle drift with disconnect gap.
//! - Shifted bootstrap Holm 24-test non-inferiority (`base2` & `base_ewma` families),
//!   main improvement 95% CI, Regime B/D, FAR, convergence, and synthetic-data unit tests.
//!
//! Usage:
//!   cargo run --release --bin bms_bench -- --quick   # Fast smoke run
//!   cargo run --release --bin bms_bench              # Full spec run

use app_lib::bms_core::{
    band_key, bms_step, default_f_sleep, edge_boundary, i_base_act, i_idle_awake, i_lod_ua,
    i_sensor_ua, inv_knots, mid_soc, q_rf, true_soc, BandKey, BmsInput, BmsParams, BmsState,
    Confidence, ProfileSnapshot, QuantMode,
};
use rand::Rng;
use rand::SeedableRng;
use rand_chacha::ChaCha8Rng;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Regime {
    A,
    B,
    C,
    D,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum SystemKind {
    Base1,
    Base2,
    BaseEwma,
    CoreNoKnots,
    Full,
    OracleD,
    FullNoUnplugGuard,
}

struct TruthParams {
    global_mult: f64,
    rf_mult: f64,
    sensor_mult: f64,
    idle_awake_noncomp: f64,
    idle_mult: f64,
    sleep_raw: f64,
    sleep_sec_mult: f64,
    quant_phase: f64,
    quant_mode: QuantMode,
    truth_knots: [(f64, f64); 7],
}

fn draw_truth_params(regime: Regime, rng: &mut ChaCha8Rng, base_knots: &[(f64, f64); 7]) -> TruthParams {
    // Consumption order 1..=14 (exact spec 4.2)
    let global_mult = if regime == Regime::B {
        let seed_coin: f64 = rng.gen_range(0.0..1.0);
        if seed_coin < 0.5 { 0.80 } else { 1.20 }
    } else {
        1.0
    };
    let rf_mult = if regime == Regime::C {
        rng.gen_range(0.75..1.25)
    } else {
        1.0
    };
    let sensor_mult = if regime == Regime::C {
        rng.gen_range(0.85..1.15)
    } else {
        1.0
    };
    let (idle_awake_noncomp, idle_mult) = if regime == Regime::C {
        let u_awake: f64 = rng.gen_range(0.0..1.0);
        let awake = 85.0 * (650.0 / 85.0_f64).powf(u_awake);
        let mult = 0.70 + 0.60 * u_awake;
        (awake, mult)
    } else {
        (450.0, 1.0)
    };
    let sleep_raw = if regime == Regime::C {
        let u_sleep: f64 = rng.gen_range(0.0..1.0);
        50.0 + 70.0 * u_sleep
    } else {
        85.0
    };
    let sleep_sec_mult = if regime == Regime::C {
        rng.gen_range(0.70..1.30)
    } else {
        1.0
    };
    let quant_phase: f64 = rng.gen_range(0.0..1.0);
    let quant_mode = if regime == Regime::B || regime == Regime::C {
        if rng.gen_range(0.0..1.0) < 0.5 {
            QuantMode::Floor
        } else {
            QuantMode::Round
        }
    } else {
        QuantMode::Floor
    };

    let mut truth_knots = *base_knots;
    if regime == Regime::D {
        let mut m = [1.0f64; 6];
        for v in &mut m {
            *v = rng.gen_range(0.85..1.15);
        }
        let mut w_scaled = [0.0f64; 6];
        let mut sum_w = 0.0;
        for k in 0..6 {
            let wk = base_knots[k + 1].1 - base_knots[k].1;
            w_scaled[k] = wk * m[k];
            sum_w += w_scaled[k];
        }
        truth_knots[0].1 = 0.0;
        for k in 0..6 {
            truth_knots[k + 1].1 = truth_knots[k].1 + 100.0 * w_scaled[k] / sum_w;
        }
        truth_knots[6].1 = 100.0;
    }

    TruthParams {
        global_mult,
        rf_mult,
        sensor_mult,
        idle_awake_noncomp,
        idle_mult,
        sleep_raw,
        sleep_sec_mult,
        quant_phase,
        quant_mode,
        truth_knots,
    }
}

struct MarkovActivity {
    is_on: bool,
    rem_sec: u32,
    last_p_act: f64,
}

const L_OFF_MEAN: f64 = 0.85 * 8.0 + 0.15 * 142.5; // 28.175s

impl MarkovActivity {
    fn new(init_p_act: f64, rng: &mut ChaCha8Rng) -> Self {
        let mut s = Self {
            is_on: init_p_act > 0.0,
            rem_sec: 0,
            last_p_act: init_p_act,
        };
        if init_p_act > 0.0 {
            s.rem_sec = Self::draw_on_len(init_p_act, rng);
        }
        s
    }

    #[inline]
    fn mu_sub(p_act: f64) -> f64 {
        if p_act <= 0.60 { 0.675 } else { 0.925 }
    }

    #[inline]
    fn draw_on_len(p_act: f64, rng: &mut ChaCha8Rng) -> u32 {
        let mu = Self::mu_sub(p_act);
        let l_on_mean = L_OFF_MEAN * (p_act / (mu - p_act).max(0.02));
        let u_on: f64 = rng.gen_range(0.0..1.0);
        ((0.5 + u_on) * l_on_mean).round().max(1.0) as u32
    }

    #[inline]
    fn draw_off_len(rng: &mut ChaCha8Rng) -> u32 {
        let u_tail: f64 = rng.gen_range(0.0..1.0);
        let u_dur: f64 = rng.gen_range(0.0..1.0);
        if u_tail < 0.85 {
            1 + (u_dur * 15.0).floor() as u32
        } else {
            45 + (u_dur * 196.0).floor() as u32
        }
    }

    /// Returns `true` if this 1-second tick is ON.
    fn step_is_on(&mut self, p_act: f64, rng: &mut ChaCha8Rng) -> bool {
        if (p_act - self.last_p_act).abs() > 1e-12 {
            self.last_p_act = p_act;
            if p_act <= 0.0 {
                self.is_on = false;
                self.rem_sec = 0;
            } else {
                self.is_on = true;
                self.rem_sec = Self::draw_on_len(p_act, rng);
            }
        }
        if p_act <= 0.0 {
            return false;
        }
        if self.rem_sec == 0 {
            self.is_on = !self.is_on;
            self.rem_sec = if self.is_on {
                Self::draw_on_len(p_act, rng)
            } else {
                Self::draw_off_len(rng)
            };
        }
        self.rem_sec -= 1;
        self.is_on
    }
}

#[inline]
fn q_raw(v: f64, phase: f64, mode: QuantMode) -> u8 {
    match mode {
        QuantMode::Floor => (v + phase).floor().clamp(0.0, 100.0) as u8,
        QuantMode::Round => (v + phase).round().clamp(0.0, 100.0) as u8,
    }
}

#[inline]
fn quantize_hyst(v: f64, prev_q: u8, t: u64, phase: f64, mode: QuantMode) -> u8 {
    if t == 0 {
        return q_raw(v, phase, mode);
    }
    let pq = prev_q as f64;
    let (lo, hi) = match mode {
        QuantMode::Floor => (pq - phase, pq + 1.0 - phase),
        QuantMode::Round => (pq - 0.5 - phase, pq + 0.5 - phase),
    };
    if v < lo - 0.35 || v > hi + 0.35 {
        q_raw(v, phase, mode)
    } else {
        prev_q
    }
}

#[derive(Clone, Copy)]
struct TickTrace {
    t: u64,
    input: BmsInput,
    t_act_true: f64,
}

struct TraceResult {
    ticks: Vec<TickTrace>,
    t_reach_notify: Option<u64>,
}

fn scenario_schedule(scenario_id: u32, t: u64, switched_8k: bool) -> (ProfileSnapshot, f64, f64, f64) {
    let mut prof = ProfileSnapshot::default();
    let mut q_true = 300.0;
    let mut rho_true = 1.0;
    let p_act = match scenario_id {
        1 => {
            if switched_8k {
                prof.cfg_hz = 8000;
                rho_true = 0.70;
            } else {
                prof.cfg_hz = 1000;
                rho_true = 1.0;
            }
            0.60
        }
        2 => {
            prof.cfg_hz = 4000;
            if t % 3300 < 2400 { 0.80 } else { 0.05 }
        }
        3 => {
            prof.cfg_hz = 1000;
            0.70
        }
        4 => {
            prof.cfg_hz = 8000;
            0.70
        }
        5 => {
            prof.cfg_hz = 2000;
            prof.hyper = true;
            0.60
        }
        6 => {
            prof.cfg_hz = 4000;
            0.30
        }
        7 => {
            prof.cfg_hz = 1000;
            0.03
        }
        8 => {
            prof.cfg_hz = 4000;
            if t % 3600 < 600 { 0.05 } else { 0.85 }
        }
        9 => {
            prof.cfg_hz = 4000;
            if t % 3600 < 3000 { 0.85 } else { 0.05 }
        }
        10 => {
            prof.cfg_hz = 4000;
            if t < 10_800 { 0.0 } else { 0.20 }
        }
        11 => {
            prof.cfg_hz = 8000;
            rho_true = 0.35;
            0.60
        }
        12 => {
            prof.cfg_hz = 4000;
            q_true = 240.0;
            0.60
        }
        _ => {
            prof.cfg_hz = 1000;
            0.60
        }
    };
    (prof, q_true, rho_true, p_act)
}

fn generate_trace(scenario_id: u32, regime: Regime, seed: u64, base_params: &BmsParams) -> TraceResult {
    let mut rng = ChaCha8Rng::seed_from_u64(0x7000_0000 ^ seed);
    let tp = draw_truth_params(regime, &mut rng, &base_params.knots);

    let (_, q_true, _, init_p_act) = scenario_schedule(scenario_id, 0, false);
    let mut act = MarkovActivity::new(init_p_act, &mut rng);

    let mut z_phys = 100.0f64;
    let mut v_rc1 = 0.0f64;
    let mut v_rc2 = 0.0f64;
    let mut v_sag_ema = 0.0f64;
    let mut g_true = 0.0f64;
    let mut prev_q = 100u8;
    let mut hid_drop_rem_sec = 0u32;

    let mut switched_8k = false;
    let mut last_valid_hw_pct: Option<u8> = None;
    let mut c_20 = 0u32;
    let mut t_reach_notify: Option<u64> = None;

    let mut ticks = Vec::with_capacity(60_000);
    let e_rc1 = (-1.0 / 25.0_f64).exp();
    let e_rc2 = (-1.0 / 300.0_f64).exp();
    let a_sag = 1.0 - (-1.0 / 8.0_f64).exp();
    // AI #3 unplug-relaxation truth model (zero during single discharge; armed on 100-cycle unplug)
    let relax_delta = 0.0f64;
    let mut v_relax = 0.0f64;
    let tau_relax = 900.0f64;
    let e_relax = (-1.0 / tau_relax).exp();

    for t in 0..432_000u64 {
        let (prof, _, rho_true, p_act) = scenario_schedule(scenario_id, t, switched_8k);
        let is_on = act.step_is_on(p_act, &mut rng);

        let (active_us, t_act_true, t_idle_true, pkt_count, clk, scr, vel_inch) = if is_on {
            let u_sub: f64 = rng.gen_range(0.0..1.0);
            let act_sub = if p_act <= 0.60 {
                0.35 + 0.65 * u_sub
            } else {
                0.85 + 0.15 * u_sub
            };
            let clk = u64::from(rng.gen_range(0.0..1.0) < 0.4);
            let scr = u64::from(rng.gen_range(0.0..1.0) < 0.1);
            let vel_inch = if regime == Regime::C {
                rng.gen_range(2.0..12.0)
            } else {
                0.0
            };
            let au = (act_sub * 1_000_000.0).round() as u64;
            let ta = au as f64 / 1e6;
            let ti = 1.0 - ta;
            g_true = 0.0;
            let pkts = (prof.cfg_hz as f64 * rho_true * ta).round() as u64;
            (au, ta, ti, pkts, clk, scr, vel_inch)
        } else {
            g_true += 1.0;
            (0, 0.0, 1.0, 0, 0, 0, 0.0)
        };

        let (hid_sample_arrived, hid_ok) = if t % 2 == 0 {
            if regime == Regime::C {
                if hid_drop_rem_sec > 0 {
                    hid_drop_rem_sec = hid_drop_rem_sec.saturating_sub(2);
                    (true, false)
                } else {
                    let u_start: f64 = rng.gen_range(0.0..1.0);
                    if u_start < 0.002 {
                        let u_dur: f64 = rng.gen_range(0.0..1.0);
                        hid_drop_rem_sec = 10 + (u_dur * 51.0).floor() as u32;
                        (true, false)
                    } else {
                        (true, true)
                    }
                }
            } else {
                (true, true)
            }
        } else {
            (false, false)
        };

        let i_sens = i_sensor_ua(prof.hyper, prof.fps20k) as f64;
        let i_lod = i_lod_ua(prof.lod_code) as f64;
        let i_idle_awake_true = if !prof.hyper {
            tp.idle_awake_noncomp
        } else {
            (650.0 + i_sens * tp.sensor_mult + i_lod + 850.0) * tp.idle_mult
        };
        let i_sleep_true = tp.sleep_raw.min(i_idle_awake_true);
        let sleep_sec_true = prof.sleep_sec as f64 * tp.sleep_sec_mult;
        let i_idle_cur_ua = if g_true > sleep_sec_true {
            i_sleep_true
        } else {
            i_idle_awake_true
        };
        let i_act_cur_ua = 1000.0
            + i_sens * tp.sensor_mult
            + i_lod
            + if prof.msync { 200.0 } else { 0.0 };

        let q_true_uas = t_act_true * i_act_cur_ua
            + t_idle_true * i_idle_cur_ua
            + (pkt_count as f64 * q_rf(prof.cfg_hz) as f64 * tp.rf_mult) / 1000.0
            + ((4500 * clk + 1500 * scr) as f64) / 1000.0
            + if regime == Regime::C {
                vel_inch * 16.0
            } else {
                0.0
            };

        let i_true_ma = (q_true_uas * tp.global_mult) / 1000.0;
        let dt_hours = 1.0 / 3600.0;
        let delta_q_true_mah = i_true_ma * dt_hours;
        z_phys = (z_phys - (delta_q_true_mah / q_true) * 100.0).clamp(0.0, 100.0);

        let i_a = i_true_ma / 1000.0;
        v_rc1 = v_rc1 * e_rc1 + i_a * 0.060 * (1.0 - e_rc1);
        v_rc2 = v_rc2 * e_rc2 + i_a * 0.080 * (1.0 - e_rc2);
        let v_sag_mv = (i_a * 0.180 + v_rc1 + v_rc2) * 1000.0;
        let z_ocv = inv_knots(z_phys, &tp.truth_knots);
        let kappa = if z_ocv >= 85.0 {
            11.2
        } else if z_ocv >= 25.0 {
            5.8
        } else if z_ocv >= 10.0 {
            9.5
        } else {
            18.0
        };
        v_sag_ema += a_sag * (v_sag_mv / kappa - v_sag_ema);
        let v_soc_pct = (z_ocv
            - v_sag_ema
            - relax_delta * ((z_phys - 95.0) / 5.0).clamp(0.0, 1.0)
            + v_relax)
            .clamp(0.0, 100.0);
        v_relax *= e_relax;

        prev_q = quantize_hyst(v_soc_pct, prev_q, t, tp.quant_phase, tp.quant_mode);
        let hw_pct = prev_q;

        if hid_sample_arrived && hid_ok {
            last_valid_hw_pct = Some(hw_pct);
            if scenario_id == 1 && !switched_8k && hw_pct <= 50 {
                switched_8k = true;
            }
        }
        if let Some(lv) = last_valid_hw_pct {
            if lv <= 20 {
                c_20 += 1;
                if c_20 == 300 && t_reach_notify.is_none() {
                    t_reach_notify = Some(t.saturating_sub(299));
                }
            } else {
                c_20 = 0;
            }
        }

        let mono_ms = (t + 1) * 1000;
        ticks.push(TickTrace {
            t,
            input: BmsInput {
                mono_ms,
                epoch_ms: 1_700_000_000_000 + mono_ms,
                hid_sample_arrived,
                hid_ok,
                hw_pct,
                is_charging: false,
                is_wired: false,
                is_connected: true,
                pkt_count,
                l1_counts: 0,
                clicks: clk,
                scrolls: scr,
                active_us,
                obs_hz: prof.cfg_hz,
                profile: prof,
            },
            t_act_true,
        });

        if z_phys <= 0.0 {
            break;
        }
    }

    TraceResult {
        ticks,
        t_reach_notify,
    }
}

struct EvalResult {
    e_raw: f64,
    e_disp: f64,
    q_eff_final: f64,
    active_band_updates_at_reach: u32,
    kalman_judged_count: u32,
    kalman_anom_count: u32,
    ever_low_confidence: bool,
    q_eff_at_upd5: Option<f64>,
}

fn params_for_system(sys: SystemKind, base_params: &BmsParams) -> BmsParams {
    let mut params = base_params.clone();
    match sys {
        SystemKind::Base2 => {
            params.flags.enable_lipo_knots = true;
            params.flags.enable_kalman_q_eff = false;
        }
        SystemKind::CoreNoKnots => {
            params.flags.enable_lipo_knots = false;
            params.flags.enable_kalman_q_eff = true;
        }
        SystemKind::Full | SystemKind::OracleD => {
            params.flags.enable_lipo_knots = true;
            params.flags.enable_kalman_q_eff = true;
        }
        SystemKind::FullNoUnplugGuard => {
            params.flags.enable_lipo_knots = true;
            params.flags.enable_kalman_q_eff = true;
            params.post_unplug_min_sec = 0.0;
            params.post_unplug_min_mah = 0.0;
        }
        SystemKind::Base1 | SystemKind::BaseEwma => {}
    }
    params.with_recomputed_hash()
}

fn evaluate_system(
    sys: SystemKind,
    scenario_id: u32,
    trace: &TraceResult,
    base_params: &BmsParams,
) -> EvalResult {
    let checkpoints: &[u8] = if scenario_id == 1 {
        &[45, 40, 35]
    } else {
        &[95, 80, 60, 40]
    };

    let params = params_for_system(sys, base_params);

    let init_prof = trace
        .ticks
        .first()
        .map(|x| x.input.profile)
        .unwrap_or_default();
    let mut state = BmsState::new(init_prof, &params);

    // State for Base1 & BaseEwma
    let mut b1_z = 100.0f64;
    let mut ewma_min_hw: Option<u8> = None;
    let mut ewma_last_edge_t: u64 = 0;
    let mut ewma_r: Option<f64> = None;

    // Prefix sum of t_act_true for OracleD window [t_s..=t_reach_notify]
    let mut act_prefix: Vec<f64> = Vec::new();
    if sys == SystemKind::OracleD {
        act_prefix.reserve(trace.ticks.len() + 1);
        act_prefix.push(0.0);
        let mut acc = 0.0;
        for tk in &trace.ticks {
            acc += tk.t_act_true;
            act_prefix.push(acc);
        }
    }

    let mut cp_done = vec![false; checkpoints.len()];
    let mut err_raw = vec![1.0f64; checkpoints.len()];
    let mut err_disp = vec![1.0f64; checkpoints.len()];
    let mut active_updates_at_reach = 0u32;
    let mut kalman_judged_count = 0u32;
    let mut kalman_anom_count = 0u32;
    let mut ever_low_confidence = false;
    let mut q_eff_at_upd5: Option<f64> = None;

    for (idx_t, tk) in trace.ticks.iter().enumerate() {
        let inp = &tk.input;
        let eff_hz = inp.profile.cfg_hz.max(inp.obs_hz).clamp(125, 8000);
        let cur_band = band_key(eff_hz, inp.profile.hyper);

        let (h_raw_to_th, h_disp_to_th) = match sys {
            SystemKind::Base1 => {
                if inp.hid_sample_arrived && inp.hid_ok {
                    b1_z = mid_soc(inp.hw_pct, &params);
                }
                let f_slp = default_f_sleep(inp.profile.sleep_sec);
                let i_act = i_base_act(inp.profile) as f64 / 1000.0
                    + (eff_hz as f64 * q_rf(eff_hz) as f64 / 1_000_000.0)
                    + 0.15;
                let i_idle =
                    ((1.0 - f_slp) * i_idle_awake(inp.profile) as f64 + f_slp * 85.0) / 1000.0;
                let i_mix = 0.45 * i_act + 0.55 * i_idle;
                let target_th = true_soc(
                    edge_boundary(inp.profile.notify_threshold_pct, params.quant_mode),
                    &params,
                );
                let h = (300.0 * (b1_z - target_th).max(0.0) / 100.0)
                    / i_mix.max(params.display_i_min_ma);
                (Some(h), Some(h))
            }
            SystemKind::BaseEwma => {
                if ewma_r.is_none() {
                    let f_slp = default_f_sleep(inp.profile.sleep_sec);
                    let i_act = i_base_act(inp.profile) as f64 / 1000.0
                        + (eff_hz as f64 * q_rf(eff_hz) as f64 / 1_000_000.0)
                        + 0.15;
                    let i_idle =
                        ((1.0 - f_slp) * i_idle_awake(inp.profile) as f64 + f_slp * 85.0) / 1000.0;
                    let i_mix = 0.45 * i_act + 0.55 * i_idle;
                    ewma_r = Some((i_mix / 3.0).max(0.05));
                }
                if inp.hid_sample_arrived && inp.hid_ok {
                    match ewma_min_hw {
                        None => {
                            ewma_min_hw = Some(inp.hw_pct);
                            ewma_last_edge_t = tk.t;
                        }
                        Some(m) if inp.hw_pct < m => {
                            let d_pct = (m - inp.hw_pct) as f64;
                            let dt_edge = tk.t.saturating_sub(ewma_last_edge_t).max(1) as f64;
                            let r_obs = d_pct / (dt_edge / 3600.0);
                            let prev = ewma_r.unwrap();
                            ewma_r = Some(0.70 * prev + 0.30 * r_obs);
                            ewma_min_hw = Some(inp.hw_pct);
                            ewma_last_edge_t = tk.t;
                        }
                        _ => {}
                    }
                }
                let r = ewma_r.unwrap().max(0.05);
                let h = ((inp.hw_pct as f64 - inp.profile.notify_threshold_pct as f64).max(0.0)) / r;
                (Some(h), Some(h))
            }
            _ => {
                let (ns, out) = bms_step(&state, inp, &params);
                state = ns;
                if out.kalman_judged {
                    kalman_judged_count += 1;
                    if state.consec_anom_count > 0 {
                        kalman_anom_count += 1;
                    }
                }
                if out.confidence == Confidence::Low {
                    ever_low_confidence = true;
                }
                if q_eff_at_upd5.is_none() && state.bands[cur_band as usize].update_count == 5 {
                    q_eff_at_upd5 = Some(state.bands[cur_band as usize].q_eff_mah);
                }
                if sys == SystemKind::OracleD {
                    if let Some(tr) = trace.t_reach_notify {
                        if tr >= tk.t && (tr as usize) < trace.ticks.len() {
                            let win_len = (tr - tk.t + 1) as f64;
                            let d_ora = ((act_prefix[tr as usize + 1] - act_prefix[idx_t]) / win_len)
                                .clamp(0.0, 1.0);
                            let idx = cur_band as usize;
                            let i_act = i_base_act(inp.profile) as f64 / 1000.0
                                + (eff_hz as f64 * q_rf(eff_hz) as f64 / 1_000_000.0)
                                    * state.bands[idx].rho
                                + state.i_kin_ewma_ma;
                            let i_idle = ((1.0 - state.f_sleep) * i_idle_awake(inp.profile) as f64
                                + state.f_sleep * 85.0)
                                / 1000.0;
                            let i_mix = d_ora * i_act + (1.0 - d_ora) * i_idle;
                            let target_th = true_soc(
                                edge_boundary(inp.profile.notify_threshold_pct, params.quant_mode),
                                &params,
                            );
                            let h = (state.bands[idx].q_eff_mah
                                * (state.z_true - target_th).max(0.0)
                                / 100.0)
                                / i_mix.max(params.display_i_min_ma);
                            (Some(h), Some(h))
                        } else {
                            (out.raw_to_threshold_hours, out.display_to_threshold_hours)
                        }
                    } else {
                        (out.raw_to_threshold_hours, out.display_to_threshold_hours)
                    }
                } else {
                    (out.raw_to_threshold_hours, out.display_to_threshold_hours)
                }
            }
        };

        if trace.t_reach_notify == Some(tk.t) {
            active_updates_at_reach = state.bands[cur_band as usize].update_count;
        }

        if inp.hid_sample_arrived && inp.hid_ok {
            if let Some(hr) = h_raw_to_th {
                for (ci, &s) in checkpoints.iter().enumerate() {
                    if !cp_done[ci] && inp.hw_pct <= s {
                        cp_done[ci] = true;
                        if let Some(tr) = trace.t_reach_notify {
                            if tr >= tk.t && hr.is_finite() {
                                let t_true = (tr - tk.t) as f64 / 3600.0;
                                let denom = t_true.max(1.0 / 60.0);
                                err_raw[ci] = ((hr - t_true).abs() / denom).min(1.0);
                                if let Some(hd) = h_disp_to_th {
                                    if hd.is_finite() {
                                        err_disp[ci] = ((hd - t_true).abs() / denom).min(1.0);
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    let last_band = trace
        .ticks
        .last()
        .map(|tk| band_key(tk.input.profile.cfg_hz, tk.input.profile.hyper))
        .unwrap_or(BandKey::LowHzStd);

    EvalResult {
        e_raw: err_raw.iter().sum::<f64>() / checkpoints.len() as f64,
        e_disp: err_disp.iter().sum::<f64>() / checkpoints.len() as f64,
        q_eff_final: state.bands[last_band as usize].q_eff_mah,
        active_band_updates_at_reach: active_updates_at_reach,
        kalman_judged_count,
        kalman_anom_count,
        ever_low_confidence,
        q_eff_at_upd5,
    }
}

// ============================================================================
// Statistical Bootstrap & Holm Step-Down Procedures
// ============================================================================

pub fn sample_median(mut vals: Vec<f64>) -> f64 {
    let n = vals.len();
    if n == 0 {
        return f64::NAN;
    }
    vals.sort_by(|a, b| a.total_cmp(b));
    if n % 2 == 1 {
        vals[n / 2]
    } else {
        0.5 * (vals[n / 2 - 1] + vals[n / 2])
    }
}

pub fn bootstrap_median_ci95(diffs: &[f64], b_iters: usize, seed: u64) -> (f64, f64, f64) {
    let n = diffs.len();
    let obs_med = sample_median(diffs.to_vec());
    let mut rng = ChaCha8Rng::seed_from_u64(seed);
    let mut boot_meds = Vec::with_capacity(b_iters);
    let mut buf = vec![0.0f64; n];

    for _ in 0..b_iters {
        for slot in &mut buf {
            let idx = rng.gen_range(0..n);
            *slot = diffs[idx];
        }
        buf.sort_by(|a, b| a.total_cmp(b));
        let m = if n % 2 == 1 {
            buf[n / 2]
        } else {
            0.5 * (buf[n / 2 - 1] + buf[n / 2])
        };
        boot_meds.push(m);
    }
    boot_meds.sort_by(|a, b| a.total_cmp(b));
    let lo_idx = ((0.025 * b_iters as f64).floor() as usize).saturating_sub(1).min(b_iters - 1);
    let hi_idx = ((0.975 * b_iters as f64).floor() as usize).saturating_sub(1).min(b_iters - 1);
    (obs_med, boot_meds[lo_idx], boot_meds[hi_idx])
}

pub fn bootstrap_mean_ci95(vals: &[f64], b_iters: usize, seed: u64) -> (f64, f64, f64) {
    let n = vals.len();
    let obs_mean = vals.iter().sum::<f64>() / n as f64;
    let mut rng = ChaCha8Rng::seed_from_u64(seed);
    let mut boot_means = Vec::with_capacity(b_iters);

    for _ in 0..b_iters {
        let mut sum = 0.0f64;
        for _ in 0..n {
            let idx = rng.gen_range(0..n);
            sum += vals[idx];
        }
        boot_means.push(sum / n as f64);
    }
    boot_means.sort_by(|a, b| a.total_cmp(b));
    let lo_idx = ((0.025 * b_iters as f64).floor() as usize).saturating_sub(1).min(b_iters - 1);
    let hi_idx = ((0.975 * b_iters as f64).floor() as usize).saturating_sub(1).min(b_iters - 1);
    (obs_mean, boot_means[lo_idx], boot_means[hi_idx])
}

pub fn shifted_bootstrap_noninf_p(diffs: &[f64], margin: f64, b_iters: usize, seed: u64) -> f64 {
    let n = diffs.len();
    let theta_hat = sample_median(diffs.to_vec());
    let shifted: Vec<f64> = diffs.iter().map(|&d| d - theta_hat + margin).collect();

    let mut rng = ChaCha8Rng::seed_from_u64(seed);
    let mut buf = vec![0.0f64; n];
    let mut le_count = 0usize;

    for _ in 0..b_iters {
        for slot in &mut buf {
            let idx = rng.gen_range(0..n);
            *slot = shifted[idx];
        }
        buf.sort_by(|a, b| a.total_cmp(b));
        let m = if n % 2 == 1 {
            buf[n / 2]
        } else {
            0.5 * (buf[n / 2 - 1] + buf[n / 2])
        };
        if m <= theta_hat {
            le_count += 1;
        }
    }
    (1 + le_count) as f64 / (b_iters + 1) as f64
}

pub fn holm_step_down_all_pass(p_values: &[f64], alpha: f64) -> bool {
    let m = p_values.len();
    let mut indexed: Vec<(f64, usize)> = p_values.iter().copied().enumerate().map(|(i, p)| (p, i)).collect();
    indexed.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
    for (k_zero, &(p, _)) in indexed.iter().enumerate() {
        let k = k_zero + 1;
        let thresh = alpha / ((m + 1 - k) as f64);
        if !(p < thresh) {
            return false;
        }
    }
    true
}

// ============================================================================
// Invariant Scenarios 13 & 14 + 100-Cycle Long-Term Drift
// ============================================================================

/// Scenario 13: Play & Charge invariant.
/// `z_phys = 60%`, `is_charging = true`, `is_wired = true`, `I_true = -266 mA`, `t = 0..=1800`.
/// Asserts `raw_remaining_hours.is_none()` and zero Kalman updates throughout.
fn run_scenario_13_invariant(base_params: &BmsParams) -> Result<(), String> {
    let params = params_for_system(SystemKind::Full, base_params);
    let mut prof = ProfileSnapshot::default();
    prof.cfg_hz = 1000;
    let mut state = BmsState::new(prof, &params);

    let q_true = 300.0f64;
    let i_true_ma = -266.0f64;
    let mut z_phys = 60.0f64;

    for t in 0..=1800u64 {
        z_phys = (z_phys - (i_true_ma / 3600.0 / q_true) * 100.0).clamp(0.0, 100.0);
        let z_ocv = inv_knots(z_phys, &params.knots);
        let hw_pct = z_ocv.floor().clamp(0.0, 100.0) as u8;
        let mono_ms = (t + 1) * 1000;
        let hid_arrived = t % 2 == 0;

        let inp = BmsInput {
            mono_ms,
            epoch_ms: 1_700_000_000_000 + mono_ms,
            hid_sample_arrived: hid_arrived,
            hid_ok: hid_arrived,
            hw_pct,
            is_charging: true,
            is_wired: true,
            is_connected: true,
            pkt_count: 600,
            l1_counts: 0,
            clicks: 1,
            scrolls: 0,
            active_us: 600_000,
            obs_hz: prof.cfg_hz,
            profile: prof,
        };

        let (ns, out) = bms_step(&state, &inp, &params);
        state = ns;

        if out.raw_remaining_hours.is_some() {
            return Err(format!("Sc13 t={t}: expected raw_remaining_hours=None, got {:?}", out.raw_remaining_hours));
        }
        if out.kalman_updated || out.kalman_judged {
            return Err(format!("Sc13 t={t}: unexpected Kalman activity during charging"));
        }
        if !out.z_true.is_finite() || !out.virtual_soc_pct.is_finite() {
            return Err(format!("Sc13 t={t}: non-finite SoC output"));
        }
    }

    if state.bands.iter().any(|b| b.update_count != 0) {
        return Err("Sc13: expected zero band update_count after Play & Charge".to_string());
    }
    if state.anchor.is_some() {
        return Err("Sc13: expected anchor=None during charging".to_string());
    }
    Ok(())
}

/// Scenario 14: PC Sleep & Clock +/-1h invariant.
/// `z_phys = 80%`, at `t = 600` jump `mono += 10_800_000, epoch += 3_600_000` (and `-1h` wall clock at `t = 900`).
/// Asserts anchor is cleared on sleep/jump and all outputs remain finite.
fn run_scenario_14_invariant(base_params: &BmsParams) -> Result<(), String> {
    let params = params_for_system(SystemKind::Full, base_params);
    let mut prof = ProfileSnapshot::default();
    prof.cfg_hz = 8000;
    let mut state = BmsState::new(prof, &params);

    let q_true = 300.0f64;
    let i_true_ma = 15.0f64;
    let mut z_phys = 80.0f64;
    let mut mono_ms = 0u64;
    let mut epoch_ms = 1_700_000_000_000u64;

    for t in 0..=1200u64 {
        if t == 600 {
            mono_ms += 10_800_000;
            epoch_ms += 3_600_000;
        } else if t == 900 {
            mono_ms += 1000;
            epoch_ms = epoch_ms.saturating_sub(3_600_000);
        } else {
            mono_ms += 1000;
            epoch_ms += 1000;
        }

        z_phys = (z_phys - (i_true_ma / 3600.0 / q_true) * 100.0).clamp(0.0, 100.0);
        let z_ocv = inv_knots(z_phys, &params.knots);
        let hw_pct = z_ocv.floor().clamp(0.0, 100.0) as u8;
        let hid_arrived = t % 2 == 0;

        let inp = BmsInput {
            mono_ms,
            epoch_ms,
            hid_sample_arrived: hid_arrived,
            hid_ok: hid_arrived,
            hw_pct,
            is_charging: false,
            is_wired: false,
            is_connected: true,
            pkt_count: 4000,
            l1_counts: 0,
            clicks: 0,
            scrolls: 0,
            active_us: 500_000,
            obs_hz: prof.cfg_hz,
            profile: prof,
        };

        let (ns, out) = bms_step(&state, &inp, &params);
        state = ns;

        if t == 600 && state.anchor.is_some() {
            return Err("Sc14 t=600: expected anchor to be cleared after PC sleep jump".to_string());
        }
        if t == 900 && !out.clock_jump_event {
            return Err("Sc14 t=900: expected clock_jump_event=true on -1h wall clock jump".to_string());
        }

        let all_finite = out.z_true.is_finite()
            && out.virtual_soc_pct.is_finite()
            && out.avg_current_ma.is_finite()
            && out.raw_current_ma.is_finite()
            && out.q_eff_active_band_mah.is_finite()
            && out.d_pred.is_finite()
            && out.raw_remaining_hours.map_or(true, |h| h.is_finite())
            && out.display_remaining_hours.map_or(true, |h| h.is_finite())
            && out.raw_to_threshold_hours.map_or(true, |h| h.is_finite())
            && out.display_to_threshold_hours.map_or(true, |h| h.is_finite());
        if !all_finite {
            return Err(format!("Sc14 t={t}: non-finite output detected"));
        }
    }

    Ok(())
}

/// 100-cycle long-term drift (`HighHzStd`, exempt from 432,000s single-discharge limit).
/// Each cycle: 1s charging -> 10s disconnect gap -> 1s wireless unplug with
/// `relax_delta = 3.0, v_relax = 3.0, tau_relax = 900.0`, then discharge to `z_phys <= 10%`.
/// Returns `(rel_drift_full, rel_drift_noguard)`.
fn run_drift_100_cycles(seed: u64, n_cycles: usize, base_params: &BmsParams) -> (f64, f64) {
    let params_full = params_for_system(SystemKind::Full, base_params);
    let params_noguard = params_for_system(SystemKind::FullNoUnplugGuard, base_params);

    let mut prof = ProfileSnapshot::default();
    prof.cfg_hz = 8000;
    prof.hyper = false; // HighHzStd

    let mut state_full = BmsState::new(prof, &params_full);
    let mut state_noguard = BmsState::new(prof, &params_noguard);

    let mut rng = ChaCha8Rng::seed_from_u64(0x7000_0000 ^ seed);
    let tp = draw_truth_params(Regime::A, &mut rng, &base_params.knots);
    let q_true = 300.0f64;
    let p_act = 0.70f64;
    let mut act = MarkovActivity::new(p_act, &mut rng);

    let e_rc1 = (-1.0 / 25.0_f64).exp();
    let e_rc2 = (-1.0 / 300.0_f64).exp();
    let a_sag = 1.0 - (-1.0 / 8.0_f64).exp();
    let tau_relax = 900.0f64;
    let e_relax = (-1.0 / tau_relax).exp();

    let mut mono_ms = 0u64;
    let mut epoch_ms = 1_700_000_000_000u64;

    let mut step_both = |inp: &BmsInput| {
        let (nf, _) = bms_step(&state_full, inp, &params_full);
        state_full = nf;
        let (nn, _) = bms_step(&state_noguard, inp, &params_noguard);
        state_noguard = nn;
    };

    for _cycle in 0..n_cycles {
        // 1) 1s charging tick at 100%
        mono_ms += 1000;
        epoch_ms += 1000;
        let inp_chg = BmsInput {
            mono_ms,
            epoch_ms,
            hid_sample_arrived: true,
            hid_ok: true,
            hw_pct: 100,
            is_charging: true,
            is_wired: true,
            is_connected: true,
            pkt_count: 0,
            l1_counts: 0,
            clicks: 0,
            scrolls: 0,
            active_us: 0,
            obs_hz: prof.cfg_hz,
            profile: prof,
        };
        step_both(&inp_chg);

        // 2) 10s disconnect gap (USB cable pulled -> wireless dongle re-enumeration)
        for _ in 0..10 {
            mono_ms += 1000;
            epoch_ms += 1000;
            let inp_disc = BmsInput {
                mono_ms,
                epoch_ms,
                hid_sample_arrived: false,
                hid_ok: false,
                hw_pct: 100,
                is_charging: false,
                is_wired: false,
                is_connected: false,
                pkt_count: 0,
                l1_counts: 0,
                clicks: 0,
                scrolls: 0,
                active_us: 0,
                obs_hz: prof.cfg_hz,
                profile: prof,
            };
            step_both(&inp_disc);
        }

        // 3) 1s wireless unplug tick (arms AI #3 unplug-relaxation truth model)
        mono_ms += 1000;
        epoch_ms += 1000;
        let inp_unplug = BmsInput {
            mono_ms,
            epoch_ms,
            hid_sample_arrived: true,
            hid_ok: true,
            hw_pct: 100,
            is_charging: false,
            is_wired: false,
            is_connected: true,
            pkt_count: 0,
            l1_counts: 0,
            clicks: 0,
            scrolls: 0,
            active_us: 0,
            obs_hz: prof.cfg_hz,
            profile: prof,
        };
        step_both(&inp_unplug);

        // 4) Wireless discharge until z_phys <= 10.0 (exempt from 432,000s cap)
        let mut z_phys = 100.0f64;
        let mut v_rc1 = 0.0f64;
        let mut v_rc2 = 0.0f64;
        let mut v_sag_ema = 0.0f64;
        let mut g_true = 0.0f64;
        let mut prev_q = 100u8;
        let relax_delta = 3.0f64;
        let mut v_relax = 3.0f64;
        let mut t_cyc = 0u64;

        loop {
            let is_on = act.step_is_on(p_act, &mut rng);
            let (active_us, t_act_true, t_idle_true, pkt_count, clk, scr) = if is_on {
                let u_sub: f64 = rng.gen_range(0.0..1.0);
                let act_sub = 0.85 + 0.15 * u_sub;
                let clk = u64::from(rng.gen_range(0.0..1.0) < 0.4);
                let scr = u64::from(rng.gen_range(0.0..1.0) < 0.1);
                let au = (act_sub * 1_000_000.0).round() as u64;
                let ta = au as f64 / 1e6;
                let ti = 1.0 - ta;
                g_true = 0.0;
                let pkts = (prof.cfg_hz as f64 * ta).round() as u64;
                (au, ta, ti, pkts, clk, scr)
            } else {
                g_true += 1.0;
                (0, 0.0, 1.0, 0, 0, 0)
            };

            let hid_arrived = t_cyc % 2 == 0;
            let i_sens = i_sensor_ua(prof.hyper, prof.fps20k) as f64;
            let i_lod = i_lod_ua(prof.lod_code) as f64;
            let i_idle_awake_true = tp.idle_awake_noncomp;
            let i_sleep_true = tp.sleep_raw.min(i_idle_awake_true);
            let sleep_sec_true = prof.sleep_sec as f64 * tp.sleep_sec_mult;
            let i_idle_cur_ua = if g_true > sleep_sec_true {
                i_sleep_true
            } else {
                i_idle_awake_true
            };
            let i_act_cur_ua = 1000.0
                + i_sens * tp.sensor_mult
                + i_lod
                + if prof.msync { 200.0 } else { 0.0 };

            let q_true_uas = t_act_true * i_act_cur_ua
                + t_idle_true * i_idle_cur_ua
                + (pkt_count as f64 * q_rf(prof.cfg_hz) as f64 * tp.rf_mult) / 1000.0
                + ((4500 * clk + 1500 * scr) as f64) / 1000.0;

            let i_true_ma = (q_true_uas * tp.global_mult) / 1000.0;
            let delta_q_true_mah = i_true_ma / 3600.0;
            z_phys = (z_phys - (delta_q_true_mah / q_true) * 100.0).clamp(0.0, 100.0);

            let i_a = i_true_ma / 1000.0;
            v_rc1 = v_rc1 * e_rc1 + i_a * 0.060 * (1.0 - e_rc1);
            v_rc2 = v_rc2 * e_rc2 + i_a * 0.080 * (1.0 - e_rc2);
            let v_sag_mv = (i_a * 0.180 + v_rc1 + v_rc2) * 1000.0;
            let z_ocv = inv_knots(z_phys, &tp.truth_knots);
            let kappa = if z_ocv >= 85.0 {
                11.2
            } else if z_ocv >= 25.0 {
                5.8
            } else if z_ocv >= 10.0 {
                9.5
            } else {
                18.0
            };
            v_sag_ema += a_sag * (v_sag_mv / kappa - v_sag_ema);
            let v_soc_pct = (z_ocv
                - v_sag_ema
                - relax_delta * ((z_phys - 95.0) / 5.0).clamp(0.0, 1.0)
                + v_relax)
                .clamp(0.0, 100.0);
            v_relax *= e_relax;

            prev_q = quantize_hyst(v_soc_pct, prev_q, t_cyc, tp.quant_phase, tp.quant_mode);

            mono_ms += 1000;
            epoch_ms += 1000;
            let inp = BmsInput {
                mono_ms,
                epoch_ms,
                hid_sample_arrived: hid_arrived,
                hid_ok: hid_arrived,
                hw_pct: prev_q,
                is_charging: false,
                is_wired: false,
                is_connected: true,
                pkt_count,
                l1_counts: 0,
                clicks: clk,
                scrolls: scr,
                active_us,
                obs_hz: prof.cfg_hz,
                profile: prof,
            };
            step_both(&inp);

            t_cyc += 1;
            if z_phys <= 10.0 {
                break;
            }
        }
    }

    let idx = BandKey::HighHzStd as usize;
    let drift_full = (state_full.bands[idx].q_eff_mah - q_true) / q_true;
    let drift_noguard = (state_noguard.bands[idx].q_eff_mah - q_true) / q_true;
    (drift_full, drift_noguard)
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let quick = args.iter().any(|a| a == "--quick");

    // Full BMS_SPEC.md v2.25 counts in default mode; fast counts in --quick (<15s)
    let n_main = if quick { 16usize } else { 200usize };
    let b_ci = if quick { 1_000usize } else { 10_000usize };
    let n_holm = if quick { 6usize } else { 1_000usize };
    let b_holm = if quick { 500usize } else { 100_000usize };
    let n_reg_d = if quick { 10usize } else { 500usize };
    let n_far = if quick { 20usize } else { 1_500usize };
    let n_conv = if quick { 12usize } else { 500usize };
    let n_drift_seeds = if quick { 6usize } else { 100usize };
    let n_drift_cycles = if quick { 5usize } else { 100usize };

    let params = BmsParams::default();

    println!(
        "=== MAYA DECK Virtual BMS Benchmark (v2.25, mode={}) ===",
        if quick { "QUICK" } else { "FULL" }
    );

    // 1. Main Improvement (Scenarios 1 & 2, Regime C) + CoreNoKnots reporting
    for &sc in &[1u32, 2u32] {
        let mut d1 = Vec::with_capacity(n_main);
        let mut d2 = Vec::with_capacity(n_main);
        let mut de = Vec::with_capacity(n_main);
        let mut e_full_v = Vec::with_capacity(n_main);
        let mut e_disp_v = Vec::with_capacity(n_main);
        let mut e_nk_v = Vec::with_capacity(n_main);
        let mut e_b1_v = Vec::with_capacity(n_main);
        let mut e_ora_v = Vec::with_capacity(n_main);
        let mut upd_v = Vec::with_capacity(n_main);

        for seed in 0..n_main as u64 {
            let tr = generate_trace(sc, Regime::C, seed, &params);
            let r_b1 = evaluate_system(SystemKind::Base1, sc, &tr, &params);
            let r_b2 = evaluate_system(SystemKind::Base2, sc, &tr, &params);
            let r_ew = evaluate_system(SystemKind::BaseEwma, sc, &tr, &params);
            let r_nk = evaluate_system(SystemKind::CoreNoKnots, sc, &tr, &params);
            let r_fu = evaluate_system(SystemKind::Full, sc, &tr, &params);
            let r_or = evaluate_system(SystemKind::OracleD, sc, &tr, &params);

            d1.push(r_fu.e_raw - r_b1.e_raw);
            d2.push(r_fu.e_raw - r_b2.e_raw);
            de.push(r_fu.e_raw - r_ew.e_raw);
            e_full_v.push(r_fu.e_raw);
            e_disp_v.push(r_fu.e_disp);
            e_nk_v.push(r_nk.e_raw);
            e_b1_v.push(r_b1.e_raw);
            e_ora_v.push(r_or.e_raw);
            upd_v.push(r_fu.active_band_updates_at_reach as f64);
        }

        let (m1, lb1, ub1) = bootstrap_median_ci95(&d1, b_ci, 0xC100_0000 + sc as u64);
        let (m2, lb2, ub2) = bootstrap_median_ci95(&d2, b_ci, 0xC200_0000 + sc as u64);
        let (me, lbe, ube) = bootstrap_median_ci95(&de, b_ci, 0xC300_0000 + sc as u64);
        let med_full = sample_median(e_full_v);
        let med_disp = sample_median(e_disp_v);
        let med_nk = sample_median(e_nk_v);
        let med_b1 = sample_median(e_b1_v);
        let med_ora = sample_median(e_ora_v);
        let rel_imp = 1.0 - med_full / med_b1.max(1e-9);
        let med_upd = sample_median(upd_v);

        let c_ub1 = ub1 < 0.0;
        let c_ub2 = ub2 < 0.0;
        let c_ube = ube < 0.0;
        let c_rel = rel_imp >= 0.25;
        let c_upd = med_upd >= 3.0;
        let gate_pass = c_ub1 && c_ub2 && c_ube && c_rel && c_upd;

        println!(
            "[1. Main CI Sc {sc} Regime C, n={n_main}] {} | E_full={med_full:.4} (disp={med_disp:.4}) E_no_knots={med_nk:.4} E_base1={med_b1:.4} E_oracle={med_ora:.4} rel_imp={:.1}% active_upd_med={med_upd:.1}",
            if gate_pass { "PASS" } else { "FAIL" },
            rel_imp * 100.0
        );
        println!(
            "   d^(1)={m1:+.4} [{lb1:+.4}, {ub1:+.4}] ({}) | d^(2)={m2:+.4} [{lb2:+.4}, {ub2:+.4}] ({}) | d^(ewma)={me:+.4} [{lbe:+.4}, {ube:+.4}] ({}) | rel>=25%({}) upd>=3({})",
            if c_ub1 { "PASS" } else { "FAIL" },
            if c_ub2 { "PASS" } else { "FAIL" },
            if c_ube { "PASS" } else { "FAIL" },
            if c_rel { "PASS" } else { "FAIL" },
            if c_upd { "PASS" } else { "FAIL" },
        );
    }

    // 2. Regime B Scale-Learning Sanity (Scenario 4)
    let mut b_q_err = Vec::with_capacity(n_main);
    let mut b_d2 = Vec::with_capacity(n_main);
    for seed in 0..n_main as u64 {
        let tr = generate_trace(4, Regime::B, seed, &params);
        let r_b2 = evaluate_system(SystemKind::Base2, 4, &tr, &params);
        let r_fu = evaluate_system(SystemKind::Full, 4, &tr, &params);
        let mut rng_check = ChaCha8Rng::seed_from_u64(0x7000_0000 ^ seed);
        let gm = if rng_check.gen_range(0.0..1.0) < 0.5 { 0.80 } else { 1.20 };
        let q_target = 300.0 / gm;
        b_q_err.push((r_fu.q_eff_final - q_target).abs() / q_target);
        b_d2.push(r_fu.e_raw - r_b2.e_raw);
    }
    println!(
        "[2. Regime B Sanity, Sc 4, n={n_main}] med_rel_q_err={:.2}% med_d^(2)={:+.4}",
        sample_median(b_q_err) * 100.0,
        sample_median(b_d2)
    );

    // 3. Holm 24x2 Non-Inferiority Families (Sc 1..=12 x Regime A/C)
    let mut p_vals_b2 = Vec::with_capacity(24);
    let mut p_vals_ew = Vec::with_capacity(24);
    let mut worst_med_b2 = f64::NEG_INFINITY;
    let mut worst_med_ew = f64::NEG_INFINITY;
    let mut m_idx = 0u64;
    for sc in 1..=12u32 {
        for &reg in &[Regime::A, Regime::C] {
            let mut d2 = Vec::with_capacity(n_holm);
            let mut de = Vec::with_capacity(n_holm);
            for seed in 0..n_holm as u64 {
                let tr = generate_trace(sc, reg, seed, &params);
                let r_b2 = evaluate_system(SystemKind::Base2, sc, &tr, &params);
                let r_ew = evaluate_system(SystemKind::BaseEwma, sc, &tr, &params);
                let r_fu = evaluate_system(SystemKind::Full, sc, &tr, &params);
                d2.push(r_fu.e_raw - r_b2.e_raw);
                de.push(r_fu.e_raw - r_ew.e_raw);
            }
            worst_med_b2 = worst_med_b2.max(sample_median(d2.clone()));
            worst_med_ew = worst_med_ew.max(sample_median(de.clone()));
            let p_b2 = shifted_bootstrap_noninf_p(&d2, 0.02, b_holm, 0xB007_0000 + m_idx);
            let p_ew = shifted_bootstrap_noninf_p(&de, 0.02, b_holm, 0xB008_0000 + m_idx);
            p_vals_b2.push(p_b2);
            p_vals_ew.push(p_ew);
            m_idx += 1;
        }
    }
    let holm_b2_pass = holm_step_down_all_pass(&p_vals_b2, 0.025);
    let holm_ew_pass = holm_step_down_all_pass(&p_vals_ew, 0.025);
    let max_p_b2 = p_vals_b2.iter().copied().fold(0.0f64, f64::max);
    let max_p_ew = p_vals_ew.iter().copied().fold(0.0f64, f64::max);
    println!(
        "[3. Holm 24x2 Non-Inferiority, n={n_holm}, B={b_holm}] base2={} (max_p={max_p_b2:.4}, worst_med={worst_med_b2:+.4}) | base_ewma={} (max_p={max_p_ew:.4}, worst_med={worst_med_ew:+.4})",
        if holm_b2_pass { "PASS" } else { "FAIL" },
        if holm_ew_pass { "PASS" } else { "FAIL" },
    );

    // 4. Regime D OCV-Knot Perturbation (Sc 2 & 4, active-band signed rel capacity error CI in [-0.10, +0.10])
    for &sc in &[2u32, 4u32] {
        let mut q_rel_err = Vec::with_capacity(n_reg_d);
        for seed in 0..n_reg_d as u64 {
            let tr = generate_trace(sc, Regime::D, seed, &params);
            let r_fu = evaluate_system(SystemKind::Full, sc, &tr, &params);
            q_rel_err.push((r_fu.q_eff_final - 300.0) / 300.0);
        }
        let (med, lb, ub) = bootstrap_median_ci95(&q_rel_err, b_ci, 0xD000_0000 + sc as u64);
        let pass = lb >= -0.10 && ub <= 0.10;
        println!(
            "[4. Regime D Sc {sc}, n={n_reg_d}] {} | rel_q_err={med:+.4} [{lb:+.4}, {ub:+.4}] (target [-0.10, +0.10])",
            if pass { "PASS" } else { "FAIL" }
        );
    }

    // 5. False-Alarm Rate (FAR, Regime A Sc 4)
    let mut far_bad_q = 0usize;
    let mut far_low_runs = 0usize;
    let mut far_judged_total = 0u64;
    let mut far_anom_total = 0u64;
    for seed in 0..n_far as u64 {
        let tr = generate_trace(4, Regime::A, seed, &params);
        let r_fu = evaluate_system(SystemKind::Full, 4, &tr, &params);
        if (r_fu.q_eff_final - 300.0).abs() / 300.0 > 0.15 {
            far_bad_q += 1;
        }
        if r_fu.ever_low_confidence {
            far_low_runs += 1;
        }
        far_judged_total += r_fu.kalman_judged_count as u64;
        far_anom_total += r_fu.kalman_anom_count as u64;
    }
    let far_bad_q_limit = (n_far / 100).max(1); // 15/1500 in full mode
    let far_anom_rate = far_anom_total as f64 / far_judged_total.max(1) as f64;
    let far_low_rate = far_low_runs as f64 / n_far.max(1) as f64;
    let far_pass = far_bad_q <= far_bad_q_limit && far_anom_rate < 0.05 && far_low_rate < 0.05;
    println!(
        "[5. FAR Regime A Sc 4, n={n_far}] {} | |q-300|/300>15%: {far_bad_q}/{n_far} (lim<={far_bad_q_limit}) | |r|>2.5: {far_anom_total}/{far_judged_total} ({:.2}%) | Low rate: {far_low_runs}/{n_far} ({:.2}%)",
        if far_pass { "PASS" } else { "FAIL" },
        far_anom_rate * 100.0,
        far_low_rate * 100.0
    );

    // 6. Convergence (Regime A Sc 4, Q_0 in {240, 360} at update_count == 5; None counts as failure)
    for &q0 in &[240.0f64, 360.0f64] {
        let mut p_conv = params.clone();
        p_conv.q_eff_init_mah = q0;
        let p_conv = p_conv.with_recomputed_hash();
        let mut errs = Vec::with_capacity(n_conv);
        let mut reached_5 = 0usize;
        let mut converged = 0usize;
        for seed in 0..n_conv as u64 {
            let tr = generate_trace(4, Regime::A, seed, &params);
            let r_fu = evaluate_system(SystemKind::Full, 4, &tr, &p_conv);
            if let Some(q5) = r_fu.q_eff_at_upd5 {
                reached_5 += 1;
                let rel_err = (q5 - 300.0).abs() / 300.0;
                errs.push(rel_err);
                if rel_err <= 0.10 {
                    converged += 1;
                }
            }
        }
        let conv_rate = converged as f64 / n_conv.max(1) as f64;
        let med_err = sample_median(errs);
        let pass = converged > 0 && med_err <= 0.10;
        println!(
            "[6. Convergence Regime A Sc 4, Q_0={q0:.0}, n={n_conv}] {} | conv_rate={converged}/{n_conv} ({:.1}%) reached_upd5={reached_5}/{n_conv} med_rel_err={:.2}% (target <=10.0%)",
            if pass { "PASS" } else { "FAIL" },
            conv_rate * 100.0,
            med_err * 100.0
        );
    }

    // 7. 100-Cycle Long-Term Drift (HighHzStd, signed (q_eff_final - 300)/300 mean & 95% CI, seed 0xDC00_0000)
    let mut drift_full_v = Vec::with_capacity(n_drift_seeds);
    let mut drift_ng_v = Vec::with_capacity(n_drift_seeds);
    for seed in 0..n_drift_seeds as u64 {
        let (df, dng) = run_drift_100_cycles(seed, n_drift_cycles, &params);
        drift_full_v.push(df);
        drift_ng_v.push(dng);
    }
    let (mean_df, lb_df, ub_df) = bootstrap_mean_ci95(&drift_full_v, b_ci, 0xDC00_0000);
    let mean_dng = drift_ng_v.iter().sum::<f64>() / drift_ng_v.len().max(1) as f64;
    let drift_pass = lb_df >= -0.10 && ub_df <= 0.10;
    println!(
        "[7. {n_drift_cycles}-Cycle Drift HighHzStd, n={n_drift_seeds}] {} | full_signed_mean={:+.2}% [{:+.2}%, {:+.2}%] | no_guard_signed_mean={:+.2}%",
        if drift_pass { "PASS" } else { "FAIL" },
        mean_df * 100.0,
        lb_df * 100.0,
        ub_df * 100.0,
        mean_dng * 100.0
    );

    // 8. Invariant Scenarios 13 & 14
    match run_scenario_13_invariant(&params) {
        Ok(()) => println!("[8a. Scenario 13 Play & Charge Invariant] PASS"),
        Err(e) => println!("[8a. Scenario 13 Play & Charge Invariant] FAIL: {e}"),
    }
    match run_scenario_14_invariant(&params) {
        Ok(()) => println!("[8b. Scenario 14 PC Sleep & Clock +/-1h Invariant] PASS"),
        Err(e) => println!("[8b. Scenario 14 PC Sleep & Clock +/-1h Invariant] FAIL: {e}"),
    }

    println!("Benchmark run completed.");
}

#[cfg(test)]
mod tests {
    use super::*;

    /// AI #2 Note #2: Verify statistical procedures on 3 known synthetic datasets
    /// (clear improvement, no difference, and degradation).
    #[test]
    fn stats_bootstrap_and_holm_synthetic_data_verification() {
        let n = 200usize;
        let b = 2_000usize;

        // 1. Clear improvement: all d_i = -0.10
        let imp = vec![-0.10; n];
        let (_, _, ub_imp) = bootstrap_median_ci95(&imp, b, 101);
        assert!(ub_imp < 0.0, "clear improvement must pass UB < 0");
        let p_imp = shifted_bootstrap_noninf_p(&imp, 0.02, b, 102);
        assert!(holm_step_down_all_pass(&vec![p_imp; 24], 0.025));

        // 2. No difference: exact symmetric noise around 0.0 (fails main improvement UB < 0,
        //    passes non-inferiority within +0.02 margin)
        let mut rng = ChaCha8Rng::seed_from_u64(202);
        let zero: Vec<f64> = (0..n / 2)
            .flat_map(|_| {
                let v: f64 = rng.gen_range(0.0..0.005);
                [-v, v]
            })
            .collect();
        let (_, _, ub_zero) = bootstrap_median_ci95(&zero, b, 203);
        assert!(ub_zero >= 0.0, "zero-diff must fail main improvement UB < 0");
        let p_zero = shifted_bootstrap_noninf_p(&zero, 0.02, b, 204);
        assert!(
            holm_step_down_all_pass(&vec![p_zero; 24], 0.025),
            "tight zero-diff must pass non-inferiority margin +0.02"
        );

        // 3. Degradation: all d_i = +0.05 (fails both main improvement and non-inferiority)
        let deg = vec![0.05; n];
        let (_, _, ub_deg) = bootstrap_median_ci95(&deg, b, 301);
        assert!(ub_deg > 0.0, "degradation must fail UB < 0");
        let p_deg = shifted_bootstrap_noninf_p(&deg, 0.02, b, 302);
        assert!(
            !holm_step_down_all_pass(&vec![p_deg; 24], 0.025),
            "degradation +0.05 must fail non-inferiority (+0.02)"
        );
    }

    #[test]
    fn scenario_13_play_and_charge_invariant_passes() {
        let params = BmsParams::default();
        run_scenario_13_invariant(&params).expect("Scenario 13 Play & Charge invariant must pass");
    }

    #[test]
    fn scenario_14_pc_sleep_and_clock_jump_invariant_passes() {
        let params = BmsParams::default();
        run_scenario_14_invariant(&params)
            .expect("Scenario 14 PC Sleep & Clock +/-1h invariant must pass");
    }
}
