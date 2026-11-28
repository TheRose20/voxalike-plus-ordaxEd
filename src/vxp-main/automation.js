  /* ================================================================== */
  /*  Продвинутый режим: кривые параметров эффектов во времени           */
  /* ================================================================== */
  /* model.params.auto = { <id>: [{ t, v }, …] }: t — секунды окна (как на дорожке), v — значение ручки.
   * Пока у параметра есть точки, кривая заменяет значение ручки.
   * Громкость — честная покадровая: усиление в дБ по кривой.
   * Остальные параметры: цепочка эффектов считается на нескольких значениях параметра (сетка уровней, до 9),
   * и между этими готовыми звуками сэмпл за сэмплом смешивается нужный по кривой. Так работает любой эффект без переписывания.
   * Несколько кривых: к звуку при ручках прибавляются отклонения каждой кривой по отдельности (точно для одной кривой, приближённо для нескольких).
   * Сетка уровней не зависит от положения точек внутри диапазона, поэтому при их перетаскивании пересчитывается только смешивание. */
  const vxAutoSet = (key, fn) => (p, v) => { p[key] = Object.assign({}, p[key]); fn(p[key], v); };
  const VX_AUTO_ALL = [
    { id: 'gain', ru: 'Громкость', en: 'Volume', min: -12, max: 12, q: 1, dec: 1, unit: ['дБ', 'dB'], post: true, get: (p) => p.gain || 0, set: (p, v) => { p.gain = v; } },
    { id: 'pitch', ru: 'Питч', en: 'Pitch', min: -12, max: 12, q: 0.5, dec: 1, unit: ['полут.', 'st'], get: (p) => p.pitch || 0, set: (p, v) => { p.pitch = v; } },
    { id: 'denoise', ru: 'Шумодав', en: 'Noise reduction', min: 0, max: 100, q: 25, dec: 0, unit: ['%', '%'], get: (p) => p.denoise || 0, set: (p, v) => { p.denoise = v; } },
    { id: 'smix', ru: 'Реверберация: смешивание', en: 'Reverb: mix', min: 0, max: 100, q: 25, dec: 0, unit: ['%', '%'], get: (p) => (p.space && p.space.mix) || 0, set: vxAutoSet('space', (o, v) => { o.mix = v; if (!o.type) o.type = 'room'; }) },
    { id: 'vmix', ru: 'ORDAX FX: эффект (микс)', en: 'ORDAX FX: wet mix', min: 0, max: 100, q: 25, dec: 0, unit: ['%', '%'], on: (p) => !!(p.vox && p.vox.on), get: (p) => (p.vox && p.vox.mix != null ? p.vox.mix : 100), set: vxAutoSet('vox', (o, v) => { o.mix = v; }) },
    { id: 'emix', ru: 'Эквалайзер: смешивание', en: 'Equalizer: mix', min: 0, max: 100, q: 25, dec: 0, unit: ['%', '%'], on: (p) => !p.proOff && !!(p.eq && p.eq.some((b) => b.on)), get: (p) => (p.eqMix != null ? p.eqMix : 100), set: (p, v) => { p.eqMix = v; } },
    { id: 'ssize', ru: 'Реверберация: размер', en: 'Reverb: size', min: 0, max: 100, q: 25, dec: 0, unit: ['%', '%'], get: (p) => (p.space && p.space.size != null ? p.space.size : 50), set: vxAutoSet('space', (o, v) => { o.size = v; if (!o.type) o.type = 'room'; }) },
    { id: 'air', ru: 'Пространство: воздух', en: 'Space: air', min: 0, max: 100, q: 25, dec: 0, unit: ['%', '%'], on: (p) => !p.dxOff, get: (p) => p.air || 0, set: (p, v) => { p.air = v; } },
    { id: 'dist', ru: 'Пространство: расстояние', en: 'Space: distance', min: 0, max: 100, q: 25, dec: 0, unit: ['%', '%'], on: (p) => !p.dxOff, get: (p) => p.dist || 0, set: (p, v) => { p.dist = v; } },
    { id: 'cmix', ru: 'Хор: громкость', en: 'Choir: level', min: 0, max: 100, q: 25, dec: 0, unit: ['%', '%'], on: (p) => !!(p.choir && p.choir.on), get: (p) => (p.choir && p.choir.mix != null ? p.choir.mix : 60), set: vxAutoSet('choir', (o, v) => { o.mix = v; }) },
    { id: 'cspread', ru: 'Хор: разность', en: 'Choir: spread', min: 0, max: 100, q: 25, dec: 0, unit: ['%', '%'], on: (p) => !!(p.choir && p.choir.on), get: (p) => (p.choir && p.choir.spread != null ? p.choir.spread : 50), set: vxAutoSet('choir', (o, v) => { o.spread = v; }) },
    { id: 'ctone', ru: 'Хор: тон', en: 'Choir: tone', min: 0, max: 100, q: 25, dec: 0, unit: ['%', '%'], on: (p) => !!(p.choir && p.choir.on), get: (p) => (p.choir && p.choir.tone) || 0, set: vxAutoSet('choir', (o, v) => { o.tone = v; }) },
    { id: 'cthr', ru: 'Компрессор: порог', en: 'Compressor: threshold', min: -60, max: 0, q: 6, dec: 0, unit: ['дБ', 'dB'], on: (p) => !!(p.comp && p.comp.on), get: (p) => (p.comp && p.comp.thr != null ? p.comp.thr : -24), set: vxAutoSet('comp', (o, v) => { o.thr = v; }) },
    { id: 'cmk', ru: 'Компрессор: усиление', en: 'Compressor: makeup', min: 0, max: 24, q: 3, dec: 1, unit: ['дБ', 'dB'], on: (p) => !!(p.comp && p.comp.on), get: (p) => (p.comp && p.comp.makeup) || 0, set: vxAutoSet('comp', (o, v) => { o.makeup = v; }) },
    { id: 'dsamt', ru: 'Де-эссер: подавление', en: 'De-esser: reduction', min: 0, max: 18, q: 3, dec: 1, unit: ['дБ', 'dB'], on: (p) => !!(p.deess && p.deess.on), get: (p) => (p.deess && p.deess.amt != null ? p.deess.amt : 6), set: vxAutoSet('deess', (o, v) => { o.amt = v; }) },
  ];
  /* Для каких параметров в продвинутом режиме доступны кривые. Остальные описаны и считаются, их можно включить, добавив id сюда. */
  const VX_AUTO_ENABLED = ['smix', 'vmix', 'emix', 'air', 'dist'];
  const VX_AUTO = VX_AUTO_ALL.filter((d) => VX_AUTO_ENABLED.includes(d.id));
  const vxAutoDef = (id) => VX_AUTO.find((d) => d.id === id) || null;
  const vxAutoPts = (p, id) => (p && p.auto && Array.isArray(p.auto[id]) ? p.auto[id] : null);
  /** Какие кривые сейчас действуют (есть точки и параметр известен). */
  const vxAutoIds = (p) => (p && p.auto ? VX_AUTO.filter((d) => vxAutoPts(p, d.id) && vxAutoPts(p, d.id).length).map((d) => d.id) : []);
  const vxAutoAny = (p) => vxAutoIds(p).length > 0;

  /** Подготовка кривой: точки по времени и касательные (монотонный кубический Эрмит: без «перелётов» за значения точек). */
  function vxAutoPrep(pts) {
    const a = pts.map((q) => ({ t: +q.t, v: +q.v })).filter((q) => isFinite(q.t) && isFinite(q.v)).sort((x, y) => x.t - y.t);
    const n = a.length, t = a.map((q) => q.t), v = a.map((q) => q.v), m = new Array(n).fill(0);
    if (n > 1) {
      const d = [];
      for (let k = 0; k < n - 1; k++) d.push((v[k + 1] - v[k]) / Math.max(1e-6, t[k + 1] - t[k]));
      m[0] = d[0]; m[n - 1] = d[n - 2];
      for (let k = 1; k < n - 1; k++) m[k] = d[k - 1] * d[k] <= 0 ? 0 : (d[k - 1] + d[k]) / 2;
      for (let k = 0; k < n - 1; k++) {
        if (d[k] === 0) { m[k] = 0; m[k + 1] = 0; continue; }
        const aa = m[k] / d[k], bb = m[k + 1] / d[k], s = aa * aa + bb * bb;
        if (s > 9) { const tau = 3 / Math.sqrt(s); m[k] = tau * aa * d[k]; m[k + 1] = tau * bb * d[k]; }
      }
    }
    return { t, v, m, n };
  }
  /** Значение кривой в момент time (сек); вызывать с возрастающим time — индекс отрезка запоминается. */
  function vxAutoSampler(c) {
    let k = 0;
    return (time) => {
      if (!c.n) return 0;
      if (c.n === 1 || time <= c.t[0]) return c.v[0];
      if (time >= c.t[c.n - 1]) return c.v[c.n - 1];
      while (k < c.n - 2 && time > c.t[k + 1]) k++;
      while (k > 0 && time < c.t[k]) k--;
      const h = c.t[k + 1] - c.t[k], u = (time - c.t[k]) / h, u2 = u * u, u3 = u2 * u;
      return (2 * u3 - 3 * u2 + 1) * c.v[k] + (u3 - 2 * u2 + u) * h * c.m[k] + (-2 * u3 + 3 * u2) * c.v[k + 1] + (u3 - u2) * h * c.m[k + 1];
    };
  }
  const vxAutoAt = (pts, time) => vxAutoSampler(vxAutoPrep(pts))(time);

  /** Покадровая громкость в дБ по кривой; null, если кривой громкости нет. */
  function vxAutoGainDb(m, len) {
    const pts = vxAutoPts(m.params, 'gain');
    if (!pts || !pts.length) return null;
    const f = vxAutoSampler(vxAutoPrep(pts)), out = new Float32Array(len), sr = m.sr;
    for (let i = 0; i < len; i++) out[i] = f(i / sr);
    return out;
  }

  /** Сетка значений параметра, на которых считается цепочка: шаг d.q (крупнее, если диапазон кривой широк), не больше 9 уровней. */
  function vxAutoLevels(d, pts) {
    let lo = Infinity, hi = -Infinity;
    for (const q of pts) { lo = Math.min(lo, +q.v); hi = Math.max(hi, +q.v); }
    let step = d.q;
    lo = Math.max(d.min, Math.floor(lo / step + 1e-9) * step); hi = Math.min(d.max, Math.ceil(hi / step - 1e-9) * step);
    if (hi <= lo) return [lo];
    if (hi - lo > step * 8) step = (hi - lo) / 8;
    const n = Math.max(1, Math.round((hi - lo) / step)), out = [];
    for (let i = 0; i <= n; i++) out.push(+(lo + (hi - lo) * i / n).toFixed(4));
    return out;
  }
  /** Параметры без кривых, у параметра d — значение v. */
  function vxAutoStaticParams(p, d, v) {
    const c = cloneJ(p); delete c.auto;
    d.set(c, v);
    return c;
  }
  /** Звук цепочки (до громкости) при значении параметра d = v; результаты кэшируются в модели. */
  function vxAutoLevel(m, d, v, renderStatic) {
    if (m._alBase !== m.base) { m._al = new Map(); m._alBase = m.base; }
    const c = Object.create(m);
    c.params = vxAutoStaticParams(m.params, d, v);
    const key = preKey(c);
    let r = m._al.get(key);
    if (!r) {
      const x = renderStatic(c);
      r = { x, tr: c._trPre };
      if (m._al.size >= 48) m._al.delete(m._al.keys().next().value);
      m._al.set(key, r);
    }
    return r;
  }
  /** Звук параметра d, смешанный по кривой pts из готовых уровней. */
  function vxAutoBlend(m, d, pts, renderStatic) {
    const lv = vxAutoLevels(d, pts), R = lv.map((v) => vxAutoLevel(m, d, v, renderStatic).x);
    let len = Infinity; for (const x of R) len = Math.min(len, x.length);
    const out = new Float32Array(len);
    if (lv.length === 1) { out.set(R[0].subarray(0, len)); return out; }
    const f = vxAutoSampler(vxAutoPrep(pts)), sr = m.sr;
    let j = 0;
    for (let i = 0; i < len; i++) {
      const v = f(i / sr);
      while (j < lv.length - 2 && v > lv[j + 1]) j++;
      while (j > 0 && v < lv[j]) j--;
      let w = (v - lv[j]) / (lv[j + 1] - lv[j]); w = w < 0 ? 0 : w > 1 ? 1 : w;
      out[i] = R[j][i] * (1 - w) + R[j + 1][i] * w;
    }
    return out;
  }
  /** Цепочка до громкости с кривыми. renderStatic(m) — обычный расчёт для неподвижных ручек. */
  function vxAutoPre(m, renderStatic) {
    const ids = vxAutoIds(m.params).filter((id) => !vxAutoDef(id).post);
    const base = renderStatic(m);
    if (!ids.length) return base;
    const key = m._pk + '|A|' + JSON.stringify(ids.map((id) => m.params.auto[id]));
    if (m._ak === key && m._ar) return m._ar;
    let out;
    if (ids.length === 1) out = vxAutoBlend(m, vxAutoDef(ids[0]), m.params.auto[ids[0]], renderStatic);
    else {
      let len = base.length; const bl = ids.map((id) => vxAutoBlend(m, vxAutoDef(id), m.params.auto[id], renderStatic));
      for (const x of bl) len = Math.min(len, x.length);
      out = new Float32Array(len);
      for (let i = 0; i < len; i++) { let s = base[i]; for (const x of bl) s += x[i] - base[i]; out[i] = s; }
    }
    m._ak = key; m._ar = out;
    return out;
  }
