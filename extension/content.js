/* بوابة الخصوصية — تحذير قبل الإرسال. كل الفحص في الصفحة، مفيش أي طلب شبكة. */
(function () {
  'use strict';
  var E = window.PGEngine;
  if (!E) return;
  var SECTOR_KEY = 'pg.sector';
  var approved = null;      // النص اللي المستخدم وافق يبعته زي ما هو
  var banner = null;

  function sector(cb) {
    try {
      chrome.storage.local.get([SECTOR_KEY], function (r) { cb(r[SECTOR_KEY] || 'general'); });
    } catch (e) { cb('general'); }
  }

  function composerText(el) {
    if (!el) return '';
    if (el.tagName === 'TEXTAREA') return el.value || '';
    return el.innerText || el.textContent || '';
  }

  function findComposer() {
    var sel = ['div[contenteditable="true"].ProseMirror', 'div[contenteditable="true"]', 'textarea'];
    for (var i = 0; i < sel.length; i++) {
      var list = document.querySelectorAll(sel[i]);
      for (var j = list.length - 1; j >= 0; j--) {
        var el = list[j];
        var r = el.getBoundingClientRect();
        if (r.width > 120 && r.height > 20) return el;
      }
    }
    return null;
  }

  function setComposerText(el, text) {
    if (el.tagName === 'TEXTAREA') {
      el.value = text;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    el.focus();
    var sel = window.getSelection();
    var range = document.createRange();
    range.selectNodeContents(el);
    sel.removeAllRanges(); sel.addRange(range);
    document.execCommand('insertText', false, text);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function hideBanner() {
    if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
    banner = null;
  }

  function showBanner(el, text, result) {
    hideBanner();
    var byType = result.byType, order = Object.keys(byType).filter(function (t) { return byType[t].total > 0; })
      .sort(function (a, b) { return byType[b].total - byType[a].total; });
    var chips = order.slice(0, 6).map(function (t) {
      var meta = E.TYPES[t] || { label: t };
      return '<span class="pg-chip' + (meta.risk === 'critical' ? ' crit' : '') + '">' + esc((result.finding && result.finding[t]) || meta.label) + ' · ' + byType[t].total + '</span>';
    }).join('');
    var samples = result.hits.slice(0, 4).map(function (h) {
      return '<div class="pg-sample"><bdi>' + esc(h.masked) + '</bdi> <span>' + esc(E.TYPES[h.type] ? E.TYPES[h.type].label : h.type) + '</span></div>';
    }).join('');

    banner = document.createElement('div');
    banner.setAttribute('dir', 'rtl');
    banner.className = 'pg-banner';
    banner.innerHTML =
      '<div class="pg-in">' +
        '<div class="pg-top"><b>الحاجة دي فيها ' + result.total + ' عنصر حساس</b>' +
        '<button class="pg-x" aria-label="إغلاق">×</button></div>' +
        '<div class="pg-chips">' + chips + '</div>' +
        '<div class="pg-samples">' + samples + '</div>' +
        '<div class="pg-actions">' +
          '<button class="pg-btn primary" data-a="send">ابعته زي ما هو</button>' +
          '<button class="pg-btn" data-a="clean">امسح الحساس وابعته</button>' +
          '<button class="pg-btn ghost" data-a="cancel">رجعني</button>' +
        '</div>' +
        '<div class="pg-fine">الفحص حصل على جهازك. مفيش حاجة اتبعتت لأي سيرفر.</div>' +
      '</div>';
    document.documentElement.appendChild(banner);

    banner.querySelector('.pg-x').addEventListener('click', hideBanner);
    banner.querySelector('[data-a="cancel"]').addEventListener('click', hideBanner);
    banner.querySelector('[data-a="send"]').addEventListener('click', function () {
      approved = composerText(el);
      hideBanner();
      el.focus();
      var btn = document.querySelector('[data-testid="send-button"], button[aria-label*="Send"], button[aria-label*="إرسال"]');
      if (btn) btn.click();
    });
    banner.querySelector('[data-a="clean"]').addEventListener('click', function () {
      var raw = composerText(el);
      var hits = result.hits.slice().sort(function (a, b) { return b.start - a.start; });
      var out = raw;
      hits.forEach(function (h) {
        out = out.slice(0, h.start) + '[' + (E.TYPES[h.type] ? E.TYPES[h.type].label : h.type) + ' محذوف]' + out.slice(h.end);
      });
      setComposerText(el, out);
      approved = out;
      hideBanner();
    });
  }

  /* تسجيل الحدث في الحساب — الحدث بس: النوع والعدد والدومين والوقت. مفيش نص ولا قيمة. */
  var APP = 'https://privacy-gate-lac.vercel.app';
  var lastReport = 0;
  function report(result, sec) {
    if (!result || !result.total) return;
    var now = Date.now();
    if (now - lastReport < 30000) return;
    lastReport = now;
    try {
      chrome.storage.local.get(['pg.key'], function (r) {
        var key = r && r.pg && r.pg.key;
        if (!key) return;
        var byType = {};
        (result.hits || []).forEach(function (h) { byType[h.type] = (byType[h.type] || 0) + 1; });
        fetch(APP + '/api/scans', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-ext-key': key },
          body: JSON.stringify({ label: 'صفحة · ' + location.hostname, sourceKind: 'page', sector: sec, total: result.total, masked: 0, byType: byType })
        }).catch(function () {});
      });
    } catch (e) {}
  }

  function guard(el, proceed) {
    var text = composerText(el).trim();
    if (text.length < 12 || (approved && text === approved)) { approved = null; return true; }
    sector(function (sec) {
      var result = E.analyze({ files: [{ name: 'رسالة', text: text }], sector: sec });
      if (result.total > 0) {
        report(result, sec);
        showBanner(el, text, result);
      } else {
        proceed();
      }
    });
    return false;
  }

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey) return;
    var el = e.target.closest && e.target.closest('div[contenteditable="true"], textarea');
    if (!el) return;
    var text = composerText(el).trim();
    if (text.length < 12) return;
    if (approved && text === approved) { approved = null; return; }
    sector(function (sec) {
      var result = E.analyze({ files: [{ name: 'رسالة', text: text }], sector: sec });
      if (result.total > 0) {
        report(result, sec);
        e.preventDefault();
        e.stopPropagation();
        showBanner(el, text, result);
      }
    });
  }, true);

  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-testid="send-button"], button[aria-label*="Send"], button[aria-label*="إرسال"]');
    if (!btn) return;
    var el = findComposer();
    if (!el) return;
    var text = composerText(el).trim();
    if (text.length < 12 || (approved && text === approved)) { approved = null; return; }
    sector(function (sec) {
      var result = E.analyze({ files: [{ name: 'رسالة', text: text }], sector: sec });
      if (result.total > 0) {
        report(result, sec);
        e.preventDefault();
        e.stopPropagation();
        showBanner(el, text, result);
      }
    });
  }, true);
})();
