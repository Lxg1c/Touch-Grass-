package dev.tempo.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.database.ContentObserver;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Both optional Android services share one main-thread state machine and one device lease. */
final class UsageMonitor {
    private static final long RULE_REFRESH_MS = 15_000;
    private final Context app;
    private final Pairing pairing;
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
    private final Runnable timeout = this::connectionTimedOut;
    private final MediaMonitor media;
    private PlaybackListener listener;
    private volatile AppGuard guard;
    private final BlockCache decision = new BlockCache();
    private boolean checkOnEntry;
    private boolean offline;
    private Endpoint endpoint;
    private AppRules rules = AppRules.NONE;
    private String ruleJson = "";
    private PlaybackSchedule schedule = new PlaybackSchedule();
    private boolean timeoutArmed;
    private long nextToast;
    private long nextIdle;
    private long lastState;

    static UsageMonitor get(Context context) {
        return ((TempoApp) context.getApplicationContext()).monitor;
    }

    UsageMonitor(TempoApp context) {
        app = context;
        pairing = new Pairing(app);
        observedConsent = pairing.browserConsent();
        media = new MediaMonitor(app, this);
        pairing.prefs.registerOnSharedPreferenceChangeListener(preferences);
    }

    boolean guardConnected() {
        return guard != null;
    }

    private void preferenceChanged(String key) {
        if (Pairing.CHROME_GUARD.equals(key) || Pairing.OTHER_BROWSERS_GUARD.equals(key)) {
            // SharedPreferences reports each changed key separately. Both
            // callbacks see the same post-transaction snapshot.
            BrowserConsent next = pairing.browserConsent();
            if (next == observedConsent) return;
            observedConsent = next;
            if (guard != null) guard.configure(rules);
        } else {
            refreshPairing();
        }
    }

    Set<String> browserPackages() {
        if (endpoint == null || !endpoint.sameAs(pairing.current())) return Collections.emptySet();
        BrowserConsent consent = pairing.browserConsent();
        return BrowserAddress.enabled(consent.chrome, consent.others);
    }

    boolean browserGuard(String id) {
        // Read live grants in case a WebView revocation preceded the main-thread callback.
        BrowserConsent consent = pairing.browserConsent();
        return endpoint != null && BrowserAddress.allowed(id, consent.chrome, consent.others)
                && endpoint.sameAs(pairing.current());
    }

    boolean mediaConnected() {
        return media.connected();
    }

    boolean hasMediaSource() {
        // A WebView disconnect updates preferences before the main thread is notified.
        return (listener != null || guard != null) && endpoint != null
                && endpoint.sameAs(pairing.current());
    }

    boolean anyBlocked() {
        return endpoint != null && (offline || decision.anyBlocked(SystemClock.elapsedRealtime()));
    }

    boolean blockedNow(String id) {
        return endpoint != null && (offline
                || decision.blocked(rules.customKey(id), SystemClock.elapsedRealtime()));
    }

    private int blockedMessage(String id) {
        if (offline) return R.string.offline;
        return rules.always && rules.customKey(id) == null
                ? R.string.block_always : R.string.limit_reached;
    }

    void foregroundChanged() {
        checkOnEntry = guard != null && guard.usage(false).active();
        if (checkOnEntry && anyBlocked()) enforce();
        // A remote break or rules edit can supersede an otherwise fresh decision.
        refresh();
    }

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

    void refreshPairing() {
        Endpoint current = guard == null && listener == null ? null : pairing.current();
        if (endpoint != null && !endpoint.sameAs(current)) endSession();
        if (endpoint == null && current != null) {
            endpoint = current;
            // A stopped listener may receive no disconnect callback on
            // revocation. Observe only the switch, without polling or reading
            // notifications. The monitor independently verifies every grant.
            try {
                app.getContentResolver().registerContentObserver(
                        Settings.Secure.getUriFor(SystemAccess.LISTENERS), false, grantChanged);
                watchingGrant = true;
            } catch (IllegalArgumentException | SecurityException unavailable) {
                // Service callbacks and dashboard resume also update access.
            }
            applyRules(pairing.prefs.getString(Pairing.RULES, ""));
        }
        media.sync();
        refresh();
    }

    private static List<String> packages(JSONArray values) {
        if (values == null) return Collections.emptyList();
        List<String> ids = new ArrayList<>();
        for (int i = 0; i < values.length(); i++) {
            Object value = values.opt(i);
            if (value instanceof String) ids.add((String) value);
        }
        return ids;
    }

    private static Map<String, Integer> appLimits(JSONObject limits) {
        if (limits == null) return Collections.emptyMap();
        Map<String, Integer> values = new HashMap<>();
        for (Iterator<String> keys = limits.keys(); keys.hasNext();) {
            String key = keys.next();
            Object value = limits.opt(key);
            if (value instanceof Number) {
                Number seconds = (Number) value;
                if (seconds.doubleValue() == seconds.intValue()) values.put(key, seconds.intValue());
            }
        }
        return values;
    }

    private static Set<String> blockedApps(JSONObject timers) {
        if (timers == null) return Collections.emptySet();
        Set<String> blocked = new HashSet<>();
        for (Iterator<String> keys = timers.keys(); keys.hasNext();) {
            String key = keys.next();
            JSONObject timer = timers.optJSONObject(key);
            if (timer != null && Boolean.TRUE.equals(timer.opt("blocked"))) blocked.add(key);
        }
        return blocked;
    }

