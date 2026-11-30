# MAYA DECK Virtual BMS：v2.25 実装開始前・最終凍結仕様書（抜け確認用・省略ゼロ版）

> [!NOTE]
> **全レビュアー（AI #1・AI #2・AI #3）への最終抜け確認依頼**
> v2.24 にて全員から実装着手 Go をいただいたため、これから **Phase 0（ロガー＋リプレイ）→ Phase 1（`bms_step` 本体＋ユニットテスト）→ 実機ログ 3 本取得 → `bms_bench`** の実装をスタートします。
> 実装開始直前の最終凍結版（v2.25）として、v2.24 から **1 行も削らず** に AI #2 の実装時注意点 2 点および AI #3 の必須 3 点＋推奨 6 点をすべて統合しました：
> 1. **Phase 0（3 番目必須#1・2 番目注意点#1）**：セッション開始時＆6 時間ごとの `STATE_SNAPSHOT` イベント（`BmsState` + `BmsParams` JSON）、2 ファイル共通 `sample_sequence`、`TICK` 行間差分リプレイ＆`tick_dropped` 区間の `discontinuity` 扱い、I/O 書込失敗行の `DropState` 計上を追加。
> 2. **Phase 1（3 番目推奨）**：`bands: [BandState; 4]` 固定長配列化、`on_profile_or_band_change` を優先 1 直後に 1 回だけ実行（切断・スリープ中の設定変更取りこぼし＆二重実行防止）、抜線ガードを時間ベース（初期値 `post_unplug_min_sec = 2700s`［45 分］・実機ログ③で較正）へ統一。
> 3. **`bms_bench`（3 番目必須#2/#3・推奨・2 番目注意点#2）**：シナリオ 1 基準⑤を切替後アクティブ帯（`HighHzStd`）の `update_count` 中央値 `>= 3` へ厳密化、Regime C の `idle_swap` 廃止→物理整合サンプリング（`awake ∈ [85, 650]µA` 対数一様・`sleep ∈ [50, 120]µA`・`sleep <= awake`）、`e(s) = min(e(s), 1.0)`、`oracle_d` の `t_s..=t_reach_notify` 窓明記、Regime B サニティ報告追加、Bootstrap/Holm の既知人工データ単体テスト追加。
>
> **今からこの v2.25 で実装を開始します。これまでの議論内容から「抜け落ち・先祖返り・矛盾」が無いかだけ最終確認をお願いします！**

---

## 1. Rust 型定義・ハッシュ規約・`BmsParams`・`BmsState::new`・復元サニタイズ

### 1.1 64-bit FNV-1a ハッシュ規約
初期値 `0xcbf29ce484222325u64`、乗数 `0x100000001b3u64`。数値は little-endian（`to_le_bytes()`）、`bool` は `0u8`/`1u8`、`enum` は `u8` 判別子。
- **`param_hash`**：`BmsParams` の `param_hash` 以外の全フィールドを宣言順（`flags` 6 個の `bool`、`knots` 14 個の `f64` 含む）で FNV-1a 計算。
- **`prev_profile_hash`**：`cfg_hz(2B) + hyper(1B) + fps20k(1B) + lod_code(1B) + msync(1B) + sleep_sec(2B)` ＝ **合計 8 バイト** を FNV-1a 計算（`notify_threshold_pct` は除外し `prev_notify_threshold_pct` で独立管理）。
- **`live_output_digest`**：`[z_true, h_raw.unwrap_or(-1.0), q_eff_active, d_pred]` の各 `x` を `if x.is_finite() { (x * 10000.0).round().clamp(-1e12, 1e12) as i64 } else { i64::MIN }` に変換し、4 個の `i64::to_le_bytes()`（32 バイト）を FNV-1a 計算。

### 1.2 全構造体・`BmsState::new` 全初期値・`sanitize_restored_state` 完全表（P1-6 確定）
```rust
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[repr(u8)]
pub enum BandKey { LowHzStd = 0, LowHzComp = 1, HighHzStd = 2, HighHzComp = 3 }
// 全域決定規則: (eff_hz < 1500, hyper) => (true,false)=>LowHzStd, (true,true)=>LowHzComp, (false,false)=>HighHzStd, (false,true)=>HighHzComp

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[repr(u8)]
pub enum Confidence { Calibrating = 0, Locked = 1, Low = 2 }

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[repr(u8)]
pub enum QuantMode { Floor = 0, Round = 1 }

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct BandState {
    pub key: BandKey,
    pub q_eff_mah: f64,       // 初期 params.q_eff_init_mah (300.0)
    pub p_var: f64,           // 初期 params.p_var_init (3600.0)
    pub rho: f64,             // 帯別実パケット率比 (AI #3 指摘: LowHz*=0.95, HighHz*=0.85)
    pub update_count: u32,    // 初期 0
    pub initialized: bool,    // 初期 false
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct EdgeAnchor {
    pub hw_pct: u8,           // [params.mid_band_lo_pct, params.mid_band_hi_pct]
    pub z_anchor_true: f64,
    pub i_ewma_ma: f64,
    pub band_key: BandKey,
    pub delta_q_mah: f64,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct ProfileSnapshot {
    pub cfg_hz: u16,              // clamp(125, 8000)
    pub hyper: bool,
    pub fps20k: bool,             // hyper==true 時のみ有効
    pub lod_code: u8,             // 0=0.7mm, 1=1mm, 2=2mm
    pub msync: bool,
    pub sleep_sec: u16,           // clamp(10, 1800)
    pub active_dpi: u16,          // ログ記録用
    pub notify_threshold_pct: u8, // 既定 20, clamp(1, 99)
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct BmsFeatureFlags {
    pub enable_lipo_knots: bool,       // 既定 true
    pub enable_kalman_q_eff: bool,     // 既定 true (base2 比較時は false)
    pub enable_velocity_shutter: bool, // 常に false 固定 (将来予約、処理分岐なし)
    pub enable_thevenin_rc: bool,      // 常に false 固定 (将来予約、処理分岐なし)
    pub enable_rebound_rint: bool,     // 常に false 固定 (将来予約、処理分岐なし)
    pub enable_cc_cv_charge: bool,     // 常に false 固定 (将来予約、処理分岐なし)
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BmsParams {
    pub param_hash: u64, pub flags: BmsFeatureFlags, pub quant_mode: QuantMode, pub knots: [(f64, f64); 7],
    pub z_cut_true_soc: f64, pub hid_poll_interval_ms: u32, pub hid_fresh_mult: u64,
    pub tau_z_normal_sec: f64, pub tau_z_fast_sec: f64, pub post_rest_trigger_sec: f64, pub post_rest_window_sec: f64,
    pub post_unplug_min_sec: f64, pub post_unplug_min_mah: f64, pub low_load_ma_thresh: f64,
    pub max_edge_load_diff_ma: f64, pub min_edge_delta_z: f64, pub mid_band_lo_pct: u8, pub mid_band_hi_pct: u8,
    pub tau_i_ewma_sec: f64, pub tau_d_short_sec: f64, pub tau_d_long_sec: f64, pub tau_rho_sec: f64,
    pub rho_min: f64, pub rho_min_active_sec: f64, pub tau_f_sleep_sec: f64, pub f_sleep_max: f64,
    pub away_pause_sec: f64, pub long_away_reset_sec: f64, pub discontinuity_mono_sec: f64, pub clock_jump_wall_sec: f64,
    pub disc_resync_pct_diff: f64, pub q_eff_init_mah: f64, pub q_eff_min_mah: f64, pub q_eff_max_mah: f64,
    pub p_var_init: f64, pub p_var_min: f64, pub p_var_max: f64, pub p_var_profile_bump: f64,
    pub q_proc_var: f64, pub r_meas_edge_num: f64, pub r_meas_model_frac: f64, pub k_min: f64, pub k_max: f64,
    pub huber_delta_mah: f64, pub anom_r_thresh: f64, pub normal_r_thresh: f64,
    pub anom_consec_trip: u8, pub same_sign_slow_trip: u8, pub normal_consec_recover: u8, pub slow_gain_scale: f64,
    pub display_i_min_ma: f64, pub display_i_max_ma: f64, pub slew_rel_per_min: f64, pub slew_min_h_per_min: f64,
    pub max_clicks_per_tick: u64, pub max_scrolls_per_tick: u64,
}

#[derive(Clone, Debug)]
pub struct BmsInput {
    pub mono_ms: u64, pub epoch_ms: u64, pub hid_sample_arrived: bool, pub hid_ok: bool, pub hw_pct: u8,
    pub is_charging: bool, pub is_wired: bool, pub is_connected: bool,
    pub pkt_count: u64, pub l1_counts: u64, pub clicks: u64, pub scrolls: u64, pub active_us: u64, // すべて区間増分(デルタ値)
    pub obs_hz: u16, pub profile: ProfileSnapshot,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BmsState {
    pub state_schema_version: u32, pub initialized_from_hw: bool,
    pub last_mono_ms: Option<u64>, pub last_epoch_ms: Option<u64>, pub last_valid_hid_mono_ms: Option<u64>,
    pub z_true: f64, pub session_min_hw_pct: u8, pub prev_hw_pct: Option<u8>,
    pub prev_is_charging: bool, pub prev_is_wired: bool, pub prev_band_key: BandKey, pub prev_profile_hash: u64, pub prev_notify_threshold_pct: u8,
    pub bands: [BandState; 4], pub anchor: Option<EdgeAnchor>,
    pub post_unplug_elapsed_sec: f64, pub post_unplug_mah: f64,
    pub i_ewma_ma: f64, pub i_kin_ewma_ma: f64, pub d_short: f64, pub d_long: f64, pub f_sleep: f64,
    pub g_idle_prev_sec: f64, pub post_rest_rem_sec: f64,
    pub h_disp_hours: Option<f64>, pub h_disp_to_th_hours: Option<f64>,
    pub consec_anom_count: u8, pub consec_same_sign_anom: u8, pub last_anom_sign: i8, pub consec_normal_count: u8, pub confidence: Confidence,
}

#[derive(Clone, Debug)]
pub struct BmsOutput {
    pub virtual_soc_pct: f64, pub z_true: f64,
    pub raw_remaining_hours: Option<f64>, pub display_remaining_hours: Option<f64>,
    pub raw_to_threshold_hours: Option<f64>, pub display_to_threshold_hours: Option<f64>,
    pub avg_current_ma: f64, pub raw_current_ma: f64, pub q_eff_active_band_mah: f64, pub d_pred: f64,
    pub confidence: Confidence, pub edge_event: bool, pub kalman_updated: bool, pub kalman_judged: bool,
    pub clock_jump_event: bool, pub live_output_digest: u64,
}
```
- **`BmsState::new(init_prof: ProfileSnapshot, params: &BmsParams) -> BmsState` 全初期値**：
  - `state_schema_version: 2`, `initialized_from_hw: false`, `last_mono_ms: None`, `last_epoch_ms: None`, `last_valid_hid_mono_ms: None`, `z_true: 50.0`, `session_min_hw_pct: 100`, `prev_hw_pct: None`, `prev_is_charging: false`, `prev_is_wired: false`, `prev_band_key: band_key(init_prof.cfg_hz, init_prof.hyper)`, `prev_profile_hash: profile_hash(init_prof)`, `prev_notify_threshold_pct: init_prof.notify_threshold_pct.clamp(1, 99)`,
  - `bands`: 4 要素（`LowHzStd`, `LowHzComp` は `rho: 0.95`；`HighHzStd`, `HighHzComp` は `rho: 0.85`；全帯 `q_eff_mah: params.q_eff_init_mah, p_var: params.p_var_init, update_count: 0, initialized: false`）、
  - `anchor: None`, `post_unplug_elapsed_sec: 9999.0`, `post_unplug_mah: 9999.0`, `i_ewma_ma: 4.0`, `i_kin_ewma_ma: 0.15`, `d_short: 0.45`, `d_long: 0.45`, `f_sleep: (0.60 * (-(init_prof.sleep_sec.clamp(10, 1800) as f64) / 180.0).exp()).clamp(0.0, 0.60)`, `g_idle_prev_sec: 0.0`, `post_rest_rem_sec: 0.0`, `h_disp_hours: None`, `h_disp_to_th_hours: None`, `consec_anom_count: 0`, `consec_same_sign_anom: 0`, `last_anom_sign: 0`, `consec_normal_count: 0`, `confidence: Confidence::Calibrating`。
