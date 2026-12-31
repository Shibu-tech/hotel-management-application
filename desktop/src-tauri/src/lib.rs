use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager};

#[cfg(desktop)]
use tauri::{PhysicalPosition, WebviewUrl, WebviewWindowBuilder};
#[cfg(desktop)]
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
#[cfg(desktop)]
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
#[cfg(desktop)]
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as AutostartManagerExt};

#[cfg(desktop)]
const TOAST_WINDOW_LABEL: &str = "toast";
#[cfg(desktop)]
const TOAST_WIDTH_LOGICAL: f64 = 404.0;
#[cfg(desktop)]
const TOAST_HEIGHT_LOGICAL: f64 = 168.0;
#[cfg(desktop)]
const TOAST_MARGIN_LOGICAL: f64 = 12.0;

struct DesktopState {
    quitting: AtomicBool,
    notifications_muted: AtomicBool,
    toast_ready: AtomicBool,
    pending_notification_action: Mutex<Option<String>>,
    pending_toast_data: Mutex<Option<String>>,
}

impl Default for DesktopState {
    fn default() -> Self {
        Self {
            quitting: AtomicBool::new(false),
            notifications_muted: AtomicBool::new(false),
            toast_ready: AtomicBool::new(false),
            pending_notification_action: Mutex::new(None),
            pending_toast_data: Mutex::new(None),
        }
    }
}

fn show_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[cfg(windows)]
fn register_windows_app_id(identifier: &str, display_name: &str) {
    use winreg::RegKey;
    use winreg::enums::HKEY_CURRENT_USER;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let aumid_path = format!(r"Software\Classes\AppUserModelId\{identifier}");
    match hkcu.create_subkey(&aumid_path) {
        Ok((key, _)) => {
            let _ = key.set_value("DisplayName", &display_name);
            let _ = key.set_value("ShowInSettings", &1u32);
            if let Ok(exe) = tauri::utils::platform::current_exe() {
                let exe_str = exe.display().to_string();
                let _ = key.set_value("IconUri", &exe_str);
            }
            log::info!("Registered Windows AppUserModelId: {identifier}");
        }
        Err(err) => {
            log::warn!("Failed to register Windows AppUserModelId ({identifier}): {err}");
        }
    }

    // Ensure banner + Action Center entries exist on Windows 10/11 without overriding user opt-out.
    let settings_path =
        format!(r"Software\Microsoft\Windows\CurrentVersion\Notifications\Settings\{identifier}");
    if let Ok((key, _)) = hkcu.create_subkey(&settings_path) {
        if key.get_value::<u32, _>("Enabled").is_err() {
            let _ = key.set_value("Enabled", &1u32);
        }
        if key.get_value::<u32, _>("ShowBanner").is_err() {
            let _ = key.set_value("ShowBanner", &1u32);
        }
        if key.get_value::<u32, _>("ShowInActionCenter").is_err() {
            let _ = key.set_value("ShowInActionCenter", &1u32);
        }
    }
}

#[tauri::command]
fn get_windows_notification_status(app: tauri::AppHandle) -> String {
    #[cfg(windows)]
    {
        use winreg::RegKey;
        use winreg::enums::HKEY_CURRENT_USER;

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        if let Ok(push_key) = hkcu.open_subkey(r"Software\Microsoft\Windows\CurrentVersion\PushNotifications") {
            if let Ok(toast_enabled) = push_key.get_value::<u32, _>("ToastEnabled") {
                if toast_enabled == 0 {
                    return "denied".to_string();
                }
            }
        }

        let identifier = &app.config().identifier;
        let settings_path =
            format!(r"Software\Microsoft\Windows\CurrentVersion\Notifications\Settings\{identifier}");
        if let Ok(key) = hkcu.open_subkey(&settings_path) {
            if let Ok(enabled) = key.get_value::<u32, _>("Enabled") {
                if enabled == 0 {
                    return "denied".to_string();
                }
            }
        }
        return "granted".to_string();
    }

    #[cfg(not(windows))]
    {
        let _ = app;
        "granted".to_string()
    }
}

#[tauri::command]
fn take_pending_notification_action(state: tauri::State<'_, DesktopState>) -> Option<String> {
    if let Ok(mut guard) = state.pending_notification_action.lock() {
        return guard.take();
    }
    None
}

#[tauri::command]
fn get_desktop_notifications_muted(state: tauri::State<'_, DesktopState>) -> bool {
    state.notifications_muted.load(Ordering::Relaxed)
}

#[tauri::command]
fn mark_desktop_toast_ready(state: tauri::State<'_, DesktopState>) {
    state.toast_ready.store(true, Ordering::Relaxed);
}

#[tauri::command]
fn take_pending_toast_data(state: tauri::State<'_, DesktopState>) -> Option<String> {
    if let Ok(mut guard) = state.pending_toast_data.lock() {
        return guard.take();
    }
    None
}

#[tauri::command]
fn is_main_window_attention_needed(app: tauri::AppHandle) -> bool {
    if let Some(window) = app.get_webview_window("main") {
        let visible = window.is_visible().unwrap_or(false);
        let minimized = window.is_minimized().unwrap_or(false);
        let focused = window.is_focused().unwrap_or(false);
        return !visible || minimized || !focused;
    }
    true
}

