(() => {
  const service = location.hostname.match(/(?:^|\.)(youtube(?:-nocookie)?|instagram|tiktok)\.com$/i)?.[1]
    ?.replace('-nocookie', '');
  if (!service) return;
  if (globalThis.tempoPlayer) return;
  globalThis.tempoPlayer = true;

  const text = navigator.language.startsWith('ru') ? {
    limit: 'Лимит на сегодня исчерпан',
    network: 'Нет связи с Tempo',
    token: 'Подключите Tempo заново',
    help: 'Приостановите лимит в Tempo, чтобы продолжить.',
    offline: 'Дождитесь восстановления связи с Tempo.',
    feed: 'На главную',
    open: 'Открыть Tempo',
    dismiss: 'Закрыть',
  } : {
    limit: 'Daily limit reached',
    network: 'Tempo is offline',
    token: 'Reconnect Tempo',
    help: 'Pause the limit in Tempo to keep watching.',
    offline: 'Waiting for Tempo to reconnect.',
    feed: 'Go to home feed',
    open: 'Open Tempo',
    dismiss: 'Dismiss',
  };
  let port, lastActive, notice;
  let decision;
  let suspended = false;

  // Classify routes locally. Never send a URL, media ID or service name.
  function scope() {
    const mode = decision?.rules?.[service];
    if (!mode || mode === 'off') return null;
    const path = location.pathname;
    if (mode === 'shorts' && !/^\/shorts(?:\/|$)/i.test(path)) return null;
    if (mode === 'reels' && !/^\/(?:[\w.]+\/)?reels?(?:\/|$)/i.test(path)) return null;
    if (mode === 'media' || window !== window.top || /^\/embed(?:\/|$)/i.test(path))
      return 'media';
    return mode;
  }

  function hide() {
    notice?.remove();
    notice = null;
  }

  // A modal dialog makes the page inert, including keyboard navigation. Embedded
  // players use a small notice so unrelated pages remain usable.
  function show(reason, mode) {
    if (!document.documentElement) return;
    const full = mode !== 'media';
    if (notice?.isConnected && notice.dataset.reason === reason && notice.dataset.scope === mode &&
        (full ? notice.open : notice.matches(':popover-open'))) return;
    hide();
    const host = document.createElement('div');
    notice = full ? document.createElement('dialog') : host;
    notice.dataset.reason = reason;
    notice.dataset.scope = mode;
    if (full) {
      notice.setAttribute('aria-label', text[reason]);
      notice.addEventListener('cancel', event => event.preventDefault());
      notice.style.cssText = [
        'position:fixed', 'inset:0', 'margin:0', 'padding:0', 'border:0', 'width:100%',
        'height:100%', 'max-width:none', 'max-height:none', 'background:#100f15',
        'overflow:hidden', 'pointer-events:auto', 'opacity:1', 'visibility:visible',
      ].map(entry => entry + ' !important').join(';');
      notice.append(host);
    } else notice.popover = 'manual';
    const root = host.attachShadow({ mode: 'closed' });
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
      :host(.screen) {
        position: absolute !important; inset: 0 !important; width: 100% !important;
        height: 100% !important; display: grid !important; place-items: center !important;
        background: radial-gradient(ellipse at 50% 30%, #302945, transparent 70%), #100f15 !important;
        overflow: auto !important; overscroll-behavior: contain !important;
      }
      .screen-panel {
        display: flex; flex-direction: column; align-items: center; gap: 12px;
        width: min(386px, calc(100vw - 32px)); padding: clamp(16px,5vw,36px);
        box-sizing: border-box; text-align: center; border-radius: 24px;
      }
      .screen-panel i { display: grid; width: 44px; height: 44px; border-radius: 14px; }
      .screen-panel b { font-size: 22px; line-height: 1.25; letter-spacing: -.5px; }
      .screen-panel span { display: block; }
      .screen-panel button { font-size: 14px; width: 100%; padding: 11px 15px; }
      .screen-panel button:last-child { order: 1; background: #ffffff10; color: inherit; margin: 0; }
      .screen-panel button.primary { order: 0; background: #ac9fff; color: #171136;
        font-size: 14px; font-weight: 600; margin-top: 9px; }
      .screen-panel button:focus-visible { outline: 2px solid #d5ccff; outline-offset: 3px; }
    `);
    root.adoptedStyleSheets = [css];
    const panel = document.createElement('section');
    panel.setAttribute('role', 'status');
    const label = document.createElement('b');
    label.textContent = text[reason];
    const detail = document.createElement('span');
    detail.textContent = reason === 'limit' ? text.help : text.offline;
    const open = document.createElement('button');
    open.textContent = text.open;
    open.onclick = () => port?.postMessage('dashboard');
    panel.append(document.createElement('i'), label);
    if (full) {
      host.className = 'screen';
      panel.className = 'screen-panel';
      panel.append(detail, open);
      open.className = 'primary';
      if (mode !== 'all') {
        const feed = document.createElement('button');
        feed.textContent = text.feed;
        feed.onclick = () => location.assign('/');
        panel.append(feed);
      }
    } else {
      const close = document.createElement('button');
      close.textContent = '×';
      close.ariaLabel = text.dismiss;
      close.onclick = () => { hide(); sync(); };
      panel.append(close, detail, open);
    }
    root.append(panel);
    document.documentElement.append(notice);
    if (full) notice.showModal();
    else notice.showPopover();
  }

  function release() {
    const old = port;
    port = null;
    lastActive = undefined;
    decision = null;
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
      decision = result;
      sync();
    });
  }

  function sync() {
    if (suspended || !chrome.runtime?.id) return;
    const mode = scope();
    const focus = window === window.top && !document.hidden && document.hasFocus();
    const playing = [...document.querySelectorAll('video,audio')].filter(media =>
      !media.paused && !media.ended);
    const blocked = mode && ['limit', 'network', 'token'].includes(decision?.status);
    if (blocked && (playing.length || notice || (mode !== 'media' && focus))) {
      for (const media of playing) media.pause();
      show(decision.status, mode);
    } else hide();
    const mediaActive = playing.some(media => media.readyState >= 3 && !media.seeking &&
      !media.closest('ytd-moving-thumbnail-renderer, ytd-video-preview, #video-preview, #inline-preview-player'));
    // Unknown, off and exempt routes poll the rules without charging. This also
    // lets the dashboard change a rule while a page is already open.
    if (!focus && !mediaActive && !notice) return release();
    const active = Boolean(mode && !blocked && (mediaActive || (mode !== 'media' && focus)));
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
  for (const event of ['focus', 'blur', 'popstate', 'hashchange'])
    window.addEventListener(event, sync);
  window.navigation?.addEventListener('currententrychange', sync);
  window.addEventListener('pagehide', () => { suspended = true; hide(); release(); });
  window.addEventListener('pageshow', () => { suspended = false; sync(); });
  sync();
})();
