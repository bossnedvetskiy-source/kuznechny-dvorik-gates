
import {readBasket} from './v2-basket.js';
import {reviewedProfileSheetRows,finishedGateSheetPurchases} from './v2-sheet-spec.js';
import {swingFramePlan} from './v2-swing-frame.js';
import {picketSitePlan} from './v2-pickets.js';
import {profileFencePlan} from './v2-profile-fence.js';
import {canopyPlan} from './v2-canopy.js';
import {artFencePlan} from './v2-art-fences.js';
import {slidingQuoteMm,slidingMaterialSummary} from './v2-product-editor.js';
// Quantity projection only. Do not reuse legacy price or cost outputs.
const quantity=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
function row(key,label,unit,used=null,buy=null,referenceOnly=false){
 if(![used,buy].every(v=>v===null||quantity(v)))throw Error('Некорректное количество: '+label);
 return {key,label,unit,used,buy,referenceOnly};
}
function checked(q){if(q.errors?.length)throw Error(q.errors.join(' '));return q.plan||q}
function project({kind,draft:d}){
 const rows=[],missing=[];
 const add=(...args)=>rows.push(row(...args));
 switch(kind){
 case 'frames':{
  const p=checked(swingFramePlan(d));
  if(p.builtInPlacement)missing.push(p.builtInGeometry&&p.cutRegister.geometryComplete?'Встроенная калитка: геометрический метраж; подтвердить реальный узел петель, припуски и раскрой':'Встроенная калитка: материал всей рамы не рассчитан; подтвердить недостающие размеры или усиление и раскрой');
  for(const [i,m] of p.materials.entries()){
   add('tube-'+i,(m.role?m.role+' · ':'Труба ')+m.profile+(m.nominal?' (номинально)':''),'м',m.mm/1000,m.stock===undefined?null:m.stock*6,m.nominal===true);
  }
  if(p.receiverGeometry){
   // Receivers are already in the main tube row; never add a second purchase.
   for(const [key,label,n] of [['hinges','Петли',p.accessories.hinges],['lock','Замок с ручками',p.accessories.lock],['bolts','Задние засовы и штыри',p.accessories.bolts]]){
    if(n>0)add(key,label,key==='bolts'?'компл.':'шт.',n,n);
   }
   if(p.paint)missing.push('Подтвердить покрытие и расход краски');
  }
  missing.push('Подтвердить раскрой, комплектующие, опоры и заполнение');break;
 }
 case 'pickets':{
  const q=picketSitePlan(d.sides,d.corners);if(q.errors.length||!q.summary)throw Error(q.errors.join(' '));
  const p=q.summary;
  for(const [i,b] of p.batches.entries()){
   add('picket-'+i,'Штакетник '+b.lengthMm+' мм · '+(b.coating==='single'?'односторонний':'двусторонний')+' · всего','шт.',b.front+b.back,b.front+b.back+b.reserve);
  }
  add('front','Спереди (справочно, не суммировать с партиями)','шт.',p.front,null,true);
  add('back','Сзади (справочно, не суммировать с партиями)','шт.',p.back,null,true);
  add('rails','Труба 40×20','м',p.tubeUsed,p.tubeStocks*6);
  add('screws','Саморезы','шт.',p.screws,p.screws);
  for(const [profile,n] of Object.entries(p.newPostsByProfile))add('post-'+profile,'Новые опоры '+profile,'шт.',n,n);
  missing.push('Уточнить отдельные опоры проёмов, длину столбов, утверждение раскладки');break;
 }
 case 'profileFence':{
  const p=checked(profileFencePlan(d));
  add('sheets','Листы профнастила','шт.',null,p.sheets);
  add('sheet-area','Площадь листов (справочно)','м²',p.coveredAreaM2,p.purchaseAreaM2,true);
  add('rails','Прожилины 40×20','м',p.tubeUsedM,p.tubeStocks*6);
  add('screws','Саморезы','шт.',p.screws,p.screws);
  add('posts','Новые опоры забора','шт.',p.newPosts,p.newPosts);
  missing.push('Подтвердить опоры проёмов, крепёж и технологические нормы');break;
 }
 case 'canopy':{
  const p=checked(canopyPlan(d));
  for(const [i,m] of p.materials.entries())add('tube-'+i,m.name,'м',m.used,m.buy);
  // Use only existing purchase quantities; no extra prices or cutting allowances.
  const roof=p.roof;
  if(roof.type==='Поликарбонат'){
   add('roof-poly','Поликарбонат · закупочная длина','м',null,roof.buyMeters);
   add('roof-connectors','Соединительные профили · закупочные хлысты','шт.',null,roof.connectors);
   add('roof-end-profiles','Торцевые профили','шт.',null,roof.endProfiles);
   add('roof-area','Площадь закупки кровли (справочно)','м²',null,roof.areaM2,true);
  }else if(roof.type==='Профнастил'){
   add('roof-sheets','Листы кровли · длина '+roof.partLengthMm+' мм','шт.',null,roof.totalParts);
   add('roof-area','Площадь закупки кровли (справочно)','м²',null,roof.areaM2,true);
   missing.push('Подтвердить единицу тарифа профнастила (лист или м²); площадь не тарифицируется повторно');
  }
  missing.push('Подтвердить кровлю, крепёж, расходники, конструктив');break;
 }
 case 'artFences':{
  const p=checked(artFencePlan(d));
  add('sections','Секции (готовые изделия, не закупка)','шт.',p.count,null,true);
  add('posts','Новые опоры','шт.',p.newPosts,p.newPosts);
  missing.push('Нет утверждённого состава секции по артикулу');break;
 }
 case 'artGates':{
  // Reuse the procurement projection. Display sheet demand here as reference
  // only: its payable area/width and supplier tariff must not be inferred.
  for(const s of finishedGateSheetPurchases(d))add(s.lineKey,'Профнастил · '+s.lengthMm+' мм · потребность (справочно)','шт.',null,s.quantity,true);
  missing.push('Нет утверждённой спецификации артикула');
  if(d.fill==='sheet'&&!d.forgedFrame)missing.push('Листы: проверить поставщика, характеристики и расчётную ширину; крепёж стандартного Арт.6 входит в услугу зашивки');
  break;
 }
 case 'sliding':{
  // Exactly the existing editor geometry. Nominal lengths are not finished
  // cut lengths or purchase quantities; the old ceil(total/6) is not nesting.
  const q=slidingQuoteMm(d),p=slidingMaterialSummary(q);
  if(!p)throw Error(q.errors?.join(' ')||'Проверьте размеры откатных ворот');
  add('sliding-frame60','Каркас · труба 60×40 (номинально)','м',p.tube60,null,true);
  if(p.tube20>0)add('sliding-frame20','Каркас · труба 20×20 (номинально)','м',p.tube20,null,true);
  add('sliding-beam','Направляющая · справочный типоразмер','м',null,p.beamMm/1000,true);
  if(p.wicket){
   // The engine reports extra wicket members separately from the main frame.
   add('sliding-wicket60','Калитка · труба 60×40 (номинально)','м',p.wicket.tube60,null,true);
   if(p.wicket.tube20>0)add('sliding-wicket20','Калитка · труба 20×20 (номинально)','м',p.wicket.tube20,null,true);
   add('sliding-wicket-hinges','Калитка · петли (справочно)','шт.',p.wicket.hinges,null,true);
   add('sliding-wicket-lock','Калитка · замок (справочно)','шт.',p.wicket.locks,null,true);
   missing.push('Подтвердить технологический узел и зазоры встроенной калитки');
  }
  missing.push('Нужна проверенная закупочная спецификация: раскрой, толщина стенок, комплект направляющей, опоры и заполнение');
  if(d.paint)missing.push('Подтвердить покрытие и расход краски');
  break;
 }
 }
 return {rows,missing};
}
export function basketMaterialQuantities(items){
 const normalized=readBasket(items);
 if(!Array.isArray(items)||!normalized.length||normalized.length!==items.length)throw Error('Проверьте состав сметы');
 return {version:1,status:'preliminary',canReleaseProduction:false,lines:normalized.map(item=>{
  try{return {id:item.id,kind:item.kind,...project(item),complete:false}}
  catch(e){return {id:item.id,kind:item.kind,rows:[],missing:[e.message],complete:false}}
 })};
}

