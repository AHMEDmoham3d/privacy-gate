/* إثبات: الحزمة اللي بتتنزّل من الموقع بتعدّ وبتعمّي زي الموقع بالظبط.
   بيحمّل ملفات الحزمة نفسها (مش ملفات الموقع)، وبيشغّل نفس الترتيب اللي content.js بيشغّله:
   analyze → applyToReport (العدّاد) و redactText (النص اللي بيتبعت).
   وكمان بيشغّل الحزمة القديمة (0.5.1) عشان الفرق يبان.
   التشغيل: node extension-parity.mjs
*/
import fs from 'fs';
import vm from 'vm';
import path from 'path';
import { execSync } from 'child_process';

const root = path.dirname(new URL(import.meta.url).pathname);
const truth = JSON.parse(fs.readFileSync(path.join(root, 'ts-truth.json'), 'utf8'));

/* حزمة = ملفات بتحمّل على global زي ما المتصفح بيعمل بالظبط */
function loadBundle(dir, files) {
  const sandbox = { console, module: { exports: {} } };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const f of files) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    vm.runInContext(src, sandbox, { filename: f });
  }
  return sandbox;
}

/* نداءات content.js بالحرف */
function countWith(bundle, text, sector) {
  const E = bundle.PGEngine, R = bundle.PGRedact;
  let report = E.analyze({ files: [{ name: 'رسالة', text }], sector });
  if (report && R && R.applyToReport) report = R.applyToReport(report, [{ name: 'رسالة', text }], E);
  return report.total || 0;
}
function redactWith(bundle, text, sector) {
  const E = bundle.PGEngine, R = bundle.PGRedact;
  if (R && R.redactText) return R.redactText(text, E.analyze, sector, E);
  if (R && R.redact) return R.redact(text, sector);      /* النسخة القديمة */
  return { text, removed: 0 };
}

/* الحزمة الجديدة — بنفك الزيب المنشور ونختبر اللي جواه بالظبط */
const newZip = path.join(root, 'privacy-gate-extension-0.5.4.zip');
const zipDir = '/tmp/pkg-054';
if (fs.existsSync(newZip)) {
  fs.rmSync(zipDir, { recursive: true, force: true });
  fs.mkdirSync(zipDir, { recursive: true });
  execSync(`cd ${zipDir} && unzip -qq ${JSON.stringify(newZip)}`);
}
const newPkg = loadBundle(fs.existsSync(newZip) ? zipDir : path.join(root, 'extension'), ['engine.js', 'redact-core.js']);
/* الموقع (نفس الملفات المشتركة من جذر الريبو) */
const site = loadBundle(root, ['engine.js', 'redact-core.js']);
/* الحزمة القديمة 0.5.1 — بنفكها من الزيب اللي كان منشور */
let oldPkg = null;
const oldZip = path.join(root, 'privacy-gate-extension-0.5.1.zip');
if (fs.existsSync(oldZip)) {
  const tmp = '/tmp/old-ext-051';
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  execSync(`cd ${tmp} && unzip -qq ${JSON.stringify(oldZip)}`);
  oldPkg = loadBundle(tmp, ['engine.js', 'redact.js']);
}

const pad = (s, n) => String(s).padEnd(n);
console.log(pad('case', 26), pad('site', 6), pad('old 0.5.1', 10), pad('new 0.5.4', 10), 'redacted text');
let bad = 0, sameText = 0, cases = 0;
for (const c of truth) {
  const text = fs.readFileSync(path.join(root, c.file), 'utf8');
  cases++;
  const sCount = countWith(site, text, c.sector);
  const nCount = countWith(newPkg, text, c.sector);
  const oCount = oldPkg ? countWith(oldPkg, text, c.sector) : '—';
  const sRed = redactWith(site, text, c.sector).text;
  const nRed = redactWith(newPkg, text, c.sector).text;
  const oRed = oldPkg ? redactWith(oldPkg, text, c.sector).text : '';
  const textSame = sRed === nRed;
  const oldTextSame = sRed === oRed;
  if (textSame) sameText++;
  const ok = sCount === nCount && textSame;
  if (!ok) bad++;
  console.log(pad(c.file, 26), pad(sCount, 6), pad(oldPkg ? (oCount + (oldTextSame ? '' : '*')) : '—', 10),
    pad(nCount, 10), ok ? 'identical' : 'DIFFERS');
}
console.log('\ncases:', cases,
  '| new package matches site on count and text:', cases - bad, '/', cases,
  '| identical redacted text:', sameText, '/', cases);
if (bad) { console.log('RESULT: ' + bad + ' case(s) differ'); process.exit(1); }
console.log('RESULT: the packaged extension and the site agree on every case (count + redacted text)');
/* الإصدار مكتوب في مكانين بس: manifest الحزمة، وinstall-config.js اللي الصفحتين بيقروا منه.
   لو اختلفوا، الصفحة بتحمّل زيب غير اللي بتقول عليه. */
const manifestVer = JSON.parse(fs.readFileSync(path.join(root, 'extension', 'manifest.json'), 'utf8')).version;
const cfgSrc = fs.readFileSync(path.join(root, 'install-config.js'), 'utf8');
const cfgVer = (cfgSrc.match(/var version = '([^']+)'/) || [])[1];
const zipName = 'privacy-gate-extension-' + manifestVer + '.zip';
console.log('\nversion:', manifestVer, '| install-config.js:', cfgVer, '| zip on disk:', fs.existsSync(path.join(root, zipName)));
if (cfgVer !== manifestVer) {
  console.log('RESULT: install-config.js says ' + cfgVer + ' but the package is ' + manifestVer + ' — the pages would download the wrong build');
  process.exit(1);
}
if (!fs.existsSync(path.join(root, zipName))) {
  console.log('RESULT: install-config.js points at ' + zipName + ' and it is not in the repo');
  process.exit(1);
}
console.log('RESULT: the pages and the package agree on the version (' + manifestVer + ')');
