mod budget;
mod desktop;
mod server;

use std::{env, io, path::PathBuf};
use tokio::net::TcpListener;

fn data_dir() -> io::Result<PathBuf> {
    if let Some(path) = env::var_os("TEMPO_HOME") {
        return Ok(path.into());
    }
    let (base, folder) = if cfg!(windows) {
        ("LOCALAPPDATA", "Tempo")
    } else if cfg!(target_os = "macos") {
        ("HOME", "Library/Application Support/Tempo")
    } else {
        ("HOME", ".local/share/tempo")
    };
    Ok(
        PathBuf::from(env::var_os(base).ok_or_else(|| io::Error::other("Set TEMPO_HOME"))?)
            .join(folder),
    )
}

#[tokio::main]
async fn main() -> io::Result<()> {
    let headless = env::args().any(|s| s == "--headless");
    let url = "http://127.0.0.1:38765/";
    let listener = match TcpListener::bind("127.0.0.1:38765").await {
        Err(e) if e.kind() == io::ErrorKind::AddrInUse && !headless => {
            return open::that(url);
        }
        l => l?,
    };
    let shared = server::Server::load(data_dir()?)?;
    let upstream = TcpListener::bind("127.0.0.1:38766").await?;
    let usb = TcpListener::bind("127.0.0.1:38767").await?;
    println!("Touch Grass! is running at {url}\nKeep this window open. Press Ctrl+C to stop.");
    if !headless {
        let _ = open::that_detached(url);
    }
    tokio::select! {
        _ = server::watch_apps(shared.clone()) => Ok(()),
        result = axum::serve(listener, server::desktop(shared.clone())) => result,
        result = axum::serve(usb, server::usb(shared.clone())) => result,
        result = axum::serve(upstream, server::proxy(shared)) => result,
        result = tokio::signal::ctrl_c() => result,
    }
}
