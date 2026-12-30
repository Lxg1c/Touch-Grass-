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

async function api(config, endpoint, body, browser) {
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
  if (!response.ok) throw new Error('network');
  const state = await response.json();
  if (typeof state.blocked !== 'boolean') throw new Error('network');
  return state;
}

export async function request(config, body, browser) {
  const state = await api(config, body ? '/api/pulse' : '/api/state', body, browser);
  return { status: state.blocked ? 'limit' : 'ok', rules: webRules(state.rules) };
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
  return {
    youtube: mode(rules.youtube, 'shorts', rules.block_shorts),
    instagram: mode(rules.instagram, 'reels', rules.block_reels),
    tiktok: mode(rules.tiktok),
    block_shorts: rules.block_shorts === true,
    block_reels: rules.block_reels === true,
    always: rules.always === true,
  };
}

// Remote servers expose only the API. Keep pause controls in a trusted
// extension page and never pass a key in a URL.
export function dashboard(config, minutes) {
  if (minutes === undefined) return api(config, '/api/state');
  if (![0, 5, 15, 30].includes(minutes)) throw new Error('minutes');
  return api(config, '/api/pause', { minutes });
}
