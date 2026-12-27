/* «اسحب عقلك» — تصدير عقل شخص واحد: بروفايله + اللي اتعلمه من استخدامه هو بس.
   مش محتوى المكتب كله: أحداث الشخص ده لوحده، ومعاها ملخص مقروء. */
import { authed, getUser, json } from '../lib/store.js';
import { getEvents } from '../lib/events.js';
import { getTeam, actorFrom } from '../lib/team.js';
import { getKb } from '../lib/kb.js';
import { computeProfile } from '../lib/profile.js';
import { ROLES } from '../lib/roles.js';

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
    const actor = actorFrom(user, team, (req.query && req.query.actorId) || '');
    const mine = events.filter(function (e) { return e.actor && e.actor.id === actor.id; });
    const prof = computeProfile(user, team, mine, { docs: 0, chars: 0, chunks: 0 });

    const person = (prof.people || []).filter(function (p) { return p.id === actor.id; })[0] || {
      id: actor.id, name: actor.name, role: actor.role, events: 0, questions: 0, corrections: 0
    };

    const docs = (kb.docs || []).filter(function (d) { return d.addedBy === actor.name; })
      .map(function (d) { return { name: d.name, kind: d.kind, chars: d.chars, addedAt: d.addedAt }; });

    const payload = {
      kind: 'ulmi-own-intelligence',
      version: 1,
      exportedAt: new Date().toISOString(),
      person: {
        name: actor.name,
        role: actor.role,
        roleLabel: ROLES[actor.role] || actor.role,
        sector: user.sector || 'general',
        office: user.accountType === 'office' ? (user.officeName || '') : '',
        accountType: user.accountType,
        since: mine.length ? mine[mine.length - 1].at : null
      },
      learned: {
        events: mine.length,
        questions: person.questions || 0,
        answers: person.answers || 0,
        corrections: person.corrections || 0,
        rejections: person.rejections || 0,
        scans: person.scans || 0,
        uploads: person.uploads || 0,
        correctionRate: person.questions ? Math.round((person.corrections || 0) / person.questions * 100) : 0,
        topTopics: (prof.learning && prof.learning.mostAsked) ? prof.learning.mostAsked.slice(0, 15) : [],
        correctedQuestions: (prof.learning && prof.learning.mostCorrected) ? prof.learning.mostCorrected : [],
        openQuestions: (prof.learning && prof.learning.stillWrong) ? prof.learning.stillWrong : []
      },
      documents: docs,
      events: mine
    };

    res.statusCode = 200;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.end(JSON.stringify(payload, null, 2));
  } catch (e) {
    return json(res, 500, { error: 'server', message: 'حصلت مشكلة في السيرفر. جرّب تاني.' });
  }
}
