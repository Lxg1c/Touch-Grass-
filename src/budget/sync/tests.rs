use super::*;
use serde_json::{Value, json};

const DAY: &str = "2026-04-30";
const NEXT: &str = "2026-05-01";

fn host() -> Budget {
    let mut budget = Budget::default();
    budget.advance_to(100_000, DAY, 0);
    budget.rules.app_limits.insert("youtube".into(), 60);
    budget
}

fn report(id: &str, shared: i64, youtube: i64) -> SyncRequest {
    serde_json::from_value(json!({
        "device_id": id, "name": "Android", "day": DAY, "active": true,
        "active_apps": ["youtube"], "used_ms": shared, "app_used_ms": {"youtube":youtube}
    }))
    .unwrap()
}

fn edited(changes: Value) -> SyncRequest {
    SyncRequest {
        edits: Some(serde_json::from_value(changes).unwrap()),
        ..report("phone", 1_500, 300)
    }
}

#[test]
fn legacy_spend_is_preserved_and_local_clients_only_lease_their_status() {
    let mut b = host();
    b.pulse(report("phone", 0, 0).pulse);
    b.advance_to(101_000, DAY, 0);
    let initial = b.sync(report("phone", 0, 0)).unwrap();
    assert_eq!(initial.used_ms, 1_000);
    assert_eq!(initial.sync_used_ms, 0);
    b.advance_to(103_000, DAY, 0);
    assert!(b.snapshot().devices[0].active);
    let second = b.sync(report("phone", 2_500, 500)).unwrap();
    assert_eq!(second.used_ms, 3_500);
    assert_eq!(second.app_used_ms["youtube"], 1_500);
    assert_eq!(second.sync_app_used_ms["youtube"], 500);
    b.advance_to(113_000, DAY, 0);
    assert!(!b.snapshot().devices[0].active);
    assert_eq!(b.used_ms(), 3_500);
    assert_eq!(b.app_used_ms["youtube"], 1_500);
}

#[test]
fn devices_merge_deltas_including_subseconds_without_rebilling_retries() {
    let mut b = host();
    b.limit_seconds = 60;
    b.pulse(report("desktop-local", 0, 0).pulse);
    b.sync(report("phone", 30_550, 4_300)).unwrap();
    b.advance_to(102_000, DAY, 0);
    b.sync(report("tablet", 28_000, 55_300)).unwrap();
    // Out-of-order totals are compared independently, not summed as deltas.
    b.sync(report("phone", 15_000, 5_300)).unwrap();
    let s = b.sync(report("phone", 30_550, 4_300)).unwrap();
    assert_eq!(s.sync_used_ms, 30_550);
    assert_eq!(s.sync_app_used_ms["youtube"], 5_300);
    assert_eq!(s.used_ms, 60_550);
    assert_eq!(s.app_used_ms["youtube"], 62_600);
    assert!(s.snapshot.blocked);
    assert!(s.snapshot.app_timers["youtube"].blocked);
    assert_eq!(s.snapshot.remaining_seconds, 0);
}

#[test]
fn offline_edits_keep_permanent_policy_separate_and_pause_deadlines_absolute() {
    let mut b = host();
    b.rules.always = true;
    let rules =
        json!({"youtube":"all","instagram":"off","tiktok":"off","apps":[],"block_shorts":true});
    let s = b
        .sync(edited(
            json!({"revision":1,"rules":rules,"paused_until":300}),
        ))
        .unwrap();
    assert!(s.snapshot.rules.always && s.snapshot.rules.block_shorts);
    assert_eq!(s.snapshot.paused_until, Some(300));
    b.advance_to(308_000, DAY, 0);
    assert!(b.snapshot().blocked);
    b.sync(edited(json!({"revision":2,"paused_until":-1})))
        .unwrap();
    let s = b
        .sync(edited(json!({"revision":3,"paused_until":300})))
        .unwrap();
    assert!(s.snapshot.paused_indefinitely);
    let s = b
        .sync(edited(
            json!({"revision":4,"always":false,"limit_seconds":120,"paused_until":0}),
        ))
        .unwrap();
    assert!(!s.snapshot.paused_indefinitely && !s.snapshot.rules.always);
    assert_eq!(s.snapshot.remaining_seconds, 119);
    b.rules.app_limits.insert("youtube".into(), 60);
    // Even an archive from after removing the timer is applied only once.
    let s = b.sync(report("phone", 1_500, 300)).unwrap();
    assert_eq!(s.app_used_ms["youtube"], 300);
}

#[test]
fn midnight_resets_counters_but_not_revision_and_ignores_stale_usage() {
    let mut b = host();
    let make = || edited(json!({"revision":2,"limit_seconds":123}));
    b.sync(make()).unwrap();
    b.limit_seconds = 500;
    b.advance_to(DAY_MS, NEXT, DAY_MS);
    let s = b.sync(make()).unwrap();
    assert_eq!(s.snapshot.day, NEXT);
    assert_eq!(s.sync_revision, 2);
    assert_eq!(s.snapshot.limit_seconds, 500);
    assert_eq!(s.used_ms, 0);
    assert_eq!(s.app_used_ms["youtube"], 0);
    assert!(s.sync_app_used_ms.is_empty());
    let mut today = report("phone", 100, 50);
    today.day = NEXT.into();
    b.sync(today).unwrap();
    let s = b.sync(make()).unwrap();
    assert_eq!(s.sync_used_ms, 100);
    assert_eq!(s.sync_app_used_ms["youtube"], 50);
}

#[test]
fn reserved_identifiers_and_malformed_commands_are_rejected_atomically() {
    let mut b = host();
    let original = b.clone();
    let mut reserved = report("phone", 0, 0);
    reserved
        .app_used_ms
        .insert("desktop:editor.exe".into(), 200);
    let mut active = report("phone", 0, 0);
    active.pulse.active_apps.push("desktop:editor.exe".into());
    for bad in [
        reserved,
        active,
        report("desktop-local", 1, 0),
        report("phone", -1, 100),
        report("phone", 0, DAY_MS + 1),
        edited(json!({"revision":0})),
        edited(json!({"revision":1,"limit_seconds":86401})),
        edited(json!({"revision":1,"paused_until":2201})),
        edited(
            json!({"revision":1,"rules":{"youtube":"bad","instagram":"off","tiktok":"off","apps":[]}}),
        ),
    ] {
        assert!(b.sync(bad).is_none());
        assert_eq!(b, original);
    }
    let mut archived = report("phone", 0, 0);
    archived.app_used_ms = (0..MAX_TIMERS)
        .map(|i| (format!("com.app{i}"), 1))
        .collect();
    b.sync(archived).unwrap();
    assert!(b.sync(report("phone", 0, 1)).is_none());
}