#[cfg(desktop)]
fn position_toast_window_bottom_right(app: &tauri::AppHandle, toast_win: &tauri::WebviewWindow) {
    if let Ok(Some(monitor)) = app.primary_monitor() {
        let work_area = monitor.work_area();
        let scale = monitor.scale_factor();
        let toast_w = (TOAST_WIDTH_LOGICAL * scale).round() as i32;
        let toast_h = (TOAST_HEIGHT_LOGICAL * scale).round() as i32;
        let margin = (TOAST_MARGIN_LOGICAL * scale).round() as i32;

        let x = work_area.position.x + work_area.size.width as i32 - toast_w - margin;
        let y = work_area.position.y + work_area.size.height as i32 - toast_h - margin;
        let _ = toast_win.set_position(PhysicalPosition::new(x, y));
    }
}

#[cfg(desktop)]
fn ensure_toast_window(app: &tauri::AppHandle) -> Option<tauri::WebviewWindow> {
    if let Some(existing) = app.get_webview_window(TOAST_WINDOW_LABEL) {
        return Some(existing);
    }

    let builder = WebviewWindowBuilder::new(
        app,
        TOAST_WINDOW_LABEL,
        WebviewUrl::App("desktop-toast".into()),
    )
    .title("HelloReception Notification")
    .inner_size(TOAST_WIDTH_LOGICAL, TOAST_HEIGHT_LOGICAL)
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(false)
    .focused(false)
    .visible(false)
    .shadow(false);

    match builder.build() {
        Ok(win) => {
            position_toast_window_bottom_right(app, &win);
            Some(win)
        }
        Err(err) => {
            log::warn!("Failed to create floating desktop toast window: {err}");
            None
        }
    }
}

#[tauri::command]
fn show_desktop_toast(
    app: tauri::AppHandle,
    state: tauri::State<'_, DesktopState>,
    payload_json: String,
) -> bool {
    #[cfg(desktop)]
    {
        let Some(toast_win) = ensure_toast_window(&app) else {
            return false;
        };

        if let Ok(mut guard) = state.pending_toast_data.lock() {
            *guard = Some(payload_json.clone());
        }

        // Only display the custom floating toast window once its WebView route has loaded.
        // If not ready yet (e.g., offline or older remote deploy), caller falls back to native OS toast.
        if !state.toast_ready.load(Ordering::Relaxed) {
            log::info!("Floating desktop toast window not ready yet; falling back to native Windows toast.");
            return false;
        }

        position_toast_window_bottom_right(&app, &toast_win);
        let _ = app.emit_to(TOAST_WINDOW_LABEL, "desktop-toast-data", payload_json);
        let _ = toast_win.show();
        // Re-assert always-on-top after show so the toast stays above maximized/full-screen windows.
        let _ = toast_win.set_always_on_top(true);
        return true;
    }

    #[cfg(not(desktop))]
    {
        let _ = (app, state, payload_json);
        false
    }
}

#[tauri::command]
fn hide_desktop_toast(app: tauri::AppHandle) {
    #[cfg(desktop)]
    {
        if let Some(toast_win) = app.get_webview_window(TOAST_WINDOW_LABEL) {
            let _ = toast_win.hide();
        }
    }
    #[cfg(not(desktop))]
    {
        let _ = app;
    }
}

#[tauri::command]
fn click_desktop_toast(
    app: tauri::AppHandle,
    state: tauri::State<'_, DesktopState>,
    action_payload: Option<String>,
) {
    #[cfg(desktop)]
    {
        if let Some(toast_win) = app.get_webview_window(TOAST_WINDOW_LABEL) {
            let _ = toast_win.hide();
        }
    }
    show_main_window(&app);
    if let Some(payload) = action_payload {
        if let Ok(mut guard) = state.pending_notification_action.lock() {
            *guard = Some(payload.clone());
        }
        let _ = app.emit_to("main", "desktop-notification-clicked", payload);
    }
}

