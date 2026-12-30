// Isolated Chromium profile. All player pages are fixtures served by Playwright.
const { launch, until, mockBundle, servicePage } = require('./fixtures.cjs');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { resolve } = require('node:path');

const events = [];
const calls = [];
let blocked = false;
let offline = false;
let pausedUntil = null;
let rules;
let reads = 0;
let delayReads = false;
const server = createServer(async (req, res) => {
  if (!req.url.startsWith('/api/')) {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end('<title>Touch Grass! test</title>');
  }
  calls.push({ path: req.url, browser: req.headers['x-touch-grass-browser'] });
  if (req.headers.authorization !== 'Bearer test-key') return res.writeHead(401).end();
  if (offline) return res.writeHead(503).end();
  if (req.url === '/api/pulse') {
    let data = '';
    for await (const chunk of req) data += chunk;
    events.push(JSON.parse(data));
  } else if (req.url === '/api/pause') {
    let data = '';
    for await (const chunk of req) data += chunk;
    const { minutes } = JSON.parse(data);
    pausedUntil = minutes ? 100 + 60 * minutes : null;
  } else {
    reads++;
    if (delayReads) await new Promise(resolve => setTimeout(resolve, 1900));
  }
  const locked = Boolean((blocked || rules?.always) && !pausedUntil);
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({
    blocked: locked, rules, now: 100, paused_until: pausedUntil,
    remaining_seconds: locked ? 0 : 2520, used_seconds: locked ? 3600 : 1080, limit_seconds: 3600,
  }));
});

