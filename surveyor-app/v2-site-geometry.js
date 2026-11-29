import {formatMetres,parseMetres} from './v2-dimension-units.js';
import {objectGeometryManifest,geometryEditTarget} from './v2-geometry.js';
// Site axes: +X right, +Y up in plan; 0 degrees +X, CCW positive.
// All local lengths are derived; placements never override them.
// Explicit surveyed reference point and direction required for each side.
// No inferred corners, post footprints, closed perimeter or automatic product placement.
const finite=n=>typeof n==='number'&&Number.isFinite(n);
function placementFor(p){
 if(!p||typeof p.itemId!=='string'||!['А','Б','В','Г','gate','wicket','main','footprint'].includes(p.sideId)||![p.xMm,p.yMm,p.angleDeg].every(finite)||Math.abs(p.xMm)>1e8||Math.abs(p.yMm)>1e8||p.angleDeg<0||p.angleDeg>=360)throw Error('Укажите начало и измеренное направление стороны');
 return {itemId:p.itemId,sideId:p.sideId,xMm:p.xMm,yMm:p.yMm,angleDeg:p.angleDeg};
}
// Each envelope has its own explicit measured anchor. No gate/wicket spacing,
// sliding travel direction, or existing forged post positions are inferred.
function placementParts(entry){
 const g=entry.geometry,m=g?.model;
 if(!m)return [];
 const line=(sideId,lengthMm,heightMm,editKey,label)=>({sideId,lengthMm,heightMm,editKey,label,spans:[],posts:[],openings:[],openingOrderVerified:true,envelope:true});
 if(g.scope==='independent-side-lines')return m.sides;
 if(entry.kind==='frames')return m.openings.filter(o=>o.kind!=='embeddedWicket').map(o=>line(o.kind,o.clearMm,m.leaves.find(l=>l.kind===o.kind)?.heightMm??null,o.kind,o.kind==='gate'?'Световой проём ворот':'Световой проём калитки'));
 if(entry.kind==='artGates')return m.envelopes.map(o=>line(o.kind,o.widthMm,o.heightMm,o.kind,o.kind==='gate'?'Номинальный габарит ворот':'Номинальный габарит калитки'));
 if(entry.kind==='sliding')return [line('gate',m.openingMm,m.inputHeightMm,'main','Световой проём; откат и хвостовик не размещены')];
 if(entry.kind==='artFences'&&m.outerLengthMm!==null){
  const s=line('main',m.outerLengthMm,m.heightMm,'main','Номинальный ряд секций и новых опор');
  s.spans=m.sections.map(p=>({fromMm:p.fromMm,toMm:p.toMm,widthMm:p.widthMm}));
  s.posts=m.posts.map(p=>({fromMm:p.fromMm,toMm:p.toMm,widthMm:p.toMm-p.fromMm,role:'fence'}));return [s];
 }
 if(entry.kind==='canopy')return [{...line('footprint',m.lengthMm,m.visibleHeightMm,'length','Номинальный габарит по опорам'),depthMm:m.truss.postSpanMm}];
 return [];
}
export function siteGeometryView(items,placements=[]){
 const manifest=objectGeometryManifest(items);
 if(!Array.isArray(placements)||placements.length>200)throw Error('Некорректные привязки');
 const available=new Map(),unplacedProducts=[];
 for(const e of manifest.entries){
  const parts=placementParts(e);
  if(!parts.length){unplacedProducts.push({itemId:e.itemId,kind:e.kind,reason:e.error||(e.kind==='artFences'?'Положение готовых опор неизвестно; измерьте секции':'Нет подтверждённого габарита для привязки')});continue}
  for(const s of parts)available.set(e.itemId+':'+s.sideId,{entry:e,side:s});
 }
 const placed=[],seen=new Set();
 for(const raw of placements){
  const p=placementFor(raw),key=p.itemId+':'+p.sideId,source=available.get(key);
  if(seen.has(key))throw Error('Повторная привязка стороны');
  if(!source)throw Error('Сторона отсутствует в текущем расчёте');
  seen.add(key);
  const s=source.side,radians=p.angleDeg*Math.PI/180,cos=Math.cos(radians),sin=Math.sin(radians);
  const point=t=>({xMm:p.xMm+t*cos,yMm:p.yMm+t*sin});
  const project=(values,role)=>values.map((v,i)=>({elementId:key+':'+role+':'+i,role:v.role||role,from:point(v.fromMm),to:point(v.toMm),widthMm:v.widthMm}));
  const footprint=s.depthMm>0?[[0,0],[s.lengthMm,0],[s.lengthMm,s.depthMm],[0,s.depthMm]].map(([u,v])=>({xMm:p.xMm+u*cos-v*sin,yMm:p.yMm+u*sin+v*cos})):null;
  placed.push({itemId:p.itemId,sideId:p.sideId,kind:source.entry.kind,lengthMm:s.lengthMm,heightMm:s.heightMm??null,start:point(0),end:point(s.lengthMm),angleDeg:p.angleDeg,
    spans:project(s.spans,'span'),posts:project(s.posts,'post'),openings:project(s.openings,'opening'),openingOrderVerified:s.openingOrderVerified,...(s.envelope?{envelope:true,label:s.label,editKey:s.editKey,footprint,depthMm:s.depthMm??null}: {})});
 }
 return {version:1,unit:'mm',status:'preliminary',coordinateSystem:'site-local-xy',canReleaseProduction:false,siteLayoutVerified:false,placed,
   unplacedSides:[...available].filter(([key])=>!seen.has(key)).map(([,v])=>({itemId:v.entry.itemId,sideId:v.side.sideId,lengthMm:v.side.lengthMm,...(v.side.envelope?{label:v.side.label}: {})})),unplacedProducts};
}

