(() => {
  const service = location.hostname.match(/(?:^|\.)(youtube(?:-nocookie)?|instagram|tiktok)\.com$/i)?.[1]
    ?.replace('-nocookie', '');
  if (!service) return;
  if (globalThis.tempoPlayer) return;
  globalThis.tempoPlayer = true;

  let text = globalThis.grassLabels();
  let port, lastActive, notice, shield, decision;
  let suspended = false;
  let initial = window === window.top;
  const openApp = () => port?.postMessage('dashboard');
  const feed = service === 'instagram' ? globalThis.grassReels.monitor(sync, openApp) : null;

  // Classify routes locally. Never send a URL, media ID or service name.
  function scope() {
    const mode = decision?.rules?.[service];
    if (!mode || mode === 'off') return null;
    const path = location.pathname;
    if (mode === 'shorts' && !/^\/shorts(?:\/|$)/i.test(path)) return null;
    if (mode === 'reels') {
      if (/^\/(?:direct|messages|stories|accounts|notifications|p)(?:\/|$)/i.test(path)) return null;
      if (!/^\/(?:[\w.]+\/)?reels?(?:\/|$)/i.test(path))
        return window === window.top ? 'feed' : null;
    }
    if (mode === 'media' || window !== window.top || /^\/embed(?:\/|$)/i.test(path))
      return 'media';
    return mode;
  }

  function hide() {
    notice?.remove();
    notice = null;
  }

  function hold(value) {
    if (!value) {
      shield?.remove();
      shield = null;
    } else if (document.documentElement && !shield?.isConnected) {
      shield = document.createElement('div');
      shield.dataset.grassChecking = '';
      shield.setAttribute('aria-hidden', 'true');
      shield.style.cssText = 'position:fixed!important;inset:0!important;z-index:2147483647!important;background:#101111!important';
      document.documentElement.append(shield);
    }
  }

  // A modal dialog makes the page inert, including keyboard navigation. Embedded
  // players use a small notice so unrelated pages remain usable.
  function show(reason, mode) {
    if (!document.documentElement) return;
    const full = mode !== 'media';
    const title = reason === 'network' ? text.offlineTitle : reason === 'token' ? text.keyTitle :
      decision.rules.always ? '∞ · ' + text.permanent : text.limit;
    if (notice?.isConnected && notice.lang === text.language && notice.ariaLabel === title &&
        notice.dataset.reason === reason && notice.dataset.scope === mode &&
        (full ? notice.open : notice.matches(':popover-open'))) return;
    hide();
    const host = document.createElement('div');
    notice = full ? document.createElement('dialog') : host;
    notice.lang = text.language;
    notice.ariaLabel = title;
    notice.dataset.reason = reason;
    notice.dataset.scope = mode;
    if (full) {
      notice.addEventListener('cancel', event => event.preventDefault());
      notice.style.cssText = [
        'position:fixed', 'inset:0', 'margin:0', 'padding:0', 'border:0', 'width:100%',
        'height:100%', 'max-width:none', 'max-height:none', 'background:#101111',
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
        font: 14px/1.45 "Segoe UI Variable", "Segoe UI", system-ui, sans-serif; color: #f4f6f4;
        display: grid; grid-template-columns: 35px 1fr 28px; gap: 5px 12px;
        background: #1b1c1c; border: 1px solid #383b39; padding: 18px; border-radius: 20px;
      }
      img { width: 35px; height: 35px; grid-row: span 3; }
      b { align-self: center; font-size: 15px; }
      span { color: #b0b4b1; grid-column: 2 / -1; }
      button { cursor: pointer; color: inherit; background: #2a2c2b; border: 0;
          font: inherit; border-radius: 9px; font-size: 18px; }
      button:last-child { grid-column: 2 / -1; color: #12230f;
          font-size: 13px; font-weight: 600; background: #adf58d; padding: 9px 14px;
          margin-top: 8px; }
      button:hover { filter: brightness(1.15); }
      @media (max-height: 220px), (max-width: 290px) {
        section { padding: 9px; grid-template-columns: 1fr 28px; gap: 3px; }
        img, span { display: none; }
        button:last-child { grid-column: 1 / -1; margin-top: 3px; }
      }
      :host(.screen) {
        position: absolute !important; inset: 0 !important; width: 100% !important;
        height: 100% !important; display: grid !important; place-items: center !important;
        background: #101111 !important;
        overflow: auto !important; overscroll-behavior: contain !important;
      }
      .screen-panel {
        display: flex; flex-direction: column; align-items: center; gap: 12px;
        width: min(416px, calc(100vw - 32px)); padding: clamp(16px,5vw,36px);
        box-sizing: border-box; text-align: center; border-radius: 22px;
      }
      .screen-panel img { display: block; width: 52px; height: 52px; margin-bottom: 6px; }
      .screen-panel b { font-size: 24px; font-weight: 600; line-height: 1.25; letter-spacing: -.5px; }
      .screen-panel span { display: block; }
      .screen-panel button { font-size: 14px; width: 100%; padding: 11px 15px; }
      .screen-panel button:last-child { order: 1; background: #2a2c2b; color: inherit; margin: 0; }
      .screen-panel button.primary { order: 0; background: #adf58d; color: #12230f;
        font-size: 14px; font-weight: 600; margin-top: 9px; }
      button:focus-visible { outline: 2px solid #adf58d; outline-offset: 3px; }
    `);
    root.adoptedStyleSheets = [css];
    const panel = document.createElement('section');
    panel.setAttribute('role', 'status');
    const label = document.createElement('b');
    label.textContent = title;
    const detail = document.createElement('span');
    detail.textContent = reason === 'limit' ? text.help : reason === 'token' ? text.reconnect : text.offline;
    const open = document.createElement('button');
    open.textContent = text.openApp;
    open.onclick = openApp;
    const icon = document.createElement('img');
    icon.src = chrome.runtime.getURL('icon.svg');
    icon.alt = '';
    panel.append(icon, label);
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
      hold(false);
      setTimeout(sync, 500);
    });
    client.onMessage.addListener(result => {
      if (client !== port) return;
      decision = result;
      text = globalThis.grassLabels(result.language);
      if (result.status !== 'checking') initial = false;
      sync();
    });
  }

  function sync() {
    if (suspended || !chrome.runtime?.id) {
      hold(false);
      hide();
      feed?.stop();
      return;
    }
    const mode = scope();
    const focus = window === window.top && !document.hidden && document.hasFocus();
    const playing = [...document.querySelectorAll('video,audio')].filter(media =>
      !media.paused && !media.ended);
    const blocked = mode && ['limit', 'network', 'token'].includes(decision?.status);
    const checking = decision?.status === 'checking';
    const wholePage = mode && mode !== 'media' && mode !== 'feed';
    hold(checking && wholePage);
    let feedActive = false;
    if (mode === 'feed') {
      hide();
      const reason = blocked && decision.status === 'limit' && decision.rules.always ?
        'always' : blocked && decision.status;
      feedActive = feed.update(reason, text, focus);
    } else feed?.stop();
    if (blocked && mode !== 'feed' && (playing.length || notice || wholePage)) {
      for (const media of playing) media.pause();
      show(decision.status, mode);
    } else hide();
    const mediaActive = playing.some(media => media.readyState >= 3 && !media.seeking &&
      !media.closest('ytd-moving-thumbnail-renderer, ytd-video-preview, #video-preview, #inline-preview-player'));
    // Unknown, off and exempt routes poll the rules without charging. This also
    // lets the dashboard change a rule while a page is already open.
    if (!initial && !focus && !mediaActive && !notice && !feed?.covered && !shield) return release();
    const active = Boolean(!checking && !blocked && mode &&
      (mode === 'feed' ? feedActive : mediaActive || (wholePage && focus)));
    if (!port) connect();
    if (lastActive !== active) {
      lastActive = active;
      port.postMessage(active);
    }
  }

  // Capture events from players added after navigation, including Shorts and
  // embeds. Worker replies also trigger a scan, even with throttled page timers.
  for (const event of ['play', 'playing', 'pause', 'waiting', 'ended', 'emptied',
    'seeking', 'seeked', 'canplay', 'visibilitychange', 'readystatechange', 'yt-navigate-finish']) {
    document.addEventListener(event, sync, true);
  }
  for (const event of ['focus', 'blur', 'popstate', 'hashchange'])
    window.addEventListener(event, sync);
  window.navigation?.addEventListener('currententrychange', sync);
  window.addEventListener('pagehide', () => { suspended = true; sync(); release(); });
  window.addEventListener('pageshow', () => { if (suspended) initial = true; suspended = false; sync(); });
  sync();
})();
