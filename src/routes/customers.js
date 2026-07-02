const express = require('express');
const { db, allocateCustomerCode } = require('../db');
const { authenticate, canModify, adminOnly } = require('../middleware/auth');
const { audit } = require('../middleware/audit');

const router = express.Router();

function validate(body, { partial = false } = {}) {
  const errors = [];
  const name = typeof body.name === 'string' ? body.name.trim() : null;
  const phone = typeof body.phone === 'string' ? body.phone.trim() : null;
  const organization = typeof body.organization === 'string' ? body.organization.trim() : null;
  const notes = typeof body.notes === 'string' ? body.notes.trim() : null;

  if (!partial || name !== null) {
    if (!name) errors.push('نام مشتری لازمه');
    else if (name.length > 128) errors.push('نام مشتری خیلی طولانیه');
  }
  if (phone && phone.length > 32) errors.push('شماره تماس خیلی طولانیه');
  if (organization && organization.length > 128) errors.push('نام سازمان خیلی طولانیه');
  if (notes && notes.length > 1000) errors.push('یادداشت خیلی طولانیه');
  return { errors, name, phone, organization, notes };
}

// GET /api/customers — لیست با pagination و search
router.get('/', authenticate, (req, res) => {
  const q = (req.query.q || '').trim();
  const limit = Math.min(parseInt(req.query.limit || '50', 10), 200);
  const offset = parseInt(req.query.offset || '0', 10);
  const includeInactive = req.query.includeInactive === '1';

  let where = includeInactive ? '1=1' : 'active = 1';
  const params = [];
  if (q) {
    where += ' AND (code LIKE ? OR name LIKE ? OR phone LIKE ? OR organization LIKE ?)';
    const like = '%' + q + '%';
    params.push(like, like, like, like);
  }

  const rows = db.prepare(`
    SELECT id, code, name, phone, organization, notes, active, created_at
    FROM customers WHERE ${where}
    ORDER BY active DESC, id DESC
    LIMIT ? OFFSET ?`).all(...params, limit, offset);
  const total = db.prepare(`SELECT COUNT(*) AS n FROM customers WHERE ${where}`).get(...params).n;

  res.json({ customers: rows, total });
});

// GET /api/customers/search?q=... — autocomplete (light response)
router.get('/search', authenticate, (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q) return res.json({ customers: [] });
  const like = '%' + q + '%';
  const rows = db.prepare(`
    SELECT id, code, name, phone, organization
    FROM customers
    WHERE active = 1 AND (code LIKE ? OR name LIKE ? OR phone LIKE ? OR organization LIKE ?)
    ORDER BY
      CASE WHEN code = ? THEN 0
           WHEN code LIKE ? THEN 1
           WHEN name LIKE ? THEN 2
           ELSE 3 END,
      name ASC
    LIMIT 15`).all(like, like, like, like, q, q + '%', q + '%');
  res.json({ customers: rows });
});

// GET /api/customers/:id — جزئیات + رزروهای اخیر
router.get('/:id', authenticate, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!customer) return res.status(404).json({ error: 'مشتری پیدا نشد' });

  const bookings = db.prepare(`
    SELECT b.id, b.start_at, b.end_at, b.price, b.recurring_id,
           h.name AS hall_name, h.color AS hall_color
    FROM bookings b
    JOIN halls h ON h.id = b.hall_id
    WHERE b.customer_id = ?
    ORDER BY b.start_at DESC LIMIT 50`).all(id);

  const recurring = db.prepare(`
    SELECT r.id, r.day_of_week, r.start_minute, r.end_minute, r.valid_from, r.valid_to, r.price,
           h.name AS hall_name, h.color AS hall_color
    FROM recurring_bookings r
    JOIN halls h ON h.id = r.hall_id
    WHERE r.customer_id = ? AND r.active = 1
    ORDER BY r.created_at DESC`).all(id);

  // آمار کلی
  const stats = db.prepare(`
    SELECT COUNT(*) AS total_bookings,
           COALESCE(SUM(price), 0) AS total_revenue
    FROM bookings WHERE customer_id = ?`).get(id);

  res.json({ customer, bookings, recurring, stats });
});

// POST /api/customers
router.post('/', authenticate, canModify, (req, res) => {
  const { errors, name, phone, organization, notes } = validate(req.body);
  if (errors.length) return res.status(400).json({ error: errors.join('، ') });

  // اگه شماره تلفن داده شده، چک کن قبلا مشتری با همین شماره نباشه
  if (phone) {
    const dup = db.prepare('SELECT id, code, name FROM customers WHERE phone = ? AND active = 1').get(phone);
    if (dup) {
      return res.status(409).json({
        error: `مشتری «${dup.name}» (کد ${dup.code}) از قبل با همین شماره ثبت شده`,
        existing_customer: dup
      });
    }
  }

  const code = allocateCustomerCode();
  const info = db.prepare(`
    INSERT INTO customers (code, name, phone, organization, notes, created_by)
    VALUES (?, ?, ?, ?, ?, ?)`).run(code, name, phone, organization, notes, req.user.id);

  audit({ user: req.user, action: 'customer.create', entity: 'customer', entityId: info.lastInsertRowid, ip: req.ip, details: { code, name } });
  res.status(201).json({
    id: info.lastInsertRowid, code, name, phone, organization, notes, active: 1
  });
});

// PATCH /api/customers/:id
router.patch('/:id', authenticate, canModify, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'مشتری پیدا نشد' });

  const { errors, name, phone, organization, notes } = validate(req.body, { partial: true });
  if (errors.length) return res.status(400).json({ error: errors.join('، ') });

  if (phone && phone !== existing.phone) {
    const dup = db.prepare('SELECT id FROM customers WHERE phone = ? AND id != ? AND active = 1').get(phone, id);
    if (dup) return res.status(409).json({ error: 'مشتری دیگه‌ای با همین شماره از قبل وجود داره' });
  }

  const newName = name !== null ? name : existing.name;
  const newPhone = phone !== null ? phone : existing.phone;
  const newOrg = organization !== null ? organization : existing.organization;
  const newNotes = notes !== null ? notes : existing.notes;
  const newActive = typeof req.body.active === 'boolean' ? (req.body.active ? 1 : 0) : existing.active;

  db.prepare(`UPDATE customers SET name=?, phone=?, organization=?, notes=?, active=? WHERE id=?`)
    .run(newName, newPhone, newOrg, newNotes, newActive, id);

  audit({ user: req.user, action: 'customer.update', entity: 'customer', entityId: id, ip: req.ip });
  res.json({ id, code: existing.code, name: newName, phone: newPhone, organization: newOrg, notes: newNotes, active: newActive });
});

// DELETE /api/customers/:id — soft delete (فقط ادمین)
router.delete('/:id', authenticate, adminOnly, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'مشتری پیدا نشد' });
  if (!existing.active) return res.status(409).json({ error: 'مشتری از قبل غیرفعاله' });

  db.prepare('UPDATE customers SET active = 0 WHERE id = ?').run(id);
  audit({ user: req.user, action: 'customer.disable', entity: 'customer', entityId: id, ip: req.ip, details: { code: existing.code, name: existing.name } });
  res.json({ ok: true });
});

module.exports = router;
