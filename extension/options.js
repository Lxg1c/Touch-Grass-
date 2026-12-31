import { DEFAULT_ORIGIN, dashboard, isDashboard, parseOrigin, permission, showDesktopWindow } from './connection.mjs';
import { editorChoices, sectionChoice, siteChoice, siteRules } from './budget.mjs';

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
let revision = 0, pendingSave;
let storedLimit = 3600;
let profileState;
const controls = document.querySelectorAll('#controls button');
for (const button of controls) button.onclick = () => refresh(Number(button.value));
let text;
const minutesInputs = [...document.querySelectorAll('#local input[type=number]')];
for (const input of minutesInputs) {
  const message = document.createElement('p');
  message.id = input.id + 'Error';
  message.className = 'range-error';
  message.dataset.text = 'invalid';
  message.setAttribute('role', 'alert');
  message.hidden = true;
  input.closest('#length, .timing').after(message);
  input.setAttribute('aria-describedby', message.id);
}

function translate(language) {
  text = globalThis.grassLabels(language);
  document.documentElement.lang = text.language;
  $('#language').value = text.language;
  $('#language').ariaLabel = text.languageLabel;
  $('#saved').textContent = text[$('#saved').dataset.state] || '';
  for (const element of document.querySelectorAll('[data-text]')) {
    element.textContent = text[element.dataset.text];
  }
  for (const button of controls) {
    if (button.value === '0') continue;
    if (button.value === '-1') {
      button.title = button.ariaLabel = text.pauseIndefinitely;
      continue;
    }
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
const summaries = {
  always: 'denyApp', block_shorts: 'denyShorts', block_reels: 'denyReels',
  all_no_shorts: 'withoutShorts', all_no_reels: 'withoutReels',
};
// A site-wide rule can temporarily override a section. Remember the user's
// own selection until they save, even across a pause or a language change.
const sections = { shorts: 'off', reels: 'off' };
const timed = value => ['all', 'shorts', 'reels'].includes(value);
function draftRules() {
  const rules = siteRules({
    always: $('#always').getAttribute('aria-pressed') === 'true',
    youtube: $('#youtube').value, instagram: $('#instagram').value, tiktok: $('#tiktok').value,
    ...sections,
  });
  for (const site of Object.keys(sites)) {
    if (timed(rules[site]) && $('#' + site + 'Time').value === 'custom') {
      rules.app_limits ??= {};
      rules.app_limits[site] = $('#' + site + 'Minutes').valueAsNumber * 60;
    }
  }
  return rules;
}

// Reuse the accessible service names and the icons from the editor, without
// duplicating any select controls or changing their state on collapse.
for (const site of Object.keys(sites)) {
  const badge = document.createElement('span');
  badge.dataset.site = site;
  const name = $('#' + site).closest('fieldset').querySelector('.site').cloneNode(true);
  const mode = document.createElement('span');
  badge.append(name, mode);
  $('#activeSites').append(badge);
  const row = document.createElement('div');
  row.id = site + 'Balance';
  const title = document.createElement('dt');
  title.textContent = name.textContent;
  row.append(title, document.createElement('dd'));
  $('#appTimers dl').append(row);
}

function hint(value, always, expired, paused, custom) {
  if (value === 'off') return text.unrestricted;
  if (value === 'always') return text.fixedSite;
  if (value.startsWith('block_')) return text.fixedSection;
  const combined = value.startsWith('all_no_');
  if (paused) return combined ? text.breakCombined : text.breakOpen;
  if (always || expired) {
    const reason = always ? text.infinityOn : text.exhausted;
    return reason + ' ' + (combined ? text.lockedCombined : value === 'all' ? text.lockedSite : text.lockedSection);
  }
  if (combined) return text.combined;
  if (value !== 'all') return text.timedSection;
  return custom ? text.customSite : text.timedSite;
}

function updateHints() {
  if (!profileState || connection) return;
  const rules = draftRules();
  const minutes = $('#minutes').valueAsNumber;
  const expired = minutes === Math.ceil(storedLimit / 60) ? profileState.remaining_seconds === 0 :
    minutes > 0 && minutes * 60 <= profileState.used_seconds;
  const paused = profileState.paused_indefinitely === true || profileState.paused_until > profileState.now;
  for (const [site, section] of Object.entries(sites)) {
    if (section) {
      const key = section.toLowerCase();
      const menu = $('#' + key);
      const whole = $('#' + site).value;
      menu.querySelector('[value=off]').disabled = whole !== 'off';
      menu.disabled = whole === 'always';
      menu.value = sectionChoice(whole, sections[key]);
    }
    const choice = siteChoice(site, rules);
    const time = $('#' + site + 'Time');
    const custom = Object.hasOwn(rules.app_limits || {}, site);
    const input = $('#' + site + 'Minutes');
    time.closest('.timing').hidden = !timed(rules[site]);
    input.disabled = !custom;
    input.parentElement.hidden = !custom;
    const badge = $('[data-site="' + site + '"]');
    badge.hidden = choice === 'off';
    const selected = text[summaries[choice] || choice];
    if (badge.lastElementChild.textContent !== selected) badge.lastElementChild.textContent = selected;
    const node = $('#' + site + 'Hint');
    const spent = profileState.app_timers?.[site]?.used_seconds || 0;
    const out = custom ? rules.app_limits[site] <= spent : expired;
    const copy = hint(choice, rules.always && !custom, out, paused, custom).replace('{section}', section);
    badge.title = copy;
    if (node.textContent !== copy) node.textContent = copy;
  }
  $('#noSites').hidden = Boolean($('#activeSites [data-site]:not([hidden])'));
}

function fillEditor(state) {
  storedLimit = state.limit_seconds;
  chooseMode(state.rules.always);
  $('#minutes').value = Math.max(1, Math.ceil(state.limit_seconds / 60));
  const choices = editorChoices(state.rules);
  for (const site of Object.keys(sites)) {
    $('#' + site).value = choices[site];
    const seconds = state.rules.app_limits?.[site];
    $('#' + site + 'Time').value = seconds ? 'custom' : 'shared';
    $('#' + site + 'Minutes').value = Math.ceil((seconds || storedLimit) / 60);
  }
  for (const key of Object.keys(sections)) sections[key] = choices[key];
}

function feedback(state = '') {
  $('#saved').dataset.state = state;
  $('#saved').textContent = text[state] || '';
  $('#saveError').hidden = state !== 'error';
}

function validateMinutes() {
  let valid = true;
  for (const input of minutesInputs) {
    const invalid = !input.disabled && !input.validity.valid;
    $('#' + input.id + 'Error').hidden = !invalid;
    input.setAttribute('aria-invalid', String(invalid));
    if (invalid) valid = false;
  }
  return valid;
}

// The worker serializes writes. Only the newest acknowledgement can change
// the visible editor, including across a switch to or from a linked profile.
async function saveDraft() {
  clearTimeout(pendingSave);
  pendingSave = undefined;
  if (connection || !profileState) return;
  const current = revision;
  const rules = draftRules();
  // An incomplete number must not prevent a different rule from taking effect.
  const limit_seconds = $('#minutes').validity.valid ? $('#minutes').valueAsNumber * 60 : storedLimit;
  for (const site of Object.keys(rules.app_limits || {})) {
    if (!$('#' + site + 'Minutes').validity.valid) {
      rules.app_limits[site] = profileState.rules.app_limits?.[site] || storedLimit;
    }
  }
  try {
    const state = await profile('save', { limit_seconds, rules });
    if (current !== revision) return;
    profileState = state;
    storedLimit = state.limit_seconds;
    editing = !validateMinutes();
    feedback(editing ? '' : 'saved');
    refresh();
  } catch {
    if (current === revision) feedback('error');
  }
}

function edit(input) {
  if (connection || !profileState) return;
  clearTimeout(pendingSave);
  pendingSave = undefined;
  revision++;
  editing = true;
  updateHints();
  validateMinutes();
  if (input && !input.validity.valid) {
    feedback();
    return;
  }
  feedback('saving');
  if (input) pendingSave = setTimeout(saveDraft, 400);
  else saveDraft();
}

function flush() {
  if (pendingSave !== undefined) saveDraft();
}

$('#timed').onclick = () => { chooseMode(false); edit(); };
$('#always').onclick = () => { chooseMode(true); edit(); };
$('#retrySave').onclick = () => edit();
$('#local').addEventListener('input', event => {
  if (Object.hasOwn(sections, event.target.id)) sections[event.target.id] = event.target.value;
  edit(event.target.matches('input') ? event.target : undefined);
});
$('#local').addEventListener('change', event => {
  if (event.target.matches('input')) flush();
});
$('#local').addEventListener('keydown', event => {
  if (event.target.matches('input') && event.key === 'Enter') flush();
});
window.addEventListener('pagehide', flush);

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

function showTimers(state) {
  let count = 0;
  for (const site of Object.keys(sites)) {
    const timer = state.app_timers?.[site];
    const row = $('#' + site + 'Balance');
    row.hidden = !timer || !timed(state.rules?.[site]) || !state.rules?.app_limits?.[site];
    if (row.hidden) continue;
    count++;
    row.classList.toggle('expired', timer.blocked);
    const label = clock(timer.remaining_seconds) + ' / ' + duration(timer.limit_seconds);
    if (row.lastElementChild.textContent !== label) row.lastElementChild.textContent = label;
  }
  $('#daily').textContent = count ? text.sharedLimit : text.title;
  $('#appTimers').hidden = count === 0;
  $('#timer').style.setProperty('--extra', count ? 72 + count * 29 + 'px' : '0px');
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
      // Keep draft section preferences when a site-wide change was saved,
      // while still reflecting changes made by another options page.
      if (!editing && (state.limit_seconds !== profileState?.limit_seconds ||
          JSON.stringify(state.rules) !== JSON.stringify(profileState?.rules))) {
        fillEditor(state);
        validateMinutes();
        feedback();
      }
      profileState = state;
      updateHints();
    }
    const indefinite = state.paused_indefinitely === true;
    const paused = indefinite || state.paused_until > state.now;
    const always = state.rules?.always === true;
    const infinity = indefinite || (always && !paused);
    const remaining = paused && !indefinite ? state.paused_until - state.now : state.remaining_seconds;
    showTimers(state);
    // Older linked hosts have no indefinite pause and reject minutes: -1.
    $('#indefinite').hidden = typeof state.paused_indefinitely !== 'boolean';
    $('#issue').hidden = true;
    $('#controls').hidden = false;
    $('#timer').hidden = false;
    const previous = $('#timer').dataset.state;
    const next = paused ? 'paused' : always ? 'infinite' :
      state.remaining_seconds === 0 ? 'expired' : 'active';
    $('#timer').dataset.state = next;
    $('#limit').textContent = always ? (paused && !indefinite ? '∞' : '') : duration(state.limit_seconds);
    $('#metric').textContent = indefinite ? text.onBreak : paused ? text.paused : always ? text.permanent : text.left;
    $('#budget').textContent = infinity ? '∞' : clock(remaining);
    $('#budget').classList.toggle('long', !infinity && remaining >= 3600);
    $('#budget').classList.toggle('infinite', infinity);
    $('#used').textContent = indefinite ? text.untilResumed : always ? '' : duration(state.used_seconds) + ' ' + text.used;
    const fraction = always || indefinite ? 1 : Math.min(1, state.remaining_seconds / Math.max(1, state.limit_seconds));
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
    $('#appTimers').hidden = true;
    $('#issue').hidden = false;
    $('#issue').textContent = connection ? text[error.message] || text.network : text.localError;
    controls.forEach(button => button.disabled = true);
  } finally {
    if (epoch === version) timer = setTimeout(refresh, 2000);
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flush();
  refresh();
});

