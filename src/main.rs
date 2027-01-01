#![cfg_attr(all(windows, not(test)), windows_subsystem = "windows")]

mod budget;
mod desktop;
#[cfg(any(windows, target_os = "macos"))]
mod native;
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
#[cfg(target_os = "macos")]
mod window_macos;
#[cfg(windows)]
mod windows_tray;
#[cfg(windows)]
mod windows_update;

use std::{env, io, path::PathBuf};
use tokio::net::TcpListener;

const DASHBOARD: &str = "http://127.0.0.1:38765/";

fn open_window(limits: bool) -> bool {
    #[cfg(windows)]
    return windows_tray::reopen(limits);
    #[cfg(target_os = "macos")]
    return window_macos::reopen(limits);
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = limits;
        false
    }
}

// Launch Services handles repeat clicks on the Mac app. A second CLI launch
// can also wake the first copy. Never send a saved key to an unknown listener.
#[cfg(target_os = "macos")]
fn open_existing_mac() -> bool {
    use std::io::{Read, Write};
    use std::net::{Ipv4Addr, SocketAddr, TcpStream};
    let wait = std::time::Duration::from_secs(2);
    let addr = SocketAddr::from((Ipv4Addr::LOCALHOST, 38765));
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, wait) else {
        return false;
    };
    if stream.set_read_timeout(Some(wait)).is_err()
        || stream.set_write_timeout(Some(wait)).is_err()
        || stream.write_all(b"POST /api/reopen HTTP/1.1\r\nHost: 127.0.0.1:38765\r\nX-Tempo-Dashboard: 1\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").is_err()
    {
        return false;
    }
    let mut status = [0; 13];
    stream.read_exact(&mut status).is_ok() && &status == b"HTTP/1.1 204 "
}

fn open_existing() -> io::Result<()> {
    #[cfg(windows)]
    let opened = windows_tray::open_existing();
    #[cfg(target_os = "macos")]
    let opened = open_existing_mac();
    #[cfg(not(any(windows, target_os = "macos")))]
    let opened = false;
    if opened {
        Ok(())
    } else {
        Err(io::Error::new(
            io::ErrorKind::AddrInUse,
            "The Touch Grass! port is busy. Exit any older copy in the notification area and try again.",
        ))
    }
}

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
            return if background { Ok(()) } else { open_existing() };
        }
        l => l?,
    };
    let shared = server::Server::load(data_dir()?)?;
    let upstream = TcpListener::bind("127.0.0.1:38766").await?;
    let usb = TcpListener::bind("127.0.0.1:38767").await?;
    #[cfg(any(windows, target_os = "macos"))]
    if !headless {
        server::native::init(shared.clone());
    }
    #[cfg(windows)]
    let tray = (!headless).then(windows_tray::start).transpose()?;
    #[cfg(windows)]
    if !headless {
        windows_update::start();
    }
    if headless || !cfg!(any(windows, target_os = "macos")) {
        println!(
            "Touch Grass! is running at {DASHBOARD}\nKeep this window open. Press Ctrl+C to stop."
        );
    }
    let host = tokio::spawn(async move {
        tokio::select! {
            _ = server::wifi::watch(shared.clone()) => Ok(()),
            _ = server::watch_apps(shared.clone()) => Ok(()),
            result = axum::serve(listener, server::desktop(shared.clone())) => result,
            result = axum::serve(usb, server::usb(shared.clone())) => result,
            result = axum::serve(upstream, server::proxy(shared)) => result,
        }
    });
    #[cfg(target_os = "macos")]
    if !headless {
        // AppKit runs on the initial thread. The Tokio worker pool serves all
        // three endpoints even when the window is closed or the Dock is idle.
        return window_macos::run();
    }
    #[cfg(windows)]
    if !headless && !background && !open_window(false) {
        return Err(io::Error::other("Could not open the Touch Grass! window."));
    }
    let shutdown = async move {
        #[cfg(windows)]
        if let Some(tray) = tray {
            return tray.wait().await;
        }
        tokio::signal::ctrl_c().await
    };
    tokio::select! {
        result = host => result.map_err(io::Error::other)?,
        result = shutdown => result,
    }
}
