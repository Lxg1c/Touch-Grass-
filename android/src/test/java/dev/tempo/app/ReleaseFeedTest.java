package dev.tempo.app;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;

import static org.junit.Assert.*;

public class ReleaseFeedTest {
    private static final String APK = "TouchGrass-Android-debug.apk";

    private JSONObject release(String tag) throws Exception {
        return new JSONObject().put("tag_name", tag).put("draft", false)
                .put("assets", new JSONArray().put(new JSONObject().put("name", APK)
                        .put("state", "uploaded").put("browser_download_url", "https://example.org/untrusted.apk")));
    }

    @Test public void highestPublishedVersionWithAndroidAssetWinsRegardlessOfOrder() throws Exception {
        JSONArray releases = new JSONArray()
                .put(release("v9.0.0-preview").put("draft", true))
                .put(release("build-5678-1"))
                .put(release("v1.1.0"))
                .put(release("v0.10.3-preview"))
                .put(release("v4.0.0-preview").put("assets", new JSONArray()))
                .put(release("v4.0.1-preview").put("assets", new JSONArray()
                        .put(new JSONObject().put("name", APK).put("state", "starter"))))
                .put(release("v0.9.9-preview"))
                .put(release("v0.12.0-preview?tracking"))
                .put(release("v0.11.0-preview/../../internal"));
        assertEquals("0.10.3", ReleaseFeed.latest(releases, "0.9.1"));
        assertEquals("", ReleaseFeed.latest(releases, "0.10.3"));
        assertEquals("", ReleaseFeed.latest(releases, "1.0.0"));
        assertEquals("https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.10.3-preview/" + APK,
                ReleaseFeed.downloadUri("0.10.3").toString());
        assertThrows(IllegalArgumentException.class, () -> ReleaseFeed.downloadUri("1.2.3/../../malicious"));
        assertFalse(ReleaseFeed.newer("1.0.10000000000000000", "0.9.1"));
    }

    @Test public void redirectsPermitOnlyTheHttpsAssetServers() {
        assertTrue(ReleaseFeed.trustedRedirect(URI.create("https://release-assets.githubusercontent.com/path?token=test")));
        assertTrue(ReleaseFeed.trustedRedirect(URI.create("https://objects.githubusercontent.com/path")));
        for (String url : new String[]{"http://release-assets.githubusercontent.com/a", "//objects.githubusercontent.com",
                "https://objects.githubusercontent.com:8080/a", "https://objects.githubusercontent.com.example.org/",
                "https://user@objects.githubusercontent.com/a", "https://example.org/", "file:///tmp/file"}) {
            assertFalse(url, ReleaseFeed.trustedRedirect(URI.create(url)));
        }
    }

    @Test public void unboundedInputIsRejectedEvenWithoutContentLength() throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ReleaseFeed.copy(new ByteArrayInputStream(new byte[8]), out, 8);
        assertEquals(8, out.size());
        assertThrows(IOException.class, () -> ReleaseFeed.copy(new ByteArrayInputStream(new byte[9]), out, 8));
        assertEquals(8, out.size());
    }

    @Test public void onceIn24HoursEvenAfterFailedAutomaticAttemptAndExplicitOptOut() {
        assertFalse(ReleaseFeed.due(false, 0, 100000000));
        assertTrue(ReleaseFeed.due(true, 0, 100000000));
        assertFalse(ReleaseFeed.due(true, 100000000, 186399999));
        assertTrue(ReleaseFeed.due(true, 100000000, 186400000));
        assertFalse(ReleaseFeed.due(true, 100000000, 99999999));
    }

    @Test public void requiresExactPackageAndSignersAndNewerCodeForSelectedRelease() {
        String id = "dev.tempo.app";
        byte[][] signer = {{1, 2}};
        assertTrue(ReleaseFeed.compatible(id, "0.10.0", 25, signer, id, "0.10.0", 26, new byte[][]{{1, 2}}));
        assertFalse(ReleaseFeed.compatible(id, "0.10.0", 25, signer, id, "0.10.0", 25, signer));
        assertFalse(ReleaseFeed.compatible(id, "0.10.0", 25, signer, id, "0.10.0", 24, signer));
        assertFalse(ReleaseFeed.compatible(id, "0.10.0", 25, signer, "dev.other", "0.10.0", 26, signer));
        assertFalse(ReleaseFeed.compatible(id, "0.10.0", 25, signer, id, "0.10.1", 26, signer));
        assertFalse(ReleaseFeed.compatible(id, "0.10.0", 25, signer, id, "0.10.0", 26, new byte[][]{{1, 3}}));
        assertFalse(ReleaseFeed.compatible(id, "0.10.0", 25, signer, id, "0.10.0", 26, null));
        assertFalse(ReleaseFeed.compatible(id, "0.10.0", 25, null, id, "0.10.0", 26, null));
    }
}
