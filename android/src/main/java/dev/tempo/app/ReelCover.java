package dev.tempo.app;

import android.accessibilityservice.AccessibilityService;
import android.annotation.SuppressLint;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.os.Build;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;

/** Non-interactive masks for confirmed media rectangles. Scrolling still belongs to Instagram. */
final class ReelCover {
    private final AccessibilityService service;
    private final WindowManager windows;
    private final List<TextView> masks = new ArrayList<>();

    ReelCover(AccessibilityService service) {
        this.service = service;
        windows = service.getSystemService(WindowManager.class);
    }

    boolean visible() {
        return !masks.isEmpty();
    }

    void show(List<Rect> areas) {
        try {
            int count = 0;
            for (Rect rect : areas) {
                if (rect.isEmpty()) continue;
                if (count < masks.size()) {
                    TextView mask = masks.get(count);
                    WindowManager.LayoutParams old = (WindowManager.LayoutParams) mask.getLayoutParams();
                    if (old.x != rect.left || old.y != rect.top
                            || old.width != rect.width() || old.height != rect.height()) {
                        windows.updateViewLayout(mask, layout(rect));
                    }
                } else {
                    TextView mask = new TextView(AppLanguage.wrap(service));
                    mask.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
                    mask.setGravity(Gravity.CENTER);
                    mask.setBackgroundColor(service.getColor(R.color.app_background));
                    mask.setTextColor(service.getColor(R.color.grass));
                    mask.setTextSize(15);
                    mask.setSingleLine();
                    mask.setEllipsize(TextUtils.TruncateAt.END);
                    mask.setText(R.string.reel_hidden);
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
    private WindowManager.LayoutParams layout(Rect rect) {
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
            TextView mask = masks.remove(masks.size() - 1);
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
