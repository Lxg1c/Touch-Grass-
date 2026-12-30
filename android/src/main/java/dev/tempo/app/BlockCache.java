package dev.tempo.app;

/** Briefly reuse a confirmed block on a warm launch. A host pause always wins. */
final class BlockCache {
    static final long RECHECK_MS = 2000;
    static final long RETRY_HOME_MS = 380;
    private long validUntil;

    void update(boolean blocked, long now) {
        validUntil = blocked ? now + 2 * RECHECK_MS : 0;
    }

    boolean blocked(long now) {
        return now < validUntil;
    }

    static boolean retryHome(boolean blocked, AppRules.Mode mode) {
        return blocked && mode == AppRules.Mode.ALL;
    }
}
