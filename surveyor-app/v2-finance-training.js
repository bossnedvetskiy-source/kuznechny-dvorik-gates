import {normalizePaymentPlan} from './v2-order-draft.js';
// Draft orders have no approved receivables, cash events or recognized revenue.
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9:_-]{1,160}$/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const amount=v=>Number.isSafeInteger(v)&&v>0;
import {financeBusinessDate,payrollScheduleDates,installationWeek} from './v2-business-date.js';
export {financeBusinessDate} from './v2-business-date.js';
const sum=(a,b)=>{const n=a+b;if(!Number.isSafeInteger(n))throw Error('Сумма вне допустимого диапазона');return n};
export function draftFinanceQueue(orders,actor,today){
 if(actor?.role!=='owner'||!id(actor.id)||!Array.isArray(orders))return [];
 if(!date(today))throw Error('Проверьте дату');
 const seen=new Set();
 return orders.map(o=>{
  if(!id(o?.id)||seen.has(o.id)||!Number.isSafeInteger(o.configurationRevision)||o.configurationRevision<1)throw Error('Проверьте версии заказов');
  seen.add(o.id);
  let plan=null,error=null;
  try{plan=normalizePaymentPlan(o.finance?.plannedPayments)}catch(e){error=e.message}
  return {orderId:o.id,configurationRevision:o.configurationRevision,status:'draft',plannedPayments:(plan?.payments||[]).map(p=>({...p,scheduleState:p.dueDate===null?'unscheduled':p.dueDate<today?'pastPlanDate':p.dueDate===today?'today':'planned'})),knownPlanSubtotalKop:plan?.knownSubtotalKop??null,approvedTotalKop:null,actualPaidKop:null,debtKop:null,overdueKop:null,profitKop:null,canPostPayment:false,canConfirmHandover:false,error};
 });
}
// One fixed synthetic invoice. No route from a real order to this ledger.
const TOTAL=10000000;
const INSTALLMENTS=Object.freeze([Object.freeze({id:'advance',label:'Учебный аванс',amountKop:5000000,dueDate:'2026-12-01'}),Object.freeze({id:'balance',label:'Учебный остаток',amountKop:5000000,dueDate:'2026-12-15'})]);
const methods=['cash','bank','card'];
const categories=['materials','wages','processing','overhead','installation','delivery','other'];
const fields=['id','action','amountKop','at','occurredDate','method','installmentId','reference','category','reason'];
function initial(now){
 if(!stamp(now))throw Error('Проверьте дату');
 return {version:1,kind:'trainingFinanceOnly',createdAt:now,updatedAt:now,revision:0,events:[],canAffectRealFinance:false};
}
export function newTrainingFinance(now){return initial(now)}
function metrics(state,today){
 let receipts=0,refunds=0,expenses=0,reversedExpenses=0;
 const paid=Object.fromEntries(INSTALLMENTS.map(p=>[p.id,0]));
 for(const e of state.events){
  if(e.occurredDate>today)continue;
  if(e.action==='receipt'){receipts=sum(receipts,e.amountKop);paid[e.installmentId]=sum(paid[e.installmentId],e.amountKop)}
  if(e.action==='refund'){refunds=sum(refunds,e.amountKop);paid[e.installmentId]=sum(paid[e.installmentId],-e.amountKop)}
  if(e.action==='expense')expenses=sum(expenses,e.amountKop);
  if(e.action==='expenseReturn')reversedExpenses=sum(reversedExpenses,e.amountKop);
 }
 const netPaid=sum(receipts,-refunds),netExpenses=sum(expenses,-reversedExpenses);
 const installments=INSTALLMENTS.map(p=>({...p,paidKop:paid[p.id],remainingKop:p.amountKop-paid[p.id]}));
 return {trainingOnly:true,totalKop:TOTAL,receiptsKop:receipts,refundsKop:refunds,netPaidKop:netPaid,debtKop:TOTAL-netPaid,overdueKop:installments.filter(p=>p.dueDate<today).reduce((n,p)=>sum(n,p.remainingKop),0),netCashExpensesKop:netExpenses,cashFlowKop:sum(netPaid,-netExpenses),profitKop:null,installments};
}
function apply(s,e){
 if(!e||typeof e!=='object'||Array.isArray(e)||Object.keys(e).some(k=>!fields.includes(k))||!id(e.id)||s.events.some(x=>x.id===e.id)||s.events.length>=500||!stamp(e.at)||e.at<s.updatedAt||!date(e.occurredDate)||e.occurredDate>financeBusinessDate(e.at)||!amount(e.amountKop)||!methods.includes(e.method))throw Error('Проверьте учебную операцию');
 const base={id:e.id,action:e.action,amountKop:e.amountKop,at:e.at,occurredDate:e.occurredDate,method:e.method};
 if(e.action==='receipt'){
  if(!INSTALLMENTS.some(p=>p.id===e.installmentId)||e.category!==undefined||e.reference!==undefined||e.reason!==undefined)throw Error('Выберите учебный платёж');
  // Do not accept a backdated payment which would overpay this installment at any later date.
  base.installmentId=e.installmentId;
 }else if(e.action==='expense'){
  if(!categories.includes(e.category)||e.installmentId!==undefined||e.reference!==undefined||e.reason!==undefined)throw Error('Выберите статью расхода');
  base.category=e.category;
 }else if(['refund','expenseReturn'].includes(e.action)){
  const source=s.events.find(x=>x.id===e.reference);
  const expected=e.action==='refund'?'receipt':'expense';
  const reason=typeof e.reason==='string'?e.reason.trim():'';
  if(!source||source.action!==expected||e.occurredDate<source.occurredDate||!reason||reason.length>250||e.installmentId!==undefined||e.category!==undefined)throw Error('Укажите исходную операцию и причину');
  const reversed=s.events.filter(x=>x.reference===source.id).reduce((n,x)=>sum(n,x.amountKop),0);
  if(e.amountKop>source.amountKop-reversed)throw Error('Возврат превышает исходную операцию');
  base.reference=source.id;base.reason=reason;
  if(expected==='receipt')base.installmentId=source.installmentId;else base.category=source.category;
 }else throw Error('Неизвестная операция');
 // Check every distinct event date, not just the ending balance.
 const next={...s,events:[...s.events,base],updatedAt:e.at,revision:s.revision+1};
 for(const d of new Set(next.events.map(x=>x.occurredDate))){
  const m=metrics(next,d);
  if(m.installments.some(p=>p.paidKop<0||p.remainingKop<0)||m.netCashExpensesKop<0)throw Error('Операция нарушает остаток на дату');
 }
 return next;
}
export function restoreTrainingFinance(raw){
 if(raw?.version!==1||raw.kind!=='trainingFinanceOnly'||raw.canAffectRealFinance!==false||!Array.isArray(raw.events)||raw.events.length>500||raw.revision!==raw.events.length)throw Error('Учебный журнал повреждён');
 let s=initial(raw.createdAt);
 for(const e of raw.events){
  // Derived allocation fields are recomputed from source, never trusted on replay.
  const input={...e};
  if(e.action==='refund')delete input.installmentId;
  if(e.action==='expenseReturn')delete input.category;
  s=apply(s,input);
 }
 return s;
}
export function changeTrainingFinance(raw,{expectedRevision,event}){
 const s=restoreTrainingFinance(raw);
 if(s.revision!==expectedRevision)throw Error('Журнал изменился. Обновите данные');
 return apply(s,event);
}
export function trainingFinanceSummary(raw,today){
 if(!date(today))throw Error('Проверьте дату');
 return metrics(restoreTrainingFinance(raw),today);
}

