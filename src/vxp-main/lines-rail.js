  /* ================================================================== */
  /*  Порядок озвучки и реплики слева от сцены                          */
  /* ================================================================== */
  /* На экране игры слева от сцены пустое место. Показываем там список реплик клипа: кто какую говорит и текст реплики.
     Данные из состояния комнаты (game.assignments: index, title, caption, role, playerId, playerName), ничего не запрашиваем.
     Плашки сайта «Порядок озвучки» при этом скрываются (они дублируются), освобождая место сверху. Если слева мало места, ничего не меняется. */
  (() => {
    const NEED_LEFT = 250;               // сколько места слева нужно, иначе панель не показываем
    let box = null, sig = '';

    function sceneRect() {
      const f = qs('.talk-stage-frame');
      if (!f) return null;
      const r = f.getBoundingClientRect();
      return r.width >= 400 ? r : null;
    }

    function build(items, cur, me, players) {
      const list = items.map((a) => {
        const p = players.get(a.playerId) || {};
        const state = a.index < cur ? ' done' : (a.index === cur ? ' cur' : (a.index === cur + 1 ? ' next' : ''));
        const ava = p.avatarUrl
          ? h('img', { class: 'vxp-lr-ava', src: p.avatarUrl, alt: '', onerror: (ev) => { ev.target.replaceWith(h('span', { class: 'vxp-lr-ava' }, String(a.playerName || '?').slice(0, 1))); } })
          : h('span', { class: 'vxp-lr-ava' }, String(a.playerName || '?').slice(0, 1));
        return h('div', { class: 'vxp-lr-row' + state + (a.playerId === me ? ' me' : ''), title: a.title || '' },
          h('div', { class: 'vxp-lr-who' },
            h('span', { class: 'vxp-lr-n' }, a.index + 1),
            ava,
            h('span', { class: 'vxp-lr-name' }, a.playerName || '?'),
            a.role ? h('span', { class: 'vxp-lr-role' }, a.role) : null),
          h('div', { class: 'vxp-lr-text' }, String(a.caption || '').replace(/@@/g, ' ')));
      });
      box.replaceChildren(h('div', { class: 'vxp-lr-title' }, tr('Порядок озвучки', 'Dubbing order')), ...list);
    }

    function tick() {
      const st = room.state, g = st && st.game;
      const items = g && Array.isArray(g.assignments) ? g.assignments : [];
      const sr = settings.linesRail !== false && items.length && qs('.room-turn-order') && !qs('.vxp-studio') ? sceneRect() : null;
      if (!sr || sr.left < NEED_LEFT) {
        if (box) box.style.display = 'none';
        document.documentElement.classList.remove('vxp-lrail-on');
        return;
      }
      if (!box) box = h('aside', { class: 'vxp-lrail' });
      if (!box.isConnected) document.documentElement.appendChild(box);
      const cur = Number(g.currentAssignmentIndex) || 0;
      const players = new Map((st.players || []).map((p) => [p.id, p]));
      const next = JSON.stringify([items.map((a) => [a.index, a.playerId, a.playerName, a.role, a.caption]), cur, room.playerId]);
      if (next !== sig) { sig = next; build(items, cur, room.playerId, players); }
      document.documentElement.classList.add('vxp-lrail-on');
      box.style.display = '';
      box.style.left = '16px';
      box.style.width = Math.min(330, sr.left - 32) + 'px';
      box.style.top = Math.max(12, sr.top) + 'px';
    }

    setInterval(() => { try { tick(); } catch (e) { console.warn('[Voxalike+OrdaxEd]', e); } }, 400);
    window.addEventListener('scroll', () => { try { if (box && box.style.display !== 'none') tick(); } catch {} }, { passive: true, capture: true });
    window.addEventListener('resize', () => { try { tick(); } catch {} });
  })();
