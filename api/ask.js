import { authed, getUser, json } from '../lib/store.js';
import { getKb, search, buildAnswer, totals } from '../lib/kb.js';
import { getTeam, actorFrom } from '../lib/team.js';
import { addEvents, makeEvent } from '../lib/events.js';
import { modelConfig, composeAnswer, agentReply } from '../lib/model.js';
import { canSpend, spend, planInfo } from '../lib/plan.js';
import { saveUser } from '../lib/store.js';
import crypto from 'node:crypto';

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'method' });
  const uid = authed(req);
  if (!uid) return json(res, 401, { error: 'auth' });
  const user = await getUser(uid);
  if (!user) return json(res, 401, { error: 'auth' });

  if (String((req.body || {}).mode || '') === 'agent') {
    const qa = String((req.body || {}).q || '').replace(/\s+/g, ' ').trim().slice(0, 600);
    if (qa.length < 2) return json(res, 400, { error: 'q', message: 'اكتب طلبك.' });
    const cfg = modelConfig();
    const team0 = await getTeam(uid);
    const actor0 = actorFrom(user, team0, (req.body || {}).actorId);
    const qid = 'q' + crypto.randomBytes(6).toString('hex');
    if (!cfg.enabled) {
      await addEvents(uid, [
        makeEvent(user, actor0, { type: 'question', what: qa, ref: { questionId: qid } }),
        makeEvent(user, actor0, { type: 'answer', what: 'الموديل مش متوصل — مفيش رد', meta: { mode: 'agent', connected: false } })
      ]);
      return json(res, 200, { mode: 'agent', connected: false, message: 'الموديل مش متوصل.', plan: planInfo(user) });
    }
    if (!canSpend(user)) {
      return json(res, 200, { mode: 'agent', connected: true, limitReached: true, message: 'رصيد ردود الموديل خلص الشهر ده.', plan: planInfo(user) });
    }
    spend(user);
    await saveUser(user);
    const out = await agentReply(qa, (req.body || {}).history || [], cfg);
    if (!out) {
      return json(res, 200, { mode: 'agent', connected: true, failed: true, message: 'الموديل مردّش. جرّب تاني بعد شوية.', plan: planInfo(user) });
    }
    await addEvents(uid, [
      makeEvent(user, actor0, { type: 'question', what: qa, ref: { questionId: qid } }),
      makeEvent(user, actor0, { type: 'answer', what: out.text.slice(0, 300), meta: { mode: 'agent', connected: true, model: out.model, ms: out.ms } })
    ]);
    return json(res, 200, { mode: 'agent', connected: true, text: out.text, model: out.model, ms: out.ms, plan: planInfo(user) });
  }

  const q = String((req.body || {}).q || '').replace(/\s+/g, ' ').trim().slice(0, 400);
  if (q.length < 2) return json(res, 400, { error: 'q', message: 'اكتب سؤال.' });

  try {
    const kb = await getKb(uid);
    const t = totals(kb);
    if (!kb.docs.length) {
      return json(res, 200, { error: 'nodocs', message: 'مفيش مستندات في مساحة المكتب. ارفع مستند الأول عشان أقدر أجاوب منه.', totals: t });
    }

    const out = search(kb, q, 40);
    const ans = buildAnswer(q, out);
    const cfg = modelConfig();
    let modelOut = null;
    if (cfg.enabled && ans.points.length && canSpend(user)) {
      spend(user);
      await saveUser(user);
      const passages = out.results.slice(0, 5).map(function (r) { return { docName: r.docName, chunk: r.i, text: r.text.slice(0, 900) }; });
      modelOut = await composeAnswer(q, passages, cfg);
    }

    const team = await getTeam(uid);
    const actor = actorFrom(user, team, (req.body || {}).actorId);

    const questionId = 'q' + crypto.randomBytes(6).toString('hex');
    const answerId = 'a' + crypto.randomBytes(6).toString('hex');
    const noMatch = !ans.answered;
    const summary = noMatch
      ? 'مفيش في المستندات حاجة بتجاوب على السؤال (تغطية ' + (ans.coverage || 0) + '%)'
      : 'إجابة من ' + ans.points.length + ' جملة من ' + new Set(ans.points.map(function (p) { return p.docName; })).size + ' مستند';

    await addEvents(uid, [
      makeEvent(user, actor, { type: 'question', what: q, ref: { questionId: questionId } }),
      makeEvent(user, actor, {
        type: 'answer', what: summary, after: ans.points.map(function (p) { return p.text; }).join(' | ').slice(0, 600),
        ref: { questionId: questionId, answerId: answerId },
        meta: { points: ans.points.length, docs: new Set(ans.points.map(function (p) { return p.docName; })).size, confidence: ans.confidence, coverage: ans.coverage || 0, noMatch: noMatch, mode: modelOut ? 'model+extractive' : ans.mode }
      })
    ]);

    return json(res, 200, {
      questionId: questionId, answerId: answerId, question: q,
      mode: ans.mode, confidence: ans.confidence, coverage: ans.coverage || 0,
      noMatch: noMatch,
      answered: ans.answered,
      points: ans.points.map(function (p) { return { text: p.text, docName: p.docName, docId: p.docId, chunk: p.chunk }; }),
      closest: (ans.closest || []).map(function (p) { return { text: p.text, docName: p.docName, docId: p.docId, chunk: p.chunk }; }),
      sources: out.results.slice(0, 6).map(function (r) {
        return { docId: r.docId, docName: r.docName, chunk: r.i, score: Math.round(r.score * 100) / 100, snippet: r.text.slice(0, 400) };
      }),
      model: modelOut ? { text: modelOut.text, model: modelOut.model, ms: modelOut.ms } : null,
      plan: planInfo(user),
      scanned: { chunks: out.total, terms: out.terms },
      totals: t
    });
  } catch (e) {
    return json(res, 500, { error: 'server', message: 'حصلت مشكلة في السيرفر. جرّب تاني.' });
  }
}
