import {financeBusinessDate} from './v2-finance-training.js';
// Isolated training only. No live order identifiers, customer contact or message transport.
const CASES=Object.freeze(['training-gate-1','training-fence-1']);
const types=Object.freeze(['geometry','coating','hardware','installation','other']);
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9:_-]{1,100}$/.test(v);
const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const required=(v,max)=>{if(typeof v!=='string'||!v.trim()||v.trim().length>max)throw Error('Заполните поле');return v.trim()};
const owner=a=>{if(a?.role!=='owner'||!id(a.id))throw Error('Журнал недоступен')};
export function newTrainingQuality(now){
 if(!stamp(now))throw Error('Проверьте дату');
 return {version:1,kind:'trainingQualityOnly',createdAt:now,updatedAt:now,revision:0,events:[],canAffectRealOrders:false};
}
function apply(s,tickets,reviews,e){
 if(!e||typeof e!=='object'||Array.isArray(e)||!id(e.id)||s.events.some(x=>x.id===e.id)||s.events.length>=500||!stamp(e.at)||e.at<s.updatedAt||!CASES.includes(e.caseId))throw Error('Проверьте учебное событие');
 const allowed={open:['ticketId','category','description'],assign:['ticketId','responsible','dueDate'],resolve:['ticketId','resolution'],reopen:['ticketId','reason'],prepareReview:[],cancelReview:[]};
 if(!Object.hasOwn(allowed,e.action)||Object.keys(e).some(k=>!['id','at','caseId','action',...allowed[e.action]].includes(k)))throw Error('Неизвестное действие');
 const base={id:e.id,at:e.at,caseId:e.caseId,action:e.action};
 if(e.action==='prepareReview'||e.action==='cancelReview'){
  // Both fixed demo cases represent fulfilled jobs. This is not a real eligibility assertion.
  const prev=reviews.get(e.caseId);
  if(e.action==='prepareReview'&&prev==='prepared'||e.action==='cancelReview'&&prev!=='prepared')throw Error('Проверьте состояние черновика отзыва');
  reviews.set(e.caseId,e.action==='prepareReview'?'prepared':'cancelled');
 }else{
  if(!id(e.ticketId))throw Error('Укажите рекламацию');
  base.ticketId=e.ticketId;
  const old=tickets.get(e.ticketId);
  if(e.action==='open'){
   if(old||!types.includes(e.category))throw Error('Проверьте рекламацию');
   base.category=e.category;base.description=required(e.description,500);
   tickets.set(e.ticketId,{id:e.ticketId,caseId:e.caseId,category:base.category,description:base.description,status:'open',responsible:null,dueDate:null,resolution:null,createdAt:e.at,updatedAt:e.at});
  }else{
   if(!old||old.caseId!==e.caseId)throw Error('Рекламация недоступна');
   let next={...old,updatedAt:e.at};
   if(e.action==='assign'){
    if(old.status==='resolved'||!date(e.dueDate)||e.dueDate<financeBusinessDate(e.at))throw Error('Проверьте срок и статус');
    base.responsible=required(e.responsible,120);base.dueDate=e.dueDate;
    next={...next,status:'inProgress',responsible:base.responsible,dueDate:base.dueDate};
   }else if(e.action==='resolve'){
    if(old.status!=='inProgress'||!old.responsible||!old.dueDate)throw Error('Сначала назначьте ответственного');
    base.resolution=required(e.resolution,500);next={...next,status:'resolved',resolution:base.resolution};
   }else if(e.action==='reopen'){
    if(old.status!=='resolved')throw Error('Рекламация ещё не закрыта');
    base.reason=required(e.reason,250);next={...next,status:'open',responsible:null,dueDate:null,resolution:null};
   }
   tickets.set(e.ticketId,next);
  }
 }
 return {...s,events:[...s.events,base],updatedAt:e.at,revision:s.revision+1};
}
function replay(raw){
 if(raw?.version!==1||raw.kind!=='trainingQualityOnly'||raw.canAffectRealOrders!==false||!Array.isArray(raw.events)||raw.events.length>500||raw.revision!==raw.events.length)throw Error('Учебный журнал повреждён');
 let state=newTrainingQuality(raw.createdAt);const tickets=new Map(),reviews=new Map();
 for(const e of raw.events)state=apply(state,tickets,reviews,e);
 if(raw.updatedAt!==state.updatedAt)throw Error('Учебный журнал повреждён');
 return {state,tickets,reviews};
}
export function restoreTrainingQuality(raw,actor){owner(actor);return replay(raw).state}
export function changeTrainingQuality(raw,{actor,expectedRevision,event}){
 owner(actor);const {state,tickets,reviews}=replay(raw);
 if(state.revision!==expectedRevision)throw Error('Журнал изменился. Обновите данные');
 return apply(state,tickets,reviews,event);
}
export function trainingQualitySummary(raw,actor,today){
 owner(actor);if(!date(today))throw Error('Проверьте дату');
 const {tickets,reviews}=replay(raw);
 const list=[...tickets.values()].map(t=>({...t,overdue:t.status!=='resolved'&&t.dueDate!==null&&t.dueDate<today}));
 return {trainingOnly:true,tickets:list,openCount:list.filter(t=>t.status!=='resolved').length,overdueCount:list.filter(t=>t.overdue).length,reviews:CASES.map(caseId=>({caseId,status:reviews.get(caseId)??'notPrepared',canSend:false,text:'Спасибо, что выбрали нас. Если вам удобно, поделитесь своим опытом — нам важна любая обратная связь.'})),canAffectRealOrders:false};
}
