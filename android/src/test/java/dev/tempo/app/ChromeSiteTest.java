package dev.tempo.app;

import static dev.tempo.app.AppRules.Mode.ALL;
import static dev.tempo.app.AppRules.Mode.OFF;
import static dev.tempo.app.AppRules.Mode.PAGE;
import static dev.tempo.app.BrowserAddress.CHROME;
import static dev.tempo.app.ChromeSite.*;
import static org.junit.Assert.*;

import java.util.Collections;
import org.junit.Test;

public class ChromeSiteTest {
    @Test public void acceptsDisplayedHostsAndExactViewerPaths() {
        assertEquals(SHORTS, classify("m.youtube.com/shorts/"));
        assertEquals(SHORTS, classify("https://www.youtube.com/shorts/video?ab=1#c"));
        assertEquals(SHORTS, classify("HTTP://YOUTUBE.COM:80/SHORTS"));
        assertEquals(YOUTUBE, classify("youtube.com"));
        assertEquals(YOUTUBE, classify("music.youtube.com/watch?v=example"));
        assertEquals(YOUTUBE, classify("youtu.be/example"));
        assertEquals(YOUTUBE, classify("www.youtube-nocookie.com/embed/example"));
        assertEquals(INSTAGRAM, classify("instagram.com/"));
        assertEquals(REELS, classify("instagram.com/reels/"));
        assertEquals(REELS, classify("https://www.instagram.com/reel/example/"));
        assertEquals(REELS, classify("instagram.com/account.name/reels/"));
        assertEquals(TIKTOK, classify("m.tiktok.com/@name/video/1234"));
    }

    @Test public void rejectsLookalikesAndSubstringsInQueries() {
        assertEquals(OTHER, classify("notyoutube.com/shorts/"));
        assertEquals(OTHER, classify("m.youtube.com.example.org/shorts/"));
        assertEquals(OTHER, classify("example.org/?next=https://instagram.com/reels/"));
        assertEquals(OTHER, classify("tiktok.com.invalid/"));
        assertEquals(YOUTUBE, classify("youtube.com/watch?next=/shorts/example"));
        assertEquals(YOUTUBE, classify("youtube.com/shorts-extra"));
        assertEquals(YOUTUBE, classify("youtube.com/shorts/../watch"));
        assertEquals(INSTAGRAM, classify("instagram.com/reels2/"));
        assertEquals(INSTAGRAM, classify("instagram.com/reel%2Fvideo/"));
        assertEquals(INSTAGRAM, classify("instagram.com/p/post/?next=reels"));
    }

    @Test public void missingOrAmbiguousInputDoesNotIdentifyAPage() {
        assertNull(classify(null));
        for (String value : new String[]{"", "search terms", "shorts", "chrome://settings",
                "ftp://youtube.com/shorts", "https:///youtube.com/", "youtube.com:0/",
                "youtube.com:99999/", "youtube.com:/", "https://example.org@youtube.com/",
                "youtube.com@other.example", "youtube.com\\@example.org",
                "youtube.com\n", "youtube.com/\u200bshorts/", "https://youtube.com/%zz"}) {
            assertNull(classify(value));
        }
    }

    @Test public void timedPagesRespectSharedPauseAndOnlyUseBack() {
        AppRules rules = new AppRules("shorts", "all", "all", Collections.emptyList());
        assertTrue(hasRules(rules));
        assertFalse(hasRules(AppRules.NONE));
        assertFalse(rules.usage(CHROME, ALL, YOUTUBE, false).active());
        assertEquals(OFF, action(rules, CHROME, YOUTUBE, true, true));
        for (ChromeSite page : new ChromeSite[]{SHORTS, INSTAGRAM, REELS, TIKTOK}) {
            assertTrue(rules.usage(CHROME, ALL, page, false).active());
            assertEquals(OFF, action(rules, CHROME, page, false, false));
            assertEquals(PAGE, action(rules, CHROME, page, true, true));
        }
        assertFalse(rules.usage(CHROME, ALL, null, false).active());
        assertEquals(OFF, action(rules, CHROME, null, true, true));
        assertEquals(OFF, action(rules, CHROME, OTHER, true, true));
    }

    @Test public void permanentSectionsStayBlockedAndUnchargedDuringBreaks() {
        AppRules rules = new AppRules("all", "off", "always", Collections.emptyList(), false, true, true);
        for (ChromeSite page : new ChromeSite[]{SHORTS, REELS, TIKTOK}) {
            assertTrue(page.applies(rules));
            assertFalse(rules.usage(CHROME, ALL, page, false).active());
            assertEquals(PAGE, action(rules, CHROME, page, false, false));
            assertEquals(PAGE, action(rules, CHROME, page, true, true));
        }
        assertTrue(rules.usage(CHROME, ALL, YOUTUBE, false).active());
        assertEquals(OFF, action(rules, CHROME, YOUTUBE, false, false));
        assertEquals(OFF, action(rules, CHROME, INSTAGRAM, true, true));
    }

    @Test public void explicitWholeChromeSelectionRemainsIndependentOfTheAddressBar() {
        AppRules rules = new AppRules("off", "always", "off", Collections.singleton(CHROME));
        assertTrue(rules.usage(CHROME, ALL, null, false).active());
        assertTrue(rules.usage(CHROME, ALL, OTHER, false).active());
        assertEquals(ALL, action(rules, CHROME, null, true, true));
        assertEquals(ALL, action(rules, CHROME, REELS, true, true));
        assertEquals(PAGE, action(rules, CHROME, REELS, false, false));
        assertEquals(OFF, action(rules, CHROME, null, false, false));
    }

    @Test public void missingBarCannotRearmBackOnTheSameBlockedPage() {
        NavigationGate gate = new NavigationGate();
        gate.observe(CHROME, true);
        assertTrue(gate.claim(CHROME, PAGE, 0));
        gate.observe(CHROME, true);
        assertFalse(gate.claim(CHROME, PAGE, 5000));
        gate.observe(CHROME, false);
        gate.observe(CHROME, true);
        assertTrue(gate.claim(CHROME, PAGE, 6000));
    }
}
