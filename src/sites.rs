//! Native website protection. A URL is used for one observation and never
//! crosses the API, persists to disk, or becomes a device label.
use crate::budget::Rules;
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
    pub fn applies(self, r: &Rules) -> bool {
        match self {
            Self::Youtube => r.youtube == "all",
            Self::Shorts => r.youtube != "off",
            Self::Instagram => r.instagram == "all",
            Self::Reels => r.instagram != "off",
            Self::Tiktok => r.tiktok == "all",
        }
    }
}

fn classify(url: &str) -> Option<Site> {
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
            "chrome" | "edge" | "brave" | "vivaldi" | "opera" | "chromium"
        ) {
            self.0
                .insert(browser.into(), Instant::now() + Duration::from_secs(5));
        }
    }
    #[cfg(any(windows, test))]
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
}

#[derive(Default)]
pub struct Sample {
    pub active: bool,
    #[cfg(windows)]
    document: Option<crate::sites_windows::Document>,
    #[cfg(target_os = "macos")]
    url: Option<String>,
}

impl Monitor {
    #[cfg(windows)]
    pub fn sample(&mut self, r: &Rules, extensions: &Extensions) -> Sample {
        let doc = crate::sites_windows::foreground_document()
            .filter(|doc| !extensions.covers(doc.browser))
            .and_then(|doc| Some((classify(&doc.url)?, doc)))
            .filter(|(site, _)| site.applies(r));
        let playing = self.media.scan(doc.as_ref(), r, extensions);
        let document = doc.map(|(_, d)| d);
        Sample {
            active: document.is_some() || playing,
            document,
        }
    }
    #[cfg(target_os = "macos")]
    pub fn sample(&mut self, r: &Rules, extensions: &Extensions) -> Sample {
        let url = crate::sites_macos::foreground_url()
            .filter(|url| classify(url).is_some_and(|site| site.applies(r)))
            .filter(|_| !extensions.0.values().any(|end| *end > Instant::now()));
        Sample {
            active: url.is_some(),
            url,
        }
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    pub fn sample(&mut self, _: &Rules, _: &Extensions) -> Sample {
        Sample::default()
    }

    pub fn enforce(&mut self, sample: Sample, blocked: bool) {
        #[cfg(windows)]
        {
            self.cover
                .update(sample.document.filter(|_| blocked).as_ref());
            if blocked {
                self.media.pause();
            }
        }
        #[cfg(target_os = "macos")]
        if let Some(url) = sample.url.filter(|_| blocked) {
            crate::sites_macos::hide_if_current(&url);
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
    fn linked_browser_takes_over_then_expires() {
        let mut ext = Extensions::default();
        ext.renew("chrome");
        ext.renew("other");
        assert!(ext.covers("chrome") && !ext.covers("edge") && !ext.covers("other"));
        ext.0.insert("chrome".into(), Instant::now());
        assert!(!ext.covers("chrome"));
    }
}
