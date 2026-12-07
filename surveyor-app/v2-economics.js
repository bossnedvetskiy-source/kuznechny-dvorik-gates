
import {readBasket} from './v2-basket.js';
import {trainingSheetLifecycle} from './v2-stock-training.js';
import {restoreTrainingSettlement} from './v2-finance-training.js';
import {restoreTrainingRoute,trainingRouteAccrualSnapshots} from './v2-production-training.js';

// Pure calculation contract. Never a permission boundary. Call only in the
// owner workflow; real private records must be authorized by the server.
// Money uses integer kopecks. Null = unknown, not zero.
export const ECONOMICS_VERSION=1;
export const COST_GROUPS=Object.freeze([
 ['materials','Материалы и комплектующие'],['wages','Зарплаты производства'],
 ['processing','Сторонняя обработка и услуги'],['overhead','Распределённые накладные'],
 ['installation','Монтаж'],['delivery','Доставка'],['other','Прочие прямые расходы']
].map(([key,label])=>Object.freeze({key,label})));
const keys=COST_GROUPS.map(g=>g.key);
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const amount=v=>v===null||Number.isSafeInteger(v)&&v>=0;
const revision=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
function sum(values){
 let n=0;for(const v of values){n+=v;if(!Number.isSafeInteger(n))throw Error('Сумма превышает допустимую точность')}
 return n;
}
function normalizePeriod(raw){
 if(raw===undefined)return {revenue:null,costs:Object.fromEntries(keys.map(k=>[k,null])),sourceRevision:null};
 if(!plain(raw)||Object.keys(raw).some(k=>!['revenue','costs','sourceRevision'].includes(k))||!plain(raw.costs)||Object.keys(raw.costs).some(k=>!keys.includes(k)))throw Error('Некорректная структура экономики');
 const revenue=Object.hasOwn(raw,'revenue')?raw.revenue:null;
 const costs=Object.fromEntries(keys.map(k=>[k,Object.hasOwn(raw.costs,k)?raw.costs[k]:null]));
 const sourceRevision=Object.hasOwn(raw,'sourceRevision')?raw.sourceRevision:null;
 if(!amount(revenue)||!Object.values(costs).every(amount)||!(sourceRevision===null||revision(sourceRevision)))throw Error('Некорректные суммы или версия');
 if([revenue,...Object.values(costs)].some(v=>v!==null)&&!sourceRevision)throw Error('Укажите версию источника сумм');
 return {revenue,costs,sourceRevision};
}
function totals(period){
 const missing=keys.filter(k=>period.costs[k]===null),known=Object.values(period.costs).filter(v=>v!==null);
 const knownCost=known.length?sum(known):null,cost=missing.length?null:knownCost;
 const result=cost!==null&&period.revenue!==null?period.revenue-cost:null;
 return {...period,knownCost,cost,result,marginPct:result!==null&&period.revenue>0?result/period.revenue*100:null,missing:[...(period.revenue===null?['revenue']:[]),...missing],complete:result!==null};
}
// Canonical normalized input identity, not a security token. A conservative
// mismatch invalidates the old scenario; presentation-only active side omitted.
function canonical(v){
 if(Array.isArray(v))return v.map(canonical);
 if(plain(v))return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));
 return v;
}
export function economicsConfigurationKey(item){
 const rows=readBasket([item]);if(rows.length!==1)throw Error('Некорректная конфигурация');
 const {kind,draft}=rows[0];
 if(kind==='pickets')delete draft.active;
 return JSON.stringify(canonical({version:1,kind,draft}));
}
export function calculateBasketEconomics(items,records=[]){
 const rows=readBasket(items);
 if(!Array.isArray(items)||!rows.length||rows.length!==items.length||!Array.isArray(records)||records.length>rows.length)throw Error('Проверьте состав сметы');
 const ids=new Set(rows.map(r=>r.id)),byId=new Map();
 for(const r of records){
  if(!plain(r)||!ids.has(r.id)||byId.has(r.id)||Object.keys(r).some(k=>!['id','kind','configurationKey','planned','actual'].includes(k))||rows.find(x=>x.id===r.id).kind!==r.kind)throw Error('Некорректная позиция экономики');
  if(r.configurationKey!==economicsConfigurationKey(rows.find(x=>x.id===r.id)))throw Error('Конфигурация изменилась: пересчитайте экономику');
  byId.set(r.id,r);
 }
 const lines=rows.map(row=>({id:row.id,kind:row.kind,planned:totals(normalizePeriod(byId.get(row.id)?.planned)),actual:totals(normalizePeriod(byId.get(row.id)?.actual))}));
 const aggregate=period=>{
  const completeCost=lines.every(r=>r[period].cost!==null),completeRevenue=lines.every(r=>r[period].revenue!==null);
  const cost=completeCost?sum(lines.map(r=>r[period].cost)):null,revenue=completeRevenue?sum(lines.map(r=>r[period].revenue)):null;
  const result=cost!==null&&revenue!==null?revenue-cost:null;
  return {cost,revenue,result,marginPct:result!==null&&revenue>0?result/revenue*100:null,complete:result!==null,missingLineIds:lines.filter(r=>!r[period].complete).map(r=>r.id)};
 };
 return {version:ECONOMICS_VERSION,unit:'kopeck',status:'preliminary',lines,planned:aggregate('planned'),actual:aggregate('actual'),canIssue:false,canReleaseProduction:false};
}
// Only calculated public prices belong to public estimate responses; never
// project private records or their cost/revision fields to a surveyor.


