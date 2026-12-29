/* مفتاح الإضافة: بيتحوّل لهوية على السيرفر — الحساب + العضو (لو المفتاح لعضو).
   نفس الدالة بتستخدمها نقطة الكتابة (scans) ونقطة المساحة (docs/ask). */
import crypto from 'node:crypto';
import { readJson, getUser } from './store.js';
import { getTeam } from './team.js';
import { stateOf, blockedState, RENEW_MESSAGE } from './billing.js';

export async function keyInfo(req) {
  const k = String((req.headers && req.headers['x-ext-key']) || '');
  if (!/^pgx_[0-9a-f]{32}$/.test(k)) return null;
  const h = crypto.createHash('sha256').update(k).digest('hex');
  const idx = await readJson('xk/' + h + '.json');
  if (!idx) return null;
  if (idx.revoked) return { revoked: true };
  if (!idx.uid) return null;
  const u = await getUser(idx.uid);
  if (!u) return null;
  /* حساب موقوف: المفتاح بيفضل موجود لكن مش بيفتح أي مسار على السيرفر */
  try {
    const st = await stateOf(u);
    if (blockedState(st)) return { revoked: true, reason: 'renew', message: RENEW_MESSAGE, uid: u.id, user: u };
  } catch (e) {}
  if (idx.memberId) {
    const team = await getTeam(idx.uid);
    const m = (team.members || []).filter(function (x) { return x.id === idx.memberId; })[0];
    if (!m) return { revoked: true };
    return { uid: u.id, user: u, member: m, hash: h, byKey: true };
  }
  if (u.extKeyHash !== h) return null;
  return { uid: u.id, user: u, member: null, hash: h, byKey: true };
}

/* من بيعمل الطلب: الجلسة (صاحب المكتب) أو مفتاح عضو. العضو مايقدرش ينتحل شخص تاني. */
export async function actorOf(req, fallbackActorId) {
  const info = await keyInfo(req);
  if (info && info.revoked) return { error: 'revoked' };
  if (info && info.uid) return { info: info, uid: info.uid, user: info.user, member: info.member, actorId: info.member ? info.member.id : (fallbackActorId || 'owner') };
  return { info: null, member: null };
}
