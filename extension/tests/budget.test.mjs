import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ProfileBudget, editorChoices, sectionChoice, siteChoice, siteRules } from '../budget.mjs';
import { dashboard, request } from '../connection.mjs';

const start = new Date(2026, 2, 1, 15, 0).getTime();
const read = { action: 'read' };
const pulse = (active = true) => ({ action: 'pulse', active });
const pause = minutes => ({ action: 'pause', minutes });
const save = (limit_seconds, always = false) => ({
  action: 'save', limit_seconds, rules: { youtube: 'shorts', instagram: 'reels', tiktok: 'off', always },
});

test('separate editors round-trip every timer and permanent block in the existing protocol', () => {
  const choices = section => [
    ['off', 'off', false], ['block_' + section, 'off', true], ['all', 'all', false],
    ['all_no_' + section, 'all', true], [section, section, false], ['always', 'always', false],
    ['always', 'always', true],
  ];
  for (const [yt, youtube, block_shorts] of choices('shorts')) {
    for (const [ig, instagram, block_reels] of choices('reels')) {
      for (const tiktok of ['off', 'always', 'all']) {
        for (const always of [false, true]) {
          const rules = siteRules(editorChoices({ youtube, instagram, tiktok, always, block_shorts, block_reels }));
          assert.deepEqual(rules, { youtube, instagram, tiktok, always, block_shorts, block_reels });
          const state = new ProfileBudget(null, start).apply({ ...save(120), rules }, start);
          assert.equal(siteChoice('youtube', state.rules), yt);
          assert.equal(siteChoice('instagram', state.rules), ig);
          assert.equal(siteChoice('tiktok', state.rules), tiktok);
          assert.equal(state.blocked, always);
        }
      }
    }
  }
});

test('a whole-site rule sets the minimum section restriction', () => {
  for (const section of ['off', 'all', 'always']) {
    assert.equal(sectionChoice('always', section), 'always');
    assert.equal(sectionChoice('off', section), section);
    assert.equal(sectionChoice('all', section), section === 'always' ? 'always' : 'all');
  }
});

test('custom timers run concurrently, respect pauses, persist and reset at midnight', () => {
  const b = new ProfileBudget(null, start);
  const rules = { ...save().rules, app_limits: { youtube: 2, instagram: 6 } };
  const pulse = { action: 'pulse', active: true, active_apps: ['youtube', 'instagram', 'youtube'] };
  b.apply({ ...save(10), rules }, start);
  b.apply(pulse, start);
  let state = b.apply(read, start + 2100);
  assert.equal(state.used_seconds, 2);
  assert.deepEqual(state.app_timers.youtube,
    { limit_seconds: 2, used_seconds: 2, remaining_seconds: 0, blocked: true });
  assert.equal(state.app_timers.instagram.remaining_seconds, 4);
  state = b.apply(pause(5), start + 2100);
  assert.equal(state.app_timers.youtube.blocked, false);
  b.apply(pulse, start + 3000);
  b.apply(pause(0), start + 4900);
  b.apply({ ...save(10), rules: { ...rules, always: true } }, start + 4900);
  state = b.apply(read, start + 5900);
  assert(state.blocked && state.app_timers.youtube.blocked);
  assert(!state.app_timers.instagram.blocked);
  assert.equal(state.used_seconds, 2);
  assert.equal(state.app_timers.instagram.used_seconds, 3);
  const restored = new ProfileBudget(b.data, start + 30_000);
  const active = { ...pulse, active: false, active_apps: ['instagram'] };
  restored.apply(active, start + 30_000);
  assert(restored.apply(read, start + 35_000).app_timers.instagram.blocked);
  const midnight = new Date(2026, 2, 2).getTime();
  restored.apply(active, midnight - 500);
  const tomorrow = restored.apply(read, midnight + 1000);
  assert.equal(tomorrow.app_timers.youtube.used_seconds, 0);
  assert.equal(tomorrow.app_timers.instagram.used_seconds, 1);
  assert.equal(tomorrow.used_seconds, 0);
});

test('existing settings with optional or redundant section flags map to the effective rule', () => {
  assert.equal(siteChoice('youtube', { youtube: 'shorts' }), 'shorts');
  assert.equal(siteChoice('youtube', { youtube: 'shorts', block_shorts: true }), 'block_shorts');
  assert.equal(siteChoice('instagram', { instagram: 'always', block_reels: true }), 'always');
  assert.equal(siteChoice('instagram', { instagram: 'all', block_reels: true }), 'all_no_reels');
});

