# DeniaV web sitesi — kurulum ve yayına alma

Ana sayfa (Şehre Bağlan + güncelleme şeridi + pop-up), Discord ile giriş (sadece **Whitelist** rolü olanlar),
LSPD / BCSO / EMS başvuruları, destek ticket'ları ve yetkili paneli.

- Klasör: `QBCore_DFFC82.base\deniav-web`
- Çalıştırma: PM2'de **`deniav-web`** (port **3090**) → http://localhost:3090
- Veritabanı: oyunun MariaDB'sinde ayrı **`deniav_web`** veritabanı. Tablolar açılışta kendiliğinden oluşur.
- Yüklenen görseller: `data/uploads/`, loglar: `data/logs/`

## 1. Girişi açmak için tek eksik: Client Secret

`.env` içinde her şey dolu, sadece `DISCORD_CLIENT_SECRET` boş. Site, form botunun Discord uygulamasını
kullanıyor (Client ID `1545491867494256660`).

1. https://discord.com/developers/applications → form botunun uygulaması → **OAuth2**
2. **Client Secret** → *Reset Secret* → kopyala → `.env` içinde `DISCORD_CLIENT_SECRET=` satırına yapıştır
3. Aynı sayfada **Redirects** kısmına ekle:
   - `http://localhost:3090/auth/callback`
   - yayına aldığında: `https://ALAN-ADIN/auth/callback`
4. `pm2 restart deniav-web`

## 2. `.env` değerleri

| Değer | Ne | Şu anki |
|---|---|---|
| `BASE_URL` | Sitenin dışarıdan açıldığı adres (Redirect bundan üretilir) | `http://localhost:3090` |
| `COOKIE_SECURE` | HTTPS arkasında `1` | `0` |
| `SESSION_SECRET` | Rastgele, değiştirilirse herkesin oturumu düşer | üretildi |
| `FIVEM_CONNECT` | Şehre Bağlan → `fivem://connect/...` | `31.58.91.4:30120` |
| `FIVEM_STATUS_URL` | Oyuncu sayısı için | `http://127.0.0.1:30120` |
| `DB_*` | MariaDB bağlantısı | root@127.0.0.1, `deniav_web` |
| `DISCORD_CLIENT_ID` | OAuth uygulaması | form botu |
| `DISCORD_CLIENT_SECRET` | OAuth gizli anahtarı | **BOŞ — sen gir** |
| `DISCORD_BOT_TOKEN` | Rol kontrolü (bot sunucuda olmalı) | form botu |
| `DISCORD_GUILD_ID` | DeniaV Roleplay | `1477461363994394676` |
| `ROLE_WHITELIST` | Siteye girebilenler | Whitelist |
| `ROLE_BLACKLIST` | Asla giremez | BLACKLİST |
| `ROLE_ADMIN` | Her şey + Güncellemeler | Owner … Developer (8 rol) |
| `ROLE_SUPPORT` | Destek ticket'ları | Admin, Super Mod, Moderatör, Head Staff, Staff, Ticket Sorumlusu |
| `ROLE_LSPD_REVIEW` | LSPD başvurularını değerlendirir | LSPD High Command |
| `ROLE_BCSO_REVIEW` | BCSO başvurularını değerlendirir | Sheriff High Command |
| `ROLE_EMS_REVIEW` | EMS başvurularını değerlendirir | Başhekim + LSMS High Command |
| `ROLE_*_MEMBER` + `GRANT_ROLE_ON_APPROVE` | Onayda departman rolünü otomatik ver | açık (`1`) |
| `DM_ON_DECISION` | Mülakat/onay/ret olunca oyuncuya DM | açık (`1`) |
| `REAPPLY_HOURS` | Retten sonra yeniden başvuru bekleme süresi (saat, tüm birimler) | 12 |
| `MAX_REJECTS` | Bir birimde en fazla kaç ret; sonrası sadece yönetici "Tekrar şans ver" ile | 3 |
| `UPDATES_WEBHOOK_URL` | Güncellemeler Discord kanalına da gitsin | boş |
| `DEV_LOGIN` | Sadece yerel test girişi. **Yayında 0** | `0` |

Rol id'leri bot ile sunucunun rol listesinden adlarına göre eşleştirildi. Yanlış eşleşen varsa `.env`'de düzelt, sonra `pm2 restart deniav-web`.
Rol değişiklikleri siteye en geç 3 dakikada yansır; Whitelist rolü alınan oyuncunun oturumu kendiliğinden kapanır.

## 3. Yayın (deniav.com)

