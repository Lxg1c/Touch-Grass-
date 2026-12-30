import { DEFAULT_ORIGIN, dashboard, isDashboard, parseOrigin, permission } from './connection.mjs';
import { siteChoice, siteRules } from './budget.mjs';

import './labels.js';

const api = globalThis.browser ?? chrome;
const $ = selector => document.querySelector(selector);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const motion = { duration: 210, easing: 'cubic-bezier(.22,.7,.25,1)', id: 'options' };
reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches) {
    for (const effect of document.getAnimations()) if (effect.id === motion.id) effect.cancel();
  }
});

// Apply visibility and accessibility changes immediately. On a quick reversal,
// measure the current frame before cancelling, then return to intrinsic sizing.
function resize(from, to, change) {
  if (reducedMotion.matches || document.hidden || !from.getClientRects().length) {
    change();
    return;
  }
  const start = from.getBoundingClientRect().height;
  for (const effect of from.getAnimations()) if (effect.id === motion.id) effect.cancel();
  change();
  const end = to.getBoundingClientRect().height;
  if (Math.abs(end - start) < 1) return;
  to.animate({ height: [start + 'px', end + 'px'], overflow: ['clip', 'clip'] }, motion);
}

const disclosure = $('#siteRules');
disclosure.querySelector('summary').addEventListener('click', event => {
  if (event.defaultPrevented || reducedMotion.matches) return;
  event.preventDefault();
  resize(disclosure, disclosure, () => { disclosure.open = !disclosure.open; });
});
disclosure.addEventListener('focusin', event => {
  if (event.target.matches('select')) {
    for (const effect of disclosure.getAnimations()) if (effect.id === motion.id) effect.finish();
  }
});

let connection, timer, version = 0;
let editing = false;
let storedLimit = 3600;
let profileState;
const controls = document.querySelectorAll('#controls button');
for (const button of controls) button.onclick = () => refresh(Number(button.value));
let text;
function translate(language) {
  text = globalThis.grassLabels(language);
  document.documentElement.lang = text.language;
  $('#language').value = text.language;
  $('#language').ariaLabel = text.languageLabel;
  for (const element of document.querySelectorAll('[data-text]')) {
    element.textContent = text[element.dataset.text];
  }
  for (const button of controls) {
    if (button.value === '0') continue;
    button.textContent = button.value + ' ' + text.min;
    button.ariaLabel = text.pause + ' ' + button.textContent;
  }
}

async function profile(action, data = {}) {
  const result = await api.runtime.sendMessage({ type: 'profile', action, ...data });
  if (!result?.ok) throw new Error(result?.error);
  return result.state;
}

function chooseMode(always) {
  if (always && !$('#minutes').checkValidity()) $('#minutes').value = Math.max(1, Math.ceil(storedLimit / 60));
  $('#timed').setAttribute('aria-pressed', String(!always));
  $('#always').setAttribute('aria-pressed', String(always));
  $('#length').hidden = always;
  $('#minutes').disabled = always;
  $('#permanentHelp').hidden = !always;
}

const sites = { youtube: 'Shorts', instagram: 'Reels', tiktok: '' };
// Reuse the accessible service names and the icons from the editor, without
// duplicating any select controls or changing their state on collapse.
for (const site of Object.keys(sites)) {
  const badge = document.createElement('span');
  badge.dataset.site = site;
  const name = $('#' + site).previousElementSibling.cloneNode(true);
  const mode = document.createElement('span');
  badge.append(name, mode);
  $('#activeSites').append(badge);
}

function hint(value, always, expired, paused) {
  if (value === 'off') return text.unrestricted;
  if (value === 'always') return text.fixedSite;
  if (value.startsWith('block_')) return text.fixedSection;
  const combined = value.startsWith('all_no_');
  if (paused) return combined ? text.breakCombined : text.breakOpen;
  if (always || expired) {
    const reason = always ? text.infinityOn : text.exhausted;
    return reason + ' ' + (combined ? text.lockedCombined : value === 'all' ? text.lockedSite : text.lockedSection);
  }
  return combined ? text.combined : value === 'all' ? text.timedSite : text.timedSection;
}

