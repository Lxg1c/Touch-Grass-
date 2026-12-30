use chrono::{DateTime, Local, Timelike};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

// A pulse every 2s renews this lease. A killed client costs at most 5s more.
const LEASE_MS: i64 = 5_000;
pub const MAX_DEVICES: usize = 64;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Rules {
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub always: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub block_shorts: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub block_reels: bool,
    pub youtube: String,
    pub instagram: String,
    pub tiktok: String,
    pub apps: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub blocked_apps: Vec<String>,
}

impl Default for Rules {
    fn default() -> Self {
        Self {
            always: false,
            block_shorts: false,
            block_reels: false,
            youtube: "all".into(),
            instagram: "all".into(),
            tiktok: "all".into(),
            apps: vec![],
            blocked_apps: vec![],
        }
    }
}

impl Rules {
    pub fn valid(&self) -> bool {
        matches!(self.youtube.as_str(), "all" | "shorts" | "off" | "always")
            && matches!(self.instagram.as_str(), "all" | "reels" | "off" | "always")
            && matches!(self.tiktok.as_str(), "all" | "off" | "always")
            && self.apps.len() + self.blocked_apps.len() <= 64
            && self.apps.iter().all(|id| !self.blocked_apps.contains(id))
            && self.apps.iter().chain(&self.blocked_apps).all(|package| {
                package.len() <= 200
                    && package.contains('.')
                    && package != "dev.tempo.app"
                    && package.split('.').all(|segment| {
                        !segment.is_empty()
                            && segment
                                .bytes()
                                .all(|c| c.is_ascii_alphanumeric() || c == b'_')
                    })
            })
    }
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Device {
    pub name: String,
    used_ms: i64,
    seen_ms: i64,
    #[serde(skip)]
    playing: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Budget {
    pub limit_seconds: i64,
    #[serde(default)]
    pub rules: Rules,
    #[serde(default)]
    pub desktop_apps: Vec<String>,
    #[serde(default)]
    pub blocked_desktop_apps: Vec<String>,
    // Machine-local opt-in, never included in the shared snapshot.
    #[serde(default)]
    pub native_sites: bool,
    day: String,
    paused_to_ms: i64,
    pub devices: BTreeMap<String, Device>,
    #[serde(skip)]
    tick_ms: i64,
}

#[derive(Debug, Deserialize)]
pub struct Pulse {
    pub device_id: String,
    pub name: String,
    pub active: bool,
}

#[derive(Serialize)]
pub struct Snapshot {
    pub rules: Rules,
    pub limit_seconds: i64,
    pub remaining_seconds: i64,
    pub used_seconds: i64,
    pub paused_until: Option<i64>,
    pub blocked: bool,
    pub now: i64,
    day: String,
    devices: Vec<Reading>,
}

#[derive(Serialize)]
struct Reading {
    device_id: String,
    name: String,
    active: bool,
    last_seen: i64,
    used_seconds: i64,
}

impl Default for Budget {
    fn default() -> Self {
        Self {
            limit_seconds: 3600,
            rules: Rules::default(),
            desktop_apps: vec![],
            blocked_desktop_apps: vec![],
            native_sites: false,
            day: String::new(),
            paused_to_ms: 0,
            devices: BTreeMap::new(),
            tick_ms: 0,
        }
    }
}

impl Budget {
    fn used_ms(&self) -> i64 {
        self.devices.values().map(|d| d.used_ms).sum()
    }

    pub fn advance(&mut self, now: DateTime<Local>) {
        let ms = now.timestamp_millis();
        let today = now.date_naive().to_string();
        let since_midnight = i64::from(now.num_seconds_from_midnight()) * 1000
            + i64::from(now.timestamp_subsec_millis());
        self.advance_to(ms, &today, ms - since_midnight);
    }

    fn advance_to(&mut self, ms: i64, today: &str, midnight: i64) {
        if self.day != today {
            self.day = today.to_owned();
            self.tick_ms = self.tick_ms.max(midnight);
            self.devices.retain(|_, d| {
                d.used_ms = 0;
                d.seen_ms > ms - 30 * 86_400_000
            });
        }
        let start = self.tick_ms.max(self.paused_to_ms);
        let mut available = if self.rules.always {
            0
        } else {
            (self.limit_seconds * 1000 - self.used_ms()).max(0)
        };
        // Allocate the final milliseconds fairly when multiple devices play.
        let mut charges: Vec<_> = self
            .devices
            .values_mut()
            .filter(|d| d.playing)
            .map(|d| {
                let end = d.seen_ms + LEASE_MS;
                if ms >= end || ms < d.seen_ms {
                    d.playing = false;
                }
                (d, (ms.min(end) - start).max(0))
            })
            .collect();
        let mut total: i64 = charges.iter().map(|(_, elapsed)| elapsed).sum();
        for (device, elapsed) in &mut charges {
            let charged = if total > available {
                available * *elapsed / total
            } else {
                *elapsed
            };
            device.used_ms += charged;
            available -= charged;
            total -= *elapsed;
        }
        self.tick_ms = ms;
        if self.paused_to_ms <= ms {
            self.paused_to_ms = 0;
        }
    }

    pub fn pulse(&mut self, input: Pulse) {
        let device = self.devices.entry(input.device_id).or_default();
        device.playing = input.active;
        device.name = input.name;
        device.seen_ms = self.tick_ms;
    }

    pub fn pause(&mut self, minutes: i64) {
        self.paused_to_ms = if minutes == 0 {
            0
        } else {
            self.tick_ms + minutes * 60_000
        };
    }

    pub fn snapshot(&self) -> Snapshot {
        let used = self.used_ms() / 1000;
        let remaining = (self.limit_seconds - used).max(0);
        let blocked = self.paused_to_ms == 0 && (self.rules.always || remaining == 0);
        Snapshot {
            rules: self.rules.clone(),
            limit_seconds: self.limit_seconds,
            used_seconds: used,
            remaining_seconds: remaining,
            paused_until: (self.paused_to_ms > 0).then_some(self.paused_to_ms / 1000),
            blocked,
            now: self.tick_ms / 1000,
            day: self.day.clone(),
            devices: self
                .devices
                .iter()
                .map(|(id, d)| Reading {
                    device_id: id.clone(),
                    name: d.name.clone(),
                    active: d.playing && !blocked,
                    last_seen: d.seen_ms / 1000,
                    used_seconds: d.used_ms / 1000,
                })
                .collect(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn permanent_block_survives_midnight_and_allows_breaks_without_spending() {
        let mut b = Budget::default();
        b.advance_to(1000, "day1", 0);
        b.pulse(Pulse {
            device_id: "a".into(),
            name: "Android".into(),
            active: true,
        });
        b.advance_to(2000, "day1", 0);
        b.rules.always = true;
        b.advance_to(4000, "day1", 0);
        assert!(b.snapshot().blocked);
        assert_eq!(b.snapshot().used_seconds, 1);
        b.pause(5);
        assert!(!b.snapshot().blocked);
        b.advance_to(304001, "day1", 0);
        assert!(b.snapshot().blocked);
        assert_eq!(b.snapshot().used_seconds, 1);
        let mut b: Budget = serde_json::from_slice(&serde_json::to_vec(&b).unwrap()).unwrap();
        b.advance_to(305000, "day2", 305000);
        assert!(b.snapshot().blocked);
        b.rules.always = false;
        assert!(!b.snapshot().blocked);
        assert_eq!(b.snapshot().remaining_seconds, 3600);
    }

    #[test]
    fn old_budget_migrates_and_rules_survive_restart() {
        let mut b: Budget = serde_json::from_str(
            r#"{"limit_seconds":120,"day":"day","devices":{},"paused_to_ms":0}"#,
        )
        .unwrap();
        assert_eq!(b.rules, Rules::default());
        b.rules.youtube = "shorts".into();
        b.rules.instagram = "reels".into();
        b.rules.apps.push("com.example.app".into());
        assert!(b.rules.valid());
        let restored: Budget = serde_json::from_slice(&serde_json::to_vec(&b).unwrap()).unwrap();
        assert_eq!(restored.rules, b.rules);
        assert_eq!(restored.limit_seconds, 120);
        b.rules.tiktok = "shorts".into();
        assert!(!b.rules.valid());
        b.rules.tiktok = "off".into();
        b.rules.apps.push("dev.tempo.app".into());
        assert!(!b.rules.valid());
    }
    fn at(b: &mut Budget, ms: i64, id: &str, active: bool) {
        b.advance_to(ms, "day", 0);
        b.pulse(Pulse {
            device_id: id.into(),
            name: id.into(),
            active,
        });
    }

    #[test]
    fn concurrent_playback_charges_each_device_once() {
        let mut b = Budget::default();
        for t in [0, 0, 1500, 2300, 4000] {
            at(&mut b, t, "phone", true);
            at(&mut b, t, "pc", true);
        }
        assert_eq!(b.snapshot().used_seconds, 8);
        at(&mut b, 4000, "pc", false);
        at(&mut b, 6000, "phone", false);
        assert_eq!(b.snapshot().used_seconds, 10);
    }

    #[test]
    fn exhaustion_blocks_everywhere_and_pause_lifts_it() {
        let mut b = Budget {
            limit_seconds: 3,
            ..Default::default()
        };
        at(&mut b, 0, "phone", true);
        at(&mut b, 3000, "pc", true);
        assert!(b.snapshot().blocked);
        b.pause(5);
        assert!(!b.snapshot().blocked);
        at(&mut b, 302999, "pc", true);
        assert!(!b.snapshot().blocked);
        at(&mut b, 303000, "pc", true);
        assert!(b.snapshot().blocked);
        assert_eq!(b.used_ms(), 3000);
    }

    #[test]
    fn pause_ends_inside_lease_and_cancel_is_immediate() {
        for minutes in [5, 15, 30] {
            let mut b = Budget::default();
            at(&mut b, 0, "pc", true);
            b.pause(minutes);
            let until = minutes * 60_000;
            at(&mut b, until - 1000, "pc", true);
            at(&mut b, until + 250, "pc", true);
            assert_eq!(b.used_ms(), 250);
            b.pause(5);
            at(&mut b, until + 500, "pc", true);
            b.pause(0);
            at(&mut b, until + 1000, "pc", false);
            assert_eq!(b.used_ms(), 750);
        }
    }

    #[test]
    fn lost_client_and_restarts_do_not_run_the_clock_forever() {
        let mut b = Budget::default();
        at(&mut b, 0, "pc", true);
        at(&mut b, 20_000, "pc", true);
        assert_eq!(b.used_ms(), LEASE_MS);
        b.pause(15);
        let mut restored: Budget =
            serde_json::from_slice(&serde_json::to_vec(&b).unwrap()).unwrap();
        restored.advance_to(50_000, "day", 0);
        assert!(restored.snapshot().paused_until.is_some());
        restored.advance_to(950_000, "day", 0);
        assert_eq!(restored.used_ms(), LEASE_MS);
    }

    #[test]
    fn new_day_counts_only_part_after_midnight() {
        let mut b = Budget::default();
        at(&mut b, 0, "pc", true);
        at(&mut b, 2000, "pc", true);
        b.advance_to(4000, "tomorrow", 3500);
        assert_eq!(b.used_ms(), 500);
    }

    #[test]
    fn limit_changes_preserve_usage() {
        let mut b = Budget::default();
        at(&mut b, 0, "phone", true);
        at(&mut b, 4000, "phone", false);
        b.limit_seconds = 3;
        assert!(b.snapshot().blocked);
        b.limit_seconds = 9;
        assert_eq!(b.snapshot().remaining_seconds, 5);
    }
}
