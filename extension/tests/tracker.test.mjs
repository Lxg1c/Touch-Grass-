import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as flush } from 'node:timers/promises';
import { Tracker } from '../tracker.mjs';
import { DEFAULT_ORIGIN, activity, dashboard, decision, forSite, isDashboard, parseOrigin, permission, request, showDesktopWindow, webRules } from '../connection.mjs';
import '../labels.js';
import '../policy.js';
import '../shorts.js';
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

test('native window requests are authenticated, local only and independent of browser activity', async t => {
  const config = { origin: DEFAULT_ORIGIN, token: 'test-key' };
  let status = 200;
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true }, { status }));
  await assert.rejects(showDesktopWindow({ ...config, origin: 'https://example.test' }, true), /address/);
  await assert.rejects(showDesktopWindow({ ...config, origin: 'http://localhost:9000' }, false), /address/);
  await assert.rejects(showDesktopWindow(config, 'true'), /address/);
  assert.equal(mock.mock.callCount(), 0);
  for (const [origin, limits] of [[DEFAULT_ORIGIN, true], ['http://localhost:38765', false]]) {
    await showDesktopWindow({ ...config, origin }, limits);
    const [url, options] = mock.mock.calls.at(-1).arguments;
    assert.equal(url, origin + '/api/window');
    assert.equal(options.method, 'POST');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.deepEqual(options.headers, { Authorization: 'Bearer test-key', 'Content-Type': 'application/json' });
    assert.deepEqual(JSON.parse(options.body), { limits });
  }
  for (const [code, reason] of [[404, /noWindow/], [503, /noWindow/], [401, /token/], [403, /token/], [500, /network/]]) {
    status = code;
    await assert.rejects(showDesktopWindow(config, true), reason);
  }
  mock.mock.mockImplementation(() => Response.json({ blocked: false }));
  await assert.rejects(showDesktopWindow(config, true), /network/);
});

test('only web rules leave the worker, with backward compatibility for old hosts', () => {
  assert.deepEqual(webRules(), { youtube: 'media', instagram: 'off', tiktok: 'off' });
  const defaults = { block_shorts: false, block_reels: false };
  assert.deepEqual(webRules({}), { youtube: 'all', instagram: 'all', tiktok: 'all', always: false, ...defaults });
  const controls = { youtube: 'shorts', instagram: 'reels', tiktok: 'off', always: true, ...defaults };
  assert.deepEqual(webRules({ ...controls, apps: ['local.app'] }), controls);
  const off = { youtube: 'off', instagram: 'off', tiktok: 'off', always: false, ...defaults };
  assert.deepEqual(webRules(off), off);
  assert.equal(webRules({ always: 'false' }).always, false);
});

test('custom activity and enforcement never leak unknown app names, counters or unrelated timer states', () => {
  const rules = { always: true, app_limits: { youtube: 600, tiktok: 20, instagram: -50, 'phone.app': 900 } };
  const result = decision({ blocked: true, rules,
    app_timers: { youtube: { used_seconds: 300, blocked: false }, 'phone.app': { blocked: true } } });
  assert.deepEqual(result.rules.app_limits, { youtube: 600, tiktok: 20 });
  assert.deepEqual(result.appBlocked, { youtube: false });
  assert.equal(forSite(result, 'youtube').status, 'ok');
  assert.equal(forSite(result, 'youtube').rules.always, false);
  assert.equal(forSite(result, 'tiktok').status, 'network');
  assert.equal(forSite(result, 'instagram').status, 'limit');
  assert.equal(forSite(result, 'instagram').rules.always, true);
  assert.deepEqual(activity(['youtube', 'tiktok'], result.rules),
    { active: false, active_apps: ['youtube', 'tiktok'] });
  assert.deepEqual(activity(['youtube', 'instagram'], result.rules), { active: true, active_apps: ['youtube'] });
  assert.deepEqual(activity(['instagram'], result.rules), { active: true });
  assert.deepEqual(activity([], result.rules), { active: false });
});

