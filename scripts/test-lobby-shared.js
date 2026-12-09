'use strict';

// Run: node --test scripts/test-lobby-shared.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function zip(entries) {
  const parts = [], directory = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const filename = Buffer.from(name), data = Buffer.from(content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(filename.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(filename.length, 28);
    central.writeUInt32LE(offset, 42);
    parts.push(local, filename, data);
    directory.push(central, filename);
    offset += local.length + filename.length + data.length;
  }
  const index = Buffer.concat(directory), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Blob([...parts, index, end]);
}

function setup() {
  let records = [], reads = 0, fail = false;
  const indexedDB = {
    open() {
      const request = {};
      queueMicrotask(() => {
        request.result = {
          close() {},
          transaction() {
            if (fail) throw new Error('Simulated storage error');
            return { objectStore: () => ({ getAll() {
              reads++;
              const get = {};
              queueMicrotask(() => { get.result = records; get.onsuccess(); });
              return get;
            } }) };
          },
        };
        request.onsuccess();
      });
      return request;
    },
  };
  const context = vm.createContext({ window: {}, indexedDB, Blob, TextDecoder, console: { warn() {} } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/vxp-lobby-shared.js'), 'utf8'), context);
  const project = { characters: [{ id: 'c', name: 'Role', portrait: 'face.png' }], lines: [{ characterId: 'c' }, { characterId: 'c' }] };
  return {
    api: context.window.__VXP_LOBBY_SHARED__,
    install() { records = [{ summary: { workshopId: 'wsp_test' }, files: [{ blob: zip([
      ['project.json', JSON.stringify(project)], ['face.png', 'portrait'],
    ]) }] }]; },
    setFailure(value) { fail = value; },
    get reads() { return reads; },
  };
}

const pack = { workshopPackId: 'wsp_test' };

test('Missing archive can be read after installation; successful counts stay cached', async () => {
  const env = setup();
  assert.equal(await env.api.loadLineCounts(pack, null), null);
  env.install();
  const counts = await env.api.loadLineCounts(pack, null);
  assert.equal(counts.byRole.Role, 2);
  const reads = env.reads;
  assert.equal(await env.api.loadLineCounts(pack, null), counts);
  assert.equal(env.reads, reads);
});

test('Missing portraits can be read after installation', async () => {
  const env = setup();
  assert.equal(await env.api.loadPortraits(pack, null), null);
  env.install();
  const portraits = await env.api.loadPortraits(pack, null);
  assert.equal(await portraits.get('Role').text(), 'portrait');
  assert.equal(portraits.get('Role').type, 'image/png');
});

test('Storage errors do not permanently poison either cache', async () => {
  const env = setup();
  env.setFailure(true);
  assert.equal(await env.api.loadLineCounts(pack, null), null);
  assert.equal(await env.api.loadPortraits(pack, null), null);
  env.setFailure(false);
  env.install();
  assert.equal((await env.api.loadLineCounts(pack, null)).byRole.Role, 2);
  assert.ok((await env.api.loadPortraits(pack, null)).has('Role'));
});

test('Concurrent count requests share a pending read', async () => {
  const env = setup();
  env.install();
  const first = env.api.loadLineCounts(pack, null);
  assert.equal(env.api.loadLineCounts(pack, null), first);
  assert.equal((await first).byRole.Role, 2);
  assert.equal(env.reads, 1);
});

function loadWith(indexedDB) {
  const context = vm.createContext({ window: {}, indexedDB, Blob, TextDecoder, console: { warn() {} } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/vxp-lobby-shared.js'), 'utf8'), context);
  return context.window.__VXP_LOBBY_SHARED__;
}

test('Missing database is not created: the upgrade is aborted', async () => {
  let aborted = false, deleted = false;
  const api = loadWith({
    open() {
      const request = {};
      queueMicrotask(() => {
        request.transaction = { abort() { aborted = true; } };
        request.onupgradeneeded();
        request.error = new Error('AbortError');
        request.onerror();
      });
      return request;
    },
    deleteDatabase() { deleted = true; },
  });
  assert.equal((await api.idbAllPacks()).length, 0);
  assert.equal(aborted, true);
  assert.equal(deleted, false);
});

test('Empty database left by older versions is deleted so the site can recreate it', async () => {
  let deleted = false, closed = false;
  const api = loadWith({
    open() {
      const request = {};
      queueMicrotask(() => {
        request.result = { objectStoreNames: Object.assign([], { contains: () => false }), close() { closed = true; } };
        request.onsuccess();
      });
      return request;
    },
    deleteDatabase(name) { deleted = name === 'project-echo-local-packs'; },
  });
  assert.equal((await api.idbAllPacks()).length, 0);
  assert.equal(closed, true);
  assert.equal(deleted, true);
});

test('Database with other stores but without pack-sources is not deleted', async () => {
  let deleted = false;
  const api = loadWith({
    open() {
      const request = {};
      queueMicrotask(() => {
        request.result = { objectStoreNames: Object.assign(['other'], { contains: () => false }), close() {} };
        request.onsuccess();
      });
      return request;
    },
    deleteDatabase() { deleted = true; },
  });
  assert.equal((await api.idbAllPacks()).length, 0);
  assert.equal(deleted, false);
});
