#![cfg_attr(all(windows, not(test)), windows_subsystem = "windows")]

mod budget;
mod desktop;
mod server;
#[cfg(windows)]
mod site_cover;
#[cfg(windows)]
mod site_media;
mod sites;
#[cfg(target_os = "macos")]
mod sites_macos;
#[cfg(windows)]
mod sites_windows;
#[cfg(windows)]
mod windows_tray;

use std::{env, io, path::PathBuf};
use tokio::net::TcpListener;

const DASHBOARD: &str = "http://127.0.0.1:38765/";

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
    #[cfg(windows)]
    if headless {
        windows_tray::attach_console();
    }
    let background = cfg!(windows) && env::args().any(|s| s == "--background");
    let result = run(headless, background).await;
    #[cfg(windows)]
    if !headless && let Err(error) = &result {
        windows_tray::report_error(error);
    }
    result
}

async fn run(headless: bool, background: bool) -> io::Result<()> {
    let listener = match TcpListener::bind("127.0.0.1:38765").await {
        Err(e) if e.kind() == io::ErrorKind::AddrInUse && !headless => {
            return if background {
                Ok(())
            } else {
                open::that(DASHBOARD)
            };
        }
        l => l?,
    };
    let shared = server::Server::load(data_dir()?)?;
    let upstream = TcpListener::bind("127.0.0.1:38766").await?;
    let usb = TcpListener::bind("127.0.0.1:38767").await?;
    #[cfg(windows)]
    let tray = (!headless).then(windows_tray::start).transpose()?;
    if headless || !cfg!(windows) {
        println!(
            "Touch Grass! is running at {DASHBOARD}\nKeep this window open. Press Ctrl+C to stop."
        );
    }
    if !headless && !background {
        let _ = open::that_detached(DASHBOARD);
    }
    let shutdown = async {
        #[cfg(windows)]
        if let Some(tray) = tray {
            return tray.wait().await;
        }
        tokio::signal::ctrl_c().await
    };
    tokio::select! {
        _ = server::watch_apps(shared.clone()) => Ok(()),
        result = axum::serve(listener, server::desktop(shared.clone())) => result,
        result = axum::serve(usb, server::usb(shared.clone())) => result,
        result = axum::serve(upstream, server::proxy(shared)) => result,
        result = shutdown => result,
    }
}
