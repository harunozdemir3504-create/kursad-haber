const express = require('express');
const { db, getSettings, saveSettings, slugify } = require('../config/database');
const { upload } = require('../config/upload');
const { parseYouTubeInput } = require('../utils/youtube');
const { getLiveStreamStatus, invalidateLiveCache } = require('../services/youtubeLive');
const { getUtilBarData } = require('../services/marketWeather');
const { COOKIE_NAME, signAdminToken, requireAdmin, bcrypt } = require('../middleware/auth');
const { ARTICLE_LIST_SELECT, computeAdStatus, ensureUniqueArticleSlug } = require('../utils/helpers');

const router = express.Router();

// ─── Kimlik Doğrulama ────────────────────────────────────────────────────────

router.post('/login', (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  if (!username || !password) {
    return res.status(400).json({ error: 'Kullanıcı adı ve şifre zorunludur.' });
  }

  const admin = db.prepare('SELECT * FROM admins WHERE username = ?').get(username);
  if (!admin || !bcrypt.compareSync(password, admin.password_hash)) {
    return res.status(401).json({ error: 'Kullanıcı adı veya şifre hatalı.' });
  }

  const token = signAdminToken(admin);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });

  res.json({
    ok: true,
    admin: { id: admin.id, username: admin.username, display_name: admin.display_name }
  });
});

router.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE_NAME);
  res.json({ ok: true });
});

router.get('/me', requireAdmin, (req, res) => {
  const admin = db
    .prepare('SELECT id, username, display_name FROM admins WHERE id = ?')
    .get(req.admin.id);
  if (!admin) {
    res.clearCookie(COOKIE_NAME);
    return res.status(401).json({ error: 'Kullanıcı bulunamadı.' });
  }
  res.json({ admin });
});

router.put('/password', requireAdmin, (req, res) => {
  const { current_password, new_password, username, display_name } = req.body || {};
  const admin = db.prepare('SELECT * FROM admins WHERE id = ?').get(req.admin.id);
  if (!admin) return res.status(404).json({ error: 'Yönetici bulunamadı.' });

  if (!current_password || !bcrypt.compareSync(String(current_password), admin.password_hash)) {
    return res.status(400).json({ error: 'Mevcut şifrenizi hatalı girdiniz.' });
  }

  const nextUsername = String(username || admin.username).trim() || admin.username;
  const nextDisplay = String(display_name || admin.display_name).trim() || admin.display_name;
  let nextHash = admin.password_hash;

  if (new_password && String(new_password).trim()) {
    if (String(new_password).length < 5) {
      return res.status(400).json({ error: 'Yeni şifre en az 5 karakter olmalıdır.' });
    }
    nextHash = bcrypt.hashSync(String(new_password), 10);
  }

  try {
    db.prepare(
      'UPDATE admins SET username = ?, display_name = ?, password_hash = ? WHERE id = ?'
    ).run(nextUsername, nextDisplay, nextHash, admin.id);
  } catch (_) {
    return res.status(400).json({ error: 'Bu kullanıcı adı zaten kullanılıyor.' });
  }

  const updated = db.prepare('SELECT id, username, display_name FROM admins WHERE id = ?').get(admin.id);
  const token = signAdminToken(updated);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });

  res.json({ ok: true, admin: updated, message: 'Yönetici bilgileri güncellendi.' });
});

// ─── Dosya Yükleme ───────────────────────────────────────────────────────────

router.post('/upload', requireAdmin, (req, res) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Dosya yüklenemedi.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Yüklenecek dosya seçilmedi.' });
    }
    res.json({
      ok: true,
      url: `/uploads/${req.file.filename}`,
      filename: req.file.filename
    });
  });
});

// ─── 1. Özet (Dashboard) ─────────────────────────────────────────────────────