- **定数デフォルト**：`quant_mode=Floor`, `knots=[(0,0),(10,4.5),(20,11.5),(35,28),(75,77.2),(88,91.5),(100,100)]`, `z_cut_true_soc=0.45`, `hid_poll_interval_ms=2000`, `hid_fresh_mult=3`, `tau_z_normal=60`, `tau_z_fast=10`, `post_rest_trigger=35`, `post_rest_window=90`, `post_unplug_min_sec=2700`（初期値 45 分・実機ログ③で実測較正）, `post_unplug_min_mah=0.0`, `low_load_ma_thresh=1.2`, `max_edge_load_diff_ma=10.0`, `min_edge_delta_z=5.0`, `mid_band=15..=90`, `tau_i_ewma=45`, `tau_d_short=420`, `tau_d_long=3600`, `tau_rho=600`, `rho_min=0.02`, `rho_min_active_sec=0.05`, `tau_f_sleep=3600`, `f_sleep_max=0.85`, `away_pause=900`, `long_away_reset=7200`, `discontinuity_mono=20`, `clock_jump_wall=25`, `disc_resync_pct_diff=1.5`, `q_eff_init=300`, `q_eff_min=140`, `q_eff_max=420`, `p_var_init=3600`, `p_var_min=25`, `p_var_max=6400`, `p_var_profile_bump=900`, `q_proc_var=1.2`, `r_meas_edge_num=45`, `r_meas_model_frac=0.12`, `k_min=0.04`, `k_max=0.35`, `huber_delta=35`, `anom_r=2.5`, `normal_r=2.0`, `anom_trip=2`, `same_sign_trip=3`, `normal_recover=2`, `slow_gain=0.25`, `display_i_min=0.085`, `display_i_max=45`, `slew_rel=0.03`, `slew_min_h=0.10`, `max_clicks=1000`, `max_scrolls=1000`。
- **復元規則 `sanitize_restored_state(loaded, init_prof, params)` 全フィールド網羅表（P1-6 確定）**：
  - `loaded.state_schema_version != 2` なら `BmsState::new(init_prof, params)` へ全初期化（`bands` は固定長配列 `[BandState; 4]` のためデシリアライズ時に長さ 4 が保証される）。
  - それ以外は以下を全フィールドに適用する：
    - **セッション一時値リセット**：`last_mono_ms = None`, `last_epoch_ms = None`, `last_valid_hid_mono_ms = None`, `anchor = None`, `prev_hw_pct = None`, `g_idle_prev_sec = 0.0`, `post_rest_rem_sec = 0.0`, `h_disp_hours = None`, `h_disp_to_th_hours = None`。
    - **整数・bool・enum フィールド検証**：`initialized_from_hw`（bool 保持）、`session_min_hw_pct = loaded.session_min_hw_pct.min(100)`、`prev_is_charging = false`、`prev_is_wired = false`（再起動直後は次回ティックの実入力で再同期）、`prev_band_key`（有効 `BandKey` 保持）、`prev_profile_hash`（u64 保持）、`prev_notify_threshold_pct = loaded.prev_notify_threshold_pct.clamp(1, 99)`、`consec_anom_count` / `consec_same_sign_anom` / `consec_normal_count`（各 `.min(100)`）、`last_anom_sign = if [-1, 0, 1].contains(&loaded.last_anom_sign) { loaded.last_anom_sign } else { 0 }`、`confidence`（有効 `Confidence` 保持；ただし `bands[prev_band_key as usize].update_count == 0 && confidence == Confidence::Locked` なら `Confidence::Calibrating` へ補正）。
    - **`bands[k]`（`k = 0..4`）全フィールド検証**：`bands[k].key = [BandKey::LowHzStd, BandKey::LowHzComp, BandKey::HighHzStd, BandKey::HighHzComp][k]`（インデックス一致を強制保証）、`bands[k].update_count = loaded.bands[k].update_count.min(1_000_000)`、`bands[k].initialized`（bool 保持）、`bands[k].q_eff_mah`（非有限→`params.q_eff_init_mah`, 範囲 `[params.q_eff_min_mah, params.q_eff_max_mah]`）、`bands[k].p_var`（非有限→`params.p_var_init`, 範囲 `[params.p_var_min, params.p_var_max]`）、`bands[k].rho`（非有限→`if k <= 1 { 0.95 } else { 0.85 }`, 範囲 `[params.rho_min, 1.0]`）。
    - **その他 `f64` フィールド（`if !x.is_finite() { default } else { x.clamp(min, max) }`）**：
      - `z_true`: 置換 `50.0`, 範囲 `[0.0, 100.0]`
      - `post_unplug_elapsed_sec`: 置換 `9999.0`, 範囲 `[0.0, 9999.0]`
      - `post_unplug_mah`: 置換 `9999.0`, 範囲 `[0.0, 9999.0]`
      - `i_ewma_ma`: 置換 `4.0`, 範囲 `[params.display_i_min_ma, 100.0]`
      - `i_kin_ewma_ma`: 置換 `0.15`, 範囲 `[0.0, 20.0]`
      - `d_short`, `d_long`: 各置換 `0.45`, 範囲 `[0.0, 1.0]`
      - `f_sleep`: 置換 `(0.60 * (-(init_prof.sleep_sec.clamp(10,1800) as f64)/180.0).exp()).clamp(0.0, 0.60)`, 範囲 `[0.0, params.f_sleep_max]`

### 1.3 電流テーブル & `obs_hz` 定義・基準周波数 `eff_hz` 統一 & `true_soc` / `inv_knots`
- **`obs_hz` 定義と基準周波数 `eff_hz` の全箇所統一**：
  - `BmsInput.obs_hz` は「ファームウェア設定値 `cfg_hz` が取得不能・未対応な場合のフォールバック用として、OS Raw Input の最小パケット間隔から離散ポーリング帯 `{125, 250, 500, 1000, 2000, 4000, 8000}` へ量子化推定した上限帯域値」であり、通常の HID で `cfg_hz` が正常取得できている間（および `bms_bench` 全シナリオ）は **`obs_hz = cfg_hz`** とする（実測パケット率で `cfg_hz` を上書きしないため `rho` の意味が保たれる）。
  - `bms_step` 冒頭で **`let eff_hz: u16 = input.profile.cfg_hz.max(input.obs_hz).clamp(125, 8000);`** を定義し、`BandKey` 決定・Step 1 電荷積算 `q_rf(eff_hz)`・Step 5 パケット率 `rho_obs`・Step 5 予測電流 `i_active_pred`・`compute_remaining_only` の **すべてで同一の `eff_hz` を使用する**。
- `I_lod`: `0=>0, 1=>200, 2=>650 µA`。`I_sensor`: `!hyper=>1600, hyper&&!fps20k=>4800, hyper&&fps20k=>7200 µA`。`I_base_act = 1000 + I_sensor + I_lod + (if msync {200} else {0}) µA`。`I_idle_awake = if !hyper {450} else {650 + I_sensor + I_lod + 850} µA`、`I_sleep = 85 µA`。`q_rf(hz)`: `125..=1499=>1000, 1500..=2999=>2100, 3000..=5999=>2900, 6000..=8000=>2950 nAs/pkt`。
- `true_soc(x, params)`：区分線形補間（`!enable_lipo_knots` 時 `x.clamp(0,100)`）。`inv_knots(z, knots)`：逆区分線形補間。`virtual_soc_pct = (inv_knots(z_true)*100).round()/100`（`!enable_lipo_knots` 時は `(z_true*100).round()/100`）。
- 量子化区間：`Floor` は `p==100 => [99,100]` 他 `[p, min(p+1,100)]`, `edge_boundary(p)=min(p+1,100)`；`Round` は `p==0 => [0,0.5]`, `p==100 => [99.5,100]` 他 `[p-0.5,p+0.5]`, `edge_boundary(p)=min(p+0.5,100)`。`lo=true_soc(x_lo, params)`, `hi=true_soc(x_hi, params)`, `mid=0.5*(lo+hi)`, $d=\text{lo}-z\;(z<\text{lo}), \text{hi}-z\;(z>\text{hi}), 0\;(z\in[\text{lo},\text{hi}])$。

---

## 2. 完全イベント処理＆BMS コア数式（P1-1〜P1-7 完全展開・省略ゼロ）

### 2.1 共通ヘルパ完全定義（P1-1, P1-5 確定）
- **`ensure_band_initialized(state: &mut BmsState, k: BandKey, params: &BmsParams)`（P1-5 完全展開）**：
  - `let idx = k as usize; if state.bands[idx].initialized { return; }`
  - `let mut sum_w: u64 = 0; let mut sum_wq: f64 = 0.0;`
  - `for b in state.bands.iter() { if b.initialized && b.update_count > 0 { sum_w += b.update_count as u64; sum_wq += b.q_eff_mah * (b.update_count as f64); } }`
  - `let q_init = if sum_w > 0 { (sum_wq / sum_w as f64).clamp(params.q_eff_min_mah, params.q_eff_max_mah) } else { params.q_eff_init_mah };`
  - `let rho_init = if idx <= 1 { 0.95 } else { 0.85 };`
  - `state.bands[idx] = BandState { key: k, q_eff_mah: q_init, p_var: params.p_var_init, rho: rho_init, update_count: 0, initialized: true };`
