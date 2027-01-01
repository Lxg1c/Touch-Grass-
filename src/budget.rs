use chrono::{DateTime, Local, Timelike};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

mod sync;
pub use sync::{SyncRequest, SyncSnapshot};

// A pulse every 2s renews this lease. A killed client costs at most 5s more.
const LEASE_MS: i64 = 5_000;
const DESKTOP_PREFIX: &str = "desktop:";
pub const MAX_DEVICES: usize = 64;
// A manual pause uses the same sentinel in the API and in the persisted budget.
pub const PAUSE_INDEFINITELY: i64 = -1;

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
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub app_limits: BTreeMap<String, i64>,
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
            app_limits: BTreeMap::new(),
        }
    }
}

impl Rules {
    pub fn can_time(&self, key: &str) -> bool {
        match key {
            "youtube" => matches!(self.youtube.as_str(), "all" | "shorts"),
            "instagram" => matches!(self.instagram.as_str(), "all" | "reels"),
            "tiktok" => self.tiktok == "all",
            _ => self.apps.iter().any(|id| id == key),
        }
    }

    pub fn valid(&self) -> bool {
        matches!(self.youtube.as_str(), "all" | "shorts" | "off" | "always")
            && matches!(self.instagram.as_str(), "all" | "reels" | "off" | "always")
            && matches!(self.tiktok.as_str(), "all" | "off" | "always")
            && self.apps.len() + self.blocked_apps.len() <= 64
            && self.apps.iter().all(|id| !self.blocked_apps.contains(id))
            && self
                .app_limits
                .iter()
                .all(|(key, limit)| (60..=86_400).contains(limit) && self.can_time(key))
            && self
                .apps
                .iter()
                .chain(&self.blocked_apps)
                .all(|id| valid_package(id))
    }
}

fn valid_package(package: &str) -> bool {
    package.len() <= 200
        && package.contains('.')
        && package != "dev.tempo.app"
        && package.split('.').all(|segment| {
            !segment.is_empty()
                && segment
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || c == b'_')
        })
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Device {
    pub name: String,
    used_ms: i64,
    seen_ms: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    sync: Option<sync::Cursor>,
    // Both protocols display an activity lease. Only legacy pulses bill it.
    #[serde(skip)]
    metered_by_client: bool,
    #[serde(skip)]
    playing: bool,
    #[serde(skip)]
    active_apps: Vec<String>,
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
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub desktop_limits: BTreeMap<String, i64>,
    // Keep today's usage even if a rule is removed and later re-enabled.
    // Only desktop-local keys have a prefix. Never expose this ledger to clients.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    app_used_ms: BTreeMap<String, i64>,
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
    // Shared activity and separate timers can run concurrently on one device.
    pub active: bool,
    #[serde(default)]
    pub active_apps: Vec<String>,
}

