/* مفتاح الإضافة: بيتحوّل لهوية على السيرفر — الحساب + العضو (لو المفتاح لعضو).
   نفس الدالة بتستخدمها نقطة الكتابة (scans) ونقطة المساحة (docs/ask). */
import crypto from 'node:crypto';
import { readJson, getUser } from './store.js';
import { getTeam } from './team.js';
import { stateOf, blockedState, RENEW_MESSAGE } from './billing.js';
import { authed } from './store.js';
import { policyFor, SECTOR_AR } from './policy.js';
import { ROLES } from './roles.js';

/* الهاش الوحيد للمفاتيح — أي مكان تاني لازم يستخدم دي، مش يعيد كتابتها */
export function keyHash(k) {
  return crypto.createHash('sha256').update(String(k || '')).digest('hex');
}

export async function keyInfo(req) {
  const k = String((req.headers && req.headers['x-ext-key']) || '');
  if (!/^pgx_[0-9a-f]{32}$/.test(k)) return null;
  const h = keyHash(k);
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

/* ============ نقطة واحدة لكل فحص هوية ============
   جلسة أو مفتاح إضافة → نفس الشكل، ونفس فحص الاشتراك، ونفس رسائل الرفض.
   أي نقطة API جديدة لازم تستخدم دي، مش تكرر الفحص. */
export async function resolve(req) {
  const sessionUid = authed(req);
  if (sessionUid) {
    const user = await getUser(sessionUid);
    if (!user) return { ok: false, code: 401, body: { error: 'auth' } };
    const st = await stateOf(user);
    if (blockedState(st)) {
      return { ok: false, code: 402, body: { error: 'renew', message: RENEW_MESSAGE, subscription: { state: st.state, daysLeft: st.daysLeft || 0 }, scanStillWorks: true } };
    }
    return { ok: true, uid: sessionUid, user: user, member: null, byKey: false, info: null };
  }
  const info = await keyInfo(req);
  if (!info) return { ok: false, code: 401, body: { error: 'auth' } };
  if (info.revoked) {
    if (info.reason === 'renew') return { ok: false, code: 402, body: { error: 'renew', message: RENEW_MESSAGE, scanStillWorks: true } };
    return { ok: false, code: 403, body: { error: 'revoked', message: 'المفتاح ده مش شغال. المكتب شال العضو أو المفتاح اتغيّر — اطلب مفتاح جديد.' } };
  }
  return { ok: true, uid: info.uid, user: info.user, member: info.member, byKey: true, info: info };
}

/* الهوية اللي السيرفر بيرجّعها للإضافة: مين ده وأنهي مكتب وأنهي سياسة.
   مفيش أي حاجة من السجل ولا المستندات ولا أسماء أعضاء تانيين. */
export function identityOf(who) {
  const u = who.user;
  const SECTORS = ['clinic', 'lab', 'law', 'accounting', 'general'];
  const isOffice = u.accountType === 'office';
  const sector = isOffice ? (SECTORS.indexOf(u.sector) >= 0 ? u.sector : 'general') : 'personal';
  const m = who.member;
  const pol = policyFor(sector);
  const out = { ok: true, at: new Date().toISOString(), mode: isOffice ? 'office' : 'individual', policy: pol };
  if (isOffice) {
    out.office = { name: (u.officeName || '').trim(), sector: sector, sectorLabel: SECTOR_AR[sector] || sector };
    out.member = {
      name: m ? m.name : ((u.name || '').trim() || (u.officeName || '').trim() || 'صاحب المكتب'),
      role: m ? m.role : 'owner',
      roleLabel: ROLES[m ? m.role : 'owner'] || 'صاحب المكتب',
      department: m ? (m.department || '') : ''
    };
  } else {
    out.office = null;
    out.member = { name: (u.name || '').trim(), role: 'individual', roleLabel: 'حساب فردي', department: '' };
  }
  return out;
}
