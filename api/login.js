import { planInfo } from '../lib/plan.js';
import { findUserByEmail, checkPassword, makeToken, publicUser, json, addToIndex } from '../lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'method' });
  const b = req.body || {};
  const email = String(b.email || '').trim().toLowerCase();
  const password = String(b.password || '');
  if (!email || !password) return json(res, 400, { error: 'missing', message: 'اكتب الإيميل والباسورد.' });
  try {
    const user = await findUserByEmail(email);
    if (!user || !checkPassword(password, user.pw)) {
      return json(res, 401, { error: 'auth', message: 'الإيميل أو الباسورد مش صح.' });
    }
    await addToIndex(user.id);
    return json(res, 200, { token: makeToken(user.id), user: publicUser(user), plan: planInfo(user) });
  } catch (e) {
    return json(res, 500, { error: 'server', message: 'حصلت مشكلة في السيرفر. جرّب تاني.' });
  }
}
