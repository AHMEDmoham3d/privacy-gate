/* بوّابة الاشتراك للمسارات اللي بتشتغل بالجلسة بس.
   الفحص نفسه في lib/extkey.resolve — مفيش نسخة تانية منه. */
import { json } from './store.js';
import { resolve } from './extkey.js';

export async function gate(req, res) {
  const who = await resolve(req);
  if (!who.ok) { json(res, who.code, who.body); return null; }
  if (who.byKey) { json(res, 403, { error: 'scope', message: 'المسار ده لصاحب الحساب بس.' }); return null; }
  return who.uid;
}
