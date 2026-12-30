//! Read the active browser document through macOS Accessibility when the user
//! opts in. No prompts, event taps, address-bar text or background tab scans.

use std::ffi::{CStr, c_char, c_void};
use std::process::Command;
use std::ptr::null;
use std::sync::atomic::{AtomicI32, Ordering};
use std::time::{Duration, Instant};

type Ref = *const c_void;
const UTF8: u32 = 0x0800_0100;

#[link(name = "ApplicationServices", kind = "framework")]
unsafe extern "C" {
    fn AXIsProcessTrusted() -> u8;
    fn AXUIElementCreateSystemWide() -> Ref;
    fn AXUIElementGetTypeID() -> usize;
    fn AXUIElementGetPid(element: Ref, pid: *mut i32) -> i32;
    fn AXUIElementCopyAttributeValue(element: Ref, key: Ref, value: *mut Ref) -> i32;
    fn AXUIElementSetMessagingTimeout(element: Ref, seconds: f32) -> i32;
}

#[link(name = "CoreFoundation", kind = "framework")]
unsafe extern "C" {
    fn CFRelease(value: Ref);
    fn CFEqual(a: Ref, b: Ref) -> u8;
    fn CFGetTypeID(value: Ref) -> usize;
    fn CFStringGetTypeID() -> usize;
    fn CFStringCreateWithCString(allocator: Ref, text: *const c_char, encoding: u32) -> Ref;
    fn CFStringGetLength(text: Ref) -> isize;
    fn CFStringGetCString(text: Ref, out: *mut c_char, capacity: isize, encoding: u32) -> u8;
    fn CFURLGetTypeID() -> usize;
    fn CFURLGetString(url: Ref) -> Ref;
}

unsafe extern "C" {
    fn proc_pidpath(pid: i32, path: *mut c_void, size: u32) -> i32;
}

// Each instance owns one non-null Create/Copy result. Get functions return
// borrowed references which are only used while their owner is alive.
struct Owned(Ref);

impl Drop for Owned {
    fn drop(&mut self) {
        unsafe { CFRelease(self.0) }
    }
}

impl Owned {
    fn created(value: Ref) -> Option<Self> {
        (!value.is_null()).then(|| Self(value))
    }

    fn key(name: &CStr) -> Option<Self> {
        Self::created(unsafe { CFStringCreateWithCString(null(), name.as_ptr(), UTF8) })
    }

    fn attribute(&self, name: &CStr) -> Option<Self> {
        let key = Self::key(name)?;
        let mut result = null();
        if unsafe { AXUIElementCopyAttributeValue(self.0, key.0, &mut result) } != 0 {
            return None;
        }
        Self::created(result)
    }

    fn element(&self, name: &CStr) -> Option<Self> {
        let value = self.attribute(name)?;
        if unsafe { CFGetTypeID(value.0) != AXUIElementGetTypeID() } {
            return None;
        }
        // A stalled browser should not hold the background worker indefinitely.
        // This timeout is local to this AX reference in our process.
        unsafe { AXUIElementSetMessagingTimeout(value.0, 0.2) };
        Some(value)
    }

    fn pid(&self) -> Option<i32> {
        let mut pid = 0;
        let status = unsafe { AXUIElementGetPid(self.0, &mut pid) };
        (status == 0 && pid > 0).then_some(pid)
    }

    fn same(&self, other: &Self) -> bool {
        unsafe { CFEqual(self.0, other.0) != 0 }
    }

    fn url(&self) -> Option<String> {
        // Browser implementations expose either CFString or CFURL.
        let text = unsafe {
            let kind = CFGetTypeID(self.0);
            if kind == CFStringGetTypeID() {
                self.0
            } else if kind == CFURLGetTypeID() {
                CFURLGetString(self.0)
            } else {
                return None;
            }
        };
        if text.is_null() {
            return None;
        }
        let length = unsafe { CFStringGetLength(text) };
        if !(1..=8192).contains(&length) {
            return None;
        }
        // Each UTF-16 code unit needs at most three UTF-8 bytes.
        let mut buf = vec![0u8; length as usize * 3 + 1];
        if unsafe { CFStringGetCString(text, buf.as_mut_ptr().cast(), buf.len() as isize, UTF8) }
            == 0
        {
            return None;
        }
        let url = CStr::from_bytes_until_nul(&buf).ok()?.to_str().ok()?;
        (url.encode_utf16().count() == length as usize && web_url(url)).then(|| url.to_owned())
    }

    fn document(&self) -> Option<String> {
        self.attribute(c"AXDocument")
            .and_then(|value| value.url())
            .or_else(|| self.attribute(c"AXURL")?.url())
    }
}

fn web_url(url: &str) -> bool {
    let Some((scheme, rest)) = url.split_once("://") else {
        return false;
    };
    let authority = rest.split(['/', '?', '#']).next().unwrap_or_default();
    (scheme.eq_ignore_ascii_case("http") || scheme.eq_ignore_ascii_case("https"))
        && !authority.is_empty()
        && !authority.contains('@')
        && !url.chars().any(|c| c.is_control() || c.is_whitespace())
}

