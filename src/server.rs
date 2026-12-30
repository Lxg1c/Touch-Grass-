use crate::budget::{Budget, MAX_DEVICES, Pulse, Snapshot};
use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, Request, State},
    http::{HeaderMap, StatusCode as Code, header},
    middleware::{self, Next},
    response::{Html, IntoResponse, Response},
    routing::{get, post},
};
use chrono::Local;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    fs,
    io::{self, Write},
    path::PathBuf,
    sync::Arc,
    time::{Duration, Instant},
};
use subtle::ConstantTimeEq;
use tokio::sync::Mutex;

type Shared = Arc<Server>;

pub struct Server {
    token: String,
    path: PathBuf,
    budget: Mutex<Budget>,
    pairing: Mutex<Option<Instant>>,
}

fn persist(path: &std::path::Path, data: &impl Serialize) -> io::Result<()> {
    let mut tmp = tempfile::NamedTempFile::new_in(path.parent().unwrap())?;
    tmp.write_all(&serde_json::to_vec(data)?)?;
    tmp.as_file().sync_all()?;
    tmp.persist(path)?;
    Ok(())
}

impl Server {
    pub fn load(dir: PathBuf) -> io::Result<Shared> {
        fs::create_dir_all(&dir)?;
        let key = dir.join("key.json");
        let token: String = if key.try_exists()? {
            serde_json::from_slice(&fs::read(key)?)?
        } else {
            let mut random = [0u8; 24];
            getrandom::fill(&mut random).map_err(|e| io::Error::other(e.to_string()))?;
            let value: String = random.iter().map(|b| format!("{b:02x}")).collect();
            persist(&key, &value)?;
            value
        };
        if token.len() != 48 || !token.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(io::Error::other("Invalid Tempo key file"));
        }
        let path = dir.join("budget.json");
        let budget = if path.try_exists()? {
            serde_json::from_slice(&fs::read(&path)?)?
        } else {
            Budget::default()
        };
        Ok(Arc::new(Self {
            token,
            path,
            budget: Mutex::new(budget),
            pairing: Mutex::new(None),
        }))
    }

    async fn apply(
        &self,
        edit: impl FnOnce(&mut Budget) -> Result<(), Code>,
    ) -> Result<Json<Snapshot>, Code> {
        let mut current = self.budget.lock().await;
        let mut updated = current.clone();
        updated.advance(Local::now());
        edit(&mut updated)?;
        // Don't rewrite the file on idle dashboard polls.
        if serde_json::to_vec(&updated).unwrap() != serde_json::to_vec(&*current).unwrap() {
            persist(&self.path, &updated).map_err(|error| {
                eprintln!("Cannot persist usage: {error}");
                Code::INTERNAL_SERVER_ERROR
            })?;
        }
        *current = updated;
        Ok(Json(current.snapshot()))
    }
}

async fn authorized(State(s): State<Shared>, req: Request, next: Next) -> Response {
    let key = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|h| h.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .unwrap_or("");
    if !bool::from(key.as_bytes().ct_eq(s.token.as_bytes())) {
        return Code::UNAUTHORIZED.into_response();
    }
    next.run(req).await
}

async fn local_only(req: Request, next: Next) -> Response {
    let headers = req.headers();
    let host = headers.get(header::HOST).and_then(|v| v.to_str().ok());
    if !matches!(host, Some("127.0.0.1:38765" | "localhost:38765"))
        || [
            "forwarded",
            "x-forwarded-for",
            "x-forwarded-host",
            "x-real-ip",
        ]
        .iter()
        .any(|k| headers.contains_key(*k))
    {
        return Code::FORBIDDEN.into_response();
    }
    let mut res = next.run(req).await;
    res.headers_mut()
        .insert(header::CACHE_CONTROL, "no-store".parse().unwrap());
    res.headers_mut().insert(header::CONTENT_SECURITY_POLICY,
        "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'".parse().unwrap());
    res.headers_mut()
        .insert("x-content-type-options", "nosniff".parse().unwrap());
    res.headers_mut()
        .insert("referrer-policy", "no-referrer".parse().unwrap());
    res
}

