//! A phone measures its own activity, whether or not a host is reachable.
//! Each report contains absolute daily counters. Persist their high-water marks
//! in the very same write as the charges to make retries safe after a crash.
use super::{Budget, PAUSE_INDEFINITELY, Pulse, Rules, Snapshot, valid_package};
use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[cfg(test)]
mod tests;

const DAY_MS: i64 = 86_400_000;
// Include keys disabled earlier today, in addition to the 67 current timers.
const MAX_TIMERS: usize = 128;
const MAX_BREAK_SECONDS: i64 = (30 + 5) * 60; // Allow a little clock skew.

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub(super) struct Cursor {
    revision: i64,
    used_ms: i64,
    app_used_ms: BTreeMap<String, i64>,
}

impl Cursor {
    pub(super) fn reset_usage(&mut self) {
        self.used_ms = 0;
        self.app_used_ms.clear();
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Edits {
    revision: i64,
    rules: Option<Rules>,
    limit_seconds: Option<i64>,
    always: Option<bool>,
    paused_until: Option<i64>,
}

#[derive(Deserialize)]
pub struct SyncRequest {
    #[serde(flatten)]
    pub pulse: Pulse,
    day: String,
    used_ms: i64,
    #[serde(default)]
    app_used_ms: BTreeMap<String, i64>,
    edits: Option<Edits>,
}

fn timer_key(key: &str) -> bool {
    matches!(key, "youtube" | "instagram" | "tiktok") || valid_package(key)
}

impl SyncRequest {
    fn valid(&self, now: i64) -> bool {
        self.pulse.valid_client()
            && self.pulse.active_apps.iter().all(|k| timer_key(k))
            && self.day.len() == 10
            && NaiveDate::parse_from_str(&self.day, "%Y-%m-%d")
                .is_ok_and(|day| day.to_string() == self.day)
            && (0..=DAY_MS).contains(&self.used_ms)
            && self.app_used_ms.len() <= MAX_TIMERS
            && self
                .app_used_ms
                .iter()
                .all(|(k, ms)| timer_key(k) && (0..=DAY_MS).contains(ms))
            && self.edits.as_ref().is_none_or(|e| {
                e.revision > 0
                    && e.rules.as_ref().is_none_or(Rules::valid)
                    && e.limit_seconds
                        .is_none_or(|limit| (1..=86400).contains(&limit))
                    && e.paused_until.is_none_or(|end| {
                        (PAUSE_INDEFINITELY..=now + MAX_BREAK_SECONDS).contains(&end)
                    })
            })
    }
}

#[derive(Serialize)]
pub struct SyncSnapshot {
    #[serde(flatten)]
    snapshot: Snapshot,
    sync_revision: i64,
    sync_used_ms: i64,
    sync_app_used_ms: BTreeMap<String, i64>,
    used_ms: i64,
    app_used_ms: BTreeMap<String, i64>,
}

impl Budget {
    pub fn sync(&mut self, input: SyncRequest) -> Option<SyncSnapshot> {
        if !input.valid(self.tick_ms / 1000) {
            return None;
        }
        let id = input.pulse.device_id.clone();
        let today = input.day == self.day;
        let previous = self.devices.get(&id).and_then(|d| d.sync.as_ref());
        if today && let Some(cursor) = previous {
            // Bound the *union* too, even if a client rotates keys between requests.
            let added = input
                .app_used_ms
                .keys()
                .filter(|k| !cursor.app_used_ms.contains_key(*k))
                .count();
            if cursor.app_used_ms.len() + added > MAX_TIMERS {
                return None;
            }
        }
        let mut revision = previous.map_or(0, |c| c.revision);
        if let Some(edits) = input.edits.filter(|e| e.revision > revision) {
            revision = edits.revision;
            self.apply_edits(edits);
        }

        self.pulse(input.pulse);
        let device = self.devices.get_mut(&id).unwrap();
        device.metered_by_client = true;
        let cursor = device.sync.get_or_insert_default();
        cursor.revision = revision;
        if today {
            // Legacy charges are already in used_ms. A phone starts its own
            // counter at zero, never at the total returned by the host.
            device.used_ms += (input.used_ms - cursor.used_ms).max(0);
            cursor.used_ms = cursor.used_ms.max(input.used_ms);
            for (key, ms) in input.app_used_ms {
                let accepted = cursor.app_used_ms.entry(key.clone()).or_default();
                if ms > *accepted {
                    *self.app_used_ms.entry(key).or_default() += ms - *accepted;
                    *accepted = ms;
                }
            }
        }
        Some(SyncSnapshot {
            sync_revision: cursor.revision,
            sync_used_ms: cursor.used_ms,
            sync_app_used_ms: cursor.app_used_ms.clone(),
            snapshot: self.snapshot(),
            used_ms: self.used_ms(),
            // Never disclose desktop-local timers or another phone's archive.
            app_used_ms: self
                .rules
                .app_limits
                .keys()
                .map(|key| {
                    (
                        key.clone(),
                        self.app_used_ms.get(key).copied().unwrap_or_default(),
                    )
                })
                .collect(),
        })
    }

    fn apply_edits(&mut self, edits: Edits) {
        if let Some(mut rules) = edits.rules {
            rules.always = self.rules.always;
            rules.apps.sort_unstable();
            rules.apps.dedup();
            rules.blocked_apps.sort_unstable();
            rules.blocked_apps.dedup();
            self.rules = rules;
        }
        if let Some(limit) = edits.limit_seconds {
            self.limit_seconds = limit;
        }
        if let Some(always) = edits.always {
            self.rules.always = always;
        }
        if let Some(until) = edits.paused_until {
            // A delayed break must neither restart nor cancel a newer host break.
            match until {
                PAUSE_INDEFINITELY | 0 => self.pause(until),
                end if end * 1000 > self.tick_ms => self.paused_to_ms = end * 1000,
                _ => {}
            }
        }
    }
}
