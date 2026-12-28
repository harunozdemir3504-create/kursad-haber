const express = require('express');
const { db, getSettings } = require('../config/database');
const { getLiveStreamStatus } = require('../services/youtubeLive');
const { COOKIE_NAME, verifyAdminToken } = require('../middleware/auth');
const { ARTICLE_LIST_SELECT, buildPublicBootstrap } = require('../utils/helpers');

const router = express.Router();

router.get('/bootstrap', async (req, res) => {
  try {
    const data = await buildPublicBootstrap(req.hostname);
    res.json(data);
  } catch (err) {
    console.error('Bootstrap hatası:', err);
    res.status(500).json({ error: 'Site verileri yüklenemedi.' });
  }
});

router.get('/live/status', async (req, res) => {
  try {
    const settings = getSettings();
    const live = await getLiveStreamStatus(settings.live, req.hostname);
    const breaking = db
      .prepare(
        `SELECT slug, title FROM articles
         WHERE is_published = 1 AND is_breaking = 1
         ORDER BY datetime(published_at) DESC, id DESC LIMIT 15`
      )
      .all();
    res.json({ live, breaking });
  } catch (_) {
    res.status(500).json({ error: 'Canlı yayın durumu alınamadı.' });
  }
});

router.get('/articles', (req, res) => {
  const { category, q, limit = 40 } = req.query;
  const lim = Math.min(Math.max(Number(limit) || 40, 1), 100);
  const params = [];
  const where = ['a.is_published = 1'];

  if (category) {
    where.push('c.slug = ?');
    params.push(String(category));
  }
  if (q && String(q).trim()) {
    const like = `%${String(q).trim()}%`;
    where.push('(a.title LIKE ? OR a.summary LIKE ? OR a.content LIKE ? OR a.author LIKE ? OR c.name LIKE ?)');
    params.push(like, like, like, like, like);
  }

  params.push(lim);
  const items = db
    .prepare(
      `${ARTICLE_LIST_SELECT}
       WHERE ${where.join(' AND ')}
       ORDER BY datetime(a.published_at) DESC, a.id DESC
       LIMIT ?`
    )
    .all(...params);

  res.json({ items });
});

router.get('/articles/:slug', (req, res) => {
  const slug = String(req.params.slug || '');
  const isAdminPreview = Boolean(verifyAdminToken(req.cookies?.[COOKIE_NAME]));

  const article = db
    .prepare(
      `SELECT
         a.*,
         c.name AS category_name, c.slug AS category_slug, c.color AS category_color
       FROM articles a
       LEFT JOIN categories c ON c.id = a.category_id
       WHERE a.slug = ? ${isAdminPreview ? '' : 'AND a.is_published = 1'}`
    )
    .get(slug);

  if (!article) {
    return res.status(404).json({ error: 'Haber bulunamadı.' });
  }

  if (article.is_published) {
    db.prepare('UPDATE articles SET views = views + 1 WHERE id = ?').run(article.id);
    article.views += 1;
  }

  const related = db
    .prepare(
      `${ARTICLE_LIST_SELECT}
       WHERE a.is_published = 1 AND a.id != ?
       ORDER BY (CASE WHEN a.category_id = ? THEN 0 ELSE 1 END), datetime(a.published_at) DESC
       LIMIT 4`
    )
    .all(article.id, article.category_id || -1);

  const mostRead = db
    .prepare(
      `${ARTICLE_LIST_SELECT}
       WHERE a.is_published = 1
       ORDER BY a.views DESC, datetime(a.published_at) DESC
       LIMIT 7`
    )
    .all();

  res.json({ article, related, mostRead });
});

router.get('/pages/:slug', (req, res) => {
  const page = db
    .prepare('SELECT slug, title, content, updated_at FROM pages WHERE slug = ?')
    .get(String(req.params.slug || ''));
  if (!page) {
    return res.status(404).json({ error: 'Sayfa bulunamadı.' });
  }
  res.json({ page });
});

router.post('/newsletter', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Lütfen geçerli bir e-posta adresi girin.' });
  }
  const existing = db.prepare('SELECT id FROM subscribers WHERE email = ?').get(email);
  if (existing) {
    return res.json({ ok: true, message: 'Bu e-posta adresi zaten bültenimize kayıtlı.' });
  }
  db.prepare('INSERT INTO subscribers (email) VALUES (?)').run(email);
  res.json({ ok: true, message: 'Bülten aboneliğiniz başarıyla tamamlandı!' });
});

router.post('/ads/:slot/click', (req, res) => {
  db.prepare('UPDATE ads SET clicks = clicks + 1 WHERE slot = ?').run(String(req.params.slot || ''));
  res.json({ ok: true });
});

module.exports = router;
