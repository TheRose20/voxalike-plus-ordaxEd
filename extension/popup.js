/* Popup sections share only this small context; no site code or external dependencies. */
(() => {
  'use strict';
  const useBrowser = typeof browser !== 'undefined' && browser.runtime;
  const api = useBrowser ? browser : chrome;
  const settingsTab = typeof location !== 'undefined' && new URLSearchParams(location.search).get('view') === 'tab';
  const persistentPicker = /firefox/i.test(navigator.userAgent || '') && !settingsTab;
  const KEYS = ['vxpTheme', 'vxpLang', 'vxpModSizeColors', 'vxpModSizeBackgroundColors', 'vxpBgSettings', 'vxpSettings', 'vxpFxSettings', 'vxpLobbySettings'];
    const IMAGE_MIME = /^image\/(?:jpeg|png|webp|avif|gif|bmp|x-ms-bmp)$/i;
    const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,image/x-ms-bmp';
  const themes = [
    ['ordax', 'ORDAX', 'ORDAX', '#ff5a00', '#ff8a3d'],
    ['cyan', 'Бирюза', 'Cyan', '#2fd8c2', '#6ff0de'],
    ['violet', 'Фиолет', 'Violet', '#9b6bff', '#c2a0ff'],
    ['rose', 'Роза', 'Rose', '#ff4f8b', '#ff86b0'],
    ['blue', 'Синий', 'Blue', '#3d8bff', '#7db3ff'],
    ['lime', 'Лайм', 'Lime', '#7fd100', '#b0ee4a'],
    ['gold', 'Золото', 'Gold', '#ffb020', '#ffd060'],
    ['mono', 'Моно', 'Mono', '#e8e8ee', '#ffffff'],
    ['light', 'Светлая', 'Light', '#e84d00', '#ff7a2e'],
    ['rainbow', 'Радуга', 'Rainbow', '#ff3b3b', '#ffd23b']
  ];
  const strings = {
    open: ['Открыть Voxalike', 'Open Voxalike'], settings: ['Настройки', 'Settings'], about: ['Описание', 'About'],
    general: ['Основные', 'General'], gallery: ['Галерея фонов', 'Background gallery'],
    backgroundAppearance: ['Оформление фона', 'Background appearance'], service: ['Сервис', 'Service'],
    diagnostics: ['Проверить загрузку изображений (отдельная вкладка)', 'Test image upload (separate tab)'],
    fileTabHint: ['В Firefox выбор файлов открывается в отдельной вкладке: popup закрывается при открытии системного диалога.', 'In Firefox, file selection opens in a separate tab because the popup closes when the system file dialog opens.'],
    appearance: ['Оформление и язык', 'Appearance & language'], theme: ['Тема', 'Theme'], language: ['Язык мода и popup', 'Mod & popup language'],
    auto: ['Авто — язык браузера', 'Auto — browser language'], colors: ['Цвета размеров в библиотеке модов', 'Mod library size colors'],
    backgroundColors: ['Цвет фона модов по размеру', 'Mod size background colors'],
    shared: ['Настройки общие с модом и применяются на открытых страницах Voxalike.', 'Settings are shared with the mod and apply to open Voxalike pages.'],
    backgrounds: ['Свои фоны', 'Custom backgrounds'], enabled: ['Включить фоны', 'Enable backgrounds'], upload: ['Загрузить изображения', 'Upload images'],
    dropHint: ['Перетащите изображения сюда · до 40 МБ каждое', 'Drop images here · up to 40 MB each'],
    uploadResult: ['Добавлено: {count}. Не удалось загрузить: {failed}.', 'Added: {count}. Failed to upload: {failed}.'],
    clear: ['Снять выбор', 'Clear selection'], empty: ['Пока нет фонов. Загрузите изображения до 40 МБ каждое.', 'No backgrounds yet. Upload images up to 40 MB each.'],
    remove: ['Удалить', 'Delete'], select: ['Выбрать', 'Select'], deleteConfirm: ['Удалить фон «{name}»?', 'Delete background “{name}”?'],
    mode: ['Подгонка под экран', 'Fit to screen'], modeAuto: ['Авто (умная подгонка)', 'Auto (smart fit)'], cover: ['Заполнить экран', 'Fill screen'],
    fit: ['Вписать целиком (размытые поля)', 'Fit whole (blurred edges)'], stretch: ['Растянуть', 'Stretch'],
    dim: ['Затемнение фона', 'Background dimming'], dimScroll: ['Доп. затемнение при прокрутке', 'Extra dimming on scroll'],
    ui: ['Прозрачность интерфейса', 'Interface transparency'], blur: ['Размытие за панелями', 'Blur behind panels'], px: ['пкс', 'px'],
    workshop: ['Прозрачность мастерской', 'Workshop transparency'], hero: ['Шапка мастерской', 'Workshop hero'], tiles: ['Плитки', 'Tiles'], panels: ['Панели', 'Panels'],
    backup: ['Резервная копия', 'Backup'], export: ['Экспортировать', 'Export'], import: ['Импортировать', 'Import'],
    backupHint: ['JSON включает настройки мода и все изображения. Записи и фоновые папки не входят. Храните файл в безопасном месте.', 'JSON includes mod settings and all images. Recordings and background folders are excluded. Keep the file safe.'],
    importConfirm: ['Заменить сохранённые настройки и добавить изображения из копии? Текущие изображения не удаляются.', 'Replace saved settings and add backup images? Existing images are not deleted.'],
    imported: ['Копия восстановлена.', 'Backup restored.'], exported: ['Копия подготовлена к скачиванию.', 'Backup download prepared.'],
    invalidBackup: ['Некорректная или слишком большая резервная копия (лимит 200 МБ).', 'Invalid or oversized backup (200 MB limit).'],
    invalidImage: ['Не удалось загрузить изображение (формат, размер до 40 МБ или ошибка декодирования).', 'Could not load image (format, 40 MB limit, or decoding error).'],
    storageError: ['Не удалось прочитать или сохранить данные. Проверьте доступное место и откройте popup заново.', 'Could not read or save data. Check free storage and reopen the popup.'],
    saved: ['Сохранено.', 'Saved.'], uploaded: ['Изображения добавлены: {count}.', 'Images added: {count}.'], working: ['Обработка… Не закрывайте popup.', 'Working… Keep the popup open.'],
    maintenance: ['Обновление расширения', 'Extension updates'], check: ['Проверить обновления', 'Check for updates'], reload: ['Перезагрузить расширение', 'Reload extension'],
    network: ['Только по нажатию: один запрос к GitHub API. Аудио, настройки и изображения не отправляются.', 'Only on click: one GitHub API request. Audio, settings and images are never sent.'],
    checking: ['Проверяю…', 'Checking…'], latest: ['У вас последняя версия ({version}).', 'You have the latest version ({version}).'],
    newer: ['Доступна версия {version}.', 'Version {version} is available.'], download: ['Скачать релиз', 'Download release'],
    updateHow: ['Установите релиз вручную. Для распакованного расширения замените файлы и нажмите «Перезагрузить».', 'Install the release manually. For an unpacked extension, replace its files and press “Reload”.'],
    updateError: ['Проверка не удалась: нет сети или достигнут лимит GitHub.', 'Check failed: offline or GitHub rate limit.'], reloading: ['Перезагружаю…', 'Reloading…'],
    features: ['Возможности', 'Features'], f1: ['Две дорожки, сдвиг записи и неразрушающий монтаж.', 'Dual tracks, take alignment and non-destructive editing.'],
    f2: ['Усиление микрофона, индикаторы, отсчёт и прослушивание при записи.', 'Microphone gain, meters, countdown and recording monitoring.'],
    f3: ['Предварительная запись реплик и очередь автоотправки.', 'Advance line recording and an auto-submit queue.'],
    f4: ['Питч, скорость, EQ, компрессор, лимитер, шумоподавление и эффекты голоса.', 'Pitch, speed, EQ, compressor, limiter, denoising and voice effects.'],
    f5: ['Темы, свои фоны и улучшенная библиотека модов.', 'Themes, custom backgrounds and an enhanced mod library.'],
    community: ['Ссылки и поддержка', 'Links & support'], issues: ['Идея / ошибка', 'Idea / bug'], support: ['Поддержать автора Voxalike+', 'Support the Voxalike+ author'],
    discord: ['Ordax Discord', 'Ordax Discord'], voxalikeDiscord: ['Официальный Discord Voxalike', 'Official Voxalike Discord'],
    disclaimer: ['Неофициальный мод для voxalike.com на оригинальных серверах. Не связан с разработчиками игры. Предоставляется «как есть», без гарантий. Обработка аудио и хранение фонов выполняются локально.', 'Unofficial mod for voxalike.com using the original servers. Not affiliated with the game developers. Provided “as is”, without warranty. Audio processing and background storage stay local.']
  };
  const defaults = { enabled: true, current: '', currentName: '', mode: 'auto', dim: 20, dimScroll: 50, ui: 0, blur: 0, workshop: { hero: 0, tiles: 28, panels: 0 } };
  let values = {}, ready = false, busy = false, rainbowTimer;
    const changedSettings = new Set();
  let records = [], urls = [], statusKey = '', statusArgs = {}, statusError = false, pendingImages = false;
  // Only a popup-to-popup refresh hint; the runtime backend notifies game tabs.
  const updates = new BroadcastChannel('vxp-background-updates');
  const categories = { general: ['appearance'], gallery: ['backgrounds'], backgroundAppearance: ['backgroundAppearance'], service: ['backup', 'maintenance'] };
  let selectedCategory = 'general';
  const sections = [];
  const register = (tab, title, render) => sections.push({ tab, title, render });
  const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const language = () => values.vxpLang === 'ru' || (values.vxpLang !== 'en' && /^(ru|uk|be|kk)\b/i.test(navigator.language)) ? 0 : 1;
  function t(key, args = {}) { return (strings[key] || [key, key])[language()].replace(/\{(\w+)\}/g, (_, k) => String(args[k] ?? '')); }
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (key === 'class') node.className = value;
      else node.setAttribute(key, value);
    }
    node.append(...children); return node;
  }
  const button = (key, action, attrs = {}) => el('button', { type: 'button', onclick: action, ...attrs }, t(key));
  const hint = key => el('p', { class: 'hint' }, t(key));
  function status(key, args = {}, error = false) {
    statusKey = key; statusArgs = args; statusError = error;
    const node = document.getElementById('status'); node.textContent = key ? t(key, args) : ''; node.classList.toggle('error', error);
  }
  function storage(method, arg) {
    if (useBrowser) return api.storage.local[method](arg);
    return new Promise((resolve, reject) => api.storage.local[method](arg, result => {
      const error = api.runtime.lastError; if (error) reject(new Error(error.message)); else resolve(result);
    }));
  }
  const bg = () => ({ ...defaults, ...values.vxpBgSettings, workshop: { ...defaults.workshop, ...values.vxpBgSettings?.workshop } });
  let writeQueue = Promise.resolve();
  function save(patch) {
    // Queue writes so a slow slider write cannot overtake a later edit.
    const job = writeQueue.then(async () => {
      await storage('set', patch); Object.assign(values, patch); applyTheme(); status('saved');
    });
    writeQueue = job.catch(() => {}); return job;
  }
  function importSettings(settings) {
    const job = writeQueue.then(async () => {
      // A backup replaces each supplied settings object; do not use settings.patch.
      // The backend repairs nested DSP structures before anything reaches storage.
      await request('settings.set', { vxpModSizeBackgroundColors: false, ...validateSettings(settings) });
      const snapshot = { ...values };
      const normalized = await request('settings.get');
      for (const key of KEYS) if (values[key] === snapshot[key]) values[key] = normalized[key];
      applyTheme();
    });
    writeQueue = job.catch(() => {}); return job;
  }
  async function exportSettings() {
    const settings = await storage('get', KEYS);
    return { ...settings, vxpModSizeBackgroundColors: settings.vxpModSizeBackgroundColors === true };
  }
  function backgroundPatch(key, value, workshop = false) {
    return async () => {
      const latest = await storage('get', ['vxpBgSettings']);
      const current = { ...defaults, ...latest.vxpBgSettings };
      if (workshop) current.workshop = { ...defaults.workshop, ...current.workshop, [key]: value };
      else current[key] = value;
      await storage('set', { vxpBgSettings: current }); values.vxpBgSettings = current;
    };
  }
  function saveBackground(key, value, workshop = false) {
    const job = writeQueue.then(backgroundPatch(key, value, workshop));
    writeQueue = job.catch(() => {}); return job.then(() => status('saved'));
  }
  async function run(action) {
    if (busy) return;
    const focusKey = document.activeElement?.dataset.focusKey;
    busy = true; render(); status('working');
    try { await action(); } catch (error) { console.error('[VXP popup]', error); status(error.message in strings ? error.message : 'storageError', {}, true); }
    finally {
      while (pendingImages) {
        pendingImages = false;
        try { await refreshImages(); } catch { status('storageError', {}, true); }
      }
      busy = false; render();
      if (focusKey) document.querySelector(`[data-focus-key="${focusKey}"]`)?.focus({ preventScroll: true });
    }
  }
  function applyTheme() {
    clearInterval(rainbowTimer);
    const spec = themes.find(x => x[0] === values.vxpTheme) || themes[0];
    document.documentElement.dataset.theme = spec[0];
    const paint = () => {
      const hue = (Date.now() / 45) % 360;
      document.documentElement.style.setProperty('--accent', spec[0] === 'rainbow' ? `hsl(${hue} 100% 55%)` : spec[3]);
      document.documentElement.style.setProperty('--accent2', spec[0] === 'rainbow' ? `hsl(${(hue + 28) % 360} 100% 65%)` : spec[4]);
    };
    paint();
    if (spec[0] === 'rainbow' && !matchMedia('(prefers-reduced-motion: reduce)').matches) rainbowTimer = setInterval(paint, 180);
  }
  function checkbox(key, checked, change) {
    const input = el('input', { type: 'checkbox', onchange: () => run(() => change(input.checked)) }); input.checked = checked;
    return el('label', { class: 'check' }, input, el('span', {}, t(key)));
  }
  function select(key, options, value, change) {
    const input = el('select', { onchange: () => run(() => change(input.value)) });
    options.forEach(([v, text]) => input.append(el('option', { value: v }, text))); input.value = value;
    return el('label', { class: 'field' }, el('span', {}, t(key)), input);
  }
  function range(key, max, workshop = false) {
    const value = workshop ? bg().workshop[key] : bg()[key];
    const output = el('output', {}, `${value} ${key === 'blur' ? t('px') : '%'}`);
    const input = el('input', { type: 'range', min: 0, max, step: 1, value,
      oninput: () => { output.textContent = `${input.value} ${key === 'blur' ? t('px') : '%'}`; },
      onchange: () => run(() => saveBackground(key, Number(input.value), workshop)) });
    return el('label', { class: 'field' }, el('span', { class: 'range-label' }, el('span', {}, t(key)), output), input);
  }
  async function request(op, args = {}) {
    const message = { type: 'vxp-storage-request', op, args };
    const reply = useBrowser ? await api.runtime.sendMessage(message) : await new Promise((resolve, reject) => {
      api.runtime.sendMessage(message, result => {
        const error = api.runtime.lastError;
        if (error) reject(new Error(error.message)); else resolve(result);
      });
    });
    if (!reply || reply.error) throw new Error(reply?.error || 'storageError');
    return reply.result;
  }
  async function encodeImage(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return { type: blob.type, data: btoa(text) };
  }
  function decodeWire(value, max = 40 * 1024 * 1024) {
    if (!plain(value) || !IMAGE_MIME.test(value.type) || typeof value.data !== 'string' || value.data.length > Math.ceil(max / 3) * 4) throw new Error('invalidImage');
    let text;
    try { text = atob(value.data); } catch { throw new Error('invalidImage'); }
    if (!text.length || text.length > max) throw new Error('invalidImage');
    return new Blob([Uint8Array.from(text, c => c.charCodeAt(0))], { type: value.type });
  }
  function mergeInitialSettings(initial) {
    // onChanged may arrive while the initial get is still returning an older snapshot.
    for (const key of KEYS) if (!changedSettings.has(key)) values[key] = initial[key];
  }
  function releaseUrls() { urls.forEach(url => URL.revokeObjectURL(url)); urls = []; }
  function objectUrl(blob) { const url = URL.createObjectURL(blob); urls.push(url); return url; }
  async function refreshImages() {
    records = (await request('bg.list')).map(record => ({ ...record, thumb: record.thumb ? decodeWire(record.thumb, 2 * 1024 * 1024) : null })).sort((a, b) => b.added - a.added);
  }
  async function makeImage(blob, name, id = crypto.randomUUID(), added = Date.now()) {
    if (!(blob instanceof Blob) || !IMAGE_MIME.test(blob.type) || blob.size > 40 * 1024 * 1024 || !blob.size) throw new Error('invalidImage');
    let bitmap;
    try {
      bitmap = await createImageBitmap(blob);
      const w = bitmap.width, h = bitmap.height;
      const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 180;
      const scale = Math.max(320 / w, 180 / h);
      canvas.getContext('2d').drawImage(bitmap, (320 - w * scale) / 2, (180 - h * scale) / 2, w * scale, h * scale);
      const thumb = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', .82));
      if (!thumb) throw new Error('invalidImage');
      return { id, name: name.slice(0, 120), blob, thumb, w, h, added, src: 'upload' };
    } catch { throw new Error('invalidImage'); } finally { bitmap?.close(); }
  }
  function chooseFile(input, category) {
    if (!persistentPicker) { input.click(); return; }
    // Keep the existing upload/import handlers alive when Firefox dismisses its popup.
    api.tabs.create({ url: api.runtime.getURL(`popup.html?view=tab#${category}`) }).catch(error => {
      console.error('[VXP popup] open settings tab', error);
      status('storageError', {}, true);
    });
  }
  async function putImages(items) {
    try {
      for (const item of items) await request('bg.put', { ...item, blob: await encodeImage(item.blob), thumb: item.thumb ? await encodeImage(item.thumb) : null });
    } finally {
      // Earlier puts can succeed even if a later image hits a quota error.
      updates.postMessage('changed'); await refreshImages();
    }
  }
  async function uploadFiles(files) {
    if (!ready || busy || !files.length) return;
    return run(async () => {
      let count = 0, failed = 0;
      for (const file of files) {
        try { await putImages([await makeImage(file, file.name)]); count++; }
        catch (error) { failed++; console.warn('[VXP popup] image upload', error); }
      }
      if (failed) status('uploadResult', { count, failed }, true);
      else status('uploaded', { count });
    });
  }
  function bindImageDrop(zone, upload = uploadFiles) {
    let depth = 0;
    const reset = () => { depth = 0; zone.classList.toggle('drag-over', false); };
    const isFiles = event => Array.from(event.dataTransfer?.types || []).includes('Files');
    zone.addEventListener('dragenter', event => {
      event.preventDefault();
      if (isFiles(event) && ready && !busy) { depth++; zone.classList.toggle('drag-over', true); }
    });
    zone.addEventListener('dragover', event => {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = isFiles(event) && ready && !busy ? 'copy' : 'none';
    });
    zone.addEventListener('dragleave', event => {
      event.preventDefault();
      if (--depth <= 0) reset();
    });
    zone.addEventListener('drop', event => {
      event.preventDefault();
      event.stopPropagation();
      reset();
      // Capture File objects before any await/rerender invalidates the drag data store.
      const files = Array.from(event.dataTransfer?.files || []);
      if (ready && !busy && files.length) return upload(files);
    });
  }
  async function exportImages() {
    const all = await request('bg.list'), exported = [];
    for (const item of all) {
      // Fetch one full image at a time; list responses only carry thumbnails.
      const record = await request('bg.get', { id: item.id });
      if (!record?.blob) throw new Error('storageError');
      decodeWire(record.blob);
      exported.push({ id: record.id, name: record.name, added: record.added, data: `data:${record.blob.type};base64,${record.blob.data}` });
    }
    return exported;
  }
  register('settings', 'appearance', container => {
    container.append(select('language', [['auto', t('auto')], ['ru', 'Русский'], ['en', 'English']], values.vxpLang || 'auto', value => save({ vxpLang: value })));
    container.append(el('p', {}, t('theme')));
    const grid = el('div', { class: 'themes', role: 'group', 'aria-label': t('theme') });
    themes.forEach(spec => {
      const swatch = el('i', { 'aria-hidden': 'true' });
      swatch.style.background = spec[0] === 'rainbow' ? 'conic-gradient(#ff3b3b,#ffd23b,#4be36a,#3dc4ff,#9b6bff,#ff3b3b)' : spec[0] === 'light' ? `linear-gradient(135deg,#fff 45%,${spec[3]} 55%)` : `linear-gradient(135deg,${spec[3]},${spec[4]})`;
      grid.append(el('button', { type: 'button', class: 'theme', 'aria-pressed': String((values.vxpTheme || 'ordax') === spec[0]), onclick: () => run(() => save({ vxpTheme: spec[0] })) }, swatch, spec[language() + 1]));
    });
    container.append(grid, checkbox('colors', values.vxpModSizeColors !== false, value => save({ vxpModSizeColors: value })), checkbox('backgroundColors', values.vxpModSizeBackgroundColors === true, value => save({ vxpModSizeBackgroundColors: value })), hint('shared'));
  });
  register('settings', 'backgrounds', container => {
    container.className = 'background-drop';
    bindImageDrop(container);
    container.append(el('p', { class: 'drop-hint' }, t('dropHint')));
    container.append(checkbox('enabled', bg().enabled !== false, value => saveBackground('enabled', value)));
    const upload = el('input', { type: 'file', accept: IMAGE_ACCEPT, multiple: '', hidden: '', onchange: () => {
      const files = Array.from(upload.files);
      upload.value = '';
      uploadFiles(files);
    } });
    container.append(upload, el('div', { class: 'row' }, button('upload', () => chooseFile(upload, 'gallery')), button('clear', () => run(async () => { await saveBackground('current', ''); await saveBackground('currentName', ''); }))));
    if (persistentPicker) container.append(hint('fileTabHint'));
    const gallery = el('div', { class: 'gallery', role: 'group', 'aria-label': t('backgrounds') });
    records.forEach(record => {
      const selected = bg().current === record.id;
      const pick = el('button', { type: 'button', class: 'pick', 'aria-pressed': String(selected), 'aria-label': `${t('select')}: ${record.name}`, onclick: () => run(async () => { await saveBackground('current', record.id); await saveBackground('currentName', record.name); }) },
        ...(record.thumb ? [el('img', { src: objectUrl(record.thumb), alt: '', loading: 'lazy' })] : []));
      gallery.append(el('div', { class: `tile${selected ? ' selected' : ''}` }, pick, el('button', {
        type: 'button', class: 'tile-delete', title: t('remove'), 'aria-label': `${t('remove')}: ${record.name}`, onclick: () => {
        if (confirm(t('deleteConfirm', { name: record.name }))) run(async () => {
          await request('bg.delete', { id: record.id }); updates.postMessage('changed');
          if (bg().current === record.id) { await saveBackground('current', ''); await saveBackground('currentName', ''); }
          await refreshImages();
        });
      } }, '×')));
    });
    container.append(records.length ? gallery : hint('empty'));
  });
  register('settings', 'backgroundAppearance', container => {
    container.append(select('mode', [['auto', t('modeAuto')], ['cover', t('cover')], ['fit', t('fit')], ['stretch', t('stretch')]], bg().mode, value => saveBackground('mode', value)));
    ['dim', 'dimScroll', 'ui'].forEach(key => container.append(range(key, 90)));
    container.append(range('blur', 24), el('h3', {}, t('workshop')));
    ['hero', 'tiles', 'panels'].forEach(key => container.append(range(key, 100, true)));
  });

  function validateSettings(input) {
    if (!plain(input) || Object.keys(input).some(k => !KEYS.includes(k))) throw new Error('invalidBackup');
    if ('vxpTheme' in input && !themes.some(x => x[0] === input.vxpTheme)) throw new Error('invalidBackup');
    if ('vxpLang' in input && !['auto', 'ru', 'en'].includes(input.vxpLang)) throw new Error('invalidBackup');
    for (const key of ['vxpModSizeColors', 'vxpModSizeBackgroundColors']) if (key in input && typeof input[key] !== 'boolean') throw new Error('invalidBackup');
    for (const key of ['vxpSettings', 'vxpBgSettings', 'vxpFxSettings', 'vxpLobbySettings']) if (key in input && (!plain(input[key]) || JSON.stringify(input[key]).length > 262144)) throw new Error('invalidBackup');
    const b = input.vxpBgSettings;
    if (b) {
      if ('enabled' in b && typeof b.enabled !== 'boolean') throw new Error('invalidBackup');
      for (const key of ['current', 'currentName']) if (key in b && (typeof b[key] !== 'string' || b[key].length > (key === 'current' ? 200 : 120))) throw new Error('invalidBackup');
      if ('mode' in b && !['auto', 'cover', 'fit', 'stretch'].includes(b.mode)) throw new Error('invalidBackup');
      for (const key of ['dim', 'dimScroll', 'ui', 'blur']) if (key in b && (!Number.isFinite(b[key]) || b[key] < 0 || b[key] > (key === 'blur' ? 24 : 90))) throw new Error('invalidBackup');
      if ('workshop' in b) {
        if (!plain(b.workshop)) throw new Error('invalidBackup');
        for (const key of ['hero', 'tiles', 'panels']) if (key in b.workshop && (!Number.isFinite(b.workshop[key]) || b.workshop[key] < 0 || b.workshop[key] > 100)) throw new Error('invalidBackup');
      }
    }
    return input;
  }
  function decodeImage(text) {
    if (typeof text !== 'string' || text.length > 57 * 1024 * 1024 || !/^data:image\/(?:jpeg|png|webp|avif|gif|bmp|x-ms-bmp);base64,/i.test(text)) throw new Error('invalidBackup');
    try { return decodeWire({ type: text.slice(5, text.indexOf(';')), data: text.slice(text.indexOf(',') + 1) }); }
    catch { throw new Error('invalidBackup'); }
  }
  register('settings', 'backup', container => {
    const input = el('input', { type: 'file', accept: 'application/json,.json', hidden: '', onchange: () => {
      const file = input.files[0]; if (!file) return;
      run(async () => {
        if (file.size > 200 * 1024 * 1024) throw new Error('invalidBackup');
        let backup;
        try { backup = JSON.parse(await file.text()); } catch { throw new Error('invalidBackup'); }
        if (!plain(backup) || backup.format !== 'vxp-popup-backup' || backup.version !== 1 || !Array.isArray(backup.images)) throw new Error('invalidBackup');
        const settings = validateSettings(backup.settings), items = [], ids = new Set();
        for (const image of backup.images) {
          if (!plain(image) || typeof image.id !== 'string' || !image.id || image.id.length > 200 || ids.has(image.id) || typeof image.name !== 'string' || image.name.length > 120) throw new Error('invalidBackup');
          ids.add(image.id);
          items.push(await makeImage(decodeImage(image.data), image.name, image.id, Number.isFinite(image.added) ? image.added : Date.now()));
        }
        if (!confirm(t('importConfirm'))) { status(''); return; }
        // Decode every image first. Runtime puts are individually committed; settings go last.
        await putImages(items); await importSettings(settings); status('imported');
      });
    } });
    container.append(hint('backupHint'), input, el('div', { class: 'row' }, button('export', () => run(async () => {
      const settings = await exportSettings(), exported = await exportImages();
      const blob = new Blob([JSON.stringify({ format: 'vxp-popup-backup', version: 1, settings, images: exported })], { type: 'application/json' });
      if (blob.size > 200 * 1024 * 1024) throw new Error('invalidBackup');
      const url = URL.createObjectURL(blob), link = el('a', { href: url, download: `voxalike-backup-${new Date().toISOString().slice(0, 10)}.json` });
      document.body.append(link); link.click(); link.remove();
      // Keep the download URL alive independently of gallery rerenders.
      const timer = setTimeout(() => URL.revokeObjectURL(url), 30000);
      addEventListener('pagehide', () => { clearTimeout(timer); URL.revokeObjectURL(url); }, { once: true });
      status('exported');
    })), button('import', () => chooseFile(input, 'service'))));
  });
  let updateState = '', updateVersion = '';
  const currentVersion = api.runtime.getManifest().version;
  const repo = 'https://github.com/TheRose20/voxalike-plus-ordaxEd';
  function link(text, href, className = 'link') { return el('a', { href, target: '_blank', rel: 'noopener noreferrer', class: className }, text); }
  register('settings', 'maintenance', container => {
    container.append(el('div', { class: 'row' }, button('check', () => run(async () => {
      updateState = 'checking'; render();
      try {
        const response = await fetch('https://api.github.com/repos/TheRose20/voxalike-plus-ordaxEd/releases/latest', { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
        if (!response.ok) throw new Error('updateError');
        const release = await response.json();
        if (typeof release.tag_name !== 'string' || !/^v?\d+(\.\d+){0,3}$/.test(release.tag_name)) throw new Error('updateError');
        updateVersion = release.tag_name;
        const a = updateVersion.replace(/^v/, '').split('.').map(Number), b = currentVersion.split('.').map(Number);
        let comparison = 0;
        for (let i = 0; i < Math.max(a.length, b.length); i++) { comparison = (a[i] || 0) - (b[i] || 0); if (comparison) break; }
        updateState = comparison > 0 ? 'newer' : 'latest'; status('');
      } catch { updateState = 'updateError'; status('updateError', {}, true); }
    })), button('reload', () => { status('reloading'); setTimeout(() => api.runtime.reload(), 150); })));
    if (updateState) container.append(el('p', { role: 'status' }, t(updateState, { version: updateState === 'latest' ? currentVersion : updateVersion })));
    if (updateState === 'newer') container.append(link(t('download'), `${repo}/releases/latest`), hint('updateHow'));
    const diagnostics = link(t('diagnostics'), 'popup-diagnostics.html');
    diagnostics.addEventListener('click', () => {
      const nodes = [document.documentElement, document.body, ...document.querySelectorAll('main,.subnav,section,select,.themes,.gallery')];
      const layout = { language: document.documentElement.lang, category: selectedCategory, viewport: [innerWidth, innerHeight], nodes: nodes.map(node => ({ tag: node.tagName, class: node.className, width: Math.round(node.getBoundingClientRect().width), client: node.clientWidth, scroll: node.scrollWidth })) };
      diagnostics.href = 'popup-diagnostics.html#' + encodeURIComponent(JSON.stringify(layout));
    });
    container.append(hint('network'), diagnostics);
  });
  register('about', 'features', container => {
    container.append(el('ul', {}, ...['f1', 'f2', 'f3', 'f4', 'f5'].map(key => el('li', {}, t(key)))), hint('disclaimer'));
  });
  register('about', 'community', container => {
    container.append(el('div', { class: 'links' }, link('GitHub', repo), link(t('issues'), `${repo}/issues/new/choose`), link(t('support'), 'https://boosty.to/el_beshuele/donate'), link(t('discord'), 'https://discord.gg/MxfUPQnJYu'), link(t('voxalikeDiscord'), 'https://discord.gg/qE3AkPGH2E')));
  });
  function render() {
    const focusKey = document.activeElement?.dataset.focusKey;
    releaseUrls(); document.documentElement.lang = language() ? 'en' : 'ru';
    document.querySelectorAll('[data-i18n]').forEach(node => { node.textContent = t(node.dataset.i18n); });
    document.querySelectorAll('[data-i18n-label]').forEach(node => { node.setAttribute('aria-label', t(node.dataset.i18nLabel)); });
    for (const tab of ['settings', 'about']) {
      const panel = document.getElementById(tab === 'settings' ? 'settings-content' : 'panel-about'); panel.replaceChildren();
      sections.filter(s => s.tab === tab && (tab !== 'settings' || categories[selectedCategory].includes(s.title))).forEach(s => {
        const container = el('section', {}, el('h2', {}, t(s.title))); s.render(container); panel.append(container);
        container.querySelectorAll('button,input,select,a').forEach((node, index) => { node.dataset.focusKey = `${tab}-${s.title}-${index}`; });
      });
      panel.querySelectorAll('button,input,select').forEach(node => { node.disabled = node.disabled || busy || !ready; });
    }
    status(statusKey, statusArgs, statusError);
    if (!busy && focusKey) document.querySelector(`[data-focus-key="${focusKey}"]`)?.focus({ preventScroll: true });
  }
  const categoryTabs = Array.from(document.querySelectorAll('.subnav [role=tab]'));
  function activateCategory(index, focus = false) {
    selectedCategory = categoryTabs[index].dataset.category;
    categoryTabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index)); tab.tabIndex = i === index ? 0 : -1;
    });
    document.getElementById('settings-content').setAttribute('aria-labelledby', categoryTabs[index].id);
    render();
    document.querySelector('main').scrollTop = 0;
    if (focus) categoryTabs[index].focus();
  }
  const tabs = Array.from(document.querySelectorAll('.tabs [role=tab]'));
  function activateTab(index, focus = false) {
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index)); tab.tabIndex = i === index ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = i !== index;
    });
    if (focus) tabs[index].focus();
  }
  function bindTabs(items, activate) {
    items.forEach((tab, index) => {
      tab.addEventListener('click', () => activate(index));
      tab.addEventListener('keydown', event => {
        const next = { ArrowRight: (index + 1) % items.length, ArrowLeft: (index + items.length - 1) % items.length, Home: 0, End: items.length - 1 }[event.key];
        if (next !== undefined) { event.preventDefault(); activate(next, true); }
      });
    });
  }
  bindTabs(tabs, activateTab);
  bindTabs(categoryTabs, activateCategory);
  if (settingsTab) {
    document.documentElement.dataset.view = 'tab';
    const initialCategory = categoryTabs.findIndex(tab => tab.dataset.category === location.hash.slice(1));
    if (initialCategory >= 0) activateCategory(initialCategory);
  }
  api.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const key of KEYS) if (key in changes) { changedSettings.add(key); values[key] = changes[key].newValue; }
    applyTheme(); if (!busy) render();
  });
  function backgroundsChanged() {
    if (busy) { pendingImages = true; return; }
    return run(async () => { await refreshImages(); status(''); });
  }
  updates.onmessage = backgroundsChanged;
  api.runtime.onMessage.addListener(message => {
    if (message?.type === 'vxp-storage-event' && message.event === 'backgrounds') backgroundsChanged();
    // Notifications are one-way; do not claim the runtime reply channel.
    return false;
  });
  addEventListener('pagehide', () => { releaseUrls(); clearInterval(rainbowTimer); updates.close(); });
  document.getElementById('version').textContent = `v${currentVersion}`;
  render();
  (async () => {
    try { mergeInitialSettings(await storage('get', KEYS)); ready = true; applyTheme(); await refreshImages(); }
    catch (error) { console.error('[VXP popup]', error); status('storageError', {}, true); }
    render();
  })();
})();
