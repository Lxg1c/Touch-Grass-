package dev.tempo.app;

import android.accessibilityservice.AccessibilityService;
import android.annotation.SuppressLint;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.os.Build;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;

import java.util.ArrayList;
import java.util.List;

/** Non-interactive masks for confirmed media rectangles. Scrolling still belongs to Instagram. */
final class ReelCover {
    private final AccessibilityService service;
    private final WindowManager windows;
    private final List<View> masks = new ArrayList<>();
    private long lastShown;
    private int quote;

    ReelCover(AccessibilityService service) {
        this.service = service;
        windows = service.getSystemService(WindowManager.class);
    }

    boolean visible() {
        return !masks.isEmpty();
    }

    void show(List<Rect> areas) {
        try {
            long now = SystemClock.elapsedRealtime();
            // A scroll can hide and recreate the same rectangle several times.
            if (masks.isEmpty() && lastShown != 0 && now - lastShown > 1000) quote++;
            lastShown = now;
            int count = 0;
            for (Rect rect : areas) {
                if (rect.isEmpty()) continue;
                if (count < masks.size()) {
                    View mask = masks.get(count);
                    WindowManager.LayoutParams old = (WindowManager.LayoutParams) mask.getLayoutParams();
                    if (old.x != rect.left || old.y != rect.top
                            || old.width != rect.width() || old.height != rect.height()) {
                        windows.updateViewLayout(mask, layout(rect));
                    }
                } else {
                    View mask = new ReelCard(AppLanguage.wrap(service), quote + count);
                    mask.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
                    windows.addView(mask, layout(rect));
                    masks.add(mask);
                }
                count++;
            }
            trim(count);
        } catch (WindowManager.BadTokenException | WindowManager.InvalidDisplayException
                 | SecurityException | IllegalArgumentException unavailable) {
            // The accessibility token or display may have disappeared while adding the mask.
            clear();
        }
    }

    @SuppressLint("RtlHardcoded") // Accessibility screen coordinates are absolute.
    static WindowManager.LayoutParams layout(Rect rect) {
        WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                rect.width(), rect.height(), WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.OPAQUE);
        params.gravity = Gravity.TOP | Gravity.LEFT;
        params.x = rect.left;
        params.y = rect.top;
        if (Build.VERSION.SDK_INT >= 30) {
            // Screen coordinates already include the OEM status bar and camera cutout.
            params.setFitInsetsTypes(0);
            params.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
        }
        return params;
    }

    private void trim(int count) {
        while (masks.size() > count) {
            View mask = masks.remove(masks.size() - 1);
            try {
                windows.removeViewImmediate(mask);
            } catch (IllegalArgumentException alreadyDetached) {
                // System cleanup won the race during a service disconnect.
            }
        }
    }

    void clear() {
        trim(0);
    }
}
