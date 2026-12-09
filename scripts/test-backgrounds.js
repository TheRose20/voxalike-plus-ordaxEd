'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

const source = fs.readFileSync(path.join(__dirname, '../src/vxp-bg.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../src/vxp-bg.css'), 'utf8');
const withoutComments = text => text.replace(/\/\*[\s\S]*?\*\//g, '');
const normalizeSelector = selector => selector.trim().replace(/\s+/g, ' ').replace(/\s*>\s*/g, '>');
const cssRules = [...withoutComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selectors, declarations]) => ({
  selectors: selectors.split(',').map(normalizeSelector),
  declarations: declarations.replace(/\s+/g, ''),
}));
const declarationsFor = selector => cssRules.filter(rule => rule.selectors.includes(selector)).map(rule => rule.declarations).join(';');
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

test('Panel CSS applies the configured blur without trapping the account menu', () => {
  const panels = declarationsFor('html.vxp-bgglass [data-vxp-pn]');
  const blurredPanels = declarationsFor('html.vxp-bgblur [data-vxp-pn]');
  const topbar = declarationsFor('html.vxp-bgblur .game-topbar[data-vxp-pn]');
  const topbarBackdrop = declarationsFor('html.vxp-bgblur .game-topbar[data-vxp-pn]::before');
  const topbarContent = declarationsFor('html.vxp-bgblur .game-topbar[data-vxp-pn]>*');
  assert.ok(panels.includes('-webkit-backdrop-filter:none;backdrop-filter:none;'));
  assert.ok(blurredPanels.includes('-webkit-backdrop-filter:blur(var(--vxp-bgblur,0px));backdrop-filter:blur(var(--vxp-bgblur,0px));'));
  assert.ok(topbar.includes('-webkit-backdrop-filter:none;backdrop-filter:none;'));
  assert.ok(topbarBackdrop.includes('-webkit-backdrop-filter:blur(var(--vxp-bgblur,0px));backdrop-filter:blur(var(--vxp-bgblur,0px));'));
  assert.ok(topbarContent.includes('position:relative;z-index:1;'));
  assert.ok(!panels.includes('backdrop-filter:blur'));
});

for (const target of ['.menu-stage .menu-actions', '.mods-shell .mods-manager-layout', '.mods-shell .screen-toolbar>.ghost-button']) {
  test('Both scan passes leave explicitly styled surfaces untouched: ' + target, () => {
    const { context, scan } = createScanner();
    const oursStart = source.indexOf('    const ours =');
    const oursEnd = source.indexOf('\n', oursStart);
    assert.ok(oursStart >= 0 && oursEnd > oursStart);
    vm.runInContext(source.slice(oursStart, oursEnd), context);
    let measurements = 0;
    const makeElement = (tagName) => ({
      tagName,
      closest: (selector) => selector.includes(target) ? surface : null,
      getBoundingClientRect: () => { measurements++; return { width: 800, height: 500 }; },
    });
    const surface = makeElement('DIV');
    const child = makeElement('SPAN');
    context.document.body = { querySelectorAll: () => [surface, child] };
    context.document.elementsFromPoint = () => [surface, child];
    scan();
    assert.equal(measurements, 0);
  });
}

test('Mod library gradients and the back button use explicit glass surfaces only with custom backgrounds', () => {
  const panel = declarationsFor('html.vxp-bgon .mods-shell .mod-library-panel');
  const back = declarationsFor('html.vxp-bgon .mods-shell .screen-toolbar>.ghost-button');
  const card = declarationsFor('html.vxp-bgon .mods-shell .saved-pack-card');
  assert.ok(panel.includes('background:rgba(9,15,24,calc(0.9*var(--vxp-bgk,1)))!important;'));
  assert.ok(back.includes('background:rgba(9,15,24,calc(0.78*var(--vxp-bgk,1)))!important;'));
  assert.ok(declarationsFor('html.vxp-bgon .mods-shell .mods-manager-layout').includes('background:none!important;'));
  for (const selector of ['.mod-library-panel', '.screen-toolbar>.ghost-button']) {
    const base = declarationsFor('html.vxp-bgon .mods-shell ' + selector);
    const blurred = declarationsFor('html.vxp-bgblur .mods-shell ' + selector);
    assert.ok(base.includes('backdrop-filter:none;'));
    assert.ok(blurred.includes('backdrop-filter:blur(var(--vxp-bgblur));'));
    assert.doesNotMatch(base, /(?:^|;)opacity:/);
  }
  assert.ok(card.includes('--vxp-mod-card-alpha:calc(0.85*var(--vxp-bgk,1));'));
  assert.ok(card.includes('--vxp-mod-card-tint:calc(7%*var(--vxp-bgk,1));'));
  assert.ok(card.includes('backdrop-filter:none;'));
});

