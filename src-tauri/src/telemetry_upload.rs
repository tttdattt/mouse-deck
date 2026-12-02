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
use std::time::{SystemTime, UNIX_EPOCH};

use crate::models::MouseTelemetry;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub const TELEMETRY_ENDPOINT: &str =
    "https://mouse-deck-telemetry.dr3ko.workers.dev/api/telemetry";

/// Minimum interval between uploads (6 hours).
const MIN_UPLOAD_INTERVAL_SECS: u64 = 6 * 3600;
/// Wait at least 5 minutes after app start before first upload so BMS settles.
const STARTUP_WARMUP_SECS: u64 = 300;

static FIRST_SEEN_EPOCH: AtomicU64 = AtomicU64::new(0);
static LAST_UPLOAD_EPOCH: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnonymousBatterySample {
    pub schema_version: u32,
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
    polling_hz: u16,
    performance_mode: &str,
    language: &str,
    mouse_fw_version: &str,
) -> Option<AnonymousBatterySample> {
    if !tel.dongle_connected && !tel.wired_connected {
        return None;
    }
    let device_kind = tel
        .device_kind
        .clone()
        .unwrap_or_else(|| {
            if tel.device_name.to_ascii_uppercase().contains("X11") {
                "attack-shark-x11".to_string()
            } else {
                "lamzu-maya".to_string()
            }
        });
    let connection_mode = match tel.connection_mode {
        crate::hid_protocol::ConnectionMode::Wired => "Wired",
        crate::hid_protocol::ConnectionMode::Wireless24G => "2.4GHz",
    }
    .to_string();

    Some(AnonymousBatterySample {
        schema_version: 1,
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        device_kind,
        connection_mode,
        polling_hz,
        battery_percent: tel.battery_percent,
        is_charging: tel.is_charging,
        estimated_capacity_mah: tel.estimated_capacity_mah,
        current_draw_ma: tel.current_draw_ma,
        remaining_hours: tel.remaining_hours,
        bms_confidence: tel.bms_confidence.clone(),
        mouse_fw_version: mouse_fw_version.to_string(),
        performance_mode: match performance_mode {
            "20k" => "20k",
            "hyper" => "hyper",
            _ => "standard",
        }
        .to_string(),
        language: if language == "ja" { "ja" } else { "en" }.to_string(),
    })
}

/// Attempt a rate-limited, non-blocking anonymous upload if `opt_in` is true.
pub fn maybe_upload_telemetry(
    opt_in: bool,
    tel: &MouseTelemetry,
    polling_hz: u16,
    performance_mode: &str,
    language: &str,
    mouse_fw_version: &str,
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

    let Some(sample) =
        build_anonymous_sample(tel, polling_hz, performance_mode, language, mouse_fw_version)
    else {
        return;
    };

    if LAST_UPLOAD_EPOCH
        .compare_exchange(last, now, Ordering::SeqCst, Ordering::Relaxed)
        .is_err()
    {
        return;
    }

    let Ok(body) = serde_json::to_string(&sample) else {
        return;
    };

    std::thread::spawn(move || {
        let mut cmd = Command::new("curl.exe");
        cmd.args([
            "-sS",
            "--max-time",
            "8",
            "-X",
            "POST",
            "-H",
            "Content-Type: application/json",
            "-H",
            "User-Agent: MOUSE-DECK",
            "-d",
            &body,
            TELEMETRY_ENDPOINT,
        ]);
        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW);
        let _ = cmd.output();
    });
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
            connection_mode: ConnectionMode::Wireless24G,
            wired_connected: false,
            dongle_connected: true,
            battery_percent: 75,
            is_charging: false,
            virtual_battery_percent: Some(74.8),
            remaining_hours: Some(42.5),
            remaining_hours_active: Some(40.0),
            current_draw_ma: Some(5.1),
            sensor_power_state: Some("RUN".to_string()),
            battery_health_pct: None,
            battery_health_status: None,
            estimated_capacity_mah: Some(300.0),
            internal_resistance_mohm: None,
            equivalent_cycles: None,
            bms_confidence: Some("Calibrating".to_string()),
            estimated_charge_minutes: None,
            estimated_charge_minutes_to_target: None,
            charge_status: None,
            charge_pause_reason: None,
            charge_confidence_pct: None,
        };
        let sample = build_anonymous_sample(&tel, 1000, "standard", "ja", "v1.0.0")
            .expect("should build sample");
        assert_eq!(sample.device_kind, "attack-shark-x11");
        assert_eq!(sample.polling_hz, 1000);
        assert_eq!(sample.performance_mode, "standard");
        assert_eq!(sample.language, "ja");
        assert_eq!(sample.battery_percent, 75);
        assert_eq!(sample.remaining_hours, Some(42.5));
        let json = serde_json::to_string(&sample).expect("serialize");
        assert!(json.contains("\"deviceKind\":\"attack-shark-x11\""));
        assert!(json.contains("\"performanceMode\":\"standard\""));
        assert!(json.contains("\"language\":\"ja\""));
        assert!(!json.contains("deviceName"));
    }
}
