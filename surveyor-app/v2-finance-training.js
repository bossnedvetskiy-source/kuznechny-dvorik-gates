import {normalizePaymentPlan} from './v2-order-draft.js';
// Draft orders have no approved receivables, cash events or recognized revenue.
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9:_-]{1,160}$/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const amount=v=>Number.isSafeInteger(v)&&v>0;
const businessDateFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Yekaterinburg',year:'numeric',month:'2-digit',day:'2-digit'});
export function financeBusinessDate(at){if(!stamp(at))throw Error('Проверьте дату');const parts=Object.fromEntries(businessDateFormatter.formatToParts(new Date(at)).map(p=>[p.type,p.value]));return parts.year+'-'+parts.month+'-'+parts.day}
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
