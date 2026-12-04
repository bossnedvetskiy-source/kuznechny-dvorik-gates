import {newTrainingRoute,restoreTrainingRoute,transitionTrainingRoute,TRAINING_ACTORS,trainingRouteAccrualSnapshots} from './v2-production-training.js';
import {newTrainingSettlement,mergeTrainingAccruals,trainingSettlementStorageKey,trainingPersonalSettlement,trainingPersonalPayrollMonth,newTrainingPayrollClosures,newTrainingPayrollPlans,composeTrainingPayrollAccount,trainingAdvanceCreditStorageKey,trainingPersonalAccountSettlement,trainingPersonalAccountMonth} from './v2-finance-training.js';
// Training session per authenticated local owner. Never touches orders, jobs,
// real stock, real wages or the legacy productionJobs field. Accepted, classified snapshots are archived in the isolated training settlement.
export function createTrainingStore(db,owner,isActive){
 if(owner?.role!=='owner'||typeof owner.id!=='string'||!owner.id||typeof isActive!=='function')throw Error('Учебный цех недоступен');
 const key='kd-v2-training-production:'+owner.id;
 const check=()=>{if(!isActive())throw Error('Войдите повторно')};
 function run(mode,operation,archive=false,persistRoute=true){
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
     const saved=req.result?.value;
     if(saved&&typeof saved.instanceId!=='string')throw Error('Учебный маршрут повреждён');
     const old=saved?{...restoreTrainingRoute(saved),instanceId:saved.instanceId}:null;
     const next=operation(old);
     result=next===null?null:structuredClone(next);
     if(mode==='readwrite'&&next!==null){
      const writeRoute=()=>{if(!persistRoute)return;const write=meta.put({key,value:next});write.onsuccess=guard(()=>{})};
      const snapshots=archive?trainingRouteAccrualSnapshots(old&&old.instanceId!==next.instanceId?old:next):[];
      if(!snapshots.length){writeRoute();return}
      const ledgerKey=trainingSettlementStorageKey(owner.id),get=meta.get(ledgerKey);
      get.onsuccess=guard(()=>{
       const ledger=get.result?.value??newTrainingSettlement();
       const merged=mergeTrainingAccruals(ledger,snapshots,owner);
       if(merged.revision!==ledger.revision){const put=meta.put({key:ledgerKey,value:merged});put.onsuccess=guard(()=>{})}
       writeRoute();
      });
     }
    });
   }catch(e){fail(e)}
  });
 }
 // Only the authenticated local owner may preview a synthetic worker.
 function readPersonal(project){
  return new Promise((resolve,reject)=>{
   let tx,result,problem;
   try{check();tx=db.transaction(['meta'],'readonly')}catch(e){reject(e);return}
   tx.oncomplete=()=>{try{check();resolve(structuredClone(result))}catch(e){reject(e)}};
   tx.onabort=()=>reject(problem||tx.error||Error('Чтение начислений прервано'));
   tx.onerror=()=>{problem=problem||tx.error};
   try{
    const meta=tx.objectStore('meta'),req=meta.get(trainingSettlementStorageKey(owner.id)),close=meta.get('kd-v2-training-payroll-closures:'+owner.id),plan=meta.get('kd-v2-training-payroll-plans:'+owner.id),credit=meta.get(trainingAdvanceCreditStorageKey(owner.id));let count=4;
    const finish=()=>{try{check();if(--count)return;result=project(composeTrainingPayrollAccount({settlement:req.result?.value,closures:close.result?.value,credits:credit.result?.value},owner),plan.result?.value??newTrainingPayrollPlans())}catch(e){problem=e;try{tx.abort()}catch{}}};
    req.onsuccess=finish;close.onsuccess=finish;plan.onsuccess=finish;credit.onsuccess=finish;
   }catch(e){problem=e;try{tx.abort()}catch{reject(e)}}
  });
 }
 // Recover only accepted events still present in the current local route. A
 // previously discarded route cannot be reconstructed. Merge is idempotent.
 const reconcile=()=>run('readwrite',old=>old,true,false);
 return {
  loadPersonalSettlement:trainingActor=>reconcile().then(()=>readPersonal(raw=>trainingPersonalAccountSettlement(raw,owner,trainingActor))),
  loadPersonalPayrollMonth:(trainingActor,month,asOf)=>reconcile().then(()=>readPersonal((raw,plans)=>trainingPersonalAccountMonth(raw,plans,owner,trainingActor,month,asOf))),
  load:reconcile,
  create:(scenario,now)=>run('readwrite',old=>{if(old)throw Error('Учебный маршрут уже существует');return {...newTrainingRoute(scenario,TRAINING_ACTORS.owner,now),instanceId:crypto.randomUUID()}}),
  transition:input=>run('readwrite',old=>{if(!old||old.instanceId!==input.instanceId)throw Error('Маршрут изменился. Обновите данные');return {...transitionTrainingRoute(old,input),instanceId:old.instanceId}},true),
  reset:(instanceId,expectedRevision,scenario,now)=>run('readwrite',old=>{if(!old||old.instanceId!==instanceId||old.revision!==expectedRevision)throw Error('Маршрут изменился. Обновите данные');return {...newTrainingRoute(scenario,TRAINING_ACTORS.owner,now),instanceId:crypto.randomUUID()}},true)
 };
}
