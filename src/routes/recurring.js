const express = require('express');
const { db, getSetting } = require('../db');
const { authenticate, canModify } = require('../middleware/auth');
const { audit } = require('../middleware/audit');
const { recurringSchema } = require('../utils/validators');
const { findConflicts, expandRecurringInRange } = require('../utils/conflict');
const { userCategories, canAccessHall } = require('../utils/access');

const router = express.Router();

router.get('/', authenticate, (req, res) => {
  const cats = userCategories(req.user);
  if (!cats.length) return res.json({ recurring: [] });
  const placeholders = cats.map(() => '?').join(',');
  const rows = db.prepare(`
    SELECT r.*, h.name AS hall_name, h.color AS hall_color, h.category AS hall_category,
           c.code AS customer_code, u.username AS created_by_username
    FROM recurring_bookings r
    JOIN halls h ON h.id = r.hall_id
    LEFT JOIN customers c ON c.id = r.customer_id
    LEFT JOIN users u ON u.id = r.created_by
    WHERE r.active = 1 AND h.category IN (${placeholders})
    ORDER BY r.created_at DESC`).all(...cats);
  res.json({ recurring: rows });
});

router.post('/', authenticate, canModify, (req, res) => {
  const parsed = recurringSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'ورودی نامعتبر', details: parsed.error.issues });

  const data = parsed.data;

  // محاسبه end_minute اگه session_duration_minutes داده شده
  const sessionCount = data.session_count || 1;
  const sessionDurMin = data.session_duration_minutes || null;
  if (sessionDurMin) {
    data.end_minute = data.start_minute + sessionCount * sessionDurMin;
  } else if (!data.end_minute) {
    return res.status(400).json({ error: 'ساعت پایان یا مدت جلسه لازمه' });
  }

  const hall = db.prepare('SELECT id FROM halls WHERE id = ? AND active = 1').get(data.hall_id);
  if (!hall) return res.status(400).json({ error: 'سالن نامعتبر' });
  if (!canAccessHall(req.user, data.hall_id)) return res.status(403).json({ error: 'دسترسی به این سالن مجاز نیست' });

  const tempRec = { id: 0, ...data, session_count: sessionCount, session_duration_minutes: sessionDurMin };
  const instances = expandRecurringInRange({ recurring: tempRec, from: data.valid_from, to: data.valid_to });

  const allConflicts = [];
  for (const inst of instances) {
    const c = findConflicts({ hall_id: data.hall_id, start_at: inst.start_at, end_at: inst.end_at });
    if (c.length) allConflicts.push({ instance: inst, conflicts: c });
  }
  if (allConflicts.length) {
    return res.status(409).json({
      error: `تداخل با ${allConflicts.length} رزرو موجود`,
      conflicts: allConflicts.slice(0, 5),
    });
  }

  // اگه customer_id داده شده، تأیید
  let customerId = data.customer_id || null;
  if (customerId) {
    const c = db.prepare('SELECT id FROM customers WHERE id = ? AND active = 1').get(customerId);
    if (!c) return res.status(400).json({ error: 'مشتری نامعتبر یا غیرفعاله' });
  }

  const insertRec = db.prepare(`
    INSERT INTO recurring_bookings (hall_id, customer_id, customer_name, phone, organization, attendees, price, notes,
                                    day_of_week, start_minute, end_minute, session_count, session_duration_minutes,
                                    valid_from, valid_to, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  const insertBooking = db.prepare(`
    INSERT INTO bookings (hall_id, customer_id, customer_name, phone, organization, attendees, price, notes,
                          start_at, end_at, recurring_id, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  const tx = db.transaction(() => {
    const info = insertRec.run(
      data.hall_id, customerId, data.customer_name, data.phone || null, data.organization || null,
      data.attendees || null, data.price, data.notes || null,
      data.day_of_week, data.start_minute, data.end_minute, sessionCount, sessionDurMin,
      data.valid_from, data.valid_to, req.user.id,
    );
    const rid = info.lastInsertRowid;
    let count = 0;
    for (const inst of instances) {
      insertBooking.run(data.hall_id, customerId, data.customer_name, data.phone || null, data.organization || null,
        data.attendees || null, data.price, data.notes || null,
        inst.start_at, inst.end_at, rid, req.user.id);
      count++;
    }
    return { rid, count };
  });

  const { rid, count } = tx();
  audit({ user: req.user, action: 'create_recurring', entity: 'recurring', entityId: rid, ip: req.ip,
          details: { instances: count, session_count: sessionCount } });
  res.status(201).json({ id: rid, instances_created: count });
});

