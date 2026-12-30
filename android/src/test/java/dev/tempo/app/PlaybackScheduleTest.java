package dev.tempo.app;

import static org.junit.Assert.*;
import org.junit.Test;

public class PlaybackScheduleTest {
    private static final AppRules.Usage SHARED = new AppRules("all", "off", "off",
            java.util.Collections.emptySet()).usage(null, AppRules.Mode.OFF, null, true);
    @Test public void ignoresUnrelatedPlayers() {
        assertTrue(PlaybackSchedule.tracks("com.google.android.youtube"));
        assertTrue(PlaybackSchedule.tracks("com.google.android.apps.youtube.music"));
        assertFalse(PlaybackSchedule.tracks("com.google.android.youtube.kids"));
        assertFalse(PlaybackSchedule.tracks("com.android.chrome"));
    }

    @Test public void registersOnceWhileIdle() {
        PlaybackSchedule schedule = new PlaybackSchedule();
        assertEquals(0, schedule.delay(AppRules.Usage.IDLE, 0));
        schedule.start(AppRules.Usage.IDLE, 0);
        schedule.finished();
        assertEquals(PlaybackSchedule.IDLE, schedule.delay(AppRules.Usage.IDLE, 120_000));
        assertEquals(0, schedule.delay(SHARED, 120_001));
    }

    @Test public void neverOverlapsPulsesAndAccountsForNetworkLatency() {
        PlaybackSchedule schedule = new PlaybackSchedule();
        assertEquals(0, schedule.delay(SHARED, 0));
        schedule.start(SHARED, 0);
        assertEquals(PlaybackSchedule.IDLE, schedule.delay(SHARED, 50));
        schedule.finished();
        assertEquals(1900, schedule.delay(SHARED, 100));
        assertEquals(0, schedule.delay(SHARED, 2000));
        schedule.start(SHARED, 2000);
        assertEquals(PlaybackSchedule.IDLE, schedule.delay(SHARED, 5500));
        schedule.finished();
        assertEquals(0, schedule.delay(SHARED, 5600));
    }

    @Test public void sendsAnImmediateStopAndThenSleeps() {
        PlaybackSchedule schedule = new PlaybackSchedule();
        schedule.start(SHARED, 10);
        assertTrue(schedule.wasPlaying());
        assertEquals(PlaybackSchedule.IDLE, schedule.delay(AppRules.Usage.IDLE, 20));
        schedule.finished();
        assertEquals(0, schedule.delay(AppRules.Usage.IDLE, 30));
        schedule.start(AppRules.Usage.IDLE, 30);
        schedule.finished();
        assertFalse(schedule.wasPlaying());
        assertEquals(PlaybackSchedule.IDLE, schedule.delay(AppRules.Usage.IDLE, 40));
        assertEquals(0, schedule.delay(SHARED, 50));
    }
}
