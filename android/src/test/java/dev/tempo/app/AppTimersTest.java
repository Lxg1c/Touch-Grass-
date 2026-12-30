package dev.tempo.app;

import static dev.tempo.app.AppRules.Mode.*;
import static dev.tempo.app.AppRules.*;
import static dev.tempo.app.BrowserAddress.CHROME;
import static org.junit.Assert.*;

import java.util.Collections;
import java.util.Map;
import java.util.Set;

import org.junit.Test;

public class AppTimersTest {
    private static final String READER = "com.example.reader";

    private static AppRules timers(Map<String, Integer> limits) {
        return new AppRules("all", "all", "all", Set.of(READER), Set.of(), true,
                false, false, limits);
    }

    private static void assertUsage(Usage usage, boolean shared, String... timers) {
        assertEquals(shared, usage.shared());
        assertEquals(Set.of(timers), usage.apps());
        assertEquals(shared || timers.length > 0, usage.active());
    }

    @Test public void foregroundAndBackgroundCanSpendDifferentAllowances() {
        AppRules rules = timers(Map.of("youtube", 600, "instagram", 3600, READER, 60));
        assertUsage(rules.usage(YOUTUBE, ALL, null, true), false, "youtube");
        assertUsage(rules.usage(MUSIC, ALL, null, true), false, "youtube");
        assertUsage(rules.usage(null, OFF, null, true), false, "youtube");
        assertUsage(rules.usage(INSTAGRAM, ALL, null, true), false, "youtube", "instagram");
        assertUsage(rules.usage(READER, ALL, null, true), false, READER, "youtube");
        for (String id : TIKTOK) assertUsage(rules.usage(id, ALL, null, true), true, "youtube");
        assertUsage(timers(Map.of(READER, 60)).usage(READER, ALL, null, true), true, READER);
        assertUsage(timers(Map.of()).usage(READER, ALL, null, true), true);
    }

    @Test public void onlyExplicitEligibleTimerKeysCanLeaveThePhone() {
        AppRules rules = new AppRules("all", "off", "always",
                Set.of(READER, "com.android.settings"), Set.of("com.example.never"),
                false, false, false, Map.of(YOUTUBE, 60, "unrelated.package", 600,
                "com.android.settings", 300, "com.example.never", 60, "instagram", 120,
                "tiktok", 120, READER, 59, "youtube", 86401));
        assertUsage(rules.usage(YOUTUBE, ALL, null, true), true);
        assertUsage(rules.usage(READER, ALL, null, false), true);
        for (String id : Set.of("unrelated.package", "com.android.settings", "com.example.never",
                "youtube", "com.zhiliaoapp.musically", INSTAGRAM)) {
            assertUsage(rules.usage(id, ALL, null, false), false);
        }
        assertUsage(timers(Map.of("tiktok", 86400)).usage("com.ss.android.ugc.trill", ALL,
                null, false), false, "tiktok");
    }

    @Test public void sharedAlwaysDoesNotOverrideCustomTimerAndBreakClearsBoth() {
        AppRules rules = timers(Map.of("youtube", 60));
        BlockCache cache = new BlockCache();
        cache.update(true, Collections.emptySet(), 1);
        assertTrue(cache.blocked(rules.customKey(INSTAGRAM), 2));
        assertFalse(cache.blocked(rules.customKey(YOUTUBE), 2));
        assertFalse(cache.blocked(rules.customKey(MUSIC), 2));
        cache.update(false, Set.of("youtube"), 3);
        assertFalse(cache.blocked(rules.customKey(INSTAGRAM), 4));
        assertTrue(cache.blocked(rules.customKey(YOUTUBE), 4));
        assertTrue(cache.blocked(rules.customKey(MUSIC), 4));
        assertFalse(cache.blocked("youtube", 4003));
        cache.update(true, Set.of("youtube"), 5000);
        cache.update(false, Set.of(), 5100);
        assertFalse(cache.anyBlocked(5101));
        assertFalse(cache.blocked(rules.customKey(YOUTUBE), 5101));
        assertFalse(cache.blocked(rules.customKey(INSTAGRAM), 5101));
    }

    @Test public void viewerOnlyTimersSkipOrdinaryPlaybackAndUseTheSameKeyOnTheWeb() {
        AppRules rules = new AppRules("shorts", "reels", "all", Set.of(), Set.of(),
                false, false, false, Map.of("youtube", 60, "instagram", 120, "tiktok", 180));
        assertUsage(rules.usage(YOUTUBE, ALL, null, true), false);
        assertUsage(rules.usage(MUSIC, ALL, null, true), false);
        assertUsage(rules.usage(CHROME, ALL, ChromeSite.YOUTUBE, true), false);
        assertUsage(rules.usage(YOUTUBE, SHORTS, null, false), false, "youtube");
        assertUsage(rules.usage(CHROME, ALL, ChromeSite.SHORTS, true), false, "youtube");
        assertUsage(rules.usage(INSTAGRAM, REELS, null, false), false, "instagram");
        assertUsage(rules.usage(CHROME, ALL, ChromeSite.REELS, false), false, "instagram");
        assertUsage(rules.usage(CHROME, ALL, ChromeSite.TIKTOK, false), false, "tiktok");
        assertUsage(rules.usage(CHROME, ALL, null, false), false);
    }

    @Test public void browserAndWebsiteUseTheirOwnDecisions() {
        AppRules rules = new AppRules("all", "off", "off", Set.of(CHROME), Set.of(),
                false, false, false, Map.of("youtube", 60, CHROME, 180));
        assertUsage(rules.usage(CHROME, ALL, ChromeSite.YOUTUBE, true), false, CHROME, "youtube");
        assertUsage(rules.usage(CHROME, ALL, null, false), false, CHROME);
        assertEquals(OFF, ChromeSite.action(rules, CHROME, null, false, true));
        assertEquals(OFF, ChromeSite.action(rules, CHROME, ChromeSite.YOUTUBE, false, false));
        assertEquals(PAGE, ChromeSite.action(rules, CHROME, ChromeSite.YOUTUBE, false, true));
        assertEquals(ALL, ChromeSite.action(rules, CHROME, ChromeSite.YOUTUBE, true, false));
        assertEquals(ALL, ChromeSite.action(rules, CHROME, ChromeSite.YOUTUBE, true, true));
    }

    @Test public void switchBetweenCustomTimersSendsAnImmediatePulseAndStopsTheOldLease() {
        AppRules rules = timers(Map.of("youtube", 60, "instagram", 120));
        PlaybackSchedule schedule = new PlaybackSchedule();
        schedule.start(rules.usage(YOUTUBE, ALL, null, true), 1);
        Usage next = rules.usage(INSTAGRAM, ALL, null, false);
        assertEquals(PlaybackSchedule.IDLE, schedule.delay(next, 2));
        schedule.finished();
        assertEquals(1998, schedule.delay(rules.usage(MUSIC, ALL, null, true), 3));
        assertEquals(0, schedule.delay(next, 4));
        schedule.start(next, 4);
        schedule.finished();
        assertTrue(schedule.wasPlaying());
        assertEquals(0, schedule.delay(rules.usage(INSTAGRAM, ALL, null, true), 5));
        assertEquals(0, schedule.delay(Usage.IDLE, 6));
    }
}
