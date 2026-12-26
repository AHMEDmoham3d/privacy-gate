/* توصيل موديل اختياري — بيشتغل بس لو فيه مفتاح في متغير بيئة.
   من غير مفتاح: المنتج زي ما هو، إجابة استخراجية من الجمل. مفيش مفتاح متخزن في الكود. */

export function modelConfig() {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || '';
  const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  return { enabled: !!key, key: key, model: model, provider: 'google-ai-studio' };
}

function buildPrompt(question, passages) {
  const blocks = passages.map(function (p, i) {
    return '[' + (i + 1) + '] (' + p.docName + ' — مقطع ' + (p.chunk + 1) + ')\n' + p.text;
  }).join('\n\n');
  return 'أنت مساعد داخل مكتب. جاوب على السؤال بالعربي من المقاطع اللي تحت بس.\n' +
    'قواعد صارمة:\n' +
    '- استخدم المقاطع دي بس. ممنوع أي معلومة من بره.\n' +
    '- بعد كل جملة في إجابتك حط رقم المقطع اللي جت منه بين قوسين مربعين زي [2].\n' +
    '- لو المقاطع مش فيها إجابة، اكتب بالحرف: مش موجود في المستندات.\n' +
    '- ما تزيدش عن ٩٠ كلمة، وما تخترعش أرقام أو تواريخ أو أسماء.\n\n' +
    'المقاطع:\n' + blocks + '\n\nالسؤال: ' + question;
}

/* بيرجع {text, ms, model} أو null لو مفيش مفتاح أو حصل خطأ — في الحالة دي الإجابة الاستخراجية هي اللي بتظهر. */
export async function composeAnswer(question, passages, cfg) {
  if (!cfg || !cfg.enabled || !passages.length) return null;
  const started = Date.now();
  try {
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(cfg.model) + ':generateContent?key=' + encodeURIComponent(cfg.key);
    const ctrl = new AbortController();
    const timer = setTimeout(function () { ctrl.abort(); }, 9000);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: buildPrompt(question, passages) }] }],
        generationConfig: { temperature: 0.1, maxOutputTokens: 400 }
      }),
      signal: ctrl.signal
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const cand = data && data.candidates && data.candidates[0];
    const parts = cand && cand.content && cand.content.parts;
    const text = (parts || []).map(function (p) { return p.text || ''; }).join('').trim();
    if (!text) return null;
    return { text: text.slice(0, 1200), ms: Date.now() - started, model: cfg.model };
  } catch (e) {
    return null;
  }
}
