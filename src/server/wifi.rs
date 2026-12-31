//! Optional, IP-bound TLS transport. A QR invitation contains no bearer token.
//! Unclaimed invitations and their provisional listeners do not survive restart.

use super::{Shared, api, persist, random_hex};
use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, State},
    http::{HeaderMap, StatusCode as Code, header},
    routing::post,
};
use hyper::server::conn::http1;
use hyper_util::{rt::TokioIo, service::TowerToHyperService};
use qrcode::{QrCode, render::svg};
use ring::digest::{SHA256, digest};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    fs, io,
    net::{IpAddr, Ipv4Addr},
    path::PathBuf,
    sync::{Arc, Weak},
    time::{Duration, Instant},
};
use subtle::ConstantTimeEq;
use tokio::{
    net::TcpListener,
    task::{JoinHandle, JoinSet},
    time::{sleep, timeout},
};
use tokio_rustls::{
    TlsAcceptor,
    rustls::{
        ServerConfig,
        client::verify_server_name,
        crypto::CryptoProvider,
        pki_types::{CertificateDer, PrivatePkcs8KeyDer, ServerName},
        server::ParsedCertificate,
    },
};

const PORT: u16 = 38768;
const LIFETIME: Duration = Duration::from_secs(90);
const REFRESH: Duration = Duration::from_secs(5);

// Keep the same ring backend on Windows and both macOS targets. Its TLS
// provider lacks hybrid post-quantum groups, hence the rustls 0.23.49 warning.
#[allow(deprecated)]
fn provider() -> Arc<CryptoProvider> {
    Arc::new(tokio_rustls::rustls::crypto::ring::default_provider())
}

fn priority(name: &str, p2p: bool) -> u8 {
    let name = name.to_lowercase();
    if p2p
        || [
            "vpn",
            "tun",
            "tap",
            "virtual",
            "vethernet",
            "wireguard",
            "tailscale",
            "vmware",
            "docker",
            "zerotier",
            "wsl",
        ]
        .iter()
        .any(|tag| name.contains(tag))
    {
        2
    } else if name == "en0"
        || ["wi-fi", "wifi", "wi‑fi", "wlan", "беспровод"]
            .iter()
            .any(|tag| name.contains(tag))
    {
        0
    } else {
        1
    }
}

// Never expose interface names to the dashboard. Enumerate locally without
// probing a gateway or sending any traffic to discover an address.
async fn addresses() -> io::Result<Vec<Ipv4Addr>> {
    tokio::task::spawn_blocking(|| {
        let mut candidates = Vec::new();
        for interface in if_addrs::get_if_addrs()? {
            if let IpAddr::V4(ip) = interface.ip()
                && ip.is_private()
                && interface.is_oper_up()
            {
                candidates.push((priority(&interface.name, interface.is_p2p()), ip));
            }
        }
        candidates.sort_unstable();
        let mut result = Vec::new();
        for (_, ip) in candidates {
            if !result.contains(&ip) {
                result.push(ip);
            }
        }
        Ok(result)
    })
    .await
    .map_err(io::Error::other)?
}

// The only persisted Wi-Fi data. Stored atomically in the user's profile
// with the same private temporary-file permissions as the host key.
#[derive(Serialize, Deserialize)]
struct Identity {
    address: Ipv4Addr,
    certificate: Vec<u8>,
    private_key: Vec<u8>,
}

impl Identity {
    fn generate(address: Ipv4Addr) -> io::Result<Self> {
        let key = rcgen::generate_simple_self_signed(vec![address.to_string()])
            .map_err(io::Error::other)?;
        Ok(Self {
            address,
            certificate: key.cert.der().to_vec(),
            private_key: key.signing_key.serialize_der(),
        })
    }

    fn acceptor(&self) -> io::Result<TlsAcceptor> {
        if !self.address.is_private() {
            return Err(io::Error::other("Private IPv4 address required"));
        }
        let cert = CertificateDer::from(self.certificate.clone());
        let parsed = ParsedCertificate::try_from(&cert).map_err(io::Error::other)?;
        verify_server_name(&parsed, &ServerName::from(IpAddr::V4(self.address)))
            .map_err(io::Error::other)?;
        let key = PrivatePkcs8KeyDer::from(self.private_key.clone());
        let config = ServerConfig::builder_with_provider(provider())
            .with_safe_default_protocol_versions()
            .map_err(io::Error::other)?
            .with_no_client_auth()
            .with_single_cert(vec![cert], key.into())
            .map_err(io::Error::other)?;
        Ok(TlsAcceptor::from(Arc::new(config)))
    }
}