// Pure isolated settlement projection from synthetic accepted snapshots. Not linked to real routes, cash or payroll.
export function trainingAccrualSettlement({accruals,payments},actor){
 const valid=v=>typeof v==='string'&&/^[a-zA-Z0-9:_-]{1,160}$/.test(v);
 const time=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
 const money=v=>Number.isSafeInteger(v)&&v>=0;
 const add=(a,b)=>{const n=a+b;if(!money(n))throw Error('Сумма вне диапазона');return n};
 const key=(instanceId,operationId,payeeId)=>JSON.stringify([instanceId,operationId,payeeId]);
 if(actor?.role!=='owner'||!valid(actor.id)||!Array.isArray(accruals)||!Array.isArray(payments)||accruals.length>500||payments.length>500)throw Error('Учебные расчёты недоступны');
 const rows=new Map(),paidIds=new Set();
 for(const a of accruals){
  if(!a||a.trainingOnly!==true||!valid(a.instanceId)||!valid(a.operationId)||!valid(a.payeeId)||!valid(a.targetId)||!time(a.acceptedAt)||!['wages','installation','processing'].includes(a.costGroup)||!['product','stockBatch'].includes(a.costTarget)||a.costTarget==='stockBatch'&&a.costGroup!=='wages'||!(a.amountKop===null&&a.tariffRevision===null||money(a.amountKop)&&valid(a.tariffRevision)))throw Error('Проверьте снимок начисления');
  const k=key(a.instanceId,a.operationId,a.payeeId);
  if(rows.has(k))throw Error('Повтор начисления');
  rows.set(k,{instanceId:a.instanceId,operationId:a.operationId,payeeId:a.payeeId,targetId:a.targetId,costGroup:a.costGroup,costTarget:a.costTarget,acceptedAt:a.acceptedAt,tariffRevision:a.tariffRevision,amountKop:a.amountKop,paidKop:0,remainingKop:a.amountKop});
 }
 for(const p of payments){
  if(!p||p.trainingOnly!==true||!valid(p.id)||paidIds.has(p.id)||!valid(p.instanceId)||!valid(p.operationId)||!valid(p.payeeId)||!time(p.paidAt)||!money(p.amountKop)||p.amountKop===0)throw Error('Проверьте учебную выплату');
  const row=rows.get(key(p.instanceId,p.operationId,p.payeeId));
  if(!row||row.remainingKop===null||p.paidAt<row.acceptedAt||p.amountKop>row.remainingKop)throw Error('Нет основания или выплата превышает остаток');
  paidIds.add(p.id);row.paidKop=add(row.paidKop,p.amountKop);row.remainingKop-=p.amountKop;
 }
 let knownAccruedKop=0,paidKop=0,knownRemainingKop=0,unknownCount=0,knownProductWagesKop=0,knownInstallationKop=0,knownBatchWagesKop=0,knownProcessingKop=0;
 for(const r of rows.values()){
  paidKop=add(paidKop,r.paidKop);
  if(r.amountKop===null){unknownCount++;continue}
  knownAccruedKop=add(knownAccruedKop,r.amountKop);knownRemainingKop=add(knownRemainingKop,r.remainingKop);
  if(r.costGroup==='installation')knownInstallationKop=add(knownInstallationKop,r.amountKop);
  else if(r.costGroup==='processing')knownProcessingKop=add(knownProcessingKop,r.amountKop);
  else if(r.costTarget==='stockBatch')knownBatchWagesKop=add(knownBatchWagesKop,r.amountKop);
  else knownProductWagesKop=add(knownProductWagesKop,r.amountKop);
 }
 return {trainingOnly:true,canAffectRealFinance:false,rows:[...rows.values()],knownAccruedKop,paidKop,knownRemainingKop,unknownCount,totalAccruedKop:unknownCount?null:knownAccruedKop,totalRemainingKop:unknownCount?null:knownRemainingKop,knownProductWagesKop,knownInstallationKop,knownBatchWagesKop,knownProcessingKop,profitKop:null};
}

const settlementKey=a=>JSON.stringify([a.instanceId,a.operationId,a.payeeId]);
const accrualFields=['trainingOnly','instanceId','operationId','payeeId','targetId','costGroup','costTarget','acceptedAt','tariffRevision','amountKop'];
const paymentFields=['trainingOnly','id','instanceId','operationId','payeeId','paidAt','amountKop'];
const pickFields=(a,fields)=>Object.fromEntries(fields.map(k=>[k,a[k]]));
export function newTrainingSettlement(){
 return {version:1,kind:'trainingSettlementOnly',canAffectRealFinance:false,revision:0,accruals:[],payments:[]};
}
export function restoreTrainingSettlement(raw,actor){
 if(raw?.version!==1||raw.kind!=='trainingSettlementOnly'||raw.canAffectRealFinance!==false||!Array.isArray(raw.accruals)||!Array.isArray(raw.payments)||raw.revision!==raw.accruals.length+raw.payments.length)throw Error('Учебный реестр повреждён');
 trainingAccrualSettlement(raw,actor);
 return {...newTrainingSettlement(),revision:raw.revision,accruals:raw.accruals.map(a=>pickFields(a,accrualFields)),payments:raw.payments.map(p=>pickFields(p,paymentFields))};
}
export function mergeTrainingAccruals(raw,incoming,actor){
 const s=restoreTrainingSettlement(raw,actor);
 trainingAccrualSettlement({accruals:incoming,payments:[]},actor);
 const known=new Map(s.accruals.map(a=>[settlementKey(a),a]));
 for(const source of incoming){
  const a=pickFields(source,accrualFields),k=settlementKey(a),old=known.get(k);
  if(old){if(JSON.stringify(old)!==JSON.stringify(a))throw Error('Начисление изменилось');continue}
  s.accruals.push(a);known.set(k,a);s.revision++;
 }
 return restoreTrainingSettlement(s,actor);
}
export function postTrainingSettlementPayment(raw,{expectedRevision,payment},actor){
 const s=restoreTrainingSettlement(raw,actor);
 if(s.revision!==expectedRevision)throw Error('Учебный реестр изменился. Обновите данные');
 if(!payment||Object.keys(payment).some(k=>!paymentFields.includes(k)))throw Error('Проверьте учебную выплату');
 s.payments.push(pickFields(payment,paymentFields));s.revision++;
 return restoreTrainingSettlement(s,actor);
}
export function trainingSettlementStorageKey(ownerId){
 if(!id(ownerId))throw Error('Учебный реестр недоступен');
 return 'kd-v2-training-settlement:'+ownerId;
}

// Owner-only read projection from the existing isolated archive.
export function trainingSettlementPayees(raw,actor){
 const ledger=restoreTrainingSettlement(raw,actor),summary=trainingAccrualSettlement(ledger,actor),byPayee=new Map();
 for(const r of summary.rows){
  const k=JSON.stringify([r.payeeId,r.costGroup]);
  if(!byPayee.has(k))byPayee.set(k,{payeeId:r.payeeId,costGroup:r.costGroup,rows:[],knownAccruedKop:0,paidKop:0,knownRemainingKop:0,unknownCount:0});
  const g=byPayee.get(k);g.rows.push(r);g.paidKop+=r.paidKop;
  if(r.amountKop===null)g.unknownCount++;else{g.knownAccruedKop+=r.amountKop;g.knownRemainingKop+=r.remainingKop}
 }
 const groups=[...byPayee.values()].map(g=>{
  const totals={...g,totalAccruedKop:g.unknownCount?null:g.knownAccruedKop,totalRemainingKop:g.unknownCount?null:g.knownRemainingKop};
  if(g.costGroup!=='installation')return totals;
  // Same validated rows, grouped by the acceptance week. Later payments
  // reduce that week's balance, never change the cost or create a new entry.
  const weeks=new Map();
  for(const r of g.rows){
   const period=installationWeek(financeBusinessDate(r.acceptedAt));
   if(!weeks.has(period.weekStart))weeks.set(period.weekStart,{...period,rows:[],knownAccruedKop:0,paidKop:0,knownRemainingKop:0,unknownCount:0});
   const w=weeks.get(period.weekStart);w.rows.push(r);
   w.paidKop=sum(w.paidKop,r.paidKop);
   if(r.amountKop===null)w.unknownCount++;
   else{w.knownAccruedKop=sum(w.knownAccruedKop,r.amountKop);w.knownRemainingKop=sum(w.knownRemainingKop,r.remainingKop)}
  }
  return {...totals,weeks:[...weeks.values()].sort((a,b)=>b.weekStart.localeCompare(a.weekStart)).map(w=>({...w,totalAccruedKop:w.unknownCount?null:w.knownAccruedKop,totalRemainingKop:w.unknownCount?null:w.knownRemainingKop}))};
 });
 return {trainingOnly:true,canAffectRealFinance:false,revision:ledger.revision,groups,summary,payments:ledger.payments,paymentHistory:trainingPaymentHistory(ledger,actor)};
}

// Preview for the owner's training role switch, not authentication or a real employee API.
export function trainingPersonalSettlement(raw,owner,trainingActor){
 const roles={master:'training-master',painter:'training-painter',sheather:'training-sheather',contractor:'training-contractor',welder:'training-welder',installer:'training-installer'};
 if(!Object.hasOwn(roles,trainingActor?.role)||roles[trainingActor.role]!==trainingActor.id)throw Error('Учебный кабинет недоступен');
 const ledger=restoreTrainingSettlement(raw,owner);
 const groups=trainingActor.role==='contractor'?['installation']:trainingActor.role==='sheather'?['wages','processing']:['wages'];
 const accruals=ledger.accruals.filter(a=>a.payeeId===trainingActor.id&&groups.includes(a.costGroup));
 const allowed=new Set(accruals.map(settlementKey));
 const payments=ledger.payments.filter(p=>allowed.has(settlementKey(p)));
 const s=trainingAccrualSettlement({accruals,payments},owner);
 const personalFields=['instanceId','operationId','acceptedAt','amountKop','paidKop','remainingKop'];
 const personalPaymentFields=['id','instanceId','operationId','paidAt','amountKop'];
 return {trainingOnly:true,canAffectRealFinance:false,rows:s.rows.map(r=>pickFields(r,personalFields)),payments:payments.map(p=>pickFields(p,personalPaymentFields)),paymentHistory:trainingPaymentHistory({...newTrainingSettlement(),accruals,payments,revision:accruals.length+payments.length},owner).map(({payeeId,costGroup,...entry})=>entry),totalAccruedKop:s.totalAccruedKop,paidKop:s.paidKop,totalRemainingKop:s.totalRemainingKop,unknownCount:s.unknownCount};
}


