import { stateOf, blockedState, RENEW_MESSAGE } from '../lib/billing.js';
import { authed, getUser, json } from '../lib/store.js';
import { keyInfo } from '../lib/extkey.js';
import { getKb, search, buildAnswer, totals } from '../lib/kb.js';
import { getTeam, actorFrom } from '../lib/team.js';
import { addEvents, makeEvent } from '../lib/events.js';
import { modelConfig, composeAnswer, agentReply } from '../lib/model.js';
import { canSpend, spend, planInfo } from '../lib/plan.js';
import { modelGate, gateMessage, MEDICAL } from '../lib/gate.js';
import { redact, redactPassages } from '../lib/redact.js';
import { saveUser } from '../lib/store.js';
import crypto from 'node:crypto';

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'method' });
  const sessionUid = authed(req);
  const info = sessionUid ? null : await keyInfo(req);
  if (info && info.revoked) return json(res, 403, { error: 'revoked', message: 'المفتاح ده مش شغال. المكتب شال العضو أو المفتاح اتغيّر.' });
  const uid = sessionUid || (info && info.uid);
  if (!uid) return json(res, 401, { error: 'auth' });
  const user = await getUser(uid);
  if (!user) return json(res, 401, { error: 'auth' });
  /* حساب موقوف: المساحة والسجل بيتقفلوا — الفحص على الجهاز بيفضل شغال */
  {
    const st = await stateOf(user);
    if (blockedState(st)) return json(res, 402, { error: 'renew', message: RENEW_MESSAGE, subscription: { state: st.state, daysLeft: st.daysLeft || 0 }, scanStillWorks: true });
  }
  /* العضو اللي داخل بمفتاحه بيتحسب باسمه هو — مش باسم اللي هيقوله في الطلب */
  if (info && info.member && req.body) req.body.actorId = info.member.id;

  if (String((req.body || {}).mode || '') === 'agent') {
    const qa = String((req.body || {}).q || '').replace(/\s+/g, ' ').trim().slice(0, 600);
    if (qa.length < 2) return json(res, 400, { error: 'q', message: 'اكتب طلبك.' });
    const cfg = modelConfig();
    const team0 = await getTeam(uid);
    const actor0 = actorFrom(user, team0, (req.body || {}).actorId);
    const qid = 'q' + crypto.randomBytes(6).toString('hex');
    const gate0 = modelGate(user, cfg, { conversation: true });
    if (!gate0.ok) {
      await addEvents(uid, [
        makeEvent(user, actor0, { type: 'question', what: qa, ref: { questionId: qid } }),
        makeEvent(user, actor0, { type: 'answer', what: 'الموديل مش متوصل — مفيش رد', meta: { mode: 'agent', connected: false } })
      ]);
      return json(res, 200, { mode: 'agent', connected: !!cfg.enabled, blocked: gate0.reason, message: gateMessage(gate0.reason), plan: planInfo(user) });
    }
    if (!canSpend(user)) {
      return json(res, 200, { mode: 'agent', connected: true, limitReached: true, message: 'رصيد ردود الموديل خلص الشهر ده.', plan: planInfo(user) });
    }
    const red0 = redact(qa, user.sector);
    const safeQ = red0.text;
    /* المعاينة قبل الإرسال في الوكيل:
       - عيادة/معمل/محاماة: كل رسالة، حتى لو الكاشف ما لقاش حاجة.
       - باقي القطاعات: أول رسالة في المحادثة + أي رسالة فيها حاجة اتعمّت. */
    const body0 = req.body || {};
    const strictSector = MEDICAL.indexOf(user.sector) >= 0;
    const needPreview = body0.previewOk !== true && (strictSector || body0.first === true || red0.removed > 0);
    if (needPreview) {
      return json(res, 200, { mode: 'agent', preview: true, original: qa, safe: safeQ, removed: red0.removed,
        types: red0.types, strict: strictSector, connected: true, plan: planInfo(user) });
    }
    const safeHistory = (Array.isArray((req.body || {}).history) ? req.body.history : []).slice(-8).map(function (m) {
      return { role: m && m.role, text: redact(String((m && m.text) || ''), user.sector).text };
    });
    const out = await agentReply(safeQ, safeHistory, cfg);
    if (!out) {
      return json(res, 200, { mode: 'agent', connected: true, failed: true, message: 'الموديل مردّش. جرّب تاني بعد شوية.', plan: planInfo(user) });
    }
    spend(user);
    await saveUser(user);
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
    const gate = modelGate(user, cfg);
    /* نفس بوابة ask-stream: مفيش نداء موديل على مستندات قبل معاينة مقبولة */
    if (gate.ok && (req.body || {}).previewOk !== true) {
      const rawp = out.results.slice(0, 5).map(function (r) { return { docName: r.docName, chunk: r.i, text: r.text.slice(0, 900) }; });
      const safep = redactPassages(rawp, user.sector);
      const safeQp = redact(q, user.sector).text;
      return json(res, 200, {
        preview: true, question: safeQp, removed: safep.removed, types: safep.types,
        passages: safep.passages.map(function (p2, i) { return { n: i + 1, docName: p2.docName, chunk: p2.chunk, text: p2.text }; }),
        plan: planInfo(user)
      });
    }
    let modelOut = null;
    let modelSkipped = gate.ok ? null : gate.reason;
    if (gate.ok && ans.points.length && canSpend(user)) {
      const raw = out.results.slice(0, 5).map(function (r) { return { docName: r.docName, chunk: r.i, text: r.text.slice(0, 900) }; });
      const safe = redactPassages(raw, user.sector);
      const safeQ = redact(q, user.sector).text;
      modelOut = await composeAnswer(safeQ, safe.passages, cfg);
      if (modelOut) { spend(user); await saveUser(user); } else { modelSkipped = 'model_failed'; }
    } else if (gate.ok && !canSpend(user)) { modelSkipped = 'limit'; }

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
      model: modelOut ? { text: modelOut.text, model: modelOut.model, ms: modelOut.ms, redacted: true } : null,
      modelSkipped: modelSkipped,
      plan: planInfo(user),
      scanned: { chunks: out.total, terms: out.terms },
      totals: t
    });
  } catch (e) {
    return json(res, 500, { error: 'server', message: 'حصلت مشكلة في السيرفر. جرّب تاني.' });
  }
}
