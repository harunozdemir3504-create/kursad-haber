const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const SEED_IMG_DIR = path.join(__dirname, '..', '..', 'public', 'images', 'seed');
const UPLOADS_DIR = path.join(__dirname, '..', '..', 'uploads');

for (const dir of [DATA_DIR, SEED_IMG_DIR, UPLOADS_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const dbPath = path.join(DATA_DIR, 'kursad_haber.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Veritabanı Şeması
db.exec(`
  CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL DEFAULT 'Baş Editör',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#C1121F',
    sort_order INTEGER NOT NULL DEFAULT 0,
    show_in_nav INTEGER NOT NULL DEFAULT 1,
    show_on_home INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS articles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    cover_image TEXT NOT NULL DEFAULT '',
    cover_caption TEXT NOT NULL DEFAULT '',
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    author TEXT NOT NULL DEFAULT 'Haber Merkezi',
    is_breaking INTEGER NOT NULL DEFAULT 0,
    is_pinned INTEGER NOT NULL DEFAULT 0,
    is_published INTEGER NOT NULL DEFAULT 1,
    views INTEGER NOT NULL DEFAULT 0,
    published_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_articles_pub ON articles(is_published, published_at DESC);
  CREATE INDEX IF NOT EXISTS idx_articles_cat ON articles(category_id, is_published);
  CREATE INDEX IF NOT EXISTS idx_articles_breaking ON articles(is_breaking, is_published);
  CREATE INDEX IF NOT EXISTS idx_articles_views ON articles(is_published, views DESC);

  CREATE TABLE IF NOT EXISTS ads (
    slot TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 0,
    ad_type TEXT NOT NULL DEFAULT 'image',
    image_url TEXT NOT NULL DEFAULT '',
    link_url TEXT NOT NULL DEFAULT '',
    html_code TEXT NOT NULL DEFAULT '',
    start_date TEXT NOT NULL DEFAULT '',
    end_date TEXT NOT NULL DEFAULT '',
    clicks INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS pages (
    slug TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS subscribers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

const DEFAULT_SETTINGS = {
  site_title: 'KÜRŞAD HABER',
  site_slogan: 'DOĞRU HABERİN ADRESİ',
  site_desc: 'Son dakika haberleri, gündem, ekonomi, spor, teknoloji ve kültür sanat.',
  seo_title: 'KÜRŞAD HABER — Son Dakika Haberleri',
  seo_desc: 'Türkiye ve dünyadan son dakika haberleri, doğru ve tarafsız güncel gelişmeler.',
  accent: '#C1121F',
  accent_dark: '#8F000A',
  ink: '#0D0D0F',
  logo: '',
  favicon: '',
  show_util: true,
  show_search: true,
  show_social: true,
  show_rail: true,
  ticker_on: true,
  ticker_label: 'SON DAKİKA',
  ticker_speed: 55,
  ticker_mode: 'both',
  ticker_items: [],
  lower_third_label: 'SON DURUM',
  lower_third_speed: 42,
  lower_third_use_custom: true,
  fx_auto: true,
  wx_auto: true,
  wx_city: 'İstanbul',
  fx_usd_manual: '51,63',
  fx_eur_manual: '55,20',
  wx_manual: '7° · Kapalı',
  contact_email: 'iletisim@kursadhaber.com',
  contact_phone: '0212 555 00 00',
  contact_addr: 'Babıali Cad. Basın Merkezi No:42 Cağaloğlu / İstanbul',
  social_x: 'https://x.com',
  social_ig: 'https://instagram.com',
  social_yt: 'https://youtube.com',
  social_fb: 'https://facebook.com',
  footer_note: 'Yayın ilkesi: doğruluk, tarafsızlık, şeffaflık ve kamu yararı.',
  copyright: '© {yıl} {site} — Tüm hakları saklıdır.',
  newsletter: {
    on: true,
    title: 'Günün özeti her sabah 07.00’de',
    text: 'Gündemi kaçırmamak için e-posta bültenine ücretsiz katılın.',
    btn: 'KATIL'
  },
  live: {
    on: true,
    url: 'https://www.youtube.com/watch?v=6ac6K6_37sE',
    youtube_api_key: '',
    title: 'CANLI YAYIN',
    note: 'Kürşad Haber canlı yayın stüdyosu ve sahadan anlık bağlantılarla günün sıcak gelişmeleri kesintisiz ekranda.',
    offline: 'Şu anda aktif canlı yayın bulunmuyor. Yeni yayın başladığında ekran otomatik güncellenecektir.',
    banner: true,
    lower_third: true,
    chat_on: false
  }
};

function slugify(text) {
  return (
    String(text || '')
      .toLowerCase()
      .replace(/[çğıöşüÇĞİÖŞÜ]/g, (m) =>
        ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'c', Ğ: 'g', İ: 'i', Ö: 'o', Ş: 's', Ü: 'u' }[m] || m)
      )
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'haber'
  );
}

function getSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const merged = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.value);
      if (
        parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        merged[row.key] &&
        typeof merged[row.key] === 'object'
      ) {
        merged[row.key] = { ...merged[row.key], ...parsed };
      } else {
        merged[row.key] = parsed;
      }
    } catch (_) {
      merged[row.key] = row.value;
    }
  }
  return merged;
}

function saveSettings(partial) {
  const current = getSettings();
  const upsert = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  const tx = db.transaction((obj) => {
    for (const [k, v] of Object.entries(obj)) {
      if (v === undefined) continue;
      let nextVal = v;
      if (
        v &&
        typeof v === 'object' &&
        !Array.isArray(v) &&
        current[k] &&
        typeof current[k] === 'object'
      ) {
        nextVal = { ...current[k], ...v };
      }
      upsert.run(k, JSON.stringify(nextVal));
    }
  });
  tx(partial);
  return getSettings();
}

// Editoryal 16:9 kapak görsellerini yerel SVG olarak üretir (bozuk görsel riskini sıfırlar)
function ensureSeedArtwork(filename, theme) {
  const filePath = path.join(SEED_IMG_DIR, filename);
  if (fs.existsSync(filePath)) return `/images/seed/${filename}`;

  const { c1, c2, accent, motif, badge } = theme;
  let motifSvg = '';

  if (motif === 'stadium') {
    motifSvg = `
      <ellipse cx="640" cy="610" rx="520" ry="120" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="3"/>
      <ellipse cx="640" cy="610" rx="340" ry="72" fill="none" stroke="#ffffff" stroke-opacity="0.2" stroke-width="2"/>
      <circle cx="240" cy="150" r="90" fill="#ffffff" fill-opacity="0.09"/>
      <circle cx="1040" cy="150" r="90" fill="#ffffff" fill-opacity="0.09"/>
      <polygon points="240,150 40,620 510,620" fill="#ffffff" fill-opacity="0.05"/>
      <polygon points="1040,150 770,620 1240,620" fill="#ffffff" fill-opacity="0.05"/>
      <rect x="520" y="455" width="240" height="95" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="2.5"/>
    `;
  } else if (motif === 'circuit') {
    motifSvg = `
      <g stroke="${accent}" stroke-opacity="0.4" stroke-width="2.5" fill="none">
        <rect x="490" y="210" width="300" height="300" rx="18"/>
        <rect x="545" y="265" width="190" height="190" rx="8" stroke="#ffffff" stroke-opacity="0.28"/>
        <path d="M220 270 H490 M220 360 H490 M220 450 H490 M790 270 H1060 M790 360 H1060 M790 450 H1060"/>
        <path d="M560 90 V210 M640 90 V210 M720 90 V210 M560 510 V630 M640 510 V630 M720 510 V630"/>
      </g>
      <circle cx="640" cy="360" r="46" fill="${accent}" fill-opacity="0.35"/>
    `;
  } else if (motif === 'finance') {
    motifSvg = `
      <g fill="#ffffff" fill-opacity="0.08">
        <rect x="180" y="410" width="66" height="190" rx="4"/>
        <rect x="290" y="340" width="66" height="260" rx="4"/>
        <rect x="400" y="380" width="66" height="220" rx="4"/>
        <rect x="510" y="280" width="66" height="320" rx="4"/>
        <rect x="620" y="310" width="66" height="290" rx="4"/>
        <rect x="730" y="220" width="66" height="380" rx="4"/>
        <rect x="840" y="255" width="66" height="345" rx="4"/>
        <rect x="950" y="160" width="66" height="440" rx="4" fill="${accent}" fill-opacity="0.38"/>
      </g>
      <polyline points="170,460 320,375 435,410 545,295 655,330 765,225 875,260 1030,145" fill="none" stroke="${accent}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    `;
  } else if (motif === 'globe') {
    motifSvg = `
      <g fill="none" stroke="#ffffff" stroke-opacity="0.2" stroke-width="2">
        <circle cx="640" cy="360" r="230"/>
        <ellipse cx="640" cy="360" rx="135" ry="230"/>
        <ellipse cx="640" cy="360" rx="52" ry="230"/>
        <ellipse cx="640" cy="360" rx="230" ry="90"/>
        <line x1="410" y1="360" x2="870" y2="360" stroke="${accent}" stroke-opacity="0.5"/>
      </g>
      <circle cx="765" cy="275" r="9" fill="${accent}"/>
      <circle cx="535" cy="335" r="7" fill="#ffffff" fill-opacity="0.7"/>
    `;
  } else if (motif === 'storm') {
    motifSvg = `
      <path d="M0,540 Q320,470 640,530 T1280,505 L1280,720 L0,720 Z" fill="#ffffff" fill-opacity="0.06"/>
      <g stroke="#93C5FD" stroke-opacity="0.28" stroke-width="2.5" stroke-linecap="round">
        <line x1="280" y1="180" x2="230" y2="340"/><line x1="390" y1="150" x2="340" y2="330"/>
        <line x1="510" y1="190" x2="460" y2="370"/><line x1="650" y1="140" x2="600" y2="320"/>
        <line x1="790" y1="175" x2="740" y2="355"/><line x1="920" y1="155" x2="870" y2="335"/>
        <line x1="1030" y1="200" x2="980" y2="370"/>
      </g>
      <polygon points="655,170 590,320 650,320 605,465 735,285 668,285" fill="${accent}" fill-opacity="0.48"/>
    `;
  } else if (motif === 'columns') {
    motifSvg = `
      <g fill="#ffffff" fill-opacity="0.11">
        <polygon points="640,125 270,250 1010,250"/>
        <rect x="295" y="255" width="690" height="22"/>
        <rect x="340" y="290" width="46" height="250"/>
        <rect x="475" y="290" width="46" height="250"/>
        <rect x="617" y="290" width="46" height="250"/>
        <rect x="759" y="290" width="46" height="250"/>
        <rect x="894" y="290" width="46" height="250"/>
        <rect x="280" y="545" width="720" height="28"/>
      </g>
    `;
  } else {
    motifSvg = `
      <circle cx="940" cy="240" r="195" fill="${accent}" fill-opacity="0.22"/>
      <circle cx="940" cy="240" r="120" fill="#ffffff" fill-opacity="0.08"/>
      <path d="M0,560 C340,460 660,620 1280,470 L1280,720 L0,720 Z" fill="#ffffff" fill-opacity="0.07"/>
    `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
    <radialGradient id="r" cx="80%" cy="22%" r="65%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
    <pattern id="p" width="44" height="44" patternUnits="userSpaceOnUse">
      <path d="M 44 0 L 0 0 0 44" fill="none" stroke="#ffffff" stroke-opacity="0.045" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="1280" height="720" fill="url(#g)"/>
  <rect width="1280" height="720" fill="url(#r)"/>
  <rect width="1280" height="720" fill="url(#p)"/>
  ${motifSvg}
  <g transform="translate(1190, 56)" text-anchor="end">
    <text font-family="'Helvetica Neue', Helvetica, Arial, sans-serif" font-size="14" font-weight="800" letter-spacing="3" fill="#ffffff" fill-opacity="0.38">KÜRŞAD HABER · ${badge}</text>
  </g>
</svg>`;

  fs.writeFileSync(filePath, svg, 'utf8');
  return `/images/seed/${filename}`;
}

function seedIfEmpty() {
  // 1) Varsayılan Admin Kullanıcısı
  const adminCount = db.prepare('SELECT COUNT(*) AS cnt FROM admins').get().cnt;
  if (adminCount === 0) {
    const hash = bcrypt.hashSync('admin123', 10);
    db.prepare('INSERT INTO admins (username, password_hash, display_name) VALUES (?, ?, ?)').run(
      'admin',
      hash,
      'Kürşad Haber Editör'
    );
  }

  // 2) Varsayılan Ayarlar
  const settingsCount = db.prepare('SELECT COUNT(*) AS cnt FROM settings').get().cnt;
  if (settingsCount === 0) {
    saveSettings(DEFAULT_SETTINGS);
  }

  // 3) Kategoriler (Prototipteki birebir sıra ve renk paleti)
  const catCount = db.prepare('SELECT COUNT(*) AS cnt FROM categories').get().cnt;
  if (catCount === 0) {
    const cats = [
      ['gundem', 'Gündem', '#B31B2B', 1, 1],
      ['turkiye', 'Türkiye', '#8E1A24', 1, 1],
      ['dunya', 'Dünya', '#1F3A5F', 1, 1],
      ['siyaset', 'Siyaset', '#4A2545', 1, 1],
      ['ekonomi', 'Ekonomi', '#8A5A00', 1, 1],
      ['spor', 'Spor', '#125C3A', 1, 1],
      ['teknoloji', 'Teknoloji', '#2B2B6B', 1, 1],
      ['egitim', 'Eğitim', '#7A2E6B', 1, 1],
      ['kultur-sanat', 'Kültür ve Sanat', '#6B2E1F', 1, 1],
      ['yasam', 'Yaşam', '#1E5B62', 1, 1]
    ];
    const insCat = db.prepare(
      'INSERT INTO categories (slug, name, color, sort_order, show_in_nav, show_on_home) VALUES (?, ?, ?, ?, ?, ?)'
    );
    cats.forEach((c, idx) => insCat.run(c[0], c[1], c[2], idx * 10, c[3], c[4]));
  }

  // 4) Sabit 4 Reklam Alanı
  const adCount = db.prepare('SELECT COUNT(*) AS cnt FROM ads').get().cnt;
  if (adCount === 0) {
    const insAd = db.prepare(
      'INSERT INTO ads (slot, label, is_active, ad_type, image_url, link_url, html_code) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    insAd.run('header', 'Manşet Üstü (Header)', 0, 'html', '', '', '');
    insAd.run('side', 'Yan Menü (Sidebar)', 0, 'html', '', '', '');
    insAd.run('inline', 'Haber İçi (Inline)', 0, 'html', '', '', '');
    insAd.run('footer', 'Alt Sponsor Şeridi (Footer)', 0, 'html', '', '', '');
  }

  // 5) Kurumsal Sayfalar
  const pageCount = db.prepare('SELECT COUNT(*) AS cnt FROM pages').get().cnt;
  if (pageCount === 0) {
    const insPage = db.prepare(
      'INSERT INTO pages (slug, title, content, sort_order) VALUES (?, ?, ?, ?)'
    );
    insPage.run(
      'kunye',
      'Künye',
      `<h2>Yayın Sahibi ve Yönetim</h2>
       <p><strong>KÜRŞAD HABER</strong> bağımsız, ilkeli ve kamu yararını gözeten ulusal dijital haber platformudur.</p>
       <ul>
         <li><strong>İmtiyaz Sahibi:</strong> Kürşad Medya ve Yayıncılık A.Ş.</li>
         <li><strong>Genel Yayın Yönetmeni:</strong> Kürşad Özdemir</li>
         <li><strong>Sorumlu Yazı İşleri Müdürü:</strong> Selim Karaca</li>
         <li><strong>Haber Merkezi Koordinatörü:</strong> Elif Yılmaz</li>
         <li><strong>Gece Vardiyası Editörü:</strong> Mert Aksoy</li>
       </ul>
       <h2>Yayın İlkeleri</h2>
       <p>Sitemizde yayımlanan tüm haberler basın meslek ilkelerine uygun olarak çift kaynak doğrulamasıyla hazırlanır. Cevap ve düzeltme hakkına saygı esastır.</p>`,
      10
    );
    insPage.run(
      'iletisim',
      'İletişim',
      `<h2>Haber Merkezi ve İhbar Hattı</h2>
       <p>Görüş, öneri, basın bülteni ve haber ihbarlarınız için 7 gün 24 saat haber merkezimize ulaşabilirsiniz.</p>
       <ul>
         <li><strong>Adres:</strong> Babıali Cad. Basın Merkezi No:42 Cağaloğlu / Fatih / İstanbul</li>
         <li><strong>Telefon:</strong> 0212 555 00 00</li>
         <li><strong>E-posta:</strong> iletisim@kursadhaber.com</li>
         <li><strong>Haber İhbar:</strong> ihbar@kursadhaber.com</li>
       </ul>`,
      20
    );
    insPage.run(
      'reklam',
      'Reklam ve Sponsorluk',
      `<h2>Reklam Çözümleri</h2>
       <p><strong>KÜRŞAD HABER</strong> yüksek okur etkileşimiyle markanıza masaüstü ve mobil platformlarda görünürlük sunar.</p>
       <ul>
         <li><strong>Manşet Üstü (Header) Banner:</strong> Ana sayfa ve kategori sayfalarında yüksek görünürlük.</li>
         <li><strong>Yan Menü (Sidebar) Alanı:</strong> En Çok Okunanlar modülü altında sabit gösterim.</li>
         <li><strong>Haber İçi (Inline) Sponsorluk:</strong> Haber okuma akışı içinde doğal yerleşim.</li>
         <li><strong>Alt Sponsor Şeridi (Footer):</strong> Tüm sayfalarda kurumsal vitrin alanı.</li>
       </ul>
       <p>Medya kiti ve fiyatlandırma için: <strong>reklam@kursadhaber.com</strong></p>`,
      30
    );
  }

  // 6) Örnek Türkçe Haberler (Ekran görüntülerindeki başlıkları birebir içerir + tüm kategorileri doldurur)
  const artCount = db.prepare('SELECT COUNT(*) AS cnt FROM articles').get().cnt;
  if (artCount === 0) {
    const catMap = {};
    for (const c of db.prepare('SELECT id, slug FROM categories').all()) {
      catMap[c.slug] = c.id;
    }

    const covers = {
      spor1: ensureSeedArtwork('spor-milli-takim.svg', { c1: '#0A2E1F', c2: '#071710', accent: '#22C55E', motif: 'stadium', badge: 'SPOR' }),
      spor2: ensureSeedArtwork('spor-kupa.svg', { c1: '#0E3B28', c2: '#091A13', accent: '#10B981', motif: 'stadium', badge: 'FUTBOL' }),
      tek1: ensureSeedArtwork('teknoloji-yapay-zeka.svg', { c1: '#161842', c2: '#0B0C20', accent: '#6366F1', motif: 'circuit', badge: 'TEKNOLOJİ' }),
      tek2: ensureSeedArtwork('teknoloji-uydu.svg', { c1: '#1A1F4A', c2: '#0B0E24', accent: '#38BDF8', motif: 'circuit', badge: 'UZAY & BİLİM' }),
      gun1: ensureSeedArtwork('gundem-meteoroloji.svg', { c1: '#2D1218', c2: '#120C14', accent: '#EF4444', motif: 'storm', badge: 'GÜNDEM' }),
      gun2: ensureSeedArtwork('gundem-ulasim.svg', { c1: '#3B1119', c2: '#140B0E', accent: '#F43F5E', motif: 'horizon', badge: 'KENT GÜNDEMİ' }),
      dun1: ensureSeedArtwork('dunya-iklim.svg', { c1: '#102642', c2: '#091322', accent: '#3B82F6', motif: 'globe', badge: 'DÜNYA' }),
      dun2: ensureSeedArtwork('dunya-diplomasi.svg', { c1: '#163052', c2: '#0B1728', accent: '#60A5FA', motif: 'globe', badge: 'DİPLOMASİ' }),
      egi1: ensureSeedArtwork('egitim-yks.svg', { c1: '#3A1838', c2: '#190B1A', accent: '#D946EF', motif: 'columns', badge: 'EĞİTİM' }),
      egi2: ensureSeedArtwork('egitim-mufredat.svg', { c1: '#451A40', c2: '#1B0B1A', accent: '#EC4899', motif: 'columns', badge: 'AKADEMİ' }),
      siy1: ensureSeedArtwork('siyaset-meclis.svg', { c1: '#2E162B', c2: '#130A13', accent: '#C084FC', motif: 'columns', badge: 'SİYASET' }),
      siy2: ensureSeedArtwork('siyaset-reform.svg', { c1: '#381B34', c2: '#160B15', accent: '#A855F7', motif: 'columns', badge: 'ANKARA' }),
      tur1: ensureSeedArtwork('turkiye-sinir.svg', { c1: '#3E131A', c2: '#18090C', accent: '#F87171', motif: 'horizon', badge: 'TÜRKİYE' }),
      tur2: ensureSeedArtwork('turkiye-tarim.svg', { c1: '#4A1820', c2: '#1B0A0D', accent: '#FB7185', motif: 'horizon', badge: 'ANADOLU' }),
      eko1: ensureSeedArtwork('ekonomi-merkez.svg', { c1: '#3B2806', c2: '#191104', accent: '#F59E0B', motif: 'finance', badge: 'EKONOMİ' }),
      eko2: ensureSeedArtwork('ekonomi-ihracat.svg', { c1: '#453008', c2: '#1C1405', accent: '#FBBF24', motif: 'finance', badge: 'PİYASALAR' }),
      kul1: ensureSeedArtwork('kultur-sergi.svg', { c1: '#3B1C14', c2: '#180C09', accent: '#FB923C', motif: 'horizon', badge: 'KÜLTÜR & SANAT' }),
      kul2: ensureSeedArtwork('kultur-sinema.svg', { c1: '#472117', c2: '#1B0D0A', accent: '#F97316', motif: 'horizon', badge: 'SİNEMA' }),
      yas1: ensureSeedArtwork('yasam-saglik.svg', { c1: '#0F363B', c2: '#07181B', accent: '#2DD4BF', motif: 'horizon', badge: 'YAŞAM' }),
      yas2: ensureSeedArtwork('yasam-gastronomi.svg', { c1: '#144248', c2: '#081C1F', accent: '#14B8A6', motif: 'horizon', badge: 'GASTRONOMİ' })
    };

    const nowMs = Date.now();
    const minsAgo = (m) => new Date(nowMs - m * 60000).toISOString();

    const seedArticles = [
      {
        title: 'Milli takım hazırlık kampını tamamladı',
        summary: 'Ay-yıldızlı ekip, kritik uluslararası turnuva öncesinde İstanbul’daki son taktik antrenmanını tamamlayarak maç saatini beklemeye başladı.',
        category: 'spor',
        cover: covers.spor1,
        caption: 'Milli takım teknik heyeti ve futbolcular son taktik çalışmasında bir araya geldi.',
        author: 'Burak Demir',
        is_breaking: 0,
        is_pinned: 1,
        views: 4820,
        published_at: minsAgo(25),
        content: `<p>A Milli Futbol Takımı, yaklaşan resmi karşılaşmalar öncesinde Riva Hasan Doğan Milli Takımlar Kamp ve Eğitim Tesisleri'nde yürüttüğü hazırlık sürecini bu akşam gerçekleştirilen son antrenmanla noktaladı.</p>
        <h2>Taktik Disiplin ve Duran Top Organizasyonları</h2>
        <p>Teknik direktör yönetiminde basına ilk 15 dakikası açık tutulan idmanda oyuncuların fiziksel hazırlık seviyesinin yüksek olduğu gözlendi. İkinci bölümde tam sahada çift kale taktik prova ve duran top varyasyonları üzerinde duruldu.</p>
        <blockquote>"Sahaya ilk dakikadan son düdüğe kadar oyun disiplininden kopmayan, coşkulu ve kazanma arzusu yüksek bir milli takım yansıtacağız."</blockquote>
        <p>Sağlık kurulundan yapılan bilgilendirmede kampta yer alan tüm oyuncuların maç kadrosunda görev alabilecek durumda olduğu ifade edildi.</p>`
      },
      {
        title: 'Yapay zekâ düzenlemesinde kritik eşik',
        summary: 'Yüksek riskli algoritmalara şeffaflık ve veri güvenliği zorunluluğu getiren yeni yasal çerçeve komisyonda kabul edildi.',
        category: 'teknoloji',
        cover: covers.tek1,
        caption: 'Veri güvenliği ve algoritmik şeffaflık standartları yeniden tanımlanıyor.',
        author: 'Zeynep Kaya',
        is_breaking: 0,
        is_pinned: 0,
        views: 3640,
        published_at: minsAgo(48),
        content: `<p>Üretken yapay zekâ modellerinin finans, sağlık, eğitim ve kamu hizmetlerinde hızla yaygınlaşmasının ardından hazırlanan kapsamlı düzenleme paketinde kritik viraj dönüldü.</p>
        <h2>Telif Hakları ve Etiketleme Zorunluluğu</h2>
        <p>Yeni düzenlemeye göre yapay zekâ tarafından üretilen görsel, ses ve video içeriklerde dijital filigran kullanımı zorunlu hale gelecek. Kritik altyapılarda kullanılan karar destek sistemleri ise bağımsız denetime tabi tutulacak.</p>
        <p>Sektör temsilcileri, kuralların yerli teknoloji girişimlerinin inovasyon hızını kesmeden hukuki öngörülebilirlik sağlaması gerektiğine dikkat çekiyor.</p>`
      },
      {
        title: 'Meteoroloji uyardı: kuvvetli sağanak',
        summary: 'Marmara ve Kuzey Ege genelinde akşam saatlerinden itibaren etkili olması beklenen kuvvetli yağış ve fırtınaya karşı tedbir çağrısı yapıldı.',
        category: 'gundem',
        cover: covers.gun1,
        caption: 'Marmara genelinde yağışlı hava dalgası gece saatlerinde etkisini artıracak.',
        author: 'Haber Merkezi',
        is_breaking: 1,
        is_pinned: 0,
        views: 9450,
        published_at: minsAgo(12),
        content: `<p>Meteoroloji Genel Müdürlüğü son hava tahmin raporunu yayımlayarak İstanbul başta olmak üzere Marmara Bölgesi ve Kuzey Ege kıyıları için sarı kodlu kuvvetli sağanak uyarısında bulundu.</p>
        <h2>Ulaşımda Aksamalara Karşı Uyarı</h2>
        <p>Rüzgârın kuzey ve kuzeydoğu yönlerden saatte 60 kilometre hıza ulaşabileceği belirtilirken; ani sel, su baskını ve deniz ulaşımında yaşanabilecek aksamalara karşı vatandaşların dikkatli olması istendi.</p>
        <blockquote>"Büyükşehir ekipleri kritik alt geçit ve dere yataklarında 24 saat esasına göre nöbet planlamasına geçmiştir."</blockquote>`
      },
      {
        title: 'Dünya genelinde iklim zirvesi başladı',
        summary: '140’tan fazla ülkenin temsilcisi karbon emisyonlarını azaltma ve temiz enerji finansmanı başlıklarını görüşmek üzere bir araya geldi.',
        category: 'dunya',
        cover: covers.dun1,
        caption: 'Küresel iklim zirvesinde temiz enerji dönüşümü için yeni fon mekanizması tartışılıyor.',
        author: 'Selin Arslan',
        is_breaking: 1,
        is_pinned: 0,
        views: 8120,
        published_at: minsAgo(35),
        content: `<p>Küresel sıcaklık artışını 1,5 derece eşiğinde sınırlamayı hedefleyen uluslararası iklim zirvesi yoğun diplomatik temaslarla açılışını yaptı.</p>
        <h2>Yeşil Dönüşüm Fonu Masada</h2>
        <p>Zirvenin ilk gününde gelişmekte olan ülkelerin yenilenebilir enerji yatırımlarına aktarılacak yıllık finansman paketi öncelikli gündem maddesi oldu. Türkiye heyeti de sıfır atık ve güneş enerjisi kapasite artışı hedeflerini paylaştı.</p>`
      },
      {
        title: 'Üniversite yerleştirme takvimi açıklandı',
        summary: 'Yükseköğretim Kurulu ve ÖSYM, yeni dönem sınav başvuru, oturum ve tercih takvimine ilişkin tüm detayları kamuoyuyla paylaştı.',
        category: 'egitim',
        cover: covers.egi1,
        caption: 'Milyonlarca adayın beklediği sınav ve yerleştirme takvimi netleşti.',
        author: 'Ayşe Çelik',
        is_breaking: 1,
        is_pinned: 0,
        views: 6890,
        published_at: minsAgo(65),
        content: `<p>Üniversite hayali kuran milyonlarca öğrencinin merakla beklediği sınav ve yerleştirme takvimi resmen duyuruldu. Başvurular dijital sistem üzerinden üç hafta boyunca alınacak.</p>
        <h2>Yeni Açılan Teknoloji Bölümleri</h2>
        <p>Bu yıl veri bilimi, siber güvenlik, yapay zekâ mühendisliği ve temiz enerji teknolojileri alanlarında devlet ve vakıf üniversitelerinde yeni kontenjanlar açıldığı bildirildi.</p>`
      },
      {
        title: 'Muhalefetten ortak açıklama',
        summary: 'Meclis gündemindeki ekonomi ve yargı paketleri öncesinde bir araya gelen grup başkanvekilleri ortak basın toplantısı düzenledi.',
        category: 'siyaset',
        cover: covers.siy1,
        caption: 'TBMM kulislerinde yeni yasama haftası öncesinde yoğun trafik yaşanıyor.',
        author: 'Kemal Öztürk',
        is_breaking: 0,
        is_pinned: 0,
        views: 7430,
        published_at: minsAgo(80),
        content: `<p>TBMM Genel Kurulu'nda görüşülecek torba kanun teklifi öncesinde muhalefet partilerinin grup başkanvekilleri ortak değerlendirmelerde bulundu.</p>
        <h2>Emekli ve Sabit Gelirliler Vurgusu</h2>
        <p>Yapılan açıklamada vergi adaleti, sabit ücretlilerin alım gücünün korunması ve komisyon süreçlerinde uzlaşı kültürünün güçlendirilmesi çağrısı öne çıktı.</p>`
      },
      {
        title: 'Kupada çeyrek final eşleşmeleri belli oldu',
        summary: 'Türkiye Kupası’nda çekilen kura sonucunda futbolseverleri birbirinden heyecanlı derbi ve Anadolu mücadeleleri bekliyor.',
        category: 'spor',
        cover: covers.spor2,
        caption: 'Kura çekimi kulüp temsilcilerinin katılımıyla gerçekleştirildi.',
        author: 'Burak Demir',
        is_breaking: 0,
        is_pinned: 0,
        views: 6510,
        published_at: minsAgo(110),
        content: `<p>Futbolda sezonun en prestijli organizasyonlarından Türkiye Kupası'nda çeyrek final ve olası yarı final eşleşmeleri çekilen kurayla netlik kazandı.</p>
        <p>Tek maç eleme usulüne göre oynanacak karşılaşmalar önümüzdeki ay içi fikstüründe sahne alacak.</p>`
      },
      {
        title: 'Yeni müfredat taslağı tartışmaya açıldı',
        summary: 'Temel eğitimden ortaöğretime kadar ders içeriklerini sadeleştiren ve uygulama becerilerini öne çıkaran taslak görüşe sunuldu.',
        category: 'egitim',
        cover: covers.egi2,
        caption: 'Öğretmenler, akademisyenler ve veliler dijital platform üzerinden görüş bildirebilecek.',
        author: 'Ayşe Çelik',
        is_breaking: 0,
        is_pinned: 0,
        views: 5940,
        published_at: minsAgo(140),
        content: `<p>Milli Eğitim Bakanlığı tarafından uzun süredir üzerinde çalışılan beceri temelli yeni müfredat taslağı kamuoyunun ve eğitim paydaşlarının değerlendirmesine açıldı.</p>
        <p>Taslakta finansal okuryazarlık, dijital etik, afet bilinci ve uygulamalı fen atölyeleri dikkat çekiyor.</p>`
      },
      {
        title: 'Sınırda yeni geçiş düzenlemesi',
        summary: 'Gümrük kapılarında bekleme sürelerini yarıya indirecek dijital plaka tanıma ve hızlı peron sistemi devreye alındı.',
        category: 'turkiye',
        cover: covers.tur1,
        caption: 'Modernize edilen sınır kapılarında ihracat tırları için kesintisiz geçiş dönemi başladı.',
        author: 'Murat Yıldırım',
        is_breaking: 0,
        is_pinned: 0,
        views: 5320,
        published_at: minsAgo(165),
        content: `<p>Ticaret Bakanlığı koordinasyonunda yürütülen modernizasyon çalışmaları kapsamında kara sınır kapılarında yeni nesil temassız geçiş koridorları hizmete girdi.</p>
        <p>Özellikle yaş meyve-sebze ve sanayi ihracatı taşıyan lojistik filolarının gümrük işlem sürelerinde yüzde 45 iyileşme hedefleniyor.</p>`
      },
      {
        title: 'Merkez Bankası enflasyon ve likidite adımlarını değerlendirdi',
        summary: 'Para Politikası Kurulu toplantı özetinde fiyat istikrarı sağlanana kadar sıkı duruşun kararlılıkla sürdürüleceği vurgulandı.',
        category: 'ekonomi',
        cover: covers.eko1,
        caption: 'Piyasalar Merkez Bankası’nın likidite yönetimi mesajlarını yakından izliyor.',
        author: 'Emre Şahin',
        is_breaking: 1,
        is_pinned: 0,
        views: 4980,
        published_at: minsAgo(90),
        content: `<p>Türkiye Cumhuriyet Merkez Bankası tarafından yayımlanan son değerlendirmede iç talep dengelenmesi ve hizmet enflasyonundaki katılığın kırılmasına yönelik göstergeler analiz edildi.</p>
        <h2>Türk Lirası Varlıklara Talep Artıyor</h2>
        <p>Makroihtiyati sadeleşme adımlarıyla birlikte rezerv birikiminin güçlendiği ve ihracatçıların finansmana erişimini destekleyen mekanizmaların korunduğu kaydedildi.</p>`
      },
      {
        title: 'İhracatta yüksek teknolojili ürün payı rekor kırdı',
        summary: 'Savunma, havacılık, yazılım ve elektrikli otomotiv kalemlerindeki artış dış ticaret dengesine güçlü katkı verdi.',
        category: 'ekonomi',
        cover: covers.eko2,
        caption: 'Katma değerli sanayi ihracatı son çeyrekte çift haneli büyüme kaydetti.',
        author: 'Emre Şahin',
        is_breaking: 0,
        is_pinned: 0,
        views: 3190,
        published_at: minsAgo(210),
        content: `<p>Açıklanan son dış ticaret verilerine göre imalat sanayi ihracatı içinde orta-yüksek ve yüksek teknolojili ürünlerin payı tarihi zirvesine ulaştı.</p>
        <p>Avrupa Birliği pazarındaki toparlanmayla birlikte kilogram başına ihracat değerinin yükseldiği görüldü.</p>`
      },
      {
        title: 'İstanbul’da raylı sistem hatlarında gece seferleri genişletildi',
        summary: 'Hafta sonları yoğun kullanılan metro hatlarına iki yeni bağlantı hattı daha eklenerek 24 saat kesintisiz ulaşım ağı büyütüldü.',
        category: 'gundem',
        cover: covers.gun2,
        caption: 'Kent içi toplu ulaşımda entegre gece seferleri yolcu yoğunluğunu rahatlattı.',
        author: 'Haber Merkezi',
        is_breaking: 0,
        is_pinned: 0,
        views: 4120,
        published_at: minsAgo(190),
        content: `<p>İstanbul genelinde cuma ve cumartesi geceleri uygulanan kesintisiz metro seferlerine entegre otobüs ve deniz hatlarıyla yeni bir düzenleme eklendi.</p>
        <p>Uygulama sayesinde kültür-sanat etkinlikleri ve gece vardiyası çalışanları için güvenli ulaşım imkânı genişletildi.</p>`
      },
      {
        title: 'Yerli haberleşme uydusu yörünge testlerini başarıyla geçti',
        summary: 'Milli mühendislik imkânlarıyla geliştirilen yeni nesil haberleşme uydusundan ilk yüksek hızlı veri sinyalleri alındı.',
        category: 'teknoloji',
        cover: covers.tek2,
        caption: 'Uydu kontrol merkezinde yörünge doğrulama testleri tam not aldı.',
        author: 'Zeynep Kaya',
        is_breaking: 0,
        is_pinned: 0,
        views: 3875,
        published_at: minsAgo(240),
        content: `<p>Yörüngeye yerleşmesinin ardından güneş panellerini açan ve alt sistem kontrollerini tamamlayan yerli haberleşme uydusu, ilk geniş bant aktarım testini başarıyla gerçekleştirdi.</p>
        <p>Uydu tam kapasite devreye girdiğinde Türkiye'nin yanı sıra Avrupa, Orta Doğu ve Afrika'yı kapsayan geniş bir coğrafyaya hizmet verecek.</p>`
      },
      {
        title: 'Anadolu’da akıllı sulama seferberliği verimi artırdı',
        summary: 'Kapalı devre basınçlı sulama ve sensör destekli tarım uygulamalarıyla su tasarrufu yüzde 40 seviyesine ulaştı.',
        category: 'turkiye',
        cover: covers.tur2,
        caption: 'Modern sulama yatırımları kuraklık riskine karşı üreticiye nefes aldırdı.',
        author: 'Murat Yıldırım',
        is_breaking: 0,
        is_pinned: 0,
        views: 2780,
        published_at: minsAgo(280),
        content: `<p>Konya Ovası, Harran ve Çukurova başta olmak üzere tarımsal üretimin kalbi sayılan havzalarda sensör destekli damla sulama projeleri hız kazandı.</p>
        <p>Ziraat odaları, enerji maliyetlerini düşüren güneş destekli sulama kooperatiflerinin yaygınlaştırılmasını destekliyor.</p>`
      },
      {
        title: 'Avrupa’da enerji koridorları için yeni diplomasi trafiği',
        summary: 'Doğu Akdeniz ve Karadeniz üzerinden geçen enerji nakil hatlarının güvenliği uluslararası enerji forumunda ele alındı.',
        category: 'dunya',
        cover: covers.dun2,
        caption: 'Enerji arz güvenliği ve doğal gaz ticaret merkezleri zirvenin ana başlığı oldu.',
        author: 'Selin Arslan',
        is_breaking: 0,
        is_pinned: 0,
        views: 2640,
        published_at: minsAgo(310),
        content: `<p>Kış ayları öncesinde Avrupa enerji piyasalarında arz güvenliğini kalıcı hale getirmek amacıyla yürütülen müzakerelerde Türkiye'nin merkez ülke konumu bir kez daha öne çıktı.</p>`
      },
      {
        title: 'Yerel yönetimlerde dijital belediyecilik standartları yenileniyor',
        summary: 'İmar, ruhsat ve sosyal destek başvurularını tek kapıda birleştiren ortak altyapı projesi 81 ilde yaygınlaştırılacak.',
        category: 'siyaset',
        cover: covers.siy2,
        caption: 'Bürokrasiyi azaltan e-belediye entegrasyonunda yeni aşamaya geçiliyor.',
        author: 'Kemal Öztürk',
        is_breaking: 0,
        is_pinned: 0,
        views: 2390,
        published_at: minsAgo(340),
        content: `<p>Vatandaşların belediye hizmetlerine şeffaf ve hızlı erişimini amaçlayan yeni dijital standartlar paketi ilgili komisyonlarda ele alındı.</p>`
      },
      {
        title: 'Cumhuriyet dönemi modern resim seçkisi sanatseverlerle buluştu',
        summary: 'Özel koleksiyonlardan derlenen 120 nadir eser, restore edilen tarihi kültür merkezinde ziyarete açıldı.',
        category: 'kultur-sanat',
        cover: covers.kul1,
        caption: 'Sergi ilk haftasında sanat tarihçileri ve öğrencilerden yoğun ilgi gördü.',
        author: 'Deniz Erdem',
        is_breaking: 0,
        is_pinned: 0,
        views: 2950,
        published_at: minsAgo(260),
        content: `<p>Türk resim sanatının erken Cumhuriyet döneminden günümüze uzanan dönüşümünü belgeleyen kapsamlı retrospektif sergi kapılarını açtı.</p>
        <h2>Gençlere Ücretsiz Rehberli Turlar</h2>
        <p>Üç ay boyunca açık kalacak sergide her hafta sonu üniversite öğrencilerine yönelik ücretsiz küratörlü turlar ve söyleşiler düzenlenecek.</p>`
      },
      {
        title: 'Bağımsız sinema festivalinde ulusal yarışma heyecanı',
        summary: 'Yılın öne çıkan 14 uzun metrajlı filmi ve 20 belgesel yapımı büyük jüri ödülü için beyazperdede yarışacak.',
        category: 'kultur-sanat',
        cover: covers.kul2,
        caption: 'Festival salonlarında gösterimler yönetmen söyleşileriyle devam ediyor.',
        author: 'Deniz Erdem',
        is_breaking: 0,
        is_pinned: 0,
        views: 2140,
        published_at: minsAgo(390),
        content: `<p>Genç yönetmenlerin ilk filmlerine alan açan festival programı bu yıl rekor başvuru arasından seçilen yapımlarla sinemaseverlerin karşısına çıkıyor.</p>`
      },
      {
        title: 'Mevsim geçişlerinde bağışıklığı koruyan uyku ve beslenme rehberi',
        summary: 'Uzmanlar kış aylarında düzensiz uykunun bağışıklık direncini düşürdüğünü belirterek doğal beslenme önerilerini sıraladı.',
        category: 'yasam',
        cover: covers.yas1,
        caption: 'Düzenli yürüyüş ve mevsim sebzeleri kış direncinin temel taşını oluşturuyor.',
        author: 'Ceren Aydın',
        is_breaking: 0,
        is_pinned: 0,
        views: 3420,
        published_at: minsAgo(300),
        content: `<p>Hava sıcaklıklarındaki ani değişimlerle birlikte üst solunum yolu enfeksiyonlarına karşı koruyucu yaşam alışkanlıkları yeniden gündeme geldi.</p>
        <p>Beslenme uzmanları yeterli su tüketimi, D vitamini takibi ve günde en az 7 saat kaliteli uykunun önemini vurguluyor.</p>`
      },
      {
        title: 'Coğrafi işaretli Anadolu lezzetleri dünya mutfak listesinde',
        summary: 'Yerel üreticilerin asırlık tariflerle yaşattığı yöresel ürünler uluslararası gastronomi rehberlerinde üst sıralara yerleşti.',
        category: 'yasam',
        cover: covers.yas2,
        caption: 'Gastronomi turizmi Anadolu kentlerinde dört mevsim canlılık yaratıyor.',
        author: 'Ceren Aydın',
        is_breaking: 0,
        is_pinned: 0,
        views: 2860,
        published_at: minsAgo(420),
        content: `<p>Gaziantep'ten Hatay'a, Ege kıyılarından Karadeniz yaylalarına uzanan zengin mutfak mirası, tescilli coğrafi işaretlerle küresel ölçekte marka değerini artırıyor.</p>`
      }
    ];

    const insArt = db.prepare(`
      INSERT INTO articles (
        slug, title, summary, content, cover_image, cover_caption,
        category_id, author, is_breaking, is_pinned, is_published, views, published_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
    `);

    const tx = db.transaction((items) => {
      for (const item of items) {
        const slug = slugify(item.title);
        insArt.run(
          slug,
          item.title,
          item.summary,
          item.content,
          item.cover,
          item.caption,
          catMap[item.category] || null,
          item.author,
          item.is_breaking,
          item.is_pinned,
          item.views,
          item.published_at,
          item.published_at
        );
      }
    });
    tx(seedArticles);
  }
}

seedIfEmpty();

module.exports = {
  db,
  DEFAULT_SETTINGS,
  getSettings,
  saveSettings,
  slugify,
  UPLOADS_DIR
};
