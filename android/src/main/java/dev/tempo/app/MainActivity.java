package dev.tempo.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.graphics.Insets;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONObject;

import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private final ExecutorService requests = Executors.newSingleThreadExecutor();
    private Pairing pairing;
    private WebView view;
    private FrameLayout content;

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        pairing = new Pairing(this);
        content = new FrameLayout(this);
        content.setBackgroundColor(0xff111115);
        view = new WebView(this);
        view.setBackgroundColor(0xff111115);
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
            public boolean shouldOverrideUrlLoading(WebView webView, WebResourceRequest request) {
                return true; // No new page may inherit the native bridge.
            }
        });
        view.addJavascriptInterface(new Bridge(), "TempoAndroid");
        content.addView(view);
        setContentView(content);
        view.loadUrl("file:///android_asset/index.html");
    }

    @Override
    protected void onResume() {
        super.onResume();
        view.onResume();
        view.evaluateJavascript("window.dispatchEvent(new Event('focus'))", null);
    }

    @Override
    protected void onPause() {
        view.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        requests.shutdownNow();
        view.removeJavascriptInterface("TempoAndroid");
        content.removeView(view);
        view.destroy();
        super.onDestroy();
    }

    private boolean hasListenerAccess() {
        ComponentName service = new ComponentName(this, PlaybackListener.class);
        if (Build.VERSION.SDK_INT >= 27) {
            return getSystemService(NotificationManager.class).isNotificationListenerAccessGranted(service);
        }
        String enabled = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
        if (enabled != null) {
            for (String item : enabled.split(":")) {
                if (service.equals(ComponentName.unflattenFromString(item))) return true;
            }
        }
        return false;
    }

    private static String quote(String text) {
        return JSONObject.quote(text).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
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
        public String status() {
            Endpoint endpoint = pairing.current();
            Map<String, Object> status = new HashMap<>();
            status.put("connected", endpoint != null);
            status.put("origin", endpoint != null ? endpoint.origin : "");
            status.put("deviceId", pairing.deviceId);
            status.put("permission", hasListenerAccess());
            return new JSONObject(status).toString();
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
        public void openSettings() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));
                } catch (ActivityNotFoundException | SecurityException unavailable) {
                    Toast.makeText(MainActivity.this, R.string.open_settings, Toast.LENGTH_LONG).show();
                }
            });
        }

        @JavascriptInterface
        public void request(String id, String method, String path, String body) {
            if (!Endpoint.allows(method, path) || (body != null && body.length() > 4096)) {
                reply(id, Api.Result.error(400, "Invalid request."));
                return;
            }
            Endpoint endpoint = pairing.current();
            requests.execute(() -> {
                if (endpoint != null && !endpoint.sameAs(pairing.current())) {
                    reply(id, Api.Result.error(409, "Pairing changed."));
                    return;
                }
                reply(id, Api.request(endpoint, method, path, body == null ? "" : body));
            });
        }
    }
}
