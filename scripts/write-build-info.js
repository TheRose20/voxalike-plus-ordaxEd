#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function buildInfo(root, runGit = (args) => execFileSync('git', args, {
  cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
})) {
  const { version } = JSON.parse(fs.readFileSync(path.join(root, 'extension/manifest.json'), 'utf8'));
  let commit = null;
  let dirty = null;
  try {
    const sha = runGit(['rev-parse', '--verify', 'HEAD']).trim();
    const status = runGit(['--no-optional-locks', 'status', '--porcelain', '--untracked-files=all']);
    if (!/^[a-f0-9]{40}$/i.test(sha)) throw new Error('Invalid commit SHA');
    commit = sha;
    dirty = status.trim().length > 0;
  } catch {
    // An exported source tree or a machine without Git has no verifiable revision.
  }
  return {
    repository: 'https://github.com/TheRose20/voxalike-plus-ordaxEd',
    version,
    commit,
    dirty,
  };
}

if (require.main === module) {
  const outputs = process.argv.slice(2);
  if (!outputs.length) {
    console.error('Usage: node scripts/write-build-info.js <output.json> [output.json ...]');
    process.exitCode = 1;
  } else {
    const info = buildInfo(path.resolve(__dirname, '..'));
    if (info.commit === null) console.warn('Git revision unavailable: commit and dirty are null.');
    const json = JSON.stringify(info, null, 2) + '\n';
    for (const output of outputs) fs.writeFileSync(output, json);
  }
}

module.exports = { buildInfo };
