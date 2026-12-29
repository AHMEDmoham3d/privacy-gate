var APP_URL = 'https://privacy-gate-lac.vercel.app/';
var E = window.PGEngine;
var out = document.getElementById('out');
var keyInput = document.getElementById('extKey');
var keyMsg = document.getElementById('keyMsg');
var keyState = document.getElementById('keyState');
var idState = document.getElementById('idState');
var who = document.getElementById('who');
var SECTOR = 'general';

function readPg(cb) {
  try { chrome.storage.local.get(['pg'], function (r) { cb((r && r.pg) || {}); }); }
  catch (e) { cb({}); }
}
function writePg(patch, cb) {
  readPg(function (pg) {
    var next = { key: pg.key || '', sector: pg.sector || 'general', identity: pg.identity || null, identityAt: pg.identityAt || 0 };
    Object.keys(patch || {}).forEach(function (k) { next[k] = patch[k]; });
    try { chrome.storage.local.set({ pg: next }, function () { cb && cb(next); }); }
    catch (e) { cb && cb(next); }
  });
}

function paintKey(key) {
  var ok = /^pgx_[0-9a-f]{32}$/.test(String(key || ''));
  keyState.textContent = ok ? 'متوصل' : 'مش متوصل';
  keyState.className = 'state' + (ok ? ' on' : '');
  keyMsg.textContent = ok ? 'المفتاح محفوظ.' : 'الصق مفتاحك من صفحة الحساب.';
}

/* الهوية كلها من السيرفر — مفيش أي اختيار هنا */
function paintIdentity(id) {
  if (!id || !id.ok) {
    idState.textContent = 'مش متأكد';
    idState.className = 'state bad';
    who.innerHTML = '<span>مفيش رد من السيرفر — التحذير هيبقى عام لحد ما يتأكد.</span>';
    return;
  }
  idState.textContent = id.mode === 'office' ? 'مكتب' : 'فرد';
  idState.className = 'state on';
  if (id.mode === 'office') {
    var m = id.member || {}, o = id.office || {};
    who.innerHTML = '<b>' + esc(m.name || '') + '</b><span>' + esc(o.name || '') +
      (m.department ? ' · ' + esc(m.department) : '') +
      (m.roleLabel ? ' · ' + esc(m.roleLabel) : '') + '</span>';
    SECTOR = o.sector || 'general';
  } else {
    var m2 = id.member || {};
    who.innerHTML = '<b>' + esc(m2.name || 'حساب فردي') + '</b><span>حساب فردي — مفيش مكتب</span>';
    SECTOR = 'general';
  }
}

function askIdentity(cb) {
  try {
    chrome.runtime.sendMessage({ type: 'pg.whoami' }, function (res) {
      if (res && res.ok && res.identity) { paintIdentity(res.identity); cb && cb(true); }
      else { paintIdentity(null); cb && cb(false); }
    });
  } catch (e) { paintIdentity(null); cb && cb(false); }
}

function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

readPg(function (pg) {
  if (pg.key) keyInput.value = pg.key;
  paintKey(pg.key);
  paintIdentity(pg.identity);
  if (pg.key) askIdentity();
});

document.getElementById('saveKey').addEventListener('click', function () {
  var k = keyInput.value.trim();
  if (!/^pgx_[0-9a-f]{32}$/.test(k)) {
    keyMsg.textContent = 'المفتاح مش بالشكل الصح — انسخه من صفحة الحساب كله مرة واحدة.';
    keyState.textContent = 'مش متوصل';
    keyState.className = 'state';
    return;
  }
  writePg({ key: k, identity: null, identityAt: 0 }, function () {
    paintKey(k);
    keyMsg.textContent = 'اتحفظ — بسأل السيرفر انت مين…';
    askIdentity(function (ok) {
      keyMsg.textContent = ok ? 'اتحفظ، والسيرفر أكد حسابك.' : 'اتحفظ، بس السيرفر مردّش. جرّب «حدّث الهوية».';
    });
  });
});

