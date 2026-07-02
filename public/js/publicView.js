// صفحه عمومی ساعات آزاد — بدون نیاز به لاگین
const PV = {
  state: { jyear: null, jmonth: null, hallId: 0, data: null },

  init() {
    const now = new Date();
    const [jy, jm] = Jalali.toJalali(now);
    PV.state.jyear = jy;
    PV.state.jmonth = jm;
    PV.load();
  },

  async load() {
    const { jyear, jmonth, hallId } = PV.state;
    const app = document.getElementById('app');
    app.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div></div>';
    try {
      const url = `/api/public/free-slots?jyear=${jyear}&jmonth=${jmonth}${hallId ? '&hall_id=' + hallId : ''}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('خطا در دریافت اطلاعات');
      const data = await res.json();
      PV.state.data = data;
      PV.render(app, data);
    } catch (e) {
      app.innerHTML = `<div style="color:#ff5e72;padding:20px;text-align:center">${e.message}</div>`;
    }
  },

  render(app, data) {
    const { jyear, jmonth, hallId } = PV.state;

    // ── کنترل‌ها ─────────────────────────────────────────────────────
    const hallSelect = document.createElement('select');
    hallSelect.className = 'hall-select';
    const optAll = document.createElement('option');
    optAll.value = '0'; optAll.textContent = 'همه سالن‌ها';
    if (!hallId) optAll.selected = true;
    hallSelect.appendChild(optAll);
    for (const h of data.halls) {
      const opt = document.createElement('option');
      opt.value = h.id; opt.textContent = h.name;
      if (hallId === h.id) opt.selected = true;
      hallSelect.appendChild(opt);
    }
    hallSelect.onchange = () => { PV.state.hallId = parseInt(hallSelect.value) || 0; PV.load(); };

    const prevBtn = document.createElement('button');
    prevBtn.textContent = '›'; prevBtn.onclick = () => PV.navigate(-1);
    const nextBtn = document.createElement('button');
    nextBtn.textContent = '‹'; nextBtn.onclick = () => PV.navigate(1);
    const label = document.createElement('span');
    label.className = 'month-label';
    label.textContent = Jalali.monthNames[jmonth - 1] + ' ' + PV.fa(jyear);

    const monthNav = document.createElement('div');
    monthNav.className = 'month-nav';
    monthNav.append(prevBtn, label, nextBtn);

    const controls = document.createElement('div');
    controls.className = 'controls';
    controls.append(monthNav, hallSelect);

    // ── سرستون‌های هفته ──────────────────────────────────────────────
    const DOW = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
    const weekHeader = document.createElement('div');
    weekHeader.className = 'week-header';
    DOW.forEach((d, i) => {
      const el = document.createElement('div');
      el.className = 'dow-label' + (i === 6 ? ' friday' : '');
      el.textContent = d;
      weekHeader.appendChild(el);
    });

    // ── روزها ────────────────────────────────────────────────────────
    const grid = document.createElement('div');
    grid.className = 'cal-grid';

    const todayJ = Jalali.toJalali(new Date());

    // خانه‌های خالی اول ماه
    const firstDow = data.days.length > 0 ? data.days[0].dow : 0;
    for (let i = 0; i < firstDow; i++) {
      const e = document.createElement('div'); e.className = 'day empty';
      grid.appendChild(e);
    }

    for (const day of data.days) {
      const halls = data.halls;
      const totalFree = halls.reduce((a, h) => a + (day.halls[h.id]?.free_minutes || 0), 0);
      const totalWork = halls.reduce((a, h) => a + (day.halls[h.id]?.work_minutes || 0), 0);
      const freeRatio = totalWork > 0 ? totalFree / totalWork : 0;
      const isToday = todayJ[0] === jyear && todayJ[1] === jmonth && todayJ[2] === day.jday;

      const cell = document.createElement('div');
      cell.className = 'day' + (isToday ? ' today' : '') + (day.dow === 6 ? ' friday' : '');
      cell.onclick = () => PV.showDetail(day, data.halls);

      // شماره روز
      const num = document.createElement('div');
      num.className = 'day-num';
      num.textContent = PV.fa(day.jday);
      cell.appendChild(num);

      // نوار خلاصه (یکی برای همه سالن‌ها)
      if (totalWork > 0) {
        const bar = document.createElement('div');
        bar.className = 'summary-bar';
        const freeDiv = document.createElement('div');
        freeDiv.className = 'sb-free';
        freeDiv.style.width = (freeRatio * 100).toFixed(1) + '%';
        const bookedDiv = document.createElement('div');
        bookedDiv.className = 'sb-booked';
        bookedDiv.style.width = ((1 - freeRatio) * 100).toFixed(1) + '%';
        bar.append(freeDiv, bookedDiv);
        cell.appendChild(bar);
      }

      // وضعیت
      const status = document.createElement('div');
      status.className = 'day-status';
      if (totalFree === 0 && totalWork > 0) {
        status.textContent = 'پر'; status.className += ' status-full';
      } else if (totalFree > 0) {
        const h = Math.floor(totalFree / 60), m = totalFree % 60;
        status.textContent = PV.fa(h) + 'h' + (m ? PV.fa(m) + 'm' : '') + ' آزاد';
        status.className += freeRatio > .5 ? ' status-free' : ' status-partial';
      }
      cell.appendChild(status);
      grid.appendChild(cell);
    }

    // خانه‌های خالی آخر ماه
    while (grid.children.length % 7 !== 0) {
      const e = document.createElement('div'); e.className = 'day empty';
      grid.appendChild(e);
    }

    app.replaceChildren(controls, weekHeader, grid);
  },

  showDetail(day, halls) {
    const DOW_LONG = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];

    const backdrop = document.createElement('div');
    backdrop.className = 'backdrop';
    backdrop.onclick = e => { if (e.target === backdrop) backdrop.remove(); };

    const modal = document.createElement('div');
    modal.className = 'modal';

    // سربرگ مودال
    const head = document.createElement('div');
    head.className = 'modal-head';
    const title = document.createElement('div');
    title.className = 'modal-title';
    title.textContent = PV.fa(day.jdate) + ' — ' + DOW_LONG[day.dow];
    const closeBtn = document.createElement('button');
    closeBtn.className = 'modal-close'; closeBtn.textContent = '×';
    closeBtn.onclick = () => backdrop.remove();
    head.append(title, closeBtn);
    modal.appendChild(head);

    const body = document.createElement('div');
    body.className = 'modal-body';

    for (const hall of halls) {
      const hd = day.halls[hall.id];
      if (!hd) continue;
      const workStart = hall.work_start_minute ?? 480;
      const workEnd   = hall.work_end_minute   ?? 1380;
      const workMin   = workEnd - workStart;

      const section = document.createElement('div');
      section.className = 'hall-section';

      // سرستون سالن
      const hallHead = document.createElement('div');
      hallHead.className = 'hall-head';
      const dot = document.createElement('span');
      dot.className = 'hall-dot'; dot.style.background = hall.color;
      const hours = document.createElement('span');
      hours.className = 'hall-hours';
      hours.textContent = `(${PV.minToTime(workStart)} — ${PV.minToTime(workEnd)})`;
      hallHead.append(dot, hall.name, hours);
      section.appendChild(hallHead);

      // نوار بصری
      const bar = document.createElement('div');
      bar.className = 'detail-bar';
      const allSegs = [
        ...hd.free_slots.map(([s, e]) => ({ s, e, free: true })),
        ...hd.booked_slots.map(([s, e]) => ({ s, e, free: false })),
      ].sort((a, b) => a.s - b.s);
      for (const seg of allSegs) {
        const div = document.createElement('div');
        div.style.width = ((seg.e - seg.s) / workMin * 100).toFixed(2) + '%';
        div.style.height = '100%';
        div.style.background = seg.free ? 'rgba(74,222,128,.4)' : hall.color + 'bb';
        div.title = `${PV.minToTime(seg.s)} — ${PV.minToTime(seg.e)}`;
        bar.appendChild(div);
      }
      section.appendChild(bar);

      // ساعات آزاد
      const label = document.createElement('div');
      label.className = 'free-slots-label';
      label.textContent = 'ساعات آزاد:';
      section.appendChild(label);

      if (hd.free_slots.length > 0) {
        const chips = document.createElement('div');
        chips.className = 'chips';
        for (const [s, e] of hd.free_slots) {
          const chip = document.createElement('span');
          chip.className = 'chip';
          chip.textContent = `${PV.minToTime(s)} — ${PV.minToTime(e)}`;
          chips.appendChild(chip);
        }
        section.appendChild(chips);
      } else {
        const noFree = document.createElement('div');
        noFree.className = 'no-free';
        noFree.textContent = 'ساعت آزادی وجود ندارد';
        section.appendChild(noFree);
      }

      body.appendChild(section);
    }

    modal.appendChild(body);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);
  },

  navigate(delta) {
    let { jyear, jmonth } = PV.state;
    jmonth += delta;
    if (jmonth < 1)  { jmonth = 12; jyear--; }
    if (jmonth > 12) { jmonth = 1;  jyear++; }
    PV.state.jyear = jyear;
    PV.state.jmonth = jmonth;
    PV.load();
  },

  minToTime(min) {
    return String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
  },

  fa(str) {
    return String(str).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  },
};

document.addEventListener('DOMContentLoaded', () => PV.init());
