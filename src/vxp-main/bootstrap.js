/*!
 * Voxalike+OrdaxEd — редакция ORDAX для https://voxalike.com
 * Основано на Voxalike+ (https://github.com/BeshkekArt/voxalike-plus · MIT License · © 2026 BeshkekArt).
 * Изменения OrdaxEd: новый дизайн в стиле ORDAX, шумодав микрофона и дорожки,
 *   профиль шума («Запомнить шум»), сравнение до/после, панель диагностики,
 *   10 тем оформления (включая светлую и «Радугу»),
 *   ORDAX FX: эквалайзер со спектром, компрессор, дэ-эссер, лимитер, пресеты.
 * Не связан с разработчиками Voxalike. Предоставляется «как есть», без гарантий.
 *
 * Работает на оригинальных серверах: ничего не подменяет на сервере,
 * только улучшает интерфейс и логику клиента.
 *
 *  • Сцена озвучки: 2 дорожки (оригинал / моя запись), сдвиг моей дорожки,
 *    автоподгонка, прослушивание «вместе», волна в реальном времени.
 *  • Обработка: питч, громкость дорожки, срез низов, шумодав (неразрушающая).
 *  • Шумодав микрофона: спектральное вычитание в реальном времени (AudioWorklet),
 *    сила регулируется, работает при записи и в студии.
 *  • Запись: усиление микрофона, мониторинг, «слушать оригинал»,
 *    отсчёт 3-2-1, буфер после реплики (~5 с).
 *  • Сетевая игра «Совместно»: запиши все свои реплики заранее — мод
 *    отправит каждую мгновенно, когда подойдёт твоя очередь.
 *  • Chrome / Edge / Яндекс / Opera / Firefox.
 */
