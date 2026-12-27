/* تعمية المقاطع قبل ما تروح للموديل.
   نفس محرّك الكشف اللي في المنتج (engine.js) — مش كاشف تاني:
   بنشغّل analyze() على المقطع، وبنستبدل كل قيمة اتكشفت برمز نوعها.
   القاعدة: الموديل يشوف النسخة المستبدلة بس. */

import '../engine.js';

const E = globalThis.PGEngine;

function token(type) {
  const t = E && E.TYPES && E.TYPES[type];
  return '[' + ((t && t.label) || 'محجوب') + ']';
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* بيرجع { text, removed, types } — text هو النسخة الآمنة للإرسال. */
export function redact(text, sector) {
  const src = String(text == null ? '' : text);
  if (!src.trim() || !E || typeof E.analyze !== 'function') return { text: src, removed: 0, types: [] };
  let report = null;
  try {
    report = E.analyze({ sector: sector || 'general', files: [{ name: 'passage.txt', text: src }] });
  } catch (e) {
    return { text: src, removed: 0, types: [] };
  }
  const hits = (report && report.hits ? report.hits : []).filter(function (h) {
    return h && h.value && String(h.value).trim().length >= 4;
  });
  let out = src;
  const types = new Set();
  let removed = 0;
  hits.forEach(function (h) {
    const v = String(h.value);
    const re = new RegExp(escapeRe(v), 'g');
    const before = out;
    out = out.replace(re, token(h.type));
    if (out !== before) { removed += 1; types.add(h.type); }
  });
  return { text: out, removed: removed, types: Array.from(types) };
}

/* دفعة مقاطع: كل مقطع بيتعمى لوحده، وبيرجع نفس الشكل اللي الموديل بياخده. */
export function redactPassages(passages, sector) {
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
