const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { mkdtemp, readdir, readFile, writeFile, unlink, rmdir } = require('node:fs/promises');
const { tmpdir } = require('node:os');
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

// Reserve an ephemeral port for the mock API. Only patch its number in a
// disposable bundle. Never contact an existing Tempo instance during this test.
async function mockBundle(port) {
  const root = await mkdtemp(resolve(tmpdir(), 'tempo-chromium-'));
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !/\.(js|mjs|json|css|html|png)$/.test(entry.name)) continue;
    const data = await readFile(resolve(dir, entry.name));
    const output = resolve(root, entry.name);
    files.push(output);
    await writeFile(output, /\.m?js$/.test(entry.name) ?
      data.toString().replaceAll('38765', String(port)) : data);
  }
  return {
    root,
    async dispose() {
      for (const path of files) await unlink(path);
      await rmdir(root);
    },
  };
}

async function launch(bundle = dir) {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium', headless: true, locale: 'en-US', viewport: { width: 820, height: 610 },
    args: ['--disable-extensions-except=' + bundle, '--load-extension=' + bundle],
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

async function servicePage(context, url) {
  const page = await context.newPage();
  await page.goto(url);
  // Playwright ordinarily makes every tab report focus simultaneously.
  const session = await context.newCDPSession(page);
  await session.send('Emulation.setFocusEmulationEnabled', { enabled: false });
  return page;
}

module.exports = { launch, origin, until, mockBundle, servicePage };
