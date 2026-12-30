package dev.tempo.app;

/** Clip a single active video to the visible portion of a full-width feed post. */
final class FeedBounds {
    final int left;
    final int right;
    int top;
    int bottom;

    FeedBounds(int left, int top, int right, int bottom, int tabTop) {
        this.left = left;
        this.top = top;
        this.right = right;
        this.bottom = Math.min(bottom, tabTop);
    }

    void exclude(int start, int end) {
        if (start >= bottom || end <= top) return;
        if (start <= top) top = Math.max(top, end);
        else if (end >= bottom) bottom = Math.min(bottom, start);
        else bottom = top; // An unrelated element bisects the candidate. Leave it alone.
    }

    boolean visible(int windowWidth) {
        // Exclude grid previews and tiny offscreen slivers when a post is scrolled past.
        return windowWidth > 0 && right - left >= windowWidth * 0.8
                && bottom - top >= windowWidth * 0.12;
    }

    static boolean excludedParent(String id) {
        return id != null && (id.contains("carousel") || id.contains("sidecar")
                || id.contains("reels_tray") || id.contains("clips_viewer"));
    }
}
