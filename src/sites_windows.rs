// Read the committed document of the foreground Chromium renderer or Firefox window.
// For opted-in feeds only, classify link targets locally and keep just their
// rectangles. No address-bar contents, history, page text or background tabs.
use crate::{
    budget::Rules,
    sites::{Extensions, Site, classify},
};
use windows::Win32::{
    Foundation::{CloseHandle, HWND, RECT},
    System::{
        Com::{
            CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx,
            CoUninitialize,
        },
        Threading::{
            OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
            QueryFullProcessImageNameW,
        },
        Variant::{VARIANT, VT_BSTR},
    },
    UI::{
        Accessibility::{
            CUIAutomation8, IUIAutomation2, IUIAutomationElement, TreeScope_Descendants,
            TreeScope_Subtree, UIA_BoundingRectanglePropertyId, UIA_ControlTypePropertyId,
            UIA_DocumentControlTypeId, UIA_HyperlinkControlTypeId, UIA_IsOffscreenPropertyId,
            UIA_ValueValuePropertyId,
        },
        WindowsAndMessaging::{
            FindWindowExW, GetClassNameW, GetForegroundWindow, GetWindowThreadProcessId, IsIconic,
            IsWindowVisible,
        },
    },
};
use windows::core::{PWSTR, w};

type Bounds = (i32, i32, i32, i32);

pub struct Document {
    pub url: String,
    /// Physical screen coordinates, excluding the tabs and toolbar.
    pub rect: Bounds,
    pub cards: Vec<Bounds>,
    pub window: isize,
    pub browser: &'static str,
}

fn process_id(window: HWND) -> Option<u32> {
    let mut pid = 0;
    // SAFETY: user32 validates the borrowed HWND. pid is a writable local.
    let thread = unsafe { GetWindowThreadProcessId(window, Some(&mut pid)) };
    (thread != 0 && pid != 0).then_some(pid)
}

fn browser(window: HWND) -> Option<(u32, &'static str)> {
    let mut class = [0; 64];
    // SAFETY: the class buffer is passed with its capacity.
    let len = unsafe { GetClassNameW(window, &mut class) };
    let class = String::from_utf16(class.get(..len as usize)?).ok()?;
    if !matches!(class.as_str(), "Chrome_WidgetWin_1" | "MozillaWindowClass") {
        return None;
    }
    let pid = process_id(window)?;
    let mut path = [0u16; 1024];
    let mut len = path.len() as u32;
    // SAFETY: only the process image path is requested, and the handle is
    // closed even if the image cannot be queried.
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let result = QueryFullProcessImageNameW(
            process,
            PROCESS_NAME_WIN32,
            PWSTR(path.as_mut_ptr()),
            &mut len,
        );
        let _ = CloseHandle(process);
        result.ok()?;
    }
    let path = String::from_utf16(path.get(..len as usize)?).ok()?;
    Some((pid, browser_id(&class, &path)?))
}

fn browser_id(class: &str, path: &str) -> Option<&'static str> {
    let path = path.to_ascii_lowercase();
    let file = path.rsplit('\\').next()?;
    if class == "MozillaWindowClass" {
        return match file {
            "firefox.exe" | "waterfox.exe" | "librewolf.exe" | "floorp.exe" | "zen.exe" => {
                Some("firefox")
            }
            _ => None,
        };
    }
    if class != "Chrome_WidgetWin_1" {
        return None;
    }
    match file {
        "chrome.exe" | "chromium.exe" => Some("chrome"),
        "msedge.exe" => Some("edge"),
        "brave.exe" => Some("brave"),
        "vivaldi.exe" => Some("vivaldi"),
        "opera.exe" => Some("opera"),
        "browser.exe" if path.contains("\\yandex\\yandexbrowser\\") => Some("yandex"),
        _ => None,
    }
}

fn visible_renderer(window: HWND, pid: u32, browser: &str) -> Option<HWND> {
    // Gecko exposes its web document below the browser window itself.
    if browser == "firefox" {
        return Some(window);
    }
    let mut previous = None;
    let mut selected = None;
    // SAFETY: only inspect direct children of the verified browser HWND. Fail
    // open on ambiguous split views, detached renderers or docked developer tools.
    unsafe {
        while let Ok(child) = FindWindowExW(
            Some(window),
            previous,
            w!("Chrome_RenderWidgetHostHWND"),
            None,
        ) {
            if IsWindowVisible(child).as_bool() {
                if selected.is_some() || process_id(child) != Some(pid) {
                    return None;
                }
                selected = Some(child);
            }
            previous = Some(child);
        }
    }
    selected
}

