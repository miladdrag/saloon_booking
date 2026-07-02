const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');
const config = require('./config');

fs.mkdirSync(path.dirname(config.DB_PATH), { recursive: true });

const db = new Database(config.DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('foreign_keys = ON');
db.pragma('cache_size = -64000');
db.pragma('temp_store = MEMORY');
db.pragma('mmap_size = 268435456');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  full_name TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','manager','viewer')),
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
  last_login INTEGER,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER
);

CREATE TABLE IF NOT EXISTS halls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL,
  color TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  category TEXT NOT NULL DEFAULT 'zeytoon' CHECK (category IN ('zeytoon','sabz'))
);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  organization TEXT,
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
  created_by INTEGER REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
CREATE INDEX IF NOT EXISTS idx_customers_code ON customers(code);

CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  hall_id INTEGER NOT NULL REFERENCES halls(id),
  customer_name TEXT NOT NULL,
  phone TEXT,
  organization TEXT,
  attendees INTEGER,
  price INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  start_at INTEGER NOT NULL,
  end_at INTEGER NOT NULL,
  recurring_id INTEGER REFERENCES recurring_bookings(id) ON DELETE SET NULL,
  created_by INTEGER REFERENCES users(id),
  created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
  updated_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_bookings_hall_time ON bookings(hall_id, start_at, end_at);
CREATE INDEX IF NOT EXISTS idx_bookings_start ON bookings(start_at);
CREATE INDEX IF NOT EXISTS idx_bookings_recurring ON bookings(recurring_id);
CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings(customer_name);

CREATE TABLE IF NOT EXISTS recurring_bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  hall_id INTEGER NOT NULL REFERENCES halls(id),
  customer_name TEXT NOT NULL,
  phone TEXT,
  organization TEXT,
  attendees INTEGER,
  price INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_minute INTEGER NOT NULL,
  end_minute INTEGER NOT NULL,
  valid_from INTEGER NOT NULL,
  valid_to INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id),
  created_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
);

