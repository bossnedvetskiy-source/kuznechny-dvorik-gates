import {normalizeSalesDraft,salesContactState} from './v2-sales-draft.js';
import {financeBusinessDate} from './v2-business-date.js';
// Read-only local draft projections. Never infer real debt, delivery or approved production.
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9:_-]{1,160}$/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const priority={overdueContact:0,today:1,clarify:2,unscheduled:3};
const check=(ok)=>{if(!ok)throw Error('Некорректный источник')};
const rowKey=(source,type,recordId,rowId=null)=>[source,type,recordId,...(rowId===null?[]:[rowId])].map(encodeURIComponent).join(':');
export function buildOwnerAgenda({actor,asOf,leads,fulfillment,production,finance}){
 if(actor?.role!=='owner'||!id(actor.id))throw Error('Раздел недоступен');
 const today=financeBusinessDate(asOf),tasks=[],sources={};
 function block(name,rows,project){
  const local=[],seen=new Set();
  const push=(type,recordId,group,dueDate,label,detail,rowId=null)=>{
   check(id(recordId)&&(rowId===null||id(rowId))&&Object.hasOwn(priority,group)&&(dueDate===null||date(dueDate)));
   const key=rowKey(name,type,recordId,rowId);
   check(!seen.has(key));seen.add(key);
   local.push({key,source:name,type,recordId,rowId,group,dueDate,label,detail,preliminary:true});
  };
  try{
   check(Array.isArray(rows));
   const records=new Set();
   for(const row of rows){
    const recordId=name==='sales'?row?.id:row?.orderId;
    check(id(recordId)&&!records.has(recordId));records.add(recordId);project(row,push);
   }
   sources[name]={status:'available',taskCount:local.length,recordCount:rows.length};
   tasks.push(...local);
  }catch{sources[name]={status:'unavailable',taskCount:null,recordCount:null}}
 }
 block('sales',leads,(raw,push)=>{
  const l=normalizeSalesDraft(raw),state=salesContactState(l,today);
  if(state==='closed'||state==='planned')return;
  if(state==='overdue'||state==='today')push('contact',l.id,state==='overdue'?'overdueContact':'today',l.nextContactDate,'Связаться с клиентом',l.nextAction);
  else if(state==='unscheduled')push('contact',l.id,'unscheduled',null,'Назначить следующий контакт','Дата и действие не указаны');
 });
 block('fulfillment',fulfillment,(r,push)=>{
  check(['draft','notPlanned','outdated'].includes(r.status)&&r.canConfirmHandover===false&&r.actualAt===null);
  const p=r.plan;
  check(r.status==='notPlanned'?p===null:!!p&&['pickup','delivery','installation'].includes(p.mode)&&(p.date===null||date(p.date))&&typeof p.responsible==='string');
  if(r.status==='outdated'){push('plan',r.orderId,'clarify',null,'Обновить план выдачи','Комплектация изменилась');return}
  if(!p){push('plan',r.orderId,'unscheduled',null,'Назначить предварительную выдачу','План ещё не создан');return}
  if(p.date!==null&&p.date<today)push('plan',r.orderId,'clarify',p.date,'Уточнить прошедшую дату выдачи','Предварительный план, факт выдачи не подтверждён'+(!p.responsible.trim()?'; ответственный не указан':''));
  else if(p.date===today)push('plan',r.orderId,'today',p.date,'Уточнить выдачу на сегодня','Предварительный план'+(!p.responsible.trim()?'; ответственный не указан':''));
  else if(p.date===null||!p.responsible.trim())push('plan',r.orderId,'unscheduled',p.date,'Дополнить план выдачи',[p.date===null?'Дата не указана':'',!p.responsible.trim()?'Ответственный не указан':''].filter(Boolean).join('; '));
 });
 block('production',production,(r,push)=>{
  check(r.status==='blocked'&&r.canReleaseProduction===false);
  push('release',r.orderId,'clarify',null,'Проверить допуск в производство','Нет проверенного договора и технического допуска. Это не просрочка производства.');
 });
 block('finance',finance,(r,push)=>{
  check(r.status==='draft'&&r.canPostPayment===false&&r.debtKop===null&&r.overdueKop===null&&!r.error&&Array.isArray(r.plannedPayments));
  const rows=new Set();
  for(const p of r.plannedPayments){
   check(id(p?.id)&&!rows.has(p.id)&&(p.dueDate===null||date(p.dueDate)));rows.add(p.id);
   const expected=p.dueDate===null?'unscheduled':p.dueDate<today?'pastPlanDate':p.dueDate===today?'today':'planned';
   check(p.scheduleState===expected);
   if(expected==='pastPlanDate'||expected==='today')push('paymentPlan',r.orderId,expected==='today'?'today':'clarify',p.dueDate,'Уточнить предварительный платёж','Это плановая дата, не подтверждённая задолженность',p.id);
   else if(expected==='unscheduled')push('paymentPlan',r.orderId,'unscheduled',null,'Указать дату платежа','Черновой график',p.id);
  }
 });
 tasks.sort((a,b)=>priority[a.group]-priority[b.group]||(a.dueDate??'9999-12-31').localeCompare(b.dueDate??'9999-12-31')||a.key.localeCompare(b.key));
 const complete=Object.values(sources).every(s=>s.status==='available');
 return {version:1,localOnly:true,asOf,today,sources,tasks,complete,totalTasks:complete?tasks.length:null,knownTasks:tasks.length,confirmedDebtKop:null,confirmedRevenueKop:null,profitKop:null};
}
