'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { buildInfo } = require('./write-build-info');
const root = path.resolve(__dirname, '..');
const sha = 'a'.repeat(40);

function expected(commit, dirty) {
  return {
    repository: 'https://github.com/TheRose20/voxalike-plus-ordaxEd',
    version: JSON.parse(fs.readFileSync(path.join(root, 'extension/manifest.json'), 'utf8')).version,
    commit,
    dirty,
  };
}

test('Build metadata has only stable, public fields and uses a clean revision', () => {
  assert.deepEqual(buildInfo(root, args => args[0] === 'rev-parse' ? sha + '\n' : ''), expected(sha, false));
});

test('Staged, unstaged and untracked changes mark the build dirty', () => {
  for (const status of ['M  src/example.js\n', ' M src/example.js\n', '?? extra.js\n']) {
    assert.deepEqual(buildInfo(root, args => args[0] === 'rev-parse' ? sha : status), expected(sha, true));
  }
});

test('Unavailable Git, failed status and invalid revisions produce null metadata', () => {
  assert.deepEqual(buildInfo(root, () => { throw new Error('Git unavailable'); }), expected(null, null));
  assert.deepEqual(buildInfo(root, args => {
    if (args[0] === 'rev-parse') return sha;
    throw new Error('Status unavailable');
  }), expected(null, null));
  assert.deepEqual(buildInfo(root, () => 'invalid'), expected(null, null));
});

test('CLI writes identical JSON to both targets without changing an exported source tree', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vxp-build-info-'));
  try {
    fs.mkdirSync(path.join(temp, 'scripts'));
    fs.mkdirSync(path.join(temp, 'extension'));
    fs.copyFileSync(path.join(__dirname, 'write-build-info.js'), path.join(temp, 'scripts/write-build-info.js'));
    fs.copyFileSync(path.join(root, 'extension/manifest.json'), path.join(temp, 'extension/manifest.json'));
    const outputs = [path.join(temp, 'chrome.json'), path.join(temp, 'firefox.json')];
    execFileSync(process.execPath, [path.join(temp, 'scripts/write-build-info.js'), ...outputs], { stdio: 'pipe' });
    assert.equal(fs.readFileSync(outputs[0], 'utf8'), fs.readFileSync(outputs[1], 'utf8'));
    assert.deepEqual(JSON.parse(fs.readFileSync(outputs[0], 'utf8')), expected(null, null));
    assert.equal(fs.existsSync(path.join(temp, '.git')), false);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
