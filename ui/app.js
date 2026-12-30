'use strict';
const $ = id => document.getElementById(id);
const android = window.TempoAndroid;
const local = 'http://127.0.0.1:38765';
const language = localStorage.getItem('language') || (navigator.language.startsWith('ru') ? 'ru' : 'en');
const ru = language === 'ru';
const labels = {
  manage:['Apps & sites','Приложения и сайты'],
  scope:['Choose what uses your daily time. Once time runs out, only the selected apps and sections are blocked.',
    'Выберите, на что тратить дневной лимит. Когда время закончится, заблокируются только выбранные приложения и разделы.'],
  all:['Entire app','Всё приложение'],off:['No limit','Без лимита'],
  shorts:['Shorts only','Только Shorts'],reels:['Reels only','Только Reels'],
  localApps:['Apps on this computer','Программы на компьютере'],
  more:['Other Android apps','Другие приложения Android'],
  find:['Find an app','Найти приложение'],add:['Add app','Добавить программу'],
  winHelp:['Choose an EXE or type its process name. Touch Grass! minimizes matching windows when time runs out. The file stays on this computer.',
    'Выберите EXE или введите имя процесса. Когда время закончится, Touch Grass! свернёт окно. Файл останется на компьютере.'],
  macHelp:['Enter a macOS bundle ID. Touch Grass! hides the app once time runs out.',
    'Введите идентификатор приложения macOS. Когда время закончится, Touch Grass! скроет приложение.'],
  badApp:['Check the app name. Protected apps cannot be added.','Проверьте имя. Защищённые приложения добавить нельзя.'],
  browse:['Choose an EXE…','Выбрать EXE…'],saveRules:['Save rules','Сохранить правила'],
  savedRules:['Rules saved','Правила сохранены'],
  permissionInfo:['Accessibility lets Touch Grass! detect the current app or short video viewer and return to Home when time runs out. Notification access controls background playback.',
    'Специальные возможности позволяют Touch Grass! определять приложение или раздел коротких видео и возвращать вас на главный экран. Доступ к уведомлениям нужен для фонового плеера.'],
  setupAndroid:['Permissions & background activity','Разрешения и работа в фоне'],
  accessibility:['Set up app blocking','Настроить блокировку приложений'],
  noRules:['No apps selected','Ничего не выбрано'],
  maxApps:['Too many apps selected. Remove a few and try again.','Слишком много приложений. Уберите несколько из списка.'],
  settings:['Settings','Настройки'], remaining:['Remaining today','Осталось сегодня'],
  daily:['Daily limit','Лимит на день'], pause:['Pause limit','Пауза'], resume:['Resume limit','Вернуть лимит'],
  devices:['Devices','Устройства'], connect:['Connect a device','Подключить устройство'],
  first:['Link your browser or phone','Подключить браузер или телефон'],
  grant:['Allow notification access','Разрешить доступ к уведомлениям'],
  minutes:['Minutes per day','Минут в день'], save:['Save limit','Сохранить лимит'],
  language:['Language','Язык'], back:['Back','Назад'],
  basis:['The budget resets at midnight on the host. Playing on two devices uses two minutes per minute. Pausing the limit stops counting everywhere.',
    'Лимит обновляется в полночь по времени сервера. За минуту просмотра на двух устройствах спишутся две минуты. Пауза останавливает отсчёт на всех устройствах.'],
  privacy:['The host stores usage totals, device labels and selected app IDs. Video titles, screen contents and browsing history stay on your device.',
    'Сервер хранит расход, имена устройств и идентификаторы выбранных программ. Названия видео, содержимое экрана и история просмотров остаются на устройстве.'],
  browser:['This browser','Этот браузер'],
  install:['Load the unpacked Touch Grass! extension in Chrome or Edge, refresh this page, then link it here.',
    'Загрузите распакованное расширение Touch Grass! в Chrome или Edge, обновите страницу и подключите браузер.'],
  link:['Link this browser','Подключить браузер'], linked:['Browser linked','Браузер подключён'],
  missing:['Install the extension and reload this page.','Установите расширение и обновите страницу.'],
  adb:['Connect your phone and run adb reverse tcp:38765 tcp:38767. Start pairing here, then tap “Pair via USB” on the phone within 90 seconds.',
    'Подключите телефон и выполните adb reverse tcp:38765 tcp:38767. Начните подключение и в течение 90 секунд нажмите «Подключить по USB» на телефоне.'],
  arm:['Start USB pairing','Начать подключение по USB'], ready:['Ready for 90 seconds','Готово к подключению на 90 секунд'],
  other:['Another computer or phone','Другой компьютер или телефон'],
  remote:['Use a private HTTPS address for port 38766 and this secret key. Anyone with the key can change your limit.',
    'Используйте личный HTTPS-адрес для порта 38766 и секретный ключ. Владелец ключа сможет менять лимит.'],
  copy:['Copy secret key','Скопировать секретный ключ'], copied:['Key copied','Ключ скопирован'],
  cable:['Connect to your computer and start USB pairing in the Touch Grass! dashboard. The cable must stay connected.',
    'Подсоедините кабель и начните подключение по USB в Touch Grass! на компьютере. Кабель должен оставаться подключённым.'],
  usb:['Pair via USB','Подключить по USB'], access:['Notification access','Доступ к уведомлениям'],
  disconnect:['Disconnect this phone','Отключить телефон'], origin:['Host address','Адрес сервера'], token:['Secret key','Секретный ключ'],
  listener:['To pause YouTube, Touch Grass! needs notification access for media sessions. It ignores notification content.',
    'Чтобы останавливать YouTube, Touch Grass! нужен доступ к уведомлениям для управления плеером. Приложение не читает текст уведомлений.'],
  synced:['Synced','На связи'], offline:['Offline','Нет связи'], blocked:['Limit reached','Лимит исчерпан'],
  paused:['On a break','Пауза'], pauseLeft:['Break remaining','До конца паузы'], used:['used','потрачено'],
  playing:['Playing','Воспроизведение'], idle:['Idle','Ожидание'], seen:['Last seen','Последний раз'],
  pairError:['Start pairing on the computer and check the cable.','Начните подключение на компьютере и проверьте кабель.'],
  noAuth:['Check the secret key.','Проверьте секретный ключ.'], error:['Cannot reach the host. Check your connection.','Нет связи с компьютером. Проверьте подключение.'],
  min:['min','мин'], hour:['h','ч'], second:['s','с'], changed:['Limit saved','Лимит сохранён'],
  unpaired:['Not linked','Не подключено'], thisPhone:['This phone','Этот телефон'],
  prompt:['Open notification access and enable Touch Grass! to control YouTube.','Откройте доступ к уведомлениям и разрешите Touch Grass! управлять YouTube.']
};
const t = key => labels[key][ru ? 1 : 0];
document.documentElement.lang = language;
document.querySelectorAll('[data-t]').forEach(node => node.textContent = t(node.dataset.t));
document.querySelectorAll('[data-label]').forEach(node => {
  node.title = t(node.dataset.label);
  node.setAttribute('aria-label', node.title);
});
$('language').value = language;
$('language').onchange = e => { localStorage.setItem('language',e.target.value); location.reload(); };

