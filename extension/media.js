(() => {
  if (globalThis.tempoPlayer) return;
  globalThis.tempoPlayer = true;

  const text = navigator.language.startsWith('ru') ? {
    limit: 'Лимит на сегодня исчерпан',
    network: 'Нет связи с Tempo',
    token: 'Подключите Tempo заново',
    help: 'Приостановите лимит в Tempo, чтобы продолжить.',
    offline: 'Воспроизведение остановлено до восстановления связи.',
    open: 'Открыть Tempo',
    dismiss: 'Закрыть',
  } : {
    limit: 'Daily limit reached',
    network: 'Tempo is offline',
    token: 'Reconnect Tempo',
    help: 'Pause the limit in Tempo to keep watching.',
    offline: 'Playback is paused until Tempo can reconnect.',
    open: 'Open Tempo',
    dismiss: 'Dismiss',
  };
  let port, lastActive, notice;
  let blocked = null;
  let suspended = false;

  function hide() {
    notice?.remove();
    notice = null;
  }

  // A small non-modal popover stays visible in fullscreen without intercepting
  // the rest of the page, including navigation, search and comments.
  function show(reason) {
    if (notice?.isConnected && notice.dataset.reason === reason) return;
    hide();
    notice = document.createElement('div');
    notice.dataset.reason = reason;
    notice.popover = 'manual';
    const root = notice.attachShadow({ mode: 'closed' });
    const css = new CSSStyleSheet();
    css.replaceSync(`
      :host {
        all: initial !important; position: fixed !important; inset: auto 0 16px !important;
        margin: auto !important; width: min(390px, calc(100vw - 24px)) !important;
        height: auto !important; color-scheme: dark !important;
      }
      section {
        font: 14px/1.45 system-ui, sans-serif; color: #faf9ff;
        display: grid; grid-template-columns: 35px 1fr 28px; gap: 5px 12px;
        background: rgba(25,24,31,.94); backdrop-filter: blur(25px);
        border: 1px solid #ffffff26; padding: 18px; border-radius: 20px;
        box-shadow: 0 12px 36px #0004;
      }
      i { width: 35px; height: 35px; background: #9281ff; border-radius: 11px;
          display: grid; place-items: center; grid-row: span 3; }
      i::before { content:''; width: 18px; height: 18px; transform: rotate(-20deg);
          border: 2px solid #1c143d; border-radius: 50%; border-top-color: transparent; }
      i::after { content:''; width: 3px; height: 9px; border-inline: 3px solid #1c143d;
          position: absolute; }
      b { align-self: center; font-size: 15px; }
      span { color: #c9c8d3; grid-column: 2 / -1; }
      button { cursor: pointer; color: inherit; background: #ffffff0f; border: 0;
          font: inherit; border-radius: 9px; font-size: 18px; }
      button:last-child { grid-column: 2 / -1; justify-self: start; color: #171136;
          font-size: 13px; font-weight: 600; background: #ac9fff; padding: 7px 14px;
          margin-top: 8px; }
      button:hover { filter: brightness(1.15); }
      @media (max-height: 220px), (max-width: 290px) {
        section { padding: 9px; grid-template-columns: 1fr 28px; gap: 3px; }
        i, span { display: none; }
        button:last-child { grid-column: 1 / -1; margin-top: 3px; }
      }
    `);
    root.adoptedStyleSheets = [css];
    const panel = document.createElement('section');
    panel.setAttribute('role', 'status');
    const label = document.createElement('b');
    label.textContent = text[reason];
    const detail = document.createElement('span');
    detail.textContent = reason === 'limit' ? text.help : text.offline;
    const close = document.createElement('button');
    close.textContent = '×';
    close.ariaLabel = text.dismiss;
    close.onclick = () => { hide(); sync(); };
    const open = document.createElement('button');
    open.textContent = text.open;
    open.onclick = () => port?.postMessage('dashboard');
    panel.append(document.createElement('i'), label, close, detail, open);
    root.append(panel);
    document.documentElement.append(notice);
    notice.showPopover();
  }

  function release() {
    const old = port;
    port = null;
    lastActive = undefined;
    old?.disconnect();
  }

  function connect() {
    const client = chrome.runtime.connect({ name: 'tempo:player' });
    port = client;
    client.onDisconnect.addListener(() => {
      if (client !== port) return;
      port = null;
      lastActive = undefined;
      setTimeout(sync, 500);
    });
    client.onMessage.addListener(result => {
      if (client !== port) return;
      blocked = ['limit', 'network', 'token'].includes(result) ? result : null;
      if (!blocked) hide();
      else if (notice) show(blocked);
      sync();
    });
  }

  function sync() {
    if (suspended || !chrome.runtime?.id) return;
    const playing = [...document.querySelectorAll('video,audio')].filter(media =>
      !media.paused && !media.ended &&
      !media.closest('ytd-moving-thumbnail-renderer, ytd-video-preview, #video-preview, #inline-preview-player'));
    if (blocked && playing.length) {
      for (const media of playing) media.pause();
      show(blocked);
    }
    const active = !blocked && playing.some(media => media.readyState >= 3 && !media.seeking);
    if (!active && !notice) return release();
    if (!port) connect();
    if (lastActive !== active) {
      lastActive = active;
      port.postMessage(active);
    }
  }

  // Capture events from players added after navigation, including Shorts and
  // embeds. Worker replies also trigger a scan, even with throttled page timers.
  for (const event of ['play', 'playing', 'pause', 'waiting', 'ended', 'emptied',
    'seeking', 'seeked', 'canplay', 'visibilitychange', 'yt-navigate-finish']) {
    document.addEventListener(event, sync, true);
  }
  document.addEventListener('yt-navigate-start', () => { hide(); sync(); });
  window.addEventListener('pagehide', () => { suspended = true; hide(); release(); });
  window.addEventListener('pageshow', () => { suspended = false; sync(); });
  sync();
})();
