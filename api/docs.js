import { stateOf, blockedState, RENEW_MESSAGE } from '../lib/billing.js';
import { authed, getUser, json } from '../lib/store.js';
import { keyInfo } from '../lib/extkey.js';
import { getKb, saveKb, newDocId, chunkText, totals, MAX_DOCS, MAX_TOTAL_CHARS, MAX_DOC_CHARS } from '../lib/kb.js';
import { docxToText } from '../lib/docx.js';
import { getTeam, actorFrom } from '../lib/team.js';
import { addEvents, makeEvent } from '../lib/events.js';

export const config = { api: { bodyParser: { sizeLimit: '6mb' } } };

/* تنظيف النص اللي جاي من الملفات: PDF بيحط محارف تحكم للاتجاه، ولازم تتشال قبل التخزين */
function cleanText(t) {
  return String(t || '')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff\u00ad]/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function meta(d) {
  return { id: d.id, name: d.name, kind: d.kind, chars: d.chars, chunks: (d.chunks || []).length, addedAt: d.addedAt, addedBy: d.addedBy || '' };
}

export default async function handler(req, res) {
  const sessionUid = authed(req);
  const info = sessionUid ? null : await keyInfo(req);
  if (info && info.revoked) return json(res, 403, { error: 'revoked', message: 'المفتاح ده مش شغال. المكتب شال العضو أو المفتاح اتغيّر.' });
  const uid = sessionUid || (info && info.uid);
  if (!uid) return json(res, 401, { error: 'auth' });
  const user = await getUser(uid);
  if (!user) return json(res, 401, { error: 'auth' });
  /* حساب موقوف: المساحة والسجل بيتقفلوا — الفحص على الجهاز بيفضل شغال */
  {
    const st = await stateOf(user);
    if (blockedState(st)) return json(res, 402, { error: 'renew', message: RENEW_MESSAGE, subscription: { state: st.state, daysLeft: st.daysLeft || 0 }, scanStillWorks: true });
  }
  /* المفتاح بيفتح المساحة للقراءة والسؤال والرفع — المسح لصاحب الحساب بس */
  if (info && req.method === 'DELETE') return json(res, 403, { error: 'scope', message: 'مسح المستندات من صفحة المكتب بس.' });

  try {
    const kb = await getKb(uid);

    if (req.method === 'GET') {
      return json(res, 200, { docs: kb.docs.map(meta), totals: totals(kb) });
    }

    if (req.method === 'DELETE') {
      const id = String((req.query && req.query.id) || '');
      const doc = kb.docs.filter(function (d) { return d.id === id; })[0];
      if (!doc) return json(res, 404, { error: 'notfound', message: 'المستند مش موجود.' });
      kb.docs = kb.docs.filter(function (d) { return d.id !== id; });
      await saveKb(uid, kb);
      const team = await getTeam(uid);
      const actor = actorFrom(user, team, (req.query && req.query.actorId) || '');
      await addEvents(uid, [makeEvent(user, actor, {
        type: 'doc_delete', what: doc.name, before: doc.chars + ' حرف',
        ref: { docId: doc.id }, meta: { chunks: (doc.chunks || []).length }
      })]);
      return json(res, 200, { deleted: true, totals: totals(kb) });
    }

    if (req.method !== 'POST') return json(res, 405, { error: 'method' });

    const b = req.body || {};
    const name = String(b.name || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120) || 'مستند بدون اسم';
    let text = '';
    let kind = 'text';

    if (b.b64) {
      /* Word: بنفك الـZIP هنا على السيرفر بمكتبة Node المدمجة. */
      const buf = Buffer.from(String(b.b64), 'base64');
      if (!buf.length) return json(res, 400, { error: 'file', message: 'الملف فاضي.' });
      if (buf.length > 4.2 * 1024 * 1024) return json(res, 413, { error: 'big', message: 'ملف Word أكبر من ٤ م.ب. قسّمه أو حوّله نص.' });
      const t = docxToText(buf);
      if (!t) return json(res, 400, { error: 'docx', message: 'مقدرتش أقرا ملف Word ده. جرّب تحفظه .docx جديد أو تحوّله نص.' });
      text = t; kind = 'docx';
    } else {
      text = String(b.text || '');
      kind = String(b.kind || 'text').slice(0, 12);
    }

    text = cleanText(text.replace(/\r\n?/g, '\n'));
    if (text.length < 20) return json(res, 400, { error: 'empty', message: 'المستند فاضي أو أقل من ٢٠ حرف.' });
    if (text.length > MAX_DOC_CHARS) return json(res, 413, { error: 'big', message: 'المستند أكبر من الحد (' + Math.round(MAX_DOC_CHARS / 1000) + ' ألف حرف). قسّمه على ملفات.' });

    const t0 = totals(kb);
    if (kb.docs.length >= MAX_DOCS) return json(res, 413, { error: 'many', message: 'وصلت لحد ' + MAX_DOCS + ' مستند للمكتب. امسح مستند قديم الأول.' });
    if (t0.chars + text.length > MAX_TOTAL_CHARS) {
      return json(res, 413, { error: 'quota', message: 'مساحة مكتبك خلصت (الحد ' + Math.round(MAX_TOTAL_CHARS / 1000000) + ' مليون حرف). امسح مستندات مش محتاجها.' });
    }

    const team = await getTeam(uid);
    const actor = actorFrom(user, team, b.actorId);
    const doc = {
      id: newDocId(), name: name, kind: kind, chars: text.length,
      chunks: chunkText(text), addedAt: new Date().toISOString(), addedBy: actor.name
    };
    kb.docs.unshift(doc);
    await saveKb(uid, kb);
    await addEvents(uid, [makeEvent(user, actor, {
      type: 'doc_upload', what: doc.name, before: 'مفيش مستند', after: text.length + ' حرف · ' + doc.chunks.length + ' مقطع',
      ref: { docId: doc.id }, meta: { kind: kind, chunks: doc.chunks.length }
    })]);

    return json(res, 200, { doc: meta(doc), totals: totals(kb) });
  } catch (e) {
    return json(res, 500, { error: 'server', message: 'حصلت مشكلة في السيرفر. جرّب تاني.' });
  }
}
