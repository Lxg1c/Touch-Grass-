import { DEFAULT_ORIGIN, dashboard, isDashboard, parseOrigin, permission } from './connection.mjs';

const ru = navigator.language.startsWith('ru');
const text = ru ? {
  title: 'Общий лимит на день',
  info: 'Выберите YouTube, Instagram и TikTok в Tempo. В общий лимит входят просмотр сайтов и фоновое воспроизведение на всех устройствах.',
  open: 'Открыть Tempo',
  manual: 'Подключить вручную',
  origin: 'Адрес сервера',
  key: 'Ключ подключения',
  note: 'Вводите ключ только для доверенного сервера. Для удалённого сервера нужен HTTPS.',
  connect: 'Подключить',
  unlink: 'Отключить этот браузер',
  linked: 'Подключено',
  unlinked: 'Не подключено',
  left: 'Осталось',
  paused: 'Пауза',
  resume: 'Возобновить лимит',
  pause: 'Пауза на',
  prompt: 'Откройте Tempo и подключите браузер или введите ключ вручную.',
  address: 'Укажите адрес Tempo без пути и параметров. Для удалённого сервера нужен HTTPS.',
  permission: 'Браузер не разрешил доступ к серверу.',
  token: 'Проверьте ключ подключения.',
  network: 'Не удалось подключиться. Проверьте адрес и убедитесь, что Tempo запущен.',
} : {
  linked: 'Linked',
  unlinked: 'Not linked',
  left: 'Remaining',
  paused: 'Paused',
  pause: 'Pause for',
  prompt: 'Link this browser in Tempo or enter the key below.',
  address: 'Enter the server address without a path. Remote servers require HTTPS.',
  permission: 'The browser denied access to this server.',
  token: 'Check the connection key and try again.',
  network: 'Unable to connect. Check the address and make sure Tempo is running.',
};
document.documentElement.lang = ru ? 'ru' : 'en';
if (ru) for (const element of document.querySelectorAll('[data-text]')) {
  element.textContent = text[element.dataset.text];
}
const $ = selector => document.querySelector(selector);
let remote, timer, version = 0;
const controls = document.querySelectorAll('#remote button');
for (const button of controls) {
  if (button.value !== '0') {
    button.textContent = button.value + (ru ? ' мин' : ' min');
    button.ariaLabel = text.pause + ' ' + button.textContent;
  }
  button.onclick = () => refresh(Number(button.value));
}

function duration(seconds) {
  const min = Math.floor(seconds / 60);
  return min + ':' + String(seconds % 60).padStart(2, '0');
}

async function refresh(minutes) {
  clearTimeout(timer);
  const epoch = ++version;
  if (!remote || document.hidden) return;
  if (minutes !== undefined) controls.forEach(button => button.disabled = true);
  try {
    const state = await dashboard(remote, minutes);
    if (epoch !== version) return;
    const paused = state.paused_until > state.now;
    $('#budget').textContent = paused ?
      text.paused + ' · ' + duration(state.paused_until - state.now) :
      text.left + ' · ' + duration(state.remaining_seconds);
    $('#presets').hidden = paused;
    $('#resume').hidden = !paused;
    controls.forEach(button => button.disabled = false);
  } catch (error) {
    if (epoch !== version) return;
    $('#budget').textContent = text[error.message] || text.network;
    controls.forEach(button => button.disabled = true);
  } finally {
    if (epoch === version) timer = setTimeout(refresh, 2000);
  }
}
document.addEventListener('visibilitychange', () => refresh());

function render(config) {
  $('#status').textContent = config ? text.linked : text.unlinked;
  $('#status').classList.toggle('linked', Boolean(config));
  $('#host').textContent = config?.origin || text.prompt;
  $('#open').href = config?.origin || DEFAULT_ORIGIN;
  remote = config && !isDashboard(config.origin) ? config : null;
  $('#remote').hidden = !remote;
  $('#open').hidden = Boolean(remote);
  $('#origin').value = config?.origin || DEFAULT_ORIGIN;
  $('#token').value = '';
  $('#unlink').hidden = !config;
  $('details').open = !config;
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
    $('details').open = !link;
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
