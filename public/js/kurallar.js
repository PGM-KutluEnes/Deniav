(async () => {
  const { h, api } = DV;
  DV.header();
  DV.footer();
  const app = document.getElementById('app');
  let cats = [];
  try { cats = (await api('/rules')).categories; } catch { /* asagida bos gosterilir */ }

  const tabs = h('nav', { class: 'rule-tabs' });
  const body = h('div');
  app.replaceChildren(h('div', { class: 'card pad rules' },
    h('span', { class: 'eyebrow' }, 'Sunucu kuralları'),
    cats.length ? tabs : '',
    body));

  if (!cats.length) {
    body.append(h('h1', null, 'Kurallar'), h('p', { class: 'muted', style: { marginTop: '10px' } }, 'Henüz kural eklenmedi.'));
    return;
  }

  // Secili kategori adreste (#3) durur; paylasilan link ayni sekmeyi acar.
  const pick = (id) => {
    const c = cats.find((x) => String(x.id) === String(id)) || cats[0];
    tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.id === String(c.id)));
    body.replaceChildren(
      h('h1', null, c.name),
      ...(c.sections.length ? c.sections.map((s) => h('section', null, h('h2', null, s.title), s.body && h('p', null, s.body)))
        : [h('p', { class: 'muted', style: { marginTop: '10px' } }, 'Bu kategoride henüz kural yok.')]));
    history.replaceState(null, '', `#${c.id}`);
  };
  tabs.append(...cats.map((c) => h('button', { 'data-id': c.id, onclick: () => pick(c.id) }, c.name)));
  pick(location.hash.slice(1));
})();
