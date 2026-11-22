  /* ===== Воздух и расстояние (блок «Пространство» в Инструментах) =====
     Работают поверх готовых помощников audio-dsp.js: biquadCoefs/biquadRun/space. */

  /** «Воздух»: подъём верхов и тонкий эксайтер (гармоники выше ~6 кГц). amt 0..100. */
  function vxAir(x, sr, amt) {
    const a = clamp((+amt || 0) / 100, 0, 1), n = x.length;
    if (!a || !n) return x;
    const top = Math.min(sr * 0.42, 9000);
    let y = biquadRun(x, biquadCoefs('highshelf', top * 0.9, 7 * a, 0.7, sr));
    // эксайтер: верхняя полоса → мягкое насыщение → снова верхняя полоса → подмешать
    let hp = biquadRun(x, biquadCoefs('hp', Math.min(sr * 0.3, 4500), 0, 0.7, sr));
    const h = new Float32Array(n);
    for (let i = 0; i < n; i++) { const v = hp[i] * 4; h[i] = Math.tanh(v) / 4 - hp[i] * 0.2; }
    const ex = biquadRun(h, biquadCoefs('hp', Math.min(sr * 0.36, 6500), 0, 0.7, sr)), g = 0.8 * a;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = y[i] + ex[i] * g;
    return out;
  }

  /** «Расстояние»: меньше верха и «близкого» баса, прямой звук тише, ранние отражения и ближняя комната. amt 0..100. */
  function vxDistance(x, sr, amt) {
    const d = clamp((+amt || 0) / 100, 0, 1), n = x.length;
    if (!d || !n) return x;
    let y = biquadRun(x, biquadCoefs('lowshelf', 220, -3.5 * d, 0.7, sr));
    const fc = Math.min(sr * 0.45, 16000 * Math.pow(3800 / 16000, d));
    y = biquadRun(y, biquadCoefs('lp', fc, 0, 0.6, sr));
    y = biquadRun(y, biquadCoefs('highshelf', 4000, -4 * d, 0.7, sr));
    const taps = [[9, 0.5], [17, 0.42], [26, 0.34], [38, 0.26], [53, 0.2]], refl = new Float32Array(n);
    for (const [ms, g] of taps) { const D = Math.round(ms / 1000 * sr); for (let i = D; i < n; i++) refl[i] += y[i - D] * g; }
    const rl = biquadRun(refl, biquadCoefs('lp', 3000, 0, 0.6, sr)), g0 = 1 - 0.3 * d, w = 0.55 * d, out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = y[i] * g0 + rl[i] * w;
    return space(out, sr, { type: 'room', mix: Math.round(26 * d), size: 30, pre: 4 });
  }
