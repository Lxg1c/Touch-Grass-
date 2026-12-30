package dev.tempo.app;

import static org.junit.Assert.*;
import java.util.Collections;
import org.junit.Test;

public class FeedBoundsTest {
    @Test public void includesAuthorOverlayFromTheFirstPixelOfTheMeasuredFrame() {
        FeedBounds area = new FeedBounds(0, 714, 1220, 714 + 2168, 2508);
        area.clipHeader(120, 288);
        area.clipHeader(288, 714);
        assertTrue(area.visible(1220));
        // The 156 px author row overlays the frame from 714 to 870.
        assertEquals(714, area.top);
        assertEquals(2508, area.bottom);
    }

    @Test public void clipsToolbarWithoutShrinkingOrExtendingTheVideoAtTheBottom() {
        FeedBounds area = new FeedBounds(0, 0, 1220, 893, 2508);
        area.clipHeader(120, 288);
        assertTrue(area.visible(1220));
        assertEquals(288, area.top);
        assertEquals(893, area.bottom);
    }

    @Test public void preservesOnePixelOfVideoAtEitherEdgeWithoutCoveringOtherPosts() {
        FeedBounds first = new FeedBounds(0, 120, 1220, 715, 2508);
        first.clipHeader(288, 714);
        first.clipHeader(120, 288);
        assertTrue(first.visible(1220));
        assertEquals(714, first.top);
        assertEquals(715, first.bottom);
        FeedBounds last = new FeedBounds(0, 2507, 1220, 2700, 2508);
        assertTrue(last.visible(1220));
        assertEquals(2507, last.top);
        assertEquals(2508, last.bottom);
    }

    @Test public void skipsFullyHiddenFramesAndGridPreviews() {
        FeedBounds behindStories = new FeedBounds(0, 300, 1220, 714, 2508);
        behindStories.clipHeader(288, 714);
        assertFalse(behindStories.visible(1220));
        assertFalse(new FeedBounds(0, 2508, 1220, 2700, 2508).visible(1220));
        assertFalse(new FeedBounds(0, 299, 1220, 299, 2508).visible(1220));
        assertFalse(new FeedBounds(0, 299, 358, 973, 2508).visible(1220));
        assertFalse(FeedBounds.fullWidth(1220, 0));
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
        assertFalse(cache.blocked(null, 0));
        cache.update(true, Collections.emptySet(), 1000);
        assertTrue(cache.blocked(null, 1500));
        cache.update(false, Collections.emptySet(), 1600);
        assertFalse(cache.blocked(null, 1600));
        cache.update(true, Collections.emptySet(), 1800);
        assertFalse(cache.blocked(null, 5800));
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
