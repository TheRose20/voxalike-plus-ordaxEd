/* ================================================================== */
/*  Плеер на экране итогов: пауза, перемотка, синхронизация            */
/* ================================================================== */
/* Сайт на экране итогов сам ставит голоса и музыку на шкалу времени AudioContext (AudioBufferSource.start(when)),
   а ролик крутит отдельно и без кнопок. Мы запоминаем эти источники и поверх сайта рисуем панель:
   — пауза = ctx.suspend() + video.pause(); — перемотка = те же буферы запускаем заново с нужной секунды, ролик ставим туда же;
   — если ролик подвис (waiting/seeking), звук ждёт его, а не убегает; небольшой уход ролика гасим скоростью, большой — перемоткой.
   Обработчики 'ended' сайта вызываются один раз и только от актуального источника, чтобы перемотка не «закончила» экран раньше времени. */
(() => {
  const ABS = window.AudioBufferSourceNode, ASS = window.AudioScheduledSourceNode, AC = window.AudioContext;
  if (!ABS || !ASS || !AC || !AudioNode.prototype.connect) return;
  const nConnect = AudioNode.prototype.connect;
  const nStart = ABS.prototype.start;
  const nStop = ASS.prototype.stop;
  const nAdd = EventTarget.prototype.addEventListener;
  const nRemove = EventTarget.prototype.removeEventListener;

  const edges = new WeakMap();      // узел -> [[куда, выход, вход]]
  const recOf = new WeakMap();      // исходный узел -> запись
  const endH = new WeakMap();       // узел -> [{ fn, w }] обработчики 'ended'
  const propH = new WeakMap();      // узел -> { fn, stub } для onended
  const byCtx = new Map();          // ctx -> сессия
  let seq = 0;

  const isOwn = (ctx) => {
    try { return ctx === vctx || [...ctxByRate.values()].includes(ctx); } catch { return false; }
  };

  /* ---------- перехват ---------- */
  AudioNode.prototype.connect = function (dest) {
    try { if (!isOwn(this.context)) { let a = edges.get(this); if (!a) edges.set(this, (a = [])); a.push([dest, arguments[1], arguments[2]]); } } catch {}
    return nConnect.apply(this, arguments);
  };

  ABS.prototype.start = function (when, offset, dur) {
    try { if (settings.resultsPlayer !== false) capture(this, when, offset, dur); } catch {}
    return nStart.apply(this, arguments);
  };

  ASS.prototype.stop = function (when) {
    try {
      const rec = recOf.get(this);
      if (rec && !rec.dead && (when == null || when <= this.context.currentTime + 0.02)) {
        rec.dead = true;
        if (rec.cur && rec.cur !== this) { try { nStop.call(rec.cur); } catch {} }
      }
    } catch {}
    return nStop.apply(this, arguments);
  };

  /* Сайт ставит просмотр на паузу и перематывает его назад, когда от сервера приходят сообщения о других игроках (выход/вход/досмотрел),
     а потом перезагружает ролик. Паузу и перемотку назад, которые код сайта делает сразу после такого сообщения (мы их не вызывали), пропускаем.
     Только для ролика на экране премьеры. */
  const KEEP_MS = 1500;
  const siteGuard = (el) => {
    try {
      const now = performance.now();
      return settings.resultsPlayer !== false && settings.keepPlaying !== false && el instanceof HTMLVideoElement && !U.own
        && now >= U.quietUntil && VXP.wsAt && now - VXP.wsAt < KEEP_MS && /^blob:/.test(el.currentSrc || el.src || '')
        && el.duration >= 5 && el.closest && !!el.closest('.dub-premiere-panel');
    } catch { return false; }
  };
  const nPause = HTMLMediaElement.prototype.pause;
  HTMLMediaElement.prototype.pause = function () {
    if (!this.paused && !this.ended && siteGuard(this)) { U.ignored = (U.ignored || 0) + 1; return; }
    return nPause.apply(this, arguments);
  };
  try {
    const ct = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
    if (ct && ct.set) Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
      configurable: true, enumerable: ct.enumerable, get: ct.get,
      set(v) {
        try { if (!this.paused && !this.ended && v < this.currentTime - 0.5 && siteGuard(this)) { U.ignoredSeek = (U.ignoredSeek || 0) + 1; return; } } catch {}
        return ct.set.call(this, v);
      },
    });
  } catch {}
  const setCT = (x, t) => { U.own = true; try { x.currentTime = t; } catch {} U.own = false; };

  /* Сайт параллельно записывает показ (скрытые видео + MediaRecorder). Их надо ставить на паузу вместе с показом и не трогать скоростью/перемоткой,
     иначе в готовый ролик попадут паузы и сбитая скорость. Запоминаем, что сайт брал в captureStream и какие записи идут. */
  const capVideos = new Set(), recorders = new Set();
  try {
    const ncap = HTMLMediaElement.prototype.captureStream;
    if (ncap) HTMLMediaElement.prototype.captureStream = function () { try { if (this instanceof HTMLVideoElement) capVideos.add(this); } catch {} return ncap.apply(this, arguments); };
    const MR = window.MediaRecorder;
    if (MR) window.MediaRecorder = new Proxy(MR, { construct(t, a, nt) { const r = Reflect.construct(t, a, nt); try { recorders.add(r); r.addEventListener('stop', () => recorders.delete(r)); } catch {} return r; } });
  } catch {}

  ASS.prototype.addEventListener = function (type, fn, opt) {
    if (type === 'ended' && fn && this instanceof ABS) {
      try {
        const node = this;
        const w = function (e) {
          const rec = recOf.get(node);
          if (rec) { if (rec.cur !== node) return; rec.fired = true; }
          return typeof fn === 'function' ? fn.call(this, e) : fn.handleEvent(e);
        };
        let a = endH.get(node); if (!a) endH.set(node, (a = []));
        a.push({ fn, w, opt });
        return nAdd.call(this, type, w, opt);
      } catch {}
    }
    return nAdd.apply(this, arguments);
  };
  ASS.prototype.removeEventListener = function (type, fn, opt) {
    if (type === 'ended' && fn) {
      try {
        const a = endH.get(this), i = a ? a.findIndex((x) => x.fn === fn) : -1;
        if (i >= 0) { const w = a[i].w; a.splice(i, 1); return nRemove.call(this, type, w, opt); }
      } catch {}
    }
    return nRemove.apply(this, arguments);
  };
  try {
    const od = Object.getOwnPropertyDescriptor(ASS.prototype, 'onended');
    if (od && od.set) {
      Object.defineProperty(ASS.prototype, 'onended', {
        configurable: true, enumerable: true,
        get() { const p = propH.get(this); return p ? p.fn : null; },
        set(fn) {
          const old = propH.get(this);
          if (old) { this.removeEventListener('ended', old.stub); propH.delete(this); }
          if (typeof fn === 'function') { const node = this, stub = function (e) { return fn.call(node, e); }; propH.set(this, { fn, stub }); this.addEventListener('ended', stub); }
        },
      });
    }
  } catch {}

  function capture(node, when, offset, dur) {
    const ctx = node.context;
    if (!(ctx instanceof AC) || !node.buffer || node.loop || isOwn(ctx)) return;
    const wall = performance.now();
    let S = byCtx.get(ctx);
    if (!S || wall - S.lastCap > 1500) { S = { ctx, recs: [], t0: null, dur: 0, id: ++seq, lastCap: wall }; byCtx.set(ctx, S); }
    S.lastCap = wall; S.t0 = null;
    const now = ctx.currentTime;
    const rec = { node, cur: node, buffer: node.buffer, abs: (when == null || when < now) ? now : when, s: 0, off: offset || 0, dur: dur == null ? null : dur, rate: node.playbackRate.value || 1, end: dur == null ? node.buffer.duration : Math.min(node.buffer.duration, (offset || 0) + dur), targets: (edges.get(node) || []).slice(), fired: false, dead: false };
    recOf.set(node, rec); S.recs.push(rec);
  }

  /* ---------- модель времени ---------- */
  const recLen = (r) => Math.max(0, r.end / r.rate);   // длина буфера на шкале времени: сайт при возобновлении запускает источники с offset, а шкала считается по целому буферу
  function norm(S) {
    if (S.t0 != null) return;
    // «нулём» шкалы считаем момент, когда проигрался бы буфер с позиции 0 у самого длинного источника (музыка = весь ролик)
    let ref = S.recs[0];
    for (const r of S.recs) if (r.buffer.duration > ref.buffer.duration + 0.01) ref = r;
    S.t0 = ref.abs - ref.off / ref.rate;
    S.dur = 0;
    for (const r of S.recs) { r.s = (r.abs - r.off / r.rate) - S.t0; S.dur = Math.max(S.dur, r.s + recLen(r)); }
  }
  const latency = (ctx) => (typeof ctx.outputLatency === 'number' && ctx.outputLatency) || ctx.baseLatency || 0;
  const position = (S) => Math.max(0, S.ctx.currentTime - latency(S.ctx) - S.t0);
  function reaches(node, ctx, seen) {
    if (node === ctx.destination) return true;
    if (!node || seen.has(node)) return false;
    seen.add(node);
    const a = edges.get(node);
    return !!a && a.some((e) => reaches(e[0], ctx, seen));
  }
  const audible = (S) => S.recs.some((r) => reaches(r.node, S.ctx, new Set()));

  /** Перезапуск всех источников сессии так, чтобы на шкале времени сейчас было t. Контекст должен быть остановлен. */
  function reschedule(S, t) {
    const ctx = S.ctx, now = ctx.currentTime, lead = 0.06;
    const T0 = now + lead - t;
    for (const rec of S.recs) {
      if (rec.dead) continue;
      const prev = rec.cur;
      const L = recLen(rec), s = rec.s;
      const done = t >= s + L - 0.005;
      if (done && rec.fired) continue;                      // уже закончился, обработчики сайта отработали
      rec.cur = null;                                       // старые 'ended' больше не пропускаем к сайту
      if (prev) { try { prev.disconnect(); } catch {} try { nStop.call(prev); } catch {} }
      const c = ctx.createBufferSource();
      c.buffer = rec.buffer; c.playbackRate.value = rec.rate;
      const tg = edges.get(rec.node);
      for (const e of (tg && tg.length ? tg : rec.targets)) { try { nConnect.call(c, e[0], e[1], e[2]); } catch {} }
      if (!rec.fired) {
        for (const x of (endH.get(rec.node) || [])) {
          const fn = x.fn;
          nAdd.call(c, 'ended', function (e) { if (rec.cur !== c) return; rec.fired = true; return typeof fn === 'function' ? fn.call(c, e) : fn.handleEvent(e); });
        }
      }
      let args;
      const lim = rec.dur != null;
      if (t <= s) args = [T0 + s, 0, ...(lim ? [rec.end] : [])];
      else if (!done) { const adv = (t - s) * rec.rate; args = [now + lead, adv, ...(lim ? [Math.max(0.001, rec.end - adv)] : [])]; }
      else args = [now + lead, rec.buffer.duration];       // уже должен был закончиться: даём ему закончиться сразу
      rec.cur = c;
      try { nStart.apply(c, args); } catch (e) { console.warn('[Voxalike+OrdaxEd] results player', e); }
    }
    S.t0 = T0;                                              // время контекста, соответствующее нулю шкалы
  }

  /* ---------- состояние и управление ---------- */
  const U = { own: false, S: null, v: null, paused: false, hold: false, mine: new Set(), dragging: false, seeking: false, sitePausedMs: 0, rate: 1, quietUntil: 0, recPaused: new Set(), sidePaused: new Set() };
  /* Сайт при событии pause/play у ролика перезапускает показ (виден по логу: pause → emptied → loadstart). Наши паузы до сайта не пропускаем. */
  for (const t of ['pause', 'play']) window.addEventListener(t, (e) => { if (performance.now() < U.quietUntil && e.target instanceof HTMLVideoElement) e.stopImmediatePropagation(); }, true);
  const ctxOf = () => { const s = new Set(); byCtx.forEach((S) => { if (S.ctx.state !== 'closed') s.add(S.ctx); }); return s; };
  /* Контекст сайта общий: в нём и звуки показа, и микрофон. Пока в нём идёт запись с микрофона, останавливать его нельзя —
     иначе микрофон «отключается» (тишина), и после паузы/подвисания ролика он может так и остаться молчать. */
  const micBusy = (c) => { try { for (const n of VXP.audioHook.nodes) { if (n.ctx === c && !n.dead && n.recording) return true; } } catch {} return false; };
  const suspendCtxs = (list) => Promise.all(list.map((c) => { if (c.state === 'running' && !micBusy(c)) { U.mine.add(c); return c.suspend().catch(() => {}); } return null; }));
  // Страховка: если контекст с идущей записью микрофона всё же оказался приостановлен не по нашей паузе — будим.
  setInterval(() => {
    try {
      for (const n of VXP.audioHook.nodes) {
        if (!n.dead && n.recording && n.ctx.state === 'suspended' && !U.paused) { U.mine.delete(n.ctx); n.ctx.resume().catch(() => {}); }
      }
    } catch {}
  }, 700);
  const suspendAll = () => suspendCtxs([...ctxOf()]);                       // пауза: все звуки показа, включая идущие в запись
  const suspendAudible = () => (U.S ? suspendCtxs([U.S.ctx]) : Promise.resolve()); // подвисание ролика: ждёт только то, что слышит игрок
  const sideVideos = () => [...capVideos].filter((x) => x !== U.v && !x.ended);
  const pauseRecording = () => {
    sideVideos().forEach((x) => { if (!x.paused) { U.sidePaused.add(x); try { x.pause(); } catch {} } });
    recorders.forEach((r) => { try { if (r.state === 'recording') { r.pause(); U.recPaused.add(r); } } catch {} });
  };
  const resumeRecording = () => {
    U.recPaused.forEach((r) => { try { if (r.state === 'paused') r.resume(); } catch {} }); U.recPaused.clear();
    U.sidePaused.forEach((x) => { try { if (x.paused && !x.ended) x.play().catch(() => {}); } catch {} }); U.sidePaused.clear();
  };
  const resumeAll = () => { U.mine.forEach((c) => { try { if (c.state === 'suspended') c.resume().catch(() => {}); } catch {} }); U.mine.clear(); };

  function pickVideo() {
    let best = null, area = 0;
    for (const v of document.querySelectorAll('video')) {
      if (!(v.duration >= 5)) continue;
      const r = v.getBoundingClientRect(), a = r.width * r.height;
      if (a > 10000 && a > area) { best = v; area = a; }
    }
    return best;
  }
  /** Готовый ролик (его сайт собирает после первого просмотра): blob-видео со своим звуком, звук внутри файла. */
  function pickReplay() {
    let best = null, area = 0;
    for (const v of document.querySelectorAll('video')) {
      if (!(v.duration >= 5) || v.muted || !/^blob:/.test(v.currentSrc || v.src || '')) continue;
      const r = v.getBoundingClientRect(), a = r.width * r.height;
      if (a > 10000 && a > area) { best = v; area = a; }
    }
    return best;
  }
  const sameVideos = (v) => [...document.querySelectorAll('video')].filter((x) => {   // только видимые: скрытые видео записи не трогаем
    if (x === v) return true;
    if (capVideos.has(x) || x.readyState === 0 || Math.abs(x.duration - v.duration) >= 0.15) return false;
    const r = x.getBoundingClientRect(); return r.width * r.height > 10000;
  });
  function pickSession() {
    let best = null;
    byCtx.forEach((S, ctx) => {
      if (ctx.state === 'closed') { byCtx.delete(ctx); U.mine.delete(ctx); return; }
      if (!S.recs.length) return;
      norm(S);
      if (S.dur < 5 || ctx.currentTime - S.t0 > S.dur + 12) return;
      if (!audible(S)) return;
      if (!best || S.id > best.id) best = S;
    });
    return best;
  }

  async function seekTo(t) {
    const S = U.S, v = U.v; if (!v || U.seeking || (!S && !U.vm)) return;
    if (U.vm) { setCT(v, Math.max(0, Math.min(t, v.duration - 0.05))); return; }
    if (recorders.size) return;                              // идёт запись показа: перемотка испортила бы готовый ролик
    t = Math.max(0, Math.min(t, (v.duration || S.dur) - 0.05));
    U.seeking = true;
    try {
      await suspendAll();
      reschedule(S, t);
      for (const x of sameVideos(v)) setCT(x, t);
      U.hold = true;
    } finally { U.seeking = false; }
  }
  function setPaused(p) {
    const S = U.S, v = U.v; if (!v || (!S && !U.vm)) return;
    U.quietUntil = performance.now() + 800;
    if (U.vm) {
      if (p) { try { v.pause(); } catch {} }
      else { try { if (v.ended || v.currentTime >= v.duration - 0.15) setCT(v, 0); v.play().catch(() => {}); } catch {} }
      return;
    }
    if (p) { U.paused = true; sameVideos(v).forEach((x) => { try { x.pause(); } catch {} }); pauseRecording(); suspendAll(); }
    else {
      const atEnd = position(S) >= (v.duration || S.dur) - 0.15;
      U.paused = false;
      if (atEnd) seekTo(0); else { resumeAll(); resumeRecording(); }
      sameVideos(v).forEach((x) => { try { x.play().catch(() => {}); } catch {} });
    }
  }

  /* ---------- панель ---------- */
  let bar = null;
  const fmt = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  function ensureBar() {
    if (bar) return bar;
    const btn = h('button', { type: 'button', class: 'vxp-rp-btn', title: tr('Пауза / продолжить', 'Pause / resume') }, '❚❚');
    const rng = h('input', { type: 'range', min: '0', max: '1000', value: '0', class: 'vxp-rp-rng', title: tr('Перемотка', 'Seek') });
    const tm = h('span', { class: 'vxp-rp-time' }, '0:00 / 0:00');
    const fs = h('button', { type: 'button', class: 'vxp-rp-fs', title: tr('Во весь экран', 'Fullscreen') }, '⛶');
    const el = h('div', { class: 'vxp-rp', style: 'display:none' }, btn, rng, tm, fs);
    for (const ev of ['click', 'pointerdown', 'mousedown', 'dblclick', 'keydown']) el.addEventListener(ev, (e) => e.stopPropagation());
    btn.addEventListener('click', () => setPaused(U.v && U.v.ended ? false : !U.paused));
    fs.addEventListener('click', () => {
      try {
        if (document.fullscreenElement) { document.exitFullscreen(); return; }
        const v = U.v; if (!v) return;
        const box = v.closest('.dub-premiere-panel, .talk-stage-frame, .talk-stage-screen, .performance-screen, .single-performance-stage') || v.parentElement || v;
        box.requestFullscreen().catch(() => {});
      } catch {}
    });
    rng.addEventListener('input', () => { U.dragging = true; const d = (U.v && U.v.duration) || 0; tm.textContent = fmt(rng.value / 1000 * d) + ' / ' + fmt(d); rng.style.setProperty('--p', (rng.value / 10) + '%'); });
    rng.addEventListener('change', () => { U.dragging = false; const d = (U.v && U.v.duration) || 0; seekTo(rng.value / 1000 * d); });
    document.body.appendChild(el);
    document.addEventListener('fullscreenchange', () => { try { (document.fullscreenElement || document.body).appendChild(el); } catch {} });
    bar = { el, btn, rng, tm };
    return bar;
  }
  function hide() {
    if (bar && bar.el.style.display !== 'none') bar.el.style.display = 'none';
    if (U.v && U.rate !== 1) { sameVideos(U.v).forEach((x) => { try { x.playbackRate = 1; } catch {} }); U.rate = 1; }
    if (U.key) { U.key = null; U.S = null; U.v = null; U.vm = false; U.paused = false; U.hold = false; resumeAll(); resumeRecording(); }
  }

  function tick() {
    if (settings.resultsPlayer === false || !document.body || !document.querySelector('.dub-premiere-panel')) return hide();   // только страница премьеры, студию не трогаем
    let S = pickSession(), v = S && pickVideo(), vm = false;
    if (!S || !v) { v = pickReplay(); if (!v) return hide(); S = null; vm = true; }
    const key = S || v;
    if (U.key !== key) { U.key = key; U.paused = false; U.hold = false; U.sitePausedMs = 0; U.bigMs = 0; }
    U.S = S; U.v = v; U.vm = vm;
    const dur = v.duration;
    let pos;
    const b = ensureBar();
    if (b.el.style.display === 'none') b.el.style.display = '';

    const canSeek = vm || recorders.size === 0;
    if (b.rng.disabled === canSeek) { b.rng.disabled = !canSeek; b.rng.title = canSeek ? tr('Перемотка', 'Seek') : tr('Пока идёт запись ролика, перемотка отключена: после записи включится повторный просмотр с перемоткой', 'Seeking is off while the clip is being recorded; replay with seeking starts afterwards'); }
    if (vm) { U.paused = v.paused && !v.ended; pos = v.currentTime; }
    else {
    const ctx = S.ctx; pos = position(S);
    if (!U.paused && !U.seeking) {
      const loading = v.seeking || v.readyState < 3;
      const sitePaused = v.paused && !v.ended && pos < dur - 0.3;
      U.sitePausedMs = sitePaused && !loading ? U.sitePausedMs + 100 : 0;
      if (sitePaused && U.sitePausedMs >= 2500) {          // сайт сам остановил ролик (например, пропала связь): замораживаем и звук, дальше — по кнопке ▶
        U.paused = true; U.hold = false; pauseRecording(); suspendAll(); return;
      }
      const stalled = !v.ended && (loading || sitePaused);
      if (stalled) { U.hold = true; if (ctx.state === 'running') suspendAudible(); }
      else if (U.hold) { U.hold = false; resumeAll(); }
    }

    if (U.paused && !v.paused) { U.quietUntil = performance.now() + 800; sameVideos(v).forEach((x) => { try { x.pause(); } catch {} }); } // сайт сам запустил ролик на нашей паузе

    // уход ролика относительно звука: мелкий гасим скоростью, крупный — перемоткой ролика
    if (!U.paused && !U.hold && !U.seeking && ctx.state === 'running' && !v.paused && v.readyState >= 3) {
      const err = pos - v.currentTime;
      U.bigMs = Math.abs(err) > 0.6 ? (U.bigMs || 0) + 100 : 0;
      if (U.bigMs >= 1200 && pos < dur - 0.5) { U.bigMs = 0; sameVideos(v).forEach((x) => setCT(x, pos + 0.05)); }
      else if (U.bigMs === 0) {
        const k = Math.abs(err) < 0.06 ? 0 : Math.max(-0.05, Math.min(0.05, err * 0.25));
        if (Math.abs(1 + k - U.rate) > 0.012 && performance.now() - (U.rateAt || 0) > 800) { U.rateAt = performance.now(); U.rate = 1 + k; sameVideos(v).forEach((x) => { try { x.playbackRate = U.rate; } catch {} }); }
      }
    } else if (U.rate !== 1 && (U.paused || U.hold || v.ended)) { U.rate = 1; sameVideos(v).forEach((x) => { try { x.playbackRate = 1; } catch {} }); }

    }

    const shown = Math.min(pos, dur);
    if (!U.dragging) { b.rng.value = String(Math.round(shown / dur * 1000)); b.rng.style.setProperty('--p', (shown / dur * 100).toFixed(1) + '%'); b.tm.textContent = fmt(shown) + ' / ' + fmt(dur); }
    const ic = U.paused || v.ended ? '▶' : '❚❚';
    if (b.btn.textContent !== ic) b.btn.textContent = ic;
  }
  setInterval(() => { try { tick(); } catch (e) { console.warn('[Voxalike+OrdaxEd] results player', e); } }, 100);

  VXP.resultsPlayer = { seekTo, setPaused, state: U, sessions: byCtx, tick };
})();
