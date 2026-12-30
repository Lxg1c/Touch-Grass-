package dev.tempo.app;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.KeyguardManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.res.Configuration;
import android.graphics.Point;
import android.graphics.Rect;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;

import java.util.Collections;
import java.util.List;
import java.util.Set;

/** Optional foreground enforcement. Only the Shorts navigation label needs a string match. */
public final class AppGuard extends AccessibilityService {
    private static final String[] SHORTS = {
            "reel_player_page_container", "reel_recycler", "reel_watch_player", "reel_watch_fragment_root"
    };
    private static final String[] REELS = {"clips_viewer_view_pager", "clips_viewer_pager"};
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable scan = this::inspect;
    private final Runnable exit = this::verifyAndExit;
    private final NavigationGate navigation = new NavigationGate();
    private UsageMonitor monitor;
    private AppRules rules = AppRules.NONE;
    private Set<String> selected = Collections.emptySet();
    private Match matching;
    private ReelCover cover;
    private TabLock tab;
    private boolean tabConfirmed;
    private Match pending;
    private AppRules.Mode pendingAction;
    private long nextScan;
    private long launchUntil;
    private static final class Match {
        final String id;
        final int window;
        final AppRules.Mode screen;
        final List<Rect> areas;

        Match(String id, int window, AppRules.Mode screen) {
            this(id, window, screen, Collections.emptyList());
        }

        Match(String id, int window, AppRules.Mode screen, List<Rect> areas) {
            this.id = id;
            this.window = window;
            this.screen = screen;
            this.areas = areas;
        }

        boolean feed() {
            return !areas.isEmpty();
        }

        boolean sameScreen(Match other) {
            return other != null && id.equals(other.id) && window == other.window
                    && screen == other.screen && feed() == other.feed();
        }
    }

