/* قارئ Excel مبسّط (.xlsx) — من غير أي مكتبة خارجية.
   بيقرا الشيت الأول وبيحوّله CSV، وبعدها نفس مسار الفحص العادي.
   الحدود: الشيت الأول بس، وتواريخ Excel بتطلع أرقام تسلسلية. */
(function (root) {
  'use strict';
  function u16(dv, o) { return dv.getUint16(o, true); }
  function u32(dv, o) { return dv.getUint32(o, true); }

  function findEOCD(bytes, dv) {
    for (var i = bytes.length - 22; i >= Math.max(0, bytes.length - 66000); i--) {
      if (u32(dv, i) === 0x06054b50) return i;
    }
    return -1;
  }

  function entries(arrayBuffer) {
    var bytes = new Uint8Array(arrayBuffer), dv = new DataView(arrayBuffer);
    var eocd = findEOCD(bytes, dv);
    if (eocd < 0) throw new Error('مش ملف Excel صالح');
    var count = u16(dv, eocd + 10), cdOff = u32(dv, eocd + 16), out = {};
    var p = cdOff;
    for (var i = 0; i < count; i++) {
      if (u32(dv, p) !== 0x02014b50) break;
      var method = u16(dv, p + 10), csize = u32(dv, p + 20);
      var nlen = u16(dv, p + 28), elen = u16(dv, p + 30), clen = u16(dv, p + 32);
      var lho = u32(dv, p + 42);
      var name = new TextDecoder('utf-8').decode(bytes.subarray(p + 46, p + 46 + nlen));
      out[name] = { method: method, csize: csize, lho: lho };
      p += 46 + nlen + elen + clen;
    }
    return { bytes: bytes, dv: dv, map: out };
  }

  async function extract(zip, name) {
    var e = zip.map[name];
    if (!e) return null;
    var dv = zip.dv, nlen = u16(dv, e.lho + 26), elen = u16(dv, e.lho + 28);
    var start = e.lho + 30 + nlen + elen;
    var raw = zip.bytes.subarray(start, start + e.csize);
    if (e.method === 0) return new TextDecoder('utf-8').decode(raw);
    if (typeof DecompressionStream === 'undefined') throw new Error('المتصفح ده مش بيدعم فك ضغط Excel');
    var ds = new DecompressionStream('deflate-raw');
    var buf = await new Response(new Blob([raw]).stream().pipeThrough(ds)).arrayBuffer();
    return new TextDecoder('utf-8').decode(buf);
  }

  function parseXml(s) {
    var doc = new DOMParser().parseFromString(s, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('ملف Excel تالف');
    return doc;
  }

  function sharedStrings(xml) {
    if (!xml) return [];
    var doc = parseXml(xml), out = [];
    doc.querySelectorAll('si').forEach(function (si) {
      var t = '';
      si.querySelectorAll('t').forEach(function (n) { t += n.textContent; });
      out.push(t);
    });
    return out;
  }

  function csvCell(v) {
    if (v == null) return '';
    var s = String(v).replace(/\r?\n/g, ' ');
    return /[",;\t]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  async function toCsv(arrayBuffer) {
    var zip = entries(arrayBuffer);
    var ss = sharedStrings(await extract(zip, 'xl/sharedStrings.xml'));
    var sheetName = Object.keys(zip.map).filter(function (n) {
      return /^xl\/worksheets\/sheet\d+\.xml$/.test(n);
    }).sort()[0];
    if (!sheetName) throw new Error('مفيش شيت في الملف');
    var doc = parseXml(await extract(zip, sheetName));
    var lines = [];
    doc.querySelectorAll('row').forEach(function (row) {
      var cells = [];
      row.querySelectorAll('c').forEach(function (c) {
        var t = c.getAttribute('t'), v = c.querySelector('v'), val = '';
        if (t === 's' && v) val = ss[+v.textContent] || '';
        else if (t === 'inlineStr') { var is = c.querySelector('is'); val = is ? is.textContent : ''; }
        else if (v) val = v.textContent;
        cells.push(val);
      });
      while (cells.length && cells[cells.length - 1] === '') cells.pop();
      if (cells.length) lines.push(cells.map(csvCell).join(','));
    });
    return { csv: lines.join('\n'), rows: lines.length, sheet: sheetName };
  }

  root.PGXlsx = { toCsv: toCsv };
})(typeof self !== 'undefined' ? self : this);
