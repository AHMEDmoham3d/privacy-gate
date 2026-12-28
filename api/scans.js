import crypto from 'node:crypto';
import { authed, getUser, getLog, saveLog, json } from '../lib/store.js';
import { getTeam, actorFrom } from '../lib/team.js';
import { addEvents, makeEvent } from '../lib/events.js';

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

/* الإضافة بتبعت بمفتاحها، مش بتوكن الجلسة. المفتاح شكله pgx_<uid>_<hex> والمخزّن هاشه بس. */
async function uidFromExtKey(req) {
  const k = String(req.headers['x-ext-key'] || '');
  const m = /^pgx_([A-Za-z0-9]{4,40})_([0-9a-f]{24})$/.exec(k);
  if (!m) return null;
  const u = await getUser(m[1]);
  if (!u || !u.extKeyHash) return null;
  const h = crypto.createHash('sha256').update(k).digest('hex');
  return h === u.extKeyHash ? u.id : null;
}

export default async function handler(req, res) {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-headers', 'x-ext-key,content-type,authorization');
  res.setHeader('access-control-allow-methods', 'GET,POST,DELETE,OPTIONS');
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  const uid = authed(req) || await uidFromExtKey(req);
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
          if (v > 0) byType[String(k).slice(0, 40)] = Math.min(v, 100000);
        });
      }
      /* اسم الملف نفسه ما بيتخزنش: hash + الامتداد بس، والاسم اللي المكتب بيكتبه هو اللي بيظهر. */
      const scan = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        at: new Date().toISOString(),
        sector: SECTORS.indexOf(b.sector) >= 0 ? b.sector : user.sector,
        label: String(b.label || '').trim().slice(0, 60),
        sourceHash: /^[0-9a-f]{16,64}$/i.test(String(b.sourceHash || '')) ? String(b.sourceHash).toLowerCase() : '',
        sourceExt: String(b.sourceExt || '').replace(/[^.a-z0-9]/gi, '').slice(0, 10).toLowerCase(),
        sourceKind: b.sourceKind === 'paste' ? 'paste' : (b.sourceKind === 'page' ? 'page' : 'file'),
        chars: Math.min(20000000, parseInt(b.chars, 10) || 0),
        total: total, masked: masked, byType: byType
      };
      const log = await getLog(uid);
      log.scans.unshift(scan);
      if (log.scans.length > MAX) log.scans = log.scans.slice(0, MAX);
      await saveLog(uid, log);
      /* نفس الفحص بيتسجل كحدث في طبقة التسجيل كمان (امتلك ذكائك). */
      try {
        const team = await getTeam(uid);
        const actor = actorFrom(user, team, b.actorId);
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
