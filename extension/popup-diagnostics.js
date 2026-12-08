/* Deliberately plain extension tab: no popup UI, site bridge, or external requests. */
(() => {
  'use strict';
  const api = typeof browser !== 'undefined' ? browser : chrome;
  const ru = /^(ru|uk|be|kk)\b/i.test(navigator.language || '');
  const tr = (a, b) => ru ? a : b;
  const logNode = document.getElementById('log');
  const test = document.getElementById('test');
  const preview = document.getElementById('preview');
  let url;
  const log = text => { logNode.textContent += text + '\n'; };
  const describe = error => `${error?.name || 'Error'}: ${error?.message || error}\n${error?.stack || ''}`;
  document.documentElement.lang = ru ? 'ru' : 'en';
  document.getElementById('intro').textContent = tr('Локальный тест без Voxalike. Выберите небольшой PNG/JPEG/WebP. Временная тестовая запись удаляется; настройки и галерея не меняются. Отчёт не содержит имя или содержимое файла.', 'Local test without Voxalike. Choose a small PNG/JPEG/WebP. Temporary test data is deleted; settings and gallery are unchanged. Reports exclude the file name and contents.');
  document.getElementById('fileLabel').textContent = tr('Изображение:', 'Image:');
  test.textContent = tr('Запустить тест', 'Run test');
  const copy = document.getElementById('copy');
  copy.textContent = tr('Копировать отчёт', 'Copy report');
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(logNode.textContent); }
    catch (error) { log(describe(error)); }
  };
  log(`Browser: ${navigator.userAgent}\nExtension: ${api.runtime.getManifest().version}`);
  try {
    const dimensions = location.hash ? JSON.parse(decodeURIComponent(location.hash.slice(1))) : null;
    if (dimensions) log(`Popup layout: ${JSON.stringify(dimensions)}`);
  } catch (_) {}
  async function request(op, args = {}) {
    let timer;
    try {
      const response = await Promise.race([
        api.runtime.sendMessage({ type: 'vxp-storage-request', op, args }),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Runtime timeout (15 s)')), 15000); })
      ]);
      if (!response || response.error) throw new Error(response?.error || 'No runtime response');
      return response.result;
    } finally { clearTimeout(timer); }
  }
  async function encode(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return { type: blob.type, data: btoa(text) };
  }
  async function localDatabase(blob) {
    const name = 'vxp-storage-diagnostic';
    const db = await new Promise((resolve, reject) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('test');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error('Diagnostic database blocked'));
    });
    const tx = (mode, action) => new Promise((resolve, reject) => {
      const t = db.transaction('test', mode), r = action(t.objectStore('test'));
      t.oncomplete = () => resolve(r.result);
      t.onerror = t.onabort = () => reject(t.error || new Error('Transaction failed'));
    });
    try {
      await tx('readwrite', s => s.put(blob, 'image'));
      const restored = await tx('readonly', s => s.get('image'));
      if (!(restored instanceof Blob) || restored.size !== blob.size || await encode(restored).then(v => v.data) !== await encode(blob).then(v => v.data)) throw new Error('IDB Blob round-trip mismatch');
    } finally {
      try { await tx('readwrite', s => s.delete('image')); }
      finally { db.close(); indexedDB.deleteDatabase(name); }
    }
  }
  test.onclick = async () => {
    const file = document.getElementById('file').files[0];
    if (!file) { log(tr('Сначала выберите файл.', 'Choose a file first.')); return; }
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 5 * 1024 * 1024) { log(tr('Для теста нужен PNG/JPEG/WebP до 5 МБ.', 'Test requires PNG/JPEG/WebP up to 5 MB.')); return; }
    test.disabled = true;
    const step = async (label, action) => {
      log(`START ${label}`);
      try { const value = await action(); log(`PASS ${label}`); return value; }
      catch (error) { log(`FAIL ${label}\n${describe(error)}`); throw error; }
    };
    let bitmap, id, inserted = false;
    try {
      log(`\n--- Test: ${file.type}, ${file.size} bytes ---`);
      bitmap = await step('decode image', () => createImageBitmap(file));
      const w = bitmap.width, h = bitmap.height;
      log(`Dimensions: ${w} x ${h}`);
      await step('extension tab IndexedDB Blob write/read', () => localDatabase(file));
      await step('background runtime settings.get', () => request('settings.get'));
      const wire = await step('JSON image encoding', () => encode(file));
      id = 'diagnostic-' + crypto.randomUUID();
      await step('background IndexedDB bg.put', async () => {
        await request('bg.put', { id, name: 'Diagnostic image', w, h, added: Date.now(), src: 'upload', blob: wire, thumb: null });
        inserted = true;
      });
      const restored = await step('background IndexedDB bg.get', async () => {
        const record = await request('bg.get', { id });
        if (record?.blob?.type !== wire.type || record?.blob?.data !== wire.data) throw new Error('Background image round-trip mismatch');
        return record;
      });
      await step('restored image preview', async () => {
        if (url) URL.revokeObjectURL(url);
        const bytes = Uint8Array.from(atob(restored.blob.data), c => c.charCodeAt(0));
        url = URL.createObjectURL(new Blob([bytes], { type: restored.blob.type }));
        preview.src = url; preview.hidden = false; await preview.decode();
      });
      log(tr('Успех: Firefox может хранить и читать изображения в расширении. Если загрузка на сайте не работает, проблема в мосте страницы, а не в IndexedDB.', 'Success: image storage works in the extension. If site upload fails, investigate the page bridge rather than IndexedDB.'));
    } catch (_) {
      log(tr('Тест остановлен на указанном шаге. Пришлите этот отчёт.', 'Test stopped at the step above. Please share this report.'));
    } finally {
      bitmap?.close();
      if (inserted) {
        try { await step('cleanup bg.delete', () => request('bg.delete', { id })); }
        catch (_) { log(`Temporary record ID: ${id}`); }
      }
      test.disabled = false;
    }
  };
  addEventListener('pagehide', () => { if (url) URL.revokeObjectURL(url); });
})();
