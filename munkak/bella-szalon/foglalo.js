/* =========================================================================
   A-Z Foglaló – közös motor (adattárolás + szabad időpontok számítása)
   Bemutató mód: localStorage. Élesben ugyanezek a függvények egy szerver-API-t
   hívnak majd (Cloudflare Worker + D1) – a felület kódja nem változik.
   ========================================================================= */
(function (w) {
  'use strict';
  var KEY_CFG = 'azf.config.v2', KEY_BK = 'azf.bookings.v3', KEY_WL = 'azf.waitlist.v2';
  function code() { var a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', s = ''; for (var i = 0; i < 6; i++) s += a[Math.floor(Math.random() * a.length)]; return s; }

  /* ---------- alap beállítások (bemutató szalon) ---------- */
  function defaultConfig() {
    return {
      business: { name: 'Bella Szalon', phone: '06 30 123 4567', email: 'info@bellaszalon.hu', address: '1203 Budapest, Minta utca 12.' },
      services: [
        { id: 's1', name: 'Női hajvágás', duration: 60, price: 8000, desc: 'Mosás, vágás, szárítás' },
        { id: 's2', name: 'Férfi hajvágás', duration: 30, price: 4500, desc: 'Gépi és ollós vágás' },
        { id: 's3', name: 'Hajfestés', duration: 120, price: 15000, desc: 'Festés + vágás + szárítás' },
        { id: 's4', name: 'Manikűr', duration: 45, price: 6000, desc: 'Ápolás, formázás, lakkozás' }
      ],
      // hét napjai: 0 = vasárnap … 6 = szombat; több sáv = ebédszünet
      hours: {
        1: [['09:00', '12:00'], ['12:30', '18:00']],
        2: [['09:00', '12:00'], ['12:30', '18:00']],
        3: [['09:00', '12:00'], ['12:30', '18:00']],
        4: [['09:00', '12:00'], ['12:30', '19:00']],
        5: [['09:00', '12:00'], ['12:30', '17:00']],
        6: [['09:00', '13:00']],
        0: []
      },
      // munkatársak: services üres = mindent csinál; days = mely napokon dolgozik; daysOff = szabadság
      staff: [
        { id: 'p1', name: 'Anna', color: '#9E3F67', services: ['s1', 's2', 's3'], days: [1, 2, 3, 4, 5, 6], daysOff: [] },
        { id: 'p2', name: 'Kati', color: '#2F7A8A', services: ['s1', 's2', 's4'], days: [2, 3, 4, 5, 6], daysOff: [] }
      ],
      daysOff: [],              // ['2026-12-24', …]
      slotStep: 30,             // percenként kínál időpontot
      buffer: 0,                // szünet két foglalás között (perc)
      minNoticeHours: 2,        // legkorábban ennyi órával előre lehet foglalni
      maxDaysAhead: 60,         // legfeljebb ennyi napra előre
      autoConfirm: true,        // azonnal visszaigazolja, vagy a tulaj hagyja jóvá
      cancelHours: 24,          // a vendég eddig mondhatja le maga (órával előtte)
      waitlist: true,           // betelt napokra feliratkozhat a várólistára
      adminPin: '1234',
      brand: '#9E3F67'
    };
  }

  /* ---------- segédfüggvények ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ds(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function pd(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function tm(s) { var p = s.split(':'); return (+p[0]) * 60 + (+p[1]); }
  function ts(m) { return pad(Math.floor(m / 60)) + ':' + pad(m % 60); }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  var DAYS = ['vasárnap', 'hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat'];
  var DAYS_SHORT = ['V', 'H', 'K', 'Sze', 'Cs', 'P', 'Szo'];
  var MONTHS = ['január', 'február', 'március', 'április', 'május', 'június', 'július', 'augusztus', 'szeptember', 'október', 'november', 'december'];
  function longDate(s) { var d = pd(s); return d.getFullYear() + '. ' + MONTHS[d.getMonth()] + ' ' + d.getDate() + '., ' + DAYS[d.getDay()]; }
  function money(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' Ft'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---------- tároló (bemutató: localStorage) ---------- */
  function read(k, def) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }

  function seedBookings(cfg, now) {
    // bemutató-adatok: az elmúlt 6 hét forgalma + a következő 10 nap foglalásai, visszatérő vendégekkel
    var out = [], today = now || new Date(), t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    var guests = [['Kiss Anna', '06 30 555 0101'], ['Nagy Péter', '06 20 555 0102'], ['Tóth Éva', '06 70 555 0103'], ['Szabó Gábor', '06 30 555 0104'],
      ['Horváth Kata', '06 20 555 0105'], ['Varga Lilla', '06 30 555 0106'], ['Molnár Zsófia', '06 70 555 0107'], ['Farkas Dóra', '06 30 555 0108'],
      ['Balogh Réka', '06 20 555 0109'], ['Papp Bence', '06 30 555 0110'], ['Lakatos Nóra', '06 70 555 0111'], ['Simon Eszter', '06 30 555 0112'],
      ['Fekete Mária', '06 20 555 0113'], ['Oláh Krisztina', '06 30 555 0114'], ['Kovács Judit', '06 30 555 0115'], ['Mészáros Ádám', '06 20 555 0116'],
      ['Takács Viktória', '06 70 555 0117'], ['Juhász Petra', '06 30 555 0118'], ['Németh Bianka', '06 20 555 0119'], ['Szűcs Tamás', '06 30 555 0120'],
      ['Hegedűs Laura', '06 70 555 0121'], ['Kiss Boglárka', '06 30 555 0122'], ['Vincze Ildikó', '06 20 555 0123'], ['Pásztor Emese', '06 30 555 0124'],
      ['Bodnár Kitti', '06 70 555 0125'], ['Lukács Dávid', '06 30 555 0126'], ['Gál Henrietta', '06 20 555 0127'], ['Fodor Zita', '06 30 555 0128'],
      ['Sipos Vivien', '06 70 555 0129'], ['Katona Gréta', '06 30 555 0130'], ['Antal Rita', '06 20 555 0131'], ['Orsós Fanni', '06 30 555 0132'],
      ['Csonka Melinda', '06 70 555 0133'], ['Bíró Dorina', '06 30 555 0134'], ['Rácz Martin', '06 20 555 0135'], ['Major Enikő', '06 30 555 0136'],
      ['Király Noémi', '06 70 555 0137'], ['Pintér Klára', '06 30 555 0138'], ['Soós Andrea', '06 20 555 0139'], ['Halász Lili', '06 30 555 0140']];
    var weights = [9, 8, 7, 6, 6, 5, 5, 4, 4, 4, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], pool = [];
    weights.forEach(function (w, i) { for (var k = 0; k < w; k++) pool.push(i); });
    var seed = 7; function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
    var people = (cfg.staff && cfg.staff.length) ? cfg.staff : [null];
    for (var off = -42; off <= 10; off++) {
      var d = addDays(t0, off), key = ds(d), ranges = cfg.hours[d.getDay()] || [];
      if (!ranges.length) continue;
      people.forEach(function (p) {
        if (p && (p.days || []).indexOf(d.getDay()) < 0) return;
        var n = off < 0 ? 3 + Math.floor(rnd() * 3) : 1 + Math.floor(rnd() * 3), taken = [];
        for (var tries = 0; tries < 30 && n > 0; tries++) {
          var opts = cfg.services.filter(function (s) { return !p || !p.services.length || p.services.indexOf(s.id) >= 0; });
          var svc = opts[Math.floor(rnd() * opts.length)], r = ranges[Math.floor(rnd() * ranges.length)];
          var a = tm(r[0]), z = tm(r[1]) - svc.duration; if (z < a) continue;
          var start = a + Math.floor(rnd() * ((z - a) / cfg.slotStep + 1)) * cfg.slotStep, end = start + svc.duration;
          if (taken.some(function (x) { return start < x[1] && end > x[0]; })) continue;
          if (off === 0 && start < today.getHours() * 60 + 120 && rnd() < .5) continue;
          taken.push([start, end]); n--;
          var g = guests[pool[Math.floor(rnd() * pool.length)]], status = 'confirmed';
          if (off < 0 && rnd() < .06) status = 'noshow';
          else if (off < 0 && rnd() < .05) status = 'cancelled';
          else if (off >= 0 && rnd() < .15) status = 'pending';
          out.push({ id: uid(), code: code(), serviceId: svc.id, staffId: p ? p.id : '', date: key, start: ts(start), end: ts(end),
            name: g[0], phone: g[1], email: '', note: '', status: status, createdAt: addDays(d, -3).toISOString() });
        }
      });
    }
    return out;
  }

  var store = {
    getConfig: function () {
      var c = read(KEY_CFG, null);
      if (!c) { c = defaultConfig(); write(KEY_CFG, c); }
      if (!('staff' in c)) { c.staff = defaultConfig().staff; write(KEY_CFG, c); }   // régi bemutató-adat frissítése
      return Promise.resolve(c);
    },
    saveConfig: function (c) { write(KEY_CFG, c); return Promise.resolve(c); },
    listBookings: function () {
      var b = read(KEY_BK, null);
      if (!b) { return store.getConfig().then(function (c) { var s = seedBookings(c); write(KEY_BK, s); return s; }); }
      return Promise.resolve(b);
    },
    createBooking: function (bk) {
      return Promise.all([store.getConfig(), store.listBookings()]).then(function (r) {
        var cfg = r[0], all = r[1], svc = svcById(cfg, bk.serviceId), now = new Date();
        if (!svc) throw new Error('Ismeretlen szolgáltatás.');
        var free = slots(cfg, all, bk.date, svc, now, bk.staffId || '');
        if (free.indexOf(bk.start) < 0) throw new Error('Ezt az időpontot közben valaki lefoglalta. Kérjük, válasszon másikat.');
        var staffId = hasStaff(cfg) ? (bk.staffId || pickStaff(cfg, all, bk.date, bk.start, svc, now)) : '';
        var rec = { id: uid(), code: code(), serviceId: svc.id, staffId: staffId, date: bk.date, start: bk.start, end: ts(tm(bk.start) + svc.duration), name: bk.name, phone: bk.phone, email: bk.email || '', note: bk.note || '', status: cfg.autoConfirm ? 'confirmed' : 'pending', createdAt: new Date().toISOString() };
        all.push(rec); write(KEY_BK, all);
        return rec;
      });
    },
    addManual: function (bk) {   // a tulaj telefonon felvett foglalása – ütközést csak jelez
      return store.listBookings().then(function (all) { bk.id = uid(); bk.createdAt = new Date().toISOString(); all.push(bk); write(KEY_BK, all); return bk; });
    },
    updateBooking: function (id, patch) {
      return store.listBookings().then(function (all) {
        all.forEach(function (b) { if (b.id === id) { for (var k in patch) b[k] = patch[k]; } });
        write(KEY_BK, all); return all;
      });
    },
    // áthelyezés másik napra/időre (ütközés-ellenőrzéssel, önmagát nem számítva)
    moveBooking: function (id, date, start, staffId) {
      return Promise.all([store.getConfig(), store.listBookings()]).then(function (r) {
        var cfg = r[0], all = r[1], bk = all.filter(function (b) { return b.id === id; })[0];
        if (!bk) throw new Error('Nincs ilyen foglalás.');
        var svc = svcById(cfg, bk.serviceId), dur = svc ? svc.duration : (tm(bk.end) - tm(bk.start));
        var a = tm(start), z = a + dur, sid = hasStaff(cfg) ? (staffId || bk.staffId || '') : '';
        var clash = all.filter(function (b) { return b.id !== id && b.date === date && b.status !== 'cancelled' && b.status !== 'noshow' &&
          (!sid || !b.staffId || b.staffId === sid) && a < tm(b.end) && z > tm(b.start); });
        if (clash.length) throw new Error('Ütközik: ' + clash.map(function (b) { return b.start + ' ' + b.name; }).join(', '));
        bk.date = date; bk.start = start; bk.end = ts(z); bk.staffId = sid; bk.moved = true;
        write(KEY_BK, all); return bk;
      });
    },
    findByCode: function (c) {
      return store.listBookings().then(function (all) { c = String(c || '').trim().toUpperCase(); return all.filter(function (b) { return b.code === c; })[0] || null; });
    },
    cancelByGuest: function (c) {
      return Promise.all([store.getConfig(), store.listBookings()]).then(function (r) {
        var cfg = r[0], all = r[1], bk = all.filter(function (b) { return b.code === String(c).trim().toUpperCase(); })[0];
        if (!bk) throw new Error('Nem található foglalás ezzel a kóddal.');
        if (bk.status === 'cancelled') throw new Error('Ez a foglalás már le van mondva.');
        var startAt = pd(bk.date); startAt.setMinutes(tm(bk.start));
        if ((startAt - new Date()) / 36e5 < cfg.cancelHours) throw new Error('Az időpont ' + cfg.cancelHours + ' órán belül van, ezért online már nem mondható le. ' + (cfg.business.phone ? 'Kérjük, jelezze telefonon: ' + cfg.business.phone : cfg.business.email ? 'Kérjük, jelezze e-mailben: ' + cfg.business.email : 'Kérjük, jelezze közvetlenül a szalonnak.'));
        bk.status = 'cancelled'; bk.cancelledBy = 'vendég'; write(KEY_BK, all);
        return bk;
      });
    },
    listWaitlist: function () { return Promise.resolve(read(KEY_WL, [])); },
    addWaitlist: function (w) { var l = read(KEY_WL, []); w.id = uid(); w.createdAt = new Date().toISOString(); l.push(w); write(KEY_WL, l); return Promise.resolve(w); },
    removeWaitlist: function (id) { var l = read(KEY_WL, []).filter(function (x) { return x.id !== id; }); write(KEY_WL, l); return Promise.resolve(l); },
    reset: function () { try { localStorage.removeItem(KEY_CFG); localStorage.removeItem(KEY_BK); localStorage.removeItem(KEY_WL); } catch (e) { } }
  };

  function svcById(cfg, id) { for (var i = 0; i < cfg.services.length; i++) if (cfg.services[i].id === id) return cfg.services[i]; return null; }

  /* ---------- munkatársak ---------- */
  function hasStaff(cfg) { return !!(cfg.staff && cfg.staff.length); }
  function staffById(cfg, id) { var s = cfg.staff || []; for (var i = 0; i < s.length; i++) if (s[i].id === id) return s[i]; return null; }
  function staffFor(cfg, svc) {   // akik az adott szolgáltatást végzik
    return (cfg.staff || []).filter(function (p) { return !p.services || !p.services.length || p.services.indexOf(svc.id) >= 0; });
  }
  // "Mindegy" választásnál: az a munkatárs, aki ráér és aznap a legkevesebb vendége van
  function pickStaff(cfg, bookings, dateStr, start, svc, now) {
    var cand = staffFor(cfg, svc).filter(function (p) { return slotsOne(cfg, bookings, dateStr, svc, now, p).indexOf(start) >= 0; });
    cand.sort(function (a, b) {
      var na = bookings.filter(function (x) { return x.date === dateStr && x.staffId === a.id && x.status !== 'cancelled'; }).length;
      var nb = bookings.filter(function (x) { return x.date === dateStr && x.staffId === b.id && x.status !== 'cancelled'; }).length;
      return na - nb; });
    return cand.length ? cand[0].id : '';
  }

  /* ---------- szabad időpontok ---------- */
  // staffId: '' = bárki (a munkatársak szabad idejének összesítése), 'p1' = csak az adott munkatárs
  function slots(cfg, bookings, dateStr, svc, now, staffId) {
    if (!hasStaff(cfg)) return slotsOne(cfg, bookings, dateStr, svc, now, null);
    var people = staffId ? [staffById(cfg, staffId)].filter(Boolean) : staffFor(cfg, svc);
    if (staffId && people.length && staffFor(cfg, svc).indexOf(people[0]) < 0) return [];
    var set = {};
    people.forEach(function (p) { slotsOne(cfg, bookings, dateStr, svc, now, p).forEach(function (t) { set[t] = 1; }); });
    return Object.keys(set).sort();
  }

  function slotsOne(cfg, bookings, dateStr, svc, now, person) {
    var d = pd(dateStr), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (d < today) return [];
    if (d > addDays(today, cfg.maxDaysAhead)) return [];
    if ((cfg.daysOff || []).indexOf(dateStr) >= 0) return [];
    if (person && ((person.days || []).indexOf(d.getDay()) < 0 || (person.daysOff || []).indexOf(dateStr) >= 0)) return [];
    var ranges = cfg.hours[d.getDay()] || [];
    var busy = bookings.filter(function (b) { return b.date === dateStr && b.status !== 'cancelled' && (!person || !b.staffId || b.staffId === person.id); })
      .map(function (b) { return [tm(b.start) - cfg.buffer, tm(b.end) + cfg.buffer]; });
    var earliest = -1;
    if (ds(d) === ds(now)) earliest = now.getHours() * 60 + now.getMinutes() + cfg.minNoticeHours * 60;
    else if (cfg.minNoticeHours > 24) { var diffH = (d - now) / 36e5; if (diffH < cfg.minNoticeHours) return []; }
    var out = [];
    ranges.forEach(function (r) {
      var a = tm(r[0]), z = tm(r[1]);
      for (var t = a; t + svc.duration <= z; t += cfg.slotStep) {
        if (t < earliest) continue;
        var e = t + svc.duration, clash = false;
        for (var i = 0; i < busy.length; i++) if (t < busy[i][1] && e > busy[i][0]) { clash = true; break; }
        if (!clash) out.push(ts(t));
      }
    });
    return out;
  }

  /* ---------- naptárfájl (.ics) a visszaigazoláshoz ---------- */
  function ics(cfg, bk, svc) {
    function stamp(dateStr, hm) { return dateStr.replace(/-/g, '') + 'T' + hm.replace(':', '') + '00'; }
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//A-Z Digital//A-Z Foglalo//HU', 'BEGIN:VEVENT',
      'UID:' + bk.id + '@az-foglalo', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z',
      'DTSTART;TZID=Europe/Budapest:' + stamp(bk.date, bk.start), 'DTEND;TZID=Europe/Budapest:' + stamp(bk.date, bk.end),
      'SUMMARY:' + svc.name + ' – ' + cfg.business.name, 'LOCATION:' + cfg.business.address,
      'DESCRIPTION:' + (cfg.business.phone ? 'Telefon: ' + cfg.business.phone : cfg.business.email ? 'E-mail: ' + cfg.business.email : cfg.business.name), 'END:VEVENT', 'END:VCALENDAR'];
    return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(lines.join('\r\n'));
  }

  /* ---------- éles mód: szerver-API (Cloudflare Worker) ---------- */
  // Ha az oldal beállítja: window.AZF_REMOTE = { api: 'https://…/api/<ügyfél>', admin: true|false }
  function remoteStore(o) {
    var TK = 'azf.tok.' + o.api, tok = null;
    if (o.admin) { try { tok = sessionStorage.getItem(TK); } catch (e) { } }
    function call(method, path, body) {
      var h = { 'Content-Type': 'application/json' }; if (tok) h.Authorization = 'Bearer ' + tok;
      return fetch(o.api + path, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined })
        .catch(function () { throw new Error('Nincs kapcsolat a szerverrel. Ellenőrizze az internetet, és próbálja újra.'); })
        .then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (j) {
            if (!r.ok) { var e = new Error(j.error || ('Hiba történt (' + r.status + ')')); e.status = r.status; throw e; }
            return j;
          });
        });
    }
    return {
      remote: true,
      authed: function () { return !!tok; },
      login: function (pw) { return call('POST', '/login', { password: pw }).then(function (j) { tok = j.token; try { sessionStorage.setItem(TK, tok); } catch (e) { } return true; }); },
      logout: function () { var p = tok ? call('POST', '/admin/logout').catch(function () { }) : Promise.resolve(); tok = null; try { sessionStorage.removeItem(TK); } catch (e) { } return p; },
      setPassword: function (pw) { return call('POST', '/admin/password', { password: pw }); },
      getConfig: function () { return call('GET', '/config'); },
      saveConfig: function (c) { return call('PUT', '/admin/config', c); },
      listBookings: function () { return call('GET', tok ? '/admin/bookings' : '/busy').then(function (j) { return j.bookings; }); },
      createBooking: function (b) { return call('POST', '/book', b); },
      addManual: function (b) { return call('POST', '/admin/bookings', b); },
      updateBooking: function (id, p) { return call('PATCH', '/admin/bookings/' + encodeURIComponent(id), p); },
      moveBooking: function (id, date, start, staffId) { return call('POST', '/admin/bookings/' + encodeURIComponent(id) + '/move', { date: date, start: start, staffId: staffId }); },
      findByCode: function (c) { return call('GET', '/booking/' + encodeURIComponent(String(c || '').trim().toUpperCase())).then(function (j) { return j.booking; }, function (e) { if (e.status === 404) return null; throw e; }); },
      cancelByGuest: function (c) { return call('POST', '/booking/' + encodeURIComponent(String(c || '').trim().toUpperCase()) + '/cancel'); },
      listWaitlist: function () { return call('GET', '/admin/waitlist').then(function (j) { return j.waitlist; }); },
      addWaitlist: function (x) { return call('POST', '/waitlist', x); },
      removeWaitlist: function (id) { return call('DELETE', '/admin/waitlist/' + encodeURIComponent(id)); },
      reset: function () { }
    };
  }
  if (w.AZF_REMOTE && w.AZF_REMOTE.api) store = remoteStore(w.AZF_REMOTE);

  w.AZF = { store: store, slots: slots, seed: seedBookings, svcById: svcById, defaultConfig: defaultConfig, ics: ics,
    hasStaff: hasStaff, staffById: staffById, staffFor: staffFor, pickStaff: pickStaff,
    util: { pad: pad, ds: ds, pd: pd, tm: tm, ts: ts, addDays: addDays, uid: uid, longDate: longDate, money: money, esc: esc, DAYS: DAYS, DAYS_SHORT: DAYS_SHORT, MONTHS: MONTHS } };
})(window);
