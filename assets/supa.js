/* Direct Supabase backend, used when no Node API host is configured.
   Same paths the API exposes, translated to Supabase REST + Auth calls. */
(function () {
  var CFG = window.APP_CONFIG || {};
  var URL_BASE = (CFG.SUPABASE_URL || '').replace(/\/$/, '');
  var KEY = CFG.SUPABASE_KEY || '';

  function phoneToEmail(raw) {
    var digits = String(raw || '').replace(/[^\d+]/g, '');
    var local = digits.indexOf('+20') === 0 ? digits.slice(3)
      : digits.indexOf('20') === 0 ? digits.slice(2)
      : digits.replace(/^0/, '');
    return '20' + local + '@phone.elmoslehathy.app';
  }

  function authHeaders(token) {
    var headers = { apikey: KEY, 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    else headers.Authorization = 'Bearer ' + KEY;
    return headers;
  }

  function request(path, options) {
    options = options || {};
    return fetch(URL_BASE + path, {
      method: options.method || 'GET',
      headers: Object.assign(authHeaders(options.token), options.headers || {}),
      body: options.body ? JSON.stringify(options.body) : undefined
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
        if (!res.ok) {
          var err = new Error((data && (data.error_description || data.msg || data.message || data.error)) || 'حصلت مشكلة، حاول تاني');
          err.status = res.status;
          throw err;
        }
        return data;
      });
    });
  }

  function profileOf(token, userId) {
    return request('/rest/v1/profiles?select=id,phone,full_name,role,avatar_url&id=eq.' + userId, { token: token })
      .then(function (rows) { return (rows && rows[0]) || null; });
  }

  function session(accessToken, refreshToken, userId) {
    return profileOf(accessToken, userId).then(function (profile) {
      return { access_token: accessToken, refresh_token: refreshToken, profile: profile };
    });
  }

  function refreshSession(refreshToken) {
    return request('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      body: { refresh_token: refreshToken }
    });
  }

  function login(phone, password) {
    return request('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: { email: phoneToEmail(phone), password: password }
    }).then(function (data) { return session(data.access_token, data.refresh_token, data.user.id); });
  }

  function signup(body) {
    return request('/auth/v1/signup', {
      method: 'POST',
      body: {
        email: phoneToEmail(body.phone),
        password: body.password,
        data: { phone: String(body.phone).indexOf('+') === 0 ? body.phone : '+' + String(body.phone).replace(/^0/, '20'), full_name: body.full_name, role: 'customer' }
      }
    }).then(function (data) {
      if (data.access_token) return session(data.access_token, data.refresh_token, data.user.id);
      return login(body.phone, body.password);
    });
  }

  var SELECT_BOOKING = 'id,customer_id,worker_id,status,scheduled_date,scheduled_slot,address_text,description,' +
    'service_price_egp,booking_fee_egp,total_egp,payment_method,created_at,' +
    'worker:worker_directory!bookings_worker_id_fkey(full_name,craft_name,photo_url,whatsapp_phone),' +
    'service:worker_services(title_ar,price_egp)';

  function handle(path, options) {
    var token = options.token;
    var body = options.body;

    if (path === '/api/auth/login') return login(body.phone, body.password);
    if (path === '/api/auth/signup') return signup(body);
    if (path === '/api/config') {
      return request('/rest/v1/platform_settings?select=booking_fee_egp&id=eq.true').then(function (rows) {
        return { booking_fee_egp: (rows && rows[0] && rows[0].booking_fee_egp) || 20 };
      });
    }
    if (path === '/api/crafts') {
      return request('/rest/v1/crafts?select=id,slug,name_ar,icon,min_price_egp,sort_order&order=sort_order.asc')
        .then(function (rows) { return { crafts: rows || [] }; });
    }
    if (path.indexOf('/api/workers?') === 0 || path === '/api/workers') {
      var craft = (path.split('craft=')[1] || '').split('&')[0];
      var query = '/rest/v1/worker_directory?select=*&order=rating.desc' + (craft ? '&craft_slug=eq.' + encodeURIComponent(decodeURIComponent(craft)) : '');
      return request(query).then(function (rows) { return { workers: rows || [] }; });
    }
    if (path.indexOf('/api/workers/') === 0) {
      var id = path.slice('/api/workers/'.length);
      return Promise.all([
        request('/rest/v1/worker_directory?select=*&id=eq.' + encodeURIComponent(id)),
        request('/rest/v1/worker_services?select=id,title_ar,price_egp,sort_order&worker_id=eq.' + encodeURIComponent(id) + '&order=sort_order.asc'),
        request('/rest/v1/reviews?select=id,rating,comment,created_at,customer:profiles!reviews_customer_id_fkey(full_name)&worker_id=eq.' + encodeURIComponent(id) + '&order=created_at.desc&limit=10')
      ]).then(function (parts) {
        if (!parts[0] || !parts[0][0]) throw new Error('الصنايعي مش موجود');
        return { worker: parts[0][0], services: parts[1] || [], reviews: parts[2] || [] };
      });
    }
    if (path === '/api/me' && options.method === 'PATCH') {
      return request('/rest/v1/profiles?id=eq.' + options.userId, {
        method: 'PATCH',
        token: token,
        headers: { Prefer: 'return=representation' },
        body: { full_name: body.full_name }
      }).then(function (rows) { return { profile: (rows && rows[0]) || null }; });
    }
    if (path === '/api/me') {
      return request('/rest/v1/profiles?select=id,phone,full_name,role,avatar_url&id=eq.' + options.userId, { token: token })
        .then(function (rows) {
          return request('/rest/v1/addresses?select=line,area&profile_id=eq.' + options.userId + '&order=is_default.desc&limit=1', { token: token })
            .then(function (addresses) {
              var address = addresses && addresses[0] ? [addresses[0].line, addresses[0].area].filter(Boolean).join('، ') : null;
              return { profile: (rows && rows[0]) || null, address: address };
            });
        });
    }
    if (path === '/api/bookings' && (!options.method || options.method === 'GET')) {
      return request('/rest/v1/bookings?select=' + encodeURIComponent(SELECT_BOOKING) + '&order=created_at.desc', { token: token })
        .then(function (rows) { return { bookings: rows || [] }; });
    }
    if (path === '/api/bookings' && options.method === 'POST') {
      return request('/rest/v1/bookings', {
        method: 'POST',
        token: token,
        headers: { Prefer: 'return=representation' },
        body: {
          customer_id: options.userId,
          worker_id: body.worker_id,
          service_id: body.service_id,
          address_text: body.address_text,
          description: body.description || null,
          scheduled_date: body.scheduled_date,
          scheduled_slot: body.scheduled_slot,
          payment_method: body.payment_method,
          service_price_egp: body.service_price_egp || 0
        }
      }).then(function (rows) { return { booking: rows && rows[0] }; });
    }
    if (path.indexOf('/api/bookings/') === 0 && path.indexOf('/status') < 0) {
      var oneBooking = path.slice('/api/bookings/'.length);
      return request('/rest/v1/bookings?select=' + encodeURIComponent(SELECT_BOOKING) + '&id=eq.' + encodeURIComponent(oneBooking), { token: token })
        .then(function (rows) {
          if (!rows || !rows[0]) throw new Error('الحجز مش موجود');
          return { booking: rows[0] };
        });
    }
    if (path.indexOf('/api/bookings/') === 0 && path.indexOf('/status') > 0) {
      var bookingId = path.slice('/api/bookings/'.length).replace('/status', '');
      return request('/rest/v1/bookings?id=eq.' + encodeURIComponent(bookingId), {
        method: 'PATCH',
        token: token,
        headers: { Prefer: 'return=representation' },
        body: { status: body.status }
      }).then(function (rows) { return { booking: rows && rows[0] }; });
    }
    if (path === '/api/addresses' && (!options.method || options.method === 'GET')) {
      return request('/rest/v1/addresses?select=id,line,area,is_default&profile_id=eq.' + options.userId + '&order=is_default.desc', { token: token })
        .then(function (rows) { return { addresses: rows || [] }; });
    }
    if (path === '/api/addresses' && options.method === 'POST') {
      return request('/rest/v1/addresses', {
        method: 'POST', token: token, headers: { Prefer: 'return=representation' },
        body: { profile_id: options.userId, line: body.line, area: body.area || null, is_default: !!body.is_default }
      }).then(function (rows) { return { address: (rows && rows[0]) || null }; });
    }
    if (path.indexOf('/api/addresses/') === 0 && options.method === 'DELETE') {
      var addrId = path.slice('/api/addresses/'.length);
      return request('/rest/v1/addresses?id=eq.' + encodeURIComponent(addrId), { method: 'DELETE', token: token })
        .then(function () { return { ok: true }; });
    }
    if (path === '/api/reviews') {
      return request('/rest/v1/reviews', {
        method: 'POST',
        token: token,
        headers: { Prefer: 'return=representation' },
        body: {
          booking_id: body.booking_id,
          customer_id: options.userId,
          worker_id: body.worker_id,
          rating: body.rating,
          comment: body.comment || null
        }
      }).then(function (rows) { return { review: rows && rows[0] }; });
    }
    throw new Error('unknown endpoint ' + path);
  }

  window.SupaBackend = { handle: handle, phoneToEmail: phoneToEmail, refresh: refreshSession, configured: Boolean(URL_BASE && KEY) };
})();
