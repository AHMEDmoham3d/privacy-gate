/* الخطة والحدود. القاعدة: اللي بيكلفنا فلوس بس هو اللي بيتعدّ (موديل/صوت سيرفر).
   التسجيل والتعمية والفحص والبروفايل والتصدير مفتوحين للأبد، ومابيتعدوش. */
export const FREE_ACTIONS = 30;

export function ensurePlan(user) {
  if (!user.plan) user.plan = 'free';
  if (!user.actionsLimit) user.actionsLimit = FREE_ACTIONS;
  if (!user.actionsUsed) user.actionsUsed = 0;
  if (!user.periodStart) user.periodStart = new Date().toISOString();
  const start = new Date(user.periodStart);
  const now = new Date();
  const newMonth = now.getUTCFullYear() > start.getUTCFullYear() ||
    (now.getUTCFullYear() === start.getUTCFullYear() && now.getUTCMonth() > start.getUTCMonth());
  if (newMonth) { user.actionsUsed = 0; user.periodStart = now.toISOString(); }
  return user;
}

export function planInfo(user) {
  ensurePlan(user);
  return {
    plan: user.plan,
    used: user.actionsUsed,
    limit: user.actionsLimit,
    remaining: Math.max(0, user.actionsLimit - user.actionsUsed),
    periodStart: user.periodStart,
    metered: ['نداء موديل', 'صوت سيرفر (لما يتوصل)'],
    unmetered: ['تسجيل', 'تعمية وفحص', 'بروفايل', 'تصدير', 'رفع مستندات']
  };
}

export function canSpend(user) {
  ensurePlan(user);
  return user.actionsUsed < user.actionsLimit;
}

export function spend(user) {
  ensurePlan(user);
  user.actionsUsed += 1;
  return user.actionsUsed;
}
