const express = require('express');
const { db } = require('../db');
const { authenticate, adminOnly } = require('../middleware/auth');
const { audit } = require('../middleware/audit');
const { VALID_CATEGORIES, userCategories } = require('../utils/access');

const router = express.Router();

const HEX = /^#[0-9a-fA-F]{6}$/;
function validateInput(body, { partial = false } = {}) {
  const errors = [];
  const name = typeof body.name === 'string' ? body.name.trim() : null;
  const color = typeof body.color === 'string' ? body.color.trim() : null;
  const category = typeof body.category === 'string' ? body.category.trim() : null;

  let work_start_minute = null;
  let work_end_minute = null;
  if (body.work_start_minute !== undefined) {
    work_start_minute = parseInt(body.work_start_minute, 10);
    if (!Number.isFinite(work_start_minute) || work_start_minute < 0 || work_start_minute > 1380)
      errors.push('ساعت شروع کاری نامعتبره (۰ تا ۱۳۸۰)');
  }
  if (body.work_end_minute !== undefined) {
    work_end_minute = parseInt(body.work_end_minute, 10);
    if (!Number.isFinite(work_end_minute) || work_end_minute < 60 || work_end_minute > 1440)
      errors.push('ساعت پایان کاری نامعتبره (۶۰ تا ۱۴۴۰)');
  }
  if (work_start_minute !== null && work_end_minute !== null && work_end_minute <= work_start_minute)
    errors.push('ساعت پایان باید بعد از ساعت شروع باشه');

  if (!partial || name !== null) {
    if (!name) errors.push('نام سالن لازمه');
    else if (name.length > 100) errors.push('نام سالن خیلی طولانیه (حداکثر ۱۰۰ کاراکتر)');
  }
  if (!partial || color !== null) {
    if (!color) errors.push('رنگ سالن لازمه');
    else if (!HEX.test(color)) errors.push('رنگ باید به فرمت #RRGGBB باشه (مثال: #6b8e23)');
  }
  if (!partial || category !== null) {
    if (!category) errors.push('دسته سالن لازمه (زیتون یا سبز)');
    else if (!VALID_CATEGORIES.includes(category)) errors.push('دسته سالن باید "zeytoon" یا "sabz" باشه');
  }
  return { errors, name, color, category, work_start_minute, work_end_minute };
}

// GET /api/halls — سالن‌های قابل دسترسی برای کاربر
router.get('/', authenticate, (req, res) => {
  const cats = userCategories(req.user);
  const includeInactive = req.user.role === 'admin' && req.query.includeInactive === '1';
  const placeholders = cats.map(() => '?').join(',');
  const sql = includeInactive
    ? `SELECT id, name, color, active, category, work_start_minute, work_end_minute FROM halls WHERE category IN (${placeholders}) ORDER BY active DESC, id`
    : `SELECT id, name, color, active, category, work_start_minute, work_end_minute FROM halls WHERE active = 1 AND category IN (${placeholders}) ORDER BY id`;
  const halls = cats.length ? db.prepare(sql).all(...cats) : [];
  res.json({ halls });
});

// POST /api/halls — اضافه سالن جدید (فقط ادمین)
router.post('/', authenticate, adminOnly, (req, res) => {
  const { errors, name, color, category, work_start_minute, work_end_minute } = validateInput(req.body);
  if (errors.length) return res.status(400).json({ error: errors.join('، ') });

  const wsm = work_start_minute !== null ? work_start_minute : 480;
  const wem = work_end_minute !== null ? work_end_minute : 1380;

  const existing = db.prepare('SELECT id, active FROM halls WHERE name = ?').get(name);
  if (existing) {
    if (existing.active) return res.status(409).json({ error: 'سالنی با این نام از قبل وجود داره' });
    db.prepare('UPDATE halls SET active = 1, color = ?, category = ?, work_start_minute = ?, work_end_minute = ? WHERE id = ?').run(color, category, wsm, wem, existing.id);
    audit({ user: req.user, action: 'hall.reactivate', entity: 'hall', entityId: existing.id, ip: req.ip, details: { name, color, category, wsm, wem } });
    return res.json({ id: existing.id, name, color, category, work_start_minute: wsm, work_end_minute: wem, active: 1 });
  }

  const result = db.prepare('INSERT INTO halls (name, color, category, work_start_minute, work_end_minute, active) VALUES (?, ?, ?, ?, ?, 1)').run(name, color, category, wsm, wem);
  audit({ user: req.user, action: 'hall.create', entity: 'hall', entityId: result.lastInsertRowid, ip: req.ip, details: { name, color, category, wsm, wem } });
  res.status(201).json({ id: result.lastInsertRowid, name, color, category, work_start_minute: wsm, work_end_minute: wem, active: 1 });
});

