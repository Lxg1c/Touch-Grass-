package dev.tempo.app;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.KeyguardManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Rect;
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
    private UsageMonitor monitor;
    private AppRules rules = AppRules.NONE;
    private Set<String> selected = Collections.emptySet();
    private String matching;
    private long nextExit;
    private long nextScan;
    private long launchUntil;
    private boolean triedBack;
    private final BroadcastReceiver display = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (monitor != null && !selected.isEmpty()) rescan();
        }
    };

    @Override
    protected void onServiceConnected() {
        if (monitor != null) return;
        monitor = UsageMonitor.get(this);
        IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_OFF);
        filter.addAction(Intent.ACTION_USER_PRESENT);
        registerReceiver(display, filter);
        monitor.attachGuard(this);
    }

    void configure(AppRules updated) {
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
                    | (viewers ? AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED : 0);
            setServiceInfo(info);
        }
        main.removeCallbacks(scan);
        matching = null;
        triedBack = false;
        if (!selected.isEmpty()) rescan();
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
        if (event.getEventType() == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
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
        nextScan = SystemClock.uptimeMillis() + 180;
        String current = matchForeground();
        if (current == null || !current.equals(matching)) triedBack = false;
        matching = current;
        // Only selected packages send events. Check for an exit or screen lock independently.
        if (matching != null) main.postDelayed(scan, 600);
        else if (SystemClock.uptimeMillis() < launchUntil && interactive()) main.postDelayed(scan, 240);
        monitor.refresh();
    }

    @SuppressWarnings("deprecation") // recycle is required before API 33.
    private String matchForeground() {
        if (selected.isEmpty() || !interactive()) return null;
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) return null;
        try {
            if (!root.isVisibleToUser() || root.getPackageName() == null) return null;
            String id = root.getPackageName().toString();
            if (!selected.contains(id)) return null;
            switch (rules.mode(id)) {
                case ALL: return id;
                case SHORTS: return viewer(root, id, SHORTS) ? id : null;
                case REELS: return viewer(root, id, REELS) ? id : null;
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

    AppRules.Mode leaveIfStillMatching() {
        long now = SystemClock.elapsedRealtime();
        if (matching == null || now < nextExit || !matching.equals(matchForeground())) return AppRules.Mode.OFF;
        // Roles such as the default phone app may have changed since configuration.
        if (!new AppPicker(this).allowed(matching)) return AppRules.Mode.OFF;
        nextExit = now + 900;
        AppRules.Mode mode = rules.mode(matching);
        // Exit just the short-video viewer first, so reopening still allows the normal feed.
        if (mode != AppRules.Mode.ALL && !triedBack) {
            triedBack = true;
            if (performGlobalAction(GLOBAL_ACTION_BACK)) return mode;
        }
        return performGlobalAction(GLOBAL_ACTION_HOME) ? mode : AppRules.Mode.OFF;
    }

    @Override
    public void onInterrupt() {
        main.removeCallbacks(scan);
        matching = null;
        if (monitor != null) monitor.refresh();
    }

    private void detach() {
        main.removeCallbacks(scan);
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
