/* بوابة الخصوصية — واجهة المنتج.
   الفحص كله في المتصفح. السيرفر بياخد الأعداد واسم الملف بس. */
(function () {
  'use strict';
  var E = window.PGEngine;
  var S = window.PG_SAMPLES || {};
  var TOKEN_KEY = 'pg.token';

  var state = { token: null, user: null, sector: 'general', files: [], result: null, reveal: false, sample: false, logging: false,
    docs: [], team: [], roles: null, owner: null, actorId: localStorage.getItem('pg.actor') || 'owner', profile: null, lastAnswer: null, plan: null };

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
    return '\u2068' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + '\u2069';
  }
  function fmtWhen(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    var hh = d.getHours(), mm = String(d.getMinutes()).padStart(2, '0');
    var ap = hh >= 12 ? 'م' : 'ص';
    hh = hh % 12 || 12;
    return '\u2068' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' · ' + hh + ':' + mm + ' ' + ap + '\u2069';
  }


  /* جمع عربي سليم: 0 «فحص»، 1 «فحص واحد»، 2 «فحصان»، 3-10 «فحوصات»، 11+ «فحصًا» */
  var PLURAL = {
    scans: ['فحص', 'فحص واحد', 'فحصان', 'فحوصات', 'فحصًا'],
    docs: ['مستند', 'مستند واحد', 'مستندان', 'مستندات', 'مستندًا'],
    questions: ['سؤال', 'سؤال واحد', 'سؤالان', 'أسئلة', 'سؤالًا'],
    corrections: ['تصحيح', 'تصحيح واحد', 'تصحيحان', 'تصحيحات', 'تصحيحًا']
  };
  function countLabel(key, n) {
    var f = PLURAL[key] || [key, key, key, key, key];
    n = Number(n) || 0;
    if (n === 0) return f[0];
    if (n === 1) return f[1];
    if (n === 2) return f[2];
    if (n <= 10) return f[3];
    return f[4];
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
    addScan(b) { return API.call('/api/scans', { method: 'POST', body: b }); },
    docs() { return API.call('/api/docs'); },
    addDoc(b) { return API.call('/api/docs', { method: 'POST', body: b }); },
    delDoc(id) { return API.call('/api/docs?id=' + encodeURIComponent(id), { method: 'DELETE' }); },
    ask(b) { return API.call('/api/ask', { method: 'POST', body: b }); },
    correct(b) { return API.call('/api/events', { method: 'POST', body: b }); },
    team() { return API.call('/api/team'); },
    addMember(b) { return API.call('/api/team', { method: 'POST', body: b }); },
    delMember(id) { return API.call('/api/team?id=' + encodeURIComponent(id), { method: 'DELETE' }); },
    rotateMember(memberId) { return API.call('/api/team', { method: 'POST', body: { action: 'rotate', memberId: memberId } }); },
    profile(actorId) { return API.call('/api/profile' + (actorId ? '?actorId=' + encodeURIComponent(actorId) : '')); },
    brain(actorId) { return fetch('/api/export?format=brain' + (actorId ? '&actorId=' + encodeURIComponent(actorId) : ''), { headers: { authorization: 'Bearer ' + state.token } }); }
  };

  /* ==================== القطاعات ==================== */
  var SECTOR_ORDER = E.SECTOR_ORDER || ['clinic', 'lab', 'law', 'accounting', 'general'];

  function renderSectorChips(box, current, onPick) {
    if (!box) return;
    box.innerHTML = SECTOR_ORDER.map(function (id) {
      return '<button type="button" class="chip' + (id === current ? ' on' : '') + '" data-sector="' + id + '">' +
        esc(E.SECTORS[id].name) + '</button>';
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
  var signupType = 'office', signupSector = 'general';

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
    var idName = state.user.accountType === 'office'
      ? ((state.user.officeName || '').trim() || (state.user.name || '').trim() || 'حسابك')
      : ((state.user.name || '').trim() || 'حسابك');
    $('who').textContent = idName + ' · ' + E.SECTORS[state.sector].short;
    var isInd = state.user.accountType === 'individual';
    Array.prototype.forEach.call(document.querySelectorAll('.tab[data-for]'), function (b) {
      b.hidden = b.getAttribute('data-for') !== (isInd ? 'individual' : 'office');
    });
    /* الترقيم بيتحسب من التبويبات الظاهرة — مفيش رقم مكرر ولا فجوة */
    var visTabs = Array.prototype.filter.call(document.querySelectorAll('.tab'), function (b) { return !b.hidden; });
    visTabs.forEach(function (b, i) { b.setAttribute('data-i', ('0' + (i + 1)).slice(-2)); });
    if ($('start-agent')) $('start-agent').hidden = false;
    renderPlanMini();
    renderModelState();
    renderScanHeader();
    renderAccount();
    loadLog();
    loadTeam();
    loadDocs();
    showTab('start');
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

    function applySignupType() {
      var isOffice = signupType === 'office';
      $('office-wrap').hidden = !isOffice;
      $('office-emp-wrap').hidden = !isOffice;
      $('name-wrap').hidden = isOffice;
      $('office-wrap').querySelector('input').required = isOffice;
      $('name-wrap').querySelector('input').required = !isOffice;
      $('sector-wrap').hidden = false;
    }
    Array.prototype.forEach.call($('type-chips').querySelectorAll('.path'), function (b) {
      b.addEventListener('click', function () {
        Array.prototype.forEach.call($('type-chips').querySelectorAll('.path'), function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        signupType = b.getAttribute('data-type');
        applySignupType();
      });
    });
    applySignupType();

    $('form-login').addEventListener('submit', async function (e) {
      e.preventDefault();
      var f = e.target;
      $('auth-err').textContent = '';
      var btn = f.querySelector('button[type=submit]');
      btn.disabled = true; btn.textContent = 'بيدخل…';
      try {
        var r = await API.login({ email: f.email.value, password: f.password.value });
        state.token = r.token; localStorage.setItem(TOKEN_KEY, r.token); state.user = r.user; state.plan = r.plan || null;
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
          accountType: signupType,
          officeName: signupType === 'office' ? f.officeName.value : '',
          employees: signupType === 'office' ? f.employees.value : 1,
          name: signupType === 'individual' ? f.personName.value : '',
          sector: signupSector
        });
        state.token = r.token; localStorage.setItem(TOKEN_KEY, r.token); state.user = r.user; state.plan = r.plan || null;
        showApp();
      } catch (err) {
        $('auth-err').textContent = err.message;
      } finally { btn.disabled = false; btn.textContent = 'أنشئ الحساب'; }
    });
  }

  /* ==================== التابات ==================== */
  var TAB_KEYS = ['start', 'scan', 'space', 'agent', 'knowledge', 'log', 'account'];
  function showTab(t) {
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (x) {
      x.classList.toggle('on', x.getAttribute('data-tab') === t);
    });
    TAB_KEYS.forEach(function (k) { var el = $('tab-' + k); if (el) el.hidden = k !== t; });
    if (t === 'log') loadLog();
    if (t === 'account') { renderAccount(); initAccountExport(); }
    if (t === 'space') loadDocs();
    if (t === 'knowledge') loadKnowledge();
    if (t === 'agent') renderAgent();
    if (t === 'start') renderStart();
    var wrap = document.querySelector('main.wrap'); if (wrap) wrap.scrollTop = 0;
  }

  function initTabs() {
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
      b.addEventListener('click', function () { showTab(b.getAttribute('data-tab')); });
    });
    var act = $('actor');
    if (act) act.addEventListener('change', function () {
      state.actorId = act.value;
      localStorage.setItem('pg.actor', act.value);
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

    $('change-sector').addEventListener('click', function () { showTab('account'); });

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
    /* نفس سياسة التعمية اللي السيرفر بيستخدمها — عشان الرقم اللي بنقوله هو الرقم اللي بيتعمّى */
    state.result = E.analyze({ files: files, sector: state.sector });
    if (window.PGRedact && typeof window.PGRedact.applyToReport === 'function') {
      try { state.result = window.PGRedact.applyToReport(state.result, files, E); } catch (e) {}
    }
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
        '<span class="meta">' + (s.actor && s.actor.name ? esc(s.actor.name) + ' · ' : '') + esc(tpl.short) + ext + ' · ' + esc(fmtWhen(s.at)) + '</span>' +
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

    var pl = state.plan || { plan: 'free', used: 0, limit: 30, remaining: 30 };
    if ($('plan-stats')) {
      $('plan-stats').innerHTML = [
        ['الخطة', pl.plan === 'paid' ? 'مدفوعة' : 'مجانية'],
        ['حركات مستخدمة', pl.used],
        ['الحد الشهري', pl.limit],
        ['الباقي', pl.remaining]
      ].map(function (c) {
        return '<div class="stat"><b>' + esc(c[1]) + '</b><span>' + esc(c[0]) + '</span></div>';
      }).join('');
      $('plan-note').textContent = 'استخدمت ' + pl.used + ' من ' + pl.limit + ' الشهر ده. اللي بيتحسب: نداء موديل (وصوت سيرفر لما يتوصل). اللي مابيتحسبش ومفتوح للأبد: التسجيل، التعمية والفحص، البروفايل، التصدير، رفع المستندات.';
    }
    renderSectorChips($('sector-chips-account'), u.sector, function () {});
    $('office-edit-wrap').hidden = u.accountType !== 'office';
    $('office-edit').value = u.officeName || '';
    var tp = $('team-panel');
    if (tp) tp.hidden = u.accountType !== 'office';
    if (u.accountType === 'office' && !TEAM.loaded) loadTeam();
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

  /* ==================== المساحة: اسأل مستندات المكتب ==================== */
  var DOC_ACCEPT = '.txt,.csv,.tsv,.md,.json,.log,.xlsx,.docx,.pdf';

  function toBase64(buf) {
    var bytes = new Uint8Array(buf), bin = '', chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  async function loadDocs() {
    try {
      var d = await API.docs();
      state.docs = d.docs;
      renderDocs(d.totals);
    } catch (e) {
      $('docs-list').innerHTML = '<p class="empty">مقدرتش أجيب المستندات (' + esc(e.message) + ')</p>';
    }
  }

  function renderDocs(t) {
    var box = $('docs-list');
    if (!box) return;
    if (t) {
      $('space-totals').textContent = t.docs + ' مستند · ' + t.chars.toLocaleString('en-US') + ' حرف · ' + t.chunks + ' مقطع مفهرس';
    }
    if (!state.docs.length) {
      box.innerHTML = '<p class="empty">مفيش مستندات لسه. ارفع ملف، أو الصق نص من غير ملف — أو اسأل كلام عادي في «امتلك ذكاءك».</p>';
      return;
    }
    box.innerHTML = state.docs.map(function (d) {
      return '<div class="doc-row">' +
        '<span class="doc-name"><bdi>' + esc(d.name) + '</bdi></span>' +
        '<span class="doc-meta">' + d.chars.toLocaleString('en-US') + ' حرف · ' + d.chunks + ' مقطع · ' + esc(fmtDate(d.addedAt)) + (d.addedBy ? ' · ' + esc(d.addedBy) : '') + '</span>' +
        '<button class="icon-btn del" data-doc="' + esc(d.id) + '" title="مسح المستند">مسح</button>' +
        '</div>';
    }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('[data-doc]'), function (b) {
      b.addEventListener('click', async function () {
        var id = b.getAttribute('data-doc');
        if (!confirm('هيتشال المستند من مساحة المكتب، وكل مقاطعه هتخرج من البحث. متأكد؟')) return;
        b.disabled = true;
        try {
          await API.delDoc(id);
          await loadDocs();
        } catch (e) { alert(e.message); b.disabled = false; }
      });
    });
  }

  async function uploadOne(file) {
    var name = file.name || 'مستند';
    if (/\.(doc|xls|zip|rar|pptx|ppt)$/i.test(name)) {
      throw new Error('"' + name + '" مش مدعوم. المدعوم: txt · csv · md · json · xlsx · docx · PDF. لو .doc قديم: افتحه في Word واحفظه .docx.');
    }
    if (file.size > 4 * 1024 * 1024) throw new Error('"' + name + '" أكبر من ٤ م.ب — قسّمه.');
    if (/\.docx$/i.test(name)) {
      var buf = await file.arrayBuffer();
      return API.addDoc({ name: name, b64: toBase64(buf), actorId: state.actorId });
    }
    if (/\.pdf$/i.test(name)) {
      var pb = await file.arrayBuffer();
      var note = $('upload-note');
      var res2 = await window.PGPdf.toText(pb, function (p, n) {
        if (note) note.textContent = 'بنقرا "' + name + '" — صفحة ' + p + ' من ' + n;
      });
      if (res2.text.length < 20) {
        throw new Error('"' + name + '" مفيش فيه نص — غالبًا سكانر (صور). اعمله OCR الأول، أو ارفع نسخة نص.');
      }
      return API.addDoc({ name: name, text: res2.text, kind: 'pdf', actorId: state.actorId });
    }
    var text;
    if (/\.xlsx$/i.test(name)) {
      var b2 = await file.arrayBuffer();
      var res = await window.PGXlsx.toCsv(b2);
      text = res.csv;
    } else {
      var b3 = await file.arrayBuffer();
      text = decodeText(b3);
    }
    return API.addDoc({ name: name, text: text, kind: 'text', actorId: state.actorId });
  }

  async function handleDocsUpload(files) {
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) return;
    var note = $('upload-note');
    for (var i = 0; i < list.length; i++) {
      note.textContent = 'بنرفع "' + list[i].name + '" (' + (i + 1) + ' من ' + list.length + ')…';
      try {
        var r = await uploadOne(list[i]);
        note.textContent = 'اترفع "' + r.doc.name + '" — ' + r.doc.chunks + ' مقطع. اتسجل في طبقة التسجيل كحدث.';
      } catch (e) {
        note.textContent = 'فشل "' + list[i].name + '": ' + e.message;
      }
    }
    await loadDocs();
  }

  /* ==================== إجابة ستريمنج + تعليم على المصدر ==================== */
  var ansState = { ctrl: null, t0: 0, ttft: null, meta: null, done: null };

  function secs(ms) { return (ms / 1000).toFixed(2); }

  function ansShell() {
    $('answer').innerHTML =
      '<div class="panel ans" id="ans-panel">' +
        '<div class="ans-head">' +
          '<div class="ans-badge" id="ans-badge">الإجابة دي مبنية من مستنداتك، مش من موديل</div>' +
          '<div class="ans-conf" id="ans-conf" hidden></div>' +
        '</div>' +
        '<div class="steps" id="ans-steps"><span class="dot" aria-hidden="true"></span><span id="ans-step-text">ببدأ…</span></div>' +
        '<div id="ans-model" hidden></div>' +
        '<ol class="ans-points" id="ans-points"></ol>' +
        '<div id="ans-extra"></div>' +
      '</div>';
  }

  function setStep(t) { var el = $('ans-step-text'); if (el) el.textContent = t; }

  function viewerHtml(p) {
    var before = p.chunkText.slice(0, p.start);
    var mid = p.text;
    var after = p.chunkText.slice(p.start + p.text.length);
    var marked = esc(mid).replace(/(\d[\d.,]*)/g, '<b>$1</b>');
    return '<div class="vhead"><bdi>' + esc(p.docName) + '</bdi> · مقطع ' + (p.chunk + 1) + ' — الجملة المعلَّمة هي اللي جاوبت</div>' +
      '<div class="vbody">' + esc(before) + '<mark>' + marked + '</mark>' + esc(after) + '</div>';
  }

  function appendPoint(p, kind) {
    var ol = $('ans-points');
    if (!ol) return;
    var li = document.createElement('li');
    if (kind === 'closest') li.className = 'dim';
    li.innerHTML = '<q>' + esc(p.text) + '</q>' +
      '<div class="point-foot"><span class="src-chip"><bdi>' + esc(p.docName) + '</bdi> · مقطع ' + (p.chunk + 1) + '</span>' +
      '<button class="link-btn see-doc" type="button">شوف في المستند</button></div>' +
      '<div class="viewer" hidden></div>';
    var btn = li.querySelector('.see-doc');
    btn.addEventListener('click', function () {
      var v = li.querySelector('.viewer');
      if (!v.hidden) { v.hidden = true; btn.textContent = 'شوف في المستند'; return; }
      v.innerHTML = viewerHtml(p);
      v.hidden = false;
      btn.textContent = 'اقفل المستند';
    });
    ol.appendChild(li);
  }

  function setConfidence(m) {
    var el = $('ans-conf');
    if (!el) return;
    var txt = m.answered ? ({ high: 'قوية', medium: 'متوسطة' }[m.confidence] || m.confidence) : 'مفيش إجابة';
    el.textContent = (m.answered ? 'قوة المطابقة: ' + txt : 'مفيش تغطية كفاية') + ' · تغطية ' + (m.coverage || 0) + '%';
    el.className = 'ans-conf ' + (m.answered ? (m.confidence === 'high' ? 'good' : 'mid') : 'bad');
    el.hidden = false;
  }

  function renderSources(list, scanned) {
    var box = $('ans-extra');
    if (!box) return;
    var html = '<h2 class="sec-h">المصادر — كل مقطع والدرجة اللي جابها</h2>' +
      '<p class="fine">اتفحص ' + (scanned ? scanned.chunks : 0) + ' مقطع في مستندات المكتب. الكلمات اللي بحثت بيها: ' +
      esc(((scanned && scanned.terms) || []).join(' · ') || '—') + '</p><div class="srcs">';
    html += (list || []).map(function (s) {
      return '<div class="src"><div class="src-top"><b><bdi>' + esc(s.docName) + '</bdi></b>' +
        '<span>مقطع ' + (s.chunk + 1) + ' · درجة ' + s.score + '</span></div>' +
        '<div class="src-body">' + esc(s.snippet) + (s.snippet.length >= 400 ? '…' : '') + '</div></div>';
    }).join('') || '<p class="fine">مفيش مقاطع قريبة.</p>';
    box.innerHTML = html + '</div>' + box.innerHTML;
  }

  function renderDone(d) {
    var box = $('ans-extra');
    if (!box) return;
    var msgs = [];
    if (ansState.ttft != null) msgs.push('أول جملة وصلت في ' + secs(ansState.ttft) + ' ثانية');
    if (d && d.ms != null) msgs.push('الإجابة كاملة في ' + secs(d.ms) + ' ثانية على السيرفر');
    if (ansState.done && ansState.done.roundtrip != null) msgs.push('من الدوسة للآخر في ' + secs(ansState.done.roundtrip) + ' ثانية من المتصفح');
    var fb = '<h2 class="sec-h">الإجابة دي صح؟</h2>' +
      '<div class="fb" id="fb">' +
        '<button class="btn ghost sm" id="fb-wrong" type="button">ناقصة أو غلط — اكتب الصح</button>' +
        '<button class="btn ghost sm" id="fb-reject" type="button">مش مفيد</button>' +
        '<button class="btn ghost sm" id="fb-speak" type="button">اسمعها</button>' +
        '<span class="fine" id="fb-note"></span>' +
      '</div>' +
      '<div id="fb-form" hidden><label class="lbl">التصحيح (بيتسجل باسمك في طبقة التسجيل، وبيتخزن في سجل مكتبك)' +
        '<textarea id="fb-text" rows="2" placeholder="مثال: الإخطار ٦٠ يوم، والتأمين ١٦ ألف."></textarea></label>' +
        '<button class="btn primary sm" id="fb-send" type="button">سجّل التصحيح</button></div>';
    var speed = msgs.length ? '<p class="speed">' + esc(msgs.join(' · ')) + '</p>' : '';
    box.insertAdjacentHTML('beforeend', speed + fb);
    if ($('ans-steps')) $('ans-steps').hidden = true;

    $('fb-wrong').addEventListener('click', function () { $('fb-form').hidden = false; $('fb-text').focus(); });
    $('fb-reject').addEventListener('click', function () { sendFeedback('rejection'); });
    $('fb-speak').addEventListener('click', function () { speakAnswer(); });
    $('fb-send').addEventListener('click', function () {
      var t = $('fb-text').value.trim();
      if (t.length < 2) { $('fb-note').textContent = 'اكتب التصحيح الأول.'; return; }
      sendFeedback('correction', t);
    });
  }

  function handleStreamLine(line) {
    if (!line.trim()) return;
    var m;
    try { m = JSON.parse(line); } catch (e) { return; }
    if (m.type === 'step') setStep(m.text);
    else if (m.type === 'meta') {
      ansState.meta = m;
      state.lastAnswer = { questionId: m.questionId, answerId: m.answerId };
      setConfidence(m);
      if (m.noMatch) {
        var ol = $('ans-points');
        if (ol) ol.insertAdjacentHTML('beforebegin', '<p class="empty big">مفيش في مستنداتك حاجة بتجاوب على السؤال ده.</p><p class="fine">أقرب جملة لقيتها بتغطي ' + (m.coverage || 0) + '% من كلمات سؤالك، ومش كفاية عشان نسميها إجابة:</p>');
      }
    } else if (m.type === 'point') {
      if (ansState.ttft == null) ansState.ttft = performance.now() - ansState.t0;
      appendPoint(m, 'point');
    } else if (m.type === 'closest') {
      appendPoint(m, 'closest');
    } else if (m.type === 'model') {
      setStep('');
      if (m.plan) { state.plan = m.plan; renderPlanMini(); }
      var mb = $('ans-model');
      var badge = $('ans-badge');
      if (badge) badge.textContent = 'إجابة مصوغة من موديل، من مقاطعك دي بس';
      if (mb) {
        mb.hidden = false;
        mb.innerHTML = '<div class="model-ans">' + esc(m.text) + '</div>' +
          '<div class="model-cites">' + (m.passages || []).map(function (p) {
            return '<span class="cite">[' + p.n + '] <bdi>' + esc(p.docName) + '</bdi> · مقطع ' + (p.chunk + 1) + '</span>';
          }).join('') + '</div>' +
          '<p class="fine">الموديل شاف المقاطع دي بس (أعلى ٥ مقاطع)، ومطلوب منه ما يستخدمش أي حاجة من بره، ويقول «مش موجود في المستندات» لو مش لاقي.</p>';
        var h = document.createElement('h2');
        h.className = 'sec-h';
        h.textContent = 'المقاطع اللي اتكتبت منها الإجابة';
        var ol = $('ans-points');
        if (ol && ol.parentNode) ol.parentNode.insertBefore(h, ol);
      }
    } else if (m.type === 'model_limit') {
      setStep('حركات الموديل خلصت في خطتك — الإجابة من مقاطعك نفسها.');
      var lim = document.createElement('div');
      lim.className = 'warn-line';
      lim.textContent = (m.message || '') + (m.plan ? ' (' + m.plan.used + ' من ' + m.plan.limit + ')' : '');
      var olm = $('ans-points');
      if (olm && olm.parentNode) olm.parentNode.insertBefore(lim, olm);
    } else if (m.type === 'model_failed') {
      setStep(m.message || 'الموديل مش راضي يرد.');
    } else if (m.type === 'done') {
      setStep('');
      if (m.plan) { state.plan = m.plan; renderPlanMini(); }
    } else if (m.type === 'preview') {
      setStep('');
      var hostP = document.getElementById('ans-points');
      if (hostP && hostP.parentNode) {
        var pv = document.createElement('div');
        pv.className = 'warn preview';
        var head = document.createElement('b');
        head.textContent = 'ده اللي هيتابع للموديل بالظبط — قبل أي نداء';
        var sub = document.createElement('p');
        sub.className = 'fine';
        sub.textContent = (m.removed || 0) + ' قيمة اتعمّت. راجع اللي فات قبل ما تبعث.';
        var bodyEl = document.createElement('div');
        bodyEl.className = 'preview-body';
        bodyEl.textContent = (m.passages || []).map(function (p) { return '[' + p.n + '] ' + p.docName + ' · مقطع ' + (p.chunk + 1) + '\n' + p.text; }).join('\n\n') + '\n\nالسؤال: ' + (m.question || '');
        var acts = document.createElement('div');
        acts.className = 'actions';
        var sendBtn = document.createElement('button');
        sendBtn.className = 'btn sm'; sendBtn.type = 'button'; sendBtn.textContent = 'ابعت كده';
        var backBtn = document.createElement('button');
        backBtn.className = 'btn ghost sm'; backBtn.type = 'button'; backBtn.textContent = 'رجّعني';
        acts.appendChild(sendBtn); acts.appendChild(backBtn);
        pv.appendChild(head); pv.appendChild(sub); pv.appendChild(bodyEl); pv.appendChild(acts);
        hostP.parentNode.insertBefore(pv, hostP);
        sendBtn.addEventListener('click', function () { state.previewOk = true; pv.remove(); doAsk(); });
        backBtn.addEventListener('click', function () { pv.remove(); setStep('مفيش حاجة اتبعتت للموديل — الإجابة اللي فوق من مستنداتك نفسها.'); });
      }
    } else if (m.type === 'sources') {
      renderSources(m.sources, ansState.meta && ansState.meta.scanned);
    } else if (m.type === 'done') {
      ansState.done = { serverMs: m.ms, roundtrip: performance.now() - ansState.t0 };
      renderDone(m);
      loadDocs();
    } else if (m.type === 'error') {
      setStep(m.message || 'حصلت مشكلة.');
      if (m.error === 'nodocs') $('ans-points').innerHTML = '';
    }
  }

  async function doAsk() {
    var q = $('q-box').value.trim();
    if (q.length < 2) return;
    var btn = $('ask-btn');
    btn.disabled = true; btn.textContent = 'بيسأل…';
    ansShell();
    var willModel = modelOn() && modelConsented() && !(medicalSector() && !(state.model && state.model.optIn)) && !(state.plan && state.plan.remaining === 0);
    var askBody = { q: q, actorId: state.actorId };
    /* المعاينة تجبر كل سؤال، مفيش «اتوافق مرة واحدة»: كل نداء موديل قبله معاينة */
    if (willModel) {
      if (state.previewOk) state.previewOk = false;
      else askBody.preview = true;
    }
    ansState = { ctrl: new AbortController(), t0: performance.now(), ttft: null, meta: null, done: null };
    state.lastAnswer = null;
    var stop = $('ask-stop');
    if (stop) stop.hidden = false;
    try {
      var res = await fetch('/api/ask-stream', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + state.token },
        body: JSON.stringify(askBody),
        signal: ansState.ctrl.signal
      });
      if (!res.ok || !res.body) throw new Error('مقدرتش أفتح الاتصال بالسيرفر.');
      var reader = res.body.getReader();
      var dec = new TextDecoder();
      var buf = '';
      while (true) {
        var r = await reader.read();
        if (r.done) break;
        buf += dec.decode(r.value, { stream: true });
        var lines = buf.split('\n');
        buf = lines.pop();
        lines.forEach(handleStreamLine);
      }
      if (buf.trim()) handleStreamLine(buf);
    } catch (e) {
      if (e && e.name === 'AbortError') setStep('وقفت. اللي وصل لحد دلوقتي هو اللي ظاهر — مفيش حاجة اتلغت من سجلك.');
      else setStep('حصلت مشكلة: ' + (e && e.message ? e.message : e));
    } finally {
      btn.disabled = false; btn.textContent = 'اسأل';
      if (stop) stop.hidden = true;
      ansState.ctrl = null;
    }
  }

  function stopAsk() {
    if (ansState.ctrl) ansState.ctrl.abort();
    if (window.speechSynthesis) window.speechSynthesis.cancel();
  }

  /* ==================== الصوت: بمحرك المتصفح، مجاني، من غير مفتاح ==================== */
  function voiceNote() {
    var el = $('voice-note');
    if (el) el.textContent = '';
    return el;
  }

  function speakAnswer() {
    var note = voiceNote();
    if (!window.speechSynthesis) { if (note) note.textContent = 'المتصفح ده مش بيدعم القراءة الصوتية.'; return; }
    var texts = Array.prototype.map.call(document.querySelectorAll('#ans-points q'), function (q) { return q.textContent; });
    if (!texts.length) { if (note) note.textContent = 'مفيش جمل تتقري.'; return; }
    window.speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(texts.join('. '));
    u.lang = 'ar-EG';
    u.rate = 1;
    window.speechSynthesis.speak(u);
    if (note) note.textContent = 'بيقرا الإجابة — دوس «وقّف» عشان تسكته.';
  }

  /* صوت عام: بيشتغل على أي مايك — المساحة أو الوكيل */
  function initVoiceOn(micId, targetId, noteId, onDone, label) {
    var mic = $(micId);
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!mic) return;
    var say = function (t) { var n = $(noteId); if (n) n.textContent = t; };
    if (!SR) {
      mic.addEventListener('click', function () { say('المتصفح ده مش بيدعم التعرف على الصوت. اكتب بدل ما تتكلم. (كروم بيدعمه.)'); });
      mic.classList.add('off');
      return;
    }
    var rec = null;
    mic.addEventListener('click', function () {
      if (rec) { try { rec.stop(); } catch (e) {} return; }
      rec = new SR();
      rec.lang = 'ar-EG';
      rec.interimResults = true;
      rec.continuous = false;
      mic.classList.add('rec');
      mic.textContent = 'بسمع…';
      say('اتكلم — هكتب اللي بتقوله. الصوت بيتحول لنص عند جوجل.');
      var finalText = '';
      rec.onresult = function (ev) {
        var txt = '';
        for (var i = 0; i < ev.results.length; i++) {
          txt += ev.results[i][0].transcript;
          if (ev.results[i].isFinal) finalText = txt;
        }
        var t = $(targetId);
        if (t) { t.value = txt.trim(); t.dispatchEvent(new Event('input', { bubbles: true })); }
      };
      rec.onerror = function (ev) { say('الصوت مقطوع (' + (ev.error || 'خطأ') + '). ممكن تكتب بدل كده.'); };
      rec.onend = function () {
        rec = null;
        mic.classList.remove('rec');
        mic.textContent = label || 'بالصوت';
        if (finalText.trim().length > 1 && onDone) onDone();
      };
    });
  }

  function initVoice() {
    var mic = $('mic-btn');
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!mic) return;
    if (!SR) {
      mic.addEventListener('click', function () {
        var n = voiceNote();
        if (n) n.textContent = 'المتصفح ده مش بيدعم التعرف على الصوت. اكتب سؤالك. (Chrome بيدعمه.)';
      });
      mic.classList.add('off');
      return;
    }
    var rec = null;
    mic.addEventListener('click', function () {
      var n = voiceNote();
      if (rec) { try { rec.stop(); } catch (e) {} return; }
      rec = new SR();
      rec.lang = 'ar-EG';
      rec.interimResults = true;
      rec.continuous = false;
      mic.classList.add('rec');
      mic.textContent = 'بسمع…';
      if (n) n.textContent = 'اتكلم — هكتب اللي بتقوله وأسأل لما تسكت.';
      var finalText = '';
      rec.onresult = function (ev) {
        var txt = '';
        for (var i = 0; i < ev.results.length; i++) {
          txt += ev.results[i][0].transcript;
          if (ev.results[i].isFinal) finalText = txt;
        }
        $('q-box').value = txt.trim();
        $('ask-btn').disabled = txt.trim().length < 2;
      };
      rec.onerror = function (ev) {
        if (n) n.textContent = 'الصوت مقطوع (' + (ev.error || 'خطأ') + '). ممكن تكتب السؤال بدل كده.';
      };
      rec.onend = function () {
        rec = null;
        mic.classList.remove('rec');
        mic.textContent = 'بالصوت';
        if (finalText.trim().length > 1) doAsk();
      };
      try { rec.start(); } catch (e) { if (n) n.textContent = 'مقدرتش أبدأ المايك.'; rec = null; mic.classList.remove('rec'); mic.textContent = 'بالصوت'; }
    });
  }

  async function sendFeedback(kind, text) {
    var d = state.lastAnswer;
    if (!d) return;
    var note = $('fb-note');
    note.textContent = 'بنسجل…';
    try {
      await API.correct({ questionId: d.questionId, answerId: d.answerId, kind: kind, text: text || '', actorId: state.actorId });
      note.textContent = kind === 'correction' ? 'اتسجل التصحيح في طبقة التسجيل — البروفايل هيتحدّث.' : 'اتسجل الرفض — السؤال هيظهر في «اللي لسه بيتغلط».';
      $('fb-form').hidden = true;
      $('fb-wrong').disabled = true; $('fb-reject').disabled = true;
    } catch (e) {
      note.textContent = 'مقدرتش أسجل: ' + e.message;
    }
  }

  async function grantConsent(patch, after) {
    try {
      var r = await API.patchMe(patch);
      if (r && r.model) state.model = r.model;
      renderModelState();
      if ($('consent-state')) $('consent-state').textContent = 'اتسجلت موافقتك على الحساب. تقدر ترجع عنها من صفحة الحساب.';
      if (after) after();
    } catch (e) {
      if ($('consent-state')) $('consent-state').textContent = e.message;
    }
  }

  function initConsent() {
    if ($('consent-yes')) $('consent-yes').addEventListener('click', function () { grantConsent({ modelConsent: true }); });
    if ($('consent-no')) $('consent-no').addEventListener('click', function () { grantConsent({ modelConsent: false }); });
    if ($('optin-yes')) $('optin-yes').addEventListener('click', function () { grantConsent({ modelOptIn: true }); });
  }

  function initSpace() {
    var input = $('doc-input');
    $('doc-pick').addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function (e) { handleDocsUpload(e.target.files); e.target.value = ''; });
    /* الصق نص: يدخل المساحة كمستند من غير ملف */
    var pAdd = $('paste-add');
    if (pAdd) pAdd.addEventListener('click', async function () {
      var ta = $('space-paste');
      var note = $('paste-note');
      var txt = (ta && ta.value || '').trim();
      if (txt.length < 20) { if (note) note.textContent = 'النص قصير — ٢٠ حرف على الأقل.'; return; }
      pAdd.disabled = true;
      if (note) note.textContent = 'بنضيف النص…';
      try {
        var name = 'نص ملزوق · ' + new Date().toLocaleDateString('ar-EG');
        await API.addDoc({ name: name, text: txt, kind: 'paste' });
        if (ta) ta.value = '';
        if (note) note.textContent = 'اتضاف. اسأل عليه زي أي مستند — ولو الموديل شغال هتشوف معاينة قبل أي إرسال.';
        await loadDocs();
      } catch (e) {
        if (note) note.textContent = e.message || 'مقدرتش أضيف النص.';
      } finally { pAdd.disabled = false; }
    });
    var drop = $('doc-drop');
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('hot'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('hot'); });
    });
    drop.addEventListener('drop', function (e) { if (e.dataTransfer) handleDocsUpload(e.dataTransfer.files); });

    $('q-box').addEventListener('input', function () {
      $('ask-btn').disabled = $('q-box').value.trim().length < 2;
    });
    $('q-box').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); doAsk(); }
    });
    $('ask-btn').addEventListener('click', doAsk);
    var stop = $('ask-stop');
    if (stop) stop.addEventListener('click', stopAsk);
    initVoice();
    document.addEventListener('keydown', function (e) {
      var k = e.key || '';
      if ((e.ctrlKey || e.metaKey) && (k === 'k' || k === 'K')) {
        e.preventDefault();
        showTab('space');
        setTimeout(function () { var b = $('q-box'); if (b) b.focus(); }, 60);
      } else if (k === 'Escape') {
        if (ansState.ctrl) stopAsk();
      }
    });
  }

  /* ==================== امتلك ذكائك: البروفايل ==================== */
  var kView = 'people';

  async function loadKnowledge() {
    $('k-body').innerHTML = '<p class="fine">بنحسب البروفايل من الأحداث…</p>';
    try {
      var d = await API.profile(state.actorId);
      state.profile = d.profile;
      state.team = d.members;
      state.roles = d.roles;
      renderKnowledge(d.profile, d.members);
      renderActor();
    } catch (e) {
      $('k-body').innerHTML = '<p class="empty">مقدرتش أجيب البروفايل (' + esc(e.message) + ')</p>';
    }
  }

  function barList(items, labelKey) {
    if (!items.length) return '<p class="empty">لسه مفيش بيانات كفاية.</p>';
    var max = Math.max.apply(null, items.map(function (x) { return x.n; }).concat([1]));
    return '<div class="barlist">' + items.map(function (x) {
      return '<div class="barrow"><span class="bt">' + esc(x[labelKey] || x.term) + '</span>' +
        '<span class="bb"><span style="width:' + Math.round(x.n / max * 100) + '%"></span></span>' +
        '<span class="bn">' + x.n + '</span></div>';
    }).join('') + '</div>';
  }

  function spark(daily) {
    if (!daily || !daily.length) return '';
    var max = Math.max.apply(null, daily.map(function (d) { return d.n; }).concat([1]));
    return '<div class="spark" aria-hidden="true">' + daily.map(function (d) {
      var h = Math.max(3, Math.round(d.n / max * 34));
      return '<span title="' + esc(d.d) + ': ' + d.n + '" style="height:' + h + 'px"></span>';
    }).join('') + '</div>';
  }

  function renderKnowledge(p, members) {
    var o = p.office;
    var lastTxt = o.lastAt ? fmtWhen(o.lastAt) : 'لسه مفيش نشاط';
    var hero = '<div class="hero">' +
        '<div class="hero-num">' + o.events + '</div>' +
        '<div class="hero-side">' +
          '<div class="hero-label">حدث مسجل في مكتبك</div>' +
          '<div class="hero-sub">' + o.questions + ' سؤال · ' + o.corrections + ' تصحيح · ' + o.docs + ' مستند · آخر نشاط ' + esc(lastTxt) + '</div>' +
        '</div>' +
        spark(o.daily) +
      '</div>' +
      '<p class="fine">كل رقم هنا محسوب من الأحداث المسجلة في مكتبك انت. مفيش رقم متخمن ومفيش شخصية متخيلة.</p>';
    var counters = [
      ['questions', o.questions],
      ['corrections', o.corrections],
      ['rate', o.correctionRate + '%'],
      ['docs', o.docs]
    ].map(function (c) {
      var label = c[0] === 'rate' ? 'نسبة التصحيح' : countLabel(c[0], c[1]);
      return '<div class="stat"><b>' + esc(c[1]) + '</b><span>' + esc(label) + '</span></div>';
    }).join('');

    var people = p.people.map(function (x) {
      return '<div class="prof-card">' +
        '<div class="pc-top"><b>' + esc(x.name) + '</b><span class="tag">' + esc(x.roleLabel || x.role) + '</span></div>' +
        '<div class="pc-grid">' +
          '<span><b>' + x.events + '</b> حدث</span>' +
          '<span><b>' + x.questions + '</b> سؤال</span>' +
          '<span><b>' + x.corrections + '</b> تصحيح</span>' +
          '<span><b>' + x.uploads + '</b> مستند</span>' +
          '<span><b>' + x.scans + '</b> فحص</span>' +
          '<span>' + (x.lastAt ? esc(fmtWhen(x.lastAt)) : 'لسه مفيش نشاط') + '</span>' +
        '</div></div>';
    }).join('') || '<p class="empty">مفيش أشخاص لسه.</p>';

    var officeRows = [
      ['المكتب', o.name],
      ['القطاع', E.SECTORS[o.sector] ? E.SECTORS[o.sector].name : o.sector],
      ['أفراد المكتب', o.members],
      ['مستندات مفهرسة', o.docs + ' · ' + o.chars.toLocaleString('en-US') + ' حرف · ' + o.chunks + ' مقطع'],
      ['أحداث', o.events + ' (أسئلة ' + o.questions + ' · تصحيحات ' + o.corrections + ' · رفض ' + o.rejections + ' · فحوصات ' + o.scans + ')'],
      ['نسبة الإجابات اللي اتصححت', o.correctionRate + '%'],
      ['أول حدث', o.firstAt ? fmtWhen(o.firstAt) : '—'],
      ['آخر حدث', o.lastAt ? fmtWhen(o.lastAt) : '—']
    ].map(function (r) { return '<div class="row"><span>' + esc(r[0]) + '</span><span>' + esc(r[1]) + '</span></div>'; }).join('');

    var sectorRows = [
      ['القطاع', E.SECTORS[p.sector.sector] ? E.SECTORS[p.sector.sector].name : p.sector.sector],
      ['أحداث من مكتبك', p.sector.events],
      ['أسئلة', p.sector.questions],
      ['تصحيحات', p.sector.corrections],
      ['أكتر المواضيع', p.sector.topTerms.map(function (t) { return t.term + ' (' + t.n + ')'; }).join(' · ') || '—'],
      ['النطاق', p.sector.scope]
    ].map(function (r) { return '<div class="row"><span>' + esc(r[0]) + '</span><span>' + esc(r[1]) + '</span></div>'; }).join('');

    var bodyHtml = '';
    if (kView === 'people') bodyHtml = '<div class="profs">' + people + '</div>';
    else if (kView === 'office') bodyHtml = '<div class="rows">' + officeRows + '</div>';
    else bodyHtml = '<div class="rows">' + sectorRows + '</div>';

    var teamRows = '<div class="doc-row"><span class="doc-name">' + esc((p.office && p.office.name) || '') + '</span><span class="doc-meta">صاحب المكتب</span></div>' +
      (members || []).map(function (m) {
        return '<div class="doc-row"><span class="doc-name">' + esc(m.name) + '</span>' +
          '<span class="doc-meta">' + esc((state.roles && state.roles[m.role]) || m.role) + '</span>' +
          '<button class="icon-btn del" data-member="' + esc(m.id) + '">شيل</button></div>';
      }).join('');

    $('k-body').innerHTML =
      '<div class="panel">' + hero + '<div class="stats">' + counters + '</div></div>' +

      '<div class="panel"><h2>أكتر اللي بيتسأل عنه</h2>' +
        '<p class="fine">من كلمات أسئلة الفريق نفسها، بعد شيل كلمات الوصل.</p>' +
        barList(p.learning.mostAsked, 'term') + '</div>' +

      '<div class="panel"><h2>أكتر اللي بيتصحح</h2>' +
        '<p class="fine">أسئلة اترد عليها غلط أو ناقص، والفريق صحّحها — ده اللي بيبني المعرفة الحقيقية.</p>' +
        (p.learning.mostCorrected.length ? p.learning.mostCorrected.map(function (c) {
          return '<div class="learn-row"><b>' + esc(c.question) + '</b>' +
            '<span class="lmeta">' + c.n + ' تصحيح' + (c.times > 1 ? ' · اتسأل ' + c.times + ' مرة' : '') + ' · آخر مرة ' + esc(fmtWhen(c.lastAt)) + (c.by ? ' · ' + esc(c.by) : '') + '</span>' +
            (c.lastFix ? '<span class="lfix">آخر تصحيح: ' + esc(c.lastFix) + '</span>' : '') + '</div>';
        }).join('') : '<p class="empty">لسه مفيش تصحيحات. لما حد يصحح إجابة، هتظهر هنا.</p>') + '</div>' +

      '<div class="panel"><h2>اللي لسه بيتغلط</h2>' +
        '<p class="fine">أسئلة محدش لقى لها إجابة في المستندات، أو الفريق رفض الإجابة — دي قايمة الشغل اللي ناقص.</p>' +
        (p.learning.stillWrong.length ? p.learning.stillWrong.map(function (w) {
          return '<div class="learn-row"><b>' + esc(w.question) + '</b><span class="lmeta">' + esc(w.why) + (w.times > 1 ? ' · اتسأل ' + w.times + ' مرة' : '') + ' · ' + esc(fmtWhen(w.at)) + '</span></div>';
        }).join('') : '<p class="empty">مفيش أسئلة معلقة.</p>') + '</div>' +

      '<div class="panel"><h2>البروفايلات</h2>' +
        '<div class="seg" id="k-seg">' +
          '<button class="seg-btn' + (kView === 'people' ? ' on' : '') + '" data-kview="people">الشخص</button>' +
          '<button class="seg-btn' + (kView === 'office' ? ' on' : '') + '" data-kview="office">المكتب</button>' +
          '<button class="seg-btn' + (kView === 'sector' ? ' on' : '') + '" data-kview="sector">القطاع</button>' +
        '</div>' + bodyHtml +
        '<p class="fine">القطاع محسوب من أحداث مكتبك انت بس — مفيش خلط بين مكاتب، ومفيش مكتب بيشوف داتا مكتب تاني.</p></div>' +

      (state.user.accountType === 'individual' ? '' :
      '<div class="panel"><h2>فريق المكتب</h2>' +
        '<p class="fine">كل حدث بيتسجل باسم الشخص ودوره. اللي بتختاره فوق في «بتشتغل باسم» هو اللي بيتحسب عليه السؤال والتصحيح.</p>' +
        '<div class="docs" id="k-team-list">' + teamRows + '</div>' +
        '<p class="fine">الإضافة والتوزيع (القسم والدور والمفتاح) بقوا في <b>تبويب الحساب ← فريق المكتب</b> — هناك المفتاح بيظهر مرة واحدة، ومن هناك بيتشال العضو.</p></div>') +

      '<div class="panel"><h2>اسحب عقلك</h2>' +
        '<p class="fine">عقلك = اللي اتعلمته من استخدامك انت: أسئلتك، تصحيحاتك، والمواضيع اللي اشتغلت عليها. بينزل ملف JSON تاخده معاك على أي جهاز.</p>' +
        '<div class="actions"><button class="btn primary sm" id="brain-btn" type="button">اسحب عقلي (JSON)</button>' +
        '<span class="fine" id="brain-note"></span></div></div>' +

      '<div class="panel"><h2>تصدير أرقام المكتب</h2>' +
        '<div class="exp-row">' +
          '<div class="exp-nums">' +
            '<div class="stat"><b>' + o.events + '</b><span>حدث</span></div>' +
            '<div class="stat"><b>' + p.people.length + '</b><span>شخص</span></div>' +
            '<div class="stat"><b>' + o.docs + '</b><span>مستند</span></div>' +
          '</div>' +
          '<div class="actions">' +
            '<button class="btn primary sm" id="exp-json">نزّل JSON</button>' +
            '<button class="btn ghost sm" id="exp-csv">نزّل CSV</button>' +
          '</div>' +
        '</div>' +
        '<p class="fine">التصدير فيه كل حدث وكل بروفايل وقايمة المستندات — من غير نص المستندات نفسها.</p>' +
        '<pre class="csv-pre" id="exp-preview">بنجهز المعاينة…</pre>' +
        '<p class="fine" id="exp-note"></p></div>';

    Array.prototype.forEach.call(document.querySelectorAll('[data-kview]'), function (b) {
      b.addEventListener('click', function () {
        kView = b.getAttribute('data-kview');
        renderKnowledge(state.profile, state.team);
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-member]'), function (b) {
      b.addEventListener('click', async function () {
        if (!confirm('هيتشال من الفريق. الأحداث القديمة بتفضل باسمه.')) return;
        b.disabled = true;
        try { await API.delMember(b.getAttribute('data-member')); await loadKnowledge(); }
        catch (e) { alert(e.message); b.disabled = false; }
      });
    });

    var roleSel = $('m-role');
    if (roleSel) roleSel.innerHTML = Object.keys(state.roles || {}).filter(function (r) { return r !== 'owner'; })
      .map(function (r) { return '<option value="' + r + '">' + esc(state.roles[r]) + '</option>'; }).join('');
    if ($('m-add')) $('m-add').addEventListener('click', async function () {
      var n = $('m-name').value.trim();
      if (n.length < 2) { $('m-msg').textContent = 'اكتب الاسم.'; return; }
      try {
        await API.addMember({ name: n, role: roleSel.value, actorId: state.actorId });
        $('m-name').value = '';
        $('m-msg').textContent = 'اتضاف. اختاره من «بتشتغل باسم» فوق.';
        await loadKnowledge();
      } catch (e) { $('m-msg').textContent = e.message; }
    });

    $('brain-btn').addEventListener('click', function () { downloadBrain(); });
    $('exp-json').addEventListener('click', function () { downloadExport('json'); });
    $('exp-csv').addEventListener('click', function () { downloadExport('csv'); });
    previewExport();
  }

  async function previewExport() {
    var pre = $('exp-preview');
    if (!pre) return;
    try {
      var res = await fetch('/api/export?format=json', { headers: { authorization: 'Bearer ' + state.token } });
      var txt = await res.text();
      var obj = JSON.parse(txt);
      pre.textContent = JSON.stringify({
        exportedAt: obj.exportedAt, office: obj.office, counts: obj.counts,
        officeProfile: obj.officeProfile, people: obj.people.slice(0, 3),
        learning: obj.learning, documents: obj.documents, events: obj.events.slice(0, 3)
      }, null, 2);
      $('exp-note').textContent = 'المعاينة مختصرة — الملف الكامل فيه ' + obj.events.length + ' حدث و' + obj.documents.length + ' مستند.';
    } catch (e) {
      pre.textContent = 'مقدرتش أجهز المعاينة.';
    }
  }

  async function downloadExport(fmt, msgEl) {
    try {
      var res = await fetch('/api/export?format=' + fmt, { headers: { authorization: 'Bearer ' + state.token } });
      if (!res.ok) throw new Error('فشل التصدير');
      var blob = await res.blob();
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'ulmi-knowledge-' + new Date().toISOString().slice(0, 10) + '.' + fmt;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      if (msgEl) msgEl.textContent = 'اتنزل ملف ' + fmt.toUpperCase() + '.';
      if ($('exp-note')) $('exp-note').textContent = 'اتنزل ملف ' + fmt.toUpperCase() + '.';
    } catch (e) { $('exp-note').textContent = e.message; }
  }

  function initKnowledge() {}

  /* التصدير من تبويب «الحساب»: تلات ملفات، كل واحد بسطر بيقول هو إيه. */
  async function initAccountExport() {
    async function go(fmt, btn) {
      if (btn) btn.disabled = true;
      try { await downloadExport(fmt, $('acc-exp-msg')); } catch (e) { if ($('acc-exp-msg')) $('acc-exp-msg').textContent = e.message; }
      finally { if (btn) btn.disabled = false; }
    }
    if ($('acc-exp-json')) $('acc-exp-json').addEventListener('click', function () { go('json', $('acc-exp-json')); });
    if ($('acc-exp-brain')) $('acc-exp-brain').addEventListener('click', function () { go('brain', $('acc-exp-brain')); });
    if ($('acc-exp-csv')) $('acc-exp-csv').addEventListener('click', function () { go('csv', $('acc-exp-csv')); });
    if ($('acc-report')) $('acc-report').addEventListener('click', async function () {
      var b = $('acc-report');
      b.disabled = true;
      try {
        var r = await fetch('/api/export?format=report', { headers: { authorization: 'Bearer ' + state.token } });
        if (!r.ok) throw new Error('فشل تجهيز التقرير');
        var html = await r.text();
        var w = window.open('', '_blank');
        if (!w) { $('acc-exp-msg').textContent = 'المتصفح منع فتح نافذة التقرير. اسمح بالنوافذ وجرب تاني.'; }
        else { w.document.write(html); w.document.close(); $('acc-exp-msg').textContent = 'التقرير اتفتح في نافذة جديدة — اطبعه أو احفظه PDF من هناك.'; }
      } catch (e) { $('acc-exp-msg').textContent = e.message; }
      finally { b.disabled = false; }
    });
    var line = $('export-rollup');
    if (!line || !state.token) return;
    try {
      var r = await fetch('/api/profile', { headers: { authorization: 'Bearer ' + state.token } });
      var d = await r.json();
      var st = d.stored;
      if (!st) { line.textContent = 'لسه مفيش أحداث متسجلة — أول استخدام هيفتح البروفايل.'; return; }
      line.textContent = st.events + ' حدث متسجل · أول نشاط ' + fmtDate(st.firstAt) + ' · آخر نشاط ' + fmtDate(st.lastAt) + ' · ' + st.people.length + ' شخص · البروفايل اتحدّث ' + fmtDate(st.updatedAt);
    } catch (e) {
      line.textContent = 'مقدرتش أقرا البروفايل دلوقتي.';
    }
  }

  /* ==================== الفريق / مين شغال ==================== */
  async function loadTeam() {
    try {
      var d = await API.team();
      state.team = d.members;
      state.roles = d.roles;
      state.owner = d.owner;
      renderActor();
    } catch (e) { /* الفريق مش حرج لباقي الشاشات */ }
  }

  function renderActor() {
    var sel = $('actor');
    if (!sel || !state.user) return;
    if (state.user.accountType === 'individual') {
      if (sel.closest('.actor-sel')) { sel.closest('.actor-sel').hidden = true; sel.closest('.actor-sel').style.display = 'none'; }
      state.actorId = 'owner';
      return;
    }
    if (sel.closest('.actor-sel')) { sel.closest('.actor-sel').hidden = false; sel.closest('.actor-sel').style.display = ''; }
    var ownerName = state.owner ? state.owner.name : ((state.user.officeName || '').trim() || state.user.email);
    var opts = [{ id: 'owner', name: ownerName, roleLabel: (state.roles && state.roles.owner) || 'صاحب المكتب' }]
      .concat((state.team || []).map(function (m) {
        return { id: m.id, name: m.name, roleLabel: (state.roles && state.roles[m.role]) || m.role };
      }));
    var cur = state.actorId || 'owner';
    if (!opts.some(function (o) { return o.id === cur; })) cur = 'owner';
    state.actorId = cur;
    sel.innerHTML = opts.map(function (o) {
      return '<option value="' + esc(o.id) + '"' + (o.id === cur ? ' selected' : '') + '>' + esc(o.name) + ' — ' + esc(o.roleLabel) + '</option>';
    }).join('');
  }

  /* ==================== البداية ==================== */
  async function renderStart() {
    var u = state.user;
    if (!u) return;
    var line = $('start-line');
    if (line) {
      line.textContent = u.accountType === 'individual'
        ? 'انت لوحدك هنا: عقلك بيتكوّن من استخدامك انت، ومحدش بيشوفه.'
        : 'الإضافة هي الباب: بتشتغل على أجهزة الموظفين، وبتعدّ اللي بيتكتب قبل ما يتبعت.';
    }
    var box = $('start-stats');
    if (!box) return;
    try {
      var d = await API.profile(state.actorId);
      var o = d.profile.office;
      box.innerHTML = [
        ['scans', o.scans],
        ['docs', o.docs],
        ['questions', o.questions],
        ['corrections', o.corrections]
      ].map(function (c) {
        return '<div class="stat"><b>' + esc(c[1]) + '</b><span>' + esc(countLabel(c[0], c[1])) + '</span></div>';
      }).join('');
      $('start-note').textContent = o.events
        ? 'آخر نشاط ' + fmtWhen(o.lastAt) + ' · كل رقم هنا محسوب من استخدام الحساب.'
        : 'لسه مفيش استخدام — أول ما حد يفحص أو يسأل، الأرقام دي هتتحرك.';
    } catch (e) {
      box.innerHTML = '<p class="empty">مقدرتش أجيب الأرقام (' + esc(e.message) + ')</p>';
    }
  }

  /* ==================== فريق المكتب ==================== */
  var TEAM = { data: null, loaded: false };

  function teamRow(m) {
    var meta = [m.roleLabel || m.role || '', m.department].filter(Boolean).join(' · ');
    return '<div class="row">' +
      '<span>' + esc(m.name) + (meta ? ' — ' + esc(meta) : '') + (m.keySet ? '' : ' · مفيش مفتاح') + '</span>' +
      '<span class="msg-actions">' +
        '<button type="button" data-act="rotate" data-id="' + esc(m.id) + '">مفتاح جديد</button>' +
        '<button type="button" data-act="remove" data-id="' + esc(m.id) + '">شيل</button>' +
      '</span>' +
    '</div>';
  }

  function fillSelect(sel, items, valueKey, labelKey) {
    if (!sel) return;
    sel.innerHTML = items.map(function (x) {
      var v = valueKey ? x[valueKey] : x;
      var l = labelKey ? x[labelKey] : (x || 'من غير قسم');
      return '<option value="' + esc(v) + '">' + esc(l) + '</option>';
    }).join('');
  }

  function renderTeam(d) {
    TEAM.data = d; TEAM.loaded = true;
    var box = $('team-list');
    if (!box) return;
    var roles = d.roles || {};
    var depts = d.departments || [''];
    var roleSel = $('member-role'), deptSel = $('member-dept');
    if (roleSel && !roleSel.options.length) {
      fillSelect(roleSel, Object.keys(roles).filter(function (k) { return k !== 'owner'; }).map(function (k) {
        return { v: k, l: roles[k] };
      }), 'v', 'l');
      if (roles.employee) roleSel.value = 'employee';
    }
    if (deptSel && !deptSel.options.length) {
      fillSelect(deptSel, depts.map(function (x) { return { v: x, l: x || 'من غير قسم' }; }), 'v', 'l');
    }
    var ms = d.members || [];
    var ownerName = (d.owner && d.owner.name) ? d.owner.name : 'صاحب المكتب';
    var ownerLine = '<div class="row"><span>' + esc(ownerName) + ' — مفتاح المكتب</span><span></span></div>';
    box.innerHTML = ownerLine + (ms.length ? ms.map(teamRow).join('') :
      '<div class="row dim"><span>لسه مفيش أعضاء. ضيف أول واحد تحت.</span><span></span></div>');

    Array.prototype.forEach.call(box.querySelectorAll('button[data-act]'), function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-id');
        if (b.getAttribute('data-act') === 'remove') removeMember(id);
        else rotateMember(id);
      });
    });
  }

  async function loadTeam() {
    try {
      renderTeam(await API.team());
    } catch (e) {
      if ($('team-msg')) $('team-msg').textContent = e.message || 'مقدرتش أجيب الفريق.';
    }
  }

  function showMemberKey(key, msg) {
    if ($('team-key-val')) $('team-key-val').textContent = key || '';
    if ($('team-key-box')) $('team-key-box').hidden = false;
    if ($('team-key-msg')) $('team-key-msg').textContent = msg || 'انسخه وابعته للعضو — مش هيتعرض تاني.';
  }

  async function addMember() {
    var name = (($('member-name') && $('member-name').value) || '').trim();
    var role = $('member-role') ? $('member-role').value : 'employee';
    var department = $('member-dept') ? $('member-dept').value : '';
    var msg = $('team-msg');
    if (name.length < 2) { if (msg) msg.textContent = 'اكتب اسم العضو.'; return; }
    var btn = $('member-add');
    if (btn) { btn.disabled = true; btn.textContent = 'بيضيف…'; }
    try {
      var r = await API.addMember({ name: name, role: role, department: department });
      if ($('member-name')) $('member-name').value = '';
      showMemberKey(r.extKey, 'اتضاف ' + r.member.name + '. ده مفتاحه — انسخه وابعتهوله دلوقتي، مش هيتعرض تاني.');
      renderTeam({ members: r.members, roles: r.roles,
        departments: (TEAM.data && TEAM.data.departments) || [''], owner: TEAM.data && TEAM.data.owner });
      if (msg) msg.textContent = '';
    } catch (e) {
      if (msg) msg.textContent = e.message || 'مقدرتش أضيف العضو.';
    } finally { if (btn) { btn.disabled = false; btn.textContent = 'ضيف عضو'; } }
  }

  async function rotateMember(id) {
    try {
      var r = await API.rotateMember(id);
      showMemberKey(r.extKey, 'مفتاح جديد لـ' + r.member.name + '. المفتاح القديم اتلغى.');
      if ($('team-msg')) $('team-msg').textContent = '';
      loadTeam();
    } catch (e) { if ($('team-msg')) $('team-msg').textContent = e.message || 'مقدرتش أجدد المفتاح.'; }
  }

  async function removeMember(id) {
    var m = ((TEAM.data && TEAM.data.members) || []).filter(function (x) { return x.id === id; })[0];
    if (!confirm('تشيل ' + (m ? m.name : 'العضو') + '؟ مفتاحه هيبطل من أول فحص بعده.')) return;
    try {
      await API.delMember(id);
      if ($('team-key-box')) $('team-key-box').hidden = true;
      if ($('team-msg')) $('team-msg').textContent = 'العضو اتشال ومفتاحه اتلغى.';
      loadTeam();
    } catch (e) { if ($('team-msg')) $('team-msg').textContent = e.message || 'مقدرتش أشيل العضو.'; }
  }

  function initTeam() {
    if ($('member-add')) $('member-add').addEventListener('click', addMember);
    if ($('team-key-copy')) $('team-key-copy').addEventListener('click', function () {
      var v = $('team-key-val');
      if (!v) return;
      try { navigator.clipboard.writeText(v.textContent); if ($('team-key-msg')) $('team-key-msg').textContent = 'اتنسخ.'; } catch (e) {}
    });
  }

  /* ==================== مفتاح الإضافة ==================== */
  function renderExtKey(set, at) {
    var st = $('ext-key-state');
    if (st) st.textContent = set ? ('المفتاح شغال' + (at ? ' — اتولد ' + fmtWhen(at) : '') + '. أي توليد جديد بيلغي القديم.') : 'مفيش مفتاح — الفحص من الإضافة بيظهر على الجهاز بس، مش في السجل.';
    var off = $('ext-key-off');
    if (off) off.disabled = !set;
  }

  function initExtKey() {
    var nb = $('ext-key-new');
    if (nb) nb.addEventListener('click', async function () {
      nb.disabled = true;
      try {
        var r = await API.patchMe({ extKey: true });
        var box = $('ext-key-box'), val = $('ext-key-val');
        if (val) val.textContent = r.extKey || '';
        if (box) box.hidden = false;
        if ($('ext-key-msg')) $('ext-key-msg').textContent = 'انسخه دلوقتي — مش هيتعرض تاني. حطه في الإضافة: أيقونة الإضافة ← «مفتاح الحساب» ← احفظ.';
        renderExtKey(!!r.extKey, new Date().toISOString());
      } catch (e) {
        if ($('ext-key-msg')) $('ext-key-msg').textContent = e.message || 'مقدرتش أولّد مفتاح.';
      } finally { nb.disabled = false; }
    });
    var cp = $('ext-key-copy');
    if (cp) cp.addEventListener('click', function () {
      var v = $('ext-key-val');
      if (!v) return;
      try { navigator.clipboard.writeText(v.textContent); if ($('ext-key-msg')) $('ext-key-msg').textContent = 'اتنسخ.'; } catch (e) {}
    });
    var off = $('ext-key-off');
    if (off) off.addEventListener('click', async function () {
      try {
        await API.patchMe({ extKey: false });
        var box = $('ext-key-box'); if (box) box.hidden = true;
        if ($('ext-key-msg')) $('ext-key-msg').textContent = 'المفتاح اتلغى. أي إضافة كانت بتبعت بيه بقت مرفوضة.';
        renderExtKey(false, null);
      } catch (e) { if ($('ext-key-msg')) $('ext-key-msg').textContent = e.message; }
    });
  }

  async function downloadBrain() {
    var note = $('brain-note');
    if (note) note.textContent = 'بنجهز الملف…';
    try {
      var res = await API.brain(state.actorId);
      if (!res.ok) throw new Error('التصدير فشل.');
      var blob = await res.blob();
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'own-intelligence-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      if (note) note.textContent = 'اتنزل. الملف فيه اللي اتعلمته انت بس.';
    } catch (e) {
      if (note) note.textContent = e.message;
    }
  }

  function initStart() {
    if ($('start-scan')) $('start-scan').addEventListener('click', function () { showTab('scan'); });
    if ($('start-space')) $('start-space').addEventListener('click', function () { showTab('space'); });
    if ($('start-agent')) $('start-agent').addEventListener('click', function () { showTab('agent'); });
    if ($('start-talk')) $('start-talk').addEventListener('click', function () {
      showTab('agent');
      setTimeout(function () {
        var i = $('agent-input'); if (i) i.focus();
        var m = $('agent-mic'); if (m) m.click();
      }, 120);
    });
    initVoiceOn('agent-mic', 'agent-input', 'agent-voice-note', function () {
      var f = $('agent-form'); if (f) f.requestSubmit();
    }, 'بالصوت');
  }



  function modelOn() { return !!(state.model && state.model.connected); }
  function modelConsented() { return !!(state.model && state.model.consent); }
  function medicalSector() { return !!(state.user && ['clinic', 'lab', 'law'].indexOf(state.user.sector) >= 0); }

  function renderModelState() {
    var on = modelOn();
    var chip = $('agent-state');
    if (chip) {
      chip.classList.toggle('on', on && modelConsented());
      var txt = $('agent-state-text');
      if (txt) txt.textContent = !on ? 'الموديل مش متوصل' : (modelConsented() ? 'الموديل متوصل' : 'الموديل متوصل — محتاج موافقة');
    }
    var box = $('model-consent');
    if (box) box.hidden = !(on && !modelConsented());
    var opt = $('model-optin');
    if (opt) opt.hidden = !(on && modelConsented() && medicalSector() && !(state.model && state.model.optIn));
    var note = $('start-model-note');
    if (note) note.textContent = on
      ? 'الموديل متوصل بمفتاح مجاني: شروطه ممكن تسمح للمزوّد باستخدام البيانات في التدريب. الردود بتتعدّ، وباقي المنتج بلا حدود.'
      : 'دلوقتي مفيش موديل متوصل، فمفيش أي بيانات بتخرج من الحساب.';
    var spaceNote = $('space-model-note');
    if (spaceNote) spaceNote.textContent = on
      ? 'الإجابة بتتبني من جمل مستنداتك، والموديل بيصيغها. سؤالك والإجابة بيتسجلوا في طبقة التسجيل باسم الشخص اللي مختار فوق.'
      : 'الإجابة بتتبني من جمل مستنداتك نفسها — مفيش موديل متوصل في النسخة دي، ومفيش تحكم في جهازك.';
  }

  /* ==================== الوكيل: امتلك ذكاءك ==================== */
  var agentHistory = [], agentBusy = false, agentSeeded = false;

  function planOf() { return state.plan || {}; }
  function renderPlanMini() {
    var p = planOf();
    if ($('rail-plan')) $('rail-plan').textContent = p.limit ? ('رصيد الموديل: ' + p.remaining + ' من ' + p.limit) : 'رصيد الموديل: —';
    if ($('agent-left')) $('agent-left').textContent = p.limit ? p.remaining : '—';
    if ($('agent-limit')) $('agent-limit').textContent = p.limit ? p.limit : '—';
  }

  function agentEmptyHtml() {
    var sugg = ['لخّص مستنداتي في ٥ نقط', 'إيه الناقص في مستند قبل ما أبعته؟', 'اكتب لي إيميل قصير لعميل', 'رتّب أولويات شغلي النهاردة'];
    return '<div class="agent-empty">' +
      '<div class="eyebrow">وكيلك</div>' +
      '<h3>اطلب أي حاجة — مش أسئلة جاهزة.</h3>' +
      '<p>اكتب طلبك بالعربي زي ما بتحكي لحد. الوكيل بيستخدم مستنداتك وسجلك، وكل طلب بيتسجل في طبقة التسجيل باسمك.</p>' +
      '<div class="agent-sugg">' + sugg.map(function (s) { return '<button type="button" data-sugg="' + esc(s) + '">' + esc(s) + '</button>'; }).join('') + '</div>' +
      '</div>';
  }

  function agentScroll() { var l = $('agent-log'); if (l) l.scrollTop = l.scrollHeight; }

  function agentPushUser(text) {
    var log = $('agent-log'); if (!log) return;
    var e = log.querySelector('.agent-empty'); if (e) e.remove();
    var d = document.createElement('div');
    d.className = 'msg-user'; d.textContent = text; log.appendChild(d); agentScroll();
  }

  function agentPushReply(html, actions) {
    var log = $('agent-log'); if (!log) return null;
    var d = document.createElement('div');
    d.className = 'msg-agent';
    d.innerHTML = '<div class="who-line">الوكيل</div><div class="body">' + html + '</div>' +
      (actions && actions.length ? '<div class="msg-actions">' + actions.map(function (a, i) { return '<button type="button" data-act="' + i + '">' + esc(a.label) + '</button>'; }).join('') + '</div>' : '');
    log.appendChild(d); agentScroll();
    if (actions && actions.length) {
      Array.prototype.forEach.call(d.querySelectorAll('[data-act]'), function (b) {
        b.addEventListener('click', function () { var a = actions[+b.getAttribute('data-act')]; if (a && a.run) a.run(); });
      });
    }
    return d;
  }

  function renderAgent() {
    var log = $('agent-log'); if (!log) return;
    if (!agentSeeded) { log.innerHTML = agentEmptyHtml(); agentSeeded = true; }
    Array.prototype.forEach.call(log.querySelectorAll('[data-sugg]'), function (b) {
      if (b.dataset.bound) return; b.dataset.bound = '1';
      b.addEventListener('click', function () { agentAsk(b.getAttribute('data-sugg')); });
    });
    renderPlanMini();
    renderModelState();
  }

  async function agentAsk(q, previewOk) {
    q = String(q || '').replace(/\s+/g, ' ').trim();
    if (!q || agentBusy) return;
    agentBusy = true;
    var sendBtn = $('agent-send'); if (sendBtn) sendBtn.disabled = true;
    if (!previewOk) {
      agentPushUser(q);
      agentHistory.push({ role: 'user', text: q });
    }
    var holder = agentPushReply('<span class="msg-note">بيبعت…</span>');
    try {
      var d = await API.ask({ mode: 'agent', q: q, actorId: state.actorId, history: agentHistory.slice(-8), previewOk: !!previewOk, first: agentHistory.length <= 1 });
      if (d.plan) { state.plan = d.plan; renderPlanMini(); }
      if (typeof d.connected === 'boolean') { state.model = { connected: d.connected }; renderModelState(); }
      var body;
      if (d.preview) {
        var pbody = holder.querySelector('.body');
        pbody.innerHTML = (d.removed > 0
          ? '<b>رسالتك فيها حاجة هتتعمى قبل ما تتبعت.</b><br>ده اللي هيوصل للموديل بالظبط:<div class="preview-body"></div>'
          : '<b>هيتبعت للموديل زي ما هي — الكاشف ملقاش حاجة تتعمى.</b><br>راجعها قبل الإرسال:<div class="preview-body"></div>');
        pbody.querySelector('.preview-body').textContent = d.safe || '';
        var pa = document.createElement('div'); pa.className = 'msg-actions';
        var sendNow = document.createElement('button');
        sendNow.type = 'button'; sendNow.textContent = 'ابعت كده';
        sendNow.addEventListener('click', function () { agentAsk(q, true); });
        var backNow = document.createElement('button');
        backNow.type = 'button'; backNow.textContent = 'رجّعني';
        backNow.addEventListener('click', function () { pbody.innerHTML = 'مفيش حاجة اتبعتت للموديل. عدّل رسالتك وابعت تاني.'; });
        pa.appendChild(sendNow); pa.appendChild(backNow); holder.appendChild(pa);
        agentBusy = false; if (sendBtn) sendBtn.disabled = false;
        return;
      }
      if (d.blocked === 'no_consent') {
        holder.querySelector('.body').innerHTML = '<b>محتاج موافقتك قبل أول نداء موديل.</b><br>' +
          'المقاطع والرسائل بتتبعت لموديل Gemini من جوجل على الطبقة المجانية، وشروطها بتسمح باستخدام المحتوى لتحسين منتجاتهم ومراجعة بشرية. ' +
          'بيانات عملاء حقيقية ممنوعة على الطبقة المجانية — ده شرط جوجل نفسه. وكل حاجة بتتبعت بتتعمى الأول.';
        var b2 = document.createElement('div'); b2.className = 'msg-actions';
        var okBtn = document.createElement('button');
        okBtn.type = 'button'; okBtn.textContent = 'أوافق وأكمل';
        okBtn.addEventListener('click', function () {
          grantConsent({ modelConsent: true }, function () { agentAsk(q); });
        });
        b2.appendChild(okBtn); holder.appendChild(b2);
      } else if (d.blocked === 'sector_extractive') {
        holder.querySelector('.body').innerHTML = '<b>القطاع ده استخراجي افتراضيًا.</b><br>مستندات العيادة/المعمل مش بتروح لموديل إلا لو انت فعّلته. تقدر تفعّله من تبويب المساحة.';
      } else if (!d.connected) {
        body = '<b>الموديل مش متوصل.</b>\n' +
          'الوكيل مبني بالكامل ومستني مفتاح موديل — من غير مفتاح مفيش رد، ومش هخترع رد وأقولك إنه شغل.\n' +
          'الطلب اتسجل في سجلك، ومفيش أي حاجة اتبعتت لمزوّد خارجي.';
        holder.querySelector('.body').textContent = '';
        holder.querySelector('.body').innerHTML = body.replace(/\n/g, '<br>');
        var acts = [
          { label: 'اسأل مستنداتك (شغال من غير موديل)', run: function () { showTab('space'); } },
          { label: 'افحص ملف', run: function () { showTab('scan'); } }
        ];
        var box = document.createElement('div'); box.className = 'msg-actions';
        acts.forEach(function (a) { var b = document.createElement('button'); b.type = 'button'; b.textContent = a.label; b.addEventListener('click', a.run); box.appendChild(b); });
        holder.appendChild(box);
      } else if (d.limitReached) {
        holder.querySelector('.body').innerHTML = '<b>رصيد ردود الموديل خلص الشهر ده.</b><br>' + esc(d.message || '') + '<br>باقي المنتج شغال عادي: الفحص والبحث في المستندات والتصدير بلا حدود.';
      } else {
        var clean = String(d.text || '').replace(/\*\*/g, '').replace(/^#+\s*/gm, '').replace(/^[-*]\s+/gm, '· ');
        holder.querySelector('.body').textContent = clean || '(رد فاضي)';
        if (d.used) { state.plan = d.plan || state.plan; renderPlanMini(); }
        agentHistory.push({ role: 'agent', text: d.text || '' });
      }
    } catch (e) {
      holder.querySelector('.body').innerHTML = '<b>حصلت مشكلة.</b><br>' + esc(e.message || 'جرّب تاني.');
    }
    agentBusy = false;
    if (sendBtn) sendBtn.disabled = false;
    agentScroll();
  }

  /* شاشة التجديد: بتقول بصراحة إيه اللي موقوف وإيه اللي لسه شغال */
  /* شاشة التجديد: طبقة فوق الصفحة كلها — بتقول بصراحة إيه اللي موقوف وإيه اللي لسه شغال */
  function showRenew() {
    var sub = state.subscription || {};
    var old = document.getElementById('renew-layer');
    if (old) old.remove();
    if (!document.getElementById('renew-style')) {
      var st = document.createElement('style');
      st.id = 'renew-style';
      st.textContent = [
        '#renew-layer{position:fixed;inset:0;z-index:9999;background:var(--paper,#F7F2E7);overflow:auto;padding:40px 20px;font-family:inherit;display:flex;justify-content:center}',
        '#renew-layer .renew-card{width:100%;max-width:560px;margin:auto;background:var(--surface,#FBF7EE);border:1px solid var(--line,#E4DCCB);border-radius:118px 118px 12px 12px;padding:46px 34px 26px;position:relative}',
        '#renew-layer h1{font-family:var(--serif,Georgia,serif);font-size:34px;line-height:1.2;font-weight:400;color:var(--ink,#1B1917);margin:0 0 12px;letter-spacing:0;text-align:center}',
        '#renew-layer p{margin:0 0 12px}',
        '#renew-layer .renew-lead{font-size:14.5px;line-height:1.9;color:var(--ink-2,#3A342C)}',
        '#renew-layer .renew-lead b{color:var(--ink,#1B1917);font-weight:600}',
        '#renew-layer .renew-note{font-size:13.5px;line-height:1.9;color:var(--muted,#6B6357)}',
        '#renew-layer .renew-note b{color:var(--ink-2,#3A342C);font-weight:600}',
        '#renew-layer .renew-date{font-size:12.5px;line-height:1.8;color:var(--faint,#9A9182);margin:0;padding-block-start:12px;border-block-start:1px solid var(--line-2,#EFE7D7)}',
        '#renew-layer .renew-split{display:grid;grid-template-columns:1fr 1fr;gap:0;margin:16px 0 4px;border:1px solid var(--line,#E4DCCB);border-radius:10px;overflow:hidden}',
        '#renew-layer .renew-split > div{padding:11px 14px;border-inline-start:1px solid var(--line-2,#EFE7D7)}',
        '#renew-layer .renew-split > div:first-child{border-inline-start:0}',
        '#renew-layer .renew-k{display:block;font-size:10.5px;color:var(--faint,#9A9182);margin-bottom:2px}',
        '#renew-layer .renew-split b{font-size:12.5px;color:var(--ink,#1B1917);font-weight:500;line-height:1.6}',
        '#renew-layer .renew-paid{font-size:12.5px;color:var(--muted,#6B6357);margin:10px 0 0}',
        '#renew-layer .renew-meta{font-size:12px;line-height:1.85;color:var(--muted,#6B6357);text-align:center;margin:0 0 14px}',
        '#renew-layer .renew-actions{margin-block-start:16px;display:flex;gap:10px;justify-content:center}',
        '@media (max-width:520px){#renew-layer{padding:16px 12px}#renew-layer .renew-card{padding:34px 20px 20px;border-radius:96px 96px 12px 12px}#renew-layer h1{font-size:26px}}'
      ].join('');
      document.head.appendChild(st);
    }
    var box = document.createElement('div');
    box.id = 'renew-layer';
    box.setAttribute('dir', 'rtl');
    var stateTxt = sub.state === 'cancelled' ? 'الاشتراك موقوف.' : (sub.state === 'expired' ? 'التجربة خلصت.' : 'الحساب موقوف.');
    var who = (state.user && ((state.user.officeName || '').trim() || (state.user.name || '').trim() || (state.user.email || '').trim())) || '';
    var planTxt = (state.plan && state.plan.plan === 'paid') ? 'مدفوعة' : 'مجانية';
    var metaTxt = (who ? who + ' · ' : '') + 'الخطة ' + planTxt;
    box.innerHTML = '<div class="renew-card">' +
      '<h1>المساحة موقوفة</h1>' +
      '<p class="renew-meta">' + esc(metaTxt) + '</p>' +
      '<p class="renew-lead"><b>' + esc(stateTxt) + '</b> مساحة المكتب وسجله وتصديره موقوفين لحد التجديد.</p>' +
      '<p class="renew-note">الفحص على جهازك <b>لسه شغال زي ما هو</b> — ده مجاني دايمًا ومش بيتقفل مع الاشتراك. اللي بيتقفل هو سجل المكتب ومساحته وخدمته.</p>' +
      '<div class="renew-split">' +
        '<div><span class="renew-k">بيفضل شغال</span><b>الفحص على جهازك</b></div>' +
        '<div><span class="renew-k">بيقف</span><b>مساحة المكتب · السجل · التصدير</b></div>' +
      '</div>' +
      (sub.trialEnd ? '<p class="renew-date">التجربة كانت بتنتهي: ' + esc(fmtDate(sub.trialEnd)) + '</p>' : '') +
      (sub.paidTotal ? '<p class="renew-paid">مدفوع مسجل: ' + esc(sub.paidTotal) + ' ج' + (sub.paidUntil ? ' · آخره ' + esc(fmtDate(sub.paidUntil)) : '') + '</p>' : '') +
      '<div class="renew-actions"><button class="btn ghost sm" id="renew-out" type="button">خروج</button></div>' +
      '</div>';
    document.body.appendChild(box);
    var out = document.getElementById('renew-out');
    if (out) out.addEventListener('click', function () { localStorage.removeItem(TOKEN_KEY); location.reload(); });
  }

  function initAgent() {
    var form = $('agent-form'), input = $('agent-input');
    if (!form || !input) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var q = input.value; input.value = ''; input.style.height = 'auto';
      agentAsk(q);
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true })); }
    });
    input.addEventListener('input', function () {
      input.style.height = 'auto';
      input.style.height = Math.min(120, input.scrollHeight) + 'px';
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
    initAuth(); initTabs(); initScan(); initAccount(); initTeam(); initSpace(); initExtKey(); initKnowledge(); initStart(); initAgent(); initConsent();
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
      state.plan = r.plan || null;
      state.model = r.model || null;
      state.subscription = r.subscription || null;
      if (state.subscription && state.subscription.blocked) { showRenew(); return; }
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
