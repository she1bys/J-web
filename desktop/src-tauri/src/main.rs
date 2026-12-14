//! tuckzed. for Windows and Mac: the platform in a window of its own.
//!
//! The window shows tuckzed.com itself, so the app is always the site as it is now: every game,
//! your account, friends, parties and the controller, with nothing to update by hand. What the app
//! adds is the window: it starts maximised and comes back where you left it, F11 makes it full
//! screen, opening it again brings back the one that's open, and links to other sites open in
//! your browser (links that ask for a new window of tuckzed's own open in this one).
//!
//! The site can also ask the app for two things (and only tuckzed.com can: capabilities/site.json):
//! `update_app`, when the site has a newer app than this one: it fetches the new one from
//! tuckzed.com, closes the app, puts the new one in and opens it again (on Windows its installer
//! does that); and `uninstall_app`, from Settings: Windows' own uninstaller, or on a Mac, the app
//! to the Trash. The page is told it's in the app (`window.__TUCKZED_APP__`), so it doesn't offer
//! the app's download, and opens games here rather than in new windows.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::webview::NewWindowResponse;
use tauri::window::Color;
use tauri::{Manager, Url, UserAttentionType, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as _};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;

const SITE: &str = "https://tuckzed.com/";
const HOSTS: [&str; 2] = ["tuckzed.com", "www.tuckzed.com"];
/// Where a new version of the app comes from (fixed: the page can't point it anywhere else).
#[cfg(not(target_os = "macos"))]
const UPDATE: &str = "https://tuckzed.com/download/tuckzed-setup.exe";
#[cfg(target_os = "macos")]
const UPDATE: &str = "https://tuckzed.com/download/tuckzed-mac.app.tar.gz";
/// The dashboard's own background, so the window doesn't flash white while the site loads.
const BACKGROUND: Color = Color(0xe4, 0xe7, 0xea, 0xff);
/// How the app is started when it opens with the computer (it then waits in the taskbar or Dock).
const AUTOSTART_ARG: &str = "--autostart";

/// What the page is told this app is.
#[cfg(not(target_os = "macos"))]
const PLATFORM: &str = "windows";
#[cfg(target_os = "macos")]
const PLATFORM: &str = "macos";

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

/// Windows' own curl (part of Windows 10 and 11), by its full path.
#[cfg(windows)]
fn curl() -> String {
    let root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
    format!(r"{root}\System32\curl.exe")
}
#[cfg(not(windows))]
fn curl() -> &'static str {
    "/usr/bin/curl"
}

/// Fetch the newest version from tuckzed.com into `file` (with curl, part of Windows 10 and 11 and of
/// macOS), in the background so the window stays responsive.
async fn download(file: std::path::PathBuf) -> Result<(), String> {
    let _ = std::fs::remove_file(&file);
    let got = tauri::async_runtime::spawn_blocking(move || {
        quiet(curl()).args(["-fsSL", "--retry", "2", "-o"]).arg(&file).arg(UPDATE).status()
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| format!("couldn't download the update: {e}"))?;
    if got.success() { Ok(()) } else { Err("couldn't download the update".into()) }
}

/// Windows: the newest installer, run in its quiet mode: a small progress window, the app closed
/// while it installs, and opened again after (`/P /UPDATE /R`).
#[cfg(not(target_os = "macos"))]
#[tauri::command]
async fn update_app(app: tauri::AppHandle) -> Result<(), String> {
    let file = std::env::temp_dir().join("tuckzed-update-setup.exe");
    download(file.clone()).await?;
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
#[cfg(not(target_os = "macos"))]
#[tauri::command]
fn uninstall_app(app: tauri::AppHandle) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let uninstaller = exe.parent().ok_or("no install folder")?.join("uninstall.exe");
    if !uninstaller.exists() {
        return Err("Uninstall it from Windows Settings: Apps, Installed apps, tuckzed.".into());
    }
    // (no longer opening with the computer, once it's gone)
    let _ = app.autolaunch().disable();
    std::process::Command::new(uninstaller).spawn().map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}

/// A friend's message or invite as the computer's own notification (the page asks while the app
/// isn't in front: packages/shared/src/desktopNotify.ts), and the taskbar button or Dock icon asks
/// for attention.
#[tauri::command]
fn notify(app: tauri::AppHandle, title: String, body: String) -> Result<(), String> {
    let title: String = title.chars().take(80).collect();
    let body: String = body.chars().take(200).collect();
    app.notification().builder().title(title).body(body).show().map_err(|e| e.to_string())?;
    if let Some(w) = app.get_webview_window("main") {
        if !w.is_focused().unwrap_or(false) {
            let _ = w.request_user_attention(Some(UserAttentionType::Informational));
        }
    }
    Ok(())
}

/// Whether the app opens when you sign in to the computer; `on` changes it first. (Settings,
/// on the app's row.)
#[tauri::command]
fn autostart(app: tauri::AppHandle, on: Option<bool>) -> Result<bool, String> {
    let launch = app.autolaunch();
    match on {
        Some(true) => launch.enable().map_err(|e| e.to_string())?,
        Some(false) => launch.disable().map_err(|e| e.to_string())?,
        None => {}
    }
    launch.is_enabled().map_err(|e| e.to_string())
}

/// The Mac: this app's bundle (…/tuckzed.app), when it's somewhere it can be replaced: not the
/// disk image it came on, and not where macOS runs an app it hasn't moved yet.
#[cfg(target_os = "macos")]
fn own_bundle() -> Result<std::path::PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let bundle = exe.ancestors().nth(3).ok_or("no app folder")?.to_path_buf(); // MacOS, Contents, .app
    let path = bundle.to_string_lossy();
    if !path.ends_with(".app") {
        return Err("tuckzed isn't running as an app".into());
    }
    if path.starts_with("/Volumes/") || path.contains("/AppTranslocation/") {
        return Err("Move tuckzed into your Applications folder and open it from there, then it can update itself.".into());
    }
    Ok(bundle)
}