// Isolated synthetic reconciliation. A caller must explicitly bind the source
// instances; unrelated training ledgers never become one order by coincidence.
// Full sheet consumption only; mixed/partial/excess consumption stays unknown.
// Not a live accounting posting, permission boundary or revenue recognition rule.
export function trainingOrderEconomics({link,sheets,route,settlement,sheetUse,planned,actualInputs={}},actor){
 if(actor?.role!=='owner'||typeof actor.id!=='string'||!actor.id)throw Error('Учебная экономика недоступна');
 if(!plain(link)||link.trainingOnly!==true||link.orderId!=='training-economics-order'||link.sheetLineId!=='training-profile'||typeof link.sheetInstanceId!=='string'||!link.sheetInstanceId||link.sheetInstanceId!==sheets?.instanceId||!revision(link.routeInstanceId)||link.routeInstanceId!==route?.instanceId||!['filledContractor','filledSheathingService'].includes(route?.scenario)||Object.keys(link).some(k=>!['trainingOnly','orderId','sheetLineId','sheetInstanceId','routeInstanceId','configurationRevision'].includes(k)))throw Error('Нет явной связи учебного заказа с источниками');
 const sheet=trainingSheetLifecycle(sheets,actor).rows.find(r=>r.id===link.sheetLineId);
 if(!sheet||link.configurationRevision!==sheet.configurationRevision)throw Error('Комплектация изменилась');
 const production=restoreTrainingRoute(route),archive=restoreTrainingSettlement(settlement,actor),expected=trainingRouteAccrualSnapshots(route);
 const matching=archive.accruals.filter(a=>a.instanceId===link.routeInstanceId);
 const key=a=>JSON.stringify([a.instanceId,a.operationId,a.payeeId]);
 const byKey=new Map(expected.map(a=>[key(a),a]));
 for(const a of matching){
  const source=byKey.get(key(a));
  if(!source||JSON.stringify(canonical(a))!==JSON.stringify(canonical(source)))throw Error('Начисление не соответствует принятой работе');
 }
 const archived=new Set(matching.map(key));
 const knownWages=sum(matching.filter(a=>a.costGroup==='wages'&&a.amountKop!==null).map(a=>a.amountKop));
 const knownInstallation=sum(matching.filter(a=>a.costGroup==='installation'&&a.amountKop!==null).map(a=>a.amountKop));
 const knownProcessing=sum(matching.filter(a=>a.costGroup==='processing'&&a.amountKop!==null).map(a=>a.amountKop));
 const groupForTask=t=>t.role==='contractor'?'installation':route.scenario==='filledSheathingService'&&t.role==='sheather'?'processing':'wages';
 const completeGroup=group=>{
  const tasks=production.tasks.filter(t=>groupForTask(t)===group);
  const rows=expected.filter(a=>a.costGroup===group);
  return tasks.length>0&&tasks.every(t=>t.status==='accepted')&&rows.length===tasks.length&&rows.every(a=>archived.has(key(a))&&a.amountKop!==null);
 };
 const inputs=['revenue','otherMaterials','processing','overhead','delivery','other'];
 if(!plain(actualInputs)||Object.keys(actualInputs).some(k=>!inputs.includes(k))||Object.values(actualInputs).some(v=>!amount(v)))throw Error('Проверьте исходные суммы');
 let sheetCost=null,usageStatus='notConfirmed';
 if(sheetUse!==undefined&&sheetUse!==null){
  if(!plain(sheetUse)||Object.keys(sheetUse).some(k=>!['trainingOnly','configurationRevision','batchIds','usedQuantity'].includes(k))||sheetUse.trainingOnly!==true||sheetUse.configurationRevision!==sheet.configurationRevision||!Array.isArray(sheetUse.batchIds)||sheetUse.batchIds.some(x=>typeof x!=='string')||new Set(sheetUse.batchIds).size!==sheetUse.batchIds.length||!Number.isSafeInteger(sheetUse.usedQuantity)||sheetUse.usedQuantity<=0)throw Error('Проверьте подтверждение использования');
  const batchIds=new Set(sheet.batches.map(b=>b.id));
  if(sheetUse.batchIds.length!==batchIds.size||sheetUse.batchIds.some(x=>!batchIds.has(x)))throw Error('Состав партий изменился');
  if(sheet.status!=='received'||sheetUse.usedQuantity!==sheet.spec.quantity||sheetUse.usedQuantity!==sheet.received||sheet.received!==sheet.ordered)throw Error('Материалы не получены полностью или требуется сверка');
  sheetCost=sheet.actualOrderedKop;usageStatus=sheetCost===null?'priceMissing':'confirmed';
 }
 const otherMaterials=actualInputs.otherMaterials??null;
 const processingTasks=production.tasks.filter(t=>groupForTask(t)==='processing');
 const processingCost=processingTasks.length?(completeGroup('processing')&&actualInputs.processing!==null?sum([actualInputs.processing,knownProcessing]):null):actualInputs.processing??null;
 const knownProcessingKop=processingTasks.length?(completeGroup('processing')?knownProcessing:null):0;
 const actual=totals(normalizePeriod({
  revenue:actualInputs.revenue??null,
  costs:{materials:sheetCost===null||otherMaterials===null?null:sum([sheetCost,otherMaterials]),wages:completeGroup('wages')?knownWages:null,installation:completeGroup('installation')?knownInstallation:null,processing:processingCost,overhead:actualInputs.overhead??null,delivery:actualInputs.delivery??null,other:actualInputs.other??null},
  sourceRevision:'training-linked-cost-v2'
 }));
 const plan=totals(normalizePeriod(planned));
 return {trainingOnly:true,canPost:false,canAffectRealFinance:false,orderId:link.orderId,configurationRevision:link.configurationRevision,planned:plan,actual,varianceCostKop:plan.cost===null||actual.cost===null?null:actual.cost-plan.cost,varianceResultKop:plan.result===null||actual.result===null?null:actual.result-plan.result,materialUsageStatus:usageStatus,knownSheetPurchaseKop:sheet.knownActualKop,usedSheetCostKop:sheetCost,knownWagesKop:knownWages,knownInstallationKop:knownInstallation,knownProcessingKop};
}
