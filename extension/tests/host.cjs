// Use a disposable Touch Grass! host. This test consumes time, registers a browser and
// a simulated phone, cancels pauses and restores the default 3600 second limit.
const assert = require('node:assert/strict');
const { launch, origin, until, servicePage } = require('./fixtures.cjs');

async function run() {
  const bootstrap = await fetch(origin + '/api/bootstrap', {
    headers: { 'X-Tempo-Dashboard': '1' },
    redirect: 'error',
  });
  assert.equal(bootstrap.status, 200, 'Run a local test instance of Touch Grass!');
  const { token } = await bootstrap.json();
  assert(token, 'No key returned from the local host');
  async function api(endpoint, body) {
    const response = await fetch(origin + '/api/' + endpoint, {
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      redirect: 'error',
      method: body ? 'POST' : 'GET',
      body: body && JSON.stringify(body),
    });
    assert.equal(response.status, 200, 'Request failed for ' + endpoint);
    return response.json();
  }
  const phone = active => api('pulse', { device_id: 'test-phone', name: 'Test phone', active });
  const pause = minutes => api('pause', { minutes });
  const limit = seconds => api('limit', { limit_seconds: seconds });
  const state = () => api('state');
  const context = await launch();
  let modified = false;
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const dashboard = await context.newPage();
    await dashboard.goto(origin);
    await dashboard.click('#connect');
    await dashboard.click('#browserTab');
    await dashboard.click('#link');
    await dashboard.locator('#toast').filter({ hasText: 'Browser linked' }).waitFor();
    const id = await worker.evaluate(async () => (await chrome.storage.local.get('deviceId')).deviceId);
    const browserPlaying = async () => (await state()).devices.some(d => d.device_id === id && d.active);
    console.log('PASS real dashboard linked the extension');

    const player = await servicePage(context, 'https://www.youtube.com/watch?v=fixture');
    const play = () => player.evaluate(() => v.play());
    const assertBlocked = async () => {
      await player.waitForSelector('[data-reason="limit"]:is(:popover-open, :modal)');
      assert(await player.evaluate(() => v.paused), 'Player continued after limit');
      assert((await state()).blocked);
    };
    const clear = () => player.waitForSelector('[data-reason]', { state: 'detached' });
    const goal = (await state()).used_seconds + 4;
    await limit(goal);
    modified = true;
    await pause(0);
    await play();
    await until(browserPlaying, 'Host did not see active browser');
    await dashboard.bringToFront();
    await assertBlocked();
    assert.equal((await state()).used_seconds, goal);
    assert((await phone(false)).blocked, 'A second client did not see exhaustion');
    console.log('PASS background video exhausted the budget and blocked a second client');

    const paused = await pause(5);
    assert(!paused.blocked && paused.paused_until - paused.now >= 299);
    await clear();
    await play();
    await until(browserPlaying, 'Paused budget still blocked playback');
    assert.equal((await state()).used_seconds, goal);
    await pause(0);
    await assertBlocked();
    console.log('PASS five-minute pause and early cancellation');

    const options = await context.newPage();
    await options.goto(new URL('/options.html', worker.url()).href);
    await options.click('#indefinite');
    await options.waitForSelector('#resume');
    assert.equal((await phone(false)).paused_indefinitely, true);
    await clear();
    await play();
    await until(browserPlaying, 'Manual break still blocked playback');
    assert.equal((await state()).used_seconds, goal);
    await dashboard.bringToFront();
    await dashboard.click('#resume');
    await until(async () => (await state()).blocked, 'Resume did not restore the exhausted limit');
    assert.equal((await phone(false)).paused_indefinitely, false);
    await assertBlocked();
    await options.close();
    console.log('PASS manual pause in the extension and resume from the shared dashboard');

    // Let only the simulated phone run. The browser should fail its next play
    // attempt even though the extension received no page activity in between.
    await limit(goal + 2);
    await clear();
    assert(await player.evaluate(() => v.paused));
    assert(!await browserPlaying());
    await phone(true);
    await until(async () => (await state()).blocked, 'Phone did not exhaust shared limit');
    assert((await phone(false)).blocked);
    await play();
    await assertBlocked();
    console.log('PASS simulated phone usage blocked the next desktop play attempt');

    const original = (await state()).rules;
    try {
      await api('rules', { ...original, app_limits: { youtube: 600, instagram: 300 } });
      await clear();
      await play();
      await until(async () => (await state()).app_timers.youtube.used_seconds >= 1,
        'YouTube did not start its own timer at shared zero');
      const observed = await state();
      assert(observed.blocked && !observed.app_timers.youtube.blocked);
      assert.equal(observed.used_seconds, goal + 2);
      assert.equal(observed.app_timers.instagram.used_seconds, 0);
      await pause(5);
      const frozen = (await state()).app_timers.youtube.remaining_seconds;
      await new Promise(resolve => setTimeout(resolve, 1300));
      assert.equal((await state()).app_timers.youtube.remaining_seconds, frozen);
      console.log('PASS linked custom timer continues at shared zero and freezes during a break');
    } finally {
      await api('rules', { ...original, app_limits: original.app_limits || {} });
    }
  } finally {
    await context.close();
    if (modified) {
      await phone(false);
      await pause(0);
      await limit(3600);
    }
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
