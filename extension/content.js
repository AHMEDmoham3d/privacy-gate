/* بوابة الخصوصية — تحذير قبل الإرسال. كل الفحص والتعمية في الصفحة، مفيش أي طلب شبكة. */
(function () {
  'use strict';
  var E = window.PGEngine;
  if (!E) return;
  var R = window.PGRedact;              /* التعمية بتحصل هنا، على الجهاز */
  var SEC = 'general';                  /* القطاع مقروء قبل الحدث، عشان القرار يبقى متزامن */
  var IDENT = null;                     /* اللي السيرفر قاله: مين ده وأنهي مكتب وأنهي سياسة */
  var IDENT_TRIED = false;
  var approved = null;                  /* نص المستخدم وافق يبعته زي ما هو أو معمّى */
  var bypass = false;                   /* إحنا اللي بنبعت، فالشريط مايفتحش تاني */
  var banner = null;
  var seen = {};

  /* ---------- الإعداد ---------- */
  function readCfg() {
    try {
      chrome.storage.local.get(['pg'], function (r) {
        var pg = (r && r.pg) || {};
        if (pg.sector) SEC = pg.sector;
        if (pg.identity && pg.identity.ok) IDENT = pg.identity;
        askIdentity();
      });
    } catch (e) { askIdentity(); }
    try {
      chrome.storage.onChanged.addListener(function (ch) {
        if (ch && ch.pg && ch.pg.newValue && ch.pg.newValue.sector) SEC = ch.pg.newValue.sector;
      });
    } catch (e) {}
  }
  /* الهوية بتتسأل من السيرفر. لو مفيش رد، بنحذّر عام ونقول إننا مش قادرين نتأكد — مش بنفترض «فرد». */
  function askIdentity() {
    if (IDENT_TRIED) return;
    IDENT_TRIED = true;
    try {
      chrome.runtime.sendMessage({ type: 'pg.whoami' }, function (res) {
        if (res && res.ok && res.identity) IDENT = res.identity;
      });
    } catch (e) {}
  }

  readCfg();

  function composerText(el) {
    if (!el) return '';
    if (el.tagName === 'TEXTAREA') return el.value || '';
    return el.innerText || el.textContent || '';
  }

  function isComposer(el) {
    if (!el) return false;
    if (el.tagName === 'TEXTAREA') return true;
    return el.getAttribute && el.getAttribute('contenteditable') === 'true';
  }

  function closestComposer(node) {
    while (node && node !== document) {
      if (node.nodeType === 1 && isComposer(node)) return node;
      node = node.parentNode;
    }
    return null;
  }

  function findComposer() {
    var sel = ['#prompt-textarea', '#mobile-composer-prompt', 'div[contenteditable="true"].ProseMirror', 'div[contenteditable="true"]', 'textarea'];
    for (var i = 0; i < sel.length; i++) {
      var list = document.querySelectorAll(sel[i]);
      for (var j = list.length - 1; j >= 0; j--) {
        var el = list[j];
        var r = el.getBoundingClientRect();
        if (r.width > 100 && r.height > 16) return el;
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
    sel.removeAllRanges();
    sel.addRange(range);
    var ok = false;
    try { ok = document.execCommand('insertText', false, text); } catch (e) { ok = false; }
    if (!ok) {
      /* ProseMirror ممكن يرفض execCommand — بنعمل لصق صناعي */
      try {
        var dt = new DataTransfer();
        dt.setData('text/plain', text);
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      } catch (e2) {}
    }
  }

  function hideBanner() {
    if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
    banner = null;
  }

  /* ---------- معرّف الرسالة والتسجيل ---------- */
  function msgId(text) {
    var s = location.hostname + '|' + text, h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    var b = (h >>> 0).toString(36);
    while (b.length < 7) b = '0' + b;
    return 'm' + b;
  }

  /* تسجيل واحد لكل رسالة، وقت القرار. مفيش نص ولا قيمة — نوع وعدد ودومين وقرار. */
  function report(result, sec, id, decision) {
    if (!result || !result.total) return;
    var k = id + '|' + decision;
    if (seen[k]) return;
    seen[k] = 1;
    try {
      chrome.storage.local.get(['pg'], function (r) {
        var key = r && r.pg && r.pg.key;
        if (!key) return;
        var byType = {};
        (result.hits || []).forEach(function (h) { byType[h.type] = (byType[h.type] || 0) + 1; });
        var body = { host: location.hostname, sourceKind: 'page', sector: sec, total: result.total,
          masked: 0, byType: byType, messageId: id, decision: decision };
        try {
          chrome.runtime.sendMessage({ type: 'pg.report', key: key, body: body }, function () { if (chrome.runtime.lastError) {} });
        } catch (e) {}
      });
    } catch (e) {}
  }

  /* ---------- الشريط ---------- */
  function ensureCss() {
    if (document.getElementById('pg-style')) return;
    var st = document.createElement('style');
    st.id = 'pg-style';
    st.textContent =
      '.pg-banner{position:fixed;inset-inline:0;bottom:16px;z-index:2147483000;display:flex;justify-content:center;pointer-events:none}' +
      '.pg-banner .pg-in{pointer-events:auto;width:min(560px,calc(100vw - 24px));background:#fff;border:1px solid #E2E2E2;border-radius:2px;box-shadow:0 8px 24px rgba(0,0,0,.10);padding:14px 16px;font-family:"Segoe UI",Tahoma,Arial,sans-serif;color:#111}' +
      '.pg-banner .pg-top{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:14px}' +
      '.pg-banner .pg-x{border:0;background:transparent;font-size:18px;line-height:1;cursor:pointer;color:#666}' +
      '.pg-banner .pg-chips{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 8px}' +
      '.pg-banner .pg-chip{font-size:11.5px;padding:3px 8px;border:1px solid #E2E2E2;border-radius:2px;background:#FAFAFA}' +
      '.pg-banner .pg-chip.crit{border-color:#C0392B;color:#C0392B}' +
      '.pg-banner .pg-samples{display:grid;gap:4px;margin-bottom:10px}' +
      '.pg-banner .pg-sample{font-size:11.5px;color:#444;display:flex;gap:8px;align-items:baseline}' +
      '.pg-banner .pg-sample span{color:#888}' +
      '.pg-banner .pg-actions{display:flex;gap:8px;flex-wrap:wrap}' +
      '.pg-banner .pg-btn{font-family:inherit;font-size:12.5px;font-weight:600;padding:8px 12px;border:1px solid #E2E2E2;background:#fff;border-radius:2px;cursor:pointer}' +
      '.pg-banner .pg-btn.primary{background:#111;border-color:#111;color:#fff}' +
      '.pg-banner .pg-btn.ghost{background:transparent;color:#666}' +
      '.pg-banner .pg-fine{font-size:10.5px;color:#888;margin-top:9px}';
    document.documentElement.appendChild(st);
  }

  function doSend(el) {
    var btn = document.querySelector('[data-testid="send-button"], button[aria-label*="Send"], button[aria-label*="إرسال"], button[aria-label*="إرسال الرسالة"]');
    if (btn && !btn.disabled) { bypass = true; btn.click(); return; }
    bypass = true;
    el.focus();
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
  }

  function mk(tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt != null) n.textContent = txt;
    return n;
  }

  /* الشريط بيتبني بعناصر DOM مش innerHTML — جوجل (جيميني) بتمنع TrustedHTML وinnerHTML بيرمي خطأ */
  function showBanner(elx, text, result, id, sec) {
    hideBanner();
    ensureCss();
    var byType = result.byType;
    var order = Object.keys(byType).filter(function (t) { return byType[t].total > 0; })
      .sort(function (a, b) { return byType[b].total - byType[a].total; });

    var head, fine;
    if (!IDENT) {
      head = 'الرسالة دي فيها ' + result.total + (result.total === 1 ? ' عنصر حساس' : ' عناصر حساسة');
      fine = 'مش قادر أتأكد من حسابك دلوقتي (مفيش رد من السيرفر) — التحذير عام ومش مبني على سياسة مكتبك.';
    } else if (IDENT.mode === 'office') {
      var who = IDENT.member && IDENT.member.name ? IDENT.member.name : '';
      var dept = IDENT.member && IDENT.member.department ? ' · ' + IDENT.member.department : '';
      var blocked = 0;
      (result.hits || []).forEach(function (h) { if ((IDENT.policy.block || []).indexOf(h.type) >= 0) blocked++; });
      head = (blocked ? 'ممنوع يطلع بره ' + (IDENT.office ? IDENT.office.name : 'المكتب') : 'الرسالة دي فيها ' + result.total + ' عنصر حساس');
      if (who) head += ' — ' + who + dept;
      fine = 'سياسة ' + ((IDENT.office && IDENT.office.name) || 'المكتب') + ' (' + ((IDENT.office && IDENT.office.sectorLabel) || '') + '): ' +
        (blocked ? blocked + ' من العناصر دي ممنوع تطلع لأداة خارجية' : 'مفيش عنصر ممنوع في السياسة، بس راجع بنفسك') + '.';
    } else {
      head = 'الرسالة دي فيها ' + result.total + (result.total === 1 ? ' عنصر من بياناتك الشخصية' : ' عناصر من بياناتك الشخصية');
      fine = 'حساب فردي: رقمك القومي وبطاقتك وحسابك البنكي مش بيتشاركوا.';
    }

    banner = document.createElement('div');
    banner.setAttribute('dir', 'rtl');
    banner.className = 'pg-banner';

    var box = mk('div', 'pg-in');
    var top = mk('div', 'pg-top');
    top.appendChild(mk('b', null, head));
    var x = mk('button', 'pg-x', '\u00d7');
    x.setAttribute('aria-label', 'إغلاق');
    top.appendChild(x);
    box.appendChild(top);

    var chips = mk('div', 'pg-chips');
    order.slice(0, 6).forEach(function (t) {
      var meta = E.TYPES[t] || { label: t };
      var isBlocked = IDENT && IDENT.policy && (IDENT.policy.block || []).indexOf(t) >= 0;
      chips.appendChild(mk('span', 'pg-chip' + (isBlocked || meta.risk === 'critical' ? ' crit' : ''),
        ((result.finding && result.finding[t]) || meta.label) + ' \u00b7 ' + byType[t].total));
    });
    box.appendChild(chips);

    var samples = mk('div', 'pg-samples');
    result.hits.slice(0, 4).forEach(function (h) {
      var row = mk('div', 'pg-sample');
      row.appendChild(mk('bdi', null, h.masked));
      row.appendChild(mk('span', null, E.TYPES[h.type] ? E.TYPES[h.type].label : h.type));
      samples.appendChild(row);
    });
    box.appendChild(samples);

    var actions = mk('div', 'pg-actions');
    var bMasked = mk('button', 'pg-btn primary', 'ابعت المعمّى'); bMasked.setAttribute('data-a', 'masked');
    var bEdit = mk('button', 'pg-btn', 'عدّل'); bEdit.setAttribute('data-a', 'edit');
    var bRaw = mk('button', 'pg-btn ghost', 'ابعت زي ما هو'); bRaw.setAttribute('data-a', 'raw');
    actions.appendChild(bMasked); actions.appendChild(bEdit); actions.appendChild(bRaw);
    box.appendChild(actions);

    box.appendChild(mk('div', 'pg-fine', fine + ' التعمية بتحصل على جهازك، واللي بيتبعت للحساب نوع الحساس وعدده وقرارك — مش النص.'));
    banner.appendChild(box);
    document.documentElement.appendChild(banner);

    x.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      report(result, sec, id, 'cancelled');
      hideBanner();
    });

    bMasked.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      var raw = composerText(elx);
      var out = (R && R.redactText) ? R.redactText(raw, E.analyze, sec, E).text : raw;
      hideBanner();
      setComposerText(elx, out);
      approved = out;
      report(result, sec, id, 'sent_masked');
      setTimeout(function () { doSend(elx); }, 80);
    });

    bEdit.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      report(result, sec, id, 'edited');
      hideBanner();
      try { elx.focus(); } catch (err) {}
    });

    bRaw.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      approved = composerText(elx);
      hideBanner();
      report(result, sec, id, 'sent_raw');
      doSend(elx);
    });
  }

  /* ---------- الاعتراض: متزامن، قبل ما الحدث يخلص ---------- */
  function guard(el, ev) {
    if (!el) return false;
    var text = composerText(el).trim();
    if (text.length < 12) return false;
    if (bypass) { bypass = false; return false; }
    if (approved && text === approved) { approved = null; return false; }
    var result;
    try {
      result = E.analyze({ files: [{ name: 'رسالة', text: text }], sector: SEC });
      /* نفس عدّاد الموقع بالظبط: السياسة المشتركة هي اللي بتقرر إيه اللي بيتعمّى،
         فالرقم اللي بيظهر في التحذير هو نفس الرقم اللي شاشة الفحص بتقوله. */
      if (result && R && R.applyToReport) result = R.applyToReport(result, [{ name: 'رسالة', text: text }], E);
    } catch (e) { return false; }
    if (!result || !result.total) return false;
    if (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
    }
    showBanner(el, text, result, msgId(text), SEC);
    return true;
  }

  document.addEventListener('keydown', function (e) {
    if (e.isComposing || e.keyCode === 229) return;       /* كتابة عربي بالتشكيل مش إرسال */
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    var el = closestComposer(e.target);
    if (!el) return;
    guard(el, e);
  }, true);

  document.addEventListener('submit', function (e) {
    var el = findComposer();
    if (!el) return;
    /* بس الفورم اللي جواه خانة الكتابة — مش أي فورم تاني في الصفحة */
    if (!(e.target && e.target.contains && e.target.contains(el))) return;
    guard(el, e);
  }, true);

  document.addEventListener('click', function (e) {
    var t = e.target;
    while (t && t !== document) {
      if (t.nodeType === 1 && (t.matches && t.matches('[data-testid="send-button"], button[aria-label*="Send"], button[aria-label*="إرسال"]'))) break;
      t = t.parentNode;
    }
    if (!t || t === document) return;
    var el = findComposer();
    if (!el) return;
    guard(el, e);
  }, true);
})();
