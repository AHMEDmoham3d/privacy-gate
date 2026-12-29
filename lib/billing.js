/* حالة الاشتراك: تجربة → مدفوع، أو موقوف.
   المدفوعات بتتسجل يدوي من لوحة الأدمن — مفيش بوابة دفع، ومفيش رقم بيتولد من نفسه. */
import { readJson, writeJson } from './store.js';

export const TRIAL_DAYS = 30;

function iso(x) { return x ? new Date(x).toISOString() : null; }
function plusDays(d, n) { return new Date(new Date(d).getTime() + n * 86400000).toISOString(); }

export function payPath(uid) { return 'pay/' + uid + '.json'; }

export async function getPayments(uid) {
  const f = await readJson(payPath(uid));
  return f && Array.isArray(f.payments) ? f.payments : [];
}
export async function addPayment(uid, p) {
  const list = await getPayments(uid);
  list.unshift({
    id: 'pay' + Math.random().toString(16).slice(2, 10),
    amount: Number(p.amount) || 0,
    currency: String(p.currency || 'EGP').slice(0, 6),
    at: p.at || new Date().toISOString().slice(0, 10),
    note: String(p.note || '').slice(0, 200),
    by: String(p.by || 'admin').slice(0, 60),
    manual: true,
    at2: new Date().toISOString()
  });
  await writeJson(payPath(uid), { payments: list.slice(0, 500) });
  return list;
}

/* الحالة: موقوف · مدفوع · تجربة · التجربة خلصت */
export async function stateOf(user) {
  const start = iso(user.trialStart || user.createdAt) || new Date().toISOString();
  const trialEnd = plusDays(start, TRIAL_DAYS);
  const sub = user.subscription || {};
  const payments = await getPayments(user.id);
  const paidTotal = payments.reduce(function (n, p) { return n + (Number(p.amount) || 0); }, 0);
  const base = { trialStart: start, trialEnd: trialEnd, paidTotal: paidTotal, payments: payments.length };

  if (sub.status === 'cancelled') {
    return Object.assign(base, { state: 'cancelled', since: sub.cancelledAt || null, daysLeft: 0, paidUntil: sub.paidUntil || null });
  }
  if (sub.paidUntil && new Date(sub.paidUntil) > new Date()) {
    return Object.assign(base, {
      state: 'paid', paidUntil: sub.paidUntil,
      daysLeft: Math.ceil((new Date(sub.paidUntil) - new Date()) / 86400000)
    });
  }
  const now = Date.now();
  const end = new Date(trialEnd).getTime();
  if (now < end) {
    return Object.assign(base, { state: 'trial', daysLeft: Math.ceil((end - now) / 86400000) });
  }
  return Object.assign(base, { state: 'expired', daysLeft: 0 });
}

export function blockedState(st) {
  return !st || st.state === 'cancelled' || st.state === 'expired';
}

/* الرسالة اللي المكتب بيشوفها — بتقول بصراحة إيه اللي شغال وإيه اللي موقوف. */
export const RENEW_MESSAGE = 'الاشتراك موقوف. مساحة المكتب وسجله وتصديره موقوفين لحد التجديد. الفحص على جهازك شغال زي ما هو.';