struct Invitation {
    identity: Arc<Identity>,
    id: String,
    code: String,
    expires: Instant,
}

impl Invitation {
    fn new(identity: Arc<Identity>) -> io::Result<Self> {
        Ok(Self {
            identity,
            id: random_hex::<16>()?,
            code: random_hex::<24>()?,
            expires: Instant::now() + LIFETIME,
        })
    }

    fn payload(&self) -> io::Result<Vec<u8>> {
        #[derive(Serialize)]
        struct Payload<'a> {
            v: u8,
            origin: String,
            pin: String,
            code: &'a str,
        }
        let fingerprint = digest(&SHA256, &self.identity.certificate);
        Ok(serde_json::to_vec(&Payload {
            v: 1,
            origin: format!("https://{}:{PORT}", self.identity.address),
            pin: fingerprint
                .as_ref()
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect(),
            code: &self.code,
        })?)
    }

    fn response(&self) -> io::Result<Json<Value>> {
        self.render(false)
    }

    fn render(&self, native: bool) -> io::Result<Json<Value>> {
        let qr = QrCode::new(self.payload()?).map_err(io::Error::other)?;
        let image = qr
            .render::<svg::Color>()
            .quiet_zone(true)
            .module_dimensions(6, 6)
            .build();
        // Embeddable SVG only, without an XML declaration.
        let start = image
            .find("<svg")
            .ok_or_else(|| io::Error::other("QR rendering failed"))?;
        let mut response = json!({
            "address":self.identity.address, "seconds":LIFETIME.as_secs(),
            "invite_id":self.id, "svg":&image[start..]
        });
        if native {
            // Same symbol and orientation as the SVG. The desktop renderer
            // supplies its own four-module quiet zone at the chosen scale.
            let rows: Vec<String> = (0..qr.width())
                .map(|y| {
                    (0..qr.width())
                        .map(|x| {
                            if qr[(x, y)] == qrcode::Color::Dark {
                                '1'
                            } else {
                                '0'
                            }
                        })
                        .collect()
                })
                .collect();
            response["modules"] = rows.into();
        }
        Ok(Json(response))
    }
}

struct Running {
    identity: Arc<Identity>,
    task: JoinHandle<()>,
}

impl Drop for Running {
    fn drop(&mut self) {
        // The accept loop owns all its connections in a JoinSet. Aborting it
        // also closes outstanding handshakes and HTTP keep-alive connections.
        self.task.abort();
    }
}

pub(super) struct Wifi {
    path: PathBuf,
    saved: Option<Arc<Identity>>,
    pending: Option<Invitation>,
    running: Option<Running>,
    claimed: Option<String>,
}

impl Wifi {
    pub(super) fn load(path: PathBuf) -> Self {
        // A bad or inaccessible optional profile must not prevent local startup.
        let saved = fs::read(&path)
            .ok()
            .and_then(|bytes| serde_json::from_slice::<Identity>(&bytes).ok())
            .filter(|identity| identity.acceptor().is_ok())
            .map(Arc::new);
        Self {
            path,
            saved,
            pending: None,
            running: None,
            claimed: None,
        }
    }

    fn identity(&self) -> Option<&Arc<Identity>> {
        self.pending
            .as_ref()
            .map(|p| &p.identity)
            .or(self.saved.as_ref())
    }

    fn status(&self, addresses: &[Ipv4Addr]) -> Json<Value> {
        let address = self.identity().map(|id| id.address);
        let online = self
            .running
            .as_ref()
            .is_some_and(|r| !r.task.is_finished() && addresses.contains(&r.identity.address));
        Json(json!({
            "enabled":address.is_some(), "addresses":addresses, "address":address,
            "online":online, "pending":self.pending.is_some(), "claimed":self.claimed.is_some(),
            "invite_id":self.pending.as_ref().map(|p| &p.id).or(self.claimed.as_ref())
        }))
    }

