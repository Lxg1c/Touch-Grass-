use crate::budget::{
    Budget, MAX_DEVICES, PAUSE_INDEFINITELY, Pulse, Rules, Snapshot, SyncRequest, SyncSnapshot,
};
use crate::{desktop, sites};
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
    collections::BTreeMap,
    fs,
    io::{self, Write},
    path::PathBuf,
    sync::Arc,
    time::{Duration, Instant},
};
use subtle::ConstantTimeEq;
use tokio::sync::Mutex;

pub(crate) mod native;
pub(crate) mod wifi;

type Shared = Arc<Server>;

pub struct Server {
    token: String,
    path: PathBuf,
    budget: Mutex<Budget>,
    pairing: Mutex<Option<Instant>>,
    wifi: Mutex<wifi::Wifi>,
    extensions: Mutex<sites::Extensions>,
}

fn random_hex<const N: usize>() -> io::Result<String> {
    let mut random = [0u8; N];
    getrandom::fill(&mut random).map_err(|e| io::Error::other(e.to_string()))?;
    Ok(random.iter().map(|b| format!("{b:02x}")).collect())
}

pub(crate) fn persist(path: &std::path::Path, data: &impl Serialize) -> io::Result<()> {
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
            let value = random_hex::<24>()?;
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
            wifi: Mutex::new(wifi::Wifi::load(dir.join("wifi.json"))),
            extensions: Mutex::new(sites::Extensions::default()),
        }))
    }

    async fn apply(
        &self,
        edit: impl FnOnce(&mut Budget) -> Result<(), Code>,
    ) -> Result<Json<Snapshot>, Code> {
        self.transaction(|updated| {
            edit(updated)?;
            Ok(updated.snapshot())
        })
        .await
    }

    async fn transaction<T>(
        &self,
        edit: impl FnOnce(&mut Budget) -> Result<T, Code>,
    ) -> Result<Json<T>, Code> {
        let mut current = self.budget.lock().await;
        let mut updated = current.clone();
        updated.advance(Local::now());
        let response = edit(&mut updated)?;
        // Don't rewrite the file on idle dashboard polls.
        if serde_json::to_vec(&updated).unwrap() != serde_json::to_vec(&*current).unwrap() {
            persist(&self.path, &updated).map_err(|error| {
                eprintln!("Cannot persist usage: {error}");
                Code::INTERNAL_SERVER_ERROR
            })?;
        }
        *current = updated;
        Ok(Json(response))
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
    if req.extensions().get::<DesktopRequest>().is_some()
        && matches!(req.uri().path(), "/api/pulse" | "/api/state")
        && let Some(browser) = req
            .headers()
            .get("x-touch-grass-browser")
            .and_then(|v| v.to_str().ok())
    {
        s.extensions.lock().await.renew(browser);
    }
    next.run(req).await
}

#[derive(Clone)]
struct DesktopRequest;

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
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'".parse().unwrap());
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

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct WindowRequest {
    limits: bool,
}

async fn window(Json(req): Json<WindowRequest>) -> Result<Json<Value>, Code> {
    if !crate::open_window(req.limits) {
        return Err(Code::SERVICE_UNAVAILABLE);
    }
    Ok(Json(json!({"ok":true})))
}

