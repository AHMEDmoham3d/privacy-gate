/* بوابة الخصوصية — واجهة المنتج.
   الفحص كله في المتصفح. السيرفر بياخد الأعداد واسم الملف بس. */
(function () {
  'use strict';
  var E = window.PGEngine;
  var S = window.PG_SAMPLES || {};
  var TOKEN_KEY = 'pg.token';

  var state = { token: null, user: null, sector: 'general', files: [], result: null, reveal: false, sample: false, logging: false };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  function fmtDate(iso) {
    if (!iso) return 'تاريخ غير معروف';
    var d = new Date(iso);
    if (isNaN(d)) return iso;
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }
  function fmtWhen(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    var hh = d.getHours(), mm = String(d.getMinutes()).padStart(2, '0');
    var ap = hh >= 12 ? 'م' : 'ص';
    hh = hh % 12 || 12;
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' · ' + hh + ':' + mm + ' ' + ap;
  }

  /* ==================== API ==================== */
  var API = {
    async call(path, opts) {
      opts = opts || {};
      var headers = { 'content-type': 'application/json' };
      if (state.token) headers.authorization = 'Bearer ' + state.token;
      var res = await fetch(path, {
        method: opts.method || 'GET',
        headers: headers,
        body: opts.body ? JSON.stringify(opts.body) : undefined
      });
      var data = null;
      try { data = await res.json(); } catch (e) { data = null; }
      if (!res.ok) {
        var err = new Error((data && data.message) || 'حصلت مشكلة. جرّب تاني.');
        err.code = (data && data.error) || 'http';
        err.status = res.status;
        throw err;
      }
      return data;
    },
    signup(b) { return API.call('/api/signup', { method: 'POST', body: b }); },
    login(b) { return API.call('/api/login', { method: 'POST', body: b }); },
    me() { return API.call('/api/me'); },
    patchMe(b) { return API.call('/api/me', { method: 'PATCH', body: b }); },
    scans() { return API.call('/api/scans'); },
    addScan(b) { return API.call('/api/scans', { method: 'POST', body: b }); }
  };

  /* ==================== القطاعات ==================== */
  var SECTOR_ORDER = E.SECTOR_ORDER || ['clinic', 'lab', 'law', 'accounting', 'general'];
  var SECTOR_ICON = { clinic: '🩺', lab: '🧪', law: '⚖️', accounting: '🧾', general: '📄' };

  function renderSectorChips(box, current, onPick) {
    if (!box) return;
    box.innerHTML = SECTOR_ORDER.map(function (id) {
      return '<button type="button" class="chip' + (id === current ? ' on' : '') + '" data-sector="' + id + '">' +
        (SECTOR_ICON[id] || '') + ' ' + esc(E.SECTORS[id].name) + '</button>';
    }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('.chip'), function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-sector');
        Array.prototype.forEach.call(box.querySelectorAll('.chip'), function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        onPick(id);
      });
    });
  }

  /* ==================== الدخول ==================== */
  var signupType = 'individual', signupSector = 'general';

  function showAuth() {
    $('view-auth').hidden = false;
    $('view-app').hidden = true;
    $('boot').hidden = true;
  }
  function showApp() {
    $('view-auth').hidden = true;
    $('view-app').hidden = false;
    $('boot').hidden = true;
    state.sector = state.user.sector || 'general';
    $('who').textContent = (state.user.accountType === 'office' && state.user.officeName ? state.user.officeName : state.user.email) + ' · ' + E.SECTORS[state.sector].short;
    renderScanHeader();
    renderAccount();
    loadLog();
  }

  function initAuth() {
    var seg = document.querySelectorAll('[data-auth]');
    Array.prototype.forEach.call(seg, function (b) {
      b.addEventListener('click', function () {
        Array.prototype.forEach.call(seg, function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        var isLogin = b.getAttribute('data-auth') === 'login';
        $('form-login').hidden = !isLogin;
        $('form-signup').hidden = isLogin;
        $('auth-err').textContent = '';
      });
    });

    renderSectorChips($('sector-chips-signup'), signupSector, function (id) { signupSector = id; });

    Array.prototype.forEach.call($('type-chips').querySelectorAll('.chip'), function (b) {
      b.addEventListener('click', function () {
        Array.prototype.forEach.call($('type-chips').querySelectorAll('.chip'), function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        signupType = b.getAttribute('data-type');
        $('office-wrap').hidden = signupType !== 'office';
      });
    });

    $('form-login').addEventListener('submit', async function (e) {
      e.preventDefault();
      var f = e.target;
      $('auth-err').textContent = '';
      var btn = f.querySelector('button[type=submit]');
      btn.disabled = true; btn.textContent = 'بيدخل…';
      try {
        var r = await API.login({ email: f.email.value, password: f.password.value });
        state.token = r.token; localStorage.setItem(TOKEN_KEY, r.token); state.user = r.user;
        showApp();
      } catch (err) {
        $('auth-err').textContent = err.message;
      } finally { btn.disabled = false; btn.textContent = 'دخول'; }
    });

    $('form-signup').addEventListener('submit', async function (e) {
      e.preventDefault();
      var f = e.target;
      $('auth-err').textContent = '';
      var btn = f.querySelector('button[type=submit]');
      btn.disabled = true; btn.textContent = 'بنعمل الحساب…';
      try {
        var r = await API.signup({
          email: f.email.value, password: f.password.value,
          accountType: signupType, officeName: signupType === 'office' ? f.officeName.value : '',
          sector: signupSector
        });
        state.token = r.token; localStorage.setItem(TOKEN_KEY, r.token); state.user = r.user;
        showApp();
      } catch (err) {
        $('auth-err').textContent = err.message;
      } finally { btn.disabled = false; btn.textContent = 'أنشئ الحساب'; }
    });
  }

  /* ==================== التابات ==================== */
  function initTabs() {
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
      b.addEventListener('click', function () {
        Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        var t = b.getAttribute('data-tab');
        ['scan', 'log', 'account'].forEach(function (k) { $('tab-' + k).hidden = k !== t; });
        if (t === 'log') loadLog();
        if (t === 'account') renderAccount();
      });
    });
    $('logout').addEventListener('click', function () {
      localStorage.removeItem(TOKEN_KEY);
      state.token = null; state.user = null;
      location.reload();
    });
  }

  /* ==================== الفحص ==================== */
  function renderScanHeader() {
    var tpl = E.SECTORS[state.sector];
    $('sector-line').innerHTML = 'القالب الحالي: <b>' + esc(tpl.name) + '</b> — ' + esc(tpl.why);
  }

  function syncRun() {
    var paste = $('paste-box').value.trim();
    $('run').disabled = !(state.files.length || paste.length > 20);
  }

  function addFile(name, text) {
    state.files.push({ name: name, text: text });
    state.sample = false;
    renderFiles(); syncRun();
  }
  function renderFiles() {
    var box = $('file-list');
    if (!state.files.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = state.files.map(function (f, i) {
      var kb = Math.max(1, Math.round(f.text.length / 1024));
      return '<span class="fitem"><bdi>' + esc(f.name) + '</bdi> · ' + kb + ' ك.ب' +
        '<button data-i="' + i + '" aria-label="شيل">×</button></span>';
    }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('button'), function (b) {
      b.addEventListener('click', function () {
        state.files.splice(+b.getAttribute('data-i'), 1);
        renderFiles(); syncRun();
      });
    });
  }

  function decodeText(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (e) {
      try { return new TextDecoder('windows-1256').decode(buf); }
      catch (e2) { return new TextDecoder('utf-8').decode(buf); }
    }
  }

  async function handleFile(file) {
    var name = file.name || 'ملف';
    if (/\.(xls|pdf|docx|zip|rar|doc)$/i.test(name)) {
      alert('"' + name + '" مش نص مقروء. لو PDF أو Word: افتحه وانسخ النص. لو Excel قديم (.xls): احفظه .xlsx أو CSV.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      alert('"' + name + '" كبير (' + Math.round(file.size / 1048576) + ' م.ب). قسّمه لأجزاء أصغر.');
      return;
    }
    try {
      var buf = await file.arrayBuffer();
      var text = name, label = name;
      if (/\.xlsx$/i.test(name)) {
        var res = await window.PGXlsx.toCsv(buf);
        text = res.csv;
        label = name + ' (شيت ' + res.rows + ' صف)';
      } else {
        text = decodeText(buf);
      }
      addFile(label, text);
    } catch (e) {
      alert('مقدرتش أقرا "' + name + '": ' + (e && e.message ? e.message : e));
    }
  }

  function initScan() {
    $('drop').addEventListener('click', function () { $('file-input').click(); });
    $('drop').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('file-input').click(); }
    });
    $('file-input').addEventListener('change', function (e) {
      Array.prototype.forEach.call(e.target.files, handleFile);
      e.target.value = '';
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      $('drop').addEventListener(ev, function (e) { e.preventDefault(); $('drop').classList.add('hot'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      $('drop').addEventListener(ev, function (e) { e.preventDefault(); $('drop').classList.remove('hot'); });
    });
    $('drop').addEventListener('drop', function (e) {
      if (e.dataTransfer && e.dataTransfer.files) Array.prototype.forEach.call(e.dataTransfer.files, handleFile);
    });
    $('paste-box').addEventListener('input', syncRun);
    $('run').addEventListener('click', run);

    $('change-sector').addEventListener('click', function () {
      Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (x) {
        x.classList.toggle('on', x.getAttribute('data-tab') === 'account');
      });
      ['scan', 'log', 'account'].forEach(function (k) { $('tab-' + k).hidden = k !== 'account'; });
      renderAccount();
    });

    Array.prototype.forEach.call(document.querySelectorAll('[data-sample]'), function (b) {
      b.addEventListener('click', function () {
        var key = b.getAttribute('data-sample');
        if (key === '__sector__') key = state.sector;
        var s = S[key] || S[state.sector] || S.general;
        if (!s) return;
        state.files = [{ name: s.name, text: s.text }];
        state.sample = true;
        renderFiles(); syncRun(); run();
      });
    });
  }

  function run() {
    var files = state.files.slice();
    var paste = $('paste-box').value.trim();
    if (paste.length > 20) files.push({ name: 'نص ملصوق', text: paste });
    if (!files.length) return;
    state.files = files;
    state.result = E.analyze({ files: files, sector: state.sector });
    renderFiles();
    renderReport();
    $('scan-panel').hidden = true;
    $('report').hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    sendLog();
  }

  async function hashNames(names) {
    try {
      var enc = new TextEncoder().encode(names.join('|'));
      var buf = await crypto.subtle.digest('SHA-256', enc);
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    } catch (e) { return ''; }
  }

  async function sendLog() {
    var r = state.result;
    if (!r) return;
    var byType = {};
    Object.keys(r.byType).forEach(function (t) { if (r.byType[t].total) byType[t] = r.byType[t].total; });
    var chars = state.files.reduce(function (n, f) { return n + f.text.length; }, 0);
    var names = state.files.map(function (f) { return f.name; });
    var first = names[0] || '';
    var extMatch = first.match(/(\.[A-Za-z0-9]{1,8})\s*$/);
    var labelEl = $('scan-label');
    state.logging = true;
    try {
      var res = await API.addScan({
        sector: r.sector,
        label: labelEl ? labelEl.value.trim().slice(0, 60) : '',
        sourceHash: await hashNames(names),
        sourceExt: names.length === 1 && first === 'نص ملصوق' ? '' : (extMatch ? extMatch[1].toLowerCase() : ''),
        sourceKind: names.length === 1 && first === 'نص ملصوق' ? 'paste' : 'file',
        chars: chars, total: r.total, masked: r.total, byType: byType
      });
      state.lastTotals = res.totals;
      var note = $('log-note');
      if (note) note.textContent = 'اتسجل في السجل: ' + fmtWhen(new Date().toISOString()) + ' — الأعداد والاسم اللي انت كتبته. اسم الملف نفسه مش بيتخزن (بنحفظ بصمة مشفّرة والامتداد بس).';
    } catch (e) {
      var n2 = $('log-note');
      if (n2) n2.textContent = 'الفحص تمام، بس التسجيل في السجل فشل (' + e.message + '). جرّب تحدّث من تاب السجل.';
    } finally { state.logging = false; }
  }

  /* ==================== التقرير ==================== */
  var LEVEL_TXT = { none: 'مفيش حاجة ظاهرة', low: 'منخفض', medium: 'متوسط', high: 'عالي', critical: 'خطر عالي جدًا' };

  var FIXES = {
    national_id: 'الرقم القومي مش بيتنقل في شات ولا إيميل. بدّله بكود داخلي، والأصل يفضل في النظام المحمي.',
    mobile: 'الموبايل بدّله برقم مؤقت أو كود، إلا لو الغرض فعلًا الاتصال.',
    landline: 'الرقم الأرضي بيتعرّف على المكان. لو مش لازم، شيله.',
    iban: 'رقم الحساب يتبعت من النظام البنكي، مش من شات. أي حساب جديد يتأكد من رقمين مختلفين.',
    card: 'بيانات البطاقة ممنوعة في أي نص. لو اتكتبت، اعتبرها محروقة واطلب بطاقة جديدة.',
    email: 'الإيميل لوحده أقل خطر، بس مع الاسم أو الرقم بيكمل الصورة.',
    address: 'العنوان مش محتاج يبقى في الشات. لو محتاجه للتنفيذ، حطه في النظام بس.',
    commercial_register: 'السجل التجاري بيخص الشركة، بس مع بيانات العميل بيفتح ملفه كله.',
    tax_card: 'البطاقة الضريبية تتحفظ في ملف العميل مش في محادثة.',
    person_name: 'الاسم لوحده مش كارثة — بس مع رقم أو تشخيص أو قضية بيبقى هو المفتاح.',
    company_name: 'اسم الشركة مع أرقامها الضريبية = ملف الشركة كامل. شيل الاسم من الرسالة.',
    case_number: 'رقم القضية بيفتح الملف كله. يتنقل داخل نظام المكتب بس، مش على واتساب.',
    power_of_attorney: 'التوكيل مستند قانوني — رقمه مع اسم العميل بيكفي لتزوير صورة منه.',
    insurance: 'بيانات التأمين مربوطة بالهوية والعلاج. تتحفظ في ملف المريض بس.',
    diagnosis: 'التشخيص أخطر من الرقم: الرقم ممكن يتغير، التشخيص بيفضل مع صاحبه طول عمره.',
    test_result: 'نتيجة التحليل مع اسم المريض = معلومة طبية كاملة. متخرجش من المعمل.',
    doctor: 'اسم الطبيب المحوّل بيكمل صورة الحالة. مش لازم يبقى في الرسالة.',
    sensitive: 'المحتوى الحساس (حالة، مبلغ، قضية) هو الخطر الحقيقي — مش الرقم اللي جنبه.'
  };

  function textOf(sourceName) {
    var f = state.files.filter(function (x) { return x.name === sourceName; })[0];
    return f ? f.text : '';
  }
  function snippetFor(h) {
    var t = textOf(h.source);
    if (!t) return '';
    var a = Math.max(0, h.start - 80), b = Math.min(t.length, h.end + 80);
    var list = state.result.hits.filter(function (x) {
      return x.source === h.source && x.start >= a && x.end <= b;
    }).sort(function (p, q) { return p.start - q.start; });
    if (!list.length) list = [h];
    var html = '', cur = a;
    list.forEach(function (x) {
      if (x.start < cur) return;
      html += esc(t.slice(cur, x.start).replace(/\s+/g, ' '));
      var shown = state.reveal ? x.value : x.masked;
      var inner = '<bdi>' + esc(shown) + '</bdi>';
      html += (x === h) ? '<mark>' + inner + '</mark>' : '<span class="dim-val">' + inner + '</span>';
      cur = x.end;
    });
    html += esc(t.slice(cur, b).replace(/\s+/g, ' '));
    return (a > 0 ? '…' : '') + html + (b < t.length ? '…' : '');
  }

  function typeLabel(r, t) {
    return (r.finding && r.finding[t]) || (E.TYPES[t] ? E.TYPES[t].label : t);
  }

  function renderReport() {
    var r = state.result, tpl = E.SECTORS[r.sector];
    var order = Object.keys(E.TYPES).filter(function (t) { return r.byType[t] && r.byType[t].total > 0; });
    order.sort(function (a, b) { return r.byType[b].total - r.byType[a].total; });

    var period = r.period.from ? (fmtDate(r.period.from) + ' — ' + fmtDate(r.period.to)) : 'الفترة مش واضحة من الملف';
    var ids = (r.identifiers || []).map(function (t) {
      var n = r.byType[t] ? r.byType[t].total : 0;
      return '<div class="id-card' + (n ? ' hit' : '') + '"><div class="n">' + n + '</div><div class="t">' + esc(typeLabel(r, t)) + '</div></div>';
    }).join('');

    var max = Math.max.apply(null, order.map(function (t) { return r.byType[t].total; }).concat([1]));
    var typeRows = order.map(function (t) {
      var b = r.byType[t], meta = E.TYPES[t] || { risk: 'medium' };
      var notes = [];
      if (b.full) notes.push(b.full + ' متحقق');
      if (b.partial) notes.push(b.partial + ' تحقق جزئي');
      if (b.context) notes.push(b.context + ' من السياق');
      return '<div class="trow">' +
        '<div class="tname"><i style="background:' + (meta.risk === 'critical' ? '#B4472B' : (meta.risk === 'high' ? '#443F37' : '#B9B1A4')) + '"></i>' + esc(typeLabel(r, t)) + '</div>' +
        '<div class="tbar"><span class="' + (meta.risk === 'critical' ? 'crit' : '') + '" style="width:' + Math.round(b.total / max * 100) + '%"></span></div>' +
        '<div class="tcount">' + b.total + '</div>' +
        (notes.length ? '<div class="tnote">' + esc(notes.join(' · ')) + '</div>' : '') +
        '</div>';
    }).join('') || '<p class="fine">مفيش عناصر ظاهرة في الملف ده.</p>';

    var people = Object.keys(r.byPerson).sort(function (a, b) { return r.byPerson[b].total - r.byPerson[a].total; });
    var pmax = Math.max.apply(null, people.map(function (p) { return r.byPerson[p].total; }).concat([1]));
    var peopleHtml = people.map(function (p) {
      var name = p === '__unknown__' ? 'المرسل غير معروف' : p;
      var n = r.byPerson[p].total;
      return '<div class="prow"><span>' + esc(name) + '</span><span class="n">' + n + '</span>' +
        '<span class="pb"><span style="width:' + Math.round(n / pmax * 100) + '%"></span></span></div>';
    }).join('') || '<p class="fine">الملف مش بيقول مين المرسل.</p>';

    var srcs = Object.keys(r.bySource);
    var srcHtml = '';
    if (srcs.length > 1) {
      var smax = Math.max.apply(null, srcs.map(function (s) { return r.bySource[s]; }));
      srcHtml = '<h2 class="sec-h">بالمصدر</h2><div class="people">' + srcs.sort(function (x, y) { return r.bySource[y] - r.bySource[x]; }).map(function (s) {
        var n = r.bySource[s];
        return '<div class="prow"><span><bdi>' + esc(s) + '</bdi></span><span class="n">' + n + '</span>' +
          '<span class="pb"><span style="width:' + Math.round(n / smax * 100) + '%"></span></span></div>';
      }).join('') + '</div>';
    }

    var days = r.days.slice();
    if (r.unknownDate) days.push('__unknown__');
    var dmax = Math.max.apply(null, days.map(function (d) { return r.byDay[d]; }).concat([1]));
    var daysHtml = '<div class="days-chart">' + days.map(function (d) {
      var n = r.byDay[d] || 0;
      var lbl = d === '__unknown__' ? '؟' : (d.slice(8, 10) + '/' + d.slice(5, 7));
      return '<div class="dcol" title="' + (d === '__unknown__' ? 'تاريخ غير معروف' : fmtDate(d)) + ': ' + n + '">' +
        '<b>' + n + '</b><div class="bar" style="height:' + Math.max(4, Math.round(n / dmax * 62)) + 'px"></div>' +
        '<small>' + lbl + '</small></div>';
    }).join('') + '</div>' +
      (r.unknownDate ? '<p class="fine">' + r.unknownDate + ' عنصر من غير تاريخ واضح — مش بنخمّن التاريخ.</p>' : '');

    var fixHtml = order.slice(0, 8).map(function (t) {
      return '<div class="fix"><b>' + esc(typeLabel(r, t)) + ' — ' + r.byType[t].total + '</b>' + esc(FIXES[t] || '') + '</div>';
    }).join('') +
      '<div class="fix"><b>القاعدة اللي بتقفل الباب</b>بيانات التعريف مبتخرجش في محادثة. لو لازم تتبعت، تتبعت من النظام المعتمد وبموافقة صاحبها، والقناة تتسجل.</div>';

    var shown = r.hits.slice(0, 80);
    var hitsHtml = shown.map(function (h) {
      var meta = E.TYPES[h.type] || { risk: 'medium' };
      var cls = meta.risk === 'critical' ? 'crit' : (meta.risk === 'high' ? 'warn' : '');
      var who = [h.person || 'المرسل غير معروف', h.date ? fmtDate(h.date) : 'تاريخ غير معروف'];
      if (r.files.length > 1) who.push(h.source);
      return '<div class="hit"><div class="hit-top">' +
        '<span class="tag ' + cls + '">' + esc(typeLabel(r, h.type)) + '</span>' +
        '<span class="val"><bdi>' + esc(state.reveal ? h.value : h.masked) + '</bdi></span>' +
        '<span class="who">' + esc(who.join(' · ')) + '</span></div>' +
        '<div class="snip">' + snippetFor(h) + '</div>' +
        (h.note ? '<div class="hit-note">' + esc(h.note) + '</div>' : '') + '</div>';
    }).join('') || '<p class="fine">مفيش أدلة تعرضها.</p>';

    var rejected = r.rejected.length ? '<li>' + r.rejected.length + ' مجموعة ١٤ رقم اتشافت وفشلت في التحقق (تاريخ أو محافظة أو خانة القرن غلط) — مش بنعدها رقم قومي.</li>' : '';

    $('report').innerHTML =
      '<div class="panel">' +
        '<div class="rep-head">' +
          '<button class="btn ghost sm" id="back">← فحص جديد</button>' +
          '<div class="rep-meta">' + (state.sample ? '<b>عيّنة مولّدة</b> · ' : '') + esc(tpl.name) + ' · ' + esc(period) + ' · ' + r.files.map(function (f) { return '<bdi>' + esc(f) + '</bdi>'; }).join(' + ') + '</div>' +
        '</div>' +
        '<div class="score"><div class="score-num">' + r.total + '</div><div>' +
          '<div class="score-label">عنصر حساس ظهر</div>' +
          '<div class="score-sub">' + r.records + ' سطر/رسالة اتقروا · ' + r.identifiable + ' بيعرّفوا على شخص · ' + (r.total - r.identifiable) + ' محتوى حساس</div>' +
          '<div class="level ' + (r.level === 'low' ? 'low' : (r.level === 'medium' ? 'medium' : '')) + '">' + (LEVEL_TXT[r.level] || r.level) + '</div>' +
        '</div></div>' +
        '<div class="risk"><b>' + esc(tpl.risk) + '</b>' + esc(tpl.why) + '</div>' +
        '<h2 class="sec-h">المعرّفات المهمة في قالب ' + esc(tpl.short) + '</h2>' +
        '<div class="ids">' + ids + '</div>' +
        '<h2 class="sec-h">إيه اللي ظهر بالظبط</h2>' +
        '<div>' + typeRows + '</div>' +
        '<h2 class="sec-h">مين اللي بعت</h2>' + peopleHtml +
        srcHtml +
        '<h2 class="sec-h">يوم بيوم</h2>' + daysHtml +
        '<h2 class="sec-h">اللي المفروض يحصل بدل كده</h2>' + fixHtml +
        '<h2 class="sec-h">الأدلة — كل حاجة بمقطعها</h2>' +
        '<div class="hits-head"><span>بنعرض ' + shown.length + ' من ' + r.hits.length + ' — مرتبة بالأخطر</span>' +
          '<label class="toggle"><input type="checkbox" id="reveal"' + (state.reveal ? ' checked' : '') + '> إظهار الأرقام كاملة</label></div>' +
        '<div class="hits">' + hitsHtml + '</div>' +
        '<div class="actions">' +
          '<button class="btn primary" id="dl-redacted">نزّل النسخة المعمّاة</button>' +
          '<button class="btn ghost" id="print">طباعة / PDF</button>' +
          '<button class="btn ghost" id="newscan">فحص جديد</button>' +
        '</div>' +
        '<p class="fine" id="log-note">' + (state.logging ? 'بنسجل العملية في حسابك…' : '') + '</p>' +
        '<div class="method"><b>إزاي بنحسب — وحدودنا</b>' +
          '<div class="method-body"><ul>' +
            '<li><b>الرقم القومي:</b> ١٤ رقم + خانة القرن + تاريخ حقيقي + كود محافظة + خانة تحقق حسابية. اللي بنيته صح وخانته غلط بيتعلّم «تحقق جزئي» ويفضل في العد.</li>' +
            '<li><b>IBAN:</b> EG + ٢٧ خانة بمعيار mod 97. <b>البطاقة:</b> Luhn. <b>الموبايل:</b> 010/011/012/015 + ٨ أرقام.</li>' +
            '<li><b>الاسم والقضية والتوكيل والتأمين والتشخيص والنتيجة:</b> من التسمية اللي قبلهم («اسم المريض:»، «رقم القضية:») أو من عمود الملف، أو من لقب قبل الاسم. مفيش تخمين اسم من فراغ.</li>' +
            '<li><b>السجل التجاري والبطاقة الضريبية:</b> مالهمش خانة تحقق، فبيتعرفوا من الكلام حواليهم بس.</li>' +
            rejected +
          '</ul>' +
          '<div class="honest"><b>اللي التقرير ده مبيعملوش:</b> مش بيقول إن البيانات «اتسرّبت» — بيقول إنها <b>مكتوبة في مكان مش مأمّن</b>. مش بيعرف مين شافها. مش بديل عن محامي. ولو المرسل مش واضح، بنكتب «غير معروف» — اتهام حد بالغلط أخطر من إننا نسيب حاجة.</div>' +
          '<div class="honest"><b>القياس:</b> ٣١ اختبار وحدة على التحقق الحسابي والقراءة والتعتيم (يتشغّل بـ <code dir="ltr">node engine.test.mjs</code>). الدقة على تصدير واقعي من عيادة أو معمل لسه متقاسة — الرقم ده مش دليل على دقة على بيانات حقيقية.</div>' +
          '</div></div>' +
      '</div>';

    $('back').addEventListener('click', backToScan);
    $('newscan').addEventListener('click', backToScan);
    $('reveal').addEventListener('change', function (e) { state.reveal = e.target.checked; renderReport(); });
    $('print').addEventListener('click', function () { window.print(); });
    $('dl-redacted').addEventListener('click', downloadRedacted);
  }

  function backToScan() {
    $('report').hidden = true;
    $('scan-panel').hidden = false;
    state.files = []; state.sample = false;
    $('paste-box').value = '';
    renderFiles(); syncRun();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function downloadRedacted() {
    var r = state.result;
    var bySource = {};
    r.hits.forEach(function (h) { (bySource[h.source] = bySource[h.source] || []).push(h); });
    var out = state.files.map(function (f) {
      var t = f.text;
      var list = (bySource[f.name] || []).slice().sort(function (a, b) { return b.start - a.start; });
      list.forEach(function (h) {
        var label = '[' + (E.TYPES[h.type] ? E.TYPES[h.type].label : h.type) + ' محذوف]';
        t = t.slice(0, h.start) + label + t.slice(h.end);
      });
      return { name: f.name.replace(/\.[^.]+$/, '') + '-معمّى.txt', text: t };
    });
    var blob = new Blob([out.map(function (o) { return o.text; }).join('\n\n---\n\n')], { type: 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = out.length === 1 ? out[0].name : 'نسخة-معمّاة.txt';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }

  /* ==================== السجل ==================== */
  async function loadLog() {
    $('log-list').innerHTML = '<p class="fine">بنجيب السجل…</p>';
    try {
      var d = await API.scans();
      renderLog(d);
    } catch (e) {
      $('log-list').innerHTML = '<p class="empty">مقدرتش أجيب السجل (' + esc(e.message) + ')</p>';
      $('counters').innerHTML = '';
    }
  }
  function renderLog(d) {
    var t = d.totals;
    $('counters').innerHTML = [
      ['عمليات الفحص', t.scans],
      ['إجمالي العناصر', t.findings],
      ['اتعمّت في النسخة', t.masked],
      ['آخر فحص', t.lastAt ? fmtWhen(t.lastAt) : '—']
    ].map(function (c, i) {
      return '<div class="counter"><div class="n"' + (i === 3 ? ' style="font-size:15px;font-weight:700"' : '') + '>' + esc(c[1]) + '</div><div class="t">' + esc(c[0]) + '</div></div>';
    }).join('');

    if (!d.scans.length) {
      $('log-list').innerHTML = '<p class="empty">السجل فاضي — أول فحص ليك هيظهر هنا.</p>';
      return;
    }
    $('log-list').innerHTML = d.scans.map(function (s) {
      var tpl = E.SECTORS[s.sector] || E.SECTORS.general;
      var name = (s.label && s.label.trim()) ? s.label : 'فحص بدون اسم';
      var ext = s.sourceExt ? (' · ' + s.sourceExt) : (s.sourceKind === 'paste' ? ' · نص ملصوق' : '');
      return '<div class="log-row">' +
        '<span class="src"><bdi>' + esc(name) + '</bdi></span>' +
        '<span class="num">' + s.total + ' عنصر</span>' +
        '<span class="meta">' + esc(tpl.short) + ext + ' · ' + esc(fmtWhen(s.at)) + '</span>' +
        '</div>';
    }).join('');
  }

  /* ==================== الحساب ==================== */
  function renderAccount() {
    var u = state.user;
    if (!u) return;
    $('account-rows').innerHTML = [
      ['الإيميل', u.email],
      ['نوع الحساب', u.accountType === 'office' ? 'مكتب / شركة' : 'فرد'],
      ['اسم المكتب', u.officeName || '—'],
      ['القطاع الحالي', E.SECTORS[u.sector] ? E.SECTORS[u.sector].name : u.sector],
      ['الحساب اتعمل', fmtDate(u.createdAt)]
    ].map(function (r) {
      return '<div class="row"><span>' + esc(r[0]) + '</span><span>' + esc(r[1]) + '</span></div>';
    }).join('');

    renderSectorChips($('sector-chips-account'), u.sector, function () {});
    $('office-edit-wrap').hidden = u.accountType !== 'office';
    $('office-edit').value = u.officeName || '';
  }

  function initAccount() {
    $('save-account').addEventListener('click', async function () {
      var picked = $('sector-chips-account').querySelector('.chip.on');
      var body = {};
      if (picked) body.sector = picked.getAttribute('data-sector');
      if (state.user.accountType === 'office') body.officeName = $('office-edit').value;
      var btn = $('save-account');
      btn.disabled = true; btn.textContent = 'بيحفظ…';
      try {
        var r = await API.patchMe(body);
        state.user = r.user;
        state.sector = r.user.sector;
        renderScanHeader(); renderAccount();
        $('who').textContent = (r.user.accountType === 'office' && r.user.officeName ? r.user.officeName : r.user.email) + ' · ' + E.SECTORS[r.user.sector].short;
        $('account-msg').textContent = 'اتحفظ. القالب بقى ' + E.SECTORS[r.user.sector].name + '.';
      } catch (e) {
        $('account-msg').textContent = e.message;
      } finally { btn.disabled = false; btn.textContent = 'حفظ'; }
    });
    $('refresh-log').addEventListener('click', loadLog);
    var clr = $('clear-log');
    if (clr) clr.addEventListener('click', async function () {
      if (!confirm('هيتشال كل سجل الفحوصات على الحساب ده. الأعداد والأسماء اللي كتبتها — مش هترجع.')) return;
      clr.disabled = true;
      try {
        await API.call('/api/scans', { method: 'DELETE' });
        await loadLog();
      } catch (e) { alert(e.message); }
      finally { clr.disabled = false; }
    });
  }

  /* ==================== بدء ==================== */
  function readHashPayload() {
    var h = location.hash || '';
    if (h.indexOf('#pg=') !== 0) return '';
    try {
      var b = h.slice(4);
      return decodeURIComponent(escape(atob(b)));
    } catch (e) { return ''; }
  }

  async function boot() {
    initAuth(); initTabs(); initScan(); initAccount();
    var prefill = readHashPayload();
    if (prefill) {
      var box = $('paste-box');
      box.value = prefill.slice(0, 200000);
      history.replaceState(null, '', location.pathname);
      setTimeout(syncRun, 50);
    }
    state.token = localStorage.getItem(TOKEN_KEY);
    if (!state.token) return showAuth();
    try {
      var r = await API.me();
      state.user = r.user;
      showApp();
    } catch (e) {
      localStorage.removeItem(TOKEN_KEY);
      state.token = null;
      showAuth();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
