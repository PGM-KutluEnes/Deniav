(async () => {
  const { h, api, tag, fmt, ago, icon } = DV;
  const app = document.getElementById('app');
  const user = await DV.header();
  DV.footer();
  if (!user) { app.replaceChildren(DV.loginCard()); return; }

  const { categories } = await DV.session();
  const catLabel = (k) => categories.find((c) => c.key === k)?.label || k;
  const me = await api('/me');

  const roles = [h('span', { class: 'tag approved plain' }, 'Whitelist')];
  if (user.admin) roles.push(h('span', { class: 'tag plain', style: { color: 'var(--brand)' } }, 'Yönetim'));
  else if (user.support) roles.push(h('span', { class: 'tag plain' }, 'Destek ekibi'));
  for (const d of user.review) if (!user.admin) roles.push(h('span', { class: 'tag plain' }, `${d.toUpperCase()} yönetimi`));

  const apps = me.applications.length ? me.applications.map((a) => h('div', { class: 'row col' },
    h('div', null,
      h('div', { class: 'row-main' }, h('b', null, `${a.deptName} başvurusu`), h('span', null, `${fmt(a.created_at)} · güncellendi ${ago(a.updated_at)}`)),
      tag(a.status)),
    a.status === 'revision' && h('div', { class: 'reason revise' }, h('b', null, 'Düzeltme istendi'), a.reason && h('p', null, a.reason), h('a', { class: 'btn btn-amber btn-sm', href: `/basvuru/${a.dept}`, style: { marginTop: '10px' } }, 'Başvurunu düzenle')),
    a.status === 'rejected' && a.reason && h('div', { class: 'reason' }, h('b', null, 'Ret sebebi'), h('p', null, a.reason), a.reviewer_name && h('div', { class: 'by' }, `Değerlendiren: ${a.reviewer_name}`))))
    : [h('div', { class: 'empty', style: { padding: '24px' } }, 'Henüz başvurun yok.')];

  const tickets = me.tickets.length ? me.tickets.map((t) => h('a', { class: 'row', href: `/destek/${t.id}` },
    h('div', { class: 'row-main' }, h('b', null, t.subject), h('span', null, `#${t.id} · ${catLabel(t.category)} · ${ago(t.updated_at)}`)),
    tag(t.status)))
    : [h('div', { class: 'empty', style: { padding: '24px' } }, 'Henüz destek talebin yok.')];

  app.replaceChildren(
    h('div', { class: 'card profile' },
      h('img', { class: 'avatar xl', src: user.avatar, alt: '' }),
      h('div', { style: { flex: 1, minWidth: 0 } },
        h('h1', null, user.name),
        h('div', { class: 'muted small' }, `@${user.username} · Discord ID ${user.id}`),
        h('div', { class: 'roles' }, roles)),
      user.staff && h('a', { class: 'btn btn-ghost', href: '/panel' }, icon('shield'), 'Yetkili paneli')),
    h('div', { class: 'grid-2' },
      h('section', { class: 'card' },
        h('div', { class: 'box-title' }, h('h2', null, 'Başvurularım'), h('a', { class: 'btn btn-ghost btn-sm', href: '/basvuru' }, icon('plus'), 'Başvur')),
        h('div', { class: 'rows' }, apps)),
      h('section', { class: 'card' },
        h('div', { class: 'box-title' }, h('h2', null, 'Destek taleplerim'), h('a', { class: 'btn btn-ghost btn-sm', href: '/destek/yeni' }, icon('plus'), 'Yeni talep')),
        h('div', { class: 'rows' }, tickets))));
})();