- **`on_profile_or_band_change(state: &mut BmsState, cur_band: BandKey, cur_hash: u64, cur_th: u8, params: &BmsParams, bypass_slew: &mut bool, bypass_slew_to_th: &mut bool)`（P1-5 完全展開）**：
  - `let idx = cur_band as usize; let was_initialized = state.bands[idx].initialized;`
  - `if !was_initialized { ensure_band_initialized(state, cur_band, params); }`
  - `if cur_band != state.prev_band_key || cur_hash != state.prev_profile_hash {`
    `state.anchor = None;`
    `if was_initialized { state.bands[idx].p_var = (state.bands[idx].p_var + params.p_var_profile_bump).min(params.p_var_max); }`
    `state.consec_anom_count = 0; state.consec_same_sign_anom = 0; state.last_anom_sign = 0; state.consec_normal_count = 0;`
    `state.confidence = if state.bands[idx].update_count >= 1 { Confidence::Locked } else { Confidence::Calibrating };`
    `*bypass_slew = true; *bypass_slew_to_th = true;`
  `}`
  - `if cur_th != state.prev_notify_threshold_pct { *bypass_slew_to_th = true; }`
- **`compute_remaining_only(state: &mut BmsState, input: &BmsInput, eff_hz: u16, cur_band: BandKey, bypass_slew: bool, bypass_slew_to_th: bool, params: &BmsParams) -> (f64, f64, f64)`（P1-2 役割明記）**：
  - **用途限定**：本関数は通常放電（優先 8 Step 5）では呼ばず、**優先 1.5（復元直後初回ティック）および優先 3（初回 HID 確定ティック）の 2 箇所専用**（ともに `bypass_slew = true, bypass_slew_to_th = true` で呼ばれ、`dt` が存在しない初回ティックで表示時間を即座に初期化する。通常放電中のスルーレート制限付き更新は 2.3 節 Step 5 で行う）。
  - `let idx = cur_band as usize; let d_pred = state.d_short.max(state.d_long).clamp(0.0, 1.0);`
  - `let i_active_pred = i_base_act(input.profile) as f64 / 1000.0 + (eff_hz as f64 * q_rf(eff_hz) as f64 / 1_000_000.0) * state.bands[idx].rho + state.i_kin_ewma_ma;`
  - `let i_idle_pred = ((1.0 - state.f_sleep) * i_idle_awake(input.profile) as f64 + state.f_sleep * 85.0) / 1000.0;`
  - `let i_mixed_pred = d_pred * i_active_pred + (1.0 - d_pred) * i_idle_pred;`
  - `let q_eff = state.bands[idx].q_eff_mah;`
  - `let target_th = true_soc(edge_boundary(input.profile.notify_threshold_pct.clamp(1, 99), params.quant_mode), params);`
  - `let h_raw = (q_eff * (state.z_true - params.z_cut_true_soc).max(0.0) / 100.0) / i_mixed_pred.max(params.display_i_min_ma);`
  - `let h_to_th = (q_eff * (state.z_true - target_th).max(0.0) / 100.0) / i_mixed_pred.max(params.display_i_min_ma);`
  - `if bypass_slew || state.h_disp_hours.is_none() { state.h_disp_hours = Some(h_raw); }`
  - `if bypass_slew_to_th || state.h_disp_to_th_hours.is_none() { state.h_disp_to_th_hours = Some(h_to_th); }`
  - `(h_raw, h_to_th, d_pred)`
- **`build_output(state: &BmsState, cur_band: BandKey, h_raw: Option<f64>, h_to_th: Option<f64>, i_raw: f64, i_avg: f64, d_pred: f64, edge_event: bool, kalman_updated: bool, kalman_judged: bool, clock_jump_event: bool, params: &BmsParams) -> BmsOutput`（P1-7 全 16 フィールド代入式完全展開）**：
  - `let q_eff_active = state.bands[cur_band as usize].q_eff_mah;`
  - `let virtual_soc_pct = if params.flags.enable_lipo_knots { (inv_knots(state.z_true, &params.knots) * 100.0).round() / 100.0 } else { (state.z_true * 100.0).round() / 100.0 };`
  - `let live_output_digest = compute_live_output_digest(state.z_true, h_raw, q_eff_active, d_pred);`（1.1 節 32 バイト FNV-1a）
  - 返却構造体（全 16 フィールド）：
    `BmsOutput { virtual_soc_pct, z_true: state.z_true, raw_remaining_hours: h_raw, display_remaining_hours: state.h_disp_hours, raw_to_threshold_hours: h_to_th, display_to_threshold_hours: state.h_disp_to_th_hours, avg_current_ma: i_avg, raw_current_ma: i_raw, q_eff_active_band_mah: q_eff_active, d_pred, confidence: state.confidence, edge_event, kalman_updated, kalman_judged, clock_jump_event, live_output_digest }`
- **共通終了処理 `finish_tick(state: &mut BmsState, input: &BmsInput, cur_band: BandKey, cur_hash: u64, cur_th: u8)`**：
  `state.prev_is_charging = input.is_charging; state.prev_is_wired = input.is_wired; state.prev_band_key = cur_band; state.prev_profile_hash = cur_hash; state.prev_notify_threshold_pct = cur_th; state.last_mono_ms = Some(input.mono_ms); state.last_epoch_ms = Some(input.epoch_ms);`

### 2.2 優先順位 1〜8 全分岐完全定義
`bms_step` 冒頭で以下を宣言・初期化する：
`let mut state = state.clone(); let hw_pct = input.hw_pct.min(100); let eff_hz = input.profile.cfg_hz.max(input.obs_hz).clamp(125, 8000); let cur_band = band_key(eff_hz, input.profile.hyper); let cur_hash = profile_hash(input.profile); let cur_th = input.profile.notify_threshold_pct.clamp(1, 99); let mut bypass_slew = false; let mut bypass_slew_to_th = false; let mut clock_jump_event = false; let mut edge_event = false; let mut kalman_updated = false; let mut kalman_judged = false;`

1. **優先 1 (`state.last_mono_ms.is_some_and(|t| input.mono_ms <= t)`)（P1-1 復帰規則明記）**：
   - 重複または逆行ティックは破棄し、`state`（`last_mono_ms` 含む）を変更せず `finish_tick` も呼ばず返却する：`let d_p = state.d_short.max(state.d_long).clamp(0.0, 1.0); return (state.clone(), build_output(&state, cur_band, None, None, 0.0, params.display_i_min_ma, d_p, false, false, false, false, params));`。
   - **復帰条件**：OS 単調時計（`QueryPerformanceCounter`）由来の `input.mono_ms > state.last_mono_ms.unwrap()` を満たす次ティックが到着した時点で自動的に優先 1 を通過し通常処理へ復帰する。
   - **優先 1 通過直後の統一フック（AI #3 推奨確定）**：`on_profile_or_band_change(&mut state, cur_band, cur_hash, cur_th, params, &mut bypass_slew, &mut bypass_slew_to_th);` をここで **1 回だけ** 実行する（切断・断絶・充電・有線・抜線・放電のいずれの経路でもプロファイル／帯変更を確実検出し、かつ `p_var` の二重加算を防ぐため優先 1.5〜8 内では呼ばない）。
2. **優先 1.5 (`state.last_mono_ms.is_none()` 初回ティック)**：
   - `!input.is_connected` → 優先 2 と同一処理を実行して返却。
   - `!state.initialized_from_hw` → 優先 3 と同一処理を実行して返却。
   - `state.initialized_from_hw == true`（復元直後）：`state.anchor = None; state.prev_hw_pct = None; bypass_slew = true; bypass_slew_to_th = true;`
     - `if input.hid_sample_arrived && input.hid_ok { let mid = mid_soc(hw_pct, params); if (mid - state.z_true).abs() >= params.disc_resync_pct_diff { state.z_true = mid; } state.session_min_hw_pct = hw_pct; state.prev_hw_pct = Some(hw_pct); state.last_valid_hid_mono_ms = Some(input.mono_ms); }`
     - `if input.is_charging || input.is_wired { state.h_disp_hours = None; state.h_disp_to_th_hours = None; finish_tick(&mut state, input, cur_band, cur_hash, cur_th); let d_p = state.d_short.max(state.d_long).clamp(0.0, 1.0); return (state.clone(), build_output(&state, cur_band, None, None, 0.0, params.display_i_min_ma, d_p, false, false, false, false, params)); }`
     - 無線放電時：`let (hr, ht, dp) = compute_remaining_only(&mut state, input, eff_hz, cur_band, bypass_slew, bypass_slew_to_th, params); finish_tick(&mut state, input, cur_band, cur_hash, cur_th); return (state.clone(), build_output(&state, cur_band, Some(hr), Some(ht), 0.0, params.display_i_min_ma, dp, false, false, false, false, params));`
3. **優先 2 (`!input.is_connected`)**：
   - `state.anchor = None; state.prev_hw_pct = None; state.h_disp_hours = None; state.h_disp_to_th_hours = None; finish_tick(&mut state, input, cur_band, cur_hash, cur_th); let d_p = state.d_short.max(state.d_long).clamp(0.0, 1.0); return (state.clone(), build_output(&state, cur_band, None, None, 0.0, params.display_i_min_ma, d_p, false, false, false, false, params));`
4. **優先 3 (`!state.initialized_from_hw`)**：
   - `if input.hid_sample_arrived && input.hid_ok { state.z_true = mid_soc(hw_pct, params); state.session_min_hw_pct = hw_pct; state.prev_hw_pct = Some(hw_pct); state.last_valid_hid_mono_ms = Some(input.mono_ms); state.initialized_from_hw = true; if !input.is_charging && !input.is_wired { let (hr, ht, dp) = compute_remaining_only(&mut state, input, eff_hz, cur_band, true, true, params); finish_tick(&mut state, input, cur_band, cur_hash, cur_th); return (state.clone(), build_output(&state, cur_band, Some(hr), Some(ht), 0.0, params.display_i_min_ma, dp, false, false, false, false, params)); } }`
   - `state.h_disp_hours = None; state.h_disp_to_th_hours = None; finish_tick(&mut state, input, cur_band, cur_hash, cur_th); let d_p = state.d_short.max(state.d_long).clamp(0.0, 1.0); return (state.clone(), build_output(&state, cur_band, None, None, 0.0, params.display_i_min_ma, d_p, false, false, false, false, params));`
5. **優先 4（時間差分＆断絶・壁時計ジャンプ判定）**：
   - `let pm = state.last_mono_ms.unwrap(); let pe = state.last_epoch_ms.unwrap();`
   - `let raw_dt_sec = (input.mono_ms - pm) as f64 / 1000.0; let wall_dt_sec = (input.epoch_ms as i64 - pe as i64) as f64 / 1000.0;`
   - `if raw_dt_sec > params.discontinuity_mono_sec {`
     `state.anchor = None; state.prev_hw_pct = None; state.g_idle_prev_sec = 0.0; state.h_disp_hours = None; state.h_disp_to_th_hours = None;`
     `let gap_sec = raw_dt_sec.max(wall_dt_sec.max(0.0)); if gap_sec >= params.long_away_reset_sec { state.d_short = state.d_long; }`
     `if input.hid_sample_arrived && input.hid_ok { let mid = mid_soc(hw_pct, params); if (mid - state.z_true).abs() >= params.disc_resync_pct_diff { state.z_true = mid; } state.session_min_hw_pct = hw_pct; state.prev_hw_pct = Some(hw_pct); state.last_valid_hid_mono_ms = Some(input.mono_ms); }`
     `finish_tick(&mut state, input, cur_band, cur_hash, cur_th); let d_p = state.d_short.max(state.d_long).clamp(0.0, 1.0); return (state.clone(), build_output(&state, cur_band, None, None, 0.0, params.display_i_min_ma, d_p, false, false, false, false, params));`
   `}`
   - `if wall_dt_sec.abs() > params.clock_jump_wall_sec { clock_jump_event = true; }`
   - `let dt = raw_dt_sec;`（以降 `dt > 0.0` が保証される）。