router.get('/dashboard', requireAdmin, async (req, res) => {
  const statsRow = db
    .prepare(
      `SELECT
         COUNT(*) AS totalArticles,
         SUM(CASE WHEN is_published = 1 THEN 1 ELSE 0 END) AS publishedArticles,
         SUM(CASE WHEN is_published = 0 THEN 1 ELSE 0 END) AS draftArticles,
         SUM(CASE WHEN is_breaking = 1 AND is_published = 1 THEN 1 ELSE 0 END) AS breakingArticles,
         COALESCE(SUM(views), 0) AS totalViews
       FROM articles`
    )
    .get();

  const allAds = db.prepare('SELECT * FROM ads').all();
  const activeAdsCount = allAds.filter((a) => computeAdStatus(a) === 'active').length;
  const subscribersCount = db.prepare('SELECT COUNT(*) AS cnt FROM subscribers').get().cnt;

  const settings = getSettings();
  const [liveStatus, util] = await Promise.all([
    getLiveStreamStatus(settings.live, req.hostname),
    getUtilBarData(settings)
  ]);

  const recentArticles = db
    .prepare(`${ARTICLE_LIST_SELECT} ORDER BY datetime(a.published_at) DESC, a.id DESC LIMIT 6`)
    .all();

  const topArticles = db
    .prepare(`${ARTICLE_LIST_SELECT} WHERE a.is_published = 1 ORDER BY a.views DESC LIMIT 6`)
    .all();

  res.json({
    stats: {
      totalArticles: statsRow.totalArticles || 0,
      publishedArticles: statsRow.publishedArticles || 0,
      draftArticles: statsRow.draftArticles || 0,
      breakingArticles: statsRow.breakingArticles || 0,
      totalViews: statsRow.totalViews || 0,
      activeAdsCount,
      subscribersCount
    },
    liveStatus,
    util,
    utilConfig: {
      fx_auto: settings.fx_auto !== false,
      wx_auto: settings.wx_auto !== false,
      wx_city: settings.wx_city || 'İstanbul',
      fx_usd_manual: settings.fx_usd_manual || '',
      fx_eur_manual: settings.fx_eur_manual || '',
      wx_manual: settings.wx_manual || ''
    },
    recentArticles,
    topArticles
  });
});

router.post('/util/refresh', requireAdmin, async (_req, res) => {
  const settings = getSettings();
  const util = await getUtilBarData(settings, true);
  res.json({ ok: true, util });
});

// ─── 2. Haberler & Son Dakika Yönetimi ───────────────────────────────────────

router.get('/articles', requireAdmin, (req, res) => {
  const { q, category_id, filter } = req.query;
  const where = ['1=1'];
  const params = [];

  if (category_id) {
    where.push('a.category_id = ?');
    params.push(Number(category_id));
  }
  if (filter === 'published') where.push('a.is_published = 1');
  else if (filter === 'draft') where.push('a.is_published = 0');
  else if (filter === 'breaking') where.push('a.is_breaking = 1');
  else if (filter === 'pinned') where.push('a.is_pinned = 1');

  if (q && String(q).trim()) {
    const like = `%${String(q).trim()}%`;
    where.push('(a.title LIKE ? OR a.summary LIKE ? OR a.author LIKE ?)');
    params.push(like, like, like);
  }

  const items = db
    .prepare(
      `${ARTICLE_LIST_SELECT}
       WHERE ${where.join(' AND ')}
       ORDER BY a.is_pinned DESC, datetime(a.published_at) DESC, a.id DESC`
    )
    .all(...params);

  res.json({ items });
});

router.get('/articles/:id', requireAdmin, (req, res) => {
  const item = db.prepare('SELECT * FROM articles WHERE id = ?').get(Number(req.params.id));
  if (!item) return res.status(404).json({ error: 'Haber bulunamadı.' });
  res.json({ item });
});

