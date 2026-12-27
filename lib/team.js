/* فريق المكتب: كل حدث بيتسجل باسم شخص ودوره. */
import crypto from 'node:crypto';
import { readJson, writeJson } from './store.js';

export { ROLES } from './roles.js';
import { ROLES } from './roles.js';

export function teamPath(uid) { return 'team/' + uid + '.json'; }

export async function getTeam(uid) {
  const t = await readJson(teamPath(uid));
  return t && Array.isArray(t.members) ? t : { members: [] };
}
export async function saveTeam(uid, t) { await writeJson(teamPath(uid), t); }

export function ownerActor(user) {
  const isIndividual = user.accountType === 'individual';
  const name = isIndividual
    ? (user.name || user.email || 'حساب فردي')
    : ((user.officeName && user.officeName.trim()) ? user.officeName.trim() : (user.email || 'صاحب الحساب'));
  return { id: 'owner', name: name, role: isIndividual ? 'individual' : 'owner' };
}

export function actorFrom(user, team, actorId) {
  const id = String(actorId || '');
  if (id && id !== 'owner') {
    const m = (team.members || []).filter(function (x) { return x.id === id; })[0];
    if (m) return { id: m.id, name: m.name, role: m.role };
  }
  return ownerActor(user);
}

export function newMemberId() { return 'm' + crypto.randomBytes(6).toString('hex'); }