#[cfg(target_os = "macos")]
async fn reopen(h: HeaderMap) -> Code {
    if h.get("x-tempo-dashboard").is_none_or(|v| v != "1")
        || h.contains_key(header::ORIGIN)
        || h.contains_key("sec-fetch-site")
    {
        Code::FORBIDDEN
    } else if crate::open_window(false) {
        Code::NO_CONTENT
    } else {
        Code::SERVICE_UNAVAILABLE
    }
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
    if !matches!(p.minutes, PAUSE_INDEFINITELY | 0 | 5 | 15 | 30) {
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
    always: Option<bool>,
}
async fn limit(State(s): State<Shared>, Json(p): Json<Limit>) -> Result<Json<Snapshot>, Code> {
    if !(1..=86400).contains(&p.limit_seconds) {
        return Err(Code::BAD_REQUEST);
    }
    s.apply(|b| {
        b.limit_seconds = p.limit_seconds;
        if let Some(always) = p.always {
            b.rules.always = always;
        }
        Ok(())
    })
    .await
}

async fn pulse(State(s): State<Shared>, Json(p): Json<Pulse>) -> Result<Json<Snapshot>, Code> {
    if !p.valid_client() {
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

async fn sync(
    State(s): State<Shared>,
    Json(p): Json<SyncRequest>,
) -> Result<Json<SyncSnapshot>, Code> {
    s.transaction(|b| {
        if b.devices.len() >= MAX_DEVICES && !b.devices.contains_key(&p.pulse.device_id) {
            return Err(Code::CONFLICT);
        }
        b.sync(p).ok_or(Code::BAD_REQUEST)
    })
    .await
}

async fn rules(
    State(s): State<Shared>,
    Json(payload): Json<Value>,
) -> Result<Json<Snapshot>, Code> {
    let mut input: Rules =
        serde_json::from_value(payload.clone()).map_err(|_| Code::BAD_REQUEST)?;
    if !input.valid() {
        return Err(Code::BAD_REQUEST);
    }
    input.apps.sort();
    input.apps.dedup();
    input.blocked_apps.sort();
    input.blocked_apps.dedup();
    s.apply(|b| {
        // Only /limit changes the policy. Saving app selection from an older
        // phone or a stale dashboard must not disable a permanent block.
        input.always = b.rules.always;
        // Clients predating the two section switches send neither field.
        if payload.get("block_shorts").is_none() {
            input.block_shorts = b.rules.block_shorts;
        }
        if payload.get("block_reels").is_none() {
            input.block_reels = b.rules.block_reels;
        }
        if payload.get("blocked_apps").is_none() {
            input.blocked_apps.clone_from(&b.rules.blocked_apps);
            input.apps.retain(|name| !input.blocked_apps.contains(name));
            if !input.valid() {
                return Err(Code::BAD_REQUEST);
            }
        }
        // A legacy editor can still change modes. Keep independent clocks
        // wherever the corresponding service still consumes time.
        if payload.get("app_limits").is_none() {
            for (key, &seconds) in &b.rules.app_limits {
                if input.can_time(key) {
                    input.app_limits.insert(key.clone(), seconds);
                }
            }
        }
        if !input.valid() {
            return Err(Code::BAD_REQUEST);
        }
        b.rules = input;
        Ok(())
    })
    .await
}

async fn desktop_apps(State(s): State<Shared>) -> Json<Value> {
    let available = sites::available();
    let b = s.budget.lock().await;
    Json(
        json!({"os": std::env::consts::OS,"apps":b.desktop_apps,"blocked_apps":b.blocked_desktop_apps,
            "app_limits":b.desktop_limits,"app_timers":b.desktop_timers(),"sites":b.native_sites,"available":available}),
    )
}

#[derive(Deserialize)]
struct DesktopApps {
    apps: Vec<String>,
    blocked_apps: Option<Vec<String>>,
    app_limits: Option<BTreeMap<String, i64>>,
    sites: Option<bool>,
}

async fn select_desktop_apps(
    State(s): State<Shared>,
    Json(mut input): Json<DesktopApps>,
) -> Result<Json<Snapshot>, Code> {
    if input.apps.len() + input.blocked_apps.as_ref().map_or(0, Vec::len) > 64 {
        return Err(Code::BAD_REQUEST);
    }
    for group in std::iter::once(&mut input.apps).chain(input.blocked_apps.iter_mut()) {
        for name in &mut *group {
            *name = name.trim().to_lowercase();
            if !desktop::valid_app(name) {
                return Err(Code::BAD_REQUEST);
            }
        }
        group.sort();
        group.dedup();
    }
    s.apply(|b| {
        if let Some(permanent) = input.blocked_apps {
            if input.apps.iter().any(|name| permanent.contains(name)) {
                return Err(Code::BAD_REQUEST);
            }
            b.blocked_desktop_apps = permanent;
        } else {
            input
                .apps
                .retain(|name| !b.blocked_desktop_apps.contains(name));
            if input.apps.len() + b.blocked_desktop_apps.len() > 64 {
                return Err(Code::BAD_REQUEST);
            }
        }
        if let Some(limits) = input.app_limits {
            if limits
                .iter()
                .any(|(key, limit)| !input.apps.contains(key) || !(60..=86400).contains(limit))
            {
                return Err(Code::BAD_REQUEST);
            }
            b.desktop_limits = limits;
        } else {
            b.desktop_limits.retain(|name, _| input.apps.contains(name));
        }
        b.desktop_apps = input.apps;
        if let Some(value) = input.sites {
            b.native_sites = value;
        }
        Ok(())
    })
    .await
}

// Local, explicit selections only. Never report the name of the foreground
// process. Read OS state off the HTTP executor and bill a single stream.
pub async fn watch_apps(s: Shared) {
    let mut previous = false;
    let mut monitor: Option<sites::Monitor> = None;
    loop {
        let delay = monitor.as_ref().map_or(550, sites::Monitor::refresh_ms);
        tokio::time::sleep(Duration::from_millis(delay)).await;
        let (selected, permanent, rules, enabled) = {
            let b = s.budget.lock().await;
            (
                b.desktop_apps.clone(),
                b.blocked_desktop_apps.clone(),
                b.rules.clone(),
                b.native_sites,
            )
        };
        let native = enabled
            && (rules.block_shorts
                || rules.block_reels
                || rules.youtube != "off"
                || rules.instagram != "off"
                || rules.tiktok != "off");
        if !native {
            monitor = None;
        }
        if !native && selected.is_empty() && permanent.is_empty() && !previous {
            continue;
        }
        let ext = s.extensions.lock().await.clone();
        let probe_rules = rules.clone();
        let running = monitor.take();
        let Ok((next, target, sample)) = tokio::task::spawn_blocking(move || {
            let target = if selected.is_empty() && permanent.is_empty() {
                None
            } else {
                desktop::foreground()
                    .filter(|name| {
                        (selected.contains(name) || permanent.contains(name))
                            && desktop::valid_app(name)
                    })
                    .map(|name| (permanent.contains(&name), name))
            };
            let mut next = native.then(|| running.unwrap_or_default());
            let sample = next
                .as_mut()
                .map(|m| m.sample(&probe_rules, &ext))
                .unwrap_or_default();
            (next, target, sample)
        })
        .await
        else {
            continue;
        };
        monitor = next;
        let desktop = target
            .as_ref()
            .and_then(|(permanent, name)| (!permanent).then_some(name));
        let active = desktop.is_some() || sample.active || !sample.active_apps.is_empty();
        let forced = matches!(target, Some((true, _))) || sample.needs_enforcement();
        if !active && !previous && !forced {
            continue;
        }
        let response = s
            .apply(|b| {
                if active || previous {
                    let mut active_apps = sample.active_apps.clone();
                    let mut shared = sample.active;
                    if let Some(name) = desktop.filter(|name| b.desktop_apps.contains(name)) {
                        if b.desktop_limits.contains_key(name) {
                            active_apps.push(format!("desktop:{name}"));
                        } else {
                            shared = true;
                        }
                    }
                    b.pulse(Pulse {
                        device_id: "desktop-local".into(),
                        name: if cfg!(windows) { "Windows" } else { "macOS" }.into(),
                        active: shared,
                        active_apps,
                    });
                }
                Ok(())
            })
            .await;
        let blocked = response.as_ref().is_ok_and(|snapshot| snapshot.blocked);
        if let Some(mut m) = monitor.take() {
            let still_selected = {
                let b = s.budget.lock().await;
                b.native_sites && b.rules == rules
            };
            monitor = tokio::task::spawn_blocking(move || {
                if still_selected {
                    m.enforce(sample, response.as_deref().ok());
                } else {
                    m.enforce(sites::Sample::default(), None);
                }
                m
            })
            .await
            .ok();
        }
        if let Some((_, name)) = target {
            let hide = {
                let b = s.budget.lock().await;
                let blocked = b
                    .desktop_timers()
                    .get(&name)
                    .map_or(blocked, |timer| timer.blocked);
                b.blocked_desktop_apps.contains(&name)
                    || (blocked && b.desktop_apps.contains(&name))
            };
            if hide {
                let _ = tokio::task::spawn_blocking(move || desktop::hide_current(&name)).await;
            }
        }
        previous = active;
    }
}

async fn state(State(s): State<Shared>) -> Result<Json<Snapshot>, Code> {
    s.apply(|_| Ok(())).await
}

fn api(s: &Shared) -> Router<Shared> {
    Router::new()
        .route("/api/state", get(state))
        .route("/api/limit", post(limit))
        .route("/api/pause", post(pause))
        .route(
            "/api/rules",
            post(rules).layer(DefaultBodyLimit::max(32768)),
        )
        .route("/api/pulse", post(pulse))
        .route(
            "/api/sync",
            post(sync).layer(DefaultBodyLimit::max(96 * 1024)),
        )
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
        .route("/api/window", post(window))
        .route("/api/wifi", get(wifi::status).post(wifi::configure))
        .route("/api/desktop", get(desktop_apps).post(select_desktop_apps))
        .layer(DefaultBodyLimit::max(32768))
        .route_layer(middleware::from_fn_with_state(s.clone(), authorized));
    let dashboard = api(&s).merge(arm);
    #[cfg(target_os = "macos")]
    let dashboard = dashboard.route("/api/reopen", post(reopen));
    dashboard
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
            "/motion.js",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
                    include_str!("../ui/motion.js"),
                )
            }),
        )
        .route(
            "/pairing.js",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
                    include_str!("../ui/pairing.js"),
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
        .layer(axum::Extension(DesktopRequest))
        .layer(middleware::from_fn(local_only))
        .with_state(s)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn manual_pause_api_persists_until_explicit_resume() {
        let dir = tempfile::tempdir().unwrap();
        let host = State(Server::load(dir.path().into()).unwrap());
        host.0.budget.lock().await.rules.always = true;
        let request = |minutes: i64| Json(Minutes { minutes });
        let timed = pause(host.clone(), request(5)).await.unwrap();
        assert!(!timed.paused_indefinitely && timed.paused_until.is_some());
        let manual = pause(host, request(-1)).await.unwrap();
        assert!(manual.paused_indefinitely && !manual.blocked);

        let host = State(Server::load(dir.path().into()).unwrap());
        let invalid = pause(host.clone(), request(-2)).await;
        assert!(matches!(invalid, Err(Code::BAD_REQUEST)));
        let snapshot = serde_json::to_value(state(host.clone()).await.unwrap().0).unwrap();
        assert_eq!(snapshot["paused_indefinitely"], true);
        assert_eq!(snapshot.get("paused_until"), Some(&Value::Null));
        assert_eq!(snapshot["blocked"], false);
        let resumed = serde_json::to_value(pause(host, request(0)).await.unwrap().0).unwrap();
        assert_eq!(resumed["paused_indefinitely"], false);
        assert_eq!(resumed.get("paused_until"), Some(&Value::Null));
        assert_eq!(resumed["blocked"], true);
        let host = State(Server::load(dir.path().into()).unwrap());
        assert!(state(host).await.unwrap().blocked);
    }

    #[tokio::test]
    async fn separate_clocks_survive_legacy_edits_and_ignore_exhausted_shared_time() {
        let dir = tempfile::tempdir().unwrap();
        let server = Server::load(dir.path().into()).unwrap();
        let host = State(server.clone());
        let legacy = json!({"youtube":"all","instagram":"reels","tiktok":"off","apps":[]});
        let mut edit = legacy.clone();
        edit["app_limits"] = json!({"youtube":1800,"instagram":300});
        edit["block_shorts"] = json!(true);
        let _ = rules(host.clone(), Json(edit)).await.unwrap();
        let _ = limit(
            host.clone(),
            Json(Limit {
                limit_seconds: 60,
                always: Some(true),
            }),
        )
        .await
        .unwrap();
        let state = rules(host.clone(), Json(legacy.clone())).await.unwrap();
        assert!(state.blocked && state.rules.block_shorts);
        assert!(!sites::Site::Youtube.blocked(&state));
        assert!(sites::Site::Shorts.forced(&state.rules));
        assert_eq!(state.app_timers["instagram"].remaining_seconds, 300);
        let input = |key: &str| {
            Json(Pulse {
                device_id: "phone".into(),
                name: "Phone".into(),
                active: false,
                active_apps: vec![key.into()],
            })
        };
        assert!(
            pulse(host.clone(), input("desktop:private.exe"))
                .await
                .is_err()
        );
        let _ = pulse(host.clone(), input("youtube")).await.unwrap();
        let snapshot = Server::load(dir.path().into())
            .unwrap()
            .budget
            .lock()
            .await
            .snapshot();
        assert_eq!(snapshot.app_timers["youtube"].limit_seconds, 1800);
        let mut edit = legacy.clone();
        edit["app_limits"] = json!({"tiktok":3600});
        assert!(rules(host.clone(), Json(edit)).await.is_err());
        let mut edit = legacy;
        edit["app_limits"] = json!({});
        assert!(rules(host, Json(edit)).await.unwrap().app_timers.is_empty());
    }
}
