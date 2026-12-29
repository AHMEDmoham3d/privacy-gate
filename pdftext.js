/* قراءة PDF في المتصفح: pdf.js بيقرا الملف محليًا (مفيش رفع لأي مكان)،
   وإحنا بنعيد ترتيب الكلام العربي لأن ملفات PDF كتير بتخزّن الحروف بترتيب الشكل
   (من الشمال لليمين) مش بترتيب القراءة، وبتحوّل الحروف لأشكالها المتصلة. */
(function () {
  var CTL = /[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff\u00ad]/g;
  var AR = /[\u0621-\u064a\u066e-\u06d3\u06fa-\u06ff\ufe70-\ufefc]/;
  var WORD = /[A-Za-z0-9\u0621-\u064a\u0660-\u0669\u06f0-\u06f9\ufe70-\ufefc]/;
  var LTRISH = /^[^A-Za-z0-9\u0660-\u0669\u06f0-\u06f9]*[A-Za-z0-9\u0660-\u0669\u06f0-\u06f9][^A-Za-z0-9\u0600-\u06ff]*$/;
  var GAP = 1.5;
  var GAPG = 3.5;

  function count(re, s) { var m = s.match(re); return m ? m.length : 0; }
  var FORM = null;
  function formIndex(ch) {
    /* أشكال الحروف العربية المتصلة (FE70–FEFC): 0 = منفصل، 1 = نهائي، 2 = ابتدائي، 3 = وسطي */
    if (!FORM) {
      FORM = {};
      var lastBase = null, idx = -1;
      for (var c = 0xfe70; c <= 0xfefc; c++) {
        var g = String.fromCharCode(c), b = g.normalize('NFKC');
        if (b.length !== 1) { lastBase = null; idx = -1; continue; }
        if (b !== lastBase) { lastBase = b; idx = 0; } else { idx++; }
        FORM[g] = idx;
      }
    }
    return FORM[ch];
  }
  /* في الملفات اللي بتخزّن كل حرف لوحده، بنعرف آخر الكلمة من شكل الحرف */
  function endsWord(ch, next) {
    var a = formIndex(ch);
    if (a === undefined) return false;
    if (a === 0 || a === 1) return true;
    var b = next ? formIndex(next) : undefined;
    return b === 0;
  }

  function isLtrish(s) { return LTRISH.test(s) && !AR.test(s); }

  /* سطر واحد: نلم الحروف اللي جنب بعض في كلمة، والكلمات بترتيب الشكل،
     وبعدين نعكس ترتيب الكلمات لو السطر عربي. */
  function lineFrom(items) {
    var its = [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].str && items[i].str.trim()) its.push(items[i]);
    }
    if (!its.length) return '';
    its.sort(function (a, b) { return a.x - b.x; });

    var glyphPre = items.length > 4 && (items.reduce(function(n,i){return n + (i.str||'').trim().length;},0) / items.length) < 1.6;
    var tokens = [], cur = '';
    for (var k = 0; k < its.length; k++) {
      var it = its[k];
      var solo = !WORD.test(it.str);
      if (k > 0) {
        var prev = its[k - 1];
        var gap = it.x - (prev.x + (prev.w || 0));
        var brk = gap > (glyphPre ? 99 : GAP);
        if (glyphPre) { var fi = formIndex(it.str.charAt(0)); brk = fi === 0 || fi === 1; }
        if (solo || !WORD.test(prev.str) || brk || /\s$/.test(prev.str) || /^\s/.test(it.str)) {
          if (cur.trim()) tokens.push(cur.trim());
          cur = '';
        }
      }
      cur += it.str;
    }
    if (cur.trim()) tokens.push(cur.trim());

    var joined = tokens.join('');
    var perGlyph = its.length > 4 && (joined.length / its.length) < 1.6;
    var rtl = count(/[\u0621-\u064a\u066e-\u06d3]/g, joined) >= count(/[A-Za-z]/g, joined);
    if (rtl) {
      /* ملف بيخزّن الحرف لوحده: الحروف نفسها بترتيب الشكل، فنعكسها جوه الكلمة */
      if (perGlyph) {
        for (var q = 0; q < tokens.length; q++) {
          if (AR.test(tokens[q])) tokens[q] = tokens[q].split('').reverse().join('');
        }
      }
      tokens.reverse();
      /* جوه السطر العربي: الأرقام والإيميلات والكلام الإنجليزي ترجع لترتيبها */
      var a = 0;
      while (a < tokens.length) {
        if (!isLtrish(tokens[a])) { a++; continue; }
        var b = a;
        while (b + 1 < tokens.length && isLtrish(tokens[b + 1])) b++;
        if (b > a) {
          var run = tokens.slice(a, b + 1).reverse();
          for (var r = 0; r < run.length; r++) tokens[a + r] = run[r];
        }
        a = b + 1;
      }
    }
    var avg = joined.length / Math.max(1, tokens.length);
    if (!rtl && avg < 2.5) return tokens.join('');
    return tokens.join(' ');
  }

  function tidy(text) {
    var s = String(text || '');
    try { s = s.normalize('NFKC'); } catch (e) {}
    return s
      .replace(CTL, '')
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/([\u0621-\u064a])([0-9\u0660-\u0669])/g, '$1 $2')
      .replace(/([0-9\u0660-\u0669])([\u0621-\u064a])/g, '$1 $2')
      .replace(/[ \t]*—[ \t]*/g, ' — ')
      .replace(/[ \t]+([،؛؟:!.,])/g, '$1')
      .replace(/([،؛؟:])(?=[^\s])/g, '$1 ')
      .replace(/ +/g, ' ')
      .replace(/ *\n */g, '\n')
      .trim();
  }

  function itemsToText(items) {
    var lines = [], cur = [], y = null;
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (typeof it.str !== 'string') continue;
      var iy = it.transform ? Math.round(it.transform[5]) : 0;
      var iw = it.width || 0;
      if (y === null) y = iy;
      if (Math.abs(iy - y) > 2) {
        if (cur.length) lines.push(lineFrom(cur));
        cur = []; y = iy;
      }
      if (it.str) cur.push({ str: it.str, x: it.transform ? it.transform[4] : 0, w: iw });
      if (it.hasEOL) { if (cur.length) lines.push(lineFrom(cur)); cur = []; }
    }
    if (cur.length) lines.push(lineFrom(cur));
    return tidy(lines.join('\n'));
  }

  async function toText(buf, onPage) {
    var lib = window.pdfjsLib;
    if (!lib) throw new Error('قارئ PDF مش محمّل في الصفحة. حدّث الصفحة وجرّب تاني.');
    if (lib.GlobalWorkerOptions && !lib.GlobalWorkerOptions.workerSrc) lib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
    var doc = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
    var pages = Math.min(doc.numPages, 300), parts = [];
    for (var p = 1; p <= pages; p++) {
      var page = await doc.getPage(p);
      var tc = await page.getTextContent();
      parts.push(itemsToText(tc.items));
      if (onPage) onPage(p, pages);
      page.cleanup();
    }
    return { text: tidy(parts.join('\n\n')), pages: doc.numPages };
  }

  window.PGPdf = { toText: toText, tidy: tidy, itemsToText: itemsToText };
})();
