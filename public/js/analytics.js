const Analytics = {
  async render(root) {
    const [summary, dow, hour, monthly, top, occ] = await Promise.all([
      API.get('/analytics/summary'),
      API.get('/analytics/by-day-of-week?days=180'),
      API.get('/analytics/by-hour?days=90'),
      API.get('/analytics/monthly?months=6'),
      API.get('/analytics/top-customers?days=180&limit=10'),
      API.get('/analytics/occupancy'),
    ]);

    const monthLabel = summary.month_label || '';

    const page = Utils.el('div', { class: 'page' },
      Utils.el('h2', { style: { margin: '0 0 16px' } }, 'تحلیل و آمار'),

      // KPI cards
      Utils.el('div', { class: 'stats' },
        Utils.el('div', { class: 'stat-card' },
          Utils.el('div', { class: 'label' }, 'رزرو ' + monthLabel),
          Utils.el('div', { class: 'value' }, Utils.fa(summary.total_bookings)),
        ),
        Utils.el('div', { class: 'stat-card' },
          Utils.el('div', { class: 'label' }, 'درآمد ' + monthLabel),
          Utils.el('div', { class: 'value' }, Utils.formatPrice(summary.total_revenue)),
        ),
        Utils.el('div', { class: 'stat-card' },
          Utils.el('div', { class: 'label' }, 'رزرو در آینده'),
          Utils.el('div', { class: 'value' }, Utils.fa(summary.upcoming_bookings)),
        ),
        ...occ.by_hall.map(h => Utils.el('div', { class: 'stat-card' },
          Utils.el('div', { class: 'label' },
            Utils.el('span', { style: { display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%', background: h.color, marginLeft: '6px', verticalAlign: 'middle' } }),
            'ضریب اشغال ' + h.name + ' (' + monthLabel + ')',
          ),
          Utils.el('div', { class: 'value', style: { color: h.color } }, Utils.fa(h.occupancy_percent) + '٪'),
        )),
      ),

      // charts
      Utils.el('div', { class: 'chart-grid' },
        Analytics.barCard('الگوی روزهای هفته',
          dow.by_day_of_week.map(r => ({ label: Jalali.weekDayLong[r.dow], value: r.bookings })),
          { unit: 'رزرو' }),
        Analytics.barCard('الگوی ساعات روز',
          hour.by_hour.filter(r => r.hour >= 6 && r.hour <= 23).map(r => ({ label: String(r.hour).padStart(2, '0'), value: r.bookings })),
          { unit: 'رزرو', narrow: true }),
        Analytics.barCard('درآمد ماهانه (شمسی)',
          monthly.monthly.map(r => ({ label: r.label || r.ym, value: r.revenue })),
          { unit: 'تومان', format: 'price' }),
        Analytics.barCard('ساعت اشغال هر سالن (' + monthLabel + ')',
          summary.by_hall.map(h => ({ label: h.name, value: Math.round(h.hours), color: h.color })),
          { unit: 'ساعت' }),
      ),

      // top customers
      Utils.el('div', { class: 'card' },
        Utils.el('div', { class: 'card-header' },
          Utils.el('h2', {}, 'پُررزروترین مشتریان'),
        ),
        top.top_customers.length ? Utils.el('div', { class: 'table-wrap' },
          Utils.el('table', {},
            Utils.el('thead', {}, Utils.el('tr', {},
              Utils.el('th', {}, '#'), Utils.el('th', {}, 'مشتری'),
              Utils.el('th', {}, 'سازمان'), Utils.el('th', {}, 'تعداد رزرو'),
              Utils.el('th', {}, 'مجموع درآمد'),
            )),
            Utils.el('tbody', {}, ...top.top_customers.map((c, i) =>
              Utils.el('tr', {},
                Utils.el('td', {}, Utils.fa(i + 1)),
                Utils.el('td', {}, c.customer_name),
                Utils.el('td', {}, c.organization || '—'),
                Utils.el('td', {}, Utils.fa(c.bookings)),
                Utils.el('td', {}, Utils.formatPrice(c.revenue)),
              )
            )),
          )
        ) : Utils.el('p', { class: 'text-dim text-center' }, 'هنوز دیتایی ثبت نشده.'),
      ),
    );

    root.replaceChildren(page);
  },

  barCard(title, points, { unit = '', format = 'num', narrow = false } = {}) {
    const max = Math.max(1, ...points.map(p => p.value));
    return Utils.el('div', { class: 'chart-card' },
      Utils.el('h3', {}, title),
      Utils.el('div', { class: 'bar-chart-wrap' },
        Utils.el('div', { class: 'bar-chart' },
          ...points.map(p => Utils.el('div', {
            class: 'bar',
            style: { height: (Math.max(p.value, 0) / max * 100) + '%', background: p.color || undefined },
            title: `${p.label}: ${format === 'price' ? Utils.formatPrice(p.value) : Utils.fa(p.value)} ${unit}`,
          },
            !narrow && Utils.el('span', { class: 'v' }, format === 'price' ? Utils.fa(Math.round(p.value / 1000)) + 'هـ' : Utils.fa(p.value)),
            Utils.el('span', { class: 'l' }, p.label),
          )),
        ),
      ),
    );
  },
};