    private void applyRules(String raw) {
        if (raw.equals(ruleJson)) return;
        try {
            JSONObject json = new JSONObject(raw);
            List<String> apps = packages(json.getJSONArray("apps"));
            List<String> blockedApps = packages(json.optJSONArray("blocked_apps"));
            rules = new AppRules(json.getString("youtube"), json.getString("instagram"),
                    json.getString("tiktok"), apps, blockedApps, json.optBoolean("always", false),
                    Boolean.TRUE.equals(json.opt("block_shorts")), Boolean.TRUE.equals(json.opt("block_reels")),
                    appLimits(json.optJSONObject("app_limits")));
            ruleJson = raw;
            if (guard != null) guard.configure(rules);
        } catch (JSONException ignored) {
            // A malformed reply cannot silently enable more apps.
        }
    }

    void receive(Endpoint host, Api.Result result, long started) {
        if (host == null || !host.sameAs(pairing.current()) || result.status != 200
                || started < lastState || !(result.data.opt("blocked") instanceof Boolean)) return;
        lastState = started;
        boolean current = endpoint != null && endpoint.sameAs(host);
        boolean blocked = result.data.optBoolean("blocked");
        if (current) {
            offline = false;
            decision.update(blocked, blockedApps(result.data.optJSONObject("app_timers")),
                    SystemClock.elapsedRealtime());
        }
        JSONObject incoming = result.data.optJSONObject("rules");
        if (incoming != null) {
            String raw = incoming.toString();
            if (endpoint != null && endpoint.sameAs(host)) applyRules(raw);
            if (!raw.equals(pairing.prefs.getString(Pairing.RULES, ""))) {
                pairing.prefs.edit().putString(Pairing.RULES, raw).apply();
            }
        }
        if (current && anyBlocked()) enforce();
        else if (current && guard != null) guard.enforce();
    }

    void refresh() {
        main.removeCallbacks(tick);
        if (endpoint == null) return;
        if (rules.alwaysBlockMedia() && media.pausePlaying()) notifyUser(R.string.app_blocked);
        boolean playing = !rules.alwaysBlockMedia() && media.playing();
        AppRules.Usage usage = guard != null ? guard.usage(playing)
                : rules.usage(null, AppRules.Mode.OFF, null, playing);
        boolean active = usage.active();
        if (!active) clearTimeout();
        if (active && !timeoutArmed) {
            timeoutArmed = true;
            main.postDelayed(timeout, 4000);
        }
        long now = SystemClock.elapsedRealtime();
        if (schedule.pending()) return;
        long delay = checkOnEntry && active ? 0 : schedule.delay(usage, now);
        if (delay == PlaybackSchedule.IDLE) {
            // Remote edits can enable an app that is currently excluded. No idle network
            // traffic when only a dormant media listener is enabled or the screen is locked.
            if (!playing && guard == null) return;
            if (!playing && !guard.interactive()) {
                main.postDelayed(tick, RULE_REFRESH_MS);
                return;
            }
            delay = Math.max(0, nextIdle - now);
        }
        if (delay > 0) {
            main.postDelayed(tick, delay);
            return;
        }
        Endpoint host = endpoint;
        checkOnEntry = false;
        schedule.start(usage, now);
        nextIdle = now + RULE_REFRESH_MS;
        long started = SystemClock.elapsedRealtimeNanos();
        network.execute(() -> {
            if (!host.sameAs(pairing.current())) return;
            Api.Result result = Api.pulse(host, pairing.deviceId, usage);
            main.post(() -> {
                if (host != endpoint) return;
                schedule.finished();
                if (active) clearTimeout();
                if (active && started >= lastState
                        && (result.status != 200 || !(result.data.opt("blocked") instanceof Boolean))) {
                    offline = true;
                    enforce();
                } else {
                    receive(host, result, started);
                }
                if (anyBlocked()) nextIdle = Math.min(nextIdle, now + BlockCache.RECHECK_MS);
                refresh();
            });
        });
    }

    void pauseYouTube() {
        if (rules.alwaysBlockMedia() || (rules.tracksMedia() && blockedNow(AppRules.YOUTUBE))) {
            media.pausePlaying();
        }
    }

    boolean youtubePlaying() {
        return media.youtubePlaying();
    }

    void exited(String id, AppRules.Mode screen) {
        switch (rules.restriction(id, screen, false)) {
            case ALL: notifyUser(R.string.app_blocked); break;
            case SHORTS: notifyUser(R.string.shorts_blocked); break;
            case REELS: notifyUser(R.string.reels_blocked); break;
            default: notifyUser(blockedMessage(id));
        }
    }

    private void enforce() {
        // A viewer exit can resume an ordinary video. Only a whole YouTube
        // restriction authorizes pausing its background sessions.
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

    private void connectionTimedOut() {
        offline = true;
        enforce();
        main.postDelayed(timeout, 2000);
    }

    private void clearTimeout() {
        main.removeCallbacks(timeout);
        timeoutArmed = false;
    }

    private void endSession() {
        media.stop();
        if (watchingGrant) {
            app.getContentResolver().unregisterContentObserver(grantChanged);
            watchingGrant = false;
        }
        main.removeCallbacks(tick);
        clearTimeout();
        if (schedule.wasPlaying()) {
            Endpoint previous = endpoint;
            network.execute(() -> Api.pulse(previous, pairing.deviceId, AppRules.Usage.IDLE));
        }
        endpoint = null;
        decision.update(false, Collections.emptySet(), 0);
        offline = false;
        checkOnEntry = false;
        schedule = new PlaybackSchedule();
        rules = AppRules.NONE;
        ruleJson = "";
        if (guard != null) guard.configure(rules);
    }
}