router.put('/:id', authenticate, canModify, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'شناسه نامعتبر' });

  const rec = db.prepare('SELECT * FROM recurring_bookings WHERE id = ? AND active = 1').get(id);
  if (!rec) return res.status(404).json({ error: 'رزرو دائمی پیدا نشد' });
  if (!canAccessHall(req.user, rec.hall_id)) return res.status(403).json({ error: 'دسترسی ندارید' });

  const parsed = recurringSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'ورودی نامعتبر', details: parsed.error.issues });

  const data = parsed.data;
  const sessionCount = data.session_count || 1;
  const sessionDurMin = data.session_duration_minutes || null;
  if (sessionDurMin) {
    data.end_minute = data.start_minute + sessionCount * sessionDurMin;
  } else if (!data.end_minute) {
    return res.status(400).json({ error: 'ساعت پایان یا مدت جلسه لازمه' });
  }

  const hall = db.prepare('SELECT id FROM halls WHERE id = ? AND active = 1').get(data.hall_id);
  if (!hall) return res.status(400).json({ error: 'سالن نامعتبر' });
  if (!canAccessHall(req.user, data.hall_id)) return res.status(403).json({ error: 'دسترسی به این سالن مجاز نیست' });

  const now = Math.floor(Date.now() / 1000);
  const futureFrom = Math.max(data.valid_from, now);
  const tempRec = { id, ...data, session_count: sessionCount, session_duration_minutes: sessionDurMin };
  const instances = expandRecurringInRange({ recurring: tempRec, from: futureFrom, to: data.valid_to });

  // بررسی تداخل — رزروهای دائمی خودی رو استثنا کن
  const allConflicts = [];
  for (const inst of instances) {
    const c = findConflicts({ hall_id: data.hall_id, start_at: inst.start_at, end_at: inst.end_at, exclude_recurring_id: id });
    if (c.length) allConflicts.push({ instance: inst, conflicts: c });
  }
  if (allConflicts.length) {
    return res.status(409).json({
      error: `تداخل با ${allConflicts.length} رزرو موجود`,
      conflicts: allConflicts.slice(0, 5),
    });
  }

  let customerId = data.customer_id || null;
  if (customerId) {
    const c = db.prepare('SELECT id FROM customers WHERE id = ? AND active = 1').get(customerId);
    if (!c) return res.status(400).json({ error: 'مشتری نامعتبر یا غیرفعاله' });
  }

  const insertBooking = db.prepare(`
    INSERT INTO bookings (hall_id, customer_id, customer_name, phone, organization, attendees, price, notes,
                          start_at, end_at, recurring_id, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE recurring_bookings
      SET hall_id=?, customer_id=?, customer_name=?, phone=?, organization=?, attendees=?, price=?, notes=?,
          day_of_week=?, start_minute=?, end_minute=?, session_count=?, session_duration_minutes=?,
          valid_from=?, valid_to=?
      WHERE id=?`).run(
      data.hall_id, customerId, data.customer_name, data.phone || null, data.organization || null,
      data.attendees || null, data.price, data.notes || null,
      data.day_of_week, data.start_minute, data.end_minute, sessionCount, sessionDurMin,
      data.valid_from, data.valid_to, id
    );
    db.prepare('DELETE FROM bookings WHERE recurring_id = ? AND start_at >= ?').run(id, now);
    let count = 0;
    for (const inst of instances) {
      insertBooking.run(data.hall_id, customerId, data.customer_name, data.phone || null, data.organization || null,
        data.attendees || null, data.price, data.notes || null,
        inst.start_at, inst.end_at, id, req.user.id);
      count++;
    }
    return count;
  });

  const count = tx();
  audit({ user: req.user, action: 'update_recurring', entity: 'recurring', entityId: id, ip: req.ip,
          details: { instances_updated: count } });
  res.json({ ok: true, instances_updated: count });
});

router.delete('/:id', authenticate, canModify, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const future = req.query.future_only === '1';
  const rec = db.prepare('SELECT * FROM recurring_bookings WHERE id = ?').get(id);
  if (!rec) return res.status(404).json({ error: 'پیدا نشد' });
  if (!canAccessHall(req.user, rec.hall_id)) return res.status(403).json({ error: 'دسترسی به این سالن مجاز نیست' });

  const tx = db.transaction(() => {
    if (future) {
      const now = Math.floor(Date.now() / 1000);
      const info = db.prepare('DELETE FROM bookings WHERE recurring_id = ? AND start_at > ?').run(id, now);
      db.prepare('UPDATE recurring_bookings SET active = 0, valid_to = ? WHERE id = ?').run(now, id);
      return info.changes;
    } else {
      const info = db.prepare('DELETE FROM bookings WHERE recurring_id = ?').run(id);
      db.prepare('DELETE FROM recurring_bookings WHERE id = ?').run(id);
      return info.changes;
    }
  });

  const removed = tx();
  audit({ user: req.user, action: 'delete_recurring', entity: 'recurring', entityId: id, ip: req.ip,
          details: { future_only: future, removed_instances: removed } });
  res.json({ ok: true, removed_instances: removed });
});

module.exports = router;
