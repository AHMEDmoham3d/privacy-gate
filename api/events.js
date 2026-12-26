import { authed, getUser, json } from '../lib/store.js';
import { getEvents } from '../lib/events.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'method' });
  const uid = authed(req);
  if (!uid) return json(res, 401, { error: 'auth' });
  const user = await getUser(uid);
  if (!user) return json(res, 401, { error: 'auth' });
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