// Read-only draft payment coverage, never recognized revenue, cash or receivables.
export function draftFinanceOverview(queue,actor,today){
 if(actor?.role!=='owner'||typeof actor.id!=='string'||!actor.id)throw Error('Раздел недоступен');
 if(!date(today))throw Error('Проверьте дату');
 const unavailable={status:'unavailable',orderCount:null,ordersWithoutPlan:null,ordersWithMissingAmounts:null,ordersWithMissingDates:null,ordersToReview:null,knownPlanKop:null,knownTodayKop:null,knownPastPlanKop:null,knownFutureKop:null,knownUndatedKop:null,unknownAmountCount:null,invalidOrderCount:null,rows:[],confirmedRevenueKop:null,confirmedDebtKop:null,actualCostKop:null,profitKop:null};
 if(!Array.isArray(queue))return unavailable;
 const ids=new Set(),rows=[];
 let known=0,knownCount=0,unknown=0,invalid=0;
 const sums={today:0,pastPlanDate:0,planned:0,unscheduled:0},counts={today:0,pastPlanDate:0,planned:0,unscheduled:0};
 for(const r of queue){
  if(!id(r?.orderId)||ids.has(r.orderId)||!Number.isSafeInteger(r.configurationRevision)||r.configurationRevision<1||r.status!=='draft'||r.canPostPayment!==false||['approvedTotalKop','actualPaidKop','debtKop','overdueKop','profitKop'].some(k=>r[k]!==null))throw Error('Некорректный финансовый источник');
  ids.add(r.orderId);
  let payments,plan;
  if(r.error){invalid++;rows.push({orderId:r.orderId,status:'invalid',paymentCount:null,missingAmounts:null,missingDates:null,knownPlanKop:null,needsReview:true});continue}
  try{
   if(!Array.isArray(r.plannedPayments))throw Error('Нет графика');
   payments=r.plannedPayments;
   plan=normalizePaymentPlan(payments.map(({scheduleState,...p})=>p));
   if(plan.knownSubtotalKop!==r.knownPlanSubtotalKop||payments.some(p=>p.scheduleState!==(p.dueDate===null?'unscheduled':p.dueDate<today?'pastPlanDate':p.dueDate===today?'today':'planned')))throw Error('График изменился');
  }catch{invalid++;rows.push({orderId:r.orderId,status:'invalid',paymentCount:null,missingAmounts:null,missingDates:null,knownPlanKop:null,needsReview:true});continue}
  const missingAmounts=payments.filter(p=>p.amountKop===null).length,missingDates=payments.filter(p=>p.dueDate===null).length;
  for(const p of payments){
   if(p.amountKop===null){unknown++;continue}
   known=sum(known,p.amountKop);knownCount++;sums[p.scheduleState]=sum(sums[p.scheduleState],p.amountKop);counts[p.scheduleState]++;
  }
  rows.push({orderId:r.orderId,status:payments.length?'draftPlan':'noPlan',paymentCount:payments.length,missingAmounts,missingDates,knownPlanKop:plan.knownSubtotalKop,needsReview:!payments.length||missingAmounts>0||missingDates>0||payments.some(p=>p.scheduleState==='pastPlanDate')});
 }
 return {...unavailable,status:invalid?'partial':'available',orderCount:rows.length,ordersWithoutPlan:rows.filter(r=>r.status==='noPlan').length,ordersWithMissingAmounts:rows.filter(r=>r.missingAmounts>0).length,ordersWithMissingDates:rows.filter(r=>r.missingDates>0).length,ordersToReview:rows.filter(r=>r.needsReview).length,knownPlanKop:knownCount?known:null,knownTodayKop:counts.today?sums.today:null,knownPastPlanKop:counts.pastPlanDate?sums.pastPlanDate:null,knownFutureKop:counts.planned?sums.planned:null,knownUndatedKop:counts.unscheduled?sums.unscheduled:null,unknownAmountCount:unknown,invalidOrderCount:invalid,rows};
}


// Date-filtered current draft plans, not historical versions of forecasts.
export function financePeriod({from,to}){
 if(!date(from)||!date(to)||from>to)throw Error('Проверьте период');
 return {from,to};
}

export function draftFinanceByPeriod(queue,actor,today,period){
 const {from,to}=financePeriod(period),overview=draftFinanceOverview(queue,actor,today);
 if(overview.status==='unavailable')return {status:'unavailable',from,to,months:[],knownPlanKop:null,unknownAmountCount:null,undatedKnownKop:null,invalidOrderCount:null,confirmedRevenueKop:null,confirmedDebtKop:null,profitKop:null};
 const validIds=new Set(overview.rows.filter(r=>r.status!=='invalid').map(r=>r.orderId)),byMonth=new Map();
 let total=0,count=0,unknown=0;
 for(const r of queue)if(validIds.has(r.orderId))for(const p of r.plannedPayments){
  if(p.dueDate===null||p.dueDate<from||p.dueDate>to)continue;
  const month=p.dueDate.slice(0,7);
  if(!byMonth.has(month))byMonth.set(month,{month,knownPlanKop:null,unknownAmountCount:0,plannedPaymentCount:0});
  const m=byMonth.get(month);m.plannedPaymentCount++;
  if(p.amountKop===null){unknown++;m.unknownAmountCount++;continue}
  total=sum(total,p.amountKop);count++;m.knownPlanKop=sum(m.knownPlanKop??0,p.amountKop);
 }
 return {status:overview.status,from,to,months:[...byMonth.values()].sort((a,b)=>a.month.localeCompare(b.month)),knownPlanKop:count?total:null,unknownAmountCount:unknown,undatedKnownKop:overview.knownUndatedKop,invalidOrderCount:overview.invalidOrderCount,confirmedRevenueKop:null,confirmedDebtKop:null,profitKop:null};
}

export function trainingPayrollMonth(raw,actor,month,asOf){
 if(typeof month!=='string'||!/^\d{4}-\d{2}$/.test(month)||!date(month+'-01')||!date(asOf))throw Error('Проверьте расчётный месяц');
 const {advanceDate,finalDate}=payrollScheduleDates(month);
 const ledger=restoreTrainingSettlement(raw,actor),rows=ledger.accruals.filter(a=>a.costGroup==='wages'&&financeBusinessDate(a.acceptedAt).slice(0,7)===month&&financeBusinessDate(a.acceptedAt)<=asOf);
 const groups=new Map(),lookup=new Map();
 for(const a of rows){
  if(!groups.has(a.payeeId))groups.set(a.payeeId,{payeeId:a.payeeId,knownAccruedKop:0,unknownCount:0,paidForMonthKop:0,paidInWorkMonthKop:0,paidAfterWorkMonthKop:0});
  const g=groups.get(a.payeeId);lookup.set(settlementKey(a),g);
  if(a.amountKop===null)g.unknownCount++;else g.knownAccruedKop=sum(g.knownAccruedKop,a.amountKop);
 }
 let cashPaidInMonthKop=0;
 const wages=new Set(ledger.accruals.filter(a=>a.costGroup==='wages').map(settlementKey));
 for(const p of ledger.payments){
  const day=financeBusinessDate(p.paidAt);
  if(day>asOf||!wages.has(settlementKey(p)))continue;
  if(day.slice(0,7)===month)cashPaidInMonthKop=sum(cashPaidInMonthKop,p.amountKop);
  const g=lookup.get(settlementKey(p));if(!g)continue;
  g.paidForMonthKop=sum(g.paidForMonthKop,p.amountKop);
  if(day.slice(0,7)===month)g.paidInWorkMonthKop=sum(g.paidInWorkMonthKop,p.amountKop);
  else g.paidAfterWorkMonthKop=sum(g.paidAfterWorkMonthKop,p.amountKop);
 }
 const payees=[...groups.values()].map(g=>({...g,totalAccruedKop:g.unknownCount?null:g.knownAccruedKop,remainingKop:g.unknownCount?null:g.knownAccruedKop-g.paidForMonthKop,advancePlanKop:null,finalPlanKop:null}));
 return {trainingOnly:true,canAffectRealFinance:false,month,asOf,advanceDate,finalDate,advancePlanKop:null,finalPlanKop:null,monthClosed:false,payees,knownAccruedKop:payees.reduce((n,g)=>sum(n,g.knownAccruedKop),0),paidForMonthKop:payees.reduce((n,g)=>sum(n,g.paidForMonthKop),0),cashPaidInMonthKop,unknownCount:payees.reduce((n,g)=>sum(n,g.unknownCount),0),contractorExcluded:true};
}


