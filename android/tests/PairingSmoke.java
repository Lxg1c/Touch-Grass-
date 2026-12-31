package dev.tempo.app;

import org.json.JSONObject;

/** Run on ART as well as the JVM. The Android ICU regex engine is stricter about braces. */
public final class PairingSmoke {
    public static void main(String[] args) throws Exception {
        String secret = "0123456789abcdef0123456789abcdef0123456789abcdef";
        String pin = secret + "0123456789abcdef";
        String origin = "https://192.168.10.42:38768";
        String qr = "{\"v\":1,\"origin\":\"" + origin + "\",\"pin\":\"" + pin
                + "\",\"code\":\"" + secret + "\"}";
        JSONObject code = new JSONObject().put("token", secret);
        JSONObject state = new JSONObject().put("rules", new JSONObject()).put("now", 1)
                .put("limit_seconds", 60).put("used_seconds", 20).put("remaining_seconds", 40)
                .put("blocked", false);
        WifiPairing.Exchange simulated = (url, fingerprint, token, method, body) -> {
            if (!pin.equals(fingerprint)) throw new AssertionError("Certificate pin");
            if (url.equals(origin + "/api/claim") && token == null && method.equals("POST")) {
                return new Api.Result(200, code);
            }
            if (url.equals(origin + "/api/state") && secret.equals(token) && method.equals("GET")) {
                return new Api.Result(200, state);
            }
            throw new AssertionError("Unexpected call");
        };
        WifiPairing pair = WifiPairing.connect(qr, simulated);
        if (!"ok".equals(pair.status) || !"wifi".equals(pair.endpoint.transport())) {
            throw new AssertionError("Valid invitation rejected");
        }
        for (String invalid : new String[]{qr + "}", "{}", qr.replace("https:", "http:")}) {
            if (!"invalid".equals(WifiPairing.connect(invalid, simulated).status)) {
                throw new AssertionError("Malformed invitation accepted");
            }
        }
        System.out.println("PASS Touch Grass QR parser, simulated claim and malformed input on ART");
    }
}