6. **優先 5 (`input.is_charging`)**：
   - `state.anchor = None; state.session_min_hw_pct = 100; state.h_disp_hours = None; state.h_disp_to_th_hours = None;`
   - `if input.hid_sample_arrived && input.hid_ok { state.z_true = if hw_pct == 100 { 100.0 } else { mid_soc(hw_pct, params) }; state.prev_hw_pct = Some(hw_pct); state.last_valid_hid_mono_ms = Some(input.mono_ms); if hw_pct == 100 { state.consec_anom_count = 0; state.consec_same_sign_anom = 0; state.last_anom_sign = 0; state.consec_normal_count = 0; state.confidence = if state.bands[cur_band as usize].update_count >= 1 { Confidence::Locked } else { Confidence::Calibrating }; } }`
   - `finish_tick(&mut state, input, cur_band, cur_hash, cur_th); let d_p = state.d_short.max(state.d_long).clamp(0.0, 1.0); return (state.clone(), build_output(&state, cur_band, None, None, 0.0, params.display_i_min_ma, d_p, false, false, false, clock_jump_event, params));`
7. **優先 6 (`input.is_wired && !input.is_charging`)**：
   - `state.anchor = None; state.h_disp_hours = None; state.h_disp_to_th_hours = None;`
   - `if input.hid_sample_arrived && input.hid_ok { state.session_min_hw_pct = hw_pct; state.prev_hw_pct = Some(hw_pct); state.last_valid_hid_mono_ms = Some(input.mono_ms); }`
   - `finish_tick(&mut state, input, cur_band, cur_hash, cur_th); let d_p = state.d_short.max(state.d_long).clamp(0.0, 1.0); return (state.clone(), build_output(&state, cur_band, None, None, 0.0, params.display_i_min_ma, d_p, false, false, false, clock_jump_event, params));`
8. **優先 7 (`(state.prev_is_charging || state.prev_is_wired) && !input.is_charging && !input.is_wired` 抜線遷移)**：
   - `state.anchor = None; state.post_unplug_elapsed_sec = 0.0; state.post_unplug_mah = 0.0; state.post_rest_rem_sec = params.post_rest_window_sec; state.h_disp_hours = None; state.h_disp_to_th_hours = None;`
   - `if input.hid_sample_arrived && input.hid_ok { state.z_true = mid_soc(hw_pct, params); state.session_min_hw_pct = hw_pct; state.prev_hw_pct = Some(hw_pct); state.last_valid_hid_mono_ms = Some(input.mono_ms); } else { state.session_min_hw_pct = state.prev_hw_pct.unwrap_or(100); }`
   - `finish_tick(&mut state, input, cur_band, cur_hash, cur_th); let d_p = state.d_short.max(state.d_long).clamp(0.0, 1.0); return (state.clone(), build_output(&state, cur_band, None, None, 0.0, params.display_i_min_ma, d_p, false, false, false, clock_jump_event, params));`
9. **優先 8（無線放電）**：
   - 2.3 節の Step 1〜5 をすべて実行し、`finish_tick`＋`build_output` を返却。

### 2.3 無線放電 Step 1〜5 完全展開（P1-2, P1-3 完全展開）
1. **Step 1**：
   - `let t_act = (input.active_us as f64 / 1_000_000.0).clamp(0.0, dt); let t_idle = (dt - t_act).max(0.0);`
   - `let t_idle_awake = (input.profile.sleep_sec as f64 - state.g_idle_prev_sec).clamp(0.0, t_idle); let t_idle_sleep = t_idle - t_idle_awake;`
   - `let gap_before_activity_sec = state.g_idle_prev_sec + t_idle;`
   - `state.post_rest_rem_sec = (state.post_rest_rem_sec - dt).max(0.0);`
   - `if t_act > 0.0 { if gap_before_activity_sec >= params.post_rest_trigger_sec { state.post_rest_rem_sec = params.post_rest_window_sec; } state.g_idle_prev_sec = 0.0; } else { state.g_idle_prev_sec += dt; }`
   - `let clk = input.clicks.min(params.max_clicks_per_tick); let scr = input.scrolls.min(params.max_scrolls_per_tick);`
   - `let q_rf_uas = (input.pkt_count as f64 * q_rf(eff_hz) as f64) / 1000.0; let q_kin_uas = ((4500 * clk + 1500 * scr) as f64) / 1000.0;`
   - `let delta_q_mah = (t_act * i_base_act(input.profile) as f64 + t_idle_awake * i_idle_awake(input.profile) as f64 + t_idle_sleep * 85.0 + q_rf_uas + q_kin_uas) / 3_600_000.0;`
   - `let i_raw_ma = delta_q_mah * 3600.0 / dt; let avg_current_ma = i_raw_ma.clamp(params.display_i_min_ma, params.display_i_max_ma);`
   - `state.i_ewma_ma += (1.0 - (-dt / params.tau_i_ewma_sec).exp()) * (i_raw_ma - state.i_ewma_ma); state.post_unplug_elapsed_sec += dt; state.post_unplug_mah += delta_q_mah;`
2. **Step 2**：`if let Some(a) = &mut state.anchor { a.delta_q_mah += delta_q_mah; }`
3. **Step 3**：`state.z_true = (state.z_true - (delta_q_mah / state.bands[cur_band as usize].q_eff_mah) * 100.0).clamp(0.0, 100.0);`
4. **Step 4（`if input.hid_sample_arrived && input.hid_ok` ブロック内のみ実行）**：
   - `let dt_hid = state.last_valid_hid_mono_ms.map(|t| (input.mono_ms - t) as f64 / 1000.0).unwrap_or(dt).clamp(0.0, params.discontinuity_mono_sec);`
   - `let in_unplug_guard = state.post_unplug_elapsed_sec < params.post_unplug_min_sec || (params.post_unplug_min_mah > 0.0 && state.post_unplug_mah < params.post_unplug_min_mah);`
   - **抜線直後表面電圧緩和ガード（AI #3 必須#3）**：`if in_unplug_guard` の間は、充電直後の端子電圧緩和による `hw_pct` 偽下降を遮断するため、**エッジスナップ・区間観測・`session_min_hw_pct` 更新をすべてスキップ** し（`state.anchor = None;` のままクーロン積算 $\Delta Q$ のみで `z_true` を進める）、共通末尾の `prev_hw_pct` と `last_valid_hid_mono_ms` のみ更新して Step 4 を抜ける。
   - **通常観測（`!in_unplug_guard` 時のみ以下を実行）**：
     - `let is_fresh = state.last_valid_hid_mono_ms.is_some_and(|t| input.mono_ms.saturating_sub(t) <= params.hid_fresh_mult * params.hid_poll_interval_ms as u64);`
     - `if !is_fresh { state.anchor = None; }`
     - `let is_exact_minus_one = is_fresh && state.prev_hw_pct.is_some_and(|p| p.checked_sub(1) == Some(hw_pct));`（P1-8 オーバーフロー安全）
     - **区間観測ヘルパ定義（AI #3 推奨：`i_ewma_ma` で低負荷判定）**：
       - 1.3 節の規則で `hw_pct` と `params.quant_mode` から `lo = true_soc(x_lo, params)`, `hi = true_soc(x_hi, params)` を算出し、符号付き距離 $d = \text{if } state.z_{\text{true}} < \text{lo} \{ \text{lo} - state.z_{\text{true}} \} \text{ else if } state.z_{\text{true}} > \text{hi} \{ \text{hi} - state.z_{\text{true}} \} \text{ else } \{ 0.0 \}$ を求める。
       - `let tau_z = if state.post_rest_rem_sec > 0.0 || state.i_ewma_ma < params.low_load_ma_thresh { params.tau_z_fast_sec } else { params.tau_z_normal_sec };`
       - `let alpha_z = 1.0 - (-dt_hid / tau_z).exp();`
       - `state.z_true = (state.z_true + alpha_z * d).clamp(0.0, 100.0);`
     - **ケース A (`is_exact_minus_one && hw_pct < state.session_min_hw_pct`)**：
       - `edge_event = true; state.session_min_hw_pct = hw_pct; let z_anc_cur = true_soc(edge_boundary(hw_pct, params.quant_mode), params); state.z_true = z_anc_cur;`
       - `if hw_pct > params.mid_band_hi_pct || hw_pct < params.mid_band_lo_pct { state.anchor = None; }`
       - `else if state.anchor.is_none() || state.anchor.unwrap().band_key != cur_band { state.anchor = Some(EdgeAnchor { hw_pct, z_anchor_true: z_anc_cur, i_ewma_ma: state.i_ewma_ma, band_key: cur_band, delta_q_mah: 0.0 }); }`
       - `else {`（`let a = state.anchor.unwrap();`）
         `let delta_z_anc = a.z_anchor_true - z_anc_cur;`
         `if delta_z_anc >= params.min_edge_delta_z {`
           `let q_meas = a.delta_q_mah / (delta_z_anc / 100.0);`
           `if a.delta_q_mah.is_finite() && a.delta_q_mah > 0.0 && q_meas.is_finite() && (state.i_ewma_ma - a.i_ewma_ma).abs() <= params.max_edge_load_diff_ma && params.flags.enable_kalman_q_eff {`（P1-4 非有限/非正値ガード）
             `kalman_judged = true;`
             `let idx = cur_band as usize;`
             `let p_minus = (state.bands[idx].p_var + params.q_proc_var).min(params.p_var_max);`
             `let r_meas = (params.r_meas_edge_num / delta_z_anc).powi(2) + (params.r_meas_model_frac * state.bands[idx].q_eff_mah).powi(2);`
             `let e = q_meas - state.bands[idx].q_eff_mah; let r = e / (p_minus + r_meas).sqrt();`
             `if r.abs() <= params.normal_r_thresh { state.consec_anom_count = 0; state.consec_same_sign_anom = 0; state.last_anom_sign = 0; state.consec_normal_count = state.consec_normal_count.saturating_add(1); if state.confidence == Confidence::Low && state.consec_normal_count >= params.normal_consec_recover { state.confidence = if state.bands[idx].update_count >= 1 { Confidence::Locked } else { Confidence::Calibrating }; } }`
             `else if r.abs() > params.anom_r_thresh { state.consec_normal_count = 0; state.consec_anom_count = state.consec_anom_count.saturating_add(1); let s: i8 = if e >= 0.0 { 1 } else { -1 }; if s == state.last_anom_sign { state.consec_same_sign_anom = state.consec_same_sign_anom.saturating_add(1); } else { state.consec_same_sign_anom = 1; state.last_anom_sign = s; } if state.consec_anom_count >= params.anom_consec_trip { state.confidence = Confidence::Low; } }`
             `else { state.consec_anom_count = 0; state.consec_same_sign_anom = 0; state.last_anom_sign = 0; state.consec_normal_count = 0; }`
             // P1-5 意図明記：`Low` 時は突発スパイク遮断のため通常更新を停止（None）し、同符号異常が `same_sign_slow_trip (3)` 回以上連続した場合のみ恒常的セル劣化・交換への超低速追従（Some(slow_gain_scale = 0.25)）を許可する。
             `let gain_mult = if state.confidence == Confidence::Low { if state.consec_same_sign_anom >= params.same_sign_slow_trip { Some(params.slow_gain_scale) } else { None } } else if r.abs() > params.anom_r_thresh { None } else { Some(1.0) };`
             `if let Some(gm) = gain_mult {`
               `let k = (p_minus / (p_minus + r_meas)).clamp(params.k_min, params.k_max); let w_h = (params.huber_delta_mah / e.abs().max(1e-9)).min(1.0); let k_use = k * w_h * gm;`
               `let q_cand = state.bands[idx].q_eff_mah + k_use * e; state.bands[idx].q_eff_mah = q_cand.clamp(params.q_eff_min_mah, params.q_eff_max_mah);`
               `state.bands[idx].p_var = if q_cand <= params.q_eff_min_mah || q_cand >= params.q_eff_max_mah { p_minus } else { ((1.0 - k_use).powi(2) * p_minus + k_use.powi(2) * r_meas).clamp(params.p_var_min, params.p_var_max) };`
               `state.bands[idx].update_count += 1; kalman_updated = true;`
               `if state.confidence == Confidence::Calibrating && state.bands[idx].update_count >= 1 { state.confidence = Confidence::Locked; }`
             `}`
           `}`
           // P1-3 意図明記：負荷差超過・Kalman 無効・異常値で更新を見送った場合でも、異負荷条件が混在した古い積算区間を破棄するため意図的に新アンカーへ前進し delta_q_mah = 0.0 にリセットする。
           `state.anchor = Some(EdgeAnchor { hw_pct, z_anchor_true: z_anc_cur, i_ewma_ma: state.i_ewma_ma, band_key: cur_band, delta_q_mah: 0.0 });`
         `}`
       `}`
     - **ケース B (`hw_pct < state.session_min_hw_pct` かつケース A 外)**：`state.session_min_hw_pct = hw_pct; state.anchor = None;` ＋ 上記区間観測ヘルパを実行。
     - **ケース C（その他）**：上記区間観測ヘルパを実行。
   - **Step 4 共通末尾（抜線ガード中・Case A・B・C すべてで実行）**：`state.prev_hw_pct = Some(hw_pct); state.last_valid_hid_mono_ms = Some(input.mono_ms);`