export {FINISHED_GATE_SHEET_POLICY,finishedGateSheetCounts,finishedGateSheetPurchases} from './v2-sheet-spec.js';
// Separate draft purchase rows. Never infer a color, thickness or material from a picture.
// All existing basket fields are preliminary, no supplier order may be issued here.
export function preliminarySheetProcurement(items,reviewedLayouts=[]){
 const normalized=readBasket(items);
 if(!Array.isArray(items)||!normalized.length||normalized.length!==items.length)throw Error('Проверьте состав сметы');
 // Optional internal evidence, not read from the basket or restored from UI.
 // Exact normalized source snapshot invalidates evidence when the draft changes.
 if(!Array.isArray(reviewedLayouts)||reviewedLayouts.length>normalized.length)throw Error('Проверьте ведомости заполнения');
 const layouts=new Map();
 for(const r of reviewedLayouts){
  const item=normalized.find(x=>x.id===r?.itemId);
  if(!r||Object.keys(r).some(k=>!['itemId','sourceDraft','sourceRevision','layout'].includes(k))||!item||layouts.has(item.id)||item.kind!=='artGates'||!item.draft.forgedFrame||item.draft.fill!=='sheet'||typeof r.sourceRevision!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(r.sourceRevision))throw Error('Нет однозначной ведомости заполнения');
  const source=readBasket([{id:item.id,kind:item.kind,draft:r.sourceDraft}]);
  if(source.length!==1||JSON.stringify(source[0].draft)!==JSON.stringify(item.draft))throw Error('Комплектация изменилась: пересмотрите раскладку');
  layouts.set(item.id,{sourceRevision:r.sourceRevision,rows:reviewedProfileSheetRows(item.draft.sheetSpec,r.layout)});
 }
 const result=[];
 const positive=v=>Number.isSafeInteger(v)&&v>0;
 for(const {id:itemId,kind,draft:d} of normalized){
  const basic={itemId,kind,status:'preliminary',canPurchase:false,color:null,thicknessMm:null,profile:null,coating:null,polyType:null};
  const add=(lineKey,material,fields={},notes=[])=>{
   const row={...basic,lineKey,material,lengthMm:null,widthMm:null,workingWidthMm:null,quantity:null,cutLengthMm:null,...fields};
   for(const k of ['lengthMm','widthMm','workingWidthMm','quantity','cutLengthMm'])if(row[k]!==null&&!positive(row[k]))throw Error('Проверьте количество и размеры листов');
   if(material&&d.sheetSpec?.material===material)for(const k of ['color','thicknessMm','profile','coating','polyType'])row[k]=d.sheetSpec[k]??null;
   row.missing=[...(material===null?['Уточнить вид заполнения']:[]),...(row.color===null?['Уточнить цвет']:[]),...(row.thicknessMm===null?['Уточнить толщину']:[]),...(material==='profileSheet'&&row.profile===null?['Уточнить профиль']:[]),...(material==='profileSheet'&&row.coating===null?['Уточнить покрытие']:[]),...(material==='polycarbonate'&&row.polyType===null?['Уточнить тип поликарбоната']:[]),...notes];
   row.needsDetails=material===null||((kind==='artGates'&&!d.forgedFrame&&material==='profileSheet')?['lengthMm','quantity','color','thicknessMm']:['lengthMm','widthMm','quantity','color','thicknessMm']).some(k=>row[k]===null)||material==='profileSheet'&&(row.profile===null||row.coating===null)||material==='polycarbonate'&&row.polyType===null;
   result.push(row);
  };
  try{
   if(kind==='profileFence'){
    const p=checked(profileFencePlan(d));
    add('fence-sheet','profileSheet',{lengthMm:p.dimensionSource.heightMm,widthMm:Number(d.fullMm),workingWidthMm:Number(d.workingMm),quantity:p.sheets},['Предварительная длина по высоте; подтвердить раскладку и монтажные зазоры']);
   }else if(kind==='canopy'&&d.coverage!=='Без покрытия'){
    const roof=checked(canopyPlan(d)).roof;
    if(roof.type==='Профнастил'){
     add('roof-sheet','profileSheet',{lengthMm:roof.partLengthMm,widthMm:roof.fullWidthMm,workingWidthMm:roof.workingWidthMm,quantity:roof.totalParts},['Проверить размеры и раскладку кровли']);
    }else if(roof.type==='Поликарбонат'){
     const sizes=[3,6,9,12],counts=roof.buyCounts;
     if(!counts||Object.keys(counts).some(k=>!sizes.map(String).includes(k))||sizes.some(k=>!Number.isSafeInteger(counts[k])||counts[k]<0)||sizes.reduce((n,k)=>n+k*counts[k],0)!==roof.buyMeters||!sizes.some(k=>counts[k]>0)||!positive(roof.fullWidthMm)||!positive(roof.arcMm))throw Error('Проверьте закупочную раскладку поликарбоната');
     for(const k of sizes)if(counts[k]>0)add('roof-poly-'+k,'polycarbonate',{lengthMm:k*1000,widthMm:roof.fullWidthMm,quantity:counts[k],cutLengthMm:roof.arcMm},['Проверить наличие типоразмеров и раскрой']);
    }else throw Error('Уточнить кровлю');
   }else if(kind==='artGates'){
    if(d.fill==='sheet'){
     const reviewed=layouts.get(itemId);
     if(reviewed)for(const r of reviewed.rows)result.push({...r,itemId,kind,sourceRevision:reviewed.sourceRevision});
     else {
      const purchases=finishedGateSheetPurchases(d);
      if(purchases.length)for(const {lineKey,...fields} of purchases)add(lineKey,'profileSheet',fields);
      else add('gate-fill','profileSheet',{},['Уточнить длину и количество листов для этой комплектации']);
     }
    }
    else if(d.fill!=='open')add('gate-fill',null,{},['Нет утверждённой спецификации артикула']);
   }else if(kind==='artFences'&&d.fill==='sheet'||kind==='frames'&&d.fill==='sheet'||kind==='sliding'&&d.fill===true&&d.frame==='prof'){
    add('gate-fence-fill','profileSheet',{},['Нет проверенной закупочной раскладки заполнения']);
   }
  }catch(e){add('unavailable',kind==='canopy'&&d.coverage==='Поликарбонат'?'polycarbonate':kind==='profileFence'||kind==='canopy'&&d.coverage==='Профнастил'?'profileSheet':null,{},[e.message])}
 }
 return {version:1,status:'preliminary',canPurchase:false,rows:result};
}

