use super::*;
use crate::server::{Server, desktop, proxy, usb};
use axum::{
    body::{Body, to_bytes},
    http::Request,
};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio_rustls::{
    TlsConnector,
    rustls::{ClientConfig, RootCertStore},
};
use tower::ServiceExt;

const IP: Ipv4Addr = Ipv4Addr::new(192, 168, 1, 2);

fn identity() -> Arc<Identity> {
    Arc::new(Identity::generate(IP).unwrap())
}

fn server() -> (tempfile::TempDir, Shared) {
    let dir = tempfile::tempdir().unwrap();
    let server = Server::load(dir.path().into()).unwrap();
    (dir, server)
}

fn request(path: &str, body: Option<Value>, token: Option<&str>) -> Request<Body> {
    let mut request = Request::builder()
        .uri(path)
        .header(header::HOST, "127.0.0.1:38765");
    if let Some(key) = token {
        request = request.header(header::AUTHORIZATION, format!("Bearer {key}"));
    }
    if let Some(value) = body {
        request
            .method("POST")
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(value.to_string()))
            .unwrap()
    } else {
        request.body(Body::empty()).unwrap()
    }
}

#[test]
fn address_preference_and_certificate_requirements() {
    for name in ["Wi-Fi", "WLAN", "en0", "Беспроводная сеть"] {
        assert!(priority(name, false) < priority("Ethernet", false));
    }
    for name in ["vEthernet (WSL)", "utun3", "VPN", "VirtualBox"] {
        assert!(priority(name, false) > priority("Ethernet", false));
    }
    assert!(priority("Wi-Fi", true) > priority("Ethernet", false));
    let mut id = Identity::generate(IP).unwrap();
    assert!(id.acceptor().is_ok());
    id.address = Ipv4Addr::new(10, 0, 0, 8);
    assert!(
        id.acceptor().is_err(),
        "IP SAN must match the selected address"
    );
    let public = Identity::generate(Ipv4Addr::new(192, 0, 2, 1)).unwrap();
    assert!(public.acceptor().is_err());
}

#[test]
fn qr_contains_only_the_version_origin_leaf_pin_and_invitation() {
    let invite = Invitation::new(identity()).unwrap();
    let bytes = invite.payload().unwrap();
    let qr: Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(qr.as_object().unwrap().len(), 4);
    assert_eq!(qr["v"], 1);
    assert_eq!(qr["origin"], "https://192.168.1.2:38768");
    assert_eq!(qr["code"], invite.code);
    for (field, length) in [("code", 48), ("pin", 64)] {
        let value = qr[field].as_str().unwrap();
        assert_eq!(value.len(), length);
        assert!(
            value
                .bytes()
                .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
        );
    }
    let response = invite.response().unwrap();
    assert_eq!(response["address"], IP.to_string());
    assert_eq!(response["invite_id"], invite.id);
    assert_eq!(response["seconds"], 90);
    assert!(!response.to_string().contains(&invite.code));
    let svg = response["svg"].as_str().unwrap();
    assert!(svg.starts_with("<svg ") && svg.ends_with("</svg>"));
    assert!(svg.contains("fill=\"#fff\"") && svg.contains("M24 24"));
}

// No real listener is opened by this suite. A task stands in for the
// listener when testing lifetime and cancellation, and TLS runs in memory.
fn online(id: &Arc<Identity>) -> Running {
    Running {
        identity: id.clone(),
        task: tokio::spawn(std::future::pending()),
    }
}

#[tokio::test]
async fn cancel_and_timeout_revoke_only_the_current_unclaimed_invitation() {
    let (dir, s) = server();
    let mut wifi = s.wifi.lock().await;
    let id = identity();
    let first = Invitation::new(id.clone()).unwrap();
    let first_id = first.id.clone();
    let old_code = first.code.clone();
    wifi.running = Some(online(&id));
    wifi.offer(first);
    assert!(Wifi::load(wifi.path.clone()).identity().is_none());
    let next = Invitation::new(id.clone()).unwrap();
    let next_id = next.id.clone();
    let expires = next.expires;
    wifi.offer(next);
    assert_eq!(wifi.claim(&old_code), Err(Code::FORBIDDEN));
    wifi.cancel(Some(&first_id));
    let status = wifi.status(&[IP]);
    assert_eq!(status["online"], true);
    assert_eq!(status["invite_id"], next_id);
    assert_eq!(status["claimed"], false);
    wifi.expire(expires);
    assert_eq!(wifi.status(&[IP])["enabled"], false);
    assert!(wifi.running.is_none());
    assert!(wifi.status(&[IP])["invite_id"].is_null());
    wifi.offer(Invitation::new(id.clone()).unwrap());
    wifi.running = Some(online(&id));
    wifi.cancel(None);
    assert!(wifi.running.is_none());
    assert!(!dir.path().join("wifi.json").exists());
}