function updateHints() {
  if (!profileState || connection) return;
  const always = $('#always').getAttribute('aria-pressed') === 'true';
  const minutes = $('#minutes').valueAsNumber;
  const expired = minutes === Math.ceil(storedLimit / 60) ? profileState.remaining_seconds === 0 :
    minutes > 0 && minutes * 60 <= profileState.used_seconds;
  const paused = profileState.paused_until > profileState.now;
  for (const [site, section] of Object.entries(sites)) {
    const menu = $('#' + site);
    const badge = $('[data-site="' + site + '"]');
    badge.hidden = menu.value === 'off';
    const selected = menu.selectedOptions[0].textContent;
    if (badge.lastElementChild.textContent !== selected) badge.lastElementChild.textContent = selected;
    const node = $('#' + site + 'Hint');
    const copy = hint(menu.value, always, expired, paused).replace('{section}', section);
    badge.title = copy;
    if (node.textContent !== copy) node.textContent = copy;
  }
  $('#noSites').hidden = Boolean($('#activeSites [data-site]:not([hidden])'));
}

function fillEditor(state) {
  storedLimit = state.limit_seconds;
  chooseMode(state.rules.always);
  $('#minutes').value = Math.max(1, Math.ceil(state.limit_seconds / 60));
  for (const site of Object.keys(sites)) $('#' + site).value = siteChoice(site, state.rules);
}

function edit() {
  editing = true;
  $('#saved').textContent = '';
  $('#saved').classList.remove('error');
}
$('#timed').onclick = () => { edit(); chooseMode(false); updateHints(); };
$('#always').onclick = () => { edit(); chooseMode(true); updateHints(); };
$('#local').addEventListener('input', () => { edit(); updateHints(); });
$('#minutes').onkeydown = event => {
  if (event.key === 'Enter') $('#save').click();
};
$('#save').onclick = async () => {
  if (connection || !$('#minutes').reportValidity()) return;
  $('#save').disabled = true;
  try {
    const always = $('#always').getAttribute('aria-pressed') === 'true';
    const rules = siteRules({ always, youtube: $('#youtube').value, instagram: $('#instagram').value,
      tiktok: $('#tiktok').value });
    await profile('save', { limit_seconds: Number($('#minutes').value) * 60, rules });
    editing = false;
    $('#saved').classList.remove('error');
    $('#saved').textContent = text.saved;
    await refresh();
  } catch (error) {
    $('#saved').classList.add('error');
    $('#saved').textContent = error.message === 'invalid' ? text.invalid : text.localError;
  } finally {
    $('#save').disabled = false;
  }
};

function clock(seconds) {
  const pad = n => String(n).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  return (hours ? hours + ':' : '') + pad(Math.floor(seconds / 60) % 60) + ':' + pad(seconds % 60);
}

function duration(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds / 60) % 60;
  const parts = [];
  if (h) parts.push(h + ' ' + text.hour);
  if (m || !h) parts.push(m + ' ' + text.min);
  return parts.join(' ');
}