Kurulu (19.10.2026): XAMPP Apache önde durur ve isteği siteye iletir.
- Ayar dosyası: `C:\xampp\apache\conf\extra\deniav-web.conf` (httpd.conf'un sonunda `Include` satırı; yedek `httpd.conf.bak-20261019-deniavweb`).
- Sertifikayı Apache'nin **mod_md** modülü Let's Encrypt'ten kendisi alır ve yeniler. Sertifika gelene kadar https **503** döner.
- Site sadece `127.0.0.1:3090`'da dinler; dışarıdan yalnızca Apache üzerinden erişilir.
- `.env`: `BASE_URL=https://deniav.com`, `COOKIE_SECURE=1`, `HOST=127.0.0.1`.

Yayının tamamlanması için:
1. Domain panelinde A kayıtları: `@` ve `www` → `31.58.91.4` (şu an satıcının park IP'lerinde).
2. DNS yayılınca Apache'yi yeniden başlat ki sertifikayı hemen denesin (yönetici komut satırında `net stop Apache2.4`, ardından `net start Apache2.4`). Durum: `C:\xampp\apache\logs\error.log` içindeki `md[deniav.com]` satırları.
3. Discord Developer Portal → OAuth2: Client Secret'ı `.env`'e yaz, Redirects'e `https://deniav.com/auth/callback` ekle.
4. `.env`'de `DEV_LOGIN=0` yap (test girişi; Apache üzerinden gelen isteklerde zaten çalışmaz ama yine de kapat), sonra `pm2 restart deniav-web`.

## 4. Günlük kullanım

- **Başvuru soruları:** `src/forms.js` → düzenle → `pm2 restart deniav-web`. Eski başvurular bozulmaz.
- **Destek konu türleri / hazır ret sebepleri:** `src/api.js` (TICKET_CATEGORIES), `public/js/panel.js` (QUICK_REASONS).
- **Arayüz dosyası değişince** de `pm2 restart deniav-web` (js/css adreslerine sürüm ekleniyor, tarayıcı eskiyi kullanmasın diye).
- Loglar: `pm2 logs deniav-web`

## 5. Kim neyi görür

- Whitelist'li oyuncu: başvuru yapar, ticket açar, Hesabım'da başvuru durumunu ve **ret sebebini** görür.
- Birim yöneticisi (ör. Başhekim → EMS): kendi biriminin başvuruları: Bekleyen / Mülakat / Onaylanan / Reddedilen; mülakata alır, onaylar, reddeder (sebep zorunlu), not ekler.
- Destek ekibi: tüm ticket'lar, yanıt + sadece yetkililerin gördüğü not, üstlen/devral, çözüldü olarak kapat.
- Yönetim: başvurular + destek.
- Güncellemeler sekmesi: sadece `UPDATES_EDITORS` hesapları (özgün19, enesiuss). Her paylaşım oyuncuya siteye ilk girişinde bir kez pop-up olarak çıkar.

## 6. Panel erişimi ve Yetkiler sayfası

- Yetkili panelini varsayılan olarak en yüksek rolü **Staff ve üstü** olanlar görür (`ROLE_STAFF_FLOOR`).
- **Sahipler** (`OWNER_IDS`: özgün19, enesiuss, syb1w) her şeyi görür ve sadece onlar **Yetkiler** sekmesini görür.
- Yetkiler sekmesi: sunucudaki yetki rolleri (`ROLE_TEAM_FLOOR` = DeniaV Team ve üstü + başvuru değerlendiren roller). Role tıklayınca içindeki kişiler; yanındaki düğme **yeşil** = paneli görür, **kırmızı** = göremez. "Varsayılana döndür" elle ayarı siler.
- Staff altındaki biri (ör. LSPD High Command) başvuru değerlendirecekse Yetkiler'den yeşile al.
- Kurallar: /kurallar sayfası; Güncellemeler'e erişen hesaplar panelde **Kurallar** sekmesinden kategori (üstte yan yana sekme) ve başlık+metin bölümleri ekler, sıralar, siler.


## 7. Whitelist, bildirimler, karakterler, işlem kaydı

- **Whitelist başvurusu:** Discord sunucusunda olan herkes giriş yapabilir. Whitelist rolü yoksa sadece `/basvuru/whitelist` ve Hesabım açılır. Onaylanınca bot **Whitelist** rolünü verir. Değerlendiren rol `ROLE_WHITELIST_REVIEW` (Whitelist Yetkili); Staff altında olduğu için Yetkiler'den yeşile alınmalı. Retten sonra 7 gün bekleme. Google Form ve form botu hâlâ açık; site yeterli olunca formu kapatabilirsin.
- **Bildirimler:** yeni ticket / oyuncu yanıtı → `NOTIFY_TICKET_CHANNEL`, yeni başvuru → `NOTIFY_APP_CHANNEL`. Bot şu an sadece `başvuru` ve `başvuru-log` kanallarını görebiliyor; ikisi de başvuru-log'a gidiyor. Ticket'lar ticket-log'a gitsin istersen botun rolüne (DeinaV Whitelist) o kanalda Görüntüle + Mesaj Gönder izni ver ve `NOTIFY_TICKET_CHANNEL=1494816272339304579` yap.
- **Karakterler:** `resources/[script]/DeniaV-weblink` oyuncu girince Discord ↔ license eşleşmesini `deniav_discord_links` tablosuna yazar; site karakterleri QBCore `players` tablosundan okur (`GAME_DB_NAME`). Oyuncu bu resource açıkken en az bir kez girmeli.
- **İşlem kaydı:** panel → Kayıtlar (sadece sahipler). Başvuru kararları/notları, ticket üstlen/kapat/aç, panel izinleri, güncellemeler, kurallar.

## 6. Değişiklik geçmişi (git)

Site klasörü bir git deposudur (23.10.2026'dan beri). `.env` ve `data/` geçmişe girmez.
- Ne değişti: `git log --oneline`
- Bir dosyayı eski hâline döndür: `git checkout <kayit> -- public/js/panel.js`, sonra `pm2 restart deniav-web`
- Değişiklikten sonra kaydet: `git add -A` ve `git commit -m "ne yapıldı"`, sonra GitHub'a yükle: `git push`
- GitHub (özel depo): https://github.com/PGM-KutluEnes/Deniav

## 7. Mülakat odası

- Panelde **Mülakata al** → oyuncuya Discord'da **Mülakat** rolü verilir (`ROLE_INTERVIEW`). Onay / ret / yeniden değerlendirmede rol geri alınır.
- **⏳│ᴍüʟᴀᴋᴀᴛ ᴏᴅᴀsı** sesli kanalı (Kayıt Odaları): sadece Mülakat, Registration Manager ve üstü yetkili rolleri, DeniaV Team ve Whitelist Yetkili görür ve girer. Eski ayar: `_deniav-web-yedek/mulakat-odasi-eski-ayar.json`.
- Odaya biri girince form botu (`discord-form-bot`, `interviewChannelId`) başvuru-log kanalına yazar ve Whitelist Yetkili'yi etiketler. Bot kanalı görebilmeli (kanalda DeinaV Whitelist rolüne Görüntüle izni var).

## 8. Veritabanı yedeği

- Her gece **05:00**'te oyun veritabanı (`GAME_DB_NAME`) ve site veritabanı `QBCore_DFFC82.base\_db-yedek\` klasörüne `.sql.gz` olarak yedeklenir, **14 günden eskiler silinir** (`src/backup.js`). Bilgisayar 05:00'te kapalıysa site açılınca yedek alır.
- Sonuç 🚨・sistem-log kanalına yazılır (alındı / alınamadı).
- **Geri yükleme** (önce oyun sunucusunu kapat!): yedeği aç (7-Zip ile `.sql`), sonra yönetici komut satırında
  `C:\xampp\mysql\bin\mysql.exe -u root -p qbcore_dffc82 < qbcore_dffc82_TARIH.sql`
- Yedekler aynı bilgisayarda durur; bilgisayar arızasına karşı ara sıra bir kopyasını başka yere (Drive, USB) al.

## 9. Sistem bildirimleri

🚨・sistem-log kanalına (`ALERT_CHANNEL`, `src/alerts.js`): sitede hata, siteyi çökerten hata, PM2'de çalışmayan ya da 10 dk'da 3+ kez çöken her bot, 3 dk yanıt vermeyen oyun sunucusu, sunucu açıkken 5 dk konum göndermeyen DeniaV-weblink ve gece yedeği. Aynı bildirim 10 dk içinde tekrar gelmez.

## 10. Giriş ekranı (yükleme ekranı)

- Panel → **Giriş Ekranı** (sadece sahipler): müzik, arka plan fotoğrafları ya da video, ipuçları. Kaydedince bir sonraki girişte görünür.
- DeniaV-loading açılırken `https://deniav.com/api/loadscreen`'den okur (`web/config.js` → `uzak`); site 2,5 sn'de cevap vermezse resource içindeki dosyalar kullanılır.
- Yüklenen dosyalar `data/uploads/loading/`. Sınırlar: müzik 15 MB, fotoğraf 8 MB, video 80 MB.
- Güncellemeler, Kurallar ve Giriş Ekranı sekmelerini yalnızca `OWNER_IDS` görür.

## 11. Oyuncu izleme (İzle)

- Panel → Oyuncular: haritadaki listede göz düğmesi, harita kutucuğunda **İzle →**, karakter listesinde ve karakter detayında **İzle** (sadece oyundaki oyuncular). Adres: `/panel/oyuncular/izle/<CID>`.
- Oyuncunun oyun ekranı 854x480 gelir (ses yok): büyük ekranda 15, küçük ekranda 10 kare/sn. Oyuncunun interneti yetmezse kendiliğinden düşer (en fazla 2 kare yolda; tıkanınca aralık uzar). Panel aynı anda iki sonraki kareyi ister, kareler arasında siteye gidip gelme beklenmez. Oyuncunun oyunu (`DeniaV-weblink/ui/izle.html`) ekranı GPU'da küçültüp karelere çevirir, `izle.lua` üzerinden siteye iletilir; akış gelmezse screenshot-basic ile yavaş yedek. `src/live.js` kareleri sadece bellekte tutar. Sayfa kapanınca 8 sn içinde kare alma durur.
- Oyuncular sekmesini görebilen herkes izleyebilir. Her izleme Kayıtlar'a yazılır (filtre: İzlemeler).
- Kalite ve hız: hız `izle.lua` → `HIZLI` / `NORMAL`, netlik `ui/izle.html` → `KALITE` ve canvas boyutu. Yükseltmek oyuncunun internetini daha çok kullanır.
