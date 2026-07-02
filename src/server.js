const path = require('path');
const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const rateLimit = require('express-rate-limit');

const config = require('./config');
require('./db');

const authRoutes = require('./routes/auth');
const hallsRoutes = require('./routes/halls');
const bookingsRoutes = require('./routes/bookings');
const recurringRoutes = require('./routes/recurring');
const analyticsRoutes = require('./routes/analytics');
const usersRoutes = require('./routes/users');
const settingsRoutes = require('./routes/settings');
const customersRoutes = require('./routes/customers');
const publicRoutes    = require('./routes/public');
const adminRoute      = require('./routes/adminRoute');
const { db }          = require('./db');
const { startScheduler } = require('./utils/backup');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      "default-src": ["'self'"],
      "script-src": ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net"],
      "style-src": ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net", "https://fonts.googleapis.com"],
      "font-src": ["'self'", "https://fonts.gstatic.com", "https://cdn.jsdelivr.net", "data:"],
      "img-src": ["'self'", "data:"],
      "connect-src": ["'self'"],
      // در حالت بدون HTTPS، مرورگر نباید resourceها رو به https upgrade کنه
      // (در غیر این صورت همه‌ی CSS/JS با NS_ERROR fail می‌شن)
      "upgrade-insecure-requests": null,
    },
  },
  // در HTTP، STS هم نباید فرستاده بشه
  strictTransportSecurity: false,
  crossOriginEmbedderPolicy: false,
}));
app.use(compression());
app.use(express.json({ limit: '128kb' }));
app.use(cookieParser());
app.use(cors({ origin: false, credentials: true }));

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api', apiLimiter);

app.use('/api/auth', authRoutes);
app.use('/api/halls', hallsRoutes);
app.use('/api/bookings', bookingsRoutes);
app.use('/api/recurring', recurringRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/customers', customersRoutes);
app.use('/api/public',   publicRoutes);
app.use('/api/admin',    adminRoute);

app.get('/api/health', (_req, res) => res.json({ ok: true, time: Date.now() }));

// صفحه عمومی ساعات آزاد — بدون لاگین
app.get('/view', (_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  res.sendFile(path.join(config.PROJECT_ROOT, 'public', 'view.html'));
});

// asset version — هر بار سرور start بشه یه version جدید
// همه‌ی <script src="..."> و <link href="..."> در index.html این version رو می‌گیرن
// نتیجه: بعد از هر آپدیت کد + restart، browser بدون نیاز به Ctrl+F5 آخرین نسخه رو می‌گیره
const ASSET_VERSION = Math.floor(Date.now() / 1000).toString(36);
const INDEX_PATH = path.join(config.PROJECT_ROOT, 'public', 'index.html');
let indexHtmlCached = null;
function getStampedIndex() {
  if (!indexHtmlCached || config.NODE_ENV !== 'production') {
    const raw = fs.readFileSync(INDEX_PATH, 'utf8');
    indexHtmlCached = raw.replace(/(src|href)="(\/(?:js|css)\/[^"]+)"/g, `$1="$2?v=${ASSET_VERSION}"`);
  }
  return indexHtmlCached;
}

// Static files: cache آره ولی هر بار با ETag revalidate
app.use(express.static(path.join(config.PROJECT_ROOT, 'public'), {
  etag: true,
  lastModified: true,
  index: false, // index.html رو از طریق catch-all می‌فرستیم تا stamping اعمال بشه
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  },
}));

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'not found' });
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.send(getStampedIndex());
});

app.use((err, req, res, next) => {
  console.error('[error]', err);
  res.status(500).json({ error: 'خطای داخلی سرور' });
});

const server = app.listen(config.PORT, () => {
  console.log(`\n  سرور رو پورت ${config.PORT} اجرا شد.`);
  console.log(`  محیط: ${config.NODE_ENV}`);
  console.log(`  دسترسی: http://localhost:${config.PORT}\n`);
  startScheduler(db);
});

process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));
