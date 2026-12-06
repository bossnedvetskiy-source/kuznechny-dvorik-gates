// Port of the separate/built-in unfilled set formulas from the owner's workbook. No private rate values included.
// Stock packing reproduces first-fit decreasing, zero kerf, not a production cutting map.
export function packStock(lengths,stock=6000){
  const bins=[];
  for(const length of lengths.filter(n=>n>0).sort((a,b)=>b-a)){
    if(!Number.isFinite(length)||length>stock+1e-7)throw Error("Деталь длиннее хлыста");
    let bin=bins.find(b=>b.used+length<=stock+1e-7);
    if(!bin){bin={used:0,parts:[]};bins.push(bin)}
    bin.used+=length;bin.parts.push(length);
  }
  return {count:bins.length,purchaseMm:stock*bins.length,actualMm:lengths.reduce((s,n)=>s+n,0),bins};
}
// G-01 owner-approved receiver rule (2026-12-02). The inputs are full clear
// openings between posts; heights are finished leaf heights. No saw kerf,
// cut/joint deductions or real prices are inferred. Explicit opt-in only.
export const SWING_RECEIVER_MODE='receiverV1';
// Current serial rear material reference, owner clarification 2026-12-06. Not a saw allowance.
export const SERIAL_SWING_REAR_EXTRA_MM=640;
export function swingReceiverDimensions(input={}){
  const {profile,product='set',wicketType='separate',widthMm,heightMm,wicketWidthMm,wicketHeightMm,includeReceivers=true}=input;
  if(typeof includeReceivers!=='boolean')throw Error('Некорректный выбор ответных профилей');
  const p=profile==='40x25x2'?25:profile==='60x40x2'?40:profile==='40x20x2'&&includeReceivers===false?0:null;
  if(p===null||wicketType!=='separate'||!['set','gate','wicket'].includes(product))throw Error('Допустимы 40×25 и 60×40, либо 40×20 без ответок, с отдельной калиткой');
  const valid=n=>Number.isSafeInteger(n)&&n>0&&n<=6000;
  const gate=product!=='wicket',wicket=product!=='gate';
  if(gate&&(!valid(widthMm)||!valid(heightMm)||heightMm<=80)||wicket&&(!valid(wicketWidthMm)||!valid(wicketHeightMm)||wicketHeightMm<=80))throw Error('Проверьте размеры проёмов и полотен');
  const reserved=includeReceivers?p:0;
  const w=gate?(widthMm-2*reserved-20)/2:null,k=wicket?wicketWidthMm-2*reserved-10:null;
  if(gate&&w<=80||wicket&&k<=80)throw Error('Недостаточная ширина полотна с ответными профилями');
  // Owner confirmed: omit receiver widths from deductions when omitted from supply.
  const receivers=includeReceivers?[...(gate?[{part:'gate',side:'left',profile,lengthMm:heightMm,widthMm:p},{part:'gate',side:'right',profile,lengthMm:heightMm,widthMm:p}]:[]),...(wicket?[{part:'wicket',side:'hinge',profile,lengthMm:wicketHeightMm,widthMm:p},{part:'wicket',side:'lock',profile,lengthMm:wicketHeightMm,widthMm:p}]:[])]:[];
  return {version:SWING_RECEIVER_MODE,unit:'mm',profile,includeReceivers,receiverWidthMm:reserved,leafWidthMm:w,wicketLeafWidthMm:k,gateGapMm:gate?20:null,wicketLockGapMm:wicket?10:null,receivers,receiverTotalMm:receivers.reduce((n,x)=>n+x.lengthMm,0),canReleaseProduction:false};
}
// Owner-approved construction selection, independent of actual infill supply.
// Separate from legacy receiverV1 estimates; this is preliminary topology,
// not a production cut list, price, or automatic migration of saved drafts.
export const SERIAL_SWING_CONSTRUCTION_VERSION='serialConstructionV2';
export function serialSwingConstruction(input={}){
  const {purpose,profile,fill='none'}=input;
  const small=profile==='40x25x2',large=profile==='60x40x2',universal=profile==='40x20x2';
  if(universal){
    if(purpose!=='universal'||fill!=='none'||input.includeReceivers===true)throw Error('40×20 — универсальный каркас без ответок, без расчёта заполнения');
    if(input.includeReceivers!==undefined&&input.includeReceivers!==false)throw Error('Некорректный выбор ответных профилей');
    return {version:SERIAL_SWING_CONSTRUCTION_VERSION,purpose,profile,fill,outer:{faceMm:40,depthMm:20,wallMm:2,cornerJointDeg:45},inner:null,bracing:{profile:'40x20x2',middleHorizontalContinuous:true,diagonalPieces:2},louverInternalMembers:null,canReleaseProduction:false};
  }
  if(!['sheet','single','chess','louver'].includes(purpose)||!small&&!large)throw Error('Выберите назначение и утверждённый профиль каркаса');
  if((purpose==='chess'||purpose==='louver')&&!large)throw Error('Для шахматки и жалюзи требуется профиль 60×40×2');
  if(fill!=='none'&&(purpose==='louver'||fill!==purpose))throw Error('Заполнение не соответствует назначению каркаса или пока не рассчитывается');
  const faceMm=small?25:40,depthMm=small?40:60;
  const inner=purpose==='louver'?null:{profile:'20x20x1.5',faceMm:20,depthMm:20,alignment:small?'rearFlush':'center',zFromFrontMm:20,zToFrontMm:40,frontRecessMm:20,rearRecessMm:depthMm-40};
  return {version:SERIAL_SWING_CONSTRUCTION_VERSION,purpose,profile,fill,outer:{faceMm,depthMm,wallMm:2,cornerJointDeg:45},inner,louverInternalMembers:purpose==='louver'?false:null,canReleaseProduction:false};
}
// Preliminary placement only: the requested wicket zone is NOT the
// manufactured door or clear opening between installed wicket posts.
// The selected leaf is viewed from the front; manual offset is measured
// from its outer hinge-side edge, independently of receiver supply.
// Field-specific diagnostics; never change accepted geometry just to improve copy.
const builtInMetres=n=>String(n/1000).replace('.',',');
function builtInFieldError(field,message){
  const error=new Error(message);error.field=field;return error;
}
export function serialBuiltInWicketPlacement(input={}){
  const {product='set',wicketType='builtIn',wicketSide='left',wicketPositionMode='center',wicketOffsetMm=0,wicketWidthMm,wicketHeightMm}=input;
  if(product!=='set'||wicketType!=='builtIn'||!['left','right'].includes(wicketSide)||!['center','manual'].includes(wicketPositionMode))throw Error('Выберите створку и расположение встроенной калитки');
  const construction=serialSwingConstruction(input);
  const gate=swingReceiverDimensions({...input,product:'gate',wicketType:'separate',...(construction.bracing?{includeReceivers:false}:{})});
  const w=gate.leafWidthMm,h=input.heightMm,face=construction.outer.faceMm;
  const valid=n=>Number.isSafeInteger(n)&&n>0;
  if(!valid(wicketWidthMm))throw builtInFieldError('wicketWidthMm','Введите положительную ширину калитки с точностью до 0,001 м.');
  if(!valid(wicketHeightMm))throw builtInFieldError('wicketHeightMm','Введите положительную высоту калитки с точностью до 0,001 м.');
  if(!Number.isSafeInteger(wicketOffsetMm)||wicketOffsetMm<0)throw builtInFieldError('wicketOffsetMm','Введите неотрицательный отступ с точностью до 0,001 м.');
  // Outer frame must remain continuous. This is only an envelope test,
  // not proof that the jambs, threshold, locks or welding fit.
  const inside=w-2*face;
  // For the confirmed 60x40 framed variant only, equal requested heights
  // denote the full-height arrangement, NOT the manufactured wicket height.
  const fullHeightSupported=construction.profile==='60x40x2'&&construction.inner?.profile==='20x20x1.5';
  const fullHeight=fullHeightSupported&&wicketHeightMm===h;
  if(wicketWidthMm>inside)throw builtInFieldError('wicketWidthMm','Уменьшите запрошенную ширину калитки до '+builtInMetres(Math.floor(inside))+' м или меньше. Это граница зоны внутри створки, не размер полотна.');
  if(!fullHeight&&wicketHeightMm>h-2*face)throw builtInFieldError('wicketHeightMm','Уменьшите запрошенную высоту до '+builtInMetres(h-2*face)+' м или меньше.'+(fullHeightSupported?' Для варианта на всю высоту введите '+builtInMetres(h)+' м.':' Полноразмерный узел для этого профиля пока не согласован.'));
  // Structural topology is known; fabrication coordinates and lengths are not.
  const topology=fullHeight?{
    version:'serialBuiltInFullHeight60V1',
    jambs:{profile:'60x40x2',count:2,lengthMm:null},
    door:{profile:'60x40x2',widthMm:null,heightMm:null},
    topBoundary:'existingGateOuterTop',bottomThreshold:'existingGateOuterBottom',
    extraTopMemberCount:0,extraThresholdCount:0,
    zones:['leftFixed','wicketDoor','rightFixed'].map(id=>({id,innerProfile:'20x20x1.5',separatePerimeter:true,independentMiddleHorizontal:true,lengthMm:null})),
    fixedMiddleAcrossOpening:false,complete:false
  }:null;
  const offset=wicketPositionMode==='center'?(w-wicketWidthMm)/2:wicketOffsetMm;
  if(offset<face||offset+wicketWidthMm>w-face)throw builtInFieldError('wicketOffsetMm','Допустимый отступ зоны от края со стороны петель: '+builtInMetres(face)+'–'+builtInMetres(Math.floor(w-face-wicketWidthMm))+' м. Измените отступ или ширину калитки.');
  const left=wicketSide==='left'?offset:w-offset-wicketWidthMm;
  return {version:'serialBuiltInPlacementV1',unit:'mm',status:'preliminary',wicketSide,wicketPositionMode,offsetReference:'outerHingeSide',leafIndex:wicketSide==='left'?1:2,leafWidthMm:w,leafHeightMm:h,requestedWidthMm:wicketWidthMm,requestedHeightMm:wicketHeightMm,heightMode:fullHeight?'fullHeight':'preliminary',topology,offsetMm:offset,leftMm:left,rightMm:w-left-wicketWidthMm,gateReceiverCount:gate.receivers.length,gateReceiverTotalMm:gate.receiverTotalMm,clearOpeningMm:null,doorWidthMm:null,doorHeightMm:null,verticalPositionMm:null,cutRegister:null,canQuote:false,canReleaseProduction:false};
}
export function serialSwingNominalGeometry(input={}){
  const construction=serialSwingConstruction(input);
  const receiverGeometry=swingReceiverDimensions(construction.bracing?{...input,includeReceivers:false}:input);
  const leaves=[];
  const {faceMm}=construction.outer;
  const add=(kind,widthMm,heightMm)=>{
    const clearWidthMm=widthMm-2*faceMm,clearHeightMm=heightMm-2*faceMm;
    if(clearWidthMm<=0||clearHeightMm<=0||construction.inner&&(clearWidthMm<=40||clearHeightMm<=60)||construction.bracing&&clearHeightMm<=40)throw Error('Недостаточные внутренние размеры рамы');
    // Keep the earlier workbook's nominal spacing rule. Joint deductions
    // and exact positions are deliberately not asserted as saw lengths.
    const extraVerticals=construction.inner?Math.max(0,Math.ceil(widthMm/1000)-1):null;
    leaves.push({kind,widthMm,heightMm,clearWidthMm,clearHeightMm,outerNominalMm:2*(widthMm+heightMm),...(construction.bracing?{bracing:{...construction.bracing,middleNominalMm:clearWidthMm,diagonalAxisNominalMm:Math.hypot(clearWidthMm,clearHeightMm),nominalMm:clearWidthMm+Math.hypot(clearWidthMm,clearHeightMm)}}:{}),inner:construction.inner?{perimeterVerticals:2,perimeterHorizontals:2,middleHorizontals:1,extraVerticals,nominalMm:(2+extraVerticals)*clearHeightMm+3*clearWidthMm}:null});
  };
  if(receiverGeometry.leafWidthMm!==null){add('gate',receiverGeometry.leafWidthMm,input.heightMm);add('gate',receiverGeometry.leafWidthMm,input.heightMm)}
  if(receiverGeometry.wicketLeafWidthMm!==null)add('wicket',receiverGeometry.wicketLeafWidthMm,input.wicketHeightMm);
  // Rear set is the standard supply for gates, but either item may be omitted.
  // Owner's current normal reference: W+640, including closure; not an approved cut list.
  const {includeRearClosure=true,bolts=true}=input;
  if(typeof includeRearClosure!=='boolean'||typeof bolts!=='boolean')throw Error('Некорректная комплектация задней части');
  const rear=receiverGeometry.leafWidthMm===null?null:{includeRearClosure,bolts,closureProfile:'40x20x2',closureNominalMm:includeRearClosure?input.widthMm+SERIAL_SWING_REAR_EXTRA_MM:0,fullKitNominalMm:includeRearClosure&&bolts?input.widthMm+SERIAL_SWING_REAR_EXTRA_MM:null,nominalOnly:true,pinCount:null};
  const warnings=['Рез 3 мм, без дополнительной торцовки и припуска; полный раскрой и косые резы требуют проверки'];
  if(rear===null)warnings.push('Уточнить заднюю комплектацию отдельно стоящей калитки');
  else if(rear.fullKitNominalMm!==null)warnings.push('Задний комплект: ширина ворот + 640 мм, закрывашка включена; размеры штырей не подтверждены');
  else if(rear.includeRearClosure||rear.bolts)warnings.push('Расход заднего комплекта не подтверждён; учтена только известная геометрия закрывашки');
  if(construction.inner)warnings.push('Уточнить стыки внутренней рамки');
  if(construction.bracing)warnings.push('Диагональ разделена средней горизонталью; осевая длина не является длиной заготовок. Заполнение выбирает клиент, пригодность под нагрузку не подтверждена');
  if(input.widthMm>4000&&receiverGeometry.leafWidthMm!==null)warnings.push('Уточнить усиление при проёме ворот более 4 м');
  if(construction.purpose==='louver')warnings.push('Ламели жалюзи не рассчитываются');
  return {version:SERIAL_SWING_CONSTRUCTION_VERSION,unit:'mm',status:'preliminary',construction,receiverGeometry,leaves,rear,
    outerNominalMm:leaves.reduce((n,l)=>n+l.outerNominalMm,0)+receiverGeometry.receiverTotalMm,
    innerNominalMm:construction.inner?leaves.reduce((n,l)=>n+l.inner.nominalMm,0):0,
    ...(construction.bracing?{bracingNominalMm:leaves.reduce((n,l)=>n+l.bracing.nominalMm,0),mainNominalMm:leaves.reduce((n,l)=>n+l.outerNominalMm+l.bracing.nominalMm,0)}:{}),
    warnings,fillCalculated:false,canReleaseProduction:false,canQuote:false};
}
// Finished geometric dimensions of the owner-approved outer mitred frame.
// Not a purchasing/cutting plan: kerf, allowances, stock and internal joints
// are deliberately absent. Both lengths refer to the outside/inside faces.
export function serialSwingOuterCutPreview(input={}){
  const g=serialSwingNominalGeometry(input),face=g.construction.outer.faceMm;
  const groups=g.leaves.flatMap((leaf,i)=>[
    {leafIndex:i+1,kind:leaf.kind,member:'vertical',profile:g.construction.profile,count:2,longMm:leaf.heightMm,shortMm:leaf.heightMm-2*face,endJointDeg:45},
    {leafIndex:i+1,kind:leaf.kind,member:'horizontal',profile:g.construction.profile,count:2,longMm:leaf.widthMm,shortMm:leaf.widthMm-2*face,endJointDeg:45}
  ]);
  if(groups.some(x=>x.shortMm<=0))throw Error('Недостаточные размеры рамы');
  return {version:'serialOuterMitrePreviewV1',unit:'mm',status:'preliminary',groups,
    totalLongMm:groups.reduce((n,x)=>n+x.longMm*x.count,0),
    receiverNominalMm:g.receiverGeometry.receiverTotalMm,
    rearClosureNominalMm:g.rear?.closureNominalMm??0,
    kerfMm:null,allowanceMm:null,purchaseMm:null,canReleaseProduction:false};
}
// Owner-approved inner 20x20 layout: square butt joints, full-height
// side members, continuous middle rail, central split vertical. Only
// standard topology (zero or one extra vertical) is confirmed. No kerf,
// fit allowance, manufacturing release or purchasing calculation.
export function serialSwingInnerCutPreview(input={}){
  const g=serialSwingNominalGeometry(input);
  const groups=[],unconfirmed=[];
  if(g.construction.inner)for(const [i,l] of g.leaves.entries()){
    if(l.inner.extraVerticals>1){unconfirmed.push({leafIndex:i+1,reason:'Расположение нескольких дополнительных стоек не утверждено'});continue}
    const h=l.clearHeightMm,w=l.clearWidthMm-40,v=(h-60)/2;
    if(w<=0||v<=0)throw Error('Недостаточные размеры внутренней рамки');
    const add=(member,count,lengthMm)=>groups.push({leafIndex:i+1,kind:l.kind,member,profile:'20x20x1.5',count,lengthMm,endJointDeg:90});
    add('sideVertical',2,h);
    add('perimeterHorizontal',2,w);
    add('middleHorizontal',1,w);
    if(l.inner.extraVerticals===1)add('splitCentralVertical',2,v);
  }
  return {version:'serialInnerButtPreviewV1',unit:'mm',status:'preliminary',groups,unconfirmed,
    totalMm:unconfirmed.length?null:groups.reduce((n,x)=>n+x.lengthMm*x.count,0),kerfMm:null,allowanceMm:null,purchaseMm:null,canReleaseProduction:false};
}
// Isolated preview for square-ended 20x20 members only. Every parameter
// must be supplied, including zero if explicitly intended for a simulation.
// Per-piece kerf is conservative, trim loss is per stock. No stock inventory
// or actual procurement implied. Optimize the number of whole 6 m bars.
export const SERIAL_SWING_KERF_MM=3;
// Owner-approved 06.12.2026: straight cuts to finished length, no extra trim or allowance.
// This does not establish a longitudinal loss model for mitred or unknown ends.
export const SERIAL_SWING_CUT_POLICY=Object.freeze({version:'serialDirectCutV1',kerfMm:SERIAL_SWING_KERF_MM,endTrimMm:0,pieceAllowanceMm:0});
export function serialSwingInnerStockPreview(input={},options={}){
  const cut=serialSwingInnerCutPreview(input);
  const {kerfMm=SERIAL_SWING_KERF_MM,endTrimMm,pieceAllowanceMm}=options;
  if(![kerfMm,endTrimMm,pieceAllowanceMm].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0)||endTrimMm>=6000)throw Error('Задайте ширину реза, суммарную торцовку хлыста и припуск на деталь');
  if(cut.totalMm===null)throw Error('Сначала подтвердите все внутренние детали');
  const stockMm=6000,capacity=stockMm-endTrimMm,eps=1e-7;
  const parts=cut.groups.flatMap((g,i)=>Array.from({length:g.count},(_,j)=>({id:(i+1)+'-'+(j+1),lengthMm:g.lengthMm,occupiedMm:g.lengthMm+pieceAllowanceMm+kerfMm}))).sort((a,b)=>b.occupiedMm-a.occupiedMm);
  if(parts.some(p=>p.occupiedMm>capacity+eps))throw Error('Заготовка с припусками не помещается в хлыст');
  const bins=[];
  for(const p of parts){
    let b=bins.find(x=>x.usedMm+p.occupiedMm<=capacity+eps);
    if(!b){b={usedMm:0,parts:[]};bins.push(b)}
    b.usedMm+=p.occupiedMm;b.parts.push(p);
  }
  const lower=Math.max(0,Math.ceil((parts.reduce((n,p)=>n+p.occupiedMm,0)-eps)/capacity));
  let best=bins,visited=0,proven=true;
  for(let count=lower;count<bins.length;count++){
    const trial=Array.from({length:count},()=>({usedMm:0,parts:[]}));
    function place(i){
      if(++visited>50000)return false;
      if(i===parts.length)return true;
      const p=parts[i],seen=new Set();
      for(const b of trial){
        const key=b.usedMm.toFixed(7);
        if(seen.has(key)||b.usedMm+p.occupiedMm>capacity+eps)continue;
        seen.add(key);const old=b.usedMm;b.usedMm+=p.occupiedMm;b.parts.push(p);
        if(place(i+1))return true;
        b.parts.pop();b.usedMm=old;
        if(visited>50000)return false;
      }
      return false;
    }
    if(place(0)){best=trial;break}
    if(visited>50000){proven=false;break}
  }
  const bars=best.map(b=>({parts:b.parts,usedMm:b.usedMm,trimMm:endTrimMm,remainderMm:Math.max(0,stockMm-b.usedMm-endTrimMm)}));
  return {version:'serialInnerStockPreviewV1',unit:'mm',status:'preliminary',stockMm,kerfMm,endTrimMm,pieceAllowanceMm,bars,count:bars.length,lowerBound:lower,minimumProven:proven,finishedMm:cut.totalMm,stockTotalMm:bars.length*stockMm,kerfTotalMm:parts.length*kerfMm,allowanceTotalMm:parts.length*pieceAllowanceMm,trimTotalMm:bars.length*endTrimMm,remainderTotalMm:bars.reduce((n,b)=>n+b.remainderMm,0),canReleaseProduction:false};
}
// Axis-only diagonal geometry for the universal frame. A strip meeting
// the two inside faces at a corner needs an approved end treatment;
// do not interpret axis length as a saw length or a purchasing quantity.
export function serialSwingBracePreview(input={}){
  const g=serialSwingNominalGeometry(input);
  if(!g.construction.bracing)throw Error('Диагонали предусмотрены только в универсальном каркасе');
  const face=g.construction.outer.faceMm;
  const leaves=g.leaves.map((l,i)=>{
    const w=l.clearWidthMm,h=l.clearHeightMm,rise=(h-face)/2,run=w*rise/h;
    const axisLengthMm=Math.hypot(run,rise);
    const angleDeg=Math.atan2(h,w)*180/Math.PI;
    const reverse=l.kind==='gate'&&i===1;
    return {leafIndex:i+1,kind:l.kind,profile:g.construction.profile,railLengthMm:w,railJointDeg:90,axisDirection:reverse?'descending':'ascending',axisAngleFromHorizontalDeg:angleDeg,diagonalPieces:2,diagonalRunMm:run,diagonalRiseMm:rise,diagonalAxisLengthEachMm:axisLengthMm,diagonalSawLengthMm:null,cornerTreatment:null};
  });
  return {version:'serialBraceAxisPreviewV1',unit:'mm',status:'preliminary',leaves,railTotalMm:leaves.reduce((n,l)=>n+l.railLengthMm,0),diagonalAxisTotalMm:leaves.reduce((n,l)=>n+2*l.diagonalAxisLengthEachMm,0),purchaseMm:null,canReleaseProduction:false};
}
// One versioned preliminary member register. Do not mix axis lengths,
// finished long-point dimensions and unapproved end treatments in one total.
export function serialSwingCutRegister(input={}){
  const g=serialSwingNominalGeometry(input),outer=serialSwingOuterCutPreview(input),inner=serialSwingInnerCutPreview(input);
  const rows=[],pending=[];
  const add=(role,profile,count,lengthMm,lengthBasis,extra={})=>rows.push({role,profile,count,lengthMm,lengthBasis,...extra});
  for(const x of outer.groups)add('outer-'+x.member,x.profile,x.count,x.longMm,'longPoint',{leafIndex:x.leafIndex,shortMm:x.shortMm,endJointDeg:45});
  for(const x of inner.groups)add('inner-'+x.member,x.profile,x.count,x.lengthMm,'finishedGeometry',{leafIndex:x.leafIndex,endJointDeg:90});
  for(const x of inner.unconfirmed)pending.push({role:'inner',...x});
  for(const x of g.receiverGeometry.receivers)add('receiver',x.profile,1,x.lengthMm,'nominal',{part:x.part,side:x.side,endJointDeg:null});
  if(g.receiverGeometry.receivers.length)pending.push({role:'receiver',reason:'Подтвердить форму торцов ответок'});
  if(g.construction.bracing){
    const brace=serialSwingBracePreview(input);
    for(const l of brace.leaves){
      add('brace-rail',l.profile,1,l.railLengthMm,'finishedGeometry',{leafIndex:l.leafIndex,endJointDeg:90});
      add('brace-diagonal',l.profile,2,l.diagonalAxisLengthEachMm,'axisOnly',{leafIndex:l.leafIndex,endJointDeg:null,axisAngleFromHorizontalDeg:l.axisAngleFromHorizontalDeg});
    }
    pending.push({role:'brace-diagonal',reason:'Подтвердить форму угловых торцов и точные размеры заготовок'});
  }
  if(g.rear?.closureNominalMm){
    add('rear-closure',g.rear.closureProfile,1,g.rear.closureNominalMm,'nominal',{endJointDeg:null});
    pending.push({role:'rear-closure',reason:g.rear.closureNominalMm>6000?'Нужно согласовать стыковку':'Подтвердить форму торцов закрывашки'});
  }
  if(g.rear?.bolts)pending.push({role:'rear-pins',reason:'Подтвердить состав штырей и запоров'});
  // Only fully known square-ended inner members may use this stock projection.
  // Never infer an overall purchasing quantity from this partial calculation.
  const innerStock=inner.totalMm>0&&inner.groups.every(x=>x.lengthMm+SERIAL_SWING_KERF_MM<=6000)?serialSwingInnerStockPreview(input,SERIAL_SWING_CUT_POLICY):null;
  return {version:'serialCutRegisterV1',unit:'mm',status:'preliminary',rows,pending,cutPolicyVersion:SERIAL_SWING_CUT_POLICY.version,kerfMm:SERIAL_SWING_KERF_MM,pieceAllowanceMm:SERIAL_SWING_CUT_POLICY.pieceAllowanceMm,endTrimMm:SERIAL_SWING_CUT_POLICY.endTrimMm,innerStock,rearFullKitNominalMm:g.rear?.fullKitNominalMm??null,purchaseMm:null,canQuote:false,canReleaseProduction:false};
}
// Known subset only: retain both outer frames, external receivers, rear
// supplies and the unaffected leaf. The affected leaf's internal members
// are NOT reused or counted twice. No complete material totals are issued.
export function serialBuiltInKnownRegister(input={}){
  const placement=serialBuiltInWicketPlacement(input);
  const base=serialSwingCutRegister({...input,product:'gate',wicketType:'separate'});
  const affected=placement.leafIndex;
  const rows=base.rows.filter(row=>row.leafIndex!==affected||row.role.startsWith('outer-'));
  const pending=base.pending.filter(row=>row.leafIndex!==affected);
  pending.push({role:'built-in-wicket',leafIndex:affected,reason:placement.topology?'Схема на всю высоту: верхняя труба и порог уже входят в наружную раму. Две стойки и полотно 60×40×2 согласованы. Их длины, длины трёх зон 20×20 и зазоры не рассчитаны. Ведомость неполная.':'Не рассчитаны две стойки, верхний узел, порог, полотно калитки, зазоры и замещаемые внутренние перемычки. Ведомость неполная.'});
  return {...base,version:'serialBuiltInKnownRegisterV1',complete:false,rows,pending,innerStock:null,rearFullKitNominalMm:null,purchaseMm:null,canQuote:false,canReleaseProduction:false};
}
export function simpleGateGeometry(input={}){
  const c={widthMm:3400,heightMm:1800,wicketWidthMm:1000,wicketHeightMm:1800,profile:'60x40x2',wicketType:'separate',gapMode:'excel',...input};
  const newMode=c.gapMode===SWING_RECEIVER_MODE;
  if(newMode&&c.includeRearClosure!==undefined&&typeof c.includeRearClosure!=='boolean')throw Error('Некорректный выбор задней закрывашки');
  const product=newMode?(c.product??'set'):'set';
  const approved=newMode?swingReceiverDimensions({...c,product}):null;
  const gate=product!=='wicket',wicket=product!=='gate';
  // Inactive fields are not measured inputs. Temporary defaults only allow
  // the existing formula to build both lists; the inactive list is discarded.
  const W=gate?c.widthMm:3400,H=gate?c.heightMm:1800,K=wicket?c.wicketWidthMm:1000,Q=wicket?c.wicketHeightMm:1800;
  for(const v of [W,H,K,Q])if(!Number.isSafeInteger(v)||v<=0||v>6000)throw Error('Допустимы целые размеры от 1 до 6000 мм');
  if(!['60x40x2','40x40x2','40x25x2'].includes(c.profile)||!['separate','builtIn'].includes(c.wicketType)||!['excel','sideClearance',SWING_RECEIVER_MODE].includes(c.gapMode))throw Error('Неизвестная конфигурация');
  const built=c.wicketType==='builtIn',small=c.profile==='40x25x2',w=approved?(approved.leafWidthMm??1665):(W-(c.gapMode==='excel'?20:60))/2,k=approved?(approved.wicketLeafWidthMm??940):K-(c.gapMode==='excel'?10:40),side=(w-K)/2,top=H-Q;
  if(w<=0||k<=0)throw Error('Проверьте размеры калитки и ворот');
  if(built&&side<=0)throw builtInFieldError('wicketWidthMm','Ширина встроенной калитки должна быть меньше ширины одной створки ('+builtInMetres(w)+' м).');
  if(built&&top<0)throw builtInFieldError('wicketHeightMm','Высота встроенной калитки не должна превышать высоту ворот ('+builtInMetres(H)+' м).');
  const repeat=(n,v)=>Array.from({length:n},()=>v);
  const extra=x=>Math.max(0,Math.ceil(x/1000)-1);
  const d=W>4000?Math.hypot(H,w):0,short=W>4000&&built?Math.hypot(H,side):0;
  let mainG=[],mainK=[],innerG=[],innerK=[];
  if(small){
    const full=Math.hypot(H,w),wd=Math.hypot(Q,k),sd=built?Math.hypot(H,side):0;
    mainG=[...repeat(4,H),...repeat(4,w),w,...(built?[side,side,full,sd,sd]:[w,full,full])];
    mainK=[...(built?[H,H,...(top>0?[K]:[])]:[]),Q,Q,k,k,k,wd];
  }else{
    // In the new mode start with leaf verticals only; append each receiver
    // exactly once below. The legacy workbook list stays unchanged.
    mainG=[...repeat(approved?4:6,H),...repeat(4,w)];
    mainK=built?[H,H,Q,Q,k,k]:approved?[Q,Q,k,k]:[Q,Q,Q,k,k];
    innerG=[...repeat(2,H),...repeat(3,w),...repeat(extra(w),H),d];
    innerG=built?[...innerG,...repeat(4,H),...repeat(6,side),...repeat(2*extra(side),H)]:[...innerG,...innerG];
    innerK=[Q,Q,k,k,k,...repeat(extra(k),Q),...(built?[short,short,...(top>0?[K,K,K,...repeat(extra(K),top)]:[])]:[])];
    if((built?extra(w)+2*extra(side):2*extra(w))>20||extra(k)>10||built&&extra(K)>10)throw Error('Размер превышает предел раскроя Excel');
  }
  if(approved){
    mainG.push(...approved.receivers.filter(x=>x.part==='gate').map(x=>x.lengthMm));
    mainK.push(...approved.receivers.filter(x=>x.part==='wicket').map(x=>x.lengthMm));
  }
  if(!gate){mainG=[];innerG=[]}
  if(!wicket){mainK=[];innerK=[]}
  const sum=a=>a.reduce((n,x)=>n+x,0);
  const main=packStock([...mainG,...mainK]),inner=packStock([...innerG,...innerK]),rear=gate&&(!newMode||c.includeRearClosure!==false)?W+800:0;
  return {configuration:c,leafWidthMm:gate?w:null,wicketLeafWidthMm:wicket?k:null,builtIn:built,main,inner,...(approved?{receiverGeometry:approved,canReleaseProduction:false}:{}),rearActualMm:rear,rearPurchaseMm:Math.ceil(rear/6000)*6000,rearNeedsJoin:rear>6000,
    gate:{mainMm:sum(mainG),innerMm:sum(innerG),stripMm:gate?H:0},wicket:{mainMm:sum(mainK),innerMm:sum(innerK),stripMm:wicket?Q:0}};
}
export function simpleGateUnfilledQuote(input,rates){
  // The new geometry is not approved for tariff/wage policy or sale yet.
  if(input?.gapMode===SWING_RECEIVER_MODE)throw Error('Тарифы и нормы труда для ответных профилей ещё не утверждены');
  const g=simpleGateGeometry(input),c=g.configuration,built=g.builtIn,small=c.profile==='40x25x2';
  // Workbook rates supplied by a trusted server or private owner environment, never bundled.
  const required=['mainPrice','innerPrice','stripPrice','hingePrice','lockPrice','paintPrice','cutDisc','grindDisc','wire','gas','rent','rearPrice','rearPaintArea','pins','mainPaintArea','innerPaintArea','hingePlate','wageGate','wageWicket','wageRound','frameMarkup'];
  if(!rates||required.some(k=>typeof rates[k]!=='number'||!Number.isFinite(rates[k])||rates[k]<0)||rates.wageRound<=0||rates.frameMarkup<=0)throw Error('Не заданы проверенные тарифы');
  const r=rates,W=c.widthMm,H=c.heightMm,Q=c.wicketHeightMm,K=c.wicketWidthMm,w=g.leafWidthMm,k=g.wicketLeafWidthMm,side=(w-K)/2;
  const baseW=(3400-20)/2,baseK=1000-10,baseH=1800;
  const n=x=>Math.max(0,Math.ceil(x/1000)-1),di=(x,y)=>Math.hypot(x,y),long=W>4000?di(H,w):0,short=built&&W>4000?di(H,side):0;
  // Wage baseline in workbook stays at Excel standard dimensions even when side clearances differ.
  const baseGate=small?4*baseH+6*baseW+2*di(baseH,baseW)+baseH:6*baseH+4*baseW+2*(2*baseH+3*baseW+n(baseW)*baseH)+baseH;
  const baseSide=(baseW-1000)/2;
  const baseWicket=small?(built?2*baseH+2*baseSide+2*di(baseH,baseSide)+2*baseH+3*baseK+di(baseH,baseK)+baseH:2*baseH+3*baseK+di(baseH,baseK)+baseH):(built?2*baseH+2*baseH+2*baseK+2*baseH+3*baseK+n(baseK)*baseH+baseH:3*baseH+2*baseK+2*baseH+3*baseK+n(baseK)*baseH+baseH);
  const wageGLength=small?4*H+6*w+2*di(H,w)+H:g.gate.mainMm+2*(2*H+3*w+n(w)*H+long)+H;
  const wageKLength=small?(built?2*H+2*side+2*di(H,side)+(H>Q?K:0)+2*Q+3*k+di(Q,k)+Q:g.wicket.mainMm+Q):g.wicket.mainMm+g.wicket.innerMm+Q;
  const wage=(b,actual,base)=>Math.ceil((Math.round(b*actual/base*100)/100)/r.wageRound-1e-10)*r.wageRound;
  const allocated=(total,part,all)=>all?total*part/all:0;
  const mainTotal=g.main.purchaseMm/1000*r.mainPrice,innerTotal=g.inner.purchaseMm/1000*r.innerPrice;
  const gateMain=allocated(mainTotal,g.gate.mainMm,g.main.actualMm),gateInner=allocated(innerTotal,g.gate.innerMm,g.inner.actualMm);
  const consumables=.1*(r.grindDisc+r.wire+r.gas);
  const othersG=H/1000*r.stripPrice+4*r.hingePrice+3*r.cutDisc+consumables+g.rearPurchaseMm/1000*r.rearPrice+r.pins+(small?4*r.hingePlate:0);
  const othersK=Q/1000*r.stripPrice+2*r.hingePrice+r.lockPrice+r.cutDisc+consumables+(small?2*r.hingePlate:0);
  const paintG=(g.gate.mainMm/1000*r.mainPaintArea+g.gate.innerMm/1000*r.innerPaintArea+g.rearActualMm/1000*r.rearPaintArea)*r.paintPrice;
  const paintK=(g.wicket.mainMm/1000*r.mainPaintArea+g.wicket.innerMm/1000*r.innerPaintArea)*r.paintPrice;
  const gateWage=wage(r.wageGate,wageGLength,baseGate),wicketWage=wage(r.wageWicket,wageKLength,baseWicket);
  const gateBare=gateMain+gateInner+othersG+r.rent+gateWage,wicketBare=(mainTotal-gateMain)+(innerTotal-gateInner)+othersK+r.rent+wicketWage;
  const bare=gateBare+wicketBare,painted=bare+paintG+paintK,cost=c.paint===false?bare:painted;
  const price=cost*r.frameMarkup,round100=n=>Math.round(n/100)*100;
  return {geometry:g,cost,bare,painted,gateCost:gateBare+(c.paint===false?0:paintG),wicketCost:wicketBare+(c.paint===false?0:paintK),paint:paintG+paintK,wage:gateWage+wicketWage,gateWage,wicketWage,price,retail:round100(price),profit:price-cost,
    gateRetail:round100((gateBare+(c.paint===false?0:paintG))*r.frameMarkup),wicketRetail:round100(price)-round100((gateBare+(c.paint===false?0:paintG))*r.frameMarkup)};
}


