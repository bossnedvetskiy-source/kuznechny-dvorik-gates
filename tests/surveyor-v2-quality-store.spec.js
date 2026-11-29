import {test,expect} from '@playwright/test';
test('quality ledger persists, rejects stale concurrent actions and separates owners',async({page,context})=>{
 await page.goto('/surveyor-app/index.html');
 const result=await page.evaluate(async()=>{
  const {createTrainingQualityStore}=await import('/surveyor-app/v2-quality-store.js');
  const db=await new Promise((resolve,reject)=>{
   const q=indexedDB.open('kd-quality-test-'+crypto.randomUUID(),1);
   q.onupgradeneeded=()=>q.result.createObjectStore('meta',{keyPath:'key'});
   q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);
  });
  const actor={id:'owner-1',role:'owner'},other={id:'owner-2',role:'owner'};
  let active=true;const a=createTrainingQualityStore(db,actor,()=>active),b=createTrainingQualityStore(db,actor,()=>true);
  const at='2026-11-29T10:00:00.000Z';
  const first=await a.create(at);
  const input={instanceId:first.instanceId,expectedRevision:0,event:{id:'e1',at,caseId:'training-gate-1',action:'open',ticketId:'t1',category:'coating',description:'Учебный дефект'}};
  const writes=await Promise.allSettled([a.post(input),b.post({...input,event:{...input.event,id:'e2',ticketId:'t2'}})]);
  const restored=await b.load();
  const isolated=await createTrainingQualityStore(db,other,()=>true).load();
  const reset=await b.reset(restored.instanceId,restored.revision,at);
  const stale=(await Promise.allSettled([a.post(input)]))[0].status;
  active=false;const inactive=(await Promise.allSettled([a.load()]))[0].status;
  let forbidden=false;try{createTrainingQualityStore(db,{id:'s',role:'surveyor'},()=>true)}catch{forbidden=true}
  db.close();
  return {writes:writes.map(x=>x.status).sort(),revision:restored.revision,events:restored.events.length,isolated,reset:reset.revision,stale,inactive,forbidden};
 });
 expect(result).toEqual({writes:['fulfilled','rejected'],revision:1,events:1,isolated:null,reset:0,stale:'rejected',inactive:'rejected',forbidden:true});
});
