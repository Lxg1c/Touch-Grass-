package dev.tempo.app;

import android.accessibilityservice.AccessibilityService;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.ImageView;

import java.util.List;

/** A visible, non-modal lock over one identified bottom tab, never over the feed. */
final class TabLock {
    private final AccessibilityService service;
    private final WindowManager windows;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable expire = this::clear;
    private View badge;
    private Rect location;
    private int window = -1;

    TabLock(AccessibilityService service) {
        this.service = service;
        windows = service.getSystemService(WindowManager.class);
    }

    @SuppressWarnings("deprecation")
    static Rect find(AccessibilityNodeInfo root, String id) {
        boolean youtube = AppRules.YOUTUBE.equals(id);
        if (!youtube && !AppRules.INSTAGRAM.equals(id)) return null;
        List<AccessibilityNodeInfo> nodes = root.findAccessibilityNodeInfosByViewId(
                id + (youtube ? ":id/pivot_bar" : ":id/clips_tab"));
        Rect found = null;
        try {
            for (AccessibilityNodeInfo node : nodes) {
                if (!node.isVisibleToUser() || node.getWindowId() != root.getWindowId()) continue;
                if (!youtube) {
                    Rect target = target(root, node);
                    if (target != null && found != null) return null;
                    if (target != null) found = target;
                    continue;
                }
                // Some YouTube builds place the buttons in a single row
                // inside the scrollable pivot_bar. Never search the page.
                AccessibilityNodeInfo row = node.getChildCount() == 1 ? childAt(node, 0) : node;
                if (row == null) continue;
                try {
                    int count = row.getChildCount();
                    if (!TabBounds.tabRow(count)) continue;
                    if (row != node && (!row.isVisibleToUser() || row.getWindowId() != root.getWindowId()
                            || !id.contentEquals(row.getPackageName() == null ? "" : row.getPackageName())
                            || !TabBounds.wrappedRow(row.getClassName(), row.isClickable(), count))) continue;
                    Rect bar = new Rect();
                    node.getBoundsInScreen(bar);
                    for (int i = 0; i < count; i++) {
                        AccessibilityNodeInfo child = childAt(row, i);
                        if (child == null) continue;
                        try {
                            if (!TabBounds.shortsButton(child.getClassName(), child.getContentDescription())) continue;
                            Rect target = target(root, child);
                            if (target == null || !bar.contains(target)) continue;
                            if (found != null) return null;
                            found = target;
                        } finally {
                            child.recycle();
                        }
                    }
                } finally {
                    if (row != node) row.recycle();
                }
            }
            return found;
        } finally {
            for (AccessibilityNodeInfo node : nodes) node.recycle();
        }
    }

    private static AccessibilityNodeInfo childAt(AccessibilityNodeInfo node, int index) {
        return Build.VERSION.SDK_INT >= 33 ? node.getChild(index, 0) : node.getChild(index);
    }

    private static Rect target(AccessibilityNodeInfo root, AccessibilityNodeInfo node) {
        if (!node.isVisibleToUser() || !node.isEnabled() || !node.isClickable() || node.isSelected()
                || node.getWindowId() != root.getWindowId() || node.getPackageName() == null
                || !root.getPackageName().toString().contentEquals(node.getPackageName())) return null;
        Rect area = new Rect(), bounds = new Rect();
        node.getBoundsInScreen(area);
        root.getBoundsInScreen(bounds);
        return bounds.contains(area) && TabBounds.safe(bounds.width(), bounds.height(),
                area.left - bounds.left, area.top - bounds.top, area.right - bounds.left,
                area.bottom - bounds.top) ? area : null;
    }

    boolean visible() {
        return badge != null;
    }

    void show(int owner, Rect rect, String id, Runnable explain) {
        if (owner != window || !rect.equals(location)) clear();
        if (badge == null) {
            WindowManager.LayoutParams params = ReelCover.layout(rect);
            ImageView image = new ImageView(AppLanguage.wrap(service));
            image.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
            if (AppRules.INSTAGRAM.equals(id)) {
                // Leave the actual Reels icon and the bar visible. Only the
                // corner badge is painted, but the whole tab still eats taps.
                params.format = PixelFormat.TRANSLUCENT;
                image.setImageResource(R.drawable.reels_lock);
                float dp = image.getResources().getDisplayMetrics().density;
                int diameter = image.getDrawable().getIntrinsicWidth();
                image.setPadding(TabBounds.badgeInset(rect.width(), diameter, 12 * dp),
                        TabBounds.badgeInset(rect.height(), diameter, 7 * dp), 0, 0);
            } else {
                image.setImageResource(R.drawable.tab_lock);
                image.setBackgroundColor(0xff101410);
            }
            image.setContentDescription(service.getString(R.string.app_name)
                    + (AppRules.YOUTUBE.equals(id) ? " · Shorts" : " · Reels"));
            image.setOnClickListener(v -> explain.run());
            params.flags &= ~WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
            params.flags |= WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL;
            params.setTitle("Touch Grass! Tab");
            try {
                windows.addView(image, params);
                badge = image;
                location = rect;
                window = owner;
            } catch (WindowManager.BadTokenException | WindowManager.InvalidDisplayException
                     | SecurityException | IllegalArgumentException unavailable) {
                return; // Normal viewer detection is still available.
            }
        }
        main.removeCallbacks(expire);
        main.postDelayed(expire, 350);
    }

    void clear() {
        main.removeCallbacks(expire);
        if (badge == null) return;
        try {
            windows.removeViewImmediate(badge);
        } catch (IllegalArgumentException alreadyRemoved) {
            // Android can detach the accessibility window before the service.
        }
        badge = null;
        window = -1;
        location = null;
    }
}
