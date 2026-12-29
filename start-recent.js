/* آخر العمليات على شاشة البداية — قراءة فقط من نفس /api/scans اللي السجل بيقرأ منه.
   ملف مستقل عن app.js: مابيغيّرش أي سلوك، ولو اتشال السطر بتاعه من index.html الشاشة بترجع زي ما كانت. */
(function () {
  'use strict';
  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var MAX = 7;

  function when(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d)) return '';
    var hh = d.getHours(), mm = String(d.getMinutes()).padStart(2, '0');
    var ap = hh >= 12 ? 'م' : 'ص';
    hh = hh % 12 || 12;
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' · ' + hh + ':' + mm + ' ' + ap;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function row(s) {
    var name = (s.label && s.label.trim()) ? s.label : 'فحص بدون اسم';
    var meta = (s.actor && s.actor.name ? s.actor.name + ' · ' : '') + when(s.at);
    return '<div class="log-row">' +
      '<span class="src"><bdi>' + esc(name) + '</bdi></span>' +
      '<span class="num">' + esc(s.total) + ' عنصر</span>' +
      '<span class="meta">' + esc(meta) + '</span>' +
      '</div>';
  }

  function paint() {
    var panel = document.getElementById('start-recent');
    var list = document.getElementById('start-recent-list');
    if (!panel || !list) return;
    var tok = null;
    try { tok = localStorage.getItem('pg.token'); } catch (e) {}
    if (!tok) { panel.hidden = true; return; }
    fetch('/api/scans', { headers: { authorization: 'Bearer ' + tok } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.scans || !d.scans.length) { panel.hidden = true; return; }
        list.innerHTML = d.scans.slice(0, MAX).map(row).join('');
        panel.hidden = false;
      })
      .catch(function () { panel.hidden = true; });
  }

  function init() {
    var all = document.getElementById('start-recent-all');
    if (all) all.addEventListener('click', function () {
      var b = document.querySelector('.tab[data-tab="log"]');
      if (b) b.click();
    });
    /* بعد ما app.js يفتح الحساب — بنقرا نفس اللي بيقراه */
    var tries = 0;
    (function wait() {
      var app = document.getElementById('view-app');
      var tok = null;
      try { tok = localStorage.getItem('pg.token'); } catch (e) {}
      if (app && !app.hidden && tok) return paint();
      if (++tries > 40) return;
      setTimeout(wait, 150);
    })();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
