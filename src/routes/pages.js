const path = require('path');
const fs = require('fs');
const express = require('express');
const { db } = require('../config/database');
const { COOKIE_NAME, verifyAdminToken } = require('../middleware/auth');
const { ARTICLE_LIST_SELECT, escapeHtml, buildPublicBootstrap } = require('../utils/helpers');

const router = express.Router();
const PUBLIC_DIR = path.join(__dirname, '..', '..', 'public');

router.get(['/admin', '/admin/*'], (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'admin.html'));
});

async function renderPortalShell(req, res) {
  try {
    const htmlPath = path.join(PUBLIC_DIR, 'index.html');
    let html = fs.readFileSync(htmlPath, 'utf8');
    const bootstrap = await buildPublicBootstrap(req.hostname);
    const s = bootstrap.settings;

    let pageTitle = s.seo_title || `${s.site_title} — Son Dakika Haberleri`;
    let pageDesc = s.seo_desc || s.site_desc || '';

    if (req.path === '/canli') {
      pageTitle = `${s.live?.title || 'Canlı Yayın'} — ${s.site_title}`;
      pageDesc = s.live?.note || pageDesc;
    } else if (req.path.startsWith('/haber/')) {
      const slug = decodeURIComponent(req.path.slice('/haber/'.length).split('/')[0] || '');
      const isAdminPreview = Boolean(verifyAdminToken(req.cookies?.[COOKIE_NAME]));
      const article = db
        .prepare(
          `SELECT a.*, c.name AS category_name, c.slug AS category_slug, c.color AS category_color
           FROM articles a
           LEFT JOIN categories c ON c.id = a.category_id
           WHERE a.slug = ? ${isAdminPreview ? '' : 'AND a.is_published = 1'}`
        )
        .get(slug);

      if (article) {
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
        bootstrap.initialArticle = { article, related };
        pageTitle = `${article.title} — ${s.site_title}`;
        pageDesc = article.summary || pageDesc;
      }
    } else if (req.path.startsWith('/kategori/')) {
      const slug = decodeURIComponent(req.path.slice('/kategori/'.length).split('/')[0] || '');
      const cat = bootstrap.categories.find((c) => c.slug === slug);
      if (cat) pageTitle = `${cat.name} Haberleri — ${s.site_title}`;
    } else if (req.path.startsWith('/sayfa/')) {
      const slug = decodeURIComponent(req.path.slice('/sayfa/'.length).split('/')[0] || '');
      const pg = db.prepare('SELECT slug, title, content, updated_at FROM pages WHERE slug = ?').get(slug);
      if (pg) {
        bootstrap.initialPage = pg;
        pageTitle = `${pg.title} — ${s.site_title}`;
      }
    }

    const accent = /^#[0-9a-f]{6}$/i.test(s.accent || '') ? s.accent : '#C1121F';
    const accentDark = /^#[0-9a-f]{6}$/i.test(s.accent_dark || '') ? s.accent_dark : '#8F000A';
    const ink = /^#[0-9a-f]{6}$/i.test(s.ink || '') ? s.ink : '#0D0D0F';
    const faviconHref = s.favicon || '/images/favicon.svg';
    const safeJson = JSON.stringify(bootstrap).replace(/<\//g, '<\\/');

    html = html
      .replace('{{PAGE_TITLE}}', escapeHtml(pageTitle))
      .replace('{{PAGE_DESC}}', escapeHtml(pageDesc))
      .replace('{{FAVICON_HREF}}', escapeHtml(faviconHref))
      .replace('/*{{THEME_VARS}}*/', `:root{--red:${accent};--red-d:${accentDark};--ink:${ink};}`)
      .replace('/*{{INITIAL_STATE}}*/', `window.__INITIAL_STATE__ = ${safeJson};`);

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err) {
    console.error('Sayfa oluşturma hatası:', err);
    res.status(500).send('Sunucu hatası oluştu.');
  }
}

router.get(['/', '/canli', '/ara', '/kategori/:slug', '/haber/:slug', '/sayfa/:slug'], renderPortalShell);

router.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API ucu bulunamadı.' });
  }
  return renderPortalShell(req, res);
});

module.exports = router;
