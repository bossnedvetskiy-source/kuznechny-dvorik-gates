
import {readBasket} from './v2-basket.js';
import {swingFramePlan} from './v2-swing-frame.js';
import {picketSitePlan} from './v2-pickets.js';
import {profileFencePlan} from './v2-profile-fence.js';
import {canopyPlan} from './v2-canopy.js';
import {artFencePlan} from './v2-art-fences.js';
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
  if(p.builtInPlacement)missing.push('Встроенная калитка: материал всей рамы не рассчитан; подтвердить стойки, порог, зазоры и раскрой');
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
 case 'sliding':missing.push('Нужна проверенная закупочная спецификация из общего ядра откатных ворот');break;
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
