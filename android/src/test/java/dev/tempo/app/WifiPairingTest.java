package dev.tempo.app;

import static org.junit.Assert.*;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import com.google.zxing.qrcode.QRCodeWriter;

import org.json.JSONObject;
import org.junit.Test;

public class WifiPairingTest {
    static final String ORIGIN = "https://192.168.1.2:38768";
    static final String PIN = "af".repeat(32);
    static final String CODE = "0b".repeat(24);
    static final String TOKEN = "cd".repeat(24);
    static final String STATE = "{\"now\":100,\"blocked\":false,\"limit_seconds\":3600,"
            + "\"used_seconds\":1,\"remaining_seconds\":3599,"
            + "\"rules\":{\"youtube\":\"all\",\"instagram\":\"all\",\"tiktok\":\"all\",\"apps\":[]}}";

    static String qr(String pin) {
        return "{\"code\":\"" + CODE + "\",\"v\":1,\"pin\":\"" + pin
                + "\",\"origin\":\"" + ORIGIN + "\"}";
    }

    static String scan(String text) throws Exception {
        BitMatrix qr = new QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 400, 400);
        int[] pixels = new int[400 * 400];
        for (int i = 0; i < pixels.length; i++) {
            pixels[i] = qr.get(i % 400, i / 400) ? 0xff000000 : 0xffffffff;
        }
        BinaryBitmap image = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(400, 400, pixels)));
        return new QRCodeReader().decode(image).getText();
    }

    @Test public void restrictsQrOriginsToCanonicalPrivateIpv4() {
        for (String ip : new String[]{"10.0.0.2","172.16.0.1","172.31.255.254","192.168.1.2"}) {
            assertTrue(WifiPairing.validHost("https://" + ip + ":38768", PIN));
        }
        for (String ip : new String[]{"127.0.0.1","0.0.0.0","172.15.0.2","172.32.0.2","192.169.2.3",
                "169.254.1.1","8.8.8.8","10.001.2.3","192.168.0.256","10.1","0x0a000002",
                "10.1.2.3.example","10.1.2.3@10.1.2.4","[::1]","[::ffff:10.1.2.3]","localhost"}) {
            assertFalse(WifiPairing.validHost("https://" + ip + ":38768", PIN));
        }
    }

    @Test public void invalidCodesNeverMakeANetworkRequest() {
        String s = qr(PIN);
        for (String input : new String[]{null, "", ORIGIN, s.repeat(5), s + "{}", s.replace("https:", "http:"),
                s.replace("38768", "38765"), s.replace(ORIGIN, ORIGIN + "/"), s.replace(ORIGIN, ORIGIN + "?x"),
                s.replace("\"v\":1", "\"v\":\"1\""), s.replace("\"v\":1", "\"v\":2"),
                s.replace("\"v\":1", "\"v\":1,\"v\":1"), s.replace("\"v\":1", "\"v\":1,\"extra\":1"),
                s.replace(PIN, PIN.substring(1)), s.replace(CODE, CODE.toUpperCase()),
                s.replace(CODE, CODE + "c"), s.replace(PIN, PIN.toUpperCase()), s.replace("\"pin\"", "\"code\"")}) {
            WifiPairing attempt = WifiPairing.connect(input, (url, pin, token, method, body) -> {
                throw new AssertionError("Invalid invitation reached transport");
            });
            assertEquals("invalid", attempt.status);
            assertNull(attempt.endpoint);
        }
    }

    @Test public void credentialsAreNotCommittedBeforeStateValidation() {
        for (int status : new int[]{403, 0, 495, 301, 500, 200}) {
            WifiPairing failed = WifiPairing.connect(qr(PIN),
                    (url, pin, token, method, body) -> Api.Result.error(status, "test"));
            String expected = status == 403 ? "expired" : status == 0 ? "offline"
                    : status == 495 || status == 301 ? "untrusted" : "error";
            assertEquals(expected, failed.status);
            assertNull(failed.endpoint);
        }
        for (int status : new int[]{0, 495, 401, 403, 200}) {
            WifiPairing failed = WifiPairing.connect(qr(PIN), (url, pin, token, method, body) ->
                    token == null ? new Api.Result(200, new JSONObject(java.util.Collections.singletonMap("token", TOKEN)))
                            : Api.Result.error(status, "test"));
            assertNotEquals("ok", failed.status);
            assertNull(failed.endpoint);
        }
    }

    @Test public void pinIsPartOfTheEndpointAndIsNotAvailableToJavascript() {
        Endpoint wifi = new Endpoint(ORIGIN, TOKEN, PIN);
        assertEquals("wifi", wifi.transport());
        assertEquals("usb", new Endpoint(Endpoint.USB, TOKEN).transport());
        assertEquals("https", new Endpoint(ORIGIN, TOKEN).transport());
        assertFalse(wifi.sameAs(new Endpoint(ORIGIN, TOKEN)));
        assertFalse(wifi.sameAs(new Endpoint(ORIGIN, TOKEN, "00".repeat(32))));
        assertTrue(wifi.sameAs(new Endpoint(ORIGIN, TOKEN, PIN)));
        assertThrows(IllegalArgumentException.class, () -> new Endpoint(Endpoint.USB, TOKEN, PIN));
        assertThrows(IllegalArgumentException.class, () -> new Endpoint(ORIGIN, TOKEN, ""));
        assertFalse(Endpoint.allows("POST", "/api/claim"));
        assertFalse(Endpoint.allows("GET", "/api/claim"));
    }
}
