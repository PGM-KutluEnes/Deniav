(async () => {
  const { h, api, icon, toast, tag, ago, fmt, fmtDay, modal } = DV;
  const app = document.getElementById('app');
  const { user } = await DV.session();

  const DEPT_NAME = { whitelist: 'Whitelist', lspd: 'LSPD', bcso: 'BCSO', ems: 'EMS' };
  const TAB_LABEL = { ...DEPT_NAME, destek: 'Destek', oyuncular: 'Oyuncular' };

  // Kalici silme onayi. Iptal: ESC ya da disari tiklama.
  function confirmDelete(title, text, onYes) {
    const btn = h('button', { class: 'btn btn-red' }, 'Sil');
    const close = modal(h('div', null,
      h('h2', null, title),
      h('p', { class: 'sub' }, `${text} Bu geri alınamaz.`),
      h('div', { class: 'modal-actions', style: { justifyContent: 'flex-end' } }, btn)));
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try { await onYes(); close(); } catch (e) { toast(e.message, 'err'); btn.disabled = false; }
    });
  }

  // Oyundaki karakterler (QBCore). Eslesme yoksa aciklama gosterilir.
  const charRows = (chars) => (chars?.length
    ? chars.map((c) => h('div', { class: 'row' },
      h('div', { class: 'row-main' }, h('b', null, c.name),
        h('span', null, [c.citizenid, c.job, c.gang && `Çete: ${c.gang}`, c.lastSeen && `son kayıt ${ago(c.lastSeen)}`].filter(Boolean).join(' · ')))))
    : [h('div', { class: 'empty', style: { padding: '16px' } }, 'Karakter bulunamadı. Oyuncu, DeniaV-weblink açıkken oyuna en az bir kez girince görünür.')]);
  const APP_STATUS = [['pending', 'Bekleyen'], ['interview', 'Mülakat'], ['approved', 'Onaylanan'], ['rejected', 'Reddedilen']];
  const TICKET_STATUS = [['waiting', 'Bekleyen'], ['answered', 'Yanıtlanan'], ['closed', 'Çözülen']];
  // "Duzenleme iste" icin hazir notlar (tiklayinca metne eklenir).
  const QUICK_REVISE = [
    'Cevapların çok kısa. Senaryo sorularını karakterinin bakış açısından, daha ayrıntılı yaz.',
    'Karakter hikâyen yetersiz. Geçmişini, ailesini ve şehre neden geldiğini birkaç cümleyle anlat.',
    'Bazı cevapların kopyala-yapıştır ya da yapay zekâ ile yazılmış görünüyor. Kendi cümlelerinle yeniden yaz.',
    'Kurallarla ilgili sorulardaki cevapların eksik ya da yanlış. Kuralları okuyup bu kısmı düzelt.',
    'Karakter adın kurallara uygun değil. Gerçekçi bir ad ve soyad yaz (ünlü / bilinen isimler olmaz).',
    'Yaş, aktiflik saati ya da Steam bilgilerin eksik veya hatalı. Bu alanları kontrol et.',
  ];
  const QUICK_REASONS = [
    'Cevapların çok kısa ve yüzeysel. Senaryolarda karakterinin bakış açısından, ayrıntılı cevaplar bekliyoruz.',
    'Kural bilgin yetersiz. Sunucu ve birim kurallarını okuyup tekrar başvurabilirsin.',
    'Cevapların kopyala-yapıştır ya da yapay zekâ ile yazılmış görünüyor.',
    'Aktiflik saatlerin birimin ihtiyacını karşılamıyor.',
    'Mülakatta beklenen performansı gösteremedin.',
    'Birimin şu an alımı kapalı. Alımlar açılınca tekrar başvurabilirsin.',
  ];

  if (!user || !user.staff) {
    await DV.header();
    app.replaceChildren(h('div', { class: 'panel-main full' },
      user ? h('div', { class: 'card pad noaccess' }, h('h2', null, 'Yetkin yok'), h('p', { class: 'muted', style: { marginTop: '6px' } }, 'Yetkili paneli yalnızca yönetim, destek ekibi ve birim yöneticileri içindir.'))
        : DV.loginCard('Yetkili paneline girmek için Discord hesabınla giriş yap.')));
    return;
  }

  const tabs = [
    ...user.review.map((d) => ({ key: d, label: DEPT_NAME[d], href: `/panel/${d}` })),
    user.support && { key: 'destek', label: 'Destek', href: '/panel/destek' },
    user.players && { key: 'oyuncular', label: 'Oyuncular', href: '/panel/oyuncular' },
    user.updates && { key: 'guncellemeler', label: 'Güncellemeler', href: '/panel/guncellemeler' },
    user.updates && { key: 'kurallar', label: 'Kurallar', href: '/panel/kurallar' },
    user.owner && { key: 'girisekrani', label: 'Giriş Ekranı', href: '/panel/girisekrani' },
    user.owner && { key: 'yetkiler', label: 'Yetkiler', href: '/panel/yetkiler' },
    user.owner && { key: 'kayitlar', label: 'Kayıtlar', href: '/panel/kayitlar' },
  ].filter(Boolean);

  const parts = location.pathname.split('/').filter(Boolean);
  const state = {
    tab: tabs.some((t) => t.key === parts[1]) ? parts[1] : tabs[0].key,
    // /panel/oyuncular/izle/<cid> gibi iki parcali adresler de id olarak tutulur.
    id: parts.slice(2).join('/') || null,
    status: null,
    q: '',
  };
  let poll;
  let listPoll;
  // Giris Ekrani sekmesindeki calar: baska sekmeye gecince susar.
  let lsAudio = null;

  async function drawHeader() {
    const ov = await api('/staff/overview').catch(() => ({ apps: [], waitingTickets: null }));
    for (const t of tabs) {
      if (DEPT_NAME[t.key]) t.badge = ov.apps.find((a) => a.dept === t.key && a.status === 'pending')?.n || null;
      if (t.key === 'destek') t.badge = ov.waitingTickets || null;
    }
    await DV.header({ nav: tabs, active: state.tab });
    document.querySelectorAll('.topnav a').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      go(a.dataset.key, null);
    }));
  }

  function go(tab, id, push = true) {
    const changedTab = tab !== state.tab;
    state.tab = tab;
    state.id = id ? String(id) : null;
    if (changedTab) { state.status = null; state.q = ''; }
    if (push) history.pushState(null, '', `/panel/${tab}${state.id ? `/${state.id}` : ''}`);
    document.querySelectorAll('.topnav a').forEach((a) => a.classList.toggle('on', a.dataset.key === tab));
    render(changedTab);
  }
  addEventListener('popstate', () => {
    const p = location.pathname.split('/').filter(Boolean);
    go(tabs.some((t) => t.key === p[1]) ? p[1] : tabs[0].key, p.slice(2).join('/') || null, false);
  });

  const side = h('aside', { class: 'panel-side' });
  const main = h('section', { class: 'panel-main' });

  function render(full = true) {
    clearInterval(poll);
    clearInterval(listPoll);
    if (lsAudio) { lsAudio.pause(); lsAudio = null; }
    if (state.tab === 'kayitlar') {
      main.className = 'panel-main full';
      app.replaceChildren(main);
      return auditTab();
    }
    if (state.tab === 'guncellemeler') {
      main.className = 'panel-main full';
      app.replaceChildren(main);
      return updatesTab();
    }
    if (state.tab === 'girisekrani') {
      main.className = 'panel-main full';
      app.replaceChildren(main);
      return loadscreenTab();
    }
    if (state.tab === 'oyuncular') {
      main.className = 'panel-main full';
      app.replaceChildren(main);
      return playersTab();
    }
    main.className = 'panel-main';
    if (!app.contains(side)) app.replaceChildren(side, main);
    if (DEPT_NAME[state.tab]) return deptTab(full);
    if (state.tab === 'destek') return ticketTab(full);
    if (state.tab === 'yetkiler') return teamTab();
    if (state.tab === 'kurallar') return rulesTab();
  }

  const copy = (text) => navigator.clipboard?.writeText(text).then(() => toast('Kopyalandı.', 'ok'));
  // Oyuncu profili: son 3 ayin talepleri + basvurulari. Sadece yetkili panelinde.
  async function profileModal(id) {
    let d;
    try { d = await api(`/staff/user/${id}`); } catch (e) { toast(e.message, 'err'); return; }
    const { categories } = await DV.session();
    const catLabel = (k) => categories.find((c) => c.key === k)?.label || k;
    let close;
    const openTicket = (t) => { close(); go('destek', t.id); };
    close = modal(h('div', null,
      h('div', { class: 'detail-head', style: { marginBottom: '6px' } },
        h('img', { class: 'avatar lg', src: d.user.avatar, alt: '' }),
        h('div', null,
          h('h2', null, d.user.name),
          h('div', { class: 'meta' }, h('span', null, `@${d.user.username}`), h('span', null, `ID ${d.user.id}`)),
          h('div', { class: 'meta' }, h('span', null, `İlk giriş ${fmt(d.user.firstSeen)}`), h('span', null, `Son giriş ${ago(d.user.lastLogin)}`)))),
      h('div', { class: 'section-title' }, `Karakterleri (${d.characters.length})`),
      h('div', { class: 'sunken rows' }, charRows(d.characters)),
      h('div', { class: 'section-title' }, `Son 3 ayın destek talepleri (${d.tickets.length})`),
      h('div', { class: 'sunken rows', style: { maxHeight: '320px', overflowY: 'auto' } },
        d.tickets.length ? d.tickets.map((t) => h(user.support ? 'button' : 'div', {
          class: 'row', style: { width: '100%', textAlign: 'left' }, onclick: user.support ? () => openTicket(t) : null,
        },
          h('div', { class: 'row-main' }, h('b', null, `#${t.id} ${t.subject}`),
            h('span', null, [catLabel(t.category), fmt(t.created_at), `${t.messages} mesaj`, t.assignee_name && `İlgilenen: ${t.assignee_name}`].filter(Boolean).join(' · '))),
          tag(t.status)))
          : h('div', { class: 'empty', style: { padding: '20px' } }, 'Son 3 ayda talebi yok.')),
      d.applications.length > 0 && h('div', null,
        h('div', { class: 'section-title' }, 'Başvuruları'),
        h('div', { class: 'sunken rows' }, d.applications.map((x) => h('button', {
          class: 'row', style: { width: '100%', textAlign: 'left' }, onclick: () => { close(); go(x.dept, x.id); },
        },
          h('div', { class: 'row-main' }, h('b', null, `${x.deptName} · #${x.id}`), h('span', null, [fmt(x.created_at), x.reviewer_name && `Değerlendiren: ${x.reviewer_name}`].filter(Boolean).join(' · ')),
            x.reason && h('span', { style: { display: 'block' } }, `Sebep: ${x.reason}`)),
          tag(x.status)))))), { wide: true });
  }

  const userMeta = (u) => [
    h('a', { href: '#', onclick: (e) => { e.preventDefault(); profileModal(u.id); } }, 'Profil'),
    h('span', null, `@${u.username || '?'}`),
    h('a', { href: `https://discord.com/users/${u.id}`, target: '_blank', rel: 'noopener' }, 'Discord profili'),
    h('a', { href: '#', onclick: (e) => { e.preventDefault(); copy(u.id); } }, 'ID kopyala'),
  ];
  const seg = (items, counts, active, onPick) => h('div', { class: 'seg' }, items.map(([k, label]) =>
    h('button', { class: k === active ? 'on' : null, onclick: () => onPick(k) }, label, counts[k] ? h('span', { class: 'badge' }, counts[k]) : null)));

  // ═════════════════════ BASVURULAR ═════════════════════
  async function deptTab(full) {
    const dept = state.tab;
    state.status ||= 'pending';
    const list = h('div', { class: 'scroll side-list' }, h('div', { class: 'spinner' }));
    if (full) main.replaceChildren(h('div', { class: 'panel-empty' }, 'İncelemek için bir başvuru seçin.'));
    const segHost = h('div');
    side.replaceChildren(h('h1', null, `${DEPT_NAME[dept]} Başvuruları`), segHost, list);

    async function loadList() {
      const d = await api(`/staff/applications/${dept}?status=${state.status}`);
      if (state.tab !== dept) return;
      segHost.replaceChildren(seg(APP_STATUS, d.counts, state.status, (k) => { state.status = k; loadList(); }));
      list.replaceChildren(...(d.list.length ? d.list.map((a) => h('button', {
        class: `li${String(a.id) === state.id ? ' on' : ''}`, 'data-id': a.id,
        onclick: () => { history.pushState(null, '', `/panel/${dept}/${a.id}`); state.id = String(a.id); markOn(list); openApp(a.id, loadList); },
      },
        h('img', { class: 'avatar', src: a.avatar, alt: '', loading: 'lazy' }),
        h('span', { class: 'li-main' }, h('span', { class: 'li-title' }, a.name || a.username),
          h('span', { class: 'li-sub' }, [`@${a.username || '?'}`, a.ic_name, a.ooc_age && `${a.ooc_age} yaş`, a.attempt > 1 && `${a.attempt}. başvuru`].filter(Boolean).join(' · '))),
        h('span', { class: 'li-meta' }, ago(state.status === 'pending' ? a.created_at : a.updated_at),
          a.status === 'revision' ? h('span', { class: 'rev-count', title: 'Oyuncunun düzeltip tekrar göndermesi bekleniyor' }, 'düzenlemede')
            : a.revisions > 0 && h('span', { class: 'rev-count', title: 'Oyuncu başvurusunu düzenleyip tekrar gönderdi' }, 'düzenlendi'),
          a.rejects > 0 && h('span', { class: 'ret-count', title: `Bu birimde ${a.rejects} kez reddedildi` }, `${a.rejects} ret`),
          a.reviewer_name && state.status !== 'pending' && h('span', { class: 'who' }, a.reviewer_name))))
        : [h('div', { class: 'empty' }, 'Bu listede başvuru yok.')]));
    }
    await loadList();
    if (state.id) openApp(state.id, loadList);
    listPoll = setInterval(() => { if (!document.hidden) loadList(); }, 30000);
  }

  const markOn = (list) => list.querySelectorAll('.li, .seg button[data-id]').forEach((b) => b.classList.toggle('on', b.dataset.id === state.id));

  async function openApp(id, reloadList) {
    main.replaceChildren(h('div', { class: 'spinner' }));
    let d;
    try { d = await api(`/staff/application/${id}`); } catch (e) { main.replaceChildren(h('div', { class: 'panel-empty' }, e.message)); return; }
    if (state.id !== String(id)) return;
    const a = d.application;
    // Notlar gecmisin yaninda en ustte de gosterilir, en yenisi basta.
    const notes = d.events.filter((e) => e.action === 'note' && e.note).reverse();
    const ACTION_TR = { submit: 'Başvuru gönderildi', interview: 'Mülakata alındı', approve: 'Onaylandı', reject: 'Reddedildi', reopen: 'Yeniden değerlendirmeye alındı', revise: 'Düzenleme istendi', resubmit: 'Düzenlenip tekrar gönderildi', note: 'Not eklendi', chance: 'Tekrar şans verildi' };

    const act = async (action, note) => {
      const r = await api(`/staff/application/${a.id}`, { method: 'POST', body: { action, note } });
      toast({ interview: 'Başvuru mülakata alındı.', approve: 'Başvuru onaylandı.', reject: 'Başvuru reddedildi.', reopen: 'Başvuru yeniden bekleyenlere alındı.', revise: 'Başvuru düzenlemeye gönderildi; oyuncuya haber verildi.', note: 'Not kaydedildi.', chance: 'Oyuncu yeniden başvurabilir.' }[action], 'ok');
      // Onayda rol verildi mi? Verilemediyse yetkili elle versin diye uyar.
      if (r.role) toast(r.role.ok ? 'Discord rolü verildi.' : `Discord rolü verilemedi: ${r.role.error}. Rolü Discord'dan elle ver.`, r.role.ok ? 'ok' : 'err');
      await reloadList();
      openApp(a.id, reloadList);
      drawHeader();
    };

    const noteModal = ({ title, sub, btnText, btnClass, action, required, chips }) => {
      const ta = h('textarea', { class: 'input', rows: 5, maxlength: 2000, placeholder: required ? 'Sebebi yaz…' : 'İsteğe bağlı not…' });
      const btn = h('button', { class: `btn ${btnClass}` }, btnText);
      const close = modal(h('div', null,
        h('h2', null, title), h('p', { class: 'sub' }, sub),
        h('div', { style: { marginTop: '18px' } },
          chips && h('div', { class: 'chips' }, chips.map((c) => h('button', { type: 'button', onclick: () => { ta.value = ta.value ? `${ta.value}\n${c}` : c; ta.focus(); } }, c.length > 44 ? `${c.slice(0, 42)}…` : c))),
          ta),
        h('div', { class: 'modal-actions', style: { justifyContent: 'flex-end' } }, btn)));
      btn.addEventListener('click', async () => {
        if (required && ta.value.trim().length < 5) { toast('Sebebi yaz (en az 5 karakter).', 'err'); ta.focus(); return; }
        btn.disabled = true;
        try { await act(action, ta.value.trim()); close(); } catch (e) { toast(e.message, 'err'); btn.disabled = false; }
      });
      setTimeout(() => ta.focus(), 50);
    };

    const actions = [];
    if (a.status === 'pending') actions.push(h('button', { class: 'btn btn-amber', onclick: () => act('interview').catch((e) => toast(e.message, 'err')) }, icon('mic'), 'Mülakata al'));
    if (a.status === 'pending' || a.status === 'interview') {
      actions.push(
        h('button', { class: 'btn btn-green', onclick: () => noteModal({ title: 'Başvuruyu onayla', sub: `${a.user.name} ${DEPT_NAME[a.dept]} birimine kabul edilecek ve Discord'dan bilgilendirilecek.`, btnText: 'Onayla', btnClass: 'btn-green', action: 'approve' }) }, icon('check'), 'Onayla'),
        h('button', { class: 'btn btn-red', onclick: () => noteModal({ title: 'Başvuruyu reddet', sub: 'Yazdığın sebebi hem oyuncu hem yetkililer görür.', btnText: 'Reddet', btnClass: 'btn-red', action: 'reject', required: true, chips: QUICK_REASONS }) }, icon('x'), 'Reddet'),
        // Duzenleme sansi: oyuncu notu gorur, basvurusunu duzeltip tekrar gonderir (bekleyenlere doner).
        h('button', { class: 'btn btn-amber', onclick: () => noteModal({ title: 'Düzenleme iste', sub: 'Yazdığın notu oyuncu görür; başvurusunu düzeltip tekrar gönderebilir. Başvuru o zamana kadar Bekleyen\'de "düzenlemede" etiketiyle durur.', btnText: 'Düzenlemeye gönder', btnClass: 'btn-amber', action: 'revise', required: true, chips: QUICK_REVISE }) }, icon('note'), 'Düzenleme iste'));
    } else {
      actions.push(h('button', { class: 'btn btn-ghost', onclick: () => act('reopen').catch((e) => toast(e.message, 'err')) }, 'Yeniden değerlendir'));
    }
    if (a.status === 'rejected' && d.rejects.blocked && user.admin) {
      actions.push(h('button', { class: 'btn btn-green', onclick: () => noteModal({ title: 'Tekrar şans ver', sub: `${a.user.name} ${d.rejects.count} kez reddedildi. Bir başvuru hakkı daha verilecek ve beklemeden yeniden başvurabilecek.`, btnText: 'Şans ver', btnClass: 'btn-green', action: 'chance' }) }, icon('check'), 'Tekrar şans ver'));
    }
    actions.push(h('button', { class: 'btn btn-ghost', style: { marginLeft: 'auto' }, onclick: () => noteModal({ title: 'Not ekle', sub: 'Notu yalnızca yetkililer görür.', btnText: 'Notu kaydet', btnClass: 'btn-light', action: 'note', required: true }) }, icon('note'), 'Not ekle'));
    if (user.admin) {
      actions.push(h('button', { class: 'btn btn-red', onclick: () => confirmDelete('Başvuruyu sil', `${a.answers.ic_name || a.user.name} adlı başvuru ve geçmişi kalıcı olarak silinir.`, async () => {
        await api(`/staff/application/${a.id}`, { method: 'DELETE' });
        toast('Başvuru silindi.', 'ok');
        state.id = null;
        history.pushState(null, '', `/panel/${a.dept}`);
        main.replaceChildren(h('div', { class: 'panel-empty' }, 'İncelemek için bir başvuru seçin.'));
        await reloadList();
        drawHeader();
      }) }, 'Sil'));
    }

    main.replaceChildren(...[
      h('div', { class: 'detail-head' },
        h('img', { class: 'avatar lg', src: a.user.avatar, alt: '', title: 'Profil', style: { cursor: 'pointer' }, onclick: () => profileModal(a.user.id) }),
        h('div', null,
          h('h2', null, a.answers.ic_name || a.user.name),
          h('div', { class: 'meta' }, h('span', null, a.user.name), ...userMeta(a.user)),
          h('div', { class: 'meta' }, h('span', null, `${DEPT_NAME[a.dept]} · #${a.id}`), h('span', null, `Gönderildi ${fmt(a.created_at)}`), a.reviewer && h('span', null, `Değerlendiren: ${a.reviewer}`),
            a.revisions > 0 && h('span', { class: 'rev-count' }, `${a.revisions} kez düzenlendi`),
            d.rejects.count > 0 && h('span', { class: 'ret-count' }, `${d.rejects.count} kez reddedildi${d.rejects.blocked ? ' · başvuru kilitli' : ''}`))),
        tag(a.status)),
      a.status === 'rejected' && a.reason && h('div', { class: 'reason', style: { marginBottom: '16px' } }, h('b', null, 'Ret sebebi (oyuncu da görüyor)'), h('p', null, a.reason)),
      a.status === 'revision' && a.reason && h('div', { class: 'reason revise', style: { marginBottom: '16px' } }, h('b', null, 'Düzenleme notu (oyuncu da görüyor) · oyuncunun düzeltmesi bekleniyor'), h('p', null, a.reason)),
      notes.length > 0 && h('div', { class: 'reason staff-notes', style: { marginBottom: '16px' } },
        h('b', null, 'Yetkili notları (oyuncu görmez)'),
        ...notes.map((e) => h('div', { class: 'nt' }, h('p', null, e.note), h('div', { class: 'by' }, `${e.actor_name} · ${fmt(e.created_at)}`)))),
      ...d.form.sections.map((s) => h('div', { class: 'card qa' },
        h('h3', null, s.title),
        h('dl', null, s.fields.map((f) => h('div', null, h('dt', null, f.label), h('dd', null, a.answers[f.id] ?? '—')))))),
      d.history.length > 0 && h('div', null,
        h('div', { class: 'section-title' }, 'Diğer başvuruları'),
        h('div', { class: 'card rows' }, d.history.map((x) => h('div', { class: 'row' },
          h('div', { class: 'row-main' }, h('b', null, `${x.deptName} · #${x.id}`), h('span', null, fmt(x.created_at)), x.reason && h('span', { style: { display: 'block' } }, `Sebep: ${x.reason}`)),
          tag(x.status))))),
      h('div', { class: 'section-title' }, 'Karakterleri'),
      h('div', { class: 'card rows' }, charRows(d.characters)),
      h('div', { class: 'section-title' }, 'Geçmiş'),
      h('ul', { class: 'card timeline' }, d.events.map((e) => h('li', { class: e.action },
        h('b', null, ACTION_TR[e.action] || e.action), ` · ${e.actor_name}`, h('span', { class: 'when' }, fmt(e.created_at)),
        e.note && h('div', { class: 'nt' }, e.note)))),
      h('div', { class: 'actions' }, actions)].filter(Boolean));
    main.scrollTop = 0;
  }

  // ═════════════════════ DESTEK ═════════════════════
  async function ticketTab(full) {
    state.status ||= 'waiting';
    const { categories } = await DV.session();
    const catLabel = (k) => categories.find((c) => c.key === k)?.label || k;
    const list = h('div', { class: 'scroll side-list' }, h('div', { class: 'spinner' }));
    const segHost = h('div');
    let searchT;
    const search = h('input', { class: 'input panel-search', placeholder: 'Ara: oyuncu, başlık ya da #numara', value: state.q, oninput: () => { clearTimeout(searchT); searchT = setTimeout(() => { state.q = search.value.trim(); loadList(); }, 300); } });
    side.replaceChildren(h('h1', null, 'Destek'), search, segHost, list);
    if (full) main.replaceChildren(h('div', { class: 'panel-empty' }, 'Yanıtlamak için bir talep seçin.'));

    async function loadList() {
      const d = await api(`/staff/tickets?status=${state.status}&q=${encodeURIComponent(state.q)}`);
      if (state.tab !== 'destek') return;
      segHost.replaceChildren(seg(TICKET_STATUS, d.counts, state.status, (k) => { state.status = k; loadList(); }));
      list.replaceChildren(...(d.list.length ? d.list.map((t) => h('button', {
        class: `li${String(t.id) === state.id ? ' on' : ''}`, 'data-id': t.id,
        onclick: () => { history.pushState(null, '', `/panel/destek/${t.id}`); state.id = String(t.id); markOn(list); openTicket(t.id); },
      },
        h('img', { class: 'avatar', src: t.avatar, alt: '', loading: 'lazy' }),
        h('span', { class: 'li-main' }, h('span', { class: 'li-title' }, t.subject), h('span', { class: 'li-sub' }, `${t.name || t.username} · ${catLabel(t.category)}`)),
        h('span', { class: 'li-meta' }, ago(t.updated_at), t.assignee_name && h('span', { class: 'who' }, t.assignee_name))))
        : [h('div', { class: 'empty' }, state.q ? 'Aramaya uyan talep yok.' : 'Bu listede talep yok.')]));
    }

    let lastSig = '';
    async function openTicket(id) {
      clearInterval(poll);
      lastSig = '';
      main.className = 'panel-main chat-mode';
      main.replaceChildren(h('div', { class: 'spinner' }));
      const msgs = h('div', { class: 'msgs' });
      const headHost = h('div');
      const foot = h('div');
      let built = false;

      const draw = async () => {
        let d;
        try { d = await api(`/staff/ticket/${id}`); } catch (e) { main.replaceChildren(h('div', { class: 'panel-empty' }, e.message)); clearInterval(poll); return; }
        if (state.id !== String(id)) return;
        const t = d.ticket;
        if (!built) { main.replaceChildren(h('div', { class: 'panel-chat' }, headHost, msgs, foot)); built = true; }
        headHost.replaceChildren(
          h('div', { class: 'detail-head' },
            h('img', { class: 'avatar lg', src: t.owner.avatar, alt: '', title: 'Profil', style: { cursor: 'pointer' }, onclick: () => profileModal(t.owner.id) }),
            h('div', null,
              h('h2', null, t.subject),
              h('div', { class: 'meta' }, h('span', null, t.owner.name), ...userMeta(t.owner)),
              h('div', { class: 'meta' }, h('span', null, catLabel(t.category)), h('span', null, `#${t.id}`), h('span', null, `Açıldı ${fmt(t.created_at)}`), t.assignee && h('span', null, `Üstlenen: ${t.assignee}`))),
            tag(t.status)),
          h('dl', { class: 'chat-extra sunken', style: { marginBottom: '6px' } },
            h('dt', null, 'Karakterleri'),
            h('dd', null, d.characters.length ? d.characters.map((c) => h('span', { style: { marginRight: '12px' } }, `${c.name}${c.job ? ` (${c.job})` : ''}`)) : h('span', { class: 'faint' }, 'Eşleşme yok')),
            d.otherTickets.length > 0 && h('dt', null, 'Diğer talepleri'),
            d.otherTickets.length > 0 && h('dd', null, d.otherTickets.map((o) => h('a', { href: `/panel/destek/${o.id}`, onclick: (e) => { e.preventDefault(); history.pushState(null, '', `/panel/destek/${o.id}`); state.id = String(o.id); markOn(list); openTicket(o.id); } }, `#${o.id} ${o.subject} (${DV.STATUS[o.status]})`))),
            d.applications.length > 0 && h('dt', null, 'Başvuruları'),
            d.applications.length > 0 && h('dd', null, d.applications.map((x) => h('span', { style: { marginRight: '10px' } }, `${DEPT_NAME[x.dept]} #${x.id} · ${DV.STATUS[x.status]}`)))));

        const sig = `${d.messages.length}|${t.status}|${t.assigneeId}`;
        if (sig === lastSig) return;
        const firstDraw = !lastSig;
        lastSig = sig;
        const atBottom = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 60;
        msgs.replaceChildren(...DV.chat.messages(d.messages, { viewerId: user.id, staffView: true, category: catLabel(t.category) }));
        if (atBottom || firstDraw) msgs.scrollTop = msgs.scrollHeight;

        const mineClaim = t.assigneeId === user.id;
        const doAct = async (action, okMsg) => {
          try { await api(`/staff/ticket/${id}`, { method: 'POST', body: { action } }); toast(okMsg, 'ok'); await draw(); loadList(); } catch (e) { toast(e.message, 'err'); }
        };
        const closed = t.status === 'closed';
        foot.replaceChildren(
          closed ? h('div', { class: 'closed-note', style: { margin: '0 0 12px' } }, 'Bu talep çözüldü olarak kapatıldı. Yeniden açarsan oyuncu tekrar yazabilir.') : '',
          DV.chat.composer({
            modes: closed
              ? [{ key: 'note', label: 'Yetkili notu', placeholder: 'Sadece yetkililerin göreceği not', cls: 'note' }]
              : [{ key: 'reply', label: 'Yanıt', placeholder: `${t.owner.name} adlı oyuncuya yanıt yaz` }, { key: 'note', label: 'Yetkili notu', placeholder: 'Sadece yetkililerin göreceği not', cls: 'note' }],
            onSend: async ({ mode, body, image }) => {
              await api(`/staff/ticket/${id}`, { method: 'POST', body: { action: mode, body, image } });
              await draw();
              loadList();
            },
          }),
          h('div', { class: 'composer-actions' },
            !mineClaim && h('button', { class: 'btn btn-ghost btn-sm', onclick: () => doAct('claim', 'Talebi üstlendin.') }, t.assigneeId ? 'Devral' : 'Üstlen'),
            closed ? h('button', { class: 'btn btn-ghost btn-sm', onclick: () => doAct('reopen', 'Talep yeniden açıldı.') }, 'Yeniden aç')
              : h('button', { class: 'btn btn-light btn-sm', onclick: () => doAct('close', 'Talep çözüldü olarak kapatıldı.') }, 'Çözüldü Olarak Kapat'),
            user.admin && h('button', { class: 'btn btn-red btn-sm', onclick: () => confirmDelete('Talebi sil', `#${t.id} "${t.subject}" ve bütün mesajları kalıcı olarak silinir.`, async () => {
              await api(`/staff/ticket/${id}`, { method: 'DELETE' });
              clearInterval(poll);
              toast('Talep silindi.', 'ok');
              state.id = null;
              history.pushState(null, '', '/panel/destek');
              main.className = 'panel-main';
              main.replaceChildren(h('div', { class: 'panel-empty' }, 'Yanıtlamak için bir talep seçin.'));
              loadList();
              drawHeader();
            }) }, 'Sil')));
      };
      await draw();
      poll = setInterval(() => { if (!document.hidden) { draw(); } }, 6000);
    }

    await loadList();
    if (state.id) openTicket(state.id);
    listPoll = setInterval(() => { if (!document.hidden) loadList(); }, 20000);
  }

  // ═════════════════════ YETKILER (sadece sahipler) ═════════════════════
  async function teamTab() {
    const list = h('div', { class: 'scroll side-list' }, h('div', { class: 'spinner' }));
    // Ustteki dugmeler: o sekmeyi hangi rollerin gorecegi. Adres: /panel/yetkiler/sekme-ems
    const pick = (id) => {
      history.pushState(null, '', `/panel/yetkiler/${id}`);
      state.id = id;
      markOn(side);
      openRole(id);
    };
    const tabBtns = h('div', { class: 'seg' }, ...Object.entries(TAB_LABEL).map(([t, label]) => h('button', {
      class: state.id === `sekme-${t}` ? 'on' : '', 'data-id': `sekme-${t}`, onclick: () => pick(`sekme-${t}`),
    }, label)));
    side.replaceChildren(
      h('h1', null, 'Yetkiler'),
      h('p', { class: 'muted small', style: { padding: '0 8px 8px' } }, 'Sekme yetkileri: bir sekmeye tıkla, onu hangi rollerin göreceğini seç.'),
      tabBtns,
      h('p', { class: 'muted small', style: { padding: '0 8px 12px' } }, 'Bir role tıkla, o roldeki yetkilileri gör. Yeşil: yetkili panelini görür. Kırmızı: göremez.'),
      list);
    main.replaceChildren(h('div', { class: 'panel-empty' }, 'Soldan bir rol ya da üstten bir sekme seç.'));
    let d;
    try { d = await api('/staff/team'); } catch (e) { list.replaceChildren(h('div', { class: 'empty' }, e.message)); return; }
    list.replaceChildren(...d.roles.map((r) => h('button', {
      class: `li${r.id === state.id ? ' on' : ''}`, 'data-id': r.id, onclick: () => pick(r.id),
    },
      h('span', { style: { width: '10px', height: '10px', borderRadius: '50%', flex: 'none', background: r.color || 'var(--faint)' } }),
      h('span', { class: 'li-main' }, h('span', { class: 'li-title' }, r.name)),
      h('span', { class: 'li-meta' }, `${r.count} kişi`))));
    if (state.id) openRole(state.id);
  }

  // Bir sekmeyi (or. EMS) goren roller. Rolu verilen herkes sekmeyi kendiliginden gorur.
  async function openTabRoles(id) {
    const tab = id.slice('sekme-'.length);
    main.replaceChildren(h('div', { class: 'spinner' }));
    let d;
    try { d = await api(`/staff/team-tabs/${tab}`); } catch (e) { main.replaceChildren(h('div', { class: 'panel-empty' }, e.message)); return; }
    if (state.id !== id) return;
    const paint = (btn, on) => {
      btn.className = `btn btn-sm ${on ? 'btn-green' : 'btn-red'}`;
      btn.textContent = on ? 'Görür' : 'Görmez';
    };
    // Rolun altinda acilan kisi listesi: kisiyi bu sekmeden tek tek acip kapatma.
    const fillMembers = async (r, drop) => {
      drop.replaceChildren(h('div', { class: 'spinner' }));
      let m;
      try { m = await api(`/staff/team-tabs/${tab}/role/${r.id}`); } catch (e) { drop.replaceChildren(h('div', { class: 'empty' }, e.message)); return; }
      drop.replaceChildren(...(m.members.length ? m.members.map((p) => {
        const btn = h('button', { disabled: p.owner, title: p.owner ? 'Sahiplerin yetkisi değiştirilemez' : null });
        paint(btn, p.on);
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          try {
            await api(`/staff/team-tabs/${tab}/user/${p.id}`, { method: 'POST', body: { allowed: !p.on } });
            p.on = !p.on;
            paint(btn, p.on);
            toast(`${p.name} ${d.name} sekmesini ${p.on ? 'görebilir' : 'artık göremez'}.`, 'ok');
          } catch (e) { toast(e.message, 'err'); }
          btn.disabled = false;
        });
        return h('div', { class: 'role-drop-row' },
          h('img', { class: 'avatar', src: p.avatar, alt: '', loading: 'lazy' }),
          h('span', { class: 'li-main' }, h('span', { class: 'li-title' }, p.name), h('span', { class: 'li-sub' }, p.owner ? 'Sahip' : `@${p.username}${p.custom ? ' · kişiye özel' : ''}`)),
          btn);
      }) : [h('div', { class: 'empty', style: { padding: '10px' } }, 'Bu rolde kimse yok.')]));
    };
    const toggle = async (r, btn, drop) => {
      btn.disabled = true;
      try {
        await api(`/staff/team-tabs/${tab}`, { method: 'POST', body: { roleId: r.id, allowed: !r.on } });
        r.on = !r.on;
        paint(btn, r.on);
        toast(`${r.name} rolü ${d.name} sekmesini ${r.on ? 'görebilir' : 'artık göremez'}.`, 'ok');
        if (!drop.hidden) fillMembers(r, drop);
      } catch (e) { toast(e.message, 'err'); }
      btn.disabled = false;
    };
    const search = h('input', { class: 'input', placeholder: 'Rol ara…', style: { maxWidth: '260px', minHeight: '36px', padding: '6px 12px', fontSize: '13.5px' } });
    // Roller sunucudaki sirayla kalir; Gorur/Gormez yer degistirmez.
    const rows = d.roles.map((r) => {
      const drop = h('div', { class: 'role-drop' });
      drop.hidden = true;
      const btn = h('button', { style: { minWidth: '112px' } });
      paint(btn, r.on);
      btn.addEventListener('click', (e) => { e.stopPropagation(); toggle(r, btn, drop); });
      const caret = h('span', { class: 'role-caret' }, '▾');
      const row = h('div', { class: 'row clickable', title: 'Tıkla: bu roldeki kişiler' },
        h('span', { style: { width: '10px', height: '10px', borderRadius: '50%', flex: 'none', background: r.color || 'var(--faint)' } }),
        h('div', { class: 'row-main' }, h('b', null, r.name), h('span', null, `${r.count} kişi${r.admin ? ' · Yönetim' : ''}`)),
        caret, btn);
      row.addEventListener('click', () => {
        drop.hidden = !drop.hidden;
        row.classList.toggle('open', !drop.hidden);
        if (!drop.hidden) fillMembers(r, drop);
      });
      const wrap = h('div', null, row, drop);
      wrap.dataset.name = r.name.toLocaleLowerCase('tr');
      return wrap;
    });
    search.addEventListener('input', () => {
      const q = search.value.trim().toLocaleLowerCase('tr');
      rows.forEach((row) => { row.style.display = row.dataset.name.includes(q) ? '' : 'none'; });
    });
    const reset = d.custom ? h('button', { class: 'btn btn-sm btn-ghost' }, 'Varsayılana döndür') : null;
    reset?.addEventListener('click', async () => {
      reset.disabled = true;
      try { await api(`/staff/team-tabs/${tab}`, { method: 'DELETE' }); toast(`${d.name} sekmesi varsayılan rollere döndü.`, 'ok'); openTabRoles(id); } catch (e) { toast(e.message, 'err'); reset.disabled = false; }
    });
    main.replaceChildren(
      h('div', { class: 'page-head team-head', style: { marginBottom: '14px' } },
        h('div', null,
          h('h1', { style: { fontSize: '24px' } }, `${d.name} sekmesi`),
          h('p', null, `${d.name} sekmesini hangi rollerin göreceğini seç. Bu rolü verdiğin herkes sekmeyi kendiliğinden görür. Bir rolün adına tıklarsan içindeki kişiler açılır, istediğini tek tek kapatabilirsin. Değişiklik birkaç saniye içinde geçerli olur.`)),
        h('div', { class: 'team-bulk' }, search, reset)),
      h('div', { class: 'card rows' }, rows));
  }

  async function openRole(roleId) {
    if (roleId.startsWith('sekme-')) return openTabRoles(roleId);
    main.replaceChildren(h('div', { class: 'spinner' }));
    let d;
    try { d = await api(`/staff/team/${roleId}`); } catch (e) { main.replaceChildren(h('div', { class: 'panel-empty' }, e.message)); return; }
    if (state.id !== roleId) return;
    const set = async (m, allowed) => {
      try {
        await api(`/staff/team/access/${m.id}`, { method: 'POST', body: { allowed } });
        toast(allowed === null ? `${m.name} varsayılana döndü.` : `${m.name} yetkili panelini ${allowed ? 'görebilir' : 'göremez'}.`, 'ok');
        openRole(roleId);
      } catch (e) { toast(e.message, 'err'); }
    };
    const setRole = async (allowed, btn) => {
      btn.disabled = true;
      try {
        const r = await api(`/staff/team/role/${roleId}`, { method: 'POST', body: { allowed } });
        toast(`${r.count} kişinin paneli ${allowed === null ? 'varsayılana döndü' : allowed ? 'açıldı' : 'kapatıldı'}.`, 'ok');
        openRole(roleId);
      } catch (e) { toast(e.message, 'err'); btn.disabled = false; }
    };
    const rows = d.members.map((m) => h('div', { class: 'row' },
      h('img', { class: 'avatar', src: m.avatar, alt: '', loading: 'lazy' }),
      h('div', { class: 'row-main' },
        h('b', null, m.name),
        h('span', null, [`@${m.username}`, m.topRole, m.owner ? 'Sahip' : m.override === null ? `Varsayılan (${m.default ? 'Staff ve üstü' : 'Staff altı'})` : 'Elle ayarlandı'].join(' · ')),
        m.override !== null && !m.owner && h('a', { href: '#', class: 'linkish small', style: { display: 'block' }, onclick: (e) => { e.preventDefault(); set(m, null); } }, 'Varsayılana döndür')),
      h('button', {
        class: `btn btn-sm ${m.allowed ? 'btn-green' : 'btn-red'}`, disabled: m.owner, style: { minWidth: '128px' },
        title: m.owner ? 'Sahiplerin yetkisi değiştirilemez' : null,
        onclick: () => set(m, !m.allowed),
      }, m.allowed ? 'Panel açık' : 'Panel kapalı')));
    const editable = d.members.some((m) => !m.owner);
    const roleBtn = (cls, label, allowed) => {
      const b = h('button', { class: `btn btn-sm ${cls}` }, label);
      b.addEventListener('click', () => setRole(allowed, b));
      return b;
    };
    main.replaceChildren(
      h('div', { class: 'page-head team-head', style: { marginBottom: '14px' } },
        h('div', null,
          h('h1', { style: { fontSize: '24px' } }, d.role.name),
          h('p', null, `${d.members.length} kişi. Butona tıklayınca izin değişir; değişiklik o kişide birkaç saniye içinde geçerli olur.`)),
        editable && h('div', { class: 'team-bulk' },
          roleBtn('btn-green', 'Rolü aç', true), roleBtn('btn-red', 'Rolü kapat', false), roleBtn('btn-ghost', 'Varsayılana döndür', null))),
      h('div', { class: 'card rows' }, rows.length ? rows : h('div', { class: 'empty' }, 'Bu rolde kimse yok.')));
  }

  // ═════════════════════ KURALLAR (guncelleme editorleri) ═════════════════════
  async function rulesTab() {
    const list = h('div', { class: 'scroll side-list' }, h('div', { class: 'spinner' }));
    const newName = h('input', { class: 'input panel-search', placeholder: 'Yeni kategori adı', maxlength: 60 });
    const addBtn = h('button', { class: 'btn btn-primary btn-sm', style: { margin: '0 4px 12px' } }, icon('plus'), 'Kategori ekle');
    side.replaceChildren(h('h1', null, 'Kurallar'), newName, addBtn, list);
    main.replaceChildren(h('div', { class: 'panel-empty' }, 'Soldan bir kategori seç ya da yeni kategori ekle.'));

    let cats = [];
    async function loadList() {
      cats = (await api('/rules')).categories;
      list.replaceChildren(...(cats.length ? cats.map((c) => h('button', {
        class: `li${String(c.id) === state.id ? ' on' : ''}`, 'data-id': c.id,
        onclick: () => { history.pushState(null, '', `/panel/kurallar/${c.id}`); state.id = String(c.id); markOn(list); openCat(c.id); },
      }, h('span', { class: 'li-main' }, h('span', { class: 'li-title' }, c.name)), h('span', { class: 'li-meta' }, `${c.sections.length} bölüm`)))
        : [h('div', { class: 'empty' }, 'Henüz kategori yok.')]));
    }
    const add = async () => {
      try {
        const r = await api('/staff/rules', { method: 'POST', body: { name: newName.value } });
        newName.value = '';
        state.id = String(r.id);
        history.pushState(null, '', `/panel/kurallar/${r.id}`);
        await loadList();
        openCat(r.id);
      } catch (e) { toast(e.message, 'err'); }
    };
    addBtn.addEventListener('click', add);
    newName.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });

    function openCat(id) {
      const c = cats.find((x) => x.id === Number(id));
      if (!c) { main.replaceChildren(h('div', { class: 'panel-empty' }, 'Kategori bulunamadı.')); return; }
      const name = h('input', { class: 'input', value: c.name, maxlength: 60, style: { fontSize: '20px', fontWeight: 800 } });
      const secsHost = h('div');
      const secs = c.sections.map((s) => ({ ...s }));

      // Inputlardaki son hali secs dizisine yaz (siralama/silmeden once).
      const sync = () => secsHost.querySelectorAll('.rule-sec').forEach((el, i) => {
        secs[i].title = el.querySelector('input').value;
        secs[i].body = el.querySelector('textarea').value;
      });
      const draw = () => {
        secsHost.replaceChildren(...secs.map((s, i) => h('div', { class: 'card rule-sec' },
          h('div', { class: 'head' },
            h('input', { class: 'input', value: s.title, placeholder: 'Başlık (beyaz görünür)', maxlength: 160 }),
            h('button', { class: 'btn btn-ghost btn-icon btn-sm', title: 'Yukarı', disabled: i === 0, onclick: () => { sync(); [secs[i - 1], secs[i]] = [secs[i], secs[i - 1]]; draw(); } }, '↑'),
            h('button', { class: 'btn btn-ghost btn-icon btn-sm', title: 'Aşağı', disabled: i === secs.length - 1, onclick: () => { sync(); [secs[i + 1], secs[i]] = [secs[i], secs[i + 1]]; draw(); } }, '↓'),
            h('button', { class: 'btn btn-red btn-sm', onclick: () => { sync(); secs.splice(i, 1); draw(); } }, 'Sil')),
          h('textarea', { class: 'input', placeholder: 'Metin (başlığın altında gri görünür)', maxlength: 8000 }, s.body))));
        if (!secs.length) secsHost.append(h('div', { class: 'card empty' }, 'Bu kategoride bölüm yok. Aşağıdan ekle.'));
      };
      draw();

      const save = h('button', { class: 'btn btn-primary' }, 'Kaydet');
      save.addEventListener('click', async () => {
        sync();
        save.disabled = true;
        try {
          await api(`/staff/rules/${c.id}`, { method: 'PUT', body: { name: name.value, sections: secs } });
          toast('Kurallar kaydedildi.', 'ok');
          await loadList();
          openCat(c.id);
        } catch (e) { toast(e.message, 'err'); save.disabled = false; }
      });
      const move = async (dir) => { await api(`/staff/rules/${c.id}/move`, { method: 'POST', body: { dir } }); await loadList(); };
      const del = () => {
        const btn = h('button', { class: 'btn btn-red' }, 'Sil');
        const close = modal(h('div', null, h('h2', null, `"${c.name}" silinsin mi?`), h('p', { class: 'sub' }, 'Kategori ve içindeki bütün bölümler silinir. Bu geri alınamaz.'), h('div', { class: 'modal-actions', style: { justifyContent: 'flex-end' } }, btn)));
        btn.addEventListener('click', async () => {
          await api(`/staff/rules/${c.id}`, { method: 'DELETE' });
          close();
          toast('Kategori silindi.', 'ok');
          state.id = null;
          history.pushState(null, '', '/panel/kurallar');
          await loadList();
          main.replaceChildren(h('div', { class: 'panel-empty' }, 'Soldan bir kategori seç ya da yeni kategori ekle.'));
        });
      };

      main.replaceChildren(h('div', { class: 'rule-edit' },
        h('div', { class: 'field' }, h('span', null, 'Kategori adı (sitede üstte sekme olarak görünür)'), name),
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '18px' } },
          h('button', { class: 'btn btn-ghost btn-sm', onclick: () => move('left') }, '← Sola al'),
          h('button', { class: 'btn btn-ghost btn-sm', onclick: () => move('right') }, 'Sağa al →'),
          h('a', { class: 'btn btn-ghost btn-sm', href: `/kurallar#${c.id}`, target: '_blank' }, 'Sayfada gör'),
          h('button', { class: 'btn btn-red btn-sm', style: { marginLeft: 'auto' }, onclick: del }, 'Kategoriyi sil')),
        secsHost,
        h('div', { class: 'actions' },
          h('button', { class: 'btn btn-ghost', onclick: () => { sync(); secs.push({ title: '', body: '' }); draw(); secsHost.lastChild.querySelector('input').focus(); } }, icon('plus'), 'Bölüm ekle'),
          h('span', { style: { marginLeft: 'auto' } }), save)));
    }

    await loadList();
    if (state.id) openCat(state.id);
  }

  // ═════════════════════ ISLEM KAYDI (sadece sahipler) ═════════════════════
  const AUDIT_TR = {
    'app.interview': 'mülakata aldı', 'app.approve': 'onayladı', 'app.reject': 'reddetti', 'app.reopen': 'yeniden değerlendirmeye aldı', 'app.revise': 'düzenlemeye gönderdi', 'app.note': 'not ekledi', 'app.chance': 'tekrar şans verdi',
    'ticket.claim': 'talebi üstlendi', 'ticket.close': 'talebi kapattı', 'ticket.reopen': 'talebi yeniden açtı',
    'app.delete': 'başvuruyu sildi', 'ticket.delete': 'talebi sildi',
    'app.role': 'onayladı, Discord rolü verildi', 'app.rolefail': 'onayladı ama Discord rolü VERİLEMEDİ',
    'access.allow': 'panel iznini açtı', 'access.deny': 'panel iznini kapattı', 'access.reset': 'panel iznini varsayılana döndürdü',
    'updates.publish': 'güncelleme yayınladı', 'updates.delete': 'güncelleme sildi',
    'rules.create': 'kural kategorisi ekledi', 'rules.save': 'kuralları kaydetti', 'rules.delete': 'kural kategorisini sildi',
    'player.watch': 'oyuncunun ekranını izledi', 'player.watchall': 'İzle sayfasını açtı',
  };
  const AUDIT_TYPES = [['', 'Hepsi'], ['application', 'Başvurular'], ['ticket', 'Destek'], ['user', 'Yetkiler'], ['update', 'Güncellemeler'], ['rules', 'Kurallar'], ['player', 'İzlemeler']];

  async function auditTab() {
    let type = '';
    let q = '';
    let lastId = 0;
    const rows = h('div', { class: 'card rows' }, h('div', { class: 'spinner' }));
    const more = h('button', { class: 'btn btn-ghost', hidden: true, style: { margin: '14px auto 0', display: 'flex' } }, 'Daha eski kayıtlar');
    const segHost = h('div');
    let t;
    const search = h('input', { class: 'input', placeholder: 'Ara: yetkili, oyuncu ya da not', style: { maxWidth: '340px' }, oninput: () => { clearTimeout(t); t = setTimeout(() => { q = search.value.trim(); load(true); }, 300); } });
    const drawSeg = () => segHost.replaceChildren(h('div', { class: 'seg', style: { margin: 0, maxWidth: '640px' } }, AUDIT_TYPES.map(([k, label]) =>
      h('button', { class: k === type ? 'on' : null, onclick: () => { type = k; drawSeg(); load(true); } }, label))));
    drawSeg();

    const link = (r) => {
      // target_name "LSPD · Mike Zavala" gibi: bastaki birim adindan sekme bulunur.
      const dept = Object.keys(DEPT_NAME).find((k) => r.target_name?.startsWith(`${DEPT_NAME[k]} · `));
      if (r.target_type === 'application' && r.target_id && dept && user.review.includes(dept)) return () => go(dept, r.target_id);
      if (r.target_type === 'ticket' && r.target_id && user.support) return () => go('destek', r.target_id);
      return null;
    };

    async function load(reset) {
      if (reset) { lastId = 0; rows.replaceChildren(h('div', { class: 'spinner' })); }
      const d = await api(`/staff/audit?type=${type}&q=${encodeURIComponent(q)}${lastId ? `&before=${lastId}` : ''}`);
      if (reset) rows.replaceChildren();
      if (!d.list.length && reset) rows.append(h('div', { class: 'empty' }, 'Kayıt yok.'));
      for (const r of d.list) {
        const open = link(r);
        const row = h('div', { class: 'row' },
          h('div', { class: 'row-main', style: { cursor: open ? 'pointer' : null }, onclick: open },
            h('b', null, `${r.actor_name} ${AUDIT_TR[r.action] || r.action}`),
            h('span', null, [r.target_name, fmt(r.created_at)].filter(Boolean).join(' · ')),
            r.detail && h('span', { style: { display: 'block', whiteSpace: 'pre-wrap', color: 'var(--text-2)', marginTop: '3px' } }, r.detail)),
          h('button', { class: 'btn btn-red btn-sm', onclick: () => confirmDelete('Kaydı sil', 'Bu işlem kaydı kalıcı olarak silinir.', async () => {
            await api(`/staff/audit/${r.id}`, { method: 'DELETE' });
            row.remove();
            toast('Kayıt silindi.', 'ok');
          }) }, 'Sil'));
        rows.append(row);
      }
      lastId = d.list.length ? d.list[d.list.length - 1].id : lastId;
      more.hidden = !d.more;
    }
    more.addEventListener('click', () => load(false));

    main.replaceChildren(h('div', { style: { maxWidth: '900px', margin: '0 auto' } },
      h('div', { class: 'page-head', style: { marginBottom: '14px' } },
        h('h1', { style: { fontSize: '24px' } }, 'İşlem Kaydı'),
        h('p', null, 'Yetkililerin yaptığı işlemler: başvuru kararları, talep kapatma/üstlenme, panel izinleri, güncellemeler ve kurallar. Sadece sahipler görür.')),
      h('div', { style: { display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '14px' } }, search, segHost),
      rows, more));
    load(true);
  }

  // ═════════════════════ OYUNCULAR ═════════════════════
  // Canli harita: DeniaV-pausemenu haritasinin web hali. Oyundaki 3B kamera goruntusu sitede cizilemedigi icin
  // arkada GTA uydu karolari (qs-police-creator'in kullandigi Quasar karolari) var; ustunde pause menunun
  // ikonlari, posta kodlari (postalar.json) ve koyu DeniaV paneli. Koordinat donusumu izzy/Quasar ile ayni.
  // Konumlar DeniaV-weblink'ten ~3 sn'de bir gelir; isaretin ustunde karakter adi yazar.
  const loadLeaflet = () => window.L ? Promise.resolve() : new Promise((ok, fail) => {
    document.head.append(h('link', { rel: 'stylesheet', href: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css' }));
    document.head.append(h('script', { src: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js', onload: ok, onerror: fail }));
  });

  // GTA haritasi (uydu karolari + izzy/Quasar koordinat donusumu). Oyun koordinati -> harita: [y, x].
  function gtaMap(el, opts = {}) {
    const map = L.map(el, {
      crs: L.extend({}, L.CRS.Simple, {
        projection: L.Projection.LonLat,
        scale: (z) => 2 ** z,
        zoom: (s) => Math.log(s) / Math.LN2,
        transformation: new L.Transformation(0.02072, 117.3, -0.0205, 172.8),
        infinite: true,
      }),
      // Acilista ve en uzakta butun ada gorunur; uydu karolari 0-6 arasi var, 7 buyutulmus 6.
      minZoom: 1, maxZoom: 7, center: [1500, -200], zoom: 2,
      zoomControl: false, attributionControl: false,
      ...opts,
    });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    // Karonun disi okyanus rengiyle (#003b6d, CSS) dolu, kenar gorunmez; surukleme ve karo istegi karonun sinirinda durur.
    const world = L.latLngBounds(map.unproject([0, 256], 0), map.unproject([256, 0], 0));
    L.tileLayer('https://assets.quasar-store.com/mapStyles/styleSatelite/{z}/{x}/{y}.png', { maxNativeZoom: 6, noWrap: true, bounds: world }).addTo(map);
    map.setMaxBounds(world);
    map.options.maxBoundsViscosity = 1;
    return map;
  }

  async function liveMap(el, info) {
    try { await loadLeaflet(); } catch { info.textContent = 'Harita yüklenemedi.'; return; }
    if (!el.isConnected) return;
    const map = gtaMap(el);
    // Oyun koordinati -> harita: [y, x].
    const at = (p) => [p.y, p.x];
    const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

    // ── posta kodlari: oyundaki gibi, yakinlasinca gorunur ──
    const postaKat = L.layerGroup();
    let postalar = [];
    let postaOn = true;
    fetch('/img/harita/postalar.json').then((r) => r.json()).then((d) => { postalar = d; drawPostal(); }).catch(() => {});
    function drawPostal() {
      postaKat.clearLayers();
      if (!postaOn || map.getZoom() < 4) { postaKat.remove(); return; }
      const b = map.getBounds().pad(0.1);
      for (const p of postalar) {
        if (!b.contains([p.y, p.x])) continue;
        L.marker([p.y, p.x], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'posta-ik', html: `<span>${esc(p.code)}</span>`, iconSize: [0, 0] }) }).addTo(postaKat);
      }
      postaKat.addTo(map);
    }
    map.on('moveend zoomend', drawPostal);

    // ── sol panel: baslik, arama, oyuncu listesi (pause menudeki gibi) ──
    const count = h('span');
    const duty = h('div', { class: 'hm-gorev' });
    const q = h('input', { class: 'hm-ara', placeholder: 'Oyuncu ara…' });
    // Meslek gruplari: renk + filtre. qb-core job adi ya da turu (leo/ems/mechanic) ile.
    const CATS = [['hepsi', 'Hepsi'], ['lspd', 'LSPD'], ['bcso', 'BCSO'], ['ems', 'EMS'], ['mekanik', 'Mekanik'], ['sivil', 'Sivil']];
    const cat = (p) => {
      const j = String(p.jobName || p.job || '').toLowerCase();
      if (j === 'bcso' || j.includes('sheriff')) return 'bcso';
      if (j === 'lspd' || j === 'police' || p.jobType === 'leo') return 'lspd';
      if (j === 'ambulance' || j === 'ems' || p.jobType === 'ems') return 'ems';
      if (p.jobType === 'mechanic' || j.includes('mechanic') || j.includes('mekanik')) return 'mekanik';
      return 'sivil';
    };
    let filter = 'hepsi';
    const chips = h('div', { class: 'hm-filtre' });
    const shownCat = (p) => filter === 'hepsi' || cat(p) === filter;
    const listEl = h('div', { class: 'hm-liste' });
    const postaBtn = h('button', { class: 'hm-dugme on' }, 'Posta kodları');
    postaBtn.addEventListener('click', () => { postaOn = !postaOn; postaBtn.classList.toggle('on', postaOn); drawPostal(); });
    const panel = h('div', { class: 'hm-panel' },
      h('div', { class: 'hm-bas' }, h('strong', null, 'Harita'), count),
      duty, chips, q, listEl, h('div', { class: 'hm-alt' }, postaBtn));
    L.DomEvent.disableClickPropagation(panel);
    L.DomEvent.disableScrollPropagation(panel);
    el.append(panel);

    const markers = new Map();
    let last = [];
    const icon = (p) => L.divIcon({
      className: 'hm-pin',
      html: `<span class="hm-halka c-${cat(p)}${p.duty || cat(p) === 'sivil' ? '' : ' izinli'}"><img src="/img/harita/${p.car ? 'p_car' : 'p_person'}.png" alt=""></span>`,
      iconSize: [0, 0],
    });
    const popup = (p) => `<strong>${esc(p.char)}</strong>${p.discord ? `<span>Discord: ${esc(p.discord.name)}</span>` : ''}${p.job ? `<span>Meslek: ${esc(p.job)}${cat(p) !== 'sivil' ? (p.duty ? ' · görevde' : ' · görev dışı') : ''}</span>` : ''}<span>${p.cid ? `CID ${esc(p.cid)} · ` : ''}ID ${p.id}${p.car ? ' · araçta' : ''}</span>${p.cid ? `<span class="hm-linkler"><a href="/panel/oyuncular/${esc(p.cid)}" data-cid="${esc(p.cid)}" class="hm-detay">Detay →</a><a href="/panel/oyuncular/izle/${esc(p.cid)}" data-cid="izle/${esc(p.cid)}" class="hm-detay">İzle →</a></span>` : ''}`;
    el.addEventListener('click', (e) => {
      const a = e.target.closest('[data-cid]');
      if (a) { e.preventDefault(); go('oyuncular', a.dataset.cid); }
    });
    const focus = (p) => { map.flyTo(at(p), Math.max(map.getZoom(), 5), { duration: 0.6 }); markers.get(p.id)?.openPopup(); };
    const drawList = () => {
      const s = q.value.trim().toLocaleLowerCase('tr');
      const shown = last.filter(shownCat).filter((p) => !s || [p.char, p.discord?.name, p.job, p.cid, String(p.id)].some((v) => v && String(v).toLocaleLowerCase('tr').includes(s)));
      listEl.replaceChildren(...(shown.length ? shown.map((p) => h('div', { class: 'hm-satir' },
        h('button', { class: 'hm-oyuncu', onclick: () => focus(p) },
          h('span', { class: `hm-halka c-${cat(p)}` }, h('img', { src: `/img/harita/${p.car ? 'p_car' : 'p_person'}.png`, alt: '' })),
          h('span', null, h('b', null, p.char), h('small', null, [p.discord?.name, p.job].filter(Boolean).join(' · ') || `ID ${p.id}`))),
        // Karakter secmemis oyuncunun cid'i yok; izlenecek karakter de yok.
        p.cid && h('button', { class: 'hm-izle', title: 'Ekranını izle', onclick: () => go('oyuncular', `izle/${p.cid}`) }, DV.icon('eye'))))
        : [h('div', { class: 'hm-bos' }, last.length ? 'Aramaya uyan oyuncu yok.' : 'Oyunda kimse yok.')]));
    };
    q.addEventListener('input', drawList);

    const tick = async () => {
      if (!el.isConnected) { clearInterval(listPoll); return; }
      let d;
      try { d = await api('/staff/players/positions'); } catch (e) { info.textContent = e.message; return; }
      last = d.players.slice().sort((a, b) => String(a.char).localeCompare(String(b.char), 'tr'));
      const seen = new Set();
      for (const p of d.players) {
        if (!shownCat(p)) continue;
        seen.add(p.id);
        let m = markers.get(p.id);
        if (!m) {
          m = L.marker(at(p), { icon: icon(p), riseOnHover: true }).bindPopup('', { className: 'hm-popup', closeButton: false, offset: [0, -12] }).addTo(map);
          markers.set(p.id, m);
        } else {
          m.setLatLng(at(p));
          m.setIcon(icon(p));
        }
        m.setPopupContent(popup(p));
      }
      for (const [id, m] of markers) if (!seen.has(id)) { m.remove(); markers.delete(id); }
      count.textContent = `${d.players.length} oyuncu`;
      const onDuty = (c) => d.players.filter((p) => cat(p) === c && p.duty).length;
      duty.textContent = `Görevde: ${onDuty('lspd')} LSPD · ${onDuty('bcso')} BCSO · ${onDuty('ems')} EMS`;
      chips.replaceChildren(...CATS.map(([k, label]) => {
        const n = k === 'hepsi' ? d.players.length : d.players.filter((p) => cat(p) === k).length;
        return h('button', { class: `hm-chip c-${k}${filter === k ? ' on' : ''}`, onclick: () => { filter = k; tick(); } }, label, h('small', null, n));
      }));
      drawList();
      info.textContent = d.stale
        ? 'Oyun sunucusundan konum gelmiyor (sunucu kapalı ya da DeniaV-weblink yeniden başlatılmadı).'
        : `Canlı · ${new Date(d.at).toLocaleTimeString('tr-TR')} itibarıyla`;
    };
    await tick();
    clearInterval(listPoll);
    listPoll = setInterval(() => { if (!document.hidden) tick(); }, 3000);
  }

  // Oyuncu detayi: kimlik, para, meslek, envanter, araclar, evler, konum, ayni hesabin diger karakterleri.
  async function playerDetail(cid) {
    const money = (n) => `$${Math.round(n).toLocaleString('tr-TR')}`;
    main.replaceChildren(h('div', { class: 'spinner' }));
    let d;
    try { d = await api(`/staff/players/char/${encodeURIComponent(cid)}`); } catch (e) {
      main.replaceChildren(h('div', { class: 'panel-empty' }, e.message, h('div', { style: { marginTop: '14px' } }, h('button', { class: 'btn btn-ghost', onclick: () => go('oyuncular', null) }, '← Oyuncular'))));
      return;
    }
    if (state.tab !== 'oyuncular' || state.id !== cid) return;
    const STATE_CLS = { Garajda: 'approved', Dışarıda: 'interview', Çekilmiş: 'rejected' };
    const LIC = { driver: 'Ehliyet', weapon: 'Silah ruhsatı', business: 'İşletme', hunting: 'Avcılık', fishing: 'Balıkçılık', pilot: 'Pilot' };
    const fact = (k, v) => v != null && v !== '' && h('div', { class: 'pd-fact' }, h('span', null, k), h('b', null, v));
    const section = (title, n, ...kids) => h('div', { class: 'card pd-sec' }, h('div', { class: 'pd-sec-head' }, h('h3', null, title), n != null && h('span', null, n)), ...kids);
    const empty = (t) => h('div', { class: 'empty', style: { padding: '14px' } }, t);
    const st = d.status || {};

    const mapEl = h('div', { class: 'pd-map' });
    main.replaceChildren(h('div', { style: { maxWidth: '1100px', margin: '0 auto' } },
      h('button', { class: 'btn btn-ghost btn-sm', style: { marginBottom: '14px' }, onclick: () => go('oyuncular', null) }, '← Oyuncular'),
      h('div', { class: 'card pd-head' },
        h('div', { class: 'pd-id' },
          d.discord?.avatar ? h('img', { class: 'avatar lg', src: d.discord.avatar, alt: '' }) : h('span', { class: 'avatar lg avatar-empty' }),
          h('div', null,
            h('h1', null, d.name, d.online && h('span', { class: 'online-dot', title: 'Şu an oyunda' }),
              h('button', { class: 'btn btn-ghost btn-sm', disabled: !d.online, title: d.online ? 'Ekranını izle' : 'Şu an oyunda değil', onclick: () => go('oyuncular', `izle/${d.citizenid}`) }, icon('eye'), d.online ? 'İzle' : 'İzle · oyunda değil')),
            h('div', { class: 'meta' },
              h('span', null, `CID ${d.citizenid}`),
              d.discord ? h('a', { href: '#', class: 'linkish', onclick: (e) => { e.preventDefault(); profileModal(d.discord.id); } }, `Discord: ${d.discord.name || d.discord.id}`) : h('span', { class: 'muted' }, 'Discord eşleşmedi'),
              h('span', null, d.online ? 'Şu an oyunda' : `Son görülme ${ago(d.lastSeen)}`)))),
        h('div', { class: 'pd-money' },
          h('div', null, h('span', null, 'Nakit'), h('b', null, money(d.cash))),
          h('div', null, h('span', null, 'Banka'), h('b', null, money(d.bank))),
          d.crypto > 0 && h('div', null, h('span', null, 'Kripto'), h('b', null, d.crypto.toLocaleString('tr-TR'))))),
      h('div', { class: 'pd-grid' },
        section('Karakter', null, h('div', { class: 'pd-facts' },
          fact('Meslek', [d.job, d.grade].filter(Boolean).join(' · ') + (d.onduty ? ' (görevde)' : '')),
          fact('Çete', d.gang && [d.gang, d.gangGrade].filter(Boolean).join(' · ')),
          fact('Telefon', d.phone),
          fact('Doğum tarihi', d.birthdate),
          fact('Cinsiyet', d.gender),
          fact('Uyruk', d.nationality),
          fact('Banka hesabı', d.account),
          fact('Rozet no', d.callsign),
          fact('Lisanslar', d.licences.length ? d.licences.map((l) => LIC[l] || l).join(', ') : 'Yok'),
          fact('Durum', [st.dead && 'Yaralı / baygın', st.jail > 0 && `Hapiste (${st.jail} ay)`, st.cuffed && 'Kelepçeli'].filter(Boolean).join(', ') || 'Normal'))),
        section('Konum', d.position ? (d.position.live ? 'canlı' : 'son kayıt') : null, d.position ? mapEl : empty('Konum kaydı yok.'))),
      section('Envanter', `${d.inventory.length} eşya`, d.inventory.length
        ? h('div', { class: 'pd-inv' }, d.inventory.map((it) => h('div', { class: 'pd-item', title: `${it.label} (${it.name})${it.note ? ` · ${it.note}` : ''}` },
          h('img', { src: it.src || `/esya/${encodeURIComponent(it.image)}`, alt: '', loading: 'lazy', onerror: (e) => { e.target.replaceWith(h('span', { class: 'pd-noimg' }, it.label.charAt(0).toLocaleUpperCase('tr'))); } }),
          it.count > 1 && h('span', { class: 'pd-count' }, it.count.toLocaleString('tr-TR')),
          h('small', null, it.label))))
        : empty('Üzerinde eşya yok.')),
      section('Araçlar', `${d.vehicles.length} araç`, d.vehicles.length
        ? h('div', { class: 'rows' }, d.vehicles.map((v) => h('div', { class: 'row' },
          h('div', { class: 'row-main' }, h('b', null, v.label), h('span', null, [v.plate, v.garage, `Benzin %${v.fuel}`, `Motor %${v.engine}`, `Kaporta %${v.body}`, v.depot > 0 && `Çekici ücreti ${money(v.depot)}`].filter(Boolean).join(' · '))),
          h('span', { class: `tag ${STATE_CLS[v.state] || 'plain'}` }, v.state))))
        : empty('Aracı yok.')),
      h('div', { class: 'pd-grid' },
        section('Admin kaydı', null,
          h('div', { class: 'pd-facts', style: { marginBottom: d.admin.bans.length ? '12px' : 0 } },
            fact('Uyarı', `${d.admin.warns}`),
            fact('Ban', d.admin.bans.some((b) => b.active) ? 'Şu an banlı' : d.admin.bans.length ? `${d.admin.bans.length} eski ban` : 'Yok')),
          d.admin.bans.length > 0 && h('div', { class: 'rows' }, d.admin.bans.map((b) => h('div', { class: 'row' },
            h('div', { class: 'row-main' }, h('b', null, b.reason || 'Sebep yazılmamış'),
              h('span', null, [b.at && fmt(b.at), b.permanent ? 'Süresiz' : b.until && `${fmt(b.until)} tarihine kadar`, b.charName && `Karakter: ${b.charName}`].filter(Boolean).join(' · '))),
            h('span', { class: `tag ${b.active ? 'rejected' : 'closed'}` }, b.active ? 'Aktif' : 'Bitti'))))),
        section('Polis kaydı', null,
          h('div', { class: 'pd-facts' },
            fact('Durum', [d.police.wanted && 'Aranıyor', d.police.dangerous && 'Tehlikeli'].filter(Boolean).join(', ') || 'Temiz'),
            fact('Rozet', d.police.badges.length ? d.police.badges.map((b) => `${b.job} #${b.badge}`).join(', ') : null),
            fact('Ceza', `${d.police.penalties.length} kayıt`),
            fact('Not', `${d.police.notes.length} kayıt`)),
          (d.police.penalties.length > 0 || d.police.notes.length > 0) && h('div', { class: 'rows', style: { marginTop: '12px' } },
            ...d.police.penalties.map((p) => h('div', { class: 'row' }, h('div', { class: 'row-main' },
              h('b', null, `${p.job} cezası: ${money(p.fine)}${p.months ? ` + ${p.months} ay` : ''}${p.paid ? ' (ödendi)' : ''}`),
              h('span', null, [p.charges.join(', '), p.by, p.at].filter(Boolean).join(' · '))))),
            ...d.police.notes.map((x) => h('div', { class: 'row' }, h('div', { class: 'row-main' },
              h('b', null, `${x.job} notu: ${x.title || ''}`), h('span', null, [x.content, x.by, x.at && fmt(x.at)].filter(Boolean).join(' · ')))))))),
      section('Banka hareketleri', d.bankLog.length ? `son ${d.bankLog.length}` : null, d.bankLog.length
        ? h('div', { class: 'rows' }, d.bankLog.map((b) => h('div', { class: 'row' },
          h('div', { class: 'row-main' }, h('b', null, b.type), h('span', null, [b.at && fmt(b.at), b.account, b.target && `→ ${b.target}`, b.note].filter(Boolean).join(' · '))),
          h('b', { class: `eco-num ${b.out ? 'neg' : 'pos'}` }, `${b.out ? '−' : '+'}${money(b.amount)}`))))
        : empty('Banka hareketi yok.')),
      h('div', { class: 'pd-grid' },
        section('Evler', d.houses.length ? `${d.houses.length}` : null, d.houses.length
          ? h('div', { class: 'rows' }, d.houses.map((x) => h('div', { class: 'row' }, h('div', { class: 'row-main' }, h('b', null, `${x.type} · ${x.label}`), h('span', null, x.detail)))))
          : empty('Evi ya da motel odası yok.')),
        section('Diğer karakterleri', d.others.length ? `${d.others.length}` : null, d.others.length
          ? h('div', { class: 'rows' }, d.others.map((o) => h('div', { class: 'row clickable', onclick: () => go('oyuncular', o.citizenid) },
            h('div', { class: 'row-main' }, h('b', null, o.name || o.citizenid), h('span', null, `CID ${o.citizenid} · son ${ago(o.lastSeen)}`)))))
          : empty('Aynı hesapta başka karakter yok.')))));
    main.scrollTop = 0;

    if (d.position) {
      try { await loadLeaflet(); } catch { return; }
      if (!mapEl.isConnected) return;
      const map = gtaMap(mapEl, { center: [d.position.y, d.position.x], zoom: 5, scrollWheelZoom: false });
      L.marker([d.position.y, d.position.x], { interactive: false, icon: L.divIcon({ className: 'hm-pin', html: `<img src="/img/harita/p_person.png" alt="">`, iconSize: [0, 0] }) }).addTo(map);
    }
  }

  // Ekonomi: toplam para, 24 saatlik degisim, anormal artis uyarisi, en zengin 10, mesleklere gore.
  async function economy(el) {
    const money = (n) => `$${Math.round(n).toLocaleString('tr-TR')}`;
    let d;
    try { d = await api('/staff/economy'); } catch (e) { el.replaceChildren(h('div', { class: 'empty' }, e.message)); return; }
    const tile = (k, v, sub) => h('div', { class: 'eco-tile' }, h('span', null, k), h('b', null, v), sub && h('small', null, sub));
    const max = Math.max(1, ...d.byJob.map((j) => j.total));
    el.replaceChildren(
      h('div', { class: 'eco-tiles' },
        tile('Toplam para', money(d.total), `${d.count} karakter`),
        tile('Nakit', money(d.cash)),
        tile('Banka', money(d.bank)),
        tile('Karakter başı', money(d.average)),
        tile('24 saatte', d.change24 == null ? '—' : `${d.change24 >= 0 ? '+' : '−'}${money(Math.abs(d.change24))}`, d.change24 == null ? 'Karşılaştırma için 1 gün veri birikmeli' : null)),
      d.alerts.length > 0 && h('div', { class: 'reason staff-notes', style: { marginTop: '12px' } },
        h('b', null, `Anormal artış (24 saatte ${money(d.alertLimit)} ve üstü)`),
        ...d.alerts.map((a) => h('div', { class: 'nt clickable', onclick: () => go('oyuncular', a.citizenid) },
          h('p', null, `${a.name} (${a.citizenid}): ${money(a.before)} → ${money(a.now)}  (+${money(a.diff)})`)))),
      h('div', { class: 'pd-grid', style: { marginTop: '12px' } },
        h('div', { class: 'card pd-sec' }, h('div', { class: 'pd-sec-head' }, h('h3', null, 'En zengin 10')),
          h('div', { class: 'rows' }, d.top.map((c, i) => h('div', { class: 'row clickable', onclick: () => go('oyuncular', c.citizenid) },
            h('span', { class: 'eco-rank' }, i + 1),
            h('div', { class: 'row-main' }, h('b', null, c.name), h('span', null, [c.job, `nakit ${money(c.cash)}`, `banka ${money(c.bank)}`].filter(Boolean).join(' · '))),
            h('b', { class: 'eco-num' }, money(c.total)))))),
        h('div', { class: 'card pd-sec' }, h('div', { class: 'pd-sec-head' }, h('h3', null, 'Mesleklere göre')),
          h('div', null, d.byJob.map((j) => h('div', { class: 'eco-bar' },
            h('div', { class: 'eco-bar-top' }, h('span', null, `${j.job} · ${j.count} kişi`), h('b', null, money(j.total))),
            h('div', { class: 'eco-bar-track' }, h('div', { style: { width: `${(j.total / max) * 100}%` } }))))))));
  }

  // Izle: oyuncunun oyun ekrani. DeniaV-weblink screenshot-basic ile kare alip siteye yollar; burada
  // kareler sirayla istenir (yeni kare gelene kadar sunucu bekletir), saniyede birkac kare akar. Ses yok.
  const watchUrl = (cid, rest = '') => `/api/staff/watch/${encodeURIComponent(cid)}${rest}`;
  const stopWatch = (cid) => fetch(watchUrl(cid, '/stop'), { method: 'POST', credentials: 'same-origin' }).catch(() => {});
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Kare: seq numarali kare (ya da sonraki ilki), 0 = en son kare. { status: 200, seq, at, url } ya da
  // { status, error }. 204 = 5 sn'de kare gelmedi. full: buyuk ekran (oyuncudan 15 kare/sn istenir).
  async function nextFrame(cid, seq, full = false) {
    const r = await fetch(watchUrl(cid, `/frame?seq=${seq}${full ? '&full=1' : ''}`), { credentials: 'same-origin', cache: 'no-store' });
    if (r.status !== 200) return { status: r.status, error: r.status === 204 ? null : (await r.json().catch(() => ({}))).error || 'Görüntü alınamadı.' };
    return { status: 200, seq: Number(r.headers.get('X-Frame-Seq')) || 0, at: Number(r.headers.get('X-Frame-At')) || Date.now(), url: URL.createObjectURL(await r.blob()) };
  }

  // Izle sayfasi: oyundaki herkesin kucuk ekrani. Her kucuk ekran birkac saniye oynar ve son karede durur
  // (ayni anda en fazla 3'u oynar), sunucu ve oyuncular yorulmasin. Tiklayinca buyuk ekranda canli acilir.
  async function watchGrid() {
    const grid = h('div', { class: 'izle-izgara' });
    const count = h('span', { class: 'muted small' }, 'Yükleniyor…');
    const tiles = new Map();
    const alive = () => grid.isConnected && state.tab === 'oyuncular' && state.id === 'izle';
    const waiting = [];
    let running = 0;

    async function preview(t) {
      t.say('oynuyor…', 'on');
      try { await api(`/staff/watch/${encodeURIComponent(t.cid)}?preview=1`, { method: 'POST' }); } catch (e) { t.say(e.message, 'bad'); return; }
      const end = Date.now() + 4000;
      let seq = 0;
      let after = 0;
      let got = 0;
      // 4 sn oynar; o surede hic kare gelmediyse en fazla 10 sn bekler.
      while (alive() && t.el.isConnected && (Date.now() < end || (!got && Date.now() < end + 6000))) {
        let f;
        try { f = await nextFrame(t.cid, seq && seq + 1); } catch { break; }
        if (f.status === 204) continue;
        if (f.status !== 200) { t.say(f.error, 'bad'); break; }
        seq = f.seq;
        after = f.at;
        got++;
        t.show(f.url);
      }
      stopWatch(t.cid);
      if (got) t.say(`durdu · ${new Date(after).toLocaleTimeString('tr-TR')}`);
      else if (t.el.isConnected && !t.el.querySelector('.bad')) t.say('görüntü gelmedi', 'bad');
    }
    const pump = () => {
      while (running < 3 && waiting.length) {
        const t = waiting.shift();
        if (!t.el.isConnected || !alive()) continue;
        running++;
        t.busy = true;
        preview(t).finally(() => { running--; t.busy = false; pump(); });
      }
    };
    const queue = (t) => { if (!t.busy && !waiting.includes(t)) { waiting.push(t); pump(); } };
    // Sadece ekranda gorunen kucuk ekranlar oynar.
    const seen = new IntersectionObserver((list) => list.forEach((e) => {
      const t = e.isIntersecting && [...tiles.values()].find((x) => x.el === e.target);
      if (t && !t.played) { t.played = true; queue(t); }
    }));

    function tile(p) {
      const img = h('img', { alt: '' });
      const tag = h('span', { class: 'izle-k-durum' }, 'sırada');
      const el = h('button', { class: 'izle-kucuk', title: 'Büyüt ve canlı izle', onclick: () => go('oyuncular', `izle/${p.cid}`) },
        h('span', { class: 'izle-k-ekran' }, img, h('span', { class: 'izle-k-buyut' }, DV.icon('eye'), 'Büyüt')),
        h('span', { class: 'izle-k-alt' }, h('b', null, p.char), h('small', null, [p.job, `ID ${p.id}`].filter(Boolean).join(' · ')), tag));
      let url = null;
      return {
        cid: p.cid, el,
        show: (u) => { img.src = u; if (url) URL.revokeObjectURL(url); url = u; },
        say: (text, cls = '') => { tag.textContent = text; tag.className = `izle-k-durum ${cls}`; },
      };
    }

    const refresh = async () => {
      if (!alive()) { clearInterval(listPoll); return; }
      let d;
      try { d = await api('/staff/players/positions'); } catch (e) { count.textContent = e.message; return; }
      const list = d.players.filter((p) => p.cid).sort((a, b) => String(a.char).localeCompare(String(b.char), 'tr'));
      for (const [cid, t] of tiles) if (!list.some((p) => p.cid === cid)) { seen.unobserve(t.el); t.el.remove(); tiles.delete(cid); }
      for (const p of list) {
        if (tiles.has(p.cid)) continue;
        const t = tile(p);
        tiles.set(p.cid, t);
        grid.append(t.el);
        seen.observe(t.el);
      }
      if (!list.length) grid.replaceChildren(h('div', { class: 'card izle-yok' }, d.stale ? 'Oyun sunucusundan bilgi gelmiyor (sunucu kapalı olabilir).' : 'Şu an oyunda oyuncu yok.'));
      else grid.querySelector('.izle-yok')?.remove();
      count.textContent = list.length ? `${list.length} oyuncu oyunda` : '';
    };

    main.replaceChildren(h('div', { style: { maxWidth: '1280px', margin: '0 auto' } },
      h('div', { class: 'izle-ust' }, h('button', { class: 'btn btn-ghost btn-sm', onclick: () => go('oyuncular', null) }, '← Oyuncular')),
      h('div', { class: 'page-head', style: { marginBottom: '14px' } },
        h('h1', { style: { fontSize: '24px' } }, 'İzle'),
        h('p', null, 'Oyundaki herkesin ekranı. Her küçük ekran birkaç saniye oynayıp durur, sunucu kasmasın diye. Bir ekrana tıklayınca büyür ve canlı akar.')),
      h('div', { class: 'izle-arac' }, count,
        h('button', { class: 'btn btn-ghost btn-sm', onclick: () => tiles.forEach((t) => { if (t.played) queue(t); }) }, 'Hepsini yenile')),
      grid));
    api('/staff/watch/onizleme', { method: 'POST' }).catch(() => {});
    await refresh();
    clearInterval(listPoll);
    listPoll = setInterval(() => { if (!document.hidden) refresh(); }, 10000);
  }

  async function watchPage(cid) {
    const img = h('img', { class: 'izle-img', alt: '' });
    const wait = h('div', { class: 'izle-bekle' }, h('div', { class: 'spinner' }), h('span', null, 'Görüntü bekleniyor…'));
    const screen = h('div', { class: 'izle-ekran' }, img, wait);
    const title = h('h1', null, 'Oyuncu izleniyor');
    const meta = h('div', { class: 'meta' });
    const status = h('span', { class: 'izle-durum' }, 'Bağlanıyor…');
    const full = h('button', { class: 'btn btn-ghost btn-sm', onclick: () => (document.fullscreenElement ? document.exitFullscreen() : screen.requestFullscreen?.()) }, 'Tam ekran');
    const back = h('button', { class: 'btn btn-ghost btn-sm', onclick: () => go('oyuncular', 'izle') }, '← Tüm ekranlar');
    main.replaceChildren(h('div', { style: { maxWidth: '1280px', margin: '0 auto' } },
      h('div', { class: 'izle-ust' }, back, h('button', { class: 'btn btn-ghost btn-sm', onclick: () => go('oyuncular', cid) }, 'Karakter detayı')),
      h('div', { class: 'card izle-kart' },
        h('div', { class: 'izle-bas' }, h('div', { class: 'pd-id' }, h('div', null, title, meta)), h('div', { class: 'izle-sag' }, status, full)),
        screen,
        h('p', { class: 'muted small izle-not' }, 'Görüntü oyuncunun oyun ekranından sabit saniyede 15 kare gelir, ses yoktur. Oyuncuya bir bildirim gitmez. Her izleme Kayıtlar\'a yazılır.'))));

    const start = async () => {
      const p = await api(`/staff/watch/${encodeURIComponent(cid)}`, { method: 'POST' });
      title.textContent = p.char;
      meta.replaceChildren(...[`CID ${p.cid}`, `ID ${p.id}`, p.name && `Oyun adı: ${p.name}`, p.job].filter(Boolean).map((t) => h('span', null, t)));
    };
    try { await start(); } catch (e) {
      status.textContent = e.message;
      wait.replaceChildren(h('span', null, e.message));
      return;
    }

    const alive = () => img.isConnected && state.tab === 'oyuncular' && state.id === `izle/${cid}`;
    const say = (t, bad = false) => { status.textContent = t; status.classList.toggle('bad', bad); };
    // Iki istek ayni anda yolda: biri gelirken digeri sonraki kareyi bekliyor, kareler arasinda
    // siteye gidip gelme beklenmez. shown = ekrandaki kare, ask = istenecek siradaki kare (0 = en son).
    let shown = 0;
    let ask = 0;
    let url = null;
    let stopped = false;
    const shots = [];
    const lane = async () => {
      let mine = null; // 204 gelirse ayni kare tekrar istenir
      while (alive() && !stopped) {
        if (document.hidden) { await sleep(1000); continue; }
        if (mine == null) { mine = ask; if (ask) ask++; }
        let f;
        try { f = await nextFrame(cid, mine, true); } catch { say('Bağlantı koptu, tekrar deneniyor…', true); await sleep(2000); continue; }
        if (!alive()) { if (f.url) URL.revokeObjectURL(f.url); break; }
        // Sekme uzun sure arkada kaldiysa ya da oyuncu yeniden baglandiysa izleme yeniden baslatilir.
        if (f.status === 409) { mine = null; await start().catch(() => {}); continue; }
        if (f.status === 204) { say('Görüntü gelmiyor: oyuncunun oyunu yanıt vermiyor (yükleme ekranı, alt-tab) ya da DeniaV-weblink yeniden başlatılmadı.', true); continue; }
        mine = null;
        if (f.status !== 200) {
          say(f.error, true);
          if (f.status === 401 || f.status === 403) { stopped = true; break; }
          await sleep(3000);
          continue;
        }
        if (f.seq >= ask) ask = f.seq + 1;
        // Diger istek daha yeni bir kareyi once getirdiyse bu eski kare atlanir.
        if (f.seq <= shown) { URL.revokeObjectURL(f.url); continue; }
        shown = f.seq;
        img.src = f.url;
        if (url) URL.revokeObjectURL(url);
        url = f.url;
        wait.remove();
        const now = Date.now();
        shots.push(now);
        while (shots.length && now - shots[0] > 3000) shots.shift();
        say(`Canlı · ${(shots.length / 3).toFixed(1)} kare/sn · ${new Date(f.at).toLocaleTimeString('tr-TR')}`);
      }
    };
    await Promise.all([lane(), lane()]);
    stopWatch(cid);
    if (url) URL.revokeObjectURL(url);
  }

  // Oyundaki karakterler: Discord adi, oyun ici ad, nakit, banka, meslek. Oyunda olanlar en ustte.
  async function playersTab() {
    if (state.id === 'izle') return watchGrid();
    if (state.id?.startsWith('izle/')) return watchPage(state.id.slice(5));
    if (state.id) return playerDetail(state.id);
    const money = (n) => `$${Math.round(n).toLocaleString('tr-TR')}`;
    const body = h('div', { class: 'card rows' }, h('div', { class: 'spinner' }));
    const count = h('span', { class: 'muted small' });
    const search = h('input', { class: 'input', placeholder: 'Ara: Discord adı, karakter adı, meslek, CID', style: { maxWidth: '360px' } });
    let list = [];

    const draw = () => {
      const q = search.value.trim().toLocaleLowerCase('tr');
      const shown = !q ? list : list.filter((p) => [p.name, p.citizenid, p.job, p.grade, p.gang, p.discord?.name, p.discord?.username]
        .some((v) => v && String(v).toLocaleLowerCase('tr').includes(q)));
      count.textContent = `${shown.length} karakter · ${list.filter((p) => p.online).length} oyunda`;
      body.replaceChildren(h('div', { class: 'ptable-head' },
        h('span', null, 'Discord'), h('span', null, 'Oyun içi ad'), h('span', null, 'Meslek'), h('span', { class: 'num' }, 'Nakit'), h('span', { class: 'num' }, 'Banka')),
      ...(shown.length ? shown.map((p) => h('div', { class: 'ptable-row clickable', title: 'Detay', onclick: () => go('oyuncular', p.citizenid) },
        h('span', { class: 'pcell-discord' },
          p.discord?.avatar ? h('img', { class: 'avatar', src: p.discord.avatar, alt: '', loading: 'lazy' }) : h('span', { class: 'avatar avatar-empty' }),
          h('span', { class: 'li-main' },
            p.discord ? h('b', null, p.discord.name || p.discord.id) : h('b', { class: 'muted' }, 'Eşleşmedi'),
            h('small', null, p.discord?.username ? `@${p.discord.username}` : p.discord ? '' : 'Weblink açıkken oyuna girmemiş'))),
        h('span', null,
          h('b', null, p.name, p.online && h('span', { class: 'online-dot', title: 'Şu an oyunda' }),
            p.online && h('button', { class: 'izle-mini', title: 'Ekranını izle', onclick: (e) => { e.stopPropagation(); go('oyuncular', `izle/${p.citizenid}`); } }, icon('eye'), 'İzle'),
            p.banned && h('span', { class: 'ret-count' }, 'Banlı'), p.warns > 0 && h('span', { class: 'warn-count' }, `${p.warns} uyarı`)),
          h('small', null, [p.citizenid, !p.online && p.lastSeen && `son ${ago(p.lastSeen)}`].filter(Boolean).join(' · '))),
        h('span', null, h('b', null, p.job || '—'), h('small', null, [p.grade, p.gang && `Çete: ${p.gang}`].filter(Boolean).join(' · '))),
        h('span', { class: 'num' }, money(p.cash)),
        h('span', { class: 'num' }, money(p.bank))))
        : [h('div', { class: 'empty' }, q ? 'Aramaya uyan oyuncu yok.' : 'Henüz karakter yok.')]));
    };
    search.addEventListener('input', draw);

    const mapEl = h('div', { class: 'live-map' });
    const mapInfo = h('span', { class: 'muted small' }, 'Harita yükleniyor…');
    const ecoEl = h('div', null, h('div', { class: 'spinner' }));
    // Plaka arama: yazdikca sahibini bulur.
    const plateIn = h('input', { class: 'input', placeholder: 'Plaka ara (örn. 63WCK961)', maxlength: 12, style: { maxWidth: '280px', textTransform: 'uppercase' } });
    const plateOut = h('div');
    let pt;
    plateIn.addEventListener('input', () => {
      clearTimeout(pt);
      pt = setTimeout(async () => {
        const v = plateIn.value.trim();
        if (v.length < 2) { plateOut.replaceChildren(); return; }
        let r;
        try { r = await api(`/staff/plate?q=${encodeURIComponent(v)}`); } catch (e) { plateOut.replaceChildren(h('div', { class: 'empty' }, e.message)); return; }
        plateOut.replaceChildren(r.list.length ? h('div', { class: 'card rows', style: { marginTop: '10px' } }, r.list.map((x) => h('div', { class: 'row clickable', onclick: () => go('oyuncular', x.citizenid) },
          h('div', { class: 'row-main' }, h('b', null, `${x.plate}${x.fakeplate ? ` (sahte: ${x.fakeplate})` : ''} · ${x.label}`), h('span', null, [`Sahibi: ${x.owner}`, x.citizenid, x.garage].filter(Boolean).join(' · '))),
          h('span', { class: `tag ${{ Garajda: 'approved', Dışarıda: 'interview', Çekilmiş: 'rejected' }[x.state] || 'plain'}` }, x.state))))
          : h('div', { class: 'empty', style: { padding: '12px 2px' } }, 'Bu plakada araç yok.'));
      }, 300);
    });
    main.replaceChildren(h('div', { style: { maxWidth: '1100px', margin: '0 auto' } },
      h('div', { class: 'page-head', style: { marginBottom: '14px' } },
        h('h1', { class: 'izle-baslik', style: { fontSize: '24px' } }, 'Oyuncular',
          h('button', { class: 'btn btn-primary btn-sm izle-ana', onclick: () => go('oyuncular', 'izle') }, icon('eye'), 'İzle')),
        h('p', null, 'Haritada oyundaki oyuncuların canlı yeri: sürükleyerek gez, tekerlekle yakınlaş, bir oyuncuya tıklayınca bilgisi açılır. Altta bütün karakterler, paraları ve meslekleri.')),
      h('div', { class: 'card live-map-card' }, mapEl, h('div', { class: 'live-map-foot' }, mapInfo)),
      h('div', { class: 'section-title', style: { marginTop: '26px' } }, 'Ekonomi'), ecoEl,
      h('div', { class: 'section-title', style: { marginTop: '26px' } }, 'Araç sorgula'), plateIn, plateOut,
      h('div', { class: 'section-title', style: { marginTop: '26px' } }, 'Bütün karakterler'),
      h('div', { style: { display: 'flex', gap: '14px', flexWrap: 'wrap', alignItems: 'center', margin: '0 0 14px' } }, search, count),
      body));
    liveMap(mapEl, mapInfo);
    economy(ecoEl);
    try {
      list = (await api('/staff/players')).players
        .sort((a, b) => Number(b.online) - Number(a.online) || new Date(b.lastSeen) - new Date(a.lastSeen));
      draw();
    } catch (e) { body.replaceChildren(h('div', { class: 'empty' }, e.message)); }
  }

  // ═════════════════════ GIRIS EKRANI (sadece sahipler) ═════════════════════
  // Oyuna giriste gorunen yukleme ekrani: muzik, arka plan (fotograflar ya da video), ipuclari.
  // Kaydedilince bir sonraki giriste gecerli olur; resource'u yeniden baslatmak gerekmez.
  async function loadscreenTab() {
    main.replaceChildren(h('div', { class: 'spinner' }));
    let d;
    try { d = await api('/staff/loadscreen'); } catch (e) { main.replaceChildren(h('div', { class: 'panel-empty' }, e.message)); return; }
    const s = structuredClone(d.settings);
    const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`;

    // Dosya yukleme (ilerleme cubugu ile): ham dosya, Content-Type turu belirler.
    const upload = (file, kind, bar) => new Promise((ok, fail) => {
      const lim = d.limits[kind];
      if (file.size > lim * 1024 * 1024) { fail(new Error(`${file.name} çok büyük (${mb(file.size)}). En fazla ${lim} MB.`)); return; }
      const x = new XMLHttpRequest();
      x.open('POST', '/api/staff/loadscreen/media');
      x.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      x.upload.onprogress = (e) => { if (bar && e.lengthComputable) bar.style.width = `${(e.loaded / e.total) * 100}%`; };
      x.onload = () => {
        let r = {};
        try { r = JSON.parse(x.responseText); } catch { /* */ }
        if (x.status >= 200 && x.status < 300) ok(r); else fail(new Error(r.error || `Yüklenemedi (${x.status}).`));
      };
      x.onerror = () => fail(new Error('Bağlantı hatası.'));
      x.send(file);
    });
    const picker = (accept, multiple, onFiles) => {
      const inp = h('input', { type: 'file', accept, hidden: true });
      if (multiple) inp.multiple = true;
      inp.addEventListener('change', () => { if (inp.files.length) onFiles([...inp.files]); inp.value = ''; });
      return inp;
    };
    const progress = () => { const bar = h('div'); return { el: h('div', { class: 'ls-progress' }, bar), bar }; };
    const slider = (label, key, min, max, step, fmt) => {
      const out = h('b', null, fmt(s.background[key]));
      const inp = h('input', { type: 'range', min, max, step, value: s.background[key] });
      inp.addEventListener('input', () => { s.background[key] = Number(inp.value); out.textContent = fmt(s.background[key]); });
      return h('label', { class: 'ls-slider' }, h('span', null, label, out), inp);
    };

    // ── muzik ──
    // MP3'un icindeki etiketler (ID3v2): sarki adi, sanatci, kapak resmi. Yuklerken otomatik doldurulur.
    const readTags = async (file) => {
      const buf = new Uint8Array(await file.slice(0, 4 * 1024 * 1024).arrayBuffer());
      if (buf[0] !== 0x49 || buf[1] !== 0x44 || buf[2] !== 0x33) return {};
      const ver = buf[3];
      const syncsafe = (i) => (buf[i] << 21) | (buf[i + 1] << 14) | (buf[i + 2] << 7) | buf[i + 3];
      const end = Math.min(buf.length, 10 + syncsafe(6));
      const text = (b) => {
        const enc = b[0];
        const body = b.subarray(1);
        const dec = enc === 1 ? 'utf-16' : enc === 2 ? 'utf-16be' : enc === 3 ? 'utf-8' : 'latin1';
        return new TextDecoder(dec).decode(body).replace(/\0+$/g, '').trim();
      };
      const out = {};
      let i = 10;
      while (i + 10 < end) {
        const id = String.fromCharCode(buf[i], buf[i + 1], buf[i + 2], buf[i + 3]);
        if (!/^[A-Z0-9]{4}$/.test(id)) break;
        const size = ver >= 4 ? syncsafe(i + 4) : (buf[i + 4] << 24) | (buf[i + 5] << 16) | (buf[i + 6] << 8) | buf[i + 7];
        const b = buf.subarray(i + 10, i + 10 + size);
        if (id === 'TIT2') out.title = text(b);
        else if (id === 'TPE1') out.artist = text(b);
        else if (id === 'APIC' && !out.cover) {
          const enc = b[0];
          let p = 1;
          let mime = '';
          while (b[p]) mime += String.fromCharCode(b[p++]);
          p += 2; // mime sonu + resim turu
          if (enc === 1 || enc === 2) { while (p + 1 < b.length && (b[p] || b[p + 1])) p += 2; p += 2; } else { while (b[p]) p++; p++; }
          const type = /png/i.test(mime) ? 'image/png' : 'image/jpeg';
          out.cover = new File([b.subarray(p)], `kapak.${type === 'image/png' ? 'png' : 'jpg'}`, { type });
        }
        i += 10 + size;
      }
      return out;
    };

    const musicBox = h('div');
    s.music.library = s.music.library || [];
    // Calan sarkiyi "Onceki sarkilar"in en ustune indir (degistirmeden once).
    const shelve = () => {
      if (!s.music.url) return;
      const cur = { url: s.music.url, title: s.music.title, artist: s.music.artist, cover: s.music.cover };
      s.music.library = [cur, ...s.music.library.filter((x) => x.url !== cur.url)].slice(0, 20);
    };
    const fmtT = (t) => (Number.isFinite(t) ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '0:00');
    let audio = null;
    const drawMusic = () => {
      if (audio) { audio.pause(); audio = null; }
      const p = progress();
      const coverInp = picker('image/webp,image/jpeg,image/png', false, async ([f]) => {
        musicBox.append(p.el);
        try { const r = await upload(f, 'image', p.bar); s.music.cover = r.url; drawMusic(); toast('Kapak eklendi. Kaydetmeyi unutma.', 'ok'); } catch (e) { toast(e.message, 'err'); p.el.remove(); }
      });
      const songInp = picker('audio/mpeg,audio/ogg,audio/wav', false, async ([f]) => {
        musicBox.append(p.el);
        try {
          const tags = await readTags(f).catch(() => ({}));
          const r = await upload(f, 'audio', p.bar);
          shelve();
          s.music.url = r.url;
          s.music.cover = null;
          s.music.title = tags.title || f.name.replace(/\.[^.]+$/, '');
          s.music.artist = tags.artist || '';
          if (tags.cover && tags.cover.size > 0) {
            try { s.music.cover = (await upload(tags.cover, 'image', p.bar)).url; } catch { /* kapak olmadan devam */ }
          }
          drawMusic();
          toast(tags.cover ? 'Şarkı ve kapağı yüklendi. Kaydetmeyi unutma.' : 'Şarkı yüklendi. Kaydetmeyi unutma.', 'ok');
        } catch (e) { toast(e.message, 'err'); p.el.remove(); }
      });

      // Ozel calar: kapak, ad, oynat/durdur, ilerleme cubugu (tiklayinca o ana gider)
      const playBtn = h('button', { type: 'button', class: 'mp-play', 'aria-label': 'Oynat', disabled: !s.music.url }, icon('play'));
      const fill = h('div', { class: 'mp-fill' });
      const bar = h('div', { class: 'mp-bar' }, fill);
      const tNow = h('span', null, '0:00');
      const tAll = h('span', null, '0:00');
      if (s.music.url) {
        audio = new Audio(s.music.url);
        lsAudio = audio;
        audio.preload = 'metadata';
        audio.volume = s.music.volume;
        audio.addEventListener('loadedmetadata', () => { tAll.textContent = fmtT(audio.duration); });
        audio.addEventListener('timeupdate', () => { tNow.textContent = fmtT(audio.currentTime); fill.style.width = `${(audio.currentTime / audio.duration) * 100 || 0}%`; });
        audio.addEventListener('play', () => { playBtn.replaceChildren(icon('pause')); card.classList.add('playing'); });
        audio.addEventListener('pause', () => { playBtn.replaceChildren(icon('play')); card.classList.remove('playing'); });
        playBtn.addEventListener('click', () => (audio.paused ? audio.play() : audio.pause()));
        bar.addEventListener('click', (e) => { const r = bar.getBoundingClientRect(); if (audio.duration) audio.currentTime = ((e.clientX - r.left) / r.width) * audio.duration; });
      }

      const title = h('input', { class: 'mp-title', value: s.music.title || '', placeholder: 'Şarkının adı', maxlength: 80 });
      title.addEventListener('input', () => { s.music.title = title.value; });
      const artist = h('input', { class: 'mp-artist', value: s.music.artist || '', placeholder: 'Sanatçı', maxlength: 80 });
      artist.addEventListener('input', () => { s.music.artist = artist.value; });

      const cover = h('button', { type: 'button', class: 'mp-cover', title: 'Kapak resmini değiştir', onclick: () => coverInp.click() },
        s.music.cover ? h('img', { src: s.music.cover, alt: '' }) : h('span', { class: 'mp-cover-empty' }, icon('note'), 'Kapak ekle'),
        h('span', { class: 'mp-cover-edit' }, icon('image')));

      const on = h('input', { type: 'checkbox' });
      on.checked = s.music.on;
      const sw = h('label', { class: 'switch' }, on, h('span'), 'Müzik çalsın');
      on.addEventListener('change', () => { s.music.on = on.checked; card.classList.toggle('off', !on.checked); });

      const vol = h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s.music.volume, class: 'mp-vol' });
      const volOut = h('b', null, `%${Math.round(s.music.volume * 100)}`);
      const paintVol = () => vol.style.setProperty('--v', `${s.music.volume * 100}%`);
      vol.addEventListener('input', () => { s.music.volume = Number(vol.value); volOut.textContent = `%${Math.round(s.music.volume * 100)}`; paintVol(); if (audio) audio.volume = s.music.volume; });
      paintVol();

      const card = h('div', { class: `mp${s.music.on ? '' : ' off'}` },
        cover,
        h('div', { class: 'mp-body' },
          h('div', { class: 'mp-meta' }, title, artist),
          s.music.url
            ? h('div', { class: 'mp-ctrl' }, playBtn, h('div', { class: 'mp-time' }, bar, h('div', { class: 'mp-times' }, tNow, tAll)))
            : h('p', { class: 'muted small' }, 'Henüz şarkı yok. Bir MP3 yükle.'),
          h('div', { class: 'mp-actions' },
            h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => songInp.click() }, icon('plus'), s.music.url ? 'Şarkıyı değiştir' : 'Şarkı yükle'),
            s.music.cover && h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => { s.music.cover = null; drawMusic(); } }, icon('x'), 'Kapağı kaldır'))));

      // Onceki sarkilar: dinle, tek tikla geri koy, listeden sil.
      let preview = null;
      const lib = s.music.library.length > 0 && h('div', { class: 'mp-lib' },
        h('div', { class: 'mp-lib-head' }, h('b', null, 'Önceki şarkılar'), h('span', null, `${s.music.library.length}`)),
        ...s.music.library.map((x, i) => {
          const pv = h('button', { type: 'button', class: 'mp-lib-play', title: 'Dinle' }, icon('play'));
          pv.addEventListener('click', () => {
            if (audio) audio.pause();
            if (preview && preview.src.endsWith(x.url) && !preview.paused) { preview.pause(); return; }
            if (preview) preview.pause();
            preview = new Audio(x.url);
            preview.volume = s.music.volume;
            lsAudio = preview;
            musicBox.querySelectorAll('.mp-lib-play').forEach((b) => b.replaceChildren(icon('play')));
            preview.addEventListener('pause', () => pv.replaceChildren(icon('play')));
            preview.addEventListener('play', () => pv.replaceChildren(icon('pause')));
            preview.play();
          });
          return h('div', { class: 'mp-lib-row' },
            x.cover ? h('img', { src: x.cover, alt: '' }) : h('span', { class: 'mp-lib-noimg' }, icon('note')),
            h('span', { class: 'mp-lib-t' }, h('b', null, x.title || 'Adsız şarkı'), h('small', null, x.artist || '')),
            pv,
            h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => {
              if (preview) preview.pause();
              const chosen = s.music.library.splice(i, 1)[0];
              shelve();
              Object.assign(s.music, { url: chosen.url, title: chosen.title, artist: chosen.artist, cover: chosen.cover });
              drawMusic();
              toast(`"${chosen.title || 'Şarkı'}" geri kondu. Kaydetmeyi unutma.`, 'ok');
            } }, 'Bunu kullan'),
            h('button', { type: 'button', class: 'mp-lib-del', title: 'Listeden sil', onclick: () => { if (preview) preview.pause(); s.music.library.splice(i, 1); drawMusic(); } }, icon('x')));
        }));

      musicBox.replaceChildren(
        h('div', { class: 'mp-top' }, sw),
        card,
        lib,
        h('label', { class: 'ls-slider mp-volrow' }, h('span', null, 'Varsayılan ses', volOut), vol),
        h('p', { class: 'muted small' }, `MP3 önerilir, en fazla ${d.limits.audio} MB. Şarkının içinde ad, sanatçı ve kapak varsa yüklerken otomatik dolar. Oyuncu kendi ses ayarını değiştirirse onunki hatırlanır.`),
        songInp, coverInp);
    };

    // ── arka plan ──
    const bgBox = h('div');
    const drawBg = () => {
      const p = progress();
      const imgInp = picker('image/webp,image/jpeg,image/png', true, async (files) => {
        bgBox.append(p.el);
        for (const f of files) {
          try { const r = await upload(f, 'image', p.bar); s.background.images.push(r.url); } catch (e) { toast(e.message, 'err'); }
        }
        drawBg();
        toast('Fotoğraflar eklendi. Kaydetmeyi unutma.', 'ok');
      });
      const vidInp = picker('video/mp4,video/webm', false, async ([f]) => {
        bgBox.append(p.el);
        try { const r = await upload(f, 'video', p.bar); s.background.video = r.url; drawBg(); toast('Video yüklendi. Kaydetmeyi unutma.', 'ok'); } catch (e) { toast(e.message, 'err'); p.el.remove(); }
      });
      const mode = h('div', { class: 'seg', style: { margin: '0 0 14px', maxWidth: '320px' } },
        ...[['images', 'Fotoğraflar'], ['video', 'Video']].map(([k, label]) => h('button', { type: 'button', class: s.background.mode === k ? 'on' : null, onclick: () => { s.background.mode = k; drawBg(); } }, label)));
      const move = (i, dir) => { const a = s.background.images; const j = i + dir; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; drawBg(); };
      bgBox.replaceChildren(mode,
        s.background.mode === 'images'
          ? h('div', null,
            h('div', { class: 'ls-grid' },
              ...s.background.images.map((u, i) => h('div', { class: 'ls-thumb' },
                h('img', { src: u, alt: '', loading: 'lazy' }),
                h('span', { class: 'ls-no' }, i + 1),
                h('div', { class: 'ls-tools' },
                  h('button', { type: 'button', title: 'Öne al', onclick: () => move(i, -1) }, icon('back')),
                  h('button', { type: 'button', title: 'Sona al', onclick: () => move(i, 1) }, icon('chevron')),
                  h('button', { type: 'button', title: 'Kaldır', class: 'del', onclick: () => { s.background.images.splice(i, 1); drawBg(); } }, icon('x'))))),
              h('button', { type: 'button', class: 'ls-add', onclick: () => imgInp.click() }, icon('plus'), 'Fotoğraf ekle')),
            imgInp,
            h('p', { class: 'muted small' }, `Fotoğraflar karışık sırayla, kamera geziyormuş gibi kayarak gösterilir. WEBP ya da JPG, 1920×1080 önerilir, her biri en fazla ${d.limits.image} MB.`),
            h('div', { class: 'ls-sliders' },
              slider('Her fotoğraf', 'duration', 5, 60, 1, (v) => `${v} sn`),
              slider('Geçiş', 'fade', 0.3, 6, 0.1, (v) => `${v.toFixed(1)} sn`),
              slider('Kamera hareketi', 'motion', 0, 2, 0.1, (v) => (v === 0 ? 'sabit' : v.toFixed(1))),
              slider('Karartma', 'shade', 0, 0.9, 0.05, (v) => `%${Math.round(v * 100)}`)))
          : h('div', null,
            s.background.video ? h('video', { class: 'ls-video', src: s.background.video, muted: true, loop: true, autoplay: true, playsinline: true }) : h('p', { class: 'muted small' }, 'Henüz video yok.'),
            h('div', { class: 'ls-row' }, h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => vidInp.click() }, icon('plus'), s.background.video ? 'Videoyu değiştir' : 'Video yükle'), vidInp),
            h('p', { class: 'muted small' }, `MP4 önerilir, en fazla ${d.limits.video} MB. Video sessiz ve döngüde oynar; müzik ayrıca çalar. Oyuncular sunucuya girerken bu dosyayı indirir, ne kadar küçükse giriş o kadar hızlı başlar (15-30 MB ideal).`),
            h('div', { class: 'ls-sliders' }, slider('Karartma', 'shade', 0, 0.9, 0.05, (v) => `%${Math.round(v * 100)}`))));
    };

    // ── ipuclari ──
    const tips = h('textarea', { class: 'input', rows: 6, placeholder: 'Her satıra bir ipucu' });
    tips.value = s.tips.join('\n');
    const tipDur = h('input', { type: 'range', min: 4, max: 30, step: 1, value: s.tipDuration });
    const tipOut = h('b', null, `${s.tipDuration} sn`);
    tipDur.addEventListener('input', () => { s.tipDuration = Number(tipDur.value); tipOut.textContent = `${s.tipDuration} sn`; });

    const saveBtn = h('button', { class: 'btn btn-primary' }, icon('check'), 'Kaydet');
    saveBtn.addEventListener('click', async () => {
      s.tips = tips.value.split('\n').map((t) => t.trim()).filter(Boolean);
      saveBtn.disabled = true;
      try {
        await api('/staff/loadscreen', { method: 'PUT', body: s });
        toast('Giriş ekranı kaydedildi. Oyunculara bir sonraki girişte görünecek.', 'ok');
        loadscreenTab();
      } catch (e) { toast(e.message, 'err'); saveBtn.disabled = false; }
    });

    drawMusic();
    drawBg();
    main.replaceChildren(h('div', { style: { maxWidth: '980px', margin: '0 auto' } },
      h('div', { class: 'page-head team-head', style: { marginBottom: '14px' } },
        h('div', null,
          h('h1', { style: { fontSize: '24px' } }, 'Giriş Ekranı'),
          h('p', null, 'Oyuncular sunucuya bağlanırken gördüğü yükleme ekranı. Kaydettiğin değişiklik bir sonraki girişte görünür, sunucuyu yeniden başlatmak gerekmez.'),
          d.updatedBy && h('p', { class: 'muted small' }, `Son değişiklik: ${d.updatedBy} · ${fmt(d.updatedAt)}`)),
        h('div', { class: 'team-bulk' }, saveBtn)),
      h('div', { class: 'card pd-sec' }, h('div', { class: 'pd-sec-head' }, h('h3', null, 'Müzik')), musicBox),
      h('div', { class: 'card pd-sec' }, h('div', { class: 'pd-sec-head' }, h('h3', null, 'Arka plan')), bgBox),
      h('div', { class: 'card pd-sec' }, h('div', { class: 'pd-sec-head' }, h('h3', null, 'İpuçları')), tips,
        h('label', { class: 'ls-slider', style: { marginTop: '12px' } }, h('span', null, 'Her ipucu', tipOut), tipDur),
        h('p', { class: 'muted small' }, 'Ekranın altında sırayla dönen kısa bilgiler.'))));
  }

  // ═════════════════════ GUNCELLEMELER ═════════════════════
  async function updatesTab() {
    const ta = h('textarea', { class: 'input', placeholder: 'Her satıra bir güncelleme yaz. Örneğin:\nBalıkçılık mesleği eklendi\nTelefon bildirimlerindeki hata giderildi' });
    const date = h('input', { class: 'input', type: 'date', value: new Date().toISOString().slice(0, 10) });
    const single = h('input', { type: 'checkbox' });
    const prev = h('div');
    const box = h('div', { class: 'card pad' });
    const att = DV.imageAttach(box, prev);
    const publish = h('button', { class: 'btn btn-primary' }, 'Yayınla');
    const listHost = h('div', { class: 'card rows' }, h('div', { class: 'spinner' }));
    box.append(ta, prev, h('div', { class: 'upd-opts' },
      h('label', { class: 'date' }, 'Tarih', date),
      h('label', { class: 'check' }, single, 'Tek güncelleme'),
      h('button', { class: 'btn btn-ghost btn-sm', onclick: () => att.pick() }, icon('image'), 'Görsel'),
      publish));
    main.replaceChildren(h('div', { class: 'upd-form', style: { margin: '0 auto' } },
      h('div', { class: 'page-head', style: { marginBottom: '16px' } },
        h('h1', { style: { fontSize: '24px' } }, 'Güncellemeler'),
        h('p', null, 'Buraya yazdıkların ana sayfada herkese görünür. Her satır ayrı bir güncellemedir; satır başındaki madde işaretleri atılır. Uzun bir duyuru için "Tek güncelleme"yi işaretle. Her paylaşım, oyuncu siteye ilk girdiğinde karşısına pop-up olarak bir kez çıkar. Görsel eklemek için seç, yapıştır ya da kutuya sürükle.')),
      box),
    h('div', { class: 'upd-admin', style: { margin: '26px auto 0' } }, h('div', { class: 'section-title' }, 'Yayınlananlar'), listHost));

    publish.addEventListener('click', async () => {
      publish.disabled = true;
      try {
        const r = await api('/staff/updates', { method: 'POST', body: { body: ta.value, date: date.value, single: single.checked, popup: true, image: att.get() } });
        toast(`${r.count} güncelleme yayınlandı.`, 'ok');
        ta.value = ''; single.checked = false; att.clear();
        loadList();
      } catch (e) { toast(e.message, 'err'); }
      publish.disabled = false;
    });

    async function loadList() {
      const { updates } = await api('/updates');
      listHost.replaceChildren(...(updates.length ? updates.map((u) => h('div', { class: 'row' },
        h('div', { class: 'row-main' },
          h('p', null, u.body),
          u.image && h('img', { src: u.image, alt: '' }),
          h('span', null, `${fmtDay(u.date)} · ${u.author_name}${u.single ? ' · tek' : ''}`)),
        h('button', { class: 'btn btn-red btn-sm', onclick: () => {
          const btn = h('button', { class: 'btn btn-red' }, 'Sil');
          const close = modal(h('div', null, h('h2', null, 'Güncellemeyi sil'), h('p', { class: 'sub' }, 'Ana sayfadan kaldırılacak. Bu geri alınamaz.'), h('div', { class: 'modal-actions', style: { justifyContent: 'flex-end' } }, btn)));
          btn.addEventListener('click', async () => { await api(`/staff/updates/${u.id}`, { method: 'DELETE' }); close(); toast('Silindi.', 'ok'); loadList(); });
        } }, 'Sil')))
        : [h('div', { class: 'empty' }, 'Henüz güncelleme yok.')]));
    }
    loadList();
  }

  await drawHeader();
  if (location.pathname.split('/').filter(Boolean)[1] !== state.tab) history.replaceState(null, '', `/panel/${state.tab}${state.id ? `/${state.id}` : ''}`);
  render(true);
})();
