/* بوّابة الاشتراك: أي مسار بيدخل على حساب موقوف بيرجع 402 برسالة تجديد.
   المسار الوحيد اللي مش بيتقفل هو /api/me (عشان الشاشة تعرف تعرض رسالة التجديد). */
import { authed, getUser, json } from './store.js';
import { stateOf, blockedState, RENEW_MESSAGE } from './billing.js';

export async function gate(req, res) {
  const uid = authed(req);
  if (!uid) { json(res, 401, { error: 'auth' }); return null; }
  const user = await getUser(uid);
  if (!user) { json(res, 401, { error: 'auth' }); return null; }
  const st = await stateOf(user);
  if (blockedState(st)) {
    json(res, 402, {
      error: 'renew',
      message: RENEW_MESSAGE,
      subscription: { state: st.state, trialEnd: st.trialEnd, paidUntil: st.paidUntil || null, daysLeft: st.daysLeft || 0 },
      scanStillWorks: true
    });
    return null;
  }
  return uid;
}
