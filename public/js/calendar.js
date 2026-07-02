const Calendar = {
  state: {
    jy: null, jm: null,           // viewed jalali year/month
    bookings: [],
    halls: [],
    hallsById: {},                // id -> hall object (with .color)
    hallFilter: null,
    initialized: false,
  },

  async init() {
    // فقط بار اول state رو به امروز ست کن — وگرنه با دکمه‌های قبل/بعد reset میشه
    if (!Calendar.state.initialized) {
      const now = new Date();
      const j = Jalali.toJalali(now);
      Calendar.state.jy = j[0];
      Calendar.state.jm = j[1];
      Calendar.state.initialized = true;
    }
    // halls همیشه refresh کن — شاید ادمین سالن جدیدی اضافه/غیرفعال کرده باشه
    const h = await API.get('/halls');
    Calendar.state.halls = h.halls;
    Calendar.state.hallsById = Object.fromEntries(h.halls.map(x => [x.id, x]));
    // اگه filter به سالنی بود که دیگه فعال نیست، reset کن
    if (Calendar.state.hallFilter && !Calendar.state.hallsById[Calendar.state.hallFilter]) {
      Calendar.state.hallFilter = null;
    }
  },

  async load() {
    const s = Calendar.state;
    const start = Jalali.fromJalali(s.jy, s.jm, 1, 0, 0);
    // include previous month last days shown in grid
    start.setDate(start.getDate() - 7);
    const end = Jalali.fromJalali(s.jy, s.jm, Jalali.jMonthLength(s.jy, s.jm), 23, 59);
    end.setDate(end.getDate() + 7);
    const j = await API.get(`/bookings?from=${Utils.u(start)}&to=${Utils.u(end)}`);
    s.bookings = j.bookings;
  },

  async render(root) {
    await Calendar.init();
    await Calendar.load();

    const s = Calendar.state;
    const monthLen = Jalali.jMonthLength(s.jy, s.jm);
    const firstDay = Jalali.fromJalali(s.jy, s.jm, 1);
    let firstDow = Jalali.jWeekDay(firstDay); // 0=Sat..6=Fri

    // Build days array (including leading days from previous month, trailing too)
    const days = [];
    for (let i = 0; i < firstDow; i++) {
      const d = new Date(firstDay); d.setDate(d.getDate() - (firstDow - i));
      days.push({ date: d, otherMonth: true });
    }
    for (let i = 1; i <= monthLen; i++) {
      days.push({ date: Jalali.fromJalali(s.jy, s.jm, i), otherMonth: false });
    }
    while (days.length % 7 !== 0) {
      const last = days[days.length - 1].date;
      const d = new Date(last); d.setDate(d.getDate() + 1);
      days.push({ date: d, otherMonth: true });
    }

    // group bookings by yyyy-mm-dd (gregorian)
    const byDay = {};
    for (const b of s.bookings) {
      if (s.hallFilter && b.hall_id !== s.hallFilter) continue;
      const dt = Utils.d(b.start_at);
      const key = dt.getFullYear() + '-' + (dt.getMonth() + 1) + '-' + dt.getDate();
      (byDay[key] ||= []).push(b);
    }

    const headerCells = Jalali.weekDayShort.map(w => Utils.el('div', { class: 'cal-head' }, w));
    const dayCells = days.map(({ date, otherMonth }) => {
      const j = Jalali.toJalali(date);
      const key = date.getFullYear() + '-' + (date.getMonth() + 1) + '-' + date.getDate();
      const list = byDay[key] || [];
      const today = new Date();
      const isToday = today.toDateString() === date.toDateString();
      const isFriday = Jalali.jWeekDay(date) === 6;
      const eventsWrap = Utils.el('div', { class: 'cal-events-wrap' },
        ...list.map(b => {
          const dt = Utils.d(b.start_at);
          const hall = s.hallsById[b.hall_id];
          const color = hall ? hall.color : '#888';
          return Utils.el('div', {
            class: 'cal-event',
            style: { background: color, color: Calendar.contrastText(color) },
            title: `${b.customer_name} (${b.hall_name})`,
          }, Utils.fa(Jalali.formatTime(dt)) + ' ' + b.customer_name);
        }),
      );
      const occBar = Calendar.buildOccBar(date, list, s);
      const cell = Utils.el('div', {
        class: 'cal-day' + (otherMonth ? ' other-month' : '') + (isToday ? ' today' : '') + (isFriday ? ' holiday' : ''),
        onclick: () => Calendar.dayDetailModal(date, list),
      },
        Utils.el('div', { class: 'num' }, Utils.fa(j[2])),
        eventsWrap,
        occBar,
      );
      return cell;
    });

    // hall filter chips
    const filters = [
      Utils.el('span', {
        class: 'cal-filter' + (s.hallFilter == null ? ' active' : ''),
        onclick: () => { s.hallFilter = null; Calendar.render(root); }
      }, 'همه'),
      ...s.halls.map(h => Utils.el('span', {
        class: 'cal-filter' + (s.hallFilter === h.id ? ' active' : ''),
        onclick: () => { s.hallFilter = h.id; Calendar.render(root); }
      },
        Utils.el('span', { class: 'dot', style: { background: h.color } }),
        h.name,
      )),
    ];

    // year/month dropdowns برای navigation سریع
    const currentJy = Jalali.toJalali(new Date())[0];
    const yearOptions = [];
    for (let y = currentJy - 5; y <= currentJy + 5; y++) {
      yearOptions.push(Utils.el('option', { value: y, selected: y === s.jy }, Utils.fa(y)));
    }
    const yearSelect = Utils.el('select', {
      class: 'cal-select',
      onchange: (e) => { s.jy = parseInt(e.target.value, 10); Calendar.render(root); }
    }, ...yearOptions);

    const monthOptions = Jalali.monthNames.map((name, i) =>
      Utils.el('option', { value: i + 1, selected: (i + 1) === s.jm }, name)
    );
    const monthSelect = Utils.el('select', {
      class: 'cal-select',
      onchange: (e) => { s.jm = parseInt(e.target.value, 10); Calendar.render(root); }
    }, ...monthOptions);

    const newBookingBtn = (App.user.role !== 'viewer') ?
      Utils.el('button', { class: 'btn', onclick: () => Bookings.openForm(null, () => Calendar.render(root)) }, '+ رزرو جدید') : null;

    const page = Utils.el('div', { class: 'page' },
      Utils.el('div', { class: 'cal-toolbar' },
        Utils.el('div', { class: 'left' },
          // در RTL: راست → چپ، پس دکمه «ماه قبل» سمت راست (چون عقب میره) و «ماه بعد» سمت چپ
          Utils.el('button', { class: 'icon-btn', title: 'ماه قبل', onclick: () => Calendar.go(-1, root) }, '›'),
          monthSelect,
          yearSelect,
          Utils.el('button', { class: 'icon-btn', title: 'ماه بعد', onclick: () => Calendar.go(1, root) }, '‹'),
          Utils.el('button', { class: 'btn sm secondary', onclick: () => Calendar.today(root) }, 'امروز'),
        ),
        Utils.el('div', { class: 'cal-filters' }, ...filters),
        newBookingBtn,
      ),
      Utils.el('div', { class: 'cal-grid' }, ...headerCells, ...dayCells),
      Calendar.summaryRow(root),
    );

    root.replaceChildren(page);
  },

  buildOccBar(date, list, state) {
    const halls = state.hallFilter
      ? state.halls.filter(h => h.id === state.hallFilter)
      : state.halls;
    if (!halls.length) return null;

    const midnight = Math.floor(new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() / 1000);

    const bars = halls.map(hall => {
      const wStart = hall.work_start_minute ?? 480;
      const wEnd = hall.work_end_minute ?? 1380;
      const workMin = wEnd - wStart;
      if (workMin <= 0) return null;

      const hallBookings = list.filter(b => b.hall_id === hall.id);
      if (!hallBookings.length) {
        return Utils.el('div', { class: 'cal-mini-bar' },
          Utils.el('div', { class: 'cal-mini-seg cal-seg-free', style: { width: '100%' } }),
        );
      }

      const clipped = hallBookings.map(b => {
        const bs = Math.floor((b.start_at - midnight) / 60);
        const be = Math.ceil((b.end_at - midnight) / 60);
        return [Math.max(bs, wStart), Math.min(be, wEnd)];
      }).filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]);

      const merged = [];
      for (const seg of clipped) {
        if (merged.length && merged[merged.length - 1][1] >= seg[0])
          merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], seg[1]);
        else merged.push([...seg]);
      }

      const allSegs = [];
      let cursor = wStart;
      for (const [s, e] of merged) {
        if (s > cursor) allSegs.push({ s: cursor, e: s, type: 'free' });
        allSegs.push({ s, e, type: 'booked' });
        cursor = e;
      }
      if (cursor < wEnd) allSegs.push({ s: cursor, e: wEnd, type: 'free' });

      const bar = Utils.el('div', { class: 'cal-mini-bar' });
      for (const seg of allSegs) {
        const pct = ((seg.e - seg.s) / workMin * 100).toFixed(1) + '%';
        const segEl = Utils.el('div', {
          class: 'cal-mini-seg cal-seg-' + seg.type,
          style: { width: pct, ...(seg.type === 'booked' ? { background: hall.color } : {}) },
        });
        bar.appendChild(segEl);
      }
      return bar;
    }).filter(Boolean);

    if (!bars.length) return null;
    return Utils.el('div', { class: 'cal-day-bars' }, ...bars);
  },

  // محاسبه رنگ متن (سفید/سیاه) با کنتراست مناسب با پس‌زمینه
  contrastText(hex) {
    const m = /^#?([a-f0-9]{6})$/i.exec(hex);
    if (!m) return '#fff';
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 0xff, g = (n >> 8) & 0xff, b = n & 0xff;
    // YIQ luma
    const luma = (r * 299 + g * 587 + b * 114) / 1000;
    return luma > 160 ? '#000' : '#fff';
  },

  summaryRow(root) {
    const s = Calendar.state;
    // فقط رزروهای ماه جلالی جاری — نه روزهایی که از ماه‌های مجاور توی گرید نمایش داده می‌شن
    const monthStart = Math.floor(Jalali.fromJalali(s.jy, s.jm, 1, 0, 0).getTime() / 1000);
    const nextJy = s.jm === 12 ? s.jy + 1 : s.jy;
    const nextJm = s.jm === 12 ? 1 : s.jm + 1;
    const monthEnd = Math.floor(Jalali.fromJalali(nextJy, nextJm, 1, 0, 0).getTime() / 1000);
    const monthBookings = s.bookings.filter(b => b.start_at >= monthStart && b.start_at < monthEnd);

    const filtered = s.hallFilter
      ? monthBookings.filter(b => b.hall_id === s.hallFilter)
      : monthBookings;
    const total = filtered.length;
    const revenue = filtered.reduce((sum, b) => sum + (b.price || 0), 0);
    const byHall = {};
    monthBookings.forEach(b => { byHall[b.hall_id] = (byHall[b.hall_id] || 0) + 1; });

    const monthLabel = Jalali.monthNames[s.jm - 1] + ' ' + Utils.fa(s.jy);

    return Utils.el('div', { class: 'stats', style: { marginTop: '16px' } },
      Utils.el('div', { class: 'stat-card' },
        Utils.el('div', { class: 'label' }, 'رزروهای ' + monthLabel),
        Utils.el('div', { class: 'value' }, Utils.fa(total)),
      ),
      Utils.el('div', { class: 'stat-card' },
        Utils.el('div', { class: 'label' }, 'درآمد ' + monthLabel),
        Utils.el('div', { class: 'value' }, Utils.fa(Utils.formatPrice(revenue))),
      ),
      ...s.halls.map(h => Utils.el('div', { class: 'stat-card' },
        Utils.el('div', { class: 'label' },
          Utils.el('span', { style: { display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%', background: h.color, marginLeft: '6px', verticalAlign: 'middle' } }),
          h.name,
        ),
        Utils.el('div', { class: 'value', style: { color: h.color } }, Utils.fa(byHall[h.id] || 0) + ' رزرو'),
      )),
    );
  },

  go(dir, root) {
    Calendar.state.jm += dir;
    if (Calendar.state.jm > 12) { Calendar.state.jm = 1; Calendar.state.jy++; }
    if (Calendar.state.jm < 1) { Calendar.state.jm = 12; Calendar.state.jy--; }
    Calendar.render(root);
  },

  today(root) {
    const j = Jalali.toJalali(new Date());
    Calendar.state.jy = j[0]; Calendar.state.jm = j[1];
    Calendar.render(root);
  },

  dayDetailModal(date, list) {
    const root = document.getElementById('main-page');
    const body = list.length ? Utils.el('div', { class: 'day-list' },
      ...list.sort((a, b) => a.start_at - b.start_at).map(b => Calendar.bookingRow(b, () => {
        m.close(); Calendar.render(root);
      })),
    ) : Utils.el('p', { class: 'text-dim text-center' }, 'این روز رزروی نداره.');

    const canModify = App.user.role !== 'viewer';
    const newBtn = canModify ? Utils.el('button', { class: 'btn', onclick: () => {
      m.close();
      Bookings.openForm({ defaultDate: date }, () => Calendar.render(root));
    }}, 'رزرو جدید برای این روز') : null;

    const m = Utils.modal({
      title: 'رزروهای ' + Jalali.formatJalaliLong(date),
      body,
      footer: [
        newBtn,
        Utils.el('button', { class: 'btn secondary', onclick: () => m.close() }, 'بستن'),
      ].filter(Boolean),
      size: 'lg',
    });
  },

  bookingRow(b, onChange) {
    const dt = Utils.d(b.start_at), et = Utils.d(b.end_at);
    const canModify = App.user.role !== 'viewer';
    const hall = Calendar.state.hallsById[b.hall_id];
    const color = hall ? hall.color : '#888';
    return Utils.el('div', { class: 'booking-item' },
      Utils.el('div', { class: 'time' }, Utils.fa(Jalali.formatTime(dt) + ' - ' + Jalali.formatTime(et))),
      Utils.el('div', { class: 'body' },
        Utils.el('div', { class: 'name' },
          b.customer_name,
          ' ',
          Utils.el('span', {
            class: 'badge',
            style: { background: color, color: Calendar.contrastText(color) }
          }, b.hall_name),
          b.recurring_id && Utils.el('span', { class: 'badge recurring', style: { marginRight: '4px' } }, 'دائمی'),
        ),
        Utils.el('div', { class: 'meta' },
          [b.organization, b.phone, b.attendees ? Utils.fa(b.attendees + ' نفر') : null, b.price ? Utils.formatPrice(b.price) : null]
            .filter(Boolean).join(' · ')
        ),
      ),
      canModify && Utils.el('div', { class: 'actions' },
        Utils.el('button', { class: 'btn sm secondary', onclick: () => Bookings.openForm({ booking: b }, onChange) }, 'ویرایش'),
        Utils.el('button', { class: 'btn sm danger', onclick: async () => {
          if (!await Utils.confirm(`رزرو ${b.customer_name} حذف بشه؟`)) return;
          try { await API.del('/bookings/' + b.id); Utils.toast('حذف شد', 'success'); onChange && onChange(); }
          catch (e) { Utils.toast(e.message, 'error'); }
        }}, 'حذف'),
      ),
    );
  },
};