    pub(super) fn cancel(&mut self, id: Option<&str>) {
        if self
            .pending
            .as_ref()
            .is_some_and(|p| id.is_none_or(|id| id == p.id))
        {
            self.pending = None;
            // A second invitation on the same address keeps existing phones
            // connected. An unclaimed new address has no persistent consent.
            if self.running.as_ref().is_some_and(|r| {
                self.saved
                    .as_ref()
                    .is_none_or(|saved| !Arc::ptr_eq(saved, &r.identity))
            }) {
                self.running = None;
            }
        }
    }

    fn expire(&mut self, now: Instant) {
        if self.pending.as_ref().is_some_and(|p| now >= p.expires) {
            self.cancel(None);
        }
    }

    fn offer(&mut self, invitation: Invitation) {
        self.pending = Some(invitation);
        self.claimed = None;
    }

    fn disable(&mut self) -> io::Result<()> {
        self.running = None;
        self.pending = None;
        self.claimed = None;
        self.saved = None;
        match fs::remove_file(&self.path) {
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
            result => result,
        }
    }

    fn claim(&mut self, code: &str) -> Result<(), Code> {
        let invite = self.pending.as_ref().ok_or(Code::FORBIDDEN)?;
        if Instant::now() >= invite.expires
            || !bool::from(code.as_bytes().ct_eq(invite.code.as_bytes()))
        {
            return Err(Code::FORBIDDEN);
        }
        // Commit consent before returning the token. The invitation itself
        // lives only in memory and is consumed under the same mutex.
        persist(&self.path, invite.identity.as_ref()).map_err(|_| Code::INTERNAL_SERVER_ERROR)?;
        self.saved = Some(invite.identity.clone());
        self.claimed = Some(invite.id.clone());
        self.pending = None;
        Ok(())
    }

    async fn start(&mut self, server: &Shared, identity: Arc<Identity>) -> io::Result<()> {
        if self
            .running
            .as_ref()
            .is_some_and(|r| Arc::ptr_eq(&r.identity, &identity) && !r.task.is_finished())
        {
            return Ok(());
        }
        let tls = identity.acceptor()?;
        let listener = TcpListener::bind((identity.address, PORT)).await?;
        let task = tokio::spawn(serve(listener, tls, Arc::downgrade(server)));
        self.running = Some(Running { identity, task });
        Ok(())
    }
}

pub(super) async fn status(State(s): State<Shared>) -> Result<Json<Value>, Code> {
    let addresses = addresses().await.map_err(|_| Code::SERVICE_UNAVAILABLE)?;
    let mut wifi = s.wifi.lock().await;
    wifi.expire(Instant::now());
    Ok(wifi.status(&addresses))
}

#[derive(Deserialize)]
#[serde(untagged, deny_unknown_fields)]
pub(super) enum Change {
    Invite {
        address: Ipv4Addr,
    },
    Cancel {
        cancel: bool,
        invite_id: Option<String>,
    },
    Disable {
        enabled: bool,
    },
}

pub(super) async fn configure(
    State(s): State<Shared>,
    Json(change): Json<Change>,
) -> Result<Json<Value>, Code> {
    update(s, change, Invitation::response).await
}

pub(super) async fn configure_native(s: Shared, change: Change) -> Result<Json<Value>, Code> {
    update(s, change, |invite| invite.render(true)).await
}

