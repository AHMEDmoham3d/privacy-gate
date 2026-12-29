import crypto from 'node:crypto';
import { authed, getUser, getLog, saveLog, json, readJson } from '../lib/store.js';
import { stateOf, blockedState, RENEW_MESSAGE } from '../lib/billing.js';
import { getTeam, actorFrom } from '../lib/team.js';
import { addEvents, makeEvent } from '../lib/events.js';
import { ROLES } from '../lib/roles.js';
import { policyFor, SECTOR_AR } from '../lib/policy.js';

const SECTORS = ['clinic', 'lab', 'law', 'accounting', 'general'];
const MAX = 500;

function totals(scans) {
  const t = { scans: scans.length, findings: 0, masked: 0, byType: {}, lastAt: null };
  scans.forEach(function (s) {
    t.findings += s.total || 0;
    t.masked += s.masked || 0;
    Object.keys(s.byType || {}).forEach(function (k) { t.byType[k] = (t.byType[k] || 0) + s.byType[k]; });
    if (!t.lastAt || s.at > t.lastAt) t.lastAt = s.at;
  });
  return t;
}

/* مفتاح الإضافة: معرّف عشوائي، المخزّن هاشه، والفهرس بيوصّل الهاش للحساب والعضو. */
async function keyInfo(req) {
  const k = String(req.headers['x-ext-key'] || '');
  if (!/^pgx_[0-9a-f]{32}$/.test(k)) return null;
  const h = crypto.createHash('sha256').update(k).digest('hex');
  const idx = await readJson('xk/' + h + '.json');
  if (!idx) return null;
  if (idx.revoked) return { revoked: true };
  if (!idx.uid) return null;
  const u = await getUser(idx.uid);
  if (!u) return null;
  /* حساب موقوف: المفتاح مش بيفتح whoami ولا الكتابة — الرسالة بتقول التجديد */
  try {
    const st = await stateOf(u);
    if (blockedState(st)) return { revoked: true, reason: 'renew', message: RENEW_MESSAGE, uid: u.id, user: u };
  } catch (e) {}
  if (idx.memberId) {
    const team = await getTeam(idx.uid);
    const m = (team.members || []).filter(function (x) { return x.id === idx.memberId; })[0];
    if (!m) return { revoked: true };
    return { uid: u.id, user: u, member: m, hash: h };
  }
  if (u.extKeyHash !== h) return null;
  return { uid: u.id, user: u, member: null, hash: h };
}

/* الهوية اللي السيرفر بيرجّعها للإضافة: مين ده وأنهي مكتب وأنهي سياسة.
   مفيش أي حاجة من السجل ولا المستندات ولا أسماء أعضاء تانيين. */
