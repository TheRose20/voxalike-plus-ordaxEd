  /* ================================================================== */
  /*  Продвинутый режим: окно с кривыми под дорожкой студии              */
  /* ================================================================== */
  /* Окно стоит под звуковой дорожкой в одном масштабе по времени с ней (ed.view()).
     Записанная дорожка рисуется полупрозрачной подложкой — только для вида, на неё нельзя нажать.
     Кривую выбранного параметра правят точки: клик — новая точка, тяните — двигать, двойной клик по точке — убрать. */
  function vxAutoPanel(st) {
    const COLORS = ['#ff8a3d', '#2ee59d', '#5ab0ff', '#e66bff', '#ffd24a', '#ff5a6b', '#9be15d', '#7a8cff', '#ff9ec7', '#52e3e1', '#c2a15f', '#a0a0ff', '#ff7ab6'];
    const PAD = 10, HIT = 10, MIN_GAP = 0.02;
    let sel = VX_AUTO[0].id, drag = null, hoverPt = null, ghost = null, ghostKey = '';
    const model = () => st.model;
    const def = () => vxAutoDef(sel);
    const lab = (d) => (curLang() === 'en' ? d.en : d.ru);
    const unit = (d) => (curLang() === 'en' ? d.unit[1] : d.unit[0]);
    const ptsOf = (id) => { const m = model(); return (m && vxAutoPts(m.params, id)) || []; };
    const setPts = (id, arr) => {
      const m = model(); if (!m) return;
      const a = Object.assign({}, m.params.auto);
      if (arr.length) a[id] = arr; else delete a[id];
      if (Object.keys(a).length) m.params.auto = a; else delete m.params.auto;
    };
    const canvas = h('canvas', { class: 'vxp-auto-cv' });
    const pick = h('select', { class: 'vxp-select vxp-auto-pick', title: tr('Параметр, у которого правится кривая', 'The parameter whose curve you edit') });
    const fillPick = () => {
      pick.replaceChildren(...VX_AUTO.map((d) => h('option', { value: d.id }, (vxAutoPts(model() && model().params, d.id) && vxAutoPts(model().params, d.id).length ? '● ' : '') + lab(d))));
      pick.value = sel;
    };
    pick.addEventListener('change', () => { sel = pick.value; refreshNote(); draw(); });
    const changed = () => { st.dirty = true; st.refreshEditor(); fillPick(); refreshNote(); };
    const btnReset = h('button', { class: 'vxp-btn small', type: 'button', title: tr('Убрать кривую выбранного параметра — вернуться к значению ручки', 'Remove the selected parameter\'s curve — back to the knob value'),
      onclick: () => { if (ptsOf(sel).length) { setPts(sel, []); changed(); } } }, tr('Сбросить кривую', 'Reset curve'));
    const btnAll = h('button', { class: 'vxp-btn small', type: 'button', title: tr('Убрать все кривые этой дорожки', 'Remove every curve of this take'),
      onclick: () => { const m = model(); if (m && m.params.auto) { delete m.params.auto; changed(); } } }, tr('Сбросить все', 'Reset all'));
    const note = h('span', { class: 'vxp-auto-warn' });
    const refreshNote = () => {
      const m = model(), d = def();
      note.textContent = m && d && d.on && !d.on(m.params) ? tr('Эффект выключен: включите его в «Инструментах», иначе кривая не слышна', 'The effect is off: turn it on in Tools or the curve is silent')
        : d && d.id === 'gain' && ptsOf('gain').length ? tr('Кривая громкости заменяет ручку «Громкость»', 'The volume curve replaces the Volume knob') : '';
    };
    const empty = h('div', { class: 'vxp-auto-empty', style: 'display:none' }, tr('Запишите реплику — здесь можно будет рисовать кривые эффектов поверх звуковой дорожки', 'Record the line — then you can draw effect curves over the waveform here'));
    const el = h('div', { class: 'vxp-auto', style: 'display:none' },
      h('div', { class: 'vxp-auto-head' }, h('b', null, tr('Кривые эффектов', 'Effect curves')), pick, btnReset, btnAll),
      canvas,
      empty,
      h('div', { class: 'vxp-auto-foot' }, h('span', null, tr('Клик — точка · тяните — двигать · двойной клик по точке — убрать', 'Click — add a point · drag — move · double-click a point — remove')), note));

    function geom() {
      const W = Math.max(50, canvas.clientWidth), H = Math.max(40, canvas.clientHeight), d = def();
      const v = st.editor.view(), span = v.end - v.start, ph = H - PAD * 2;
      return {
        W, H, v, d,
        x: (t) => ((t - v.start) / span) * W,
        tOf: (px) => v.start + (px / W) * span,
        y: (val) => H - PAD - ((val - d.min) / (d.max - d.min)) * ph,
        vOf: (py) => d.min + ((H - PAD - py) / ph) * (d.max - d.min),
      };
    }
    const clampT = (t) => { const m = model(); return Math.max(0, Math.min(m ? m.outLen / m.sr : 0, t)); };
    const quant = (v, d) => +Math.max(d.min, Math.min(d.max, v)).toFixed(d.dec);
    const nearest = (g, px, py) => {
      const a = ptsOf(sel); let best = -1, bd = HIT * HIT;
      a.forEach((p, i) => { const dx = g.x(p.t) - px, dy = g.y(p.v) - py, dd = dx * dx + dy * dy; if (dd <= bd) { bd = dd; best = i; } });
      return best;
    };

    /** Подложка: записанная дорожка (полупрозрачная), кэшируется по размеру, виду и содержимому. */
    function ghostLayer(g) {
      const m = model(), key = g.W + 'x' + g.H + '|' + g.v.start + '|' + g.v.end + '|' + segSig({ segs: ensureSegs(m) }) + '|' + m.base.length + '|' + m.params.offset + '|' + m.params.speed;
      if (ghost && ghostKey === key) return ghost;
      const dpr = window.devicePixelRatio || 1, cv = document.createElement('canvas');
      cv.width = Math.round(g.W * dpr); cv.height = Math.round(g.H * dpr);
      const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const x = assemble(m, 0, m.outLen), sr = m.sr, span = g.v.end - g.v.start, mid = g.H / 2, amp = g.H / 2 - 4;
      c.fillStyle = 'rgba(' + THEME.mineRGB + ',.26)';
      for (let px = 0; px < g.W; px++) {
        const t0 = g.v.start + (px / g.W) * span, i0 = Math.max(0, Math.floor(t0 * sr)), i1 = Math.min(x.length, Math.ceil((t0 + span / g.W) * sr));
        if (i1 <= i0) continue;
        let mx = 0; const stp = Math.max(1, Math.floor((i1 - i0) / 48));
        for (let k = i0; k < i1; k += stp) { const a = x[k] < 0 ? -x[k] : x[k]; if (a > mx) mx = a; }
        const hh = Math.max(1, Math.min(1, Math.sqrt(mx) * 1.05) * amp);
        c.fillRect(px, mid - hh, 1, hh * 2);
      }
      ghost = cv; ghostKey = key;
      return cv;
    }

    function draw() {
      const m = model(), on = !!settings.advMode && !!m;
      el.style.display = settings.advMode ? '' : 'none';
      empty.style.display = settings.advMode && !m ? '' : 'none';
      canvas.style.display = on ? '' : 'none';
      if (!on || !canvas.clientWidth) return;
      const g = geom(), d = g.d, dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(g.W * dpr) || canvas.height !== Math.round(g.H * dpr)) { canvas.width = Math.round(g.W * dpr); canvas.height = Math.round(g.H * dpr); }
      const c = canvas.getContext('2d'); if (!c) return;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, g.W, g.H);
      // сетка: горизонтальные уровни и секунды
      c.lineWidth = 1;
      for (const f of [0, 0.25, 0.5, 0.75, 1]) { const yy = Math.round(PAD + f * (g.H - PAD * 2)) + 0.5; c.strokeStyle = f === 0.5 ? 'rgba(255,255,255,.1)' : 'rgba(255,255,255,.05)'; c.beginPath(); c.moveTo(0, yy); c.lineTo(g.W, yy); c.stroke(); }
      const span = g.v.end - g.v.start, step = span > 10 ? 2 : span > 5 ? 1 : 0.5;
      c.fillStyle = 'rgba(255,255,255,.05)';
      for (let t = Math.ceil(g.v.start / step) * step; t <= g.v.end; t += step) c.fillRect(Math.round(g.x(t)), 0, 1, g.H);
      c.fillStyle = 'rgba(' + THEME.rgb + ',.5)'; c.fillRect(Math.round(g.x(0)), 0, 1, g.H);
      // подложка — записанная дорожка (только для вида)
      try { c.drawImage(ghostLayer(g), 0, 0, g.W, g.H); } catch {}
      // значение ручки (пунктир)
      const knob = d.get(m.params), ky = Math.round(g.y(knob)) + 0.5;
      c.setLineDash([4, 4]); c.strokeStyle = 'rgba(255,255,255,.28)'; c.beginPath(); c.moveTo(0, ky); c.lineTo(g.W, ky); c.stroke(); c.setLineDash([]);
      // подписи шкалы
      c.font = '700 9px Nunito Variable, system-ui, sans-serif'; c.fillStyle = 'rgba(255,255,255,.5)';
      c.fillText(d.max + ' ' + unit(d), 4, PAD + 9); c.fillText(d.min + ' ' + unit(d), 4, g.H - PAD - 3);
      c.fillText(tr('ручка', 'knob') + ' ' + (+knob).toFixed(d.dec), g.W - 78, ky - 3);
      // чужие кривые — тонкие
      VX_AUTO.forEach((o, idx) => {
        const a = ptsOf(o.id); if (o.id === sel || !a.length) return;
        const f = vxAutoSampler(vxAutoPrep(a)), yy = (val) => g.H - PAD - ((val - o.min) / (o.max - o.min)) * (g.H - PAD * 2);
        c.strokeStyle = COLORS[idx % COLORS.length]; c.globalAlpha = 0.45; c.lineWidth = 1.5; c.beginPath();
        for (let px = 0; px <= g.W; px += 3) { const yv = yy(f(g.tOf(px))); px ? c.lineTo(px, yv) : c.moveTo(px, yv); }
        c.stroke(); c.globalAlpha = 1;
      });
      // выбранная кривая и её точки
      const a = ptsOf(sel), color = COLORS[VX_AUTO.indexOf(d) % COLORS.length];
      if (a.length) {
        const f = vxAutoSampler(vxAutoPrep(a));
        c.strokeStyle = color; c.lineWidth = 2.4; c.beginPath();
        for (let px = 0; px <= g.W; px += 2) { const yv = g.y(f(g.tOf(px))); px ? c.lineTo(px, yv) : c.moveTo(px, yv); }
        c.stroke();
        for (const p of a) {
          const act = drag && drag.pt === p || hoverPt === p;
          c.beginPath(); c.arc(g.x(p.t), g.y(p.v), act ? 7 : 5, 0, Math.PI * 2);
          c.fillStyle = '#0b0b0e'; c.fill(); c.lineWidth = 2.2; c.strokeStyle = act ? '#fff' : color; c.stroke();
        }
        const ap = drag ? drag.pt : hoverPt;
        if (ap) {
          const txt = (+ap.v).toFixed(d.dec) + ' ' + unit(d) + '  ·  ' + (+ap.t).toFixed(2) + ' ' + tr('с', 's');
          c.font = '800 10px Nunito Variable, system-ui, sans-serif';
          const w = c.measureText(txt).width + 12, bx = Math.max(2, Math.min(g.W - w - 2, g.x(ap.t) - w / 2)), by = Math.max(2, g.y(ap.v) - 28);
          c.fillStyle = 'rgba(5,8,14,.88)'; c.fillRect(bx, by, w, 16); c.fillStyle = '#fff'; c.fillText(txt, bx + 6, by + 12);
        }
      }
      // головка воспроизведения
      const ph = st.editor.playhead;
      if (ph != null) { c.fillStyle = 'rgba(255,255,255,.55)'; c.fillRect(Math.round(g.x(ph)), 0, 1, g.H); }
    }

    /* --- мышь --- */
    const pos = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !model()) return;
      const g = geom(), [px, py] = pos(e);
      const arr = ptsOf(sel).slice();
      let i = nearest(g, px, py), pt;
      if (i < 0) { pt = { t: clampT(g.tOf(px)), v: quant(g.vOf(py), g.d) }; arr.push(pt); arr.sort((p, q) => p.t - q.t); setPts(sel, arr); }
      else pt = arr[i];
      drag = { pt, moved: i < 0 };
      try { canvas.setPointerCapture(e.pointerId); } catch {}
      e.preventDefault(); draw();
    });
    canvas.addEventListener('pointermove', (e) => {
      const g = geom(), [px, py] = pos(e);
      if (drag) {
        const a = ptsOf(sel), i = a.indexOf(drag.pt);
        const lo = i > 0 ? a[i - 1].t + MIN_GAP : 0, hi = i < a.length - 1 ? a[i + 1].t - MIN_GAP : clampT(1e9);
        drag.pt.t = Math.max(lo, Math.min(hi, clampT(g.tOf(px)))); drag.pt.v = quant(g.vOf(py), g.d); drag.moved = true;
        draw(); return;
      }
      const i = nearest(g, px, py), p = i >= 0 ? ptsOf(sel)[i] : null;
      if (p !== hoverPt) { hoverPt = p; canvas.style.cursor = p ? 'grab' : 'crosshair'; draw(); }
    });
    const finish = () => { if (!drag) return; const moved = drag.moved; drag = null; if (moved) changed(); draw(); };
    canvas.addEventListener('pointerup', finish);
    canvas.addEventListener('pointercancel', finish);
    canvas.addEventListener('pointerleave', () => { if (!drag && hoverPt) { hoverPt = null; draw(); } });
    canvas.addEventListener('dblclick', (e) => {
      const g = geom(), [px, py] = pos(e), a = ptsOf(sel).slice(), i = nearest(g, px, py);
      if (i < 0) return;
      a.splice(i, 1); setPts(sel, a); hoverPt = null; changed();
    });
    window.addEventListener('resize', () => { if (el.isConnected) draw(); });

    fillPick(); refreshNote();
    return { el, draw, sync() { fillPick(); refreshNote(); draw(); } };
  }