CREATE INDEX IF NOT EXISTS idx_recurring_hall_dow ON recurring_bookings(hall_id, day_of_week);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  username TEXT,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id INTEGER,
  ip TEXT,
  details TEXT,
  created_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_log(user_id);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
);
CREATE INDEX IF NOT EXISTS idx_refresh_user ON refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_refresh_hash ON refresh_tokens(token_hash);
`;

function init() {
  db.exec(SCHEMA);

  // ---------- migration: ستون‌های جدید روی DBهای موجود ----------
  // halls.category (zeytoon/sabz) — برای دسته‌بندی سالن‌ها
  const hallCols = db.prepare("PRAGMA table_info(halls)").all().map(c => c.name);
  if (!hallCols.includes('category')) {
    db.exec(`ALTER TABLE halls ADD COLUMN category TEXT NOT NULL DEFAULT 'zeytoon'`);
  }
  if (!hallCols.includes('work_start_minute')) {
    db.exec(`ALTER TABLE halls ADD COLUMN work_start_minute INTEGER NOT NULL DEFAULT 480`);
  }
  if (!hallCols.includes('work_end_minute')) {
    db.exec(`ALTER TABLE halls ADD COLUMN work_end_minute INTEGER NOT NULL DEFAULT 1380`);
  }

  // users.allowed_categories — کنترل دسترسی به دسته‌ها ('all', 'zeytoon', 'sabz')
  const userCols = db.prepare("PRAGMA table_info(users)").all().map(c => c.name);
  if (!userCols.includes('allowed_categories')) {
    db.exec(`ALTER TABLE users ADD COLUMN allowed_categories TEXT NOT NULL DEFAULT 'all'`);
  }

  // bookings.customer_id و recurring_bookings.customer_id — لینک به جدول مشتری
  // ستون nullable: رزروهای قدیمی فقط customer_name دارن، جدیدها customer_id هم دارن
  const bookCols = db.prepare("PRAGMA table_info(bookings)").all().map(c => c.name);
  if (!bookCols.includes('customer_id')) {
    db.exec(`ALTER TABLE bookings ADD COLUMN customer_id INTEGER REFERENCES customers(id)`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings(customer_id)`);
  }
  const recCols = db.prepare("PRAGMA table_info(recurring_bookings)").all().map(c => c.name);
  if (!recCols.includes('customer_id')) {
    db.exec(`ALTER TABLE recurring_bookings ADD COLUMN customer_id INTEGER REFERENCES customers(id)`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_recurring_customer ON recurring_bookings(customer_id)`);
  }
  if (!recCols.includes('session_count')) {
    db.exec(`ALTER TABLE recurring_bookings ADD COLUMN session_count INTEGER NOT NULL DEFAULT 1`);
  }
  if (!recCols.includes('session_duration_minutes')) {
    db.exec(`ALTER TABLE recurring_bookings ADD COLUMN session_duration_minutes INTEGER`);
  }

  // ---------- migration: اسم‌های قدیمی سالن → اسم‌های جدید (idempotent) ----------
  const migrateHallName = (oldName, newName, defaultColor, category) => {
    const tx = db.transaction(() => {
      const oldHall = db.prepare('SELECT id FROM halls WHERE name = ?').get(oldName);
      const newHall = db.prepare('SELECT id FROM halls WHERE name = ?').get(newName);
      if (!oldHall && !newHall) {
        db.prepare('INSERT INTO halls (name, color, category) VALUES (?, ?, ?)').run(newName, defaultColor, category);
      } else if (oldHall && !newHall) {
        db.prepare('UPDATE halls SET name = ?, category = ? WHERE id = ?').run(newName, category, oldHall.id);
      } else if (oldHall && newHall && oldHall.id !== newHall.id) {
        db.prepare('UPDATE bookings SET hall_id = ? WHERE hall_id = ?').run(newHall.id, oldHall.id);
        db.prepare('UPDATE recurring_bookings SET hall_id = ? WHERE hall_id = ?').run(newHall.id, oldHall.id);
        db.prepare('DELETE FROM halls WHERE id = ?').run(oldHall.id);
      } else if (newHall) {
        // اگه از قبل بوده، حداقل category رو set کن
        db.prepare(`UPDATE halls SET category = ? WHERE id = ? AND category != ?`).run(category, newHall.id, category);
      }
    });
    tx();
  };
  migrateHallName('زیتون', 'سالن چند منظوره زیتون', '#6b8e23', 'zeytoon');
  migrateHallName('سبز', 'سالن چند منظوره سبز', '#2e8b57', 'sabz');

  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  insertSetting.run('buffer_minutes', '10');
  insertSetting.run('min_booking_minutes', '30');
  insertSetting.run('max_booking_hours', '12');
  insertSetting.run('next_customer_code', '100001');
  insertSetting.run('default_session_minutes', '90');

  // ---------- migration: فیکس رزروهای دائمی که با bug timezone قدیمی ساخته شدن ----------
  // bug قدیمی: start_at از نیمه‌شب UTC حساب می‌شد به جای نیمه‌شب Tehran
  // در نتیجه ساعت‌ها 3:30 جلوتر از مقدار درست بودن
  // این migration هر booking از یه recurring رو چک می‌کنه که آیا start_at با start_minute مطابقه؛
  // اگه نه، fix می‌کنه (idempotent — رزروهای درست از نو fix نمی‌شن)
  try {
    const { tehranMidnightFor } = require('./utils/timezone');
    const buggy = db.prepare(`
      SELECT b.id, b.start_at, b.end_at, r.start_minute, r.end_minute
      FROM bookings b
      JOIN recurring_bookings r ON r.id = b.recurring_id
      WHERE b.recurring_id IS NOT NULL
    `).all();
    const fix = db.prepare('UPDATE bookings SET start_at = ?, end_at = ? WHERE id = ?');
    let fixed = 0;
    const tx = db.transaction(() => {
      for (const b of buggy) {
        const tehMidnight = tehranMidnightFor(b.start_at);
        const expectedSa = tehMidnight + b.start_minute * 60;
        const expectedEa = tehMidnight + b.end_minute * 60;
        if (b.start_at !== expectedSa) {
          fix.run(expectedSa, expectedEa, b.id);
          fixed++;
        }
      }
    });
    tx();
    if (fixed > 0) console.log(`[migration] ${fixed} رزرو دائمی با timezone درست fix شد`);
  } catch (e) {
    console.error('[migration recurring tz] failed:', e.message);
  }
}

function getSetting(key, defaultValue = null) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : defaultValue;
}

function setSetting(key, value) {
  db.prepare(`INSERT INTO settings (key, value, updated_at) VALUES (?, ?, strftime('%s','now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
    .run(key, String(value));
}

// تخصیص یک کد جدید مشتری (atomic، sequential 6 رقمی)
function allocateCustomerCode() {
  const tx = db.transaction(() => {
    const cur = parseInt(getSetting('next_customer_code', '100001'), 10);
    setSetting('next_customer_code', cur + 1);
    return String(cur);
  });
  return tx();
}

init();

module.exports = { db, getSetting, setSetting, allocateCustomerCode };
