  /* ================================================================== */
  /*  Топ игроков на экране итогов                                       */
  /* ================================================================== */
  /* Когда игра завершена, слева от карточки «Раунд завершён» показываем таблицу: у кого лучшая средняя оценка реплик.
     Данные берём из состояния комнаты (game.takes: playerId, playerName, scoreTotal), ничего не запрашиваем. */
  (() => {
    const ANCHOR = /back to room|вернуться в комнату|раунд завершён|раунд завершен|round (?:complete|finished)/i;
    const TOP_MAX = 32;                  // максимум строк в таблице
    const NEED_LEFT = 230;               // сколько места слева нужно, иначе таблицу не показываем
    let box = null, sig = '';

    function findCard() {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!ANCHOR.test(n.nodeValue || '')) continue;
        for (let el = n.parentElement; el && el !== document.body; el = el.parentElement) {
          const r = el.getBoundingClientRect();
          if (r.width >= 600 && r.height >= 300) return r;
        }
      }
      return null;
    }

    function standings() {
      const st = room.state, g = st && st.game;
      if (!g || !g.completedAt || !Array.isArray(g.takes)) return [];
      const players = new Map((st.players || []).map((p) => [p.id, p]));
      const by = new Map();
      for (const t of g.takes) {
        const v = Number(t.scoreTotal != null ? t.scoreTotal : (t.score && t.score.total));
        if (!Number.isFinite(v)) continue;
        const p = players.get(t.playerId) || {};
        const e = by.get(t.playerId) || { id: t.playerId, name: t.playerName || p.name || '?', avatar: p.avatarUrl || '', sum: 0, n: 0 };
        e.sum += v; e.n += 1;
        by.set(t.playerId, e);
      }
      return [...by.values()].map((e) => ({ ...e, avg: e.sum / e.n }))
        .sort((a, b) => b.avg - a.avg || b.n - a.n || String(a.name).localeCompare(String(b.name)))
        .slice(0, TOP_MAX);
    }

    function build(rows) {
      const me = room.playerId;
      const list = rows.map((e, i) => h('div', { class: 'vxp-top-row' + (e.id === me ? ' me' : '') + (i < 3 ? ' p' + (i + 1) : '') },
        h('span', { class: 'vxp-top-rank' }, i + 1),
        e.avatar ? h('img', { class: 'vxp-top-ava', src: e.avatar, alt: '', onerror: (ev) => { ev.target.replaceWith(h('span', { class: 'vxp-top-ava' })); } }) : h('span', { class: 'vxp-top-ava' }),
        h('span', { class: 'vxp-top-name', title: e.name }, e.name),
        h('span', { class: 'vxp-top-avg', title: tr('Средняя оценка за ' + e.n + ' реплик', 'Average over ' + e.n + ' lines') }, Math.round(e.avg)),
        h('span', { class: 'vxp-top-n' }, '×' + e.n)));
      box.replaceChildren(
        h('div', { class: 'vxp-top-title' }, tr('Топ игроков', 'Top players')),
        h('div', { class: 'vxp-top-sub' }, tr('средняя оценка реплик', 'average line score')),
        ...list);
    }

    function tick() {
      const rows = standings();
      const card = rows.length && room.state ? findCard() : null;
      if (!card || card.left < NEED_LEFT) { if (box) box.style.display = 'none'; return; }
      if (!box) { box = h('aside', { class: 'vxp-toptable' }); }
      if (!box.isConnected) document.documentElement.appendChild(box);
      const next = JSON.stringify([rows.map((e) => [e.id, e.name, e.avatar, e.n, Math.round(e.avg * 10)]), room.playerId]);
      if (next !== sig) { sig = next; build(rows); }
      box.style.display = '';
      box.style.left = '16px';
      box.style.width = Math.min(300, card.left - 32) + 'px';
      box.style.top = Math.max(12, card.top) + 'px';
    }

    setInterval(() => { try { tick(); } catch (e) { console.warn('[Voxalike+OrdaxEd]', e); } }, 400);
    window.addEventListener('scroll', () => { try { if (box && box.style.display !== 'none') tick(); } catch {} }, { passive: true, capture: true });
  })();
