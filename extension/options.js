import { DEFAULT_ORIGIN, dashboard, isDashboard, parseOrigin, permission } from './connection.mjs';

const ru = navigator.language.startsWith('ru');
const text = ru ? {
  title: 'Лимит на день',
  intro: 'Один таймер для всех устройств',
  info: 'Подключите браузер в приложении на компьютере или укажите здесь адрес сервера и ключ подключения.',
  open: 'Открыть панель управления',
  manual: 'Подключить вручную',
  connection: 'Подключение браузера',
  origin: 'Адрес сервера',
  key: 'Ключ подключения',
  note: 'Вводите ключ только для доверенного сервера. Для удалённого сервера нужен HTTPS.',
  connect: 'Подключить',
  update: 'Обновить подключение',
  enter: 'Вставьте ключ',
  replace: 'Введите новый ключ для замены',
  unlink: 'Отключить этот браузер',
  linked: 'Подключено',
  unlinked: 'Не подключено',
  left: 'Осталось сегодня',
  paused: 'До конца паузы',
  used: 'потрачено',
  resume: 'Возобновить лимит',
  pause: 'Пауза на',
  address: 'Укажите адрес сервера без пути и параметров. Для удалённого сервера нужен HTTPS.',
  permission: 'Браузер не разрешил доступ к серверу.',
  token: 'Проверьте ключ подключения.',
  network: 'Не удалось подключиться. Проверьте адрес сервера и убедитесь, что он запущен.',
} : {
  manual: 'Connect manually',
  connection: 'Browser connection',
  connect: 'Connect',
  update: 'Update connection',
  enter: 'Paste the key',
  replace: 'Enter a new key to reconnect',
  linked: 'Linked',
  unlinked: 'Not linked',
  left: 'Remaining today',
  paused: 'Break remaining',
  used: 'used',
  pause: 'Pause for',
  address: 'Enter the server address without a path. Remote servers require HTTPS.',
  permission: 'The browser denied access to this server.',
  token: 'Check the connection key and try again.',
  network: 'Unable to connect. Check the address and make sure the server is running.',
};
document.documentElement.lang = ru ? 'ru' : 'en';
if (ru) for (const element of document.querySelectorAll('[data-text]')) {
  element.textContent = text[element.dataset.text];
}
const $ = selector => document.querySelector(selector);
let connection, timer, version = 0;
const controls = document.querySelectorAll('#controls button');
for (const button of controls) {
  if (button.value !== '0') {
    button.textContent = button.value + (ru ? ' мин' : ' min');
    button.ariaLabel = text.pause + ' ' + button.textContent;
  }
  button.onclick = () => refresh(Number(button.value));
}

function clock(seconds) {
  const pad = n => String(n).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  return (hours ? hours + ':' : '') + pad(Math.floor(seconds / 60) % 60) + ':' + pad(seconds % 60);
}

function duration(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds / 60) % 60;
  const parts = [];
  if (h) parts.push(h + (ru ? ' ч' : ' h'));
  if (m || !h) parts.push(m + (ru ? ' мин' : ' min'));
  return parts.join(' ');
}

async function refresh(minutes) {
  clearTimeout(timer);
  const epoch = ++version;
  if (!connection || document.hidden) return;
  if (minutes !== undefined) controls.forEach(button => button.disabled = true);
  try {
    const state = await dashboard(connection, minutes);
    if (epoch !== version) return;
    if (![state.limit_seconds, state.remaining_seconds, state.used_seconds].every(Number.isFinite))
      throw new Error('network');
    const paused = state.paused_until > state.now;
    const remaining = paused ? state.paused_until - state.now : state.remaining_seconds;
    $('#issue').hidden = true;
    $('#controls').hidden = false;
    $('#timer').hidden = false;
    $('#limit').textContent = duration(state.limit_seconds);
    $('#metric').textContent = paused ? text.paused : text.left;
    $('#budget').textContent = clock(remaining);
    $('#budget').classList.toggle('long', remaining >= 3600);
    $('#used').textContent = duration(state.used_seconds) + ' ' + text.used;
    const fraction = Math.min(1, state.remaining_seconds / Math.max(1, state.limit_seconds));
    $('#arc').style.strokeDasharray = fraction * 1000 + ' 1000';
    $('#arc').style.opacity = fraction ? 1 : 0;
    $('#presets').hidden = paused;
    $('#resume').hidden = !paused;
    controls.forEach(button => button.disabled = false);
  } catch (error) {
    if (epoch !== version) return;
    $('#timer').hidden = true;
    $('#issue').hidden = false;
    $('#issue').textContent = text[error.message] || text.network;
    controls.forEach(button => button.disabled = true);
  } finally {
    if (epoch === version) timer = setTimeout(refresh, 2000);
  }
}
document.addEventListener('visibilitychange', () => refresh());

function render(config) {
  connection = config;
  $('#status').textContent = config ? text.linked : text.unlinked;
  $('#status').classList.toggle('linked', Boolean(config));
  $('#open').href = config?.origin || DEFAULT_ORIGIN;
  $('#open').hidden = Boolean(config && !isDashboard(config.origin));
  $('#intro').hidden = Boolean(config);
  $('#timer').hidden = true;
  $('#controls').hidden = true;
  $('#issue').hidden = true;
  $('#limit').textContent = '';
  $('#manual').textContent = config ? text.connection : text.manual;
  $('#origin').value = config?.origin || DEFAULT_ORIGIN;
  $('#token').value = '';
  $('#token').placeholder = config ? text.replace : text.enter;
  $('form button').textContent = config ? text.update : text.connect;
  $('#unlink').hidden = !config;
  $('output').textContent = '';
  refresh();
}

async function submit(link) {
  const button = link ? $('form button') : $('#unlink');
  button.disabled = true;
  $('output').textContent = '';
  try {
    let message = { type: 'unlink' };
    if (link) {
      const origin = parseOrigin($('#origin').value);
      if (!isDashboard(origin) && !await chrome.permissions.request(permission(origin))) {
        throw new Error('permission');
      }
      message = { type: 'link', origin, token: $('#token').value.trim() };
    }
    const result = await chrome.runtime.sendMessage(message);
    if (!result?.ok) throw new Error(result?.error);
    $('#token').value = '';
  } catch (error) {
    $('output').textContent = error instanceof TypeError ? text.address : text[error.message] || text.network;
  } finally {
    button.disabled = false;
  }
}
$('form').addEventListener('submit', event => { event.preventDefault(); submit(true); });
$('#unlink').onclick = () => submit(false);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.config) render(changes.config.newValue);
});
render((await chrome.storage.local.get('config')).config);