async function refresh(minutes) {
  clearTimeout(timer);
  const epoch = ++version;
  if (document.hidden && minutes === undefined) return;
  if (minutes !== undefined) controls.forEach(button => button.disabled = true);
  try {
    const state = connection ? await dashboard(connection, minutes) :
      await profile(minutes === undefined ? 'read' : 'pause', { minutes });
    if (epoch !== version) return;
    if (![state.limit_seconds, state.remaining_seconds, state.used_seconds].every(Number.isFinite))
      throw new Error('network');
    if (!connection) {
      profileState = state;
      if (!editing) fillEditor(state);
      updateHints();
    }
    const paused = state.paused_until > state.now;
    const always = state.rules?.always === true;
    const remaining = paused ? state.paused_until - state.now : state.remaining_seconds;
    $('#issue').hidden = true;
    $('#controls').hidden = false;
    $('#timer').hidden = false;
    const previous = $('#timer').dataset.state;
    const next = paused ? 'paused' : always ? 'infinite' :
      state.remaining_seconds === 0 ? 'expired' : 'active';
    $('#timer').dataset.state = next;
    $('#limit').textContent = always ? (paused ? '∞' : '') : duration(state.limit_seconds);
    $('#metric').textContent = paused ? text.paused : always ? text.permanent : text.left;
    $('#budget').textContent = always && !paused ? '∞' : clock(remaining);
    $('#budget').classList.toggle('long', !always && remaining >= 3600);
    $('#budget').classList.toggle('infinite', always && !paused);
    $('#used').textContent = always ? '' : duration(state.used_seconds) + ' ' + text.used;
    const fraction = always ? 1 : Math.min(1, state.remaining_seconds / Math.max(1, state.limit_seconds));
    $('#arc').style.strokeDasharray = fraction * 1000 + ' 1000';
    $('#arc').style.opacity = fraction ? 1 : 0;
    if (previous !== next && !reducedMotion.matches) {
      const dial = $('.dial');
      for (const effect of dial.getAnimations()) if (effect.id === motion.id) effect.cancel();
      dial.animate({ opacity: [0.65, 1], transform: ['scale(.98)', 'scale(1)'] }, motion);
    }
    if ($('#presets').hidden !== paused) {
      resize($('#controls'), $('#controls'), () => {
        $('#presets').hidden = paused;
        $('#resume').hidden = !paused;
      });
    }
    controls.forEach(button => button.disabled = false);
  } catch (error) {
    if (epoch !== version) return;
    $('#timer').hidden = true;
    $('#issue').hidden = false;
    $('#issue').textContent = connection ? text[error.message] || text.network : text.localError;
    controls.forEach(button => button.disabled = true);
  } finally {
    if (epoch === version) timer = setTimeout(refresh, 2000);
  }
}
document.addEventListener('visibilitychange', () => refresh());

function panel(sync) {
  const incoming = sync ? $('#connection') : $('#local');
  const outgoing = sync ? $('#local') : $('#connection');
  if (incoming.hidden) resize(outgoing, incoming, () => {
    outgoing.hidden = true;
    incoming.hidden = false;
  });
  $('#sync').hidden = Boolean(connection);
  $('#sync span').textContent = sync ? text.back : text.sync;
  $('#sync').setAttribute('aria-expanded', String(sync));
}

function captions() {
  $('#status').textContent = connection ? text.linked : text.profile;
  $('#status').classList.toggle('linked', Boolean(connection));
  $('#manual').textContent = connection ? text.connection : text.sync;
  $('#syncInfo').textContent = connection ? text.managed : text.info;
  $('#token').placeholder = connection ? text.replace : text.enter;
  $('form button').textContent = connection ? text.update : text.connect;
  $('#saved').textContent = '';
  $('form output').textContent = '';
}

function render(config) {
  connection = config;
  editing = false;
  captions();
  panel(Boolean(config));
  $('#open').href = config?.origin || DEFAULT_ORIGIN;
  $('#open').hidden = Boolean(config && !isDashboard(config.origin));
  $('#timer').hidden = true;
  $('#controls').hidden = true;
  $('#issue').hidden = true;
  $('#limit').textContent = '';
  $('#origin').value = config?.origin || DEFAULT_ORIGIN;
  $('#token').value = '';
  $('#unlink').hidden = !config;
  refresh();
}

async function submit(link) {
  const button = link ? $('form button') : $('#unlink');
  button.disabled = true;
  $('form output').textContent = '';
  try {
    let message = { type: 'unlink' };
    if (link) {
      const origin = parseOrigin($('#origin').value);
      if (!isDashboard(origin) && !await api.permissions.request(permission(origin))) {
        throw new Error('permission');
      }
      message = { type: 'link', origin, token: $('#token').value.trim() };
    }
    const result = await api.runtime.sendMessage(message);
    if (!result?.ok) throw new Error(result?.error);
    $('#token').value = '';
  } catch (error) {
    $('form output').textContent = error instanceof TypeError ? text.address : text[error.message] || text.network;
  } finally {
    button.disabled = false;
  }
}
$('form').addEventListener('submit', event => { event.preventDefault(); submit(true); });
$('#unlink').onclick = () => submit(false);
$('#sync').onclick = () => panel($('#connection').hidden);
$('#language').onchange = () => api.runtime.sendMessage({
  type: 'language', language: $('#language').value,
});
api.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.language) translate(changes.language.newValue);
  if (changes.config) render(changes.config.newValue);
  else if (changes.language) {
    captions();
    updateHints();
    panel(!$('#connection').hidden);
    refresh();
  }
});
const saved = await api.storage.local.get(['config', 'language']);
translate(saved.language);
render(saved.config);
