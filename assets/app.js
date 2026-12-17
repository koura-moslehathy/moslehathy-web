/* El Moslehathy — web app. Plain JS, no build step, talks to the Node API. */
(function () {
  var CFG = window.APP_CONFIG || {};
  var API = (CFG.API_BASE || '').replace(/\/$/, '');
  var SESSION_KEY = 'moslehathy.session';

  function getSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) { return null; }
  }
  function setSession(s) {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  }
  function token() { var s = getSession(); return s && s.access_token; }
  function requireAuth() {
    if (!token()) { location.replace('login.html'); return false; }
    return true;
  }

  function api(path, options) {
    options = options || {};
    if (!API && window.SupaBackend && window.SupaBackend.configured) {
      var stored = getSession();
      var ctx = Object.assign({}, options, {
        token: stored && stored.access_token,
        userId: stored && stored.profile && stored.profile.id
      });
      return window.SupaBackend.handle(path, ctx).catch(function (err) {
        // The access token lives one hour. Renew it instead of showing the user an error.
        var expired = err && (err.status === 401 || /jwt|token|expired/i.test(err.message || ''));
        if (!expired || !stored || !stored.refresh_token || !window.SupaBackend.refresh) throw err;
        return window.SupaBackend.refresh(stored.refresh_token).then(function (fresh) {
          var next = Object.assign({}, stored, {
            access_token: fresh.access_token,
            refresh_token: fresh.refresh_token || stored.refresh_token
          });
          setSession(next);
          ctx.token = next.access_token;
          return window.SupaBackend.handle(path, ctx);
        }).catch(function () {
          setSession(null);
          if (location.pathname.indexOf('login.html') < 0) location.replace('login.html');
          throw err;
        });
      });
    }
    var headers = { 'Content-Type': 'application/json' };
    if (token()) headers.Authorization = 'Bearer ' + token();
    return fetch(API + path, {
      method: options.method || 'GET',
      headers: headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
        if (!res.ok) {
          var err = new Error((data && (data.error || data.message)) || 'حصلت مشكلة، حاول تاني');
          err.status = res.status;
          if (res.status === 401 && token()) { setSession(null); location.replace('login.html'); }
          throw err;
        }
        return data;
      });
    });
  }

  // Craft rows carry icon names that do not always match the icon set the pages ship
  // (the seed says tool/zap/wind, the sprite has wrench/bolt/snow). Map them, and fall
  // back to the wrench when a name has no icon at all, so a tile is never blank.
  var CRAFT_ICONS = { tool: 'wrench', zap: 'bolt', wind: 'snow', plumbing: 'wrench', electric: 'bolt', cooling: 'snow' };
  function craftIcon(name) {
    var id = CRAFT_ICONS[name] || name || 'wrench';
    if (!document.getElementById('i-' + id)) id = 'wrench';
    return id;
  }

  function el(sel, root) { return (root || document).querySelector(sel); }
  function els(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(value) { return Number(value || 0).toLocaleString('en-US'); }
  function money(value) { return num(value) + ' جنيه'; }
  function notice(message, kind) {
    var host = el('#notice');
    if (!host) { alert(message); return; }
    host.className = 'notice ' + (kind || '');
    host.textContent = message;
    host.classList.remove('hidden');
  }
  function clearNotice() { var host = el('#notice'); if (host) host.classList.add('hidden'); }
  function param(name) { return new URLSearchParams(location.search).get(name); }
  var AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  function isoDate(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function shortDate(iso) {
    var parts = iso.split('-').map(Number);
    var target = new Date(parts[0], parts[1] - 1, parts[2]);
    var today = new Date();
    var a = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
    var b = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    var diff = Math.round((a - b) / 86400000);
    if (diff === 0) return 'النهارده';
    if (diff === 1) return 'بكره';
    if (diff === -1) return 'امبارح';
    return AR_DAYS[target.getDay()] + ' ' + target.getDate();
  }
  function photoFor(file) {
    var known = { 'w1.jpg': 'assets/img/w1.jpg', 'w2.jpg': 'assets/img/w2.jpg', 'w3.jpg': 'assets/img/w3.jpg' };
    var value = String(file == null ? '' : file).trim();
    if (!value) return 'assets/img/w1.jpg';
    if (/^https?:\/\//i.test(value) || /^data:image\//i.test(value) || value.indexOf('assets/') === 0) return value;
    return known[value] || 'assets/img/w1.jpg';
  }
  function paymentLabel(method) {
    var map = { wallet: 'تحويل على المحفظة', vodafone_cash: 'تحويل على المحفظة', cash_on_delivery: 'كاش عند الاستلام' };
    return map[method] || 'تحويل على المحفظة';
  }
  function stars(n) {
    var count = n || 5, out = '';
    for (var i = 0; i < count; i++) out += '<svg class="ic" style="width:12px;height:12px;fill:#F59E0B;color:#F59E0B"><use href="#i-star"/></svg>';
    return '<div class="stars">' + out + '</div>';
  }
  function statusPill(status) {
    var map = {
      waiting: ['pend', 'في انتظار الصنايعي'],
      on_the_way: ['road', 'في الطريق'],
      done: ['done', 'تم'],
      cancelled: ['pend', 'ملغي']
    };
    var m = map[status] || map.waiting;
    return '<span class="pill ' + m[0] + '"><i></i>' + m[1] + '</span>';
  }
  function waLink(phone, text) {
    var digits = String(phone || '').replace(/\D/g, '');
    return 'https://wa.me/' + digits + (text ? '?text=' + encodeURIComponent(text) : '');
  }
  function phoneDisplay(phone) {
    var digits = String(phone || '').replace(/\D/g, '');
    var local = digits.indexOf('20') === 0 ? '0' + digits.slice(2) : digits;
    if (local.length !== 11) return phone || '';
    return local.slice(0, 4) + ' ' + local.slice(4, 7) + ' ' + local.slice(7);
  }
  function field(label, inputHtml) {
    return '<label class="fld"><span>' + label + '</span>' + inputHtml + '</label>';
  }

  var pages = {};

  pages['splash'] = function () {
    setTimeout(function () { location.replace(token() ? 'home.html' : 'login.html'); }, 1200);
  };

  pages['signup'] = function () {
    el('#formFields').innerHTML =
      field('الاسم بالكامل', '<input id="full_name" placeholder="محمد كوره" autocomplete="name">') +
      '<label class="fld"><span>رقم الموبايل</span><input id="phone" inputmode="tel" placeholder="01012345678"><div class="pfx">+20</div></label>' +
      field('كلمة السر', '<input id="password" type="password" placeholder="••••••••" autocomplete="new-password">') +
      field('تأكيد كلمة السر', '<input id="confirm" type="password" placeholder="••••••••" autocomplete="new-password">');

    var agree = el('#agreeBox');
    var agreed = true;
    agree.addEventListener('click', function () {
      agreed = !agreed;
      agree.style.background = agreed ? '#F97316' : '#fff';
      agree.style.border = agreed ? '0' : '1.5px solid #E7EDF5';
      agree.innerHTML = agreed ? '<svg class="ic" style="width:11px;height:11px;stroke:#fff;stroke-width:3.6;fill:none"><use href="#i-check"/></svg>' : '';
    });

    el('#submit').addEventListener('click', function () {
      clearNotice();
      var full_name = el('#full_name').value.trim();
      var password = el('#password').value;
      if (full_name.length < 2) return notice('اكتب اسمك بالكامل', 'err');
      var phoneLocal = String(el('#phone').value || '').replace(/\D/g, '');
      if (phoneLocal.length !== 11 || phoneLocal.charAt(0) !== '0') return notice('رقم الموبايل لازم 11 رقم ويبدأ بـ 0', 'err');
      if (password.length < 8) return notice('كلمة السر لازم 8 حروف أو أرقام على الأقل', 'err');
      if (password !== el('#confirm').value) return notice('كلمة السر والتأكيد مش زي بعض', 'err');
      if (!agreed) return notice('لازم توافق على الشروط والأحكام', 'err');

      var btn = el('#submit');
      btn.disabled = true;
      btn.textContent = 'بنعمل الحساب…';
      api('/api/auth/signup', { method: 'POST', body: { full_name: full_name, phone: phoneLocal, password: password } })
        .then(function (data) { setSession(data); location.replace('home.html'); })
        .catch(function (err) {
          btn.disabled = false;
          btn.textContent = 'إنشاء الحساب';
          notice(err.message, 'err');
        });
    });
  };

  pages['login'] = function () {
    el('#formFields').innerHTML =
      '<label class="fld"><span>رقم الموبايل</span><input id="phone" inputmode="tel" placeholder="01012345678"><div class="pfx">+20</div></label>' +
      field('كلمة السر', '<input id="password" type="password" placeholder="••••••••" autocomplete="current-password">');

    function submit() {
      clearNotice();
      var btn = el('#submit');
      btn.disabled = true;
      btn.textContent = 'بندخّلك…';
      api('/api/auth/login', { method: 'POST', body: { phone: el('#phone').value.trim(), password: el('#password').value } })
        .then(function (data) { setSession(data); location.replace('home.html'); })
        .catch(function (err) {
          btn.disabled = false;
          btn.textContent = 'دخول';
          notice(err.message, 'err');
        });
    }
    el('#submit').addEventListener('click', submit);
    el('#password').addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
  };

  // ---------- location / governorates ----------
  var LOC_KEY = 'moslehathy.loc';
  function getLoc() {
    try { return JSON.parse(localStorage.getItem(LOC_KEY) || 'null'); } catch (e) { return null; }
  }
  function setLoc(loc) {
    try { localStorage.setItem(LOC_KEY, JSON.stringify(loc)); } catch (e) {}
  }
  function govBySlug(slug) {
    return (window.EGYPT || []).filter(function (x) { return x.slug === slug; })[0] || null;
  }
  function govName(slug) { var g = govBySlug(slug); return g ? g.name : 'كل مصر'; }
  function normAr(t) {
    return String(t || '')
      .replace(/محافظة|محافظه/g, '')
      .replace(/\s+/g, ' ')
      .replace(/^ال/, '')
      .trim();
  }
  function matchGov(raw) {
    var n = normAr(raw);
    if (!n) return null;
    var hit = null;
    (window.EGYPT || []).some(function (g) {
      if (normAr(g.name) === n) { hit = g; return true; }
      return false;
    });
    if (hit) return hit;
    (window.EGYPT || []).some(function (g) {
      var gn = normAr(g.name);
      if (n.indexOf(gn) > -1 || gn.indexOf(n) > -1) { hit = g; return true; }
      return false;
    });
    return hit;
  }
  function renderLocChip() {
    var chip = document.getElementById('locText');
    if (!chip) return;
    var loc = getLoc();
    if (loc && loc.city) chip.textContent = loc.city;
    else if (loc && loc.gov && loc.gov !== 'all') chip.textContent = govName(loc.gov);
    else chip.textContent = 'كل مصر';
  }
  function openAreaPicker(done) {
    var old = document.getElementById('areaPicker');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var wrap = document.createElement('div');
    wrap.id = 'areaPicker';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:120;display:flex;align-items:flex-end;background:rgba(15,23,42,.45)';
    wrap.innerHTML =
      '<div style="background:#fff;width:100%;max-height:84%;border-radius:20px 20px 0 0;display:flex;flex-direction:column;overflow:hidden">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;padding:14px 16px 6px">' +
          '<b style="font-size:15px;font-weight:900;color:#0F172A">اختار منطقتك</b>' +
          '<button type="button" id="apClose" style="border:0;background:#F1F5F9;border-radius:10px;padding:6px 10px;font-family:Cairo,sans-serif;font-weight:800;font-size:12px;color:#334155">قفل</button>' +
        '</div>' +
        '<div style="padding:0 16px 8px">' +
          '<button type="button" id="apGeo" style="width:100%;border:1px solid #FED7AA;background:#FFF7ED;border-radius:14px;padding:11px 12px;font-family:Cairo,sans-serif;font-weight:900;font-size:13px;color:#C2410C">استخدم موقعي دلوقتي</button>' +
          '<div id="apHint" style="font-size:11px;color:#5C6878;font-weight:700;text-align:center;margin-top:6px;min-height:14px"></div>' +
        '</div>' +
        '<div id="apList" style="overflow-y:auto;padding:0 10px 16px"></div>' +
        '<div style="padding:6px 16px 12px;font-size:10px;color:#7A8598;font-weight:700;text-align:center">بيانات المواقع من OpenStreetMap</div>' +
      '</div>';
    document.body.appendChild(wrap);

    function close() { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); }
    function finish(loc) { setLoc(loc); close(); if (done) done(loc); }
    function row(label, sub, onClick) {
      var b = document.createElement('button');
      b.type = 'button';
      b.style.cssText = 'display:flex;align-items:center;justify-content:space-between;width:100%;border:0;border-bottom:1px solid #EDF1F7;background:#fff;padding:12px 8px;font-family:Cairo,sans-serif;font-weight:800;font-size:13px;color:#0F172A;text-align:right';
      b.innerHTML = '<span>' + label + '</span>' + (sub ? '<span style="font-size:11px;font-weight:700;color:#5C6878">' + sub + '</span>' : '');
      b.addEventListener('click', onClick);
      return b;
    }
    function showGovs() {
      var list = document.getElementById('apList');
      list.innerHTML = '';
      list.appendChild(row('كل مصر', '', function () { finish({ gov: 'all', city: null }); }));
      (window.EGYPT || []).forEach(function (g) {
        list.appendChild(row(g.name, g.cities.length + ' منطقة', function () { showCities(g); }));
      });
    }
    function showCities(g) {
      var list = document.getElementById('apList');
      list.innerHTML = '';
      list.appendChild(row('رجوع', g.name, showGovs));
      list.appendChild(row('المحافظة كلها', g.name, function () { finish({ gov: g.slug, city: g.name }); }));
      g.cities.forEach(function (c) {
        list.appendChild(row(c, g.name, function () { finish({ gov: g.slug, city: c }); }));
      });
    }
    document.getElementById('apClose').addEventListener('click', close);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) close(); });
    document.getElementById('apGeo').addEventListener('click', function () {
      var hint = document.getElementById('apHint');
      if (!navigator.geolocation) { hint.textContent = 'المتصفح مش بيدعم تحديد الموقع، اختار من القايمة.'; return; }
      hint.textContent = 'بندور على موقعك…';
      navigator.geolocation.getCurrentPosition(function (pos) {
        var lat = pos.coords.latitude, lon = pos.coords.longitude;
        fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=ar&lat=' + lat + '&lon=' + lon)
          .then(function (r) { return r.json(); })
          .then(function (j) {
            var a = (j && j.address) || {};
            var m = matchGov(a.state || a.region || a.county || '');
            if (!m) { hint.textContent = 'معرفناش نحول موقعك لمحافظة، اختار من القايمة.'; return; }
            var city = a.city || a.town || a.village || a.suburb || a.county || '';
            finish({ gov: m.slug, city: city || m.name, lat: lat, lon: lon });
          })
          .catch(function () { hint.textContent = 'مش قادرين نوصل لخدمة المواقع، اختار من القايمة.'; });
      }, function () {
        hint.textContent = 'مقدرناش نعرف موقعك، اختار منطقتك من القايمة.';
      }, { timeout: 9000, maximumAge: 600000 });
    });
    showGovs();
  }

  pages['home'] = function () {
    if (!requireAuth()) return;
    var session = getSession();
    el('#greetName').textContent = (session.profile && session.profile.full_name ? session.profile.full_name.split(' ')[0] : 'بيك');
    var state = { craft: null, workers: [], crafts: [], search: '', loc: getLoc() };

    function renderCrafts() {
      el('#cats').innerHTML = state.crafts.map(function (c, i) {
        var on = state.craft === c.slug;
        return '<div class="cat c' + (i + 1) + '" data-slug="' + esc(c.slug) + '" style="' + (on ? 'border-color:#F97316;background:#FFFAF5' : '') + '">' +
          '<div class="cir"><svg class="ic" style="width:23px;height:23px;fill:#fff;stroke:#fff;stroke-width:1.6;stroke-linejoin:round"><use href="#i-' + esc(craftIcon(c.icon)) + '"/></svg></div>' +
          '<b>' + esc(c.name_ar) + '</b><i>من ' + num(c.min_price_egp) + ' جنيه</i></div>';
      }).join('');
      els('#cats .cat').forEach(function (node) {
        node.addEventListener('click', function () {
          var slug = node.getAttribute('data-slug');
          state.craft = state.craft === slug ? null : slug;
          renderCrafts();
          loadWorkers();
        });
      });
    }

    function distText(w) {
      var loc = state.loc;
      if (loc && loc.lat != null && loc.lon != null && w.lat != null && w.lng != null) {
        var R = 6371;
        var dLat = (Number(w.lat) - Number(loc.lat)) * Math.PI / 180;
        var dLon = (Number(w.lng) - Number(loc.lon)) * Math.PI / 180;
        var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos(Number(loc.lat) * Math.PI / 180) * Math.cos(Number(w.lat) * Math.PI / 180) *
          Math.sin(dLon / 2) * Math.sin(dLon / 2);
        var km = 2 * R * Math.asin(Math.sqrt(a));
        if (km < 1) return 'أقل من كيلو';
        return (km < 10 ? km.toFixed(1) : String(Math.round(km))) + ' كم';
      }
      if (w.distance_km != null && w.distance_km !== '') return w.distance_km + ' كم';
      return '';
    }

    function renderWorkers() {
      var gov = state.loc && state.loc.gov && state.loc.gov !== 'all' ? state.loc.gov : null;
      var list = state.workers.filter(function (w) {
        if (gov && w.governorate !== gov) return false;
        if (!state.search) return true;
        return (w.full_name || '').indexOf(state.search) > -1 || (w.craft_name || '').indexOf(state.search) > -1;
      });
      if (!list.length) {
        el('#workerList').innerHTML = gov
          ? '<div class="empty">مفيش صنايعية في ' + esc(govName(gov)) + ' لسه<br>جرّب محافظة تانية أو شوف كل مصر.</div>'
          : '<div class="empty">مفيش صنايعية هنا<br>جرّب تصنيف تاني.</div>';
        return;
      }
      el('#workerList').innerHTML = list.map(function (w) {
        return '<article class="wcard" data-id="' + esc(w.id) + '">' +
          '<div class="wphoto"><img src="' + photoFor(w.photo_url) + '" alt=""><span class="dot"></span></div>' +
          '<div class="winfo"><div class="wname">' + esc(w.full_name) + '</div>' +
          '<div class="wcraft">' + esc(w.craft_name) + (distText(w) ? ' <span style="color:#C3CAD6">•</span> <span class="num">' + esc(distText(w)) + '</span>' : '') + '</div>' +
          '<div class="wmeta">' + stars() + ' <span class="num">' + Number(w.rating).toFixed(1) + '</span> <u>(<span class="num">' + num(w.jobs_done) + '</span> شغلانة)</u></div></div>' +
          '<div class="wact"><div class="wprice">من <b><span class="num">' + num(w.min_price_egp) + '</span> جنيه</b></div>' +
          '<div class="wa" data-wa="' + esc(w.whatsapp_phone || w.phone) + '"><svg class="ic" style="width:14px;height:14px;fill:#fff"><use href="#i-wa"/></svg> واتساب</div></div></article>';
      }).join('');

      els('#workerList .wcard').forEach(function (card) {
        card.addEventListener('click', function (e) {
          if (e.target.closest('.wa')) return;
          location.href = 'details.html?id=' + encodeURIComponent(card.getAttribute('data-id'));
        });
      });
      els('#workerList .wa').forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          window.open(waLink(btn.getAttribute('data-wa'), 'السلام عليكم، محتاج صنايعي'), '_blank');
        });
      });
    }

    function loadWorkers() {
      el('#workerList').innerHTML = '<div class="loading">بنجيب الصنايعية…</div>';
      api('/api/workers' + (state.craft ? '?craft=' + encodeURIComponent(state.craft) : ''))
        .then(function (data) { state.workers = data.workers || []; renderWorkers(); })
        .catch(function (err) { el('#workerList').innerHTML = '<div class="empty">' + esc(err.message) + '</div>'; });
    }

    api('/api/crafts').then(function (data) { state.crafts = data.crafts || []; renderCrafts(); }).catch(function () {});
    loadWorkers();
    el('#searchInput').addEventListener('input', function (e) { state.search = e.target.value.trim(); renderWorkers(); });
    el('#seeAll').addEventListener('click', function () {
      state.craft = null;
      state.search = '';
      el('#searchInput').value = '';
      renderCrafts();
      loadWorkers();
    });

    renderLocChip();
    var locBtn = el('#locBtn');
    if (locBtn) {
      locBtn.addEventListener('click', function () {
        openAreaPicker(function (loc) {
          state.loc = loc;
          setLoc(loc);
          renderLocChip();
          renderWorkers();
        });
      });
    }
  };

  pages['help'] = function () {
    var btn = el('#helpOrders');
    if (btn) btn.addEventListener('click', function () { location.href = 'orders.html'; });
  };

  pages['rating'] = function () {
    if (!requireAuth()) return;
    var bookingId = param('booking');
    var workerId = param('worker');
    var picked = 0;

    function paintStars() {
      el('#stars').innerHTML = [1, 2, 3, 4, 5].map(function (n) {
        var on = n <= picked;
        return '<button type="button" data-n="' + n + '" style="border:0;background:transparent;padding:2px">' +
          '<svg class="ic" style="width:34px;height:34px;fill:' + (on ? '#F59E0B' : '#E2E8F0') + '"><use href="#i-star"/></svg></button>';
      }).join('');
      els('#stars [data-n]').forEach(function (b) {
        b.addEventListener('click', function () {
          picked = Number(b.getAttribute('data-n'));
          paintStars();
        });
      });
    }
    paintStars();

    if (workerId) {
      api('/api/workers/' + encodeURIComponent(workerId)).then(function (d) {
        var w = d.worker || {};
        el('#rateCard').innerHTML = '<div class="ocard" style="padding:13px 14px;display:flex;align-items:center;gap:11px">' +
          '<img src="' + photoFor(w.photo_url) + '" alt="" style="width:52px;height:52px;border-radius:14px;object-fit:cover">' +
          '<div><div style="font-size:14px;font-weight:900;color:#0F172A">' + esc(w.full_name || '') + '</div>' +
          '<div style="font-size:11.5px;color:#5C6878;font-weight:700;margin-top:2px">' + esc(w.craft_name || '') + '</div></div></div>';
        el('#rateSub').textContent = 'شغلك مع ' + (w.full_name || 'الصنايعي') + ' خلص. قولنا رأيك.';
      }).catch(function () { el('#rateCard').innerHTML = ''; });
    } else {
      el('#rateCard').innerHTML = '';
    }

    el('#rateSave').addEventListener('click', function () {
      if (!picked) return notice('اختار عدد النجوم الأول', 'err');
      var btn = el('#rateSave');
      btn.disabled = true;
      btn.textContent = 'بنبعت…';
      api('/api/reviews', { method: 'POST', body: { booking_id: bookingId || null, worker_id: workerId, rating: picked, comment: el('#rateComment').value.trim() } })
        .then(function () {
          notice('شكراً! تقييمك اتحفظ', 'ok');
          setTimeout(function () { location.replace('orders.html'); }, 900);
        })
        .catch(function (e) {
          btn.disabled = false;
          btn.textContent = 'ابعث التقييم';
          notice(e.message, 'err');
        });
    });
  };

  pages['addresses'] = function () {
    if (!requireAuth()) return;
    var picked = null;
    function render(list) {
      var box = el('#addrList');
      if (!list.length) {
        box.innerHTML = '<div class="empty">مفيش عناوين محفوظة لسه<br>ضيف أول عنوان من تحت.</div>';
        return;
      }
      box.innerHTML = list.map(function (a) {
        return '<div class="ocard" style="padding:13px 14px;display:flex;align-items:flex-start;gap:10px;margin-bottom:9px">' +
          '<div style="flex:1"><div style="font-size:13px;font-weight:800;color:#0F172A;line-height:1.7">' + esc(a.line) + '</div>' +
          '<div style="font-size:11.5px;color:#5C6878;font-weight:700;margin-top:2px">' + esc(a.area || '') + '</div></div>' +
          '<button type="button" data-del="' + esc(a.id) + '" style="border:0;background:#FEF2F2;color:#B91C1C;border-radius:10px;padding:7px 10px;font-family:Cairo,sans-serif;font-weight:800;font-size:11.5px">حذف</button></div>';
      }).join('');
      els('#addrList [data-del]').forEach(function (b) {
        b.addEventListener('click', function () {
          api('/api/addresses/' + encodeURIComponent(b.getAttribute('data-del')), { method: 'DELETE' })
            .then(load).catch(function (e) { notice(e.message, 'err'); });
        });
      });
    }
    function load() {
      api('/api/addresses').then(function (d) { render(d.addresses || []); })
        .catch(function (e) { el('#addrList').innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
    }
    el('#aArea').addEventListener('click', function () {
      openAreaPicker(function (loc) {
        picked = loc;
        var txt = loc.city || govName(loc.gov);
        el('#aAreaText').textContent = txt;
        el('#aAreaText').style.color = '#0F172A';
      });
    });
    el('#aSave').addEventListener('click', function () {
      var line = el('#aLine').value.trim();
      if (line.length < 6) return notice('اكتب العنوان بالتفصيل', 'err');
      api('/api/addresses', { method: 'POST', body: { line: line, area: picked ? (picked.city || govName(picked.gov)) : null } })
        .then(function () {
          el('#aLine').value = '';
          picked = null;
          el('#aAreaText').textContent = 'المنطقة';
          el('#aAreaText').style.color = '#5C6878';
          notice('العنوان اتحفظ', 'ok');
          load();
        })
        .catch(function (e) { notice(e.message, 'err'); });
    });
    load();
  };

  pages['details'] = function () {
    if (!requireAuth()) return;
    var id = param('id');
    if (!id) { location.replace('home.html'); return; }

    el('#backBtn').addEventListener('click', function () {
      if (history.length > 1) history.back(); else location.href = 'home.html';
    });

    var FAV_KEY = 'moslehathy.favs';
    function favList() { try { return JSON.parse(localStorage.getItem(FAV_KEY) || '[]'); } catch (e) { return []; } }
    function paintFav() {
      var on = favList().indexOf(id) > -1;
      el('#favBtn').classList.toggle('on', on);
      el('#favBtn').setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    el('#favBtn').addEventListener('click', function () {
      var list = favList(), at = list.indexOf(id);
      if (at > -1) { list.splice(at, 1); notice('شلناه من المفضلة', 'ok'); }
      else { list.push(id); notice('اتضاف للمفضلة', 'ok'); }
      localStorage.setItem(FAV_KEY, JSON.stringify(list));
      paintFav();
    });
    paintFav();

    var state = { reviews: [], expanded: false, selected: null };

    function renderReviews() {
      var reviews = state.reviews || [];
      var shown = state.expanded ? reviews : reviews.slice(0, 2);
      el('#reviewList').innerHTML = shown.map(function (r) {
        var who = (r.customer && r.customer.full_name) || 'عميل';
        return '<div class="review"><div class="rhead"><div class="rav">' + esc(who.slice(0, 1)) + '</div>' +
          '<div class="rname"><b>' + esc(who) + '</b><i>من ' + esc(String(r.created_at || '').slice(0, 10)) + '</i></div>' +
          stars(r.rating) + '</div>' + (r.comment ? '<p>' + esc(r.comment) + '</p>' : '') + '</div>';
      }).join('') || '<div class="empty">لسه مفيش تقييمات</div>';
      var toggle = el('#reviewToggle');
      if (reviews.length > 2) {
        toggle.classList.remove('hidden');
        toggle.innerHTML = state.expanded ? 'أقل' : ('شوف الكل (<span class="num">' + num(reviews.length) + '</span>)');
      } else {
        toggle.classList.add('hidden');
      }
    }
    el('#reviewToggle').addEventListener('click', function () {
      state.expanded = !state.expanded;
      renderReviews();
    });

    Promise.all([api('/api/workers/' + encodeURIComponent(id)), api('/api/config')]).then(function (results) {
      var data = results[0];
      var cfg = results[1] || {};
      var w = data.worker;
      el('#feeNote').textContent = num(cfg.booking_fee_egp || 20);
      el('#workerName').textContent = w.full_name;
      el('#workerCraft').innerHTML = esc(w.headline || w.craft_name) + ' <span style="color:#5A6678">•</span> ' + esc(w.area || '');
      el('#rateValue').textContent = Number(w.rating || 0).toFixed(1);
      el('#rateCount').textContent = '(' + num((data.reviews || []).length) + ' تقييم)';
      el('#statJobs').textContent = num(w.jobs_done || 0);
      el('#statYears').innerHTML = '<span class="num">' + num(w.years_experience || 0) + '</span> سنين';
      el('#statYearsLabel').textContent = 'خبرة في ' + (w.craft_name || '');
      el('#statResponse').innerHTML = '<span class="num">' + num(w.response_minutes || 0) + '</span> دقايق';
      if (!w.is_available) el('#availPill').classList.add('hidden');

      var services = data.services || [];
      state.selected = services[0] ? services[0].id : null;
      el('#priceList').innerHTML = services.map(function (s, i) {
        return '<div class="prow" data-id="' + esc(s.id) + '" style="cursor:pointer' + (i === 0 ? ';background:#FFFAF5' : '') + '">' +
          '<span>' + esc(s.title_ar) + '</span><b><span class="num">' + num(s.price_egp) + '</span> جنيه</b></div>';
      }).join('') || '<div class="prow"><span>لسه مفيش أسعار</span></div>';

      els('#priceList .prow[data-id]').forEach(function (row) {
        row.addEventListener('click', function () {
          els('#priceList .prow').forEach(function (r) { r.style.background = '#fff'; });
          row.style.background = '#FFFAF5';
          state.selected = row.getAttribute('data-id');
        });
      });

      state.reviews = data.reviews || [];
      renderReviews();

      el('#bookBtn').addEventListener('click', function () {
        location.href = 'booking.html?id=' + encodeURIComponent(id) + (state.selected ? '&service=' + encodeURIComponent(state.selected) : '');
      });
      el('#waBtn').addEventListener('click', function () {
        window.open(waLink(w.whatsapp_phone || w.phone, 'السلام عليكم، عايز أحجز خدمة'), '_blank');
      });
    }).catch(function (err) { notice(err.message, 'err'); });
  };

  pages['booking'] = function () {
    if (!requireAuth()) return;
    var workerId = param('id');
    var serviceId = param('service');
    if (!workerId) { location.replace('home.html'); return; }

    var state = { fee: 20, service: null, date: isoDate(new Date()), slot: '2 م', payment: 'vodafone_cash' };
    var session = getSession();

    el('#fields').innerHTML =
      field('الاسم بالكامل', '<input id="f_name" value="' + esc((session.profile && session.profile.full_name) || '') + '">') +
      field('رقم الموبايل', '<input id="f_phone" inputmode="tel" value="' + esc(phoneDisplay(session.profile && session.profile.phone)) + '">') +
      '<label class="fld"><span>العنوان</span><input id="f_address" placeholder="6 أكتوبر، الحي الثاني، شارع النخيل، عمارة 12"><div class="pinb"><svg class="ic" style="width:15px;height:15px;stroke:#0F172A;fill:none;stroke-width:1.9"><use href="#i-pin"/></svg></div></label>' +
      '<label class="fld ta"><span>وصف المشكلة</span><textarea id="f_desc" placeholder="الحوض بينقط من تحت والمياه بتتجمع على الأرضية."></textarea></label>';

    var dates = [0, 1, 2].map(function (offset) {
      var d = new Date(); d.setDate(d.getDate() + offset); return isoDate(d);
    });
    el('#dateChips').innerHTML = dates.map(function (d, i) {
      return '<div class="chip' + (i === 0 ? ' on' : '') + '" data-date="' + d + '">' + shortDate(d) + '</div>';
    }).join('');
    els('#dateChips .chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        els('#dateChips .chip').forEach(function (c) { c.classList.remove('on'); });
        chip.classList.add('on');
        state.date = chip.getAttribute('data-date');
      });
    });

    var slots = ['10 ص', '12 م', '2 م', '4 م', '6 م'];
    el('#timeChips').innerHTML = slots.map(function (s) {
      return '<div class="chip' + (s === state.slot ? ' on' : '') + '" data-slot="' + s + '"><span class="num">' + s + '</span></div>';
    }).join('');
    els('#timeChips .chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        els('#timeChips .chip').forEach(function (c) { c.classList.remove('on'); });
        chip.classList.add('on');
        state.slot = chip.getAttribute('data-slot');
      });
    });

    el('#payRow').innerHTML = [
      { value: 'vodafone_cash', label: 'تحويل على المحفظة', icon: 'card' },
      { value: 'cash_on_delivery', label: 'كاش عند الاستلام', icon: 'cash' }
    ].map(function (option, index) {
      return '<div class="pay' + (index === 0 ? ' on' : '') + '" data-method="' + option.value + '">' +
        '<div class="pic"><svg class="ic" style="width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:1.9"><use href="#i-' + option.icon + '"/></svg></div>' +
        '<span>' + option.label + '</span>' +
        '<div class="tick"><svg class="ic" style="width:10px;height:10px;stroke:#fff;fill:none;stroke-width:3.2"><use href="#i-check"/></svg></div></div>';
    }).join('');

    els('#payRow .pay').forEach(function (pay) {
      pay.addEventListener('click', function () {
        els('#payRow .pay').forEach(function (p) { p.classList.remove('on'); });
        pay.classList.add('on');
        state.payment = pay.getAttribute('data-method');
      });
    });

    function renderSummary() {
      el('#sumService').textContent = money(state.service ? state.service.price_egp : 0);
      el('#sumFee').textContent = money(state.fee);
      el('#sumTotal').textContent = money((state.service ? state.service.price_egp : 0) + state.fee);
      el('#feeMini').textContent = money(state.fee);
    }

    Promise.all([api('/api/workers/' + encodeURIComponent(workerId)), api('/api/config')]).then(function (results) {
      var data = results[0];
      state.fee = (results[1] && results[1].booking_fee_egp) || 20;
      var services = data.services || [];
      state.service = services.filter(function (s) { return s.id === serviceId; })[0] || services[0] || null;
      el('#miniPhoto').src = photoFor(data.worker.photo_url);
      el('#miniName').textContent = data.worker.full_name;
      el('#miniCraft').innerHTML = esc(data.worker.craft_name) + ' ' + stars() + ' <span class="num">' + Number(data.worker.rating).toFixed(1) + '</span>';
      renderSummary();
      api('/api/me').then(function (me) {
        if (me && me.address && !el('#f_address').value) el('#f_address').value = me.address;
      }).catch(function () {});
    }).catch(function (err) { notice(err.message, 'err'); });

    el('#confirmBtn').addEventListener('click', function () {
      clearNotice();
      var address = el('#f_address').value.trim();
      if (address.length < 5) return notice('اكتب العنوان بالتفصيل', 'err');
      var btn = el('#confirmBtn');
      btn.disabled = true;
      btn.textContent = 'بنأكد الحجز…';
      api('/api/bookings', {
        method: 'POST',
        body: {
          worker_id: workerId,
          service_id: state.service ? state.service.id : null,
          address_text: address,
          description: el('#f_desc').value.trim(),
          scheduled_date: state.date,
          scheduled_slot: state.slot,
          payment_method: state.payment,
          service_price_egp: state.service ? state.service.price_egp : 0
        }
      }).then(function (data) {
        var created = data && data.booking && data.booking.id;
        location.href = created ? 'confirmed.html?id=' + encodeURIComponent(created) : 'orders.html?booked=1';
      })
        .catch(function (err) {
          btn.disabled = false;
          btn.textContent = 'تأكيد الحجز';
          notice(err.message, 'err');
        });
    });
  };

  pages['orders'] = function () {
    if (!requireAuth()) return;
    if (param('booked')) notice('تم الحجز، الصنايعي هيوصلك في الميعاد اللي اختارتوه.', 'ok');
    var all = [];
    var filter = 'all';

    function render() {
      var list = all.filter(function (b) {
        if (filter === 'active') return b.status === 'waiting' || b.status === 'on_the_way';
        if (filter === 'done') return b.status === 'done';
        return true;
      });
      var active = all.filter(function (b) { return b.status === 'waiting' || b.status === 'on_the_way'; }).length;
      var done = all.filter(function (b) { return b.status === 'done'; }).length;
      el('#orderSub').textContent = num(all.length) + ' طلبات · ' + active + ' جاري';
      el('#fAll').textContent = 'الكل (' + all.length + ')';
      el('#fActive').textContent = 'الجاري (' + active + ')';
      el('#fDone').textContent = 'تم (' + done + ')';

      if (!list.length) {
        el('#orderList').innerHTML = '<div class="empty">مفيش طلبات هنا<br>اختار صنايعي من الرئيسية واحجز أول خدمة.</div>';
        return;
      }
      el('#orderList').innerHTML = list.map(function (b) {
        var w = b.worker || {};
        var svc = b.service || {};
        var actions = '';
        if (b.status === 'waiting') {
          actions = '<button class="abtn agreen" data-wa="' + esc(w.whatsapp_phone) + '"><svg class="ic" style="width:14px;height:14px;fill:#fff"><use href="#i-wa"/></svg> واتساب</button>' +
            '<button class="abtn aghost" data-cancel="' + esc(b.id) + '"><svg class="ic" style="width:14px;height:14px;stroke:#0F172A;fill:none;stroke-width:1.9"><use href="#i-x"/></svg> إلغاء الطلب</button>';
        } else if (b.status === 'on_the_way') {
          actions = '<button class="abtn anavy" data-tel="' + esc(w.whatsapp_phone) + '"><svg class="ic" style="width:14px;height:14px;stroke:#fff;fill:none;stroke-width:1.9"><use href="#i-phone"/></svg> اتصل بيه</button>' +
            '<button class="abtn aghost" data-wa="' + esc(w.whatsapp_phone) + '"><svg class="ic" style="width:14px;height:14px;fill:#0F172A"><use href="#i-wa"/></svg> واتساب</button>';
        } else if (b.status === 'done') {
          actions = '<button class="abtn aorange" data-review="' + esc(b.id) + '" data-worker="' + esc(b.worker_id) + '"><svg class="ic" style="width:14px;height:14px;fill:#fff"><use href="#i-star"/></svg> قيّم الخدمة</button>' +
            '<button class="abtn aghost" data-again="' + esc(b.worker_id) + '"><svg class="ic" style="width:14px;height:14px;stroke:#0F172A;fill:none;stroke-width:1.9"><use href="#i-receipt"/></svg> احجز تاني</button>';
        } else {
          actions = '<button class="abtn aghost" data-again="' + esc(b.worker_id) + '">احجز تاني</button>';
        }
        return '<article class="ocard"><div class="ohead2"><img class="oava" src="' + photoFor(w.photo_url) + '" alt="">' +
          '<div class="owho"><b>' + esc(w.full_name || 'صنايعي') + '</b><i>' + esc(w.craft_name || '') + '</i></div>' + statusPill(b.status) + '</div>' +
          '<div class="oserv"><span>' + esc(svc.title_ar || 'خدمة') + '</span><b><span class="num">' + num(b.service_price_egp) + '</span> جنيه</b></div>' +
          '<div class="ometa"><div><svg class="ic" style="width:12px;height:12px;stroke:#94A3B8;fill:none;stroke-width:1.9"><use href="#i-clock"/></svg> ' +
          shortDate(b.scheduled_date) + '، ' + esc(b.scheduled_slot) + '</div>' +
          '<div><svg class="ic" style="width:12px;height:12px;stroke:#94A3B8;fill:none;stroke-width:1.9"><use href="#i-pin"/></svg> ' + esc(b.address_text) + '</div></div>' +
          '<div class="oact">' + actions + '</div></article>';
      }).join('');

      els('#orderList [data-wa]').forEach(function (btn) {
        btn.addEventListener('click', function () { window.open(waLink(btn.getAttribute('data-wa'), 'السلام عليكم، بخصوص الطلب'), '_blank'); });
      });
      els('#orderList [data-tel]').forEach(function (btn) {
        btn.addEventListener('click', function () { location.href = 'tel:' + btn.getAttribute('data-tel'); });
      });
      els('#orderList [data-again]').forEach(function (btn) {
        btn.addEventListener('click', function () { location.href = 'details.html?id=' + encodeURIComponent(btn.getAttribute('data-again')); });
      });
      els('#orderList [data-cancel]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (!confirm('متأكد إنك عايز تلغي الطلب؟')) return;
          api('/api/bookings/' + btn.getAttribute('data-cancel') + '/status', { method: 'PATCH', body: { status: 'cancelled' } })
            .then(load)
            .catch(function (err) { notice(err.message, 'err'); });
        });
      });
      els('#orderList [data-review]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          location.href = 'rating.html?booking=' + encodeURIComponent(btn.getAttribute('data-review')) +
            '&worker=' + encodeURIComponent(btn.getAttribute('data-worker'));
        });
      });
    }

    function load() {
      el('#orderList').innerHTML = '<div class="loading">بنجيب طلباتك…</div>';
      api('/api/bookings')
        .then(function (data) { all = data.bookings || []; render(); })
        .catch(function (err) { el('#orderList').innerHTML = '<div class="empty">' + esc(err.message) + '</div>'; });
    }

    [['#fAll', 'all'], ['#fActive', 'active'], ['#fDone', 'done']].forEach(function (pair) {
      el(pair[0]).addEventListener('click', function () {
        filter = pair[1];
        ['#fAll', '#fActive', '#fDone'].forEach(function (id) { el(id).classList.remove('on'); });
        el(pair[0]).classList.add('on');
        render();
      });
    });

    load();
  };

  pages['profile'] = function () {
    if (!requireAuth()) return;
    var session = getSession();
    var p = session.profile || {};
    var savedAddress = null;

    el('#pName').textContent = p.full_name || 'مستخدم';
    el('#pPhone').textContent = phoneDisplay(p.phone);
    el('#pAvatar').textContent = (p.full_name || 'م').trim().slice(0, 1);

    function openSheet(title, html) {
      el('#sheetTitle').textContent = title;
      el('#sheetBody').innerHTML = html;
      el('#psheet').classList.add('open');
    }
    function closeSheet() { el('#psheet').classList.remove('open'); }
    el('#sheetClose').addEventListener('click', closeSheet);
    el('#sheetScrim').addEventListener('click', closeSheet);

    api('/api/bookings').then(function (data) {
      var list = data.bookings || [];
      el('#pDone').textContent = num(list.filter(function (b) { return b.status === 'done'; }).length);
      var workers = {};
      list.forEach(function (b) { if (b.worker_id) workers[b.worker_id] = true; });
      el('#pWorkers').textContent = num(Object.keys(workers).length);
    }).catch(function () {});

    api('/api/me').then(function (me) { savedAddress = (me && me.address) || null; }).catch(function () {});

    el('#toOrders').addEventListener('click', function () { location.href = 'orders.html'; });

    el('#toAddresses').addEventListener('click', function () { location.href = 'addresses.html'; });
    el('#toHelp') && el('#toHelp').addEventListener('click', function () { location.href = 'help.html'; });
    el('#toAddressesX') && el('#toAddressesX').addEventListener('click', function () {
      openSheet('عناويني',
        (savedAddress
          ? '<div class="kv"><span>العنوان المحفوظ</span><b class="selectable">' + esc(savedAddress) + '</b></div>'
          : '<p>مفيش عنوان محفوظ لسه. أول عنوان تكتبه في الحجز بيتسجل هنا.</p>') +
        '<p>العنوان اللي بتكتبه وقت الحجز هو اللي الصنايعي بيوصله.</p>');
    });

    el('#toPayment').addEventListener('click', function () {
      openSheet('طريقة الدفع',
        '<div class="kv"><span>تحويل على المحفظة</span><b>رسوم الحجز</b></div>' +
        '<div class="kv"><span>كاش عند الاستلام</span><b>سعر الخدمة</b></div>' +
        '<p>رسوم الحجز بتتحول على رقم الدفع <b class="num selectable">01145237482</b> وقت الحجز، والباقي للصنايعي بعد الخدمة.</p>');
    });

    el('#toHelp').addEventListener('click', function () {
      openSheet('المساعدة والدعم',
        '<div class="kv"><span>إزاي أحجز صنايعي؟</span><b>اختار الصنايعي والخدمة والميعاد</b></div>' +
        '<div class="kv"><span>إزاي ألغي طلب؟</span><b>من طلباتي، زرار إلغاء الطلب</b></div>' +
        '<div class="kv"><span>رسوم الحجز</span><b>بتتحول على رقم الدفع</b></div>' +
        '<p>لو حصلت مشكلة مع صنايعي، كلّمنا من رقم حسابك وهنتابع الطلب.</p>');
    });

    el('#pEdit').addEventListener('click', function () {
      var name = prompt('اسمك بالكامل', p.full_name || '');
      if (!name || !name.trim()) return;
      var clean = name.trim();
      api('/api/me', { method: 'PATCH', body: { full_name: clean } }).then(function () {
        var s = getSession() || {};
        s.profile = Object.assign({}, s.profile, { full_name: clean });
        setSession(s);
        el('#pName').textContent = clean;
        el('#pAvatar').textContent = clean.slice(0, 1);
        notice('الاسم اتحدث', 'ok');
      }).catch(function (err) { notice(err.message, 'err'); });
    });

    el('#logout').addEventListener('click', function () {
      if (!confirm('تسجيل الخروج؟')) return;
      setSession(null);
      location.replace('login.html');
    });
  };

  pages['confirmed'] = function () {
    if (!requireAuth()) return;
    var id = param('id');
    el('#toOrders').addEventListener('click', function () { location.href = 'orders.html'; });
    el('#toHome').addEventListener('click', function () { location.href = 'home.html'; });
    if (!id) { location.replace('orders.html'); return; }

    api('/api/bookings/' + encodeURIComponent(id)).then(function (data) {
      var b = data.booking;
      var w = b.worker || {};
      var svc = b.service || {};
      var servicePrice = Number(b.service_price_egp || 0);
      var fee = Number(b.booking_fee_egp || 0);
      var total = Number(b.total_egp || (servicePrice + fee));
      el('#okNum').textContent = '#' + String(b.id).replace(/-/g, '').slice(0, 8).toUpperCase();
      el('#okWorker').textContent = (w.full_name || 'صنايعي') + (w.craft_name ? ' — ' + w.craft_name : '');
      el('#okService').textContent = svc.title_ar || 'خدمة';
      el('#okWhen').textContent = shortDate(b.scheduled_date) + '، ' + (b.scheduled_slot || '');
      el('#okAddress').textContent = b.address_text || '—';
      el('#okServicePrice').textContent = money(servicePrice);
      el('#okFee').textContent = money(fee);
      el('#okTotal').textContent = money(total);
      el('#okPayAmount').textContent = num(fee);
      el('#okStatus').innerHTML = statusPill(b.status || 'waiting') +
        '<span class="pill pend" style="margin-right:8px">' + esc(paymentLabel(b.payment_method)) + '</span>';
      if (b.status && b.status !== 'waiting') {
        el('#okTitle').textContent = 'حجزك';
        el('#okSub').textContent = 'تفاصيل الطلب تحت.';
      }
    }).catch(function (err) {
      el('#okTitle').textContent = 'مش لاقيين الحجز';
      el('#okSub').textContent = err.message || 'افتح طلباتي عشان تشوف حجوزاتك.';
      el('#okCard').classList.add('hidden');
      el('#okPayNote').classList.add('hidden');
    });
  };

  document.addEventListener('DOMContentLoaded', function () {
    var page = document.body.getAttribute('data-page');
    if (pages[page]) pages[page]();
    els('.tab').forEach(function (tab) {
      var href = tab.getAttribute('data-href');
      if (href) tab.addEventListener('click', function () { location.href = href; });
    });
  });

  window.Moslehathy = { api: api, getSession: getSession, setSession: setSession };
})();