5. **Step 5（帯別 `rho`・統一 `eff_hz`・離席 `D` 規則明記）**：
   - `let idx = cur_band as usize;`
   - `if gap_before_activity_sec >= params.long_away_reset_sec && t_act > 0.0 { state.d_short = state.d_long; }`
   - `if t_act >= params.rho_min_active_sec { let alpha_a = 1.0 - (-t_act / params.tau_rho_sec).exp(); let rho_obs = (input.pkt_count as f64 / (t_act * eff_hz as f64)).clamp(params.rho_min, 1.0); state.bands[idx].rho += alpha_a * (rho_obs - state.bands[idx].rho); let i_kin_obs = q_kin_uas / (t_act * 1000.0); state.i_kin_ewma_ma += alpha_a * (i_kin_obs - state.i_kin_ewma_ma); }`
   - `if t_idle > 0.0 && gap_before_activity_sec <= params.away_pause_sec { let f_obs = t_idle_sleep / t_idle; state.f_sleep = (state.f_sleep + (1.0 - (-t_idle / params.tau_f_sleep_sec).exp()) * (f_obs - state.f_sleep)).clamp(0.0, params.f_sleep_max); }`
   - **操作率 `D` の更新（最初の `away_pause_sec = 900s` までは `a_t = 0` でも通常更新され、`gap_before_activity_sec > 900s` を超えた以降の離席ティックのみ更新を凍結する）**：
     `if gap_before_activity_sec <= params.away_pause_sec { let a_t = (t_act / dt).clamp(0.0, 1.0); state.d_short += (1.0 - (-dt / params.tau_d_short_sec).exp()) * (a_t - state.d_short); state.d_long += (1.0 - (-dt / params.tau_d_long_sec).exp()) * (a_t - state.d_long); }`
   - `let d_pred = state.d_short.max(state.d_long).clamp(0.0, 1.0);`
   - `let i_active_pred = i_base_act(input.profile) as f64 / 1000.0 + (eff_hz as f64 * q_rf(eff_hz) as f64 / 1_000_000.0) * state.bands[idx].rho + state.i_kin_ewma_ma;`
   - `let i_idle_pred = ((1.0 - state.f_sleep) * i_idle_awake(input.profile) as f64 + state.f_sleep * 85.0) / 1000.0;`
   - `let i_mixed_pred = d_pred * i_active_pred + (1.0 - d_pred) * i_idle_pred;`
   - `let q_eff = state.bands[idx].q_eff_mah; let target_th = true_soc(edge_boundary(cur_th, params.quant_mode), params);`
   - `let h_raw = (q_eff * (state.z_true - params.z_cut_true_soc).max(0.0) / 100.0) / i_mixed_pred.max(params.display_i_min_ma);`
   - `let h_to_th = (q_eff * (state.z_true - target_th).max(0.0) / 100.0) / i_mixed_pred.max(params.display_i_min_ma);`
   - `state.h_disp_hours = Some(if bypass_slew || state.h_disp_hours.is_none() { h_raw } else { let p = state.h_disp_hours.unwrap(); let lim = (params.slew_rel_per_min * p).max(params.slew_min_h_per_min) * (dt / 60.0); p + (h_raw - p).clamp(-lim, lim) });`
   - `state.h_disp_to_th_hours = Some(if bypass_slew_to_th || state.h_disp_to_th_hours.is_none() { h_to_th } else { let p = state.h_disp_to_th_hours.unwrap(); let lim = (params.slew_rel_per_min * p).max(params.slew_min_h_per_min) * (dt / 60.0); p + (h_to_th - p).clamp(-lim, lim) });`

---

## 3. Phase 0 ロガー完全仕様（リプレイ完全 40 列・L1〜L4 完全展開）

- **2 ファイル構成・12 種イベント・全 40 列（AI #3 必須#1 リプレイ完全対応）**：
  - `bms_events.csv`（非ローテーション、チャネル `4,096`、起動時および各行書込前に `current_events_bytes + row_bytes > 52_428_800`［50MB］なら共有 `events_disabled: Arc<AtomicBool>` を `store(true, Release)` として以後受信行を読み捨て）。
  - `bms_ticks.csv`（10MB×10 循環 `bms_ticks.csv`, `bms_ticks.1.csv`..`bms_ticks.9.csv`、チャネル `1,024`）。
  - **12 種出力順**：`STATE_SNAPSHOT → SLEEP_RESUME → CLOCK_JUMP → PLUG_CHANGE → PROFILE_CHANGE → DPI_CHANGE → HW_PCT_EDGE → HID_ERROR (10s窓) → SYNC_MARKER → USER_LABEL → LOG_GAP → TICK`。
    - **`STATE_SNAPSHOT`（AI #3 必須#1）**：セッション開始時（復元直後）および以後 6 時間ごとに `bms_events.csv` へ 1 行出力し、`detail` 列に `{ "state": BmsState, "params": BmsParams }` の JSON を記録する（72 時間ログの途中からでも完全再生可能）。
  - **共通 `sample_sequence` とオフラインリプレイ規則（AI #3 必須#1）**：
    - `sample_sequence` は `bms_events.csv` と `bms_ticks.csv` の 2 ファイル間で共有する単調増加カウンタ（起動時 `0` 開始）とする。
    - リプレイ時は基準となる `STATE_SNAPSHOT` 行から `BmsState`・`BmsParams` を復元し、以後 `sample_sequence` がその直後の `TICK` 行から順に `bms_ticks.csv` の前後 `TICK` 行間差分（`cum_pkts`, `cum_l1_counts`, `cum_clicks`, `cum_scrolls`, `cum_active_us` の `saturating_sub`）から `BmsInput` を構築して `bms_step` へ投入する（イベント行は突合・参照のみ）。
    - `tick_dropped > 0` が記録された区間（または `LOG_GAP` を跨ぐ欠損区間）は実機と一致しないため、リプレイ上は `discontinuity` 扱い（直後の `STATE_SNAPSHOT` または通常断絶再同期へスキップ）とする。
  - **全 40 列（`BmsInput` 全項目を 100% 復元・リプレイ可能）**：`sample_sequence, boot_id, session_id, mono_ms, epoch_ms, dt_ms, event_type, hid_sample_arrived, hid_ok, raw_hw_pct, is_charging, is_wired, is_connected, raw_hid_hex, cum_pkts, cum_l1_counts, cum_clicks, cum_scrolls, cum_active_us, gap_lt1ms, gap_1_10ms, gap_10_120ms, gap_120ms_1s, gap_1_10s, gap_10_35s, gap_gt35s, idle_gap_ms, active_dpi, cfg_hz, obs_hz, hyper, fps20k, lod_code, msync, sleep_sec, notify_threshold_pct, live_output_digest, high_prio_dropped, tick_dropped, detail`。
    - ※`cum_active_us` は起動からの累積活動時間 [µs]（各イベント間の `min(gap, 120ms)` 積算値；リプレイ時は前後 `TICK` 行の差分 `active_us = row.cum_active_us.saturating_sub(prev.cum_active_us)` として `BmsInput.active_us` へ厳密復元する）。
- **起動時 `bms_ticks.csv` ローテーション手順（L3 完全確定）**：
  - 起動時に既存 `bms_ticks.csv` が存在する場合、先頭 1 行（ヘッダ）とファイルサイズを確認する。
  - **ヘッダ不一致（旧スキーマ）またはサイズ `>= 10_485_760`（10MB）** なら直ちにローテーションを実行：① `bms_ticks.9.csv` が存在すれば削除、② `i = 8..=1` を降順に走査し `bms_ticks.{i}.csv` が存在すれば `bms_ticks.{i+1}.csv` へリネーム（欠番はスキップ）、③ `bms_ticks.csv` を `bms_ticks.1.csv` へリネーム、④ 新規 `bms_ticks.csv` を 40 列ヘッダ付きで作成する。
  - **ヘッダ一致かつサイズ `< 10_485_760`** なら追記オープンし、`current_ticks_bytes` に現在サイズを設定する。
  - `bms_events.csv` も起動時にヘッダ不一致なら `bms_events.legacy.csv` へ退避して新規作成、サイズ `>= 52_428_800` なら即 `events_disabled.store(true, Release)`。