#[tokio::test]
async fn only_success_persists_consent_and_disable_removes_it() {
    let (dir, s) = server();
    let mut wifi = s.wifi.lock().await;
    let id = identity();
    let mut expired = Invitation::new(id.clone()).unwrap();
    expired.expires = Instant::now();
    let code = expired.code.clone();
    wifi.offer(expired);
    assert_eq!(wifi.claim(&code), Err(Code::FORBIDDEN));
    let offer = Invitation::new(id.clone()).unwrap();
    let code = offer.code.clone();
    let invite_id = offer.id.clone();
    wifi.offer(offer);
    wifi.running = Some(online(&id));
    wifi.claim(&code).unwrap();
    assert_eq!(wifi.status(&[IP])["invite_id"], invite_id);
    assert_eq!(wifi.status(&[IP])["claimed"], true);
    assert_eq!(wifi.status(&[IP])["pending"], false);
    assert_eq!(wifi.claim(&code), Err(Code::FORBIDDEN));
    assert!(!fs::read_to_string(&wifi.path).unwrap().contains(&code));
    let restored = Wifi::load(wifi.path.clone());
    assert_eq!(restored.status(&[])["enabled"], true);
    assert_eq!(restored.status(&[])["online"], false);
    assert_eq!(restored.identity().unwrap().certificate, id.certificate);
    assert_eq!(restored.identity().unwrap().private_key, id.private_key);
    assert!(restored.pending.is_none());
    wifi.offer(Invitation::new(id.clone()).unwrap());
    assert_eq!(wifi.status(&[IP])["claimed"], false);
    wifi.cancel(None);
    assert_eq!(wifi.status(&[IP])["online"], true);
    wifi.disable().unwrap();
    assert!(wifi.running.is_none());
    assert!(Wifi::load(wifi.path.clone()).identity().is_none());
    fs::write(&wifi.path, b"broken file").unwrap();
    let fresh = Server::load(dir.path().into()).unwrap();
    assert!(fresh.wifi.lock().await.identity().is_none());
}

#[tokio::test]
async fn only_authorized_desktop_can_manage_wifi_and_only_wifi_can_claim() {
    let (_dir, s) = server();
    let claim = json!({"code":"invalid"});
    let off = json!({"enabled":false});
    for router in [proxy(s.clone()), usb(s.clone()), routes(s.clone())] {
        for body in [None, Some(off.clone())] {
            let req = request("/api/wifi", body, Some(&s.token));
            assert_eq!(
                router.clone().oneshot(req).await.unwrap().status(),
                Code::NOT_FOUND
            );
        }
    }
    for router in [desktop(s.clone()), proxy(s.clone()), usb(s.clone())] {
        let req = request("/api/claim", Some(claim.clone()), Some(&s.token));
        assert_eq!(router.oneshot(req).await.unwrap().status(), Code::NOT_FOUND);
    }
    for path in [
        "/",
        "/api/bootstrap",
        "/api/desktop",
        "/api/usb",
        "/api/pair",
        "/pairing.js",
    ] {
        let req = request(path, None, Some(&s.token));
        assert_eq!(
            routes(s.clone()).oneshot(req).await.unwrap().status(),
            Code::NOT_FOUND
        );
    }
    for body in [None, Some(off.clone())] {
        let req = request("/api/wifi", body, None);
        assert_eq!(
            desktop(s.clone()).oneshot(req).await.unwrap().status(),
            Code::UNAUTHORIZED
        );
    }
    let req = request("/api/wifi", Some(off), Some(&s.token));
    let response = desktop(s.clone()).oneshot(req).await.unwrap();
    assert_eq!(response.status(), Code::OK);
    assert!(
        response.headers()[header::CONTENT_SECURITY_POLICY]
            .to_str()
            .unwrap()
            .contains("img-src 'self' data:;")
    );
    for address in [
        "0.0.0.0",
        "127.0.0.1",
        "169.254.1.1",
        "100.65.1.1",
        "192.0.2.1",
        "224.1.1.1",
    ] {
        let req = request(
            "/api/wifi",
            Some(json!({"address":address})),
            Some(&s.token),
        );
        assert_eq!(
            desktop(s.clone()).oneshot(req).await.unwrap().status(),
            Code::BAD_REQUEST
        );
    }
    for token in [None, Some("bad")] {
        let req = request("/api/state", None, token);
        assert_eq!(
            routes(s.clone()).oneshot(req).await.unwrap().status(),
            Code::UNAUTHORIZED
        );
    }
    let req = request("/api/state", None, Some(&s.token));
    assert_eq!(routes(s).oneshot(req).await.unwrap().status(), Code::OK);
}

