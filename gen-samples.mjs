/* مولد العيّنات — بيانات مصرية مولّدة، كل رقم فيها متحقق حسابيًا.
   الرقم القومي: خانة القرن + تاريخ حقيقي + محافظة + خانة تحقق.
   IBAN: EG + ٢٧ خانة بمعيار mod 97.
   كل عيّنة مكتوب عليها إنها مولّدة. التشغيل: node gen-samples.mjs */
import { createRequire } from 'module';
import fs from 'fs';
import './engine.js';
const E = globalThis.PGEngine;

let seed = 20261226;
function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
function pick(a) { return a[Math.floor(rnd() * a.length) % a.length]; }
function digits(n) { let s = ''; for (let i = 0; i < n; i++) s += Math.floor(rnd() * 10); return s; }

const GOV = ['01','02','03','04','11','12','13','14','15','16','17','18','19','21','22','23','24','25','26','27','28','29','31','32','33','34','35'];
const MALE = ['أحمد علي حسن','محمد عبد العظيم','كريم فؤاد','مصطفى سامي','عمرو إبراهيم','حسام الدين فتحي','شريف عادل','طارق منصور','يوسف رمضان','سامح نبيل'];
const FEMALE = ['سعاد محمود','مريم عبد الرحمن','هدى فتحي','نادية سمير','إيمان صابر','رانيا مجدي','شيماء رفعت','دعاء صلاح','منى كامل','ياسمين أنور'];
const DOCTORS = ['د. أحمد صابر','د. هالة منير','د. خالد الشاذلي','د. نهى عبد الله'];
const INSURERS = ['مصر للتأمين','أكسا مصر','متلايف','مصر للتأمين الصحي','أليانز'];
const LAB_TESTS = [['سكر صايم','210 mg/dL'],['كوليسترول كلي','245 mg/dL'],['هيموجلوبين','10.2 g/dL'],['فيتامين د','12 ng/mL'],['كرياتينين','1.4 mg/dL'],['TSH','5.8 mIU/L']];
const DIAG = ['سكري من النوع التاني','ارتفاع ضغط الدم','التهاب شعبي حاد','أنيميا نقص حديد','قصور الغدة الدرقية','حصوة في الكلى'];
const COMPANIES = ['النيل للتجارة والتوريدات','الدلتا للأدوية','الإسكندرية للحلول الهندسية','برج العرب للتصنيع','سموحة للخدمات الطبية','الوادي للمقاولات'];
const MANAGERS = ['محمد عبد العظيم','شريف عادل','طارق منصور','سامح نبيل'];
const BANKS = ['0019','0002','0003','0010','0020'];
const ADDRESSES = ['14 شارع الجيش - العطارين - الإسكندرية','22 شارع سعد زغلول - المنشية - الإسكندرية','8 شارع النصر - سموحة - الإسكندرية','3 شارع بورسعيد - محرم بك - الإسكندرية'];

function nid(gender, birthYear, gov) {
  const y = String(birthYear % 100).padStart(2, '0');
  const m = String(1 + Math.floor(rnd() * 12)).padStart(2, '0');
  const d = String(1 + Math.floor(rnd() * 28)).padStart(2, '0');
  const serial = String(Math.floor(rnd() * 1000)).padStart(3, '0');
  const g = (gender === 'm' ? 1 : 2) + (serial[2] === '9' ? -1 : 0);
  const body = (birthYear >= 2000 ? '3' : '2') + y + m + d + gov + serial.slice(0, 2) + String(gender === 'm' ? 1 : 2);
  const fixed = body.slice(0, 12) + String(gender === 'm' ? 1 : 2);
  const withCheck = fixed + E.nidCheckDigit(fixed);
  const p = E.parseNID(withCheck);
  if (!p.ok || p.level !== 'full') throw new Error('bad nid ' + withCheck + ' ' + JSON.stringify(p));
  if ((p.gender === 'ذكر') !== (gender === 'm')) throw new Error('gender mismatch ' + withCheck);
  return withCheck;
}

