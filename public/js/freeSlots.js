const FreeSlots = {
  state: {
    jyear: null,
    jmonth: null,
    hallId: 0, // 0 = all halls
    data: null,
    loading: false,
  },

  async render(root) {
    // Init to current Jalali month
    const now = new Date();
    const [jy, jm] = Jalali.toJalali(now);
    FreeSlots.state.jyear = jy;
    FreeSlots.state.jmonth = jm;
    FreeSlots.state.hallId = 0;

    const page = Utils.el('div', { class: 'page' },
      Utils.el('h2', { style: { margin: '0 0 20px' } }, 'ساعات آزاد'),
      Utils.el('div', { id: 'fs-root' }),
    );
    root.replaceChildren(page);
    await FreeSlots.load(page.querySelector('#fs-root'));
  },

  async load(container) {
    FreeSlots.state.loading = true;
    container.innerHTML = '<div class="loading" style="height:200px"><div class="spinner"></div></div>';
    const { jyear, jmonth, hallId } = FreeSlots.state;
    const url = `/analytics/free-slots?jyear=${jyear}&jmonth=${jmonth}${hallId ? '&hall_id=' + hallId : ''}`;
    try {
      const data = await API.get(url);
      FreeSlots.state.data = data;
      FreeSlots.state.loading = false;
      FreeSlots.renderContent(container, data);
    } catch (e) {
      container.innerHTML = `<div class="alert error">${e.message}</div>`;
    }
  },

  renderContent(container, data) {
    const { jyear, jmonth, hallId } = FreeSlots.state;
    const monthLabel = `${Jalali.monthNames[jmonth - 1]} ${Utils.fa(jyear)}`;

    // Month totals per hall
    const totals = {};
    for (const hall of data.halls) {
      totals[hall.id] = { free: 0, booked: 0, work: 0 };
    }
    for (const day of data.days) {
      for (const hall of data.halls) {
        const hd = day.halls[hall.id];
        if (!hd) continue;
        totals[hall.id].free  += hd.free_minutes;
        totals[hall.id].booked += hd.booked_minutes;
        totals[hall.id].work  += hd.work_minutes;
      }
    }

    // Controls bar
    const controls = Utils.el('div', { class: 'fs-controls' },
      // Month navigation
      Utils.el('div', { class: 'fs-month-nav' },
        Utils.el('button', { title: 'ماه بعد', onclick: () => FreeSlots.navigate(1, container) }, '›'),
        Utils.el('span', { class: 'fs-month-label' }, monthLabel),
        Utils.el('button', { title: 'ماه قبل', onclick: () => FreeSlots.navigate(-1, container) }, '‹'),
      ),
      // Hall filter
      Utils.el('select', {
        class: 'fs-hall-select',
        onchange: (e) => {
          FreeSlots.state.hallId = parseInt(e.target.value, 10) || 0;
          FreeSlots.load(container);
        },
      },
        Utils.el('option', { value: '0', selected: hallId === 0 }, 'همه سالن‌ها'),
        ...data.halls.map(h => Utils.el('option', {
          value: String(h.id),
          selected: hallId === h.id,
        }, h.name)),
      ),
    );

    // Summary cards
    const summaryRow = Utils.el('div', { class: 'fs-summary-row' },
      ...data.halls.map(hall => {
        const t = totals[hall.id];
        const freeH = Math.floor(t.free / 60);
        const freeM = t.free % 60;
        const bookedH = Math.floor(t.booked / 60);
        const bookedM = t.booked % 60;
        const freePercent = t.work > 0 ? Math.round((t.free / t.work) * 100) : 0;
        return Utils.el('div', { class: 'fs-summary-card' },
          Utils.el('div', { class: 'fs-summary-hall-name' },
            Utils.el('span', { class: 'fs-hall-dot', style: { background: hall.color } }),
            hall.name,
          ),
          Utils.el('div', { class: 'fs-summary-stats' },
            Utils.el('div', { class: 'fs-summary-stat' },
              Utils.el('span', {}, 'آزاد:'),
              Utils.el('span', { class: 'fs-free-val' },
                Utils.fa(`${freeH}h ${freeM}m`),
              ),
            ),
            Utils.el('div', { class: 'fs-summary-stat' },
              Utils.el('span', {}, 'رزرو شده:'),
              Utils.el('span', { class: 'fs-booked-val' },
                Utils.fa(`${bookedH}h ${bookedM}m`),
              ),
            ),
          ),
          Utils.el('div', { class: 'fs-progress-bar' },
            Utils.el('div', {
              class: 'fs-progress-fill',
              style: {
                width: freePercent + '%',
                background: freePercent > 50 ? 'var(--success)' : freePercent > 25 ? 'var(--warning)' : 'var(--danger)',
              },
            }),
          ),
          Utils.el('div', { class: 'fs-progress-label' },
            Utils.el('span', { style: { color: 'var(--text-dim)', fontSize: '12px' } },
              `${Utils.fa(freePercent)}٪ آزاد`,
            ),
            Utils.el('span', { style: { color: 'var(--text-dim)', fontSize: '12px', direction: 'ltr' } },
              `${FreeSlots.minToTime(hall.work_start_minute ?? 480)} – ${FreeSlots.minToTime(hall.work_end_minute ?? 1380)}`,
            ),
          ),
        );
      }),
    );

    // Calendar grid
    const calendar = FreeSlots.buildCalendar(data);

    container.replaceChildren(controls, summaryRow, calendar);
  },

  navigate(delta, container) {
    let { jyear, jmonth } = FreeSlots.state;
    jmonth += delta;
    if (jmonth < 1) { jmonth = 12; jyear--; }
    if (jmonth > 12) { jmonth = 1;  jyear++; }
    FreeSlots.state.jyear = jyear;
    FreeSlots.state.jmonth = jmonth;
    FreeSlots.load(container);
  },

  buildCalendar(data) {
    const DOW_LABELS = ['شنبه','یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه'];

    // Get today's Jalali date to highlight
    const todayJ = Jalali.toJalali(new Date());

    // Header row
    const header = Utils.el('div', { class: 'fs-week-header' },
      ...DOW_LABELS.map((d, i) => Utils.el('div', { class: i === 6 ? 'fs-dow-label friday' : 'fs-dow-label' }, d)),
    );

    // Figure out offset (first day of the month is which day of week?)
    const firstDow = data.days.length > 0 ? data.days[0].dow : 0; // 0=شنبه

    // Build flat array of cells
    const cells = [];
    // Leading empty cells
    for (let i = 0; i < firstDow; i++) cells.push(null);
    // Day cells
    for (const day of data.days) cells.push(day);

    // Pad to full weeks
    while (cells.length % 7 !== 0) cells.push(null);

    // Build rows
    const grid = Utils.el('div', { class: 'fs-grid' });
    for (const cell of cells) {
      if (!cell) {
        grid.appendChild(Utils.el('div', { class: 'fs-day empty' }));
        continue;
      }

      const isToday = todayJ[0] === data.jyear && todayJ[1] === data.jmonth && todayJ[2] === cell.jday;
      const isFriday = cell.dow === 6;

      const classes = ['fs-day', isToday ? 'today' : '', isFriday ? 'friday' : ''].filter(Boolean).join(' ');

      // Compute total free minutes across all halls for this day
      const halls = data.halls;
      const totalFree = halls.reduce((acc, h) => acc + (cell.halls[h.id]?.free_minutes || 0), 0);
      const totalWork = halls.reduce((acc, h) => acc + (cell.halls[h.id]?.work_minutes || 0), 0);
      const freeH = Math.floor(totalFree / 60);
      const freeM = totalFree % 60;
      const freePercent = totalWork > 0 ? totalFree / totalWork : 0;

      const dayCell = Utils.el('div', { class: classes, onclick: () => FreeSlots.showDayDetail(cell, data.halls) },
        Utils.el('div', { class: 'fs-day-num' }, Utils.fa(cell.jday)),
        Utils.el('div', { class: 'fs-day-bars' },
          ...halls.map(hall => {
            const hd = cell.halls[hall.id];
            if (!hd) return null;
            return FreeSlots.buildMiniBar(hd, hall.color);
          }).filter(Boolean),
        ),
        Utils.el('div', {
          class: 'fs-free-label',
          style: {
            color: freePercent > 0.5 ? 'var(--success)' : freePercent > 0.25 ? 'var(--warning)' : 'var(--danger)',
          },
        }, totalFree > 0 ? Utils.fa(`${freeH}h${freeM > 0 ? freeM + 'm' : ''}`) : 'پر'),
      );
      grid.appendChild(dayCell);
    }

    return Utils.el('div', { class: 'fs-calendar' }, header, grid);
  },

  buildMiniBar(hd, color) {
    const { free_slots, booked_slots, work_minutes } = hd;

    // Build an ordered list of all segments
    const segs = [
      ...free_slots.map(([s, e]) => ({ s, e, type: 'free' })),
      ...booked_slots.map(([s, e]) => ({ s, e, type: 'booked' })),
    ].sort((a, b) => a.s - b.s);

    const bar = Utils.el('div', { class: 'fs-mini-bar' });
    for (const seg of segs) {
      const pct = ((seg.e - seg.s) / work_minutes * 100).toFixed(1) + '%';
      const el = Utils.el('div', {
        class: `fs-mini-seg fs-seg-${seg.type}`,
        style: { width: pct, background: seg.type === 'booked' ? color : undefined },
      });
      bar.appendChild(el);
    }
    return bar;
  },

  showDayDetail(day, halls) {
    const DOW_LONG = ['شنبه','یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه'];
    const title = `${Utils.fa(day.jdate)} — ${DOW_LONG[day.dow]}`;

    const body = Utils.el('div', { class: 'fs-detail' });

    for (const hall of halls) {
      const hd = day.halls[hall.id];
      if (!hd) continue;

      const workStart = hall.work_start_minute ?? 480;
      const workEnd   = hall.work_end_minute   ?? 1380;

      const freeH = Math.floor(hd.free_minutes / 60);
      const freeM = hd.free_minutes % 60;
      const bookedH = Math.floor(hd.booked_minutes / 60);
      const bookedM = hd.booked_minutes % 60;

      const hallSection = Utils.el('div', { class: 'fs-detail-hall' },
        Utils.el('div', { class: 'fs-detail-hall-header' },
          Utils.el('span', { class: 'fs-hall-dot', style: { background: hall.color } }),
          Utils.el('strong', {}, hall.name),
          Utils.el('span', { class: 'fs-detail-time-range' },
            `${FreeSlots.minToTime(workStart)} — ${FreeSlots.minToTime(workEnd)}`,
          ),
        ),
        Utils.el('div', { class: 'fs-detail-stats' },
          Utils.el('span', { class: 'fs-detail-free' },
            `آزاد: ${Utils.fa(freeH + 'h ' + freeM + 'm')}`,
          ),
          Utils.el('span', { class: 'fs-detail-booked' },
            `رزرو: ${Utils.fa(bookedH + 'h ' + bookedM + 'm')}`,
          ),
        ),
        // Large timeline bar
        FreeSlots.buildDetailBar(hd, hall.color, workStart, workEnd),
        // Hour labels
        FreeSlots.buildHourLabels(workStart, workEnd),
        // Free slots list
        hd.free_slots.length > 0
          ? Utils.el('div', { class: 'fs-slots-list' },
            Utils.el('div', { class: 'fs-slots-title' }, 'بازه‌های آزاد:'),
            Utils.el('div', { class: 'fs-slots-chips' },
              ...hd.free_slots.map(([s, e]) => Utils.el('span', { class: 'fs-slot-chip free' },
                `${FreeSlots.minToTime(s)} تا ${FreeSlots.minToTime(e)}`,
              )),
            ),
          )
          : Utils.el('div', { class: 'fs-no-free', style: { color: 'var(--danger)', fontSize: '13px', marginTop: '8px' } },
            'هیچ ساعت آزادی در این سالن برای این روز وجود نداره.',
          ),
        // Booked slots — with customer name
        hd.booked_slots.length > 0
          ? Utils.el('div', { class: 'fs-slots-list' },
            Utils.el('div', { class: 'fs-slots-title', style: { color: 'var(--text-dim)' } }, 'رزرو شده:'),
            Utils.el('div', { class: 'fs-slots-chips' },
              ...hd.booked_slots.map(([s, e, customer]) => {
                const chip = Utils.el('span', { class: 'fs-slot-chip booked', style: { borderColor: hall.color } });
                chip.appendChild(Utils.el('span', { class: 'fs-chip-time' },
                  `${FreeSlots.minToTime(s)} — ${FreeSlots.minToTime(e)}`,
                ));
                if (customer) {
                  chip.appendChild(Utils.el('span', { class: 'fs-chip-customer' }, customer));
                }
                return chip;
              }),
            ),
          )
          : null,
      );

      body.appendChild(hallSection);
    }

    Utils.modal({ title, body, size: 'lg' });
  },

  buildDetailBar(hd, color, workStart, workEnd) {
    const workMin = workEnd - workStart;
    const segs = [
      ...hd.free_slots.map(([s, e]) => ({ s, e, type: 'free' })),
      ...hd.booked_slots.map(([s, e, customer]) => ({ s, e, type: 'booked', customer: customer || '' })),
    ].sort((a, b) => a.s - b.s);

    const bar = Utils.el('div', { class: 'fs-detail-bar' });
    for (const seg of segs) {
      const pct = ((seg.e - seg.s) / workMin * 100).toFixed(2) + '%';
      const el = Utils.el('div', {
        class: `fs-detail-seg fs-seg-${seg.type}`,
        style: { width: pct, background: seg.type === 'booked' ? color : undefined },
      });
      if (seg.type === 'booked') {
        el.addEventListener('mouseenter', e => FreeSlots.showTooltip(e, seg));
        el.addEventListener('mousemove',  e => FreeSlots.moveTooltip(e));
        el.addEventListener('mouseleave',    () => FreeSlots.hideTooltip());
      }
      bar.appendChild(el);
    }
    return bar;
  },

  buildHourLabels(workStart, workEnd) {
    const workMin = workEnd - workStart;
    const wrap = Utils.el('div', { class: 'fs-hour-labels' });

    // هر ۲ ساعت یه label به فرمت HH:00 — جلوگیری از شلوغی
    const firstHour = Math.ceil(workStart / 60);
    const lastHour  = Math.floor(workEnd / 60);
    for (let h = firstHour; h <= lastHour; h++) {
      if (h !== firstHour && h !== lastHour && h % 2 !== 0) continue;
      const min = h * 60;
      const pct = ((min - workStart) / workMin * 100).toFixed(2) + '%';
      const label = String(h).padStart(2, '0') + ':00';
      wrap.appendChild(Utils.el('span', {
        class: 'fs-hour-tick',
        style: { left: pct },
      }, label));
    }
    return wrap;
  },

  // ── Tooltip ─────────────────────────────────────────────────────────────
  _tooltip: null,

  showTooltip(e, seg) {
    if (!FreeSlots._tooltip) {
      FreeSlots._tooltip = document.createElement('div');
      FreeSlots._tooltip.className = 'fs-tooltip';
      document.body.appendChild(FreeSlots._tooltip);
    }
    const t = FreeSlots._tooltip;
    t.innerHTML =
      `<span class="tt-time">${FreeSlots.minToTime(seg.s)} — ${FreeSlots.minToTime(seg.e)}</span>` +
      `<span class="tt-customer">${seg.customer || 'بدون نام'}</span>`;
    t.style.display = 'block';
    FreeSlots.moveTooltip(e);
  },

  moveTooltip(e) {
    const t = FreeSlots._tooltip;
    if (!t || t.style.display === 'none') return;
    const tw = t.offsetWidth;
    const th = t.offsetHeight;
    let x = e.clientX - tw / 2;
    let y = e.clientY - th - 14;
    if (x < 8) x = 8;
    if (x + tw > window.innerWidth - 8) x = window.innerWidth - tw - 8;
    if (y < 8) y = e.clientY + 18;
    t.style.left = x + 'px';
    t.style.top  = y + 'px';
  },

  hideTooltip() {
    if (FreeSlots._tooltip) FreeSlots._tooltip.style.display = 'none';
  },

  minToTime(min) {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  },
};
