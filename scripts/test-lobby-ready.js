'use strict';

// Run: node --test scripts/test-lobby-ready.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup() {
  const classes = new Set(['action-button']);
  const attributes = new Map(), styles = new Map();
  let progress = null, indeterminate = false, click;
  const button = {
    disabled: false,
    classList: {
      contains: (name) => classes.has(name),
      toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); },
    },
    style: {
      getPropertyValue: (name) => styles.get(name) || '',
      setProperty: (name, value) => styles.set(name, value),
      removeProperty: (name) => styles.delete(name),
    },
    getAttribute: (name) => attributes.get(name),
    setAttribute: (name, value) => attributes.set(name, value),
    hasAttribute: (name) => attributes.has(name),
    removeAttribute: (name) => attributes.delete(name),
    querySelector: () => progress === null ? null : {
      classList: { contains: () => indeterminate },
      style: { getPropertyValue: () => progress },
    },
  };
  const room = { roomId: 'room', status: 'lobby', lobbyPack: { packId: 'one' } };
  const writes = [];
  let hydrate;
  const preferences = new Promise((resolve) => { hydrate = resolve; });
  const window = { __VXP__: {
    settings: { lang: 'auto' },
    storage: {
      preference(key) { assert.equal(key, 'vxpLobbySettings'); return preferences; },
      request(op, args) {
        assert.equal(op, 'settings.set');
        writes.push(JSON.parse(JSON.stringify(args)));
        return Promise.resolve();
      },
    },
  } };
  const document = {
    documentElement: { lang: 'en' },
    addEventListener(type, listener) { assert.equal(type, 'click'); click = listener; },
  };
  const context = vm.createContext({
    window, document,
    qsa: () => [button], currentRoom: room,
    tr: (ru, en) => window.__VXP__.settings.lang === 'ru' ? ru : en,
    setTimeout: () => 1, clearTimeout() {}, queueMicrotask() {},
    setInterval() {},
  });
  const source = fs.readFileSync(path.join(__dirname, '../src/vxp-lobby.js'), 'utf8');
  const start = source.indexOf('    let readyAttempt = null;');
  const end = source.indexOf('    const roomSettingControls =', start);
  assert.ok(start !== -1 && end > start, 'Ready/settings source boundaries must exist');
  vm.runInContext(source.slice(start, end) + '\nthis.controls = { syncReadyButtons, loadSettings, saveSettings, finish: () => finishReadyAttempt(readyAttempt), status: (value) => { installStatus = value; syncReadyButtons(); } };', context);
  return {
    button, classes, attributes, styles, room, window, document,
    writes,
    async hydrate(values) { hydrate(values); await preferences; },
    loadSettings: () => JSON.parse(JSON.stringify(context.controls.loadSettings())),
    saveSettings: context.controls.saveSettings,
    sync: context.controls.syncReadyButtons,
    finish: context.controls.finish,
    status: context.controls.status,
    progress(value, unknown = false) { progress = value; indeterminate = unknown; },
    click() {
      let blocked = false;
      click({ target: { closest: () => button }, preventDefault() { blocked = true; }, stopImmediatePropagation() {} });
      return blocked;
    },
  };
}

test('Lobby preferences hydrate from extension storage and subsequent edits persist there', async () => {
  const env = setup();
  assert.deepEqual(env.loadSettings(), {});
  await env.hydrate({ mode: 'Classic', playerLimit: '8', reRecords: false });
  assert.deepEqual(env.loadSettings(), { mode: 'Classic', playerLimit: '8', reRecords: false });
  assert.deepEqual(env.writes, []);
  env.saveSettings({ ...env.loadSettings(), reRecords: true });
  assert.deepEqual(env.writes, [{ vxpLobbySettings: { mode: 'Classic', playerLimit: '8', reRecords: true } }]);
});

test('Edits before extension hydration override its snapshot without losing untouched preferences', async () => {
  const env = setup();
  env.saveSettings({ playerLimit: '6' });
  env.saveSettings({ ...env.loadSettings(), reRecords: false });
  assert.deepEqual(env.loadSettings(), { playerLimit: '6', reRecords: false });
  assert.deepEqual(env.writes, []);
  await env.hydrate({ mode: 'Classic', playerLimit: '8', reRecords: true });
  const expected = { mode: 'Classic', playerLimit: '6', reRecords: false };
  assert.deepEqual(env.loadSettings(), expected);
  assert.deepEqual(env.writes, [{ vxpLobbySettings: expected }]);
});

