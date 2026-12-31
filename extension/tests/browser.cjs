// Isolated Chromium profile. All player pages are fixtures served by Playwright.
const { launch, until, mockBundle, servicePage } = require('./fixtures.cjs');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { resolve } = require('node:path');

const events = [];
const calls = [];
const windowCalls = [];
let windowStatus = 200;
let blocked = false;
let offline = false;
let revoked = false;
let pausedUntil = null;
let pausedIndefinitely; // Older hosts omit this field.
let rules;
let app_timers;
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
  if (req.url === '/api/window') {
    let data = '';
    for await (const chunk of req) data += chunk;
    windowCalls.push({ method: req.method, body: JSON.parse(data), browser: req.headers['x-touch-grass-browser'] });
    res.writeHead(windowStatus, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: windowStatus === 200 }));
  }
  if (req.url === '/api/pulse') {
    let data = '';
    for await (const chunk of req) data += chunk;
    events.push(JSON.parse(data));
  } else if (req.url === '/api/pause') {
    let data = '';
    for await (const chunk of req) data += chunk;
    const { minutes } = JSON.parse(data);
    if (pausedIndefinitely !== undefined) pausedIndefinitely = minutes === -1;
    else if (minutes === -1) return res.writeHead(400).end();
    pausedUntil = minutes > 0 ? 100 + 60 * minutes : null;
  } else {
    reads++;
    if (delayReads) await new Promise(resolve => setTimeout(resolve, 1900));
  }
  const locked = Boolean((blocked || rules?.always) && !pausedUntil && !pausedIndefinitely);
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({
    blocked: locked, rules, app_timers, now: 100, paused_until: pausedUntil, paused_indefinitely: pausedIndefinitely,
    remaining_seconds: locked ? 0 : 2520, used_seconds: locked ? 3600 : 1080, limit_seconds: 3600,
  }));
});

async function testOptionsMotion(options) {
  await options.emulateMedia({ reducedMotion: 'no-preference' });
  const toggle = () => options.evaluate(() => {
    const sites = document.querySelector('#siteRules');
    const summary = sites.querySelector('summary');
    for (let i = 0; i < 5; i++) summary.click();
    return { open: sites.open, animating: sites.getAnimations().some(a => a.id === 'options') };
  });
  assert.deepEqual(await toggle(), { open: true, animating: true });
  await options.evaluate(() => {
    for (let i = 0; i < 4; i++) document.querySelector('#sync').click();
  });
  assert(await options.isVisible('#local'));
  assert(!await options.isVisible('#connection'));
  await options.emulateMedia({ reducedMotion: 'reduce' });
  await options.waitForFunction(() => document.getAnimations().length === 0);
  assert.deepEqual(await toggle(), { open: false, animating: false });
  await options.click('#sync');
  assert(await options.isVisible('#connection'));
  await options.click('#sync');
  assert(await options.isVisible('#local'));
  assert.equal(await options.evaluate(() => document.getAnimations().length), 0);
  await options.emulateMedia({ reducedMotion: 'no-preference' });
  await options.waitForFunction(() => document.getAnimations().length === 0);
  console.log('PASS rapid disclosure and sync reversals, live reduced-motion preference');
}

const savedSettings = options => options.waitForSelector('#saved[data-state=saved]');