async function testStandalone(context, options) {
  const state = () => options.evaluate(async () =>
    (await chrome.runtime.sendMessage({ type: 'profile', action: 'read' })).state);
  const save = async () => {
    await options.click('#save');
    await options.locator('#saved').filter({ hasText: 'Saved' }).waitFor();
  };
  await options.getByText('This browser', { exact: true }).waitFor();
  await options.getByText('1:00:00', { exact: true }).waitFor();
  await options.setViewportSize({ width: 360, height: 720 });
  for (const language of ['ru', 'de', 'es', 'en']) {
    await options.selectOption('#language', language);
    await options.waitForSelector('html[lang="' + language + '"]');
    assert(await options.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await options.setViewportSize({ width: 820, height: 610 });
  await options.fill('#minutes', '2');
  await options.selectOption('#youtube', 'shorts');
  await options.selectOption('#instagram', 'reels');
  await options.selectOption('#tiktok', 'off');
  await save();
  await options.reload();
  await options.getByText('02:00', { exact: true }).waitFor();
  assert.equal(await options.inputValue('#youtube'), 'shorts');
  assert.equal(await options.inputValue('#instagram'), 'reels');
  assert.equal(await options.inputValue('#tiktok'), 'off');
  if (process.env.TEMPO_TEST_SHOTS)
    await options.screenshot({ path: resolve(process.env.TEMPO_TEST_SHOTS, 'standalone.png') });

  // Use the same trusted settings API with a three-second test budget.
  await options.evaluate(() => chrome.runtime.sendMessage({
    type: 'profile', action: 'save', limit_seconds: 3,
    rules: { youtube: 'shorts', instagram: 'reels', tiktok: 'off', always: false },
  }));
  const page = await servicePage(context, 'https://www.youtube.com/watch?v=fixture');
  await page.evaluate(() => v.play());
  await page.waitForTimeout(1200);
  assert.equal((await state()).used_seconds, 0);
  await page.evaluate(() => history.pushState({}, '', '/shorts/fixture'));
  const notice = page.locator('dialog[data-scope="shorts"]:modal');
  await notice.waitFor();
  assert.equal((await state()).used_seconds, 3);
  assert(await page.evaluate(() => v.paused));
  await options.bringToFront();
  for (const minutes of [5, 15, 30]) {
    await options.click('#presets button[value="' + minutes + '"]');
    await notice.waitFor({ state: 'detached' });
    const paused = await state();
    assert(!paused.blocked && paused.paused_until - paused.now >= minutes * 60 - 1);
    await options.click('#resume');
    await page.bringToFront();
    await notice.waitFor();
    assert((await state()).blocked);
    await options.bringToFront();
  }
  await options.fill('#minutes', '2');
  await options.click('#always');
  await save();
  await options.locator('#budget').filter({ hasText: '∞' }).waitFor();
  await page.waitForSelector('dialog[aria-label="∞ · Always blocked"]');
  await page.close();
  const saved = await options.evaluate(() => chrome.storage.local.get(['profileBudget', 'config']));
  assert(!saved.config);
  assert.equal(saved.profileBudget.used, 3000);
  assert.equal(saved.profileBudget.limit, 120);
  assert(saved.profileBudget.rules.always);
  assert.deepEqual(calls, [], 'Standalone mode must not contact a host');
  console.log('PASS standalone timer, site rules, persistence, all pauses and permanent blocking without host requests');
}

async function testRules(context, dashboard, origin) {
  rules = { youtube: 'all', instagram: 'all', tiktok: 'all', apps: ['private.app'] };
  const page = await servicePage(context, 'https://www.youtube.com/');
  const expectActive = value => until(() => events.at(-1)?.active === value, 'Expected activity ' + value);
  const expectScreen = mode => page.waitForSelector('dialog[data-scope="' + mode + '"]:modal');
  const expectClear = () => page.waitForSelector('[data-reason]', { state: 'detached' });
  const spa = path => page.evaluate(path => history.pushState({}, '', path), path);
  const play = () => page.evaluate(() => v.play());
  const pause = () => page.evaluate(() => v.pause());
  const nextRead = () => {
    const previous = reads;
    return until(() => reads > previous, 'Missing rules refresh');
  };
  await expectActive(true);
  assert(await page.evaluate(() => v.paused), 'Browsing needs no video');
  await dashboard.bringToFront();
  await expectActive(false);
  assert(!await page.evaluate(() => document.hasFocus()));
  await play();
  await expectActive(true);
  await pause();
  await expectActive(false);
  console.log('PASS focused browsing, idle unfocused tab, background video and stop');

  blocked = true;
  await page.bringToFront();
  await expectScreen('all');
  await page.keyboard.press('Escape');
  await expectScreen('all');
  await page.evaluate(() => v.play().catch(() => {}));
  await until(() => page.evaluate(() => v.paused), 'Blocked autoplay');
  assert(await page.evaluate(() => {
    const screen = document.querySelector('dialog').getBoundingClientRect();
    return screen.width >= innerWidth && screen.height >= innerHeight &&
      document.elementFromPoint(10, 10) !== document.querySelector('#browse');
  }), 'Block screen did not cover the page');
  if (process.env.TEMPO_TEST_SHOTS)
    await page.screenshot({ path: resolve(process.env.TEMPO_TEST_SHOTS, 'service-block.png') });
  const opened = context.waitForEvent('page');
  await page.keyboard.press('Enter');
  const openedDashboard = await opened;
  await openedDashboard.waitForURL(origin + '/');
  blocked = false;
  await expectClear();
  await openedDashboard.close();
  await page.bringToFront();
  await expectActive(true);
  await page.click('#browse');
  assert.equal(await page.title(), 'browsing');
  console.log('PASS whole-page block, autoplay, Open Touch Grass! and resume');

  await play();
  rules.youtube = 'shorts';
  await expectActive(false);
  blocked = true;
  await nextRead();
  assert(!await page.evaluate(() => v.paused));
  await spa('/shorts/fixture');
  await expectScreen('shorts');
  assert(await page.evaluate(() => v.paused));
  await spa('/watch?v=fixture');
  await expectClear();
  await play();
  await nextRead();
  assert(!await page.evaluate(() => v.paused));
  await pause();
  blocked = false;
  await spa('/shorts/other');
  await expectActive(true);
  rules.youtube = 'off';
  await expectActive(false);
  console.log('PASS Shorts-only mode, single-page navigation and disabling YouTube');

  blocked = true;
  rules.instagram = 'reels';
  await page.goto('https://www.instagram.com/');
  await play();
  await nextRead();
  assert(!await page.evaluate(() => v.paused));
  await spa('/reel/fixture/');
  await expectScreen('reels');
  assert(await page.evaluate(() => v.paused));
  await spa('/p/fixture/');
  await expectClear();
  await spa('/profile/reels/');
  await expectScreen('reels');
  rules.instagram = 'off';
  await expectClear();
  await spa('/');
  blocked = false;
  rules.instagram = 'all';
  await expectActive(true);
  blocked = true;
  await expectScreen('all');
  await expectActive(false);
  console.log('PASS Instagram feed, Reels, posts and live rule changes');

  blocked = false;
  await page.goto('https://www.tiktok.com/');
  await expectActive(true);
  blocked = true;
  await expectScreen('all');
  await expectActive(false);
  rules.tiktok = 'off';
  await expectClear();
  await play();
  await nextRead();
  assert(!await page.evaluate(() => v.paused));
  assert(events.every(e => Object.keys(e).sort().join() === 'active,device_id,name' &&
    e.name === events[0].name && e.device_id === events[0].device_id));
  console.log('PASS TikTok all/off and no service details in activity signals');
  await page.close();
}

function bridge(dashboard, type, data = {}) {
  return dashboard.evaluate(({ type, data }) => new Promise(resolve => {
    const expected = type === 'tempo:ping' ? 'tempo:status' : 'tempo:linked';
    const listener = e => {
      if (e.data?.type !== expected) return;
      window.removeEventListener('message', listener);
      resolve(e.data);
    };
    window.addEventListener('message', listener);
    window.postMessage({ type, origin: location.origin, ...data }, location.origin);
    setTimeout(() => resolve('Timed out'), 4000);
  }), { type, data });
}

async function testFeed(context, dashboard, worker) {
  blocked = false;
  rules = { youtube: 'all', instagram: 'reels', tiktok: 'off', always: true };
  assert.deepEqual(await bridge(dashboard, 'tempo:link', { token: 'test-key', language: 'de' }),
    { type: 'tempo:linked', ok: true });
  delayReads = true;
  const page = await servicePage(context, 'https://www.youtube.com/');
  await page.waitForSelector('dialog:modal[aria-label="∞ · Immer gesperrt"]', { timeout: 950 });
  delayReads = false;
  console.log('PASS cached permanent block appears before the delayed budget response');
  const options = await context.newPage();
  await options.goto(new URL('/options.html', worker.url()).href);
  await options.locator('#budget').filter({ hasText: '∞' }).waitFor();
  for (const [language, heading] of [
    ['de', 'Immer gesperrt'], ['es', 'Bloqueo permanente'],
    ['ru', 'Постоянная блокировка'], ['en', 'Always blocked'],
  ]) {
    await dashboard.evaluate(lang => { document.documentElement.lang = lang; }, language);
    await options.locator('#metric').filter({ hasText: heading }).waitFor();
    await page.waitForSelector('dialog:modal[lang="' + language + '"]');
    assert.equal(await page.locator('dialog').getAttribute('aria-label'), '∞ · ' + heading);
  }
  console.log('PASS dashboard language changes, permanent ∞ and localized block screens');
  await page.bringToFront();
  await page.goto('https://www.instagram.com/');
  await page.evaluate(() => {
    const feed = document.createElement('main');
    feed.innerHTML = `
      <style>
        main{width:360px; margin:auto}
        article,[role=article]{display:block;padding:8px; background:#333; margin-bottom:16px}
        .media {position:relative;overflow:hidden} .media video {display:block;width:100%;height:192px}
        a {color:white} footer {height:1400px}
      </style>
      <nav><a href="/reels/">Reels</a></nav>
      <article id="ordinary">
        <header><a href="/profile/">Profile</a></header>
        <div class="media"><video muted playsinline></video></div>
        <a href="/p/Normal123/"><time datetime="2026-01-01">Today</time></a>
        <a href="/reel/NotThePost/">Caption link</a>
      </article>
      <article id="reel">
        <header><a href="/another/">Profile</a></header>
        <div class="media"><video muted playsinline></video></div>
        <a class="permalink" href="/reel/Real_456/"><time datetime="2026-01-01">Today</time></a>
        <button id="comments">Comments</button>
      </article>
      <div role="article" id="ambiguous">
        <div class="media"><video muted playsinline></video></div>
        <a href="/reel/JustALink/">Caption link</a>
      </div>
      <footer></footer>`;
    document.body.replaceChildren(feed);
    for (const video of feed.querySelectorAll('video')) video.srcObject = v.srcObject;
    document.querySelector('#comments').onclick = () => document.title = 'Comments opened';
  });
  const cover = page.locator('#reel [data-grass-reel]');
  const active = value => until(() => events.at(-1)?.active === value, 'Expected feed activity ' + value);
  await cover.waitFor();
  assert.equal(await page.locator('[data-grass-reel]').count(), 1);
  assert.deepEqual(await cover.boundingBox(), await page.locator('#reel video').boundingBox());
  await page.evaluate(() => Promise.all([...document.querySelectorAll('video')].map(v => v.play().catch(() => {}))));
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('video')].map(v => v.paused)),
    [false, true, false]);
  await page.click('#comments');
  assert.equal(await page.title(), 'Comments opened');
  await page.evaluate(() => document.querySelector('.permalink').setAttribute('href', '/p/Regular456/'));
  await cover.waitFor({ state: 'detached' });
  await page.evaluate(() => document.querySelector('.permalink').setAttribute('href', '/reel/Recycled789/'));
  await cover.waitFor();
  await page.evaluate(() => history.pushState({}, '', '/direct/inbox/'));
  await cover.waitFor({ state: 'detached' });
  await page.evaluate(() => history.replaceState({}, '', '/'));
  await cover.waitFor();
  console.log('PASS mixed feed, caption link, canonical Reel, autoplay, SPA recycling, comments and message exclusion');

  await options.bringToFront();
  await options.click('#presets button[value="5"]');
  await options.getByText('05:00', { exact: true }).waitFor();
  await cover.waitFor({ state: 'detached' });
  await options.click('#resume');
  await cover.waitFor();
  await options.close();
  await page.bringToFront();
  rules.always = false;
  await cover.waitFor({ state: 'detached' });
  await active(true);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await active(false);
  await page.evaluate(() => scrollTo(0, 0));
  await active(true);
  await page.evaluate(() => document.querySelector('#reel').remove());
  await active(false);
  console.log('PASS pausing permanent mode and counting only the visible Reel in the feed');
}

