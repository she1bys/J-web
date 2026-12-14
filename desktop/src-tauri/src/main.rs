//! tuckzed. for Windows: the platform in a window of its own.
//!
//! The window shows tuckzed.com itself, so the app is always the site as it is now: every game,
//! your account, friends, parties and the controller, with nothing to update by hand. What the app
//! adds is the window: it starts maximised and comes back where you left it, F11 makes it full
//! screen, opening it again brings back the one that's open, and links to other sites open in
//! your browser (links that ask for a new window of tuckzed's own open in this one). The page is told it's in the app (`window.__TUCKZED_APP__`), so it doesn't offer
//! the app's download, and opens games here rather than in new windows.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::webview::NewWindowResponse;
use tauri::{Manager, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

const SITE: &str = "https://tuckzed.com/";
const HOSTS: [&str; 2] = ["tuckzed.com", "www.tuckzed.com"];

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
        .setup(|app| {
            let marker = format!(
                "window.__TUCKZED_APP__ = Object.freeze({{ platform: \"windows\", version: \"{}\" }});",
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
