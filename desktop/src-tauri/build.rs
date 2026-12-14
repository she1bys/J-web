fn main() {
    // The app's own commands, so tuckzed.com may be allowed to call them (capabilities/site.json).
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(&["update_app", "uninstall_app", "notify", "autostart", "discord_presence"])),
    )
    .expect("tauri build failed");
}
