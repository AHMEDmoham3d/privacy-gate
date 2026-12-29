import { gate } from '../lib/guard.js';
import { authed, getUser, json } from '../lib/store.js';
import { getEvents } from '../lib/events.js';
import { getTeam } from '../lib/team.js';
import { getKb, totals } from '../lib/kb.js';
import { computeProfile } from '../lib/profile.js';
import { ROLES } from '../lib/roles.js';
import { actorFrom } from '../lib/team.js';
import crypto from 'node:crypto';

const TYPE_AR = {
  question: 'سؤال', answer: 'إجابة', correction: 'تصحيح', rejection: 'رفض',
  doc_upload: 'رفع مستند', doc_delete: 'مسح مستند', scan: 'فحص ملف', member_add: 'إضافة شخص', member_remove: 'شيل شخص'
};

function csvCell(v) {
  const s = v == null ? '' : String(v);
  return '"' + s.replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';
}


/* ============ تقرير الالتزام: سجل مش شهادة ============ */
function esc(x) {
  return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function arDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  const p = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '/' + p(d.getMonth() + 1) + '/' + p(d.getDate()) + ' — ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
/* الأرقام هنا من profile (محسوب من events) ومن events نفسها — البروفايل المتخزّن (rollup)
   مش داخل في التقرير خالص. لو الاتنين اختلفوا، التقرير بياخد السجل. */
function reportHtml(user, profile, kb, t, events, hash, snapshotAt) {
  const counts = profile.counts || {};
  const modelCalls = events.filter(function (e) {
    return e.type === 'answer' && e.meta && String(e.meta.mode || '').indexOf('model') >= 0;
  }).length;
  const consentEvents = events.filter(function (e) { return e.type === 'consent'; });
  const consentNow = user.modelConsent === true;
  const optInNow = user.modelOptIn === true;
  const first = profile.office.firstAt, last = profile.office.lastAt;
  const row = function (label, value, source) {
    return '<tr><td>' + esc(label) + '</td><td class="n">' + esc(value) + '</td><td class="src">' + esc(source) + '</td></tr>';
  };
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>تقرير ما حدث فعلًا — ' + esc(profile.office.name) + '</title><style>' +
    'body{font-family:system-ui,"Segoe UI",Tahoma,sans-serif;background:#fff;color:#111;margin:0;padding:28px;line-height:1.75}' +
    'main{max-width:820px;margin:0 auto}h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:28px 0 8px;border-bottom:2px solid #111;padding-bottom:6px}' +
    'p{margin:8px 0}.muted{color:#555;font-size:13px}table{width:100%;border-collapse:collapse;margin-top:8px;font-size:14px}' +
    'th,td{border-bottom:1px solid #ddd;padding:7px 6px;text-align:right;vertical-align:top}th{background:#f4f4f4;font-weight:600}' +
    'td.n{white-space:nowrap;font-weight:600}td.src{color:#555;font-size:12.5px}' +
    '.box{border:2px solid #111;padding:12px 14px;margin-top:10px}' +
    'code{background:#f4f4f4;padding:2px 5px;border-radius:3px;font-size:12.5px;word-break:break-all;direction:ltr;display:inline-block}' +
    'ul{margin:6px 0;padding-inline-start:20px}li{margin:4px 0}' +
    '@media print{body{padding:0}h2{break-after:avoid}}' +
    '</style></head><body><main>' +
    '<h1>تقرير: اللي حصل فعلًا في حساب المكتب</h1>' +
    '<p class="muted">' + esc(profile.office.name) + ' · القطاع: ' + esc(profile.office.sector) +
      ' · الفترة: ' + esc(arDate(first)) + ' إلى ' + esc(arDate(last)) +
      ' · التقرير اتولد: ' + esc(arDate(snapshotAt)) + '</p>' +

    '<h2>إيه ده</h2>' +
    '<p>ده سجل للأحداث اللي حصلت في حساب المكتب في الفترة المذكورة. كل رقم تحت محسوب من سجل الأحداث نفسه، ومكتوب جنبه من فين جاي.</p>' +
    '<p><b>ده مش شهادة، ومش اعتماد من أي جهة.</b> المنتج مش معتمد من أي جهة تنظيمية، والتقرير مش بيقول إن حد «متوافق» مع أي قانون.</p>' +

    '<h2>الأرقام ومصدرها</h2>' +
    '<p class="muted">كل رقم تحت محسوب من <b>سجل الأحداث مباشرة</b> لحظة إنتاج التقرير — مش من عدّاد مخزّن. لو في أي مكان تاني في المنتج رقم مختلف، التقرير هو الصح والسجل هو المرجع.</p>' +
    '<table><thead><tr><th>البند</th><th>الرقم</th><th>مصدره</th></tr></thead><tbody>' +
    row('أحداث مسجلة', events.length, 'سجل الأحداث — كل حدث بوقته وبالشخص اللي عمله') +
    row('أسئلة', counts.question || 0, 'أحداث نوع «سؤال»') +
    row('إجابات', counts.answer || 0, 'أحداث نوع «إجابة»') +
    row('تصحيحات', counts.correction || 0, 'أحداث نوع «تصحيح»') +
    row('رفض إجابة', counts.rejection || 0, 'أحداث نوع «رفض»') +
    row('مستندات', t.docs + ' (' + t.chars + ' حرف · ' + t.chunks + ' مقطع)', 'مساحة المكتب') +
    row('فحوصات ملفات', counts.scan || 0, 'أحداث نوع «فحص ملف»') +
    row('أشخاص', (profile.people || []).length, 'قايمة الفريق + صاحب المكتب') +
    row('نسبة التصحيح', (profile.office.correctionRate || 0) + '%', 'تصحيحات ÷ أسئلة') +
    '</tbody></table>' +

    '<h2>اللي خرج من مصر</h2>' +
    '<ul>' +
    '<li><b>الملفات نفسها:</b> بتتقرا في متصفح المكتب، ومش بتتبعت لأي سيرفر. اللي بيتخزن هو <b>النص المستخرج</b>.</li>' +
    '<li><b>نص المستندات:</b> متخزن على سيرفرات <b>Vercel</b> (الولايات المتحدة) — يعني النص ده خارج مصر.</li>' +
    '<li><b>نداءات الموديل في الفترة:</b> ' + modelCalls + ' نداء. كل نداء بيتبعت بعد تعمية القيم الحساسة، وبعد موافقة صاحب الحساب.</li>' +
    '<li><b>حالة الموافقة دلوقتي:</b> ' + (consentNow ? 'موافق على إرسال مقاطع معمّاة' : 'مش موافق — مفيش أي نداء موديل') +
      ' · الموديل على مستندات القطاع: ' + (optInNow ? 'مفتوح' : 'مقفول') + '.</li>' +
    '</ul>' +
    '<p class="muted">سجل تغييرات الموافقة (' + consentEvents.length + '):</p>' +
    (consentEvents.length
      ? '<ul>' + consentEvents.slice(0, 20).map(function (e) {
          return '<li>' + esc(arDate(e.at)) + ' — ' + esc(e.what) + ' (' + esc(e.before) + ' ← ' + esc(e.after) + ')</li>';
        }).join('') + '</ul>'
      : '<p class="muted">مفيش تغييرات مسجلة. التسجيل بيبدأ من أول تغيير بعد تشغيل الميزة دي.</p>') +

    '<h2>إزاي تتأكد إن الأرقام ما اتعدلتش</h2>' +
    '<div class="box">' +
    '<p><b>عدد الأحداث:</b> ' + events.length + '</p>' +
    '<p><b>بصمة الأحداث (SHA-256):</b><br><code>' + esc(hash) + '</code></p>' +
    '<p class="muted">الطريقة: من نفس الحساب نزّل ملف JSON (زر التصدير)، خد الحقل <code>events</code>، حوّله لنص بـ <code>JSON.stringify</code> من غير مسافات، واحسب <code>SHA-256</code>. لازم يطلع نفس البصمة. لو اختلفت، يبقى الأحداث اتغيرت بعد ما التقرير اتولد.</p>' +
    '</div>' +

    '<h2>حدود التقرير</h2>' +
    '<ul>' +
    '<li>التقرير بيثبت إن الأحداث دي حصلت في الفترة دي. <b>مش بيثبت</b> اللي بيحصل جوه مزوّد الاستضافة أو الموديل.</li>' +
    '<li>تغييرات الموافقة بتتسجل من التاريخ اللي الميزة دي اشتغلت فيه — أي تغيير قبل كده مش موجود هنا.</li>' +
    '<li>مفيش في التقرير أي حكم بأن المنتج متوافق مع قانون حماية البيانات ١٥١ لسنة ٢٠٢٠ أو أي قانون تاني.</li>' +
    '<li><b>قبل ما حد يقدم التقرير ده لجهة تنظيمية، لازم مراجعة محامي.</b></li>' +
    '</ul>' +
    '<p class="muted">اتولد من حساب المكتب على بوابة الخصوصية · ' + esc(snapshotAt) + '</p>' +
    '</main></body></html>';
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'method' });
  const uid = await gate(req, res);
  if (!uid) return;
  const user = await getUser(uid);
  if (!user) return json(res, 401, { error: 'auth' });

  try {
    const events = await getEvents(uid);
    const team = await getTeam(uid);
    const kb = await getKb(uid);
    const t = totals(kb);
    const profile = computeProfile(user, team, events, t);
    const format = String((req.query && req.query.format) || 'json');

    /* «اسحب عقلك» — عقل شخص واحد: أحداثه هو بس، مش أحداث المكتب كله. */
    if (format === 'brain') {
      const actor = actorFrom(user, team, (req.query && req.query.actorId) || '');
      const mine = events.filter(function (e) { return e.actor && e.actor.id === actor.id; });
      const mineProf = computeProfile(user, team, mine, { docs: 0, chars: 0, chunks: 0 });
      const person = (mineProf.people || []).filter(function (p) { return p.id === actor.id; })[0] || {
        id: actor.id, name: actor.name, role: actor.role, events: 0, questions: 0, corrections: 0
      };
      const docs = (kb.docs || []).filter(function (d) { return d.addedBy === actor.name; })
        .map(function (d) { return { name: d.name, kind: d.kind, chars: d.chars, addedAt: d.addedAt }; });
      const payload = {
        kind: 'ulmi-own-intelligence', version: 1, exportedAt: new Date().toISOString(),
        person: {
          name: actor.name, role: actor.role, roleLabel: ROLES[actor.role] || actor.role,
          sector: user.sector || 'general',
          office: user.accountType === 'office' ? (user.officeName || '') : '',
          accountType: user.accountType,
          since: mine.length ? mine[mine.length - 1].at : null
        },
        learned: {
          events: mine.length,
          questions: person.questions || 0, answers: person.answers || 0,
          corrections: person.corrections || 0, rejections: person.rejections || 0,
          scans: person.scans || 0, uploads: person.uploads || 0,
          correctionRate: person.questions ? Math.round((person.corrections || 0) / person.questions * 100) : 0,
          topTopics: (mineProf.learning && mineProf.learning.mostAsked) ? mineProf.learning.mostAsked.slice(0, 15) : [],
          correctedQuestions: (mineProf.learning && mineProf.learning.mostCorrected) ? mineProf.learning.mostCorrected : [],
          openQuestions: (mineProf.learning && mineProf.learning.stillWrong) ? mineProf.learning.stillWrong : []
        },
        documents: docs,
        events: mine
      };
      res.statusCode = 200;
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.setHeader('cache-control', 'no-store');
      res.end(JSON.stringify(payload, null, 2));
      return;
    }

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

    if (format === 'report') {
      const snapshotAt = new Date().toISOString();
      const hash = crypto.createHash('sha256').update(JSON.stringify(events)).digest('hex');
      const html = reportHtml(user, profile, kb, t, events, hash, snapshotAt);
      res.statusCode = 200;
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.setHeader('cache-control', 'no-store');
      res.end(html);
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
