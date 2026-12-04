import {createOrderDraft,refreshOrderDraft,orderSourceChanged,changeOrderPaymentPlan,changeOrderFulfillmentPlan,changeOrderNumber} from './v2-order-draft.js';
import {normalizeSalesDraft} from './v2-sales-draft.js';
// Isolated local DEV only. Current record and append-only revisions commit together.
const PREFIX='kd-v2-order-draft:',HISTORY='kd-v2-order-history:',LEAD='kd-v2-sales-draft:';
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9:_-]{1,160}$/.test(v);
const hkey=(id,rev)=>HISTORY+id+':'+String(rev).padStart(16,'0');
export function createLocalOrderStore(db,actor,isActive){
 if(!validId(actor?.id)||!['owner','surveyor'].includes(actor.role)||typeof isActive!=='function')throw Error('Заказы недоступны');
 const user={id:actor.id,role:actor.role};
 const check=()=>{if(!isActive())throw Error('Войдите повторно')};
 const allowed=o=>o&&validId(o.id)&&validId(o.createdBy)&&(user.role==='owner'||o.createdBy===user.id);
 function run(names,mode,work){
  return new Promise((resolve,reject)=>{
   let tx,result,problem;
   try{check();tx=db.transaction(names,mode)}catch(e){reject(e);return}
   const fail=e=>{problem=e instanceof Error?e:Error('Ошибка заказа');try{tx.abort()}catch{}};
   const request=(req,fn)=>{req.onsuccess=()=>{try{check();fn(req.result)}catch(e){fail(e)}};req.onerror=()=>{problem=req.error||Error('Ошибка локальной базы')}};
   tx.oncomplete=()=>{try{check();resolve(result)}catch(e){reject(e)}};
   tx.onabort=()=>reject(problem||tx.error||Error('Транзакция прервана'));tx.onerror=()=>{problem=problem||tx.error};
   try{work(tx,request,v=>{result=v})}catch(e){fail(e)}
  });
 }
 const range=p=>IDBKeyRange.bound(p,p+'\uffff');
 function source(tx,request,id,callback){
  request(tx.objectStore('meta').get(LEAD+id),entry=>{
   const lead=normalizeSalesDraft(entry?.value);
   if(lead.id!==id||!allowed(lead))throw Error('Заявка недоступна');
   if(!lead.surveyId)throw Error('Свяжите заявку с замером');
   request(tx.objectStore('surveys').get(lead.surveyId),survey=>{
    if(!survey||survey.id!==lead.surveyId)throw Error('Замер недоступен');
    if(!lead.clientId){callback(lead,survey);return}
    request(tx.objectStore('clients').get(lead.clientId),client=>{if(!client||client.id!==lead.clientId)throw Error('Клиент не найден');callback(lead,survey)});
   });
  });
 }
 function write(meta,request,done,next){
  // add, not put: an existing revision must never be overwritten.
  request(meta.add({key:hkey(next.id,next.revision),value:structuredClone(next)}),()=>{
   request(meta.put({key:PREFIX+next.id,value:next}),()=>done(structuredClone(next)));
  });
 }
 function list(){
  return run(['meta'],'readonly',(tx,request,done)=>request(tx.objectStore('meta').getAll(range(PREFIX)),rows=>done(rows.map(r=>r.value).filter(allowed).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)))));
 }
 function history(id){
  if(!validId(id))return Promise.reject(Error('Заказ недоступен'));
  return run(['meta'],'readonly',(tx,request,done)=>{const meta=tx.objectStore('meta');request(meta.get(PREFIX+id),entry=>{if(!allowed(entry?.value)||entry.value.id!==id)throw Error('Заказ недоступен');request(meta.getAll(range(HISTORY+id+':')),rows=>done(rows.map(r=>r.value).filter(o=>o.id===id&&allowed(o)).sort((a,b)=>a.revision-b.revision)))})});
 }
 function save({id,expectedRevision,now,operation='create',rows,plan,number,date}){
  if(!validId(id)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||!['create','refresh','payments','fulfillment','numbering'].includes(operation))return Promise.reject(Error('Проверьте заказ'));
  return run(['meta','clients','surveys'],'readwrite',(tx,request,done)=>{
   const meta=tx.objectStore('meta');
   request(meta.get(PREFIX+id),entry=>{
    const old=entry?.value;
    if(old&&(!allowed(old)||old.id!==id))throw Error('Заказ недоступен');
    if(operation==='create'){
     if(expectedRevision!==0)throw Error('Проверьте версию заказа');
     if(old){done(structuredClone(old));return}
     source(tx,request,id,(lead,survey)=>write(meta,request,done,createOrderDraft({lead,survey,actor:user,now})));return;
    }
    if(!old||old.revision!==expectedRevision)throw Error('Заказ изменился. Обновите данные');
    if(operation==='numbering'){
     if(user.role!=='owner')throw Error('Изменять номер может только собственник');
     request(meta.getAll(range(HISTORY)),history=>request(meta.getAll(range(PREFIX)),current=>{
      const next=changeOrderNumber(old,{date,number,existing:[...history,...current].map(row=>row.value),actor:user,expectedRevision,now});
      if(next.revision===old.revision){done(next);return}write(meta,request,done,next);
     }));return;
    }
    source(tx,request,id,(lead,survey)=>{
     let next;
     if(operation==='refresh')next=refreshOrderDraft(old,{lead,survey,actor:user,expectedRevision,now});
     else{
      if(orderSourceChanged(old,{lead,survey,actor:user}))throw Error('Сначала обновите комплектацию заказа');
      next=operation==='fulfillment'?changeOrderFulfillmentPlan(old,{plan,actor:user,expectedRevision,now}):changeOrderPaymentPlan(old,{rows,actor:user,expectedRevision,now});
     }
     if(next.revision===old.revision){done(next);return}
     write(meta,request,done,next);
    });
   });
  });
 }
 // A read-only local check at the time the order is opened. Recheck all
 // source-dependent changes inside save's transaction as before.
 function sourceStatus(id,expectedRevision){
  if(!validId(id)||!Number.isSafeInteger(expectedRevision)||expectedRevision<1)return Promise.reject(Error('Заказ недоступен'));
  return run(['meta','clients','surveys'],'readonly',(tx,request,done)=>{
   request(tx.objectStore('meta').get(PREFIX+id),entry=>{
    const order=entry?.value;
    if(!allowed(order)||order.id!==id)throw Error('Заказ недоступен');
    if(order.revision!==expectedRevision){done('orderChanged');return}
    source(tx,request,id,(lead,survey)=>done(orderSourceChanged(order,{lead,survey,actor:user})?'sourceChanged':'current'));
   });
  });
 }
 // The object address belongs to the source survey, not the customer master record.
 // Never present a changed address as part of the old configuration.
 function sheetProcurementContext(id,expectedRevision){
  if(user.role!=='owner'||!validId(id)||!Number.isSafeInteger(expectedRevision)||expectedRevision<1)return Promise.reject(Error('Закупки недоступны'));
  return run(['meta','clients','surveys'],'readonly',(tx,request,done)=>{
   request(tx.objectStore('meta').get(PREFIX+id),entry=>{
    const order=entry?.value;
    if(!allowed(order)||order.id!==id)throw Error('Заказ недоступен');
    const base={orderId:id,revision:order.revision,configurationRevision:order.configurationRevision,orderNumber:order.numbering?.number??null,address:null,canPurchase:false};
    if(order.revision!==expectedRevision){done({...base,sourceStatus:'orderChanged'});return}
    source(tx,request,id,(lead,survey)=>{
     if(orderSourceChanged(order,{lead,survey,actor:user})){done({...base,sourceStatus:'sourceChanged'});return}
     const address=typeof survey.address==='string'?survey.address.trim():'';
     done({...base,address:address||null,sourceStatus:'current'});
    });
   });
  });
 }
 return {list,history,save,sourceStatus,sheetProcurementContext};
}