(() => {
  'use strict';
  if (window.__VXP__) return;
  const VERSION = '1.56.13';
  const VXP = (window.__VXP__ = { version: VERSION });
  const IS_FF = /firefox/i.test(navigator.userAgent);
  // postMessage is deliberately not an authentication mechanism: the site can use
  // this narrow preference/image API, but never arbitrary extension capabilities.
  const storageListeners = new Set(), storagePending = new Map();
  let storageID = 0, storageConnected = false, storageResolve, storageReject;
  const storageReady = new Promise((resolve, reject) => { storageResolve = resolve; storageReject = reject; });
  storageReady.catch(() => {});
  const storageStartupTimer = setTimeout(() => storageReject(new Error('Extension storage unavailable')), 15000);
  let storageRevision = 0;
  const storageChanges = new Map();
  window.addEventListener('message', e => {
    const d = e.data;
    if (e.source !== window || e.origin !== location.origin || d?.channel !== 'vxp-extension-storage-v1' || d.from !== 'extension') return;
    if (d.event === 'ready') { storageConnected = true; clearTimeout(storageStartupTimer); storageResolve(); return; }
    if (d.event) {
      if (d.event === 'settings') for (const [key, value] of Object.entries(d.values || {})) storageChanges.set(key, { revision: ++storageRevision, value });
      for (const fn of storageListeners) { try { fn(d.event, d.values); } catch (error) { console.warn('[VXP] storage listener', error); } }
      return;
    }
    const p = storagePending.get(d.id);
    if (p) { storagePending.delete(d.id); clearTimeout(p.timer); d.error ? p.reject(new Error(d.error)) : p.resolve(d.result); }
  });
  const storageHello = () => window.postMessage({ channel: 'vxp-extension-storage-v1', from: 'page', op: 'hello' }, location.origin);
  storageHello();
  const storageHelloTimer = setInterval(() => { if (storageConnected) clearInterval(storageHelloTimer); else storageHello(); }, 500);
  setTimeout(() => clearInterval(storageHelloTimer), 30000);
  // Keep binary image objects in MAIN; Firefox Xrays must only see JSON wire data.
  async function encodeStorageImage(blob, max) {
    if (!blob) return null;
    if (!(blob instanceof Blob) || blob.size > max) throw new Error('Invalid image');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return { type: blob.type, data: btoa(text) };
  }
  function decodeStorageImage(value) {
    if (!value) return null;
    return new Blob([Uint8Array.from(atob(value.data), c => c.charCodeAt(0))], { type: value.type });
  }
  function decodeStorageRecord(value) {
    return value ? { ...value, ...(value.blob ? { blob: decodeStorageImage(value.blob) } : {}), thumb: decodeStorageImage(value.thumb) } : value;
  }
  VXP.storage = {
    ready: storageReady,
    on: fn => { storageListeners.add(fn); return () => storageListeners.delete(fn); },
    async request(op, args) {
      await storageReady;
      if (op === 'bg.put') args = { ...args, blob: await encodeStorageImage(args.blob, 40 * 1024 * 1024), thumb: await encodeStorageImage(args.thumb, 2 * 1024 * 1024) };
      const revision = storageRevision;
      const result = await new Promise((resolve, reject) => {
        const id = ++storageID;
        const timer = setTimeout(() => { storagePending.delete(id); reject(new Error('Extension storage timeout')); }, 60000);
        storagePending.set(id, { resolve, reject, timer });
        window.postMessage({ channel: 'vxp-extension-storage-v1', from: 'page', id, op, args }, location.origin);
      });
      if (op === 'settings.get') for (const [key, change] of storageChanges) if (change.revision > revision) result[key] = change.value;
      if (op === 'bg.get') return decodeStorageRecord(result);
      if (op === 'bg.list') return result.map(decodeStorageRecord);
      return result;
    },
    async preference(key, defaults = {}) {
      const values = await this.request('settings.get');
      return Object.assign({}, defaults, values[key] || {});
    }
  };

  /* ================================================================== */
  /*  Утилиты                                                            */
  /* ================================================================== */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dbToLin = (db) => Math.pow(10, db / 20);
  const qs = (s, r = document) => r.querySelector(s);
  const qsa = (s, r = document) => [...r.querySelectorAll(s)];
  /* Окно студии: если студия вынесена в отдельное окно, документ, кадры и таймеры берём оттуда
     (фоновая вкладка игры не тормозит интерфейс студии). */
  let stageWin = null;
  const W = () => (stageWin && !stageWin.closed ? stageWin : window);
  const hostDoc = () => W().document;
  const raf = (f) => W().requestAnimationFrame(f);
  const caf = (id) => W().cancelAnimationFrame(id);
  const wst = (f, ms) => W().setTimeout(f, ms);
  const wct = (id) => W().clearTimeout(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (v === true) e.setAttribute(k, '');
      else e.setAttribute(k, v);
    }
    for (const c of kids.flat()) {
      if (c == null || c === false) continue;
      e.append(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return e;
  }
  const fmtMs = (ms) => { const r = Math.round(ms); return (r > 0 ? '+' : r < 0 ? '−' : '±') + Math.abs(r) + ' ' + tr('мс', 'ms'); };
  const fmtSigned = (v, unit) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v) + ' ' + unit;
  const isTyping = (t) =>
    t && (t.isContentEditable || /^(textarea|select)$/i.test(t.tagName) ||
      (t.tagName === 'INPUT' && !/^(range|checkbox|button)$/i.test(t.type)));

  /* ================================================================== */
  /*  Настройки                                                          */
  /* ================================================================== */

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
  const cloneJ = (o) => JSON.parse(JSON.stringify(o));
  const defEq = () => [
    { type: 'hp', f: 80, g: 0, q: 0.71, on: false }, { type: 'lowshelf', f: 150, g: 0, q: 0.7, on: false },
    { type: 'bell', f: 400, g: 0, q: 1, on: false }, { type: 'bell', f: 2500, g: 0, q: 1, on: false },
    { type: 'bell', f: 6000, g: 0, q: 1.2, on: false }, { type: 'highshelf', f: 10000, g: 0, q: 0.7, on: false }];
  const defFx = () => ({
    pitch: 0, gain: 0, lowcut: false, speed: 1, underwater: false, echo: false, denoise: 0, space: { type: 'room', mix: 0, size: 50 },
    eq: defEq(), comp: { on: false, thr: -24, ratio: 3, att: 10, rel: 120, knee: 6, makeup: 0 },
    deess: { on: false, f: 6500, thr: -34, amt: 6 }, lim: { on: false, ceil: -1, gain: 0 }, vox: { on: false }, nn: '', room: { on: false }, proOff: false, air: 0, dist: 0, dxOff: false, choir: { on: false, n: 4, spread: 50, tone: 0, mix: 60 } });
  const settings = Object.assign(
    {
      gainDb: 0, monitorSelf: false, monitorVol: 0.8, rawMic: true, studioNs: true,
      nr: false, nrStrength: 55, theme: 'ordax',
      studioGuide: true, guideVol: 0.55, studioPopout: false, quietSite: true,
      countdown: 3, countBeep: true, tailSec: 5,
      autoSubmit: true, notifyTurn: true, hotkeys: true, lobbyStats: true, resultsPlayer: true, keepPlaying: true, punchReplace: true, loopPlay: false, autoLevel: false, levelBoost: 0, clipGuard: true, advMode: false, playFromMarker: false,
      fx: defFx(),
      collapsed: {},
      lang: 'auto', // auto | ru | en
    }
  );
  settings.rawMic = false; // функция «Чистый микрофон» убрана: микрофон игры не трогаем
  settings.fx = Object.assign(defFx(), settings.fx || {});
  settings.nr = false; // шумодав в реальном времени убран из интерфейса
  if (!settings.nrPostMig) { // шумодав теперь работает ПОСЛЕ записи; в реальном времени — только если включить вручную
    settings.nrPostMig = 1; settings.nr = false; if (!settings.fx.denoise) settings.fx.denoise = 40;
  }
  { const d = defFx(); if (!Array.isArray(settings.fx.eq) || settings.fx.eq.length !== 6) settings.fx.eq = d.eq; for (const k of ['comp', 'deess', 'lim', 'space']) settings.fx[k] = Object.assign(d[k], settings.fx[k] || {}); if (settings.fx.echo) { settings.fx.echo = false; settings.fx.space = { type: 'echo', mix: 40, size: 25 }; } }
  if (!settings.flagsMig) { // кнопки «Срез низов» и «Под водой» убраны: срез низов переезжает в эквалайзер, «под водой» теперь пресет
    settings.flagsMig = 1;
    if (settings.fx.lowcut && !settings.fx.eq[0].on) Object.assign(settings.fx.eq[0], { on: true, f: 90, q: 0.71 });
    settings.fx.lowcut = false; settings.fx.underwater = false;
  }
  if (settings.collapsed.app === undefined) settings.collapsed.app = true;
  if (settings.collapsed.diag === undefined) settings.collapsed.diag = true;
  for (const k of ['st_rec', 'st_nr', 'st_set']) if (settings.collapsed[k] === undefined) settings.collapsed[k] = true;
  /** Язык интерфейса: 'auto' — по языку браузера (ru/uk/be/kk → русский, иначе English). */
  const curLang = () => (settings.lang === 'ru' || settings.lang === 'en' ? settings.lang
    : /^(ru|uk|be|kk)\b/i.test(navigator.language || '') ? 'ru' : 'en');
  /** tr(русский, english) — строка на текущем языке. */
  const tr = (ru, en) => (curLang() === 'en' ? en : ru);
  const isSettingsObject = value => value && typeof value === 'object' && !Array.isArray(value);
  function settingsDiff(before, after) {
    const patch = {};
    for (const key of Object.keys(after)) {
      if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
      patch[key] = isSettingsObject(before[key]) && isSettingsObject(after[key]) ? settingsDiff(before[key], after[key]) : cloneJ(after[key]);
    }
    return patch;
  }
  function mergeSettings(target, patch) {
    for (const key of Object.keys(patch)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) continue;
      target[key] = isSettingsObject(target[key]) && isSettingsObject(patch[key]) ? mergeSettings(target[key], patch[key]) : cloneJ(patch[key]);
    }
    return target;
  }
  let extensionSettings = false;
  let baseline = cloneJ(settings);
  const pendingSettings = {};
  let lastTheme = settings.theme, lastLang = settings.lang;
  const saveSettings = () => {
    const values = {};
    const patch = settingsDiff(baseline, settings);
    if (settings.theme !== lastTheme) values.vxpTheme = settings.theme;
    if (settings.lang !== lastLang) values.vxpLang = settings.lang;
    lastTheme = settings.theme; lastLang = settings.lang;
    baseline = cloneJ(settings);
    if (!extensionSettings) { mergeSettings(pendingSettings, patch); return; }
    delete patch.theme; delete patch.lang;
    values.vxpSettings = normalizePreferences(patch, 'main', true);
    VXP.storage.request('settings.patch', values).catch(e => { console.warn('[VXP] settings save failed', e); toast(tr('Не удалось сохранить настройки расширения', 'Could not save extension settings'), 'warn'); });
  };
  VXP.settings = settings;
  function receiveExtensionSettings(values) {
    const lang = ['auto', 'ru', 'en'].includes(values.vxpLang) ? values.vxpLang : 'auto';
    const theme = THEMES.some(t => t[0] === values.vxpTheme) ? values.vxpTheme : 'ordax';
    const languageChanged = settings.lang !== lang;
    settings.theme = lastTheme = theme; settings.lang = lastLang = lang;
    baseline.theme = theme; baseline.lang = lang;
    applyTheme(); syncWidgets();
    if (languageChanged) { relocalize(); emit('language'); }
  }
  function applyIncomingConfiguration(value) {
    // Preserve unsaved local edits (for example an FX drag) over the remote snapshot.
    const local = settingsDiff(baseline, settings);
    const normalized = normalizePreferences(value);
    settings.collapsed = normalized.collapsed;
    mergeSettings(settings, normalized);
    baseline = cloneJ(settings);
    mergeSettings(settings, local);
    mergeSettings(settings, normalizePreferences(settings));
    applyGainAll(); updateMonitorAll();
    audioHook.setProf?.();
    if (studio) { settings.quietSite ? quietOn() : quietOff(); }
    syncWidgets(); emit('settings');
  }
  VXP.storage.on((event, values) => {
    if (event !== 'settings' || !extensionSettings) return;
    if ('vxpSettings' in values) applyIncomingConfiguration(values.vxpSettings);
    if ('vxpTheme' in values || 'vxpLang' in values) receiveExtensionSettings({ vxpTheme: settings.theme, vxpLang: settings.lang, ...values });
  });
  VXP.storage.request('settings.get').then(async values => {
    mergeSettings(settings, normalizePreferences(values.vxpSettings));
    mergeSettings(settings, pendingSettings);
    mergeSettings(settings, normalizePreferences(settings));
    extensionSettings = true;
    receiveExtensionSettings({ ...values, ...('theme' in pendingSettings ? { vxpTheme: pendingSettings.theme } : {}), ...('lang' in pendingSettings ? { vxpLang: pendingSettings.lang } : {}) });
    baseline = cloneJ(settings);
    // Persist only actual pre-hydration edits, never the initial defaults.
    if (Object.keys(pendingSettings).length) {
      const changes = { vxpSettings: normalizePreferences(pendingSettings, 'main', true) };
      if ('theme' in pendingSettings) changes.vxpTheme = settings.theme;
      if ('lang' in pendingSettings) changes.vxpLang = settings.lang;
      await VXP.storage.request('settings.patch', changes);
    }
    applyGainAll(); updateMonitorAll(); audioHook.setProf?.();
    if (extensionSettings) emit('settings');
    syncWidgets();
  }).catch(e => console.warn('[VXP] settings initialization failed; changes are not persisted', e));

  /* ================================================================== */
  /*  Темы оформления                                                    */
  /* ================================================================== */
  const THEMES = [
    ['ordax', 'ORDAX', 'ORDAX', '#ff5a00', '#ff8a3d'],
    ['cyan', 'Бирюза', 'Cyan', '#2fd8c2', '#6ff0de'],
    ['violet', 'Фиолет', 'Violet', '#9b6bff', '#c2a0ff'],
    ['rose', 'Роза', 'Rose', '#ff4f8b', '#ff86b0'],
    ['blue', 'Синий', 'Blue', '#3d8bff', '#7db3ff'],
    ['lime', 'Лайм', 'Lime', '#7fd100', '#b0ee4a'],
    ['gold', 'Золото', 'Gold', '#ffb020', '#ffd060'],
    ['mono', 'Моно', 'Mono', '#e8e8ee', '#ffffff'],
    ['light', 'Светлая', 'Light', '#e84d00', '#ff7a2e'],
    ['rainbow', 'Радуга', 'Rainbow', '#ff3b3b', '#ffd23b'],
  ];
  const hexRgb = (hx) => [1, 3, 5].map((i) => parseInt(hx.slice(i, i + 2), 16));
  const rgbHex = (r) => '#' + r.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
  const hsl = (hh, ss, ll) => { const a = ss * Math.min(ll, 1 - ll), f = (n) => { const k = (n + hh / 30) % 12; return ll - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return rgbHex([f(0) * 255, f(8) * 255, f(4) * 255]); };
  const LIGHT_VARS = '--vb:#f4f4f7;--v1:#ffffff;--v2:#f1f1f5;--v3:#e7e7ee;--vl:rgba(0,0,0,.1);--vl2:rgba(0,0,0,.2);--vt:#16161c;--vd:rgba(22,22,28,.62);--vtr:#d3d3dd;--vtr2:#dcdce4;--vh:#dcdce6;--vp0:#ffffff;--vp1:#f0f0f5;--vcard:#fafafc;--vov:rgba(235,235,242,.86);--vok:#0aa66a;--vw:#c77d00;--vr:#d62c3e;--vo:#5d6b80;';
  /** Текущие цвета темы (для canvas и CSS). */
  const THEME = { id: 'ordax', acc: '#ff5a00', acc2: '#ff8a3d', rgb: '255,90,0', mine: '#ff8a3d', mineRGB: '255,138,61', sel: '#ffd9bf' };
  const hueOf = (hx) => { const [r, g, b] = hexRgb(hx).map((v) => v / 255), mx = Math.max(r, g, b), d = mx - Math.min(r, g, b); if (!d) return 174; const k = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (k * 60 + 360) % 360; };
  function themeStyleText() {
    const light = THEME.id === 'light';
    return '.vxp-panel,.vxp-studio,.vxp-toasts,.vxp-count,.in-game-room-chat{--va:' + THEME.acc + ';--va2:' + THEME.acc2 + ';--va3:' + THEME.rgb + ';' + (light ? LIGHT_VARS : '') + '}.vxp-fxs{--va:' + THEME.acc + ';--va2:' + THEME.acc2 + ';--va3:' + THEME.rgb + '}.single-stage-control-deck,.single-performance-layout,.vxp-turntip,.round-slot.has-room-turn-order,html:has(.single-stage-control-deck){--va:' + THEME.acc + ';--va2:' + THEME.acc2 + ';--va3:' + THEME.rgb + ';--vxp-wave-hue:' + Math.round(hueOf(THEME.acc) - 174) + 'deg}';
  }
  function computeTheme() {
    let spec = THEMES.find((t) => t[0] === settings.theme) || THEMES[0], acc = spec[3], acc2 = spec[4];
    if (spec[0] === 'rainbow') { const hue = (Date.now() / 45) % 360; acc = hsl(hue, 1, 0.55); acc2 = hsl((hue + 28) % 360, 1, 0.65); }
    THEME.id = spec[0]; THEME.acc = acc; THEME.acc2 = acc2;
    THEME.rgb = hexRgb(acc).join(','); THEME.mine = acc2; THEME.mineRGB = hexRgb(acc2).join(',');
    THEME.sel = rgbHex(hexRgb(acc2).map((v) => v + (255 - v) * 0.6));
  }
  let themeEl = null, rainbowTimer = 0, rainbowDraw = 0;
  function applyTheme() {
    computeTheme();
    if (!themeEl || !themeEl.isConnected) { themeEl = h('style', { id: 'vxp-theme' }); (document.head || document.documentElement).append(themeEl); }
    themeEl.textContent = themeStyleText();
    clearInterval(rainbowTimer); rainbowTimer = 0;
    if (THEME.id === 'rainbow') {
      rainbowTimer = setInterval(() => {
        if (document.hidden) return;
        computeTheme(); themeEl.textContent = themeStyleText();
        if (++rainbowDraw % 6 === 0) emit('theme');
      }, 180);
    }
    emit('theme');
  }
  const themeName = (t) => tr(t[1], t[2]);
  function themeControl() {
    const box = h('div', { class: 'vxp-themes' });
    const sws = THEMES.map((t) => {
      const bg = t[0] === 'rainbow' ? 'conic-gradient(#ff3b3b,#ffd23b,#4be36a,#3dc4ff,#9b6bff,#ff3b3b)' : t[0] === 'light' ? 'linear-gradient(135deg,#ffffff 45%,' + t[3] + ' 55%)' : 'linear-gradient(135deg,' + t[3] + ',' + t[4] + ')';
      const b = h('button', { class: 'vxp-sw', type: 'button', title: themeName(t), style: 'background:' + bg, onclick: () => { settings.theme = t[0]; saveSettings(); applyTheme(); syncWidgets(); } });
      b._id = t[0]; return b;
    });
    box.append(...sws);
    const el = h('div', { style: 'display:grid;gap:6px' }, h('div', { class: 'vxp-inline' }, h('span', null, '🎨 ' + tr('Тема', 'Theme'))), box);
    el._sync = () => sws.forEach((b) => b.classList.toggle('on', b._id === settings.theme));
    el._sync(); widgets.add(el);
    return el;
  }

  const bus = new EventTarget();
  const emit = (n, d) => bus.dispatchEvent(new CustomEvent(n, { detail: d }));
  const onBus = (n, f) => bus.addEventListener(n, (e) => f(e.detail));
  onBus('theme', () => { try { panel.editor && panel.editor.draw(); studio && studio.editor && studio.editor.draw(); } catch {} });