    private final BroadcastReceiver display = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            cancelExit();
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
        tab = new TabLock(this);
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
            info.flags |= AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS
                    | AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS;
            boolean viewers = selected.stream().anyMatch(id -> rules.viewer(id) != AppRules.Mode.OFF);
            info.eventTypes = AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
                    | (viewers ? AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED
                            | AccessibilityEvent.TYPE_VIEW_SELECTED | AccessibilityEvent.TYPE_VIEW_CLICKED : 0)
                    | (rules.viewer(AppRules.INSTAGRAM) == AppRules.Mode.REELS ? AccessibilityEvent.TYPE_VIEW_SCROLLED : 0);
            info.notificationTimeout = 0;
            setServiceInfo(info);
        }
        main.removeCallbacks(scan);
        cancelExit();
        matching = null;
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
                && rules.viewer(id) == AppRules.Mode.OFF) return;
        if (event.getEventType() == AccessibilityEvent.TYPE_VIEW_SCROLLED) {
            if (!AppRules.INSTAGRAM.equals(id)) return;
            // Track the frame through the scroll instead of uncovering it until scrolling stops.
            nextScan = Math.min(nextScan, SystemClock.uptimeMillis() + 16);
        } else if (event.getEventType() == AccessibilityEvent.TYPE_VIEW_SELECTED
                || event.getEventType() == AccessibilityEvent.TYPE_VIEW_CLICKED) {
            nextScan = 0;
            launchUntil = SystemClock.uptimeMillis() + 500;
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
        return matching != null && rules.charge(matching.id, matching.screen);
    }

    private void inspect() {
        if (monitor == null) return;
        tabConfirmed = false;
        Match current = matchForeground();
        if (!tabConfirmed) tab.clear();
        boolean changed = current == null ? matching != null : !current.sameScreen(matching);
        boolean wasActive = active();
        matching = current;
        if (changed) {
            cancelExit();
            if (wasActive != active()) monitor.foregroundChanged();
        }
        enforce();
        nextScan = SystemClock.uptimeMillis() + (cover.visible() ? 32 : 60);
        // A warm launch can produce no window event at all. Keep a low-rate local
        // fallback while unlocked, even after the launcher becomes visible.
        if (!selected.isEmpty() && interactive()) {
            long delay = tab.visible() || cover.visible() ? 110
                    : SystemClock.uptimeMillis() < launchUntil ? 80
                    : current != null ? 500 : monitor.blockedNow() ? 320 : 1000;
            main.postDelayed(scan, delay);
        }
    }

    private Match matchForeground() {
        try {
            return readForeground();
        } catch (IllegalArgumentException | IllegalStateException | SecurityException windowGone) {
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
            if (!root.isVisibleToUser() || root.getPackageName() == null || !eligibleWindow(root)) return null;
            String id = root.getPackageName().toString();
            if (id.isEmpty()) return null;
            if (!selected.contains(id)) {
                // A verified, unrelated foreground app ends the previous visit,
                // even if its player is still visible as an inactive PiP.
                navigation.observe(null, false);
                return null;
            }
            int window = root.getWindowId();
            AppRules.Mode viewer = rules.viewer(id);
            if (viewer != AppRules.Mode.OFF) {
                if (viewer(root, id, viewer == AppRules.Mode.SHORTS ? SHORTS : REELS)) {
                    tab.clear();
                    navigation.observe(id, true);
                    return new Match(id, window, viewer);
                }
                if (rules.restriction(id, viewer, monitor.blockedNow()) == viewer) {
                    Rect target = TabLock.find(root, id);
                    if (target != null) {
                        tab.show(window, target, id, () -> {
                            if (monitor != null) monitor.exited(id, viewer);
                        });
                        tabConfirmed = true;
                    }
                }
                if (viewer == AppRules.Mode.REELS) {
                    List<Rect> areas = InstagramFeed.visibleVideos(root);
                    if (!areas.isEmpty()) {
                        navigation.observe(id, false);
                        return new Match(id, window, viewer, areas);
                    }
                }
            }
            navigation.observe(id, false);
            AppRules.Mode mode = rules.mode(id);
            return mode == AppRules.Mode.ALL || mode == AppRules.Mode.ALWAYS
                    ? new Match(id, window, AppRules.Mode.ALL) : null;
        } finally {
            root.recycle();
        }
    }

    // getRootInActiveWindow can point at a floating YouTube player even
    // after another app gained focus. Only inspect window metadata here.
    @SuppressWarnings("deprecation")
    private boolean eligibleWindow(AccessibilityNodeInfo root) {
        Point display = new Point();
        getSystemService(WindowManager.class).getDefaultDisplay().getRealSize(display);
        Rect rootBounds = new Rect();
        root.getBoundsInScreen(rootBounds);
        if (!fullSize(display, rootBounds)) return false;
        List<AccessibilityWindowInfo> windows = getWindows();
        if (windows == null || windows.isEmpty()) return false;
        try {
            int rootId = root.getWindowId();
            NavigationGate.WindowCheck check = new NavigationGate.WindowCheck(rootId);
            Rect windowBounds = new Rect();
            for (AccessibilityWindowInfo window : windows) {
                if (window == null || window.getType() == AccessibilityWindowInfo.TYPE_SPLIT_SCREEN_DIVIDER) {
                    return false;
                }
                check.add(window.getId(), window.getType() == AccessibilityWindowInfo.TYPE_APPLICATION,
                        window.isActive(), window.isFocused(), window.isInPictureInPictureMode());
                if (window.getId() == rootId) window.getBoundsInScreen(windowBounds);
            }
            return check.eligible(rootBounds.equals(windowBounds)) && fullSize(display, windowBounds);
        } finally {
            if (Build.VERSION.SDK_INT < 33) {
                for (AccessibilityWindowInfo window : windows) if (window != null) window.recycle();
            }
        }
    }

    private static boolean fullSize(Point display, Rect bounds) {
        return NavigationGate.fullSize(display.x, display.y, bounds.left, bounds.top, bounds.right, bounds.bottom);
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

    private void cancelExit() {
        main.removeCallbacks(exit);
        pending = null;
    }

    void enforce() {
        AppRules.Mode action = monitor == null || matching == null ? AppRules.Mode.OFF
                : rules.restriction(matching.id, matching.screen, monitor.blockedNow());
        if (pending != null && pendingAction != action) cancelExit();
        if (action == AppRules.Mode.REELS && matching.feed()) {
            cover.show(matching.areas);
            return;
        }
        if (cover != null) cover.clear();
        if (action == AppRules.Mode.OFF || pending != null
                || !navigation.ready(matching.id, action, SystemClock.elapsedRealtime())) return;
        boolean youtube = action == AppRules.Mode.ALL && AppRules.YOUTUBE.equals(matching.id);
        if (youtube) monitor.pauseYouTube();
        pending = matching;
        pendingAction = action;
        main.postDelayed(exit, youtube ? 350 : action == AppRules.Mode.ALL ? 100 : 0);
    }

    private void verifyAndExit() {
        Match expected = pending;
        pending = null;
        if (monitor == null || expected == null || !expected.sameScreen(matching)) return;
        if (pendingAction != rules.restriction(expected.id, expected.screen, monitor.blockedNow())) return;
        if (!new AppPicker(this).allowed(expected.id)) return;
        boolean home = pendingAction == AppRules.Mode.ALL;
        if (home && AppRules.YOUTUBE.equals(expected.id) && monitor.youtubePlaying()) return;
        Match current = matchForeground();
        if (!expected.sameScreen(current) || !navigation.claim(expected.id, pendingAction,
                SystemClock.elapsedRealtime())) return;
        // Never repeat Home on the same visit, even if Android rejected the
        // action. A viewer restriction can only go Back, never Home.
        if (performGlobalAction(home ? GLOBAL_ACTION_HOME : GLOBAL_ACTION_BACK)) {
            monitor.exited(expected.id, expected.screen);
            launchUntil = SystemClock.uptimeMillis() + 1800;
        }
    }

    void clearCover() {
        if (cover != null) cover.clear();
        if (tab != null) tab.clear();
    }

    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        cancelExit();
        clearCover();
        if (monitor != null && !selected.isEmpty()) rescan();
    }

    @Override
    public void onInterrupt() {
        clearCover();
        main.removeCallbacks(scan);
        cancelExit();
        matching = null;
        if (monitor != null) monitor.refresh();
        if (monitor != null && !selected.isEmpty()) main.postDelayed(scan, 600);
    }

    private void detach() {
        clearCover();
        main.removeCallbacks(scan);
        cancelExit();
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