async function run() {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  const origin = 'http://127.0.0.1:' + port;
  const bundle = await mockBundle(port);
  const context = await launch(bundle.root);
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const options = await context.newPage();
    await options.goto(new URL('/options.html', worker.url()).href);
    await testStandalone(context, options);
    assert.equal(await options.title(), 'Touch Grass!');
    assert.equal(await options.locator('h1').innerText(), 'Touch Grass!');
    assert.equal(await options.evaluate(() => getComputedStyle(document.documentElement).backgroundImage), 'none');
    await options.click('#sync');
    await options.fill('#token', 'wrong-key');
    await options.click('form button');
    await options.locator('output').filter({ hasText: 'Check the connection key' }).waitFor();
    const dashboard = await context.newPage();
    await dashboard.goto(origin);
    assert.deepEqual(await bridge(dashboard, 'tempo:ping'), { type: 'tempo:status', linked: false });
    const beforeLink = calls.length;
    const result = await bridge(dashboard, 'tempo:link', { token: 'test-key', language: 'en' });
    assert.deepEqual(result, { ok: true, type: 'tempo:linked' });
    assert.deepEqual(calls[beforeLink], { path: '/api/state', browser: 'chrome' });
    assert.deepEqual(await bridge(dashboard, 'tempo:ping'), { type: 'tempo:status', linked: true });
    await options.getByText('Linked', { exact: true }).waitFor();
    await options.bringToFront();
    await options.getByText('42:00', { exact: true }).waitFor();
    if (process.env.TEMPO_TEST_SHOTS)
      await options.screenshot({ path: resolve(process.env.TEMPO_TEST_SHOTS, 'options.png') });
    console.log('PASS invalid key rejected and local dashboard linked');
    for (const minutes of [5, 15, 30]) {
      await options.click('#presets button[value="' + minutes + '"]');
      await options.getByText('Break remaining', { exact: true }).waitFor();
      assert.equal(pausedUntil, 100 + 60 * minutes);
      await options.click('#resume');
      await options.getByText('42:00', { exact: true }).waitFor();
      assert.equal(pausedUntil, null);
    }
    await options.setViewportSize({ width: 360, height: 720 });
    assert(await options.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await options.setViewportSize({ width: 820, height: 610 });
    console.log('PASS Touch Grass! options, all pause controls and narrow layout');

    const player = await context.newPage();
    await player.goto('https://www.youtube.com/watch?v=fixture');
    await player.evaluate(() => v.play());
    await until(() => events.at(-1)?.active, 'no first pulse');
    const second = await context.newPage();
    await second.goto('https://music.youtube.com/watch?v=other');
    await second.evaluate(() => v.play());
    await second.evaluate(() => v.pause());
    await until(() => events.length >= 2, 'missing background pulse');
    assert(events.every(e => e.active && e.device_id === events[0].device_id));
    assert(calls.filter(c => c.path === '/api/pulse').every(c => c.browser === 'chrome'));
    assert.deepEqual(Object.keys(events[0]).sort(), ['active', 'device_id', 'name']);
    await player.evaluate(() => v.pause());
    await until(() => events.at(-1)?.active === false, 'no final stop');
    console.log('PASS background playback, tab aggregation and stop');

    blocked = true;
    await second.goto('https://www.youtube.com/shorts/fixture');
    await second.evaluate(() => v.play());
    await second.waitForSelector('[data-reason="limit"]:popover-open');
    assert(await second.evaluate(() => v.paused));
    await second.evaluate(() => v.play().catch(() => {}));
    await until(() => second.evaluate(() => v.paused), 'autoplay escaped the limit');
    await second.click('#browse');
    assert.equal(await second.title(), 'browsing');
    if (process.env.TEMPO_TEST_SHOTS)
      await second.screenshot({ path: resolve(process.env.TEMPO_TEST_SHOTS, 'overlay.png') });
    blocked = false;
    await second.waitForSelector('[data-reason]', { state: 'detached' });
    assert(await second.evaluate(() => v.paused), 'unexpected auto-resume');
    await second.evaluate(() => v.play());
    await until(() => events.at(-1)?.active, 'limit pause did not allow play');
    await second.close();
    await until(() => events.at(-1)?.active === false, 'missing close pulse');
    console.log('PASS Shorts, automatic restart prevention, ordinary navigation, pause and close');

    offline = true;
    await player.goto('https://example.test/');
    const embedded = player.frame({ url: /youtube-nocookie/ });
    await embedded.evaluate(() => v.play());
    await embedded.waitForSelector('[data-reason="network"]:popover-open');
    assert(await embedded.evaluate(() => v.paused));
    offline = false;
    await embedded.waitForSelector('[data-reason]', { state: 'detached' });
    console.log('PASS privacy-enhanced embed paused on server failure and recovered');
    await options.click('#unlink');
    await options.getByText('This browser', { exact: true }).waitFor();
    await options.bringToFront();
    await options.locator('#budget').filter({ hasText: '∞' }).waitFor();
    assert.equal(await options.inputValue('#youtube'), 'shorts');
    const localState = await options.evaluate(() => chrome.storage.local.get('profileBudget'));
    assert.equal(localState.profileBudget.used, 3000);
    await options.click('#sync');
    await options.fill('#token', 'test-key');
    await options.click('form button');
    await options.getByText('Linked', { exact: true }).waitFor();
    console.log('PASS disconnect and manual reconnect');
    await player.close();
    await options.close();
    await testRules(context, dashboard, origin);
    await testFeed(context, dashboard, worker);
  } finally {
    await context.close();
    await bundle.dispose();
  }
}
run().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => server.close());
