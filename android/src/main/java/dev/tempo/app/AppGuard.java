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
import android.util.Log;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;

import java.util.Collections;
import java.util.List;
import java.util.Set;

/** Foreground enforcement with separately opted-in browser address checks. */
public final class AppGuard extends AccessibilityService {
    private static void trace(String reason) {
        if (BuildConfig.DEBUG && Log.isLoggable("TGGuard", Log.DEBUG)) Log.d("TGGuard", reason);
    }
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
    private Set<String> browsers = Collections.emptySet();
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
        final ChromeSite site;

        Match(String id, int window, AppRules.Mode screen) {
            this(id, window, screen, Collections.emptyList());
        }

        Match(String id, int window, AppRules.Mode screen, List<Rect> areas) {
            this(id, window, screen, areas, null);
        }

        Match(String id, int window, AppRules.Mode screen, List<Rect> areas, ChromeSite site) {
            this.id = id;
            this.window = window;
            this.screen = screen;
            this.areas = areas;
            this.site = site;
        }

        AppRules.Mode action(AppRules rules, UsageMonitor monitor) {
            return site != null ? ChromeSite.action(rules, id, site,
                    monitor.blockedNow(id), monitor.blockedNow(site.service))
                    : rules.restriction(id, screen, monitor.blockedNow(id));
        }

        boolean feed() {
            return !areas.isEmpty();
        }

        boolean sameScreen(Match other) {
            return other != null && id.equals(other.id) && window == other.window
                    && screen == other.screen && site == other.site && feed() == other.feed();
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
        browsers = monitor != null && ChromeSite.hasRules(rules)
                ? monitor.browserPackages() : Collections.emptySet();
        selected.addAll(browsers);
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
                    | (viewers || !browsers.isEmpty() ? AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED : 0)
                    | (viewers ? AccessibilityEvent.TYPE_VIEW_SELECTED | AccessibilityEvent.TYPE_VIEW_CLICKED : 0)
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
                && rules.viewer(id) == AppRules.Mode.OFF && !browsers.contains(id)) return;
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

    AppRules.Usage usage(boolean media) {
        return matching == null ? rules.usage(null, AppRules.Mode.OFF, null, media)
                : rules.usage(matching.id, matching.screen, matching.site, media);
    }

    private void inspect() {
        if (monitor == null) return;
        tabConfirmed = false;
        Match current = matchForeground();
        if (!tabConfirmed) tab.clear();
        boolean changed = current == null ? matching != null : !current.sameScreen(matching);
        if (changed) {
            trace(current == null ? "Foreground cleared" : "Restricted foreground matched");
            AppRules.Usage before = usage(false);
            matching = current;
            cancelExit();
            if (!before.sameAs(usage(false))) monitor.foregroundChanged();
        } else matching = current;
        enforce();
        nextScan = SystemClock.uptimeMillis() + (cover.visible() ? 32 : 60);
        // A warm launch can produce no window event at all. Keep a low-rate local
        // fallback while unlocked, even after the launcher becomes visible.
        if (!selected.isEmpty() && (navigation.watchingHome(SystemClock.elapsedRealtime()) || interactive())) {
            long delay = tab.visible() || cover.visible() ? 110
                    : SystemClock.uptimeMillis() < launchUntil ? 80
                    : current != null ? 500 : monitor.anyBlocked() ? 320 : 1000;
            main.postDelayed(scan, delay);
        }
    }

    private Match matchForeground() {
        int focused = -1;
        try {
            boolean waiting = navigation.waitingForDeparture();
            if (waiting && interactive()) focused = focusedWindow();
            if (navigation.watchingHome(SystemClock.elapsedRealtime())) {
                navigation.observeDeparture(focused);
                if (!navigation.waitingForDeparture()) trace("Home departure observed");
                return null;
            }
            Match match = readForeground();
            if (match == null && waiting) navigation.observeDeparture(focused);
            return match;
        } catch (IllegalArgumentException | IllegalStateException | SecurityException windowGone) {
            // A service disconnect or an app switch can invalidate a previously visible node.
            navigation.observeDeparture(focused);
            clearCover();
            return null;
        }
    }

