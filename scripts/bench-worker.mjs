import {parentPort,workerData} from 'node:worker_threads';
import '../data.js';import '../engine.js';import '../patterns.js';
// Jeden przebieg pomiaru: jedna koncepcja silnika na jednym przypadku i ziarnie, z wirtualnym zegarem (8.61).
// Dostaje {input}, oddaje najlepsze miasta koncepcji i chwilę (w czasie wirtualnym), w której padł jej najlepszy wynik.
const E=globalThis.HOH_ENGINE;
E.useVirtualClock(true);
const {input}=workerData;
let bestTotal=-Infinity,bestAt=0;
const track=c=>{const t=c?.choices?.[0]?.stats?.equivalent?.total;if(t>bestTotal+1e-6){bestTotal=t;bestAt=E.clockStats().virtualMs;}};
try{
 const r=await E.generate(globalThis.HOH_DATA.buildings,input,(done,total,checkpoint)=>track(checkpoint));
 track(r);
 const choices=r.choices.map(c=>({list:c.list.map(({id,x,y,w,h,uid})=>({id,x,y,w,h,uid})),total:c.stats.equivalent.total,options:c.options,oldCount:c.oldCount,title:c.title}));
 parentPort.postMessage({ok:true,choices,bestAt,clock:E.clockStats()});
}catch(error){parentPort.postMessage({ok:false,error:error.message,clock:E.clockStats()});}
