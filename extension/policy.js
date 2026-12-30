// Classify a page within its isolated content script. A fixed rule takes
// precedence over the shared timer, including during a break or an outage.
globalThis.grassScope = function (service, path, topLevel, rules) {
  const mode = rules?.[service];
  const embedded = !topLevel || /^\/embed(?:\/|$)/i.test(path);
  if (mode === 'always') return { page: embedded ? 'media' : 'all', fixed: true };
  if (mode === 'media') return { page: 'media' }; // Pre-rules hosts.
  const scope = mode === 'all' ? { page: embedded ? 'media' : 'all' } : {};
  let section, inSection, fixed;
  if (service === 'youtube') {
    section = 'shorts';
    inSection = /^\/shorts(?:\/|$)/i.test(path);
    fixed = rules?.block_shorts;
  } else if (service === 'instagram') {
    if (/^\/(?:direct|messages|stories|accounts|notifications|p)(?:\/|$)/i.test(path)) return scope;
    section = 'reels';
    inSection = /^\/(?:[\w.]+\/)?reels?(?:\/|$)/i.test(path);
    fixed = rules?.block_reels;
  } else return scope;
  if (inSection) {
    if (fixed) return { page: embedded ? 'media' : section, fixed: true };
    if (mode === section) return { page: embedded ? 'media' : section };
  } else if (!embedded) {
    // The surrounding feed may have its own timer, independent of the clips.
    if (fixed) scope.feed = 'fixed';
    else if (mode === section) scope.feed = 'timed';
  }
  return scope;
};

// Both sites recycle cards. Declarative filters.css collapses only the nodes
// selected in the latest DOM scan. Never delete or rewrite the site's content.
globalThis.grassLayout = function (mark, collect) {
  let hidden = new Set();
  let onlyClips = false;
  let dirty = true;
  function update() {
    if (!dirty) return;
    dirty = false;
    const result = collect();
    for (const node of hidden) if (!result.items.has(node)) node.removeAttribute(mark);
    for (const node of result.items) if (!node.hasAttribute(mark)) node.setAttribute(mark, '');
    hidden = result.items;
    onlyClips = result.onlyClips;
  }
  function stop() {
    for (const node of hidden) node.removeAttribute(mark);
    hidden.clear();
    onlyClips = false;
    dirty = true;
  }
  return {
    update, stop, invalidate() { dirty = true; },
    get onlyClips() { return onlyClips; },
    hidden: node => Boolean(node.closest('[' + mark + ']')),
  };
};
