(() => {
  const { h } = DV;
  DV.header();
  DV.footer();
  const sec = (t, ...p) => h('section', { style: { marginTop: '22px' } }, h('h2', { style: { fontSize: '17px', marginBottom: '6px' } }, t), p.map((x) => h('p', { class: 'muted', style: { marginTop: '6px' } }, x)));
  document.getElementById('app').replaceChildren(h('div', { class: 'card pad', style: { maxWidth: '760px', margin: '0 auto' } },
    h('span', { class: 'eyebrow' }, 'Kişisel veriler'),
    h('h1', { style: { fontSize: '26px' } }, 'Aydınlatma Metni'),
    sec('Hangi verileri işliyoruz?',
      'Discord ile giriş yaptığında Discord kullanıcı kimliğin, kullanıcı adın, görünen adın ve profil fotoğrafın; DeniaV Discord sunucusundaki rollerin; başvuru formlarına yazdığın cevaplar; destek taleplerindeki mesajların ve eklediğin görseller kaydedilir.'),
    sec('Neden işliyoruz?',
      'Siteye yalnızca Whitelist rolü olan oyuncuların girmesini sağlamak, birim başvurularını değerlendirmek ve destek taleplerini yanıtlamak için. Verilerin reklam ya da başka bir amaçla üçüncü kişilerle paylaşılmaz.'),
    sec('Kim görebilir?',
      'Başvurularını yalnızca ilgili birimin yönetimi (ör. EMS başvurusunu Başhekim) ve sunucu yönetimi görür. Destek taleplerini destek ekibi görür. Ret sebepleri sana ve yetkililere görünür.'),
    sec('Ne kadar saklıyoruz?',
      'Başvuru ve talep kayıtları, sunucu kurallarına uyumun takibi için sunucu faaliyette olduğu sürece saklanır. Oturum bilgisi 14 gün sonra kendiliğinden silinir.')));
})();