struct Apartment;
impl Drop for Apartment {
    fn drop(&mut self) {
        // SAFETY: created only after successful CoInitializeEx on this thread.
        unsafe { CoUninitialize() };
    }
}

fn card_site(page: Site, r: &Rules) -> Option<Site> {
    match page {
        Site::Youtube if r.block_shorts || r.youtube == "shorts" => Some(Site::Shorts),
        Site::Instagram if r.block_reels || r.instagram == "reels" => Some(Site::Reels),
        _ => None,
    }
}

fn visible_card(page: &RECT, link: &RECT) -> Option<Bounds> {
    // Exclude text-only links, whole-page overlays and pixels outside the document.
    let w = link.right.checked_sub(link.left)?;
    let h = link.bottom.checked_sub(link.top)?;
    if !(64..=1600).contains(&w)
        || !(64..=2200).contains(&h)
        || w > (page.right - page.left) * 9 / 10
        || w > h * 2
    {
        return None;
    }
    let l = link.left.max(page.left);
    let t = link.top.max(page.top);
    let r = link.right.min(page.right);
    let b = link.bottom.min(page.bottom);
    (l < r && t < b).then_some((l, t, r, b))
}

// Chromium often exposes only the title of a Short as a hyperlink. The
// portrait thumbnail and its caption share a narrow parent. Do not mask an
// entire shelf or a regular video containing a link in its description.
fn portrait_container(title: &RECT, card: &RECT) -> bool {
    let w = i64::from(card.right) - i64::from(card.left);
    let h = i64::from(card.bottom) - i64::from(card.top);
    let title_width = i64::from(title.right) - i64::from(title.left);
    (96..=800).contains(&w)
        && (w * 13..=w * 27).contains(&(h * 10))
        && title_width * 2 >= w
        && title.left >= card.left
        && title.right <= card.right
        && title.bottom <= card.bottom
        && i64::from(title.top) - i64::from(card.top) >= h * 6 / 10
}

fn link_cards(
    client: &IUIAutomation2,
    document: &IUIAutomationElement,
    page: &RECT,
    section: Site,
) -> windows::core::Result<Vec<Bounds>> {
    let mut cards = Vec::new();
    // SAFETY: all COM calls run inside renderer_document's apartment. A single
    // cached query avoids a cross-process property read for each renderer link.
    unsafe {
        let links = client.CreatePropertyCondition(
            UIA_ControlTypePropertyId,
            &VARIANT::from(UIA_HyperlinkControlTypeId.0),
        )?;
        let visible =
            client.CreatePropertyCondition(UIA_IsOffscreenPropertyId, &VARIANT::from(false))?;
        let condition = client.CreateAndCondition(&links, &visible)?;
        let cache = client.CreateCacheRequest()?;
        cache.AddProperty(UIA_ValueValuePropertyId)?;
        cache.AddProperty(UIA_BoundingRectanglePropertyId)?;
        let batch = document.FindAllBuildCache(TreeScope_Descendants, &condition, &cache)?;
        let walker = client.RawViewWalker().ok();
        let started = std::time::Instant::now();
        for i in 0..batch.Length()?.min(256) {
            if started.elapsed() > std::time::Duration::from_millis(150) {
                break;
            }
            let Ok(link) = batch.GetElement(i) else {
                continue;
            };
            let Ok(rect) = link.CachedBoundingRectangle() else {
                continue;
            };
            let Ok(value) = link.GetCachedPropertyValue(UIA_ValueValuePropertyId) else {
                continue;
            };
            if value.vt() != VT_BSTR {
                continue;
            }
            let raw = &value.Anonymous.Anonymous.Anonymous.bstrVal;
            if raw.len() > 4096 {
                continue;
            }
            let Ok(href) = String::from_utf16(raw) else {
                continue;
            };
            if classify(&href) != Some(section) {
                continue;
            }
            let mut bounds = visible_card(page, &rect);
            if bounds.is_none()
                && section == Site::Shorts
                && href
                    .split(['?', '#'])
                    .next()
                    .is_some_and(|p| p.trim_end_matches('/').contains("/shorts/"))
                && rect.right.saturating_sub(rect.left) >= 70
                && let Some(walker) = &walker
            {
                let mut node = link;
                for _ in 0..4 {
                    let Ok(parent) = walker.GetParentElement(&node) else {
                        break;
                    };
                    let Ok(r) = parent.CurrentBoundingRectangle() else {
                        break;
                    };
                    if portrait_container(&rect, &r) {
                        bounds = visible_card(page, &r);
                        break;
                    }
                    node = parent;
                }
            }
            if let Some(rect) = bounds
                && !cards.contains(&rect)
            {
                cards.push(rect);
                if cards.len() == 12 {
                    break;
                }
            }
        }
    }
    Ok(cards)
}

