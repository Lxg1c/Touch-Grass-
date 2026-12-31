//! Single dashboard on the notification-area STA. All coordinates handed
//! to the shared UI are logical pixels. Only this renderer handles DPI.
use crate::native::{Align, Draw, Event, Key, Rect, Ui};
use std::{
    cell::{Cell, RefCell},
    io,
    ptr::null_mut,
    rc::Rc,
};
use windows::{
    Win32::{
        Foundation::{COLORREF, HGLOBAL, HINSTANCE, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM},
        Graphics::{
            Dwm::{
                DWMWA_BORDER_COLOR, DWMWA_CAPTION_COLOR, DWMWA_TEXT_COLOR,
                DWMWA_USE_IMMERSIVE_DARK_MODE, DwmSetWindowAttribute,
            },
            Gdi::{
                BeginPaint, BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, CreateSolidBrush,
                DeleteDC, DeleteObject, EndPaint, GetMonitorInfoW, HBITMAP, HDC, HGDIOBJ,
                InvalidateRect, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromPoint,
                PAINTSTRUCT, SRCCOPY, SelectObject,
            },
            GdiPlus as gp,
        },
        System::{
            Com::{COINIT_APARTMENTTHREADED, CoInitializeEx, CoUninitialize},
            DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard},
            LibraryLoader::GetModuleHandleW,
            Memory::{GlobalLock, GlobalSize, GlobalUnlock},
        },
        UI::{
            HiDpi::{
                AdjustWindowRectExForDpi, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2,
                GetDpiForWindow, SetThreadDpiAwarenessContext,
            },
            Input::KeyboardAndMouse::*,
            WindowsAndMessaging::*,
        },
    },
    core::{Error, PCWSTR, Result as WinResult, w},
};

const CLASS: PCWSTR = w!("TouchGrass.Window");
const TICK: usize = 1;
const MOUSE_LEAVE: u32 = 0x02a3;

thread_local! {
    static CURRENT: RefCell<Option<Rc<Window>>> = const { RefCell::new(None) };
    static REGISTERED: Cell<bool> = const { Cell::new(false) };
}

pub(super) struct Apartment;

pub(super) fn initialize() -> io::Result<Apartment> {
    // SAFETY: this new thread owns both Windows message loops.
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
        // SAFETY: balances the successful call in initialize().
        unsafe { CoUninitialize() };
    }
}

struct Graphics(usize);

impl Graphics {
    fn start() -> io::Result<Self> {
        let options = gp::GdiplusStartupInput {
            GdiplusVersion: 1,
            SuppressExternalCodecs: true.into(),
            ..Default::default()
        };
        let mut token = 0;
        // SAFETY: the initialized options and output token are live for the call.
        if unsafe { gp::GdiplusStartup(&mut token, &options, null_mut()) } != gp::Ok {
            return Err(io::Error::other("Could not start GDI+"));
        }
        Ok(Self(token))
    }
}

impl Drop for Graphics {
    fn drop(&mut self) {
        // SAFETY: the backing bitmap and all fonts have already been released.
        unsafe { gp::GdiplusShutdown(self.0) };
    }
}