fn browser_id(path: &str) -> Option<&'static str> {
    let (bundle, executable) = path.rsplit_once(".app/Contents/MacOS/")?;
    if bundle.is_empty() {
        return None;
    }
    match executable {
        "Safari" | "Safari Technology Preview" => Some("safari"),
        "Google Chrome"
        | "Google Chrome Beta"
        | "Google Chrome Dev"
        | "Google Chrome Canary"
        | "Chromium"
        | "Arc" => Some("chrome"),
        "Microsoft Edge"
        | "Microsoft Edge Beta"
        | "Microsoft Edge Dev"
        | "Microsoft Edge Canary" => Some("edge"),
        "Brave Browser" | "Brave Browser Beta" | "Brave Browser Nightly" => Some("brave"),
        "Vivaldi" => Some("vivaldi"),
        "Opera" | "Opera GX" => Some("opera"),
        "Yandex" | "Yandex Browser" => Some("yandex"),
        "firefox" | "firefox-bin" | "waterfox" | "librewolf" | "floorp" | "zen" => Some("firefox"),
        _ => None,
    }
}

fn browser_for_pid(pid: i32) -> Option<&'static str> {
    let mut path = [0u8; 4096];
    if unsafe { proc_pidpath(pid, path.as_mut_ptr().cast(), path.len() as u32) } <= 0 {
        return None;
    }
    browser_id(CStr::from_bytes_until_nul(&path).ok()?.to_str().ok()?)
}
// Some browsers only expose the current URL on the web area. Walk up from
// focus to the same window and use the outermost web area, skipping links,
// controls and nested frames. Only inspect roles and parent relationships.
fn web_area(app: &Owned, window: &Owned, pid: i32) -> Option<Owned> {
    let start = Instant::now();
    let role = Owned::key(c"AXWebArea")?;
    let mut current = app.element(c"AXFocusedUIElement")?;
    let mut area = None;
    for _ in 0..32 {
        if start.elapsed() > Duration::from_millis(400) || current.pid()? != pid {
            return None;
        }
        if current.same(window) {
            return area;
        }
        let parent = current.element(c"AXParent")?;
        if current.attribute(c"AXRole")?.same(&role) {
            area = Some(current);
        }
        current = parent;
    }
    None
}

/// Check the existing Accessibility grant without asking for permission.
pub fn available() -> bool {
    unsafe { AXIsProcessTrusted() != 0 }
}

fn document(extensions: Option<&crate::sites::Extensions>) -> Option<(i32, String)> {
    if !available() {
        return None;
    }
    let system = Owned::created(unsafe { AXUIElementCreateSystemWide() })?;
    let app = system.element(c"AXFocusedApplication")?;
    let pid = app.pid()?;
    let browser = browser_for_pid(pid)?;
    if extensions.is_some_and(|ext| ext.covers(browser)) {
        return None;
    }
    let window = app.element(c"AXFocusedWindow")?;
    if window.pid()? != pid {
        return None;
    }
    let url = window
        .document()
        .or_else(|| web_area(&app, &window, pid)?.document())?;
    // Drop a sample when focus switched during an out-of-process AX call.
    if system.element(c"AXFocusedApplication")?.pid()? != pid
        || !app.element(c"AXFocusedWindow")?.same(&window)
    {
        return None;
    }
    Some((pid, url))
}

// Keep the PID only, so a change of browser invalidates a previous sample.
static SAMPLED_PID: AtomicI32 = AtomicI32::new(0);

/// Call from a blocking worker. Discard the result after classification.
pub fn foreground_url(extensions: &crate::sites::Extensions) -> Option<String> {
    let sample = document(Some(extensions));
    SAMPLED_PID.store(sample.as_ref().map_or(0, |s| s.0), Ordering::Release);
    sample.map(|s| s.1)
}

/// Hide the browser only when the same document is still in front. AppKit
/// runs on the bridge's main thread. Only the numeric PID crosses that boundary.
pub fn hide_if_current(expected_url: &str) -> bool {
    const HIDE: &str = r#"
        ObjC.import('AppKit');
        function run(args) {
            const workspace = $.NSWorkspace.sharedWorkspace;
            const app = workspace.frontmostApplication;
            if (!app || app.activationPolicy !== 0 || !app.isActive || app.isTerminated ||
                app.processIdentifier !== Number(args[0])) return '';
            const current = workspace.frontmostApplication;
            if (!current || current.processIdentifier !== app.processIdentifier) return '';
            return app.hide ? 'hidden' : '';
        }
    "#;
    let expected_pid = SAMPLED_PID.swap(0, Ordering::AcqRel);
    if expected_pid == 0 || !web_url(expected_url) {
        return false;
    }
    let Some((pid, url)) = document(None) else {
        return false;
    };
    if pid != expected_pid || url != expected_url {
        return false;
    }
    Command::new("/usr/bin/osascript")
        .args(["-l", "JavaScript", "-e", HIDE, &pid.to_string()])
        .output()
        .is_ok_and(|out| out.status.success() && out.stdout == b"hidden\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn restricts_reads_to_browser_executables() {
        let browser_path = |path: &str| browser_id(path).is_some();
        assert!(browser_path(
            "/Applications/Safari.app/Contents/MacOS/Safari"
        ));
        assert!(browser_path(
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
        ));
        assert!(!browser_path(
            "/Applications/Notes.app/Contents/MacOS/Notes"
        ));
        assert!(!browser_path("/usr/local/bin/Safari"));
        assert!(!browser_path(
            "/Applications/Chrome Helper.app/Contents/MacOS/Google Chrome Helper"
        ));
    }

    #[test]
    fn only_accepts_web_documents() {
        assert!(web_url("https://example.org/a?b=1#c"));
        assert!(web_url("http://example.org"));
        for value in [
            "file:///Users/example/private",
            "about:blank",
            "chrome://settings",
            "https:///empty",
            "https://example.org@other.org",
            "https://example.org\n",
        ] {
            assert!(!web_url(value));
        }
    }
}
