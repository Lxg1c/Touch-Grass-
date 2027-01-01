package dev.tempo.app;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.net.ssl.HttpsURLConnection;

/** The public update feed never receives pairing credentials or app usage. */
final class ReleaseFeed {
    private static final String REPO = "Lxg1c/Touch-Grass-";
    private static final URI FEED = URI.create("https://api.github.com/repos/" + REPO + "/releases?per_page=30");
    private static final String APK = "TouchGrass-Android-debug.apk";
    private static final Pattern VERSION = Pattern.compile("(?:0|[1-9][0-9]{0,8})(?:\\.(?:0|[1-9][0-9]{0,8})){2}");
    private static final Pattern TAG = Pattern.compile("v(" + VERSION + ")-preview");
    private static final long DAY = 86_400_000L;

    private ReleaseFeed() {}

    static boolean due(boolean automatic, long last, long now) {
        return automatic && (last == 0 || now - last >= DAY);
    }

    static boolean newer(String candidate, String current) {
        if (!VERSION.matcher(candidate).matches() || !VERSION.matcher(current).matches()) return false;
        String[] a = candidate.split("\\.");
        String[] b = current.split("\\.");
        for (int i = 0; i < 3; i++) {
            int diff = Integer.parseInt(a[i]) - Integer.parseInt(b[i]);
            if (diff != 0) return diff > 0;
        }
        return false;
    }

    static URI downloadUri(String version) {
        if (!VERSION.matcher(version).matches()) throw new IllegalArgumentException("Invalid version");
        return URI.create("https://github.com/" + REPO + "/releases/download/v" + version + "-preview/" + APK);
    }

    static String latest(JSONArray releases, String current) {
        String best = current;
        for (int i = 0; i < releases.length(); i++) {
            JSONObject item = releases.optJSONObject(i);
            if (item == null || !Boolean.FALSE.equals(item.opt("draft"))) continue;
            Matcher tag = TAG.matcher(item.optString("tag_name"));
            JSONArray assets = item.optJSONArray("assets");
            if (!tag.matches() || assets == null || !newer(tag.group(1), best)) continue;
            for (int j = 0; j < assets.length(); j++) {
                JSONObject asset = assets.optJSONObject(j);
                if (asset != null && APK.equals(asset.optString("name"))
                        && "uploaded".equals(asset.optString("state"))) {
                    best = tag.group(1);
                    break;
                }
            }
        }
        return best.equals(current) ? "" : best;
    }

    static boolean trustedRedirect(URI target) {
        return "https".equals(target.getScheme()) && target.getRawUserInfo() == null
                && target.getPort() == -1 && target.getFragment() == null
                && ("release-assets.githubusercontent.com".equals(target.getHost())
                || "objects.githubusercontent.com".equals(target.getHost()));
    }

    static String check(String current) throws IOException, JSONException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        fetch(FEED, out, 2 * 1024 * 1024, false);
        return latest(new JSONArray(out.toString(StandardCharsets.UTF_8.name())), current);
    }

    static void download(String version, OutputStream out) throws IOException {
        fetch(downloadUri(version), out, 64 * 1024 * 1024, true);
    }

    private static void fetch(URI uri, OutputStream out, int maximum, boolean apk) throws IOException {
        for (int redirects = 0; redirects < 3; redirects++) {
            HttpsURLConnection connection = (HttpsURLConnection) uri.toURL().openConnection();
            try {
                connection.setInstanceFollowRedirects(false);
                connection.setUseCaches(false);
                connection.setConnectTimeout(4000);
                connection.setReadTimeout(apk ? 15000 : 6000);
                connection.setRequestProperty("User-Agent", "TouchGrass-Android");
                connection.setRequestProperty("Accept", apk ? "application/octet-stream" : "application/vnd.github+json");
                int status = connection.getResponseCode();
                if (apk && (status == 301 || status == 302 || status == 303 || status == 307 || status == 308)) {
                    String location = connection.getHeaderField("Location");
                    if (location == null) throw new IOException("Missing asset location");
                    uri = URI.create(location);
                    if (!trustedRedirect(uri)) throw new IOException("Unexpected asset location");
                    continue;
                }
                if (status != 200 || connection.getContentLengthLong() > maximum) {
                    throw new IOException("Update unavailable");
                }
                try (InputStream input = connection.getInputStream()) {
                    copy(input, out, maximum);
                }
                return;
            } finally {
                connection.disconnect();
            }
        }
        throw new IOException("Too many redirects");
    }

    static void copy(InputStream input, OutputStream out, int remaining) throws IOException {
        byte[] buffer = new byte[16384];
        int n;
        while ((n = input.read(buffer)) != -1) {
            if (Thread.currentThread().isInterrupted() || n > remaining) throw new IOException("Transfer stopped");
            out.write(buffer, 0, n);
            remaining -= n;
        }
    }

    // PackageManager returns the actual current signers, not certificate history.
    static boolean compatible(String appId, String expectedVersion, long installedCode, byte[][] installed,
                              String id, String version, long code, byte[][] candidate) {
        return appId.equals(id) && expectedVersion.equals(version) && code > installedCode
                && installed != null && installed.length > 0 && Arrays.deepEquals(installed, candidate);
    }
}
