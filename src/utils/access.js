// utility برای کنترل دسترسی کاربر به دسته‌های سالن
const { db } = require('../db');

const VALID_CATEGORIES = ['zeytoon', 'sabz'];
const CATEGORY_LABEL = { zeytoon: 'زیتون', sabz: 'سبز' };

// list of categories the user has access to
function userCategories(user) {
  if (!user) return [];
  if (user.role === 'admin') return VALID_CATEGORIES.slice();
  const a = user.allowed_categories || 'all';
  if (a === 'all' || a === '*') return VALID_CATEGORIES.slice();
  return a.split(',').map(s => s.trim()).filter(c => VALID_CATEGORIES.includes(c));
}

// آیا کاربر به این category دسترسی داره؟
function canAccessCategory(user, category) {
  return userCategories(user).includes(category);
}

// آیا کاربر به این سالن دسترسی داره؟ (lookup category از hall_id)
function canAccessHall(user, hallId) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const hall = db.prepare('SELECT category FROM halls WHERE id = ?').get(hallId);
  if (!hall) return false;
  return canAccessCategory(user, hall.category);
}

// validation برای فیلد allowed_categories ورودی
function normalizeAllowedCategories(v) {
  if (v == null || v === '' || v === 'all' || v === '*') return 'all';
  if (typeof v !== 'string') return null;
  const parts = v.split(',').map(s => s.trim()).filter(Boolean);
  if (!parts.length) return 'all';
  const invalid = parts.find(p => !VALID_CATEGORIES.includes(p));
  if (invalid) return null;
  // اگه همه دسته‌ها انتخاب شده، 'all' کن تا normalized باشه
  if (VALID_CATEGORIES.every(c => parts.includes(c))) return 'all';
  return parts.join(',');
}

module.exports = {
  VALID_CATEGORIES,
  CATEGORY_LABEL,
  userCategories,
  canAccessCategory,
  canAccessHall,
  normalizeAllowedCategories,
};
