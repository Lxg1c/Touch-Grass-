package dev.tempo.app;

import static org.junit.Assert.*;
import org.junit.Test;

public class PlaybackScheduleTest {
    @Test public void ignoresUnrelatedPlayers() {
        assertTrue(PlaybackSchedule.tracks("com.google.android.youtube"));
        assertTrue(PlaybackSchedule.tracks("com.google.android.apps.youtube.music"));
        assertFalse(PlaybackSchedule.tracks("com.google.android.youtube.kids"));
        assertFalse(PlaybackSchedule.tracks("com.android.chrome"));
    }

    @Test public void registersOnceWhileIdle() {
        PlaybackSchedule schedule = new PlaybackSchedule();
        assertEquals(0, schedule.delay(false, 0));
        schedule.start(false, 0);
        schedule.finished();
        assertEquals(PlaybackSchedule.IDLE, schedule.delay(false, 120_000));
        assertEquals(0, schedule.delay(true, 120_001));
    }

    @Test public void neverOverlapsPulsesAndAccountsForNetworkLatency() {
        PlaybackSchedule schedule = new PlaybackSchedule();
        assertEquals(0, schedule.delay(true, 0));
        schedule.start(true, 0);
        assertEquals(PlaybackSchedule.IDLE, schedule.delay(true, 50));
        schedule.finished();
        assertEquals(1900, schedule.delay(true, 100));
        assertEquals(0, schedule.delay(true, 2000));
        schedule.start(true, 2000);
        assertEquals(PlaybackSchedule.IDLE, schedule.delay(true, 5500));
        schedule.finished();
        assertEquals(0, schedule.delay(true, 5600));
    }

    @Test public void sendsAnImmediateStopAndThenSleeps() {
        PlaybackSchedule schedule = new PlaybackSchedule();
        schedule.start(true, 10);
        assertTrue(schedule.wasPlaying());
        assertEquals(PlaybackSchedule.IDLE, schedule.delay(false, 20));
        schedule.finished();
        assertEquals(0, schedule.delay(false, 30));
        schedule.start(false, 30);
        schedule.finished();
        assertFalse(schedule.wasPlaying());
        assertEquals(PlaybackSchedule.IDLE, schedule.delay(false, 40));
        assertEquals(0, schedule.delay(true, 50));
    }
}
