package dev.tempo.app;

import org.json.JSONObject;

/**
 * Integration test. Use only a newly created, disposable host with USB pairing
 * armed. Run on a JVM with --local or on ART with 38765 forwarded to host 38767.
 */
public final class OfflineSmoke {
    private static void expect(boolean ok, String message) {
        if (!ok) throw new AssertionError(message);
    }

    private static String origin = Endpoint.USB;

    private static JSONObject send(Endpoint host, JSONObject body) {
        Api.Result res = Api.exchange(origin + "/api/sync", null, host.token, "POST", body.toString());
        expect(res.status == 200, "HTTP " + res.status);
        return res.data;
    }

    public static void main(String[] args) throws Exception {
        long now = System.currentTimeMillis();
        LocalBudget phone = new LocalBudget("", "", now, 0);
        phone.setUsage(phone.rules().guard.usage(AppRules.YOUTUBE, AppRules.Mode.ALL, null, true));
        phone.advance(now + 4500, 4500);
        expect(!phone.anyBlocked(), "no network is not a block");
        expect(phone.snapshot("test-phone", now + 4500, false).getLong("used_seconds") == 4, "local use");
        if (args.length == 1 && "--local".equals(args[0])) origin = "http://127.0.0.1:38767";
        Api.Result claim = Api.exchange(origin + "/api/usb", null, null, "GET", "");
        expect(claim.status == 200, "USB claim failed");
        Endpoint host = new Endpoint(Endpoint.USB, claim.data.getString("token"));
        phone.bind("test-host");
        JSONObject first = send(host, phone.upload("test-phone", "Android test"));
        expect(first.getLong("used_ms") == 4500, "use a fresh test budget");
        phone.merge(first);
        System.out.println("PASS first link with 4500 ms of independent usage");

        // Simulate network loss and a process restart by withholding reports.
        phone.edit("/api/limit", new JSONObject().put("limit_seconds", 60), now + 4500);
        phone.edit("/api/rules", new JSONObject(phone.rules().json.toString())
                .put("app_limits", new JSONObject().put("instagram", 60)).put("block_shorts", true), now);
        phone.setUsage(phone.rules().guard.usage(AppRules.INSTAGRAM, AppRules.Mode.ALL, null, true));
        phone.advance(now + 59500, 59500);
        phone = new LocalBudget(phone.serialize(), "", now + 60000, 60000);
        expect(!phone.anyBlocked(), "early block after restart");
        phone.setUsage(phone.rules().guard.usage(AppRules.INSTAGRAM, AppRules.Mode.ALL, null, true));
        phone.advance(now + 61000, 61000);
        expect(phone.blocked(null) && !phone.blocked("instagram"), "separate clocks");
        phone.advance(now + 65000, 65000);
        expect(phone.blocked("instagram"), "custom expiry");
        System.out.println("PASS independent clocks, offline edits and restart of the mobile ledger");
        phone.setUsage(AppRules.Usage.IDLE);
        JSONObject packet = phone.upload("test-phone", "Android test");
        send(host, packet); // discard the first acknowledgement
        JSONObject retry = send(host, packet);
        phone.merge(retry);
        expect(retry.getLong("used_ms") == 60000, "shared time counted twice");
        expect(retry.getJSONObject("app_used_ms").getLong("instagram") == 60000, "app time counted twice");
        expect(retry.getJSONObject("rules").getBoolean("block_shorts"), "rule was dropped");
        expect(!phone.upload("test-phone", "Android test").has("edits"), "edit not acknowledged");
        System.out.println("PASS reconnect, lost acknowledgement and retry: 60000 ms shared, 60000 ms Instagram");
    }
}
