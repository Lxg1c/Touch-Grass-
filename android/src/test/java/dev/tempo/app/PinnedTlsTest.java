package dev.tempo.app;

import static dev.tempo.app.WifiPairingTest.*;
import static org.junit.Assert.*;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.BufferedReader;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HexFormat;
import java.util.List;
import java.util.concurrent.TimeUnit;

import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLServerSocket;

/** Real HTTPS handshakes on an ephemeral loopback port. No phone or live host is involved. */
public class PinnedTlsTest {
    @Rule public TemporaryFolder tmp = new TemporaryFolder();

    private final class Host implements AutoCloseable {
        final SSLServerSocket server;
        final String pin;
        final String base;
        final List<String> requests = Collections.synchronizedList(new ArrayList<>());

        Host(String ip) throws Exception {
            File store = new File(tmp.newFolder(), "test.p12");
            String jdk = System.getProperty("java.home");
            String tool = File.separatorChar == '\\' ? "keytool.exe" : "keytool";
            Process keytool = new ProcessBuilder(new File(jdk, "bin/" + tool).getPath(),
                    "-genkeypair", "-alias", "server", "-storetype", "PKCS12",
                    "-keystore", store.getPath(), "-storepass", "fixture", "-keyalg", "EC",
                    "-groupname", "secp256r1", "-dname", "CN=fixture", "-ext", "SAN=ip:" + ip,
                    "-validity", "1", "-noprompt").redirectErrorStream(true).start();
            assertTrue(keytool.waitFor(20, TimeUnit.SECONDS));
            assertEquals(new String(keytool.getInputStream().readAllBytes(), StandardCharsets.UTF_8),
                    0, keytool.exitValue());
            KeyStore keys = KeyStore.getInstance("PKCS12");
            try (InputStream input = Files.newInputStream(store.toPath())) {
                keys.load(input, "fixture".toCharArray());
            }
            pin = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(keys.getCertificate("server").getEncoded()));
            KeyManagerFactory managers = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
            managers.init(keys, "fixture".toCharArray());
            SSLContext context = SSLContext.getInstance("TLS");
            context.init(managers.getKeyManagers(), null, null);
            server = (SSLServerSocket) context.getServerSocketFactory()
                    .createServerSocket(0, 4, InetAddress.getByName("127.0.0.1"));
            base = "https://127.0.0.1:" + server.getLocalPort();
            Thread worker = new Thread(() -> {
                while (!server.isClosed()) {
                    try (Socket client = server.accept()) {
                        client.setSoTimeout(3500);
                        serve(client);
                    } catch (IOException expected) {
                        // Failed TLS handshakes and closing the listener end a connection.
                    }
                }
            });
            worker.setDaemon(true);
            worker.start();
        }

        private void serve(Socket client) throws IOException {
            BufferedReader reader = new BufferedReader(new InputStreamReader(
                    client.getInputStream(), StandardCharsets.US_ASCII));
            String first = reader.readLine();
            if (first == null) return;
            String[] request = first.split(" ");
            String auth = null;
            int length = 0;
            for (String line; (line = reader.readLine()) != null && !line.isEmpty();) {
                String[] header = line.split(": ", 2);
                if ("Authorization".equalsIgnoreCase(header[0])) auth = header[1];
                if ("Content-Length".equalsIgnoreCase(header[0])) length = Integer.parseInt(header[1]);
            }
            StringBuilder body = new StringBuilder();
            while (length-- > 0) body.append((char) reader.read());
            requests.add(request[0] + " " + request[1] + " " + auth + " " + body);
            String payload = request[1].equals("/api/claim") ? "{\"token\":\"" + TOKEN + "\"}" : STATE;
            String response = request[1].equals("/redirect")
                    ? "307 Temporary Redirect\r\nConnection: close\r\nLocation: " + base
                        + "/forbidden\r\nContent-Length: 0\r\n\r\n"
                    : "200 OK\r\nConnection: close\r\nContent-Length: " + payload.length() + "\r\n\r\n" + payload;
            client.getOutputStream().write(("HTTP/1.1 " + response).getBytes(StandardCharsets.US_ASCII));
        }

        Api.Result send(String url, String pin, String bearer, String method, String body) {
            assertTrue(url.startsWith(ORIGIN + "/api/"));
            return Api.exchange(base + url.substring(ORIGIN.length()), pin, bearer, method, body);
        }

        @Override public void close() throws IOException {
            server.close();
        }
    }

    @Test public void decodesQrClaimsOnceAndVerifiesStateBeforeAccepting() throws Exception {
        try (Host host = new Host("127.0.0.1")) {
            WifiPairing paired = WifiPairing.connect(scan(qr(host.pin)), host::send);
            assertEquals("ok", paired.status);
            assertTrue(paired.endpoint.sameAs(new Endpoint(ORIGIN, TOKEN, host.pin)));
            assertEquals("POST /api/claim null {\"code\":\"" + CODE + "\"}", host.requests.get(0));
            assertEquals("GET /api/state Bearer " + TOKEN + " ", host.requests.get(1));
            assertEquals(2, host.requests.size());
            assertEquals(307, Api.exchange(host.base + "/redirect", host.pin, TOKEN, "GET", "").status);
            assertEquals(3, host.requests.size());
            // Switching pins for the same URL must never reuse the previous connection.
            assertEquals(Api.UNTRUSTED, Api.exchange(host.base + "/api/state", PIN, TOKEN, "GET", "").status);
            assertEquals("untrusted", WifiPairing.connect(qr(PIN), host::send).status);
            assertEquals(3, host.requests.size());
        }
    }

    @Test public void evenThePinnedCertificateMustCoverTheIpAddress() throws Exception {
        try (Host host = new Host("192.168.10.1")) {
            assertEquals("untrusted", WifiPairing.connect(qr(host.pin), host::send).status);
            assertTrue(host.requests.isEmpty());
        }
    }
}
