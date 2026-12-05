'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../src/vxp-mod-library.js'), 'utf8');
const context = vm.createContext({});
vm.runInContext(source.slice(source.indexOf('  const MB'), source.indexOf('  const init')) + '\nthis.utils = {sizeTier, summarize, matchRecord, compareCards};', context);
const { sizeTier, summarize, matchRecord, compareCards } = context.utils;
test('Downloads and unknown sizes stay above installed mods; installed sizes descend', () => {
  const entries = [
    { id: 'small', index: 0, bytes: 100 },
    { id: 'unknown', index: 1 },
    { id: 'large', index: 2, bytes: 600 },
    { id: 'download', index: 3, active: true },
    { id: 'unknown2', index: 4 },
    { id: 'equal', index: 5, bytes: 100 },
  ];
  assert.deepEqual(entries.sort(compareCards).map((entry) => entry.id),
    ['download', 'unknown', 'unknown2', 'large', 'small', 'equal']);
});
test('Decimal MB size tiers have unambiguous boundaries and include oversized mods', () => {
  for (const [size, tier] of [[0,'white'],[99.9,'white'],[100,'green'],[250,'yellow'],[400,'orange'],[600,'red'],[800,'red'],[1200,'red']]) {
    assert.equal(sizeTier(size * 1000000), tier);
  }
});
test('Current alias is not double counted and blob bytes are summed without reading data', () => {
  const record = { id: 'one', summary: { title: 'Example', workshopSlug: 'example' }, files: [{ blob: {size: 20} }, {blob: {size: 30}}] };
  const records = summarize([record, { ...record, key: 'current' }]);
  assert.equal(records.length, 1);
  assert.equal(records[0].bytes, 50);
  assert.equal(matchRecord(records, 'EXAMPLE', '').id, 'one');
  assert.equal(matchRecord(records, '', 'example').id, 'one');
  assert.equal(matchRecord([...records, {...records[0], id: 'two'}], '', 'example'), null);
});

test('Card background colors have their own opt-in switch and do not replace download progress', () => {
  const css = fs.readFileSync(path.join(__dirname, '../src/vxp-mod-library.css'), 'utf8');
  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  for (const tier of ['white', 'green', 'yellow', 'orange', 'red']) {
    const rule = rules.find(([, selector]) => selector.trim() === '[data-vxp-size-tier="' + tier + '"]');
    assert.ok(rule, 'Tier palette must also exist when edge colors are off: ' + tier);
    assert.match(rule[2], /--vxp-size-color:\s*#/);
  }
  const tint = rules.find(([, selector]) => selector.trim().startsWith(':root[data-vxp-mod-size-background-colors="on"]'));
  assert.ok(tint);
  assert.equal(tint[1].trim(), ':root[data-vxp-mod-size-background-colors="on"] .saved-pack-card[data-vxp-size-tier]');
  assert.match(tint[2], /background-color:\s*rgba\(9, 15, 24, var\(--vxp-mod-card-alpha, \.85\)\) !important/);
  assert.match(tint[2], /background-image:\s*linear-gradient/);
  assert.match(tint[2], /var\(--vxp-mod-card-tint, 7%\)/);
  assert.doesNotMatch(tint[2], /opacity:|content:|box-shadow:|border-left:/);
  assert.match(css, /:root:not\(\[data-vxp-mod-size-colors="off"\]\) \.saved-pack-card\[data-vxp-size-tier\] \{ border-left:/);
  assert.match(css, /\.saved-pack-card\.vxp-mod-downloading::before\s*\{[\s\S]*?var\(--vxp-mod-progress/);
});
