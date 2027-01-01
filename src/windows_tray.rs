//! A hidden top-level window receives Windows notification-area events.
//! Keep the tray and the native dashboard on the same STA thread.
mod window;

use std::{
    ffi::c_void,
    io,
    mem::{size_of, zeroed},
    ptr::null,
    sync::{
        OnceLock,
        atomic::{AtomicUsize, Ordering},
        mpsc,
    },
    thread,
    time::Duration,
};
use tokio::sync::oneshot;

type Handle = *mut c_void;
const WM_CLOSE: u32 = 0x10;
const WM_DESTROY: u32 = 2;
const WM_TRAY: u32 = 0x8001;
const WM_OPEN: u32 = 0x8002;
const WM_CONTEXTMENU: u32 = 0x7b;
const NIN_SELECT: u32 = 0x400;
const NIN_KEYSELECT: u32 = 0x401;
const OPEN_DASHBOARD: i32 = 1;
const EXIT: i32 = 2;
static TASKBAR_CREATED: OnceLock<u32> = OnceLock::new();
static TRAY: AtomicUsize = AtomicUsize::new(0);
const TRAY_CLASS: &str = "TouchGrass.Tray";

#[repr(C)]
struct WindowClass {
    style: u32,
    procedure: unsafe extern "system" fn(Handle, u32, usize, isize) -> isize,
    class_extra: i32,
    window_extra: i32,
    instance: Handle,
    icon: Handle,
    cursor: Handle,
    brush: Handle,
    menu: *const u16,
    name: *const u16,
}

#[repr(C)]
#[derive(Default)]
struct Point {
    x: i32,
    y: i32,
}

#[repr(C)]
struct Message {
    window: Handle,
    message: u32,
    wparam: usize,
    lparam: isize,
    time: u32,
    point: Point,
    private: u32,
}

#[repr(C)]
struct NotifyIcon {
    size: u32,
    window: Handle,
    id: u32,
    flags: u32,
    callback: u32,
    icon: Handle,
    tip: [u16; 128],
    state: u32,
    state_mask: u32,
    info: [u16; 256],
    version: u32,
    info_title: [u16; 64],
    info_flags: u32,
    guid: [u32; 4],
    balloon_icon: Handle,
}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetModuleHandleW(name: *const u16) -> Handle;
    fn GetUserDefaultUILanguage() -> u16;
    fn AttachConsole(pid: u32) -> i32;
}

#[link(name = "shell32")]
unsafe extern "system" {
    fn Shell_NotifyIconW(action: u32, data: *const NotifyIcon) -> i32;
}

#[link(name = "user32")]
unsafe extern "system" {
    fn RegisterWindowMessageW(name: *const u16) -> u32;
    fn RegisterClassW(class: *const WindowClass) -> u16;
    fn CreateWindowExW(
        ex_style: u32,
        class: *const u16,
        title: *const u16,
        style: u32,
        x: i32,
        y: i32,
        width: i32,
        height: i32,
        parent: Handle,
        menu: Handle,
        instance: Handle,
        param: *const c_void,
    ) -> Handle;
    fn DefWindowProcW(window: Handle, msg: u32, wp: usize, lp: isize) -> isize;
    fn GetMessageW(msg: *mut Message, window: Handle, min: u32, max: u32) -> i32;
    fn TranslateMessage(msg: *const Message) -> i32;
    fn DispatchMessageW(msg: *const Message) -> isize;
    fn PostMessageW(window: Handle, msg: u32, wp: usize, lp: isize) -> i32;
    fn PostQuitMessage(code: i32);
    fn DestroyWindow(window: Handle) -> i32;
    fn CreateIconFromResourceEx(
        data: *mut u8,
        size: u32,
        is_icon: i32,
        version: u32,
        width: i32,
        height: i32,
        flags: u32,
    ) -> Handle;
    fn DestroyIcon(icon: Handle) -> i32;
    fn GetCursorPos(point: *mut Point) -> i32;
    fn SetForegroundWindow(window: Handle) -> i32;
    fn CreatePopupMenu() -> Handle;
    fn AppendMenuW(menu: Handle, flags: u32, id: usize, text: *const u16) -> i32;
    fn TrackPopupMenu(
        menu: Handle,
        flags: u32,
        x: i32,
        y: i32,
        reserved: i32,
        owner: Handle,
        rect: *const c_void,
    ) -> i32;
    fn DestroyMenu(menu: Handle) -> i32;
    fn MessageBoxW(owner: Handle, text: *const u16, title: *const u16, flags: u32) -> i32;
}

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}

fn tray_title() -> String {
    format!("Touch Grass! Tray {}", crate::DASHBOARD)
}

/// All window access, including opening the limit editor, stays on the STA.
pub fn reopen(limits: bool) -> bool {
    let hwnd = TRAY.load(Ordering::Acquire) as Handle;
    // SAFETY: this message carries only a boolean, never a borrowed pointer.
    !hwnd.is_null() && unsafe { PostMessageW(hwnd, WM_OPEN, limits as usize, 0) != 0 }
}