- **`LOG_GAP` の `Mutex<DropState>` による競合ゼロ原子処理（L1 完全確定）**：
  - `struct DropState { pending_gap: bool, hp_unlogged: u64, tk_unlogged: u64 }` を `Arc<Mutex<DropState>>` でメインスレッドとロガースレッドが共有する（I/O 中は一切ロックを保持しないため待機時間は数ナノ秒のみ）。
  - **ドロップ発生時（メインスレッド）**：`send_event` の通常イベント `try_send` 失敗時はロック取得→`s.hp_unlogged += 1; s.pending_gap = true;`→ロック解放。`send_tick` の `try_send` 失敗時はロック取得→`s.tk_unlogged += 1; s.pending_gap = true;`→ロック解放。
  - **起動時復元**：`bms_state.json` から `ev_p > 0 || tk_p > 0` なら初期 `DropState { pending_gap: true, hp_unlogged: ev_p, tk_unlogged: tk_p }` を構築。
  - **送出時（メインスレッド `send_event` 冒頭）**：`if !events_disabled.load(Acquire)` の場合のみロック取得→`if s.pending_gap && (s.hp_unlogged > 0 || s.tk_unlogged > 0)` なら `(ev_drop, tk_drop) = (s.hp_unlogged, s.tk_unlogged)` を取り出し `s.hp_unlogged = 0; s.tk_unlogged = 0; s.pending_gap = false;` としてロック解放（これ以降に発生した新規ドロップは新カウントへ加算され `pending_gap = true` が立つため競合・取りこぼしは構造的に 0%）→ `LogMsg::LogGap { ev_drop, tk_drop, row: gap_row }` を `try_send`。
  - **失敗時復元（メインスレッド `try_send` 失敗、またはロガースレッドでの書込失敗／`events_disabled` 時）**：ロック取得→`s.hp_unlogged += ev_drop; s.tk_unlogged += tk_drop; s.pending_gap = true;`→ロック解放（`events_disabled == true` の間はメインスレッド側で送出自体をスキップするため無駄ループは発生せず、終了時 `bms_state.json` へそのまま保存される）。
  - **書込成功時（ロガースレッド）**：`bms_events.csv` への `write_all` + `flush` 成功時は `DropState` に一切触れない。
- **`ticks` / `events` 双方の I/O エラー復旧・永続停止規則＆欠落計上（L2, L4, AI #2 注意点#1 確定）**：
  - `bms_ticks.csv`（および `bms_events.csv`）のローテーション中または書込中に I/O エラーが発生した場合：① 該当 writer を `None` にして閉じる、② 該当行を破棄し、`LogGap` なら失敗時復元（`hp_unlogged += ev_drop; tk_unlogged += tk_drop; pending_gap = true;`）、通常イベントなら `hp_unlogged += 1; pending_gap = true;`、`TICK` なら `tk_unlogged += 1; pending_gap = true;` を `DropState` へ計上してディスク書込失敗による欠落も漏れなく追跡し、該当連続エラーカウンタ（`ticks_consecutive_err` / `events_consecutive_err`）を `+1`、③ 次回受信時に再オープン（`ticks` は 10MB 以上なら再ローテーション、`< 10MB` なら追記オープン；`events` は `< 50MB` なら追記オープン）を試行、④ **書込＋`flush` が 1 回でも成功した時点で連続エラーカウンタを `0` にリセット**、⑤ 連続エラーが **`>= 3`** に達した場合は `ticks_io_broken = true`（`events` 側は `events_disabled.store(true, Release)`）とし、**アプリ再起動まで該当ファイルへの書込を永続停止**（以降の受信行は安全に読み捨て、BMS 本体は継続）する。
- **シャットダウン＆`bms_state.json` 保存**：`shutting_down.store(true)` → `Sender` 1 本を `take().drop()` → `deadline = Instant::now() + 500ms` の `while !*done` ループ付き `Condvar::wait_timeout` → `DropState` をロックして `hp_unlogged` / `tk_unlogged` を読み取り `bms_state.json` へ `tmp` 書込→`sync_all()`→`MoveFileExW(..., MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)` で原子保存。

---

## 4. `bms_bench` 完全再現仕様（B1〜B5 ＆ AI #3 全指摘完全展開）

### 4.1 比較構成 6 系統（AI #3 `base_ewma` 追加・ablation 整理）
1. **`base1`（固定レート表）**：有効 HID 時に `z_true = mid(hw_pct, Floor)` のみ更新。`Q_eff=300.0`, `d_pred=0.45`, `rho=1.0`, `i_kin=0.15`, `f_sleep=(0.60*(-(sleep_sec as f64)/180.0).exp()).clamp(0.0,0.60)` は全ティック固定。現在プロファイルの `I_base_act`, `I_idle_awake`, `q_rf(eff_hz)` で `h_to_th` 算出。
2. **`base2`（固定容量＋同一 `D` フィルタ）**：`bms_step` で `enable_lipo_knots=true, enable_kalman_q_eff=false`（`Q_eff` 学習のみ停止）。
3. **`base_ewma`（`hw_pct` 線形減少速度 EWMA 外挿、AI #3 追加）**：公式ソフトの `%` のみから予測する比較基準。初回有効 HID 時に `min_hw_pct = hw_pct, last_edge_t = t` で初期化し、以後は有効 HID 観測で **ランニングミニマム `min_hw_pct` を下回ったときのみ**（`hw_pct < min_hw_pct`；サグ回復後の再下降を二重カウントしない）$\Delta\text{hw\_pct} = (\text{min\_hw\_pct} - \text{hw\_pct})$、`min_hw_pct = hw_pct`、$\Delta t_{\text{edge}} = (t - \text{last\_edge\_t}).\text{max}(1)$、`last_edge_t = t` として減少速度 $r_{\text{obs}} = \Delta\text{hw\_pct} / (\Delta t_{\text{edge}} / 3600.0)$ `[%/h]` を算出し、EWMA $r_{\text{ewma}} \leftarrow 0.70 r_{\text{ewma}} + 0.30 r_{\text{obs}}$（初期値：現在プロファイルの `base1` 消費電流 `/ 3.0 %/h`）で更新、$h_{\text{to\_th}} = \max(0.0, \text{hw\_pct} - z_{\text{th}}) / \max(r_{\text{ewma}}, 0.05)$。
4. **`core_no_knots`（ablation 1）**：`bms_step` で `enable_lipo_knots=false, enable_kalman_q_eff=true`。
5. **`full`（v2.25 フル仕様）**：`bms_step` で `enable_lipo_knots=true, enable_kalman_q_eff=true`。
6. **`oracle_d`（上限基準）**：`full` に対し、各評価起点 $s \in S$ の時刻 $t_s$ における予測用 `d_pred` のみ、その試行の未来窓 **`t_s..=t_reach_notify`** の実平均稼働率 $D_{\text{oracle}}(t_s)$ を直接与えた構成（AI #3 推奨確定）。

### 4.2 乱数消費順（1..=14）・2 状態マルコフ活動モデル・真値全数式（B1〜B3, AI #3 必須#3 完全展開）
※真値生成器の物理定数（2-RC の $R,\tau$・ヒステリシス・マルコフ休止分布）は「ベンチ再現用の暫定固定値であり、Phase 0 実機ログ 3 本（1K 完放・72h 放置・抜線後 1h）取得後に実測較正する」と明記。
- **開始前乱数消費（`rng_truth = ChaCha8Rng::seed_from_u64(0x7000_0000 ^ seed)`、計 1..=14 回）**：
  `1: seed_coin ~ U[0,1)`（B のみ：`global_mult = if seed_coin < 0.5 {0.80} else {1.20}`；A/C/D は非消費で `1.0`）、`2: rf_mult ~ U[0.75,1.25)`（C のみ；他 `1.0`）、`3: sensor_mult ~ U[0.85,1.15)`（C のみ；他 `1.0`）、`4: u_awake ~ U[0,1)`（C のみ；非競技の対数一様 `I_idle_awake_noncomp = 85.0 * (650.0 / 85.0_f64).powf(u_awake)`［`[85, 650] µA`］および競技 `idle_mult = 0.70 + 0.60 * u_awake`［`[0.70, 1.30]`］に使用；他は非消費で `450.0` / `1.0`）、`5: u_sleep ~ U[0,1)`（C のみ；`I_sleep_raw = 50.0 + 70.0 * u_sleep`［`[50, 120] µA`］；他は非消費で `85.0`）、`6: sleep_sec_mult ~ U[0.70,1.30)`（C のみ；他 `1.0`）、`7: quant_phase ~ U[0,1)`（全 Regime 消費）、`8: quant_mode_u ~ U[0,1)`（B/C のみ：`if <0.5 {Floor} else {Round}`；A/D は `Floor`）、`9..=14: knots_m[0..=5] ~ U[0.85,1.15)`（D のみ計 6 回消費）。
