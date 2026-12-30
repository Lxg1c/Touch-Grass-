//! Native website protection. A URL is used for one observation and never
//! crosses the API, persists to disk, or becomes a device label.
use crate::budget::{Rules, Snapshot};
use std::{
    collections::BTreeMap,
    time::{Duration, Instant},
};

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Site {
    Youtube,
    Shorts,
    Instagram,
    Reels,
    Tiktok,
}

impl Site {
    fn service(self) -> &'static str {
        match self {
            Self::Youtube | Self::Shorts => "youtube",
            Self::Instagram | Self::Reels => "instagram",
            Self::Tiktok => "tiktok",
        }
    }

    pub fn blocked(self, state: &Snapshot) -> bool {
        state
            .app_timers
            .get(self.service())
            .map_or(state.blocked, |timer| timer.blocked)
    }

    pub fn forced(self, r: &Rules) -> bool {
        match self {
            Self::Youtube => r.youtube == "always",
            Self::Shorts => r.youtube == "always" || r.block_shorts,
            Self::Instagram => r.instagram == "always",
            Self::Reels => r.instagram == "always" || r.block_reels,
            Self::Tiktok => r.tiktok == "always",
        }
    }

    pub fn applies(self, r: &Rules) -> bool {
        self.forced(r)
            || match self {
                Self::Youtube => r.youtube == "all",
                Self::Shorts => matches!(r.youtube.as_str(), "all" | "shorts"),
                Self::Instagram => r.instagram == "all",
                Self::Reels => matches!(r.instagram.as_str(), "all" | "reels"),
                Self::Tiktok => r.tiktok == "all",
            }
    }
}

pub(crate) fn classify(url: &str) -> Option<Site> {
    let uri = url.parse::<axum::http::Uri>().ok()?;
    if !matches!(uri.scheme_str(), Some("https" | "http"))
        || uri.authority()?.as_str().contains('@')
    {
        return None;
    }
    let host = uri.host()?.trim_end_matches('.').to_ascii_lowercase();
    let domain =
        |name: &str| host == name || host.strip_suffix(name).is_some_and(|s| s.ends_with('.'));
    let mut segments = uri.path().trim_start_matches('/').split('/');
    let first = segments.next()?;
    if domain("youtube.com") || domain("youtu.be") || domain("youtube-nocookie.com") {
        return Some(if first.eq_ignore_ascii_case("shorts") {
            Site::Shorts
        } else {
            Site::Youtube
        });
    }
    if domain("instagram.com") {
        let reels = |x: &str| x.eq_ignore_ascii_case("reel") || x.eq_ignore_ascii_case("reels");
        return Some(if reels(first) || segments.next().is_some_and(reels) {
            Site::Reels
        } else {
            Site::Instagram
        });
    }
    domain("tiktok.com").then_some(Site::Tiktok)
}

// Renewed only by an authenticated extension on the loopback dashboard port.
// This is memory-only so closing the browser or unlinking resumes native checks.
#[derive(Clone, Default)]
pub struct Extensions(BTreeMap<String, Instant>);
impl Extensions {
    pub fn renew(&mut self, browser: &str) {
        if matches!(
            browser,
            "chrome" | "edge" | "brave" | "vivaldi" | "opera" | "chromium" | "yandex" | "firefox"
        ) {
            self.0
                .insert(browser.into(), Instant::now() + Duration::from_secs(5));
        }
    }
    #[cfg(any(windows, target_os = "macos", test))]
    pub fn covers(&self, browser: &str) -> bool {
        self.0.get(browser).is_some_and(|end| *end > Instant::now())
    }
}

pub fn available() -> bool {
    #[cfg(target_os = "macos")]
    return crate::sites_macos::available();
    #[cfg(not(target_os = "macos"))]
    cfg!(windows)
}

#[derive(Default)]
pub struct Monitor {
    #[cfg(windows)]
    cover: crate::site_cover::Cover,
    #[cfg(windows)]
    media: crate::site_media::Media,
    #[cfg(windows)]
    covered: bool,
}

// A permanently restricted page and an unrelated timed player may coexist.
// Retain both decisions instead of letting one override the entire browser.
#[derive(Default)]
pub(crate) struct Activity {
    timed: bool,
    separate: Vec<String>,
    forced: bool,
}

impl Activity {
    pub(crate) fn observe(&mut self, site: Site, r: &Rules) {
        if site.forced(r) {
            self.forced = true;
        } else if site.applies(r) {
            if r.app_limits.contains_key(site.service()) {
                if !self.separate.iter().any(|key| key == site.service()) {
                    self.separate.push(site.service().into());
                }
            } else {
                self.timed = true;
            }
        }
    }

