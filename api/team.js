import crypto from 'node:crypto';
import { gate } from '../lib/guard.js';
import { authed, getUser, json, writeJson } from '../lib/store.js';
import { getTeam, saveTeam, newMemberId, actorFrom } from '../lib/team.js';
import { ROLES } from '../lib/roles.js';
import { addEvents, makeEvent } from '../lib/events.js';

const DEPTS = ['', 'الاستقبال', 'الأشعة', 'المعمل', 'الصيدلية', 'الحسابات', 'القضايا', 'العقود', 'المراجعة', 'الإدارة'];

function memberKey() {
  return 'pgx_' + crypto.randomBytes(16).toString('hex');
}
function keyHash(k) {
  return crypto.createHash('sha256').update(k).digest('hex');
}
/* الفهرس بيربط الهاش بالحساب والعضو — المفتاح نفسه مش بيتخزن */
async function putKeyIndex(hash, uid, memberId) {
  await writeJson('xk/' + hash + '.json', { uid: uid, memberId: memberId || null, at: new Date().toISOString() });
}
async function revokeKeyIndex(hash) {
  if (!hash) return;
  await writeJson('xk/' + hash + '.json', { uid: null, revoked: true, at: new Date().toISOString() });
}

/* مفيش هاش ولا أي سر في أي رد */
function publicMember(m) {
  return { id: m.id, name: m.name, role: m.role, roleLabel: ROLES[m.role] || m.role,
    department: m.department || '', createdAt: m.createdAt || null, keySet: !!m.extKeyHash };
}

export default async function handler(req, res) {
  const uid = await gate(req, res);
  if (!uid) return;
  const user = await getUser(uid);
  if (!user) return json(res, 401, { error: 'auth' });

  try {
    const team = await getTeam(uid);
    if (req.method === 'GET') {
      return json(res, 200, {
        members: (team.members || []).map(publicMember),
        owner: { id: 'owner', name: (user.officeName && user.officeName.trim()) ? user.officeName.trim() : user.email, role: 'owner', roleLabel: ROLES.owner, department: '' },
        roles: ROLES,
        departments: DEPTS
      });
    }
    if (req.method === 'POST') {
      const b = req.body || {};

      /* إصدار مفتاح جديد لعضو موجود (لو المفتاح ضاع) */
      if (b.action === 'rotate') {
        const id = String(b.memberId || '');
        const m = (team.members || []).filter(function (x) { return x.id === id; })[0];
        if (!m) return json(res, 404, { error: 'notfound', message: 'العضو مش موجود.' });
        await revokeKeyIndex(m.extKeyHash);
        const k = memberKey();
        m.extKeyHash = keyHash(k);
        m.extKeyAt = new Date().toISOString();
        await saveTeam(uid, team);
        await putKeyIndex(m.extKeyHash, uid, m.id);
        await addEvents(uid, [makeEvent(user, actorFrom(user, team, b.actorId), { type: 'member_key', what: m.name, after: 'مفتاح جديد', ref: { memberId: m.id } })]);
        return json(res, 200, { member: publicMember(m), extKey: k });
      }

      const name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      const role = ROLES[b.role] ? b.role : 'employee';
      const department = DEPTS.indexOf(String(b.department || '')) >= 0 ? String(b.department || '') : '';
      if (name.length < 2) return json(res, 400, { error: 'name', message: 'اكتب اسم الشخص.' });
      if ((team.members || []).length >= 50) return json(res, 413, { error: 'many', message: 'الحد ٥٠ شخص للمكتب.' });
      const k = memberKey();
      const m = { id: newMemberId(), name: name, role: role, department: department,
        extKeyHash: keyHash(k), extKeyAt: new Date().toISOString(), createdAt: new Date().toISOString() };
      team.members.push(m);
      await saveTeam(uid, team);
      await putKeyIndex(m.extKeyHash, uid, m.id);
      const actor = actorFrom(user, team, b.actorId);
      await addEvents(uid, [makeEvent(user, actor, { type: 'member_add', what: name, after: (ROLES[role] || role) + (department ? ' · ' + department : ''), ref: { memberId: m.id } })]);
      /* المفتاح بيظهر مرة واحدة بس هنا */
      return json(res, 200, { member: publicMember(m), members: (team.members || []).map(publicMember), roles: ROLES, extKey: k });
    }
    if (req.method === 'DELETE') {
      const id = String((req.query && req.query.id) || '');
      const m = (team.members || []).filter(function (x) { return x.id === id; })[0];
      if (!m) return json(res, 404, { error: 'notfound', message: 'الشخص مش موجود.' });
      /* شيل العضو = مفتاحه يبطل من أول فحص بعده */
      await revokeKeyIndex(m.extKeyHash);
      team.members = (team.members || []).filter(function (x) { return x.id !== id; });
      await saveTeam(uid, team);
      const actor = actorFrom(user, team, (req.query && req.query.actorId) || '');
      await addEvents(uid, [makeEvent(user, actor, { type: 'member_remove', what: m.name, before: ROLES[m.role] || m.role, ref: { memberId: m.id } })]);
      return json(res, 200, { deleted: true, members: team.members.map(publicMember) });
    }
    return json(res, 405, { error: 'method' });
  } catch (e) {
    return json(res, 500, { error: 'server', message: 'حصلت مشكلة في السيرفر. جرّب تاني.' });
  }
}
