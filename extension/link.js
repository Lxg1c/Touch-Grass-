// Chrome match patterns ignore port numbers. Only the local Tempo dashboard
// may pass a key to the worker. No message is sent back with the key.
(() => {
  if (location.port !== '38765' || window !== window.top || globalThis.tempoLink) return;
  globalThis.tempoLink = true;
  window.addEventListener('message', async event => {
    if (event.source !== window || event.origin !== location.origin ||
        event.data?.type !== 'tempo:link' || event.data.origin !== location.origin) return;
    const result = await chrome.runtime.sendMessage({
      type: 'link', origin: location.origin, token: event.data.token
    }).catch(() => ({ ok: false, error: 'network' }));
    window.postMessage({ ...result, type: 'tempo:linked' }, location.origin);
  });
  window.postMessage({ type: 'tempo:ready' }, location.origin);
})();
