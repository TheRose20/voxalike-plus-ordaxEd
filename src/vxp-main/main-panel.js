  const panel = { root: null, editor: null, takeRef: null, refRef: null, lastQueueSig: '', bufInfo: null };

  function section(id, title, ...body) {
    const sec = h('div', { class: 'vxp-sec' + (settings.collapsed[id] ? ' collapsed' : ''), 'data-sec': id });
    const t = h('div', { class: 'vxp-title', onclick: () => { settings.collapsed[id] = !settings.collapsed[id]; sec.classList.toggle('collapsed', settings.collapsed[id]); saveSettings(); } },
      h('span', null, title), h('span', { class: 'vxp-caret' }, '▾'));
    sec.append(t, ...body);
    return sec;
  }
  function guideCheckbox() {
    const cb = h('input', { type: 'checkbox' });
    const lab = h('label', { class: 'vxp-check' }, cb, tr('Слушать оригинал при записи', 'Hear the original while recording'));
    cb.addEventListener('change', () => {
      const nat = qs('.recording-guide-toggle');
      if (!nat || nat.disabled) { cb.checked = false; return; }
      if ((nat.getAttribute('aria-pressed') === 'true') !== cb.checked) nat.click();
    });
    lab._sync = () => {
      const nat = qs('.recording-guide-toggle'), ok = nat && !nat.disabled;
      cb.disabled = !ok; lab.classList.toggle('disabled', !ok);
      lab.title = ok ? tr('Во время записи в наушниках звучит оригинальная реплика', 'The original line plays in your headphones while recording') : tr('Сейчас недоступно (не ваш ход или режим игры не поддерживает)', 'Unavailable now (not your turn, or the game mode doesn\'t support it)');
      cb.checked = !!(nat && nat.getAttribute('aria-pressed') === 'true');
    };
    widgets.add(lab);
    return lab;
  }
  const nativeTarget = () => { const t = currentTake(); return t && t.playerAudio ? { model: nativeModel(t.playerAudio), apply: () => { applyNative(t); refreshPanel(true); } } : null; };

  function diagRows() {
    const deck = qs('.single-stage-control-deck'), rows = [];
    const add = (label, st, note) => rows.push([label, st, note || '']);
    const sess = app.session(), pack = app.pack(), take = currentTake(), mic = app.mic();
    add(tr('Панель игры', 'Game panel'), deck ? 'ok' : 'wait', deck ? '' : tr('откройте сцену озвучки', 'open the voice-over stage'));
    add(tr('Кнопка «Записать»', 'Record button'), qs('.stage-record-button') ? 'ok' : 'wait', '');
    add('React', fiberOf(deck || qs('main') || qs('#root > *')) ? 'ok' : 'bad', tr('если ✗ — сайт изменился', 'if ✗ — the site has changed'));
    add(tr('Сессия озвучки', 'Session'), sess ? 'ok' : 'wait', '');
    add(tr('Данные клипов', 'Clip data'), pack ? 'ok' : 'wait', '');
    add(tr('Микрофон игры', 'Game mic'), mic ? 'ok' : 'wait', '');
    add(tr('Мой дубль', 'My take'), take ? 'ok' : 'wait', take ? '' : tr('после записи', 'after recording'));
    add(tr('Перехват микрофона', 'Mic hook'), audioHook.nodes.size ? 'ok' : 'wait', audioHook.nodes.size ? '' : tr('при записи', 'while recording'));
    const wk = typeof AudioWorkletNode !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);
    add(tr('Шумодав (AudioWorklet)', 'Noise suppressor'), !wk ? 'bad' : (audioHook.last && audioHook.last.nrNode ? 'ok' : (settings.nr ? 'wait' : 'wait')), !wk ? tr('браузер не поддерживает', 'not supported') : settings.nr ? '' : tr('выключен', 'off'));
    add(tr('Комната (сеть)', 'Room'), room.state ? 'ok' : 'wait', '');
    return rows;
  }
  function diagControls() {
    const list = h('div', { class: 'vxp-diag' });
    const verdict = h('div', { class: 'vxp-hint' });
    let rows = [], last = 0;
    const sym = { ok: '✓', wait: '…', bad: '✗' };
    const render = () => {
      rows = diagRows();
      list.replaceChildren(...rows.map(([l, st, n]) => h('div', { class: st }, h('i'), h('span', null, l), h('span', { class: 'n' }, n))));
      const bad = rows.filter((r) => r[1] === 'bad').length;
      verdict.className = 'vxp-hint' + (bad ? ' warn' : '');
      verdict.textContent = bad ? tr('Что-то не найдено — вероятно, сайт обновился. Скопируйте отчёт и пришлите его.', 'Something was not found — the site has probably been updated. Copy the report and send it.') : tr('Всё нужное найдено (… — появится позже, это нормально).', 'Everything needed was found (… appears later, that is normal).');
    };
    const wrap = h('div', { style: 'display:grid;gap:7px' }, list, verdict,
      h('div', { class: 'vxp-row' }, h('button', { class: 'vxp-btn small', type: 'button', onclick: async () => {
        render();
        const txt = 'Voxalike+OrdaxEd v' + VERSION + '\n' + navigator.userAgent + '\n' + location.href + '\n' + rows.map(([l, st, n]) => sym[st] + ' ' + l + (n ? ' (' + n + ')' : '')).join('\n');
        try { await navigator.clipboard.writeText(txt); toast(tr('Отчёт скопирован', 'Report copied')); }
        catch { const ta = h('textarea', { style: 'position:fixed;opacity:0' }, txt); document.body.append(ta); ta.select(); try { document.execCommand('copy'); toast(tr('Отчёт скопирован', 'Report copied')); } catch {} ta.remove(); }
      } }, tr('📋 Скопировать отчёт', '📋 Copy report'))));
    wrap._sync = () => { if (wrap.closest('.vxp-sec.collapsed')) return; const now = performance.now(); if (now - last < 1500) return; last = now; render(); };
    widgets.add(wrap);
    return wrap;
  }
  /** Логотип ROSE × ORDAX (картинка встроена в brand-logo.js). */
  const brandText = () => h('div', { class: 'vxp-brand vxp-brandx' }, h('b', null, 'ROSE'), h('span', { class: 'vxp-brose' }, '❀'), h('i', null, 'ORDAX'));
  const brandLogo = (cls) => h('img', { class: 'vxp-rolo' + (cls ? ' ' + cls : ''), src: BRAND_LOGO, alt: 'ROSE × ORDAX', draggable: 'false' });
  function brandBar(small) {
    return h('div', { class: 'vxp-brand' + (small ? ' sm' : '') }, h('b', { class: 'vxp-bvox' }, 'VOXALIKE+'), h('b', null, 'ROSE'), h('span', { class: 'vxp-brose' }, '❀'), h('i', null, 'ORDAX'), h('span', { class: 'vxp-logo' }), small ? null : h('span', { class: 'vxp-ver' }, 'v' + VERSION));
  }
  function buildPanel(deck) {
    const editor = new TrackEditor({
      onChange: () => { const t = currentTake(); if (t && t.playerAudio && panel.editor.model === takeModels.get(t.playerAudio)) applyNative(t); },
      onPlay: () => playNativeTogether(),
    });
    panel.editor = editor;
    panel.bufInfo = h('div', { class: 'vxp-hint' });
    panel.queueBox = h('div', { class: 'vxp-qhead' });
    const fxPanel = fxControls(nativeTarget);
    const appSec = section('app', tr('Настройки', 'Settings'), checkbox({ label: tr('Статистика игроков в лобби', 'Player stats in the lobby'), get: () => settings.lobbyStats, set: (v) => { settings.lobbyStats = v; saveSettings(); if (!v) qsa('.vxp-pst').forEach((x) => x.remove()); psScan(); }, title: tr('Co-op и PvP рядом с профилем игрока', 'Co-op and PvP next to the player profile') }), checkbox({ label: tr('Плеер на экране итогов', 'Results screen player'), get: () => settings.resultsPlayer !== false, set: (v) => { settings.resultsPlayer = v; saveSettings(); }, title: tr('Пауза и перемотка при просмотре результата озвучки; при подвисании видео звук ждёт его', 'Pause and seek while watching the dubbed result; audio waits if the video stalls') }), checkbox({ label: tr('Не останавливать ролик при входе/выходе игроков', 'Keep the video playing when players join/leave'), get: () => settings.keepPlaying !== false, set: (v) => { settings.keepPlaying = v; saveSettings(); }, title: tr('Сайт ставит просмотр на паузу, когда у другого игрока пропадает или появляется связь. Плеер пропускает такую паузу', 'The site pauses the video when another player disconnects or reconnects. The player ignores such pauses') }), themeControl(), langControl(), ...VXP.settingsExtras.map((f) => { try { return f(); } catch { return null; } }), h('div', { class: 'vxp-hint' }, 'Voxalike+OrdaxEd v' + VERSION + tr(' · основано на Voxalike+ (BeshkekArt, MIT)', ' · based on Voxalike+ (BeshkekArt, MIT)')));
    const root = h('div', { class: 'vxp-panel', id: 'vxp-panel' },
      brandBar(false),
      panel.queueBox,
      section('tracks', tr('Дорожки', 'Tracks'), editor.root, panel.bufInfo),
      h('div', { class: 'vxp-cols' },
        h('div', { class: 'vxp-col' },
          section('fx', tr('Обработка звука', 'Sound processing'), fxPanel.main)),
        h('div', { class: 'vxp-col' },
          section('space', tr('Пространство', 'Space'), fxPanel.space),
          appSec),
        h('div', { class: 'vxp-col' },
          section('pro', tr('Эквалайзер и динамика', 'EQ and dynamics'), fxPanel.pro),
          section('effector', tr('Эффектор голоса', 'Voice effector'), fxPanel.effector),
          section('mic', tr('Запись', 'Recording'), micControls(), guideCheckbox(), timingControls()),
          section('diag', tr('Диагностика', 'Diagnostics'), diagControls()))));
    deck.append(root);
    panel.root = root;
    panel.lastQueueSig = '';
    refreshPanel(true);
  }

  function playNativeTogether() {
    if (player.playing) return player.stop();
    const ed = panel.editor;
    const startAt = ed.playStart();
    if (!ed.ref) return toast(tr('Нет оригинала', 'No original'));
    const t = currentTake();
    const tracks = [{ samples: ed.ref.samples, sr: ed.ref.sr, startSec: 0, gain: 0.55 }];
    let dur = ed.ref.samples.length / ed.ref.sr;
    if (t && t.playerAudio) { const pa = t.playerAudio; tracks.push({ samples: pa.samples, sr: pa.sampleRate, startSec: 0, gain: 1 }); dur = Math.max(dur, pa.samples.length / pa.sampleRate); }
    ed.setPlaying(true);
    player.play({ tracks, dur: dur + 0.1, startAt, onTick: (x) => { ed.playhead = x; ed.draw(); }, onEnd: () => { ed.playhead = null; ed.setPlaying(false); ed.draw(); } });
  }

  function refreshPanel(force) {
    if (!panel.root || !panel.root.isConnected) return;
    const s = app.session(), t = currentTake();
    const refObj = s && s.referenceAudio, pa = t && t.playerAudio;
    const live = nativeRec.liveView();
    if (live && (nativeRec.phase === 'rec' || nativeRec.phase === 'tail' || nativeRec.phase === 'pre')) {
      if (refObj !== panel.refRef) { panel.refRef = refObj; panel.editor.ref = refObj ? { samples: refObj.samples, sr: refObj.sampleRate } : null; }
      panel.editor.setLive(live);
    } else {
      if (panel.editor.live) { panel.editor.live = null; force = true; }
      if (force || refObj !== panel.refRef || pa !== panel.takeRef) {
        const isNew = pa && pa !== panel.takeRef && !takeModels.has(pa);
        panel.refRef = refObj; panel.takeRef = pa;
        if (player.playing && !(studio && !studio.closing)) player.stop();   // плеер общий: пока открыта студия, обновление панели (чужая реплика) его не трогает
        if (isNew) { const m = nativeModel(pa); if (!isDefaultModel(m)) applyNative(t); }
        const m = pa ? nativeModel(pa) : null;
        panel.editor.set(refObj ? { samples: refObj.samples, sr: refObj.sampleRate } : null, m);
      }
    }
    // строка о буфере
    let info = '', warn = false;
    if (nativeRec.phase === 'tail') { info = tr('● Буфер: дописываю ещё ', '● Buffer: still recording ') + Math.max(0, Math.ceil((nativeRec.tailEnd - performance.now()) / 1000)) + tr(' с — можно продолжать говорить', ' s — you can keep talking'); warn = true; }
    else if (pa && takeModels.get(pa) && takeModels.get(pa).ext) info = tr('Буфер +', 'Buffer +') + Math.round(takeModels.get(pa).extTail) + tr(' с: опоздавшую фразу тяните влево, в светлое окно.', ' s: drag a late phrase left, into the light window.');
    else info = tr('Тяните свою дорожку мышью. В игру уходит то, что в светлом окне.', 'Drag your track with the mouse. What goes into the game is what is in the light window.');
    if (panel.bufInfo.textContent !== info) panel.bufInfo.textContent = info;
    panel.bufInfo.classList.toggle('warn', warn);
    syncWidgets();
    renderQueueBox();
  }
  onBus('native-live', () => {
    if (!panel.editor || !panel.root || !panel.root.isConnected) return;
    const live = nativeRec.liveView();
    if (live) panel.editor.setLive(live);
  });
  onBus('native-rec', () => refreshPanel(true));
  onBus('native-ext', () => { panel.takeRef = null; refreshPanel(true); toast(tr('Буфер записи добавлен к дублю', 'Recording buffer added to the take')); });

  /** Вместо логотипа и списка реплик: кнопка «Записать все заранее» и авто-отправка. Нет реплик у меня — показывается логотип. */
  function renderQueueBox() {
    const box = panel.queueBox; if (!box) return;
    syncRoomFromApp();
    const g = room.state && room.state.game, mine = myLines();
    const live = !!g && !g.completedAt && !!mine.length;
    const sig = live ? JSON.stringify([g.currentAssignmentIndex, g.takes.length, [...queue.entries()].map(([k, v]) => k + v.status), settings.autoSubmit]) : 'logo';
    if (sig === panel.lastQueueSig && box.childElementCount) return;
    panel.lastQueueSig = sig;
    box.style.display = live ? '' : 'none';
    if (!live) { box.replaceChildren(); return; }
    const left = mine.filter((a) => ['todo', 'now'].includes(lineStatus(g, a)));
    const done = mine.length - left.length;
    const ready = mine.filter((a) => lineStatus(g, a) === 'ready');   // записаны, но ещё не отправлены — в студию можно вернуться и переписать
    const cb = h('input', { type: 'checkbox' }); cb.checked = settings.autoSubmit;
    cb.addEventListener('change', () => { settings.autoSubmit = cb.checked; saveSettings(); trySubmit(); });
    box.replaceChildren(
      h('button', { class: 'vxp-btn vxp-qbig', type: 'button', disabled: !left.length && !ready.length, title: tr('Открыть студию и записать все свои реплики заранее; когда всё записано, но не отправлено — вернуться и переписать', 'Open the studio and record all your lines in advance; when everything is recorded but not sent yet — go back and re-record'), onclick: () => openStudio((left[0] || ready[0]).index) },
        left.length ? tr('🎙 Записать все заранее (', '🎙 Record all in advance (') + left.length + ')' : (ready.length ? tr('🎙 Вернуться в студию (в очереди ', '🎙 Back to the studio (queued ') + ready.length + ')' : tr('✓ Все реплики готовы', '✓ All lines ready')),
        h('small', null, tr('записано ', 'recorded ') + done + '/' + mine.length)),
      h('label', { class: 'vxp-check', title: tr('Когда подходит ваша очередь, заранее записанная реплика отправляется сама', 'When your turn comes, a pre-recorded line is submitted automatically') }, cb, tr('Авто-отправка в мой ход', 'Auto-submit on my turn')));
  }
  onBus('queue', () => { panel.lastQueueSig = ''; renderQueueBox(); studio && studio.renderList(); });
  onBus('room', () => { renderQueueBox(); studio && studio.renderList(); });

  /* ---------- монтирование ---------- */
  let mountScheduled = false;
  function ensureMounted() {
    mountScheduled = false;
    applyTheme();
    const deck = qs('.single-stage-control-deck');
    if (deck && !qs('#vxp-panel', deck)) {
      try { buildPanel(deck); } catch (e) { console.warn('[Voxalike+OrdaxEd] panel', e); }
    } else if (deck && panel.root && deck.lastElementChild !== panel.root) {
      deck.append(panel.root); // элементы игры всегда выше панели мода
    }
    if (!deck && nativeRec.phase !== 'idle' && nativeRec.phase !== 'tail') nativeRec.reset();
  }
  // setTimeout, а не rAF: в фоновой вкладке rAF не срабатывает
  const mo = new MutationObserver(() => { if (!mountScheduled) { mountScheduled = true; setTimeout(ensureMounted, 30); } });
  const startObserver = () => { mo.observe(document.documentElement, { childList: true, subtree: true }); ensureMounted(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startObserver); else startObserver();
  setInterval(() => { try { refreshPanel(false); } catch (e) { console.warn('[Voxalike+OrdaxEd]', e); } }, 400);

  /* Сетевая игра, ожидание: вместо строк «X is up / Next: Y» плитки с аватаром (копии плашек «Порядок озвучки») */
  (() => {
    let sig = '';
    const sync = () => {
      const box = document.querySelector('.single-stage-control-deck .multiplayer-waiting-actions');
      if (!box) { sig = ''; return; }
      const cur = document.querySelector('.round-slot.has-room-turn-order .room-turn-order .room-turn-card.is-current');
      const nxt = document.querySelector('.round-slot.has-room-turn-order .room-turn-order .room-turn-card.is-next');
      let tiles = box.querySelector(':scope > .vxp-tiles');
      if (!cur) { if (tiles) tiles.remove(); sig = ''; return; }
      const s2 = cur.outerHTML + (nxt ? nxt.outerHTML : '');
      if (tiles && s2 === sig) return;
      sig = s2;
      // копируем цепочку родителей плашки (viewport/track), чтобы работали стили сайта
      const chain = [];
      for (let n = cur.parentElement; n && !n.classList.contains('room-turn-order'); n = n.parentElement) chain.unshift(n);
      let inner = document.createElement('div');
      const root = inner; root.className = 'vxp-tiles room-turn-order';
      for (const n of chain) { const c = n.cloneNode(false); inner.append(c); inner = c; }
      inner.append(cur.cloneNode(true), ...(nxt ? [nxt.cloneNode(true)] : []));
      if (tiles) tiles.replaceWith(root); else box.prepend(root);
    };
    setInterval(() => { try { sync(); } catch (e) { /* не критично */ } }, 400);
  })();

  /* Сетевая игра: по наведению на плашку «Порядок озвучки» выезжает окошко с текстом реплики (из состояния комнаты) */
  (() => {
    let tip = null;
    const hide = () => { if (tip) { tip.remove(); tip = null; } };
    document.addEventListener('mouseover', (e) => {
      const card = e.target && e.target.closest ? e.target.closest('.room-turn-card') : null;
      if (!card || !card.closest('.round-slot.has-room-turn-order')) return;
      if (tip && tip._card === card) return;
      hide();
      const g = room.state && room.state.game, idx = Number(card.getAttribute('data-assignment'));
      const a = g && Array.isArray(g.assignments) ? g.assignments.find((x) => x.index === idx) : null;
      if (!a || !a.caption) return;
      tip = h('div', { class: 'vxp-turntip' }, a.role ? h('div', { class: 'vxp-turntip-role' }, a.role) : null, h('div', { class: 'vxp-turntip-text' }, a.caption));
      tip._card = card;
      document.body.append(tip);
      const r = card.getBoundingClientRect(), t = tip.getBoundingClientRect();
      tip.style.top = Math.max(8, Math.min(innerHeight - t.height - 8, r.top + r.height / 2 - t.height / 2)) + 'px';
      tip.style.left = Math.max(8, r.left - t.width - 12) + 'px';
      tip.classList.add('on');
    }, true);
    document.addEventListener('mouseout', (e) => {
      if (!tip) return;
      const to = e.relatedTarget;
      if (!to || !to.closest || to.closest('.room-turn-card') !== tip._card) hide();
    }, true);
    window.addEventListener('scroll', hide, true);
  })();

  /* ================================================================== */
  /*  ORDAX FX: окно эквалайзера и динамики                              */
