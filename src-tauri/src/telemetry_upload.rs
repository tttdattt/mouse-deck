//! Anonymous, privacy-first battery telemetry uploader (`telemetryOptIn`, default ON).
//!
//! When enabled in Settings, periodically uploads ONLY aggregate battery/BMS metrics
//! (device kind, polling rate, learned capacity mAh, average current mA, remaining hours,
//! BMS confidence, and firmware version) to `mouse-deck-telemetry.dr3ko.workers.dev` to
//! improve community hardware specs.
//!
//! NEVER collects or transmits: PC name, username, IP address, hardware serial number,
//! keystrokes, button macros, or cursor coordinates.

use serde::Serialize;
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::models::MouseTelemetry;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub const TELEMETRY_ENDPOINT: &str =
    "https://mouse-deck-telemetry.dr3ko.workers.dev/api/telemetry";
pub const HEARTBEAT_ENDPOINT: &str =
    "https://mouse-deck-telemetry.dr3ko.workers.dev/api/heartbeat";

/// Minimum interval between uploads (6 hours).
const MIN_UPLOAD_INTERVAL_SECS: u64 = 6 * 3600;
/// Wait at least 5 minutes after app start before first upload so BMS settles.
const STARTUP_WARMUP_SECS: u64 = 300;

static FIRST_SEEN_EPOCH: AtomicU64 = AtomicU64::new(0);
static LAST_UPLOAD_EPOCH: AtomicU64 = AtomicU64::new(0);
static HID_ERROR_COUNT: AtomicU64 = AtomicU64::new(0);
static SENSOR_RUN_TICKS: AtomicU64 = AtomicU64::new(0);
static SENSOR_TOTAL_TICKS: AtomicU64 = AtomicU64::new(0);
static OS_MAJOR_CACHE: OnceLock<String> = OnceLock::new();

pub fn record_hid_error() {
    HID_ERROR_COUNT.fetch_add(1, Ordering::Relaxed);
}

pub fn record_sensor_tick(is_active: bool) {
    SENSOR_TOTAL_TICKS.fetch_add(1, Ordering::Relaxed);
    if is_active {
        SENSOR_RUN_TICKS.fetch_add(1, Ordering::Relaxed);
    }
}

fn current_active_ratio() -> Option<f64> {
    let total = SENSOR_TOTAL_TICKS.load(Ordering::Relaxed);
    if total < 10 {
        return None;
    }
    let run = SENSOR_RUN_TICKS.load(Ordering::Relaxed).min(total);
    let ratio = (run as f64 / total as f64).clamp(0.0, 1.0);
    Some((ratio * 1000.0).round() / 1000.0)
}

pub fn detect_os_major() -> &'static str {
    OS_MAJOR_CACHE
        .get_or_init(|| {
            #[cfg(windows)]
            {
                let mut cmd = Command::new("reg.exe");
                cmd.args([
                    "query",
                    r"HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion",
                    "/v",
                    "CurrentBuildNumber",
                ]);
                cmd.creation_flags(CREATE_NO_WINDOW);
                if let Ok(out) = cmd.output() {
                    if out.status.success() {
                        let text = String::from_utf8_lossy(&out.stdout);
                        if let Some(build) = text
                            .split_whitespace()
                            .rev()
                            .find_map(|tok| tok.parse::<u32>().ok())
                        {
                            return if build >= 22000 {
                                "Win11".to_string()
                            } else if build >= 10240 {
                                "Win10".to_string()
                            } else {
                                "Windows".to_string()
                            };
                        }
                    }
                }
                "Windows".to_string()
            }
            #[cfg(not(windows))]
            {
                "Windows".to_string()
            }
        })
        .as_str()
}

