//! Platform independent Touch Grass! interface. Coordinates in logical pixels
//! from the top left. Colors are opaque 0xRRGGBB.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Rect {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Align {
    Left,
    Center,
    Right,
}
#[derive(PartialEq, Debug)]
pub enum Draw {
    Fill(Rect, f32, u32), // rect, corner radius (0 = sharp, 1/2 size = circular), color
    Line(Vec<(f32, f32)>, f32, u32), // open polyline, thickness, color
    Polygon(Vec<(f32, f32)>, u32), // closed filled path
    Text(Rect, String, f32, bool, Align, u32), // single line, font size in logical px, semibold, alignment, color. Center vertically, ellipsis overflow
    Clip(Rect),                                // push clip
    EndClip,                                   // pop
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Key {
    Escape,
    Enter,
    Tab,
    BackTab,
    Backspace,
    Delete,
    Up,
    Down,
    Left,
    Right,
    Home,
    End,
    Space,
    SelectAll,
}
pub enum Event {
    Move(f32, f32),
    Leave,
    Down(f32, f32),
    Up(f32, f32),
    Scroll(f32), // + toward page bottom (e.g. 64 per wheel notch)
    Key(Key),
    Text(String), // printable typing & paste, no space (use Key::Space)
    #[cfg(windows)]
    File(String),
    Limits, // open editor e.g. request from extension
    Tick,
}

mod labels;
mod paint;
#[cfg(test)]
mod tests;
mod view;
use crate::{budget::PAUSE_INDEFINITELY, server::native::Client};
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};
use std::time::{Duration, Instant};

const STATE: &str = "/api/state";
const DESKTOP: &str = "/api/desktop";
const RULES: &str = "/api/rules";
const WIFI: &str = "/api/wifi";
const PAIR: &str = "/api/pair";
const LIMIT: &str = "/api/limit";
const PAUSE: &str = "/api/pause";
const SERVICES: [&str; 3] = ["youtube", "instagram", "tiktok"];
const LANGS: [&str; 4] = ["en", "ru", "es", "de"];

#[derive(Clone, Copy, PartialEq, Debug)]
enum Page {
    Home,
    Limit,
    Settings,
    Sites,
    Pair,
    Stats,
}
#[derive(Clone, PartialEq, Debug)]
enum A {
    Go(Page),
    #[cfg(windows)]
    ShowUpdate,
    #[cfg(windows)]
    DailyUpdates,
    #[cfg(windows)]
    Update(crate::windows_update::Action),
    Back,
    Pause(i64),
    Minutes(i64),
    Always(bool),
    Save,
    Expand,
    Service(String),
    Shortcut(String),
    NewApp,
    App(String, u8),
    Clip(String, u8),
    Own(String, bool),
    Input,
    Add,
    Browse,
    Remove(String),
    Language(usize),
    Insight,
    ToggleSites,
    Address,
    Invite,
    Cancel,
    Disable,
    Usb,
    More,
    Study,
    Web,
}
struct Field {
    value: String,
    cursor: usize,
    all: bool,
}
impl Field {
    fn new(value: String) -> Self {
        Self {
            cursor: value.len(),
            value,
            all: true,
        }
    }
    fn minutes(&self) -> Option<i64> {
        self.value.parse().ok().filter(|n| (1..=1440).contains(n))
    }
    fn erase(&mut self, back: bool) {
        if self.all {
            *self = Self::new(String::new());
            self.all = false;
            return;
        }
        if back {
            if let Some((i, _)) = self.value[..self.cursor].char_indices().next_back() {
                self.value.remove(i);
                self.cursor = i;
            }
        } else if self.cursor < self.value.len() {
            self.value.remove(self.cursor);
        }
    }
    fn insert(&mut self, v: &str, number: bool) {
        let v = v.trim_matches(|c: char| c.is_control());
        if v.is_empty()
            || (number && !v.bytes().all(|b| b.is_ascii_digit()))
            || v.chars().any(char::is_control)
        {
            return;
        }
        let len = if self.all { 0 } else { self.value.len() };
        if len + v.len() > if number { 4 } else { 512 } {
            return;
        }
        if self.all {
            self.erase(true)
        }
        self.value.insert_str(self.cursor, v);
        self.cursor += v.len();
    }
}