function panel(sync) {
  const incoming = sync ? $('#connection') : $('#local');
  const outgoing = sync ? $('#local') : $('#connection');
  if (incoming.hidden) resize(outgoing, incoming, () => {
    outgoing.hidden = true;
    incoming.hidden = false;
    if (sync) $('#open').before($('#pairGuide'));
    else $('#local').append($('#pairGuide'));
  });
  $('#sync').hidden = Boolean(connection);
  $('#sync span').textContent = sync ? text.back : text.sync;
  $('#sync').setAttribute('aria-expanded', String(sync));
}

$('#pairURL').href = DEFAULT_ORIGIN;
$('#pairURL').textContent = new URL(DEFAULT_ORIGIN).host;

$('#editLimit').onclick = async () => {
  if (connection && isDashboard(connection.origin)) {
    const config = connection;
    const button = $('#editLimit');
    const issue = $('#windowIssue');
    if (button.hasAttribute('aria-busy')) return;
    button.setAttribute('aria-busy', 'true');
    issue.hidden = true;
    try {
      await showDesktopWindow(config, true);
    } catch (error) {
      if (config !== connection) return;
      issue.dataset.text = ['noWindow', 'token'].includes(error.message) ? error.message : 'network';
      issue.textContent = text[issue.dataset.text];
      issue.hidden = false;
      issue.focus();
    } finally {
      if (config === connection) button.removeAttribute('aria-busy');
    }
    return;
  }
  // Keep the current mode and any running break intact. In permanent mode
  // moving focus to the timer switch leaves activation up to the user.
  if (!connection) panel(false);
  const target = connection ? $('#remoteLimit') : $('#minutes').disabled ? $('#timed') : $('#minutes');
  target.focus({ preventScroll: true });
  if (target === $('#minutes')) target.select();
  target.scrollIntoView({ block: 'center', behavior: reducedMotion.matches ? 'instant' : 'smooth' });
};

