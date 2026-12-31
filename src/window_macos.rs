//! AppKit lives on the initial thread. The Tokio server can only enqueue
//! a fixed "open" or "edit the daily limit" action on the main queue.

use crate::native::{Align, Draw, Event, Key, Ui};
use std::cell::{Cell, RefCell};
use std::collections::BTreeMap;
use std::ffi::{CStr, c_char, c_void};
use std::io;
use std::ptr;
use std::sync::atomic::{AtomicBool, Ordering};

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
struct Point {
    x: f64,
    y: f64,
}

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
        width: 1024.0,
        height: 805.0,
    },
};
const MINIMUM: Size = Size {
    width: 720.0,
    height: 540.0,
};

#[link(name = "AppKit", kind = "framework")]
#[link(name = "Foundation", kind = "framework")]
unsafe extern "C" {
    static NSAppearanceNameDarkAqua: Id;
    static NSFontAttributeName: Id;
    static NSForegroundColorAttributeName: Id;
    static NSParagraphStyleAttributeName: Id;
    static NSPasteboardTypeString: Id;
    static NSRunLoopCommonModes: Id;
    fn NSRectFill(rect: Rect);
}

#[link(name = "objc")]
unsafe extern "C" {
    fn objc_getClass(name: *const c_char) -> Id;
    fn objc_allocateClassPair(parent: Id, name: *const c_char, bytes: usize) -> Id;
    fn objc_registerClassPair(class: Id);
    fn class_addMethod(class: Id, name: Id, imp: *const c_void, types: *const c_char) -> Bool;
    fn sel_registerName(name: *const c_char) -> Id;
    fn objc_msgSend();
    #[cfg(target_arch = "x86_64")]
    fn objc_msgSend_stret();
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
// including homogeneous CGFloat aggregates on Apple silicon. See rect_property()
// for Intel selectors that return structures larger than 16 bytes.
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

fn rect_property(object: Id, name: &CStr) -> Rect {
    #[cfg(target_arch = "aarch64")]
    {
        msg!(Rect, object, name)
    }
    #[cfg(target_arch = "x86_64")]
    {
        let send: extern "C" fn(Id, Id) -> Rect =
            unsafe { std::mem::transmute(objc_msgSend_stret as unsafe extern "C" fn()) };
        send(object, sel(name))
    }
}

fn initial_frame(visible: Size) -> Rect {
    // The visible frame excludes the Dock and menu bar. Allow for the
    // standard title bar plus a small margin on a compact laptop display.
    let mut frame = FRAME;
    frame.size.width = (visible.width - 32.0).clamp(MINIMUM.width, FRAME.size.width);
    frame.size.height = (visible.height - 64.0).clamp(MINIMUM.height, FRAME.size.height);
    frame
}

impl From<crate::native::Rect> for Rect {
    fn from(rect: crate::native::Rect) -> Self {
        Self {
            x: rect.x.into(),
            y: rect.y.into(),
            size: Size {
                width: rect.w.into(),
                height: rect.h.into(),
            },
        }
    }
}

fn read_string(value: Id) -> String {
    if value.is_null() || msg!(usize, value, c"length") > 8192 {
        return String::new();
    }
    let bytes = msg!(*const c_char, value, c"UTF8String");
    if bytes.is_null() {
        return String::new();
    }
    unsafe { CStr::from_ptr(bytes) }
        .to_string_lossy()
        .into_owned()
}

fn language() -> String {
    let list = get(class(c"NSLocale"), c"preferredLanguages");
    read_string(get(list, c"firstObject"))
}

// The drawing context is flipped by the NSView. All coordinates and font
// sizes are in points. AppKit handles Retina scaling and subpixel glyphs.
fn color(rgb: u32) -> Id {
    let channel = |shift: u32| f64::from((rgb >> shift) & 255) / 255.0;
    msg!(Id, class(c"NSColor"), c"colorWithSRGBRed:green:blue:alpha:",
        f64 => channel(16), f64 => channel(8), f64 => channel(0), f64 => 1.0)
}

fn path(points: &[(f32, f32)]) -> Id {
    let line = get(class(c"NSBezierPath"), c"bezierPath");
    for (i, &(x, y)) in points.iter().enumerate() {
        let next = if i == 0 {
            c"moveToPoint:"
        } else {
            c"lineToPoint:"
        };
        msg!((), line, next, Point => Point {x: x.into(), y: y.into()});
    }
    line
}

fn label(mut rect: Rect, text: &str, size: f32, semibold: bool, align: Align, color: Id) {
    if text.is_empty() || rect.size.width <= 0.0 || rect.size.height <= 0.0 {
        return;
    }
    let raw = get(class(c"NSString"), c"alloc");
    let value = msg!(Id, raw, c"initWithBytes:length:encoding:",
        *const u8 => text.as_ptr(), usize => text.len(), usize => 4); // NSUTF8StringEncoding
    let font = msg!(Id, class(c"NSFont"), c"systemFontOfSize:weight:",
        f64 => f64::from(size), f64 => if semibold { 0.3 } else { 0.0 });
    let paragraph = get(class(c"NSMutableParagraphStyle"), c"new");
    let alignment = match align {
        Align::Left => 0,
        Align::Right => 1,
        Align::Center => 2,
    };
    msg!((), paragraph, c"setAlignment:", isize => alignment);
    msg!((), paragraph, c"setLineBreakMode:", usize => 4); // NSLineBreakByTruncatingTail
    let attrs = get(class(c"NSMutableDictionary"), c"dictionary");
    let keys = unsafe {
        [
            NSFontAttributeName,
            NSForegroundColorAttributeName,
            NSParagraphStyleAttributeName,
        ]
    };
    for (key, attr) in keys.into_iter().zip([font, color, paragraph]) {
        msg!((), attrs, c"setObject:forKey:", Id => attr, Id => key);
    }
    let measured = msg!(Size, value, c"sizeWithAttributes:", Id => attrs);
    let height = measured.height.ceil();
    rect.y += (rect.size.height - height) * 0.5;
    rect.size.height = height;
    msg!((), value, c"drawInRect:withAttributes:", Rect => rect, Id => attrs);
    release(paragraph);
    release(value);
}

fn paint(commands: Vec<Draw>) {
    let context = class(c"NSGraphicsContext");
    let bezier = class(c"NSBezierPath");
    let mut depth = 0;
    let mut colors = BTreeMap::new();
    // Only keep autoreleased colors for the duration of this draw pass.
    let mut ink = |rgb| *colors.entry(rgb).or_insert_with(|| color(rgb));
    for command in commands {
        match command {
            Draw::Fill(r, radius, rgb) => {
                if r.w <= 0.0 || r.h <= 0.0 {
                    continue;
                }
                msg!((), ink(rgb), c"setFill");
                if radius <= 0.0 {
                    unsafe { NSRectFill(r.into()) };
                } else {
                    let radius = f64::from(radius.min(0.5 * r.w.min(r.h)));
                    let shape = msg!(Id, bezier, c"bezierPathWithRoundedRect:xRadius:yRadius:",
                        Rect => r.into(), f64 => radius, f64 => radius);
                    msg!((), shape, c"fill");
                }
            }
            Draw::Line(points, thickness, rgb) => {
                let line = path(&points);
                msg!((), ink(rgb), c"setStroke");
                msg!((), line, c"setLineWidth:", f64 => thickness.into());
                msg!((), line, c"setLineCapStyle:", usize => 1);
                msg!((), line, c"setLineJoinStyle:", usize => 1);
                msg!((), line, c"stroke");
            }
            Draw::Polygon(points, rgb) => {
                if points.len() < 3 {
                    continue;
                }
                let shape = path(&points);
                msg!((), ink(rgb), c"setFill");
                msg!((), shape, c"closePath");
                msg!((), shape, c"fill");
            }
            Draw::Text(r, text, size, bold, align, rgb) => {
                label(r.into(), &text, size, bold, align, ink(rgb));
            }
            Draw::Clip(r) => {
                msg!((), context, c"saveGraphicsState");
                let clip = msg!(Id, bezier, c"bezierPathWithRect:", Rect => r.into());
                msg!((), clip, c"addClip");
                depth += 1;
            }
            Draw::EndClip if depth > 0 => {
                msg!((), context, c"restoreGraphicsState");
                depth -= 1;
            }
            Draw::EndClip => {}
        }
    }
    for _ in 0..depth {
        msg!((), context, c"restoreGraphicsState");
    }
}

#[derive(Clone, Copy)]
struct Panel {
    app: Id,
    window: Id,
    delegate: Id,
    canvas: Id,
}

thread_local! {
    static PANEL: Cell<Option<Panel>> = const { Cell::new(None) };
    static VIEW: Cell<Id> = const { Cell::new(NIL) };
    static UI: RefCell<Option<Ui>> = const { RefCell::new(None) };
    static TIMER: Cell<(u32, Id)> = const { Cell::new((0, NIL)) };
    static INSIDE: Cell<bool> = const { Cell::new(false) };
}
static READY: AtomicBool = AtomicBool::new(false);

fn stop_timer() {
    let (_, timer) = TIMER.replace((0, NIL));
    if !timer.is_null() {
        msg!((), timer, c"invalidate");
    }
}

fn timer_delay(interval: u32, hidden: bool) -> Option<u32> {
    // Let pending edits and their replies finish even if the user immediately
    // minimizes or hides the window. Suspend idle polling until it reappears.
    if hidden && interval >= 1000 {
        return None;
    }
    Some(interval.max(if hidden { 160 } else { 1 }))
}

fn schedule(view: Id, interval: u32) {
    let window = get(view, c"window");
    let hidden =
        msg!(Bool, window, c"isMiniaturized") == YES || msg!(Bool, window, c"isVisible") == NO;
    let Some(interval) = timer_delay(interval, hidden) else {
        stop_timer();
        return;
    };
    if TIMER.get().0 == interval {
        return;
    }
    stop_timer();
    let timer = msg!(Id, class(c"NSTimer"), c"timerWithTimeInterval:target:selector:userInfo:repeats:",
        f64 => f64::from(interval) / 1000.0, Id => view, Id => sel(c"tick:"), Id => NIL, Bool => YES);
    let main = get(class(c"NSRunLoop"), c"mainRunLoop");
    // The run loop retains this timer until invalidate, including during tracking.
    msg!((), main, c"addTimer:forMode:", Id => timer, Id => unsafe { NSRunLoopCommonModes });
    TIMER.set((interval, timer));
}

fn cursor(hand: bool) {
    let kind = if hand {
        c"pointingHandCursor"
    } else {
        c"arrowCursor"
    };
    let cursor = get(class(c"NSCursor"), kind);
    if get(class(c"NSCursor"), c"currentCursor") != cursor {
        msg!((), cursor, c"set");
    }
}

// Release the Rust borrow before calling AppKit. A draw pass can change the
// next deadline too, e.g. when a transition ends or a request starts.
fn update<T>(view: Id, f: impl FnOnce(&mut Ui) -> T) -> Option<T> {
    if view.is_null() || view != VIEW.get() {
        return None;
    }
    let (result, ms, hand) = UI.with(|cell| {
        let mut slot = cell.try_borrow_mut().ok()?;
        let ui = slot.as_mut()?;
        Some((f(ui), ui.interval_ms(), ui.pointer()))
    })?;
    if view == VIEW.get() {
        schedule(view, ms);
        if INSIDE.get() && msg!(Bool, get(view, c"window"), c"isKeyWindow") == YES {
            cursor(hand);
        }
    }
    Some(result)
}

fn event(view: Id, event: Event) {
    if update(view, |ui| ui.event(event)) == Some(true) && view == VIEW.get() {
        msg!((), view, c"setNeedsDisplay:", Bool => YES);
    }
}

extern "C" fn tick(view: Id, _: Id, timer: Id) {
    if view != VIEW.get() || timer != TIMER.get().1 {
        return;
    }
    event(view, Event::Tick);
}

extern "C" fn draw(view: Id, _: Id, _: Rect) {
    let area = rect_property(view, c"bounds");
    if let Some(commands) = update(view, |ui| {
        ui.frame(area.size.width as f32, area.size.height as f32)
    }) {
        // Painting creates short-lived paths and attributed strings. Keep them
        // scoped to this frame even in long-running nested event loops.
        let pool = get(class(c"NSAutoreleasePool"), c"new");
        paint(commands);
        msg!((), pool, c"drain");
    }
}

extern "C" fn yes(_: Id, _: Id) -> Bool {
    YES
}

extern "C" fn mouse(view: Id, selector: Id, input: Id) {
    if view != VIEW.get() {
        return;
    }
    let location = msg!(Point, input, c"locationInWindow");
    let point = msg!(Point, view, c"convertPoint:fromView:", Point => location, Id => NIL);
    let (x, y) = (point.x as f32, point.y as f32);
    let action = if selector == sel(c"mouseDown:") {
        Event::Down(x, y)
    } else if selector == sel(c"mouseUp:") {
        Event::Up(x, y)
    } else {
        Event::Move(x, y)
    };
    let size = rect_property(view, c"bounds").size;
    let inside = point.x >= 0.0 && point.x < size.width && point.y >= 0.0 && point.y < size.height;
    if INSIDE.replace(inside) && !inside {
        cursor(false);
    }
    event(view, action);
}

extern "C" fn mouse_exited(view: Id, _: Id, _: Id) {
    if view != VIEW.get() {
        return;
    }
    if INSIDE.replace(false) {
        cursor(false);
    }
    event(view, Event::Leave);
}

fn scroll_amount(delta: f64, precise: bool) -> f32 {
    // AppKit deltas describe movement of the content. The UI expects movement
    // of the viewport, and its coarse scrolling unit is 64 logical pixels.
    -delta as f32 * if precise { 1.0 } else { 64.0 }
}

extern "C" fn scroll(view: Id, _: Id, input: Id) {
    let delta = msg!(f64, input, c"scrollingDeltaY");
    let precise = msg!(Bool, input, c"hasPreciseScrollingDeltas") == YES;
    if delta != 0.0 {
        event(view, Event::Scroll(scroll_amount(delta, precise)));
    }
}

fn key(code: u16, shift: bool) -> Option<Key> {
    Some(match code {
        0x35 => Key::Escape,
        0x24 | 0x4c => Key::Enter,
        0x30 if shift => Key::BackTab,
        0x30 => Key::Tab,
        0x33 => Key::Backspace,
        0x75 => Key::Delete,
        0x7e => Key::Up,
        0x7d => Key::Down,
        0x7b => Key::Left,
        0x7c => Key::Right,
        0x73 => Key::Home,
        0x77 => Key::End,
        0x31 => Key::Space,
        _ => return None,
    })
}

extern "C" fn key_down(view: Id, _: Id, input: Id) {
    let code = msg!(u16, input, c"keyCode");
    let flags = msg!(usize, input, c"modifierFlags");
    // Command shortcuts go through the menu and the responder chain.
    if flags & ((1 << 20) | (1 << 18)) != 0 {
        return;
    }
    if let Some(key) = key(code, flags & (1 << 17) != 0) {
        event(view, Event::Key(key));
    } else {
        let mut text = read_string(get(input, c"characters"));
        text.retain(|c| !c.is_control() && !('\u{f700}'..='\u{f8ff}').contains(&c));
        if !text.is_empty() {
            event(view, Event::Text(text));
        }
    }
}

extern "C" fn select_all(view: Id, _: Id, _: Id) {
    event(view, Event::Key(Key::SelectAll));
}

extern "C" fn paste(view: Id, _: Id, _: Id) {
    // This is the only clipboard read. It runs only for the Paste action.
    let board = get(class(c"NSPasteboard"), c"generalPasteboard");
    let value = msg!(Id, board, c"stringForType:", Id => unsafe { NSPasteboardTypeString });
    let text = read_string(value);
    if !text.is_empty() {
        event(view, Event::Text(text));
    }
}

impl Panel {
    fn attach_view(self, limits: bool) -> bool {
        let frame = rect_property(self.window, c"contentLayoutRect");
        let view = msg!(Id, get(self.canvas, c"alloc"), c"initWithFrame:", Rect => frame);
        if view.is_null() {
            return false;
        }
        let tracking = msg!(Id, get(class(c"NSTrackingArea"), c"alloc"),
            c"initWithRect:options:owner:userInfo:",
            Rect => frame, usize => 0x01 | 0x02 | 0x20 | 0x200, Id => view, Id => NIL);
        // Enter, leave and move while key, tracking the live visible rect after resizing.
        set(view, c"addTrackingArea:", tracking);
        release(tracking);
        let ui = Ui::new(&language(), limits);
        let interval = ui.interval_ms();
        UI.set(Some(ui));
        VIEW.set(view);
        set(self.window, c"setContentView:", view);
        release(view); // NSWindow now owns the view.
        schedule(view, interval);
        true
    }

    fn show(self, limits: bool) {
        let view = VIEW.get();
        if view.is_null() {
            if !self.attach_view(limits) {
                return;
            }
        } else if limits {
            event(view, Event::Limits);
        } else {
            event(view, Event::Tick);
        }
        if msg!(Bool, self.window, c"isMiniaturized") == YES {
            set(self.window, c"deminiaturize:", NIL);
        }
        set(self.window, c"makeKeyAndOrderFront:", NIL);
        msg!(Bool, self.window, c"makeFirstResponder:", Id => VIEW.get());
        msg!((), self.app, c"activateIgnoringOtherApps:", Bool => YES);
    }

    fn detach_view(self) {
        if VIEW.replace(NIL).is_null() {
            return;
        }
        INSIDE.set(false);
        stop_timer();
        msg!(Bool, self.window, c"makeFirstResponder:", Id => NIL);
        set(self.window, c"setContentView:", NIL);
        let _ = UI.take();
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

extern "C" fn resume(_: Id, _: Id, _: Id) {
    event(VIEW.get(), Event::Tick);
}

extern "C" fn will_close(_: Id, _: Id, _: Id) {
    if let Some(panel) = PANEL.get() {
        panel.detach_view();
    }
}

extern "C" fn will_terminate(_: Id, _: Id, _: Id) {
    // -terminate: can exit without returning from -run or closing each window.
    READY.store(false, Ordering::Release);
    if let Some(panel) = PANEL.take() {
        panel.detach_view();
    }
}

fn allocate(parent: &CStr, name: &CStr) -> io::Result<Id> {
    let class = unsafe { objc_allocateClassPair(class(parent), name.as_ptr(), 0) };
    if class.is_null() {
        return Err(io::Error::other("Could not allocate an AppKit class"));
    }
    Ok(class)
}

fn method(class: Id, name: &CStr, imp: *const c_void, signature: &CStr) -> io::Result<()> {
    if unsafe { class_addMethod(class, sel(name), imp, signature.as_ptr()) } == NO {
        return Err(io::Error::other("Could not register an AppKit callback"));
    }
    Ok(())
}

fn make_canvas() -> io::Result<Id> {
    let view = allocate(c"NSView", c"TouchGrassCanvas")?;
    let boolean = if cfg!(target_arch = "aarch64") {
        c"B@:"
    } else {
        c"c@:"
    };
    for name in [c"isFlipped", c"isOpaque", c"acceptsFirstResponder"] {
        method(view, name, yes as _, boolean)?;
    }
    method(
        view,
        c"drawRect:",
        draw as _,
        c"v@:{CGRect={CGPoint=dd}{CGSize=dd}}",
    )?;
    for name in [
        c"mouseDown:",
        c"mouseUp:",
        c"mouseMoved:",
        c"mouseDragged:",
        c"mouseEntered:",
    ] {
        method(view, name, mouse as _, c"v@:@")?;
    }
    method(view, c"mouseExited:", mouse_exited as _, c"v@:@")?;
    method(view, c"scrollWheel:", scroll as _, c"v@:@")?;
    method(view, c"keyDown:", key_down as _, c"v@:@")?;
    method(view, c"selectAll:", select_all as _, c"v@:@")?;
    method(view, c"paste:", paste as _, c"v@:@")?;
    method(view, c"tick:", tick as _, c"v@:@")?;
    unsafe { objc_registerClassPair(view) };
    Ok(view)
}

fn make_delegate() -> io::Result<Id> {
    let class = allocate(c"NSObject", c"TouchGrassWindowDelegate")?;
    let arm = cfg!(target_arch = "aarch64");
    method(
        class,
        c"applicationDidFinishLaunching:",
        show_panel as _,
        c"v@:@",
    )?;
    method(
        class,
        c"applicationShouldHandleReopen:hasVisibleWindows:",
        dock_reopen as _,
        if arm { c"B@:@B" } else { c"c@:@c" },
    )?;
    method(
        class,
        c"applicationShouldTerminateAfterLastWindowClosed:",
        keep_running as _,
        if arm { c"B@:@" } else { c"c@:@" },
    )?;
    method(class, c"windowWillClose:", will_close as _, c"v@:@")?;
    method(
        class,
        c"applicationWillTerminate:",
        will_terminate as _,
        c"v@:@",
    )?;
    for name in [
        c"windowDidBecomeKey:",
        c"windowDidDeminiaturize:",
        c"applicationDidUnhide:",
    ] {
        method(class, name, resume as _, c"v@:@")?;
    }
    method(class, c"showPanel:", show_panel as _, c"v@:@")?;
    method(class, c"showLimits:", show_limits as _, c"v@:@")?;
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
    let language = language();
    let local = |en, ru, es, de| match language.split('-').next() {
        Some("ru") => ru,
        Some("es") => es,
        Some("de") => de,
        _ => en,
    };
    let bar = get(class(c"NSMenu"), c"new");
    let app = submenu(bar, c"Touch Grass!");
    let show = command(
        app,
        local(
            c"Show Dashboard",
            c"Открыть панель",
            c"Mostrar panel",
            c"Übersicht anzeigen",
        ),
        c"showPanel:",
        c"1",
    );
    let limits = command(
        app,
        local(
            c"Daily Limit…",
            c"Лимит на день…",
            c"Límite diario…",
            c"Tageslimit…",
        ),
        c"showLimits:",
        c",",
    );
    set(show, c"setTarget:", panel.delegate);
    set(limits, c"setTarget:", panel.delegate);
    separator(app);
    command(
        app,
        local(
            c"Hide Touch Grass!",
            c"Скрыть Touch Grass!",
            c"Ocultar Touch Grass!",
            c"Touch Grass! ausblenden",
        ),
        c"hide:",
        c"h",
    );
    command(
        app,
        local(
            c"Quit Touch Grass!",
            c"Завершить Touch Grass!",
            c"Salir de Touch Grass!",
            c"Touch Grass! beenden",
        ),
        c"terminate:",
        c"q",
    );
    let edit = submenu(bar, local(c"Edit", c"Правка", c"Edición", c"Bearbeiten"));
    command(
        edit,
        local(c"Paste", c"Вставить", c"Pegar", c"Einsetzen"),
        c"paste:",
        c"v",
    );
    command(
        edit,
        local(
            c"Select All",
            c"Выбрать всё",
            c"Seleccionar todo",
            c"Alles auswählen",
        ),
        c"selectAll:",
        c"a",
    );
    let window = submenu(bar, local(c"Window", c"Окно", c"Ventana", c"Fenster"));
    command(
        window,
        local(c"Minimize", c"Свернуть", c"Minimizar", c"Im Dock ablegen"),
        c"performMiniaturize:",
        c"m",
    );
    command(
        window,
        local(c"Zoom", c"Изменить масштаб", c"Zoom", c"Zoomen"),
        c"performZoom:",
        c"",
    );
    command(
        window,
        local(c"Close", c"Закрыть", c"Cerrar", c"Schließen"),
        c"performClose:",
        c"w",
    );
    set(panel.app, c"setMainMenu:", bar);
    set(panel.app, c"setWindowsMenu:", window);
    release(bar);
}

fn run_app() -> io::Result<()> {
    let app = get(class(c"NSApplication"), c"sharedApplication");
    if app.is_null() || msg!(Bool, app, c"setActivationPolicy:", isize => 0) == NO {
        return Err(io::Error::other("Could not activate Touch Grass!"));
    }
    let canvas = make_canvas()?;
    let delegate = make_delegate()?;
    let screen = get(class(c"NSScreen"), c"mainScreen");
    let frame = if screen.is_null() {
        FRAME
    } else {
        initial_frame(rect_property(screen, c"visibleFrame").size)
    };
    let allocated = get(class(c"NSWindow"), c"alloc");
    let window = msg!(
        Id, allocated, c"initWithContentRect:styleMask:backing:defer:",
        Rect => frame, usize => 15, usize => 2, Bool => NO,
    );
    if window.is_null() {
        release(delegate);
        return Err(io::Error::other("Could not allocate a dashboard window"));
    }
    let panel = Panel {
        app,
        window,
        delegate,
        canvas,
    };
    let appearance = msg!(Id, class(c"NSAppearance"), c"appearanceNamed:", Id => unsafe { NSAppearanceNameDarkAqua });
    set(window, c"setAppearance:", appearance);
    set(window, c"setTitle:", string(c"Touch Grass!"));
    msg!((), window, c"setContentMinSize:", Size => MINIMUM);
    msg!((), window, c"setReleasedWhenClosed:", Bool => NO);
    msg!((), window, c"setAcceptsMouseMovedEvents:", Bool => YES);
    msg!((), window, c"setRestorable:", Bool => NO);
    msg!((), window, c"center");
    msg!(Bool, window, c"setFrameAutosaveName:", Id => string(c"TouchGrassNativeDashboard"));
    if !panel.attach_view(false) {
        release(window);
        release(delegate);
        return Err(io::Error::other("Could not create the dashboard view"));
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
    fn hidden_window_finishes_edits_then_suspends_idle_polling() {
        assert_eq!(timer_delay(16, false), Some(16));
        assert_eq!(timer_delay(16, true), Some(160));
        assert_eq!(timer_delay(160, true), Some(160));
        assert_eq!(timer_delay(45, true), Some(160));
        assert_eq!(timer_delay(1000, true), None);
        assert_eq!(timer_delay(1000, false), Some(1000));
    }

    #[test]
    fn initial_window_fits_small_displays_and_has_a_maximum() {
        for (height, expected) in [(640.0, 576.0), (1110.0, 805.0), (500.0, 540.0)] {
            let frame = initial_frame(Size {
                width: 1280.0,
                height,
            });
            assert_eq!(frame.size.height, expected);
            assert_eq!(frame.size.width, 1024.0);
        }
    }

    #[test]
    fn native_input_uses_logical_points_and_appkit_key_codes() {
        assert_eq!(scroll_amount(-1.0, false), 64.0);
        assert_eq!(scroll_amount(2.5, true), -2.5);
        assert_eq!(key(0x30, false), Some(Key::Tab));
        assert_eq!(key(0x30, true), Some(Key::BackTab));
        assert_eq!(key(0x4c, false), Some(Key::Enter));
        assert_eq!(key(0x31, false), Some(Key::Space));
        assert_eq!(key(0x00, false), None);
    }

    #[test]
    fn canvas_coordinates_keep_fractional_points() {
        let rect: Rect = crate::native::Rect {
            x: 1.25,
            y: -7.5,
            w: 240.0,
            h: 48.5,
        }
        .into();
        assert_eq!((rect.x, rect.y), (1.25, -7.5));
        assert_eq!((rect.size.width, rect.size.height), (240.0, 48.5));
        assert_eq!(std::mem::size_of::<Rect>(), 32);
    }
}
