/* بوابة الخصوصية — العدّاد العام.
   بيشتغل بمحرّك المنتج نفسه (engine.js) في المتصفح: مفيش نداء شبكة، مفيش موديل،
   ومفيش نص بيتبعت. اللي بيتعرض: العدد، والأنواع، ومقاطع متعمّاة من النص نفسه. */
(function () {
  'use strict';
  var E = window.PGEngine;
  var SAMPLES = window.PG_SAMPLES || {};
  if (!E) return;

  var SECTOR_ORDER = ['accounting', 'law', 'clinic', 'lab'];
  var el = {
    text: document.getElementById('gate-text'),
    run: document.getElementById('gate-run'),
    clear: document.getElementById('gate-clear'),
    samples: document.getElementById('gate-samples'),
    out: document.getElementById('gate-out'),
    sector: document.getElementById('gate-sector')
  };
  if (!el.text || !el.out) return;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* المقطع اللي حوالين الإصابة: سطر واحد، والنص نفسه مستبدل بالتعمية */
  function contextOf(text, hit) {
    var from = Math.max(0, hit.start - 26);
    var to = Math.min(text.length, hit.end + 26);
    var head = text.slice(from, hit.start);
    var tail = text.slice(hit.end, to);
    var nl = head.lastIndexOf('\n');
    if (nl >= 0) head = head.slice(nl + 1);
    var nl2 = tail.indexOf('\n');
    if (nl2 >= 0) tail = tail.slice(0, nl2);
    head = (from > 0 && head ? '…' : '') + head;
    tail = tail + (to < text.length ? '…' : '');
    return {
      before: head.replace(/\s+/g, ' '),
      after: tail.replace(/\s+/g, ' ')
    };
  }

  function render(text) {
    var sector = (el.sector && el.sector.value) || 'general';
    var res;
    try {
      res = E.analyze({ files: [{ name: 'لصق', text: text }], sector: sector });
    } catch (e) {
      el.out.innerHTML = '<p class="gate-empty">حصلت مشكلة في القراءة. جرّب نص تاني.</p>';
      return;
    }
    var hits = (res.hits || []).slice();
    var total = res.total || hits.length;

    var byType = {};
    hits.forEach(function (h) { byType[h.type] = (byType[h.type] || 0) + 1; });
    var types = Object.keys(byType).sort(function (a, b) { return byType[b] - byType[a]; }).slice(0, 12);

    var html = '';
    html += '<div class="count' + (total ? '' : ' zero') + '">' +
      '<span class="big" dir="ltr">' + total + '</span>' +
      '<span class="u">' + (total ? 'حاجة معرِّفة اتلقطت<br>في النص ده' : 'مفيش حاجة معرِّفة<br>في النص ده') + '</span>' +
      '</div>';

    if (types.length) {
      html += '<div class="bars">';
      types.forEach(function (t) {
        var label = (E.TYPES[t] && E.TYPES[t].label) || t;
        var risk = (E.TYPES[t] && E.TYPES[t].risk) || '';
        html += '<div class="bar-row"><span class="lab"><span class="dot' + (risk === 'critical' ? ' high' : '') + '"></span>' +
          esc(label) + '</span><span class="num" dir="ltr">' + byType[t] + '</span></div>';
      });
      html += '</div>';
    }

    var shown = hits.slice(0, 3);
    if (shown.length) {
      html += '<div class="gate-list">';
      shown.forEach(function (h) {
        var label = (E.TYPES[h.type] && E.TYPES[h.type].label) || h.type;
        var ctx = contextOf(text, h);
        var tag = h.confidence === 'partial' ? 'تحقق جزئي' : (h.confidence === 'context' ? 'من السياق' : 'متحقق');
        html += '<div class="gate-item"><div class="t"><b>' + esc(label) + '</b><span>' + esc(tag) + '</span></div>' +
          '<div class="s"><span dir="auto">' + esc(ctx.before) + '</span><mark dir="ltr">' + esc(h.masked || '•') + '</mark><span dir="auto">' + esc(ctx.after) + '</span></div></div>';
      });
      html += '</div>';
      if (hits.length > shown.length) {
        html += '<p class="gate-note">فيه ' + (hits.length - shown.length) + ' تانيين في نفس النص، مش معروضين هنا.</p>';
      }
    }

    html += '<p class="gate-note">الفحص حصل في المتصفح: مفيش نص طلع من الجهاز، ومفيش موديل اتنداء. ' +
      'الأرقام دي قواعد وتحقق حسابي — بتتكرر بنفس النتيجة كل مرة.</p>';

    el.out.innerHTML = html;
  }

  function readFile(file) {
    var fr = new FileReader();
    fr.onload = function () {
      el.text.value = String(fr.result || '').slice(0, 400000);
      render(el.text.value);
    };
    fr.readAsText(file, 'utf-8');
  }

  el.run && el.run.addEventListener('click', function () {
    var t = el.text.value.trim();
    if (!t) { el.text.focus(); return; }
    render(el.text.value);
  });

  el.clear && el.clear.addEventListener('click', function () {
    el.text.value = '';
    el.out.innerHTML = '<p class="gate-empty">الصق نص أو اختار عيّنة، وبعدها دوس «عدّ».</p>';
    el.text.focus();
  });

  /* Ctrl/Cmd + Enter */
  el.text.addEventListener('keydown', function (ev) {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') { ev.preventDefault(); render(el.text.value); }
  });

  if (el.samples) {
    SECTOR_ORDER.forEach(function (key) {
      var s = SAMPLES[key];
      if (!s) return;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = s.label;
      b.addEventListener('click', function () {
        if (el.sector) el.sector.value = s.sector || 'general';
        el.text.value = s.text;
        render(s.text);
        el.out.scrollIntoView({ block: 'nearest' });
      });
      el.samples.appendChild(b);
    });
    var g = document.createElement('button');
    g.type = 'button';
    g.className = 'chip';
    g.textContent = 'نص من عندك — ابدأ من الصفر';
    g.addEventListener('click', function () {
      el.text.value = '';
      el.text.focus();
    });
    el.samples.appendChild(g);
  }

  var fileInput = document.getElementById('gate-file');
  fileInput && fileInput.addEventListener('change', function () {
    if (fileInput.files && fileInput.files[0]) readFile(fileInput.files[0]);
  });
})();
