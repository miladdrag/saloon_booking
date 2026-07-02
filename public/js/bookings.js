const Bookings = {
  async openForm(opts, onSaved) {
    const { booking = null, defaultDate = null } = opts || {};
    if (!Calendar.state.halls.length) {
      const h = await API.get('/halls'); Calendar.state.halls = h.halls;
    }

    const isEdit = !!booking;
    const defaultSessionMin = parseInt(await API.get('/settings').then(r => r.settings?.default_session_minutes || '90').catch(() => '90'), 10) || 90;

    const start = booking ? Utils.d(booking.start_at)
      : (defaultDate ? new Date(defaultDate.getFullYear(), defaultDate.getMonth(), defaultDate.getDate(), 9, 0) : new Date());
    const end = booking ? Utils.d(booking.end_at) : new Date(start.getTime() + defaultSessionMin * 60 * 1000);

    const j = Jalali.toJalali(start);

    const err = Utils.el('div', { class: 'alert error hidden' });
    const conflictInfo = Utils.el('div', { class: 'alert warning hidden' });

    const initialCustomer = booking?.customer_id
      ? { id: booking.customer_id, code: booking.customer_code || '', name: booking.customer_name, phone: booking.phone, organization: booking.organization }
      : null;
    const picker = Customers.picker({
      initial: initialCustomer,
      onSelect: (c) => {
        form.querySelector('[name=customer_name]').value = c.name;
        if (c.phone) form.querySelector('[name=phone]').value = c.phone;
        if (c.organization) form.querySelector('[name=organization]').value = c.organization;
      },
    });

    // ─── پیش‌نمایش سانس‌ها (فقط در حالت ایجاد) ──────────────────────
    const previewEl = Utils.el('div', { class: 'session-preview' });

    function updatePreview() {
      const fd = new FormData(form);
      const jy = parseInt(fd.get('jy'), 10), jm = parseInt(fd.get('jm'), 10), jd = parseInt(fd.get('jd'), 10);
      const st = Utils.parseTime(fd.get('start_time'));
      const dur = parseInt(fd.get('session_duration') || defaultSessionMin, 10);
      const cnt = Math.max(1, Math.min(20, parseInt(fd.get('session_count') || '1', 10)));
      if (!st || !dur || isNaN(jy) || isNaN(jm) || isNaN(jd)) { previewEl.innerHTML = ''; return; }

      const lines = [];
      for (let i = 0; i < cnt; i++) {
        const startMin = st + i * dur;
        const endMin   = startMin + dur;
        const sH = String(Math.floor(startMin / 60)).padStart(2, '0') + ':' + String(startMin % 60).padStart(2, '0');
        const eH = String(Math.floor(endMin / 60)).padStart(2, '0') + ':' + String(endMin % 60).padStart(2, '0');
        lines.push(Utils.el('div', { class: 'session-preview-item' },
          Utils.el('span', { class: 'sp-num' }, Utils.fa(i + 1)),
          Utils.el('span', { class: 'sp-time' }, `${sH} — ${eH}`),
        ));
      }
      previewEl.replaceChildren(...lines);
    }

    // ─── فیلدهای زمانی (ویرایش: شروع+پایان / ایجاد: شروع+مدت+تعداد) ──
    const timeFields = isEdit
      ? Utils.el('div', { class: 'time-pair' },
          Utils.el('div', { class: 'field' },
            Utils.el('label', {}, 'ساعت شروع'),
            Utils.el('input', { name: 'start_time', type: 'time', value: Jalali.formatTime(start), required: true }),
          ),
          Utils.el('div', { class: 'field' },
            Utils.el('label', {}, 'ساعت پایان'),
            Utils.el('input', { name: 'end_time', type: 'time', value: Jalali.formatTime(end), required: true }),
          ),
        )
      : Utils.el('div', {},
          Utils.el('div', { class: 'field-row' },
            Utils.el('div', { class: 'field' },
              Utils.el('label', {}, 'ساعت شروع'),
              Utils.el('input', { name: 'start_time', type: 'time', value: Jalali.formatTime(start), required: true }),
            ),
            Utils.el('div', { class: 'field' },
              Utils.el('label', {}, 'مدت هر سانس (دقیقه)'),
              Utils.el('input', { name: 'session_duration', type: 'number', min: 15, max: 720, step: 15, value: defaultSessionMin }),
            ),
            Utils.el('div', { class: 'field' },
              Utils.el('label', {}, 'تعداد سانس'),
              Utils.el('input', { name: 'session_count', type: 'number', min: 1, max: 20, value: 1 }),
            ),
          ),
          previewEl,
        );

    const form = Utils.el('form', {});
    form.append(
      err,
      conflictInfo,
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'سالن'),
        Utils.el('select', { name: 'hall_id', required: true },
          ...Calendar.state.halls.map(h => Utils.el('option', {
            value: h.id, selected: booking ? booking.hall_id === h.id : false
          }, h.name))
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
        Utils.el('div', { class: 'hint' }, 'با کد عضویت، نام، تلفن یا سازمان جست‌وجو کن. اگه مشتری انتخاب نکنی، فقط با نام آزاد ذخیره می‌شه.'),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'نام نمایشی'),
        Utils.el('input', { name: 'customer_name', required: true, maxlength: 128, value: booking?.customer_name || '' }),
      ),
      Utils.el('div', { class: 'field-row' },
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'شماره تماس'),
          Utils.el('input', { name: 'phone', maxlength: 32, value: booking?.phone || '' }),
        ),
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'سازمان (اختیاری)'),
          Utils.el('input', { name: 'organization', maxlength: 128, value: booking?.organization || '' }),
        ),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'تاریخ (شمسی)'),
        Utils.el('div', { class: 'field-row-3' },
          Utils.el('input', { name: 'jy', type: 'number', min: 1400, max: 1500, value: j[0], required: true, placeholder: 'سال' }),
          Utils.el('input', { name: 'jm', type: 'number', min: 1, max: 12, value: j[1], required: true, placeholder: 'ماه' }),
          Utils.el('input', { name: 'jd', type: 'number', min: 1, max: 31, value: j[2], required: true, placeholder: 'روز' }),
        ),
      ),
      timeFields,
      Utils.el('div', { class: 'field-row' },
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'تعداد نفرات'),
          Utils.el('input', { name: 'attendees', type: 'number', min: 1, value: booking?.attendees || '' }),
        ),
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'قیمت (تومان)'),
          Utils.el('input', { name: 'price', type: 'text', class: 'price-input', placeholder: '0', value: Utils.formatPriceForInput(booking?.price || 0) }),
          Utils.el('div', { class: 'hint' }, 'سه‌رقم سه‌رقم با کاما خودکار جدا می‌شه'),
        ),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'یادداشت'),
        Utils.el('textarea', { name: 'notes', maxlength: 1000 }, booking?.notes || ''),
      ),
    );

    // ─── parse form ─────────────────────────────────────────────────────
    function parseCreate() {
      const fd = new FormData(form);
      const jy = parseInt(fd.get('jy'), 10), jm = parseInt(fd.get('jm'), 10), jd = parseInt(fd.get('jd'), 10);
      const st = Utils.parseTime(fd.get('start_time'));
      if (!st) throw new Error('فرمت ساعت اشتباه');
      const dur = parseInt(fd.get('session_duration'), 10) || defaultSessionMin;
      const cnt = Math.max(1, Math.min(20, parseInt(fd.get('session_count'), 10) || 1));
      const startDate = Jalali.fromJalali(jy, jm, jd, Math.floor(st / 60), st % 60);
      return {
        hall_id: parseInt(fd.get('hall_id'), 10),
        customer_id: picker.getCustomerId(),
        customer_name: fd.get('customer_name').trim(),
        phone: fd.get('phone').trim() || null,
        organization: fd.get('organization').trim() || null,
        attendees: fd.get('attendees') ? parseInt(fd.get('attendees'), 10) : null,
        price: Utils.parsePriceFromInput(fd.get('price')),
        notes: fd.get('notes').trim() || null,
        start_at: Utils.u(startDate),
        session_duration_minutes: dur,
        session_count: cnt,
      };
    }

    function parseEdit() {
      const fd = new FormData(form);
      const jy = parseInt(fd.get('jy'), 10), jm = parseInt(fd.get('jm'), 10), jd = parseInt(fd.get('jd'), 10);
      const st = Utils.parseTime(fd.get('start_time')), et = Utils.parseTime(fd.get('end_time'));
      if (!st || !et) throw new Error('فرمت ساعت اشتباه');
      const startDate = Jalali.fromJalali(jy, jm, jd, Math.floor(st / 60), st % 60);
      const endDate   = Jalali.fromJalali(jy, jm, jd, Math.floor(et / 60), et % 60);
      return {
        hall_id: parseInt(fd.get('hall_id'), 10),
        customer_id: picker.getCustomerId(),
        customer_name: fd.get('customer_name').trim(),
        phone: fd.get('phone').trim() || null,
        organization: fd.get('organization').trim() || null,
        attendees: fd.get('attendees') ? parseInt(fd.get('attendees'), 10) : null,
        price: Utils.parsePriceFromInput(fd.get('price')),
        notes: fd.get('notes').trim() || null,
        start_at: Utils.u(startDate),
        end_at: Utils.u(endDate),
      };
    }

    // ─── conflict check (فقط برای ویرایش) ──────────────────────────────
    async function checkConflict() {
      if (!isEdit) return;
      try {
        const data = parseEdit();
        const r = await API.post('/bookings/check-conflict', data);
        if (r.conflicts.length) {
          conflictInfo.classList.remove('hidden');
          conflictInfo.innerHTML = '';
          conflictInfo.append(
            Utils.el('div', {}, `تداخل با ${Utils.fa(r.conflicts.length)} رزرو موجود (فاصله امن ${Utils.fa(r.buffer_minutes)} دقیقه):`),
            ...r.conflicts.map(c => Utils.el('div', { style: { fontSize: '12px' } },
              `• ${c.customer_name} (${Utils.fa(Jalali.formatTime(Utils.d(c.start_at)) + ' تا ' + Jalali.formatTime(Utils.d(c.end_at)))})`)),
          );
        } else {
          conflictInfo.classList.add('hidden');
        }
      } catch {}
    }

    form.addEventListener('change', () => { checkConflict(); if (!isEdit) updatePreview(); });
    form.addEventListener('input',  () => { if (!isEdit) updatePreview(); });
    if (isEdit) setTimeout(checkConflict, 200);
    if (!isEdit) setTimeout(updatePreview, 50);

    form.querySelectorAll('.price-input').forEach(Utils.attachPriceFormatter);

    const m = Utils.modal({
      title: isEdit ? 'ویرایش رزرو' : 'رزرو جدید',
      body: form,
      footer: [
        Utils.el('button', { class: 'btn secondary', onclick: () => m.close() }, 'انصراف'),
        Utils.el('button', { class: 'btn', onclick: async (e) => {
          err.classList.add('hidden');
          let data;
          try { data = isEdit ? parseEdit() : parseCreate(); } catch (ex) {
            err.textContent = ex.message; err.classList.remove('hidden'); return;
          }
          e.target.disabled = true;
          e.target.textContent = 'در حال ذخیره...';
          try {
            if (isEdit) {
              await API.put('/bookings/' + booking.id, data);
              Utils.toast('ویرایش شد', 'success');
            } else {
              const r = await API.post('/bookings/batch', data);
              Utils.toast(r.count > 1 ? `${Utils.fa(r.count)} سانس ثبت شد` : 'رزرو شد', 'success');
            }
            m.close();
            onSaved && onSaved();
          } catch (er) {
            err.textContent = er.message;
            if (er.body?.conflicts) {
              err.append(Utils.el('div', { class: 'mt-2' }, ...er.body.conflicts.map(c =>
                Utils.el('div', { style: { fontSize: '12px' } }, `• ${c.customer_name}`))));
            }
            err.classList.remove('hidden');
            e.target.disabled = false;
            e.target.textContent = isEdit ? 'ذخیره' : 'ایجاد رزرو';
          }
        }}, isEdit ? 'ذخیره' : 'ایجاد رزرو'),
      ],
    });
  },
};
