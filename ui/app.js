'use strict';
const $ = id => document.getElementById(id);
const android = window.TempoAndroid;
const desktopWindow = !android && new URLSearchParams(location.search).get('native')==='1';
const local = 'http://127.0.0.1:38765';
const locales = ['en','ru','es','de'];
const labels = {
  ...pairingLabels,
  updates:["Updates","Обновления","Actualizaciones","Updates"],
  checkDaily:["Check GitHub at launch, once a day","Проверять GitHub при запуске раз в день","Consultar GitHub al abrir la app una vez al día","Beim Start einmal täglich auf GitHub prüfen"],
  checkUpdate:["Check for updates","Проверить обновления","Buscar actualizaciones","Nach Updates suchen"],
  downloadUpdate:["Download {version}","Скачать {version}","Descargar {version}","{version} herunterladen"],
  allowUpdate:["Open Android settings","Открыть настройки Android","Abrir ajustes de Android","Android-Einstellungen öffnen"],
  installUpdate:["Install {version}","Установить {version}","Instalar {version}","{version} installieren"],
  update_idle:["Downloads start only when you tap Download.","Загрузка начнётся только после нажатия «Скачать».","La descarga solo comienza al pulsar «Descargar».","Der Download beginnt erst beim Tippen auf „Herunterladen“."],
  update_checking:["Checking GitHub…","Проверяем GitHub…","Consultando GitHub…","GitHub wird geprüft…"],
  update_current:["You have the latest version.","У вас последняя версия.","Tienes la última versión.","Du hast die aktuelle Version."],
  update_available:["Version {version} is available on GitHub.","На GitHub доступна версия {version}.","La versión {version} está disponible en GitHub.","Version {version} ist auf GitHub verfügbar."],
  update_downloading:["Downloading and checking the APK…","Загружаем и проверяем APK…","Descargando y verificando el APK…","APK wird heruntergeladen und geprüft…"],
  update_verifying:["Checking the APK…","Проверяем APK…","Verificando el APK…","APK wird geprüft…"],
  update_ready:["Verified. Android will ask you to confirm the update.","Проверка пройдена. Android попросит подтвердить обновление.","APK verificado. Android te pedirá confirmar la actualización.","APK geprüft. Android bittet dich um Bestätigung."],
  update_permission:["APK verified. Allow installs from Touch Grass! in Android settings, then come back and tap Install.","APK проверен. Разрешите установку из Touch Grass! в настройках Android. Затем вернитесь и нажмите «Установить».","APK verificado. Permite instalar desde Touch Grass! en los ajustes de Android. Después vuelve y pulsa «Instalar».","APK geprüft. Erlaube in Android Installationen durch Touch Grass!. Kehre dann zurück und tippe auf „Installieren“."],
  update_checkFailed:["Couldn’t check GitHub. Try again later.","Не удалось проверить GitHub. Попробуйте позже.","No se pudo consultar GitHub. Inténtalo más tarde.","GitHub ist nicht erreichbar. Versuche es später erneut."],
  update_downloadFailed:["Download failed. Check your connection and free space.","Ошибка загрузки. Проверьте соединение и свободное место.","Error de descarga. Revisa la conexión y el espacio disponible.","Download fehlgeschlagen. Prüfe Verbindung und Speicherplatz."],
  update_installFailed:["Couldn’t open the installer. Check Android’s installation settings.","Не удалось открыть установщик. Проверьте настройки установки в Android.","No se pudo abrir el instalador. Revisa los ajustes de instalación de Android.","Das Installationsprogramm konnte nicht starten. Prüfe die Android-Einstellungen."],
  update_invalid:["APK rejected. The package, version or signature does not match. Your current app is unchanged.","APK отклонён. Не совпадает пакет, версия или подпись. Текущая версия сохранена.","APK rechazado. No coincide el paquete, la versión o la firma. Se conserva tu app actual.","APK abgelehnt. Paket, Version oder Signatur stimmen nicht überein. Deine App bleibt unverändert."],
  loadingApps:["Loading apps…","Загружаю приложения…","Cargando aplicaciones…","Apps werden geladen…"],
  appsUnavailable:["Couldn’t load the app list. Reopen Apps & sites to try again.","Не удалось загрузить список. Откройте «Приложения и сайты» ещё раз.","No se pudo cargar la lista. Vuelve a abrir Apps y sitios.","Liste konnte nicht geladen werden. Öffne Apps und Websites erneut."],
  hideInsight:["Don’t show this statistic again","Больше не показывать эту статистику","No volver a mostrar esta estadística","Diese Statistik nicht mehr anzeigen"],
  showInsight:["Show scrolling stats above the timer","Статистика скроллинга над таймером","Mostrar estadísticas sobre el temporizador","Scroll-Statistik über dem Timer anzeigen"],
  insightHidden:["Hidden. Restore it in Settings.","Скрыто. Вернуть можно в настройках.","Oculto. Puedes volver a mostrarlo en Ajustes.","Ausgeblendet. In den Einstellungen wieder aktivierbar."],
  annualDays:["≈ 30 days a year","≈ 30 дней в год","≈ 30 días al año","≈ 30 Tage pro Jahr"],
  annualShare:["8.2% of life","8,2% жизни","8,2 % de la vida","8,2 % des Lebens"],
  annualTopic:["Average time on feeds and short videos","В среднем на ленты и короткие видео","Promedio en redes y vídeos cortos","Im Schnitt für Feeds und Kurzvideos"],
  annualDetail:["In a 2025 GWI survey, adult internet users reported 13 h 48 min a week on feeds and short videos. At that pace, this adds up to 30 days a year, or 8.2% of all time. With 8 hours of sleep a night, that’s 12.3% of waking hours.","По опросу GWI 2025 года взрослые пользователи интернета тратят на ленты и короткие видео в среднем 13 ч 48 мин в неделю. При таком темпе за год набегает 30 суток, или 8,2% всего времени. Если спать по 8 часов, это 12,3% времени бодрствования.","En una encuesta de GWI de 2025, los internautas adultos declararon dedicar 13 h 48 min semanales a las redes y los vídeos cortos. A ese ritmo son 30 días al año, el 8,2 % del tiempo total o el 12,3 % de las horas de vigilia si duermes 8 horas al día.","Erwachsene Internetnutzer gaben in der GWI-Umfrage 2025 im Schnitt 13 Std. 48 Min. pro Woche für Feeds und Kurzvideos an. Das entspricht hochgerechnet 30 Tagen pro Jahr und 8,2 % der Lebenszeit. Bei 8 Stunden Schlaf sind es 12,3 % der Wachzeit."],
  availableWithout:["{app} open except {section}","{app} доступен без {section}","{app} disponible sin {section}","{app} ohne {section} verfügbar"],
  timeShared:["Shared timer","Общий таймер","Tiempo compartido","Gemeinsamer Timer"],
  nativeSites:["Website blocking in the app","Блокировка сайтов в приложении","Bloqueo web desde la app","Websites in der App sperren"],
  extensionTitle:["Optional extension","Расширение по желанию","Extensión opcional","Optionale Erweiterung"],
  nativeOn:["Desktop app · Site limits on","Приложение · Лимиты сайтов включены","App de escritorio · Límites activos","Desktop-App · Weblimits aktiv"],
  nativeStart:["Enable without an extension","Включить без расширения","Activar sin extensión","Ohne Erweiterung aktivieren"],
  nativeStop:["Turn off website blocking in the app","Отключить блокировку сайтов в приложении","Desactivar bloqueo web en la app","Websperre der App ausschalten"],
  nativeWin:["In Chrome, Edge, Brave, Vivaldi, Opera and Firefox, the app checks the active page address and feed links when available. It covers blocked pages and clips locally without saving addresses or titles.","В Chrome, Edge, Brave, Vivaldi, Opera и Firefox приложение проверяет адрес активной страницы и ссылки в ленте, если они доступны. Закрывает запрещённые страницы и ролики заглушками. Адреса и заголовки не сохраняются.","En Chrome, Edge, Brave, Vivaldi, Opera y Firefox, la app comprueba la dirección de la página activa y los enlaces del feed si están disponibles. Cubre las páginas y los vídeos bloqueados sin guardar direcciones ni títulos.","In Chrome, Edge, Brave, Vivaldi, Opera und Firefox prüft die App die Adresse der aktiven Seite und Links im Feed, sofern verfügbar. Sie verdeckt gesperrte Seiten und Clips, ohne Adressen oder Titel zu speichern."],
  nativeMac:["With Accessibility access, the app checks the active browser page locally and hides the browser at the limit. Background audio may continue.","С разрешением «Универсальный доступ» приложение проверяет активную страницу и скрывает браузер при блокировке. Звук в фоне может продолжаться.","Con permiso de Accesibilidad, la app comprueba la página activa y oculta el navegador al alcanzar el límite. El audio puede continuar.","Mit Bedienungshilfen prüft die App die aktive Seite lokal und blendet den Browser beim Limit aus. Ton kann weiterlaufen."],
  nativePermission:["Allow Accessibility in macOS, then reload","Разрешите универсальный доступ в macOS и обновите страницу","Permite Accesibilidad en macOS y recarga","Bedienungshilfen in macOS erlauben und neu laden"],
  manage:["Apps & sites","Приложения и сайты","Apps y sitios","Apps und Websites"],
  sharedLeft:["Shared time left today","Остаток общего времени на сегодня","Tiempo compartido restante hoy","Gemeinsame Restzeit heute"],
  sharedEmpty:["Daily limit reached","Общий лимит на сегодня исчерпан","Se agotó el tiempo de hoy","Tageslimit erreicht"],
  sharedAlways:["Shared timer set to always block","Вместо таймера включена постоянная блокировка","Bloqueo permanente en lugar del temporizador","Gemeinsame Dauersperre aktiv"],
  sharedPause:["Shared timer paused","Общий таймер на паузе","Temporizador compartido en pausa","Gemeinsamer Timer pausiert"],
  timedApp:["Daily timer","По таймеру","Por tiempo","Tageslimit"],
  wholeApp:["App","Приложение","Aplicación","App"],
  blockMode:["Block","Блокировать","Bloquear","Sperren"],
  timeSource:["Timer","Таймер","Tiempo","Timer"],
  sharedTime:["Shared","Общий","Común","Gemeinsam"],
  ownTime:["Custom","Свой","Propio","Eigener"],
  ownTimers:["Separate timers","Отдельные таймеры","Temporizadores propios","Eigene Timer"],
  sharedDone:["Shared time up","Общий исчерпан","Sin tiempo común","Zeit aufgebraucht"],
  invalidMinutes:["Enter 1 to 1,440 whole minutes.","Укажите от 1 до 1440 целых минут.","Introduce de 1 a 1440 minutos enteros.","Gib 1 bis 1440 ganze Minuten ein."],
  appOpen:["No app-wide limit. {section} has its own rule.","Для приложения лимита нет. У {section} своё правило.","Sin límite general. {section} tiene su propia regla.","Kein App-Limit. Für {section} gilt eine eigene Regel."],
  videoTime:["Videos and YouTube Music use the same timer.","Видео и YouTube Music расходуют один таймер.","Los vídeos y YouTube Music comparten el tiempo.","Videos und YouTube Music teilen sich den Timer."],
  sectionOff:["{section} stays available all day.","{section} доступны весь день.","{section} está disponible todo el día.","{section} ist den ganzen Tag verfügbar."],
  sectionTime:["{section} closes when the timer runs out.","Когда таймер закончится, {section} закроются.","{section} se cierra al acabarse el tiempo.","{section} wird bei null gesperrt."],
  sectionShared:["Included in the app’s timer.","Расходуют тот же таймер, что и приложение.","Usa el mismo tiempo que la app.","Nutzt den Timer der App."],
  sectionBlock:["{section} stays blocked during breaks.","{section} закрыты даже на паузе.","{section} sigue bloqueado en las pausas.","{section} bleibt auch in Pausen gesperrt."],
  noLimitHint:["Everything is available, even at zero.","Всё доступно, даже если время закончилось.","Todo disponible, incluso sin tiempo.","Alles bleibt auch bei null verfügbar."],
  sectionHint:["{section} always blocked. Everything else is unlimited.","{section} всегда закрыты. Остальное без лимита.","{section} siempre bloqueados. El resto sin límite.","{section} immer gesperrt. Alles andere ohne Limit."],
  alwaysHint:["The whole service stays blocked, even during breaks.","Всё приложение закрыто даже во время паузы.","Todo sigue bloqueado, incluso en las pausas.","Alles bleibt auch in Pausen gesperrt."],
  sectionTimedHint:["Only {section} uses the timer. Everything else is unlimited.","Только {section} расходуют время. Остальное без лимита.","Solo {section} usa el tiempo. El resto sin límite.","Nur {section} zählt. Alles andere ohne Limit."],
  timedHint:["The entire service closes at zero.","Когда время закончится, закроется всё приложение.","Al agotarse el tiempo se bloquea toda la app.","Bei null wird die ganze App gesperrt."],
  mixedHint:["{section} always blocked. Everything else uses the timer.","{section} всегда закрыты. Остальное по общему таймеру.","{section} siempre bloqueados. El resto usa el temporizador.","{section} immer gesperrt. Der Rest nutzt den Timer."],
  wholeClosed:["The whole service is blocked now.","Сейчас закрыто всё приложение.","Ahora toda la app está bloqueada.","Die ganze App ist jetzt gesperrt."],
  sectionClosed:["Only {section} is blocked now. Everything else is unlimited.","Сейчас закрыты только {section}. Остальное без лимита.","Solo {section} está bloqueado. El resto sin límite.","Jetzt sind nur {section} gesperrt. Der Rest bleibt frei."],
  closedMixed:["Time’s up. {section} stays blocked during breaks.","Лимит исчерпан. {section} закрыты даже на паузе.","Se acabó el tiempo. {section} sigue bloqueado en las pausas.","Zeit vorbei. {section} bleibt auch in Pausen gesperrt."],
  pauseOnly:["Available only during a break.","Доступно только во время паузы.","Disponible solo en las pausas.","Nur während einer Pause verfügbar."],
  pauseExcept:["Only available on breaks. {section} stays blocked.","Доступно только на паузе. {section} всегда закрыты.","Solo en las pausas. {section} sigue bloqueado.","Nur in Pausen verfügbar. {section} bleiben gesperrt."],
  pauseSection:["{section} only available on breaks. Everything else is unlimited.","{section} доступны только на паузе. Остальное без лимита.","{section} solo en las pausas. El resto sin límite.","{section} nur in Pausen verfügbar. Der Rest bleibt frei."],
  browserGuard:["Apply rules in browsers","Применять в браузерах","Aplicar reglas en navegadores","Regeln in Browsern anwenden"],
  browserGuardPartial:["Only previously enabled browsers are checked. Tap once to turn checks off, then again to enable all supported browsers.","Проверяются только ранее выбранные браузеры. Одно нажатие отключит проверку, второе включит её во всех поддерживаемых браузерах.","Solo se comprueban los navegadores que ya habías activado. Toca una vez para desactivar la comprobación y otra para activarla en todos los compatibles.","Nur bisher aktivierte Browser werden geprüft. Einmal tippen schaltet die Prüfung aus, erneut tippen aktiviert sie für alle unterstützten Browser."],
  browserGuardHelp:["Changes apply immediately on this phone. With Accessibility permission, the app checks visible addresses without saving them. Site detection varies by browser.","Изменения действуют сразу на этом телефоне. С доступом к спецвозможностям приложение проверяет видимый адрес без сохранения. Распознавание сайтов зависит от браузера.","Los cambios se aplican al instante en este teléfono. Con permiso de Accesibilidad, la app comprueba las direcciones visibles sin guardarlas. La detección de sitios depende del navegador.","Änderungen gelten sofort auf diesem Handy. Mit Zugriff auf die Bedienungshilfen prüft die App sichtbare Adressen, ohne sie zu speichern. Die Erkennung von Websites hängt vom Browser ab."],
  all:["Entire app","Всё приложение","Toda la app","Ganze App"],
  off:["No limit","Без лимита","Sin límite","Kein Limit"],
  shorts:["Shorts only","Только Shorts","Solo Shorts","Nur Shorts"],
  reels:["Reels only","Только Reels","Solo Reels","Nur Reels"],
  localApps:["Apps on this computer","Программы на компьютере","Apps de este equipo","Apps auf diesem Computer"],
  more:["Other Android apps","Другие приложения Android","Otras apps de Android","Weitere Android-Apps"],
  phoneModes:["Choose a shared timer, a custom timer or a permanent block.","Выберите общий таймер, свой лимит или постоянную блокировку.","Elige el tiempo común, uno propio o un bloqueo permanente.","Wähle den gemeinsamen Timer, ein eigenes Limit oder eine Sperre."],
  phoneMode:["App rule","Правило для приложения","Regla de la app","App-Regel"],
  find:["Find an app","Найти приложение","Buscar una app","App suchen"],
  add:["Add an app","Добавить программу","Añadir una app","App hinzufügen"],
  remove:["Remove","Убрать","Quitar","Entfernen"],
  winHelp:["Select an EXE or type its process name. Blocked windows are minimized. The file stays on this computer.","Выберите EXE или введите имя процесса. При блокировке окно свернётся. Файл останется на компьютере.","Elige un EXE o escribe el proceso. Las ventanas bloqueadas se minimizan. El archivo queda en tu equipo.","Wähle eine EXE oder gib den Prozessnamen ein. Gesperrte Fenster werden minimiert. Die Datei bleibt lokal."],
  macHelp:["Enter a macOS bundle ID. Blocked apps are hidden.","Введите идентификатор приложения macOS. При блокировке окно скроется.","Introduce el identificador de macOS. Las apps bloqueadas se ocultan.","Gib eine macOS-Bundle-ID ein. Gesperrte Apps werden ausgeblendet."],
  badApp:["Check the name. System tools cannot be added.","Проверьте имя. Системные приложения добавить нельзя.","Comprueba el nombre. No se admiten apps del sistema.","Prüfe den Namen. System-Apps sind ausgeschlossen."],
  browse:["Choose an EXE…","Выбрать EXE…","Elegir un EXE…","EXE auswählen…"],
  notSaved:["Changes not saved","Изменения не сохранены","Cambios sin guardar","Änderungen nicht gespeichert"],
  retry:["Retry","Повторить","Reintentar","Erneut versuchen"],
  setupAndroid:["Phone protection","Защита телефона","Protección del móvil","Schutz auf dem Handy"],
  noRules:["No apps selected","Ничего не выбрано","Ninguna app elegida","Keine Apps gewählt"],
  maxApps:["Too many apps. Remove some and try again.","Слишком много приложений. Уберите несколько из списка.","Hay demasiadas apps. Quita algunas.","Zu viele Apps. Entferne einige."],
  settings:["Settings","Настройки","Ajustes","Einstellungen"],
  remaining:["Remaining today","Осталось сегодня","Tiempo restante","Heute übrig"],
  daily:["Daily limit","Лимит на день","Límite diario","Tageslimit"],
  pause:["Pause limit","Пауза","Pausar el límite","Limit pausieren"],
  pauseShort:["Pause","Пауза","Pausa","Pause"],
  pauseForever:["Pause until you resume","Пауза до ручного возобновления","Pausar hasta que reanudes el límite","Pausieren, bis du die Pause beendest"],
  untilResume:["Until you resume","Пока не вернёте лимит","Hasta que lo reanudes","Bis du fortsetzt"],
  pauseNote:["Apps and sections set to Always block stay blocked.","Приложения и разделы с правилом «Блокировать всегда» останутся закрыты.","Las apps y secciones con «Bloquear siempre» siguen bloqueadas.","Apps und Bereiche mit „Immer sperren“ bleiben gesperrt."],
  resume:["Resume limit","Вернуть лимит","Reanudar límite","Pause beenden"],
  devices:["Devices","Устройства","Dispositivos","Geräte"],
  connect:["Connect a device","Подключить устройство","Conectar dispositivo","Gerät verbinden"],
  first:["Link your browser or phone","Подключить браузер или телефон","Conecta el navegador o móvil","Browser oder Handy verbinden"],
  minutes:["Minutes per day","Минут в день","Minutos al día","Minuten pro Tag"],
  save:["Save limit","Сохранить лимит","Guardar límite","Limit speichern"],
  language:["Language","Язык","Idioma","Sprache"],
  back:["Back","Назад","Volver","Zurück"],
  closePicker:["Close","Закрыть","Cerrar","Schließen"],
  basis:["The timer resets at midnight on your computer. Each active device spends time. Changing the limit keeps today’s usage.","В полночь по времени компьютера отсчёт начнётся заново. Время списывается за каждое активное устройство. При смене лимита расход за день сохраняется.","El tiempo se reinicia a medianoche en el ordenador. Cada dispositivo activo consume tiempo. Cambiar el límite conserva el uso de hoy.","Der Timer startet um Mitternacht am Computer neu. Jedes aktive Gerät verbraucht Zeit. Änderungen behalten den heutigen Verbrauch bei."],
  privacy:["Your computer stores device names, time used and selected app IDs. Your browsing history and messages stay private.","На компьютере хранятся имена устройств, расход времени и выбранные приложения. История просмотров и сообщения не передаются.","El ordenador guarda nombres, tiempo e identificadores de las apps elegidas. No recibe tu historial ni mensajes.","Der Computer speichert Gerätenamen, Nutzungszeit und gewählte App-IDs. Verlauf und Nachrichten bleiben privat."],
  phoneBasis:["Usage resets at midnight on this phone. Each active device spends time. Changing the limit keeps today’s usage.","Отсчёт начинается заново в полночь по времени телефона. Время списывается за каждое активное устройство. При смене лимита расход за день сохраняется.","El tiempo se reinicia a medianoche según la hora del móvil. Cada dispositivo activo consume tiempo. Cambiar el límite conserva el uso de hoy.","Der Timer startet um Mitternacht nach der Uhrzeit des Handys neu. Jedes aktive Gerät verbraucht Zeit. Änderungen behalten den heutigen Verbrauch bei."],
  phonePrivacy:["Your phone saves your limits and usage. Sync shares device names, usage and selected app IDs with the computer. Your browsing history and messages stay private.","Телефон хранит лимиты и расход времени. При синхронизации компьютер получает имена устройств, расход времени и идентификаторы выбранных приложений. История просмотров и сообщения не передаются.","El móvil guarda los límites y el uso. Al sincronizar, comparte con el ordenador los nombres de dispositivos, el uso y los identificadores de las apps elegidas. El historial y los mensajes siguen siendo privados.","Dein Handy speichert Limits und Nutzungszeit. Beim Abgleich erhält der Computer Gerätenamen, Nutzungszeit und ausgewählte App-IDs. Verlauf und Nachrichten bleiben privat."],
  browser:["This browser","Этот браузер","Este navegador","Dieser Browser"],
  computerSites:["Websites on this computer","Сайты на компьютере","Sitios de este ordenador","Websites auf diesem Computer"],
  browserPairing:["For a shared timer, open the extension in your browser and choose the option to link this computer. You can also open 127.0.0.1:38765 in that browser and select This browser → Link this browser.","Для общего таймера откройте расширение в нужном браузере и выберите подключение к компьютеру. Или откройте в том же браузере 127.0.0.1:38765 и нажмите «Этот браузер» → «Подключить браузер».","Para compartir el tiempo, abre la extensión en tu navegador y elige conectar el ordenador. También puedes abrir 127.0.0.1:38765 en ese navegador y elegir Este navegador → Vincular navegador.","Öffne die Erweiterung im gewünschten Browser und verbinde sie mit dem Computer. Oder öffne dort 127.0.0.1:38765 und wähle Dieser Browser → Browser verbinden."],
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
  cable:["Connect the cable and start USB pairing on the computer. USB sync only runs while the cable is connected.","Подключите кабель и начните подключение по USB на компьютере. Синхронизация по USB работает, пока подключён кабель.","Conecta el cable e inicia el enlace USB en el ordenador. La sincronización por USB solo funciona con el cable conectado.","Schließe das Kabel an und starte die USB-Kopplung am Computer. Der USB-Abgleich funktioniert nur mit angeschlossenem Kabel."],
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
  localError:["Could not read the timer on this phone.","Не удалось загрузить таймер на телефоне.","No se pudo leer el temporizador del móvil.","Der Timer auf diesem Handy konnte nicht geladen werden."],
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
let stored, updateInfo;
try { stored=localStorage.getItem('language'); } catch {}
let language = [android?.language?.(), stored, navigator.language.split('-')[0], 'en'].find(l=>locales.includes(l));
const t = name => labels[name][locales.indexOf(language)];
function applyLanguage() {
  document.documentElement.lang = language;
  if(desktopWindow)document.querySelectorAll('[data-t="browser"]').forEach(el=>el.dataset.t='computerSites');
  if(android){
    $('limitBasis').dataset.t='phoneBasis';
    $('privacy').dataset.t='phonePrivacy';
  }
  document.querySelectorAll('[data-t]').forEach(node => node.textContent = t(node.dataset.t));
  document.querySelectorAll('[data-label]').forEach(node => {
    node.title = t(node.dataset.label);
    node.setAttribute('aria-label', node.title);
  });
  $('language').value = language;
  $('connectLabel').textContent=t(android?'scanQR':'addDevice');
  if(android?.setLanguage) android.setLanguage(language);
  if(updateInfo)displayUpdate(updateInfo);
  document.querySelectorAll('[data-pause]').forEach(btn=>{
    if(Number(btn.dataset.pause)>0){
      btn.textContent=btn.dataset.pause+' '+t('min');
      btn.setAttribute('aria-label',t('pause')+' '+btn.textContent);
    }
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

// Only the Android updater can mark an APK as verified. No update action
// runs in response to a status change, including the return from Settings.
function displayUpdate(info){
  updateInfo=info;
  $('appUpdates').hidden=false;
  $('appVersion').textContent=info.current;
  $('autoUpdates').checked=info.automatic;
  $('checkUpdate').disabled=info.busy;
  const prompt=info.state==='ready' && !info.permitted?'permission':info.state;
  const message=t('update_'+prompt).replace('{version}',info.latest);
  $('updateStatus').textContent=message;
  $('updateStatus').classList.toggle('warning',prompt.endsWith('Failed') || prompt==='invalid');
  $('settings').classList.toggle('has-update',!!info.latest);
  $('settings').setAttribute('aria-label',t('settings')+(info.latest?' · '+t('update_available').replace('{version}',info.latest):''));
  const button=$('nextUpdate');
  button.hidden=info.busy || !info.latest;
  const action=!info.verified?'download':info.permitted?'install':'allow';
  button.textContent=t(action+'Update').replace('{version}',info.latest);
  button.onclick=()=>android.update(action);
}
if(android?.update){
  window.tempoUpdate=displayUpdate;
  $('autoUpdates').onchange=e=>android.update(e.target.checked?'autoOn':'autoOff');
  $('checkUpdate').onclick=()=>android.update('check');
}

function displayInsight(visible){
  const panel=$('insightPanel');
  motion.cancel(panel);
  panel.hidden=!visible;
  panel.inert=!visible;
  $('showInsight').checked=visible;
  if(!visible){
    motion.cancel($('insight'));
    $('insight').open=false;
    insightOpen=false;
  }
}
function setInsight(visible){
  if(!visible && !$('home').hidden){
    $('showInsight').checked=false;
    motion.resize($('insightPanel'),()=>{$('insightPanel').inert=true;},
      {fade:true,duration:185,hide:()=>displayInsight(false)});
  }else displayInsight(visible);
  if(android?.setShowInsight)android.setShowInsight(visible);
  else try{localStorage.setItem('showInsight',String(visible));}catch{}
}
let insightVisible=true, insightOpen=false;
function toggleInsight(){
  const details=$('insight');
  insightOpen=!insightOpen;
  if(insightOpen){
    motion.resize(details,()=>{details.open=true;});
    motion.appear(details.querySelector('.insightBody'),-5);
  }else{
    // Keep the text in place until the closing animation reaches the summary.
    motion.resize(details,()=>{},{
      collapsedHeight:details.querySelector('summary').getBoundingClientRect().height,
      hide:()=>{details.open=false;}
    });
  }
}
$('insight').querySelector('summary').onclick=e=>{
  e.preventDefault();
  toggleInsight();
};
try{insightVisible=android?.showInsight?.() ?? (localStorage.getItem('showInsight')!=='false');}catch{}
displayInsight(insightVisible);
$('hideInsight').onclick=()=>{
  setInsight(false);
  toast(t('insightHidden'));
};
$('showInsight').onchange=e=>setInsight(e.target.checked);
window.addEventListener('storage',e=>{
  if(!android && e.key==='showInsight')displayInsight(e.newValue!=='false');
});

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
// A local snapshot always succeeds even if no computer has ever been linked.
const synced = (info,s) => !!info?.connected && !!s && !s.local_only && info.online!==false && !info.updateHost;
const needsPairing = info => info && !info.standalone && !info.connected;
function toast(message) {
  clearTimeout(timer);
  const note=$('toast');
  note.hidden=false;
  note.textContent=message;
  motion.play(note,[{opacity:0,translate:'0 8px'},{opacity:1,translate:'0 0'}],170);
  timer=setTimeout(()=>motion.play(note,[{opacity:1},{opacity:0}],150,()=>{note.hidden=true;}),3650);
}
function status(kind,label) {
  $('status').className = 'status ' + kind;
  $('stateLabel').textContent = label;
}
let browserLinked, permanent=false;
function pingBrowser(){
  if(desktopWindow)return;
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
  $('linkInfo').textContent=t(desktopWindow?'browserPairing':connected?'linked':browserLinked===false?'needLink':'install');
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
  const needApps=!guard && !!rules && (rules.block_shorts || rules.block_reels || rules.apps.length || rules.blocked_apps?.length || Object.keys(services).some(id=>rules[id]!=='off'));
  const needMedia=!media && ['all','always'].includes(rules?.youtube);
  $('health').hidden=!needApps && !needMedia;
  $('healthTitle').textContent=t(needApps?'needsGuard':'needsMedia');
  $('healthInfo').textContent=t((needApps ? info.accessibility : info.permission)?'serviceLost':'serviceIntro');
}
function setMode(always) {
  const change=page==='limits' && permanent!==always;
  permanent=always;
  $('timed').setAttribute('aria-pressed',String(!always));
  $('always').setAttribute('aria-pressed',String(always));
  const update=()=>{
    $('timedFields').hidden=always;
    $('limitBasis').hidden=always;
    $('minutes').disabled=always;
    $('alwaysHelp').hidden=!always;
    $('alwaysHelp').textContent=t('alwaysHelp')+(onBreak(state)?' '+t('pausedRule'):'');
  };
  if(change){
    motion.resize($('limitOptions'),update);
    motion.appear($(always?'alwaysHelp':'timedFields'),5);
  }else update();
}
let drawerScroll=0, rulesRequest=0;
function show(next='', tab='phone') {
  const info = phone();
  if (needsPairing(info) && next==='') next='pairing';
  const previous=page, drawer=$('rulesDrawer'), panel=$('panel');
  const wasOpen=page==='rules', expanded=next==='rules';
  if(wasOpen && !expanded)flushRules();
  if(previous==='pairing')pairUI.leave();
  page=next;
  motion.stopScroll();
  if(!expanded)rulesRequest++;
  $('manage').setAttribute('aria-expanded',String(expanded));
  if(wasOpen && !next){
    $('manage').focus({preventScroll:true});
    drawer.inert=true;
    motion.resize(drawer,()=>{}, {fade:true,duration:215,hide:()=>{
      drawer.hidden=true;
      panel.hidden=true;
      $('home').after(panel);
    }});
    motion.scroll(drawer,drawerScroll);
    return;
  }
  if(expanded){
    if(drawer.hidden)drawerScroll=window.scrollY;
    drawer.inert=false;
    if(panel.parentNode!==drawer)drawer.append(panel);
  }else if(panel.parentNode===drawer){
    motion.cancel(drawer);
    drawer.hidden=true;
    $('home').after(panel);
  }
  $('home').hidden = !!next && !expanded;
  $('panel').hidden = !next;
  for (const id of ['prefs','limits','pairing','rules','protection']) $(id).hidden = next!==id;
  $('panelTitle').textContent = next ? t({prefs:'settings',limits:'daily',pairing:'connect',rules:'manage',protection:'setupAndroid'}[next]) : '';
  $('settings').hidden = next==='prefs';
  $('setupAndroid').hidden = !info;
  $('close').hidden = needsPairing(info) && next==='pairing';
  if (next==='limits') {
    $('minutes').value = Math.max(1,Math.ceil(state.limit_seconds/60));
    setMode(!!state.rules?.always);
  }
  if (next==='rules') displayBrowserGuard(info);
  if(info) {
    if(needsPairing(info)) status('', t('unpaired'));
    protection(info);
  } else displayBrowser();
  if(next==='pairing')pairUI.open(info,tab);
  if(expanded){
    const top=$('manage').getBoundingClientRect().top+window.scrollY-12;
    motion.resize(drawer,()=>{drawer.hidden=false;},{fade:true,duration:280});
    motion.scroll(drawer,top);
  }else{
    window.scrollTo(0,0);
    if(previous!==next)motion.appear(next?panel:$('home'),next?12:-9,210);
  }
}
$('study').onclick=e=>{
  if(android?.openStudy){e.preventDefault();android.openStudy();}
};
window.tempoBack=()=>{
  if ($('rulePicker').open) { $('rulePicker').close(); return true; }
  if (!page && insightOpen) { toggleInsight(); return true; }
  if (!page || (page==='pairing' && needsPairing(phone()))) return false;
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
function renderDevices(s, info, online) {
  const cards = s.devices.filter(d=>!info || info.connected || d.device_id===info.deviceId)
    .sort((a,b)=>b.used_seconds-a.used_seconds || b.last_seen-a.last_seen);
  if (info && !cards.some(d=>d.device_id===info.deviceId)) {
    cards.push({device_id:info.deviceId, name:'Android', used_seconds:0, last_seen:s.now});
  }
  $('empty').hidden = !!info || cards.some(d=>/android|phone/i.test(d.name));
  $('devices').replaceChildren(...cards.map(d=>{
    const row=document.createElement('div');
    const mobile=/android|phone/i.test(d.name);
    const stale=info && !online && d.device_id!==info.deviceId;
    const active=d.active && !stale;
    row.className='device row'+(active?' playing':'');
    row.innerHTML='<span class="square"><svg><use href="#'+(mobile?'phone':'computer')+'"/></svg></span>'+
      '<span class="grow"><b></b><small><i></i><span></span></small></span><span></span>';
    row.querySelector('b').textContent=info && d.device_id===info.deviceId ? t('thisPhone') : d.name;
    const desc=active ? t('playing') : (!stale && s.now-d.last_seen<30 ? t('idle') :
      t('seen')+' '+new Date(d.last_seen*1000).toLocaleString(language,{day:'numeric', month:'short',hour:'2-digit',minute:'2-digit'}));
    row.querySelector('small span').textContent=desc;
    row.lastElementChild.textContent=duration(d.used_seconds);
    return row;
  }));
}
function onBreak(s) {
  return s?.paused_indefinitely===true || s?.paused_until>s?.now;
}
function render(s) {
  const oldMode=$('home').className;
  state=s;
  const info=phone();
  const pause=onBreak(s), indefinite=s.paused_indefinitely===true;
  const always=!!s.rules?.always;
  const infinite=indefinite || (always && !pause);
  const mode=pause?'paused':s.blocked?'blocked':'online';
  const separate=Object.keys(s.app_timers||{}).length || Object.keys(desktopConfig?.app_limits||{}).length;
  const online=!info || synced(info,s);
  if(mode==='online' && !online)status('local',t(info.connected?'standalone':'onPhone'));
  else status(mode,t(mode==='online'?'synced':always && !pause?'alwaysState':s.blocked && separate && !pause?'sharedDone':mode));
  $('date').textContent = new Date(s.day+'T12:00:00').toLocaleDateString(language,{weekday:'short',month:'short',day:'numeric'});
  $('home').className=mode;
  $('remainingLabel').textContent=t(indefinite?'paused':pause?'pauseLeft':always?'always':s.blocked || separate?'timeShared':'remaining');
  $('remaining').textContent=infinite?'∞':formatClock(pause?s.paused_until-s.now:s.remaining_seconds);
  $('remaining').classList.toggle('infinite',infinite);
  $('remaining').classList.toggle('long', $('remaining').textContent.length>5);
  $('used').textContent=indefinite?t('untilResume'):infinite?t('untilChange'):duration(s.used_seconds)+' '+t('used');
  const fraction = always || indefinite ? 1 : s.remaining_seconds/s.limit_seconds;
  const arc=document.querySelector('.arc');
  arc.style.strokeDasharray=(fraction*1000)+' 1000';
  arc.style.opacity=fraction?1:0;
  $('allowance').textContent=always?'∞':duration(s.limit_seconds);
  $('pauseForever').hidden=typeof s.paused_indefinitely!=='boolean';
  $('pauseNote').hidden=!indefinite;
  $('presets').hidden=pause;
  $('resume').hidden=!pause;
  $('pauseLabel').textContent=t(pause?'paused':'pauseShort');
  if(oldMode && oldMode!==mode && !$('home').hidden){
    motion.appear(document.querySelector('.time'),6,210);
    if(oldMode==='paused'||pause)motion.appear($(pause?'resume':'presets'),7);
  }
  protection(info);
  displayBrowser();
  $('manage').disabled=!s.rules;
  if(s.rules) renderSummary(s.rules);
  renderTimers(s);
  if(page==='rules') renderRuleHints();
  $('edit').disabled=$('editDial').disabled=false;
  renderDevices(s,info,online);
  if(info)pairUI.connection(info,online);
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
    const res=await fetch('/api/'+path,{method,keepalive:!!body,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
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
  if(needsPairing(phone()))return false;
  const id=++latest;
  try {
    const data=await request(path,body);
    if(id===latest) {
      render(data); lastError='';
      if(!android && !page && location.hash==='#limits')openDailyLimit();
    }
    return true;
  } catch(e) {
    if(id===latest) {
      const info=phone();
      const label=info?.standalone?(body?'notSaved':'localError'):e.message==='noAuth'?'noAuth':'error';
      if(!info?.standalone){
        status('',t('offline'));
        if(info)pairUI.connection(info,false);
      }
      if(lastError!==label || body) toast(t(label));
      lastError=label;
    }
    return false;
  }
}
async function poll() {
  clearTimeout(lastFetch);
  if(!document.hidden) {
    await refresh();
    if(!android && !page && Object.keys(desktopConfig?.app_limits||{}).length){
      try{
        const fresh=await request('desktop');
        if(!page && state){desktopConfig=fresh;renderTimers(state);}
      }catch{/* The next host poll will retry. */}
    }
  }
  clearTimeout(lastFetch);
  lastFetch=setTimeout(poll,document.hidden?6000:state && (state.paused_until || state.devices.some(d=>d.active))?1000:2400);
}
$('settings').onclick=()=>show('prefs');
$('setupAndroid').onclick=$('health').onclick=()=>show('protection');
$('guardAction').onclick=()=>android.openAccessibility();
$('mediaAction').onclick=()=>android.openSettings();
$('powerAction').onclick=()=>android.openBattery();
$('browserStatus').onclick=()=>show('pairing','browser');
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
$('connect').onclick=$('empty').onclick=$('goDevices').onclick=$('syncStatus').onclick=()=>show('pairing');
$('edit').disabled=true;
$('manage').disabled=true;
const services={youtube:'YouTube',instagram:'Instagram',tiktok:'TikTok'};
let desktopConfig, selectedPc = new Set(), selectedBlockedPc = new Set(), selectedPhone = new Map(), phoneList=[];
let lastSummary;
const localLabels=new Map();
function timerName(id){
  if(services[id])return services[id];
  const local=phoneList.find(app=>app.id===id)?.name;
  if(local)localLabels.set(id,local);
  if(android?.selectedAppLabel && !localLabels.has(id))localLabels.set(id,android.selectedAppLabel(id));
  return localLabels.get(id)||id;
}
function renderTimers(s){
  const host=$('separateList');
  const timers=[...Object.entries(s.app_timers||{}),...Object.entries(desktopConfig?.app_timers||{})];
  $('separateTimers').hidden=!timers.length;
  // Keep the focused button in the DOM while the clocks update.
  timers.forEach(([id,timer],i)=>{
    const editable=Object.hasOwn(services,id) || !!desktopConfig?.app_timers?.[id]
      || (android && (android.requestLaunchableApps || android.launchableApps));
    let row=host.children[i];
    if(!row || row.dataset.app!==id){
      const item=document.createElement(editable?'button':'div');
      item.className='timerReading';
      item.dataset.app=id;
      item.innerHTML='<span></span><b></b><small></small>';
      if(editable){
        item.insertAdjacentHTML('beforeend','<svg aria-hidden="true"><use href="#pencil"/></svg>');
        item.onclick=()=>editAppTime(id);
      }
      if(row)row.replaceWith(item);
      else host.append(item);
      row=item;
    }
    const [label,left,max]=row.children;
    label.textContent=timerName(id);
    left.textContent=formatClock(timer.remaining_seconds);
    left.classList.toggle('empty',timer.blocked);
    max.textContent='/ '+duration(timer.limit_seconds);
  });
  while(host.childElementCount>timers.length)host.lastElementChild.remove();
}
let focusApp;
function focusMinutes(id){
  if(page!=='rules')return;
  const field=Array.from($('rules').querySelectorAll('input[data-timer]')).find(el=>el.dataset.timer===id);
  if(!field && $('appList').hasAttribute('aria-busy')){focusApp=id;return;}
  if(!field || field.disabled || !field.getClientRects().length)return toast(t('appsUnavailable'));
  motion.stopScroll();
  motion.cancel($('rulesDrawer'));
  field.scrollIntoView({block:'center'});
  field.focus({preventScroll:true});
  field.select();
}
async function editAppTime(id){
  if(page!=='rules')await openRules();
  if($('filter').value && !Object.hasOwn(services,id)){
    $('filter').value='';
    renderPhoneChoices();
  }
  focusMinutes(id);
}
function renderSummary(rules) {
  const mobile=[...rules.apps,...(rules.blocked_apps||[])];
  const extra=mobile.length+(desktopConfig?.apps.length||0)+(desktopConfig?.blocked_apps?.length||0);
  const signature=JSON.stringify([language,rules,extra,!!state?.blocked,state.app_timers?.youtube?.blocked,state.app_timers?.instagram?.blocked]);
  if(lastSummary===signature)return;
  lastSummary=signature;
  const circles=[], descriptions=[], exceptions=[];
  for(const [id,symbol] of Object.entries({youtube:'yt',instagram:'ig',tiktok:'tt'})){
    const {app,section}=readModes(id,rules);
    if(app==='off' && section==='off')continue;
    const circle=document.createElement('span');
    circle.className='appAvatar';
    circle.innerHTML='<svg class="'+symbol+'"><use href="#'+symbol+'"/></svg>';
    circle.title=services[id]+' · '+t(modeLabels[app]);
    if(section!=='off' && app!=='always')circle.title+=' · '+sections[id]+' '+t(modeLabels[section]);
    descriptions.push(circle.title);
    circles.push(circle);
    if(app==='off' && (section==='always' || (section==='all' && (state?.app_timers?.[id]?.blocked??state?.blocked)))){
      exceptions.push(t('availableWithout').replace('{app}',services[id]).replace('{section}',sections[id]));
    }
  }
  let shown=0;
  if(android?.selectedAppIcon){
    for(const id of mobile.slice(0,2)){
      if(circles.length>=4)break;
      const src=android.selectedAppIcon(id);
      if(!src?.startsWith('data:image/png;base64,'))continue;
      const img=document.createElement('img');
      img.src=src; img.className='appAvatar'; img.alt='';
      circles.push(img); shown++;
    }
  }
  if(extra>shown){
    const count=document.createElement('span');
    count.className='appAvatar extraCount';
    count.textContent='+'+(extra-shown);
    circles.push(count);
  }
  $('summary').replaceChildren(...circles);
  $('summary').setAttribute('aria-hidden','true');
  $('manage').setAttribute('aria-label',[t('manage'),...descriptions,extra?'+'+extra:''].filter(Boolean).join(', '));
  $('accessNote').textContent=circles.length?exceptions.join(' · '):t('noRules');
  $('accessNote').hidden=!$('accessNote').textContent;
}
function renderLocalApps() {
  $('pcList').replaceChildren(...Array.from(selectedPc,name=>{
    const item=document.createElement('div'), label=document.createElement('span');
    const remove=document.createElement('button');
    item.className='row';
    label.textContent=name;
    const policy=timerControl(name,name,pcDraft,true,value=>{
      if(value==='always')selectedBlockedPc.add(name);
      else selectedBlockedPc.delete(name);
    });
    policy.resetMode(selectedBlockedPc.has(name));
    remove.type='button';
    remove.textContent='×';
    remove.ariaLabel=t('remove')+' '+name;
    remove.onclick=()=>{selectedPc.delete(name);selectedBlockedPc.delete(name);pcDraft.delete(name);renderLocalApps();queueRule('desktop');};
    item.append(label,policy,remove);
    return item;
  }));
}
function addProgram(){
  const name=$('executable').value.trim().toLowerCase();
  if(!name)return;
  if((desktopConfig.os==='windows' && !name.endsWith('.exe')) || !name.includes('.')){
    toast(t('badApp'));return;
  }
  if(selectedPc.size>=64 && !selectedPc.has(name))return toast(t('maxApps'));
  selectedPc.add(name);
  $('executable').value='';
  renderLocalApps();
  queueRule('desktop');
}
function renderPhoneChoices(){
  const term=$('filter').value.toLowerCase();
  $('appList').replaceChildren(...phoneList.filter(app=>app.name.toLowerCase().includes(term)).map(app=>{
    const row=document.createElement('div'), label=document.createElement('label'), box=document.createElement('input');
    row.className='phoneChoice';
    label.className='row grow';
    box.type='checkbox';
    box.checked=selectedPhone.has(app.id);
    label.append(box,document.createTextNode(app.name));
    row.append(label);
    function showMode(){
      const type=timerControl(app.id,app.name,limitDraft,true,value=>{
        selectedPhone.set(app.id,value==='always'?'always':'all');
      });
      type.resetMode(selectedPhone.get(app.id)==='always');
      row.append(type);
    }
    if(box.checked)showMode();
    box.onchange=()=>{
      if(box.checked){
        if(selectedPhone.size>=64){box.checked=false;toast(t('maxApps'));return;}
        selectedPhone.set(app.id,'all');
        showMode();
      } else {
        selectedPhone.delete(app.id);
        limitDraft.delete(app.id);
        row.querySelector('.extraMode')?.remove();
      }
      queueRule('phone');
    };
    return row;
  }));
}
window.tempoApps=(requestId,apps)=>{
  if(page!=='rules' || requestId!==String(rulesRequest))return;
  $('appList').removeAttribute('aria-busy');
  const target=focusApp;
  focusApp=null;
  $('appsPending').hidden=Array.isArray(apps);
  if(!Array.isArray(apps)){
    $('appsPending').textContent=t('appsUnavailable');
    return;
  }
  phoneList=apps.sort((a,b)=>Number(selectedPhone.has(b.id))-Number(selectedPhone.has(a.id)));
  renderPhoneChoices();
  if(target)focusMinutes(target);
  motion.appear($('appList'),6,180);
};
const sections={youtube:'Shorts',instagram:'Reels'};
const modeLabels={off:'off',all:'timedApp',always:'blockMode'};
const sectionDraft=new Map(), limitDraft=new Map(), pcDraft=new Map();
const timerFields=new Map();

// Keep the host format compatible with older clients. Remember the section's
// own choice while a stricter app setting temporarily takes precedence.
function readModes(id,rules){
  const key=sections[id]?.toLowerCase();
  const app=key && rules[id]===key?'off':rules[id];
  const section=key && rules['block_'+key]?'always':key && rules[id]===key?'all':'off';
  return {app,section};
}
function writeChoice(id,rules){
  const key=sections[id]?.toLowerCase(), app=$(id).value;
  rules[id]=app;
  if(!key)return;
  const section=sectionDraft.get(id);
  rules['block_'+key]=section==='always';
  if(app==='off' && section==='all')rules[id]=key;
}
function setModeValue(field,mode,disabled,animate){
  const select=$(field), button=$(field+'Picker'), value=$(field+'Value');
  if(select.value!==mode)select.value=mode;
  select.disabled=disabled;
  if(!button)return;
  button.disabled=disabled;
  if(value.dataset.mode!==mode || value.textContent!==t(modeLabels[mode])){
    value.dataset.mode=mode;
    value.textContent=t(modeLabels[mode]);
    if(animate)motion.appear(value,4,150);
  }
}
function updateService(id,animate=false){
  const app=$(id).value, key=sections[id]?.toLowerCase();
  setModeValue(id,app,false,animate);
  if(key){
    const preferred=sectionDraft.get(id);
    const mode=app==='always' || preferred==='always'?'always':app==='all'?'all':preferred;
    const free=$(key).options[0];
    free.hidden=free.disabled=app!=='off';
    setModeValue(key,mode,app==='always',animate);
  }
  const timed=app==='all'||(key && $(key).value==='all');
  const field=timerFields.get(id);
  field.hidden=!timed;
  field.querySelector('input').disabled=!timed || !limitDraft.has(id);
}
function serviceHint(id,blocked,always){
  const app=$(id).value, key=sections[id]?.toLowerCase(), mode=key && $(key).value;
  if(app==='always')return 'alwaysHint';
  if(app==='all'){
    if(mode==='always')return blocked?'closedMixed':always?'pauseExcept':'mixedHint';
    return blocked?'wholeClosed':always?'pauseOnly':'timedHint';
  }
  if(mode==='always')return 'sectionHint';
  if(mode==='all')return blocked?'sectionClosed':always?'pauseSection':'sectionTimedHint';
  return 'noLimitHint';
}
function renderRuleHints(){
  const paused=onBreak(state), blocked=state.blocked, always=state.rules.always;
  const budget=paused?t('sharedPause'):always?t('sharedAlways'):blocked?t('sharedEmpty')
    :t('sharedLeft')+' · '+formatClock(state.remaining_seconds);
  if($('ruleBudget').textContent!==budget)$('ruleBudget').textContent=budget;
  $('ruleBudget').classList.toggle('closed',blocked);
  for(const id of Object.keys(services)){
    const hint=$(id+'Hint'), custom=limitDraft.has(id) && !timerFields.get(id).hidden;
    const spent=state.app_timers?.[id]?.used_seconds||0;
    const limit=limitDraft.get(id)*60;
    const empty=custom?!paused && spent>=limit:blocked;
    const key=serviceHint(id,empty,!custom && always);
    const message=t(key).replace('{section}',sections[id]);
    if(hint.textContent!==message)hint.textContent=message;
    // Keep straightforward choices self-explanatory, and explain exceptions.
    hint.hidden=['noLimitHint','timedHint','mixedHint','sectionHint','sectionTimedHint'].includes(key);
    hint.classList.toggle('closed',['alwaysHint','wholeClosed','closedMixed','sectionClosed'].includes(key));
  }
}
const rulePicker=$('rulePicker');
function pickRule(id,field){
  const select=$(field), choices=$('ruleChoices'), isSection=id!==field;
  const title=services[id]+' · '+(isSection?sections[id]:t('wholeApp'));
  $('rulePickerTitle').replaceChildren($(id+'Title').firstElementChild.cloneNode(true),title);
  const hints=isSection?{
    off:'sectionOff',all:$(id).value==='all'?'sectionShared':'sectionTime',always:'sectionBlock'
  }:{off:sections[id]?'appOpen':'noLimitHint',all:id==='youtube'?'videoTime':'timedHint',always:'alwaysHint'};
  choices.replaceChildren(...Array.from(select.options).filter(option=>!option.disabled).map(option=>{
    const button=$('ruleChoice').content.firstElementChild.cloneNode(true);
    button.dataset.choice=option.value;
    button.setAttribute('aria-pressed',String(option.selected));
    button.querySelector('b').textContent=option.textContent;
    button.querySelector('small').textContent=t(hints[option.value]).replace('{section}',sections[id]);
    button.onclick=()=>{
      select.value=option.value;
      select.dispatchEvent(new Event('change',{bubbles:true}));
      rulePicker.close();
    };
    return button;
  }));
  const current=choices.querySelector('[aria-pressed=true]');
  current.autofocus=true;
  rulePicker.showModal();
  current.focus();
}
$('rulePickerClose').onclick=()=>rulePicker.close();
rulePicker.onclick=e=>{ if(e.target===rulePicker)rulePicker.close(); };
$('ruleChoices').onkeydown=e=>{
  const choices=Array.from(e.currentTarget.children), i=choices.indexOf(document.activeElement);
  const index={ArrowUp:(i+choices.length-1)%choices.length,ArrowDown:(i+1)%choices.length,
    Home:0,End:choices.length-1}[e.key];
  if(Number.isInteger(index)){ e.preventDefault(); choices[index].focus(); }
};
// The timer selector never changes the app's access mode. Its draft survives
// Android filtering and is submitted only for rules that can spend time.
function timerControl(id,name,draft,policy=false,change=()=>{}){
  const scope=policy?(draft===pcDraft?'desktop':'phone'):id;
  const line=document.createElement('div'), mode=document.createElement('select');
  const minutes=document.createElement('input'), unit=document.createElement('span');
  line.className=policy?'extraMode':'timeMode';
  mode.setAttribute('aria-label',name+' · '+t(policy?'phoneMode':'timeSource'));
  if(!policy){
    const text=document.createElement('span');
    text.dataset.t='timeSource';
    text.textContent=t('timeSource');
    text.className='grow';
    mode.id=id+'Timer';
    minutes.id=id+'Minutes';
    line.append(text);
  }
  for(const [value,key] of [['all','sharedTime'],['custom','ownTime'],['always','blockMode']]){
    if(value==='always' && !policy)continue;
    const option=new Option(t(key),value);
    option.dataset.t=key;
    mode.add(option);
  }
  minutes.type='number';
  minutes.dataset.timer=id;
  minutes.inputMode='numeric';
  minutes.min=1; minutes.max=1440; minutes.required=true;
  minutes.setAttribute('aria-label',name+' · '+t('minutes'));
  unit.dataset.t='min';
  unit.textContent=t('min');
  const entry=document.createElement('span');
  entry.className='timerInput';
  entry.append(minutes,unit);
  const dropdown=document.createElement('span');
  dropdown.className='timerSelect';
  dropdown.append(mode);
  line.append(dropdown,entry);
  line.resetMode=blocked=>{
    mode.setAttribute('aria-label',name+' · '+t(policy?'phoneMode':'timeSource'));
    minutes.setAttribute('aria-label',name+' · '+t('minutes'));
    mode.value=blocked?'always':draft.has(id)?'custom':'all';
    minutes.value=draft.get(id)??Math.max(1,Math.ceil(state.limit_seconds/60));
    entry.hidden=minutes.disabled=mode.value!=='custom';
  };
  mode.onchange=()=>{
    const custom=mode.value==='custom';
    if(custom)draft.set(id,Number(minutes.value));
    else draft.delete(id);
    entry.hidden=minutes.disabled=!custom;
    change(mode.value);
    if(custom)motion.appear(entry,4);
    queueRule(scope);
  };
  minutes.oninput=()=>{
    if(!minutes.validity.valid){setSaveStatus('invalid');return;}
    draft.set(id,minutes.valueAsNumber);
    if(!policy)renderRuleHints();
    queueRule(scope,500);
  };
  minutes.onblur=()=>{
    if(!minutes.validity.valid){
      minutes.value=draft.get(id)??Math.ceil(state.limit_seconds/60);
      toast(t('invalidMinutes'));
    }
    flushRules();
  };
  return line;
}
for(const [id,name] of Object.entries(services)){
  const timer=timerControl(id,name,limitDraft,false,renderRuleHints);
  timerFields.set(id,timer);
  $(id+'Hint').before(timer);
  for(const field of [id,sections[id]?.toLowerCase()].filter(Boolean)){
    const select=$(field), row=select.parentElement, label=row.querySelector('label');
    for(const [value,key] of Object.entries(modeLabels)){
      const option=new Option(t(key),value);
      option.dataset.t=key;
      select.add(option);
    }
    label.id=field+'Label';
    select.setAttribute('aria-labelledby',id+'Title '+label.id);
    select.setAttribute('aria-describedby',id+'Hint');
    select.onchange=()=>{
      if(field!==id)sectionDraft.set(id,select.value);
      updateService(id,true);
      renderRuleHints();
      queueRule(id);
    };
    if(typeof rulePicker.showModal!=='function')continue;
    const trigger=$('ruleTrigger').content.firstElementChild.cloneNode(true);
    trigger.id=field+'Picker';
    const title=trigger.querySelector('.ruleText');
    title.id=field+'Caption';
    title.textContent=label.textContent;
    if(field===id)title.dataset.t='wholeApp';
    trigger.querySelector('.ruleValue').id=field+'Value';
    trigger.setAttribute('aria-labelledby',id+'Title '+title.id+' '+field+'Value');
    trigger.setAttribute('aria-describedby',id+'Hint');
    trigger.onclick=()=>pickRule(id,field);
    select.hidden=label.hidden=true;
    row.append(trigger);
  }
}
async function openRules(){
  if(!state?.rules) return;
  focusApp=null;
  if(ruleWriter || unsaved.size){
    show('rules');
    flushRules();
    return;
  }
  const requestId=++rulesRequest;
  const rules=state.rules;
  limitDraft.clear();
  for(const [key,seconds] of Object.entries(rules.app_limits||{}))limitDraft.set(key,seconds/60);
  for(const id of Object.keys(services)){
    const {app,section}=readModes(id,rules);
    $(id).value=app;
    sectionDraft.set(id,section);
    timerFields.get(id).resetMode(false);
    updateService(id);
  }
  renderRuleHints();
  $('pcRules').hidden=true;
  $('phoneRules').hidden=true;
  // Keep selections from other paired phones, even when this picker can't list them.
  selectedPhone=new Map(rules.apps.map(id=>[id,'all']));
  for(const id of rules.blocked_apps||[])selectedPhone.set(id,'always');
  const canList=android && (android.requestLaunchableApps || android.launchableApps);
  if(canList) {
    $('phoneRules').hidden=false;
    $('filter').value='';
    $('filter').placeholder=t('find');
    $('appsPending').textContent=t('loadingApps');
    $('appsPending').hidden=false;
    $('appList').setAttribute('aria-busy','true');
    phoneList=[];
    $('appList').replaceChildren();
  } else if(!android) {
    try {
      const config=await request('desktop');
      if(requestId!==rulesRequest)return;
      desktopConfig=config;
    }
    catch {toast(t('error'));return;}
    pcDraft.clear();
    for(const [key,seconds] of Object.entries(desktopConfig.app_limits||{}))pcDraft.set(key,seconds/60);
    selectedBlockedPc=new Set(desktopConfig.blocked_apps||[]);
    selectedPc=new Set([...desktopConfig.apps,...selectedBlockedPc]);
    const win=desktopConfig.os==='windows';
    $('pcRules').hidden=!win && desktopConfig.os!=='macos';
    $('browse').hidden=!win;
    $('pcHelp').textContent=t(win?'winHelp':'macHelp');
    $('executable').value='';
    $('executable').placeholder=win?'Example.exe':'com.example.app';
    renderLocalApps();
  }
  show('rules');
  if(canList){
    try{
      if(android.requestLaunchableApps)android.requestLaunchableApps(String(requestId));
      else window.tempoApps(String(requestId),JSON.parse(android.launchableApps()));
    }catch{window.tempoApps(String(requestId),null);}
  }
}
$('manage').onclick=()=>page==='rules'?show():openRules();
function displayBrowserGuard(info) {
  const unified=typeof android?.setBrowserGuard==='function';
  const chrome=typeof android?.setChromeGuard==='function';
  const others=typeof android?.setOtherBrowsersGuard==='function';
  $('browserGuards').hidden=!unified && !chrome && !others;
  const chromeOn=chrome && info?.chromeGuard===true;
  const othersOn=others && info?.otherBrowsersGuard===true;
  const partial=unified ? info?.browserGuardPartial===true : chrome && others && chromeOn!==othersOn;
  const toggle=$('browserGuard');
  // A mixed checkbox stays within the old permission scope. Its first click opts out.
  toggle.checked=partial || (unified ? info?.browserGuard===true : chromeOn || othersOn);
  toggle.indeterminate=partial;
  toggle.setAttribute('role',partial?'checkbox':'switch');
  $('browserGuardPartial').hidden=!partial;
}
$('browserGuard').onchange=e=>{
  const enabled=e.target.checked;
  if(typeof android?.setBrowserGuard==='function') android.setBrowserGuard(enabled);
  else {
    android?.setChromeGuard?.(enabled);
    android?.setOtherBrowsersGuard?.(enabled);
  }
  displayBrowserGuard(phone());
};
$('filter').oninput=renderPhoneChoices;
$('browse').onclick=()=>$('pickFile').click();
$('pickFile').onchange=e=>{
  $('executable').value=e.target.files[0]?.name||'';
  e.target.value='';
  addProgram();
};
$('addApp').onclick=addProgram;
$('executable').onkeydown=e=>{ if(e.key==='Enter'){e.preventDefault();addProgram();} };
// Store only the parts touched by this editor. An edit on the phone must
// not resend a stale snapshot of every site or every desktop program.
const unsaved=new Map(), checks=new Map();
let writeDelay,ruleWriter=false,ruleEpoch=0;
function setSaveStatus(status){
  $('rules').dataset.save=status;
  $('ruleSaveError').hidden=status!=='error';
}
function queueRule(scope,delay=0){
  unsaved.set(scope,Symbol());
  clearTimeout(writeDelay);
  setSaveStatus('pending');
  if(delay)writeDelay=setTimeout(flushRules,delay);
  else flushRules();
}
function sharedRules(changes){
  const rules={...state.rules}, limits={...rules.app_limits};
  if(changes.has('phone')){
    const blocked=[];
    for(const id of rules.apps)delete limits[id];
    rules.apps=[];
    for(const [id,mode] of selectedPhone){
      if(mode==='always')blocked.push(id);
      else{
        rules.apps.push(id);
        if(limitDraft.has(id))limits[id]=limitDraft.get(id)*60;
      }
    }
    if(blocked.length || rules.blocked_apps)rules.blocked_apps=blocked;
  }
  for(const id of Object.keys(services)){
    if(!changes.has(id))continue;
    writeChoice(id,rules);
    delete limits[id];
    if(!timerFields.get(id).hidden && limitDraft.has(id))limits[id]=limitDraft.get(id)*60;
  }
  // An empty map explicitly clears a previous custom timer on newer hosts.
  if(Object.keys(limits).length || rules.app_limits)rules.app_limits=limits;
  return rules;
}
function desktopRules(){
  const apps=[...selectedPc].filter(name=>!selectedBlockedPc.has(name)).sort();
  const blocked_apps=[...selectedBlockedPc].sort();
  const app_limits=Object.fromEntries(apps.filter(id=>pcDraft.has(id)).map(id=>[id,pcDraft.get(id)*60]));
  return {apps,blocked_apps,app_limits};
}
function markSaved(id){
  if(!services[id] || page!=='rules')return;
  const card=$(id+'Title').parentElement;
  card.classList.add('saved');
  clearTimeout(checks.get(id));
  checks.set(id,setTimeout(()=>card.classList.remove('saved'),900));
}
async function flushRules(){
  clearTimeout(writeDelay);
  writeDelay=undefined;
  if(ruleWriter)return;
  const epoch=ruleEpoch;
  ruleWriter=true;
  let failed=false;
  try{
    // One writer, with a new revision for each change. A late reply cannot
    // clear a second edit to the same field.
    while(unsaved.size && !writeDelay && epoch===ruleEpoch){
      const local=unsaved.has('desktop');
      const changes=new Map([...unsaved].filter(([key])=>(key==='desktop')===local));
      const body=local?desktopRules():sharedRules(changes);
      try{
        const result=await request(local?'desktop':'rules',body);
        if(epoch!==ruleEpoch)return;
        if(local){
          const config=await request('desktop');
          if(epoch!==ruleEpoch)return;
          desktopConfig=config;
        }
        ++latest;
        render(result);
      }catch{
        if(epoch===ruleEpoch)failed=true;
        break;
      }
      for(const [id,revision] of changes){
        if(unsaved.get(id)!==revision)continue;
        unsaved.delete(id);
        markSaved(id);
      }
    }
  }finally{
    ruleWriter=false;
    if(epoch===ruleEpoch){
      const invalid=$('rules').querySelector('.timerInput input:invalid');
      setSaveStatus(failed?'error':invalid?'invalid':unsaved.size?'pending':'idle');
    }
  }
}
$('retryRules').onclick=()=>{setSaveStatus('pending');flushRules();};
$('rules').onsubmit=e=>{e.preventDefault();flushRules();};
window.addEventListener('pagehide',flushRules);
document.addEventListener('visibilitychange',()=>{if(document.hidden && writeDelay)flushRules();});
$('timed').onclick=()=>setMode(false);
$('always').onclick=()=>setMode(true);
function openDailyLimit(){
  if(!state)return;
  if(!android && location.hash==='#limits')history.replaceState(null,'',location.pathname+location.search);
  show('limits');
  if(permanent)$('always').focus({preventScroll:true});
  else {
    $('minutes').focus({preventScroll:true});
    $('minutes').select();
  }
}
$('edit').onclick=$('editDial').onclick=openDailyLimit;
window.addEventListener('hashchange',()=>{if(!android && location.hash==='#limits')openDailyLimit();});
document.addEventListener('keydown',e=>{ if(e.key==='Escape' && !rulePicker.open) show(); });
$('choices').onclick=e=>{if(e.target.tagName==='BUTTON') $('minutes').value=e.target.textContent;};
$('limits').onsubmit=async e=>{
  e.preventDefault();
  if(await refresh('limit',{limit_seconds:permanent?state.limit_seconds:60*Number($('minutes').value),always:permanent})) {show();toast(t('changed'));}
};
document.querySelectorAll('[data-pause]').forEach(btn=>{
  const minutes=Number(btn.dataset.pause);
  btn.onclick=()=>refresh('pause',{minutes});
});

let timeout;
window.addEventListener('message',e=>{
  if(android || desktopWindow || e.source!==window || e.origin!==location.origin) return;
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
  clearConnection();
  show();
  if(await refresh()) {
    const info=phone();
    if(!info.guardRunning) show('protection');
    else if(!synced(info,state))toast(t(info.updateHost?'updateHost':'offlineLimits'));
    else toast(t('paired'));
  } else show('pairing');
}
$('usb').onclick=async()=>{
  try {const response=await request('usb'); await save(local,response.token);}
  catch {toast(t('pairError'));}
};
$('login').onsubmit=e=>{ e.preventDefault();save($('origin').value.trim(),$('token').value.trim()); };
function clearConnection(){
  ++ruleEpoch;
  unsaved.clear();
  clearTimeout(writeDelay);
  setSaveStatus('idle');
  ++latest;
  state=null;
  lastSummary=null;
  $('edit').disabled=$('editDial').disabled=$('manage').disabled=true;
  $('syncStatus').hidden=true;
  $('devices').replaceChildren();
}
$('disconnect').onclick=()=>{
  android.disconnect();
  clearConnection();
  show();
  poll();
};
const pairUI=initPairing();
window.addEventListener('focus',poll);
document.addEventListener('visibilitychange',poll);
show();
if(!android)pingBrowser();
if(!android)request('desktop').then(config=>{desktopConfig=config;displayBrowser();if(state?.rules){renderSummary(state.rules);renderTimers(state);}}).catch(()=>{});
poll();