struct Window {
    hwnd: HWND,
    ui: RefCell<Ui>,
    canvas: RefCell<Option<Canvas>>,
    dirty: Cell<bool>,
    tracking: Cell<bool>,
    pressed: Cell<bool>,
    hand: Cell<bool>,
    surrogate: Cell<Option<u16>>,
    interval: Cell<u32>,
    // Drop last. The tray alone has no outstanding GDI+ objects.
    _graphics: Graphics,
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

pub(super) fn show(limits: bool) {
    if let Some(window) = current() {
        window.activate();
        if limits {
            window.send(Event::Limits);
        }
        return;
    }
    let Ok(graphics) = Graphics::start().inspect_err(super::report_error) else {
        return;
    };
    let hwnd = match create_frame() {
        Ok(hwnd) => hwnd,
        Err(error) => {
            super::report_error(&io::Error::other(error));
            return;
        }
    };
    let window = Rc::new(Window {
        hwnd,
        ui: RefCell::new(Ui::new(super::label("en", "ru"), limits)),
        canvas: RefCell::new(None),
        dirty: Cell::new(true),
        tracking: Cell::new(false),
        pressed: Cell::new(false),
        hand: Cell::new(false),
        surrogate: Cell::new(None),
        interval: Cell::new(0),
        _graphics: graphics,
    });
    CURRENT.with_borrow_mut(|current| *current = Some(window.clone()));
    window.activate();
    window.invalidate();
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

fn outer_size(w: i32, h: i32, dpi: u32) -> (i32, i32) {
    let mut bounds = RECT {
        right: px(w, dpi),
        bottom: px(h, dpi),
        ..Default::default()
    };
    // SAFETY: ask Windows for the non-client area for this exact style and scale.
    unsafe {
        let _ = AdjustWindowRectExForDpi(
            &mut bounds,
            WS_OVERLAPPEDWINDOW,
            false,
            Default::default(),
            dpi,
        );
    }
    (bounds.right - bounds.left, bounds.bottom - bounds.top)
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
        let (desired_w, desired_h) = outer_size(1024, 805, dpi);
        let width = (work.right - work.left - px(32, dpi)).min(desired_w);
        let height = (work.bottom - work.top - px(32, dpi)).min(desired_h);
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

fn keyboard(key: VIRTUAL_KEY, ctrl: bool, shift: bool) -> Option<Key> {
    Some(match key {
        VK_ESCAPE => Key::Escape,
        VK_RETURN => Key::Enter,
        VK_TAB if shift => Key::BackTab,
        VK_TAB => Key::Tab,
        VK_BACK => Key::Backspace,
        VK_DELETE => Key::Delete,
        VK_UP => Key::Up,
        VK_DOWN => Key::Down,
        VK_LEFT => Key::Left,
        VK_RIGHT => Key::Right,
        VK_HOME => Key::Home,
        VK_END => Key::End,
        VK_SPACE => Key::Space,
        VK_A if ctrl => Key::SelectAll,
        _ => return None,
    })
}

fn paste(hwnd: HWND) -> Option<String> {
    // SAFETY: invoked only on Ctrl+V. Limit the read, observe the allocation
    // size and copy the Unicode text before unlocking the clipboard handle.
    unsafe {
        if GetForegroundWindow() != hwnd || OpenClipboard(Some(hwnd)).is_err() {
            return None;
        }
        let text = GetClipboardData(13 /* CF_UNICODETEXT */)
            .ok()
            .and_then(|handle| {
                let allocation = HGLOBAL(handle.0);
                let len = (GlobalSize(allocation) / 2).min(8192);
                if len == 0 {
                    return None;
                }
                let ptr = GlobalLock(allocation).cast::<u16>();
                if ptr.is_null() {
                    return None;
                }
                let units = std::slice::from_raw_parts(ptr, len);
                let end = units.iter().position(|ch| *ch == 0).unwrap_or(units.len());
                let text = String::from_utf16_lossy(&units[..end]);
                let _ = GlobalUnlock(allocation);
                Some(text)
            });
        let _ = CloseClipboard();
        text
    }
}

fn executable(hwnd: HWND) -> Option<String> {
    use windows::Win32::UI::Controls::Dialogs::*;
    use windows::core::PWSTR;
    let mut buffer = vec![0u16; 32768];
    let mut dialog = OPENFILENAMEW {
        lStructSize: size_of::<OPENFILENAMEW>() as u32,
        hwndOwner: hwnd,
        lpstrFile: PWSTR(buffer.as_mut_ptr()),
        nMaxFile: buffer.len() as u32,
        lpstrFilter: w!("Windows (*.exe)\0*.exe\0"),
        nFilterIndex: 1,
        Flags: OFN_EXPLORER
            | OFN_FILEMUSTEXIST
            | OFN_PATHMUSTEXIST
            | OFN_NOCHANGEDIR
            | OFN_DONTADDTORECENT
            | OFN_HIDEREADONLY,
        ..Default::default()
    };
    // SAFETY: the dialog owns no buffers after the modal call returns. Only
    // the file name is passed to the rules editor, never the selected path.
    if !unsafe { GetOpenFileNameW(&mut dialog) }.as_bool() {
        return None;
    }
    let leaf = buffer.get(dialog.nFileOffset as usize..)?;
    let end = leaf.iter().position(|ch| *ch == 0)?;
    let name = String::from_utf16(&leaf[..end]).ok()?;
    (name.to_ascii_lowercase().ends_with(".exe") && !name.contains(['\\', '/'])).then_some(name)
}

fn coords(lp: LPARAM, scale: f32) -> (f32, f32) {
    (
        lp.0 as i16 as f32 / scale,
        (lp.0 >> 16) as i16 as f32 / scale,
    )
}

impl Window {
    fn activate(&self) {
        // SAFETY: the frame is owned by this thread. Preserve a maximized frame.
        unsafe {
            let mode = if IsIconic(self.hwnd).as_bool() {
                SW_RESTORE
            } else {
                SW_SHOW
            };
            let _ = ShowWindow(self.hwnd, mode);
            let _ = SetForegroundWindow(self.hwnd);
        }
        self.send(Event::Tick);
    }

    fn invalidate(&self) {
        self.dirty.set(true);
        // SAFETY: WM_PAINT fully replaces the frame, so no erasing is needed.
        unsafe {
            let _ = InvalidateRect(Some(self.hwnd), None, false);
        }
    }

    fn timer(&self, ms: u32) {
        // SAFETY: only this thread owns the timer. Do not restart the same
        // interval on every mouse move or rapid input can starve the clock.
        unsafe {
            let ms = if IsIconic(self.hwnd).as_bool() { 0 } else { ms };
            if self.interval.get() == ms {
                return;
            }
            if ms == 0 {
                let _ = KillTimer(Some(self.hwnd), TICK);
            } else if SetTimer(Some(self.hwnd), TICK, ms, None) == 0 {
                return;
            }
            self.interval.set(ms);
        }
    }

    fn cursor(&self) {
        let id = if self.hand.get() { IDC_HAND } else { IDC_ARROW };
        // SAFETY: these are shared system cursors, never freed by the app.
        unsafe {
            if let Ok(cursor) = LoadCursorW(None, id) {
                SetCursor(Some(cursor));
            }
        }
    }

    fn sync(&self, ui: &Ui) {
        self.timer(ui.interval_ms());
        let next = ui.pointer();
        if self.hand.replace(next) != next && self.tracking.get() {
            self.cursor();
        }
    }

    fn send(&self, event: Event) {
        let browse = {
            let Ok(mut ui) = self.ui.try_borrow_mut() else {
                return;
            };
            if ui.event(event) {
                self.invalidate();
            }
            self.sync(&ui);
            ui.take_browse()
        };
        // A system picker runs a nested message loop. Release all RefCell
        // borrows before entering it and ignore results for a closed window.
        if browse
            && let Some(file) = executable(self.hwnd)
            && current().is_some_and(|w| std::ptr::eq(w.as_ref(), self))
        {
            self.send(Event::File(file));
        }
    }

    fn character(&self, unit: u16) {
        if (0xd800..=0xdbff).contains(&unit) {
            self.surrogate.set(Some(unit));
            return;
        }
        let previous = self
            .surrogate
            .take()
            .filter(|_| (0xdc00..=0xdfff).contains(&unit));
        if let Some(Ok(ch)) = char::decode_utf16(previous.into_iter().chain([unit])).next()
            && !ch.is_control()
            && ch != ' '
        {
            self.send(Event::Text(ch.to_string()));
        }
    }

    fn scale(&self) -> f32 {
        // SAFETY: queried on the owning thread in response to a window message.
        unsafe { GetDpiForWindow(self.hwnd).max(96) as f32 / 96.0 }
    }

    fn paint(&self, dc: HDC, damage: RECT) {
        let mut client = RECT::default();
        // SAFETY: the client rect is in physical pixels on this thread.
        if unsafe { GetClientRect(self.hwnd, &mut client) }.is_err() {
            return;
        }
        let (w, h) = (client.right, client.bottom);
        if w <= 0 || h <= 0 {
            return;
        }
        let scale = self.scale();
        let Ok(mut canvas) = self.canvas.try_borrow_mut() else {
            return;
        };
        let resized = canvas
            .as_ref()
            .is_none_or(|b| b.width != w || b.height != h || b.scale != scale);
        if resized {
            *canvas = None;
            *canvas = Canvas::new(dc, w, h, scale);
        }
        let Some(canvas) = canvas.as_mut() else {
            return;
        };
        if (resized || self.dirty.get())
            && let Ok(mut ui) = self.ui.try_borrow_mut()
        {
            self.dirty.set(false);
            let scene = ui.frame(w as f32 / scale, h as f32 / scale);
            self.sync(&ui);
            drop(ui);
            canvas.update(scene);
        }
        // SAFETY: both DCs are valid until EndPaint. Exposed regions can be
        // copied directly when there was no change to the shared UI.
        unsafe {
            let _ = BitBlt(
                dc,
                damage.left,
                damage.top,
                damage.right - damage.left,
                damage.bottom - damage.top,
                Some(canvas.dc),
                damage.left,
                damage.top,
                SRCCOPY,
            );
        }
    }
}

unsafe extern "system" fn procedure(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    // SAFETY: user32 dispatches messages on the tray thread. Window messages
    // with pointers use the corresponding structures supplied by Windows.
    unsafe {
        match msg {
            WM_GETMINMAXINFO => {
                let info = &mut *(lp.0 as *mut MINMAXINFO);
                let (x, y) = outer_size(720, 540, GetDpiForWindow(hwnd));
                info.ptMinTrackSize = POINT { x, y };
                return LRESULT(0);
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
                if let Some(w) = current() {
                    w.invalidate();
                }
                return LRESULT(0);
            }
            _ => {}
        }
        let Some(window) = current().filter(|w| w.hwnd == hwnd) else {
            return DefWindowProcW(hwnd, msg, wp, lp);
        };
        match msg {
            WM_ERASEBKGND => return LRESULT(1),
            WM_PAINT => {
                let mut paint = PAINTSTRUCT::default();
                let dc = BeginPaint(hwnd, &mut paint);
                if !dc.is_invalid() {
                    window.paint(dc, paint.rcPaint);
                }
                let _ = EndPaint(hwnd, &paint);
            }
            WM_SIZE if wp.0 as u32 == SIZE_MINIMIZED => {
                if let Ok(mut ui) = window.ui.try_borrow_mut() {
                    ui.commit_custom()
                }
                window.timer(0);
                if let Ok(mut canvas) = window.canvas.try_borrow_mut() {
                    *canvas = None;
                }
            }
            WM_SIZE => {
                window.invalidate();
                // Wake up a restored window, but don't poll the host on each
                // pixel of an interactive resize.
                if window.interval.get() == 0 {
                    window.send(Event::Tick);
                }
            }
            WM_SETFOCUS => window.send(Event::Tick),
            WM_KILLFOCUS => {
                window.surrogate.set(None);
                window.send(Event::Leave);
            }
            WM_TIMER if wp.0 == TICK && window.interval.get() != 0 => window.send(Event::Tick),
            WM_SETCURSOR if lp.0 as u16 as u32 == HTCLIENT => {
                window.cursor();
                return LRESULT(1);
            }
            WM_MOUSEMOVE => {
                let (x, y) = coords(lp, window.scale());
                if !window.tracking.get() {
                    let mut tracking = TRACKMOUSEEVENT {
                        cbSize: size_of::<TRACKMOUSEEVENT>() as u32,
                        dwFlags: TME_LEAVE,
                        hwndTrack: hwnd,
                        ..Default::default()
                    };
                    window.tracking.set(TrackMouseEvent(&mut tracking).is_ok());
                }
                window.send(Event::Move(x, y));
            }
            MOUSE_LEAVE => {
                window.tracking.set(false);
                window.send(Event::Leave);
            }
            WM_LBUTTONDOWN => {
                let (x, y) = coords(lp, window.scale());
                let _ = SetFocus(Some(hwnd));
                SetCapture(hwnd);
                window.pressed.set(true);
                window.send(Event::Down(x, y));
            }
            WM_LBUTTONUP if window.pressed.replace(false) => {
                let (x, y) = coords(lp, window.scale());
                let _ = ReleaseCapture();
                window.send(Event::Up(x, y));
            }
            WM_CAPTURECHANGED if window.pressed.replace(false) => {
                window.send(Event::Up(-1.0, -1.0));
                window.send(Event::Leave);
            }
            WM_MOUSEWHEEL => {
                let delta = (wp.0 >> 16) as i16 as f32;
                window.send(Event::Scroll(-delta * 64.0 / 120.0));
            }
            WM_KEYDOWN => {
                let key = VIRTUAL_KEY(wp.0 as u16);
                let ctrl = GetKeyState(VK_CONTROL.0 as i32) < 0;
                let shift = GetKeyState(VK_SHIFT.0 as i32) < 0;
                if key == VK_V && ctrl {
                    if let Some(text) = paste(hwnd) {
                        window.send(Event::Text(text));
                    }
                } else if let Some(action) = keyboard(key, ctrl, shift) {
                    window.send(Event::Key(action));
                } else {
                    return DefWindowProcW(hwnd, msg, wp, lp);
                }
            }
            WM_CHAR => window.character(wp.0 as u16),
            WM_DESTROY => {
                window.timer(0);
                CURRENT.with_borrow_mut(|current| *current = None);
            }
            _ => return DefWindowProcW(hwnd, msg, wp, lp),
        }
    }
    LRESULT(0)
}

// The bitmap, reusable drawing tools and font cache belong to one window.
// GDI+ writes into the memory DC. Only the finished frame reaches the display.
struct Canvas {
    dc: HDC,
    bitmap: HBITMAP,
    original: HGDIOBJ,
    width: i32,
    height: i32,
    scale: f32,
    pen: *mut gp::GpPen,
    path: *mut gp::GpPath,
    fill: *mut gp::GpSolidFill,
    format: *mut gp::GpStringFormat,
    fonts: Vec<(u32, bool, *mut gp::GpFont)>,
    points: Vec<gp::PointF>,
    text: Vec<u16>,
    last: Vec<Draw>,
}

fn opaque(rgb: u32) -> u32 {
    0xff000000 | rgb
}

impl Canvas {
    fn new(target: HDC, width: i32, height: i32, scale: f32) -> Option<Self> {
        // SAFETY: construct incrementally. Drop also accepts a partial canvas.
        unsafe {
            let mut canvas = Self {
                dc: CreateCompatibleDC(Some(target)),
                bitmap: HBITMAP::default(),
                original: HGDIOBJ::default(),
                width,
                height,
                scale,
                pen: null_mut(),
                path: null_mut(),
                fill: null_mut(),
                format: null_mut(),
                fonts: Vec::new(),
                points: Vec::new(),
                text: Vec::new(),
                last: Vec::new(),
            };
            if canvas.dc.is_invalid() {
                return None;
            }
            canvas.bitmap = CreateCompatibleBitmap(target, width, height);
            if canvas.bitmap.is_invalid() {
                return None;
            }
            canvas.original = SelectObject(canvas.dc, canvas.bitmap.into());
            if canvas.original.is_invalid()
                || gp::GdipCreateSolidFill(opaque(0), &mut canvas.fill) != gp::Ok
                || gp::GdipCreatePen1(opaque(0), 1.0, gp::UnitPixel, &mut canvas.pen) != gp::Ok
                || gp::GdipCreatePath(gp::FillModeWinding, &mut canvas.path) != gp::Ok
                || gp::GdipStringFormatGetGenericTypographic(&mut canvas.format) != gp::Ok
            {
                return None;
            }
            gp::GdipSetPenStartCap(canvas.pen, gp::LineCapRound);
            gp::GdipSetPenEndCap(canvas.pen, gp::LineCapRound);
            gp::GdipSetPenLineJoin(canvas.pen, gp::LineJoinRound);
            gp::GdipSetStringFormatFlags(
                canvas.format,
                gp::StringFormatFlagsNoWrap.0 | gp::StringFormatFlagsNoFitBlackBox.0,
            );
            gp::GdipSetStringFormatLineAlign(canvas.format, gp::StringAlignmentCenter);
            gp::GdipSetStringFormatTrimming(canvas.format, gp::StringTrimmingEllipsisCharacter);
            Some(canvas)
        }
    }

    fn font(&mut self, size: f32, bold: bool) -> Option<*mut gp::GpFont> {
        // Quarter-pixel steps avoid an unbounded cache during animated resizing.
        let key = (size * 4.0).round().max(1.0) as u32;
        if let Some((_, _, font)) = self.fonts.iter().find(|f| f.0 == key && f.1 == bold) {
            return Some(*font);
        }
        let mut family = null_mut();
        let mut font = null_mut();
        // SAFETY: GDI+ copies the family into the font, which is held until
        // eviction or the backing surface is released.
        unsafe {
            let semibold = bold
                && gp::GdipCreateFontFamilyFromName(
                    w!("Segoe UI Semibold"),
                    null_mut(),
                    &mut family,
                ) == gp::Ok;
            if !semibold
                && gp::GdipCreateFontFamilyFromName(w!("Segoe UI"), null_mut(), &mut family)
                    != gp::Ok
                && gp::GdipGetGenericFontFamilySansSerif(&mut family) != gp::Ok
            {
                return None;
            }
            let style = if bold && !semibold {
                gp::FontStyleBold
            } else {
                gp::FontStyleRegular
            };
            let result =
                gp::GdipCreateFont(family, key as f32 / 4.0, style.0, gp::UnitPixel, &mut font);
            gp::GdipDeleteFontFamily(family);
            if result != gp::Ok {
                return None;
            }
            if self.fonts.len() == 48 {
                gp::GdipDeleteFont(self.fonts.remove(0).2);
            }
            self.fonts.push((key, bold, font));
        }
        Some(font)
    }

    fn brush(&self, color: u32) -> *mut gp::GpBrush {
        // SAFETY: a GpSolidFill is a GpBrush owned by this canvas.
        unsafe {
            gp::GdipSetSolidFillColor(self.fill, opaque(color));
        }
        self.fill.cast()
    }

    fn rect(&self, r: Rect) -> gp::RectF {
        let s = self.scale;
        gp::RectF {
            X: r.x * s,
            Y: r.y * s,
            Width: r.w * s,
            Height: r.h * s,
        }
    }

    fn shape(&self, g: *mut gp::GpGraphics, r: Rect, radius: f32, color: u32) {
        let gp::RectF {
            X: x,
            Y: y,
            Width: w,
            Height: h,
        } = self.rect(r);
        if w <= 0.0 || h <= 0.0 {
            return;
        }
        let d = (radius * self.scale * 2.0).min(w.min(h));
        let brush = self.brush(color);
        // SAFETY: only called from update() on the live GDI+ graphics.
        unsafe {
            if d <= 0.0 {
                // Shared snapped edges prevent seams between adjacent QR cells.
                let (left, top) = (x.round() as i32, y.round() as i32);
                gp::GdipFillRectangleI(
                    g,
                    brush,
                    left,
                    top,
                    (x + w).round() as i32 - left,
                    (y + h).round() as i32 - top,
                );
            } else if d >= w && d >= h {
                gp::GdipFillEllipse(g, brush, x, y, w, h);
            } else {
                let path = self.path;
                gp::GdipResetPath(path);
                for (ax, ay, angle) in [
                    (x, y, 180.0),
                    (x + w - d, y, 270.0),
                    (x + w - d, y + h - d, 0.0),
                    (x, y + h - d, 90.0),
                ] {
                    gp::GdipAddPathArc(path, ax, ay, d, d, angle, 90.0);
                }
                gp::GdipClosePathFigure(path);
                gp::GdipFillPath(g, brush, path);
            }
        }
    }

    fn update(&mut self, scene: Vec<Draw>) {
        if !self.last.is_empty() && self.last == scene {
            return;
        }
        let mut g = null_mut();
        let mut clips = Vec::new();
        // SAFETY: the HDC has a selected color bitmap for this whole pass.
        // Object pointers are owned by this canvas, temporary slices stay
        // alive for the GDI+ call, and the graphics is dropped before BitBlt.
        unsafe {
            if gp::GdipCreateFromHDC(self.dc, &mut g) != gp::Ok {
                return;
            }
            gp::GdipSetPageUnit(g, gp::UnitPixel);
            gp::GdipSetSmoothingMode(g, gp::SmoothingModeAntiAlias);
            gp::GdipSetPixelOffsetMode(g, gp::PixelOffsetModeHalf);
            gp::GdipGraphicsClear(g, opaque(0x101112));
            let s = self.scale;
            for command in &scene {
                match command {
                    Draw::Fill(r, radius, color) => self.shape(g, *r, *radius, *color),
                    Draw::Line(points, _, color) | Draw::Polygon(points, color) => {
                        self.points.clear();
                        self.points.extend(
                            points
                                .iter()
                                .map(|(x, y)| gp::PointF { X: x * s, Y: y * s }),
                        );
                        let p = self.points.as_ptr();
                        let count = self.points.len() as i32;
                        if let Draw::Line(_, thickness, _) = command {
                            if count < 2 || *thickness <= 0.0 {
                                continue;
                            }
                            gp::GdipSetPenWidth(self.pen, thickness * s);
                            gp::GdipSetPenColor(self.pen, opaque(*color));
                            gp::GdipDrawLines(g, self.pen, p, count);
                        } else if count >= 3 {
                            gp::GdipFillPolygon(
                                g,
                                self.brush(*color),
                                p,
                                count,
                                gp::FillModeWinding,
                            );
                        }
                    }
                    Draw::Text(r, text, size, bold, align, color) => {
                        if text.is_empty() || r.w <= 0.0 || r.h <= 0.0 {
                            continue;
                        }
                        let Some(font) = self.font(size * s, *bold) else {
                            continue;
                        };
                        // ClearType can fall back to monochrome glyphs at display
                        // sizes. Choose smoothing in physical pixels, after DPI.
                        let hint = if size * s >= 32.0 {
                            gp::TextRenderingHintAntiAlias
                        } else {
                            gp::TextRenderingHintClearTypeGridFit
                        };
                        gp::GdipSetTextRenderingHint(g, hint);
                        let mut bounds = self.rect(*r);
                        // Preserve the optical center of short labels even if
                        // the allocated box is shorter than Segoe's line box.
                        let height = bounds.Height.max(size * s * 1.6);
                        bounds.Y += 0.5 * (bounds.Height - height);
                        bounds.Height = height;
                        // Segoe's infinity sign sits below the middle of the
                        // line box. Center the standalone icon in its control.
                        if text == "∞" {
                            bounds.Y -= size * s * 0.12;
                        }
                        gp::GdipSetStringFormatAlign(
                            self.format,
                            match align {
                                Align::Left => gp::StringAlignmentNear,
                                Align::Center => gp::StringAlignmentCenter,
                                Align::Right => gp::StringAlignmentFar,
                            },
                        );
                        self.text.clear();
                        self.text.extend(text.encode_utf16());
                        let len = self.text.len() as i32;
                        self.text.push(0);
                        gp::GdipDrawString(
                            g,
                            PCWSTR(self.text.as_ptr()),
                            len,
                            font,
                            &bounds,
                            self.format,
                            self.brush(*color),
                        );
                    }
                    Draw::Clip(r) => {
                        let bounds = self.rect(*r);
                        let mut saved = 0;
                        gp::GdipSaveGraphics(g, &mut saved);
                        clips.push(saved);
                        gp::GdipSetClipRect(
                            g,
                            bounds.X,
                            bounds.Y,
                            bounds.Width.max(0.0),
                            bounds.Height.max(0.0),
                            gp::CombineModeIntersect,
                        );
                    }
                    Draw::EndClip => {
                        if let Some(saved) = clips.pop() {
                            gp::GdipRestoreGraphics(g, saved);
                        }
                    }
                }
            }
            gp::GdipDeleteGraphics(g);
        }
        self.last = scene;
    }
}

impl Drop for Canvas {
    fn drop(&mut self) {
        // SAFETY: restore the stock bitmap before deleting the private one.
        // Every GDI+ resource here was created on this same UI thread.
        unsafe {
            for (_, _, font) in self.fonts.drain(..) {
                gp::GdipDeleteFont(font);
            }
            if !self.format.is_null() {
                gp::GdipDeleteStringFormat(self.format);
            }
            if !self.fill.is_null() {
                gp::GdipDeleteBrush(self.fill.cast());
            }
            if !self.pen.is_null() {
                gp::GdipDeletePen(self.pen);
            }
            if !self.path.is_null() {
                gp::GdipDeletePath(self.path);
            }
            if !self.original.is_invalid() {
                SelectObject(self.dc, self.original);
            }
            if !self.bitmap.is_invalid() {
                let _ = DeleteObject(self.bitmap.into());
            }
            if !self.dc.is_invalid() {
                let _ = DeleteDC(self.dc);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dpi_and_mouse_capture_keep_signed_coordinates() {
        assert_eq!(px(1024, 144), 1536);
        assert_eq!(px(805, 192), 1610);
        let packed = LPARAM(((75isize) << 16) | (-15i16 as u16 as isize));
        assert_eq!(coords(packed, 1.5), (-10.0, 50.0));
    }

    #[test]
    fn keyboard_navigation_and_shortcuts() {
        assert_eq!(keyboard(VK_TAB, false, true), Some(Key::BackTab));
        assert_eq!(keyboard(VK_TAB, false, false), Some(Key::Tab));
        assert_eq!(keyboard(VK_A, true, false), Some(Key::SelectAll));
        assert_eq!(keyboard(VK_A, false, false), None);
        assert_eq!(keyboard(VK_SPACE, false, false), Some(Key::Space));
    }

    #[test]
    fn memory_surface_preserves_clips_qr_edges_and_text() {
        use windows::Win32::Graphics::Gdi::{
            BITMAPINFO, BITMAPINFOHEADER, CreateDIBSection, DIB_RGB_COLORS, GetPixel,
        };
        let _graphics = Graphics::start().unwrap();
        // SAFETY: this test draws only into a memory DC, with no window.
        unsafe {
            let info = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: 180,
                    biHeight: -120,
                    biPlanes: 1,
                    biBitCount: 32,
                    ..Default::default()
                },
                ..Default::default()
            };
            let dc = CreateCompatibleDC(None);
            let mut bits = null_mut();
            let bmp =
                CreateDIBSection(Some(dc), &info, DIB_RGB_COLORS, &mut bits, None, 0).unwrap();
            let old = SelectObject(dc, bmp.into());
            let mut canvas = Canvas::new(dc, 180, 120, 1.5).unwrap();
            let rect = |x, y, w, h| Rect { x, y, w, h };
            canvas.update(vec![
                Draw::Fill(rect(0., 0., 120., 80.), 0., 0xffffff),
                Draw::Clip(rect(0., 0., 28., 28.)),
                Draw::Clip(rect(8., 8., 12., 12.)),
                Draw::Fill(rect(0., 0., 40., 40.), 0., 0),
                Draw::EndClip,
                Draw::Fill(rect(23., 0., 30., 30.), 0., 0),
                Draw::EndClip,
                Draw::Fill(rect(40., 0., 15., 20.), 0., 0),
                Draw::Fill(rect(55., 0., 15., 20.), 0., 0),
                Draw::Fill(rect(80., 0., 20., 20.), 10., 0),
                Draw::Text(
                    rect(0., 30., 120., 35.),
                    "Таймер".into(),
                    17.,
                    true,
                    Align::Center,
                    0,
                ),
            ]);
            assert_eq!(GetPixel(canvas.dc, 16, 16).0, 0);
            assert_eq!(GetPixel(canvas.dc, 5, 5).0, 0xffffff);
            assert_eq!(GetPixel(canvas.dc, 38, 12).0, 0);
            assert_eq!(GetPixel(canvas.dc, 49, 12).0, 0xffffff);
            assert!((60..105).all(|x| GetPixel(canvas.dc, x, 15).0 == 0));
            assert_eq!(GetPixel(canvas.dc, 135, 15).0, 0);
            assert_eq!(GetPixel(canvas.dc, 120, 0).0, 0xffffff);
            assert!((56..92).any(|y| (30..150).any(|x| GetPixel(canvas.dc, x, y).0 != 0xffffff)));
            drop(canvas);

            // A second backing surface simulates moving to a 125% monitor.
            // Distinct channels also catch an accidental swap of RGB and BGR.
            let mut canvas = Canvas::new(dc, 180, 120, 1.25).unwrap();
            canvas.update(vec![
                Draw::Fill(rect(0., 0., 144., 96.), 0., 0x101112),
                Draw::Fill(rect(8., 8., 128., 72.), 12., 0x14241e),
                Draw::Line(vec![(20., 20.), (80., 20.)], 4., 0xadf58d),
                Draw::Polygon(vec![(90., 10.), (120., 10.), (105., 30.)], 0xfa8866),
                Draw::Text(
                    rect(16., 40., 112., 32.),
                    "A".into(),
                    18.,
                    false,
                    Align::Left,
                    0xffffff,
                ),
                Draw::Text(
                    rect(16., 40., 112., 32.),
                    "Я".into(),
                    18.,
                    false,
                    Align::Right,
                    0xffffff,
                ),
            ]);
            assert_eq!(GetPixel(canvas.dc, 10, 10).0, 0x121110);
            assert_eq!(GetPixel(canvas.dc, 90, 50).0, 0x1e2414);
            assert_eq!(GetPixel(canvas.dc, 50, 25).0, 0x8df5ad);
            assert_eq!(GetPixel(canvas.dc, 131, 22).0, 0x6688fa);
            for left in [20, 140] {
                assert!((54..86).any(|y| (left..left + 20).any(|x| GetPixel(canvas.dc, x, y).0 != 0x1e2414)));
            }
            drop(canvas);

            // A large glyph may still render as pure black and white even
            // with ClearType enabled. Sample the curves at common DPI scales.
            for scale in [1., 1.25, 1.5, 2.] {
                let mut canvas = Canvas::new(dc, 240, 320, scale).unwrap();
                for (glyph, size) in [("8", 86.5), ("∞", 111.)] {
                    let area = rect(0., 0., 120., 160.);
                    canvas.update(vec![
                        Draw::Fill(area, 0., 0),
                        Draw::Text(area, glyph.into(), size, true, Align::Center, 0xffffff),
                    ]);
                    let mut edges = 0;
                    for y in (0..(area.h * scale) as i32).step_by(4) {
                        for x in 0..(area.w * scale) as i32 {
                            let red = GetPixel(canvas.dc, x, y).0 & 255;
                            if (8..248).contains(&red) {
                                edges += 1;
                            }
                        }
                    }
                    assert!(edges > 10, "jagged glyph {glyph} at scale {scale}");
                }
            }
            SelectObject(dc, old);
            let _ = DeleteObject(bmp.into());
            let _ = DeleteDC(dc);
        }
    }
}
