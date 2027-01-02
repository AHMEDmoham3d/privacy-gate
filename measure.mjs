import { chromium } from 'playwright';
const b = await chromium.launch();
const p = await b.newPage({viewport:{width:1440,height:900}});
await p.goto('http://127.0.0.1:8099/', {waitUntil:'networkidle'});
const r = await p.evaluate(()=>{
  const g=(s)=>{const e=document.querySelector(s); if(!e) return null; const b=e.getBoundingClientRect(); return {s, x:Math.round(b.x), w:Math.round(b.width), right:Math.round(b.right)};};
  return [g('.wrap'),g('#result .wrap'),g('#result .ex'),g('#result .chips'),g('#result .ex-card'),g('#security .gate'),document.documentElement.clientWidth];
});
console.log(JSON.stringify(r,null,1));
await b.close();
