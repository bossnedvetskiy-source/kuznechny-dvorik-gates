import {basketMaterialQuantities} from './v2-material-quantities.js';
// Read-only demand from current order snapshot. No global SKU inferred from row key.
export function preliminaryOrderDemand(orders,actor){
 if(actor?.role!=='owner'||typeof actor.id!=='string'||!actor.id||!Array.isArray(orders))return [];
 const seen=new Set();
 return orders.map(o=>{
  if(typeof o?.id!=='string'||!o.id||seen.has(o.id)||!Number.isSafeInteger(o.configurationRevision)||o.configurationRevision<1)throw Error('Проверьте версии заказов');
  seen.add(o.id);
  let lines=[],error=null;
  try{lines=basketMaterialQuantities(o.source?.items).lines.map(l=>({itemId:l.id,kind:l.kind,missing:l.missing,rows:l.rows.filter(r=>!r.referenceOnly).map(r=>({rowKey:r.key,label:r.label,unit:r.unit,used:r.used,buy:r.buy,materialId:null})),complete:false}))}catch(e){error=e.message}
  return {orderId:o.id,configurationRevision:o.configurationRevision,status:'preliminary',lines,error,canReserve:false,canPurchase:false,canIssue:false};
 });
}
// Fixed synthetic catalogue; whole bars and loose pieces are different units.
// No actual SKU, price, stock balance or job from the application enters this ledger.
export const TRAINING_MATERIALS=Object.freeze([
 Object.freeze({id:'training-bar',label:'Учебная труба 40×25×2 · хлыст 6000 мм',unit:'шт.',lengthMm:6000}),
 Object.freeze({id:'training-screw',label:'Учебный крепёж',unit:'шт.'})
]);
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const count=v=>Number.isSafeInteger(v)&&v>=0;
function sum(a,b){const n=a+b;if(!count(n))throw Error('Количество вне допустимого диапазона');return n}
const fields=['id','materialId','action','quantity','reference','reason','at'];
function initial(now){
 if(!stamp(now))throw Error('Проверьте дату');
 return {version:1,kind:'trainingStockOnly',createdAt:now,updatedAt:now,revision:0,events:[],materials:TRAINING_MATERIALS.map(m=>({...m,onHand:null,reservations:[],purchases:[]})),canAffectRealStock:false};
}
export function newTrainingStock(now){return initial(now)}
function apply(state,event){
 if(!event||typeof event!=='object'||Array.isArray(event)||Object.keys(event).some(k=>!fields.includes(k))||!validId(event.id)||state.events.some(e=>e.id===event.id)||!stamp(event.at)||event.at<state.updatedAt||state.events.length>=500||!count(event.quantity))throw Error('Проверьте учебное движение');
 const {action,quantity:q,reference:ref}=event,m=state.materials.find(x=>x.id===event.materialId);
 if(!m||!['count','plan','receive','reserve','release','issue','return'].includes(action)||action!=='count'&&q===0)throw Error('Проверьте материал и количество');
 const reason=typeof event.reason==='string'?event.reason.trim():'';
 if(action==='count'&&(!reason||reason.length>250||ref!==undefined)||action!=='count'&&(!validId(ref)||event.reason!==undefined))throw Error('Укажите основание движения');
 const held=()=>m.reservations.reduce((n,r)=>sum(n,r.held),0);
 const reservation=m.reservations.find(r=>r.id===ref),purchase=m.purchases.find(p=>p.id===ref);
 if(!['count','plan'].includes(action)&&m.onHand===null)throw Error('Сначала проведите учебную инвентаризацию');
 switch(action){
 case 'count':
  if(q<held())throw Error('Остаток меньше действующего резерва');m.onHand=q;break;
 case 'plan':
  if(purchase)throw Error('Закупка уже запланирована');m.purchases.push({id:ref,planned:q,received:0});break;
 case 'receive':
  if(!purchase||q>purchase.planned-purchase.received)throw Error('Приход превышает ожидаемую закупку');
  purchase.received=sum(purchase.received,q);m.onHand=sum(m.onHand,q);break;
 case 'reserve':
  if(reservation||q>m.onHand-held())throw Error('Недостаточно свободного остатка или резерв уже создан');
  m.reservations.push({id:ref,held:q,issued:0,returned:0});break;
 case 'release':
  if(!reservation||q>reservation.held)throw Error('Снятие превышает резерв');
  reservation.held-=q;break;
 case 'issue':
  if(!reservation||q>reservation.held||q>m.onHand)throw Error('Выдача превышает резерв или остаток');
  reservation.held-=q;reservation.issued=sum(reservation.issued,q);m.onHand-=q;break;
 case 'return':
  if(!reservation||q>reservation.issued-reservation.returned)throw Error('Возврат превышает выдачу');
  reservation.returned=sum(reservation.returned,q);m.onHand=sum(m.onHand,q);break;
 }
 const outstanding=m.purchases.reduce((n,p)=>sum(n,p.planned-p.received),0);
 if(m.onHand!==null)sum(m.onHand-held(),outstanding);
 const recorded={id:event.id,materialId:m.id,action,quantity:q,at:event.at};
 if(action==='count')recorded.reason=reason;else recorded.reference=ref;
 state.events.push(recorded);state.updatedAt=event.at;state.revision++;
 return state;
}
export function restoreTrainingStock(raw){
 if(raw?.version!==1||raw.kind!=='trainingStockOnly'||raw.canAffectRealStock!==false||!Array.isArray(raw.events)||raw.events.length>500||raw.revision!==raw.events.length)throw Error('Учебный склад повреждён');
 let s=initial(raw.createdAt);
 for(const event of raw.events)s=apply(s,event);
 return s;
}
export function changeTrainingStock(raw,{expectedRevision,event}){
 const s=restoreTrainingStock(raw);
 if(s.revision!==expectedRevision)throw Error('Остаток изменился. Обновите данные');
 return apply(s,event);
}
export function trainingStockSummary(raw){
 return restoreTrainingStock(raw).materials.map(m=>{
  const reserved=m.reservations.reduce((n,r)=>sum(n,r.held),0);
  const incoming=m.purchases.reduce((n,p)=>sum(n,p.planned-p.received),0);
  const free=m.onHand===null?null:m.onHand-reserved;
  return {id:m.id,label:m.label,unit:m.unit,onHand:m.onHand,reserved,free,incoming,forecast:free===null?null:sum(free,incoming),trainingOnly:true};
 });
}
