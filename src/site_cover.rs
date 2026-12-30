//! Non-activating covers for a browser document or its short-video cards.
//! Only the document panel has an action. Both modes leave the toolbar usable.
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
        Foundation::{COLORREF, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM},
        Graphics::Gdi::*,
        System::LibraryLoader::GetModuleHandleW,
        UI::{HiDpi::*, WindowsAndMessaging::*},
    },
    core::{PCWSTR, w},
};

type Bounds = (i32, i32, i32, i32);
const MAX_CARDS: usize = 12;
const CARD_TTL: Duration = Duration::from_millis(650);
const DOCUMENT_TTL: Duration = Duration::from_secs(2);
const GREEN: u32 = 0x8df5ad;

#[derive(Default)]
pub struct Cover {
    tx: Option<Sender<Option<Target>>>,
}
enum Layout {
    Document(Bounds),
    Cards(Vec<Bounds>),
}
struct Target {
    window: isize,
    layout: Layout,
    expires: Instant,
}

fn clip(rect: Bounds, document: Bounds) -> Option<Bounds> {
    let left = rect.0.max(document.0);
    let top = rect.1.max(document.1);
    let right = rect.2.min(document.2);
    let bottom = rect.3.min(document.3);
    (right.checked_sub(left)? > 0 && bottom.checked_sub(top)? > 0)
        .then_some((left, top, right, bottom))
}

fn card_bounds(document: Bounds, rects: &[Bounds]) -> Vec<Bounds> {
    let mut cards = Vec::with_capacity(rects.len().min(MAX_CARDS));
    for rect in rects.iter().filter_map(|&r| clip(r, document)) {
        if !cards.contains(&rect) {
            cards.push(rect);
            if cards.len() == MAX_CARDS {
                break;
            }
        }
    }
    cards
}

impl Cover {
    pub fn update(&mut self, doc: Option<&Document>) {
        self.send(
            doc.filter(|d| clip(d.rect, d.rect).is_some())
                .map(|d| Target {
                    window: d.window,
                    layout: Layout::Document(d.rect),
                    expires: Instant::now() + DOCUMENT_TTL,
                }),
        );
    }

    /// Replace the previous observation. Coordinates are physical screen edges,
    /// including negative positions on monitors left of the primary display.
    pub fn update_cards(&mut self, doc: &Document, rects: &[(i32, i32, i32, i32)]) {
        let cards = card_bounds(doc.rect, rects);
        self.send((!cards.is_empty()).then(|| Target {
            window: doc.window,
            layout: Layout::Cards(cards),
            expires: Instant::now() + CARD_TTL,
        }));
    }

