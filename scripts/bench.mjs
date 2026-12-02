import {Worker} from 'node:worker_threads';import os from 'node:os';import fs from 'node:fs';
import '../data.js';import '../engine.js';import '../patterns.js';
// Zestaw miast wzorcowych (8.61, decyzja Marka 02.12.2026: „ogarnij”). Ten sam przypadek, ziarno i budżet pracy
// dają to samo miasto na każdym komputerze, więc dwie wersje silnika da się porównać liczbami przed publikacją.
// Użycie: node scripts/bench.mjs [--seeds 3] [--seconds 60] [--only marek,full80] [--label 8.61] [--against 8.60]
// Wynik: tabela w terminalu i plik bench-results/<label>.json. Czas jest wirtualny (praca silnika), nie zegarowy.
const E=globalThis.HOH_ENGINE,DATA=globalThis.HOH_DATA;
const arg=(name,def)=>{const i=process.argv.indexOf('--'+name);return i>0?process.argv[i+1]:def;};
const SEEDS=Number(arg('seeds',3)),SECONDS=Number(arg('seconds',60)),ONLY=arg('only','')?.split(',').filter(Boolean),LABEL=arg('label','wynik'),AGAINST=arg('against',null);

const read=p=>JSON.parse(fs.readFileSync(new URL('../'+p,import.meta.url)));
const marek=read('references/zenmar-optimized.json'),marekHand=read('references/zenmar-normalized.json');
const grid=fn=>Array.from({length:80},(_,i)=>!!fn(Math.floor(i/10),i%10));
const pattern=n=>read(`patterns/schemat-gracza-${n}.json`).tiles;
const workshops=era=>Object.fromEntries(E.currentFor({era}).map(id=>[id,2]));
const base={...marek.options,referenceSchemes:true,engineMode:'portfolio',searchSeconds:600};
const era=(id,extra)=>({...base,era:id,fountainMode:'catalog',fountainLevel:30,fountainPoints:undefined,fountainRange:undefined,workshopCounts:workshops(id),oldCount:E.oldFor({era:id})?3:0,...extra});

// Przypadki wybrane po naradzie trzech (Astra, Carbon, Fable): miasto Marka od zera i od jego mapy, pełna plansza,
// późna epoka z premium, poszarpany teren gracza, kształt L, młode miasto bez pieca, wysoki próg posiadanych farm.
const CASES=[
 {id:'marek',name:'Miasto Marka od zera (wczesny gotyk, 66 pól)',o:{...base}},
 {id:'marek-mapa',name:'Miasto Marka od jego ręcznej mapy',o:{...base},seed:marekHand.layout},
 {id:'full80',name:'Pełna plansza 80 pól, wczesny gotyk',o:{...base,tiles:grid(()=>true)}},
 {id:'late-premium',name:'Późny gotyk, pełna plansza, premium i wieża 10',o:era('late-gothic',{tiles:grid(()=>true),premium:{premiumFarm:2,premiumHome:3,premiumCulture:2},towerLevel:10,fountainLevel:45})},
 {id:'gracz7',name:'Teren gracza 7 (56 pól), wieki średnie',o:era('high-middle-ages',{tiles:pattern(7)})},
 {id:'l-ksztalt',name:'Bizancjum, teren w kształcie L (44 pola)',o:era('byzantine',{tiles:grid((r,c)=>c<4||r>=6&&c<10).map((v,i)=>v&&i!==79)})},
 {id:'mlode',name:'Epoka brązu, 30 pól, bez pieca',o:era('bronze-age',{tiles:grid((r,c)=>r<5&&c<6),optional:[],towerLevel:0,premium:{premiumFarm:0,premiumHome:0,premiumCulture:0}})},
 {id:'farmy-80',name:'Sycylia, teren gracza 4 (73 pola), 20 posiadanych farm',o:era('sicily',{tiles:pattern(4),ownedFarms:{ruralFarm:12,domesticFarm:8}})},
].filter(c=>!ONLY?.length||ONLY.includes(c.id));

function concepts(input){
 const list=[['fresh','reference-schemes'],['edge','edge-bands'],['horizontal','rows-horizontal'],['vertical','rows-vertical'],['shelves','shelves']];
 if(input.seedLayouts?.length){list.push(['continued','frontiers']);list.unshift(['polish','polish']);}
 return list.map(([id,mode],i)=>({id,input:{...input,engineMode:mode,workerBudgetMs:SECONDS*1000,startSeed:id==='polish'?input.startSeed+7919:input.startSeed+i*1009,seedLayouts:id==='continued'||id==='polish'?input.seedLayouts:[]}}));
}

const jobs=[];
for(const c of CASES)for(let s=0;s<SEEDS;s++){
 const input={...c.o,startSeed:10007+s*104729,patterns:(globalThis.HOH_PATTERNS||[]).map(({id,name,source,era,tiles,layout})=>({id,name,source,era,tiles,layout})),seedLayouts:c.seed?[{list:c.seed,seed:1}]:[]};
 try{E.validateOptions(E.normalized(input));}catch(error){console.error(`Przypadek ${c.id}: ${error.message}`);process.exit(1);}
 for(const k of concepts(input))jobs.push({case:c,seed:s,concept:k.id,input:k.input});
}
const slots=Math.max(1,os.availableParallelism()-1);
console.log(`Zestaw wzorcowy: ${CASES.length} przypadków × ${SEEDS} ziarna, ${jobs.length} przebiegów po ${SECONDS} s pracy, ${slots} wątków naraz.`);
const started=Date.now();let done=0;
const run=job=>new Promise(resolve=>{job.t0=Date.now();const w=new Worker(new URL('./bench-worker.mjs',import.meta.url),{workerData:{input:job.input}});
 w.once('message',m=>{job.out=m;job.realS=Math.round((Date.now()-job.t0)/1000);w.terminate();done++;process.stdout.write(`\r${done}/${jobs.length} przebiegów, ${Math.round((Date.now()-started)/1000)} s`);resolve();});
 w.once('error',e=>{job.out={ok:false,error:e.message};done++;resolve();});});
