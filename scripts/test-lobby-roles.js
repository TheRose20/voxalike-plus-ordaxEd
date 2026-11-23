'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../src/vxp-lobby-roles.js'), 'utf8');
function setup() {
  const stage = { closest: () => round };
  const round = { insertBefore(node, before) { this.node = node; this.before = before; } };
  const context = vm.createContext({
    text: (value) => String(value == null ? '' : value),
    tr: (ru, en) => en,
    document: { querySelector: () => stage },
    h: (tag, attrs, ...children) => ({ tag, attrs, children }),
  });
  vm.runInContext(source.slice(source.indexOf('    function buildPlayerSummary'), source.indexOf('    function render()')), context);
  return { context, stage, round };
}
test('Player panel mounts outside role stage as its preceding sibling', () => {
  const env = setup();
  const node = {};
  env.context.mount(node);
  assert.equal(env.round.node, node);
  assert.equal(env.round.before, env.stage);
});
test('Summary includes players with no claims and sums claimed lines', () => {
  const { context } = setup();
  const entries = context.buildPlayerSummary({
    players: [{ id: 'one', name: 'One' }, { id: 'two', name: 'Two' }],
    roleClaims: [{ playerId: 'one', role: 'Role' }],
  }, { byRole: { Role: 7 } });
  assert.equal(entries.length, 2);
  assert.equal(entries[0].lines, 7);
  assert.equal(entries[1].roles.length, 0);
  const row = context.playerRow(entries[1], false);
  assert.equal(row.children[1].children[0], '0/0');
  assert.equal(row.children[2].children[0], 'No roles selected yet');
});
