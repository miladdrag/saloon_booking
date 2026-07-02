const express = require('express');
const { db } = require('../db');
const { jMonthLength, jalaliMidnightEpoch, jalaliDayOfWeek } = require('../utils/jalali');

const router = express.Router();

// GET /api/public/free-slots?jyear=&jmonth=[&hall_id=]
// بدون نیاز به احراز هویت — فقط ساعات آزاد/اشغال (بدون نام مشتری)
router.get('/free-slots', (req, res) => {
  const jy = parseInt(req.query.jyear, 10);
  const jm = parseInt(req.query.jmonth, 10);
  if (!Number.isFinite(jy) || !Number.isFinite(jm) || jm < 1 || jm > 12 || jy < 1380 || jy > 1450)
    return res.status(400).json({ error: 'پارامتر ماه نامعتبر' });

  const hallIdParam = req.query.hall_id ? parseInt(req.query.hall_id, 10) : null;

  let halls = db.prepare(
    `SELECT id, name, color, work_start_minute, work_end_minute FROM halls WHERE active = 1`
  ).all();

  if (hallIdParam) halls = halls.filter(h => h.id === hallIdParam);
  if (!halls.length) return res.json({ jyear: jy, jmonth: jm, halls: [], days: [] });

  const numDays = jMonthLength(jy, jm);
  const days = [];

  for (let jd = 1; jd <= numDays; jd++) {
    const dayMidnight = jalaliMidnightEpoch(jy, jm, jd);
    const dowPersian  = jalaliDayOfWeek(jy, jm, jd);
    const mm = String(jm).padStart(2, '0');
    const dd = String(jd).padStart(2, '0');

    const dayData = {
      jday: jd,
      jdate: `${jy}/${mm}/${dd}`,
      dow: dowPersian,
      halls: {},
    };

    for (const hall of halls) {
      const workStart = hall.work_start_minute ?? 480;
      const workEnd   = hall.work_end_minute   ?? 1380;
      const slotStart = dayMidnight + workStart * 60;
      const slotEnd   = dayMidnight + workEnd   * 60;

      const bookings = db.prepare(
        `SELECT start_at, end_at FROM bookings WHERE hall_id = ? AND start_at < ? AND end_at > ?`
      ).all(hall.id, slotEnd, slotStart);

      const clipped = bookings.map(b => {
        const bs = Math.floor((b.start_at - dayMidnight) / 60);
        const be = Math.ceil((b.end_at - dayMidnight) / 60);
        return [Math.max(bs, workStart), Math.min(be, workEnd)];
      }).filter(([s, e]) => e > s);

      clipped.sort((a, b) => a[0] - b[0]);

      const merged = [];
      for (const seg of clipped) {
        if (merged.length && merged[merged.length - 1][1] >= seg[0]) {
          merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], seg[1]);
        } else {
          merged.push([...seg]);
        }
      }

      const free = [];
      let cursor = workStart;
      for (const [s, e] of merged) {
        if (s > cursor) free.push([cursor, s]);
        cursor = e;
      }
      if (cursor < workEnd) free.push([cursor, workEnd]);

      const bookedMin = merged.reduce((acc, [s, e]) => acc + (e - s), 0);
      const workMin   = workEnd - workStart;

      dayData.halls[hall.id] = {
        free_slots:     free,
        booked_slots:   merged,   // فقط [start, end] — بدون نام مشتری
        free_minutes:   workMin - bookedMin,
        booked_minutes: bookedMin,
        work_minutes:   workMin,
      };
    }

    days.push(dayData);
  }

  res.json({ jyear: jy, jmonth: jm, halls, days });
});

module.exports = router;
