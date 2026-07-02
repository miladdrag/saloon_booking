const express = require('express');
const { db } = require('../db');
const { authenticate } = require('../middleware/auth');
const { userCategories } = require('../utils/access');
const { g2j, jMonthLength, jalaliMidnightEpoch, jalaliDayOfWeek, MONTH_NAMES } = require('../utils/jalali');

const router = express.Router();

// SQLite modifier برای shift کردن epoch UTC به wall-clock تهران
// (تهران = UTC + 03:30، بدون DST از 2022)
const TEHRAN_SHIFT = "'+3 hours','+30 minutes'";

// helper: لیست hall_id هایی که کاربر دسترسی داره
function accessibleHallIds(user) {
  const cats = userCategories(user);
  if (!cats.length) return [];
  const placeholders = cats.map(() => '?').join(',');
  return db.prepare(`SELECT id FROM halls WHERE category IN (${placeholders})`).all(...cats).map(r => r.id);
}
function hallFilter(user) {
  const ids = accessibleHallIds(user);
  return { ids, placeholders: ids.map(() => '?').join(',') };
}

router.get('/summary', authenticate, (req, res) => {
  const now = Math.floor(Date.now() / 1000);
  const TEHRAN_OFFSET = 3 * 3600 + 30 * 60;

  // ماه جاری شمسی
  const tehranDate = new Date((now + TEHRAN_OFFSET) * 1000);
  const [jy, jm] = g2j(tehranDate.getUTCFullYear(), tehranDate.getUTCMonth() + 1, tehranDate.getUTCDate());
  const nextJy = jm === 12 ? jy + 1 : jy;
  const nextJm = jm === 12 ? 1 : jm + 1;
  const monthStart = jalaliMidnightEpoch(jy, jm, 1);
  const monthEnd   = jalaliMidnightEpoch(nextJy, nextJm, 1) - 1;
  const monthLabel = MONTH_NAMES[jm - 1] + ' ' + jy;

  const { ids, placeholders } = hallFilter(req.user);
  if (!ids.length) return res.json({ month_label: monthLabel, total_bookings: 0, total_revenue: 0, upcoming_bookings: 0, by_hall: [] });

  // کل رزروهای ماه جاری (گذشته + آینده)
  const total = db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(price), 0) AS revenue
                            FROM bookings WHERE start_at >= ? AND start_at <= ? AND hall_id IN (${placeholders})`)
                  .get(monthStart, monthEnd, ...ids);

  // رزروهای آینده (بعد از الان)
  const upcoming = db.prepare(`SELECT COUNT(*) AS n FROM bookings WHERE start_at > ? AND hall_id IN (${placeholders})`)
                     .get(now, ...ids);

  // آمار هر سالن برای ماه جاری
  const byHall = db.prepare(`SELECT h.id, h.name, h.color, h.category, COUNT(b.id) AS bookings,
                                    COALESCE(SUM(b.price), 0) AS revenue,
                                    COALESCE(SUM((b.end_at - b.start_at) / 3600.0), 0) AS hours
                             FROM halls h LEFT JOIN bookings b ON b.hall_id = h.id
                               AND b.start_at >= ? AND b.start_at <= ?
                             WHERE h.active = 1 AND h.id IN (${placeholders})
                             GROUP BY h.id ORDER BY h.id`).all(monthStart, monthEnd, ...ids);

  res.json({
    month_label: monthLabel,
    total_bookings: total.n,
    total_revenue: total.revenue,
    upcoming_bookings: upcoming.n,
    by_hall: byHall,
  });
});

router.get('/by-day-of-week', authenticate, (req, res) => {
  const days = parseInt(req.query.days || '180', 10);
  const now = Math.floor(Date.now() / 1000);
  // بازه: 180 روز گذشته + 180 روز آینده تا الگوی کامل دیده بشه
  const from = now - days * 86400;
  const to   = now + days * 86400;
  const { ids, placeholders } = hallFilter(req.user);
  const map = new Array(7).fill(null).map((_, i) => ({ dow: i, bookings: 0, revenue: 0, hours: 0 }));
  if (!ids.length) return res.json({ by_day_of_week: map });

  const rows = db.prepare(`
    SELECT
      CAST(strftime('%w', start_at, 'unixepoch', ${TEHRAN_SHIFT}) AS INTEGER) AS dow_en,
      COUNT(*) AS bookings,
      COALESCE(SUM(price), 0) AS revenue,
      COALESCE(SUM((end_at - start_at) / 3600.0), 0) AS hours
    FROM bookings WHERE start_at >= ? AND start_at <= ? AND hall_id IN (${placeholders})
    GROUP BY dow_en`).all(from, to, ...ids);

  rows.forEach(r => {
    const persianDow = (r.dow_en + 1) % 7;
    map[persianDow] = { dow: persianDow, bookings: r.bookings, revenue: r.revenue, hours: r.hours };
  });
  res.json({ by_day_of_week: map });
});

router.get('/by-hour', authenticate, (req, res) => {
  const days = parseInt(req.query.days || '90', 10);
  const now = Math.floor(Date.now() / 1000);
  const from = now - days * 86400;
  const to   = now + days * 86400;
  const { ids, placeholders } = hallFilter(req.user);
  const map = new Array(24).fill(null).map((_, i) => ({ hour: i, bookings: 0 }));
  if (!ids.length) return res.json({ by_hour: map });

  const rows = db.prepare(`
    SELECT
      CAST(strftime('%H', start_at, 'unixepoch', ${TEHRAN_SHIFT}) AS INTEGER) AS hour,
      COUNT(*) AS bookings
    FROM bookings WHERE start_at >= ? AND start_at <= ? AND hall_id IN (${placeholders})
    GROUP BY hour ORDER BY hour`).all(from, to, ...ids);

  rows.forEach(r => { map[r.hour] = r; });
  res.json({ by_hour: map });
});

router.get('/monthly', authenticate, (req, res) => {
  const months = parseInt(req.query.months || '6', 10);
  const from = Math.floor(Date.now() / 1000) - months * 31 * 86400;
  const { ids, placeholders } = hallFilter(req.user);
  if (!ids.length) return res.json({ monthly: [] });

  const rows = db.prepare(`
    SELECT start_at, end_at, COALESCE(price, 0) AS price
    FROM bookings WHERE start_at >= ? AND hall_id IN (${placeholders})`
  ).all(from, ...ids);

  // Group by Jalali year-month (Tehran = UTC+3:30)
  const TEHRAN_OFFSET_SEC = 3 * 3600 + 30 * 60;
  const byJYM = {};
  for (const row of rows) {
    const d = new Date((row.start_at + TEHRAN_OFFSET_SEC) * 1000);
    const [jy, jm] = g2j(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    const key = `${jy}/${String(jm).padStart(2, '0')}`;
    if (!byJYM[key]) byJYM[key] = { ym: key, label: MONTH_NAMES[jm - 1] + ' ' + jy, bookings: 0, revenue: 0, hours: 0 };
    byJYM[key].bookings++;
    byJYM[key].revenue += row.price;
    byJYM[key].hours += (row.end_at - row.start_at) / 3600;
  }
  const monthly = Object.values(byJYM).sort((a, b) => a.ym.localeCompare(b.ym));
  res.json({ monthly });
});

router.get('/top-customers', authenticate, (req, res) => {
  const days = parseInt(req.query.days || '180', 10);
  const limit = Math.min(parseInt(req.query.limit || '10', 10), 100);
  const now = Math.floor(Date.now() / 1000);
  const from = now - days * 86400;
  const to   = now + days * 86400;
  const { ids, placeholders } = hallFilter(req.user);
  if (!ids.length) return res.json({ top_customers: [] });

  const rows = db.prepare(`
    SELECT customer_name, organization,
           COUNT(*) AS bookings,
           COALESCE(SUM(price), 0) AS revenue
    FROM bookings WHERE start_at >= ? AND start_at <= ? AND hall_id IN (${placeholders})
    GROUP BY customer_name, COALESCE(organization, '')
    ORDER BY bookings DESC, revenue DESC
    LIMIT ?`).all(from, to, ...ids, limit);
  res.json({ top_customers: rows });
});

router.get('/occupancy', authenticate, (req, res) => {
  const now = Math.floor(Date.now() / 1000);
  const TEHRAN_OFFSET = 3 * 3600 + 30 * 60;

  // ماه جاری شمسی
  const tehranDate = new Date((now + TEHRAN_OFFSET) * 1000);
  const [jy, jm] = g2j(tehranDate.getUTCFullYear(), tehranDate.getUTCMonth() + 1, tehranDate.getUTCDate());
  const nextJy = jm === 12 ? jy + 1 : jy;
  const nextJm = jm === 12 ? 1 : jm + 1;
  const monthStart = jalaliMidnightEpoch(jy, jm, 1);
  const monthEnd   = jalaliMidnightEpoch(nextJy, nextJm, 1) - 1;
  const days = jMonthLength(jy, jm);

  const { ids, placeholders } = hallFilter(req.user);
  if (!ids.length) return res.json({ range_days: days, by_hall: [] });

  const rows = db.prepare(`
    SELECT h.id, h.name, h.color, h.category,
           h.work_start_minute, h.work_end_minute,
           COALESCE(SUM((MIN(b.end_at, ?) - MAX(b.start_at, ?)) / 3600.0), 0) AS booked_hours
    FROM halls h LEFT JOIN bookings b ON b.hall_id = h.id
      AND b.end_at >= ? AND b.start_at <= ?
    WHERE h.active = 1 AND h.id IN (${placeholders})
    GROUP BY h.id ORDER BY h.id`).all(monthEnd, monthStart, monthStart, monthEnd, ...ids);

  res.json({
    range_days: days,
    by_hall: rows.map(r => {
      const wStart = r.work_start_minute ?? 480;
      const wEnd   = r.work_end_minute   ?? 1380;
      const workHoursPerDay = (wEnd - wStart) / 60;
      const totalWorkHours  = days * workHoursPerDay;
      return {
        ...r,
        occupancy_percent: totalWorkHours > 0
          ? Math.round((r.booked_hours / totalWorkHours) * 1000) / 10
          : 0,
      };
    }),
  });
});

// GET /analytics/free-slots?jyear=1404&jmonth=3[&hall_id=1]
router.get('/free-slots', authenticate, (req, res) => {
  const jy = parseInt(req.query.jyear, 10);
  const jm = parseInt(req.query.jmonth, 10);
  if (!Number.isFinite(jy) || !Number.isFinite(jm) || jm < 1 || jm > 12 || jy < 1380 || jy > 1450)
    return res.status(400).json({ error: 'پارامتر ماه نامعتبر' });

  const hallIdParam = req.query.hall_id ? parseInt(req.query.hall_id, 10) : null;
  const { ids } = hallFilter(req.user);
  if (!ids.length) return res.json({ jyear: jy, jmonth: jm, halls: [], days: [] });

  const targetIds = (hallIdParam && ids.includes(hallIdParam)) ? [hallIdParam] : ids;
  const phTarget = targetIds.map(() => '?').join(',');

  const halls = db.prepare(
    `SELECT id, name, color, work_start_minute, work_end_minute FROM halls WHERE id IN (${phTarget}) AND active = 1`
  ).all(...targetIds);

  if (!halls.length) return res.json({ jyear: jy, jmonth: jm, halls: [], days: [] });

  const numDays = jMonthLength(jy, jm);
  const days = [];

  for (let jd = 1; jd <= numDays; jd++) {
    const dayMidnight = jalaliMidnightEpoch(jy, jm, jd);
    const dowPersian = jalaliDayOfWeek(jy, jm, jd);
    const mm = String(jm).padStart(2, '0');
    const dd = String(jd).padStart(2, '0');

    const dayData = {
      jday: jd,
      jdate: `${jy}/${mm}/${dd}`,
      dow: dowPersian,
      epoch_midnight: dayMidnight,
      halls: {},
    };

    for (const hall of halls) {
      const workStart = hall.work_start_minute ?? 480;
      const workEnd   = hall.work_end_minute   ?? 1380;
      const slotStart = dayMidnight + workStart * 60;
      const slotEnd   = dayMidnight + workEnd   * 60;

      const bookings = db.prepare(
        `SELECT start_at, end_at, customer_name FROM bookings WHERE hall_id = ? AND start_at < ? AND end_at > ?`
      ).all(hall.id, slotEnd, slotStart);

      // Clip each booking to [workStart, workEnd] in minutes relative to midnight
      const clipped = bookings.map(b => {
        const bs = Math.floor((b.start_at - dayMidnight) / 60);
        const be = Math.ceil((b.end_at - dayMidnight) / 60);
        return [Math.max(bs, workStart), Math.min(be, workEnd), b.customer_name || ''];
      }).filter(([s, e]) => e > s);

      clipped.sort((a, b) => a[0] - b[0]);

      // Merge overlapping (in theory shouldn't happen; keep customer names if they do)
      const merged = [];
      for (const seg of clipped) {
        if (merged.length && merged[merged.length - 1][1] >= seg[0]) {
          merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], seg[1]);
          if (seg[2] && !merged[merged.length - 1][2].includes(seg[2]))
            merged[merged.length - 1][2] += ' / ' + seg[2];
        } else {
          merged.push([...seg]);
        }
      }

      // Free slots = complement of booked within [workStart, workEnd]
      const free = [];
      let cursor = workStart;
      for (const [s, e] of merged) {
        if (s > cursor) free.push([cursor, s]);
        cursor = e;
      }
      if (cursor < workEnd) free.push([cursor, workEnd]);

      const bookedMin = merged.reduce((acc, [s, e]) => acc + (e - s), 0);
      const workMin = workEnd - workStart;

      dayData.halls[hall.id] = {
        free_slots: free,
        booked_slots: merged,
        free_minutes: workMin - bookedMin,
        booked_minutes: bookedMin,
        work_minutes: workMin,
      };
    }

    days.push(dayData);
  }

  res.json({ jyear: jy, jmonth: jm, halls, days });
});

module.exports = router;
