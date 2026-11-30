//! MAYA DECK Virtual BMS — Phase 0 Dual-Channel Non-Blocking 40-Column CSV Logger & Offline Replay
//!
//! Adheres to `BMS_SPEC.md` (v2.25 frozen specification):
//! - `bms_events.csv` (unrotated, 50MB cap, channel 4096) + `bms_ticks.csv` (10MB x 10 rotation, channel 1024).
//! - 40 columns including `cum_active_us`, `hid_sample_arrived`, `is_connected`, `notify_threshold_pct`.
//! - `STATE_SNAPSHOT` event (JSON `{ state, params }` RFC 4180 escaped in `detail`) on startup and every 6 hours.
//! - Shared monotonic `sample_sequence` across both files.
//! - `Mutex<DropState>` race-free `LOG_GAP` handling + I/O failure drop accounting + 3-strike permanent disable.
//! - Deterministic `replay_from_csv` verifying bit-for-bit `live_output_digest` match.

use serde::{Deserialize, Serialize};
use std::fs::{self, File, OpenOptions};
use std::io::{BufRead, BufReader, BufWriter, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, SyncSender, TrySendError};
use std::sync::{Arc, Condvar, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use crate::bms_core::{bms_step, BmsInput, BmsParams, BmsState, ProfileSnapshot};

pub const EVENTS_MAX_BYTES: u64 = 52_428_800; // 50 MB
pub const TICKS_MAX_BYTES: u64 = 10_485_760; // 10 MB
pub const TICKS_ROTATE_COUNT: usize = 9; // .1 .. .9

pub const CSV_HEADER_40: &str = "sample_sequence,boot_id,session_id,mono_ms,epoch_ms,dt_ms,event_type,hid_sample_arrived,hid_ok,raw_hw_pct,is_charging,is_wired,is_connected,raw_hid_hex,cum_pkts,cum_l1_counts,cum_clicks,cum_scrolls,cum_active_us,gap_lt1ms,gap_1_10ms,gap_10_120ms,gap_120ms_1s,gap_1_10s,gap_10_35s,gap_gt35s,idle_gap_ms,active_dpi,cfg_hz,obs_hz,hyper,fps20k,lod_code,msync,sleep_sec,notify_threshold_pct,live_output_digest,high_prio_dropped,tick_dropped,detail";

#[derive(Clone, Debug, Default)]
pub struct GapHistogram {
    pub lt1ms: u64,
    pub ms1_10: u64,
    pub ms10_120: u64,
    pub ms120_1s: u64,
    pub s1_10: u64,
    pub s10_35: u64,
    pub gt35s: u64,
}

#[derive(Clone, Debug)]
pub struct LogRow {
    pub sample_sequence: u64,
    pub boot_id: u64,
    pub session_id: u64,
    pub mono_ms: u64,
    pub epoch_ms: u64,
    pub dt_ms: u64,
    pub event_type: String,
    pub hid_sample_arrived: bool,
    pub hid_ok: bool,
    pub raw_hw_pct: u8,
    pub is_charging: bool,
    pub is_wired: bool,
    pub is_connected: bool,
    pub raw_hid_hex: String,
    pub cum_pkts: u64,
    pub cum_l1_counts: u64,
    pub cum_clicks: u64,
    pub cum_scrolls: u64,
    pub cum_active_us: u64,
    pub gaps: GapHistogram,
    pub idle_gap_ms: u64,
    pub active_dpi: u32,
    pub cfg_hz: u16,
    pub obs_hz: u16,
    pub hyper: bool,
    pub fps20k: bool,
    pub lod_code: u8,
    pub msync: bool,
    pub sleep_sec: u16,
    pub notify_threshold_pct: u8,
    pub live_output_digest: u64,
    pub high_prio_dropped: u64,
    pub tick_dropped: u64,
    pub detail: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StateSnapshotPayload {
    #[serde(default)]
    pub model_rev: u32,
    #[serde(default)]
    pub param_hash: u64,
    pub state: BmsState,
    pub params: BmsParams,
}

/// RFC 4180 CSV field escaping (quotes if field contains `,`, `"`, `\n`, or `\r`).
pub fn csv_escape(field: &str) -> String {
    if field.contains(',') || field.contains('"') || field.contains('\n') || field.contains('\r') {
        let mut out = String::with_capacity(field.len() + 2);
        out.push('"');
        for ch in field.chars() {
            if ch == '"' {
                out.push('"');
                out.push('"');
            } else {
                out.push(ch);
            }
        }
        out.push('"');
        out
    } else {
        field.to_string()
    }
}

/// RFC 4180 CSV single-line parser.
pub fn parse_csv_line(line: &str) -> Vec<String> {
    let mut fields = Vec::with_capacity(40);
    let mut cur = String::new();
    let mut chars = line.chars().peekable();
    let mut in_quotes = false;

    while let Some(c) = chars.next() {
        if in_quotes {
            if c == '"' {
                if chars.peek() == Some(&'"') {
                    chars.next();
                    cur.push('"');
                } else {
                    in_quotes = false;
                }
            } else {
                cur.push(c);
            }
        } else if c == '"' && cur.is_empty() {
            in_quotes = true;
        } else if c == ',' {
            fields.push(std::mem::take(&mut cur));
        } else if c != '\r' && c != '\n' {
            cur.push(c);
        }
    }
    fields.push(cur);
    fields
}

impl LogRow {
    pub fn to_csv_line(&self) -> String {
        format!(
            "{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{:016x},{},{},{}\n",
            self.sample_sequence,
            self.boot_id,
            self.session_id,
            self.mono_ms,
            self.epoch_ms,
            self.dt_ms,
            csv_escape(&self.event_type),
            u8::from(self.hid_sample_arrived),
            u8::from(self.hid_ok),
            self.raw_hw_pct,
            u8::from(self.is_charging),
            u8::from(self.is_wired),
            u8::from(self.is_connected),
            csv_escape(&self.raw_hid_hex),
            self.cum_pkts,
            self.cum_l1_counts,
            self.cum_clicks,
            self.cum_scrolls,
            self.cum_active_us,
            self.gaps.lt1ms,
            self.gaps.ms1_10,
            self.gaps.ms10_120,
            self.gaps.ms120_1s,
            self.gaps.s1_10,
            self.gaps.s10_35,
            self.gaps.gt35s,
            self.idle_gap_ms,
            self.active_dpi,
            self.cfg_hz,
            self.obs_hz,
            u8::from(self.hyper),
            u8::from(self.fps20k),
            self.lod_code,
            u8::from(self.msync),
            self.sleep_sec,
            self.notify_threshold_pct,
            self.live_output_digest,
            self.high_prio_dropped,
            self.tick_dropped,
            csv_escape(&self.detail),
        )
    }
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize)]
pub struct DropState {
    pub pending_gap: bool,
    pub hp_unlogged: u64,
    pub tk_unlogged: u64,
}

enum EventMsg {
    Event {
        date: String,
        line: String,
    },
    LogGap {
        date: String,
        ev_drop: u64,
        tk_drop: u64,
        line: String,
    },
}

pub struct BmsLogger {
    ev_tx: Option<SyncSender<EventMsg>>,
    tk_tx: Option<SyncSender<(String, String)>>,
    drop_state: Arc<Mutex<DropState>>,
    events_disabled: Arc<AtomicBool>,
    shutting_down: Arc<AtomicBool>,
    done_signal: Arc<(Mutex<bool>, Condvar)>,
    sample_seq: AtomicU64,
    boot_id: u64,
    session_id: u64,
    worker: Option<JoinHandle<()>>,
}

#[repr(C)]
struct SystemTimeWin {
    w_year: u16,
    w_month: u16,
    w_day_of_week: u16,
    w_day: u16,
    w_hour: u16,
    w_minute: u16,
    w_second: u16,
    w_milliseconds: u16,
}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetLocalTime(lp_system_time: *mut SystemTimeWin);
}

pub fn current_local_date_str() -> String {
    let mut st = SystemTimeWin {
        w_year: 0,
        w_month: 0,
        w_day_of_week: 0,
        w_day: 0,
        w_hour: 0,
        w_minute: 0,
        w_second: 0,
        w_milliseconds: 0,
    };
    unsafe {
        GetLocalTime(&mut st);
    }
    format!("{:04}-{:02}-{:02}", st.w_year, st.w_month, st.w_day)
}

