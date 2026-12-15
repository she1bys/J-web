package com.tuckzed.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

/**
 * tuckzed. for Android: tuckzed.com in a window of its own. The site is live, so every game, update
 * and fix is there as soon as the site has it; the app itself updates from the site (Updater).
 *
 * What it adds to a browser tab: no browser bars, the phone's bars in the page's colour, the back
 * button going back through the pages, the microphone for voice parties, full screen for games,
 * links to other sites opening in the browser, and a page to try again from when there's no internet.
 * The page can tell it's in the app: `window.TuckzedAndroid` (and "tuckzedAndroid/" in the user agent).
 */
public final class MainActivity extends Activity {
    static final String HOME = "https://tuckzed.com/";
    private static final String HOST = "tuckzed.com";
    private static final String OFFLINE = "file:///android_asset/offline.html";
    private static final int ASK_MIC = 1;

    private FrameLayout root;
    private WebView web;
    private Updater updater;
    /** a game (or video) in full screen, over the page */
    private View fullView;
    private WebChromeClient.CustomViewCallback fullDone;
    /** the page asked for the microphone, and the phone is asking you */
    private PermissionRequest micAsk;
    /** what to load again from the "no internet" page */
    private String failedUrl = HOME;
    private int barColor = 0xFFECEEF0;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        Window w = getWindow();
        // The page goes under the phone's bars, and is kept clear of them (and the keyboard) by padding.
        if (Build.VERSION.SDK_INT >= 30) {
            w.setDecorFitsSystemWindows(false);
        } else {
            w.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
        if (Build.VERSION.SDK_INT >= 29) w.setNavigationBarContrastEnforced(false);

        root = new FrameLayout(this);
        root.setBackgroundColor(barColor);
        web = new WebView(this);
        web.setBackgroundColor(barColor);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        root.setOnApplyWindowInsetsListener((v, in) -> {
            int l, t, r, b;
            if (Build.VERSION.SDK_INT >= 30) {
                Insets bars = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                Insets ime = in.getInsets(WindowInsets.Type.ime());
                l = bars.left; t = bars.top; r = bars.right; b = Math.max(bars.bottom, ime.bottom);
            } else {
                l = in.getSystemWindowInsetLeft(); t = in.getSystemWindowInsetTop();
                r = in.getSystemWindowInsetRight(); b = in.getSystemWindowInsetBottom();
            }
            if (fullView != null) v.setPadding(0, 0, 0, 0);
            else v.setPadding(l, t, r, b);
            return in;
        });
        setBars(barColor);

        setUpWeb();
        updater = new Updater(this);
        updater.cleanUp();

        String start = linkIn(getIntent());
        if (saved != null && web.restoreState(saved) != null) return;
        web.loadUrl(start != null ? start : HOME);
    }

