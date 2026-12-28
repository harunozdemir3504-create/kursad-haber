const { db, getSettings, slugify } = require('../config/database');
const { getUtilBarData } = require('../services/marketWeather');
const { getLiveStreamStatus } = require('../services/youtubeLive');

const ARTICLE_LIST_SELECT = `
  SELECT
    a.id, a.slug, a.title, a.summary, a.cover_image, a.cover_caption,
    a.category_id, a.author, a.is_breaking, a.is_pinned, a.is_published,
    a.views, a.published_at, a.updated_at,
    c.name AS category_name, c.slug AS category_slug, c.color AS category_color
  FROM articles a
  LEFT JOIN categories c ON c.id = a.category_id
`;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function computeAdStatus(ad) {
  if (!ad.is_active) return 'disabled';
  const hasContent =
    (ad.ad_type === 'image' && String(ad.image_url || '').trim() !== '') ||
    (ad.ad_type === 'html' && String(ad.html_code || '').trim() !== '');
  if (!hasContent) return 'empty';

  const now = new Date();
  if (ad.start_date) {
    const start = new Date(ad.start_date.length === 10 ? `${ad.start_date}T00:00:00` : ad.start_date);
    if (!isNaN(start.getTime()) && now < start) return 'scheduled';
  }
  if (ad.end_date) {
    const end = new Date(ad.end_date.length === 10 ? `${ad.end_date}T23:59:59` : ad.end_date);
    if (!isNaN(end.getTime()) && now > end) return 'expired';
  }
  return 'active';
}

function getActiveAdsMap() {
  const rows = db.prepare('SELECT * FROM ads').all();
  const map = {};
  for (const ad of rows) {
    if (computeAdStatus(ad) === 'active') {
      map[ad.slot] = {
        slot: ad.slot,
        ad_type: ad.ad_type,
        image_url: ad.image_url,
        link_url: ad.link_url,
        html_code: ad.html_code
      };
    }
  }
  return map;
}

function sanitizePublicSettings(settings) {
  const copy = JSON.parse(JSON.stringify(settings));
  if (copy.live) {
    delete copy.live.youtube_api_key;
  }
  return copy;
}

function ensureUniqueArticleSlug(rawTitleOrSlug, excludeId = null) {
  const base = slugify(rawTitleOrSlug);
  let candidate = base;
  let n = 2;
  while (true) {
    const existing = excludeId
      ? db.prepare('SELECT id FROM articles WHERE slug = ? AND id != ?').get(candidate, excludeId)
      : db.prepare('SELECT id FROM articles WHERE slug = ?').get(candidate);
    if (!existing) return candidate;
    candidate = `${base}-${n++}`;
  }
}

async function buildPublicBootstrap(hostname) {
  const settings = getSettings();
  const [util, live] = await Promise.all([
    getUtilBarData(settings),
    getLiveStreamStatus(settings.live, hostname)
  ]);

  const categories = db
    .prepare('SELECT * FROM categories ORDER BY sort_order ASC, id ASC')
    .all();

  const articles = db
    .prepare(
      `${ARTICLE_LIST_SELECT}
       WHERE a.is_published = 1
       ORDER BY a.is_pinned DESC, datetime(a.published_at) DESC, a.id DESC
       LIMIT 80`
    )
    .all();

  const breaking = db
    .prepare(
      `${ARTICLE_LIST_SELECT}
       WHERE a.is_published = 1 AND a.is_breaking = 1
       ORDER BY datetime(a.published_at) DESC, a.id DESC
       LIMIT 15`
    )
    .all();

  const mostRead = db
    .prepare(
      `${ARTICLE_LIST_SELECT}
       WHERE a.is_published = 1
       ORDER BY a.views DESC, datetime(a.published_at) DESC
       LIMIT 7`
    )
    .all();

  const pages = db
    .prepare('SELECT slug, title FROM pages ORDER BY sort_order ASC, title ASC')
    .all();

  return {
    settings: sanitizePublicSettings(settings),
    util,
    live,
    categories,
    articles,
    breaking,
    mostRead,
    ads: getActiveAdsMap(),
    pages
  };
}

module.exports = {
  ARTICLE_LIST_SELECT,
  escapeHtml,
  computeAdStatus,
  getActiveAdsMap,
  sanitizePublicSettings,
  ensureUniqueArticleSlug,
  buildPublicBootstrap
};
