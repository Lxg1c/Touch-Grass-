// Feed markup changes without a new document. Scope detection to a single
// player and its own post metadata. Never inspect captions or messages.
(() => {
  const postSelector = 'article, [role="article"]';
  const mediaSelector = 'video, time, a[href], [data-product-type], [data-media-type]';
  const clipMarker = '[data-product-type="clips"], [data-media-type="reel"]';
  const preview = 'img, picture, video, canvas, [role="img"]';
  const comments = '#comments, [role="comment"], [data-testid*="comment" i], ' +
    ':is(button,[role="button"],svg):is([aria-label*="comment" i],[aria-label*="коммент" i],' +
    '[aria-label*="kommentar" i],[aria-label*="comentario" i])';
  const protectedArea = 'header, footer, nav, [role="navigation"], [role="dialog"], form, ' +
    '[contenteditable], [role="textbox"], figcaption, ' + comments;

  function permalink(href) {
    let url;
    try { url = new URL(href, 'https://www.instagram.com'); } catch { return null; }
    if (url.protocol !== 'https:' || !/(^|\.)instagram\.com$/i.test(url.hostname)) return null;
    const match = url.pathname.match(/^\/(?:[\w.]+\/)?(reels?|p)\/([\w-]+)\/?$/i);
    if (!match || /^(audio|explore|trending|create)$/i.test(match[2])) return null;
    return match[1].toLowerCase() === 'p' ? 'post' : 'reel';
  }

  function timestamp(article) {
    // A timeline post can link to another Reel from a caption. Only use
    // canonical timestamp links for this article, never arbitrary anchors.
    let identified = null;
    for (const time of article.querySelectorAll('a[href] time')) {
      if (time.closest(postSelector) !== article || time.closest(comments)) continue;
      const type = permalink(time.closest('a[href]').getAttribute('href'));
      if (type === 'post') return 'post';
      if (type === 'reel') identified = 'reel';
    }
    return identified;
  }

  function isReel(video) {
    const playerLink = video.closest('a[href]');
    if (playerLink) return permalink(playerLink.getAttribute('href')) === 'reel';
    const article = video.closest(postSelector);
    const marker = video.closest(clipMarker);
    if (!article) return Boolean(marker && !marker.closest(protectedArea));
    const type = timestamp(article);
    if (type === 'post') return false;
    if (marker && article.contains(marker)) return true;
    // Ambiguous carousels are left alone unless a player is marked explicitly.
    return type === 'reel' && article.querySelectorAll('video').length === 1;
  }

  function reelTile(link) {
    return permalink(link.getAttribute('href')) === 'reel' &&
      !link.closest(protectedArea) && Boolean(link.querySelector(preview));
  }

  function standaloneTile(link) {
    // Collapse a one-item cell with the thumbnail. Never climb into a mixed
    // grid, a second link, an article, or controls belonging to another post.
    const cell = link.closest('[role="gridcell"], [role="listitem"], li, figure');
    if (cell && cell.querySelectorAll('a[href]').length === 1 && !cell.querySelector(comments) &&
        [...cell.querySelectorAll(preview)].every(node => link.contains(node))) return cell;
    let tile = link;
    while (tile.parentElement?.matches('div:not([role]), [role="presentation"], [role="gridcell"], ' +
      '[role="listitem"], li, figure') && tile.parentElement.children.length === 1) {
      tile = tile.parentElement;
      if (tile.matches('li, figure, [role="gridcell"], [role="listitem"]')) break;
    }
    return tile;
  }

  function collectReels() {
    const items = new Set();
    const articles = [...document.querySelectorAll(postSelector)];
    for (const article of articles) {
      if (article.closest(protectedArea) || article.querySelector(comments + ', ' + postSelector)) continue;
      const type = timestamp(article);
      if (type === 'post') continue;
      const links = [...article.querySelectorAll('a[href]')].filter(link =>
        !link.closest(protectedArea) && link.querySelector(preview) && permalink(link.getAttribute('href')));
      // Some profile grids are a single <article> with many independent tiles.
      // Never collapse the grid merely because one thumbnail links to a Reel.
      if (!type && links.length > 1) {
        for (const link of links) if (reelTile(link)) items.add(standaloneTile(link));
        continue;
      }
      if (links.some(link => !reelTile(link)) || article.querySelectorAll('video').length > 1) continue;
      const media = [...article.querySelectorAll(preview)].filter(node => !node.closest(protectedArea));
      if (!media.length) continue;
      const marked = article.matches(clipMarker) || article.querySelector(clipMarker);
      // Without a canonical destination, keep a video in place and use its
      // player-only cover. A timestamp or a linked thumbnail confirms a Reel.
      if (type === 'reel' || (links.length && media.every(node => links[0].contains(node))) ||
          (marked && !article.querySelector('video')))
        items.add(article);
    }
    for (const link of document.querySelectorAll('a[href*="/reel/" i], a[href*="/reels/" i]')) {
      if (link.closest(postSelector) || !reelTile(link)) continue;
      items.add(standaloneTile(link));
    }
    const onlyClips = items.size > 0 && articles.every(node => items.has(node)) &&
      !document.querySelector('a[href*="/p/"] :is(img,video,picture)');
    return { items, onlyClips };
  }

  function inView(video) {
    const r = video.getBoundingClientRect();
    const height = Math.min(innerHeight, r.bottom) - Math.max(0, r.top);
    const width = Math.min(innerWidth, r.right) - Math.max(0, r.left);
    return r.width > 0 && r.height > 0 && width >= Math.min(innerWidth, r.width) / 2 &&
      height >= Math.min(innerHeight, r.height) / 2 &&
      video.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  }

  const jokes = [['outside', 'adFree'], ['algorithm', 'tea'], ['wentOut', 'grass']];
  let nextJoke = Math.floor(Math.random() * jokes.length);
  let design;

  // Create the artwork once per cover, never on a playback or timer update.
  // Feed cards use the wordmark itself as their accessible dashboard button.
  function message(root, text, open) {
    if (!design) {
      design = new CSSStyleSheet();
      design.replaceSync(`
        :host, :host(.screen) { background: #101410 !important; container-type: size; }
        :host(.screen) .screen-panel { background: transparent; border: 0; gap: 14px; }
        .grass-note {
          --space: clamp(8px, 5cqh, 26px);
          display: flex; flex-direction: column; align-items: center;
          box-sizing: border-box; text-align: center; text-wrap: balance;
          width: min(94cqw, 440px);
          font: 400 15px/1.3 "Segoe UI Variable", "Segoe UI", system-ui, sans-serif;
        }
        .grass-logo {
          position: relative; margin-bottom: var(--space);
          width: min(64px, 23cqw, 24cqh); aspect-ratio: 1;
        }
        .grass-logo img {
          display: block; width: 100%; height: 100%; margin: 0; transform: rotate(-7deg);
        }
        .grass-logo::before, .grass-logo::after {
          content: ""; position: absolute; aspect-ratio: 1; background: #adf58d;
          clip-path: polygon(50% 0, 60% 30%, 70% 40%, 100% 50%, 70% 60%, 60% 70%,
            50% 100%, 40% 70%, 30% 60%, 0 50%, 30% 40%, 40% 30%);
        }
        .grass-logo::before { width: 19%; right: 127%; bottom: 8%; opacity: .8; }
        .grass-logo::after { width: 26%; left: 122%; top: -4%; }
        .grass-note strong {
          font-size: clamp(12px, min(6.6cqw, 10cqh), 27px);
          font-weight: 650; letter-spacing: -.025em; color: #f7faf6;
        }
        .grass-note p {
          margin: .25em 0 0; color: #b0baae;
          font-size: clamp(12px, min(5.2cqw, 8.5cqh), 20px);
        }
        .grass-note .grass-brand {
          color: #adf58d; font: 700 clamp(10px, 3cqw, 12px)/1.3 system-ui, sans-serif;
          letter-spacing: .14em; margin: var(--space) 0 0;
        }
        .grass-note button.grass-brand {
          display: flex; align-items: center; gap: 9px; cursor: pointer; white-space: nowrap;
          padding: 11px 16px; border: 1px solid #3b5036;
          background: #192217; border-radius: 100px;
        }
        .grass-brand svg { width: 1.1em; height: 1.1em; }
        .grass-note button.grass-brand:hover { background: #23351f; border-color: #628357; }
        .grass-brand:focus-visible { outline: 2px solid #adf58d; outline-offset: 3px; }
        @container (max-height: 190px) or (max-width: 180px) {
          .grass-note button.grass-brand { padding: 6px 10px; font-size: 9px; gap: 5px; }
        }
        @container (max-height: 150px) or (max-width: 155px) {
          .grass-note { --space: 5px; }
          .grass-logo { width: min(28px, 23cqw, 24cqh); }
        }
        @container (max-height: 132px) or (max-width: 134px) {
          .grass-note strong, .grass-note p, .grass-brand svg { display: none; }
        }
        @container (max-height: 74px) or (max-width: 118px) {
          .grass-note .grass-logo { margin: 0; width: min(44px, 42cqw, 68cqh); }
          .grass-note button.grass-brand {
            position: absolute; inset: 0; font-size: 0; margin: 0; padding: 0;
            border: 0; background: transparent; border-radius: 0; outline-offset: -3px;
          }
          .grass-note button.grass-brand:hover { background: #adf58d0d; }
        }
      `);
    }
    root.adoptedStyleSheets.push(design);
    const note = document.createElement('div');
    note.className = 'grass-note';
    const logo = document.createElement('div');
    logo.className = 'grass-logo';
    const icon = document.createElement('img');
    icon.src = (globalThis.browser ?? chrome).runtime.getURL('icon.svg');
    icon.alt = '';
    logo.append(icon);
    const [first, second] = jokes[nextJoke];
    nextJoke = (nextJoke + 1) % jokes.length;
    const headline = document.createElement('strong');
    headline.textContent = text[first];
    const line = document.createElement('p');
    line.textContent = text[second];
    const brand = document.createElement(open ? 'button' : 'small');
    brand.className = 'grass-brand';
    brand.textContent = 'TOUCH GRASS!';
    if (open) {
      brand.type = 'button';
      brand.ariaLabel = brand.title = text.openApp;
      brand.onclick = open;
      const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      arrow.setAttribute('viewBox', '0 0 14 14');
      arrow.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS(arrow.namespaceURI, 'path');
      path.setAttribute('d', 'M2 12 12 2M3 2h9v9');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.7');
      path.setAttribute('fill', 'none');
      arrow.append(path);
      brand.append(arrow);
    }
    note.append(logo, headline, line, brand);
    return note;
  }

  function newCover(text, reason, open, youtube) {
    const cover = document.createElement('div');
    if (youtube) cover.dataset.grassShort = reason;
    else cover.dataset.grassReel = reason;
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
    const prefix = reason === 'always' || reason === 'fixed' ? '∞ · ' : '';
    cover.setAttribute('role', 'group');
    cover.ariaLabel = reason === 'network' ? text.offlineTitle : reason === 'token' ?
      text.keyTitle : prefix + (youtube ? text.short : text.reel);
    if (!youtube && reason !== 'network' && reason !== 'token') {
      shadow.append(message(shadow, text, open));
    } else {
      const icon = document.createElement('img');
      icon.src = (globalThis.browser ?? chrome).runtime.getURL('icon.svg');
      icon.alt = '';
      const label = document.createElement('b');
      label.textContent = cover.ariaLabel;
      const button = document.createElement('button');
      button.textContent = text.openApp;
      button.onclick = open;
      shadow.append(icon, label, button);
    }
    cover.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
    });
    return cover;
  }

  function monitor(service, sync, open) {
    const youtube = service === 'youtube';
    const layout = youtube ? globalThis.grassShorts.filter() :
      globalThis.grassLayout('data-grass-hidden-reel', collectReels);
    const identify = youtube ? globalThis.grassShorts.isShort : isReel;
    const relevant = mediaSelector + ', ' + (youtube ? globalThis.grassShorts.elements :
      [postSelector, preview, comments, 'button', '[role="gridcell"]'].join(', '));
    const items = new Map();
    let frame = 0;
    let watching = false;
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; sync(); });
    };
    const resize = new ResizeObserver(schedule);
    const layoutChanged = () => {
      layout.invalidate();
      schedule();
    };
    const changes = new MutationObserver(records => {
      for (const record of records) {
        const element = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        if (youtube && element?.closest(globalThis.grassShorts.tab)) return layoutChanged();
        if (record.type === 'attributes') {
          if (youtube && (record.attributeName === 'aria-label' || record.attributeName === 'title')) continue;
          return layoutChanged();
        }
        for (const node of [...record.addedNodes, ...record.removedNodes]) {
          if (node.nodeType === 1 && (node.matches(relevant) || node.querySelector(relevant)))
            return layoutChanged();
        }
      }
    });
    const stop = () => {
      if (!watching) return;
      watching = false;
      changes.disconnect();
      resize.disconnect();
      layout.stop();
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
          childList: true, subtree: true, attributes: true, characterData: youtube,
          attributeFilter: youtube ? ['href', 'src', 'role', 'is-shorts', 'tab-title', 'pivot-identifier', 'title', 'aria-label'] :
            ['href', 'src', 'role', 'data-media-type', 'data-product-type', 'aria-label', 'data-testid'],
        });
        window.addEventListener('scroll', schedule, { capture: true, passive: true });
        window.addEventListener('resize', schedule);
      }
      if (reason) layout.update();
      else layout.stop();
      const videos = [...document.querySelectorAll('video')];
      const players = new Set(videos.filter(video => layout.hidden(video) || identify(video)));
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
        if (layout.hidden(video)) {
          item.cover?.remove();
          item.cover = null;
          continue;
        }
        if (!item.cover || item.cover.lang !== text.language || item.reason !== reason) {
          item.cover?.remove();
          item.reason = reason;
          item.cover = newCover(text, reason, open, youtube);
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
      // A feed made up solely of covered players cannot consume the timer.
      // Ordinary browsing and mixed feeds still count in entire-site mode.
      const blockedOnly = focus && reason === 'fixed' && players.size > 0 &&
        (layout.onlyClips || [...players].some(inView)) &&
        !videos.some(video => !players.has(video) && inView(video));
      return { active, blockedOnly };
    }
    return { update, stop, get covered() { return [...items.values()].some(item => item.cover); } };
  }

  globalThis.grassReels = { monitor, permalink, message };
})();
