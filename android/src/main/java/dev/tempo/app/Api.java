package dev.tempo.app;

import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Collections;

import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLException;

/** Synchronous transport for worker threads. Never accept redirects carrying the bearer token. */
final class Api {
    static final int UNTRUSTED = 495;
    static final class Result {
        final int status;
        final JSONObject data;

        Result(int status, JSONObject data) {
            this.status = status;
            this.data = data;
        }

        static Result error(int status, String error) {
            return new Result(status, new JSONObject(Collections.singletonMap("error", error)));
        }
    }

    static Result request(Endpoint endpoint, String method, String path, String body) {
        boolean usb = "/api/usb".equals(path);
        if (!usb && endpoint == null) return Result.error(401, "Pair this device first.");
        if (usb) return exchange(Endpoint.USB + path, null, null, method, body);
        return exchange(endpoint.origin + path, endpoint.pin, endpoint.token, method, body);
    }

    static Result exchange(String address, String pin, String bearer, String method, String body) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(address);
            if (pin != null) {
                if (!"https".equals(url.getProtocol())) return Result.error(UNTRUSTED, "HTTPS required.");
                HttpsURLConnection https = (HttpsURLConnection) url.openConnection(Proxy.NO_PROXY);
                conn = https;
                // The platform still checks the URL host against the certificate's IP SAN.
                https.setSSLSocketFactory(PinnedTls.forPin(pin));
            } else {
                conn = (HttpURLConnection) url.openConnection();
            }
            conn.setInstanceFollowRedirects(false);
            conn.setUseCaches(false);
            conn.setConnectTimeout(2500);
            conn.setReadTimeout(2500);
            conn.setRequestMethod(method);
            conn.setRequestProperty("Accept", "application/json");
            if (bearer != null) conn.setRequestProperty("Authorization", "Bearer " + bearer);
            if ("POST".equals(method)) {
                byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                conn.setDoOutput(true);
                conn.setFixedLengthStreamingMode(bytes.length);
                conn.setRequestProperty("Content-Type", "application/json");
                try (OutputStream out = conn.getOutputStream()) {
                    out.write(bytes);
                }
            }
            int status = conn.getResponseCode();
            if (status >= 300 && status < 400) return Result.error(status, "Redirects are disabled.");
            try (InputStream input = status >= 400 ? conn.getErrorStream() : conn.getInputStream()) {
                if (input == null) return Result.error(status, "The host returned no data.");
                ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                byte[] chunk = new byte[4096];
                int count;
                while ((count = input.read(chunk)) != -1) {
                    if (buffer.size() + count > 256 * 1024) throw new IOException("Response too large");
                    buffer.write(chunk, 0, count);
                }
                return new Result(status, new JSONObject(buffer.toString("UTF-8")));
            } catch (JSONException invalidResponse) {
                return Result.error(status >= 400 ? status : 502, "Unexpected response from the host.");
            }
        } catch (SSLException | GeneralSecurityException rejected) {
            return Result.error(pin == null ? 0 : UNTRUSTED, "Cannot verify the host.");
        } catch (IOException | RuntimeException offline) {
            return Result.error(0, "Cannot reach the host. Check the connection.");
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    static Result pulse(Endpoint endpoint, String deviceId, AppRules.Usage usage) {
        try {
            JSONObject body = new JSONObject()
                    .put("device_id", deviceId)
                    .put("name", "Android · " + Build.MODEL)
                    .put("active", usage.shared());
            if (!usage.apps().isEmpty()) body.put("active_apps", new JSONArray(usage.apps()));
            return request(endpoint, "POST", "/api/pulse", body.toString());
        } catch (JSONException invalidDevice) {
            return Result.error(0, "Cannot describe this device.");
        }
    }
}