struct Invite {
    id: String,
    modules: Vec<String>,
    expires: Instant,
}
pub struct Ui {
    client: Client,
    pending: usize,
    last_poll: Instant,
    pause_span: i64,
    last_edit: Option<Instant>,
    state: Value,
    desktop: Value,
    wifi: Value,
    address: String,
    code: Option<Invite>,
    waiting: bool,
    paired: bool,
    confirm: bool,
    more: bool,
    usb: Option<Instant>,
    lang: usize,
    insight: bool,
    page: Page,
    expanded: bool,
    detail: String,
    preferred: BTreeMap<String, u8>,
    field: Field,
    always: bool,
    browse: bool,
    edit_for: String,
    notice: Option<(&'static str, Instant)>,
    hits: Vec<(Rect, A)>,
    fixed_hits: usize,
    point: Option<(f32, f32)>,
    focus: Option<A>,
    tab: Option<usize>,
    pressed: Option<A>,
    scroll: f32,
    max_scroll: f32,
    view: Rect,
    motion: Option<Instant>,
    jump: Option<A>,
    first_limit: bool,
    offline: bool,
    #[cfg(windows)]
    update: crate::windows_update::Status,
    #[cfg(windows)]
    daily_updates: bool,
}
impl Ui {
    fn tr(&self, key: &str) -> &'static str {
        labels::get(self.lang, key)
    }
    pub(crate) fn config() -> Value {
        crate::data_dir()
            .ok()
            .and_then(|d| std::fs::read(d.join("appearance.json")).ok())
            .and_then(|s| serde_json::from_slice::<Value>(&s).ok())
            .unwrap_or_default()
    }
    pub fn new(language: &str, limits: bool) -> Self {
        Self::from_config(language, limits, Self::config())
    }
    fn from_config(language: &str, limits: bool, config: Value) -> Self {
        let locale = config["lang"]
            .as_str()
            .unwrap_or(language)
            .to_ascii_lowercase();
        let mut s = Self {
            client: Client::new(),
            pending: 0,
            last_poll: Instant::now(),
            pause_span: 0,
            last_edit: None,
            state: Value::Null,
            desktop: Value::Null,
            wifi: Value::Null,
            address: String::new(),
            code: None,
            waiting: false,
            paired: false,
            confirm: false,
            more: false,
            usb: None,
            lang: LANGS
                .iter()
                .position(|v| locale.starts_with(v))
                .unwrap_or(0),
            insight: config["insight"].as_bool().unwrap_or(true),
            page: Page::Home,
            expanded: false,
            detail: String::new(),
            preferred: BTreeMap::new(),
            field: Field::new(String::new()),
            always: false,
            browse: false,
            edit_for: String::new(),
            notice: None,
            hits: vec![],
            fixed_hits: 0,
            point: None,
            focus: None,
            tab: None,
            pressed: None,
            scroll: 0.,
            max_scroll: 0.,
            view: r(0., 0., 0., 0.),
            motion: None,
            jump: None,
            first_limit: limits,
            offline: false,
            #[cfg(windows)]
            update: crate::windows_update::status(),
            #[cfg(windows)]
            daily_updates: config["dailyUpdates"].as_bool().unwrap_or(true),
        };
        s.request(STATE, None);
        s.request(DESKTOP, None);
        s
    }
    fn appearance(&mut self) {
        #[cfg(not(windows))]
        let cfg = json!({"lang":LANGS[self.lang],"insight":self.insight});
        #[cfg(windows)]
        let cfg = json!({"lang":LANGS[self.lang],"insight":self.insight,"dailyUpdates":self.daily_updates});
        if crate::data_dir()
            .and_then(|p| crate::server::persist(&p.join("appearance.json"), &cfg))
            .is_err()
        {
            self.note("notSaved");
        }
    }
    fn request(&mut self, path: &str, data: Option<Value>) {
        self.client.request(path, data);
        self.pending += 1;
    }
    fn note(&mut self, s: &'static str) {
        self.notice = Some((s, Instant::now() + Duration::from_secs(3)))
    }
    fn refresh(&mut self) -> bool {
        let mut changed = false;
        #[cfg(windows)]
        {
            let status = crate::windows_update::status();
            changed |= self.update != status;
            self.update = status;
        }
        while let Some((path, result)) = self.client.poll() {
            self.pending = self.pending.saturating_sub(1);
            let Ok(v) = result else {
                if path == STATE {
                    self.offline = true
                }
                if path == WIFI {
                    self.waiting = false
                }
                self.note(match path.as_str() {
                    STATE => "offline",
                    WIFI => "retryHost",
                    _ => "notSaved",
                });
                changed = true;
                continue;
            };
            match path.as_str() {
                WIFI => {
                    changed = true;
                    if let Some(matrix) = v["modules"].as_array() {
                        let id = string(&v["invite_id"]);
                        if self.waiting && self.page == Page::Pair {
                            self.code = Some(Invite {
                                id,
                                modules: matrix.iter().map(string).collect(),
                                expires: Instant::now()
                                    + Duration::from_secs(num(&v["seconds"]) as u64),
                            });
                            self.scroll = 0.;
                            self.focus = None;
                        } else {
                            self.cancel(id)
                        }
                        self.waiting = false;
                    } else if v["addresses"].is_array() {
                        if let Some(c) = &self.code
                            && (v["invite_id"] != c.id || !yes(&v["pending"]))
                        {
                            self.paired = v["invite_id"] == c.id && yes(&v["claimed"]);
                            self.code = None;
                            if !self.paired {
                                self.note("expiredCode")
                            }
                        }
                        let addresses = array(&v["addresses"]);
                        if !addresses.contains(&self.address) {
                            self.address = addresses
                                .iter()
                                .find(|a| v["address"] == **a)
                                .or(addresses.first())
                                .cloned()
                                .unwrap_or_default()
                        }
                        self.wifi = v;
                    }
                }
                PAIR => {
                    self.usb = Some(Instant::now() + Duration::from_secs(90));
                    changed = true
                }
                DESKTOP if v["os"].is_string() => {
                    changed |= self.desktop != v;
                    self.desktop = v
                }
                _ => {
                    if path == STATE && self.offline {
                        changed = true;
                        self.offline = false
                    }
                    let mut old = std::mem::replace(&mut self.state, v);
                    if old["paused_until"] != self.state["paused_until"] {
                        self.pause_span = match self.pause_left() {
                            0 => 0,
                            1..=300 => 300,
                            301..=900 => 900,
                            _ => 1800,
                        };
                    }
                    if old.is_object() {
                        let before = num(&old["now"]);
                        let after = num(&self.state["now"]);
                        changed |= old["devices"].as_array().into_iter().flatten().any(|d| {
                            let cutoff = num(&d["last_seen"]) + 30;
                            before < cutoff && after >= cutoff
                        });
                        old["now"] = self.state["now"].clone()
                    }
                    changed |= old != self.state
                        || self.pause_left() > 0
                        || self.code.is_some()
                        || self.usb.is_some();
                    if self.first_limit {
                        self.first_limit = false;
                        self.go(Page::Limit);
                    }
                    if path == LIMIT {
                        self.go(Page::Home);
                        self.note("changed")
                    }
                }
            }
        }
        let now = Instant::now();
        if self.notice.is_some_and(|(_, t)| now >= t) {
            self.notice = None;
            changed = true
        }
        if self.usb.is_some_and(|t| now >= t) {
            self.usb = None;
            changed = true
        }
        if self.code.as_ref().is_some_and(|c| c.expires <= now) {
            self.stop_code();
            self.note("expiredCode");
            changed = true
        }
        if self
            .last_edit
            .is_some_and(|t| t.elapsed().as_millis() >= 450)
        {
            self.commit_custom();
            changed = true
        }
        if self.pending == 0 && self.last_poll.elapsed().as_millis() >= 950 {
            self.last_poll = now;
            self.request(STATE, None);
            if self.page == Page::Pair && self.code.is_some() {
                self.request(WIFI, None)
            }
            if self.page == Page::Sites
                || !self.desktop["app_timers"]
                    .as_object()
                    .is_none_or(|o| o.is_empty())
                || self.expanded
            {
                self.request(DESKTOP, None)
            }
        }
        if self.motion.is_some() {
            if self.motion.is_some_and(|t| t.elapsed().as_millis() >= 160) {
                self.motion = None
            }
            changed = true
        }
        changed
    }
    fn pause_left(&self) -> i64 {
        (num(&self.state["paused_until"]) - num(&self.state["now"])).max(0)
    }
    fn paused(&self) -> bool {
        yes(&self.state["paused_indefinitely"]) || self.pause_left() > 0
    }
    pub fn interval_ms(&self) -> u32 {
        if self.motion.is_some() {
            16
        } else if self.pending != 0 {
            45
        } else if self.last_edit.is_some() {
            160
        } else {
            1000
        }
    }
    fn hit(&self) -> Option<A> {
        let (x, y) = self.point?;
        let visible = if self.view.contains(x, y) {
            &self.hits[..]
        } else {
            &self.hits[..self.fixed_hits]
        };
        visible
            .iter()
            .rev()
            .find(|(b, _)| b.contains(x, y))
            .map(|(_, a)| a.clone())
    }
    pub fn pointer(&self) -> bool {
        self.hit().is_some()
    }
    #[cfg(windows)]
    pub fn take_browse(&mut self) -> bool {
        std::mem::take(&mut self.browse)
    }
    fn go(&mut self, page: Page) {
        if self.page == Page::Pair {
            self.stop_code()
        }
        self.page = page;
        self.scroll = 0.;
        self.tab = None;
        self.focus = None;
        self.motion = Some(Instant::now());
        self.notice = None;
        self.paired = false;
        self.confirm = false;
        self.more = false;
        self.usb = None;
        self.edit_for.clear();
        self.detail.clear();
        self.expanded = false;
        self.field = Field::new(String::new());
        self.jump = None;
        if page == Page::Limit {
            self.always = yes(&self.state["rules"]["always"]);
            self.field = Field::new((num(&self.state["limit_seconds"]) / 60).max(1).to_string());
            if !self.always {
                self.focus = Some(A::Input)
            }
        }
        if page == Page::Pair {
            self.request(WIFI, None)
        }
        if page == Page::Sites {
            self.request(DESKTOP, None)
        }
    }
    fn cancel(&mut self, id: String) {
        self.request(WIFI, Some(json!({"cancel":true,"invite_id":id})));
    }
    fn stop_code(&mut self) {
        self.waiting = false;
        if let Some(c) = self.code.take() {
            self.cancel(c.id)
        }
    }
    fn set_focus(&mut self, a: Option<A>) {
        if self.focus == Some(A::Input) && a != self.focus && self.last_edit.is_some() {
            self.commit_custom();
        }
        self.focus = a;
    }
    fn keyboard(&mut self, k: Key) {
        if k == Key::Escape {
            if self.page == Page::Home && self.expanded {
                self.activate(A::Expand)
            } else {
                self.activate(A::Back)
            }
            return;
        }
        if matches!(k, Key::Tab | Key::BackTab) {
            let count = self.hits.len();
            if count != 0 {
                let i = self
                    .tab
                    .filter(|i| {
                        self.hits
                            .get(*i)
                            .is_some_and(|(_, a)| Some(a) == self.focus.as_ref())
                    })
                    .or_else(|| {
                        self.hits
                            .iter()
                            .position(|(_, a)| Some(a) == self.focus.as_ref())
                    });
                let next = if k == Key::Tab {
                    i.map_or(0, |i| (i + 1) % count)
                } else {
                    i.map_or(count - 1, |i| (i + count - 1) % count)
                };
                let a = self.hits[next].1.clone();
                self.tab = Some(next);
                self.set_focus(Some(a.clone()));
                self.jump = Some(a);
            }
            return;
        }
        if self.focus == Some(A::Input) {
            let f = &mut self.field;
            match k {
                Key::SelectAll => f.all = true,
                Key::Home => {
                    f.all = false;
                    f.cursor = 0;
                }
                Key::End => {
                    f.all = false;
                    f.cursor = f.value.len()
                }
                Key::Left => {
                    f.cursor = if f.all {
                        0
                    } else {
                        f.value[..f.cursor]
                            .char_indices()
                            .next_back()
                            .map_or(0, |(i, _)| i)
                    };
                    f.all = false
                }
                Key::Right => {
                    f.cursor = if f.all {
                        f.value.len()
                    } else {
                        f.cursor + f.value[f.cursor..].chars().next().map_or(0, char::len_utf8)
                    };
                    f.all = false
                }
                Key::Backspace | Key::Delete => {
                    f.erase(k == Key::Backspace);
                    self.typing()
                }
                Key::Space if self.adding() => self.field.insert(" ", false),
                Key::Enter => {
                    if self.page == Page::Limit {
                        self.activate(A::Save)
                    } else if self.adding() {
                        self.activate(A::Add)
                    } else {
                        self.commit_custom()
                    }
                }
                _ => {}
            }
        } else if matches!(k, Key::Enter | Key::Space) {
            if let Some(a) = self.focus.clone() {
                self.activate(a)
            }
        } else {
            self.scroll = match k {
                Key::Up => self.scroll - 72.,
                Key::Down => self.scroll + 72.,
                Key::Home => 0.,
                Key::End => self.max_scroll,
                _ => self.scroll,
            }
            .clamp(0., self.max_scroll)
        }
    }
    fn adding(&self) -> bool {
        self.page == Page::Home && self.edit_for.is_empty()
    }
    fn typing(&mut self) {
        if !self.edit_for.is_empty() {
            self.last_edit = Some(Instant::now())
        }
    }
    pub fn event(&mut self, event: Event) -> bool {
        match event {
            Event::Tick => return self.refresh(),
            Event::Limits => {
                if self.state.is_null() {
                    self.first_limit = true
                } else {
                    self.commit_custom();
                    self.go(Page::Limit)
                }
            }
            Event::Move(x, y) => {
                let old = self.hit();
                self.point = Some((x, y));
                return self.hit() != old;
            }
            Event::Leave => {
                self.point = None;
                self.pressed = None
            }
            Event::Down(x, y) => {
                self.tab = None;
                self.point = Some((x, y));
                self.pressed = self.hit();
                self.set_focus(self.pressed.clone())
            }
            Event::Up(x, y) => {
                self.point = Some((x, y));
                if let Some(a) = self.pressed.take()
                    && self.hit().as_ref() == Some(&a)
                {
                    self.activate(a)
                }
            }
            Event::Scroll(d) => {
                self.pressed = None;
                let old = self.scroll;
                self.scroll = (self.scroll + d).clamp(0., self.max_scroll);
                return old != self.scroll;
            }
            Event::Key(k) => {
                self.point = None;
                self.keyboard(k)
            }
            Event::Text(s) if self.focus == Some(A::Input) => {
                let numeric = !self.adding();
                self.field.insert(&s, numeric);
                self.typing();
            }
            Event::Text(_) => return false,
            #[cfg(windows)]
            Event::File(name) => {
                self.field = Field::new(name);
                self.focus = Some(A::Input)
            }
        }
        true
    }

