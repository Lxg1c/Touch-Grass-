package dev.tempo.app;

import org.json.JSONObject;

import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** The QR code and both HTTP replies stay native. Only a fixed result code reaches the dashboard. */
final class WifiPairing {
    private static final Pattern ORIGIN = Pattern.compile(
            "https://([0-9]{1,3})\\.([0-9]{1,3})\\.([0-9]{1,3})\\.([0-9]{1,3}):38768");
    private static final Pattern PIN = Pattern.compile("[0-9a-f]{64}");
    private static final Pattern SECRET = Pattern.compile("[0-9a-f]{48}");
    // Both braces must be escaped with Android's ICU regex engine.
    private static final Pattern OBJECT = Pattern.compile("[ \\t\\r\\n]*\\{([^{}]*)\\}[ \\t\\r\\n]*");
    private static final Pattern FIELD = Pattern.compile(
            "[ \\t\\r\\n]*\"(v|origin|pin|code)\"[ \\t\\r\\n]*:[ \\t\\r\\n]*(1|\"([a-z0-9.:/]+)\")[ \\t\\r\\n]*");

    interface Exchange {
        Api.Result send(String url, String pin, String bearer, String method, String body);
    }

    final String status;
    final Endpoint endpoint;
    final Api.Result state;

    private WifiPairing(String status, Endpoint endpoint, Api.Result state) {
        this.status = status;
        this.endpoint = endpoint;
        this.state = state;
    }

    private static WifiPairing failure(String status) {
        return new WifiPairing(status, null, null);
    }

    static boolean validHost(String origin, String pin) {
        if (origin == null || pin == null || !PIN.matcher(pin).matches()) return false;
        Matcher ip = ORIGIN.matcher(origin);
        if (!ip.matches()) return false;
        for (int i = 1; i <= 4; i++) {
            String octet = ip.group(i);
            if ((octet.length() > 1 && octet.startsWith("0")) || Integer.parseInt(octet) > 255) {
                return false;
            }
        }
        int first = Integer.parseInt(ip.group(1)), second = Integer.parseInt(ip.group(2));
        return first == 10 || (first == 172 && second >= 16 && second <= 31)
                || (first == 192 && second == 168);
    }

    static boolean validSecret(String value) {
        return value != null && SECRET.matcher(value).matches();
    }

    // The host emits a four-field ASCII object. Reject duplicate keys, type coercion,
    // escaped URLs, extra fields and trailing data that Android's lenient JSON reader accepts.
    private static Map<String, String> parse(String qr) {
        if (qr == null || qr.length() > 512) return null;
        Matcher object = OBJECT.matcher(qr);
        if (!object.matches()) return null;
        String[] parts = object.group(1).split(",", -1);
        if (parts.length != 4) return null;
        Map<String, String> values = new HashMap<>();
        for (String part : parts) {
            Matcher field = FIELD.matcher(part);
            if (!field.matches()) return null;
            String key = field.group(1);
            if (values.containsKey(key) || "v".equals(key) != "1".equals(field.group(2))) return null;
            values.put(key, field.group(3));
        }
        return validHost(values.get("origin"), values.get("pin")) && validSecret(values.get("code"))
                ? values : null;
    }

    private static WifiPairing rejected(int status) {
        if (status == 0) return failure("offline");
        if (status == Api.UNTRUSTED || (status >= 300 && status < 400)) return failure("untrusted");
        return failure("error");
    }

    static WifiPairing connect(String qr, Exchange exchange) {
        Map<String, String> data = parse(qr);
        if (data == null) return failure("invalid");
        String origin = data.get("origin"), pin = data.get("pin");
        String body = "{\"code\":\"" + data.get("code") + "\"}";
        Api.Result claim = exchange.send(origin + "/api/claim", pin, null, "POST", body);
        if (claim.status == 403) return failure("expired");
        if (claim.status != 200) return rejected(claim.status);
        Object raw = claim.data.opt("token");
        if (!(raw instanceof String) || !validSecret((String) raw)) return failure("error");
        Endpoint candidate = new Endpoint(origin, (String) raw, pin);
        Api.Result state = exchange.send(origin + "/api/state", pin, candidate.token, "GET", "");
        if (state.status != 200) return rejected(state.status);
        JSONObject result = state.data;
        if (!(result.opt("blocked") instanceof Boolean) || result.optJSONObject("rules") == null
                || result.optLong("limit_seconds", 0) <= 0 || result.optLong("used_seconds", -1) < 0
                || result.optLong("remaining_seconds", -1) < 0 || !(result.opt("now") instanceof Number)) {
            return failure("error");
        }
        return new WifiPairing("ok", candidate, state);
    }
}
