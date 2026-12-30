package dev.tempo.app;

import static org.junit.Assert.*;
import org.junit.Test;

public class EndpointTest {
    @Test public void onlyRulesCanSendUpToThirtyTwoKiBOfUtf8() {
        assertTrue(Endpoint.allows("POST", "/api/rules", "x".repeat(32_768)));
        assertFalse(Endpoint.allows("POST", "/api/rules", "x".repeat(32_769)));
        assertFalse(Endpoint.allows("POST", "/api/rules", "я".repeat(16_385)));
        assertTrue(Endpoint.allows("POST", "/api/pause", "x".repeat(4096)));
        assertFalse(Endpoint.allows("POST", "/api/limit", "x".repeat(4097)));
        assertFalse(Endpoint.allows("POST", "/api/pulse", "{}"));
        assertFalse(Endpoint.allows("GET", "/api/rules", null));
    }

    @Test public void acceptsOnlyUsbOrSecureOrigins() {
        assertEquals(Endpoint.USB, new Endpoint(Endpoint.USB + "/", "abc").origin);
        assertEquals("https://host.example:8787",
                new Endpoint(" https://host.example:8787/ ", "abc").origin);
        for (String invalid : new String[]{null, "", "http://host.example",
                "http://127.0.0.1:38765.example", "http://127.0.0.1:80", "https://a@b.c",
                "https://server.example/path", "https://server.example/?q", "https://a.example#b",
                "//a.example", "https://example.com:65536", "file:///android_asset/index.html"}) {
            assertThrows(IllegalArgumentException.class, () -> new Endpoint(invalid, "abc"));
        }
    }

    @Test public void rejectsEmptyAndHeaderInjectingCredentials() {
        for (String invalid : new String[]{null, "", "   ", "a b", "a\r\nX-Injected: secret"}) {
            assertThrows(IllegalArgumentException.class, () -> new Endpoint(Endpoint.USB, invalid));
        }
    }

    @Test public void webViewCannotSpoofUsageOrRequestArbitraryPaths() {
        assertTrue(Endpoint.allows("GET", "/api/usb"));
        assertTrue(Endpoint.allows("GET", "/api/state"));
        assertTrue(Endpoint.allows("POST", "/api/limit"));
        assertTrue(Endpoint.allows("POST", "/api/pause"));
        assertTrue(Endpoint.allows("POST", "/api/rules"));
        assertFalse(Endpoint.allows("GET", "/api/rules"));
        assertFalse(Endpoint.allows("POST", "/api/pulse"));
        assertFalse(Endpoint.allows("POST", "/api/usb"));
        assertFalse(Endpoint.allows("GET", "/api/state?token=abc"));
        assertFalse(Endpoint.allows("GET", "//foreign.example/api/state"));
    }
}
