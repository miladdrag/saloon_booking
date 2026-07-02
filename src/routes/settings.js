const express = require('express');
const { db, getSetting, setSetting } = require('../db');
const { authenticate, adminOnly } = require('../middleware/auth');
const { audit } = require('../middleware/audit');

const router = express.Router();

router.get('/', authenticate, (req, res) => {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  res.json({ settings: Object.fromEntries(rows.map(r => [r.key, r.value])) });
});

const ALLOWED = {
  buffer_minutes:          (v) => { const n = parseInt(v, 10); if (!Number.isInteger(n) || n < 0 || n > 240)   throw new Error('۰ تا ۲۴۰');   return String(n); },
  min_booking_minutes:     (v) => { const n = parseInt(v, 10); if (!Number.isInteger(n) || n < 5 || n > 1440)  throw new Error('۵ تا ۱۴۴۰');  return String(n); },
  max_booking_hours:       (v) => { const n = parseInt(v, 10); if (!Number.isInteger(n) || n < 1 || n > 24)    throw new Error('۱ تا ۲۴');    return String(n); },
  default_session_minutes: (v) => { const n = parseInt(v, 10); if (!Number.isInteger(n) || n < 15 || n > 720)  throw new Error('۱۵ تا ۷۲۰');  return String(n); },
};

router.put('/', authenticate, adminOnly, (req, res) => {
  const changes = {};
  try {
    for (const [k, v] of Object.entries(req.body || {})) {
      if (!ALLOWED[k]) continue;
      changes[k] = ALLOWED[k](v);
    }
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
  for (const [k, v] of Object.entries(changes)) setSetting(k, v);
  audit({ user: req.user, action: 'update_settings', ip: req.ip, details: changes });
  res.json({ ok: true, changes });
});

module.exports = router;
