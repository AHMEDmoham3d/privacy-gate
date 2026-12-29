import crypto from 'node:crypto';
import { authed, getUser, saveUser, publicUser, json, writeJson, addToIndex } from '../lib/store.js';
import { planInfo, ensurePlan } from '../lib/plan.js';
import { stateOf, blockedState, RENEW_MESSAGE, TRIAL_DAYS } from '../lib/billing.js';
import { modelConfig } from '../lib/model.js';
import { keyHash } from '../lib/extkey.js';
import { addEvents, makeEvent } from '../lib/events.js';
import { getTeam, actorFrom } from '../lib/team.js';

const SECTORS = ['clinic', 'lab', 'law', 'accounting', 'general'];

export default async function handler(req, res) {
  /* الاستثناء الوحيد لـ resolve(): الشاشة محتاجة تعرف إن الحساب موقوف عشان تعرض
     رسالة التجديد — فالمسار ده بيرجع الحالة بدل ما يرفض. */
  const uid = authed(req);
  if (!uid) return json(res, 401, { error: 'auth' });
  const user = await getUser(uid);
  if (!user) return json(res, 401, { error: 'auth' });

  if (req.method === 'GET') {
    ensurePlan(user); await addToIndex(user.id); await saveUser(user);
    const st = await stateOf(user);
    return json(res, 200, { user: publicUser(user), plan: planInfo(user), subscription: { state: st.state, trialDays: TRIAL_DAYS, trialEnd: st.trialEnd, daysLeft: st.daysLeft, paidUntil: st.paidUntil || null, paidTotal: st.paidTotal, blocked: blockedState(st), message: blockedState(st) ? RENEW_MESSAGE : '' }, extKeySet: !!user.extKeyHash, extKeyAt: user.extKeyAt || null, model: { connected: modelConfig().enabled, consent: user.modelConsent === true, optIn: user.modelOptIn === true } }); }

  if (req.method === 'PATCH' || req.method === 'POST') {
    const b = req.body || {};
    if (SECTORS.indexOf(b.sector) >= 0) user.sector = b.sector;
    if (typeof b.officeName === 'string') user.officeName = b.officeName.trim().slice(0, 80);
    if (typeof b.name === 'string') user.name = b.name.trim().slice(0, 60);
    if (b.employees != null) user.employees = Math.max(1, Math.min(500, parseInt(b.employees, 10) || 1));
    if (b.accountType === 'office' || b.accountType === 'individual') user.accountType = b.accountType;
    const wasConsent = user.modelConsent === true;
    const wasOptIn = user.modelOptIn === true;
    if (b.modelConsent === true || b.modelConsent === false) user.modelConsent = b.modelConsent === true;
    if (b.modelOptIn === true || b.modelOptIn === false) user.modelOptIn = b.modelOptIn === true;
    let newExtKey = null;
    if (b.extKey === true) {
      /* مفتاح للإضافة: بيتعرض مرة واحدة، والمخزّن هاش بس. أي توليد جديد بيلغي القديم. */
      newExtKey = 'pgx_' + crypto.randomBytes(16).toString('hex');
      const h = keyHash(newExtKey);
      user.extKeyHash = h;
      user.extKeyAt = new Date().toISOString();
      /* فهرس: الهاش → الحساب. المفتاح نفسه مش بيتخزن ومش بيحتوي أي معرّف. */
      await writeJson('xk/' + h + '.json', { uid: user.id, at: user.extKeyAt });
    }
    if (b.extKey === false) { user.extKeyHash = null; user.extKeyAt = null; }
    await saveUser(user);
    /* تغيير الموافقة بيتسجل كحدث — عشان تقرير الالتزام يقول إمتى اتغيرت، مش بس حالتها دلوقتي. */
    try {
      const changes = [];
      if (b.modelConsent === true || b.modelConsent === false) {
        if ((user.modelConsent === true) !== wasConsent) {
          changes.push(makeEvent(user, { id: 'owner', name: (user.officeName || user.name || user.email || ''), role: 'owner' }, {
            type: 'consent', what: user.modelConsent ? 'موافقة على إرسال مقاطع معمّاة لموديل' : 'إلغاء الموافقة على الموديل',
            before: wasConsent ? 'موافق' : 'مش موافق', after: user.modelConsent ? 'موافق' : 'مش موافق',
            meta: { field: 'modelConsent' }
          }));
        }
      }
      if (b.modelOptIn === true || b.modelOptIn === false) {
        if ((user.modelOptIn === true) !== wasOptIn) {
          changes.push(makeEvent(user, { id: 'owner', name: (user.officeName || user.name || user.email || ''), role: 'owner' }, {
            type: 'consent', what: user.modelOptIn ? 'تشغيل الموديل على مستندات القطاع ده' : 'قفل الموديل على مستندات القطاع ده',
            before: wasOptIn ? 'مفتوح' : 'مقفول', after: user.modelOptIn ? 'مفتوح' : 'مقفول',
            meta: { field: 'modelOptIn' }
          }));
        }
      }
      if (changes.length) await addEvents(user.id, changes);
    } catch (e) { /* السجل مش حرج لتغيير الإعداد */ }
    return json(res, 200, { user: publicUser(user), plan: planInfo(user), extKey: newExtKey,
      extKeySet: !!user.extKeyHash, extKeyAt: user.extKeyAt || null,
      model: { connected: modelConfig().enabled, consent: user.modelConsent === true, optIn: user.modelOptIn === true } });
  }
  return json(res, 405, { error: 'method' });
}
