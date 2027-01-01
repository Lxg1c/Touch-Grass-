use super::paint::*;
use super::*;
use std::f32::consts::TAU;

impl Ui {
    pub fn frame(&mut self, w: f32, h: f32) -> Vec<Draw> {
        let w = w.max(640.);
        let h = h.max(440.);
        let mut c = Canvas {
            mouse: self.point,
            down: self.pressed.clone(),
            // Mouse leave must not turn a previous click into keyboard focus.
            focus: self.tab.and(self.focus.clone()),
            ..Canvas::default()
        };
        c.fill(r(0., 0., w, h), 0., BG);
        let edge = ((w - 1220.) * 0.5).max(0.);
        c.icon(edge + 44., 39., "logo", GRASS);
        c.label(r(edge + 77., 0., 180., 78.), "Touch Grass!", 22., WHITE);
        let x = w - edge - 24.;
        c.panel(
            r(x - 42., 18., 42., 42.),
            A::Go(Page::Settings),
            SURFACE,
            21.,
        );
        c.icon(x - 21., 39., "settings", WHITE);
        let paused = self.paused();
        let (key, col) = if self.offline {
            ("offline", PINK)
        } else if paused {
            ("paused", AMBER)
        } else if yes(&self.state["blocked"]) {
            ("blocked", AMBER)
        } else {
            ("synced", GRASS)
        };
        let title = self.tr(key);
        let size = 49. + title.chars().count() as f32 * 7.7;
        c.fill(r(x - 54. - size, 22., size, 34.), 17., mix(BG, col, 0.10));
        c.dot(x - 38. - size, 39., 3.5, col);
        c.center(r(x - 31. - size, 22., size - 30., 34.), title, 13., col);
        #[cfg(windows)]
        if matches!(self.update, crate::windows_update::Status::Available(..))
            && self.page != Page::Settings
        {
            let area = r(x - size - 203., 21., 136., 36.);
            c.panel(area, A::ShowUpdate, GRASS, 18.);
            c.center(area, self.tr("updatePill"), 14., INK);
        }
        c.line(0., 77., w, 77., BORDER);
        if self.state.is_null() {
            return c.d;
        }
        let shift = self.motion.map_or(0., |t| {
            8. * (1. - (t.elapsed().as_secs_f32() / 0.16).min(1.)).powi(3)
        });
        let home = self.page == Page::Home;
        let (x, width, top) = if home {
            let split = (w * 0.48).min(w - 390.);
            self.dial(&mut c, edge, split - edge, h);
            c.line(split, 102., split, h - 24., BORDER);
            let pad = if w < 880. { 14. } else { 26. };
            (split + pad, w - edge - split - 2. * pad, 92.)
        } else {
            let width = (w - 60.).min(690.);
            let left = (w - width) / 2.;
            c.panel(r(left, 96., 40., 40.), A::Back, SURFACE, 20.);
            c.icon(left + 20., 116., "back", WHITE);
            let title = match self.page {
                Page::Limit => "daily",
                Page::Pair => "connect",
                Page::Settings => "settings",
                Page::Sites => "computerSites",
                _ => "annualTopic",
            };
            c.label(
                r(left + 56., 88., width - 56., 54.),
                self.tr(title),
                22.,
                WHITE,
            );
            (left, width, 150.)
        };
        let b = r(x - 4., top, width + 8., h - top - 8.);
        self.view = b;
        let count = c.hits.len();
        let base_len = c.d.len();
        for _ in 0..2 {
            c.hits.truncate(count);
            c.d.truncate(base_len);
            c.d.push(Draw::Clip(b));
            c.clip = Some(b);
            let start = top + 8. + shift - self.scroll;
            let bottom = match self.page {
                Page::Home => self.home(&mut c, x, start, width),
                Page::Limit => self.limit(&mut c, x, start, width),
                Page::Settings => self.settings(&mut c, x, start, width),
                Page::Sites => self.sites(&mut c, x, start, width),
                Page::Stats => self.stats(&mut c, x, start, width),
                Page::Pair => self.pair(&mut c, x, start, width),
            };
            c.d.push(Draw::EndClip);
            c.clip = None;
            self.max_scroll = (bottom - start + 28. - b.h).max(0.);
            let mut next = self.scroll;
            if let Some(target) = self.jump.take()
                && let Some((hit, a)) = c.hits[count..].iter().find(|(_, a)| *a == target)
            {
                let extra = match a {
                    A::Service(k) if k == &self.detail => 265.,
                    A::More if self.more => 270.,
                    A::Expand if self.expanded => 215.,
                    _ => 10.,
                };
                if hit.y + hit.h + extra > b.y + b.h {
                    next += hit.y + hit.h + extra - b.y - b.h;
                }
                if hit.y - next + self.scroll < b.y + 6. {
                    next = (hit.y - b.y + self.scroll - 6.).max(0.)
                }
            }
            next = next.clamp(0., self.max_scroll);
            if (next - self.scroll).abs() < 0.5 {
                break;
            }
            self.scroll = next;
        }
        if self.max_scroll > 0. {
            let bar = (b.h * b.h / (b.h + self.max_scroll)).max(35.);
            c.fill(
                r(
                    b.x + b.w + 4.,
                    b.y + (b.h - bar) * self.scroll / self.max_scroll,
                    4.,
                    bar,
                ),
                2.,
                0x525a57,
            );
        }
        self.fixed_hits = count;
        self.hits = std::mem::take(&mut c.hits);
        if let Some((note, _)) = self.notice {
            let width = (w - 40.).min(476.);
            let b = r((w - width) / 2., h - 62., width, 44.);
            c.fill(b, 13., 0x39453b);
            c.center(b, self.tr(note), 14., WHITE)
        }
        c.d
    }
    fn duration(&self, sec: i64) -> String {
        let min = self.tr("min");
        let hour = self.tr("hour");
        let second = self.tr("second");
        match (sec / 3600, sec / 60 % 60, sec % 60) {
            (0, 0, n) => format!("{n} {second}"),
            (0, m, 0) => format!("{m} {min}"),
            (0, m, s) => format!("{m} {min} {s} {second}"),
            (h, 0, _) => format!("{h} {hour}"),
            (h, m, _) => format!("{h} {hour} {m} {min}"),
        }
    }
    fn dial(&self, c: &mut Canvas, left: f32, width: f32, h: f32) {
        let s = &self.state;
        let indefinite = yes(&s["paused_indefinitely"]);
        let paused = self.paused();
        let always = yes(&s["rules"]["always"]) && !paused;
        let infinite = indefinite || always;
        let sec = if paused {
            self.pause_left()
        } else {
            num(&s["remaining_seconds"])
        };
        let fraction = if infinite {
            1.
        } else if paused {
            sec as f32 / self.pause_span.max(1) as f32
        } else {
            sec as f32 / num(&s["limit_seconds"]).max(1) as f32
        };
        let amber = paused || yes(&s["blocked"]);
        let x = left + width / 2.;
        let radius = ((width - 56.) / 2.)
            .min((h - if self.insight { 235. } else { 140. }) / 2.)
            .clamp(96., 222.);
        let y = 39. + h / 2. + if self.insight { 34. } else { 0. };
        if self.insight {
            let iw = (width - 36.).min(390.);
            let b = r(x - iw / 2., y - radius - 92., iw, 62.);
            let narrow = width < 378.;
            let pad = if narrow { 0. } else { 34. };
            let hover = c.hit(r(b.x, b.y, iw - 30., 62.), A::Go(Page::Stats));
            if !narrow {
                c.icon(b.x + 12., b.y + 29., "calendar", GRASS)
            }
            c.label(
                r(b.x + pad, b.y + 3., iw - pad - 26., 24.),
                format!("{}  ·  {}", self.tr("annualDays"), self.tr("annualShare")),
                if narrow { 13. } else { 15. },
                if hover { WHITE } else { GRASS },
            );
            c.small(
                r(b.x + pad, b.y + 29., iw - pad - 18., 24.),
                self.tr("annualTopic"),
                if narrow { 12. } else { 13. },
                GRAY,
            );
            if c.hit(r(b.x + iw - 30., b.y + 3., 32., 32.), A::Insight) {
                c.dot(b.x + iw - 14., b.y + 19., 14., SURFACE)
            }
            c.icon(b.x + iw - 14., b.y + 19., "close", GRAY);
        }
        let hot = c.hit(
            r(x - radius, y - radius, 2. * radius, 2. * radius),
            A::Go(Page::Limit),
        );
        let thick = if hot { 13. } else { 10. };
        c.arc(x, y, radius, thick, 0., TAU, 0x29302e);
        let total = TAU * fraction.clamp(0., 1.);
        let color = if amber { AMBER } else { GRASS };
        if total > 0. {
            c.dot(x, y - radius, thick / 2., color);
            for i in 0..48 {
                let base = total * i as f32 / 48.;
                c.arc(
                    x,
                    y,
                    radius,
                    thick,
                    base,
                    base + total / 48. + 0.002,
                    if amber {
                        AMBER
                    } else {
                        mix(GRASS, MINT, i as f32 / 48.)
                    },
                );
            }
            c.dot(
                x + radius * total.sin(),
                y - radius * total.cos(),
                thick / 2.,
                if amber { AMBER } else { MINT },
            );
        }
        for i in 0..60 {
            let ang = TAU * i as f32 / 60.;
            let tick = |d: f32| (x + (radius - d) * ang.sin(), y - (radius - d) * ang.cos());
            let major = i % 5 == 0;
            c.path(
                &[tick(18.), tick(if major { 29. } else { 23. })],
                if major { 2. } else { 1. },
                if major { 0x9ca6a3 } else { 0x58605c },
            );
        }
        let title = self.tr(if indefinite {
            "pauseShort"
        } else if paused {
            "pauseLeft"
        } else if always {
            "alwaysState"
        } else if sec == 0 {
            "blocked"
        } else {
            "remaining"
        });
        let fs = (radius / 10.).clamp(12., 20.);
        let dy = radius * 0.32;
        c.center(
            r(x - radius + 20., y - dy - 16., radius * 2. - 56., 29.),
            title,
            fs,
            if hot { GRASS } else { GRAY },
        );
        if radius > 145. {
            c.icon(
                x + fs * title.chars().count() as f32 * 0.25 + 8.,
                y - dy - 1.,
                "edit",
                if hot { GRASS } else { GRAY },
            )
        }
        let time = if infinite { "∞".into() } else { clock(sec) };
        let size = if infinite {
            radius * 0.50
        } else {
            radius * (2.08 / (time.len() as f32).max(5.)).min(0.39)
        };
        c.center(
            r(
                x - radius + 12.,
                y - size * 0.76,
                2. * radius - 24.,
                size * 1.52,
            ),
            time,
            size,
            if amber { AMBER } else { WHITE },
        );
        let spent = if indefinite {
            self.tr("untilResume").into()
        } else if always {
            self.tr("untilChange").into()
        } else {
            format!(
                "{} {}",
                self.duration(num(&s["used_seconds"])),
                self.tr("used")
            )
        };
        c.center(
            r(x - radius + 12., y + dy - 11., 2. * radius - 24., 26.),
            spent,
            fs * 0.85,
            GRAY,
        )
    }
    fn home(&self, c: &mut Canvas, x: f32, mut y: f32, w: f32) -> f32 {
        let paused = self.paused();
        let color = if paused { AMBER } else { GRASS };
        let gap = if w < 430. { 12. } else { 18. };
        let card = r(x, y, w, if self.expanded { 212. } else { 252. });
        c.fill(card, 21., CARD);
        c.fill(r(x, y, w, 70.), 21., if paused { 0x3e3022 } else { FOREST });
        c.fill(
            r(x, y + 47., w, 22.),
            0.,
            if paused { 0x3e3022 } else { FOREST },
        );
        c.icon(x + gap + 14., y + 35., "pause", color);
        let right = x + w - gap;
        let mut no_deadline = yes(&self.state["paused_indefinitely"]);
        if paused {
            c.panel(
                r(right - 178., y + 14., 178., 42.),
                A::Pause(0),
                0x55452f,
                15.,
            );
            c.center(
                r(right - 178., y + 14., 178., 42.),
                self.tr("resume"),
                14.,
                AMBER,
            )
        } else {
            let forever = r(right - 48., y + 14., 48., 42.);
            let width = ((w - gap * 2. - 110. - forever.w - 18.) / 3.).min(88.);
            for (i, min) in [5, 15, 30].iter().enumerate() {
                let b = r(
                    forever.x - (3 - i) as f32 * (width + 6.),
                    y + 14.,
                    width,
                    42.,
                );
                c.panel(b, A::Pause(*min), 0x314e38, 20.);
                let font = if width < 62. { 13. } else { 14. };
                c.center(b, format!("{} {}", min, self.tr("min")), font, WHITE)
            }
            let action = A::Pause(PAUSE_INDEFINITELY);
            no_deadline = c.focus.as_ref() == Some(&action)
                || c.mouse
                    .is_some_and(|(x, y)| forever.contains(x, y) && self.view.contains(x, y));
            c.panel(forever, action, 0x314e38, 20.);
            c.center(forever, "∞", 25., WHITE);
        }
        c.label(
            r(x + gap + 35., y + 12., 75., 46.),
            self.tr(if no_deadline {
                "noDeadline"
            } else {
                "pauseShort"
            }),
            if no_deadline { 13. } else { 15. },
            WHITE,
        );
        y += 70.;
        for (i, icon, label, action) in [
            (0, "clock", "daily", A::Go(Page::Limit)),
            (1, "grid", "manage", A::Expand),
        ] {
            // The app icons belong to the same button as the heading.
            let row_height = if i == 0 { 67. } else { card.y + card.h - y };
            let b = r(x, y, w, row_height).inset(4.);
            if c.hit(b, action) {
                c.fill(b, if i == 0 { 14. } else { 17. }, 0x222725)
            }
            c.fill(r(x + gap, y + 13., 41., 41.), 14., FOREST);
            c.icon(x + gap + 20.5, y + 33.5, icon, GRASS);
            c.label(
                r(
                    x + gap + 56.,
                    y + 10.,
                    w - if i == 0 { 183. } else { 126. },
                    46.,
                ),
                self.tr(label),
                16.,
                WHITE,
            );
            if i == 0 {
                c.right(
                    r(right - 105., y + 10., 80., 46.),
                    if yes(&self.state["rules"]["always"]) {
                        "∞".into()
                    } else {
                        self.duration(num(&self.state["limit_seconds"]))
                    },
                    16.,
                    GRASS,
                );
                c.line(x + gap, y + 67., right, y + 67., BORDER)
            }
            c.icon(
                right - 6.,
                y + 33.,
                if i == 0 {
                    "next"
                } else if self.expanded {
                    "up"
                } else {
                    "down"
                },
                GRAY,
            );
            y += 67.;
        }
        y += 8.;
        if !self.expanded {
            let enabled: Vec<_> = SERVICES
                .iter()
                .filter(|k| self.modes(k) != (0, 0))
                .collect();
            let count = self.pc_apps().len()
                + array(&self.state["rules"]["apps"]).len()
                + array(&self.state["rules"]["blocked_apps"]).len();

            for (i, id) in enabled.iter().enumerate() {
                let cx = x + gap + 67. + i as f32 * 38.;
                c.dot(cx, y + 3., 16., SURFACE);
                c.icon(cx, y + 3., id, WHITE)
            }
            if count != 0 {
                c.label(
                    r(
                        x + gap + 51. + enabled.len() as f32 * 38.,
                        y - 10.,
                        70.,
                        26.,
                    ),
                    format!("+{count}"),
                    13.,
                    GRAY,
                )
            }
            if count == 0 && enabled.is_empty() {
                c.small(
                    r(x + gap + 54., y - 10., w - 100., 26.),
                    self.tr("noRules"),
                    14.,
                    GRAY,
                )
            }
            y = card.y + card.h;
        } else {
            y = self.rules(c, x, y + 9., w)
        }
        let custom = self.state["app_timers"]
            .as_object()
            .into_iter()
            .flatten()
            .filter(|(k, _)| SERVICES.contains(&k.as_str()))
            .chain(self.desktop["app_timers"].as_object().into_iter().flatten());
        for (k, v) in custom {
            y += 9.;
            c.panel(r(x, y, w, 48.), A::Shortcut(k.clone()), CARD, 14.);
            c.label(r(x + 16., y, w - 144., 48.), name(k), 15., WHITE);
            c.right(
                r(right - 108., y, 108., 48.),
                clock(num(&v["remaining_seconds"])),
                15.,
                GRASS,
            );
            y += 48.;
        }
        y += 24.;
        c.label(r(x, y, w - 175., 40.), self.tr("devices"), 19., WHITE);
        c.panel(
            r(x + w - 159., y, 159., 41.),
            A::Go(Page::Pair),
            FOREST,
            20.,
        );
        c.icon(right - 119., y + 21., "qr", GRASS);
        c.center(
            r(x + w - 125., y, 118., 41.),
            self.tr("addDevice"),
            14.,
            GRASS,
        );
        y += 52.;
        c.panel(r(x, y, w, 76.), A::Go(Page::Sites), CARD, 17.);
        let on = yes(&self.desktop["sites"]);
        c.fill(r(x + gap, y + 16., 42., 43.), 13., SURFACE);
        c.icon(x + gap + 21., y + 38., "pc", if on { GRASS } else { GRAY });
        c.label(
            r(x + gap + 55., y + 10., w - gap - 90., 28.),
            self.tr("computerSites"),
            15.,
            WHITE,
        );
        c.small(
            r(x + gap + 55., y + 37., w - gap - 80., 24.),
            self.tr(if !on {
                "nativeStart"
            } else if yes(&self.desktop["available"]) {
                "nativeOn"
            } else {
                "nativePermission"
            }),
            13.,
            if on { GRASS } else { AMBER },
        );
        c.icon(right - 6., y + 38., "next", GRAY);
        y += 84.;
        let devices = self.state["devices"].as_array();
        if !devices.is_some_and(|ds| ds.iter().any(|d| string(&d["name"]).starts_with("Android"))) {
            c.panel(r(x, y, w, 72.), A::Go(Page::Pair), CARD, 17.);
            c.icon(x + gap + 21., y + 36., "phone", GRASS);
            c.label(
                r(x + gap + 55., y + 7., w - gap - 64., 30.),
                self.tr("addPhone"),
                15.,
                WHITE,
            );
            c.small(
                r(x + gap + 55., y + 33., w - gap - 64., 28.),
                self.tr("wireless"),
                13.,
                GRAY,
            );
            y += 80.
        }
        let mut items: Vec<_> = devices.into_iter().flatten().collect();
        items.sort_by_key(|v| std::cmp::Reverse(num(&v["used_seconds"])));
        let mut end = y;
        for d in items {
            let key = string(&d["name"]);
            let active = yes(&d["active"]);
            let since = num(&self.state["now"]) - num(&d["last_seen"]);
            let status = if active {
                self.tr("playing").to_owned()
            } else if since < 30 {
                self.tr("idle").to_owned()
            } else {
                let t = chrono::DateTime::from_timestamp(num(&d["last_seen"]), 0)
                    .unwrap_or_default()
                    .with_timezone(&chrono::Local);
                format!("{} · {}", self.tr("seen"), t.format("%d.%m %H:%M"))
            };
            c.fill(r(x + gap, y + 12., 42., 42.), 14., SURFACE);
            c.icon(
                x + gap + 21.,
                y + 33.,
                if key.starts_with("Android") {
                    "phone"
                } else {
                    "pc"
                },
                if active { GRASS } else { GRAY },
            );
            c.label(
                r(x + gap + 56., y + 6., w - 2. * gap - 156., 28.),
                key,
                15.,
                WHITE,
            );
            c.dot(
                x + gap + 59.,
                y + 45.,
                3.,
                if active { GRASS } else { GRAY },
            );
            c.small(
                r(x + gap + 68., y + 32., w - gap - 85., 26.),
                status,
                13.,
                GRAY,
            );
            c.right(
                r(right - 116., y + 6., 116., 28.),
                self.duration(num(&d["used_seconds"])),
                14.,
                WHITE,
            );
            y += 67.;
            c.line(x + gap, y, right, y, BORDER);
            end = y;
        }
        end
    }

