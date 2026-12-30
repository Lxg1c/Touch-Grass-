// Isolated Chromium profile. All player pages are fixtures served by Playwright.
const { launch, until, mockBundle, servicePage } = require('./fixtures.cjs');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { resolve } = require('node:path');

const events = [];
let blocked = false;
let offline = false;
let rules;
let reads = 0;
const server = createServer(async (req, res) => {
  if (!req.url.startsWith('/api/')) {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end('<title>Tempo test</title>');
  }
  if (req.headers.authorization !== 'Bearer test-key') return res.writeHead(401).end();
  if (offline) return res.writeHead(503).end();
  if (req.url === '/api/pulse') {
    let data = '';
    for await (const chunk of req) data += chunk;
    events.push(JSON.parse(data));
  } else reads++;
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ blocked, rules }));
});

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
  console.log('PASS whole-page block, autoplay, Open Tempo and resume');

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
    await options.getByText('Not linked', { exact: true }).waitFor();
    await options.fill('#token', 'wrong-key');
    await options.click('form button');
    await options.locator('output').filter({ hasText: 'Check the connection key' }).waitFor();
    const dashboard = await context.newPage();
    await dashboard.goto(origin);
    const result = await dashboard.evaluate(() => new Promise(resolve => {
      window.addEventListener('message', e => {
        if (e.data?.type === 'tempo:linked') resolve(e.data);
      });
      window.postMessage({ type: 'tempo:link', origin: location.origin, token: 'test-key' }, location.origin);
      setTimeout(() => resolve('Timed out'), 4000);
    }));
    assert.deepEqual(result, { ok: true, type: 'tempo:linked' });
    await options.getByText('Linked', { exact: true }).waitFor();
    if (process.env.TEMPO_TEST_SHOTS)
      await options.screenshot({ path: resolve(process.env.TEMPO_TEST_SHOTS, 'options.png') });
    console.log('PASS invalid key rejected and local dashboard linked');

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
    await options.getByText('Not linked', { exact: true }).waitFor();
    await options.fill('#token', 'test-key');
    await options.click('form button');
    await options.getByText('Linked', { exact: true }).waitFor();
    console.log('PASS disconnect and manual reconnect');
    await player.close();
    await testRules(context, dashboard, origin);
  } finally {
    await context.close();
    await bundle.dispose();
  }
}
run().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => server.close());