// Own monthly projection only. Never return other payees or global totals.
export function trainingPersonalPayrollMonth(raw,owner,trainingActor,month,asOf,closures=newTrainingPayrollClosures(),plans=newTrainingPayrollPlans()){
 const roles={master:'training-master',painter:'training-painter',sheather:'training-sheather',welder:'training-welder',installer:'training-installer'};
 if(!Object.hasOwn(roles,trainingActor?.role)||roles[trainingActor.role]!==trainingActor.id)throw Error('Учебная ведомость недоступна');
 const ledger=restoreTrainingSettlement(raw,owner);
 const accruals=ledger.accruals.filter(a=>a.payeeId===trainingActor.id&&a.costGroup==='wages'),keys=new Set(accruals.map(settlementKey));
 const payments=ledger.payments.filter(p=>keys.has(settlementKey(p)));
 const own={...newTrainingSettlement(),accruals,payments,revision:accruals.length+payments.length};
 const v=trainingPayrollMonth(own,owner,month,asOf),g=v.payees[0];
 const close=trainingPayrollClosureStatus(closures,ledger,month,asOf,owner),approved=close.payees.find(p=>p.payeeId===trainingActor.id);
 const plan=restoreTrainingPayrollPlans(plans,owner).events.filter(e=>e.month===month&&e.payeeId===trainingActor.id&&financeBusinessDate(e.at)<=asOf).at(-1);
 const rows=trainingAccrualSettlement({accruals:accruals.filter(a=>financeBusinessDate(a.acceptedAt).slice(0,7)===month&&financeBusinessDate(a.acceptedAt)<=asOf),payments:payments.filter(p=>financeBusinessDate(p.paidAt)<=asOf&&accruals.some(a=>settlementKey(a)===settlementKey(p)&&financeBusinessDate(a.acceptedAt).slice(0,7)===month))},owner).rows;
 return {trainingOnly:true,canAffectRealFinance:false,month,asOf,advanceDate:v.advanceDate,finalDate:v.finalDate,advancePlanKop:plan?.amountKop??null,finalPlanKop:close.status==='closed'?approved?.approvedRemainingKop??null:null,monthClosed:close.status==='closed',closureStatus:close.status,approvedAccruedKop:close.status==='closed'?approved?.approvedAccruedKop??null:null,totalAccruedKop:g?.totalAccruedKop??null,knownAccruedKop:g?.knownAccruedKop??null,paidForMonthKop:g?.paidForMonthKop??null,remainingKop:g?.remainingKop??null,cashPaidInMonthKop:month>asOf.slice(0,7)?null:v.cashPaidInMonthKop,unknownCount:g?.unknownCount??0,rows:rows.map(r=>pickFields(r,['instanceId','operationId','acceptedAt','amountKop','paidKop','remainingKop']))};
}


// Manual advance targets, not accruals, payroll postings or approved final amounts.
const payrollPlanPayees=new Set(['training-master','training-welder','training-painter','training-sheather','training-installer']);
const payrollMonthOk=v=>typeof v==='string'&&/^\d{4}-\d{2}$/.test(v)&&date(v+'-01')&&Number(v.slice(0,4))>=1001&&Number(v.slice(0,4))<=9998;
const payrollOwner=a=>{if(a?.role!=='owner'||!id(a.id))throw Error('Учебный календарь недоступен')};
export function newTrainingPayrollPlans(){
 return {version:1,kind:'trainingPayrollPlans',trainingOnly:true,canAffectRealFinance:false,revision:0,events:[]};
}
export function restoreTrainingPayrollPlans(raw,actor){
 payrollOwner(actor);
 if(raw?.version!==1||raw.kind!=='trainingPayrollPlans'||raw.trainingOnly!==true||raw.canAffectRealFinance!==false||!Array.isArray(raw.events)||raw.events.length>500||raw.revision!==raw.events.length)throw Error('Учебный план выплат повреждён');
 const ids=new Set(),events=[];let last='';
 for(const e of raw.events){
  if(!e||Object.keys(e).some(k=>!['id','month','payeeId','amountKop','reason','at'].includes(k))||!id(e.id)||ids.has(e.id)||!payrollMonthOk(e.month)||!payrollPlanPayees.has(e.payeeId)||!(e.amountKop===null||Number.isSafeInteger(e.amountKop)&&e.amountKop>=0)||typeof e.reason!=='string'||!e.reason.trim()||e.reason.trim().length>250||!stamp(e.at)||e.at<last)throw Error('Проверьте учебный план аванса');
  ids.add(e.id);last=e.at;events.push({...e,reason:e.reason.trim()});
 }
 return {...newTrainingPayrollPlans(),revision:events.length,events};
}
export function changeTrainingPayrollPlan(raw,{expectedRevision,event},actor){
 const old=restoreTrainingPayrollPlans(raw,actor);
 if(old.revision!==expectedRevision)throw Error('План изменился. Обновите данные');
 if(!event||!stamp(event.at)||!payrollMonthOk(event.month)||event.month<financeBusinessDate(event.at).slice(0,7))throw Error('Прошедший расчётный месяц нельзя перепланировать');
 return restoreTrainingPayrollPlans({...old,revision:old.revision+1,events:[...old.events,event]},actor);
}
export function trainingPayrollCalendar({plans,settlement,month,asOf,closures=newTrainingPayrollClosures()},actor){
 payrollOwner(actor);
 if(!payrollMonthOk(month)||!date(asOf))throw Error('Проверьте месяц календаря');
 const archive=restoreTrainingPayrollPlans(plans,actor),ledger=restoreTrainingSettlement(settlement,actor),closed=restoreTrainingPayrollClosures(closures,actor);
 const [y,m]=month.split('-').map(Number),previous=m===1?String(y-1)+'-12':String(y)+'-'+String(m-1).padStart(2,'0');
 const build=(workMonth,kind)=>{
  const wages=trainingPayrollMonth(ledger,actor,workMonth,asOf),latest=new Map(),closure=trainingPayrollClosureStatus(closed,ledger,workMonth,asOf,actor);
  for(const e of archive.events)if(e.month===workMonth&&financeBusinessDate(e.at)<=asOf)latest.set(e.payeeId,e);
  const employees=new Map(wages.payees.map(g=>[g.payeeId,g]));
  const payees=[...new Set([...employees.keys(),...latest.keys()])].sort().map(payeeId=>{
   const g=employees.get(payeeId),plan=latest.get(payeeId);
   return {payeeId,advanceTargetKop:plan?.amountKop??null,planRevisionId:plan?.id??null,knownAccruedKop:g?.knownAccruedKop??null,totalAccruedKop:g?.totalAccruedKop??null,paidForMonthKop:g?.paidForMonthKop??null,remainingAcceptedKop:g?.remainingKop??null,unknownAccrualCount:g?.unknownCount??0,finalApprovedKop:kind==='final'&&closure.status==='closed'?closure.payees.find(p=>p.payeeId===payeeId)?.approvedRemainingKop??null:null};
  });
  const targets=payees.filter(p=>p.advanceTargetKop!==null),remaining=payees.filter(p=>p.remainingAcceptedKop!==null);
  return {kind,workMonth,dueDate:kind==='advance'?wages.advanceDate:wages.finalDate,payees,knownAdvanceTargetKop:targets.length?targets.reduce((n,p)=>sum(n,p.advanceTargetKop),0):null,unknownAdvanceTargets:payees.length-targets.length,knownRemainingAcceptedKop:remaining.length?remaining.reduce((n,p)=>sum(n,p.remainingAcceptedKop),0):null,unknownRemainingCount:payees.length-remaining.length,closureStatus:closure.status,closedAt:closure.closedAt,approvedDueKop:kind==='final'?closure.approvedRemainingKop:null};
 };
 return {trainingOnly:true,canAffectRealFinance:false,month,asOf,planRevision:archive.revision,settlementRevision:ledger.revision,closureRevision:closed.revision,entries:[build(previous,'final'),build(month,'advance')]};
}


