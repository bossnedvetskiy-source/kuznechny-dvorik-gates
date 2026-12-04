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

// Pure synthetic projection, independent of the legacy manual movement ledger.
// Caller supplies unique, confirmed receipt/accepted consumption line references in a single agreed unit.
// Missing baseline or unknown consumption never becomes zero. This does not authorize purchasing or real posting.
export function approximateMaterialBalance({materialId,events,demand},actor){
 if(actor?.role!=='owner'||typeof actor.id!=='string'||!actor.id)throw Error('Материалы недоступны');
 const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
 const qty=v=>Number.isSafeInteger(v)&&v>=0;
 const signed=v=>{if(!Number.isSafeInteger(v))throw Error('Количество вне допустимого диапазона');return v};
 const at=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
 if(!id(materialId)||!Array.isArray(events)||events.length>500||!(demand===null||qty(demand)))throw Error('Проверьте исходные данные');
 const ids=new Set(),sources=new Set();let balance=null,lastCount=null,purchased=0,consumed=0,unknown=0,previous='';
 for(const e of events){
  if(!e||!id(e.id)||ids.has(e.id)||e.materialId!==materialId||!at(e.at)||e.at<previous||!['count','purchase','consumption'].includes(e.kind)||!(qty(e.quantity)||e.kind==='consumption'&&e.quantity===null))throw Error('Проверьте запись материалов');
  ids.add(e.id);previous=e.at;
  if(e.kind==='count'){
   if(typeof e.reason!=='string'||!e.reason.trim()||e.reason.length>250)throw Error('Укажите основание сверки');
   balance=e.quantity;lastCount=e.at;unknown=0;continue;
  }
  if(!id(e.sourceId)||sources.has(e.kind+':'+e.sourceId)||e.quantity===0)throw Error('Повтор или неверное основание');
  sources.add(e.kind+':'+e.sourceId);
  if(e.kind==='purchase'){purchased=signed(purchased+e.quantity);if(balance!==null)balance=signed(balance+e.quantity)}
  else if(e.quantity===null){unknown++;balance=null}
  else{consumed=signed(consumed+e.quantity);if(balance!==null)balance=signed(balance-e.quantity)}
 }
 return {materialId,estimatedBalance:balance,lastCount,purchased,knownConsumption:consumed,unknownSinceCount:unknown,demand,shortage:balance===null||balance<0||demand===null?null:Math.max(0,demand-balance),needsReconciliation:balance!==null&&balance<0,trainingOnly:true,canAffectRealStock:false,canPurchase:false};
}

// Separate input-only training journal. Production consumption is not connected.
export function validateTrainingMaterialInputs(raw,actor){
 if(raw?.version!==1||raw.kind!=='trainingMaterialsInputs'||raw.canAffectRealStock!==false||!Array.isArray(raw.events)||raw.revision!==raw.events.length||raw.events.length>500||raw.events.some(e=>!e||e.materialId!=='training-bar'||!['count','purchase'].includes(e.kind)||Object.keys(e).some(k=>!['id','materialId','kind','quantity','reason','sourceId','at'].includes(k))||e.kind==='count'&&e.sourceId!==undefined||e.kind==='purchase'&&e.reason!==undefined))throw Error('Учебные материалы повреждены');
 approximateMaterialBalance({materialId:'training-bar',events:raw.events,demand:null},actor);
 return {version:1,kind:'trainingMaterialsInputs',canAffectRealStock:false,revision:raw.events.length,events:raw.events.map(e=>({...e}))};
}
export function appendTrainingMaterialInput(raw,{expectedRevision,event},actor){
 if(raw?.version!==1||raw.kind!=='trainingMaterialsInputs'||raw.canAffectRealStock!==false||!Array.isArray(raw.events)||raw.revision!==raw.events.length||expectedRevision!==raw.revision)throw Error('Материалы изменились. Обновите данные');
 if(!event||!['count','purchase'].includes(event.kind)||Object.keys(event).some(k=>!['id','materialId','kind','quantity','reason','sourceId','at'].includes(k))||event.kind==='count'&&event.sourceId!==undefined||event.kind==='purchase'&&event.reason!==undefined)throw Error('Недопустимый учебный ввод');
 const events=[...raw.events,{...event}];
 validateTrainingMaterialInputs({...raw,events,revision:events.length},actor);
 return {...raw,events,revision:events.length};
}


