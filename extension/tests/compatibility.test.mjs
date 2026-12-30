import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { browserInfo, DEFAULT_ORIGIN } from '../connection.mjs';

test('Chromium and Firefox share the same site filters, files and privileges', async () => {
  const load = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
  const chrome = await load('../manifest.json');
  const firefox = await load('./firefox-manifest.json');
  for (const key of ['version', 'manifest_version', 'permissions', 'host_permissions',
    'optional_host_permissions', 'content_scripts', 'web_accessible_resources', 'icons']) {
    assert.deepEqual(firefox[key], chrome[key], key);
  }
  assert.deepEqual(firefox.background, { scripts: [chrome.background.service_worker], type: 'module' });
  assert(firefox.browser_specific_settings.gecko.id);
  assert(firefox.browser_specific_settings.gecko_android);
  assert.equal(firefox.options_ui.page, chrome.options_page);
  const files = [firefox.options_ui.page, ...firefox.background.scripts, ...Object.values(firefox.icons),
    ...firefox.content_scripts.flatMap(script => [...script.js, ...(script.css || [])]),
    ...firefox.web_accessible_resources.flatMap(item => item.resources)];
  for (const file of files) assert((await readFile(new URL('../' + file, import.meta.url))).length);
});

test('the browser handoff matches the actual desktop browser and distinguishes Android', () => {
  for (const [userAgent, name, brave] of [
    ['Chrome/140', 'Chrome'], ['Chrome/140 Edg/141', 'Edge'], ['Firefox/140', 'Firefox'],
    ['Chrome/140 YaBrowser/25', 'Yandex'], ['Chrome/140 OPR/120', 'Opera'],
    ['Chrome/140 Vivaldi/7', 'Vivaldi'], ['Chrome/140', 'Brave', {}],
  ]) {
    assert.deepEqual(browserInfo({ userAgent, platform: 'Win32', brave }),
      { id: name.toLowerCase(), label: name + ' · Windows' });
  }
  assert.deepEqual(browserInfo({ userAgent: 'Mozilla/5.0 (Android 16) Firefox/142', platform: 'Linux' }),
    { id: 'firefox', label: 'Firefox · Android' });
});

test('Firefox-style browser APIs work without chrome, storage access levels or a sender.origin field', async t => {
  let dispatch;
  const saved = {};
  const url = file => 'moz-extension://example/' + file;
  const event = { addListener() {} };
  globalThis.browser = {
    storage: { local: { get: async () => ({ ...saved }), set: async changes => Object.assign(saved, changes) } },
    permissions: { contains: async () => true },
    action: { onClicked: event },
    runtime: { getURL: url, onInstalled: event, onConnect: event,
      onMessage: { addListener(listener) { dispatch = listener; } } },
  };
  t.after(() => { delete globalThis.browser; });
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({ blocked: false, rules: {} }));
  await import('../worker.js');
  const send = (input, url, frameId = 0) => new Promise(resolve => dispatch(input, { url, frameId }, resolve));
  const state = await send({ type: 'profile', action: 'read' }, url('options.html'));
  assert.equal(state.state.remaining_seconds, 3600);
  const link = { type: 'link', origin: DEFAULT_ORIGIN, token: 'test-key' };
  assert.equal((await send(link, DEFAULT_ORIGIN + '/', 1)).error, 'address');
  assert.equal((await send(link, 'https://other.example/')).error, 'address');
  assert.equal(mock.mock.calls.length, 0);
  assert((await send(link, DEFAULT_ORIGIN + '/')).ok);
  assert.equal(mock.mock.calls.length, 1);
  assert((await send({ type: 'status' }, DEFAULT_ORIGIN + '/')).linked);
});
