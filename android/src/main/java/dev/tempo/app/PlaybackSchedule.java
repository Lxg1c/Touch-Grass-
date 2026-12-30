package dev.tempo.app;

/** One non-overlapping stream of heartbeats for all matching players on this phone. */
final class PlaybackSchedule {
    static final long IDLE = -1;
    static final long INTERVAL = 2000;
    private AppRules.Usage previous;
    private boolean pending;
    private long next;

    static boolean tracks(String packageName) {
        return "com.google.android.youtube".equals(packageName)
                || "com.google.android.apps.youtube.music".equals(packageName);
    }

    long delay(AppRules.Usage usage, long now) {
        if (pending) return IDLE;
        if (!usage.sameAs(previous)) return 0;
        return usage.active() ? Math.max(0, next - now) : IDLE;
    }

    void start(AppRules.Usage usage, long now) {
        pending = true;
        previous = usage;
        next = now + INTERVAL;
    }

    void finished() {
        pending = false;
    }

    boolean wasPlaying() {
        return previous != null && previous.active();
    }

    boolean pending() {
        return pending;
    }
}