test('one activity per site, including privacy-enhanced embeds and simultaneous site changes', async t => {
  const sent = [];
  const tracker = new Tracker(async (_, __, sites) => { sent.push(sites); return 'ok'; });
  t.after(() => clearTimeout(tracker.timer));
  const first = { ...frame(), sender: { url: 'https://www.youtube-nocookie.com/embed/fixture' } };
  const second = { ...frame(), sender: { url: 'https://music.youtube.com/watch?v=fixture' } };
  const third = { ...frame(), sender: { url: 'https://www.instagram.com/' } };
  tracker.set(first, true);
  await flush();
  tracker.set(second, true);
  tracker.set(third, true);
  await flush();
  tracker.remove(first);
  tracker.remove(second);
  await flush();
  tracker.remove(third);
  await flush();
  assert.deepEqual(sent, [['youtube'], ['instagram', 'youtube'], ['instagram'], []]);
});

test('permanent sections are independent from each site timer and normalized for legacy combinations', () => {
  const scope = globalThis.grassScope;
  for (const [site, section, path, ordinary] of [
    ['youtube', 'shorts', '/shorts/abc', '/watch'],
    ['instagram', 'reels', '/reel/abc/', '/explore/'],
    ['instagram', 'reels', '/user/reels/', '/'],
  ]) {
    for (const mode of ['off', section, 'all']) {
      const rules = webRules({ [site]: mode, ['block_' + section]: true, apps: ['local.app'] });
      assert.equal(rules[site], mode === 'all' ? mode : 'off');
      assert(!('apps' in rules));
      assert.deepEqual(scope(site, path, true, rules), { page: section, fixed: true });
      assert.deepEqual(scope(site, path, false, rules), { page: 'media', fixed: true });
      assert.deepEqual(scope(site, ordinary, true, rules),
        mode === 'all' ? { page: 'all', feed: 'fixed' } : { feed: 'fixed' });
    }
    const rules = webRules({ [site]: section, ['block_' + section]: 'false' });
    assert.deepEqual(scope(site, path, true, rules), { page: section });
    assert.deepEqual(scope(site, ordinary, true, rules), { feed: 'timed' });
  }
  const reels = webRules({ instagram: 'off', block_reels: true });
  for (const path of ['/p/123', '/stories/user/', '/direct/reels', '/messages/'])
    assert.deepEqual(scope('instagram', path, true, reels), {});
});

test('a whole-site permanent block supersedes every section and works on embedded media', () => {
  const rules = webRules({ youtube: 'always', instagram: 'always', tiktok: 'always',
    block_shorts: true, block_reels: true });
  for (const service of ['youtube', 'instagram', 'tiktok']) {
    for (const path of ['/', '/shorts/id', '/reels/', '/direct/messages']) {
      assert.deepEqual(globalThis.grassScope(service, path, true, rules), { page: 'all', fixed: true });
      assert.deepEqual(globalThis.grassScope(service, path, false, rules), { page: 'media', fixed: true });
    }
  }
  assert.deepEqual(globalThis.grassScope('youtube', '/embed/id', true, rules), { page: 'media', fixed: true });
});

test('recognize only canonical YouTube Shorts links in video cards', () => {
  const { shortLink } = globalThis.grassShorts;
  for (const link of ['/shorts/AbC_123', 'https://m.youtube.com/shorts/123-?x=3', '/shorts/abc/'])
    assert(shortLink(link));
  for (const link of ['/shorts', 'https://notyoutube.com/shorts/id', '/watch?v=/shorts/id',
    '/shorts/id/comments', 'https://youtube.com.example/shorts/id']) assert(!shortLink(link));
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
  for (const minutes of [5, 15, 30, -1, 0]) {
    await dashboard(config, minutes);
    const [url, init] = mock.mock.calls.at(-1).arguments;
    assert.equal(url, config.origin + '/api/pause');
    assert.equal(init.method, 'POST');
    assert.deepEqual(JSON.parse(init.body), { minutes });
  }
  assert.throws(() => dashboard(config, 45), /minutes/);
  assert.throws(() => dashboard(config, -2), /minutes/);
});
