package dev.tempo.app;

import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/** Briefly reuse a confirmed block on a warm launch. A host pause always wins. */
final class BlockCache {
    static final long RECHECK_MS = 2000;
    private long validUntil;
    private boolean shared;
    private Set<String> apps = Collections.emptySet();

    void update(boolean blocked, Set<String> blockedApps, long now) {
        shared = blocked;
        apps = blockedApps.isEmpty() ? Collections.emptySet() : new HashSet<>(blockedApps);
        validUntil = shared || !apps.isEmpty() ? now + 2 * RECHECK_MS : 0;
    }

    boolean anyBlocked(long now) {
        return now < validUntil;
    }

    boolean blocked(String key, long now) {
        return anyBlocked(now) && (key == null ? shared : apps.contains(key));
    }
}
