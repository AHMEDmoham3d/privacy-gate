/* صفحة الأدمن: أرقام وحالة بس — مفيش نص مستند ولا نص سؤال ولا أسماء أعضاء.
   الدخول بتوكن أدمن من إعدادات السيرفر، ومقارنة بثابت وقت. */
import crypto from 'node:crypto';
import { json, readIndex, getUser, readJson, writeJson } from '../lib/store.js';
import { getEvents } from '../lib/events.js';
import { getTeam } from '../lib/team.js';
import { getKb, totals } from '../lib/kb.js';

function safeEqual(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  if (!x.length || x.length !== y.length) return false;
  return crypto.timingSafeEqual(x, y);
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'method' });
  const token = String((req.headers['x-admin-token'] || (req.query && req.query.token) || ''));
  if (token.length < 24) return json(res, 401, { error: 'auth', message: 'التوكن لازم ٢٤ حرف على الأقل.' });
  const expected = process.env.ADMIN_TOKEN || '';
  let stored = null;
  try { const f = await readJson('admin/token.json'); stored = f && f.hash ? f.hash : null; } catch (e) { stored = null; }
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  if (expected) {
    if (!safeEqual(token, expected)) return json(res, 401, { error: 'auth', message: 'التوكن غلط.' });
  } else if (stored) {
    if (!safeEqual(hash, stored)) return json(res, 401, { error: 'auth', message: 'التوكن غلط.' });
  } else {
    /* أول مرة: مفيش توكن متظبط — أول توكن بيتبني ويتقفل عليه. بعد كده لازم نفس التوكن. */
    try { await writeJson('admin/token.json', { hash: hash, at: new Date().toISOString() }); }
    catch (e) { return json(res, 500, { error: 'server', message: 'مقدرتش أحفظ توكن الأدمن.' }); }
  }

  try {
    const ids = await readIndex();
    const rows = [];
    for (let i = 0; i < ids.length; i++) {
      const uid = ids[i];
      try {
        const user = await getUser(uid);
        if (!user) continue;
        const [events, team, kb] = await Promise.all([getEvents(uid), getTeam(uid), getKb(uid)]);
        const t = totals(kb);
        const counts = {};
        events.forEach(function (e) { counts[e.type] = (counts[e.type] || 0) + 1; });
        const modelCalls = events.filter(function (e) {
          return e.type === 'answer' && e.meta && String(e.meta.mode || '').indexOf('model') >= 0;
        }).length;
        rows.push({
          id: uid,
          name: user.accountType === 'office' ? (user.officeName || '') : (user.name || ''),
          accountType: user.accountType || 'individual',
          sector: user.sector || 'general',
          createdAt: user.createdAt || null,
          members: (team.members || []).length,
          docs: t.docs, chars: t.chars, chunks: t.chunks,
          questions: counts.question || 0,
          answers: counts.answer || 0,
          corrections: counts.correction || 0,
          scans: counts.scan || 0,
          events: events.length,
          modelCalls: modelCalls,
          consent: user.modelConsent === true,
          optIn: user.modelOptIn === true,
          lastAt: events[0] ? events[0].at : null
        });
      } catch (e) { /* حساب واحد وقع ميفسدش الصفحة */ }
    }
    rows.sort(function (a, b) { return String(b.lastAt || '').localeCompare(String(a.lastAt || '')); });
    const sum = function (k) { return rows.reduce(function (n, r) { return n + (r[k] || 0); }, 0); };
    return json(res, 200, {
      generatedAt: new Date().toISOString(),
      totals: {
        accounts: rows.length,
        offices: rows.filter(function (r) { return r.accountType === 'office'; }).length,
        individuals: rows.filter(function (r) { return r.accountType !== 'office'; }).length,
        members: sum('members'), docs: sum('docs'), questions: sum('questions'),
        answers: sum('answers'), corrections: sum('corrections'), scans: sum('scans'),
        modelCalls: sum('modelCalls'),
        consentOn: rows.filter(function (r) { return r.consent; }).length
      },
      accounts: rows
    });
  } catch (e) {
    return json(res, 500, { error: 'server', message: 'حصلت مشكلة في السيرفر. جرّب تاني.' });
  }
}