// Read-only consumption from the authoritative received batches and their
// confirmed allocations. This is not a stock ledger or a posting endpoint.
// Quantities are integer base units (e.g. pieces or millimetres).
// Include every allocation of the supplied batches, even for other orders;
// otherwise the caller cannot certify the batch balance.
export function orderMaterialConsumption(scope,source,actor){
 if(actor?.role!=='owner'||typeof actor.id!=='string'||!actor.id)throw Error('Расход материалов недоступен');
 const id=v=>typeof v==='string'&&/^[A-Za-z0-9:_-]{1,80}$/.test(v);
 const pos=v=>Number.isSafeInteger(v)&&v>0;
 const natural=v=>Number.isSafeInteger(v)&&v>=0;
 const exact=(v,fields)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
 const add=(a,b)=>{const n=a+b;if(!natural(n))throw Error('Сумма вне диапазона');return n};
 const identity=['orderId','configurationRevision','contractRevision'];
 const items=readBasket(scope?.items);
 if(!id(scope?.orderId)||!pos(scope.configurationRevision)||!pos(scope.contractRevision)||!items.length||items.length!==scope.items.length)throw Error('Нет состава заказа');
 const empty=()=>items.map(i=>({itemId:i.id,knownCostKop:null,costKop:null,complete:false,allocations:[]}));
 if(source===null||source===undefined)return empty();
 if(!exact(source,[...identity,'sourceRevision','completeItemIds','batches','allocations'])||identity.some(k=>source[k]!==scope[k])||!id(source.sourceRevision)||!Array.isArray(source.completeItemIds)||!Array.isArray(source.batches)||!Array.isArray(source.allocations))throw Error('Расход относится к другой версии заказа');
 const itemIds=new Set(items.map(i=>i.id)),complete=new Set(source.completeItemIds);
 if(complete.size!==source.completeItemIds.length||[...complete].some(i=>!itemIds.has(i)))throw Error('Проверьте закрытие материальных затрат');
 const batches=new Map(),eventIds=new Set();
 for(const b of source.batches){
  if(!exact(b,['batchId','materialId','receivedQuantity','receivedCostKop'])||!id(b.batchId)||!id(b.materialId)||batches.has(b.batchId)||!pos(b.receivedQuantity)||!(b.receivedCostKop===null||natural(b.receivedCostKop)))throw Error('Проверьте принятую партию и её стоимость');
  batches.set(b.batchId,{...b,allocated:0});
 }
 const rows=new Map(items.map(i=>[i.id,{itemId:i.id,knownCostKop:null,costKop:null,complete:false,allocations:[]}]));
 // One immutable allocation per consumed portion; returns must already have
 // been reconciled by the authoritative stock source. Integer offsets make
 // proportional kopeck rounding conserve the exact total for the whole lot.
 for(const e of source.allocations){
  if(!exact(e,['eventId','batchId','materialId','orderId','configurationRevision','contractRevision','itemId','offset','quantity'])||!id(e.eventId)||eventIds.has(e.eventId)||!id(e.orderId)||!pos(e.configurationRevision)||!pos(e.contractRevision)||!id(e.itemId)||!natural(e.offset)||!pos(e.quantity))throw Error('Повтор или неверный расход');
  eventIds.add(e.eventId);
  const b=batches.get(e.batchId);
  if(!b||b.materialId!==e.materialId||add(e.offset,e.quantity)>b.receivedQuantity)throw Error('Расход превышает принятую партию');
  (b.ranges??=[]).push([e.offset,e.offset+e.quantity]);
  if(!identity.every(k=>e[k]===scope[k]))continue;
  const row=rows.get(e.itemId);
  if(!row)throw Error('Расход не соответствует позиции заказа');
  const cumulative=n=>Number(BigInt(n)*BigInt(b.receivedCostKop)/BigInt(b.receivedQuantity));
  const costKop=b.receivedCostKop===null?null:cumulative(e.offset+e.quantity)-cumulative(e.offset);
  row.allocations.push({eventId:e.eventId,batchId:e.batchId,materialId:e.materialId,quantity:e.quantity,costKop});
  if(costKop!==null)row.knownCostKop=add(row.knownCostKop??0,costKop);
 }
 for(const b of batches.values()){
  const ranges=(b.ranges??[]).sort((a,b)=>a[0]-b[0]);
  if(ranges.some((r,i)=>i>0&&r[0]<ranges[i-1][1]))throw Error('Одна часть партии учтена повторно');
 }
 return [...rows.values()].map(row=>{
  // A verified closure is necessary even when there were no materials.
  // An absent source or unknown purchase cost never means zero.
  const closed=complete.has(row.itemId)&&row.allocations.every(e=>e.costKop!==null);
  return {...row,complete:closed,costKop:closed?(row.knownCostKop??0):null};
 });
}
