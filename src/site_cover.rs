//! A non-activating panel covering only the browser's document, leaving its
//! controls accessible. Drop the panel on focus change or stale observations.
use crate::sites_windows::Document;
use std::{
    sync::{
        OnceLock,
        mpsc::{self, Receiver, Sender},
    },
    thread,
    time::{Duration, Instant},
};
use windows::{
    Win32::{
        Foundation::{COLORREF, HWND, LPARAM, LRESULT, RECT, WPARAM},
        Graphics::Gdi::*,
        System::LibraryLoader::GetModuleHandleW,
        UI::{HiDpi::*, WindowsAndMessaging::*},
    },
    core::w,
};

#[derive(Default)]
pub struct Cover {
    tx: Option<Sender<Option<Target>>>,
}
#[derive(Clone, Copy)]
struct Target {
    window: isize,
    rect: (i32, i32, i32, i32),
    time: Instant,
}
impl Cover {
    pub fn update(&mut self, doc: Option<&Document>) {
        let t = doc.map(|d| Target {
            window: d.window,
            rect: d.rect,
            time: Instant::now(),
        });
        if self.tx.is_none() && t.is_some() {
            let (tx, rx) = mpsc::channel();
            if thread::Builder::new()
                .name("site-cover".into())
                .spawn(move || run(rx))
                .is_ok()
            {
                self.tx = Some(tx);
            }
        }
        if self.tx.as_ref().is_some_and(|tx| tx.send(t).is_err()) {
            self.tx = None;
        }
    }
}

fn paint(hwnd: HWND) {
    // SAFETY: hwnd belongs to this thread, and each drawing resource is
    // deselected and released before returning from WM_PAINT.
    unsafe {
        let mut ps = PAINTSTRUCT::default();
        let dc = BeginPaint(hwnd, &mut ps);
        let mut rect = RECT::default();
        let _ = GetClientRect(hwnd, &mut rect);
        let bg = CreateSolidBrush(COLORREF(0x101210));
        FillRect(dc, &rect, bg);
        let _ = DeleteObject(bg.into());
        SetBkMode(dc, TRANSPARENT);
        let scale = GetDpiForWindow(hwnd).max(96) as i32;
        let y = rect.bottom / 2;
        let ru = GetUserDefaultUILanguage() & 0x3ff == 0x19;
        let heading = if ru {
            "Сайт заблокирован"
        } else {
            "Site blocked"
        };
        let hint = if ru {
            "Нажмите здесь, чтобы открыть таймер и взять паузу"
        } else {
            "Click to open the timer and take a break"
        };
        for (text, offset, size, color, weight) in [
            ("Touch Grass!", -62, 21, 0x8df5ad, 650),
            (heading, -18, 32, 0xf5f6f5, 650),
            (hint, 36, 16, 0xacb5b0, 400),
        ] {
            let font = CreateFontW(
                -size * scale / 96,
                0,
                0,
                0,
                weight,
                0,
                0,
                0,
                DEFAULT_CHARSET,
                OUT_DEFAULT_PRECIS,
                CLIP_DEFAULT_PRECIS,
                CLEARTYPE_QUALITY,
                0,
                w!("Segoe UI"),
            );
            let old = SelectObject(dc, font.into());
            SetTextColor(dc, COLORREF(color));
            let mut line = rect;
            line.top = y + offset * scale / 96;
            DrawTextW(
                dc,
                &mut text.encode_utf16().collect::<Vec<_>>(),
                &mut line,
                DT_CENTER | DT_NOPREFIX | DT_WORDBREAK,
            );
            SelectObject(dc, old);
            let _ = DeleteObject(font.into());
        }
        let _ = EndPaint(hwnd, &ps);
    }
}
#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetUserDefaultUILanguage() -> u16;
}

unsafe extern "system" fn handler(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    match msg {
        WM_PAINT => paint(hwnd),
        WM_MOUSEACTIVATE => return LRESULT(MA_NOACTIVATE as _),
        WM_LBUTTONUP => {
            let _ = open::that_detached(crate::DASHBOARD);
        }
        _ => return unsafe { DefWindowProcW(hwnd, msg, wp, lp) },
    }
    LRESULT(0)
}

fn run(rx: Receiver<Option<Target>>) {
    static REGISTERED: OnceLock<bool> = OnceLock::new();
    // SAFETY: A private thread owns the panel for its whole lifetime. We
    // never attach to, hook or send input to the browser's message loop.
    unsafe {
        let _ = SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let Ok(module) = GetModuleHandleW(None) else {
            return;
        };
        let class = w!("TouchGrass.SiteCover");
        let instance = module.into();
        if !REGISTERED.get_or_init(|| {
            RegisterClassW(&WNDCLASSW {
                lpfnWndProc: Some(handler),
                lpszClassName: class,
                hInstance: instance,
                hCursor: LoadCursorW(None, IDC_HAND).unwrap_or_default(),
                ..Default::default()
            }) != 0
        }) {
            return;
        }
        let Ok(panel) = CreateWindowExW(
            WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW,
            class,
            w!("Touch Grass!"),
            WS_POPUP,
            0,
            0,
            0,
            0,
            None,
            None,
            Some(instance),
            None,
        ) else {
            return;
        };
        let mut target = None;
        let mut shown = None;
        let mut msg = MSG::default();
        loop {
            match rx.recv_timeout(Duration::from_millis(32)) {
                Ok(t) => target = t,
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
                _ => {}
            }
            while let Ok(t) = rx.try_recv() {
                target = t;
            }
            while PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE).as_bool() {
                DispatchMessageW(&msg);
            }
            target = target.filter(|t| {
                t.time.elapsed() < Duration::from_secs(2)
                    && GetForegroundWindow().0 as isize == t.window
            });
            if let Some(t) = target {
                let (l, top, r, b) = t.rect;
                if shown != Some(t.rect)
                    && r > l
                    && b > top
                    && SetWindowPos(
                        panel,
                        Some(HWND_TOPMOST),
                        l,
                        top,
                        r - l,
                        b - top,
                        SWP_SHOWWINDOW | SWP_NOACTIVATE,
                    )
                    .is_ok()
                {
                    shown = Some(t.rect);
                    let _ = InvalidateRect(Some(panel), None, false);
                }
            } else if shown.take().is_some() {
                let _ = ShowWindow(panel, SW_HIDE);
            }
        }
        let _ = DestroyWindow(panel);
    }
}
