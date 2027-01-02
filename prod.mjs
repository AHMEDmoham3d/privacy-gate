import { chromium } from 'playwright';
const base='https://privacy-gate-lac.vercel.app';
const b = await chromium.launch();
const errs=[];
for (const s of [{n:'desktop',vp:{width:1440,height:900},dsf:1},{n:'mobile',vp:{width:390,height:844},dsf:2,mobile:true}]){
  const ctx=await b.newContext({viewport:s.vp,deviceScaleFactor:s.dsf,isMobile:!!s.mobile,hasTouch:!!s.mobile});
  const p=await ctx.newPage();
  p.on('pageerror',e=>errs.push(s.n+': '+e.message));
  await p.goto(base+'/',{waitUntil:'networkidle'});
  await p.waitForTimeout(800);
  await p.screenshot({path:`/tmp/prod/prod-firstscreen-${s.n}.png`});
  const chip=p.locator('#gate-samples .chip').nth(0);
  if(await chip.count()){await chip.click();await p.waitForTimeout(600);}
  await p.evaluate(()=>{const h=document.querySelector('.hdr'); if(h) h.style.position='static';});
  for (const [id,sel] of [['hero','main > section.hero'],['security','#security'],['delivery','#delivery']]){
    const el=p.locator(sel).first();
    if(!await el.count()) continue;
    await el.scrollIntoViewIfNeeded(); await p.waitForTimeout(250);
    await el.screenshot({path:`/tmp/prod/prod-${id}-${s.n}.png`});
  }
  await ctx.close();
}
await b.close();
console.log('prod errors:',JSON.stringify(errs.slice(0,5)));