pub struct TelemetryContext<'a> {
    pub anon_id: &'a str,
    pub previous_anon_id: Option<&'a str>,
    pub polling_hz: u16,
    pub performance_mode: &'a str,
    pub language: &'a str,
    pub mouse_fw_version: &'a str,
    pub overlay_enabled: bool,
    pub taskbar_enabled: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnonymousBatterySample {
    pub schema_version: u32,
    pub anon_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub previous_anon_id: Option<String>,
    pub app_version: String,
    pub device_kind: String,
    pub connection_mode: String,
    pub polling_hz: u16,
    pub battery_percent: u8,
    pub is_charging: bool,
    pub estimated_capacity_mah: Option<f64>,
    pub current_draw_ma: Option<f64>,
    pub remaining_hours: Option<f64>,
    pub bms_confidence: Option<String>,
    pub mouse_fw_version: String,
    pub performance_mode: String,
    pub language: String,
    pub os_major: String,
    pub overlay_enabled: bool,
    pub taskbar_enabled: bool,
    pub hid_errors: u64,
    pub battery_health_pct: Option<f64>,
    pub active_ratio: Option<f64>,
}

fn now_epoch_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Build an anonymous sample from live telemetry (strips all identifying fields).
pub fn build_anonymous_sample(
    tel: &MouseTelemetry,
    ctx: &TelemetryContext<'_>,
) -> Option<AnonymousBatterySample> {
    if !tel.dongle_connected
        && !tel.wired_connected
        && tel.connection_mode != crate::hid_protocol::ConnectionMode::Bluetooth
    {
        return None;
    }
    let device_kind = tel
        .device_kind
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())?
        .to_string();
    let connection_mode = match tel.connection_mode {
        crate::hid_protocol::ConnectionMode::Wired => "Wired",
        crate::hid_protocol::ConnectionMode::Wireless24G => "2.4GHz",
        crate::hid_protocol::ConnectionMode::Bluetooth => "Bluetooth",
    }
    .to_string();

    let anon_trimmed = ctx.anon_id.trim().to_string();
    if anon_trimmed.len() < 6 {
        return None;
    }

    Some(AnonymousBatterySample {
        schema_version: 1,
        anon_id: anon_trimmed.clone(),
        previous_anon_id: ctx
            .previous_anon_id
            .map(|s| s.trim().to_string())
            .filter(|s| s.len() >= 6 && s != &anon_trimmed),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        device_kind,
        connection_mode,
        polling_hz: ctx.polling_hz,
        battery_percent: tel.battery_percent,
        is_charging: tel.is_charging,
        estimated_capacity_mah: tel.estimated_capacity_mah,
        current_draw_ma: tel.current_draw_ma,
        remaining_hours: tel.remaining_hours,
        bms_confidence: tel.bms_confidence.clone(),
        mouse_fw_version: ctx.mouse_fw_version.to_string(),
        performance_mode: match ctx.performance_mode {
            "20k" => "20k",
            "hyper" => "hyper",
            _ => "standard",
        }
        .to_string(),
        language: if ctx.language == "ja" { "ja" } else { "en" }.to_string(),
        os_major: detect_os_major().to_string(),
        overlay_enabled: ctx.overlay_enabled,
        taskbar_enabled: ctx.taskbar_enabled,
        hid_errors: HID_ERROR_COUNT.load(Ordering::Relaxed),
        battery_health_pct: None,
        active_ratio: current_active_ratio(),
    })
}

fn post_json_async(
    endpoint: &'static str,
    body: String,
    timeout_secs: &'static str,
    on_success: Option<Box<dyn FnOnce() + Send + 'static>>,
    reset_epoch_on_fail: Option<u64>,
) {
    std::thread::spawn(move || {
        let mut cmd = Command::new("curl.exe");
        cmd.args([
            "-sS",
            "--max-time",
            timeout_secs,
            "-X",
            "POST",
            "-H",
            "Content-Type: application/json",
            "-H",
            "User-Agent: MOUSE-DECK",
            "-d",
            &body,
            endpoint,
        ]);
        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW);
        let ok = cmd
            .output()
            .ok()
            .filter(|out| out.status.success())
            .and_then(|out| serde_json::from_slice::<serde_json::Value>(&out.stdout).ok())
            .and_then(|v| v.get("ok").and_then(|b| b.as_bool()))
            .unwrap_or(false);
        if ok {
            if let Some(cb) = on_success {
                cb();
            }
        } else if let Some(prev_epoch) = reset_epoch_on_fail {
            LAST_UPLOAD_EPOCH.store(prev_epoch, Ordering::Relaxed);
        }
    });
}