for(let i=0; i<60; i++) {
  const tick = document.createElementNS('http://www.w3.org/2000/svg','path');
  tick.setAttribute('d', i%5 ? 'M125 25v3' : 'M125 25v7');
  if(i%5 === 0) tick.setAttribute('class','major');
  tick.setAttribute('transform','rotate(' + (6*i) + ' 125 125)');
  $('ticks').append(tick);
}

let key, state, timer, lastError, lastFetch=0, seq=0, latest=0, page='';
const pending = new Map();
const phone = () => android && JSON.parse(android.status());
function toast(message) {
  clearTimeout(timer);
  $('toast').hidden = false;
  $('toast').textContent = message;
  timer = setTimeout(()=> $('toast').hidden = true, 3800);
}
function status(kind,label) {
  $('status').className = 'status ' + kind;
  $('stateLabel').textContent = label;
}
function show(next='') {
  const info = phone();
  if (info && !info.connected && next==='') next='pairing';
  page=next;
  $('home').hidden = !!next;
  $('panel').hidden = !next;
  for (const id of ['prefs','limits','pairing','rules']) $(id).hidden = next!==id;
  $('panelTitle').textContent = next ? t({prefs:'settings',limits:'daily',pairing:'connect',rules:'manage'}[next]) : '';
  $('setupAndroid').hidden = !android?.openSetup;
  $('settings').hidden = next==='prefs';
  $('close').hidden = !!info && !info.connected && next==='pairing';
  $('goLimits').hidden = !state;
  $('goRules').hidden = !state?.rules;
  if (next==='limits') $('minutes').value = Math.max(1,Math.ceil(state.limit_seconds/60));
  $('desktop').hidden = !!info;
  $('mobile').hidden = !info;
  if(info) {
    $('linked').hidden = !info.connected;
    $('unlinked').hidden = info.connected;
    $('endpoint').textContent = info.origin;
    if(!info.connected) status('', t('unpaired'));
  }
}
function formatClock(s) {
  const pad = x => String(x).padStart(2,'0');
  const h = Math.floor(s/3600);
  return (h ? h+':' : '') + pad(Math.floor(s/60)%60) + ':' + pad(s%60);
}
function duration(s) {
  const out=[];
  if(s>=3600) out.push(Math.floor(s/3600)+' '+t('hour'));
  if(s>=60 && Math.floor(s/60)%60) out.push(Math.floor(s/60)%60+' '+t('min'));
  if(s<60 || (s<3600 && s%60)) out.push((s%60)+' '+t('second'));
  return out.join(' ');
}
function renderDevices(s, info) {
  const cards = s.devices.slice().sort((a,b)=>b.used_seconds-a.used_seconds || b.last_seen-a.last_seen);
  if (info && !cards.some(d=>d.device_id===info.deviceId)) {
    cards.push({device_id:info.deviceId, name:'Android', used_seconds:0, last_seen:s.now});
  }
  $('empty').hidden = cards.length>0;
  $('devices').replaceChildren(...cards.map(d=>{
    const row=document.createElement('div');
    const mobile=/android|phone/i.test(d.name);
    row.className='device row'+(d.active?' playing':'');
    row.innerHTML='<span class="square"><svg><use href="#'+(mobile?'phone':'computer')+'"/></svg></span>'+
      '<span class="grow"><b></b><small><i></i><span></span></small></span><span></span>';
    row.querySelector('b').textContent=info && d.device_id===info.deviceId ? t('thisPhone') : d.name;
    const desc=d.active ? t('playing') : (s.now-d.last_seen<30 ? t('idle') :
      t('seen')+' '+new Date(d.last_seen*1000).toLocaleString(language,{day:'numeric', month:'short',hour:'2-digit',minute:'2-digit'}));
    row.querySelector('small span').textContent=desc;
    row.lastElementChild.textContent=duration(d.used_seconds);
    return row;
  }));
}
function render(s) {
  state=s;
  const info=phone();
  const pause=Math.max(0,(s.paused_until||0)-s.now);
  const mode=pause?'paused':s.blocked?'blocked':'online';
  status(mode, t(mode==='online'?'synced':mode));
  $('date').textContent = new Date(s.day+'T12:00:00').toLocaleDateString(language,{weekday:'short',month:'short',day:'numeric'});
  $('home').className=mode;
  $('remainingLabel').textContent=t(pause?'pauseLeft':'remaining');
  $('remaining').textContent=formatClock(pause||s.remaining_seconds);
  $('remaining').classList.toggle('long', $('remaining').textContent.length>5);
  $('used').textContent=duration(s.used_seconds)+' '+t('used');
  const fraction = s.remaining_seconds/s.limit_seconds;
  const arc=document.querySelector('.arc');
  arc.style.strokeDasharray=(fraction*1000)+' 1000';
  arc.style.opacity=fraction?1:0;
  $('allowance').textContent=duration(s.limit_seconds);
  $('presets').hidden=!!pause;
  $('resume').hidden=!pause;
  $('pauseLabel').textContent=t(pause?'paused':'pause');
  $('permission').hidden=!info || info.permission || s.rules?.youtube!=='all';
  $('accessibility').hidden=!info || info.accessibility || !android.openAccessibility;
  $('enableApp').hidden=!info || info.accessibility || !android.openAccessibility;
  $('manage').disabled=!s.rules;
  $('goRules').hidden=!s.rules;
  if(s.rules) renderSummary(s.rules);
  $('edit').disabled=false;
  $('goLimits').hidden=false;
  renderDevices(s,info);
}
window.tempoReply=(id,code,data)=>{
  const reply=pending.get(id);
  if(reply) { pending.delete(id); reply({code,data}); }
};
async function request(path,body) {
  const method=body ? 'POST':'GET';
  let code,data;
  if(android) {
    const id=String(++seq);
    ({code,data}=await new Promise(resolve=>{
      pending.set(id,resolve);
      android.request(id,method,'/api/'+path,body?JSON.stringify(body):'');
    }));
  } else {
    if(!key) {
      const init=await fetch('/api/bootstrap',{headers:{'X-Tempo-Dashboard':'1'},redirect:'error'});
      if(!init.ok) throw Error();
      key=(await init.json()).token;
    }
    const res=await fetch('/api/'+path,{method,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:body && JSON.stringify(body),redirect:'error',cache:'no-store'});
    code=res.status;
    if(res.ok) data=await res.json();
  }
  if(code!==200) {
    if(!android && code===401) key=null;
    throw Error(code===401 ? 'noAuth':'error');
  }
  return data;
}
async function refresh(path='state',body) {
  if(android && !phone().connected) return false;
  const id=++latest;
  try {
    const data=await request(path,body);
    if(id===latest) { render(data); lastError=''; }
    return true;
  } catch(e) {
    if(id===latest) {
      status('',t('offline'));
      const label=e.message==='noAuth'?'noAuth':'error';
      if(lastError!==label || body) toast(t(label));
      lastError=label;
    }
    return false;
  }
}
async function poll() {
  clearTimeout(lastFetch);
  if(!document.hidden) await refresh();
  clearTimeout(lastFetch);
  lastFetch=setTimeout(poll,document.hidden?6000:state && (state.paused_until || state.devices.some(d=>d.active))?1000:2400);
}
$('settings').onclick=()=>show('prefs');
$('setupAndroid').onclick=()=>android.openSetup();
$('close').onclick=()=>show();
$('connect').onclick=$('empty').onclick=$('goDevices').onclick=()=>show('pairing');
$('edit').disabled=true;
$('manage').disabled=true;
const services={youtube:'YouTube',instagram:'Instagram',tiktok:'TikTok'};
let desktopConfig, selectedPc = new Set(), selectedPhone = new Set(), phoneList=[];
function renderSummary(rules) {
  const active=Object.entries(services).filter(([id])=>rules[id]!=='off')
    .map(([id,name])=>rules[id]==='shorts'?'Shorts':rules[id]==='reels'?'Reels':name);
  const extra=rules.apps.length+(desktopConfig?.apps.length||0);
  if(extra) active.push('+'+extra);
  $('summary').textContent=active.join(' · ') || t('noRules');
}
function renderLocalApps() {
  $('pcList').replaceChildren(...Array.from(selectedPc,name=>{
    const item=document.createElement('div'), label=document.createElement('span');
    const remove=document.createElement('button');
    item.className='row';
    label.textContent=name;
    remove.type='button';
    remove.textContent='×';
    remove.ariaLabel=(ru?'Убрать ':'Remove ')+name;
    remove.onclick=()=>{selectedPc.delete(name);renderLocalApps();};
    item.append(label,remove);
    return item;
  }));
}
function addProgram(){
  const name=$('executable').value.trim().toLowerCase();
  if(!name)return;
  if((desktopConfig.os==='windows' && !name.endsWith('.exe')) || !name.includes('.')){
    toast(t('badApp'));return;
  }
  selectedPc.add(name);
  $('executable').value='';
  renderLocalApps();
}
function renderPhoneChoices(){
  const term=$('filter').value.toLowerCase();
  $('appList').replaceChildren(...phoneList.filter(app=>app.name.toLowerCase().includes(term)).map(app=>{
    const row=document.createElement('label'), box=document.createElement('input');
    row.className='row';
    box.type='checkbox';
    box.checked=selectedPhone.has(app.id);
    box.onchange=()=>{ if(box.checked) selectedPhone.add(app.id);else selectedPhone.delete(app.id); };
    row.append(box,document.createTextNode(app.name));
    return row;
  }));
}
async function openRules(){
  if(!state?.rules) return;
  const rules=state.rules;
  for(const id of Object.keys(services)) $(id).value=rules[id];
  $('pcRules').hidden=true;
  $('phoneRules').hidden=true;
  selectedPhone=new Set(rules.apps);
  if(android && android.launchableApps) {
    $('phoneRules').hidden=false;
    $('filter').value='';
    $('filter').placeholder=t('find');
    phoneList=JSON.parse(android.launchableApps());
    phoneList.sort((a,b)=>Number(selectedPhone.has(b.id))-Number(selectedPhone.has(a.id)));
    renderPhoneChoices();
  } else if(!android) {
    try {desktopConfig=await request('desktop');}
    catch {toast(t('error'));return;}
    selectedPc=new Set(desktopConfig.apps);
    const win=desktopConfig.os==='windows';
    $('pcRules').hidden=!win && desktopConfig.os!=='macos';
    $('browse').hidden=!win;
    $('pcHelp').textContent=t(win?'winHelp':'macHelp');
    $('executable').value='';
    $('executable').placeholder=win?'Example.exe':'com.example.app';
    renderLocalApps();
  }
  show('rules');
}
$('goRules').onclick=$('manage').onclick=openRules;
$('enableApp').onclick=$('accessibility').onclick=()=>android.openAccessibility();
$('filter').oninput=renderPhoneChoices;
$('browse').onclick=()=>$('pickFile').click();
$('pickFile').onchange=e=>{
  $('executable').value=e.target.files[0]?.name||'';
  e.target.value='';
  addProgram();
};
$('addApp').onclick=addProgram;
$('executable').onkeydown=e=>{ if(e.key==='Enter'){e.preventDefault();addProgram();} };
$('rules').onsubmit=async e=>{
  e.preventDefault();
  const rules={apps:android?[...selectedPhone]:state.rules.apps};
  for(const id of Object.keys(services)) rules[id]=$(id).value;
  if(rules.apps.length>64 || JSON.stringify(rules).length>4096 || selectedPc.size>64) return toast(t('maxApps'));
  if(!android && desktopConfig) {
    if($('executable').value.trim()) {addProgram();if($('executable').value.trim())return;}
    const apps=[...selectedPc];
    if(JSON.stringify(apps)!==JSON.stringify(desktopConfig.apps)){
      try {await request('desktop',{apps});desktopConfig.apps=apps;}
      catch {toast(t('badApp'));return;}
    }
  }
  if(await refresh('rules',rules)){show();toast(t('savedRules'));}
};
$('edit').onclick=$('goLimits').onclick=()=>{ if(state) show('limits'); };
document.addEventListener('keydown',e=>{ if(e.key==='Escape') show(); });
$('choices').onclick=e=>{if(e.target.tagName==='BUTTON') $('minutes').value=e.target.textContent;};
$('limits').onsubmit=async e=>{
  e.preventDefault();
  if(await refresh('limit',{limit_seconds:60*Number($('minutes').value)})) {show();toast(t('changed'));}
};
document.querySelectorAll('[data-pause]').forEach(btn=>{
  const minutes=Number(btn.dataset.pause);
  if(minutes) btn.textContent=minutes+' '+t('min');
  btn.onclick=()=>refresh('pause',{minutes});
});

