package dev.tempo.app;

import static org.junit.Assert.*;
import static dev.tempo.app.AppRules.Mode.*;

import java.util.Arrays;
import java.util.Collections;
import org.junit.Test;

public class AppRulesTest {
    @Test public void independentViewerRulesSurviveBreaksWithoutCharging() {
        for (String base : Arrays.asList("off", "shorts")) {
            String instagram = base.equals("off") ? "off" : "reels";
            AppRules rules = new AppRules(base, instagram, "off", Collections.emptyList(), false, true, true);
            assertEquals(OFF, rules.mode(AppRules.YOUTUBE));
            assertEquals(OFF, rules.mode(AppRules.INSTAGRAM));
            assertTrue(rules.enabled().contains(AppRules.YOUTUBE));
            assertTrue(rules.enabled().contains(AppRules.INSTAGRAM));
            assertFalse(rules.enabled().contains(AppRules.MUSIC));
            assertFalse(rules.charge(AppRules.YOUTUBE, SHORTS));
            assertFalse(rules.charge(AppRules.INSTAGRAM, REELS));
            assertFalse(rules.tracksMedia());
            assertFalse(rules.alwaysBlockMedia());
            for (boolean blocked : new boolean[]{true, false}) {
                assertEquals(SHORTS, rules.restriction(AppRules.YOUTUBE, SHORTS, blocked));
                assertEquals(REELS, rules.restriction(AppRules.INSTAGRAM, REELS, blocked));
                assertEquals(OFF, rules.restriction(AppRules.YOUTUBE, ALL, blocked));
                assertEquals(OFF, rules.restriction(AppRules.INSTAGRAM, ALL, blocked));
            }
        }
    }

    @Test public void dailyWholeAppLimitTakesPrecedenceOverPermanentSections() {
        AppRules rules = new AppRules("all", "all", "off", Collections.emptyList(), false, true, true);
        assertTrue(rules.tracksMedia());
        assertFalse(rules.alwaysBlockMedia());
        assertTrue(rules.charge(AppRules.YOUTUBE, ALL));
        assertTrue(rules.charge(AppRules.INSTAGRAM, REELS));
        assertEquals(SHORTS, rules.restriction(AppRules.YOUTUBE, SHORTS, false));
        assertEquals(REELS, rules.restriction(AppRules.INSTAGRAM, REELS, false));
        assertEquals(OFF, rules.restriction(AppRules.YOUTUBE, ALL, false));
        assertEquals(ALL, rules.restriction(AppRules.YOUTUBE, SHORTS, true));
        assertEquals(ALL, rules.restriction(AppRules.INSTAGRAM, REELS, true));
    }

    @Test public void alwaysBlocksWholeServicesWithoutCharging() {
        AppRules rules = new AppRules("always", "always", "always", Collections.emptyList(), false, true, true);
        assertTrue(rules.alwaysBlockMedia());
        assertFalse(rules.tracksMedia());
        assertFalse(rules.active(false, true));
        for (String id : Arrays.asList(AppRules.YOUTUBE, AppRules.MUSIC,
                AppRules.INSTAGRAM, "com.zhiliaoapp.musically")) {
            assertTrue(rules.enabled().contains(id));
            assertEquals(ALWAYS, rules.mode(id));
            assertFalse(rules.charge(id, ALL));
            assertEquals(ALL, rules.restriction(id, ALL, true));
            assertEquals(ALL, rules.restriction(id, ALL, false));
            assertEquals(OFF, AppRules.NONE.restriction(id, ALL, true));
        }
    }

    @Test public void timedViewersStillRespectSharedBreaks() {
        AppRules rules = new AppRules("shorts", "reels", "off", Collections.emptyList());
        assertEquals(SHORTS, rules.viewer(AppRules.YOUTUBE));
        assertEquals(REELS, rules.viewer(AppRules.INSTAGRAM));
        assertTrue(rules.charge(AppRules.YOUTUBE, SHORTS));
        assertFalse(rules.charge(AppRules.YOUTUBE, ALL));
        assertEquals(OFF, rules.restriction(AppRules.YOUTUBE, SHORTS, false));
        assertEquals(SHORTS, rules.restriction(AppRules.YOUTUBE, SHORTS, true));
        assertEquals(OFF, rules.restriction(AppRules.INSTAGRAM, ALL, true));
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
