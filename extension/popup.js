var APP_URL = 'https://ahmedmoham3d.github.io/privacy-gate/';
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
      var t = {};
      r.hits.forEach(function (h) { var l = (E.TYPES[h.type] || { label: h.type }).label; t[l] = (t[l] || 0) + 1; });
      out.innerHTML = '<b>' + r.total + ' عنصر حساس:</b><br>' +
        Object.keys(t).map(function (k) { return k + ' · ' + t[k]; }).join('<br>');
    });
  });
});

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
