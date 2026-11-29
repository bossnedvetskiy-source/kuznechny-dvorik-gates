import {newTrainingRoute,restoreTrainingRoute,transitionTrainingRoute,TRAINING_ACTORS} from './v2-production-training.js';
// Training session per authenticated local owner. Never touches orders, jobs,
// stock, wages or the legacy productionJobs field.
export function createTrainingStore(db,owner,isActive){
 if(owner?.role!=='owner'||typeof owner.id!=='string'||!owner.id||typeof isActive!=='function')throw Error('Учебный цех недоступен');
 const key='kd-v2-training-production:'+owner.id;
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
     const old=req.result?restoreTrainingRoute(req.result.value):null;
     const next=operation(old);
     result=next===null?null:structuredClone(next);
     if(mode==='readwrite'&&next!==null){const write=meta.put({key,value:next});write.onsuccess=guard(()=>{})}
    });
   }catch(e){fail(e)}
  });
 }
 return {
  load:()=>run('readonly',old=>old),
  create:(scenario,now)=>run('readwrite',old=>{if(old)throw Error('Учебный маршрут уже существует');return newTrainingRoute(scenario,TRAINING_ACTORS.owner,now)}),
  transition:input=>run('readwrite',old=>{if(!old)throw Error('Сначала создайте учебный маршрут');return transitionTrainingRoute(old,input)}),
  reset:(expectedRevision,scenario,now)=>run('readwrite',old=>{if(!old||old.revision!==expectedRevision)throw Error('Маршрут изменился. Обновите данные');return newTrainingRoute(scenario,TRAINING_ACTORS.owner,now)})
 };
}
