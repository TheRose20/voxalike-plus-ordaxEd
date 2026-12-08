/* Authoritative extension background storage. Never runs in a site iframe. */
(() => {
  'use strict';
  const api = typeof browser !== 'undefined' ? browser : chrome;
  const keys = ['vxpTheme', 'vxpLang', 'vxpBgSettings', 'vxpModSizeColors', 'vxpModSizeBackgroundColors', 'vxpSettings', 'vxpFxSettings', 'vxpLobbySettings'];
  const themes = ['ordax', 'cyan', 'violet', 'rose', 'blue', 'lime', 'gold', 'mono', 'light', 'rainbow'];
  const plain = v => v && typeof v === 'object' && !Array.isArray(v);
  // Keep this standalone sanitizer identical to the background copy; tests enforce it.
  function normalizePreferences(input, kind = 'main', partial = false) {
    const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
    const n = (d, min, max) => ({ d, min, max });
    const choice = (d, values) => ({ d, values });
    const eq = [80, 150, 400, 2500, 6000, 10000].map((f, i) => ({ type: choice(['hp', 'lowshelf', 'bell', 'bell', 'bell', 'highshelf'][i], ['hp', 'lp', 'bell', 'lowshelf', 'highshelf', 'notch']), f: n(f, 20, 24000), g: n(0, -36, 36), q: n(i === 0 ? 0.71 : i === 4 ? 1.2 : 1, 0.01, 30), on: false }));
    const vox = { on: false, preset: '', pitch: n(0, -24, 24), formant: n(0, -12, 12), upInt: n(7, 0, 24), uni: n(0, 0, 8), det: n(20, 0, 100), robotHz: n(110, 20, 1000), ringHz: n(30, 1, 1000), growlHz: n(70, 1, 1000), low: n(0, -24, 24), high: n(0, -24, 24), level: n(0, -24, 24), mix: n(100, 0, 100) };
    for (const k of ['sub', 'up', 'whisper', 'robot', 'ring', 'growl', 'drive', 'crush']) vox[k] = n(0, 0, 100);
    const space = { type: choice('room', ['room', 'hall', 'plate', 'echo', 'off']), mix: n(0, 0, 100), size: n(50, 0, 100) };
    const fx = { pitch: n(0, -24, 24), gain: n(0, -60, 36), speed: n(1, 0.25, 4), lowcut: false, underwater: false, echo: false, denoise: n(0, 0, 100), space, eq,
      comp: { on: false, thr: n(-24, -100, 0), ratio: n(3, 1, 40), att: n(10, 0.01, 1000), rel: n(120, 1, 5000), knee: n(6, 0, 40), makeup: n(0, -36, 36) },
      deess: { on: false, f: n(6500, 20, 24000), thr: n(-34, -100, 0), amt: n(6, 0, 36) }, lim: { on: false, ceil: n(-1, -36, 0), gain: n(0, -36, 36) }, vox, nn: choice('', ['', 'gtcrn', 'rnnoise']), room: { on: false, k: n(100, 0, 150) }, proOff: false, air: n(0, 0, 100), dist: n(0, 0, 100), dxOff: false, choir: { on: false, n: n(4, 1, 8), spread: n(50, 0, 100), tone: n(0, 0, 100), mix: n(60, 0, 100) } };
    const main = { gainDb: n(0, -12, 12), monitorSelf: false, monitorVol: n(0.8, 0, 1), rawMic: false, nr: false, nrStrength: n(55, 0, 100), studioGuide: true, guideVol: n(0.55, 0, 1), studioPopout: false, quietSite: true, countdown: n(3, 0, 10), countBeep: true, tailSec: n(5, 0, 60), autoSubmit: true, notifyTurn: true, hotkeys: true, lobbyStats: true, punchReplace: true, loopPlay: false, playFromMarker: false, studioNs: true, resultsPlayer: true, keepPlaying: true, autoLevel: false, levelBoost: n(0, -12, 12), clipGuard: true, advMode: false, nrPostMig: n(1, 1, 1), fx };
    const bg = { enabled: true, current: '', currentName: '', mode: choice('auto', ['auto', 'cover', 'fit', 'stretch']), dim: n(20, 0, 90), dimScroll: n(50, 0, 90), ui: n(0, 0, 90), blur: n(0, 0, 24), workshop: { hero: n(0, 0, 100), tiles: n(28, 0, 100), panels: n(0, 0, 100) } };
    function clean(value, schema, patch) {
      if (Array.isArray(schema)) return schema.map((s, i) => clean(Array.isArray(value) ? value[i] : undefined, s, false));
      if (object(schema) && 'd' in schema) {
        if (schema.values) return schema.values.includes(value) ? value : schema.d;
        return typeof value === 'number' && Number.isFinite(value) ? Math.max(schema.min, Math.min(schema.max, value)) : schema.d;
      }
      if (object(schema)) {
        const out = {}, src = object(value) ? value : {};
        for (const k of Object.keys(schema)) if (!patch || Object.hasOwn(src, k)) out[k] = clean(src[k], schema[k], patch);
        return out;
      }
      return typeof value === typeof schema ? (typeof value === 'string' ? value.slice(0, 200) : value) : schema;
    }
    const src = object(input) ? input : {};
    if (kind === 'bg') return clean(src, bg, partial);
    if (kind === 'fx') {
      return { mine: (Array.isArray(src.mine) ? src.mine : []).filter(object).slice(0, 200).map(p => ({ id: typeof p.id === 'string' ? p.id.slice(0, 200) : '', name: typeof p.name === 'string' ? p.name.slice(0, 120) : '', p: clean(p.p, vox, false), space: clean(p.space, space, false) })) };
    }
    if (kind === 'lobby') return clean(src, { mode: '', playerLimit: '', assignment: '', reRecords: false }, partial);
    const out = clean(src, main, partial);
    if (!partial || Object.hasOwn(src, 'collapsed')) {
      out.collapsed = {};
      if (object(src.collapsed)) for (const k of Object.keys(src.collapsed).slice(0, 200)) if (/^[a-z0-9_]+$/i.test(k) && !['__proto__', 'constructor', 'prototype'].includes(k) && typeof src.collapsed[k] === 'boolean') out.collapsed[k] = src.collapsed[k];
    }
    if (!partial || Object.hasOwn(src, 'nrProf')) {
      const p = src.nrProf;
      out.nrProf = object(p) && Number.isFinite(p.sr) && p.sr >= 8000 && p.sr <= 192000 && Array.isArray(p.p) && p.p.length <= 32768 && p.p.every(x => typeof x === 'number' && Number.isFinite(x) && x >= 0) ? { sr: p.sr, p: p.p.slice() } : null;
    }
    if (!partial || Object.hasOwn(src, 'rawMic')) out.rawMic = false;
    if (!partial || Object.hasOwn(src, 'nr')) out.nr = false;
    return out;
  }
  function validate(values, partial = false) {
    if (!plain(values) || Object.keys(values).some(k => !keys.includes(k))) throw new Error('Invalid preference keys');
    if ('vxpTheme' in values && !themes.includes(values.vxpTheme)) throw new Error('Invalid theme');
    if ('vxpLang' in values && !['auto', 'ru', 'en'].includes(values.vxpLang)) throw new Error('Invalid language');
    for (const key of ['vxpModSizeColors', 'vxpModSizeBackgroundColors']) if (key in values && typeof values[key] !== 'boolean') throw new Error('Invalid color preference');
    for (const key of ['vxpSettings', 'vxpBgSettings', 'vxpFxSettings', 'vxpLobbySettings']) {
      if (key in values && (!plain(values[key]) || JSON.stringify(values[key]).length > 262144)) throw new Error('Invalid settings');
      if (key in values) values[key] = normalizePreferences(values[key], { vxpSettings: 'main', vxpBgSettings: 'bg', vxpFxSettings: 'fx', vxpLobbySettings: 'lobby' }[key], partial);
    }
    return values;
  }
  let dbp;
  function db() {
    if (!dbp) dbp = new Promise((resolve, reject) => {
      const r = indexedDB.open('vxp-bg', 1);
      let expired = false;
      const timer = setTimeout(() => { expired = true; dbp = null; reject(new Error('Background database open timeout')); }, 10000);
      r.onupgradeneeded = () => { r.result.createObjectStore('imgs', { keyPath: 'id' }); r.result.createObjectStore('meta'); };
      r.onsuccess = () => { clearTimeout(timer); if (expired) { r.result.close(); return; } r.result.onversionchange = () => { r.result.close(); dbp = null; }; resolve(r.result); };
      r.onerror = r.onblocked = () => { clearTimeout(timer); dbp = null; reject(r.error || new Error('Background database blocked')); };
    });
    return dbp;
  }
  async function transaction(mode, fn) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const t = d.transaction('imgs', mode);
      const timer = setTimeout(() => { t.abort(); reject(new Error('Background transaction timeout')); }, 15000);
      let r;
      try { r = fn(t.objectStore('imgs')); } catch (e) { clearTimeout(timer); t.abort(); reject(e); return; }
      t.oncomplete = () => { clearTimeout(timer); resolve(r.result); };
      t.onerror = t.onabort = () => { clearTimeout(timer); reject(t.error || new Error('Storage transaction failed')); };
    });
  }
  // Chrome runtime messaging is JSON-only. Explicit wire encoding also works in Firefox.
  async function encode(blob) {
    if (!blob) return null;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return { type: blob.type, data: btoa(text) };
  }
  function decode(value, max) {
    if (!plain(value) || !/^image\/(?:jpeg|png|webp|avif|gif|bmp|x-ms-bmp)$/i.test(value.type) || typeof value.data !== 'string' || value.data.length > Math.ceil(max / 3) * 4) throw new Error('Invalid image');
    const text = atob(value.data);
    if (text.length > max) throw new Error('Image too large');
    return new Blob([Uint8Array.from(text, c => c.charCodeAt(0))], { type: value.type });
  }
  async function wire(rec, full) {
    if (!rec) return null;
    const { blob, thumb, ...meta } = rec;
    return { ...meta, thumb: await encode(thumb), ...(full ? { blob: await encode(blob) } : {}) };
  }
  async function notifyBackgrounds() {
    const event = { type: 'vxp-storage-event', event: 'backgrounds' };
    await api.runtime.sendMessage(event).catch(() => {}); // Popup/other extension views.
    const tabs = await api.tabs.query({ url: ['https://voxalike.com/*', 'https://www.voxalike.com/*'] });
    for (const tab of tabs) api.tabs.sendMessage(tab.id, { type: 'vxp-storage-event', event: 'backgrounds' }).catch(() => {});
  }
  async function run(op, args = {}) {
    if (op === 'settings.get') {
      const values = await api.storage.local.get(keys);
      for (const key of ['vxpSettings', 'vxpBgSettings', 'vxpFxSettings', 'vxpLobbySettings']) if (key in values) values[key] = normalizePreferences(values[key], { vxpSettings: 'main', vxpBgSettings: 'bg', vxpFxSettings: 'fx', vxpLobbySettings: 'lobby' }[key]);
      return values;
    }
    if (op === 'settings.set' || op === 'settings.patch') {
      const values = validate(args, op === 'settings.patch');
      if (op === 'settings.patch') {
        const existing = await api.storage.local.get(keys);
        const merge = (base, patch) => {
          const out = plain(base) ? { ...base } : {};
          for (const k of Object.keys(patch)) if (!['__proto__', 'constructor', 'prototype'].includes(k)) out[k] = plain(patch[k]) ? merge(out[k], patch[k]) : patch[k];
          return out;
        };
        for (const key of ['vxpSettings', 'vxpBgSettings', 'vxpFxSettings', 'vxpLobbySettings']) if (key in values) values[key] = merge(existing[key], values[key]);
      }
      await api.storage.local.set(validate(values)); return true;
    }
    if (op === 'bg.list') return Promise.all((await transaction('readonly', s => s.getAll())).map(r => wire(r, false)));
    if (op === 'bg.get' || op === 'bg.delete') {
      if (typeof args.id !== 'string' || !args.id || args.id.length > 200) throw new Error('Invalid background ID');
      const result = await transaction(op === 'bg.get' ? 'readonly' : 'readwrite', s => op === 'bg.get' ? s.get(args.id) : s.delete(args.id));
      if (op === 'bg.delete') { await notifyBackgrounds().catch(error => console.warn('[VXP] background notification', error)); return true; }
      return wire(result, true);
    }
    if (op === 'bg.put') {
      const r = args;
      if (!plain(r) || typeof r.id !== 'string' || !r.id || r.id.length > 200 || typeof r.name !== 'string' || r.name.length > 120 || !Number.isFinite(r.w) || r.w <= 0 || !Number.isFinite(r.h) || r.h <= 0 || !Number.isFinite(r.added)) throw new Error('Invalid background');
      const rec = { id: r.id, name: r.name, w: r.w, h: r.h, added: r.added, src: r.src === 'folder' ? 'folder' : 'upload', blob: decode(r.blob, 40 * 1024 * 1024), thumb: r.thumb ? decode(r.thumb, 2 * 1024 * 1024) : null };
      if (typeof r.fkey === 'string') rec.fkey = r.fkey.slice(0, 500);
      await transaction('readwrite', s => s.put(rec));
      await notifyBackgrounds().catch(error => console.warn('[VXP] background notification', error)); return true;
    }
    throw new Error('Unsupported storage operation');
  }
  let queue = Promise.resolve();
  api.runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.type !== 'vxp-storage-request') return false;
    const site = sender.tab && sender.frameId === 0 && /^https:\/\/(www\.)?voxalike\.com\//.test(sender.url || '');
    // Extension pages opened in a browser tab also carry sender.tab in Firefox.
    // Authenticate them by the runtime-provided extension ID and URL, not UI type.
    const extension = (sender.url || '').startsWith(api.runtime.getURL(''));
    if (sender.id !== api.runtime.id || (!site && !extension)) { reply({ error: 'Unauthorized storage sender' }); return false; }
    const task = queue.then(() => run(message.op, message.args));
    queue = task.catch(() => {});
    task.then(result => reply({ result }), error => reply({ error: String(error.message || error) }));
    return true; // Callback form keeps Chrome's message channel alive, also on Firefox.
  });
})();