test('Ready labels follow the site in Auto and respect explicit mod language', () => {
  const env = setup();
  env.document.documentElement.lang = 'ru';
  env.status(false);
  assert.equal(env.attributes.get('data-vxp-install-status'), 'Мод не установлен');
  env.status(true);
  assert.equal(env.attributes.get('data-vxp-install-status'), 'Мод установлен');
  env.document.documentElement.lang = 'en';
  env.sync();
  assert.equal(env.attributes.get('data-vxp-install-status'), 'Mod installed');
  env.window.__VXP__.settings.lang = 'ru';
  env.sync();
  assert.equal(env.attributes.get('data-vxp-install-status'), 'Мод установлен');
  env.window.__VXP__.settings.lang = 'en';
  env.document.documentElement.lang = 'ru';
  env.sync();
  assert.equal(env.attributes.get('data-vxp-install-status'), 'Mod installed');
  env.window.__VXP__.settings.lang = 'auto';
  env.click();
  env.sync();
  assert.equal(env.attributes.get('data-vxp-ready-label'), 'Подготовка мода…');
  env.document.documentElement.lang = 'en';
  env.sync();
  assert.equal(env.attributes.get('data-vxp-ready-label'), 'Preparing mod…');
});

test('Installation status colors the button and is hidden during preparation', () => {
  const env = setup();
  env.status(false);
  assert.ok(env.classes.has('vxp-ready-missing'));
  assert.equal(env.attributes.get('data-vxp-install-status'), 'Mod not installed');
  env.status(true);
  assert.ok(env.classes.has('vxp-ready-installed'));
  assert.equal(env.classes.has('vxp-ready-missing'), false);
  assert.equal(env.attributes.get('data-vxp-install-status'), 'Mod installed');
  env.click();
  env.sync();
  assert.equal(env.classes.has('vxp-ready-installed'), false);
  assert.equal(env.attributes.has('data-vxp-install-status'), false);
  env.finish();
  env.status(null);
  assert.equal(env.attributes.has('data-vxp-install-status'), false);
});

test('First click reaches the site, repeated clicks are blocked without changing disabled', () => {
  const env = setup();
  assert.equal(env.click(), false);
  assert.equal(env.click(), true);
  env.sync();
  assert.ok(env.classes.has('vxp-ready-preparing'));
  assert.equal(env.attributes.get('aria-busy'), 'true');
  assert.equal(env.button.disabled, false);
  env.finish();
  assert.equal(env.attributes.has('aria-disabled'), false);
  assert.equal(env.classes.has('vxp-ready-preparing'), false);
  assert.equal(env.click(), false);
});

test('Cancel Ready is not intercepted', () => {
  const env = setup();
  env.classes.delete('action-button');
  env.classes.add('ghost-button');
  assert.equal(env.click(), false);
  assert.equal(env.click(), false);
  env.sync();
  assert.equal(env.classes.has('vxp-ready-preparing'), false);
});

test('Native progress is clamped; unknown progress never fabricates a percentage', () => {
  const env = setup();
  env.classes.add('installing-button');
  env.progress('41%');
  env.sync();
  assert.equal(env.styles.get('--vxp-ready-progress'), '41%');
  env.progress('120%');
  env.sync();
  assert.equal(env.styles.get('--vxp-ready-progress'), '100%');
  env.progress('0%', true);
  env.sync();
  assert.equal(env.styles.has('--vxp-ready-progress'), false);
  assert.ok(env.classes.has('vxp-ready-indeterminate'));
});

test('Changing the selected pack releases the preparation guard', () => {
  const env = setup();
  env.click();
  env.room.lobbyPack.packId = 'two';
  env.sync();
  assert.equal(env.classes.has('vxp-ready-preparing'), false);
  assert.equal(env.click(), false);
});

test('Installation ending releases the guard when no request is pending', () => {
  const env = setup();
  env.click();
  env.classes.add('installing-button');
  env.sync();
  env.classes.delete('installing-button');
  env.sync();
  assert.equal(env.classes.has('vxp-ready-preparing'), false);
});
