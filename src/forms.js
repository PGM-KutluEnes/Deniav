// Basvuru formlari. Soru eklemek/cikarmak icin sadece burayi duzenle ve siteyi
// yeniden baslat; eski basvurular kendi cevaplariyla saklanir, bozulmaz.
//
// Alan: { id, label, type: text|number|textarea|select|radio, required, requiredIf, min, max, options, hint }
// requiredIf: { alanId: 'deger' } -> o alan o degerdeyse bu alan da zorunlu (orn. ban "Evet" ise detay).
// textarea'da min/max karakter sayisi, number'da deger araligidir.

const common = {
  title: 'Kişisel Bilgiler',
  fields: [
    { id: 'ic_name', label: 'Karakterinin adı ve soyadı', type: 'text', required: true, min: 3, max: 48, hint: 'Oyundaki karakterin, örn. Mike Zavala' },
    { id: 'ic_age', label: 'Karakterinin yaşı', type: 'number', required: true, min: 18, max: 80 },
    { id: 'ooc_age', label: 'Gerçek yaşın', type: 'number', required: true, min: 13, max: 99 },
    { id: 'hours', label: 'Haftalık aktif olabileceğin saatler', type: 'text', required: true, min: 1, max: 120, hint: 'Düz yazabilirsin, örn. 13 ya da 20-01' },
    { id: 'mic', label: 'Kaliteli bir mikrofonun var mı?', type: 'radio', required: true, options: ['Evet', 'Hayır'] },
  ],
};

const experience = (dept) => ({
  title: 'Deneyim',
  fields: [
    { id: 'rp_exp', label: 'Roleplay deneyimin', type: 'select', required: true, options: ['6 aydan az', '6 ay - 1 yıl', '1 - 2 yıl', '2 yıldan fazla'] },
    { id: 'prev_dept', label: `Daha önce başka sunucularda ${dept} ya da benzeri bir birimde bulundun mu? Nerede, ne kadar?`, type: 'textarea', required: true, min: 20, max: 800 },
    { id: 'why', label: 'Neden bu birime katılmak istiyorsun?', type: 'textarea', required: true, min: 20, max: 2000, hint: 'Karakterinin bakış açısından anlatabilirsin.' },
  ],
});

const forms = {
  // Whitelist: Whitelist rolu olmayanlar da girer (public). Onaylaninca bot Whitelist rolunu verir.
  whitelist: {
    key: 'whitelist',
    short: 'Whitelist',
    name: 'DeniaV Whitelist Başvurusu',
    tagline: 'Şehre girebilmek için ilk adım. Cevaplarını karakterinin gözünden, kendi cümlelerinle yaz.',
    accent: '#ec1a8c',
    public: true,
    grantsRole: true,
    sections: [
      {
        title: 'Seni tanıyalım',
        fields: [
          { id: 'ooc_age', label: 'Gerçek yaşın', type: 'number', required: true, min: 13, max: 99 },
          { id: 'steam_hex', label: 'Steam Hex', type: 'text', required: false, max: 40, hint: 'Bilmiyorsan boş bırakabilirsin.' },
          { id: 'mic', label: 'Kaliteli bir mikrofonun var mı?', type: 'radio', required: true, options: ['Evet', 'Hayır'] },
          { id: 'hours', label: 'Günde ortalama ne kadar aktif olursun?', type: 'text', required: true, min: 1, max: 120, hint: 'Düz yazabilirsin, örn. 4 saat ya da 20-01' },
          { id: 'ban', label: 'Daha önce herhangi bir sunucudan ban yedin mi?', type: 'radio', required: true, options: ['Hayır', 'Evet'] },
          { id: 'ban_detail', label: 'Ban yediysen nerede ve neden?', type: 'textarea', required: false, requiredIf: { ban: 'Evet' }, min: 10, max: 1000 },
          { id: 'found', label: 'Bizi nereden duydun?', type: 'select', required: true, options: ['Discord', 'Arkadaşım', 'TikTok / YouTube / Twitch', 'FiveM sunucu listesi', 'Başka bir yer'] },
        ],
      },
      {
        title: 'Karakterin',
        fields: [
          { id: 'ic_name', label: 'Karakterinin adı ve soyadı', type: 'text', required: true, min: 3, max: 48 },
          { id: 'ic_age', label: 'Karakterinin yaşı', type: 'number', required: true, min: 18, max: 80 },
          { id: 'story', label: 'Karakterinin hikâyesi', type: 'textarea', required: true, min: 20, max: 4000, hint: 'Geçmişi, motivasyonu ve şehre neden geldiği.' },
        ],
      },
      {
        title: 'Kurallar',
        fields: [
          { id: 'metagaming', label: 'Metagaming nedir? Bir örnek ver.', type: 'textarea', required: true, min: 20, max: 1000 },
          { id: 'powergaming', label: 'Powergaming nedir? Bir örnek ver.', type: 'textarea', required: true, min: 20, max: 1000 },
          { id: 'fearrp', label: 'FearRP nedir?', type: 'textarea', required: true, min: 20, max: 1000 },
          { id: 'nlr', label: 'NLR (New Life Rule) nedir?', type: 'textarea', required: true, min: 20, max: 1000 },
        ],
      },
      {
        title: 'Senaryo',
        fields: [
          { id: 'sc_robbery', label: 'Gece ıssız bir sokakta iki silahlı kişi seni durdurdu ve eşyalarını istiyor. Ne yaparsın?', type: 'textarea', required: true, min: 20, max: 2000 },
        ],
      },
    ],
  },
  lspd: {
    key: 'lspd',
    short: 'LSPD',
    name: 'Los Santos Police Department',
    tagline: 'Şehrin sokaklarında düzeni sağlayan ekibe katıl.',
    accent: '#3d7bff',
    sections: [
      common,
      experience('polis'),
      {
        title: 'Senaryolar',
        fields: [
          { id: 'sc_pursuit', label: 'Bir araç takibi sırasında şüpheli kalabalık bir caddeye giriyor. Ne yaparsın?', type: 'textarea', required: true, min: 20, max: 2000 },
          { id: 'sc_bribe', label: 'Ekip arkadaşının rüşvet aldığını fark ettin. Nasıl davranırsın?', type: 'textarea', required: true, min: 20, max: 2000 },
          { id: 'sc_rules', label: 'Miranda haklarını ve bir gözaltının adımlarını kendi cümlelerinle anlat.', type: 'textarea', required: true, min: 20, max: 2000 },
          { id: 'fear_rp', label: 'FearRP nedir? Bir polis olarak sana nasıl etki eder?', type: 'textarea', required: true, min: 20, max: 1000 },
        ],
      },
    ],
  },
  bcso: {
    key: 'bcso',
    short: 'BCSO',
    name: "Blaine County Sheriff's Office",
    tagline: 'Şehir dışında, Blaine County kırsalında kanunu temsil et.',
    accent: '#c99a3c',
    sections: [
      common,
      experience('şerif / polis'),
      {
        title: 'Senaryolar',
        fields: [
          { id: 'sc_rural', label: 'Sandy Shores dışında, ıssız bir yolda tek başınasın ve şüpheli bir araç durduruyorsun. Adım adım anlat.', type: 'textarea', required: true, min: 20, max: 2000 },
          { id: 'sc_backup', label: 'Destek ekibi en az 5 dakika uzakta ve silahlı bir çatışma başladı. Ne yaparsın?', type: 'textarea', required: true, min: 20, max: 2000 },
          { id: 'sc_jurisdiction', label: 'LSPD ile BCSO arasındaki yetki alanı farkını nasıl açıklarsın?', type: 'textarea', required: true, min: 20, max: 1500 },
          { id: 'fear_rp', label: 'Metagaming ve powergaming nedir? Birer örnek ver.', type: 'textarea', required: true, min: 20, max: 1000 },
        ],
      },
    ],
  },
  ems: {
    key: 'ems',
    short: 'EMS',
    name: 'Los Santos Medical Service',
    tagline: 'Hayat kurtaran ekipte yerini al.',
    accent: '#ff5a5f',
    sections: [
      common,
      experience('sağlık / EMS'),
      {
        title: 'Senaryolar',
        fields: [
          { id: 'sc_triage', label: 'Bir kaza yerinde üç yaralı var, biri bilinçsiz. Önceliklendirmeni (triyaj) nasıl yaparsın?', type: 'textarea', required: true, min: 20, max: 2000 },
          { id: 'sc_hostile', label: 'Çatışma bölgesinde yaralı bir çete üyesine müdahale etmen gerekiyor. Ne yaparsın?', type: 'textarea', required: true, min: 20, max: 2000 },
          { id: 'sc_rp', label: 'Tedavi roleplayini (muayene, teşhis, tedavi) kısa bir örnekle canlandır.', type: 'textarea', required: true, min: 20, max: 2000 },
          { id: 'nlr', label: 'NLR (New Life Rule) nedir? EMS olarak bunu nasıl gözetirsin?', type: 'textarea', required: true, min: 20, max: 1000 },
        ],
      },
    ],
  },
};

