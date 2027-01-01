package dev.tempo.app;

import android.content.Context;
import android.content.SharedPreferences;

import java.util.Map;
import java.util.UUID;

/** App-private state shared between the dashboard and the system-bound listener. */
final class Pairing {
    static final String TOKEN = "token";
    private static final String PIN = "wifiPin";
    static final String ORIGIN = "origin";
    static final String RULES = "rules";
    static final String BINDING = "binding";
    static final String LEDGER = "ledger";
    static final String CHROME_GUARD = "chromeGuard";
    static final String OTHER_BROWSERS_GUARD = "otherBrowsersGuard";
    final SharedPreferences prefs;
    final String deviceId;

    Pairing(Context context) {
        prefs = context.getSharedPreferences("tempo", Context.MODE_PRIVATE);
        synchronized (Pairing.class) {
            deviceId = prefs.getString("device", UUID.randomUUID().toString());
            if (!prefs.contains("device")) prefs.edit().putString("device", deviceId).apply();
        }
    }

    BrowserConsent browserConsent() {
        return BrowserConsent.from(prefs.getAll());
    }

    void setBrowserGuard(boolean enabled) {
        // Both existing keys change in one transaction, only on an explicit choice.
        prefs.edit().putBoolean(CHROME_GUARD, enabled)
                .putBoolean(OTHER_BROWSERS_GUARD, enabled).apply();
    }

    Endpoint current() {
        Map<String, ?> snapshot = prefs.getAll();
        if (!snapshot.containsKey(TOKEN)) return null;
        try {
            return new Endpoint((String) snapshot.get(ORIGIN), (String) snapshot.get(TOKEN),
                    (String) snapshot.get(PIN));
        } catch (IllegalArgumentException | ClassCastException ignored) {
            return null;
        }
    }

    void save(Endpoint endpoint) {
        if (!endpoint.sameAs(current())) {
            prefs.edit().putString(ORIGIN, endpoint.origin).putString(TOKEN, endpoint.token)
                    .putString(PIN, endpoint.pin).putString(BINDING, UUID.randomUUID().toString()).apply();
        }
    }

    void forget() {
        prefs.edit().remove(ORIGIN).remove(TOKEN).remove(PIN).remove(BINDING).apply();
    }
}
