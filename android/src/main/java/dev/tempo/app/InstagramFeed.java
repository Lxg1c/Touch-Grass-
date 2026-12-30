package dev.tempo.app;

import android.graphics.Rect;
import android.os.Build;
import android.view.accessibility.AccessibilityNodeInfo;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Instagram 460 exposes active video posts, but no reliable Reel label in the home feed. */
@SuppressWarnings("deprecation") // Nodes must be recycled before API 33.
final class InstagramFeed {
    private static final String PREFIX = AppRules.INSTAGRAM + ":id/";

    static List<Rect> visibleVideos(AccessibilityNodeInfo root) {
        List<AccessibilityNodeInfo> videos = root.findAccessibilityNodeInfosByViewId(PREFIX + "video_states");
        if (videos.isEmpty()) return Collections.emptyList();
        try {
            Rect window = new Rect();
            root.getBoundsInScreen(window);
            List<Rect> areas = new ArrayList<>();
            List<Rect> headers = null;
            int tabTop = window.bottom;
            for (AccessibilityNodeInfo video : videos) {
                Rect media = visibleBounds(video, window);
                if (media == null || !FeedBounds.fullWidth(media.width(), window.width())) continue;

                // Query the surrounding feed once. Author labels and controls
                // drawn on the video belong inside its mask.
                if (headers == null) {
                    List<Rect> tabs = visible(root, window, "feed_tab");
                    if (tabs.isEmpty()) return Collections.emptyList();
                    tabTop = tabs.get(0).top;
                    headers = visible(root, window, "main_feed_action_bar");
                    headers.addAll(visible(root, window, "reels_tray_container"));
                }
                FeedBounds candidate = new FeedBounds(media.left, media.top, media.right, media.bottom, tabTop);
                for (Rect header : headers) {
                    if (Rect.intersects(media, header)) candidate.clipHeader(header.top, header.bottom);
                }
                if (!candidate.visible(window.width())) continue;
                Rect area = new Rect(candidate.left, candidate.top, candidate.right, candidate.bottom);
                // Parent lookups cross the accessibility service boundary.
                if (!areas.contains(area) && !excludedRow(video)) areas.add(area);
            }
            return areas;
        } finally {
            for (AccessibilityNodeInfo video : videos) video.recycle();
        }
    }

    private static Rect visibleBounds(AccessibilityNodeInfo node, Rect window) {
        if (!node.isVisibleToUser() || !AppRules.INSTAGRAM.equals(String.valueOf(node.getPackageName()))) return null;
        Rect bounds = new Rect();
        node.getBoundsInScreen(bounds);
        return bounds.intersect(window) ? bounds : null;
    }

    private static List<Rect> visible(AccessibilityNodeInfo root, Rect window, String id) {
        List<Rect> bounds = new ArrayList<>();
        for (AccessibilityNodeInfo node : root.findAccessibilityNodeInfosByViewId(PREFIX + id)) {
            try {
                Rect rect = visibleBounds(node, window);
                if (rect != null) bounds.add(rect);
            } finally {
                node.recycle();
            }
        }
        return bounds;
    }

    private static boolean excludedRow(AccessibilityNodeInfo video) {
        AccessibilityNodeInfo node = video;
        try {
            // Only inspect ancestor resource IDs. No content descriptions, URLs or labels.
            for (int i = 0; i < 10; i++) {
                AccessibilityNodeInfo parent = Build.VERSION.SDK_INT >= 33 ? node.getParent(0) : node.getParent();
                if (node != video) node.recycle();
                node = parent;
                if (node == null) break;
                if (FeedBounds.excludedParent(node.getViewIdResourceName())) return true;
            }
            return false;
        } finally {
            if (node != null && node != video) node.recycle();
        }
    }
}
