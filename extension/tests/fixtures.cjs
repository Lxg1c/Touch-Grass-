const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const origin = 'http://127.0.0.1:38765';
const dir = resolve(__dirname, '..');

const fixture = `<!doctype html>
<style>body{background:#37374b;color:white;font:16px system-ui}video{width:100%}</style>
<button id="browse">Browse</button><video muted playsinline></video>
<script>
  const c = document.createElement('canvas');
  c.width = 480; c.height = 270;
  const ctx = c.getContext('2d');
  setInterval(() => {
    ctx.fillStyle = '#242531';
    ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle = '#9281ff';
    ctx.fillRect(Date.now()/10%420,85,40,40);
  }, 50);
  const v = document.querySelector('video');
  v.srcObject = c.captureStream(10);
  document.querySelector('#browse').onclick = () => document.title = 'browsing';
</script>`;

async function until(predicate, label) {
  const timeout = Date.now() + 6000;
  while (!await predicate()) {
    assert.ok(Date.now() < timeout, label);
    await sleep(50);
  }
}

async function launch() {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium', headless: true, locale: 'en-US', viewport: { width: 820, height: 610 },
    args: ['--disable-extensions-except=' + dir, '--load-extension=' + dir],
  });
  context.setDefaultTimeout(6000);
  context.on('weberror', err => console.error(err.error()));
  await context.route('https://**/*', route => route.fulfill({
    contentType: 'text/html',
    body: route.request().url().startsWith('https://example.test/') ?
      '<iframe src="https://www.youtube-nocookie.com/embed/fixture"></iframe>' : fixture,
  }));
  return context;
}

module.exports = { launch, origin, until };
