fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&[
                "send_windows_toast",
                "take_pending_notification_action",
                "get_windows_notification_status",
                "get_desktop_notifications_muted",
                "show_desktop_toast",
                "hide_desktop_toast",
                "click_desktop_toast",
                "take_pending_toast_data",
                "mark_desktop_toast_ready",
                "is_main_window_attention_needed",
            ]),
        ),
    )
    .expect("failed to run tauri-build");
}
