import { authed, getUser, getLog, saveLog, json } from '../lib/store.js';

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

export default async function handler(req, res) {
  const uid = authed(req);
  if (!uid) return json(res, 401, { error: 'auth' });
  const user = await getUser(uid);
  if (!user) return json(res, 401, { error: 'auth' });

  try {
    if (req.method === 'GET') {
      const log = await getLog(uid);
      return json(res, 200, { scans: log.scans, totals: totals(log.scans) });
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
      const scan = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        at: new Date().toISOString(),
        sector: SECTORS.indexOf(b.sector) >= 0 ? b.sector : user.sector,
        source: String(b.source || '').slice(0, 120),
        sourceKind: b.sourceKind === 'paste' ? 'paste' : 'file',
        chars: Math.min(20000000, parseInt(b.chars, 10) || 0),
        total: total, masked: masked, byType: byType
      };
      const log = await getLog(uid);
      log.scans.unshift(scan);
      if (log.scans.length > MAX) log.scans = log.scans.slice(0, MAX);
      await saveLog(uid, log);
      return json(res, 200, { scan: scan, totals: totals(log.scans) });
    }
    return json(res, 405, { error: 'method' });
  } catch (e) {
    return json(res, 500, { error: 'server', message: 'حصلت مشكلة في السيرفر. جرّب تاني.' });
  }
}