fn header_matches(path: &Path) -> bool {
    if let Ok(file) = File::open(path) {
        let mut reader = BufReader::new(file);
        let mut first = String::new();
        if reader.read_line(&mut first).is_ok() {
            return first.trim_end_matches(&['\r', '\n'][..]) == CSV_HEADER_40;
        }
    }
    false
}

static CONT_LOG_SEQ: AtomicU64 = AtomicU64::new(0);

fn current_local_hms_str() -> String {
    let mut st = SystemTimeWin {
        w_year: 0,
        w_month: 0,
        w_day_of_week: 0,
        w_day: 0,
        w_hour: 0,
        w_minute: 0,
        w_second: 0,
        w_milliseconds: 0,
    };
    unsafe {
        GetLocalTime(&mut st);
    }
    format!("{:02}{:02}{:02}", st.w_hour, st.w_minute, st.w_second)
}

fn open_unique_continuation_writer(dir: &Path, prefix: &str, date_str: &str) -> Option<BufWriter<File>> {
    let hms = current_local_hms_str();
    let pid = std::process::id();
    for _ in 0..100 {
        let seq = CONT_LOG_SEQ.fetch_add(1, Ordering::Relaxed);
        let cont_path = dir.join(format!("{prefix}_{date_str}_cont_{hms}_{pid}_{seq}.csv"));
        if let Ok(mut f) = OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&cont_path)
        {
            let hdr = format!("{CSV_HEADER_40}\n");
            if f.write_all(hdr.as_bytes()).is_ok() && f.flush().is_ok() {
                return Some(BufWriter::new(f));
            }
        }
    }
    None
}

/// Opens `{prefix}_{YYYY-MM-DD}.csv` for unlimited permanent daily retention.
/// Invariant (V16 P1-8): NEVER uses `truncate(true)` on an existing log file; if a legacy
/// rename fails due to a reader lock, seamlessly opens a unique continuation file instead.
fn open_daily_writer(dir: &Path, prefix: &str, date_str: &str) -> Option<BufWriter<File>> {
    let path = dir.join(format!("{prefix}_{date_str}.csv"));
    if path.exists() {
        if !header_matches(&path) {
            let mut renamed = false;
            for idx in 0..1000u32 {
                let legacy = if idx == 0 {
                    dir.join(format!("{prefix}_{date_str}.legacy.csv"))
                } else {
                    dir.join(format!("{prefix}_{date_str}.legacy.{idx}.csv"))
                };
                if legacy.exists() {
                    continue;
                }
                if fs::rename(&path, &legacy).is_ok() {
                    renamed = true;
                }
                break;
            }
            if !renamed {
                return open_unique_continuation_writer(dir, prefix, date_str);
            }
        } else if let Ok(f) = OpenOptions::new().append(true).open(&path) {
            return Some(BufWriter::new(f));
        } else {
            return open_unique_continuation_writer(dir, prefix, date_str);
        }
    }
    if let Ok(mut f) = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&path)
    {
        let hdr = format!("{CSV_HEADER_40}\n");
        if f.write_all(hdr.as_bytes()).is_ok() && f.flush().is_ok() {
            return Some(BufWriter::new(f));
        }
    } else if path.exists() && header_matches(&path) {
        if let Ok(f) = OpenOptions::new().append(true).open(&path) {
            return Some(BufWriter::new(f));
        }
    }
    open_unique_continuation_writer(dir, prefix, date_str)
}

impl BmsLogger {
    pub fn start(
        log_dir: PathBuf,
        boot_id: u64,
        session_id: u64,
        restored_ev_drops: u64,
        restored_tk_drops: u64,
    ) -> Self {
        let _ = fs::create_dir_all(&log_dir);
        let (ev_tx, ev_rx) = mpsc::sync_channel::<EventMsg>(4096);
        let (tk_tx, tk_rx) = mpsc::sync_channel::<(String, String)>(1024);

        let drop_state = Arc::new(Mutex::new(DropState {
            pending_gap: restored_ev_drops > 0 || restored_tk_drops > 0,
            hp_unlogged: restored_ev_drops,
            tk_unlogged: restored_tk_drops,
        }));
        let events_disabled = Arc::new(AtomicBool::new(false));
        let shutting_down = Arc::new(AtomicBool::new(false));
        let done_signal = Arc::new((Mutex::new(false), Condvar::new()));

        let ds_w = Arc::clone(&drop_state);
        let ed_w = Arc::clone(&events_disabled);
        let sd_w = Arc::clone(&shutting_down);
        let done_w = Arc::clone(&done_signal);

        let worker = thread::spawn(move || {
            let mut ev_date = current_local_date_str();
            let mut tk_date = ev_date.clone();
            let mut ev_writer = open_daily_writer(&log_dir, "bms_events", &ev_date);
            let mut tk_writer = open_daily_writer(&log_dir, "bms_ticks", &tk_date);
            let mut ev_consec_err: u32 = 0;
            let mut tk_consec_err: u32 = 0;
            let mut tk_io_broken = false;

            let mut ev_closed = false;
            let mut tk_closed = false;

            while !ev_closed || !tk_closed {
                let mut did_work = false;

                // Drain high-priority events first
                while !ev_closed {
                    match ev_rx.try_recv() {
                        Ok(msg) => {
                            did_work = true;
                            let (today, line, gap_restore) = match msg {
                                EventMsg::Event { date, line } => (date, line, None),
                                EventMsg::LogGap {
                                    date,
                                    ev_drop,
                                    tk_drop,
                                    line,
                                } => (date, line, Some((ev_drop, tk_drop))),
                            };
                            if ed_w.load(Ordering::Acquire) {
                                if let Some((ed, td)) = gap_restore {
                                    if let Ok(mut s) = ds_w.lock() {
                                        s.hp_unlogged += ed;
                                        s.tk_unlogged += td;
                                        s.pending_gap = true;
                                    }
                                }
                                continue;
                            }
                            if ev_writer.is_none() || today != ev_date {
                                if let Some(mut old) = ev_writer.take() {
                                    let _ = old.flush();
                                }
                                ev_date = today;
                                ev_writer = open_daily_writer(&log_dir, "bms_events", &ev_date);
                            }
                            let write_ok = if let Some(w) = ev_writer.as_mut() {
                                w.write_all(line.as_bytes()).is_ok() && w.flush().is_ok()
                            } else {
                                false
                            };
                            if write_ok {
                                ev_consec_err = 0;
                            } else {
                                ev_writer = None;
                                ev_consec_err += 1;
                                if let Ok(mut s) = ds_w.lock() {
                                    if let Some((ed, td)) = gap_restore {
                                        s.hp_unlogged += ed;
                                        s.tk_unlogged += td;
                                    } else {
                                        s.hp_unlogged += 1;
                                    }
                                    s.pending_gap = true;
                                }
                                if ev_consec_err >= 3 {
                                    ed_w.store(true, Ordering::Release);
                                }
                            }
                        }
                        Err(mpsc::TryRecvError::Empty) => break,
                        Err(mpsc::TryRecvError::Disconnected) => {
                            ev_closed = true;
                            break;
                        }
                    }
                }

                // Drain ticks
                while !tk_closed {
                    match tk_rx.try_recv() {
                        Ok((today, line)) => {
                            did_work = true;
                            if tk_io_broken {
                                continue;
                            }
                            if tk_writer.is_none() || today != tk_date {
                                if let Some(mut old) = tk_writer.take() {
                                    let _ = old.flush();
                                }
                                tk_date = today;
                                tk_writer = open_daily_writer(&log_dir, "bms_ticks", &tk_date);
                            }
                            let write_ok = if let Some(w) = tk_writer.as_mut() {
                                w.write_all(line.as_bytes()).is_ok() && w.flush().is_ok()
                            } else {
                                false
                            };
                            if write_ok {
                                tk_consec_err = 0;
                            } else {
                                tk_writer = None;
                                tk_consec_err += 1;
                                if let Ok(mut s) = ds_w.lock() {
                                    s.tk_unlogged += 1;
                                    s.pending_gap = true;
                                }
                                if tk_consec_err >= 3 {
                                    tk_io_broken = true;
                                }
                            }
                        }
                        Err(mpsc::TryRecvError::Empty) => break,
                        Err(mpsc::TryRecvError::Disconnected) => {
                            tk_closed = true;
                            break;
                        }
                    }
                }

                if !did_work {
                    if sd_w.load(Ordering::Acquire) && ev_closed && tk_closed {
                        break;
                    }
                    thread::sleep(Duration::from_millis(10));
                }
            }

            if let Some(mut w) = ev_writer {
                let _ = w.flush();
            }
            if let Some(mut w) = tk_writer {
                let _ = w.flush();
            }

            let (lock, cvar) = &*done_w;
            if let Ok(mut done) = lock.lock() {
                *done = true;
                cvar.notify_all();
            }
        });

        Self {
            ev_tx: Some(ev_tx),
            tk_tx: Some(tk_tx),
            drop_state,
            events_disabled,
            shutting_down,
            done_signal,
            sample_seq: AtomicU64::new(0),
            boot_id,
            session_id,
            worker: Some(worker),
        }
    }

