// Instagram feed markup changes without a new document. Scope detection to a
// single player and its own post metadata. Never inspect captions or messages.
(() => {
  const postSelector = 'article, [role="article"]';
  const mediaSelector = 'video, time, a[href], [data-product-type], [data-media-type]';

  function permalink(href) {
    let url;
    try { url = new URL(href, 'https://www.instagram.com'); } catch { return null; }
    if (url.protocol !== 'https:' || !/(^|\.)instagram\.com$/i.test(url.hostname)) return null;
    const match = url.pathname.match(/^\/(?:[\w.]+\/)?(reels?|p)\/([\w-]+)\/?$/i);
    if (!match || /^(audio|explore|trending|create)$/i.test(match[2])) return null;
    return match[1].toLowerCase() === 'p' ? 'post' : 'reel';
  }

  function isReel(video) {
    const playerLink = video.closest('a[href]');
    if (playerLink) return permalink(playerLink.getAttribute('href')) === 'reel';
    const article = video.closest(postSelector);
    if (!article) return false;
    // A timeline post can link to another Reel from a caption. Only use
    // canonical timestamp links for this article, never arbitrary anchors.
    let identified = false;
    for (const time of article.querySelectorAll('a[href] time')) {
      if (time.closest(postSelector) !== article) continue;
      const type = permalink(time.closest('a[href]').getAttribute('href'));
      if (type === 'post') return false;
      if (type === 'reel') identified = true;
    }
    const marker = video.closest('[data-product-type="clips"], [data-media-type="reel"]');
    if (marker && article.contains(marker)) return true;
    // Ambiguous carousels are left alone unless a player is marked explicitly.
    return identified && article.querySelectorAll('video').length === 1;
  }

  function inView(video) {
    const r = video.getBoundingClientRect();
    const height = Math.min(innerHeight, r.bottom) - Math.max(0, r.top);
    const width = Math.min(innerWidth, r.right) - Math.max(0, r.left);
    return r.width > 0 && r.height > 0 && width >= Math.min(innerWidth, r.width) / 2 &&
      height >= Math.min(innerHeight, r.height) / 2 &&
      video.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  }

  function newCover(text, reason, open) {
    const cover = document.createElement('div');
    cover.dataset.grassReel = reason;
    cover.lang = text.language;
    const shadow = cover.attachShadow({ mode: 'closed' });
    const css = new CSSStyleSheet();
    css.replaceSync(`
      :host {
        position: absolute !important; display: grid !important; place-content: center !important;
        margin: 0 !important; padding: 0 !important; border: 0 !important; overflow: hidden !important;
        text-align: center !important; background: #171918 !important; color: #f4f6f4 !important;
        z-index: 2147483646 !important; pointer-events: auto !important;
        container-type: size; font: 15px/1.35 system-ui, sans-serif !important;
      }
      img { width: 40px; margin: 0 auto 12px; }
      button { margin: 16px auto 0; padding: 10px 14px; cursor: pointer; font: inherit;
        background: #adf58d; color: #12230f; font-weight: 600; border: 0; border-radius: 12px; }
      @container (max-height: 165px) or (max-width: 180px) {
        img, button { display: none; }
        b { font-size: 13px; }
      }
    `);
    shadow.adoptedStyleSheets = [css];
    const icon = document.createElement('img');
    icon.src = chrome.runtime.getURL('icon.svg');
    icon.alt = '';
    const label = document.createElement('b');
    label.textContent = reason === 'network' ? text.offlineTitle : reason === 'token' ?
      text.keyTitle : (reason === 'always' ? '∞ · ' : '') + text.reel;
    const button = document.createElement('button');
    button.textContent = text.openApp;
    button.onclick = open;
    shadow.append(icon, label, button);
    cover.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
    });
    return cover;
  }

  function monitor(sync, open) {
    const items = new Map();
    let frame = 0;
    let watching = false;
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; sync(); });
    };
    const resize = new ResizeObserver(schedule);
    const changes = new MutationObserver(records => {
      for (const record of records) {
        if (record.type === 'attributes') return schedule();
        for (const node of [...record.addedNodes, ...record.removedNodes]) {
          if (node.nodeType === 1 && (node.matches(mediaSelector) || node.querySelector(mediaSelector)))
            return schedule();
        }
      }
    });
    const stop = () => {
      if (!watching) return;
      watching = false;
      changes.disconnect();
      resize.disconnect();
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
      frame = 0;
      for (const item of items.values()) item.cover?.remove();
      items.clear();
    };
    function update(reason, text, focus) {
      if (!watching) {
        watching = true;
        changes.observe(document, {
          childList: true, subtree: true, attributes: true,
          attributeFilter: ['href', 'src', 'role', 'data-media-type', 'data-product-type'],
        });
        window.addEventListener('scroll', schedule, { capture: true, passive: true });
        window.addEventListener('resize', schedule);
      }
      const players = new Set([...document.querySelectorAll('video')].filter(isReel));
      for (const [video, item] of items) {
        if (players.has(video)) continue;
        resize.unobserve(video);
        item.cover?.remove();
        items.delete(video);
      }
      let active = false;
      for (const video of players) {
        if (!items.has(video)) {
          items.set(video, {});
          resize.observe(video);
        }
        const item = items.get(video);
        if (!reason) {
          item.cover?.remove();
          item.cover = null;
          const playing = !video.paused && !video.ended && !video.seeking && video.readyState >= 3;
          if (((focus || playing) && inView(video)) || (playing && !video.muted && video.volume > 0))
            active = true;
          continue;
        }
        if (!video.paused) video.pause();
        if (!item.cover || item.cover.lang !== text.language || item.cover.dataset.grassReel !== reason) {
          item.cover?.remove();
          item.cover = newCover(text, reason, open);
        }
        // A sibling follows the player as the feed scrolls and clips naturally
        // with it. Never cover the article header, comments, or adjacent posts.
        const cover = item.cover;
        if (cover.parentElement !== video.parentElement) video.after(cover);
        for (const [prop, value] of Object.entries({
          left: video.offsetLeft, top: video.offsetTop,
          width: video.offsetWidth, height: video.offsetHeight,
        })) cover.style.setProperty(prop, value + 'px', 'important');
      }
      return active;
    }
    return { update, stop, get covered() { return [...items.values()].some(item => item.cover); } };
  }

  globalThis.grassReels = { monitor, permalink };
})();