router.post('/articles', requireAdmin, (req, res) => {
  const b = req.body || {};
  const title = String(b.title || '').trim();
  if (!title) return res.status(400).json({ error: 'Haber başlığı zorunludur.' });

  const slug = ensureUniqueArticleSlug(b.slug || title);
  const summary = String(b.summary || '').trim();
  const content = String(b.content || '').trim();
  const cover_image = String(b.cover_image || '').trim();
  const cover_caption = String(b.cover_caption || '').trim();
  const category_id = b.category_id ? Number(b.category_id) : null;
  const author = String(b.author || 'Haber Merkezi').trim() || 'Haber Merkezi';
  const is_breaking = b.is_breaking ? 1 : 0;
  const is_pinned = b.is_pinned ? 1 : 0;
  const is_published = b.is_published === undefined || b.is_published ? 1 : 0;
  const nowIso = new Date().toISOString();
  const published_at = b.published_at ? new Date(b.published_at).toISOString() : nowIso;

  const tx = db.transaction(() => {
    if (is_pinned) {
      db.prepare('UPDATE articles SET is_pinned = 0 WHERE is_pinned = 1').run();
    }
    const info = db
      .prepare(
        `INSERT INTO articles (
           slug, title, summary, content, cover_image, cover_caption,
           category_id, author, is_breaking, is_pinned, is_published, published_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        slug, title, summary, content, cover_image, cover_caption,
        category_id, author, is_breaking, is_pinned, is_published, published_at, nowIso
      );
    return info.lastInsertRowid;
  });

  const newId = tx();
  res.json({ ok: true, item: db.prepare('SELECT * FROM articles WHERE id = ?').get(newId) });
});

router.put('/articles/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM articles WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Haber bulunamadı.' });

  const b = req.body || {};
  const title = String(b.title ?? existing.title).trim();
  if (!title) return res.status(400).json({ error: 'Haber başlığı zorunludur.' });

  const slug = ensureUniqueArticleSlug(b.slug || title, id);
  const summary = String(b.summary ?? existing.summary).trim();
  const content = String(b.content ?? existing.content).trim();
  const cover_image = String(b.cover_image ?? existing.cover_image).trim();
  const cover_caption = String(b.cover_caption ?? existing.cover_caption).trim();
  const category_id = b.category_id !== undefined ? (b.category_id ? Number(b.category_id) : null) : existing.category_id;
  const author = String(b.author ?? existing.author).trim() || 'Haber Merkezi';
  const is_breaking = b.is_breaking !== undefined ? (b.is_breaking ? 1 : 0) : existing.is_breaking;
  const is_pinned = b.is_pinned !== undefined ? (b.is_pinned ? 1 : 0) : existing.is_pinned;
  const is_published = b.is_published !== undefined ? (b.is_published ? 1 : 0) : existing.is_published;
  const nowIso = new Date().toISOString();
  const published_at = b.published_at ? new Date(b.published_at).toISOString() : existing.published_at;

  const tx = db.transaction(() => {
    if (is_pinned) {
      db.prepare('UPDATE articles SET is_pinned = 0 WHERE id != ? AND is_pinned = 1').run(id);
    }
    db.prepare(
      `UPDATE articles SET
         slug = ?, title = ?, summary = ?, content = ?, cover_image = ?, cover_caption = ?,
         category_id = ?, author = ?, is_breaking = ?, is_pinned = ?, is_published = ?,
         published_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      slug, title, summary, content, cover_image, cover_caption,
      category_id, author, is_breaking, is_pinned, is_published, published_at, nowIso, id
    );
  });

  tx();
  res.json({ ok: true, item: db.prepare('SELECT * FROM articles WHERE id = ?').get(id) });
});

router.patch('/articles/:id/toggle', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const { field, value } = req.body || {};
  if (!['is_breaking', 'is_pinned', 'is_published'].includes(field)) {
    return res.status(400).json({ error: 'Geçersiz alan.' });
  }
  const existing = db.prepare('SELECT * FROM articles WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Haber bulunamadı.' });

  const nextVal = value !== undefined ? (value ? 1 : 0) : existing[field] ? 0 : 1;
  const tx = db.transaction(() => {
    if (field === 'is_pinned' && nextVal === 1) {
      db.prepare('UPDATE articles SET is_pinned = 0 WHERE id != ?').run(id);
    }
    db.prepare(`UPDATE articles SET ${field} = ?, updated_at = ? WHERE id = ?`).run(
      nextVal, new Date().toISOString(), id
    );
  });
  tx();

  res.json({ ok: true, item: db.prepare('SELECT * FROM articles WHERE id = ?').get(id) });
});

