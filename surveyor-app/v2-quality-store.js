import {newTrainingQuality,restoreTrainingQuality,changeTrainingQuality} from './v2-quality-training.js';
// Separate per-owner training ledger, not a real warranty or customer database.
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9:_-]{1,100}$/.test(v);
export function createTrainingQualityStore(db,actor,isActive){
 if(actor?.role!=='owner'||!validId(actor.id)||typeof isActive!=='function')throw Error('Учебный журнал недоступен');
 const user={id:actor.id,role:actor.role},key='kd-v2-training-quality:'+user.id;
 const check=()=>{if(!isActive())throw Error('Войдите повторно')};
 function run(mode,operation){
  return new Promise((resolve,reject)=>{
   let tx,result,error;
   try{check();tx=db.transaction(['meta'],mode)}catch(e){reject(e);return}
   const fail=e=>{error=e;try{tx.abort()}catch{}};
   const guard=fn=>()=>{try{check();fn()}catch(e){fail(e)}};
   tx.oncomplete=()=>{try{check();resolve(result)}catch(e){reject(e)}};
   tx.onabort=()=>reject(error||tx.error||Error('Транзакция прервана'));
   tx.onerror=()=>{error=error||tx.error};
   try{
    const meta=tx.objectStore('meta'),req=meta.get(key);
    req.onsuccess=guard(()=>{
     const saved=req.result;
     if(saved&&(!saved.value||!validId(saved.value.instanceId)))throw Error('Учебный журнал повреждён');
     const old=saved?{...restoreTrainingQuality(saved.value,user),instanceId:saved.value.instanceId}:null;
     const next=operation(old);
     result=next===null?null:structuredClone(next);
     if(mode==='readwrite'&&next!==null){const put=meta.put({key,value:next});put.onsuccess=guard(()=>{})}
    });
   }catch(e){fail(e)}
  });
 }
 return {
  load:()=>run('readonly',old=>old),
  create:now=>run('readwrite',old=>{if(old)throw Error('Учебный журнал уже существует');return {...newTrainingQuality(now),instanceId:crypto.randomUUID()}}),
  post:input=>run('readwrite',old=>{
   if(!old||old.instanceId!==input?.instanceId)throw Error('Учебный журнал изменился. Обновите данные');
   return {...changeTrainingQuality(old,{actor:user,expectedRevision:input.expectedRevision,event:input.event}),instanceId:old.instanceId};
  }),
  reset:(instanceId,expectedRevision,now)=>run('readwrite',old=>{
   if(!old||old.instanceId!==instanceId||old.revision!==expectedRevision)throw Error('Учебный журнал изменился. Обновите данные');
   return {...newTrainingQuality(now),instanceId:crypto.randomUUID()};
  })
 };
}
