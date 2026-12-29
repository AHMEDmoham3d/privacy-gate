import { planInfo } from '../lib/plan.js';
import { newId, claimEmail, findUserByEmail, saveUser, hashPassword, makeToken, publicUser, json, addToIndex } from '../lib/store.js';

const SECTORS = ['clinic', 'lab', 'law', 'accounting', 'general'];

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'method' });
  const b = req.body || {};
  const email = String(b.email || '').trim().toLowerCase();
  const password = String(b.password || '');
  const accountType = b.accountType === 'office' ? 'office' : 'individual';
  const officeName = String(b.officeName || '').trim().slice(0, 80);
  const personName = String(b.name || '').trim().slice(0, 60);
  const employees = Math.max(1, Math.min(500, parseInt(b.employees, 10) || 1));
  const sector = SECTORS.includes(b.sector) ? b.sector : 'general';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json(res, 400, { error: 'email', message: 'الإيميل مش صحيح.' });
  if (password.length < 8) return json(res, 400, { error: 'password', message: 'الباسورد لازم ٨ حروف على الأقل.' });
  if (accountType === 'office' && officeName.length < 2) return json(res, 400, { error: 'office', message: 'اكتب اسم المكتب.' });
  if (accountType === 'individual' && personName.length < 2) return json(res, 400, { error: 'name', message: 'اكتب اسمك.' });

  try {
    const existing = await findUserByEmail(email);
    if (existing) return json(res, 409, { error: 'exists', message: 'الإيميل ده عليه حساب بالفعل. سجّل دخول.' });
    const uid = newId();
    const user = {
      id: uid, email: email, pw: hashPassword(password), accountType: accountType,
      officeName: officeName, name: personName, employees: employees,
      sector: sector, createdAt: new Date().toISOString()
    };
    await saveUser(user);
    await claimEmail(email, uid);
    await addToIndex(uid);
    return json(res, 200, { token: makeToken(uid), user: publicUser(user), plan: planInfo(user) });
  } catch (e) {
    return json(res, 500, { error: 'server', message: 'حصلت مشكلة في السيرفر. جرّب تاني.' });
  }
}
