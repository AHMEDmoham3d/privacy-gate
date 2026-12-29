/* تعمية المقاطع قبل ما تروح للموديل.
   الكاشف (engine.js) والسياسة (redact-core.js) نفس الملفات اللي في المتصفح —
   مفيش نسخة تانية على السيرفر. الرقم اللي المستخدم بيشوفه في شاشة الفحص
   هو نفس الرقم اللي بيتعمّى هنا، لأن القرار في ملف واحد. */

import '../engine.js';
import '../redact-core.js';

const E = globalThis.PGEngine;
const R = globalThis.PGRedact;

export function redact(text, sector) {
  if (!R || typeof R.redactText !== 'function') return { text: String(text == null ? '' : text), removed: 0, types: [] };
  return R.redactText(text, E && E.analyze, sector, E);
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