// Immutable approval of accepted synthetic work. No posting, no real payroll.
export function newTrainingPayrollClosures(){
 return {version:1,kind:'trainingPayrollClosures',trainingOnly:true,canAffectRealFinance:false,revision:0,months:[]};
}
const monthAccruals=(ledger,month)=>ledger.accruals.filter(a=>a.costGroup==='wages'&&financeBusinessDate(a.acceptedAt).slice(0,7)===month).sort((a,b)=>settlementKey(a).localeCompare(settlementKey(b)));
function closingRows(accruals){
 if(!accruals.length||accruals.some(a=>a.amountKop===null||!payrollPlanPayees.has(a.payeeId)))throw Error('Нет полного набора начислений за месяц');
 return accruals.map(a=>pickFields(a,accrualFields));
}
export function restoreTrainingPayrollClosures(raw,actor){
 payrollOwner(actor);
 if(raw?.version!==1||raw.kind!=='trainingPayrollClosures'||raw.trainingOnly!==true||raw.canAffectRealFinance!==false||!Array.isArray(raw.months)||raw.months.length>240||raw.revision!==raw.months.length)throw Error('Учебные закрытия повреждены');
 const months=new Set(),ids=new Set();let last='';
 const records=raw.months.map(c=>{
  if(!c||Object.keys(c).some(k=>!['id','month','at','ownerId','reason','sourceRevision','accruals'].includes(k))||!id(c.id)||ids.has(c.id)||!payrollMonthOk(c.month)||months.has(c.month)||!stamp(c.at)||c.at<last||financeBusinessDate(c.at).slice(0,7)<=c.month||c.ownerId!==actor.id||typeof c.reason!=='string'||!c.reason.trim()||c.reason.trim().length>250||!Array.isArray(c.accruals)||!Number.isSafeInteger(c.sourceRevision)||c.sourceRevision<c.accruals.length)throw Error('Проверьте закрытие месяца');
  trainingAccrualSettlement({accruals:c.accruals,payments:[]},actor);
  if(c.accruals.some(a=>a.costGroup!=='wages'||financeBusinessDate(a.acceptedAt).slice(0,7)!==c.month))throw Error('Начисление вне расчётного месяца');
  months.add(c.month);ids.add(c.id);last=c.at;
  return {...c,reason:c.reason.trim(),accruals:closingRows(c.accruals).sort((a,b)=>settlementKey(a).localeCompare(settlementKey(b)))};
 });
 return {...newTrainingPayrollClosures(),revision:records.length,months:records};
}
export function closeTrainingPayrollMonth(raw,settlement,{expectedRevision,expectedSettlementRevision,event},actor){
 const old=restoreTrainingPayrollClosures(raw,actor),ledger=restoreTrainingSettlement(settlement,actor);
 if(old.revision!==expectedRevision||ledger.revision!==expectedSettlementRevision)throw Error('Начисления или закрытия изменились. Обновите данные');
 if(!event||Object.keys(event).some(k=>!['id','month','at','reason','confirmed'].includes(k))||event.confirmed!==true||!payrollMonthOk(event.month)||!stamp(event.at)||financeBusinessDate(event.at).slice(0,7)<=event.month||old.months.some(c=>c.month===event.month))throw Error('Закрытие доступно после окончания месяца и сверки работ');
 const record={id:event.id,month:event.month,at:event.at,ownerId:actor.id,reason:event.reason,sourceRevision:ledger.revision,accruals:closingRows(monthAccruals(ledger,event.month))};
 return restoreTrainingPayrollClosures({...old,revision:old.revision+1,months:[...old.months,record]},actor);
}
export function trainingPayrollClosureStatus(raw,settlement,month,asOf,actor){
 if(!payrollMonthOk(month)||!date(asOf))throw Error('Проверьте месяц');
 const closures=restoreTrainingPayrollClosures(raw,actor),ledger=restoreTrainingSettlement(settlement,actor);
 const c=closures.months.find(c=>c.month===month&&financeBusinessDate(c.at)<=asOf);
 const open={status:'open',closureId:null,closedAt:null,approvedAccruedKop:null,approvedRemainingKop:null,payees:[]};
 if(!c)return open;
 const visible=monthAccruals(ledger,month).filter(a=>financeBusinessDate(a.acceptedAt)<=asOf);
 const matches=JSON.stringify(visible)===JSON.stringify(c.accruals);
 // Late imported work or a changed source requires an explicit future correction workflow.
 // Never silently reapprove or hide the discrepancy.
 if(!matches)return {...open,status:'requiresReview',closureId:c.id,closedAt:c.at};
 const keys=new Set(c.accruals.map(settlementKey));
 const rows=trainingAccrualSettlement({accruals:c.accruals,payments:ledger.payments.filter(p=>keys.has(settlementKey(p))&&financeBusinessDate(p.paidAt)<=asOf)},actor).rows;
 const payees=new Map();
 for(const r of rows){
  const g=payees.get(r.payeeId)??{payeeId:r.payeeId,approvedAccruedKop:0,paidKop:0,approvedRemainingKop:0};
  g.approvedAccruedKop=sum(g.approvedAccruedKop,r.amountKop);g.paidKop=sum(g.paidKop,r.paidKop);g.approvedRemainingKop=sum(g.approvedRemainingKop,r.remainingKop);payees.set(r.payeeId,g);
 }
 const groups=[...payees.values()];
 return {status:'closed',closureId:c.id,closedAt:c.at,approvedAccruedKop:groups.reduce((n,g)=>sum(n,g.approvedAccruedKop),0),approvedRemainingKop:groups.reduce((n,g)=>sum(n,g.approvedRemainingKop),0),payees:groups};
}


// One monthly synthetic payment, deterministically allocated into the existing accepted-work ledger.
export function postTrainingMonthlyPayment(raw,closures,{expectedRevision,expectedClosureRevision,event},actor){
 const ledger=restoreTrainingSettlement(raw,actor),closed=restoreTrainingPayrollClosures(closures,actor);
 if(ledger.revision!==expectedRevision||closed.revision!==expectedClosureRevision)throw Error('Данные изменились. Обновите календарь');
 if(!event||Object.keys(event).some(k=>!['id','month','payeeId','kind','paidAt','amountKop'].includes(k))||typeof event.id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(event.id)||!payrollMonthOk(event.month)||!payrollPlanPayees.has(event.payeeId)||!['advance','final'].includes(event.kind)||!stamp(event.paidAt)||!amount(event.amountKop))throw Error('Проверьте учебную выплату');
 const day=financeBusinessDate(event.paidAt),current=day.slice(0,7),prefix='monthly:'+event.id+':';
 if(ledger.payments.some(p=>p.id.startsWith(prefix)))throw Error('Выплата уже зарегистрирована');
 const closure=trainingPayrollClosureStatus(closed,ledger,event.month,day,actor);
 if(event.kind==='advance'&&(event.month!==current||closure.status!=='open'))throw Error('Аванс доступен за текущий открытый месяц');
 if(event.kind==='final'&&(event.month>=current||closure.status!=='closed'||event.paidAt<closure.closedAt))throw Error('Сначала закройте и сверьте расчётный месяц');
 const all=trainingAccrualSettlement(ledger,actor).rows.filter(a=>a.costGroup==='wages'&&a.payeeId===event.payeeId&&financeBusinessDate(a.acceptedAt).slice(0,7)===event.month);
 if(!all.length||all.some(a=>a.amountKop===null))throw Error('Начисления отсутствуют или не определены');
 const rows=all.filter(a=>a.acceptedAt<=event.paidAt&&a.remainingKop>0).sort((a,b)=>a.acceptedAt.localeCompare(b.acceptedAt)||settlementKey(a).localeCompare(settlementKey(b)));
 const available=rows.reduce((n,a)=>sum(n,a.remainingKop),0);
 if(event.amountKop>available)throw Error('Сумма превышает остаток принятых работ');
 let left=event.amountKop,next=ledger;
 for(const [i,row] of rows.entries()){
  if(!left)break;
  const allocated=Math.min(left,row.remainingKop);
  next=postTrainingSettlementPayment(next,{expectedRevision:next.revision,payment:{trainingOnly:true,id:prefix+event.kind+':'+i,instanceId:row.instanceId,operationId:row.operationId,payeeId:row.payeeId,paidAt:event.paidAt,amountKop:allocated}},actor);
  left-=allocated;
 }
 if(left!==0)throw Error('Не удалось распределить выплату');
 return next;
}