// Persist only measured inputs. Reject duplicates, missing sides and extra
// fields on read by rebuilding the canonical shape. Missing legacy plan = empty.
export function normalizeSitePlacements(items,placements=[]){
 siteGeometryView(items,placements);
 return placements.map(placementFor);
}
// A side removed explicitly from the product cannot retain its old placement.
// Other measured starts and directions remain untouched, even after resizing.
export function retainSitePlacements(items,placements=[]){
 if(!Array.isArray(placements)||placements.length>200)throw Error('Некорректные привязки');
 const sides=new Set(siteGeometryView(items).unplacedSides.map(s=>s.itemId+':'+s.sideId));
 const valid=placements.map(placementFor).filter(p=>sides.has(p.itemId+':'+p.sideId));
 return normalizeSitePlacements(items,valid);
}
// A lightweight axonometric preview of the very same measured plan.
// Z=0 is a common reference level, not measured ground or foundation.
export function siteVolumeView(plan){
 const surfaces=[],unshown=[];
 for(const s of plan.placed){
  const h=s.heightMm,key=s.itemId+':'+s.sideId;
  if(!finite(h)||h<=0){unshown.push(key);continue}
  const point=(p,zMm)=>({xMm:p.xMm,yMm:p.yMm,zMm});
  const face=(a,b,role)=>surfaces.push({key,role,points:[point(a,0),point(b,0),point(b,h),point(a,h)]});
  if(s.footprint){
   // Outline only. The top corresponds to nominal visible support height;
   // no roof, posts or structural members are inferred.
   surfaces.push({key,role:'canopy-base',points:s.footprint.map(p=>point(p,0))},{key,role:'canopy-level',points:s.footprint.map(p=>point(p,h))});
   for(const p of s.footprint)surfaces.push({key,role:'canopy-guide',points:[point(p,0),point(p,h)]});
  }else if(s.envelope&&!s.spans.length)face(s.start,s.end,'envelope');
  else{
   for(const p of s.spans)face(p.from,p.to,'span');
   for(const p of s.posts)face(p.from,p.to,'post');
   for(const p of s.openings)face(p.from,p.to,'opening');
  }
 }
 return {version:1,unit:'mm',status:'preliminary',canReleaseProduction:false,surfaces,unshown};
}
function mountSiteVolume(root,plan,azimuth){
 root.replaceChildren();
 const m=siteVolumeView(plan);
 const note=document.createElement('p');note.className='kd-v2-note';note.textContent='Объёмные габариты на условном общем уровне. Без рельефа, кровли, рисунка заполнения, зоны отката и монтажных узлов. Проёмы показаны условно.';root.append(note);
 if(!m.surfaces.length)return;
 const a=azimuth*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 const project=p=>({x:p.xMm*c-p.yMm*s,y:(p.xMm*s+p.yMm*c)*.5-p.zMm,depth:p.xMm*s+p.yMm*c});
 const shapes=m.surfaces.map(f=>({...f,screen:f.points.map(project)}));
 shapes.sort((a,b)=>a.screen.reduce((n,p)=>n+p.depth,0)/a.screen.length-b.screen.reduce((n,p)=>n+p.depth,0)/b.screen.length);
 const pts=shapes.flatMap(f=>f.screen),xs=pts.map(p=>p.x),ys=pts.map(p=>p.y);
 const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const scale=Math.min(360/Math.max(1,maxX-minX),232/Math.max(1,maxY-minY));
 const x=v=>210+(v-(minX+maxX)/2)*scale,y=v=>150+(v-(minY+maxY)/2)*scale;
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.dataset.siteVolume='';svg.setAttribute('viewBox','0 0 420 300');svg.setAttribute('role','img');svg.setAttribute('aria-label','Условные объёмные габариты привязанных изделий');svg.style.cssText='display:block;width:100%;height:auto;background:white';root.append(svg);
 const colors={span:['#e2e8f0','#475569'],post:['#64748b','#334155'],opening:['none','#2563eb'],envelope:['none','#2563eb'],'canopy-base':['none','#64748b'],'canopy-level':['none','#2563eb'],'canopy-guide':['none','#94a3b8']};
 for(const f of shapes){
  const e=document.createElementNS(svg.namespaceURI,f.screen.length===2?'polyline':'polygon');
  e.setAttribute('points',f.screen.map(p=>x(p.x)+','+y(p.y)).join(' '));
  e.setAttribute('fill',colors[f.role][0]);e.setAttribute('stroke',colors[f.role][1]);e.setAttribute('stroke-width','1.2');e.setAttribute('stroke-dasharray',colors[f.role][0]==='none'?'4 3':'none');e.dataset.siteVolumeRole=f.role;e.dataset.siteVolumeKey=f.key;svg.append(e);
 }
 if(m.unshown.length){const p=document.createElement('p');p.textContent='Без объёмного габарита: '+m.unshown.length+' элемент(а), высота неизвестна.';root.append(p)}
}
const fmt=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(n);
export function mountSitePlan(root,items,placements=[],{onEdit=null}={}){
 root.replaceChildren();
 const el=(parent,tag,value)=>{const e=document.createElement(tag);e.textContent=value;parent.append(e);return e};
 try{
  const m=siteGeometryView(items,placements);
  el(root,'p','Предварительный план по заданным координатам. +X вправо, +Y вверх; угол от +X против часовой стрелки. Не монтажный чертёж.').className='kd-v2-note';
  const ids=new Map(items.map((p,i)=>[p.id,i+1]));
  if(m.placed.length){
   const all=m.placed.flatMap(s=>s.footprint||[s.start,s.end]),xs=all.map(p=>p.xMm),ys=all.map(p=>p.yMm);
   const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
   const scale=Math.min(336/Math.max(1,maxX-minX),216/Math.max(1,maxY-minY));
   const x=v=>210+(v-(minX+maxX)/2)*scale,y=v=>150-(v-(minY+maxY)/2)*scale;
   const controls=el(root,'div');controls.style.cssText='display:flex;gap:6px;flex-wrap:wrap;margin:8px 0';
   const button=(label,key)=>{const b=el(controls,'button',label);b.type='button';b.className='btn btn-secondary';b.style.cssText='min-height:44px;flex:1';b.dataset.siteView=key;return b};
   const planButton=button('2D · план','plan'),volumeButton=button('3D · габариты','volume'),rotate=button('Повернуть','rotate');
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.dataset.sitePlan='';svg.setAttribute('viewBox','0 0 420 300');svg.setAttribute('role',onEdit?'group':'img');svg.setAttribute('aria-label','План явно привязанных элементов, вид сверху');svg.style.cssText='display:block;width:100%;height:auto;background:white';root.append(svg);
   const node=(tag,attrs,value)=>{const e=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(value!==undefined)e.textContent=value;svg.append(e);return e};
   const line=(p,q,attrs)=>node('line',{x1:x(p.xMm),y1:y(p.yMm),x2:x(q.xMm),y2:y(q.yMm),...attrs});
   const editLine=(s,p,key,attrs)=>{
    const visible=line(p.from,p.to,attrs),t=onEdit&&geometryEditTarget(s.itemId,s.kind,key,s.sideId);
    if(t){
     const hit=line(p.from,p.to,{stroke:'transparent','stroke-width':14,'pointer-events':'stroke','data-site-edit':key,'data-site-item':s.itemId,'data-site-side-id':s.sideId});
     hit.style.cursor='pointer';hit.setAttribute('aria-hidden','true');hit.onclick=()=>onEdit(t);
     visible.setAttribute('pointer-events','none');
    }
   };
   for(const s of m.placed){
    if(s.footprint){const points=s.footprint.map(p=>x(p.xMm)+','+y(p.yMm)).join(' ');node('polygon',{points,fill:'#dbeafe','fill-opacity':.35,stroke:'#2563eb','stroke-dasharray':'5 3','data-site-footprint':s.itemId});for(let i=0;i<4;i++)editLine(s,{from:s.footprint[i],to:s.footprint[(i+1)%4]},i%2===0?s.editKey:'main',{stroke:'#2563eb','stroke-width':1,'data-site-role':'envelope'})}
    else if(s.envelope&&!s.spans.length)editLine(s,{from:s.start,to:s.end},s.editKey,{stroke:'#2563eb','stroke-width':3,'stroke-dasharray':'5 3','data-site-role':'envelope'});
    for(const p of s.spans)editLine(s,p,'main',{stroke:'#475569','stroke-width':3,'data-site-role':'span'});
    for(const p of s.posts)editLine(s,p,p.role==='opening'?'openingPost':'post',{stroke:'#334155','stroke-width':5,'data-site-role':'post'});
    for(const o of s.openings)editLine(s,o,o.role,{stroke:'#2563eb','stroke-width':3,'stroke-dasharray':'5 3','data-site-role':o.role});
    node('circle',{cx:x(s.start.xMm),cy:y(s.start.yMm),r:3,fill:'#111827',stroke:'none'});
    node('text',{x:x((s.start.xMm+s.end.xMm)/2),y:y((s.start.yMm+s.end.yMm)/2)-8,'text-anchor':'middle','font-size':11,fill:'#111827',stroke:'none'},'№'+ids.get(s.itemId)+' / '+(s.label?({'gate':'Ворота','wicket':'Калитка','main':'Секции','footprint':'Навес'}[s.sideId]):s.sideId));
   }
   node('path',{d:'M18 42V18 M18 42H42',stroke:'#111827',fill:'none','stroke-width':1.4});node('text',{x:46,y:45,fill:'#111827',stroke:'none','font-size':10},'X');node('text',{x:15,y:13,fill:'#111827',stroke:'none','font-size':10},'Y');
   const volume=el(root,'div');volume.dataset.siteVolumePanel='';volume.hidden=true;let azimuth=45;
   function switchView(isVolume){svg.style.display=isVolume?'none':'block';volume.hidden=!isVolume;rotate.hidden=!isVolume;planButton.setAttribute('aria-pressed',String(!isVolume));volumeButton.setAttribute('aria-pressed',String(isVolume));if(isVolume)mountSiteVolume(volume,m,azimuth)}
   planButton.onclick=()=>switchView(false);volumeButton.onclick=()=>switchView(true);rotate.onclick=()=>{azimuth=(azimuth+90)%360;mountSiteVolume(volume,m,azimuth)};switchView(false);
   for(const s of m.placed){const row=el(root,'p','№'+ids.get(s.itemId)+' · '+s.sideId+': '+fmt(s.lengthMm)+' мм · начало ('+fmt(s.start.xMm)+'; '+fmt(s.start.yMm)+') · конец ('+fmt(s.end.xMm)+'; '+fmt(s.end.yMm)+') · '+fmt(s.angleDeg)+'°');row.dataset.sitePlaced=s.itemId+':'+s.sideId;if(s.label)el(root,'small',s.label+(s.depthMm?' · '+fmt(s.lengthMm)+' × '+fmt(s.depthMm)+' мм':'')+'. Не монтажная раскладка.');if(!s.openingOrderVerified)el(root,'small','Порядок проёмов условный.');
    if(onEdit){const bar=el(root,'div');bar.style.cssText='display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 12px';
     const keys=s.envelope?[s.editKey,...(s.footprint?['main']:[])]:['main',...new Set(s.openings.map(o=>o.role)),...(s.posts.some(p=>p.role!=='opening')?['post']:[]),...(s.posts.some(p=>p.role==='opening')?['openingPost']:[])];
     for(const key of keys){const t=geometryEditTarget(s.itemId,s.kind,key,s.sideId);if(!t)continue;const b=el(bar,'button',t.label);b.type='button';b.className='btn btn-secondary';b.style.minHeight='44px';b.dataset.siteEditButton=key;b.dataset.siteItem=s.itemId;b.dataset.siteSideId=s.sideId;b.setAttribute('aria-label',t.label+' · №'+ids.get(s.itemId)+' · '+s.sideId);b.onclick=()=>onEdit(t)}
    }
   }
  }else el(root,'p','Нет привязанных элементов. План не построен.').dataset.siteEmpty='';
  for(const s of m.unplacedSides)el(root,'p','№'+ids.get(s.itemId)+' · '+(s.label||s.sideId)+' — начало и направление не указаны.').dataset.siteUnplaced=s.itemId+':'+s.sideId;
  for(const p of m.unplacedProducts)el(root,'p','№'+ids.get(p.itemId)+' — '+p.reason).dataset.siteUnplacedProduct=p.itemId;
  el(root,'small','Опоры показаны номинальными отрезками, не фактическими контурами. Стыки, пересечения и монтаж не подтверждены.');
 }catch(error){el(root,'p','План недоступен: '+error.message).setAttribute('role','status')}
}

