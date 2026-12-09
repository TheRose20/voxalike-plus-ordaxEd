'use strict';
// Exercise popup logic in its original lexical scope without a browser or npm.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../extension/popup.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../extension/popup.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../extension/popup.css'), 'utf8');
const host = fs.readFileSync(path.join(__dirname, '../src/vxp-storage-host.js'), 'utf8');
function between(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert(a >= 0 && b > a, `Missing source markers: ${start}, ${end}`);
  return source.slice(a, b);
}
function harness(firefox = false, tab = false) {
  let listener, messageListener, replyError, transportError;
  const preferences = {};
  const normalizeStart = host.indexOf('  function normalizePreferences(');
  const normalizeEnd = host.indexOf('\n  function validate(', normalizeStart);
  const normalize = vm.runInNewContext(host.slice(normalizeStart, normalizeEnd) + '\nnormalizePreferences');
  const calls = [], hints = [], openedTabs = [], blobs = new Map();
  const stored = new Map();
  const api = {
    tabs: { create(options) { openedTabs.push(options); return Promise.resolve(options); } },
    runtime: {
      getURL: path => 'moz-extension://test/' + path,
      onMessage: { addListener(fn) { messageListener = fn; } },
      sendMessage(message, callback) {
        calls.push(message);
        let result;
        if (message.op === 'bg.list') result = [...stored.values()].map(({ blob, ...record }) => record);
        if (message.op === 'bg.get') result = stored.get(message.args.id) || null;
        if (message.op === 'bg.put') { stored.set(message.args.id, message.args); result = true; }
        if (message.op === 'bg.delete') { stored.delete(message.args.id); result = true; }
        if (message.op === 'settings.set' && !replyError && !transportError) {
          const kinds = { vxpSettings: 'main', vxpBgSettings: 'bg', vxpFxSettings: 'fx', vxpLobbySettings: 'lobby' };
          for (const [key, value] of Object.entries(message.args)) preferences[key] = key in kinds ? normalize(value, kinds[key]) : value;
          result = true;
        }
        if (message.op === 'settings.get') result = { ...preferences };
        const reply = replyError ? { error: replyError } : { result };
        if (firefox) return transportError ? Promise.reject(new Error(transportError)) : Promise.resolve(reply);
        api.runtime.lastError = transportError ? { message: transportError } : null;
        callback(reply);
        api.runtime.lastError = null;
      }
    },
    storage: { onChanged: { addListener(fn) { listener = fn; } } }
  };
  const context = vm.createContext({
    ...(firefox ? { browser: api } : { chrome: api }),
    Blob, Uint8Array, atob, btoa, console, setInterval, clearInterval,
    navigator: { language: 'en-US', userAgent: firefox ? 'Firefox/161.0' : 'Chrome/145.0' },
    ...(tab ? { location: { search: '?view=tab', hash: '#gallery' }, URLSearchParams } : {}),
    crypto: { randomUUID: () => 'new-id' },
    BroadcastChannel: class { postMessage(message) { hints.push(message); } },
    URL: { createObjectURL(blob) { const key = `blob:${blobs.size}`; blobs.set(key, blob); return key; }, revokeObjectURL(key) { blobs.delete(key); } },
    matchMedia: () => ({ matches: true }),
    document: { getElementById: () => ({ classList: { toggle() {} } }), documentElement: { dataset: {}, style: { setProperty() {} } } }
  });
  const prefix = source.slice(0, source.indexOf("  register('settings', 'appearance'"));
  const validation = between('  function validateSettings(', "  register('settings', 'backup'");
  const onChanged = between('  api.storage.onChanged.addListener(', "  addEventListener('pagehide'");
  vm.runInContext(prefix + validation + '\n function render() {}\n' + onChanged + `
    globalThis.test = { KEYS, strings, themes, IMAGE_MIME, request, encodeImage, decodeWire, decodeImage,
      validateSettings, importSettings, exportSettings, bindImageDrop, uploadFiles, chooseFile, run, makeImage, putImages, refreshImages, exportImages, objectUrl, releaseUrls, mergeInitialSettings,
      setDropState: (loaded, working) => { ready = loaded; busy = working; },
      state: () => ({ values, records, busy, pendingImages }),
      broadcast: () => updates.onmessage(),
      startup: async () => { mergeInitialSettings(await storage('get', KEYS)); ready = true; applyTheme(); await refreshImages(); }
    };
  })();`, context);
  return { test: context.test, api, calls, hints, openedTabs, stored, blobs,
    message: message => messageListener(message), preferences,
    change: (changes, area = 'local') => listener(changes, area),
    fail: (reply, transport) => { replyError = reply; transportError = transport; } };
}
// Minimal DOM for exercising the real render/navigation handlers, not browser layout.
function navigationHarness() {
  const nodes = [];
  let document;
  class Node {
    constructor(tag) {
      this.tag = tag; this.children = []; this.attrs = {}; this.dataset = {}; this.style = {};
      this.listeners = {}; this.classList = { toggle() {} }; this.textContent = ''; nodes.push(this);
    }
    setAttribute(key, value) {
      this.attrs[key] = String(value);
      if (key === 'id') this.id = value;
      if (key.startsWith('data-')) this.dataset[key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = String(value);
      if (key === 'tabindex') this.tabIndex = Number(value);
    }
    getAttribute(key) {
      if (key.startsWith('data-')) return this.dataset[key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())];
      return this.attrs[key];
    }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
    dispatch(type, key) {
      const event = { key, prevented: false, preventDefault() { this.prevented = true; } };
      for (const handler of this.listeners[type] || []) handler(event);
      return event;
    }
    focus() { document.activeElement = this; }
    querySelectorAll(selector) {
      const matches = (node, part) => {
        if (part.startsWith('.')) return node.className?.split(' ').includes(part.slice(1));
        const attr = part.match(/^\[([^=\]]+)(?:="?([^"\]]+)"?)?\]$/);
        return attr ? node.getAttribute(attr[1]) !== undefined && (attr[2] === undefined || node.getAttribute(attr[1]) === attr[2]) : node.tag === part;
      };
      const found = [];
      const visit = node => {
        for (const child of node.children) if (child instanceof Node) {
          if (selector.split(',').some(part => matches(child, part))) found.push(child);
          visit(child);
        }
      };
      visit(this); return found;
    }
  }
  const root = new Node('html');
  const main = new Node('main'); root.append(main);
  function add(tag, attrs, parent = main) {
    const node = new Node(tag);
    for (const [key, value] of Object.entries(attrs)) key === 'class' ? node.className = value : node.setAttribute(key, value);
    parent.append(node); return node;
  }
  const outer = add('nav', { class: 'tabs' }, root);
  const settings = add('div', { id: 'panel-settings' });
  add('div', { id: 'panel-about' });
  add('p', { id: 'status' });
  const subnav = add('nav', { class: 'subnav', 'data-i18n-label': 'settings' }, settings);
  add('div', { id: 'settings-content' }, settings);
  for (const key of ['settings', 'about']) add('button', { id: `tab-${key}`, role: 'tab', 'aria-controls': `panel-${key}`, 'data-i18n': key }, outer);
  for (const key of ['general', 'gallery', 'backgroundAppearance', 'service']) add('button', {
    id: `category-${key}`, role: 'tab', 'data-category': key, 'data-i18n': key,
    'aria-controls': 'settings-content', 'aria-selected': String(key === 'general'), tabindex: key === 'general' ? '0' : '-1'
  }, subnav);
  document = {
    documentElement: root, activeElement: null, createElement: tag => new Node(tag),
    getElementById: id => nodes.find(node => node.id === id),
    querySelectorAll(selector) {
      const descendant = selector.match(/^(\.[\w-]+) (.+)$/);
      if (descendant) return root.querySelectorAll(descendant[1]).flatMap(node => node.querySelectorAll(descendant[2]));
      return root.querySelectorAll(selector);
    },
    querySelector(selector) { return this.querySelectorAll(selector)[0]; }
  };
  const context = vm.createContext({ document, navigator: { language: 'en' },
    chrome: { runtime: { getManifest: () => ({ version: '1.0.0' }) } },
    BroadcastChannel: class {}, URL: { revokeObjectURL() {} }, console
  });
  vm.runInContext(source.slice(0, source.indexOf('  api.storage.onChanged.addListener(')) + `
    ready = true;
    globalThis.test = { render, run, activateTab, activateCategory,
      language: value => { values.vxpLang = value; render(); },
      selected: () => selectedCategory };
  })();`, context);
  return { ...context.test, document, main, outer, subnav };
}
async function testNavigation() {
  const h = navigationHarness(); h.render();
  const content = h.document.getElementById('settings-content');
  const titles = () => content.querySelectorAll('h2').map(node => node.children.join(''));
  const tabs = h.subnav.querySelectorAll('[role=tab]');
  assert.deepEqual(titles(), ['Appearance & language']);
  const colorInputs = content.querySelectorAll('input');
  assert.equal(colorInputs.length, 2);
  assert.equal(colorInputs[0].checked, true);
  assert.equal(colorInputs[1].checked, false);
  assert.equal(content.querySelectorAll('label')[2].children[1].children[0], 'Mod size background colors');
  for (const [index, expected] of [[1, ['Custom backgrounds']], [2, ['Background appearance']], [3, ['Backup', 'Extension updates']]]) {
    tabs[index].dispatch('click');
    assert.deepEqual(titles(), expected);
    assert.equal(content.getAttribute('aria-labelledby'), tabs[index].id);
    tabs.forEach((tab, i) => {
      assert.equal(tab.getAttribute('aria-selected'), String(i === index));
      assert.equal(tab.tabIndex, i === index ? 0 : -1);
    });
    h.render(); assert.deepEqual(titles(), expected, 'Rerender retains category');
  }
  for (const [from, key, to] of [[3, 'ArrowRight', 0], [0, 'ArrowLeft', 3], [3, 'Home', 0], [0, 'End', 3]]) {
    assert(tabs[from].dispatch('keydown', key).prevented);
    assert.equal(h.document.activeElement, tabs[to]);
    assert.equal(h.selected(), tabs[to].dataset.category);
  }
  h.outer.querySelectorAll('[role=tab]')[0].dispatch('keydown', 'ArrowRight');
  assert.equal(h.document.getElementById('panel-settings').hidden, true);
  assert.equal(h.document.getElementById('panel-about').hidden, false);
  h.activateTab(0);
  assert.equal(h.selected(), 'service', 'Outer tabs do not reset category');
  h.language('ru'); assert.deepEqual(titles(), ['Резервная копия', 'Обновление расширения']);
  assert.equal(tabs[3].textContent, 'Сервис');
  assert.equal(h.subnav.getAttribute('aria-label'), 'Настройки');
  h.activateCategory(2);
  const slider = content.querySelectorAll('input')[0]; slider.focus();
  const focusKey = slider.dataset.focusKey;
  h.render();
  assert.equal(h.document.activeElement.dataset.focusKey, focusKey);
  assert.notEqual(h.document.activeElement, slider, 'Focus restored onto rerendered control');
  await h.run(async () => {});
  assert.equal(h.document.activeElement.dataset.focusKey, focusKey, 'Async operation preserves control focus');
  assert.equal(h.selected(), 'backgroundAppearance');
  assert.equal(content.querySelectorAll('input').length, 7, 'Background and workshop sliders remain available');
  h.main.scrollTop = 100; h.activateCategory(1);
  assert.equal(h.main.scrollTop, 0);
}
function testLayoutRules() {
  const rule = selector => {
    const block = css.split('}').find(block => block.slice(0, block.indexOf('{')).trim() === selector);
    assert(block, `Missing CSS rule ${selector}`); return block.slice(block.indexOf('{') + 1);
  };
  assert.match(rule(':root'), /width:600px/);
  assert.match(rule(':root'), /max-height:600px/);
  for (const selector of [':root', 'body']) {
    assert.match(rule(selector), /(?:^|;)width:600px/);
    assert.match(rule(selector), /min-width:600px/);
    assert.match(rule(selector), /max-width:600px/);
  }
  assert.match(rule('.field'), /grid-template-columns:minmax\(0,1fr\)/);
  assert.match(rule('.range-label>span'), /min-width:0/);
  assert.match(rule('.range-label>span'), /overflow-wrap:anywhere/);
  assert.match(rule('.range-label output'), /flex:0 0 auto/);
  assert.match(rule('input[type=range]'), /max-width:100%/);
  assert.match(rule('main'), /width:100%/);
  assert.match(rule('body'), /max-height:600px/);
  assert.match(rule('body'), /display:flex;flex-direction:column/);
  assert(!/\b\d*(?:d?vw|vi)\b/.test(css), 'No viewport-width feedback clamp');
  for (const declaration of ['min-height:0', 'overflow-y:auto', 'overflow-x:hidden']) assert(rule('main').includes(declaration));
  assert.match(rule('.header'), /flex-shrink:0/);
  for (const selector of ['.themes', '.gallery', '.links', '.subnav']) assert.match(rule(selector), /minmax\(0,1fr\)/);
  assert.match(rule('.pick'), /aspect-ratio:16\/9/);
  assert.match(rule('.pick img'), /height:100%/);
  assert.match(rule('.tile-delete'), /position:absolute/);
  assert(!source.includes('tile-footer'), 'No metadata footer beneath background previews');
  assert(!/overflow|max-height/.test(rule('.gallery')), 'Gallery uses main scrolling rather than a nested scroller');
  for (const key of ['general', 'gallery', 'backgroundAppearance', 'service']) assert(html.includes(`data-category="${key}"`));
  assert.match(source, /voxalikeDiscord: \['Официальный Discord Voxalike', 'Official Voxalike Discord'\]/);
  assert.match(source, /link\(t\('voxalikeDiscord'\), 'https:\/\/discord\.gg\/qE3AkPGH2E'\)/);
}
async function main() {
  await testNavigation(); testLayoutRules();
  {
    const h = harness(true), handlers = {}, dropped = [];
    let highlighted = false;
    const zone = { addEventListener(type, fn) { handlers[type] = fn; }, classList: { toggle(key, value) { highlighted = value; } } };
    h.test.bindImageDrop(zone, files => dropped.push(files));
    const file = new Blob(['test'], { type: 'image/png' });
    const event = (types = ['Files'], files = [file]) => ({
      dataTransfer: { types, files }, prevented: false, stopped: false,
      preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }
    });
    h.test.setDropState(true, false);
    handlers.dragenter(event()); handlers.dragenter(event());
    handlers.dragleave(event()); assert.equal(highlighted, true, 'Nested children must not clear highlight');
    const over = event(); handlers.dragover(over); assert.equal(over.dataTransfer.dropEffect, 'copy');
    const drop = event(); handlers.drop(drop);
    assert(drop.prevented && drop.stopped); assert.equal(highlighted, false);
    assert.equal(dropped.length, 1); assert.equal(dropped[0][0], file);
    const link = event(['text/uri-list'], []); handlers.drop(link);
    assert(link.prevented); assert.equal(dropped.length, 1, 'URLs must not be loaded or fetched');
    h.test.setDropState(true, true); handlers.drop(event());
    assert.equal(dropped.length, 1, 'Busy uploads reject new drops');
    h.test.setDropState(false, false); handlers.drop(event());
    assert.equal(dropped.length, 1, 'Uninitialized storage rejects drops');
  }
  for (const [firefox, tab] of [[false, false], [true, false], [true, true]]) {
    const h = harness(firefox, tab);
    let clicks = 0;
    const input = { click() { clicks++; } };
    h.test.chooseFile(input, 'gallery');
    h.test.chooseFile(input, 'service');
    if (firefox && !tab) {
      assert.equal(clicks, 0, 'Firefox popup must not open a native file dialog');
      assert.deepEqual(h.openedTabs.map(x => x.url), ['moz-extension://test/popup.html?view=tab#gallery', 'moz-extension://test/popup.html?view=tab#service']);
    } else {
      assert.equal(clicks, 2, 'Chromium popup and persistent Firefox tab retain direct file pickers');
      assert.equal(h.openedTabs.length, 0);
    }
  }
  for (const firefox of [false, true]) {
    const h = harness(firefox), t = h.test;
    const original = new Blob(['image-bytes'], { type: 'image/png' });
    const wire = await t.encodeImage(original);
    assert.deepEqual(JSON.parse(JSON.stringify(wire)), { type: 'image/png', data: btoa('image-bytes') });
    assert.equal(await t.decodeWire(wire).text(), 'image-bytes');
    const item = { id: 'one', name: 'One', blob: original, thumb: original, w: 10, h: 20, added: 1, src: 'upload' };
    await t.putImages([item]);
    assert.deepEqual(h.calls.map(c => c.op), ['bg.put', 'bg.list']);
    assert(h.calls.every(c => c.type === 'vxp-storage-request'));
    assert.equal(typeof h.calls[0].args.blob.data, 'string');
    assert.equal(t.state().records[0].blob, undefined, 'Gallery must not retain full image');
    assert.equal(await t.state().records[0].thumb.text(), 'image-bytes');
    assert.deepEqual(h.hints, ['changed']);
    const full = await t.request('bg.get', { id: 'one' });
    assert.equal(await t.decodeWire(full.blob).text(), 'image-bytes');
    h.stored.set('two', { ...h.stored.get('one'), id: 'two', name: 'Two' });
    const start = h.calls.length;
    const exported = await t.exportImages();
    assert.deepEqual(h.calls.slice(start).map(c => c.op), ['bg.list', 'bg.get', 'bg.get']);
    assert.equal(exported.length, 2);
    assert.equal(await t.decodeImage(exported[1].data).text(), 'image-bytes');
    await t.request('bg.delete', { id: 'two' });
    await t.request('bg.delete', { id: 'one' });
    await t.refreshImages(); assert.equal(t.state().records.length, 0);
    h.fail('Backend rejected'); await assert.rejects(t.request('bg.list'), /Backend rejected/);
    h.fail(null, 'Channel closed'); await assert.rejects(t.request('bg.list'), /Channel closed/);
    h.fail(null, null);
    // Simulate an initial get snapshot captured before onChanged, returned afterwards.
    let finish;
    if (firefox) h.api.storage.local = { get: () => new Promise(resolve => { finish = resolve; }) };
    else h.api.storage.local = { get: (_keys, callback) => { finish = callback; } };
    const startup = t.startup();
    h.change({ vxpTheme: { newValue: 'light' }, vxpLang: { newValue: 'en' }, vxpModSizeBackgroundColors: { newValue: true }, vxpFxSettings: { newValue: { mix: 42 } }, vxpLobbySettings: { newValue: undefined } });
    h.change({ vxpTheme: { newValue: 'gold' } }, 'sync');
    finish({ vxpTheme: 'ordax', vxpLang: 'ru', vxpModSizeColors: false, vxpModSizeBackgroundColors: false, vxpFxSettings: { mix: 0 }, vxpLobbySettings: { old: true } });
    await startup;
    const state = t.state().values;
    assert.equal(state.vxpTheme, 'light'); assert.equal(state.vxpLang, 'en');
    assert.equal(state.vxpModSizeColors, false); assert.equal(state.vxpFxSettings.mix, 42);
    assert.equal(state.vxpLobbySettings, undefined, 'Deletion events must also beat startup snapshot');
    assert.equal(state.vxpModSizeBackgroundColors, true, 'Live background toggle beats stale startup snapshot independently');
    h.change({ vxpModSizeBackgroundColors: { newValue: undefined } });
    assert.equal(state.vxpModSizeBackgroundColors, undefined);
    t.objectUrl(original); assert.equal(h.blobs.size, 1); t.releaseUrls(); assert.equal(h.blobs.size, 0);
    // Runtime notifications refresh when idle, ignore unrelated events, and coalesce when busy.
    let before = h.calls.length;
    assert.equal(h.message({ type: 'other', event: 'backgrounds' }), false);
    h.message({ type: 'vxp-storage-event', event: 'settings' });
    assert.equal(h.calls.length, before);
    h.stored.set('external', { ...h.calls[0].args, id: 'external' });
    assert.equal(h.message({ type: 'vxp-storage-event', event: 'backgrounds' }), false);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(t.state().records[0].id, 'external');
    assert.equal(h.calls.length, before + 1);
    let release;
    const task = t.run(() => new Promise(resolve => { release = resolve; }));
    before = h.calls.length;
    h.message({ type: 'vxp-storage-event', event: 'backgrounds' });
    h.message({ type: 'vxp-storage-event', event: 'backgrounds' });
    t.broadcast();
    assert.equal(t.state().pendingImages, true); assert.equal(h.calls.length, before);
    release(); await task;
    assert.equal(h.calls.length, before + 1); assert.equal(t.state().pendingImages, false);
    h.api.storage.local.get = firefox ? async () => ({ ...h.preferences }) : (_keys, callback) => callback({ ...h.preferences });
    assert.equal((await t.exportSettings()).vxpModSizeBackgroundColors, false, 'Missing export key defaults OFF');
    for (const enabled of [true, false]) {
      await t.importSettings({ vxpModSizeColors: !enabled, vxpModSizeBackgroundColors: enabled });
      const exportedSettings = JSON.parse(JSON.stringify(await t.exportSettings()));
      await t.importSettings({ vxpModSizeBackgroundColors: !enabled });
      await t.importSettings(exportedSettings);
      assert.equal(t.state().values.vxpModSizeBackgroundColors, enabled);
      assert.equal(t.state().values.vxpModSizeColors, !enabled);
    }
    await t.importSettings({ vxpModSizeBackgroundColors: true });
    await t.importSettings({ vxpTheme: 'cyan' });
    assert.equal(h.preferences.vxpModSizeBackgroundColors, false, 'Older backups reset background colors OFF');
    // Use the actual backend sanitizer: null EQ bands must never be stored as-is.
    const malformed = { vxpSettings: { gainDb: 99, fx: { eq: Array(6).fill(null) } }, vxpLobbySettings: { mode: 'new' } };
    h.preferences.vxpSettings = { collapsed: { old: true }, gainDb: -10 };
    h.preferences.vxpLobbySettings = { mode: 'old', assignment: 'old' };
    before = h.calls.length;
    await t.importSettings(malformed);
    assert.deepEqual(h.calls.slice(before).map(c => c.op), ['settings.set', 'settings.get']);
    assert.equal(h.preferences.vxpSettings.gainDb, 12);
    assert(h.preferences.vxpSettings.fx.eq.every(band => band && typeof band.f === 'number'));
    assert.equal(h.preferences.vxpSettings.collapsed.old, undefined, 'Import replaces objects rather than patching');
    assert.equal(h.preferences.vxpLobbySettings.assignment, '');
    assert.equal(t.state().values.vxpSettings.fx.eq[0].f, 80);
    assert.equal(malformed.vxpSettings.fx.eq[0], null, 'Raw import must not be adopted in popup state');
    h.fail('Rejected settings');
    await assert.rejects(t.importSettings({ vxpSettings: {} }), /Rejected settings/);
    h.fail(null, null);
    await t.importSettings({ vxpTheme: 'cyan' });
    assert.equal(t.state().values.vxpTheme, 'cyan', 'Write queue recovers after rejected import');
  }
  const { test: t } = harness();
  const valid = { vxpTheme: 'rainbow', vxpLang: 'auto', vxpModSizeColors: true, vxpModSizeBackgroundColors: false,
    vxpSettings: {}, vxpFxSettings: { mix: 50 }, vxpLobbySettings: { expanded: true },
    vxpBgSettings: { enabled: false, current: '', currentName: '', mode: 'fit', dim: 90, blur: 24, workshop: { hero: 100 } } };
  assert.equal(t.validateSettings(valid), valid);
  for (const bad of [{ extra: 1 }, { vxpTheme: 'bad' }, { vxpLang: 'fr' }, { vxpModSizeColors: 1 },
    { vxpFxSettings: [] }, { vxpLobbySettings: null }, { vxpFxSettings: { big: 'x'.repeat(262144) } },
    { vxpLobbySettings: { big: 'x'.repeat(262144) } }, { vxpBgSettings: { blur: 25 } },
    { vxpBgSettings: { workshop: { panels: -1 } } }, { vxpBgSettings: { current: 3 } }]) {
    assert.throws(() => t.validateSettings(bad), /invalidBackup/);
  }
  for (const key of ['vxpModSizeColors', 'vxpModSizeBackgroundColors']) {
    for (const value of [undefined, null, 0, 1, 'true', 'false', [], {}]) assert.throws(() => t.validateSettings({ [key]: value }), /invalidBackup/);
  }
  assert.deepEqual([...t.strings.backgroundColors], ['Цвет фона модов по размеру', 'Mod size background colors']);
  const backendKeys = JSON.parse(host.match(/const keys = (\[[^;]+\]);/)[1].replace(/'/g, '"'));
  assert.deepEqual([...t.KEYS].sort(), backendKeys.sort());
  const backendMime = host.match(/!\/(\^image[^\n]+?)\/i\.test\(value.type\)/)[1];
  assert.equal(t.IMAGE_MIME.source, backendMime);
  for (const mime of ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif', 'image/bmp', 'image/x-ms-bmp']) {
    assert(t.IMAGE_MIME.test(mime)); assert.equal(t.decodeImage(`data:${mime};base64,YQ==`).type, mime);
  }
  for (const mime of ['image/svg+xml', 'image/tiff', 'text/plain']) {
    assert.throws(() => t.decodeImage(`data:${mime};base64,YQ==`), /invalidBackup/);
    await assert.rejects(t.makeImage(new Blob(['a'], { type: mime }), 'test'), /invalidImage/);
  }
  assert.throws(() => t.decodeImage('data:image/png;base64,!!'), /invalidBackup/);
  assert.throws(() => t.decodeWire({ type: 'image/png', data: 'YWI=' }, 1), /invalidImage/);
  assert.throws(() => t.decodeWire({ type: 'image/png', data: '' }), /invalidImage/);
  for (const [key, pair] of Object.entries(t.strings)) {
    assert.equal(pair.length, 2, key); assert(pair.every(x => typeof x === 'string' && x.length), key);
  }
  assert(html.includes('href="popup.css"')); assert(!html.includes('<style>'));
  assert(fs.statSync(path.join(__dirname, '../extension/popup.css')).size > 0);
  assert(!source.includes('indexedDB'), 'Image operations must use the backend');
  assert(source.includes("request('bg.get', { id: item.id })"), 'Export fetches full images lazily');
  assert(source.includes('await putImages(items); await importSettings(settings);'), 'Import UI must use backend sanitation after images');
  console.log('PASS popup: Chrome/Firefox runtime CRUD, runtime/BC refresh & busy coalescing, sanitized replacement imports, lazy images, startup race/deletions, URL cleanup, backup validation, backend MIME parity, RU/EN, category rendering/navigation/focus and popup sizing CSS');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
