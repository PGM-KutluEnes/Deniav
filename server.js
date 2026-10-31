// DeniaV web sitesi: ana sayfa, Discord girisi, basvurular, destek ve yetkili paneli.
const path = require('path');
const express = require('express');
const config = require('./src/config');
const db = require('./src/db');
const auth = require('./src/auth');
const api = require('./src/api');
const { HttpError, rateLimit, sameOrigin, UPLOAD_DIR } = require('./src/util');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});

// Metin cevaplari (html/js/css/json) gzip ile; resimler zaten sikistirilmis, dokunulmaz.
app.use(require('compression')());
app.use(express.json({ limit: '9mb' }));
app.use(auth.loadUser);
app.use('/auth', sameOrigin, auth.router);
// Oyun sunucusundan gelen canli konumlar (tarayici degil; kendi anahtar kontrolu var).
app.use('/api/game', require('./src/live').router);
// Oyuncu izleme: saniyede birkac kare istegi oldugu icin genel hiz sinirinin disinda, kendi yetki kontrolu var.
app.use('/api/staff/watch', require('./src/live').watch);
// Giris ekrani medya yukleme: ham dosya (JSON degil), kendi yetki ve kaynak kontrolu var.
app.use('/api/staff/loadscreen/media', require('./src/loadscreen').media);
app.use('/api', sameOrigin, rateLimit(40), api.router, require('./src/loadscreen').router);
app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Bulunamadı.')));

const pub = path.join(__dirname, 'public');
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', immutable: true }));
app.use('/img', express.static(path.join(pub, 'img'), { maxAge: '7d' }));
// Envanter esya resimleri dogrudan ox_inventory'den (oyuncu detay sayfasi).
app.use('/esya', express.static(require('./src/game').ITEM_IMG_DIR, { maxAge: '7d', index: false, dotfiles: 'deny' }));
// Kiyafet esyalarinin fotograflari (DeniaV-clothing foto_inv, /kiyafetfoto ile cekilenler).
app.use('/kiyafet', express.static(require('./src/game').CLOTH_IMG_DIR, { maxAge: '7d', index: false, dotfiles: 'deny' }));
// Sayfalar acilista okunur; js/css adreslerine surum eklenir ki guncelleme sonrasi
// tarayici eski dosyayi kullanmasin.
const fs = require('fs');
const BUILD = Date.now().toString(36);
const pages = {};
const html = (file) => (pages[file] ||= fs.readFileSync(path.join(pub, file), 'utf8')
  .replace(/(href|src)="(\/(?:css|js)\/[^"?]+)"/g, `$1="$2?v=${BUILD}"`));
const page = (file) => (_req, res) => res.type('html').set('Cache-Control', 'no-cache').send(html(file));
for (const f of fs.readdirSync(pub).filter((n) => n.endsWith('.html'))) {
  const name = f.replace(/\.html$/, '');
  app.get(name === 'index' ? ['/', '/index.html'] : [`/${name}`, `/${f}`], page(f));
}
app.use(express.static(pub, { index: false, maxAge: '30d' }));

// Temiz adresler: /basvuru/lspd, /destek/12, /panel/ems ...
app.get('/basvuru/:dept', page('basvuru.html'));
app.get('/destek/:id', page('destek.html'));
app.get('/panel/*', page('panel.html'));

app.use((_req, res) => res.status(404).type('html').send(html('index.html')));

app.use((err, req, res, _next) => {
  const status = err.status || (err.type === 'entity.too.large' ? 413 : 500);
  if (status >= 500) {
    console.error('[hata]', req.method, req.url, err);
    require('./src/alerts').send(`500:${req.path}:${String(err.message).slice(0, 60)}`, `Sitede hata: ${req.method} ${req.path}`, '```' + String(err.stack || err).slice(0, 1500) + '```');
  }
  const message = status === 413 ? 'Dosya çok büyük.' : status >= 500 ? 'Sunucuda bir hata oldu.' : err.message;
  res.status(status).json({ error: message, ...(err.extra || {}) });
});

db.init()
  .then(() => require('./src/access').loadTabRoles())
  .then(() => require('./src/economy').start())
  .then(() => { require('./src/alerts').start(); require('./src/backup').start(); })
  .then(() => {
    app.listen(config.port, config.host, () => {
      console.log(`[deniav-web] ${config.baseUrl} (port ${config.port})`);
      const miss = config.missingOAuth();
      if (miss.length) console.warn(`[deniav-web] Discord girisi icin eksik .env: ${miss.join(', ')}`);
      if (config.devLogin) console.warn('[deniav-web] DEV_LOGIN acik: yayinda kapat!');
    });
  })
  .catch((e) => {
    console.error('[deniav-web] veritabanina baglanilamadi:', e.message);
    process.exit(1);
  });
