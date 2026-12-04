import {buildOwnerAgenda} from './v2-owner-agenda.js';
import {draftFulfillmentQueue,orderIdentityLabels} from './v2-order-draft.js';
import {blockedOrderQueue} from './v2-production-training.js';
import {draftFinanceQueue,draftFinanceOverview} from './v2-finance-training.js';
import {financeBusinessDate} from './v2-business-date.js';
// One readonly snapshot from existing local records; no separate task database for derived tasks.
export function createOwnerAgendaReader(db,actor,isActive){
 if(actor?.role!=='owner'||typeof actor.id!=='string'||!actor.id||typeof isActive!=='function')throw Error('Раздел недоступен');
 const user={id:actor.id,role:actor.role};
 const range=p=>IDBKeyRange.bound(p,p+'\uffff');
 return async function read(asOf){
  if(!isActive())throw Error('Войдите повторно');
  const today=financeBusinessDate(asOf);
  const raw=await new Promise((resolve,reject)=>{
   try{
    const tx=db.transaction(['meta'],'readonly'),meta=tx.objectStore('meta'),leads=meta.getAll(range('kd-v2-sales-draft:')),orders=meta.getAll(range('kd-v2-order-draft:'));
    tx.oncomplete=()=>isActive()?resolve({leads:leads.result.map(x=>x.value),orders:orders.result.map(x=>x.value)}):reject(Error('Войдите повторно'));
    tx.onabort=()=>reject(tx.error||Error('Снимок недоступен'));tx.onerror=()=>reject(tx.error||Error('Снимок недоступен'));
   }catch(e){reject(e)}
  });
  if(!isActive())throw Error('Войдите повторно');
  const attempt=fn=>{try{return fn()}catch{return null}};
  const orders=attempt(()=>{
   const seen=new Set();
   for(const o of raw.orders){
    if(typeof o?.id!=='string'||seen.has(o.id)||o.version!==1||o.contractStatus!=='draft'||o.productionStatus!=='blocked'||o.canIssueContract!==false||o.canReleaseProduction!==false||!Number.isSafeInteger(o.configurationRevision)||o.configurationRevision<1)throw Error('Некорректный черновик');
    seen.add(o.id);
   }return raw.orders;
  });
  const finance=orders===null?null:attempt(()=>draftFinanceQueue(orders,user,today));
  const agenda=buildOwnerAgenda({actor:user,asOf,leads:raw.leads,fulfillment:orders===null?null:attempt(()=>draftFulfillmentQueue(orders,user)),production:orders===null?null:attempt(()=>blockedOrderQueue(orders,user)),finance});
  return {...agenda,financeOverview:attempt(()=>draftFinanceOverview(finance,user,today)),orderIdentities:Object.fromEntries(orderIdentityLabels(orders))};
 };
}