/// Attempt a rate-limited, non-blocking anonymous upload if `opt_in` is true.
pub fn maybe_upload_telemetry(
    opt_in: bool,
    tel: &MouseTelemetry,
    ctx: &TelemetryContext<'_>,
    on_success: Option<Box<dyn FnOnce() + Send + 'static>>,
) {
    if !opt_in {
        return;
    }
    let now = now_epoch_secs();
    if now == 0 {
        return;
    }

    let first = FIRST_SEEN_EPOCH.load(Ordering::Relaxed);
    if first == 0 {
        let _ = FIRST_SEEN_EPOCH.compare_exchange(0, now, Ordering::SeqCst, Ordering::Relaxed);
        return;
    }
    if now.saturating_sub(first) < STARTUP_WARMUP_SECS {
        return;
    }

    let last = LAST_UPLOAD_EPOCH.load(Ordering::Relaxed);
    if last != 0 && now.saturating_sub(last) < MIN_UPLOAD_INTERVAL_SECS {
        return;
    }

    let Some(sample) = build_anonymous_sample(tel, ctx) else {
        return;
    };

    if LAST_UPLOAD_EPOCH
        .compare_exchange(last, now, Ordering::SeqCst, Ordering::Relaxed)
        .is_err()
    {
        return;
    }

    let Ok(body) = serde_json::to_string(&sample) else {
        LAST_UPLOAD_EPOCH.store(last, Ordering::Relaxed);
        return;
    };

    post_json_async(TELEMETRY_ENDPOINT, body, "8", on_success, Some(last));
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HeartbeatPayload {
    pub anon_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub previous_anon_id: Option<String>,
    pub status: String,
    pub app_version: String,
    pub os_major: String,
    pub language: String,
    pub overlay_enabled: bool,
    pub taskbar_enabled: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub device_kind: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct OfflineHeartbeatPayload {
    anon_id: String,
    status: &'static str,
}

/// Send a lightweight, non-blocking anonymous online check-in
/// (only when `opt_in` is true) so the user's online status and timestamp stay current.
pub fn send_startup_heartbeat(
    opt_in: bool,
    anon_id: &str,
    previous_anon_id: Option<&str>,
    language: &str,
    overlay_enabled: bool,
    taskbar_enabled: bool,
    device_kind: Option<&str>,
    on_success: Option<Box<dyn FnOnce() + Send + 'static>>,
) {
    if !opt_in || anon_id.trim().len() < 6 {
        return;
    }
    let anon_trimmed = anon_id.trim().to_string();
    let payload = HeartbeatPayload {
        anon_id: anon_trimmed.clone(),
        previous_anon_id: previous_anon_id
            .map(|s| s.trim().to_string())
            .filter(|s| s.len() >= 6 && s != &anon_trimmed),
        status: "online".to_string(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        os_major: detect_os_major().to_string(),
        language: if language == "ja" { "ja" } else { "en" }.to_string(),
        overlay_enabled,
        taskbar_enabled,
        device_kind: device_kind
            .map(|s| s.trim().to_string())
            .filter(|s| s.len() >= 2),
    };
    let Ok(body) = serde_json::to_string(&payload) else {
        return;
    };

    post_json_async(HEARTBEAT_ENDPOINT, body, "8", on_success, None);
}

/// Best-effort synchronous offline notification on app exit (2-second timeout).
pub fn send_offline_heartbeat_sync(opt_in: bool, anon_id: &str) {
    if !opt_in || anon_id.trim().len() < 6 {
        return;
    }
    let payload = OfflineHeartbeatPayload {
        anon_id: anon_id.trim().to_string(),
        status: "offline",
    };
    let Ok(body) = serde_json::to_string(&payload) else {
        return;
    };
    let mut cmd = Command::new("curl.exe");
    cmd.args([
        "-sS",
        "--max-time",
        "2",
        "-X",
        "POST",
        "-H",
        "Content-Type: application/json",
        "-H",
        "User-Agent: MOUSE-DECK",
        "-d",
        &body,
        HEARTBEAT_ENDPOINT,
    ]);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let _ = cmd.output();
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::hid_protocol::ConnectionMode;

    #[test]
    fn build_anonymous_sample_contains_only_non_pii_battery_metrics() {
        let tel = MouseTelemetry {
            device_kind: Some("attack-shark-x11".to_string()),
            device_name: "ATTACK SHARK X11".to_string(),
            edition_label: None,
            vid: None,
            pid: None,
            connection_mode: ConnectionMode::Wireless24G,
            wired_connected: false,
            dongle_connected: true,
            bluetooth_connected: false,
            battery_percent: 75,
            is_charging: false,
            virtual_battery_percent: Some(74.8),
            remaining_hours: Some(42.5),
            remaining_hours_active: Some(40.0),
            current_draw_ma: Some(5.1),
            sensor_power_state: Some("RUN".to_string()),
            estimated_capacity_mah: Some(300.0),
            equivalent_cycles: None,
            bms_confidence: Some("Calibrating".to_string()),
            today_usage_seconds: Some(3600),
            today_battery_drain_pct: Some(2.5),
            estimated_charge_minutes: None,
            estimated_charge_minutes_to_target: None,
            charge_status: None,
            charge_pause_reason: None,
            charge_confidence_pct: None,
        };
        let ctx = TelemetryContext {
            anon_id: "md_a1b2c3d4e5f6",
            previous_anon_id: Some("md_112233445566"),
            polling_hz: 1000,
            performance_mode: "standard",
            language: "ja",
            mouse_fw_version: "v1.0.0",
            overlay_enabled: true,
            taskbar_enabled: true,
        };
        let sample = build_anonymous_sample(&tel, &ctx).expect("should build sample");
        assert_eq!(sample.anon_id, "md_a1b2c3d4e5f6");
        assert_eq!(sample.previous_anon_id.as_deref(), Some("md_112233445566"));
        assert_eq!(sample.device_kind, "attack-shark-x11");
        assert_eq!(sample.polling_hz, 1000);
        assert_eq!(sample.performance_mode, "standard");
        assert_eq!(sample.language, "ja");
        assert_eq!(sample.battery_percent, 75);
        assert_eq!(sample.remaining_hours, Some(42.5));
        assert!(sample.overlay_enabled);
        assert!(sample.taskbar_enabled);
        let json = serde_json::to_string(&sample).expect("serialize");
        assert!(json.contains("\"anonId\":\"md_a1b2c3d4e5f6\""));
        assert!(json.contains("\"previousAnonId\":\"md_112233445566\""));
        assert!(json.contains("\"deviceKind\":\"attack-shark-x11\""));
        assert!(json.contains("\"performanceMode\":\"standard\""));
        assert!(json.contains("\"language\":\"ja\""));
        assert!(json.contains("\"osMajor\":\"Win"));
        assert!(!json.contains("deviceName"));
    }

    #[test]
    fn heartbeat_payload_includes_device_kind_when_present() {
        let hb = HeartbeatPayload {
            anon_id: "md_a1b2c3d4e5f6".to_string(),
            previous_anon_id: None,
            status: "online".to_string(),
            app_version: "1.15.0".to_string(),
            os_major: "Win11".to_string(),
            language: "ja".to_string(),
            overlay_enabled: false,
            taskbar_enabled: true,
            device_kind: Some("vxe-r1".to_string()),
        };
        let json = serde_json::to_string(&hb).expect("serialize");
        assert!(json.contains("\"deviceKind\":\"vxe-r1\""));
    }
}
