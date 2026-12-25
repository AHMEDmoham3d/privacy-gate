/* بوابة الخصوصية — الواجهة. كل حاجة في المتصفح: مفيش fetch ولا تحليلات ولا تخزين خارج الجهاز. */
(function () {
  'use strict';
  var E = window.PGEngine;
  var S = window.PG_SAMPLES || {};
  var BASELINE_KEY = 'pg.baseline.v1';

  var state = { sector: 'hospital', files: [], result: null, reveal: false, sample: false };

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  var MONTHS_AR = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  function fmtDate(iso) {
    if (!iso) return 'تاريخ غير معروف';
    var p = iso.split('-');
    return (+p[2]) + ' ' + MONTHS_AR[(+p[1]) - 1] + ' ' + p[0];
  }
  function fmtShort(iso) {
    if (!iso) return '—';
    var p = iso.split('-');
    return p[2] + '/' + p[1];
  }

  /* ---------- القطاعات ---------- */
  var SECTOR_ORDER = ['hospital','bank','law','accounting','school','general'];
  function renderSectors() {
    var box = $('sector-chips');
    box.innerHTML = SECTOR_ORDER.map(function (id) {
      var s = E.SECTORS[id];
      return '<button class="chip" data-sector="' + id + '" aria-pressed="' + (id === state.sector) + '">' + esc(s.name) + '</button>';
    }).join('');
    box.querySelectorAll('.chip').forEach(function (b) {
      b.addEventListener('click', function () {
        state.sector = b.getAttribute('data-sector');
        renderSectors();
      });
    });
    var tpl = E.SECTORS[state.sector];
    $('sector-hint').textContent = tpl.why;
  }

  /* ---------- الملفات ---------- */
  function addFile(name, text) {
    state.files.push({ name: name, text: text });
    state.sample = false;
    renderFiles();
    syncRun();
  }
  function renderFiles() {
    var box = $('file-list');
    if (!state.files.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = state.files.map(function (f, i) {
      var kb = Math.max(1, Math.round(f.text.length / 1024));
      return '<span class="fitem">' + esc(f.name) + ' · ' + kb + ' ك.ب' +
             '<button data-i="' + i + '" aria-label="شيل">×</button></span>';
    }).join('');
    box.querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.files.splice(+b.getAttribute('data-i'), 1);
        renderFiles(); syncRun();
      });
    });
  }
  function syncRun() {
    var paste = $('paste-box').value.trim();
    $('run').disabled = !(state.files.length || paste.length > 20);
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
    if (/\.(xls|pdf|docx|zip|rar)$/i.test(name)) {
      alert('الملف "' + name + '" مش نص مقروء. لو Excel قديم (.xls) احفظه .xlsx أو CSV، أو افتحه وانسخ النص.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      alert('الملف "' + name + '" كبير (' + Math.round(file.size / 1048576) + ' م.ب). قسّمه لأجزاء أصغر.');
      return;
    }
    try {
      var buf = await file.arrayBuffer();
      var text, label = name;
      if (/\.xlsx$/i.test(name)) {
        var res = await window.PGXlsx.toCsv(buf);
        text = res.csv;
        label = name + ' (شيت ' + res.rows + ' صف)';
      } else {
        text = decodeText(buf);
      }
      addFile(label, text);
    } catch (e) {
      alert('مقدرتش أقرا الملف "' + name + '": ' + (e && e.message ? e.message : e));
    }
  }

  function readFiles(list) {
    Array.prototype.forEach.call(list, function (file) { handleFile(file); });
  }

  /* ---------- تشغيل الفحص ---------- */
  function run() {
    var files = state.files.slice();
    var paste = $('paste-box').value.trim();
    if (paste.length > 20) files.push({ name: 'النص الملصوق', text: paste });
    if (!files.length) return;
    state.result = E.analyze({ files: files, sector: state.sector });
    state.files = files;
    renderFiles();
    renderReport();
    $('step-upload').hidden = true;
    $('step-report').hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------- التقرير ---------- */
  var LEVEL_TXT = { none: 'مفيش حاجة ظاهرة', low: 'منخفض', medium: 'متوسط', high: 'عالي', critical: 'خطر عالي جدًا' };

  function textOf(sourceName) {
    var f = state.files.filter(function (x) { return x.name === sourceName; })[0];
    return f ? f.text : '';
  }
  function snippetFor(h) {
    var t = textOf(h.source);
    if (!t) return '';
    var a = Math.max(0, h.start - 70), b = Math.min(t.length, h.end + 70);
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

  var FIXES = {
    national_id: ['الرقم القومي مش لازم يتنقل أبدًا في شات أو إيميل. بدّله بكود داخلي للمريض/العميل، والملف الأصلي يفضل في النظام المحمي.',
                  'لو لازم يتبعت للجهة الرسمية، يتبعت من خلال قناة معتمدة مش واتساب، وبموافقة صاحب البيانات.'],
    mobile: ['الموبايل بدّله برقم مؤقت أو كود، إلا لو الغرض فعلًا الاتصال بيه.'],
    landline: ['الأرقام الأرضية الداخلية مفيهاش مشكلة، بس رقم العميل الأرضي بيتعرّف على مكانه.'],
    iban: ['رقم الحساب يتبعت من النظام البنكي نفسه، مش من شات. أي حساب جديد يتأكد من رقمين مختلفين قبل التحويل.'],
    card: ['بيانات البطاقة ممنوعة تمامًا في أي نص. لو اتكتبت، اعتبرها محروقة واطلب بطاقة جديدة.'],
    email: ['الإيميل لوحده أقل خطر، بس مع الاسم أو الرقم بيكمل الصورة.'],
    address: ['العنوان مش محتاج يبقى في الشات. لو محتاجه للتنفيذ، حطه في النظام بس.'],
    commercial_register: ['السجل التجاري بيخص الشركة، مش الشخص — بس مع بيانات العميل بيفتح ملفه.'],
    tax_card: ['البطاقة الضريبية زي السجل: بيخص الشركة، وبيتحفظ في ملف العميل مش في محادثة.'],
    sensitive: ['المحتوى الحساس (تشخيص، مبلغ، قضية) هو الخطر الحقيقي. الرقم ممكن يتغير، التشخيص بيفضل مع صاحبه طول عمره.']
  };
  var SECTOR_LEAD = {
    hospital: 'أخطر تركيبة في المستشفى: الرقم القومي + التشخيص في نفس الرسالة. ده مش رقم لوحده، ده ملف صحي باسم صاحبه.',
    bank: 'في البنك الخطر في الرقم القومي + الحساب أو الرصيد. لو الاتنين في نفس الرسالة، دي بيانات مالية كاملة.',
    law: 'في المحاماة اسم القضية والطرفين سريين زي الرقم القومي بالظبط — السر المهني بيتحط على المحك.',
    accounting: 'في المحاسبة السجل التجاري والبطاقة الضريبية بيفتحوا ملف الشركة كله، والإيميل غالبًا بيبقى ناقله.',
    school: 'درجات الطالب أو غيابه مع اسمه أو رقم ولي أمره = بيانات طفل، ودي أشد حساسية من بيانات الكبار.',
    general: 'أي رقم قومي أو حساب أو عنوان بيعرّف على شخص بعينه. لما يخرج في رسالة، صعب ترجعه.'
  };

  function renderReport() {
    var r = state.result;
    var tpl = E.SECTORS[r.sector];

    $('score-num').textContent = r.total;
    var periodTxt = r.period.from ? (fmtDate(r.period.from) + ' — ' + fmtDate(r.period.to)) : 'الفترة مش واضحة من الملف';
    $('report-meta').innerHTML = (state.sample ? '<b>عيّنة وهمية</b> · ' : '') + esc(tpl.name) + ' · ' + esc(periodTxt) + ' · ' +
      r.files.map(function (f) { return '<bdi>' + esc(f) + '</bdi>'; }).join(' + ');
    var subParts = [r.records + ' رسالة/سطر اتقروا'];
    if (r.identifiable) subParts.push(r.identifiable + ' عنصر بيعرّف على شخص');
    if (r.total - r.identifiable > 0) subParts.push((r.total - r.identifiable) + ' محتوى حساس');
    subParts.push(r.unknownPerson ? (r.unknownPerson + ' من غير مرسل معروف') : 'كلهم مرتبطين بمرسل معروف');
    $('score-sub').textContent = subParts.join(' · ');
    var lv = $('level');
    lv.textContent = LEVEL_TXT[r.level] || r.level;
    lv.className = 'level' + (r.level === 'low' ? ' low' : (r.level === 'medium' ? ' medium' : ''));

    $('risk-box').innerHTML = '<b>' + esc(tpl.risk) + '</b><br>' + esc(SECTOR_LEAD[r.sector]);

    /* الأنواع */
    var order = Object.keys(E.TYPES).filter(function (t) { return r.byType[t] && r.byType[t].total > 0; });
    order.sort(function (a, b) { return (r.byType[b].total) - (r.byType[a].total); });
    var max = Math.max.apply(null, order.map(function (t) { return r.byType[t].total; }).concat([1]));
    $('type-table').innerHTML = order.map(function (t) {
      var b = r.byType[t], meta = E.TYPES[t];
      var notes = [];
      if (b.full) notes.push(b.full + ' اتحقق منهم بالكامل');
      if (b.partial) notes.push(b.partial + ' تحقق جزئي');
      if (b.context) notes.push(b.context + ' من سياق الكلام');
      var crit = meta.risk === 'critical' ? ' crit' : '';
      return '<div class="trow">' +
        '<div class="tname"><i style="background:' + (meta.risk === 'critical' ? '#A3231C' : (meta.risk === 'high' ? '#3D4046' : '#A9A9A2')) + '"></i>' + esc(meta.label) + '</div>' +
        '<div class="tbar"><span class="' + crit + '" style="width:' + Math.round(b.total / max * 100) + '%"></span></div>' +
        '<div class="tcount">' + b.total + '</div>' +
        (notes.length ? '<div class="tnote">' + esc(notes.join(' · ')) + '</div>' : '') +
      '</div>';
    }).join('') || '<p class="fine">مفيش عناصر ظاهرة.</p>';

    /* الأشخاص */
    var people = Object.keys(r.byPerson).sort(function (a, b) { return r.byPerson[b].total - r.byPerson[a].total; });
    var pmax = Math.max.apply(null, people.map(function (p) { return r.byPerson[p].total; }).concat([1]));
    $('people').innerHTML = people.map(function (p) {
      var name = p === '__unknown__' ? 'المرسل غير معروف' : p;
      var n = r.byPerson[p].total;
      return '<div class="prow"><span>' + esc(name) + '</span><span class="n">' + n + '</span>' +
             '<span class="pb"><span style="width:' + Math.round(n / pmax * 100) + '%"></span></span></div>';
    }).join('');

    /* المصادر */
    var srcs = Object.keys(r.bySource);
    if (srcs.length > 1) {
      var smax = Math.max.apply(null, srcs.map(function (s) { return r.bySource[s]; }));
      $('sources-h').hidden = false;
      $('sources').hidden = false;
      $('sources').innerHTML = srcs.sort(function (x, y) { return r.bySource[y] - r.bySource[x]; }).map(function (s) {
        var n = r.bySource[s];
        return '<div class="prow"><span><bdi>' + esc(s) + '</bdi></span><span class="n">' + n + '</span>' +
               '<span class="pb"><span style="width:' + Math.round(n / smax * 100) + '%"></span></span></div>';
      }).join('');
    } else {
      $('sources-h').hidden = true;
      $('sources').hidden = true;
    }

    /* الأيام */
    var days = r.days.slice();
    if (r.unknownDate) days.push('__unknown__');
    var dmax = Math.max.apply(null, days.map(function (d) { return r.byDay[d]; }).concat([1]));
    $('days').innerHTML = '<div class="days-chart">' + days.map(function (d) {
      var n = r.byDay[d] || 0;
      return '<div class="dcol" title="' + (d === '__unknown__' ? 'تاريخ غير معروف' : fmtDate(d)) + ': ' + n + '">' +
        '<b>' + n + '</b>' +
        '<div class="bar" style="height:' + Math.max(3, Math.round(n / dmax * 70)) + 'px"></div>' +
        '<small>' + (d === '__unknown__' ? '؟' : fmtShort(d)) + '</small></div>';
    }).join('') + '</div>' +
    (r.unknownDate ? '<p class="fine">' + r.unknownDate + ' عنصر من غير تاريخ واضح في الملف — مش بنخمّن التاريخ.</p>' : '');

    /* التصحيح */
    var fixes = [];
    var seenType = {};
    order.forEach(function (t) {
      if (!FIXES[t] || seenType[t]) return;
      seenType[t] = 1;
      fixes.push('<div class="fix"><b>' + esc(E.TYPES[t].label) + ' — ' + r.byType[t].total + '</b>' + esc(FIXES[t][0]) +
                 (FIXES[t][1] ? ' ' + esc(FIXES[t][1]) : '') + '</div>');
    });
    fixes.push('<div class="fix"><b>القاعدة اللي بتقفل الباب</b>بيانات التعريف (رقم قومي، حساب، عنوان) مبتخرجش في محادثة أبدًا. ' +
               'لو لازم تتبعت، تتبعت من النظام المعتمد وبموافقة صاحبها، والقناة تتسجل.</div>');
    $('fixes').innerHTML = fixes.join('');

    /* الأدلة */
    var shown = r.hits.slice(0, 60);
    $('hits-count').textContent = 'بنعرض ' + shown.length + ' من ' + r.hits.length + ' — مرتبة بالأخطر';
    $('hits').innerHTML = shown.map(function (h) {
      var meta = E.TYPES[h.type];
      var cls = meta.risk === 'critical' ? 'crit' : (meta.risk === 'high' ? 'warn' : '');
      var who = [];
      who.push(h.person || 'المرسل غير معروف');
      who.push(h.date ? fmtDate(h.date) : 'تاريخ غير معروف');
      if (r.files.length > 1) who.push(h.source);
      return '<div class="hit">' +
        '<div class="hit-top"><span class="tag ' + cls + '">' + esc(meta.label) + '</span>' +
        '<span class="val"><bdi>' + esc(state.reveal ? h.value : h.masked) + '</bdi></span>' +
        '<span class="who">' + esc(who.join(' · ')) + '</span></div>' +
        '<div class="snip">' + snippetFor(h) + '</div>' +
        (h.note ? '<div class="hit-note">' + esc(h.note) + '</div>' : '') +
      '</div>';
    }).join('');

    /* المنهجية */
    var rejTxt = '';
    if (r.rejected.length) {
      rejTxt = '<li>' + r.rejected.length + ' مجموعة ١٤ رقم اتشافت بس فشلت في التحقق (تاريخ أو محافظة أو خانة القرن غلط) — ' +
               'مش بنعدها رقم قومي، عشان منكدّبش عليك.</li>';
    }
    $('method-body').innerHTML = '<div class="method-body">' +
      '<ul>' +
      '<li><b>الرقم القومي:</b> ١٤ رقم، خانة القرن (٢ أو ٣)، تاريخ ميلاد حقيقي، كود محافظة من الـ٢٧ + ٨٨، وبعدها خانة تحقق حسابية. اللي بيعدّي كله بيتحسب «متحقق»، واللي البنية بتاعته صح وخانة التحقق مش متطابقة بيتحسب «تحقق جزئي» وبيتعرض منفصل.</li>' +
      '<li><b>خانة التحقق:</b> الطريقة المستخدمة (أوزان على الـ١٣ رقم، باقي القسمة على ١١) هي الطريقة الشائعة المتفق عليها بين المطوّرين — الجهة الرسمية مش ناشرة الخوارزمية. عشان كده أي اختلاف فيها بيتعلّم، مش بيشيل الرقم من العد.</li>' +
      '<li><b>الحساب البنكي:</b> EG + ٢٧ خانة، بيتحقق بمعيار mod 97 الدولي.</li>' +
      '<li><b>البطاقة:</b> ١٥/١٦/١٩ رقم + تحقق Luhn.</li>' +
      '<li><b>الموبايل:</b> 010/011/012/015 + ٨ أرقام، ومعاه صيغة +20 و0020.</li>' +
      '<li><b>الأرضي:</b> أكواد المحافظات المعروفة + طول الرقم الصح.</li>' +
      '<li><b>السجل التجاري والبطاقة الضريبية:</b> مالهمش خانة تحقق، فبيتعرفوا من الكلام اللي حواليهم بس — وده مكتوب جنب كل واحدة فيهم.</li>' +
      '<li><b>الأرقام العربية (٠١٢٣) والمسافات والشرطات:</b> بتتوحّد قبل الفحص، فالرقم اللي مكتوب «٢٩٨ ٠٤ ١٧…» بيتقري صح.</li>' +
      rejTxt +
      '</ul>' +
      '<div class="honest"><b>اللي التقرير ده مبيعملوش:</b> ' +
      'مش بيقول إن البيانات دي «اتسرّبت» — بيقول إنها <b>مكتوبة في مكان مش مأمّن</b>. ' +
      'مش بيعرف مين شافها ولا فين راحت. مش بيحكم قانونيًا ومش بديل عن محامي. ' +
      'لو المرسل مش واضح في الملف، بنكتب «المرسل غير معروف» — مش بنخمّن اسم حد. ' +
      'اتهام حد بالغلط أخطر من إننا نسيب حاجة.</div>' +
      '<div class="honest measure"><b>الأرقام المقيسة</b>' +
      '<p style="margin:6px 0">٢٤ ملف مُعلَّم (٢٥ حالة معروفة الإجابة) + ٨ حالات صعبة، ٧٩ عنصر متوقع في المجموع. الملفات موجودة في الريبو (ts-*.txt) والمقياس يتشغّل بـ <code dir="ltr">node ts-measure.mjs</code>.</p>' +
      '<table class="mtable"><thead><tr><th>النوع</th><th>اتعدّ صح</th><th>زيادة</th><th>ناقص</th><th>precision</th><th>recall</th></tr></thead><tbody>' +
      '<tr><td>رقم قومي</td><td>٢٩</td><td>٠</td><td>٠</td><td><bdi>100%</bdi></td><td><bdi>100%</bdi></td></tr>' +
      '<tr><td>موبايل</td><td>٢٠</td><td>٠</td><td>٠</td><td><bdi>100%</bdi></td><td><bdi>100%</bdi></td></tr>' +
      '<tr><td>أرضي</td><td>٥</td><td>٠</td><td>٠</td><td><bdi>100%</bdi></td><td><bdi>100%</bdi></td></tr>' +
      '<tr><td>حساب بنكي (IBAN)</td><td>٦</td><td>٠</td><td>٠</td><td><bdi>100%</bdi></td><td><bdi>100%</bdi></td></tr>' +
      '<tr><td>بطاقة</td><td>١</td><td>٠</td><td>٠</td><td><bdi>100%</bdi></td><td><bdi>100%</bdi></td></tr>' +
      '<tr><td>بريد إلكتروني</td><td>٦</td><td>٠</td><td>٠</td><td><bdi>100%</bdi></td><td><bdi>100%</bdi></td></tr>' +
      '<tr><td>عنوان سكن</td><td>٧</td><td>٠</td><td>٠</td><td><bdi>100%</bdi></td><td><bdi>100%</bdi></td></tr>' +
      '<tr><td>سجل تجاري</td><td>٣</td><td>٠</td><td>٠</td><td><bdi>100%</bdi></td><td><bdi>100%</bdi></td></tr>' +
      '<tr><td>بطاقة ضريبية</td><td>٢</td><td>٠</td><td>٠</td><td><bdi>100%</bdi></td><td><bdi>100%</bdi></td></tr>' +
      '</tbody></table>' +
      '<p style="margin:8px 0"><b>الرقم ده مش دليل على دقة على بيانات حقيقية.</b> المجموعة دي أنا اللي بنيتها، وكل حالة فيها معروف إجابتها مقدّمًا. ' +
      'اللي بتثبته إن القواعد بتعمل اللي بتقوله (مفيش رقم قومي مزيف بيتعدّ، ومفيش رقم حقيقي البنية بيترمي، والفاتورة النضيفة بتطلع صفر) — ' +
      'مش إنها دقيقة على تصدير حقيقي من مستشفى أو بنك. الدقة دي لسه متقاسة على بيانات واقعية.</p>' +
      '<p style="margin:8px 0"><b>حالات معروفة إنها بتفشل:</b> رقم قومي مقسوم على سطرين (بينفصل ومايتقراش)، أرقام بينها نقط (0101.234.5678) أو أقواس ((03) 555-1234)، ' +
      'أسماء أو عناوين من غير كلمة دالة، وملف Excel بيقرا الشيت الأول بس والتواريخ فيه بتطلع أرقام.</p>' +
      '<p style="margin:8px 0"><b>الصيغ المدعومة:</b> txt · csv · log · تصدير واتساب · xlsx (الشيت الأول) — بترميز UTF-8 أو Windows-1256.</p>' +
      '</div>' +
      '</div>';

    renderBaseline();
  }

  /* ---------- المقارنة ---------- */
  function loadBaseline() {
    try { return JSON.parse(localStorage.getItem(BASELINE_KEY) || 'null'); } catch (e) { return null; }
  }
  function renderBaseline() {
    var b = loadBaseline(), r = state.result, note = $('baseline-note');
    if (b && b.sector === r.sector) {
      var d = r.total - b.total;
      var sign = d === 0 ? 'زي ما هو' : (d < 0 ? ('أقل بـ ' + Math.abs(d)) : ('أكتر بـ ' + d));
      note.textContent = 'مقارنة بآخر فحص محفوظ (' + fmtDate(b.date) + '): كان ' + b.total + '، النهاردة ' + r.total + ' — ' + sign + '.';
    } else {
      note.textContent = 'النتيجة بتتحفظ على جهازك بس (مش على سيرفر) عشان تقدر تقارن الفترة الجاية.';
    }
  }
  function saveBaseline() {
    var r = state.result;
    var byType = {};
    Object.keys(r.byType).forEach(function (t) { if (r.byType[t].total) byType[t] = r.byType[t].total; });
    var data = { date: r.period.to || new Date().toISOString().slice(0, 10), sector: r.sector, total: r.total, byType: byType };
    try {
      localStorage.setItem(BASELINE_KEY, JSON.stringify(data));
      $('baseline-note').textContent = 'اتحفظت على جهازك. المرة الجاية هتشوف الفرق أوتوماتيك.';
    } catch (e) {
      $('baseline-note').textContent = 'المتصفح مش سامح بالتخزين المحلي، فالنتيجة مش هتتحفظ.';
    }
  }

  /* ---------- الربط ---------- */
  function init() {
    renderSectors();
    $('sector-hint').textContent = E.SECTORS[state.sector].why;

    $('drop').addEventListener('click', function () { $('file-input').click(); });
    $('drop').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('file-input').click(); } });
    $('file-input').addEventListener('change', function (e) { readFiles(e.target.files); e.target.value = ''; });
    ['dragenter','dragover'].forEach(function (ev) {
      $('drop').addEventListener(ev, function (e) { e.preventDefault(); $('drop').classList.add('hot'); });
    });
    ['dragleave','drop'].forEach(function (ev) {
      $('drop').addEventListener(ev, function (e) { e.preventDefault(); $('drop').classList.remove('hot'); });
    });
    $('drop').addEventListener('drop', function (e) {
      if (e.dataTransfer && e.dataTransfer.files) readFiles(e.dataTransfer.files);
    });
    $('paste-box').addEventListener('input', syncRun);
    $('run').addEventListener('click', run);
    $('back').addEventListener('click', function () {
      $('step-report').hidden = true;
      $('step-upload').hidden = false;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    $('reveal').addEventListener('change', function (e) {
      state.reveal = e.target.checked;
      if (state.result) renderReport();
    });
    $('save-baseline').addEventListener('click', saveBaseline);
    $('print').addEventListener('click', function () { window.print(); });

    document.querySelectorAll('[data-sample]').forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.getAttribute('data-sample');
        var s = S[key];
        if (!s) return;
        state.files = [{ name: s.name, text: s.text }];
        state.sample = true;
        state.sector = s.sector;
        renderSectors();
        renderFiles();
        syncRun();
        $('paste-box').value = '';
        run();
      });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
