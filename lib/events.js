/* طبقة التسجيل (امتلك ذكائك): كل استخدام بيتسجل بكل أبعاده — مين، دوره، المكتب، القطاع، اللي حصل، القيمة قبل وبعد، الوقت. */
import crypto from 'node:crypto';
import { readJson, writeJson } from './store.js';
import { bump } from './rollup.js';

const MAX_EVENTS = 3000;

export function evPath(uid) { return 'ev/' + uid + '.json'; }

export async function getEvents(uid) {
  const f = await readJson(evPath(uid));
  return f && Array.isArray(f.events) ? f.events : [];
}
export async function saveEvents(uid, list) {
  await writeJson(evPath(uid), { events: list.slice(0, MAX_EVENTS) });
}

export function makeEvent(user, actor, ev) {
  return {
    id: 'ev' + crypto.randomBytes(6).toString('hex'),
    at: new Date().toISOString(),
    office: user.id,
    officeName: user.officeName || '',
    sector: user.sector || 'general',
    actor: { id: actor.id, name: actor.name, role: actor.role },
    type: String(ev.type || 'event'),
    what: String(ev.what || '').slice(0, 600),
    before: ev.before == null ? null : String(ev.before).slice(0, 600),
    after: ev.after == null ? null : String(ev.after).slice(0, 600),
    ref: ev.ref || null,
    meta: ev.meta || null
  };
}

export async function addEvents(uid, list) {
  if (!list.length) return;
  const cur = await getEvents(uid);
  const next = list.concat(cur).slice(0, MAX_EVENTS);
  await saveEvents(uid, next);
  /* البروفايل المتخزّن بيتحدّث هنا — مع الحدث، مش لما حد يفتح الشاشة. */
  try { await bump(uid, list); } catch (e) { /* لو البروفايل وقع، السجل هو الأصل */ }
}
