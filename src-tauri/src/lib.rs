pub mod account_notify;
pub mod bms;
pub mod bms_core;
pub mod bms_logger;
pub mod charge_eta;
pub mod collection;
pub mod commands;
pub mod hid_diagnostics;
pub mod image_cache;
pub mod models;
pub mod mouse_specs;
pub mod osd_overlay;
pub mod overlay_window;
pub mod protocols;
pub mod taskbar_badge;
pub mod taskbar_widget;
pub mod telemetry_upload;
pub mod tray_ui;
pub mod updater;

pub use protocols::{
    ajazz_protocol, compx_protocol, darmoshark_protocol, egg_protocol, finalmouse_protocol,
    gwolves_protocol, hid_protocol, hitscan_protocol, inzone_protocol, keychron_protocol,
    logitech_protocol, ninjutso_protocol, pulsar_protocol, rawm_protocol, razer_protocol,
    royuan_protocol, scyrox_protocol, steelseries_protocol, waizowl_protocol, wallhack_protocol,
    x11_protocol,
};

use std::thread;
use std::time::{Duration, Instant};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_notification::NotificationExt;

use commands::{
    build_telemetry, build_telemetry_ex, build_telemetry_with_anchor, save_settings_to_disk,
    AppState,
};
use hid_protocol::{ConnectionMode, MayaHidClient};
use models::MouseTelemetry;
use taskbar_widget::{TaskbarClickAction, TaskbarHoverEvent};
use tray_ui::{refresh_tray_appearance, TrayMenuHandles};

#[cfg(windows)]
pub(crate) const APP_AUMID: &str = "com.lamzu.maya.hub";

#[cfg(windows)]
fn register_windows_toast_aumid(app_data_dir: &std::path::Path) {
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    #[link(name = "shell32")]
    unsafe extern "system" {
        fn SetCurrentProcessExplicitAppUserModelID(app_id: *const u16) -> i32;
    }

    let wide_id: Vec<u16> = std::ffi::OsStr::new(APP_AUMID)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    unsafe {
        let _ = SetCurrentProcessExplicitAppUserModelID(wide_id.as_ptr());
    }

    let _ = std::fs::create_dir_all(app_data_dir);
    let icon_path = app_data_dir.join("mouse-deck-toast-icon.png");
    let icon_bytes: &[u8] = include_bytes!("../icons/128x128.png");
    let need_write = std::fs::metadata(&icon_path)
        .map(|m| m.len() != icon_bytes.len() as u64)
        .unwrap_or(true);
    if need_write {
        let _ = std::fs::write(&icon_path, icon_bytes);
    }

    let key = format!("HKCU\\Software\\Classes\\AppUserModelId\\{APP_AUMID}");
    let icon_str = icon_path.to_string_lossy().to_string();
    let entries = [
        ("DisplayName", "MOUSE DECK"),
        ("IconUri", icon_str.as_str()),
        ("IconBackgroundColor", "FF111113"),
    ];
    for (name, val) in entries {
        let _ = std::process::Command::new("reg.exe")
            .args(["add", &key, "/v", name, "/t", "REG_SZ", "/d", val, "/f"])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
    }
}

fn send_app_notification(app: &tauri::AppHandle, title: &str, body: &str) {
    #[cfg(windows)]
    {
        if tauri_winrt_notification::Toast::new(APP_AUMID)
            .title(title)
            .text1(body)
            .show()
            .is_ok()
        {
            return;
        }
    }
    let _ = app.notification().builder().title(title).body(body).show();
}

fn send_update_notification(app: &tauri::AppHandle, title: &str, body: &str) {
    #[cfg(windows)]
    {
        let app_for_click = app.clone();
        if tauri_winrt_notification::Toast::new(APP_AUMID)
            .title(title)
            .text1(body)
            .on_activated(move |_action| {
                if let Some(window) = app_for_click.get_webview_window("main") {
                    let _ = window.unminimize();
                    let _ = window.show();
                    let _ = window.set_focus();
                }
                let _ = app_for_click.emit("navigate-to-app-update", ());
                Ok(())
            })
            .show()
            .is_ok()
        {
            return;
        }
    }
    let _ = app.notification().builder().title(title).body(body).show();
}

/// Shared battery notification evaluator used by all mouse polling paths (MAYA, X11, and future devices).
fn check_battery_notifications(
    app: &tauri::AppHandle,
    state: &AppState,
    battery_percent: u8,
    is_charging: bool,
) {
    if let Some(active_kind) = state.active_device_kind() {
        if crate::mouse_specs::get_spec_for_device(&active_kind).is_wired_only() {
            return;
        }
    }

    let (low_enabled, threshold, full_enabled, target_enabled, target_pct, toast_ja) = {
        let Ok(s) = state.settings.lock() else {
            return;
        };
        (
            s.low_battery_notify,
            s.low_battery_threshold,
            s.full_battery_notify,
            s.charge_target_enabled,
            s.charge_target_pct,
            s.language == "ja",
        )
    };

    if let Ok(mut notified) = state.low_battery_notified.lock() {
        if is_charging || battery_percent > threshold.saturating_add(5) {
            *notified = false;
        } else if low_enabled && !is_charging && battery_percent <= threshold && !*notified {
            *notified = true;
            let (title, body) = if toast_ja {
                (
                    "バッテリー低下",
                    format!(
                        "マウスバッテリー残量が {}% になりました（設定しきい値: {}%）。充電してください。",
                        battery_percent, threshold
                    ),
                )
            } else {
                (
                    "Low Battery",
                    format!(
                        "Mouse battery is at {}% (threshold: {}%). Please charge.",
                        battery_percent, threshold
                    ),
                )
            };
            send_app_notification(app, title, &body);
        }
    }

    if let Ok(mut target_notified) = state.charge_target_notified.lock() {
        if !is_charging || battery_percent < target_pct.saturating_sub(3) {
            *target_notified = false;
        } else if target_enabled && is_charging && battery_percent >= target_pct && !*target_notified
        {
            *target_notified = true;
            let (title, body) = if toast_ja {
                (
                    "目標充電量に到達",
                    format!(
                        "マウスバッテリー残量が目標の {}% に到達しました（現在 {}%）。ケーブルを外せます。",
                        target_pct, battery_percent
                    ),
                )
            } else {
                (
                    "Charge Target Reached",
                    format!(
                        "Mouse battery reached your {}% target (now {}%). You can unplug the cable.",
                        target_pct, battery_percent
                    ),
                )
            };
            send_app_notification(app, title, &body);
        }
    }

    if let Ok(mut full_notified) = state.full_battery_notified.lock() {
        if !is_charging || battery_percent < 95 {
            *full_notified = false;
        } else if full_enabled && is_charging && battery_percent >= 100 && !*full_notified {
            *full_notified = true;
            let (title, body) = if toast_ja {
                (
                    "充電完了",
                    "マウスバッテリーが満充電（100%）になりました。",
                )
            } else {
                (
                    "Fully Charged",
                    "Mouse battery is fully charged (100%).",
                )
            };
            send_app_notification(app, title, body);
        }
    }
}

#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ActiveDpiChangedPayload {
    profile_id: u8,
    active_stage_index: usize,
}

const TRAY_WEBVIEW_RELEASE_AFTER_SECS: u64 = 180;

fn create_main_window(app: &AppHandle, show: bool, minimized: bool) {
    let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("MOUSE DECK")
        .inner_size(1120.0, 760.0)
        .min_inner_size(960.0, 640.0)
        .resizable(true)
        .fullscreen(false)
        .visible(false)
        .initialization_script(image_cache::MDASSET_INIT_SCRIPT);
    if let Ok(win) = builder.build() {
        taskbar_badge::reapply_taskbar_unread_badge(app);
        if show {
            let _ = win.show();
            if minimized {
                let _ = win.minimize();
            } else {
                let _ = win.set_focus();
            }
        }
    }
}

static LAST_UPDATE_TRIGGER_SECS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

fn trigger_throttled_update_check(app: &AppHandle) {
    // Immediately re-emit any already-detected update so newly recreated WebView2 sees it without restart.
    if let Some(cached) = updater::get_cached_update_info() {
        if cached.update_available {
            let _ = app.emit("app-update-available", &cached);
        }
    }
    let now_secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let prev = LAST_UPDATE_TRIGGER_SECS.load(std::sync::atomic::Ordering::Relaxed);
    if now_secs.saturating_sub(prev) < 300 {
        return;
    }
    LAST_UPDATE_TRIGGER_SECS.store(now_secs, std::sync::atomic::Ordering::Relaxed);
    let upd_app = app.clone();
    thread::spawn(move || {
        let info = updater::check_github_latest_release();
        if info.update_available {
            let _ = upd_app.emit("app-update-available", &info);
        }
    });
}

