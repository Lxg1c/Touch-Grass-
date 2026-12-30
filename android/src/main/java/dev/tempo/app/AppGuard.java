package dev.tempo.app;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.KeyguardManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.res.Configuration;
import android.graphics.Rect;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;

import java.util.Collections;
import java.util.List;
import java.util.Set;

/** Optional, user-enabled foreground enforcement. Never read text or input events. */
public final class AppGuard extends AccessibilityService {
    private static final String[] SHORTS = {
            "reel_player_page_container", "reel_recycler", "reel_watch_player", "reel_watch_fragment_root"
    };
    private static final String[] REELS = {"clips_viewer_view_pager", "clips_viewer_pager"};
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable scan = this::inspect;
    private final Runnable retryHome = this::retryWholeApp;
    private UsageMonitor monitor;
    private AppRules rules = AppRules.NONE;
    private Set<String> selected = Collections.emptySet();
    private Match matching;
    private ReelCover cover;
    private long coverAfter;
    private long nextExit;
    private long nextScan;
    private long launchUntil;
    private boolean triedBack;
    private static final class Match {
        final String id;
        final List<Rect> areas;

        Match(String id) {
            this(id, Collections.emptyList());
        }

        Match(String id, List<Rect> areas) {
            this.id = id;
            this.areas = areas;
        }

        boolean feed() {
            return !areas.isEmpty();
        }

        boolean sameScreen(Match other) {
            return other != null && id.equals(other.id) && feed() == other.feed();
        }
    }