function captions() {
  $('#status').textContent = connection ? text.linked : text.profile;
  $('#status').classList.toggle('linked', Boolean(connection));
  $('#manual').textContent = connection ? text.connection : text.sync;
  $('#syncInfo').textContent = connection ? text.managed : text.info;
  $('#open span').textContent = connection ? text.webLimit : text.open;
  $('#open').classList.toggle('secondary', Boolean(connection));
  const editLabel = connection ? text.editOnPC : text.editLimit;
  $('#editLimit').ariaLabel = editLabel;
  $('#editLimit').title = editLabel;
  $('#pairGuide').hidden = Boolean(connection);
  $('#remoteLimit').hidden = !connection || isDashboard(connection.origin);
  $('#token').placeholder = connection ? text.replace : text.enter;
  $('form button').textContent = connection ? text.update : text.connect;
  $('form output').textContent = '';
}

function render(config) {
  clearTimeout(pendingSave);
  pendingSave = undefined;
  revision++;
  connection = config;
  editing = false;
  profileState = undefined;
  feedback();
  captions();
  panel(Boolean(config));
  $('#windowIssue').hidden = true;
  $('#editLimit').removeAttribute('aria-busy');
  $('#open').href = config && isDashboard(config.origin) ? config.origin + '/#limits' : DEFAULT_ORIGIN;
  $('#open').hidden = Boolean(config && !isDashboard(config.origin));
  $('#timer').hidden = true;
  $('#appTimers').hidden = true;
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
$('#sync').onclick = () => { flush(); panel($('#connection').hidden); };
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
