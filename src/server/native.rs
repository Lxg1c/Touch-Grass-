//! A desktop window talks directly to the host's handlers. Its UI thread
//! never waits for a budget lock, disk access, or network discovery.
use super::{Code, Json, Shared, State, Value, wifi};
use serde::de::DeserializeOwned;
use std::sync::{OnceLock, mpsc};
use tokio::{runtime::Handle, sync::mpsc as queue};

static HOST: OnceLock<(Handle, Shared)> = OnceLock::new();

/// Run once on the host runtime, before creating any desktop windows.
pub(crate) fn init(server: Shared) {
    assert!(
        HOST.set((Handle::current(), server)).is_ok(),
        "native host already initialized"
    );
}

type Reply = (String, Result<Value, u16>);

pub(crate) struct Client {
    requests: queue::UnboundedSender<(String, Option<Value>)>,
    replies: mpsc::Receiver<Reply>,
}

impl Client {
    pub(crate) fn new() -> Self {
        let (runtime, server) = HOST
            .get()
            .expect("native host must be initialized before the UI");
        Self::connect(runtime, server.clone())
    }

    fn connect(runtime: &Handle, server: Shared) -> Self {
        let (requests, mut pending) = queue::unbounded_channel::<(String, Option<Value>)>();
        let (completed, replies) = mpsc::channel();
        // A single consumer keeps saves, refreshes and errors ordered. When
        // the window closes, finish any queued edits and exit the task.
        runtime.spawn(async move {
            let mut invitation = None;
            while let Some((path, body)) = pending.recv().await {
                let configuring_wifi = path == "/api/wifi" && body.is_some();
                let result = dispatch(&server, &path, body)
                    .await
                    .map_err(|code| code.as_u16());
                // GET status can describe another window's invitation. Only
                // remember the ID returned by this window's own POST.
                if configuring_wifi
                    && let Ok(data) = &result
                    && let Some(id) = data["invite_id"].as_str()
                {
                    invitation = Some(id.to_owned());
                }
                let _ = completed.send((path, result));
            }
            if let Some(id) = invitation {
                server.wifi.lock().await.cancel(Some(&id));
            }
        });
        Self { requests, replies }
    }

    /// None selects GET. Supply an object (even an empty one) for POST.
    pub(crate) fn request(&self, path: &str, body: Option<Value>) {
        let _ = self.requests.send((path.to_owned(), body));
    }

    pub(crate) fn poll(&self) -> Option<Reply> {
        self.replies.try_recv().ok()
    }
}

fn decode<T: DeserializeOwned>(body: Value) -> Result<T, Code> {
    serde_json::from_value(body).map_err(|_| Code::UNPROCESSABLE_ENTITY)
}

