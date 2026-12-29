/* سياسة التعمية — ملف واحد بيحمّله المتصفح والسيرفر.
   الكاشف (engine.js) هو اللي بيلاقي المواضع. الملف ده بيقرر إيه اللي بيتعمّى فعلًا،
   وبنفس الترتيب في الاتنين. أي شاشة بتقول للمستخدم رقم، لازم يكون الرقم ده هو
   نفس اللي السيرفر بيعمّيه — عشان كده القرار هنا مش في مكانين. */
(function (root) {
  var ROLE_WORD = /^(المستأجر|المستأجرة|المؤجر|المؤجرة|المالك|المالكة|الموكل|الموكّل|الموكلة|العميل|العميلة|المريض|المريضة|الطرف|الأول|الاول|الثاني|التاني|السيد|السيدة|الأستاذ|الأستاذة|الدكتور|الدكتورة|المهندس|المهندسة|البائع|المشتري|المتعاقد|الكفيل|الضامن|الشاهد|الوارث|الوريث|الوصي|المتهم|المدعي|المدعية|الشاكي|الموقّع|الطالب|الطالبة|الزوج|الزوجة|المدير|المسؤول|باسم|الممثل|القانوني|منه|عليه|ولي|الأمر)$/;
  var AR = /[\u0621-\u064A]/;

  function tokenFor(type, E) {
    var t = E && E.TYPES && E.TYPES[type];
    return '[' + ((t && t.label) || 'محجوب') + ']';
  }

  /* المواضع اللي هتتعمّى فعلًا — بعد شيل صفات الدور والقيم القصيرة، وبتوسيع حدود الكلمة. */
  function pickHits(src, hits) {
    var text = String(src == null ? '' : src);
    var list = (Array.isArray(hits) ? hits : []).filter(function (h) {
      if (!h || typeof h.start !== 'number' || typeof h.end !== 'number') return false;
      if (h.end <= h.start || h.start < 0 || h.end > text.length) return false;
      var vlen = String(h.value || '').trim().length;
      if (vlen < (h.type === 'person_name' ? 3 : 4)) return false;
      return true;
    }).map(function (h) { return { type: h.type, start: h.start, end: h.end, value: h.value }; });
    list.forEach(function (h) {
      while (h.start > 0 && AR.test(text[h.start - 1])) h.start -= 1;
      while (h.end < text.length && AR.test(text[h.end])) h.end += 1;
    });
    list.sort(function (a, b) { return a.start - b.start || (b.end - b.start) - (a.end - a.start); });
    var keep = [];
    var cursor = -1;
    list.forEach(function (h) {
      var span = text.slice(h.start, h.end).trim();
      if (ROLE_WORD.test(span)) return;
      if (String(span).length < (h.type === 'person_name' ? 3 : 4)) return;
      if (h.start < cursor) return; /* جوه استبدال سابق — الأطول كسب */
      cursor = h.end;
      keep.push(h);
    });
    return keep;
  }

  /* النص اللي بيتبعت فعلًا: نفس pickHits، ونفس الرموز. */
  function redactText(src, analyze, sector, E) {
    var text = String(src == null ? '' : src);
    if (!text.trim() || typeof analyze !== 'function') return { text: text, removed: 0, types: [] };
    var report = null;
    try { report = analyze({ sector: sector || 'general', files: [{ name: 'passage.txt', text: text }] }); }
    catch (e) { return { text: text, removed: 0, types: [] }; }
    var keep = pickHits(text, report && report.hits);
    var types = [];
    var out = '', cursor = 0;
    keep.forEach(function (h) {
      out += text.slice(cursor, h.start) + tokenFor(h.type, E);
      cursor = h.end;
      if (types.indexOf(h.type) < 0) types.push(h.type);
    });
    out += text.slice(cursor);
    return { text: out, removed: keep.length, types: types };
  }

  /* للشاشة: نعدّل تقرير الكاشف على نفس السياسة — عشان الرقم المعروض = الرقم اللي بيتعمّى. */
  function applyToReport(report, files, E) {
    if (!report || !Array.isArray(report.hits)) return report;
    var byName = {};
    (files || []).forEach(function (f) { byName[f.name] = String(f.text || ''); });
    var kept = [];
    var seen = {};
    report.hits.forEach(function (h, i) {
      var src = byName[h.source] != null ? byName[h.source] : (files && files.length === 1 ? String(files[0].text || '') : null);
      if (src == null) { kept.push(h); return; }        /* مفيش نص للمقارنة — بنسيبها زي ما هي */
      var key = (h.source || '') + ':' + h.start + ':' + h.end;
      if (seen[key]) return;
      var pick = pickHits(src, [h]);
      if (pick.length) { seen[key] = 1; kept.push(h); }
    });
    var total = kept.length;
    var identifiable = kept.filter(function (h) { return E && E.IDENTIFIABLE && E.IDENTIFIABLE.indexOf(h.type) >= 0; }).length;
    var byType = {};
    kept.forEach(function (h) {
      byType[h.type] = byType[h.type] || { total: 0 };
      byType[h.type].total++;
    });
    var out = {};
    Object.keys(report).forEach(function (k) { out[k] = report[k]; });
    out.hits = kept;
    out.total = total;
    out.identifiable = identifiable;
    out.byType = byType;
    return out;
  }

  var api = { pickHits: pickHits, redactText: redactText, applyToReport: applyToReport, tokenFor: tokenFor, ROLE_WORD: ROLE_WORD };
  root.PGRedact = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
