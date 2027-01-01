package dev.tempo.app;

import static org.junit.Assert.*;

import java.time.LocalDate;
import java.time.ZoneId;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

public class LocalBudgetTest {
    private static final String DAY = "2026-07-14";
    private static final long START = LocalDate.parse(DAY).atTime(12, 0)
            .atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
    private LocalBudget phone = new LocalBudget("", "", START, 0);

    private JSONObject view(long elapsed) throws JSONException {
        phone.advance(START + elapsed, elapsed);
        return phone.snapshot("phone", START + elapsed, false);
    }

    private JSONObject report() throws JSONException {
        return phone.upload("phone", "Android");
    }

    private JSONObject host(long server, long own) throws JSONException {
        return new JSONObject().put("day", DAY).put("used_ms", server).put("sync_used_ms", own)
                .put("app_used_ms", new JSONObject()).put("sync_app_used_ms", new JSONObject())
                .put("sync_revision", 0).put("rules", phone.rules().json).put("limit_seconds", 60)
                .put("devices", new JSONArray()).put("paused_indefinitely", false);
    }

    private void video() {
        phone.setUsage(phone.rules().guard.usage(AppRules.YOUTUBE, AppRules.Mode.ALL, null, true));
    }

    @Test public void sharedAlwaysLeavesCustomTimerIndependentAndBreakClearsBoth() throws Exception {
        phone.edit("/api/limit", new JSONObject().put("limit_seconds", 60).put("always", true), START);
        phone.edit("/api/rules", new JSONObject(phone.rules().json.toString())
                .put("app_limits", new JSONObject().put("youtube", 60)), START);
        AppRules rules = phone.rules().guard;
        assertTrue(phone.blocked(rules.customKey(AppRules.INSTAGRAM)));
        assertFalse(phone.blocked(rules.customKey(AppRules.YOUTUBE)));
        video();
        view(60000);
        assertTrue(phone.blocked(rules.customKey(AppRules.MUSIC)));
        phone.edit("/api/pause", new JSONObject().put("minutes", 5), START + 60000);
        assertFalse(phone.anyBlocked());
        view(360001);
        assertTrue(phone.blocked(null));
        assertTrue(phone.blocked("youtube"));
    }

    @Test public void anOfflineBlockLastsUntilPauseOrResetNotFourSeconds() throws Exception {
        phone.bind("desktop");
        phone.merge(host(60_000, 0));
        assertTrue(view(15000).getBoolean("blocked"));
        phone.edit("/api/pause", new JSONObject().put("minutes", -1), START + 15000);
        assertFalse(phone.anyBlocked());
        phone.edit("/api/pause", new JSONObject().put("minutes", 0), START + 16000);
        assertTrue(view(22000).getBoolean("blocked"));
    }

    @Test public void firstLaunchCountsOneClockAndStopsOnExitWithoutPairing() throws Exception {
        assertEquals(3600, view(0).getLong("remaining_seconds"));
        assertTrue(view(0).getBoolean("local_only"));
        video();
        assertEquals(3595, view(5000).getInt("remaining_seconds"));
        assertFalse(phone.anyBlocked());
        phone.setUsage(AppRules.Usage.IDLE);
        assertEquals(5, view(25000).getInt("used_seconds"));
        phone.edit("/api/limit", new JSONObject().put("limit_seconds", 60), START + 25000);
        video();
        assertFalse(view(79999).getBoolean("blocked"));
        assertTrue(view(80000).getBoolean("blocked"));
        assertTrue(view(110000).getBoolean("blocked"));
        assertEquals(60, view(110000).getInt("used_seconds"));
        assertFalse(report().has("edits"));
    }

    @Test public void restartNeverChargesTimeWhileProcessWasDead() throws Exception {
        phone.bind("desktop");
        phone.merge(host(49_500, 0));
        video();
        view(3500);
        phone = new LocalBudget(phone.serialize(), "", START + 60_000, 60_000);
        assertEquals(7, view(90_000).getLong("remaining_seconds"));
        assertEquals(3500, report().getLong("used_ms"));
        video();
        assertTrue(view(97_000).getBoolean("blocked"));
        assertTrue(view(102_500).getBoolean("blocked"));
        phone.bind("");
        assertTrue(view(105_000).getBoolean("blocked"));
    }

    @Test public void delayedReplyKeepsUnsentTimeAndNeverAddsServerTotalTwice() throws Exception {
        phone.bind("desktop");
        phone.merge(host(12_000, 0));
        video();
        view(5_000);
        assertEquals(5000, report().getLong("used_ms"));
        view(7_500);
        phone.merge(host(18_000, 5_000));
        assertEquals(20, view(7_500).getLong("used_seconds"));
        assertEquals(7500, report().getLong("used_ms"));
        phone.merge(host(20_500, 7_500));
        phone.merge(host(20_500, 7_500));
        assertEquals(20, view(7_500).getLong("used_seconds"));
    }

