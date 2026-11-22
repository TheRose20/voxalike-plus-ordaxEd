  /* ===== «Хор» (толпа): отдельный эффект в Инструментах =====
     Голоса-двойники с собственной задержкой, питчем, тембром, громкостью и «плаванием». o = { n, spread, tone, mix }. */

  /** Делает двойника непохожим на оригинал: свой наклон тембра и медленное «плавание» задержки. i — номер голоса, cr 0..1 — разность. */
  function vxChoirVoice(y, sr, i, cr) {
    const rr = (k) => { const v = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
    let z = biquadRun(y, biquadCoefs('lowshelf', 280, (rr(1) - 0.5) * 8 * cr, 0.7, sr));
    z = biquadRun(z, biquadCoefs('highshelf', 3200, (rr(2) - 0.5) * 8 * cr, 0.7, sr));
    z = biquadRun(z, biquadCoefs('peak', 900 + 1600 * rr(3), (rr(4) - 0.5) * 6 * cr, 1.1, sr));
    const depth = 0.0025 * cr * sr, f = (0.35 + 0.5 * rr(5)) * 2 * Math.PI / sr, ph = rr(6) * 6.283, n = z.length, out = new Float32Array(n);
    for (let t = 0; t < n; t++) { const q = t - depth * (1 + Math.sin(f * t + ph)) / 2, a0 = Math.floor(q); out[t] = a0 >= 0 && a0 + 1 < n ? z[a0] * (1 - (q - a0)) + z[a0 + 1] * (q - a0) : 0; }
    return out;
  }

  function vxChoir(x, sr, o) {
    const n = x.length, u = clamp(Math.round(o.n == null ? 4 : o.n), 1, 8), cr = clamp((o.spread == null ? 50 : o.spread) / 100, 0, 1), wet = clamp((o.mix == null ? 60 : o.mix) / 100, 0, 1.5), tone = clamp(o.tone || 0, 0, 100);   // tone: разброс высоты голосов, до ±3 полутонов
    if (!n || !wet) return x;
    const rr = (i, k) => { const v = Math.sin((i + 1) * 91.7 + k * 17.31) * 43758.5453; return v - Math.floor(v); };
    const out = new Float32Array(x);
    const groups = Math.ceil(u / 2);
    for (let i = 0; i < u; i++) {
      const cents = (i % 2 ? 1 : -1) * (6 + 32 * cr + 3 * tone) * (0.6 + 0.8 * rr(i, 1)) * (((i >> 1) + 1) / groups);
      let v = pitchShift(x, sr, cents / 100);
      if (cr > 0) v = vxChoirVoice(v, sr, i, cr);
      const D = Math.round((0.011 + 0.007 * i + cr * (0.012 + 0.06 * rr(i, 2))) * sr), g = (wet / Math.sqrt(u)) * 0.9 * Math.pow(10, ((rr(i, 3) - 0.5) * 4 * cr) / 20);
      for (let t = D; t < n; t++) out[t] += v[t - D] * g;
    }
    return out;
  }
