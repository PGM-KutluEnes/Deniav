(async () => {
  const { h, api, modal, toast, fmtDay } = DV;
  DV.header({ clear: true });
  DV.footer();

  const { connect, invite } = await DV.session();
  if (invite) document.getElementById('invite').href = invite;
  const btn = document.getElementById('connect');
  if (connect) {
    btn.href = `fivem://connect/${connect}`;
    btn.addEventListener('click', () => {
      toast(`FiveM açılıyor ve ${connect} adresine bağlanıyor. Açılmadıysa bilgisayarında FiveM'in yüklü olduğundan emin ol.`, '', 'Şehre bağlanılıyor');
    });
  } else {
    btn.addEventListener('click', (e) => { e.preventDefault(); toast('Sunucu adresi henüz ayarlanmadı.', 'err'); });
  }

  // Discord girisinden donus mesajlari
  const GIRIS = {
    'whitelist-yok': ['Whitelist rolün yok', 'Siteye giriş için Discord sunucumuzda Whitelist rolün olmalı. Önce whitelist başvurusunu tamamla.'],
    'sunucu-yok': ['Discord sunucumuzda değilsin', 'Önce Discord sunucumuza katıl (Discord düğmesi), sonra tekrar giriş yap.'],
    engelli: ['Giriş engellendi', 'Hesabın kara listede olduğu için siteye giriş yapamazsın.'],
    iptal: ['Giriş iptal edildi', 'Discord izin ekranında işlemi iptal ettin.'],
    hata: ['Giriş yapılamadı', 'Discord ile bağlantıda bir sorun oldu. Biraz sonra tekrar dene.'],
    'ayar-eksik': ['Giriş henüz açık değil', 'Discord girişi sunucu tarafında henüz ayarlanmadı. Yetkililere haber ver.'],
  };
  const g = new URLSearchParams(location.search).get('giris');
  if (GIRIS[g]) {
    toast(GIRIS[g][1], 'err', GIRIS[g][0]);
    history.replaceState(null, '', '/');
  }

  // ── guncellemeler ──
  let data;
  try { data = await api('/updates'); } catch { return; }
  const list = data.updates;
  const ribbon = document.getElementById('ribbon');

  const updateBody = (u) => h('div', { class: 'upd-item' },
    h('p', null, u.body),
    u.image && h('img', { src: u.image, alt: '', loading: 'lazy' }));

  function showAll() {
    const groups = new Map();
    for (const u of list) (groups.get(u.date) || groups.set(u.date, []).get(u.date)).unshift(u);
    modal(h('div', null,
      h('h2', null, 'Güncellemeler'),
      h('p', { class: 'sub' }, 'Şehirde son yapılan değişiklikler.'),
      h('div', { class: 'upd-list' }, [...groups].map(([date, items]) => h('section', null,
        h('h3', null, fmtDay(date)),
        h('ul', null, items.map((u) => h('li', null, updateBody(u)))))))), { wide: true });
  }

  if (list.length) {
    const top = list[0];
    ribbon.hidden = false;
    // Not: native append() false'u "false" yazisi olarak basar; h() gibi filtrelemez.
    ribbon.append(...[
      h('span', { class: 'ribbon-tag' }, 'Yeni'),
      h('span', { class: 'ribbon-text' }, top.body.split('\n')[0]),
      list.length > 1 && h('span', { class: 'ribbon-more' }, `+${list.length - 1} daha`),
      DV.icon('chevron'),
    ].filter(Boolean));
    ribbon.addEventListener('click', showAll);
  }

})();
