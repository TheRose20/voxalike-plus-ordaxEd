'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const flush = () => new Promise((resolve) => setImmediate(resolve));

function setup() {
  let card = null, replacements = 0;
  const detail = { title: 'Test' }, counts = { Role: 2 };
  const host = {
    isConnected: true,
    querySelector: () => card,
    append(next) { card = next; next.parentElement = host; },
  };
  const room = { status: 'lobby', lobbyPack: { packId: 'one' } };
  const context = vm.createContext({
    currentRoom: room, renderQueued: false, console, Date,
    installPackPicker() {}, installSettingsCapture() {},
    qsa: (selector) => selector === '.selected-pack-card' ? [host] : card ? [card] : [],
    libraryDetail: () => detail, lookup: () => Promise.resolve(detail),
    loadLineCounts: () => Promise.resolve(counts),
    infoCard() {
      return {
        parentElement: null,
        replaceWith(next) {
          replacements++;
          card = next;
          next.parentElement = host;
          this.parentElement = null;
        },
        remove() { card = null; this.parentElement = null; },
      };
    },
  });
  const source = fs.readFileSync(path.join(__dirname, '../src/vxp-lobby.js'), 'utf8');
  vm.runInContext(source.slice(source.indexOf('    function render()'), source.indexOf('    function scheduleRender()')), context);
  return { context, room, render: () => context.render(), get card() { return card; }, get replacements() { return replacements; } };
}

test('Room polling preserves the loaded preview DOM', async () => {
  const env = setup();
  env.render();
  await flush();
  const card = env.card;
  for (let i = 0; i < 20; i++) env.render();
  await flush();
  assert.equal(env.card, card);
  assert.equal(env.replacements, 1);
});

test('Delayed old lookup cannot replace the newly selected pack', async () => {
  const env = setup();
  let resolveOld;
  env.context.lookup = () => new Promise((resolve) => { resolveOld = resolve; });
  env.render();
  env.room.lobbyPack = { packId: 'two' };
  env.context.lookup = () => Promise.resolve({ title: 'New' });
  env.render();
  await flush();
  const card = env.card;
  resolveOld({ title: 'Old' });
  await flush();
  assert.equal(env.card, card);
  assert.equal(env.card._vxpDetail.title, 'New');
});
