package com.tuckzed.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;

/**
 * The app keeps itself up to date. When it opens, and every few hours while it's open, it reads
 * tuckzed.com/download/android.json (written by android/build.sh with each new version). If that
 * has a newer version than this one, it offers it; on "Update" it downloads the new APK (checking
 * it's the exact file the site lists), and Android installs it over this one, after asking you.
 * Your account and saves stay: they're on tuckzed.com, and in the app's data, which Android keeps.
 *
 * Android only installs an update signed with the same key as the app that's there, so nobody but
 * whoever holds tuckzed's key can replace it.
 */
final class Updater {
    static final String FEED = "https://tuckzed.com/download/android.json";
    private static final long EVERY_MS = 6L * 60 * 60 * 1000;

    private final Activity app;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private long checkedAt;
    private boolean busy;
    /** downloaded and waiting for you to let the app install updates */
    private File waiting;
    private boolean stopped;

    Updater(Activity app) {
        this.app = app;
    }

    /** Opening the app, or coming back to it: look for an update if it's been a while. */
    void onResume() {
        if (waiting != null && canInstall()) {
            File f = waiting;
            waiting = null;
            install(f);
            return;
        }
        if (System.currentTimeMillis() - checkedAt > EVERY_MS) check(false);
    }

    void stop() {
        stopped = true;
    }

    /** An update from before, now installed: its file isn't needed any more. */
    void cleanUp() {
        File f = apkFile();
        if (f.exists()) //noinspection ResultOfMethodCallIgnored
            f.delete();
    }

    private File apkFile() {
        File dir = new File(app.getCacheDir(), "updates");
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        return new File(dir, "tuckzed.apk");
    }

    /** Look for a newer version (`loud`: asked for in Settings, so say when there isn't one). */
    void check(boolean loud) {
        if (busy) return;
        busy = true;
        checkedAt = System.currentTimeMillis();
        new Thread(() -> {
            Release r = null;
            String trouble = null;
            try {
                r = Release.from(new JSONObject(new String(fetch(FEED + "?now=" + System.currentTimeMillis()), "UTF-8")));
            } catch (Exception e) {
                trouble = "Couldn't check for updates. Check your internet connection.";
            }
            final Release found = r;
            final String why = trouble;
            ui.post(() -> {
                busy = false;
                if (stopped || app.isFinishing()) return;
                if (found != null && found.versionCode > BuildConfig.VERSION_CODE) offer(found);
                else if (loud) Toast.makeText(app, why != null ? why : "You have the latest version (" + BuildConfig.VERSION_NAME + ")", Toast.LENGTH_LONG).show();
            });
        }, "update-check").start();
    }

    private void offer(Release r) {
        StringBuilder msg = new StringBuilder("tuckzed. " + r.versionName + " is ready");
        if (r.size > 0) msg.append(String.format(Locale.US, " (%.1f MB)", r.size / 1048576.0));
        msg.append(".");
        if (!r.notes.isEmpty()) msg.append("\n\n").append(r.notes);
        new AlertDialog.Builder(app, android.R.style.Theme_DeviceDefault_Light_Dialog_Alert)
                .setTitle("Update available")
                .setMessage(msg.toString())
                .setPositiveButton("Update", (d, w) -> download(r))
                .setNegativeButton("Later", null)
                .show();
    }

