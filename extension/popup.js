var APP_URL = 'https://privacy-gate-lac.vercel.app/';
var E = window.PGEngine;
var sel = document.getElementById('sector');
var out = document.getElementById('out');
var keyInput = document.getElementById('extKey');
var keyMsg = document.getElementById('keyMsg');
var keyState = document.getElementById('keyState');

/* ---------- التخزين: كائن واحد، بيتقرا وبيتكتب كامل عشان الحفظ مايمسحش الباقي ---------- */
function readPg(cb) {
  try {
    chrome.storage.local.get(['pg'], function (r) { cb((r && r.pg) || {}); });
  } catch (e) { cb({}); }
}
function writePg(patch, cb) {
  readPg(function (pg) {
    var next = { sector: pg.sector || 'general', key: pg.key || '' };
    Object.keys(patch || {}).forEach(function (k) { next[k] = patch[k]; });
    try { chrome.storage.local.set({ pg: next }, function () { cb && cb(next); }); }
    catch (e) { cb && cb(next); }
  });
}

function paintKey(key) {
  var ok = /^pgx_[0-9a-f]{32}$/.test(String(key || ''));
  keyState.textContent = ok ? 'متوصل' : 'مش متوصل';
  keyState.className = 'state' + (ok ? ' on' : '');
  keyMsg.textContent = ok
    ? 'متوصل بالحساب — كل فحص وكل قرار بيتسجل في سجل المكتب.'
    : 'الصق مفتاح الإضافة من صفحة الحساب مرة واحدة عشان الفحص يتسجل في حسابك.';
}

readPg(function (pg) {
  if (pg.sector) sel.value = pg.sector;
  if (pg.key) keyInput.value = pg.key;
  paintKey(pg.key);
});

sel.addEventListener('change', function () {
  writePg({ sector: sel.value });
});

document.getElementById('saveKey').addEventListener('click', function () {
  var k = keyInput.value.trim();
  if (!/^pgx_[0-9a-f]{32}$/.test(k)) {
    keyMsg.textContent = 'المفتاح مش بالشكل الصح — انسخه من صفحة الحساب في المنتج كله مرة واحدة.';
    keyState.textContent = 'مش متوصل';
    keyState.className = 'state';
    return;
  }
  writePg({ key: k, sector: sel.value }, function () {
    paintKey(k);
    keyMsg.textContent = 'اتحفظ — الإضافة بقت متوصلة بالحساب.';
  });
});

document.getElementById('clearKey').addEventListener('click', function () {
  writePg({ key: '' }, function () {
    keyInput.value = '';
    paintKey('');
    keyMsg.textContent = 'اتمسح — الفحص بيفضل شغال على جهازك، بس مفيش سجل في الحساب.';
  });
});

/* ---------- فحص المحدد ---------- */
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

function reportPopup(r, sec) {
  if (!r || !r.total) return;
  readPg(function (pg) {
    if (!pg.key) return;
    var byType = {};
    r.hits.forEach(function (h) { byType[h.type] = (byType[h.type] || 0) + 1; });
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      var host = '';
      try { host = new URL(tabs[0].url).hostname; } catch (e) {}
      chrome.runtime.sendMessage({ type: 'pg.report', key: pg.key, body: {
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

/* رقم الإصدار ظاهر عشان تعرف اللي متسطّب فعلًا */
try {
  var v = chrome.runtime.getManifest().version;
  if (v) document.getElementById('ver').textContent = v;
} catch (e) {}
