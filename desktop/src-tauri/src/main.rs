//! tuckzed. for Windows: the platform in a window of its own.
//!
//! The window shows tuckzed.com itself, so the app is always the site as it is now: every game,
//! your account, friends, parties and the controller, with nothing to update by hand. What the app
//! adds is the window: it starts maximised and comes back where you left it, F11 makes it full
//! screen, opening it again brings back the one that's open, and links to other sites open in
//! your browser (links that ask for a new window of tuckzed's own open in this one).
//!
//! The site can also ask the app for two things (and only tuckzed.com can: capabilities/site.json):
//! `update_app`, when the site has a newer app than this one: it fetches the installer from
//! tuckzed.com, closes the app, and the installer puts the new one in and opens it again; and
//! `uninstall_app`, from Settings: Windows' own uninstaller for it. The page is told it's in the app (`window.__TUCKZED_APP__`), so it doesn't offer
//! the app's download, and opens games here rather than in new windows.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::webview::NewWindowResponse;
use tauri::{Manager, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

const SITE: &str = "https://tuckzed.com/";
const HOSTS: [&str; 2] = ["tuckzed.com", "www.tuckzed.com"];
/// Where a new version of the app comes from (fixed: the page can't point it anywhere else).
const INSTALLER: &str = "https://tuckzed.com/download/tuckzed-setup.exe";

/// Run in every page the window opens, before the page's own scripts.
const INIT: &str = r#"
(() => {
  // F11: full screen and back (the window's, not just the page's)
  const call = (cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args);
  addEventListener("keydown", async e => {
    if (e.key !== "F11" || e.repeat) return;
    e.preventDefault();
    try {
      const on = await call("plugin:window|is_fullscreen", { label: "main" });
      await call("plugin:window|set_fullscreen", { label: "main", value: !on });
    } catch {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen?.();
    }
  }, true);
})();
"#;

/// A command run without a console window flashing up.
fn quiet(program: impl AsRef<std::ffi::OsStr>) -> std::process::Command {
    #[allow(unused_mut)]
    let mut cmd = std::process::Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    cmd
}

/// Fetch the newest installer and run it in its quiet mode: a small progress window, the app
/// closed while it installs, and opened again after (`/P /UPDATE /R`).
#[tauri::command]
async fn update_app(app: tauri::AppHandle) -> Result<(), String> {
    let file = std::env::temp_dir().join("tuckzed-update-setup.exe");
    let _ = std::fs::remove_file(&file);
    let got = tauri::async_runtime::spawn_blocking({
        let file = file.clone();
        move || quiet("curl.exe").args(["-fsSL", "--retry", "2", "-o"]).arg(&file).arg(INSTALLER).status()
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| format!("couldn't download the update: {e}"))?;
    if !got.success() {
        return Err("couldn't download the update".into());
    }
    // (a Windows program, and not an error page)
    let head = std::fs::read(&file).map_err(|e| e.to_string())?;
    if head.len() < 200_000 || &head[..2] != b"MZ" {
        return Err("the update didn't download properly".into());
    }
    quiet(&file).args(["/P", "/UPDATE", "/R"]).spawn().map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}

/// Windows' uninstaller for the app (it asks first, and offers to remove its data too).
#[tauri::command]
fn uninstall_app(app: tauri::AppHandle) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let uninstaller = exe.parent().ok_or("no install folder")?.join("uninstall.exe");
    if !uninstaller.exists() {
        return Err("Uninstall it from Windows Settings: Apps, Installed apps, tuckzed.".into());
    }
    std::process::Command::new(uninstaller).spawn().map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}

fn ours(url: &Url) -> bool {
    match url.scheme() {
        "https" | "http" => url.host_str().is_some_and(|h| HOSTS.contains(&h)),
        // (the page's own pictures, sounds and blank frames)
        "about" | "blob" | "data" => true,
        _ => false,
    }
}

fn main() {
    tauri::Builder::default()
        // Opening the app again brings back the window that's already open.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        // Its size and place (and whether it was maximised), kept for next time.
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![update_app, uninstall_app])
        .setup(|app| {
            let marker = format!(
                "window.__TUCKZED_APP__ = Object.freeze({{ platform: \"windows\", version: \"{}\", can: Object.freeze([\"update\", \"uninstall\"]) }});",
                app.package_info().version
            );
            let handle = app.handle().clone();
            let popups = app.handle().clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(SITE.parse()?))
                .title("tuckzed.")
                .inner_size(1280.0, 800.0)
                .min_inner_size(900.0, 560.0)
                .center()
                .maximized(true)
                .initialization_script(&format!("{marker}\n{INIT}"))
                // Anywhere but tuckzed: in your browser instead.
                .on_navigation(move |url| {
                    if ours(url) {
                        return true;
                    }
                    let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                    false
                })
                // A link that asks for a new window: tuckzed's own open here, any other site's in
                // your browser. (Never a second, bare window.)
                .on_new_window(move |url, _features| {
                    if ours(&url) {
                        if let Some(w) = popups.get_webview_window("main") {
                            let _ = w.navigate(url);
                        }
                    } else {
                        let _ = popups.opener().open_url(url.as_str(), None::<&str>);
                    }
                    NewWindowResponse::Deny
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("tuckzed couldn't start");
}