- **2 状態マルコフ ON/OFF 活動モデル（重裾ギャップによるスリープ移行検証、全シナリオ目標稼働率厳密一致、B4 確定）**：
  - 秒内部分稼働率 `act_sub` の分布と平均 $\mu_{\text{sub}}$ は、そのティックの目標稼働率 `p_act` に応じて 2 段階に定める：
    - `p_act <= 0.60`：`act_sub ~ U[0.35, 1.0)`（平均 $\mu_{\text{sub}} = 0.675$）
    - `p_act > 0.60`：`act_sub ~ U[0.85, 1.0)`（平均 $\mu_{\text{sub}} = 0.925$、高稼働ゲーム時の連続操作を模擬；全シナリオ最大 `p_act = 0.85 < 0.925` のため常に厳密一致）
  - **初期 ON 期間抽選（`t == 0`, B4 確定）およびスケジュール境界リセット**：
    - `t == 0` 実行直前に、初期 `p_act == 0.0` なら常時 OFF（乱数消費なし）、初期 `p_act > 0.0` なら ON 状態とし、下記の ON 期間長抽選式（`u_on ~ U[0.0, 1.0)` を 1 回消費）で初期 `on_rem_sec` を決定する。
    - 毎秒ティック開始時に当該ティックの目標 `p_act` が直前ティックと変化した場合（シナリオ 2・8・9・10 のフェーズ切替時）、進行中の ON/OFF 塊残時間（`on_rem_sec` / `off_rem_sec`）を即座に破棄し、新 `p_act == 0.0` なら常時 OFF、新 `p_act > 0.0` なら ON 状態から新 `p_act` で直ちに `on_rem_sec` を再抽選する。
  - `p_act == 0.0` の時間帯は常時 OFF（乱数消費なし）。`p_act > 0.0` の時間帯は ON 塊と OFF 塊を交互に生成し、残時間が 0 になった時点で反対状態へ遷移して次塊長を抽選する：
    - **OFF 期間長 `off_rem_sec` の抽選**：塊遷移時に ① `u_tail ~ U[0.0, 1.0)`、② `u_dur ~ U[0.0, 1.0)` を消費。`u_tail < 0.85`（短休止 85%）なら `1 + floor(u_dur * 15.0) as u32` 秒（`1..=15s`）、`u_tail >= 0.85`（深休止 15%：重裾）なら `45 + floor(u_dur * 196.0) as u32` 秒（`45..=240s`、`sleep_sec=60s` を跨ぎスリープ移行を発火；平均 OFF 長 $\bar{L}_{\text{off}} = 0.85 \times 8.0 + 0.15 \times 142.5 = 28.175\,\text{s}$）。
    - **ON 期間長 `on_rem_sec` の抽選**：目標稼働率 `p_act` と上記 $\mu_{\text{sub}}$ に対する活動塊平均長 $\bar{L}_{\text{on}} = \bar{L}_{\text{off}} \cdot \frac{p_{\text{act}}}{\mu_{\text{sub}} - p_{\text{act}}}$ を用い、塊遷移時（および `t == 0` / 境界リセット時）に ① `u_on ~ U[0.0, 1.0)` を消費して `max(1, round((0.5 + u_on) * L_on_mean) as u32)` 秒。
  - **毎秒ティック（`t = 0..432_000`, `dt = 1.0s`）の乱数消費順および `BmsInput` 構成（B3 完全固定）**：
    - 現在が **ON ティック** の場合：順に ① `u_sub ~ U[0.0, 1.0)`（`act_sub = if p_act <= 0.60 { 0.35 + 0.65 * u_sub } else { 0.85 + 0.15 * u_sub }`）、② `u_clk ~ U[0.0, 1.0)`（`clk = if u_clk < 0.4 {1} else {0}`）、③ `u_scr ~ U[0.0, 1.0)`（`scr = if u_scr < 0.1 {1} else {0}`）、④（Regime C のみ）`vel_inch ~ U[2.0, 12.0)` を消費。`active_us = (act_sub * 1_000_000.0).round() as u64`, `t_act_true = active_us as f64 / 1e6`, `t_idle_true = 1.0 - t_act_true`, `g_true = 0.0`, `pkt_count = (cfg_hz as f64 * rho_true * t_act_true).round() as u64`。
    - 現在が **OFF ティック** の場合：活動乱数は消費せず `active_us = 0, t_act_true = 0.0, t_idle_true = 1.0, pkt_count = 0, clk = 0, scr = 0, vel_inch = 0.0, g_true += 1.0`。
    - **偶数秒（`t % 2 == 0`）の HID 到着・マルコフ欠測バースト抽選（AI #3 推奨反映）**：Regime C のみ、欠測残時間 `hid_drop_rem_sec > 0` なら乱数消費せず `hid_ok = false; hid_drop_rem_sec = hid_drop_rem_sec.saturating_sub(2)`；`hid_drop_rem_sec == 0` なら ① `u_hid_start ~ U[0.0, 1.0)` を消費し、`u_hid_start < 0.002` のとき ② `u_hid_dur ~ U[0.0, 1.0)` を消費して `hid_drop_rem_sec = 10 + (u_hid_dur * 51.0).floor() as u32` 秒（`10..=60s` の連続欠測バースト→`hid_fresh_mult` 鮮度ガードを確実に検証）、`hid_ok = false`（それ以外は `hid_ok = true`）。Regime A/B/D は乱数消費せず偶数秒は常に `hid_ok = true`。奇数秒は全 Regime で `hid_sample_arrived = false, hid_ok = false`。
    - **`BmsInput` への設定値**：全シナリオで `obs_hz = prof.cfg_hz`（常に `eff_hz == prof.cfg_hz`）、`is_connected = true`、`is_charging` / `is_wired` はシナリオ 13（および 100 サイクル充電ティック）のみ `true`（他は `false`）。
- **真値電流・残量・2-RC・表面電圧緩和・ヒステリシス・量子化全数式（B1, B2, B5, AI #3 必須#3 完全確定）**：
  - **電流符号規約（B2 統一）**：全数式において **放電電流を正（`+`）、充電電流を負（`-`）** とする（充電時は負電流により `z_phys` が増加し、2-RC 過電圧も負方向＝端子電圧上昇方向へ働く）。
  - `truth_knots`: Regime A/B/C は推定器と同じ 7 点 `[(0,0),(10,4.5),(20,11.5),(35,28),(75,77.2),(88,91.5),(100,100)]`；Regime D は固定 `x` に対し $w_k = y_{k+1}-y_k$, $w''_k = 100.0 \cdot w_k \text{knots\_m}[k] / \sum_{j=0}^5 (w_j \text{knots\_m}[j])$, $y'_0=0, y'_{k+1}=y'_k+w''_k, y'_6=100.0$。
  - `I_idle_awake_true = if !prof.hyper { I_idle_awake_noncomp } else { (650.0 + I_sensor*sensor_mult + I_lod + 850.0) * idle_mult }`、`I_sleep_true = I_sleep_raw.min(I_idle_awake_true)`（常に `I_sleep_true <= I_idle_awake_true` の物理整合を保証）、`sleep_sec_true = prof.sleep_sec as f64 * sleep_sec_mult`。
  - `i_idle_cur_ua = if g_true > sleep_sec_true { I_sleep_true } else { I_idle_awake_true }`。
  - `i_act_cur_ua = 1000.0 + I_sensor*sensor_mult + I_lod + (if prof.msync {200.0} else {0.0})`。
  - 単位注記（B5）：`vel_inch` は当該 1 秒ティック内の移動距離 [inch]、係数 `16.0` は単位移動距離あたりの光学センサ追加消費電荷 [µA·s / inch] であり、`vel_inch * 16.0` の単位は [µA·s] で他項と次元一致する。
  - `q_true_uas = t_act_true * i_act_cur_ua + t_idle_true * i_idle_cur_ua + (pkt_count as f64 * q_rf(prof.cfg_hz) as f64 * rf_mult)/1000.0 + ((4500*clk + 1500*scr) as f64)/1000.0 + (if regime == RegimeC { vel_inch * 16.0 } else { 0.0 })` [µA·s / 1s ティック]。
  - `I_true_mA = (q_true_uas * global_mult) / 1000.0` [mA]（充電中シナリオ 13 は `I_true_mA = -266.0` [mA]）。
  - **1 秒ティックの物理 SOC 更新（B1 単位明示）**：`dt_sec = 1.0; dt_hours = dt_sec / 3600.0;` [h]、`delta_q_true_mah = I_true_mA * dt_hours;` [mAh]、`z_phys = (z_phys - (delta_q_true_mah / q_true) * 100.0).clamp(0.0, 100.0);` [%]。
  - 2-RC および抜線直後表面電圧緩和（AI #3 必須#3）：$I_A = I_{\text{true,mA}} / 1000.0$、$V_{\text{rc1}} \leftarrow V_{\text{rc1}} e^{-1/25} + I_A \cdot 0.060(1-e^{-1/25})$、$V_{\text{rc2}} \leftarrow V_{\text{rc2}} e^{-1/300} + I_A \cdot 0.080(1-e^{-1/300})$、$V_{\text{sag,mV}} = (I_A \cdot 0.180 + V_{\text{rc1}} + V_{\text{rc2}})\cdot 1000.0$、$z_{\text{ocv}} = \text{inv\_knots}(z_{\text{phys}}, \&\text{truth\_knots})$、$\kappa(z) = \text{if } z\ge 85 \{11.2\} \text{ else if } z\ge 25 \{5.8\} \text{ else if } z\ge 10 \{9.5\} \text{ else } \{18.0\}$、$v_{\text{sag,ema}} \leftarrow v_{\text{sag,ema}} + (1-e^{-1/8})(V_{\text{sag,mV}}/\kappa(z_{\text{ocv}}) - v_{\text{sag,ema}})$。
    - 抜線緩和項 $v_{\text{relax}}$（初期値 `0.0`；100 サイクル抜線直後のみ `v_relax = v_relax_0`［Regime A は `3.0%`, `tau_relax = 900.0s`；Regime C は `rng_truth` から `v_relax_0 ~ U[2.0, 4.0)`, `tau_relax ~ U[600.0, 1800.0)`］をセットし毎秒 $v_{\text{relax}} \leftarrow v_{\text{relax}} e^{-1/\tau_{\text{relax}}}$ で減衰）。
    - $v_{\text{soc,pct}} = (z_{\text{ocv}} - v_{\text{sag,ema}} + v_{\text{relax}}).\text{clamp}(0.0, 100.0)$。
  - ヒステリシス＆量子化：`q_raw(v)` は `Floor` で `(v + quant_phase).floor().clamp(0.0, 100.0) as u8`、`Round` で `(v + quant_phase).round().clamp(0.0, 100.0) as u8`。`t == 0` は `prev_q = q_raw(v_soc_pct)`；`t > 0` は `Floor` 境界 `[prev_q as f64 - quant_phase, prev_q as f64 + 1.0 - quant_phase]`、`Round` 境界 `[prev_q as f64 - 0.5 - quant_phase, prev_q as f64 + 0.5 - quant_phase]` に対し、`v_soc_pct < lo_bound - 0.35 || v_soc_pct > hi_bound + 0.35` のときのみ `prev_q = q_raw(v_soc_pct)` に更新。そのティックの `hw_pct = prev_q`。

### 4.3 全 14 シナリオ完全定義テーブル（B3 シナリオ 1 遷移明記）
共通初期値：`hyper=false, fps20k=false, lod_code=1, msync=true, sleep_sec=60, active_dpi=1600, notify_threshold_pct=20, z_phys=100.0, q_true=300.0, rho_true=1.0, v_rc1=0, v_rc2=0, v_sag_ema=0, v_relax=0, g_true=0, hid_drop_rem_sec=0`。終了条件：`z_phys <= 0.0 || t == 432_000`。