router.delete('/articles/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM articles WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// ─── 3. Canlı Yayın Kontrol Merkezi ──────────────────────────────────────────

router.get('/live', requireAdmin, async (req, res) => {
  const settings = getSettings();
  const parsed = parseYouTubeInput(settings.live?.url || '');
  const status = await getLiveStreamStatus(settings.live, req.hostname, req.query.refresh === '1');
  res.json({ config: settings.live, parsed, status });
});

router.post('/live/parse', requireAdmin, (req, res) => {
  res.json({ parsed: parseYouTubeInput(req.body?.url || '') });
});

router.put('/live', requireAdmin, async (req, res) => {
  const b = req.body || {};
  const current = getSettings().live || {};
  const nextLive = {
    on: b.on !== undefined ? Boolean(b.on) : current.on,
    url: b.url !== undefined ? String(b.url).trim() : current.url,
    youtube_api_key: b.youtube_api_key !== undefined ? String(b.youtube_api_key).trim() : current.youtube_api_key,
    title: b.title !== undefined ? String(b.title).trim() || 'CANLI YAYIN' : current.title,
    note: b.note !== undefined ? String(b.note).trim() : current.note,
    offline: b.offline !== undefined ? String(b.offline).trim() || 'Şu anda canlı yayın yok.' : current.offline,
    banner: b.banner !== undefined ? Boolean(b.banner) : current.banner,
    lower_third: b.lower_third !== undefined ? Boolean(b.lower_third) : current.lower_third,
    chat_on: b.chat_on !== undefined ? Boolean(b.chat_on) : current.chat_on
  };

  saveSettings({ live: nextLive });
  invalidateLiveCache();
  const parsed = parseYouTubeInput(nextLive.url);
  const status = await getLiveStreamStatus(nextLive, req.hostname, true);
  res.json({ ok: true, config: nextLive, parsed, status });
});

// ─── 4. Reklam & Sponsor Yönetimi ────────────────────────────────────────────

router.get('/ads', requireAdmin, (_req, res) => {
  const order = { header: 1, side: 2, inline: 3, footer: 4 };
  const items = db
    .prepare('SELECT * FROM ads')
    .all()
    .sort((a, b) => (order[a.slot] || 99) - (order[b.slot] || 99))
    .map((ad) => ({ ...ad, effective_status: computeAdStatus(ad) }));
  res.json({ items });
});

router.put('/ads/:slot', requireAdmin, (req, res) => {
  const slot = String(req.params.slot || '');
  const existing = db.prepare('SELECT * FROM ads WHERE slot = ?').get(slot);
  if (!existing) return res.status(404).json({ error: 'Reklam alanı bulunamadı.' });

  const b = req.body || {};
  db.prepare(
    `UPDATE ads SET
       is_active = ?, ad_type = ?, image_url = ?, link_url = ?,
       html_code = ?, start_date = ?, end_date = ?, updated_at = ?
     WHERE slot = ?`
  ).run(
    b.is_active ? 1 : 0,
    b.ad_type === 'html' ? 'html' : 'image',
    String(b.image_url ?? existing.image_url).trim(),
    String(b.link_url ?? existing.link_url).trim(),
    String(b.html_code ?? existing.html_code),
    String(b.start_date ?? '').trim(),
    String(b.end_date ?? '').trim(),
    new Date().toISOString(),
    slot
  );

  const updated = db.prepare('SELECT * FROM ads WHERE slot = ?').get(slot);
  res.json({ ok: true, item: { ...updated, effective_status: computeAdStatus(updated) } });
});

// ─── 5. Kategoriler & Kurumsal Sayfalar ──────────────────────────────────────

router.get('/categories', requireAdmin, (_req, res) => {
  const items = db
    .prepare(
      `SELECT c.*, (SELECT COUNT(*) FROM articles a WHERE a.category_id = c.id) AS article_count
       FROM categories c ORDER BY c.sort_order ASC, c.id ASC`
    )
    .all();
  res.json({ items });
});

router.post('/categories', requireAdmin, (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Kategori adı zorunludur.' });

  const slug = slugify(b.slug || name);
  if (db.prepare('SELECT id FROM categories WHERE slug = ?').get(slug)) {
    return res.status(400).json({ error: 'Bu kategori bağlantısı (slug) zaten mevcut.' });
  }

  const color = /^#[0-9a-f]{6}$/i.test(String(b.color || '')) ? b.color : '#C1121F';
  const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM categories').get().m;
  const sort_order = b.sort_order !== undefined ? Number(b.sort_order) : maxOrder + 10;

  const info = db
    .prepare(
      'INSERT INTO categories (slug, name, color, sort_order, show_in_nav, show_on_home) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(slug, name, color, sort_order, b.show_in_nav === false ? 0 : 1, b.show_on_home === false ? 0 : 1);

  res.json({ ok: true, item: db.prepare('SELECT * FROM categories WHERE id = ?').get(info.lastInsertRowid) });
});

router.put('/categories/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Kategori bulunamadı.' });

  const b = req.body || {};
  const name = String(b.name ?? existing.name).trim();
  if (!name) return res.status(400).json({ error: 'Kategori adı zorunludur.' });

  const slug = slugify(b.slug || name);
  if (db.prepare('SELECT id FROM categories WHERE slug = ? AND id != ?').get(slug, id)) {
    return res.status(400).json({ error: 'Bu slug başka bir kategoride kullanılıyor.' });
  }

  db.prepare(
    `UPDATE categories SET slug = ?, name = ?, color = ?, sort_order = ?, show_in_nav = ?, show_on_home = ? WHERE id = ?`
  ).run(
    slug,
    name,
    /^#[0-9a-f]{6}$/i.test(String(b.color || '')) ? b.color : existing.color,
    b.sort_order !== undefined ? Number(b.sort_order) : existing.sort_order,
    b.show_in_nav !== undefined ? (b.show_in_nav ? 1 : 0) : existing.show_in_nav,
    b.show_on_home !== undefined ? (b.show_on_home ? 1 : 0) : existing.show_on_home,
    id
  );

  res.json({ ok: true, item: db.prepare('SELECT * FROM categories WHERE id = ?').get(id) });
});