function identityOf(info) {
  const u = info.user;
  const isOffice = u.accountType === 'office';
  const sector = isOffice ? (SECTORS.indexOf(u.sector) >= 0 ? u.sector : 'general') : 'personal';
  const m = info.member;
  const pol = policyFor(sector);
  const out = {
    ok: true,
    at: new Date().toISOString(),
    mode: isOffice ? 'office' : 'individual',
    policy: pol
  };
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

/* أنواع الحساس المعروفة — أي مفتاح بره القايمة بيتجمّع في «other». */
const KNOWN_TYPES = ['national_id', 'mobile', 'landline', 'iban', 'card', 'email', 'address',
  'commercial_register', 'tax_card', 'person_name', 'company_name', 'case_number',
  'power_of_attorney', 'insurance', 'diagnosis', 'test_result', 'doctor', 'sensitive'];
const APP_ORIGIN = 'https://privacy-gate-lac.vercel.app';

export default async function handler(req, res) {
  res.setHeader('access-control-allow-origin', APP_ORIGIN);
  res.setHeader('access-control-allow-headers', 'x-ext-key,content-type,authorization');
  res.setHeader('access-control-allow-methods', 'POST,OPTIONS');
  res.setHeader('vary', 'origin');
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  const sessionUid = authed(req);
  const info = sessionUid ? null : await keyInfo(req);
  if (info && info.reason === 'renew') return json(res, 402, { error: 'renew', message: RENEW_MESSAGE, scanStillWorks: true });
  if (sessionUid) {
    const u0 = await getUser(sessionUid);
    if (u0) {
      const st0 = await stateOf(u0);
      if (blockedState(st0)) return json(res, 402, { error: 'renew', message: RENEW_MESSAGE, subscription: { state: st0.state, daysLeft: st0.daysLeft || 0 }, scanStillWorks: true });
    }
  }
  if (info && info.revoked) return json(res, 403, { error: 'revoked', message: 'المفتاح ده مش شغال. المكتب شال العضو أو المفتاح اتغيّر — اطلب مفتاح جديد.' });

  /* whoami: المفتاح بيقرا هويته بس — مفيش أي بيانات من السجل */
  if (req.method === 'GET' && String((req.query && req.query.whoami) || '') === '1') {
    if (sessionUid) {
      const u0 = await getUser(sessionUid);
      if (!u0) return json(res, 401, { error: 'auth' });
      return json(res, 200, identityOf({ uid: sessionUid, user: u0, member: null }));
    }
    if (!info) return json(res, 401, { error: 'auth' });
    return json(res, 200, identityOf(info));
  }

  const extUid = info ? info.uid : null;
  /* مفتاح الإضافة بيكتب بس. القراءة والمسح بتوكن الحساب. */
  if (extUid && req.method !== 'POST') return json(res, 403, { error: 'scope', message: 'المفتاح ده للكتابة بس.' });
  const uid = sessionUid || extUid;
  if (!uid) return json(res, 401, { error: 'auth' });
  const user = await getUser(uid);
  if (!user) return json(res, 401, { error: 'auth' });

  try {
    if (req.method === 'GET') {
      const log = await getLog(uid);
      return json(res, 200, { scans: log.scans, totals: totals(log.scans) });
    }
    if (req.method === 'DELETE') {
      await saveLog(uid, { scans: [] });
      return json(res, 200, { cleared: true });
    }
    if (req.method === 'POST') {
      const b = req.body || {};
      const total = Math.max(0, Math.min(100000, parseInt(b.total, 10) || 0));
      const masked = Math.max(0, Math.min(100000, parseInt(b.masked, 10) || 0));
      const byType = {};
      if (b.byType && typeof b.byType === 'object') {
        Object.keys(b.byType).slice(0, 40).forEach(function (k) {
          const v = parseInt(b.byType[k], 10) || 0;
          if (v <= 0) return;
          const key = KNOWN_TYPES.indexOf(k) >= 0 ? k : 'other';
          byType[key] = Math.min((byType[key] || 0) + v, 100000);
        });
      }
      /* من الإضافة: الاسم بيتبنى من الدومين بس — مفيش نص حر في السجل. */
      let label = String(b.label || '').trim().slice(0, 60);
      if (extUid) {
        const host = String(b.host || '').replace(/^www\./i, '').toLowerCase().slice(0, 80);
        label = /^[a-z0-9][a-z0-9.-]{2,80}\.[a-z]{2,12}$/.test(host) ? ('صفحة · ' + host) : 'فحص من الإضافة';
      }
      /* اسم الملف نفسه ما بيتخزنش: hash + الامتداد بس، والاسم اللي المكتب بيكتبه هو اللي بيظهر. */
      const scan = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        at: new Date().toISOString(),
        sector: SECTORS.indexOf(b.sector) >= 0 ? b.sector : user.sector,
        label: label,
        sourceHash: /^[0-9a-f]{16,64}$/i.test(String(b.sourceHash || '')) ? String(b.sourceHash).toLowerCase() : '',
        sourceExt: String(b.sourceExt || '').replace(/[^.a-z0-9]/gi, '').slice(0, 10).toLowerCase(),
        sourceKind: b.sourceKind === 'paste' ? 'paste' : (b.sourceKind === 'page' ? 'page' : 'file'),
        chars: Math.min(20000000, parseInt(b.chars, 10) || 0),
        total: total, masked: masked, byType: byType
      };
      /* قرار واحد لكل رسالة: نفس messageId بيكمّل نفس الصف بدل ما يعمل صف جديد */
      const DECISIONS = ['sent_masked', 'sent_raw', 'edited', 'cancelled'];
      const decision = DECISIONS.indexOf(String(b.decision || '')) >= 0 ? String(b.decision) : '';
      const messageId = /^m[0-9a-z]{6,40}$/.test(String(b.messageId || '')) ? String(b.messageId) : '';
      scan.messageId = messageId;
      scan.decision = decision;
      /* الصف بيتنسب للعضو اللي مفتاحه بعت — مش للحساب كله */
      if (info && info.member) {
        scan.actor = { name: info.member.name, role: info.member.role,
          roleLabel: ROLES[info.member.role] || info.member.role, department: info.member.department || '' };
      }
      if (messageId) {
        const log0 = await getLog(uid);
        const idx = log0.scans.findIndex(function (x) { return x.messageId === messageId; });
        if (idx >= 0) {
          if (decision) log0.scans[idx].decision = decision;
          log0.scans[idx].decidedAt = new Date().toISOString();
          await saveLog(uid, log0);
          return json(res, 200, { scan: log0.scans[idx], updated: true });
        }
      }
      const log = await getLog(uid);
      log.scans.unshift(scan);
      if (log.scans.length > MAX) log.scans = log.scans.slice(0, MAX);
      await saveLog(uid, log);
      /* نفس الفحص بيتسجل كحدث في طبقة التسجيل كمان (امتلك ذكائك). */
      try {
        const team = await getTeam(uid);
        const actor = (info && info.member)
          ? { id: info.member.id, name: info.member.name, role: info.member.role }
          : actorFrom(user, team, b.actorId);
        await addEvents(uid, [makeEvent(user, actor, {
          type: 'scan',
          what: scan.label || 'فحص ملف',
          before: 'قبل الفحص',
          after: scan.total + ' عنصر في ' + scan.chars + ' حرف',
          ref: { scanId: scan.id },
          meta: { byType: byType, sector: scan.sector, sourceKind: scan.sourceKind }
        })]);
      } catch (e) { /* الفحص نفسه نجح — التسجيل في الأحداث مايفشلش العملية */ }
      return json(res, 200, { scan: scan, totals: totals(log.scans) });
    }
    return json(res, 405, { error: 'method' });
  } catch (e) {
    return json(res, 500, { error: 'server', message: 'حصلت مشكلة في السيرفر. جرّب تاني.' });
  }
}