    @Test public void simultaneousCustomTimersSurviveOfflineAndMidnight() throws Exception {
        phone.bind("host");
        JSONObject limits = new JSONObject().put("youtube", 60).put("instagram", 120);
        JSONObject rules = new JSONObject(phone.rules().json.toString()).put("app_limits", limits)
                .put("block_shorts", true);
        phone.merge(host(60_000, 0).put("rules", rules)
                .put("app_used_ms", new JSONObject().put("youtube", 57000).put("instagram", 9000)));
        assertTrue(phone.blocked(null));
        assertFalse(phone.blocked("youtube"));
        AppRules guard = phone.rules().guard;
        assertEquals(AppRules.Mode.SHORTS, guard.restriction(AppRules.YOUTUBE, AppRules.Mode.SHORTS, false));
        phone.setUsage(guard.usage(AppRules.INSTAGRAM, AppRules.Mode.ALL, null, true));
        view(5500);
        assertTrue(phone.blocked("youtube"));
        assertFalse(phone.blocked("instagram"));
        assertEquals(3000, report().getJSONObject("app_used_ms").getLong("youtube"));
        assertEquals(5500, report().getJSONObject("app_used_ms").getLong("instagram"));
        phone.merge(host(60000, 0).put("rules", rules)
                .put("app_used_ms", new JSONObject().put("youtube", 59000).put("instagram", 11000))
                .put("sync_app_used_ms", new JSONObject().put("youtube", 2000).put("instagram", 2000)));
        assertTrue(phone.blocked("youtube"));
        assertEquals(14, view(5500).getJSONObject("app_timers").getJSONObject("instagram").getInt("used_seconds"));
        phone = new LocalBudget(phone.serialize(), "", START + 6000, 6000);
        assertTrue(phone.blocked("youtube"));
        video();
        long next = LocalDate.parse(DAY).plusDays(1).atStartOfDay(ZoneId.systemDefault())
                .toInstant().toEpochMilli() - START;
        view(next + 1500);
        assertFalse(phone.anyBlocked());
        assertEquals(1500, report().getJSONObject("app_used_ms").getLong("youtube"));
        assertEquals(0, report().getLong("used_ms"));
    }

    @Test public void pausesAreLocalAndAnExpiredBreakIsNotReplayed() throws Exception {
        phone.bind("pc");
        video();
        phone.edit("/api/pause", new JSONObject().put("minutes", 5), START);
        assertEquals(0, view(299000).getLong("used_seconds"));
        assertEquals(START / 1000 + 300, report().getJSONObject("edits").getLong("paused_until"));
        assertEquals(3, view(303000).getInt("used_seconds"));
        assertFalse(report().has("edits"));
        phone.edit("/api/pause", new JSONObject().put("minutes", -1), START + 303000);
        phone = new LocalBudget(phone.serialize(), "", START + 304000, 304000);
        video();
        assertTrue(view(500000).getBoolean("paused_indefinitely"));
        assertEquals(3, view(500000).getLong("used_seconds"));
        phone.edit("/api/pause", new JSONObject().put("minutes", 0), START + 500000);
        assertEquals(5, view(502000).getInt("used_seconds"));
    }

    @Test public void editsPersistAndOldAckCannotReplaceNewLimit() throws Exception {
        phone.bind("pc");
        phone.edit("/api/limit", new JSONObject().put("limit_seconds", 90), START);
        long first = report().getJSONObject("edits").getLong("revision");
        phone.edit("/api/limit", new JSONObject().put("limit_seconds", 120), START);
        phone.edit("/api/rules", new JSONObject(phone.rules().json.toString()).put("block_reels", true), START);
        phone.merge(host(0, 0).put("sync_revision", first));
        phone = new LocalBudget(phone.serialize(), "", START, 0);
        JSONObject edits = report().getJSONObject("edits");
        assertEquals(120, edits.getInt("limit_seconds"));
        assertTrue(edits.getJSONObject("rules").getBoolean("block_reels"));
        phone.merge(host(0, 0).put("sync_revision", edits.getLong("revision")).put("limit_seconds", 120));
        assertFalse(report().has("edits"));
        phone.edit("/api/pause", new JSONObject().put("minutes", -1), START);
        phone.bind("other");
        assertFalse(report().has("edits"));
        assertTrue(view(0).getBoolean("paused_indefinitely"));
    }

    @Test public void legacyRulesAndInvalidNetworkDataKeepWorkingWithoutHost() throws Exception {
        String legacy = new JSONObject(phone.rules().json.toString()).put("youtube", "off")
                .put("block_shorts", true).toString();
        phone = new LocalBudget("", legacy, START, 0);
        assertFalse(phone.rules().guard.tracksMedia());
        assertEquals(AppRules.Mode.SHORTS, phone.rules().guard.viewer(AppRules.YOUTUBE));
        assertThrows(JSONException.class, () -> phone.merge(host(5000, 0).put("rules", new JSONObject())));
        assertThrows(JSONException.class, () -> phone.merge(host(5000, 0).put("day", "2026-07-13")));
        assertThrows(JSONException.class, () -> phone.edit("/api/limit", new JSONObject().put("limit_seconds", 0), START));
        assertThrows(JSONException.class, () -> phone.edit("/api/rules", new JSONObject(legacy)
                .put("app_limits", new JSONObject().put("youtube", 60)), START));
        assertEquals(3600, view(0).getLong("remaining_seconds"));
        assertFalse(phone.rules().guard.tracksMedia());
    }
}