document.getElementById('clearKey').addEventListener('click', function () {
  writePg({ key: '', identity: null, identityAt: 0 }, function () {
    keyInput.value = '';
    paintKey('');
    paintIdentity(null);
    keyMsg.textContent = 'اتمسح — الفحص بيفضل شغال على جهازك، ومفيش سجل في الحساب.';
  });
});

document.getElementById('refresh').addEventListener('click', function () { askIdentity(); });

document.getElementById('scanSel').addEventListener('click', function () {
  chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
    chrome.scripting.executeScript({
      target: { tabId: tabs[0].id },
      func: function () { return String(window.getSelection ? window.getSelection().toString() : ''); }
    }, function (res) {
      var text = (res && res[0] && res[0].result) || '';
      if (text.trim().length < 5) { out.textContent = 'اختار نص في الصفحة الأول، وبعدين اضغط تاني.'; return; }
      var r = E.analyze({ files: [{ name: 'محدد', text: text }], sector: SECTOR });
      var R = window.PGRedact;
      if (r && R && R.applyToReport) r = R.applyToReport(r, [{ name: 'محدد', text: text }], E);
      if (!r.total) { out.textContent = 'مفيش حاجة حساسة في النص المحدد.'; return; }
      var t = {};
      r.hits.forEach(function (h) { var l = (E.TYPES[h.type] || { label: h.type }).label; t[l] = (t[l] || 0) + 1; });
      out.innerHTML = '<b>' + r.total + ' عنصر حساس:</b><br>' +
        Object.keys(t).map(function (k) { return k + ' · ' + t[k]; }).join('<br>');
    });
  });
});

document.getElementById('openApp').addEventListener('click', function () {
  chrome.tabs.create({ url: APP_URL });
});

/* تحديث بلا «امسح ونزّل من جديد»: بنقارن نسختنا بالمنشورة، ولو فيه أحدث بنقولها وبننزّل الزيب */
function cmpVer(a, b) {
  var x = String(a || '').split('.').map(function (n) { return parseInt(n, 10) || 0; });
  var y = String(b || '').split('.').map(function (n) { return parseInt(n, 10) || 0; });
  for (var i = 0; i < Math.max(x.length, y.length); i++) {
    var d = (x[i] || 0) - (y[i] || 0);
    if (d) return d;
  }
  return 0;
}

function checkUpdate() {
  var cur = '0';
  try { cur = chrome.runtime.getManifest().version; } catch (e) {}
  fetch(APP_URL + 'extension/manifest.json?t=' + Date.now(), { cache: 'no-store' })
    .then(function (r) { return r.json(); })
    .then(function (m) {
      if (!m || !m.version) return;
      if (cmpVer(m.version, cur) <= 0) return;
      var box = document.getElementById('upd');
      document.getElementById('updVer').textContent = 'متاح ' + m.version;
      box.hidden = false;
      document.getElementById('updBtn').addEventListener('click', function () {
        chrome.tabs.create({ url: APP_URL + 'privacy-gate-extension-' + m.version + '.zip' });
      });
      /* بنقول إيه اللي اتغيّر، مش بس إن فيه جديد */
      fetch(APP_URL + 'extension/whats-new.json?t=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (w) {
          if (!w || !w.notes || !w.notes.length) return;
          var msg = document.getElementById('updMsg');
          msg.innerHTML = '';
          var ul = document.createElement('ul');
          ul.className = 'whats';
          w.notes.forEach(function (n) {
            var li = document.createElement('li');
            li.textContent = n;
            ul.appendChild(li);
          });
          msg.appendChild(ul);
          var tail = document.createElement('div');
          tail.className = 'fine';
          tail.textContent = 'نزّلها وفك ضغطها فوق نفس الفولدر، وبعدين دوس ↻ في chrome://extensions — مفتاحك بيفضل محفوظ.';
          msg.appendChild(tail);
        })
        .catch(function () {});
    })
    .catch(function () {});
}

try {
  var v = chrome.runtime.getManifest().version;
  if (v) document.getElementById('ver').textContent = v;
} catch (e) {}
checkUpdate();