router.delete('/categories/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM categories WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

router.get('/pages', requireAdmin, (_req, res) => {
  res.json({ items: db.prepare('SELECT * FROM pages ORDER BY sort_order ASC, title ASC').all() });
});

router.post('/pages', requireAdmin, (req, res) => {
  const b = req.body || {};
  const title = String(b.title || '').trim();
  if (!title) return res.status(400).json({ error: 'Sayfa başlığı zorunludur.' });

  const slug = slugify(b.slug || title);
  if (db.prepare('SELECT slug FROM pages WHERE slug = ?').get(slug)) {
    return res.status(400).json({ error: 'Bu sayfa adresi zaten mevcut.' });
  }

  db.prepare('INSERT INTO pages (slug, title, content, sort_order, updated_at) VALUES (?, ?, ?, ?, ?)').run(
    slug, title, String(b.content || ''), Number(b.sort_order) || 50, new Date().toISOString()
  );

  res.json({ ok: true, item: db.prepare('SELECT * FROM pages WHERE slug = ?').get(slug) });
});

router.put('/pages/:slug', requireAdmin, (req, res) => {
  const slug = String(req.params.slug || '');
  const existing = db.prepare('SELECT * FROM pages WHERE slug = ?').get(slug);
  if (!existing) return res.status(404).json({ error: 'Sayfa bulunamadı.' });

  const b = req.body || {};
  db.prepare('UPDATE pages SET title = ?, content = ?, updated_at = ? WHERE slug = ?').run(
    String(b.title ?? existing.title).trim() || existing.title,
    String(b.content ?? existing.content),
    new Date().toISOString(),
    slug
  );

  res.json({ ok: true, item: db.prepare('SELECT * FROM pages WHERE slug = ?').get(slug) });
});

router.delete('/pages/:slug', requireAdmin, (req, res) => {
  const slug = String(req.params.slug || '');
  if (['kunye', 'iletisim', 'reklam'].includes(slug)) {
    return res.status(400).json({ error: 'Temel kurumsal sayfalar silinemez, içeriğini düzenleyebilirsiniz.' });
  }
  db.prepare('DELETE FROM pages WHERE slug = ?').run(slug);
  res.json({ ok: true });
});

// ─── 6. Site Ayarları & Bülten Aboneleri ─────────────────────────────────────

router.get('/settings', requireAdmin, async (_req, res) => {
  const settings = getSettings();
  const util = await getUtilBarData(settings);
  res.json({ settings, util });
});

router.put('/settings', requireAdmin, async (req, res) => {
  const { live: _ignoredLive, ...rest } = req.body || {};
  const updated = saveSettings(rest);
  const util = await getUtilBarData(updated);
  res.json({ ok: true, settings: updated, util });
});

router.get('/subscribers', requireAdmin, (_req, res) => {
  res.json({
    items: db.prepare('SELECT * FROM subscribers ORDER BY datetime(created_at) DESC, id DESC').all()
  });
});

router.delete('/subscribers/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM subscribers WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

module.exports = router;
