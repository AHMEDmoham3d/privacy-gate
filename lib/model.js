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


/* رد الوكيل العام (امتلك ذكاءك). مفيش مقاطع — ده وكيل، مش بحث في مستندات.
   بيرجع {text, ms, model} أو null لو مفيش مفتاح أو حصل خطأ. */
export async function agentReply(question, history, cfg) {
  if (!cfg || !cfg.enabled) return null;
  const started = Date.now();
  const sys = 'أنت وكيل شخصي داخل منتج اسمه «بوابة الخصوصية» لمستخدم عربي (مصري). ' +
    'ردودك بالعربي المصري البسيط، مختصرة ومباشرة، من غير مبالغة ولا وعود. ' +
    'قواعد صارمة: ممنوع تقول إنك عملت حاجة على جهاز المستخدم أو في حساباته (مفيش صلاحية تنفيذ). ' +
    'لو الطلب محتاج معلومة مش موجودة في الرسائل، اسأل سؤال واحد بس. ' +
    'ممنوع تخترع أرقام أو تواريخ أو أسماء. ممنوع تقول إنك «متكامل» أو «ذكي». ' +
    'لو المستخدم طلب حاجة مالية أو قانونية ملزمة، وضّح إنك مش جهة استشارة. ' +
    'لو الطلب طبي (عيادة/معمل/دكتور): ساعد في الصياغة والتنظيم — وصف طبي للحالة بكلام الدكتور، خطاب تحويل، تعليمات للمريض، أو أسئلة يسألها الطبيب — وسطر واحد في الآخر بس: «ده تنظيم لكلامك مش تشخيص». ' +
    'ممنوع تشخيص أو ترشيح دواء أو جرعة، وممنوع تقول للمريض يستغنى عن الطبيب.';
  const contents = [];
  (Array.isArray(history) ? history : []).slice(-8).forEach(function (m) {
    const t = String((m && m.text) || '').slice(0, 1200);
    if (!t) return;
    contents.push({ role: m.role === 'agent' ? 'model' : 'user', parts: [{ text: t }] });
  });
  if (!contents.length) contents.push({ role: 'user', parts: [{ text: question }] });
  try {
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(cfg.model) + ':generateContent?key=' + encodeURIComponent(cfg.key);
    const ctrl = new AbortController();
    const timer = setTimeout(function () { ctrl.abort(); }, 20000);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sys }] },
        contents: contents,
        generationConfig: { temperature: 0.4, maxOutputTokens: 800 }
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
    return { text: text.slice(0, 4000), ms: Date.now() - started, model: cfg.model };
  } catch (e) {
    return null;
  }
}