    // Only consult window geometry, never titles or content, when the launcher
    // withholds its accessibility root. Ignore PiP, split panes and system UI.
    @SuppressWarnings("deprecation")
    private int focusedWindow() {
        List<AccessibilityWindowInfo> windows = getWindows();
        if (windows == null) return -1;
        try {
            AccessibilityWindowInfo active = null;
            for (AccessibilityWindowInfo window : windows) {
                if (window == null || window.getType() == AccessibilityWindowInfo.TYPE_SPLIT_SCREEN_DIVIDER) {
                    return -1;
                }
                if (window.getType() != AccessibilityWindowInfo.TYPE_APPLICATION) {
                    if (window.isActive() || window.isFocused()) return -1;
                    continue;
                }
                if (active != null || window.isInPictureInPictureMode()
                        || !window.isActive() || !window.isFocused()) return -1;
                active = window;
            }
            if (active == null) return -1;
            Point display = new Point();
            getSystemService(WindowManager.class).getDefaultDisplay().getRealSize(display);
            Rect bounds = new Rect();
            active.getBoundsInScreen(bounds);
            return fullSize(display, bounds) ? active.getId() : -1;
        } finally {
            if (Build.VERSION.SDK_INT < 33) {
                for (AccessibilityWindowInfo window : windows) if (window != null) window.recycle();
            }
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
            // A permanently blocked browser needs no address access, even if the
            // URL bar is hidden or other browser rules are enabled.
            if (browsers.contains(id) && rules.mode(id) != AppRules.Mode.ALWAYS) {
                ChromeSite site = browserSite(root, id);
                // A hidden or focused bar drops the sample without rearming Back.
                navigation.observe(id, site == null
                        || ChromeSite.action(rules, id, site, monitor.blockedNow(id),
                        monitor.blockedNow(site.service)) == AppRules.Mode.PAGE);
                if (site != null && site.applies(rules)) {
                    return new Match(id, window, AppRules.Mode.ALL, Collections.emptyList(), site);
                }
                return rules.mode(id) == AppRules.Mode.ALL ? new Match(id, window, AppRules.Mode.ALL) : null;
            }
            AppRules.Mode viewer = rules.viewer(id);
            if (viewer != AppRules.Mode.OFF) {
                if (viewer(root, id, viewer == AppRules.Mode.SHORTS ? SHORTS : REELS)) {
                    tab.clear();
                    navigation.observe(id, true);
                    return new Match(id, window, viewer);
                }
                if (rules.restriction(id, viewer, monitor.blockedNow(id)) == viewer) {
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

    @SuppressWarnings("deprecation") // recycle is required before API 33.
    private ChromeSite browserSite(AccessibilityNodeInfo root, String id) {
        String resource = BrowserAddress.resource(id);
        if (resource == null || !monitor.browserGuard(id)) return null;
        List<AccessibilityNodeInfo> bars = root.findAccessibilityNodeInfosByViewId(resource);
        try {
            if (bars.size() != 1) return null;
            AccessibilityNodeInfo bar = bars.get(0);
            if (!bar.refresh() || !BrowserAddress.matches(id, root.getWindowId(),
                    String.valueOf(bar.getPackageName()), bar.getWindowId(), bar.getViewIdResourceName())
                    || !bar.isVisibleToUser() || !bar.isEnabled()
                    || bar.isFocused() || bar.isAccessibilityFocused() || bar.isPassword()
                    || bar.isShowingHintText()) return null;
            Rect bounds = new Rect(), window = new Rect();
            bar.getBoundsInScreen(bounds);
            root.getBoundsInScreen(window);
            if (bounds.isEmpty() || !window.contains(bounds) || !monitor.browserGuard(id)) return null;
            // Read no event text, page nodes, input fields or navigation history.
            return ChromeSite.classify(bar.getText());
        } finally {
            for (AccessibilityNodeInfo bar : bars) bar.recycle();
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
                : matching.action(rules, monitor);
        if (pending != null && pendingAction != action) cancelExit();
        if (action == AppRules.Mode.REELS && matching.feed()) {
            cover.show(matching.areas);
            return;
        }
        if (cover != null) cover.clear();
        if (action == AppRules.Mode.OFF || pending != null) return;
        if (!navigation.ready(matching.id, action, SystemClock.elapsedRealtime())) {
            if (action == AppRules.Mode.ALL) trace("Waiting for departure or cooldown");
            return;
        }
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
        if (pendingAction != expected.action(rules, monitor)) return;
        if (!new AppPicker(this).allowed(expected.id)) return;
        boolean home = pendingAction == AppRules.Mode.ALL;
        if (home && AppRules.YOUTUBE.equals(expected.id) && monitor.youtubePlaying()) {
            trace("Home skipped while player is running");
            return;
        }
        Match current = matchForeground();
        // The second inspection must independently confirm a visible restricted
        // address in the same foreground window. Never reuse a previous URL.
        if (pendingAction == AppRules.Mode.PAGE && (!monitor.browserGuard(expected.id) || current == null
                || current.site == null || current.action(rules, monitor) != pendingAction)) return;
        if (!expected.sameScreen(current) || !navigation.claim(expected.id, pendingAction,
                SystemClock.elapsedRealtime())) return;
        // Never repeat Home on the same visit, even if Android rejected the
        // action. A viewer restriction can only go Back, never Home.
        boolean accepted = performGlobalAction(home ? GLOBAL_ACTION_HOME : GLOBAL_ACTION_BACK);
        if (home) {
            trace(accepted ? "Home sent" : "Home rejected");
            // The launcher isn't in the package filter. Start observing it
            // immediately instead of waiting for another selected-app event.
            navigation.homeSent(expected.window, SystemClock.elapsedRealtime());
            rescan();
        }
        if (accepted) {
            if (pendingAction == AppRules.Mode.PAGE) monitor.exited(expected.site.service, expected.site.screen);
            else monitor.exited(expected.id, expected.screen);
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
