import { chromium } from 'playwright';
const base = process.argv[2] || 'http://127.0.0.1:8099';
const tag = process.argv[3] || 'local';
const b = await chromium.launch();
const shots = [
  {name:'desktop', vp:{width:1440,height:900}, dsf:1},
  {name:'mobile', vp:{width:390,height:844}, dsf:2, mobile:true}
];
for (const s of shots){
  const ctx = await b.newContext({viewport:s.vp, deviceScaleFactor:s.dsf, isMobile:!!s.mobile, hasTouch:!!s.mobile});
  const p = await ctx.newPage();
  await p.goto(base+'/', {waitUntil:'networkidle'});
  await p.waitForTimeout(500);
  await p.screenshot({path:`/tmp/shots/${tag}-hero-${s.name}.png`});
  // full page
  await p.screenshot({path:`/tmp/shots/${tag}-full-${s.name}.png`, fullPage:true});
  // demo interaction
  await p.locator('#gate-samples .chip').first().click();
  await p.waitForTimeout(400);
  const demo = await p.locator('#security');
  await demo.screenshot({path:`/tmp/shots/${tag}-demo-${s.name}.png`});
  // app page
  await p.goto(base+'/app.html', {waitUntil:'networkidle'});
  await p.waitForTimeout(700);
  await p.screenshot({path:`/tmp/shots/${tag}-app-${s.name}.png`});
  await ctx.close();
}
await b.close();
console.log('done');
