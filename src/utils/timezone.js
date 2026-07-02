// تمام محاسبات تاریخ-وابسته باید با timezone تهران انجام بشن، نه UTC و نه TZ سرور.
// ایران از سال ۱۴۰۱ DST نداره — همیشه UTC+03:30.

const TEHRAN_OFFSET_SECONDS = 3 * 3600 + 30 * 60; // 12600

// نیمه‌شب تهران (به epoch UTC) برای روزی که این epoch توش هست.
// مثال: epoch=2026-06-10T19:30:00 Tehran → برمی‌گردونه epoch 2026-06-10T00:00:00 Tehran (به UTC)
function tehranMidnightFor(epoch) {
  const shifted = epoch + TEHRAN_OFFSET_SECONDS;
  const dayStart = Math.floor(shifted / 86400) * 86400;
  return dayStart - TEHRAN_OFFSET_SECONDS;
}

// روز هفته فارسی برای یه epoch: شنبه=0، یکشنبه=1، ...، جمعه=6
function tehranDayOfWeek(epoch) {
  const d = new Date((epoch + TEHRAN_OFFSET_SECONDS) * 1000);
  // d.getUTCDay(): یکشنبه=0..شنبه=6
  // تبدیل به: شنبه=0..جمعه=6
  return (d.getUTCDay() + 1) % 7;
}

// رشته YYYY-MM به وقت تهران
function tehranYearMonth(epoch) {
  const d = new Date((epoch + TEHRAN_OFFSET_SECONDS) * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

// ساعت به وقت تهران (0-23)
function tehranHour(epoch) {
  const d = new Date((epoch + TEHRAN_OFFSET_SECONDS) * 1000);
  return d.getUTCHours();
}

module.exports = {
  TEHRAN_OFFSET_SECONDS,
  tehranMidnightFor,
  tehranDayOfWeek,
  tehranYearMonth,
  tehranHour,
};
