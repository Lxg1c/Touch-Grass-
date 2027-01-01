package dev.tempo.app;

import android.animation.ValueAnimator;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Insets;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

public final class MainActivity extends Activity {
    private static final String DASHBOARD_URL = "file:///android_asset/index.html";
    private static final int SCAN = 101;
    private boolean scanning;
    private boolean dashboardReady;
    private String scanResult;
    private final ExecutorService requests = Executors.newSingleThreadExecutor();
    private final ExecutorService appListings = Executors.newSingleThreadExecutor();
    private Future<?> listing;
    private long listingGeneration;
    private Pairing pairing;
    private AppUpdates updates;
    private WebView view;
    private FrameLayout content;

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        pairing = new Pairing(this);
        updates = new AppUpdates(this, this::displayUpdate);
        content = new FrameLayout(this);
        content.setBackgroundColor(getColor(R.color.app_background));
        view = new WebView(this);
        view.setBackgroundColor(getColor(R.color.app_background));
        if (Build.VERSION.SDK_INT >= 35) {
            content.setOnApplyWindowInsetsListener((v, insets) -> {
                Insets edges = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return WindowInsets.CONSUMED;
            });
        }

        WebSettings settings = view.getSettings();
        settings.setAllowFileAccess(false); // Packaged android_asset resources remain available.
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptEnabled(true);
        view.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView webView, String url, Bitmap favicon) {
                dashboardReady = false;
                cancelListing();
            }

            @Override
            public void onPageFinished(WebView webView, String url) {
                dashboardReady = DASHBOARD_URL.equals(url);
                deliverScanResult();
                displayUpdate();
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView webView, WebResourceRequest request) {
                return true; // No new page may inherit the native bridge.
            }
        });
        view.addJavascriptInterface(new Bridge(), "TempoAndroid");
        content.addView(view);
        setContentView(content);
        view.loadUrl(DASHBOARD_URL);
    }

    @Override
    protected void onResume() {
        super.onResume();
        view.onResume();
        updates.resume();
        UsageMonitor monitor = UsageMonitor.get(this);
        monitor.refreshPairing();
        // A system cleaner can stop a listener while leaving its grant intact.
        // Android may reconnect only the already authorized media listener.
        if (!monitor.mediaConnected()
                && SystemAccess.hasListenerAccess(this)) {
            try {
                NotificationListenerService.requestRebind(new ComponentName(this, PlaybackListener.class));
            } catch (SecurityException ignored) {
                // Revocation or OEM policy. Report live state in the dashboard.
            }
        }
        view.evaluateJavascript("window.dispatchEvent(new Event('focus'))", null);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        view.evaluateJavascript("window.tempoBack ? window.tempoBack() : false", result -> {
            if (!"true".equals(result) && !isFinishing()) moveTaskToBack(true);
        });
    }

    @Override
    protected void onPause() {
        updates.pause();
        view.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        updates.close();
        cancelListing();
        appListings.shutdownNow();
        requests.shutdownNow();
        view.removeJavascriptInterface("TempoAndroid");
        content.removeView(view);
        view.destroy();
        super.onDestroy();
    }

    private static String quote(String text) {
        return JSONObject.quote(text).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
    }

    // Lifecycle and generation checks run on the UI thread. Only the worker
    // queries PackageManager, sorts labels and serializes the callback.
    private boolean dashboardActive() {
        return !appListings.isShutdown() && !isDestroyed() && !isFinishing()
                && DASHBOARD_URL.equals(view.getUrl());
    }

    private void cancelListing() {
        listingGeneration++;
        if (listing != null) listing.cancel(true);
        listing = null;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != SCAN) return;
        scanning = false;
        scanResult = resultCode == RESULT_OK && data != null
                ? data.getStringExtra(ScanActivity.STATUS) : "cancel";
        deliverScanResult();
    }

    private void deliverScanResult() {
        if (scanResult == null || !dashboardReady || !dashboardActive()) return;
        view.evaluateJavascript("typeof window.tempoScanResult==='function' && window.tempoScanResult("
                + quote(scanResult) + ")", null);
        scanResult = null;
    }

    private void displayUpdate() {
        if (!dashboardReady || !dashboardActive()) return;
        view.evaluateJavascript("window.tempoUpdate?.(JSON.parse(" + quote(updates.status()) + "))", null);
    }

    private void startListing(String id) {
        if (!dashboardActive()) return;
        cancelListing();
        long generation = listingGeneration;
        listing = appListings.submit(() -> {
            String payload;
            try {
                String apps = new AppPicker(MainActivity.this).list();
                payload = "JSON.parse(" + quote(apps) + ")";
            } catch (RuntimeException unavailable) {
                payload = "null";
            }
            if (Thread.currentThread().isInterrupted()) return;
            String call = "typeof window.tempoApps==='function' && window.tempoApps("
                    + quote(id) + "," + payload + ")";
            runOnUiThread(() -> {
                if (generation != listingGeneration || !dashboardActive()) return;
                listing = null;
                view.evaluateJavascript(call, null);
            });
        });
    }

    private void reply(String id, Api.Result result) {
        String call = "window.tempoReply(" + quote(id) + "," + result.status
                + ",JSON.parse(" + quote(result.data.toString()) + "))";
        runOnUiThread(() -> {
            if (!isDestroyed() && !isFinishing()) view.evaluateJavascript(call, null);
        });
    }

    public final class Bridge {
        @JavascriptInterface
        public void update(String action) {
            runOnUiThread(() -> {
                if (dashboardActive()) updates.action(action);
            });
        }

        @JavascriptInterface
        public boolean animationsEnabled() {
            return ValueAnimator.areAnimatorsEnabled();
        }

        @JavascriptInterface
        public boolean showInsight() {
            return getPreferences(MODE_PRIVATE).getBoolean("showInsight", true);
        }

        @JavascriptInterface
        public void setShowInsight(boolean visible) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("showInsight", visible).apply();
        }

        @JavascriptInterface
        public String status() {
            Endpoint endpoint = pairing.current();
            Map<String, Object> status = new HashMap<>();
            status.put("connected", endpoint != null);
            status.put("origin", endpoint != null ? endpoint.origin : "");
            status.put("transport", endpoint != null ? endpoint.transport() : "none");
            status.put("deviceId", pairing.deviceId);
            status.put("permission", SystemAccess.hasListenerAccess(MainActivity.this));
            status.put("accessibility", SystemAccess.hasGuardAccess(MainActivity.this));
            UsageMonitor monitor = UsageMonitor.get(MainActivity.this);
            status.put("standalone", true);
            status.put("online", monitor.online());
            status.put("updateHost", monitor.updateHost());
            status.put("guardRunning", monitor.guardConnected());
            BrowserConsent consent = pairing.browserConsent();
            status.put("browserGuard", consent.enabled());
            status.put("browserGuardPartial", consent.partial());
            status.put("chromeGuard", consent.chrome);
            status.put("otherBrowsersGuard", consent.others);
            status.put("mediaRunning", monitor.mediaConnected());
            status.put("xiaomi", Build.MANUFACTURER.equalsIgnoreCase("Xiaomi")
                    || Build.BRAND.equalsIgnoreCase("POCO") || Build.BRAND.equalsIgnoreCase("Redmi"));
            return new JSONObject(status).toString();
        }

        @JavascriptInterface
        public void setBrowserGuard(boolean enabled) {
            pairing.setBrowserGuard(enabled);
        }

        @JavascriptInterface
        public void setChromeGuard(boolean enabled) {
            // Changes are visible to status() immediately. UsageMonitor's
            // preference listener reconfigures the service on the main thread.
            pairing.prefs.edit().putBoolean(Pairing.CHROME_GUARD, enabled).apply();
        }

        @JavascriptInterface
        public void setOtherBrowsersGuard(boolean enabled) {
            pairing.prefs.edit().putBoolean(Pairing.OTHER_BROWSERS_GUARD, enabled).apply();
        }

        @JavascriptInterface
        public void scanPairing() {
            runOnUiThread(() -> {
                if (scanning || !dashboardActive()) return;
                try {
                    scanning = true;
                    startActivityForResult(new Intent(MainActivity.this, ScanActivity.class), SCAN);
                } catch (RuntimeException unavailable) {
                    scanning = false;
                    scanResult = "camera";
                    deliverScanResult();
                }
            });
        }

        @JavascriptInterface
        public String setup(String origin, String token) {
            try {
                pairing.save(new Endpoint(origin, token));
                return "";
            } catch (IllegalArgumentException invalid) {
                return invalid.getMessage();
            }
        }

        @JavascriptInterface
        public void disconnect() {
            pairing.forget();
        }

        @JavascriptInterface
        public void requestLaunchableApps(String id) {
            if (id == null || !id.matches("[a-zA-Z0-9._:-]{1,64}")) return;
            runOnUiThread(() -> startListing(id));
        }

        @JavascriptInterface
        public String launchableApps() {
            return new AppPicker(MainActivity.this).list();
        }

        @JavascriptInterface
        public String selectedAppIcon(String id) {
            return AppPicker.selectedIcon(MainActivity.this, pairing, id);
        }

        @JavascriptInterface
        public String selectedAppLabel(String id) {
            return AppPicker.selectedLabel(MainActivity.this, pairing, id);
        }

        @JavascriptInterface
        public void openStudy() {
            runOnUiThread(() -> {
                if (!isFinishing() && !isDestroyed()) SystemAccess.study(MainActivity.this);
            });
        }

        @JavascriptInterface
        public String language() {
            return AppLanguage.get(MainActivity.this);
        }

        @JavascriptInterface
        public void setLanguage(String language) {
            AppLanguage.set(MainActivity.this, language);
        }

        @JavascriptInterface
        public void openBattery() {
            runOnUiThread(() -> SystemAccess.battery(MainActivity.this));
        }

        @JavascriptInterface
        public void openAccessibility() {
            runOnUiThread(() -> SystemAccess.accessibility(MainActivity.this));
        }

        @JavascriptInterface
        public void openSettings() {
            runOnUiThread(() -> SystemAccess.notifications(MainActivity.this));
        }

        @JavascriptInterface
        public void request(String id, String method, String path, String body) {
            if (!Endpoint.allows(method, path, body)) {
                reply(id, Api.Result.error(400, "Invalid request."));
                return;
            }
            if ("/api/usb".equals(path)) {
                requests.execute(() -> reply(id, Api.request(null, method, path, "")));
                return;
            }
            // Share the guard's serialized ledger. No dashboard action waits for the PC.
            runOnUiThread(() -> reply(id, UsageMonitor.get(MainActivity.this).request(path, body)));
        }
    }
}
