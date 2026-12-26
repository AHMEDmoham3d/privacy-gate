/* اختبار حقيقي على المنشور — حساب تجربة + مستندات مكتوبة للاختبار. */
const B = 'https://privacy-gate-lac.vercel.app';
const email = 'layer23.test@example.com';
const pass = 'Test1234pass';

async function api(path, { method = 'GET', token, body } = {}) {
  const r = await fetch(B + path, {
    method,
    headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : {}),
    body: body ? JSON.stringify(body) : undefined
  });
  const txt = await r.text();
  let data; try { data = JSON.parse(txt); } catch (e) { data = txt; }
  return { code: r.status, data };
}

let r = await api('/api/signup', { method: 'POST', body: { email, password: pass, accountType: 'office', officeName: 'مكتب النور للمحاماة (تجربة)', sector: 'law' } });
if (r.code === 409) {
  r = await api('/api/login', { method: 'POST', body: { email, password: pass } });
}
const tok = r.data.token;
console.log('auth', r.code, !!tok);

const m = await api('/api/team', { method: 'POST', token: tok, body: { name: 'سارة', role: 'employee' } });
console.log('member', m.code, m.data.member && m.data.member.name);
const memberId = m.data.member ? m.data.member.id : '';

const docsList = await api('/api/docs', { token: tok });
console.log('docs before', docsList.data.totals);

const lease = `عقد إيجار مكتب رقم 12 — شارع النبي دانيال، الإسكندرية

الطرف الأول: مكتب النور للمحاماة. الطرف الثاني: شركة دلتا للتوريدات.
الإيجار الشهري 18,000 جنيه، بيزيد 10% كل سنتين.
التأمين 36,000 جنيه يُرد عند الإخلاء بعد خصم أي تلفيات.
مدة الإيجار خمس سنين تبدأ من 1 مارس 2026 وتنتهي في 28 فبراير 2031.
الإخطار قبل الإخلاء 90 يوم، والإخطار قبل التجديد 120 يوم.
الصيانة الأساسية على المالك، والتكييفات على المستأجر.`;

const policy = `سياسة المكتب الداخلية

مواعيد العمل من الأحد للخميس من 9 صباحا لـ6 مساء، والسبت من 10 لـ2.
الاجتماع الأسبوعي يوم الأحد الساعة 10 صباحا في قاعة الاجتماعات.
كل ملف قضية لازم يتفتح في النظام في نفس يوم التوكيل، ومفيش ملف ورق بدون رقم قضية.
الأجازات بتتقدم قبلها 7 أيام على الأقل، والموافقة من المدير.
الفاتورة بتتصدر آخر كل شهر، والتحصيل مسؤولية المحاسب.`;

const clients = `اسم الموكل,نوع الملف,المسؤول,حالة الملف
شركة دلتا للتوريدات,تجاري,أ. سارة,مفتوح
مؤسسة النخيل,عمالي,أ. محمود,مفتوح
ورثة عبد الرحمن,مدني,أ. سارة,مستأنف`;

const up1 = await api('/api/docs', { method: 'POST', token: tok, body: { name: 'عقد إيجار مكتب 12 - النبي دانيال.txt', text: lease, actorId: memberId } });
console.log('upload lease', up1.code, up1.data.doc && up1.data.doc.chunks);
const up2 = await api('/api/docs', { method: 'POST', token: tok, body: { name: 'سياسة المكتب الداخلية.txt', text: policy } });
console.log('upload policy', up2.code, up2.data.doc && up2.data.doc.chunks);
const up3 = await api('/api/docs', { method: 'POST', token: tok, body: { name: 'قايمة موكلين - نوفمبر.csv', text: clients, actorId: memberId } });
console.log('upload clients', up3.code, up3.data.doc && up3.data.doc.chunks);

const q1 = await api('/api/ask', { method: 'POST', token: tok, body: { q: 'الإيجار الشهري كام والتأمين كام؟', actorId: memberId } });
console.log('Q1', q1.data.confidence, q1.data.coverage + '%', '|', (q1.data.points || []).map(p => p.text).join(' /// ').slice(0, 220));
const q2 = await api('/api/ask', { method: 'POST', token: tok, body: { q: 'مين المسؤول عن ملف مؤسسة النخيل؟', actorId: memberId } });
console.log('Q2', q2.data.confidence, q2.data.coverage + '%', '|', (q2.data.points || []).map(p => p.text).join(' /// ').slice(0, 220));
const q3 = await api('/api/ask', { method: 'POST', token: tok, body: { q: 'مواعيد العمل يوم السبت؟' } });
console.log('Q3', q3.data.confidence, q3.data.coverage + '%', '|', (q3.data.points || []).map(p => p.text).join(' /// ').slice(0, 220));
const q4 = await api('/api/ask', { method: 'POST', token: tok, body: { q: 'سياسة استرجاع المنتجات؟' } });
console.log('Q4 (no match)', q4.data.noMatch, q4.data.confidence, '|', (q4.data.points || []).map(p => p.text).join(' /// ').slice(0, 160));

const c1 = await api('/api/correct', { method: 'POST', token: tok, body: { questionId: q1.data.questionId, answerId: q1.data.answerId, kind: 'correction', text: 'الإيجار 18 ألف شهريًا + زيادة 10% كل سنتين، والتأمين 36 ألف يُرد عند الإخلاء.', actorId: memberId } });
console.log('correction', c1.code, c1.data.saved);
const rj = await api('/api/correct', { method: 'POST', token: tok, body: { questionId: q4.data.questionId, answerId: q4.data.answerId, kind: 'rejection' } });
console.log('rejection', rj.code, rj.data.saved);

const pr = await api('/api/profile', { token: tok });
console.log('profile office:', JSON.stringify(pr.data.profile.office));
console.log('mostAsked:', pr.data.profile.learning.mostAsked.map(x => x.term + ':' + x.n).join(', '));
console.log('mostCorrected:', JSON.stringify(pr.data.profile.learning.mostCorrected));
console.log('stillWrong:', JSON.stringify(pr.data.profile.learning.stillWrong));
console.log('people:', pr.data.profile.people.map(p => p.name + '/' + p.roleLabel + ' q' + p.questions + ' c' + p.corrections).join(' | '));

const ex = await fetch(B + '/api/export?format=json', { headers: { authorization: 'Bearer ' + tok } });
const exj = await ex.json();
console.log('export json events', exj.events.length, 'docs', exj.documents.length, 'people', exj.people.length);
const exc = await fetch(B + '/api/export?format=csv', { headers: { authorization: 'Bearer ' + tok } });
const csv = await exc.text();
console.log('export csv bytes', csv.length, '| head:', csv.split('\r\n')[1].slice(0, 120));

// isolation
const other = await api('/api/signup', { method: 'POST', body: { email: 'layer23.other@example.com', password: pass, accountType: 'office', officeName: 'عيادة تجربة', sector: 'clinic' } });
const tok2 = other.data.token || (await api('/api/login', { method: 'POST', body: { email: 'layer23.other@example.com', password: pass } })).data.token;
const iso1 = await api('/api/docs', { token: tok2 });
const iso2 = await api('/api/ask', { method: 'POST', token: tok2, body: { q: 'الإيجار كام؟' } });
const iso3 = await api('/api/profile', { token: tok2 });
console.log('isolation: other docs =', iso1.data.docs.length, '| ask =', iso2.data.error, '| other events =', iso3.data.profile.office.events);