async function testTimerShortcut(context, options) {
  const timer = options.getByRole('button', { name: 'Edit daily limit' });
  const focused = selector => options.waitForSelector(selector + ':focus');
  await options.click('#budget');
  await focused('#minutes');
  await options.keyboard.type('60');
  assert.equal(await options.inputValue('#minutes'), '60', 'Existing minutes should be selected');
  await options.keyboard.press('Enter');
  await savedSettings(options);
  for (const [language, route, action, status] of [
    ['ru', 'Устройства', 'Подключить браузер', 'Подключено'], ['es', 'Dispositivos', 'Vincular navegador', 'Conectado'],
    ['de', 'Geräte', 'Browser verbinden', 'Verbunden'], ['en', 'Devices', 'Link this browser', 'Linked'],
  ]) {
    await options.selectOption('#language', language);
    await options.waitForSelector('html[lang="' + language + '"]');
    const steps = options.locator('#local #pairGuide li');
    assert.equal(await steps.count(), 3);
    assert((await steps.nth(1).innerText()).includes(route));
    assert((await steps.nth(1).innerText()).includes(action));
    assert((await steps.nth(2).innerText()).includes(status));
    assert(await options.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await options.click('#sync');
  await options.waitForSelector('#connection #pairGuide');
  await timer.press('Enter');
  await focused('#minutes');
  assert(await options.isVisible('#local #pairGuide'));
  await options.click('#always');
  await options.waitForSelector('#timer[data-state=infinite]');
  await timer.press('Space');
  await focused('#timed');
  assert.equal(await options.getAttribute('#always', 'aria-pressed'), 'true');
  await options.click('#timed');
  await options.waitForSelector('#timer[data-state=active]');
  await options.click('#presets button[value="5"]');
  await options.waitForSelector('#timer[data-state=paused]');
  const session = await context.newCDPSession(options);
  try {
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await timer.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await timer.boundingBox();
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart',
      touchPoints: [{ x: x + width / 2, y: y + height / 2 }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await focused('#minutes');
    assert.equal(await options.getAttribute('#timer', 'data-state'), 'paused');
  } finally {
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await session.detach();
  }
  await options.click('#resume');
  await options.waitForSelector('#timer[data-state=active]');
  console.log('PASS timer shortcut with mouse, keyboard and touch, break and permanent mode, four-language linking guide');
}

async function testAutosave(options) {
  assert.equal(await options.locator('#save').count(), 0);
  await options.evaluate(() => {
    window.recordedLimits = [];
    chrome.storage.onChanged.addListener(changes => {
      if (changes.profileBudget) recordedLimits.push(changes.profileBudget.newValue.limit);
    });
  });
  for (const value of ['1', '14', '1440']) await options.fill('#minutes', value);
  await savedSettings(options);
  assert.deepEqual(await options.evaluate(() => recordedLimits), [86400]);
  for (const value of ['0', '1441', '1.5', '']) {
    await options.fill('#minutes', value);
    assert(await options.isVisible('#minutesError'));
  }
  await options.waitForTimeout(500);
  assert.deepEqual(await options.evaluate(() => recordedLimits), [86400]);
  await options.fill('#minutes', '60');
  await options.press('#minutes', 'Enter');
  await savedSettings(options);
  assert(!await options.isVisible('#minutesError'));
  assert.deepEqual(await options.evaluate(() => recordedLimits), [86400, 3600]);
  // Fail one options-page write in this isolated profile, then retry normally.
  await options.evaluate(() => {
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = message => {
      if (message.action !== 'save') return send(message);
      chrome.runtime.sendMessage = send;
      return Promise.resolve({ ok: false, error: 'network' });
    };
  });
  await options.click('#always');
  await options.waitForSelector('#retrySave');
  assert.equal(await options.getAttribute('#timer', 'data-state'), 'active');
  await options.click('#retrySave');
  await options.waitForSelector('#timer[data-state=infinite]');
  assert(!await options.isVisible('#saveError'));
  await options.click('#timed');
  await options.waitForSelector('#timer[data-state=active]');
  console.log('PASS immediate autosave, numeric debounce and validation, failed save and retry');
}

async function testStandalone(context, options) {
  const state = () => options.evaluate(async () =>
    (await chrome.runtime.sendMessage({ type: 'profile', action: 'read' })).state);
  await options.getByText('This browser', { exact: true }).waitFor();
  await options.getByText('1:00:00', { exact: true }).waitFor();
  await options.setViewportSize({ width: 1240, height: 840 });
  assert.equal(await options.getAttribute('#timer', 'data-state'), 'active');
  assert(await options.evaluate(() => document.documentElement.scrollHeight <= innerHeight));
  await options.setViewportSize({ width: 320, height: 720 });
  await testOptionsMotion(options);
  await testTimerShortcut(context, options);
  await testAutosave(options);
  assert(!await options.isVisible('#youtube'));
  assert.equal(await options.locator('#activeSites [data-site]:visible').count(), 3);
  await options.focus('#siteRules summary');
  await options.keyboard.press('Enter');
  await options.waitForSelector('#youtube');
  for (const site of ['youtube', 'instagram', 'tiktok']) await options.selectOption('#' + site, 'off');
  await options.click('#siteRules summary');
  await options.waitForSelector('#noSites');
  assert.equal(await options.locator('#activeSites [data-site]:visible').count(), 0);
  await options.click('#siteRules summary');
  await options.selectOption('#shorts', 'always');
  await options.selectOption('#instagram', 'all');
  await options.selectOption('#reels', 'always');
  for (const language of ['ru', 'de', 'es', 'en']) {
    await options.selectOption('#language', language);
    await options.waitForSelector('html[lang="' + language + '"]');
    assert(await options.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    for (const [site, section] of [['youtube', 'Shorts'], ['instagram', 'Reels']]) {
      const copy = await options.innerText('#' + site + 'Hint');
      assert(copy.includes(section) && !copy.includes('{section}'));
    }
    if (language === 'ru') {
      assert.equal(await options.innerText('#youtube option:checked'), 'Без лимита');
      assert.equal(await options.innerText('#shorts option:checked'), 'Блокировать');
      assert.equal(await options.innerText('#instagram option:checked'), 'По таймеру');
      assert.equal(await options.innerText('#reels option:checked'), 'Блокировать');
    }
  }
  await options.setViewportSize({ width: 820, height: 610 });
  await options.fill('#minutes', '2');
  await options.selectOption('#shorts', 'all');
  await options.selectOption('#instagram', 'off');
  await options.selectOption('#reels', 'all');
  await options.selectOption('#tiktok', 'off');
  await savedSettings(options);
  await options.reload();
  await options.getByText('02:00', { exact: true }).waitFor();
  assert.deepEqual(await options.locator('#activeSites [data-site]:visible').evaluateAll(nodes =>
    nodes.map(node => node.dataset.site)), ['youtube', 'instagram']);
  await options.click('#siteRules summary');
  assert.equal(await options.inputValue('#youtube'), 'off');
  assert.equal(await options.inputValue('#shorts'), 'all');
  assert.equal(await options.inputValue('#instagram'), 'off');
  assert.equal(await options.inputValue('#reels'), 'all');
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
  await options.locator('#youtubeHint').filter({ hasText: 'Time is up. Only Shorts are blocked.' }).waitFor();
  for (const minutes of [5, 15, 30, -1]) {
    await options.click('#presets button[value="' + minutes + '"]');
    await notice.waitFor({ state: 'detached' });
    await options.locator('#youtubeHint').filter({ hasText: 'during this break' }).waitFor();
    const paused = await state();
    assert(!paused.blocked);
    if (minutes === -1) {
      assert.equal(paused.paused_until, null);
      assert.equal(paused.paused_indefinitely, true);
      assert.equal(await options.innerText('#metric'), 'Paused');
      assert.equal(await options.innerText('#budget'), '∞');
      assert.equal(await options.innerText('#used'), 'Until you resume');
    } else assert(paused.paused_until - paused.now >= minutes * 60 - 1);
    await options.click('#resume');
    await page.bringToFront();
    await notice.waitFor();
    assert((await state()).blocked);
    await options.bringToFront();
  }
  await options.fill('#minutes', '2');
  await options.click('#always');
  assert.equal(await options.innerText('#youtubeHint'), '∞ mode is on. Only Shorts are blocked.');
  await savedSettings(options);
  await options.locator('#budget').filter({ hasText: '∞' }).waitFor();
  // Increasing the limit can release a paused, unfocused player before the
  // next setting is applied. Focus it to force a fresh policy check.
  await page.bringToFront();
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
  await options.click('#timed');
  assert.equal(await options.locator('.services input[type=checkbox]').count(), 0);
  for (const [site, section] of [['youtube', 'shorts'], ['instagram', 'reels']]) {
    for (const id of [site, section]) {
      assert.deepEqual(await options.locator('#' + id + ' option').evaluateAll(nodes =>
        nodes.map(node => node.value)), ['off', 'all', 'always']);
    }
    const hints = new Set();
    for (const [whole, part] of [['off', 'off'], ['off', 'all'], ['off', 'always'], ['always'], ['all', 'all'], ['all', 'always']]) {
      await options.selectOption('#' + site, whole);
      if (part) await options.selectOption('#' + section, part);
      hints.add(await options.innerText('#' + site + 'Hint'));
    }
    assert.equal(hints.size, 6, 'Each combination should explain its own effect');
    await options.selectOption('#' + site, 'off');
    await options.selectOption('#' + section, 'off');
    await options.selectOption('#' + site, 'all');
    assert.equal(await options.inputValue('#' + section), 'all');
    assert(await options.isDisabled('#' + section + ' option[value=off]'));
    await options.selectOption('#' + site, 'always');
    assert.equal(await options.inputValue('#' + section), 'always');
    assert(await options.isDisabled('#' + section));
    await options.selectOption('#' + site, 'off');
    assert.equal(await options.inputValue('#' + section), 'off');
    await options.selectOption('#' + section, 'always');
    await options.selectOption('#' + site, 'always');
  }
  await savedSettings(options);
  await options.reload();
  await options.getByText('01:57', { exact: true }).waitFor();
  await options.click('#siteRules summary');
  const locked = await options.evaluate(() => chrome.storage.local.get('profileBudget'));
  assert.deepEqual(locked.profileBudget.rules, {
    youtube: 'always', instagram: 'always', tiktok: 'off', always: false, block_shorts: true, block_reels: true,
  });
  await options.selectOption('#youtube', 'all');
  await options.selectOption('#instagram', 'all');
  await options.click('#always');
  assert((await options.innerText('#instagramHint')).includes('except Reels'));
  await options.click('#timed');
  await savedSettings(options);
  await options.reload();
  await options.getByText('01:57', { exact: true }).waitFor();
  await options.click('#siteRules summary');
  assert.equal(await options.inputValue('#youtube'), 'all');
  assert.equal(await options.inputValue('#shorts'), 'always');
  assert.equal(await options.inputValue('#instagram'), 'all');
  assert.equal(await options.inputValue('#reels'), 'always');
  const combined = await options.evaluate(() => chrome.storage.local.get('profileBudget'));
  assert.deepEqual(combined.profileBudget.rules, {
    youtube: 'all', instagram: 'all', tiktok: 'off', always: false, block_shorts: true, block_reels: true,
  });
  await options.selectOption('#youtube', 'off');
  await options.selectOption('#instagram', 'off');
  await options.selectOption('#tiktok', 'always');
  await savedSettings(options);
  await options.reload();
  await options.locator('#budget').filter({ hasText: '01:57' }).waitFor();
  await options.click('#siteRules summary');
  assert.equal(await options.inputValue('#youtube'), 'off');
  assert.equal(await options.inputValue('#shorts'), 'always');
  assert.equal(await options.inputValue('#instagram'), 'off');
  assert.equal(await options.inputValue('#reels'), 'always');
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
  await options.click('#indefinite');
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
  await options.selectOption('#shorts', 'all');
  await options.selectOption('#reels', 'all');
  await options.selectOption('#tiktok', 'off');
  await options.click('#always');
  await savedSettings(options);
  assert.deepEqual(calls, [], 'Standalone blocks must not contact a host');
  console.log('PASS local independent section and site locks stay active during breaks without spending time');
}

async function testLocalTimers(context, options) {
  const command = message => options.evaluate(async message =>
    (await chrome.runtime.sendMessage({ type: 'profile', ...message })).state, message);
  const initial = await command({ action: 'read' });
  await options.selectOption('#youtubeTime', 'custom');
  await savedSettings(options);
  const before = await command({ action: 'read' });
  await options.fill('#youtubeMinutes', '0');
  await options.waitForSelector('#youtubeMinutesError');
  assert(await options.isVisible('#youtubeMinutes'));
  assert(!await options.evaluate(() => document.querySelector('#youtubeMinutes').validity.valid));
  await options.waitForTimeout(500);
  assert.deepEqual((await command({ action: 'read' })).rules, before.rules);
  await options.fill('#youtubeMinutes', '7');
  await savedSettings(options);
  await options.locator('#youtubeBalance').filter({ hasText: '07:00 / 7 min' }).waitFor();
  await options.reload();
  await options.waitForSelector('#youtubeBalance');
  await options.click('#siteRules summary');
  assert.equal(await options.inputValue('#youtubeTime'), 'custom');
  assert.equal(await options.inputValue('#youtubeMinutes'), '7');
  assert.equal(await options.inputValue('#instagramTime'), 'shared');
  assert(!await options.isVisible('#tiktokTime'));
  assert(!(await options.innerText('#youtubeHint')).includes('∞'));
  const state = await command({ action: 'read' });
  assert.deepEqual(state.rules.app_limits, { youtube: 420 });
  // Use three seconds to exercise expiry without waiting a whole minute.
  await command({ action: 'save', limit_seconds: state.limit_seconds,
    rules: { ...state.rules, app_limits: { youtube: 3 } } });
  const player = await servicePage(context, 'https://www.youtube.com/shorts/custom');
  await player.evaluate(() => v.play());
  const screen = player.locator('dialog[data-reason="limit"]:modal');
  await screen.waitFor();
  assert(!(await screen.getAttribute('aria-label')).includes('∞'));
  const exhausted = await command({ action: 'read' });
  assert.equal(exhausted.used_seconds, initial.used_seconds);
  assert(exhausted.blocked && exhausted.app_timers.youtube.blocked);
  assert.equal(exhausted.app_timers.youtube.used_seconds, 3);
  await options.bringToFront();
  await options.click('#presets button[value="5"]');
  await screen.waitFor({ state: 'detached' });
  await options.click('#resume');
  await player.bringToFront();
  await screen.waitFor();
  await player.close();
  await command({ action: 'save', limit_seconds: initial.limit_seconds, rules: initial.rules });
  assert.deepEqual(calls, []);
  console.log('PASS custom site timer, input validation, standalone expiry, global ∞ and shared break');
}

async function testShortsLayout(context, options) {
  const command = data => options.evaluate(async data => {
    const result = await chrome.runtime.sendMessage({ type: 'profile', ...data });
    if (!result.ok) throw new Error(result.error);
    return result.state;
  }, data);
  const initial = await command({ action: 'read' });
  const save = (limit_seconds, changes) => command({
    action: 'save', limit_seconds, rules: { ...initial.rules, ...changes },
  });
  // The earlier stopwatch test spent exactly three seconds in this profile.
  await save(3, { always: false, youtube: 'shorts' });
  const page = await servicePage(context, 'https://www.youtube.com/results?search_query=fixture');
  await page.evaluate(() => {
    document.body.innerHTML = `
      <style>
        main{display:flex;flex-direction:column;gap:0}
        .item{display:block;padding:4px} a{display:inline-block} video{width:128px}
      </style>
      <main>
        <ytd-video-renderer id="before" class="item"><a id="thumbnail" href="/watch?v=one">Video one</a></ytd-video-renderer>
        <ytd-item-section-renderer><div>
          <grid-shelf-view-model id="grid" class="item">
            <yt-section-header-view-model><h2>Shorts</h2></yt-section-header-view-model>
            <div><div><div><ytm-shorts-lockup-view-model-v2><ytm-shorts-lockup-view-model>
              <a href="/shorts/one">Thumb</a><h3><a href="/shorts/one">Title</a></h3>
            </ytm-shorts-lockup-view-model></ytm-shorts-lockup-view-model-v2></div></div></div>
            <div class="ytGridShelfViewModelGridShelfBottomButtonContainer">More</div>
          </grid-shelf-view-model>
        </div></ytd-item-section-renderer>
        <ytd-video-renderer id="after" class="item"><a id="video-title" href="/watch?v=two">Video two</a></ytd-video-renderer>
        <ytd-rich-section-renderer id="home" class="item"><ytd-rich-shelf-renderer is-shorts>
          <h2>Shorts</h2><ytd-rich-item-renderer><a id="thumbnail" href="/shorts/home">Short</a></ytd-rich-item-renderer>
        </ytd-rich-shelf-renderer></ytd-rich-section-renderer>
        <ytd-reel-shelf-renderer id="reels" class="item">Shorts shelf</ytd-reel-shelf-renderer>
        <ytd-guide-entry-renderer id="nav" class="item"><a href="/shorts">Shorts</a></ytd-guide-entry-renderer>
        <ytd-mini-guide-entry-renderer id="mini" class="item"><a href="/shorts/">Shorts</a></ytd-mini-guide-entry-renderer>
        <yt-tab-group-shape>
          <yt-tab-shape id="tab" role="tab"><div>Shorts</div></yt-tab-shape>
          <yt-tab-shape id="videos" role="tab"><div>Videos</div></yt-tab-shape>
          <tp-yt-paper-tab id="linked" role="tab"><a href="/@user/shorts">Clips</a></tp-yt-paper-tab>
        </yt-tab-group-shape>
        <ytd-video-renderer id="search" class="item"><a id="video-title" href="/shorts/search?feature=share">Search</a></ytd-video-renderer>
        <ytd-compact-video-renderer id="related" class="item"><a id="thumbnail" href="https://www.youtube.com/shorts/related">Related</a></ytd-compact-video-renderer>
        <grid-shelf-view-model id="mixed" class="item">
          <h2>Recommended</h2>
          <yt-lockup-view-model id="new"><a class="yt-lockup-view-model__content-image" href="/shorts/new">New</a></yt-lockup-view-model>
          <yt-lockup-view-model id="ordinary"><a class="yt-lockup-view-model__content-image" href="/watch?v=three">Regular</a></yt-lockup-view-model>
        </grid-shelf-view-model>
        <ytd-rich-item-renderer id="long" class="item">
          <a id="thumbnail" href="/watch?v=long">Long</a><div id="description"><a href="/shorts/unrelated">See this</a></div>
        </ytd-rich-item-renderer>
        <ytd-channel-renderer id="author"><a href="/@user/shorts">Shorts</a></ytd-channel-renderer>
        <ytd-playlist-renderer id="playlist"><a id="thumbnail" href="/shorts/entry?list=123">Playlist</a></ytd-playlist-renderer>
        <div id="comments"><a href="/shorts/comment">Shorts in a comment</a></div>
        <ytd-guide-entry-renderer id="subscription"><a href="/@Shorts">Shorts</a></ytd-guide-entry-renderer>
        <ytd-video-renderer id="outside"><a id="thumbnail" href="https://example.test/shorts/external">External</a></ytd-video-renderer>
      </main>`;
    document.querySelector('#ordinary').append(v);
  });
  const clips = ['grid', 'home', 'reels', 'nav', 'mini', 'tab', 'linked', 'search', 'related', 'new'];
  const regular = ['before', 'after', 'long', 'author', 'playlist', 'comments', 'description',
    'mixed', 'ordinary', 'videos', 'subscription', 'outside'];
  const visible = (ids, expected) => until(() => page.evaluate(({ ids, expected }) => ids.every(id => {
    const node = document.getElementById(id);
    return node && (node.getClientRects().length > 0) === expected;
  }), { ids, expected }), 'Expected visible=' + expected + ' for ' + ids);
  await visible(clips, false);
  await visible(regular, true);
  assert(await page.evaluate(() => document.getElementById('before').getBoundingClientRect().bottom ===
    document.getElementById('after').getBoundingClientRect().top), 'A collapsed shelf left a gap');
  await page.evaluate(() => {
    document.querySelector('#tab div').firstChild.data = 'Community';
    const item = document.createElement('a');
    item.id = 'extra';
    item.href = '/watch?v=ordinary';
    item.textContent = 'New renderer';
    document.querySelector('#grid').append(item);
  });
  await visible(['extra', 'grid', 'tab'], true);
  await page.evaluate(() => {
    document.querySelector('#extra').remove();
    document.querySelector('#tab div').firstChild.data = 'Shorts';
  });
  await visible(['grid', 'tab'], false);
  await page.evaluate(() => v.play());
  await page.evaluate(() => {
    history.pushState({}, '', '/watch?v=three');
    const tile = document.createElement('ytd-rich-item-renderer');
    tile.id = 'late';
    tile.style.display = 'flex';
    tile.innerHTML = '<a id="thumbnail" href="/shorts/later">Lazy tile</a>';
    document.querySelector('main').append(tile);
  });
  await visible(['late'], false);
  await page.evaluate(() => document.querySelector('#late a').href = '/watch?v=reused');
  await visible(['late'], true);
  assert.equal(await page.locator('#late').evaluate(node => getComputedStyle(node).display), 'flex');
  await page.evaluate(() => document.querySelector('#late a').href = '/shorts/again');
  await visible(['late'], false);
  assert(!await page.evaluate(() => v.paused), 'Ordinary mixed-shelf video was affected');
  await command({ action: 'pause', minutes: 5 });
  await visible([...clips, 'late'], true);
  await save(120, { always: false, youtube: 'off', block_shorts: true });
  await visible([...clips, 'late'], false);
  await visible(regular, true);
  await command({ action: 'pause', minutes: 0 });
  await page.evaluate(() => history.pushState({}, '', '/shorts/direct'));
  await page.waitForSelector('dialog:modal[data-scope="shorts"][data-reason="fixed"]');
  assert(await page.evaluate(() => v.paused));
  await page.evaluate(() => history.back());
  await page.waitForSelector('dialog', { state: 'detached' });
  await visible(clips, false);
  await save(120, { always: false, youtube: 'off', block_shorts: false });
  await visible([...clips, 'late', ...regular], true);
  assert.equal(await page.locator('[data-grass-hidden-short]').count(), 0);
  await page.close();
  await save(initial.limit_seconds, initial.rules);
  assert.equal((await command({ action: 'read' })).used_seconds, initial.used_seconds);
  console.log('PASS Shorts shelves collapse, mixed results, navigation, channel tabs, recycling, timer, direct links and restoration');
}

async function testReelLayout(context, options) {
  const command = data => options.evaluate(async data => {
    const result = await chrome.runtime.sendMessage({ type: 'profile', ...data });
    if (!result.ok) throw new Error(result.error);
    return result.state;
  }, data);
  const initial = await command({ action: 'read' });
  const save = changes => command({ action: 'save', limit_seconds: initial.limit_seconds,
    rules: { ...initial.rules, ...changes } });
  const page = await servicePage(context, 'https://www.instagram.com/explore/');
  await page.evaluate(() => {
    document.body.innerHTML = `
      <style>main {display:flex;flex-direction:column} img, video{display:block;width:94px;height:60px}</style>
      <nav id="nav"><a href="/reels/">Reels</a></nav>
      <main>
        <article id="ordinary">
          <a href="/p/ordinary/"><time>Now</time></a>
          <a id="caption" href="/reel/unrelated/">Caption link</a>
        </article>
        <article id="static"><a href="/creator/reel/example/"><img></a></article>
        <div id="next" role="article"><a href="/p/next"><img></a></div>
        <article id="marked" data-product-type="clips"><img></article>
        <article id="profile">
          <div role="gridcell" id="profile-clip"><a href="/creator/reel/card"><img></a><span>123</span></div>
          <div role="gridcell" id="profile-photo"><a href="/p/photo"><img></a><span>456</span></div>
        </article>
        <div id="mixed" role="grid">
          <div id="cell" role="gridcell"><div><a href="/reel/short/"><img></a></div></div>
          <div id="photo" role="gridcell"><a href="/p/post/"><img></a></div>
          <div id="other" role="gridcell"><a href="https://example.test/reel/other"><img></a></div>
          <div id="inline"><a href="/reels/video/"><video muted playsinline></video></a></div>
        </div>
        <article id="comments-post"><a href="/reel/comments/"><time>Today</time></a>
          <video muted playsinline></video><button aria-label="Comment">Reply</button>
        </article>
        <aside id="suggestions"><a id="text" href="/reel/just-text/">A text link</a></aside>
      </main>`;
    document.querySelector('#ordinary').append(v);
    for (const media of document.querySelectorAll('video')) media.srcObject = v.srcObject;
  });
  const visible = (ids, expected) => until(() => page.evaluate(({ ids, expected }) => ids.every(id => {
    const node = document.getElementById(id);
    return node && (node.getClientRects().length > 0) === expected;
  }), { ids, expected }), 'Expected visible=' + expected + ' for ' + ids);
  const reels = ['cell', 'static', 'marked', 'inline', 'profile-clip'];
  const ordinary = ['ordinary', 'caption', 'next', 'mixed', 'photo', 'other', 'comments-post',
    'text', 'nav', 'profile', 'profile-photo'];
  await visible(reels, false);
  await visible(ordinary, true);
  assert(await page.evaluate(() => document.getElementById('ordinary').getBoundingClientRect().bottom ===
    document.getElementById('next').getBoundingClientRect().top), 'Hidden Reel left a gap');
  await page.waitForSelector('#comments-post [data-grass-reel]');
  await page.evaluate(() => Promise.all([...document.querySelectorAll('video')].map(v => v.play().catch(() => {}))));
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('video')].map(v => v.paused)),
    [false, true, true]);
  await page.evaluate(() => {
    const tile = document.createElement('a');
    tile.id = 'late';
    tile.href = '/reel/lazy/';
    document.querySelector('#suggestions').append(tile);
    tile.append(new Image());
  });
  await visible(['late'], false);
  await page.evaluate(() => document.querySelector('#late').href = '/p/ordinary/');
  await visible(['late'], true);
  await page.evaluate(() => document.querySelector('#late').href = '/reels/another/');
  await visible(['late'], false);
  await command({ action: 'pause', minutes: 5 });
  await visible([...reels, 'late'], true);
  await save({ instagram: 'off', block_reels: true, always: false });
  await visible([...reels, 'late'], false);
  await options.bringToFront();
  await page.evaluate(() => document.querySelector('#inline video').play().catch(() => {}));
  await until(() => page.evaluate(() => document.querySelector('#inline video').paused),
    'Hidden background video started');
  assert(!await page.evaluate(() => v.paused));
  await page.bringToFront();
  await page.evaluate(() => history.pushState({}, '', '/direct/inbox/'));
  await visible([...reels, 'late'], true);
  await page.evaluate(() => history.pushState({}, '', '/'));
  await visible(reels, false);
  await save({ instagram: 'off', block_reels: false, always: false });
  await visible([...reels, 'late', ...ordinary], true);
  assert.equal(await page.locator('[data-grass-hidden-reel], [data-grass-reel]').count(), 0);
  await page.close();
  await command({ action: 'pause', minutes: 0 });
  await save(initial.rules);
  console.log('PASS Reel thumbnails, mixed feeds, comments, background autoplay, lazy loading, recycling and restoration');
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

async function testRules(context, dashboard) {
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
  const pageCount = context.pages().length;
  const previous = windowCalls.length;
  await page.keyboard.press('Enter');
  await until(() => windowCalls.length > previous, 'Missing native app request');
  assert.deepEqual(windowCalls.at(-1), { method: 'POST', body: { limits: false }, browser: undefined });
  blocked = false;
  await expectClear();
  assert.equal(context.pages().length, pageCount, 'Opening the desktop app must not open a tab');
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
  await page.waitForSelector('article[data-grass-hidden-reel]', { state: 'attached' });
  assert(!await page.isVisible('article'));
  await attempt();
  await page.evaluate(() => document.querySelector('#link').href = '/p/ordinary/');
  await page.waitForSelector('article');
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
  await page.waitForSelector('ytd-rich-item-renderer[data-grass-hidden-short]', { state: 'attached' });
  assert(!await page.isVisible('ytd-rich-item-renderer'));
  await active(false);
  await attempt();
  await page.evaluate(() => document.querySelector('#thumbnail').href = '/watch?v=regular');
  await page.waitForSelector('ytd-rich-item-renderer');
  await active(true);
  await page.evaluate(() => v.play());
  await page.evaluate(() => document.querySelector('#thumbnail').href = '/shorts/another');
  await page.waitForSelector('ytd-rich-item-renderer[data-grass-hidden-short]', { state: 'attached' });
  await active(false);
  assert(await page.evaluate(() => v.paused));
  rules.block_shorts = false;
  await page.waitForSelector('ytd-rich-item-renderer');
  await active(true);
  rules.youtube = 'always';
  await screen('all');
  await active(false);
  await page.close();
  console.log('PASS dynamic feed covers, ordinary cards, no charge for blocked-only feeds and live policy updates');
}

async function testLinkedTimers(context, dashboard, worker) {
  pausedUntil = null;
  blocked = false;
  rules = { youtube: 'all', instagram: 'all', tiktok: 'all', app_limits: { youtube: 600 } };
  app_timers = { youtube: { used_seconds: 120, remaining_seconds: 480, limit_seconds: 600, blocked: false } };
  assert.deepEqual(await bridge(dashboard, 'tempo:link', { token: 'test-key' }), { type: 'tempo:linked', ok: true });
  const options = await context.newPage();
  await options.goto(new URL('/options.html', worker.url()).href);
  await options.locator('#youtubeBalance').filter({ hasText: '08:00 / 10 min' }).waitFor();
  const player = await servicePage(context, 'https://www.youtube.com/watch?v=fixture');
  await player.evaluate(() => v.play());
  const active = shared => until(() => events.at(-1)?.active === shared &&
    events.at(-1)?.active_apps?.join() === 'youtube', 'Wrong mix of shared and independent activity');
  await active(false);
  const shared = await servicePage(context, 'https://www.instagram.com/');
  await active(true);
  rules.always = true;
  await shared.waitForSelector('dialog:modal[data-reason="limit"]');
  await active(false);
  assert(!await player.evaluate(() => v.paused));
  assert(!await player.isVisible('dialog'));
  rules.always = false;
  app_timers.youtube = { used_seconds: 600, remaining_seconds: 0, limit_seconds: 600, blocked: true };
  await player.waitForSelector('dialog:modal[data-reason="limit"]');
  assert(await player.evaluate(() => v.paused));
  await shared.waitForSelector('dialog', { state: 'detached' });
  await until(() => events.at(-1)?.active && !events.at(-1).active_apps, 'Shared activity did not resume');
  await shared.close();
  await player.close();
  await options.close();
  console.log('PASS linked custom balance, active_apps, simultaneous background and shared billing, independent blocks');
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
    await testLocalTimers(context, options);
    await testShortsLayout(context, options);
    await testReelLayout(context, options);
    await testReelDesign(context, options);
    assert.equal(await options.title(), 'Touch Grass!');
    assert.equal(await options.locator('h1').innerText(), 'Touch Grass!');
    assert.equal(await options.evaluate(() => getComputedStyle(document.documentElement).backgroundImage), 'none');
    await options.click('#sync');
    assert.equal(await options.innerText('#open span'), 'Link this browser');
    assert.equal(await options.locator('#pairURL').evaluate(a => a.href), origin + '/');
    await options.fill('#token', 'wrong-key');
    await options.click('form button');
    await options.locator('output').filter({ hasText: 'Check the connection key' }).waitFor();
    const [dashboard] = await Promise.all([context.waitForEvent('page'), options.click('#open')]);
    await dashboard.waitForURL(origin + '/');
    assert.deepEqual(await bridge(dashboard, 'tempo:ping'), { type: 'tempo:status', linked: false });
    const beforeLink = calls.length;
    const result = await bridge(dashboard, 'tempo:link', { token: 'test-key', language: 'en' });
    assert.deepEqual(result, { ok: true, type: 'tempo:linked' });
    assert.deepEqual(calls[beforeLink], { path: '/api/state', browser: 'chrome' });
    assert.deepEqual(await bridge(dashboard, 'tempo:ping'), { type: 'tempo:status', linked: true });
    await options.getByText('Linked', { exact: true }).waitFor();
    await options.bringToFront();
    await options.getByText('42:00', { exact: true }).waitFor();
    assert(!await options.isVisible('#pairGuide'));
    const pageCount = context.pages().length;
    for (windowStatus of [200, 503, 404, 200]) {
      const previous = windowCalls.length;
      await options.click('#editLimit');
      await options.waitForSelector('#editLimit:not([aria-busy])');
      assert.deepEqual(windowCalls.slice(previous), [{ method: 'POST', body: { limits: true }, browser: undefined }]);
      assert.equal(await options.isVisible('#windowIssue'), windowStatus !== 200);
      assert.equal(context.pages().length, pageCount, 'The timer must never open the web panel automatically');
    }
    console.log('PASS linked timer requests the native limit editor without opening any tabs');
    assert.equal(await options.innerText('#open span'), 'Edit limit in browser');
    const [limits] = await Promise.all([context.waitForEvent('page'), options.click('#open')]);
    await limits.waitForURL(origin + '/#limits');
    await limits.close();
    await options.bringToFront();
    assert(!await options.isVisible('#local'));
    console.log('PASS manual web editor remains available for headless and older hosts');
    if (process.env.TEMPO_TEST_SHOTS)
      await options.screenshot({ path: resolve(process.env.TEMPO_TEST_SHOTS, 'options.png') });
    console.log('PASS invalid key rejected and local dashboard linked');
    assert(!await options.isVisible('#indefinite'), 'Older hosts must not show the indefinite pause');
    for (const minutes of [5, 15, 30]) {
      await options.click('#presets button[value="' + minutes + '"]');
      await options.getByText('Break remaining', { exact: true }).waitFor();
      assert.equal(pausedUntil, 100 + 60 * minutes);
      await options.click('#resume');
      await options.getByText('42:00', { exact: true }).waitFor();
      assert.equal(pausedUntil, null);
    }
    pausedIndefinitely = false;
    await options.setViewportSize({ width: 320, height: 720 });
    await options.waitForSelector('#indefinite');
    assert.equal(await options.getAttribute('#indefinite', 'title'), 'Pause until you resume the limit');
    await options.click('#indefinite');
    await options.waitForSelector('#resume');
    assert.equal(pausedIndefinitely, true);
    assert.equal(pausedUntil, null);
    assert.equal(await options.innerText('#budget'), '∞');
    assert.equal(await options.innerText('#metric'), 'Paused');
    await options.click('#resume');
    await options.getByText('42:00', { exact: true }).waitFor();
    assert.equal(pausedIndefinitely, false);
    console.log('PASS manual pause, resume and compatibility with older hosts');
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
    assert.equal(await options.inputValue('#youtube'), 'off');
    assert.equal(await options.inputValue('#shorts'), 'all');
    const localState = await options.evaluate(() => chrome.storage.local.get('profileBudget'));
    assert.equal(localState.profileBudget.used, 3000);
    await options.click('#sync');
    await options.fill('#token', 'test-key');
    await options.click('form button');
    await options.getByText('Linked', { exact: true }).waitFor();
    console.log('PASS disconnect and manual reconnect');
    await player.close();
    await options.close();
    await testRules(context, dashboard);
    await testFeed(context, dashboard, worker);
    await testCombined(context, dashboard);
    await testLinkedTimers(context, dashboard, worker);
  } finally {
    await context.close();
    await bundle.dispose();
  }
}
run().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => server.close());
