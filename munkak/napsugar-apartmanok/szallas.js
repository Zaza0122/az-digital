/* =========================================================================
   A-Z Foglaló – SZÁLLÁS motor (apartmanok, éjszakás foglalás)
   Ugyanez fut a böngészőben (bemutató: localStorage) és a szerveren (Worker).
   ========================================================================= */
(function (w) {
  'use strict';
  var K_CFG = 'azs.config.v1', K_ST = 'azs.stays.v1', K_REV = 'azs.rev.v1';

  /* ---------- segédek ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ds(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function pd(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function plus(s, n) { return ds(addDays(pd(s), n)); }
  function nights(ci, co) { return Math.round((pd(co) - pd(ci)) / 864e5); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function code() { var a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', s = ''; for (var i = 0; i < 6; i++) s += a[Math.floor(Math.random() * a.length)]; return s; }
  var DAYS = ['vasárnap', 'hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat'];
  var DAYS_SHORT = ['V', 'H', 'K', 'Sze', 'Cs', 'P', 'Szo'];
  var MONTHS = ['január', 'február', 'március', 'április', 'május', 'június', 'július', 'augusztus', 'szeptember', 'október', 'november', 'december'];
  function longDate(s) { var d = pd(s); return MONTHS[d.getMonth()] + ' ' + d.getDate() + '., ' + DAYS[d.getDay()]; }
  function shortDate(s) { var d = pd(s); return MONTHS[d.getMonth()].slice(0, 3) + '. ' + d.getDate() + '.'; }
  function money(n) { return String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' Ft'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---------- bemutató szállás ---------- */
  function defaultConfig() {
    return {
      type: 'lodging',
      business: { name: 'Napsugár Apartmanok', phone: '06 30 123 4567', email: 'info@napsugar-apartman.hu', address: '8230 Balatonfüred, Minta utca 5.' },
      brand: '#1F6F8B',
      units: [
        { id: 'u1', name: 'Tóparti apartman', capacity: 4, beds: '1 franciaágy + kinyitható kanapé', price: 32000, weekendPrice: 38000, desc: 'Erkély kilátással, teljesen felszerelt konyha, klíma.', icalUrl: '' },
        { id: 'u2', name: 'Kerti stúdió', capacity: 2, beds: '1 franciaágy', price: 22000, weekendPrice: 26000, desc: 'Csendes, saját terasszal a kertre.', icalUrl: '' },
        { id: 'u3', name: 'Családi apartman', capacity: 6, beds: '2 hálószoba, 3 ágy + kanapé', price: 42000, weekendPrice: 48000, desc: 'Két külön hálószoba, nagy nappali, két fürdőszoba.', icalUrl: '' }
      ],
      cleaningFee: 8000,        // takarítási díj foglalásonként
      checkinTime: '14:00',
      checkoutTime: '10:00',
      minNights: 2,
      maxDaysAhead: 365,
      cancelHours: 72,          // a vendég eddig mondhatja le maga (órával az érkezés előtt)
      autoConfirm: false,       // szállásnál általában a tulaj hagyja jóvá
      adminPin: '1234'
    };
  }

  /* ---------- foglaltság, ár ---------- */
  function unitById(cfg, id) { for (var i = 0; i < cfg.units.length; i++) if (cfg.units[i].id === id) return cfg.units[i]; return null; }
  function blocks(s) { return s.status !== 'cancelled'; }
  function isFree(stays, unitId, ci, co, ignoreId) {
    for (var i = 0; i < stays.length; i++) { var s = stays[i];
      if (s.id !== ignoreId && s.unitId === unitId && blocks(s) && ci < s.checkout && co > s.checkin) return false; }
    return true;
  }
  function nightPrice(u, dateStr) { var d = pd(dateStr).getDay(); return (d === 5 || d === 6) && u.weekendPrice ? u.weekendPrice : u.price; }
  function quote(cfg, u, ci, co) {
    var n = nights(ci, co), sum = 0;
    for (var i = 0; i < n; i++) sum += nightPrice(u, plus(ci, i));
    return { nights: n, subtotal: sum, cleaning: cfg.cleaningFee || 0, total: sum + (cfg.cleaningFee || 0) };
  }
  function checkRange(cfg, ci, co, now) {
    var today = ds(now);
    if (!ci || !co) return 'Válassza ki az érkezés és a távozás napját.';
    if (ci < today) return 'Múltbeli napra nem lehet foglalni.';
    if (co <= ci) return 'A távozás napja az érkezés után legyen.';
    var n = nights(ci, co);
    if (n < (cfg.minNights || 1)) return 'Legalább ' + cfg.minNights + ' éjszakára lehet foglalni.';
    if (n > 60) return 'Legfeljebb 60 éjszakára lehet foglalni.';
    if (ci > ds(addDays(now, cfg.maxDaysAhead || 365))) return 'Ilyen messzire előre még nem lehet foglalni.';
    return '';
  }
  function available(cfg, stays, ci, co, guests, unitFilter) {
    return cfg.units.filter(function (u) { return (!unitFilter || u.id === unitFilter) && u.capacity >= (guests || 1) && isFree(stays, u.id, ci, co); });
  }
  function nightFull(cfg, stays, date, unitFilter, guests) { return available(cfg, stays, date, plus(date, 1), guests, unitFilter).length === 0; }

  /* ---------- bemutató foglalások ---------- */
  function seed(cfg, now) {
    now = now || new Date();
    var out = [], t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()), today = ds(t0), sd = 11;
    function rnd() { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; }
    var G = [['Kiss Anna', '06 30 555 0101'], ['Nagy Péter', '06 20 555 0102'], ['Tóth Éva', '06 70 555 0103'], ['Szabó Gábor', '06 30 555 0104'],
      ['Horváth Kata', '06 20 555 0105'], ['Varga Lilla', '06 30 555 0106'], ['Müller Thomas', '+49 151 555 0107'], ['Farkas Dóra', '06 30 555 0108'],
      ['Balogh Réka', '06 20 555 0109'], ['Novák Jana', '+420 777 555 010'], ['Lakatos Nóra', '06 70 555 0111'], ['Simon Eszter', '06 30 555 0112']];
    cfg.units.forEach(function (u, ui) {
      var d = addDays(t0, -35 + ui * 2);
      while (d < addDays(t0, 80)) {
        d = addDays(d, rnd() < .18 ? 4 + Math.floor(rnd() * 5) : Math.floor(rnd() * 3));
        var len = 2 + Math.floor(rnd() * 5), ci = ds(d), co = ds(addDays(d, len));
        var src = rnd() < .35 ? 'ical' : (rnd() < .3 ? 'phone' : 'web'), g = G[Math.floor(rnd() * G.length)], st = 'confirmed';
        if (src !== 'ical' && ci >= today && rnd() < .25) st = 'pending';
        else if (src !== 'ical' && rnd() < .05) st = 'cancelled';
        out.push({ id: uid() + ui, code: code(), unitId: u.id, checkin: ci, checkout: co, guests: 1 + Math.floor(rnd() * u.capacity),
          name: src === 'ical' ? 'Booking.com' : g[0], phone: src === 'ical' ? '' : g[1], email: '', note: '', status: st,
          price: src === 'ical' ? 0 : quote(cfg, u, ci, co).total, source: src, createdAt: addDays(d, -12).toISOString() });
        d = addDays(d, len);
      }
    });
    return out;
  }

  /* ---------- naptárfájl a vendégnek ---------- */
  function ics(cfg, s, u) {
    var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//A-Z Digital//A-Z Foglalo//HU', 'BEGIN:VEVENT', 'UID:' + s.id + '@az-foglalo',
      'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z',
      'DTSTART;VALUE=DATE:' + s.checkin.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + s.checkout.replace(/-/g, ''),
      'SUMMARY:' + cfg.business.name + (u ? ' – ' + u.name : ''), 'LOCATION:' + cfg.business.address,
      'DESCRIPTION:Bejelentkezés ' + cfg.checkinTime + '-tól\\, kijelentkezés ' + cfg.checkoutTime + '-ig. ' + (cfg.business.phone ? 'Telefon: ' + cfg.business.phone : cfg.business.email ? 'E-mail: ' + cfg.business.email : '') + '. Foglalási kód: ' + s.code,
      'END:VEVENT', 'END:VCALENDAR'];
    return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(L.join('\r\n'));
  }

  /* ---------- bemutató tároló (localStorage) ---------- */
  function read(k, def) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  function bump() { write(K_REV, (read(K_REV, 0) || 0) + 1); }
  function P(v) { return Promise.resolve(v); }
  var local = {
    remote: false,
    getConfig: function () { var c = read(K_CFG, null); if (!c) { c = defaultConfig(); write(K_CFG, c); } return P(c); },
    saveConfig: function (c) { write(K_CFG, c); bump(); return P(c); },
    listStays: function () {
      var s = read(K_ST, null); if (s) return P(s);
      return local.getConfig().then(function (c) { s = seed(c, new Date()); write(K_ST, s); return s; });
    },
    createStay: function (b) {
      return Promise.all([local.getConfig(), local.listStays()]).then(function (r) {
        var cfg = r[0], all = r[1], u = unitById(cfg, b.unitId), err = checkRange(cfg, b.checkin, b.checkout, new Date());
        if (err) throw new Error(err);
        if (!u) throw new Error('Ismeretlen apartman.');
        if ((b.guests || 1) > u.capacity) throw new Error('Ebbe az apartmanba legfeljebb ' + u.capacity + ' fő fér.');
        if (!isFree(all, u.id, b.checkin, b.checkout)) throw new Error('Ezt az apartmant közben lefoglalták erre az időszakra. Kérjük, válasszon másikat.');
        var rec = { id: uid(), code: code(), unitId: u.id, checkin: b.checkin, checkout: b.checkout, guests: b.guests || 1, name: b.name, phone: b.phone, email: b.email || '',
          note: b.note || '', status: cfg.autoConfirm ? 'confirmed' : 'pending', price: quote(cfg, u, b.checkin, b.checkout).total, source: 'web', createdAt: new Date().toISOString() };
        all.push(rec); write(K_ST, all); bump(); return rec;
      });
    },
    addManual: function (b) { return local.listStays().then(function (all) { b.id = uid(); b.code = code(); b.createdAt = new Date().toISOString(); all.push(b); write(K_ST, all); bump(); return b; }); },
    updateStay: function (id, p) { return local.listStays().then(function (all) { all.forEach(function (s) { if (s.id === id) for (var k in p) s[k] = p[k]; }); write(K_ST, all); bump(); return { ok: true }; }); },
    moveStay: function (id, unitId, ci, co) {
      return Promise.all([local.getConfig(), local.listStays()]).then(function (r) {
        var cfg = r[0], all = r[1], s = all.filter(function (x) { return x.id === id; })[0], u = unitById(cfg, unitId);
        if (!s || !u) throw new Error('Nincs ilyen foglalás vagy apartman.');
        if (co <= ci) throw new Error('A távozás napja az érkezés után legyen.');
        if (!isFree(all, unitId, ci, co, id)) throw new Error('Erre az időszakra az apartman már foglalt.');
        s.unitId = unitId; s.checkin = ci; s.checkout = co; if (s.source !== 'ical' && s.status !== 'blocked') s.price = quote(cfg, u, ci, co).total;
        write(K_ST, all); bump(); return s;
      });
    },
    findByCode: function (c) { return local.listStays().then(function (all) { c = String(c || '').trim().toUpperCase(); return all.filter(function (s) { return s.code === c; })[0] || null; }); },
    cancelByGuest: function (c) {
      return Promise.all([local.getConfig(), local.listStays()]).then(function (r) {
        var cfg = r[0], all = r[1], s = all.filter(function (x) { return x.code === String(c).trim().toUpperCase(); })[0];
        if (!s) throw new Error('Nem található foglalás ezzel a kóddal.');
        if (s.status === 'cancelled') throw new Error('Ez a foglalás már le van mondva.');
        var at = pd(s.checkin), t = cfg.checkinTime.split(':'); at.setHours(+t[0], +t[1]);
        if ((at - new Date()) / 36e5 < cfg.cancelHours) throw new Error('Az érkezésig már kevesebb mint ' + cfg.cancelHours + ' óra van, ezért online már nem mondható le. ' + (cfg.business.phone ? 'Kérjük, jelezze telefonon: ' + cfg.business.phone : cfg.business.email ? 'Kérjük, jelezze e-mailben: ' + cfg.business.email : 'Kérjük, jelezze közvetlenül a szállásnak.'));
        s.status = 'cancelled'; s.cancelledBy = 'vendég'; write(K_ST, all); bump(); return { ok: true };
      });
    },
    rev: function () { return P(read(K_REV, 0) || 0); },
    authed: function () { try { return sessionStorage.getItem('azs.in') === '1'; } catch (e) { return false; } },
    login: function (pw) { return local.getConfig().then(function (c) { if (String(pw) !== String(c.adminPin)) throw new Error('Hibás jelszó.'); try { sessionStorage.setItem('azs.in', '1'); } catch (e) { } return true; }); },
    logout: function () { try { sessionStorage.removeItem('azs.in'); } catch (e) { } return P(true); },
    setPassword: function (pw) { return local.getConfig().then(function (c) { c.adminPin = pw; write(K_CFG, c); return { ok: true }; }); },
    icalSync: function () { return P({ ok: true, imported: 0, note: 'Bemutató módban nincs Booking-szinkron.' }); },
    icalLinks: function () { return P({ links: {} }); },
    reset: function () { try { localStorage.removeItem(K_CFG); localStorage.removeItem(K_ST); localStorage.removeItem(K_REV); } catch (e) { } }
  };

  /* ---------- éles tároló: szerver-API ---------- */
  function remote(o) {
    var TK = 'azs.tok.' + o.api, tok = null;
    if (o.admin) { try { tok = sessionStorage.getItem(TK) || localStorage.getItem(TK); } catch (e) { } }
    function call(method, path, body) {
      var h = { 'Content-Type': 'application/json' }; if (tok) h.Authorization = 'Bearer ' + tok;
      return fetch(o.api + path, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' })
        .catch(function () { var e = new Error('Nincs kapcsolat a szerverrel. Ellenőrizze az internetet.'); e.offline = true; throw e; })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) { var e = new Error(j.error || ('Hiba történt (' + r.status + ')')); e.status = r.status; throw e; } return j; }); });
    }
    return {
      remote: true,
      authed: function () { return !!tok; },
      // a recepciós gépen maradjon belépve (localStorage), ha "Maradjak bejelentkezve"
      login: function (pw, keep) { return call('POST', '/login', { password: pw, long: !!keep }).then(function (j) { tok = j.token; try { (keep ? localStorage : sessionStorage).setItem(TK, tok); } catch (e) { } return true; }); },
      logout: function () { var p = tok ? call('POST', '/admin/logout').catch(function () { }) : P(); tok = null; try { sessionStorage.removeItem(TK); localStorage.removeItem(TK); } catch (e) { } return p; },
      setPassword: function (pw) { return call('POST', '/admin/password', { password: pw }); },
      getConfig: function () { return call('GET', tok ? '/admin/config' : '/config'); },
      saveConfig: function (c) { return call('PUT', '/admin/config', c); },
      listStays: function () { return call('GET', tok ? '/admin/stays' : '/busy').then(function (j) { return j.stays; }); },
      createStay: function (b) { return call('POST', '/stay', b); },
      addManual: function (b) { return call('POST', '/admin/stays', b); },
      updateStay: function (id, p) { return call('PATCH', '/admin/stays/' + encodeURIComponent(id), p); },
      moveStay: function (id, unitId, ci, co) { return call('POST', '/admin/stays/' + encodeURIComponent(id) + '/move', { unitId: unitId, checkin: ci, checkout: co }); },
      findByCode: function (c) { return call('GET', '/booking/' + encodeURIComponent(String(c || '').trim().toUpperCase())).then(function (j) { return j.booking; }, function (e) { if (e.status === 404) return null; throw e; }); },
      cancelByGuest: function (c) { return call('POST', '/booking/' + encodeURIComponent(String(c || '').trim().toUpperCase()) + '/cancel'); },
      rev: function () { return call('GET', '/admin/rev').then(function (j) { return j.rev; }); },
      icalSync: function () { return call('POST', '/admin/ical-sync'); },
      icalLinks: function () { return call('GET', '/admin/ical-links'); },
      reset: function () { }
    };
  }

  w.AZS = {
    store: (w.AZS_REMOTE && w.AZS_REMOTE.api) ? remote(w.AZS_REMOTE) : local,
    defaultConfig: defaultConfig, seed: seed, unitById: unitById, isFree: isFree, quote: quote, nightPrice: nightPrice,
    checkRange: checkRange, available: available, nightFull: nightFull, ics: ics,
    util: { pad: pad, ds: ds, pd: pd, addDays: addDays, plus: plus, nights: nights, uid: uid, code: code, longDate: longDate, shortDate: shortDate,
      money: money, esc: esc, DAYS: DAYS, DAYS_SHORT: DAYS_SHORT, MONTHS: MONTHS }
  };
})(typeof window !== 'undefined' ? window : this);
