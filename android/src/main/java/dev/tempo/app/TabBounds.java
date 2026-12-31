package dev.tempo.app;

/** A tab may occupy one small cell in the bottom bar, never a row or a whole window. */
final class TabBounds {
    // CENTER_INSIDE centers the badge in the padded content area. A one-sided
    // inset shifts its center by half that inset without shrinking the hit box.
    static int badgeInset(int extent, int diameter, float offsetPx) {
        return Math.max(0, Math.min(extent - diameter, Math.round(2 * offsetPx)));
    }

    static boolean safe(int width, int height, int left, int top, int right, int bottom) {
        int w = right - left, h = bottom - top;
        return width > 0 && height >= width && left >= 0 && right <= width
                && top >= height * 0.81 && bottom <= height
                && w >= width * 0.08 && w <= width * 0.29
                && h >= width * 0.055 && h <= width * 0.17;
    }

    static boolean tabRow(int count) {
        return count >= 2 && count <= 8;
    }

    static boolean wrappedRow(CharSequence role, boolean clickable, int count) {
        return !clickable && role != null && "android.widget.LinearLayout".contentEquals(role)
                && tabRow(count);
    }

    static boolean shortsButton(CharSequence role, CharSequence label) {
        return "android.widget.Button".contentEquals(role == null ? "" : role)
                && label != null && ("Shorts".contentEquals(label) || "YouTube Shorts".contentEquals(label));
    }
}