// Source: workbook sheets «Евроштакетник» rows 2–15, «Профнастил» rows 2–15,
// «Расчет» G18/G22:G36 and B43:D48. Only non-financial defaults are bundled.
export const SIMPLE_FILL_DEFAULTS=Object.freeze({picketWidthMm:120,singleGapMm:50,doubleGapMm:60,verticalScrews:4,horizontalScrews:6,sheetFullMm:1200,sheetWorkingMm:1140,sheetScrews:18});
function requireRates(rates,keys){
  if(!rates||keys.some(k=>typeof rates[k]!=='number'||!Number.isFinite(rates[k])||rates[k]<0))throw Error('Не заданы проверенные тарифы: '+keys.join(', '));
}
const up=n=>Math.ceil(n-1e-10);
const round100=n=>Math.round(n/100)*100;
export function simpleGateFill(input={},dimensions={}){
  const g=simpleGateGeometry(input),c=g.configuration;
  const fill=input.fill??'none',d={...SIMPLE_FILL_DEFAULTS,...dimensions};
  if(!['none','single','chess','horizontal','sheet'].includes(fill))throw Error('Выберите заполнение');
  if(c.profile==='40x40x2'&&!['none','single','sheet'].includes(fill))throw Error('Для 40×40×2 это заполнение недопустимо по Excel');
  for(const k of Object.keys(SIMPLE_FILL_DEFAULTS))if(!Number.isSafeInteger(d[k])||d[k]<0)throw Error('Некорректные параметры заполнения');
  if(d.picketWidthMm<=0||d.sheetFullMm<=0||d.sheetWorkingMm<=0||d.sheetWorkingMm>d.sheetFullMm)throw Error('Проверьте ширину заполнения');
  const H=c.heightMm,Q=c.wicketHeightMm,K=c.wicketWidthMm,W=c.widthMm,w=g.leafWidthMm,k=g.wicketLeafWidthMm,b=g.builtIn;
  const gate={front:0,back:0,spare:0,picketMm:0,screws:0,sheets:0,areaM2:0,workWidthM:0},wicket={...gate};
  const panels=[];
  if(fill==='sheet'){
    gate.sheets=up(W/d.sheetWorkingMm);
    wicket.sheets=b?0:up(K/d.sheetWorkingMm);
    const gross=gate.sheets*d.sheetFullMm*H/1e6;
    const fraction=b?Math.min(1,K*Q/(W*H)):0;
    gate.areaM2=gross*(1-fraction);
    wicket.areaM2=b?gross*fraction:wicket.sheets*d.sheetFullMm*Q/1e6;
    const screws=gate.sheets*d.sheetScrews;
    gate.screws=b?Math.round(screws*(1-fraction)):screws;
    wicket.screws=b?screws-gate.screws:wicket.sheets*d.sheetScrews;
  }else if(fill!=='none'){
    const side=(w-K)/2;
    const raw=[['gate',w,H],['gate',b?side:w,H],['gate',b?side:0,H],['wicket',k,Q],['gate',b?K:0,b?Math.max(H-Q,0):0]];
    const seen=new Set();
    for(const [part,width,height] of raw){
      if(width<=0||height<=0)continue;
      const horizontal=fill==='horizontal',single=fill==='single';
      const gap=single?d.singleGapMm:d.doubleGapMm;
      const span=horizontal?height:width,length=horizontal?width:height;
      const front=Math.max(1,up((span+gap)/(d.picketWidthMm+gap))),back=single?0:Math.max(0,front-1);
      const spare=!single&&!seen.has(length)?4:0;
      seen.add(length);
      const picketMm=(front+back+spare)*length,screws=(front+back)*(horizontal?d.horizontalScrews:d.verticalScrews);
      const p={part,widthMm:width,heightMm:height,lengthMm:length,front,back,spare,picketMm,screws};
      panels.push(p);
      const out=part==='gate'?gate:wicket;
      for(const key of ['front','back','spare','picketMm','screws'])out[key]+=p[key];
      out.workWidthM+=width/1000;
    }
  }
  const total=Object.fromEntries(Object.keys(gate).map(k=>[k,gate[k]+wicket[k]]));
  return {fill,gate,wicket,total,panels};
}
export function simpleGateExtras(input={}){
  const g=simpleGateGeometry(input),c=g.configuration;
  const postType=input.postType??'none',position=input.wicketPosition??'adjacent',link=input.link??false,installation=input.installation??'none';
  if(!['none','100x100','80x80','60x60'].includes(postType)||!['adjacent','separate'].includes(position)||typeof link!=='boolean')throw Error('Проверьте комплектацию столбов и связки');
  const allowed=g.builtIn?['none','builtIn']:['none','set','gate','wicket'];
  if(!allowed.includes(installation))throw Error('Выберите установку для выбранного типа калитки');
  const schemePosts=g.builtIn?2:position==='separate'?4:3;
  const manual=input.manualPosts;
  if(manual!==undefined&&manual!==null&&manual!==''&&(!Number.isSafeInteger(manual)||manual<0))throw Error('Количество столбов — целое неотрицательное число');
  return {postType,schemePosts,postCount:postType==='none'?0:(manual===undefined||manual===null||manual===''?schemePosts:manual),linkMm:link?c.widthMm+(g.builtIn?0:c.wicketWidthMm):0,installation};
}
export function simpleGateCompleteQuote(input,frameRates,fillRates,extraRates,dimensions){
  const frame=simpleGateUnfilledQuote(input,frameRates),fill=simpleGateFill(input,dimensions),extra=simpleGateExtras(input);
  const fr=fillRates;
  const costPart=(part,name)=>{
    let material=0,screws=0,labor=0;
    if(fill.fill==='sheet'){
      const laborKey=name==='gate'?'sheetGateLabor':'sheetWicketLabor';
      requireRates(fr,['sheetPrice','sheetScrewPrice',laborKey,'fillMarkup']);
      material=part.areaM2*fr.sheetPrice;screws=part.screws*fr.sheetScrewPrice;labor=fr[laborKey];
    }else if(fill.fill!=='none'){
      const materialKey=fill.fill==='single'?'singlePrice':'doublePrice';
      const laborKey={single:'singleLabor',chess:'chessLabor',horizontal:'horizontalLabor'}[fill.fill];
      requireRates(fr,[materialKey,'picketScrewPrice',laborKey,'fillMarkup']);
      material=part.picketMm/1000*fr[materialKey];screws=part.screws*fr.picketScrewPrice;labor=part.workWidthM*fr[laborKey];
    }
    const cost=material+screws+labor,price=fill.fill==='none'?0:cost*fr.fillMarkup;
    return {material,screws,labor,cost,price,profit:price-cost};
  };
  const gate=costPart(fill.gate,'gate'),wicket=costPart(fill.wicket,'wicket');
  let posts=0,link=0,installation=0;
  if(extra.postCount){const key='post'+extra.postType;requireRates(extraRates,[key]);posts=extra.postCount*extraRates[key]}
  if(extra.linkMm){requireRates(extraRates,['linkBase']);link=round100(extraRates.linkBase*extra.linkMm/4400)}
  if(extra.installation!=='none'){const key='install'+extra.installation;requireRates(extraRates,[key]);installation=extraRates[key]}
  const productCost=frame.cost+gate.cost+wicket.cost;
  const productPrice=frame.price+gate.price+wicket.price;
  const productRetail=round100(productPrice),gateRetail=round100(frame.gateCost*frameRates.frameMarkup+gate.price);
  return {frame,fill,extra,fillEconomics:{gate,wicket,cost:gate.cost+wicket.cost,price:gate.price+wicket.price},productCost,productPrice,productRetail,gateRetail,wicketRetail:productRetail-gateRetail,posts,link,installation,total:productRetail+posts+link+installation,
    productProfitBeforeRounding:productPrice-productCost,extrasProfit:null,netProfit:null};
}

