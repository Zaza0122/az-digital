/* A-Z Digital – az-digital.hu */
(function () {
  'use strict';
  var doc = document, root = doc.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function $(s, c) { return (c || doc).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || doc).querySelectorAll(s)); }

  /* ---------- év a láblécben ---------- */
  var yr = $('#yr'); if (yr) yr.textContent = new Date().getFullYear();

  /* ---------- belépő animációk ---------- */
  var heroTitle = $('.hero-title');
  if (heroTitle) requestAnimationFrame(function () { requestAnimationFrame(function () { heroTitle.classList.add('in'); }); });
  var revealEls = $$('.rise, .draw');
  if (!reduce && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    revealEls.forEach(function (el) { io.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add('in'); });
  }

  /* ---------- fejléc: háttér görgetéskor ---------- */
  var header = $('.site-header');
  function onScroll() { if (header) header.classList.toggle('is-scrolled', window.scrollY > 8); }
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  /* ---------- mobilmenü ---------- */
  var menuBtn = $('.menu-btn'), menu = $('#mobilmenu');
  function setMenu(open) {
    if (!menu || !menuBtn) return;
    menu.classList.toggle('is-open', open);
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    doc.body.classList.toggle('menu-open', open);
    if (open) { var first = $('a', menu); if (first) first.focus(); }
    updateDock();
  }
  if (menuBtn && menu) {
    menuBtn.addEventListener('click', function () { setMenu(menuBtn.getAttribute('aria-expanded') !== 'true'); });
    $$('a', menu).forEach(function (a) { a.addEventListener('click', function () { setMenu(false); }); });
    doc.addEventListener('keydown', function (e) {
      if (!menu.classList.contains('is-open')) return;
      if (e.key === 'Escape') { setMenu(false); menuBtn.focus(); return; }
      if (e.key === 'Tab') {   // fókusz a menüben marad
        var f = [menuBtn].concat($$('a', menu)), i = f.indexOf(doc.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    });
    window.addEventListener('resize', function () { if (window.innerWidth > 960) setMenu(false); });
  }

  /* ---------- aktív menüpont + mobil ajánlatkérő gomb ---------- */
  var dock = $('#dock'), hero = $('.hero'), contact = $('#kapcsolat');
  var heroGone = false, contactIn = false;
  function updateDock() {
    if (!dock) return;
    var open = menu && menu.classList.contains('is-open');
    dock.classList.toggle('on', heroGone && !contactIn && !open);
  }
  if ('IntersectionObserver' in window) {
    if (hero) new IntersectionObserver(function (es) { heroGone = !es[0].isIntersecting; updateDock(); }, { threshold: 0 }).observe(hero);
    if (contact) new IntersectionObserver(function (es) { contactIn = es[0].isIntersecting; updateDock(); }, { threshold: 0 }).observe(contact);
    var navLinks = $$('.nav a');
    var map = {}; navLinks.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });
    var spy = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        navLinks.forEach(function (x) { x.removeAttribute('aria-current'); });
        var a = map[e.target.id]; if (a) a.setAttribute('aria-current', 'true');
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    $$('main > section').forEach(function (s) { spy.observe(s); });
  }

  /* ---------- árbecslő (az árak forrása: ARAK.txt – a logika változatlan) ---------- */
  var calc = $('#calcForm');
  var calcSummary = '', calcRange = '';
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  if (calc) {
    var PAGES = { '1': [55000, 85000], '2': [85000, 125000], '3': [125000, 190000] };
    var EXTRA = { gal: [10000, 15000], price: [10000, 15000], lang: [10000, 15000], book: [20000, 25000] };
    var PKG = { '4990': 'Alap', '7990': 'Gondtalan', '9990': 'Prémium' };
    var PG_TXT = { '1': 'egyoldalas', '2': '2–5 aloldal', '3': '5-nél több aloldal' };
    var val = function (n) { var e = $('input[name=' + n + ']:checked', calc); return e ? e.value : ''; };
    var run = function () {
      var p = PAGES[val('pg')], lo = p[0], hi = p[1], picked = [];
      $$('input[name=ex]:checked', calc).forEach(function (e) {
        lo += EXTRA[e.value][0]; if (hi) hi += EXTRA[e.value][1]; picked.push(e.getAttribute('data-name'));
      });
      if (val('ph') === '1') { lo += 10000; if (hi) hi += 20000; }
      calcRange = fmt(lo) + ' – ' + fmt(hi) + ' Ft';
      $('#cRange').innerHTML = '<span>' + fmt(lo) + ' –</span> <span>' + fmt(hi) + ' Ft</span>';
      var m = val('mt'), ml = $('#cMonth'), fr = $('#cFree');
      var cn = $('#cNote'); if (cn) cn.hidden = !$('input[name=ex][value=book]:checked', calc);
      if (m === '0') { ml.textContent = 'Havi karbantartás nélkül'; fr.hidden = true; }
      else { ml.textContent = '+ ' + PKG[m] + ' karbantartás: ' + fmt(+m) + ' Ft/hó'; fr.hidden = false; }
      calcSummary = PG_TXT[val('pg')] + (picked.length ? ', ' + picked.join(', ').toLowerCase() : '') +
        (val('ph') === '1' ? ', segítség a képekkel' : '') +
        (m !== '0' ? ', ' + PKG[m] + ' karbantartás' : ', karbantartás nélkül') +
        ' · becsült ár: ' + calcRange;
      if (attached) showChip();
    };
    calc.addEventListener('change', run);
    run();
  }

  /* ---------- árbecslő → űrlap ---------- */
  var attached = false;
  var chip = $('#cfChip'), chipText = $('#cfChipText');
  function showChip() { if (!chip) return; chipText.textContent = calcSummary; chip.classList.add('on'); }
  var attachBtn = $('#cAttach');
  if (attachBtn) attachBtn.addEventListener('click', function () {
    attached = true; showChip();
    var note = $('#cAttached'); if (note) note.textContent = 'Hozzáadtam az üzenetedhez. Már csak a neved és az e-mail címed kell.';
    if (contact) contact.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    setTimeout(function () { var n = $('#cfName'); if (n) n.focus({ preventScroll: true }); }, reduce ? 0 : 650);
  });
  var chipX = $('#cfChipX');
  if (chipX) chipX.addEventListener('click', function () {
    attached = false; chip.classList.remove('on');
    var note = $('#cAttached'); if (note) note.textContent = '';
    var n = $('#cfMsg'); if (n) n.focus();
  });

  /* ---------- e-mail cím másolása ---------- */
  var copyBtn = $('#copyMail');
  if (copyBtn) copyBtn.addEventListener('click', function () {
    var t = copyBtn.getAttribute('data-mail');
    var done = function () { copyBtn.textContent = 'kimásolva'; setTimeout(function () { copyBtn.textContent = 'másolás'; }, 1800); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { window.location.href = 'mailto:' + t; });
    else window.location.href = 'mailto:' + t;
  });

  /* ---------- kapcsolatfelvételi űrlap (Web3Forms → info@az-digital.hu) ---------- */
  var W3F_KEY = '247133a4-9100-4bb6-9ef7-ec637f93139d';   // nyilvános űrlapkulcs, nem titkos adat
  var form = $('#contactForm');
  if (form) {
    var out = $('#cfMsgOut'), send = $('#cfSend');
    var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    var setErr = function (fieldId, inputId, msg) {
      var f = doc.getElementById(fieldId), i = doc.getElementById(inputId), e = doc.getElementById(inputId + 'Err');
      if (msg) { f.setAttribute('data-invalid', ''); i.setAttribute('aria-invalid', 'true'); e.textContent = msg; }
      else { f.removeAttribute('data-invalid'); i.removeAttribute('aria-invalid'); e.textContent = ''; }
      return !msg;
    };
    var validate = function () {
      var okName = setErr('fName', 'cfName', form.nev.value.trim().length < 2 ? 'Írd be a neved, hogy tudjam, kinek válaszolok.' : '');
      var mail = form.email.value.trim();
      var okMail = setErr('fMail', 'cfMail', !mail ? 'Írd be az e-mail címed, erre fogok válaszolni.' : (!EMAIL_RE.test(mail) ? 'Ez nem tűnik érvényes e-mail címnek.' : ''));
      return okName && okMail;
    };
    ['cfName', 'cfMail'].forEach(function (id) {
      var el = doc.getElementById(id);
      el.addEventListener('blur', function () { if (el.value.trim()) validate(); });
      el.addEventListener('input', function () { if (el.getAttribute('aria-invalid')) validate(); });
    });
    var mailtoFallback = function (data) {
      var body = 'Név: ' + data.nev + '\nVállalkozás: ' + (data.ceg || '-') + '\n\n' + (data.uzenet || '') +
        (data.talk ? '\n\nTelefonon vagy személyesen is szívesen egyeztetnék.' : '') + (data.calc ? '\n\nÁrbecslő: ' + data.calc : '');
      return 'mailto:info@az-digital.hu?subject=' + encodeURIComponent('Megkeresés az az-digital.hu-ról') + '&body=' + encodeURIComponent(body);
    };
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      out.className = 'form-msg'; out.textContent = '';
      if (!validate()) { var bad = $('[aria-invalid="true"]', form); if (bad) bad.focus(); return; }
      if (form.botcheck.checked) return;
      var data = {
        nev: form.nev.value.trim(), email: form.email.value.trim(), ceg: form.ceg.value.trim(),
        uzenet: form.uzenet.value.trim(), talk: $('#cfTalk').checked, calc: attached ? calcSummary : ''
      };
      send.disabled = true; out.textContent = 'Küldés…';
      fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({
          access_key: W3F_KEY,
          subject: 'Új megkeresés: ' + (data.ceg || data.nev),
          from_name: 'az-digital.hu',
          botcheck: false,
          name: data.nev,
          email: data.email,
          'Vállalkozás': data.ceg || '-',
          'Üzenet': data.uzenet || '-',
          'Egyeztetés': data.talk ? 'Telefonon vagy személyesen is szívesen egyeztetne' : '-',
          'Árbecslő': data.calc || '-'
        })
      })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (!d || !d.success) throw new Error('send');
          form.hidden = true;
          var s = $('#cfSent'); s.classList.add('on'); s.focus();
        })
        .catch(function () {
          out.className = 'form-msg bad';
          out.innerHTML = 'Most nem sikerült elküldeni. <a href="' + mailtoFallback(data).replace(/"/g, '&quot;') + '" style="color:inherit">Küldd el e-mailben</a>, az üzeneted már benne van.';
        })
        .then(function () { send.disabled = false; if (out.textContent === 'Küldés…') out.textContent = ''; });
    });
  }
})();
