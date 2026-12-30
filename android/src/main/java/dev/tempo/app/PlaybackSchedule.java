package dev.tempo.app;

/** One non-overlapping stream of heartbeats for all matching players on this phone. */
final class PlaybackSchedule {
    static final long IDLE = -1;
    static final long INTERVAL = 2000;
    private Boolean lastActive;
    private boolean pending;
    private long next;

    static boolean tracks(String packageName) {
        return "com.google.android.youtube".equals(packageName)
                || "com.google.android.apps.youtube.music".equals(packageName);
    }

    long delay(boolean active, long now) {
        if (pending) return IDLE;
        if (lastActive == null || lastActive != active) return 0;
        return active ? Math.max(0, next - now) : IDLE;
    }

    void start(boolean active, long now) {
        pending = true;
        lastActive = active;
        next = now + INTERVAL;
    }

    void finished() {
        pending = false;
    }

    boolean wasPlaying() {
        return Boolean.TRUE.equals(lastActive);
    }

    boolean pending() {
        return pending;
    }
}
