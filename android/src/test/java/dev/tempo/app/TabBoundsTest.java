package dev.tempo.app;

import static org.junit.Assert.*;
import org.junit.Test;

public class TabBoundsTest {
    @Test public void acceptsDirectButtonsOrTheSingleMeasuredYoutubeRow() {
        assertTrue(TabBounds.tabRow(4));
        assertFalse(TabBounds.tabRow(1));
        assertTrue(TabBounds.wrappedRow("android.widget.LinearLayout", false, 4));
        assertTrue(TabBounds.shortsButton("android.widget.Button", "Shorts"));
        assertTrue(TabBounds.safe(1220, 2712, 305, 2520, 610, 2664));
        assertFalse(TabBounds.wrappedRow("android.widget.LinearLayout", true, 4));
        assertFalse(TabBounds.wrappedRow("android.widget.LinearLayout", false, 1));
        assertFalse(TabBounds.wrappedRow("android.widget.LinearLayout", false, 9));
        assertFalse(TabBounds.wrappedRow("android.widget.ListView", false, 4));
        assertFalse(TabBounds.wrappedRow(null, false, 4));
    }

    @Test public void acceptsOnlyCellsInTheBottomNavigation() {
        assertTrue(TabBounds.safe(1220, 2712, 287, 2508, 502, 2652));
        assertTrue(TabBounds.safe(1220, 2712, 305, 2520, 610, 2664));
        assertFalse(TabBounds.safe(1220, 2712, 0, 2520, 1220, 2712));
        assertFalse(TabBounds.safe(1220, 2712, 0, 220, 305, 364));
        assertFalse(TabBounds.safe(1220, 2712, 0, 2520, 305, 2713));
        assertFalse(TabBounds.safe(1220, 2712, 0, 2400, 305, 2664));
        assertFalse(TabBounds.safe(1220, 2712, 305, 2520, 305, 2664));
        assertFalse(TabBounds.safe(2712, 1220, 305, 1080, 610, 1220));
    }

    @Test public void shortsRequiresAnExactNavigationButton() {
        assertTrue(TabBounds.shortsButton("android.widget.Button", "Shorts"));
        assertTrue(TabBounds.shortsButton("android.widget.Button", "YouTube Shorts"));
        assertFalse(TabBounds.shortsButton("android.widget.Button", "Shorts playlist"));
        assertFalse(TabBounds.shortsButton("android.widget.Button", "Subscriptions"));
        assertFalse(TabBounds.shortsButton("android.widget.TextView", "Shorts"));
        assertFalse(TabBounds.shortsButton(null, null));
    }
}
