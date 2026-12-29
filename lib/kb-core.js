/* منطق المعرفة الصافي — من غير تخزين، عشان يتاختبر لوحده. */
import { normalize, tokenize, tokensMatch, uniq } from './arabic.js';
import { variants } from './synonyms.js';

export const MAX_TOTAL_CHARS = 3000000;
export const MAX_DOCS = 200;
export const MAX_DOC_CHARS = 1500000;


/* تقطيع: بنحافظ على السطور، وبنكسر السطر الطويل عند الجمل، مع تراكب بسيط بين المقاطع. */
export function chunkText(text, target, overlap) {
  target = target || 700; overlap = overlap || 120;
  const clean = String(text || '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ');
  const chunks = [];
  let i = 0, start = 0;
  while (start < clean.length && chunks.length < 5000) {
    let end = Math.min(clean.length, start + target);
    if (end < clean.length) {
      const nl = clean.lastIndexOf('\n', end);
      const dot = Math.max(clean.lastIndexOf('. ', end), clean.lastIndexOf('؟ ', end), clean.lastIndexOf('! ', end));
      const cut = Math.max(nl, dot);
      if (cut > start + Math.floor(target * 0.5)) end = cut + 1;
    }
    const piece = clean.slice(start, end).trim();
    if (piece) chunks.push({ i: i++, start: start, text: piece });
    if (end >= clean.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
}

function corpus(kb) {
  const out = [];
  kb.docs.forEach(function (d) {
    (d.chunks || []).forEach(function (c) {
      out.push({ docId: d.id, docName: d.name, i: c.i, text: c.text, toks: uniq(tokenize(c.text)) });
    });
  });
  return out;
}

const K1 = 1.2, B = 0.75;

export function search(kb, query, limit) {
  limit = limit || 40;
  const qs = uniq(tokenize(query));
  if (!qs.length) return { results: [], terms: [], total: 0 };
  /* كل كلمة في السؤال ومعاها مرادفاتها — عشان «فترة» تلاقي «مدة» */
  const qv = {};
  qs.forEach(function (q) { qv[q] = [q].concat(variants(q).map(normalize)); });
  function hitAny(list, tok) {
    for (let i = 0; i < list.length; i++) { if (tokensMatch(list[i], tok)) return true; }
    return false;
  }
  const chunks = corpus(kb);
  if (!chunks.length) return { results: [], terms: qs, total: 0 };

  const avgLen = chunks.reduce(function (n, c) { return n + c.toks.length; }, 0) / chunks.length || 1;
  const df = {};
  qs.forEach(function (q) {
    let n = 0;
    chunks.forEach(function (c) {
      for (let j = 0; j < c.toks.length; j++) { if (hitAny(qv[q], c.toks[j])) { n++; break; } }
    });
    df[q] = n;
  });
  const N = chunks.length;
  const idf = {};
  qs.forEach(function (q) { idf[q] = Math.log(1 + (N + 1) / (df[q] + 0.5)); });

  const nq = normalize(query);
  const scored = chunks.map(function (c) {
    let score = 0, matched = 0;
    const len = c.toks.length || 1;
    qs.forEach(function (q) {
      let tf = 0, exact = 0;
      for (let j = 0; j < c.toks.length; j++) {
        if (tokensMatch(q, c.toks[j])) exact++;
        else if (hitAny(qv[q], c.toks[j])) tf++;
      }
      tf += exact;
      if (!tf) return;
      matched++;
      const w = exact ? 1 : 0.7; /* المرادف بيتحسب، بس أقل من الكلمة نفسها */
      score += w * idf[q] * (tf * (K1 + 1)) / (tf + K1 * (1 - B + B * len / avgLen));
    });
    if (matched && nq.length > 3 && normalize(c.text).indexOf(nq) >= 0) score += 2.5;
    return { docId: c.docId, docName: c.docName, i: c.i, text: c.text, score: score, matched: matched, idf: idf };
  }).filter(function (c) { return c.score > 0; })
    .sort(function (a, b) { return b.score - a.score; })
    .slice(0, Math.min(limit, 40));

  const unknown = qs.filter(function (q) { return !df[q]; });
  return { results: scored, terms: qs, searchable: qs.filter(function (q) { return df[q] > 0; }), unknown: unknown, df: df, total: chunks.length };
}

export function splitSentences(text) {
  return String(text || '')
    .split(/\n+/)
    .reduce(function (acc, line) {
      return acc.concat(line.split(/(?<=[.!?؟؛])\s+/));
    }, [])
    .map(function (s) { return s.trim(); })
    .filter(function (s) { return s.length > 12; });
}

/* الإجابة: جمل من المقاطع المسترجعة نفسها. مفيش تأليف. */
export function buildAnswer(query, searchOut) {
  const qs = searchOut.terms || [];
  if (!searchOut.results.length) {
    return { mode: 'extractive', answered: false, points: [], closest: [], confidence: 'none', coverage: 0, matchedTerms: qs, unknown: searchOut.unknown || [] };
  }
  const idf = searchOut.results[0].idf || {};
  const maxMatched = searchOut.results[0].matched || 1;
  const needMatched = Math.max(1, Math.ceil(maxMatched * 0.6));
  const cand = [];
  searchOut.results.slice(0, 25).forEach(function (r, ri) {
    if ((r.matched || 0) < needMatched && ri > 0) return;
    splitSentences(r.text).forEach(function (s, si) {
      /* عنوان بند لوحده مش إجابة — بنشيله من المرشحين. */
      if (/^البند\s*\d+/.test(s) && s.length < 90) return;
      const toks = uniq(tokenize(s));
      let hit = 0, weight = 0;
      qs.forEach(function (q) {
        const list = [q].concat(variants(q).map(normalize));
        if (toks.some(function (t) { return list.some(function (v) { return tokensMatch(v, t); }); })) { hit++; weight += (idf[q] || 1); }
      });
      if (!hit) return;
      const words = toks.length || 1;
      const score = (weight + (ri === 0 ? 0.35 : 0)) * (1 / (1 + Math.log(1 + words / 25)));
      cand.push({ text: s, docId: r.docId, docName: r.docName, chunk: r.i, pos: si, chunkScore: r.score, score: score, hit: hit });
    });
  });
  cand.sort(function (a, b) { return b.score - a.score; });
  const perChunk = {};
  const points = [];
  for (let i = 0; i < cand.length && points.length < 4; i++) {
    const c = cand[i];
    perChunk[c.docId + ':' + c.chunk] = (perChunk[c.docId + ':' + c.chunk] || 0) + 1;
    if (perChunk[c.docId + ':' + c.chunk] > 2) continue;
    const norm = function (x) { return normalize(x).replace(/\s+/g, ' '); };
    const dup = points.some(function (p) {
      const a = norm(p.text), b = norm(c.text);
      return a === b || (b.length > 20 && a.indexOf(b) >= 0) || (a.length > 20 && b.indexOf(a) >= 0);
    });
    if (dup) continue;
    points.push(c);
  }
  points.sort(function (a, b) {
    if (a.docId !== b.docId) return a.docId < b.docId ? -1 : 1;
    if (a.chunk !== b.chunk) return a.chunk - b.chunk;
    return a.pos - b.pos;
  });
  const covered = {};
  points.forEach(function (p) {
    uniq(tokenize(p.text)).forEach(function (t) {
      qs.forEach(function (q) {
        const list = [q].concat(variants(q).map(normalize));
        if (list.some(function (v) { return tokensMatch(v, t); })) covered[q] = true;
      });
    });
  });
  const coveredAll = Object.keys(covered);
  const frac = qs.length ? coveredAll.length / qs.length : 0;

  /* شرط إننا نسميها «إجابة»:
     ١) تغطية نص كلمات السؤال، أو
     ٢) كلمة واحدة نادرة في المستندات (df صغير) — يعني بتفرق فعلًا.
     كلمة زي «شركة» موجودة في كل حتة، لوحدها مش دليل إن المستند بيتكلم عن السؤال. */
  const enough = qs.length <= 1 ? coveredAll.length >= 1 : (coveredAll.length >= 2 || frac >= 0.5);
  const answered = points.length > 0 && enough;
  const confidence = !answered ? 'none' : (frac >= 0.66 ? 'high' : 'medium');
  return {
    mode: 'extractive',
    answered: answered,
    points: answered ? points : [],
    closest: answered ? [] : points.slice(0, 3),
    confidence: confidence,
    matchedTerms: qs,
    unknown: searchOut.unknown || [],
    coverage: Math.round(frac * 100)
  };
}

export function totals(kb) {
  let chars = 0, chunks = 0;
  kb.docs.forEach(function (d) { chars += d.chars || 0; chunks += (d.chunks || []).length; });
  return { docs: kb.docs.length, chars: chars, chunks: chunks };
}
