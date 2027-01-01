package dev.tempo.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.database.ContentObserver;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** One local clock for the two optional services and the dashboard. Only sync needs a host. */
final class UsageMonitor {
    private static final long RULE_REFRESH_MS = 15_000;
    private static final long LOCAL_TICK_MS = 1000;
    private final Context app;
    private final Pairing pairing;
    private final LocalBudget budget;
    private BrowserConsent observedConsent;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ContentObserver grantChanged = new ContentObserver(main) {
        @Override public void onChange(boolean selfChange) {
            refreshPairing();
        }
    };
    private boolean watchingGrant;
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private final SharedPreferences.OnSharedPreferenceChangeListener preferences =
            (prefs, key) -> preferenceChanged(key);
    private final Runnable tick = this::refresh;
    private final MediaMonitor media;
    private PlaybackListener listener;
    private volatile AppGuard guard;
    private Endpoint endpoint;
    private AppRules rules;
    private PlaybackSchedule schedule = new PlaybackSchedule();
    private long nextToast;
    private long nextIdle;
    private long nextDashboard;
    private long retryAfter;
    private boolean syncRequested;
    private volatile long onlineUntil;
    private volatile boolean updateHost;

    static UsageMonitor get(Context context) {
        return ((TempoApp) context.getApplicationContext()).monitor;
    }

    UsageMonitor(TempoApp context) {
        app = context;
        pairing = new Pairing(app);
        observedConsent = pairing.browserConsent();
        budget = new LocalBudget(pairing.prefs.getString(Pairing.LEDGER, ""),
                pairing.prefs.getString(Pairing.RULES, ""), System.currentTimeMillis(),
                SystemClock.elapsedRealtime());
        rules = budget.rules().guard;
        if (pairing.current() == null) budget.bind("");
        media = new MediaMonitor(app, this);
        pairing.prefs.registerOnSharedPreferenceChangeListener(preferences);
    }

    boolean guardConnected() { return guard != null; }
    boolean mediaConnected() { return media.connected(); }
    boolean online() { return SystemClock.elapsedRealtime() < onlineUntil; }
    boolean updateHost() { return updateHost; }

    private void preferenceChanged(String key) {
        if (Pairing.CHROME_GUARD.equals(key) || Pairing.OTHER_BROWSERS_GUARD.equals(key)) {
            BrowserConsent next = pairing.browserConsent();
            if (next == observedConsent) return;
            observedConsent = next;
            if (guard != null) guard.configure(rules);
        } else if (Pairing.BINDING.equals(key) || Pairing.TOKEN.equals(key) || Pairing.ORIGIN.equals(key)) {
            refreshPairing();
        }
        // Writing the ledger or the app picker's rule cache must not schedule another pulse.
    }

    Set<String> browserPackages() {
        BrowserConsent consent = pairing.browserConsent();
        return BrowserAddress.enabled(consent.chrome, consent.others);
    }

    boolean browserGuard(String id) {
        BrowserConsent consent = pairing.browserConsent();
        return BrowserAddress.allowed(id, consent.chrome, consent.others);
    }

    boolean hasMediaSource() {
        return listener != null || guard != null;
    }

    boolean anyBlocked() { return budget.anyBlocked(); }
    boolean blockedNow(String id) { return budget.blocked(rules.customKey(id)); }

    private int blockedMessage(String id) {
        return rules.always && rules.customKey(id) == null
                ? R.string.block_always : R.string.limit_reached;
    }

    void foregroundChanged() { refresh(); }

    void attachMedia(PlaybackListener listener) {
        this.listener = listener;
        refreshPairing();
    }

    void detachMedia(PlaybackListener listener) {
        if (this.listener != listener) return;
        this.listener = null;
        refreshPairing();
    }

    void attachGuard(AppGuard service) {
        guard = service;
        guard.configure(rules);
        refreshPairing();
    }

    void detachGuard(AppGuard service) {
        if (guard == service) guard = null;
        refreshPairing();
    }

    private void selectHost() {
        Endpoint current = pairing.current();
        if (current == null ? endpoint == null : current.sameAs(endpoint)) return;
        endpoint = current;
        budget.bind(current == null ? "" : pairing.prefs.getString(Pairing.BINDING, "legacy"));
        schedule = new PlaybackSchedule();
        onlineUntil = nextIdle = retryAfter = 0;
        updateHost = false;
        syncRequested = current != null;
    }

    void refreshPairing() {
        selectHost();
        if (hasMediaSource() && !watchingGrant) {
            try {
                app.getContentResolver().registerContentObserver(
                        Settings.Secure.getUriFor(SystemAccess.LISTENERS), false, grantChanged);
                watchingGrant = true;
            } catch (IllegalArgumentException | SecurityException unavailable) {
                // Service callbacks and dashboard resume also update access.
            }
        } else if (!hasMediaSource() && watchingGrant) {
            app.getContentResolver().unregisterContentObserver(grantChanged);
            watchingGrant = false;
        }
        media.sync();
        refresh();
    }