/// Runs `script` with sh once this app has quit (it waits for the app to be gone), so it can
/// replace or remove the app. Arguments are $1, $2…; $0 is this app's process id.
#[cfg(target_os = "macos")]
fn after_quit(script: &str, args: &[&std::ffi::OsStr]) -> Result<(), String> {
    let wait = format!("while kill -0 \"$0\" 2>/dev/null; do sleep 0.2; done\n{script}");
    std::process::Command::new("/bin/sh")
        .arg("-c")
        .arg(wait)
        .arg(std::process::id().to_string())
        .args(args)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// The Mac: the newest app, unpacked beside the old one's place; the app quits, the new one takes
/// its place and opens. (Downloaded by curl, so macOS doesn't ask about it again.)
#[cfg(target_os = "macos")]
#[tauri::command]
async fn update_app(app: tauri::AppHandle) -> Result<(), String> {
    let bundle = own_bundle()?;
    let dir = std::env::temp_dir().join("tuckzed-update");
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join("tuckzed.app.tar.gz");
    download(file.clone()).await?;
    let unpacked = std::process::Command::new("/usr/bin/tar").arg("-xzf").arg(&file).arg("-C").arg(&dir).status();
    let new = dir.join("tuckzed.app");
    if !matches!(unpacked, Ok(s) if s.success()) || !new.join("Contents/MacOS/tuckzed").exists() {
        return Err("the update didn't download properly".into());
    }
    after_quit(
        r#"if rm -rf "$2" && mv "$1" "$2"; then open "$2"; else open "$1"; fi"#,
        &[new.as_os_str(), bundle.as_os_str()],
    )?;
    app.exit(0);
    Ok(())
}

/// The Mac: the app goes to the Trash, and what it kept on this Mac (its window's place, the
/// page's offline copy) goes with it.
#[cfg(target_os = "macos")]
#[tauri::command]
fn uninstall_app(app: tauri::AppHandle) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let bundle = exe.ancestors().nth(3).ok_or("no app folder")?.to_path_buf();
    if bundle.to_string_lossy().starts_with("/Volumes/") {
        return Err("tuckzed is running from its disk image: eject it in Finder, and it's gone.".into());
    }
    let _ = app.autolaunch().disable();
    let id = app.config().identifier.clone();
    after_quit(
        r#"name=$(basename "$1"); dest="$HOME/.Trash/$name"
[ -e "$dest" ] && dest="$HOME/.Trash/${name%.app} $(date +%H.%M.%S).app"
mv "$1" "$dest"
for d in "Library/Application Support/$2" "Library/Caches/$2" "Library/WebKit/$2" "Library/HTTPStorages/$2" "Library/Saved Application State/$2.savedState" "Library/Preferences/$2.plist"; do rm -rf "$HOME/$d"; done"#,
        &[bundle.as_os_str(), std::ffi::OsStr::new(&id)],
    )?;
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
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![AUTOSTART_ARG])))
        .invoke_handler(tauri::generate_handler![update_app, uninstall_app, notify, autostart])
        .setup(|app| {
            let marker = format!(
                "window.__TUCKZED_APP__ = Object.freeze({{ platform: \"{PLATFORM}\", version: \"{}\", can: Object.freeze([\"update\", \"uninstall\", \"notify\", \"autostart\"]) }});",
                app.package_info().version
            );
            let handle = app.handle().clone();
            let popups = app.handle().clone();
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(SITE.parse()?))
                .title("tuckzed.")
                .inner_size(1280.0, 800.0)
                .min_inner_size(900.0, 560.0)
                .center()
                .maximized(true)
                .background_color(BACKGROUND)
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
            // Opened with the computer: it waits in the taskbar or Dock rather than in your way.
            if std::env::args().any(|a| a == AUTOSTART_ARG) {
                let _ = window.minimize();
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("tuckzed couldn't start");
}
