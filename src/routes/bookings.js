const express = require('express');
const { db, getSetting } = require('../db');
const { authenticate, canModify } = require('../middleware/auth');
const { audit } = require('../middleware/audit');
const { bookingSchema } = require('../utils/validators');
const { findConflicts } = require('../utils/conflict');
const { userCategories, canAccessHall } = require('../utils/access');

const router = express.Router();

router.get('/', authenticate, (req, res) => {
  const from = parseInt(req.query.from || '0', 10);
  const to = parseInt(req.query.to || String(Math.floor(Date.now() / 1000) + 90 * 86400), 10);
  const hallId = req.query.hall_id ? parseInt(req.query.hall_id, 10) : null;
  const cats = userCategories(req.user);

  if (hallId && !canAccessHall(req.user, hallId)) {
    return res.status(403).json({ error: 'دسترسی به این سالن مجاز نیست' });
  }

  const catPlaceholders = cats.map(() => '?').join(',');
  let sql = `SELECT b.id, b.hall_id, h.name AS hall_name, h.color AS hall_color, h.category AS hall_category,
                    b.customer_id, c.code AS customer_code,
                    b.customer_name, b.phone, b.organization, b.attendees, b.price, b.notes,
                    b.start_at, b.end_at, b.recurring_id, b.created_by, u.username AS created_by_username,
                    b.created_at
             FROM bookings b
             JOIN halls h ON h.id = b.hall_id
             LEFT JOIN customers c ON c.id = b.customer_id
             LEFT JOIN users u ON u.id = b.created_by
             WHERE b.start_at < ? AND b.end_at > ? AND h.category IN (${catPlaceholders})`;
  const params = [to, from, ...cats];
  if (hallId) { sql += ' AND b.hall_id = ?'; params.push(hallId); }
  sql += ' ORDER BY b.start_at ASC';

  const rows = cats.length ? db.prepare(sql).all(...params) : [];
  res.json({ bookings: rows });
});

router.get('/:id', authenticate, (req, res) => {
  const row = db.prepare(`
    SELECT b.*, h.name AS hall_name, h.color AS hall_color, h.category AS hall_category,
           c.code AS customer_code, u.username AS created_by_username
    FROM bookings b
    JOIN halls h ON h.id = b.hall_id
    LEFT JOIN customers c ON c.id = b.customer_id
    LEFT JOIN users u ON u.id = b.created_by
    WHERE b.id = ?`).get(req.params.id);
  if (!row) return res.status(404).json({ error: 'پیدا نشد' });
  if (!canAccessHall(req.user, row.hall_id)) return res.status(403).json({ error: 'دسترسی به این سالن مجاز نیست' });
  res.json({ booking: row });
});

router.post('/check-conflict', authenticate, (req, res) => {
  const parsed = bookingSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'ورودی نامعتبر', details: parsed.error.issues });
  if (!canAccessHall(req.user, parsed.data.hall_id)) return res.status(403).json({ error: 'دسترسی به این سالن مجاز نیست' });
  const conflicts = findConflicts(parsed.data);
  res.json({ conflicts, buffer_minutes: parseInt(getSetting('buffer_minutes', '10'), 10) });
});