let timeout;
window.addEventListener('message',e=>{
  if(e.source!==window || e.origin!==location.origin || e.data?.type!=='tempo:linked') return;
  clearTimeout(timeout);
  if(e.data.ok) { show(); toast(t('linked')); poll(); } else toast(t('missing'));
});
$('link').onclick=async()=>{
  if(!key && !await refresh()) return;
  window.postMessage({type:'tempo:link',origin:location.origin,token:key},location.origin);
  clearTimeout(timeout);
  timeout=setTimeout(()=>toast(t('missing')),3200);
};
$('arm').onclick=async()=>{
  try {await request('pair',{});toast(t('ready'));}
  catch {toast(t('error'));}
};
$('copy').onclick=async()=>{
  try {
    if(!key && !await refresh()) return;
    await navigator.clipboard.writeText(key);
    toast(t('copied'));
  } catch {toast(t('error'));}
};
$('permission').onclick=$('access').onclick=()=>android.openSettings();
async function save(origin,token) {
  const err=android.setup(origin,token);
  if(err) return toast(err);
  $('token').value='';
  show();
  if(await refresh()) {
    if(!phone().permission) toast(t('prompt'));
  } else show('pairing');
}
$('usb').onclick=async()=>{
  try {const response=await request('usb'); await save(local,response.token);}
  catch {toast(t('pairError'));}
};
$('login').onsubmit=e=>{ e.preventDefault();save($('origin').value.trim(),$('token').value.trim()); };
$('disconnect').onclick=()=>{
  android.disconnect();
  ++latest;
  state=null;
  show('pairing');
};
window.addEventListener('focus',poll);
document.addEventListener('visibilitychange',poll);
show();
if(!android)request('desktop').then(config=>{desktopConfig=config;if(state?.rules)renderSummary(state.rules);}).catch(()=>{});
poll();
