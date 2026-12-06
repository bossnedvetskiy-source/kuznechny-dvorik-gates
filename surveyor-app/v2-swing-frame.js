import {mountSheetSpecFields,sheetMaterialFor} from './v2-sheet-spec.js';
import {formatMetres,parseMetres,dimensionInputAttrs,displayDimension,readDimension,measuredMetres} from './v2-dimension-units.js';
const METRE_FIELDS=["gateWidthMm","gateHeightMm","wicketWidthMm","wicketHeightMm","wicketOffsetMm"];
import {simpleGateGeometry,simpleGateFill,simpleGateExtras,SWING_RECEIVER_MODE,SERIAL_SWING_CONSTRUCTION_VERSION,SERIAL_SWING_REAR_EXTRA_MM,serialSwingNominalGeometry,serialSwingCutRegister,serialSwingInnerCutPreview,serialBuiltInWicketPlacement,serialBuiltInKnownRegister,serialBuiltInFullHeightGeometry,serialSwingConstruction,swingReceiverDimensions} from './simple-gate-engine.js';
import {calculatedSwingEnvelope} from './3d-gate-frame.js';
// Serial unfilled swing frames. Dimensions are clear openings between posts.
// Geometry/material estimate only. Never use illustrative lengths as a cut list.
export const BUILT_IN_GEOMETRY_VERSION='serialBuiltInFullHeight60V2';
export const SWING_DEFAULTS=Object.freeze({
  product:'set',gateWidthMm:3400,gateHeightMm:1800,wicketWidthMm:1000,wicketHeightMm:1800,
  profile:'40x25x2',gapMode:'sideClearance',purpose:'sheet',diagonal:'40x25x2',paint:false,hinges:false,lock:false,bolts:false,posts:false,includeReceivers:true,includeRearClosure:true,
  wicketType:'separate',builtInGeometryVersion:'',wicketSide:'left',wicketPositionMode:'center',wicketOffsetMm:100,fill:'none',postType:'none',wicketPosition:'adjacent',manualPosts:'',link:false,installation:'none'
});
export const SERIAL_PURPOSE_LABELS=Object.freeze({sheet:'Под профнастил',single:'Под однорядный штакетник',chess:'Под шахматку',louver:'Под жалюзи',universal:'Универсальный каркас'});
const int=v=>(typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isSafeInteger(Number(v));
export function swingFramePlan(input={}){
  const state={...SWING_DEFAULTS,...input},errors=[],fieldErrors={};
  if(!['set','gate','wicket'].includes(state.product))errors.push('Выберите изделие.');
  if(!['40x25x2','25x25x1.5'].includes(state.diagonal))errors.push('Выберите профиль диагонали.');
  for(const k of ['paint','hinges','lock','bolts','posts','includeReceivers','includeRearClosure'])if(typeof state[k]!=='boolean')errors.push('Некорректная комплектация.');
  const gate=state.product!=='wicket',wicket=state.product!=='gate';
  const built=state.wicketType==='builtIn';
  if(!['',BUILT_IN_GEOMETRY_VERSION].includes(state.builtInGeometryVersion))errors.push('Неизвестная версия узла калитки.');
  if(!['separate','builtIn'].includes(state.wicketType))errors.push('Выберите тип калитки.');
  if(built&&(state.product!=='set'||state.diagonal!=='40x25x2'))errors.push('Встроенная калитка доступна только в комплекте по схеме Excel.');
  for(const [enabled,w,h,gap] of [[gate,'gateWidthMm','gateHeightMm',60],[wicket,'wicketWidthMm','wicketHeightMm',40]]){
    if(!enabled)continue;
    for(const [field,min] of [[w,gap],[h,80]]){
      if(!int(state[field])||Number(state[field])<=min){
        const msg='Введите размер больше '+String(min/1000).replace('.',',')+' м с точностью до 0,001 м.';
        fieldErrors[field]=msg;errors.push(msg);
      }
    }
  }
  if(state.gapMode===SERIAL_SWING_CONSTRUCTION_VERSION){
    if(state.link||state.installation!=='none'||state.postType!=='none'||state.manualPosts!==''||state.posts)errors.push('Новая схема: без столбов, связки и монтажа. Для старой сметы вернитесь к прежней схеме.');
    if(errors.length)return {errors:[...new Set(errors)],fieldErrors,leaves:[],materials:[],total:null};
    try{
      const input={...state,widthMm:Number(state.gateWidthMm),heightMm:Number(state.gateHeightMm),wicketWidthMm:Number(state.wicketWidthMm),wicketHeightMm:Number(state.wicketHeightMm)};
      if(built){
        const placement=serialBuiltInWicketPlacement({...input,wicketOffsetMm:Number(state.wicketOffsetMm)});
        const construction=serialSwingConstruction(input),receiverGeometry=swingReceiverDimensions({...input,product:'gate',wicketType:'separate'});
        // Explicit version marker: never silently reinterpret a saved V1 zone.
        const calculated=state.builtInGeometryVersion===BUILT_IN_GEOMETRY_VERSION&&placement.topology?serialBuiltInFullHeightGeometry({...input,wicketOffsetMm:Number(state.wicketOffsetMm)}):null;
        const {register,...geometry}=calculated??{};
        const totals=register?.nominalTotalsMm;
        const materials=totals?Object.entries(totals).filter(([,mm])=>mm>0).map(([profile,mm])=>({profile,mm,nominal:true,role:profile==='60x40x2'?'Основной каркас':profile==='20x20x1.5'?'Внутренние рамки':'Задняя закрывашка'})):[];
        return {errors:[],leaves:[{kind:'gate',width:placement.leafWidthMm,height:placement.leafHeightMm},{kind:'gate',width:placement.leafWidthMm,height:placement.leafHeightMm}],materials,builtInPlacement:placement,...(calculated?{builtInGeometry:geometry}:{}),cutRegister:register??serialBuiltInKnownRegister({...input,wicketOffsetMm:Number(state.wicketOffsetMm)}),receiverGeometry,profileDepthMm:construction.outer.depthMm,total:null,quoteInput:null,rearNeedsJoin:state.includeRearClosure&&Number(state.gateWidthMm)+SERIAL_SWING_REAR_EXTRA_MM>6000,configuration:state,paint:state.paint,
          accessories:{hinges:state.hinges?6:0,lock:state.lock?1:0,bolts:state.bolts?1:0,posts:0}};
      }
      const g=serialSwingNominalGeometry(input),cutRegister=serialSwingCutRegister(input),innerCut=serialSwingInnerCutPreview(input);
      const leaves=g.leaves.map(l=>({kind:l.kind,width:l.widthMm,height:l.heightMm}));
      const materials=[{profile:state.profile,mm:g.mainNominalMm??g.outerNominalMm,nominal:true,role:'Основной каркас'}];
      if(g.innerNominalMm)materials.push({profile:'20x20x1.5',mm:innerCut.totalMm??g.innerNominalMm,nominal:true,role:'Внутренняя рамка'});
      if(cutRegister.rearFullKitNominalMm!==null)materials.push({profile:'40x20x2',mm:cutRegister.rearFullKitNominalMm,nominal:true,role:'Задний комплект (закрывашка включена)'});
      else if(g.rear?.closureNominalMm)materials.push({profile:'40x20x2',mm:g.rear.closureNominalMm,nominal:true,role:g.rear.bolts?'Задняя закрывашка (частичный расход)':'Задняя закрывашка'});
      return {errors:[],leaves,materials,serialGeometry:g,cutRegister,receiverGeometry:g.receiverGeometry,total:null,quoteInput:null,rearNeedsJoin:(g.rear?.closureNominalMm??0)>6000,configuration:state,paint:state.paint,
        accessories:{hinges:state.hinges?leaves.length*2:0,lock:state.lock&&wicket?1:0,bolts:state.bolts&&gate?1:0,posts:0}};
    }catch(error){return {errors:[error.message],fieldErrors:METRE_FIELDS.includes(error.field)?{[error.field]:error.message}:{},leaves:[],materials:[],total:null}}
  }
  if(state.gapMode===SWING_RECEIVER_MODE){
    if(state.diagonal!=='40x25x2'||state.fill!=='none'||state.link||state.installation!=='none'||state.postType!=='none'||state.manualPosts!=='')errors.push('Новая схема пока для каркасов без заполнения, связки, столбов и монтажа.');
    if(state.posts)errors.push('Столбы пока не входят в новую схему.');
    if(errors.length)return {errors:[...new Set(errors)],fieldErrors,leaves:[],materials:[],total:null};
    try{
      const g=simpleGateGeometry({product:state.product,profile:state.profile,wicketType:state.wicketType,gapMode:state.gapMode,includeReceivers:state.includeReceivers,includeRearClosure:state.includeRearClosure,widthMm:Number(state.gateWidthMm),heightMm:Number(state.gateHeightMm),wicketWidthMm:Number(state.wicketWidthMm),wicketHeightMm:Number(state.wicketHeightMm)});
      const leaves=[];
      if(gate)for(let i=0;i<2;i++)leaves.push({kind:'gate',width:g.leafWidthMm,height:Number(state.gateHeightMm)});
      if(wicket)leaves.push({kind:'wicket',width:g.wicketLeafWidthMm,height:Number(state.wicketHeightMm)});
      const materials=[{profile:state.profile,mm:g.main.actualMm,stock:g.main.count}];
      if(g.inner.count)materials.push({profile:'20x20x1.5',mm:g.inner.actualMm,stock:g.inner.count});
      if(g.rearActualMm)materials.push({profile:'40x20x2',mm:g.rearActualMm,stock:g.rearPurchaseMm/6000});
      return {errors:[],leaves,materials,receiverGeometry:g.receiverGeometry,total:null,quoteInput:null,rearNeedsJoin:g.rearNeedsJoin,configuration:state,paint:state.paint,
        accessories:{hinges:state.hinges?leaves.length*2:0,lock:state.lock&&wicket?1:0,bolts:state.bolts&&gate?1:0,posts:0}};
    }catch(error){return {errors:[error.message],fieldErrors:METRE_FIELDS.includes(error.field)?{[error.field]:error.message}:{},leaves:[],materials:[],total:null}}
  }
  if(!['60x40x2','40x40x2','40x25x2'].includes(state.profile)||!['excel','sideClearance'].includes(state.gapMode))errors.push('Выберите профиль и зазоры.');
  if(state.product!=='set'&&state.profile!=='40x25x2')errors.push('Профили 60×40 и 40×40 пока проверены только для комплекта.');
  const leaves=[];
  if(!errors.length){
    if(gate)for(let i=0;i<2;i++)leaves.push({kind:'gate',width:(Number(state.gateWidthMm)-(state.gapMode==='excel'?20:60))/2,height:Number(state.gateHeightMm)});
    if(wicket)leaves.push({kind:built?'embeddedWicket':'wicket',width:Number(state.wicketWidthMm)-(state.gapMode==='excel'?10:40),height:Number(state.wicketHeightMm)});
    if(leaves.some(x=>x.width<=80))errors.push('Недостаточная ширина полотна.');
  }
  if(errors.length)return {errors:[...new Set(errors)],fieldErrors,leaves:[],materials:[],total:null};
  if(state.product==='set'&&state.diagonal==='40x25x2'){
    try{
      const config={widthMm:Number(state.gateWidthMm),heightMm:Number(state.gateHeightMm),wicketWidthMm:Number(state.wicketWidthMm),wicketHeightMm:Number(state.wicketHeightMm),profile:state.profile,gapMode:state.gapMode,wicketType:state.wicketType,fill:state.fill,paint:state.paint,postType:state.postType,wicketPosition:state.wicketPosition,manualPosts:state.manualPosts===''?'':Number(state.manualPosts),link:state.link,installation:state.installation};
      const g=simpleGateGeometry(config),fill=simpleGateFill(config),extras=simpleGateExtras(config);
      const materials=[{profile:state.profile,mm:g.main.actualMm,stock:g.main.count}];
      if(g.inner.count)materials.push({profile:'20x20x1.5',mm:g.inner.actualMm,stock:g.inner.count});
      materials.push({profile:'40x20x2',mm:g.rearActualMm,stock:g.rearPurchaseMm/6000});
      return {errors:[],leaves,materials,fill,extras,builtIn:g.builtIn,embeddedOpeningMm:g.builtIn?config.wicketWidthMm:null,total:null,quoteInput:config,workbookGeometry:true,rearNeedsJoin:g.rearNeedsJoin,
        accessories:{hinges:state.hinges?6:0,lock:state.lock?1:0,bolts:state.bolts?1:0,posts:0},paint:state.paint,configuration:state};
    }catch(error){return {errors:[error.message],fieldErrors:METRE_FIELDS.includes(error.field)?{[error.field]:error.message}:{},leaves:[],materials:[],total:null}}
  }
  if(state.profile!=='40x25x2')return {errors:['Для этого профиля используется схема диагоналей из Excel.'],leaves:[],materials:[],total:null};
  // Gross geometric stock estimate: full perimeter plus full-width midrail
  // and outside corner diagonal. Actual cuts depend on joint/end treatment.
  const perimeter=leaves.reduce((n,x)=>n+2*(x.width+x.height),0);
  const rail=leaves.reduce((n,x)=>n+x.width,0);
  const diagonal=leaves.reduce((n,x)=>n+Math.hypot(x.width,x.height),0);
  const materials=[{profile:'40x25x2',mm:perimeter+rail+(state.diagonal==='40x25x2'?diagonal:0)}];
  if(state.diagonal!=='40x25x2')materials.push({profile:state.diagonal,mm:diagonal});
  return {errors:[],leaves,materials,perimeter,rail,diagonal,total:null,
    accessories:{hinges:state.hinges?leaves.length*2:0,lock:state.lock&&wicket?1:0,bolts:state.bolts&&gate?1:0,posts:state.posts?(gate&&wicket?3:2):0},
    paint:state.paint,configuration:state};
}
// Stage 3: one read-only dimension projection of the existing calculation.
 // No axis-to-axis conversion, no inferred distribution of the gap, no
 // fabrication profile cuts or assumed placement of the embedded wicket.
export function swingDimensionModel(input={}){
  return swingDimensionModelFromPlan(swingFramePlan(input));
}
// Both the compact view and the detailed drawing consume the same calculated
// plan already used for the material rows. No second sizing formula.
function swingDimensionModelFromPlan(p){
  if(p.errors.length)throw Error(p.errors.join(' '));
  const c=p.configuration,leaves=p.leaves.map((l,i)=>({kind:l.kind,index:i+1,widthMm:l.width,heightMm:l.height}));
  const gates=leaves.filter(l=>l.kind==='gate'),wicket=leaves.find(l=>l.kind==='wicket'||l.kind==='embeddedWicket');
  const openings=[];
  if(gates.length)openings.push({kind:'gate',clearMm:Number(c.gateWidthMm),leafWidthSumMm:gates.reduce((n,l)=>n+l.widthMm,0),totalGapMm:Number(c.gateWidthMm)-gates.reduce((n,l)=>n+l.widthMm,0)});
  if(wicket)openings.push({kind:wicket.kind,clearMm:Number(c.wicketWidthMm),leafWidthSumMm:wicket.widthMm,totalGapMm:Number(c.wicketWidthMm)-wicket.widthMm});
  return {version:1,unit:'mm',status:'preliminary',canReleaseProduction:false,profile:c.profile,gapMode:c.gapMode,leaves,openings,...(p.receiverGeometry?{receiverGeometry:p.receiverGeometry}:{}),...(p.serialGeometry?{serialGeometry:p.serialGeometry,cutRegister:p.cutRegister}:{}),...(p.builtInPlacement?{builtInPlacement:p.builtInPlacement,profileDepthMm:p.profileDepthMm,cutRegister:p.cutRegister,...(p.builtInGeometry?{builtInGeometry:p.builtInGeometry}:{})}:{})};
}

 // Visual member projection only: dimensions come from the shared V2 geometry.
 // The illustrated hinge side is not a fabrication specification.
 function approvedBuiltInMembers(model,leaf){
   const d=model.builtInGeometry,p=model.builtInPlacement;
   if(!d)return [];
   const a=[],face=40,q=20,w=leaf.widthMm,h=leaf.heightMm;
   const bar=(role,x,y,width,height,zone='')=>{if(width>0&&height>0)a.push({role,x,y,width,height,zone,inner:role.startsWith('inner')})};
   const outer=(role,x,y,W,H)=>{
     bar(role,x,y,W,face);bar(role,x,y+H-face,W,face);
     bar(role,x,y+face,face,H-2*face);bar(role,x+W-face,y+face,face,H-2*face);
   };
   const inner=(x,y,W,H,zone,split=false)=>{
     bar('inner-side',x,y,q,H,zone);bar('inner-side',x+W-q,y,q,H,zone);
     bar('inner-horizontal',x+q,y,W-2*q,q,zone);bar('inner-horizontal',x+q,y+H-q,W-2*q,q,zone);
     bar('inner-middle',x+q,y+(H-q)/2,W-2*q,q,zone);
     if(split){bar('inner-split',x+(W-q)/2,y+q,q,(H-3*q)/2,zone);bar('inner-split',x+(W-q)/2,y+(H+q)/2,q,(H-3*q)/2,zone)}
   };
   outer('outer',0,0,w,h);
   if(p.leafIndex!==leaf.index){
     const rows=model.cutRegister.rows.filter(r=>r.leafIndex===leaf.index);
     if(rows.some(r=>r.role==='inner-sideVertical'))inner(face,face,w-2*face,h-2*face,'ordinary',rows.some(r=>r.role==='inner-splitCentralVertical'));
     return a;
   }
   const x=p.leftMm,y=face,opening=d.opening,door=d.door;
   bar('jamb',x,y,face,d.jambs.lengthMm);
   bar('jamb',x+face+opening.widthMm,y,face,d.jambs.lengthMm);
   const dx=x+face+(p.wicketSide==='left'?d.gapsMm.hinge:d.gapsMm.lock),dy=y+d.gapsMm.top;
   outer('door',dx,dy,door.widthMm,door.heightMm);
   if(model.cutRegister.geometryComplete){
     const [left,middle,right]=d.zones;
     inner(face,y,left.widthMm,left.heightMm,left.id);
     inner(dx+face,dy+face,middle.widthMm,middle.heightMm,middle.id);
     inner(x+face+opening.widthMm+face,y,right.widthMm,right.heightMm,right.id);
   }
   return a;
 }

// A separate, deliberately not-to-scale connection diagram. Its equal
// visual side cells are symbolic; measured positions remain in the dimension
// drawing. Dashed edges mark symbolic jamb/door positions and clearances.
function builtInTopologyFigure(placement){
  const figure=document.createElement('figure');
  figure.dataset.builtInTopology=placement.topology.version;
  figure.dataset.leafIndex=String(placement.leafIndex);
  figure.style.cssText='margin:8px 0 12px;max-width:420px';
  const cap=document.createElement('figcaption');
  cap.textContent='Створка '+placement.leafIndex+' · принципиальная схема, без масштаба';
  figure.append(cap);
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 360 190');svg.setAttribute('role','img');
  svg.setAttribute('aria-label','Цельные верх и порог створки, три отдельные рамки 20×20; стойки и полотно условно');
  svg.style.cssText='display:block;width:100%;height:auto;background:white';
  const add=(tag,attrs,txt)=>{const n=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(txt!==undefined)n.textContent=txt;svg.append(n);return n};
  add('rect',{x:18,y:28,width:324,height:130,fill:'none',stroke:'#334155','stroke-width':6,'data-existing-outer':''});
  for(const [role,y] of [['existingGateOuterTop',28],['existingGateOuterBottom',158]]){
    add('path',{d:'M18 '+y+'H342',stroke:'#334155','stroke-width':6,'data-existing-boundary':role});
  }
  for(const x of [100,260])add('path',{d:'M'+x+' 33V153',stroke:'#64748b','stroke-width':2,'stroke-dasharray':'4 3','data-unknown-jamb':''});
  add('rect',{x:108,y:37,width:144,height:112,fill:'none',stroke:'#64748b','stroke-width':1.5,'stroke-dasharray':'4 3','data-unknown-door':''});
  const cells=[[28,64],[118,124],[268,64]];
  for(const [i,zone] of placement.topology.zones.entries()){
    const [x,w]=cells[i];
    add('rect',{x,y:45,width:w,height:96,fill:'none',stroke:'#b48142','stroke-width':2,'data-built-in-inner-zone':zone.id});
    add('path',{d:'M'+x+' 93H'+(x+w),stroke:'#b48142','stroke-width':2,'data-independent-middle':zone.id});
    add('text',{x:x+w/2,y:84,'font-size':11,'text-anchor':'middle',fill:'#334155'},i===1?'Калитка':i===0?'Слева':'Справа');
  }
  add('text',{x:180,y:15,'font-size':11,'text-anchor':'middle',fill:'#000'},'Верхняя труба створки');
  add('text',{x:180,y:180,'font-size':11,'text-anchor':'middle',fill:'#000'},'Нижняя труба = порог');
  figure.append(svg);
  const note=document.createElement('p');note.className='kd-v2-note';note.textContent='Охра — независимые рамки 20×20×1,5; пунктир — условные контуры двух стоек и полотна 60×40×2. Размеры и зазоры не утверждены. Это не чертёж для цеха.';
  figure.append(note);return figure;
}
export function mountSwingDimensionSheet(root,input){
  renderSwingDimensionSheet(root,()=>swingDimensionModel(input));
}
function renderSwingDimensionSheet(root,modelSource){
  root.replaceChildren();
  try{
    const model=modelSource();
    const envelope=calculatedSwingEnvelope(model);
    const note=document.createElement('p');note.className='kd-v2-note';note.textContent='Предварительный вид спереди, мм. Без монтажной раскладки зазоров, внутреннего каркаса и раскроя. Не для производства.';
    if(model.receiverGeometry)note.textContent='Предварительные габариты полотен и ответных профилей, мм. Не монтажный чертёж и не раскрой.';
    if(model.serialGeometry)note.textContent='Согласованная схема конструкции, размеры в мм. Допуски и полный раскрой ещё не проверены. НЕ ДЛЯ ПРОИЗВОДСТВА.';
    if(model.builtInPlacement)note.textContent=model.builtInPlacement.topology?'Калитка на всю высоту: верх и порог — трубы створки; три независимые зоны 20×20. Стойки и полотно 60×40×2; размеры и зазоры не рассчитаны. Не для производства.':'Предварительное положение калитки. Высота, порог, стойки и зазоры узла требуют подтверждения. Не для производства.';
    if(model.builtInGeometry)note.textContent='Согласованная геометрия калитки 60×40; размеры в мм. Сторона петель на схеме условная. Полный раскрой и рабочий узел петель требуют проверки. НЕ ДЛЯ ПРОИЗВОДСТВА.';
    root.append(note);
    if(model.builtInPlacement){
      const p=model.builtInPlacement,block=document.createElement('section');block.dataset.builtInDimensions='';
      const heading=document.createElement('p');heading.textContent='Створка '+p.leafIndex+' · горизонтальная привязка запрошенной зоны, мм';block.append(heading);
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','0 0 360 52');svg.setAttribute('role','img');svg.setAttribute('aria-label','Три горизонтальных отрезка запрошенной зоны, не размеры деталей');svg.style.cssText='display:block;width:100%;height:auto;background:white';
      const add=(tag,attrs,txt)=>{const n=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(txt!==undefined)n.textContent=txt;svg.append(n)};
      const scale=320/p.leafWidthMm,values=[p.leftMm,p.requestedWidthMm,p.rightMm];let x=20;
      for(const [i,n] of values.entries()){
        const w=n*scale;add('rect',{x,y:12,width:w,height:20,fill:i===1?'#e7c89e':'#f1f5f9',stroke:'#334155','stroke-width':1,'data-zone-segment':i,'data-mm':n});
        if(w>=20)add('text',{x:x+w/2,y:26,'font-size':11,'text-anchor':'middle',fill:'#000'},String(i+1));
        x+=w;
      }
      add('text',{x:180,y:46,'font-size':11,'text-anchor':'middle',fill:'#000'},'Створка: '+String(p.leafWidthMm)+' мм');block.append(svg);
      const fmt=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(n);
      for(const [i,label] of ['1. От левого края','2. Ширина зоны','3. До правого края'].entries()){
        const row=document.createElement('div');row.className='kd-product-row';row.dataset.builtInDimension=String(i);
        const span=document.createElement('span');span.textContent=label;const b=document.createElement('b');b.textContent=fmt(values[i])+' мм';row.append(span,b);block.append(row);
      }
      const msg=document.createElement('p');msg.className='kd-v2-note';msg.textContent='Запрошенная высота: '+fmt(p.requestedHeightMm)+' мм. '+(p.topology?'Вариант на всю высоту, не высота полотна.':'Вертикальное положение не определено.')+' Чистый проём и размеры деталей пока не утверждены.';
      if(model.builtInGeometry){
        const d=model.builtInGeometry;
        msg.textContent='Ширина зоны включает обе стойки. Верх и порог — трубы створки. Номинальные зазоры: верх 10, низ 10, петли 0, замок 10 мм.';
        for(const [key,label,value] of [['opening','Чистый проём',fmt(d.opening.widthMm)+' × '+fmt(d.opening.heightMm)+' мм'],['door','Полотно калитки',fmt(d.door.widthMm)+' × '+fmt(d.door.heightMm)+' мм'],['jambs','Стойки 60×40',d.jambs.count+' × '+fmt(d.jambs.lengthMm)+' мм']]){
          const row=document.createElement('div');row.className='kd-product-row';row.dataset.builtInApproved=key;
          const span=document.createElement('span');span.textContent=label;const b=document.createElement('b');b.textContent=value;row.append(span,b);block.append(row);
        }
      }
      block.append(msg);root.append(block);
    }
    if(model.builtInPlacement?.topology&&!model.builtInGeometry)root.append(builtInTopologyFigure(model.builtInPlacement));
    const labels={gate:'Ворота',wicket:'Калитка',embeddedWicket:'Встроенная калитка'};
    const fmt=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(n);
    for(const o of model.openings){
      const p=document.createElement('p');p.dataset.swingOpening=o.kind;
      p.textContent=labels[o.kind]+': проём '+fmt(o.clearMm)+' мм · сумма ширин полотен '+fmt(o.leafWidthSumMm)+' мм · суммарная разница '+fmt(o.totalGapMm)+' мм';
      root.append(p);
    }
    if(model.receiverGeometry){
      const g=model.receiverGeometry,block=document.createElement('div');block.dataset.swingReceivers='';
      const heading=document.createElement('p');heading.textContent=g.includeReceivers?'Ответные профили · '+g.receivers.length+' шт. · '+fmt(g.receiverTotalMm)+' мм (включены в основной профиль)':'Ответные профили не входят в комплект. Полотна увеличены на их ширину.';block.append(heading);
      for(const o of model.openings){
        const p=g.receiverWidthMm;
        if(p===undefined)continue;
        const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
        svg.setAttribute('viewBox','0 0 360 112');svg.setAttribute('role','img');svg.setAttribute('aria-label','Номинальная схема проёма '+labels[o.kind]);svg.style.cssText='display:block;width:100%;height:auto;background:white';
        const add=(tag,attrs,txt)=>{const n=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(txt!==undefined)n.textContent=txt;svg.append(n);return n};
        const k=300/o.clearMm,x=n=>30+n*k;
        const gap=o.kind==='gate'?g.gateGapMm:g.wicketLockGapMm;
        const spans=o.kind==='gate'?[['receiver',p],['leaf',g.leafWidthMm],['gap',gap],['leaf',g.leafWidthMm],['receiver',p]]:[['receiver',p],['leaf',g.wicketLeafWidthMm],['gap',gap],['receiver',p]];
        let pos=0;
        for(const [kind,width] of spans){
          if(kind!=='gap'&&width>0)add('rect',{x:x(pos),y:25,width:width*k,height:48,fill:kind==='receiver'?(g.includeReceivers?'#d58a32':'none'):'#f5f5f5',stroke:'#20262d','stroke-width':kind==='receiver'?0.7:1.2,'stroke-dasharray':kind==='receiver'&&!g.includeReceivers?'2 2':'none','data-receiver-part':kind==='receiver'?(g.includeReceivers?'yes':'reserved'):'no'});
          if(kind==='leaf')add('text',{x:x(pos+width/2),y:54,'text-anchor':'middle','font-size':11,fill:'#000'},fmt(width));
          pos+=width;
        }
        add('text',{x:180,y:15,'text-anchor':'middle','font-size':11,fill:'#000'},labels[o.kind]+' · '+fmt(o.clearMm)+' мм');
        add('text',{x:180,y:91,'text-anchor':'middle','font-size':10,fill:'#000'},(g.includeReceivers?'2 × '+fmt(p)+' мм · ':'Без ответок · ')+(o.kind==='gate'?'стык ':'замок ')+fmt(gap)+' мм');
        add('text',{x:180,y:105,'text-anchor':'middle','font-size':9,fill:'#000'},'Петли калитки условно слева · только ширина');
        block.append(svg);
      }
      root.append(block);
    }
    // Default remains the accepted front view. A lightweight axonometric
    // view of the exact same dimensions needs no WebGL/network resources.
    const controls=document.createElement('div');controls.style.cssText='display:flex;gap:6px;flex-wrap:wrap;margin:8px 0';
    const front=document.createElement('button'),volume=document.createElement('button');
    for(const [b,label,value] of [[front,'Вид спереди','front'],[volume,'3D · габариты','volume']]){
      b.type='button';b.className='btn btn-secondary';b.textContent=label;b.dataset.swingView=value;b.style.cssText='flex:1;min-height:44px';controls.append(b);
    }
    front.setAttribute('aria-pressed','true');volume.setAttribute('aria-pressed','false');root.append(controls);
    const frontViews=document.createElement('div'),volumeViews=document.createElement('div');
    frontViews.dataset.swingFrontViews='';volumeViews.dataset.swingVolumeViews='';volumeViews.hidden=true;root.append(frontViews,volumeViews);
    function switchView(isVolume){
      frontViews.hidden=isVolume;volumeViews.hidden=!isVolume;front.setAttribute('aria-pressed',String(!isVolume));volume.setAttribute('aria-pressed',String(isVolume));
    }
    front.onclick=()=>switchView(false);volume.onclick=()=>switchView(true);
    const limitation=document.createElement('p');limitation.className='kd-v2-note';limitation.textContent=model.builtInGeometry?'Объёмный габарит и проекция рассчитанных деталей; профиль, петли и сварные узлы не моделируются в объёме.':'Объёмный габарит, не модель сварного каркаса. Глубина — номинальная по ориентации профиля в прежней визуализации; встроенная калитка показана плоско. Столбы, монтажные зазоры и внутренние элементы не заданы.';volumeViews.append(limitation);
    for(const leaf of envelope.leaves){
      const figure=document.createElement('figure');figure.style.cssText='margin:8px 0 12px;max-width:420px';figure.dataset.swingEnvelopeLeaf=String(leaf.index);
      const caption=document.createElement('figcaption');caption.textContent=(leaf.kind==='gate'?'Створка '+leaf.index:labels[leaf.kind])+' · '+fmt(leaf.widthMm)+' × '+fmt(leaf.heightMm)+' мм'+(leaf.nominalDepthMm===null?' · глубина не задана':' · профиль '+fmt(leaf.nominalDepthMm)+' мм');
      figure.append(caption);
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 360 230');svg.setAttribute('role','img');svg.setAttribute('aria-label',caption.textContent);svg.style.cssText='display:block;width:100%;height:auto;max-width:420px;background:white';
      const {widthMm:w,heightMm:h,nominalDepthMm:depth}=leaf,d=depth??0;
      // Orthographic axonometric projection of real 3D vertices, scaled
      // uniformly to the screen. No exaggerated thickness or fabricated bars.
      const vertices=[[0,0,0],[w,0,0],[w,h,0],[0,h,0],[0,0,d],[w,0,d],[w,h,d],[0,h,d]];
      const projected=vertices.map(([x,y,z])=>[.866025403784*x-.5*z,-.25*x-.866025403784*y-.433012701892*z]);
      const minX=Math.min(...projected.map(p=>p[0])),maxX=Math.max(...projected.map(p=>p[0])),minY=Math.min(...projected.map(p=>p[1])),maxY=Math.max(...projected.map(p=>p[1]));
      const scale=Math.min(276/(maxX-minX),172/(maxY-minY)),points=projected.map(([x,y])=>[180+(x-(minX+maxX)/2)*scale,115+(y-(minY+maxY)/2)*scale]);
      const faces=d?[[4,5,6,7],[0,4,7,3],[3,7,6,2],[0,1,2,3]]:[[0,1,2,3]];
      for(const [i,face] of faces.entries()){
        const polygon=document.createElementNS(svg.namespaceURI,'polygon');polygon.setAttribute('points',face.map(n=>points[n].join(',')).join(' '));polygon.setAttribute('fill',i===faces.length-1?'#e8edf2':'#cbd5e1');polygon.setAttribute('stroke','#20262d');polygon.setAttribute('stroke-width','1.2');svg.append(polygon);
      }
      // Project only the requested full-height zone onto the front face.
      // No thickness, actual leaf dimensions or joints are inferred.
      const placement=model.builtInPlacement;
      if(placement?.topology&&placement.leafIndex===leaf.index){
        const project=(x,y)=>[180+(.866025403784*x-(minX+maxX)/2)*scale,115+(-.25*x-.866025403784*y-(minY+maxY)/2)*scale];
        const a=placement.leftMm,b=a+placement.requestedWidthMm;
        const mark=document.createElementNS(svg.namespaceURI,'polygon');
        mark.setAttribute('points',[[a,0],[b,0],[b,h],[a,h]].map(p=>project(...p).join(',')).join(' '));
        mark.setAttribute('fill','#b4814222');mark.setAttribute('stroke','#986b35');mark.setAttribute('stroke-dasharray','4 3');
        mark.dataset.builtInVolumeZone='';mark.dataset.leftMm=String(a);mark.dataset.widthMm=String(placement.requestedWidthMm);
        svg.append(mark);
      }
      if(model.builtInGeometry){
        const project=(x,y)=>[180+(.866025403784*x-(minX+maxX)/2)*scale,115+(-.25*x-.866025403784*(h-y)-(minY+maxY)/2)*scale];
        for(const m of approvedBuiltInMembers(model,leaf)){
          const poly=document.createElementNS(svg.namespaceURI,'polygon');
          poly.setAttribute('points',[[m.x,m.y],[m.x+m.width,m.y],[m.x+m.width,m.y+m.height],[m.x,m.y+m.height]].map(p=>project(...p).join(',')).join(' '));
          poly.setAttribute('fill',m.inner?'#b48142':'#475569');poly.setAttribute('stroke','#334155');poly.setAttribute('stroke-width','.5');poly.dataset.builtInVolumeMember=m.role;svg.append(poly);
        }
      }
      figure.append(svg);volumeViews.append(figure);
    }
    for(const leaf of model.leaves){
      const figure=document.createElement('figure');figure.style.cssText='margin:8px 0 12px;max-width:420px';figure.dataset.swingDimensionLeaf=String(leaf.index);
      const caption=document.createElement('figcaption');caption.textContent=(leaf.kind==='gate'?'Створка '+leaf.index:labels[leaf.kind])+' · '+fmt(leaf.widthMm)+' × '+fmt(leaf.heightMm)+' мм';
      caption.style.cssText='font-weight:600;margin:0 0 4px';figure.append(caption);
      const scale=Math.min(230/leaf.widthMm,130/leaf.heightMm),w=leaf.widthMm*scale,h=leaf.heightMm*scale;
      const x=(360-w)/2-12,y=(230-h)/2+5,b=y+h,r=x+w,dimY=y-23,dimX=r+24;
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','0 0 360 230');svg.setAttribute('role','img');svg.setAttribute('aria-label',caption.textContent);
      svg.style.cssText='display:block;width:100%;height:auto;max-width:420px;background:white;stroke:none';
      const node=(tag,attrs,text)=>{const el=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(text!==undefined)el.textContent=text;svg.append(el)};
      node('rect',{x,y,width:w,height:h,fill:'#f5f5f5',stroke:'#000','stroke-width':2});
      const placement=model.builtInPlacement;
      if(placement?.leafIndex===leaf.index){
        const a=x+placement.leftMm*scale,c=a+placement.requestedWidthMm*scale;
        node('rect',{x:a,y:y+4,width:c-a,height:h-8,fill:'#b4814222',stroke:'#986b35','stroke-dasharray':'4 3','data-built-in-zone':'','data-left-mm':placement.leftMm});
        node('text',{x:(a+c)/2,y:y+h/2,'text-anchor':'middle','font-size':10,fill:'#334155'},'Зона по ширине');
      }
      if(model.builtInGeometry){
        if(placement?.leafIndex===leaf.index){figure.dataset.builtInTopology=model.builtInGeometry.version;figure.dataset.leafIndex=String(leaf.index)}
        for(const m of approvedBuiltInMembers(model,leaf)){
          node('rect',{x:x+m.x*scale,y:y+m.y*scale,width:m.width*scale,height:m.height*scale,fill:m.inner?'#b48142':'#475569',stroke:'#334155','stroke-width':.45,'data-approved-member':m.role,...(m.role==='inner-middle'&&m.zone!=='ordinary'?{'data-independent-middle':m.zone}: {})});
        }
      }
      const sg=model.serialGeometry,member=sg?.leaves[leaf.index-1];
      if(member){
        const face=sg.construction.outer.faceMm*scale;
        node('rect',{x:x+face,y:y+face,width:w-2*face,height:h-2*face,fill:'none',stroke:'#475569','stroke-width':1});
        const a=x+face,c=r-face,d=y+face,f=b-face,mid=(d+f)/2;
        if(member.inner){
          const q=20*scale,L=a+q,R=c-q,T=d+q,B=f-q;
          const bar=(x,y,width,height,attrs={})=>node('rect',{x,y,width,height,fill:'#b48142',stroke:'#986b35','stroke-width':.5,...attrs});
          bar(a,d,q,f-d,{'data-serial-inner':''});bar(c-q,d,q,f-d);
          bar(L,d,R-L,q);bar(L,f-q,R-L,q);bar(L,mid-q/2,R-L,q,{'data-serial-continuous-rail':''});
          for(let i=1;i<=member.inner.extraVerticals;i++){
            const X=L+(R-L)*i/(member.inner.extraVerticals+1);
            bar(X-q/2,T,q,mid-q/2-T,{'data-serial-split-vertical':''});
            bar(X-q/2,mid+q/2,q,B-mid-q/2,{'data-serial-split-vertical':''});
          }
        }
        if(member.bracing){
          const rail=sg.construction.outer.faceMm*scale;
          node('path',{d:'M'+a+' '+mid+'H'+c,stroke:'#475569','stroke-width':rail});
          const reverse=leaf.kind==='gate'&&leaf.index===2,from=reverse?c:a,to=reverse?a:c;
          const frac=rail/(f-d),x1=from+(to-from)*(.5-frac/2),x2=from+(to-from)*(.5+frac/2);
          node('path',{d:'M'+from+' '+f+'L'+x1+' '+(mid+rail/2)+' M'+x2+' '+(mid-rail/2)+'L'+to+' '+d,stroke:'#475569','stroke-width':rail,'data-serial-bracing':''});
        }
      }
      node('path',{d:'M'+x+' '+(y-4)+'V'+(dimY-5)+' M'+r+' '+(y-4)+'V'+(dimY-5)+' M'+x+' '+dimY+'H'+r+' M'+(x-4)+' '+(dimY+4)+'l8 -8 M'+(r-4)+' '+(dimY+4)+'l8 -8 M'+(r+4)+' '+y+'H'+(dimX+5)+' M'+(r+4)+' '+b+'H'+(dimX+5)+' M'+dimX+' '+y+'V'+b+' M'+(dimX-4)+' '+(y+4)+'l8 -8 M'+(dimX-4)+' '+(b+4)+'l8 -8',stroke:'#000','stroke-width':1,fill:'none'});
      node('text',{x:(x+r)/2,y:dimY-6,'text-anchor':'middle','font-size':12,fill:'#000',stroke:'none'},fmt(leaf.widthMm));
      node('text',{x:dimX+14,y:(y+b)/2,'text-anchor':'middle','font-size':12,fill:'#000',stroke:'none',transform:'rotate(-90 '+(dimX+14)+' '+((y+b)/2)+')'},fmt(leaf.heightMm));
      figure.append(svg);frontViews.append(figure);
    }
    if(model.cutRegister){
      const cut=model.cutRegister,details=document.createElement('details');details.dataset.serialCutRegister='';
      const heading=document.createElement('summary');heading.textContent=cut.geometryComplete?'Ведомость геометрических деталей · предварительно':cut.complete===false?'Ведомость известных деталей · НЕПОЛНАЯ':'Ведомость деталей · предварительно';details.append(heading);
      const warning=document.createElement('p');warning.className='kd-v2-note';warning.textContent=(cut.geometryComplete?'Геометрический метраж, не закупка. ':cut.complete===false?'НЕПОЛНАЯ ВЕДОМОСТЬ: не суммировать для закупки. ':'')+'НЕ ДЛЯ ПРОИЗВОДСТВА. Геометрические длины без припусков. Ширина реза '+fmt(cut.kerfMm)+' мм; без дополнительной торцовки и припуска. Общая закупка не рассчитана. Осевая длина диагонали — не длина заготовки.';details.append(warning);
      if(cut.innerStock){const s=cut.innerStock,p=document.createElement('p');p.dataset.serialInnerStock='';p.textContent='20×20×1,5 · только прямые резы: хлысты 6 м — '+s.count+' шт. · рез '+measuredMetres(s.kerfTotalMm)+' м · остаток '+measuredMetres(s.remainderTotalMm)+' м'+(s.minimumProven?'':' · минимум не доказан')+'. Предварительно, не заказ поставщику.';details.append(p)}
      if(cut.rearFullKitNominalMm!=null){const p=document.createElement('p');p.dataset.serialRearKit='';p.textContent='40×20×2 · задний комплект: '+measuredMetres(cut.rearFullKitNominalMm)+' м всего (ширина ворот + 0,64 м), закрывашка включена. Не суммировать с её длиной в деталях; не закупочная ведомость.';details.append(p)}
      const names={'outer-vertical':'Стойка наружной рамы','outer-horizontal':'Горизонталь наружной рамы','inner-sideVertical':'Боковая стойка 20×20','inner-perimeterHorizontal':'Горизонталь контура 20×20','inner-middleHorizontal':'Цельная перемычка 20×20','inner-splitCentralVertical':'Половина центральной стойки','receiver':'Ответный профиль','brace-rail':'Цельная перемычка 40×20','brace-diagonal':'Половина диагонали','rear-closure':'Задняя закрывашка','built-in-jamb':'Стойка встроенной калитки','built-in-door-vertical':'Стойка полотна калитки','built-in-door-horizontal':'Горизонталь полотна калитки','built-in-inner-sideVertical':'Боковая стойка рамки 20×20','built-in-inner-perimeterHorizontal':'Горизонталь рамки 20×20','built-in-inner-middleHorizontal':'Средняя перемычка 20×20'};
      for(const row of cut.rows){
        const el=document.createElement('div');el.className='kd-product-row';el.dataset.serialCutRole=row.role;
        const label=document.createElement('span');label.textContent=(row.leafIndex?'Полотно '+row.leafIndex+' · ':'')+(names[row.role]??row.role)+(row.zone?' · '+({leftFixed:'слева',wicketDoor:'калитка',rightFixed:'справа'}[row.zone]??''):'')+' · '+row.profile.replaceAll('x','×');
        const value=document.createElement('b');value.textContent=row.count+' × '+fmt(row.lengthMm)+' мм'+(row.lengthBasis==='axisOnly'?' (по оси)':row.lengthBasis==='longPoint'?' (длинная сторона; короткая '+fmt(row.shortMm)+')':row.lengthBasis==='nominal'?' (номинально)':'')+(row.endJointDeg?' · '+row.endJointDeg+'°':'');
        el.append(label,value);details.append(el);
      }
      if(cut.pending.length){const h=document.createElement('p');h.textContent='Требует уточнения:';details.append(h);const ul=document.createElement('ul');for(const issue of cut.pending){const li=document.createElement('li');li.textContent=issue.reason;ul.append(li)}details.append(ul)}
      root.append(details);
    }
  }catch(error){const p=document.createElement('p');p.setAttribute('role','status');p.textContent='Эскиз недоступен: '+error.message;root.append(p)}
}
const num=(k,title)=>'<label><span>'+(METRE_FIELDS.includes(k)?title.replace('мм','м'):title)+'</span><input '+dimensionInputAttrs(METRE_FIELDS.includes(k),'type="number" min="1" step="1" inputmode="numeric"')+' data-swing-field="'+k+'"></label>';
const check=(k,title)=>'<label class="kd-product-check"><input type="checkbox" data-swing-field="'+k+'"><span>'+title+'</span></label>';
const fmt=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(n);
function diagram(model){
  const leaves=model.leaves,n=leaves.length;
  if(!n)return '';
  // Individual envelope panels share one scale. Their separation is a
  // presentation layout, NOT a distance between installed leaves.
  const cell=360/n,scale=Math.min((cell-16)/Math.max(...leaves.map(l=>l.widthMm)),72/Math.max(...leaves.map(l=>l.heightMm)));
  const f=v=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(v);
  const panels=leaves.map((l,i)=>{
    const cx=cell*(i+.5),w=l.widthMm*scale,h=l.heightMm*scale;
    const label=l.kind==='gate'?'Створка '+l.index:l.kind==='embeddedWicket'?'Без позиции':'Калитка';
    return '<g data-swing-live-leaf="'+l.index+'" data-width-mm="'+l.widthMm+'" data-height-mm="'+l.heightMm+'">'+
      '<text x="'+cx+'" y="15" text-anchor="middle" font-size="12" fill="#000" stroke="none">'+label+'</text>'+
      '<rect x="'+(cx-w/2)+'" y="'+(100-h)+'" width="'+w+'" height="'+h+'" fill="#f5f5f5" stroke="#20262d" stroke-width="1.6"/>'+
      (model.builtInPlacement?.leafIndex===l.index?'<rect x="'+(cx-w/2+model.builtInPlacement.leftMm*scale)+'" y="'+(104-h)+'" width="'+(model.builtInPlacement.requestedWidthMm*scale)+'" height="'+Math.max(1,h-8)+'" fill="#b4814222" stroke="#986b35" stroke-dasharray="3 2" data-built-in-preview=""/>':'')+
      approvedBuiltInMembers(model,l).map(m=>'<rect x="'+(cx-w/2+m.x*scale)+'" y="'+(100-h+m.y*scale)+'" width="'+(m.width*scale)+'" height="'+(m.height*scale)+'" fill="'+(m.inner?'#b48142':'#475569')+'" data-approved-member="'+m.role+'"/>').join('')+
      '<text x="'+cx+'" y="119" text-anchor="middle" font-size="12" fill="#000" stroke="none" data-swing-live-width="">'+f(l.widthMm)+'</text>'+
      '<text x="'+cx+'" y="135" text-anchor="middle" font-size="11" fill="#000" stroke="none">'+f(l.heightMm)+' мм · выс.</text></g>';
  }).join('');
  return '<svg viewBox="0 0 360 145" role="img" aria-label="Отдельные габариты полотен, ширина и высота в миллиметрах, не монтажный чертёж">'+panels+'</svg><small style="color:#475569">Полотна отдельно · ширина и высота, мм</small>';
}
export function mountSwingFrameEditor(root,{draft,onDraft,onBack,onReset,onQuote,onSave}={}){
  const state={...SWING_DEFAULTS,...draft};
  root.innerHTML='<section class="kd-product-editor" aria-label="Расчёт каркасов распашных ворот">'+
    '<button type="button" class="kd-v2-action" data-swing-back>← К каталогу</button><h3>Каркасы ворот и калиток</h3>'+
    '<p class="kd-v2-note">Высота готового полотна. Размеры и зазоры — по выбранной схеме.</p>'+
    '<div class="kd-v2-card"><div class="kd-product-sketch" data-swing-sketch></div><div class="kd-product-grid">'+
    '<label><span>Изделие</span><select data-swing-field="product"><option value="set">Ворота с калиткой</option><option value="gate">Только ворота</option><option value="wicket">Только калитка</option></select></label>'+
    '<label data-swing-wicket-type><span>Тип калитки</span><select data-swing-field="wicketType"><option value="separate">Отдельная</option><option value="builtIn">Встроенная</option></select></label>'+
    '</div><div class="kd-product-grid">'+
    '<label><span>Конструкция и зазоры</span><select data-swing-field="gapMode"><option value="serialConstructionV2">Серийные каркасы · новая конструкция</option><option value="receiverV1">Ответные профили · прежний расчёт</option><option value="sideClearance">Прежняя схема: 60 / 40 мм</option><option value="excel">Из Excel: 20 / 10 мм</option></select></label>'+
    '<label data-swing-purpose><span>Назначение каркаса</span><select data-swing-field="purpose">'+Object.entries(SERIAL_PURPOSE_LABELS).map(([v,n])=>'<option value="'+v+'">'+n+(v==='universal'?' · 40×20×2':'')+'</option>').join('')+'</select></label>'+
    '</div><div data-swing-placement-notice hidden><p class="kd-v2-note">Прежняя схема сохраняет габариты, но не положение встроенной калитки.</p><button type="button" class="kd-v2-action" data-swing-use-serial>Указать створку и отступ · серийная схема</button></div><div class="kd-product-grid" data-swing-gate>'+num('gateWidthMm','Проём ворот, мм')+num('gateHeightMm','Высота ворот, мм')+'</div>'+
    '<div class="kd-product-grid" data-swing-wicket>'+num('wicketWidthMm','Проём калитки, мм')+num('wicketHeightMm','Высота калитки, мм')+'</div><div class="kd-product-grid" data-built-in-controls hidden>'+
    '<label><span>Створка (вид спереди)</span><select data-swing-field="wicketSide"><option value="left">Левая</option><option value="right">Правая</option></select></label>'+
    '<label><span>Положение калитки</span><select data-swing-field="wicketPositionMode"><option value="center">По центру</option><option value="manual">Со смещением</option></select></label>'+
    num('wicketOffsetMm','От наружного края со стороны петель, мм')+'</div><div data-built-in-full-height-choice hidden><p class="kd-v2-note" data-built-in-full-height-note></p><button type="button" class="kd-v2-action" data-built-in-full-height>Выбрать 60×40×2 · на всю высоту</button></div><details data-swing-advanced><summary>Профиль и зазоры</summary><div class="kd-product-grid">'+
    '<label><span>Основной профиль</span><select data-swing-field="profile"><option value="40x20x2">40×20×2</option><option value="40x25x2">40×25×2</option><option value="40x40x2">40×40×2</option><option value="60x40x2">60×40×2</option></select></label>'+
    '<label><span>Схема диагонали</span><select data-swing-field="diagonal"><option value="40x25x2">По Excel / основной профиль</option><option value="25x25x1.5">25×25×1,5 (предварительно)</option></select></label>'+
    '</div></details><details data-swing-live-details><summary>Размерный чертёж · 2D / 3D</summary><div data-swing-live-sheet></div></details></div>'+
    '<div class="kd-v2-card"><h3>Комплектация</h3><div class="kd-product-checks">'+check('includeReceivers','Ответные профили')+check('includeRearClosure','Задняя закрывашка 40×20')+check('paint','Покраска')+check('hinges','Петли')+check('lock','Замок с ручками')+check('bolts','Задние засовы и штыри')+check('posts','Столбы 80×80×3')+'</div></div>'+
    '<div class="kd-v2-card" data-swing-workbook-options><h3>Заполнение и дополнительные услуги</h3><div class="kd-product-grid">'+
    '<label><span>Заполнение</span><select data-swing-field="fill"><option value="none">Без заполнения</option><option value="single">Односторонний</option><option value="chess">Шахматка</option><option value="horizontal">Горизонтальный</option><option value="sheet">Профнастил</option></select></label>'+
    '<label><span>Столбы</span><select data-swing-field="postType"><option value="none">Без столбов</option><option value="100x100">100×100</option><option value="80x80">80×80</option><option value="60x60">60×60</option></select></label>'+
    '<label data-swing-position><span>Расположение отдельной калитки</span><select data-swing-field="wicketPosition"><option value="adjacent">Рядом</option><option value="separate">Отдельно</option></select></label>'+
    '<label><span>Столбов вручную (необязательно)</span><input type="number" min="0" step="1" inputmode="numeric" data-swing-field="manualPosts" placeholder="По схеме"></label>'+
    '<label><span>Установка</span><select data-swing-field="installation"><option value="none">Без установки</option><option value="set">Ворота + калитка</option><option value="gate">Только ворота</option><option value="wicket">Только калитка</option><option value="builtIn">Ворота со встроенной калиткой</option></select></label>'+
    check('link','Со связкой')+'</div><div data-swing-fill-plan></div></div>'+
    '<div data-swing-errors role="status"></div><div class="kd-v2-card"><h3>Габариты и материалы</h3><div data-swing-plan></div><p class="kd-v2-note">Предварительный расход по геометрии. Для комплекта по Excel — распределение по хлыстам 6 м без ширины реза. Не карта резки. Для новой серийной схемы рез 3 мм без дополнительной торцовки и припуска; полный раскрой и длина столбов не рассчитаны.</p></div>'+
    '<div class="kd-v2-card" data-swing-price><small>Цена — после утверждения тарифов</small></div>'+
    (onQuote?'<div class="kd-v2-card"><b>ТЕСТОВЫЙ РЕЖИМ</b><p class="kd-v2-note">Условные тарифы, не коммерческое предложение. Фурнитура по полной комплектации Excel. Только новый тестовый замер.</p><button type="button" class="kd-v2-action" data-swing-demo-quote>Рассчитать на условных тарифах</button><div data-swing-demo-result role="status"></div><button type="button" class="kd-v2-action primary" data-swing-demo-save hidden>Сохранить новый тестовый замер</button></div>':'')+
    '<button type="button" class="kd-v2-action" data-swing-reset>Сбросить параметры</button></section>';
  for(const el of root.querySelectorAll('[data-swing-field]')){const k=el.dataset.swingField;if(el.type==='checkbox')el.checked=state[k];else el.value=displayDimension(k,state[k],METRE_FIELDS);}
  const liveDetails=root.querySelector('[data-swing-live-details]'),liveSheet=root.querySelector('[data-swing-live-sheet]');
  let currentPlan=null;
  const renderLiveSheet=()=>{
    if(!currentPlan||!liveDetails.open)return;
    const volume=liveSheet.querySelector('[data-swing-view="volume"]')?.getAttribute('aria-pressed')==='true';
    renderSwingDimensionSheet(liveSheet,()=>swingDimensionModelFromPlan(currentPlan));
    if(volume)liveSheet.querySelector('[data-swing-view="volume"]')?.click();
  };
  liveDetails.addEventListener('toggle',()=>{if(liveDetails.open)renderLiveSheet();else liveSheet.replaceChildren()});
  const show=()=>{
    const p=swingFramePlan(state);currentPlan=p;
    const complete=state.product==='set'&&state.diagonal==='40x25x2';
    const serial=state.gapMode===SERIAL_SWING_CONSTRUCTION_VERSION,approved=state.gapMode===SWING_RECEIVER_MODE||serial;
    const profileSelect=root.querySelector('[data-swing-field="profile"]');
    // Do not rely on mobile/browser rendering of hidden or disabled options.
    const allowedProfiles=serial?(state.purpose==='universal'?['40x20x2']:['chess','louver'].includes(state.purpose)?['60x40x2']:['40x25x2','60x40x2']):['40x25x2','40x40x2','60x40x2'];
    if(Array.from(profileSelect.options,o=>o.value).join('|')!==allowedProfiles.join('|')){
      profileSelect.replaceChildren(...allowedProfiles.map(value=>{const option=document.createElement('option');option.value=value;option.textContent=value.replaceAll('x','×');return option}));
    }
    profileSelect.value=state.profile;
    root.querySelector('[data-swing-purpose]').hidden=!serial;
    root.querySelector('[data-swing-field="diagonal"]').closest('label').hidden=serial;
    root.querySelector('[data-swing-field="includeReceivers"]').closest('label').hidden=!approved||serial&&state.purpose==='universal';
    root.querySelector('[data-swing-field="includeRearClosure"]').closest('label').hidden=!approved||state.product==='wicket';
    const built=state.wicketType==='builtIn';
    root.querySelector('[data-swing-wicket-type]').hidden=!complete||state.gapMode===SWING_RECEIVER_MODE;
    root.querySelector('[data-built-in-controls]').hidden=!serial||!built;
    root.querySelector('[data-swing-placement-notice]').hidden=!built||serial;
    const fullChoice=root.querySelector('[data-built-in-full-height-choice]'),fullButton=root.querySelector('[data-built-in-full-height]');
    const eligibleFull=serial&&built&&['sheet','single','chess'].includes(state.purpose);
    fullChoice.hidden=!eligibleFull||Boolean(p.builtInGeometry);
    fullButton.textContent=p.builtInPlacement?.topology?'Рассчитать согласованный узел':state.profile==='60x40x2'?'Калитка на всю высоту':'Выбрать 60×40×2 · на всю высоту';
    fullButton.disabled=!int(state.gateHeightMm)||Number(state.gateHeightMm)<=80;
    root.querySelector('[data-built-in-full-height-note]').textContent='Согласованный узел 60×40×2: ширина вместе со стойками. Прежняя смета не пересчитывается до выбора этого узла.';
    root.querySelector('[data-swing-field="wicketOffsetMm"]').closest('label').hidden=state.wicketPositionMode!=='manual';
    const widthLabel=root.querySelector('[data-swing-field="wicketWidthMm"]').closest('label').querySelector('span');
    widthLabel.textContent=serial&&built?(p.builtInGeometry?'Ширина калитки со стойками, м':'Запрошенная ширина калитки, м'):'Проём калитки, м';
    const heightLabel=root.querySelector('[data-swing-field="wicketHeightMm"]').closest('label').querySelector('span');
    heightLabel.textContent=serial&&built?'Запрошенная высота калитки, м':'Высота калитки, м';
    // Keep input focus and announce errors near the offending field.
    for(const field of METRE_FIELDS){
      const input=root.querySelector('[data-swing-field="'+field+'"]'),label=input.closest('label');
      let message=label.querySelector('[data-swing-field-error]');
      if(!message){
        message=document.createElement('small');message.dataset.swingFieldError=field;
        message.id='kd-swing-error-'+field;message.style.cssText='display:block;color:var(--kd-danger,#b63737);font-size:12px;line-height:1.35;overflow-wrap:anywhere';
        label.append(message);
      }
      const error=p.fieldErrors?.[field]||'';
      message.textContent=error;message.hidden=!error;message.style.display=error?'block':'none';
      if(error){input.setAttribute('aria-invalid','true');input.setAttribute('aria-describedby',message.id)}
      else{input.removeAttribute('aria-invalid');input.removeAttribute('aria-describedby')}
    }
    root.querySelector('[data-swing-position]').hidden=built;
    const install=root.querySelector('[data-swing-field="installation"]');
    for(const option of install.options){option.hidden=option.disabled=option.value!=='none'&&(built?option.value!=='builtIn':option.value==='builtIn');}
    root.querySelector('[data-swing-workbook-options]').hidden=!complete&& !serial;
    const fillSelect=root.querySelector('[data-swing-field="fill"]');
    for(const option of fillSelect.options){const allowed=!serial||option.value==='none'||['sheet','single','chess'].includes(state.purpose)&&option.value===state.purpose;option.disabled=option.hidden=!allowed;}
    root.querySelector('[data-swing-field="posts"]').closest('label').hidden=complete&&!state.posts;
    const extraRows=[];
    if(p.fill?.fill==='sheet')extraRows.push(['Профнастил, листов',p.fill.total.sheets],['Закупочная площадь, м²',fmt(p.fill.total.areaM2)]);
    else if(p.fill&&p.fill.fill!=='none')extraRows.push(['Штакетник спереди, шт',p.fill.total.front],['Штакетник сзади, шт',p.fill.total.back],['Запас планок, шт',p.fill.total.spare],['Штакетник к закупке, п.м.',fmt(p.fill.total.picketMm/1000)]);
    if(p.fill?.fill!=='none'&&p.fill)extraRows.push(['Саморезы, шт',p.fill.total.screws]);
    if(p.extras)extraRows.push(['Столбов по схеме',p.extras.schemePosts],['Столбов в комплектации',p.extras.postCount],['Ширина связки, мм',p.extras.linkMm]);
    root.querySelector('[data-swing-fill-plan]').innerHTML=extraRows.map(([label,value])=>'<div class="kd-product-row"><span>'+label+'</span><b>'+value+'</b></div>').join('');
    root.querySelector('[data-swing-gate]').hidden=state.product==='wicket';
    root.querySelector('[data-swing-wicket]').hidden=state.product==='gate';
    root.querySelector('[data-swing-sketch]').innerHTML=p.errors.length?'<small role="status" style="color:#475569">Проверьте размеры — эскиз недоступен.</small>':diagram(swingDimensionModelFromPlan(p));
    if(liveDetails.open)renderLiveSheet();else liveSheet.replaceChildren();
    root.querySelector('[data-swing-errors]').textContent=p.errors.join(' ')+(p.rearNeedsJoin?' Задняя закрывашка длиннее 6 м, требуется согласовать стыковку.':'')+(approved&&!p.errors.length?(p.builtInGeometry?' Геометрия согласована. Цена, раскрой и физический узел петель ещё не проверены.':p.builtInPlacement?' Предварительная зона калитки; технологические зазоры не утверждены.':' Размеры по утверждённым зазорам. Цена и раскрой ещё не утверждены.'):'')+(p.serialGeometry?' '+p.serialGeometry.warnings.join('. ')+(state.fill!=='none'?' Заполнение выбрано, но его количество ещё не рассчитано.':''):'');
    const quoteButton=root.querySelector('[data-swing-demo-quote]');if(quoteButton)quoteButton.disabled=approved;
    root.querySelector('[data-swing-plan]').innerHTML=p.errors.length?'':p.leaves.map((l,i)=>'<div class="kd-product-row"><span>'+(l.kind==='gate'?'Створка ворот '+(i+1):l.kind==='embeddedWicket'?'Встроенная калитка':'Калитка')+'</span><b>'+fmt(l.width)+' × '+fmt(l.height)+' мм</b></div>').join('')+
      (p.receiverGeometry?'<div class="kd-product-row" data-swing-receiver-summary><span>Ответные профили</span><b>'+(p.receiverGeometry.includeReceivers?p.receiverGeometry.receivers.length+' шт. · '+fmt(p.receiverGeometry.receiverTotalMm/1000)+' м (включены)':'Не входят · полотна увеличены')+'</b></div>':'')+
      (p.builtInPlacement?'<div class="kd-v2-note" data-built-in-pending>Калитка: '+(p.builtInPlacement.wicketSide==='left'?'левая':'правая')+' створка · отступ '+fmt(p.builtInPlacement.offsetMm)+' мм. '+(p.builtInGeometry?'Ширина включает стойки. Полотно '+fmt(p.builtInGeometry.door.widthMm)+' × '+fmt(p.builtInGeometry.door.heightMm)+' мм. '+(p.cutRegister.geometryComplete?'Геометрический метраж без припусков.':'Нестандартные рамки/усиление требуют согласования; полный метраж неизвестен.'):p.builtInPlacement.topology?'На всю высоту: верх и порог — трубы створки. Три независимые зоны 20×20. Материал всей конструкции не рассчитан: необходимы точные размеры стоек, полотна и зазоров.':'Материал всей конструкции не рассчитан: необходимо согласовать стойки, порог и зазоры встроенной калитки.')+'</div>':'')+
      p.materials.map(m=>'<div class="kd-product-row"><span>'+(m.role?m.role+' · ':'Труба ')+m.profile.replaceAll('x','×')+'</span><b>'+fmt(m.mm/1000)+' м'+(m.nominal?' · номинально':m.stock?' · '+m.stock+' хл.':'')+'</b></div>').join('')+
      (p.receiverGeometry&&state.product!=='wicket'?'<div class="kd-product-row" data-swing-rear-summary><span>Задняя закрывашка 40×20</span><b>'+(state.includeRearClosure?'Входит':'Не входит')+'</b></div>':'')+
      (p.receiverGeometry?'<div class="kd-product-row" data-swing-paint-summary><span>Покраска</span><b>'+(p.paint?'Входит':'Не входит')+'</b></div>':'')+
      [['Петли',p.accessories.hinges],['Замок с ручками',p.accessories.lock],['Засовы/штыри, комплект',p.accessories.bolts],['Столбы 80×80×3',p.accessories.posts]].filter(([,v])=>v>0).map(([label,v])=>'<div class="kd-product-row"><span>'+label+'</span><b>'+v+'</b></div>').join('');
  };
  let demoReply=null,demoBusy=false,version=0;
  const demoResult=root.querySelector('[data-swing-demo-result]'),demoSave=root.querySelector('[data-swing-demo-save]'),demoButton=root.querySelector('[data-swing-demo-quote]');
  const clearDemo=()=>{version++;demoReply=null;if(demoResult)demoResult.textContent='';if(demoSave)demoSave.hidden=true;};
  if(demoButton)demoButton.onclick=async()=>{
    if(demoBusy)return;
    clearDemo();
    const p=swingFramePlan(state);
    if(!p.quoteInput||p.errors.length){demoResult.textContent='Выберите корректный комплект по Excel.';return}
    const revision=version;
    demoBusy=true;demoButton.disabled=true;
    try{
      const reply=await onQuote(p.quoteInput);
      if(revision!==version)return;
      if(reply?.customer?.test!==true)throw Error('Ожидается только тестовый расчёт');
      demoReply=reply;
      demoResult.textContent='Условная цена: '+fmt(reply.customer.prices.total)+' ₽'+(reply.owner?' · Себестоимость (тест): '+fmt(reply.owner.productCost)+' ₽ · Зарплата (тест): '+fmt(reply.owner.wage)+' ₽ · Прибыль изделия (тест): '+fmt(reply.owner.productProfitBeforeRounding)+' ₽':'');
      demoSave.hidden=!onSave;
    }catch(error){if(revision===version)demoResult.textContent=error.message}
    finally{demoBusy=false;demoButton.disabled=state.gapMode===SWING_RECEIVER_MODE||state.gapMode===SERIAL_SWING_CONSTRUCTION_VERSION}
  };
  if(demoSave)demoSave.onclick=async()=>{
    if(demoBusy||!demoReply||!onSave)return;
    const p=swingFramePlan(state);
    if(!p.quoteInput||p.errors.length)return;
    demoBusy=true;demoSave.disabled=true;demoButton.disabled=true;
    try{await onSave(p.quoteInput)}catch(error){demoResult.textContent=error.message}
    finally{demoBusy=false;demoSave.disabled=false;demoButton.disabled=state.gapMode===SWING_RECEIVER_MODE||state.gapMode===SERIAL_SWING_CONSTRUCTION_VERSION}
  };
 const refreshSheetSpec=mountSheetSpecFields(root,{kind:'frames',state,onChange:()=>onDraft?.({...state})});
  root.addEventListener('input',e=>{
    const el=e.target,k=el.dataset.swingField;if(!Object.hasOwn(SWING_DEFAULTS,k))return;
    clearDemo();
    state[k]=el.type==='checkbox'?el.checked:readDimension(k,el.value,METRE_FIELDS);
    if(state.gapMode===SERIAL_SWING_CONSTRUCTION_VERSION&&(k==='purpose'||k==='gapMode')){
      const set=(field,value)=>{state[field]=value;const control=root.querySelector('[data-swing-field="'+field+'"]');if(control.type==='checkbox')control.checked=value;else control.value=value};
      if(state.purpose==='universal'){set('profile','40x20x2');set('includeReceivers',false)}
      else if(state.purpose==='chess'||state.purpose==='louver')set('profile','60x40x2');
      else if(!['40x25x2','60x40x2'].includes(state.profile))set('profile','40x25x2');
      if(state.fill!=='none'&&(!['sheet','single','chess'].includes(state.purpose)||state.fill!==state.purpose))set('fill','none');
      if(k==='gapMode'){set('bolts',true);set('diagonal','40x25x2')}
    }
    if(k==='gapMode'&&state.gapMode!==SERIAL_SWING_CONSTRUCTION_VERSION&&state.profile==='40x20x2')state.profile='40x25x2';
    if(state.product!=='set'||state.diagonal!=='40x25x2'||state.gapMode===SWING_RECEIVER_MODE){state.wicketType='separate';root.querySelector('[data-swing-field="wicketType"]').value='separate'}
    if(state.wicketType!=='builtIn'||state.gapMode!==SERIAL_SWING_CONSTRUCTION_VERSION||state.profile!=='60x40x2'||!['sheet','single','chess'].includes(state.purpose))state.builtInGeometryVersion='';
    if(k==='wicketType'||k==='product'||k==='diagonal'){
      if((state.wicketType==='builtIn'&& !['none','builtIn'].includes(state.installation))||(state.wicketType!=='builtIn'&&state.installation==='builtIn')){state.installation='none';root.querySelector('[data-swing-field="installation"]').value='none'}
      if(state.wicketType==='builtIn'){state.wicketPosition='adjacent';root.querySelector('[data-swing-field="wicketPosition"]').value='adjacent'}
    }
if(state.sheetSpec&&state.sheetSpec.material!==sheetMaterialFor('frames',state))delete state.sheetSpec;refreshSheetSpec();    onDraft?.({...state});show();
  });
  root.querySelector('[data-built-in-full-height]').onclick=()=>{
    if(state.gapMode!==SERIAL_SWING_CONSTRUCTION_VERSION||state.wicketType!=='builtIn'||!['sheet','single','chess'].includes(state.purpose)||!int(state.gateHeightMm)||Number(state.gateHeightMm)<=80)return;
    // Explicit user action; retain all other draft fields.
    clearDemo();state.profile='60x40x2';state.wicketHeightMm=state.gateHeightMm;state.builtInGeometryVersion=BUILT_IN_GEOMETRY_VERSION;
    root.querySelector('[data-swing-field="profile"]').value=state.profile;
    root.querySelector('[data-swing-field="wicketHeightMm"]').value=displayDimension('wicketHeightMm',state.wicketHeightMm,METRE_FIELDS);
    refreshSheetSpec();onDraft?.({...state});show();
  };
  root.querySelector('[data-swing-use-serial]').onclick=()=>{const control=root.querySelector('[data-swing-field="gapMode"]');control.value=SERIAL_SWING_CONSTRUCTION_VERSION;control.dispatchEvent(new Event('input',{bubbles:true}));root.querySelector('[data-swing-field="wicketSide"]').focus()};
  root.querySelector('[data-swing-back]').onclick=()=>onBack?.();
  root.querySelector('[data-swing-reset]').onclick=()=>{if(window.confirm('Сбросить параметры каркаса?'))onReset?.()};
  show();
}
