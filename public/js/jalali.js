/* Jalali (Persian) calendar conversion — Behrouz Minaei's classic algorithm */
(function (global) {
  function div(a, b) { return ~~(a / b); }

  function g2j(gy, gm, gd) {
    var g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
    var gy2 = (gm > 2) ? (gy + 1) : gy;
    var days = 355666 + (365 * gy) + div(gy2 + 3, 4) - div(gy2 + 99, 100) + div(gy2 + 399, 400) + gd + g_d_m[gm - 1];
    var jy = -1595 + (33 * div(days, 12053));
    days %= 12053;
    jy += 4 * div(days, 1461);
    days %= 1461;
    if (days > 365) {
      jy += div(days - 1, 365);
      days = (days - 1) % 365;
    }
    var jm, jd;
    if (days < 186) { jm = 1 + div(days, 31); jd = 1 + (days % 31); }
    else { jm = 7 + div(days - 186, 30); jd = 1 + ((days - 186) % 30); }
    return [jy, jm, jd];
  }

  function j2g(jy, jm, jd) {
    var gy = (jy <= 979) ? 621 : 1600;
    jy = (jy <= 979) ? jy : (jy - 979);
    var days = (365 * jy) + (div(jy, 33) * 8) + div((jy % 33) + 3, 4) + 78 + jd + ((jm < 7) ? (jm - 1) * 31 : ((jm - 7) * 30) + 186);
    gy += 400 * div(days, 146097);
    days %= 146097;
    if (days > 36524) {
      gy += 100 * div(--days, 36524);
      days %= 36524;
      if (days >= 365) days++;
    }
    gy += 4 * div(days, 1461);
    days %= 1461;
    if (days > 365) {
      gy += div(days - 1, 365);
      days = (days - 1) % 365;
    }
    var gd = days + 1;
    var sal_a = [0, 31, ((gy % 4 === 0 && gy % 100 !== 0) || (gy % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    var gm;
    for (gm = 0; gm < 13 && gd > sal_a[gm]; gm++) gd -= sal_a[gm];
    return [gy, gm, gd];
  }

  function jIsLeap(jy) {
    var breaks = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
    var bl = breaks.length, gy = jy + 621, leapJ = -14, jp = breaks[0];
    var jm, jump, leap, n, i;
    for (i = 1; i < bl; i += 1) {
      jm = breaks[i]; jump = jm - jp;
      if (jy < jm) break;
      leapJ = leapJ + div(jump, 33) * 8 + div(jump % 33, 4);
      jp = jm;
    }
    n = jy - jp;
    leapJ = leapJ + div(n, 33) * 8 + div((n % 33) + 3, 4);
    if ((jump % 33) === 4 && (jump - n) === 4) leapJ += 1;
    var leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
    var march = 20 + leapJ - leapG;
    if ((jump - n) < 6) n = n - jump + div(jump + 4, 33) * 33;
    leap = ((((n + 1) % 33) - 1) % 4);
    if (leap === -1) leap = 4;
    return leap === 0;
  }

  function jMonthLength(jy, jm) {
    if (jm <= 6) return 31;
    if (jm <= 11) return 30;
    return jIsLeap(jy) ? 30 : 29;
  }

  // Get jalali for a Date (uses local time)
  function toJalali(date) {
    return g2j(date.getFullYear(), date.getMonth() + 1, date.getDate());
  }
  // Build a Date (local) from jalali
  function fromJalali(jy, jm, jd, h, mi) {
    var g = j2g(jy, jm, jd);
    return new Date(g[0], g[1] - 1, g[2], h || 0, mi || 0, 0, 0);
  }

  var monthNames = ["فروردین","اردیبهشت","خرداد","تیر","مرداد","شهریور","مهر","آبان","آذر","دی","بهمن","اسفند"];
  var weekDayShort = ["ش","ی","د","س","چ","پ","ج"];
  var weekDayLong = ["شنبه","یکشنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنج‌شنبه","جمعه"];

  // weekday index: 0=Saturday ... 6=Friday (Persian week starts on Saturday)
  function jWeekDay(date) {
    // JS: 0=Sun .. 6=Sat
    return (date.getDay() + 1) % 7;
  }

  function formatJalali(date, withTime) {
    var j = toJalali(date);
    var s = j[0] + '/' + String(j[1]).padStart(2, '0') + '/' + String(j[2]).padStart(2, '0');
    if (withTime) {
      s += ' ' + String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
    }
    return s;
  }

  function formatJalaliLong(date) {
    var j = toJalali(date);
    return j[2] + ' ' + monthNames[j[1] - 1] + ' ' + j[0];
  }

  function formatTime(date) {
    return String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
  }

  global.Jalali = {
    g2j: g2j, j2g: j2g, jIsLeap: jIsLeap, jMonthLength: jMonthLength,
    toJalali: toJalali, fromJalali: fromJalali,
    monthNames: monthNames, weekDayShort: weekDayShort, weekDayLong: weekDayLong,
    jWeekDay: jWeekDay, formatJalali: formatJalali, formatJalaliLong: formatJalaliLong,
    formatTime: formatTime,
  };
})(window);
