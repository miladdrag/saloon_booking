const { db, getSetting } = require('../db');
const { tehranMidnightFor, tehranDayOfWeek } = require('./timezone');

function getBufferSeconds() {
  return parseInt(getSetting('buffer_minutes', '10'), 10) * 60;
}

function findConflicts({ hall_id, start_at, end_at, exclude_id = null, exclude_recurring_id = null }) {
  const buf = getBufferSeconds();
  const s = start_at - buf;
  const e = end_at + buf;
  const params = [hall_id, e, s];
  let sql = `SELECT id, customer_name, organization, start_at, end_at
             FROM bookings
             WHERE hall_id = ? AND start_at < ? AND end_at > ?`;
  if (exclude_id) { sql += ' AND id != ?'; params.push(exclude_id); }
  if (exclude_recurring_id) { sql += ' AND (recurring_id IS NULL OR recurring_id != ?)'; params.push(exclude_recurring_id); }
  return db.prepare(sql).all(...params);
}

// رزرو دائمی رو در بازه‌ی [from, to] expand می‌کنه به instanceهای منفرد.
// همه محاسبات با timezone تهران انجام میشه (شنبه=0..جمعه=6، نیمه‌شب تهران).
function expandRecurringInRange({ recurring, from, to }) {
  const out = [];
  const dayMs = 86400;
  const rangeStart = Math.max(from, recurring.valid_from);
  const rangeEnd = Math.min(to, recurring.valid_to);

  const count = recurring.session_count || 1;
  const durSec = recurring.session_duration_minutes
    ? recurring.session_duration_minutes * 60
    : (recurring.end_minute - recurring.start_minute) * 60;

  // نیمه‌شب تهران روزی که rangeStart توش هست
  let t = tehranMidnightFor(rangeStart);

  while (t <= rangeEnd) {
    if (tehranDayOfWeek(t) === recurring.day_of_week) {
      for (let i = 0; i < count; i++) {
        const sa = t + recurring.start_minute * 60 + i * durSec;
        const ea = sa + durSec;
        if (ea >= from && sa <= to) {
          out.push({ start_at: sa, end_at: ea, recurring_id: recurring.id });
        }
      }
    }
    t += dayMs;
  }
  return out;
}

module.exports = { findConflicts, getBufferSeconds, expandRecurringInRange };
