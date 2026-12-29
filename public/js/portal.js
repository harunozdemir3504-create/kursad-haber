(function () {
  'use strict';

  const IS_SB = Boolean(window.__SUPABASE_MODE__);
  const FALLBACK_IMG = IS_SB ? './public/images/fallback.svg' : '/images/fallback.svg';
  const TZ = 'Europe/Istanbul';

  function toHref(p) {
    return IS_SB ? `#${p}` : p;
  }

  function getRoutePath() {
    if (IS_SB) {
      const h = location.hash.startsWith('#/') ? location.hash.slice(1) : '/';
      return h.split('?')[0] || '/';
    }
    return location.pathname || '/';
  }

  function getRouteSearch() {
    if (IS_SB) {
      const h = location.hash.startsWith('#/') ? location.hash.slice(1) : '/';
      const idx = h.indexOf('?');
      return idx >= 0 ? h.slice(idx) : '';
    }
    return location.search || '';
  }

  let STATE = window.__INITIAL_STATE__ || null;
  let livePollTimer = null;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeImg(url) {
    const clean = String(url || '').trim();
    return clean ? esc(clean) : FALLBACK_IMG;
  }

  function formatBrandHtml(title) {
    const parts = String(title || 'KÜRŞAD HABER').trim().split(/\s+/);
    if (parts.length <= 1) return esc(parts[0] || 'KÜRŞAD HABER');
    const last = parts.pop();
    return `${esc(parts.join(' '))} <i>${esc(last)}</i>`;
  }

  function fmtDateFull(iso) {
    try {
      return new Intl.DateTimeFormat('tr-TR', {
        timeZone: TZ,
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date(iso));
    } catch (_) {
      return '';
    }
  }

  function fmtTimeAgo(iso) {
    try {
      const diffMins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
      if (diffMins < 2) return 'Az önce';
      if (diffMins < 60) return `${diffMins} dk önce`;
      const diffHours = Math.floor(diffMins / 60);
      if (diffHours < 24) return `${diffHours} saat önce`;
      return fmtDateFull(iso);
    } catch (_) {
      return '';
    }
  }

  // İstanbul canlı saat ve tarih sayacı
  function startIstanbulClock() {
    const dateEl = $('#utilDate');
    const clkEl = $('#utilClock');

    function tick() {
      const now = new Date();
      if (dateEl) {
        dateEl.textContent = new Intl.DateTimeFormat('tr-TR', {
          timeZone: TZ,
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric'
        }).format(now);
      }
      if (clkEl) {
        const hms = new Intl.DateTimeFormat('tr-TR', {
          timeZone: TZ,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false
        }).format(now);
        clkEl.innerHTML = `${esc(hms)} <i>TR</i>`;
      }
    }

    tick();
    setInterval(tick, 1000);
  }

  // Okuma İlerleme Çubuğu (.progress)
  function updateReadingProgress() {
    const bar = $('#progressBar');
    if (!bar) return;
    if (!getRoutePath().startsWith('/haber/')) {
      bar.style.width = '0%';
      return;
    }
    const doc = document.documentElement;
    const max = doc.scrollHeight - doc.clientHeight;
    const pct = max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0;
    bar.style.width = pct.toFixed(1) + '%';
  }

  window.addEventListener('scroll', updateReadingProgress, { passive: true });

  // Reklam HTML oluşturucu
  function renderAdSlot(slot, extraClass = '') {
    const ad = STATE?.ads?.[slot];
    if (!ad) return '';

    if (ad.ad_type === 'html' && ad.html_code) {
      return `<div class="ad ad-html ${extraClass}" data-ad-slot="${esc(slot)}">
        <span class="adlabel">REKLAM</span>
        <div>${ad.html_code}</div>
      </div>`;
    }

    if (ad.ad_type === 'image' && ad.image_url) {
      const inner = `<span class="adlabel">SPONSORLU</span>
        <img src="${safeImg(ad.image_url)}" alt="Sponsorlu Reklam" loading="lazy" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'" />`;
      if (ad.link_url) {
        return `<a class="ad ${extraClass}" href="${esc(ad.link_url)}" target="_blank" rel="noopener noreferrer" data-ad-click="${esc(slot)}">${inner}</a>`;
      }
      return `<div class="ad ${extraClass}">${inner}</div>`;
    }

    return '';
  }

  // Üst kabuk, menü, son dakika bandı, canlı yayın şeridi ve footer'ı doldur
  function renderChrome() {
    if (!STATE) return;
    const s = STATE.settings || {};
    const u = STATE.util || {};
    const live = STATE.live || {};

    // Tema renkleri
    const themeEl = $('#theme-vars');
    if (themeEl) {
      const accent = s.accent || '#C1121F';
      const accentDark = s.accent_dark || '#8F000A';
      const ink = s.ink || '#0D0D0F';
      themeEl.textContent = `:root{--red:${accent};--red-d:${accentDark};--ink:${ink};}`;
    }

    // Üst bar (.util)
    const utilBar = $('#utilBar');
    if (utilBar) utilBar.hidden = s.show_util === false;

    const cityEl = $('#utilCity');
    if (cityEl) cityEl.textContent = u.city || s.wx_city || 'İstanbul';
    const wxEl = $('#utilWeather');
    if (wxEl) wxEl.textContent = u.weather || '—';

    const usdEl = $('#utilUsd');
    if (usdEl) {
      usdEl.textContent = u.usd || '—';
      usdEl.className = u.usdDir || '';
    }
    const eurEl = $('#utilEur');
    if (eurEl) {
      eurEl.textContent = u.eur || '—';
      eurEl.className = u.eurDir || '';
    }

    // Masthead
    const logoEl = $('#brandLogo');
    if (logoEl) {
      if (s.logo) {
        logoEl.src = s.logo;
        logoEl.hidden = false;
      } else {
        logoEl.hidden = true;
      }
    }
    const brandName = $('#brandName');
    if (brandName) brandName.innerHTML = formatBrandHtml(s.site_title);
    const brandSlogan = $('#brandSlogan');
    if (brandSlogan) brandSlogan.textContent = s.site_slogan || 'DOĞRU HABERİN ADRESİ';

    const searchForm = $('#searchForm');
    if (searchForm) searchForm.hidden = s.show_search === false;

    // Sosyal medya bağlantıları
    const socEl = $('#socialLinks');
    if (socEl) {
      if (s.show_social === false) {
        socEl.hidden = true;
      } else {
        socEl.hidden = false;
        const socials = [
          ['X', s.social_x],
          ['IG', s.social_ig],
          ['YT', s.social_yt],
          ['FB', s.social_fb]
        ].filter((x) => x[1]);
        socEl.innerHTML = socials
          .map(
            ([lbl, href]) =>
              `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" title="${esc(lbl)}">${esc(lbl)}</a>`
          )
          .join('');
      }
    }

    // Yapışkan Kategori Menüsü (.nav)
    const navEl = $('#navLinks');
    if (navEl) {
      const path = getRoutePath();
      const navCats = (STATE.categories || []).filter((c) => c.show_in_nav !== 0 && c.show_in_nav !== false);
      let html = `<a href="${toHref('/')}" data-nav="/" class="${path === '/' ? 'on' : ''}">ANA SAYFA</a>`;
      for (const c of navCats) {
        const navPath = `/kategori/${encodeURIComponent(c.slug)}`;
        const isOn = path === navPath;
        html += `<a href="${toHref(navPath)}" data-nav="${navPath}" class="${isOn ? 'on' : ''}">${esc(c.name)}</a>`;
      }
      html += `<a href="${toHref('/canli')}" data-nav="/canli" class="live ${path === '/canli' ? 'on' : ''}">CANLI YAYIN</a>`;
      navEl.innerHTML = html;
    }

    // Kırmızı Son Dakika Bandı (.ticker)
    renderTickerBar();

    // Siyah Canlı Yayın Uyarı Şeridi (.livebar)
    const liveAlert = $('#liveAlertBar');
    if (liveAlert) {
      const onCanliPage = getRoutePath() === '/canli';
      const showBanner = Boolean(live.on) && live.banner !== false && !onCanliPage;
      liveAlert.hidden = !showBanner;
      const titleEl = $('#liveAlertTitle');
      if (titleEl) titleEl.textContent = live.title || 'CANLI YAYIN';
    }

    // Alt Sponsor Reklamı (footer)
    const footerAdWrap = $('#footerAdWrap');
    if (footerAdWrap) {
      const adHtml = renderAdSlot('footer');
      footerAdWrap.innerHTML = adHtml;
      footerAdWrap.hidden = !adHtml;
    }

    // Bülten (.news)
    const nl = s.newsletter || {};
    const nlSec = $('#newsletterSec');
    if (nlSec) {
      nlSec.hidden = nl.on === false;
      const t1 = $('#newsTitle');
      const t2 = $('#newsText');
      const btn = $('#newsBtn');
      if (t1) t1.textContent = nl.title || 'Günün özeti her sabah 07.00’de';
      if (t2) t2.textContent = nl.text || 'Gündemi kaçırmamak için bültene katıl.';
      if (btn) btn.textContent = nl.btn || 'KATIL';
    }

    // Footer
    const fb = $('#footerBrand');
    if (fb) fb.innerHTML = formatBrandHtml(s.site_title);
    const fn = $('#footerNote');
    if (fn) fn.textContent = s.footer_note || '';
    const fc = $('#footerContact');
    if (fc) {
      const lines = [];
      if (s.contact_addr) lines.push(esc(s.contact_addr));
      if (s.contact_phone) lines.push(`Tel: ${esc(s.contact_phone)}`);
      if (s.contact_email) lines.push(`E-posta: ${esc(s.contact_email)}`);
      fc.innerHTML = lines.join('<br/>');
    }

    const fCats = $('#footerCats');
    if (fCats) {
      fCats.innerHTML = (STATE.categories || [])
        .slice(0, 7)
        .map((c) => `<li><a href="/kategori/${encodeURIComponent(c.slug)}" data-nav="/kategori/${encodeURIComponent(c.slug)}">${esc(c.name)}</a></li>`)
        .join('');
    }

    const fPages = $('#footerPages');
    if (fPages) {
      fPages.innerHTML = (STATE.pages || [])
        .map((p) => `<li><a href="/sayfa/${encodeURIComponent(p.slug)}" data-nav="/sayfa/${encodeURIComponent(p.slug)}">${esc(p.title)}</a></li>`)
        .join('');
    }

    const fFollow = $('#footerFollow');
    if (fFollow) {
      const links = [
        ['X (Twitter)', s.social_x],
        ['Instagram', s.social_ig],
        ['YouTube', s.social_yt],
        ['Facebook', s.social_fb]
      ].filter((x) => x[1]);
      fFollow.innerHTML =
        links.map(([n, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(n)}</a></li>`).join('') +
        `<li><a href="/canli" data-nav="/canli">Canlı Yayın Stüdyosu</a></li>`;
    }

    const fCopy = $('#footerCopy');
    if (fCopy) {
      const year = new Date().getFullYear();
      const tpl = s.copyright || '© {yıl} {site} — Tüm hakları saklıdır.';
      fCopy.textContent = tpl.replace('{yıl}', year).replace('{site}', s.site_title || 'KÜRŞAD HABER');
    }
  }

  function buildScrollingEntries(breakingList, forLowerThird = false) {
    const s = STATE?.settings || {};
    const mode = s.ticker_mode || 'both';
    const useCustom = forLowerThird ? s.lower_third_use_custom !== false : mode !== 'breaking';
    const useBreaking = forLowerThird ? mode !== 'custom' : mode !== 'custom';

    const customEntries = useCustom
      ? (Array.isArray(s.ticker_items) ? s.ticker_items : [])
          .filter((it) => it && it.active !== false && String(it.text || '').trim())
          .map((it) => ({ text: String(it.text).trim(), link: String(it.link || '').trim(), isInternal: false }))
      : [];

    const breakingEntries = useBreaking
      ? (breakingList || []).map((a) => ({
          text: a.title,
          link: `/haber/${encodeURIComponent(a.slug)}`,
          isInternal: true
        }))
      : [];

    return [...customEntries, ...breakingEntries];
  }

  function renderScrollingEntriesHtml(entries) {
    if (!entries.length) return '';
    let baseList = [...entries];
    while (baseList.length < 4) baseList = baseList.concat(entries);
    const doubled = baseList.concat(baseList);

    return doubled
      .map((item) => {
        if (item.isInternal && item.link) {
          return `<a href="${toHref(item.link)}" data-nav="${item.link}">${esc(item.text)}</a>`;
        }
        if (item.link) {
          const isInternalHash = item.link.startsWith('/');
          return isInternalHash
            ? `<a href="${toHref(item.link)}" data-nav="${item.link}">${esc(item.text)}</a>`
            : `<a href="${esc(item.link)}" target="_blank" rel="noopener noreferrer">${esc(item.text)}</a>`;
        }
        return `<span class="tick-txt">${esc(item.text)}</span>`;
      })
      .join('');
  }

  function renderTickerBar() {
    const s = STATE?.settings || {};
    const tickerBar = $('#tickerBar');
    const tickEl = $('#tick');
    const lblEl = $('#tickerLabel');
    if (!tickerBar || !tickEl) return;

    const entries = buildScrollingEntries(STATE?.breaking || [], false);
    if (s.ticker_on === false || entries.length === 0) {
      tickerBar.hidden = true;
      return;
    }

    tickerBar.hidden = false;
    if (lblEl) lblEl.textContent = s.ticker_label || 'SON DAKİKA';
    const spd = Math.max(12, Number(s.ticker_speed) || 55);
    tickEl.style.setProperty('--spd', `${spd}s`);
    tickEl.innerHTML = renderScrollingEntriesHtml(entries);
  }

  // Kart Şablonları
  function renderCard(a, showSpot = false) {
    const catColor = a.category_color || '#C1121F';
    const catName = a.category_name || 'Gündem';
    const href = `/haber/${encodeURIComponent(a.slug)}`;
    return `<a href="${href}" data-nav="${href}" class="c">
      <div class="thumb">
        <img src="${safeImg(a.cover_image)}" alt="${esc(a.title)}" loading="lazy" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'" />
        <span class="tag" style="--c:${esc(catColor)}">${esc(catName)}</span>
      </div>
      <h3>${esc(a.title)}</h3>
      ${showSpot && a.summary ? `<p class="spot-sm">${esc(a.summary)}</p>` : ''}
      <span class="time">${esc(fmtTimeAgo(a.published_at))}</span>
    </a>`;
  }

  function renderMostReadRail(items) {
    const s = STATE?.settings || {};
    const sideAd = renderAdSlot('side', 'ad-side');
    if (s.show_rail === false && !sideAd) return '';

    const railBox =
      s.show_rail === false
        ? ''
        : `<aside class="rail">
            <h2>EN ÇOK OKUNAN</h2>
            <ol>
              ${(items || [])
                .slice(0, 7)
                .map(
                  (a) =>
                    `<li><a href="/haber/${encodeURIComponent(a.slug)}" data-nav="/haber/${encodeURIComponent(a.slug)}"><h4>${esc(a.title)}</h4></a></li>`
                )
                .join('')}
            </ol>
          </aside>`;

    return `<div class="rail-col">${railBox}${sideAd}</div>`;
  }

  // ============================================================================
  // SAYFA GÖRÜNÜMLERİ
  // ============================================================================

  // 1. Ana Sayfa (/)
  function renderHomePage() {
    const main = $('#appMain');
    main.className = '';
    const articles = STATE.articles || [];

    if (!articles.length) {
      main.innerHTML = `<div class="wrap"><div class="empty">Henüz yayımlanmış haber bulunmuyor.</div></div>`;
      return;
    }

    const lead = articles[0];
    const stackItems = articles.slice(1, 6);
    const headerAd = renderAdSlot('header');

    const leadColor = lead.category_color || '#C1121F';
    const leadHref = `/haber/${encodeURIComponent(lead.slug)}`;

    const heroHtml = `
      <section class="hero">
        <a href="${leadHref}" data-nav="${leadHref}" class="lead">
          <div class="thumb">
            <img src="${safeImg(lead.cover_image)}" alt="${esc(lead.title)}" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'" />
            <span class="tag" style="--c:${esc(leadColor)}">${esc(lead.category_name || 'Manşet')}</span>
          </div>
          <h1>${esc(lead.title)}</h1>
          ${lead.summary ? `<p>${esc(lead.summary)}</p>` : ''}
          <span class="time">${esc(fmtDateFull(lead.published_at))}</span>
        </a>

        <div class="stack">
          ${stackItems
            .map((it) => {
              const h = `/haber/${encodeURIComponent(it.slug)}`;
              return `<a href="${h}" data-nav="${h}" class="it">
                <div class="it-meta">
                  <span class="ex" style="--c:${esc(it.category_color || '#C1121F')}">${esc(it.category_name || 'Gündem')}</span>
                  <span class="time">${esc(fmtDateFull(it.published_at))}</span>
                </div>
                <h3>${esc(it.title)}</h3>
              </a>`;
            })
            .join('')}
        </div>

        ${renderMostReadRail(STATE.mostRead)}
      </section>
    `;

    // Kategori Blokları (.sec & .secgrid)
    const homeCats = (STATE.categories || []).filter((c) => c.show_on_home !== 0 && c.show_on_home !== false);
    let sectionsHtml = '';
    let secIndex = 0;

    for (const cat of homeCats) {
      const catArticles = articles.filter((a) => a.category_id === cat.id || a.category_slug === cat.slug);
      if (!catArticles.length) continue;

      const cards = catArticles
        .slice(0, 7)
        .map((a, idx) => renderCard(a, idx === 0))
        .join('');

      const catHref = `/kategori/${encodeURIComponent(cat.slug)}`;
      sectionsHtml += `
        <section class="sec">
          <div class="sechead">
            <h2 style="--c:${esc(cat.color || '#C1121F')}">${esc(cat.name)}</h2>
            <span class="line"></span>
            <a href="${catHref}" data-nav="${catHref}">TÜMÜ →</a>
          </div>
          <div class="secgrid">${cards}</div>
        </section>
      `;

      secIndex += 1;
      if (secIndex === 2) {
        sectionsHtml += renderAdSlot('inline');
      }
    }

    main.innerHTML = `<div class="wrap">${headerAd}${heroHtml}${sectionsHtml}</div>`;
  }

  // 2. Kategori Sayfası (/kategori/:slug)
  async function renderCategoryPage(slug) {
    const main = $('#appMain');
    main.className = '';
    const cat = (STATE.categories || []).find((c) => c.slug === slug);

    const res = await fetch(`/api/articles?category=${encodeURIComponent(slug)}&limit=60`);
    const data = res.ok ? await res.json() : { items: [] };
    const items = data.items || [];

    const title = cat ? cat.name : slug.toUpperCase();
    const color = cat?.color || '#C1121F';
    document.title = `${title} Haberleri — ${STATE.settings?.site_title || 'KÜRŞAD HABER'}`;

    main.innerHTML = `
      <div class="wrap">
        ${renderAdSlot('header')}
        <div class="sechead" style="margin-bottom:24px">
          <h2 style="--c:${esc(color)};font-size:18px">${esc(title)}</h2>
          <span class="line"></span>
          <span class="time">${items.length} HABER</span>
        </div>
        ${
          items.length
            ? `<div class="catgrid">${items.map((a) => renderCard(a, false)).join('')}</div>`
            : `<div class="empty">Bu kategoride henüz yayımlanmış haber bulunmuyor.</div>`
        }
      </div>
    `;
  }

  // 3. Arama Sayfası (/ara?q=...)
  async function renderSearchPage() {
    const main = $('#appMain');
    main.className = '';
    const params = new URLSearchParams(getRouteSearch());
    const q = (params.get('q') || '').trim();
    const inp = $('#searchInput');
    if (inp) inp.value = q;

    document.title = q
      ? `"${q}" Arama Sonuçları — ${STATE.settings?.site_title || 'KÜRŞAD HABER'}`
      : `Arama — ${STATE.settings?.site_title || 'KÜRŞAD HABER'}`;

    if (!q) {
      main.innerHTML = `<div class="wrap"><div class="empty">Aramak istediğiniz kelimeyi üstteki arama kutusuna yazın.</div></div>`;
      return;
    }

    const res = await fetch(`/api/articles?q=${encodeURIComponent(q)}&limit=60`);
    const data = res.ok ? await res.json() : { items: [] };
    const items = data.items || [];

    main.innerHTML = `
      <div class="wrap">
        <div class="sechead" style="margin-bottom:24px">
          <h2>ARAMA: “${esc(q)}”</h2>
          <span class="line"></span>
          <span class="time">${items.length} SONUÇ</span>
        </div>
        ${
          items.length
            ? `<div class="catgrid">${items.map((a) => renderCard(a, false)).join('')}</div>`
            : `<div class="empty">“${esc(q)}” aramasıyla eşleşen haber bulunamadı.</div>`
        }
      </div>
    `;
  }

  // 4. Haber Detay Sayfası (/haber/:slug)
  function injectInlineAdIntoBody(htmlContent) {
    const inlineAd = renderAdSlot('inline');
    if (!inlineAd) return htmlContent;
    let count = 0;
    const injected = String(htmlContent || '').replace(/<\/p>/gi, (match) => {
      count += 1;
      return count === 2 ? `</p>${inlineAd}` : match;
    });
    return count < 2 ? `${injected}${inlineAd}` : injected;
  }

  async function renderArticlePage(slug) {
    const main = $('#appMain');
    main.className = '';

    let payload = null;
    if (STATE.initialArticle && STATE.initialArticle.article?.slug === slug) {
      payload = STATE.initialArticle;
      delete STATE.initialArticle;
    } else {
      const res = await fetch(`/api/articles/${encodeURIComponent(slug)}`);
      if (res.ok) {
        payload = await res.json();
        if (payload.mostRead) STATE.mostRead = payload.mostRead;
      }
    }

    if (!payload || !payload.article) {
      main.innerHTML = `<div class="wrap"><div class="empty">Aradığınız haber bulunamadı veya yayından kaldırıldı.</div></div>`;
      return;
    }

    const a = payload.article;
    const related = payload.related || [];
    document.title = `${a.title} — ${STATE.settings?.site_title || 'KÜRŞAD HABER'}`;

    const shareUrl = location.href;
    const bodyWithAd = injectInlineAdIntoBody(a.content || '');

    main.innerHTML = `
      <div class="wrap">
        ${renderAdSlot('header')}
        <div class="article">
          <article class="art">
            <div>
              <a href="/kategori/${encodeURIComponent(a.category_slug || 'gundem')}" data-nav="/kategori/${encodeURIComponent(a.category_slug || 'gundem')}" class="art-cat" style="--c:${esc(a.category_color || '#C1121F')}">
                ${esc(a.category_name || 'Gündem')}
              </a>
              ${a.is_breaking ? '<span class="art-breaking">SON DAKİKA</span>' : ''}
              ${!a.is_published ? '<span class="art-breaking" style="background:#8A5A00">TASLAK ÖNİZLEME</span>' : ''}
            </div>

            <h1>${esc(a.title)}</h1>
            ${a.summary ? `<p class="spot">${esc(a.summary)}</p>` : ''}

            <div class="byline">
              <span>YAZAR: <b>${esc(a.author || 'Haber Merkezi')}</b></span>
              <span>YAYIN: <b>${esc(fmtDateFull(a.published_at))}</b></span>
              <span>OKUNMA: <b>${new Intl.NumberFormat('tr-TR').format(a.views || 0)}</b></span>
            </div>

            <figure class="cover">
              <div class="thumb">
                <img src="${safeImg(a.cover_image)}" alt="${esc(a.title)}" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'" />
              </div>
              ${a.cover_caption ? `<figcaption>${esc(a.cover_caption)}</figcaption>` : ''}
            </figure>

            <div class="body">${bodyWithAd}</div>

            <div class="share">
              <button type="button" id="btnCopyLink">Bağlantıyı Kopyala</button>
              <a href="https://twitter.com/intent/tweet?text=${encodeURIComponent(a.title)}&url=${encodeURIComponent(shareUrl)}" target="_blank" rel="noopener noreferrer">X’te Paylaş</a>
              <a href="https://api.whatsapp.com/send?text=${encodeURIComponent(a.title + ' ' + shareUrl)}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
            </div>

            ${
              related.length
                ? `<section class="sec" style="border-top:1px solid var(--line);margin-top:20px">
                     <div class="sechead">
                       <h2>İLGİLİ HABERLER</h2>
                       <span class="line"></span>
                     </div>
                     <div class="catgrid">${related.map((r) => renderCard(r, false)).join('')}</div>
                   </section>`
                : ''
            }
          </article>

          ${renderMostReadRail(STATE.mostRead)}
        </div>
      </div>
    `;

    const copyBtn = $('#btnCopyLink');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(location.href);
          copyBtn.textContent = 'Kopyalandı ✓';
          setTimeout(() => (copyBtn.textContent = 'Bağlantıyı Kopyala'), 2000);
        } catch (_) {
          copyBtn.textContent = location.href;
        }
      });
    }

    updateReadingProgress();
  }

  // 5. Kurumsal Sayfalar (/sayfa/:slug)
  async function renderCorporatePage(slug) {
    const main = $('#appMain');
    main.className = '';

    let pg = null;
    if (STATE.initialPage && STATE.initialPage.slug === slug) {
      pg = STATE.initialPage;
      delete STATE.initialPage;
    } else {
      const res = await fetch(`/api/pages/${encodeURIComponent(slug)}`);
      if (res.ok) {
        const d = await res.json();
        pg = d.page;
      }
    }

    if (!pg) {
      main.innerHTML = `<div class="wrap"><div class="empty">Sayfa bulunamadı.</div></div>`;
      return;
    }

    document.title = `${pg.title} — ${STATE.settings?.site_title || 'KÜRŞAD HABER'}`;
    main.innerHTML = `
      <div class="wrap">
        <div class="corp-page">
          <h1>${esc(pg.title)}</h1>
          <div class="body">${pg.content || ''}</div>
        </div>
      </div>
    `;
  }

  // 6. Canlı Yayın Sayfası (/canli)
  function buildLowerThirdItemsHtml(breakingList) {
    let entries = buildScrollingEntries(breakingList, true);
    if (!entries.length) {
      entries = (STATE.articles || []).slice(0, 6).map((a) => ({
        text: a.title,
        link: `/haber/${encodeURIComponent(a.slug)}`,
        isInternal: true
      }));
    }
    if (!entries.length) return '<span class="tick-txt">Kürşad Haber canlı yayın akışı devam ediyor</span>';
    return renderScrollingEntriesHtml(entries);
  }

  function formatViewerChipHtml(live) {
    if (!live?.on) return 'YAYIN KAPALI';
    if (live.concurrentViewers !== null && live.concurrentViewers !== undefined) {
      return `İZLEYİCİ <b>${esc(live.formattedViewers || String(live.concurrentViewers))}</b>`;
    }
    if (!live.apiConfigured) {
      return `<span title="Admin panelinden YouTube Data API v3 anahtarı girildiğinde anlık izleyici sayısı gösterilir">CANLI AKIŞ</span>`;
    }
    return `CANLI AKIŞ`;
  }

  async function renderLivePage() {
    const main = $('#appMain');
    main.className = 'is-live-page';

    const live = STATE.live || {};
    const siteTitle = STATE.settings?.site_title || 'KÜRŞAD HABER';
    document.title = `${live.title || 'Canlı Yayın'} — ${siteTitle}`;

    const isOn = Boolean(live.on) && Boolean(live.embedUrl);
    const showChat = Boolean(live.on) && Boolean(live.chat_on);
    const showLowerThird = Boolean(live.on) && live.lower_third !== false;

    const railNews = (STATE.articles || []).slice(0, 8);

    main.innerHTML = `
      <section class="livehero">
        <div class="livebar2">
          <div class="wrap">
            <span class="lbadge ${live.on ? '' : 'is-off'}" id="livePageBadge">
              <i></i> <span id="liveBadgeText">${live.on ? 'CANLI' : 'ÇEVRİMDIŞI'}</span>
            </span>
            <span class="lt" id="livePageTitleBar">${esc(live.title || 'CANLI YAYIN')}</span>
            <div class="lv">
              <span id="liveViewerChip">${formatViewerChipHtml(live)}</span>
              ${isOn && showLowerThird ? `<button type="button" class="fs-btn" id="btnToggleLt" title="Alt bandı gizle/göster">ALT BANT</button>` : ''}
              ${isOn ? `<button type="button" class="fs-btn" id="btnStageFullscreen">⛶ TAM EKRAN</button>` : ''}
            </div>
          </div>
        </div>

        <div class="stage-outer">
          <div class="stage-grid ${showChat ? 'with-chat' : ''}" id="liveStageGrid">
            <div class="stage-frame" id="liveStage">
              <div class="stage">
                ${
                  isOn
                    ? `<iframe
                         id="ytLiveIframe"
                         src="${esc(live.embedUrl)}"
                         title="${esc(live.title || 'Canlı Yayın')}"
                         allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                         allowfullscreen
                       ></iframe>`
                    : `<div class="off">
                         <div class="off-logo">${formatBrandHtml(siteTitle)}</div>
                         <div>${esc(live.offline || 'Şu anda canlı yayın yok.')}</div>
                       </div>`
                }
              </div>
              <div class="lowerthird" id="liveLowerThird" ${showLowerThird && isOn ? '' : 'hidden'}>
                <div class="ltag">${esc(STATE.settings?.lower_third_label || 'SON DURUM')}</div>
                <div class="lscroll">
                  <div id="liveLowerScroll" style="--lt-spd:${Math.max(12, Number(STATE.settings?.lower_third_speed) || 42)}s">${buildLowerThirdItemsHtml(STATE.breaking)}</div>
                </div>
                <div class="stagemark">${esc(siteTitle)}</div>
              </div>
            </div>

            ${
              showChat
                ? `<aside class="livechat">
                     <div class="livechat-head">YOUTUBE CANLI SOHBET</div>
                     ${
                       live.chatUrl
                         ? `<iframe src="${esc(live.chatUrl)}" title="YouTube Canlı Sohbet"></iframe>`
                         : `<div class="livechat-empty">Canlı sohbet penceresi için yayının aktif bir YouTube Video ID’sine sahip olması gerekir.</div>`
                     }
                   </aside>`
                : ''
            }
          </div>
        </div>

        <div class="livemeta">
          <div>
            <h1 id="liveMetaHeading">${esc(live.title || 'CANLI YAYIN')}</h1>
            <p id="liveMetaNote">${esc(live.note || '')}</p>
          </div>
          <aside class="liverail">
            <h2>SON HABERLER &amp; YAYIN AKIŞI</h2>
            <div>
              ${railNews
                .map(
                  (n) => `<a href="/haber/${encodeURIComponent(n.slug)}" data-nav="/haber/${encodeURIComponent(n.slug)}">
                    <span class="lr-time">${esc(n.category_name || 'Gündem')} · ${esc(fmtTimeAgo(n.published_at))}</span>
                    ${esc(n.title)}
                  </a>`
                )
                .join('')}
            </div>
          </aside>
        </div>
      </section>
    `;

    const fsBtn = $('#btnStageFullscreen');
    const stageEl = $('#liveStage');
    if (fsBtn && stageEl) {
      fsBtn.addEventListener('click', () => {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else if (stageEl.requestFullscreen) {
          stageEl.requestFullscreen().catch(() => {});
        }
      });
    }

    const ltBtn = $('#btnToggleLt');
    if (ltBtn && stageEl) {
      ltBtn.addEventListener('click', () => {
        stageEl.classList.toggle('hide-lt');
      });
    }

    startLiveViewerPolling();
  }

  function stopLiveViewerPolling() {
    if (livePollTimer) {
      clearInterval(livePollTimer);
      livePollTimer = null;
    }
  }

  function startLiveViewerPolling() {
    stopLiveViewerPolling();
    livePollTimer = setInterval(async () => {
      if (getRoutePath() !== '/canli') {
        stopLiveViewerPolling();
        return;
      }
      try {
        const res = await fetch('/api/live/status');
        if (!res.ok) return;
        const data = await res.json();
        if (data.live) {
          const prevEmbed = STATE.live?.embedUrl;
          const prevOn = STATE.live?.on;
          STATE.live = data.live;

          const chip = $('#liveViewerChip');
          if (chip) chip.innerHTML = formatViewerChipHtml(data.live);

          if (data.breaking) {
            STATE.breaking = data.breaking;
            renderTickerBar();
            const lowerScroll = $('#liveLowerScroll');
            if (lowerScroll) lowerScroll.innerHTML = buildLowerThirdItemsHtml(data.breaking);
          }

          // Yayın yeni açıldı/kapandıysa veya video linki değiştiyse sahneyi yenile
          if (prevOn !== data.live.on || prevEmbed !== data.live.embedUrl) {
            renderChrome();
            renderLivePage();
          }
        }
      } catch (_) {
        // Ağ kesintisinde sessiz devam et
      }
    }, 30000);
  }

  // ============================================================================
  // ROUTER VE ETKİLEŞİMLER
  // ============================================================================

  async function routeCurrentUrl() {
    if (!IS_SB && location.hash.startsWith('#/')) {
      const target = location.hash.slice(1);
      history.replaceState(null, '', target);
    }

    stopLiveViewerPolling();
    renderChrome();

    const path = getRoutePath();
    if (path === '/' || path === '') {
      document.title = STATE.settings?.seo_title || `${STATE.settings?.site_title || 'KÜRŞAD HABER'} — Son Dakika Haberleri`;
      renderHomePage();
    } else if (path === '/canli') {
      await renderLivePage();
    } else if (path === '/ara') {
      await renderSearchPage();
    } else if (path.startsWith('/kategori/')) {
      const slug = decodeURIComponent(path.slice('/kategori/'.length).split('/')[0] || '');
      await renderCategoryPage(slug);
    } else if (path.startsWith('/haber/')) {
      const slug = decodeURIComponent(path.slice('/haber/'.length).split('/')[0] || '');
      await renderArticlePage(slug);
    } else if (path.startsWith('/sayfa/')) {
      const slug = decodeURIComponent(path.slice('/sayfa/'.length).split('/')[0] || '');
      await renderCorporatePage(slug);
    } else {
      renderHomePage();
    }

    updateReadingProgress();
  }

  function navigateTo(url) {
    if (IS_SB) {
      const targetHash = url.startsWith('#') ? url : `#${url}`;
      if (location.hash === targetHash) return;
      location.hash = targetHash;
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    if (url === location.pathname + location.search) return;
    history.pushState(null, '', url);
    window.scrollTo({ top: 0, behavior: 'instant' });
    routeCurrentUrl();
  }

  function bindGlobalEvents() {
    document.addEventListener('click', (e) => {
      const adLink = e.target.closest('[data-ad-click]');
      if (adLink) {
        const slot = adLink.getAttribute('data-ad-click');
        fetch(`/api/ads/${encodeURIComponent(slot)}/click`, { method: 'POST' }).catch(() => {});
      }

      const navLink = e.target.closest('a[data-nav]');
      if (!navLink) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      navigateTo(navLink.getAttribute('data-nav') || navLink.getAttribute('href'));
    });

    window.addEventListener(IS_SB ? 'hashchange' : 'popstate', () => {
      routeCurrentUrl();
    });

    const searchForm = $('#searchForm');
    if (searchForm) {
      searchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const q = ($('#searchInput')?.value || '').trim();
        navigateTo(q ? `/ara?q=${encodeURIComponent(q)}` : '/ara');
      });
    }

    const nlForm = $('#newsletterForm');
    if (nlForm) {
      nlForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const emailInput = $('#newsletterEmail');
        const msgEl = $('#newsFeedback');
        const email = (emailInput?.value || '').trim();
        if (!email) return;

        try {
          const res = await fetch('/api/newsletter', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
          });
          const data = await res.json();
          if (msgEl) {
            msgEl.hidden = false;
            msgEl.className = res.ok ? 'news-msg' : 'news-msg err';
            msgEl.textContent = data.message || data.error || 'İşlem tamamlandı.';
          }
          if (res.ok && emailInput) emailInput.value = '';
        } catch (_) {
          if (msgEl) {
            msgEl.hidden = false;
            msgEl.className = 'news-msg err';
            msgEl.textContent = 'Bağlantı hatası oluştu, lütfen tekrar deneyin.';
          }
        }
      });
    }
  }

  async function init() {
    startIstanbulClock();
    bindGlobalEvents();
    if (!STATE) {
      const res = await fetch('/api/bootstrap');
      const data = await res.json();
      if (!res.ok || data.error) {
        const main = $('#appMain');
        if (main) {
          main.innerHTML = `<div class="wrap"><div class="empty" style="max-width:680px;margin:20px auto;text-align:left;background:var(--soft);border:1px solid var(--line);padding:26px;border-radius:6px">
            <h2 style="margin:0 0 10px;color:var(--red)">Supabase Veritabanı Kurulumu Bekleniyor</h2>
            <p style="margin:0 0 10px;color:var(--ink)">Site Supabase projenize bağlandı ancak veritabanı tabloları henüz oluşturulmadı.</p>
            <p style="margin:0;font-size:13px;color:var(--mut)">Hata detayı: <code>${esc(data.error || 'Tablolar bulunamadı')}</code><br/>Supabase Dashboard → <b>SQL Editor</b> bölümünde <code>supabase/schema.sql</code> dosyasını bir kez çalıştırdıktan sonra sayfayı yenileyin.</p>
          </div></div>`;
        }
        return;
      }
      STATE = data;
    }
    await routeCurrentUrl();
  }

  init();
})();
