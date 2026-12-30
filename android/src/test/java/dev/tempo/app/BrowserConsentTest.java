package dev.tempo.app;

import static org.junit.Assert.*;

import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import org.junit.Test;

public class BrowserConsentTest {
    @Test public void noPriorConsentMeansBothGroupsStayOff() {
        assertSame(BrowserConsent.NONE, BrowserConsent.from(Collections.emptyMap()));
        assertSame(BrowserConsent.NONE, BrowserConsent.from(Collections.singletonMap("chromeGuard", "true")));
    }

    @Test public void upgradeReportsEachCombinationWithoutExpandingAccess() {
        for (boolean chrome : new boolean[]{true, false}) {
            for (boolean others : new boolean[]{true, false}) {
                Map<String, Boolean> saved = new HashMap<>();
                if (chrome) saved.put("chromeGuard", true);
                if (others) saved.put("otherBrowsersGuard", true);
                BrowserConsent result = BrowserConsent.from(Collections.unmodifiableMap(saved));
                assertEquals(chrome && others, result.enabled());
                assertEquals(chrome != others, result.partial());
                Set<String> packages = BrowserAddress.enabled(result.chrome, result.others);
                assertEquals(chrome, packages.contains("com.android.chrome"));
                assertEquals(others, packages.contains("com.yandex.browser"));
                assertEquals(others, packages.contains("org.mozilla.firefox"));
                assertFalse(packages.contains("com.example.browser"));
            }
        }
    }

    @Test public void oneTransactionProducesOneDistinctConsentAcrossKeyCallbacks() {
        Map<String, Boolean> saved = new HashMap<>();
        saved.put("chromeGuard", true);
        BrowserConsent previous = BrowserConsent.from(saved);
        assertSame(BrowserConsent.CHROME_ONLY, previous);
        for (boolean enabled : new boolean[]{true, false}) {
            saved.put("chromeGuard", enabled);
            saved.put("otherBrowsersGuard", enabled);
            BrowserConsent firstCallback = BrowserConsent.from(saved);
            BrowserConsent secondCallback = BrowserConsent.from(new HashMap<>(saved));
            assertNotSame(previous, firstCallback);
            assertSame(firstCallback, secondCallback);
            assertEquals(enabled, firstCallback.enabled());
            assertFalse(firstCallback.partial());
            previous = firstCallback;
        }
    }
}
