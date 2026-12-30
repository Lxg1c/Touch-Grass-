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
let revoked = false;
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
  if (revoked || req.headers.authorization !== 'Bearer test-key') return res.writeHead(401).end();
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
    await options.screenshot({ fullPage: true, path: resolve(process.env.TEMPO_TEST_SHOTS, 'standalone.png') });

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

async function testStandaloneCombined(context, options) {
  const save = async () => {
    await options.click('#save');
    await options.locator('#saved').filter({ hasText: 'Saved' }).waitFor();
  };
  await options.click('#timed');
  for (const [site, section, toggle] of [
    ['youtube', 'shorts', '#blockShorts'], ['instagram', 'reels', '#blockReels'],
  ]) {
    await options.check(toggle);
    assert.equal(await options.inputValue('#' + site), 'off');
    assert(await options.locator('#' + site + ' option[value="' + section + '"]').isDisabled());
    await options.selectOption('#' + site, 'always');
    assert(!await options.isVisible(toggle));
    await options.selectOption('#' + site, 'off');
    assert(await options.isChecked(toggle));
  }
  await options.selectOption('#tiktok', 'always');
  await save();
  await options.reload();
  await options.locator('#budget').filter({ hasText: '01:57' }).waitFor();
  assert(await options.isChecked('#blockShorts'));
  assert(await options.isChecked('#blockReels'));
  assert.equal(await options.inputValue('#tiktok'), 'always');
  const page = await servicePage(context, 'https://www.youtube.com/shorts/clip');
  const screen = scope => page.waitForSelector('dialog:modal[data-reason="fixed"][data-scope="' + scope + '"]');
  const attempt = async () => {
    await page.evaluate(() => v.play().catch(() => {}));
    await until(() => page.evaluate(() => v.paused), 'Permanent block allowed autoplay');
  };
  await screen('shorts');
  await attempt();
  await page.evaluate(() => history.pushState({}, '', '/watch?v=ordinary'));
  await page.waitForSelector('dialog', { state: 'detached' });
  await page.evaluate(() => v.play());
  await page.waitForTimeout(1100);
  assert(!await page.evaluate(() => v.paused));
  await page.goto('https://www.instagram.com/reel/clip/');
  await screen('reels');
  await attempt();
  await options.bringToFront();
  await options.click('#presets button[value="15"]');
  await options.waitForSelector('#resume');
  await page.bringToFront();
  await screen('reels');
  await attempt();
  await page.goto('https://www.tiktok.com/');
  await screen('all');
  await attempt();
  await options.bringToFront();
  await options.click('#resume');
  await options.waitForSelector('#presets');
  await screen('all');
  await page.close();
  const stored = await options.evaluate(() => chrome.storage.local.get('profileBudget'));
  assert.equal(stored.profileBudget.used, 3000, 'Covered clips should not consume time');
  assert.deepEqual(stored.profileBudget.rules, {
    youtube: 'off', instagram: 'off', tiktok: 'always', always: false, block_shorts: true, block_reels: true,
  });
  await options.uncheck('#blockShorts');
  await options.uncheck('#blockReels');
  await options.selectOption('#youtube', 'shorts');
  await options.selectOption('#instagram', 'reels');
  await options.selectOption('#tiktok', 'off');
  await options.click('#always');
  await save();
  assert.deepEqual(calls, [], 'Standalone blocks must not contact a host');
  console.log('PASS local independent section and site locks stay active during breaks without spending time');
}

async function testReelDesign(context, options) {
  await options.selectOption('#language', 'ru');
  await options.waitForSelector('html[lang=ru]');
  const page = await servicePage(context, 'https://www.instagram.com/');
  await page.evaluate(() => {
    const article = document.createElement('article');
    article.style.position = 'relative';
    article.dataset.productType = 'clips';
    document.body.replaceChildren(article);
    v.style.cssText = 'display:block;width:380px;height:580px';
    article.append(v);
  });
  const cover = page.locator('[data-grass-reel="always"]');
  const session = await context.newCDPSession(page);
  // Inspect the accessibility tree, including the closed shadow root, with
  // the same controls and labels exposed to a screen reader.
  async function names(role) {
    const { nodes } = await session.send('Accessibility.getFullAXTree');
    return nodes.filter(n => !n.ignored && n.role.value === role).map(n => n.name.value);
  }
  const pairs = new Map([
    ['За окном тоже 4К.', 'И без рекламы.'],
    ['Алгоритм подождёт.', 'Чай остывает.'],
    ['Этот рилс ушёл', 'трогать траву.'],
  ]);
  const seen = new Set();
  for (let i = 0; i < pairs.size; i++) {
    await cover.waitFor();
    assert((await names('group')).includes('∞ · Reel заблокирован'));
    assert((await names('button')).includes('Открыть Touch Grass!'));
    const copy = await names('StaticText');
    const first = copy.find(line => pairs.has(line));
    assert(first && copy.includes(pairs.get(first)) && copy.includes('TOUCH GRASS!'));
    seen.add(first);
    if (i === 0) {
      await page.waitForTimeout(2150);
      assert.deepEqual(await names('StaticText'), copy, 'A budget refresh changed the visible joke');
    }
    if (first === 'За окном тоже 4К.' && process.env.TOUCH_GRASS_REEL_PREVIEW)
      await cover.screenshot({ path: process.env.TOUCH_GRASS_REEL_PREVIEW });
    if (i < pairs.size - 1) {
      await page.evaluate(() => document.querySelector('article').removeAttribute('data-product-type'));
      await cover.waitFor({ state: 'detached' });
      await page.evaluate(() => document.querySelector('article').dataset.productType = 'clips');
    }
  }
  assert.equal(seen.size, pairs.size);
  await page.evaluate(() => v.style.cssText = 'display:block;width:84px;height:68px');
  await until(async () => (await cover.boundingBox())?.width === 84, 'Small cover did not resize');
  assert((await names('button')).includes('Открыть Touch Grass!'));
  await page.keyboard.press('Tab');
  assert(await cover.evaluate(node => document.activeElement === node), 'Missing keyboard access');
  await page.evaluate(() => history.pushState({}, '', '/reels/fixture'));
  await page.waitForSelector('dialog:modal[data-scope="reels"]');
  assert((await names('StaticText')).some(line => pairs.has(line)));
  assert.deepEqual(await names('button'), ['Открыть Touch Grass!', 'На главную']);
  await page.close();
  await options.selectOption('#language', 'en');
  await options.waitForSelector('html[lang=en]');
  console.log('PASS Reel artwork, rotating two-line jokes, stable refresh, tiny cards and accessible controls');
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

  offline = true;
  await page.waitForSelector('[data-grass-reel="network"][aria-label="Server offline"]');
  offline = false;
  revoked = true;
  await page.waitForSelector('[data-grass-reel="token"][aria-label="Reconnect this browser"]');
  revoked = false;
  await page.waitForSelector('[data-grass-reel="always"]');
  console.log('PASS Reel notices retain network and key errors and recover to a normal block');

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
  await page.close();
  console.log('PASS pausing permanent mode and counting only the visible Reel in the feed');
}

