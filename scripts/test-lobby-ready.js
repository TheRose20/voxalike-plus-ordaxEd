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
  const context = vm.createContext({
    qsa: () => [button], currentRoom: room, tr: (ru, en) => en,
    setTimeout: () => 1, clearTimeout() {}, queueMicrotask() {},
    document: { addEventListener(type, listener) { assert.equal(type, 'click'); click = listener; } },
  });
  const source = fs.readFileSync(path.join(__dirname, '../src/vxp-lobby.js'), 'utf8');
  const start = source.indexOf('    let readyAttempt = null;');
  const end = source.indexOf('    const SETTINGS_KEY', start);
  assert.ok(start !== -1 && end > start);
  vm.runInContext(source.slice(start, end) + '\nthis.controls = { syncReadyButtons, finish: () => finishReadyAttempt(readyAttempt) };', context);
  return {
    button, classes, attributes, styles, room,
    sync: context.controls.syncReadyButtons,
    finish: context.controls.finish,
    progress(value, unknown = false) { progress = value; indeterminate = unknown; },
    click() {
      let blocked = false;
      click({ target: { closest: () => button }, preventDefault() { blocked = true; }, stopImmediatePropagation() {} });
      return blocked;
    },
  };
}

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
