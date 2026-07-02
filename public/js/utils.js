const Utils = {
  // tiny dom builder
  el(tag, attrs = {}, ...children) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') e.innerHTML = v;
      else if (k in e && typeof v !== 'string') e[k] = v;
      else e.setAttribute(k, v);
    }
    for (const c of children.flat()) {
      if (c == null || c === false) continue;
      e.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return e;
  },

  formatPrice(n) {
    return new Intl.NumberFormat('fa-IR').format(n || 0) + ' تومان';
  },

  formatNumber(n) {
    return new Intl.NumberFormat('fa-IR').format(n || 0);
  },

  // unix sec -> Date
  d(unix) { return new Date(unix * 1000); },

  // local Date -> unix sec
  u(date) { return Math.floor(date.getTime() / 1000); },

  toast(message, type = 'info') {
    let wrap = document.querySelector('.toast-wrap');
    if (!wrap) {
      wrap = Utils.el('div', { class: 'toast-wrap' });
      document.body.appendChild(wrap);
    }
    const t = Utils.el('div', { class: 'toast ' + type }, message);
    wrap.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; t.style.transition = '.3s'; setTimeout(() => t.remove(), 300); }, 3500);
  },

  confirm(message) {
    return new Promise((resolve) => {
      const backdrop = Utils.el('div', { class: 'modal-backdrop', onclick: (e) => {
        if (e.target === backdrop) { backdrop.remove(); resolve(false); }
      }});
      const modal = Utils.el('div', { class: 'modal', style: { maxWidth: '420px' } },
        Utils.el('div', { class: 'modal-body', style: { padding: '24px' } }, message),
        Utils.el('div', { class: 'modal-footer' },
          Utils.el('button', { class: 'btn secondary', onclick: () => { backdrop.remove(); resolve(false); } }, 'انصراف'),
          Utils.el('button', { class: 'btn danger', onclick: () => { backdrop.remove(); resolve(true); } }, 'تایید'),
        )
      );
      backdrop.appendChild(modal);
      document.body.appendChild(backdrop);
    });
  },

  modal({ title, body, footer, size = '' }) {
    const backdrop = Utils.el('div', { class: 'modal-backdrop', onclick: (e) => {
      if (e.target === backdrop) close();
    }});
    const close = () => backdrop.remove();
    const modal = Utils.el('div', { class: 'modal ' + size },
      Utils.el('div', { class: 'modal-header' },
        Utils.el('h2', {}, title),
        Utils.el('button', { class: 'close-btn', onclick: close }, '×'),
      ),
      Utils.el('div', { class: 'modal-body' }, body),
      footer && Utils.el('div', { class: 'modal-footer' }, footer),
    );
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);
    return { backdrop, close };
  },

  // Parse "HH:MM" -> minutes since midnight
  parseTime(s) {
    if (!s) return null;
    const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
    if (!m) return null;
    const h = +m[1], mm = +m[2];
    if (h < 0 || h > 23 || mm < 0 || mm > 59) return null;
    return h * 60 + mm;
  },

  // Persian digits
  fa(s) {
    return String(s).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  },

  roleLabel(role) {
    return { admin: 'ادمین', manager: 'مدیر رزرو', viewer: 'مشاهده‌گر' }[role] || role;
  },

  weekDayName(dow) {
    return Jalali.weekDayLong[dow];
  },

  // ---- price input formatting ----
  // فقط ارقام رو نگه می‌داره و سه‌رقم سه‌رقم با کاما جدا می‌کنه
  // مثلا "3500000" → "3,500,000"
  formatPriceForInput(value) {
    const digits = String(value || '').replace(/[^\d]/g, '');
    if (!digits) return '';
    return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  },

  // برعکس: کاماها رو حذف و عدد برمی‌گردونه (یا null اگه خالی بود)
  parsePriceFromInput(value) {
    const digits = String(value || '').replace(/[^\d]/g, '');
    return digits ? parseInt(digits, 10) : 0;
  },

  // به یه input مخصوص قیمت auto-format اضافه می‌کنه
  // input باید type="text" باشه (نه number — چون number کاما نمی‌پذیره)
  attachPriceFormatter(input) {
    if (!input || input.dataset.priceFormatted) return;
    input.dataset.priceFormatted = '1';
    input.setAttribute('inputmode', 'numeric');
    input.setAttribute('dir', 'ltr');
    input.style.textAlign = 'left';
    // مقدار اولیه رو فرمت کن
    if (input.value) input.value = Utils.formatPriceForInput(input.value);

    input.addEventListener('input', (e) => {
      const el = e.target;
      const oldValue = el.value;
      const oldCaret = el.selectionStart;
      const digitsBeforeCaret = oldValue.slice(0, oldCaret).replace(/[^\d]/g, '').length;

      const formatted = Utils.formatPriceForInput(oldValue);
      el.value = formatted;

      // جایگذاری دوباره cursor در موقعیت منطقی
      let newCaret = 0, seen = 0;
      while (seen < digitsBeforeCaret && newCaret < formatted.length) {
        if (/\d/.test(formatted[newCaret])) seen++;
        newCaret++;
      }
      el.setSelectionRange(newCaret, newCaret);
    });
  },
};
