  /* ================================================================== */
  /*  Тосты и стили                                                      */
  /* ================================================================== */
  let toastBox = null;
  function toast(msg, kind = '') {
    const hd = hostDoc();
    if (!hd.body) return;
    if (!toastBox || !toastBox.isConnected || toastBox.ownerDocument !== hd) { toastBox = h('div', { class: 'vxp-toasts' }); hd.body.append(toastBox); }
    const t = h('div', { class: 'vxp-toast ' + kind }, msg);
    toastBox.append(t);
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3000);
  }
  VXP.toast = toast;

  /* ================================================================== */
  /*  Общие виджеты: микрофон, обработка, отсчёт/буфер                   */
  /* ================================================================== */
  const widgets = new Set(); // элементы с ._sync()
  function syncWidgets() { for (const w of widgets) { if (!w.isConnected) { widgets.delete(w); continue; } try { w._sync(); } catch {} } }
  function slider({ label, min, max, step = 1, get, set, fmt, title, onCommit, def = 0 }) {
    const out = h('output');
    const range = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), title });
    const show = (v) => { out.textContent = fmt(v); range.style.setProperty('--p', clamp(((v - min) / (max - min)) * 100, 0, 100) + '%'); };
    range.addEventListener('input', () => { set(+range.value, false); show(+range.value); });
    range.addEventListener('change', () => { set(+range.value, true); onCommit && onCommit(+range.value); });
    range.addEventListener('dblclick', () => { range.value = String(def); set(def, true); show(def); onCommit && onCommit(def); });
    const el = h('label', { class: 'vxp-slider', title }, h('span', null, label), range, out);
    el._sync = () => { const v = get(); if (document.activeElement !== range) range.value = String(v); show(v); };
    el._sync(); widgets.add(el);
    return el;
  }
  /** Крутилка вместо ползунка (те же параметры, что у slider). Тянуть вверх/вниз — менять; при нажатии рядом всплывает увеличенная крутилка;
   *  двойной клик — сброс; стрелки с клавиатуры. Рисуется SVG-дугами, обновляется только при движении. */
  const ROT = { a0: 135, sw: 270 };
  const rotArc = (r, f0, f1) => {
    const pt = (f) => { const a = ((ROT.a0 + ROT.sw * f) * Math.PI) / 180; return [50 + r * Math.cos(a), 50 + r * Math.sin(a)]; };
    const [x0, y0] = pt(f0), [x1, y1] = pt(f1);
    return 'M' + x0.toFixed(2) + ' ' + y0.toFixed(2) + 'A' + r + ' ' + r + ' 0 ' + ((f1 - f0) * ROT.sw > 180 ? 1 : 0) + ' 1 ' + x1.toFixed(2) + ' ' + y1.toFixed(2);
  };
  function rotDialSvg(doc) {
    const NS = 'http://www.w3.org/2000/svg', mk = (n, a) => { const e = doc.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };
    const svg = mk('svg', { viewBox: '0 0 100 100', class: 'vxp-kdial' });
    const track = mk('path', { d: rotArc(38, 0, 1), class: 'kt', fill: 'none', 'stroke-width': 9, 'stroke-linecap': 'round' });
    const val = mk('path', { class: 'kv', fill: 'none', 'stroke-width': 9, 'stroke-linecap': 'round' });
    const dot = mk('circle', { r: 5, class: 'kd' });
    svg.append(track, val, dot);
    svg._draw = (f, bi) => {
      const f0 = bi ? 0.5 : 0, a = Math.min(f0, f), b = Math.max(f0, f);
      val.setAttribute('d', b - a < 0.002 ? '' : rotArc(38, a, b));
      const ang = ((ROT.a0 + ROT.sw * f) * Math.PI) / 180;
      dot.setAttribute('cx', (50 + 38 * Math.cos(ang)).toFixed(2)); dot.setAttribute('cy', (50 + 38 * Math.sin(ang)).toFixed(2));
    };
    return svg;
  }
  function rotKnob({ label, min, max, step = 1, get, set, fmt, title, onCommit, def = 0 }) {
    const doc = document, bi = min < 0 && max > 0;
    const dial = rotDialSvg(doc), out = h('output'), lb = h('span', { class: 'vxp-kl' }, label);
    const box = h('div', { class: 'vxp-kbox' }, dial, out);
    const el = h('div', { class: 'vxp-knob', title: (title || '') + tr('\n\nТяните вверх/вниз — крутилка увеличится. Двойной клик — сброс.', '\n\nDrag up/down — the knob grows. Double-click resets.'), tabindex: '0', role: 'slider', 'aria-valuemin': String(min), 'aria-valuemax': String(max) }, box, lb);
    const dec = (String(step).split('.')[1] || '').length;
    const q = (v) => +clamp(Math.round((v - min) / step) * step + min, min, max).toFixed(dec);
    const frac = (v) => clamp((v - min) / (max - min), 0, 1);
    let cur = q(+get() || 0);
    const show = (v) => { cur = q(+v || 0); dial._draw(frac(cur), bi); out.textContent = fmt(cur); el.setAttribute('aria-valuenow', String(cur)); };
    dial.addEventListener('pointerdown', (e) => {
      if (e.button) return; e.preventDefault(); el.focus();
      dial.setPointerCapture(e.pointerId); el.classList.add('hot');
      const y0 = e.clientY, x0 = e.clientX, v0 = cur, span = 240;
      const move = (ev) => {
        const d = (y0 - ev.clientY) + (ev.clientX - x0) * 0.5, k = ev.shiftKey ? 0.2 : 1;
        const v = q(v0 + (d / span) * (max - min) * k);
        if (v !== cur) { set(v, false); show(v); }
      };
      const up = () => { dial.removeEventListener('pointermove', move); dial.removeEventListener('pointerup', up); dial.removeEventListener('pointercancel', up); el.classList.remove('hot'); set(cur, true); onCommit && onCommit(cur); };
      dial.addEventListener('pointermove', move); dial.addEventListener('pointerup', up); dial.addEventListener('pointercancel', up);
    });
    dial.addEventListener('dblclick', () => { set(def, true); show(def); onCommit && onCommit(def); });
    el.addEventListener('keydown', (e) => {
      const dir = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : 0;
      if (!dir) return; e.preventDefault();
      const v = q(cur + dir * step); set(v, true); show(v); onCommit && onCommit(v);
    });
    el._sync = () => show(get());
    el._sync(); widgets.add(el);
    return el;
  }
  function checkbox({ label, get, set, title }) {
    const cb = h('input', { type: 'checkbox' });
    cb.addEventListener('change', () => { set(cb.checked); syncWidgets(); });
    const el = h('label', { class: 'vxp-check', title }, cb, label);
    el._sync = () => { cb.checked = !!get(); };
    el._sync(); widgets.add(el);
    return el;
  }
  function selectRow({ label, options, get, set, title }) {
    const sel = h('select', { class: 'vxp-select', title }, options.map(([v, t]) => h('option', { value: String(v) }, t)));
    sel.addEventListener('change', () => { set(+sel.value); saveSettings(); syncWidgets(); });
    const el = h('label', { class: 'vxp-inline', title }, h('span', null, label), sel);
    el._sync = () => { sel.value = String(get()); };
    el._sync(); widgets.add(el);
    return el;
  }
  function micControls() {
    const meter = h('div', { class: 'vxp-meter idle', title: tr('Уровень микрофона (виден во время записи)', 'Mic level (shown while recording)') }, h('i'));
    meters.add(meter);
    return h('div', { style: 'display:grid;gap:7px' },
      slider({ label: tr('🎙 Микрофон', '🎙 Microphone'), min: -12, max: 12, get: () => settings.gainDb, set: (v) => { settings.gainDb = v; applyGainAll(); saveSettings(); }, fmt: (v) => fmtSigned(v, tr('дБ', 'dB')) || tr('0 дБ', '0 dB'), title: tr('Усиление микрофона — действует сразу, даже во время записи. Двойной клик — сброс', 'Mic gain — applies instantly, even while recording. Double-click — reset') }),
      meter,
      checkbox({ label: tr('Шумоподавление браузера (как на сайте)', 'Browser noise suppression (like the site)'), get: () => settings.studioNs !== false, set: (v) => { settings.studioNs = v; saveSettings(); }, title: tr('Для записи в студии: эхо- и шумоподавление браузера, как у микрофона на странице сайта. Убирает комнату и шум; если «съедает» слоги — выключи. Действует со следующей записи.', 'For studio recording: browser echo and noise suppression, like the mic on the site page. Removes room and noise; turn off if it eats syllables. Applies from the next recording.') }),
      checkbox({ label: tr('Слушать себя при записи', 'Hear myself while recording'), get: () => settings.monitorSelf, set: (v) => { settings.monitorSelf = v; saveSettings(); updateMonitorAll(); }, title: tr('Свой голос в наушниках во время записи', 'Your own voice in headphones while recording') }),
    );
  }
  function timingControls() {
    return h('div', { style: 'display:grid;gap:6px' },
      selectRow({ label: tr('Отсчёт перед записью', 'Countdown before recording'), options: [[0, tr('нет', 'none')], [3, tr('3 с', '3 s')], [5, tr('5 с', '5 s')]], get: () => settings.countdown, set: (v) => { settings.countdown = v; }, title: tr('Обратный отсчёт 3-2-1 после нажатия «Записать»', '3-2-1 countdown after you press Record') }),
      selectRow({ label: tr('Буфер после реплики', 'Buffer after the line'), options: [[0, tr('нет', 'none')], [3, tr('3 с', '3 s')], [5, tr('5 с', '5 s')], [8, tr('8 с', '8 s')]], get: () => settings.tailSec, set: (v) => { settings.tailSec = v; }, title: tr('Запись продолжается после конца реплики — опоздавшую фразу можно перетащить влево', 'Recording continues after the line ends — drag a late phrase to the left') }),
      checkbox({ label: tr('Звук отсчёта', 'Countdown beeps'), get: () => settings.countBeep, set: (v) => { settings.countBeep = v; saveSettings(); } }),
    );
  }
  /** Прослушать дубль без шумодава / с ним (для сравнения). */
  function abPlay(target, withFx) {
    const t = target(); if (!t) return toast(tr('Нет записи', 'No take'), 'err');
    if (player.playing) return player.stop();
    const m = t.model, p = { ...m.params };
    if (withFx && !p.denoise) return toast(tr('Сначала поднимите «Шумодав» выше 0', 'Raise “Denoise” above 0 first'), 'err');
    if (!withFx) p.denoise = 0;
    const x = renderModel(Object.assign({}, m, { params: p, _rk: null, _r: null }));
    player.play({ tracks: [{ samples: x, sr: m.sr, startSec: 0, gain: 1 }], dur: x.length / m.sr + 0.1 });
  }
  /** Прослушать дорожку с подменой параметров (для модулей: «с эффектом» / «без»). */
  function abPatch(target, patch) {
    const t = target(); if (!t) return toast(tr('Нет записи', 'No take'), 'err');
    if (player.playing) return player.stop();
    const m = t.model, p = Object.assign({}, m.params, patch);
    const x = renderModel(Object.assign({}, m, { params: p, _rk: null, _r: null }));
    player.play({ tracks: [{ samples: x, sr: m.sr, startSec: 0, gain: 1 }], dur: x.length / m.sr + 0.1 });
  }
  /** Выбор «движка» шумодава: обычный или нейросеть (если подключён vxp-denoise.js). */
  function nnMode(commit, bare) {
    const opts = [['', tr('Обычный', 'Classic')], ['gtcrn', tr('Нейросеть · сильная', 'Neural · strong')], ['rnnoise', tr('Нейросеть · лёгкая', 'Neural · light')]];
    const sel = h('select', { class: 'vxp-select', title: tr('Классический шумодав хорош против ровного шума. Нейросети отличают голос от шума по звуку: сильная лучше против клавиатуры, мышки и посторонних голосов, лёгкая быстрее', 'Classic suits steady noise. Neural nets tell voice from noise by sound: strong handles keyboard, mouse and other voices, light is faster') }, opts.map(([v, t]) => h('option', { value: v }, t)));
    sel.addEventListener('change', () => {
      settings.fx.nn = sel.value; saveSettings();
      if (sel.value && !nnReady(sel.value)) {
        if (VXP.nn) { toast(tr('Нейросеть ещё загружается, пока работает обычный шумодав. Повторите через несколько секунд', 'The neural net is still loading, classic denoise is used meanwhile. Try again in a few seconds'), 'warn'); VXP.nn.load(sel.value).then(() => { if (settings.fx.nn === sel.value) commit(); }); }
        else toast(tr('Модуль нейросети (vxp-denoise.js) не подключён', 'The neural module (vxp-denoise.js) is not installed'), 'err');
      }
      commit();
    });
    const el = bare ? sel : h('label', { class: 'vxp-inline', title: sel.title }, h('span', null, tr('Режим', 'Mode')), sel);
    el._sync = () => { sel.value = settings.fx.nn || ''; };
    el._sync(); widgets.add(el);
    return el;
  }
  /** Режим шумодава тремя табличками друг под другом: сильная нейросеть, лёгкая, обычный. */
  function nnTiles(commit) {
    const opts = [['gtcrn', tr('Нейро · сильная', 'Neural · strong'), tr('Сильная нейросеть: лучше против клавиатуры, мышки и посторонних голосов', 'Strong neural net: better against keyboard, mouse and stray voices')], ['rnnoise', tr('Нейро · лёгкая', 'Neural · light'), tr('Лёгкая нейросеть: мягче и быстрее', 'Light neural net: gentler and faster')], ['', tr('Обычный', 'Classic'), tr('Классический шумодав: хорош против ровного шума — шипения, гула, вентилятора', 'Classic denoise: good against steady noise — hiss, hum, fan')]];
    const btns = opts.map(([v, t, tt]) => h('button', { class: 'vxp-nntile', type: 'button', title: tt, 'data-v': v, onclick: () => {
      settings.fx.nn = v; saveSettings();
      if (v && !nnReady(v)) {
        if (VXP.nn) { toast(tr('Нейросеть ещё загружается, пока работает обычный шумодав. Повторите через несколько секунд', 'The neural net is still loading, classic denoise is used meanwhile. Try again in a few seconds'), 'warn'); VXP.nn.load(v); }
        else toast(tr('Модуль нейросети (vxp-denoise.js) не подключён', 'The neural module (vxp-denoise.js) is not installed'), 'err');
      }
      syncWidgets(); commit();
    } }, t));
    const el = h('div', { class: 'vxp-nntiles' }, ...btns);
    el._sync = () => { const cur = settings.fx.nn || ''; btns.forEach((b) => b.classList.toggle('on', b.dataset.v === cur)); };
    el._sync(); widgets.add(el);
    return el;
  }
  const IC = { flag: ['M5 21V4', 'M5 4h11l-2.5 4L16 12H5'], cut: ['M6 9a3 3 0 100-6 3 3 0 000 6z', 'M6 21a3 3 0 100-6 3 3 0 000 6z', 'M20 4L8.1 15.9', 'M14.5 14.5L20 20', 'M8.1 8.1L12 12'], trash: ['M4 7h16', 'M10 11v6', 'M14 11v6', 'M6 7l1 13h10l1-13', 'M9 7V4h6v3'], sync: ['M20 11a8 8 0 00-14.9-3', 'M4 4v4h4', 'M4 13a8 8 0 0014.9 3', 'M20 20v-4h-4'], phones: ['M4 15v-3a8 8 0 0116 0v3', 'M4 15h3v5H5a1 1 0 01-1-1z', 'M20 15h-3v5h2a1 1 0 001-1z'], skipb: ['M6 5v14', 'M19 5v14l-10-7z'], skipf: ['M18 5v14', 'M5 5v14l10-7z'], undo: ['M9 14L4 9l5-5', 'M4 9h10a6 6 0 010 12h-3'], reset: ['M4 12a8 8 0 108-8', 'M4 4v5h5'], play: ['M8 5.5v13l11-6.5z'], stop: ['M7 7h10v10H7z'], keys: ['M4 7h16v10H4z', 'M7.5 10.5h.01M11 10.5h.01M14.5 10.5h.01M8 14h8'], chat: ['M21 11.5a8.5 8.5 0 01-12.3 7.6L3.5 20.5l1.5-4.6A8.5 8.5 0 1121 11.5z', 'M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01'], mic: ['M12 3a3 3 0 013 3v6a3 3 0 01-6 0V6a3 3 0 013-3z', 'M5 11a7 7 0 0014 0', 'M12 18v3'], eq: ['M4 7h9', 'M17 7h3', 'M4 17h3', 'M11 17h9', 'M15 4v6', 'M9 14v6'], room: ['M12 3l8 4.5v9L12 21l-8-4.5v-9z', 'M12 12l8-4.5', 'M12 12v9', 'M12 12L4 7.5'], echo: ['M8 8a6 6 0 000 8', 'M12 5a10 10 0 000 14', 'M16 3a13 13 0 000 18'], vol: ['M3 10v4h4l5 4V6L7 10z', 'M16 9a4 4 0 010 6', 'M18.5 6.5a8 8 0 010 11'], note: ['M9 18V6l10-2v12', 'M9 18a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z', 'M19 16a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z'], clock: ['M21 12a9 9 0 11-18 0 9 9 0 0118 0z', 'M12 7v5l3 2'], nr: ['M12 3l1.5 5L18 6l-2 4.5 5 1.5-5 1.5 2 4.5-4.5-2L12 21l-1.5-5L6 18l2-4.5L3 12l5-1.5L6 6l4.5 2z'], wave: ['M3 12h2', 'M7 7v10', 'M11 4v16', 'M15 8v8', 'M19 10v4'], cog: ['M15 12a3 3 0 11-6 0 3 3 0 016 0z', 'M19 12a7 7 0 00-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 00-2-1.2L14 3h-4l-.6 2.7a7 7 0 00-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 005 12a7 7 0 00.1 1.2l-2 1.5 2 3.4 2.3-1a7 7 0 002 1.2L10 21h4l.6-2.7a7 7 0 002-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z'] };
  function svgIcon(name) {
    const NS = 'http://www.w3.org/2000/svg', el = document.createElementNS(NS, 'svg');
    el.setAttribute('viewBox', '0 0 24 24'); el.setAttribute('class', 'vxp-ic');
    for (const d of IC[name] || []) { const pa = document.createElementNS(NS, 'path'); pa.setAttribute('d', d); el.appendChild(pa); }
    return el;
  }
  const iconLabel = (ic, t) => h('span', { class: 'vxp-lb' }, svgIcon(ic), t);
  const fmtSemi = (v) => (v ? fmtSigned(v, tr('пт', 'st')) : '0');
  /** Обработка: target() → {model, apply()} | null */
  function fxControls(target) {
    let timer = 0;
    const commit = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const t = target(); if (!t) return;
        for (const k of FX_KEYS) t.model.params[k] = cloneJ(settings.fx[k]);
        t.apply();
      }, 60);
    };
    const set = (k) => (v, done) => { settings.fx[k] = v; if (done) { saveSettings(); commit(); } };
    const fxBtn = h('button', { class: 'vxp-btn wide link', type: 'button', title: tr('Эквалайзер со спектром, компрессор, дэ-эссер и лимитер для вашей дорожки', 'Spectrum EQ, compressor, de-esser and limiter for your track'), onclick: () => openFxStudio(target, commit) }, iconLabel('eq', 'ORDAX FX · ' + tr('эквалайзер и динамика', 'EQ & dynamics')));
    const spaceSet = (patch, done) => { settings.fx.space = Object.assign({}, settings.fx.space, patch); if (done) { saveSettings(); commit(); } };
    const typeBtns = [['room', tr('Комната', 'Room')], ['hall', tr('Зал', 'Hall')], ['echo', tr('Эхо', 'Echo')]].map(([t, l]) =>
      h('button', { class: 'vxp-btn small', type: 'button', 'data-t': t, title: { room: tr('Небольшое помещение — голос «живее»', 'A small room — a livelier voice'), hall: tr('Большой зал с длинным хвостом', 'A big hall with a long tail'), echo: tr('Повторы с затухающим тоном', 'Repeats that fade and darken') }[t], onclick: () => { spaceSet({ type: t }, true); if (!settings.fx.space.mix) spaceSet({ mix: 25 }, true); syncWidgets(); } }, l));
    const reverbOn = checkbox({ label: '', get: () => settings.fx.space.mix > 0, set: (v) => { if (v) spaceSet({ mix: settings.spaceLast || 30 }, true); else { if (settings.fx.space.mix > 0) settings.spaceLast = settings.fx.space.mix; spaceSet({ mix: 0 }, true); } syncWidgets(); }, title: tr('Выключить/включить с прежним смешиванием', 'Turn off/on with the previous mix') });
    const preKnob = rotKnob({ label: tr('Задержка', 'Pre-delay'), min: 0, max: 120, step: 1, def: 15, get: () => (settings.fx.space.pre == null ? (settings.fx.space.type === 'hall' ? 28 : 12) : settings.fx.space.pre), set: (v, d) => spaceSet({ pre: v }, d), fmt: (v) => v + ' ' + tr('мс', 'ms'), title: tr('Задержка (pre-delay): пауза между голосом и началом реверберации. Больше — голос разборчивее и «чище» перед хвостом. Для «Эха» не используется', 'Pre-delay: gap between the voice and the start of the reverb. More — clearer voice before the tail. Not used by Echo') });
    const spaceBox = h('div', { style: 'display:grid;gap:8px' },
      h('div', { class: 'vxp-pnh' }, svgIcon('echo'), h('b', null, tr('Реверберация', 'Reverb')), reverbOn),
      h('div', { class: 'vxp-row' }, ...typeBtns),
      h('div', { class: 'vxp-knobrow vxp-k3' },
      rotKnob({ label: tr('Размер', 'Size'), min: 0, max: 100, step: 1, def: 50, get: () => settings.fx.space.size, set: (v, d) => spaceSet({ size: v }, d), fmt: (v) => v + '%', title: tr('Размер помещения / время между повторами', 'Room size / time between repeats') }),
      rotKnob({ label: tr('Смешивание', 'Mix'), min: 0, max: 100, step: 1, def: 0, get: () => settings.fx.space.mix, set: (v, d) => { spaceSet({ mix: v }, d); if (d) syncWidgets(); }, fmt: (v) => (v ? v + '%' : tr('выкл', 'off')), title: tr('Сколько «пространства» добавить. Двойной клик — выключить', 'How much space to add. Double-click — off') }),
      preKnob));
    spaceBox._sync = () => { preKnob.classList.toggle('na', settings.fx.space.type === 'echo'); const sp = settings.fx.space; typeBtns.forEach((b) => b.classList.toggle('primary', b.dataset.t === sp.type && !!sp.mix)); };
    spaceBox._sync(); widgets.add(spaceBox);
    /* блоки модулей раскладываются по группам: voice | noise | space | pro (по умолчанию — voice) */
    const mkExtra = (group) => {
      const host = h('div', { style: 'display:grid;gap:7px' });
      host._fill = () => { host.textContent = ''; for (const e of VXP.fxExtras) { if ((e.group || (e.id === 'room' ? 'space' : 'voice')) !== group) continue; try { host.appendChild(e.build({ commit, target, ab: (patch) => abPatch(target, patch) })); } catch (er) { console.warn('[Voxalike+OrdaxEd] fx extra', er); } } };
      host._fill(); fxExtraHosts.add(host);
      return host;
    };
    const reset = h('button', { class: 'vxp-btn small', type: 'button', onclick: () => { settings.fx = defFx(); saveSettings(); syncWidgets(); commit(); } }, tr('Сбросить всё', 'Reset all'));
    const grid = 'display:grid;gap:7px';
    const voiceBox = h('div', { class: 'vxp-vbox', style: grid },
      h('div', { class: 'vxp-pnh' }, svgIcon('wave'), h('b', null, tr('Голос', 'Voice'))),
      h('div', { class: 'vxp-knobrow' },
        rotKnob({ label: iconLabel('vol', tr('Громкость', 'Volume')), min: -12, max: 12, get: () => settings.fx.gain, set: set('gain'), fmt: (v) => fmtSigned(v, tr('дБ', 'dB')) || tr('0 дБ', '0 dB'), title: tr('Громкость моей дорожки (с защитой от перегруза). Двойной клик — сброс', 'Volume of my track (overload-protected). Double-click — reset') }),
        rotKnob({ label: iconLabel('note', tr('Питч', 'Pitch')), min: -12, max: 12, step: 1, get: () => settings.fx.pitch, set: set('pitch'), fmt: fmtSemi, title: tr('Высота голоса в полутонах, длительность не меняется. Двойной клик — сброс', 'Voice pitch in semitones, duration unchanged. Double-click — reset') }),
        rotKnob({ label: iconLabel('clock', tr('Скорость', 'Speed')), min: 0.5, max: 2, step: 0.05, def: 1, get: () => settings.fx.speed, set: set('speed'), fmt: (v) => '×' + (+v).toFixed(2), title: tr('Темп моей дорожки: быстрее — короче, медленнее — длиннее. Высота голоса не меняется. Двойной клик — сброс', 'Tempo of my track: faster — shorter, slower — longer. Pitch unchanged. Double-click — reset') })),
    );
    const nrAB = h('div', { class: 'vxp-ab' },
      h('button', { class: 'vxp-btn small', type: 'button', title: tr('Послушать мою дорожку без шумодава (повторный клик — стоп)', 'Listen to my track without denoise (click again to stop)'), onclick: () => abPlay(target, false) }, tr('▶ Без', '▶ Without')),
      h('button', { class: 'vxp-btn small', type: 'button', title: tr('Послушать мою дорожку с шумодавом', 'Listen to my track with denoise'), onclick: () => abPlay(target, true) }, tr('▶ С шумодавом', '▶ With denoise')));
    const nrPop = h('div', { class: 'vxp-nrpop' }, h('div', { class: 'vxp-nrh' }, tr('Профиль шума', 'Noise profile')), profileRow(), nrAB);
    const nrGear = h('button', { class: 'vxp-btn vxp-gear', type: 'button', title: tr('Профиль шума, «Запомнить шум», сравнение', 'Noise profile, “Learn noise”, compare'), onclick: (e) => { e.stopPropagation(); nrPop.classList.toggle('open'); } }, svgIcon('cog'));
    document.addEventListener('pointerdown', (e) => { if (nrPop.classList.contains('open') && !nrPop.contains(e.target) && !nrGear.contains(e.target)) nrPop.classList.remove('open'); }, true);
    const nrBody = h('div', { class: 'vxp-nrbody vxp-nrgrid' },
      rotKnob({ label: tr('Сила', 'Strength'), min: 0, max: 100, step: 5, def: 0, get: () => settings.fx.denoise, set: (v, d) => { settings.fx.denoise = v; if (d) { saveSettings(); commit(); syncWidgets(); } }, fmt: (v) => (v ? v + '%' : tr('выкл', 'off')), title: tr('Убирает постоянный фон с готовой записи: шипение, гул, вентилятор. Двойной клик — выключить', 'Removes steady background from the finished take: hiss, hum, fan. Double-click — off') }),
      h('div', { class: 'vxp-nrsel' }, nnTiles(commit)));
    const noiseBox = h('div', { class: 'vxp-nrbox', style: grid },
      h('div', { class: 'vxp-pnh' }, svgIcon('nr'), h('b', null, tr('Шумодав', 'Noise suppression')),
        h('div', { class: 'vxp-nrtools' }, nrGear, checkbox({ label: '', get: () => settings.fx.denoise > 0, set: (v) => { if (v) settings.fx.denoise = settings.nrLast || 40; else { if (settings.fx.denoise > 0) settings.nrLast = settings.fx.denoise; settings.fx.denoise = 0; } saveSettings(); commit(); syncWidgets(); }, title: tr('Выключить/включить с прежней силой', 'Turn off/on with the previous strength') }))),
      nrBody, nrPop,
      mkExtra('noise'),
    );
    noiseBox._sync = () => nrBody.classList.toggle('off', !(settings.fx.denoise > 0)); noiseBox._sync(); widgets.add(noiseBox);
    const spaceWrap = h('div', { class: 'vxp-fxpair' }, h('div', { class: 'vxp-pn' }, spaceBox), h('div', { class: 'vxp-pn' }, mkExtra('space')));
    const proOnBox = checkbox({ label: tr('Эквалайзер включён', 'EQ on'), get: () => !settings.fx.proOff, set: (v) => { settings.fx.proOff = !v; saveSettings(); commit(); }, title: tr('Выключает эквалайзер, компрессор, дэ-эссер и лимитер сразу — настройки сохраняются', 'Bypasses EQ, compressor, de-esser and limiter at once — settings are kept') });
    const proPreset = h('select', { class: 'vxp-select', title: tr('Быстрые пресеты эквалайзера и динамики (подставят значения во все блоки)', 'Quick EQ and dynamics presets (fill in all blocks)') },
      h('option', { value: '' }, tr('🎚 Пресет эквалайзера…', '🎚 EQ preset…')), ...FX_PRESETS().map((x) => h('option', { value: x[0] }, x[1])));
    proPreset.addEventListener('change', () => { const id = proPreset.value; proPreset.value = ''; if (id && applyFxPreset(id)) { syncWidgets(); commit(); } });
    const proBox = h('div', { style: grid }, h('div', { class: 'vxp-row' }, fxBtn), proPreset, proOnBox, mkExtra('pro'));
    const foot = h('div', { style: grid },
      h('div', { class: 'vxp-inline', style: 'justify-content:space-between;align-items:center;gap:8px' },
        h('div', { class: 'vxp-hint', style: 'flex:1' }, tr('Применяется к записи и сохраняется для следующих дублей.', 'Applied to the take and kept for the next takes.')), reset),
    );
    const dxSet = (k) => (v, d) => { settings.fx[k] = v; if (d) { saveSettings(); commit(); } };
    const dxFmt = (v) => (v ? v + '%' : tr('выкл', 'off'));
    const dxOnBox = checkbox({ label: tr('Пространство включено', 'Space on'), get: () => !settings.fx.dxOff, set: (v) => { settings.fx.dxOff = !v; saveSettings(); commit(); }, title: tr('Выключает «Расстояние» и «Воздух» сразу — настройки сохраняются', 'Bypasses Distance and Air at once — settings are kept') });
    const distAirBox = h('div', { style: 'display:grid;gap:8px' },
      dxOnBox,
      h('div', { class: 'vxp-knobrow vxp-k2' },
        rotKnob({ label: tr('Расстояние', 'Distance'), min: 0, max: 100, step: 1, def: 0, get: () => settings.fx.dist || 0, set: dxSet('dist'), fmt: dxFmt, title: tr('Отдаляет голос: меньше верхов и «близкого» баса, прямой звук тише, добавляются лёгкие ранние отражения (без хвоста реверберации). Двойной клик — сброс', 'Pushes the voice away: less highs and proximity bass, quieter direct sound, light early reflections (no reverb tail). Double-click resets') }),
        rotKnob({ label: tr('Воздух', 'Air'), min: 0, max: 100, step: 1, def: 0, get: () => settings.fx.air || 0, set: dxSet('air'), fmt: dxFmt, title: tr('Добавляет верхам «воздух» и присутствие: подъём верхов и тонкие гармоники выше 6 кГц (как Fresh Air). Двойной клик — сброс', 'Adds air and presence: a high-frequency lift plus subtle harmonics above 6 kHz (like Fresh Air). Double-click resets') })));
    const chSet = (patch, d) => { settings.fx.choir = Object.assign({ on: false, n: 4, spread: 50, tone: 0, mix: 60 }, settings.fx.choir, patch); if (d) { saveSettings(); commit(); } };
    const chGet = (k, d) => (settings.fx.choir && settings.fx.choir[k] != null ? settings.fx.choir[k] : d);
    const choirOn = checkbox({ label: tr('Хор включён', 'Choir on'), get: () => !!chGet('on', false), set: (v) => chSet({ on: v }, true), title: tr('Включает эффект толпы: двойники голоса со своей задержкой, питчем и тембром', 'Turns on the crowd effect: voice doubles with their own delay, pitch and timbre') });
    const choirBox = h('div', { style: 'display:grid;gap:8px' }, choirOn,
      h('div', { class: 'vxp-knobrow vxp-k4' },
        rotKnob({ label: tr('Голоса', 'Voices'), min: 1, max: 8, step: 1, def: 4, get: () => chGet('n', 4), set: (v, d) => chSet({ n: v }, d), fmt: (v) => String(v), title: tr('Сколько двойников добавить (1–8)', 'How many doubles to add (1–8)') }),
        rotKnob({ label: tr('Разность', 'Spread'), min: 0, max: 100, step: 1, def: 50, get: () => chGet('spread', 50), set: (v, d) => chSet({ spread: v }, d), fmt: (v) => v + '%', title: tr('Насколько двойники отличаются от голоса: задержка, питч, тембр, «плавание». 0 — почти копии, 100 — толпа', 'How much the doubles differ from the voice: delay, pitch, timbre, drift. 0 — near copies, 100 — a crowd') }),
        rotKnob({ label: tr('Тон', 'Tone'), min: 0, max: 100, step: 1, def: 0, get: () => chGet('tone', 0), set: (v, d) => chSet({ tone: v }, d), fmt: (v) => (v ? v + '%' : tr('выкл', 'off')), title: tr('Разброс высоты голосов: одни звучат выше, другие ниже (до ±3 полутонов), чтобы казалось, что поют разные люди. Двойной клик — сброс', 'Pitch spread between voices: some higher, some lower (up to ±3 semitones) so they sound like different people. Double-click resets') }),
        rotKnob({ label: tr('Громкость', 'Level'), min: 0, max: 100, step: 1, def: 60, get: () => chGet('mix', 60), set: (v, d) => chSet({ mix: v }, d), fmt: (v) => v + '%', title: tr('Громкость хора относительно голоса', 'Choir level relative to the voice') })));
    /* отдельные блоки: каждый сворачивается сам по себе */
    return {
      main: h('div', { class: 'vxp-fxwrap', style: 'display:grid;gap:8px' }, h('div', { class: 'vxp-fxpair' }, h('div', { class: 'vxp-pn' }, voiceBox), h('div', { class: 'vxp-pn' }, noiseBox)), foot),
      effector: h('div', { class: 'vxp-xr' }, mkExtra('voice')),
      pro: proBox,
      space: spaceWrap,
      distair: distAirBox,
      choir: choirBox,
    };
  }
  const fxExtraHosts = new Set();
  const meters = new Set();
  const nrStats = new Set();
  /** Шумодав микрофона: переключатель, сила, живой индикатор подавления. */
  function nrControls() { return profileRow(); }
  function profileRow() {
    const info = h('div', { class: 'vxp-hint' });
    info._sync = () => { info.textContent = settings.nrProf ? tr('✓ Запомнен: шумодав знает ваш фон с первой секунды.', '✓ Learned: the suppressor knows your background from the first second.') : tr('Не записан: фон определяется автоматически (на старте чуть хуже). Молчите 2,5 секунды — и очистка станет точнее.', 'Not recorded: the background is detected automatically. Stay silent for 2.5 s to make it more precise.'); };
    info._sync(); widgets.add(info);
    const learn = h('button', { class: 'vxp-btn small', type: 'button', title: tr('Молчите 2,5 секунды: шумодав запомнит ваш фон и будет убирать его точнее. Нужен доступ к микрофону', 'Stay silent for 2.5 s: the suppressor learns your background and removes it more precisely. Needs microphone access') }, tr('🎯 Запомнить шум', '🎯 Learn noise'));
    const clear = h('button', { class: 'vxp-btn small', type: 'button', title: tr('Забыть профиль', 'Forget the profile'), onclick: () => { settings.nrProf = null; saveSettings(); audioHook.setProf && audioHook.setProf(); syncWidgets(); toast(tr('Профиль шума сброшен', 'Noise profile cleared')); } }, tr('Сбросить', 'Clear'));
    learn.addEventListener('click', async () => {
      if (learn.disabled || !audioHook.learn) return;
      learn.disabled = true;
      const label = learn.textContent;
      toast(tr('Молчите 2,5 секунды…', 'Stay silent for 2.5 s…'));
      let left = 3, t = setInterval(() => { learn.textContent = '… ' + Math.max(0, --left) + ' ' + tr('с', 's'); }, 1000);
      learn.textContent = '… 3 ' + tr('с', 's');
      try {
        const r = await audioHook.learn(2.5);
        settings.nrProf = { sr: r.sr, p: r.prof.map((v) => +v.toPrecision(4)) };
        saveSettings(); audioHook.setProf && audioHook.setProf(); syncWidgets();
        toast(tr('Шум запомнен', 'Noise learned'));
      } catch (e) { toast(tr('Не удалось: нужен доступ к микрофону', 'Failed: microphone access is required'), 'err'); console.warn('[Voxalike+OrdaxEd] learn', e); }
      clearInterval(t); learn.textContent = label; learn.disabled = false;
    });
    learn.style.flex = '1 1 auto';
    return h('div', { style: 'display:grid;gap:6px' }, h('div', { class: 'vxp-row' }, learn, clear), info);
  }
  function tickNR() {
    const n = audioHook.last, on = !!(n && n.nrNode);
    for (const st of nrStats) {
      if (!st.isConnected) { nrStats.delete(st); continue; }
      st.classList.toggle('on', on);
      const red = on ? clamp(n.nrRed, 0, 30) : 0;
      st.firstChild.firstChild.style.width = (red / 30 * 100) + '%';
      st.lastChild.textContent = !settings.nr ? tr('выключен', 'off') : on ? tr('подавление −', 'reduction −') + red.toFixed(1) + ' ' + tr('дБ', 'dB') : tr('включится при записи', 'starts on recording');
    }
  }
  function tickMeters() {
    tickNR();
    const lvl = meterLevel();
    for (const m of meters) {
      if (!m.isConnected) { meters.delete(m); continue; }
      m.classList.toggle('idle', lvl == null);
      if (lvl != null) { m.firstChild.style.width = clamp(Math.sqrt(lvl) * 100, 0, 100) + '%'; m.style.setProperty('--w', m.clientWidth + 'px'); }
    }
    raf(tickMeters);
  }
  raf(tickMeters);

  /* ---------- отсчёт ---------- */
  /** Показывает 3-2-1 поверх rectEl (или внутри host). Возвращает true, если не отменён. */
  function countdown(secs, { rectEl, host } = {}) {
    return new Promise((resolve) => {
      if (!secs) return resolve(true);
      const num = h('b'), el = h('div', { class: 'vxp-count' + (host ? ' in' : ''), title: tr('Клик или Esc — отмена', 'Click or Esc — cancel') }, num, h('small', null, tr('Приготовьтесь · Esc — отмена', 'Get ready · Esc — cancel')));
      if (host) host.append(el);
      else {
        const r = (rectEl && rectEl.getBoundingClientRect()) || { left: innerWidth / 2 - 150, top: innerHeight / 2 - 100, width: 300, height: 200 };
        Object.assign(el.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
        hostDoc().body.append(el);
      }
      const hd = hostDoc();
      let n = secs, timer = 0, done = false;
      const finish = (ok) => { if (done) return; done = true; wct(timer); el.remove(); hd.removeEventListener('keydown', onKey, true); resolve(ok); };
      const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); } };
      hd.addEventListener('keydown', onKey, true);
      el.addEventListener('click', () => finish(false));
      const tick = () => {
        if (n <= 0) { if (settings.countBeep) beep(1320, 0.18, 0.14); finish(true); return; }
        num.textContent = String(n);
        num.style.animation = 'none'; void num.offsetWidth; num.style.animation = '';
        if (settings.countBeep) beep(880, 0.1, 0.1);
        n--; timer = wst(tick, 1000);
      };
      tick();
    });
  }

  /* ================================================================== */