fn renderer_document(renderer: HWND, rules: &Rules) -> Option<(String, RECT, Vec<Bounds>)> {
    // SAFETY: COM objects and the returned VARIANT are scoped to this call
    // and drop before the apartment is uninitialized. No COM pointer escapes.
    unsafe {
        CoInitializeEx(None, COINIT_MULTITHREADED).ok().ok()?;
        let _apartment = Apartment;
        let client: IUIAutomation2 =
            CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER).ok()?;
        client.SetConnectionTimeout(400).ok()?;
        client.SetTransactionTimeout(400).ok()?;
        let kind = client
            .CreatePropertyCondition(
                UIA_ControlTypePropertyId,
                &VARIANT::from(UIA_DocumentControlTypeId.0),
            )
            .ok()?;
        let on_screen = client
            .CreatePropertyCondition(UIA_IsOffscreenPropertyId, &VARIANT::from(false))
            .ok()?;
        let filter = client.CreateAndCondition(&kind, &on_screen).ok()?;
        // A renderer may start exposing its accessibility tree asynchronously
        // on the first request. Reacquire the root once, without polling in a loop.
        let find = || {
            client
                .ElementFromHandle(renderer)?
                .FindFirst(TreeScope_Subtree, &filter)
        };
        let document = find()
            .or_else(|_| {
                std::thread::sleep(std::time::Duration::from_millis(75));
                find()
            })
            .ok()?;
        if document.CurrentIsOffscreen().ok()?.as_bool() {
            return None;
        }
        let rect = document.CurrentBoundingRectangle().ok()?;
        if rect.left >= rect.right || rect.top >= rect.bottom {
            return None;
        }
        let value = document
            .GetCurrentPropertyValue(UIA_ValueValuePropertyId)
            .ok()?;
        if value.vt() != VT_BSTR {
            return None;
        }
        // The VT_BSTR discriminant guarantees a borrowed BSTR until value drops.
        let raw = &value.Anonymous.Anonymous.Anonymous.bstrVal;
        if raw.len() > 16384 {
            return None;
        }
        let url = String::from_utf16(raw).ok()?;
        if !web_url(&url) {
            return None;
        }
        let mut cards = Vec::new();
        if let Some(section) = classify(&url).and_then(|site| card_site(site, rules)) {
            cards = link_cards(&client, &document, &rect, section).unwrap_or_default();
            // A navigation during the query invalidates its link coordinates.
            if !cards.is_empty() {
                let check = document
                    .GetCurrentPropertyValue(UIA_ValueValuePropertyId)
                    .ok()?;
                if check.vt() != VT_BSTR
                    || **check.Anonymous.Anonymous.Anonymous.bstrVal != ***raw
                    || document.CurrentBoundingRectangle().ok()? != rect
                {
                    return None;
                }
            }
        }
        Some((url, rect, cards))
    }
}

fn web_url(url: &str) -> bool {
    let Some(rest) = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("http://"))
    else {
        return false;
    };
    let authority = rest.split(['/', '?', '#']).next().unwrap_or_default();
    !authority.is_empty()
        && !authority.contains('@')
        && !url.chars().any(|c| c.is_whitespace() || c.is_control())
}

