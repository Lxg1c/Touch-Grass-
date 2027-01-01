package dev.tempo.app;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

/** Validate both dashboard edits and incoming rules before changing an active guard. */
final class LocalRules {
    final JSONObject json;
    final Map<String, Integer> limits;
    final AppRules guard;

    private static String mode(JSONObject json, String key, String... allowed) throws JSONException {
        String mode = json.getString(key);
        if (!Arrays.asList(allowed).contains(mode)) throw new JSONException("Invalid mode");
        return mode;
    }

    private static List<String> packages(JSONArray values) throws JSONException {
        List<String> apps = new ArrayList<>();
        if (values == null) return apps;
        for (int i = 0; i < values.length(); i++) {
            String id = values.getString(i);
            if (id.length() > 200 || !id.matches("[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+")
                    || "dev.tempo.app".equals(id)) throw new JSONException("Invalid app");
            apps.add(id);
        }
        return apps;
    }

    static int seconds(JSONObject json, String key, int min) throws JSONException {
        Object raw = json.get(key);
        if (!(raw instanceof Number)) throw new JSONException("Invalid timer");
        Number n = (Number) raw;
        if (n.intValue() < min || n.intValue() > 86400 || n.doubleValue() != n.intValue()) {
            throw new JSONException("Invalid timer");
        }
        return n.intValue();
    }

    LocalRules(JSONObject source, boolean always) throws JSONException {
        String youtube = mode(source, "youtube", "off", "always", "all", "shorts");
        String instagram = mode(source, "instagram", "off", "always", "all", "reels");
        String tiktok = mode(source, "tiktok", "off", "always", "all");
        boolean shorts = source.has("block_shorts") && source.getBoolean("block_shorts");
        boolean reels = source.has("block_reels") && source.getBoolean("block_reels");
        List<String> apps = packages(source.getJSONArray("apps"));
        List<String> blocked = packages(source.has("blocked_apps") ? source.getJSONArray("blocked_apps") : null);
        if (apps.size() + blocked.size() > AppRules.MAX_EXTRA_APPS || !Collections.disjoint(apps, blocked)) {
            throw new JSONException("Invalid selection");
        }
        limits = new HashMap<>();
        if (source.has("app_limits")) {
            JSONObject timers = source.getJSONObject("app_limits");
            for (Iterator<String> it = timers.keys(); it.hasNext();) {
                String key = it.next();
                boolean canTime;
                switch (key) {
                    case "youtube": canTime = youtube.equals("all") || youtube.equals("shorts"); break;
                    case "instagram": canTime = instagram.equals("all") || instagram.equals("reels"); break;
                    case "tiktok": canTime = tiktok.equals("all"); break;
                    default: canTime = apps.contains(key);
                }
                if (!canTime) throw new JSONException("Invalid timer target");
                limits.put(key, seconds(timers, key, 60));
            }
        }
        json = new JSONObject().put("youtube", youtube).put("instagram", instagram).put("tiktok", tiktok)
                .put("always", always).put("block_shorts", shorts).put("block_reels", reels)
                .put("apps", new JSONArray(apps)).put("blocked_apps", new JSONArray(blocked))
                .put("app_limits", new JSONObject(limits));
        guard = new AppRules(youtube, instagram, tiktok, apps, blocked, always, shorts, reels, limits);
    }
}
