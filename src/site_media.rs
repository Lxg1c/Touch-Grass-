//! Match a browser media session only after seeing the corresponding limited
//! document in front. Keep a process-local fingerprint, never a title or URL.
use crate::{
    budget::{Rules, Snapshot},
    sites::{Activity, Extensions, Site},
    sites_windows::Document,
};
use std::hash::{BuildHasher, RandomState};
use windows::{
    Media::Control::{
        GlobalSystemMediaTransportControlsSession as Session,
        GlobalSystemMediaTransportControlsSessionManager as Manager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    },
    Win32::{
        Foundation::HWND,
        System::WinRT::{RO_INIT_MULTITHREADED, RoInitialize, RoUninitialize},
        UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowTextW},
    },
};

struct Apartment;
impl Apartment {
    fn start() -> Option<Self> {
        // SAFETY: Each successful initialization is balanced on this worker.
        unsafe { RoInitialize(RO_INIT_MULTITHREADED).ok()? };
        Some(Self)
    }
}
impl Drop for Apartment {
    fn drop(&mut self) {
        unsafe { RoUninitialize() }
    }
}

#[derive(Default)]
pub struct Media {
    hashes: RandomState,
    known: Vec<(&'static str, Site, u64)>,
    matched: Vec<(Session, u64, Site, bool)>,
}

fn source(id: &str) -> Option<&'static str> {
    match id.to_ascii_lowercase().split(['.', '!']).next()? {
        "chrome" | "chromium" => Some("chrome"),
        "msedge" | "microsoftedge" => Some("edge"),
        "brave" => Some("brave"),
        "opera" => Some("opera"),
        "vivaldi" => Some("vivaldi"),
        "firefox" | "waterfox" | "librewolf" | "floorp" | "zen" => Some("firefox"),
        "yandexbrowser" | "yandex" => Some("yandex"),
        _ => None,
    }
}

fn matches_title(page: &str, media: &str) -> bool {
    let title = media.trim();
    if title.is_empty() {
        return false;
    }
    let page = page.trim();
    let page = page
        .strip_prefix('(')
        .and_then(|s| s.split_once(") "))
        .filter(|(n, _)| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
        .map(|(_, s)| s)
        .unwrap_or(page);
    let Some(rest) = page.strip_prefix(title) else {
        return false;
    };
    rest.is_empty()
        || rest.starts_with(" - YouTube")
        || rest.starts_with(" - Google Chrome")
        || rest.starts_with(" - Microsoft")
        || rest.starts_with(" | TikTok")
        || rest.starts_with(" • Instagram")
        || rest.starts_with(" - Chromium")
}

fn playing(s: &Session) -> bool {
    s.GetPlaybackInfo()
        .and_then(|info| info.PlaybackStatus())
        .is_ok_and(|v| v == Status::Playing)
}

fn title(s: &Session) -> Option<String> {
    let value = s
        .TryGetMediaPropertiesAsync()
        .ok()?
        .join()
        .ok()?
        .Title()
        .ok()?
        .to_string();
    (!value.trim().is_empty()).then_some(value)
}

fn current_title(doc: &Document) -> Option<String> {
    let hwnd = HWND(doc.window as _);
    let mut buffer = [0; 1536];
    // SAFETY: use only the foreground window of an already matched service.
    unsafe {
        if GetForegroundWindow() != hwnd {
            return None;
        }
        let n = GetWindowTextW(hwnd, &mut buffer);
        if n <= 0 || GetForegroundWindow() != hwnd {
            return None;
        }
        String::from_utf16(&buffer[..n as usize]).ok()
    }
}

impl Media {
    pub fn scan(
        &mut self,
        doc: Option<&(Site, Document)>,
        r: &Rules,
        ext: &Extensions,
    ) -> Activity {
        let mut activity = Activity::default();
        self.matched.clear();
        self.known
            .retain(|(browser, site, _)| site.applies(r) && !ext.covers(browser));
        if doc.is_none() && self.known.is_empty() {
            return activity;
        }
        let Some(_apt) = Apartment::start() else {
            return activity;
        };
        let Ok(sessions) = Manager::RequestAsync()
            .and_then(|op| op.join())
            .and_then(|m| m.GetSessions())
        else {
            return activity;
        };
        let mut next = Vec::new();
        for session in sessions {
            let Some(browser) = session
                .SourceAppUserModelId()
                .ok()
                .and_then(|id| source(&id.to_string()))
            else {
                continue;
            };
            if ext.covers(browser)
                || !(doc.is_some_and(|(_, d)| d.browser == browser)
                    || self.known.iter().any(|(b, _, _)| *b == browser))
            {
                continue;
            }
            let Some(media) = title(&session) else {
                continue;
            };
            let id = self.hashes.hash_one(&media);
            let fresh = doc.filter(|(_, d)| {
                d.browser == browser && current_title(d).is_some_and(|t| matches_title(&t, &media))
            });
            let site = fresh.map(|(site, _)| *site).or_else(|| {
                self.known
                    .iter()
                    .find(|(b, _, k)| *b == browser && *k == id)
                    .map(|(_, site, _)| *site)
            });
            if let Some(site) = site {
                next.push((browser, site, id));
                if playing(&session) {
                    activity.observe(site, r);
                    self.matched.push((session, id, site, site.forced(r)));
                }
            }
        }
        self.known = next;
        activity
    }

    pub fn pause(&mut self, state: Option<&Snapshot>) {
        if self.matched.is_empty() {
            return;
        }
        let Some(_apt) = Apartment::start() else {
            return;
        };
        for (session, key, site, forced) in self.matched.drain(..) {
            if !forced && !state.is_some_and(|s| site.blocked(s)) {
                continue;
            }
            if playing(&session) && title(&session).is_some_and(|t| self.hashes.hash_one(&t) == key)
            {
                let _ = session.TryPauseAsync().and_then(|op| op.join());
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn unrelated_players_are_ignored() {
        assert_eq!(source("Chrome"), Some("chrome"));
        assert_eq!(source("MusicPlayer.Chrome"), None);
        assert!(matches_title(
            "(8) A café - YouTube - Google Chrome",
            "A café"
        ));
        assert!(!matches_title("A café - YouTube - Google Chrome", "A"));
        assert!(!matches_title("Video - YouTube", ""));
        assert!(!matches_title("A - YouTube", "B"));
    }
}
