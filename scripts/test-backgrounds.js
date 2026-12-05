'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../src/vxp-bg.js'), 'utf8');
const scanStart = source.indexOf('    function scan() {');
const scanEnd = source.indexOf('    try { new MutationObserver', scanStart);
assert.ok(scanStart >= 0 && scanEnd > scanStart);

function createScanner() {
  const classes = new Set();
  const properties = new Map();
  const st = { enabled: true, ui: 0, blur: 0 };
  const context = vm.createContext({
    st,
    shownId: 'test-background',
    marked: new WeakSet(),
    innerWidth: 1280,
    innerHeight: 720,
    document: {
      documentElement: {
        style: { setProperty: (key, value) => properties.set(key, value) },
        classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name) },
      },
      body: null,
      querySelectorAll: () => [],
      elementsFromPoint: () => [],
    },
    getComputedStyle: () => ({ content: 'none' }),
  });
  vm.runInContext(source.slice(scanStart, scanEnd) + '\nthis.scan = scan;', context);
  return { context, st, classes, properties, scan: context.scan };
}

test('Transparency alone does not enable panel blur', () => {
  const { st, classes, properties, scan } = createScanner();
  st.ui = 56;
  scan();
  assert.ok(classes.has('vxp-bgglass'));
  assert.ok(!classes.has('vxp-bgblur'));
  assert.equal(properties.get('--vxp-bgblur'), '0px');
  assert.ok(Math.abs(Number(properties.get('--vxp-bgk')) - 0.44) < 1e-10);
});

test('Panel blur follows the blur setting and resets when backgrounds are inactive', () => {
  const { context, st, classes, scan } = createScanner();
  for (const [enabled, shownId, ui, blur, glass, blurred] of [
    [true, 'test-background', 0, 22, true, true],
    [true, 'test-background', 56, 0, true, false],
    [true, 'test-background', 0, 0, false, false],
    [true, 'test-background', 56, 22, true, true],
    [false, 'test-background', 56, 22, false, false],
    [true, '', 56, 22, false, false],
  ]) {
    Object.assign(st, { enabled, ui, blur });
    context.shownId = shownId;
    scan();
    assert.equal(classes.has('vxp-bgglass'), glass);
    assert.equal(classes.has('vxp-bgblur'), blurred);
  }
});

test('Panel CSS defaults to no backdrop filter and excludes the account topbar from blur', () => {
  assert.match(source, /html\.vxp-bgglass \[data-vxp-pn\]\{-webkit-backdrop-filter:none;backdrop-filter:none\}/);
  assert.match(source, /html\.vxp-bgblur \[data-vxp-pn\]:not\(\.game-topbar\)\{-webkit-backdrop-filter:blur\(var\(--vxp-bgblur,0px\)\);backdrop-filter:blur\(var\(--vxp-bgblur,0px\)\)\}/);
  assert.doesNotMatch(source, /html\.vxp-bgglass \[data-vxp-pn\]\{[^}]*backdrop-filter:blur/);
});

test('Both scan passes leave the shared main-menu surface and its children untouched', () => {
  const { context, scan } = createScanner();
  const oursStart = source.indexOf('    const ours =');
  const oursEnd = source.indexOf('\n', oursStart);
  assert.ok(oursStart >= 0 && oursEnd > oursStart);
  vm.runInContext(source.slice(oursStart, oursEnd), context);
  let measurements = 0;
  const makeElement = (tagName) => ({
    tagName,
    closest: (selector) => selector.includes('.menu-stage .menu-actions') ? menu : null,
    getBoundingClientRect: () => { measurements++; return { width: 800, height: 500 }; },
  });
  const menu = makeElement('DIV');
  const child = makeElement('SPAN');
  context.document.body = { querySelectorAll: () => [menu, child] };
  context.document.elementsFromPoint = () => [menu, child];
  scan();
  assert.equal(measurements, 0);
});

const menuCSS = source.slice(source.indexOf('/* Main-menu glass'), source.indexOf('html.vxp-bgon header.hero.workshop-hero{')).replace(/\/\*[\s\S]*?\*\//g, '');

test('Main-menu styling is scoped to active custom backgrounds and keeps balanced CSS functions', () => {
  assert.ok(menuCSS.length > 0);
  for (const [, selectors, declarations] of menuCSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const selector of selectors.split(',')) {
      assert.match(selector.trim(), /^html\.vxp-bg(on|blur) \.menu-stage \.menu-actions/);
    }
    let depth = 0;
    for (const char of declarations) {
      if (char === '(') depth++;
      if (char === ')') depth--;
      assert.ok(depth >= 0, declarations);
    }
    assert.equal(depth, 0, declarations);
  }
});

test('Main-menu CSS has one optional blur surface, keyboard focus and reduced-motion support', () => {
  assert.match(menuCSS, /html\.vxp-bgblur \.menu-stage \.menu-actions\{[^}]*backdrop-filter:blur\(var\(--vxp-bgblur\)\)/);
  assert.match(menuCSS, /\.menu-actions>\.menu-button\{[^}]*backdrop-filter:none!important/);
  assert.match(menuCSS, /:focus-visible\{[^}]*outline:2px solid/);
  assert.match(menuCSS, /prefers-reduced-motion:reduce/);
  assert.match(menuCSS, /max-width:600px/);
});
