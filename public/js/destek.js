(async () => {
  const { h, api, icon, toast, tag, ago, fmt } = DV;
  const app = document.getElementById('app');
  const user = await DV.header();
  DV.footer();
  const { categories } = await DV.session();
  const catLabel = (k) => categories.find((c) => c.key === k)?.label || k;

  if (!user) {
    app.replaceChildren(h('div', { class: 'page-head' }, h('span', { class: 'eyebrow' }, 'Destek'), h('h1', null, 'Destek talepleri')),
      DV.loginCard('Destek talebi açmak ve yetkililerle yazışmak için Discord hesabınla giriş yap.'));
    return;
  }

  if (!user.whitelisted) {
    app.replaceChildren(h('div', { class: 'card pad gate' },
      h('h2', null, 'Önce whitelist başvurusu'),
      h('p', { class: 'muted' }, 'Destek talebi açabilmek için whitelist başvurunun onaylanmış olması gerekiyor.'),
      h('a', { class: 'btn btn-primary', href: '/basvuru/whitelist' }, 'Whitelist başvurusu yap')));
    return;
  }

  const listEl = h('div', { class: 'side-list' });
  const view = h('div');
  app.replaceChildren(
    h('div', { class: 'page-head' },
      h('span', { class: 'eyebrow' }, 'Destek'),
      h('h1', null, 'Destek talepleri'),
      h('p', null, 'Bir sorunun mu var? Talep aç, yetkililer buradan yanıtlasın. Yanıt gelince bu sayfada görürsün.')),
    h('div', { class: 'split' },
      h('aside', { class: 'card', style: { padding: '16px 10px' } },
        h('div', { class: 'side-head', style: { padding: '0 8px' } },
          h('h2', { style: { fontSize: '16px' } }, 'Taleplerim'),
          h('button', { class: 'btn btn-primary btn-sm', onclick: () => go('yeni') }, icon('plus'), 'Yeni talep')),
        listEl),
      view));

  let tickets = [];
  let current = location.pathname.split('/')[2] || '';
  let poll;

  async function loadList() {
    tickets = (await api('/tickets')).tickets;
    listEl.replaceChildren(...(tickets.length ? tickets.map((t) => h('button', {
      class: `li${String(t.id) === current ? ' on' : ''}`, onclick: () => go(String(t.id)),
    },
      h('span', { class: 'li-main' }, h('span', { class: 'li-title' }, t.subject), h('span', { class: 'li-sub' }, `#${t.id} · ${catLabel(t.category)}`)),
      h('span', { class: 'li-meta' }, ago(t.updated_at), tag(t.status)))) : [h('div', { class: 'empty', style: { padding: '26px 10px' } }, 'Henüz talebin yok.')]));
  }

  function go(id, push = true) {
    current = id;
    if (push) history.pushState(null, '', id ? `/destek/${id}` : '/destek');
    listEl.querySelectorAll('.li').forEach((b, i) => b.classList.toggle('on', String(tickets[i]?.id) === id));
    render();
  }
  addEventListener('popstate', () => go(location.pathname.split('/')[2] || '', false));

  function render() {
    clearInterval(poll);
    if (current === 'yeni' || (!current && !tickets.length)) return newTicket();
    if (!current) return view.replaceChildren(h('div', { class: 'card empty' }, 'Soldan bir talep seç ya da yeni talep aç.'));
    openTicket(current);
  }

  // ── yeni talep ──
  function newTicket() {
    let cat = '';
    const subject = h('input', { class: 'input', maxlength: 120, placeholder: 'Kısaca konuyu yaz' });
    const body = h('textarea', { class: 'input', rows: 6, maxlength: 4000, placeholder: 'Ne oldu? Ne zaman, nerede? Ne kadar ayrıntı verirsen o kadar hızlı çözeriz.' });
    const prev = h('div');
    const zone = h('label', { class: 'field' }, h('span', null, 'Mesajın', h('em', null, '*')), body, prev);
    const att = DV.imageAttach(zone, prev);
    const chips = h('div', { class: 'choices' }, categories.map((c) =>
      h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'cat', value: c.key, onchange: () => { cat = c.key; } }), h('span', null, c.label))));
    const send = h('button', { class: 'btn btn-primary', type: 'submit' }, icon('send'), 'Talebi gönder');
    const form = h('form', { class: 'card new-ticket' },
      h('h2', null, 'Yeni destek talebi'),
      h('p', null, 'Talebin yetkililere iletilir; yanıtlar bu sayfada görünür.'),
      h('div', { class: 'field' }, h('span', null, 'Konu türü', h('em', null, '*')), chips),
      h('label', { class: 'field' }, h('span', null, 'Başlık', h('em', null, '*')), subject),
      zone,
      h('div', { style: { display: 'flex', gap: '10px', justifyContent: 'space-between', flexWrap: 'wrap' } },
        h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => att.pick() }, icon('image'), 'Görsel ekle'),
        send));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      send.disabled = true;
      try {
        const r = await api('/tickets', { method: 'POST', body: { category: cat, subject: subject.value, body: body.value, image: att.get() } });
        toast('Talebin oluşturuldu. Yetkililer en kısa sürede yanıtlayacak.', 'ok');
        await loadList();
        go(String(r.id));
      } catch (err) {
        toast(err.message, 'err');
        send.disabled = false;
      }
    });
    view.replaceChildren(form);
    subject.focus();
  }

  // ── sohbet ──
  async function openTicket(id) {
    view.replaceChildren(h('div', { class: 'card' }, h('div', { class: 'spinner' })));
    let lastCount = -1;
    const msgs = h('div', { class: 'msgs' });
    const head = h('div', { class: 'chat-head' });
    const foot = h('div');
    view.replaceChildren(h('div', { class: 'card chat' }, head, msgs, foot));

    const draw = async () => {
      let d;
      try { d = await api(`/tickets/${id}`); } catch (e) { view.replaceChildren(h('div', { class: 'card empty' }, e.message)); clearInterval(poll); return; }
      if (current !== id) return;
      const t = d.ticket;
      head.replaceChildren(h('div', null,
        h('h2', null, t.subject),
        h('div', { class: 'meta' }, h('span', null, `#${t.id}`), h('span', null, catLabel(t.category)), h('span', null, `Açıldı ${fmt(t.created_at)}`), t.assignee && h('span', null, `İlgilenen: ${t.assignee}`))),
      tag(t.status));
      if (d.messages.length !== lastCount) {
        const atBottom = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 60;
        msgs.replaceChildren(...DV.chat.messages(d.messages, { viewerId: user.id, staffView: false, category: catLabel(t.category) }));
        if (atBottom || lastCount === -1) msgs.scrollTop = msgs.scrollHeight;
        lastCount = d.messages.length;
      }
      const closed = t.status === 'closed';
      if (closed && !foot.querySelector('.closed-note')) {
        foot.replaceChildren(h('div', { class: 'closed-note' }, 'Bu talep çözüldü olarak kapatıldı. Yeni bir sorun için yeni talep açabilirsin.'));
      } else if (!closed && !foot.querySelector('.composer')) {
        foot.replaceChildren(DV.chat.composer({
          modes: [{ key: 'reply', label: 'Yanıt', placeholder: 'Mesajını yaz…' }],
          onSend: async ({ body, image }) => {
            await api(`/tickets/${id}/messages`, { method: 'POST', body: { body, image } });
            await draw();
            loadList();
          },
        }));
      }
    };
    await draw();
    poll = setInterval(() => { if (!document.hidden) draw(); }, 7000);
  }

  await loadList();
  render();
})();
