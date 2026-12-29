(function () {
  'use strict';

  const IS_SB = Boolean(window.__SUPABASE_MODE__);
  const FALLBACK_IMG = IS_SB ? '../public/images/fallback.svg' : '/images/fallback.svg';
  const siteHref = (p) => (IS_SB ? `../#${p}` : p);
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  let currentAdmin = null;
  let activeTab = 'dashboard';
  let categoriesCache = [];
  let liveAdminTimer = null;

  const TAB_TITLES = {
    dashboard: 'Özet (Dashboard)',
    articles: 'Haberler & Son Dakika Yönetimi',
    ticker: 'Geçişli Yazılar (Kayan Bant Yönetimi)',
    live: 'Canlı Yayın Kontrol Merkezi',
    ads: 'Reklam & Sponsor Yönetimi',
    categories: 'Kategoriler & Kurumsal Sayfalar',
    settings: 'Site Ayarları (A’dan Z’ye Özelleştirme)'
  };

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    try {
      return new Intl.DateTimeFormat('tr-TR', {
        timeZone: 'Europe/Istanbul',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date(iso));
    } catch (_) {
      return iso;
    }
  }

  function fmtNum(n) {
    return new Intl.NumberFormat('tr-TR').format(Number(n) || 0);
  }

  function toast(msg, isErr = false) {
    const stack = $('#toastStack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = isErr ? 'toast err' : 'toast';
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }

  async function api(url, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (opts.body && !(opts.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(url, { ...opts, headers });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && url !== '/api/admin/login' && url !== '/api/admin/me') {
      showLoginScreen();
      throw new Error(data.error || 'Oturum süresi doldu.');
    }
    if (!res.ok) {
      throw new Error(data.error || 'İşlem sırasında bir hata oluştu.');
    }
    return data;
  }

  async function uploadImageFile(file) {
    const fd = new FormData();
    fd.append('file', file);
    const data = await api('/api/admin/upload', { method: 'POST', body: fd });
    return data.url;
  }

  function updateSidebarLiveDot(isOn) {
    const dot = $('#sbLiveDot');
    if (dot) dot.classList.toggle('on', Boolean(isOn));
  }

  function clearLiveTimer() {
    if (liveAdminTimer) {
      clearInterval(liveAdminTimer);
      liveAdminTimer = null;
    }
  }

  // Canlı Yayın Durum Başlığı Metni Üretici
  function buildLiveHeadlineHtml(status) {
    if (!status?.on) {
      return {
        dotOff: true,
        headline: '⚫ Çevrimdışı • Canlı Yayın Kapalı',
        sub: 'Sitedeki siyah canlı yayın bandı gizli, /canli sayfasında çevrimdışı mesajı gösteriliyor.'
      };
    }
    if (status.concurrentViewers !== null && status.concurrentViewers !== undefined) {
      return {
        dotOff: false,
        headline: `🔴 Yayında • ${status.formattedViewers || fmtNum(status.concurrentViewers)} Anlık İzleyici`,
        sub: `${status.statusMessage || 'YouTube Data API v3 ile 30 sn’de bir güncellenir.'}`
      };
    }
    return {
      dotOff: false,
      headline: `🔴 Yayında • ${status.apiConfigured ? 'İzleyici Verisi Bekleniyor' : 'Yayın Aktif (Sayaç İçin API Anahtarı Girilmedi)'}`,
      sub: status.statusMessage || 'YouTube oynatıcısı yayında.'
    };
  }

  function renderLabeledSwitch(id, field, checked, variant, onText, offText) {
    const swCls = variant === 'red' ? 'sw sw-red' : variant === 'amber' ? 'sw sw-amber' : 'sw';
    const stCls = checked ? `sw-state on-${variant}` : 'sw-state';
    return `<label class="sw-pill">
      <span class="${swCls}">
        <input type="checkbox" data-quick-toggle="${id}" data-field="${field}" data-variant="${variant}" data-on="${esc(onText)}" data-off="${esc(offText)}" ${checked ? 'checked' : ''} />
        <span class="sw-track"></span>
      </span>
      <span class="${stCls}">${esc(checked ? onText : offText)}</span>
    </label>`;
  }

  // ============================================================================
  // 1. ÖZET (DASHBOARD)
  // ============================================================================

  async function renderDashboard() {
    const box = $('#tabContainer');
    box.innerHTML = `<div class="card">Yükleniyor...</div>`;
    const data = await api('/api/admin/dashboard');
    const st = data.stats;
    const lv = data.liveStatus;
    const util = data.util || {};
    const uc = data.utilConfig || {};
    updateSidebarLiveDot(lv?.on);

    const lvInfo = buildLiveHeadlineHtml(lv);

    box.innerHTML = `
      <div class="live-pulse-box" id="dashLiveBox">
        <div class="live-pulse-left">
          <span class="pulse-dot ${lvInfo.dotOff ? 'off' : ''}" id="dashLiveDot"></span>
          <div>
            <div class="live-pulse-title" id="dashLiveHeadline">${esc(lvInfo.headline)}</div>
            <div class="live-pulse-sub" id="dashLiveSub">${esc(lvInfo.sub)}</div>
          </div>
        </div>
        <div style="display:flex;gap:10px">
          <button type="button" class="btn btn-sm" id="btnDashGoLive">Canlı Yayını Yönet →</button>
          <a href="${siteHref('/canli')}" target="_blank" class="btn btn-primary btn-sm">/canli Ekranı ↗</a>
        </div>
      </div>

      <div class="stats-grid">
        <div class="stat-card">
          <div class="lbl">Toplam Haber</div>
          <div class="val">${fmtNum(st.totalArticles)}</div>
          <div class="sub">${fmtNum(st.publishedArticles)} yayında · ${fmtNum(st.draftArticles)} taslak</div>
        </div>
        <div class="stat-card">
          <div class="lbl">Toplam Okunma</div>
          <div class="val">${fmtNum(st.totalViews)}</div>
          <div class="sub">Tüm haberlerin toplam görüntülenmesi</div>
        </div>
        <div class="stat-card">
          <div class="lbl">Aktif Son Dakika</div>
          <div class="val" style="color:var(--red)">${fmtNum(st.breakingArticles)}</div>
          <div class="sub">Üst kırmızı bant ve TV alt bandında</div>
        </div>
        <div class="stat-card">
          <div class="lbl">Aktif Reklam / Abone</div>
          <div class="val">${fmtNum(st.activeAdsCount)} <span style="font-size:16px;color:var(--mut)">/ 4</span></div>
          <div class="sub">${fmtNum(st.subscribersCount)} e-posta bülteni abonesi</div>
        </div>
      </div>

      <!-- Üst Bar Hızlı Yönetim: Döviz Kurları & Hava Durumu -->
      <form class="card" id="dashUtilForm">
        <div class="card-head">
          <div>
            <h2>🌤️ Üst Bar Hızlı Kontrol: Hava Durumu, Dolar &amp; Euro</h2>
            <p>Otomatik API ile canlı çekebilir veya kapatıp istediğiniz değeri buradan anında değiştirebilirsiniz.</p>
          </div>
          <button type="button" class="btn btn-sm" id="btnDashRefreshUtil">🔄 API’den Şimdi Çek</button>
        </div>

        <div class="util-preview-bar" id="dashUtilPreview">
          <span>Sitede Şu An Görünen:</span>
          <span>${esc(util.city || 'İstanbul')} <b>${esc(util.weather || '—')}</b></span>
          <span>|</span>
          <span>Dolar <b>${esc(util.usd || '—')}</b></span>
          <span>|</span>
          <span>Euro <b>${esc(util.eur || '—')}</b></span>
        </div>

        <div class="form-grid" style="margin-bottom:12px">
          <div style="background:var(--soft);padding:14px;border-radius:7px;border:1px solid var(--line)">
            <div style="margin-bottom:10px">
              <label class="sw-wrap">
                <span class="sw"><input type="checkbox" id="dFxAuto" ${uc.fx_auto !== false ? 'checked' : ''} /><span class="sw-track"></span></span>
                <span><b>Döviz Kurları Otomatik API</b> (Anlık: USD ${esc(util.autoSnapshot?.usd || '—')} · EUR ${esc(util.autoSnapshot?.eur || '—')})</span>
              </label>
            </div>
            <div class="form-grid">
              <div class="field" style="margin-bottom:0">
                <label>Manuel Dolar Kuru</label>
                <input type="text" id="dUsdManual" class="inp" value="${esc(uc.fx_usd_manual || util.usd || '')}" placeholder="Örn: 51,65" />
              </div>
              <div class="field" style="margin-bottom:0">
                <label>Manuel Euro Kuru</label>
                <input type="text" id="dEurManual" class="inp" value="${esc(uc.fx_eur_manual || util.eur || '')}" placeholder="Örn: 55,26" />
              </div>
            </div>
          </div>

          <div style="background:var(--soft);padding:14px;border-radius:7px;border:1px solid var(--line)">
            <div style="margin-bottom:10px">
              <label class="sw-wrap">
                <span class="sw"><input type="checkbox" id="dWxAuto" ${uc.wx_auto !== false ? 'checked' : ''} /><span class="sw-track"></span></span>
                <span><b>Hava Durumu Otomatik API</b> (Anlık: ${esc(util.autoSnapshot?.weather || '—')})</span>
              </label>
            </div>
            <div class="form-grid">
              <div class="field" style="margin-bottom:0">
                <label>Şehir Adı</label>
                <input type="text" id="dWxCity" class="inp" value="${esc(uc.wx_city || 'İstanbul')}" placeholder="İstanbul" />
              </div>
              <div class="field" style="margin-bottom:0">
                <label>Manuel Hava Durumu</label>
                <input type="text" id="dWxManual" class="inp" value="${esc(uc.wx_manual || util.weather || '')}" placeholder="Örn: 12° · Güneşli" />
              </div>
            </div>
          </div>
        </div>

        <button type="submit" class="btn btn-primary">💾 Döviz &amp; Hava Durumu Ayarlarını Kaydet</button>
      </form>

      <div class="form-grid">
        <div class="card">
          <div class="card-head">
            <div>
              <h2>Son Eklenen Haberler</h2>
              <p>Son Dakika ve Ana Manşet aynı anda açık olabilir. Ana Manşet her zaman tek haberde aktif olur.</p>
            </div>
            <button type="button" class="btn btn-sm" data-goto-tab="articles">Tüm Haberler →</button>
          </div>
          <div class="table-wrap">
            <table class="tbl">
              <thead>
                <tr>
                  <th>Haber</th>
                  <th>Son Dakika</th>
                  <th>Ana Manşet</th>
                </tr>
              </thead>
              <tbody>
                ${(data.recentArticles || [])
                  .map(
                    (a) => `<tr>
                      <td>
                        <div class="art-title">${esc(a.title)}</div>
                        <div class="art-sub">${esc(a.category_name || 'Gündem')} · ${esc(fmtDate(a.published_at))}</div>
                      </td>
                      <td>${renderLabeledSwitch(a.id, 'is_breaking', a.is_breaking, 'red', 'AÇIK', 'KAPALI')}</td>
                      <td>${renderLabeledSwitch(a.id, 'is_pinned', a.is_pinned, 'amber', 'MANŞET', 'KAPALI')}</td>
                    </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <div>
              <h2>En Çok Okunan Haberler</h2>
              <p>Sitedeki sağ “EN ÇOK OKUNAN” listesini oluşturan popüler içerikler.</p>
            </div>
          </div>
          <div class="table-wrap">
            <table class="tbl">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Başlık</th>
                  <th>Okunma</th>
                </tr>
              </thead>
              <tbody>
                ${(data.topArticles || [])
                  .map(
                    (a, i) => `<tr>
                      <td style="font-weight:900;color:var(--red)">${i + 1}</td>
                      <td>
                        <a href="${siteHref('/haber/' + encodeURIComponent(a.slug))}" target="_blank" class="art-title" style="display:block">${esc(a.title)}</a>
                        <div class="art-sub">${esc(a.category_name || 'Gündem')}</div>
                      </td>
                      <td><b>${fmtNum(a.views)}</b></td>
                    </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    $('#btnDashGoLive')?.addEventListener('click', () => switchTab('live'));
    $$('[data-goto-tab]', box).forEach((b) =>
      b.addEventListener('click', () => switchTab(b.getAttribute('data-goto-tab')))
    );

    $('#btnDashRefreshUtil')?.addEventListener('click', async () => {
      try {
        toast('Güncel kurlar ve hava durumu çekiliyor...');
        await api('/api/admin/util/refresh', { method: 'POST' });
        toast('Güncel veriler API’den yenilendi!');
        renderDashboard();
      } catch (err) {
        toast(err.message, true);
      }
    });

    $('#dashUtilForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/admin/settings', {
          method: 'PUT',
          body: JSON.stringify({
            fx_auto: $('#dFxAuto').checked,
            fx_usd_manual: $('#dUsdManual').value.trim(),
            fx_eur_manual: $('#dEurManual').value.trim(),
            wx_auto: $('#dWxAuto').checked,
            wx_city: $('#dWxCity').value.trim() || 'İstanbul',
            wx_manual: $('#dWxManual').value.trim()
          })
        });
        toast('Üst bar döviz ve hava durumu güncellendi!');
        renderDashboard();
      } catch (err) {
        toast(err.message, true);
      }
    });

    bindQuickToggleSwitches(box, () => renderDashboard());

    // Dashboard açıkken canlı yayın izleyici sayacını 30 sn'de bir otomatik yenile
    liveAdminTimer = setInterval(async () => {
      if (activeTab !== 'dashboard') return clearLiveTimer();
      try {
        const lvRes = await api('/api/admin/live');
        const info = buildLiveHeadlineHtml(lvRes.status);
        updateSidebarLiveDot(lvRes.status?.on);
        const dEl = $('#dashLiveDot');
        const hEl = $('#dashLiveHeadline');
        const sEl = $('#dashLiveSub');
        if (dEl) dEl.className = `pulse-dot ${info.dotOff ? 'off' : ''}`;
        if (hEl) hEl.textContent = info.headline;
        if (sEl) sEl.textContent = info.sub;
      } catch (_) {}
    }, 30000);
  }

  function bindQuickToggleSwitches(root, onAfterPinChange) {
    $$('[data-quick-toggle]', root).forEach((chk) => {
      chk.addEventListener('change', async () => {
        const id = chk.getAttribute('data-quick-toggle');
        const field = chk.getAttribute('data-field');
        const variant = chk.getAttribute('data-variant') || 'green';
        const onText = chk.getAttribute('data-on') || 'AÇIK';
        const offText = chk.getAttribute('data-off') || 'KAPALI';
        const pill = chk.closest('.sw-pill');
        const stateEl = pill?.querySelector('.sw-state');

        const syncLabel = (isOn) => {
          if (!stateEl) return;
          stateEl.textContent = isOn ? onText : offText;
          stateEl.className = isOn ? `sw-state on-${variant}` : 'sw-state';
        };
        syncLabel(chk.checked);

        try {
          await api(`/api/admin/articles/${id}/toggle`, {
            method: 'PATCH',
            body: JSON.stringify({ field, value: chk.checked })
          });
          const labels = {
            is_breaking: chk.checked
              ? 'Haber SON DAKİKA bandına eklendi!'
              : 'Haber SON DAKİKA bandından çıkarıldı.',
            is_pinned: chk.checked
              ? 'Ana Manşet sabitlendi (önceki manşet otomatik kaldırıldı).'
              : 'Ana manşet sabitlemesi kaldırıldı.',
            is_published: chk.checked ? 'Haber yayına alındı.' : 'Haber taslağa çekildi (sitede gizli).'
          };
          toast(labels[field] || 'Güncellendi.');
          if (field === 'is_pinned' && onAfterPinChange) {
            onAfterPinChange();
          }
        } catch (err) {
          chk.checked = !chk.checked;
          syncLabel(chk.checked);
          toast(err.message, true);
        }
      });
    });
  }

  // ============================================================================
  // 2. HABERLER & SON DAKİKA YÖNETİMİ
  // ============================================================================

  let articleFilters = { q: '', category_id: '', filter: 'all' };

  async function ensureCategoriesLoaded() {
    const data = await api('/api/admin/categories');
    categoriesCache = data.items || [];
    return categoriesCache;
  }

  async function renderArticlesTab() {
    await ensureCategoriesLoaded();
    const box = $('#tabContainer');

    box.innerHTML = `
      <div class="card">
        <div class="card-head">
          <div>
            <h2>Haber Listesi &amp; Hızlı Yayın Anahtarları</h2>
            <p>“Son Dakika” anahtarını açtığınız haberler kırmızı üst banda ve canlı yayın sarı alt bandına anında düşer.</p>
          </div>
          <button type="button" class="btn btn-primary" id="btnNewArticle">+ Yeni Haber Ekle</button>
        </div>

        <div class="filter-bar">
          <input type="search" id="fltQuery" class="inp inp-search" placeholder="Başlık, özet veya yazar ara..." value="${esc(articleFilters.q)}" />
          <select id="fltCat" class="inp">
            <option value="">Tüm Kategoriler</option>
            ${categoriesCache
              .map(
                (c) =>
                  `<option value="${c.id}" ${String(articleFilters.category_id) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`
              )
              .join('')}
          </select>
          <select id="fltStatus" class="inp">
            <option value="all" ${articleFilters.filter === 'all' ? 'selected' : ''}>Tüm Durumlar</option>
            <option value="breaking" ${articleFilters.filter === 'breaking' ? 'selected' : ''}>🔥 Son Dakika Olanlar</option>
            <option value="pinned" ${articleFilters.filter === 'pinned' ? 'selected' : ''}>📌 Ana Manşet</option>
            <option value="published" ${articleFilters.filter === 'published' ? 'selected' : ''}>✅ Yayında Olanlar</option>
            <option value="draft" ${articleFilters.filter === 'draft' ? 'selected' : ''}>📝 Taslaklar</option>
          </select>
        </div>

        <div class="table-wrap" id="articlesTableWrap">Yükleniyor...</div>
      </div>
    `;

    $('#btnNewArticle')?.addEventListener('click', () => openArticleEditor(null));

    let debounce = null;
    $('#fltQuery')?.addEventListener('input', (e) => {
      articleFilters.q = e.target.value;
      clearTimeout(debounce);
      debounce = setTimeout(loadArticlesTable, 240);
    });
    $('#fltCat')?.addEventListener('change', (e) => {
      articleFilters.category_id = e.target.value;
      loadArticlesTable();
    });
    $('#fltStatus')?.addEventListener('change', (e) => {
      articleFilters.filter = e.target.value;
      loadArticlesTable();
    });

    await loadArticlesTable();
  }

  async function loadArticlesTable() {
    const wrap = $('#articlesTableWrap');
    if (!wrap) return;

    const qs = new URLSearchParams();
    if (articleFilters.q) qs.set('q', articleFilters.q);
    if (articleFilters.category_id) qs.set('category_id', articleFilters.category_id);
    if (articleFilters.filter && articleFilters.filter !== 'all') qs.set('filter', articleFilters.filter);

    const data = await api(`/api/admin/articles?${qs.toString()}`);
    const items = data.items || [];

    if (!items.length) {
      wrap.innerHTML = `<div style="padding:36px;text-align:center;color:var(--mut)">Filtreyle eşleşen haber bulunamadı.</div>`;
      return;
    }

    wrap.innerHTML = `
      <table class="tbl">
        <thead>
          <tr>
            <th>Haber</th>
            <th>Kategori</th>
            <th>Okunma</th>
            <th>Son Dakika</th>
            <th>Ana Manşet</th>
            <th>Yayında</th>
            <th style="text-align:right">İşlemler</th>
          </tr>
        </thead>
        <tbody>
          ${items
            .map(
              (a) => `<tr>
                <td>
                  <div class="art-cell">
                    <img class="art-thumb" src="${esc(a.cover_image || FALLBACK_IMG)}" alt="" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'" />
                    <div>
                      <div class="art-title">${esc(a.title)}</div>
                      <div class="art-sub">${esc(a.author)} · ${esc(fmtDate(a.published_at))}</div>
                    </div>
                  </div>
                </td>
                <td>
                  <span class="badge" style="background:${esc(a.category_color || '#C1121F')}18;color:${esc(a.category_color || '#C1121F')}">
                    ${esc(a.category_name || 'Genel')}
                  </span>
                </td>
                <td><b>${fmtNum(a.views)}</b></td>
                <td>${renderLabeledSwitch(a.id, 'is_breaking', a.is_breaking, 'red', 'AÇIK', 'KAPALI')}</td>
                <td>${renderLabeledSwitch(a.id, 'is_pinned', a.is_pinned, 'amber', 'MANŞET', 'KAPALI')}</td>
                <td>${renderLabeledSwitch(a.id, 'is_published', a.is_published, 'green', 'YAYINDA', 'TASLAK')}</td>
                <td style="text-align:right;white-space:nowrap">
                  <button type="button" class="btn btn-sm" data-edit-art="${a.id}">Düzenle</button>
                  <a href="${siteHref('/haber/' + encodeURIComponent(a.slug))}" target="_blank" class="btn btn-sm" title="Sitede Gör">↗</a>
                  <button type="button" class="btn btn-danger btn-sm" data-del-art="${a.id}">Sil</button>
                </td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
    `;

    bindQuickToggleSwitches(wrap, () => loadArticlesTable());

    $$('[data-edit-art]', wrap).forEach((btn) =>
      btn.addEventListener('click', () => openArticleEditor(Number(btn.getAttribute('data-edit-art'))))
    );

    $$('[data-del-art]', wrap).forEach((btn) =>
      btn.addEventListener('click', async () => {
        const id = Number(btn.getAttribute('data-del-art'));
        if (!confirm('Bu haberi kalıcı olarak silmek istediğinize emin misiniz?')) return;
        try {
          await api(`/api/admin/articles/${id}`, { method: 'DELETE' });
          toast('Haber silindi.');
          loadArticlesTable();
        } catch (err) {
          toast(err.message, true);
        }
      })
    );
  }

  // Haber Ekleme / Düzenleme + Zengin Metin Editörü
  async function openArticleEditor(articleId) {
    await ensureCategoriesLoaded();
    let item = {
      title: '',
      slug: '',
      summary: '',
      content: '<p></p>',
      cover_image: '',
      cover_caption: '',
      category_id: categoriesCache[0]?.id || '',
      author: currentAdmin?.display_name || 'Haber Merkezi',
      is_breaking: 0,
      is_pinned: 0,
      is_published: 1
    };

    if (articleId) {
      const res = await api(`/api/admin/articles/${articleId}`);
      item = res.item;
    }

    const box = $('#tabContainer');
    box.innerHTML = `
      <div class="card">
        <div class="card-head">
          <div>
            <h2>${articleId ? 'Haberi Düzenle' : 'Yeni Haber Oluştur'}</h2>
            <p>Haber metnini zengin editörle biçimlendirebilir, kapak fotoğrafı yükleyebilir ve yayın seçeneklerini belirleyebilirsiniz.</p>
          </div>
          <button type="button" class="btn" id="btnBackToList">← Haber Listesine Dön</button>
        </div>

        <form id="articleForm">
          <div class="form-grid" style="grid-template-columns: 2fr 1fr; align-items: start">
            <div>
              <div class="field">
                <label>Haber Başlığı *</label>
                <input type="text" id="artTitle" class="inp" style="font-size:16px;font-weight:700" value="${esc(item.title)}" placeholder="Örn: Merkez Bankası faiz kararını açıkladı" required />
              </div>

              <div class="field">
                <label>Özet (Spot Metni)</label>
                <textarea id="artSummary" class="inp" rows="3" placeholder="Manşet altında ve haber girişinde görünecek 1-2 cümlelik özet...">${esc(item.summary)}</textarea>
              </div>

              <div class="field">
                <label>Haber Metni (Zengin Metin Editörü)</label>
                <div class="editor-box">
                  <div class="editor-toolbar" id="edToolbar">
                    <button type="button" class="ed-btn" data-cmd="bold" title="Kalın"><b>K</b></button>
                    <button type="button" class="ed-btn" data-cmd="italic" title="İtalik"><i>İ</i></button>
                    <button type="button" class="ed-btn" data-cmd="underline" title="Altı Çizili"><u>A</u></button>
                    <button type="button" class="ed-btn" data-block="H2" title="Ara Başlık">Ara Başlık (H2)</button>
                    <button type="button" class="ed-btn" data-block="H3" title="Alt Başlık">Alt Başlık (H3)</button>
                    <button type="button" class="ed-btn" data-block="P" title="Normal Paragraf">Paragraf</button>
                    <button type="button" class="ed-btn" data-block="BLOCKQUOTE" title="Alıntı">“ Alıntı ”</button>
                    <button type="button" class="ed-btn" data-cmd="insertUnorderedList" title="Madde Listesi">• Liste</button>
                    <button type="button" class="ed-btn" data-cmd="insertOrderedList" title="Numaralı Liste">1. Liste</button>
                    <button type="button" class="ed-btn" id="btnEdLink">🔗 Bağlantı</button>
                    <button type="button" class="ed-btn" id="btnEdImage">🖼️ Görsel Yükle</button>
                    <button type="button" class="ed-btn" id="btnEdYoutube">▶️ YouTube Ekle</button>
                    <button type="button" class="ed-btn" id="btnEdSource" style="margin-left:auto">&lt;/&gt; HTML Kaynak</button>
                  </div>
                  <div class="editor-area" id="edVisual" contenteditable="true">${item.content || '<p></p>'}</div>
                  <textarea class="editor-source" id="edSource" hidden></textarea>
                </div>
              </div>
            </div>

            <div>
              <div class="card" style="background:var(--soft);margin-bottom:16px">
                <h3 style="margin:0 0 14px;font-size:14px">Yayın &amp; Manşet Seçenekleri</h3>

                <div style="display:flex;flex-direction:column;gap:14px">
                  <label class="sw-wrap">
                    <span class="sw sw-red">
                      <input type="checkbox" id="artBreaking" ${item.is_breaking ? 'checked' : ''} />
                      <span class="sw-track"></span>
                    </span>
                    <div>
                      <div style="font-weight:700">🔥 Son Dakika Haberi</div>
                      <div style="font-size:11.5px;color:var(--mut)">Kırmızı üst banda ve canlı yayın sarı bandına düşer</div>
                    </div>
                  </label>

                  <label class="sw-wrap">
                    <span class="sw sw-amber">
                      <input type="checkbox" id="artPinned" ${item.is_pinned ? 'checked' : ''} />
                      <span class="sw-track"></span>
                    </span>
                    <div>
                      <div style="font-weight:700">📌 Ana Manşet (Sabitle)</div>
                      <div style="font-size:11.5px;color:var(--mut)">Ana sayfa sol büyük manşete sabitler</div>
                    </div>
                  </label>

                  <label class="sw-wrap">
                    <span class="sw">
                      <input type="checkbox" id="artPublished" ${item.is_published ? 'checked' : ''} />
                      <span class="sw-track"></span>
                    </span>
                    <div>
                      <div style="font-weight:700">✅ Yayında</div>
                      <div style="font-size:11.5px;color:var(--mut)">Kapatırsanız Taslak olarak saklanır</div>
                    </div>
                  </label>
                </div>

                <hr style="border:0;border-top:1px solid var(--line);margin:16px 0" />

                <div class="field">
                  <label>Kategori</label>
                  <select id="artCategory" class="inp">
                    ${categoriesCache
                      .map(
                        (c) =>
                          `<option value="${c.id}" ${Number(item.category_id) === Number(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`
                      )
                      .join('')}
                  </select>
                </div>

                <div class="field">
                  <label>Yazar / Muhabir Adı</label>
                  <input type="text" id="artAuthor" class="inp" value="${esc(item.author)}" />
                </div>

                <div class="field" style="margin-bottom:0">
                  <label>Özel URL Uzantısı (İsteğe Bağlı)</label>
                  <input type="text" id="artSlug" class="inp" value="${esc(item.slug)}" placeholder="Otomatik oluşturulur" />
                </div>
              </div>

              <div class="card" style="margin-bottom:16px">
                <h3 style="margin:0 0 12px;font-size:14px">Kapak Görseli (16:9)</h3>
                <div class="upload-box">
                  <img id="artCoverPreview" class="upload-preview" src="${esc(item.cover_image || FALLBACK_IMG)}" alt="Kapak Önizleme" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'" />
                  <div style="display:flex;gap:8px;margin-bottom:8px">
                    <label class="btn btn-dark btn-sm" style="flex:1;cursor:pointer">
                      📁 Bilgisayardan Yükle
                      <input type="file" id="artCoverFile" accept="image/*" hidden />
                    </label>
                  </div>
                  <input type="text" id="artCoverUrl" class="inp" placeholder="veya görsel URL'si (/uploads/...)" value="${esc(item.cover_image)}" />
                </div>
                <div class="field" style="margin-top:10px;margin-bottom:0">
                  <label>Görsel Alt Yazısı</label>
                  <input type="text" id="artCaption" class="inp" value="${esc(item.cover_caption)}" placeholder="Fotoğraf açıklaması (isteğe bağlı)" />
                </div>
              </div>

              <button type="submit" class="btn btn-primary" style="width:100%;padding:12px;font-size:14.5px">
                💾 ${articleId ? 'Değişiklikleri Kaydet' : 'Haberi Kaydet ve Yayınla'}
              </button>
            </div>
          </div>
        </form>
      </div>
    `;

    $('#btnBackToList')?.addEventListener('click', () => renderArticlesTab());

    // Kapak görseli yükleme
    const coverFile = $('#artCoverFile');
    const coverUrl = $('#artCoverUrl');
    const coverPrev = $('#artCoverPreview');

    coverFile?.addEventListener('change', async () => {
      const f = coverFile.files?.[0];
      if (!f) return;
      try {
        toast('Görsel yükleniyor...');
        const url = await uploadImageFile(f);
        coverUrl.value = url;
        coverPrev.src = url;
        toast('Kapak görseli yüklendi.');
      } catch (err) {
        toast(err.message, true);
      }
    });

    coverUrl?.addEventListener('input', () => {
      coverPrev.src = coverUrl.value.trim() || FALLBACK_IMG;
    });

    // Zengin Metin Editörü Etkileşimleri
    setupRichEditor($('#edVisual'), $('#edSource'), $('#edToolbar'));

    $('#articleForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const visual = $('#edVisual');
      const source = $('#edSource');
      const htmlContent = !source.hidden ? source.value : visual.innerHTML;

      const payload = {
        title: $('#artTitle').value.trim(),
        slug: $('#artSlug').value.trim(),
        summary: $('#artSummary').value.trim(),
        content: htmlContent,
        cover_image: $('#artCoverUrl').value.trim(),
        cover_caption: $('#artCaption').value.trim(),
        category_id: $('#artCategory').value,
        author: $('#artAuthor').value.trim(),
        is_breaking: $('#artBreaking').checked,
        is_pinned: $('#artPinned').checked,
        is_published: $('#artPublished').checked
      };

      try {
        if (articleId) {
          await api(`/api/admin/articles/${articleId}`, {
            method: 'PUT',
            body: JSON.stringify(payload)
          });
          toast('Haber başarıyla güncellendi!');
        } else {
          await api('/api/admin/articles', {
            method: 'POST',
            body: JSON.stringify(payload)
          });
          toast('Yeni haber başarıyla eklendi!');
        }
        renderArticlesTab();
      } catch (err) {
        toast(err.message, true);
      }
    });
  }

  function setupRichEditor(visualEl, sourceEl, toolbarEl) {
    if (!visualEl || !toolbarEl) return;

    $$('[data-cmd]', toolbarEl).forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!sourceEl.hidden) return;
        visualEl.focus();
        document.execCommand(btn.getAttribute('data-cmd'), false, null);
      });
    });

    $$('[data-block]', toolbarEl).forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!sourceEl.hidden) return;
        visualEl.focus();
        document.execCommand('formatBlock', false, btn.getAttribute('data-block'));
      });
    });

    $('#btnEdLink', toolbarEl)?.addEventListener('click', () => {
      if (!sourceEl.hidden) return;
      const url = prompt('Eklenecek bağlantı adresi (https://...):', 'https://');
      if (url && url !== 'https://') {
        visualEl.focus();
        document.execCommand('createLink', false, url);
      }
    });

    $('#btnEdImage', toolbarEl)?.addEventListener('click', () => {
      if (!sourceEl.hidden) return;
      const fileInp = $('#hiddenEditorFile');
      fileInp.value = '';
      fileInp.onchange = async () => {
        const f = fileInp.files?.[0];
        if (!f) return;
        try {
          toast('Görsel yükleniyor...');
          const url = await uploadImageFile(f);
          visualEl.focus();
          document.execCommand(
            'insertHTML',
            false,
            `<figure><img src="${esc(url)}" alt="Haber görseli" /></figure><p></p>`
          );
          toast('Görsel metne eklendi.');
        } catch (err) {
          toast(err.message, true);
        }
      };
      fileInp.click();
    });

    $('#btnEdYoutube', toolbarEl)?.addEventListener('click', async () => {
      if (!sourceEl.hidden) return;
      const raw = prompt('YouTube video linkini yapıştırın:');
      if (!raw) return;
      try {
        const { parsed } = await api('/api/admin/live/parse', {
          method: 'POST',
          body: JSON.stringify({ url: raw })
        });
        if (parsed?.embedUrl) {
          const cleanEmbed = parsed.embedUrl.replace('autoplay=1&', '');
          visualEl.focus();
          document.execCommand(
            'insertHTML',
            false,
            `<div class="vid"><iframe src="${esc(cleanEmbed)}" allowfullscreen></iframe></div><p></p>`
          );
        }
      } catch (err) {
        toast(err.message, true);
      }
    });

    const srcBtn = $('#btnEdSource', toolbarEl);
    srcBtn?.addEventListener('click', () => {
      const showingSource = !sourceEl.hidden;
      if (showingSource) {
        visualEl.innerHTML = sourceEl.value;
        sourceEl.hidden = true;
        visualEl.hidden = false;
        srcBtn.classList.remove('active');
      } else {
        sourceEl.value = visualEl.innerHTML;
        visualEl.hidden = true;
        sourceEl.hidden = false;
        srcBtn.classList.add('active');
      }
    });
  }

  // ============================================================================
  // 2.5 GEÇİŞLİ YAZILAR (KAYAN BANT YÖNETİMİ)
  // ============================================================================

  async function renderTickerTab() {
    const box = $('#tabContainer');
    box.innerHTML = `<div class="card">Yükleniyor...</div>`;

    const [setRes, artRes] = await Promise.all([
      api('/api/admin/settings'),
      api('/api/admin/articles?filter=breaking')
    ]);

    const s = setRes.settings || {};
    const breakingArts = (artRes.items || []).filter((a) => a.is_published);
    let items = Array.isArray(s.ticker_items)
      ? s.ticker_items.map((it, idx) => ({
          id: it.id || `tk_${Date.now()}_${idx}`,
          text: String(it.text || ''),
          link: String(it.link || ''),
          active: it.active !== false
        }))
      : [];

    let cfg = {
      ticker_on: s.ticker_on !== false,
      ticker_label: s.ticker_label || 'SON DAKİKA',
      ticker_speed: Number(s.ticker_speed) || 55,
      ticker_mode: s.ticker_mode || 'both',
      lower_third_label: s.lower_third_label || 'SON DURUM',
      lower_third_speed: Number(s.lower_third_speed) || 42,
      lower_third_use_custom: s.lower_third_use_custom !== false
    };

    function buildPreviewHtml(forYellow) {
      const activeCustom = items.filter((i) => i.active && i.text.trim()).map((i) => i.text.trim());
      const brkTexts = breakingArts.map((a) => a.title);
      let list = [];
      if (forYellow) {
        if (cfg.lower_third_use_custom && cfg.ticker_mode !== 'breaking') list = list.concat(activeCustom);
        if (cfg.ticker_mode !== 'custom') list = list.concat(brkTexts);
      } else {
        if (cfg.ticker_mode !== 'breaking') list = list.concat(activeCustom);
        if (cfg.ticker_mode !== 'custom') list = list.concat(brkTexts);
      }
      if (!list.length) list = ['Henüz aktif geçişli yazı veya Son Dakika haberi yok'];
      let base = [...list];
      while (base.length < 4) base = base.concat(list);
      return base.concat(base).map((t) => `<span>${esc(t)}</span>`).join('');
    }

    function draw() {
      box.innerHTML = `
        <!-- Canlı Önizleme -->
        <div class="card">
          <div class="card-head">
            <div>
              <h2>Canlı Kayan Yazı Önizlemesi</h2>
              <p>Üst kırmızı bant ve /canli sarı alt bandının sitedeki gerçek akış görünümü (üzerine gelince durur).</p>
            </div>
            <button type="button" class="btn btn-primary" id="btnSaveTickerTop">💾 Değişiklikleri Kaydet</button>
          </div>

          <div class="tick-prev" style="${cfg.ticker_on ? '' : 'opacity:.4'}">
            <div class="tick-prev-tag">${esc(cfg.ticker_label || 'SON DAKİKA')}</div>
            <div class="tick-prev-mask">
              <div class="tick-prev-track" style="--spd:${Math.max(12, Number(cfg.ticker_speed) || 55)}s">
                ${buildPreviewHtml(false)}
              </div>
            </div>
          </div>

          <div class="tick-prev is-yellow" style="margin-bottom:0">
            <div class="tick-prev-tag">${esc(cfg.lower_third_label || 'SON DURUM')}</div>
            <div class="tick-prev-mask">
              <div class="tick-prev-track" style="--spd:${Math.max(12, Number(cfg.lower_third_speed) || 42)}s">
                ${buildPreviewHtml(true)}
              </div>
            </div>
          </div>
        </div>

        <div class="form-grid" style="grid-template-columns: 1.45fr 1fr; align-items: start">
          <!-- Özel Geçişli Yazılar Listesi -->
          <div class="card">
            <div class="card-head">
              <div>
                <h2>Özel Geçişli Yazılar (${items.length})</h2>
                <p>Haber açmadan doğrudan kayan banda düşecek flaş duyuruları ekleyin, sıralayın veya kapatın.</p>
              </div>
            </div>

            <form id="addTickerItemForm" style="background:var(--soft);padding:14px;border-radius:7px;border:1px solid var(--line);margin-bottom:16px">
              <div class="field">
                <label>Yeni Kayan Yazı Metni *</label>
                <input type="text" id="newTkText" class="inp" placeholder="Örn: Flaş: KÜRŞAD HABER Özel Yayını bu akşam 21.00’de başlıyor!" required />
              </div>
              <div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap">
                <div class="field" style="flex:1;margin-bottom:0;min-width:200px">
                  <label>Tıklama Linki (İsteğe Bağlı)</label>
                  <input type="text" id="newTkLink" class="inp" placeholder="Boş bırakılabilir veya /canli ya da https://..." />
                </div>
                <button type="submit" class="btn btn-dark">+ Listeye Ekle</button>
              </div>
            </form>

            ${
              items.length
                ? `<div style="display:flex;flex-direction:column;gap:10px">
                     ${items
                       .map(
                         (it, idx) => `
                           <div style="border:1px solid var(--line);border-radius:7px;padding:12px;background:#fff" data-tk-idx="${idx}">
                             <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px;flex-wrap:wrap">
                               <span class="badge badge-gray">#${idx + 1}</span>
                               <label class="sw-pill">
                                 <span class="sw sw-red">
                                   <input type="checkbox" class="tk-active" ${it.active ? 'checked' : ''} />
                                   <span class="sw-track"></span>
                                 </span>
                                 <span class="sw-state ${it.active ? 'on-red' : ''}">${it.active ? 'AÇIK' : 'KAPALI'}</span>
                               </label>
                               <div style="margin-left:auto;display:flex;gap:5px">
                                 <button type="button" class="btn btn-sm tk-up" ${idx === 0 ? 'disabled' : ''} title="Yukarı taşı">↑</button>
                                 <button type="button" class="btn btn-sm tk-down" ${idx === items.length - 1 ? 'disabled' : ''} title="Aşağı taşı">↓</button>
                                 <button type="button" class="btn btn-danger btn-sm tk-del">Sil</button>
                               </div>
                             </div>
                             <input type="text" class="inp tk-text" value="${esc(it.text)}" style="margin-bottom:6px;font-weight:600" placeholder="Kayan yazı metni" />
                             <input type="text" class="inp tk-link" value="${esc(it.link)}" style="font-size:12.5px" placeholder="İsteğe bağlı link (/canli veya https://...)" />
                           </div>
                         `
                       )
                       .join('')}
                   </div>`
                : `<div style="padding:22px;text-align:center;color:var(--mut);border:1px dashed var(--line);border-radius:7px">
                     Henüz özel geçişli yazı eklemediniz. Yukarıdan yeni yazı ekleyebilirsiniz.
                   </div>`
            }

            <hr style="border:0;border-top:1px solid var(--line);margin:20px 0" />

            <!-- Mevcut Son Dakika Haberleri (Bandan Tek Tıkla Çıkarma) -->
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;flex-wrap:wrap">
              <div>
                <h3 style="margin:0;font-size:14.5px">🔥 Bantta Akan Mevcut Son Dakika Haberleri (${breakingArts.length})</h3>
                <div style="font-size:12px;color:var(--mut)">Daha önceden eklenmiş ve şu an kayan bantta akan haberleri tek tıkla banttan kaldırabilirsiniz.</div>
              </div>
              ${
                breakingArts.length
                  ? `<button type="button" class="btn btn-danger btn-sm" id="btnClearAllBreaking">🗑️ Tümünü Banttan Kaldır</button>`
                  : ''
              }
            </div>

            ${
              breakingArts.length
                ? `<div style="display:flex;flex-direction:column;gap:8px">
                     ${breakingArts
                       .map(
                         (a) => `
                           <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;border:1px solid var(--line);border-radius:6px;background:var(--soft)">
                             <div style="min-width:0">
                               <div style="font-weight:700;font-size:13px">${esc(a.title)}</div>
                               <div style="font-size:11.5px;color:var(--mut)">${esc(a.category_name || 'Gündem')} · ${esc(fmtDate(a.published_at))}</div>
                             </div>
                             <button type="button" class="btn btn-danger btn-sm" data-remove-brk="${a.id}" style="flex:none">Banttan Kaldır</button>
                           </div>
                         `
                       )
                       .join('')}
                   </div>`
                : `<div style="padding:14px;text-align:center;color:var(--mut);font-size:12.5px;background:var(--soft);border-radius:6px">
                     Şu an Son Dakika olarak işaretli haber yok.
                   </div>`
            }
          </div>

          <!-- Bant Ayarları (Hız, Etiket, Kaynak Modu) -->
          <div class="card">
            <div class="card-head">
              <div>
                <h2>Bant Hızı, Etiket &amp; Mod Ayarları</h2>
                <p>Üst kırmızı bant ve canlı yayın sarı alt bandının akış ayarları.</p>
              </div>
            </div>

            <div class="field" style="background:var(--soft);padding:12px 14px;border-radius:7px;border:1px solid var(--line)">
              <label class="sw-wrap" style="margin:0">
                <span class="sw sw-red">
                  <input type="checkbox" id="tkOn" ${cfg.ticker_on ? 'checked' : ''} />
                  <span class="sw-track"></span>
                </span>
                <span><b>Üst Kırmızı Kayan Bandı Göster</b></span>
              </label>
            </div>

            <div class="field">
              <label>Üst Bant Kaynak Modu</label>
              <select id="tkMode" class="inp">
                <option value="both" ${cfg.ticker_mode === 'both' ? 'selected' : ''}>Özel Geçişli Yazılar + Son Dakika Haberleri (Önerilen)</option>
                <option value="custom" ${cfg.ticker_mode === 'custom' ? 'selected' : ''}>Sadece Özel Geçişli Yazılar</option>
                <option value="breaking" ${cfg.ticker_mode === 'breaking' ? 'selected' : ''}>Sadece Son Dakika İşaretli Haberler (${breakingArts.length} haber)</option>
              </select>
            </div>

            <div class="field">
              <label>Üst Kırmızı Bant Sol Etiketi</label>
              <input type="text" id="tkLabel" class="inp" value="${esc(cfg.ticker_label)}" placeholder="SON DAKİKA" />
            </div>

            <div class="field">
              <label>Üst Bant Akış Süresi: <b id="tkSpeedVal">${cfg.ticker_speed} sn</b> <span style="color:var(--mut);font-weight:400">(Küçük = Hızlı, Büyük = Yavaş)</span></label>
              <input type="range" id="tkSpeed" min="15" max="120" value="${cfg.ticker_speed}" style="width:100%" />
              <div style="display:flex;gap:6px;margin-top:6px">
                <button type="button" class="btn btn-sm tk-spd-preset" data-spd="25">Hızlı (25s)</button>
                <button type="button" class="btn btn-sm tk-spd-preset" data-spd="50">Orta (50s)</button>
                <button type="button" class="btn btn-sm tk-spd-preset" data-spd="80">Yavaş (80s)</button>
              </div>
            </div>

            <hr style="border:0;border-top:1px solid var(--line);margin:18px 0" />

            <div class="field">
              <label>Canlı Yayın Sarı Alt Bant Etiketi</label>
              <input type="text" id="ltLabel" class="inp" value="${esc(cfg.lower_third_label)}" placeholder="SON DURUM" />
            </div>

            <div class="field">
              <label>Canlı Yayın Alt Bant Süresi: <b id="ltSpeedVal">${cfg.lower_third_speed} sn</b></label>
              <input type="range" id="ltSpeed" min="15" max="120" value="${cfg.lower_third_speed}" style="width:100%" />
            </div>

            <div class="field">
              <label class="sw-wrap">
                <span class="sw sw-amber">
                  <input type="checkbox" id="ltUseCustom" ${cfg.lower_third_use_custom ? 'checked' : ''} />
                  <span class="sw-track"></span>
                </span>
                <span>Özel geçişli yazıları canlı yayın sarı bandında da göster</span>
              </label>
            </div>

            <button type="button" class="btn btn-primary" id="btnSaveTickerBottom" style="width:100%;padding:12px">
              💾 Tüm Geçişli Yazı Ayarlarını Kaydet
            </button>
          </div>
        </div>
      `;

      // Listeye yeni yazı ekle
      $('#addTickerItemForm', box)?.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = $('#newTkText', box).value.trim();
        const link = $('#newTkLink', box).value.trim();
        if (!text) return;
        items.unshift({ id: `tk_${Date.now()}`, text, link, active: true });
        draw();
        toast('Yazı listeye eklendi. Sitede yayınlamak için Kaydet’e basın.');
      });

      // Liste öğesi düzenleme / taşıma / silme
      $$('[data-tk-idx]', box).forEach((row) => {
        const idx = Number(row.getAttribute('data-tk-idx'));
        $('.tk-active', row)?.addEventListener('change', (e) => {
          items[idx].active = e.target.checked;
          draw();
        });
        $('.tk-text', row)?.addEventListener('input', (e) => {
          items[idx].text = e.target.value;
        });
        $('.tk-link', row)?.addEventListener('input', (e) => {
          items[idx].link = e.target.value;
        });
        $('.tk-up', row)?.addEventListener('click', () => {
          if (idx <= 0) return;
          [items[idx - 1], items[idx]] = [items[idx], items[idx - 1]];
          draw();
        });
        $('.tk-down', row)?.addEventListener('click', () => {
          if (idx >= items.length - 1) return;
          [items[idx + 1], items[idx]] = [items[idx], items[idx + 1]];
          draw();
        });
        $('.tk-del', row)?.addEventListener('click', () => {
          items.splice(idx, 1);
          draw();
        });
      });

      // Mevcut Son Dakika haberlerini tek tıkla banttan kaldırma
      $$('[data-remove-brk]', box).forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = Number(btn.getAttribute('data-remove-brk'));
          try {
            await api(`/api/admin/articles/${id}/toggle`, {
              method: 'PATCH',
              body: JSON.stringify({ field: 'is_breaking', value: false })
            });
            const idx = breakingArts.findIndex((a) => Number(a.id) === id);
            if (idx >= 0) breakingArts.splice(idx, 1);
            toast('Haber kayan banttan kaldırıldı.');
            draw();
          } catch (err) {
            toast(err.message, true);
          }
        });
      });

      $('#btnClearAllBreaking', box)?.addEventListener('click', async () => {
        if (!confirm('Bantta akan tüm mevcut Son Dakika haberlerini kayan banttan kaldırmak istiyor musunuz? (Haberlerin kendisi silinmez, sadece kayan banttan çıkar.)')) return;
        try {
          await Promise.all(
            breakingArts.map((a) =>
              api(`/api/admin/articles/${a.id}/toggle`, {
                method: 'PATCH',
                body: JSON.stringify({ field: 'is_breaking', value: false })
              })
            )
          );
          breakingArts.length = 0;
          toast('Tüm eski Son Dakika yazıları kayan banttan temizlendi!');
          draw();
        } catch (err) {
          toast(err.message, true);
        }
      });

      // Ayar kontrolleri anlık önizleme
      $('#tkOn', box)?.addEventListener('change', (e) => { cfg.ticker_on = e.target.checked; draw(); });
      $('#tkMode', box)?.addEventListener('change', (e) => { cfg.ticker_mode = e.target.value; draw(); });
      $('#tkLabel', box)?.addEventListener('input', (e) => { cfg.ticker_label = e.target.value; $('.tick-prev:not(.is-yellow) .tick-prev-tag', box).textContent = e.target.value || 'SON DAKİKA'; });
      $('#tkSpeed', box)?.addEventListener('input', (e) => {
        cfg.ticker_speed = Number(e.target.value) || 55;
        $('#tkSpeedVal', box).textContent = `${cfg.ticker_speed} sn`;
        $('.tick-prev:not(.is-yellow) .tick-prev-track', box).style.setProperty('--spd', `${cfg.ticker_speed}s`);
      });
      $$('.tk-spd-preset', box).forEach((b) =>
        b.addEventListener('click', () => {
          cfg.ticker_speed = Number(b.getAttribute('data-spd'));
          draw();
        })
      );
      $('#ltLabel', box)?.addEventListener('input', (e) => { cfg.lower_third_label = e.target.value; $('.tick-prev.is-yellow .tick-prev-tag', box).textContent = e.target.value || 'SON DURUM'; });
      $('#ltSpeed', box)?.addEventListener('input', (e) => {
        cfg.lower_third_speed = Number(e.target.value) || 42;
        $('#ltSpeedVal', box).textContent = `${cfg.lower_third_speed} sn`;
        $('.tick-prev.is-yellow .tick-prev-track', box).style.setProperty('--spd', `${cfg.lower_third_speed}s`);
      });
      $('#ltUseCustom', box)?.addEventListener('change', (e) => { cfg.lower_third_use_custom = e.target.checked; draw(); });

      async function saveAllTicker() {
        const cleanItems = items
          .map((it) => ({
            id: it.id,
            text: String(it.text || '').trim(),
            link: String(it.link || '').trim(),
            active: Boolean(it.active)
          }))
          .filter((it) => it.text);
        try {
          await api('/api/admin/settings', {
            method: 'PUT',
            body: JSON.stringify({
              ticker_on: cfg.ticker_on,
              ticker_label: String(cfg.ticker_label || 'SON DAKİKA').trim() || 'SON DAKİKA',
              ticker_speed: Number(cfg.ticker_speed) || 55,
              ticker_mode: cfg.ticker_mode,
              ticker_items: cleanItems,
              lower_third_label: String(cfg.lower_third_label || 'SON DURUM').trim() || 'SON DURUM',
              lower_third_speed: Number(cfg.lower_third_speed) || 42,
              lower_third_use_custom: cfg.lower_third_use_custom
            })
          });
          items = cleanItems;
          toast('Geçişli yazılar ve bant ayarları kaydedildi!');
          draw();
        } catch (err) {
          toast(err.message, true);
        }
      }

      $('#btnSaveTickerTop', box)?.addEventListener('click', saveAllTicker);
      $('#btnSaveTickerBottom', box)?.addEventListener('click', saveAllTicker);
    }

    draw();
  }

  // ============================================================================
  // 3. CANLI YAYIN KONTROL MERKEZİ
  // ============================================================================

  async function renderLiveTab() {
    const box = $('#tabContainer');
    box.innerHTML = `<div class="card">Yükleniyor...</div>`;

    const data = await api('/api/admin/live');
    const cfg = data.config || {};
    const parsed = data.parsed || {};
    const status = data.status || {};
    updateSidebarLiveDot(status.on);

    const lvInfo = buildLiveHeadlineHtml(status);

    box.innerHTML = `
      <div class="live-pulse-box">
        <div class="live-pulse-left">
          <span class="pulse-dot ${lvInfo.dotOff ? 'off' : ''}" id="liveCenterDot"></span>
          <div>
            <div class="live-pulse-title" id="liveCenterHeadline">${esc(lvInfo.headline)}</div>
            <div class="live-pulse-sub" id="liveCenterSub">${esc(lvInfo.sub)}</div>
          </div>
        </div>
        <div style="display:flex;gap:10px">
          <button type="button" class="btn btn-sm" id="btnRefreshViewers">🔄 Şimdi Kontrol Et</button>
          <a href="${siteHref('/canli')}" target="_blank" class="btn btn-primary btn-sm">/canli Sayfasını Aç ↗</a>
        </div>
      </div>

      <form id="liveForm">
        <div class="form-grid" style="grid-template-columns: 1.45fr 1fr; align-items: start">
          <div class="card">
            <div class="card-head">
              <div>
                <h2>Yayın Kaynağı &amp; YouTube Entegrasyonu</h2>
                <p>Normal YouTube linki veya Kanal ID (UC...) yapıştırın; sistem otomatik olarak temiz embed adresine çevirir.</p>
              </div>
            </div>

            <div class="field" style="background:var(--soft);padding:14px 16px;border-radius:8px;border:1px solid var(--line)">
              <label class="sw-wrap" style="margin:0">
                <span class="sw sw-red">
                  <input type="checkbox" id="lvOn" ${cfg.on ? 'checked' : ''} />
                  <span class="sw-track"></span>
                </span>
                <div>
                  <div style="font-size:15px;font-weight:800">Canlı Yayın Durumu (Açık / Kapalı)</div>
                  <div style="font-size:12px;color:var(--mut)">Kapalıysa sitedeki siyah canlı yayın bandı gizlenir ve /canli sayfasında çevrimdışı mesajı görünür.</div>
                </div>
              </label>
            </div>

            <div class="field">
              <label>YouTube Yayın Linki veya Kanal ID (UC...)</label>
              <input type="text" id="lvUrl" class="inp" value="${esc(cfg.url || '')}" placeholder="Örn: https://www.youtube.com/watch?v=... veya youtube.com/live/... veya UCxxxxxxxxxxxx" />
              <div id="lvParsedPreview" style="margin-top:8px;padding:10px 12px;border-radius:6px;background:#F0FDF4;border:1px solid #BBF7D0;font-size:12px;color:#166534">
                ${renderParsedPreviewText(parsed)}
              </div>
            </div>

            <div class="field">
              <label>YouTube Data API v3 Anahtarı (Canlı İzleyici Sayacı İçin)</label>
              <div style="display:flex;gap:8px">
                <input type="password" id="lvApiKey" class="inp" value="${esc(cfg.youtube_api_key || '')}" placeholder="AIzaSy... (İsteğe bağlı — girilmezse sayaç zarifçe gizlenir)" />
                <button type="button" class="btn btn-sm" id="btnToggleApiKey">Göster</button>
              </div>
              <div class="hint">Backend aktif yayının anlık izleyici sayısını (concurrentViewers) 30 saniyede bir kota dostu önbellekle çeker.</div>
            </div>

            <div class="field">
              <label>Yayın Başlığı</label>
              <input type="text" id="lvTitle" class="inp" value="${esc(cfg.title || 'CANLI YAYIN')}" placeholder="Örn: CANLI YAYIN — GÜNDEM ÖZEL" />
            </div>

            <div class="field">
              <label>Yayın Açıklaması / Alt Not</label>
              <textarea id="lvNote" class="inp" rows="3">${esc(cfg.note || '')}</textarea>
            </div>

            <div class="field" style="margin-bottom:0">
              <label>Çevrimdışı Mesajı (Yayın Kapalıyken /canli Ekranında Görünür)</label>
              <input type="text" id="lvOffline" class="inp" value="${esc(cfg.offline || '')}" />
            </div>
          </div>

          <div>
            <div class="card">
              <div class="card-head">
                <div>
                  <h2>Ekran Bileşenleri &amp; Sohbet</h2>
                  <p>Yayın sahnesindeki bantları ve sohbet kutusunu yönetin.</p>
                </div>
              </div>

              <div style="display:flex;flex-direction:column;gap:16px">
                <label class="sw-wrap">
                  <span class="sw">
                    <input type="checkbox" id="lvBanner" ${cfg.banner !== false ? 'checked' : ''} />
                    <span class="sw-track"></span>
                  </span>
                  <div>
                    <div style="font-weight:700">Üst Siyah Uyarı Şeridi (.livebar)</div>
                    <div style="font-size:12px;color:var(--mut)">Ana sayfada “CANLI | İZLE” siyah şeridini gösterir</div>
                  </div>
                </label>

                <label class="sw-wrap">
                  <span class="sw sw-amber">
                    <input type="checkbox" id="lvLowerThird" ${cfg.lower_third !== false ? 'checked' : ''} />
                    <span class="sw-track"></span>
                  </span>
                  <div>
                    <div style="font-weight:700">Alt Sarı “SON DURUM” Bandı (.lowerthird)</div>
                    <div style="font-size:12px;color:var(--mut)">Yayın üzerinde TV tarzı sarı kayan son dakika bandı</div>
                  </div>
                </label>

                <label class="sw-wrap">
                  <span class="sw">
                    <input type="checkbox" id="lvChat" ${cfg.chat_on ? 'checked' : ''} />
                    <span class="sw-track"></span>
                  </span>
                  <div>
                    <div style="font-weight:700">YouTube Canlı Sohbet (Live Chat)</div>
                    <div style="font-size:12px;color:var(--mut)">/canli sayfasında oynatıcının yanında sohbet kutusu açar</div>
                  </div>
                </label>
              </div>

              <hr style="border:0;border-top:1px solid var(--line);margin:18px 0" />

              <button type="submit" class="btn btn-primary" style="width:100%;padding:12px;font-size:14px">
                💾 Canlı Yayın Ayarlarını Kaydet
              </button>
            </div>

            <div class="card">
              <h3 style="margin:0 0 10px;font-size:13.5px">Stüdyo Önizleme</h3>
              <div style="aspect-ratio:16/9;background:#08080A;border-radius:6px;overflow:hidden;display:grid;place-items:center;color:#888;font-size:12.5px" id="lvMiniStage">
                ${
                  cfg.on && parsed.embedUrl
                    ? `<iframe src="${esc(parsed.embedUrl.replace('autoplay=1&', ''))}" style="width:100%;height:100%;border:0" allowfullscreen></iframe>`
                    : `<div style="padding:16px;text-align:center">${cfg.on ? 'Geçerli bir YouTube linki girin' : 'Yayın kapalı durumda'}</div>`
                }
              </div>
            </div>
          </div>
        </div>
      </form>
    `;

    // Anlık YouTube URL -> Embed ayrıştırma önizlemesi
    let parseTimer = null;
    $('#lvUrl')?.addEventListener('input', (e) => {
      clearTimeout(parseTimer);
      parseTimer = setTimeout(async () => {
        try {
          const res = await api('/api/admin/live/parse', {
            method: 'POST',
            body: JSON.stringify({ url: e.target.value })
          });
          const prev = $('#lvParsedPreview');
          if (prev) prev.innerHTML = renderParsedPreviewText(res.parsed);
        } catch (_) {}
      }, 220);
    });

    $('#btnToggleApiKey')?.addEventListener('click', (e) => {
      const inp = $('#lvApiKey');
      if (!inp) return;
      const isPwd = inp.type === 'password';
      inp.type = isPwd ? 'text' : 'password';
      e.target.textContent = isPwd ? 'Gizle' : 'Göster';
    });

    async function refreshLiveStatusBox(force = false) {
      try {
        const res = await api(`/api/admin/live${force ? '?refresh=1' : ''}`);
        const info = buildLiveHeadlineHtml(res.status);
        updateSidebarLiveDot(res.status?.on);
        const dEl = $('#liveCenterDot');
        const hEl = $('#liveCenterHeadline');
        const sEl = $('#liveCenterSub');
        if (dEl) dEl.className = `pulse-dot ${info.dotOff ? 'off' : ''}`;
        if (hEl) hEl.textContent = info.headline;
        if (sEl) sEl.textContent = info.sub;
      } catch (_) {}
    }

    $('#btnRefreshViewers')?.addEventListener('click', () => {
      refreshLiveStatusBox(true);
      toast('Canlı yayın durumu kontrol edildi.');
    });

    $('#liveForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        on: $('#lvOn').checked,
        url: $('#lvUrl').value.trim(),
        youtube_api_key: $('#lvApiKey').value.trim(),
        title: $('#lvTitle').value.trim(),
        note: $('#lvNote').value.trim(),
        offline: $('#lvOffline').value.trim(),
        banner: $('#lvBanner').checked,
        lower_third: $('#lvLowerThird').checked,
        chat_on: $('#lvChat').checked
      };
      try {
        await api('/api/admin/live', { method: 'PUT', body: JSON.stringify(payload) });
        toast('Canlı yayın ayarları kaydedildi!');
        renderLiveTab();
      } catch (err) {
        toast(err.message, true);
      }
    });

    // Sayfa yenilenmeden 30 sn'de bir anlık izleyici sayısını güncelle
    liveAdminTimer = setInterval(() => {
      if (activeTab !== 'live') return clearLiveTimer();
      refreshLiveStatusBox(false);
    }, 30000);
  }

  function renderParsedPreviewText(parsed) {
    if (!parsed || !parsed.embedUrl) {
      return 'Henüz yayın linki girilmedi.';
    }
    if (parsed.type === 'channel') {
      return `<b>✓ Kanal Otomatik Yayın Algılandı (${esc(parsed.channelId)}):</b><br/>Embed: <code>${esc(parsed.embedUrl)}</code><br/><span>YouTube kanalınızdan canlı yayın açtığınız an sitede otomatik görünür.</span>`;
    }
    if (parsed.type === 'video') {
      return `<b>✓ YouTube Video / Canlı Yayın Algılandı (${esc(parsed.videoId)}):</b><br/>Embed: <code>${esc(parsed.embedUrl)}</code>`;
    }
    return `<b>Özel Embed Bağlantısı:</b> <code>${esc(parsed.embedUrl)}</code>`;
  }

  // ============================================================================
  // 4. REKLAM & SPONSOR YÖNETİMİ
  // ============================================================================

  const AD_STATUS_BADGES = {
    active: ['badge-green', '● Yayında'],
    disabled: ['badge-gray', 'Kapalı'],
    empty: ['badge-amber', 'İçerik Girilmedi'],
    scheduled: ['badge-amber', 'Başlangıç Tarihi Bekleniyor'],
    expired: ['badge-red', 'Süresi Doldu (Otomatik Gizlendi)']
  };

  const AD_DESCRIPTIONS = {
    header: 'Ana sayfa manşet alanının ve haber/kategori sayfalarının hemen üstünde tam genişlikte görünür.',
    side: 'Ana sayfa ve haber detay sayfasında sağdaki “EN ÇOK OKUNAN” kutusunun hemen altında görünür.',
    inline: 'Haber detay metninin 2. paragrafından sonra ve ana sayfa kategori blokları arasında görünür.',
    footer: 'Tüm sayfalarda bülten ve alt bilgi (footer) alanının hemen üstünde sponsor şeridi olarak görünür.'
  };

  async function renderAdsTab() {
    const box = $('#tabContainer');
    box.innerHTML = `<div class="card">Yükleniyor...</div>`;

    const data = await api('/api/admin/ads');
    const items = data.items || [];

    box.innerHTML = `
      <div class="ads-grid">
        ${items
          .map((ad) => {
            const [bCls, bTxt] = AD_STATUS_BADGES[ad.effective_status] || AD_STATUS_BADGES.disabled;
            const isImg = ad.ad_type !== 'html';
            return `
              <form class="card ad-edit-card" data-slot="${esc(ad.slot)}" style="margin-bottom:0">
                <div class="card-head">
                  <div>
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                      <h2>${esc(ad.label)}</h2>
                      <span class="badge ${bCls}">${esc(bTxt)}</span>
                    </div>
                    <p>${esc(AD_DESCRIPTIONS[ad.slot] || '')}</p>
                  </div>
                  <label class="sw" title="Reklam Alanını Aç / Kapat">
                    <input type="checkbox" name="is_active" ${ad.is_active ? 'checked' : ''} />
                    <span class="sw-track"></span>
                  </label>
                </div>

                <div class="field">
                  <label>Reklam Türü</label>
                  <select name="ad_type" class="inp ad-type-select">
                    <option value="image" ${isImg ? 'selected' : ''}>🖼️ Görsel Banner + Tıklama Linki</option>
                    <option value="html" ${!isImg ? 'selected' : ''}>&lt;/&gt; Özel HTML / Google AdSense Kodu</option>
                  </select>
                </div>

                <div class="ad-image-fields" ${isImg ? '' : 'hidden'}>
                  <div class="field">
                    <label>Banner Görseli (Tıklanma: ${fmtNum(ad.clicks)})</label>
                    <div class="upload-box">
                      <img class="upload-preview ad-prev" style="max-height:130px" src="${esc(ad.image_url || FALLBACK_IMG)}" alt="" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'" />
                      <div style="display:flex;gap:8px;margin-bottom:8px">
                        <label class="btn btn-dark btn-sm" style="cursor:pointer">
                          📁 Görsel Yükle
                          <input type="file" class="ad-file-inp" accept="image/*" hidden />
                        </label>
                      </div>
                      <input type="text" name="image_url" class="inp" value="${esc(ad.image_url)}" placeholder="Görsel adresi (/uploads/...)" />
                    </div>
                  </div>
                  <div class="field">
                    <label>Tıklama Linki (Hedef URL)</label>
                    <input type="text" name="link_url" class="inp" value="${esc(ad.link_url)}" placeholder="https://..." />
                  </div>
                </div>

                <div class="ad-html-fields" ${!isImg ? '' : 'hidden'}>
                  <div class="field">
                    <label>Özel HTML veya AdSense Kodu</label>
                    <textarea name="html_code" class="inp" rows="5" placeholder="<ins class='adsbygoogle'... veya özel banner HTML kodu">${esc(ad.html_code)}</textarea>
                  </div>
                </div>

                <div class="form-grid">
                  <div class="field">
                    <label>Başlangıç Tarihi (İsteğe Bağlı)</label>
                    <input type="date" name="start_date" class="inp" value="${esc((ad.start_date || '').slice(0, 10))}" />
                  </div>
                  <div class="field">
                    <label>Bitiş Tarihi (Bitişte Otomatik Gizlenir)</label>
                    <input type="date" name="end_date" class="inp" value="${esc((ad.end_date || '').slice(0, 10))}" />
                  </div>
                </div>

                <button type="submit" class="btn btn-primary" style="width:100%">💾 ${esc(ad.label)} Alanını Kaydet</button>
              </form>
            `;
          })
          .join('')}
      </div>
    `;

    $$('.ad-edit-card', box).forEach((form) => {
      const typeSel = $('.ad-type-select', form);
      const imgBox = $('.ad-image-fields', form);
      const htmlBox = $('.ad-html-fields', form);
      const fileInp = $('.ad-file-inp', form);
      const urlInp = $('input[name="image_url"]', form);
      const prevImg = $('.ad-prev', form);

      typeSel?.addEventListener('change', () => {
        const isImg = typeSel.value === 'image';
        imgBox.hidden = !isImg;
        htmlBox.hidden = isImg;
      });

      fileInp?.addEventListener('change', async () => {
        const f = fileInp.files?.[0];
        if (!f) return;
        try {
          toast('Banner yükleniyor...');
          const url = await uploadImageFile(f);
          urlInp.value = url;
          prevImg.src = url;
          toast('Banner görseli yüklendi.');
        } catch (err) {
          toast(err.message, true);
        }
      });

      urlInp?.addEventListener('input', () => {
        prevImg.src = urlInp.value.trim() || FALLBACK_IMG;
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const slot = form.getAttribute('data-slot');
        const payload = {
          is_active: $('input[name="is_active"]', form).checked,
          ad_type: typeSel.value,
          image_url: urlInp.value.trim(),
          link_url: $('input[name="link_url"]', form).value.trim(),
          html_code: $('textarea[name="html_code"]', form).value,
          start_date: $('input[name="start_date"]', form).value,
          end_date: $('input[name="end_date"]', form).value
        };
        try {
          await api(`/api/admin/ads/${slot}`, {
            method: 'PUT',
            body: JSON.stringify(payload)
          });
          toast('Reklam alanı güncellendi!');
          renderAdsTab();
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
  }

  // ============================================================================
  // 5. KATEGORİLER & KURUMSAL SAYFALAR
  // ============================================================================

  async function renderCategoriesAndPagesTab() {
    const box = $('#tabContainer');
    box.innerHTML = `<div class="card">Yükleniyor...</div>`;

    const [catRes, pageRes] = await Promise.all([
      api('/api/admin/categories'),
      api('/api/admin/pages')
    ]);
    categoriesCache = catRes.items || [];
    const pages = pageRes.items || [];
    let selectedPageSlug = pages[0]?.slug || 'kunye';

    box.innerHTML = `
      <div class="card">
        <div class="card-head">
          <div>
            <h2>Kategori Yönetimi</h2>
            <p>Kategori rengi, menü sıralaması ve ana sayfa blok görünürlüğünü düzenleyin.</p>
          </div>
        </div>

        <form id="newCatForm" class="filter-bar" style="background:var(--soft);padding:12px;border-radius:7px;margin-bottom:18px">
          <input type="text" id="newCatName" class="inp" placeholder="Yeni kategori adı (Örn: Sağlık)" required />
          <div style="display:flex;align-items:center;gap:6px">
            <label style="font-size:12px;font-weight:700">Renk:</label>
            <input type="color" id="newCatColor" value="#C1121F" style="width:38px;height:36px;border:1px solid #ccc;border-radius:5px;padding:2px;cursor:pointer" />
          </div>
          <input type="number" id="newCatOrder" class="inp" style="width:110px;min-width:110px" placeholder="Sıra (100)" value="${(categoriesCache.length + 1) * 10}" />
          <button type="submit" class="btn btn-primary">+ Kategori Ekle</button>
        </form>

        <div class="table-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th>Renk</th>
                <th>Kategori Adı</th>
                <th>URL (Slug)</th>
                <th>Menü Sırası</th>
                <th>Haber</th>
                <th>Üst Menüde</th>
                <th>Ana Sayfada</th>
                <th style="text-align:right">İşlem</th>
              </tr>
            </thead>
            <tbody>
              ${categoriesCache
                .map(
                  (c) => `<tr data-cat-row="${c.id}">
                    <td><input type="color" class="cat-color" value="${esc(c.color || '#C1121F')}" style="width:34px;height:32px;border:1px solid #ccc;border-radius:4px;cursor:pointer" /></td>
                    <td><input type="text" class="inp cat-name" value="${esc(c.name)}" style="min-width:150px;font-weight:700" /></td>
                    <td><input type="text" class="inp cat-slug" value="${esc(c.slug)}" style="min-width:120px" /></td>
                    <td><input type="number" class="inp cat-order" value="${c.sort_order}" style="width:82px" /></td>
                    <td><b>${fmtNum(c.article_count)}</b></td>
                    <td>
                      <label class="sw">
                        <input type="checkbox" class="cat-nav" ${c.show_in_nav ? 'checked' : ''} />
                        <span class="sw-track"></span>
                      </label>
                    </td>
                    <td>
                      <label class="sw">
                        <input type="checkbox" class="cat-home" ${c.show_on_home ? 'checked' : ''} />
                        <span class="sw-track"></span>
                      </label>
                    </td>
                    <td style="text-align:right;white-space:nowrap">
                      <button type="button" class="btn btn-primary btn-sm" data-save-cat="${c.id}">Kaydet</button>
                      <button type="button" class="btn btn-danger btn-sm" data-del-cat="${c.id}">Sil</button>
                    </td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h2>Kurumsal Sayfalar (Künye, İletişim, Reklam)</h2>
            <p>Alt menüde yer alan kurumsal sayfaların içeriklerini düzenleyin.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap" id="pageTabs">
            ${pages
              .map(
                (p) =>
                  `<button type="button" class="btn btn-sm ${p.slug === selectedPageSlug ? 'btn-dark' : ''}" data-select-page="${esc(p.slug)}">${esc(p.title)}</button>`
              )
              .join('')}
          </div>
        </div>

        <form id="corpPageForm">
          <div class="form-grid">
            <div class="field">
              <label>Sayfa Başlığı</label>
              <input type="text" id="pgTitle" class="inp" required />
            </div>
            <div class="field">
              <label>Sayfa Bağlantısı</label>
              <input type="text" id="pgUrlPreview" class="inp" readonly style="background:var(--soft)" />
            </div>
          </div>

          <div class="field">
            <label>Sayfa İçeriği</label>
            <div class="editor-box">
              <div class="editor-toolbar" id="pgToolbar">
                <button type="button" class="ed-btn" data-cmd="bold"><b>K</b></button>
                <button type="button" class="ed-btn" data-cmd="italic"><i>İ</i></button>
                <button type="button" class="ed-btn" data-block="H2">Başlık (H2)</button>
                <button type="button" class="ed-btn" data-block="P">Paragraf</button>
                <button type="button" class="ed-btn" data-cmd="insertUnorderedList">• Liste</button>
                <button type="button" class="ed-btn" id="btnEdSource" style="margin-left:auto">&lt;/&gt; HTML Kaynak</button>
              </div>
              <div class="editor-area" id="pgVisual" contenteditable="true" style="min-height:220px"></div>
              <textarea class="editor-source" id="pgSource" hidden style="min-height:220px"></textarea>
            </div>
          </div>

          <button type="submit" class="btn btn-primary">💾 Sayfa İçeriğini Kaydet</button>
        </form>
      </div>
    `;

    // Yeni kategori ekleme
    $('#newCatForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/admin/categories', {
          method: 'POST',
          body: JSON.stringify({
            name: $('#newCatName').value.trim(),
            color: $('#newCatColor').value,
            sort_order: Number($('#newCatOrder').value) || 100
          })
        });
        toast('Yeni kategori eklendi!');
        renderCategoriesAndPagesTab();
      } catch (err) {
        toast(err.message, true);
      }
    });

    // Kategori kaydet / sil
    $$('[data-save-cat]', box).forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.getAttribute('data-save-cat'));
        const row = $(`tr[data-cat-row="${id}"]`, box);
        try {
          await api(`/api/admin/categories/${id}`, {
            method: 'PUT',
            body: JSON.stringify({
              color: $('.cat-color', row).value,
              name: $('.cat-name', row).value.trim(),
              slug: $('.cat-slug', row).value.trim(),
              sort_order: Number($('.cat-order', row).value) || 0,
              show_in_nav: $('.cat-nav', row).checked,
              show_on_home: $('.cat-home', row).checked
            })
          });
          toast('Kategori güncellendi.');
        } catch (err) {
          toast(err.message, true);
        }
      });
    });

    $$('[data-del-cat]', box).forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.getAttribute('data-del-cat'));
        if (!confirm('Bu kategoriyi silmek istediğinize emin misiniz? (İçindeki haberler silinmez.)')) return;
        try {
          await api(`/api/admin/categories/${id}`, { method: 'DELETE' });
          toast('Kategori silindi.');
          renderCategoriesAndPagesTab();
        } catch (err) {
          toast(err.message, true);
        }
      });
    });

    // Kurumsal Sayfa Düzenleme
    setupRichEditor($('#pgVisual'), $('#pgSource'), $('#pgToolbar'));

    function loadPageIntoEditor(slug) {
      selectedPageSlug = slug;
      const pg = pages.find((p) => p.slug === slug);
      if (!pg) return;
      $('#pgTitle').value = pg.title;
      $('#pgUrlPreview').value = `/sayfa/${pg.slug}`;
      $('#pgVisual').innerHTML = pg.content || '';
      $('#pgSource').value = pg.content || '';
      $$('[data-select-page]', box).forEach((b) =>
        b.classList.toggle('btn-dark', b.getAttribute('data-select-page') === slug)
      );
    }

    $$('[data-select-page]', box).forEach((btn) =>
      btn.addEventListener('click', () => loadPageIntoEditor(btn.getAttribute('data-select-page')))
    );

    loadPageIntoEditor(selectedPageSlug);

    $('#corpPageForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const visual = $('#pgVisual');
      const source = $('#pgSource');
      const content = !source.hidden ? source.value : visual.innerHTML;
      const title = $('#pgTitle').value.trim();

      try {
        const res = await api(`/api/admin/pages/${encodeURIComponent(selectedPageSlug)}`, {
          method: 'PUT',
          body: JSON.stringify({ title, content })
        });
        const idx = pages.findIndex((p) => p.slug === selectedPageSlug);
        if (idx >= 0) pages[idx] = res.item;
        toast(`${title} sayfası kaydedildi.`);
      } catch (err) {
        toast(err.message, true);
      }
    });
  }

  // ============================================================================
  // 6. SİTE AYARLARI (A'DAN Z'YE ÖZELLEŞTİRME)
  // ============================================================================

  async function renderSettingsTab() {
    const box = $('#tabContainer');
    box.innerHTML = `<div class="card">Yükleniyor...</div>`;

    const [setRes, subRes] = await Promise.all([
      api('/api/admin/settings'),
      api('/api/admin/subscribers')
    ]);

    const s = setRes.settings || {};
    const util = setRes.util || {};
    const nl = s.newsletter || {};
    const subs = subRes.items || [];

    box.innerHTML = `
      <form id="settingsForm">
        <div class="form-grid">
          <!-- Kimlik & SEO -->
          <div class="card">
            <div class="card-head">
              <div>
                <h2>Site Kimliği, Logo &amp; SEO</h2>
                <p>Başlık, slogan, arama motoru açıklamaları ve kurumsal görseller.</p>
              </div>
            </div>

            <div class="form-grid">
              <div class="field">
                <label>Site Adı</label>
                <input type="text" id="stTitle" class="inp" value="${esc(s.site_title || 'KÜRŞAD HABER')}" />
              </div>
              <div class="field">
                <label>Slogan</label>
                <input type="text" id="stSlogan" class="inp" value="${esc(s.site_slogan || '')}" />
              </div>
            </div>

            <div class="field">
              <label>SEO Sayfa Başlığı (Title)</label>
              <input type="text" id="stSeoTitle" class="inp" value="${esc(s.seo_title || '')}" />
            </div>

            <div class="field">
              <label>SEO Meta Açıklaması (Description)</label>
              <textarea id="stSeoDesc" class="inp" rows="2">${esc(s.seo_desc || '')}</textarea>
            </div>

            <div class="form-grid">
              <div class="field" style="margin-bottom:0">
                <label>Logo Görseli (İsteğe Bağlı)</label>
                <div style="display:flex;gap:6px;margin-bottom:6px">
                  <label class="btn btn-sm" style="cursor:pointer">
                    📁 Logo Yükle
                    <input type="file" id="stLogoFile" accept="image/*" hidden />
                  </label>
                  <button type="button" class="btn btn-sm" id="btnClearLogo">Temizle</button>
                </div>
                <input type="text" id="stLogo" class="inp" value="${esc(s.logo || '')}" placeholder="Boşsa metin logo görünür" />
              </div>

              <div class="field" style="margin-bottom:0">
                <label>Site İkonu (Favicon)</label>
                <div style="display:flex;gap:6px;margin-bottom:6px">
                  <label class="btn btn-sm" style="cursor:pointer">
                    📁 Favicon Yükle
                    <input type="file" id="stFavFile" accept="image/*" hidden />
                  </label>
                </div>
                <input type="text" id="stFavicon" class="inp" value="${esc(s.favicon || '')}" placeholder="/images/favicon.svg" />
              </div>
            </div>
          </div>

          <!-- Renkler & Son Dakika Bandı -->
          <div class="card">
            <div class="card-head">
              <div>
                <h2>Renk Paleti &amp; Görünüm</h2>
                <p>Ana kırmızı (--red) ve koyu mürekkep (--ink) renklerini özelleştirin.</p>
              </div>
              <button type="button" class="btn btn-sm" id="btnResetColors">Varsayılana Dön</button>
            </div>

            <div class="form-grid">
              <div class="field">
                <label>Ana Kırmızı (--red)</label>
                <div style="display:flex;gap:8px;align-items:center">
                  <input type="color" id="stAccentPicker" value="${esc(s.accent || '#C1121F')}" style="width:44px;height:38px;border:1px solid #ccc;border-radius:5px;cursor:pointer" />
                  <input type="text" id="stAccent" class="inp" value="${esc(s.accent || '#C1121F')}" />
                </div>
              </div>
              <div class="field">
                <label>Koyu Mürekkep (--ink)</label>
                <div style="display:flex;gap:8px;align-items:center">
                  <input type="color" id="stInkPicker" value="${esc(s.ink || '#0D0D0F')}" style="width:44px;height:38px;border:1px solid #ccc;border-radius:5px;cursor:pointer" />
                  <input type="text" id="stInk" class="inp" value="${esc(s.ink || '#0D0D0F')}" />
                </div>
              </div>
            </div>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:10px 0 16px">
              <label class="sw-wrap">
                <span class="sw"><input type="checkbox" id="stShowUtil" ${s.show_util !== false ? 'checked' : ''} /><span class="sw-track"></span></span>
                <span>Üst Bilgi Çubuğu (.util)</span>
              </label>
              <label class="sw-wrap">
                <span class="sw sw-red"><input type="checkbox" id="stTickerOn" ${s.ticker_on !== false ? 'checked' : ''} /><span class="sw-track"></span></span>
                <span>Son Dakika Bandı</span>
              </label>
              <label class="sw-wrap">
                <span class="sw"><input type="checkbox" id="stShowSearch" ${s.show_search !== false ? 'checked' : ''} /><span class="sw-track"></span></span>
                <span>Arama Kutusu</span>
              </label>
              <label class="sw-wrap">
                <span class="sw"><input type="checkbox" id="stShowRail" ${s.show_rail !== false ? 'checked' : ''} /><span class="sw-track"></span></span>
                <span>En Çok Okunanlar Kutusu</span>
              </label>
            </div>

            <div class="form-grid">
              <div class="field" style="margin-bottom:0">
                <label>Son Dakika Etiketi</label>
                <input type="text" id="stTickerLabel" class="inp" value="${esc(s.ticker_label || 'SON DAKİKA')}" />
              </div>
              <div class="field" style="margin-bottom:0">
                <label>Bant Akış Süresi (Saniye)</label>
                <input type="number" id="stTickerSpeed" class="inp" value="${Number(s.ticker_speed) || 55}" min="15" max="180" />
              </div>
            </div>
          </div>

          <!-- Üst Bar Döviz & Hava Durumu -->
          <div class="card">
            <div class="card-head">
              <div>
                <h2>Üst Bar: Döviz Kurları &amp; İstanbul Hava Durumu</h2>
                <p>Otomatik API ile canlı çekebilir veya kapatıp manuel değer girebilirsiniz.</p>
              </div>
            </div>

            <div class="field">
              <label class="sw-wrap">
                <span class="sw"><input type="checkbox" id="stFxAuto" ${s.fx_auto !== false ? 'checked' : ''} /><span class="sw-track"></span></span>
                <span><b>Dolar &amp; Euro Otomatik API</b> (Anlık API: USD ${esc(util.autoSnapshot?.usd || '—')} · EUR ${esc(util.autoSnapshot?.eur || '—')})</span>
              </label>
            </div>

            <div class="form-grid">
              <div class="field">
                <label>Manuel Dolar Kuru (Otomatik Kapalıysa)</label>
                <input type="text" id="stUsdManual" class="inp" value="${esc(s.fx_usd_manual || '')}" placeholder="51,63" />
              </div>
              <div class="field">
                <label>Manuel Euro Kuru (Otomatik Kapalıysa)</label>
                <input type="text" id="stEurManual" class="inp" value="${esc(s.fx_eur_manual || '')}" placeholder="55,20" />
              </div>
            </div>

            <div class="field">
              <label class="sw-wrap">
                <span class="sw"><input type="checkbox" id="stWxAuto" ${s.wx_auto !== false ? 'checked' : ''} /><span class="sw-track"></span></span>
                <span><b>İstanbul Hava Durumu Otomatik API</b> (Anlık API: ${esc(util.autoSnapshot?.weather || '—')})</span>
              </label>
            </div>

            <div class="form-grid">
              <div class="field" style="margin-bottom:0">
                <label>Şehir Adı</label>
                <input type="text" id="stWxCity" class="inp" value="${esc(s.wx_city || 'İstanbul')}" placeholder="İstanbul" />
              </div>
              <div class="field" style="margin-bottom:0">
                <label>Manuel Hava Durumu (Otomatik Kapalıysa)</label>
                <input type="text" id="stWxManual" class="inp" value="${esc(s.wx_manual || '')}" placeholder="7° · Kapalı" />
              </div>
            </div>
          </div>

          <!-- Sosyal Medya, İletişim, Bülten & Footer -->
          <div class="card">
            <div class="card-head">
              <div>
                <h2>Sosyal Medya, İletişim &amp; Footer</h2>
                <p>Üst ve alt kısımda gösterilen iletişim ve sosyal ağ bağlantıları.</p>
              </div>
            </div>

            <div class="form-grid">
              <div class="field">
                <label>X (Twitter) Linki</label>
                <input type="text" id="stSocX" class="inp" value="${esc(s.social_x || '')}" />
              </div>
              <div class="field">
                <label>Instagram Linki</label>
                <input type="text" id="stSocIg" class="inp" value="${esc(s.social_ig || '')}" />
              </div>
              <div class="field">
                <label>YouTube Kanal Linki</label>
                <input type="text" id="stSocYt" class="inp" value="${esc(s.social_yt || '')}" />
              </div>
              <div class="field">
                <label>Facebook Linki</label>
                <input type="text" id="stSocFb" class="inp" value="${esc(s.social_fb || '')}" />
              </div>
            </div>

            <div class="form-grid">
              <div class="field">
                <label>İletişim E-posta</label>
                <input type="text" id="stEmail" class="inp" value="${esc(s.contact_email || '')}" />
              </div>
              <div class="field">
                <label>İletişim Telefon</label>
                <input type="text" id="stPhone" class="inp" value="${esc(s.contact_phone || '')}" />
              </div>
            </div>

            <div class="field">
              <label>Adres</label>
              <input type="text" id="stAddr" class="inp" value="${esc(s.contact_addr || '')}" />
            </div>

            <div class="field">
              <label>Footer Yayın İlkesi Metni</label>
              <input type="text" id="stFooterNote" class="inp" value="${esc(s.footer_note || '')}" />
            </div>

            <div class="field" style="margin-bottom:0">
              <label>Telif Hakkı Satırı ({yıl} ve {site} otomatik doldurulur)</label>
              <input type="text" id="stCopyright" class="inp" value="${esc(s.copyright || '')}" />
            </div>
          </div>
        </div>

        <!-- E-Posta Bülteni Metinleri -->
        <div class="card">
          <div class="card-head">
            <div>
              <h2>E-Posta Bülteni Kutusu</h2>
              <p>Sayfa altındaki bülten abonelik modülünün metinleri.</p>
            </div>
            <label class="sw-wrap">
              <span class="sw"><input type="checkbox" id="stNlOn" ${nl.on !== false ? 'checked' : ''} /><span class="sw-track"></span></span>
              <span>Bülten Kutusunu Göster</span>
            </label>
          </div>
          <div class="form-grid-3">
            <div class="field" style="margin-bottom:0">
              <label>Bülten Başlığı</label>
              <input type="text" id="stNlTitle" class="inp" value="${esc(nl.title || '')}" />
            </div>
            <div class="field" style="margin-bottom:0">
              <label>Bülten Açıklaması</label>
              <input type="text" id="stNlText" class="inp" value="${esc(nl.text || '')}" />
            </div>
            <div class="field" style="margin-bottom:0">
              <label>Buton Metni</label>
              <input type="text" id="stNlBtn" class="inp" value="${esc(nl.btn || 'KATIL')}" />
            </div>
          </div>
        </div>

        <div style="margin-bottom:26px">
          <button type="submit" class="btn btn-primary" style="padding:13px 28px;font-size:15px">
            💾 Tüm Site Ayarlarını Kaydet
          </button>
        </div>
      </form>

      <div class="form-grid">
        <!-- Bülten Aboneleri Listesi -->
        <div class="card">
          <div class="card-head">
            <div>
              <h2>Bülten Aboneleri (${fmtNum(subs.length)})</h2>
              <p>Sitedeki bülten formundan kayıt olan okurlar.</p>
            </div>
            ${subs.length ? `<button type="button" class="btn btn-sm" id="btnExportSubs">📥 CSV İndir</button>` : ''}
          </div>
          ${
            subs.length
              ? `<div class="table-wrap" style="max-height:280px;overflow-y:auto">
                   <table class="tbl">
                     <thead><tr><th>E-Posta</th><th>Kayıt Tarihi</th><th></th></tr></thead>
                     <tbody>
                       ${subs
                         .map(
                           (sb) => `<tr>
                             <td><b>${esc(sb.email)}</b></td>
                             <td>${esc(fmtDate(sb.created_at))}</td>
                             <td style="text-align:right">
                               <button type="button" class="btn btn-danger btn-sm" data-del-sub="${sb.id}">Sil</button>
                             </td>
                           </tr>`
                         )
                         .join('')}
                     </tbody>
                   </table>
                 </div>`
              : `<div style="color:var(--mut);padding:16px 0">Henüz kayıtlı bülten abonesi bulunmuyor.</div>`
          }
        </div>

        <!-- Yönetici Şifre Değiştirme -->
        <form class="card" id="passwordForm">
          <div class="card-head">
            <div>
              <h2>Yönetici Hesabı &amp; Şifre Değiştir</h2>
              <p>Giriş bilgilerinizi güvenle güncelleyin.</p>
            </div>
          </div>
          <div class="form-grid">
            <div class="field">
              <label>Kullanıcı Adı</label>
              <input type="text" id="admUsername" class="inp" value="${esc(currentAdmin?.username || 'admin')}" required />
            </div>
            <div class="field">
              <label>Görünen Ad</label>
              <input type="text" id="admDisplay" class="inp" value="${esc(currentAdmin?.display_name || '')}" required />
            </div>
          </div>
          <div class="form-grid">
            <div class="field">
              <label>Mevcut Şifre *</label>
              <input type="password" id="admCurPass" class="inp" required />
            </div>
            <div class="field">
              <label>Yeni Şifre (Değiştirmek İçin)</label>
              <input type="password" id="admNewPass" class="inp" placeholder="Boş bırakılırsa değişmez" />
            </div>
          </div>
          <button type="submit" class="btn btn-dark">🔒 Yönetici Bilgilerini Güncelle</button>
        </form>
      </div>
    `;

    // Renk seçici senkronizasyonu
    const accPick = $('#stAccentPicker');
    const accTxt = $('#stAccent');
    const inkPick = $('#stInkPicker');
    const inkTxt = $('#stInk');

    accPick?.addEventListener('input', () => (accTxt.value = accPick.value));
    accTxt?.addEventListener('input', () => {
      if (/^#[0-9a-f]{6}$/i.test(accTxt.value)) accPick.value = accTxt.value;
    });
    inkPick?.addEventListener('input', () => (inkTxt.value = inkPick.value));
    inkTxt?.addEventListener('input', () => {
      if (/^#[0-9a-f]{6}$/i.test(inkTxt.value)) inkPick.value = inkTxt.value;
    });

    $('#btnResetColors')?.addEventListener('click', () => {
      accPick.value = accTxt.value = '#C1121F';
      inkPick.value = inkTxt.value = '#0D0D0F';
    });

    // Logo ve Favicon yükleme
    $('#stLogoFile')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const url = await uploadImageFile(f);
        $('#stLogo').value = url;
        toast('Logo yüklendi.');
      } catch (err) {
        toast(err.message, true);
      }
    });
    $('#btnClearLogo')?.addEventListener('click', () => ($('#stLogo').value = ''));

    $('#stFavFile')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const url = await uploadImageFile(f);
        $('#stFavicon').value = url;
        toast('Favicon yüklendi.');
      } catch (err) {
        toast(err.message, true);
      }
    });

    // Ayarları Kaydet
    $('#settingsForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        site_title: $('#stTitle').value.trim(),
        site_slogan: $('#stSlogan').value.trim(),
        seo_title: $('#stSeoTitle').value.trim(),
        seo_desc: $('#stSeoDesc').value.trim(),
        logo: $('#stLogo').value.trim(),
        favicon: $('#stFavicon').value.trim(),
        accent: $('#stAccent').value.trim(),
        ink: $('#stInk').value.trim(),
        show_util: $('#stShowUtil').checked,
        ticker_on: $('#stTickerOn').checked,
        show_search: $('#stShowSearch').checked,
        show_rail: $('#stShowRail').checked,
        ticker_label: $('#stTickerLabel').value.trim(),
        ticker_speed: Number($('#stTickerSpeed').value) || 55,
        fx_auto: $('#stFxAuto').checked,
        fx_usd_manual: $('#stUsdManual').value.trim(),
        fx_eur_manual: $('#stEurManual').value.trim(),
        wx_auto: $('#stWxAuto').checked,
        wx_city: $('#stWxCity').value.trim() || 'İstanbul',
        wx_manual: $('#stWxManual').value.trim(),
        social_x: $('#stSocX').value.trim(),
        social_ig: $('#stSocIg').value.trim(),
        social_yt: $('#stSocYt').value.trim(),
        social_fb: $('#stSocFb').value.trim(),
        contact_email: $('#stEmail').value.trim(),
        contact_phone: $('#stPhone').value.trim(),
        contact_addr: $('#stAddr').value.trim(),
        footer_note: $('#stFooterNote').value.trim(),
        copyright: $('#stCopyright').value.trim(),
        newsletter: {
          on: $('#stNlOn').checked,
          title: $('#stNlTitle').value.trim(),
          text: $('#stNlText').value.trim(),
          btn: $('#stNlBtn').value.trim()
        }
      };

      try {
        await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify(payload) });
        toast('Tüm site ayarları kaydedildi!');
      } catch (err) {
        toast(err.message, true);
      }
    });

    // Abone CSV İndir / Sil
    $('#btnExportSubs')?.addEventListener('click', () => {
      const csv = 'E-Posta,Kayit Tarihi\n' + subs.map((x) => `${x.email},${x.created_at}`).join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'kursad-haber-aboneler.csv';
      a.click();
    });

    $$('[data-del-sub]', box).forEach((btn) =>
      btn.addEventListener('click', async () => {
        const id = Number(btn.getAttribute('data-del-sub'));
        try {
          await api(`/api/admin/subscribers/${id}`, { method: 'DELETE' });
          toast('Abone silindi.');
          renderSettingsTab();
        } catch (err) {
          toast(err.message, true);
        }
      })
    );

    // Yönetici Şifre Değiştirme
    $('#passwordForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/admin/password', {
          method: 'PUT',
          body: JSON.stringify({
            username: $('#admUsername').value.trim(),
            display_name: $('#admDisplay').value.trim(),
            current_password: $('#admCurPass').value,
            new_password: $('#admNewPass').value
          })
        });
        currentAdmin = res.admin;
        $('#adminUserLabel').textContent = `👤 ${currentAdmin.display_name}`;
        $('#admCurPass').value = '';
        $('#admNewPass').value = '';
        toast('Yönetici bilgileri güncellendi!');
      } catch (err) {
        toast(err.message, true);
      }
    });
  }

  // ============================================================================
  // SEKME GEÇİŞLERİ VE OTURUM YÖNETİMİ
  // ============================================================================

  function switchTab(tabName) {
    clearLiveTimer();
    activeTab = tabName;
    $('#pageHeading').textContent = TAB_TITLES[tabName] || 'Yönetim Paneli';
    $$('#sidebarNav .sb-btn').forEach((b) =>
      b.classList.toggle('active', b.getAttribute('data-tab') === tabName)
    );

    if (tabName === 'dashboard') renderDashboard();
    else if (tabName === 'articles') renderArticlesTab();
    else if (tabName === 'ticker') renderTickerTab();
    else if (tabName === 'live') renderLiveTab();
    else if (tabName === 'ads') renderAdsTab();
    else if (tabName === 'categories') renderCategoriesAndPagesTab();
    else if (tabName === 'settings') renderSettingsTab();
  }

  function showLoginScreen() {
    clearLiveTimer();
    $('#adminShell').hidden = true;
    $('#loginScreen').hidden = false;
  }

  function showAdminShell(admin) {
    currentAdmin = admin;
    $('#loginScreen').hidden = true;
    $('#adminShell').hidden = false;
    $('#adminUserLabel').textContent = `👤 ${admin.display_name || admin.username}`;
    switchTab('dashboard');
  }

  async function init() {
    $$('#sidebarNav .sb-btn').forEach((btn) =>
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')))
    );

    $('#btnQuickNewArticle')?.addEventListener('click', () => {
      clearLiveTimer();
      activeTab = 'articles';
      $('#pageHeading').textContent = 'Yeni Haber Ekle';
      $$('#sidebarNav .sb-btn').forEach((b) =>
        b.classList.toggle('active', b.getAttribute('data-tab') === 'articles')
      );
      openArticleEditor(null);
    });

    $('#btnLogout')?.addEventListener('click', async () => {
      await api('/api/admin/logout', { method: 'POST' }).catch(() => {});
      showLoginScreen();
    });

    $('#loginForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = $('#loginError');
      errEl.hidden = true;
      try {
        const res = await api('/api/admin/login', {
          method: 'POST',
          body: JSON.stringify({
            username: $('#loginUser').value.trim(),
            password: $('#loginPass').value
          })
        });
        $('#loginPass').value = '';
        showAdminShell(res.admin);
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
      }
    });

    try {
      const me = await api('/api/admin/me');
      showAdminShell(me.admin);
    } catch (_) {
      showLoginScreen();
    }
  }

  init();
})();
