/* بوابة الموديل: مين مسموح له يبعت للموديل، وإيه اللي بيتبعت.
   - مفيش مفتاح → مفيش موديل.
   - مفيش موافقة صريحة → مفيش موديل (مفيش رفع تلقائي).
   - عيادة/معمل/محاماة: الاستخراجي هو الافتراضي، والموديل opt-in صريح.
     (المحاماة اتقفلت مؤقتًا لحد ما كشف أسماء الأطراف يثبت إنه شغال.)
   - المقاطع بتتبعت معمية (lib/redact.js). */

export const MEDICAL = ['clinic', 'lab', 'law'];

export function modelGate(user, cfg, opts) {
  if (!cfg || !cfg.enabled) return { ok: false, reason: 'no_key' };
  if (!user || user.modelConsent !== true) return { ok: false, reason: 'no_consent' };
  /* قاعدة «القطاع استخراجي» على مستندات المكتب. الوكيل محادثة مش مستندات،
     فبيتخطاها (opts.conversation) وبيفضل محتاج موافقة الحساب. */
  if (!(opts && opts.conversation) && MEDICAL.indexOf(user.sector) >= 0 && user.modelOptIn !== true) return { ok: false, reason: 'sector_extractive' };
  return { ok: true };
}

export function gateMessage(reason) {
  if (reason === 'no_key') return 'مفيش موديل متوصل.';
  if (reason === 'no_consent') return 'محتاج موافقتك قبل أول نداء موديل على مستنداتك.';
  if (reason === 'sector_extractive') return 'القطاع ده بيستخدم الإجابة الاستخراجية افتراضيًا. تقدر تشغّل الموديل بنفسك من تبويب المساحة.';
  return 'الموديل مش متاح.';
}
