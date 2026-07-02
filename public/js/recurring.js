const Recurring = {
  async render(root) {
    // halls همیشه refresh کن — اسم یا رنگ ممکنه عوض شده باشه
    const h = await API.get('/halls');
    Calendar.state.halls = h.halls;
    Calendar.state.hallsById = Object.fromEntries(h.halls.map(x => [x.id, x]));

    const r = await API.get('/recurring');
    const canModify = App.user.role !== 'viewer';

    const rows = r.recurring.map(rec => {
      const validFrom = Utils.d(rec.valid_from);
      const validTo = Utils.d(rec.valid_to);
      const sh = Math.floor(rec.start_minute / 60), sm = rec.start_minute % 60;
      const eh = Math.floor(rec.end_minute / 60), em = rec.end_minute % 60;
      const time = String(sh).padStart(2, '0') + ':' + String(sm).padStart(2, '0') + ' — ' +
                   String(eh).padStart(2, '0') + ':' + String(em).padStart(2, '0');
      const hall = Calendar.state.hallsById[rec.hall_id];
      const color = hall ? hall.color : '#888';
      const sessionInfo = (rec.session_count > 1 && rec.session_duration_minutes)
        ? Utils.el('div', { class: 'text-dim', style: { fontSize: '12px' } },
            Utils.fa(rec.session_count) + ' سانس × ' + Utils.fa(rec.session_duration_minutes) + ' دقیقه')
        : null;
      return Utils.el('tr', {},
        Utils.el('td', {}, Utils.el('span', {
          class: 'badge',
          style: { background: color, color: Calendar.contrastText(color) }
        }, rec.hall_name)),
        Utils.el('td', {}, rec.customer_name, rec.organization ? Utils.el('div', { class: 'text-dim', style: { fontSize: '12px' } }, rec.organization) : null),
        Utils.el('td', {}, Utils.weekDayName(rec.day_of_week)),
        Utils.el('td', {}, Utils.fa(time), sessionInfo),
        Utils.el('td', {}, Utils.fa(Jalali.formatJalali(validFrom)) + ' تا ' + Utils.fa(Jalali.formatJalali(validTo))),
        Utils.el('td', {}, Utils.formatPrice(rec.price)),
        Utils.el('td', {}, canModify && Utils.el('div', { class: 'flex gap-2' },
          Utils.el('button', { class: 'btn sm secondary', onclick: () => Recurring.editForm(rec, root) }, 'ویرایش'),
          Utils.el('button', { class: 'btn sm danger', onclick: () => Recurring.deletePrompt(rec, root) }, 'حذف'),
        )),
      );
    });

    const newBtn = canModify ? Utils.el('button', { class: 'btn', onclick: () => Recurring.openForm(root) }, '+ رزرو دائمی جدید') : null;

    const table = r.recurring.length ?
      Utils.el('div', { class: 'table-wrap' },
        Utils.el('table', {},
          Utils.el('thead', {}, Utils.el('tr', {},
            Utils.el('th', {}, 'سالن'), Utils.el('th', {}, 'مشتری'), Utils.el('th', {}, 'روز هفته'),
            Utils.el('th', {}, 'ساعت'), Utils.el('th', {}, 'بازه اعتبار'),
            Utils.el('th', {}, 'قیمت هر جلسه'), Utils.el('th', {}, ''),
          )),
          Utils.el('tbody', {}, ...rows),
        )) :
      Utils.el('p', { class: 'text-dim text-center', style: { padding: '40px' } }, 'هنوز رزرو دائمی ثبت نشده.');

    root.replaceChildren(Utils.el('div', { class: 'page' },
      Utils.el('div', { class: 'card' },
        Utils.el('div', { class: 'card-header' },
          Utils.el('h2', {}, 'رزروهای دائمی (مثلا هر چهارشنبه ۱۶ تا ۱۷)'),
          newBtn,
        ),
        table,
      ),
    ));
  },

  async openForm(root) {
    const err = Utils.el('div', { class: 'alert error hidden' });
    const now = new Date();
    const j = Jalali.toJalali(now);
    const endJ = Jalali.toJalali(new Date(now.getFullYear() + 1, now.getMonth(), now.getDate()));

    // دریافت مدت پیش‌فرض سانس از تنظیمات
    let defaultDurMin = 90;
    try {
      const s = await API.get('/settings');
      defaultDurMin = parseInt(s.settings?.default_session_minutes) || 90;
    } catch (_) {}

    // customer picker
    const picker = Customers.picker({
      onSelect: (c) => {
        form.querySelector('[name=customer_name]').value = c.name;
        if (c.phone) form.querySelector('[name=phone]').value = c.phone;
        if (c.organization) form.querySelector('[name=organization]').value = c.organization;
      },
    });

    // پیش‌نمایش سانس‌ها
    const preview = Utils.el('div', { class: 'session-preview hidden' });

    function updatePreview() {
      const startVal = form.querySelector('[name=start_time]').value;
      const durVal = parseInt(form.querySelector('[name=session_duration_minutes]').value) || 0;
      const countVal = Math.min(Math.max(parseInt(form.querySelector('[name=session_count]').value) || 1, 1), 20);
      const st = Utils.parseTime(startVal);
      if (!st || !durVal) { preview.classList.add('hidden'); return; }
      preview.classList.remove('hidden');
      preview.replaceChildren(
        Utils.el('div', { class: 'text-dim', style: { fontSize: '12px', marginBottom: '6px' } }, 'پیش‌نمایش سانس‌ها:'),
        ...Array.from({ length: countVal }, (_, i) => {
          const s = st + i * durVal;
          const e = s + durVal;
          const sh = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
          const eh = String(Math.floor(e / 60)).padStart(2, '0') + ':' + String(e % 60).padStart(2, '0');
          return Utils.el('span', { class: 'session-preview-item' },
            Utils.el('span', { class: 'sp-num' }, Utils.fa(i + 1)),
            Utils.el('span', { class: 'sp-time' }, sh + ' — ' + eh),
          );
        }),
      );
    }

    const form = Utils.el('form', {});
    form.append(
      err,
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'سالن'),
        Utils.el('select', { name: 'hall_id', required: true },
          ...Calendar.state.halls.map(h => Utils.el('option', { value: h.id }, h.name)),
        ),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', { class: 'flex items-center gap-2' },
          Utils.el('span', {}, 'مشتری'),
          Utils.el('button', { type: 'button', class: 'btn sm secondary', style: { padding: '2px 8px', fontSize: '11px' }, onclick: () => {
            Customers.openForm(null, () => Utils.toast('مشتری ساخته شد — توی فیلد جست‌وجو نامش رو بزن', 'info'));
          }}, '+ مشتری جدید'),
        ),
        picker.wrap,
        Utils.el('div', { class: 'hint' }, 'با کد عضویت یا نام/تلفن جست‌وجو کن. این رزرو دائمی به مشتری انتخاب‌شده لینک می‌شه.'),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'نام نمایشی (اگه مشتری انتخاب شد، خودکار پر می‌شه)'),
        Utils.el('input', { name: 'customer_name', required: true, maxlength: 128 }),
      ),
      Utils.el('div', { class: 'field-row' },
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'شماره تماس'),
          Utils.el('input', { name: 'phone', maxlength: 32 }),
        ),
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'سازمان (اختیاری)'),
          Utils.el('input', { name: 'organization', maxlength: 128 }),
        ),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'روز هفته'),
        Utils.el('select', { name: 'day_of_week', required: true },
          ...Jalali.weekDayLong.map((w, i) => Utils.el('option', { value: i }, w))
        ),
      ),
      Utils.el('div', { class: 'time-pair' },
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'ساعت شروع'),
          Utils.el('input', { name: 'start_time', type: 'time', value: '16:00', required: true,
            oninput: updatePreview }),
        ),
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'مدت هر سانس (دقیقه)'),
          Utils.el('input', { name: 'session_duration_minutes', type: 'number', min: 15, max: 720,
            step: 15, value: defaultDurMin, required: true, oninput: updatePreview }),
        ),
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'تعداد سانس'),
          Utils.el('input', { name: 'session_count', type: 'number', min: 1, max: 20, value: 1,
            required: true, oninput: updatePreview }),
        ),
      ),
      preview,
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'از تاریخ (شمسی)'),
        Utils.el('div', { class: 'field-row-3' },
          Utils.el('input', { name: 'fy', type: 'number', min: 1400, max: 1500, value: j[0], required: true }),
          Utils.el('input', { name: 'fm', type: 'number', min: 1, max: 12, value: j[1], required: true }),
          Utils.el('input', { name: 'fd', type: 'number', min: 1, max: 31, value: j[2], required: true }),
        ),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'تا تاریخ (شمسی)'),
        Utils.el('div', { class: 'field-row-3' },
          Utils.el('input', { name: 'ty', type: 'number', min: 1400, max: 1500, value: endJ[0], required: true }),
          Utils.el('input', { name: 'tm', type: 'number', min: 1, max: 12, value: endJ[1], required: true }),
          Utils.el('input', { name: 'td', type: 'number', min: 1, max: 31, value: endJ[2], required: true }),
        ),
      ),
      Utils.el('div', { class: 'field-row' },
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'تعداد نفرات'),
          Utils.el('input', { name: 'attendees', type: 'number', min: 1 }),
        ),
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'قیمت هر جلسه (تومان)'),
          Utils.el('input', { name: 'price', type: 'text', class: 'price-input', placeholder: '0', value: '' }),
          Utils.el('div', { class: 'hint' }, 'سه‌رقم سه‌رقم با کاما خودکار جدا می‌شه'),
        ),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'یادداشت'),
        Utils.el('textarea', { name: 'notes', maxlength: 1000 }),
      ),
    );

    // auto-format قیمت
    form.querySelectorAll('.price-input').forEach(Utils.attachPriceFormatter);

    // پیش‌نمایش اولیه
    setTimeout(updatePreview, 0);

    const m = Utils.modal({
      title: 'رزرو دائمی جدید',
      body: form,
      footer: [
        Utils.el('button', { class: 'btn secondary', onclick: () => m.close() }, 'انصراف'),
        Utils.el('button', { class: 'btn', onclick: async (e) => {
          err.classList.add('hidden');
          const fd = new FormData(form);
          try {
            const st = Utils.parseTime(fd.get('start_time'));
            if (st === null) throw new Error('ساعت شروع اشتباه');
            const durMin = Math.min(Math.max(parseInt(fd.get('session_duration_minutes')) || defaultDurMin, 15), 720);
            const count = Math.min(Math.max(parseInt(fd.get('session_count')) || 1, 1), 20);
            const validFrom = Jalali.fromJalali(+fd.get('fy'), +fd.get('fm'), +fd.get('fd'), 0, 0);
            const validTo = Jalali.fromJalali(+fd.get('ty'), +fd.get('tm'), +fd.get('td'), 23, 59);
            const data = {
              hall_id: +fd.get('hall_id'),
              customer_id: picker.getCustomerId(),
              customer_name: fd.get('customer_name').trim(),
              phone: fd.get('phone').trim() || null,
              organization: fd.get('organization').trim() || null,
              attendees: fd.get('attendees') ? +fd.get('attendees') : null,
              price: Utils.parsePriceFromInput(fd.get('price')),
              notes: fd.get('notes').trim() || null,
              day_of_week: +fd.get('day_of_week'),
              start_minute: st,
              session_duration_minutes: durMin,
              session_count: count,
              valid_from: Utils.u(validFrom),
              valid_to: Utils.u(validTo),
            };
            e.target.disabled = true; e.target.textContent = 'در حال ذخیره...';
            const r = await API.post('/recurring', data);
            Utils.toast(`${Utils.fa(r.instances_created)} رزرو ساخته شد`, 'success');
            m.close();
            Recurring.render(root);
          } catch (er) {
            err.textContent = er.message;
            if (er.body?.conflicts) {
              err.append(Utils.el('div', { class: 'mt-2', style: { fontSize: '12px' } },
                ...er.body.conflicts.slice(0, 5).map(c => Utils.el('div', {}, `• تاریخ ${Utils.fa(Jalali.formatJalali(Utils.d(c.instance.start_at)))} با ${c.conflicts[0].customer_name}`))));
            }
            err.classList.remove('hidden');
            e.target.disabled = false; e.target.textContent = 'ایجاد';
          }
        }}, 'ایجاد'),
      ],
      size: 'lg',
    });
  },

  async editForm(rec, root) {
    const err = Utils.el('div', { class: 'alert error hidden' });

    // convert start_minute to HH:MM
    const sh = String(Math.floor(rec.start_minute / 60)).padStart(2, '0');
    const sm2 = String(rec.start_minute % 60).padStart(2, '0');
    const startTimeVal = `${sh}:${sm2}`;

    // مدت هر سانس
    const sessionDur = rec.session_duration_minutes ||
      Math.round((rec.end_minute - rec.start_minute) / Math.max(rec.session_count || 1, 1));

    // تبدیل valid_from/to به شمسی
    const fromJ = Jalali.toJalali(Utils.d(rec.valid_from));
    const toJ   = Jalali.toJalali(Utils.d(rec.valid_to));

    // customer picker با مقدار اولیه
    const initialCustomer = rec.customer_id
      ? { id: rec.customer_id, name: rec.customer_name, code: rec.customer_code, phone: rec.phone }
      : null;
    const picker = Customers.picker({
      initial: initialCustomer,
      onSelect: (c) => {
        form.querySelector('[name=customer_name]').value = c.name;
        if (c.phone) form.querySelector('[name=phone]').value = c.phone;
        if (c.organization) form.querySelector('[name=organization]').value = c.organization;
      },
    });

    const preview = Utils.el('div', { class: 'session-preview hidden' });

    function updatePreview() {
      const startVal = form.querySelector('[name=start_time]').value;
      const durVal = parseInt(form.querySelector('[name=session_duration_minutes]').value) || 0;
      const countVal = Math.min(Math.max(parseInt(form.querySelector('[name=session_count]').value) || 1, 1), 20);
      const st = Utils.parseTime(startVal);
      if (!st || !durVal) { preview.classList.add('hidden'); return; }
      preview.classList.remove('hidden');
      preview.replaceChildren(
        Utils.el('div', { class: 'text-dim', style: { fontSize: '12px', marginBottom: '6px' } }, 'پیش‌نمایش سانس‌ها:'),
        ...Array.from({ length: countVal }, (_, i) => {
          const s = st + i * durVal;
          const e = s + durVal;
          const sStr = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
          const eStr = String(Math.floor(e / 60)).padStart(2, '0') + ':' + String(e % 60).padStart(2, '0');
          return Utils.el('span', { class: 'session-preview-item' },
            Utils.el('span', { class: 'sp-num' }, Utils.fa(i + 1)),
            Utils.el('span', { class: 'sp-time' }, sStr + ' — ' + eStr),
          );
        }),
      );
    }

    const form = Utils.el('form', {});
    form.append(
      err,
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'سالن'),
        Utils.el('select', { name: 'hall_id', required: true },
          ...Calendar.state.halls.map(h => Utils.el('option', { value: h.id, selected: h.id === rec.hall_id }, h.name)),
        ),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', { class: 'flex items-center gap-2' },
          Utils.el('span', {}, 'مشتری'),
          Utils.el('button', { type: 'button', class: 'btn sm secondary', style: { padding: '2px 8px', fontSize: '11px' }, onclick: () => {
            Customers.openForm(null, () => Utils.toast('مشتری ساخته شد — توی فیلد جست‌وجو نامش رو بزن', 'info'));
          }}, '+ مشتری جدید'),
        ),
        picker.wrap,
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'نام نمایشی'),
        Utils.el('input', { name: 'customer_name', required: true, maxlength: 128, value: rec.customer_name }),
      ),
      Utils.el('div', { class: 'field-row' },
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'شماره تماس'),
          Utils.el('input', { name: 'phone', maxlength: 32, value: rec.phone || '' }),
        ),
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'سازمان (اختیاری)'),
          Utils.el('input', { name: 'organization', maxlength: 128, value: rec.organization || '' }),
        ),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'روز هفته'),
        Utils.el('select', { name: 'day_of_week', required: true },
          ...Jalali.weekDayLong.map((w, i) => Utils.el('option', { value: i, selected: i === rec.day_of_week }, w))
        ),
      ),
      Utils.el('div', { class: 'time-pair' },
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'ساعت شروع'),
          Utils.el('input', { name: 'start_time', type: 'time', value: startTimeVal, required: true, oninput: updatePreview }),
        ),
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'مدت هر سانس (دقیقه)'),
          Utils.el('input', { name: 'session_duration_minutes', type: 'number', min: 15, max: 720,
            step: 15, value: sessionDur, required: true, oninput: updatePreview }),
        ),
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'تعداد سانس'),
          Utils.el('input', { name: 'session_count', type: 'number', min: 1, max: 20, value: rec.session_count || 1,
            required: true, oninput: updatePreview }),
        ),
      ),
      preview,
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'از تاریخ (شمسی)'),
        Utils.el('div', { class: 'field-row-3' },
          Utils.el('input', { name: 'fy', type: 'number', min: 1400, max: 1500, value: fromJ[0], required: true }),
          Utils.el('input', { name: 'fm', type: 'number', min: 1, max: 12, value: fromJ[1], required: true }),
          Utils.el('input', { name: 'fd', type: 'number', min: 1, max: 31, value: fromJ[2], required: true }),
        ),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'تا تاریخ (شمسی)'),
        Utils.el('div', { class: 'field-row-3' },
          Utils.el('input', { name: 'ty', type: 'number', min: 1400, max: 1500, value: toJ[0], required: true }),
          Utils.el('input', { name: 'tm', type: 'number', min: 1, max: 12, value: toJ[1], required: true }),
          Utils.el('input', { name: 'td', type: 'number', min: 1, max: 31, value: toJ[2], required: true }),
        ),
      ),
      Utils.el('div', { class: 'field-row' },
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'تعداد نفرات'),
          Utils.el('input', { name: 'attendees', type: 'number', min: 1, value: rec.attendees || '' }),
        ),
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'قیمت هر جلسه (تومان)'),
          Utils.el('input', { name: 'price', type: 'text', class: 'price-input', value: rec.price ? String(rec.price) : '' }),
          Utils.el('div', { class: 'hint' }, 'سه‌رقم سه‌رقم با کاما خودکار جدا می‌شه'),
        ),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'یادداشت'),
        Utils.el('textarea', { name: 'notes', maxlength: 1000 }, rec.notes || ''),
      ),
      Utils.el('div', { class: 'alert', style: { background: 'rgba(251,191,36,.12)', borderColor: 'rgba(251,191,36,.4)', color: 'var(--warning)', fontSize: '13px' } },
        'جلسات گذشته تغییر نمی‌کنن — فقط جلسات آینده بازسازی می‌شن.',
      ),
    );

    form.querySelectorAll('.price-input').forEach(Utils.attachPriceFormatter);
    setTimeout(updatePreview, 0);

    const m = Utils.modal({
      title: 'ویرایش رزرو دائمی',
      body: form,
      footer: [
        Utils.el('button', { class: 'btn secondary', onclick: () => m.close() }, 'انصراف'),
        Utils.el('button', { class: 'btn', onclick: async (e) => {
          err.classList.add('hidden');
          const fd = new FormData(form);
          try {
            const st = Utils.parseTime(fd.get('start_time'));
            if (st === null) throw new Error('ساعت شروع اشتباه');
            const durMin = Math.min(Math.max(parseInt(fd.get('session_duration_minutes')) || sessionDur, 15), 720);
            const count = Math.min(Math.max(parseInt(fd.get('session_count')) || 1, 1), 20);
            const validFrom = Jalali.fromJalali(+fd.get('fy'), +fd.get('fm'), +fd.get('fd'), 0, 0);
            const validTo = Jalali.fromJalali(+fd.get('ty'), +fd.get('tm'), +fd.get('td'), 23, 59);
            const data = {
              hall_id: +fd.get('hall_id'),
              customer_id: picker.getCustomerId(),
              customer_name: fd.get('customer_name').trim(),
              phone: fd.get('phone').trim() || null,
              organization: fd.get('organization').trim() || null,
              attendees: fd.get('attendees') ? +fd.get('attendees') : null,
              price: Utils.parsePriceFromInput(fd.get('price')),
              notes: fd.get('notes').trim() || null,
              day_of_week: +fd.get('day_of_week'),
              start_minute: st,
              session_duration_minutes: durMin,
              session_count: count,
              valid_from: Utils.u(validFrom),
              valid_to: Utils.u(validTo),
            };
            e.target.disabled = true; e.target.textContent = 'در حال ذخیره...';
            const r = await API.put('/recurring/' + rec.id, data);
            Utils.toast(`${Utils.fa(r.instances_updated)} جلسه آینده بازسازی شد`, 'success');
            m.close();
            Recurring.render(root);
          } catch (er) {
            err.textContent = er.message;
            if (er.body?.conflicts) {
              err.append(Utils.el('div', { class: 'mt-2', style: { fontSize: '12px' } },
                ...er.body.conflicts.slice(0, 5).map(c => Utils.el('div', {}, `• تاریخ ${Utils.fa(Jalali.formatJalali(Utils.d(c.instance.start_at)))} با ${c.conflicts[0].customer_name}`))));
            }
            err.classList.remove('hidden');
            e.target.disabled = false; e.target.textContent = 'ذخیره';
          }
        }}, 'ذخیره'),
      ],
      size: 'lg',
    });
  },

  async deletePrompt(rec, root) {
    const futureOnly = Utils.el('input', { type: 'checkbox', checked: true });
    const body = Utils.el('div', {},
      Utils.el('p', {}, `رزرو دائمی ${rec.customer_name} (${rec.hall_name} - ${Utils.weekDayName(rec.day_of_week)}) حذف بشه؟`),
      Utils.el('label', { class: 'flex items-center gap-2 mt-4' },
        futureOnly, Utils.el('span', {}, 'فقط جلسات آینده حذف بشن (تاریخچه باقی بمونه)'),
      ),
    );
    const m = Utils.modal({
      title: 'حذف رزرو دائمی',
      body,
      footer: [
        Utils.el('button', { class: 'btn secondary', onclick: () => m.close() }, 'انصراف'),
        Utils.el('button', { class: 'btn danger', onclick: async () => {
          try {
            const r = await API.del('/recurring/' + rec.id + (futureOnly.checked ? '?future_only=1' : ''));
            Utils.toast(`${Utils.fa(r.removed_instances)} جلسه حذف شد`, 'success');
            m.close();
            Recurring.render(root);
          } catch (e) { Utils.toast(e.message, 'error'); }
        }}, 'حذف'),
      ],
    });
  },
};
