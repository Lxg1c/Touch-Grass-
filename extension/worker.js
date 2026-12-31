import { activity, browserInfo, decision, forSite, isDashboard, parseOrigin, permission, request, showDesktopWindow, webRules } from './connection.mjs';
import { service, Tracker } from './tracker.mjs';
import { ProfileBudget } from './budget.mjs';

const api = globalThis.browser ?? chrome;
const local = api.storage.local;
const settings = api.runtime.getURL('options.html');
const { id: browserId, label } = browserInfo(navigator);

function openSettings() {
  if (/Android/i.test(navigator.userAgent) || !api.runtime.openOptionsPage)
    return api.tabs.create({ url: settings });
  return api.runtime.openOptionsPage();
}

const ready = (async () => {
  // setAccessLevel is Chromium-specific. Only trusted extension pages ever
  // request the key. Content scripts receive a filtered rule snapshot.
  await local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' });
  const saved = await local.get(['config', 'deviceId', 'rules', 'blocked', 'appBlocked', 'language', 'profileBudget']);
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
  // Only install changed rules after storage accepts them. A failed autosave
  // must leave the active timers and the last confirmed settings intact.
  const profile = command.action === 'save' ?
    Object.assign(new ProfileBudget(), structuredClone(saved.profile)) : saved.profile;
  const state = profile.apply(command);
  const encoded = JSON.stringify(profile.data);
  if (encoded !== saved.persisted) {
    await local.set({ profileBudget: profile.data });
    saved.persisted = encoded;
  }
  saved.profile = profile;
  return state;
}

const tracker = new Tracker((anyActive, previous, sites) => ordered(async () => {
  const saved = await ready;
  const { config, deviceId } = saved;
  const signal = activity(sites, config ? saved.rules : saved.profile.data.rules);
  if (!config) {
    const state = await updateProfile(saved, { action: 'pulse', ...signal });
    return { ...decision(state), language: saved.language };
  }
  // Idle and exempt pages need rule updates, but must not start a lease.
  const body = anyActive || previous ? { device_id: deviceId, name: label, ...signal } : undefined;
  try {
    const result = await request(config, body, browserId);
    const blocked = result.status === 'limit';
    const appBlocked = result.appBlocked || null;
    if (saved.config === config &&
        (saved.blocked !== blocked || JSON.stringify(saved.rules) !== JSON.stringify(result.rules) ||
        JSON.stringify(saved.appBlocked) !== JSON.stringify(appBlocked))) {
      saved.rules = result.rules;
      saved.blocked = blocked;
      saved.appBlocked = appBlocked;
      await local.set({ rules: result.rules, blocked, appBlocked });
      // Move a live site between budgets without waiting for the next poll.
      if (JSON.stringify(signal) !== JSON.stringify(activity(sites, saved.rules))) tracker.check();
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

api.runtime.onConnect.addListener(port => {
  if (port.name !== 'tempo:player' || !port.sender?.tab ||
      !/^https:\/\/([\w-]+\.)*(youtube(-nocookie)?|instagram|tiktok)\.com\//i.test(port.sender.url)) return;
  // Hold a protected page while the host checks its current budget. A cached
  // block applies immediately, even after the worker slept between visits.
  ready.then(saved => {
    if (!saved.config || !saved.rules || tracker.decision) return;
    try {
      const cached = forSite({
        status: saved.blocked ? 'limit' : 'ok', appBlocked: saved.appBlocked,
        rules: saved.rules, language: saved.language,
      }, service(port));
      if (cached.status !== 'limit') cached.status = 'checking';
      port.postMessage(cached);
    } catch { /* frame navigated */ }
  });
  port.onDisconnect.addListener(() => tracker.remove(port));
  port.onMessage.addListener(async message => {
    if (typeof message === 'boolean') tracker.set(port, message);
    if (message === 'dashboard') {
      const { config } = await ready;
      if (config && isDashboard(config.origin) && tracker.decision?.status !== 'token') {
        try {
          await showDesktopWindow(config, false);
          return;
        } catch { /* Older and headless hosts still have the extension's controls. */ }
      }
      openSettings();
    }
  });
});

async function configure(input, sender) {
  const fromSettings = sender.url === settings;
  const origin = sender.origin ?? (sender.url && new URL(sender.url).origin);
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
    if (sender.frameId !== 0 || !isDashboard(origin)) throw new Error('address');
    const { config } = await ready;
    return { linked: Boolean(config?.token && config.origin === origin &&
      tracker.decision?.status !== 'token') };
  }
  if (input.type === 'language') {
    const saved = await ready;
    if (!language || (!fromSettings && (sender.frameId !== 0 || !isDashboard(origin) ||
        saved.config?.origin !== origin))) throw new Error('address');
    if (language !== saved.language) {
      saved.language = language;
      await local.set({ language });
      tracker.check();
    }
    return { ok: true };
  }
  if (!fromSettings && (!isDashboard(origin) || sender.frameId !== 0 ||
      input.origin !== origin || input.type !== 'link')) throw new Error('address');
  const saved = await ready;
  const old = saved.config;
  let config = null;
  let rules = null;
  let blocked = false;
  let appBlocked = null;
  if (input.type === 'link') {
    const origin = parseOrigin(input.origin);
    if (typeof input.token !== 'string' || !/^[!-~]{1,2048}$/.test(input.token))
      throw new Error('token');
    if (!await api.permissions.contains(permission(origin))) throw new Error('permission');
    config = { origin, token: input.token };
    const decision = await request(config, undefined, browserId);
    rules = decision.rules;
    blocked = decision.status === 'limit';
    appBlocked = decision.appBlocked || null;
  }
  // Keep the two budgets separate. An explicit disconnect restores the
  // browser's original balance for this day. Never upload local history.
  if (!old) await updateProfile(saved, { action: 'pulse', active: false });
  if (old && tracker.sentActive && (!config || old.origin !== config.origin)) {
    await request(old, { device_id: saved.deviceId, name: label, active: false })
      .catch(() => {}); // The host lease also expires if it is unreachable.
  }
  const changes = { config, rules, blocked, appBlocked };
  if (language) changes.language = language;
  await local.set(changes);
  saved.config = config;
  saved.rules = rules;
  saved.blocked = blocked;
  saved.appBlocked = appBlocked;
  if (language) saved.language = language;
  tracker.check();
  if (old && !isDashboard(old.origin) &&
      (!config || new URL(old.origin).hostname !== new URL(config.origin).hostname)) {
    await api.permissions.remove(permission(old.origin));
  }
  return { ok: true };
}

api.runtime.onMessage.addListener((message, sender, respond) => {
  if (!['link', 'unlink', 'language', 'status', 'profile'].includes(message?.type)) return;
  ordered(() => configure(message, sender)).then(respond, error => {
    const errorCode = ['token', 'address', 'permission', 'invalid'].includes(error.message) ?
      error.message : 'network';
    respond({ ok: false, error: errorCode });
  });
  return true;
});

api.action.onClicked.addListener(openSettings);
api.runtime.onInstalled.addListener(async () => {
  // Declarative scripts cover new pages. Also bind to already open players.
  for (const script of api.runtime.getManifest().content_scripts) {
    for (const tab of await api.tabs.query({ url: script.matches }).catch(() => [])) {
      if (!tab.url || (!script.all_frames && !isDashboard(new URL(tab.url).origin))) continue;
      const target = { tabId: tab.id, allFrames: Boolean(script.all_frames) };
      if (script.css?.length)
        await api.scripting.insertCSS({ target, files: script.css }).catch(() => {});
      await api.scripting.executeScript({ target, files: script.js }).catch(() => {});
    }
  }
});
