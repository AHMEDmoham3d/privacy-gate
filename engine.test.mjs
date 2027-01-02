import './engine.js';
const E = globalThis.PGEngine;
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; } else { fail++; console.log('FAIL:', name, extra === undefined ? '' : JSON.stringify(extra)); }
}
function mk(nidBody) { return nidBody + E.nidCheckDigit(nidBody); }

// 1. مرجع خارجي: رقم معروف إنه صحيح من مكتبة مستقلة
ok('ref 29503082904221 valid', E.parseNID('29503082904221').level === 'full', E.parseNID('29503082904221'));

// 2. أرقام مولّدة
const good = mk('2880417020417');
ok('generated nid full', E.parseNID(good).level === 'full', E.parseNID(good));

// 3. أخطاء بنيوية
ok('century 4 rejected', E.parseNID('48804170204171').ok === false && E.parseNID('48804170204171').reason === 'century');
ok('feb 30 rejected', E.parseNID(mk('2950230020417')).ok === false, E.parseNID(mk('2950230020417')));
ok('gov 99 rejected', E.parseNID(mk('2950309990417')).ok === false && E.parseNID(mk('2950309990417')).reason === 'governorate');
ok('gov 88 allowed (born abroad)', E.parseNID(mk('2950308880417')).ok === true);

// 4. شيك ديجيت غلط => جزئي، مش مرفوض
const badCheck = '29503082904212';
const bc = E.parseNID(badCheck);
ok('bad checksum = partial not rejected', bc.ok === true && bc.level === 'partial', bc);

// 5. أرقام عربية + مسافات + شرطات
const ar = E.analyze({ files: [{ name: 'a', text: 'الرقم القومي ٢٩٥٠ ٣٠٨٢-٩٠٤٢ ٢١ والموبايل ٠١٠ ٠١٢٣ ٤٥٦٧' }], sector: 'general' });
const nids = ar.hits.filter(h => h.type === 'national_id');
const mob = ar.hits.filter(h => h.type === 'mobile');
ok('arabic-indic nid found once', nids.length === 1 && nids[0].value === '29503082904221', nids);
ok('arabic-indic mobile found once', mob.length === 1 && mob[0].value === '01001234567', mob);

// 6. مفيش عد مزدوج: الرقم القومي مش موبايل ولا أرضي
const one = E.analyze({ files: [{ name: 'b', text: 'رقمه 29503082904221' }], sector: 'general' });
ok('nid not double counted', one.hits.length === 1, one.hits.map(h => h.type));

// 7. موبايل بصيغة دولية
const intl = E.analyze({ files: [{ name: 'c', text: 'كلمني على +20 100 123 4567 أو 0020 111 987 6543' }], sector: 'general' });
ok('intl mobile +20', intl.hits.filter(h => h.type === 'mobile').length === 2, intl.hits.map(h => h.value));

// 8. أرضي
const land = E.analyze({ files: [{ name: 'd', text: 'تليفون المكتب 03-5551234 وتليفون تاني 0403312345' }], sector: 'general' });
ok('landline detected', land.hits.filter(h => h.type === 'landline').length === 2, land.hits.map(h => h.value + ':' + h.type));

// 9. IBAN
const ib = 'EG660019000500000026318000201';
ok('iban mod97 ok', E.ibanMod97(ib).valid === true);
ok('iban mod97 broken', E.ibanMod97('EG670019000500000026318000201').valid === false);
const iba = E.analyze({ files: [{ name: 'e', text: 'حسابنا ' + ib }], sector: 'bank' });
ok('iban found, not counted as nid/phone', iba.hits.length === 1 && iba.hits[0].type === 'iban', iba.hits.map(h => h.type));

// 10. Luhn
ok('luhn 4111111111111111', E.luhn('4111111111111111') === true);
ok('luhn bad', E.luhn('4111111111111112') === false);
const card = E.analyze({ files: [{ name: 'f', text: 'البطاقة 4111 1111 1111 1111' }], sector: 'bank' });
ok('card detected', card.hits.length === 1 && card.hits[0].type === 'card', card.hits.map(h => h.type));

// 11. سجل تجاري بالسياق بس
const noCtx = E.analyze({ files: [{ name: 'g', text: 'الفاتورة 412597 ج.م' }], sector: 'accounting' });
ok('no commercial register without context', noCtx.hits.filter(h => h.type === 'commercial_register').length === 0, noCtx.hits.map(h => h.type));
const withCtx = E.analyze({ files: [{ name: 'h', text: 'السجل التجاري 412597 والبطاقة الضريبية 772-114-903' }], sector: 'accounting' });
ok('commercial register with context', withCtx.hits.filter(h => h.type === 'commercial_register').length === 1, withCtx.hits.map(h => h.type));
ok('tax card with context', withCtx.hits.filter(h => h.type === 'tax_card').length === 1);