const DEPTS = Object.keys(forms);

// 02.11: "--------------------" gibi isaretlerle ya da tekrar eden harflerle doldurulan cevaplar karakter
// sayisini tuttugu icin geciyordu. Yazi alanlarinda tekrarlar tek harfe indirilip isaretler atilarak sayilir.
// Ayni kontrol public/js/basvuru.js'te de var (gondermeden once uyarmak icin); ikisini birlikte degistir.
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
const isRequired = (f, input) => f.required
  || (!!f.requiredIf && Object.entries(f.requiredIf).every(([k, want]) => String(input?.[k] ?? '').trim() === want));

// Gelen cevaplari forma gore dogrular; hata varsa { errors: {alanId: mesaj} }.
function validate(dept, input) {
  const form = forms[dept];
  const answers = {};
  const errors = {};
  for (const section of form.sections) {
    for (const f of section.fields) {
      let v = input?.[f.id];
      v = v == null ? '' : String(v).trim();
      if (!v) {
        if (isRequired(f, input)) errors[f.id] = 'Bu alan zorunlu.';
        continue;
      }
      if (f.type === 'number') {
        const n = Number(v);
        if (!Number.isInteger(n)) errors[f.id] = 'Sayı gir.';
        else if ((f.min != null && n < f.min) || (f.max != null && n > f.max)) errors[f.id] = `${f.min} ile ${f.max} arasında olmalı.`;
        else answers[f.id] = n;
        continue;
      }
      if (f.options) {
        if (!f.options.includes(v)) errors[f.id] = 'Listeden seç.';
        else answers[f.id] = v;
        continue;
      }
      if (f.min && v.length < f.min) errors[f.id] = `En az ${f.min} karakter (şu an ${v.length}).`;
      else if (f.max && v.length > f.max) errors[f.id] = `En fazla ${f.max} karakter.`;
      else if (textProblem(f, v)) errors[f.id] = textProblem(f, v);
      else answers[f.id] = v;
    }
  }
  return Object.keys(errors).length ? { errors } : { answers };
}

// Arayuze gidecek hali (sunucu tarafi alanlar yok).
const publicForm = (dept) => {
  const { key, short, name, tagline, accent, sections } = forms[dept];
  return { key, short, name, tagline, accent, sections, public: !!forms[dept].public };
};

module.exports = { forms, DEPTS, validate, publicForm };
