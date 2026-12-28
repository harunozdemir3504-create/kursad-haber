-- ============================================================================
-- KÜRŞAD HABER — SUPABASE (PostgreSQL + RLS + Storage + Seed) KURULUM SCRIPTI
-- Supabase Dashboard -> SQL Editor -> New Query içine yapıştırıp "Run" deyin.
-- ============================================================================

-- 1) Şema ve Rol İzinleri (Otomatik API erişimi kapalı olduğu için açıkça tanımlanır)
GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- 2) Tablolar
CREATE TABLE IF NOT EXISTS public.categories (
  id BIGSERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#C1121F',
  sort_order INTEGER NOT NULL DEFAULT 0,
  show_in_nav BOOLEAN NOT NULL DEFAULT TRUE,
  show_on_home BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.articles (
  id BIGSERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  cover_image TEXT NOT NULL DEFAULT '',
  cover_caption TEXT NOT NULL DEFAULT '',
  category_id BIGINT REFERENCES public.categories(id) ON DELETE SET NULL,
  author TEXT NOT NULL DEFAULT 'Haber Merkezi',
  is_breaking BOOLEAN NOT NULL DEFAULT FALSE,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  views INTEGER NOT NULL DEFAULT 0,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_articles_pub ON public.articles(is_published, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_articles_cat ON public.articles(category_id, is_published);
CREATE INDEX IF NOT EXISTS idx_articles_breaking ON public.articles(is_breaking, is_published);
CREATE INDEX IF NOT EXISTS idx_articles_views ON public.articles(is_published, views DESC);

CREATE TABLE IF NOT EXISTS public.ads (
  slot TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  ad_type TEXT NOT NULL DEFAULT 'image',
  image_url TEXT NOT NULL DEFAULT '',
  link_url TEXT NOT NULL DEFAULT '',
  html_code TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL DEFAULT '',
  end_date TEXT NOT NULL DEFAULT '',
  clicks INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pages (
  slug TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.subscribers (
  id BIGSERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3) Data API Tablo & Sequence Yetkileri (anon & authenticated)
GRANT SELECT ON public.categories, public.articles, public.ads, public.pages, public.settings TO anon;
GRANT INSERT ON public.subscribers TO anon;
GRANT USAGE, SELECT ON SEQUENCE public.subscribers_id_seq TO anon;

GRANT ALL PRIVILEGES ON public.categories, public.articles, public.ads, public.pages, public.settings, public.subscribers TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- 4) Row Level Security (RLS) Politikaları
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscribers ENABLE ROW LEVEL SECURITY;

-- Kategoriler
DROP POLICY IF EXISTS "Public read categories" ON public.categories;
CREATE POLICY "Public read categories" ON public.categories FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Admin manage categories" ON public.categories;
CREATE POLICY "Admin manage categories" ON public.categories FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Haberler (Ziyaretçiler sadece yayındaki haberleri görür; Admin tümünü yönetir)
DROP POLICY IF EXISTS "Public read published articles" ON public.articles;
CREATE POLICY "Public read published articles" ON public.articles FOR SELECT TO anon USING (is_published = true);
DROP POLICY IF EXISTS "Admin full access articles" ON public.articles;
CREATE POLICY "Admin full access articles" ON public.articles FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Reklamlar
DROP POLICY IF EXISTS "Public read ads" ON public.ads;
CREATE POLICY "Public read ads" ON public.ads FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Admin manage ads" ON public.ads;
CREATE POLICY "Admin manage ads" ON public.ads FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Kurumsal Sayfalar
DROP POLICY IF EXISTS "Public read pages" ON public.pages;
CREATE POLICY "Public read pages" ON public.pages FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Admin manage pages" ON public.pages;
CREATE POLICY "Admin manage pages" ON public.pages FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Site Ayarları
DROP POLICY IF EXISTS "Public read settings" ON public.settings;
CREATE POLICY "Public read settings" ON public.settings FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Admin manage settings" ON public.settings;
CREATE POLICY "Admin manage settings" ON public.settings FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Bülten Aboneleri (Herkes abone olabilir, sadece Admin listeleyip silebilir)
DROP POLICY IF EXISTS "Public subscribe newsletter" ON public.subscribers;
CREATE POLICY "Public subscribe newsletter" ON public.subscribers FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Admin manage subscribers" ON public.subscribers;
CREATE POLICY "Admin manage subscribers" ON public.subscribers FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 5) Güvenli Sayaç Fonksiyonları (Ziyaretçiler UPDATE yetkisi olmadan okunma/tıklanma artırabilir)
CREATE OR REPLACE FUNCTION public.increment_article_views(p_slug TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE public.articles SET views = views + 1 WHERE slug = p_slug AND is_published = true;
END;
$$;

CREATE OR REPLACE FUNCTION public.increment_ad_clicks(p_slot TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE public.ads SET clicks = clicks + 1 WHERE slot = p_slot;
END;
$$;

GRANT EXECUTE ON FUNCTION public.increment_article_views(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_ad_clicks(TEXT) TO anon, authenticated;

-- 6) Supabase Storage: Görsel Yükleme Kovası ('media')
INSERT INTO storage.buckets (id, name, public)
VALUES ('media', 'media', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "Public view media" ON storage.objects;
CREATE POLICY "Public view media" ON storage.objects FOR SELECT TO anon, authenticated USING (bucket_id = 'media');

DROP POLICY IF EXISTS "Admin upload media" ON storage.objects;
CREATE POLICY "Admin upload media" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'media');

DROP POLICY IF EXISTS "Admin update media" ON storage.objects;
CREATE POLICY "Admin update media" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'media');

DROP POLICY IF EXISTS "Admin delete media" ON storage.objects;
CREATE POLICY "Admin delete media" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'media');

-- 7) İlk Kurulum Verileri (Seed Data — Mevcutsa Üzerine Yazmaz)
INSERT INTO public.categories (slug, name, color, sort_order, show_in_nav, show_on_home) VALUES
  ('gundem', 'Gündem', '#B31B2B', 0, true, true),
  ('turkiye', 'Türkiye', '#8E1A24', 10, true, true),
  ('dunya', 'Dünya', '#1F3A5F', 20, true, true),
  ('siyaset', 'Siyaset', '#4A2545', 30, true, true),
  ('ekonomi', 'Ekonomi', '#8A5A00', 40, true, true),
  ('spor', 'Spor', '#125C3A', 50, true, true),
  ('teknoloji', 'Teknoloji', '#2B2B6B', 60, true, true),
  ('egitim', 'Eğitim', '#7A2E6B', 70, true, true),
  ('kultur-sanat', 'Kültür ve Sanat', '#6B2E1F', 80, true, true),
  ('yasam', 'Yaşam', '#1E5B62', 90, true, true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.ads (slot, label, is_active, ad_type, image_url, link_url, html_code) VALUES
  ('header', 'Manşet Üstü (Header)', false, 'image', '', '', ''),
  ('side', 'Yan Menü (Sidebar)', false, 'image', '', '', ''),
  ('inline', 'Haber İçi (Inline)', false, 'image', '', '', ''),
  ('footer', 'Alt Sponsor Şeridi (Footer)', false, 'image', '', '', '')
ON CONFLICT (slot) DO NOTHING;

INSERT INTO public.pages (slug, title, content, sort_order) VALUES
  ('kunye', 'Künye', '<h2>Yayın Sahibi ve Yönetim</h2><p><strong>KÜRŞAD HABER</strong> bağımsız, ilkeli ve kamu yararını gözeten ulusal dijital haber platformudur.</p><ul><li><strong>İmtiyaz Sahibi:</strong> Kürşad Medya ve Yayıncılık A.Ş.</li><li><strong>Genel Yayın Yönetmeni:</strong> Kürşad Özdemir</li><li><strong>Sorumlu Yazı İşleri Müdürü:</strong> Selim Karaca</li></ul><h2>Yayın İlkeleri</h2><p>Tüm haberler basın meslek ilkelerine uygun olarak çift kaynak doğrulamasıyla hazırlanır.</p>', 10),
  ('iletisim', 'İletişim', '<h2>Haber Merkezi ve İhbar Hattı</h2><p>Görüş, öneri ve haber ihbarlarınız için 7/24 bize ulaşabilirsiniz.</p><ul><li><strong>Adres:</strong> Babıali Cad. Basın Merkezi No:42 Cağaloğlu / İstanbul</li><li><strong>Telefon:</strong> 0212 555 00 00</li><li><strong>E-posta:</strong> iletisim@kursadhaber.com</li></ul>', 20),
  ('reklam', 'Reklam ve Sponsorluk', '<h2>Reklam Çözümleri</h2><p>Manşet Üstü, Yan Menü, Haber İçi ve Alt Sponsor alanları için iletişime geçin: <strong>reklam@kursadhaber.com</strong></p>', 30)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.settings (key, value) VALUES
  ('site_config', '{
    "site_title": "KÜRŞAD HABER",
    "site_slogan": "DOĞRU HABERİN ADRESİ",
    "seo_title": "KÜRŞAD HABER — Son Dakika Haberleri",
    "seo_desc": "Türkiye ve dünyadan son dakika haberleri, doğru ve tarafsız güncel gelişmeler.",
    "accent": "#C1121F",
    "accent_dark": "#8F000A",
    "ink": "#0D0D0F",
    "logo": "",
    "favicon": "",
    "show_util": true,
    "show_search": true,
    "show_social": true,
    "show_rail": true,
    "ticker_on": true,
    "ticker_label": "SON DAKİKA",
    "ticker_speed": 55,
    "fx_auto": true,
    "wx_auto": true,
    "wx_city": "İstanbul",
    "fx_usd_manual": "51,63",
    "fx_eur_manual": "55,20",
    "wx_manual": "7° · Kapalı",
    "contact_email": "iletisim@kursadhaber.com",
    "contact_phone": "0212 555 00 00",
    "contact_addr": "Babıali Cad. Basın Merkezi No:42 Cağaloğlu / İstanbul",
    "social_x": "https://x.com",
    "social_ig": "https://instagram.com",
    "social_yt": "https://youtube.com",
    "social_fb": "https://facebook.com",
    "footer_note": "Yayın ilkesi: doğruluk, tarafsızlık, şeffaflık ve kamu yararı.",
    "copyright": "© {yıl} {site} — Tüm hakları saklıdır.",
    "newsletter": {
      "on": true,
      "title": "Günün özeti her sabah 07.00’de",
      "text": "Gündemi kaçırmamak için e-posta bültenine ücretsiz katılın.",
      "btn": "KATIL"
    }
  }'::jsonb),
  ('live_config', '{
    "on": true,
    "url": "https://www.youtube.com/watch?v=6ac6K6_37sE",
    "youtube_api_key": "",
    "title": "CANLI YAYIN",
    "note": "Kürşad Haber canlı yayın stüdyosu ve sahadan anlık bağlantılarla günün sıcak gelişmeleri kesintisiz ekranda.",
    "offline": "Şu anda aktif canlı yayın bulunmuyor. Yeni yayın başladığında ekran otomatik güncellenecektir.",
    "banner": true,
    "lower_third": true,
    "chat_on": false
  }'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- Örnek Türkçe Haberler (Tablo boşsa eklenir)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.articles LIMIT 1) THEN
    INSERT INTO public.articles (slug, title, summary, content, cover_image, cover_caption, category_id, author, is_breaking, is_pinned, is_published, views, published_at)
    VALUES
      ('milli-takim-hazirlik-kampini-tamamladi', 'Milli takım hazırlık kampını tamamladı', 'Ay-yıldızlı ekip, kritik uluslararası turnuva öncesinde İstanbul’daki son taktik antrenmanını tamamlayarak maç saatini beklemeye başladı.', '<p>A Milli Futbol Takımı, yaklaşan resmi karşılaşmalar öncesinde Riva Hasan Doğan Milli Takımlar Kamp ve Eğitim Tesisleri''nde yürüttüğü hazırlık sürecini bu akşam gerçekleştirilen son antrenmanla noktaladı.</p><h2>Taktik Disiplin ve Duran Top Organizasyonları</h2><p>Teknik direktör yönetiminde basına ilk 15 dakikası açık tutulan idmanda oyuncuların fiziksel hazırlık seviyesinin yüksek olduğu gözlendi.</p><blockquote>"Sahaya ilk dakikadan son düdüğe kadar oyun disiplininden kopmayan, coşkulu bir milli takım yansıtacağız."</blockquote>', 'public/images/seed/spor-milli-takim.svg', 'Milli takım son taktik çalışmasında bir araya geldi.', (SELECT id FROM public.categories WHERE slug='spor'), 'Burak Demir', false, true, true, 4820, NOW() - INTERVAL '25 minutes'),
      ('yapay-zeka-duzenlemesinde-kritik-esik', 'Yapay zekâ düzenlemesinde kritik eşik', 'Yüksek riskli algoritmalara şeffaflık ve veri güvenliği zorunluluğu getiren yeni yasal çerçeve komisyonda kabul edildi.', '<p>Üretken yapay zekâ modellerinin finans, sağlık, eğitim ve kamu hizmetlerinde hızla yaygınlaşmasının ardından hazırlanan kapsamlı düzenleme paketinde kritik viraj dönüldü.</p><h2>Telif Hakları ve Etiketleme Zorunluluğu</h2><p>Yeni düzenlemeye göre yapay zekâ tarafından üretilen görsel, ses ve video içeriklerde dijital filigran kullanımı zorunlu hale gelecek.</p>', 'public/images/seed/teknoloji-yapay-zeka.svg', 'Veri güvenliği standartları yeniden tanımlanıyor.', (SELECT id FROM public.categories WHERE slug='teknoloji'), 'Zeynep Kaya', false, false, true, 3640, NOW() - INTERVAL '48 minutes'),
      ('meteoroloji-uyardi-kuvvetli-saganak', 'Meteoroloji uyardı: kuvvetli sağanak', 'Marmara ve Kuzey Ege genelinde akşam saatlerinden itibaren etkili olması beklenen kuvvetli yağış ve fırtınaya karşı tedbir çağrısı yapıldı.', '<p>Meteoroloji Genel Müdürlüğü son hava tahmin raporunu yayımlayarak İstanbul başta olmak üzere Marmara Bölgesi ve Kuzey Ege kıyıları için sarı kodlu kuvvetli sağanak uyarısında bulundu.</p><p>Rüzgârın saatte 60 kilometre hıza ulaşabileceği belirtilirken ani sel ve ulaşımda aksamalara karşı dikkatli olunması istendi.</p>', 'public/images/seed/gundem-meteoroloji.svg', 'Marmara genelinde yağışlı hava dalgası gece etkisini artıracak.', (SELECT id FROM public.categories WHERE slug='gundem'), 'Haber Merkezi', true, false, true, 9450, NOW() - INTERVAL '12 minutes'),
      ('dunya-genelinde-iklim-zirvesi-basladi', 'Dünya genelinde iklim zirvesi başladı', '140’tan fazla ülkenin temsilcisi karbon emisyonlarını azaltma ve temiz enerji finansmanı başlıklarını görüşmek üzere bir araya geldi.', '<p>Küresel sıcaklık artışını 1,5 derece eşiğinde sınırlamayı hedefleyen uluslararası iklim zirvesi yoğun diplomatik temaslarla açılışını yaptı.</p><p>Gelişmekte olan ülkelerin yenilenebilir enerji yatırımlarına aktarılacak yıllık finansman paketi öncelikli gündem maddesi oldu.</p>', 'public/images/seed/dunya-iklim.svg', 'Küresel iklim zirvesinde temiz enerji dönüşümü tartışılıyor.', (SELECT id FROM public.categories WHERE slug='dunya'), 'Selin Arslan', true, false, true, 8120, NOW() - INTERVAL '35 minutes'),
      ('universite-yerlestirme-takvimi-aciklandi', 'Üniversite yerleştirme takvimi açıklandı', 'Yükseköğretim Kurulu ve ÖSYM, yeni dönem sınav başvuru, oturum ve tercih takvimine ilişkin tüm detayları kamuoyuyla paylaştı.', '<p>Üniversite hayali kuran milyonlarca öğrencinin merakla beklediği sınav ve yerleştirme takvimi resmen duyuruldu.</p><p>Bu yıl veri bilimi, siber güvenlik ve yapay zekâ mühendisliği alanlarında yeni kontenjanlar açıldığı bildirildi.</p>', 'public/images/seed/egitim-yks.svg', 'Sınav ve yerleştirme takvimi netleşti.', (SELECT id FROM public.categories WHERE slug='egitim'), 'Ayşe Çelik', true, false, true, 6890, NOW() - INTERVAL '65 minutes'),
      ('muhalefetten-ortak-aciklama', 'Muhalefetten ortak açıklama', 'Meclis gündemindeki ekonomi ve yargı paketleri öncesinde bir araya gelen grup başkanvekilleri ortak basın toplantısı düzenledi.', '<p>TBMM Genel Kurulu''nda görüşülecek torba kanun teklifi öncesinde muhalefet partilerinin grup başkanvekilleri ortak değerlendirmelerde bulundu.</p>', 'public/images/seed/siyaset-meclis.svg', 'TBMM kulislerinde yoğun trafik yaşanıyor.', (SELECT id FROM public.categories WHERE slug='siyaset'), 'Kemal Öztürk', false, false, true, 7430, NOW() - INTERVAL '80 minutes'),
      ('kupada-ceyrek-final-eslesmeleri-belli-oldu', 'Kupada çeyrek final eşleşmeleri belli oldu', 'Türkiye Kupası’nda çekilen kura sonucunda futbolseverleri birbirinden heyecanlı derbi ve Anadolu mücadeleleri bekliyor.', '<p>Futbolda sezonun en prestijli organizasyonlarından Türkiye Kupası''nda çeyrek final eşleşmeleri çekilen kurayla netlik kazandı.</p>', 'public/images/seed/spor-kupa.svg', 'Kura çekimi kulüp temsilcilerinin katılımıyla yapıldı.', (SELECT id FROM public.categories WHERE slug='spor'), 'Burak Demir', false, false, true, 6510, NOW() - INTERVAL '110 minutes'),
      ('yeni-mufredat-taslagi-tartismaya-acildi', 'Yeni müfredat taslağı tartışmaya açıldı', 'Temel eğitimden ortaöğretime kadar ders içeriklerini sadeleştiren ve uygulama becerilerini öne çıkaran taslak görüşe sunuldu.', '<p>Beceri temelli yeni müfredat taslağı kamuoyunun ve eğitim paydaşlarının değerlendirmesine açıldı.</p>', 'public/images/seed/egitim-mufredat.svg', 'Eğitim paydaşları dijital platformdan görüş bildirebilecek.', (SELECT id FROM public.categories WHERE slug='egitim'), 'Ayşe Çelik', false, false, true, 5940, NOW() - INTERVAL '140 minutes'),
      ('sinirda-yeni-gecis-duzenlemesi', 'Sınırda yeni geçiş düzenlemesi', 'Gümrük kapılarında bekleme sürelerini yarıya indirecek dijital plaka tanıma ve hızlı peron sistemi devreye alındı.', '<p>Modernizasyon çalışmaları kapsamında kara sınır kapılarında yeni nesil temassız geçiş koridorları hizmete girdi.</p>', 'public/images/seed/turkiye-sinir.svg', 'İhracat tırları için kesintisiz geçiş dönemi başladı.', (SELECT id FROM public.categories WHERE slug='turkiye'), 'Murat Yıldırım', false, false, true, 5320, NOW() - INTERVAL '165 minutes'),
      ('merkez-bankasi-enflasyon-ve-likidite-adimlarini-degerlendirdi', 'Merkez Bankası enflasyon ve likidite adımlarını değerlendirdi', 'Para Politikası Kurulu toplantı özetinde fiyat istikrarı sağlanana kadar sıkı duruşun kararlılıkla sürdürüleceği vurgulandı.', '<p>Türkiye Cumhuriyet Merkez Bankası tarafından yayımlanan son değerlendirmede iç talep dengelenmesi ve hizmet enflasyonundaki katılığın kırılmasına yönelik göstergeler analiz edildi.</p>', 'public/images/seed/ekonomi-merkez.svg', 'Piyasalar Merkez Bankası mesajlarını izliyor.', (SELECT id FROM public.categories WHERE slug='ekonomi'), 'Emre Şahin', true, false, true, 4980, NOW() - INTERVAL '90 minutes'),
      ('ihracatta-yuksek-teknolojili-urun-payi-rekor-kirdi', 'İhracatta yüksek teknolojili ürün payı rekor kırdı', 'Savunma, havacılık, yazılım ve elektrikli otomotiv kalemlerindeki artış dış ticaret dengesine güçlü katkı verdi.', '<p>Açıklanan son dış ticaret verilerine göre imalat sanayi ihracatı içinde yüksek teknolojili ürünlerin payı tarihi zirvesine ulaştı.</p>', 'public/images/seed/ekonomi-ihracat.svg', 'Katma değerli sanayi ihracatı çift haneli büyüdü.', (SELECT id FROM public.categories WHERE slug='ekonomi'), 'Emre Şahin', false, false, true, 3190, NOW() - INTERVAL '210 minutes'),
      ('istanbulda-rayli-sistem-hatlarinda-gece-seferleri-genisletildi', 'İstanbul’da raylı sistem hatlarında gece seferleri genişletildi', 'Hafta sonları yoğun kullanılan metro hatlarına iki yeni bağlantı hattı daha eklenerek 24 saat kesintisiz ulaşım ağı büyütüldü.', '<p>İstanbul genelinde cuma ve cumartesi geceleri uygulanan kesintisiz metro seferlerine entegre otobüs ve deniz hatlarıyla yeni bir düzenleme eklendi.</p>', 'public/images/seed/gundem-ulasim.svg', 'Entegre gece seferleri yolcu yoğunluğunu rahatlattı.', (SELECT id FROM public.categories WHERE slug='gundem'), 'Haber Merkezi', false, false, true, 4120, NOW() - INTERVAL '190 minutes'),
      ('yerli-haberlesme-uydusu-yorunge-testlerini-basariyla-gecti', 'Yerli haberleşme uydusu yörünge testlerini başarıyla geçti', 'Milli mühendislik imkânlarıyla geliştirilen yeni nesil haberleşme uydusundan ilk yüksek hızlı veri sinyalleri alındı.', '<p>Yörüngeye yerleşmesinin ardından güneş panellerini açan yerli haberleşme uydusu ilk geniş bant aktarım testini başarıyla tamamladı.</p>', 'public/images/seed/teknoloji-uydu.svg', 'Uydu kontrol merkezinde testler tam not aldı.', (SELECT id FROM public.categories WHERE slug='teknoloji'), 'Zeynep Kaya', false, false, true, 3875, NOW() - INTERVAL '240 minutes'),
      ('cumhuriyet-donemi-modern-resim-seckisi-sanatseverlerle-bulustu', 'Cumhuriyet dönemi modern resim seçkisi sanatseverlerle buluştu', 'Özel koleksiyonlardan derlenen 120 nadir eser, restore edilen tarihi kültür merkezinde ziyarete açıldı.', '<p>Türk resim sanatının erken Cumhuriyet döneminden günümüze uzanan dönüşümünü belgeleyen kapsamlı retrospektif sergi kapılarını açtı.</p>', 'public/images/seed/kultur-sergi.svg', 'Sergi ilk haftasında yoğun ilgi gördü.', (SELECT id FROM public.categories WHERE slug='kultur-sanat'), 'Deniz Erdem', false, false, true, 2950, NOW() - INTERVAL '260 minutes'),
      ('mevsim-gecislerinde-bagisikligi-koruyan-uyku-ve-beslenme-rehberi', 'Mevsim geçişlerinde bağışıklığı koruyan uyku ve beslenme rehberi', 'Uzmanlar kış aylarında düzensiz uykunun bağışıklık direncini düşürdüğünü belirterek doğal beslenme önerilerini sıraladı.', '<p>Beslenme uzmanları yeterli su tüketimi, D vitamini takibi ve günde en az 7 saat kaliteli uykunun önemini vurguluyor.</p>', 'public/images/seed/yasam-saglik.svg', 'Düzenli yürüyüş ve mevsim sebzeleri kış direncinin temeli.', (SELECT id FROM public.categories WHERE slug='yasam'), 'Ceren Aydın', false, false, true, 3420, NOW() - INTERVAL '300 minutes');
  END IF;
END $$;
