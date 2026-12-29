/* مقارنة: الرقم اللي شاشة الفحص بتقوله للمستخدم = الرقم اللي السيرفر بيعمّيه فعلًا.
   بيشتغل على الـ٢٤ حالة في ts-truth.json. أي فرق بيطبع MISMATCH وبيرجع كود فشل.
   التشغيل: node redact-parity.mjs  */
import fs from 'fs';
import './engine.js';
import './redact-core.js';

const E = globalThis.PGEngine;
const R = globalThis.PGRedact;
const truth = JSON.parse(fs.readFileSync(new URL('./ts-truth.json', import.meta.url), 'utf8'));

let bad = 0, cases = 0, totalScreen = 0, totalServer = 0, leftover = 0;

console.log('case'.padEnd(28), 'screen', 'server', 'leaks', 'verdict');
for (const c of truth) {
  const text = fs.readFileSync(new URL('./' + c.file, import.meta.url), 'utf8');
  cases++;

  /* ١) اللي الشاشة بتقوله — تقرير الكاشف بعد نفس السياسة */
  const report = E.analyze({ files: [{ name: c.file, text }], sector: c.sector });
  const screen = R.applyToReport(report, [{ name: c.file, text }], E);

  /* ٢) اللي السيرفر بيبعته فعلًا */
  const server = R.redactText(text, E.analyze, c.sector, E);

  /* ٣) فحص مستقل: مفيش أي قيمة من اللي اتعمّت ظاهرة في النص اللي هيتبعت */
  const kept = R.pickHits(text, (E.analyze({ files: [{ name: c.file, text }], sector: c.sector }).hits) || []);
  /* كل قيمة اتشالت لازم تكون اختفت بعدد مراتها: لو الكلمة نفسها متكررة في مكان تاني
     ومش مطلوب تعميتها هناك، مش بنعتبرها تسريب. */
  const countOf = function (hay, needle) { if (!needle) return 0; var n = 0, i = 0; while ((i = hay.indexOf(needle, i)) >= 0) { n++; i += needle.length; } return n; };
  /* الرموز نفسها فيها كلمات زي «تشخيص» و«رقم قومي» — بنشيل الرموز قبل العدّ */
  const outNoTokens = server.text.replace(/\[[^\]]{1,40}\]/g, ' ');
  const groups = {};
  kept.forEach(function (h) {
    const v = text.slice(h.start, h.end);
    if (!v) return;
    groups[v] = groups[v] || { removed: 0, inText: countOf(text, v), inOut: countOf(outNoTokens, v) };
    groups[v].removed++;
  });
  const leaks = Object.keys(groups).filter(function (v) {
    const g = groups[v];
    return g.inOut > Math.max(0, g.inText - g.removed);
  }).map(function (v) { return { type: 'value', value: v, g: groups[v] }; });

  /* معلومة (مش فشل): الكاشف بيلاقي كلام طبي عام أو نص الرمز نفسه بعد التعمية */
  const after = E.analyze({ files: [{ name: c.file, text: server.text }], sector: c.sector });
  const afterHits = (after.hits || []).length;

  totalScreen += screen.total || 0;
  totalServer += server.removed || 0;
  leftover += afterHits;

  const same = (screen.total || 0) === (server.removed || 0);
  const noLeak = leaks.length === 0;
  if (!same || !noLeak) {
    bad++;
    console.log(c.file.padEnd(28), String(screen.total).padEnd(6), String(server.removed).padEnd(6), String(leaks.length).padEnd(5),
      (same ? '' : 'MISMATCH ') + (noLeak ? '' : 'LEAK'));
    leaks.slice(0, 3).forEach(function (l) { console.log('    leak:', JSON.stringify(String(l.value).slice(0, 40)), 'in', l.g.inText, 'out', l.g.inOut, 'removed', l.g.removed); });
  } else {
    console.log(c.file.padEnd(28), String(screen.total).padEnd(6), String(server.removed).padEnd(6), String(leaks.length).padEnd(5), 'ok');
  }
}

console.log('\ncases:', cases, '| screen total:', totalScreen, '| server total:', totalServer, '| leaks:', bad);
console.log('(للمعلومة: الكاشف بيلاقي ' + leftover + ' إشارة في النص المعمّى — كلام طبي عام زي «علاج/ضغط/حمل» ونص الرمز نفسه، مش قيم اتعمّت)');
console.log(bad === 0 ? 'RESULT: zero mismatches, zero leaks' : 'RESULT: ' + bad + ' case(s) differ');
process.exit(bad === 0 ? 0 : 1);