// Explicit apply/remove, no inferred coordinates and no second editable geometry.
export function mountSitePlacementEditor(root,items,initial,{onChange,onEdit=null,disabled=false}={}){
 let placements=normalizeSitePlacements(items,initial);
 const make=(tag,parent,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;parent.append(e);return e};
 root.replaceChildren();
 const note=make('p',root,'Выберите элемент, введите измеренное начало X/Y (м) и угол от 0 до менее 360°. Для навеса направление вдоль длины, ширина влево от направления (+90°). Начало можно задать в точке 0;0.');note.className='kd-v2-note';
 const view=make('div',root),state=siteGeometryView(items),selectLabel=make('label',root,'Элемент для привязки'),select=make('select',selectLabel);select.dataset.siteSide='';
 const productNames={pickets:'Евроштакетник',profileFence:'Профнастил',frames:'Каркасы',sliding:'Откатные ворота',artGates:'Ворота Арт.',artFences:'Забор Арт.',canopy:'Навес'};
 const names=new Map(items.map((row,i)=>[row.id,'№'+(i+1)+' · '+productNames[row.kind]]));
 for(const s of state.unplacedSides){const o=make('option',select,names.get(s.itemId)+' · '+(s.label||s.sideId));o.value=s.itemId+':'+s.sideId}
 if(!select.options.length){selectLabel.hidden=true;mountSitePlan(view,items,placements);return}
 const fields=make('div',root);fields.className='kd-product-grid';
 const input=(key,title)=>{const l=make('label',fields,title),e=make('input',l);e.type=key==='angleDeg'?'number':'text';e.step='any';e.inputMode='decimal';if(key!=='angleDeg'){e.dataset.dimensionUnit='m';e.maxLength=18}e.dataset.siteField=key;return e};
 const x=input('xMm','X, м'),y=input('yMm','Y, м'),angle=input('angleDeg','Угол, °');
 const apply=make('button',root,'Применить привязку');apply.type='button';apply.className='kd-v2-action primary';apply.dataset.siteApply='';
 const remove=make('button',root,'Убрать привязку');remove.type='button';remove.className='kd-v2-action';remove.dataset.siteRemove='';
 const status=make('p',root);status.setAttribute('role','status');status.dataset.siteStatus='';
 const key=p=>p.itemId+':'+p.sideId;
 function show(){const p=placements.find(p=>key(p)===select.value);x.value=formatMetres(p?.xMm);y.value=formatMetres(p?.yMm);angle.value=p?.angleDeg??'';remove.disabled=disabled||!p;mountSitePlan(view,items,placements,{onEdit:disabled?null:onEdit})}
 function commit(next){
  try{const clean=normalizeSitePlacements(items,next);if(onChange?.(clean)!==true)throw Error('Не удалось записать привязку. Проверьте хранилище.');placements=clean;show();status.textContent='Привязка сохранена в черновике.'}
  catch(e){status.textContent=e.message}
 }
 select.onchange=()=>{status.textContent='';show()};
 apply.onclick=()=>{
  if(disabled)return;
  if([x,y,angle].some(e=>e.value.trim()==='')){status.textContent='Введите все три значения.';return}
  const previous=placements.find(p=>key(p)===select.value);
  // Unchanged legacy coordinates can contain fractional millimetres. Keep their
  // original numeric value when only the angle or the other coordinate changes.
  const read=(field,old)=>old!==undefined&&field.value===formatMetres(old)?old:Number(parseMetres(field.value));
  const xMm=read(x,previous?.xMm),yMm=read(y,previous?.yMm);
  if(!Number.isFinite(xMm)||!Number.isFinite(yMm)){status.textContent='Укажите X и Y в метрах с точностью до 0,001 м.';return}
  const [itemId,sideId]=select.value.split(':');
  commit([...placements.filter(p=>key(p)!==select.value),{itemId,sideId,xMm,yMm,angleDeg:Number(angle.value)}]);
 };
 remove.onclick=()=>{if(!disabled)commit(placements.filter(p=>key(p)!==select.value))};
 for(const e of [select,x,y,angle,apply])e.disabled=disabled;
 show();
}
