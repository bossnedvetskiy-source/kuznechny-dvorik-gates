import {newTrainingStock,restoreTrainingStock,changeTrainingStock,validateTrainingMaterialInputs,appendTrainingMaterialInput,trainingSheetLifecycle,appendTrainingSheetLifecycle} from './v2-stock-training.js';
// Only isolated DEV owner sessions. No real stock, purchase or production writes.
export function createTrainingStockStore(db,actor,isActive){
 if(actor?.role!=='owner'||typeof actor.id!=='string'||!actor.id||typeof isActive!=='function')throw Error('Учебный склад недоступен');
 const key='kd-v2-training-stock:'+actor.id;
 const check=()=>{if(!isActive())throw Error('Войдите повторно')};
 function run(mode,operation,storageKey=key,restore=restoreTrainingStock){
  return new Promise((resolve,reject)=>{
   let tx,result,error;
   try{check();tx=db.transaction(['meta'],mode)}catch(e){reject(e);return}
   const fail=e=>{error=e;try{tx.abort()}catch{}};
   const guard=fn=>()=>{try{check();fn()}catch(e){fail(e)}};
   tx.oncomplete=()=>{try{check();resolve(result)}catch(e){reject(e)}};
   tx.onabort=()=>reject(error||tx.error||Error('Транзакция прервана'));
   tx.onerror=()=>{error=error||tx.error};
   try{
    const meta=tx.objectStore('meta'),req=meta.get(storageKey);
    req.onsuccess=guard(()=>{
     const saved=req.result?.value;
     if(saved&&typeof saved.instanceId!=='string')throw Error('Учебный склад повреждён');
     const old=saved?{...restore(saved,actor),instanceId:saved.instanceId}:null;
     const next=operation(old);
     result=next===null?null:structuredClone(next);
     if(mode==='readwrite'&&next!==null){const put=meta.put({key:storageKey,value:next});put.onsuccess=guard(()=>{})}
    });
   }catch(e){fail(e)}
  });
 }
 const simpleKey='kd-v2-training-material-inputs:'+actor.id;
 const empty=()=>({version:1,kind:'trainingMaterialsInputs',canAffectRealStock:false,revision:0,events:[],instanceId:crypto.randomUUID()});
 const simpleRun=(mode,fn)=>run(mode,fn,simpleKey,validateTrainingMaterialInputs);
 const sheetKey='kd-v2-training-sheet-lifecycle:'+actor.id;
 const sheetRun=(mode,fn)=>run(mode,fn,sheetKey,trainingSheetLifecycle);
 const sheetEmpty=()=>trainingSheetLifecycle({version:1,kind:'trainingSheetLifecycle',trainingOnly:true,canPurchase:false,revision:0,events:[]},actor);
 return {
  loadSheetTraining:()=>sheetRun('readonly',old=>old||{...sheetEmpty(),instanceId:null}),
  saveSheetTraining:input=>sheetRun('readwrite',old=>{
   if(old?old.instanceId!==input.instanceId:input.instanceId!==null)throw Error('Учебные закупки изменились. Обновите данные');
   const current=old||{...sheetEmpty(),instanceId:crypto.randomUUID()};
   return {...appendTrainingSheetLifecycle(current,input,actor),instanceId:current.instanceId};
  }),
  loadInputs:()=>simpleRun('readonly',old=>old),
  saveInput:input=>simpleRun('readwrite',old=>{
   if(old?old.instanceId!==input.instanceId:input.instanceId!==null)throw Error('Материалы изменились. Обновите данные');
   const current=old||empty();
   return {...appendTrainingMaterialInput(current,input,actor),instanceId:current.instanceId};
  }),
  load:()=>run('readonly',old=>old),
  create:now=>run('readwrite',old=>{if(old)throw Error('Учебный склад уже существует');return {...newTrainingStock(now),instanceId:crypto.randomUUID()}}),
  move:input=>run('readwrite',old=>{
   if(!old||old.instanceId!==input.instanceId)throw Error('Учебный склад изменился. Обновите данные');
   return {...changeTrainingStock(old,input),instanceId:old.instanceId};
  }),
  reset:(instanceId,expectedRevision,now)=>run('readwrite',old=>{
   if(!old||old.instanceId!==instanceId||old.revision!==expectedRevision)throw Error('Учебный склад изменился. Обновите данные');
   return {...newTrainingStock(now),instanceId:crypto.randomUUID()};
  })
 };
}