// G-01: owner-approved geometry 05.12.2026. Explicit opt-in; legacy saved
// placements remain unchanged. No production release or purchase quantities.
function buildFullHeight60Dimensions(p){
 if(p.heightMode!=='fullHeight'||p.topology?.version!=='serialBuiltInFullHeight60V1')throw Error('Согласован только полноразмерный узел 60×40 с внутренней рамкой');
 const face=40,inner=20,zone=p.requestedWidthMm,h=p.leafHeightMm;
 const gapsMm={top:10,bottom:10,hinge:0,lock:10};
 const opening={widthMm:zone-2*face,heightMm:h-2*face};
 const door={profile:'60x40x2',widthMm:opening.widthMm-gapsMm.hinge-gapsMm.lock,heightMm:opening.heightMm-gapsMm.top-gapsMm.bottom};
 const jambs={profile:'60x40x2',count:2,lengthMm:opening.heightMm,endJointDeg:90};
 const zones=[{id:'leftFixed',widthMm:p.leftMm-face,heightMm:opening.heightMm},{id:'wicketDoor',widthMm:door.widthMm-2*face,heightMm:door.heightMm-2*face},{id:'rightFixed',widthMm:p.rightMm-face,heightMm:opening.heightMm}];
 if(zones.some(z=>!Number.isFinite(z.widthMm)||!Number.isFinite(z.heightMm)||z.widthMm<=2*inner||z.heightMm<=3*inner))throw Error('Недостаточные размеры для трёх отдельных рамок 20×20');
 const standard=zones.every(z=>z.widthMm<=1000)&&door.widthMm<=1000;
 return {version:'serialBuiltInFullHeight60V2',unit:'mm',status:'preliminary',widthBasis:'includingBothJambs',gapsMm,opening,door,jambs,zones,standard,extraTopMemberCount:0,extraThresholdCount:0,canQuote:false,canReleaseProduction:false};
}
function buildFullHeight60Register(p,base,widthMm){
 const d=buildFullHeight60Dimensions(p);
 const affected=p.leafIndex;
 const rows=base.rows.filter(row=>row.leafIndex!==affected||row.role.startsWith('outer-'));
 const pending=base.pending.filter(row=>row.leafIndex!==affected);
 const add=(role,profile,count,lengthMm,lengthBasis,extra)=>rows.push({role,profile,count,lengthMm,lengthBasis,leafIndex:affected,...extra});
 add('built-in-jamb','60x40x2',2,d.jambs.lengthMm,'finishedGeometry',{endJointDeg:90});
 for(const [member,lengthMm] of [['vertical',d.door.heightMm],['horizontal',d.door.widthMm]])add('built-in-door-'+member,'60x40x2',2,lengthMm,'longPoint',{shortMm:lengthMm-80,endJointDeg:45});
 const standard=d.standard&&widthMm<=4000&&!pending.some(x=>x.role==='inner');
 if(standard)for(const z of d.zones){
  add('built-in-inner-sideVertical','20x20x1.5',2,z.heightMm,'finishedGeometry',{zone:z.id,endJointDeg:90});
  add('built-in-inner-perimeterHorizontal','20x20x1.5',2,z.widthMm-40,'finishedGeometry',{zone:z.id,endJointDeg:90});
  add('built-in-inner-middleHorizontal','20x20x1.5',1,z.widthMm-40,'finishedGeometry',{zone:z.id,endJointDeg:90});
 }
 if(!standard)pending.push({role:'built-in-reinforcement',reason:'Уточнить внутренние стойки и усиление нестандартных габаритов'});
 pending.push({role:'built-in-hardware',reason:'Проверить реальный узел петли при номинальном зазоре 0 мм, замок и раскрой'});
 const nominalTotalsMm=standard?Object.fromEntries(['60x40x2','20x20x1.5','40x20x2'].map(profile=>[profile,rows.filter(r=>r.profile===profile).reduce((n,r)=>n+r.count*r.lengthMm,0)])):null;
 return {...d,register:{...base,version:'serialBuiltInFullHeightRegisterV2',rows,pending,complete:false,geometryComplete:standard,nominalTotalsMm,innerStock:null,rearFullKitNominalMm:null,purchaseMm:null,canQuote:false,canReleaseProduction:false}};
}
export function serialBuiltInFullHeightGeometry(input={}){
 const p=serialBuiltInWicketPlacement(input);
 const base=serialSwingCutRegister({...input,product:'gate',wicketType:'separate'});
 return buildFullHeight60Register(p,base,input.widthMm);
}
