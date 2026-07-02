const express = require('express');
const bcrypt = require('bcrypt');
const { db } = require('../db');
const { authenticate, adminOnly } = require('../middleware/auth');
const { audit } = require('../middleware/audit');
const { createUserSchema, updateUserSchema } = require('../utils/validators');
const { normalizeAllowedCategories } = require('../utils/access');

const router = express.Router();

router.use(authenticate, adminOnly);

router.get('/', (req, res) => {
  const rows = db.prepare(`SELECT id, username, full_name, role, active, allowed_categories,
                                  created_at, last_login, failed_attempts, locked_until
                           FROM users ORDER BY created_at DESC`).all();
  res.json({ users: rows });
});

router.post('/', (req, res) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'ورودی نامعتبر', details: parsed.error.issues });

  const { username, full_name, password, role } = parsed.data;
  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (existing) return res.status(409).json({ error: 'نام کاربری تکراری' });

  // allowed_categories — ادمین همیشه 'all'، بقیه قابل تنظیم
  let allowed = 'all';
  if (role !== 'admin') {
    allowed = normalizeAllowedCategories(req.body.allowed_categories);
    if (allowed === null) return res.status(400).json({ error: 'دسترسی دسته‌ها نامعتبر' });
  }

  const hash = bcrypt.hashSync(password, 12);
  const info = db.prepare(`INSERT INTO users (username, full_name, password_hash, role, active, allowed_categories)
                           VALUES (?, ?, ?, ?, 1, ?)`).run(username, full_name || null, hash, role, allowed);
  audit({ user: req.user, action: 'create_user', entity: 'user', entityId: info.lastInsertRowid, ip: req.ip,
          details: { username, role, allowed_categories: allowed } });
  res.status(201).json({ id: info.lastInsertRowid });
});

router.put('/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (id === req.user.id && req.body.active === false) {
    return res.status(400).json({ error: 'نمی‌تونی حساب خودت رو غیرفعال کنی' });
  }
  if (id === req.user.id && req.body.role && req.body.role !== 'admin') {
    return res.status(400).json({ error: 'نمی‌تونی نقش خودت رو از ادمین تغییر بدی' });
  }
  const existing = db.prepare('SELECT id FROM users WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'پیدا نشد' });

  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'ورودی نامعتبر', details: parsed.error.issues });

  const sets = [];
  const params = [];
  const d = parsed.data;
  if (d.full_name !== undefined) { sets.push('full_name = ?'); params.push(d.full_name); }
  if (d.role !== undefined) { sets.push('role = ?'); params.push(d.role); }
  if (d.active !== undefined) { sets.push('active = ?'); params.push(d.active ? 1 : 0); }
  if (d.password !== undefined) {
    sets.push('password_hash = ?');
    params.push(bcrypt.hashSync(d.password, 12));
    db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?').run(id);
  }

  // allowed_categories — اگه role قراره ادمین بشه، مجبور 'all' باشه
  if (req.body.allowed_categories !== undefined || d.role === 'admin') {
    let allowed;
    if (d.role === 'admin') {
      allowed = 'all';
    } else {
      allowed = normalizeAllowedCategories(req.body.allowed_categories);
      if (allowed === null) return res.status(400).json({ error: 'دسترسی دسته‌ها نامعتبر' });
    }
    sets.push('allowed_categories = ?');
    params.push(allowed);
  }

  if (!sets.length) return res.json({ ok: true });

  params.push(id);
  db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...params);
  audit({ user: req.user, action: 'update_user', entity: 'user', entityId: id, ip: req.ip,
          details: { fields: Object.keys(d) } });
  res.json({ ok: true });
});

router.post('/:id/unlock', (req, res) => {
  const id = parseInt(req.params.id, 10);
  db.prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?').run(id);
  audit({ user: req.user, action: 'unlock_user', entity: 'user', entityId: id, ip: req.ip });
  res.json({ ok: true });
});

router.delete('/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (id === req.user.id) return res.status(400).json({ error: 'نمی‌تونی حساب خودت رو حذف کنی' });
  const existing = db.prepare('SELECT username FROM users WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'پیدا نشد' });
  db.prepare('UPDATE users SET active = 0 WHERE id = ?').run(id);
  db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?').run(id);
  audit({ user: req.user, action: 'deactivate_user', entity: 'user', entityId: id, ip: req.ip,
          details: { username: existing.username } });
  res.json({ ok: true });
});

router.get('/audit-log', (req, res) => {
  const limit = Math.min(parseInt(req.query.limit || '100', 10), 500);
  const offset = parseInt(req.query.offset || '0', 10);
  const rows = db.prepare(`SELECT * FROM audit_log ORDER BY created_at DESC LIMIT ? OFFSET ?`).all(limit, offset);
  const total = db.prepare('SELECT COUNT(*) AS n FROM audit_log').get().n;
  res.json({ audit_log: rows, total });
});

module.exports = router;
