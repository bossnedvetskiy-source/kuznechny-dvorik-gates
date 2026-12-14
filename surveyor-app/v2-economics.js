
import {readBasket} from './v2-basket.js';
import {productionOrderAccruals} from './v2-production-sync.js';
import {basketMaterialQuantities,orderMaterialConsumption} from './v2-material-quantities.js';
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
// Owner-only read projection from a verified released scope and existing
// financial records. No persistence, posting or authorization of release.
// Call only with server-authorized scope, task snapshot and consumption facts.
// The draft order UI has no such source yet and must not invent one.
export function projectReleasedOrderEconomics(scope,response,financialSource,actor){
 if(actor?.role!=='owner'||typeof actor.id!=='string'||!actor.id)throw Error('Экономика заказа недоступна');
 const id=v=>typeof v==='string'&&/^[A-Za-z0-9:_-]{1,80}$/.test(v);
 const ver=v=>Number.isSafeInteger(v)&&v>0;
 if(!plain(scope)||!id(scope.orderId)||!ver(scope.configurationRevision)||!ver(scope.contractRevision)||!Array.isArray(scope.items)||!Array.isArray(scope.operations))throw Error('Нет подтверждённого состава заказа');
 const items=readBasket(scope.items);
 if(!items.length||items.length!==scope.items.length)throw Error('Проверьте позиции заказа');
 const identity={orderId:scope.orderId,configurationRevision:scope.configurationRevision,contractRevision:scope.contractRevision};
 const opKey=x=>JSON.stringify([x.itemId,x.operation]);
 const itemIds=new Set(items.map(x=>x.id)),allowedOps=['fabrication','painting','sheathing','installation'];
 const expected=new Map();
 for(const op of scope.operations){
  if(!plain(op)||!itemIds.has(op.itemId)||!allowedOps.includes(op.operation)||expected.has(opKey(op))||!id(op.drawingRevision))throw Error('Проверьте утверждённые операции заказа');
  expected.set(opKey(op),op);
 }
 if(items.some(item=>![...expected.values()].some(op=>op.itemId===item.id)))throw Error('Нет утверждённых операций позиции');
 // Validate the authoritative response, including duplicate operation identities
 // and acceptance dates, using the existing production projection.
 productionOrderAccruals(response,actor);
 const current=response.tasks.filter(t=>Object.keys(identity).every(k=>t[k]===identity[k]));
 const actualOps=new Map();
 for(const task of current){
  const op=expected.get(opKey(task));
  if(!op||op.drawingRevision!==task.drawingRevision||op.eligibleRole!==task.eligibleRole)throw Error('Задание не соответствует утверждённой позиции');
  actualOps.set(opKey(task),task);
 }
 let records=[];
 if(financialSource!==null&&financialSource!==undefined){
  if(!plain(financialSource)||Object.keys(identity).some(k=>financialSource[k]!==identity[k])||!Array.isArray(financialSource.records))throw Error('Финансовый источник относится к другой версии заказа');
  records=financialSource.records;
 }
 // Validate all existing economics records before modifying the projection.
 calculateBasketEconomics(items,records);
 const existing=new Map(records.map(row=>[row.id,row]));
 const material=basketMaterialQuantities(items);
 // The authorized released scope may carry approved consumption norms per
 // operation in the material catalogue's integer base unit. Missing norms
 // are unknown, not zero. No draft BOM, purchase count or cost enters here.
 const usageEvents=[],missingUsage=[];
 const stockId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
 for(const op of expected.values()){
  const norm=op.materialUsage;
  if(norm!==undefined){
   if(!Array.isArray(norm)||new Set(norm.map(n=>n?.materialId)).size!==norm.length||norm.some(n=>!plain(n)||Object.keys(n).length!==2||!stockId(n.materialId)||!(n.quantity===null||Number.isSafeInteger(n.quantity)&&n.quantity>0)))throw Error('Проверьте утверждённые нормы расхода');
  }
  const task=actualOps.get(opKey(op));
  if(task?.status!=='accepted')continue;
  if(norm===undefined){missingUsage.push({itemId:op.itemId,operation:op.operation,taskId:task.id});continue}
  if(!stockId(task.id))throw Error('Неоднозначный идентификатор расхода');
  const at=new Date(task.acceptedAt.replace(' ','T').replace(/\.(\d{3})\d{3}$/,' .$1'.trim())+(task.acceptedAt.includes(' ')?'Z':'')).toISOString();
  for(const n of norm)usageEvents.push({id:task.id,sourceId:task.id,materialId:n.materialId,kind:'consumption',quantity:n.quantity,at});
 }
 usageEvents.sort((a,b)=>a.at.localeCompare(b.at)||a.id.localeCompare(b.id)||a.materialId.localeCompare(b.materialId));
 const estimatedUsage={status:'calculatedFromAcceptedOperations',complete:missingUsage.length===0&&usageEvents.every(e=>e.quantity!==null),events:usageEvents,missing:missingUsage,canPost:false};
 const expectedConsumedByItem=new Map();
 for(const op of expected.values()){
  if(actualOps.get(opKey(op))?.status!=='accepted')continue;
  for(const n of op.materialUsage??[]){
   if(!expectedConsumedByItem.has(op.itemId))expectedConsumedByItem.set(op.itemId,new Set());
   expectedConsumedByItem.get(op.itemId).add(n.materialId);
  }
 }
 const consumption=orderMaterialConsumption(scope,financialSource?.materialConsumption,actor).map(row=>{
  const allocated=new Set(row.allocations.map(a=>a.materialId));
  const missingExpectedMaterialIds=[...(expectedConsumedByItem.get(row.itemId)??[])].filter(id=>!allocated.has(id)).sort();
  // A closure without a matching allocation cannot prove that a required
  // material was consumed. Preserve known partial costs; do not guess actual
  // quantities, substitute SKUs or silently close at zero.
  return missingExpectedMaterialIds.length?{...row,complete:false,costKop:null,missingExpectedMaterialIds}:row;
 });
 const consumedById=new Map(consumption.map(row=>[row.itemId,row]));
 const progress=[],merged=items.map(item=>{
  const row=existing.get(item.id);
  const old=normalizePeriod(row?.actual);
  if(old.costs.wages!==null||old.costs.installation!==null)throw Error('Начисления берутся из принятых заданий, не из повторного ввода');
  if(old.costs.materials!==null)throw Error('Материалы берутся из подтверждённого расхода, не из суммы закупки или повторного ввода');
  const consumed=consumedById.get(item.id);
  const required=[...expected.values()].filter(op=>op.itemId===item.id),tasks=required.map(op=>actualOps.get(opKey(op))??null);
  const complete=tasks.every(t=>t?.active&&t.status==='accepted'&&t.accrual?.amountKop!==null);
  // Subcontracted sheathing is a service including fasteners, not payroll.
  // Do not accept a second manual amount for the same cost group.
  const hasSheathing=required.some(op=>op.operation==='sheathing');
  if(hasSheathing&&old.costs.processing!==null)throw Error('Стоимость зашивки берётся из принятой работы, не из повторного ввода');
  const known=tasks.filter(t=>t?.status==='accepted'&&t.accrual?.amountKop!==null);
  const knownWages=sum(known.filter(t=>!['installation','sheathing'].includes(t.operation)).map(t=>t.accrual.amountKop));
  const knownInstallation=sum(known.filter(t=>t.operation==='installation').map(t=>t.accrual.amountKop));
  const knownSheathing=sum(known.filter(t=>t.operation==='sheathing').map(t=>t.accrual.amountKop));
  const allFor=ops=>required.filter(op=>ops.includes(op.operation)).every(op=>{const t=actualOps.get(opKey(op));return t?.active&&t.status==='accepted'&&t.accrual?.amountKop!==null});
  const costs={...old.costs,materials:consumed.costKop,wages:allFor(['fabrication','painting'])?knownWages:null,installation:allFor(['installation'])?knownInstallation:null};
  if(hasSheathing)costs.processing=allFor(['sheathing'])?knownSheathing:null;
  progress.push({itemId:item.id,requiredCount:required.length,acceptedCount:tasks.filter(t=>t?.status==='accepted').length,knownWagesKop:knownWages,knownInstallationKop:knownInstallation,knownProcessingKop:knownSheathing,complete,materialCostKop:consumed.costKop});
  return {id:item.id,kind:item.kind,configurationKey:economicsConfigurationKey(item),...(row?.planned?{planned:row.planned}:{}),actual:{revenue:old.revenue,costs,sourceRevision:old.sourceRevision??'production-projection-v1'}};
 });
 const calculation=calculateBasketEconomics(items,merged);
 return {...identity,status:'readOnlyProjection',production:progress,materials:material.lines,estimatedUsage,consumption,calculation,canPost:false,canReleaseProduction:false};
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
