export const DEFAULT_ORIGIN = 'http://127.0.0.1:38765';

export function browserInfo({ userAgent, platform, brave }) {
  const name = /Firefox\//i.test(userAgent) ? 'Firefox' :
    /YaBrowser\//i.test(userAgent) ? 'Yandex' :
    /Edg(?:A|iOS)?\//i.test(userAgent) ? 'Edge' :
    /OPR\//i.test(userAgent) ? 'Opera' : /Vivaldi\//i.test(userAgent) ? 'Vivaldi' :
    brave ? 'Brave' : 'Chrome';
  const system = /Android/i.test(userAgent) ? 'Android' :
    /Mac/.test(platform) ? 'macOS' : /Win/.test(platform) ? 'Windows' : 'Linux';
  return { id: name.toLowerCase(), label: name + ' · ' + system };
}

export function isDashboard(origin) {
  return origin === DEFAULT_ORIGIN || origin === 'http://localhost:38765';
}

// Only an origin is allowed. A URL copied from a page can contain private query
// parameters or credentials which must never end up in the extension's storage.
export function parseOrigin(input) {
  const url = new URL(input);
  if (url.pathname !== '/' || url.search || url.hash || url.username || url.password ||
      url.hostname.includes('*'))
    throw new Error('address');
  if (url.protocol !== 'https:' && !isDashboard(url.origin)) throw new Error('address');
  return url.origin;
}

export function permission(origin) {
  const { protocol, hostname } = new URL(origin);
  return { origins: [protocol + '//' + hostname + '/*'] };
}

async function send(config, endpoint, body, browser) {
  const headers = { Authorization: 'Bearer ' + config.token };
  // Only an authenticated worker talking to the desktop host can renew the
  // browser handoff. An open options page must not keep native tracking off.
  if (browser && isDashboard(config.origin)) headers['X-Touch-Grass-Browser'] = browser;
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch(config.origin + endpoint, {
    method: body ? 'POST' : 'GET',
    body: body && JSON.stringify(body),
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(3000),
    headers,
  });
  if (response.status === 401 || response.status === 403) throw new Error('token');
  return response;
}

// Only an explicitly linked desktop host can bring up an application window.
// The web dashboard remains a separate user action, even for headless hosts.
export async function showDesktopWindow(config, limits) {
  if (!isDashboard(config?.origin) || typeof limits !== 'boolean') throw new Error('address');
  const response = await send(config, '/api/window', { limits });
  if (response.status === 404 || response.status === 503) throw new Error('noWindow');
  if (!response.ok || (await response.json())?.ok !== true) throw new Error('network');
}

async function api(config, endpoint, body, browser) {
  const response = await send(config, endpoint, body, browser);
  if (!response.ok) throw new Error('network');
  const state = await response.json();
  if (typeof state.blocked !== 'boolean') throw new Error('network');
  return state;
}

export async function request(config, body, browser) {
  const state = await api(config, body ? '/api/pulse' : '/api/state', body, browser);
  return decision(state);
}

export const services = ['youtube', 'instagram', 'tiktok'];
export const validLimit = seconds => Number.isInteger(seconds) && seconds >= 1 && seconds <= 86400;
export const validPause = minutes => [-1, 0, 5, 15, 30].includes(minutes);

// Keep counters in the worker. Per-page decisions only need a yes/no answer.
export function decision(state) {
  const rules = webRules(state.rules);
  const result = { status: state.blocked ? 'limit' : 'ok', rules };
  if (rules.app_limits) {
    result.appBlocked = {};
    for (const site of Object.keys(rules.app_limits)) {
      const blocked = state.app_timers?.[site]?.blocked;
      if (typeof blocked === 'boolean') result.appBlocked[site] = blocked;
    }
  }
  return result;
}

export function forSite(result, site) {
  if (!result?.rules?.app_limits) return result;
  const { appBlocked, ...page } = result;
  if (!page.rules.app_limits[site]) return page;
  page.rules = { ...page.rules, always: false };
  if (page.status === 'ok' || page.status === 'limit') {
    const blocked = appBlocked?.[site];
    page.status = blocked === undefined ? 'network' : blocked ? 'limit' : 'ok';
  }
  return page;
}

export function activity(sites, rules) {
  const apps = sites.filter(site => rules?.app_limits?.[site]);
  return { active: sites.length > apps.length, ...(apps.length && { active_apps: apps }) };
}

// Keep phone app lists and device details inside the worker. Hosts predating
// the rules API only covered YouTube playback.
export function webRules(rules) {
  if (!rules) return { youtube: 'media', instagram: 'off', tiktok: 'off' };
  // A permanently covered section cannot use the timer on its own. Leave an
  // entire-site timer in place for everything outside the covered section.
  function mode(value, section, fixed) {
    if (value === 'always' || value === 'off') return value;
    if (section && value === section) return fixed === true ? 'off' : section;
    return 'all';
  }
  const limits = Object.fromEntries(services.filter(site => validLimit(rules.app_limits?.[site]))
    .map(site => [site, rules.app_limits[site]]));
  return {
    youtube: mode(rules.youtube, 'shorts', rules.block_shorts),
    instagram: mode(rules.instagram, 'reels', rules.block_reels),
    tiktok: mode(rules.tiktok),
    block_shorts: rules.block_shorts === true,
    block_reels: rules.block_reels === true,
    always: rules.always === true,
    ...(Object.keys(limits).length && { app_limits: limits }),
  };
}

// Remote servers expose only the API. Keep pause controls in a trusted
// extension page and never pass a key in a URL.
export function dashboard(config, minutes) {
  if (minutes === undefined) return api(config, '/api/state');
  if (!validPause(minutes)) throw new Error('minutes');
  return api(config, '/api/pause', { minutes });
}