    private void setUpWeb() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setSupportMultipleWindows(false);
        s.setUserAgentString(s.getUserAgentString() + " tuckzedAndroid/" + BuildConfig.VERSION_NAME);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        web.addJavascriptInterface(new Bridge(), "TuckzedAndroid");
        // a file the page offers to download: the phone's browser fetches it
        web.setDownloadListener((url, agent, disposition, mime, length) -> {
            if (url.startsWith("https://") || url.startsWith("http://")) elsewhere(Uri.parse(url), true);
        });

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                return elsewhere(req.getUrl());
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                if (url.startsWith("https://")) v.evaluateJavascript(WATCH_COLOUR, null);
                else if (url.startsWith(OFFLINE)) setBars(0xFFECEEF0);
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest req, WebResourceError err) {
                if (!req.isForMainFrame()) return;
                String url = req.getUrl().toString();
                if (url.startsWith("https://")) failedUrl = url;
                v.loadUrl(OFFLINE);
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest req) {
                runOnUiThread(() -> askMic(req));
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest req) {
                if (req == micAsk) micAsk = null;
            }

            @Override
            public void onShowCustomView(View view, CustomViewCallback done) {
                if (fullView != null) { done.onCustomViewHidden(); return; }
                fullView = view;
                fullDone = done;
                root.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                web.setVisibility(View.GONE);
                showBars(false);
                root.requestApplyInsets();
            }

            @Override
            public void onHideCustomView() {
                leaveFullScreen();
            }
        });
    }

    /** A link to somewhere that isn't tuckzed.com: the phone opens it (in the browser, or its app). */
    private boolean elsewhere(Uri u) {
        return elsewhere(u, false);
    }

    private boolean elsewhere(Uri u, boolean evenOurs) {
        String scheme = u.getScheme() == null ? "" : u.getScheme();
        String host = u.getHost() == null ? "" : u.getHost();
        if (!evenOurs && (scheme.equals("https") || scheme.equals("http")) && (host.equals(HOST) || host.endsWith("." + HOST))) return false;
        if (u.toString().startsWith(OFFLINE)) return false;
        try {
            Intent i = scheme.equals("intent") ? Intent.parseUri(u.toString(), Intent.URI_INTENT_SCHEME) : new Intent(Intent.ACTION_VIEW, u);
            i.addCategory(Intent.CATEGORY_BROWSABLE);
            i.setComponent(null);
            i.setSelector(null);
            startActivity(i);
        } catch (Exception ignored) {
            // nothing on the phone opens it
        }
        return true;
    }

    /** A tuckzed.com link the app was opened with, or null. */
    private static String linkIn(Intent i) {
        if (i == null || !Intent.ACTION_VIEW.equals(i.getAction()) || i.getData() == null) return null;
        Uri u = i.getData();
        String host = u.getHost() == null ? "" : u.getHost();
        return "https".equals(u.getScheme()) && (host.equals(HOST) || host.endsWith("." + HOST)) ? u.toString() : null;
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        String url = linkIn(i);
        if (url != null) web.loadUrl(url);
    }

    // ——— the microphone, for voice parties: only tuckzed.com can have it, and only once you've said yes
    private void askMic(PermissionRequest req) {
        boolean wantsMic = false;
        for (String r : req.getResources()) if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) wantsMic = true;
        String host = req.getOrigin() == null || req.getOrigin().getHost() == null ? "" : req.getOrigin().getHost();
        if (!wantsMic || !(host.equals(HOST) || host.endsWith("." + HOST))) { req.deny(); return; }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            req.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
            return;
        }
        if (micAsk != null) micAsk.deny();
        micAsk = req;
        requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, ASK_MIC);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if (code == ASK_MIC && micAsk != null) {
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) micAsk.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
            else micAsk.deny();
            micAsk = null;
        }
    }

    // ——— full screen (a game asking for it)
    private void leaveFullScreen() {
        if (fullView == null) return;
        root.removeView(fullView);
        fullView = null;
        web.setVisibility(View.VISIBLE);
        showBars(true);
        if (fullDone != null) fullDone.onCustomViewHidden();
        fullDone = null;
        root.requestApplyInsets();
    }

    private void showBars(boolean show) {
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = w.getInsetsController();
            if (c == null) return;
            if (show) c.show(WindowInsets.Type.systemBars());
            else {
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                c.hide(WindowInsets.Type.systemBars());
            }
        } else {
            int f = View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
            if (!show) f |= View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
            w.getDecorView().setSystemUiVisibility(f);
            setBars(barColor);
        }
    }

    // ——— the phone's bars, in the page's colour (dark icons on a light page, light on a dark one)
    private static final String WATCH_COLOUR =
            "(function(){if(window.__tzBars)return;window.__tzBars=1;var last='';"
            + "function pick(){var els=[document.body,document.documentElement];for(var i=0;i<els.length;i++){if(!els[i])continue;"
            + "var c=getComputedStyle(els[i]).backgroundColor;if(c&&c!=='transparent'&&!/,\\s*0\\)$/.test(c))return c;}"
            + "var m=document.querySelector('meta[name=\"theme-color\"]');return m?m.content:'#eceef0';}"
            + "function send(){var c=pick();if(c!==last){last=c;try{TuckzedAndroid.bars(c);}catch(e){}}}"
            + "send();var o=new MutationObserver(send);o.observe(document.documentElement,{attributes:true});"
            + "if(document.body)o.observe(document.body,{attributes:true});setInterval(send,2500);})();";

    private void setBars(int color) {
        barColor = color | 0xFF000000;
        root.setBackgroundColor(barColor);
        double lum = (0.299 * Color.red(barColor) + 0.587 * Color.green(barColor) + 0.114 * Color.blue(barColor)) / 255;
        boolean light = lum > 0.6;
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = w.getInsetsController();
            if (c != null) {
                int both = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                c.setSystemBarsAppearance(light ? both : 0, both);
            }
        } else {
            // (Android 7 can't draw dark navigation buttons: a dark bar behind them, so they show)
            if (Build.VERSION.SDK_INT < 26) w.setNavigationBarColor(Color.BLACK);
            View d = w.getDecorView();
            int f = d.getSystemUiVisibility();
            int lightFlags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | (Build.VERSION.SDK_INT >= 26 ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0);
            d.setSystemUiVisibility(light ? f | lightFlags : f & ~lightFlags);
        }
    }

    /** "#eceef0", "rgb(1, 2, 3)" or "rgba(1, 2, 3, 0.5)" to a colour; null if it's none of those. */
    static Integer parseColour(String s) {
        if (s == null) return null;
        s = s.trim();
        try {
            if (s.startsWith("#")) {
                if (s.length() == 4) s = "#" + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2) + s.charAt(3) + s.charAt(3);
                return Color.parseColor(s.length() > 7 ? s.substring(0, 7) : s);
            }
            if (s.startsWith("rgb")) {
                String[] p = s.substring(s.indexOf('(') + 1, s.indexOf(')')).split("[,\\s/]+");
                return Color.rgb(Math.round(Float.parseFloat(p[0])), Math.round(Float.parseFloat(p[1])), Math.round(Float.parseFloat(p[2])));
            }
        } catch (Exception ignored) {
            // not a colour we know
        }
        return null;
    }

    /** What the page can ask of the app (window.TuckzedAndroid). Only tuckzed.com is ever shown. */
    private final class Bridge {
        @JavascriptInterface
        public void bars(String colour) {
            Integer c = parseColour(colour);
            if (c != null) runOnUiThread(() -> setBars(c));
        }

        @JavascriptInterface
        public String version() {
            return BuildConfig.VERSION_NAME;
        }

        @JavascriptInterface
        public int build() {
            return BuildConfig.VERSION_CODE;
        }

        /** Settings → "Check for updates": says so if there's none. */
        @JavascriptInterface
        public void checkForUpdate() {
            runOnUiThread(() -> updater.check(true));
        }

        /** From the "no internet" page. */
        @JavascriptInterface
        public void retry() {
            runOnUiThread(() -> web.loadUrl(failedUrl));
        }
    }

    // ——— back: out of full screen, then back through the pages, then to the home screen
    @Override
    public void onBackPressed() {
        if (fullView != null) { leaveFullScreen(); return; }
        if (web.getUrl() != null && web.getUrl().startsWith(OFFLINE)) { web.loadUrl(failedUrl); return; }
        if (web.canGoBack()) { web.goBack(); return; }
        moveTaskToBack(true);
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        updater.onResume();
    }

    @Override
    protected void onPause() {
        web.onPause();
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onDestroy() {
        updater.stop();
        web.destroy();
        super.onDestroy();
    }
}
