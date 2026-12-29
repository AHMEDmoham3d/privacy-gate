/* مرادفات عربي للبحث: الكلمة اللي المستخدم بيكتبها مش دايمًا هي نفس كلمة المستند.
   المجموعات مكتوبة بالشكل المطبَّع (normalize) — يعني من غير همزات ولا تاء مربوطة. */
const GROUPS = [
  ['ايجار', 'اجار', 'ايجاريه', 'rent', 'lease'],
  ['مده', 'فتره', 'فترة', 'duration', 'term'],
  ['سعر', 'تكلفه', 'ثمن', 'قيمه', 'price', 'cost', 'fee'],
  ['رقم', 'تليفون', 'هاتف', 'موبايل', 'جوال', 'phone', 'mobile', 'tel'],
  ['عقد', 'اتفاقيه', 'تعاقد', 'contract', 'agreement'],
  ['اخطار', 'انذار', 'تنبيه', 'notice'],
  ['راتب', 'مرتب', 'اجر', 'salary', 'wage'],
  ['فسخ', 'الغاء', 'انهاء', 'terminate', 'cancel'],
  ['دفع', 'سداد', 'تحويل', 'payment', 'pay'],
  ['موعد', 'ميعاد', 'توقيت', 'وقت', 'date', 'time'],
  ['مكتب', 'شركه', 'مؤسسه', 'office', 'company'],
  ['سنه', 'عام', 'سنوات', 'year'],
  ['شهر', 'شهور', 'month'],
  ['نسبه', 'معدل', 'rate', 'percent'],
  ['ضريبه', 'ضرايب', 'tax'],
  ['تامين', 'تأمين', 'insurance'],
  ['فاتوره', 'فواتير', 'bill', 'invoice'],
  ['موظف', 'موظفين', 'عامل', 'employee', 'staff'],
  ['قسم', 'اقسام', 'اداره', 'department'],
  ['مستند', 'مستندات', 'ملف', 'ورقه', 'document', 'file'],
  ['شرط', 'شروط', 'بند', 'بنود', 'clause', 'condition'],
  ['غرامه', 'تعويض', 'penalty', 'fine'],
  ['توقيع', 'موافقه', 'اقرار', 'signature', 'approval'],
  ['مريض', 'مرضي', 'حاله', 'patient'],
  ['عنوان', 'مكان', 'موقع', 'address', 'location'],
  ['بدايه', 'بدا', 'start', 'begin'],
  ['نهايه', 'انتهاء', 'end', 'expire']
];

const MAP = {};
GROUPS.forEach(function (g) {
  const norm = g.map(function (w) { return w; });
  norm.forEach(function (w) {
    if (!MAP[w]) MAP[w] = [];
    norm.forEach(function (o) { if (o !== w && MAP[w].indexOf(o) < 0) MAP[w].push(o); });
  });
});

/* بدائل الكلمة: مرادفاتها المباشرة + أي كلمة في نفس المجموعة */
export function variants(w) {
  const k = String(w || '');
  return MAP[k] || [];
}

export function groupOf(w) {
  return MAP[String(w || '')] ? [String(w)].concat(MAP[String(w)]) : [String(w)];
}