    fn field(&self, c: &mut Canvas, b: Rect, num: bool) {
        let focus = self.focus == Some(A::Input);
        c.hit(b, A::Input);
        c.fill(b, 12., if focus { GRASS } else { BORDER });
        c.fill(b.inset(1.5), 11., BG);
        let mut v = self.field.value.clone();
        let size = if num { 20. } else { 15. };
        if focus && self.field.all && !v.is_empty() {
            c.fill(
                r(
                    b.x + 9.,
                    b.y + 7.,
                    (v.chars().count() as f32 * size * 0.58 + 12.).min(b.w - 18.),
                    b.h - 14.,
                ),
                4.,
                0x38594b,
            )
        } else if focus {
            v.insert(self.field.cursor, '│')
        }
        let placeholder = v.is_empty() && !num;
        if placeholder {
            v = if cfg!(windows) {
                "app.exe".into()
            } else {
                "com.example.app".into()
            }
        }
        c.txt(
            r(b.x + 14., b.y, b.w - 25., b.h),
            v,
            size,
            num,
            Align::Left,
            if placeholder { GRAY } else { WHITE },
        )
    }
    fn choices(&self, c: &mut Canvas, b: Rect, options: Vec<(&str, A, bool)>) {
        let w = (b.w - 4. * (options.len() - 1) as f32) / options.len() as f32;
        for (i, (title, a, selected)) in options.into_iter().enumerate() {
            let slot = r(b.x + i as f32 * (w + 4.), b.y, w, b.h);
            c.panel(slot, a, if selected { FOREST } else { SURFACE }, 10.);
            c.center(
                slot,
                title,
                if w < 118. { 12.5 } else { 14. },
                if selected { GRASS } else { GRAY },
            )
        }
    }
    fn rules(&self, c: &mut Canvas, x: f32, mut y: f32, w: f32) -> f32 {
        for k in SERVICES {
            y = self.row(c, x, y, w, k)
        }
        c.label(r(x, y + 5., w, 40.), self.tr("localApps"), 17., WHITE);
        y += 50.;
        for k in self.pc_apps() {
            y = self.row(c, x, y, w, &k)
        }
        y = c.paragraph(
            x,
            y + 6.,
            w,
            self.tr(if cfg!(windows) { "winHelp" } else { "macHelp" }),
        ) + 12.;
        if self.edit_for.is_empty() {
            self.field(c, r(x, y, w, 45.), false);
            y += 54.;
            if cfg!(windows) {
                c.button(r(x, y, w * 0.41, 44.), self.tr("browse"), A::Browse, false)
            }
            let pad = if cfg!(windows) { w * 0.41 + 6. } else { 0. };
            c.button(r(x + pad, y, w - pad, 44.), self.tr("add"), A::Add, true);
            y += 48.;
        } else {
            c.button(r(x, y, w, 44.), self.tr("add"), A::NewApp, false);
            y += 48.
        }
        y
    }
    fn row(&self, c: &mut Canvas, x: f32, mut y: f32, w: f32, k: &str) -> f32 {
        let open = self.detail == k;
        let (m, s) = self.modes(k);
        let short = section(k);
        let pc = !SERVICES.contains(&k);
        let options = ["off", "timedApp", "blockMode"];
        let text = if m == 0 && s != 0 {
            format!("{short} · {}", self.tr(options[s as usize]))
        } else {
            self.tr(options[m as usize]).to_string()
        };
        let id = k.to_owned();
        let start = y;
        let bg = c.d.len();
        c.fill(r(x, y, w, 59.), 15., CARD);
        let head = r(x + 2., y + 2., w - 4., 55.);
        if c.hit(head, A::Service(id.clone())) {
            c.fill(head, 14., SURFACE)
        }
        c.icon(x + 27., y + 30., if pc { "pc" } else { k }, GRASS);
        c.label(r(x + 50., y, w - 222., 59.), name(k), 15., WHITE);
        c.right(
            r(x + w - 195., y, 154., 59.),
            text,
            13.,
            if m == 2 || s == 2 {
                AMBER
            } else if m == 1 || s == 1 {
                GRASS
            } else {
                GRAY
            },
        );
        c.icon(x + w - 20., y + 30., if open { "up" } else { "down" }, GRAY);
        y += 59.;
        if !open {
            return y + 7.;
        }
        let (l, v) = (x + 14., w - 28.);
        if !pc {
            for (is_sub, label, current) in [(false, self.tr("wholeApp"), m), (true, short, s)] {
                if is_sub && (label.is_empty() || m == 2) {
                    continue;
                }
                c.label(r(l, y, v, 24.), label, 13., GRAY);
                y += 27.;
                let o = (if is_sub && m == 1 { 1 } else { 0 }..=2)
                    .map(|i| {
                        let a = if is_sub {
                            A::Clip(id.clone(), i)
                        } else {
                            A::App(id.clone(), i)
                        };
                        (self.tr(options[i as usize]), a, i == current)
                    })
                    .collect();
                self.choices(c, r(l, y, v, 36.), o);
                y += 43.
            }
        } else {
            self.choices(
                c,
                r(l, y, v, 37.),
                vec![
                    (self.tr("timedApp"), A::App(id.clone(), 1), m == 1),
                    (self.tr("blockMode"), A::App(id.clone(), 2), m == 2),
                ],
            );
            y += 48.;
        }
        if m == 1 || s == 1 {
            let own = self.custom(k).is_some();
            c.label(r(l, y, 78., 38.), self.tr("timeSource"), 14., WHITE);
            self.choices(
                c,
                r(l + 86., y, v - 86., 38.),
                vec![
                    (self.tr("sharedTime"), A::Own(id.clone(), false), !own),
                    (self.tr("ownTime"), A::Own(id.clone(), true), own),
                ],
            );
            y += 46.;
            if own && self.edit_for == k {
                c.small(r(l, y, v - 136., 43.), self.tr("minutes"), 14., GRAY);
                self.field(c, r(l + v - 128., y, 128., 43.), true);
                y += 52.
            }
        }
        if pc {
            c.button(r(l, y, v, 36.), self.tr("remove"), A::Remove(id), false);
            y += 40.
        } else {
            let hint = match (m, s) {
                (2, _) => "alwaysHint",
                (1, 2) => "sectionBlock",
                (1, _) => "timedHint",
                (0, 2) => "sectionHint",
                (0, 1) => "sectionTimedHint",
                _ => "noLimitHint",
            };
            y = c.paragraph(l, y + 4., v, &self.tr(hint).replace("{section}", short))
        }
        y += 13.;
        c.d[bg] = Draw::Fill(r(x, start, w, y - start), 15., CARD);
        y + 8.
    }
    fn limit(&self, c: &mut Canvas, x: f32, mut y: f32, w: f32) -> f32 {
        self.choices(
            c,
            r(x, y, w, 54.),
            vec![
                (self.tr("timed"), A::Always(false), !self.always),
                (self.tr("always"), A::Always(true), self.always),
            ],
        );
        y += 72.;
        if !self.always {
            c.small(r(x, y, w, 24.), self.tr("minutes"), 15., GRAY);
            self.field(c, r(x, y + 29., w, 54.), true);
            y += 95.;
            let ww = (w - 27.) / 4.;
            for (i, m) in [15, 30, 60, 90].into_iter().enumerate() {
                c.button(
                    r(x + (ww + 9.) * i as f32, y, ww, 39.),
                    &m.to_string(),
                    A::Minutes(m),
                    false,
                )
            }
            y += 57.;
        }
        c.button(r(x, y, w, 50.), self.tr("save"), A::Save, true);
        c.paragraph(
            x,
            y + 70.,
            w,
            self.tr(if self.always { "alwaysHelp" } else { "basis" }),
        )
    }
    fn settings(&self, c: &mut Canvas, x: f32, mut y: f32, w: f32) -> f32 {
        #[cfg(windows)]
        {
            use crate::windows_update::Status;
            let mut title = format!("Touch Grass!   {}", env!("CARGO_PKG_VERSION"));
            let (hint, button, color) = match self.update {
                Status::Checking => ("updateChecking", "", GRAY),
                Status::Manual => ("updateManual", "checkUpdates", GRAY),
                Status::Current => ("updateCurrent", "checkUpdates", GRAY),
                Status::CheckFailed => ("updateCheckFailed", "checkUpdates", PINK),
                Status::Available(version, installed) => {
                    title.push_str(&format!("   →   {version}"));
                    if installed {
                        ("updateAvailable", "updateInstall", GRASS)
                    } else {
                        ("updatePortable", "updateDownload", GRASS)
                    }
                }
                Status::Downloading => ("updateDownloading", "", GRAY),
                Status::Unverified => ("updateUnverified", "checkUpdates", PINK),
                Status::Failed => ("updateFailed", "checkUpdates", PINK),
                Status::Ready => ("updateReady", "updateOpen", GRASS),
            };
            c.fill(r(x, y, w, 140.), 14., CARD);
            let action = self.update.action();
            let text_width = w - if action.is_some() { 251. } else { 36. };
            c.label(r(x + 18., y + 11., text_width, 29.), title, 16., WHITE);
            c.small(
                r(x + 18., y + 40., text_width, 30.),
                self.tr(hint),
                14.,
                color,
            );
            if let Some(action) = action {
                c.button(
                    r(x + w - 223., y + 19., 207., 44.),
                    self.tr(button),
                    A::Update(action),
                    color == GRASS,
                );
            }
            c.line(x + 18., y + 80., x + w - 18., y + 80., BORDER);
            c.panel(r(x + 5., y + 85., w - 10., 50.), A::DailyUpdates, CARD, 10.);
            c.label(
                r(x + 18., y + 85., w - 105., 50.),
                self.tr("dailyUpdates"),
                14.,
                WHITE,
            );
            c.fill(
                r(x + w - 70., y + 96., 50., 28.),
                14.,
                if self.daily_updates { GRASS } else { BORDER },
            );
            c.dot(
                x + w - if self.daily_updates { 34. } else { 56. },
                y + 110.,
                10.,
                if self.daily_updates { INK } else { GRAY },
            );
            y += 156.;
        }
        c.label(r(x, y, w, 32.), self.tr("language"), 16., WHITE);
        let opts = ["English", "Русский", "Español", "Deutsch"]
            .into_iter()
            .enumerate()
            .map(|(i, l)| (l, A::Language(i), self.lang == i))
            .collect();
        self.choices(c, r(x, y + 40., w, 49.), opts);
        y += 113.;
        let b = r(x, y, w, 64.);
        c.panel(b, A::Insight, CARD, 14.);
        c.label(
            r(x + 18., y, w - 105., 64.),
            self.tr("showInsight"),
            15.,
            WHITE,
        );
        c.fill(
            r(x + w - 70., y + 18., 50., 28.),
            14.,
            if self.insight { GRASS } else { BORDER },
        );
        c.dot(
            x + w - if self.insight { 34. } else { 56. },
            y + 32.,
            10.,
            if self.insight { INK } else { GRAY },
        );
        y += 76.;
        for (s, p) in [
            ("annualTopic", Page::Stats),
            ("computerSites", Page::Sites),
            ("connect", Page::Pair),
        ] {
            c.panel(r(x, y, w, 57.), A::Go(p), CARD, 14.);
            c.label(r(x + 18., y, w - 63., 57.), self.tr(s), 15., WHITE);
            c.icon(x + w - 26., y + 29., "next", GRAY);
            y += 66.;
        }
        y = c.paragraph(x, y + 15., w, self.tr("privacy"));
        #[cfg(not(windows))]
        c.small(
            r(x, y + 18., w, 26.),
            format!("Touch Grass!    {}", env!("CARGO_PKG_VERSION")),
            14.,
            GRAY,
        );
        y + 50.
    }
    fn stats(&self, c: &mut Canvas, x: f32, y: f32, w: f32) -> f32 {
        c.label(
            r(x, y, w, 64.),
            format!("{}  ·  {}", self.tr("annualDays"), self.tr("annualShare")),
            25.,
            GRASS,
        );
        let y = c.paragraph(x, y + 84., w, self.tr("annualDetail")) + 22.;
        c.button(r(x, y, w, 46.), "GWI  ·  DataReportal  ↗", A::Study, false);
        y + 52.
    }
    fn sites(&self, c: &mut Canvas, x: f32, mut y: f32, w: f32) -> f32 {
        let d = &self.desktop;
        let enabled = yes(&d["sites"]);
        c.label(r(x, y, w, 32.), self.tr("nativeSites"), 18., GRASS);
        y = c.paragraph(
            x,
            y + 42.,
            w,
            self.tr(if cfg!(windows) {
                "nativeWin"
            } else {
                "nativeMac"
            }),
        ) + 20.;
        if !yes(&d["available"]) {
            y = c.paragraph(x, y, w, self.tr("nativePermission")) + 16.
        }
        c.button(
            r(x, y, w, 51.),
            self.tr(if enabled { "nativeStop" } else { "nativeStart" }),
            A::ToggleSites,
            !enabled,
        );
        y += 86.;
        c.label(r(x, y, w, 32.), self.tr("extensionTitle"), 18., WHITE);
        y = c.paragraph(x, y + 40., w, self.tr("browserPairing")) + 16.;
        c.button(r(x, y, w, 46.), self.tr("webPanel"), A::Web, false);
        y + 55.
    }

