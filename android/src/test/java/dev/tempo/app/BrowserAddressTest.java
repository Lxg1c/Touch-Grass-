package dev.tempo.app;

import static dev.tempo.app.AppRules.Mode.*;
import static dev.tempo.app.BrowserAddress.*;
import static org.junit.Assert.*;

import java.util.Collections;
import java.util.Set;
import org.junit.Test;

public class BrowserAddressTest {
    @Test public void stableChromeAndOtherBrowserPermissionsAreIndependent() {
        assertTrue(enabled(false, false).isEmpty());
        assertEquals(Collections.singleton(CHROME), enabled(true, false));
        Set<String> others = enabled(false, true);
        assertFalse(others.contains(CHROME));
        assertEquals(14, others.size());
        assertTrue(enabled(true, true).containsAll(others));
        assertTrue(enabled(true, true).contains(CHROME));
        for (String id : others) {
            assertFalse(allowed(id, false, false));
            assertFalse(allowed(id, true, false));
            assertTrue(allowed(id, false, true));
        }
    }

    @Test public void onlyExactKnownPackageAndViewPairsAreAccepted() {
        for (String id : new String[]{CHROME, "com.chrome.beta", "com.chrome.dev", "com.chrome.canary",
                "com.microsoft.emmx", "com.brave.browser", "org.chromium.chrome", "com.vivaldi.browser"}) {
            assertTrue(matches(id, 1, id, 1, id + ":id/url_bar"));
        }
        for (String id : new String[]{"org.mozilla.firefox", "org.mozilla.firefox_beta", "org.mozilla.focus"}) {
            assertTrue(matches(id, 1, id, 1, id + ":id/mozac_browser_toolbar_url_view"));
            assertFalse(matches(id, 1, id, 1, id + ":id/mozac_browser_toolbar_edit_url_view"));
        }
        assertEquals("com.opera.browser:id/url_field", resource("com.opera.browser"));
        assertEquals("com.sec.android.app.sbrowser:id/location_bar_edit_text", resource("com.sec.android.app.sbrowser"));
        assertEquals("com.duckduckgo.mobile.android:id/omnibarTextInput", resource("com.duckduckgo.mobile.android"));
        assertEquals("com.yandex.browser:id/bro_omnibar_address_title_text", resource("com.yandex.browser"));
    }

    @Test public void noGenericIdFallbackOrCrossWindowMatches() {
        String chromeView = resource(CHROME);
        assertFalse(matches(CHROME, 1, CHROME, 2, chromeView));
        assertFalse(matches(CHROME, -1, CHROME, -1, chromeView));
        assertFalse(matches(CHROME, 1, "com.microsoft.emmx", 1, chromeView));
        assertFalse(matches(CHROME, 1, CHROME, 1, resource("com.microsoft.emmx")));
        assertFalse(matches(CHROME, 1, CHROME, 1, "url_bar"));
        assertFalse(matches("com.yandex.browser", 1, "com.yandex.browser", 1,
                "com.yandex.browser:id/bro_omnibar_address_title_view"));
        for (String id : new String[]{"com.example.browser", "com.android.chrome.clone", "org.mozilla.firefox.fake"}) {
            assertFalse(allowed(id, true, true));
            assertNull(resource(id));
            assertFalse(matches(id, 1, id, 1, id + ":id/url_bar"));
        }
    }

    @Test public void hostOnlyAddressIsNeverInferredToBeAVideoSection() {
        String yandex = "com.yandex.browser";
        AppRules sections = new AppRules("shorts", "reels", "off", Collections.emptyList(), false, true, true);
        AppRules timed = new AppRules("all", "all", "off", Collections.emptyList());
        for (String domain : new String[]{"youtube.com", "m.youtube.com", "instagram.com"}) {
            ChromeSite site = ChromeSite.classify(domain);
            assertFalse(ChromeSite.charge(sections, yandex, site));
            assertEquals(OFF, ChromeSite.action(sections, yandex, site, true));
            assertTrue(ChromeSite.charge(timed, yandex, site));
            assertEquals(PAGE, ChromeSite.action(timed, yandex, site, true));
            assertEquals(OFF, ChromeSite.action(timed, yandex, site, false));
        }
    }

    @Test public void explicitWholeBrowserRuleDoesNotAffectOtherBrowsers() {
        String firefox = "org.mozilla.firefox";
        AppRules rules = new AppRules("always", "off", "off", Collections.singleton(firefox));
        assertEquals(ALL, ChromeSite.action(rules, firefox, null, true));
        assertEquals(OFF, ChromeSite.action(rules, CHROME, null, true));
        assertTrue(ChromeSite.charge(rules, firefox, ChromeSite.OTHER));
        assertFalse(ChromeSite.charge(rules, CHROME, ChromeSite.OTHER));
        assertEquals(PAGE, ChromeSite.action(rules, firefox, ChromeSite.YOUTUBE, false));
        assertEquals(OFF, ChromeSite.action(rules, "com.example.browser", ChromeSite.YOUTUBE, true));
    }
}
