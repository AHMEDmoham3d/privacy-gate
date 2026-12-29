/* البروفايل المتخزّن: بيتحدّث مع كل حدث بدل ما يتحسب من الأول كل مرة.
   الأرقام هنا عدّادات متراكمة من الأحداث نفسها — مصدرها واحد: طبقة التسجيل. */
import { readJson, writeJson } from './store.js';
import { tokenize, uniq } from './arabic.js';

const MAX_TERMS = 400;

export function pfPath(uid) { return 'pf/' + uid + '.json'; }

export async function getRollup(uid) {
  const f = await readJson(pfPath(uid));
  return f && f.events ? f : null;
}

function blank() {
  return {
    events: 0, byType: {}, byActor: {}, daily: {}, terms: {},
    firstAt: null, lastAt: null, updatedAt: null
  };
}

export async function bump(uid, list) {
  if (!list || !list.length) return null;
  const cur = (await getRollup(uid)) || blank();
  list.forEach(function (e) {
    cur.events++;
    cur.byType[e.type] = (cur.byType[e.type] || 0) + 1;

    const a = e.actor || {};
    const id = a.id || 'owner';
    const p = cur.byActor[id] || (cur.byActor[id] = {
      id: id, name: a.name || '', role: a.role || '',
      events: 0, questions: 0, answers: 0, corrections: 0, rejections: 0, uploads: 0, scans: 0, lastAt: null
    });
    if (a.name) p.name = a.name;
    if (a.role) p.role = a.role;
    p.events++;
    if (e.type === 'question') p.questions++;
    if (e.type === 'answer') p.answers++;
    if (e.type === 'correction') p.corrections++;
    if (e.type === 'rejection') p.rejections++;
    if (e.type === 'doc_upload') p.uploads++;
    if (e.type === 'scan') p.scans++;
    if (!p.lastAt || e.at > p.lastAt) p.lastAt = e.at;

    const d = String(e.at || '').slice(0, 10);
    if (d) cur.daily[d] = (cur.daily[d] || 0) + 1;

    if (e.type === 'question') {
      uniq(tokenize(e.what)).forEach(function (t) { cur.terms[t] = (cur.terms[t] || 0) + 1; });
    }

    if (!cur.firstAt || e.at < cur.firstAt) cur.firstAt = e.at;
    if (!cur.lastAt || e.at > cur.lastAt) cur.lastAt = e.at;
  });

  /* سقف للذاكرة: آخر ٦٠ يوم، وأكتر ٤٠٠ كلمة — من غير ما نلمس العدادات الكلية. */
  const days = Object.keys(cur.daily).sort();
  if (days.length > 60) {
    const drop = days.slice(0, days.length - 60);
    drop.forEach(function (d) { delete cur.daily[d]; });
  }
  const terms = Object.keys(cur.terms);
  if (terms.length > MAX_TERMS) {
    terms.sort(function (a, b) { return cur.terms[a] - cur.terms[b]; })
      .slice(0, terms.length - MAX_TERMS)
      .forEach(function (t) { delete cur.terms[t]; });
  }

  cur.updatedAt = new Date().toISOString();
  await writeJson(pfPath(uid), cur);
  return cur;
}

/* أكتر الكلمات تكرارًا في الأسئلة — من العدّاد المتخزّن، مش من الأحداث. */
export function topTerms(roll, n) {
  if (!roll || !roll.terms) return [];
  return Object.keys(roll.terms)
    .map(function (t) { return { term: t, n: roll.terms[t] }; })
    .sort(function (a, b) { return b.n - a.n; })
    .slice(0, n || 10);
}
