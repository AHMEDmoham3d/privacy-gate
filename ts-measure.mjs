/* قياس precision/recall على مجموعة مُعلَّمة (24 ملف + 8 حالات صعبة).
   التشغيل:  node ts-measure.mjs   */
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const E = require('./engine.js');
const truth = JSON.parse(fs.readFileSync(new URL('./ts-truth.json', import.meta.url), 'utf8'));
const TYPES = Object.keys(E.TYPES).filter(t => t !== 'sensitive');
const agg = {}; TYPES.forEach(t => agg[t] = { tp: 0, fp: 0, fn: 0 });
let bad = 0;
for (const c of truth) {
  const text = fs.readFileSync(new URL('./' + c.file, import.meta.url), 'utf8');
  const r = E.analyze({ files: [{ name: c.file, text }], sector: c.sector });
  const diff = [];
  for (const t of TYPES) {
    const e = c.expected[t] || 0, g = r.byType[t] ? r.byType[t].total : 0;
    if (g > e) { agg[t].fp += g - e; agg[t].tp += e; diff.push(t + ' +' + (g - e)); }
    else if (g < e) { agg[t].fn += e - g; agg[t].tp += g; diff.push(t + ' -' + (e - g)); }
    else agg[t].tp += e;
  }
  if (diff.length) { bad++; console.log('DIFF', c.file, diff.join(', ')); }
}
console.log('files:', truth.length, '| files with any diff:', bad);
let tp = 0, fp = 0, fn = 0;
console.log('\ntype'.padEnd(22), 'TP    FP    FN    precision  recall');
for (const t of TYPES) {
  const a = agg[t], p = a.tp + a.fp ? a.tp / (a.tp + a.fp) : 1, r = a.tp + a.fn ? a.tp / (a.tp + a.fn) : 1;
  tp += a.tp; fp += a.fp; fn += a.fn;
  console.log(t.padEnd(22), String(a.tp).padEnd(5), String(a.fp).padEnd(5), String(a.fn).padEnd(5),
    (p * 100).toFixed(1).padStart(6) + '%', '  ' + (r * 100).toFixed(1) + '%');
}
const P = tp / (tp + fp), R = tp / (tp + fn);
console.log('\nTOTAL'.padEnd(22), String(tp).padEnd(5), String(fp).padEnd(5), String(fn).padEnd(5),
  (P * 100).toFixed(1).padStart(6) + '%', '  ' + (R * 100).toFixed(1) + '%');
console.log('F1', (2 * P * R / (P + R) * 100).toFixed(1) + '%');
