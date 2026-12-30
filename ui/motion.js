'use strict';

// Keep transitions local to the element being changed. A second tap can
// reverse a disclosure without waiting for the first animation to finish.
const motion = (() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const active = new Map();
  const ease = 'cubic-bezier(.22,.75,.22,1)';
  let enabled = false;
  let scrollFrame;
  const stopScroll = () => cancelAnimationFrame(scrollFrame);
  for (const event of ['pointerdown','touchstart','wheel','keydown']) {
    window.addEventListener(event,stopScroll,{passive:true});
  }

  function preferences() {
    const system = window.TempoAndroid?.animationsEnabled?.() !== false;
    enabled = system && !reduced.matches && typeof Element.prototype.animate === 'function';
    document.documentElement.classList.toggle('noMotion', !enabled);
    if (!enabled) {
      stopScroll();
      for (const {finish} of [...active.values()]) finish();
    }
  }
  preferences();
  reduced.addEventListener?.('change', preferences);
  window.addEventListener('focus', preferences);

  function cancel(node) {
    const item = active.get(node);
    if (!item) return;
    active.delete(node);
    item.animation.cancel();
    node.classList.remove('resizing');
  }
  function play(node, frames, duration, done) {
    cancel(node);
    if (!enabled || document.hidden || !node.getClientRects().length) {
      done?.();
      return;
    }
    const animation = node.animate(frames, {duration, easing:ease});
    const finish = () => {
      if (active.get(node)?.animation !== animation) return;
      cancel(node);
      done?.();
    };
    active.set(node, {animation, finish});
    animation.onfinish = finish;
  }
  function appear(node, offset=8, duration=190) {
    play(node, [
      {opacity:0, transform:'translateY('+offset+'px)'},
      {opacity:1, transform:'translateY(0)'}
    ], duration);
  }

  // Measure the actual contents instead of guessing a max-height. The final
  // layout returns to auto sizing for changing languages and app lists.
  function resize(node, change, {hide, collapsedHeight=0, fade=false, duration=230}={}) {
    const height = node.getBoundingClientRect().height;
    const opacity = height ? getComputedStyle(node).opacity : '0';
    cancel(node);
    change();
    const end = hide ? collapsedHeight : node.getBoundingClientRect().height;
    if (!enabled || Math.abs(end-height)<1) {
      hide?.();
      return;
    }
    node.classList.add('resizing');
    const a = {height:height+'px'}, b = {height:end+'px'};
    if (fade) { a.opacity=opacity; b.opacity=hide?'0':'1'; }
    play(node,[a,b],duration,()=>{
      node.classList.remove('resizing');
      hide?.();
    });
  }
  // Follow the sheet as the available scroll range changes. Manual scrolling
  // always wins. The arrow, focus and aria-expanded are updated immediately.
  function scroll(node, top) {
    stopScroll();
    const from = window.scrollY, distance = Math.max(0,top)-from;
    if (Math.abs(distance)<1) return;
    const item = active.get(node);
    function frame() {
      const progress = item?.animation.effect.getComputedTiming().progress ?? 1;
      window.scrollTo(0,from+distance*progress);
      if (progress<1) scrollFrame=requestAnimationFrame(frame);
    }
    frame();
  }
  return {appear, cancel, play, resize, scroll, stopScroll};
})();
