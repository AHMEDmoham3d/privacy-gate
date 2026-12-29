/* نفس إجابة /api/ask لكن ستريمنج: أول جزء يوصل قبل ما الحساب يخلص كله، وكل خطوة باينة.
   مفيش موديل — الإجابة من جمل المستندات، والستريمنج بيوصّل الجملة الأولى بدري. */
import crypto from 'node:crypto';
import { gate } from '../lib/guard.js';
import { authed, getUser, json } from '../lib/store.js';
import { getKb, search, buildAnswer, totals } from '../lib/kb.js';
import { getTeam, actorFrom } from '../lib/team.js';
import { addEvents, makeEvent } from '../lib/events.js';
import { modelConfig, composeAnswer } from '../lib/model.js';
import { canSpend, spend, planInfo } from '../lib/plan.js';
import { modelGate } from '../lib/gate.js';
import { redact, redactPassages } from '../lib/redact.js';
import { saveUser } from '../lib/store.js';

export const config = { api: { bodyParser: { sizeLimit: '1mb' } } };

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'method' });
  const uid = await gate(req, res);
  if (!uid) return;
  const user = await getUser(uid);
  if (!user) return json(res, 401, { error: 'auth' });

  const q = String((req.body || {}).q || '').replace(/\s+/g, ' ').trim().slice(0, 400);
  if (q.length < 2) return json(res, 400, { error: 'q', message: 'اكتب سؤال.' });

  res.statusCode = 200;
  res.setHeader('content-type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('cache-control', 'no-store, no-transform');
  res.setHeader('x-accel-buffering', 'no');
  if (res.flushHeaders) res.flushHeaders();
  const send = function (o) { try { res.write(JSON.stringify(o) + '\n'); } catch (e) {} };

  const started = Date.now();
  try {
    send({ type: 'step', text: 'بفتح مستندات المكتب…', ms: Date.now() - started });
    const kb = await getKb(uid);
    const t = totals(kb);
    if (!kb.docs.length) {
      send({ type: 'error', error: 'nodocs', message: 'مفيش مستندات في مساحة المكتب. ارفع مستند الأول عشان أقدر أجاوب منه.' });
      return res.end();
    }
    send({ type: 'step', text: 'بدور في ' + t.chunks + ' مقطع…', ms: Date.now() - started });

    const out = search(kb, q, 40);
    const ans = buildAnswer(q, out);
    const cfg = modelConfig();
    send({ type: 'step', text: ans.answered ? 'لقيت ' + ans.points.length + ' جملة — بجهز الإجابة' : 'مفيش تغطية كفاية للسؤال', ms: Date.now() - started });

    const team = await getTeam(uid);
    const actor = actorFrom(user, team, (req.body || {}).actorId);
    const questionId = 'q' + crypto.randomBytes(6).toString('hex');
    const answerId = 'a' + crypto.randomBytes(6).toString('hex');

    send({
      type: 'meta', questionId: questionId, answerId: answerId, question: q,
      answered: ans.answered, noMatch: !ans.answered, confidence: ans.confidence,
      coverage: ans.coverage || 0, mode: 'extractive', model: cfg.enabled ? cfg.model : null, plan: planInfo(user),
      scanned: { chunks: out.total, terms: out.terms },
      totals: t
    });

    /* الجملة الأولى بتوصل لوحدها — ده اللي بيخلي أول كلمة تظهر بدري. */
    const points = ans.answered ? ans.points : [];
    const closest = ans.answered ? [] : (ans.closest || []);
    const emit = function (p, kind, i) {
      const src = out.results.filter(function (r) { return r.docId === p.docId && r.i === p.chunk; })[0];
      const chunkText = src ? src.text : p.text;
      const at = chunkText.indexOf(p.text);
      send({
        type: kind, index: i, text: p.text, docName: p.docName, docId: p.docId, chunk: p.chunk,
        start: at >= 0 ? at : 0, chunkText: chunkText.slice(0, 1400), ms: Date.now() - started
      });
    };
    points.forEach(function (p, i) { emit(p, 'point', i); });
    closest.forEach(function (p, i) { emit(p, 'closest', i); });

    send({
      type: 'sources',
      sources: out.results.slice(0, 6).map(function (r) {
        return { docId: r.docId, docName: r.docName, chunk: r.i, score: Math.round(r.score * 100) / 100, snippet: r.text.slice(0, 400) };
      })
    });

    /* موديل اختياري: بيشتغل بس لو فيه مفتاح في متغير بيئة. لو فشل، الإجابة الاستخراجية بتفضل زي ما هي. */
    let modelOut = null;
    const gate = modelGate(user, cfg);
    /* معاينة قبل أول نداء: النص المستبدل بالظبط، من غير موديل ومن غير خصم */
    if (gate.ok && (req.body || {}).preview === true) {
      const rawp = out.results.slice(0, 5).map(function (r) { return { docName: r.docName, chunk: r.i, text: r.text.slice(0, 900) }; });
      const safep = redactPassages(rawp, user.sector);
      const safeQp = redact(q, user.sector).text;
      send({ type: 'preview', question: safeQp, removed: safep.removed, types: safep.types,
        passages: safep.passages.map(function (p2, i) { return { n: i + 1, docName: p2.docName, chunk: p2.chunk, text: p2.text }; }) });
      send({ type: 'done', questionId: questionId, answerId: answerId, ms: Date.now() - started, answered: ans.answered, plan: planInfo(user), previewOnly: true });
      res.end();
      return;
    }
    if (gate.ok && points.length && !canSpend(user)) {
      send({ type: 'model_limit', message: 'خلصت حركات الموديل في خطتك الشهر ده. الإجابة اللي تحت من مقاطعك نفسها — وكل حاجة تانية في المنتج شغالة عادي.', plan: planInfo(user) });
    } else if (gate.ok && points.length) {
      send({ type: 'step', text: 'بعمّي المعرّفات وبصيغ الإجابة بموديل…', ms: Date.now() - started });
      const raw = out.results.slice(0, 5).map(function (r) { return { docName: r.docName, chunk: r.i, text: r.text.slice(0, 900) }; });
      const safe = redactPassages(raw, user.sector);
      const safeQ = redact(q, user.sector).text;
      const passages = safe.passages;
      modelOut = await composeAnswer(safeQ, passages, cfg);
      if (modelOut) {
        spend(user);
        await saveUser(user);
        send({ type: 'model', text: modelOut.text, model: modelOut.model, ms: modelOut.ms, plan: planInfo(user),
          passages: passages.map(function (p, i) { return { n: i + 1, docName: p.docName, chunk: p.chunk }; }) });
      } else {
        send({ type: 'model_failed', message: 'الموديل مش راضي يرد — الإجابة اللي تحت من المقاطع نفسها.' });
      }
    }

    const summary = !ans.answered
      ? 'مفيش في المستندات حاجة بتجاوب على السؤال (تغطية ' + (ans.coverage || 0) + '%)'
      : 'إجابة من ' + ans.points.length + ' جملة من ' + new Set(ans.points.map(function (p) { return p.docName; })).size + ' مستند';

    await addEvents(uid, [
      makeEvent(user, actor, { type: 'question', what: q, ref: { questionId: questionId } }),
      makeEvent(user, actor, {
        type: 'answer', what: summary, after: points.map(function (p) { return p.text; }).join(' | ').slice(0, 600),
        ref: { questionId: questionId, answerId: answerId },
        meta: { points: points.length, confidence: ans.confidence, coverage: ans.coverage || 0, noMatch: !ans.answered, mode: modelOut ? 'model+extractive' : 'extractive', stream: true }
      })
    ]);

    send({ type: 'done', questionId: questionId, answerId: answerId, ms: Date.now() - started, answered: ans.answered, plan: planInfo(user) });
    res.end();
  } catch (e) {
    send({ type: 'error', error: 'server', message: 'حصلت مشكلة في السيرفر. جرّب تاني.' });
    try { res.end(); } catch (e2) {}
  }
}
