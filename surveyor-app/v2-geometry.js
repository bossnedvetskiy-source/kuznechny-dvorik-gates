
import {normalizeBasketDraft} from './v2-basket-input.js';
import {BASKET_LIMIT} from './v2-basket-input.js';
import {swingDimensionModel,mountSwingDimensionSheet} from './v2-swing-frame.js';
import {slidingDimensionModel,mountSlidingDimensionSheet} from './v2-product-editor.js';
import {artGateDimensionModel,artFenceDimensionModel,mountArtDimensionSheet} from './v2-art-dimensions.js';
import {fenceDimensionModel,mountFenceDimensionSheet} from './v2-fence-dimensions.js';
import {canopyDimensionModel,mountCanopyDimensionSheet} from './v2-canopy.js';

// This is a versioned VIEW contract, not a persisted CAD model or a tariff
// revision. All dimensions come from the existing product engines.
export const GEOMETRY_VIEW_VERSION=1;
const adapters=Object.freeze({
 frames:{label:'Каркас ворот и калитки',title:'Размерный эскиз · каркас',dataset:'savedSwingDrawing',model:swingDimensionModel,mount:mountSwingDimensionSheet,scope:'leaf-envelope'},
 sliding:{label:'Откатные ворота',title:'Размерный эскиз · откатные ворота',dataset:'savedSlidingDrawing',model:slidingDimensionModel,mount:mountSlidingDimensionSheet,scope:'nominal-frame'},
 artGates:{label:'Кованые ворота Арт.',title:'Размерный эскиз · ворота Арт.',dataset:'savedArtDrawing',model:artGateDimensionModel,mount:(r,d)=>mountArtDimensionSheet(r,'artGates',d),scope:'catalogue-envelope'},
 artFences:{label:'Кованый забор Арт.',title:'Размерный эскиз · забор Арт.',dataset:'savedArtDrawing',model:artFenceDimensionModel,mount:(r,d)=>mountArtDimensionSheet(r,'artFences',d),scope:'nominal-section-row'},
 pickets:{label:'Евроштакетник',title:'Размерная схема · евроштакетник',dataset:'savedFenceDrawing',model:d=>fenceDimensionModel('pickets',d),mount:(r,d)=>mountFenceDimensionSheet(r,'pickets',d),scope:'independent-side-lines'},
 profileFence:{label:'Профнастил',title:'Размерная схема · профнастил',dataset:'savedFenceDrawing',model:d=>fenceDimensionModel('profileFence',d),mount:(r,d)=>mountFenceDimensionSheet(r,'profileFence',d),scope:'independent-side-lines'},
 canopy:{label:'Навес',title:'Размерная схема · навес',dataset:'savedCanopyDrawing',model:canopyDimensionModel,mount:mountCanopyDimensionSheet,scope:'truss-axis-and-envelope'}
});
const idPattern=/^[a-zA-Z0-9_-]{1,80}$/;
const forbidden=new Set(['total','price','cost','profit','margin','referenceRub','tariffRevision','prices','draft','configuration']);
function assertGeometryValue(v){
 if(v===null||typeof v==='string'||typeof v==='boolean')return;
 if(typeof v==='number'){if(!Number.isFinite(v))throw Error('Некорректное числовое значение');return}
 if(Array.isArray(v)){v.forEach(assertGeometryValue);return}
 if(!v||typeof v!=='object')throw Error('Некорректная геометрия');
 for(const [key,value] of Object.entries(v)){
  if(forbidden.has(key))throw Error('Недопустимое поле в геометрии');
  assertGeometryValue(value);
 }
}
function inputFor(row){
 if(!row||typeof row.id!=='string'||!idPattern.test(row.id)||!Object.hasOwn(adapters,row.kind)||!row.draft||typeof row.draft!=='object'||Array.isArray(row.draft))throw Error('Некорректная позиция замера');
 return {id:row.id,kind:row.kind,draft:normalizeBasketDraft(row.kind,row.draft),adapter:adapters[row.kind]};
}
export function productGeometryView(row){
 const {id,kind,draft,adapter}=inputFor(row),model=adapter.model(draft);
 if(model?.version!==1||model.unit!=='mm'||model.status!=='preliminary'||model.canReleaseProduction!==false)throw Error('Несовместимая размерная модель');
 assertGeometryValue(model);
 return {version:GEOMETRY_VIEW_VERSION,unit:'mm',status:'preliminary',itemId:id,kind,scope:adapter.scope,canReleaseProduction:false,installationVerified:false,model};
}
// No global origin or inferred positions. Repeated sides in different
// items stay independent and must not be merged into one site perimeter.
export function objectGeometryManifest(items){
 if(!Array.isArray(items)||items.length>BASKET_LIMIT)throw Error('Некорректный список изделий');
 const ids=new Set(),entries=[];
 for(const row of items){
  if(!row||typeof row.id!=='string'||!idPattern.test(row.id)||ids.has(row.id))throw Error('Некорректный идентификатор изделия');
  ids.add(row.id);
  try{entries.push({itemId:row.id,kind:row.kind,geometry:productGeometryView(row),error:null})}
  catch(e){entries.push({itemId:row.id,kind:typeof row.kind==='string'&&Object.hasOwn(adapters,row.kind)?row.kind:null,geometry:null,error:e.message})}
 }
 return {version:GEOMETRY_VIEW_VERSION,unit:'mm',status:'preliminary',canReleaseProduction:false,coordinateSystem:'product-local',siteLayoutVerified:false,entries};
}
// Only fixed field selectors and source IDs; never write dimensions from SVG.
const editFields={
 frames:{gate:['[data-swing-field="gateWidthMm"]','Размеры ворот'],wicket:['[data-swing-field="wicketWidthMm"]','Размеры калитки']},
 sliding:{main:['[data-product-field="widthMm"]','Размеры откатных ворот']},
 artGates:{gate:['[data-art-field="gateWidthMm"]','Размеры ворот Арт.'],wicket:['[data-art-field="wicketWidthMm"]','Размеры калитки Арт.']},
 artFences:{main:['[data-art-fence-field="sectionWidthMm"]','Размеры секции']},
 pickets:{main:['[data-picket-field="lengthMm"]','Размеры стороны'],gate:['[data-picket-field="gateMm"]','Проём ворот'],wicket:['[data-picket-field="wicketMm"]','Проём калитки'],post:['[data-picket-field="post"]','Тип опор стороны'],openingPost:['[data-picket-field="openingPost"]','Тип опор проёмов']},
 profileFence:{main:['[data-profile-field="lengthMm"]','Размеры стороны'],gate:['[data-profile-field="gateMm"]','Проём ворот'],wicket:['[data-profile-field="wicketMm"]','Проём калитки'],post:['[data-profile-field="post"]','Тип опор стороны'],openingPost:['[data-profile-field="openingPost"]','Тип опор проёмов']},
 canopy:{main:['[data-canopy-field="widthMm"]','Ширина по опорам'],length:['[data-canopy-field="lengthMm"]','Длина навеса']}
};
export function geometryEditTarget(itemId,kind,key,sideId=null){
 const field=Object.hasOwn(editFields,kind)&&Object.hasOwn(editFields[kind],key)?editFields[kind][key]:null;
 return field?{itemId,kind,sideId:kind==='pickets'?sideId:null,selector:field[0],label:field[1]}:null;
}
function attachGeometryEdits(content,source,onEdit){
 const {id,kind,draft}=source,fields=editFields[kind];
 const active=kind==='pickets'?draft.active:null;
 function target(key,sideId=active){return geometryEditTarget(id,kind,key,sideId)}
 function button(key,sideId,label){
  const t=target(key,sideId),b=document.createElement('button');b.type='button';b.className='btn btn-secondary';b.style.minHeight='44px';b.textContent=label||t.label;b.onclick=()=>onEdit(t);return b;
 }
 function bind(el,key,sideId=active){
  if(!el)return;const t=target(key,sideId);if(!t)return;
  el.setAttribute('role','button');el.setAttribute('tabindex','0');el.setAttribute('aria-label','Изменить: '+t.label+(sideId?' · сторона '+sideId:''));
  el.dataset.geometryTarget=key;el.style.cursor='pointer';
  el.addEventListener('click',e=>{e.stopPropagation();onEdit(t)});
  el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();onEdit(t)}});
 }
 let defaultKey=Object.keys(fields)[0];
 if(kind==='frames'&&draft.product==='wicket')defaultKey='wicket';
 const edit=button(defaultKey,active,'Изменить размеры');edit.dataset.geometryEdit=id;edit.style.cssText='min-height:44px;width:100%;margin:8px 0';content.prepend(edit);
 if(kind==='frames'){
  for(const fig of content.querySelectorAll('[data-swing-dimension-leaf],[data-swing-envelope-leaf]')){
   const key=fig.querySelector('figcaption')?.textContent.startsWith('Створка')?'gate':'wicket';bind(fig.querySelector('svg'),key);
  }
 }else if(kind==='artGates'){
  for(const fig of content.querySelectorAll('[data-art-envelope]'))bind(fig.querySelector('svg'),fig.dataset.artEnvelope==='Ворота'?'gate':'wicket');
 }else if(kind==='pickets'||kind==='profileFence'){
  for(const side of content.querySelectorAll('[data-fence-dimension-side]')){
   const sideId=kind==='pickets'?side.dataset.fenceDimensionSide:null;
   for(const el of side.querySelectorAll('[data-fence-edit]'))bind(el,el.dataset.fenceEdit,sideId);
   const bar=document.createElement('div');bar.style.cssText='display:flex;flex-wrap:wrap;gap:6px;margin:6px 0';
   for(const key of ['main','gate','wicket','post','openingPost']){
    if(key!=='main'&&!side.querySelector('[data-fence-edit="'+key+'"]'))continue;
    const b=button(key,sideId);b.dataset.geometrySideEdit=key;bar.append(b);
   }
   side.append(bar);
  }
 }else if(kind==='canopy'){
  bind(content.querySelector('[data-canopy-dimension-view="front"]'),'main');bind(content.querySelector('[data-canopy-dimension-view="side"]'),'length');
 }else for(const svg of content.querySelectorAll('svg'))bind(svg,'main');
}
export function mountSavedGeometry(root,items,{onEdit=null}={}){
 const heading=document.createElement('h3');heading.textContent='Размерные схемы';root.append(heading);
 const note=document.createElement('p');note.className='kd-v2-note';note.textContent='Предварительные виды по сохранённым размерам. Расположение изделий на объекте не задано.';root.append(note);
 // Preserve the existing accepted details UI and selector semantics. Draw
 // lazily from the normalized input in the SAME position order as the estimate.
 const seen=new Set();
 for(const row of Array.isArray(items)?items.slice(0,BASKET_LIMIT):[]){
  let source;
  try{source=inputFor(row);if(seen.has(source.id))throw Error('Повтор позиции');seen.add(source.id)}
  catch{const p=document.createElement('p');p.setAttribute('role','status');p.textContent='Размерная схема позиции недоступна: проверьте исходные данные.';root.append(p);continue}
  const {id,kind,draft,adapter}=source;
  const details=document.createElement('details');details.className='details-section';details.dataset.geometryItem=id;details.dataset.geometryKind=kind;details.dataset[adapter.dataset]=id;
  if(kind==='artGates'||kind==='artFences')details.dataset.artKind=kind;
  if(kind==='pickets'||kind==='profileFence')details.dataset.fenceKind=kind;
  const summary=document.createElement('summary');summary.textContent=adapter.title;
  const content=document.createElement('div');details.append(summary,content);
  details.addEventListener('toggle',()=>{
   if(!details.open||content.childElementCount)return;
   try{adapter.mount(content,draft);if(onEdit&&!content.querySelector('[role="status"]'))attachGeometryEdits(content,source,onEdit)}
   catch(e){const p=document.createElement('p');p.setAttribute('role','status');p.textContent='Эскиз недоступен: '+e.message;content.append(p)}
  });
  root.append(details);
 }
}