    fn send(&mut self, t: Option<Target>) {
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

// A small version of the grass mark also fits on cards clipped by scrolling.
fn badge(dc: HDC, x: i32, y: i32, size: i32) {
    // SAFETY: the caller holds this window's paint DC. Restore both objects
    // before freeing the brushes. The stock pen belongs to GDI.
    unsafe {
        let green = CreateSolidBrush(COLORREF(GREEN));
        let ink = CreateSolidBrush(COLORREF(0x182110));
        let pen = SelectObject(dc, GetStockObject(NULL_PEN));
        let old = SelectObject(dc, green.into());
        let _ = RoundRect(dc, x, y, x + size, y + size, size / 2, size / 2);
        SelectObject(dc, ink.into());
        let grass = [
            (10, 29),
            (9, 22),
            (6, 15),
            (11, 17),
            (15, 22),
            (16, 15),
            (18, 10),
            (21, 6),
            (22, 16),
            (23, 21),
            (27, 15),
            (35, 12),
            (31, 19),
            (30, 29),
            (27, 31),
            (13, 31),
        ]
        .map(|(dx, dy)| POINT {
            x: x + dx * size / 40,
            y: y + dy * size / 40,
        });
        let _ = Polygon(dc, &grass);
        SelectObject(dc, old);
        SelectObject(dc, pen);
        let _ = DeleteObject(ink.into());
        let _ = DeleteObject(green.into());
    }
}

fn paint(hwnd: HWND, card: bool) {
    // SAFETY: hwnd belongs to this thread, and each drawing resource is
    // deselected and released before returning from WM_PAINT.
    unsafe {
        let mut ps = PAINTSTRUCT::default();
        let dc = BeginPaint(hwnd, &mut ps);
        let mut rect = RECT::default();
        let _ = GetClientRect(hwnd, &mut rect);
        let bg = CreateSolidBrush(COLORREF(if card { 0x101410 } else { 0x101210 }));
        FillRect(dc, &rect, bg);
        let _ = DeleteObject(bg.into());
        SetBkMode(dc, TRANSPARENT);
        let scale = GetDpiForWindow(hwnd).clamp(96, 960) as i32;
        let px = |units: i32| units * scale / 96;
        let ru = GetUserDefaultUILanguage() & 0x3ff == 0x19;
        let draw = |text: &str, top: i32, size: i32, color: u32, weight: i32| {
            let font = CreateFontW(
                -px(size),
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
            line.top = top;
            DrawTextW(
                dc,
                &mut text.encode_utf16().collect::<Vec<_>>(),
                &mut line,
                DT_CENTER | DT_NOPREFIX | if card { DT_SINGLELINE } else { DT_WORDBREAK },
            );
            SelectObject(dc, old);
            let _ = DeleteObject(font.into());
        };
        let y = rect.bottom / 2;
        if card {
            let width = rect.right.saturating_mul(96) / scale;
            let height = rect.bottom.saturating_mul(96) / scale;
            let joke = width >= 136 && height >= 84;
            let brand = width >= 92 && height >= 24;
            let text_height = if joke {
                74
            } else if brand {
                20
            } else {
                0
            };
            let icon = (height - text_height - 18).min(width - 6).min(48);
            let has_icon = icon >= 20 || (!brand && icon >= 10);
            let gap = if has_icon && brand { 12 } else { 0 };
            let icon_height = if has_icon { icon + gap } else { 0 };
            let top = y - px(icon_height + text_height) / 2;
            if has_icon {
                badge(dc, (rect.right - px(icon)) / 2, top, px(icon));
            }
            let start = top + px(icon_height);
            if joke {
                let size = (width / 10).clamp(13, 19);
                draw(
                    if ru {
                        "За окном тоже 4К."
                    } else {
                        "Outside is in 4K."
                    },
                    start,
                    size,
                    0xf6faf7,
                    650,
                );
                draw(
                    if ru {
                        "И без рекламы."
                    } else {
                        "And ad-free."
                    },
                    start + px(25),
                    size - 2,
                    0xaebab0,
                    400,
                );
            }
            if brand {
                draw("Touch Grass!", start + px(text_height - 20), 13, GREEN, 650);
            }
        } else {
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
            draw("Touch Grass!", y - px(62), 21, GREEN, 650);
            draw(heading, y - px(18), 32, 0xf5f6f5, 650);
            draw(hint, y + px(36), 16, 0xacb5b0, 400);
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
        WM_PAINT => paint(hwnd, false),
        WM_MOUSEACTIVATE => return LRESULT(MA_NOACTIVATE as _),
        WM_LBUTTONUP => {
            let _ = open::that_detached(crate::DASHBOARD);
        }
        _ => return unsafe { DefWindowProcW(hwnd, msg, wp, lp) },
    }
    LRESULT(0)
}

// A card is deliberately a separate window class. It has no dashboard action
// and is opaque to hit testing, even when it overlaps a clickable thumbnail.
unsafe extern "system" fn card_handler(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    match msg {
        WM_PAINT => paint(hwnd, true),
        WM_NCHITTEST => return LRESULT(HTCLIENT as _),
        WM_POINTERACTIVATE => return LRESULT(PA_NOACTIVATE as _),
        WM_MOUSEACTIVATE => return LRESULT(MA_NOACTIVATEANDEAT as _),
        WM_LBUTTONDOWN | WM_LBUTTONUP | WM_RBUTTONDOWN | WM_RBUTTONUP | WM_MBUTTONDOWN
        | WM_MBUTTONUP | WM_CONTEXTMENU => {}
        _ => return unsafe { DefWindowProcW(hwnd, msg, wp, lp) },
    }
    LRESULT(0)
}

struct Panel {
    hwnd: HWND,
    shown: Option<Bounds>,
}

impl Panel {
    fn place(&mut self, bounds: Option<Bounds>) {
        if self.shown == bounds {
            return;
        }
        // SAFETY: this thread owns the window. All positions are validated
        // physical coordinates. Showing a panel must never focus it.
        unsafe {
            if let Some((l, t, r, b)) = bounds
                && SetWindowPos(
                    self.hwnd,
                    Some(HWND_TOPMOST),
                    l,
                    t,
                    r - l,
                    b - t,
                    SWP_SHOWWINDOW | SWP_NOACTIVATE,
                )
                .is_ok()
            {
                self.shown = bounds;
                let _ = InvalidateRect(Some(self.hwnd), None, false);
                let _ = UpdateWindow(self.hwnd);
            } else if self.shown.take().is_some() {
                // A failed move also retires the old hit target.
                let _ = ShowWindow(self.hwnd, SW_HIDE);
            }
        }
    }
}

impl Drop for Panel {
    fn drop(&mut self) {
        // SAFETY: panels never leave their creating thread.
        unsafe {
            let _ = DestroyWindow(self.hwnd);
        }
    }
}

fn run(rx: Receiver<Option<Target>>) {
    static REGISTERED: OnceLock<bool> = OnceLock::new();
    static CARDS_REGISTERED: OnceLock<bool> = OnceLock::new();
    // SAFETY: A private thread owns the panels for their whole lifetime. We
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
        let card_class = w!("TouchGrass.SiteCard");
        let cards_ready = *CARDS_REGISTERED.get_or_init(|| {
            RegisterClassW(&WNDCLASSW {
                lpfnWndProc: Some(card_handler),
                lpszClassName: card_class,
                hInstance: instance,
                hCursor: LoadCursorW(None, IDC_ARROW).unwrap_or_default(),
                ..Default::default()
            }) != 0
        });
        let create = |name: PCWSTR| {
            CreateWindowExW(
                WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW,
                name,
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
            )
            .ok()
            .map(|hwnd| Panel { hwnd, shown: None })
        };
        let Some(mut page) = create(class) else {
            return;
        };
        let mut cards = Vec::<Panel>::new();
        let mut target: Option<Target> = None;
        let mut msg = MSG::default();
        loop {
            let mut wait = Duration::from_millis(32);
            if let Some(t) = &target {
                wait = wait.min(t.expires.saturating_duration_since(Instant::now()));
            }
            match rx.recv_timeout(wait) {
                Ok(t) => target = t,
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
                _ => {}
            }
            while let Ok(t) = rx.try_recv() {
                target = t;
            }
            // Bound the pump so continuous mouse traffic cannot postpone expiry.
            for _ in 0..64 {
                if !PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE).as_bool() {
                    break;
                }
                if msg.message == WM_QUIT {
                    return;
                }
                DispatchMessageW(&msg);
            }
            target = target.filter(|t| {
                let foreground = GetForegroundWindow();
                !foreground.is_invalid()
                    && foreground.0 as isize == t.window
                    && IsWindowVisible(foreground).as_bool()
                    && !IsIconic(foreground).as_bool()
                    && Instant::now() < t.expires
            });
            let (document, rects): (Option<Bounds>, &[Bounds]) =
                match target.as_ref().map(|t| &t.layout) {
                    Some(Layout::Document(rect)) => (Some(*rect), &[]),
                    Some(Layout::Cards(rects)) if cards_ready => (None, rects),
                    _ => (None, &[]),
                };
            // Hide obsolete panels before displaying the next layout. Keep a
            // bounded pool to avoid allocating windows on every scroll sample.
            for panel in cards.iter_mut().skip(rects.len()) {
                panel.place(None);
            }
            page.place(document);
            for (index, &rect) in rects.iter().enumerate() {
                if index == cards.len() {
                    let Some(card) = create(card_class) else {
                        break;
                    };
                    cards.push(card);
                }
                cards[index].place(Some(rect));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clip_to_the_document_and_drop_empty_or_duplicate_cards() {
        let doc = (-800, 140, -40, 920);
        assert_eq!(
            card_bounds(
                doc,
                &[
                    (-900, 0, -600, 400),
                    (-800, 140, -600, 400),
                    (-400, 800, 40, 1000),
                    (-550, 20, -360, 140),
                    (-340, 170, -340, 260),
                    (50, 180, 400, 600),
                ]
            ),
            [(-800, 140, -600, 400), (-400, 800, -40, 920)]
        );
        assert!(card_bounds((0, 0, 0, 0), &[doc]).is_empty());
        assert!(clip((i32::MIN, 0, i32::MAX, 1), (i32::MIN, 0, i32::MAX, 1)).is_none());
    }

    #[test]
    fn cap_per_frame_applies_after_clipping() {
        let rects: Vec<_> = (0..20).map(|i| (i * 20, 0, i * 20 + 20, 30)).collect();
        let cards = card_bounds((20, 5, 400, 40), &rects);
        assert_eq!(cards.len(), 12);
        assert_eq!(cards[0], (20, 5, 40, 30));
        assert_eq!(cards[11], (240, 5, 260, 30));
    }
}
