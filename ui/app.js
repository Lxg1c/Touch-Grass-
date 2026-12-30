'use strict';
const $ = id => document.getElementById(id);
const android = window.TempoAndroid;
const local = 'http://127.0.0.1:38765';
const locales = ['en','ru','es','de'];
const labels = {
  nativeSites:["Website blocking in the app","Блокировка сайтов в приложении","Bloqueo web desde la app","Websites in der App sperren"],
  extensionTitle:["Optional extension","Расширение по желанию","Extensión opcional","Optionale Erweiterung"],
  nativeOn:["Desktop app · Site limits on","Приложение · Лимиты сайтов включены","App de escritorio · Límites activos","Desktop-App · Weblimits aktiv"],
  nativeStart:["Enable without an extension","Включить без расширения","Activar sin extensión","Ohne Erweiterung aktivieren"],
  nativeStop:["Turn off website blocking in the app","Отключить блокировку сайтов в приложении","Desactivar bloqueo web en la app","Websperre der App ausschalten"],
  nativeWin:["In Chrome, Edge, Brave, Vivaldi, Opera and Firefox, the app checks the active page address and feed links when available. It covers blocked pages and clips locally without saving addresses or titles.","В Chrome, Edge, Brave, Vivaldi, Opera и Firefox приложение проверяет адрес активной страницы и ссылки в ленте, если они доступны. Закрывает запрещённые страницы и ролики заглушками. Адреса и заголовки не сохраняются.","En Chrome, Edge, Brave, Vivaldi, Opera y Firefox, la app comprueba la dirección de la página activa y los enlaces del feed si están disponibles. Cubre las páginas y los vídeos bloqueados sin guardar direcciones ni títulos.","In Chrome, Edge, Brave, Vivaldi, Opera und Firefox prüft die App die Adresse der aktiven Seite und Links im Feed, sofern verfügbar. Sie verdeckt gesperrte Seiten und Clips, ohne Adressen oder Titel zu speichern."],
  nativeMac:["With Accessibility access, the app checks the active browser page locally and hides the browser at the limit. Background audio may continue.","С разрешением «Универсальный доступ» приложение проверяет активную страницу и скрывает браузер при блокировке. Звук в фоне может продолжаться.","Con permiso de Accesibilidad, la app comprueba la página activa y oculta el navegador al alcanzar el límite. El audio puede continuar.","Mit Bedienungshilfen prüft die App die aktive Seite lokal und blendet den Browser beim Limit aus. Ton kann weiterlaufen."],
  nativePermission:["Allow Accessibility in macOS, then reload","Разрешите универсальный доступ в macOS и обновите страницу","Permite Accesibilidad en macOS y recarga","Bedienungshilfen in macOS erlauben und neu laden"],
  manage:["Apps & sites","Приложения и сайты","Apps y sitios","Apps und Websites"],
  scope:["Choose what shares the daily timer. You can always block short videos separately.","Выберите, на что тратить общее время. Короткие ролики можно запретить отдельно.","Elige qué usa el tiempo compartido. Puedes bloquear los vídeos cortos por separado.","Wähle, was zum gemeinsamen Limit zählt. Kurzvideos kannst du separat sperren."],
  timedApp:["Daily timer","По таймеру","Por tiempo","Tageslimit"],
  shortsTimer:["Time Shorts only","Таймер для Shorts","Solo Shorts","Nur Shorts"],
  reelsTimer:["Time Reels only","Таймер для Reels","Solo Reels","Nur Reels"],
  denyApp:["Always block","Запретить всегда","Bloquear siempre","Immer sperren"],
  denyShorts:["Always block Shorts","Всегда закрывать Shorts","Bloquear siempre Shorts","Shorts immer sperren"],
  denyReels:["Always block Reels","Всегда закрывать Reels","Bloquear siempre Reels","Reels immer sperren"],
  chromeGuard:["Apply rules in Chrome","Применять правила в Chrome","Aplicar reglas en Chrome","Regeln in Chrome anwenden"],
  otherBrowsersGuard:["Apply rules in other browsers","Применять правила в других браузерах","Aplicar reglas en otros navegadores","Regeln in anderen Browsern anwenden"],
  browserGuardHelp:["Changes apply immediately on this phone. With Accessibility permission, the app checks visible addresses without saving them. Site detection varies by browser.","Изменения действуют сразу на этом телефоне. С доступом к спецвозможностям приложение проверяет видимый адрес без сохранения. Распознавание сайтов зависит от браузера.","Los cambios se aplican al instante en este teléfono. Con permiso de Accesibilidad, la app comprueba las direcciones visibles sin guardarlas. La detección de sitios depende del navegador.","Änderungen gelten sofort auf diesem Handy. Mit Zugriff auf die Bedienungshilfen prüft die App sichtbare Adressen, ohne sie zu speichern. Die Erkennung von Websites hängt vom Browser ab."],
  lockHint:["A break pauses the timer. Individual permanent blocks stay on until you turn them off.","Пауза останавливает таймер. Отдельные постоянные запреты действуют, пока вы их не выключите.","Una pausa detiene el temporizador. Los bloqueos permanentes individuales siguen activos.","Pausen stoppen den Timer. Einzelne Dauersperren bleiben aktiv, bis du sie ausschaltest."],
  all:["Entire app","Всё приложение","Toda la app","Ganze App"],
  off:["No limit","Без лимита","Sin límite","Kein Limit"],
  shorts:["Shorts only","Только Shorts","Solo Shorts","Nur Shorts"],
  reels:["Reels only","Только Reels","Solo Reels","Nur Reels"],
  localApps:["Apps on this computer","Программы на компьютере","Apps de este equipo","Apps auf diesem Computer"],
  more:["Other Android apps","Другие приложения Android","Otras apps de Android","Weitere Android-Apps"],
  find:["Find an app","Найти приложение","Buscar una app","App suchen"],
  add:["Add an app","Добавить программу","Añadir una app","App hinzufügen"],
  remove:["Remove","Убрать","Quitar","Entfernen"],
  winHelp:["Select an EXE or type its process name. Blocked windows are minimized. The file stays on this computer.","Выберите EXE или введите имя процесса. При блокировке окно свернётся. Файл останется на компьютере.","Elige un EXE o escribe el proceso. Las ventanas bloqueadas se minimizan. El archivo queda en tu equipo.","Wähle eine EXE oder gib den Prozessnamen ein. Gesperrte Fenster werden minimiert. Die Datei bleibt lokal."],
  macHelp:["Enter a macOS bundle ID. Blocked apps are hidden.","Введите идентификатор приложения macOS. При блокировке окно скроется.","Introduce el identificador de macOS. Las apps bloqueadas se ocultan.","Gib eine macOS-Bundle-ID ein. Gesperrte Apps werden ausgeblendet."],
  badApp:["Check the name. System tools cannot be added.","Проверьте имя. Системные приложения добавить нельзя.","Comprueba el nombre. No se admiten apps del sistema.","Prüfe den Namen. System-Apps sind ausgeschlossen."],
  browse:["Choose an EXE…","Выбрать EXE…","Elegir un EXE…","EXE auswählen…"],
  saveRules:["Save rules","Сохранить правила","Guardar reglas","Regeln speichern"],
  savedRules:["Rules saved","Правила сохранены","Reglas guardadas","Regeln gespeichert"],
  setupAndroid:["Phone protection","Защита телефона","Protección del móvil","Schutz auf dem Handy"],
  noRules:["No apps selected","Ничего не выбрано","Ninguna app elegida","Keine Apps gewählt"],
  maxApps:["Too many apps. Remove some and try again.","Слишком много приложений. Уберите несколько из списка.","Hay demasiadas apps. Quita algunas.","Zu viele Apps. Entferne einige."],
  settings:["Settings","Настройки","Ajustes","Einstellungen"],
  remaining:["Remaining today","Осталось сегодня","Tiempo restante","Heute übrig"],
  daily:["Daily limit","Лимит на день","Límite diario","Tageslimit"],
  pause:["Pause limit","Пауза","Pausar el límite","Limit pausieren"],
  resume:["Resume limit","Вернуть лимит","Reanudar límite","Pause beenden"],
  devices:["Devices","Устройства","Dispositivos","Geräte"],
  connect:["Connect a device","Подключить устройство","Conectar dispositivo","Gerät verbinden"],
  first:["Link your browser or phone","Подключить браузер или телефон","Conecta el navegador o móvil","Browser oder Handy verbinden"],
  minutes:["Minutes per day","Минут в день","Minutos al día","Minuten pro Tag"],
  save:["Save limit","Сохранить лимит","Guardar límite","Limit speichern"],
  language:["Language","Язык","Idioma","Sprache"],
  back:["Back","Назад","Volver","Zurück"],
  basis:["The timer resets at midnight on your computer. Each active device spends time. Changing the limit keeps today’s usage.","В полночь по времени компьютера отсчёт начнётся заново. Время списывается за каждое активное устройство. При смене лимита расход за день сохраняется.","El tiempo se reinicia a medianoche en el ordenador. Cada dispositivo activo consume tiempo. Cambiar el límite conserva el uso de hoy.","Der Timer startet um Mitternacht am Computer neu. Jedes aktive Gerät verbraucht Zeit. Änderungen behalten den heutigen Verbrauch bei."],
  privacy:["Your computer stores device names, time used and selected app IDs. Your browsing history and messages stay private.","На компьютере хранятся имена устройств, расход времени и выбранные приложения. История просмотров и сообщения не передаются.","El ordenador guarda nombres, tiempo e identificadores de las apps elegidas. No recibe tu historial ni mensajes.","Der Computer speichert Gerätenamen, Nutzungszeit und gewählte App-IDs. Verlauf und Nachrichten bleiben privat."],
  browser:["This browser","Этот браузер","Este navegador","Dieser Browser"],
  install:["The extension works on its own for websites, including background players and identifiable Reels in the feed. To share time with this app, install it and link the browser.","Расширение может работать отдельно для сайтов, фоновых плееров и распознанных Reels в ленте. Для общего лимита с приложением подключите расширение к этой панели.","La extensión también funciona sola para sitios web, reproductores en segundo plano y Reels identificables. Vincúlala para compartir el límite.","Die Erweiterung funktioniert allein für Websites, Hintergrundplayer und erkennbare Reels. Verknüpfe sie für ein gemeinsames Limit."],
  link:["Link this browser","Подключить браузер","Vincular navegador","Browser verbinden"],
  linked:["Browser linked","Браузер подключён","Navegador vinculado","Browser verbunden"],
  missing:["Install the extension and reload this page.","Установите расширение и обновите страницу.","Instala la extensión y recarga esta página.","Installiere die Erweiterung und lade die Seite neu."],
  adb:["Connect the phone and run adb reverse tcp:38765 tcp:38767. Start pairing here, then tap “Pair via USB” on the phone within 90 seconds.","Подключите телефон и выполните adb reverse tcp:38765 tcp:38767. Начните подключение и в течение 90 секунд нажмите «Подключить по USB» на телефоне.","Conecta el móvil y ejecuta adb reverse tcp:38765 tcp:38767. Inicia el enlace aquí y pulsa «Vincular por USB» en el móvil en 90 segundos.","Verbinde dein Handy und führe adb reverse tcp:38765 tcp:38767 aus. Starte die Kopplung hier und tippe innerhalb von 90 Sekunden am Handy auf „Per USB koppeln“."],
  arm:["Start USB pairing","Начать подключение по USB","Iniciar enlace USB","USB-Kopplung starten"],
  ready:["Ready for 90 seconds","Готово к подключению на 90 секунд","Disponible durante 90 segundos","90 Sekunden verfügbar"],
  other:["Another computer or phone","Другой компьютер или телефон","Otro equipo o móvil","Weiteres Gerät"],
  remote:["Use a private HTTPS address for port 38766 and this secret key. Anyone with the key can change your limit.","Используйте личный HTTPS-адрес для порта 38766 и секретный ключ. Владелец ключа сможет менять лимит.","Usa una dirección privada HTTPS del puerto 38766 y esta clave. Quien tenga la clave puede cambiar el límite.","Nutze eine private HTTPS-Adresse für Port 38766 und diesen Schlüssel. Wer ihn besitzt, kann dein Limit ändern."],
  copy:["Copy secret key","Скопировать секретный ключ","Copiar clave secreta","Schlüssel kopieren"],
  copied:["Key copied","Ключ скопирован","Clave copiada","Schlüssel kopiert"],
  cable:["Connect to your computer and start USB pairing there. Keep the cable connected.","Подключите кабель и начните подключение по USB на компьютере. Кабель должен оставаться подключённым.","Conecta el cable e inicia el enlace USB en el ordenador. Mantén el cable conectado.","Schließe dein Handy an und starte die USB-Kopplung am Computer. Lass das Kabel angeschlossen."],
  usb:["Pair via USB","Подключить по USB","Vincular por USB","Per USB koppeln"],
  disconnect:["Disconnect this phone","Отключить телефон","Desconectar este móvil","Handy trennen"],
  origin:["Host address","Адрес сервера","Dirección del servidor","Serveradresse"],
  token:["Secret key","Секретный ключ","Clave secreta","Geheimer Schlüssel"],
  synced:["Synced","На связи","Conectado","Verbunden"],
  offline:["Offline","Нет связи","Sin conexión","Offline"],
  blocked:["Limit reached","Лимит исчерпан","Sin tiempo","Zeit vorbei"],
  paused:["On a break","Пауза","En pausa","Pausiert"],
  pauseLeft:["Break remaining","До конца паузы","Pausa restante","Restpause"],
  used:["used","потрачено","de uso","genutzt"],
  playing:["Active","Активно","Activo","Aktiv"],
  idle:["Idle","Ожидание","En espera","Inaktiv"],
  seen:["Last seen","Последняя связь","Última conexión","Zuletzt online"],
  pairError:["Start pairing on the computer and check the cable.","Начните подключение на компьютере и проверьте кабель.","Inicia el enlace en el ordenador y comprueba el cable.","Starte die Kopplung am Computer und prüfe das Kabel."],
  noAuth:["Check the secret key.","Проверьте секретный ключ.","Comprueba la clave secreta.","Prüfe den Schlüssel."],
  error:["Cannot reach the host. Check your connection.","Нет связи с компьютером. Проверьте подключение.","No se puede conectar al ordenador.","Keine Verbindung zum Computer."],
  min:["min","мин","min","Min."],
  hour:["h","ч","h","Std."],
  second:["s","с","s","Sek."],
  changed:["Limit saved","Лимит сохранён","Límite guardado","Limit gespeichert"],
  unpaired:["Not linked","Не подключено","Sin vincular","Nicht verbunden"],
  thisPhone:["This phone","Этот телефон","Este móvil","Dieses Handy"],
  timed:["Daily timer","По времени","Por tiempo","Mit Timer"],
  always:["Always block","Блокировать всегда","Bloquear siempre","Immer sperren"],
  alwaysHelp:["Block selected apps and sections immediately, even after midnight. You can take a break or switch back to the timer. Today’s usage will be kept.","Выбранные приложения и разделы будут заблокированы сразу, в том числе после полуночи. Можно взять паузу или вернуть таймер. Расход за день сохранится.","Bloquea las apps y secciones elegidas incluso después de medianoche. Puedes hacer una pausa o volver al temporizador. Se conserva el uso de hoy.","Sperrt die gewählten Apps und Bereiche sofort, auch über Mitternacht hinaus. Pausen bleiben verfügbar. Beim Zurückwechseln bleibt die heutige Nutzung erhalten."],
  alwaysState:["Always blocked","Блокировка","Bloqueado","Gesperrt"],
  untilChange:["Until you turn it off","До отключения","Hasta desactivarlo","Bis zur Freigabe"],
  needLink:["Extension · Separate timer. Link to share time.","Расширение · Отдельный таймер. Подключить к общему","Extensión · Temporizador propio. Vincular para compartir.","Erweiterung · Eigener Timer. Zum Teilen verknüpfen."],
  extActive:["Website blocking is connected","Блокировка сайтов подключена","Bloqueo de sitios conectado","Websiteschutz verbunden"],
  appLock:["App blocking","Блокировка приложений","Bloqueo de apps","App-Sperre"],
  background:["Background YouTube","YouTube в фоне","YouTube en segundo plano","YouTube im Hintergrund"],
  running:["Running","Работает","En marcha","Aktiv"],
  stopped:["Stopped","Остановлено","Detenido","Gestoppt"],
  disabled:["Off","Выключено","Desactivado","Aus"],
  needsGuard:["App blocking is off","Блокировка не работает","Bloqueo inactivo","App-Sperre inaktiv"],
  needsMedia:["Background player is not monitored","Фоновый плеер не отслеживается","Sin control del reproductor","Hintergrundplayer inaktiv"],
  serviceLost:["Android stopped the service. Tap to restore it.","Android остановил службу. Нажмите, чтобы восстановить её.","Android detuvo el servicio. Toca para restaurarlo.","Android hat den Dienst gestoppt. Tippe zum Wiederherstellen."],
  serviceIntro:["See what to enable and why.","Узнайте, что нужно включить и зачем.","Consulta qué activar y por qué.","Erfahre, was du aktivieren kannst und warum."],
  activeGuard:["Selected apps close when blocked. In Reels mode, active videos in the Instagram feed are covered. Messages are not read.","При блокировке выбранные приложения закрываются. В режиме Reels видео в ленте Instagram скрываются под заглушкой. Сообщения не читаются.","Las apps bloqueadas se cierran. En modo Reels se cubren los vídeos activos del inicio de Instagram. No se leen mensajes.","Gesperrte Apps werden verlassen. Im Reels-Modus werden aktive Videos im Instagram-Feed verdeckt. Nachrichten werden nicht gelesen."],
  startGuard:["Android needs its Accessibility service to recognize selected apps and leave them at the limit. Open Downloaded apps and select Touch Grass!","Чтобы распознать и закрыть выбранное приложение, нужна служба специальных возможностей Android. В разделе «Скачанные приложения» выберите Touch Grass!","El servicio de Accesibilidad reconoce las apps elegidas y sale de ellas al llegar al límite. Selecciona Touch Grass! en Apps descargadas.","Über die Bedienungshilfen kann Android gewählte Apps erkennen und beim Limit verlassen. Wähle unter Installierte Apps den Eintrag Touch Grass!"],
  restoreGuard:["Android stopped the service but left its switch on. Under Downloaded apps, turn Touch Grass! off and on again.","Служба остановлена, хотя переключатель включён. Откройте «Скачанные приложения» → Touch Grass! Выключите и снова включите службу.","Android detuvo el servicio. En Apps descargadas desactiva y vuelve a activar Touch Grass!","Android hat den Dienst gestoppt. Schalte Touch Grass! unter Installierte Apps aus und wieder ein."],
  enable:["Enable","Включить","Activar","Aktivieren"],
  restore:["Restore blocking","Восстановить блокировку","Restaurar bloqueo","Sperre wiederherstellen"],
  mediaHelp:["Notification access lets the app pause YouTube if it keeps playing in the background. Notification text is ignored.","Доступ к уведомлениям нужен, чтобы ставить YouTube на паузу, когда он играет в фоне. Текст уведомлений не читается.","El acceso a notificaciones permite pausar YouTube en segundo plano. No se lee el texto de los avisos.","Der Benachrichtigungszugriff ermöglicht das Pausieren von YouTube im Hintergrund. Benachrichtigungstexte werden ignoriert."],
  restoreMedia:["Turn notification access for Touch Grass! off and on again to reconnect the player.","Чтобы снова подключить плеер, выключите и включите доступ Touch Grass! к уведомлениям.","Desactiva y vuelve a activar el acceso a notificaciones para reconectar el reproductor.","Schalte den Benachrichtigungszugriff aus und wieder ein, um den Player neu zu verbinden."],
  keepRunning:["Keep blocking active","Как избежать остановки","Mantener el bloqueo activo","Unterbrechungen vermeiden"],
  xiaomiHelp:["On HyperOS, lock Touch Grass! in Recents so Clear all leaves it running. In App info choose Power → No restrictions. You can also allow Background autostart under Apps → Permissions.","В HyperOS зажмите карточку Touch Grass! в недавних приложениях и нажмите замок. Тогда очистка памяти пропустит приложение. В «О приложении» выберите «Питание» → «Нет ограничений». При необходимости включите фоновый автозапуск в разделе «Приложения» → «Разрешения».","En HyperOS fija Touch Grass! con el candado de Recientes para evitar el cierre al limpiar la memoria. Elige Batería → Sin restricciones. También puedes habilitar el inicio automático en Apps → Permisos.","Sperre Touch Grass! in der Übersicht der letzten Apps mit dem Schloss, damit HyperOS es beim Aufräumen nicht beendet. Wähle Akku → Keine Einschränkungen. Optional ist der Autostart unter Apps → Berechtigungen verfügbar."],
  powerHelp:["If Android stops the service, check background battery usage in App info.","Если Android останавливает службу, проверьте параметры фоновой работы в настройках батареи приложения.","Si Android detiene el servicio, revisa el uso de batería en segundo plano.","Wenn Android den Dienst stoppt, prüfe die Akkueinstellungen der App."],
  powerAction:["App info","О приложении","Información de la app","App-Info"],
  badPair:["Check the HTTPS address and key.","Проверьте HTTPS-адрес и ключ.","Comprueba la dirección HTTPS y la clave.","Prüfe HTTPS-Adresse und Schlüssel."],
  pausedRule:["The shared break is active. End it to block immediately.","Сейчас действует пауза. Завершите её, чтобы включить блокировку сразу.","Hay una pausa activa. Finalízala para bloquear ahora.","Eine Pause ist aktiv. Beende sie für eine sofortige Sperre."]
};
let stored;
try { stored=localStorage.getItem('language'); } catch {}
let language = [android?.language?.(), stored, navigator.language.split('-')[0], 'en'].find(l=>locales.includes(l));
const t = name => labels[name][locales.indexOf(language)];
function applyLanguage() {
  document.documentElement.lang = language;
  document.querySelectorAll('[data-t]').forEach(node => node.textContent = t(node.dataset.t));
  document.querySelectorAll('[data-label]').forEach(node => {
    node.title = t(node.dataset.label);
    node.setAttribute('aria-label', node.title);
  });
  $('language').value = language;
  if(android?.setLanguage) android.setLanguage(language);
  document.querySelectorAll('[data-pause]').forEach(btn=>{
    if(Number(btn.dataset.pause)) btn.textContent=btn.dataset.pause+' '+t('min');
  });
}
$('language').onchange = e => {
  language=e.target.value;
  try { localStorage.setItem('language',language); } catch {}
  applyLanguage();
  $('toast').hidden=true;
  if(state) render(state);
  show('prefs');
  if(!android) pingBrowser();
};
applyLanguage();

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
let browserLinked, permanent=false;
function pingBrowser(){
  window.postMessage({type:'tempo:ping',language},location.origin);
}
function displayBrowser(){
  if(android) return;
  const connected=browserLinked===true;
  const native=desktopConfig?.sites===true;
  const supported=['windows','macos'].includes(desktopConfig?.os);
  const available=desktopConfig?.available;
  $('nativeControls').hidden=!supported;
  $('nativeHelp').textContent=t(desktopConfig?.os==='macos'?'nativeMac':'nativeWin');
  $('toggleNative').textContent=t(native?'nativeStop':'nativeStart');
  $('toggleNative').classList.toggle('accent',!native);
  $('toggleNative').setAttribute('aria-pressed',String(native));
  $('browserStatus').hidden=false;
  $('browserDetail').textContent=t(connected?'extActive':browserLinked===false?'needLink':native?(available?'nativeOn':'nativePermission'):'nativeStart');
  $('browserStatus').classList.toggle('live',connected || (native && available && browserLinked===undefined));
  $('linkInfo').textContent=t(connected?'linked':browserLinked===false?'needLink':'install');
  $('link').hidden=browserLinked!==false;
}
function protection(info) {
  if(!info) return;
  const guard=info.guardRunning===true, media=info.mediaRunning===true;
  const check=(id,on,granted)=>{
    $(id).textContent=t(on?'running':granted?'stopped':'disabled');
    $(id).classList.toggle('live',on);
  };
  check('appState',guard,info.accessibility);
  check('mediaState',media,info.permission);
  $('guardInfo').textContent=t('appLock')+' · '+$('appState').textContent;
  $('appExplain').textContent=t(guard?'activeGuard':info.accessibility?'restoreGuard':'startGuard');
  $('mediaExplain').textContent=t(!media && info.permission?'restoreMedia':'mediaHelp');
  $('guardAction').textContent=t(info.accessibility?'restore':'enable');
  $('mediaAction').textContent=t(info.permission?'restore':'enable');
  $('guardAction').hidden=guard;
  $('mediaAction').hidden=media;
  $('powerHelp').textContent=t(info.xiaomi?'xiaomiHelp':'powerHelp');
  $('powerAction').hidden=!android.openBattery;
  const rules=state?.rules;
  const needApps=!guard && !!rules && (rules.block_shorts || rules.block_reels || rules.apps.length || Object.keys(services).some(id=>rules[id]!=='off'));
  const needMedia=!media && ['all','always'].includes(rules?.youtube);
  $('health').hidden=!needApps && !needMedia;
  $('healthTitle').textContent=t(needApps?'needsGuard':'needsMedia');
  $('healthInfo').textContent=t((needApps ? info.accessibility : info.permission)?'serviceLost':'serviceIntro');
}
function setMode(always) {
  permanent=always;
  $('timed').setAttribute('aria-pressed',String(!always));
  $('always').setAttribute('aria-pressed',String(always));
  $('timedFields').hidden=always;
  $('minutes').disabled=always;
  $('alwaysHelp').hidden=!always;
  $('alwaysHelp').textContent=t('alwaysHelp')+(state?.paused_until?' '+t('pausedRule'):'');
}
function show(next='') {
  const info = phone();
  if (info && !info.connected && next==='') next='pairing';
  page=next;
  $('home').hidden = !!next;
  $('panel').hidden = !next;
  for (const id of ['prefs','limits','pairing','rules','protection']) $(id).hidden = next!==id;
  $('panelTitle').textContent = next ? t({prefs:'settings',limits:'daily',pairing:'connect',rules:'manage',protection:'setupAndroid'}[next]) : '';
  $('settings').hidden = next==='prefs';
  $('setupAndroid').hidden = !info;
  $('close').hidden = !!info && !info.connected && next==='pairing';
  if (next==='limits') {
    $('minutes').value = Math.max(1,Math.ceil(state.limit_seconds/60));
    setMode(!!state.rules?.always);
  }
  if (next==='rules') {
    $('chromeRow').hidden=typeof android?.setChromeGuard!=='function';
    $('otherBrowsersRow').hidden=typeof android?.setOtherBrowsersGuard!=='function';
    $('browserGuards').hidden=$('chromeRow').hidden && $('otherBrowsersRow').hidden;
    $('chromeGuard').checked=info?.chromeGuard===true;
    $('otherBrowsersGuard').checked=info?.otherBrowsersGuard===true;
  }
  $('desktop').hidden = !!info;
  $('mobile').hidden = !info;
  if(info) {
    $('linked').hidden = !info.connected;
    $('unlinked').hidden = info.connected;
    $('endpoint').textContent = info.origin;
    if(!info.connected) status('', t('unpaired'));
    protection(info);
  } else displayBrowser();
  window.scrollTo(0,0);
}
window.tempoBack=()=>{
  if (!page || (page==='pairing' && !phone()?.connected)) return false;
  show();
  return true;
};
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
  const always=!!s.rules?.always;
  const mode=pause?'paused':s.blocked?'blocked':'online';
  status(mode, t(mode==='online'?'synced':always && !pause?'alwaysState':mode));
  $('date').textContent = new Date(s.day+'T12:00:00').toLocaleDateString(language,{weekday:'short',month:'short',day:'numeric'});
  $('home').className=mode;
  $('remainingLabel').textContent=t(pause?'pauseLeft':always?'always':'remaining');
  $('remaining').textContent=always && !pause?'∞':formatClock(pause||s.remaining_seconds);
  $('remaining').classList.toggle('infinite',always && !pause);
  $('remaining').classList.toggle('long', $('remaining').textContent.length>5);
  $('used').textContent=always && !pause?t('untilChange'):duration(s.used_seconds)+' '+t('used');
  const fraction = always ? 1 : s.remaining_seconds/s.limit_seconds;
  const arc=document.querySelector('.arc');
  arc.style.strokeDasharray=(fraction*1000)+' 1000';
  arc.style.opacity=fraction?1:0;
  $('allowance').textContent=always?'∞':duration(s.limit_seconds);
  $('presets').hidden=!!pause;
  $('resume').hidden=!pause;
  $('pauseLabel').textContent=t(pause?'paused':'pause');
  protection(info);
  displayBrowser();
  $('manage').disabled=!s.rules;
  if(s.rules) renderSummary(s.rules);
  $('edit').disabled=false;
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
$('setupAndroid').onclick=$('health').onclick=()=>show('protection');
$('guardAction').onclick=()=>android.openAccessibility();
$('mediaAction').onclick=()=>android.openSettings();
$('powerAction').onclick=()=>android.openBattery();
$('browserStatus').onclick=()=>show('pairing');
$('toggleNative').onclick=async()=>{
  if(android||!desktopConfig)return;
  $('toggleNative').disabled=true;
  try{
    const config=await request('desktop');
    await request('desktop',{apps:config.apps,sites:!config.sites});
    desktopConfig=await request('desktop');
    displayBrowser();
    if(desktopConfig.sites && !desktopConfig.available)toast(t('nativePermission'));
    else show();
  }catch{toast(t('error'));}
  finally{$('toggleNative').disabled=false;}
};
$('close').onclick=()=>show();
$('connect').onclick=$('empty').onclick=$('goDevices').onclick=()=>show('pairing');
$('edit').disabled=true;
$('manage').disabled=true;
const services={youtube:'YouTube',instagram:'Instagram',tiktok:'TikTok'};
let desktopConfig, selectedPc = new Set(), selectedPhone = new Set(), phoneList=[];
function renderSummary(rules) {
  const active=[];
  for(const [id,name] of Object.entries(services)){
    const lock=id==='youtube'?rules.block_shorts:id==='instagram'?rules.block_reels:false;
    const section=id==='youtube'?'Shorts':'Reels';
    const mode=rules[id];
    if(mode==='always') active.push(name+' ∞');
    else {
      if(mode==='all')active.push(name);
      if(lock)active.push(section+' ∞');
      else if(mode==='shorts'||mode==='reels')active.push(section);
    }
  }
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
    remove.ariaLabel=t('remove')+' '+name;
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
const locks=[['youtube','shorts','blockShorts','block_shorts'],['instagram','reels','blockReels','block_reels']];
function sectionControls(){
  for(const [service,section,id] of locks){
    const menu=$(service),toggle=$(id);
    $(section+'Row').hidden=menu.value==='always';
    // A section that is never allowed needs no time allowance of its own.
    if(toggle.checked && menu.value===section)menu.value='off';
    menu.querySelector('[value="'+section+'"]').disabled=toggle.checked;
  }
}
for(const [service,,id] of locks){
  $(service).onchange=$(id).onchange=sectionControls;
}
async function openRules(){
  if(!state?.rules) return;
  const rules=state.rules;
  for(const id of Object.keys(services)) $(id).value=rules[id];
  for(const [,,id,field] of locks)$(id).checked=!!rules[field];
  sectionControls();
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
$('manage').onclick=openRules;
$('chromeGuard').onchange=e=>android.setChromeGuard(e.target.checked);
$('otherBrowsersGuard').onchange=e=>android.setOtherBrowsersGuard(e.target.checked);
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
  for(const [service,,id,field] of locks)rules[field]=rules[service]!=='always' && $(id).checked;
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
$('timed').onclick=()=>setMode(false);
$('always').onclick=()=>setMode(true);
$('edit').onclick=()=>{ if(state) show('limits'); };
document.addEventListener('keydown',e=>{ if(e.key==='Escape') show(); });
$('choices').onclick=e=>{if(e.target.tagName==='BUTTON') $('minutes').value=e.target.textContent;};
$('limits').onsubmit=async e=>{
  e.preventDefault();
  if(await refresh('limit',{limit_seconds:permanent?state.limit_seconds:60*Number($('minutes').value),always:permanent})) {show();toast(t('changed'));}
};
document.querySelectorAll('[data-pause]').forEach(btn=>{
  const minutes=Number(btn.dataset.pause);
  if(minutes) btn.textContent=minutes+' '+t('min');
  btn.onclick=()=>refresh('pause',{minutes});
});

let timeout;
window.addEventListener('message',e=>{
  if(android || e.source!==window || e.origin!==location.origin) return;
  if(e.data?.type==='tempo:status' && typeof e.data.linked==='boolean'){
    browserLinked=e.data.linked;displayBrowser();return;
  }
  if(e.data?.type!=='tempo:linked') return;
  clearTimeout(timeout);
  if(e.data.ok) { browserLinked=true; show(); toast(t('linked')); poll(); } else toast(t('missing'));
});
$('link').onclick=async()=>{
  if(!key && !await refresh()) return;
  window.postMessage({type:'tempo:link',origin:location.origin,token:key,language},location.origin);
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
async function save(origin,token) {
  const err=android.setup(origin,token);
  if(err) return toast(t('badPair'));
  $('token').value='';
  show();
  if(await refresh()) {
    if(!phone().guardRunning) show('protection');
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
if(!android)pingBrowser();
if(!android)request('desktop').then(config=>{desktopConfig=config;displayBrowser();if(state?.rules)renderSummary(state.rules);}).catch(()=>{});
poll();
