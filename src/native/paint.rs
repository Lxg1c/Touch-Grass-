use super::*;
use Align::*;
pub(super) const BG: u32 = 0x101212;
pub(super) const CARD: u32 = 0x1b1e1e;
pub(super) const SURFACE: u32 = 0x262a2a;
pub(super) const BORDER: u32 = 0x343938;
pub(super) const GRASS: u32 = 0xadf58d;
pub(super) const MINT: u32 = 0x76e7a4;
pub(super) const FOREST: u32 = 0x213628;
pub(super) const INK: u32 = 0x122413;
pub(super) const WHITE: u32 = 0xf5f7f6;
pub(super) const GRAY: u32 = 0xb3bdb9;
pub(super) const AMBER: u32 = 0xffc073;
pub(super) const PINK: u32 = 0xff9a9d;

#[derive(Default)]
pub(super) struct Canvas {
    pub d: Vec<Draw>,
    pub hits: Vec<(Rect, A)>,
    pub clip: Option<Rect>,
    pub mouse: Option<(f32, f32)>,
    pub down: Option<A>,
    pub focus: Option<A>,
}
impl Canvas {
    pub fn fill(&mut self, b: Rect, radius: f32, c: u32) {
        self.d.push(Draw::Fill(b, radius, c))
    }
    pub fn dot(&mut self, x: f32, y: f32, radius: f32, c: u32) {
        self.fill(
            r(x - radius, y - radius, 2. * radius, 2. * radius),
            radius,
            c,
        )
    }
    pub fn path(&mut self, p: &[(f32, f32)], w: f32, c: u32) {
        self.d.push(Draw::Line(p.to_vec(), w, c))
    }
    pub fn line(&mut self, x: f32, y: f32, x1: f32, y1: f32, c: u32) {
        self.path(&[(x, y), (x1, y1)], 1., c)
    }
    pub fn poly(&mut self, p: &[(f32, f32)], c: u32) {
        self.d.push(Draw::Polygon(p.to_vec(), c))
    }
    #[allow(clippy::too_many_arguments)]
    pub fn arc(&mut self, x: f32, y: f32, radius: f32, w: f32, start: f32, end: f32, c: u32) {
        let n = (((end - start).abs() * radius / 3.).ceil() as usize).max(5);
        let points = (0..=n)
            .map(|i| {
                let a = start + (end - start) * i as f32 / n as f32;
                (x + radius * a.sin(), y - radius * a.cos())
            })
            .collect();
        self.d.push(Draw::Line(points, w, c))
    }
    pub fn txt(
        &mut self,
        b: Rect,
        s: impl Into<String>,
        size: f32,
        bold: bool,
        align: Align,
        c: u32,
    ) {
        if b.w > 1. && b.h > 1. {
            self.d.push(Draw::Text(b, s.into(), size, bold, align, c))
        }
    }
    pub fn label(&mut self, b: Rect, s: impl Into<String>, size: f32, c: u32) {
        self.txt(b, s, size, true, Left, c)
    }
    pub fn small(&mut self, b: Rect, s: impl Into<String>, size: f32, c: u32) {
        self.txt(b, s, size, false, Left, c)
    }
    pub fn center(&mut self, b: Rect, s: impl Into<String>, size: f32, c: u32) {
        self.txt(b, s, size, true, Center, c)
    }
    pub fn right(&mut self, b: Rect, s: impl Into<String>, size: f32, c: u32) {
        self.txt(b, s, size, true, Right, c)
    }
    pub fn paragraph(&mut self, x: f32, y: f32, w: f32, s: &str) -> f32 {
        let mut row = String::new();
        let mut top = y;
        for word in s.split_whitespace() {
            if !row.is_empty() && (row.chars().count() + 1 + word.chars().count()) as f32 * 8.15 > w
            {
                self.small(r(x, top, w, 21.), std::mem::take(&mut row), 14., GRAY);
                top += 21.;
            }
            if !row.is_empty() {
                row.push(' ')
            }
            row.push_str(word);
        }
        self.small(r(x, top, w, 21.), row, 14., GRAY);
        top + 21.
    }
    pub fn hit(&mut self, b: Rect, a: A) -> bool {
        let focus = self.focus.as_ref() == Some(&a);
        let down = self.down.as_ref() == Some(&a);
        let hover = self
            .mouse
            .is_some_and(|(x, y)| b.contains(x, y) && self.clip.is_none_or(|c| c.contains(x, y)));
        if focus && self.mouse.is_none() {
            self.fill(b.inset(-2.), 12., MINT);
            self.fill(b, 10., CARD);
        }
        self.hits.push((b, a));
        hover || down
    }
    pub fn panel(&mut self, b: Rect, a: A, color: u32, radius: f32) {
        let down = self.down.as_ref() == Some(&a);
        let hot = self.hit(b, a);
        let shade = if down {
            mix(color, BG, 0.2)
        } else if hot {
            mix(color, WHITE, 0.075)
        } else {
            color
        };
        self.fill(b, radius, shade)
    }
    pub fn button(&mut self, b: Rect, title: &str, a: A, primary: bool) {
        self.panel(b, a, if primary { GRASS } else { SURFACE }, 12.);
        self.center(b, title, 14., if primary { INK } else { WHITE })
    }
    pub fn icon(&mut self, x: f32, y: f32, kind: &str, c: u32) {
        let tau = std::f32::consts::TAU;
        match kind {
            "logo" => {
                self.fill(r(x - 20., y - 20., 40., 40.), 11., GRASS);
                self.poly(
                    &[
                        (x - 9., y + 11.),
                        (x - 10., y + 3.),
                        (x - 14., y - 6.),
                        (x - 8., y - 3.),
                        (x - 4., y + 2.),
                        (x - 3., y - 6.),
                        (x + 2., y - 13.),
                        (x + 2., y - 4.),
                        (x + 4., y + 2.),
                        (x + 9., y - 5.),
                        (x + 15., y - 8.),
                        (x + 10., y + 2.),
                        (x + 9., y + 11.),
                    ],
                    INK,
                )
            }
            "clock" => {
                self.arc(x, y, 9., 1.7, 0., tau, c);
                self.path(&[(x, y - 5.), (x, y), (x + 4., y + 2.)], 1.7, c)
            }
            "grid" => {
                for dx in [-9., 2.] {
                    for dy in [-9., 2.] {
                        self.fill(r(x + dx, y + dy, 7., 7.), 2., c);
                        self.fill(r(x + dx + 1.5, y + dy + 1.5, 4., 4.), 1., FOREST)
                    }
                }
            }
            "pc" => {
                self.fill(r(x - 10., y - 8., 20., 14.), 3., c);
                self.fill(r(x - 8.5, y - 6.5, 17., 11.), 2., SURFACE);
                self.path(&[(x, y + 6.), (x, y + 9.)], 1.5, c);
                self.path(&[(x - 5., y + 9.), (x + 5., y + 9.)], 1.5, c)
            }
            "phone" => {
                self.fill(r(x - 6., y - 10., 12., 20.), 3., c);
                self.fill(r(x - 4.5, y - 8.5, 9., 17.), 2., SURFACE);
                self.dot(x, y + 6., 1., c)
            }
            "settings" => {
                for (dx, dy) in [(-4., -4.), (4., 4.)] {
                    self.path(&[(x - 9., y + dy), (x + 9., y + dy)], 1.5, c);
                    self.dot(x + dx, y + dy, 3.3, c);
                    self.dot(x + dx, y + dy, 1.8, SURFACE)
                }
            }
            "pause" => {
                for dx in [-6., 2.] {
                    self.fill(r(x + dx, y - 8., 4., 16.), 2., c)
                }
            }
            "calendar" => {
                self.fill(r(x - 9., y - 8., 18., 17.), 3., c);
                self.fill(r(x - 7.5, y - 6.5, 15., 14.), 2., BG);
                self.line(x - 8., y - 2., x + 8., y - 2., c);
                for dx in [-4., 4.] {
                    self.path(&[(x + dx, y - 10.), (x + dx, y - 5.)], 1.6, c);
                    self.dot(x + dx, y + 2., 1.2, c)
                }
            }
            "qr" => {
                for i in [0, 10] {
                    for j in [0, 10] {
                        let (l, t) = (x - 9. + i as f32, y - 9. + j as f32);
                        self.fill(r(l, t, 7., 7.), 1., c);
                        self.fill(r(l + 2., t + 2., 3., 3.), 0., FOREST)
                    }
                }
            }
            "edit" => self.path(
                &[
                    (x - 7., y + 7.),
                    (x - 6., y + 3.),
                    (x + 4., y - 7.),
                    (x + 7., y - 4.),
                    (x - 3., y + 6.),
                    (x - 7., y + 7.),
                ],
                1.5,
                c,
            ),
            "close" => {
                for sign in [-1., 1.] {
                    self.path(&[(x - 5., y - 5. * sign), (x + 5., y + 5. * sign)], 1.5, c)
                }
            }
            "next" | "back" => {
                let d = if kind == "next" { 1. } else { -1. };
                self.path(
                    &[(x - 2. * d, y - 5.), (x + 3. * d, y), (x - 2. * d, y + 5.)],
                    1.7,
                    c,
                )
            }
            "down" | "up" => {
                let d = if kind == "down" { 1. } else { -1. };
                self.path(
                    &[(x - 5., y - 2. * d), (x, y + 3. * d), (x + 5., y - 2. * d)],
                    1.7,
                    c,
                )
            }
            "youtube" => {
                self.fill(r(x - 10., y - 7., 20., 14.), 4., 0xff263b);
                self.poly(&[(x - 2., y - 3.5), (x + 4., y), (x - 2., y + 3.5)], WHITE)
            }
            "instagram" => {
                self.fill(r(x - 9., y - 9., 18., 18.), 5., 0xf6558d);
                self.fill(r(x - 7., y - 7., 14., 14.), 3., SURFACE);
                self.arc(x, y, 4., 1.8, 0., tau, 0xff9b7a);
                self.dot(x + 4.5, y - 4.5, 1.2, 0xff9b7a)
            }
            "tiktok" => {
                for (d, color) in [(-1.5, 0x33e7dd), (1.5, 0xff3461), (0., WHITE)] {
                    self.path(
                        &[
                            (x + d + 1., y + 4.),
                            (x + d + 1., y - 8.),
                            (x + d + 4., y - 4.),
                            (x + d + 7., y - 3.),
                        ],
                        3.,
                        color,
                    );
                    self.arc(x + d - 3., y + 4., 4., 3., 1.55, 6.45, color);
                }
            }
            _ => self.dot(x, y, 4., c),
        }
    }
}
pub(super) fn mix(a: u32, b: u32, t: f32) -> u32 {
    let mut out = 0;
    for shift in [0, 8, 16] {
        let x = ((a >> shift) & 255) as f32;
        let y = ((b >> shift) & 255) as f32;
        out |= ((x + (y - x) * t) as u32) << shift;
    }
    out
}