// Collapse allocation rows into the single payment the owner registered.
export function trainingPaymentHistory(raw,actor){
 const ledger=restoreTrainingSettlement(raw,actor),accruals=new Map(ledger.accruals.map(a=>[settlementKey(a),a])),groups=new Map();
 for(const p of ledger.payments){
  const a=accruals.get(settlementKey(p)),month=financeBusinessDate(a.acceptedAt).slice(0,7);
  const match=/^monthly:([a-zA-Z0-9_-]{1,100}):(advance|final):(\d+)$/.exec(p.id);
  const key=match?'monthly:'+match[1]:'single:'+p.id,kind=match?match[2]:'operation';
  const g=groups.get(key)??{id:key,payeeId:p.payeeId,costGroup:a.costGroup,month,kind,paidAt:p.paidAt,amountKop:0,allocations:[]};
  if(g.payeeId!==p.payeeId||g.month!==month||g.kind!==kind||g.paidAt!==p.paidAt||g.costGroup!==a.costGroup||match&&(a.costGroup!=='wages'||Number(match[3])!==g.allocations.length))throw Error('Нарушена целостность группы выплат');
  g.amountKop=sum(g.amountKop,p.amountKop);g.allocations.push({id:p.id,instanceId:p.instanceId,operationId:p.operationId,amountKop:p.amountKop});groups.set(key,g);
 }
 return [...groups.values()].sort((a,b)=>a.paidAt.localeCompare(b.paidAt)||a.id.localeCompare(b.id));
}


// Preview-only separate cash advance credit. Do not write to the existing settlement
// until every payment, closure and cash-history path uses the reconciled balance.
export function newTrainingAdvanceCredits(){
 return {version:1,kind:'trainingAdvanceCredits',trainingOnly:true,canAffectRealFinance:false,revision:0,events:[]};
}
export function restoreTrainingAdvanceCredits(raw,actor){
 payrollOwner(actor);
 if(raw?.version!==1||raw.kind!=='trainingAdvanceCredits'||raw.trainingOnly!==true||raw.canAffectRealFinance!==false||!Array.isArray(raw.events)||raw.events.length>500||raw.revision!==raw.events.length)throw Error('Учебные авансы повреждены');
 const ids=new Set(),events=[];let last='';
 for(const e of raw.events){
  if(!e||Object.keys(e).some(k=>!['id','month','payeeId','paidAt','amountKop'].includes(k))||typeof e.id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(e.id)||ids.has(e.id)||!payrollMonthOk(e.month)||!payrollPlanPayees.has(e.payeeId)||!stamp(e.paidAt)||e.paidAt<last||financeBusinessDate(e.paidAt).slice(0,7)!==e.month||!amount(e.amountKop))throw Error('Проверьте учебный аванс');
  ids.add(e.id);last=e.paidAt;events.push({...e});
 }
 return {...newTrainingAdvanceCredits(),revision:events.length,events};
}
export function trainingAdvanceCreditOverview({credits,settlement,month,asOf},actor){
 payrollOwner(actor);
 if(!payrollMonthOk(month)||!date(asOf))throw Error('Проверьте месяц');
 const c=restoreTrainingAdvanceCredits(credits,actor),ledger=restoreTrainingSettlement(settlement,actor);
 // An advance cannot also be posted as an ordinary monthly payment.
 const ids=new Set(c.events.map(e=>e.id));
 if(ledger.payments.some(p=>ids.has(p.id)||[...ids].some(x=>p.id.startsWith('monthly:'+x+':'))))throw Error('Повторная регистрация аванса');
 const wages=trainingPayrollMonth(ledger,actor,month,asOf),payees=new Map(wages.payees.map(g=>[g.payeeId,{payeeId:g.payeeId,knownAccruedKop:g.knownAccruedKop,totalAccruedKop:g.totalAccruedKop,unknownCount:g.unknownCount,allocatedPaymentKop:g.paidForMonthKop,advanceCreditKop:0}]));
 let advanceCashInMonthKop=0;
 for(const e of c.events){
  const day=financeBusinessDate(e.paidAt);
  if(day>asOf||e.month!==month)continue;
  const g=payees.get(e.payeeId)??{payeeId:e.payeeId,knownAccruedKop:0,totalAccruedKop:0,unknownCount:0,allocatedPaymentKop:0,advanceCreditKop:0};
  g.advanceCreditKop=sum(g.advanceCreditKop,e.amountKop);advanceCashInMonthKop=sum(advanceCashInMonthKop,e.amountKop);payees.set(e.payeeId,g);
 }
 const rows=[...payees.values()].map(g=>{
  const paid=sum(g.allocatedPaymentKop,g.advanceCreditKop);
  const knownBalance=g.knownAccruedKop-paid;
  return {...g,paidForMonthKop:paid,remainingKop:g.unknownCount?null:Math.max(0,knownBalance),unappliedAdvanceKop:g.unknownCount?null:Math.max(0,-knownBalance)};
 });
 const aggregate=k=>rows.some(r=>r[k]===null)?null:rows.reduce((n,r)=>sum(n,r[k]),0);
 return {trainingOnly:true,canPost:false,canAffectRealFinance:false,month,asOf,payees:rows,knownAccruedKop:aggregate('knownAccruedKop'),paidForMonthKop:aggregate('paidForMonthKop'),remainingKop:aggregate('remainingKop'),unappliedAdvanceKop:aggregate('unappliedAdvanceKop'),cashPaidInMonthKop:sum(wages.cashPaidInMonthKop,advanceCashInMonthKop)};
}
export function recordTrainingAdvanceCredit(raw,settlement,closures,{expectedRevision,expectedSettlementRevision,expectedClosureRevision,event},actor){
 const old=restoreTrainingAdvanceCredits(raw,actor),ledger=restoreTrainingSettlement(settlement,actor),closed=restoreTrainingPayrollClosures(closures,actor);
 if(old.revision!==expectedRevision||ledger.revision!==expectedSettlementRevision||closed.revision!==expectedClosureRevision)throw Error('Данные изменились. Обновите календарь');
 const next=restoreTrainingAdvanceCredits({...old,revision:old.revision+1,events:[...old.events,event]},actor);
 const day=financeBusinessDate(event.paidAt);
 if(event.payeeId==='training-sheather'&&ledger.accruals.some(a=>a.payeeId===event.payeeId&&a.costGroup==='processing')&&!ledger.accruals.some(a=>a.payeeId===event.payeeId&&a.costGroup==='wages'&&financeBusinessDate(a.acceptedAt).slice(0,7)===event.month&&financeBusinessDate(a.acceptedAt)<=day))throw Error('Подрядная зашивка оплачивается по принятым нарядам, не через штатный аванс');
 if(trainingPayrollClosureStatus(closed,ledger,event.month,day,actor).status!=='open'||closed.months.some(c=>c.month===event.month))throw Error('Расчётный месяц уже закрыт');
 trainingAdvanceCreditOverview({credits:next,settlement:ledger,month:event.month,asOf:day},actor);
 return next;
}


