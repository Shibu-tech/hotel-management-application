fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&[
                "send_windows_toast",
                "take_pending_notification_action",
                "get_windows_notification_status",
                "get_desktop_notifications_muted",
            ]),
        ),
    )
    .expect("failed to run tauri-build");
}
