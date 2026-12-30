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
    private static final String[] EXCLUDE = {
            "main_feed_action_bar", "reels_tray_container", "row_feed_profile_header",
            "row_feed_view_group_buttons"
    };

    static List<Rect> visibleVideos(AccessibilityNodeInfo root) {
        Rect window = new Rect();
        root.getBoundsInScreen(window);
        List<Rect> videos = visible(root, window, "video_states");
        if (videos.isEmpty()) return Collections.emptyList();
        List<Rect> tabs = visible(root, window, "feed_tab");
        if (tabs.isEmpty()) return Collections.emptyList();

        List<Rect> excluded = new ArrayList<>();
        for (String id : EXCLUDE) excluded.addAll(visible(root, window, id));
        List<Rect> areas = new ArrayList<>();
        for (Rect media : videos) {
            FeedBounds candidate = new FeedBounds(media.left, media.top, media.right, media.bottom, tabs.get(0).top);
            for (Rect other : excluded) {
                if (Rect.intersects(media, other)) candidate.exclude(other.top, other.bottom);
            }
            if (!candidate.visible(window.width())) continue;
            Rect area = new Rect(candidate.left, candidate.top, candidate.right, candidate.bottom);
            if (!areas.contains(area)) areas.add(area);
        }
        return areas;
    }

    private static List<Rect> visible(AccessibilityNodeInfo root, Rect window, String id) {
        List<Rect> bounds = new ArrayList<>();
        for (AccessibilityNodeInfo node : root.findAccessibilityNodeInfosByViewId(PREFIX + id)) {
            try {
                if (!node.isVisibleToUser() || !AppRules.INSTAGRAM.equals(String.valueOf(node.getPackageName()))) continue;
                Rect rect = new Rect();
                node.getBoundsInScreen(rect);
                if (!rect.intersect(window)) continue;
                if ("video_states".equals(id) && excludedRow(node)) continue;
                bounds.add(rect);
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
