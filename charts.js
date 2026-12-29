/* رسوم حقيقية من بيانات الحساب نفسه — SVG مكتوب بالإيد، مفيش مكتبة.
   قاعدة واحدة: لو مفيش بيانات، بنقولها. مش بنرسم خط صفر يبان كأنه نتيجة. */
(function () {
  var NS = 'http://www.w3.org/2000/svg';
  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var TOKEN_KEY = 'pg.token';

  function svgEl(name, attrs) {
    var n = document.createElementNS(NS, name);
    if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }
  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }
  /* الرسم بيتعاد على العرض الحقيقي للصندوق — مفيش تمديد للـviewBox،
     فالبارات والليبلز والشعر بيقعدوا على نفس المحور بالظبط. */
  function autoSize(host, inset, render) {
    host.__pgRender = render;
    host.__pgInset = inset;
    if (host.__pgRO || !window.ResizeObserver) return;
    host.__pgRO = new ResizeObserver(function () {
      var w = Math.round(host.clientWidth - (host.__pgInset || 0));
      if (w > 200 && Math.abs(w - (host.__pgUsed || 0)) > 2) host.__pgRender(w);
    });
    host.__pgRO.observe(host);
  }
  function lab(text, cls) {
    var d = document.createElement('div');
    if (cls) d.className = cls;
    d.textContent = text;
    return d;
  }
  function dayKey(d) {
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function monthKey(d) {
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1);
  }
  function token() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } }

  /* ---------- شريط النشاط: آخر ١٤ يوم ---------- */
  function activity(host, days) {
    clear(host);
    var H = 104, padB = 0, padT = 12;
    var W = Math.max(260, Math.round((host.clientWidth || 560) - 32));
    var max = 1;
    days.forEach(function (d) { max = Math.max(max, d.scans, d.questions); });
    var any = days.some(function (d) { return d.scans || d.questions; });

    var head = document.createElement('div');
    head.className = 'ch-head';
    head.appendChild(lab('آخر ١٤ يوم', 'ch-title'));
    var key = document.createElement('div');
    key.className = 'ch-key';
    key.innerHTML = '<span class="k"><i class="sw sw-a"></i>فحوصات</span><span class="k"><i class="sw sw-b"></i>أسئلة</span>';
    head.appendChild(key);
    host.appendChild(head);

    if (!any) {
      host.appendChild(lab('مفيش نشاط في آخر ١٤ يوم — الشريط بيتفضى لما يبدأ الاستخدام.', 'ch-empty'));
      return;
    }

    var used = 0;
    function render(W) {
      used = W; host.__pgUsed = W;
      clear(host);
      host.appendChild(head);
      var plotH = H - padT;
      var slot = W / days.length;
      var bw = Math.max(3, Math.min(7, slot * 0.26));
      var svgH = H + 18;
      var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + svgH, width: W, height: svgH, class: 'ch-svg', role: 'img' });
      svg.setAttribute('aria-label', 'عدد الفحوصات والأسئلة في كل يوم من آخر ١٤ يوم');
      days.forEach(function (d, i) {
        var cx = slot * i + slot / 2;
        var hs = d.scans ? Math.max(2, (d.scans / max) * plotH) : 0;
        var hq = d.questions ? Math.max(2, (d.questions / max) * plotH) : 0;
        if (hs) svg.appendChild(svgEl('rect', { x: cx - bw - 1, y: padT + plotH - hs, width: bw, height: hs, rx: 1, class: 'bar-a' }));
        if (hq) svg.appendChild(svgEl('rect', { x: cx + 1, y: padT + plotH - hq, width: bw, height: hq, rx: 1, class: 'bar-b' }));
      });
      svg.appendChild(svgEl('line', { x1: 0, y1: padT + .5, x2: W, y2: padT + .5, class: 'ch-grid' }));
      var topVal = svgEl('text', { x: 2, y: padT - 4, 'text-anchor': 'start', class: 'ch-top' });
      topVal.textContent = max;
      svg.appendChild(topVal);
      svg.appendChild(svgEl('line', { x1: 0, y1: padT + plotH + .5, x2: W, y2: padT + plotH + .5, class: 'ch-axis' }));

      var step = W < 420 ? 3 : (W < 620 ? 2 : 1);
      var last = days.length - 1;
      var showLast = step === 1 || (last % step) >= 2;
      days.forEach(function (d, i) {
        if ((i % step) && !(showLast && i === last)) return;
        var t = svgEl('text', { x: slot * i + slot / 2, y: H + 13, 'text-anchor': 'middle', class: 'ch-day' });
        t.textContent = String(new Date(d.date).getDate());
        svg.appendChild(t);
      });
      host.appendChild(svg);
    }
    render(Math.max(260, Math.round((host.clientWidth || 560) - 32)));
    autoSize(host, 32, render);
  }

  /* ---------- قوس واحد: نسبة الفحوصات اللي فيها حاجة حساسة ---------- */
  function share(host, withFindings, total) {
    clear(host);
    host.appendChild(lab('آخر ٣٠ يوم', 'ch-title'));
    if (!total) {
      host.appendChild(lab('مفيش فحوصات في آخر ٣٠ يوم.', 'ch-empty'));
      return;
    }
    var pct = Math.round((withFindings / total) * 100);
    var S = 132, r = 52, c = 2 * Math.PI * r;
    var svg = svgEl('svg', { viewBox: '0 0 ' + S + ' ' + S, class: 'ch-donut', role: 'img' });
    svg.setAttribute('aria-label', pct + '% من فحوصات آخر ٣٠ يوم ظهر فيها حاجة حساسة');
    svg.appendChild(svgEl('circle', { cx: S / 2, cy: S / 2, r: r, class: 'donut-track', 'stroke-width': 8 }));
    svg.appendChild(svgEl('circle', {
      cx: S / 2, cy: S / 2, r: r, class: 'donut-arc', 'stroke-width': 8,
      'stroke-dasharray': (c * pct / 100).toFixed(2) + ' ' + c.toFixed(2),
      transform: 'rotate(-90 ' + (S / 2) + ' ' + (S / 2) + ')'
    }));
    var num = svgEl('text', { x: S / 2, y: S / 2 + 2, 'text-anchor': 'middle', class: 'donut-num' });
    num.textContent = pct;
    var pctSign = svgEl('text', { x: S / 2, y: S / 2 + 2, 'text-anchor': 'middle', class: 'donut-pct' });
    pctSign.textContent = '%';
    svg.appendChild(num);
    svg.appendChild(pctSign);
    host.appendChild(svg);
    host.appendChild(lab(withFindings + ' من ' + total + ' فحص فيها حاجة حساسة', 'ch-cap'));
  }

  /* ---------- الأدمن: المحصّل شهر بشهر ---------- */
  function monthly(host, data) {
    clear(host);
    var months = [];
    var now = new Date();
    for (var i = 5; i >= 0; i--) {
      var d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({ key: monthKey(d), label: MONTHS[d.getMonth()], amount: 0, cost: 0 });
    }
    var byKey = {};
    months.forEach(function (m) { byKey[m.key] = m; });
    (data.accounts || []).forEach(function (a) {
      (a.payments || []).forEach(function (p) {
        if (!p || !p.at) return;
        var d = new Date(p.at);
        if (isNaN(d.getTime())) return;
        var m = byKey[monthKey(d)];
        if (m) m.amount += Number(p.amount) || 0;
      });
    });
    var total = months.reduce(function (n, m) { return n + m.amount; }, 0);

    var head = document.createElement('div');
    head.className = 'ch-head';
    head.appendChild(lab('المحصّل شهر بشهر — آخر ٦ شهور', 'ch-title'));
    head.appendChild(lab(total ? total + ' ج إجمالي' : '', 'ch-note'));
    host.appendChild(head);

    if (!total) {
      host.appendChild(lab('مفيش دفعات مسجلة في آخر ٦ شهور — الرسم بيتفضى لحد أول دفعة.', 'ch-empty'));
    } else {
      var H = 108, padT = 18;
      var max = Math.max.apply(null, months.map(function (m) { return m.amount; })) || 1;
      function render(W) {
        host.__pgUsed = W;
        clear(host);
        host.appendChild(head);
        var plotH = H - padT, slot = W / months.length, bw = Math.max(8, Math.min(20, slot * 0.26));
        var svgH = H + 18;
        var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + svgH, width: W, height: svgH, class: 'ch-svg', role: 'img' });
        svg.setAttribute('aria-label', 'المبلغ المحصّل في كل شهر من آخر ٦ شهور');
        months.forEach(function (m, i) {
          var cx = slot * i + slot / 2;
          if (!m.amount) {
            svg.appendChild(svgEl('line', { x1: cx - 7, y1: padT + plotH + .5, x2: cx + 7, y2: padT + plotH + .5, class: 'ch-slot' }));
            var z = svgEl('text', { x: cx, y: padT + plotH - 6, 'text-anchor': 'middle', class: 'ch-zero' });
            z.textContent = '0';
            svg.appendChild(z);
            return;
          }
          var h = Math.max(2, (m.amount / max) * plotH);
          svg.appendChild(svgEl('rect', { x: cx - bw / 2, y: padT + plotH - h, width: bw, height: h, rx: 2, class: 'bar-soft' }));
          var v = svgEl('text', { x: cx, y: padT + plotH - h - 5, 'text-anchor': 'middle', class: 'ch-val' });
          v.textContent = m.amount;
          svg.appendChild(v);
        });
        svg.appendChild(svgEl('line', { x1: 0, y1: padT + .5, x2: W, y2: padT + .5, class: 'ch-grid' }));
        var topVal = svgEl('text', { x: 2, y: padT - 4, 'text-anchor': 'start', class: 'ch-top' });
        topVal.textContent = max;
        svg.appendChild(topVal);
        svg.appendChild(svgEl('line', { x1: 0, y1: padT + plotH + .5, x2: W, y2: padT + plotH + .5, class: 'ch-axis' }));
        months.forEach(function (m, i) {
          var t = svgEl('text', { x: slot * i + slot / 2, y: H + 13, 'text-anchor': 'middle', class: 'ch-day' + (m.amount ? '' : ' dim') });
          t.textContent = m.label;
          svg.appendChild(t);
        });
        host.appendChild(svg);
      }
      render(Math.max(260, Math.round((host.clientWidth || 560) - 2)));
      autoSize(host, 2, render);
    }

    var costTotal = (data.accounts || []).reduce(function (n, a) { return n + ((a.modelCost && a.modelCost.totalEGP) || 0); }, 0);
    var calls = (data.accounts || []).reduce(function (n, a) { return n + ((a.modelCost && a.modelCost.calls) || 0); }, 0);
    var basis = '';
    (data.accounts || []).some(function (a) { if (a.modelCost && a.modelCost.basis) { basis = a.modelCost.basis; return true; } return false; });
    host.appendChild(lab('تكلفة الموديل: ' + costTotal + ' ج · ' + calls + ' نداء' + (basis ? ' — ' + basis : '') + '. مفيش تاريخ لكل نداء في الـAPI، فالتكلفة مش مرسومة شهر بشهر.', 'ch-note'));
  }

  /* ---------- تحميل بيانات صفحة البداية ---------- */
  function loadStart() {
    var band = document.getElementById('chart-band');
    if (!band) return;
    var t = token();
    if (!t) return;
    var auth = { headers: { authorization: 'Bearer ' + t }, cache: 'no-store' };
    Promise.all([
      fetch('/api/scans', auth).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      fetch('/api/events?limit=500', auth).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
    ]).then(function (res) {
      var scans = (res[0] && res[0].scans) || [];
      var events = (res[1] && res[1].events) || [];

      var today = new Date();
      var days = [];
      for (var i = 13; i >= 0; i--) {
        var d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
        days.push({ date: d, key: dayKey(d), scans: 0, questions: 0 });
      }
      var byDay = {};
      days.forEach(function (d) { byDay[d.key] = d; });
      scans.forEach(function (s) {
        if (!s || !s.at) return;
        var d = new Date(s.at);
        if (isNaN(d.getTime())) return;
        var row = byDay[dayKey(d)];
        if (row) row.scans += 1;
      });
      events.forEach(function (e) {
        if (!e || !e.at || e.type !== 'question') return;
        var d = new Date(e.at);
        if (isNaN(d.getTime())) return;
        var row = byDay[dayKey(d)];
        if (row) row.questions += 1;
      });

      var cut = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29).getTime();
      var recent = scans.filter(function (s) { var d = new Date(s && s.at); return !isNaN(d.getTime()) && d.getTime() >= cut; });
      var withFindings = recent.filter(function (s) { return (Number(s.total) || 0) > 0; }).length;

      var actHost = document.getElementById('chart-activity');
      var shareHost = document.getElementById('chart-share');
      if (actHost) activity(actHost, days);
      if (shareHost) share(shareHost, withFindings, recent.length);
      band.hidden = false;
    }).catch(function () { /* الشريط بيفضل مخفي لو البيانات مش راجعة */ });
  }

  window.PGCharts = { activity: activity, share: share, monthly: monthly };

  if (document.getElementById('chart-band')) {
    var fired = false;
    var run = function () { if (fired) return; if (token()) { fired = true; loadStart(); } };
    var app = document.getElementById('view-app');
    if (app) {
      new MutationObserver(function () { if (!app.hidden) run(); })
        .observe(app, { attributes: true, attributeFilter: ['hidden'] });
      if (!app.hidden) run();
    }
    setTimeout(run, 1200);
  }
})();
