//! AppKit lives on the initial thread. The Tokio server can only enqueue
//! a fixed "open" or "edit the daily limit" action on the main queue.

use std::cell::Cell;
use std::ffi::{CStr, c_char, c_void};
use std::io;
use std::ptr;
use std::sync::atomic::{AtomicBool, Ordering};

const HOME: &CStr = c"http://127.0.0.1:38765/?native=1";
const LIMITS: &CStr = c"http://127.0.0.1:38765/?native=1#limits";
const STUDY: &CStr = c"https://datareportal.com/reports/digital-2025-july-global-statshot/";
type Id = *mut c_void;
const NIL: Id = ptr::null_mut();

// Objective-C BOOL is a signed char on Intel macOS and C bool on Apple silicon.
#[cfg(target_arch = "aarch64")]
type Bool = bool;
#[cfg(target_arch = "x86_64")]
type Bool = i8;
const YES: Bool = true as Bool;
const NO: Bool = false as Bool;

#[repr(C)]
#[derive(Clone, Copy)]
struct Size {
    width: f64,
    height: f64,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct Rect {
    x: f64,
    y: f64,
    size: Size,
}

const FRAME: Rect = Rect {
    x: 0.0,
    y: 0.0,
    size: Size {
        width: 750.0,
        height: 740.0,
    },
};

#[link(name = "AppKit", kind = "framework")]
#[link(name = "Foundation", kind = "framework")]
unsafe extern "C" {
    static NSAppearanceNameDarkAqua: Id;
}

#[link(name = "WebKit", kind = "framework")]
unsafe extern "C" {
    // Take the address of the class object. A direct reference also keeps
    // WebKit linked under dead code stripping.
    #[link_name = "OBJC_CLASS_$_WKWebView"]
    static WEB_VIEW_CLASS: u8;
}

#[link(name = "objc")]
unsafe extern "C" {
    fn objc_getClass(name: *const c_char) -> Id;
    fn objc_allocateClassPair(parent: Id, name: *const c_char, bytes: usize) -> Id;
    fn objc_registerClassPair(class: Id);
    fn class_addMethod(class: Id, name: Id, imp: *const c_void, types: *const c_char) -> Bool;
    fn sel_registerName(name: *const c_char) -> Id;
    fn objc_msgSend();
}

unsafe extern "C" {
    fn pthread_main_np() -> i32;
    static _dispatch_main_q: u8;
    fn dispatch_async_f(queue: *const c_void, context: Id, work: extern "C" fn(Id));
}

fn class(name: &CStr) -> Id {
    unsafe { objc_getClass(name.as_ptr()) }
}

fn sel(name: &CStr) -> Id {
    unsafe { sel_registerName(name.as_ptr()) }
}

// objc_msgSend must use the exact non-variadic prototype for each selector,
// especially for NSRect arguments on Apple silicon. No struct returns here.
macro_rules! msg {
    ($result:ty, $receiver:expr, $name:expr $(, $ty:ty => $value:expr)* $(,)?) => {{
        let send: extern "C" fn(Id, Id $(, $ty)*) -> $result =
            unsafe { std::mem::transmute(objc_msgSend as unsafe extern "C" fn()) };
        send($receiver, sel($name) $(, $value)*)
    }};
}

fn string(value: &CStr) -> Id {
    msg!(Id, class(c"NSString"), c"stringWithUTF8String:", *const c_char => value.as_ptr())
}

fn get(object: Id, name: &CStr) -> Id {
    msg!(Id, object, name)
}

fn set(object: Id, name: &CStr, value: Id) {
    msg!((), object, name, Id => value);
}

fn release(object: Id) {
    msg!((), object, c"release");
}

#[derive(Clone, Copy)]
struct Panel {
    app: Id,
    window: Id,
    delegate: Id,
}

thread_local! {
    static PANEL: Cell<Option<Panel>> = const { Cell::new(None) };
    // Borrowed from NSWindow until windowWillClose:. Never sent to worker threads.
    static VIEW: Cell<Id> = const { Cell::new(NIL) };
    static EDIT_AFTER_LOAD: Cell<bool> = const { Cell::new(false) };
}
static READY: AtomicBool = AtomicBool::new(false);

fn load(view: Id, limits: bool) {
    let address = string(if limits { LIMITS } else { HOME });
    let url = msg!(Id, class(c"NSURL"), c"URLWithString:", Id => address);
    let request = msg!(Id, class(c"NSURLRequest"), c"requestWithURL:", Id => url);
    msg!(Id, view, c"loadRequest:", Id => request);
}

fn edit_limit(view: Id) {
    // The dashboard also consumes this fragment after its first state reply.
    let script = string(c"document.querySelector('dialog[open]')?.close();location.hash='limits'");
    msg!((), view, c"evaluateJavaScript:completionHandler:", Id => script, Id => NIL);
}

impl Panel {
    fn attach_view(self, limits: bool) -> bool {
        let config = get(class(c"WKWebViewConfiguration"), c"new");
        let preferences = get(config, c"preferences");
        msg!((), preferences, c"setJavaScriptCanOpenWindowsAutomatically:", Bool => NO);
        let allocated = get((&raw const WEB_VIEW_CLASS).cast_mut().cast(), c"alloc");
        let view =
            msg!(Id, allocated, c"initWithFrame:configuration:", Rect => FRAME, Id => config);
        release(config);
        if view.is_null() {
            return false;
        }
        set(view, c"setNavigationDelegate:", self.delegate);
        set(view, c"setUIDelegate:", self.delegate);
        set(
            view,
            c"setUnderPageBackgroundColor:",
            get(class(c"NSColor"), c"windowBackgroundColor"),
        );
        set(self.window, c"setContentView:", view);
        release(view); // The window now owns the web view.
        VIEW.set(view);
        load(view, limits);
        true
    }

