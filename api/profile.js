import { stateOf, blockedState, RENEW_MESSAGE } from '../lib/billing.js';
import { authed, getUser, json } from '../lib/store.js';
import { getEvents } from '../lib/events.js';
import { getTeam } from '../lib/team.js';
import { getKb, totals } from '../lib/kb.js';
import { computeProfile } from '../lib/profile.js';
import { ROLES } from '../lib/roles.js';
import { getRollup, topTerms, bump } from '../lib/rollup.js';
import { keyInfo } from '../lib/extkey.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'method' });
  /* جلسة صاحب المكتب، أو مفتاح عضو — والمفتاح بيشوف بياناته هو بس. */
  const sessionUid = authed(req);
  const info = sessionUid ? null : await keyInfo(req);
  if (info && info.revoked) return json(res, 403, { error: 'revoked', message: 'المفتاح ده مش شغال. المكتب شاله أو المفتاح اتغيّر.' });
  const uid = sessionUid || (info && info.uid);
  if (!uid) return json(res, 401, { error: 'auth' });
  const user = await getUser(uid);
  if (!user) return json(res, 401, { error: 'auth' });
  /* حساب موقوف: المساحة والسجل بيتقفلوا — الفحص على الجهاز بيفضل شغال */
  {
    const st = await stateOf(user);
    if (blockedState(st)) return json(res, 402, { error: 'renew', message: RENEW_MESSAGE, subscription: { state: st.state, daysLeft: st.daysLeft || 0 }, scanStillWorks: true });
  }
  const asMember = !sessionUid && info && info.member ? info.member : null;
  try {
    const all = await getEvents(uid);
    /* العضو: أحداثه هو بس — مش نص سؤال حد تاني ولا أرقام حد تاني. */
    const events = asMember ? all.filter(function (e) { return e.actor && e.actor.id === asMember.id; }) : all;
    const team = await getTeam(uid);
    const kb = await getKb(uid);
    const viewer = asMember ? asMember.id : ((req.query && req.query.actorId) || 'owner');
    const p = computeProfile(user, team, events, totals(kb), viewer);
    /* البروفايل المتخزّن: بيتحدّث مع كل حدث — بنعرضه جنب المحسوب عشان الفرق يبان. */
    let roll = await getRollup(uid);
    /* مكتب قديم اتسجلت أحداثه قبل ما البروفايل المتخزّن يوجد: بنبنيه مرة واحدة من السجل. */
    if (!roll && events.length) {
      try { roll = await bump(uid, events.slice().reverse()); } catch (e) { roll = null; }
    }
    const stored = roll ? {
      events: roll.events, byType: roll.byType, firstAt: roll.firstAt, lastAt: roll.lastAt,
      updatedAt: roll.updatedAt, people: Object.keys(roll.byActor).map(function (k) { return roll.byActor[k]; }),
      topTerms: topTerms(roll, 8), days: Object.keys(roll.daily).length
    } : null;
    if (asMember) {
      /* العضو: مفيش قايمة فريق، مفيش أرقام مكتب تخص غيره، ومفيش بروفايل متخزّن للمكتب. */
      p.people = (p.people || []).filter(function (x) { return x.id === asMember.id; });
      p.office = { id: p.office.id, name: p.office.name, sector: p.office.sector, members: p.office.members, docs: p.office.docs, chars: p.office.chars, chunks: p.office.chunks, events: events.length, questions: p.office.questions, corrections: p.office.corrections, correctionRate: p.office.correctionRate, firstAt: p.office.firstAt, lastAt: p.office.lastAt };
      return json(res, 200, {
        profile: p, stored: null, members: [], roles: {},
        member: { id: asMember.id, name: asMember.name, role: asMember.role, department: asMember.department || '' },
        eventTotal: events.length, scope: 'member'
      });
    }
    return json(res, 200, { profile: p, stored: stored, members: team.members, roles: ROLES, eventTotal: events.length });
  } catch (e) {
    return json(res, 500, { error: 'server', message: 'حصلت مشكلة في السيرفر. جرّب تاني.' });
  }
}
