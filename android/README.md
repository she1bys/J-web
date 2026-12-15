# tuckzed. for Android

The platform as an app on an Android phone or tablet (Android 7 or later). It's a small native app
(Java, no libraries: about 0.1 MB) around the phone's own browser engine (Android System WebView),
showing **tuckzed.com** itself.

- **Always up to date.** The app shows the live site, so every game, update and fix is there as soon
  as the site has it.
- **Updates itself.** Each time it opens (and every 6 hours while it's open) it reads
  `tuckzed.com/download/android.json`. When that lists a newer version than the one running, it
  offers it: **Update** downloads the new APK with a progress bar, checks it's exactly the file the
  site lists (its SHA-256), and Android installs it over the old one after you confirm. The first
  time, Android asks you to let tuckzed. install apps (only its own updates). Your account, saves
  and settings stay. Settings → Playing in the app shows its version and a **Check for updates**
  button. (`app/src/main/java/com/tuckzed/app/Updater.java`)
- **Everything works as on the site:** your account, friends, chat, voice parties (Android asks once
  for the microphone), saves, controllers, full screen for games.
- **What the app adds:** no browser bars; the phone's bars take the page's colour; Back goes back
  through the pages (then to the home screen); links to other sites open in your browser;
  tuckzed.com links can open in the app; a "No internet" page that comes back by itself.
- **The site knows it's in the app** (`window.TuckzedAndroid`, and `tuckzedAndroid/<version>` in the
  user agent): it doesn't offer the download there, and Settings shows the app's version.

People get it from the site: **Get the app** on Home's foot bar, or Settings → Playing, on an
Android phone (it's picked for you there; on a computer it's the third choice). The file is
`apps/launcher/public/download/tuckzed.apk`: **https://tuckzed.com/download/tuckzed.apk**

## The release key

Android only installs an update signed with the same key as the app already on the phone. The key
is **not** in this repository (it's public): it's in the repository's GitHub secrets, and kept
safe by the owner. Lose it and installed apps can't update any more (people would have to
uninstall and install again).

GitHub → the repository → Settings → Secrets and variables → Actions → New repository secret:

- `ANDROID_KEYSTORE_BASE64`: the key file (`tuckzed-release.jks`), base64 (`base64 -w0 tuckzed-release.jks`)
- `ANDROID_KEYSTORE_PASSWORD`: its password

## Releasing a new version

1. In `app/build.gradle`, raise `appVersionCode` by 1 and `appVersionName` (1.0.0 → 1.1.0).
2. Write what's new in `release-notes.txt` (one or two sentences: the update dialog shows them).
3. Commit and push to main. GitHub builds it (`.github/workflows/android-app.yml`), puts the APK,
   `android.json` and the site's version (`apps/launcher/src/catalog/androidApp.ts`) on main, and
   Vercel deploys them. Installed apps offer the update the next time they open.

Only the app itself needs a new version (what the app does around the page). Changes to the site
and the games reach the app straight away, with no new version.

## Building it yourself

Needs Java 17 or later and the Android SDK (`ANDROID_HOME`, with platform 35 and build-tools 35),
and the key:

```bash
ANDROID_KEYSTORE=/path/to/tuckzed-release.jks ANDROID_KEYSTORE_PASSWORD=... ./android/build.sh
```

It writes the same three files as GitHub does.
