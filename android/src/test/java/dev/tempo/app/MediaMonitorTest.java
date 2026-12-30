package dev.tempo.app;

import static dev.tempo.app.MediaMonitor.Result.*;
import static org.junit.Assert.*;

import org.junit.Test;

import java.util.concurrent.atomic.AtomicBoolean;

public class MediaMonitorTest {
    @Test public void deniedAccessPreventsReadAndControl() {
        assertEquals(DENIED, MediaMonitor.inspect(() -> false, () -> {
            fail("Read playback state after revocation");
            return true;
        }, () -> fail("Paused without access")));
    }

    @Test public void revocationDuringReadPreventsPause() {
        AtomicBoolean granted = new AtomicBoolean(true);
        assertEquals(DENIED, MediaMonitor.inspect(granted::get, () -> {
            granted.set(false);
            return true;
        }, () -> fail("Paused after revocation")));
    }

    @Test public void onlyPlayingSessionsArePaused() {
        AtomicBoolean paused = new AtomicBoolean();
        assertEquals(IDLE, MediaMonitor.inspect(() -> true, () -> false, () -> paused.set(true)));
        assertFalse(paused.get());
        assertEquals(PLAYING, MediaMonitor.inspect(() -> true, () -> true, null));
        assertFalse(paused.get());
        assertEquals(PLAYING, MediaMonitor.inspect(() -> true, () -> true, () -> paused.set(true)));
        assertTrue(paused.get());
    }
}
