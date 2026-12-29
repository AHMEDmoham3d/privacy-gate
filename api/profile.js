import { authed, getUser, json } from '../lib/store.js';
import { getEvents } from '../lib/events.js';
import { getTeam } from '../lib/team.js';
import { getKb, totals } from '../lib/kb.js';
import { computeProfile } from '../lib/profile.js';
import { ROLES } from '../lib/roles.js';
import { getRollup, topTerms } from '../lib/rollup.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'method' });
  const uid = authed(req);
  if (!uid) return json(res, 401, { error: 'auth' });
  const user = await getUser(uid);
  if (!user) return json(res, 401, { error: 'auth' });
  try {
    const events = await getEvents(uid);
    const team = await getTeam(uid);
    const kb = await getKb(uid);
    const p = computeProfile(user, team, events, totals(kb), (req.query && req.query.actorId) || '');
    /* البروفايل المتخزّن: بيتحدّث مع كل حدث — بنعرضه جنب المحسوب عشان الفرق يبان. */
    const roll = await getRollup(uid);
    const stored = roll ? {
      events: roll.events, byType: roll.byType, firstAt: roll.firstAt, lastAt: roll.lastAt,
      updatedAt: roll.updatedAt, people: Object.keys(roll.byActor).map(function (k) { return roll.byActor[k]; }),
      topTerms: topTerms(roll, 8), days: Object.keys(roll.daily).length
    } : null;
    return json(res, 200, { profile: p, stored: stored, members: team.members, roles: ROLES, eventTotal: events.length });
  } catch (e) {
    return json(res, 500, { error: 'server', message: 'حصلت مشكلة في السيرفر. جرّب تاني.' });
  }
}
