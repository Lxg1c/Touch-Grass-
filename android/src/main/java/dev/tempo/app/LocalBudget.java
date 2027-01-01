package dev.tempo.app;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;

/**
 * Owned by the main thread. All decisions use this ledger, including while a network
 * request is in flight. A restart restores totals but never an active session.
 */
final class LocalBudget {
    private static final long DAY_MS = 86_400_000;
    private static final int MAX_KEYS = 128;
    private String day = "";
    private int limit = 3600;
    private long pauseUntil; // epoch seconds, -1 until explicitly resumed
    private LocalRules rules;
    private final Counter shared = new Counter();
    private final Map<String, Counter> apps = new HashMap<>();
    private long cursor;
    private long nextMidnight;
    private long lastWall;
    private ZoneId zone;
    private AppRules.Usage usage = AppRules.Usage.IDLE;
    private String binding = "";
    private long revision, rulesEdit, limitEdit, pauseEdit;
    private JSONArray devices = new JSONArray();
    private boolean dirty;

    // Total includes the previously observed host usage. Only own time goes on the wire.
    private static final class Counter {
        long total, own;

        boolean charge(long elapsed, int seconds) {
            long delta = Math.min(elapsed, seconds * 1000L - total);
            if (delta <= 0) return false;
            total += delta;
            own += delta;
            return true;
        }

        void restore(long used, long phone) {
            own = Math.max(0, Math.min(DAY_MS, phone));
            total = Math.max(used, own);
        }

        void merge(long server, long accepted) {
            // A tick can land between preparing the request and receiving its reply.
            total = server + Math.max(0, own - accepted);
            own = Math.max(own, accepted);
        }
    }

    LocalBudget(String stored, String legacyRules, long now, long elapsed) {
        try {
            JSONObject defaults = new JSONObject().put("youtube", "all").put("instagram", "all")
                    .put("tiktok", "all").put("apps", new JSONArray());
            rules = new LocalRules(defaults, false);
            if (!stored.isEmpty()) {
                JSONObject data = new JSONObject(stored);
                JSONObject saved = data.getJSONObject("rules");
                rules = new LocalRules(saved, saved.optBoolean("always"));
                limit = LocalRules.seconds(data, "limit_seconds", 1);
                day = data.getString("day");
                pauseUntil = data.getLong("paused_until");
                binding = data.optString("binding", "");
                revision = data.optLong("revision");
                rulesEdit = data.optLong("rules_edit");
                limitEdit = data.optLong("limit_edit");
                pauseEdit = data.optLong("pause_edit");
                shared.restore(data.getLong("used_ms"), data.getLong("own_ms"));
                JSONObject totals = data.getJSONObject("app_used_ms");
                JSONObject mine = data.getJSONObject("own_apps");
                for (Iterator<String> it = totals.keys(); it.hasNext();) {
                    String key = it.next();
                    counter(key).restore(totals.getLong(key), mine.optLong(key));
                }
                devices = data.getJSONArray("devices");
            } else if (!legacyRules.isEmpty()) {
                // Older Android builds only saved rules, never the limit or remaining time.
                JSONObject old = new JSONObject(legacyRules);
                rules = new LocalRules(old, old.optBoolean("always"));
            }
        } catch (JSONException ignored) {
            // Invalid old state must not prevent starting a local timer.
            dirty = true;
        }
        cursor = elapsed;
        advance(now, elapsed);
    }

    private Counter counter(String key) {
        return apps.computeIfAbsent(key, ignored -> new Counter());
    }

    void bind(String id) {
        if (binding.equals(id)) return;
        binding = id;
        // Never replay an edit intended for a different computer. Keep today's local time.
        rulesEdit = limitEdit = pauseEdit = 0;
        devices = new JSONArray();
        dirty = true;
    }

    private void updateDay(long now) {
        zone = ZoneId.systemDefault();
        LocalDate date = Instant.ofEpochMilli(now).atZone(zone).toLocalDate();
        nextMidnight = date.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli();
        if (date.toString().equals(day)) return;
        day = date.toString();
        shared.restore(0, 0);
        apps.clear();
        devices = new JSONArray();
        dirty = true;
    }

