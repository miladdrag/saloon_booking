const App = {
  page: 'calendar',

  get user() { return API.user; },

  async init() {
    API.loadStored();
    if (API.accessToken) {
      try { await API.get('/auth/me'); }
      catch { API.clearToken(); }
    }
    App.render();
  },

  render() {
    const root = document.getElementById('root');
    if (!API.user) { Auth.render(root); return; }

    const navItems = [
      { id: 'calendar', label: 'تقویم' },
      { id: 'recurring', label: 'رزروهای دائمی' },
      { id: 'customers', label: 'مشتری‌ها' },
      { id: 'analytics', label: 'آمار و تحلیل' },
      { id: 'freeSlots', label: 'ساعات آزاد' },
    ];
    if (App.user.role === 'admin') navItems.push({ id: 'admin', label: 'مدیریت' });

    const nav = Utils.el('div', { class: 'nav' }, ...navItems.map(n =>
      Utils.el('button', {
        class: App.page === n.id ? 'active' : '',
        onclick: () => { App.page = n.id; App.render(); }
      }, n.label)
    ));

    const userChip = Utils.el('div', { class: 'user-chip' },
      Utils.el('span', { class: 'role ' + App.user.role }, Utils.roleLabel(App.user.role)),
      Utils.el('span', {}, App.user.full_name || App.user.username),
    );

    const topbar = Utils.el('div', { class: 'topbar' },
      Utils.el('div', { class: 'brand' },
        Utils.el('span', { class: 'brand-dot' }),
        'سامانه رزرو سالن',
      ),
      nav,
      userChip,
      Utils.el('button', { class: 'icon-btn', title: 'تغییر پسورد', onclick: () => Auth.changePasswordModal() }, '⚙'),
      Utils.el('button', { class: 'icon-btn', title: 'خروج', onclick: async () => {
        await API.post('/auth/logout').catch(() => {});
        API.clearToken(); App.render();
      }}, '⎋'),
    );

    const main = Utils.el('main', { class: 'main', id: 'main-page' });
    const app = Utils.el('div', { class: 'app' }, topbar, main);
    root.replaceChildren(app);

    if (App.page === 'calendar') Calendar.render(main);
    else if (App.page === 'recurring') Recurring.render(main);
    else if (App.page === 'customers') Customers.render(main);
    else if (App.page === 'analytics') Analytics.render(main);
    else if (App.page === 'freeSlots') FreeSlots.render(main);
    else if (App.page === 'admin') Admin.render(main);
  },
};

window.App = App;
document.addEventListener('DOMContentLoaded', () => App.init());