export function newTrainingPayrollAccount(){
 return {version:1,kind:'trainingPayrollAccount',trainingOnly:true,canAffectRealFinance:false,revision:0,settlement:newTrainingSettlement(),credits:newTrainingAdvanceCredits(),closures:newTrainingPayrollClosures()};
}
export function restoreTrainingPayrollAccount(raw,actor){
 payrollOwner(actor);
 if(raw?.version!==1||raw.kind!=='trainingPayrollAccount'||raw.trainingOnly!==true||raw.canAffectRealFinance!==false)throw Error('Учебный счёт повреждён');
 const settlement=restoreTrainingSettlement(raw.settlement,actor),credits=restoreTrainingAdvanceCredits(raw.credits,actor),closures=restoreTrainingPayrollClosures(raw.closures,actor);
 if(raw.revision!==settlement.revision+credits.revision+closures.revision)throw Error('Учебный счёт повреждён');
 for(const month of new Set(credits.events.map(e=>e.month))){
  const v=trainingAdvanceCreditOverview({credits,settlement,month,asOf:'9998-12-31'},actor);
  if(!v.trainingOnly)throw Error('Ошибка сверки авансов');
 }
 return {...newTrainingPayrollAccount(),revision:raw.revision,settlement,credits,closures};
}
export function trainingPayrollAccountMonth(raw,actor,month,asOf){
 const a=restoreTrainingPayrollAccount(raw,actor),v=trainingAdvanceCreditOverview({credits:a.credits,settlement:a.settlement,month,asOf},actor),closure=trainingPayrollClosureStatus(a.closures,a.settlement,month,asOf,actor);
 const payees=v.payees.map(p=>({...p,approvedRemainingKop:closure.status==='closed'?p.remainingKop:null}));
 return {...v,revision:a.revision,closureStatus:closure.status,approvedRemainingKop:closure.status==='closed'?v.remainingKop:null,payees};
}
export function changeTrainingPayrollAccount(raw,{expectedRevision,action,event},actor){
 const a=restoreTrainingPayrollAccount(raw,actor);
 if(a.revision!==expectedRevision)throw Error('Счёт изменился. Обновите данные');
 if(action==='accrue'){
  a.settlement=mergeTrainingAccruals(a.settlement,event,actor);
 }else if(action==='advanceCredit'){
  if(!event||a.settlement.payments.some(p=>p.payeeId===event.payeeId&&p.paidAt>event.paidAt))throw Error('Сначала сверните более поздние выплаты');
  a.credits=recordTrainingAdvanceCredit(a.credits,a.settlement,a.closures,{expectedRevision:a.credits.revision,expectedSettlementRevision:a.settlement.revision,expectedClosureRevision:a.closures.revision,event},actor);
 }else if(action==='close'){
  a.closures=closeTrainingPayrollMonth(a.closures,a.settlement,{expectedRevision:a.closures.revision,expectedSettlementRevision:a.settlement.revision,event},actor);
  const v=trainingAdvanceCreditOverview({credits:a.credits,settlement:a.settlement,month:event.month,asOf:financeBusinessDate(event.at)},actor);
  if(v.payees.some(p=>p.unappliedAdvanceKop===null||p.unappliedAdvanceKop>0))throw Error('Сначала сверните незачтённые авансы');
 }else if(action==='monthlyPayment'||action==='operationPayment'){
  if(!event||!stamp(event.paidAt)||!amount(event.amountKop))throw Error('Проверьте выплату');
  const source=action==='operationPayment'?a.settlement.accruals.find(p=>settlementKey(p)===settlementKey(event)):null;
  if(action==='operationPayment'&&!source)throw Error('Нет основания выплаты');
  const month=action==='monthlyPayment'?event.month:financeBusinessDate(source.acceptedAt).slice(0,7);
  const day=financeBusinessDate(event.paidAt);
  // Use the entire current archive to stop a backdated payment from consuming already spent money.
  if(a.settlement.payments.some(p=>p.payeeId===event.payeeId&&p.paidAt>event.paidAt)||a.credits.events.some(p=>p.payeeId===event.payeeId&&p.paidAt>event.paidAt))throw Error('Сначала сверните более поздние выплаты');
  if(action==='monthlyPayment'||source.costGroup==='wages'){
   const v=trainingAdvanceCreditOverview({credits:a.credits,settlement:a.settlement,month,asOf:day},actor),p=v.payees.find(p=>p.payeeId===event.payeeId);
   if(p?.remainingKop==null||event.amountKop>p.remainingKop)throw Error('Выплата превышает остаток с учётом аванса');
   if(action==='operationPayment'&&a.credits.revision){
    const row=trainingPayrollAccountSettlement(a,actor).summary.rows.find(r=>settlementKey(r)===settlementKey(event));
    if(row?.remainingKop==null||event.amountKop>row.remainingKop)throw Error('Выплата превышает остаток наряда с учётом аванса');
   }
   if(action==='operationPayment'&&trainingPayrollClosureStatus(a.closures,a.settlement,month,day,actor).status==='requiresReview')throw Error('Месяц требует сверки');
  }
  a.settlement=action==='monthlyPayment'?postTrainingMonthlyPayment(a.settlement,a.closures,{expectedRevision:a.settlement.revision,expectedClosureRevision:a.closures.revision,event},actor):postTrainingSettlementPayment(a.settlement,{expectedRevision:a.settlement.revision,payment:event},actor);
 }else throw Error('Неизвестная операция');
 a.revision=a.settlement.revision+a.credits.revision+a.closures.revision;
 return restoreTrainingPayrollAccount(a,actor);
}


export function composeTrainingPayrollAccount({settlement,closures,credits},actor){
 const s=restoreTrainingSettlement(settlement??newTrainingSettlement(),actor),c=restoreTrainingPayrollClosures(closures??newTrainingPayrollClosures(),actor),a=restoreTrainingAdvanceCredits(credits??newTrainingAdvanceCredits(),actor);
 return restoreTrainingPayrollAccount({...newTrainingPayrollAccount(),settlement:s,closures:c,credits:a,revision:s.revision+c.revision+a.revision},actor);
}
export function trainingAdvanceCreditStorageKey(ownerId){
 if(!id(ownerId))throw Error('Учебный счёт недоступен');
 return 'kd-v2-training-advance-credits:'+ownerId;
}