| # | シナリオ名 | `cfg_hz` / モード / `q_true` / `rho_true` / `p_act` スケジュール | 評価起点集合 $S$ |
|---|---|---|---|
| 1 | **1K→8K 切替（主）** | `cfg_hz=1000, rho_true=1.0, p_act=0.60` で開始 → 偶数秒で有効 `hw_pct<=50` 初検出の次ティック `t+1` から **`cfg_hz=8000, rho_true=0.70`** へ永続切替（B3：`t+1` で `on_profile_or_band_change` が発火し `LowHzStd → HighHzStd` へ遷移、`ensure_band_initialized(HighHzStd)` が初回初期化、`anchor=None`, `bypass_slew=true` となる） | `{45, 40, 35}`（切替後の初到達時刻で評価） |
| 2 | **4K 断続バースト（主）** | `cfg_hz=4000`, `if t % 3300 < 2400 { p_act=0.80 } else { p_act=0.05 }` | `{95, 80, 60, 40}` |
| 3 | 1K 連続放電 | `cfg_hz=1000, p_act=0.70` | `{95, 80, 60, 40}` |
| 4 | 8K 連続放電 | `cfg_hz=8000, p_act=0.70` | `{95, 80, 60, 40}` |
| 5 | 2K 競技モード | `cfg_hz=2000, hyper=true, p_act=0.60` | `{95, 80, 60, 40}` |
| 6 | 30% 定常稼働 | `cfg_hz=4000, p_act=0.30` | `{95, 80, 60, 40}` |
| 7 | 低稼働率 3% | `cfg_hz=1000, p_act=0.03` | `{95, 80, 60, 40}` |
| 8 | 10m 休止→50m 稼働 | `cfg_hz=4000`, `if t % 3600 < 600 { p_act=0.05 } else { p_act=0.85 }` | `{95, 80, 60, 40}` |
| 9 | 50m 稼働→10m 休止 | `cfg_hz=4000`, `if t % 3600 < 3000 { p_act=0.85 } else { p_act=0.05 }` | `{95, 80, 60, 40}` |
| 10 | 朝起動（3h 放置→低負荷） | `cfg_hz=4000`, `if t < 10800 { p_act=0.0 } else { p_act=0.20 }` | `{95, 80, 60, 40}` |
| 11 | 8K 低速移動 | `cfg_hz=8000, p_act=0.60, rho_true=0.35` | `{95, 80, 60, 40}` |
| 12 | 劣化 240mAh セル | `cfg_hz=4000, p_act=0.60, q_true=240.0`（推定器初期 `300.0`） | `{95, 80, 60, 40}` |
| 13 | Play & Charge（不変専用） | `z_phys=60.0, is_charging=true, is_wired=true, I_true=-266.0mA, p_act=0.60, t=0..=1800` | 不変条件のみ |
| 14 | PC スリープ＆時計±1h（不変） | `z_phys=80.0, t=0..=599` 通常 → `t=600` で `mono+=10_800_000, epoch+=3_600_000` → `t=601..=1200` | 不変条件のみ |

### 4.4 `t_reach_notify` 厳密規則・評価指標 $E_{\text{sys}}$・RNG 分離・全合格基準・100 サイクル遷移表（B6〜B8 確定）
- **実機低残量通知到達時刻 `t_reach_notify` の厳密判定規則（B6 明確化）**：
  - 本ベンチの評価対象は物理 SOC ではなく「**ユーザーが実際にファームウェア由来の低残量通知（20% 以下）を受け取る時刻**」である。
  - 真値シミュレーションの各秒ティック `t` において、「直近の有効 HID ポーリング（`hid_sample_arrived && hid_ok`）で観測された最新の有効 `hw_pct`（奇数秒や `hid_ok == false` 欠測ティックでは直前の有効 `hw_pct` を保持；一度も有効 HID が無い間は不成立）」が `<= 20` であれば連続カウンタ `c_20 += 1`、`> 20` に回復した場合は **`c_20 = 0` にリセット** する。
  - `c_20 == 300`（300 秒連続）に初めて到達したティック `t` において、その 300 秒区間の先頭時刻 **`t_reach_notify = t - 299`**（秒）を通知到達時刻として確定する（確定後は変更しない）。終了までに未達なら `t_reach_notify = None`。
- **起点時刻 `t_s` と誤差 $E_{\text{sys}, i}$（raw 評価＋display 報告、上限 `1.0` 統一、AI #3 推奨）**：
  - 各起点 $s \in S$ に対し、`hid_sample_arrived && hid_ok && hw_pct <= s && output.raw_to_threshold_hours.is_some()` を初めて満たしたティック時刻を $t_s$ とする。
  - $t_s$ が存在し `t_reach_notify = Some(tr)` かつ `tr >= t_s` の場合：$T_{\text{true}}(s) = (tr - t_s)\text{ as f64} / 3600.0$、$e(s) = \min\!\left(1.0,\; |h_{\text{to\_th}}(t_s) - T_{\text{true}}(s)| / \max(T_{\text{true}}(s),\; 1.0/60.0)\right)$（欠測ペナルティ `1.0` との逆転を防止）。それ以外または非有限時は $e(s) = 1.0$。
  - シード $i$ の評価値：$E_{\text{sys}, i} = \frac{1}{|S|} \sum_{s \in S} e(s)$（主判定は `raw_to_threshold_hours` を用い、同一式で `display_to_threshold_hours` を用いた $E_{\text{disp}, i}$ も併記報告する）。対差：$d_i^{(1)} = E_{\text{full},i} - E_{\text{base1},i}$、$d_i^{(2)} = E_{\text{full},i} - E_{\text{base2},i}$、$d_i^{(\text{ewma})} = E_{\text{full},i} - E_{\text{base\_ewma},i}$。
- **RNG 完全分離規則（B7 確定）**：
  - 各（シナリオ, Regime, `seed`）の真値シミュレーションは試行ごとに独立した `rng_truth = ChaCha8Rng::seed_from_u64(0x7000_0000 ^ seed)` のみを使用し、全 `seed` の評価値配列を完全に収集し終えた**後**、集計フェーズで以下の Bootstrap 専用 RNG を新規生成してリサンプリングのみに使用する（真値生成 RNG と Bootstrap RNG は一切共有しない）。
- **全統計合格基準＆統計単体テスト**：
  1. **主改善判定基準（シナリオ 1・2、Regime C 各 $n=200$, `seed = 0..=199`）**：
     - `ChaCha8Rng::seed_from_u64(0xC100_0000 + scenario_id)` で $b=1..=10{,}000$ 回、`0..200` から 200 個復元抽出して標本中央値 $\theta_b^* = 0.5(d^*_{(99)} + d^*_{(100)})$ を算出し、昇順ソート `sorted[249]`（LB）と `sorted[9749]`（UB）を求める。
     - **合格条件**：① `UB(d^(1)) < 0.0`、② `UB(d^(2)) < 0.0`、③ `UB(d^(ewma)) < 0.0`、④ 相対改善率 `1.0 - median(E_full) / median(E_base1) >= 0.25`、⑤ **`t_reach_notify` 到達時点の現在アクティブ帯（シナリオ 1 は切替後の `HighHzStd`、シナリオ 2 は `HighHzStd`）の `update_count` 中央値 `>= 3`**（AI #3 必須#2 厳密化）。
  2. **非劣性 Holm 検定（`base2` 24 検定族 ＋ `base_ewma` 24 検定族、AI #3 推奨反映）**：
     - 各族とも `m = 0..=23`（`scenario_id = (m/2)+1`［シナリオ 1〜12］, `regime = if m%2==0 {RegimeA} else {RegimeC}`, 各 $n=1,000$, `seed = 0..=999`）について、観測中央値 $\hat{\theta}_m = 0.5(d_{(499)} + d_{(500)})$、中心化 $\tilde{d}_i = d_i - \hat{\theta}_m + 0.02$ とし、`base2` 族は `ChaCha8Rng::seed_from_u64(0xB007_0000 + m as u64)`、`base_ewma` 族は `ChaCha8Rng::seed_from_u64(0xB008_0000 + m as u64)` で $b=1..=100{,}000$ 回復元抽出して $p_m = (1 + \#\{b : \hat{\theta}_b^* \le \hat{\theta}_m\}) / 100{,}001$ を算出。
     - **合格条件**：各 24 検定族それぞれで `(p_m, m)` 昇順の全 $k = 1..=24$ において $p_{(k)} < 0.025 / (25 - k)$ が成立。
  3. **Regime B スケール学習サニティ報告（シナリオ 4、`seed = 0..=199`, AI #3 推奨）**：`global_mult ∈ {0.80, 1.20}` に対する `E_full` vs `E_base2` の改善率および最終 `q_eff` 収束先（`300.0 / global_mult` への追従誤差）をサニティ指標として報告。
  4. **Regime D（シナリオ 2・4、各 `seed = 0..=499`）**：完放時アクティブ帯 `(q_eff_final - 300.0)/300.0` 中央値の Percentile 95% CI（$B=10{,}000$, `ChaCha8Rng::seed_from_u64(0xD000_0000 + scenario_id)`）が `[-0.10, +0.10]` 内。
  5. **FAR・収束率・100 サイクル長期ドリフト（Regime A・シナリオ 4）**：
     - FAR（`seed = 0..=1499`）：完放時 `|q_eff - 300.0|/300.0 > 0.15` 試行数 `<= 15 / 1500`、`kalman_judged == true` 全イベント中の `abs(r) > 2.5` 割合 `< 5%`、全 1,500 試行中の `Low` 遷移試行割合 `< 5%`。
     - 収束率（`q_true = 300.0` に対し推定器初期 `bands[HighHzStd].q_eff_mah = Q_0 ∈ {240.0, 360.0}`, `initialized = true`、各 `seed = 0..=499`）：`update_count == 5` 到達エッジ完了時点で `|q_eff - 300.0|/300.0 <= 0.10` 割合（未達完放は失敗扱い）を報告。
     - **100 サイクル長期ドリフト遷移表（`HighHzStd` 固定、`seed = 0..=99`, B8 完全確定）**：
       各サイクルで `z_phys <= 10.0` に到達したら以下の 2 ティック（各 `mono_ms += 1000, epoch_ms += 1000`）を実行し次サイクルの放電へ進む：
       | 状態変数 | 充電ティック（1s） | 抜線ティック（1s） |
       |---|---|---|
       | `BmsInput` (`is_charging`, `is_wired`, `hid_sample_arrived`, `hid_ok`, `hw_pct`) | `true, true, true, true, 100` | `false, false, true, true, 100` |
       | `z_phys`, `v_rc1`, `v_rc2`, `v_sag_ema`, `prev_q`, `g_true`, `hid_drop_rem_sec` | `100.0, 0.0, 0.0, 0.0, 100, 0.0, 0` | 継続（`z_phys=100.0, prev_q=100`） |
       | 抜線緩和 `v_relax` | `0.0` | `3.0%`（`tau_relax = 900.0s`）をセット |
       | 活動モデル（ON/OFF・`on_rem_sec`）・`rng_truth`・`BmsState` | そのまま継続（活動乱数非消費） | そのまま継続し次ティックから放電再開 |
       100 サイクル完了後の `(q_eff_final - 300.0)/300.0` 平均＆Percentile 95% CI（$B=10{,}000$, `ChaCha8Rng::seed_from_u64(0xDC00_0000)`）を報告。
  6. **統計処理の既知人工データ単体テスト（AI #2 注意点#2）**：`bms_bench` 内の `#[cfg(test)]` にて、①明確な改善データ（全 `d_i = -0.10`）、②差なしデータ（`d_i` 平均 `0.0`）、③悪化データ（全 `d_i = +0.05`）の 3 種で Bootstrap CI および Holm 24 検定の合格／不合格が意図通りになることを自動検証する。

---

## 5. 実装開始前の最終抜け確認

本 **v2.25 最終凍結版** でこれから実装を開始します。これまでの全レビュー指摘からの **抜け落ち・先祖返り・矛盾** が無いかのみ最終確認をお願いします。
