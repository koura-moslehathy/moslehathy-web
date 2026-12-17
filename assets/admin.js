/* المصلحتي — admin console.
   Talks straight to Supabase. Every write is authorised by RLS on the server:
   an authenticated user whose profiles.role is 'admin'. Nothing here is the
   security boundary — a non-admin token gets an empty list and refused writes. */
(function () {
  var CFG = window.APP_CONFIG || {};
  var URL_BASE = (CFG.SUPABASE_URL || '').replace(/\/$/, '');
  var KEY = CFG.SUPABASE_KEY || '';
  var SESSION_KEY = 'moslehathy.admin';

  function getSession() { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) { return null; } }
  function setSession(s) {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  }
  function token() { var s = getSession(); return s && s.access_token; }
  function uid() { var s = getSession(); return s && s.user_id; }

  function el(id) { return document.getElementById(id); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function msg(text, kind) {
    el('msg').innerHTML = text ? '<div class="' + (kind === 'ok' ? 'okmsg' : 'err') + '">' + esc(text) + '</div>' : '';
  }

  function request(path, options) {
    options = options || {};
    var headers = { apikey: KEY, 'Content-Type': 'application/json' };
    if (options.token) headers.Authorization = 'Bearer ' + options.token;
    else headers.Authorization = 'Bearer ' + KEY;
    if (options.headers) Object.keys(options.headers).forEach(function (k) { headers[k] = options.headers[k]; });
    return fetch(URL_BASE + path, {
      method: options.method || 'GET',
      headers: headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
        if (!res.ok) {
          var reason = (data && (data.message || data.error_description || data.msg || data.error)) || ('HTTP ' + res.status);
          var err = new Error(res.status === 401 || res.status === 403 ? 'مش مسموح: ' + reason : reason);
          err.status = res.status;
          throw err;
        }
        return data;
      });
    });
  }

  var state = { crafts: [], workers: [], editing: null, photoFile: null };

  // ---------- auth ----------
  function login(email, password) {
    return request('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: { email: email, password: password }
    }).then(function (data) {
      return request('/rest/v1/profiles?id=eq.' + data.user.id + '&select=id,full_name,role', { token: data.access_token })
        .then(function (rows) {
          var profile = rows && rows[0];
          if (!profile || profile.role !== 'admin') {
            throw new Error('الحساب ده مش حساب إدارة');
          }
          setSession({ access_token: data.access_token, refresh_token: data.refresh_token, user_id: data.user.id, name: profile.full_name });
          return profile;
        });
    });
  }

  function signOut() {
    setSession(null);
    state.workers = [];
    el('adminArea').classList.add('hidden');
    el('loginCard').classList.remove('hidden');
    el('logout').classList.add('hidden');
    el('who').textContent = 'تسجيل دخول الإدارة';
    msg('');
  }

  // ---------- data ----------
  function loadCrafts() {
    return request('/rest/v1/crafts?select=id,slug,name_ar&order=sort_order.asc').then(function (rows) {
      state.crafts = rows || [];
      el('w_craft').innerHTML = state.crafts.map(function (c) {
        return '<option value="' + esc(c.id) + '">' + esc(c.name_ar) + '</option>';
      }).join('');
    });
  }

  function loadWorkers() {
    return request('/rest/v1/worker_directory?select=*&order=full_name.asc', { token: token() }).then(function (rows) {
      state.workers = rows || [];
      renderList();
    }).catch(function (err) {
      el('list').innerHTML = '<p class="hint">مش قادر أجيب القايمة: ' + esc(err && err.message ? err.message : '') + '</p>';
    });
  }

  function renderList() {
    el('count').textContent = state.workers.length;
    if (!state.workers.length) {
      el('list').innerHTML = '<p class="hint">مفيش صنايعية لسه. ضيف أول واحد من الفورم فوق.</p>';
      return;
    }
    el('list').innerHTML = state.workers.map(function (w) {
      var photo = w.photo_url && /^https?:/i.test(w.photo_url) ? w.photo_url : 'assets/img/w1.jpg';
      return '<div class="wrow">' +
        '<img src="' + esc(photo) + '" alt="">' +
        '<div class="m"><b>' + esc(w.full_name) + '</b>' +
        '<i>' + esc(w.craft_name || '') + ' · ' + esc(w.area || '') + ' · من ' + esc(w.min_price_egp || 0) + ' جنيه</i>' +
        '<i class="num" style="display:block">' + esc(w.phone || '') + '</i></div>' +
        '<div class="acts">' +
        '<button class="mini" data-edit="' + esc(w.id) + '" type="button">تعديل</button>' +
        '<button class="mini red" data-del="' + esc(w.id) + '" type="button">حذف</button>' +
        '</div></div>';
    }).join('');

    Array.prototype.forEach.call(el('list').querySelectorAll('[data-edit]'), function (btn) {
      btn.addEventListener('click', function () { startEdit(btn.getAttribute('data-edit')); });
    });
    Array.prototype.forEach.call(el('list').querySelectorAll('[data-del]'), function (btn) {
      btn.addEventListener('click', function () { removeWorker(btn.getAttribute('data-del')); });
    });
  }

  function serviceOf(workerId) {
    return request('/rest/v1/worker_services?select=id,title_ar,price_egp&worker_id=eq.' + workerId + '&order=sort_order.asc', { token: token() })
      .then(function (rows) { return (rows && rows[0]) || null; });
  }

  function startEdit(id) {
    var w = state.workers.filter(function (x) { return x.id === id; })[0];
    if (!w) return;
    state.editing = w;
    el('w_name').value = w.full_name || '';
    el('w_phone').value = w.phone || '';
    el('w_area').value = w.area || '';
    el('w_headline').value = w.headline || '';
    el('w_avail').checked = !!w.is_available;
    el('w_craft').value = w.craft_id;
    el('w_photo_prev').src = (w.photo_url && /^https?:/i.test(w.photo_url)) ? w.photo_url : 'assets/img/w1.jpg';
    state.photoFile = null;
    serviceOf(id).then(function (svc) {
      el('w_price').value = svc ? svc.price_egp : (w.min_price_egp || '');
    }).catch(function () {
      el('w_price').value = w.min_price_egp || '';
    });
    el('saveBtn').textContent = 'حفظ التعديل';
    el('cancelBtn').classList.remove('hidden');
    window.scrollTo(0, 0);
    msg('');
  }

  function resetForm() {
    state.editing = null;
    state.photoFile = null;
    el('w_name').value = '';
    el('w_phone').value = '';
    el('w_area').value = '';
    el('w_headline').value = '';
    el('w_price').value = '';
    el('w_avail').checked = true;
    el('w_photo').value = '';
    el('w_photo_prev').src = 'assets/img/w1.jpg';
    el('saveBtn').textContent = 'إضافة الصنايعي';
    el('cancelBtn').classList.add('hidden');
  }

  function normalPhone(raw) {
    var digits = String(raw || '').replace(/\D/g, '');
    if (digits.indexOf('20') === 0) digits = '0' + digits.slice(2);
    return digits;
  }

  function uploadPhoto(file) {
    var ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    var path = 'w-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
    return fetch(URL_BASE + '/storage/v1/object/worker-photos/' + path, {
      method: 'POST',
      headers: {
        apikey: KEY,
        Authorization: 'Bearer ' + token(),
        'Content-Type': file.type || 'image/jpeg',
        'x-upsert': 'true'
      },
      body: file
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (t) {
          throw new Error('رفع الصورة فشل: ' + ((function () { try { return JSON.parse(t).message; } catch (e) { return res.status; } })()));
        });
      }
      return URL_BASE + '/storage/v1/object/public/worker-photos/' + path;
    });
  }

  function save() {
    var name = el('w_name').value.trim();
    var phone = normalPhone(el('w_phone').value);
    var craftId = el('w_craft').value;
    var price = Number(el('w_price').value || 0);
    var area = el('w_area').value.trim();
    var headline = el('w_headline').value.trim();
    var available = el('w_avail').checked;

    if (name.length < 3) return msg('اكتب اسم الصنايعي');
    if (phone.length !== 11) return msg('رقم الموبايل لازم 11 رقم');
    if (!craftId) return msg('اختار الصنعة');
    if (!area) return msg('اكتب المنطقة');
    if (!(price > 0)) return msg('اكتب سعر البداية');

    var btn = el('saveBtn');
    btn.disabled = true;
    btn.textContent = 'بنحفظ…';

    var photoPromise = state.photoFile ? uploadPhoto(state.photoFile) : Promise.resolve(null);

    photoPromise.then(function (photoUrl) {
      var workerBody = {
        craft_id: craftId,
        area: area,
        headline: headline || null,
        is_available: available,
        whatsapp_phone: '+' + '20' + phone.slice(1)
      };
      if (photoUrl) workerBody.photo_url = photoUrl;

      if (state.editing) {
        var id = state.editing.id;
        return request('/rest/v1/profiles?id=eq.' + id, {
          method: 'PATCH', token: token(), headers: { Prefer: 'return=representation' },
          body: { full_name: name, phone: '+' + '20' + phone.slice(1) }
        }).then(function () {
          return request('/rest/v1/workers?id=eq.' + id, {
            method: 'PATCH', token: token(), headers: { Prefer: 'return=representation' }, body: workerBody
          });
        }).then(function () {
          return serviceOf(id);
        }).then(function (svc) {
          if (svc) {
            return request('/rest/v1/worker_services?id=eq.' + svc.id, {
              method: 'PATCH', token: token(), headers: { Prefer: 'return=representation' },
              body: { price_egp: price }
            });
          }
          return request('/rest/v1/worker_services', {
            method: 'POST', token: token(), headers: { Prefer: 'return=representation' },
            body: { worker_id: id, title_ar: 'زيارة وكشف', price_egp: price, sort_order: 1 }
          });
        });
      }

      var newId = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + '-0000-4000-8000-000000000000';
      return request('/rest/v1/profiles', {
        method: 'POST', token: token(), headers: { Prefer: 'return=representation' },
        body: { id: newId, full_name: name, phone: '+' + '20' + phone.slice(1), role: 'worker' }
      }).then(function () {
        return request('/rest/v1/workers', {
          method: 'POST', token: token(), headers: { Prefer: 'return=representation' },
          body: Object.assign({ id: newId }, workerBody)
        });
      }).then(function () {
        return request('/rest/v1/worker_services', {
          method: 'POST', token: token(), headers: { Prefer: 'return=representation' },
          body: { worker_id: newId, title_ar: 'زيارة وكشف', price_egp: price, sort_order: 1 }
        });
      });
    }).then(function () {
      return loadWorkers();
    }).then(function () {
      var wasEdit = !!state.editing;
      resetForm();
      msg(wasEdit ? 'التعديل اتحفظ' : 'الصنايعي اتضاف وظهر على الموقع', 'ok');
    }).catch(function (err) {
      msg(err.message || 'حصلت مشكلة');
    }).then(function () {
      btn.disabled = false;
      if (!state.editing) btn.textContent = 'إضافة الصنايعي';
    });
  }

  function removeWorker(id) {
    var w = state.workers.filter(function (x) { return x.id === id; })[0];
    if (!w) return;
    if (!confirm('حذف ' + (w.full_name || 'الصنايعي') + ' نهائياً؟')) return;
    request('/rest/v1/worker_services?worker_id=eq.' + id, { method: 'DELETE', token: token() })
      .then(function () { return request('/rest/v1/workers?id=eq.' + id, { method: 'DELETE', token: token() }); })
      .then(function () { return request('/rest/v1/profiles?id=eq.' + id, { method: 'DELETE', token: token() }); })
      .then(function () { return loadWorkers(); })
      .then(function () { msg('اتحذف من الموقع', 'ok'); })
      .catch(function (err) { msg('مش عارف أحذفه: ' + (err.message || '')); });
  }

  function enterAdmin(name) {
    el('loginCard').classList.add('hidden');
    el('adminArea').classList.remove('hidden');
    el('logout').classList.remove('hidden');
    el('who').textContent = 'داخل كإدارة' + (name ? ' · ' + name : '');
    loadCrafts().then(loadWorkers).catch(function (err) { msg(err.message); });
  }

  // ---------- wiring ----------
  el('loginBtn').addEventListener('click', function () {
    var email = el('email').value.trim();
    var password = el('password').value;
    if (!email || !password) return msg('اكتب الإيميل وكلمة السر');
    el('loginBtn').disabled = true;
    msg('');
    login(email, password).then(function (profile) {
      el('password').value = '';
      enterAdmin(profile.full_name);
    }).catch(function (err) {
      msg(err.message || 'الدخول فشل');
    }).then(function () { el('loginBtn').disabled = false; });
  });
  el('password').addEventListener('keydown', function (e) { if (e.key === 'Enter') el('loginBtn').click(); });

  el('logout').addEventListener('click', signOut);
  el('saveBtn').addEventListener('click', save);
  el('cancelBtn').addEventListener('click', function () { resetForm(); msg(''); });
  el('w_photo_btn').addEventListener('click', function () { el('w_photo').click(); });
  el('w_photo').addEventListener('change', function () {
    var file = el('w_photo').files && el('w_photo').files[0];
    if (!file) return;
    state.photoFile = file;
    el('w_photo_prev').src = URL.createObjectURL(file);
  });

  // resume an admin session, but re-check the role before showing anything
  if (token() && uid()) {
    request('/rest/v1/profiles?id=eq.' + uid() + '&select=id,full_name,role', { token: token() })
      .then(function (rows) {
        var p = rows && rows[0];
        if (p && p.role === 'admin') enterAdmin(p.full_name);
        else signOut();
      })
      .catch(signOut);
  }
})();
