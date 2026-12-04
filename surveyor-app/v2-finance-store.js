import {newTrainingFinance,restoreTrainingFinance,changeTrainingFinance,newTrainingSettlement,restoreTrainingSettlement,postTrainingSettlementPayment,trainingSettlementStorageKey} from './v2-finance-training.js';
// Only isolated DEV owner sessions. No actual money, bank, order or accounting writes.
export function createTrainingFinanceStore(db,actor,isActive){
 if(actor?.role!=='owner'||typeof actor.id!=='string'||!actor.id||typeof isActive!=='function')throw Error('Учебный финансовый журнал недоступен');
 const key='kd-v2-training-finance:'+actor.id;
 const check=()=>{if(!isActive())throw Error('Войдите повторно')};
 function run(mode,operation,settlement=false){
  return new Promise((resolve,reject)=>{
   let tx,result,error;
   try{check();tx=db.transaction(['meta'],mode)}catch(e){reject(e);return}
   const fail=e=>{error=e;try{tx.abort()}catch{}};
   const guard=fn=>()=>{try{check();fn()}catch(e){fail(e)}};
   tx.oncomplete=()=>{try{check();resolve(result)}catch(e){reject(e)}};
   tx.onabort=()=>reject(error||tx.error||Error('Транзакция прервана'));
   tx.onerror=()=>{error=error||tx.error};
   try{
    const meta=tx.objectStore('meta'),req=meta.get(settlement?trainingSettlementStorageKey(actor.id):key);
    req.onsuccess=guard(()=>{
     const saved=req.result?.value;
     if(!settlement&&saved&&typeof saved.instanceId!=='string')throw Error('Учебный финансовый журнал повреждён');
     const old=settlement?(saved?restoreTrainingSettlement(saved,actor):newTrainingSettlement()):saved?{...restoreTrainingFinance(saved),instanceId:saved.instanceId}:null;
     const next=operation(old);
     result=next===null?null:structuredClone(next);
     if(mode==='readwrite'&&next!==null){const put=meta.put({key:settlement?trainingSettlementStorageKey(actor.id):key,value:next});put.onsuccess=guard(()=>{})}
    });
   }catch(e){fail(e)}
  });
 }
 return {
  loadSettlement:()=>run('readonly',old=>old,true),
  paySettlement:input=>run('readwrite',old=>postTrainingSettlementPayment(old,input,actor),true),
  load:()=>run('readonly',old=>old),
  create:now=>run('readwrite',old=>{if(old)throw Error('Учебный финансовый журнал уже существует');return {...newTrainingFinance(now),instanceId:crypto.randomUUID()}}),
  post:input=>run('readwrite',old=>{
   if(!old||old.instanceId!==input.instanceId)throw Error('Учебный финансовый журнал изменился. Обновите данные');
   return {...changeTrainingFinance(old,input),instanceId:old.instanceId};
  }),
  reset:(instanceId,expectedRevision,now)=>run('readwrite',old=>{
   if(!old||old.instanceId!==instanceId||old.revision!==expectedRevision)throw Error('Учебный финансовый журнал изменился. Обновите данные');
   return {...newTrainingFinance(now),instanceId:crypto.randomUUID()};
  })
 };
}