/// Call from a blocking worker. A window/tab switch during the query invalidates the snapshot.
pub fn foreground_document(rules: &Rules, extensions: &Extensions) -> Option<Document> {
    // SAFETY: window handles are borrowed, validated by user32 and checked
    // again after UI Automation returns. We never take focus or send input.
    unsafe {
        let window = GetForegroundWindow();
        if window.is_invalid() || !IsWindowVisible(window).as_bool() || IsIconic(window).as_bool() {
            return None;
        }
        let (pid, browser) = browser(window)?;
        if extensions.covers(browser) {
            return None;
        }
        let renderer = visible_renderer(window, pid, browser)?;
        let (url, rect, cards) = renderer_document(renderer, rules)?;
        if GetForegroundWindow() != window
            || process_id(window)? != pid
            || visible_renderer(window, pid, browser)? != renderer
            || IsIconic(window).as_bool()
        {
            return None;
        }
        Some(Document {
            url,
            rect: (rect.left, rect.top, rect.right, rect.bottom),
            cards,
            window: window.0 as isize,
            browser,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn title_only_link_must_belong_to_a_single_portrait_card() {
        let title = RECT {
            left: 584,
            top: 593,
            right: 768,
            bottom: 638,
        };
        let card = RECT {
            left: 584,
            top: 257,
            right: 804,
            bottom: 682,
        };
        assert!(portrait_container(&title, &card));
        assert!(!portrait_container(
            &title,
            &RECT {
                left: 114,
                right: 1274,
                ..card
            }
        ));
        assert!(!portrait_container(&title, &RECT { top: 585, ..card }));
        assert!(!portrait_container(
            &RECT {
                top: 272,
                bottom: 316,
                ..title
            },
            &card
        ));
    }

    #[test]
    fn browser_requires_its_window_class_and_executable() {
        for (file, id) in [
            ("chrome.exe", "chrome"),
            ("msedge.exe", "edge"),
            ("opera.exe", "opera"),
            ("brave.exe", "brave"),
            ("Vivaldi.exe", "vivaldi"),
            (
                r"C:\Test\Yandex\YandexBrowser\Application\browser.exe",
                "yandex",
            ),
        ] {
            assert_eq!(browser_id("Chrome_WidgetWin_1", file), Some(id));
            assert_eq!(browser_id("MozillaWindowClass", file), None);
        }
        assert_eq!(browser_id("Chrome_WidgetWin_1", "browser.exe"), None);
        assert_eq!(browser_id("Chrome_WidgetWin_1", "firefox.exe"), None);
        assert_eq!(
            browser_id("MozillaWindowClass", "firefox.exe"),
            Some("firefox")
        );
        assert_eq!(browser_id("Other", "chrome.exe"), None);
    }

    #[test]
    fn card_masks_are_scoped_to_the_right_feed_and_rule() {
        let mut rules = Rules::default();
        assert_eq!(card_site(Site::Youtube, &rules), None);
        rules.block_shorts = true;
        rules.youtube = "off".into();
        assert_eq!(card_site(Site::Youtube, &rules), Some(Site::Shorts));
        assert_eq!(card_site(Site::Shorts, &rules), None);
        assert_eq!(card_site(Site::Instagram, &rules), None);
        rules.instagram = "reels".into();
        assert_eq!(card_site(Site::Instagram, &rules), Some(Site::Reels));
    }

    #[test]
    fn only_cover_visible_parts_of_media_links() {
        let page = RECT {
            left: 20,
            top: 100,
            right: 1120,
            bottom: 750,
        };
        let link = RECT {
            left: 15,
            top: 30,
            right: 245,
            bottom: 500,
        };
        assert_eq!(visible_card(&page, &link), Some((20, 100, 245, 500)));
        assert!(visible_card(&page, &page).is_none());
        assert!(visible_card(&page, &RECT { bottom: 60, ..link }).is_none());
        assert!(
            visible_card(
                &page,
                &RECT {
                    top: 760,
                    bottom: 1200,
                    ..link
                }
            )
            .is_none()
        );
    }
    #[test]
    fn only_committed_web_schemes_without_credentials() {
        assert!(super::web_url("https://example.test/shorts/42"));
        assert!(super::web_url("http://127.0.0.1:8000/"));
        for invalid in [
            "about:blank",
            "chrome://history",
            "file:///local",
            "https:///empty",
            "https://foo:secret@example.test/",
            "https://input.test/\n",
            "some query",
        ] {
            assert!(!super::web_url(invalid));
        }
    }
}
