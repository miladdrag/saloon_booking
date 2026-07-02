const Admin = {
  async render(root) {
    const [usersR, settingsR, hallsR] = await Promise.all([
      API.get('/users'),
      API.get('/settings'),
      API.get('/halls?includeInactive=1'),
    ]);

    const page = Utils.el('div', { class: 'page' },
      // settings
      Utils.el('div', { class: 'card' },
        Utils.el('div', { class: 'card-header' }, Utils.el('h2', {}, 'تنظیمات سیستم')),
        Admin.settingsForm(settingsR.settings, root),
      ),
      // halls
      Utils.el('div', { class: 'card' },
        Utils.el('div', { class: 'card-header' },
          Utils.el('h2', {}, 'مدیریت سالن‌ها'),
          Utils.el('button', { class: 'btn', onclick: () => Admin.hallForm(null, () => Admin.render(root)) }, '+ سالن جدید'),
        ),
        Admin.hallsTable(hallsR.halls, root),
      ),
      // users
      Utils.el('div', { class: 'card' },
        Utils.el('div', { class: 'card-header' },
          Utils.el('h2', {}, 'مدیریت کاربران'),
          Utils.el('button', { class: 'btn', onclick: () => Admin.userForm(null, () => Admin.render(root)) }, '+ کاربر جدید'),
        ),
        Admin.usersTable(usersR.users, root),
      ),
      // backup
      Utils.el('div', { class: 'card' },
        Utils.el('div', { class: 'card-header' }, Utils.el('h2', {}, 'پشتیبان‌گیری از دیتابیس')),
        Admin.backupSection(),
      ),
      // audit log
      Utils.el('div', { class: 'card' },
        Utils.el('div', { class: 'card-header' }, Utils.el('h2', {}, 'گزارش فعالیت‌ها (آخرین ۱۰۰ مورد)')),
        Utils.el('div', { id: 'audit-section' }, 'در حال بارگذاری...'),
      ),
    );

    root.replaceChildren(page);
    Admin.loadAudit();
  },

  hallsTable(halls, root) {
    return Utils.el('div', { class: 'table-wrap' },
      Utils.el('table', {},
        Utils.el('thead', {}, Utils.el('tr', {},
          Utils.el('th', {}, 'نام سالن'),
          Utils.el('th', {}, 'دسته'),
          Utils.el('th', {}, 'رنگ'),
          Utils.el('th', {}, 'ساعت کاری'),
          Utils.el('th', {}, 'وضعیت'),
          Utils.el('th', {}, ''),
        )),
        Utils.el('tbody', {}, ...halls.map(h => Utils.el('tr', {},
          Utils.el('td', {}, h.name),
          Utils.el('td', {}, Utils.el('span', { class: 'badge cat-' + h.category },
            h.category === 'zeytoon' ? 'زیتون' : 'سبز')),
          Utils.el('td', {}, Utils.el('div', { class: 'flex items-center gap-2' },
            Utils.el('span', { style: { display: 'inline-block', width: '22px', height: '22px', borderRadius: '6px', background: h.color, border: '1px solid rgba(0,0,0,0.1)' } }),
            Utils.el('span', { style: { fontFamily: 'monospace', fontSize: '12px', color: 'var(--text-dim)' } }, h.color),
          )),
          Utils.el('td', { style: { fontFamily: 'monospace', fontSize: '13px', direction: 'ltr', textAlign: 'right' } },
            `${Admin.minToTimeStr(h.work_start_minute ?? 480)} – ${Admin.minToTimeStr(h.work_end_minute ?? 1380)}`,
          ),
          Utils.el('td', {}, h.active
            ? Utils.el('span', { class: 'text-success' }, 'فعال')
            : Utils.el('span', { class: 'text-danger' }, 'غیرفعال')),
          Utils.el('td', {}, Utils.el('div', { class: 'flex gap-2' },
            Utils.el('button', { class: 'btn sm secondary', onclick: () => Admin.hallForm(h, () => Admin.render(root)) }, 'ویرایش'),
            h.active ?
              Utils.el('button', { class: 'btn sm danger', onclick: async () => {
                if (!await Utils.confirm(`سالن «${h.name}» غیرفعال بشه؟ رزروهای قدیمی دست‌نخورده می‌مونن، ولی این سالن دیگه قابل انتخاب نیست.`)) return;
                try {
                  await API.del('/halls/' + h.id);
                  Utils.toast('غیرفعال شد', 'success');
                  Admin.render(root);
                } catch (e) { Utils.toast(e.message, 'error'); }
              }}, 'غیرفعال') :
              Utils.el('button', { class: 'btn sm', onclick: async () => {
                try {
                  await API.patch('/halls/' + h.id, { active: true });
                  Utils.toast('فعال شد', 'success');
                  Admin.render(root);
                } catch (e) { Utils.toast(e.message, 'error'); }
              }}, 'فعال‌سازی'),
          )),
        ))),
      ),
    );
  },

  minToTimeStr(min) {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  },

  timeStrToMin(s) {
    const m = /^(\d{1,2}):(\d{2})$/.exec((s || '').trim());
    if (!m) return null;
    return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  },

  hallForm(hall, onSaved) {
    const isEdit = !!hall;
    const err = Utils.el('div', { class: 'alert error hidden' });
    const form = Utils.el('form', {});
    const currentCat = hall?.category || 'zeytoon';
    const wsm = hall?.work_start_minute ?? 480;
    const wem = hall?.work_end_minute   ?? 1380;
    form.append(
      err,
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'نام سالن'),
        Utils.el('input', { name: 'name', required: true, value: hall?.name || '', maxlength: 100, placeholder: 'مثلا: سالن چند منظوره زیتون ۲' }),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'این سالن متعلق به کدوم دسته‌ست؟'),
        Utils.el('select', { name: 'category', required: true },
          Utils.el('option', { value: 'zeytoon', selected: currentCat === 'zeytoon' }, 'دسته زیتون'),
          Utils.el('option', { value: 'sabz', selected: currentCat === 'sabz' }, 'دسته سبز'),
        ),
        Utils.el('div', { class: 'hint' }, 'کاربرهایی که فقط به یک دسته دسترسی دارن، فقط سالن‌های همون دسته رو می‌بینن'),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'رنگ سالن (برای تقویم)'),
        Utils.el('div', { class: 'flex items-center gap-2' },
          Utils.el('input', { name: 'color', type: 'color', value: hall?.color || '#4f8ff7', style: { width: '60px', height: '40px', padding: '2px' } }),
          Utils.el('input', { name: 'color_hex', value: hall?.color || '#4f8ff7', placeholder: '#RRGGBB', maxlength: 7, style: { fontFamily: 'monospace', flex: '1' } }),
        ),
        Utils.el('div', { class: 'hint' }, 'رنگی که این سالن توی تقویم باهاش نمایش داده می‌شه'),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'ساعات کاری سالن'),
        Utils.el('div', { class: 'flex items-center gap-2' },
          Utils.el('input', { name: 'work_start', type: 'time', value: Admin.minToTimeStr(wsm), required: true, style: { flex: '1', direction: 'ltr' } }),
          Utils.el('span', { style: { color: 'var(--text-dim)', padding: '0 4px' } }, 'تا'),
          Utils.el('input', { name: 'work_end', type: 'time', value: Admin.minToTimeStr(wem), required: true, style: { flex: '1', direction: 'ltr' } }),
        ),
        Utils.el('div', { class: 'hint' }, 'ساعت شروع و پایان کاری این سالن — برای محاسبه ساعات آزاد استفاده می‌شه'),
      ),
    );

    // sync color picker و text input با هم
    const colorPick = form.querySelector('[name=color]');
    const colorText = form.querySelector('[name=color_hex]');
    colorPick.addEventListener('input', () => { colorText.value = colorPick.value; });
    colorText.addEventListener('input', () => {
      if (/^#[0-9a-fA-F]{6}$/.test(colorText.value)) colorPick.value = colorText.value;
    });

    const m = Utils.modal({
      title: isEdit ? 'ویرایش سالن' : 'سالن جدید',
      body: form,
      footer: [
        Utils.el('button', { class: 'btn secondary', onclick: () => m.close() }, 'انصراف'),
        Utils.el('button', { class: 'btn', onclick: async () => {
          err.classList.add('hidden');
          const fd = new FormData(form);
          const wStartMin = Admin.timeStrToMin(fd.get('work_start'));
          const wEndMin   = Admin.timeStrToMin(fd.get('work_end'));
          if (wStartMin === null || wEndMin === null) {
            err.textContent = 'ساعت کاری نامعتبر است';
            err.classList.remove('hidden');
            return;
          }
          if (wEndMin <= wStartMin) {
            err.textContent = 'ساعت پایان باید بعد از ساعت شروع باشه';
            err.classList.remove('hidden');
            return;
          }
          const data = {
            name: fd.get('name').trim(),
            color: fd.get('color_hex').trim() || fd.get('color'),
            category: fd.get('category'),
            work_start_minute: wStartMin,
            work_end_minute: wEndMin,
          };
          try {
            if (isEdit) await API.patch('/halls/' + hall.id, data);
            else await API.post('/halls', data);
            Utils.toast(isEdit ? 'ویرایش شد' : 'ساخته شد', 'success');
            m.close();
            onSaved && onSaved();
          } catch (er) {
            err.textContent = er.message;
            err.classList.remove('hidden');
          }
        }}, isEdit ? 'ذخیره' : 'ایجاد'),
      ],
    });
  },

  settingsForm(s, root) {
    const form = Utils.el('form', {});
    form.append(
      Utils.el('div', { class: 'field-row' },
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'مدت پیش‌فرض هر سانس (دقیقه)'),
          Utils.el('input', { name: 'default_session_minutes', type: 'number', min: 15, max: 720, step: 15, value: s.default_session_minutes || 90 }),
          Utils.el('div', { class: 'hint' }, 'پیش‌فرض فرم رزرو جدید'),
        ),
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'فاصله امن بین دو رزرو (دقیقه)'),
          Utils.el('input', { name: 'buffer_minutes', type: 'number', min: 0, max: 240, value: s.buffer_minutes || 10 }),
          Utils.el('div', { class: 'hint' }, 'رزرو بعدی باید حداقل این قدر فاصله داشته باشه'),
        ),
      ),
      Utils.el('div', { class: 'field-row' },
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'حداقل مدت رزرو (دقیقه)'),
          Utils.el('input', { name: 'min_booking_minutes', type: 'number', min: 5, max: 1440, value: s.min_booking_minutes || 30 }),
        ),
        Utils.el('div', { class: 'field' },
          Utils.el('label', {}, 'حداکثر مدت رزرو (ساعت)'),
          Utils.el('input', { name: 'max_booking_hours', type: 'number', min: 1, max: 24, value: s.max_booking_hours || 12 }),
        ),
      ),
      Utils.el('button', { type: 'button', class: 'btn', onclick: async () => {
        const fd = new FormData(form);
        const data = Object.fromEntries(fd.entries());
        try {
          await API.put('/settings', data);
          Utils.toast('تنظیمات ذخیره شد', 'success');
        } catch (e) { Utils.toast(e.message, 'error'); }
      }}, 'ذخیره تنظیمات'),
    );
    return form;
  },

  usersTable(users, root) {
    const catLabel = (a) => {
      if (!a || a === 'all') return 'همه دسته‌ها';
      const parts = a.split(',').map(s => s.trim());
      return parts.map(p => p === 'zeytoon' ? 'زیتون' : p === 'sabz' ? 'سبز' : p).join(' + ');
    };
    return Utils.el('div', { class: 'table-wrap' },
      Utils.el('table', {},
        Utils.el('thead', {}, Utils.el('tr', {},
          Utils.el('th', {}, 'نام کاربری'),
          Utils.el('th', {}, 'نام کامل'),
          Utils.el('th', {}, 'نقش'),
          Utils.el('th', {}, 'دسترسی به'),
          Utils.el('th', {}, 'وضعیت'),
          Utils.el('th', {}, 'آخرین ورود'),
          Utils.el('th', {}, ''),
        )),
        Utils.el('tbody', {}, ...users.map(u => Utils.el('tr', {},
          Utils.el('td', {}, u.username),
          Utils.el('td', {}, u.full_name || '—'),
          Utils.el('td', {}, Utils.roleLabel(u.role)),
          Utils.el('td', {}, u.role === 'admin' ? 'همه دسته‌ها' : catLabel(u.allowed_categories)),
          Utils.el('td', {}, u.active ? Utils.el('span', { class: 'text-success' }, 'فعال') :
                                          Utils.el('span', { class: 'text-danger' }, 'غیرفعال'),
                              u.locked_until && u.locked_until > Math.floor(Date.now() / 1000) ?
                              Utils.el('span', { class: 'badge', style: { background: 'var(--warning)', color: '#000', marginRight: '6px' } }, 'قفل') : null),
          Utils.el('td', {}, u.last_login ? Utils.fa(Jalali.formatJalali(Utils.d(u.last_login), true)) : '—'),
          Utils.el('td', {}, Utils.el('div', { class: 'flex gap-2' },
            Utils.el('button', { class: 'btn sm secondary', onclick: () => Admin.userForm(u, () => Admin.render(root)) }, 'ویرایش'),
            u.locked_until && u.locked_until > Math.floor(Date.now() / 1000) ?
              Utils.el('button', { class: 'btn sm', onclick: async () => {
                await API.post('/users/' + u.id + '/unlock'); Utils.toast('باز شد', 'success'); Admin.render(root);
              }}, 'باز کردن') : null,
            u.id !== API.user.id && u.active ?
              Utils.el('button', { class: 'btn sm danger', onclick: async () => {
                if (!await Utils.confirm(`کاربر ${u.username} غیرفعال بشه؟`)) return;
                await API.del('/users/' + u.id); Utils.toast('غیرفعال شد', 'success'); Admin.render(root);
              }}, 'غیرفعال') : null,
          )),
        ))),
      ),
    );
  },

  userForm(user, onSaved) {
    const isEdit = !!user;
    const err = Utils.el('div', { class: 'alert error hidden' });
    const form = Utils.el('form', {});
    form.append(
      err,
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'نام کاربری'),
        Utils.el('input', { name: 'username', required: true, value: user?.username || '', disabled: isEdit }),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'نام کامل'),
        Utils.el('input', { name: 'full_name', value: user?.full_name || '' }),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'نقش'),
        Utils.el('select', { name: 'role' },
          Utils.el('option', { value: 'admin', selected: user?.role === 'admin' }, 'ادمین (همه دسترسی + مدیریت کاربر)'),
          Utils.el('option', { value: 'manager', selected: user?.role === 'manager' }, 'مدیر رزرو (افزودن/ویرایش/حذف)'),
          Utils.el('option', { value: 'viewer', selected: user?.role === 'viewer' }, 'مشاهده‌گر (فقط دیدن)'),
        ),
      ),
      Utils.el('div', { class: 'field', id: 'allowed-cats-wrap' },
        Utils.el('label', {}, 'دسترسی به دسته سالن‌ها'),
        Utils.el('select', { name: 'allowed_categories' },
          Utils.el('option', { value: 'all',     selected: !user || !user.allowed_categories || user.allowed_categories === 'all' }, 'هر دو دسته (زیتون + سبز)'),
          Utils.el('option', { value: 'zeytoon', selected: user?.allowed_categories === 'zeytoon' }, 'فقط زیتون'),
          Utils.el('option', { value: 'sabz',    selected: user?.allowed_categories === 'sabz' }, 'فقط سبز'),
        ),
        Utils.el('div', { class: 'hint' }, 'این کاربر فقط می‌تونه سالن‌های این دسته‌ها رو ببینه و روشون رزرو ایجاد کنه (برای ادمین بی‌اثره — همه چی می‌بینه)'),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, isEdit ? 'پسورد جدید (خالی = بدون تغییر)' : 'پسورد'),
        Utils.el('input', { name: 'password', type: 'password', minlength: 10, required: !isEdit, autocomplete: 'new-password' }),
        Utils.el('div', { class: 'hint' }, 'حداقل ۱۰ کاراکتر، شامل حرف بزرگ، کوچک، عدد و کاراکتر خاص'),
      ),
      isEdit ? Utils.el('div', { class: 'field' },
        Utils.el('label', { class: 'flex items-center gap-2' },
          Utils.el('input', { type: 'checkbox', name: 'active', checked: !!user.active }),
          Utils.el('span', {}, 'فعال'),
        ),
      ) : null,
    );

    const m = Utils.modal({
      title: isEdit ? 'ویرایش کاربر' : 'کاربر جدید',
      body: form,
      footer: [
        Utils.el('button', { class: 'btn secondary', onclick: () => m.close() }, 'انصراف'),
        Utils.el('button', { class: 'btn', onclick: async (e) => {
          err.classList.add('hidden');
          const fd = new FormData(form);
          const data = {};
          if (!isEdit) {
            data.username = fd.get('username').trim();
            data.password = fd.get('password');
            data.role = fd.get('role');
            data.allowed_categories = fd.get('allowed_categories') || 'all';
            const fn = fd.get('full_name')?.trim();
            if (fn) data.full_name = fn;
          } else {
            data.full_name = fd.get('full_name')?.trim() || null;
            data.role = fd.get('role');
            data.active = !!fd.get('active');
            data.allowed_categories = fd.get('allowed_categories') || 'all';
            const pw = fd.get('password');
            if (pw) data.password = pw;
          }
          try {
            if (isEdit) await API.put('/users/' + user.id, data);
            else await API.post('/users', data);
            Utils.toast(isEdit ? 'ویرایش شد' : 'ساخته شد', 'success');
            m.close(); onSaved && onSaved();
          } catch (er) {
            err.textContent = er.message; err.classList.remove('hidden');
          }
        }}, isEdit ? 'ذخیره' : 'ایجاد'),
      ],
    });
  },

  backupSection() {
    const statusEl = Utils.el('div', { style: { fontSize: '13px', color: 'var(--text-dim)', marginTop: '10px' } });

    // لیست بک‌آپ‌های خودکار
    const listEl = Utils.el('div', { style: { marginTop: '12px' } });
    API.get('/admin/backups').then(r => {
      if (!r.backups?.length) {
        listEl.textContent = 'هنوز بک‌آپ خودکاری ذخیره نشده (اولین بک‌آپ ۱۰ ثانیه بعد از راه‌اندازی سرور ساخته می‌شه).';
        return;
      }
      const formatSize = b => b > 1024 * 1024 ? (b / 1024 / 1024).toFixed(1) + ' MB' : (b / 1024).toFixed(0) + ' KB';
      listEl.replaceChildren(
        Utils.el('div', { style: { fontSize: '12px', color: 'var(--text-dim)', marginBottom: '6px' } },
          `مسیر بک‌آپ‌های خودکار: `, Utils.el('code', {}, r.backup_dir),
        ),
        Utils.el('div', { style: { fontSize: '12px', color: 'var(--text-dim)', marginBottom: '8px' } },
          'برای ریستور: سرور رو خاموش کن، فایل بک‌آپ رو جایگزین فایل دیتابیس اصلی کن، سرور رو روشن کن.',
        ),
        ...r.backups.map(f => Utils.el('div', { style: { fontSize: '12px', padding: '4px 0', borderBottom: '1px solid var(--border)' } },
          Utils.el('span', { style: { fontFamily: 'monospace' } }, f.name),
          Utils.el('span', { style: { color: 'var(--text-faint)', marginRight: '8px' } }, formatSize(f.size)),
        )),
      );
    }).catch(() => {});

    return Utils.el('div', {},
      Utils.el('div', { style: { display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' } },
        Utils.el('button', { class: 'btn', onclick: async (e) => {
          e.target.disabled = true; e.target.textContent = 'در حال ساخت...';
          statusEl.textContent = '';
          try {
            const res = await fetch('/api/admin/backup', { headers: { 'Authorization': 'Bearer ' + (API.accessToken || '') } });
            if (!res.ok) throw new Error(await res.text());
            const blob = await res.blob();
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            const cd = res.headers.get('content-disposition') || '';
            a.download = cd.match(/filename="?([^"]+)"?/)?.[1] || 'salon-backup.db';
            a.click();
            URL.revokeObjectURL(a.href);
            statusEl.textContent = 'بک‌آپ با موفقیت دانلود شد.';
            statusEl.style.color = 'var(--success)';
          } catch (err) {
            statusEl.textContent = 'خطا: ' + err.message;
            statusEl.style.color = 'var(--danger)';
          }
          e.target.disabled = false; e.target.textContent = 'دانلود بک‌آپ الان';
        }}, 'دانلود بک‌آپ الان'),
        Utils.el('span', { style: { fontSize: '12px', color: 'var(--text-dim)' } },
          'بک‌آپ خودکار روزانه: هر روز یه بار — فقط ۱۰ روز آخر نگه داشته می‌شه',
        ),
      ),
      statusEl,
      listEl,
    );
  },

  async loadAudit() {
    try {
      const j = await API.get('/users/audit-log?limit=100');
      const sec = document.getElementById('audit-section');
      if (!sec) return;
      sec.innerHTML = '';
      sec.appendChild(Utils.el('div', { class: 'table-wrap' },
        Utils.el('table', {},
          Utils.el('thead', {}, Utils.el('tr', {},
            Utils.el('th', {}, 'زمان'), Utils.el('th', {}, 'کاربر'),
            Utils.el('th', {}, 'عملیات'), Utils.el('th', {}, 'موجودیت'),
            Utils.el('th', {}, 'IP'), Utils.el('th', {}, 'جزئیات'),
          )),
          Utils.el('tbody', {}, ...j.audit_log.map(a => Utils.el('tr', {},
            Utils.el('td', {}, Utils.fa(Jalali.formatJalali(Utils.d(a.created_at), true))),
            Utils.el('td', {}, a.username || '—'),
            Utils.el('td', {}, a.action),
            Utils.el('td', {}, a.entity ? `${a.entity}#${a.entity_id}` : '—'),
            Utils.el('td', {}, a.ip || '—'),
            Utils.el('td', { style: { fontSize: '11px', color: 'var(--text-dim)' } }, a.details || '—'),
          ))),
        )));
    } catch {}
  },
};