    fn activate(&mut self, a: A) {
        if self.state.is_null() {
            return;
        }
        if a != A::Input && self.last_edit.is_some() {
            self.commit_custom()
        }
        match a {
            A::Go(p) => self.go(p),
            #[cfg(windows)]
            A::ShowUpdate => self.go(Page::Settings),
            #[cfg(windows)]
            A::DailyUpdates => {
                self.daily_updates = !self.daily_updates;
                self.appearance();
                crate::windows_update::auto(self.daily_updates);
            }
            #[cfg(windows)]
            A::Update(action) => {
                crate::windows_update::request(action, self.tr("setupFailed"));
                self.update = crate::windows_update::status();
            }
            A::Back => {
                if self.code.is_some() || self.waiting {
                    self.activate(A::Cancel)
                } else if self.page == Page::Stats {
                    self.go(Page::Settings)
                } else {
                    self.go(Page::Home)
                }
            }
            A::Pause(m) => self.request(PAUSE, Some(json!({"minutes":m}))),
            A::Always(on) => {
                self.always = on;
                if !on {
                    self.field.all = true;
                    self.focus = Some(A::Input)
                }
            }
            A::Minutes(m) => {
                self.field = Field::new(m.to_string());
                self.focus = Some(A::Input)
            }
            A::Save => {
                let minutes = if self.always {
                    Some((num(&self.state["limit_seconds"]) / 60).max(1))
                } else {
                    self.field.minutes()
                };
                if let Some(m) = minutes {
                    self.request(
                        LIMIT,
                        Some(json!({"limit_seconds":m*60,"always":self.always})),
                    )
                } else {
                    self.note("invalidMinutes")
                }
            }
            A::Language(n) => {
                self.lang = n;
                self.appearance()
            }
            A::Insight => {
                self.insight = !self.insight;
                self.appearance();
                if !self.insight {
                    self.note("insightHidden")
                }
            }
            A::ToggleSites => {
                self.desktop["sites"] = json!(!yes(&self.desktop["sites"]));
                self.persist_pc()
            }
            A::Expand => {
                self.expanded = !self.expanded;
                self.open_rule("");
                if !self.expanded {
                    self.scroll = 0.
                }
                self.jump = Some(A::Expand);
            }
            A::Shortcut(k) => {
                self.expanded = true;
                self.open_rule(&k);
                self.focus = Some(A::Input);
                self.jump = Some(A::Input);
            }
            A::NewApp => {
                self.open_rule("");
                self.focus = Some(A::Input);
                self.jump = Some(A::Input);
            }
            A::Service(k) => {
                self.expanded = true;
                if self.detail == k {
                    self.open_rule("")
                } else {
                    self.open_rule(&k)
                }
                self.jump = Some(A::Service(k));
            }
            A::App(k, m) => self.change(&k, Some(m), None),
            A::Clip(k, m) => self.change(&k, None, Some(m)),
            A::Own(k, own) => {
                let sec = if own {
                    self.custom(&k).or(Some(1800))
                } else {
                    None
                };
                self.write_custom(&k, sec);
                self.open_rule(&k);
                if own {
                    self.focus = Some(A::Input);
                    self.jump = Some(A::Input)
                }
            }
            A::Input => {
                self.field.all = true;
                self.focus = Some(A::Input)
            }
            A::Add => {
                let mut k = self.field.value.trim().to_lowercase();
                if cfg!(windows) && !k.ends_with(".exe") {
                    k.push_str(".exe")
                }
                if !crate::desktop::valid_app(&k) {
                    self.note("badApp");
                    return;
                }
                let names = self.pc_apps();
                if !names.contains(&k) {
                    if names.len() >= 64 {
                        self.note("maxApps");
                        return;
                    }
                    self.change(&k, Some(1), None);
                }
                self.open_rule(&k);
                self.jump = Some(A::Service(k));
            }
            A::Remove(k) => {
                self.change(&k, Some(0), None);
                self.open_rule("")
            }
            A::Browse => self.browse = true,
            A::Address => {
                let list = array(&self.wifi["addresses"]);
                if let Some(i) = list.iter().position(|v| *v == self.address) {
                    self.address = list[(i + 1) % list.len()].clone()
                }
            }
            A::Invite => {
                if !self.waiting {
                    if self.address.is_empty() {
                        self.request(WIFI, None)
                    } else {
                        self.waiting = true;
                        self.confirm = false;
                        self.request(WIFI, Some(json!({"address":self.address})));
                    }
                }
            }
            A::Cancel => {
                self.stop_code();
                self.confirm = false;
                self.request(WIFI, None)
            }
            A::Disable => {
                if self.confirm {
                    self.request(WIFI, Some(json!({"enabled":false})));
                    self.request(WIFI, None);
                    self.confirm = false;
                } else {
                    self.confirm = true;
                    self.jump = Some(A::Disable)
                }
            }
            A::More => {
                self.more = !self.more;
                self.jump = Some(A::More)
            }
            A::Usb => self.request(PAIR, Some(json!({}))),
            A::Study | A::Web => {
                let url = if a == A::Web {
                    crate::DASHBOARD
                } else {
                    "https://datareportal.com/reports/digital-2025-july-global-statshot/"
                };
                if open::that_detached(url).is_err() {
                    self.note("offline")
                }
            }
        }
    }
    fn pc_apps(&self) -> BTreeSet<String> {
        array(&self.desktop["apps"])
            .into_iter()
            .chain(array(&self.desktop["blocked_apps"]))
            .collect()
    }
    fn custom(&self, k: &str) -> Option<i64> {
        if SERVICES.contains(&k) {
            self.state["rules"]["app_limits"][k].as_i64()
        } else {
            self.desktop["app_limits"][k].as_i64()
        }
    }
    fn open_rule(&mut self, k: &str) {
        self.detail = k.into();
        self.motion = Some(Instant::now());
        self.edit_for.clear();
        if let Some(n) = self.custom(k) {
            self.field = Field::new((n / 60).to_string());
            self.edit_for = k.into()
        } else {
            self.field = Field::new(String::new())
        }
    }
    pub fn commit_custom(&mut self) {
        if self.last_edit.take().is_none() || self.edit_for.is_empty() {
            return;
        }
        let k = self.edit_for.clone();
        if let Some(m) = self.field.minutes() {
            self.write_custom(&k, Some(m * 60));
        } else {
            self.open_rule(&k);
            self.note("invalidMinutes")
        }
    }
    fn write_custom(&mut self, k: &str, seconds: Option<i64>) {
        if SERVICES.contains(&k) {
            set_time(&mut self.state["rules"], k, seconds);
            self.persist_rules();
        } else {
            set_time(&mut self.desktop, k, seconds);
            self.persist_pc()
        }
    }
    fn persist_rules(&mut self) {
        let rules = &mut self.state["rules"];
        for key in ["block_shorts", "block_reels"] {
            if rules[key].is_null() {
                rules[key] = json!(false)
            }
        }
        if rules["app_limits"].is_null() {
            rules["app_limits"] = json!({})
        }
        let snapshot = rules.clone();
        self.request(RULES, Some(snapshot));
    }
    fn persist_pc(&mut self) {
        let d = &self.desktop;
        let body = json!({"apps":d["apps"],"blocked_apps":d["blocked_apps"],"app_limits":d["app_limits"],"sites":d["sites"]});
        self.request(DESKTOP, Some(body));
        self.request(DESKTOP, None)
    }
    fn modes(&self, k: &str) -> (u8, u8) {
        if SERVICES.contains(&k) {
            modes(&self.state["rules"], k)
        } else if array(&self.desktop["blocked_apps"]).iter().any(|a| a == k) {
            (2, 0)
        } else {
            (1, 0)
        }
    }
    fn change(&mut self, k: &str, app: Option<u8>, clip: Option<u8>) {
        if SERVICES.contains(&k) {
            let r = &mut self.state["rules"];
            let (prev, sub) = modes(r, k);
            let mode = app.unwrap_or(prev);
            let mut selected = if prev == 0 {
                sub
            } else {
                *self.preferred.get(k).unwrap_or(&0)
            };
            let flag = section_key(k);
            if let Some(n) = clip {
                selected = n;
            } else if !flag.is_empty() && yes(&r[flag]) {
                selected = 2
            }
            self.preferred.insert(k.to_owned(), selected);
            if !flag.is_empty() {
                r[flag] = json!(selected == 2)
            }
            r[k] = json!(match mode {
                1 => "all",
                2 => "always",
                _ if selected == 1 =>
                    if k == "youtube" {
                        "shorts"
                    } else {
                        "reels"
                    },
                _ => "off",
            });
            if mode == 2 || (mode == 0 && selected != 1) {
                set_time(r, k, None)
            }
            self.persist_rules()
        } else {
            for (key, n) in [("apps", 1), ("blocked_apps", 2)] {
                let mut list = array(&self.desktop[key]);
                list.retain(|v| v != k);
                if app == Some(n) {
                    list.push(k.into())
                }
                self.desktop[key] = json!(list);
            }
            if app != Some(1) {
                set_time(&mut self.desktop, k, None)
            }
            self.persist_pc();
        }
        self.open_rule(k)
    }
}
impl Drop for Ui {
    fn drop(&mut self) {
        self.commit_custom();
    }
}
fn set_time(rules: &mut Value, k: &str, time: Option<i64>) {
    let limits = &mut rules["app_limits"];
    if limits.is_null() {
        *limits = json!({})
    }
    if let Some(t) = time {
        limits[k] = json!(t)
    } else if let Some(map) = limits.as_object_mut() {
        map.remove(k);
    }
}
fn modes(rules: &Value, k: &str) -> (u8, u8) {
    let app = match rules[k].as_str() {
        Some("always") => 2,
        Some("all") => 1,
        _ => 0,
    };
    let short = if k == "tiktok" {
        0
    } else if app == 2 || yes(&rules[section_key(k)]) {
        2
    } else if app == 1 || rules[k] == "shorts" || rules[k] == "reels" {
        1
    } else {
        0
    };
    (app, short)
}
fn section(k: &str) -> &'static str {
    match k {
        "youtube" => "Shorts",
        "instagram" => "Reels",
        _ => "",
    }
}
fn section_key(k: &str) -> &'static str {
    match k {
        "youtube" => "block_shorts",
        "instagram" => "block_reels",
        _ => "",
    }
}
fn name(k: &str) -> &str {
    match k {
        "youtube" => "YouTube",
        "instagram" => "Instagram",
        "tiktok" => "TikTok",
        _ => k,
    }
}
fn array(v: &Value) -> Vec<String> {
    v.as_array().into_iter().flatten().map(string).collect()
}
fn string(v: &Value) -> String {
    v.as_str().unwrap_or_default().into()
}
fn num(v: &Value) -> i64 {
    v.as_i64().unwrap_or(0)
}
fn yes(v: &Value) -> bool {
    v.as_bool().unwrap_or(false)
}
fn r(x: f32, y: f32, w: f32, h: f32) -> Rect {
    Rect { x, y, w, h }
}
impl Rect {
    fn contains(&self, x: f32, y: f32) -> bool {
        x >= self.x && y >= self.y && x < self.x + self.w && y < self.y + self.h
    }
    fn inset(self, d: f32) -> Rect {
        r(self.x + d, self.y + d, self.w - 2. * d, self.h - 2. * d)
    }
}
fn clock(s: i64) -> String {
    if s >= 3600 {
        format!("{}:{:02}:{:02}", s / 3600, s / 60 % 60, s % 60)
    } else {
        format!("{:02}:{:02}", s / 60, s % 60)
    }
}