#[cfg(desktop)]
fn setup_system_tray(app: &tauri::AppHandle) -> tauri::Result<()> {
    let state = app.state::<DesktopState>();
    let muted = state.notifications_muted.load(Ordering::Relaxed);
    let autostart_enabled = app.autolaunch().is_enabled().unwrap_or(false);

    let open_item = MenuItem::with_id(app, "open", "Open HelloReception", true, None::<&str>)?;
    let mute_item = CheckMenuItem::with_id(app, "mute", "Mute Notifications", true, muted, None::<&str>)?;
    let autostart_item = CheckMenuItem::with_id(
        app,
        "autostart",
        "Launch on Windows Startup",
        true,
        autostart_enabled,
        None::<&str>,
    )?;
    let separator = PredefinedMenuItem::separator(app)?;
    let exit_item = MenuItem::with_id(app, "exit", "Exit HelloReception", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[&open_item, &mute_item, &autostart_item, &separator, &exit_item],
    )?;

    let mute_handle = mute_item.clone();
    let autostart_handle = autostart_item.clone();

    let mut tray_builder = TrayIconBuilder::with_id("main-tray")
        .tooltip("HelloReception - Hotel Management")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id.as_ref() {
            "open" => {
                show_main_window(app);
            }
            "mute" => {
                let state = app.state::<DesktopState>();
                let next = !state.notifications_muted.load(Ordering::Relaxed);
                state.notifications_muted.store(next, Ordering::Relaxed);
                let _ = mute_handle.set_checked(next);
                let _ = app.emit("desktop-notifications-muted-changed", next);
                log::info!(
                    "HelloReception desktop notifications {}.",
                    if next { "muted" } else { "unmuted" }
                );
            }
            "autostart" => {
                let manager = app.autolaunch();
                let currently_enabled = manager.is_enabled().unwrap_or(false);
                let result = if currently_enabled {
                    manager.disable()
                } else {
                    manager.enable()
                };
                match result {
                    Ok(()) => {
                        let now_enabled = !currently_enabled;
                        let _ = autostart_handle.set_checked(now_enabled);
                        log::info!(
                            "HelloReception launch on startup {}.",
                            if now_enabled { "enabled" } else { "disabled" }
                        );
                    }
                    Err(err) => {
                        let _ = autostart_handle.set_checked(currently_enabled);
                        log::warn!("Failed to toggle launch on startup: {err}");
                    }
                }
            }
            "exit" | "quit" => {
                log::info!("Exiting HelloReception via system tray menu.");
                app.state::<DesktopState>()
                    .quitting
                    .store(true, Ordering::Relaxed);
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
                show_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        tray_builder = tray_builder.icon(icon);
    }

    tray_builder.build(app)?;
    Ok(())
}

#[tauri::command]
fn send_windows_toast(
    app: tauri::AppHandle,
    state: tauri::State<'_, DesktopState>,
    title: String,
    body: String,
    silent: Option<bool>,
    action_payload: Option<String>,
) -> Result<(), String> {
    let tray_muted = state.notifications_muted.load(Ordering::Relaxed);
    let is_silent = tray_muted || silent.unwrap_or(false);

    #[cfg(windows)]
    {
        use tauri_winrt_notification::{Duration, Sound, Toast};

        let identifier = app.config().identifier.clone();
        let app_handle = app.clone();
        let click_payload = action_payload.clone();

        let mut toast = Toast::new(&identifier)
            .title(&title)
            .text1(&body)
            .duration(Duration::Short)
            .on_activated(move |_arg| {
                log::info!("Desktop notification clicked; restoring HelloReception window.");
                show_main_window(&app_handle);
                if let Some(payload) = click_payload.clone() {
                    if let Ok(mut guard) = app_handle
                        .state::<DesktopState>()
                        .pending_notification_action
                        .lock()
                    {
                        *guard = Some(payload.clone());
                    }
                    let _ = app_handle.emit("desktop-notification-clicked", payload);
                }
                Ok(())
            });

        toast = if is_silent {
            toast.sound(None)
        } else {
            toast.sound(Some(Sound::Default))
        };

        return toast.show().map_err(|err| {
            let msg = format!("WinRT toast failed for {identifier}: {err}");
            log::error!("{msg}");
            msg
        });
    }

    #[cfg(not(windows))]
    {
        use tauri_plugin_notification::NotificationExt;
        let _ = (is_silent, action_payload);
        app.notification()
            .builder()
            .title(title)
            .body(body)
            .show()
            .map_err(|err| err.to_string())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    // Must be registered first so a second launch focuses the existing window and exits.
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            log::info!("Second instance detected; focusing existing HelloReception window.");
            show_main_window(app);
        }));
        // Defaults to disabled: we never call `enable()` automatically on startup.
        builder = builder.plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None,
        ));
        builder = builder
            .plugin(tauri_plugin_updater::Builder::new().build())
            .plugin(tauri_plugin_process::init());
    }

    builder
        .manage(DesktopState::default())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            send_windows_toast,
            take_pending_notification_action,
            get_windows_notification_status,
            get_desktop_notifications_muted,
            show_desktop_toast,
            hide_desktop_toast,
            click_desktop_toast,
            take_pending_toast_data,
            mark_desktop_toast_ready,
            is_main_window_attention_needed
        ])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let is_quitting = window
                    .app_handle()
                    .state::<DesktopState>()
                    .quitting
                    .load(Ordering::Relaxed);
                if !is_quitting {
                    api.prevent_close();
                    let _ = window.hide();
                    #[cfg(desktop)]
                    if window.label() == "main" {
                        log::info!("HelloReception window hidden to system tray.");
                    }
                }
            }
        })
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            #[cfg(windows)]
            {
                let identifier = app.config().identifier.clone();
                let name = app
                    .config()
                    .product_name
                    .clone()
                    .unwrap_or_else(|| "HelloReception".to_string());
                register_windows_app_id(&identifier, &name);
            }

            #[cfg(desktop)]
            {
                setup_system_tray(app.handle())?;
                let _ = ensure_toast_window(app.handle());
            }

            log::info!(
                "HelloReception desktop ready (single-instance, notifications, system tray, autostart, updater)."
            );
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
