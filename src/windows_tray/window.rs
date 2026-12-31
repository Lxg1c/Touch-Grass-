//! A single WebView2 dashboard owned by the notification-area STA.
//! Async callbacks hold weak references so closing during startup cannot
//! accidentally attach an old WebView to a newly created HWND.
use std::{
    cell::{Cell, OnceCell, RefCell},
    io,
    rc::Rc,
};
use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
use windows::{
    Win32::{
        Foundation::{
            COLORREF, E_FAIL, E_POINTER, HINSTANCE, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM,
        },
        Graphics::{
            Dwm::{
                DWMWA_BORDER_COLOR, DWMWA_CAPTION_COLOR, DWMWA_TEXT_COLOR,
                DWMWA_USE_IMMERSIVE_DARK_MODE, DwmSetWindowAttribute,
            },
            Gdi::{
                CreateSolidBrush, GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITORINFO,
                MonitorFromPoint,
            },
        },
        System::{
            Com::{COINIT_APARTMENTTHREADED, CoInitializeEx, CoUninitialize},
            LibraryLoader::GetModuleHandleW,
        },
        UI::{
            HiDpi::{
                DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, GetDpiForWindow,
                SetThreadDpiAwarenessContext,
            },
            WindowsAndMessaging::*,
        },
    },
    core::{BOOL, Error, HSTRING, Interface, PCWSTR, PWSTR, Result as WinResult, w},
};

const CLASS: PCWSTR = w!("TouchGrass.Window");
const STUDY: &str = "https://datareportal.com/reports/digital-2025-july-global-statshot/";
const STARTUP_TIMER: usize = 1;
const WM_FAILED: u32 = WM_APP + 3;

thread_local! {
    static CURRENT: RefCell<Option<Rc<Window>>> = const { RefCell::new(None) };
    static REGISTERED: Cell<bool> = const { Cell::new(false) };
}

pub(super) struct Apartment;

pub(super) fn initialize() -> io::Result<Apartment> {
    // SAFETY: this new thread owns both message loops and all COM callbacks.
    unsafe {
        SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        CoInitializeEx(None, COINIT_APARTMENTTHREADED)
            .ok()
            .map_err(io::Error::other)?;
    }
    Ok(Apartment)
}

impl Drop for Apartment {
    fn drop(&mut self) {
        shutdown();
        // SAFETY: exactly balances the successful call in initialize().
        unsafe { CoUninitialize() };
    }
}

struct Window {
    hwnd: HWND,
    limits: Cell<bool>,
    controller: OnceCell<ICoreWebView2Controller>,
    closed: Cell<bool>,
}

fn current() -> Option<Rc<Window>> {
    CURRENT.with_borrow(Clone::clone)
}

pub(super) fn shutdown() {
    if let Some(window) = current() {
        // SAFETY: only the tray thread accesses the application window.
        unsafe {
            let _ = DestroyWindow(window.hwnd);
        }
    }
}

fn url(limits: bool) -> String {
    format!(
        "{}?native=1{}",
        crate::DASHBOARD,
        if limits { "#limits" } else { "" }
    )
}

fn local_navigation(uri: &str) -> bool {
    uri == url(false) || uri == url(true)
}

fn study_link(uri: &str, user: bool) -> bool {
    user && uri == STUDY
}

fn register(instance: HINSTANCE) -> WinResult<()> {
    if REGISTERED.get() {
        return Ok(());
    }
    const ICON: &[u8] = include_bytes!("../../extension/icon-128.png");
    #[repr(align(4))]
    struct Image([u8; ICON.len()]);
    let mut image = Image(*include_bytes!("../../extension/icon-128.png"));
    // SAFETY: the class, cursor, icon and background brush live for the
    // process lifetime. The icon is decoded from a private PNG buffer.
    unsafe {
        let icon = super::CreateIconFromResourceEx(
            image.0.as_mut_ptr(),
            ICON.len() as u32,
            1,
            0x00030000,
            128,
            128,
            0,
        );
        let class = WNDCLASSW {
            hInstance: instance,
            lpszClassName: CLASS,
            lpfnWndProc: Some(procedure),
            hIcon: HICON(icon),
            hCursor: LoadCursorW(None, IDC_ARROW)?,
            hbrBackground: CreateSolidBrush(COLORREF(0x121110)),
            ..Default::default()
        };
        if RegisterClassW(&class) == 0 {
            return Err(Error::from_thread());
        }
    }
    REGISTERED.set(true);
    Ok(())
}

