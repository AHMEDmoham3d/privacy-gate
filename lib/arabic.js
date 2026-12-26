/* تطبيع النص العربي + تقطيع لكلمات — مشترك بين البحث والبروفايل. */

const TASHKEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const AR_INDIC = '٠١٢٣٤٥٦٧٨٩';
const FA_INDIC = '۰۱۲۳۴۵۶۷۸۹';

export function normalize(s) {
  let t = String(s == null ? '' : s);
  t = t.replace(TASHKEEL, '').replace(/\u0640/g, '');
  t = t.replace(/[٠-٩]/g, function (d) { return String(AR_INDIC.indexOf(d)); });
  t = t.replace(/[۰-۹]/g, function (d) { return String(FA_INDIC.indexOf(d)); });
  t = t.replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ة/g, 'ه');
  t = t.replace(/[^\p{L}\p{N}\s]+/gu, ' ');
  t = t.replace(/\s+/g, ' ').trim().toLowerCase();
  return t;
}

const STOP = ('من في على عن الي الى إلى مع هذا هذه ذلك تلك التي الذي الذين هو هي هم انا أنا انت أنت نحن كان كانت يكون تكون ' +
  'ما لا لم لن قد كل بعض اي أي او أو ثم حتى لكن بل كما بين عند لدي لدى بعد قبل فوق تحت ' +
  'هنا هناك كيف متى اين أين ماذا لماذا هل نعم كده كدا برضو برضه يعني يبقي يبقى فيه فيها منه منها عليه عليها ' +
  'كام كم ايه إيه فين فينو امتى إمتى ليه ليش ازاي إزاي مين ايش ' +
  'عايز عاوز اعرف ممكن لو بس كمان بردو خلاص طيب عشان علشان ' +
  'the a an of to in on for and or is are was were be been with by at from that this these those it its as ' +
  'what how when where why who which do does did can could should would will').split(/\s+/);

const STOP_SET = new Set(STOP.map(normalize));

/* شيل البادئات الشائعة (ال / وال / بال) — بيتطبق على الطرفين بنفس الشكل. */
export function stem(w) {
  if (w.length > 6 && (w.startsWith('وال') || w.startsWith('بال') || w.startsWith('كال') || w.startsWith('فال'))) return w.slice(3);
  if (w.length > 4 && w.startsWith('ال')) return w.slice(2);
  if (w.length > 5 && w.startsWith('لل')) return w.slice(2);
  return w;
}

export function tokenize(s) {
  const n = normalize(s);
  if (!n) return [];
  const out = [];
  const parts = n.split(' ');
  for (let i = 0; i < parts.length; i++) {
    let w = parts[i];
    if (!w) continue;
    if (STOP_SET.has(w)) continue;
    w = stem(w);
    if (w.length < 2 && !/^\d+$/.test(w)) continue;
    if (STOP_SET.has(w)) continue;
    out.push(w);
  }
  return out;
}

/* تطابق تقريبي: الكلمة تساوي، أو واحدة بداية للتانية لو طولها ٤ على الأقل (بيغطي ال/ال بادئات واللواحق الشائعة). */
/* جذع خفيف: بيشيل لواحق شائعة وهمزة/هاء/ياء في الآخر — عشان «إنهاء» تلاقي «أنهي». */
export function light(w) {
  let x = String(w || '').replace(/(ات|ون|ين|ها|هم)$/, '');
  x = x.replace(/ء$/, '').replace(/[هيىا]$/, '');
  return x;
}

export function tokensMatch(q, d) {
  if (q === d) return true;
  if (q.length >= 4 && d.startsWith(q)) return true;
  if (d.length >= 4 && q.startsWith(d)) return true;
  if (q.length >= 4 && d.length >= 4) {
    const a = light(q), b = light(d);
    if (a.length >= 3 && a === b) return true;
  }
  return false;
}

export function uniq(a) {
  const seen = new Set();
  const out = [];
  a.forEach(function (x) { if (!seen.has(x)) { seen.add(x); out.push(x); } });
  return out;
}