    fn show(self, limits: bool) {
        let view = VIEW.get();
        if view.is_null() {
            if !self.attach_view(limits) {
                return;
            }
        } else if limits {
            if msg!(Bool, view, c"isLoading") == YES {
                EDIT_AFTER_LOAD.set(true);
            } else {
                edit_limit(view);
            }
        }
        if msg!(Bool, self.window, c"isMiniaturized") == YES {
            set(self.window, c"deminiaturize:", NIL);
        }
        set(self.window, c"makeKeyAndOrderFront:", NIL);
        msg!((), self.app, c"activateIgnoringOtherApps:", Bool => YES);
    }

    fn detach_view(self) {
        EDIT_AFTER_LOAD.set(false);
        let view = VIEW.replace(NIL);
        if view.is_null() {
            return;
        }
        set(view, c"setNavigationDelegate:", NIL);
        set(view, c"setUIDelegate:", NIL);
        msg!((), view, c"stopLoading");
        msg!(Bool, self.window, c"makeFirstResponder:", Id => NIL);
        set(self.window, c"setContentView:", NIL);
    }
}

extern "C" fn open_panel(_: Id) {
    if let Some(panel) = PANEL.get() {
        panel.show(false);
    }
}

extern "C" fn open_limits(_: Id) {
    if let Some(panel) = PANEL.get() {
        panel.show(true);
    }
}

/// Called by the host. A headless instance has no AppKit loop to service a request.
pub fn reopen(limits: bool) -> bool {
    if !READY.load(Ordering::Acquire) {
        return false;
    }
    let work = if limits { open_limits } else { open_panel };
    unsafe { dispatch_async_f((&raw const _dispatch_main_q).cast(), NIL, work) };
    true
}

extern "C" fn show_panel(_: Id, _: Id, _: Id) {
    open_panel(NIL);
}

extern "C" fn show_limits(_: Id, _: Id, _: Id) {
    open_limits(NIL);
}

extern "C" fn dock_reopen(_: Id, _: Id, _: Id, _: Bool) -> Bool {
    open_panel(NIL);
    NO // Already handled, including minimized windows.
}

extern "C" fn keep_running(_: Id, _: Id, _: Id) -> Bool {
    NO
}

extern "C" fn will_close(_: Id, _: Id, _: Id) {
    if let Some(panel) = PANEL.get() {
        panel.detach_view();
    }
}

extern "C" fn did_finish(_: Id, _: Id, view: Id, _: Id) {
    if view == VIEW.get() && EDIT_AFTER_LOAD.replace(false) {
        edit_limit(view);
    }
}

extern "C" fn content_terminated(_: Id, _: Id, view: Id) {
    if view == VIEW.get() {
        load(view, false);
    }
}

// Prefix of Apple's block ABI. WebKit supplies a non-null block and requires
// exactly one decision. Invoke it synchronously without retaining the block.
#[repr(C)]
struct Decision {
    isa: Id,
    flags: i32,
    reserved: i32,
    invoke: unsafe extern "C" fn(*mut Decision, isize),
}

fn decide(handler: *mut Decision, allow: bool) {
    // Both WKNavigationActionPolicy and WKNavigationResponsePolicy use
    // NSInteger with Cancel = 0 and Allow = 1.
    unsafe { ((*handler).invoke)(handler, isize::from(allow)) }
}

fn equals(value: Id, expected: &CStr) -> bool {
    msg!(Bool, value, c"isEqualToString:", Id => string(expected)) == YES
}

fn dashboard(url: Id) -> bool {
    let address = get(url, c"absoluteString");
    equals(address, HOME) || equals(address, LIMITS)
}

fn open_study(action: Id) {
    let url = get(get(action, c"request"), c"URL");
    if msg!(isize, action, c"navigationType") == 0 // WKNavigationTypeLinkActivated
        && msg!(Bool, get(action, c"sourceFrame"), c"isMainFrame") == YES
        && equals(get(url, c"absoluteString"), STUDY)
    {
        let workspace = get(class(c"NSWorkspace"), c"sharedWorkspace");
        msg!(Bool, workspace, c"openURL:", Id => url);
    }
}

extern "C" fn navigation(_: Id, _: Id, view: Id, action: Id, handler: *mut Decision) {
    let request = get(action, c"request");
    let target = get(action, c"targetFrame");
    let allow = view == VIEW.get()
        && msg!(Bool, target, c"isMainFrame") == YES
        && equals(get(request, c"HTTPMethod"), c"GET")
        && dashboard(get(request, c"URL"));
    if !allow && view == VIEW.get() {
        open_study(action);
    }
    decide(handler, allow);
}

extern "C" fn response(_: Id, _: Id, view: Id, response: Id, handler: *mut Decision) {
    // Re-check the final URL in case a navigation was redirected.
    let allow = view == VIEW.get()
        && msg!(Bool, response, c"isForMainFrame") == YES
        && dashboard(get(get(response, c"response"), c"URL"));
    decide(handler, allow);
}

extern "C" fn new_window(_: Id, _: Id, view: Id, _: Id, action: Id, _: Id) -> Id {
    if view == VIEW.get() {
        open_study(action);
    }
    NIL
}

fn make_delegate() -> io::Result<Id> {
    let class = unsafe {
        objc_allocateClassPair(class(c"NSObject"), c"TouchGrassWindowDelegate".as_ptr(), 0)
    };
    if class.is_null() {
        return Err(io::Error::other("Could not register the AppKit delegate"));
    }
    let method = |name: &CStr, imp: *const c_void, signature: &CStr| {
        if unsafe { class_addMethod(class, sel(name), imp, signature.as_ptr()) } == NO {
            return Err(io::Error::other("Could not register a window callback"));
        }
        Ok(())
    };
    let arm = cfg!(target_arch = "aarch64");
    method(c"applicationDidFinishLaunching:", show_panel as _, c"v@:@")?;
    method(
        c"applicationShouldHandleReopen:hasVisibleWindows:",
        dock_reopen as _,
        if arm { c"B@:@B" } else { c"c@:@c" },
    )?;
    method(
        c"applicationShouldTerminateAfterLastWindowClosed:",
        keep_running as _,
        if arm { c"B@:@" } else { c"c@:@" },
    )?;
    method(c"windowWillClose:", will_close as _, c"v@:@")?;
    method(c"showPanel:", show_panel as _, c"v@:@")?;
    method(c"showLimits:", show_limits as _, c"v@:@")?;
    method(
        c"webView:decidePolicyForNavigationAction:decisionHandler:",
        navigation as _,
        c"v@:@@@?",
    )?;
    method(
        c"webView:decidePolicyForNavigationResponse:decisionHandler:",
        response as _,
        c"v@:@@@?",
    )?;
    method(
        c"webView:createWebViewWithConfiguration:forNavigationAction:windowFeatures:",
        new_window as _,
        c"@@:@@@@",
    )?;
    method(c"webView:didFinishNavigation:", did_finish as _, c"v@:@@")?;
    method(
        c"webViewWebContentProcessDidTerminate:",
        content_terminated as _,
        c"v@:@",
    )?;
    unsafe { objc_registerClassPair(class) };
    let delegate = get(class, c"new");
    if delegate.is_null() {
        return Err(io::Error::other("Could not allocate the window delegate"));
    }
    Ok(delegate)
}

fn submenu(bar: Id, title: &CStr) -> Id {
    let item = get(class(c"NSMenuItem"), c"new");
    let menu = get(class(c"NSMenu"), c"new");
    let title = string(title);
    set(item, c"setTitle:", title);
    set(menu, c"setTitle:", title);
    set(bar, c"addItem:", item);
    set(item, c"setSubmenu:", menu);
    release(item);
    release(menu); // Retained by the item.
    menu
}

fn command(menu: Id, title: &CStr, action: &CStr, key: &CStr) -> Id {
    msg!(
        Id, menu, c"addItemWithTitle:action:keyEquivalent:",
        Id => string(title), Id => sel(action), Id => string(key),
    )
}

fn separator(menu: Id) {
    set(
        menu,
        c"addItem:",
        get(class(c"NSMenuItem"), c"separatorItem"),
    );
}

fn install_menus(panel: Panel) {
    let bar = get(class(c"NSMenu"), c"new");
    let app = submenu(bar, c"Touch Grass!");
    let show = command(app, c"Show Dashboard", c"showPanel:", c"1");
    let limits = command(app, c"Daily Limit…", c"showLimits:", c",");
    set(show, c"setTarget:", panel.delegate);
    set(limits, c"setTarget:", panel.delegate);
    separator(app);
    command(app, c"Hide Touch Grass!", c"hide:", c"h");
    command(app, c"Quit Touch Grass!", c"terminate:", c"q");
    let edit = submenu(bar, c"Edit");
    command(edit, c"Undo", c"undo:", c"z");
    let redo = command(edit, c"Redo", c"redo:", c"z");
    msg!((), redo, c"setKeyEquivalentModifierMask:", usize => (1 << 20) | (1 << 17));
    separator(edit);
    command(edit, c"Cut", c"cut:", c"x");
    command(edit, c"Copy", c"copy:", c"c");
    command(edit, c"Paste", c"paste:", c"v");
    command(edit, c"Select All", c"selectAll:", c"a");
    let window = submenu(bar, c"Window");
    command(window, c"Minimize", c"performMiniaturize:", c"m");
    command(window, c"Zoom", c"performZoom:", c"");
    command(window, c"Close", c"performClose:", c"w");
    set(panel.app, c"setMainMenu:", bar);
    set(panel.app, c"setWindowsMenu:", window);
    release(bar);
}

fn run_app() -> io::Result<()> {
    let app = get(class(c"NSApplication"), c"sharedApplication");
    if app.is_null() || msg!(Bool, app, c"setActivationPolicy:", isize => 0) == NO {
        return Err(io::Error::other("Could not activate Touch Grass!"));
    }
    let delegate = make_delegate()?;
    let allocated = get(class(c"NSWindow"), c"alloc");
    let window = msg!(
        Id, allocated, c"initWithContentRect:styleMask:backing:defer:",
        Rect => FRAME, usize => 15, usize => 2, Bool => NO,
    );
    if window.is_null() {
        release(delegate);
        return Err(io::Error::other("Could not allocate a dashboard window"));
    }
    let panel = Panel {
        app,
        window,
        delegate,
    };
    let appearance = msg!(Id, class(c"NSAppearance"), c"appearanceNamed:", Id => unsafe { NSAppearanceNameDarkAqua });
    set(window, c"setAppearance:", appearance);
    set(window, c"setTitle:", string(c"Touch Grass!"));
    msg!((), window, c"setContentMinSize:", Size => Size { width: 380.0, height: 480.0 });
    msg!((), window, c"setReleasedWhenClosed:", Bool => NO);
    msg!((), window, c"setRestorable:", Bool => NO);
    msg!((), window, c"center");
    msg!(Bool, window, c"setFrameAutosaveName:", Id => string(c"TouchGrassDashboard"));
    if !panel.attach_view(false) {
        release(window);
        release(delegate);
        return Err(io::Error::other("Could not create the dashboard WebView"));
    }
    PANEL.set(Some(panel));
    set(window, c"setDelegate:", delegate);
    set(app, c"setDelegate:", delegate);
    install_menus(panel);
    READY.store(true, Ordering::Release);
    msg!((), app, c"run");
    READY.store(false, Ordering::Release);
    PANEL.set(None);
    panel.detach_view();
    set(window, c"setDelegate:", NIL);
    set(app, c"setDelegate:", NIL);
    release(window);
    release(delegate);
    Ok(())
}

pub fn run() -> io::Result<()> {
    if unsafe { pthread_main_np() } == 0 {
        return Err(io::Error::other("AppKit needs the macOS main thread"));
    }
    let pool = get(class(c"NSAutoreleasePool"), c"new");
    let result = run_app();
    msg!((), pool, c"drain");
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn navigation_matches_the_two_native_urls_only() {
        // Exercise Foundation URL normalization on both macOS CI runners
        // without creating an application, a window or a network request.
        let pool = get(class(c"NSAutoreleasePool"), c"new");
        let url = |value| msg!(Id, class(c"NSURL"), c"URLWithString:", Id => string(value));
        assert!(dashboard(url(HOME)));
        assert!(dashboard(url(LIMITS)));
        for address in [
            STUDY,
            c"http://127.0.0.1:38765/api/bootstrap",
            c"http://127.0.0.1:38766/?native=1",
            c"http://127.0.0.1:38765/?native=1&extra=1",
            c"http://127.0.0.1:38765@other.example/?native=1",
            c"file:///tmp/index.html",
            c"about:blank",
        ] {
            assert!(!dashboard(url(address)));
        }
        msg!((), pool, c"drain");
    }
}