// POST /bookings/batch — ایجاد N سانس متوالی با یه فرم
router.post('/batch', authenticate, canModify, (req, res) => {
  const { session_count, session_duration_minutes, ...bookingData } = req.body;

  const count   = Math.min(Math.max(parseInt(session_count, 10) || 1, 1), 20);
  const durMin  = Math.min(Math.max(parseInt(session_duration_minutes, 10) || parseInt(getSetting('default_session_minutes', '90'), 10), 15), 720);
  const durSec  = durMin * 60;

  // تزریق end_at موقت برای اعتبارسنجی schema
  const parsed = bookingSchema.safeParse({ ...bookingData, end_at: (bookingData.start_at || 0) + durSec });
  if (!parsed.success) return res.status(400).json({ error: 'ورودی نامعتبر', details: parsed.error.issues });

  const base = parsed.data;
  const hall = db.prepare('SELECT id FROM halls WHERE id = ? AND active = 1').get(base.hall_id);
  if (!hall) return res.status(400).json({ error: 'سالن نامعتبر' });
  if (!canAccessHall(req.user, base.hall_id)) return res.status(403).json({ error: 'دسترسی به این سالن مجاز نیست' });

  let customerId = base.customer_id || null;
  if (customerId) {
    const c = db.prepare('SELECT id FROM customers WHERE id = ? AND active = 1').get(customerId);
    if (!c) return res.status(400).json({ error: 'مشتری نامعتبر یا غیرفعاله' });
  }

  const insertStmt = db.prepare(`
    INSERT INTO bookings (hall_id, customer_id, customer_name, phone, organization, attendees, price, notes, start_at, end_at, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const ids = [];

  const tx = db.transaction(() => {
    for (let i = 0; i < count; i++) {
      const start = base.start_at + i * durSec;
      const end   = start + durSec;
      const conflicts = findConflicts({ ...base, start_at: start, end_at: end });
      if (conflicts.length) {
        const err = new Error(`سانس ${i + 1}: تداخل زمانی با «${conflicts[0].customer_name}»`);
        err.code = 'CONFLICT'; err.session = i + 1; err.conflicts = conflicts;
        throw err;
      }
      const info = insertStmt.run(
        base.hall_id, customerId, base.customer_name, base.phone || null,
        base.organization || null, base.attendees || null, base.price, base.notes || null,
        start, end, req.user.id
      );
      ids.push(info.lastInsertRowid);
    }
  });

  try {
    tx();
    audit({ user: req.user, action: 'create_batch_booking', entity: 'booking', ip: req.ip, details: { count: ids.length } });
    res.status(201).json({ ids, count: ids.length });
  } catch (e) {
    if (e.code === 'CONFLICT') return res.status(409).json({ error: e.message, session: e.session, conflicts: e.conflicts });
    throw e;
  }
});

router.post('/', authenticate, canModify, (req, res) => {
  const parsed = bookingSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'ورودی نامعتبر', details: parsed.error.issues });

  const data = parsed.data;
  const hall = db.prepare('SELECT id FROM halls WHERE id = ? AND active = 1').get(data.hall_id);
  if (!hall) return res.status(400).json({ error: 'سالن نامعتبر' });
  if (!canAccessHall(req.user, data.hall_id)) return res.status(403).json({ error: 'دسترسی به این سالن مجاز نیست' });

  const conflicts = findConflicts(data);
  if (conflicts.length) return res.status(409).json({ error: 'تداخل زمانی', conflicts });

  const minM = parseInt(getSetting('min_booking_minutes', '30'), 10);
  const maxH = parseInt(getSetting('max_booking_hours', '12'), 10);
  const durMin = (data.end_at - data.start_at) / 60;
  if (durMin < minM) return res.status(400).json({ error: `حداقل مدت رزرو ${minM} دقیقه‌ست` });
  if (durMin > maxH * 60) return res.status(400).json({ error: `حداکثر مدت رزرو ${maxH} ساعته` });

  // اگه customer_id داده شده، تأیید کن وجود داره
  let customerId = data.customer_id || null;
  if (customerId) {
    const c = db.prepare('SELECT id FROM customers WHERE id = ? AND active = 1').get(customerId);
    if (!c) return res.status(400).json({ error: 'مشتری نامعتبر یا غیرفعاله' });
  }

  const info = db.prepare(`
    INSERT INTO bookings (hall_id, customer_id, customer_name, phone, organization, attendees, price, notes,
                          start_at, end_at, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      data.hall_id, customerId, data.customer_name, data.phone || null, data.organization || null,
      data.attendees || null, data.price, data.notes || null,
      data.start_at, data.end_at, req.user.id
    );

  audit({ user: req.user, action: 'create_booking', entity: 'booking', entityId: info.lastInsertRowid, ip: req.ip });
  res.status(201).json({ id: info.lastInsertRowid });
});

router.put('/:id', authenticate, canModify, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'پیدا نشد' });
  if (!canAccessHall(req.user, existing.hall_id)) return res.status(403).json({ error: 'دسترسی به این سالن مجاز نیست' });

  const parsed = bookingSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'ورودی نامعتبر', details: parsed.error.issues });

  const data = parsed.data;
  if (!canAccessHall(req.user, data.hall_id)) return res.status(403).json({ error: 'دسترسی به سالن مقصد مجاز نیست' });
  const conflicts = findConflicts({ ...data, exclude_id: id });
  if (conflicts.length) return res.status(409).json({ error: 'تداخل زمانی', conflicts });

  // customer_id اگه فرستاده شده، تأیید
  let customerId = data.customer_id !== undefined ? data.customer_id : existing.customer_id;
  if (customerId) {
    const c = db.prepare('SELECT id FROM customers WHERE id = ?').get(customerId);
    if (!c) customerId = null;
  }

  db.prepare(`UPDATE bookings SET hall_id=?, customer_id=?, customer_name=?, phone=?, organization=?, attendees=?,
              price=?, notes=?, start_at=?, end_at=?, updated_at=strftime('%s','now') WHERE id=?`)
    .run(data.hall_id, customerId, data.customer_name, data.phone || null, data.organization || null,
         data.attendees || null, data.price, data.notes || null,
         data.start_at, data.end_at, id);

  audit({ user: req.user, action: 'update_booking', entity: 'booking', entityId: id, ip: req.ip });
  res.json({ ok: true });
});

router.delete('/:id', authenticate, canModify, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'پیدا نشد' });
  if (!canAccessHall(req.user, existing.hall_id)) return res.status(403).json({ error: 'دسترسی به این سالن مجاز نیست' });
  db.prepare('DELETE FROM bookings WHERE id = ?').run(id);
  audit({ user: req.user, action: 'delete_booking', entity: 'booking', entityId: id, ip: req.ip, details: { customer: existing.customer_name } });
  res.json({ ok: true });
});

module.exports = router;
