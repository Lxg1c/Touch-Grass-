// Chrome match patterns ignore port numbers. Only the local dashboard
// may pass a key to the worker. No message is sent back with the key.
(() => {
  if (location.port !== '38765' || window !== window.top || globalThis.tempoLink) return;
  globalThis.tempoLink = true;
  const api = globalThis.browser ?? chrome;
  const status = async () => {
    const result = await api.runtime.sendMessage({ type: 'status' }).catch(() => null);
    if (typeof result?.linked === 'boolean')
      window.postMessage({ type: 'tempo:status', linked: result.linked }, location.origin);
  };
  const sendLanguage = () => {
    const language = document.documentElement?.lang;
    if (language) api.runtime.sendMessage({ type: 'language', language }).catch(() => {});
  };
  const observeLanguage = () => {
    sendLanguage();
    status();
    new MutationObserver(sendLanguage).observe(document.documentElement, {
      attributes: true, attributeFilter: ['lang']
    });
  };
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', observeLanguage, { once: true });
  else observeLanguage();
  window.addEventListener('focus', status);
  window.addEventListener('message', async event => {
    if (event.source !== window || event.origin !== location.origin) return;
    if (event.data?.type === 'tempo:ping') return status();
    if (event.data?.type !== 'tempo:link' || event.data.origin !== location.origin) return;
    const result = await api.runtime.sendMessage({
      type: 'link', origin: location.origin, token: event.data.token,
      language: event.data.language || document.documentElement.lang,
    }).catch(() => ({ ok: false, error: 'network' }));
    window.postMessage({ ...result, type: 'tempo:linked' }, location.origin);
    await status();
  });
  window.postMessage({ type: 'tempo:ready' }, location.origin);
})();