    fn pair(&self, c: &mut Canvas, x: f32, mut y: f32, w: f32) -> f32 {
        if self.paired {
            c.center(r(x, y + 47., w, 44.), self.tr("paired"), 26., GRASS);
            let top = c.paragraph(x, y + 118., w, self.tr("syncDone")) + 18.;
            c.button(
                r(x, top, w, 50.),
                self.tr("seeTimer"),
                A::Go(Page::Home),
                true,
            );
            return top + 54.;
        }
        if let Some(qr) = &self.code {
            c.center(r(x, y, w, 35.), self.tr("scanHere"), 20., WHITE);
            y = c.paragraph(x, y + 42., w, self.tr("scanStep")) + 14.;
            let n = qr.modules.len() as f32;
            let unit = ((self.view.h - 236.).clamp(225., 373.) / (n + 8.))
                .floor()
                .max(3.);
            let size = unit * (n + 8.);
            let left = (x + (w - size) * 0.5).round();
            y = y.round();
            c.fill(r(left, y, size, size), 10., 0xffffff);
            for (i, row) in qr.modules.iter().enumerate() {
                let mut start = None;
                for (j, m) in row.bytes().chain(std::iter::once(b'0')).enumerate() {
                    if m == b'1' {
                        start.get_or_insert(j);
                    } else if let Some(from) = start.take() {
                        c.fill(
                            r(
                                left + (4 + from) as f32 * unit,
                                y + (4 + i) as f32 * unit,
                                (j - from) as f32 * unit,
                                unit,
                            ),
                            0.,
                            0,
                        )
                    }
                }
            }
            y += size + 9.;
            let sec = qr
                .expires
                .saturating_duration_since(Instant::now())
                .as_secs_f32()
                .ceil() as i64;
            c.center(
                r(x, y, w, 26.),
                format!("{}  {}", self.tr("qrTime"), clock(sec)),
                15.,
                GRASS,
            );
            c.center(r(x, y + 30., w, 26.), self.tr("dontShare"), 13., GRAY);
            c.button(r(x, y + 69., w, 47.), self.tr("cancelQR"), A::Cancel, false);
            return y + 121.;
        }
        c.label(r(x, y, w, 40.), self.tr("wireless"), 21., GRASS);
        y += 56.;
        for (i, s) in ["sameNetwork", "openPhone", "showOnPhone"]
            .iter()
            .enumerate()
        {
            c.dot(x + 15., y + 11., 15., FOREST);
            c.center(r(x, y - 4., 30., 30.), (i + 1).to_string(), 14., GRASS);
            y = c.paragraph(x + 45., y, w - 45., self.tr(s)) + 22.;
        }
        let multi = array(&self.wifi["addresses"]).len() > 1;
        if multi {
            c.button(
                r(x, y, w, 43.),
                &format!("{}   ·   {}   ›", self.tr("networkAdapter"), self.address),
                A::Address,
                false,
            );
            y += 54.
        }
        if self.address.is_empty() && !self.wifi.is_null() {
            y = c.paragraph(x, y, w, self.tr("noLan")) + 14.;
        }
        let text = if self.waiting {
            "…"
        } else if self.address.is_empty() {
            self.tr("retry")
        } else {
            self.tr("showQR")
        };
        c.button(r(x, y, w, 50.), text, A::Invite, true);
        y = c.paragraph(x, y + 63., w, self.tr("localOnly")) + 20.;
        if yes(&self.wifi["enabled"]) {
            let label = if self.confirm {
                "stopConfirm"
            } else if yes(&self.wifi["online"]) {
                "wifiOn"
            } else {
                "offline"
            };
            c.label(
                r(x, y, w - 146., 46.),
                self.tr(label),
                15.,
                if self.confirm { AMBER } else { GRASS },
            );
            c.button(
                r(x + w - 139., y, 139., 46.),
                self.tr("stopWifi"),
                A::Disable,
                false,
            );
            y += 57.;
            if self.confirm {
                c.button(r(x, y, w, 40.), self.tr("back"), A::Cancel, false);
                y += 50.
            }
        }
        c.button(
            r(x, y, w, 43.),
            if self.more {
                "USB   ·   HTTPS   ˄"
            } else {
                "USB   ·   HTTPS   ˅"
            },
            A::More,
            false,
        );
        y += 58.;
        if self.more {
            y = c.paragraph(x, y, w, self.tr("adb")) + 14.;
            c.button(
                r(x, y, w, 43.),
                self.tr(if self.usb.is_some() { "ready" } else { "arm" }),
                A::Usb,
                false,
            );
            y = c.paragraph(x, y + 60., w, self.tr("remote")) + 12.;
            c.button(r(x, y, w, 43.), self.tr("webPanel"), A::Web, false);
            y += 53.
        }
        y
    }
}
