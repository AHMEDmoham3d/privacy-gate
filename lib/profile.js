/* البروفايلات — كل رقم هنا محسوب من الأحداث. مفيش تخمين ومفيش شخصية متخيلة. */
import { tokenize, uniq, normalize } from './arabic.js';
import { ROLES } from './roles.js';

function qKey(e) { return (e.ref && e.ref.questionId) || e.id; }

export function computeProfile(user, team, events, kbTotals, viewerActorId) {
  const counts = {};
  events.forEach(function (e) { counts[e.type] = (counts[e.type] || 0) + 1; });

  /* أكتر اللي بيتسأل عنه: كلمات الأسئلة نفسها (بعد شيل كلمات الوصل). */
  const termCount = {};
  events.filter(function (e) { return e.type === 'question'; }).forEach(function (e) {
    uniq(tokenize(e.what)).forEach(function (t) { termCount[t] = (termCount[t] || 0) + 1; });
  });
  const mostAsked = Object.keys(termCount)
    .map(function (t) { return { term: t, n: termCount[t] }; })
    .sort(function (a, b) { return b.n - a.n; })
    .slice(0, 10);

  /* سؤال ← إجابته ← تصحيحاته/رفضه */
  const qmap = {};
  events.slice().reverse().forEach(function (e) {
    if (e.type === 'question') {
      const k = qKey(e);
      qmap[k] = qmap[k] || { id: k, question: e.what, at: e.at, answers: 0, corrections: [], rejections: 0, noMatch: 0, lastAt: e.at };
      qmap[k].question = e.what;
      qmap[k].at = qmap[k].at || e.at;
      if (e.actor) { qmap[k].actorId = e.actor.id; qmap[k].actorName = e.actor.name; }
    } else if (e.type === 'answer') {
      const k = qKey(e);
      qmap[k] = qmap[k] || { id: k, question: '', at: e.at, answers: 0, corrections: [], rejections: 0, noMatch: 0, lastAt: e.at };
      qmap[k].answers++;
      if (e.meta && e.meta.noMatch) qmap[k].noMatch++;
    } else if (e.type === 'correction') {
      const k = qKey(e);
      qmap[k] = qmap[k] || { id: k, question: e.what, at: e.at, answers: 0, corrections: [], rejections: 0, noMatch: 0, lastAt: e.at };
      qmap[k].corrections.push({ at: e.at, after: e.after, by: e.actor ? e.actor.name : '' });
    } else if (e.type === 'rejection') {
      const k = qKey(e);
      qmap[k] = qmap[k] || { id: k, question: e.what, at: e.at, answers: 0, corrections: [], rejections: 0, noMatch: 0, lastAt: e.at };
      qmap[k].rejections++;
    }
  });
  /* نفس السؤال لو اتسأل أكتر من مرة (من نفس الشخص أو من حد تاني) بيتجمع في صف واحد. */
  const byText = {};
  Object.keys(qmap).forEach(function (k) {
    const q = qmap[k];
    if (!q.question) return;
    const key = normalize(q.question).replace(/\s+/g, ' ');
    if (!byText[key]) {
      byText[key] = { id: q.id, question: q.question, at: q.at, answers: q.answers, corrections: q.corrections.slice(), rejections: q.rejections, noMatch: q.noMatch, lastAt: q.lastAt, times: 1, actorId: q.actorId, actorName: q.actorName };
    } else {
      const m = byText[key];
      m.answers += q.answers; m.rejections += q.rejections; m.noMatch += q.noMatch;
      m.corrections = m.corrections.concat(q.corrections);
      if (q.lastAt > m.lastAt) m.lastAt = q.lastAt;
      m.times++;
    }
  });
  const qs = Object.keys(byText).map(function (k) { return byText[k]; });

  /* الموظف يشوف تقريره هو، وصاحب المكتب يشوف أرقام مش محتوى. */
  const maskFor = function (q) {
    if (!viewerActorId) return { text: q.question, masked: false };
    if (q.actorId && q.actorId === viewerActorId) return { text: q.question, masked: false };
    return { text: 'سؤال من ' + (q.actorName || 'موظف') + ' — النص مخفي', masked: true };
  };

  const mostCorrected = qs.filter(function (q) { return q.corrections.length; })
    .sort(function (a, b) { return b.corrections.length - a.corrections.length; })
    .slice(0, 8)
    .map(function (q) {
      const last = q.corrections.slice().sort(function (a, b) { return a.at < b.at ? -1 : 1; })[q.corrections.length - 1];
      const m = maskFor(q);
      return {
        question: m.text, masked: m.masked, n: q.corrections.length, times: q.times,
        lastAt: last.at, lastFix: last.after || '', by: last.by || ''
      };
    });

  const stillWrong = qs.filter(function (q) {
    if (q.corrections.length) return false;
    return q.rejections > 0 || q.noMatch > 0;
  }).sort(function (a, b) { return (b.rejections + b.noMatch) - (a.rejections + a.noMatch); })
    .slice(0, 8)
    .map(function (q) {
      const m2 = maskFor(q);
      return {
        question: m2.text, masked: m2.masked, at: q.lastAt, times: q.times,
        why: (q.noMatch > 0 && q.rejections > 0) ? 'مفيش إجابة في المستندات، والإجابة اترفضت'
          : (q.noMatch > 0 ? 'مفيش في المستندات حاجة تجاوب عليها' : 'الإجابة اترفضت')
      };
    });

  const questions = counts.question || 0;
  const corrections = counts.correction || 0;

  /* كل شخص: أسئلته، تصحيحاته، مرفوعاته. */
  const people = {};
  const owner = {
    id: 'owner',
    name: user.accountType === 'individual' ? (user.name || user.email || '') : ((user.officeName && user.officeName.trim()) ? user.officeName.trim() : (user.email || '')),
    role: user.accountType === 'individual' ? 'individual' : 'owner'
  };
  const members = (team.members || []).map(function (m) { return { id: m.id, name: m.name, role: m.role }; });
  [owner].concat(members).forEach(function (p) {
    people[p.id] = { id: p.id, name: p.name, role: p.role, roleLabel: ROLES[p.role] || p.role, events: 0, questions: 0, answers: 0, corrections: 0, rejections: 0, uploads: 0, scans: 0, lastAt: null };
  });
  events.forEach(function (e) {
    const a = e.actor || {};
    const id = a.id || 'owner';
    if (!people[id]) people[id] = { id: id, name: a.name || '', role: a.role || '', roleLabel: ROLES[a.role] || a.role || '', events: 0, questions: 0, answers: 0, corrections: 0, rejections: 0, uploads: 0, scans: 0, lastAt: null };
    const p = people[id];
    p.events++;
    if (e.type === 'question') p.questions++;
    if (e.type === 'answer') p.answers++;
    if (e.type === 'correction') p.corrections++;
    if (e.type === 'rejection') p.rejections++;
    if (e.type === 'doc_upload') p.uploads++;
    if (e.type === 'scan') p.scans++;
    if (!p.lastAt || e.at > p.lastAt) p.lastAt = e.at;
  });

  /* آخر ٧ أيام — عدد الأحداث في كل يوم (للرسم الصغير في شاشة المعرفة). */
  const daily = [];
  const today = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today.getTime() - i * 86400000);
    daily.push({ d: d.toISOString().slice(0, 10), n: 0 });
  }
  const dayIdx = {};
  daily.forEach(function (x, i) { dayIdx[x.d] = i; });
  events.forEach(function (e) {
    const k = String(e.at || '').slice(0, 10);
    if (dayIdx[k] != null) daily[dayIdx[k]].n++;
  });

  const office = {
    id: user.id,
    name: owner.name,
    sector: user.sector || 'general',
    members: members.length + 1,
    docs: kbTotals.docs,
    chars: kbTotals.chars,
    chunks: kbTotals.chunks,
    events: events.length,
    questions: questions,
    corrections: corrections,
    rejections: counts.rejection || 0,
    scans: counts.scan || 0,
    uploads: counts.doc_upload || 0,
    correctionRate: questions ? Math.round(corrections / questions * 100) : 0,
    lastAt: events[0] ? events[0].at : null,
    firstAt: events.length ? events[events.length - 1].at : null,
    daily: daily
  };

  const sector = {
    sector: user.sector || 'general',
    events: events.length,
    questions: questions,
    corrections: corrections,
    topTerms: mostAsked.slice(0, 6),
    scope: 'محسوب من أحداث مكتبك انت بس — مش من مكاتب تانية.'
  };

  return {
    office: office,
    people: Object.keys(people).map(function (k) { return people[k]; }).sort(function (a, b) { return b.events - a.events; }),
    sector: sector,
    learning: { mostAsked: mostAsked, mostCorrected: mostCorrected, stillWrong: stillWrong },
    counts: counts
  };
}
