const Customers = {
  state: { q: '', includeInactive: false },

  async render(root) {
    const params = new URLSearchParams();
    if (Customers.state.q) params.set('q', Customers.state.q);
    if (Customers.state.includeInactive) params.set('includeInactive', '1');
    const r = await API.get('/customers?' + params.toString());
    const canModify = App.user.role !== 'viewer';
    const isAdmin = App.user.role === 'admin';

    const searchInput = Utils.el('input', {
      placeholder: 'جست‌وجو: کد عضویت، نام، تلفن، سازمان',
      value: Customers.state.q,
      style: { flex: '1', minWidth: '240px' },
      oninput: (e) => { Customers.state.q = e.target.value; clearTimeout(Customers._t); Customers._t = setTimeout(() => Customers.render(root), 300); },
    });

    const inactiveToggle = isAdmin ? Utils.el('label', { class: 'flex items-center gap-2', style: { fontSize: '13px', color: 'var(--text-dim)' } },
      Utils.el('input', { type: 'checkbox', checked: Customers.state.includeInactive,
        onchange: (e) => { Customers.state.includeInactive = e.target.checked; Customers.render(root); } }),
      'شامل غیرفعال‌ها',
    ) : null;

    const newBtn = canModify ? Utils.el('button', { class: 'btn', onclick: () => Customers.openForm(null, () => Customers.render(root)) }, '+ مشتری جدید') : null;

    const rows = r.customers.map(c => Utils.el('tr', {},
      Utils.el('td', {}, Utils.el('code', { style: { fontFamily: 'monospace', fontWeight: 'bold' } }, Utils.fa(c.code))),
      Utils.el('td', {}, c.name),
      Utils.el('td', {}, c.phone ? Utils.fa(c.phone) : '—'),
      Utils.el('td', {}, c.organization || '—'),
      Utils.el('td', {}, c.active
        ? Utils.el('span', { class: 'text-success' }, 'فعال')
        : Utils.el('span', { class: 'text-danger' }, 'غیرفعال')),
      Utils.el('td', {}, Utils.el('div', { class: 'flex gap-2' },
        Utils.el('button', { class: 'btn sm secondary', onclick: () => Customers.openDetail(c.id, root) }, 'جزئیات'),
        canModify ? Utils.el('button', { class: 'btn sm secondary', onclick: () => Customers.openForm(c, () => Customers.render(root)) }, 'ویرایش') : null,
        isAdmin && c.active ? Utils.el('button', { class: 'btn sm danger', onclick: async () => {
          if (!await Utils.confirm(`مشتری «${c.name}» (کد ${c.code}) غیرفعال بشه؟ رزروهای قدیمی دست‌نخورده می‌مونن.`)) return;
          try { await API.del('/customers/' + c.id); Utils.toast('غیرفعال شد', 'success'); Customers.render(root); }
          catch (e) { Utils.toast(e.message, 'error'); }
        }}, 'غیرفعال') : null,
      )),
    ));

    const tbl = r.customers.length ?
      Utils.el('div', { class: 'table-wrap' },
        Utils.el('table', {},
          Utils.el('thead', {}, Utils.el('tr', {},
            Utils.el('th', {}, 'کد عضویت'),
            Utils.el('th', {}, 'نام'),
            Utils.el('th', {}, 'تلفن'),
            Utils.el('th', {}, 'سازمان'),
            Utils.el('th', {}, 'وضعیت'),
            Utils.el('th', {}, ''),
          )),
          Utils.el('tbody', {}, ...rows),
        )) :
      Utils.el('p', { class: 'text-dim text-center', style: { padding: '40px' } }, 'هیچ مشتری‌ای پیدا نشد.');

    root.replaceChildren(Utils.el('div', { class: 'page' },
      Utils.el('div', { class: 'card' },
        Utils.el('div', { class: 'card-header' },
          Utils.el('h2', {}, `مشتری‌ها (${Utils.fa(r.total)})`),
          Utils.el('div', { class: 'flex gap-2 items-center', style: { flex: '1', justifyContent: 'flex-end' } },
            searchInput,
            inactiveToggle,
            newBtn,
          ),
        ),
        tbl,
      ),
    ));
  },

  openForm(customer, onSaved) {
    const isEdit = !!customer;
    const err = Utils.el('div', { class: 'alert error hidden' });
    const form = Utils.el('form', {});
    form.append(
      err,
      isEdit ? Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'کد عضویت'),
        Utils.el('input', { value: Utils.fa(customer.code), disabled: true, style: { fontFamily: 'monospace', fontWeight: 'bold' } }),
        Utils.el('div', { class: 'hint' }, 'کد عضویت بعد از ساخت قابل تغییر نیست'),
      ) : Utils.el('div', { class: 'alert', style: { background: 'rgba(91,157,255,.1)', color: 'var(--accent)', padding: '8px 12px', borderRadius: '8px', fontSize: '13px' } },
        'یک کد عضویت ۶ رقمی منحصربه‌فرد خودکار به این مشتری اختصاص داده می‌شه'),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'نام مشتری'),
        Utils.el('input', { name: 'name', required: true, maxlength: 128, value: customer?.name || '', placeholder: 'مثلا: آقای قادری' }),
      ),
      Utils.el('div', { class: 'field-row' },
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'شماره تماس'),
          Utils.el('input', { name: 'phone', maxlength: 32, value: customer?.phone || '', placeholder: '09…' }),
        ),
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'سازمان / مجموعه (اختیاری)'),
          Utils.el('input', { name: 'organization', maxlength: 128, value: customer?.organization || '' }),
        ),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'یادداشت (اختیاری)'),
        Utils.el('textarea', { name: 'notes', maxlength: 1000 }, customer?.notes || ''),
      ),
    );

    const m = Utils.modal({
      title: isEdit ? `ویرایش مشتری (کد ${Utils.fa(customer.code)})` : 'مشتری جدید',
      body: form,
      footer: [
        Utils.el('button', { class: 'btn secondary', onclick: () => m.close() }, 'انصراف'),
        Utils.el('button', { class: 'btn', onclick: async () => {
          err.classList.add('hidden');
          const fd = new FormData(form);
          const data = {
            name: fd.get('name').trim(),
            phone: fd.get('phone').trim() || null,
            organization: fd.get('organization').trim() || null,
            notes: fd.get('notes').trim() || null,
          };
          try {
            const res = isEdit
              ? await API.patch('/customers/' + customer.id, data)
              : await API.post('/customers', data);
            Utils.toast(isEdit ? 'ویرایش شد' : `مشتری ساخته شد. کد عضویت: ${Utils.fa(res.code)}`, 'success');
            m.close();
            onSaved && onSaved();
          } catch (er) {
            err.textContent = er.message;
            err.classList.remove('hidden');
          }
        }}, isEdit ? 'ذخیره' : 'ایجاد و گرفتن کد'),
      ],
    });
  },

  async openDetail(id, root) {
    const r = await API.get('/customers/' + id);
    const c = r.customer;
    const body = Utils.el('div', {},
      Utils.el('div', { class: 'stats', style: { marginBottom: '16px' } },
        Utils.el('div', { class: 'stat-card' },
          Utils.el('div', { class: 'label' }, 'کد عضویت'),
          Utils.el('div', { class: 'value', style: { fontFamily: 'monospace' } }, Utils.fa(c.code)),
        ),
        Utils.el('div', { class: 'stat-card' },
          Utils.el('div', { class: 'label' }, 'تعداد رزرو'),
          Utils.el('div', { class: 'value' }, Utils.fa(r.stats.total_bookings)),
        ),
        Utils.el('div', { class: 'stat-card' },
          Utils.el('div', { class: 'label' }, 'مجموع پرداختی'),
          Utils.el('div', { class: 'value' }, Utils.fa(Utils.formatPrice(r.stats.total_revenue))),
        ),
      ),
      Utils.el('div', { class: 'field-row' },
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'نام'),
          Utils.el('div', {}, c.name),
        ),
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'تلفن'),
          Utils.el('div', {}, c.phone ? Utils.fa(c.phone) : '—'),
        ),
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'سازمان'),
          Utils.el('div', {}, c.organization || '—'),
        ),
      ),
      c.notes ? Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'یادداشت'),
        Utils.el('div', { style: { whiteSpace: 'pre-wrap' } }, c.notes),
      ) : null,
      r.recurring.length ? Utils.el('div', { style: { marginTop: '20px' } },
        Utils.el('h3', {}, 'رزروهای دائمی فعال'),
        Utils.el('div', { class: 'table-wrap' },
          Utils.el('table', {},
            Utils.el('thead', {}, Utils.el('tr', {},
              Utils.el('th', {}, 'سالن'), Utils.el('th', {}, 'روز'), Utils.el('th', {}, 'ساعت'), Utils.el('th', {}, 'قیمت'),
            )),
            Utils.el('tbody', {}, ...r.recurring.map(rec => {
              const sh = Math.floor(rec.start_minute / 60), sm = rec.start_minute % 60;
              const eh = Math.floor(rec.end_minute / 60), em = rec.end_minute % 60;
              const time = String(sh).padStart(2,'0')+':'+String(sm).padStart(2,'0')+' - '+String(eh).padStart(2,'0')+':'+String(em).padStart(2,'0');
              return Utils.el('tr', {},
                Utils.el('td', {}, Utils.el('span', { class: 'badge', style: { background: rec.hall_color, color: Calendar.contrastText(rec.hall_color) } }, rec.hall_name)),
                Utils.el('td', {}, Utils.weekDayName(rec.day_of_week)),
                Utils.el('td', {}, Utils.fa(time)),
                Utils.el('td', {}, Utils.formatPrice(rec.price)),
              );
            })),
          ),
        ),
      ) : null,
      r.bookings.length ? Utils.el('div', { style: { marginTop: '20px' } },
        Utils.el('h3', {}, `آخرین رزروها (${Utils.fa(r.bookings.length)} مورد)`),
        Utils.el('div', { class: 'table-wrap' },
          Utils.el('table', {},
            Utils.el('thead', {}, Utils.el('tr', {},
              Utils.el('th', {}, 'سالن'), Utils.el('th', {}, 'تاریخ'), Utils.el('th', {}, 'ساعت'), Utils.el('th', {}, 'قیمت'), Utils.el('th', {}, 'نوع'),
            )),
            Utils.el('tbody', {}, ...r.bookings.slice(0, 20).map(b => Utils.el('tr', {},
              Utils.el('td', {}, Utils.el('span', { class: 'badge', style: { background: b.hall_color, color: Calendar.contrastText(b.hall_color) } }, b.hall_name)),
              Utils.el('td', {}, Utils.fa(Jalali.formatJalali(Utils.d(b.start_at)))),
              Utils.el('td', {}, Utils.fa(Jalali.formatTime(Utils.d(b.start_at)) + ' - ' + Jalali.formatTime(Utils.d(b.end_at)))),
              Utils.el('td', {}, Utils.formatPrice(b.price)),
              Utils.el('td', {}, b.recurring_id ? Utils.el('span', { class: 'badge recurring' }, 'دائمی') : '—'),
            ))),
          ),
        ),
      ) : null,
    );

    const m = Utils.modal({
      title: `جزئیات مشتری: ${c.name}`,
      body,
      footer: [Utils.el('button', { class: 'btn secondary', onclick: () => m.close() }, 'بستن')],
      size: 'lg',
    });
  },

  // widget قابل reuse: یه customer-picker که در فرم‌های رزرو استفاده میشه
  // hiddenIdInput: یه input مخفی که customer_id رو نگه می‌داره
  // برمی‌گردونه: یه div که شامل input search و list pop-up هست
  picker({ initial = null, onSelect = null }) {
    const hiddenIdInput = Utils.el('input', { type: 'hidden', name: 'customer_id', value: initial?.id || '' });
    const searchInput = Utils.el('input', {
      type: 'text',
      placeholder: 'کد، نام، تلفن، سازمان…',
      value: initial ? `${initial.name} (${Utils.fa(initial.code)})` : '',
      autocomplete: 'off',
    });
    const status = Utils.el('div', { style: { fontSize: '11px', color: 'var(--text-dim)', marginTop: '4px' } });
    const dropdown = Utils.el('div', {
      class: 'customer-picker-dropdown',
      style: { position: 'absolute', zIndex: '100', background: 'var(--bg-elev)', border: '1px solid var(--border)', borderRadius: '8px', boxShadow: '0 4px 12px rgba(0,0,0,.15)', maxHeight: '280px', overflowY: 'auto', display: 'none', minWidth: '100%' },
    });

    const wrap = Utils.el('div', { class: 'customer-picker', style: { position: 'relative' } },
      searchInput, hiddenIdInput, dropdown, status,
    );

    let timer = null, lastResults = [];

    const renderResults = (results) => {
      lastResults = results;
      dropdown.innerHTML = '';
      if (!results.length) {
        dropdown.appendChild(Utils.el('div', { style: { padding: '12px', color: 'var(--text-dim)', fontSize: '13px' } }, 'نتیجه‌ای پیدا نشد'));
      } else {
        results.forEach(c => {
          const item = Utils.el('div', {
            class: 'picker-item',
            style: { padding: '10px 12px', cursor: 'pointer', borderBottom: '1px solid var(--border)' },
            onclick: () => selectCustomer(c),
            onmouseenter: (e) => e.target.style.background = 'var(--bg-elev-2)',
            onmouseleave: (e) => e.target.style.background = '',
          },
            Utils.el('div', { style: { fontWeight: '500' } },
              c.name,
              Utils.el('span', { style: { fontFamily: 'monospace', fontSize: '11px', color: 'var(--text-dim)', marginRight: '8px' } }, 'کد ' + Utils.fa(c.code))
            ),
            Utils.el('div', { style: { fontSize: '11px', color: 'var(--text-dim)' } },
              [c.phone ? Utils.fa(c.phone) : null, c.organization].filter(Boolean).join(' • ') || ' '),
          );
          dropdown.appendChild(item);
        });
      }
      dropdown.style.display = 'block';
    };

    const selectCustomer = (c) => {
      hiddenIdInput.value = c.id;
      searchInput.value = `${c.name} (${Utils.fa(c.code)})`;
      searchInput.dataset.selectedId = c.id;
      dropdown.style.display = 'none';
      status.textContent = `✓ مشتری: ${c.name} — کد ${Utils.fa(c.code)}` + (c.phone ? ` — ${Utils.fa(c.phone)}` : '');
      status.style.color = 'var(--success)';
      onSelect && onSelect(c);
    };

    searchInput.addEventListener('input', () => {
      hiddenIdInput.value = '';
      searchInput.dataset.selectedId = '';
      status.textContent = '';
      const q = searchInput.value.trim();
      if (q.length < 1) { dropdown.style.display = 'none'; return; }
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          const r = await API.get('/customers/search?q=' + encodeURIComponent(q));
          renderResults(r.customers);
        } catch {}
      }, 250);
    });

    searchInput.addEventListener('focus', () => {
      if (lastResults.length && !hiddenIdInput.value) dropdown.style.display = 'block';
    });

    // close on outside click
    document.addEventListener('mousedown', (e) => {
      if (!wrap.contains(e.target)) dropdown.style.display = 'none';
    });

    return {
      wrap,
      getCustomerId: () => hiddenIdInput.value ? parseInt(hiddenIdInput.value, 10) : null,
      getSearchText: () => searchInput.value,
      clear: () => {
        searchInput.value = '';
        hiddenIdInput.value = '';
        status.textContent = '';
        dropdown.style.display = 'none';
      },
    };
  },
};
