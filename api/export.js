import { authed, getUser, json } from '../lib/store.js';
import { getEvents } from '../lib/events.js';
import { getTeam } from '../lib/team.js';
import { getKb, totals } from '../lib/kb.js';
import { computeProfile } from '../lib/profile.js';
import { ROLES } from '../lib/roles.js';

const TYPE_AR = {
  question: 'سؤال', answer: 'إجابة', correction: 'تصحيح', rejection: 'رفض',
  doc_upload: 'رفع مستند', doc_delete: 'مسح مستند', scan: 'فحص ملف', member_add: 'إضافة شخص', member_remove: 'شيل شخص'
};

function csvCell(v) {
  const s = v == null ? '' : String(v);
  return '"' + s.replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'method' });
  const uid = authed(req);
  if (!uid) return json(res, 401, { error: 'auth' });
  const user = await getUser(uid);
  if (!user) return json(res, 401, { error: 'auth' });

  try {
    const events = await getEvents(uid);
    const team = await getTeam(uid);
    const kb = await getKb(uid);
    const t = totals(kb);
    const profile = computeProfile(user, team, events, t);
    const format = String((req.query && req.query.format) || 'json');

    if (format === 'csv') {
      const head = ['الوقت', 'الشخص', 'الدور', 'النوع', 'اللي حصل', 'القيمة قبل', 'القيمة بعد', 'مرجع'];
      const lines = [head.map(csvCell).join(',')];
      events.forEach(function (e) {
        lines.push([
          e.at, e.actor && e.actor.name, ROLES[e.actor && e.actor.role] || (e.actor && e.actor.role),
          TYPE_AR[e.type] || e.type, e.what, e.before, e.after,
          e.ref ? Object.keys(e.ref).map(function (k) { return k + '=' + e.ref[k]; }).join(' ') : ''
        ].map(csvCell).join(','));
      });
      res.statusCode = 200;
      res.setHeader('content-type', 'text/csv; charset=utf-8');
      res.setHeader('cache-control', 'no-store');
      res.end('\ufeff' + lines.join('\r\n'));
      return;
    }

    const payload = {
      exportedAt: new Date().toISOString(),
      office: { id: user.id, name: profile.office.name, sector: user.sector, email: user.email, createdAt: user.createdAt },
      counts: profile.counts,
      officeProfile: profile.office,
      people: profile.people,
      sectorProfile: profile.sector,
      learning: profile.learning,
      documents: kb.docs.map(function (d) { return { id: d.id, name: d.name, kind: d.kind, chars: d.chars, chunks: (d.chunks || []).length, addedAt: d.addedAt, addedBy: d.addedBy }; }),
      totals: t,
      events: events
    };
    res.statusCode = 200;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.end(JSON.stringify(payload, null, 2));
  } catch (e) {
    return json(res, 500, { error: 'server', message: 'حصلت مشكلة في السيرفر. جرّب تاني.' });
  }
}