// 12. مفيش تخمين: مرسل/تاريخ غير معروف
const plain = E.analyze({ files: [{ name: 'k', text: 'مريض رقم قومي 29503082904221 عنده سكري' }], sector: 'hospital' });
ok('unknown person stays unknown', plain.hits.every(h => h.person === null), plain.hits.map(h => h.person));
ok('unknown date stays unknown', plain.hits.every(h => h.date === null));
ok('unknown reported in totals', plain.unknownPerson === plain.total && plain.unknownDate === plain.total);

// 13. مواضع المقاطع صح
const t = 'قبل 29503082904221 بعد';
const hit = E.analyze({ files: [{ name: 'm', text: t }], sector: 'general' }).hits[0];
ok('offsets point at the value', t.slice(hit.start, hit.end) === '29503082904221', t.slice(hit.start, hit.end));

// 14. ضوضاء: أرقام مش شخصية
const noise = 'فاتورة 48700 جنيه بتاريخ 20/12/2026، 17 مريض، 3 عمليات، رقم 114، إجمالي 142000';
const nres = E.analyze({ files: [{ name: 'n', text: noise }], sector: 'general' });
ok('no personal data in plain invoice', nres.hits.filter(h => h.type !== 'sensitive').length === 0, nres.hits.map(h => h.type + ':' + h.value));

// 15. CSV
const csv = 'date,sender,message\n2026-12-20,سارة,"العميل 29503082904221 موبايله 01012345678"';
const cres = E.analyze({ files: [{ name: 'o.csv', text: csv }], sector: 'bank' });
ok('csv parsed with person + date', cres.hits[0].person === 'سارة' && cres.hits[0].date === '2026-12-20', cres.hits.map(h => [h.person, h.date]));

// 16. واتساب
const wa = '[20/12/2026, 09:16:02 ص] مريم: مريضة 29503082904221\n[20/12/2026, 09:20:00 ص] أحمد: تمام';
const wres = E.analyze({ files: [{ name: 'p.txt', text: wa }], sector: 'hospital' });
ok('whatsapp header parsed', wres.hits[0].person === 'مريم' && wres.hits[0].date === '2026-12-20', wres.hits.map(h => [h.person, h.date]));
ok('two records', wres.records === 2, wres.records);

// 17. قناع
ok('mask nid hides middle', E.maskValue('national_id', '29503082904221') === '295••••••••21', E.maskValue('national_id', '29503082904221'));
ok('mask email keeps domain', E.maskValue('email', 'labs@example.com').endsWith('@example.com'));

// 18. السجل التجاري ٦ أرقام والبطاقة الضريبية ٩ — التسمية بالطول، مش بالعمود بس
const regCsv = 'اسم الشركة,السجل التجاري,البطاقة الضريبية\nالنيل للتجارة,046344,047-554-205\nالدلتا للأدوية,194130,537-587-534';
const rres = E.analyze({ files: [{ name: 'r.csv', text: regCsv }], sector: 'accounting' });
const crVals = rres.hits.filter(h => h.type === 'commercial_register').map(h => h.value);
const tcVals = rres.hits.filter(h => h.type === 'tax_card').map(h => h.value);
ok('6-digit cell = commercial register', crVals.length === 2 && crVals.indexOf('046344') >= 0, crVals);
ok('9-digit cell = tax card', tcVals.length === 2 && tcVals.indexOf('047-554-205') >= 0, tcVals);
ok('no short value labelled tax card', tcVals.every(v => String(v).replace(/\D/g, '').length >= 7), tcVals);

// 19. نفس القاعدة في النص الحر: التسمية مش كفاية لو الطول غلط
const regProse = 'السجل التجاري رقم 046344 والبطاقة الضريبية 047-554-205 وبطاقة ضريبية 1234567';
const pres = E.analyze({ files: [{ name: 'p.txt', text: regProse }], sector: 'general' });
const pcr = pres.hits.filter(h => h.type === 'commercial_register').map(h => h.value.replace(/\D/g, ''));
const ptc = pres.hits.filter(h => h.type === 'tax_card').map(h => h.value.replace(/\D/g, ''));
ok('prose 6-digit -> commercial register', pcr.indexOf('046344') >= 0, pcr);
ok('prose 9-digit -> tax card', ptc.indexOf('047554205') >= 0, ptc);
ok('prose 7-digit (old form) -> tax card', ptc.indexOf('1234567') >= 0, ptc);
ok('shape guard exposes the rule', E.regShapeOk('commercial_register', '046344') === true && E.regShapeOk('commercial_register', '0463441') === false, 'shape');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
