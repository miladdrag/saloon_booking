const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const config = require('../config');
const { db } = require('../db');
const { authenticate } = require('../middleware/auth');
const { audit } = require('../middleware/audit');
const { loginSchema, changePasswordSchema } = require('../utils/validators');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'تلاش زیاد. ۱۵ دقیقه دیگه دوباره امتحان کن.' },
});

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function signAccess(user) {
  return jwt.sign({ uid: user.id, role: user.role }, config.JWT_SECRET, { expiresIn: config.ACCESS_TOKEN_TTL });
}

function signRefresh(user) {
  const jti = crypto.randomBytes(24).toString('hex');
  const token = jwt.sign({ uid: user.id, jti }, config.JWT_REFRESH_SECRET, { expiresIn: config.REFRESH_TOKEN_TTL });
  return { token, jti };
}

function storeRefresh(userId, token) {
  const decoded = jwt.decode(token);
  db.prepare(`INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)`)
    .run(userId, hashToken(token), decoded.exp);
}

// پاک کردن توکن‌های منقضی یا ابطال‌شده از DB
function pruneTokens() {
  const now = Math.floor(Date.now() / 1000);
  const { changes } = db.prepare('DELETE FROM refresh_tokens WHERE expires_at < ? OR revoked = 1')
    .run(now);
  if (changes > 0) console.log(`[auth] ${changes} توکن منقضی/ابطال‌شده پاک شد`);
}

// هر ۶ ساعت پاکسازی خودکار
setInterval(pruneTokens, 6 * 60 * 60 * 1000);
// یه بار هم موقع راه‌اندازی
setTimeout(pruneTokens, 10_000);

const LOCK_THRESHOLD = 5;
const LOCK_MINUTES = 15;

router.post('/login', loginLimiter, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'ورودی نامعتبر' });

  const { username, password } = parsed.data;
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  const now = Math.floor(Date.now() / 1000);

  if (!user) {
    bcrypt.compareSync(password, '$2b$12$abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUV');
    audit({ user: { username }, action: 'login_failed', ip: req.ip, details: { reason: 'no_user' } });
    return res.status(401).json({ error: 'نام کاربری یا پسورد اشتباه' });
  }

  if (!user.active) {
    audit({ user, action: 'login_blocked', ip: req.ip, details: { reason: 'inactive' } });
    return res.status(403).json({ error: 'حساب کاربری غیرفعاله. با مدیر تماس بگیر.' });
  }

  if (user.locked_until && user.locked_until > now) {
    const mins = Math.ceil((user.locked_until - now) / 60);
    return res.status(403).json({ error: `حساب قفل شده. ${mins} دقیقه دیگه امتحان کن.` });
  }

  const ok = bcrypt.compareSync(password, user.password_hash);
  if (!ok) {
    const attempts = user.failed_attempts + 1;
    const lockUntil = attempts >= LOCK_THRESHOLD ? now + LOCK_MINUTES * 60 : null;
    db.prepare('UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?')
      .run(attempts, lockUntil, user.id);
    audit({ user, action: 'login_failed', ip: req.ip, details: { attempts } });
    return res.status(401).json({ error: 'نام کاربری یا پسورد اشتباه' });
  }

  db.prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login = ? WHERE id = ?')
    .run(now, user.id);

  const accessToken = signAccess(user);
  const { token: refreshToken } = signRefresh(user);
  storeRefresh(user.id, refreshToken);

  res.cookie('refresh_token', refreshToken, {
    httpOnly: true,
    secure: config.NODE_ENV === 'production' && req.protocol === 'https',
    sameSite: 'strict',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/auth',
  });

  audit({ user, action: 'login_success', ip: req.ip });

  res.json({
    access_token: accessToken,
    user: { id: user.id, username: user.username, full_name: user.full_name, role: user.role },
  });
});

router.post('/refresh', (req, res) => {
  const token = req.cookies?.refresh_token;
  if (!token) return res.status(401).json({ error: 'بدون refresh token' });

  try {
    const payload = jwt.verify(token, config.JWT_REFRESH_SECRET);
    const record = db.prepare('SELECT * FROM refresh_tokens WHERE token_hash = ? AND revoked = 0')
      .get(hashToken(token));
    if (!record) return res.status(401).json({ error: 'توکن نامعتبر' });

    const user = db.prepare('SELECT id, username, full_name, role, active FROM users WHERE id = ?').get(payload.uid);
    if (!user || !user.active) return res.status(401).json({ error: 'کاربر غیرفعال' });

    db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE id = ?').run(record.id);
    const accessToken = signAccess(user);
    const { token: newRefresh } = signRefresh(user);
    storeRefresh(user.id, newRefresh);

    res.cookie('refresh_token', newRefresh, {
      httpOnly: true,
      secure: config.NODE_ENV === 'production' && req.protocol === 'https',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/api/auth',
    });

    res.json({ access_token: accessToken, user });
  } catch (e) {
    return res.status(401).json({ error: 'refresh token نامعتبر' });
  }
});

router.post('/logout', (req, res) => {
  const token = req.cookies?.refresh_token;
  if (token) {
    db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE token_hash = ?').run(hashToken(token));
  }
  res.clearCookie('refresh_token', { path: '/api/auth' });
  res.json({ ok: true });
});

router.get('/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});

router.post('/change-password', authenticate, (req, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'پسورد جدید باید حداقل ۱۰ کاراکتر، شامل حرف بزرگ و کوچک، عدد و کاراکتر خاص باشه' });

  const { current_password, new_password } = parsed.data;
  const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!bcrypt.compareSync(current_password, user.password_hash)) {
    audit({ user: req.user, action: 'change_password_failed', ip: req.ip });
    return res.status(401).json({ error: 'پسورد فعلی اشتباهه' });
  }

  const hash = bcrypt.hashSync(new_password, 12);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, req.user.id);
  db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?').run(req.user.id);
  audit({ user: req.user, action: 'change_password_success', ip: req.ip });
  res.json({ ok: true });
});

module.exports = router;
