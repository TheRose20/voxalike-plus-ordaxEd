/* Isolated relay: never expose arbitrary runtime APIs or storage keys to MAIN. */
(() => {
  'use strict';
  const api = typeof browser !== 'undefined' ? browser : chrome;
  const channel = 'vxp-extension-storage-v1';
  const operations = new Set(['settings.get', 'settings.set', 'settings.patch', 'bg.list', 'bg.get', 'bg.put', 'bg.delete']);
  const send = data => window.postMessage({ channel, from: 'extension', ...data }, location.origin);
  const changed = {};
  const colorKeys = ['vxpModSizeColors', 'vxpModSizeBackgroundColors'];
  const colorValues = {};
  function publishColors() {
    const root = document.documentElement;
    if (!root) return;
    root.setAttribute('data-vxp-mod-size-colors', colorValues.vxpModSizeColors === false ? 'off' : 'on');
    root.setAttribute('data-vxp-mod-size-background-colors', colorValues.vxpModSizeBackgroundColors === true ? 'on' : 'off');
  }

  window.addEventListener('message', async e => {
    const d = e.data;
    if (e.source !== window || e.origin !== location.origin || d?.channel !== channel || d.from !== 'page') return;
    if (d.op === 'hello') { send({ event: 'ready' }); return; }
    if (!Number.isSafeInteger(d.id)) return;
    try {
      if (!operations.has(d.op)) throw new Error('Unsupported storage operation');
      // A spread leaves nested page objects behind Firefox Xrays. JSON parsing
      // creates relay-owned objects without inspecting their foreign constructor.
      const args = d.args === undefined ? undefined : JSON.parse(JSON.stringify(d.args));
      const response = await api.runtime.sendMessage({ type: 'vxp-storage-request', op: d.op, args });
      if (!response || response.error) throw new Error(response?.error || 'Extension storage did not respond');
      send({ id: d.id, result: response.result });
    } catch (error) { send({ id: d.id, error: String(error.message || error) }); }
  });
  api.runtime.onMessage.addListener(message => {
    if (message?.type === 'vxp-storage-event' && message.event === 'backgrounds') send({ event: 'backgrounds' });
    return false;
  });
  api.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const values = {};
    for (const k of ['vxpTheme', 'vxpLang', 'vxpBgSettings', 'vxpModSizeColors', 'vxpModSizeBackgroundColors', 'vxpSettings', 'vxpFxSettings', 'vxpLobbySettings']) {
      if (k in changes) { changed[k] = true; values[k] = changes[k].newValue; }
    }
    for (const key of colorKeys) if (key in values) colorValues[key] = values[key];
    publishColors();
    if (Object.keys(values).length) send({ event: 'settings', values });
  });
  publishColors();
  api.storage.local.get(colorKeys).then(values => {
    for (const key of colorKeys) if (!changed[key]) colorValues[key] = values[key];
    publishColors();
  }, error => console.warn('[VXP] storage', error));
  if (!document.documentElement) {
    const observer = new MutationObserver(() => {
      if (document.documentElement) { observer.disconnect(); publishColors(); }
    });
    observer.observe(document, { childList: true });
  }
})();
