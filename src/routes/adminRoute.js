const express = require('express');
const path    = require('path');
const os      = require('os');
const fs      = require('fs');
const { db }  = require('../db');
const { authenticate, adminOnly } = require('../middleware/auth');
const { runBackup, BACKUP_DIR }   = require('../utils/backup');

const router = express.Router();

// دانلود بک‌آپ فوری دیتابیس
router.get('/backup', authenticate, adminOnly, async (req, res) => {
  const tmp = path.join(os.tmpdir(), `salon-backup-${Date.now()}.db`);
  try {
    await db.backup(tmp);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    res.download(tmp, `salon-backup-${stamp}.db`, (err) => {
      fs.unlink(tmp, () => {});
      if (err && !res.headersSent) res.status(500).json({ error: 'خطا در ارسال فایل' });
    });
  } catch (e) {
    fs.unlink(tmp, () => {});
    res.status(500).json({ error: 'خطا در ساخت بک‌آپ' });
  }
});

// لیست بک‌آپ‌های خودکار موجود
router.get('/backups', authenticate, adminOnly, (req, res) => {
  try {
    if (!fs.existsSync(BACKUP_DIR)) return res.json({ backups: [] });
    const files = fs.readdirSync(BACKUP_DIR)
      .filter(f => f.startsWith('salon-') && f.endsWith('.db'))
      .sort().reverse()
      .map(f => ({
        name: f,
        size: fs.statSync(path.join(BACKUP_DIR, f)).size,
        path: path.join(BACKUP_DIR, f),
      }));
    res.json({ backups: files, backup_dir: BACKUP_DIR });
  } catch {
    res.json({ backups: [], backup_dir: BACKUP_DIR });
  }
});

module.exports = router;
