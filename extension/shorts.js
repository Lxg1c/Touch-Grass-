// YouTube reuses renderers during navigation. Keep nodes and their original
// styles intact, and hide only proven Shorts containers while the rule applies.
(() => {
  const clip = 'ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2, ' +
    'yt-shorts-lockup-view-model, ytd-reel-item-renderer, ytm-reel-item-renderer';
  const card = 'ytd-rich-item-renderer, ytd-video-renderer, ytd-grid-video-renderer, ' +
    'yt-lockup-view-model, ytd-compact-video-renderer, ytm-compact-video-renderer, ' +
    'ytm-video-with-context-renderer, ' + clip;
  const primary = 'a#thumbnail[href], a#video-title[href], a#video-title-link[href], ' +
    'a.yt-lockup-view-model__content-image[href], a.yt-lockup-metadata-view-model__title[href], ' +
    'a.ytLockupViewModelContentImage[href], a.ytLockupMetadataViewModelTitle[href], ' +
    'a.media-item-thumbnail-container[href], a.compact-media-item-image[href]';
  const dedicated = 'ytd-reel-shelf-renderer, ytm-reel-shelf-renderer, ' +
    'ytd-rich-shelf-renderer[is-shorts], ytd-shorts-shelf-renderer, ytm-shorts-shelf-renderer';
  const shelf = 'grid-shelf-view-model, ytd-rich-shelf-renderer, ytd-shelf-renderer, ' +
    'ytd-rich-section-renderer, ytd-horizontal-card-list-renderer, ' + dedicated;
  const guide = 'ytd-guide-entry-renderer, ytd-mini-guide-entry-renderer, ytm-pivot-bar-item-renderer';
  const tab = 'yt-tab-shape, tp-yt-paper-tab, ytm-tab-header-renderer, ' +
    'yt-tab-group-shape [role="tab"], ytd-c4-tabbed-header-renderer [role="tab"]';
  const other = 'ytd-playlist-renderer, ytd-grid-playlist-renderer, ytd-channel-renderer, ' +
    'ytd-grid-channel-renderer, ytd-compact-playlist-renderer, ytd-playlist-video-renderer, ' +
    'ytd-playlist-panel-renderer, yt-collection-thumbnail-view-model';
  const ignore = other + ', #description, #description-inline-expander, #comments, ' +
    'ytd-text-inline-expander, ytd-comment-thread-renderer, ytd-comment-view-model, ' +
    'ytd-comments, ytd-backstage-post-renderer, ytd-post-renderer';
  const mark = 'data-grass-hidden-short';
  const marked = '[' + mark + ']';

  function path(href) {
    let url;
    try { url = new URL(href, 'https://www.youtube.com'); } catch { return ''; }
    return url.protocol === 'https:' && /(^|\.)youtube\.com$/i.test(url.hostname) ? url.pathname : '';
  }
  const shortLink = href => /^\/shorts\/[\w-]+\/?$/i.test(path(href));

  function shortCard(node) {
    if (node.matches(clip)) return true;
    if (node.querySelector(other)) return false;
    const links = node.querySelectorAll(primary + ', :scope > a[href]');
    let found = false;
    for (const link of links) {
      if (link.closest(ignore)) continue;
      const href = link.getAttribute('href');
      if (shortLink(href)) found = true;
      // Recycled cards can briefly contain both an old and a new endpoint.
      if (/^\/(watch|playlist|live)(\/|$)/i.test(path(href))) return false;
    }
    const child = node.querySelector(clip);
    return found || Boolean(child && !child.closest(ignore) && !node.querySelector(shelf));
  }

  function isShort(video) {
    if (video.closest(ignore)) return false;
    if (video.closest(marked + ', ytd-reel-video-renderer, ' + clip)) return true;
    const link = video.closest('a[href]');
    if (link) return shortLink(link.getAttribute('href'));
    const tile = video.closest(card);
    return Boolean(tile && tile.querySelectorAll('video').length === 1 && shortCard(tile));
  }

  function navigation(node) {
    const link = node.matches('a[href]') ? node : node.querySelector('a[href]');
    if (link) {
      const url = path(link.getAttribute('href'));
      return node.matches(guide) ? /^\/(?:feed\/)?shorts(?:\/|$)/i.test(url) :
        /^\/(?:@[^/]+|(?:channel|c|user)\/[^/]+)\/shorts\/?$/i.test(url);
    }
    // Some channel tabs have no anchor. Read only the tab's own label.
    if (node.matches(guide)) return node.getAttribute('pivot-identifier') === 'FEshorts';
    const name = node.getAttribute('tab-title') || node.getAttribute('aria-label') ||
      node.getAttribute('title') || node.textContent;
    return /^shorts$/i.test(name.trim());
  }

  function filter() {
    return globalThis.grassLayout(mark, () => {
      const next = new Set();
      const cards = [...document.querySelectorAll(card)].filter(node => !node.closest(ignore));
      for (const node of cards) if (shortCard(node)) next.add(node);
      // A shared grid can contain long videos, playlists or channels alongside
      // Shorts. Collapse its header and wrapper only for a pure Shorts shelf.
      for (const node of document.querySelectorAll(shelf)) {
        if (node.closest(ignore) || node.querySelector(other)) continue;
        // A newly introduced long-form card may not use any known renderer.
        // Keep the shelf itself in that case, even if every known tile is short.
        if (node.querySelector('a[href^="/watch?"], a[href^="/live/"], a[href^="/playlist?"]')) continue;
        const tiles = [...node.querySelectorAll(card)];
        if (tiles.some(tile => !next.has(tile))) continue;
        if (tiles.length || node.matches(dedicated) || node.querySelector(dedicated)) next.add(node);
      }
      const onlyClips = next.size > 0 && cards.every(node => next.has(node)) && !document.querySelector(other);
      for (const node of document.querySelectorAll(guide + ', ' + tab)) {
        if (!node.closest(ignore) && navigation(node)) next.add(node);
      }
      return { items: next, onlyClips };
    });
  }

  globalThis.grassShorts = { isShort, shortLink, filter, tab, elements: [card, shelf, guide, tab, other].join(', ') };
})();
