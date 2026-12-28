/* بيت الكلام مع الحساب: الخدمة دي هي اللي بتبعت الحدث،
   فالطلب مش جاي من أصل الصفحة اللي فيها الشات. مفيش نص ولا قيمة — نوع وعدد ودومين ووقت. */
var APP = 'https://privacy-gate-lac.vercel.app';

/* الهوية: السيرفر هو اللي بيقول مين ده — الإضافة بتسأل وبتخزّن الرد */
chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (msg && msg.type === 'pg.whoami') {
    try {
      chrome.storage.local.get(['pg'], function (r) {
        var key = r && r.pg && r.pg.key;
        if (!key) { sendResponse({ ok: false, error: 'nokey' }); return; }
        fetch(APP + '/api/scans?whoami=1', { headers: { 'x-ext-key': key } })
          .then(function (res) {
            return res.json().then(function (body) {
              if (res.ok && body && body.ok) {
                chrome.storage.local.set({ pg: Object.assign({}, (r && r.pg) || {}, { identity: body, identityAt: Date.now() }) });
                sendResponse({ ok: true, identity: body });
              } else {
                sendResponse({ ok: false, status: res.status, error: (body && body.error) || 'unknown' });
              }
            });
          })
          .catch(function () { sendResponse({ ok: false, error: 'offline' }); });
      });
    } catch (e) { sendResponse({ ok: false, error: 'error' }); }
    return true;
  }
  if (!msg || msg.type !== 'pg.report' || !msg.key || !msg.body) return;
  fetch(APP + '/api/scans', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-ext-key': msg.key },
    body: JSON.stringify(msg.body)
  }).then(function (r) { sendResponse({ ok: r.ok, status: r.status }); })
    .catch(function () { sendResponse({ ok: false }); });
  return true;
});
