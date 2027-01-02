import { chromium } from 'playwright';
const base='http://127.0.0.1:8099';
const b = await chromium.launch();
const order=['hero','result','delivery','security','learning','run','engine','price','limits','footer'];
const errs=[];
for (const s of [{n:'desktop',vp:{width:1440,height:900},dsf:1},{n:'mobile',vp:{width:390,height:844},dsf:2,mobile:true}]){
  const ctx=await b.newContext({viewport:s.vp,deviceScaleFactor:s.dsf,isMobile:!!s.mobile,hasTouch:!!s.mobile});
  const p=await ctx.newPage();
  p.on('pageerror',e=>errs.push(s.n+' pageerror: '+e.message));
  p.on('console',m=>{if(m.type()==='error')errs.push(s.n+' console: '+m.text().slice(0,120));});
  await p.goto(base+'/',{waitUntil:'networkidle'});
  await p.waitForTimeout(700);
  await p.screenshot({path:`/tmp/final/00-firstscreen-${s.n}.png`});
  // clean section shots: the sticky header would otherwise float over each element
  await p.evaluate(()=>{const h=document.querySelector('.hdr'); if(h) h.style.position='static';});
  // demo: use the accounting sample so the section shows a real result
  const chip=p.locator('#gate-samples .chip').nth(0);
  if(await chip.count()){await chip.click();await p.waitForTimeout(600);}
  let i=1;
  for(const id of order){
    const sel= id==='hero' ? 'main > section.hero' : (id==='footer' ? 'footer.foot' : '#'+id);
    const el=p.locator(sel).first();
    if(!await el.count()){console.log('MISSING',id);continue;}
    await el.scrollIntoViewIfNeeded(); await p.waitForTimeout(200);
    await el.screenshot({path:`/tmp/final/${String(i).padStart(2,'0')}-${id}-${s.n}.png`});
    i++;
  }
  await p.screenshot({path:`/tmp/final/99-full-${s.n}.png`, fullPage:true});
  await p.goto(base+'/app.html',{waitUntil:'networkidle'}); await p.waitForTimeout(800);
  await p.screenshot({path:`/tmp/final/98-app-${s.n}.png`});
  await ctx.close();
}
await b.close();
console.log('errors:', JSON.stringify(errs.slice(0,10)));
