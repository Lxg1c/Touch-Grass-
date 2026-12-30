import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as flush } from 'node:timers/promises';
import { Tracker } from '../tracker.mjs';
import { DEFAULT_ORIGIN, dashboard, isDashboard, parseOrigin, permission, request, webRules } from '../connection.mjs';
import '../labels.js';
import '../reels.js';

function frame() {
  const messages = [];
  return { messages, postMessage: value => messages.push(value) };
}

test('one activity stream across two tabs, including a closing tab', async t => {
  const sent = [];
  const tracker = new Tracker(async active => {
    sent.push(active);
    return 'ok';
  });
  t.after(() => clearTimeout(tracker.timer));
  const one = frame();
  const two = frame();
  tracker.set(one, true);
  await flush();
  tracker.set(two, true);
  tracker.set(two, true);
  tracker.remove(one);
  assert.deepEqual(two.messages, ['ok']);
  assert.deepEqual(sent, [true]);
  tracker.remove(two);
  await flush();
  assert.deepEqual(sent, [true, false]);
  assert.equal(tracker.decision, null);
});

test('a late active response cannot arrive after the stop pulse', async t => {
  const sent = [];
  let release;
  const tracker = new Tracker(async active => {
    sent.push(active);
    if (active) await new Promise(resolve => { release = resolve; });
    return 'limit';
  });
  t.after(() => clearTimeout(tracker.timer));
  const first = frame();
  tracker.set(first, true);
  tracker.remove(first);
  assert.deepEqual(sent, [true]);
  release();
  await flush();
  assert.deepEqual(sent, [true, false]);
  assert.deepEqual(first.messages, []);
});

test('opening a second page rechecks permission before it starts a session', async t => {
  let blocked = false;
  const tracker = new Tracker(async () => ({ status: blocked ? 'limit' : 'ok' }));
  t.after(() => clearTimeout(tracker.timer));
  const first = frame();
  tracker.set(first, false);
  await flush();
  blocked = true;
  const second = frame();
  tracker.set(second, false);
  assert.deepEqual(second.messages, [{ status: 'checking' }]);
  await flush();
  assert.deepEqual(second.messages.at(-1), { status: 'limit' });
  assert.deepEqual(first.messages.at(-1), { status: 'limit' });
});

test('poll while blocked without charging, stop on dismiss and recover after an outage', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sent = [];
  const tracker = new Tracker(async active => {
    sent.push(active);
    if (sent.length === 1) return 'limit';
    if (sent.length === 2) throw new Error('disconnected');
    return 'ok';
  });
  const page = frame();
  tracker.set(page, true);
  await flush();
  tracker.set(page, false);
  await flush();
  t.mock.timers.tick(2000);
  await flush();
  assert.deepEqual(page.messages, ['limit', 'network', 'ok']);
  tracker.remove(page);
  t.mock.timers.tick(2000);
  await flush();
  assert.deepEqual(sent, [true, false, false]);
});

test('only the exact local origins can link automatically, remote keys require HTTPS', () => {
  assert(isDashboard(DEFAULT_ORIGIN));
  assert(isDashboard('http://localhost:38765'));
  assert(!isDashboard('http://localhost:38766'));
  assert(!isDashboard('https://tempo.example'));
  for (const host of ['http://192.168.1.1:38765', 'http://localhost:8000',
    'https://name:key@host.test', 'https://host.test/config', 'https://host.test?x=3',
    'https://host.test#token', 'https://*.test', 'file:///']) {
    assert.throws(() => parseOrigin(host));
  }
  assert.equal(parseOrigin('https://tempo.example:8000/'), 'https://tempo.example:8000');
  assert.deepEqual(permission('https://tempo.example:8000'), { origins: ['https://tempo.example/*'] });
});

test('authenticated pulse, no redirects and no cookies', async t => {
  const config = { origin: DEFAULT_ORIGIN, token: 'test-key' };
  const body = { device_id: 'device-id', name: 'Chrome', active: true };
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({ blocked: true }));
  assert.deepEqual(await request(config, body), {status: 'limit', rules: webRules()});
  const [url, init] = mock.mock.calls[0].arguments;
  assert.equal(url, DEFAULT_ORIGIN + '/api/pulse');
  assert.equal(init.redirect, 'error');
  assert.equal(init.credentials, 'omit');
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.Authorization, 'Bearer test-key');
  assert.deepEqual(JSON.parse(init.body), body);
  mock.mock.mockImplementation(async () => Response.json({ success: true }));
  await assert.rejects(request(config), /network/);
  mock.mock.mockImplementation(async () => new Response(null, { status: 401 }));
  await assert.rejects(request(config), /token/);
});

test('only web rules leave the worker, with backward compatibility for old hosts', () => {
  assert.deepEqual(webRules(), { youtube: 'media', instagram: 'off', tiktok: 'off' });
  assert.deepEqual(webRules({}), { youtube: 'all', instagram: 'all', tiktok: 'all', always: false });
  const controls = { youtube: 'shorts', instagram: 'reels', tiktok: 'off', always: true };
  assert.deepEqual(webRules({ ...controls, apps: ['local.app'] }), controls);
  const off = { youtube: 'off', instagram: 'off', tiktok: 'off', always: false };
  assert.deepEqual(webRules(off), off);
  assert.equal(webRules({ always: 'false' }).always, false);
});

test('all four extension translations cover the same labels', () => {
  const labels = globalThis.grassLabels;
  for (const language of ['en', 'ru', 'de', 'es']) {
    const translation = labels(language);
    assert.equal(translation.language, language);
    for (const [key, value] of Object.entries(translation))
      assert.equal(typeof value, 'string', language + '.' + key);
    assert(translation.openApp.includes('Touch Grass!'));
  }
  assert.equal(labels('de-DE').language, 'de');
  assert.equal(labels('fr').language, 'en');
});

test('recognize Reel permalinks without counting profile tabs, captions or other sites', () => {
  const { permalink } = globalThis.grassReels;
  for (const link of ['/reel/Abc_123-/', '/user/reel/abc/?igsh=1', 'https://instagram.com/reels/ABC123/'])
    assert.equal(permalink(link), 'reel');
  assert.equal(permalink('/p/ordinary/'), 'post');
  for (const link of ['/reels/', '/profile/reels/', '/reels/audio/', '/reel/id/c/123/',
    'https://notinstagram.com/reel/123/', 'https://instagram.com.example/reel/abc/', '/p/ordinary/?url=/reel/abc'])
    assert.notEqual(permalink(link), 'reel');
});

test('remote controls use the shared pause and resume API', async t => {
  const config = { origin: 'https://tempo.example', token: 'test-key' };
  const state = { blocked: false, remaining_seconds: 30, paused_until: null, now: 1 };
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json(state));
  assert.deepEqual(await dashboard(config), state);
  assert.equal(mock.mock.calls[0].arguments[0], config.origin + '/api/state');
  for (const minutes of [5, 15, 30, 0]) {
    await dashboard(config, minutes);
    const [url, init] = mock.mock.calls.at(-1).arguments;
    assert.equal(url, config.origin + '/api/pause');
    assert.equal(init.method, 'POST');
    assert.deepEqual(JSON.parse(init.body), { minutes });
  }
  assert.throws(() => dashboard(config, 45), /minutes/);
});
