const jwt = require('jsonwebtoken');
const config = require('../config');
const { db } = require('../db');

function authenticate(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'احراز هویت لازمه' });

  try {
    const payload = jwt.verify(token, config.JWT_SECRET);
    const user = db.prepare('SELECT id, username, full_name, role, active, allowed_categories FROM users WHERE id = ?').get(payload.uid);
    if (!user || !user.active) return res.status(401).json({ error: 'کاربر غیرفعال یا حذف شده' });
    req.user = user;
    next();
  } catch (e) {
    return res.status(401).json({ error: 'توکن نامعتبر یا منقضی' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'احراز هویت لازمه' });
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'دسترسی مجاز نیست' });
    next();
  };
}

const canModify = requireRole('admin', 'manager');
const adminOnly = requireRole('admin');

module.exports = { authenticate, requireRole, canModify, adminOnly };
