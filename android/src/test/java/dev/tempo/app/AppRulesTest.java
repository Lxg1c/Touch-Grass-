package dev.tempo.app;

import static org.junit.Assert.*;
import static dev.tempo.app.AppRules.Mode.*;

import java.util.Arrays;
import java.util.Collections;
import org.junit.Test;

public class AppRulesTest {
    @Test public void quickRetryOnlyAppliesToWholeAppsWhileStillBlocked() {
        BlockCache cache = new BlockCache();
        cache.update(true, 0);
        long retry = BlockCache.RETRY_HOME_MS;
        assertTrue(retry >= 350 && retry <= 450);
        assertTrue(BlockCache.retryHome(cache.blocked(retry), ALL));
        for (AppRules.Mode mode : Arrays.asList(OFF, SHORTS, REELS)) {
            assertFalse(BlockCache.retryHome(cache.blocked(retry), mode));
        }
        cache.update(false, retry - 1);
        assertFalse(BlockCache.retryHome(cache.blocked(retry), ALL));
    }

    @Test public void defaultsTrackAllSupportedApps() {
        AppRules rules = new AppRules("all", "all", "all", Collections.emptyList());
        assertEquals(ALL, rules.mode(AppRules.YOUTUBE));
        assertEquals(ALL, rules.mode(AppRules.MUSIC));
        assertEquals(ALL, rules.mode(AppRules.INSTAGRAM));
        assertEquals(ALL, rules.mode("com.zhiliaoapp.musically"));
        assertEquals(ALL, rules.mode("com.ss.android.ugc.trill"));
        assertEquals(OFF, rules.mode("com.android.chrome"));
    }

    @Test public void shortsDoNotBlockOrdinaryMediaWithoutAccessibility() {
        AppRules rules = new AppRules("shorts", "reels", "off", Collections.emptyList());
        assertEquals(SHORTS, rules.mode(AppRules.YOUTUBE));
        assertEquals(OFF, rules.mode(AppRules.MUSIC));
        assertEquals(REELS, rules.mode(AppRules.INSTAGRAM));
        assertFalse(rules.active(false, true));
        assertTrue(rules.active(true, false));
        assertTrue(rules.active(true, true));
        assertFalse(rules.enabled().contains("com.ss.android.ugc.trill"));
    }

    @Test public void customRulesCannotOverrideDedicatedOrCriticalApps() {
        AppRules rules = new AppRules("off", "off", "off", Arrays.asList(
                "dev.tempo.app", "android", "com.android.settings", "com.android.systemui",
                "com.android.dialer", "com.google.android.apps.nexuslauncher", "com.android.phone",
                "com.google.android.permissioncontroller", "com.android.emergency",
                "com.google.android.apps.safetyhub", "com.vendor.incallui", AppRules.YOUTUBE,
                AppRules.INSTAGRAM, "com.ss.android.ugc.trill", "com.example.chat"));
        assertEquals(Collections.singleton("com.example.chat"), rules.enabled());
        assertFalse(rules.active(false, true));
        assertEquals(ALL, rules.mode("com.example.chat"));
        assertEquals(OFF, rules.mode("com.example.chat.extra"));
    }

    @Test public void unknownValuesDefaultToOff() {
        AppRules rules = new AppRules("reels", "shorts", "partial", Collections.emptyList());
        assertTrue(rules.enabled().isEmpty());
        assertTrue(AppRules.NONE.enabled().isEmpty());
        assertFalse(AppRules.NONE.active(false, true));
    }

    @Test public void thumbnailsAreTooSmallToBeFullScreenViewers() {
        assertTrue(AppRules.viewerSize(1000, 1700, 1080, 1920));
        assertFalse(AppRules.viewerSize(300, 240, 1080, 1920));
        assertFalse(AppRules.viewerSize(1080, 320, 1080, 1920));
        assertFalse(AppRules.viewerSize(1080, 1920, 0, 0));
    }

    @Test public void overlappingServicesKeepOnlyOneTimeline() {
        AppRules rules = new AppRules("all", "all", "all", Collections.emptyList());
        PlaybackSchedule schedule = new PlaybackSchedule();
        schedule.start(rules.active(true, false), 0);
        assertTrue(schedule.pending());
        schedule.finished();
        assertEquals(1800, schedule.delay(rules.active(true, true), 200));
        assertEquals(1100, schedule.delay(rules.active(false, true), 900));
        assertEquals(0, schedule.delay(rules.active(false, false), 1000));
        schedule.start(false, 1000);
        schedule.finished();
        assertFalse(schedule.pending());
        assertEquals(PlaybackSchedule.IDLE, schedule.delay(false, 1200));
    }
}