const menuStart = css.indexOf('/* Main-menu glass');
const menuEnd = css.indexOf('html.vxp-bgon header.hero.workshop-hero {', menuStart);
assert.ok(menuStart >= 0 && menuEnd > menuStart);
const menuCSS = withoutComments(css.slice(menuStart, menuEnd));

test('Main-menu styling is scoped to active custom backgrounds and keeps balanced CSS functions', () => {
  assert.ok(menuCSS.length > 0);
  for (const [, selectors, declarations] of menuCSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const selector of selectors.split(',')) {
      assert.match(normalizeSelector(selector), /^html\.vxp-bg(on|blur) \.menu-stage \.menu-actions/);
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
  assert.ok(declarationsFor('html.vxp-bgblur .menu-stage .menu-actions').includes('backdrop-filter:blur(var(--vxp-bgblur));'));
  assert.ok(declarationsFor('html.vxp-bgon .menu-stage .menu-actions>.menu-button').includes('backdrop-filter:none!important;'));
  assert.ok(declarationsFor('html.vxp-bgon .menu-stage .menu-actions>.menu-button:focus-visible').includes('outline:2pxsolid'));
  assert.match(menuCSS, /prefers-reduced-motion:\s*reduce/);
  assert.match(menuCSS, /max-width:\s*600px/);
});

test('Main-menu surface uses the exact transparency and blur settings without fading its contents', () => {
  const surface = declarationsFor('html.vxp-bgon .menu-stage .menu-actions');
  const blurredSurface = declarationsFor('html.vxp-bgblur .menu-stage .menu-actions');
  assert.ok(surface.includes('background:rgba(9,15,24,var(--vxp-bgk,1))!important;'));
  assert.ok(surface.includes('-webkit-backdrop-filter:none;backdrop-filter:none;'));
  assert.ok(blurredSurface.includes('-webkit-backdrop-filter:blur(var(--vxp-bgblur));backdrop-filter:blur(var(--vxp-bgblur));'));
  assert.doesNotMatch(surface, /(?:^|;)opacity:/);
  const { st, properties, classes, scan } = createScanner();
  for (const ui of [0, 50, 90]) {
    for (const blur of [0, 12, 24]) {
      Object.assign(st, { ui, blur });
      scan();
      assert.ok(Math.abs(Number(properties.get('--vxp-bgk')) - (1 - ui / 100)) < 1e-10);
      assert.equal(properties.get('--vxp-bgblur'), blur + 'px');
      assert.equal(classes.has('vxp-bgblur'), blur > 0);
    }
  }
});

test('Background styles are loaded statically and included in both browser manifests', () => {
  assert.doesNotMatch(source, /vxp-bg-style|h\('style'/);
  const manifestPath = path.join(__dirname, '../extension/manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const cssFiles = manifest.content_scripts[0].css;
  assert.equal(cssFiles.filter(file => file === 'vxp-bg.css').length, 1);
  assert.equal(manifest.content_scripts[0].run_at, 'document_start');
  const build = fs.readFileSync(path.join(__dirname, '../build.sh'), 'utf8');
  assert.match(build, /\[ -f src\/vxp-bg\.css \]/);
  assert.match(build, /for d in chrome firefox; do[\s\S]*?cp -p [^\n]*src\/vxp-bg\.css[^\n]*"build\/\$d\/"[\s\S]*?done/);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vxp-backgrounds-'));
  try {
    const out = path.join(temp, 'manifest.json');
    execFileSync(process.execPath, [path.join(__dirname, 'make-firefox-manifest.js'), manifestPath, out]);
    const firefox = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.deepEqual(firefox.content_scripts[0].css, cssFiles);
    assert.deepEqual(firefox.background, { scripts: ['vxp-storage-host.js'] });
    assert.deepEqual(manifest.background, { service_worker: 'vxp-storage-host.js' });
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
