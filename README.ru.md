[English](README.md) · Русский

<p align="center"><img src="docs/media/banner-ru.png" width="100%" alt="Touch Grass! Таймер для приложений и сайтов на компьютере и телефоне."></p>

<p align="center"><b>Один дневной лимит для компьютеров и телефона на Android</b><br>Выделите час на YouTube. Посмотрите 20 минут на телефоне, и у вас останется 40 минут на всех устройствах вместе.</p>

<p align="center"><a href="#закройте-shorts-и-оставьте-youtube-доступным">YouTube без Shorts</a>　·　<a href="#выделите-youtube-отдельные-30-минут">Свой таймер</a>　·　<a href="#начните-перерыв-на-телефоне-и-закончите-на-компьютере">Общая пауза</a></p>

<p align="center">
  <a href="https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.6.9-preview/TouchGrass-Windows-Setup.zip"><img src="docs/media/windows.svg" width="23%" alt="Скачать ZIP с установщиком для Windows x64"></a>
  <a href="https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.6.9-preview/TouchGrass-Android-debug.apk"><img src="docs/media/android.svg" width="23%" alt="Скачать APK для Android 8 и новее"></a>
  <a href="https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.6.9-preview/TouchGrass-macOS-arm64.zip"><img src="docs/media/macos.svg" width="23%" alt="Скачать ZIP для macOS на Apple silicon"></a>
  <a href="https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.6.9-preview/TouchGrass-Extension.zip"><img src="docs/media/chromium.svg" width="23%" alt="Скачать расширение для Chrome, Edge и совместимых браузеров"></a>
</p>

<p align="center"><a href="https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.6.9-preview/TouchGrass-Windows-x64.exe">Windows без установки</a>　·　<a href="https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.6.9-preview/TouchGrass-macOS-x64.zip">macOS Intel</a>　·　<a href="https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.6.9-preview/TouchGrass-Firefox.zip">Firefox Preview</a>　·　<a href="https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.6.9-preview/SHA256SUMS.txt">SHA-256</a>　·　<a href="https://github.com/Lxg1c/Touch-Grass-/releases/tag/v0.6.9-preview">Выпуск 0.6.9 Preview</a></p>

<p align="center"><a href="docs/guide.ru.md">Руководство</a>　·　<a href="docs/guide.ru.md#quick-start">Установка</a>　·　<a href="docs/guide.ru.md#connect-without-a-cable">Без кабеля</a>　·　<a href="docs/guide.ru.md#counting-and-privacy">Приватность</a>　·　<a href="docs/guide.ru.md#build-from-source">Сборка</a></p>

## Быстрый старт

| Где начать | Первые шаги |
| --- | --- |
| **Windows** | Полностью распакуйте ZIP с установщиком и запустите `Install.cmd`. Чтобы снова открыть панель, нажмите на значок травы в области уведомлений. |
| **macOS** | Распакуйте архив для вашего Mac и откройте `TouchGrass.command`. Оставьте терминал открытым. |
| **Android 8+** | Установите APK и [подключите телефон к компьютеру](docs/guide.ru.md#3-android-по-usb). В разделе **Настройки → Защита телефона** выберите **Блокировка приложений**, **YouTube в фоне** или обе службы. |
| **Chrome или Edge 120+** | Распакуйте ZIP. На странице расширений браузера включите **Режим разработчика**, нажмите **Загрузить распакованное расширение** и выберите папку с файлами. [Расширение](docs/guide.ru.md#extension) может работать самостоятельно, даже без интернета. |

Чтобы приложение на компьютере само проверяло сайты, выберите **Этот браузер → Включить без расширения**. Если установили расширение, выберите **+ → Подключить браузер**, чтобы пользоваться общим таймером.

<details>
<summary><b>Перед установкой или обновлением тестовой версии</b></summary>

Сверьте контрольные суммы SHA-256 с файлом из того же выпуска. У сборок для компьютера нет подписи издателя. Сборки для Mac не прошли нотариальную проверку Apple. APK подписан временным отладочным ключом. Если Android потребует удалить старую версию, подключите телефон заново. [Тестовая версия для Firefox](docs/guide.ru.md#extension) без подписи предназначена для разработчиков.

[Как обновить приложение](docs/guide.ru.md#обновление-и-удаление) · [Разрешения и восстановление работы Android](android/README.md#permission-troubleshooting)

</details>

## Закройте Shorts и оставьте YouTube доступным

Откройте **Приложения и сайты → YouTube**. Выберите **Приложение → Без лимита** и **Shorts → Блокировать**. Обычные видео и YouTube Music останутся доступны, даже если на общем таймере ноль. Так же можно закрыть только **Reels** в Instagram.

<p align="center"><img src="docs/media/shorts-ru.gif" width="100%" alt="Для YouTube выбран режим «Без лимита», а для Shorts — «Блокировать»"></p>

<p align="center"><sub>Во всех трёх примерах показан настоящий интерфейс с условными данными о расходе времени.</sub></p>

## Выделите YouTube отдельные 30 минут

Оставьте Shorts заблокированными. Выберите **Приложение → По таймеру** и **Таймер → Свой**, затем введите **30** минут. Обычные видео и музыка теперь расходуют только своё время. Чтобы вернуть их на общий таймер, выберите **Общий**.

<p align="center"><img src="docs/media/timer-ru.gif" width="100%" alt="Настройка отдельного таймера YouTube на 30 минут в день с постоянной блокировкой Shorts"></p>

Правила сохраняются автоматически. Новое число минут применяется после короткой паузы во вводе. Чтобы изменить общее время, откройте **Лимит на день** и нажмите **Сохранить лимит**. Подробнее о [правилах для TikTok и других приложений](docs/guide.ru.md#choose-what-counts).

## Начните перерыв на телефоне и закончите на компьютере

В строке **Пауза** нажмите **5 мин**, **15 мин** или **30 мин**. Перерыв действует на общий и отдельные таймеры всех подключённых устройств. Чтобы закончить его раньше, нажмите **Вернуть лимит** на любом из них. Приложения и разделы с режимом **Блокировать** остаются закрытыми во время перерыва.

<p align="center"><img src="docs/media/sync-ru.gif" width="100%" alt="Пауза на телефоне Android и досрочное завершение перерыва с компьютера"></p>

Для синхронизации один компьютер должен оставаться доступным и не уходить в спящий режим. Android можно подключить по USB. Для телефона без кабеля или браузера на втором компьютере настройте [частное подключение по HTTPS](docs/guide.ru.md#connect-without-a-cable). [Проверьте синхронизацию](docs/guide.ru.md#check-the-shared-limit) с лимитом в одну минуту.

<details>
<summary><b>Какие ролики всё ещё могут быть видны или слышны?</b></summary>

Расширение скрывает распознанные Shorts и Reels в поддерживаемых лентах. На Android приложение может закрыть вкладку замком или выйти из просмотра ролика. Карточки в ленте YouTube остаются видимыми. В Instagram звук может продолжаться под заглушкой видео. Для фонового YouTube нужен управляемый медиасеанс. Изменения интерфейса браузера и энергосбережение могут помешать распознаванию.

[Как работает блокировка на разных платформах](docs/guide.ru.md#что-происходит-с-shorts-и-reels-в-ленте) · [Если не работает защита телефона](android/README.md#phone-protection)

</details>