// PATCH /api/halls/:id — ویرایش (فقط ادمین)
router.patch('/:id', authenticate, adminOnly, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'شناسه نامعتبر' });

  const hall = db.prepare('SELECT * FROM halls WHERE id = ?').get(id);
  if (!hall) return res.status(404).json({ error: 'سالن پیدا نشد' });

  const { errors, name, color, category, work_start_minute, work_end_minute } = validateInput(req.body, { partial: true });
  if (errors.length) return res.status(400).json({ error: errors.join('، ') });

  if (name !== null && name !== hall.name) {
    const dup = db.prepare('SELECT id FROM halls WHERE name = ? AND id != ?').get(name, id);
    if (dup) return res.status(409).json({ error: 'سالن دیگه‌ای با این نام وجود داره' });
  }

  const newName = name !== null ? name : hall.name;
  const newColor = color !== null ? color : hall.color;
  const newCategory = category !== null ? category : hall.category;
  const newActive = typeof req.body.active === 'boolean' ? (req.body.active ? 1 : 0) : hall.active;
  const newWsm = work_start_minute !== null ? work_start_minute : (hall.work_start_minute ?? 480);
  const newWem = work_end_minute !== null ? work_end_minute : (hall.work_end_minute ?? 1380);

  db.prepare('UPDATE halls SET name = ?, color = ?, category = ?, active = ?, work_start_minute = ?, work_end_minute = ? WHERE id = ?')
    .run(newName, newColor, newCategory, newActive, newWsm, newWem, id);

  audit({
    user: req.user,
    action: newActive !== hall.active
      ? (newActive ? 'hall.reactivate' : 'hall.disable')
      : 'hall.update',
    entity: 'hall', entityId: id, ip: req.ip,
    details: { from: { name: hall.name, color: hall.color, category: hall.category, active: hall.active },
               to:   { name: newName,   color: newColor,   category: newCategory,   active: newActive } }
  });
  res.json({ id, name: newName, color: newColor, category: newCategory, active: newActive, work_start_minute: newWsm, work_end_minute: newWem });
});

// DELETE /api/halls/:id — soft delete
router.delete('/:id', authenticate, adminOnly, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'شناسه نامعتبر' });

  const hall = db.prepare('SELECT * FROM halls WHERE id = ?').get(id);
  if (!hall) return res.status(404).json({ error: 'سالن پیدا نشد' });
  if (!hall.active) return res.status(409).json({ error: 'این سالن از قبل غیرفعاله' });

  const now = Math.floor(Date.now() / 1000);
  const futureCount = db.prepare('SELECT COUNT(*) AS c FROM bookings WHERE hall_id = ? AND start_at > ?').get(id, now).c;
  const recurringCount = db.prepare('SELECT COUNT(*) AS c FROM recurring_bookings WHERE hall_id = ? AND active = 1').get(id).c;

  if (futureCount > 0 || recurringCount > 0) {
    return res.status(409).json({
      error: `این سالن ${futureCount} رزرو آینده و ${recurringCount} رزرو دائمی فعال داره. اول اون‌ها رو حذف کن.`
    });
  }

  db.prepare('UPDATE halls SET active = 0 WHERE id = ?').run(id);
  audit({ user: req.user, action: 'hall.disable', entity: 'hall', entityId: id, ip: req.ip, details: { name: hall.name } });
  res.json({ ok: true });
});

module.exports = router;
