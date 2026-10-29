// Butun sayfalarin ortak parcalari: API, ust cubuk, alt bilgi, bildirim, modal.
// Kullanicidan gelen her metin textContent ile basilir (h() yardimcisi), innerHTML'e girmez.
(() => {
  const P = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const icons = {
    discord: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.3 4.4A19.6 19.6 0 0 0 15.4 3l-.6 1.3a18 18 0 0 0-5.6 0L8.6 3a19.5 19.5 0 0 0-4.9 1.5C.6 9.1-.3 13.6.1 18a19.8 19.8 0 0 0 6 3l1.3-2a12.7 12.7 0 0 1-2-1l.5-.4a14 14 0 0 0 12.2 0l.5.4-2 1 1.3 2a19.7 19.7 0 0 0 6-3c.5-5.1-.8-9.6-3.6-13.6ZM8 15.3c-1.2 0-2.2-1.1-2.2-2.4S6.8 10.5 8 10.5s2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z"/></svg>',
    pause: P('M7 5h3.5v14H7V5Zm6.5 0H17v14h-3.5V5Z'),
    play: P('M8 5.5v13a1 1 0 0 0 1.5.9l10.3-6.5a1 1 0 0 0 0-1.8L9.5 4.6A1 1 0 0 0 8 5.5Z'),
    eye: P('M12 5C6.5 5 2.7 9.4 1.5 12c1.2 2.6 5 7 10.5 7s9.3-4.4 10.5-7C21.3 9.4 17.5 5 12 5Zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm0-2.2a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6Z'),
    user: P('M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm0 2c-4.4 0-8 2.5-8 5.5V21h16v-1.5c0-3-3.6-5.5-8-5.5Z'),
    chat: P('M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2Z'),
    shield: P('M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3Z'),
    logout: P('M10 17v-3H3v-4h7V7l5 5-5 5Zm9 4h-7v-2h7V5h-7V3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2Z'),
    image: P('M21 19V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2ZM8.5 13.5l2.5 3 3.5-4.5 4.5 6H5l3.5-4.5Z'),
    send: P('M3 20.5 21 12 3 3.5v6.6L15 12 3 13.9v6.6Z'),
    chevron: P('M9 6l6 6-6 6-1.4-1.4L12.2 12 7.6 7.4 9 6Z'),
    back: P('M15 6 9 12l6 6 1.4-1.4L11.8 12l4.6-4.6L15 6Z'),
    plus: P('M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6V5Z'),
    check: P('M9.5 16.2 5.3 12l-1.4 1.4 5.6 5.6L20.7 7.8l-1.4-1.4-9.8 9.8Z'),
    x: P('M18.3 7.1 16.9 5.7 12 10.6 7.1 5.7 5.7 7.1l4.9 4.9-4.9 4.9 1.4 1.4 4.9-4.9 4.9 4.9 1.4-1.4-4.9-4.9 4.9-4.9Z'),
    mic: P('M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11h-2Z'),
    clock: P('M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 10.4 3.5 2.1-.8 1.3L11 13V7h2v5.4Z'),
    note: P('M5 3h10l4 4v14H5V3Zm9 1.5V8h3.5L14 4.5ZM8 12h8v-1.5H8V12Zm0 3.5h8V14H8v1.5Zm0 3.5h5v-1.5H8V19Z'),
    police: P('M12 1.5 3.5 4.8v5.7c0 5.4 3.6 10.3 8.5 12 4.9-1.7 8.5-6.6 8.5-12V4.8L12 1.5Zm0 5 1.4 2.9 3.2.5-2.3 2.2.5 3.2L12 13.8l-2.8 1.5.5-3.2-2.3-2.2 3.2-.5L12 6.5Z'),
    star: P('M12 2.5 14.8 8.6 21.5 9.3 16.4 13.7 17.9 20.3 12 16.9 6.1 20.3 7.6 13.7 2.5 9.3 9.2 8.6 12 2.5Z'),
    menu: P('M4 6h16v2H4V6Zm0 5h16v2H4v-2Zm0 5h16v2H4v-2Z'),
    medic: P('M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7V3Z'),
  };

  const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v; // yalnizca sabit (bizim yazdigimiz) icerik icin
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  };
  const icon = (name) => { const s = document.createElement('span'); s.style.display = 'contents'; s.innerHTML = icons[name] || ''; return s; };

  async function api(path, { method = 'GET', body } = {}) {
    const res = await fetch(`/api${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || 'Bir şeyler ters gitti.');
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  let sessionP;
  const session = () => (sessionP ||= api('/session').catch(() => ({ user: null, connect: '' })));
  const loginUrl = (next = location.pathname === '/' ? '/destek' : location.pathname + location.search) => `/auth/login?next=${encodeURIComponent(next)}`;

  async function logout() {
    await fetch('/auth/logout', { method: 'POST', credentials: 'same-origin' });
    location.href = '/';
  }

  // ── bildirim ──
  let toastBox;
  function toast(msg, type = '', title = '') {
    toastBox ||= document.body.appendChild(h('div', { class: 'toasts', 'aria-live': 'polite' }));
    const t = h('div', { class: `toast ${type}` }, h('div', null, title && h('b', null, title), msg));
    toastBox.append(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, type === 'err' ? 6000 : 4000);
  }

  // ── modal: ESC / disari tiklama kapatir; kapat dugmesi yok ──
  function modal(content, { onClose, wide } = {}) {
    const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', style: wide ? { width: 'min(720px, 100%)' } : null }, content);
    const bg = h('div', { class: 'modal-bg' }, box);
    const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; onClose?.(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    document.body.append(bg);
    return close;
  }

  // ── zaman ──
  const rtf = new Intl.RelativeTimeFormat('tr', { numeric: 'auto' });
  function ago(d) {
    const s = (new Date(d).getTime() - Date.now()) / 1000;
    const steps = [[60, 'second'], [3600, 'minute', 60], [86400, 'hour', 3600], [604800, 'day', 86400], [2629800, 'week', 604800], [31557600, 'month', 2629800], [Infinity, 'year', 31557600]];
    for (const [lim, unit, div = 1] of steps) if (Math.abs(s) < lim) return Math.abs(s) < 45 && unit === 'second' ? 'az önce' : rtf.format(Math.round(s / div), unit);
    return '';
  }
  const fmt = (d, opts = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) => new Date(d).toLocaleString('tr-TR', opts);
  const fmtDay = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

  // ── gorsel: buyukse tarayicida kucultulur (sunucu siniri 6 MB) ──
  function readImage(file) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return reject(new Error('PNG, JPG, WEBP ya da GIF seç.'));
      const fr = new FileReader();
      fr.onerror = () => reject(new Error('Görsel okunamadı.'));
      fr.onload = () => {
        const url = fr.result;
        if (file.type === 'image/gif') return file.size > 5.5e6 ? reject(new Error('GIF en fazla 5.5 MB olabilir.')) : resolve(url);
        const img = new Image();
        img.onload = () => {
          const max = 1920;
          if (file.size < 1.5e6 && img.width <= max && img.height <= max) return resolve(url);
          const k = Math.min(1, max / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * k);
          c.height = Math.round(img.height * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/webp', 0.86));
        };
        img.onerror = () => reject(new Error('Görsel okunamadı.'));
        img.src = url;
      };
      fr.readAsDataURL(file);
    });
  }

  // Bir alana gorsel ekleme: sec, yapistir ya da surukle. getImage() dataURL dondurur.
  function imageAttach(zone, previewHost) {
    let data = null;
    const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true });
    const render = () => {
      previewHost.replaceChildren();
      if (!data) return;
      previewHost.append(h('div', { class: 'attach-prev' },
        h('img', { src: data, alt: '' }),
        h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => { data = null; render(); } }, 'Görseli kaldır')));
    };
    const take = async (f) => { try { data = await readImage(f); render(); } catch (e) { toast(e.message, 'err'); } };
    file.addEventListener('change', () => { if (file.files[0]) take(file.files[0]); file.value = ''; });
    zone.addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])][0]; if (f) { e.preventDefault(); take(f); } });
    zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('drag'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag'));
    zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('drag'); const f = e.dataTransfer.files[0]; if (f) take(f); });
    zone.append(file);
    return { pick: () => file.click(), get: () => data, clear: () => { data = null; render(); } };
  }

  // ── ust cubuk ──
  async function header({ clear = false, nav = null, active = '' } = {}) {
    const host = document.getElementById('top');
    const { user, devLogin } = await session();
    // Panel kendi sekmelerini verir (hep acik). Diger sayfalarda menu bir butonun arkasinda:
    // giris yapana basvuru/destek/hesap, herkese kurallar. Aydinlatma metni altta (footer).
    const toggled = !nav;
    if (!nav) {
      const p = location.pathname;
      const legal = [{ key: 'kurallar', label: 'Kurallar', href: '/kurallar' }];
      nav = !user ? legal : !user.whitelisted ? [
        { key: 'whitelist', label: 'Whitelist Başvurusu', href: '/basvuru/whitelist' },
        { key: 'hesabim', label: 'Hesabım', href: '/hesabim' },
      ] : [
        { key: 'basvuru', label: 'Başvurular', href: '/basvuru' },
        { key: 'destek', label: 'Destek', href: '/destek' },
        { key: 'hesabim', label: 'Hesabım', href: '/hesabim' },
        user.staff && { key: 'panel', label: 'Yetkili Paneli', href: '/panel' },
      ].filter(Boolean);
      if (user) nav = [...nav, ...legal];
      active = nav.find((n) => p.startsWith(n.href))?.key || '';
    }
    const right = h('div', { class: 'top-right' });
    // Ilk ziyarette giris davetiyesi; o gosterildiyse guncelleme pop-up'i bir sonraki ziyarete kalir.
    if (!(!user && welcome())) popup();

    if (user) {
      const menu = h('div', { class: 'menu', hidden: true },
        h('a', { href: '/hesabim' }, icon('user'), 'Hesabım'),
        h('a', { href: '/basvuru' }, icon('note'), 'Başvurular'),
        h('a', { href: '/destek' }, icon('chat'), 'Destek talepleri'),
        user.staff && h('a', { href: '/panel' }, icon('shield'), 'Yetkili paneli'),
        h('hr'),
        h('button', { onclick: logout }, icon('logout'), 'Çıkış yap'));
      const chip = h('div', { class: 'user-chip' },
        h('button', { 'aria-haspopup': 'menu', onclick: (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; } },
          h('img', { class: 'avatar', src: user.avatar, alt: '' }), h('span', { class: 'nm' }, user.name)),
        menu);
      document.addEventListener('click', () => { menu.hidden = true; });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') menu.hidden = true; });
      right.append(chip);
    } else {
      if (devLogin) right.append(h('a', { class: 'btn btn-amber btn-sm', href: loginUrl().replace('/auth/login', '/auth/dev') }, 'Test girişi'));
      right.append(h('a', { class: 'btn btn-discord btn-sm', href: loginUrl() }, icon('discord'), 'Giriş Yap'));
    }

    let navEl = nav && h('nav', { class: 'topnav' }, nav.map((n, i) =>
      h('a', { href: n.href, class: n.key === active ? 'on' : null, 'data-key': n.key, style: `--i:${i}` }, n.label, n.badge ? h('span', { class: 'badge brand' }, n.badge) : null)));
    if (toggled && navEl) {
      // Menu butonu: tiklayinca baglantilar sirayla kayarak acilir; disari tiklayinca / ESC ile kapanir.
      const wrap = h('div', { class: 'navmenu' });
      const btn = h('button', { type: 'button', class: 'navmenu-btn', 'aria-expanded': 'false', 'aria-label': 'Menü' },
        h('span', { class: 'nm-ico' }, icon('menu'), icon('x')), h('span', { class: 'nm-txt' }, 'Menü'));
      const set = (open) => { wrap.classList.toggle('open', open); btn.setAttribute('aria-expanded', String(open)); };
      btn.addEventListener('click', (e) => { e.stopPropagation(); set(!wrap.classList.contains('open')); });
      navEl.addEventListener('click', (e) => e.stopPropagation());
      document.addEventListener('click', () => set(false));
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
      wrap.append(btn, navEl);
      navEl = wrap;
    }

    host.className = `topbar${clear ? ' clear' : ''}`;
    host.replaceChildren(
      h('a', { class: 'brand', href: '/' }, h('img', { src: '/img/logo.webp', alt: 'DeniaV' }), h('span', null, 'DENIAV ', h('b', null, 'ROLEPLAY'))),
      navEl || '', right);
    return user;
  }

  async function popup() {
    let data;
    try { data = await api('/updates'); } catch { return; }
    const p = data.popup;
    if (!p) return;
    let seen = null;
    try { seen = localStorage.getItem('dv_popup_seen'); } catch { /* gizli pencere */ }
    const key = `${p.id}:${p.created_at}`;
    if (key === seen) return;
    // Ayni seferde yayinlanan satirlar birlikte gosterilir.
    const batch = data.updates.filter((u) => u.author_name === p.author_name && Math.abs(new Date(u.created_at) - new Date(p.created_at)) < 5000).sort((a, b) => a.id - b.id);
    const item = (u) => h('li', null, h('div', { class: 'upd-item' }, h('p', null, u.body), u.image && h('img', { src: u.image, alt: '' })));
    const close = modal(h('div', { class: 'popup' },
      h('h2', null, 'Önemli Güncelleme'),
      h('p', { class: 'sub' }, 'Şehre girmeden önce okumanı istiyoruz.'),
      h('div', { class: 'popup-body sunken' }, h('ul', null, batch.map(item))),
      h('div', { class: 'modal-actions' }, h('button', { class: 'btn btn-light', onclick: () => close() }, 'Okudum'))),
    { onClose: () => { try { localStorage.setItem('dv_popup_seen', key); } catch { /* */ } } });
  }

  // Kurallar ust menude; altta (sag alt) yalnizca aydinlatma metni.
  async function footer(host = document.getElementById('foot')) {
    if (!host) return;
    host.className = 'footer';
    host.replaceChildren(h('a', { href: '/aydinlatma' }, 'Aydınlatma Metni'));
  }

  // Ilk ziyaret: Discord ile giris davetiyesi. Bir kez gosterilir (tarayicida hatirlanir).
  function welcome() {
    try { if (localStorage.getItem('dv_welcome_seen')) return false; } catch { return false; }
    const seen = () => { try { localStorage.setItem('dv_welcome_seen', String(Date.now())); } catch { /* */ } };
    seen();
    const close = modal(h('div', { class: 'welcome' },
      h('img', { class: 'welcome-logo', src: '/img/logo.webp', alt: 'DeniaV' }),
      h('h2', null, 'DeniaV Roleplay\'e hoş geldin'),
      h('p', { class: 'sub' }, 'Sunucumuzda oynayabilmek ve whitelist alabilmek için Discord hesabınla giriş yapman gerekiyor.'),
      h('ul', { class: 'welcome-list' },
        h('li', null, icon('note'), 'Whitelist başvurunu doldur, sonucunu buradan takip et'),
        h('li', null, icon('chat'), 'Bir sorunun olursa destek talebi aç'),
        h('li', null, icon('star'), 'LSPD, BCSO ve EMS başvurularına katıl')),
      h('div', { class: 'modal-actions welcome-actions' },
        h('a', { class: 'btn btn-discord', href: loginUrl('/basvuru/whitelist') }, icon('discord'), 'Discord ile giriş yap'),
        h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => close() }, 'Şimdilik göz at'))));
    return true;
  }

  // Giris gerektiren sayfalarda gosterilen kart.
  const loginCard = (text) => h('div', { class: 'card pad gate' },
    h('div', { class: 'gate-ico' }, icon('discord')),
    h('h2', null, 'Önce giriş yap'),
    h('p', { class: 'muted' }, text || 'Bu sayfayı kullanmak için Discord hesabınla giriş yapmalısın. Sunucumuzda Whitelist rolün olması gerekiyor.'),
    h('a', { class: 'btn btn-discord', href: loginUrl() }, icon('discord'), 'Discord ile giriş yap'));

  const STATUS = { pending: 'Bekleyen', interview: 'Mülakat', revision: 'Düzenlemede', approved: 'Onaylandı', rejected: 'Reddedildi', waiting: 'Yanıt bekliyor', answered: 'Yanıtlandı', closed: 'Çözüldü' };
  const tag = (status, text) => h('span', { class: `tag ${status}` }, text || STATUS[status] || status);

  window.DV = { api, session, header, footer, toast, modal, h, icon, icons, ago, fmt, fmtDay, loginUrl, loginCard, imageAttach, tag, STATUS, logout };
})();