    // ——— downloading it, with a progress bar
    private void download(Release r) {
        busy = true;
        LinearLayout box = new LinearLayout(app);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = Math.round(22 * app.getResources().getDisplayMetrics().density);
        box.setPadding(pad, pad / 2, pad, 0);
        ProgressBar bar = new ProgressBar(app, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(100);
        TextView label = new TextView(app);
        label.setGravity(Gravity.END);
        label.setText("0%");
        box.addView(bar);
        box.addView(label);
        AlertDialog dialog = new AlertDialog.Builder(app, android.R.style.Theme_DeviceDefault_Light_Dialog_Alert)
                .setTitle("Downloading tuckzed. " + r.versionName)
                .setView(box)
                .setCancelable(false)
                .show();

        new Thread(() -> {
            File out = apkFile();
            String trouble = null;
            try {
                MessageDigest sha = MessageDigest.getInstance("SHA-256");
                HttpURLConnection c = open(r.url);
                long total = c.getContentLengthLong() > 0 ? c.getContentLengthLong() : r.size;
                try (InputStream in = c.getInputStream(); OutputStream o = new FileOutputStream(out)) {
                    byte[] buf = new byte[64 * 1024];
                    long got = 0;
                    int n, shown = -1;
                    while ((n = in.read(buf)) > 0) {
                        if (stopped) throw new Exception("stopped");
                        o.write(buf, 0, n);
                        sha.update(buf, 0, n);
                        got += n;
                        int pct = total > 0 ? (int) Math.min(100, got * 100 / total) : 0;
                        if (pct != shown) {
                            shown = pct;
                            ui.post(() -> { bar.setProgress(pct); label.setText(pct + "%"); });
                        }
                    }
                } finally {
                    c.disconnect();
                }
                if (!r.sha256.isEmpty() && !r.sha256.equalsIgnoreCase(hex(sha.digest()))) {
                    //noinspection ResultOfMethodCallIgnored
                    out.delete();
                    trouble = "The download wasn't right. Try again in a moment.";
                }
            } catch (Exception e) {
                trouble = "The download stopped. Check your internet connection and try again.";
            }
            final String why = trouble;
            ui.post(() -> {
                busy = false;
                if (dialog.isShowing()) dialog.dismiss();
                if (stopped || app.isFinishing()) return;
                if (why != null) Toast.makeText(app, why, Toast.LENGTH_LONG).show();
                else install(out);
            });
        }, "update-download").start();
    }

    // ——— installing it: Android asks you to confirm, then replaces the app
    private boolean canInstall() {
        return Build.VERSION.SDK_INT < 26 || app.getPackageManager().canRequestPackageInstalls();
    }

    private void install(File apk) {
        if (!canInstall()) {
            // Android asks once whether this app may install apps (only ever its own updates).
            waiting = apk;
            new AlertDialog.Builder(app, android.R.style.Theme_DeviceDefault_Light_Dialog_Alert)
                    .setTitle("One more step")
                    .setMessage("To update itself, tuckzed. needs your OK to install apps. Turn on \"Allow from this source\", then come back.")
                    .setPositiveButton("Open settings", (d, w) -> {
                        try {
                            app.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + app.getPackageName())));
                        } catch (Exception e) {
                            Toast.makeText(app, "Open Settings → Apps → tuckzed. → Install unknown apps", Toast.LENGTH_LONG).show();
                        }
                    })
                    .setNegativeButton("Not now", (d, w) -> waiting = null)
                    .show();
            return;
        }
        new Thread(() -> {
            try {
                PackageInstaller pi = app.getPackageManager().getPackageInstaller();
                PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                p.setAppPackageName(app.getPackageName());
                p.setSize(apk.length());
                if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
                int id = pi.createSession(p);
                try (PackageInstaller.Session s = pi.openSession(id)) {
                    try (InputStream in = new FileInputStream(apk); OutputStream out = s.openWrite("tuckzed.apk", 0, apk.length())) {
                        byte[] buf = new byte[64 * 1024];
                        int n;
                        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                        s.fsync(out);
                    }
                    Intent done = new Intent(app, InstallReceiver.class);
                    int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                    s.commit(PendingIntent.getBroadcast(app, id, done, flags).getIntentSender());
                }
            } catch (Exception e) {
                ui.post(() -> Toast.makeText(app, "The update couldn't start: " + e.getMessage(), Toast.LENGTH_LONG).show());
            }
        }, "update-install").start();
    }

    // ——— the web
    private static HttpURLConnection open(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setUseCaches(false);
        c.setInstanceFollowRedirects(true);
        c.setRequestProperty("User-Agent", "tuckzedAndroid/" + BuildConfig.VERSION_NAME);
        if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode());
        return c;
    }

    private static byte[] fetch(String url) throws Exception {
        HttpURLConnection c = open(url);
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0 && out.size() < 64 * 1024) out.write(buf, 0, n);
            return out.toByteArray();
        } finally {
            c.disconnect();
        }
    }

    private static String hex(byte[] b) {
        StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(String.format("%02x", x));
        return s.toString();
    }

    /** What download/android.json says. Only https links on tuckzed.com are taken. */
    static final class Release {
        int versionCode;
        String versionName = "";
        String url = "";
        String sha256 = "";
        long size;
        String notes = "";

        static Release from(JSONObject j) throws Exception {
            Release r = new Release();
            r.versionCode = j.getInt("versionCode");
            r.versionName = j.optString("versionName", "");
            r.url = j.getString("url");
            r.sha256 = j.optString("sha256", "");
            r.size = j.optLong("size", 0);
            r.notes = j.optString("notes", "");
            Uri u = Uri.parse(r.url);
            String host = u.getHost() == null ? "" : u.getHost();
            if (!"https".equals(u.getScheme()) || !(host.equals("tuckzed.com") || host.endsWith(".tuckzed.com"))) throw new Exception("not tuckzed.com");
            return r;
        }
    }
}
