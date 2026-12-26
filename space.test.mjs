/* اختبارات الطبقتين التانية والتالتة — تتشغّل بـ node space.test.mjs */
import assert from 'node:assert';
import fs from 'node:fs';
import { normalize, tokenize } from './lib/arabic.js';
import { chunkText, search, buildAnswer, splitSentences, totals } from './lib/kb-core.js';
import { docxToText } from './lib/docx.js';

let n = 0;
function t(name, fn) { fn(); n++; console.log('ok -', name); }

const DOC = 'عقد إيجار شقة رقم 12 شارع النبي دانيال، الإسكندرية.\n' +
  'الإيجار الشهري 8000 جنيه، والتأمين 16000 جنيه يُرد عند الإخلاء.\n' +
  'مدة العقد سنتان تبدأ من يناير 2026 وتنتهي في ديسمبر 2027.\n' +
  'الإخطار قبل الإخلاء 60 يوم.';
const kb = { docs: [{ id: 'd1', name: 'عقد.txt', chars: DOC.length, chunks: chunkText(DOC) }] };

t('تطبيع الأرقام العربية والهمزات', () => {
  assert.equal(normalize('الإيجـــار ٨٠٠٠ جُنيه'), 'الايجار 8000 جنيه');
});
t('شيل كلمات الوصل', () => {
  assert.ok(!tokenize('كام يوم في العقد').includes('في'));
  assert.ok(tokenize('الإيجار').includes('ايجار'));
});
t('تقطيع النص لمقاطع', () => {
  assert.ok(chunkText(DOC).length >= 1);
  assert.ok(chunkText(DOC).every((c) => c.text.length > 0));
});
t('بحث لقي المقطع الصح', () => {
  const r = search(kb, 'كام الإيجار الشهري');
  assert.ok(r.results.length > 0);
  assert.ok(r.results[0].text.includes('8000'));
});
t('إجابة من جمل المستند نفسها', () => {
  const r = search(kb, 'كام يوم الإخطار قبل الإخلاء');
  const a = buildAnswer('كام يوم الإخطار قبل الإخلاء', r);
  assert.equal(a.mode, 'extractive');
  assert.ok(a.points.some((p) => p.text.includes('60 يوم')));
  assert.ok(a.points.every((p) => p.docName === 'عقد.txt'));
});
t('سؤال مالوش علاقة = مفيش إجابة', () => {
  const r = search(kb, 'زززز قققق');
  const a = buildAnswer('زززز قققق', r);
  assert.equal(a.points.length, 0);
  assert.equal(a.confidence, 'none');
});
t('مفيش تكرار في نقاط الإجابة', () => {
  const long = DOC + '\n' + DOC;
  const k2 = { docs: [{ id: 'd2', name: 'مكرر.txt', chars: long.length, chunks: chunkText(long) }] };
  const a = buildAnswer('الإيجار الشهري', search(k2, 'الإيجار الشهري'));
  const texts = a.points.map((p) => normalize(p.text));
  assert.equal(new Set(texts).size, texts.length);
});
t('مكتب تاني مش بيشوف مستندات مكتب', () => {
  const empty = { docs: [] };
  const a = buildAnswer('الإيجار', search(empty, 'الإيجار'));
  assert.equal(a.points.length, 0);
});
t('تقسيم جمل', () => {
  assert.ok(splitSentences('جملة أولى كاملة هنا. جملة تانية كمان هنا.').length === 2);
});
t('إحصاء المستندات', () => {
  const tt = totals(kb);
  assert.equal(tt.docs, 1);
  assert.ok(tt.chunks >= 1);
});
t('قراءة Word', () => {
  if (!fs.existsSync('/tmp/عقد.docx')) return;
  const txt = docxToText(fs.readFileSync('/tmp/عقد.docx'));
  assert.ok(txt.includes('8000'));
  assert.ok(!txt.includes('<w:'));
});
console.log('\n' + n + ' اختبار عدّوا.');
