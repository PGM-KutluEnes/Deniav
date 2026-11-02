(async () => {
  const { h, api, icon, toast, tag, fmt, modal } = DV;
  const app = document.getElementById('app');
  const DEPTS = ['whitelist', 'lspd', 'bcso', 'ems'];
  const ICON = { whitelist: 'user', lspd: 'police', bcso: 'star', ems: 'medic' };
  const dept = location.pathname.split('/')[2] || '';
  const user = await DV.header();
  DV.footer();

  if (!DEPTS.includes(dept)) return chooser();

  const data = await api(`/forms/${dept}`).catch((e) => ({ error: e.message }));
  if (data.error) { app.replaceChildren(h('div', { class: 'empty' }, data.error)); return; }
  const { form } = data;
  document.title = `${form.short} Başvurusu · DeniaV Roleplay`;
  document.documentElement.style.setProperty('--accent', form.accent);

  const side = h('aside', { class: 'apply-side' },
    h('div', { class: 'card pad', style: { '--accent': form.accent } },
      h('div', { class: 'dept-ico' }, icon(ICON[dept])),
      h('h1', null, `${form.short} Başvurusu`),
      h('p', { class: 'full' }, form.name),
      h('p', { class: 'tl' }, form.tagline)));
  const main = h('div');
  app.replaceChildren(h('div', { class: 'apply' }, side, main));

  if (!user) {
    main.append(DV.loginCard(form.public
      ? 'Whitelist başvurusu yapmak için Discord hesabınla giriş yap. Discord sunucumuzda olman yeterli.'
      : `${form.short} başvurusu yapmak için Discord hesabınla giriş yapmalısın. Sunucumuzda Whitelist rolün olması gerekiyor.`));
    return;
  }

  // Birim basvurulari icin once whitelist.
  if (!form.public && !user.whitelisted) {
    main.append(h('div', { class: 'card state-card big' },
      h('div', { class: 'state-ico', style: { color: 'var(--brand)' } }, icon('user')),
      h('h3', null, 'Önce whitelist başvurusu'),
      h('p', null, `${form.short} başvurusu yapabilmek için whitelist başvurunun onaylanmış olması gerekiyor.`),
      h('div', { style: { marginTop: '22px' } }, h('a', { class: 'btn btn-primary', href: '/basvuru/whitelist' }, 'Whitelist başvurusu yap'))));
    return;
  }

  const { last, canApply, waitUntil, already, blocked, rejects } = data;
  // Yetkili "duzenleme iste" dediyse ayni basvuru eski cevaplarla acilir, duzeltip tekrar gonderilir.
  const editing = last && last.status === 'revision';

  if (already) {
    main.append(h('div', { class: 'card state-card big' },
      h('div', { class: 'state-ico', style: { color: 'var(--green)' } }, icon('check')),
      h('h3', null, 'Whitelist rolün zaten var'),
      h('p', null, 'Şehre girebilirsin. Birim başvuruları için Başvurular sayfasına göz at.'),
      h('div', { style: { marginTop: '22px' } }, h('a', { class: 'btn btn-ghost', href: '/basvuru' }, 'Başvurular'))));
    return;
  }

  // Son basvurunun durumu
  if (last && !canApply && !editing) {
    const s = {
      pending: ['clock', 'Başvurun inceleniyor', `Başvurunu ${fmt(last.created_at)} tarihinde gönderdin. ${form.short} yönetimi inceleyince sonucu burada ve Discord'da göreceksin.`],
      interview: ['mic', 'Mülakata çağrıldın', 'Başvurun ön değerlendirmeden geçti. Yetkililer mülakat için seninle Discord üzerinden iletişime geçecek.'],
      approved: ['check', 'Başvurun onaylandı', form.public ? 'Tebrikler! Whitelist rolün verildi, artık şehre girebilirsin.' : `Tebrikler, ${form.name} ekibine kabul edildin.`],
      rejected: ['x', 'Başvurun reddedildi', blocked
        ? `Bu birime ${rejects} kez başvurup reddedildin. Yönetim yeniden şans vermedikçe tekrar başvuru yapamazsın.`
        : waitUntil ? `${fmt(waitUntil, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} tarihinden sonra yeniden başvurabilirsin.` : ''],
    }[last.status];
    main.append(h('div', { class: 'card state-card big' },
      h('div', { class: 'state-ico', style: { color: { pending: 'var(--amber)', interview: 'var(--blue)', approved: 'var(--green)', rejected: 'var(--red)' }[last.status] } }, icon(s[0])),
      h('h3', null, s[1]),
      tag(last.status),
      h('p', null, s[2]),
      last.status === 'rejected' && last.reason && h('div', { class: 'reason' }, h('b', null, 'Ret sebebi'), h('p', null, last.reason)),
      h('div', { style: { marginTop: '22px' } }, h('a', { class: 'btn btn-ghost', href: '/hesabim' }, 'Başvurularıma git'))));
    return;
  }

  // Onceki ret sebebi (bekleme suresi doldu, yeniden basvurabilir)
  if (last && last.status === 'rejected') {
    main.append(h('div', { class: 'card state-card', style: { marginBottom: '18px' } },
      h('h3', null, icon('note'), 'Önceki başvurun reddedilmişti'),
      h('p', null, 'Yeniden başvurabilirsin. Ret sebebini dikkate alarak cevaplarını güçlendir.'),
      last.reason && h('div', { class: 'reason' }, h('b', null, 'Ret sebebi'), h('p', null, last.reason))));
  }

  // ── form ──
  if (editing) {
    main.append(h('div', { class: 'card state-card revise-card', style: { marginBottom: '18px' } },
      h('h3', null, icon('note'), 'Başvurunda düzeltme istendi'),
      h('p', null, 'Yetkililer başvurunu inceledi ve aşağıdaki notu bıraktı. Cevaplarını düzeltip tekrar gönderebilirsin; başvurun yeniden bekleyenlere alınır.'),
      last.reason && h('div', { class: 'reason revise' }, h('b', null, 'Yetkilinin notu'), h('p', null, last.reason))));
  }

  // Duzenlemede taslak ayri tutulur ve eski cevaplarla baslar.
  const DRAFT = editing ? `dv_draft_${dept}_d${last.id}` : `dv_draft_${dept}`;
  let draft = {};
  if (editing) { try { draft = typeof last.answers === 'string' ? JSON.parse(last.answers) : (last.answers || {}); } catch { /* */ } }
  try { Object.assign(draft, JSON.parse(localStorage.getItem(DRAFT) || '{}')); } catch { /* */ }
  const fieldEls = {};

  const steps = h('ol', { class: 'steps' });
  side.append(h('div', { class: 'card', style: { padding: '12px' } }, steps));

  const sections = form.sections.map((sec, si) => {
    const sid = `bolum-${si + 1}`;
    const link = h('a', { href: `#${sid}` }, h('b', null, si + 1), sec.title);
    steps.append(h('li', null, link));
    const box = h('section', { class: 'form-section' },
      h('h2', { id: sid }, h('small', null, String(si + 1).padStart(2, '0')), sec.title),
      sec.fields.map((f) => field(f)));
    box._link = link;
    box._fields = sec.fields;
    return box;
  });

  function field(f) {
    const val = draft[f.id] ?? '';
    let input;
    const counter = (f.type === 'textarea' && f.min) ? h('span', { class: 'counter' }) : null;
    if (f.type === 'textarea') input = h('textarea', { class: 'input', name: f.id, rows: 5, maxlength: f.max }, val);
    else if (f.type === 'select') input = h('select', { class: 'input', name: f.id }, h('option', { value: '' }, 'Seç…'), f.options.map((o) => h('option', { value: o, selected: o === val }, o)));
    else if (f.type === 'radio') input = h('div', { class: 'choices', role: 'radiogroup' }, f.options.map((o) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: f.id, value: o, checked: o === val }), h('span', null, o))));
    else input = h('input', { class: 'input', name: f.id, type: f.type === 'number' ? 'number' : 'text', value: val, min: f.type === 'number' ? f.min : null, max: f.type === 'number' ? f.max : null, maxlength: f.type === 'text' ? f.max : null, inputmode: f.type === 'number' ? 'numeric' : null, placeholder: f.type === 'number' ? '' : null });
    const err = h('span', { class: 'err', hidden: true });
    const wrap = h(f.type === 'radio' ? 'div' : 'label', { class: 'field' }, h('span', null, f.label, f.required && h('em', null, '*'), counter), input, f.hint && h('small', { class: 'hint' }, f.hint), err);
    fieldEls[f.id] = { f, wrap, input, err, counter };
    const upd = () => {
      if (counter) {
        const n = input.value.trim().length;
        counter.textContent = `${n}${f.max ? ` / ${f.max}` : ''}`;
        counter.classList.toggle('low', n > 0 && n < f.min);
      }
      if (wrap.classList.contains('bad')) { wrap.classList.remove('bad'); err.hidden = true; }
    };
    input.addEventListener('input', () => { upd(); save(); });
    input.addEventListener('change', () => { upd(); save(); });
    upd();
    return wrap;
  }

  const valueOf = ({ f, input }) => (f.type === 'radio' ? (input.querySelector('input:checked')?.value || '') : input.value);

  // Sunucudaki kontrolun aynisi (src/forms.js textProblem/isRequired): "-----" ya da "aaaa" ile doldurulan
  // cevaplar gondermeden once isaretlenir. Asil kontrol sunucuda; ikisini birlikte degistir.
  const meaningful = (v) => v.normalize('NFC').replace(/(.)\1{2,}/gsu, '$1').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  function textProblem(f, v) {
    if ((f.type !== 'textarea' && f.type !== 'text') || !f.min || f.min < 3) return null;
    const m = meaningful(v);
    const letters = (m.match(/\p{L}/gu) || []).length;
    if (f.type === 'text') return letters < 3 ? 'Geçerli bir cevap yaz.' : null;
    const words = m.split(' ').filter((w) => /\p{L}{2,}/u.test(w)).length;
    const distinct = new Set(m.toLocaleLowerCase('tr').replace(/[^\p{L}]/gu, '')).size;
    if (letters < Math.ceil(f.min * 0.75) || words < Math.min(3, Math.ceil(f.min / 6)) || distinct < Math.min(6, Math.ceil(f.min / 3))) {
      return 'Anlamlı bir cevap yaz; işaret, boşluk ya da tekrar eden harflerle doldurulamaz.';
    }
    return null;
  }
  const isRequired = (f) => f.required
    || (!!f.requiredIf && Object.entries(f.requiredIf).every(([k, want]) => fieldEls[k] && valueOf(fieldEls[k]).trim() === want));
  // Alanin hatasi (yoksa null). Bos ve zorunlu degilse sorun yok.
  function problem(f) {
    const v = String(valueOf(fieldEls[f.id])).trim();
    if (!v) return isRequired(f) ? 'Bu alan zorunlu.' : null;
    if (f.type === 'number' || f.options) return null;
    if (f.min && v.length < f.min) return `En az ${f.min} karakter (şu an ${v.length}).`;
    return textProblem(f, v);
  }
  const showErrors = (errors) => {
    let first;
    for (const [id, msg] of Object.entries(errors)) {
      const el = fieldEls[id];
      if (!el) continue;
      el.wrap.classList.add('bad');
      el.err.textContent = msg;
      el.err.hidden = false;
      first ||= el.wrap;
    }
    first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  let saveT;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      const out = {};
      for (const [id, el] of Object.entries(fieldEls)) out[id] = valueOf(el);
      try { localStorage.setItem(DRAFT, JSON.stringify(out)); } catch { /* */ }
      markSteps();
    }, 300);
  }
  function markSteps() {
    for (const s of sections) {
      const ok = s._fields.every((f) => !problem(f));
      s._link.classList.toggle('done', ok);
    }
  }

  const submit = h('button', { class: 'btn btn-primary btn-lg', type: 'submit' }, icon('send'), editing ? 'Düzenlemeyi gönder' : 'Başvuruyu gönder');
  const formEl = h('form', { class: 'card', novalidate: true },
    sections,
    h('div', { class: 'form-foot' },
      h('p', { class: 'muted small' }, `Başvurun ${form.short} yönetimi tarafından incelenir. Sonucu Hesabım sayfasında ve Discord'da görürsün.`),
      submit));
  main.append(formEl);
  markSteps();

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    const answers = {};
    for (const [id, el] of Object.entries(fieldEls)) answers[id] = valueOf(el);
    const local = {};
    for (const { f } of Object.values(fieldEls)) { const p = problem(f); if (p) local[f.id] = p; }
    if (Object.keys(local).length) { showErrors(local); toast('Bazı alanlar eksik ya da hatalı.', 'err'); return; }
    submit.disabled = true;
    try {
      if (editing) await api(`/applications/${dept}/${last.id}`, { method: 'PUT', body: { answers } });
      else await api(`/applications/${dept}`, { method: 'POST', body: { answers } });
      try { localStorage.removeItem(DRAFT); } catch { /* */ }
      modal(h('div', { style: { textAlign: 'center' } },
        h('div', { class: 'state-ico', style: { display: 'inline-grid', placeItems: 'center', width: '60px', height: '60px', borderRadius: '18px', background: 'rgba(61,220,151,.12)', color: 'var(--green)', fontSize: '28px', marginBottom: '12px' } }, icon('check')),
        h('h2', null, editing ? 'Düzenlemen alındı' : 'Başvurun alındı'),
        h('p', { class: 'sub' }, `${form.short} yönetimi başvurunu inceleyecek. Sonucu Hesabım sayfasından takip edebilirsin.`),
        h('div', { class: 'modal-actions' }, h('a', { class: 'btn btn-light', href: '/hesabim' }, 'Başvurularım'))),
      { onClose: () => location.reload() });
    } catch (err) {
      submit.disabled = false;
      const errors = err.data?.errors;
      if (errors) showErrors(errors);
      toast(err.message, 'err');
    }
  });

  // ── birim secimi ──
  async function chooser() {
    document.title = 'Başvurular · DeniaV Roleplay';
    // Whitelist'i olmayana sadece whitelist karti, olana sadece birimler.
    const show = DEPTS.filter((d) => (user && !user.whitelisted ? d === 'whitelist' : d !== 'whitelist'));
    const all = await Promise.all(show.map((d) => api(`/forms/${d}`).catch(() => null)));
    app.replaceChildren(
      h('div', { class: 'page-head' },
        h('span', { class: 'eyebrow' }, 'Meslek başvuruları'),
        h('h1', null, 'Hangi birime katılmak istiyorsun?'),
        h('p', null, 'Başvurular birimlerin kendi yönetimi tarafından incelenir. Her birime aynı anda tek başvurun olabilir.')),
      h('div', { class: 'dept-grid' }, all.map((d, i) => {
        if (!d) return null;
        const f = d.form;
        return h('a', { class: 'card dept-card', href: `/basvuru/${show[i]}`, style: { '--accent': f.accent } },
          d.last && tag(d.last.status),
          h('div', { class: 'dept-ico' }, icon(ICON[show[i]])),
          h('h2', null, f.short),
          h('div', { class: 'full' }, f.name),
          h('p', null, f.tagline),
          h('span', { class: 'go' }, d.last?.status === 'revision' ? 'Düzenle' : d.last && !d.canApply ? 'Durumu gör' : 'Başvur', icon('chevron')));
      })));
  }
})();
