import { isDashboard, parseOrigin, permission, request, webRules } from './connection.mjs';
import { Tracker } from './tracker.mjs';
import { ProfileBudget } from './budget.mjs';

const local = chrome.storage.local;
const settings = chrome.runtime.getURL('options.html');
const agent = navigator.userAgent;
const browser = /Edg\//.test(agent) ? 'Edge' : navigator.brave ? 'Brave' :
  /OPR\//.test(agent) ? 'Opera' : /Vivaldi\//.test(agent) ? 'Vivaldi' : 'Chrome';
const browserId = browser.toLowerCase();
const system = /Mac/.test(navigator.platform) ? 'macOS' :
  /Win/.test(navigator.platform) ? 'Windows' : 'Linux';

const ready = (async () => {
  await local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  const saved = await local.get(['config', 'deviceId', 'rules', 'blocked', 'language', 'profileBudget']);
  saved.profile = new ProfileBudget(saved.profileBudget);
  saved.persisted = JSON.stringify(saved.profileBudget);
  if (!saved.deviceId) {
    saved.deviceId = crypto.randomUUID();
    await local.set({ deviceId: saved.deviceId });
  }
  return saved;
})();

// Serialize profile updates, handoffs and heartbeats. A stale local write must
// never overwrite a settings change or restart billing after a successful link.
let pending = Promise.resolve();
function ordered(task) {
  const result = pending.then(task);
  pending = result.catch(() => {});
  return result;
}

async function updateProfile(saved, command) {
  const state = saved.profile.apply(command);
  const encoded = JSON.stringify(saved.profile.data);
  if (encoded !== saved.persisted) {
    await local.set({ profileBudget: saved.profile.data });
    saved.persisted = encoded;
  }
  return state;
}

const tracker = new Tracker((active, previous) => ordered(async () => {
  const saved = await ready;
  const { config, deviceId } = saved;
  if (!config) {
    const state = await updateProfile(saved, { action: 'pulse', active });
    return { status: state.blocked ? 'limit' : 'ok', rules: state.rules, language: saved.language };
  }
  // Idle and exempt pages need rule updates, but must not start a lease.
  const body = active || previous ? { device_id: deviceId, name: browser + ' · ' + system, active } : undefined;
  try {
    const result = await request(config, body, browserId);
    const blocked = result.status === 'limit';
    if (saved.config === config &&
        (saved.blocked !== blocked || JSON.stringify(saved.rules) !== JSON.stringify(result.rules))) {
      saved.rules = result.rules;
      saved.blocked = blocked;
      await local.set({ rules: result.rules, blocked });
    }
    return { ...result, language: saved.language };
  } catch (error) {
    return {
      status: error.message === 'token' ? 'token' : 'network',
      rules: saved.rules || webRules(),
      language: saved.language,
    };
  }
}));

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'tempo:player' || !port.sender?.tab ||
      !/^https:\/\/([\w-]+\.)*(youtube(-nocookie)?|instagram|tiktok)\.com\//i.test(port.sender.url)) return;
  // Hold a protected page while the host checks its current budget. A cached
  // block applies immediately, even after the worker slept between visits.
  ready.then(saved => {
    if (!saved.config || !saved.rules || tracker.decision) return;
    try {
      port.postMessage({
        status: saved.blocked ? 'limit' : 'checking',
        rules: saved.rules, language: saved.language,
      });
    } catch { /* frame navigated */ }
  });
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
  const language = ['en', 'ru', 'de', 'es'].includes(input.language) ? input.language : null;
  if (input.type === 'profile') {
    const saved = await ready;
    if (!fromSettings || saved.config || !['read', 'pause', 'save'].includes(input.action))
      throw new Error('invalid');
    const state = await updateProfile(saved, input);
    if (input.action !== 'read') tracker.check();
    return { ok: true, state };
  }
  if (input.type === 'status') {
    if (sender.frameId !== 0 || !isDashboard(sender.origin)) throw new Error('address');
    const { config } = await ready;
    return { linked: Boolean(config?.token && config.origin === sender.origin &&
      tracker.decision?.status !== 'token') };
  }
  if (input.type === 'language') {
    const saved = await ready;
    if (!language || (!fromSettings && (sender.frameId !== 0 || !isDashboard(sender.origin) ||
        saved.config?.origin !== sender.origin))) throw new Error('address');
    if (language !== saved.language) {
      saved.language = language;
      await local.set({ language });
      tracker.check();
    }
    return { ok: true };
  }
  if (!fromSettings && (!isDashboard(sender.origin) || sender.frameId !== 0 ||
      input.origin !== sender.origin || input.type !== 'link')) throw new Error('address');
  const saved = await ready;
  const old = saved.config;
  let config = null;
  let rules = null;
  let blocked = false;
  if (input.type === 'link') {
    const origin = parseOrigin(input.origin);
    if (typeof input.token !== 'string' || !/^[!-~]{1,2048}$/.test(input.token))
      throw new Error('token');
    if (!await chrome.permissions.contains(permission(origin))) throw new Error('permission');
    config = { origin, token: input.token };
    const decision = await request(config, undefined, browserId);
    rules = decision.rules;
    blocked = decision.status === 'limit';
  }
  // Keep the two budgets separate. An explicit disconnect restores the
  // browser's original balance for this day. Never upload local history.
  if (!old) await updateProfile(saved, { action: 'pulse', active: false });
  if (old && tracker.sentActive && (!config || old.origin !== config.origin)) {
    await request(old, { device_id: saved.deviceId, name: browser + ' · ' + system, active: false })
      .catch(() => {}); // The host lease also expires if it is unreachable.
  }
  const changes = { config, rules, blocked };
  if (language) changes.language = language;
  await local.set(changes);
  saved.config = config;
  saved.rules = rules;
  saved.blocked = blocked;
  if (language) saved.language = language;
  tracker.check();
  if (old && !isDashboard(old.origin) &&
      (!config || new URL(old.origin).hostname !== new URL(config.origin).hostname)) {
    await chrome.permissions.remove(permission(old.origin));
  }
  return { ok: true };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!['link', 'unlink', 'language', 'status', 'profile'].includes(message?.type)) return;
  ordered(() => configure(message, sender)).then(respond, error => {
    const errorCode = ['token', 'address', 'permission', 'invalid'].includes(error.message) ?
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