    // Use elapsed time for billing, wall time only for a local midnight or a pause deadline.
    void advance(long now, long elapsed) {
        long delta = Math.max(0, elapsed - cursor);
        cursor = elapsed;
        if (now >= nextMidnight || now < lastWall || !ZoneId.systemDefault().equals(zone)) {
            updateDay(now);
            long start = LocalDate.parse(day).atStartOfDay(zone).toInstant().toEpochMilli();
            delta = Math.min(delta, Math.max(0, now - start));
        }
        lastWall = now;
        if (pauseUntil == -1) return;
        if (pauseUntil > 0) {
            delta = Math.min(delta, Math.max(0, now - pauseUntil * 1000));
            if (now >= pauseUntil * 1000) {
                pauseUntil = 0;
                // Let the server expire a timed pause itself. Never replay a stale resume.
                pauseEdit = 0;
                dirty = true;
            }
        }
        if (delta <= 0 || !usage.active()) return;
        if (usage.shared() && !rules.guard.always) dirty |= shared.charge(delta, limit);
        for (String key : usage.apps()) {
            Integer seconds = rules.limits.get(key);
            if (seconds != null) dirty |= counter(key).charge(delta, seconds);
        }
    }

    void setUsage(AppRules.Usage next) { usage = next; }
    LocalRules rules() { return rules; }
    boolean dirty() { return dirty; }
    void saved() { dirty = false; }
    long revision() { return revision; }

    boolean blocked(String key) {
        if (pauseUntil != 0) return false;
        if (key == null) return rules.guard.always || shared.total >= limit * 1000L;
        Integer seconds = rules.limits.get(key);
        return seconds != null && counter(key).total >= seconds * 1000L;
    }

    boolean anyBlocked() {
        if (blocked(null)) return true;
        for (String key : rules.limits.keySet()) if (blocked(key)) return true;
        return false;
    }

    private long markEdit() {
        dirty = true;
        return binding.isEmpty() ? 0 : ++revision;
    }

    void edit(String path, JSONObject body, long now) throws JSONException {
        switch (path) {
            case "/api/rules":
                rules = new LocalRules(body, rules.guard.always);
                rulesEdit = markEdit();
                break;
            case "/api/limit":
                int seconds = LocalRules.seconds(body, "limit_seconds", 1);
                boolean always = body.has("always") ? body.getBoolean("always") : rules.guard.always;
                rules = new LocalRules(rules.json, always);
                limit = seconds;
                limitEdit = markEdit();
                break;
            case "/api/pause":
                int minutes = LocalRules.seconds(body, "minutes", -1);
                if (minutes != -1 && minutes != 0 && minutes != 5 && minutes != 15 && minutes != 30) {
                    throw new JSONException("Invalid pause");
                }
                pauseUntil = minutes <= 0 ? minutes : now / 1000 + minutes * 60L;
                pauseEdit = markEdit();
                break;
            default: throw new JSONException("Unknown operation");
        }
    }

    private JSONObject ownApps() throws JSONException {
        JSONObject values = new JSONObject();
        // Keep all configured clocks and as much removed-clock history as the protocol accepts.
        for (String key : rules.limits.keySet()) {
            if (counter(key).own > 0) values.put(key, counter(key).own);
        }
        for (Map.Entry<String, Counter> entry : apps.entrySet()) {
            if (values.length() == MAX_KEYS) break;
            if (entry.getValue().own > 0) values.put(entry.getKey(), entry.getValue().own);
        }
        return values;
    }

    JSONObject upload(String id, String name) throws JSONException {
        JSONObject body = new JSONObject().put("day", day).put("device_id", id).put("name", name)
                .put("used_ms", shared.own).put("app_used_ms", ownApps())
                .put("active", usage.shared()).put("active_apps", new JSONArray(usage.apps()));
        if (rulesEdit != 0 || limitEdit != 0 || pauseEdit != 0) {
            JSONObject edits = new JSONObject().put("revision", revision);
            if (rulesEdit != 0) edits.put("rules", rules.json);
            if (limitEdit != 0) edits.put("limit_seconds", limit).put("always", rules.guard.always);
            if (pauseEdit != 0) edits.put("paused_until", pauseUntil);
            body.put("edits", edits);
        }
        return body;
    }

    private static long checked(long value, long max) throws JSONException {
        if (value < 0 || value > max) throw new JSONException("Invalid sync counter");
        return value;
    }

