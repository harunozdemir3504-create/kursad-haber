const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');

const { UPLOADS_DIR } = require('./src/config/database');
const publicApiRoutes = require('./src/routes/publicApi');
const adminApiRoutes = require('./src/routes/adminApi');
const pageRoutes = require('./src/routes/pages');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Temel Ara Yazılımlar
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());

// Statik Dosyalar (/uploads ve /public)
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '7d' }));
app.use(express.static(path.join(__dirname, 'public'), { index: false }));

// API ve Sayfa Rotaları
app.use('/api/admin', adminApiRoutes);
app.use('/api', publicApiRoutes);
app.use('/', pageRoutes);

app.listen(PORT, () => {
  console.log(`\n====================================================`);
  console.log(`  KÜRŞAD HABER Yayında : http://localhost:${PORT}`);
  console.log(`  Canlı Yayın Ekranı   : http://localhost:${PORT}/canli`);
  console.log(`  Yönetim Paneli       : http://localhost:${PORT}/admin`);
  console.log(`====================================================\n`);
});
