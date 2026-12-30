// Read the committed top-level document in a foreground Chromium render window.
// No address-bar contents, history, page text or background tabs are queried.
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
            CUIAutomation8, IUIAutomation2, TreeScope_Subtree, UIA_ControlTypePropertyId,
            UIA_DocumentControlTypeId, UIA_ValueValuePropertyId,
        },
        WindowsAndMessaging::{
            FindWindowExW, GetClassNameW, GetForegroundWindow, GetWindowThreadProcessId, IsIconic,
            IsWindowVisible,
        },
    },
};
use windows::core::{PWSTR, w};

pub struct Document {
    pub url: String,
    /// Physical screen coordinates, excluding the tabs and toolbar.
    pub rect: (i32, i32, i32, i32),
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
    if !class
        .get(..len as usize)?
        .iter()
        .copied()
        .eq("Chrome_WidgetWin_1".encode_utf16())
    {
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
    let filename = path
        .get(..len as usize)?
        .rsplit(|&unit| unit == u16::from(b'\\'))
        .next()?;
    match String::from_utf16(filename)
        .ok()?
        .to_ascii_lowercase()
        .as_str()
    {
        "chrome.exe" => Some((pid, "chrome")),
        "msedge.exe" => Some((pid, "edge")),
        _ => None,
    }
}

fn visible_renderer(window: HWND, pid: u32) -> Option<HWND> {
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

fn renderer_document(renderer: HWND) -> Option<(String, RECT)> {
    // SAFETY: COM objects and the returned VARIANT are scoped to this call
    // and drop before the apartment is uninitialized. No COM pointer escapes.
    unsafe {
        CoInitializeEx(None, COINIT_MULTITHREADED).ok().ok()?;
        let _apartment = Apartment;
        let client: IUIAutomation2 =
            CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER).ok()?;
        client.SetConnectionTimeout(400).ok()?;
        client.SetTransactionTimeout(400).ok()?;
        let filter = client
            .CreatePropertyCondition(
                UIA_ControlTypePropertyId,
                &VARIANT::from(UIA_DocumentControlTypeId.0),
            )
            .ok()?;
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
        web_url(&url).then_some((url, rect))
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
pub fn foreground_document() -> Option<Document> {
    // SAFETY: window handles are borrowed, validated by user32 and checked
    // again after UI Automation returns. We never take focus or send input.
    unsafe {
        let window = GetForegroundWindow();
        if window.is_invalid() || !IsWindowVisible(window).as_bool() || IsIconic(window).as_bool() {
            return None;
        }
        let (pid, browser) = browser(window)?;
        let renderer = visible_renderer(window, pid)?;
        let (url, rect) = renderer_document(renderer)?;
        if GetForegroundWindow() != window
            || process_id(window)? != pid
            || visible_renderer(window, pid)? != renderer
            || IsIconic(window).as_bool()
        {
            return None;
        }
        Some(Document {
            url,
            rect: (rect.left, rect.top, rect.right, rect.bottom),
            window: window.0 as isize,
            browser,
        })
    }
}

#[cfg(test)]
mod tests {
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
