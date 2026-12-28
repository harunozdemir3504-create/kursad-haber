# KÜRŞAD HABER — Haber Portalı & Yönetim Paneli

Gerçek **SQLite (`better-sqlite3`)** veritabanı, **Node.js + Express** backend mimarisi, **YouTube Canlı Yayın & Anlık İzleyici Sayacı** ve A'dan Z'ye Türkçe **Yönetim Paneli (`/admin`)** içeren, yayına ve GitHub'a hazır haber portalı.

---

## 1. Proje Klasör Yapısı (Hangi Dosya Ne İşe Yarar?)

```text
kursad-haber/
├── server.js                    # Uygulamayı başlatan temiz ana giriş dosyası
├── package.json                 # Bağımlılıklar ve başlatma scriptleri
├── .env.example                 # Örnek ortam değişkenleri (PORT, JWT_SECRET)
├── .gitignore                   # node_modules, yerel veritabanı ve yüklemeleri GitHub dışı tutar
│
├── src/                         # Backend (Sunucu) Katmanı
│   ├── config/
│   │   ├── database.js          # SQLite tablo şeması ve ilk açılış örnek verileri (seed)
│   │   └── upload.js            # Multer dosya yükleme kuralları (/uploads)
│   ├── middleware/
│   │   └── auth.js              # Admin oturum kontrolü (JWT HttpOnly Cookie + bcryptjs)
│   ├── routes/
│   │   ├── publicApi.js         # Site API uçları (/api/bootstrap, /api/articles, /api/live/status)
│   │   ├── adminApi.js          # Admin Paneli API uçları (/api/admin/...)
│   │   └── pages.js             # Sayfa rotaları (/, /canli, /haber/:slug, /kategori/:slug, /admin)
│   ├── services/
│   │   ├── youtubeLive.js       # YouTube Data API v3 (30 sn önbellekli anlık izleyici sayacı)
│   │   └── marketWeather.js     # Otomatik Dolar/Euro ve İstanbul hava durumu servisi
│   └── utils/
│       ├── youtube.js           # YouTube linki / Kanal ID (UC...) -> temiz embed çevirici
│       └── helpers.js           # Reklam tarih kontrolü, slug ve ortak yardımcılar
│
├── public/                      # Frontend (Arayüz) Katmanı
│   ├── index.html               # Haber portalı ana sayfası
│   ├── admin.html               # Türkçe Yönetim Paneli (/admin)
│   ├── css/
│   │   ├── portal.css           # Haber portalı & /canli stilleri
│   │   └── admin.css            # Yönetim paneli stilleri
│   ├── js/
│   │   ├── portal.js            # Portal etkileşimleri, canlı saat, 30sn canlı yayın takibi
│   │   └── admin.js             # Admin paneli tüm yönetim modülleri
│   └── images/
│       ├── favicon.svg          # Site ikonu
│       ├── fallback.svg         # Bozuk görsel koruması (yedek kapak görseli)
│       └── seed/                # İlk kurulum örnek haber kapakları
│
├── data/                        # SQLite veritabanı (kursad_haber.db) otomatik oluşur (.gitignore'da)
└── uploads/                     # Panelden yüklenen görseller burada saklanır (.gitignore'da)
```

---

## 2. Kurulum ve Çalıştırma

Node.js (v18+) kurulu bir bilgisayarda tek komutla çalışır:

```bash
npm install && npm start
```

- **Haber Portalı:** `http://localhost:3000/`
- **Canlı Yayın Ekranı:** `http://localhost:3000/canli`
- **Yönetim Paneli:** `http://localhost:3000/admin`

### Varsayılan Admin Giriş Bilgileri
- **Kullanıcı Adı:** `admin`
- **Şifre:** `admin123`

*(İlk girişten sonra **Site Ayarları → Yönetici Hesabı & Şifre Değiştir** bölümünden değiştirin.)*

---

## 3. GitHub'a Yükleme Komutları

`.gitignore` dosyası hazır olduğu için `node_modules/`, yerel veritabanı (`data/*.db`) ve kişisel referans dosyaları GitHub'a **gönderilmez**.

```bash
git init
git add .
git commit -m "İlk sürüm: KÜRŞAD HABER portal ve admin paneli"
git branch -M main
git remote add origin https://github.com/KULLANICI_ADIN/kursad-haber.git
git push -u origin main
```