async function testCombined(context, dashboard) {
  rules = { youtube: 'all', instagram: 'reels', tiktok: 'always', block_shorts: true, block_reels: true };
  assert.deepEqual(await bridge(dashboard, 'tempo:link', { token: 'test-key' }), { type: 'tempo:linked', ok: true });
  const start = events.length;
  const page = await servicePage(context, 'https://www.youtube.com/shorts/blocked');
  const screen = scope => page.waitForSelector('dialog:modal[data-reason="fixed"][data-scope="' + scope + '"]');
  const clear = () => page.waitForSelector('dialog', { state: 'detached' });
  const spa = path => page.evaluate(path => history.pushState({}, '', path), path);
  const active = value => until(() => events.at(-1)?.active === value, 'Expected activity ' + value);
  const attempt = async () => {
    await page.evaluate(() => v.play().catch(() => {}));
    await until(() => page.evaluate(() => v.paused), 'Autoplay escaped a permanent rule');
  };
  await screen('shorts');
  await attempt();
  assert.equal(events.length, start, 'The covered route created an activity signal');
  await spa('/watch?v=ordinary');
  await clear();
  await active(true);
  blocked = true;
  await page.waitForSelector('dialog:modal[data-reason="limit"][data-scope="all"]');
  await active(false);
  pausedUntil = 400;
  await clear();
  await active(true);
  await spa('/shorts/blocked');
  await screen('shorts');
  await active(false);
  await attempt();
  const before = events.length;
  await page.goto('https://www.instagram.com/reel/clip');
  await screen('reels');
  await spa('/');
  await clear();
  await page.evaluate(() => {
    const article = document.createElement('article');
    article.innerHTML = '<a id="link" href="/reel/clip"><time>Today</time></a>';
    document.body.append(article);
    article.append(v);
  });
  await page.waitForSelector('[data-grass-reel="fixed"]');
  await attempt();
  await page.evaluate(() => document.querySelector('#link').href = '/p/ordinary/');
  await page.waitForSelector('[data-grass-reel]', { state: 'detached' });
  await page.evaluate(() => v.play());
  await page.goto('https://www.tiktok.com/');
  await screen('all');
  await attempt();
  assert.equal(events.length, before, 'Permanent rules created an activity signal');
  console.log('PASS linked whole-site timer with fixed Shorts, Reels-only override and locked TikTok during a break');

  blocked = false;
  pausedUntil = null;
  rules.instagram = 'all';
  await page.goto('https://www.instagram.com/');
  await active(true);
  await page.evaluate(() => {
    const article = document.createElement('article');
    article.dataset.productType = 'clips';
    document.body.append(article);
    article.append(v);
  });
  await page.waitForSelector('[data-grass-reel="fixed"]');
  await active(false);
  await attempt();
  await page.evaluate(() => document.querySelector('article').removeAttribute('data-product-type'));
  await page.waitForSelector('[data-grass-reel]', { state: 'detached' });
  await active(true);
  await page.goto('https://www.youtube.com/');
  await active(true);
  await page.evaluate(() => {
    const card = document.createElement('ytd-rich-item-renderer');
    card.innerHTML = '<a id="thumbnail" href="/shorts/clip"></a>';
    document.body.append(card);
    card.append(v);
  });
  await page.waitForSelector('[data-grass-short="fixed"]');
  await active(false);
  await attempt();
  await page.evaluate(() => document.querySelector('#thumbnail').href = '/watch?v=regular');
  await page.waitForSelector('[data-grass-short]', { state: 'detached' });
  await active(true);
  await page.evaluate(() => v.play());
  await page.evaluate(() => document.querySelector('#thumbnail').href = '/shorts/another');
  await page.waitForSelector('[data-grass-short="fixed"]');
  await active(false);
  assert(await page.evaluate(() => v.paused));
  rules.block_shorts = false;
  await page.waitForSelector('[data-grass-short]', { state: 'detached' });
  await active(true);
  rules.youtube = 'always';
  await screen('all');
  await active(false);
  await page.close();
  console.log('PASS dynamic feed covers, ordinary cards, no charge for blocked-only feeds and live policy updates');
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
    await testStandaloneCombined(context, options);
    await testReelDesign(context, options);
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
    await testCombined(context, dashboard);
  } finally {
    await context.close();
    await bundle.dispose();
  }
}
run().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => server.close());