// Fixed synthetic sheet-order lifecycle. No actual order or supplier API is reachable.
export function trainingSheetLifecycle(raw,actor){
 if(actor?.role!=='owner'||typeof actor.id!=='string'||!actor.id)throw Error('Учебные закупки недоступны');
 if(raw?.version!==1||raw.kind!=='trainingSheetLifecycle'||raw.trainingOnly!==true||raw.canPurchase!==false||!Array.isArray(raw.events)||raw.events.length>500||raw.revision!==raw.events.length)throw Error('Учебные закупки повреждены');
 const specs={
  'training-profile':[{material:'profileSheet',color:'Учебный RAL 7024',lengthMm:2000,widthMm:1150,quantity:12},{material:'profileSheet',color:'Учебный RAL 7024',lengthMm:2000,widthMm:1150,quantity:14},{material:'profileSheet',color:'Учебный RAL 6005',lengthMm:2000,widthMm:1150,quantity:14}],
  'training-poly':[{material:'polycarbonate',color:'Учебный прозрачный',lengthMm:6000,widthMm:2100,quantity:4},{material:'polycarbonate',color:'Учебный прозрачный',lengthMm:6000,widthMm:2100,quantity:3}]
 };
 const rows=Object.entries(specs).map(([id,versions],i)=>({id,orderNumber:'УЧ-00'+(i+1),address:'Учебный объект '+(i+1),configurationRevision:1,reviewedRevision:null,ordered:0,received:0,spec:{...versions[0]},purchasedSpec:null,estimateUnitKop:null,estimateRevision:null,batches:[]}));
 const ids=new Set(),allowed=['id','lineId','action','configurationRevision','quantity','unitKop','totalKop','batchId','reason'];
 const positive=n=>Number.isSafeInteger(n)&&n>0;
 const money=n=>Number.isSafeInteger(n)&&n>=0;
 const checked=n=>{if(!money(n))throw Error('Сумма вне допустимого диапазона');return n};
 const compatible=(a,b)=>a.material===b.material&&a.color===b.color&&a.lengthMm===b.lengthMm&&a.widthMm===b.widthMm;
 const total=(batches,k)=>batches.some(b=>b[k]===null)?null:batches.reduce((n,b)=>checked(n+b[k]),0);
 for(const e of raw.events){
  if(!e||Object.keys(e).some(k=>!allowed.includes(k))||typeof e.id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(e.id)||ids.has(e.id)||!positive(e.configurationRevision))throw Error('Недопустимое или повторное движение');
  const row=rows.find(r=>r.id===e.lineId);
  if(!row)throw Error('Только фиксированные учебные позиции');
  const q=e.quantity,pricing=['estimate','actualCost'].includes(e.action);
  if(!pricing&&['unitKop','totalKop','batchId','reason'].some(k=>e[k]!==undefined))throw Error('Лишние параметры движения');
  if(pricing&&q!==undefined)throw Error('Количество закупки не изменяется ценой');
  if(e.action==='revise'){
   if(q!==undefined||e.configurationRevision!==row.configurationRevision+1||!specs[row.id][e.configurationRevision-1])throw Error('Недоступная версия комплектации');
   row.configurationRevision=e.configurationRevision;row.spec={...specs[row.id][row.configurationRevision-1]};row.estimateUnitKop=null;row.estimateRevision=null;
  }else{
   if(e.configurationRevision!==row.configurationRevision)throw Error('Комплектация изменилась');
   if(e.action==='estimate'){
    if(!money(e.unitKop)||['totalKop','batchId','reason'].some(k=>e[k]!==undefined)||row.estimateRevision===row.configurationRevision||row.batches.some(b=>b.configurationRevision===row.configurationRevision))throw Error('Расчётная цена зафиксирована или недопустима');
    checked(e.unitKop*row.spec.quantity);row.estimateUnitKop=e.unitKop;row.estimateRevision=row.configurationRevision;
   }else if(e.action==='actualCost'){
    const batch=row.batches.find(b=>b.id===e.batchId);
    if(!batch||!money(e.totalKop)||e.unitKop!==undefined||typeof e.reason!=='string'||!e.reason.trim()||e.reason.length>250)throw Error('Укажите сумму и основание фактической цены заказанной партии');
    batch.actualTotalKop=e.totalKop;batch.costHistory.push({eventId:e.id,totalKop:e.totalKop,reason:e.reason.trim()});
    total(row.batches,'actualTotalKop');
   }else if(e.action==='review'){
    if(q!==undefined||row.reviewedRevision===row.configurationRevision||row.ordered>row.spec.quantity||row.purchasedSpec&&!compatible(row.purchasedSpec,row.spec))throw Error('Требуется ручная сверка прежней закупки');
    row.reviewedRevision=row.configurationRevision;
   }else if(e.action==='order'){
    if(row.reviewedRevision!==row.configurationRevision||!positive(q)||q>row.spec.quantity-row.ordered)throw Error('Сначала сверка комплектации; количество превышает потребность');
    row.ordered+=q;row.purchasedSpec={...row.spec};
    row.batches.push({id:e.id,configurationRevision:row.configurationRevision,quantity:q,spec:{...row.spec},estimatedUnitKop:row.estimateUnitKop,estimatedTotalKop:row.estimateUnitKop===null?null:checked(q*row.estimateUnitKop),actualTotalKop:null,costHistory:[]});
    total(row.batches,'estimatedTotalKop');
   }else if(e.action==='receive'){
    if(!positive(q)||q>row.ordered-row.received)throw Error('Приход превышает заказанное количество');
    row.received+=q;
   }else throw Error('Недопустимое движение');
  }
  ids.add(e.id);
 }
 return {version:1,kind:'trainingSheetLifecycle',trainingOnly:true,canPurchase:false,revision:raw.revision,events:raw.events.map(e=>({...e})),rows:rows.map(r=>{
  const plannedOrderedKop=r.ordered?total(r.batches,'estimatedTotalKop'):null,actualOrderedKop=r.ordered?total(r.batches,'actualTotalKop'):null;
  const knownActualKop=r.batches.reduce((n,b)=>checked(n+(b.actualTotalKop??0)),0);
  const knownPlannedKop=r.batches.reduce((n,b)=>checked(n+(b.estimatedTotalKop??0)),0);
  const unreconciled=r.reviewedRevision!==r.configurationRevision;
  return {...r,estimatedCurrentNeedKop:r.estimateUnitKop===null?null:checked(r.spec.quantity*r.estimateUnitKop),plannedOrderedKop,actualOrderedKop,knownActualKop,knownPlannedKop,unknownActualBatches:r.batches.filter(b=>b.actualTotalKop===null).length,varianceOrderedKop:plannedOrderedKop===null||actualOrderedKop===null?null:actualOrderedKop-plannedOrderedKop,canPostActualCost:false,remainingToReceive:r.ordered-r.received,remainingToOrder:unreconciled?null:r.spec.quantity-r.ordered,status:unreconciled?(r.reviewedRevision===null&&r.configurationRevision===1?'draft':'needsReview'):r.received===r.spec.quantity?'received':r.received>0?'partiallyReceived':r.ordered>0?'ordered':'ready'};
 })};
}
export function appendTrainingSheetLifecycle(raw,{expectedRevision,event},actor){
 const old=trainingSheetLifecycle(raw,actor);
 if(old.revision!==expectedRevision)throw Error('Учебные закупки изменились. Обновите данные');
 return trainingSheetLifecycle({...old,revision:old.revision+1,events:[...old.events,event]},actor);
}
