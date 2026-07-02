const Auth = {
  render(root) {
    const error = Utils.el('div', { class: 'alert error hidden' });
    const form = Utils.el('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        error.classList.add('hidden');
        const fd = new FormData(form);
        const btn = form.querySelector('button[type=submit]');
        btn.disabled = true; btn.textContent = 'در حال ورود...';
        try {
          const j = await API.post('/auth/login', {
            username: fd.get('username').trim(),
            password: fd.get('password'),
          });
          API.setToken(j.access_token, j.user);
          App.render();
        } catch (e) {
          error.textContent = e.message || 'خطا در ورود';
          error.classList.remove('hidden');
          btn.disabled = false; btn.textContent = 'ورود';
        }
      }
    },
      error,
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'نام کاربری'),
        Utils.el('input', { type: 'text', name: 'username', required: true, autofocus: true, autocomplete: 'username' }),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'پسورد'),
        Utils.el('input', { type: 'password', name: 'password', required: true, autocomplete: 'current-password' }),
      ),
      Utils.el('button', { type: 'submit', class: 'btn block' }, 'ورود'),
    );

    const card = Utils.el('div', { class: 'login-card' },
      Utils.el('h1', {}, 'سامانه رزرو سالن چندمنظوره'),
      Utils.el('div', { class: 'sub' }, 'برای ورود نام کاربری و پسورد رو وارد کن'),
      form,
    );
    const wrap = Utils.el('div', { class: 'login-wrap' }, card);
    root.replaceChildren(wrap);
  },

  async changePasswordModal() {
    const error = Utils.el('div', { class: 'alert error hidden' });
    const form = Utils.el('form', { id: 'cp-form' });
    form.append(
      error,
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'پسورد فعلی'),
        Utils.el('input', { type: 'password', name: 'cur', required: true, autocomplete: 'current-password' }),
      ),
      Utils.el('div', { class: 'field' },
        Utils.el('label', {}, 'پسورد جدید'),
        Utils.el('input', { type: 'password', name: 'new', required: true, minlength: 10, autocomplete: 'new-password' }),
        Utils.el('div', { class: 'hint' }, 'حداقل ۱۰ کاراکتر، شامل حرف بزرگ، کوچک، عدد و کاراکتر خاص'),
      ),
    );

    const m = Utils.modal({
      title: 'تغییر پسورد',
      body: form,
      footer: [
        Utils.el('button', { class: 'btn secondary', onclick: () => m.close() }, 'انصراف'),
        Utils.el('button', { class: 'btn', onclick: async () => {
          error.classList.add('hidden');
          const fd = new FormData(form);
          try {
            await API.post('/auth/change-password', {
              current_password: fd.get('cur'),
              new_password: fd.get('new'),
            });
            Utils.toast('پسورد تغییر کرد. لطفا دوباره وارد شو.', 'success');
            m.close();
            await API.post('/auth/logout').catch(() => {});
            API.clearToken();
            App.render();
          } catch (err) {
            error.textContent = err.message;
            error.classList.remove('hidden');
          }
        }}, 'تایید'),
      ],
    });
  },
};
