package dev.tempo.app;

import static org.junit.Assert.*;
import java.util.Collections;
import org.junit.Test;

public class FeedBoundsTest {
    @Test public void cropsProfileAndNavigationForPartiallyVisibleVideo() {
        FeedBounds area = new FeedBounds(0, 714, 1220, 2712, 2508);
        area.exclude(120, 288);
        area.exclude(288, 714);
        area.exclude(714, 870);
        assertTrue(area.visible(1220));
        assertEquals(870, area.top);
        assertEquals(2508, area.bottom);
    }

    @Test public void scrollNeverCoversToolbarOrPostControls() {
        FeedBounds area = new FeedBounds(0, 120, 1220, 893, 2508);
        area.exclude(120, 288);
        area.exclude(880, 946);
        assertTrue(area.visible(1220));
        assertEquals(288, area.top);
        assertEquals(880, area.bottom);
    }

    @Test public void skipsSliversGridsAndAmbiguousGeometry() {
        assertFalse(new FeedBounds(0, 2502, 1220, 2700, 2508).visible(1220));
        assertFalse(new FeedBounds(0, 299, 358, 973, 2508).visible(1220));
        FeedBounds split = new FeedBounds(0, 299, 1220, 2467, 2508);
        split.exclude(650, 841);
        assertFalse(split.visible(1220));
    }

    @Test public void excludesStoriesCarouselsAndFullScreenViewers() {
        assertTrue(FeedBounds.excludedParent("com.instagram.android:id/reels_tray_container"));
        assertTrue(FeedBounds.excludedParent("com.instagram.android:id/row_feed_carousel_media"));
        assertTrue(FeedBounds.excludedParent("com.instagram.android:id/sidecar_pager"));
        assertTrue(FeedBounds.excludedParent("com.instagram.android:id/clips_viewer_view_pager"));
        assertFalse(FeedBounds.excludedParent("com.instagram.android:id/media_group"));
    }

    @Test public void breakCancelsCachedBlockAndOldDecisionsExpire() {
        BlockCache cache = new BlockCache();
        assertFalse(cache.blocked(0));
        cache.update(true, 1000);
        assertTrue(cache.blocked(1500));
        cache.update(false, 1600);
        assertFalse(cache.blocked(1600));
        cache.update(true, 1800);
        assertFalse(cache.blocked(5800));
    }

    @Test public void alwaysDoesNotEnableExcludedAppsOrOverrideHostPause() {
        AppRules oldHost = new AppRules("shorts", "reels", "off", Collections.emptyList());
        AppRules always = new AppRules("shorts", "reels", "off", Collections.emptyList(), true);
        assertFalse(oldHost.always);
        assertTrue(always.always);
        assertEquals(oldHost.enabled(), always.enabled());
        assertFalse(always.tracksMedia());
        assertEquals(AppRules.Mode.OFF, always.mode("com.ss.android.ugc.trill"));
    }
}
