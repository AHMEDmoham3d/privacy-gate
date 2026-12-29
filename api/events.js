import { gate } from '../lib/guard.js';
import { authed, getUser, json } from '../lib/store.js';
import { getEvents, addEvents, makeEvent } from '../lib/events.js';
import { getTeam, actorFrom } from '../lib/team.js';

export default async function handler(req, res) {
  const uid = await gate(req, res);
  if (!uid) return;
  const user = await getUser(uid);
  if (!user) return json(res, 401, { error: 'auth' });

  /* POST = تصحيح أو رفض إجابة (كان في /api/correct — اتدمج هنا) */
  if (req.method === 'POST') {


  const b = req.body || {};
  const kind = b.kind === 'rejection' ? 'rejection' : 'correction';
  const questionId = String(b.questionId || '');
  const answerId = String(b.answerId || '');
  const text = String(b.text || '').replace(/\s+/g, ' ').trim().slice(0, 500);

  if (!questionId) return json(res, 400, { error: 'ref', message: 'السؤال مش محدد.' });
  if (kind === 'correction' && text.length < 2) return json(res, 400, { error: 'text', message: 'اكتب التصحيح الصح.' });

  try {
    const events = await getEvents(uid);
    const qev = events.filter(function (e) { return e.type === 'question' && e.ref && e.ref.questionId === questionId; })[0];
    if (!qev) return json(res, 404, { error: 'notfound', message: 'السؤال مش موجود في سجل مكتبك.' });
    const aev = events.filter(function (e) { return e.type === 'answer' && e.ref && e.ref.questionId === questionId; })[0];

    const team = await getTeam(uid);
    const actor = actorFrom(user, team, b.actorId);
    await addEvents(uid, [makeEvent(user, actor, {
      type: kind,
      what: qev.what,
      before: aev ? aev.what : 'إجابة',
      after: kind === 'correction' ? text : null,
      ref: { questionId: questionId, answerId: answerId || (aev && aev.ref && aev.ref.answerId) || '' },
      meta: { correctionLen: text.length }
    })]);
    return json(res, 200, { saved: true, kind: kind });
  } catch (e) {
    return json(res, 500, { error: 'server', message: 'حصلت مشكلة في السيرفر. جرّب تاني.' });
  }

  }

  if (req.method !== 'GET') return json(res, 405, { error: 'method' });
  try {
    const events = await getEvents(uid);
    const counts = {};
    events.forEach(function (e) { counts[e.type] = (counts[e.type] || 0) + 1; });
    const limit = Math.min(500, Math.max(1, parseInt((req.query && req.query.limit) || '200', 10) || 200));
    return json(res, 200, { events: events.slice(0, limit), counts: counts, total: events.length });
  } catch (e) {
    return json(res, 500, { error: 'server', message: 'حصلت مشكلة في السيرفر. جرّب تاني.' });
  }
}