    fn sample(mut self, site: Option<Site>, r: &Rules) -> Sample {
        if let Some(site) = site {
            self.observe(site, r);
        }
        Sample {
            active: self.timed && !r.always,
            active_apps: self.separate,
            site,
            force_page: site.is_some_and(|s| s.forced(r)),
            enforce: self.forced || (self.timed && r.always),
            ..Default::default()
        }
    }
}

#[derive(Default)]
pub struct Sample {
    pub active: bool,
    pub active_apps: Vec<String>,
    site: Option<Site>,
    force_page: bool,
    enforce: bool,
    #[cfg(windows)]
    document: Option<crate::sites_windows::Document>,
    #[cfg(windows)]
    timed_document: bool,
    #[cfg(windows)]
    permanent_cards: bool,
    #[cfg(target_os = "macos")]
    url: Option<String>,
}

impl Sample {
    /// Also true when a previously visible panel needs to be removed.
    pub fn needs_enforcement(&self) -> bool {
        self.enforce
    }

    fn block_page(&self, budget_blocked: bool) -> bool {
        self.force_page || budget_blocked
    }
}

impl Monitor {
    pub fn refresh_ms(&self) -> u64 {
        #[cfg(windows)]
        if self.covered {
            return 180;
        }
        550
    }

    #[cfg(windows)]
    pub fn sample(&mut self, r: &Rules, extensions: &Extensions) -> Sample {
        let doc = crate::sites_windows::foreground_document(r, extensions)
            .and_then(|doc| Some((classify(&doc.url)?, doc)));
        let watched = doc.as_ref().filter(|(site, _)| site.applies(r));
        let playing = self.media.scan(watched, r, extensions);
        let mut sample = playing.sample(watched.map(|(site, _)| *site), r);
        sample.timed_document = watched.is_some();
        if let Some((site, d)) = &doc {
            // A timed section can be embedded in an unrestricted page.
            sample.site = Some(*site);
            sample.permanent_cards = match site {
                Site::Youtube => r.block_shorts,
                Site::Instagram => r.block_reels,
                _ => false,
            };
            sample.enforce |= !d.cards.is_empty();
        }
        sample.document = doc.map(|(_, d)| d);
        sample.enforce |= self.covered;
        sample
    }
    #[cfg(target_os = "macos")]
    pub fn sample(&mut self, r: &Rules, extensions: &Extensions) -> Sample {
        let url = crate::sites_macos::foreground_url(extensions);
        let site = url.as_deref().and_then(classify).filter(|s| s.applies(r));
        let mut sample = Activity::default().sample(site, r);
        sample.url = url.filter(|_| site.is_some());
        sample
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    pub fn sample(&mut self, _: &Rules, _: &Extensions) -> Sample {
        Sample::default()
    }

    pub fn enforce(&mut self, sample: Sample, state: Option<&Snapshot>) {
        let blocked = sample
            .site
            .is_some_and(|site| state.is_some_and(|s| site.blocked(s)));
        #[cfg(windows)]
        {
            self.covered = true;
            match sample.document.as_ref() {
                Some(doc) if sample.timed_document && sample.block_page(blocked) => {
                    self.cover.update(Some(doc))
                }
                Some(doc) if !doc.cards.is_empty() && (sample.permanent_cards || blocked) => {
                    self.cover.update_cards(doc, &doc.cards)
                }
                _ => {
                    self.covered = false;
                    self.cover.update(None);
                }
            }
            self.media.pause(state);
        }
        #[cfg(target_os = "macos")]
        if let Some(url) = sample.url.as_ref().filter(|_| sample.block_page(blocked)) {
            crate::sites_macos::hide_if_current(url);
        }
        #[cfg(not(any(windows, target_os = "macos")))]
        let _ = (sample, blocked);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn exact_domains_and_path_segments() {
        for u in [
            "http://m.youtube.com/shorts/x?next=",
            "https://youtube.com/shorts",
        ] {
            assert_eq!(classify(u), Some(Site::Shorts));
        }
        for u in [
            "https://www.instagram.com/reel/123",
            "https://Instagram.com/nick/reels/",
        ] {
            assert_eq!(classify(u), Some(Site::Reels));
        }
        for u in [
            "https://youtube.com.example.org",
            "https://notyoutube.com",
            "https://tiktok.com@other.test/",
            "https://example.com/?q=https://instagram.com",
            "file:///youtube.com",
            "https://www.instagram.com@youtube.com",
        ] {
            assert_eq!(classify(u), None, "{u}");
        }
        assert_eq!(classify("https://www.tiktok.com/video"), Some(Site::Tiktok));
        assert_eq!(
            classify("https://www.youtube.com/watch?v=shorts"),
            Some(Site::Youtube)
        );
        assert_eq!(
            classify("https://www.instagram.com/direct/inbox/"),
            Some(Site::Instagram)
        );
    }
    #[test]
    fn concurrent_streams_share_only_the_selected_service_timer() {
        let mut r = Rules::default();
        r.app_limits.insert("youtube".into(), 300);
        let mut playing = Activity::default();
        playing.observe(Site::Youtube, &r);
        playing.observe(Site::Shorts, &r);
        let sample = playing.sample(Some(Site::Instagram), &r);
        assert!(sample.active);
        assert_eq!(sample.active_apps, ["youtube"]);
        let sample = Activity::default().sample(Some(Site::Youtube), &r);
        assert!(!sample.active);
        assert_eq!(sample.active_apps, ["youtube"]);
    }

    #[test]
    fn selected_sections_only() {
        let r = Rules {
            youtube: "shorts".into(),
            instagram: "reels".into(),
            tiktok: "off".into(),
            ..Rules::default()
        };
        assert!(Site::Shorts.applies(&r) && Site::Reels.applies(&r));
        assert!(
            !Site::Youtube.applies(&r) && !Site::Instagram.applies(&r) && !Site::Tiktok.applies(&r)
        );
    }

    #[test]
    fn dedicated_blocks_work_with_base_off_and_during_breaks() {
        let r = Rules {
            youtube: "off".into(),
            instagram: "off".into(),
            block_shorts: true,
            block_reels: true,
            ..Rules::default()
        };
        for site in [Site::Shorts, Site::Reels] {
            assert!(site.applies(&r));
            let sample = Activity::default().sample(Some(site), &r);
            assert!(!sample.active);
            assert!(sample.needs_enforcement() && sample.block_page(false));
        }
        for site in [Site::Youtube, Site::Instagram] {
            assert!(!site.applies(&r));
            let sample = Activity::default().sample(Some(site), &r);
            assert!(!sample.active && !sample.needs_enforcement());
        }
    }

    #[test]
    fn permanent_page_does_not_change_background_player_policy() {
        let r = Rules {
            youtube: "all".into(),
            instagram: "all".into(),
            block_shorts: true,
            ..Rules::default()
        };
        let mut playing = Activity::default();
        playing.observe(Site::Youtube, &r);
        let sample = playing.sample(Some(Site::Shorts), &r);
        assert!(sample.active && sample.needs_enforcement() && sample.block_page(false));
        assert!(!Site::Youtube.forced(&r));
        assert!(!Site::Reels.forced(&r));

        let mut playing = Activity::default();
        playing.observe(Site::Shorts, &r);
        let sample = playing.sample(Some(Site::Youtube), &r);
        assert!(sample.active && sample.needs_enforcement());
        assert!(!sample.block_page(false));
        assert!(sample.block_page(true));

        let mut playing = Activity::default();
        playing.observe(Site::Shorts, &r);
        let sample = playing.sample(None, &r);
        assert!(!sample.active && sample.needs_enforcement() && !sample.block_page(false));
    }

    #[test]
    fn global_always_mode_still_allows_a_break_for_regular_pages() {
        let r = Rules {
            youtube: "all".into(),
            always: true,
            block_shorts: true,
            ..Rules::default()
        };
        let video = Activity::default().sample(Some(Site::Youtube), &r);
        assert!(!video.active && video.needs_enforcement());
        assert!(video.block_page(true) && !video.block_page(false));
        let short = Activity::default().sample(Some(Site::Shorts), &r);
        assert!(!short.active && short.needs_enforcement() && short.block_page(false));
    }

    #[test]
    fn service_always_includes_its_feeds_without_spending_time_or_affecting_other_services() {
        let r = Rules {
            youtube: "always".into(),
            instagram: "always".into(),
            tiktok: "always".into(),
            ..Rules::default()
        };
        for site in [
            Site::Youtube,
            Site::Shorts,
            Site::Instagram,
            Site::Reels,
            Site::Tiktok,
        ] {
            assert!(site.applies(&r));
            let sample = Activity::default().sample(Some(site), &r);
            assert!(!sample.active && sample.needs_enforcement() && sample.block_page(false));
        }
        let r = Rules {
            youtube: "all".into(),
            ..r
        };
        let mut playing = Activity::default();
        playing.observe(Site::Tiktok, &r);
        let sample = playing.sample(Some(Site::Shorts), &r);
        assert!(sample.active && sample.needs_enforcement() && !sample.block_page(false));
    }

    #[test]
    fn linked_browser_takes_over_then_expires() {
        let mut ext = Extensions::default();
        ext.renew("chrome");
        ext.renew("firefox");
        ext.renew("yandex");
        assert!(ext.covers("firefox") && ext.covers("yandex") && !ext.covers("safari"));
        ext.renew("other");
        assert!(ext.covers("chrome") && !ext.covers("edge") && !ext.covers("other"));
        ext.0.insert("chrome".into(), Instant::now());
        assert!(!ext.covers("chrome"));
    }
}
