(function () {
  'use strict';

  const SUPABASE_URL = 'https://ikavdnklplldnjsuwzfh.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_BFdXbQ7_dP5nmPvuuhlHsw_ZNVxSgKA';

  window.__SUPABASE_MODE__ = true;
  window.__SUPABASE_URL__ = SUPABASE_URL;

  const nativeFetch = window.fetch.bind(window);
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true
    }
  });
  window.__SB_CLIENT__ = sb;

  // Varsayılan ayarlar (Supabase'de henüz kayıt yoksa)
  const DEFAULT_SITE_CONFIG = {
    site_title: 'KÜRŞAD HABER',
    site_slogan: 'DOĞRU HABERİN ADRESİ',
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
    }
  };

  const DEFAULT_LIVE_CONFIG = {
    on: true,
    url: 'https://www.youtube.com/watch?v=6ac6K6_37sE',
    youtube_api_key: '',
    title: 'CANLI YAYIN',
    note: 'Kürşad Haber canlı yayın stüdyosu ve sahadan anlık bağlantılarla günün sıcak gelişmeleri kesintisiz ekranda.',
    offline: 'Şu anda aktif canlı yayın bulunmuyor. Yeni yayın başladığında ekran otomatik güncellenecektir.',
    banner: true,
    lower_third: true,
    chat_on: false
  };

  // Yardımcılar
  function jsonResponse(data, status = 200) {
    return new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
  }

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

  function normalizeCoverUrl(url) {
    const u = String(url || '').trim();
    if (!u) return '';
    if (/^https?:\/\//i.test(u) || u.startsWith('data:')) return u;
    const inSubdir = /\/(admin|canli)(\/|$)/i.test(location.pathname);
    const prefix = inSubdir ? '../' : './';
    if (u.startsWith('/images/')) return `${prefix}public${u}`;
    if (u.startsWith('public/')) return `${prefix}${u}`;
    if (u.startsWith('./public/')) return inSubdir ? `../${u.slice(2)}` : u;
    return u;
  }

  function flattenArticle(row) {
    if (!row) return null;
    const cat = row.categories || row.category || null;
    return {
      ...row,
      cover_image: normalizeCoverUrl(row.cover_image),
      category_name: cat?.name || row.category_name || 'Gündem',
      category_slug: cat?.slug || row.category_slug || 'gundem',
      category_color: cat?.color || row.category_color || '#C1121F'
    };
  }

  function computeAdStatus(ad) {
    if (!ad.is_active) return 'disabled';
    const hasContent =
      (ad.ad_type === 'image' && String(ad.image_url || '').trim() !== '') ||
      (ad.ad_type === 'html' && String(ad.html_code || '').trim() !== '');
    if (!hasContent) return 'empty';
    const now = new Date();
    if (ad.start_date) {
      const s = new Date(ad.start_date.length === 10 ? `${ad.start_date}T00:00:00` : ad.start_date);
      if (!isNaN(s.getTime()) && now < s) return 'scheduled';
    }
    if (ad.end_date) {
      const e = new Date(ad.end_date.length === 10 ? `${ad.end_date}T23:59:59` : ad.end_date);
      if (!isNaN(e.getTime()) && now > e) return 'expired';
    }
    return 'active';
  }

  // ─── YouTube Link & Kanal ID Ayrıştırıcı ───────────────────────────────────
  function parseYouTubeInput(rawInput) {
    let input = String(rawInput || '').trim();
    if (!input) return { type: 'none', videoId: '', channelId: '', embedUrl: '', raw: '' };

    const iframeMatch = input.match(/src=["']([^"']+)["']/i);
    if (iframeMatch && iframeMatch[1]) input = iframeMatch[1].trim();

    if (/^UC[A-Za-z0-9_-]{22}$/.test(input)) {
      return {
        type: 'channel',
        videoId: '',
        channelId: input,
        embedUrl: `https://www.youtube.com/embed/live_stream?channel=${input}&autoplay=1&rel=0`,
        raw: rawInput
      };
    }
    if (/^[A-Za-z0-9_-]{11}$/.test(input)) {
      return {
        type: 'video',
        videoId: input,
        channelId: '',
        embedUrl: `https://www.youtube.com/embed/${input}?autoplay=1&rel=0`,
        raw: rawInput
      };
    }

    let urlStr = input;
    if (!/^https?:\/\//i.test(urlStr) && /^(www\.|m\.|youtube\.com|youtu\.be)/i.test(urlStr)) {
      urlStr = 'https://' + urlStr;
    }

    try {
      const u = new URL(urlStr);
      const host = u.hostname.replace(/^(www\.|m\.)/i, '').toLowerCase();
      if (host === 'youtu.be') {
        const vid = u.pathname.split('/').filter(Boolean)[0] || '';
        if (/^[A-Za-z0-9_-]{11}$/.test(vid)) {
          return { type: 'video', videoId: vid, channelId: '', embedUrl: `https://www.youtube.com/embed/${vid}?autoplay=1&rel=0`, raw: rawInput };
        }
      }
      if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
        const parts = u.pathname.split('/').filter(Boolean);
        if (parts[0] === 'embed' && parts[1] === 'live_stream') {
          const ch = u.searchParams.get('channel') || '';
          if (/^UC[A-Za-z0-9_-]{22}$/.test(ch)) {
            return { type: 'channel', videoId: '', channelId: ch, embedUrl: `https://www.youtube.com/embed/live_stream?channel=${ch}&autoplay=1&rel=0`, raw: rawInput };
          }
        }
        if (parts[0] === 'channel' && parts[1] && /^UC[A-Za-z0-9_-]{22}$/.test(parts[1])) {
          return { type: 'channel', videoId: '', channelId: parts[1], embedUrl: `https://www.youtube.com/embed/live_stream?channel=${parts[1]}&autoplay=1&rel=0`, raw: rawInput };
        }
        const vParam = u.searchParams.get('v');
        if (vParam && /^[A-Za-z0-9_-]{11}$/.test(vParam)) {
          return { type: 'video', videoId: vParam, channelId: '', embedUrl: `https://www.youtube.com/embed/${vParam}?autoplay=1&rel=0`, raw: rawInput };
        }
        if (['live', 'embed', 'shorts', 'v'].includes(parts[0]) && parts[1] && /^[A-Za-z0-9_-]{11}$/.test(parts[1])) {
          return { type: 'video', videoId: parts[1], channelId: '', embedUrl: `https://www.youtube.com/embed/${parts[1]}?autoplay=1&rel=0`, raw: rawInput };
        }
      }
    } catch (_) {}

    const chFallback = input.match(/(UC[A-Za-z0-9_-]{22})/);
    if (chFallback) {
      return { type: 'channel', videoId: '', channelId: chFallback[1], embedUrl: `https://www.youtube.com/embed/live_stream?channel=${chFallback[1]}&autoplay=1&rel=0`, raw: rawInput };
    }
    const vidFallback = input.match(/(?:v=|\/live\/|\/embed\/|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    if (vidFallback) {
      return { type: 'video', videoId: vidFallback[1], channelId: '', embedUrl: `https://www.youtube.com/embed/${vidFallback[1]}?autoplay=1&rel=0`, raw: rawInput };
    }
    return { type: 'custom', videoId: '', channelId: '', embedUrl: input, raw: rawInput };
  }

  // ─── YouTube Data API v3 Canlı İzleyici Sayacı (30 sn önbellekli) ──────────
  let liveCache = { fetchedAt: 0, key: '', target: '', viewers: null, activeVideoId: '', isLive: false, msg: '' };

  async function getLiveStatus(liveCfg, force = false) {
    const cfg = { ...DEFAULT_LIVE_CONFIG, ...(liveCfg || {}) };
    const parsed = parseYouTubeInput(cfg.url);
    const domain = location.hostname || 'localhost';
    const base = {
      on: Boolean(cfg.on),
      title: cfg.title || 'CANLI YAYIN',
      note: cfg.note || '',
      offline: cfg.offline || 'Şu anda canlı yayın yok.',
      banner: cfg.banner !== false,
      lower_third: cfg.lower_third !== false,
      chat_on: Boolean(cfg.chat_on),
      rawUrl: cfg.url || '',
      parsedType: parsed.type,
      embedUrl: cfg.on ? parsed.embedUrl : '',
      videoId: parsed.videoId,
      channelId: parsed.channelId,
      chatUrl: cfg.on && cfg.chat_on && parsed.videoId ? `https://www.youtube.com/live_chat?v=${encodeURIComponent(parsed.videoId)}&embed_domain=${encodeURIComponent(domain)}` : '',
      apiConfigured: Boolean(cfg.youtube_api_key),
      concurrentViewers: null,
      formattedViewers: '',
      isLiveOnYouTube: false,
      statusMessage: ''
    };

    if (!cfg.on) {
      base.statusMessage = 'Canlı yayın panelden kapalı durumda.';
      return base;
    }
    if (!cfg.url || !parsed.embedUrl) {
      base.statusMessage = 'Henüz YouTube yayın linki veya Kanal ID girilmedi.';
      return base;
    }
    if (!cfg.youtube_api_key) {
      base.statusMessage = 'Anlık izleyici sayacı için YouTube Data API v3 anahtarı girilmedi (yayın oynatıcısı aktif).';
      return base;
    }

    const now = Date.now();
    const target = `${parsed.type}:${parsed.videoId || parsed.channelId}`;
    if (!force && liveCache.key === cfg.youtube_api_key && liveCache.target === target && now - liveCache.fetchedAt < 30000) {
      const vid = liveCache.activeVideoId || parsed.videoId;
      return {
        ...base,
        videoId: vid,
        chatUrl: cfg.chat_on && vid ? `https://www.youtube.com/live_chat?v=${encodeURIComponent(vid)}&embed_domain=${encodeURIComponent(domain)}` : '',
        concurrentViewers: liveCache.viewers,
        formattedViewers: liveCache.viewers !== null ? new Intl.NumberFormat('tr-TR').format(liveCache.viewers) : '',
        isLiveOnYouTube: liveCache.isLive,
        statusMessage: liveCache.msg
      };
    }

    try {
      let vid = parsed.videoId;
      if (!vid && parsed.type === 'channel' && parsed.channelId) {
        const sr = await nativeFetch(`https://www.googleapis.com/youtube/v3/search?part=id&channelId=${encodeURIComponent(parsed.channelId)}&eventType=live&type=video&maxResults=1&key=${encodeURIComponent(cfg.youtube_api_key)}`);
        if (sr.ok) {
          const sd = await sr.json();
          vid = sd?.items?.[0]?.id?.videoId || '';
        }
      }
      if (!vid) {
        liveCache = { fetchedAt: now, key: cfg.youtube_api_key, target, viewers: null, activeVideoId: '', isLive: false, msg: 'Aktif YouTube canlı yayını tespit edilmedi.' };
      } else {
        const vr = await nativeFetch(`https://www.googleapis.com/youtube/v3/videos?part=liveStreamingDetails,snippet&id=${encodeURIComponent(vid)}&key=${encodeURIComponent(cfg.youtube_api_key)}`);
        if (!vr.ok) throw new Error(`HTTP ${vr.status}`);
        const vd = await vr.json();
        const item = vd?.items?.[0];
        const rawV = item?.liveStreamingDetails?.concurrentViewers;
        const numV = rawV !== undefined && rawV !== null ? Number(rawV) : null;
        liveCache = {
          fetchedAt: now,
          key: cfg.youtube_api_key,
          target,
          viewers: Number.isFinite(numV) ? numV : null,
          activeVideoId: vid,
          isLive: item?.snippet?.liveBroadcastContent === 'live' || numV !== null,
          msg: numV !== null ? 'Canlı izleyici sayısı YouTube API üzerinden güncellendi.' : 'Video bulundu ancak aktif izleyici verisi dönmüyor.'
        };
      }
    } catch (err) {
      liveCache = { fetchedAt: now, key: cfg.youtube_api_key, target, viewers: null, activeVideoId: parsed.videoId, isLive: false, msg: `YouTube API uyarısı: ${err.message}` };
    }

    const vid = liveCache.activeVideoId || parsed.videoId;
    return {
      ...base,
      videoId: vid,
      chatUrl: cfg.chat_on && vid ? `https://www.youtube.com/live_chat?v=${encodeURIComponent(vid)}&embed_domain=${encodeURIComponent(domain)}` : '',
      concurrentViewers: liveCache.viewers,
      formattedViewers: liveCache.viewers !== null ? new Intl.NumberFormat('tr-TR').format(liveCache.viewers) : '',
      isLiveOnYouTube: liveCache.isLive,
      statusMessage: liveCache.msg
    };
  }

  // ─── Canlı Döviz (USD/EUR) & İstanbul Hava Durumu ──────────────────────────
  const WMO_TR = {
    0: 'Açık', 1: 'Çoğunlukla Açık', 2: 'Parçalı Bulutlu', 3: 'Kapalı',
    45: 'Sisli', 48: 'Puslu', 51: 'Hafif Çisenti', 53: 'Çisenti', 55: 'Yoğun Çisenti',
    61: 'Hafif Yağmurlu', 63: 'Yağmurlu', 65: 'Kuvvetli Sağanak',
    71: 'Hafif Karlı', 73: 'Kar Yağışlı', 75: 'Yoğun Karlı',
    80: 'Sağanak Yağışlı', 81: 'Kuvvetli Sağanak', 95: 'Gök Gürültülü Sağanak'
  };

  let marketCache = { fetchedAt: 0, usd: '51,63', eur: '55,20', weather: '7° · Kapalı', usdDir: '', eurDir: '' };

  async function getUtilData(siteCfg, force = false) {
    const now = Date.now();
    if (force || now - marketCache.fetchedAt > 15 * 60 * 1000) {
      try {
        const fxR = await nativeFetch('https://open.er-api.com/v6/latest/USD');
        if (fxR.ok) {
          const fx = await fxR.json();
          const tryUsd = Number(fx?.rates?.TRY);
          const eurUsd = Number(fx?.rates?.EUR);
          if (tryUsd > 0) marketCache.usd = tryUsd.toFixed(2).replace('.', ',');
          if (tryUsd > 0 && eurUsd > 0) marketCache.eur = (tryUsd / eurUsd).toFixed(2).replace('.', ',');
        }
      } catch (_) {}
      try {
        const wxR = await nativeFetch('https://api.open-meteo.com/v1/forecast?latitude=41.0082&longitude=28.9784&current_weather=true');
        if (wxR.ok) {
          const wx = await wxR.json();
          const cw = wx?.current_weather;
          if (cw && cw.temperature !== undefined) {
            marketCache.weather = `${Math.round(Number(cw.temperature))}° · ${WMO_TR[cw.weathercode] || 'Bulutlu'}`;
          }
        }
      } catch (_) {}
      marketCache.fetchedAt = now;
    }

    const fxAuto = siteCfg?.fx_auto !== false;
    const wxAuto = siteCfg?.wx_auto !== false;
    return {
      city: siteCfg?.wx_city || 'İstanbul',
      usd: fxAuto ? marketCache.usd : (siteCfg?.fx_usd_manual || marketCache.usd),
      eur: fxAuto ? marketCache.eur : (siteCfg?.fx_eur_manual || marketCache.eur),
      usdDir: fxAuto ? marketCache.usdDir : '',
      eurDir: fxAuto ? marketCache.eurDir : '',
      weather: wxAuto ? marketCache.weather : (siteCfg?.wx_manual || marketCache.weather),
      fxAuto,
      wxAuto,
      autoSnapshot: { usd: marketCache.usd, eur: marketCache.eur, weather: marketCache.weather }
    };
  }

  // ─── Supabase Ayarları Oku / Kaydet ────────────────────────────────────────
  async function loadAllConfigs() {
    const { data, error } = await sb.from('settings').select('key, value');
    if (error) throw error;
    let site = { ...DEFAULT_SITE_CONFIG };
    let live = { ...DEFAULT_LIVE_CONFIG };
    for (const row of data || []) {
      if (row.key === 'site_config' && row.value) {
        site = { ...site, ...row.value, newsletter: { ...site.newsletter, ...(row.value.newsletter || {}) } };
      } else if (row.key === 'live_config' && row.value) {
        live = { ...live, ...row.value };
      }
    }
    return { site, live };
  }

  async function requireSession() {
    const { data } = await sb.auth.getSession();
    if (!data?.session?.user) {
      const err = new Error('Oturum açmanız gerekiyor.');
      err.status = 401;
      throw err;
    }
    return data.session.user;
  }

  async function ensureUniqueSlug(raw, excludeId = null) {
    const base = slugify(raw);
    let candidate = base;
    let n = 2;
    while (true) {
      let q = sb.from('articles').select('id').eq('slug', candidate);
      if (excludeId) q = q.neq('id', excludeId);
      const { data } = await q.maybeSingle();
      if (!data) return candidate;
      candidate = `${base}-${n++}`;
    }
  }

  // ─── /api/... İstek Yönlendirici (Supabase Bridge) ─────────────────────────
  async function handleApiRequest(urlObj, method, body) {
    const p = urlObj.pathname;
    const qs = urlObj.searchParams;

    // 1) PUBLIC BOOTSTRAP
    if (p === '/api/bootstrap' && method === 'GET') {
      const [{ site, live }, catRes, artRes, adsRes, pageRes] = await Promise.all([
        loadAllConfigs(),
        sb.from('categories').select('*').order('sort_order', { ascending: true }).order('id', { ascending: true }),
        sb.from('articles')
          .select('id,slug,title,summary,cover_image,cover_caption,category_id,author,is_breaking,is_pinned,is_published,views,published_at,updated_at,categories(name,slug,color)')
          .eq('is_published', true)
          .order('is_pinned', { ascending: false })
          .order('published_at', { ascending: false })
          .limit(80),
        sb.from('ads').select('*'),
        sb.from('pages').select('slug,title').order('sort_order', { ascending: true })
      ]);

      const [util, liveStatus] = await Promise.all([getUtilData(site), getLiveStatus(live)]);
      const articles = (artRes.data || []).map(flattenArticle);
      const breaking = articles.filter((a) => a.is_breaking).slice(0, 15);
      const mostRead = [...articles].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 7);
      const ads = {};
      for (const ad of adsRes.data || []) {
        if (computeAdStatus(ad) === 'active') {
          ads[ad.slot] = { ...ad, image_url: normalizeCoverUrl(ad.image_url) };
        }
      }
      return jsonResponse({
        settings: { ...site, live: { ...live, youtube_api_key: undefined } },
        util,
        live: liveStatus,
        categories: catRes.data || [],
        articles,
        breaking,
        mostRead,
        ads,
        pages: pageRes.data || []
      });
    }

    // 2) CANLI YAYIN DURUMU (30sn)
    if (p === '/api/live/status' && method === 'GET') {
      const { live } = await loadAllConfigs();
      const [liveStatus, brkRes] = await Promise.all([
        getLiveStatus(live),
        sb.from('articles').select('slug,title').eq('is_published', true).eq('is_breaking', true).order('published_at', { ascending: false }).limit(15)
      ]);
      return jsonResponse({ live: liveStatus, breaking: brkRes.data || [] });
    }

    // 3) HABER ARAMA / KATEGORİ FİLTRELEME
    if (p === '/api/articles' && method === 'GET') {
      const catSlug = qs.get('category') || '';
      const q = (qs.get('q') || '').trim().toLowerCase();
      const lim = Math.min(Number(qs.get('limit')) || 60, 100);
      let query = sb
        .from('articles')
        .select('id,slug,title,summary,cover_image,cover_caption,category_id,author,is_breaking,is_pinned,is_published,views,published_at,updated_at,categories(name,slug,color)')
        .eq('is_published', true)
        .order('published_at', { ascending: false })
        .limit(lim);
      const { data, error } = await query;
      if (error) throw error;
      let items = (data || []).map(flattenArticle);
      if (catSlug) items = items.filter((a) => a.category_slug === catSlug);
      if (q) {
        items = items.filter((a) =>
          `${a.title} ${a.summary} ${a.author} ${a.category_name}`.toLowerCase().includes(q)
        );
      }
      return jsonResponse({ items });
    }

    // 4) TEKİL HABER DETAYI + OKUNMA SAYACI
    if (p.startsWith('/api/articles/') && method === 'GET') {
      const slug = decodeURIComponent(p.slice('/api/articles/'.length));
      const { data: art, error } = await sb
        .from('articles')
        .select('*, categories(name,slug,color)')
        .eq('slug', slug)
        .maybeSingle();
      if (error) throw error;
      if (!art) return jsonResponse({ error: 'Haber bulunamadı.' }, 404);

      if (art.is_published) {
        sb.rpc('increment_article_views', { p_slug: slug }).then(() => {}).catch(() => {});
        art.views = (art.views || 0) + 1;
      }

      const [relRes, mrRes] = await Promise.all([
        sb.from('articles')
          .select('id,slug,title,summary,cover_image,category_id,published_at,categories(name,slug,color)')
          .eq('is_published', true)
          .neq('id', art.id)
          .order('published_at', { ascending: false })
          .limit(8),
        sb.from('articles')
          .select('id,slug,title,views,published_at,categories(name,slug,color)')
          .eq('is_published', true)
          .order('views', { ascending: false })
          .limit(7)
      ]);

      const relAll = (relRes.data || []).map(flattenArticle);
      const sameCat = relAll.filter((r) => r.category_id === art.category_id);
      const otherCat = relAll.filter((r) => r.category_id !== art.category_id);
      const related = [...sameCat, ...otherCat].slice(0, 4);

      return jsonResponse({
        article: flattenArticle(art),
        related,
        mostRead: (mrRes.data || []).map(flattenArticle)
      });
    }

    // 5) KURUMSAL SAYFA
    if (p.startsWith('/api/pages/') && method === 'GET') {
      const slug = decodeURIComponent(p.slice('/api/pages/'.length));
      const { data: page } = await sb.from('pages').select('*').eq('slug', slug).maybeSingle();
      if (!page) return jsonResponse({ error: 'Sayfa bulunamadı.' }, 404);
      return jsonResponse({ page });
    }

    // 6) BÜLTEN ABONELİĞİ
    if (p === '/api/newsletter' && method === 'POST') {
      const email = String(body?.email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return jsonResponse({ error: 'Lütfen geçerli bir e-posta adresi girin.' }, 400);
      }
      const { error } = await sb.from('subscribers').insert({ email });
      if (error && error.code === '23505') {
        return jsonResponse({ ok: true, message: 'Bu e-posta adresi zaten bültenimize kayıtlı.' });
      }
      if (error) throw error;
      return jsonResponse({ ok: true, message: 'Bülten aboneliğiniz başarıyla tamamlandı!' });
    }

    // 7) REKLAM TIKLAMA
    if (/^\/api\/ads\/[^/]+\/click$/.test(p) && method === 'POST') {
      const slot = decodeURIComponent(p.split('/')[3]);
      sb.rpc('increment_ad_clicks', { p_slot: slot }).then(() => {}).catch(() => {});
      return jsonResponse({ ok: true });
    }

    // =========================================================================
    // ADMIN AUTH (SUPABASE AUTH)
    // =========================================================================
    if (p === '/api/admin/login' && method === 'POST') {
      const email = String(body?.username || '').trim();
      const password = String(body?.password || '');
      if (!email || !password) return jsonResponse({ error: 'E-posta ve şifre zorunludur.' }, 400);
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) return jsonResponse({ error: 'Giriş başarısız: ' + (error.message || 'E-posta veya şifre hatalı.') }, 401);
      const u = data.user;
      return jsonResponse({
        ok: true,
        admin: { id: u.id, username: u.email, display_name: u.user_metadata?.display_name || u.email }
      });
    }

    if (p === '/api/admin/logout' && method === 'POST') {
      await sb.auth.signOut();
      return jsonResponse({ ok: true });
    }

    if (p === '/api/admin/me' && method === 'GET') {
      const u = await requireSession();
      return jsonResponse({
        admin: { id: u.id, username: u.email, display_name: u.user_metadata?.display_name || u.email }
      });
    }

    if (p === '/api/admin/password' && method === 'PUT') {
      await requireSession();
      const upd = {};
      if (body?.new_password && String(body.new_password).trim()) {
        if (String(body.new_password).length < 6) return jsonResponse({ error: 'Yeni şifre en az 6 karakter olmalıdır.' }, 400);
        upd.password = String(body.new_password);
      }
      if (body?.display_name) upd.data = { display_name: String(body.display_name).trim() };
      const { data, error } = await sb.auth.updateUser(upd);
      if (error) return jsonResponse({ error: error.message }, 400);
      const u = data.user;
      return jsonResponse({
        ok: true,
        admin: { id: u.id, username: u.email, display_name: u.user_metadata?.display_name || u.email }
      });
    }

    // =========================================================================
    // ADMIN STORAGE UPLOAD
    // =========================================================================
    if (p === '/api/admin/upload' && method === 'POST') {
      await requireSession();
      const file = body instanceof FormData ? body.get('file') : null;
      if (!file) return jsonResponse({ error: 'Dosya seçilmedi.' }, 400);
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
      const safeName = `${slugify(file.name.replace(/\.[^.]+$/, '')).slice(0, 40)}-${Date.now()}.${ext}`;
      const { error } = await sb.storage.from('media').upload(safeName, file, { upsert: true, contentType: file.type || undefined });
      if (error) return jsonResponse({ error: 'Görsel yüklenemedi: ' + error.message }, 400);
      const { data: pub } = sb.storage.from('media').getPublicUrl(safeName);
      return jsonResponse({ ok: true, url: pub.publicUrl, filename: safeName });
    }

    // =========================================================================
    // ADMIN DASHBOARD & UTIL REFRESH
    // =========================================================================
    if (p === '/api/admin/dashboard' && method === 'GET') {
      await requireSession();
      const [{ site, live }, artRes, adsRes, subRes] = await Promise.all([
        loadAllConfigs(),
        sb.from('articles')
          .select('id,slug,title,cover_image,category_id,author,is_breaking,is_pinned,is_published,views,published_at,categories(name,slug,color)')
          .order('published_at', { ascending: false }),
        sb.from('ads').select('*'),
        sb.from('subscribers').select('id', { count: 'exact', head: true })
      ]);

      const allArts = (artRes.data || []).map(flattenArticle);
      const publishedArts = allArts.filter((a) => a.is_published);
      const [liveStatus, util] = await Promise.all([getLiveStatus(live), getUtilData(site)]);

      return jsonResponse({
        stats: {
          totalArticles: allArts.length,
          publishedArticles: publishedArts.length,
          draftArticles: allArts.length - publishedArts.length,
          breakingArticles: publishedArts.filter((a) => a.is_breaking).length,
          totalViews: allArts.reduce((s, a) => s + (a.views || 0), 0),
          activeAdsCount: (adsRes.data || []).filter((a) => computeAdStatus(a) === 'active').length,
          subscribersCount: subRes.count || 0
        },
        liveStatus,
        util,
        utilConfig: {
          fx_auto: site.fx_auto !== false,
          wx_auto: site.wx_auto !== false,
          wx_city: site.wx_city || 'İstanbul',
          fx_usd_manual: site.fx_usd_manual || '',
          fx_eur_manual: site.fx_eur_manual || '',
          wx_manual: site.wx_manual || ''
        },
        recentArticles: allArts.slice(0, 6),
        topArticles: [...publishedArts].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 6)
      });
    }

    if (p === '/api/admin/util/refresh' && method === 'POST') {
      await requireSession();
      const { site } = await loadAllConfigs();
      const util = await getUtilData(site, true);
      return jsonResponse({ ok: true, util });
    }

    // =========================================================================
    // ADMIN ARTICLES CRUD
    // =========================================================================
    if (p === '/api/admin/articles' && method === 'GET') {
      await requireSession();
      const { data, error } = await sb
        .from('articles')
        .select('id,slug,title,summary,cover_image,category_id,author,is_breaking,is_pinned,is_published,views,published_at,categories(name,slug,color)')
        .order('is_pinned', { ascending: false })
        .order('published_at', { ascending: false });
      if (error) throw error;
      let items = (data || []).map(flattenArticle);
      const catId = qs.get('category_id');
      const filter = qs.get('filter');
      const q = (qs.get('q') || '').trim().toLowerCase();
      if (catId) items = items.filter((a) => String(a.category_id) === String(catId));
      if (filter === 'published') items = items.filter((a) => a.is_published);
      else if (filter === 'draft') items = items.filter((a) => !a.is_published);
      else if (filter === 'breaking') items = items.filter((a) => a.is_breaking);
      else if (filter === 'pinned') items = items.filter((a) => a.is_pinned);
      if (q) items = items.filter((a) => `${a.title} ${a.summary} ${a.author}`.toLowerCase().includes(q));
      return jsonResponse({ items });
    }

    if (p === '/api/admin/articles' && method === 'POST') {
      await requireSession();
      const title = String(body?.title || '').trim();
      if (!title) return jsonResponse({ error: 'Haber başlığı zorunludur.' }, 400);
      const slug = await ensureUniqueSlug(body?.slug || title);
      if (body?.is_pinned) {
        await sb.from('articles').update({ is_pinned: false }).eq('is_pinned', true);
      }
      const { data, error } = await sb
        .from('articles')
        .insert({
          slug,
          title,
          summary: String(body?.summary || '').trim(),
          content: String(body?.content || '').trim(),
          cover_image: String(body?.cover_image || '').trim(),
          cover_caption: String(body?.cover_caption || '').trim(),
          category_id: body?.category_id ? Number(body.category_id) : null,
          author: String(body?.author || 'Haber Merkezi').trim() || 'Haber Merkezi',
          is_breaking: Boolean(body?.is_breaking),
          is_pinned: Boolean(body?.is_pinned),
          is_published: body?.is_published !== false,
          published_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .select('*')
        .single();
      if (error) throw error;
      return jsonResponse({ ok: true, item: data });
    }

    if (/^\/api\/admin\/articles\/\d+\/toggle$/.test(p) && method === 'PATCH') {
      await requireSession();
      const id = Number(p.split('/')[4]);
      const field = body?.field;
      if (!['is_breaking', 'is_pinned', 'is_published'].includes(field)) {
        return jsonResponse({ error: 'Geçersiz alan.' }, 400);
      }
      const val = Boolean(body?.value);
      if (field === 'is_pinned' && val) {
        await sb.from('articles').update({ is_pinned: false }).neq('id', id);
      }
      const { data, error } = await sb
        .from('articles')
        .update({ [field]: val, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw error;
      return jsonResponse({ ok: true, item: data });
    }

    if (/^\/api\/admin\/articles\/\d+$/.test(p)) {
      await requireSession();
      const id = Number(p.split('/')[4]);
      if (method === 'GET') {
        const { data, error } = await sb.from('articles').select('*').eq('id', id).single();
        if (error) return jsonResponse({ error: 'Haber bulunamadı.' }, 404);
        return jsonResponse({ item: data });
      }
      if (method === 'PUT') {
        const title = String(body?.title || '').trim();
        if (!title) return jsonResponse({ error: 'Haber başlığı zorunludur.' }, 400);
        const slug = await ensureUniqueSlug(body?.slug || title, id);
        if (body?.is_pinned) {
          await sb.from('articles').update({ is_pinned: false }).neq('id', id);
        }
        const { data, error } = await sb
          .from('articles')
          .update({
            slug,
            title,
            summary: String(body?.summary || '').trim(),
            content: String(body?.content || '').trim(),
            cover_image: String(body?.cover_image || '').trim(),
            cover_caption: String(body?.cover_caption || '').trim(),
            category_id: body?.category_id ? Number(body.category_id) : null,
            author: String(body?.author || 'Haber Merkezi').trim() || 'Haber Merkezi',
            is_breaking: Boolean(body?.is_breaking),
            is_pinned: Boolean(body?.is_pinned),
            is_published: Boolean(body?.is_published),
            updated_at: new Date().toISOString()
          })
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;
        return jsonResponse({ ok: true, item: data });
      }
      if (method === 'DELETE') {
        const { error } = await sb.from('articles').delete().eq('id', id);
        if (error) throw error;
        return jsonResponse({ ok: true });
      }
    }

    // =========================================================================
    // ADMIN LIVE CONTROL
    // =========================================================================
    if (p === '/api/admin/live/parse' && method === 'POST') {
      return jsonResponse({ parsed: parseYouTubeInput(body?.url || '') });
    }

    if (p === '/api/admin/live' && method === 'GET') {
      await requireSession();
      const { live } = await loadAllConfigs();
      const parsed = parseYouTubeInput(live.url || '');
      const status = await getLiveStatus(live, qs.get('refresh') === '1');
      return jsonResponse({ config: live, parsed, status });
    }

    if (p === '/api/admin/live' && method === 'PUT') {
      await requireSession();
      const { live } = await loadAllConfigs();
      const nextLive = {
        ...live,
        on: Boolean(body?.on),
        url: String(body?.url || '').trim(),
        youtube_api_key: String(body?.youtube_api_key || '').trim(),
        title: String(body?.title || 'CANLI YAYIN').trim() || 'CANLI YAYIN',
        note: String(body?.note || '').trim(),
        offline: String(body?.offline || 'Şu anda canlı yayın yok.').trim(),
        banner: body?.banner !== false,
        lower_third: body?.lower_third !== false,
        chat_on: Boolean(body?.chat_on)
      };
      const { error } = await sb.from('settings').upsert({ key: 'live_config', value: nextLive, updated_at: new Date().toISOString() });
      if (error) throw error;
      liveCache.fetchedAt = 0;
      const parsed = parseYouTubeInput(nextLive.url);
      const status = await getLiveStatus(nextLive, true);
      return jsonResponse({ ok: true, config: nextLive, parsed, status });
    }

    // =========================================================================
    // ADMIN ADS
    // =========================================================================
    if (p === '/api/admin/ads' && method === 'GET') {
      await requireSession();
      const order = { header: 1, side: 2, inline: 3, footer: 4 };
      const { data, error } = await sb.from('ads').select('*');
      if (error) throw error;
      const items = (data || [])
        .sort((a, b) => (order[a.slot] || 99) - (order[b.slot] || 99))
        .map((ad) => ({ ...ad, effective_status: computeAdStatus(ad) }));
      return jsonResponse({ items });
    }

    if (/^\/api\/admin\/ads\/[^/]+$/.test(p) && method === 'PUT') {
      await requireSession();
      const slot = decodeURIComponent(p.split('/')[4]);
      const { data, error } = await sb
        .from('ads')
        .update({
          is_active: Boolean(body?.is_active),
          ad_type: body?.ad_type === 'html' ? 'html' : 'image',
          image_url: String(body?.image_url || '').trim(),
          link_url: String(body?.link_url || '').trim(),
          html_code: String(body?.html_code || ''),
          start_date: String(body?.start_date || '').trim(),
          end_date: String(body?.end_date || '').trim(),
          updated_at: new Date().toISOString()
        })
        .eq('slot', slot)
        .select('*')
        .single();
      if (error) throw error;
      return jsonResponse({ ok: true, item: { ...data, effective_status: computeAdStatus(data) } });
    }

    // =========================================================================
    // ADMIN CATEGORIES & PAGES
    // =========================================================================
    if (p === '/api/admin/categories' && method === 'GET') {
      await requireSession();
      const [catRes, artRes] = await Promise.all([
        sb.from('categories').select('*').order('sort_order', { ascending: true }).order('id', { ascending: true }),
        sb.from('articles').select('category_id')
      ]);
      const counts = {};
      for (const a of artRes.data || []) counts[a.category_id] = (counts[a.category_id] || 0) + 1;
      const items = (catRes.data || []).map((c) => ({ ...c, article_count: counts[c.id] || 0 }));
      return jsonResponse({ items });
    }

    if (p === '/api/admin/categories' && method === 'POST') {
      await requireSession();
      const name = String(body?.name || '').trim();
      if (!name) return jsonResponse({ error: 'Kategori adı zorunludur.' }, 400);
      const { data, error } = await sb
        .from('categories')
        .insert({
          slug: slugify(body?.slug || name),
          name,
          color: body?.color || '#C1121F',
          sort_order: Number(body?.sort_order) || 100,
          show_in_nav: body?.show_in_nav !== false,
          show_on_home: body?.show_on_home !== false
        })
        .select('*')
        .single();
      if (error) return jsonResponse({ error: error.message }, 400);
      return jsonResponse({ ok: true, item: data });
    }

    if (/^\/api\/admin\/categories\/\d+$/.test(p)) {
      await requireSession();
      const id = Number(p.split('/')[4]);
      if (method === 'PUT') {
        const { data, error } = await sb
          .from('categories')
          .update({
            slug: slugify(body?.slug || body?.name),
            name: String(body?.name || '').trim(),
            color: body?.color || '#C1121F',
            sort_order: Number(body?.sort_order) || 0,
            show_in_nav: Boolean(body?.show_in_nav),
            show_on_home: Boolean(body?.show_on_home)
          })
          .eq('id', id)
          .select('*')
          .single();
        if (error) return jsonResponse({ error: error.message }, 400);
        return jsonResponse({ ok: true, item: data });
      }
      if (method === 'DELETE') {
        const { error } = await sb.from('categories').delete().eq('id', id);
        if (error) throw error;
        return jsonResponse({ ok: true });
      }
    }

    if (p === '/api/admin/pages' && method === 'GET') {
      await requireSession();
      const { data, error } = await sb.from('pages').select('*').order('sort_order', { ascending: true });
      if (error) throw error;
      return jsonResponse({ items: data || [] });
    }

    if (/^\/api\/admin\/pages\/[^/]+$/.test(p) && method === 'PUT') {
      await requireSession();
      const slug = decodeURIComponent(p.split('/')[4]);
      const { data, error } = await sb
        .from('pages')
        .update({ title: String(body?.title || '').trim(), content: String(body?.content || ''), updated_at: new Date().toISOString() })
        .eq('slug', slug)
        .select('*')
        .single();
      if (error) throw error;
      return jsonResponse({ ok: true, item: data });
    }

    // =========================================================================
    // ADMIN SETTINGS & SUBSCRIBERS
    // =========================================================================
    if (p === '/api/admin/settings' && method === 'GET') {
      await requireSession();
      const { site } = await loadAllConfigs();
      const util = await getUtilData(site);
      return jsonResponse({ settings: site, util });
    }

    if (p === '/api/admin/settings' && method === 'PUT') {
      await requireSession();
      const { site } = await loadAllConfigs();
      const nextSite = {
        ...site,
        ...body,
        newsletter: body?.newsletter ? { ...site.newsletter, ...body.newsletter } : site.newsletter
      };
      delete nextSite.live;
      const { error } = await sb.from('settings').upsert({ key: 'site_config', value: nextSite, updated_at: new Date().toISOString() });
      if (error) throw error;
      const util = await getUtilData(nextSite);
      return jsonResponse({ ok: true, settings: nextSite, util });
    }

    if (p === '/api/admin/subscribers' && method === 'GET') {
      await requireSession();
      const { data, error } = await sb.from('subscribers').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return jsonResponse({ items: data || [] });
    }

    if (/^\/api\/admin\/subscribers\/\d+$/.test(p) && method === 'DELETE') {
      await requireSession();
      const id = Number(p.split('/')[4]);
      const { error } = await sb.from('subscribers').delete().eq('id', id);
      if (error) throw error;
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: 'Desteklenmeyen API isteği: ' + p }, 404);
  }

  // Global fetch yakalayıcı: yalnızca /api/... isteklerini Supabase'e yönlendirir
  window.fetch = async function (input, init = {}) {
    const rawUrl = typeof input === 'string' ? input : input?.url || '';
    if (rawUrl.startsWith('/api/')) {
      try {
        const urlObj = new URL(rawUrl, location.origin);
        const method = String(init.method || 'GET').toUpperCase();
        let body = null;
        if (init.body instanceof FormData) {
          body = init.body;
        } else if (typeof init.body === 'string' && init.body) {
          try {
            body = JSON.parse(init.body);
          } catch (_) {
            body = init.body;
          }
        }
        return await handleApiRequest(urlObj, method, body);
      } catch (err) {
        const status = err?.status || 500;
        return jsonResponse({ error: err?.message || 'Supabase bağlantı hatası.' }, status);
      }
    }
    return nativeFetch(input, init);
  };
})();
