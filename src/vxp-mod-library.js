// Voxalike+OrdaxEd — размеры локальных модов и прогресс в библиотеке.
(() => {
  'use strict';
  const MB = 1000000;
  const normalize = (value) => String(value || '').normalize('NFC').trim().toLocaleLowerCase();
  const sizeTier = (bytes) => bytes >= 600 * MB ? 'red' : bytes >= 400 * MB ? 'orange'
    : bytes >= 250 * MB ? 'yellow' : bytes >= 100 * MB ? 'green' : 'white';
  function summarize(records) {
    const byId = new Map();
    for (const record of records) {
      if (!record || !record.id || byId.has(record.id)) continue;
      const files = Array.isArray(record.files) ? record.files : [];
      if (!files.length || files.some((file) => !file || !file.blob || !Number.isFinite(file.blob.size))) continue;
      byId.set(record.id, {
        id: record.id, summary: record.summary || {}, name: record.name,
        bytes: files.reduce((sum, file) => sum + file.blob.size, 0),
      });
    }
    return [...byId.values()];
  }
  function matchRecord(records, title, slug) {
    const matches = records.filter((record) => slug
      ? record.summary.workshopSlug === slug
      : normalize(record.summary.title || record.name) === normalize(title));
    // Не приписываем размер чужого мода при неоднозначном совпадении.
    return matches.length === 1 ? matches[0] : null;
  }

  function compareCards(a, b) {
    const group = (entry) => entry.active ? 0 : entry.bytes == null ? 1 : 2;
    return group(a) - group(b) || ((a.bytes != null && b.bytes != null) ? b.bytes - a.bytes : 0) || a.index - b.index;
  }

  const init = ({ tr }) => {
    let records = [], queued = false, reading = false, checkedAt = 0;
    function localTr(ru, en) {
      const lang = window.__VXP__ && window.__VXP__.settings && window.__VXP__.settings.lang;
      if (lang === 'ru' || lang === 'en') return tr(ru, en);
      const site = document.documentElement.lang;
      return site ? (/^ru\b/i.test(site) ? tr(ru, ru) : tr(en, en)) : tr(ru, en);
    }
    function refresh() {
      if (reading || Date.now() - checkedAt < 3000 || !document.querySelector('.saved-pack-list')) return;
      const shared = window.__VXP_LOBBY_SHARED__;
      if (!shared) return;
      reading = true;
      shared.idbAllPacks().then((values) => { records = summarize(values); }).catch((err) => {
        records = [];
        console.warn('[Voxalike+OrdaxEd] mod library sizes', err);
      }).finally(() => { reading = false; checkedAt = Date.now(); schedule(); });
    }
    function render() {
      queued = false;
      for (const list of document.querySelectorAll('.saved-pack-list')) {
        const cards = [...list.children].filter((node) => node.matches('article.saved-pack-card'));
        const sizes = new Map();
        for (const card of cards) {
          const title = card.querySelector('.mod-card-title-row strong')?.textContent || '';
          let slug = '';
          const cover = card.querySelector('img.subscription-cover');
          if (cover) {
            try { slug = new URL(cover.src, location.href).pathname.match(/^\/packs\/([^/]+)\/covers\//)?.[1] || ''; } catch {}
          }
          const isDub = !card.classList.contains('mod-kind-judge');
          const record = isDub ? matchRecord(records, title, slug) : null;
          const copy = card.querySelector('.mod-card-copy');
          let badge = card.querySelector('.vxp-mod-size');
          if (record && copy) {
            sizes.set(card, record.bytes);
            if (!badge) {
              badge = document.createElement('span');
              badge.className = 'vxp-mod-size';
              copy.append(badge);
            }
            const text = (record.bytes / MB).toLocaleString(/^ru\b/i.test(localTr('ru', 'en')) ? 'ru' : 'en', { maximumFractionDigits: 1 }) + ' ' + localTr('МБ', 'MB');
            if (badge.textContent !== text) badge.textContent = text;
            const hint = localTr('Размер локальных файлов мода, не расход места браузера', 'Local mod file size, not browser disk usage');
            if (badge.title !== hint) badge.title = hint;
            const tier = sizeTier(record.bytes);
            if (card.dataset.vxpSizeTier !== tier) card.dataset.vxpSizeTier = tier;
          } else {
            badge?.remove();
            if (card.hasAttribute('data-vxp-size-tier')) card.removeAttribute('data-vxp-size-tier');
          }
          const installing = card.querySelector('.installing-button .install-progress-label');
          const raw = installing && !installing.classList.contains('indeterminate')
            ? installing.style.getPropertyValue('--install-progress').trim() : '';
          const progress = /^\d+(?:\.\d+)?%$/.test(raw) ? Math.max(0, Math.min(100, parseFloat(raw))) + '%' : '';
          const active = !!installing;
          if (card.classList.contains('vxp-mod-downloading') !== active) card.classList.toggle('vxp-mod-downloading', active);
          if (card.classList.contains('vxp-mod-pending') !== (active && !progress)) card.classList.toggle('vxp-mod-pending', active && !progress);
          if (card.style.getPropertyValue('--vxp-mod-progress') !== progress) {
            if (progress) card.style.setProperty('--vxp-mod-progress', progress);
            else card.style.removeProperty('--vxp-mod-progress');
          }
        }
        const sorted = cards.map((card, index) => ({
          card, index, bytes: sizes.get(card), active: card.classList.contains('vxp-mod-downloading'),
        })).sort(compareCards);
        for (let index = 0; index < sorted.length; index++) {
          if (sorted[index].card.style.order !== String(index)) sorted[index].card.style.order = String(index);
        }
        if (!list.classList.contains('vxp-mod-size-list')) list.classList.add('vxp-mod-size-list');
      }
      refresh();
    }
    function schedule() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(render);
    }
    const observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, {
      childList: true, subtree: true, attributes: true,
      attributeFilter: ['style', 'class', 'lang', 'src', 'data-vxp-mod-size-colors'],
    });
    setInterval(() => { if (document.visibilityState !== 'hidden') refresh(); }, 3000);
    schedule();
  };
  const plugin = { name: 'mod-library', init };
  if (window.__VXP__ && window.__VXP__.registerModule) window.__VXP__.registerModule(plugin.name, init);
  else (window.__VXP_PLUGINS__ ||= []).push(plugin);
})();
