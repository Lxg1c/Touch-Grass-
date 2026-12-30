// Shared by the settings page and isolated content scripts. All labels are
// local, including when a linked host is unreachable.
(() => {
  const languages = ['en', 'ru', 'de', 'es'];
  const copy = {
    title: ['Daily limit', 'Лимит на день', 'Tageslimit', 'Límite diario'],
    intro: ['One timer for all your devices', 'Один таймер для всех устройств',
      'Ein Timer für alle Geräte', 'Un temporizador para todos tus dispositivos'],
    info: [
      'Link this browser in the desktop dashboard, or enter your server address and connection key here.',
      'Подключите браузер в приложении на компьютере или укажите здесь адрес сервера и ключ подключения.',
      'Verbinde diesen Browser über das Dashboard auf deinem Computer oder gib hier Serveradresse und Schlüssel ein.',
      'Vincula este navegador desde el panel del ordenador o introduce aquí la dirección del servidor y la clave.',
    ],
    open: ['Open dashboard', 'Открыть панель управления', 'Dashboard öffnen', 'Abrir panel'],
    manual: ['Connect manually', 'Подключить вручную', 'Manuell verbinden', 'Conexión manual'],
    connection: ['Browser connection', 'Подключение браузера', 'Browserverbindung', 'Conexión del navegador'],
    origin: ['Server address', 'Адрес сервера', 'Serveradresse', 'Dirección del servidor'],
    key: ['Connection key', 'Ключ подключения', 'Verbindungsschlüssel', 'Clave de conexión'],
    note: [
      'Only enter a key for a server you trust. Use HTTPS for a remote server.',
      'Вводите ключ только для доверенного сервера. Для удалённого сервера нужен HTTPS.',
      'Gib den Schlüssel nur für vertrauenswürdige Server ein. Externe Server erfordern HTTPS.',
      'Usa la clave solo con servidores de confianza. Los servidores remotos requieren HTTPS.',
    ],
    connect: ['Connect', 'Подключить', 'Verbinden', 'Conectar'],
    update: ['Update connection', 'Обновить подключение', 'Verbindung aktualisieren', 'Actualizar conexión'],
    enter: ['Paste the key', 'Вставьте ключ', 'Schlüssel einfügen', 'Pega la clave'],
    replace: ['Enter a new key to reconnect', 'Введите новый ключ для замены',
      'Neuen Schlüssel eingeben', 'Introduce una nueva clave'],
    unlink: ['Disconnect this browser', 'Отключить этот браузер',
      'Browser trennen', 'Desconectar este navegador'],
    linked: ['Linked', 'Подключено', 'Verbunden', 'Conectado'],
    unlinked: ['Not linked', 'Не подключено', 'Nicht verbunden', 'Sin conexión'],
    left: ['Remaining today', 'Осталось сегодня', 'Heute übrig', 'Tiempo restante hoy'],
    paused: ['Break remaining', 'До конца паузы', 'Verbleibende Pause', 'Pausa restante'],
    used: ['used', 'потрачено', 'genutzt', 'de uso'],
    resume: ['Resume limit', 'Возобновить лимит', 'Limit fortsetzen', 'Reactivar límite'],
    pause: ['Pause for', 'Пауза на', 'Pausieren für', 'Pausar durante'],
    min: ['min', 'мин', 'Min.', 'min'],
    hour: ['h', 'ч', 'Std.', 'h'],
    address: [
      'Enter the server address without a path. Remote servers require HTTPS.',
      'Укажите адрес сервера без пути и параметров. Для удалённого сервера нужен HTTPS.',
      'Gib die Serveradresse ohne Pfad an. Externe Server erfordern HTTPS.',
      'Introduce la dirección del servidor sin ruta. Los servidores remotos requieren HTTPS.',
    ],
    permission: ['The browser denied access to this server.', 'Браузер не разрешил доступ к серверу.',
      'Der Browser hat den Serverzugriff verweigert.', 'El navegador ha denegado el acceso al servidor.'],
    token: ['Check the connection key and try again.', 'Проверьте ключ подключения.',
      'Prüfe den Schlüssel und versuche es erneut.', 'Comprueba la clave e inténtalo de nuevo.'],
    network: [
      'Unable to connect. Check the address and make sure the server is running.',
      'Не удалось подключиться. Проверьте адрес сервера и убедитесь, что он запущен.',
      'Verbindung fehlgeschlagen. Prüfe die Adresse und ob der Server läuft.',
      'No se pudo conectar. Verifica la dirección y comprueba que el servidor esté activo.',
    ],
    permanent: ['Always blocked', 'Постоянная блокировка', 'Immer gesperrt', 'Bloqueo permanente'],
    limit: ['Daily limit reached', 'Лимит на сегодня исчерпан', 'Tageslimit erreicht', 'Límite diario alcanzado'],
    offlineTitle: ['Server offline', 'Нет связи с сервером', 'Server offline', 'Servidor sin conexión'],
    keyTitle: ['Reconnect this browser', 'Подключите браузер заново',
      'Browser erneut verbinden', 'Vuelve a conectar este navegador'],
    help: [
      'Pause the limit for 5, 15 or 30 minutes to continue.',
      'Чтобы продолжить, приостановите лимит на 5, 15 или 30 минут.',
      'Pausiere das Limit für 5, 15 oder 30 Minuten, um fortzufahren.',
      'Pausa el límite durante 5, 15 o 30 minutos para continuar.',
    ],
    offline: ['Waiting for the server to reconnect.', 'Дождитесь восстановления связи с сервером.',
      'Warte auf die Verbindung zum Server.', 'Esperando a que se restablezca la conexión.'],
    reconnect: ['Check the server address and connection key.', 'Проверьте адрес сервера и ключ подключения.',
      'Prüfe die Serveradresse und den Schlüssel.', 'Comprueba la dirección del servidor y la clave.'],
    feed: ['Go to home feed', 'На главную', 'Zur Startseite', 'Volver al inicio'],
    openApp: ['Open Touch Grass!', 'Открыть Touch Grass!', 'Touch Grass! öffnen', 'Abrir Touch Grass!'],
    dismiss: ['Dismiss', 'Закрыть', 'Schließen', 'Cerrar'],
    reel: ['Reel blocked', 'Reel заблокирован', 'Reel gesperrt', 'Reel bloqueado'],
  };
  const translations = languages.map((language, index) => ({
    language,
    ...Object.fromEntries(Object.entries(copy).map(([key, values]) => [key, values[index]])),
  }));
  globalThis.grassLabels = (language = navigator.language) =>
    translations[languages.indexOf(language?.split('-')[0])] || translations[0];
})();