async fn bootstrap(State(s): State<Shared>, h: HeaderMap) -> Result<Json<Value>, Code> {
    // A cross-origin page cannot set this custom header without a CORS preflight.
    if h.get("x-tempo-dashboard").is_none_or(|v| v != "1")
        || h.get("sec-fetch-site").is_some_and(|v| v != "same-origin")
    {
        return Err(Code::FORBIDDEN);
    }
    Ok(Json(json!({"token":s.token})))
}

async fn arm_usb(State(s): State<Shared>) -> Json<Value> {
    *s.pairing.lock().await = Some(Instant::now() + Duration::from_secs(90));
    Json(json!({"seconds":90}))
}

async fn claim_usb(State(s): State<Shared>, h: HeaderMap) -> Result<Json<Value>, Code> {
    if h.contains_key(header::ORIGIN)
        || h.contains_key("sec-fetch-site")
        || !s
            .pairing
            .lock()
            .await
            .take()
            .is_some_and(|end| Instant::now() < end)
    {
        return Err(Code::FORBIDDEN);
    }
    Ok(Json(json!({"token":s.token})))
}

#[derive(Deserialize)]
struct Minutes {
    minutes: i64,
}
async fn pause(State(s): State<Shared>, Json(p): Json<Minutes>) -> Result<Json<Snapshot>, Code> {
    if !matches!(p.minutes, 0 | 5 | 15 | 30) {
        return Err(Code::BAD_REQUEST);
    }
    s.apply(|b| {
        b.pause(p.minutes);
        Ok(())
    })
    .await
}

#[derive(Deserialize)]
struct Limit {
    limit_seconds: i64,
}
async fn limit(State(s): State<Shared>, Json(p): Json<Limit>) -> Result<Json<Snapshot>, Code> {
    if !(1..=86400).contains(&p.limit_seconds) {
        return Err(Code::BAD_REQUEST);
    }
    s.apply(|b| {
        b.limit_seconds = p.limit_seconds;
        Ok(())
    })
    .await
}

async fn pulse(State(s): State<Shared>, Json(p): Json<Pulse>) -> Result<Json<Snapshot>, Code> {
    if p.device_id.is_empty()
        || p.device_id.len() > 96
        || p.name.trim().is_empty()
        || p.name.len() > 128
        || !p
            .device_id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
        || p.name.chars().any(|c| c.is_control())
    {
        return Err(Code::BAD_REQUEST);
    }
    s.apply(|b| {
        if b.devices.len() >= MAX_DEVICES && !b.devices.contains_key(&p.device_id) {
            return Err(Code::CONFLICT);
        }
        b.pulse(p);
        Ok(())
    })
    .await
}

async fn state(State(s): State<Shared>) -> Result<Json<Snapshot>, Code> {
    s.apply(|_| Ok(())).await
}

fn api(s: &Shared) -> Router<Shared> {
    Router::new()
        .route("/api/state", get(state))
        .route("/api/limit", post(limit))
        .route("/api/pause", post(pause))
        .route("/api/pulse", post(pulse))
        .route_layer(middleware::from_fn_with_state(s.clone(), authorized))
        .layer(DefaultBodyLimit::max(4096))
}

// Only expose this listener through a trusted HTTPS proxy. It deliberately
// lacks the dashboard's local credential bootstrap and USB pairing routes.
pub fn proxy(s: Shared) -> Router {
    api(&s).with_state(s)
}

pub fn usb(s: Shared) -> Router {
    api(&s).route("/api/usb", get(claim_usb)).with_state(s)
}

pub fn desktop(s: Shared) -> Router {
    let arm = Router::new()
        .route("/api/pair", post(arm_usb))
        .route_layer(middleware::from_fn_with_state(s.clone(), authorized));
    api(&s)
        .merge(arm)
        .route("/api/bootstrap", get(bootstrap))
        .route(
            "/",
            get(|| async { Html(include_str!("../ui/index.html")) }),
        )
        .route(
            "/style.css",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/css; charset=utf-8")],
                    include_str!("../ui/style.css"),
                )
            }),
        )
        .route(
            "/app.js",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
                    include_str!("../ui/app.js"),
                )
            }),
        )
        .route(
            "/icon.svg",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "image/svg+xml")],
                    include_str!("../ui/icon.svg"),
                )
            }),
        )
        .layer(middleware::from_fn(local_only))
        .with_state(s)
}
