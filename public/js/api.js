const API = {
  base: '/api',
  accessToken: null,
  user: null,

  setToken(t, user) {
    API.accessToken = t;
    API.user = user;
    if (t) {
      try { localStorage.setItem('access_token', t); localStorage.setItem('user', JSON.stringify(user)); } catch {}
    }
  },

  clearToken() {
    API.accessToken = null; API.user = null;
    try { localStorage.removeItem('access_token'); localStorage.removeItem('user'); } catch {}
  },

  loadStored() {
    try {
      const t = localStorage.getItem('access_token');
      const u = localStorage.getItem('user');
      if (t && u) { API.accessToken = t; API.user = JSON.parse(u); }
    } catch {}
  },

  async raw(method, path, body, retry = true) {
    const headers = { 'Content-Type': 'application/json' };
    if (API.accessToken) headers['Authorization'] = 'Bearer ' + API.accessToken;
    const opts = { method, headers, credentials: 'same-origin' };
    if (body !== undefined) opts.body = JSON.stringify(body);

    const res = await fetch(API.base + path, opts);

    if (res.status === 401 && retry && API.accessToken && path !== '/auth/refresh' && path !== '/auth/login') {
      try {
        const r = await fetch(API.base + '/auth/refresh', { method: 'POST', credentials: 'same-origin' });
        if (r.ok) {
          const j = await r.json();
          API.setToken(j.access_token, j.user);
          return API.raw(method, path, body, false);
        }
      } catch {}
      API.clearToken();
      if (window.App && window.App.render) window.App.render();
      throw new Error('احراز هویت منقضی شده');
    }

    let json = null;
    try { json = await res.json(); } catch {}
    if (!res.ok) {
      const msg = (json && json.error) || `خطا ${res.status}`;
      const err = new Error(msg);
      err.status = res.status; err.body = json;
      throw err;
    }
    return json;
  },

  get(p) { return API.raw('GET', p); },
  post(p, b) { return API.raw('POST', p, b ?? {}); },
  put(p, b) { return API.raw('PUT', p, b ?? {}); },
  patch(p, b) { return API.raw('PATCH', p, b ?? {}); },
  del(p) { return API.raw('DELETE', p); },
};