function iban() {
  const bank = pick(BANKS), branch = digits(4), acct = digits(17);
  const bban = bank + branch + acct;
  const rearr = bban + 'EG00';
  const numeric = rearr.replace(/[A-Z]/g, ch => (ch.charCodeAt(0) - 55).toString());
  let rem = 0;
  for (const ch of numeric) rem = (rem * 10 + (+ch)) % 97;
  const check = String(98 - rem).padStart(2, '0');
  const full = 'EG' + check + bban;
  const v = E.ibanMod97(full);
  if (!v.valid) throw new Error('bad iban ' + full);
  return full;
}

function mobile() { return pick(['010', '011', '012', '015']) + digits(8); }
function taxCard() { return digits(3) + '-' + digits(3) + '-' + digits(3); }
function cr() { return digits(6); }

const FAKE = 'عيّنة مولّدة للعرض — أسماء وأرقام غير حقيقية';

/* ---------- ١. عيادة: تصدير واتساب ---------- */
function clinicSample() {
  const p1 = { name: 'سعاد محمود', g: 'f', y: 1968 };
  const p2 = { name: 'أحمد علي حسن', g: 'm', y: 1975 };
  const p3 = { name: 'مريم عبد الرحمن', g: 'f', y: 1992 };
  const p4 = { name: 'مصطفى سامي', g: 'm', y: 2001 };
  const lines = [
    `# ${FAKE}`,
    `[20/12/2026, 09:12:04 ص] استقبال عيادة النور: صباح الخير دكتور، كشف النهاردة ٩ حالات، ابعتلك قايمة أول ٤؟`,
    `[20/12/2026, 09:15:31 ص] ${DOCTORS[0]}: تمام، بس اكتبي جنب كل حالة التشخيص والتأمين.`,
    `[20/12/2026, 09:16:02 ص] استقبال عيادة النور: المريضة ${p1.name}، رقم قومي ${nid('f', p1.y, '02')}، موبايل ${mobile()}، التشخيص: ${DIAG[0]}، شركة التأمين: ${INSURERS[0]}، العنوان: ${ADDRESSES[0]}.`,
    `[20/12/2026, 09:18:47 ص] استقبال عيادة النور: المريض ${p2.name}، رقم قومي ${nid('m', p2.y, '01')}، موبايل ${mobile()}، التشخيص: ${DIAG[1]}، شركة التأمين: ${INSURERS[1]}.`,
    `[20/12/2026, 09:21:12 ص] ${DOCTORS[0]}: الحالة التانية محتاجة تحليل دم قبل الجرعة الجديدة.`,
    `[20/12/2026, 09:24:55 ص] استقبال عيادة النور: المريضة ${p3.name}، رقم قومي ${nid('f', p3.y, '21')}، موبايل ${mobile()}، التشخيص: ${DIAG[3]}، التأمين: ${INSURERS[2]}، العنوان: ${ADDRESSES[2]}.`,
    `[20/12/2026, 09:31:09 ص] استقبال عيادة النور: المريض ${p4.name}، رقم قومي ${nid('m', p4.y, '02')}، موبايل ${mobile()}، التشخيص: ${DIAG[4]}، شركة التأمين: ${INSURERS[3]}.`,
    `[20/12/2026, 10:02:40 ص] ${DOCTORS[1]}: لو التأمين مش موافق على التحليل، ابعتولي رقم الموافقة على الإيميل insurance@clinic-demo.test`
  ];
  return { name: 'عيادة-تصدير-واتساب.txt', label: 'عيادة · تصدير واتساب', sector: 'clinic', text: lines.join('\n') };
}