test('default profile has a one-hour daily budget shared by the three sites', () => {
  const budget = new ProfileBudget(null, start);
  const state = budget.apply(read, start);
  assert.equal(state.remaining_seconds, 3600);
  assert.deepEqual(state.rules, { youtube: 'all', instagram: 'all', tiktok: 'all',
    block_shorts: false, block_reels: false, always: false });
  assert.equal(state.blocked, false);
});

test('exact elapsed time, stop and persistent usage after restarting the worker', () => {
  const budget = new ProfileBudget(null, start);
  budget.apply(save(5), start);
  budget.apply(pulse(), start);
  budget.apply(pulse(), start + 2100);
  budget.apply(pulse(false), start + 3650);
  assert.equal(budget.apply(read, start + 9000).remaining_seconds, 2);
  assert.equal(budget.data.used, 3650);
  const restored = new ProfileBudget(structuredClone(budget.data), start + 10000);
  restored.apply(pulse(), start + 10000);
  assert(!restored.apply(read, start + 11349).blocked);
  assert(restored.apply(read, start + 11350).blocked);
  assert.equal(restored.data.rules.instagram, 'reels');
  assert.equal(restored.data.rules.tiktok, 'off');
});

test('pausing after exhaustion unlocks without charging, including after reload', () => {
  for (const minutes of [5, 15, 30]) {
    const b = new ProfileBudget(null, start);
    b.apply(save(1), start);
    b.apply(pulse(), start);
    assert(b.apply(read, start + 1000).blocked);
    assert(!b.apply(pause(minutes), start + 1000).blocked);
    const expiry = start + 1000 + minutes * 60000;
    const restored = new ProfileBudget(b.data, expiry - 1000);
    assert(!restored.apply(pulse(), expiry - 999).blocked);
    assert(restored.apply(read, expiry).blocked);
    restored.apply(pause(minutes), expiry);
    assert(restored.apply(pause(0), expiry + 1).blocked);
  }
});

test('indefinite pause survives reload and midnight and resumes without billing paused activity', () => {
  const b = new ProfileBudget(null, start);
  const play = { ...pulse(), active_apps: ['youtube'] };
  const settings = { ...save(10), rules: { ...save(10).rules, youtube: 'all', block_shorts: true,
    tiktok: 'always', app_limits: { youtube: 5 } } };
  assert.equal(b.apply(settings, start).paused_indefinitely, false);
  b.apply(play, start);
  b.apply(pause(15), start + 1000);
  const paused = b.apply(pause(-1), start + 2000);
  assert.equal(paused.paused_until, null);
  assert.equal(paused.paused_indefinitely, true);
  const restored = new ProfileBudget(JSON.parse(JSON.stringify(b.data)), start + 3600000);
  restored.apply(play, start + 3600000);
  const frozen = restored.apply(read, start + 3603000);
  assert.equal(frozen.used_seconds, 1);
  assert.equal(frozen.app_timers.youtube.used_seconds, 1);
  assert.equal(frozen.rules.block_shorts, true);
  assert.equal(frozen.rules.tiktok, 'always');
  const tomorrow = start + 86400000;
  restored.apply(play, tomorrow);
  const next = restored.apply(read, tomorrow + 1000);
  assert(next.paused_indefinitely && !next.blocked);
  assert.equal(next.used_seconds, 0);
  assert.equal(next.app_timers.youtube.used_seconds, 0);
  const resumed = restored.apply(pause(0), tomorrow + 2000);
  assert.equal(resumed.paused_indefinitely, false);
  assert.equal(resumed.paused_until, null);
  const active = restored.apply(read, tomorrow + 3000);
  assert.equal(active.used_seconds, 1);
  assert.equal(active.app_timers.youtube.used_seconds, 1);
});