    private void save() {
        if (!budget.dirty()) return;
        try {
            pairing.prefs.edit().putString(Pairing.LEDGER, budget.serialize())
                    .putString(Pairing.RULES, budget.rules().json.toString()).apply();
            budget.saved();
        } catch (JSONException invalid) {
            // Keep the active budget and retry on the next tick.
        }
    }

    Api.Result request(String path, String body) {
        selectHost();
        try {
            long now = System.currentTimeMillis();
            budget.advance(now, SystemClock.elapsedRealtime());
            if (!"/api/state".equals(path)) {
                budget.edit(path, new JSONObject(body), now);
                syncRequested = true;
            } else if (SystemClock.elapsedRealtime() >= nextDashboard) {
                syncRequested = true;
            }
            refresh();
            return new Api.Result(200, budget.snapshot(pairing.deviceId, now, online()));
        } catch (JSONException invalid) {
            return Api.Result.error(400, "Invalid local timer or rules.");
        }
    }

    void refresh() {
        main.removeCallbacks(tick);
        long now = SystemClock.elapsedRealtime();
        budget.advance(System.currentTimeMillis(), now);
        save();
        if (rules != budget.rules().guard) {
            rules = budget.rules().guard;
            if (guard != null) {
                guard.configure(rules); // clears the old match, then calls refresh()
                return;
            }
        }
        if (rules.alwaysBlockMedia() && media.pausePlaying()) notifyUser(R.string.app_blocked);
        boolean playing = !rules.alwaysBlockMedia() && media.playing();
        AppRules.Usage usage = guard != null ? guard.usage(playing)
                : rules.usage(null, AppRules.Mode.OFF, null, playing);
        budget.setUsage(usage);
        enforce();
        // The local tick never waits for DNS, HTTP timeouts, an acknowledgement or a retry.
        if (usage.active()) main.postDelayed(tick, LOCAL_TICK_MS);
        if (endpoint == null || schedule.pending()) return;

        boolean poll = guard != null && guard.interactive();
        long delay = schedule.delay(usage, now);
        if (syncRequested) delay = 0;
        if (delay == PlaybackSchedule.IDLE) {
            if (!poll) return;
            delay = Math.max(0, nextIdle - now);
        }
        delay = Math.max(delay, retryAfter - now);
        if (delay > 0) {
            if (!usage.active() || delay < LOCAL_TICK_MS) {
                main.removeCallbacks(tick);
                main.postDelayed(tick, delay);
            }
            return;
        }
        sync(now, usage);
    }

    private void sync(long now, AppRules.Usage usage) {
        Endpoint host = endpoint;
        String body;
        try {
            body = budget.upload(pairing.deviceId, "Android · " + Build.MODEL).toString();
        } catch (JSONException invalid) {
            return;
        }
        syncRequested = false;
        schedule.start(usage, now);
        nextDashboard = now + PlaybackSchedule.INTERVAL;
        nextIdle = now + RULE_REFRESH_MS;
        network.execute(() -> {
            if (!host.sameAs(pairing.current())) return;
            Api.Result result = Api.request(host, "POST", "/api/sync", body);
            main.post(() -> {
                if (host != endpoint || !host.sameAs(pairing.current())) return;
                schedule.finished();
                long end = SystemClock.elapsedRealtime();
                boolean ok = false;
                if (result.status == 200) {
                    try {
                        budget.advance(System.currentTimeMillis(), end);
                        budget.merge(result.data);
                        ok = true;
                    } catch (JSONException ignored) {
                        // Different local day or invalid response. Preserve the phone's clock.
                    }
                }
                updateHost = result.status == 404 || result.status == 405;
                onlineUntil = ok ? end + 2 * RULE_REFRESH_MS : 0;
                retryAfter = ok ? 0 : end + (updateHost ? 30_000 : 5_000);
                if (!ok) nextIdle = retryAfter;
                refresh();
            });
        });
    }

    void pauseYouTube() {
        if (rules.alwaysBlockMedia() || (rules.tracksMedia() && blockedNow(AppRules.YOUTUBE))) {
            media.pausePlaying();
        }
    }

    boolean youtubePlaying() { return media.youtubePlaying(); }

    void exited(String id, AppRules.Mode screen) {
        switch (rules.restriction(id, screen, false)) {
            case ALL: notifyUser(R.string.app_blocked); break;
            case SHORTS: notifyUser(R.string.shorts_blocked); break;
            case REELS: notifyUser(R.string.reels_blocked); break;
            default: notifyUser(blockedMessage(id));
        }
    }

    private void enforce() {
        if (rules.tracksMedia() && blockedNow(AppRules.YOUTUBE) && media.pausePlaying()) {
            notifyUser(blockedMessage(AppRules.YOUTUBE));
        }
        if (guard != null) guard.enforce();
    }

    private void notifyUser(int message) {
        long now = SystemClock.elapsedRealtime();
        if (now >= nextToast) {
            Toast.makeText(AppLanguage.wrap(app), message, Toast.LENGTH_LONG).show();
            nextToast = now + 5000;
        }
    }
}
