# tuckzed. for Windows and Mac

The platform in a window of its own on a Windows PC or a Mac. It is a small [Tauri](https://tauri.app)
app written in Rust: a native window around the computer's own browser engine (WebView2 on Windows
10 and 11, WebKit on macOS), showing **tuckzed.com** itself. One code base, `src-tauri/`, makes both.

- **Always up to date.** The window shows the live site, so every game, update and fix is there as
  soon as the site has it (the page loads its new version by itself at a quiet moment).
- **Updates itself** (Windows from 1.1.0, Mac from its first version). When the site offers a newer
  app for that system than the one running, the page asks the app to update at a quiet moment (a
  few seconds after it opens, on moving to another page, or after 45 seconds of nobody doing
  anything). It downloads the new one from `tuckzed.com/download/`, closes, and:
  - **Windows:** the installer puts it in with a small progress bar (`/P /UPDATE /R`) and opens it.
  - **Mac:** the new `tuckzed.app` takes the old one's place and opens. (It has to be in
    Applications, not run from the disk image; the app says so if it isn't.)

  Nobody has to download it from the website again. (Windows 1.0.0 couldn't; it was installed again.)
- **Uninstall** is in Settings → Playing: it asks first. On Windows it opens Windows' own
  uninstaller (Windows Settings → Apps → Installed apps works too); on a Mac the app quits and goes
  to the Trash, with what it kept on the Mac (its window's place, the page's offline copy).
- **Everything works as on the site:** your account, friends, chat, parties (the Mac asks once for
  the microphone), saves, the controller (View opens the guide), offline play once a game has been
  opened.
- **What the window adds:** it starts maximised and comes back where you left it, in the
  dashboard's colour while the site loads (no white flash); F11 (Windows) or Control-Command-F and
  the green button (Mac) make it full screen; opening the app again brings back the window that's
  open; links to other sites open in your browser.
- **Notifications** (from 1.2.0). While the app isn't in front, a friend's message, game invite or
  party invite shows as the computer's own notification (Windows' notification centre, the Mac's
  Notification Centre), and the taskbar button or Dock icon asks for attention. In front, the
  page's own banners show it. Off and on in Settings → Playing (the page asks the app:
  `packages/shared/src/desktopNotify.ts`, on the launcher and in every game).
- **Discord status** (from 1.3.0; the Discord application is below). While the app's open, your
  Discord status says what you're playing: *Playing tuckzed*, the game (or *Browsing games*), *In a
  party* with how many (of 6), for how long, the game's picture and a **Play on tuckzed** button.
  Discord has to be running on the same computer. Off and on in Settings → Playing (the page tells
  the app: `packages/shared/src/desktopPresence.ts`, from `startPresence`; the pictures are
  `apps/launcher/public/presence/<game>.jpg`, made by `scripts/store-images.py`). The app only
  shows tuckzed's own pictures and links.
- **Open with your computer** (from 1.2.0), in Settings → Playing, off until you turn it on: the
  app starts when you sign in, minimised in the taskbar or Dock. Uninstalling turns it off.
- **The site knows it's in the app** (`window.__TUCKZED_APP__`, with `platform` `windows` or
  `macos`): it doesn't offer the download there, opens games in the app's window instead of new
  tabs, and says so in Settings.

People get it from the site: **Get the app** on Home's foot bar, or Settings → Playing, on any
computer (not phones). The window picks this computer's app by itself (Windows PC or Mac, from the
browser), with the other one a click away; on a computer that's neither, it asks which.

- **Windows:** `apps/launcher/public/download/tuckzed-setup.exe`. It installs for the current user
  (no admin prompt), adds a Start menu entry (its last page offers a desktop shortcut too) and
  fetches WebView2 if the PC somehow lacks it.
- **Mac:** `apps/launcher/public/download/tuckzed-mac.dmg`: drag tuckzed into Applications. One app
  for Apple silicon and Intel Macs, macOS 11 or later. Installed apps update from
  `tuckzed-mac.app.tar.gz` beside it.

## Releasing a new version

1. Raise `version` in both `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`.
2. Build Windows: `./desktop/build-windows.sh` (below), and commit what it changes.
3. Push to main. GitHub builds the Mac app on one of its Macs (`.github/workflows/mac-app.yml`
   runs `./desktop/build-mac.sh`) and commits it to main a few minutes later.

Each system's version is kept on its own (`apps/launcher/src/catalog/desktopApp.ts` for Windows,
`desktopAppMac.ts` for the Mac), so an app only updates once the site really has its new build.
Vercel deploys the site, and every installed app sees the new number and updates itself.

The app's code is `src-tauri/src/main.rs`; what the site may ask of the app (full screen,
`update_app`, `uninstall_app`; only tuckzed.com can) is in `src-tauri/capabilities/site.json`, and
the page's side is `apps/launcher/src/components/desktopApp.ts` and `autoUpdate.ts`. Updates always
come from `https://tuckzed.com/download/`: the page can't point the app anywhere else.

## Building Windows

```bash
./desktop/build-windows.sh
```

It builds the installer and copies it to `apps/launcher/public/download/`, writing its version and
size into `apps/launcher/src/catalog/desktopApp.ts` for the download window.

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

## Building the Mac app

Apple's tools only run on a Mac, so GitHub builds it (above): pushing a raised version to main is
enough, and **Actions → Mac app → Run workflow** builds it by hand (tick *rebuild* to replace the
same version). On a Mac of your own, with Rust and `cargo install tauri-cli --version "^2"`:

```bash
./desktop/build-mac.sh
```

It writes the disk image, the update archive and `apps/launcher/src/catalog/desktopAppMac.ts`.

## Discord's status

1. In the [Discord Developer Portal](https://discord.com/developers/applications), **New
   Application**, named **tuckzed** (the name is what Discord shows: *Playing tuckzed*). Give it
   the tuckzed icon if you like (`desktop/src-tauri/icons/icon.png`).
2. Copy its **Application ID** (General Information) into `DISCORD_APP_ID` in
   `src-tauri/src/main.rs`. It isn't a secret: every app that shows a Discord status carries one.
   tuckzed's is `1582021686063136921` (in the app since 1.3.0).
3. Raise the version and release (above). Installed apps update, and Settings shows *Show on Discord*.

## Signing

Neither app is signed by a paid certificate, so the first time:

- **Windows** SmartScreen says it "protected your PC": **More info → Run anyway** (the download
  window says so). A code-signing certificate removes that: set
  `bundle.windows.certificateThumbprint` (or a `signCommand`) in `tauri.conf.json` and build on
  Windows.
- **macOS** says it can't check the app: **Done**, then System Settings → Privacy & Security →
  **Open Anyway**, once (the download window says so). The app is signed ad hoc
  (`signingIdentity: "-"`), which Apple silicon needs to run it. An Apple Developer ID ($99 a year)
  and notarising remove the warning: set `bundle.macOS.signingIdentity` and the notarising
  credentials as the workflow's secrets. Updates don't ask again either way: the app downloads them
  itself, so macOS doesn't hold them back.