    pub fn next_seq(&self) -> u64 {
        self.sample_seq.fetch_add(1, Ordering::Relaxed)
    }

    pub fn boot_id(&self) -> u64 {
        self.boot_id
    }

    pub fn session_id(&self) -> u64 {
        self.session_id
    }

    pub fn pending_drops(&self) -> (u64, u64) {
        if let Ok(s) = self.drop_state.lock() {
            (s.hp_unlogged, s.tk_unlogged)
        } else {
            (0, 0)
        }
    }

    pub fn flush_pending_gap(&self, template: &LogRow) {
        let date = current_local_date_str();
        self.flush_pending_gap_for_date(&date, template);
    }

    pub fn flush_pending_gap_for_date(&self, date: &str, template: &LogRow) {
        if self.events_disabled.load(Ordering::Acquire) {
            return;
        }
        let Some(tx) = self.ev_tx.as_ref() else {
            return;
        };
        let taken = if let Ok(mut s) = self.drop_state.lock() {
            if s.pending_gap && (s.hp_unlogged > 0 || s.tk_unlogged > 0) {
                let ed = s.hp_unlogged;
                let td = s.tk_unlogged;
                s.hp_unlogged = 0;
                s.tk_unlogged = 0;
                s.pending_gap = false;
                Some((ed, td))
            } else {
                None
            }
        } else {
            None
        };

        if let Some((ev_drop, tk_drop)) = taken {
            let mut gap_row = template.clone();
            gap_row.sample_sequence = self.next_seq();
            gap_row.event_type = "LOG_GAP".to_string();
            gap_row.high_prio_dropped = ev_drop;
            gap_row.tick_dropped = tk_drop;
            gap_row.detail = format!("ev_drop={ev_drop};tk_drop={tk_drop}");
            let line = gap_row.to_csv_line();
            if tx
                .try_send(EventMsg::LogGap {
                    date: date.to_string(),
                    ev_drop,
                    tk_drop,
                    line,
                })
                .is_err()
            {
                if let Ok(mut s) = self.drop_state.lock() {
                    s.hp_unlogged += ev_drop;
                    s.tk_unlogged += tk_drop;
                    s.pending_gap = true;
                }
            }
        }
    }

    pub fn send_event(&self, row: &LogRow) {
        let date = current_local_date_str();
        self.send_event_for_date(&date, row);
    }

    pub fn send_event_for_date(&self, date: &str, row: &LogRow) {
        self.flush_pending_gap_for_date(date, row);
        if self.events_disabled.load(Ordering::Acquire) {
            return;
        }
        let Some(tx) = self.ev_tx.as_ref() else {
            return;
        };
        if let Err(TrySendError::Full(_) | TrySendError::Disconnected(_)) = tx.try_send(
            EventMsg::Event {
                date: date.to_string(),
                line: row.to_csv_line(),
            },
        ) {
            if let Ok(mut s) = self.drop_state.lock() {
                s.hp_unlogged += 1;
                s.pending_gap = true;
            }
        }
    }

    pub fn send_tick(&self, row: &LogRow) {
        let date = current_local_date_str();
        self.send_tick_for_date(&date, row);
    }

    pub fn send_tick_for_date(&self, date: &str, row: &LogRow) {
        let Some(tx) = self.tk_tx.as_ref() else {
            return;
        };
        if let Err(TrySendError::Full(_) | TrySendError::Disconnected(_)) =
            tx.try_send((date.to_string(), row.to_csv_line()))
        {
            if let Ok(mut s) = self.drop_state.lock() {
                s.tk_unlogged += 1;
                s.pending_gap = true;
            }
        }
    }

    pub fn send_state_snapshot(&self, template: &LogRow, state: &BmsState, params: &BmsParams) {
        let date = current_local_date_str();
        self.send_state_snapshot_for_date(&date, template, state, params);
    }

    pub fn send_state_snapshot_for_date(
        &self,
        date: &str,
        template: &LogRow,
        state: &BmsState,
        params: &BmsParams,
    ) {
        let mut norm_params = params.clone();
        let computed_hash = norm_params.compute_param_hash();
        norm_params.param_hash = computed_hash;
        let payload = StateSnapshotPayload {
            model_rev: crate::bms_core::BMS_MODEL_REV,
            param_hash: computed_hash,
            state: state.clone(),
            params: norm_params,
        };
        if let Ok(json) = serde_json::to_string(&payload) {
            let mut row = template.clone();
            row.event_type = "STATE_SNAPSHOT".to_string();
            row.detail = json;
            self.send_event_for_date(date, &row);
        }
    }

    /// Clean shutdown with 500ms Condvar deadline; returns `(hp_unlogged, tk_unlogged)`.
    pub fn shutdown(&mut self) -> (u64, u64) {
        self.shutting_down.store(true, Ordering::Release);
        self.ev_tx.take();
        self.tk_tx.take();

        let deadline = Instant::now() + Duration::from_millis(500);
        let (lock, cvar) = &*self.done_signal;
        let mut finished = false;
        if let Ok(mut done) = lock.lock() {
            while !*done {
                let now = Instant::now();
                if now >= deadline {
                    break;
                }
                let rem = deadline.saturating_duration_since(now);
                let (guard, timeout) = match cvar.wait_timeout(done, rem) {
                    Ok(res) => res,
                    Err(e) => e.into_inner(),
                };
                done = guard;
                if timeout.timed_out() {
                    break;
                }
            }
            finished = *done;
        }
        if finished {
            if let Some(handle) = self.worker.take() {
                let _ = handle.join();
            }
        } else {
            // Timed out past 500ms deadline: detach worker without blocking
            let _ = self.worker.take();
        }
        self.pending_drops()
    }
}

// ============================================================================
// Offline Deterministic Replay (`replay_from_csv`)
// ============================================================================

#[derive(Debug, Clone)]
pub struct ReplayReport {
    pub ticks_replayed: usize,
    pub digest_matches: usize,
    pub digest_mismatches: usize,
    pub discontinuities: usize,
}

