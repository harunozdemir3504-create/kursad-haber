const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const COOKIE_NAME = 'kh_admin_token';
const JWT_SECRET = process.env.JWT_SECRET || 'kursad-haber-prod-secret-key-2026-x9f2k';

function signAdminToken(admin) {
  return jwt.sign(
    { id: admin.id, username: admin.username, role: 'admin' },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function verifyAdminToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (_) {
    return null;
  }
}

function requireAdmin(req, res, next) {
  const bearer = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7)
    : '';
  const token = req.cookies?.[COOKIE_NAME] || bearer;
  if (!token) {
    return res.status(401).json({ error: 'Oturum açmanız gerekiyor.' });
  }
  const decoded = verifyAdminToken(token);
  if (!decoded) {
    return res.status(401).json({ error: 'Oturum süresi doldu, lütfen tekrar giriş yapın.' });
  }
  req.admin = decoded;
  next();
}

module.exports = {
  COOKIE_NAME,
  signAdminToken,
  verifyAdminToken,
  requireAdmin,
  bcrypt
};
