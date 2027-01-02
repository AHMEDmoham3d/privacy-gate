import { chromium } from 'playwright';
const base = process.argv[2];
const tag = process.argv[3];
const b = await chromium.launch();
const secs = ['hero','result','delivery','security','learning','run','engine','price','limits'];
const vps = [{n:'desktop', vp:{width:1440,height:900}, dsf:1},{n:'mobile', vp:{width:390,height:844}, dsf:2, mobile:true}];
for (const s of vps){
  const ctx = await b.newContext({viewport:s.vp, deviceScaleFactor:s.dsf, isMobile:!!s.mobile, hasTouch:!!s.mobile});
  const p = await ctx.newPage();
  await p.goto(base+'/', {waitUntil:'networkidle'});
  await p.waitForTimeout(600);
  // run the demo so the security shot shows a real result
  const chip = p.locator('#gate-samples .chip').nth(1);
  if (await chip.count()) { await chip.click(); await p.waitForTimeout(500); }
  for (const id of secs){
    const sel = id==='hero' ? 'body > main > section.hero' : '#'+id;
    const el = p.locator(sel).first();
    if (!await el.count()) { console.log('missing', id); continue; }
    await el.scrollIntoViewIfNeeded();
    await p.waitForTimeout(150);
    await el.screenshot({path:`/tmp/shots/${tag}-${id}-${s.n}.png`});
  }
  const foot = p.locator('footer.foot');
  await foot.scrollIntoViewIfNeeded();
  await foot.screenshot({path:`/tmp/shots/${tag}-footer-${s.n}.png`});
  await p.goto(base+'/app.html', {waitUntil:'networkidle'});
  await p.waitForTimeout(800);
  await p.screenshot({path:`/tmp/shots/${tag}-app-${s.n}.png`});
  await ctx.close();
}
await b.close();
console.log('sections done');