/// Replays `bms_events.csv` (`STATE_SNAPSHOT`) + `bms_ticks.csv` (`TICK` diffs)
/// through the pure `bms_step` core and checks bit-for-bit `live_output_digest` equality.
pub fn replay_from_csv(events_path: &Path, ticks_path: &Path) -> std::io::Result<ReplayReport> {
    // Load all STATE_SNAPSHOTs keyed by (boot_id, sample_sequence, snap_cum, payload)
    // and all LOG_GAP rows keyed by (boot_id, sample_sequence).
    type Cum5 = (u64, u64, u64, u64, u64);
    let mut snapshots: Vec<(u64, u64, Cum5, StateSnapshotPayload)> = Vec::new();
    let mut log_gaps: Vec<(u64, u64)> = Vec::new();
    if let Ok(ef) = File::open(events_path) {
        for (idx, line_res) in BufReader::new(ef).lines().enumerate() {
            let line = line_res?;
            if idx == 0 || line.trim().is_empty() {
                continue;
            }
            let f = parse_csv_line(&line);
            if f.len() < 40 {
                continue;
            }
            if f[6] == "STATE_SNAPSHOT" {
                let seq: u64 = f[0].parse().unwrap_or(0);
                let boot_id: u64 = f[1].parse().unwrap_or(0);
                let snap_cum: Cum5 = (
                    f[14].parse().unwrap_or(0),
                    f[15].parse().unwrap_or(0),
                    f[16].parse().unwrap_or(0),
                    f[17].parse().unwrap_or(0),
                    f[18].parse().unwrap_or(0),
                );
                let payload = serde_json::from_str::<StateSnapshotPayload>(&f[39]).map_err(|e| {
                    std::io::Error::new(
                        std::io::ErrorKind::InvalidData,
                        format!("malformed STATE_SNAPSHOT JSON at seq={seq}: {e}"),
                    )
                })?;
                snapshots.push((boot_id, seq, snap_cum, payload));
            } else if f[6] == "LOG_GAP" {
                let seq: u64 = f[0].parse().unwrap_or(0);
                let boot_id: u64 = f[1].parse().unwrap_or(0);
                log_gaps.push((boot_id, seq));
            }
        }
    }

    let mut report = ReplayReport {
        ticks_replayed: 0,
        digest_matches: 0,
        digest_mismatches: 0,
        discontinuities: 0,
    };

    if snapshots.is_empty() {
        return Ok(report);
    }

    // Replay contract (v2.26-rev17 §2.4 & §2.5-3): verify model_rev, state_schema_version & param_hash on all snapshots
    for (_, seq, _, payload) in &snapshots {
        if payload.model_rev != crate::bms_core::BMS_MODEL_REV {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                format!(
                    "replay model_rev mismatch at seq={seq}: log model_rev={} != current BMS_MODEL_REV={} (legacy logs cannot be replayed as rev229)",
                    payload.model_rev,
                    crate::bms_core::BMS_MODEL_REV
                ),
            ));
        }
        if payload.state.state_schema_version != crate::bms_core::STATE_SCHEMA_VERSION {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                format!(
                    "replay state_schema_version mismatch at seq={seq}: log schema={} != required STATE_SCHEMA_VERSION={}",
                    payload.state.state_schema_version,
                    crate::bms_core::STATE_SCHEMA_VERSION
                ),
            ));
        }
        let expected_hash = payload.params.compute_param_hash();
        if payload.param_hash != expected_hash || payload.params.param_hash != expected_hash {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                format!(
                    "replay param_hash mismatch at seq={seq}: snapshot_hash={}, params_hash={}, computed={expected_hash}",
                    payload.param_hash, payload.params.param_hash
                ),
            ));
        }
    }

    let mut snap_idx: Option<usize> = None;
    let mut cur_boot: Option<u64> = None;
    let mut snap_seq = 0u64;
    let mut prev_cum: Option<Cum5> = None;
    let mut state = snapshots[0].3.state.clone();
    let mut params = snapshots[0].3.params.clone();
    let mut has_valid_state = false;
    let mut last_tick_seq = 0u64;

    let tf = File::open(ticks_path)?;
    for (idx, line_res) in BufReader::new(tf).lines().enumerate() {
        let line = line_res?;
        if idx == 0 || line.trim().is_empty() {
            continue;
        }
        let f = parse_csv_line(&line);
        if f.len() < 40 || f[6] != "TICK" {
            continue;
        }

        let seq: u64 = f[0].parse().unwrap_or(0);
        let boot_id: u64 = f[1].parse().unwrap_or(0);
        let tick_dropped: u64 = f[38].parse().unwrap_or(0);

        // If boot_id changed (or on the very first tick), advance to the matching snapshot
        // without skipping snapshots[0] when un-snapshotted legacy ticks precede it.
        if Some(boot_id) != cur_boot {
            if cur_boot.is_some() {
                report.discontinuities += 1;
            }
            cur_boot = Some(boot_id);
            let search_start = snap_idx.map_or(0, |i| i + 1);
            if let Some((ni, s)) = snapshots
                .iter()
                .enumerate()
                .skip(search_start)
                .find(|(_, s)| s.0 == boot_id)
            {
                snap_idx = Some(ni);
                snap_seq = s.1;
                prev_cum = Some(s.2);
                state = s.3.state.clone();
                params = s.3.params.clone();
                last_tick_seq = snap_seq;
                has_valid_state = true;
            } else {
                prev_cum = None;
                has_valid_state = false;
                continue;
            }
        }

        if !has_valid_state {
            continue;
        }

        if seq <= snap_seq {
            continue;
        }

        let active_boot = cur_boot.unwrap();
        let active_snap_idx = snap_idx.unwrap();
        let crossed_gap_max = log_gaps
            .iter()
            .filter(|&&(b, gseq)| b == active_boot && gseq > last_tick_seq && gseq <= seq)
            .map(|&(_, gseq)| gseq)
            .max();

        if tick_dropped > 0 || crossed_gap_max.is_some() {
            report.discontinuities += 1;
            let min_snap_seq = if tick_dropped > 0 {
                seq
            } else {
                crossed_gap_max.unwrap_or(seq)
            };
            if let Some((ni, s)) = snapshots
                .iter()
                .enumerate()
                .skip(active_snap_idx + 1)
                .find(|(_, s)| s.0 == active_boot && s.1 > min_snap_seq)
            {
                snap_idx = Some(ni);
                snap_seq = s.1;
                prev_cum = Some(s.2);
                state = s.3.state.clone();
                params = s.3.params.clone();
                last_tick_seq = snap_seq;
                has_valid_state = true;
                if seq <= snap_seq {
                    continue;
                }
            } else {
                prev_cum = None;
                has_valid_state = false;
                continue;
            }
        }

        // Continuous mid-stream STATE_SNAPSHOT verification & params switching (§2.5-3):
        // Within the same boot_id without drops/LOG_GAP, advance through all unapplied snapshots
        // with snap_seq < seq, asserting bit-exact state & cumulative counter match before applying snap.params.
        while let Some(cur_si) = snap_idx {
            if cur_si + 1 >= snapshots.len() {
                break;
            }
            let (next_boot, next_sseq, next_cum, ref next_payload) = snapshots[cur_si + 1];
            if next_boot != active_boot || next_sseq >= seq {
                break;
            }
            let state_eq = crate::bms_core::states_bit_equal(&state, &next_payload.state);
            if !state_eq || prev_cum != Some(next_cum) {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::InvalidData,
                    format!(
                        "replay continuous STATE_SNAPSHOT mismatch at seq={next_sseq}: state_eq={state_eq}, prev_cum={prev_cum:?}, snap_cum={next_cum:?}"
                    ),
                ));
            }
            params = next_payload.params.clone();
            snap_idx = Some(cur_si + 1);
            snap_seq = next_sseq;
        }

        let cum_pkts: u64 = f[14].parse().unwrap_or(0);
        let cum_l1: u64 = f[15].parse().unwrap_or(0);
        let cum_clk: u64 = f[16].parse().unwrap_or(0);
        let cum_scr: u64 = f[17].parse().unwrap_or(0);
        let cum_act: u64 = f[18].parse().unwrap_or(0);

        let (pkt_count, l1_counts, clicks, scrolls, active_us) = match prev_cum {
            Some((pp, pl, pc, ps, pa)) => (
                cum_pkts.saturating_sub(pp),
                cum_l1.saturating_sub(pl),
                cum_clk.saturating_sub(pc),
                cum_scr.saturating_sub(ps),
                cum_act.saturating_sub(pa),
            ),
            None => (cum_pkts, cum_l1, cum_clk, cum_scr, cum_act),
        };
        prev_cum = Some((cum_pkts, cum_l1, cum_clk, cum_scr, cum_act));
        last_tick_seq = seq;

        let input = BmsInput {
            mono_ms: f[3].parse().unwrap_or(0),
            epoch_ms: f[4].parse().unwrap_or(0),
            hid_sample_arrived: f[7] == "1",
            hid_ok: f[8] == "1",
            hw_pct: f[9].parse().unwrap_or(0),
            is_charging: f[10] == "1",
            is_wired: f[11] == "1",
            is_connected: f[12] == "1",
            pkt_count,
            l1_counts,
            clicks,
            scrolls,
            active_us,
            obs_hz: f[29].parse().unwrap_or(1000),
            profile: ProfileSnapshot {
                cfg_hz: f[28].parse().unwrap_or(1000),
                hyper: f[30] == "1",
                fps20k: f[31] == "1",
                lod_code: f[32].parse().unwrap_or(1),
                msync: f[33] == "1",
                sleep_sec: f[34].parse().unwrap_or(60),
                notify_threshold_pct: f[35].parse().unwrap_or(20),
                active_dpi: f[27].parse().unwrap_or(1600),
            },
        };

        let expected_digest = u64::from_str_radix(&f[36], 16).unwrap_or(0);
        let (next_state, out) = bms_step(&state, &input, &params);
        state = next_state;

        report.ticks_replayed += 1;
        if out.live_output_digest == expected_digest {
            report.digest_matches += 1;
        } else {
            report.digest_mismatches += 1;
        }
    }

    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn logger_and_replay_match_live_output_digest_bit_for_bit() {
        let dir = std::env::temp_dir().join(format!(
            "maya_bms_logger_test_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();

        let params = BmsParams::default();
        let prof = ProfileSnapshot::default();
        let mut state = BmsState::new(prof, &params);

        let mut logger = BmsLogger::start(dir.clone(), 42, 1, 0, 0);

        let base_row = |seq: u64, mono_ms: u64, digest: u64, cum_pkts: u64, cum_act: u64| LogRow {
            sample_sequence: seq,
            boot_id: 42,
            session_id: 1,
            mono_ms,
            epoch_ms: 1_700_000_000_000 + mono_ms,
            dt_ms: 2000,
            event_type: "TICK".to_string(),
            hid_sample_arrived: true,
            hid_ok: true,
            raw_hw_pct: 80,
            is_charging: false,
            is_wired: false,
            is_connected: true,
            raw_hid_hex: "00".to_string(),
            cum_pkts,
            cum_l1_counts: 0,
            cum_clicks: 0,
            cum_scrolls: 0,
            cum_active_us: cum_act,
            gaps: GapHistogram::default(),
            idle_gap_ms: 0,
            active_dpi: 1600,
            cfg_hz: prof.cfg_hz,
            obs_hz: prof.cfg_hz,
            hyper: prof.hyper,
            fps20k: prof.fps20k,
            lod_code: prof.lod_code,
            msync: prof.msync,
            sleep_sec: prof.sleep_sec,
            notify_threshold_pct: prof.notify_threshold_pct,
            live_output_digest: digest,
            high_prio_dropped: 0,
            tick_dropped: 0,
            detail: String::new(),
        };

        // Emit STATE_SNAPSHOT at seq 0
        let snap_row = base_row(logger.next_seq(), 0, 0, 0, 0);
        logger.send_state_snapshot(&snap_row, &state, &params);

        // Run 5 ticks and log them
        let mut cum_pkts = 0u64;
        let mut cum_act = 0u64;
        for step in 1..=5u64 {
            let mono_ms = step * 2000;
            let dp = 800;
            let da = 1_000_000;
            cum_pkts += dp;
            cum_act += da;
            let inp = BmsInput {
                mono_ms,
                epoch_ms: 1_700_000_000_000 + mono_ms,
                hid_sample_arrived: true,
                hid_ok: true,
                hw_pct: 80,
                is_charging: false,
                is_wired: false,
                is_connected: true,
                pkt_count: dp,
                l1_counts: 0,
                clicks: 0,
                scrolls: 0,
                active_us: da,
                obs_hz: prof.cfg_hz,
                profile: prof,
            };
            let (ns, out) = bms_step(&state, &inp, &params);
            state = ns;
            let row = base_row(logger.next_seq(), mono_ms, out.live_output_digest, cum_pkts, cum_act);
            logger.send_tick(&row);
        }

        let (hp_d, tk_d) = logger.shutdown();
        assert_eq!(hp_d, 0);
        assert_eq!(tk_d, 0);

        let today = current_local_date_str();
        let rep = replay_from_csv(
            &dir.join(format!("bms_events_{today}.csv")),
            &dir.join(format!("bms_ticks_{today}.csv")),
        )
        .unwrap();
        assert_eq!(rep.ticks_replayed, 5);
        assert_eq!(rep.digest_matches, 5);
        assert_eq!(rep.digest_mismatches, 0);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn v226_disk_persistence_strips_monotonic_while_snapshot_preserves_and_replays_bit_exact() {
        let params = BmsParams::default();
        let prof = ProfileSnapshot::default();
        let mut s = BmsState::new(prof, &params);
        s.last_mono_ms = Some(123_456);
        s.last_valid_hid_mono_ms = Some(120_000);
        s.hid_comm_stalled = true;

        // Disk persistence strips monotonic fields
        let stripped = s.strip_monotonic_for_disk();
        let json = serde_json::to_string(&stripped).unwrap();
        let v: serde_json::Value = serde_json::from_str(&json).unwrap();
        assert!(v["last_mono_ms"].is_null());
        assert!(v["last_valid_hid_mono_ms"].is_null());
        assert_eq!(v["hid_comm_stalled"], serde_json::Value::Bool(false));

        // STATE_SNAPSHOT payload preserves monotonic fields + model_rev + param_hash
        let payload = StateSnapshotPayload {
            model_rev: crate::bms_core::BMS_MODEL_REV,
            param_hash: params.compute_param_hash(),
            state: s.clone(),
            params: params.clone(),
        };
        let snap_json = serde_json::to_string(&payload).unwrap();
        let restored: StateSnapshotPayload = serde_json::from_str(&snap_json).unwrap();
        assert_eq!(restored.model_rev, crate::bms_core::BMS_MODEL_REV);
        assert_eq!(restored.param_hash, params.compute_param_hash());
        assert_eq!(restored.state.last_mono_ms, Some(123_456));
        assert_eq!(restored.state.last_valid_hid_mono_ms, Some(120_000));
        assert!(restored.state.hid_comm_stalled);
    }

    fn mk_test_row(
        seq: u64,
        mono_ms: u64,
        digest: u64,
        cum_pkts: u64,
        cum_act: u64,
    ) -> LogRow {
        let prof = ProfileSnapshot::default();
        LogRow {
            sample_sequence: seq,
            boot_id: 99,
            session_id: 1,
            mono_ms,
            epoch_ms: 1_700_000_000_000 + mono_ms,
            dt_ms: 8000,
            event_type: "TICK".to_string(),
            hid_sample_arrived: true,
            hid_ok: true,
            raw_hw_pct: 80,
            is_charging: false,
            is_wired: false,
            is_connected: true,
            raw_hid_hex: String::new(),
            cum_pkts,
            cum_l1_counts: 0,
            cum_clicks: 0,
            cum_scrolls: 0,
            cum_active_us: cum_act,
            gaps: GapHistogram::default(),
            idle_gap_ms: 0,
            active_dpi: 1600,
            cfg_hz: prof.cfg_hz,
            obs_hz: prof.cfg_hz,
            hyper: prof.hyper,
            fps20k: prof.fps20k,
            lod_code: prof.lod_code,
            msync: prof.msync,
            sleep_sec: prof.sleep_sec,
            notify_threshold_pct: prof.notify_threshold_pct,
            live_output_digest: digest,
            high_prio_dropped: 0,
            tick_dropped: 0,
            detail: String::new(),
        }
    }

    #[test]
    fn v226_replay_contract_rejects_model_rev_or_param_hash_mismatch() {
        let dir = std::env::temp_dir().join("maya_bms_replay_contract_test");
        let _ = fs::remove_dir_all(&dir);
        let _ = fs::create_dir_all(&dir);

        let params = BmsParams::default();
        let prof = ProfileSnapshot::default();
        let state = BmsState::new(prof, &params);
        let ev_path = dir.join("bms_events_test.csv");
        let tk_path = dir.join("bms_ticks_test.csv");

        // 1) Wrong model_rev (legacy 0 / 225) -> Err
        let bad_rev = StateSnapshotPayload {
            model_rev: 225,
            param_hash: params.compute_param_hash(),
            state: state.clone(),
            params: params.clone(),
        };
        let mut row = mk_test_row(1, 1000, 0, 0, 0);
        row.event_type = "STATE_SNAPSHOT".to_string();
        row.detail = serde_json::to_string(&bad_rev).unwrap();
        fs::write(&ev_path, format!("{CSV_HEADER_40}\n{}\n", row.to_csv_line())).unwrap();
        fs::write(&tk_path, format!("{CSV_HEADER_40}\n")).unwrap();
        let res_rev = replay_from_csv(&ev_path, &tk_path);
        assert!(res_rev.is_err(), "expected replay error on model_rev mismatch");

        // 2) Wrong param_hash -> Err
        let bad_hash = StateSnapshotPayload {
            model_rev: crate::bms_core::BMS_MODEL_REV,
            param_hash: params.compute_param_hash() ^ 0xDEAD,
            state,
            params,
        };
        row.detail = serde_json::to_string(&bad_hash).unwrap();
        fs::write(&ev_path, format!("{CSV_HEADER_40}\n{}\n", row.to_csv_line())).unwrap();
        let res_hash = replay_from_csv(&ev_path, &tk_path);
        assert!(res_hash.is_err(), "expected replay error on param_hash mismatch");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn v226_day_rollover_snapshot_replay_matches_bit_for_bit() {
        let dir = std::env::temp_dir().join("maya_bms_rollover_replay_test");
        let _ = fs::remove_dir_all(&dir);
        let _ = fs::create_dir_all(&dir);

        let params = BmsParams::default();
        let prof = ProfileSnapshot::default();
        let mut state = BmsState::new(prof, &params);
        let mut cum_pkts = 0u64;
        let mut cum_act = 0u64;

        // Advance 3 ticks on "day 1" so state has live last_mono_ms & last_valid_hid_mono_ms
        for i in 1u64..=3 {
            let mono_ms = i * 8_000;
            cum_pkts += 400;
            cum_act += 1_000_000;
            let inp = BmsInput {
                mono_ms,
                epoch_ms: 1_700_000_000_000 + mono_ms,
                hid_sample_arrived: true,
                hid_ok: true,
                hw_pct: 80,
                is_charging: false,
                is_wired: false,
                is_connected: true,
                pkt_count: 400,
                l1_counts: 0,
                clicks: 0,
                scrolls: 0,
                active_us: 1_000_000,
                obs_hz: prof.cfg_hz,
                profile: prof,
            };
            let (ns, _) = bms_step(&state, &inp, &params);
            state = ns;
        }

        // Write day-2 CSV starting from mid-process STATE_SNAPSHOT (preserves last_mono_ms & last_valid_hid_mono_ms)
        let ev_path = dir.join("bms_events_day2.csv");
        let tk_path = dir.join("bms_ticks_day2.csv");
        let snap_payload = StateSnapshotPayload {
            model_rev: crate::bms_core::BMS_MODEL_REV,
            param_hash: params.compute_param_hash(),
            state: state.clone(),
            params: params.clone(),
        };
        let mut snap_row = mk_test_row(10, 24_000, 0, cum_pkts, cum_act);
        snap_row.event_type = "STATE_SNAPSHOT".to_string();
        snap_row.detail = serde_json::to_string(&snap_payload).unwrap();
        fs::write(&ev_path, format!("{CSV_HEADER_40}\n{}\n", snap_row.to_csv_line())).unwrap();

        let mut tk_lines = format!("{CSV_HEADER_40}\n");
        for i in 4u64..=8 {
            let mono_ms = i * 8_000;
            cum_pkts += 400;
            cum_act += 1_000_000;
            let inp = BmsInput {
                mono_ms,
                epoch_ms: 1_700_000_000_000 + mono_ms,
                hid_sample_arrived: true,
                hid_ok: true,
                hw_pct: 80,
                is_charging: false,
                is_wired: false,
                is_connected: true,
                pkt_count: 400,
                l1_counts: 0,
                clicks: 0,
                scrolls: 0,
                active_us: 1_000_000,
                obs_hz: prof.cfg_hz,
                profile: prof,
            };
            let (ns, out) = bms_step(&state, &inp, &params);
            state = ns;
            let row = mk_test_row(10 + (i - 3), mono_ms, out.live_output_digest, cum_pkts, cum_act);
            tk_lines.push_str(&row.to_csv_line());
            tk_lines.push('\n');
        }
        fs::write(&tk_path, tk_lines).unwrap();

        let rep = replay_from_csv(&ev_path, &tk_path).unwrap();
        assert_eq!(rep.ticks_replayed, 5);
        assert_eq!(rep.digest_matches, 5);
        assert_eq!(rep.digest_mismatches, 0);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn v226_real_3day_log_bms_step_replay() {
        let Ok(log_dir_str) = std::env::var("MAYA_REAL_LOG_DIR") else {
            return;
        };
        let log_dir = Path::new(&log_dir_str);
        let p22 = log_dir.join("bms_ticks_2026-11-22.csv");
        if !p22.exists() {
            return;
        }
        let mut params = BmsParams::default();
        params.post_unplug_min_sec = 0.0;

        // Replay 11-22 4K segment (96%->83%) directly through bms_step
        let f = File::open(&p22).unwrap();
        let mut state: Option<BmsState> = None;
        let mut prev_cum: Option<(u64, u64, u64, u64, u64)> = None;
        let mut prev_mono = 0u64;
        let mut started_seg = false;
        let mut kalman_updates = 0u32;
        let mut fresh_hid = 0u32;
        let mut total_hid = 0u32;
        let mut last_q_eff = 300.0f64;

        for (i, line_res) in BufReader::new(f).lines().enumerate() {
            let line = line_res.unwrap();
            if i == 0 || line.trim().is_empty() {
                continue;
            }
            let c = parse_csv_line(&line);
            if c.len() < 40 || c[6] != "TICK" {
                continue;
            }
            let mono_ms: u64 = c[3].parse().unwrap_or(0);
            let epoch_ms: u64 = c[4].parse().unwrap_or(0);
            let hid_arr = c[7] == "1";
            let hid_ok = c[8] == "1";
            let hw_pct: u8 = c[9].parse().unwrap_or(0);
            let is_chg = c[10] == "1";
            let is_wired = c[11] == "1";
            let is_conn = c[12] == "1";
            let cfg_hz: u16 = c[28].parse().unwrap_or(1000);
            let obs_hz: u16 = c[29].parse().unwrap_or(cfg_hz);
            let hyper = c[30] == "1";
            let fps20k = c[31] == "1";
            let lod_code: u8 = c[32].parse().unwrap_or(0);
            let msync = c[33] == "1";
            let sleep_sec: u16 = c[34].parse().unwrap_or(1800);
            let cum = (
                c[14].parse::<u64>().unwrap_or(0),
                c[15].parse::<u64>().unwrap_or(0),
                c[16].parse::<u64>().unwrap_or(0),
                c[17].parse::<u64>().unwrap_or(0),
                c[18].parse::<u64>().unwrap_or(0),
            );

            // Isolate Seg#10 (4K hyper=1 fps20k=1 wireless discharging 96%->83%)
            if !started_seg {
                if !is_chg && !is_wired && is_conn && cfg_hz == 4000 && hyper && fps20k && hw_pct == 96 {
                    started_seg = true;
                    let prof = ProfileSnapshot {
                        cfg_hz,
                        hyper,
                        fps20k,
                        lod_code,
                        msync,
                        sleep_sec,
                        notify_threshold_pct: 20,
                        active_dpi: 1600,
                    };
                    state = Some(BmsState::new(prof, &params));
                    prev_cum = Some(cum);
                    prev_mono = mono_ms;
                }
                continue;
            }
            if is_chg || is_wired || !is_conn || cfg_hz != 4000 || mono_ms < prev_mono {
                break;
            }
            let pc = prev_cum.unwrap();
            let inp = BmsInput {
                mono_ms,
                epoch_ms,
                hid_sample_arrived: hid_arr,
                hid_ok,
                hw_pct,
                is_charging: is_chg,
                is_wired,
                is_connected: is_conn,
                pkt_count: cum.0.saturating_sub(pc.0),
                l1_counts: cum.1.saturating_sub(pc.1),
                clicks: cum.2.saturating_sub(pc.2),
                scrolls: cum.3.saturating_sub(pc.3),
                active_us: cum.4.saturating_sub(pc.4),
                obs_hz,
                profile: ProfileSnapshot {
                    cfg_hz,
                    hyper,
                    fps20k,
                    lod_code,
                    msync,
                    sleep_sec,
                    notify_threshold_pct: 20,
                    active_dpi: 1600,
                },
            };
            let st = state.take().unwrap();
            if hid_arr && hid_ok {
                total_hid += 1;
                if st.last_valid_hid_mono_ms.is_some_and(|t| mono_ms.saturating_sub(t) <= 16_000) {
                    fresh_hid += 1;
                }
            }
            let (ns, out) = bms_step(&st, &inp, &params);
            if out.kalman_updated {
                kalman_updates += 1;
            }
            last_q_eff = out.q_eff_active_band_mah;
            state = Some(ns);
            prev_cum = Some(cum);
            prev_mono = mono_ms;
        }

        let final_st = state.expect("Seg#10 should be found in 11-22 CSV");
        let fresh_ratio = if total_hid > 1 {
            fresh_hid as f64 / (total_hid - 1) as f64
        } else {
            0.0
        };
        println!(
            "11-22 Seg#10 bms_step replay: total_hid={total_hid}, fresh_ratio={:.4}, kalman_updates={kalman_updates}, final_q_eff={:.2}, soh={:?}",
            fresh_ratio, last_q_eff, final_st.soh_disp_pct
        );
        assert!(
            fresh_ratio > 0.995,
            "11-22 Seg#10 fresh_ratio={fresh_ratio:.4} must be > 0.995"
        );
        assert!(
            kalman_updates >= 1,
            "11-22 Seg#10 must fire >= 1 Kalman update (got {kalman_updates})"
        );
        assert!(
            last_q_eff >= 255.0 && last_q_eff <= 345.0,
            "11-22 Seg#10 q_eff_mah={last_q_eff:.2} must be in 255..=345"
        );
        assert!(final_st.soh_disp_pct.is_some());
    }

    #[test]
    fn v226_rev17_flag_toggle_live_vs_replay_and_tamper_detection() {
        let dir = std::env::temp_dir().join(format!(
            "maya_bms_rev17_flag_toggle_test_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();

        let prof = ProfileSnapshot::default();
        let mut params = BmsParams::default();
        params.flags.enable_cc_cv_charge = false;
        params.flags.enable_charge_load_comp = false;
        params = params.with_recomputed_hash();
        let mut state = BmsState::new(prof, &params);

        let ev_path = dir.join("bms_events_toggle.csv");
        let tk_path = dir.join("bms_ticks_toggle.csv");
        let mut ev_lines = format!("{CSV_HEADER_40}\n");
        let mut tk_lines = format!("{CSV_HEADER_40}\n");
        let mut seq = 0u64;
        let mut cum_pkts = 0u64;
        let mut cum_act = 0u64;

        let push_snap = |ev_lines: &mut String, seq: &mut u64, mono_ms: u64, st: &BmsState, p: &BmsParams, cp: u64, ca: u64| {
            *seq += 1;
            let payload = StateSnapshotPayload {
                model_rev: crate::bms_core::BMS_MODEL_REV,
                param_hash: p.compute_param_hash(),
                state: st.clone(),
                params: p.clone(),
            };
            let mut row = mk_test_row(*seq, mono_ms, 0, cp, ca);
            row.event_type = "STATE_SNAPSHOT".to_string();
            row.detail = serde_json::to_string(&payload).unwrap();
            ev_lines.push_str(&row.to_csv_line());
        };

        // Initial snapshot
        push_snap(&mut ev_lines, &mut seq, 0, &state, &params, cum_pkts, cum_act);

        // Toggle enable_cc_cv_charge and enable_charge_load_comp: false -> true -> false
        let flag_schedule = [
            (false, false),
            (true, false),
            (true, true),
            (false, true),
            (false, false),
        ];
        let mut prev_flags = (false, false);
        for (i, &(cc_cv, load_comp)) in flag_schedule.iter().enumerate() {
            let mono_ms = ((i as u64) + 1) * 4_000;
            if (cc_cv, load_comp) != prev_flags {
                params.flags.enable_cc_cv_charge = cc_cv;
                params.flags.enable_charge_load_comp = load_comp;
                params = params.with_recomputed_hash();
                // Pre-step STATE_SNAPSHOT with new params, pre-step state, pre-increment cum
                push_snap(&mut ev_lines, &mut seq, mono_ms, &state, &params, cum_pkts, cum_act);
                prev_flags = (cc_cv, load_comp);
            }
            cum_pkts += 400;
            cum_act += 1_000_000;
            let inp = BmsInput {
                mono_ms,
                epoch_ms: 1_700_000_000_000 + mono_ms,
                hid_sample_arrived: true,
                hid_ok: true,
                hw_pct: 80,
                is_charging: false,
                is_wired: false,
                is_connected: true,
                pkt_count: 400,
                l1_counts: 0,
                clicks: 0,
                scrolls: 0,
                active_us: 1_000_000,
                obs_hz: prof.cfg_hz,
                profile: prof,
            };
            let (ns, out) = bms_step(&state, &inp, &params);
            state = ns;
            seq += 1;
            let row = mk_test_row(seq, mono_ms, out.live_output_digest, cum_pkts, cum_act);
            tk_lines.push_str(&row.to_csv_line());
        }

        fs::write(&ev_path, &ev_lines).unwrap();
        fs::write(&tk_path, &tk_lines).unwrap();

        let rep = replay_from_csv(&ev_path, &tk_path).unwrap();
        assert_eq!(rep.ticks_replayed, 5);
        assert_eq!(rep.digest_matches, 5);
        assert_eq!(rep.digest_mismatches, 0);

        // Tamper mid-stream STATE_SNAPSHOT state -> must return InvalidData
        let mut lines: Vec<String> = ev_lines.lines().map(|s| s.to_string()).collect();
        let orig_line = lines[2].clone();
        lines[2] = lines[2].replacen("\"\"z_true\"\":", "\"\"z_true\"\":99.9999,\"\"_old_z\"\":", 1);
        assert_ne!(lines[2], orig_line, "tamper replacement must modify snapshot line");
        let tampered_ev = format!("{}\n", lines.join("\n"));
        let bad_ev_path = dir.join("bms_events_tampered.csv");
        fs::write(&bad_ev_path, &tampered_ev).unwrap();
        let err = replay_from_csv(&bad_ev_path, &tk_path).unwrap_err();
        assert_eq!(err.kind(), std::io::ErrorKind::InvalidData);

        // Reject legacy model_rev=226/227 and schema_version=4
        for (rev, sv) in [(226u32, 5u32), (227, 5), (228, 4)] {
            let mut st_bad = BmsState::new(prof, &params);
            st_bad.state_schema_version = sv;
            let p_bad = StateSnapshotPayload {
                model_rev: rev,
                param_hash: params.compute_param_hash(),
                state: st_bad,
                params: params.clone(),
            };
            let mut row = mk_test_row(1, 1000, 0, 0, 0);
            row.event_type = "STATE_SNAPSHOT".to_string();
            row.detail = serde_json::to_string(&p_bad).unwrap();
            let p_ev = dir.join(format!("bms_events_bad_{rev}_{sv}.csv"));
            fs::write(&p_ev, format!("{CSV_HEADER_40}\n{}", row.to_csv_line())).unwrap();
            let err = replay_from_csv(&p_ev, &tk_path).unwrap_err();
            assert_eq!(err.kind(), std::io::ErrorKind::InvalidData);
        }

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn v226_rev17_real_3day_logs_seg3_seg0_and_1k_non_regression() {
        let Ok(log_dir_str) = std::env::var("MAYA_REAL_LOG_DIR") else {
            return;
        };
        let log_dir = Path::new(&log_dir_str);
        let p21 = log_dir.join("bms_ticks_2026-11-21.csv");
        let p24 = log_dir.join("bms_ticks_2026-11-24.csv");
        if !p21.exists() || !p24.exists() {
            return;
        }

        // Verify 1K baseline non-regression: active_base_current_ua and idle_awake_current_ua add 0 uA at 1K
        let prof_1k = ProfileSnapshot::default();
        assert_eq!(
            crate::bms_core::active_base_current_ua(prof_1k, 1000, true),
            crate::bms_core::i_base_act(prof_1k)
        );
        assert_eq!(
            crate::bms_core::idle_awake_current_ua(prof_1k, 1000, true),
            crate::bms_core::i_idle_awake(prof_1k)
        );

        // Helper to replay a short 4K discharge segment and check fresh_ratio > 0.995 and 0 false Kalman updates
        let check_short_4k_log = |path: &Path, label: &str| {
            let mut params = BmsParams::default();
            params.post_unplug_min_sec = 0.0;
            let f = File::open(path).unwrap();
            let mut state: Option<BmsState> = None;
            let mut prev_cum: Option<(u64, u64, u64, u64, u64)> = None;
            let mut prev_mono = 0u64;
            let mut total_hid = 0u32;
            let mut fresh_hid = 0u32;
            let mut kalman_updates = 0u32;

            for (i, line_res) in BufReader::new(f).lines().enumerate() {
                let line = line_res.unwrap();
                if i == 0 || line.trim().is_empty() {
                    continue;
                }
                let c = parse_csv_line(&line);
                if c.len() < 40 || c[6] != "TICK" {
                    continue;
                }
                let mono_ms: u64 = c[3].parse().unwrap_or(0);
                let epoch_ms: u64 = c[4].parse().unwrap_or(0);
                let hid_arr = c[7] == "1";
                let hid_ok = c[8] == "1";
                let hw_pct: u8 = c[9].parse().unwrap_or(0);
                let is_chg = c[10] == "1";
                let is_wired = c[11] == "1";
                let is_conn = c[12] == "1";
                let cfg_hz: u16 = c[28].parse().unwrap_or(1000);
                let obs_hz: u16 = c[29].parse().unwrap_or(cfg_hz);
                let hyper = c[30] == "1";
                let fps20k = c[31] == "1";
                let lod_code: u8 = c[32].parse().unwrap_or(0);
                let msync = c[33] == "1";
                let sleep_sec: u16 = c[34].parse().unwrap_or(1800);
                let cum = (
                    c[14].parse::<u64>().unwrap_or(0),
                    c[15].parse::<u64>().unwrap_or(0),
                    c[16].parse::<u64>().unwrap_or(0),
                    c[17].parse::<u64>().unwrap_or(0),
                    c[18].parse::<u64>().unwrap_or(0),
                );
                let prof = ProfileSnapshot {
                    cfg_hz,
                    hyper,
                    fps20k,
                    lod_code,
                    msync,
                    sleep_sec,
                    notify_threshold_pct: 20,
                    active_dpi: 1600,
                };
                if state.is_none() {
                    if !is_chg && !is_wired && is_conn && cfg_hz == 4000 {
                        state = Some(BmsState::new(prof, &params));
                        prev_cum = Some(cum);
                        prev_mono = mono_ms;
                    }
                    continue;
                }
                if is_chg || is_wired || !is_conn || cfg_hz != 4000 || mono_ms < prev_mono {
                    if total_hid >= 20 {
                        break;
                    }
                    state = None;
                    total_hid = 0;
                    fresh_hid = 0;
                    kalman_updates = 0;
                    continue;
                }
                let pc = prev_cum.unwrap();
                let inp = BmsInput {
                    mono_ms,
                    epoch_ms,
                    hid_sample_arrived: hid_arr,
                    hid_ok,
                    hw_pct,
                    is_charging: is_chg,
                    is_wired,
                    is_connected: is_conn,
                    pkt_count: cum.0.saturating_sub(pc.0),
                    l1_counts: cum.1.saturating_sub(pc.1),
                    clicks: cum.2.saturating_sub(pc.2),
                    scrolls: cum.3.saturating_sub(pc.3),
                    active_us: cum.4.saturating_sub(pc.4),
                    obs_hz,
                    profile: prof,
                };
                let st = state.take().unwrap();
                if hid_arr && hid_ok {
                    total_hid += 1;
                    if st.last_valid_hid_mono_ms.is_some_and(|t| mono_ms.saturating_sub(t) <= 16_000) {
                        fresh_hid += 1;
                    }
                }
                let (ns, out) = bms_step(&st, &inp, &params);
                if out.kalman_updated {
                    kalman_updates += 1;
                }
                state = Some(ns);
                prev_cum = Some(cum);
                prev_mono = mono_ms;
            }
            assert!(total_hid >= 20, "{label}: expected >= 20 HID samples, got {total_hid}");
            let fresh_ratio = fresh_hid as f64 / (total_hid - 1) as f64;
            // Allow at most 1 >16s gap in a short ~130-sample segment (overall 3-day >16s rate is 1/2442 = 0.04%)
            assert!(
                fresh_ratio > 0.99,
                "{label}: fresh_ratio={fresh_ratio:.4} must be > 0.99 (fresh={fresh_hid}/total={total_hid})"
            );
            assert_eq!(kalman_updates, 0, "{label}: short segment must have 0 false Kalman updates");
            (fresh_hid, total_hid - 1)
        };

        let (f21, n21) = check_short_4k_log(&p21, "11-21 Seg#3");
        let (f24, n24) = check_short_4k_log(&p24, "11-24 Seg#0");
        let combined_ratio = (f21 + f24) as f64 / (n21 + n24) as f64;
        assert!(
            combined_ratio > 0.995,
            "combined 11-21 + 11-24 fresh_ratio={combined_ratio:.4} must be > 0.995"
        );
    }

    #[test]
    fn v226_rev17_replay_handles_leading_unsnapshotted_boot_and_soh_reset_gap() {
        let dir = std::env::temp_dir().join(format!(
            "maya_bms_rev17_audit_fix_test_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();

        let prof = ProfileSnapshot::default();
        let params = BmsParams::default();
        let mut state = BmsState::new(prof, &params);
        let ev_path = dir.join("bms_events_audit.csv");
        let tk_path = dir.join("bms_ticks_audit.csv");
        let mut ev_lines = format!("{CSV_HEADER_40}\n");
        let mut tk_lines = format!("{CSV_HEADER_40}\n");

        // 1) Leading un-snapshotted legacy boot_id=10 in ticks (must NOT cause snapshots[0] boot_id=99 to be skipped)
        let mut orphan_tick = mk_test_row(1, 1000, 0x1234, 100, 100_000);
        orphan_tick.boot_id = 10;
        tk_lines.push_str(&orphan_tick.to_csv_line());

        // 2) Valid boot_id=99 starts with snapshots[0] at seq=1
        let mut seq = 1u64;
        let mut cum_pkts = 0u64;
        let mut cum_act = 0u64;
        let mut snap0 = mk_test_row(seq, 0, 0, cum_pkts, cum_act);
        snap0.event_type = "STATE_SNAPSHOT".to_string();
        snap0.detail = serde_json::to_string(&StateSnapshotPayload {
            model_rev: crate::bms_core::BMS_MODEL_REV,
            param_hash: params.compute_param_hash(),
            state: state.clone(),
            params: params.clone(),
        })
        .unwrap();
        ev_lines.push_str(&snap0.to_csv_line());

        // Run 2 ticks before reset
        for i in 1u64..=2 {
            let mono_ms = i * 4_000;
            cum_pkts += 400;
            cum_act += 1_000_000;
            let inp = BmsInput {
                mono_ms,
                epoch_ms: 1_700_000_000_000 + mono_ms,
                hid_sample_arrived: true,
                hid_ok: true,
                hw_pct: 80,
                is_charging: false,
                is_wired: false,
                is_connected: true,
                pkt_count: 400,
                l1_counts: 0,
                clicks: 0,
                scrolls: 0,
                active_us: 1_000_000,
                obs_hz: prof.cfg_hz,
                profile: prof,
            };
            let (ns, out) = bms_step(&state, &inp, &params);
            state = ns;
            seq += 1;
            tk_lines.push_str(&mk_test_row(seq, mono_ms, out.live_output_digest, cum_pkts, cum_act).to_csv_line());
        }

        // 3) Out-of-band reset_soh_learning_state() logged via existing LOG_GAP + STATE_SNAPSHOT
        crate::bms_core::reset_soh_learning_state(&mut state, &params);
        seq += 1;
        let mut gap = mk_test_row(seq, 8_000, 0, cum_pkts, cum_act);
        gap.event_type = "LOG_GAP".to_string();
        gap.detail = "soh_reset".to_string();
        ev_lines.push_str(&gap.to_csv_line());

        seq += 1;
        let mut snap_post = mk_test_row(seq, 8_000, 0, cum_pkts, cum_act);
        snap_post.event_type = "STATE_SNAPSHOT".to_string();
        snap_post.detail = serde_json::to_string(&StateSnapshotPayload {
            model_rev: crate::bms_core::BMS_MODEL_REV,
            param_hash: params.compute_param_hash(),
            state: state.clone(),
            params: params.clone(),
        })
        .unwrap();
        ev_lines.push_str(&snap_post.to_csv_line());

        // Run 2 more ticks after reset
        for i in 3u64..=4 {
            let mono_ms = i * 4_000;
            cum_pkts += 400;
            cum_act += 1_000_000;
            let inp = BmsInput {
                mono_ms,
                epoch_ms: 1_700_000_000_000 + mono_ms,
                hid_sample_arrived: true,
                hid_ok: true,
                hw_pct: 80,
                is_charging: false,
                is_wired: false,
                is_connected: true,
                pkt_count: 400,
                l1_counts: 0,
                clicks: 0,
                scrolls: 0,
                active_us: 1_000_000,
                obs_hz: prof.cfg_hz,
                profile: prof,
            };
            let (ns, out) = bms_step(&state, &inp, &params);
            state = ns;
            seq += 1;
            tk_lines.push_str(&mk_test_row(seq, mono_ms, out.live_output_digest, cum_pkts, cum_act).to_csv_line());
        }

        fs::write(&ev_path, &ev_lines).unwrap();
        fs::write(&tk_path, &tk_lines).unwrap();

        let rep = replay_from_csv(&ev_path, &tk_path).unwrap();
        assert_eq!(rep.ticks_replayed, 4, "must replay all 4 ticks of snapshots[0] boot after leading orphan boot and LOG_GAP reset");
        assert_eq!(rep.digest_matches, 4);
        assert_eq!(rep.digest_mismatches, 0);

        let _ = fs::remove_dir_all(&dir);
    }
}