fn px(value: i32, dpi: u32) -> i32 {
    (value * dpi.max(96) as i32 + 48) / 96
}

fn create_frame() -> WinResult<HWND> {
    // SAFETY: create the frame hidden on the cursor's monitor so the
    // measured DPI is correct before the first visible frame.
    unsafe {
        let instance = HINSTANCE(GetModuleHandleW(None)?.0);
        register(instance)?;
        let mut point = POINT::default();
        let _ = GetCursorPos(&mut point);
        let monitor = MonitorFromPoint(point, MONITOR_DEFAULTTONEAREST);
        let mut info = MONITORINFO {
            cbSize: size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        GetMonitorInfoW(monitor, &mut info).ok()?;
        let work = info.rcWork;
        let hwnd = CreateWindowExW(
            Default::default(),
            CLASS,
            w!("Touch Grass!"),
            WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN,
            work.left,
            work.top,
            100,
            100,
            None,
            None,
            Some(instance),
            None,
        )?;
        let dpi = GetDpiForWindow(hwnd);
        let width = (work.right - work.left - px(36, dpi)).min(px(1040, dpi));
        let height = (work.bottom - work.top - px(36, dpi)).min(px(840, dpi));
        let _ = SetWindowPos(
            hwnd,
            None,
            (work.left + work.right - width) / 2,
            (work.top + work.bottom - height) / 2,
            width,
            height,
            SWP_NOZORDER | SWP_NOACTIVATE,
        );
        // Windows 10 honors immersive dark mode. Recent Windows versions
        // can also match the caption and border to the dashboard's palette.
        for (attr, value) in [
            (DWMWA_USE_IMMERSIVE_DARK_MODE, 1u32),
            (DWMWA_CAPTION_COLOR, 0x121110),
            (DWMWA_TEXT_COLOR, 0xf0f6f1),
            (DWMWA_BORDER_COLOR, 0x333632),
        ] {
            let _ = DwmSetWindowAttribute(hwnd, attr, (&value as *const u32).cast(), 4);
        }
        Ok(hwnd)
    }
}

unsafe extern "system" fn procedure(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    // SAFETY: user32 dispatches these messages on the owning STA. Borrow
    // the current Rc outside RefCell access so reentrant messages are safe.
    unsafe {
        match msg {
            WM_GETMINMAXINFO => {
                let info = &mut *(lp.0 as *mut MINMAXINFO);
                let dpi = GetDpiForWindow(hwnd);
                info.ptMinTrackSize = POINT {
                    x: px(370, dpi),
                    y: px(470, dpi),
                };
            }
            WM_DPICHANGED => {
                let rect = &*(lp.0 as *const RECT);
                let _ = SetWindowPos(
                    hwnd,
                    None,
                    rect.left,
                    rect.top,
                    rect.right - rect.left,
                    rect.bottom - rect.top,
                    SWP_NOZORDER | SWP_NOACTIVATE,
                );
            }
            _ => {
                let Some(window) = current().filter(|w| w.hwnd == hwnd) else {
                    return DefWindowProcW(hwnd, msg, wp, lp);
                };
                match msg {
                    WM_MOVE => {
                        if let Some(c) = window.controller.get() {
                            let _ = c.NotifyParentWindowPositionChanged();
                        }
                    }
                    WM_SIZE => window.resize(),
                    WM_SETFOCUS => window.focus(),
                    WM_TIMER if wp.0 == STARTUP_TIMER && window.controller.get().is_none() => {
                        window.failed();
                    }
                    WM_FAILED => {
                        let _ = DestroyWindow(hwnd);
                        super::report_error(&io::Error::other(super::label(
                            "Touch Grass! could not open the dashboard. Install or repair Microsoft Edge WebView2 Runtime, then try again from the tray.",
                            "Не удалось открыть панель Touch Grass! Установите или восстановите Microsoft Edge WebView2 Runtime и снова откройте панель из области уведомлений.",
                        )));
                    }
                    WM_DESTROY => {
                        window.closed.set(true);
                        CURRENT.with_borrow_mut(|current| *current = None);
                        if let Some(controller) = window.controller.get() {
                            let _ = controller.Close();
                        }
                    }
                    _ => return DefWindowProcW(hwnd, msg, wp, lp),
                }
            }
        }
    }
    LRESULT(0)
}

pub(super) fn show(limits: bool) {
    if let Some(window) = current() {
        window.activate();
        if limits {
            if let Some(controller) = window.controller.get() {
                // SAFETY: this is a fixed same-document fragment on our local page.
                unsafe {
                    if let Ok(view) = controller.CoreWebView2() {
                        let _ = view.Navigate(&HSTRING::from(url(true)));
                    }
                }
            } else {
                window.limits.set(true);
            }
        }
        return;
    }
    let hwnd = match create_frame() {
        Ok(hwnd) => hwnd,
        Err(error) => {
            super::report_error(&io::Error::other(error));
            return;
        }
    };
    let window = Rc::new(Window {
        hwnd,
        limits: Cell::new(limits),
        controller: OnceCell::new(),
        closed: Cell::new(false),
    });
    CURRENT.with_borrow_mut(|current| *current = Some(window.clone()));
    window.activate();
    if window.begin().is_err() {
        window.failed();
    }
}

impl Window {
    fn activate(&self) {
        // SAFETY: the window is owned by this thread. Preserve a maximized frame.
        unsafe {
            let mode = if IsIconic(self.hwnd).as_bool() {
                SW_RESTORE
            } else {
                SW_SHOW
            };
            let _ = ShowWindow(self.hwnd, mode);
            let _ = SetForegroundWindow(self.hwnd);
            self.focus();
        }
    }

    fn focus(&self) {
        if let Some(controller) = self.controller.get() {
            // SAFETY: WebView2 input must be focused from the owning STA.
            unsafe {
                let _ = controller.MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
            }
        }
    }

    fn failed(&self) {
        if !self.closed.get() {
            // SAFETY: defer UI handling until the WebView2 callback returns.
            unsafe {
                let _ = PostMessageW(Some(self.hwnd), WM_FAILED, WPARAM(0), LPARAM(0));
            }
        }
    }

    fn begin(self: &Rc<Self>) -> WinResult<()> {
        let profile = crate::data_dir()
            .map_err(|_| Error::from(E_FAIL))?
            .join("WebView");
        let weak = Rc::downgrade(self);
        let callback = CreateCoreWebView2EnvironmentCompletedHandler::create(Box::new(
            move |status, environment| {
                if let Some(window) = weak.upgrade().filter(|w| !w.closed.get())
                    && status
                        .and_then(|_| window.attach(environment.ok_or(Error::from(E_POINTER))?))
                        .is_err()
                {
                    window.failed();
                }
                Ok(())
            },
        ));
        // SAFETY: a window timer bounds startup even if the runtime hangs.
        unsafe {
            SetTimer(Some(self.hwnd), STARTUP_TIMER, 30_000, None);
        }
        environment(&HSTRING::from(profile.as_os_str()), &callback)
    }

    fn attach(self: &Rc<Self>, environment: ICoreWebView2Environment) -> WinResult<()> {
        let weak = Rc::downgrade(self);
        let callback = CreateCoreWebView2ControllerCompletedHandler::create(Box::new(
            move |status, controller| {
                if let Some(window) = weak.upgrade().filter(|w| !w.closed.get()) {
                    if status
                        .and_then(|_| window.ready(controller.ok_or(Error::from(E_POINTER))?))
                        .is_err()
                    {
                        window.failed();
                    }
                } else if let Some(controller) = controller {
                    // SAFETY: the user closed the frame before creation completed.
                    unsafe {
                        let _ = controller.Close();
                    }
                }
                Ok(())
            },
        ));
        // SAFETY: the callback and controller both run on this STA.
        unsafe { environment.CreateCoreWebView2Controller(self.hwnd, &callback) }
    }

    fn ready(&self, controller: ICoreWebView2Controller) -> WinResult<()> {
        self.controller
            .set(controller.clone())
            .map_err(|_| Error::from(E_FAIL))?;
        // SAFETY: configure the controller before navigating anywhere.
        unsafe {
            let _ = KillTimer(Some(self.hwnd), STARTUP_TIMER);
            if let Ok(c) = controller.cast::<ICoreWebView2Controller2>() {
                let _ = c.SetDefaultBackgroundColor(COREWEBVIEW2_COLOR {
                    A: 255,
                    R: 16,
                    G: 17,
                    B: 18,
                });
            }
            if let Ok(c) = controller.cast::<ICoreWebView2Controller4>() {
                let _ = c.SetAllowExternalDrop(false);
            }
            let webview = controller.CoreWebView2()?;
            restrict(&webview)?;
            self.resize();
            webview.Navigate(&HSTRING::from(url(self.limits.get())))?;
            if GetForegroundWindow() == self.hwnd {
                self.focus();
            }
        }
        Ok(())
    }

    fn resize(&self) {
        if let Some(c) = self.controller.get() {
            let mut bounds = RECT::default();
            // SAFETY: the bounds are physical client pixels on a per-monitor DPI thread.
            unsafe {
                let visible = !IsIconic(self.hwnd).as_bool();
                if visible && GetClientRect(self.hwnd, &mut bounds).is_ok() {
                    let _ = c.SetBounds(bounds);
                }
                let _ = c.SetIsVisible(visible);
            }
        }
    }
}

fn restrict(view: &ICoreWebView2) -> WinResult<()> {
    // SAFETY: install handlers before the first navigation. They capture no
    // controller or host reference, and all event data is owned by WebView2.
    unsafe {
        let settings = view.Settings()?;
        settings.SetAreDevToolsEnabled(false)?;
        settings.SetAreDefaultContextMenusEnabled(false)?;
        settings.SetIsStatusBarEnabled(false)?;
        settings.SetIsWebMessageEnabled(false)?;
        settings.SetAreHostObjectsAllowed(false)?;
        settings.SetAreDefaultScriptDialogsEnabled(false)?;
        if let Ok(s) = settings.cast::<ICoreWebView2Settings3>() {
            s.SetAreBrowserAcceleratorKeysEnabled(false)?;
        }
        if let Ok(s) = settings.cast::<ICoreWebView2Settings4>() {
            s.SetIsPasswordAutosaveEnabled(false)?;
            s.SetIsGeneralAutofillEnabled(false)?;
        }
        let mut token = 0;
        view.add_NavigationStarting(
            &NavigationStartingEventHandler::create(Box::new(|_, args| {
                if let Some(args) = args {
                    let mut uri = PWSTR::null();
                    let allowed = args.Uri(&mut uri).is_ok()
                        && local_navigation(&CoTaskMemPWSTR::from(uri).to_string());
                    args.SetCancel(!allowed)?;
                }
                Ok(())
            })),
            &mut token,
        )?;
        view.add_FrameNavigationStarting(
            &NavigationStartingEventHandler::create(Box::new(|_, args| {
                if let Some(args) = args {
                    args.SetCancel(true)?;
                }
                Ok(())
            })),
            &mut token,
        )?;
        view.add_NewWindowRequested(
            &NewWindowRequestedEventHandler::create(Box::new(|_, args| {
                if let Some(args) = args {
                    args.SetHandled(true)?;
                    let mut user = BOOL::default();
                    let mut uri = PWSTR::null();
                    args.IsUserInitiated(&mut user)?;
                    args.Uri(&mut uri)?;
                    if study_link(&CoTaskMemPWSTR::from(uri).to_string(), user.as_bool()) {
                        let _ = open::that_detached(STUDY);
                    }
                }
                Ok(())
            })),
            &mut token,
        )?;
        if let Ok(v) = view.cast::<ICoreWebView2_18>() {
            v.add_LaunchingExternalUriScheme(
                &LaunchingExternalUriSchemeEventHandler::create(Box::new(|_, args| {
                    if let Some(args) = args {
                        args.SetCancel(true)?;
                    }
                    Ok(())
                })),
                &mut token,
            )?;
        }
        if let Ok(v) = view.cast::<ICoreWebView2_4>() {
            v.add_DownloadStarting(
                &DownloadStartingEventHandler::create(Box::new(|_, args| {
                    if let Some(args) = args {
                        args.SetCancel(true)?;
                    }
                    Ok(())
                })),
                &mut token,
            )?;
        }
    }
    Ok(())
}

#[cfg(target_env = "msvc")]
fn environment(
    profile: &HSTRING,
    callback: &ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler,
) -> WinResult<()> {
    // SAFETY: webview2-com statically links Microsoft's loader on MSVC.
    unsafe { CreateCoreWebView2EnvironmentWithOptions(PCWSTR::null(), profile, None, callback) }
}

#[cfg(not(target_env = "msvc"))]
fn environment(
    profile: &HSTRING,
    callback: &ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler,
) -> WinResult<()> {
    use std::{ffi::c_void, sync::OnceLock};
    use windows::Win32::System::LibraryLoader::{
        GetProcAddress, LOAD_LIBRARY_SEARCH_SYSTEM32, LoadLibraryExW,
    };
    use windows::core::{HRESULT, s};

    // On GNU, load the Microsoft redistributable lazily and explicitly. A
    // missing loader must leave the background server and tray operational.
    type Create = unsafe extern "system" fn(PCWSTR, PCWSTR, *mut c_void, *mut c_void) -> HRESULT;
    static CREATE: OnceLock<Option<Create>> = OnceLock::new();
    // SAFETY: use an absolute, executable-relative path, system dependencies
    // only, and the exact WebView2Loader ABI. The module stays loaded.
    unsafe {
        let create = CREATE
            .get_or_init(|| {
                let path = std::env::current_exe()
                    .ok()?
                    .with_file_name("WebView2Loader.dll");
                let module = LoadLibraryExW(
                    &HSTRING::from(path.as_os_str()),
                    None,
                    LOAD_LIBRARY_SEARCH_SYSTEM32,
                )
                .ok()?;
                let address =
                    GetProcAddress(module, s!("CreateCoreWebView2EnvironmentWithOptions"))?;
                Some(std::mem::transmute::<
                    unsafe extern "system" fn() -> isize,
                    Create,
                >(address))
            })
            .ok_or(Error::from(E_FAIL))?;
        create(
            PCWSTR::null(),
            PCWSTR(profile.as_ptr()),
            std::ptr::null_mut(),
            callback.as_raw(),
        )
        .ok()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allow_only_local_dashboard_and_limit_editor() {
        assert!(local_navigation(&format!("{}?native=1", crate::DASHBOARD)));
        assert!(local_navigation(&format!(
            "{}?native=1#limits",
            crate::DASHBOARD
        )));
        for uri in [
            crate::DASHBOARD.to_owned(),
            format!("{}api/bootstrap", crate::DASHBOARD),
            format!("{}&next=https://example.com", url(false)),
            STUDY.into(),
            "https://example.com/".into(),
            "file:///C:/".into(),
            "about:blank".into(),
        ] {
            assert!(!local_navigation(&uri));
        }
    }

    #[test]
    fn only_a_direct_study_click_can_open_a_browser() {
        assert!(study_link(STUDY, true));
        assert!(!study_link(STUDY, false));
        assert!(!study_link(&format!("{STUDY}other"), true));
        assert!(!study_link(&url(false), true));
    }

    #[test]
    fn frame_dimensions_follow_monitor_dpi() {
        assert_eq!(px(1040, 96), 1040);
        assert_eq!(px(1040, 144), 1560);
        assert_eq!(px(370, 192), 740);
    }
}