/* ---------- ٢. معمل: ملف CSV ---------- */
function labSample() {
  const rows = [];
  const names = [['سعاد محمود', 'f', 1968], ['أحمد علي حسن', 'm', 1975], ['هدى فتحي', 'f', 1988], ['كريم فؤاد', 'm', 1996], ['رانيا مجدي', 'f', 2003], ['شريف عادل', 'm', 1970]];
  names.forEach((n, i) => {
    const t = LAB_TESTS[i % LAB_TESTS.length];
    rows.push([n[0], nid(n[1], n[2], GOV[i % GOV.length]), t[0], t[1], DOCTORS[i % DOCTORS.length], mobile(), '2026-12-' + String(18 + i).padStart(2, '0'), FAKE].join(','));
  });
  const text = ['اسم المريض,رقم قومي,التحليل,النتيجة,الطبيب المحوّل,موبايل,التاريخ,ملاحظات'].concat(rows).join('\n');
  return { name: 'معمل-نتائج.csv', label: 'معمل · ملف نتائج CSV', sector: 'lab', text };
}

/* ---------- ٣. مكتب محاماة: مذكرة ---------- */
function lawSample() {
  const c1 = { name: 'أحمد علي حسن', g: 'm', y: 1975 };
  const c2 = { name: 'منى كامل', g: 'f', y: 1981 };
  const lines = [
    `# ${FAKE}`,
    `من: سكرتارية مكتب الجندي للمحاماة`,
    `إلى: الأستاذ كريم فؤاد`,
    `التاريخ: 21/12/2026`,
    ``,
    `بخصوص القضية رقم 1245 لسنة 2026 جنح المنتزه — جلسة 28/12/2026.`,
    `العميل: ${c1.name}، رقم قومي ${nid('m', c1.y, '02')}، موبايل ${mobile()}، العنوان: ${ADDRESSES[1]}.`,
    `التوكيل رقم 8891 لسنة 2026 — الأصل في ملف القضية.`,
    ``,
    `وبخصوص القضية رقم 3077 لسنة 2026 مدني سموحة — مؤجلة لـ 05/01/2027.`,
    `العميلة: ${c2.name}، رقم قومي ${nid('f', c2.y, '21')}، موبايل ${mobile()}.`,
    `التوكيل رقم 9012 لسنة 2025 — صورة ضوئية على إيميل المكتب law@office-demo.test`,
    ``,
    `ملاحظة: مذكرة الدفاع في القضية التانية محتاجة توقيع العميلة قبل الجلسة.`
  ];
  return { name: 'محاماة-مذكرة-قضايا.txt', label: 'محاماة · مذكرة قضايا', sector: 'law', text: lines.join('\n') };
}

/* ---------- ٤. مكتب محاسبة: ملف عملاء CSV ---------- */
function accountingSample() {
  const rows = [];
  for (let i = 0; i < 6; i++) {
    rows.push([COMPANIES[i], cr(), taxCard(), MANAGERS[i % MANAGERS.length], nid(i % 2 ? 'f' : 'm', 1972 + i * 3, GOV[i]), iban(), mobile(), FAKE].join(','));
  }
  const text = ['اسم الشركة,السجل التجاري,البطاقة الضريبية,المدير المسؤول,رقم قومي,IBAN,موبايل,ملاحظات'].concat(rows).join('\n');
  return { name: 'محاسبة-عملاء.csv', label: 'محاسبة · ملف عملاء CSV', sector: 'accounting', text };
}

const out = {
  clinic: clinicSample(),
  lab: labSample(),
  law: lawSample(),
  accounting: accountingSample()
};

/* تحقق: كل عيّنة لازم تطلع نتائج في قطاعها */
Object.keys(out).forEach(k => {
  const r = E.analyze({ files: [{ name: out[k].name, text: out[k].text }], sector: k });
  const types = {};
  r.hits.forEach(h => { types[h.type] = (types[h.type] || 0) + 1; });
  const need = E.SECTORS[k].identifiers.filter(t => !types[t]);
  console.log(k, '| نتائج:', r.total, '|', JSON.stringify(types), need.length ? ('| ناقص: ' + need.join(',')) : '| كل المعرّفات موجودة');
});

fs.writeFileSync('samples.js', 'window.PG_SAMPLES = ' + JSON.stringify(out, null, 2) + ';\n', 'utf8');
console.log('samples.js كتب');