// Keep this list narrow. The native window has no need for the bearer key,
// browser handoff, device activity, or a request to open another window.
async fn dispatch(server: &Shared, path: &str, body: Option<Value>) -> Result<Value, Code> {
    let host = State(server.clone());
    let snapshot = match (path, body) {
        ("/api/state", None) => super::state(host).await?,
        ("/api/desktop", None) => return Ok(super::desktop_apps(host).await.0),
        ("/api/desktop", Some(data)) => {
            super::select_desktop_apps(host, Json(decode(data)?)).await?
        }
        ("/api/limit", Some(data)) => super::limit(host, Json(decode(data)?)).await?,
        ("/api/rules", Some(data)) => super::rules(host, Json(data)).await?,
        ("/api/pause", Some(data)) => super::pause(host, Json(decode(data)?)).await?,
        ("/api/pair", Some(_)) => return Ok(super::arm_usb(host).await.0),
        ("/api/wifi", None) => return Ok(wifi::status(host).await?.0),
        ("/api/wifi", Some(data)) => {
            return Ok(wifi::configure_native(host.0, decode(data)?).await?.0);
        }
        ("/api/state" | "/api/limit" | "/api/rules" | "/api/pause" | "/api/pair", _) => {
            return Err(Code::METHOD_NOT_ALLOWED);
        }
        _ => return Err(Code::NOT_FOUND),
    };
    serde_json::to_value(snapshot.0).map_err(|_| Code::INTERNAL_SERVER_ERROR)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::server::Server;
    use serde_json::json;
    use tokio::time::{Duration, timeout};

    async fn receive(client: &Client, expected: &str) -> Result<Value, u16> {
        let (path, result) = timeout(Duration::from_secs(3), async {
            loop {
                if let Some(reply) = client.poll() {
                    return reply;
                }
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("missing native response");
        assert_eq!(path, expected);
        result
    }

    #[tokio::test]
    async fn ui_does_not_wait_for_the_locked_host_and_receives_replies_in_order() {
        let dir = tempfile::tempdir().unwrap();
        let host = Server::load(dir.path().into()).unwrap();
        let guard = host.budget.lock().await;
        let client = Client::connect(&Handle::current(), host.clone());
        client.request(
            "/api/limit",
            Some(json!({"limit_seconds":600,"always":true})),
        );
        client.request("/api/pause", Some(json!({"minutes":1})));
        client.request("/api/pause", Some(json!({"minutes":5})));
        client.request("/api/state", None);
        client.request("/api/pause", Some(json!({"minutes":0})));
        tokio::task::yield_now().await;
        assert!(client.poll().is_none());
        drop(guard);
        assert_eq!(
            receive(&client, "/api/limit").await.unwrap()["blocked"],
            true
        );
        assert_eq!(receive(&client, "/api/pause").await, Err(400));
        assert_eq!(
            receive(&client, "/api/pause").await.unwrap()["blocked"],
            false
        );
        let state = receive(&client, "/api/state").await.unwrap();
        assert_eq!(state["limit_seconds"], 600);
        assert!(state["paused_until"].is_number());
        assert_eq!(
            receive(&client, "/api/pause").await.unwrap()["blocked"],
            true
        );
        assert!(client.poll().is_none());
    }

    #[tokio::test]
    async fn closing_the_window_finishes_edits_already_in_the_queue() {
        let dir = tempfile::tempdir().unwrap();
        let host = Server::load(dir.path().into()).unwrap();
        let guard = host.budget.lock().await;
        let client = Client::connect(&Handle::current(), host.clone());
        client.request("/api/limit", Some(json!({"limit_seconds":120})));
        client.request("/api/limit", Some(json!({"limit_seconds":300})));
        drop(client);
        drop(guard);
        timeout(Duration::from_secs(3), async {
            while host.budget.lock().await.limit_seconds != 300 {
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("last edit not applied");
        let saved = Server::load(dir.path().into()).unwrap();
        assert_eq!(saved.budget.lock().await.limit_seconds, 300);
    }

    #[tokio::test]
    async fn desktop_and_shared_rules_update_the_same_host_without_leaking_private_fields() {
        let dir = tempfile::tempdir().unwrap();
        let host = Server::load(dir.path().into()).unwrap();
        let client = Client::connect(&Handle::current(), host.clone());
        client.request("/api/desktop", Some(json!({"apps":[],"sites":true})));
        client.request("/api/desktop", None);
        let rules = json!({"youtube":"all","instagram":"reels","tiktok":"off","apps":[],"app_limits":{"youtube":600}});
        client.request("/api/rules", Some(rules.clone()));
        let saved = receive(&client, "/api/desktop").await.unwrap();
        assert!(saved.get("sites").is_none());
        assert_eq!(
            receive(&client, "/api/desktop").await.unwrap()["sites"],
            true
        );
        let snapshot = receive(&client, "/api/rules").await.unwrap();
        assert_eq!(snapshot["rules"], rules);
        assert_eq!(snapshot["app_timers"]["youtube"]["remaining_seconds"], 600);
        let state = super::super::state(State(host)).await.unwrap();
        assert_eq!(state.rules.app_limits["youtube"], 600);
        assert!(snapshot.get("token").is_none());
    }

    #[tokio::test]
    async fn pairing_and_input_validation_use_the_existing_handlers() {
        let dir = tempfile::tempdir().unwrap();
        let host = Server::load(dir.path().into()).unwrap();
        let client = Client::connect(&Handle::current(), host.clone());
        client.request("/api/bootstrap", None);
        client.request("/api/pair", None);
        client.request("/api/limit", Some(json!({"limit_seconds":"bad"})));
        client.request("/api/wifi", Some(json!({"address":"127.0.0.1"})));
        client.request("/api/wifi", Some(json!({"cancel":true})));
        client.request("/api/pair", Some(json!({})));
        assert_eq!(receive(&client, "/api/bootstrap").await, Err(404));
        assert_eq!(receive(&client, "/api/pair").await, Err(405));
        assert_eq!(receive(&client, "/api/limit").await, Err(422));
        assert_eq!(receive(&client, "/api/wifi").await, Err(400));
        assert_eq!(
            receive(&client, "/api/wifi").await.unwrap(),
            json!({"ok":true})
        );
        assert_eq!(receive(&client, "/api/pair").await.unwrap()["seconds"], 90);
        assert!(host.pairing.lock().await.is_some());
        assert!(!dir.path().join("wifi.json").exists());
    }
}