pub fn exit_for_update() -> bool {
    let hwnd = TRAY.load(Ordering::Acquire) as Handle;
    // SAFETY: post the same message as Exit in our own tray menu.
    !hwnd.is_null() && unsafe { PostMessageW(hwnd, WM_CLOSE, 0, 0) != 0 }
}

/// A second interactive launch can transfer foreground activation to the
/// first instance. Match its dashboard address as well as its window class.
pub fn open_existing() -> bool {
    use windows::Win32::UI::WindowsAndMessaging::{
        AllowSetForegroundWindow, FindWindowW, GetWindowThreadProcessId,
    };
    use windows::core::HSTRING;
    // SAFETY: the title and class are owned strings. Only a fixed message
    // with no payload crosses the process boundary.
    unsafe {
        let Ok(hwnd) = FindWindowW(&HSTRING::from(TRAY_CLASS), &HSTRING::from(tray_title())) else {
            return false;
        };
        let mut pid = 0;
        if GetWindowThreadProcessId(hwnd, Some(&mut pid)) == 0 || pid == 0 {
            return false;
        }
        let _ = AllowSetForegroundWindow(pid);
        PostMessageW(hwnd.0, WM_OPEN, 0, 0) != 0
    }
}

fn label(english: &'static str, russian: &'static str) -> &'static str {
    // SAFETY: this query has no arguments or prerequisites.
    if unsafe { GetUserDefaultUILanguage() } & 0x3ff == 0x19 {
        russian
    } else {
        english
    }
}

pub fn attach_console() {
    // SAFETY: ATTACH_PARENT_PROCESS requests the invoking console if one exists.
    unsafe {
        AttachConsole(u32::MAX);
    }
}

pub fn report_error(error: &io::Error) {
    // SAFETY: both UTF-16 buffers live until MessageBoxW returns.
    unsafe {
        MessageBoxW(
            std::ptr::null_mut(),
            wide(&error.to_string()).as_ptr(),
            wide("Touch Grass!").as_ptr(),
            0x10,
        );
    }
}

fn icon_data(window: Handle) -> NotifyIcon {
    // SAFETY: all fields are integral values, arrays or nullable native handles.
    let mut data: NotifyIcon = unsafe { zeroed() };
    data.size = size_of::<NotifyIcon>() as u32;
    data.window = window;
    data.id = 1;
    data
}

fn add_icon(window: Handle) -> bool {
    const NIM_ADD: u32 = 0;
    const NIM_SETVERSION: u32 = 4;
    let mut data = icon_data(window);
    data.callback = WM_TRAY;
    data.flags = 1 | 2 | 4 | 0x80; // message, icon, tooltip and NIF_SHOWTIP
    let tip = label("Touch Grass! · Running", "Touch Grass! · Работает");
    for (out, ch) in data.tip.iter_mut().zip(tip.encode_utf16()) {
        *out = ch;
    }
    // Vista and newer support PNG icon resources. Use a private, writable,
    // DWORD-aligned buffer as required by CreateIconFromResourceEx.
    const PNG: &[u8] = include_bytes!("../extension/icon-32.png");
    #[repr(align(4))]
    struct Resource([u8; PNG.len()]);
    let mut resource = Resource(*include_bytes!("../extension/icon-32.png"));
    // SAFETY: the initialized buffers survive all calls. Shell copies the icon.
    unsafe {
        data.icon = CreateIconFromResourceEx(
            resource.0.as_mut_ptr(),
            PNG.len() as u32,
            1,
            0x00030000,
            32,
            32,
            0,
        );
        if data.icon.is_null() {
            return false;
        }
        let added = Shell_NotifyIconW(NIM_ADD, &data) != 0;
        if added {
            data.version = 4;
            Shell_NotifyIconW(NIM_SETVERSION, &data);
        }
        DestroyIcon(data.icon);
        added
    }
}

fn context_menu(window: Handle) -> i32 {
    const MF_SEPARATOR: u32 = 0x800;
    const TPM_RIGHTBUTTON: u32 = 2;
    const TPM_RETURNCMD: u32 = 0x100;
    let open = wide(label("Open dashboard", "Открыть панель"));
    let exit = wide(label("Exit", "Выход"));
    let mut point = Point::default();
    // SAFETY: user32 owns the current window. The menu and its strings
    // stay alive until tracking finishes, including on cancellation.
    unsafe {
        let menu = CreatePopupMenu();
        if menu.is_null() {
            return 0;
        }
        AppendMenuW(menu, 0, OPEN_DASHBOARD as usize, open.as_ptr());
        AppendMenuW(menu, MF_SEPARATOR, 0, null());
        AppendMenuW(menu, 0, EXIT as usize, exit.as_ptr());
        GetCursorPos(&mut point);
        SetForegroundWindow(window);
        let action = TrackPopupMenu(
            menu,
            TPM_RIGHTBUTTON | TPM_RETURNCMD,
            point.x,
            point.y,
            0,
            window,
            null(),
        );
        PostMessageW(window, 0, 0, 0);
        DestroyMenu(menu);
        action
    }
}

