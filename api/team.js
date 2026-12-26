import { authed, getUser, json } from '../lib/store.js';
import { getTeam, saveTeam, newMemberId, actorFrom } from '../lib/team.js';
import { ROLES } from '../lib/roles.js';
import { addEvents, makeEvent } from '../lib/events.js';

export default async function handler(req, res) {
  const uid = authed(req);
  if (!uid) return json(res, 401, { error: 'auth' });
  const user = await getUser(uid);
  if (!user) return json(res, 401, { error: 'auth' });

  try {
    const team = await getTeam(uid);
    if (req.method === 'GET') {
      return json(res, 200, {
        members: team.members,
        owner: { id: 'owner', name: (user.officeName && user.officeName.trim()) ? user.officeName.trim() : user.email, role: 'owner', roleLabel: ROLES.owner },
        roles: ROLES
      });
    }
    if (req.method === 'POST') {
      const b = req.body || {};
      const name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      const role = ROLES[b.role] ? b.role : 'employee';
      if (name.length < 2) return json(res, 400, { error: 'name', message: 'اكتب اسم الشخص.' });
      if (team.members.length >= 50) return json(res, 413, { error: 'many', message: 'الحد ٥٠ شخص للمكتب.' });
      const m = { id: newMemberId(), name: name, role: role, createdAt: new Date().toISOString() };
      team.members.push(m);
      await saveTeam(uid, team);
      const actor = actorFrom(user, team, b.actorId);
      await addEvents(uid, [makeEvent(user, actor, { type: 'member_add', what: name, after: ROLES[role], ref: { memberId: m.id } })]);
      return json(res, 200, { member: m, members: team.members, roles: ROLES });
    }
    if (req.method === 'DELETE') {
      const id = String((req.query && req.query.id) || '');
      const m = team.members.filter(function (x) { return x.id === id; })[0];
      if (!m) return json(res, 404, { error: 'notfound', message: 'الشخص مش موجود.' });
      team.members = team.members.filter(function (x) { return x.id !== id; });
      await saveTeam(uid, team);
      const actor = actorFrom(user, team, (req.query && req.query.actorId) || '');
      await addEvents(uid, [makeEvent(user, actor, { type: 'member_remove', what: m.name, before: ROLES[m.role] || m.role, ref: { memberId: m.id } })]);
      return json(res, 200, { deleted: true, members: team.members });
    }
    return json(res, 405, { error: 'method' });
  } catch (e) {
    return json(res, 500, { error: 'server', message: 'حصلت مشكلة في السيرفر. جرّب تاني.' });
  }
}
