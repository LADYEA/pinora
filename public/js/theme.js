// Pinora — tema (açık/koyu). <head> içinde senkron çalışır; ilk boyamadan önce temayı uygular, böylece yanıp sönme olmaz.
(function () {
  'use strict';
  var KEY = 'pinora-tema';
  var root = document.documentElement;
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { /* özel gezinti vb. */ }
  var theme = saved === 'dark' || saved === 'light' ? saved : 'light';
  root.setAttribute('data-theme', theme);

  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-theme-toggle]');
    if (!btn) return;
    theme = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', theme);
    try { localStorage.setItem(KEY, theme); } catch (err) { /* sessiz geç */ }
    document.querySelectorAll('[data-theme-toggle]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(theme === 'dark'));
    });
  });
})();