fn ensure_main_window_visible(app: &AppHandle) {
    if let Some(st) = app.try_state::<AppState>() {
        if let Ok(mut hidden) = st.main_window_hidden_since.lock() {
            *hidden = None;
        }
    }
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
        taskbar_badge::reapply_taskbar_unread_badge(app);
    } else {
        create_main_window(app, true, false);
    }
    trigger_throttled_update_check(app);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .register_asynchronous_uri_scheme_protocol("mdasset", |ctx, request, responder| {
            let app_data_dir = ctx
                .app_handle()
                .try_state::<AppState>()
                .map(|st| st.app_data_dir.clone());
            let path = request.uri().path().to_string();
            thread::spawn(move || {
                let Some(dir) = app_data_dir else {
                    let resp = tauri::http::Response::builder()
                        .status(503)
                        .header("Access-Control-Allow-Origin", "*")
                        .body(Vec::new())
                        .unwrap();
                    responder.respond(resp);
                    return;
                };
                match image_cache::resolve_or_fetch_cached_asset(&dir, &path) {
                    Some((bytes, mime)) => {
                        let resp = tauri::http::Response::builder()
                            .status(200)
                            .header("Content-Type", mime)
                            .header("Access-Control-Allow-Origin", "*")
                            .header("Cache-Control", "public, max-age=31536000")
                            .body(bytes)
                            .unwrap();
                        responder.respond(resp);
                    }
                    None => {
                        let resp = tauri::http::Response::builder()
                            .status(404)
                            .header("Access-Control-Allow-Origin", "*")
                            .body(Vec::new())
                            .unwrap();
                        responder.respond(resp);
                    }
                }
            });
        })
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            ensure_main_window_visible(app);
        }))
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            let data_folder_name = if cfg!(debug_assertions) {
                "app_data_dev"
            } else {
                "app_data"
            };
            let project_data_dir = std::env::current_exe().ok().and_then(|exe| {
                let mut cur = exe.parent();
                while let Some(dir) = cur {
                    if dir.join("package.json").exists() && dir.join("src-tauri").exists() {
                        return Some(dir.join(data_folder_name));
                    }
                    cur = dir.parent();
                }
                None
            });
            let app_data_dir = project_data_dir.unwrap_or_else(|| {
                let fallback_name = if cfg!(debug_assertions) {
                    "mouse-deck-dev"
                } else {
                    "mouse-deck"
                };
                app.path()
                    .app_data_dir()
                    .map(|p| {
                        if cfg!(debug_assertions) {
                            p.join("dev")
                        } else {
                            p
                        }
                    })
                    .unwrap_or_else(|_| std::env::temp_dir().join(fallback_name))
            });
            #[cfg(windows)]
            register_windows_toast_aumid(&app_data_dir);
            let state = AppState::new(app_data_dir.clone());
            // Background prefetch registered collection mice so they work 100% offline.
            if let Ok(col) = state.collection.lock() {
                let urls: Vec<String> = col
                    .persisted
                    .devices
                    .iter()
                    .map(|d| {
                        d.preset_image_url.clone().unwrap_or_else(|| {
                            let spec = crate::mouse_specs::get_spec_for_device(&d.device_kind);
                            crate::collection::resolve_edition_image_url(&spec, d.eid)
                        })
                    })
                    .collect();
                image_cache::prefetch_mouse_images_bg(app_data_dir.clone(), urls);
            }
            crate::collection::init_dongle_overrides(&app_data_dir);
            crate::collection::init_remote_dongle_overrides(&app_data_dir);
            {
                let ov_dir = app_data_dir.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(4));
                    loop {
                        let _ = crate::collection::refresh_remote_dongle_overrides_from_server(&ov_dir);
                        std::thread::sleep(std::time::Duration::from_secs(6 * 60 * 60));
                    }
                });
            }
            let initial_settings = state.settings.lock().map(|s| s.clone()).unwrap_or_default();
            commands::sync_windows_autostart(
                initial_settings.auto_start,
                &initial_settings.auto_start_mode,
            );
            bms::sync_notify_threshold(initial_settings.low_battery_threshold);
            bms::sync_charge_target(
                initial_settings.charge_target_enabled,
                initial_settings.charge_target_pct,
            );
            bms::init_bms(&app_data_dir);
            app.manage(state);

            // Immediately record anonymous online check-in on launch and refresh every 4 minutes.
            {
                let hb_handle = app.handle().clone();
                std::thread::spawn(move || {
                    loop {
                        if let Some(st) = hb_handle.try_state::<AppState>() {
                            let snap = st.settings.lock().ok().map(|s| s.clone());
                            if let Some(s) = snap {
                                let overlay_on = s.overlay.as_ref().map(|o| o.enabled).unwrap_or(false);
                                let taskbar_on = s.taskbar_show_battery
                                    || s.taskbar_show_dpi
                                    || s.taskbar_show_polling;
                                let on_hb_success: Option<Box<dyn FnOnce() + Send + 'static>> =
                                    if s.previous_anon_id.is_some() {
                                        let handle_cb = hb_handle.clone();
                                        Some(Box::new(move || {
                                            let st_cb = handle_cb.state::<AppState>();
                                            commands::clear_previous_anon_id(&st_cb);
                                        }))
                                    } else {
                                        None
                                    };
                                let hb_device_kind = st.active_device_kind();
                                telemetry_upload::send_startup_heartbeat(
                                    s.telemetry_opt_in,
                                    &s.anon_id,
                                    s.previous_anon_id.as_deref(),
                                    &s.language,
                                    overlay_on,
                                    taskbar_on,
                                    hb_device_kind.as_deref(),
                                    on_hb_success,
                                );
                            }
                        }
                        std::thread::sleep(std::time::Duration::from_secs(4 * 60));
                    }
                });
            }

            // Handle autostart launch flags (--tray / --minimized); create main window via unified helper
            // so mdasset init script is attached on both initial launch and post-tray recreation.
            let launch_args: Vec<String> = std::env::args().collect();
            if launch_args.iter().any(|a| a == "--tray") {
                create_main_window(app.handle(), false, false);
                if let Ok(mut hidden) = app.state::<AppState>().main_window_hidden_since.lock() {
                    *hidden = Some(Instant::now());
                }
            } else if launch_args.iter().any(|a| a == "--minimized") {
                create_main_window(app.handle(), true, true);
            } else {
                create_main_window(app.handle(), true, false);
            }

            // Background personal notification & ticket toast poller (every 45s when signed in).
            {
                let notif_handle = app.handle().clone();
                thread::spawn(move || {
                    thread::sleep(Duration::from_secs(12));
                    loop {
                        if let Some(st) = notif_handle.try_state::<AppState>() {
                            let token_opt = st
                                .account_session_token
                                .lock()
                                .ok()
                                .and_then(|g| g.clone());
                            if let Some(token) = token_opt {
                                if let Some(items) =
                                    account_notify::fetch_personal_notifications(&token)
                                {
                                    let fresh =
                                        account_notify::diff_new_unread(&st.app_data_dir, &items);
                                    if !fresh.is_empty() {
                                        let _ = notif_handle
                                            .emit("personal-notifications-updated", &items);
                                        let (enabled, is_ja) = st
                                            .settings
                                            .lock()
                                            .map(|s| (s.support_desktop_notify, s.language == "ja"))
                                            .unwrap_or((true, true));
                                        if enabled {
                                            for n in fresh.iter().take(3) {
                                                let title = if is_ja {
                                                    &n.title_ja
                                                } else {
                                                    &n.title_en
                                                };
                                                let body = if is_ja {
                                                    &n.body_ja
                                                } else {
                                                    &n.body_en
                                                };
                                                send_app_notification(&notif_handle, title, body);
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        thread::sleep(Duration::from_secs(45));
                    }
                });
            }

            let init_ja = initial_settings.language == "ja";
            let show_item = MenuItem::with_id(
                app,
                "show",
                if init_ja { "MOUSE DECK を開く" } else { "Open MOUSE DECK" },
                true,
                None::<&str>,
            )?;
            let battery_item = MenuItem::with_id(
                app,
                "battery",
                if init_ja { "バッテリー: 確認中..." } else { "Battery: Checking..." },
                false,
                None::<&str>,
            )?;
            let sep1 = PredefinedMenuItem::separator(app)?;
            let low_battery_notify_item = CheckMenuItem::with_id(
                app,
                "toggle_low_battery_notify",
                if init_ja { "低バッテリー通知" } else { "Low Battery Alert" },
                true,
                initial_settings.low_battery_notify,
                None::<&str>,
            )?;
            let full_battery_notify_item = CheckMenuItem::with_id(
                app,
                "toggle_full_battery_notify",
                if init_ja { "充電完了通知" } else { "Full Charge Alert" },
                true,
                initial_settings.full_battery_notify,
                None::<&str>,
            )?;
            let tray_resident_mode_item = CheckMenuItem::with_id(
                app,
                "toggle_tray_resident_mode",
                if init_ja { "タスクトレイ常駐モード" } else { "Keep Running in Tray" },
                true,
                initial_settings.tray_resident_mode,
                None::<&str>,
            )?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let quit_item = MenuItem::with_id(
                app,
                "quit",
                if init_ja { "終了" } else { "Quit" },
                true,
                None::<&str>,
            )?;
            let menu = Menu::with_items(
                app,
                &[
                    &show_item,
                    &battery_item,
                    &sep1,
                    &low_battery_notify_item,
                    &full_battery_notify_item,
                    &tray_resident_mode_item,
                    &sep2,
                    &quit_item,
                ],
            )?;

            app.manage(TrayMenuHandles {
                show_item,
                battery_item: battery_item.clone(),
                low_battery_notify_item,
                full_battery_notify_item,
                tray_resident_mode_item,
                quit_item,
            });

            let mut tray_builder = TrayIconBuilder::with_id("main-tray")
                .menu(&menu)
                .tooltip("MOUSE DECK")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        ensure_main_window_visible(app);
                    }
                    "toggle_low_battery_notify"
                    | "toggle_full_battery_notify"
                    | "toggle_tray_resident_mode" => {
                        let state = app.state::<AppState>();
                        let updated_opt = if let Ok(mut guard) = state.settings.lock() {
                            match event.id.as_ref() {
                                "toggle_low_battery_notify" => {
                                    guard.low_battery_notify = !guard.low_battery_notify;
                                }
                                "toggle_full_battery_notify" => {
                                    guard.full_battery_notify = !guard.full_battery_notify;
                                }
                                "toggle_tray_resident_mode" => {
                                    guard.tray_resident_mode = !guard.tray_resident_mode;
                                }
                                _ => {}
                            }
                            save_settings_to_disk(&state.app_data_dir, &guard);
                            Some(guard.clone())
                        } else {
                            None
                        };

                        if let Some(updated) = updated_opt {
                            let tel_opt = if !state.has_active_monitor_target() {
                                None
                            } else {
                                state.last_telemetry.lock().ok().and_then(|t| t.clone())
                            };
                            refresh_tray_appearance(app, &updated, tel_opt.as_ref());
                            let _ = app.emit("settings-updated", &updated);
                        }
                    }
                    "quit" => {
                        bms::shutdown_bms();
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        ensure_main_window_visible(app);
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _tray = tray_builder.build(app)?;

            let click_app_handle = app.handle().clone();
            taskbar_widget::set_click_handler(move |action| {
                let app = click_app_handle.clone();
                thread::spawn(move || {
                    handle_taskbar_click(&app, action);
                });
            });
            let hover_app_handle = app.handle().clone();
            taskbar_widget::set_hover_handler(move |ev| {
                handle_taskbar_hover(&hover_app_handle, ev);
            });
            taskbar_widget::start_taskbar_widget_thread();

            // Initialize Desktop Overlay window if enabled in persisted settings and we have an active target
            if app.state::<AppState>().has_active_monitor_target() {
                if let Some(ov) = initial_settings.overlay.as_ref() {
                    if ov.enabled {
                        overlay_window::sync_overlay_window(app.handle(), ov);
                    }
                }
            }

            // Background periodic update check (runs regardless of toast notification toggle
            // so the top-bar update pill always stays accurate, even when minimized/tray-resident)
            {
                let upd_app = app.handle().clone();
                thread::spawn(move || {
                    const INITIAL_DELAY_SECS: u64 = 6;
                    const RETRY_ON_ERROR_SECS: u64 = 300; // 5 minutes
                    const PERIODIC_CHECK_SECS: u64 = 30 * 60; // 30 minutes (no restart required)

                    thread::sleep(Duration::from_secs(INITIAL_DELAY_SECS));
                    let mut last_notified_tag: Option<String> = None;

                    loop {
                        let info = updater::check_github_latest_release();
                        if info.update_available {
                            let _ = upd_app.emit("app-update-available", &info);
                            if let Some(latest) = info.latest_version.as_deref() {
                                let (notify_enabled, is_ja) = upd_app
                                    .state::<AppState>()
                                    .settings
                                    .lock()
                                    .map(|s| (s.update_notify_enabled, s.language == "ja"))
                                    .unwrap_or((false, false));

                                if notify_enabled && last_notified_tag.as_deref() != Some(latest) {
                                    let (title, body) = if is_ja {
                                        (
                                            "アップデートがあります",
                                            format!("最新バージョン {latest} が公開されました（クリックしてアップデート）"),
                                        )
                                    } else {
                                        (
                                            "Update Available",
                                            format!("Version {latest} is now available. Click to update."),
                                        )
                                    };
                                    send_update_notification(&upd_app, title, &body);
                                    last_notified_tag = Some(latest.to_string());
                                }
                            }
                        }

                        let wait_secs = if info.error.is_some() {
                            RETRY_ON_ERROR_SECS
                        } else {
                            PERIODIC_CHECK_SECS
                        };
                        thread::sleep(Duration::from_secs(wait_secs));
                    }
                });
            }

            let app_handle = app.handle().clone();
            let battery_menu_item = battery_item.clone();
            thread::spawn(move || {
                let mut prev_dongle = false;
                let mut prev_wired = false;
                let mut prev_device_kind: Option<String> = None;
                let mut prev_charging: Option<bool> = None;
                let mut prev_battery: Option<u8> = None;
                let mut prev_mode: Option<hid_protocol::ConnectionMode> = None;
                let mut cached_profile: u8 = 1;
                let mut need_battery_sync = true;
                let mut battery_fail_streak: u32 = 0;
                let mut battery_retry_wait_ticks: u32 = 0;
                let mut pending_wireless_pr_restore = false;
                let mut pr_restore_fail_streak: u32 = 0;
                let mut pr_restore_wait_ticks: u32 = 0;
                let mut was_ever_wired = false;
                let mut need_profile_sync = true;
                let mut profile_sync_wait_ticks: u32 = 0;
                let mut cached_hw_state: Option<(Option<&'static str>, bool, bool)> = None;
                let mut cached_hw_active_kind: Option<String> = None;
                let mut tick: u32 = 0;

                loop {
                    // 300ms lightweight USB & DPI check for near-instant cable & bottom-DPI-button response
                    thread::sleep(Duration::from_millis(300));
                    tick = tick.wrapping_add(1);
                    battery_retry_wait_ticks = battery_retry_wait_ticks.saturating_sub(1);
                    pr_restore_wait_ticks = pr_restore_wait_ticks.saturating_sub(1);
                    profile_sync_wait_ticks = profile_sync_wait_ticks.saturating_sub(1);

                    // Release WebView2 RAM after 3 minutes hidden in tray residency mode.
                    if tick % 50 == 0 {
                        let should_destroy = if let Some(st) = app_handle.try_state::<AppState>() {
                            let tray_on = st
                                .settings
                                .lock()
                                .map(|s| s.tray_resident_mode)
                                .unwrap_or(true);
                            if tray_on {
                                st.main_window_hidden_since
                                    .lock()
                                    .ok()
                                    .and_then(|g| *g)
                                    .map(|since| {
                                        since.elapsed()
                                            >= Duration::from_secs(TRAY_WEBVIEW_RELEASE_AFTER_SECS)
                                    })
                                    .unwrap_or(false)
                            } else {
                                false
                            }
                        } else {
                            false
                        };
                        if should_destroy {
                            if let Some(win) = app_handle.get_webview_window("main") {
                                let is_visible = win.is_visible().unwrap_or(true);
                                if !is_visible {
                                    let _ = win.destroy();
                                    if let Some(st) = app_handle.try_state::<AppState>() {
                                        if let Ok(mut hidden) = st.main_window_hidden_since.lock() {
                                            *hidden = None;
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // Respect explicit user disconnect latch until the user clicks Connect (get_hub_state).
                    if app_handle.state::<AppState>().is_user_disconnected() {
                        continue;
                    }

                    // Collection background monitoring:
                    // If an active mouse is already set, keep HID + Virtual BMS + tray/overlay alive
                    // even while on Collection view until another mouse is opened.
                    // If no active mouse is set yet (e.g. Windows auto-start in Collection view),
                    // auto-select a connected registered mouse so measurement starts immediately.
                    if app_handle.state::<AppState>().is_in_collection_view() {
                        if tick % 50 == 1 {
                            commands::poll_collection_stage2(&app_handle);
                        }
                        let st = app_handle.state::<AppState>();
                        if st.active_device_kind().is_none() {
                            let connected = crate::collection::enumerate_all_connected_devices();
                            if let Ok(mut col) = st.collection.lock() {
                                if let Some(found) = connected.iter().find(|d| {
                                    col.persisted
                                        .devices
                                        .iter()
                                        .any(|entry| entry.device_kind == d.device_kind)
                                }) {
                                    col.persisted.active_device_kind =
                                        Some(found.device_kind.to_string());
                                    crate::collection::save_collection_to_disk(
                                        &st.app_data_dir,
                                        &col.persisted,
                                    );
                                }
                            }
                            if st.active_device_kind().is_none() {
                                continue;
                            }
                        }
                    } else if tick % 100 == 0 {
                        // Stage 2: also keep non-active connected mice updated periodically in background.
                        commands::poll_collection_stage2(&app_handle);
                    }

                    let active_kind_opt = app_handle.state::<AppState>().active_device_kind();
                    let need_full_usb_scan = tick == 1
                        || tick % 5 == 0
                        || battery_fail_streak > 0
                        || cached_hw_active_kind != active_kind_opt
                        || cached_hw_state.is_none();
                    let (dev_kind, any_dongle, any_wired) = if need_full_usb_scan {
                        let res = commands::detect_any_connected_hardware_for_active(
                            active_kind_opt.as_deref(),
                        );
                        cached_hw_state = Some(res);
                        cached_hw_active_kind = active_kind_opt.clone();
                        res
                    } else {
                        cached_hw_state.unwrap()
                    };
                    let curr_device_kind = dev_kind.map(|s| s.to_string());
                    let device_swapped = curr_device_kind != prev_device_kind
                        && (curr_device_kind.is_some() || prev_device_kind.is_some());
                    if device_swapped {
                        let state = app_handle.state::<AppState>();
                        if let Ok(mut map) = state.last_synced_profiles.lock() {
                            map.clear();
                        }
                        if let Ok(mut active) = state.last_synced_active_profile.lock() {
                            *active = None;
                        }
                        if let Ok(mut stage) = state.shared_active_stage.lock() {
                            *stage = None;
                        }
                        prev_device_kind = curr_device_kind;
                    }
                    if let Some(x11_kind) =
                        dev_kind.filter(|k| x11_protocol::is_beken_x11_device_kind(k))
                    {
                        let state = app_handle.state::<AppState>();
                        if let Ok(mut ag) = state.client.lock() {
                            if ag.is_some() {
                                *ag = None;
                            }
                        }
                        prev_dongle = false;
                        prev_wired = false;
                        let x11_mode = if any_wired {
                            hid_protocol::ConnectionMode::Wired
                        } else {
                            hid_protocol::ConnectionMode::Wireless24G
                        };
                        let profiles_empty = state
                            .last_synced_profiles
                            .lock()
                            .ok()
                            .map(|m| m.is_empty())
                            .unwrap_or(false);
                        let mut hydrated_x11_profile: Option<(u8, models::ProfileConfig)> = None;
                        let mut x11_events = Vec::new();
                        if let Ok(mut xg) = state.x11_client.lock() {
                            let need_reconnect = xg
                                .as_ref()
                                .map(|c| c.info.connection_mode != x11_mode)
                                .unwrap_or(true);
                            if need_reconnect {
                                *xg = x11_protocol::X11HidClient::connect_with_mode(Some(x11_mode)).ok();
                            }
                            if let Some(xc) = xg.as_ref() {
                                x11_events = xc.drain_events();
                                if profiles_empty {
                                    let pid = state
                                        .last_synced_active_profile
                                        .lock()
                                        .ok()
                                        .and_then(|p| *p)
                                        .unwrap_or(1)
                                        .clamp(1, 3);
                                    hydrated_x11_profile = Some((pid, xc.read_profile_config(pid)));
                                }
                            }
                        }
                        let x11_hydrated = hydrated_x11_profile.is_some();
                        if let Some((pid, prof)) = hydrated_x11_profile {
                            let active_1based = ((prof.active_stage_index + 1) as u8)
                                .clamp(1, prof.stage_count.clamp(1, 5));
                            if let Ok(mut s) = state.shared_active_stage.lock() {
                                *s = Some((pid, active_1based));
                            }
                            bms::sync_active_profile_to_bms(&prof, x11_mode);
                            if let Ok(mut map) = state.last_synced_profiles.lock() {
                                map.insert(pid, prof);
                            }
                            if let Ok(mut active) = state.last_synced_active_profile.lock() {
                                if active.is_none() {
                                    *active = Some(pid);
                                }
                            }
                        }
                        let mut x11_bat_updated = false;
                        let mut x11_chg = prev_charging.unwrap_or(false);
                        let mut x11_pct = prev_battery.unwrap_or(80);
                        for ev in x11_events {
                            match ev {
                                x11_protocol::X11Event::Battery { state: st, percent } => {
                                    x11_chg = st == x11_protocol::BATTERY_CHARGING
                                        || st == x11_protocol::BATTERY_FULL;
                                    x11_pct = percent;
                                    x11_bat_updated = true;
                                    if let Ok(mut lb) = state.x11_last_battery.lock() {
                                        *lb = Some((x11_chg, x11_pct));
                                    }
                                }
                                x11_protocol::X11Event::DpiCycle { stage_1based } => {
                                    let pid = state
                                        .last_synced_active_profile
                                        .lock()
                                        .ok()
                                        .and_then(|p| *p)
                                        .unwrap_or(1);
                                    let idx = stage_1based.saturating_sub(1) as usize;
                                    let x11_spec = crate::mouse_specs::get_spec_for_device(x11_kind);
                                    let prev_stage_idx = state
                                        .shared_active_stage
                                        .lock()
                                        .ok()
                                        .and_then(|s| *s)
                                        .filter(|(p, _)| *p == pid)
                                        .map(|(_, st)| st.saturating_sub(1) as usize);
                                    let soft_action = if x11_spec.effective_bottom_dpi_mode() == Some("software")
                                        && !state.is_in_write_cooldown(Duration::from_millis(600))
                                    {
                                        state
                                            .last_synced_profiles
                                            .lock()
                                            .ok()
                                            .and_then(|m| m.get(&pid).cloned())
                                            .filter(|p| {
                                                p.stage_count >= 2
                                                    && p.buttons.btn_dpi != "DPILoop"
                                                    && prev_stage_idx.map(|pi| pi != idx).unwrap_or(false)
                                            })
                                    } else {
                                        None
                                    };

                                    if let Some(mut prof) = soft_action {
                                        let revert_idx = prev_stage_idx.unwrap_or(0).min(prof.stage_count.saturating_sub(1) as usize);
                                        prof.active_stage_index = revert_idx;
                                        let mut handled = false;
                                        let mut osd_msg: Option<(String, String, [u8; 3])> = None;
                                        let is_ja = state.settings.lock().map(|s| s.language == "ja").unwrap_or(false);
                                        if let Ok(xg) = state.x11_client.lock() {
                                            if let Some(xc) = xg.as_ref() {
                                                let _ = xc.set_dpi_profile(&prof);
                                                if prof.buttons.btn_dpi == "PollingRate" {
                                                    let rates: &[u16] = match x11_mode {
                                                        ConnectionMode::Wireless24G | ConnectionMode::Bluetooth => &x11_spec.wireless_polling_rates,
                                                        ConnectionMode::Wired => &x11_spec.wired_polling_rates,
                                                    };
                                                    let cur_hz = match x11_mode {
                                                        ConnectionMode::Wireless24G | ConnectionMode::Bluetooth => prof.performance.polling_rate_wireless,
                                                        ConnectionMode::Wired => prof.performance.polling_rate_wired,
                                                    };
                                                    let next_hz = next_cycle_u16(rates, cur_hz, 1000);
                                                    if xc.set_polling_rate_hz(pid, next_hz).is_ok() {
                                                        prof.performance.polling_rate_wireless = next_hz;
                                                        prof.performance.polling_rate_wired = next_hz;
                                                        if x11_mode == ConnectionMode::Wireless24G {
                                                            state.remember_wireless_polling_rate(pid, next_hz);
                                                        }
                                                        let title = if is_ja { "ポーリングレート" } else { "Polling Rate" };
                                                        osd_msg = Some((title.to_string(), format!("{next_hz} Hz"), [255, 85, 0]));
                                                        handled = true;
                                                    }
                                                }
                                            }
                                        }
                                        if handled {
                                            state.mark_user_write();
                                            bms::sync_active_profile_to_bms(&prof, x11_mode);
                                            if let Ok(mut map) = state.last_synced_profiles.lock() {
                                                map.insert(pid, prof.clone());
                                            }
                                            if let Some(s) = state.settings.lock().ok().map(|s| s.clone()) {
                                                if let Some((t, v, rgb)) = osd_msg {
                                                    osd_overlay::show_osd(s.osd_enabled, &t, &v, rgb);
                                                }
                                                let tel_opt = state.last_telemetry.lock().ok().and_then(|t| t.clone());
                                                refresh_tray_appearance(&app_handle, &s, tel_opt.as_ref());
                                            }
                                            let _ = app_handle.emit("profile-updated", &prof);
                                            continue;
                                        }
                                    }

                                    let mut clamped_idx = idx;
                                    let mut osd_info: Option<(u16, usize)> = None;
                                    if let Ok(mut map) = state.last_synced_profiles.lock() {
                                        if let Some(prof) = map.get_mut(&pid) {
                                            clamped_idx = idx
                                                .min(prof.stage_count.saturating_sub(1) as usize);
                                            prof.active_stage_index = clamped_idx;
                                            let dpi_val = prof
                                                .stages
                                                .get(clamped_idx)
                                                .map(|s| s.x)
                                                .unwrap_or(800);
                                            bms::sync_active_dpi(dpi_val as u32);
                                            osd_info = Some((dpi_val, clamped_idx + 1));
                                        }
                                    }
                                    if let Ok(mut shared_stage) = state.shared_active_stage.lock() {
                                        *shared_stage = Some((pid, (clamped_idx + 1) as u8));
                                    }
                                    let settings_snap = state.settings.lock().ok().map(|s| s.clone());
                                    if let Some(s) = settings_snap {
                                        if let Some((dpi_val, stg_num)) = osd_info {
                                            let stage_title = if s.language == "ja" {
                                                format!("DPI ステージ 0{stg_num}")
                                            } else {
                                                format!("DPI Stage 0{stg_num}")
                                            };
                                            osd_overlay::show_osd(
                                                s.osd_enabled,
                                                &stage_title,
                                                &format!("{dpi_val} DPI"),
                                                [255, 85, 0],
                                            );
                                        }
                                        let tel_opt = state
                                            .last_telemetry
                                            .lock()
                                            .ok()
                                            .and_then(|t| t.clone());
                                        refresh_tray_appearance(&app_handle, &s, tel_opt.as_ref());
                                    }
                                    let _ = app_handle.emit(
                                        "active-dpi-changed",
                                        &ActiveDpiChangedPayload {
                                            profile_id: pid,
                                            active_stage_index: clamped_idx,
                                        },
                                    );
                                }
                                _ => {}
                            }
                        }
                        let x11_hw_changed = any_dongle != prev_dongle || any_wired != prev_wired;
                        prev_dongle = any_dongle;
                        prev_wired = any_wired;
                        if x11_bat_updated || x11_hw_changed || x11_hydrated || tick % 10 == 0 {
                            prev_charging = Some(x11_chg);
                            prev_battery = Some(x11_pct);
                            prev_mode = Some(x11_mode);
                            if x11_bat_updated {
                                state.record_active_battery(
                                    x11_kind,
                                    x11_pct,
                                    x11_chg,
                                    x11_mode,
                                );
                            }
                            let telemetry = build_telemetry_ex(
                                active_kind_opt.as_deref().or(Some(x11_kind)),
                                x11_mode,
                                x11_chg,
                                x11_pct,
                                false,
                                x11_bat_updated,
                                x11_bat_updated,
                            );
                            if let Ok(mut lt) = state.last_telemetry.lock() {
                                *lt = Some(telemetry.clone());
                            }
                            let settings_snap = state.settings.lock().ok().map(|s| s.clone());
                            let is_ja = settings_snap
                                .as_ref()
                                .map(|s| s.language == "ja")
                                .unwrap_or(false);
                            let status_text = if telemetry.is_charging {
                                if is_ja {
                                    format!("バッテリー: {}% (充電中)", telemetry.battery_percent)
                                } else {
                                    format!("Battery: {}% (Charging)", telemetry.battery_percent)
                                }
                            } else if is_ja {
                                format!("バッテリー: {}%", telemetry.battery_percent)
                            } else {
                                format!("Battery: {}%", telemetry.battery_percent)
                            };
                            let _ = battery_menu_item.set_text(&status_text);
                            if let Some(tray) = app_handle.tray_by_id("main-tray") {
                                let _ = tray.set_tooltip(Some(&format!("MOUSE DECK — {status_text}")));
                            }
                            if let Some(s) = settings_snap {
                                refresh_tray_appearance(&app_handle, &s, Some(&telemetry));
                                let (active_hz, perf_mode) = state
                                    .last_synced_active_profile
                                    .lock()
                                    .ok()
                                    .and_then(|p| *p)
                                    .and_then(|pid| {
                                        state
                                            .last_synced_profiles
                                            .lock()
                                            .ok()
                                            .and_then(|m| m.get(&pid).map(|pr| {
                                                let hz = match x11_mode {
                                                    ConnectionMode::Wired => pr.performance.polling_rate_wired,
                                                    ConnectionMode::Wireless24G => pr.performance.polling_rate_wireless,
                                                    ConnectionMode::Bluetooth => 125,
                                                };
                                                let mode = if pr.performance.hyper_mode && pr.performance.fps20k {
                                                    "20k"
                                                } else if pr.performance.hyper_mode {
                                                    "hyper"
                                                } else {
                                                    "standard"
                                                };
                                                (hz, mode)
                                            }))
                                    })
                                    .unwrap_or((1000, "standard"));
                                if let Some(ref st) = telemetry.sensor_power_state {
                                    telemetry_upload::record_sensor_tick(st == "RUN");
                                }
                                let overlay_on = s.overlay.as_ref().map(|o| o.enabled).unwrap_or(false);
                                let taskbar_on = s.taskbar_show_battery
                                    || s.taskbar_show_dpi
                                    || s.taskbar_show_polling;
                                let t_ctx = telemetry_upload::TelemetryContext {
                                    anon_id: &s.anon_id,
                                    previous_anon_id: s.previous_anon_id.as_deref(),
                                    polling_hz: active_hz,
                                    performance_mode: perf_mode,
                                    language: &s.language,
                                    mouse_fw_version: &s.mouse_fw_version,
                                    overlay_enabled: overlay_on,
                                    taskbar_enabled: taskbar_on,
                                };
                                let on_success: Option<Box<dyn FnOnce() + Send + 'static>> =
                                    if s.previous_anon_id.is_some() {
                                        let handle_cb = app_handle.clone();
                                        Some(Box::new(move || {
                                            let st = handle_cb.state::<AppState>();
                                            commands::clear_previous_anon_id(&st);
                                        }))
                                    } else {
                                        None
                                    };
                                telemetry_upload::maybe_upload_telemetry(
                                    s.telemetry_opt_in,
                                    &telemetry,
                                    &t_ctx,
                                    on_success,
                                );
                            }
                            let _ = app_handle.emit("telemetry-updated", &telemetry);

                            if x11_bat_updated {
                                check_battery_notifications(
                                    &app_handle,
                                    &state,
                                    telemetry.battery_percent,
                                    telemetry.is_charging,
                                );
                            }
                        }
                        continue;
                    }

                    if let Ok(mut xg) = app_handle.state::<AppState>().x11_client.lock() {
                        if xg.is_some() {
                            *xg = None;
                        }
                    }

                    // CompX / BK LAMZU polling path (NORDIC 4K, CRYSTAL WIRELESS 8K, BK Atlantis)
                    if let Some(compx_kind) =
                        dev_kind.filter(|k| compx_protocol::is_compx_or_bk_device_kind(k))
                    {
                        let (compx_dongle, compx_wired) = (any_dongle, any_wired);
                        if compx_dongle || compx_wired {
                            let state = app_handle.state::<AppState>();
                            let target_mode = if compx_wired {
                                crate::hid_protocol::ConnectionMode::Wired
                            } else {
                                crate::hid_protocol::ConnectionMode::Wireless24G
                            };
                            let mut compx_stage_now: Option<usize> = None;
                            let mut compx_resolved_kind = compx_kind.to_string();
                            let bat_res = if let Ok(mut cg) = state.compx_client.lock() {
                                let need = match cg.as_ref() {
                                    None => true,
                                    Some(c) => c.info.connection_mode != target_mode,
                                };
                                if need {
                                    *cg = crate::compx_protocol::CompxHidClient::connect_with_mode(
                                        Some(target_mode),
                                    )
                                    .ok();
                                }
                                if let Some(c) = cg.as_ref() {
                                    if !c.info.device_kind.is_empty() {
                                        compx_resolved_kind = c.info.device_kind.clone();
                                    }
                                    if !state.is_in_write_cooldown(Duration::from_millis(600)) {
                                        compx_stage_now = Some(c.get_active_dpi_stage());
                                    }
                                    c.get_battery()
                                } else {
                                    None
                                }
                            } else {
                                None
                            };

                            // Software bottom-DPI emulation & live DPI sync for CompX/BK
                            if let Some(hw_idx) = compx_stage_now {
                                let pid = state
                                    .last_synced_active_profile
                                    .lock()
                                    .ok()
                                    .and_then(|p| *p)
                                    .unwrap_or(1);
                                let prev_idx = state
                                    .shared_active_stage
                                    .lock()
                                    .ok()
                                    .and_then(|s| *s)
                                    .filter(|(p, _)| *p == pid)
                                    .map(|(_, st)| st.saturating_sub(1) as usize);
                                if let Some(pi) = prev_idx {
                                    if pi != hw_idx {
                                        let cspec = crate::mouse_specs::get_spec_for_device(&compx_resolved_kind);
                                        let cached_prof = state
                                            .last_synced_profiles
                                            .lock()
                                            .ok()
                                            .and_then(|m| m.get(&pid).cloned());
                                        if let Some(mut prof) = cached_prof {
                                            let is_ja = state.settings.lock().map(|s| s.language == "ja").unwrap_or(false);
                                            if cspec.effective_bottom_dpi_mode() == Some("software")
                                                && prof.stage_count >= 2
                                                && prof.buttons.btn_dpi != "DPILoop"
                                            {
                                                let mut handled = false;
                                                let mut osd_msg: Option<(String, String, [u8; 3])> = None;
                                                if let Ok(cg) = state.compx_client.lock() {
                                                    if let Some(cc) = cg.as_ref() {
                                                        let _ = cc.set_active_dpi_stage(pi);
                                                        match prof.buttons.btn_dpi.as_str() {
                                                            "PollingRate" => {
                                                                let rates: &[u16] = match target_mode {
                                                                    ConnectionMode::Wireless24G | ConnectionMode::Bluetooth => &cspec.wireless_polling_rates,
                                                                    ConnectionMode::Wired => &cspec.wired_polling_rates,
                                                                };
                                                                let cur_hz = match target_mode {
                                                                    ConnectionMode::Wireless24G | ConnectionMode::Bluetooth => prof.performance.polling_rate_wireless,
                                                                    ConnectionMode::Wired => prof.performance.polling_rate_wired,
                                                                };
                                                                let next_hz = next_cycle_u16(rates, cur_hz, 1000);
                                                                if cc.set_polling_rate_hz(next_hz).is_ok() {
                                                                    match target_mode {
                                                                        ConnectionMode::Wireless24G | ConnectionMode::Bluetooth => {
                                                                            prof.performance.polling_rate_wireless = next_hz;
                                                                            state.remember_wireless_polling_rate(pid, next_hz);
                                                                        }
                                                                        ConnectionMode::Wired => {
                                                                            prof.performance.polling_rate_wired = next_hz;
                                                                        }
                                                                    }
                                                                    let title = if is_ja { "ポーリングレート" } else { "Polling Rate" };
                                                                    osd_msg = Some((title.to_string(), format!("{next_hz} Hz"), [255, 85, 0]));
                                                                    handled = true;
                                                                }
                                                            }
                                                            "LOD" if cspec.supports_lod => {
                                                                let next_lod = next_cycle_str(&cspec.lod_options, &prof.performance.lod, "1mm");
                                                                if cc.set_lod(&next_lod).is_ok() {
                                                                    prof.performance.lod = next_lod.clone();
                                                                    let title = if is_ja { "リフトオフ距離 (LOD)" } else { "Lift-Off Distance" };
                                                                    osd_msg = Some((title.to_string(), next_lod, [255, 85, 0]));
                                                                    handled = true;
                                                                }
                                                            }
                                                            _ => {}
                                                        }
                                                    }
                                                }
                                                if handled {
                                                    state.mark_user_write();
                                                    bms::sync_active_profile_to_bms(&prof, target_mode);
                                                    if let Ok(mut map) = state.last_synced_profiles.lock() {
                                                        map.insert(pid, prof.clone());
                                                    }
                                                    if let Some(s) = state.settings.lock().ok().map(|s| s.clone()) {
                                                        if let Some((t, v, rgb)) = osd_msg {
                                                            osd_overlay::show_osd(s.osd_enabled, &t, &v, rgb);
                                                        }
                                                        let tel_opt = state.last_telemetry.lock().ok().and_then(|t| t.clone());
                                                        refresh_tray_appearance(&app_handle, &s, tel_opt.as_ref());
                                                    }
                                                    let _ = app_handle.emit("profile-updated", &prof);
                                                }
                                            } else {
                                                // Normal DPILoop mode: sync stage to UI + OSD
                                                let clamped = hw_idx.min(prof.stage_count.saturating_sub(1) as usize);
                                                prof.active_stage_index = clamped;
                                                let dpi_val = prof.stages.get(clamped).map(|s| s.x).unwrap_or(800);
                                                bms::sync_active_dpi(dpi_val as u32);
                                                if let Ok(mut shared_stage) = state.shared_active_stage.lock() {
                                                    *shared_stage = Some((pid, (clamped + 1) as u8));
                                                }
                                                if let Ok(mut map) = state.last_synced_profiles.lock() {
                                                    map.insert(pid, prof);
                                                }
                                                if let Some(s) = state.settings.lock().ok().map(|s| s.clone()) {
                                                    let title = if is_ja {
                                                        format!("DPI ステージ 0{}", clamped + 1)
                                                    } else {
                                                        format!("DPI Stage 0{}", clamped + 1)
                                                    };
                                                    osd_overlay::show_osd(s.osd_enabled, &title, &format!("{dpi_val} DPI"), [255, 85, 0]);
                                                    let tel_opt = state.last_telemetry.lock().ok().and_then(|t| t.clone());
                                                    refresh_tray_appearance(&app_handle, &s, tel_opt.as_ref());
                                                }
                                                let _ = app_handle.emit(
                                                    "active-dpi-changed",
                                                    &ActiveDpiChangedPayload {
                                                        profile_id: pid,
                                                        active_stage_index: clamped,
                                                    },
                                                );
                                            }
                                        }
                                    }
                                }
                            }
                            let (is_charging, battery_percent, hid_ok) = match bat_res {
                                Some((chg, pct)) => (chg, pct, true),
                                None => (false, prev_battery.unwrap_or(80), false),
                            };
                            if hid_ok {
                                prev_battery = Some(battery_percent);
                                state.record_active_battery(
                                    &compx_resolved_kind,
                                    battery_percent,
                                    is_charging,
                                    target_mode,
                                );
                            }
                            let telemetry = commands::build_telemetry_ex(
                                active_kind_opt
                                    .as_deref()
                                    .or(Some(compx_resolved_kind.as_str())),
                                target_mode,
                                is_charging,
                                battery_percent,
                                false,
                                hid_ok,
                                hid_ok,
                            );
                            if let Ok(mut lt) = state.last_telemetry.lock() {
                                *lt = Some(telemetry.clone());
                            }
                            let _ = app_handle.emit("telemetry-updated", &telemetry);
                            if hid_ok {
                                check_battery_notifications(
                                    &app_handle,
                                    &state,
                                    telemetry.battery_percent,
                                    telemetry.is_charging,
                                );
                            }
                            continue;
                        }
                    }
                    if let Ok(mut cg) = app_handle.state::<AppState>().compx_client.lock() {
                        if cg.is_some() {
                            *cg = None;
                        }
                    }

                    let (aurora_kind, dongle_connected, wired_connected) =
                        (dev_kind, any_dongle, any_wired);
                    let hw_changed = dongle_connected != prev_dongle
                        || wired_connected != prev_wired
                        || device_swapped;
                    let unplugged_to_wireless = prev_wired && !wired_connected && dongle_connected;
                    let became_connected =
                        (!prev_dongle && !prev_wired) && (dongle_connected || wired_connected);
                    prev_dongle = dongle_connected;
                    prev_wired = wired_connected;

                    if wired_connected {
                        was_ever_wired = true;
                        pending_wireless_pr_restore = false;
                        pr_restore_fail_streak = 0;
                        pr_restore_wait_ticks = 0;
                    } else if dongle_connected && (unplugged_to_wireless || (hw_changed && was_ever_wired)) {
                        pending_wireless_pr_restore = true;
                        pr_restore_fail_streak = 0;
                        pr_restore_wait_ticks = 0;
                    } else if !dongle_connected {
                        pending_wireless_pr_restore = false;
                        pr_restore_fail_streak = 0;
                        pr_restore_wait_ticks = 0;
                    }

                    if hw_changed {
                        need_battery_sync = true;
                        battery_fail_streak = 0;
                        battery_retry_wait_ticks = 0;
                        if became_connected || wired_connected || unplugged_to_wireless || device_swapped {
                            need_profile_sync = true;
                            profile_sync_wait_ticks = 0;
                        }
                    }

                    let win_visible = app_handle
                        .get_webview_window("main")
                        .and_then(|w| w.is_visible().ok())
                        .unwrap_or(false);

                    // Immediate emit on USB hot-plug (only if we already have a known battery reading)
                    if hw_changed {
                        let immediate_mode = if wired_connected {
                            hid_protocol::ConnectionMode::Wired
                        } else {
                            hid_protocol::ConnectionMode::Wireless24G
                        };
                        prev_charging = Some(wired_connected);
                        prev_mode = Some(immediate_mode);
                        if let Some(known_bat) = prev_battery {
                            let immediate_tel = build_telemetry(
                                active_kind_opt.as_deref().or(aurora_kind),
                                immediate_mode,
                                wired_connected,
                                if dongle_connected || wired_connected {
                                    known_bat
                                } else {
                                    0
                                },
                            );
                            let _ = app_handle.emit("telemetry-updated", &immediate_tel);
                        } else if !dongle_connected && !wired_connected {
                            let immediate_tel = build_telemetry(
                                active_kind_opt.as_deref().or(aurora_kind),
                                immediate_mode,
                                false,
                                0,
                            );
                            let _ = app_handle.emit("telemetry-updated", &immediate_tel);
                        }
                    }

                    let state = app_handle.state::<AppState>();

                    // Yield 100% of HID bandwidth while user is actively tweaking sliders/settings
                    if !hw_changed && state.is_in_write_cooldown(Duration::from_millis(650)) {
                        continue;
                    }

                    // Check First-Packet Post-Rest Wake Anchor trigger from Raw Input thread
                    let wake_anchor = bms::take_wake_anchor_request();
                    if wake_anchor {
                        need_battery_sync = true;
                        battery_fail_streak = 0;
                        battery_retry_wait_ticks = 0;
                    }

                    // Never run DPI poll and Battery poll on the exact same 300ms tick to avoid RF command collision.
                    // Shared divisor (`BATTERY_POLL_TICK_DIVISOR = 14`, ~7.2-8.7s) matches `DEFAULT_HID_POLL_INTERVAL_MS = 8000` in `bms_core.rs`.
                    let do_battery_poll = battery_retry_wait_ticks == 0
                        && (need_battery_sync
                            || tick % crate::bms_core::BATTERY_POLL_TICK_DIVISOR == 0);
                    let do_profile_sync = need_profile_sync
                        && profile_sync_wait_ticks == 0
                        && (dongle_connected || wired_connected)
                        && !do_battery_poll;
                    let do_pr_restore =
                        pending_wireless_pr_restore && pr_restore_wait_ticks == 0 && dongle_connected && !wired_connected;
                    let do_dpi_poll =
                        (win_visible || tick % 3 == 0) && !do_battery_poll && !do_profile_sync;

                    // Periodic live BMS coulomb update every 1.2s even without RF battery poll
                    // (never starved by sleeping-mouse battery retries).
                    if !do_battery_poll && tick % 4 == 0 {
                        let updated_tel_opt = state
                            .last_telemetry
                            .lock()
                            .ok()
                            .and_then(|mut lt| lt.take())
                            .map(|prev_tel| {
                                let updated_tel = bms::enrich_telemetry_with_bms(prev_tel, false);
                                if let Ok(mut lt) = state.last_telemetry.lock() {
                                    *lt = Some(updated_tel.clone());
                                }
                                updated_tel
                            });
                        if let Some(updated_tel) = updated_tel_opt {
                            let settings_snap = state.settings.lock().ok().map(|s| s.clone());
                            if let Some(s) = settings_snap {
                                refresh_tray_appearance(&app_handle, &s, Some(&updated_tel));
                            }
                            let _ = app_handle.emit("telemetry-updated", &updated_tel);
                        }
                    }

                    if !do_dpi_poll && !do_battery_poll && !do_pr_restore && !do_profile_sync {
                        continue;
                    }

                    let mut dpi_changed_payload: Option<ActiveDpiChangedPayload> = None;
                    let mut restored_profile_payload: Option<models::ProfileConfig> = None;
                    let mut bottom_btn_osd: Option<(String, String, [u8; 3])> = None;
                    let mut got_real_battery = false;

                    let telemetry: MouseTelemetry = {
                        // Use try_lock so background polling NEVER blocks a user command!
                        let mut guard = match state.client.try_lock() {
                            Ok(g) => g,
                            Err(_) => continue,
                        };

                        if !dongle_connected && !wired_connected {
                            *guard = None;
                            need_battery_sync = false;
                            build_telemetry(
                                active_kind_opt.as_deref().or(aurora_kind),
                                hid_protocol::ConnectionMode::Wireless24G,
                                false,
                                0,
                            )
                        } else {
                            let target_mode = if wired_connected {
                                hid_protocol::ConnectionMode::Wired
                            } else {
                                hid_protocol::ConnectionMode::Wireless24G
                            };

                            let need_reconnect = match guard.as_ref() {
                                None => true,
                                Some(c) => {
                                    c.info.connection_mode != target_mode
                                        || aurora_kind.is_some_and(|k| c.info.device_kind != k)
                                }
                            };

                            if need_reconnect {
                                *guard = None;
                                *guard = if let Some(kind) =
                                    aurora_kind.or(active_kind_opt.as_deref())
                                {
                                    MayaHidClient::connect_for_kind(kind, Some(target_mode)).ok()
                                } else {
                                    MayaHidClient::connect_with_mode(Some(target_mode)).ok()
                                };
                            }

                            if let Some(client) = guard.as_ref() {
                                // When returning from Wired (forced 1000Hz) to Wireless 2.4GHz,
                                // restore the remembered wireless polling rate back onto the mouse.
                                if do_pr_restore
                                    && client.info.connection_mode == hid_protocol::ConnectionMode::Wireless24G
                                {
                                    let active_pid = client
                                        .get_profile_id()
                                        .ok()
                                        .or_else(|| {
                                            state
                                                .last_synced_active_profile
                                                .lock()
                                                .ok()
                                                .and_then(|p| *p)
                                        })
                                        .unwrap_or(cached_profile);
                                    cached_profile = active_pid;

                                    let target_hz = state
                                        .get_saved_wireless_polling_rate(active_pid)
                                        .or_else(|| {
                                            state
                                                .last_synced_profiles
                                                .lock()
                                                .ok()
                                                .and_then(|m| {
                                                    m.get(&active_pid)
                                                        .map(|p| p.performance.polling_rate_wireless)
                                                })
                                        });

                                    let restore_spec =
                                        crate::mouse_specs::get_spec_for_device(&client.info.device_kind);
                                    if let Some(hz) = target_hz.filter(|hz| {
                                        restore_spec.wireless_polling_rates.is_empty()
                                            || restore_spec.wireless_polling_rates.contains(hz)
                                    }) {
                                        if client.set_polling_rate_hz(active_pid, hz).is_ok() {
                                            pending_wireless_pr_restore = false;
                                            was_ever_wired = false;
                                            pr_restore_fail_streak = 0;
                                            pr_restore_wait_ticks = 0;
                                            let synced_in_cache = if let Ok(mut map) = state.last_synced_profiles.lock() {
                                                if let Some(prof) = map.get_mut(&active_pid) {
                                                    prof.performance.polling_rate_wireless = hz;
                                                    bms::sync_active_profile_to_bms(
                                                        prof,
                                                        hid_protocol::ConnectionMode::Wireless24G,
                                                    );
                                                    restored_profile_payload = Some(prof.clone());
                                                    true
                                                } else {
                                                    false
                                                }
                                            } else {
                                                false
                                            };
                                            if !synced_in_cache {
                                                need_profile_sync = true;
                                                profile_sync_wait_ticks = 0;
                                            }
                                        } else {
                                            pr_restore_fail_streak = pr_restore_fail_streak.saturating_add(1);
                                            pr_restore_wait_ticks = 10; // ~3s backoff
                                            if pr_restore_fail_streak >= 10 {
                                                pending_wireless_pr_restore = false;
                                            }
                                        }
                                    } else {
                                        pending_wireless_pr_restore = false;
                                        was_ever_wired = false;
                                    }
                                }

                                // Auto-sync real active profile on cold `--tray` startup, reconnect, or HW profile switch
                                if do_profile_sync {
                                    match commands::sync_active_profile_from_client(&state, client) {
                                        Ok((pid, prof)) => {
                                            cached_profile = pid;
                                            need_profile_sync = false;
                                            profile_sync_wait_ticks = 0;
                                            restored_profile_payload = Some(prof);
                                        }
                                        Err(_) => {
                                            profile_sync_wait_ticks = 10; // ~3s backoff while mouse sleeps
                                        }
                                    }
                                }

                                if do_dpi_poll {
                                    if let Ok(s) = state.shared_active_stage.lock() {
                                        if let Some((p, _)) = *s {
                                            cached_profile = p;
                                        }
                                    }
                                    if tick % 10 == 0 {
                                        if let Ok(prof) = client.get_profile_id() {
                                            if prof != cached_profile {
                                                cached_profile = prof;
                                                need_profile_sync = true;
                                                profile_sync_wait_ticks = 0;
                                            }
                                        }
                                    }
                                    let assigned_bottom = state
                                        .last_synced_profiles
                                        .lock()
                                        .ok()
                                        .and_then(|m| {
                                            m.get(&cached_profile).map(|p| p.buttons.btn_dpi.clone())
                                        })
                                        .unwrap_or_else(|| "DPILoop".to_string());

                                    match assigned_bottom.as_str() {
                                        "LOD" => {
                                            if let Ok(hw_lod) = client.get_lod(cached_profile) {
                                                let changed_prof = state
                                                    .last_synced_profiles
                                                    .lock()
                                                    .ok()
                                                    .and_then(|mut map| {
                                                        let prof = map.get_mut(&cached_profile)?;
                                                        if prof.performance.lod != hw_lod {
                                                            prof.performance.lod = hw_lod.clone();
                                                            Some(prof.clone())
                                                        } else {
                                                            None
                                                        }
                                                    });
                                                if let Some(prof) = changed_prof {
                                                    let is_ja = state
                                                        .settings
                                                        .lock()
                                                        .map(|s| s.language == "ja")
                                                        .unwrap_or(false);
                                                    let title = if is_ja {
                                                        "リフトオフ距離 (LOD)"
                                                    } else {
                                                        "Lift-Off Distance"
                                                    };
                                                    bottom_btn_osd = Some((
                                                        title.to_string(),
                                                        hw_lod,
                                                        [255, 85, 0],
                                                    ));
                                                    restored_profile_payload = Some(prof);
                                                }
                                            }
                                        }
                                        "PollingRate" => {
                                            if let Ok(hw_hz) = client.get_polling_rate_hz(cached_profile) {
                                                let conn_mode = client.info.connection_mode;
                                                let changed_prof = state
                                                    .last_synced_profiles
                                                    .lock()
                                                    .ok()
                                                    .and_then(|mut map| {
                                                        let prof = map.get_mut(&cached_profile)?;
                                                        let prev_hz = match conn_mode {
                                                            hid_protocol::ConnectionMode::Wireless24G
                                                            | hid_protocol::ConnectionMode::Bluetooth => {
                                                                prof.performance.polling_rate_wireless
                                                            }
                                                            hid_protocol::ConnectionMode::Wired => {
                                                                prof.performance.polling_rate_wired
                                                            }
                                                        };
                                                        if prev_hz != hw_hz {
                                                            match conn_mode {
                                                                hid_protocol::ConnectionMode::Wireless24G
                                                                | hid_protocol::ConnectionMode::Bluetooth => {
                                                                    prof.performance.polling_rate_wireless = hw_hz;
                                                                }
                                                                hid_protocol::ConnectionMode::Wired => {
                                                                    prof.performance.polling_rate_wired = hw_hz;
                                                                }
                                                            }
                                                            bms::sync_active_profile_to_bms(prof, conn_mode);
                                                            Some(prof.clone())
                                                        } else {
                                                            None
                                                        }
                                                    });
                                                if let Some(prof) = changed_prof {
                                                    if conn_mode == hid_protocol::ConnectionMode::Wireless24G {
                                                        state.remember_wireless_polling_rate(
                                                            cached_profile,
                                                            hw_hz,
                                                        );
                                                    }
                                                    let is_ja = state
                                                        .settings
                                                        .lock()
                                                        .map(|s| s.language == "ja")
                                                        .unwrap_or(false);
                                                    let title = if is_ja {
                                                        "ポーリングレート"
                                                    } else {
                                                        "Polling Rate"
                                                    };
                                                    bottom_btn_osd = Some((
                                                        title.to_string(),
                                                        format!("{hw_hz} Hz"),
                                                        [255, 85, 0],
                                                    ));
                                                    restored_profile_payload = Some(prof);
                                                }
                                            }
                                        }
                                        "GameMode" => {
                                            if let Ok(hw_hyper) = client.get_hyper_mode(cached_profile) {
                                                let spec = crate::mouse_specs::get_spec_for_device(
                                                    &client.info.device_kind,
                                                );
                                                let hw_20k = if spec.supports_20k_fps {
                                                    client
                                                        .get_tracking_mode_20k(cached_profile)
                                                        .unwrap_or(false)
                                                } else {
                                                    false
                                                };
                                                let conn_mode = client.info.connection_mode;
                                                let changed_prof = state
                                                    .last_synced_profiles
                                                    .lock()
                                                    .ok()
                                                    .and_then(|mut map| {
                                                        let prof = map.get_mut(&cached_profile)?;
                                                        if prof.performance.hyper_mode != hw_hyper
                                                            || prof.performance.fps20k != hw_20k
                                                        {
                                                            prof.performance.hyper_mode = hw_hyper;
                                                            prof.performance.fps20k = hw_20k;
                                                            bms::sync_active_profile_to_bms(prof, conn_mode);
                                                            Some(prof.clone())
                                                        } else {
                                                            None
                                                        }
                                                    });
                                                if let Some(prof) = changed_prof {
                                                    let is_ja = state
                                                        .settings
                                                        .lock()
                                                        .map(|s| s.language == "ja")
                                                        .unwrap_or(false);
                                                    let title = if is_ja {
                                                        "トラッキングモード"
                                                    } else {
                                                        "Tracking Mode"
                                                    };
                                                    let (label, rgb) = if hw_hyper && hw_20k {
                                                        (
                                                            if is_ja {
                                                                "20K FPS モード"
                                                            } else {
                                                                "20K FPS Mode"
                                                            },
                                                            [255, 85, 0],
                                                        )
                                                    } else if hw_hyper {
                                                        (
                                                            if is_ja {
                                                                "競技モード"
                                                            } else {
                                                                "Hyper Mode"
                                                            },
                                                            [235, 235, 242],
                                                        )
                                                    } else {
                                                        (
                                                            if is_ja {
                                                                "通常モード (オフ)"
                                                            } else {
                                                                "Standard (Off)"
                                                            },
                                                            [160, 160, 170],
                                                        )
                                                    };
                                                    bottom_btn_osd = Some((
                                                        title.to_string(),
                                                        label.to_string(),
                                                        rgb,
                                                    ));
                                                    restored_profile_payload = Some(prof);
                                                }
                                            }
                                        }
                                        _ => {
                                            if let Ok(stage_1based) =
                                                client.get_active_dpi_stage_fast(cached_profile)
                                            {
                                                let pair = (cached_profile, stage_1based);
                                                if let Ok(mut shared_stage) =
                                                    state.shared_active_stage.lock()
                                                {
                                                    if *shared_stage != Some(pair) {
                                                        let should_emit = shared_stage.is_some();
                                                        *shared_stage = Some(pair);
                                                        if should_emit {
                                                            dpi_changed_payload =
                                                                Some(ActiveDpiChangedPayload {
                                                                    profile_id: cached_profile,
                                                                    active_stage_index: stage_1based
                                                                        .saturating_sub(1)
                                                                        as usize,
                                                                });
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }

                                if do_battery_poll {
                                    let conn_mode = client.info.connection_mode;
                                    let client_kind = client.info.device_kind.clone();
                                    match client.get_battery_fast() {
                                        Ok((is_charging, battery_percent)) => {
                                            got_real_battery = true;
                                            need_battery_sync = false;
                                            battery_fail_streak = 0;
                                            battery_retry_wait_ticks = 0;
                                            build_telemetry_with_anchor(
                                                active_kind_opt
                                                    .as_deref()
                                                    .or(Some(client_kind.as_str())),
                                                conn_mode,
                                                is_charging,
                                                battery_percent,
                                                wake_anchor,
                                            )
                                        }
                                        Err(_) => {
                                            *guard = None;
                                            // Clear tight retry flag and apply exponential backoff (~2.4s -> 18s)
                                            // so sleeping/powered-off mouse never starves BMS or UI commands.
                                            need_battery_sync = false;
                                            battery_fail_streak = battery_fail_streak.saturating_add(1);
                                            let shift = battery_fail_streak.saturating_sub(1).min(3);
                                            battery_retry_wait_ticks = (8u32.saturating_mul(1u32 << shift)).min(60);
                                            build_telemetry_ex(
                                                active_kind_opt
                                                    .as_deref()
                                                    .or(Some(client_kind.as_str())),
                                                conn_mode,
                                                wired_connected,
                                                prev_battery.unwrap_or(0),
                                                wake_anchor,
                                                true,
                                                false,
                                            )
                                        }
                                    }
                                } else {
                                    build_telemetry(
                                        active_kind_opt
                                            .as_deref()
                                            .or(Some(client.info.device_kind.as_str())),
                                        client.info.connection_mode,
                                        prev_charging.unwrap_or(wired_connected),
                                        prev_battery.unwrap_or(0),
                                    )
                                }
                            } else {
                                build_telemetry(
                                    active_kind_opt.as_deref().or(aurora_kind),
                                    hid_protocol::ConnectionMode::Wireless24G,
                                    false,
                                    0,
                                )
                            }
                        }
                    };

                    if let Some(restored_prof) = restored_profile_payload {
                        let settings_snap = state.settings.lock().ok().map(|s| s.clone());
                        if let Some(s) = settings_snap {
                            if let Some((title, val, rgb)) = bottom_btn_osd {
                                osd_overlay::show_osd(s.osd_enabled, &title, &val, rgb);
                            }
                            let tel_opt = state.last_telemetry.lock().ok().and_then(|t| t.clone());
                            refresh_tray_appearance(&app_handle, &s, tel_opt.as_ref());
                        }
                        let _ = app_handle.emit("profile-updated", &restored_prof);
                    }

                    if let Some(payload) = dpi_changed_payload {
                        // Also update cached profile active_stage_index & show OSD + update taskbar
                        let mut osd_info: Option<(u16, usize)> = None;
                        if let Ok(mut map) = state.last_synced_profiles.lock() {
                            if let Some(prof) = map.get_mut(&payload.profile_id) {
                                let clamped = payload
                                    .active_stage_index
                                    .min(prof.stage_count.saturating_sub(1) as usize);
                                prof.active_stage_index = clamped;
                                let dpi_val = prof.stages.get(clamped).map(|s| s.x).unwrap_or(800);
                                bms::sync_active_dpi(dpi_val as u32);
                                osd_info = Some((dpi_val, clamped + 1));
                            }
                        }
                        let settings_snap = state.settings.lock().ok().map(|s| s.clone());
                        if let Some(s) = settings_snap {
                            if let Some((dpi_val, stg_num)) = osd_info {
                                let stage_title = if s.language == "ja" {
                                    format!("DPI ステージ 0{stg_num}")
                                } else {
                                    format!("DPI Stage 0{stg_num}")
                                };
                                osd_overlay::show_osd(
                                    s.osd_enabled,
                                    &stage_title,
                                    &format!("{dpi_val} DPI"),
                                    [255, 85, 0],
                                );
                            }
                            let tel_opt = state.last_telemetry.lock().ok().and_then(|t| t.clone());
                            refresh_tray_appearance(&app_handle, &s, tel_opt.as_ref());
                        }
                        let _ = app_handle.emit("active-dpi-changed", &payload);
                    }

                    let connected = telemetry.dongle_connected
                        || telemetry.wired_connected
                        || telemetry.bluetooth_connected;
                    if connected {
                        if got_real_battery || prev_battery.is_some() {
                            let is_ja = state
                                .settings
                                .lock()
                                .map(|s| s.language == "ja")
                                .unwrap_or(false);
                            let disp_pct = if telemetry.charge_status.as_deref() == Some("Finishing") {
                                telemetry.battery_percent.min(99)
                            } else {
                                telemetry.battery_percent
                            };
                            let status_text = if telemetry.is_charging {
                                if is_ja {
                                    format!("バッテリー: {}% (充電中)", disp_pct)
                                } else {
                                    format!("Battery: {}% (Charging)", disp_pct)
                                }
                            } else if is_ja {
                                format!("バッテリー: {}%", disp_pct)
                            } else {
                                format!("Battery: {}%", disp_pct)
                            };
                            let _ = battery_menu_item.set_text(&status_text);
                            if let Some(tray) = app_handle.tray_by_id("main-tray") {
                                let _ = tray.set_tooltip(Some(&format!("MOUSE DECK — {status_text}")));
                            }
                        }

                        if got_real_battery {
                            if let Some(ref k) = telemetry.device_kind {
                                state.record_active_battery(
                                    k,
                                    telemetry.battery_percent,
                                    telemetry.is_charging,
                                    telemetry.connection_mode,
                                );
                            }
                            if let Ok(mut lt) = state.last_telemetry.lock() {
                                *lt = Some(telemetry.clone());
                            }
                            let settings_snap = state.settings.lock().ok().map(|s| s.clone());
                            if let Some(s) = settings_snap {
                                refresh_tray_appearance(&app_handle, &s, Some(&telemetry));
                            }
                        }

                        if got_real_battery
                            && (hw_changed
                                || prev_charging != Some(telemetry.is_charging)
                                || prev_battery != Some(telemetry.battery_percent)
                                || prev_mode != Some(telemetry.connection_mode))
                        {
                            prev_charging = Some(telemetry.is_charging);
                            prev_battery = Some(telemetry.battery_percent);
                            prev_mode = Some(telemetry.connection_mode);
                            let _ = app_handle.emit("telemetry-updated", &telemetry);
                        }

                        if got_real_battery {
                            if let Ok(s) = state.settings.lock() {
                                let (active_hz, perf_mode) = state
                                    .last_synced_active_profile
                                    .lock()
                                    .ok()
                                    .and_then(|p| *p)
                                    .and_then(|pid| {
                                        state
                                            .last_synced_profiles
                                            .lock()
                                            .ok()
                                            .and_then(|m| m.get(&pid).map(|pr| {
                                                let hz = match telemetry.connection_mode {
                                                    ConnectionMode::Wired => pr.performance.polling_rate_wired,
                                                    ConnectionMode::Wireless24G => pr.performance.polling_rate_wireless,
                                                    ConnectionMode::Bluetooth => 125,
                                                };
                                                let mode = if pr.performance.hyper_mode && pr.performance.fps20k {
                                                    "20k"
                                                } else if pr.performance.hyper_mode {
                                                    "hyper"
                                                } else {
                                                    "standard"
                                                };
                                                (hz, mode)
                                            }))
                                    })
                                    .unwrap_or((1000, "standard"));
                                if let Some(ref st) = telemetry.sensor_power_state {
                                    telemetry_upload::record_sensor_tick(st == "RUN");
                                }
                                let overlay_on = s.overlay.as_ref().map(|o| o.enabled).unwrap_or(false);
                                let taskbar_on = s.taskbar_show_battery
                                    || s.taskbar_show_dpi
                                    || s.taskbar_show_polling;
                                let t_ctx = telemetry_upload::TelemetryContext {
                                    anon_id: &s.anon_id,
                                    previous_anon_id: s.previous_anon_id.as_deref(),
                                    polling_hz: active_hz,
                                    performance_mode: perf_mode,
                                    language: &s.language,
                                    mouse_fw_version: &s.mouse_fw_version,
                                    overlay_enabled: overlay_on,
                                    taskbar_enabled: taskbar_on,
                                };
                                let on_success: Option<Box<dyn FnOnce() + Send + 'static>> =
                                    if s.previous_anon_id.is_some() {
                                        let handle_cb = app_handle.clone();
                                        Some(Box::new(move || {
                                            let st = handle_cb.state::<AppState>();
                                            commands::clear_previous_anon_id(&st);
                                        }))
                                    } else {
                                        None
                                    };
                                telemetry_upload::maybe_upload_telemetry(
                                    s.telemetry_opt_in,
                                    &telemetry,
                                    &t_ctx,
                                    on_success,
                                );
                            }
                            check_battery_notifications(
                                &app_handle,
                                &state,
                                telemetry.battery_percent,
                                telemetry.is_charging,
                            );
                        }
                    } else {
                        prev_charging = None;
                        prev_battery = None;
                        prev_mode = None;
                        if let Ok(mut s) = state.shared_active_stage.lock() {
                            *s = None;
                        }
                        let is_ja = state
                            .settings
                            .lock()
                            .map(|s| s.language == "ja")
                            .unwrap_or(false);
                        let _ = battery_menu_item.set_text(if is_ja {
                            "バッテリー: 未接続"
                        } else {
                            "Battery: Disconnected"
                        });
                        if let Some(tray) = app_handle.tray_by_id("main-tray") {
                            let _ = tray.set_tooltip(Some(if is_ja {
                                "MOUSE DECK — 未接続"
                            } else {
                                "MOUSE DECK — Disconnected"
                            }));
                        }
                        if hw_changed {
                            if let Ok(mut lt) = state.last_telemetry.lock() {
                                *lt = Some(telemetry.clone());
                            }
                            let settings_snap = state.settings.lock().ok().map(|s| s.clone());
                            if let Some(s) = settings_snap {
                                refresh_tray_appearance(&app_handle, &s, Some(&telemetry));
                            }
                            let _ = app_handle.emit("telemetry-updated", &telemetry);
                        }
                    }
                }
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            match event {
                WindowEvent::Focused(true) if window.label() == "main" => {
                    trigger_throttled_update_check(window.app_handle());
                }
                WindowEvent::CloseRequested { api, .. } if window.label() == "main" => {
                    let state = window.state::<AppState>();
                    let tray_mode = state
                        .settings
                        .lock()
                        .map(|s| s.tray_resident_mode)
                        .unwrap_or(true);
                    if tray_mode {
                        let _ = window.hide();
                        if let Ok(mut hidden) = state.main_window_hidden_since.lock() {
                            *hidden = Some(Instant::now());
                        }
                        api.prevent_close();
                    } else if let Some(ov) = window
                        .app_handle()
                        .get_webview_window(overlay_window::OVERLAY_WINDOW_LABEL)
                    {
                        let _ = ov.destroy();
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_hub_state,
            commands::get_telemetry,
            commands::get_device_spec,
            commands::sync_profile_to_device,
            commands::sync_macro_slot,
            commands::update_device_settings,
            commands::factory_reset_device,
            commands::disconnect_device,
            commands::open_external_url,
            commands::get_hid_diagnostic_snapshot,
            commands::get_bms_usage_snapshot,
            commands::log_user_label,
            commands::select_bms_log_dir,
            commands::list_monitors,
            commands::set_overlay_battery_hover,
            commands::set_app_language,
            commands::check_app_update,
            commands::install_app_update,
            commands::get_collection_state,
            commands::select_collection_device,
            commands::get_pending_dongle_candidates,
            commands::get_shared_dongle_candidates,
            commands::select_dongle_candidate,
            commands::report_dongle_correction,
            commands::return_to_collection,
            commands::set_favorite_device,
            commands::remove_collection_device,
            commands::add_collection_device,
            commands::pick_collection_device_image,
            commands::save_png_image,
            commands::set_collection_device_preset_image,
            commands::clear_collection_device_image,
            commands::rescan_collection_devices,
            commands::scan_unregistered_devices,
            commands::register_detected_device,
            commands::uninstall_app,
            commands::is_dev_build,
            commands::set_account_session_token,
            commands::sync_account_user_id,
            commands::rotate_logged_out_anon_id,
            commands::get_anon_id,
            commands::set_taskbar_unread_badge,
            commands::dev_add_models_to_collection,
            commands::dev_add_all_models_to_collection,
            commands::dev_reset_collection,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            match event {
                tauri::RunEvent::ExitRequested { api, code, .. } => {
                    if code.is_none() {
                        api.prevent_exit();
                    }
                }
                tauri::RunEvent::Exit => {
                    bms::shutdown_bms();
                    if let Some(st) = app.try_state::<AppState>() {
                        let exit_hb = st
                            .settings
                            .lock()
                            .ok()
                            .map(|s| (s.telemetry_opt_in, s.anon_id.clone()));
                        if let Some((opt_in, anon_id)) = exit_hb {
                            telemetry_upload::send_offline_heartbeat_sync(opt_in, &anon_id);
                        }
                    }
                }
                _ => {}
            }
        });
}

fn next_cycle_u16(options: &[u16], current: u16, fallback: u16) -> u16 {
    if options.is_empty() {
        return fallback;
    }
    options
        .iter()
        .position(|&r| r == current)
        .map(|idx| options[(idx + 1) % options.len()])
        .unwrap_or_else(|| options.iter().copied().find(|&r| r > current).unwrap_or(options[0]))
}

fn next_cycle_str(options: &[String], current: &str, fallback: &str) -> String {
    if options.is_empty() {
        return fallback.to_string();
    }
    options
        .iter()
        .position(|s| s == current)
        .map(|idx| options[(idx + 1) % options.len()].clone())
        .unwrap_or_else(|| options[0].clone())
}

fn format_remaining_hours_jp(hours: f64) -> String {
    let clamped = if hours.is_finite() {
        hours.max(0.0)
    } else {
        0.0
    };
    let mins = (clamped * 60.0).round() as u64;
    if mins < 60 {
        if clamped > 0.0 && mins == 0 {
            "1分未満".to_string()
        } else {
            format!("約 {mins}分")
        }
    } else {
        format!("約 {clamped:.1}時間")
    }
}

fn format_remaining_hours_en(hours: f64) -> String {
    let clamped = if hours.is_finite() {
        hours.max(0.0)
    } else {
        0.0
    };
    let mins = (clamped * 60.0).round() as u64;
    if mins < 60 {
        if clamped > 0.0 && mins == 0 {
            "< 1 min".to_string()
        } else {
            format!("~{mins} min")
        }
    } else {
        format!("~{clamped:.1}h")
    }
}

fn handle_taskbar_hover(app: &tauri::AppHandle, event: TaskbarHoverEvent) {
    match event {
        TaskbarHoverEvent::BatteryLeave => {
            osd_overlay::hide_hover_card();
        }
        TaskbarHoverEvent::BatteryEnter {
            anchor_x,
            taskbar_top_y,
        } => {
            let state = app.state::<AppState>();
            let (threshold, is_ja) = state
                .settings
                .lock()
                .map(|s| (s.low_battery_threshold, s.language == "ja"))
                .unwrap_or((20, false));
            let tel_opt = state.last_telemetry.lock().ok().and_then(|t| t.clone());
            if let Some(tel) = tel_opt {
                let v_soc = tel
                    .virtual_battery_percent
                    .unwrap_or(tel.battery_percent as f64);
                let is_wired_charge_view = tel.is_charging
                    || (tel.wired_connected && tel.charge_status.as_deref() == Some("Done"));
                let (title, value, accent) = if is_wired_charge_view {
                    let status_str = tel.charge_status.as_deref();
                    let top_line = if status_str == Some("Done") {
                        let done_soc = if tel.battery_percent >= 100 { 100.0 } else { v_soc };
                        if is_ja {
                            format!("残量 {done_soc:.1}% · 充電完了")
                        } else {
                            format!("{done_soc:.1}% · Full")
                        }
                    } else if status_str == Some("Finishing") {
                        if is_ja {
                            "残量 99% · 充電中".to_string()
                        } else {
                            "99% · Charging".to_string()
                        }
                    } else if is_ja {
                        format!("残量 {v_soc:.1}% · 充電中")
                    } else {
                        format!("{v_soc:.1}% · Charging")
                    };
                    let bottom_line = if status_str == Some("Done") {
                        if is_ja { "充電完了".to_string() } else { "Fully charged".to_string() }
                    } else if status_str == Some("Finishing") && tel.estimated_charge_minutes == Some(0) {
                        if is_ja { "まもなく完了".to_string() } else { "Almost done".to_string() }
                    } else if let Some(mins) = tel.estimated_charge_minutes {
                        if mins >= 60 {
                            let h = mins / 60;
                            let m = mins % 60;
                            if is_ja {
                                if m == 0 {
                                    format!("充電完了まで 約 {h}時間")
                                } else {
                                    format!("充電完了まで 約 {h}時間 {m}分")
                                }
                            } else if m == 0 {
                                format!("Full in ~{h}h")
                            } else {
                                format!("Full in ~{h}h {m}m")
                            }
                        } else if is_ja {
                            format!("充電完了まで 約 {mins}分")
                        } else {
                            format!("Full in ~{mins} min")
                        }
                    } else if is_ja {
                        "充電完了まで 計測中".to_string()
                    } else {
                        "Full ETA: Measuring".to_string()
                    };
                    (top_line, bottom_line, [34, 197, 94])
                } else {
                    let rem_total = match tel.remaining_hours {
                        Some(h) if is_ja => format!("残量 {v_soc:.1}% · 残り{}", format_remaining_hours_jp(h)),
                        Some(h) => format!("{v_soc:.1}% · {} left", format_remaining_hours_en(h)),
                        None if is_ja => format!("残量 {v_soc:.1}% · 計測中"),
                        None => format!("{v_soc:.1}% · Measuring"),
                    };
                    let title = match bms::estimate_hours_to_threshold(threshold) {
                        Some(h) if h <= 0.001 || tel.battery_percent <= threshold => {
                            if is_ja { format!("{threshold}%以下") } else { format!("<= {threshold}%") }
                        }
                        Some(h) if is_ja => format!("{threshold}%まで {}", format_remaining_hours_jp(h)),
                        Some(h) => format!("{threshold}% in {}", format_remaining_hours_en(h)),
                        None if is_ja => format!("{threshold}%設定"),
                        None => format!("Alert at {threshold}%"),
                    };
                    let accent = if tel.battery_percent <= threshold {
                        [255, 85, 0]
                    } else {
                        [34, 197, 94]
                    };
                    (title, rem_total, accent)
                };
                osd_overlay::show_hover_card(anchor_x, taskbar_top_y, &title, &value, accent);
            }
        }
    }
}

fn handle_taskbar_click(app: &tauri::AppHandle, action: TaskbarClickAction) {
    let state = app.state::<AppState>();
    let osd_enabled = state
        .settings
        .lock()
        .map(|s| s.osd_enabled)
        .unwrap_or(true);

    if action == TaskbarClickAction::ClickBattery {
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.show();
            let _ = win.unminimize();
            let _ = win.set_focus();
        }
        return;
    }

    let pid = state
        .last_synced_active_profile
        .lock()
        .ok()
        .and_then(|p| *p)
        .unwrap_or(1);

    let conn_mode = state
        .last_telemetry
        .lock()
        .ok()
        .and_then(|t| t.as_ref().map(|x| x.connection_mode))
        .unwrap_or(ConnectionMode::Wireless24G);

    let is_ja = state
        .settings
        .lock()
        .map(|s| s.language == "ja")
        .unwrap_or(false);

    // Fast-path: resolve device_kind from already-connected client or last_telemetry (0ms)
    // instead of running a slow 150-300ms full Windows USB HID enumeration on every taskbar click.
    let active_kind_opt = state.active_device_kind();
    let cached_kind: Option<String> = active_kind_opt
        .as_deref()
        .and_then(|ak| {
            if compx_protocol::is_compx_or_bk_device_kind(ak) {
                state
                    .compx_client
                    .lock()
                    .ok()
                    .and_then(|g| g.is_some().then(|| ak.to_string()))
            } else if x11_protocol::is_beken_x11_device_kind(ak) {
                state
                    .x11_client
                    .lock()
                    .ok()
                    .and_then(|g| g.is_some().then(|| ak.to_string()))
            } else {
                state
                    .client
                    .lock()
                    .ok()
                    .and_then(|g| g.is_some().then(|| ak.to_string()))
            }
        })
        .or_else(|| {
            state
                .last_telemetry
                .lock()
                .ok()
                .and_then(|t| t.as_ref().and_then(|x| x.device_kind.clone()))
        });
    let resolved_kind_str: String = match cached_kind {
        Some(k) => k,
        None => {
            let (kind, _, _) =
                commands::detect_any_connected_hardware_for_active(active_kind_opt.as_deref());
            match kind {
                Some(k) => k.to_string(),
                None => return,
            }
        }
    };
    let dev_kind = resolved_kind_str.as_str();
    let is_x11 = x11_protocol::is_beken_x11_device_kind(dev_kind);
    let is_compx = compx_protocol::is_compx_or_bk_device_kind(dev_kind);
    let spec = crate::mouse_specs::get_spec_for_device(dev_kind);

    enum PendingHidWrite {
        Mode { hyper: bool, fps20k: bool },
        Dpi { next_idx: usize, active_1based: u8 },
        Polling { next_hz: u16 },
    }

    // Atomically compute next profile state & commit optimistic cache update BEFORE HID I/O
    // so rapid clicks stay ordered and taskbar/OSD/overlay update instantaneously (<1ms).
    let (prev_prof, updated_prof, pending_write, osd_msg) = {
        let Ok(mut map) = state.last_synced_profiles.lock() else {
            return;
        };
        let Some(prev_prof) = map.get(&pid).cloned() else {
            return;
        };
        let mut next_prof = prev_prof.clone();
        let (pending, osd) = match action {
            TaskbarClickAction::CycleMode => {
                if is_x11 || is_compx || !spec.supports_hyper_mode {
                    return;
                }
                let (next_hyper, next_20k, label, rgb) = if !next_prof.performance.hyper_mode {
                    (
                        true,
                        false,
                        if is_ja { "競技モード" } else { "Hyper Mode" },
                        [235, 235, 242],
                    )
                } else if spec.supports_20k_fps && !next_prof.performance.fps20k {
                    (
                        true,
                        true,
                        if is_ja { "20K FPS モード" } else { "20K FPS Mode" },
                        [255, 85, 0],
                    )
                } else {
                    (
                        false,
                        false,
                        if is_ja {
                            "通常モード (オフ)"
                        } else {
                            "Standard (Off)"
                        },
                        [160, 160, 170],
                    )
                };
                next_prof.performance.hyper_mode = next_hyper;
                next_prof.performance.fps20k = next_20k;
                let mode_title = if is_ja {
                    "トラッキングモード"
                } else {
                    "Tracking Mode"
                };
                (
                    PendingHidWrite::Mode {
                        hyper: next_hyper,
                        fps20k: next_20k,
                    },
                    Some((mode_title.to_string(), label.to_string(), rgb)),
                )
            }
            TaskbarClickAction::CycleDpi => {
                let cnt = next_prof.stage_count.clamp(1, 5) as usize;
                let next_idx = (next_prof.active_stage_index + 1) % cnt;
                let active_1based = (next_idx + 1) as u8;
                next_prof.active_stage_index = next_idx;
                let dpi_val = next_prof.stages.get(next_idx).map(|s| s.x).unwrap_or(800);
                let dpi_title = if is_ja {
                    format!("DPI ステージ 0{active_1based}")
                } else {
                    format!("DPI Stage 0{active_1based}")
                };
                (
                    PendingHidWrite::Dpi {
                        next_idx,
                        active_1based,
                    },
                    Some((dpi_title, format!("{dpi_val} DPI"), [255, 85, 0])),
                )
            }
            TaskbarClickAction::CyclePollingRate => {
                let (rates, current_hz): (&[u16], u16) = if is_x11 {
                    let cur = match conn_mode {
                        ConnectionMode::Wireless24G | ConnectionMode::Bluetooth => {
                            next_prof.performance.polling_rate_wireless
                        }
                        ConnectionMode::Wired => next_prof.performance.polling_rate_wired,
                    };
                    (&[125, 250, 500, 1000], cur)
                } else {
                    match conn_mode {
                        ConnectionMode::Wireless24G | ConnectionMode::Bluetooth => (
                            if spec.wireless_polling_rates.is_empty() {
                                if is_compx {
                                    &[125, 250, 500, 1000]
                                } else {
                                    &[125, 250, 500, 1000, 2000, 4000, 8000]
                                }
                            } else {
                                spec.wireless_polling_rates.as_slice()
                            },
                            next_prof.performance.polling_rate_wireless,
                        ),
                        ConnectionMode::Wired => (
                            if spec.wired_polling_rates.is_empty() {
                                &[125, 250, 500, 1000]
                            } else {
                                spec.wired_polling_rates.as_slice()
                            },
                            next_prof.performance.polling_rate_wired,
                        ),
                    }
                };
                let next_hz = rates
                    .iter()
                    .position(|&r| r == current_hz)
                    .map(|idx| rates[(idx + 1) % rates.len()])
                    .unwrap_or_else(|| {
                        rates
                            .iter()
                            .copied()
                            .find(|&r| r > current_hz)
                            .unwrap_or(rates[0])
                    });
                if is_x11 {
                    next_prof.performance.polling_rate_wireless = next_hz;
                    next_prof.performance.polling_rate_wired = next_hz;
                } else {
                    match conn_mode {
                        ConnectionMode::Wireless24G | ConnectionMode::Bluetooth => {
                            next_prof.performance.polling_rate_wireless = next_hz;
                        }
                        ConnectionMode::Wired => {
                            next_prof.performance.polling_rate_wired = next_hz;
                        }
                    }
                }
                let pr_title = if is_ja {
                    "ポーリングレート"
                } else {
                    "Polling Rate"
                };
                (
                    PendingHidWrite::Polling { next_hz },
                    Some((pr_title.to_string(), format!("{next_hz} Hz"), [255, 85, 0])),
                )
            }
            TaskbarClickAction::ClickBattery => return,
        };
        map.insert(pid, next_prof.clone());
        (prev_prof, next_prof, pending, osd)
    };

    // Optimistically update shared state, taskbar strip, OSD, overlay, and main window immediately.
    state.mark_user_write();
    match pending_write {
        PendingHidWrite::Dpi {
            next_idx,
            active_1based,
        } => {
            if let Ok(mut s) = state.shared_active_stage.lock() {
                *s = Some((pid, active_1based));
            }
            let _ = app.emit(
                "active-dpi-changed",
                &ActiveDpiChangedPayload {
                    profile_id: pid,
                    active_stage_index: next_idx,
                },
            );
        }
        PendingHidWrite::Polling { next_hz } => {
            if conn_mode == ConnectionMode::Wireless24G
                || (is_compx && conn_mode == ConnectionMode::Bluetooth)
            {
                state.remember_wireless_polling_rate(pid, next_hz);
            }
        }
        PendingHidWrite::Mode { .. } => {}
    }

    bms::sync_active_profile_to_bms(&updated_prof, conn_mode);
    if let Some((title, val, rgb)) = osd_msg {
        osd_overlay::show_osd(osd_enabled, &title, &val, rgb);
    }

    let updated_tel_opt = state
        .last_telemetry
        .lock()
        .ok()
        .and_then(|mut lt| lt.take())
        .map(|prev_tel| {
            let updated_tel = bms::enrich_telemetry_with_bms(prev_tel, false);
            if let Ok(mut lt) = state.last_telemetry.lock() {
                *lt = Some(updated_tel.clone());
            }
            updated_tel
        });
    if let Some(updated_tel) = updated_tel_opt {
        let settings_snap = state.settings.lock().ok().map(|s| s.clone());
        if let Some(s) = settings_snap {
            refresh_tray_appearance(app, &s, Some(&updated_tel));
        }
        let _ = app.emit("telemetry-updated", &updated_tel);
    }
    let _ = app.emit("profile-updated", &updated_prof);

    // Perform the actual HID write immediately after UI/taskbar feedback.
    let write_ok = if is_x11 {
        if let Ok(mut xguard) = state.x11_client.lock() {
            if xguard.is_none() {
                *xguard = x11_protocol::X11HidClient::connect_with_mode(Some(conn_mode)).ok();
            }
            if let Some(xclient) = xguard.as_ref() {
                let res = match pending_write {
                    PendingHidWrite::Dpi { .. } => xclient.set_dpi_profile(&updated_prof),
                    PendingHidWrite::Polling { next_hz } => xclient.set_polling_rate_hz(pid, next_hz),
                    PendingHidWrite::Mode { .. } => Ok(()),
                };
                if res.is_err() {
                    *xguard = None;
                }
                res.is_ok()
            } else {
                false
            }
        } else {
            false
        }
    } else if is_compx {
        if let Ok(mut cguard) = state.compx_client.lock() {
            if cguard.is_none() {
                *cguard = compx_protocol::CompxHidClient::connect_with_mode(Some(conn_mode)).ok();
            }
            if let Some(cclient) = cguard.as_ref() {
                let res = match pending_write {
                    PendingHidWrite::Dpi { next_idx, .. } => cclient.set_active_dpi_stage(next_idx),
                    PendingHidWrite::Polling { next_hz } => cclient.set_polling_rate_hz(next_hz),
                    PendingHidWrite::Mode { .. } => Ok(()),
                };
                if res.is_err() {
                    *cguard = None;
                }
                res.is_ok()
            } else {
                false
            }
        } else {
            false
        }
    } else if let Ok(mut guard) = state.client.lock() {
        if guard.is_none() {
            *guard = MayaHidClient::connect_for_kind(dev_kind, Some(conn_mode))
                .or_else(|_| MayaHidClient::connect_with_mode(Some(conn_mode)))
                .ok();
        }
        if let Some(client) = guard.as_ref() {
            let res = match pending_write {
                PendingHidWrite::Mode { hyper, fps20k } => {
                    let ok = client.set_hyper_mode(pid, hyper).is_ok()
                        && (!spec.supports_20k_fps
                            || client.set_tracking_mode_20k(pid, fps20k).is_ok());
                    if ok {
                        Ok(())
                    } else {
                        Err("failed to write tracking mode".to_string())
                    }
                }
                PendingHidWrite::Dpi { active_1based, .. } => {
                    client.set_active_dpi_stage(pid, active_1based)
                }
                PendingHidWrite::Polling { next_hz } => client.set_polling_rate_hz(pid, next_hz),
            };
            if res.is_err() {
                *guard = None;
            }
            res.is_ok()
        } else {
            false
        }
    } else {
        false
    };

    state.mark_user_write();

    // Roll back optimistic state only if HID write failed and no newer click has superseded it.
    if !write_ok {
        let rolled_back = if let Ok(mut map) = state.last_synced_profiles.lock() {
            if map.get(&pid) == Some(&updated_prof) {
                map.insert(pid, prev_prof.clone());
                true
            } else {
                false
            }
        } else {
            false
        };
        if rolled_back {
            bms::sync_active_profile_to_bms(&prev_prof, conn_mode);
            if let Ok(mut s) = state.shared_active_stage.lock() {
                *s = Some((pid, (prev_prof.active_stage_index + 1) as u8));
            }
            let settings_snap = state.settings.lock().ok().map(|s| s.clone());
            let tel_opt = state.last_telemetry.lock().ok().and_then(|t| t.clone());
            if let Some(s) = settings_snap {
                refresh_tray_appearance(app, &s, tel_opt.as_ref());
            }
            let _ = app.emit("profile-updated", &prev_prof);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::format_remaining_hours_jp;

    #[test]
    fn format_remaining_hours_jp_matches_frontend_contract() {
        assert_eq!(format_remaining_hours_jp(0.0), "約 0分");
        assert_eq!(format_remaining_hours_jp(-1.0), "約 0分");
        assert_eq!(format_remaining_hours_jp(f64::NAN), "約 0分");
        assert_eq!(format_remaining_hours_jp(0.004), "1分未満");
        assert_eq!(format_remaining_hours_jp(0.2), "約 12分");
        assert_eq!(format_remaining_hours_jp(17.0 / 60.0), "約 17分");
        assert_eq!(format_remaining_hours_jp(59.0 / 60.0), "約 59分");
        assert_eq!(format_remaining_hours_jp(59.6 / 60.0), "約 1.0時間");
        assert_eq!(format_remaining_hours_jp(1.0), "約 1.0時間");
        assert_eq!(format_remaining_hours_jp(12.34), "約 12.3時間");
    }
}