    /** Validate the entire reply before modifying decisions. Requests are serialized. */
    void merge(JSONObject reply) throws JSONException {
        if (!day.equals(reply.getString("day"))) throw new JSONException("Different local date");
        long ack = checked(reply.getLong("sync_revision"), Long.MAX_VALUE - 1);
        long server = checked(reply.getLong("used_ms"), 128 * DAY_MS);
        long accepted = checked(reply.getLong("sync_used_ms"), DAY_MS);
        JSONObject remoteApps = reply.getJSONObject("app_used_ms");
        JSONObject acceptedApps = reply.getJSONObject("sync_app_used_ms");
        JSONObject remoteRules = reply.getJSONObject("rules");
        int remoteLimit = LocalRules.seconds(reply, "limit_seconds", 1);
        LocalRules remote = new LocalRules(remoteRules, remoteRules.optBoolean("always"));
        long pause = reply.getBoolean("paused_indefinitely") ? -1 : reply.optLong("paused_until", 0);
        JSONArray readings = reply.getJSONArray("devices");
        for (String key : remote.limits.keySet()) {
            checked(remoteApps.getLong(key), 128 * DAY_MS);
            checked(acceptedApps.optLong(key), DAY_MS);
        }
        LocalRules next = new LocalRules(rulesEdit > ack ? rules.json : remote.json,
                limitEdit > ack ? rules.guard.always : remote.guard.always);
        shared.merge(server, accepted);
        for (String key : remote.limits.keySet()) {
            counter(key).merge(remoteApps.getLong(key), acceptedApps.optLong(key));
        }
        devices = readings;
        if (rulesEdit <= ack) rulesEdit = 0;
        if (limitEdit <= ack) {
            limitEdit = 0;
            limit = remoteLimit;
        }
        if (pauseEdit <= ack) {
            pauseEdit = 0;
            pauseUntil = pause;
        }
        revision = Math.max(ack, revision);
        if (!next.json.toString().equals(rules.json.toString())) rules = next;
        dirty = true;
    }

    String serialize() throws JSONException {
        JSONObject values = new JSONObject();
        for (Map.Entry<String, Counter> entry : apps.entrySet()) {
            if (entry.getValue().total > 0) values.put(entry.getKey(), entry.getValue().total);
        }
        return new JSONObject().put("day", day).put("limit_seconds", limit).put("rules", rules.json)
                .put("paused_until", pauseUntil).put("used_ms", shared.total).put("own_ms", shared.own)
                .put("app_used_ms", values).put("own_apps", ownApps()).put("devices", devices)
                .put("binding", binding).put("revision", revision).put("rules_edit", rulesEdit)
                .put("limit_edit", limitEdit).put("pause_edit", pauseEdit).toString();
    }

    private JSONObject timer(String key, Counter c, int seconds) throws JSONException {
        return new JSONObject().put("limit_seconds", seconds).put("used_seconds", c.total / 1000)
                .put("remaining_seconds", Math.max(0, seconds - c.total / 1000)).put("blocked", blocked(key));
    }

    JSONObject snapshot(String id, long now, boolean online) throws JSONException {
        JSONObject clocks = new JSONObject();
        for (Map.Entry<String, Integer> entry : rules.limits.entrySet()) {
            String key = entry.getKey();
            clocks.put(key, timer(key, counter(key), entry.getValue()));
        }
        JSONArray list = new JSONArray();
        long otherSeconds = 0;
        for (int i = 0; i < devices.length(); i++) {
            JSONObject device = devices.optJSONObject(i);
            if (device == null || id.equals(device.optString("device_id"))) continue;
            otherSeconds += device.optLong("used_seconds");
            if (online) list.put(device);
            else list.put(new JSONObject(device.toString()).put("active", false));
        }
        list.put(new JSONObject().put("device_id", id).put("name", "Android").put("active", usage.active())
                .put("last_seen", now / 1000).put("used_seconds", Math.max(shared.own / 1000,
                        shared.total / 1000 - otherSeconds)));
        return timer(null, shared, limit).put("rules", rules.json).put("app_timers", clocks)
                .put("paused_until", pauseUntil > 0 ? pauseUntil : JSONObject.NULL)
                .put("paused_indefinitely", pauseUntil == -1).put("day", day).put("now", now / 1000)
                .put("devices", list).put("local_only", !online);
    }
}
