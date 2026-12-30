import { DEFAULT_ORIGIN, dashboard, isDashboard, parseOrigin, permission } from './connection.mjs';

import './labels.js';

const api = globalThis.browser ?? chrome;
const $ = selector => document.querySelector(selector);
let connection, timer, version = 0;
let editing = false;
let storedLimit = 3600;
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

const sections = [
  { site: 'youtube', section: 'shorts', toggle: $('#blockShorts'), flag: 'block_shorts' },
  { site: 'instagram', section: 'reels', toggle: $('#blockReels'), flag: 'block_reels' },
];

function updateSections() {
  for (const { site, section, toggle } of sections) {
    const menu = $('#' + site);
    toggle.closest('label').hidden = menu.value === 'always';
    if (toggle.checked && menu.value === section) menu.value = 'off';
    menu.querySelector('[value="' + section + '"]').disabled = toggle.checked;
  }
}

function fillEditor(state) {
  storedLimit = state.limit_seconds;
  chooseMode(state.rules.always);
  $('#minutes').value = Math.max(1, Math.ceil(state.limit_seconds / 60));
  for (const site of ['youtube', 'instagram', 'tiktok']) {
    $('#' + site).value = state.rules[site];
  }
  for (const { toggle, flag } of sections) toggle.checked = Boolean(state.rules[flag]);
  updateSections();
}

function edit() {
  editing = true;
  $('#saved').textContent = '';
}
$('#timed').onclick = () => { edit(); chooseMode(false); };
$('#always').onclick = () => { edit(); chooseMode(true); };
$('#local').addEventListener('input', edit);
$('.services').addEventListener('change', updateSections);
$('#minutes').onkeydown = event => {
  if (event.key === 'Enter') $('#save').click();
};
$('#save').onclick = async () => {
  if (connection || !$('#minutes').reportValidity()) return;
  $('#save').disabled = true;
  try {
    const always = $('#always').getAttribute('aria-pressed') === 'true';
    const rules = { always, youtube: $('#youtube').value, instagram: $('#instagram').value, tiktok: $('#tiktok').value };
    for (const { site, toggle, flag } of sections) rules[flag] = rules[site] !== 'always' && toggle.checked;
    await profile('save', { limit_seconds: Number($('#minutes').value) * 60, rules });
    editing = false;
    $('#saved').textContent = text.saved;
    await refresh();
  } catch (error) {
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
    if (!connection && !editing) fillEditor(state);
    const paused = state.paused_until > state.now;
    const always = state.rules?.always === true;
    const remaining = paused ? state.paused_until - state.now : state.remaining_seconds;
    $('#issue').hidden = true;
    $('#controls').hidden = false;
    $('#timer').hidden = false;
    $('#limit').textContent = always ? (paused ? '∞' : '') : duration(state.limit_seconds);
    $('#metric').textContent = paused ? text.paused : always ? text.permanent : text.left;
    $('#budget').textContent = always && !paused ? '∞' : clock(remaining);
    $('#budget').classList.toggle('long', !always && remaining >= 3600);
    $('#budget').classList.toggle('infinite', always && !paused);
    $('#used').textContent = always ? '' : duration(state.used_seconds) + ' ' + text.used;
    const fraction = always ? 1 : Math.min(1, state.remaining_seconds / Math.max(1, state.limit_seconds));
    $('#arc').style.strokeDasharray = fraction * 1000 + ' 1000';
    $('#arc').style.opacity = fraction ? 1 : 0;
    $('#presets').hidden = paused;
    $('#resume').hidden = !paused;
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
  $('#local').hidden = sync;
  $('#connection').hidden = !sync;
  $('#sync').hidden = Boolean(connection);
  $('#sync').textContent = sync ? text.back : text.sync;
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
    panel(!$('#connection').hidden);
    refresh();
  }
});
const saved = await api.storage.local.get(['config', 'language']);
translate(saved.language);
render(saved.config);
