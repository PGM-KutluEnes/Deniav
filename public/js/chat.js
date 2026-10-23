// Destek sohbeti: oyuncu sayfasi ve yetkili paneli ortak kullanir.
(() => {
  const { h, icon, fmt, imageAttach, toast } = DV;

  function zoom(src) {
    DV.modal(h('img', { src, alt: '', style: { width: '100%', borderRadius: '12px' } }), { wide: true });
  }

  // Ilk mesaj "Konu / Mesaj" kutusu olarak, gerisi baloncuk olarak cizilir.
  function messages(list, { viewerId, staffView, category }) {
    const [first, ...rest] = list;
    const out = [];
    if (first) {
      out.push(h('dl', { class: 'opener sunken' },
        h('dt', null, 'Konu türü'), h('dd', null, category || '-'),
        h('dt', null, 'Mesaj'), h('dd', null, first.body),
        first.image && h('img', { src: first.image, alt: '', onclick: () => zoom(first.image) })));
    }
    for (const m of rest) {
      const mine = m.authorId === viewerId;
      const who = m.internal ? `Yetkili notu · ${m.author}`
        : m.staff ? (staffView ? m.author : `${m.author} · DeniaV Destek`) : m.author;
      out.push(h('div', { class: `msg${mine ? ' mine' : ''}${m.staff && !m.internal ? ' staff' : ''}${m.internal ? ' internal' : ''}` },
        h('span', { class: 'who' }, `${who} · ${fmt(m.created_at)}`),
        h('div', { class: 'bubble' },
          m.body,
          m.image && h('img', { src: m.image, alt: '', onclick: () => zoom(m.image) }))));
    }
    return out;
  }

  // Mesaj kutusu. modes: [{key, label, placeholder, cls}] ; onSend({mode, body, image}) -> Promise
  function composer({ modes, onSend }) {
    let mode = modes[0];
    const ta = h('textarea', { rows: 1, placeholder: mode.placeholder, maxlength: 4000 });
    const prev = h('div');
    const box = h('div', { class: 'composer' });
    const att = imageAttach(box, prev);
    const send = h('button', { class: 'btn btn-primary btn-icon', type: 'button', title: 'Gönder', 'aria-label': 'Gönder' }, icon('send'));
    const pickBtn = h('button', { class: 'btn btn-ghost btn-icon', type: 'button', title: 'Görsel ekle', 'aria-label': 'Görsel ekle', onclick: () => att.pick() }, icon('image'));
    const modeBar = modes.length > 1 && h('div', { class: 'composer-modes' }, modes.map((m) => {
      const b = h('button', { type: 'button', class: `${m === mode ? 'on' : ''} ${m.cls || ''}`, onclick: () => {
        mode = m;
        modeBar.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
        ta.placeholder = m.placeholder;
        box.classList.toggle('note-mode', m.key === 'note');
        ta.focus();
      } }, m.label);
      return b;
    }));
    const grow = () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 220)}px`; };
    ta.addEventListener('input', grow);
    async function go() {
      const body = ta.value.trim();
      const image = att.get();
      if (!body && !image) return;
      send.disabled = true;
      try {
        await onSend({ mode: mode.key, body, image });
        ta.value = '';
        att.clear();
        grow();
      } catch (e) {
        toast(e.message, 'err');
      } finally {
        send.disabled = false;
        ta.focus();
      }
    }
    send.addEventListener('click', go);
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } });
    box.append(modeBar || '', h('div', { class: 'composer-row' }, pickBtn, ta, send), prev);
    return box;
  }

  DV.chat = { messages, composer, zoom };
})();
