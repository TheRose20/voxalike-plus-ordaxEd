#!/usr/bin/env node
'use strict';
// No dependencies: exercise the real background, isolated relay and MAIN client in VM contexts.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const source = name => fs.readFileSync(path.join(root, name), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const listeners = () => { const fns = []; return { addListener: fn => fns.push(fn), emit: (...args) => fns.forEach(fn => fn(...args)), fns }; };
function fakeIDB() {
  const records = new Map(); let opens = 0;
  const db = {
    createObjectStore() {}, close() {},
    transaction() {
      const t = { abort() { t.onabort?.(); }, objectStore() {
        function request(fn) {
          const r = {};
          setImmediate(() => { r.result = fn(); t.oncomplete?.(); });
          return r;
        }
        return {
          put: rec => request(() => { records.set(rec.id, rec); return rec.id; }),
          get: id => request(() => records.get(id)),
          getAll: () => request(() => [...records.values()]),
          delete: id => request(() => records.delete(id))
        };
      } };
      return t;
    }
  };
  return { records, get opens() { return opens; }, open() {
    opens++; const r = { result: db };
    setImmediate(() => { if (opens === 1) r.onupgradeneeded?.(); r.onsuccess(); }); return r;
  } };
}
async function main() {
  const values = {}, changed = listeners(), runtimeMessages = listeners(), notifications = [], viewNotifications = [];
  const indexedDB = fakeIDB();
  const api = {
    runtime: { async sendMessage(event) { viewNotifications.push(event); }, id: 'test-extension', getURL: p => 'chrome-extension://test-extension/' + p, onMessage: runtimeMessages },
    storage: { local: {
      async get(keys) { keys = typeof keys === 'string' ? [keys] : keys; return Object.fromEntries(keys.filter(k => k in values).map(k => [k, structuredClone(values[k])])); },
      async set(v) {
        const changes = {};
        for (const [key, value] of Object.entries(v)) { changes[key] = { newValue: structuredClone(value) }; values[key] = structuredClone(value); }
        changed.emit(changes, 'local');
      }
    }, onChanged: changed },
    tabs: { async query() { return [{ id: 1 }]; }, async sendMessage(id, event) { notifications.push({ id, event }); } }
  };
  const context = { chrome: api, indexedDB, Blob, Uint8Array, atob, btoa, setTimeout, clearTimeout, console };
  vm.runInNewContext(source('src/vxp-storage-host.js'), context);
  const sender = { id: api.runtime.id, frameId: 0, url: 'https://voxalike.com/game/1', tab: { id: 1 } };
  function request(op, args, from = sender) {
    return new Promise(resolve => runtimeMessages.fns[0]({ type: 'vxp-storage-request', op, args }, from, resolve));
  }
  assert.deepEqual((await request('settings.get')).result, {});
  assert.equal(indexedDB.opens, 0, 'settings must not open or import the site database');
  assert.match((await request('settings.seed', {})).error, /Unsupported/);
  assert.match((await request('bg.migrated')).error, /Unsupported/);
  for (const key of ['vxpModSizeColors', 'vxpModSizeBackgroundColors']) {
    for (const value of [undefined, null, 0, 1, 'true', 'false', [], {}]) {
      for (const op of ['settings.set', 'settings.patch']) assert.match((await request(op, { [key]: value })).error, /color preference/);
    }
  }
  for (const enabled of [true, false]) {
    assert.equal((await request('settings.set', { vxpModSizeColors: !enabled, vxpModSizeBackgroundColors: enabled })).result, true);
    assert.equal((await request('settings.get')).result.vxpModSizeBackgroundColors, enabled);
    assert.equal((await request('settings.patch', { vxpModSizeBackgroundColors: !enabled })).result, true);
    const stored = (await request('settings.get')).result;
    assert.equal(stored.vxpModSizeBackgroundColors, !enabled);
    assert.equal(stored.vxpModSizeColors, !enabled, 'Background patch must not change existing toggle');
  }
  delete values.vxpModSizeColors; delete values.vxpModSizeBackgroundColors;
  assert.match((await request('settings.set', { arbitrarySecret: 'x' })).error, /keys/);
  assert.match((await request('settings.set', { vxpTheme: 'url(evil)' })).error, /theme/);
  assert.match((await request('settings.set', { vxpLang: 'xx' })).error, /language/);
  assert.match((await request('settings.get', {}, { ...sender, url: 'https://evil.example/' })).error, /Unauthorized/);
  assert.match((await request('settings.get', {}, { ...sender, frameId: 1 })).error, /Unauthorized/);
  assert.match((await request('settings.get', {}, { ...sender, id: 'other' })).error, /Unauthorized/);
  await request('settings.set', { vxpTheme: 'cyan', vxpLang: 'en', vxpSettings: { gainDb: 4 } });
  assert.equal((await request('settings.get')).result.vxpTheme, 'cyan');
  const image = { type: 'image/png', data: btoa('image bytes') };
  const rec = { id: 'one', name: 'test.png', w: 10, h: 20, added: 1, blob: image, thumb: image };
  assert.equal((await request('bg.put', rec)).result, true);
  assert.ok(indexedDB.records.get('one').blob instanceof Blob);
  assert.equal((await request('bg.get', { id: 'one' })).result.blob.data, image.data);
  const list = (await request('bg.list')).result;
  assert.equal(list.length, 1);
  assert.equal(list[0].blob, undefined, 'gallery listing must not serialize full originals');
  assert.equal(list[0].thumb.data, image.data);
  assert.match((await request('bg.put', { ...rec, blob: { ...image, type: 'image/svg+xml' } })).error, /Invalid image/);
  assert.match((await request('bg.put', { ...rec, w: -1 })).error, /Invalid background/);
  assert.equal((await request('bg.delete', { id: 'one' })).result, true);
  assert.equal(notifications.length, 2);
  assert.equal(viewNotifications.length, 2, 'popup must receive both put and delete events');
  await request('settings.set', { vxpSettings: { fx: { eq: Array(6).fill(null), comp: null }, collapsed: null, gainDb: Infinity } });
  let normalized = (await request('settings.get')).result.vxpSettings;
  assert.equal(normalized.gainDb, 0);
  assert.equal(normalized.fx.eq.length, 6);
  assert.ok(normalized.fx.eq.every(b => b && typeof b.on === 'boolean' && Number.isFinite(b.f)));
  assert.equal(Object.keys(normalized.collapsed).length, 0);
  await Promise.all([
    request('settings.patch', { vxpSettings: { gainDb: 7, fx: { pitch: 3 } } }),
    request('settings.patch', { vxpSettings: { monitorVol: 0.3, fx: { gain: 6 } } })
  ]);
  normalized = (await request('settings.get')).result.vxpSettings;
  assert.equal(normalized.gainDb, 7); assert.equal(normalized.monitorVol, 0.3);
  assert.equal(normalized.fx.pitch, 3); assert.equal(normalized.fx.gain, 6);
  console.log('PASS nested normalization, serialized multi-tab patches, extension-view notifications');
  const popup = { id: api.runtime.id, url: api.runtime.getURL('popup.html') };
  assert.equal((await request('settings.get', {}, popup)).result.vxpLang, 'en');
  const extensionTab = { ...popup, url: api.runtime.getURL('popup-diagnostics.html'), tab: { id: 2 }, frameId: 0 };
  assert.equal((await request('settings.get', {}, extensionTab)).result.vxpLang, 'en');
  assert.equal((await request('bg.put', rec, extensionTab)).result, true);
  assert.equal((await request('bg.get', { id: rec.id }, extensionTab)).result.blob.data, image.data);
  assert.equal((await request('bg.delete', { id: rec.id }, extensionTab)).result, true);
  assert.match((await request('settings.get', {}, { ...extensionTab, id: 'other' })).error, /Unauthorized/);
  assert.match((await request('settings.get', {}, { ...extensionTab, url: 'chrome-extension://test-extension.evil/popup-diagnostics.html' })).error, /Unauthorized/);
  const chromeURL = api.runtime.getURL;
  api.runtime.getURL = p => 'moz-extension://firefox-test-uuid/' + p;
  try {
    const firefoxTab = { ...extensionTab, url: api.runtime.getURL('popup-diagnostics.html') };
    assert.equal((await request('settings.get', {}, firefoxTab)).result.vxpLang, 'en');
    assert.equal((await request('bg.put', rec, firefoxTab)).result, true);
    assert.equal((await request('bg.get', { id: rec.id }, firefoxTab)).result.blob.data, image.data);
    assert.equal((await request('bg.delete', { id: rec.id }, firefoxTab)).result, true);
    assert.match((await request('settings.get', {}, { ...firefoxTab, url: 'moz-extension://other-uuid/popup-diagnostics.html' })).error, /Unauthorized/);
  } finally { api.runtime.getURL = chromeURL; }
  console.log('PASS extension tabs: Chromium/Firefox settings and image CRUD; foreign IDs/origins rejected');
  console.log('PASS background: defaults, no migration, allowlists, sender boundary, image codec, popup access, notifications');

  // Execute the actual isolated script, including async error replies.
  const pageMessages = [], pageHandlers = {}, attributes = {};
  const window = { postMessage: m => { assertJSON(m); pageMessages.push(m); }, addEventListener: (type, fn) => { pageHandlers[type] = fn; } };
  const relayContext = vm.createContext({
    chrome: api, window, location: { origin: 'https://voxalike.com' },
    document: { documentElement: { setAttribute: (k, v) => { attributes[k] = v; } } },
    console
  });
  const relayObject = vm.runInContext('Object.prototype', relayContext);
  const relayArray = vm.runInContext('Array.prototype', relayContext);
  function assertJSON(value, ownRealm = false) {
    if (value === null || value === undefined) return;
    if (typeof value !== 'object') { assert.ok(['string', 'number', 'boolean'].includes(typeof value)); return; }
    assert.ok(!(value instanceof Blob) && !(value instanceof ArrayBuffer) && !ArrayBuffer.isView(value), 'no binary across the bridge');
    if (ownRealm) assert.equal(Object.getPrototypeOf(value), Array.isArray(value) ? relayArray : relayObject, 'runtime objects must belong to ISOLATED');
    for (const field of Object.values(value)) assertJSON(field, ownRealm);
  }
  const runtimeRequests = [];
  api.runtime.sendMessage = m => {
    if (m.type === 'vxp-storage-event') return Promise.resolve(viewNotifications.push(m));
    assertJSON(m, true); runtimeRequests.push(m);
    return request(m.op, m.args);
  };
  vm.runInContext(source('src/vxp-mod-library-settings.js'), relayContext);
  const envelope = { channel: 'vxp-extension-storage-v1', from: 'page', id: 8, op: 'settings.get' };
  await pageHandlers.message({ source: {}, origin: 'https://voxalike.com', data: envelope });
  assert.equal(pageMessages.length, 0);
  await pageHandlers.message({ source: window, origin: 'https://evil.example', data: envelope });
  assert.equal(pageMessages.length, 0);
  await pageHandlers.message({ source: window, origin: 'https://voxalike.com', data: { ...envelope, op: 'tabs.create' } });
  assert.match(pageMessages.pop().error, /Unsupported/);
  await pageHandlers.message({ source: window, origin: 'https://voxalike.com', data: envelope });
  assert.equal(pageMessages.pop().result.vxpTheme, 'cyan');
  // Model a page object whose constructor Firefox's runtime serializer cannot inspect.
  function foreign(value) {
    if (!value || typeof value !== 'object') return value;
    const copy = Array.isArray(value) ? value.map(foreign) : Object.fromEntries(Object.entries(value).map(([k, v]) => [k, foreign(v)]));
    Object.defineProperty(copy, 'constructor', { get() { throw new Error('Permission denied to access property "constructor"'); } });
    return copy;
  }
  assert.throws(() => foreign(rec).constructor, /Permission denied/);
  await pageHandlers.message({ source: window, origin: 'https://voxalike.com', data: { ...envelope, op: 'bg.put', args: foreign(rec) } });
  assert.equal(pageMessages.pop().result, true);
  await pageHandlers.message({ source: window, origin: 'https://voxalike.com', data: { ...envelope, op: 'bg.get', args: foreign({ id: 'one' }) } });
  const wireGet = pageMessages.pop().result;
  assertJSON(wireGet); assert.equal(wireGet.blob.data, image.data);
  await pageHandlers.message({ source: window, origin: 'https://voxalike.com', data: { ...envelope, op: 'bg.list' } });
  const wireList = pageMessages.pop().result;
  assertJSON(wireList); assert.equal(wireList[0].blob, undefined); assert.equal(wireList[0].thumb.data, image.data);
  await pageHandlers.message({ source: window, origin: 'https://voxalike.com', data: { ...envelope, op: 'settings.patch', args: foreign({ vxpSettings: { fx: { eq: [{ f: 100 }] } } }) } });
  assert.equal(pageMessages.pop().result, true);
  await pageHandlers.message({ source: window, origin: 'https://voxalike.com', data: { ...envelope, op: 'bg.put', args: foreign({ ...rec, blob: { ...image, type: 'image/svg+xml' } }) } });
  assert.match(pageMessages.pop().error, /Invalid image/);
  assert.ok(runtimeRequests.length >= 5);
  await tick();
  assert.equal(attributes['data-vxp-mod-size-colors'], 'on');
  assert.equal(attributes['data-vxp-mod-size-background-colors'], 'off');
  await api.storage.local.set({ vxpModSizeColors: false, vxpModSizeBackgroundColors: true });
  assert.equal(attributes['data-vxp-mod-size-colors'], 'off');
  assert.equal(attributes['data-vxp-mod-size-background-colors'], 'on');
  assert.equal(pageMessages.pop().values.vxpModSizeBackgroundColors, true);
  changed.emit({ vxpModSizeBackgroundColors: { newValue: undefined } }, 'local');
  assert.equal(attributes['data-vxp-mod-size-background-colors'], 'off');
  assert.equal(pageMessages.pop().values.vxpModSizeBackgroundColors, undefined);
  console.log('PASS relay: source/operation checks, foreign constructor denied, own-realm runtime JSON, wire image replies, independent live colors');

  // Exercise document_start with no root, delayed storage and intervening live events.
  for (const rootFirst of [true, false]) {
    const events = listeners(), attrs = {}, messages = [];
    let finish, observe, disconnected = false, gets = 0;
    const doc = { documentElement: null };
    vm.runInNewContext(source('src/vxp-mod-library-settings.js'), {
      chrome: { runtime: { onMessage: listeners() }, storage: { onChanged: events, local: {
        get(keys) { gets++; assert.deepEqual([...keys], ['vxpModSizeColors', 'vxpModSizeBackgroundColors']); return new Promise(resolve => { finish = resolve; }); }
      } } },
      window: { addEventListener() {}, postMessage: message => messages.push(message) },
      location: { origin: 'https://voxalike.com' }, document: doc, console,
      MutationObserver: class {
        constructor(callback) { observe = callback; }
        observe(target) { assert.equal(target, doc); }
        disconnect() { disconnected = true; }
      }
    });
    const mount = () => { doc.documentElement = { setAttribute: (key, value) => { attrs[key] = value; } }; observe(); };
    if (rootFirst) mount();
    events.emit({ vxpModSizeColors: { newValue: false }, vxpModSizeBackgroundColors: { newValue: true } }, 'local');
    finish({ vxpModSizeColors: true, vxpModSizeBackgroundColors: false });
    await tick();
    if (!rootFirst) mount();
    assert.equal(attrs['data-vxp-mod-size-colors'], 'off');
    assert.equal(attrs['data-vxp-mod-size-background-colors'], 'on');
    assert.equal(gets, 1, 'Root mount must not start a stale second read');
    assert.equal(disconnected, true);
    assert.equal(messages[0].values.vxpModSizeBackgroundColors, true);
    events.emit({ vxpModSizeColors: { newValue: true }, vxpModSizeBackgroundColors: { newValue: false } }, 'sync');
    assert.equal(attrs['data-vxp-mod-size-colors'], 'off');
    assert.equal(attrs['data-vxp-mod-size-background-colors'], 'on');
    for (const value of [undefined, null, 0, 1, 'true', 'false', {}, []]) {
      events.emit({ vxpModSizeBackgroundColors: { newValue: value } }, 'local');
      assert.equal(attrs['data-vxp-mod-size-background-colors'], 'off', 'Only true enables background colors');
    }
    events.emit({ vxpModSizeColors: { newValue: undefined } }, 'local');
    assert.equal(attrs['data-vxp-mod-size-colors'], 'on', 'Old toggle retains default ON');
  }
  console.log('PASS color startup: missing root, stale snapshots, live events, deletions, strict true and independent defaults');

  // Test bootstrap hydration without loading DSP/DOM fragments.
  const bootstrap = source('src/vxp-main/bootstrap.js');
  const prefix = bootstrap.slice(bootstrap.indexOf('(() => {'), bootstrap.indexOf('  const THEMES = ['));
  async function boot({ preSave = false, fail = false } = {}) {
    const handlers = {}, timers = new Map(); let timerID = 0;
    const outgoing = [], warnings = [], ui = { themes: 0, languages: 0 };
    const w = { addEventListener: (type, fn) => { handlers[type] = fn; }, postMessage: m => { assertJSON(m); outgoing.push(m); } };
    const sandbox = {
      Blob, Uint8Array, atob, btoa,
      window: w, location: { origin: 'https://voxalike.com' }, navigator: { userAgent: 'test', language: 'ru' },
      setTimeout: (fn, ms) => { timers.set(++timerID, { fn, ms }); return timerID; }, clearTimeout: id => timers.delete(id),
      setInterval: () => 10000, clearInterval() {}, console: { warn: (...args) => warnings.push(args) },
      localStorage: { getItem() { throw new Error('Site settings accessed'); }, setItem() { throw new Error('Site settings written'); } }
    };
    vm.runInNewContext(prefix + `
      const THEMES = [['ordax'], ['cyan'], ['rose']];
      function applyTheme() { window.ui.themes++; }
      function syncWidgets() {}
      function relocalize() { window.ui.languages++; }
      function emit() {}
      const audioHook = { setProf() {} }; const studio = null;
      function applyGainAll() { window.ui.gainUpdates = (window.ui.gainUpdates || 0) + 1; }
      function updateMonitorAll() {}
      function quietOn() {} function quietOff() {}
      window.normalize = normalizePreferences;
      window.testSave = saveSettings;
    })();`, { ...sandbox, window: Object.assign(w, { ui }) });
    const deliver = data => handlers.message({ source: w, origin: 'https://voxalike.com', data: { channel: 'vxp-extension-storage-v1', from: 'extension', ...data } });
    if (preSave) { w.__VXP__.settings.gainDb = 7; w.__VXP__.settings.fx.pitch = 3; w.testSave(); }
    deliver({ event: 'ready' }); await tick();
    const read = outgoing.find(m => m.op === 'settings.get');
    if (fail) { deliver({ id: read.id, error: 'database unavailable' }); await tick(); return { w, warnings, outgoing, timers }; }
    // Popup changes language/theme after the initial snapshot was taken.
    deliver({ event: 'settings', values: { vxpTheme: 'rose', vxpLang: 'en' } });
    deliver({ id: read.id, result: { vxpTheme: 'cyan', vxpLang: 'ru', vxpSettings: { gainDb: 4, monitorVol: 0.2, fx: { pitch: 0, gain: 6 } } } });
    await tick();
    return { w, ui, outgoing, deliver, timers, warnings };
  }
  const booted = await boot();
  const mainStorage = booted.w.__VXP__.storage;
  const put = mainStorage.request('bg.put', { ...rec, blob: new Blob(['image bytes'], { type: 'image/png' }), thumb: new Blob(['thumb bytes'], { type: 'image/png' }) });
  await tick();
  const putWire = booted.outgoing.find(m => m.op === 'bg.put');
  assertJSON(putWire); assert.equal(putWire.args.blob.data, image.data); assert.equal(putWire.args.thumb.data, btoa('thumb bytes'));
  // Feed MAIN's actual wire payload through the isolated relay and host.
  await pageHandlers.message({ source: window, origin: 'https://voxalike.com', data: foreign(putWire) });
  booted.deliver(pageMessages.pop());
  assert.equal(await put, true);
  for (const op of ['bg.get', 'bg.list']) {
    const pending = mainStorage.request(op, op === 'bg.get' ? { id: rec.id } : undefined);
    await tick();
    const outgoing = booted.outgoing.filter(m => m.op === op).pop();
    assertJSON(outgoing);
    await pageHandlers.message({ source: window, origin: 'https://voxalike.com', data: foreign(outgoing) });
    const reply = pageMessages.pop(); assertJSON(reply);
    booted.deliver(reply);
    const result = await pending;
    const record = op === 'bg.list' ? result[0] : result;
    assert.ok(record.thumb instanceof Blob); assert.equal(await record.thumb.text(), 'thumb bytes');
    if (op === 'bg.get') { assert.ok(record.blob instanceof Blob); assert.equal(await record.blob.text(), 'image bytes'); }
    else assert.equal(record.blob, undefined);
  }
  const beforeInvalid = booted.outgoing.length;
  await assert.rejects(mainStorage.request('bg.put', { ...rec, blob: new Blob(['x']), thumb: new Blob([new Uint8Array(2 * 1024 * 1024 + 1)]) }), /Invalid image/);
  await assert.rejects(mainStorage.request('bg.put', { ...rec, blob: new Blob([new Uint8Array(40 * 1024 * 1024 + 1)]), thumb: null }), /Invalid image/);
  await assert.rejects(mainStorage.request('bg.put', { ...rec, blob: new ArrayBuffer(1) }), /Invalid image/);
  assert.equal(booted.outgoing.length, beforeInvalid, 'invalid/oversized binary must not cross to ISOLATED');
  console.log('PASS MAIN image codec: native Blob round trip through relay/host, metadata-only list, image limits');
  assert.equal(booted.w.__VXP__.settings.theme, 'rose');
  assert.equal(booted.w.__VXP__.settings.lang, 'en');
  assert.equal(booted.w.__VXP__.settings.gainDb, 4);
  assert.equal(booted.outgoing.filter(m => m.op === 'settings.set').length, 0, 'defaults/hydration must never seed storage');
  assert.equal(booted.ui.languages, 1);
  booted.deliver({ event: 'settings', values: { vxpLang: 'ru', vxpTheme: 'cyan' } });
  assert.equal(booted.ui.languages, 2, 'already mounted UI must be relocalized');
  assert.equal(booted.w.__VXP__.settings.theme, 'cyan');
  const malformed = booted.w.normalize({ fx: { eq: Array(6).fill(null), space: null, gain: NaN }, collapsed: [true], monitorVol: Infinity });
  assert.ok(malformed.fx.eq.every(b => b && typeof b.on === 'boolean'));
  assert.equal(malformed.fx.gain, 0); assert.equal(malformed.monitorVol, 0.8);
  booted.deliver({ event: 'settings', values: { vxpSettings: { gainDb: 8, fx: { eq: Array(6).fill(null) }, collapsed: null } } });
  assert.equal(booted.w.__VXP__.settings.gainDb, 8);
  assert.ok(booted.w.__VXP__.settings.fx.eq.every(b => b && typeof b.on === 'boolean'));
  booted.w.__VXP__.settings.monitorVol = 0.5; booted.w.testSave(); await tick();
  const runtimeSave = booted.outgoing.find(m => m.op === 'settings.patch');
  const runtimePatch = runtimeSave.args.vxpSettings;
  booted.deliver({ id: runtimeSave.id, result: true });
  assert.equal(runtimePatch.monitorVol, 0.5); assert.equal(runtimePatch.gainDb, undefined);
  assert.ok(booted.ui.gainUpdates >= 2);
  const early = await boot({ preSave: true });
  const saved = early.outgoing.find(m => m.op === 'settings.patch').args;
  assert.equal(saved.vxpSettings.gainDb, 7);
  assert.equal(saved.vxpSettings.fx.pitch, 3);
  assert.equal(saved.vxpSettings.fx.gain, undefined, 'patch must not send unrelated hydrated FX');
  assert.equal(saved.vxpSettings.monitorVol, undefined, 'patch must not send unrelated hydrated settings');
  assert.equal(saved.vxpTheme, undefined, 'audio save must not overwrite popup theme');
  const failed = await boot({ fail: true });
  assert.equal(failed.warnings.length, 1);
  assert.equal(failed.outgoing.filter(m => m.op === 'settings.set').length, 0);
  const timeout = booted.w.__VXP__.storage.request('settings.get'); await tick();
  const timeoutTimer = [...booted.timers.values()].find(t => t.ms === 60000);
  timeoutTimer.fn();
  await assert.rejects(timeout, /timeout/);
  const startup = await boot();
  // Ready timer has been cleared after the handshake; only bounded request timers remain.
  assert.equal([...startup.timers.values()].some(t => t.ms === 15000), false);
  console.log('PASS MAIN: no localStorage, no seed writes, early-save merge, popup hydration race, live language/theme, errors, request timeout');
  for (const name of ['src/vxp-main/bootstrap.js', 'src/vxp-bg.js', 'src/vxp-fx.js', 'src/vxp-room.js', 'src/vxp-denoise.src.js', 'src/vxp-lobby.js']) {
    assert.doesNotMatch(source(name), /localStorage\.(getItem|setItem)/, name);
  }
  assert.doesNotMatch(source('src/vxp-bg.js'), /bg\.migrated|finishMigration|settings\.seed/);
  const audioSource = source('src/vxp-main/game-audio.js');
  const monitorCode = audioSource.slice(audioSource.indexOf('  function updateMonitor('), audioSource.indexOf('  (function patchAudio()'));
  const monitorContext = { settings: { monitorSelf: true, monitorVol: 0.35 }, audioHook: { nodes: [] }, gainCalls: [] };
  vm.runInNewContext(`${monitorCode}
    updateMonitor({ recording: true, src: {}, ctx: { currentTime: 5 }, monitor: { gain: { setTargetAtTime: (...args) => gainCalls.push(args) } } });`, monitorContext);
  assert.equal(monitorContext.gainCalls[0][0], 0.35, 'incoming monitor volume must update an existing node');
  const bgSource = source('src/vxp-bg.js');
  const eventStart = bgSource.indexOf("      if (event === 'backgrounds') {");
  const eventEnd = bgSource.indexOf("      if (event !== 'settings'", eventStart);
  const invalidation = bgSource.slice(eventStart, eventEnd);
  const cacheSandbox = { revoked: [], scheduled: [] };
  vm.runInNewContext(`
    let backgroundRevision = 0, items = [{ id: 'same', added: 1, blob: 'old' }], shownId = 'same';
    const urls = new Map([['same', { full: 'old-url', thumb: 'old-thumb' }]]);
    let backgroundsReady = true, refreshTimer;
    function freeUrls(id) { revoked.push(urls.get(id)); urls.delete(id); }
    function clearTimeout() {}
    function setTimeout(fn) { scheduled.push(fn); }
    function changed(event) { ${invalidation} }
    changed('backgrounds');
    globalThis.result = { backgroundRevision, items, shownId, urlCount: urls.size };
  `, cacheSandbox);
  assert.equal(cacheSandbox.result.items.length, 0);
  assert.equal(cacheSandbox.result.shownId, '');
  assert.equal(cacheSandbox.result.urlCount, 0);
  assert.equal(cacheSandbox.revoked.length, 1);
  assert.equal(cacheSandbox.scheduled.length, 1);
  assert.equal(cacheSandbox.result.backgroundRevision, 1);
  // A replacement deliberately preserves both identity fields.
  await request('bg.put', { ...rec, blob: { ...image, data: btoa('replacement') } });
  assert.equal((await request('bg.get', { id: rec.id })).result.blob.data, btoa('replacement'));
  console.log('PASS same-id/same-added replacement invalidates blobs, object URLs and displayed selection');
  const sanitizer = text => text.slice(text.indexOf('  function normalizePreferences('), text.indexOf('\n  const cloneJ') > 0 ? text.indexOf('\n  const cloneJ') : text.indexOf('\n  function validate('));
  assert.equal(sanitizer(source('src/vxp-storage-host.js')), sanitizer(bootstrap), 'boundary/hydration sanitizer must stay identical');
  assert.doesNotMatch(source('src/vxp-bg.js').split('async function syncDir')[1].split('async function pickDir')[0], /dbDel\(/, 'folder sync must not prune global records');
  console.log('PASS source contract: no site preference reads/writes or background migration');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
