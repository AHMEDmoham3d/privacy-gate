/* ============================================================
   بوابة الخصوصية — محرّك الكشف
   قواعد + تحقق حسابي. مفيش موديل، مفيش شبكة، مفيش تخزين.
   ============================================================ */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.PGEngine = api;
  if (typeof globalThis !== 'undefined') globalThis.PGEngine = api;
})(typeof self !== 'undefined' ? self : null, function () {
  'use strict';

  /* ---------- 1. تطبيع الأرقام العربية ---------- */
  var AR_DIGIT = {
    '٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9',
    '۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9'
  };
  function asciiDigits(s) {
    return s.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, function (c) { return AR_DIGIT[c]; });
  }

  /* ---------- 2. تطبيع للكلمات العربية (مع خريطة مواضع) ---------- */
  function normalizeArabic(text) {
    var out = [], map = [];
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (/[\u064B-\u0652\u0670\u0640\u06D6-\u06ED]/.test(ch)) continue; // تشكيل + تطويل
      var c = ch;
      if ('أإآٱ'.indexOf(c) >= 0) c = 'ا';
      else if (c === 'ى') c = 'ي';
      else if (c === 'ة') c = 'ه';
      else if (c === 'ؤ') c = 'و';
      else if (c === 'ئ') c = 'ي';
      else if (c === 'ك') c = 'ك';
      out.push(c); map.push(i);
    }
    return { text: out.join(''), map: map };
  }

  /* ---------- 3. الرقم القومي المصري ---------- */
  var GOV = {
    '01':'القاهرة','02':'الإسكندرية','03':'بورسعيد','04':'السويس','11':'دمياط','12':'الدقهلية',
    '13':'الشرقية','14':'القليوبية','15':'كفر الشيخ','16':'الغربية','17':'المنوفية','18':'البحيرة',
    '19':'الإسماعيلية','21':'الجيزة','22':'بني سويف','23':'الفيوم','24':'المنيا','25':'أسيوط',
    '26':'سوهاج','27':'قنا','28':'أسوان','29':'الأقصر','31':'البحر الأحمر','32':'الوادي الجديد',
    '33':'مطروح','34':'شمال سيناء','35':'جنوب سيناء','88':'خارج الجمهورية'
  };
  var NID_WEIGHTS = [2,7,6,5,4,3,2,7,6,5,4,3,2];

  function nidCheckDigit(d13) {
    var sum = 0;
    for (var i = 0; i < 13; i++) sum += (+d13[i]) * NID_WEIGHTS[i];
    var r = 11 - (sum % 11);
    if (r >= 10) r = 0;           // الحالتان 10 و11 بيتحولوا لصفر (شكل شائع ومتّبع)
    return r;
  }
  function validDate(y, m, d) {
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    var dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }
  /* بيرجّع {ok:true/false, level:'full'|'partial', reason, birth, gov, gender} */
  function parseNID(digits) {
    if (!/^\d{14}$/.test(digits)) return { ok: false, reason: 'length' };
    var c = digits[0];
    if (c !== '2' && c !== '3') return { ok: false, reason: 'century' };
    var yy = +digits.substr(1, 2), mm = +digits.substr(3, 2), dd = +digits.substr(5, 2);
    var year = c === '3' ? 2000 + yy : 1900 + yy;
    if (!validDate(year, mm, dd)) return { ok: false, reason: 'date' };
    var gov = digits.substr(7, 2);
    if (!GOV[gov]) return { ok: false, reason: 'governorate' };
    var expected = nidCheckDigit(digits);
    var actual = +digits[13];
    var full = expected === actual;
    return {
      ok: true, level: full ? 'full' : 'partial', reason: full ? null : 'checksum',
      birth: year + '-' + pad(mm) + '-' + pad(dd), gov: GOV[gov], govCode: gov,
      gender: (+digits[12] % 2 === 1) ? 'ذكر' : 'أنثى',
      expected: expected, actual: actual
    };
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* ---------- 4. IBAN مصري (mod 97) ---------- */
  function ibanMod97(raw) {
    var s = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (!/^EG\d{2}[A-Z0-9]{25}$/.test(s)) return { valid: false, reason: 'shape', clean: s };
    var rearr = s.slice(4) + s.slice(0, 4);
    var numeric = rearr.replace(/[A-Z]/g, function (ch) { return (ch.charCodeAt(0) - 55).toString(); });
    var rem = 0;
    for (var i = 0; i < numeric.length; i++) rem = (rem * 10 + (+numeric[i])) % 97;
    return { valid: rem === 1, reason: rem === 1 ? null : 'mod97', clean: s };
  }

  /* ---------- 5. Luhn (بطاقات) ---------- */
  function luhn(digits) {
    var sum = 0, alt = false;
    for (var i = digits.length - 1; i >= 0; i--) {
      var n = +digits[i];
      if (alt) { n *= 2; if (n > 9) n -= 9; }
      sum += n; alt = !alt;
    }
    return sum % 10 === 0;
  }

  /* ---------- 6. الهواتف ---------- */
  var MOBILE_PREFIX = ['010', '011', '012', '015'];
  var LAND_CODES = ['2','3','40','45','46','47','48','50','55','57','62','64','65','66','68','69',
                    '82','84','86','88','92','93','95','96','97'];
  function classifyPhone(digits) {
    var d = digits;
    if (/^0020\d{10}$/.test(d)) d = '0' + d.slice(4);
    else if (/^20\d{10}$/.test(d)) d = '0' + d.slice(2);
    if (/^\d{11}$/.test(d) && MOBILE_PREFIX.indexOf(d.slice(0, 3)) >= 0) {
      return { type: 'mobile', value: d };
    }
    if (/^\d{9,10}$/.test(d) && d[0] === '0') {
      var two = d.slice(1, 3), one = d.slice(1, 2);
      var code = (LAND_CODES.indexOf(two) >= 0) ? two : (LAND_CODES.indexOf(one) >= 0 ? one : null);
      if (code) {
        var rest = d.length - 1 - code.length;
        if (rest >= 6 && rest <= 8) return { type: 'landline', value: d, areaCode: code };
      }
    }
    return null;
  }

  /* ---------- 7. الأنواع ---------- */
  var TYPES = {
    national_id:   { label: 'رقم قومي',              risk: 'critical' },
    mobile:        { label: 'رقم موبايل',            risk: 'high' },
    landline:      { label: 'رقم أرضي',              risk: 'medium' },
    iban:          { label: 'حساب بنكي (IBAN)',       risk: 'critical' },
    card:          { label: 'رقم بطاقة',              risk: 'critical' },
    email:         { label: 'بريد إلكتروني',          risk: 'medium' },
    address:       { label: 'عنوان',                  risk: 'high' },
    commercial_register: { label: 'سجل تجاري',        risk: 'medium' },
    tax_card:      { label: 'بطاقة ضريبية',           risk: 'medium' },
    person_name:   { label: 'اسم شخص',                risk: 'high' },
    company_name:  { label: 'اسم شركة',               risk: 'medium' },
    case_number:   { label: 'رقم قضية',               risk: 'high' },
    power_of_attorney: { label: 'توكيل',              risk: 'high' },
    insurance:     { label: 'تأمين',                  risk: 'high' },
    diagnosis:     { label: 'تشخيص أو حالة',          risk: 'critical' },
    test_result:   { label: 'نتيجة تحليل',            risk: 'critical' },
    doctor:        { label: 'طبيب أو مسؤول',          risk: 'medium' },
    sensitive:     { label: 'محتوى حساس',             risk: 'high' }
  };

  /* أطوال الأرقام الحقيقية في مصر: السجل التجاري ٦ أرقام، والبطاقة الضريبية ٩
     (أو ٧ في الشكل القديم). الرقم اللي مش بالطول ده مش بنسميه بالاسم ده —
     التسمية الغلط أسوأ من عدم التسمية، لأنها بتحوّل رقم مش حساس لرقم حساس والعكس. */
  var REG_LEN = { commercial_register: [6], tax_card: [7, 9] };
  function regShapeOk(type, value) {
    var lens = REG_LEN[type];
    if (!lens) return true;
    var digits = String(asciiDigits(String(value == null ? '' : value))).replace(/\D/g, '');
    return digits.length > 0 && lens.indexOf(digits.length) >= 0;
  }

  /* ---------- 8. قوالب القطاعات ---------- */
  var SECTORS = {
    general: {
      id: 'general', name: 'أي جهة', short: 'عام',
      weight: { national_id: 5, iban: 5, card: 5, mobile: 3, landline: 1, email: 2, address: 3,
                commercial_register: 2, tax_card: 2, sensitive: 2 },
      sensitive: ['تشخيص','تحاليل','أشعة','علاج','رصيد','قرض','قضية','محكمة','حكم','درجات','نتيجة'],
      risk: 'بيانات شخصية بتخرج من غير ضابط واضح.',
      why: 'أي رقم قومي أو حساب بنكي أو عنوان بيتعرّف على شخص بعينه. لما يخرج في رسالة أو ملف، مش سهل ترجعه.'
    },
    hospital: {
      id: 'hospital', name: 'مستشفى أو عيادة', short: 'مستشفى',
      weight: { national_id: 5, mobile: 3, landline: 1, iban: 2, card: 2, email: 1, address: 3,
                commercial_register: 1, tax_card: 1, sensitive: 5 },
      sensitive: ['تشخيص','تحاليل','أشعة','عمليات','علاج','روشتة','سرطان','سكري','ضغط',
                  'حمل','إجهاض','عدوى','فيروس','نفسي','إقامة'],
      risk: 'الأسوأ في المستشفيات مش الرقم لوحده — الرقم مع التشخيص. الاتنين مع بعض بيكشفوا حالة شخص بالاسم.',
      why: 'الرقم القومي + الحالة الصحية = بيانات صحية معرَّفة. دي أخطر تركيبة في أي مستشفى.'
    },
    bank: {
      id: 'bank', name: 'بنك أو شركة تمويل', short: 'بنك',
      weight: { national_id: 5, iban: 5, card: 5, mobile: 3, landline: 1, email: 2, address: 2,
                commercial_register: 1, tax_card: 1, sensitive: 4 },
      sensitive: ['رصيد','كشف حساب','قرض','تمويل','ضمان','محفظة','تحويل','قسط','فايدة','عمولة','تأمين'],
      risk: 'في البنوك الرقم القومي + الحساب أو الرصيد = ملف مالي كامل لشخص.',
      why: 'رقم الحساب أو البطاقة لوحده خطر؛ مع الرقم القومي أو اسم صاحبه بيبقى الملف كامل.'
    },
    law: {
      id: 'law', name: 'مكتب محاماة', short: 'محاماة',
      weight: { national_id: 4, mobile: 3, landline: 2, iban: 2, card: 1, email: 2, address: 4,
                commercial_register: 2, tax_card: 2, sensitive: 4 },
      sensitive: ['قضية','محكمة','حكم','استئناف','توكيل','نيابة','جلسة','مذكرة','متهم','جنح','جنايات'],
      risk: 'ملف القضية اسمه بيقول حاجة عن صاحبه. لما يخرج من المكتب، السر المهني هو اللي بيخرج.',
      why: 'في المحاماة اسم القضية والطرفين حساسين زي الرقم القومي بالظبط.'
    },
    accounting: {
      id: 'accounting', name: 'مكتب محاسبة', short: 'محاسبة',
      weight: { national_id: 4, mobile: 2, landline: 1, iban: 4, card: 3, email: 2, address: 2,
                commercial_register: 4, tax_card: 4, sensitive: 3 },
      sensitive: ['إقرار','ضريبة','فاتورة','مراجعة','ميزانية','دفترية','ربح','خسارة','خصم','تسوية','مصلحة الضرائب'],
      risk: 'في المحاسبة السجل التجاري والبطاقة الضريبية بيفتحوا ملف الشركة كله.',
      why: 'بيانات العميل المالي + رقمه الضريبي = ملف ضريبي كامل. ده اللي بيتسرّب غالبًا في الإيميلات.'
    },
    school: {
      id: 'school', name: 'مدرسة أو مركز تعليمي', short: 'مدرسة',
      weight: { national_id: 4, mobile: 3, landline: 1, iban: 1, card: 1, email: 2, address: 3,
                commercial_register: 1, tax_card: 1, sensitive: 4 },
      sensitive: ['درجات','نتيجة','نتائج','غياب','ولي أمر','رسوب','امتحان','مجموع','تقييم'],
      risk: 'درجات طالب مع اسمه أو رقم ولي أمره = بيانات طفل، ودي حساسة أكتر من بيانات الكبار.',
      why: 'بيانات الطلبة والأطفال لازم أقل ناس تشوفها. رقم ولي الأمر + الدرجة = مشكلة.'
    }
  };

  /* ---------- 8ب. قوالب القطاعات الأربعة (النسخة الجديدة) ---------- */
  SECTORS.clinic = {
    id: 'clinic', name: 'عيادة أو مستشفى', short: 'عيادة',
    identifiers: ['person_name', 'national_id', 'diagnosis', 'mobile', 'insurance'],
    weight: { person_name: 3, national_id: 5, diagnosis: 5, mobile: 3, insurance: 4, address: 3,
              email: 1, landline: 1, iban: 1, card: 2, commercial_register: 1, tax_card: 1,
              case_number: 1, power_of_attorney: 1, test_result: 2, company_name: 1, doctor: 1, sensitive: 3 },
    sensitive: ['تشخيص', 'تحاليل', 'أشعة', 'عمليات', 'علاج', 'روشتة', 'سرطان', 'سكري', 'ضغط',
                'حمل', 'إجهاض', 'عدوى', 'فيروس', 'نفسي', 'إقامة'],
    finding: { person_name: 'اسم مريض مكشوف', national_id: 'رقم قومي مكشوف', diagnosis: 'تشخيص مكشوف',
               mobile: 'موبايل مريض مكشوف', insurance: 'تأمين مكشوف', test_result: 'نتيجة تحليل مكشوفة',
               doctor: 'طبيب بالاسم', email: 'بريد مكشوف', address: 'عنوان مكشوف' },
    risk: 'اسم المريض مع التشخيص = ملف صحي باسم صاحبه، مش رقم لوحده.',
    why: 'الرقم القومي + الحالة الصحية = بيانات صحية معرَّفة. دي أخطر تركيبة في أي عيادة أو مستشفى.'
  };
  SECTORS.lab = {
    id: 'lab', name: 'معمل تحاليل', short: 'معمل',
    identifiers: ['person_name', 'national_id', 'test_result', 'doctor', 'mobile'],
    weight: { person_name: 3, national_id: 5, test_result: 5, doctor: 2, mobile: 3, insurance: 3,
              address: 2, email: 2, landline: 1, iban: 1, card: 1, commercial_register: 1, tax_card: 1,
              case_number: 1, power_of_attorney: 1, diagnosis: 3, company_name: 1, sensitive: 3 },
    sensitive: ['نتيجة', 'تحليل', 'عينة', 'فيروس', 'سكر', 'كوليسترول', 'هرمون', 'حمل', 'عدوى', 'مزرعة'],
    finding: { test_result: 'نتيجة تحليل مكشوفة', person_name: 'اسم مريض مكشوف', national_id: 'رقم قومي مكشوف',
               doctor: 'طبيب محوّل بالاسم', mobile: 'موبايل مريض مكشوف', diagnosis: 'تشخيص مكشوف',
               insurance: 'تأمين مكشوف', email: 'بريد مكشوف', address: 'عنوان مكشوف' },
    risk: 'نتيجة تحليل مكشوفة مع اسم صاحبها مش معلومة عادية — دي معلومة طبية بتربط الشخص بنتيجته.',
    why: 'في المعمل الخطر في اسم المريض + نتيجة التحليل في نفس السطر. أي حد يشوف السطر ده بيعرف حالة شخص بالاسم.'
  };
  SECTORS.law = {
    id: 'law', name: 'مكتب محاماة', short: 'محاماة',
    identifiers: ['person_name', 'case_number', 'national_id', 'power_of_attorney', 'mobile'],
    weight: { person_name: 3, case_number: 5, national_id: 4, power_of_attorney: 5, mobile: 3, address: 4,
              email: 2, landline: 2, iban: 2, card: 1, commercial_register: 2, tax_card: 2,
              insurance: 1, diagnosis: 1, test_result: 1, company_name: 2, doctor: 1, sensitive: 4 },
    sensitive: ['قضية', 'محكمة', 'حكم', 'استئناف', 'توكيل', 'نيابة', 'جلسة', 'مذكرة', 'متهم', 'جنح', 'جنايات'],
    finding: { case_number: 'رقم قضية مكشوف', power_of_attorney: 'توكيل مكشوف', person_name: 'اسم عميل مكشوف',
               national_id: 'رقم قومي مكشوف', mobile: 'موبايل عميل مكشوف', address: 'عنوان مكشوف',
               commercial_register: 'سجل تجاري مكشوف', tax_card: 'بطاقة ضريبية مكشوفة', email: 'بريد مكشوف' },
    risk: 'ملف القضية اسمه بيقول حاجة عن صاحبه. لما يخرج من المكتب، السر المهني هو اللي بيخرج.',
    why: 'في المحاماة اسم القضية والطرفين والتوكيل حساسين زي الرقم القومي بالظبط — وأحيانًا أكتر.'
  };
  SECTORS.accounting = {
    id: 'accounting', name: 'مكتب محاسبة أو مراجعة', short: 'محاسبة',
    identifiers: ['company_name', 'tax_card', 'commercial_register', 'national_id', 'iban', 'mobile'],
    weight: { company_name: 2, tax_card: 4, commercial_register: 4, national_id: 4, iban: 4, mobile: 2,
              address: 2, email: 2, landline: 1, card: 3, case_number: 1, power_of_attorney: 1,
              insurance: 1, diagnosis: 1, test_result: 1, person_name: 2, doctor: 1, sensitive: 3 },
    sensitive: ['إقرار', 'ضريبة', 'فاتورة', 'مراجعة', 'ميزانية', 'دفترية', 'ربح', 'خسارة', 'خصم', 'تسوية', 'مصلحة الضرائب'],
    finding: { company_name: 'اسم شركة مكشوف', tax_card: 'بطاقة ضريبية مكشوفة', commercial_register: 'سجل تجاري مكشوف',
               national_id: 'رقم قومي مكشوف', iban: 'حساب بنكي مكشوف', mobile: 'موبايل مكشوف',
               person_name: 'اسم شخص مكشوف', email: 'بريد مكشوف', address: 'عنوان مكشوف' },
    risk: 'السجل التجاري والبطاقة الضريبية بيفتحوا ملف الشركة كله، والـIBAN بيفتح فلوسها.',
    why: 'بيانات العميل المالي + رقمه الضريبي + حسابه = ملف ضريبي ومالي كامل. ده اللي بيتسرّب غالبًا في الإيميلات.'
  };
  SECTORS.general = {
    id: 'general', name: 'فرد أو جهة تانية', short: 'عام',
    identifiers: ['national_id', 'iban', 'mobile', 'person_name', 'address'],
    weight: { national_id: 5, iban: 5, card: 5, mobile: 3, landline: 1, email: 2, address: 3,
              commercial_register: 2, tax_card: 2, person_name: 2, company_name: 1, case_number: 2,
              power_of_attorney: 2, insurance: 2, diagnosis: 3, test_result: 3, doctor: 1, sensitive: 2 },
    sensitive: ['تشخيص', 'تحاليل', 'أشعة', 'علاج', 'رصيد', 'قرض', 'قضية', 'محكمة', 'حكم', 'درجات', 'نتيجة'],
    finding: {},
    risk: 'بيانات شخصية بتخرج من غير ضابط واضح.',
    why: 'أي رقم قومي أو حساب بنكي أو عنوان بيتعرّف على شخص بعينه. لما يخرج في رسالة أو ملف، مش سهل ترجعه.'
  };
  var SECTOR_ORDER = ['clinic', 'lab', 'law', 'accounting', 'general'];

  /* ---------- 8ج. قواعد التسميات (اسم، قضية، توكيل، تأمين، تشخيص، نتيجة) ---------- */
  var LABEL_RULES = [
    { type: 'person_name',
      re: /(?:اسم\s*(?:ال)?(مريض|مريضة|عميل|عميلة|طالب|طالبة|موظف|موظفة|شخص)|patient\s*name|client\s*name|customer\s*name)\s*[:：\-–]\s*([^\n,;|،]{3,70})/gi },
    { type: 'company_name',
      re: /(?:اسم\s*(?:ال)?(?:شركة|شركه|مؤسسة|مؤسسه)|company\s*name)\s*[:：\-–]\s*([^\n,;|،]{2,70})/gi },
    { type: 'case_number',
      re: /(?:رقم\s*(?:ال)?قضية|قضية\s*رقم|case\s*(?:no\.?|number))\s*[:：#\-–]?\s*([0-9\u0660-\u0669][0-9\u0660-\u0669\s\/\-]{1,25})/gi },
    { type: 'power_of_attorney',
      re: /(?:توكيل|وكالة|power\s*of\s*attorney)\s*(?:رقم|no\.?)?\s*[:：#\-–]?\s*([0-9\u0660-\u0669][0-9\u0660-\u0669\s\/\-]{1,25})/gi },
    { type: 'insurance',
      re: /(?:شركة\s*التأمين|التأمين|تأمين|insurance)\s*(?:رقم|no\.?)?\s*[:：#\-–]\s*([^\n,;|،]{2,50})/gi },
    { type: 'diagnosis',
      re: /(?:التشخيص|تشخيص|الحالة\s*الصحية|diagnosis|condition)\s*[:：\-–]\s*([^\n;|]{2,120})/gi },
    { type: 'test_result',
      re: /(?:نتيجة\s*(?:ال)?تحليل|نتائج\s*(?:ال)?تحاليل|test\s*result|result)\s*[:：\-–]\s*([^\n;|]{1,90})/gi },
    { type: 'doctor',
      re: /(?:الطبيب\s*المحوّل|الطبيب\s*المحول|referring\s*doctor)\s*[:：\-–]\s*([\u0621-\u064A][\u0621-\u064A\s\.]{2,40})/gi }
  ];

  /* أطراف العقود والتقارير: «المستأجر: …»، «الطرف الثاني: …»، «الموكّل: …» */
  var ROLE_RE = /(?:^|[\s\n(\-])(?:الممثل\s*القانوني|المحامي|المحامية|المستشار|المستشارة|المستأجر\s*منه|الطرف\s*الأول|الطرف\s*الاول|الطرف\s*الثاني|الطرف\s*التاني|ولي\s*الأمر|المدعى\s*عليه|جهة\s*الاتصال|المستأجر|المستأجرة|المؤجر|المؤجرة|المالك|المالكة|الموكل|الموكلة|الموكّل|العميل|العميلة|المريض|المريضة|البائع|المشتري|المتعاقد|المتعاقدة|الكفيل|الضامن|الشاهد|المورّث|الوارث|الوريث|الوصي|المتهم|المدعي|المدعية|الشاكي|الموقّع|الموقع|الطالب|الطالبة|الزوج|الزوجة|المدير|المسؤول|باسم)\s*[:：]\s*([^\n,;|،]{3,70})/gi;
  var SLASH_RE = /(?:^|[\s،:(\-])(?:السيد|السيدة|الأستاذ|الأستاذة|المهندس|المهندسة|الدكتور|الدكتورة|د|المستأجر|المؤجر|الموكّل|الموكل)\s*\/\s*([\u0621-\u064A]{3,}(?:\s+[\u0621-\u064A]{2,}){0,3})/g;
  var COMPANY_HEAD = /^(شركة|شركه|مؤسسة|مؤسسه|مكتب|بنك|جمعية|جمعيه|هيئة|هيئه|مصلحة|وزارة|وزاره|جامعة|جامعه|مستشفى|مركز|معمل|مختبر|فندق|مصنع|مطعم|متجر|مجموعة|مجموعه|صندوق|اتحاد|نقابة|نقابه)$/;

  /* أسماء بعد ألقاب: «المريضة سعاد محمود»، «العميل أحمد علي»، «د. أحمد صابر» */
  var HONOR_RE = /(?:^|[\n،:(\-]|\.\s)(?:السيد|السيدة|الأستاذ|الأستاذة|المريض|المريضة|العميل|العميلة|المهندس|المهندسة|الدكتور|الدكتورة|د\.)\s+([\u0621-\u064A]{3,}(?:\s+[\u0621-\u064A]{2,}){0,3})/g;
  var NAME_STOP = ['محتاج', 'محتاجة', 'عايز', 'عاوز', 'عايزة', 'عاوزة', 'عند', 'في', 'على', 'من', 'عن', 'بخصوص', 'بتاع', 'بتاعت', 'جاي', 'رايح', 'قال', 'قالت', 'طلبت', 'اتصل', 'كلم', 'بيقول', 'بتقول', 'ممكن', 'لازم', 'هو', 'هي', 'النهاردة', 'امبارح', 'بكرة', 'دكتور', 'دكتورة', 'مش', 'لسه', 'بعد', 'قبل', 'عشان', 'علشان', 'مع', 'لو', 'ان', 'إن', 'أن', 'الذي', 'التي', 'وهو', 'وهي', 'و', 'أو', 'ثم', 'كما', 'حيث', 'وذلك', 'بموجب', 'المقيم', 'المقيمة', 'رقمه', 'رقمها', 'وعنوانه', 'يحمل', 'حامل', 'العاملة', 'العامل', 'يعمل', 'تعمل', 'مقيم', 'مقيمة', 'إلى', 'الى', 'عنوانه', 'تليفونه'];

  /* كلمات مينفعش تبقى جزء من الاسم: أفعال وحروف جر */
  var NAME_BREAK = ['جاء','جاءت','ذهب','ذهبت','راح','راحت','وصل','وصلت','سافر','سافرت','حضر','حضرت','قال','قالت','وافق','وافقت','طلب','طلبت','بعت','بعتت','اتصل','اتصلت','كلم','كلمت','قابل','قابلت','وقع','وقّع','أقر','اقر','دفع','سأل','سألت','أجاب','اجاب','أرسل','ارسل','استلم','سلّم','سلم','قرر','رفض','أكد','اكد','شرح','ذكر','أوضح','اوضح','تحدث','تكلم','قدم','رد','بخصوص','بشان','بشأن','عن','من','إلى','الى','في','على','مع','لدى','لدي','خلال','بعد','قبل','حسب','وفق','طبقا','بناء','وهذا','وذلك','كما','حيث','الذي','التي'];  /* كلمات لو جت أول القيمة يبقى مش اسم شخص */
  var NAME_DENY = ['الدور', 'الطابق', 'الطابق', 'رقم', 'الكائن', 'الواقع', 'الواقعة', 'العنوان', 'تاريخ', 'مبلغ', 'قيمة', 'سعر', 'نسبة', 'مدة', 'عدد', 'نوع', 'صفة', 'مهنة', 'جنسية', 'ديانة', 'حالة', 'بيانات', 'مستند', 'عقد', 'إيصال', 'حساب', 'فرع', 'قسم', 'إدارة', 'شركة', 'شركه', 'مؤسسة', 'مكتب', 'بنك', 'هيئة', 'وزارة', 'مصلحة', 'جهة', 'دور', 'طابق', 'شقة', 'شارع', 'عمارة', 'برج', 'كمبوند', 'ميدان', 'مدينة', 'قرية', 'محافظة', 'مركز', 'حي', 'قسم'];

  /* أعمدة الملفات (CSV / Excel) */
  var COL_MAP = [
    { type: 'person_name', re: /(اسم\s*(ال)?(مريض|مريضة|عميل|عميلة|طالب|طالبة)|patient|client|customer|^name$)/i },
    { type: 'company_name', re: /(اسم\s*(ال)?(شركة|شركه|مؤسسة)|company)/i },
    { type: 'national_id', re: /(رقم\s*قومي|national|\bnid\b|هوية|هويه)/i },
    { type: 'mobile', re: /(موبايل|محمول|جوال|هاتف|mobile|phone|tel)/i },
    { type: 'diagnosis', re: /(تشخيص|diagnosis|حالة|condition)/i },
    { type: 'test_result', re: /(نتيجة|نتائج|result|تحليل)/i },
    { type: 'insurance', re: /(تأمين|تامين|insurance)/i },
    { type: 'case_number', re: /(قضية|قضيه|case)/i },
    { type: 'power_of_attorney', re: /(توكيل|وكالة|power|attorney)/i },
    { type: 'doctor', re: /(طبيب|دكتور|doctor|physician)/i },
    { type: 'iban', re: /(iban|حساب\s*بنكي|account)/i },
    { type: 'tax_card', re: /(ضريب|tax)/i },
    { type: 'commercial_register', re: /(سجل\s*(ال)?تجاري|سجل\s*(ال)?تجارى|commercial)/i },
    { type: 'email', re: /(ايميل|إيميل|بريد|email|mail)/i },
    { type: 'address', re: /(عنوان|address)/i }
  ];

  /* ---------- 9. قواعد الكلمات السياقية ---------- */
  var CTX_RULES = [
    { type: 'commercial_register',
      words: ['سجل تجاري','السجل التجاري','رقم السجل','س.ت','س ت','سجل تجارى'],
      label: 'سجل تجاري' },
    { type: 'tax_card',
      words: ['بطاقه ضريبيه','بطاقة ضريبية','البطاقة الضريبية','رقم ضريبي','الرقم الضريبي','ملف ضريبي','بطاقه ضريبيه','ض.ب','رقم الملف الضريبي'],
      label: 'بطاقة ضريبية' }
  ];
  var ADDRESS_WORDS = ['شارع','عمارة','عماره','برج','شقة','شقه','ميدان','حي ','قسم ',
                       'مدينة','فيلا','كمبوند','طريق','بجوار','أمام','امام','عقار','منزل'];
  var AR_LETTER = /[\u0621-\u064A]/;
  // حدود الكلمة: الحرف اللي قبل الكلمة لازم يكون مش حرف، أو حرف جر/عطف ملزوق (و ف ب ل ك)
  function boundaryOk(t, at) {
    if (at <= 0) return true;
    var prev = t[at - 1];
    if (!AR_LETTER.test(prev)) return true;
    if ('وفبلك'.indexOf(prev) >= 0) {
      var p2 = at >= 2 ? t[at - 2] : '';
      return !p2 || !AR_LETTER.test(p2);
    }
    return false;
  }

  /* ---------- 10. قراءة السجلات ---------- */
  var MONTHS = { 'يناير':1,'فبراير':2,'مارس':3,'أبريل':4,'ابريل':4,'مايو':5,'يونيو':6,'يوليو':7,
                 'أغسطس':8,'اغسطس':8,'سبتمبر':9,'أكتوبر':10,'اكتوبر':10,'نوفمبر':11,'ديسمبر':12 };

  function toISO(y, m, d) {
    y = +y; m = +m; d = +d;
    if (y < 100) y += (y > 50 ? 1900 : 2000);
    if (!validDate(y, m, d)) return null;
    return y + '-' + pad(m) + '-' + pad(d);
  }

  /* كلمات ترويسة مش أسماء مرسلين */
  var SENDER_BLOCK = {
    'العميل': 1, 'العميلة': 1, 'الموكل': 1, 'الموكلة': 1, 'التاريخ': 1, 'الوقت': 1, 'الموضوع': 1,
    'ملاحظة': 1, 'ملاحظات': 1, 'الى': 1, 'إلى': 1, 'من': 1, 'رقم': 1, 'المرجع': 1, 'الحالة': 1,
    'بخصوص': 1, 'نسخة': 1, 'المرفقات': 1, 'التوقيع': 1, 'الجهة': 1, 'الشركة': 1, 'المبلغ': 1,
    'الاجمالي': 1, 'الإجمالي': 1, 'الاسم': 1, 'اسم': 1, 'العنوان': 1, 'التليفون': 1, 'الموبايل': 1,
    'المريض': 1, 'المريضة': 1, 'الطبيب': 1, 'التشخيص': 1, 'التأمين': 1, 'النتيجة': 1, 'التحليل': 1,
    'الفرع': 1, 'القسم': 1, 'الوظيفة': 1, 'الايميل': 1, 'الإيميل': 1, 'البريد': 1, 'فاتورة': 1,
    'كشف': 1, 'بيان': 1, 'التفاصيل': 1, 'الكمية': 1, 'السعر': 1, 'الخصم': 1, 'الصافي': 1
  };
  function looksLikeSender(label) {
    var t = String(label || '').trim().replace(/[\u200e\u200f]/g, '');
    if (!t || t.length > 40) return false;
    if (/\d/.test(t)) return false;
    if (/@/.test(t)) return false;
    var words = t.split(/\s+/).filter(Boolean);
    if (words.length > 4) return false;
    var bare = normalizeArabic(t.replace(/^ال/, '')).text;
    if (SENDER_BLOCK[t] || SENDER_BLOCK[bare]) return false;
    return true;
  }

  function parseRecords(text, fileName) {
    var lines = text.split(/\r?\n/);
    var recs = [], cur = null, offset = 0;
    // CSV؟
    var first = (lines[0] || '');
    var isCSV = /,|;|\t/.test(first) && /(date|تاريخ|time|وقت|sender|from|مرسل|name|اسم|message|نص|text|body)/i.test(first);
    if (isCSV) {
      var sep = first.indexOf('\t') >= 0 ? '\t' : (first.indexOf(';') >= 0 ? ';' : ',');
      var head = splitCSVLine(first, sep).map(function (h) { return h.trim().toLowerCase(); });
      var idxDate = head.findIndex(function (h) { return /date|تاريخ|time|وقت/.test(h); });
      var idxFrom = head.findIndex(function (h) { return /sender|from|مرسل|name|اسم|موظف/.test(h); });
      var idxBody = head.findIndex(function (h) { return /message|نص|text|body|content|محتوى|رسال/.test(h); });
      if (idxBody < 0) idxBody = head.length - 1;
      offset = first.length + 1;
      for (var li = 1; li < lines.length; li++) {
        if (!lines[li].trim()) { offset += lines[li].length + 1; continue; }
        var cells = splitCSVLine(lines[li], sep);
        var cellsPos = splitCSVLinePos(lines[li], sep);
        recs.push({
          index: recs.length, start: offset, end: offset + lines[li].length,
          raw: lines[li],
          date: idxDate >= 0 ? parseAnyDate(cells[idxDate] || '') : null,
          person: idxFrom >= 0 ? (cells[idxFrom] || '').trim() || null : null,
          body: (cells[idxBody] || '').trim(),
          cells: cellsPos.map(function (c) { return { v: c.v.trim(), a: offset + c.a, b: offset + c.b }; })
        });
        offset += lines[li].length + 1;
      }
      return { records: recs, format: 'csv', head: head };
    }

    var WA1 = /^\[?\s*(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})[,\s]+(\d{1,2}:\d{2}(?::\d{2})?)\s*(?:ص|م|AM|PM)?\s*\]?\s*[-–]?\s*([^:]{1,60}):\s?/i;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i], m, rec = null;
      if ((m = line.match(WA1))) {
        rec = {
          index: recs.length, start: offset, end: offset + line.length, raw: line,
          date: toISO(m[3], m[2], m[1]),
          person: m[5].trim().replace(/^[\u200e\u200f]|[\u200e\u200f]$/g, '') || null,
          body: line.slice(m[0].length)
        };
      } else {
        var m2 = line.match(/^([^:\n]{2,40}):\s+(.+)$/);
        var looksLikeName = m2 && looksLikeSender(m2[1]);
        if (looksLikeName) {
          rec = {
            index: recs.length, start: offset, end: offset + line.length, raw: line,
            date: parseAnyDate(line), person: m2[1].trim(), body: m2[2]
          };
        } else if (cur && line.trim() && !/^[-=*_]{3,}$/.test(line.trim())) {
          // تكملة رسالة متعددة السطور
          cur.end = offset + line.length;
          cur.body += '\n' + line;
          cur.raw += '\n' + line;
          offset += line.length + 1;
          continue;
        } else if (line.trim()) {
          rec = {
            index: recs.length, start: offset, end: offset + line.length, raw: line,
            date: parseAnyDate(line), person: null, body: line
          };
        }
      }
      if (rec) { recs.push(rec); cur = rec; }
      offset += line.length + 1;
    }
    return { records: recs, format: 'text' };
  }

  function splitCSVLinePos(line, sep) {
    var out = [], cell = '', q = false, start = 0;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (ch === '"') { if (q && line[i + 1] === '"') { cell += '"'; i++; } else q = !q; }
      else if (ch === sep && !q) { out.push({ v: cell, a: start, b: i }); cell = ''; start = i + 1; }
      else cell += ch;
    }
    out.push({ v: cell, a: start, b: line.length });
    return out;
  }
  function splitCSVLine(line, sep) {
    var out = [], cell = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (ch === '"') { if (q && line[i + 1] === '"') { cell += '"'; i++; } else q = !q; }
      else if (ch === sep && !q) { out.push(cell); cell = ''; }
      else cell += ch;
    }
    out.push(cell);
    return out;
  }

  function parseAnyDate(s) {
    if (!s) return null;
    var t = asciiDigits(String(s)).trim();
    var m = t.match(/(\d{1,4})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
    if (m) {
      if (m[1].length === 4) return toISO(m[1], m[2], m[3]);
      return toISO(m[3], m[2], m[1]); // dd/mm/yyyy
    }
    var m3 = t.match(/(\d{1,2})\s+([\u0600-\u06FF]{3,})/);
    if (m3 && MONTHS[m3[2]]) {
      var y = t.match(/(\d{4})/);
      return toISO(y ? y[1] : new Date().getFullYear(), MONTHS[m3[2]], m3[1]);
    }
    return null;
  }

  /* ---------- 11. القناع ---------- */
  function maskValue(type, v) {
    if (!v) return '';
    var s = String(v);
    if (type === 'national_id') return s.slice(0, 3) + '••••••••' + s.slice(-2);
    if (type === 'mobile' || type === 'landline') return s.slice(0, 4) + '••••' + s.slice(-2);
    if (type === 'card') return '•••• •••• •••• ' + s.slice(-4);
    if (type === 'iban') return s.slice(0, 4) + '••••••••••' + s.slice(-4);
    if (type === 'email') {
      var at = s.indexOf('@');
      if (at < 1) return s;
      return s.slice(0, 2) + '•••' + s.slice(at);
    }
    if (type === 'person_name' || type === 'doctor') return s.slice(0, 1) + '•••••';
    if (type === 'company_name') return s.length > 3 ? s.slice(0, 3) + '••••' : s;
    if (type === 'case_number' || type === 'power_of_attorney') return '••••' + s.slice(-2);
    if (type === 'insurance') return s.length > 3 ? s.slice(0, 2) + '••••' : '••••';
    if (type === 'diagnosis') return s.length > 18 ? s.slice(0, 18) + '…' : s;
    if (type === 'test_result') return s.length > 14 ? s.slice(0, 14) + '…' : s;
    if (type === 'address' || type === 'sensitive') return s.length > 42 ? s.slice(0, 42) + '…' : s;
    if (s.length > 12) return s.slice(0, 8) + '…';
    return s;
  }

  /* ---------- 12. التحليل ---------- */
  function analyze(input) {
    var files = input.files || [];
    var sector = SECTORS[input.sector] ? input.sector : 'general';
    var tpl = SECTORS[sector];
    var hits = [], rejected = [], recordsAll = [];

    files.forEach(function (file) {
      var text = asciiDigits(String(file.text || ''));
      var parsed = parseRecords(text, file.name);
      parsed.records.forEach(function (r) { r.source = file.name; });
      recordsAll = recordsAll.concat(parsed.records);
      var recStart = parsed.records.map(function (r) { return r.start; });

      function recordAt(pos) {
        var lo = 0, hi = parsed.records.length - 1, found = null;
        while (lo <= hi) {
          var mid = (lo + hi) >> 1;
          if (parsed.records[mid].start <= pos) { found = parsed.records[mid]; lo = mid + 1; }
          else hi = mid - 1;
        }
        if (found && pos > found.end + 200) return null;
        return found;
      }

      var claimed = [];
      function isClaimed(a, b) {
        for (var i = 0; i < claimed.length; i++) {
          if (a < claimed[i][1] && b > claimed[i][0]) return true;
        }
        return false;
      }
      function dropSensitiveAt(a, b) {
        for (var hi = hits.length - 1; hi >= 0; hi--) {
          var hh = hits[hi];
          if (hh.type === 'sensitive' && hh.start >= a && hh.end <= b) { hits.splice(hi, 1); return true; }
        }
        return false;
      }
      function push(type, value, a, b, extra) {
        claimed.push([a, b]);
        var rec = recordAt(a);
        hits.push(Object.assign({
          type: type, value: value, masked: maskValue(type, value),
          start: a, end: b, source: file.name,
          person: rec ? rec.person : null,
          date: rec ? rec.date : null,
          recordIndex: rec ? rec.index : null
        }, extra || {}));
      }

      /* 12.1 IBAN */
      var ibanRe = /EG[\s-]?\d{2}(?:[\s-]?[A-Za-z0-9]){25}/g, im;
      while ((im = ibanRe.exec(text))) {
        var ib = ibanMod97(im[0]);
        if (!ib.valid && ib.reason === 'shape') continue;
        push('iban', ib.clean, im.index, im.index + im[0].length,
             { confidence: ib.valid ? 'full' : 'partial', note: ib.valid ? 'تحقق mod 97' : 'الشكل صح والتحقق فشل' });
      }

      /* 12.2 إيميلات */
      var emRe = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g, em;
      while ((em = emRe.exec(text))) {
        if (isClaimed(em.index, em.index + em[0].length)) continue;
        push('email', em[0], em.index, em.index + em[0].length, { confidence: 'full' });
      }

      /* 12.3 أرقام */
      var numRe = /\d(?:[ \-\u2013\u2014\u00A0]*\d){5,}/g, nm;
      while ((nm = numRe.exec(text))) {
        var a = nm.index, b = a + nm[0].length;
        if (isClaimed(a, b)) continue;
        var digits = nm[0].replace(/\D/g, '');
        if (digits.length < 7 || digits.length > 30) continue;
        if (/^\d{3}[\s\-]\d{3}[\s\-]\d{3}$/.test(nm[0].trim())) continue;
        var rec2 = recordAt(a);

        if (digits.length === 14) {
          var nid = parseNID(digits);
          if (nid.ok) {
            push('national_id', digits, a, b, {
              confidence: nid.level,
              note: nid.level === 'full' ? 'كل الفحوصات عدّت' :
                    ('البنية صح، رقم التحقق متوقع ' + nid.expected + ' والموجود ' + nid.actual),
              meta: { birth: nid.birth, gov: nid.gov, gender: nid.gender }
            });
            continue;
          }
          if (nid.reason === 'century' || nid.reason === 'date' || nid.reason === 'governorate') {
            rejected.push({ digits: digits, reason: nid.reason, source: file.name, pos: a });
          }
        }
        var ph = classifyPhone(digits);
        if (ph) {
          push(ph.type, ph.value, a, b, { confidence: 'full', meta: ph.areaCode ? { area: ph.areaCode } : null });
          continue;
        }
        if (/^\d{15}$|^\d{16}$|^\d{19}$/.test(digits) && luhn(digits)) {
          push('card', digits, a, b, { confidence: 'full', note: 'تحقق Luhn' });
          continue;
        }
      }

      /* 12.4 سياق: سجل تجاري / بطاقة ضريبية */
      var nrm = normalizeArabic(text);
      CTX_RULES.forEach(function (rule) {
        rule.words.forEach(function (w) {
          var wn = normalizeArabic(w).text;
          var from = 0, at;
          while ((at = nrm.text.indexOf(wn, from)) >= 0) {
            from = at + wn.length;
            if (!boundaryOk(nrm.text, at)) continue;
            var origStart = nrm.map[at];
            var windowEnd = Math.min(text.length, origStart + 90);
            var tail = text.slice(origStart, windowEnd);
            var dm = tail.match(/\d(?:[ \-\u2013]*\d){2,}/);
            if (!dm) continue;
            if (!regShapeOk(rule.type, dm[0])) continue;
            var va = origStart + dm.index, vb = va + dm[0].length;
            if (isClaimed(va, vb)) continue;
            push(rule.type, dm[0].replace(/\D/g, ''), va, vb, { confidence: 'context', note: 'من سياق الكلام' });
          }
        });
      });

      /* 12.5 عناوين */
      ADDRESS_WORDS.forEach(function (w) {
        var wn = normalizeArabic(w).text;
        var from = 0, at;
        while ((at = nrm.text.indexOf(wn, from)) >= 0) {
          from = at + wn.length;
          var origStart = nrm.map[at];
          if (!boundaryOk(nrm.text, at)) continue;
          var recA = recordAt(origStart);
          var lim = recA ? Math.min(recA.end, origStart + 80) : Math.min(text.length, origStart + 80);
          var seg = text.slice(origStart, lim);
          var cut = seg.search(/[\n,،.؛;]/);
          var span = cut >= 3 ? seg.slice(0, cut) : seg.slice(0, 60);
          /* بعد العنوان بييجي كلام مش عنوان: إيجار/شهري/جنيه/مبلغ… — نقف قبله */
          var STOP_ADDR = /^(إيجار|ايجار|شهري|سنوي|يومي|جنيه|ريال|دولار|مبلغ|قيمة|سعر|رقم|تليفون|موبايل|هاتف|إيصال|ايصال|عقد|مدة|تاريخ|بجوار|أمام|امام)$/;
          var aw = span.split(/\s+/);
          for (var ai = 0; ai < aw.length; ai++) {
            if (ai > 0 && STOP_ADDR.test(aw[ai].replace(/[.,،؛;]+$/, ''))) { span = aw.slice(0, ai).join(' '); break; }
          }
          /* رقم البيت اللي قبل «شارع» جزء من العنوان */
          var head = text.slice(Math.max(0, origStart - 5), origStart);
          var hm2 = head.match(/(\d{1,3})\s*$/);
          var va = hm2 ? origStart - hm2[0].length : origStart, vb = origStart + span.length;
          if (isClaimed(va, vb)) continue;
          if (!/\d/.test(span) && !/(شارع|ميدان|كمبوند|فيلا|عمارة|عماره|شقة|شقه)/.test(span)) continue;
          /* عنوان مكتب/فرع/مقر مش عنوان سكن — نسيب النص زي ما هو بدل ما نسميه غلط */
          var addrBefore = text.slice(Math.max(0, origStart - 30), origStart);
          if (/(مكتب|مقر|فرع|الشركة|شركه|المصنع|المخزن|العيادة|المعمل)/.test(addrBefore)) continue;
          push('address', span.trim(), va, vb, { confidence: 'context', note: 'من سياق الكلام' });
        }
      });

      /* 12.6 محتوى حساس (بالسجل، مش بالكلمة) */
      var seenRec = {};
      tpl.sensitive.forEach(function (w) {
        var wn = normalizeArabic(w).text;
        var from = 0, at;
        while ((at = nrm.text.indexOf(wn, from)) >= 0) {
          from = at + wn.length;
          if (!boundaryOk(nrm.text, at)) continue;
          var origPos = nrm.map[at];
          var rec3 = recordAt(origPos);
          var key = rec3 ? ('r' + rec3.index) : ('p' + origPos);
          if (seenRec[key]) { seenRec[key].terms.push(w); continue; }
          var a2 = origPos, b2 = origPos + w.length;
          claimed.push([a2, b2]);
          seenRec[key] = { type: 'sensitive', value: w, masked: w, start: a2, end: b2,
            source: file.name, person: rec3 ? rec3.person : null, date: rec3 ? rec3.date : null,
            recordIndex: rec3 ? rec3.index : null, confidence: 'context', terms: [w] };
          hits.push(seenRec[key]);
        }
      });
      /* 12.7 التسميات الصريحة: اسم المريض، رقم القضية، توكيل، تأمين، تشخيص، نتيجة */
      LABEL_RULES.forEach(function (rule) {
        rule.re.lastIndex = 0;
        var m;
        while ((m = rule.re.exec(text))) {
          var val = (m.length > 2 ? m[2] : m[1] || '').trim();
          if (!val || val.length < 2) continue;
          var rel = m[0].lastIndexOf(val);
          if (rel < 0) continue;
          var a3 = m.index + rel, b3 = a3 + val.length;
          if (isClaimed(a3, b3) && !dropSensitiveAt(a3, b3)) continue;
          push(rule.type, val, a3, b3, { confidence: 'context', note: 'من التسمية اللي قبله' });
        }
      });

      /* 12.7ب أطراف العقد: «المستأجر: محمد عبد الرحمن السيد» — الشركة تفضل شركة */
      function takeName(raw) {
        var words = String(raw || '').split(/\s+/).filter(Boolean);
        var kept = [];
        for (var wi2 = 0; wi2 < words.length; wi2++) {
          var wd2 = words[wi2].replace(/[.،,؛;]+$/, '');
          if (!wd2) break;
          if (NAME_STOP.indexOf(wd2) >= 0) break;
          if (/\d/.test(wd2)) break;
          kept.push(wd2);
          if (kept.length === 4) break;
        }
        if (kept.length && NAME_DENY.indexOf(kept[0]) >= 0 && !COMPANY_HEAD.test(kept[0])) return '';
        return kept.join(' ');
      }
      ROLE_RE.lastIndex = 0;
      var rm;
      while ((rm = ROLE_RE.exec(text))) {
        var rraw = (rm[1] || '').trim();
        var rval = takeName(rraw);
        if (rval.length < 3) continue;
        var rrel = rm[0].indexOf(rraw);
        if (rrel < 0) continue;
        var ra = rm.index + rrel, rb = ra + rval.length;
        if (isClaimed(ra, rb)) continue;
        push(COMPANY_HEAD.test(rval.split(' ')[0]) ? 'company_name' : 'person_name', rval, ra, rb,
          { confidence: 'context', note: 'من لقب الطرف' });
      }

      /* 12.7ج «السيد/ محمد …» و«المستأجر/ …» */
      SLASH_RE.lastIndex = 0;
      var sm;
      while ((sm = SLASH_RE.exec(text))) {
        var sraw = (sm[1] || '').trim();
        var sval = takeName(sraw);
        if (sval.length < 3) continue;
        var srel = sm[0].indexOf(sraw);
        if (srel < 0) continue;
        var sa = sm.index + srel, sb = sa + sval.length;
        if (isClaimed(sa, sb)) continue;
        push('person_name', sval, sa, sb, { confidence: 'context', note: 'اسم بعد لقب' });
      }

      /* 12.8 أسماء بعد ألقاب: المريضة …، العميل …، د. … */
      HONOR_RE.lastIndex = 0;
      var hm;
      while ((hm = HONOR_RE.exec(text))) {
        var raw = hm[1] || '';
        var words = raw.split(/\s+/).filter(Boolean);
        var kept = [];
        for (var wi = 0; wi < words.length; wi++) {
          var wd = words[wi];
          if (NAME_STOP.indexOf(wd) >= 0 || NAME_BREAK.indexOf(wd) >= 0) break;
          if (/\d/.test(wd)) break;
          kept.push(wd);
          if (kept.length === 4) break;
        }
        if (!kept.length) continue;
        var nameVal = kept.join(' ');
        if (nameVal.length < 3) continue;
        var rel2 = hm[0].indexOf(raw);
        if (rel2 < 0) continue;
        var na = hm.index + rel2, nb = na + nameVal.length;
        if (isClaimed(na, nb)) continue;
        push('person_name', nameVal, na, nb, { confidence: 'context', note: 'اسم بعد لقب' });
      }

      /* 12.8ب اسم مصري شائع — بس بإشارة قبله (لقب/صفة/فعل/حرف جر ملتصق).
         من غير إشارة الاسم بيتساب: «أنا سعيد بالتعامل» مش اسم شخص. */
      var FIRST_NAMES = ['محمد','احمد','أحمد','محمود','مصطفى','مصطفي','علي','حسن','حسين','ابراهيم','إبراهيم','يوسف','عمر','خالد','طارق','كريم','هشام','شريف','سامي','سامح','وليد','ياسر','علاء','عمرو','أنس','انس','زياد','آدم','ادم','مازن','مالك','سيف','فارس','ياسين','حمدي','مجدي','نبيل','رضا','سعيد','فتحي','عاطف','جمال','صلاح','شعبان','رمضان','منصور','مروان','باسم','اسامة','أسامة','ايمن','أيمن','عادل','عصام','تامر','هاني','حاتم','نادر','شادي','رامي','امير','أمير','عبدالله','سارة','ساره','فاطمة','فاطمه','مريم','نورهان','هدى','هند','دعاء','ايمان','إيمان','آمنة','امنة','منى','منال','سماح','سمية','سلمى','ياسمين','رنا','رهام','شيماء','اميرة','أميرة','نادية','سعاد','عايدة','ليلى','ليلي','هدير','مها','رانيا','نرمين','دينا','بسمة','بسمه','جنى','ملك','حبيبة','رقية','رقيه','اسراء','إسراء','آية','اية','ندى','شروق','صفاء','وفاء','أمل','امل','نهى','سهى','لمياء','غادة','غاده','عبير','سهام','سناء','هالة','هاله','رجاء','نور','رحمة','رحمه','سلام','فوز','نجاح'];
      var FN = {};
      FIRST_NAMES.forEach(function (n) { FN[normalizeArabic(n).text] = true; });
      /* إشارة قبل الاسم: صفة دور، لقب، أو فعل بيقول حاجة عن شخص */
      var NAME_SIGNAL = /(?:اتصلت|اتصل|كلمت|كلم|قابلت|قابل|التقيت|باسم|تحياتي|تحياتى|حضر|حضرت|قال|قالت|وافق|وافقت|طلب|طلبت|بعت|بعتت|وقّع|وقع|أقر|اقر|دفع|سأل|سألت|أجاب|اجاب|أرسل|ارسل|استلم|سلّم|سلم|قرر|رفض|أكد|اكد|شرح|ذكر|أوضح|اوضح|تحدث|تكلم|قدم|رد|المستأجر|المستأجرة|المؤجر|المؤجرة|المالك|الموكل|الموكّل|العميل|العميلة|المريض|المريضة|الطرف|السيد|السيدة|الأستاذ|الأستاذة|الدكتور|الدكتورة|المهندس|المهندسة|البائع|المشتري|المتعاقد|الكفيل|الضامن|الشاهد|الوارث|الوريث|الوصي|المتهم|المدعي|المدعية|الشاكي|الموقّع|الطالب|الطالبة|الزوج|الزوجة|المدير|المسؤول|ولي|الممثل|من|إلى|الى|مع|عن|بخصوص|بشأن|بشان|لدى|لدي)[\s،,.:؛;]*$/;
      /* كلمات مينفعش تبقى جزء من الاسم */
      var NAME_SEQ = /[\u0621-\u064A]{2,}(?:\s+[\u0621-\u064A]{2,}){0,3}/g;
      var ns;
      while ((ns = NAME_SEQ.exec(text))) {
        var seq = ns[0].split(/\s+/);
        var pre = '', base = seq[0];
        var PRE = ['ب', 'ل', 'و', 'ف'];
        for (var pi = 0; pi < PRE.length; pi++) {
          if (base.length > PRE[pi].length && base.indexOf(PRE[pi]) === 0 && FN[normalizeArabic(base.slice(PRE[pi].length)).text]) {
            pre = PRE[pi]; base = base.slice(PRE[pi].length); break;
          }
        }
        if (!FN[normalizeArabic(base).text]) { NAME_SEQ.lastIndex = ns.index + seq[0].length; continue; }
        /* «على/علي/عن/من/في/إلى» قبل كلمة فيها «ال» = حرف جر مش اسم */
        var baseN = normalizeArabic(base).text;
        var PREP_NAMES = ['علي', 'عن', 'من', 'في', 'الي', 'مع', 'بين', 'حتي', 'كل', 'بعض', 'اي', 'أي'];
        var nextTok = seq.length > 1 ? seq[1] : '';
        if (!pre && PREP_NAMES.indexOf(baseN) >= 0 && /^ال/.test(nextTok)) { NAME_SEQ.lastIndex = ns.index + seq[0].length; continue; }
        var before = text.slice(Math.max(0, ns.index - 30), ns.index);
        /* أول الجملة + فعل بعد الاسم = إشارة كفاية («علي جاء امبارح») */
        var atStart = !/[\u0621-\u064A]/.test(before.slice(-1));
        var VERB_AFTER = ['جاء', 'جاءت', 'ذهب', 'ذهبت', 'راح', 'راحت', 'حضر', 'حضرت', 'قال', 'قالت', 'وصل', 'وصلت', 'سافر', 'سافرت', 'اتصل', 'كلم', 'طلب', 'بعت', 'وقع', 'دفع', 'سأل', 'رد', 'رفض', 'وافق', 'أقر', 'اقر'];
        if (!pre && atStart && VERB_AFTER.indexOf(nextTok) >= 0) { /* إشارة */ }
        else if (!pre && !NAME_SIGNAL.test(before)) { NAME_SEQ.lastIndex = ns.index + seq[0].length; continue; }
        var kept3 = [base];
        for (var si2 = 1; si2 < seq.length; si2++) {
          var w4 = seq[si2];
          if (NAME_STOP.indexOf(w4) >= 0 || NAME_BREAK.indexOf(w4) >= 0 || NAME_DENY.indexOf(w4) >= 0) break;
          if (COMPANY_HEAD.test(w4)) break;
          if (/^(بال|كال|لل|وال|فال)/.test(w4)) break;
          kept3.push(w4);
          if (kept3.length === 4) break;
        }
        var val3 = kept3.join(' ');
        var a5 = ns.index + pre.length, b5 = a5 + val3.length;
        if (b5 > text.length) continue;
        if (isClaimed(a5, b5)) continue;
        push('person_name', val3, a5, b5, { confidence: 'context', note: 'اسم بإشارة' });
      }

      /* 12.9 أعمدة الملفات (CSV / Excel) */
      if (parsed.head && parsed.records.length) {
        var colTypes = {};
        parsed.head.forEach(function (h, ci) {
          for (var k = 0; k < COL_MAP.length; k++) {
            if (COL_MAP[k].re.test(h)) { colTypes[ci] = COL_MAP[k].type; break; }
          }
        });
        parsed.records.forEach(function (r) {
          if (!r.cells) return;
          Object.keys(colTypes).forEach(function (ci) {
            var cell = r.cells[+ci];
            if (!cell || !cell.v) return;
            var t = colTypes[ci];
            var v = cell.v.trim();
            if (v.length < 2) return;
            if (isClaimed(cell.a, cell.b) && !dropSensitiveAt(cell.a, cell.b)) return;
            if (['national_id', 'mobile', 'iban', 'tax_card', 'commercial_register', 'case_number', 'power_of_attorney'].indexOf(t) >= 0 && !/\d/.test(v)) return;
            if (!regShapeOk(t, v)) return;
            push(t, v, cell.a, cell.b, { confidence: 'full', note: 'من عمود الملف' });
          });
        });
      }
    });

    /* ---------- 13. التجميع ---------- */
    function blank() { return { total: 0, full: 0, partial: 0, context: 0 }; }
    var byType = {};
    Object.keys(TYPES).forEach(function (t) { byType[t] = blank(); });
    var byPerson = {}, byDay = {}, bySource = {}, typePerson = {};
    var dayKeys = [];

    hits.forEach(function (h) {
      var b = byType[h.type] || (byType[h.type] = blank());
      b.total++;
      if (h.confidence === 'full') b.full++;
      else if (h.confidence === 'partial') b.partial++;
      else b.context++;

      var pk = h.person || '__unknown__';
      byPerson[pk] = byPerson[pk] || { total: 0, types: {} };
      byPerson[pk].total++;
      byPerson[pk].types[h.type] = (byPerson[pk].types[h.type] || 0) + 1;

      if (h.type !== 'sensitive') {
        typePerson[h.type] = typePerson[h.type] || {};
        typePerson[h.type][pk] = (typePerson[h.type][pk] || 0) + 1;
      }

      var dk = h.date || '__unknown__';
      byDay[dk] = (byDay[dk] || 0) + 1;
      if (dk !== '__unknown__' && dayKeys.indexOf(dk) < 0) dayKeys.push(dk);

      bySource[h.source] = (bySource[h.source] || 0) + 1;
    });

    var total = hits.length;
    var identifiable = hits.filter(function (h) { return h.type !== 'sensitive'; }).length;

    /* التقييم */
    var score = 0;
    hits.forEach(function (h) {
      var w = tpl.weight[h.type] || 1;
      score += w * (h.confidence === 'full' ? 1 : (h.confidence === 'partial' ? 0.7 : 0.6));
    });
    var level = score === 0 ? 'none' : score < 10 ? 'low' : score < 40 ? 'medium' : score < 120 ? 'high' : 'critical';

    /* الترتيب */
    hits.sort(function (x, y) {
      var wx = tpl.weight[x.type] || 1, wy = tpl.weight[y.type] || 1;
      if (wx !== wy) return wy - wx;
      return x.start - y.start;
    });

    return {
      sector: sector, sectorName: tpl.name, sectorShort: tpl.short,
      identifiers: tpl.identifiers || [],
      finding: tpl.finding || {},
      files: files.map(function (f) { return f.name; }),
      records: recordsAll.length,
      hits: hits, rejected: rejected,
      total: total, identifiable: identifiable,
      byType: byType, byPerson: byPerson, byDay: byDay, bySource: bySource,
      typePerson: typePerson,
      days: dayKeys.sort(),
      score: Math.round(score), level: level,
      period: {
        from: dayKeys.length ? dayKeys.slice().sort()[0] : null,
        to: dayKeys.length ? dayKeys.slice().sort().slice(-1)[0] : null
      },
      unknownDate: byDay['__unknown__'] || 0,
      unknownPerson: byPerson['__unknown__'] ? byPerson['__unknown__'].total : 0
    };
  }

  return {
    analyze: analyze, parseNID: parseNID, nidCheckDigit: nidCheckDigit,
    ibanMod97: ibanMod97, luhn: luhn, asciiDigits: asciiDigits, maskValue: maskValue,
    parseRecords: parseRecords, SECTORS: SECTORS, TYPES: TYPES, GOV: GOV,
    regShapeOk: regShapeOk,
    SECTOR_ORDER: SECTOR_ORDER, LABEL_RULES: LABEL_RULES,
    classifyPhone: classifyPhone
  };
});