test('manual breaks lift exhausted shared and custom timers but do not change rules', () => {
  const b = new ProfileBudget(null, start);
  b.apply({ ...save(1), rules: { ...save(1).rules, app_limits: { youtube: 1 } } }, start);
  b.apply({ ...pulse(), active_apps: ['youtube'] }, start);
  const expired = b.apply(read, start + 1000);
  assert(expired.blocked && expired.app_timers.youtube.blocked);
  const paused = b.apply(pause(-1), start + 1000);
  assert(!paused.blocked && !paused.app_timers.youtube.blocked);
  assert.deepEqual(paused.rules, expired.rules);
  const resumed = b.apply(pause(0), start + 2000);
  assert(resumed.blocked && resumed.app_timers.youtube.blocked);
  b.apply(save(5, true), start + 2000);
  assert(!b.apply(pause(-1), start + 2000).blocked);
  const timed = b.apply(pause(5), start + 3000);
  assert.equal(timed.paused_indefinitely, false);
  assert.equal(timed.paused_until - timed.now, 300);
  assert(b.apply(read, start + 303000).blocked);
  assert.throws(() => b.apply(pause(-2), start + 303000), /invalid/);
});

test('idle reads never extend a lease, breaks end mid-pulse, permanent mode preserves usage', () => {
  const b = new ProfileBudget(null, start);
  b.apply(pulse(), start);
  for (const time of [1000, 3000, 6000, 8000]) b.apply(read, start + time);
  assert.equal(b.data.used, 5000);
  b.apply(pause(5), start + 10000);
  b.apply(pulse(), start + 309000);
  assert.equal(b.apply(read, start + 311000).used_seconds, 6);
  assert(b.apply(save(4, true), start + 311000).blocked);
  assert(!b.apply(pause(15), start + 311001).blocked);
  assert(b.apply(pause(0), start + 311002).blocked);
  assert.equal(b.apply(save(60), start + 313000).remaining_seconds, 54);
});

test('midnight clears usage, preserves settings and accounts for a live session', () => {
  const midnight = new Date(2026, 3, 20, 0, 0).getTime();
  const b = new ProfileBudget(null, midnight - 2000);
  b.apply(save(8), midnight - 2000);
  b.apply(pulse(), midnight - 2000);
  assert.equal(b.apply(read, midnight + 1000).used_seconds, 1);
  b.apply(save(8, true), midnight + 1000);
  const tomorrow = new Date(2026, 3, 21).getTime();
  const next = new ProfileBudget(b.data, tomorrow);
  const state = next.apply(read, tomorrow);
  assert(state.blocked && state.rules.always);
  assert.equal(state.used_seconds, 0);
  assert.equal(state.limit_seconds, 8);
});

test('invalid inputs do not change profile settings', () => {
  const b = new ProfileBudget(null, start);
  for (const command of [save(0), save(90000), save(1.2), save(300, 'false'), pause(45),
    { ...save(120), rules: { youtube: 'all' } },
    { ...save(120), rules: { ...save().rules, block_shorts: 'false' } },
    { ...save(120), rules: { ...save().rules, block_reels: 1 } },
    { ...save(120), rules: { ...save().rules, app_limits: { youtube: 0 } } },
    { ...save(120), rules: { ...save().rules, app_limits: { instagram: 86401 } } },
    { ...save(120), rules: { ...save().rules, app_limits: { unknown: 10 } } },
    { ...save(120), rules: { ...save().rules, tiktok: 'shorts' } }]) {
    assert.throws(() => b.apply(command, start), /invalid/);
  }
  assert.equal(b.data.limit, 3600);
});

test('individual blocks survive a restart and pauses independently of the global timer', () => {
  const b = new ProfileBudget(null, start);
  const rules = { youtube: 'all', instagram: 'off', tiktok: 'always',
    block_shorts: true, block_reels: true, always: false };
  b.apply({ ...save(120), rules }, start);
  b.apply(pause(15), start);
  const restored = new ProfileBudget(structuredClone(b.data), start + 500);
  const paused = restored.apply(read, start + 500);
  assert.equal(paused.blocked, false);
  assert.deepEqual(paused.rules, rules);
  assert.deepEqual(restored.apply(pause(0), start + 500).rules, rules);
});

test('only local worker traffic sends browser handoff headers', async t => {
  const config = { origin: 'http://127.0.0.1:38765', token: 'test-key' };
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({ blocked: false }));
  await request(config, undefined, 'edge');
  await request(config, { active: true }, 'edge');
  await dashboard(config);
  await request({ ...config, origin: 'https://test.example' }, { active: true }, 'edge');
  assert.deepEqual(mock.mock.calls.map(call => call.arguments[1].headers['X-Touch-Grass-Browser']),
    ['edge', 'edge', undefined, undefined]);
});
