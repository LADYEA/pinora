// Pinora — küçük ve bağımlılıksız istemci kodu (CSP uyumlu: satır içi script yok)
(function () {
  'use strict';

  // Mobil menü
  var toggle = document.querySelector('[data-nav-toggle]');
  var menu = document.getElementById('menu');
  if (toggle && menu) {
    toggle.addEventListener('click', function () {
      var open = menu.hasAttribute('hidden');
      if (open) menu.removeAttribute('hidden');
      else menu.setAttribute('hidden', '');
      toggle.setAttribute('aria-expanded', String(open));
    });
  }

  // Bildirimleri kapat
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-flash-close]');
    if (btn) btn.closest('.flash').remove();
  });

  // Silme / iptal onayları
  document.addEventListener('submit', function (e) {
    var msg = e.target.getAttribute && e.target.getAttribute('data-confirm');
    if (msg && !window.confirm(msg)) e.preventDefault();
  });

  // Sepette adet değişince formu gönder
  document.querySelectorAll('[data-autosubmit]').forEach(function (el) {
    el.addEventListener('change', function () {
      el.form.submit();
    });
  });

  // Kod kopyalama
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-copy]');
    if (!btn) return;
    var text = btn.getAttribute('data-copy');
    var done = function () {
      var old = btn.innerHTML;
      btn.textContent = 'Kopyalandı ✓';
      setTimeout(function () { btn.innerHTML = old; }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () {});
    } else {
      var ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch (err) { /* sessiz geç */ }
      ta.remove();
    }
  });

  // Mobilde filtre kutusu kapalı başlasın
  var fb = document.querySelector('details.filter-box');
  if (fb && window.matchMedia('(max-width: 900px)').matches) fb.removeAttribute('open');

  // Stok rezervasyonu geri sayımı
  var timer = document.querySelector('[data-expires]');
  if (timer) {
    var end = new Date(timer.getAttribute('data-expires')).getTime();
    var tick = function () {
      var left = Math.max(0, Math.floor((end - Date.now()) / 1000));
      var m = String(Math.floor(left / 60)).padStart(2, '0');
      var s = String(left % 60).padStart(2, '0');
      timer.textContent = left > 0 ? m + ':' + s + ' kaldı' : 'Süre doldu';
      if (left > 0) setTimeout(tick, 1000);
    };
    tick();
  }

  // Arama önerileri
  var input = document.querySelector('[data-suggest]');
  var box = document.querySelector('[data-suggest-box]');
  if (input && box) {
    var timerId = null;
    var seq = 0;
    var esc = function (s) {
      return String(s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    };
    var hide = function () { box.hidden = true; box.innerHTML = ''; };
    // Öneri satırı için küçük ürün kutusu (sunucudaki partials/tile.ejs ile aynı yapı)
    var tile = function (p) {
      var st = '--tile-bg:' + esc(p.bg) + ';--tile-fg:' + esc(p.fg);
      var inner = '';
      if (p.photo) inner = '<img class="tile-photo" src="' + esc(p.photo) + '" alt="">';
      else if (p.logo) inner = '<img class="tile-logo' + (/.jpe?g$/i.test(p.logo) ? ' multiply' : '') + '" src="' + esc(p.logo) + '" alt="">';
      return '<div class="tile tile-xs" style="' + st + '">' + inner + '</div>';
    };
    input.addEventListener('input', function () {
      clearTimeout(timerId);
      var q = input.value.trim();
      if (q.length < 2) return hide();
      timerId = setTimeout(function () {
        var mine = ++seq;
        fetch('/api/ara?q=' + encodeURIComponent(q), { headers: { Accept: 'application/json' } })
          .then(function (r) { return r.json(); })
          .then(function (rows) {
            if (mine !== seq) return;
            if (!rows.length) {
              box.innerHTML = '<div class="none">“' + esc(q) + '” için sonuç yok.</div>';
            } else {
              box.innerHTML = rows.map(function (p) {
                return '<a href="' + esc(p.url) + '">' + tile(p) +
                  '<span>' + esc(p.name) + '<small>' + esc(p.category) + (p.stock <= 0 ? ' · Tükendi' : '') + '</small></span><b>' + esc(p.price) + '</b></a>';
              }).join('');
            }
            box.hidden = false;
          })
          .catch(hide);
      }, 180);
    });
    document.addEventListener('click', function (e) { if (!e.target.closest('.search')) hide(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') hide();
    });
  }
})();
