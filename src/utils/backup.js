const fs   = require('fs');
const path = require('path');

const BACKUP_DIR = path.resolve(__dirname, '../../backups');
const KEEP_DAYS  = 10;

function pad(n) { return String(n).padStart(2, '0'); }

function todayStamp() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function runBackup(db) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });

  const filename = `salon-${todayStamp()}.db`;
  const dest     = path.join(BACKUP_DIR, filename);

  await db.backup(dest);
  console.log(`[backup] ${filename} ذخیره شد`);

  // فقط KEEP_DAYS روز آخر رو نگه دار
  const files = fs.readdirSync(BACKUP_DIR)
    .filter(f => f.startsWith('salon-') && f.endsWith('.db'))
    .sort();
  while (files.length > KEEP_DAYS) {
    const old = files.shift();
    fs.unlinkSync(path.join(BACKUP_DIR, old));
    console.log(`[backup] فایل قدیمی پاک شد: ${old}`);
  }
}

function startScheduler(db) {
  // بک‌آپ ۱۰ ثانیه بعد از راه‌اندازی
  setTimeout(() => runBackup(db).catch(e => console.error('[backup]', e.message)), 10_000);
  // بعد از آن هر ۲۴ ساعت
  setInterval(() => runBackup(db).catch(e => console.error('[backup]', e.message)), 24 * 60 * 60 * 1000);
}

module.exports = { runBackup, startScheduler, BACKUP_DIR };