#[tokio::test]
async fn authenticated_sync_survives_a_lost_reply_and_reconnect_over_another_transport() {
    let (dir, s) = server();
    let day = chrono::Local::now().date_naive().to_string();
    let mut body = json!({
        "device_id":"test-phone", "name":"Android", "day":day, "active":true,
        "used_ms":3015, "app_used_ms":{"youtube":1234},
        "edits":{"revision":37,"limit_seconds":120,"rules":{
            "youtube":"all","instagram":"off","tiktok":"off","apps":[],"app_limits":{"youtube":60}
        }}
    });
    // Exercise the larger authenticated sync payload limit on both transports.
    for i in 0..50 {
        body["app_used_ms"][format!("com.{}{}", "a".repeat(90), i)] = json!(1);
    }
    let req = |token: Option<&str>| request("/api/sync", Some(body.clone()), token);
    let wifi = routes(s.clone());
    assert_eq!(
        wifi.clone().oneshot(req(None)).await.unwrap().status(),
        Code::UNAUTHORIZED
    );
    assert_eq!(
        wifi.oneshot(req(Some(&s.token))).await.unwrap().status(),
        Code::OK
    );
    // A desktop edit after the original commit wins over a retried revision.
    let _ = super::super::limit(
        State(s.clone()),
        Json(super::super::Limit {
            limit_seconds: 900,
            always: None,
        }),
    )
    .await
    .unwrap();
    let restarted = Server::load(dir.path().into()).unwrap();
    let response = usb(restarted).oneshot(req(Some(&s.token))).await.unwrap();
    assert_eq!(response.status(), Code::OK);
    let data: Value =
        serde_json::from_slice(&to_bytes(response.into_body(), 65536).await.unwrap()).unwrap();
    assert_eq!(data["sync_revision"], 37);
    assert_eq!(data["limit_seconds"], 900);
    assert_eq!(data["used_ms"], 3015);
    assert_eq!(data["sync_used_ms"], 3015);
    assert_eq!(data["sync_app_used_ms"]["youtube"], 1234);
    assert_eq!(data["app_used_ms"], json!({"youtube":1234}));
    assert_eq!(data["app_timers"]["youtube"]["used_seconds"], 1);
}

#[tokio::test]
async fn a_code_cannot_be_claimed_twice_or_by_a_browser_page() {
    let (_dir, s) = server();
    let offer = Invitation::new(identity()).unwrap();
    let body = json!({"code":offer.code});
    s.wifi.lock().await.offer(offer);
    let make = || request("/api/claim", Some(body.clone()), None);
    let mut browser = make();
    browser
        .headers_mut()
        .insert(header::ORIGIN, "https://example.test".parse().unwrap());
    assert_eq!(
        routes(s.clone()).oneshot(browser).await.unwrap().status(),
        Code::FORBIDDEN
    );
    let wrong = request("/api/claim", Some(json!({"code":"0".repeat(48)})), None);
    assert_eq!(
        routes(s.clone()).oneshot(wrong).await.unwrap().status(),
        Code::FORBIDDEN
    );
    let (a, b) = tokio::join!(
        routes(s.clone()).oneshot(make()),
        routes(s.clone()).oneshot(make())
    );
    let (a, b) = (a.unwrap(), b.unwrap());
    let (ok, bad) = if a.status().is_success() {
        (a, b)
    } else {
        (b, a)
    };
    assert_eq!(bad.status(), Code::FORBIDDEN);
    assert_eq!(ok.status(), Code::OK);
    assert_eq!(ok.headers()[header::CACHE_CONTROL], "no-store");
    let data = to_bytes(ok.into_body(), 1024).await.unwrap();
    assert_eq!(
        serde_json::from_slice::<Value>(&data).unwrap(),
        json!({"token":s.token})
    );
}

#[tokio::test]
async fn tls_claim_uses_the_ip_san_and_the_exact_leaf_pinned_in_the_qr() {
    let (_dir, s) = server();
    let id = identity();
    let offer = Invitation::new(id.clone()).unwrap();
    let qr: Value = serde_json::from_slice(&offer.payload().unwrap()).unwrap();
    s.wifi.lock().await.offer(offer);
    let mut roots = RootCertStore::empty();
    roots
        .add(CertificateDer::from(id.certificate.clone()))
        .unwrap();
    let client = ClientConfig::builder_with_provider(provider())
        .with_safe_default_protocol_versions()
        .unwrap()
        .with_root_certificates(roots)
        .with_no_client_auth();
    let (a, b) = tokio::io::duplex(16 * 1024);
    let server = tokio::spawn(serve_client(a, id.acceptor().unwrap(), s.clone()));
    let mut stream = TlsConnector::from(Arc::new(client))
        .connect(ServerName::from(IpAddr::V4(IP)), b)
        .await
        .unwrap();
    let leaf = &stream.get_ref().1.peer_certificates().unwrap()[0];
    let pin: String = digest(&SHA256, leaf.as_ref())
        .as_ref()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    assert_eq!(qr["pin"], pin);
    let body = json!({"code":qr["code"]}).to_string();
    let request = format!(
        "POST /api/claim HTTP/1.1\r\nHost: {IP}:{PORT}\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{body}",
        body.len()
    );
    stream.write_all(request.as_bytes()).await.unwrap();
    let mut response = String::new();
    stream.read_to_string(&mut response).await.unwrap();
    assert!(response.starts_with("HTTP/1.1 200 "));
    assert!(response.ends_with(&json!({"token":s.token}).to_string()));
    server.await.unwrap();
}