impl Pulse {
    pub fn valid_client(&self) -> bool {
        !self.device_id.is_empty()
            && self.device_id != "desktop-local"
            && self.device_id.len() <= 96
            && self
                .device_id
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
            && !self.name.trim().is_empty()
            && self.name.len() <= 128
            && !self.name.chars().any(|c| c.is_control())
            && self.active_apps.len() <= 67
            && self
                .active_apps
                .iter()
                .all(|key| key.len() <= 200 && !key.contains(':'))
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct AppTimer {
    pub limit_seconds: i64,
    pub used_seconds: i64,
    pub remaining_seconds: i64,
    pub blocked: bool,
}

#[derive(Serialize)]
pub struct Snapshot {
    pub rules: Rules,
    pub app_timers: BTreeMap<String, AppTimer>,
    pub limit_seconds: i64,
    pub remaining_seconds: i64,
    pub used_seconds: i64,
    pub paused_until: Option<i64>,
    pub paused_indefinitely: bool,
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
            desktop_limits: BTreeMap::new(),
            app_used_ms: BTreeMap::new(),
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

    fn app_timer(&self, key: &str, limit_seconds: i64) -> AppTimer {
        let used_seconds = self.app_used_ms.get(key).copied().unwrap_or(0) / 1000;
        let remaining_seconds = (limit_seconds - used_seconds).max(0);
        AppTimer {
            limit_seconds,
            used_seconds,
            remaining_seconds,
            blocked: self.paused_to_ms == 0 && remaining_seconds == 0,
        }
    }

    pub fn desktop_timers(&self) -> BTreeMap<String, AppTimer> {
        self.desktop_limits
            .iter()
            .map(|(name, &limit)| {
                let key = format!("{DESKTOP_PREFIX}{name}");
                (name.clone(), self.app_timer(&key, limit))
            })
            .collect()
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
            self.app_used_ms.clear();
            self.devices.retain(|_, d| {
                d.used_ms = 0;
                if let Some(cursor) = &mut d.sync {
                    cursor.reset_usage();
                }
                d.seen_ms > ms - 30 * 86_400_000
            });
        }
        // Continue expiring leases during a manual pause, but never charge
        // paused time. A resume starts billing from the new tick below.
        let start = if self.paused_to_ms == PAUSE_INDEFINITELY {
            ms
        } else {
            self.tick_ms.max(self.paused_to_ms)
        };
        let mut available = if self.rules.always {
            0
        } else {
            (self.limit_seconds * 1000 - self.used_ms()).max(0)
        };
        let mut charges = Vec::new();
        for d in self.devices.values_mut() {
            if !d.playing && d.active_apps.is_empty() {
                continue;
            }
            let end = d.seen_ms + LEASE_MS;
            let elapsed = if d.metered_by_client {
                0
            } else {
                (ms.min(end) - start).max(0)
            };
            // A rule can be removed between heartbeats. Drop that lease, but
            // never discard previous usage or reduce it when lowering a limit.
            d.active_apps.retain(|key| {
                let limit = match key.strip_prefix(DESKTOP_PREFIX) {
                    Some(name) => self.desktop_limits.get(name),
                    None => self.rules.app_limits.get(key),
                };
                let Some(&limit) = limit else { return false };
                if elapsed > 0 {
                    let used = self.app_used_ms.entry(key.clone()).or_default();
                    *used += elapsed.min((limit * 1000 - *used).max(0));
                }
                true
            });
            let shared = d.playing;
            if ms >= end || ms < d.seen_ms {
                d.playing = false;
                d.active_apps.clear();
            }
            if shared && elapsed > 0 {
                charges.push((d, elapsed));
            }
        }
        // Allocate the final shared milliseconds fairly when multiple devices play.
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
        if self.paused_to_ms != PAUSE_INDEFINITELY && self.paused_to_ms <= ms {
            self.paused_to_ms = 0;
        }
    }

    pub fn pulse(&mut self, mut input: Pulse) {
        let local = input.device_id == "desktop-local";
        input
            .active_apps
            .retain(|key| match key.strip_prefix(DESKTOP_PREFIX) {
                Some(name) => local && self.desktop_limits.contains_key(name),
                None => self.rules.app_limits.contains_key(key),
            });
        input.active_apps.sort_unstable();
        input.active_apps.dedup();
        let device = self.devices.entry(input.device_id).or_default();
        device.metered_by_client = false;
        device.playing = input.active;
        device.active_apps = input.active_apps;
        device.name = input.name;
        device.seen_ms = self.tick_ms;
    }

    pub fn pause(&mut self, minutes: i64) {
        self.paused_to_ms = match minutes {
            PAUSE_INDEFINITELY | 0 => minutes,
            _ => self.tick_ms + minutes * 60_000,
        };
    }

    pub fn snapshot(&self) -> Snapshot {
        let used = self.used_ms() / 1000;
        let remaining = (self.limit_seconds - used).max(0);
        let blocked = self.paused_to_ms == 0 && (self.rules.always || remaining == 0);
        let app_timers: BTreeMap<_, _> = self
            .rules
            .app_limits
            .iter()
            .map(|(key, &limit)| (key.clone(), self.app_timer(key, limit)))
            .collect();
        Snapshot {
            rules: self.rules.clone(),
            limit_seconds: self.limit_seconds,
            used_seconds: used,
            remaining_seconds: remaining,
            paused_until: (self.paused_to_ms > 0).then_some(self.paused_to_ms / 1000),
            paused_indefinitely: self.paused_to_ms == PAUSE_INDEFINITELY,
            blocked,
            now: self.tick_ms / 1000,
            day: self.day.clone(),
            devices: self
                .devices
                .iter()
                .map(|(id, d)| Reading {
                    device_id: id.clone(),
                    name: d.name.clone(),
                    active: (d.playing && !blocked)
                        || d.active_apps.iter().any(|key| {
                            if let Some(name) = key.strip_prefix(DESKTOP_PREFIX) {
                                self.desktop_limits
                                    .get(name)
                                    .is_some_and(|&limit| !self.app_timer(key, limit).blocked)
                            } else {
                                app_timers.get(key).is_some_and(|timer| !timer.blocked)
                            }
                        }),
                    last_seen: d.seen_ms / 1000,
                    used_seconds: d.used_ms / 1000,
                })
                .collect(),
            app_timers,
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
            active_apps: vec![],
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
        with_apps(b, ms, id, active, &[]);
    }

    fn with_apps(b: &mut Budget, ms: i64, id: &str, active: bool, apps: &[&str]) {
        b.advance_to(ms, "day", 0);
        b.pulse(Pulse {
            device_id: id.into(),
            name: id.into(),
            active,
            active_apps: apps.iter().map(|&name| name.to_owned()).collect(),
        });
    }

    #[test]
    fn independent_limits_require_timed_rules_and_valid_durations() {
        let legacy: Pulse =
            serde_json::from_str(r#"{"device_id":"a","name":"A","active":true}"#).unwrap();
        assert!(legacy.active_apps.is_empty());
        let mut rules = Rules {
            youtube: "shorts".into(),
            instagram: "reels".into(),
            apps: vec!["com.example.app".into()],
            blocked_apps: vec!["com.example.blocked".into()],
            ..Default::default()
        };
        assert!(
            serde_json::to_value(&rules)
                .unwrap()
                .get("app_limits")
                .is_none()
        );
        for key in ["youtube", "instagram", "tiktok", "com.example.app"] {
            for value in [59, 60, 86_400, 86_401] {
                rules.app_limits.insert(key.into(), value);
                assert_eq!(rules.valid(), (60..=86_400).contains(&value));
            }
            rules.app_limits.insert(key.into(), 60);
        }
        for key in [
            "shorts",
            "com.example.blocked",
            "other.app",
            "desktop:x.exe",
        ] {
            rules.app_limits.insert(key.into(), 60);
            assert!(!rules.valid());
            rules.app_limits.remove(key);
        }
        rules.tiktok = "off".into();
        assert!(!rules.valid());
        rules.tiktok = "all".into();
        rules.instagram = "always".into();
        assert!(!rules.valid());
    }

    #[test]
    fn concurrent_timers_charge_each_device_once_per_key() {
        let mut b = Budget::default();
        b.rules.apps.push("org.example".into());
        b.rules.app_limits.insert("org.example".into(), 60);
        b.rules.app_limits.insert("youtube".into(), 120);
        for ms in [0, 0, 1_500, 3_000] {
            with_apps(
                &mut b,
                ms,
                "phone",
                false,
                &["org.example", "youtube", "youtube", "bad"],
            );
            with_apps(&mut b, ms, "pc", true, &["youtube", "tiktok"]);
        }
        let s = b.snapshot();
        assert_eq!(s.app_timers["org.example"].used_seconds, 3);
        assert_eq!(s.app_timers["youtube"].used_seconds, 6);
        assert_eq!(s.used_seconds, 3);
        assert!(s.devices.iter().all(|d| d.active));
        assert_eq!(
            s.devices
                .iter()
                .find(|d| d.device_id == "phone")
                .unwrap()
                .used_seconds,
            0
        );
        assert_eq!(b.app_used_ms.len(), 2);
        with_apps(&mut b, 3_000, "phone", false, &["bad", "tiktok"]);
        at(&mut b, 4_000, "pc", false);
        assert!(b.snapshot().devices.iter().all(|d| !d.active));
        assert_eq!(b.snapshot().app_timers["youtube"].used_seconds, 7);
        assert_eq!(b.snapshot().app_timers["org.example"].used_seconds, 3);
    }

    #[test]
    fn independent_timers_ignore_shared_block_but_honor_breaks_and_own_limit() {
        let mut b = Budget::default();
        b.rules.always = true;
        b.rules.app_limits.insert("youtube".into(), 60);
        with_apps(&mut b, 0, "pc", true, &["youtube"]);
        b.pause(5);
        with_apps(&mut b, 299_000, "pc", true, &["youtube"]);
        with_apps(&mut b, 301_000, "pc", true, &["youtube"]);
        let s = b.snapshot();
        assert!(s.blocked);
        assert!(s.devices[0].active);
        assert_eq!(s.used_seconds, 0);
        assert_eq!(s.app_timers["youtube"].remaining_seconds, 59);
        for ms in (305_000..=361_000).step_by(4_000) {
            with_apps(&mut b, ms, "pc", true, &["youtube"]);
        }
        assert!(b.snapshot().app_timers["youtube"].blocked);
        assert_eq!(b.app_used_ms["youtube"], 60_000);
        assert!(!b.snapshot().devices[0].active);
        b.pause(5);
        assert!(!b.snapshot().app_timers["youtube"].blocked);
        assert!(b.snapshot().devices[0].active);
        b.pause(0);
        b.rules.always = false;
        assert!(!b.snapshot().blocked);
        assert!(b.snapshot().app_timers["youtube"].blocked);
        assert!(b.snapshot().devices[0].active);
    }

    #[test]
    fn timer_edits_and_restarts_keep_usage_but_not_stale_leases() {
        let mut b = Budget::default();
        b.rules.app_limits.insert("youtube".into(), 120);
        for ms in (0..=64_000).step_by(4_000) {
            with_apps(&mut b, ms, "phone", false, &["youtube"]);
        }
        b.rules.app_limits.insert("youtube".into(), 60);
        b.advance_to(65_000, "day", 0);
        assert!(b.snapshot().app_timers["youtube"].blocked);
        b.rules.app_limits.clear();
        b.advance_to(66_000, "day", 0);
        assert!(b.snapshot().app_timers.is_empty());
        assert!(!b.snapshot().devices[0].active);
        b.rules.app_limits.insert("youtube".into(), 120);
        b.advance_to(67_000, "day", 0);
        assert_eq!(b.snapshot().app_timers["youtube"].remaining_seconds, 56);
        with_apps(&mut b, 67_000, "phone", false, &["youtube"]);
        let mut restored: Budget =
            serde_json::from_slice(&serde_json::to_vec(&b).unwrap()).unwrap();
        restored.advance_to(68_000, "day", 0);
        assert_eq!(restored.snapshot().app_timers["youtube"].used_seconds, 64);
        assert!(!restored.snapshot().devices[0].active);
        with_apps(&mut restored, 68_000, "phone", false, &["youtube"]);
        restored.advance_to(69_000, "tomorrow", 68_500);
        assert_eq!(restored.app_used_ms["youtube"], 500);
        restored.advance_to(80_000, "tomorrow", 68_500);
        assert_eq!(restored.app_used_ms["youtube"], LEASE_MS - 500);
        assert!(!restored.snapshot().devices[0].active);
    }

    #[test]
    fn desktop_timers_are_private_and_reject_remote_leases() {
        let mut b = Budget::default();
        b.desktop_apps.push("player.exe".into());
        b.desktop_limits.insert("player.exe".into(), 60);
        for id in ["phone", "desktop-local"] {
            with_apps(
                &mut b,
                0,
                id,
                false,
                &["desktop:player.exe", "desktop:other.exe", "player.exe"],
            );
        }
        b.advance_to(3_000, "day", 0);
        let s = b.snapshot();
        assert!(s.app_timers.is_empty());
        assert!(!serde_json::to_string(&s).unwrap().contains("player.exe"));
        assert_eq!(s.used_seconds, 0);
        for device in s.devices {
            assert_eq!(device.active, device.device_id == "desktop-local");
        }
        assert_eq!(b.desktop_timers()["player.exe"].used_seconds, 3);
        b.desktop_limits.clear();
        b.advance_to(4_000, "day", 0);
        assert!(b.desktop_timers().is_empty());
        b.desktop_limits.insert("player.exe".into(), 60);
        let restored: Budget = serde_json::from_slice(&serde_json::to_vec(&b).unwrap()).unwrap();
        assert_eq!(
            restored.desktop_timers()["player.exe"].remaining_seconds,
            57
        );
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
    fn manual_pause_freezes_all_timers_and_resumes_from_the_current_tick() {
        let mut b = Budget::default();
        b.rules.app_limits.insert("youtube".into(), 60);
        b.desktop_limits.insert("player.exe".into(), 60);
        let pulse = |b: &mut Budget, ms| {
            with_apps(
                b,
                ms,
                "desktop-local",
                true,
                &["youtube", "desktop:player.exe"],
            );
        };
        pulse(&mut b, 0);
        b.advance_to(1_250, "day", 0);
        b.pause(PAUSE_INDEFINITELY);
        b.advance_to(6_000, "day", 0);
        assert!(!b.snapshot().devices[0].active);
        pulse(&mut b, 20_000_000);
        b.advance_to(20_002_000, "day", 0);
        assert_eq!(b.used_ms(), 1_250);
        assert_eq!(b.app_used_ms["youtube"], 1_250);
        assert_eq!(b.app_used_ms["desktop:player.exe"], 1_250);
        b.pause(0);
        b.advance_to(20_002_750, "day", 0);
        assert_eq!(b.used_ms(), 2_000);
        assert_eq!(b.app_used_ms["youtube"], 2_000);
        assert_eq!(b.app_used_ms["desktop:player.exe"], 2_000);
    }

    #[test]
    fn manual_pause_survives_midnight_and_can_be_replaced_by_a_timed_pause() {
        let mut b = Budget::default();
        b.rules.always = true;
        b.rules.block_shorts = true;
        b.rules.app_limits.insert("youtube".into(), 60);
        with_apps(&mut b, 0, "phone", true, &["youtube"]);
        b.app_used_ms.insert("youtube".into(), 60_000);
        assert!(b.snapshot().app_timers["youtube"].blocked);
        b.pause(PAUSE_INDEFINITELY);
        assert!(!b.snapshot().app_timers["youtube"].blocked);
        b.advance_to(4_000, "tomorrow", 3_000);
        let s = b.snapshot();
        assert!(s.paused_indefinitely && !s.blocked);
        assert!(s.paused_until.is_none());
        assert!(s.rules.block_shorts);
        assert_eq!(s.app_timers["youtube"].remaining_seconds, 60);
        assert!(b.app_used_ms.is_empty());
        b.pause(5);
        assert!(!b.snapshot().paused_indefinitely);
        assert_eq!(b.snapshot().paused_until, Some(304));
        b.advance_to(304_000, "tomorrow", 3_000);
        assert!(b.snapshot().blocked);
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