// Read projections: virtual credit allocation never creates another cash event.
function applyAdvanceToRows(rows,events){
 const remaining=new Map(),key=(payeeId,month)=>JSON.stringify([payeeId,month]);
 for(const e of events){const k=key(e.payeeId,e.month);remaining.set(k,sum(remaining.get(k)??0,e.amountKop))}
 const out=rows.map(r=>({...r,advanceAppliedKop:0})),sorted=[...out].sort((a,b)=>a.acceptedAt.localeCompare(b.acceptedAt)||settlementKey(a).localeCompare(settlementKey(b)));
 for(const r of sorted){
  if(r.costGroup!=='wages'||r.remainingKop===null)continue;
  const k=key(r.payeeId,financeBusinessDate(r.acceptedAt).slice(0,7)),n=Math.min(r.remainingKop,remaining.get(k)??0);
  r.remainingKop-=n;r.advanceAppliedKop=n;remaining.set(k,(remaining.get(k)??0)-n);
 }
 return out;
}
export function trainingPayrollAccountSettlement(raw,actor){
 const account=restoreTrainingPayrollAccount(raw,actor),base=trainingSettlementPayees(account.settlement,actor),events=account.credits.events;
 if(!events.length)return {...base,accountRevision:account.revision,hasAdvanceCredits:false};
 const adjusted=applyAdvanceToRows(base.summary.rows,events),groups=new Map();
 for(const g of base.groups)groups.set(JSON.stringify([g.payeeId,g.costGroup]),{...g,rows:adjusted.filter(r=>r.payeeId===g.payeeId&&r.costGroup===g.costGroup),advanceCreditKop:0,unappliedAdvanceKop:0});
 for(const e of events){
  const k=JSON.stringify([e.payeeId,'wages']),g=groups.get(k)??{payeeId:e.payeeId,costGroup:'wages',rows:[],knownAccruedKop:0,paidKop:0,knownRemainingKop:0,unknownCount:0,advanceCreditKop:0,unappliedAdvanceKop:0};
  g.advanceCreditKop=sum(g.advanceCreditKop,e.amountKop);g.paidKop=sum(g.paidKop,e.amountKop);groups.set(k,g);
 }
 for(const g of groups.values()){
  g.knownRemainingKop=g.rows.filter(r=>r.remainingKop!==null).reduce((n,r)=>sum(n,r.remainingKop),0);
  const applied=g.rows.reduce((n,r)=>sum(n,r.advanceAppliedKop),0);
  g.unappliedAdvanceKop=g.unknownCount&&g.advanceCreditKop?null:g.advanceCreditKop-applied;
  g.totalAccruedKop=g.unknownCount?null:g.knownAccruedKop;g.totalRemainingKop=g.unknownCount?null:g.knownRemainingKop;
 }
 const list=[...groups.values()],creditCash=events.reduce((n,e)=>sum(n,e.amountKop),0),knownRemainingKop=list.reduce((n,g)=>sum(n,g.knownRemainingKop),0);
 const paymentHistory=[...base.paymentHistory,...events.map(e=>({id:'credit:'+e.id,payeeId:e.payeeId,costGroup:'wages',month:e.month,kind:'advanceCredit',paidAt:e.paidAt,amountKop:e.amountKop,allocations:[]}))].sort((a,b)=>a.paidAt.localeCompare(b.paidAt)||a.id.localeCompare(b.id));
 return {...base,accountRevision:account.revision,hasAdvanceCredits:true,groups:list,paymentHistory,summary:{...base.summary,rows:adjusted,paidKop:sum(base.summary.paidKop,creditCash),knownRemainingKop,totalRemainingKop:base.summary.unknownCount?null:knownRemainingKop,unappliedAdvanceKop:list.some(g=>g.unappliedAdvanceKop===null)?null:list.reduce((n,g)=>sum(n,g.unappliedAdvanceKop),0)}};
}
export function trainingPayrollAccountOwnerMonth(raw,actor,month,asOf){
 const a=restoreTrainingPayrollAccount(raw,actor),base=trainingPayrollMonth(a.settlement,actor,month,asOf),v=trainingPayrollAccountMonth(a,actor,month,asOf);
 return {...base,...v,unknownCount:v.payees.reduce((n,g)=>sum(n,g.unknownCount),0),monthClosed:v.closureStatus==='closed'};
}
export function trainingPayrollAccountCalendar(raw,plans,actor,month,asOf){
 const a=restoreTrainingPayrollAccount(raw,actor),base=trainingPayrollCalendar({plans,settlement:a.settlement,closures:a.closures,month,asOf},actor);
 if(!a.credits.revision)return {...base,accountRevision:a.revision,creditRevision:0,hasAdvanceCredits:false};
 return {...base,accountRevision:a.revision,creditRevision:a.credits.revision,hasAdvanceCredits:true,entries:base.entries.map(entry=>{
  const v=trainingPayrollAccountMonth(a,actor,entry.workMonth,asOf),payees=new Map(entry.payees.map(p=>[p.payeeId,{...p}]));
  for(const g of v.payees){
   const p=payees.get(g.payeeId)??{payeeId:g.payeeId,advanceTargetKop:null,planRevisionId:null};
   payees.set(g.payeeId,{...p,knownAccruedKop:g.knownAccruedKop,totalAccruedKop:g.totalAccruedKop,paidForMonthKop:g.paidForMonthKop,remainingAcceptedKop:g.remainingKop,advanceCreditKop:g.advanceCreditKop,unappliedAdvanceKop:g.unappliedAdvanceKop,unknownAccrualCount:g.unknownCount,finalApprovedKop:entry.kind==='final'&&v.closureStatus==='closed'?g.approvedRemainingKop:null});
  }
  const rows=[...payees.values()],known=rows.filter(p=>p.remainingAcceptedKop!==null);
  return {...entry,payees:rows,knownRemainingAcceptedKop:known.length?known.reduce((n,p)=>sum(n,p.remainingAcceptedKop),0):null,unknownRemainingCount:rows.length-known.length,approvedDueKop:entry.kind==='final'&&v.closureStatus==='closed'?v.approvedRemainingKop:null,unappliedAdvanceKop:v.unappliedAdvanceKop};
 })};
}
export function trainingPersonalAccountSettlement(raw,owner,trainingActor){
 const a=restoreTrainingPayrollAccount(raw,owner),base=trainingPersonalSettlement(a.settlement,owner,trainingActor);
 if(trainingActor.role==='contractor')return base;
 if(trainingActor.role==='sheather'){
  const view=trainingPayrollAccountSettlement(a,owner),g=view.groups.find(g=>g.payeeId===trainingActor.id&&g.costGroup==='wages');
  const groups=view.groups.filter(x=>x.payeeId===trainingActor.id&&['wages','processing'].includes(x.costGroup));
  const total=k=>groups.some(x=>x[k]===null)?null:groups.reduce((n,x)=>sum(n,x[k]??0),0);
  return {...base,rows:groups.flatMap(x=>x.rows).map(r=>pickFields(r,['instanceId','operationId','acceptedAt','amountKop','paidKop','remainingKop','advanceAppliedKop'])),paidKop:total('paidKop'),totalAccruedKop:total('totalAccruedKop'),totalRemainingKop:total('totalRemainingKop'),unappliedAdvanceKop:g?g.unappliedAdvanceKop:0,paymentHistory:view.paymentHistory.filter(x=>x.payeeId===trainingActor.id&&['wages','processing'].includes(x.costGroup)).map(({payeeId,costGroup,...entry})=>entry)};
 }
 if(!a.credits.events.some(e=>e.payeeId===trainingActor.id))return base;
 const view=trainingPayrollAccountSettlement(a,owner),g=view.groups.find(g=>g.payeeId===trainingActor.id&&g.costGroup==='wages');
 return {...base,rows:g.rows.map(r=>pickFields(r,['instanceId','operationId','acceptedAt','amountKop','paidKop','remainingKop','advanceAppliedKop'])),paidKop:g.paidKop,totalAccruedKop:g.totalAccruedKop,totalRemainingKop:g.totalRemainingKop,unappliedAdvanceKop:g.unappliedAdvanceKop,paymentHistory:view.paymentHistory.filter(p=>p.payeeId===trainingActor.id&&p.costGroup==='wages').map(({payeeId,costGroup,...p})=>p)};
}
export function trainingPersonalAccountMonth(raw,plans,owner,trainingActor,month,asOf){
 const a=restoreTrainingPayrollAccount(raw,owner),base=trainingPersonalPayrollMonth(a.settlement,owner,trainingActor,month,asOf,a.closures,plans);
 const events=a.credits.events.filter(e=>e.payeeId===trainingActor.id&&e.month===month&&financeBusinessDate(e.paidAt)<=asOf);
 if(!events.length)return base;
 const v=trainingPayrollAccountMonth(a,owner,month,asOf),g=v.payees.find(p=>p.payeeId===trainingActor.id),cash=events.reduce((n,e)=>sum(n,e.amountKop),0);
 const rows=applyAdvanceToRows(base.rows.map(r=>({...r,payeeId:trainingActor.id,costGroup:'wages'})),events).map(({payeeId,costGroup,...r})=>r);
 return {...base,rows,totalAccruedKop:g.totalAccruedKop,knownAccruedKop:g.knownAccruedKop,paidForMonthKop:g.paidForMonthKop,remainingKop:g.remainingKop,unappliedAdvanceKop:g.unappliedAdvanceKop,advanceCreditKop:g.advanceCreditKop,finalPlanKop:g.approvedRemainingKop,cashPaidInMonthKop:base.cashPaidInMonthKop===null?null:sum(base.cashPaidInMonthKop,cash)};
}


// Period report, read-only. Independent synthetic scenarios must never be added together.
export function trainingFinancePeriodSources({journal,account},actor,period,asOf){
 payrollOwner(actor);
 const {from,to}=financePeriod(period);
 if(!date(asOf))throw Error('Проверьте дату отчёта');
 const a=restoreTrainingPayrollAccount(account,actor),cash=journal===null?null:restoreTrainingFinance(journal),months=new Map();
 const within=d=>d>=from&&d<=to&&d<=asOf;
 const empty=()=>({receiptsKop:0,refundsKop:0,cashExpensesKop:0,expenseReturnsKop:0,materialExpensesKop:0,wagesAccruedKop:0,wagesPaidKop:0,installationAccruedKop:0,installationPaidKop:0,unknownWages:0,unknownInstallation:0,processingAccruedKop:0,processingPaidKop:0,unknownProcessing:0});
 const total=empty(),get=d=>{const month=d.slice(0,7);if(!months.has(month))months.set(month,empty());return months.get(month)};
 const add=(d,k,n)=>{if(!within(d))return;const m=get(d);total[k]=sum(total[k],n);m[k]=sum(m[k],n)};
 if(cash)for(const e of cash.events){
  const k={receipt:'receiptsKop',refund:'refundsKop',expense:'cashExpensesKop',expenseReturn:'expenseReturnsKop'}[e.action];
  add(e.occurredDate,k,e.amountKop);
  if(e.category==='materials')add(e.occurredDate,'materialExpensesKop',e.action==='expenseReturn'?-e.amountKop:e.amountKop);
 }
 for(const e of a.settlement.accruals){
  const d=financeBusinessDate(e.acceptedAt),group=e.costGroup;
  if(e.amountKop===null)add(d,group==='wages'?'unknownWages':group==='processing'?'unknownProcessing':'unknownInstallation',1);
  else add(d,group+'AccruedKop',e.amountKop);
 }
 for(const e of trainingPayrollAccountSettlement(a,actor).paymentHistory)add(financeBusinessDate(e.paidAt),e.costGroup+'PaidKop',e.amountKop);
 const futureOnly=from>asOf;
 const format=m=>({cashJournal:cash&&!futureOnly?{netReceiptsKop:sum(m.receiptsKop,-m.refundsKop),netExpensesKop:sum(m.cashExpensesKop,-m.expenseReturnsKop),netMaterialExpensesKop:m.materialExpensesKop,cashFlowKop:sum(sum(m.receiptsKop,-m.refundsKop),-sum(m.cashExpensesKop,-m.expenseReturnsKop))}:null,
  payroll:futureOnly?null:{knownWagesAccruedKop:m.wagesAccruedKop,wagesAccruedKop:m.unknownWages?null:m.wagesAccruedKop,wagesPaidKop:m.wagesPaidKop,knownInstallationAccruedKop:m.installationAccruedKop,installationAccruedKop:m.unknownInstallation?null:m.installationAccruedKop,installationPaidKop:m.installationPaidKop,unknownWages:m.unknownWages,unknownInstallation:m.unknownInstallation,knownProcessingAccruedKop:m.processingAccruedKop,processingAccruedKop:m.unknownProcessing?null:m.processingAccruedKop,processingPaidKop:m.processingPaidKop,unknownProcessing:m.unknownProcessing}});
 return {trainingOnly:true,canAffectRealFinance:false,from,to,asOf,actualThrough:futureOnly?null:(to<asOf?to:asOf),...format(total),months:[...months].sort(([x],[y])=>x.localeCompare(y)).map(([month,m])=>({month,...format(m)})),confirmedRevenueKop:null,actualCostKop:null,profitKop:null};
}
