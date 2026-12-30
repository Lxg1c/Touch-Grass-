import { isDashboard, parseOrigin, permission, request, webRules } from './connection.mjs';
import { Tracker } from './tracker.mjs';

const local = chrome.storage.local;
const settings = chrome.runtime.getURL('options.html');
const browser = /Edg\//.test(navigator.userAgent) ? 'Edge' : 'Chrome';
const system = /Mac/.test(navigator.platform) ? 'macOS' :
  /Win/.test(navigator.platform) ? 'Windows' : 'Linux';

const ready = (async () => {
  await local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  const saved = await local.get(['config', 'deviceId', 'rules']);
  if (!saved.deviceId) {
    saved.deviceId = crypto.randomUUID();
    await local.set({ deviceId: saved.deviceId });
  }
  return saved;
})();

const tracker = new Tracker(async (active, previous) => {
  const saved = await ready;
  const { config, deviceId } = saved;
  if (!config) return { status: 'unlinked' };
  // Idle and exempt pages need rule updates, but must not start a lease.
  const body = active || previous ? { device_id: deviceId, name: browser + ' · ' + system, active } : undefined;
  try {
    const result = await request(config, body);
    if (saved.config === config && JSON.stringify(saved.rules) !== JSON.stringify(result.rules)) {
      saved.rules = result.rules;
      await local.set({ rules: result.rules });
    }
    return result;
  } catch (error) {
    return {
      status: error.message === 'token' ? 'token' : 'network',
      rules: saved.rules || webRules(),
    };
  }
});

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'tempo:player' || !port.sender?.tab ||
      !/^https:\/\/([\w-]+\.)*(youtube(-nocookie)?|instagram|tiktok)\.com\//i.test(port.sender.url)) return;
  port.onDisconnect.addListener(() => tracker.remove(port));
  port.onMessage.addListener(async message => {
    if (typeof message === 'boolean') tracker.set(port, message);
    if (message === 'dashboard') {
      const { config } = await ready;
      if (config && isDashboard(config.origin) && tracker.decision?.status !== 'token')
        chrome.tabs.create({ url: config.origin });
      else chrome.runtime.openOptionsPage();
    }
  });
});

async function configure(input, sender) {
  const fromSettings = sender.url === settings;
  if (!fromSettings && (!isDashboard(sender.origin) || sender.frameId !== 0 ||
      input.origin !== sender.origin || input.type !== 'link')) throw new Error('address');
  const saved = await ready;
  const old = saved.config;
  let config = null;
  let rules = null;
  if (input.type === 'link') {
    const origin = parseOrigin(input.origin);
    if (typeof input.token !== 'string' || !/^[!-~]{1,2048}$/.test(input.token))
      throw new Error('token');
    if (!await chrome.permissions.contains(permission(origin))) throw new Error('permission');
    config = { origin, token: input.token };
    rules = (await request(config)).rules; // Keep working credentials if this fails.
  }
  await local.set({ config, rules });
  saved.config = config;
  saved.rules = rules;
  tracker.check();
  if (old && !isDashboard(old.origin) &&
      (!config || new URL(old.origin).hostname !== new URL(config.origin).hostname)) {
    await chrome.permissions.remove(permission(old.origin));
  }
  return { ok: true };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!['link', 'unlink'].includes(message?.type)) return;
  configure(message, sender).then(respond, error => {
    const errorCode = ['token', 'address', 'permission'].includes(error.message) ?
      error.message : 'network';
    respond({ ok: false, error: errorCode });
  });
  return true;
});

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
chrome.runtime.onInstalled.addListener(async () => {
  // Declarative scripts cover new pages. Also bind to already open players.
  for (const script of chrome.runtime.getManifest().content_scripts) {
    for (const tab of await chrome.tabs.query({ url: script.matches })) {
      if (!script.all_frames && !isDashboard(new URL(tab.url).origin)) continue;
      await chrome.scripting.executeScript({
        target: { tabId: tab.id, allFrames: Boolean(script.all_frames) },
        files: script.js,
      }).catch(() => {}); // Closed or navigating.
    }
  }
});
