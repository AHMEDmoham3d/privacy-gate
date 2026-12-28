/* بيت الكلام مع الحساب: الخدمة دي هي اللي بتبعت الحدث،
   فالطلب مش جاي من أصل الصفحة اللي فيها الشات. مفيش نص ولا قيمة — نوع وعدد ودومين ووقت. */
var APP = 'https://privacy-gate-lac.vercel.app';

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || msg.type !== 'pg.report' || !msg.key || !msg.body) return;
  fetch(APP + '/api/scans', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-ext-key': msg.key },
    body: JSON.stringify(msg.body)
  }).then(function (r) { sendResponse({ ok: r.ok, status: r.status }); })
    .catch(function () { sendResponse({ ok: false }); });
  return true;
});
