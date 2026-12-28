var APP_URL = 'https://privacy-gate-lac.vercel.app/';
var E = window.PGEngine;
var sel = document.getElementById('sector');
var out = document.getElementById('out');

chrome.storage.local.get(['pg.sector'], function (r) {
  if (r && r.pg.sector) sel.value = r.pg.sector;
});
sel.addEventListener('change', function () {
  chrome.storage.local.set({ pg: { sector: sel.value } });
});

document.getElementById('scanSel').addEventListener('click', function () {
  chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
    chrome.scripting.executeScript({
      target: { tabId: tabs[0].id },
      func: function () { return String(window.getSelection ? window.getSelection().toString() : ''); }
    }, function (res) {
      var text = (res && res[0] && res[0].result) || '';
      if (text.trim().length < 5) { out.textContent = 'اختار نص في الصفحة الأول، وبعدين اضغط تاني.'; return; }
      var r = E.analyze({ files: [{ name: 'محدد', text: text }], sector: sel.value });
      if (!r.total) { out.textContent = 'مفيش حاجة حساسة في النص المحدد.'; return; }
      reportPopup(r, sel.value);
      var t = {};
      r.hits.forEach(function (h) { var l = (E.TYPES[h.type] || { label: h.type }).label; t[l] = (t[l] || 0) + 1; });
      out.innerHTML = '<b>' + r.total + ' عنصر حساس:</b><br>' +
        Object.keys(t).map(function (k) { return k + ' · ' + t[k]; }).join('<br>');
    });
  });
});

/* مفتاح الحساب: بيتحط مرة واحدة، وبيتبعت بيه الحدث بس */
var keyInput = document.getElementById('extKey');
var keyMsg = document.getElementById('keyMsg');
chrome.storage.local.get(['pg.key'], function (r) {
  if (r && r.pg && r.pg.key) {
    keyInput.value = r.pg.key;
    keyMsg.textContent = 'المفتاح محفوظ — الفحص بيتسجل في حسابك.';
  }
});
document.getElementById('saveKey').addEventListener('click', function () {
  var k = keyInput.value.trim();
  if (!/^pgx_[0-9a-f]{32}$/.test(k)) { keyMsg.textContent = 'المفتاح مش بالشكل الصح — انسخه من صفحة الحساب في المنتج.'; return; }
  chrome.storage.local.set({ pg: { key: k, sector: sel.value } }, function () {
    keyMsg.textContent = 'اتحفظ. الفحص الجاي هيتسجل في حسابك.';
  });
});
document.getElementById('clearKey').addEventListener('click', function () {
  chrome.storage.local.set({ pg: { key: '', sector: sel.value } }, function () {
    keyInput.value = '';
    keyMsg.textContent = 'اتمسح — الفحص بقى على الجهاز بس.';
  });
});

function reportPopup(r, sec) {
  if (!r || !r.total) return;
  chrome.storage.local.get(['pg.key'], function (st) {
    var key = st && st.pg && st.pg.key;
    if (!key) return;
    var byType = {};
    r.hits.forEach(function (h) { byType[h.type] = (byType[h.type] || 0) + 1; });
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      var host = '';
      try { host = new URL(tabs[0].url).hostname; } catch (e) {}
      chrome.runtime.sendMessage({ type: 'pg.report', key: key, body: {
        host: host, sourceKind: 'page', sector: sec, total: r.total, masked: 0, byType: byType
      } }, function () { if (chrome.runtime.lastError) {} });
    });
  });
}

document.getElementById('openApp').addEventListener('click', function () {
  chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
    chrome.scripting.executeScript({
      target: { tabId: tabs[0].id },
      func: function () { return String(window.getSelection ? window.getSelection().toString() : ''); }
    }, function (res) {
      var text = (res && res[0] && res[0].result) || '';
      var url = APP_URL;
      if (text.trim()) {
        try { url += '#pg=' + btoa(unescape(encodeURIComponent(text.slice(0, 60000)))); } catch (e) {}
      }
      chrome.tabs.create({ url: url });
    });
  });
});
