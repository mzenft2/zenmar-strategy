import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import '../data.js';import '../engine.js';
// 8.63: ocena przyrostowa musi dawać dokładnie to samo co pełne liczenie — po każdym z tysięcy losowych ruchów
// (przesunięcie, zamiana, obrót, usunięcie, dodanie) na mieście Marka porównujemy wszystkie liczby oceny.
const E=HOH_ENGINE,loaded=E.readProject(HOH_DATA.buildings,JSON.parse(fs.readFileSync(new URL('../references/zenmar-optimized.json',import.meta.url))));
const start=loaded.result.choices[0],o=start.options;
function rng(seed){return ()=>{seed=(seed*1103515245+12345)%2147483648;return seed/2147483648;};}
test('incremental evaluation equals the full evaluation after every random move',()=>{
 const r=rng(7),pick=a=>a[Math.floor(r()*a.length)];let list=start.list.map(b=>({...b}));const spare=[...start.list.filter(b=>b.points)];
 for(let step=0;step<3000;step++){
  const m=r();list=list.map(b=>({...b}));
  if(m<.3){const a=pick(list);a.x=Math.max(0,Math.min(E.W-a.w,a.x+Math.floor(r()*7)-3));a.y=Math.max(0,Math.min(E.H-a.h,a.y+Math.floor(r()*7)-3));}
  else if(m<.5){const a=pick(list),b=pick(list);[a.x,b.x]=[b.x,a.x];[a.y,b.y]=[b.y,a.y];}
  else if(m<.6){const a=pick(list);[a.w,a.h]=[a.h,a.w];}
  else if(m<.8&&list.length>40){list.splice(Math.floor(r()*list.length),1);}
  else{const d=pick(spare);list.push({...d,uid:1000+step,x:Math.floor(r()*(E.W-d.w)),y:Math.floor(r()*(E.H-d.h))});}
  E.useIncremental(true);const fast=E.evaluate(list,o);E.useIncremental(false);const full=E.evaluate(list,o);E.useIncremental(true);
  // Restore the cache that the full call cleared: the incremental path must also hold over a long chain of moves.
  if(step%50)E.evaluate(list,o);
  assert.deepEqual(fast,full,'step '+step);
 }
});
test('a long chain without resets: every move reuses the previous evaluation and still matches',()=>{
 const r=rng(11),pick=a=>a[Math.floor(r()*a.length)];let list=start.list.map(b=>({...b}));E.useIncremental(true);const results=[];
 for(let step=0;step<2000;step++){list=list.map(b=>({...b}));const a=pick(list);a.x=Math.max(0,Math.min(E.W-a.w,a.x+Math.floor(r()*5)-2));results.push([list,E.evaluate(list,o)]);}
 E.useIncremental(false);for(const [l,s] of results)assert.deepEqual(s,E.evaluate(l,o));E.useIncremental(true);
});
