import {financeBusinessDate} from './v2-business-date.js';
import {trainingOrderEconomics} from './v2-economics.js';
import {trainingSheetLifecycle} from './v2-stock-training.js';
import {restoreTrainingRoute} from './v2-production-training.js';
import {createTrainingStore} from './v2-production-store.js';
import {newTrainingFinance,restoreTrainingFinance,changeTrainingFinance,newTrainingSettlement,restoreTrainingSettlement,postTrainingSettlementPayment,trainingSettlementStorageKey,newTrainingPayrollPlans,restoreTrainingPayrollPlans,changeTrainingPayrollPlan,trainingPayrollCalendar,newTrainingPayrollClosures,restoreTrainingPayrollClosures,closeTrainingPayrollMonth,postTrainingMonthlyPayment,composeTrainingPayrollAccount,changeTrainingPayrollAccount,trainingPayrollAccountMonth,trainingAdvanceCreditStorageKey,trainingPayrollAccountCalendar} from './v2-finance-training.js';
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
 // Read a consistent snapshot of existing owner-scoped training sources.
 // Only explicit saves write the link, manual inputs and confirmed snapshot.
 function economics(input=null){
  return new Promise((resolve,reject)=>{
   let tx,result,problem;
   try{check();tx=db.transaction(['meta'],input?'readwrite':'readonly')}catch(e){reject(e);return}
   const fail=e=>{problem=e;try{tx.abort()}catch{}};
   const guard=fn=>()=>{try{check();fn()}catch(e){fail(e)}};
   tx.oncomplete=()=>{try{check();resolve(structuredClone(result))}catch(e){reject(e)}};
   tx.onabort=()=>reject(problem||tx.error||Error('Чтение экономики прервано'));
   tx.onerror=()=>{problem=problem||tx.error};
   try{
    const meta=tx.objectStore('meta'),linkKey='kd-v2-training-economics:'+actor.id;
    const keys=['kd-v2-training-sheet-lifecycle:'+actor.id,'kd-v2-training-production:'+actor.id,trainingSettlementStorageKey(actor.id),linkKey];
    const records=[];let waiting=keys.length;
    const finish=()=>{
     const [sheets,route,rawSettlement,old]=records;
     const ledger=restoreTrainingSettlement(rawSettlement??newTrainingSettlement(),actor);
     const row=sheets?trainingSheetLifecycle(sheets,actor).rows.find(x=>x.id==='training-profile'):null;
     if(route)restoreTrainingRoute(route);
     const sourceReady=Boolean(row&&typeof sheets.instanceId==='string'&&sheets.instanceId&&['filledContractor','filledSheathingService'].includes(route?.scenario)&&typeof route.instanceId==='string'&&route.instanceId);
     const versions={sheetInstanceId:sheets?.instanceId??null,sheetRevision:sheets?.revision??null,routeInstanceId:route?.instanceId??null,routeRevision:route?.revision??null,settlementRevision:ledger.revision,linkRevision:old?.revision??0};
     const linked=Boolean(old&&sourceReady&&old.link.sheetInstanceId===sheets.instanceId&&old.link.routeInstanceId===route.instanceId&&old.link.configurationRevision===row.configurationRevision);
     const planned=route?.scenario==='filledSheathingService'
       ?{revenue:5600000,costs:{materials:1860000,wages:88800,installation:88800,processing:54300,overhead:100000,delivery:0,other:0},sourceRevision:'training-plan-v2'}
       :{revenue:5600000,costs:{materials:1860000,wages:166500,installation:88800,processing:0,overhead:100000,delivery:0,other:0},sourceRevision:'training-plan'};
     const allowed=['revenue','otherMaterials','processing','overhead','delivery','other'];
     const initial=Object.fromEntries(allowed.map(k=>[k,null]));
     // A relink replaces only the active synthetic reconciliation, not an order,
     // purchase, payroll entry or consumption movement. Old facts stay read-only.
     const source=sourceReady?{orderNumber:row.orderNumber,address:row.address,sheetInstanceId:sheets.instanceId,routeInstanceId:route.instanceId,configurationRevision:row.configurationRevision,spec:{...row.spec},batchIds:row.batches.map(b=>b.id),sheetStatus:row.status}:null;
     const canRelink=Boolean(old&&!linked&&sourceReady&&row.reviewedRevision===row.configurationRevision);
     const sheetProgress=sourceReady?{
      received:row.received,required:row.spec.quantity,
      reviewed:row.reviewedRevision===row.configurationRevision
     }:null;
     let record=old??null;
     if(input){
      if(!input.expected||Object.keys(versions).some(k=>input.expected[k]!==versions[k]))throw Error('Источники изменились. Обновите данные');
      if(input.action==='relink'){
       if(!canRelink||input.confirmRelink!==true||Object.keys(input).some(k=>!['action','expected','confirmRelink'].includes(k)))throw Error('Сначала подтвердите сверенную новую связь');
       const {history:previousHistory=[],...previous}=old;
       const link={trainingOnly:true,orderId:'training-economics-order',sheetLineId:'training-profile',sheetInstanceId:sheets.instanceId,routeInstanceId:route.instanceId,configurationRevision:row.configurationRevision};
       record={version:1,revision:versions.linkRevision+1,link,actualInputs:{...initial},sheetUse:null,source,history:[...previousHistory,previous]};
      }else{
      if(input.action!==undefined||!sourceReady||old&&!linked)throw Error('Связь источников недоступна или устарела');
      if(!input.actualInputs||Object.keys(input.actualInputs).length!==allowed.length||Object.keys(input.actualInputs).some(k=>!allowed.includes(k))||Object.values(input.actualInputs).some(v=>v!==null&&(!Number.isSafeInteger(v)||v<0))||typeof input.confirmUse!=='boolean')throw Error('Проверьте суммы учебного заказа');
      const link=old?.link??{trainingOnly:true,orderId:'training-economics-order',sheetLineId:'training-profile',sheetInstanceId:sheets.instanceId,routeInstanceId:route.instanceId,configurationRevision:row.configurationRevision};
      const use=input.confirmUse?{trainingOnly:true,configurationRevision:row.configurationRevision,batchIds:row.batches.map(b=>b.id),usedQuantity:row.spec.quantity}:null;
      record={version:1,revision:versions.linkRevision+1,link,actualInputs:{...input.actualInputs},sheetUse:use,source,history:old?.history??[]};
      }
     }
     const active=Boolean(record&&(input||linked));
     const projection=active?trainingOrderEconomics({link:record.link,sheets,route,settlement:ledger,sheetUse:record.sheetUse,planned,actualInputs:record.actualInputs},actor):null;
     if(input){
      // Capture the validated projection in the same transaction as the inputs.
      // A replacement link starts without a confirmed monetary snapshot.
      if(input.action!=='relink'){
       const {planned,actual,knownSheetPurchaseKop,usedSheetCostKop,knownWagesKop,knownInstallationKop,knownProcessingKop}=projection;
       record.snapshot={version:1,savedAt:new Date().toISOString(),versions:{...versions,linkRevision:record.revision},
        planned,actual,knownSheetPurchaseKop,usedSheetCostKop,knownWagesKop,knownInstallationKop,knownProcessingKop};
      }
      const put=meta.put({key:linkKey,value:record});put.onsuccess=guard(()=>{});
      versions.linkRevision=record.revision;
     }
     const {history=[],...previous}=record??{};
     result={trainingOnly:true,status:active?'linked':record?'stale':sourceReady?'unlinked':'missingSources',versions,planned,actualInputs:record?.actualInputs??initial,confirmedUse:Boolean(record?.sheetUse),canConfirmUse:sourceReady&&row.status==='received',sheetProgress,sheetPurchaseKop:sourceReady?row.knownActualKop:null,projection,source,canRelink:!input&&canRelink,previousLink:record&&!active?previous:null,history};
    };
    keys.forEach((key,i)=>{const req=meta.get(key);req.onsuccess=guard(()=>{records[i]=req.result?.value??null;if(!--waiting)finish()})});
   }catch(e){fail(e)}
  });
 }


 // Use the existing archive keys, not a second persisted payroll account.
 // Until every reader exposes advance credits, the credit operation is preview-only.
 function payrollAccountRead(month,asOf,preview=null){
  return new Promise((resolve,reject)=>{
   let tx,result,problem;
   try{check();tx=db.transaction(['meta'],'readonly')}catch(e){reject(e);return}
   const fail=e=>{problem=e;try{tx.abort()}catch{}};
   tx.oncomplete=()=>{try{check();resolve(structuredClone(result))}catch(e){reject(e)}};
   tx.onabort=()=>reject(problem||tx.error||Error('Чтение счёта прервано'));
   tx.onerror=()=>{problem=problem||tx.error};
   try{
    const meta=tx.objectStore('meta'),a=meta.get(trainingSettlementStorageKey(actor.id)),b=meta.get('kd-v2-training-payroll-closures:'+actor.id),c=meta.get(trainingAdvanceCreditStorageKey(actor.id));let waiting=3;
    const finish=()=>{try{
     check();if(--waiting)return;
     let account=composeTrainingPayrollAccount({settlement:a.result?.value,closures:b.result?.value,credits:c.result?.value},actor);
     if(preview){
      if(preview.event?.month!==month||financeBusinessDate(preview.event?.paidAt)!==asOf)throw Error('Проверьте дату аванса');
      account=changeTrainingPayrollAccount(account,{expectedRevision:preview.expectedRevision,action:'advanceCredit',event:preview.event},actor);
     }
     result=month===null?account:{...trainingPayrollAccountMonth(account,actor,month,asOf),previewOnly:Boolean(preview)};
    }catch(e){fail(e)}};
    a.onsuccess=finish;b.onsuccess=finish;c.onsuccess=finish;
   }catch(e){fail(e)}
  });
 }
 // Existing operation-payment entry point also checks the common account.
 function payOperation(input){
  return new Promise((resolve,reject)=>{
   let tx,result,problem;
   try{check();tx=db.transaction(['meta'],'readwrite')}catch(e){reject(e);return}
   const fail=e=>{problem=e;try{tx.abort()}catch{}};
   tx.oncomplete=()=>{try{check();resolve(structuredClone(result))}catch(e){reject(e)}};
   tx.onabort=()=>reject(problem||tx.error||Error('Выплата прервана'));
   tx.onerror=()=>{problem=problem||tx.error};
   try{
    const meta=tx.objectStore('meta'),key=trainingSettlementStorageKey(actor.id),a=meta.get(key),b=meta.get('kd-v2-training-payroll-closures:'+actor.id),c=meta.get(trainingAdvanceCreditStorageKey(actor.id));let waiting=3;
    const finish=()=>{try{
     check();if(--waiting)return;
     const account=composeTrainingPayrollAccount({settlement:a.result?.value,closures:b.result?.value,credits:c.result?.value},actor);
     if(input.expectedRevision!==account.settlement.revision)throw Error('Учебный реестр изменился. Обновите данные');
     if((account.credits.revision||input.expectedAccountRevision!==undefined)&&input.expectedAccountRevision!==account.revision)throw Error('Счёт изменился. Обновите данные');
     result=changeTrainingPayrollAccount(account,{expectedRevision:account.revision,action:'operationPayment',event:input.payment},actor).settlement;
     const put=meta.put({key,value:result});put.onsuccess=()=>{try{check()}catch(e){fail(e)}};
    }catch(e){fail(e)}};
    a.onsuccess=finish;b.onsuccess=finish;c.onsuccess=finish;
   }catch(e){fail(e)}
  });
 }

 // Plans and wage archive read consistently. Editing a target never posts a payment.
 function payroll(month,asOf,input=null){
  return new Promise((resolve,reject)=>{
   let tx,result,problem;
   try{check();tx=db.transaction(['meta'],input?'readwrite':'readonly')}catch(e){reject(e);return}
   const fail=e=>{problem=e;try{tx.abort()}catch{}};
   const guard=fn=>()=>{try{check();fn()}catch(e){fail(e)}};
   tx.oncomplete=()=>{try{check();resolve(structuredClone(result))}catch(e){reject(e)}};
   tx.onabort=()=>reject(problem||tx.error||Error('Чтение календаря прервано'));
   tx.onerror=()=>{problem=problem||tx.error};
   try{
    const meta=tx.objectStore('meta'),planKey='kd-v2-training-payroll-plans:'+actor.id;
    const closeKey='kd-v2-training-payroll-closures:'+actor.id;
    const a=meta.get(planKey),b=meta.get(trainingSettlementStorageKey(actor.id)),c=meta.get(closeKey),d=meta.get(trainingAdvanceCreditStorageKey(actor.id));let count=4;
    const finish=()=>{
     if(--count)return;
     let plans=restoreTrainingPayrollPlans(a.result?.value??newTrainingPayrollPlans(),actor);
     let settlement=restoreTrainingSettlement(b.result?.value??newTrainingSettlement(),actor);
     let closures=restoreTrainingPayrollClosures(c.result?.value??newTrainingPayrollClosures(),actor);
     let account=composeTrainingPayrollAccount({settlement,closures,credits:d.result?.value},actor);
     if(input&&(account.credits.revision||input.expectedAccountRevision!==undefined)&&input.expectedAccountRevision!==account.revision)throw Error('Счёт изменился. Обновите данные');
     if(input?.advanceCredit){
      const e=input.event;
      if(e?.month!==month||financeBusinessDate(e?.paidAt)!==asOf||month!==asOf.slice(0,7)||input.expectedPlanRevision!==plans.revision||input.expectedAccountRevision!==account.revision)throw Error('Данные изменились. Обновите календарь');
      account=changeTrainingPayrollAccount(account,{expectedRevision:account.revision,action:'advanceCredit',event:e},actor);
     }else if(input?.monthlyPayment){
      const e=input.event,[y,m]=month.split('-').map(Number),previous=m===1?String(y-1)+'-12':String(y)+'-'+String(m-1).padStart(2,'0');
      if(!e||e.month!==(e.kind==='final'?previous:month)||financeBusinessDate(e.paidAt)!==asOf||input.expectedPlanRevision!==plans.revision)throw Error('Данные изменились. Обновите календарь');
      if(input.expectedRevision!==settlement.revision||input.expectedClosureRevision!==closures.revision)throw Error('Данные изменились. Обновите календарь');
      settlement=changeTrainingPayrollAccount(account,{expectedRevision:account.revision,action:'monthlyPayment',event:e},actor).settlement;
     }else if(input?.close){
      const target=input.event?.month,[y,m]=month.split('-').map(Number),previous=m===1?String(y-1)+'-12':String(y)+'-'+String(m-1).padStart(2,'0');
      if(target!==previous||financeBusinessDate(input.event?.at)!==asOf||input.expectedPlanRevision!==plans.revision)throw Error('Данные изменились. Обновите календарь');
      if(input.expectedRevision!==closures.revision||input.expectedSettlementRevision!==settlement.revision)throw Error('Данные изменились. Обновите календарь');
      closures=changeTrainingPayrollAccount(account,{expectedRevision:account.revision,action:'close',event:input.event},actor).closures;
     }else if(input){
      if(input.expectedSettlementRevision!==settlement.revision||input.event?.month!==month||financeBusinessDate(input.event?.at)!==asOf)throw Error('Данные изменились. Обновите календарь');
      plans=changeTrainingPayrollPlan(plans,input,actor);
     }
     result=trainingPayrollAccountCalendar(composeTrainingPayrollAccount({settlement,closures,credits:account.credits},actor),plans,actor,month,asOf);
     if(input){const req=meta.put(input.advanceCredit?{key:trainingAdvanceCreditStorageKey(actor.id),value:account.credits}:input.monthlyPayment?{key:trainingSettlementStorageKey(actor.id),value:settlement}:input.close?{key:closeKey,value:closures}:{key:planKey,value:plans});req.onsuccess=guard(()=>{})}
    };
    a.onsuccess=guard(finish);b.onsuccess=guard(finish);c.onsuccess=guard(finish);d.onsuccess=guard(finish);
   }catch(e){fail(e)}
  });
 }
 // Reconcile recoverable accepted events before displaying a financial view.
 const withReconciledRoute=async fn=>{await createTrainingStore(db,actor,isActive).load();return fn()};
 return {
  loadPayrollCalendar:(month,asOf)=>withReconciledRoute(()=>payroll(month,asOf)),
  savePayrollAdvance:(month,asOf,input)=>payroll(month,asOf,input),
  recordPayrollCredit:(month,asOf,input)=>payroll(month,asOf,{...input,advanceCredit:true}),
  closePayrollMonth:(month,asOf,input)=>payroll(month,asOf,{...input,close:true}),
  payPayrollMonth:(month,asOf,input)=>payroll(month,asOf,{...input,monthlyPayment:true}),
  loadEconomics:()=>economics(),
  saveEconomics:input=>economics(input),
  loadSettlement:()=>withReconciledRoute(()=>run('readonly',old=>old,true)),
  paySettlement:payOperation,
  loadPayrollAccount:(month,asOf)=>withReconciledRoute(()=>payrollAccountRead(month,asOf)),
  loadSettlementAccount:()=>withReconciledRoute(()=>payrollAccountRead(null,null)),
  loadPeriodSources:()=>withReconciledRoute(()=>new Promise((resolve,reject)=>{
   let tx,result,problem;
   try{check();tx=db.transaction(['meta'],'readonly')}catch(e){reject(e);return}
   const fail=e=>{problem=e;try{tx.abort()}catch{}};
   tx.oncomplete=()=>{try{check();resolve(structuredClone(result))}catch(e){reject(e)}};
   tx.onabort=()=>reject(problem||tx.error||Error('Чтение финансовых источников прервано'));
   tx.onerror=()=>{problem=problem||tx.error};
   try{
    const meta=tx.objectStore('meta'),keys=[key,trainingSettlementStorageKey(actor.id),'kd-v2-training-payroll-closures:'+actor.id,trainingAdvanceCreditStorageKey(actor.id),'kd-v2-training-sheet-lifecycle:'+actor.id],records=[];let waiting=keys.length;
    keys.forEach((k,i)=>{const req=meta.get(k);req.onsuccess=()=>{try{
     check();records[i]=req.result?.value??null;if(--waiting)return;
     const [journal,settlement,closures,credits,sheets]=records,account=composeTrainingPayrollAccount({settlement,closures,credits},actor);
     const sheetRows=sheets?trainingSheetLifecycle(sheets,actor).rows:null;
     let undatedSheetCosts=null;
     if(sheetRows){
      let knownKop=0,unknownBatches=0,batches=0;
      for(const row of sheetRows){knownKop+=row.knownActualKop;unknownBatches+=row.unknownActualBatches;batches+=row.batches.length}
      if(!Number.isSafeInteger(knownKop))throw Error('Сумма вне диапазона');
      undatedSheetCosts={knownKop:batches>unknownBatches?knownKop:null,unknownBatches,batches};
     }
     result={journal:journal?restoreTrainingFinance(journal):null,account,undatedSheetCosts};
    }catch(e){fail(e)}}});
   }catch(e){fail(e)}
  })),
  previewPayrollCredit:(month,asOf,input)=>payrollAccountRead(month,asOf,input),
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
