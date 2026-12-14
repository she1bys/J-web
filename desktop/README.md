# tuckzed. for Windows

The platform in a window of its own on a Windows PC. It is a small [Tauri](https://tauri.app) app:
a native window around Windows' own browser engine (WebView2, part of Windows 10 and 11), showing
**tuckzed.com** itself.

- **Always up to date.** The window shows the live site, so every game, update and fix is there as
  soon as the site has it. The app itself only needs a new version when the window changes.
- **Everything works as on the site:** your account, friends, chat, parties, saves, the controller
  (View opens the guide), offline play once a game has been opened.
- **What the window adds:** it starts maximised and comes back where you left it; F11 makes it full
  screen; opening the app again brings back the window that's open; links to other sites open in
  your browser.
- **The site knows it's in the app** (`window.__TUCKZED_APP__`): it doesn't offer the download
  there, opens games in the app's window instead of new tabs, and says so in Settings.

People get it from the site: **Get the app** on Home's foot bar (on Windows), or Settings → Playing →
tuckzed for Windows. The installer is served from `apps/launcher/public/download/tuckzed-setup.exe`.
It installs for the current user (no admin prompt), adds a Start menu entry (its last page offers a
desktop shortcut too) and fetches WebView2 if the PC somehow lacks it.

## Building it

```bash
./desktop/build-windows.sh
```

It builds the installer and copies it to `apps/launcher/public/download/`, writing its version and
size into `apps/launcher/src/catalog/desktopApp.ts` for the download window. Commit both, and the
site serves the new installer once it's deployed.

On Windows it needs Rust and `cargo install tauri-cli --version "^2"`. On Linux it cross-builds,
which also needs:

```bash
rustup target add x86_64-pc-windows-msvc
```

```bash
cargo install --locked cargo-xwin tauri-cli --version "^2"
```

```bash
apt-get install -y nsis lld llvm clang
```

To release a new version, raise `version` in both `src-tauri/Cargo.toml` and
`src-tauri/tauri.conf.json`, then build. The app's code is `src-tauri/src/main.rs`; what the site
may ask of the window (full screen) is in `src-tauri/capabilities/site.json`.

## Signing

The installer isn't code-signed, so Windows SmartScreen says it "protected your PC" the first
times people run it; they choose **More info → Run anyway** (the download window tells them). A
code-signing certificate removes that: set `bundle.windows.certificateThumbprint` (or a
`signCommand`) in `tauri.conf.json` and build on Windows.
