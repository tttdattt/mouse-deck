use tauri::menu::{CheckMenuItem, MenuItem};
use tauri::{AppHandle, Manager, Wry};

use crate::commands::AppState;
use crate::hid_protocol::ConnectionMode;
use crate::models::{DeviceSettings, MouseTelemetry};
use crate::taskbar_widget::{self, WidgetData};

pub struct TrayMenuHandles {
    pub show_item: MenuItem<Wry>,
    pub battery_item: MenuItem<Wry>,
    pub tray_battery_icon_item: CheckMenuItem<Wry>,
    pub low_battery_notify_item: CheckMenuItem<Wry>,
    pub full_battery_notify_item: CheckMenuItem<Wry>,
    pub tray_resident_mode_item: CheckMenuItem<Wry>,
    pub quit_item: MenuItem<Wry>,
}

pub fn refresh_tray_appearance(
    app: &AppHandle,
    settings: &DeviceSettings,
    telemetry: Option<&MouseTelemetry>,
) {
    let is_ja = settings.language == "ja";

    let connected = telemetry
        .map(|t| t.dongle_connected || t.wired_connected)
        .unwrap_or(false);
    let is_finishing = telemetry
        .and_then(|t| t.charge_status.as_deref())
        .is_some_and(|s| s == "Finishing");
    let is_done = telemetry
        .and_then(|t| t.charge_status.as_deref())
        .is_some_and(|s| s == "Done");
    let raw_pct = telemetry.map(|t| t.battery_percent).unwrap_or(0);
    let pct = if is_finishing { raw_pct.min(99) } else { raw_pct };
    let charging = telemetry.map(|t| t.is_charging).unwrap_or(false);

    let (battery_label, tooltip) = if connected {
        let status_text = if charging {
            if is_ja {
                format!("バッテリー: {}% (充電中)", pct)
            } else {
                format!("Battery: {}% (Charging)", pct)
            }
        } else if is_ja {
            format!("バッテリー: {}%", pct)
        } else {
            format!("Battery: {}%", pct)
        };
        let tip = format!("MOUSE DECK — {status_text}");
        (status_text, tip)
    } else if telemetry.is_some() {
        if is_ja {
            (
                "バッテリー: 未接続".to_string(),
                "MOUSE DECK — 未接続".to_string(),
            )
        } else {
            (
                "Battery: Disconnected".to_string(),
                "MOUSE DECK — Disconnected".to_string(),
            )
        }
    } else if is_ja {
        ("バッテリー: 確認中...".to_string(), "MOUSE DECK".to_string())
    } else {
        ("Battery: Checking...".to_string(), "MOUSE DECK".to_string())
    };

    let conn_mode = telemetry
        .map(|t| t.connection_mode)
        .unwrap_or(ConnectionMode::Wireless24G);

    let sub_frac = if is_finishing {
        99
    } else if is_done && raw_pct >= 100 {
        100
    } else {
        telemetry
            .and_then(|t| t.virtual_battery_percent)
            .map(|v| v.round().clamp(0.0, 100.0) as u8)
            .unwrap_or(pct.min(100))
    };

    let (hyper_mode, fps20k, active_dpi, polling_hz) = if let Some(state) = app.try_state::<AppState>() {
        let active_pid = state
            .last_synced_active_profile
            .lock()
            .ok()
            .and_then(|p| *p)
            .unwrap_or(1);
        if let Some(prof) = state
            .last_synced_profiles
            .lock()
            .ok()
            .and_then(|m| m.get(&active_pid).cloned())
        {
            let idx = prof
                .active_stage_index
                .min(prof.stages.len().saturating_sub(1));
            let dpi = prof.stages.get(idx).map(|s| s.x).unwrap_or(800);
            let hz = match conn_mode {
                ConnectionMode::Wireless24G => prof.performance.polling_rate_wireless,
                ConnectionMode::Wired => prof.performance.polling_rate_wired,
                ConnectionMode::Bluetooth => 125,
            };
            (
                prof.performance.hyper_mode,
                prof.performance.hyper_mode && prof.performance.fps20k,
                dpi,
                hz,
            )
        } else {
            (false, false, 800, 1000)
        }
    } else {
        (false, false, 800, 1000)
    };

    // Update the taskbar strip FIRST so clicks/setting changes paint immediately (<1ms)
    // before Win32 tray menu / tooltip IPC calls.
    taskbar_widget::update_widget_full(WidgetData {
        visible: (settings.tray_battery_icon
            || settings.taskbar_show_battery
            || settings.taskbar_show_dpi
            || settings.taskbar_show_polling)
            && connected,
        show_battery: settings.taskbar_show_battery,
        show_dpi: settings.taskbar_show_dpi,
        show_polling: settings.taskbar_show_polling,
        click_through: settings.taskbar_click_through,
        battery_percent: pct,
        sub_percent_frac_x100: sub_frac,
        is_charging: charging,
        low_threshold: settings.low_battery_threshold,
        hyper_mode,
        fps20k,
        active_dpi,
        polling_hz,
    });

    if let Some(handles) = app.try_state::<TrayMenuHandles>() {
        let _ = handles.show_item.set_text(if is_ja {
            "MOUSE DECK を開く"
        } else {
            "Open MOUSE DECK"
        });
        let _ = handles.battery_item.set_text(&battery_label);
        let _ = handles.tray_battery_icon_item.set_text(if is_ja {
            "トレイアイコンに残量表示"
        } else {
            "Show Battery in Tray Icon"
        });
        let _ = handles.low_battery_notify_item.set_text(if is_ja {
            "低バッテリー通知"
        } else {
            "Low Battery Alert"
        });
        let _ = handles.full_battery_notify_item.set_text(if is_ja {
            "充電完了通知"
        } else {
            "Full Charge Alert"
        });
        let _ = handles.tray_resident_mode_item.set_text(if is_ja {
            "タスクトレイ常駐モード"
        } else {
            "Keep Running in Tray"
        });
        let _ = handles.quit_item.set_text(if is_ja { "終了" } else { "Quit" });
        let _ = handles
            .tray_battery_icon_item
            .set_checked(settings.tray_battery_icon);
        let _ = handles
            .low_battery_notify_item
            .set_checked(settings.low_battery_notify);
        let _ = handles
            .full_battery_notify_item
            .set_checked(settings.full_battery_notify);
        let _ = handles
            .tray_resident_mode_item
            .set_checked(settings.tray_resident_mode);
    }

    if let Some(tray) = app.tray_by_id("main-tray") {
        let _ = tray.set_tooltip(Some(&tooltip));
    }
}
