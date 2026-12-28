const path = require('path');
const multer = require('multer');
const { slugify, UPLOADS_DIR } = require('./database');

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const base = slugify(path.basename(file.originalname || 'gorsel', ext)).slice(0, 50);
    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    cb(null, `${base}-${unique}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = /\.(jpe?g|png|webp|gif|svg|ico|avif)$/i;
    if (allowed.test(file.originalname || '') || /^image\//i.test(file.mimetype || '')) {
      cb(null, true);
    } else {
      cb(new Error('Yalnızca görsel dosyaları (JPG, PNG, WEBP, GIF, SVG, ICO) yüklenebilir.'));
    }
  }
});

module.exports = { upload };
