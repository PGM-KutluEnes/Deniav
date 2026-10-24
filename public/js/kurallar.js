(async () => {
  const { h, api, icon } = DV;
  DV.header();
  DV.footer();
  const app = document.getElementById('app');
  let cats = [];
  try { cats = (await api('/rules')).categories; } catch { /* asagida bos gosterilir */ }

  if (!cats.length) {
    app.replaceChildren(h('div', { class: 'card pad rules' }, h('span', { class: 'eyebrow' }, 'Sunucu kuralları'),
      h('h1', null, 'Kurallar'), h('p', { class: 'muted', style: { marginTop: '10px' } }, 'Henüz kural eklenmedi.')));
    return;
  }

  // "12. Karakter Ozellestirme" -> numara rozeti + baslik
  const split = (t) => { const m = String(t).match(/^(\d+)\.\s*(.*)$/); return m ? [m[1], m[2]] : [null, t]; };
  const norm = (s) => String(s || '').toLocaleLowerCase('tr');

  const side = h('nav', { class: 'rk-side' });
  const main = h('div', { class: 'rk-main' });
  const search = h('input', { class: 'input rk-search', type: 'search', placeholder: 'Kurallarda ara…' });
  app.replaceChildren(
    h('div', { class: 'rk-head' },
      h('div', null, h('span', { class: 'eyebrow' }, 'Sunucu kuralları'), h('h1', null, 'Kurallar'),
        h('p', { class: 'muted' }, 'Soldan bir kategori seç, kuralın üstüne tıklayınca ayrıntısı açılır.')),
      search),
    h('div', { class: 'rk' }, side, main));

  // Kural satiri: tiklayinca icerik asagi dogru kayarak acilir.
  const ruleRow = (s, open) => {
    const [no, title] = split(s.title);
    const row = h('div', { class: `rk-rule${open ? ' open' : ''}`, id: `k${s.id}` });
    const btn = h('button', { type: 'button', class: 'rk-q', 'aria-expanded': String(!!open) },
      no ? h('span', { class: 'rk-no' }, no) : h('span', { class: 'rk-no' }, '•'),
      h('span', { class: 'rk-t' }, title),
      h('span', { class: 'rk-chev' }, icon('chevron')));
    btn.addEventListener('click', () => {
      const on = !row.classList.contains('open');
      row.classList.toggle('open', on);
      btn.setAttribute('aria-expanded', String(on));
      if (on) history.replaceState(null, '', `#${s.category_id || cur}-${s.id}`);
    });
    row.append(btn, h('div', { class: 'rk-a' }, h('div', null,
      s.body ? h('p', null, s.body) : h('p', { class: 'muted' }, 'Bu kuralın metni yakında eklenecek.'))));
    return row;
  };

  let cur = null;
  const pick = (id, openRule) => {
    const c = cats.find((x) => String(x.id) === String(id)) || cats[0];
    cur = c.id;
    side.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.id === String(c.id)));
    main.replaceChildren(
      h('div', { class: 'rk-cat' }, h('h2', null, c.name), h('span', null, `${c.sections.length} kural`)),
      c.sections.length
        ? h('div', { class: 'rk-list' }, c.sections.map((s, i) => { const r = ruleRow({ ...s, category_id: c.id }, String(s.id) === String(openRule)); r.style.setProperty('--i', Math.min(i, 20)); return r; }))
        : h('p', { class: 'muted' }, 'Bu kategoride henüz kural yok.'));
    if (!openRule) history.replaceState(null, '', `#${c.id}`);
    else document.getElementById(`k${openRule}`)?.scrollIntoView({ block: 'center' });
  };

  side.append(...cats.map((c) => h('button', { type: 'button', 'data-id': c.id, onclick: () => { search.value = ''; pick(c.id); } },
    h('span', { class: 'rk-side-t' }, c.name), h('span', { class: 'rk-side-n' }, c.sections.length))));

  // Arama: butun kategorilerde baslik ve metin.
  search.addEventListener('input', () => {
    const q = norm(search.value.trim());
    if (!q) return pick(cur);
    side.querySelectorAll('button').forEach((b) => b.classList.remove('on'));
    const hits = cats.flatMap((c) => c.sections.filter((s) => norm(s.title).includes(q) || norm(s.body).includes(q)).map((s) => ({ ...s, category_id: c.id, cat: c.name })));
    main.replaceChildren(
      h('div', { class: 'rk-cat' }, h('h2', null, `“${search.value.trim()}”`), h('span', null, `${hits.length} sonuç`)),
      hits.length ? h('div', { class: 'rk-list' }, hits.map((s) => { const r = ruleRow(s, false); r.querySelector('.rk-t').append(h('small', null, s.cat)); return r; }))
        : h('p', { class: 'muted' }, 'Aramaya uyan kural yok.'));
  });

  // Adres: #kategori ya da #kategori-kural (paylasilan link o kurali acik getirir).
  const [hc, hr] = location.hash.slice(1).split('-');
  pick(hc, hr);
})();
