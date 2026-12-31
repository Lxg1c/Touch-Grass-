package dev.tempo.app;

import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;

import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/** Per-connection trust for the self-signed certificate scanned from the user's own computer. */
final class PinnedTls implements X509TrustManager {
    private static String lastPin;
    private static SSLSocketFactory lastFactory;
    private final byte[] expected = new byte[32];

    private PinnedTls(String pin) throws CertificateException {
        if (pin == null || !pin.matches("[0-9a-f]{64}")) throw new CertificateException("Invalid pin");
        for (int i = 0; i < expected.length; i++) {
            expected[i] = (byte) Integer.parseInt(pin.substring(i * 2, i * 2 + 2), 16);
        }
    }

    static synchronized SSLSocketFactory forPin(String pin) throws GeneralSecurityException {
        if (pin != null && pin.equals(lastPin)) return lastFactory;
        SSLContext context = SSLContext.getInstance("TLS");
        context.init(null, new TrustManager[]{new PinnedTls(pin)}, null);
        lastFactory = context.getSocketFactory();
        lastPin = pin;
        return lastFactory;
    }

    @Override public void checkServerTrusted(X509Certificate[] chain, String authType)
            throws CertificateException {
        if (chain == null || chain.length == 0 || chain[0] == null) {
            throw new CertificateException("Missing server certificate");
        }
        // Check the actual leaf during the handshake, before HTTP headers or body are sent.
        X509Certificate leaf = chain[0];
        leaf.checkValidity();
        try {
            byte[] fingerprint = MessageDigest.getInstance("SHA-256").digest(leaf.getEncoded());
            if (!MessageDigest.isEqual(expected, fingerprint)) {
                throw new CertificateException("Server certificate changed");
            }
        } catch (NoSuchAlgorithmException unavailable) {
            throw new CertificateException(unavailable);
        }
    }

    @Override public void checkClientTrusted(X509Certificate[] chain, String authType)
            throws CertificateException {
        throw new CertificateException("Client certificates are not accepted");
    }

    @Override public X509Certificate[] getAcceptedIssuers() {
        return new X509Certificate[0];
    }
}