let next=0;await Promise.all(Array.from({length:Math.min(slots,jobs.length)},async()=>{while(next<jobs.length)await run(jobs[next++]);}));
console.log('\n');
console.log('Najdłuższe przebiegi (s zegarowe): '+[...jobs].sort((a,b)=>(b.realS||0)-(a.realS||0)).slice(0,5).map(j=>j.case.id+'#'+j.seed+' '+j.concept+' '+j.realS).join(', '));

function hydrate(c){const options=E.normalized({...c.options,enforceLayout:true}),cat=E.prepare(DATA.buildings,options);
 const list=c.list.map(b=>({...cat[b.id],x:b.x,y:b.y,w:b.w,h:b.h,uid:b.uid}));const stats=E.evaluate(list,options);stats.equivalent=E.equivalent(stats,options);
 return {list,options,cat,stats,oldCount:c.oldCount,quality:E.layoutQuality(list,options)};}
const rows=[];
for(const c of CASES)for(let s=0;s<SEEDS;s++){
 const mine=jobs.filter(j=>j.case===c&&j.seed===s),choices=[];
 for(const j of mine)if(j.out?.ok)for(const ch of j.out.choices){const h=hydrate(ch);h.concept=j.concept;h.bestAt=j.out.bestAt;h.valid=!E.validate(h.list,h.options,h.cat);choices.push(h);}
 const valid=choices.filter(x=>x.valid).sort(E.rankChoices),best=valid[0];
 const failed=mine.filter(j=>!j.out?.ok).map(j=>j.concept+': '+(j.out?.error||'brak'));
 if(!best){rows.push({case:c.id,seed:s,valid:false,failed});continue;}
 const q=best.quality,rowsBest=valid.filter(x=>E.rowCompliant(x.quality)).sort((a,b)=>b.stats.equivalent.total-a.stats.equivalent.total)[0];
 const topValue=Math.max(...valid.map(x=>x.stats.equivalent.total)),gap=E.boundGap(best,best.cat);
 rows.push({case:c.id,seed:s,valid:true,concept:best.concept,total:Math.round(best.stats.equivalent.total),topValue:Math.round(topValue),gapPercent:gap.gapPercent==null?null:+gap.gapPercent.toFixed(2),free:q.free,pairs:q.pairs.length,crowded:q.clutterPairs.length,loose:q.loose,producers:q.producers,rowCompliant:E.rowCompliant(q),rowsPrice:rowsBest?+(100*(topValue-rowsBest.stats.equivalent.total)/topValue).toFixed(2):null,bestAtS:+(best.bestAt/1000).toFixed(1),failed,layout:best.list.map(({id,x,y,w,h})=>({id,x,y,w,h}))});
}

let before=null;if(AGAINST&&fs.existsSync(`bench-results/${AGAINST}.json`))before=JSON.parse(fs.readFileSync(`bench-results/${AGAINST}.json`));
const fmt=n=>n==null?'—':new Intl.NumberFormat('pl-PL').format(n);
console.log(['Przypadek','Ziarno','Wygrał','Wartość','Najwyższa wartość','Δ do poprzedniej','Odstęp od pułapu %','Dziury','Luźni/prod.','Cena rzędów %','Najlepszy w s'].join(' | '));
for(const r of rows){const old=before?.rows.find(x=>x.case===r.case&&x.seed===r.seed);
 if(!r.valid){console.log(`${r.case} | ${r.seed} | BRAK POPRAWNEGO MIASTA | ${r.failed.join('; ')}`);continue;}
 const delta=old?.valid?(100*(r.total-old.total)/old.total).toFixed(2)+'%':'—';
 console.log([r.case,r.seed,r.concept,fmt(r.total),fmt(r.topValue),delta,r.gapPercent??'—',r.free,`${r.loose}/${r.producers}`,r.rowsPrice??'—',r.bestAtS].join(' | '));}
const summary={label:LABEL,date:new Date().toISOString(),seconds:SECONDS,seeds:SEEDS,realSeconds:Math.round((Date.now()-started)/1000),rows};
fs.mkdirSync('bench-results',{recursive:true});fs.writeFileSync(`bench-results/${LABEL}.json`,JSON.stringify(summary));
if(before){const worse=rows.filter(r=>{const o=before.rows.find(x=>x.case===r.case&&x.seed===r.seed);return o?.valid&&(!r.valid||r.total<o.total);});console.log(worse.length?`\nGORZEJ niż ${AGAINST}: ${worse.map(r=>r.case+'#'+r.seed).join(', ')}`:`\nŻaden przypadek nie jest gorszy niż ${AGAINST}.`);}
console.log(`\nZapisane: bench-results/${LABEL}.json · ${summary.realSeconds} s zegarowych.`);
