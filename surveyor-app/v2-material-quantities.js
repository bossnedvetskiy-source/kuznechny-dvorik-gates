
import {readBasket} from './v2-basket.js';
import {reviewedProfileSheetRows} from './v2-sheet-spec.js';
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
 case 'artGates':missing.push('Нет утверждённой спецификации артикула');break;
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

// Supplier quantities only. One complete sheet covers 1190 mm; each
// additional overlapping sheet adds 1100 mm. The last sheet may be shared
// by the two leaves when their combined requirements fit its full width.
// No cutting instructions, prices, or production approval are generated.
export const FINISHED_GATE_SHEET_POLICY='c10-shared-leaves-v1';
const C10_FULL=1190,C10_WORK=1100;
export function finishedGateSheetCounts(leftMm,rightMm,wicketMm){
 if(![leftMm,rightMm,wicketMm].every(v=>Number.isSafeInteger(v)&&v>0&&v<=8000))throw Error('Проверьте ширину створок без ответок');
 const count=w=>Math.max(1,Math.ceil((w-(C10_FULL-C10_WORK))/C10_WORK));
 const left=count(leftMm),right=count(rightMm);
 const leftLast=leftMm-(left-1)*C10_WORK,rightLast=rightMm-(right-1)*C10_WORK;
 return {gate:left+right-(leftLast+rightLast<=C10_FULL?1:0),wicket:count(wicketMm)};
}
export function finishedGateSheetPurchases(d){
 if(d.forgedFrame||d.fill!=='sheet'||!['С10','C10'].includes(String(d.sheetSpec?.profile??'').trim().toUpperCase()))return [];
 const x=d.dimensions;
 if(!x||![x.gateWidthMm,x.wicketWidthMm,x.gateHeightMm,x.wicketHeightMm].every(v=>Number.isSafeInteger(v)&&v>0))return [];
 // Standard finished kit: two 25 mm receivers, 20 mm central
 // gate gap, 10 mm wicket gap. No post/installation dimension inference.
 // Legacy standard envelope retains its previously confirmed 3+1 count;
 // nonstandard widths require explicitly selected standard hardware.
 if(d.hardwareSpec!=='standard'&&(x.gateWidthMm!==3400||x.wicketWidthMm!==1000))return [];
 const gateClear=x.gateWidthMm-50-20,wicketClear=x.wicketWidthMm-50-10;
 const count=finishedGateSheetCounts(Math.floor(gateClear/2),Math.ceil(gateClear/2),wicketClear);
 const length=h=>h+(d.article==='Арт.6'?0:300);
 const gateLength=length(x.gateHeightMm),wicketLength=length(x.wicketHeightMm);
 const fields={widthMm:C10_FULL,workingWidthMm:C10_WORK};
 if(gateLength===wicketLength)return [{lineKey:'gate-fill',...fields,lengthMm:gateLength,quantity:count.gate+count.wicket}];
 return [{lineKey:'gate-fill-gate',...fields,lengthMm:gateLength,quantity:count.gate},{lineKey:'gate-fill-wicket',...fields,lengthMm:wicketLength,quantity:count.wicket}];
}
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
