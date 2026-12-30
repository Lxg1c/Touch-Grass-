package dev.tempo.app;

import android.content.Context;
import android.content.SharedPreferences;

import java.util.Map;
import java.util.UUID;

/** App-private state shared between the dashboard and the system-bound listener. */
final class Pairing {
    static final String TOKEN = "token";
    static final String ORIGIN = "origin";
    final SharedPreferences prefs;
    final String deviceId;

    Pairing(Context context) {
        prefs = context.getSharedPreferences("tempo", Context.MODE_PRIVATE);
        synchronized (Pairing.class) {
            deviceId = prefs.getString("device", UUID.randomUUID().toString());
            if (!prefs.contains("device")) prefs.edit().putString("device", deviceId).apply();
        }
    }

    Endpoint current() {
        Map<String, ?> snapshot = prefs.getAll();
        if (!snapshot.containsKey(TOKEN)) return null;
        try {
            return new Endpoint((String) snapshot.get(ORIGIN), (String) snapshot.get(TOKEN));
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }

    void save(Endpoint endpoint) {
        prefs.edit().putString(ORIGIN, endpoint.origin).putString(TOKEN, endpoint.token).apply();
    }

    void forget() {
        prefs.edit().remove(ORIGIN).remove(TOKEN).apply();
    }
}