async fn update(
    s: Shared,
    change: Change,
    render: fn(&Invitation) -> io::Result<Json<Value>>,
) -> Result<Json<Value>, Code> {
    let mut wifi = s.wifi.lock().await;
    wifi.expire(Instant::now());
    match change {
        Change::Invite { address } => {
            if !address.is_private()
                || !addresses()
                    .await
                    .map_err(|_| Code::SERVICE_UNAVAILABLE)?
                    .contains(&address)
            {
                return Err(Code::BAD_REQUEST);
            }
            let identity = match wifi
                .identity()
                .filter(|id| id.address == address)
                .or_else(|| wifi.saved.as_ref().filter(|id| id.address == address))
            {
                Some(id) => id.clone(),
                None => {
                    Arc::new(Identity::generate(address).map_err(|_| Code::INTERNAL_SERVER_ERROR)?)
                }
            };
            let invite =
                Invitation::new(identity.clone()).map_err(|_| Code::INTERNAL_SERVER_ERROR)?;
            let response = render(&invite).map_err(|_| Code::INTERNAL_SERVER_ERROR)?;
            wifi.start(&s, identity)
                .await
                .map_err(|_| Code::SERVICE_UNAVAILABLE)?;
            wifi.offer(invite);
            return Ok(response);
        }
        Change::Cancel {
            cancel: true,
            invite_id,
        } => wifi.cancel(invite_id.as_deref()),
        Change::Disable { enabled: false } => {
            wifi.disable().map_err(|_| Code::INTERNAL_SERVER_ERROR)?
        }
        _ => return Err(Code::BAD_REQUEST),
    }
    Ok(Json(json!({"ok":true})))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Claim {
    code: String,
}

async fn claim(
    State(s): State<Shared>,
    headers: HeaderMap,
    Json(claim): Json<Claim>,
) -> Result<impl axum::response::IntoResponse, Code> {
    if headers.contains_key(header::ORIGIN) || headers.contains_key("sec-fetch-site") {
        return Err(Code::FORBIDDEN);
    }
    s.wifi.lock().await.claim(&claim.code)?;
    Ok((
        [(header::CACHE_CONTROL, "no-store")],
        Json(json!({"token":s.token})),
    ))
}

fn routes(s: Shared) -> Router {
    api(&s)
        .route("/api/claim", post(claim).layer(DefaultBodyLimit::max(256)))
        .with_state(s)
}

async fn serve(listener: TcpListener, tls: TlsAcceptor, server: Weak<super::Server>) {
    let mut connections = JoinSet::new();
    loop {
        tokio::select! {
            _ = connections.join_next(), if !connections.is_empty() => {}
            incoming = listener.accept(), if connections.len() < 32 => {
                let Ok((stream, peer)) = incoming else {
                    sleep(Duration::from_millis(250)).await;
                    continue;
                };
                if !matches!(peer.ip(), IpAddr::V4(ip) if ip.is_private()) {
                    continue;
                }
                let Some(host) = server.upgrade() else { return };
                let tls = tls.clone();
                connections.spawn(serve_client(stream, tls, host));
            }
        }
    }
}

async fn serve_client(
    stream: impl tokio::io::AsyncRead + tokio::io::AsyncWrite + Send + Unpin + 'static,
    tls: TlsAcceptor,
    host: Shared,
) {
    let Ok(Ok(stream)) = timeout(Duration::from_secs(5), tls.accept(stream)).await else {
        return;
    };
    let handler = TowerToHyperService::new(routes(host));
    let connection = http1::Builder::new().serve_connection(TokioIo::new(stream), handler);
    let _ = timeout(Duration::from_secs(30), connection).await;
}

// Restore only confirmed pairings, and only on the exact address originally
// selected. A missing interface or busy port never affects loopback services.
pub(crate) async fn watch(s: Shared) {
    loop {
        let enabled = s.wifi.lock().await.identity().is_some();
        if !enabled {
            sleep(REFRESH).await;
            continue;
        }
        let available = addresses().await;
        let mut wifi = s.wifi.lock().await;
        let now = Instant::now();
        wifi.expire(now);
        if let Some(identity) = wifi.identity().cloned() {
            if available.is_ok_and(|list| list.contains(&identity.address)) {
                let _ = wifi.start(&s, identity).await;
            } else {
                wifi.running = None;
            }
        }
        let delay = wifi.pending.as_ref().map_or(REFRESH, |invitation| {
            REFRESH.min(invitation.expires.saturating_duration_since(now))
        });
        drop(wifi);
        sleep(delay).await;
    }
}

#[test]
fn desktop_qr_matches_the_web_invitation_without_a_quiet_zone() {
    let id = Identity::generate(Ipv4Addr::new(192, 168, 1, 2)).unwrap();
    let invite = Invitation::new(Arc::new(id)).unwrap();
    let web = invite.response().unwrap().0;
    let mut native = invite.render(true).unwrap().0;
    let rows: Vec<String> =
        serde_json::from_value(native.as_object_mut().unwrap().remove("modules").unwrap()).unwrap();
    assert_eq!(native, web);
    let qr = QrCode::new(invite.payload().unwrap()).unwrap();
    assert_eq!(rows.len(), qr.width());
    assert!(rows.iter().all(|row| row.len() == qr.width()));
    assert_eq!(
        rows.concat(),
        qr.into_colors()
            .into_iter()
            .map(|color| if color == qrcode::Color::Dark {
                '1'
            } else {
                '0'
            })
            .collect::<String>()
    );
}

#[cfg(test)]
mod tests;