unsafe extern "system" fn window_proc(window: Handle, msg: u32, wp: usize, lp: isize) -> isize {
    // SAFETY: called by user32 on the owning thread. Default messages are
    // forwarded unchanged. WM_CLOSE destroys the window through DefWindowProcW.
    unsafe {
        match msg {
            WM_OPEN => window::show(wp == 1),
            WM_TRAY => {
                let action = match lp as u32 & 0xffff {
                    NIN_SELECT | NIN_KEYSELECT => OPEN_DASHBOARD,
                    WM_CONTEXTMENU => context_menu(window),
                    _ => 0,
                };
                match action {
                    OPEN_DASHBOARD => {
                        reopen(false);
                    }
                    EXIT => {
                        PostMessageW(window, WM_CLOSE, 0, 0);
                    }
                    _ => {}
                }
            }
            WM_DESTROY => {
                TRAY.store(0, Ordering::Release);
                window::shutdown();
                Shell_NotifyIconW(2, &icon_data(window)); // NIM_DELETE
                PostQuitMessage(0);
            }
            m if TASKBAR_CREATED.get() == Some(&m) => {
                add_icon(window);
            }
            _ => return DefWindowProcW(window, msg, wp, lp),
        }
    }
    0
}

fn run(started: mpsc::SyncSender<usize>) -> io::Result<()> {
    use std::ptr::null_mut;
    let _apartment = window::initialize()?;
    let name = wide(TRAY_CLASS);
    // SAFETY: class names remain alive for the lifetime of the window. Only
    // this thread dispatches messages or destroys the window.
    unsafe {
        let message = RegisterWindowMessageW(wide("TaskbarCreated").as_ptr());
        if message != 0 {
            let _ = TASKBAR_CREATED.set(message);
        }
        let instance = GetModuleHandleW(null());
        let class = WindowClass {
            style: 0,
            procedure: window_proc,
            class_extra: 0,
            window_extra: 0,
            instance,
            icon: null_mut(),
            cursor: null_mut(),
            brush: null_mut(),
            menu: null(),
            name: name.as_ptr(),
        };
        if RegisterClassW(&class) == 0 {
            return Err(io::Error::last_os_error());
        }
        let window = CreateWindowExW(
            0,
            name.as_ptr(),
            wide(&tray_title()).as_ptr(),
            0,
            0,
            0,
            0,
            0,
            null_mut(),
            null_mut(),
            instance,
            null(),
        );
        if window.is_null() {
            return Err(io::Error::last_os_error());
        }
        // Explorer can still be starting when launched from the Startup folder.
        for attempt in 0..20 {
            if add_icon(window) {
                break;
            }
            if attempt == 19 {
                DestroyWindow(window);
                return Err(io::Error::other(
                    "Could not add Touch Grass! to the notification area.",
                ));
            }
            thread::sleep(Duration::from_millis(250));
        }
        TRAY.store(window as usize, Ordering::Release);
        if started.send(window as usize).is_err() {
            DestroyWindow(window);
            return Ok(());
        }
        let mut msg: Message = zeroed();
        loop {
            match GetMessageW(&mut msg, null_mut(), 0, 0) {
                -1 => {
                    let error = io::Error::last_os_error();
                    DestroyWindow(window);
                    return Err(error);
                }
                0 => return Ok(()),
                _ => {
                    TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
            }
        }
    }
}

pub struct Tray {
    window: usize,
    thread: Option<thread::JoinHandle<io::Result<()>>>,
    exit: oneshot::Receiver<()>,
}

fn join(handle: thread::JoinHandle<io::Result<()>>) -> io::Result<()> {
    handle
        .join()
        .map_err(|_| io::Error::other("Windows tray thread failed"))?
}

pub fn start() -> io::Result<Tray> {
    let (tx, rx) = mpsc::sync_channel(1);
    let (done, exit) = oneshot::channel();
    let handle = thread::Builder::new().name("tray".into()).spawn(move || {
        let result = run(tx);
        let _ = done.send(());
        result
    })?;
    let Ok(window) = rx.recv() else {
        join(handle)?;
        return Err(io::Error::other("Windows tray closed during startup"));
    };
    Ok(Tray {
        window,
        thread: Some(handle),
        exit,
    })
}

impl Tray {
    pub async fn wait(mut self) -> io::Result<()> {
        let _ = (&mut self.exit).await;
        join(self.thread.take().unwrap())
    }
}

impl Drop for Tray {
    fn drop(&mut self) {
        if let Some(thread) = self.thread.take() {
            // SAFETY: post only the close message to the tray's own HWND.
            if !thread.is_finished() {
                unsafe {
                    PostMessageW(self.window as Handle, WM_CLOSE, 0, 0);
                }
            }
            let _ = thread.join();
        }
    }
}

#[cfg(all(test, target_pointer_width = "64"))]
mod tests {
    use super::*;
    #[test]
    fn x64_win32_layouts() {
        assert_eq!(size_of::<NotifyIcon>(), 976);
        assert_eq!(size_of::<WindowClass>(), 72);
        assert_eq!(size_of::<Message>(), 48);
    }
}
