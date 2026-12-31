package dev.tempo.app;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Objects;

/** The only permitted cleartext origin is the local end of adb reverse. */
final class Endpoint {
    static final String USB = "http://127.0.0.1:38765";
    final String origin;
    final String token;
    final String pin;

    Endpoint(String input, String secret) {
        this(input, secret, null);
    }

    Endpoint(String input, String secret, String pin) {
        if (pin != null && (!WifiPairing.validHost(input, pin) || !WifiPairing.validSecret(secret))) {
            throw new IllegalArgumentException("Invalid Wi-Fi credentials.");
        }
        this.pin = pin;
        origin = normalizeOrigin(input);
        token = secret == null ? "" : secret.trim();
        if (!token.matches("[!-~]{1,2048}")) {
            throw new IllegalArgumentException("Enter a valid pairing token.");
        }
    }

    String transport() {
        return pin != null ? "wifi" : USB.equals(origin) ? "usb" : "https";
    }

    private static String normalizeOrigin(String input) {
        try {
            URI uri = URI.create(input == null ? "" : input.trim());
            String host = uri.getHost();
            int port = uri.getPort();
            if (host != null && uri.getUserInfo() == null && uri.getQuery() == null
                    && uri.getFragment() == null && ("".equals(uri.getPath()) || "/".equals(uri.getRawPath()))
                    && port != 0 && port <= 65535 && !uri.getRawAuthority().endsWith(":")) {
                String origin = uri.getScheme() + "://" + uri.getRawAuthority();
                if (USB.equals(origin) || "https".equalsIgnoreCase(uri.getScheme())) return origin;
            }
        } catch (IllegalArgumentException ignored) {
            // Avoid echoing potentially sensitive URI components back to the WebView.
        }
        throw new IllegalArgumentException("Use an HTTPS origin or " + USB + " for USB.");
    }

    static boolean allows(String method, String path) {
        return ("GET".equals(method) && ("/api/state".equals(path) || "/api/usb".equals(path)))
                || ("POST".equals(method) && ("/api/pause".equals(path) || "/api/limit".equals(path)
                        || "/api/rules".equals(path)));
    }

    static boolean allows(String method, String path, String body) {
        if (!allows(method, path)) return false;
        int limit = "/api/rules".equals(path) ? 32_768 : 4096;
        return body == null || (body.length() <= limit && body.getBytes(StandardCharsets.UTF_8).length <= limit);
    }

    boolean sameAs(Endpoint other) {
        return other != null && origin.equals(other.origin) && token.equals(other.token)
                && Objects.equals(pin, other.pin);
    }
}
