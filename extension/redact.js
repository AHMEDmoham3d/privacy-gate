/* تعمية المقاطع قبل ما تروح للموديل.
   نفس محرّك الكشف اللي في المنتج (engine.js) — مش كاشف تاني:
   بنشغّل analyze() على المقطع، وبنستبدل كل قيمة اتكشفت برمز نوعها.
   القاعدة: الموديل يشوف النسخة المستبدلة بس. */

/* نسخة الإضافة: نفس منطق lib/redact.js بالحرف، بس بتشتغل في الصفحة على الجهاز. */
(function () {
'use strict';
var E = window.PGEngine;

function token(type) {
  const t = E && E.TYPES && E.TYPES[type];
  return '[' + ((t && t.label) || 'محجوب') + ']';
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* بيرجع { text, removed, types } — text هو النسخة الآمنة للإرسال.
   الاستبدال بالموضع (start/end) مش بالقيمة: القيمة لو اتكررت في مكان تاني
   مااتلمسش، والقيمة المقتطعة (زي «الموك» من «الموكّل») مااتمسحش من نص كلمة. */
function redact(text, sector) {
  const src = String(text == null ? '' : text);
  if (!src.trim() || !E || typeof E.analyze !== 'function') return { text: src, removed: 0, types: [] };
  let report = null;
  try {
    report = E.analyze({ sector: sector || 'general', files: [{ name: 'passage.txt', text: src }] });
  } catch (e) {
    return { text: src, removed: 0, types: [] };
  }
  const AR = /[\u0621-\u064A]/;
  const hits = (report && report.hits ? report.hits : []).filter(function (h) {
    if (!h || typeof h.start !== 'number' || typeof h.end !== 'number') return false;
    if (h.end <= h.start || h.start < 0 || h.end > src.length) return false;
    var vlen = String(h.value || '').trim().length;
    if (vlen < (h.type === 'person_name' ? 3 : 4)) return false;
    return true;
  });
  /* حدود الكلمة: لو الـhit واقف في نص كلمة، نوسّعه لحد آخر الكلمة */
  const ROLE_WORD = /^(المستأجر|المستأجرة|المؤجر|المؤجرة|المالك|المالكة|الموكل|الموكّل|الموكلة|العميل|العميلة|المريض|المريضة|الطرف|الأول|الاول|الثاني|التاني|السيد|السيدة|الأستاذ|الأستاذة|الدكتور|الدكتورة|المهندس|المهندسة|البائع|المشتري|المتعاقد|الكفيل|الضامن|الشاهد|الوارث|الوريث|الوصي|المتهم|المدعي|المدعية|الشاكي|الموقّع|الطالب|الطالبة|الزوج|الزوجة|المدير|المسؤول|باسم|الممثل|القانوني|منه|عليه|ولي|الأمر)$/;
  hits.forEach(function (h) {
    while (h.start > 0 && AR.test(src[h.start - 1])) h.start -= 1;
    while (h.end < src.length && AR.test(src[h.end])) h.end += 1;
  });
  hits.sort(function (a, b) {
    return a.start - b.start || (b.end - b.start) - (a.end - a.start);
  });
  /* لو الـhit في الحقيقة هو صفة الدور نفسها («الموكّل») مش اسم، يتساب */
  const keep = hits.filter(function (h) {
    const span = src.slice(h.start, h.end).trim();
    if (ROLE_WORD.test(span)) return false;
    return String(span).length >= (h.type === 'person_name' ? 3 : 4);
  });
  const types = new Set();
  let out = '', cursor = 0, removed = 0;
  keep.forEach(function (h) {
    if (h.start < cursor) return;             /* جوه استبدال سابق — الأطول كسب */
    out += src.slice(cursor, h.start) + token(h.type);
    cursor = h.end;
    removed += 1;
    types.add(h.type);
  });
  out += src.slice(cursor);
  return { text: out, removed: removed, types: Array.from(types) };
}

/* دفعة مقاطع: كل مقطع بيتعمى لوحده، وبيرجع نفس الشكل اللي الموديل بياخده. */
function redactPassages(passages, sector) {
  const types = new Set();
  let removed = 0;
  const out = (Array.isArray(passages) ? passages : []).map(function (p) {
    const r = redact(p.text, sector);
    removed += r.removed;
    r.types.forEach(function (t) { types.add(t); });
    return { docName: p.docName, chunk: p.chunk, text: r.text };
  });
  return { passages: out, removed: removed, types: Array.from(types) };
}

window.PGRedact = { redact: redact, redactPassages: redactPassages };
})();
