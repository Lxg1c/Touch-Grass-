package dev.tempo.app;

/** Clip a single active video to the visible portion of a full-width feed post. */
final class FeedBounds {
    final int left;
    final int right;
    int top;
    final int bottom;

    FeedBounds(int left, int top, int right, int bottom, int tabTop) {
        this.left = left;
        this.top = top;
        this.right = right;
        this.bottom = Math.min(bottom, tabTop);
    }

    // The toolbar and Stories sit above the scrollable feed. Clip only the
    // top edge, even if the player extends under a translucent status bar.
    void clipHeader(int start, int end) {
        if (start < end && start < bottom && end > top) top = Math.min(end, bottom);
    }

    static boolean fullWidth(int width, int windowWidth) {
        return windowWidth > 0 && width >= windowWidth * 0.8;
    }

    boolean visible(int windowWidth) {
        // Even a single row of pixels can reveal the next full-width video.
        return fullWidth(right - left, windowWidth) && bottom > top;
    }

    static boolean excludedParent(String id) {
        return id != null && (id.contains("carousel") || id.contains("sidecar")
                || id.contains("reels_tray") || id.contains("clips_viewer"));
    }
}