    private final BroadcastReceiver display = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            clearCover();
            if (monitor != null && !selected.isEmpty()) rescan();
        }
    };

    @Override
    protected void onServiceConnected() {
        if (monitor != null) {
            configure(rules);
            return;
        }
        // Package-filtered events may miss transitions via Home and Recents.
        // Always query the current root instead of retaining a previous window.
        if (Build.VERSION.SDK_INT >= 33) setCacheEnabled(false);
        cover = new ReelCover(this);
        monitor = UsageMonitor.get(this);
        IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_OFF);
        filter.addAction(Intent.ACTION_SCREEN_ON);
        filter.addAction(Intent.ACTION_USER_PRESENT);
        registerReceiver(display, filter);
        monitor.attachGuard(this);
    }

    void configure(AppRules updated) {
        clearCover();
        rules = updated;
        selected = rules.enabled();
        if (!selected.isEmpty()) {
            AppPicker picker = new AppPicker(this);
            selected.removeIf(id -> !picker.allowed(id));
        }
        AccessibilityServiceInfo info = getServiceInfo();
        if (info != null) {
            // An empty package filter means ALL apps. Use a harmless sentinel instead.
            info.packageNames = selected.isEmpty()
                    ? new String[]{getPackageName()} : selected.toArray(new String[0]);
            boolean viewers = selected.stream().anyMatch(id -> rules.mode(id) != AppRules.Mode.ALL);
            info.eventTypes = AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
                    | (viewers ? AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED : 0)
                    | (rules.mode(AppRules.INSTAGRAM) == AppRules.Mode.REELS ? AccessibilityEvent.TYPE_VIEW_SCROLLED : 0);
            info.notificationTimeout = 35;
            setServiceInfo(info);
        }
        main.removeCallbacks(scan);
        main.removeCallbacks(retryHome);
        matching = null;
        nextExit = 0;
        triedBack = false;
        if (!selected.isEmpty()) rescan();
        if (monitor != null) monitor.refresh();
    }

    private void rescan() {
        // A launch event can arrive before Android exposes the new root window.
        launchUntil = SystemClock.uptimeMillis() + 1800;
        main.removeCallbacks(scan);
        main.post(scan);
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (monitor == null || event.getPackageName() == null) return;
        String id = event.getPackageName().toString();
        if (!selected.contains(id)) return;
        if (event.getEventType() == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED
                && rules.mode(id) == AppRules.Mode.ALL) return;
        if (event.getEventType() == AccessibilityEvent.TYPE_VIEW_SCROLLED) {
            if (!AppRules.INSTAGRAM.equals(id)) return;
            clearCover();
            coverAfter = SystemClock.uptimeMillis() + 100;
        } else if (event.getEventType() == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
            clearCover();
            nextScan = 0;
            launchUntil = SystemClock.uptimeMillis() + 1800;
        }
        main.removeCallbacks(scan);
        main.postAtTime(scan, Math.max(SystemClock.uptimeMillis(), nextScan));
    }

    boolean interactive() {
        return getSystemService(PowerManager.class).isInteractive()
                && !getSystemService(KeyguardManager.class).isKeyguardLocked();
    }

    boolean active() {
        return matching != null;
    }

    private void inspect() {
        if (monitor == null) return;
        Match current = matchForeground();
        boolean changed = current == null ? matching != null : !current.sameScreen(matching);
        matching = current;
        if (current == null || !current.feed() || !monitor.blockedNow()) clearCover();
        else if (!changed) showCover(current);
        if (changed) {
            main.removeCallbacks(retryHome);
            triedBack = false;
            nextExit = 0;
            monitor.foregroundChanged();
        }
        nextScan = SystemClock.uptimeMillis() + (cover.visible() ? 80 : 160);
        // A warm launch can produce no window event at all. Keep a low-rate local
        // fallback while unlocked, even after the launcher becomes visible.
        if (!selected.isEmpty() && interactive()) {
            long delay = current != null && current.feed() ? 140
                    : SystemClock.uptimeMillis() < launchUntil ? 180
                    : current != null ? 500 : monitor.blockedNow() ? 320 : 1000;
            main.postDelayed(scan, delay);
        }
    }

    private Match matchForeground() {
        try {
            return readForeground();
        } catch (IllegalStateException | SecurityException windowGone) {
            // A service disconnect or an app switch can invalidate a previously visible node.
            clearCover();
            return null;
        }
    }

    @SuppressWarnings("deprecation") // recycle is required before API 33.
    private Match readForeground() {
        if (selected.isEmpty() || !interactive()) return null;
        // Do not prefetch descendants when checking the active package.
        AccessibilityNodeInfo root = Build.VERSION.SDK_INT >= 33
                ? getRootInActiveWindow(0) : getRootInActiveWindow();
        if (root == null) return null;
        try {
            if (!root.isVisibleToUser() || root.getPackageName() == null) return null;
            String id = root.getPackageName().toString();
            if (!selected.contains(id)) return null;
            switch (rules.mode(id)) {
                case ALL: return new Match(id);
                case SHORTS: return viewer(root, id, SHORTS) ? new Match(id) : null;
                case REELS:
                    if (viewer(root, id, REELS)) return new Match(id);
                    List<Rect> areas = InstagramFeed.visibleVideos(root);
                    return areas.isEmpty() ? null : new Match(id, areas);
                default: return null;
            }
        } finally {
            root.recycle();
        }
    }

    @SuppressWarnings("deprecation")
    private boolean viewer(AccessibilityNodeInfo root, String id, String[] ids) {
        Rect window = new Rect();
        root.getBoundsInScreen(window);
        for (String viewId : ids) {
            List<AccessibilityNodeInfo> nodes = root.findAccessibilityNodeInfosByViewId(id + ":id/" + viewId);
            boolean found = false;
            for (AccessibilityNodeInfo node : nodes) {
                Rect bounds = new Rect();
                node.getBoundsInScreen(bounds);
                if (node.isVisibleToUser() && bounds.intersect(window)
                        && AppRules.viewerSize(bounds.width(), bounds.height(), window.width(), window.height())) {
                    found = true;
                }
                node.recycle();
            }
            if (found) return true;
        }
        return false;
    }

    // A rapid reopen can skip the transition through the launcher entirely.
    // Retry locally only while the same whole-app screen is still blocked.
    private void retryWholeApp() {
        if (monitor != null && matching != null
                && BlockCache.retryHome(monitor.blockedNow(), rules.mode(matching.id))) {
            leaveIfStillMatching();
        }
    }

    AppRules.Mode leaveIfStillMatching() {
        long now = SystemClock.elapsedRealtime();
        if (matching == null) return AppRules.Mode.OFF;
        Match current = matchForeground();
        if (!matching.sameScreen(current)) {
            clearCover();
            return AppRules.Mode.OFF;
        }
        if (current.feed()) {
            showCover(current);
            return AppRules.Mode.OFF; // An embedded player never triggers Back or Home.
        }
        if (now < nextExit) return AppRules.Mode.OFF;
        // Roles such as the default phone app may have changed since configuration.
        if (!new AppPicker(this).allowed(current.id)) return AppRules.Mode.OFF;
        AppRules.Mode mode = rules.mode(current.id);
        nextExit = now + (mode == AppRules.Mode.ALL ? 350 : 900);
        if (mode == AppRules.Mode.ALL) {
            main.removeCallbacks(retryHome);
            main.postDelayed(retryHome, BlockCache.RETRY_HOME_MS);
        }
        // Exit just the short-video viewer first, so reopening still allows the normal feed.
        if (mode != AppRules.Mode.ALL && !triedBack) {
            triedBack = true;
            if (performGlobalAction(GLOBAL_ACTION_BACK)) return mode;
        }
        if (!performGlobalAction(GLOBAL_ACTION_HOME)) return AppRules.Mode.OFF;
        launchUntil = SystemClock.uptimeMillis() + 1800;
        return mode;
    }

    private void showCover(Match current) {
        if (SystemClock.uptimeMillis() >= coverAfter) cover.show(current.areas);
    }

    void clearCover() {
        if (cover != null) cover.clear();
    }

    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        clearCover();
        if (monitor != null && !selected.isEmpty()) rescan();
    }

    @Override
    public void onInterrupt() {
        clearCover();
        main.removeCallbacks(scan);
        main.removeCallbacks(retryHome);
        matching = null;
        if (monitor != null) monitor.refresh();
        if (monitor != null && !selected.isEmpty()) main.postDelayed(scan, 600);
    }

    private void detach() {
        clearCover();
        main.removeCallbacks(scan);
        main.removeCallbacks(retryHome);
        if (monitor != null) {
            unregisterReceiver(display);
            monitor.detachGuard(this);
        }
        monitor = null;
        matching = null;
    }

    @Override
    public boolean onUnbind(Intent intent) {
        detach();
        return super.onUnbind(intent);
    }

    @Override
    public void onDestroy() {
        detach();
        super.onDestroy();
    }
}
