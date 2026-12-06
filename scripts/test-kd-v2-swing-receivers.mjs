import test from 'node:test';
import assert from 'node:assert/strict';
import {SWING_RECEIVER_MODE,swingReceiverDimensions,simpleGateGeometry,simpleGateUnfilledQuote} from '../surveyor-app/simple-gate-engine.js';
const standard={widthMm:3400,heightMm:1800,wicketWidthMm:1000,wicketHeightMm:1800,wicketType:'separate',gapMode:SWING_RECEIVER_MODE};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
for(const [profile,w,k,oddW,oddK] of [['40x25x2',1665,940,1790.5,890],['60x40x2',1650,910,1775.5,860]]){
  test(profile+' standard and odd opening',()=>{
    const a=swingReceiverDimensions({...standard,profile});
    assert.equal(a.leafWidthMm,w);assert.equal(a.wicketLeafWidthMm,k);
    assert.equal(a.receiverTotalMm,7200);assert.equal(a.receivers.length,4);
    assert.deepEqual(a.receivers.map(x=>x.side),['left','right','hinge','lock']);
    assert.ok(a.receivers.every(x=>x.profile===profile));
    const b=swingReceiverDimensions({...standard,profile,widthMm:3651,wicketWidthMm:950});
    assert.equal(b.leafWidthMm,oddW);assert.equal(b.wicketLeafWidthMm,oddK);
    assert.equal(2*b.leafWidthMm+2*b.receivers[0].widthMm+20,3651);
    assert.equal(b.wicketLeafWidthMm+2*b.receivers[2].widthMm+10,950);
  });
  test(profile+' individual products and unequal heights',()=>{
    const a=swingReceiverDimensions({...standard,profile,heightMm:1900,wicketHeightMm:1700});
    assert.deepEqual(a.receivers.map(x=>x.lengthMm),[1900,1900,1700,1700]);
    const g=swingReceiverDimensions({profile,product:'gate',widthMm:3400,heightMm:1900});
    const k=swingReceiverDimensions({profile,product:'wicket',wicketWidthMm:1000,wicketHeightMm:1700});
    assert.equal(g.receiverTotalMm,3800);assert.equal(k.receiverTotalMm,3400);
    assert.equal(g.wicketLeafWidthMm,null);assert.equal(k.leafWidthMm,null);
  });
  test(profile+' material count and stock conservation',()=>{
    const a=simpleGateGeometry({...standard,profile});
    assert.equal(a.leafWidthMm,w);assert.equal(a.wicketLeafWidthMm,k);
    assert.equal(a.receiverGeometry.receivers.length,4);
    const gate=profile==='40x25x2'?6*1800+6*w+2*Math.hypot(1800,w):6*1800+4*w;
    const wicket=profile==='40x25x2'?4*1800+3*k+Math.hypot(1800,k):4*1800+2*k;
    near(a.gate.mainMm,gate);near(a.wicket.mainMm,wicket);near(a.main.actualMm,gate+wicket);
    near(a.main.bins.reduce((n,b)=>n+b.used,0),a.main.actualMm);
    assert.ok(a.main.bins.every(b=>b.used<=6000+1e-7));
    assert.equal(a.canReleaseProduction,false);
  });
}
test('legacy modes unchanged; no implicit upgrade',()=>{
  for(const [gapMode,w,k] of [['excel',1690,990],['sideClearance',1670,960]]){
    const a=simpleGateGeometry({...standard,profile:'40x25x2',gapMode});
    assert.equal(a.leafWidthMm,w);assert.equal(a.wicketLeafWidthMm,k);assert.equal(a.receiverGeometry,undefined);
    near(a.main.actualMm,6*1800+6*w+3*k+2*Math.hypot(1800,w)+Math.hypot(1800,k));
  }
});
test('unapproved configurations and malformed inputs rejected',()=>{
  for(const patch of [{profile:'40x40x2'},{wicketType:'builtIn'},{widthMm:100},{wicketWidthMm:80},{heightMm:0},{widthMm:3400.5},{heightMm:6001}]){
    assert.throws(()=>simpleGateGeometry({...standard,profile:'40x25x2',...patch}));
  }
  assert.throws(()=>swingReceiverDimensions({...standard,profile:'40x25x2',product:'other'}));
});
test('new geometry cannot issue a price via old tariff policy',()=>{
  assert.throws(()=>simpleGateUnfilledQuote({...standard,profile:'40x25x2'},{}),/Тарифы и нормы труда/);
});

import {swingFramePlan,swingDimensionModel} from '../surveyor-app/v2-swing-frame.js';
import {normalizeBasketDraft} from '../surveyor-app/v2-basket-input.js';
// The basket projection imports the existing browser-only canopy modules.
 // Provide their isolated namespace before the dynamic import in Node.
 // No production browser code is changed, and no DOM behaviour is mocked.
globalThis.window={};
const {basketMaterialQuantities}=await import('../surveyor-app/v2-material-quantities.js');
import {serialFrameParts} from './kd-private-serial-frame.mjs';
for(const profile of ['40x25x2','60x40x2'])test(profile+' editor, saved projection and individual material plans',()=>{
 const draft=normalizeBasketDraft('frames',{profile,gapMode:SWING_RECEIVER_MODE});
 const all=swingFramePlan(draft);assert.deepEqual(all.errors,[]);assert.equal(all.receiverGeometry.receiverTotalMm,7200);assert.equal(all.quoteInput,null);
 const model=swingDimensionModel(draft);assert.deepEqual(model.receiverGeometry,all.receiverGeometry);assert.equal(model.leaves[0].widthMm,all.leaves[0].width);
 const line=basketMaterialQuantities([{id:'qa-receiver',kind:'frames',draft}]).lines[0];near(line.rows[0].used,all.materials[0].mm/1000);assert.equal(line.rows[0].buy,all.materials[0].stock*6);
 const g=swingFramePlan({...draft,product:'gate',wicketWidthMm:'',wicketHeightMm:''}),k=swingFramePlan({...draft,product:'wicket',gateWidthMm:'',gateHeightMm:''});
 assert.deepEqual(g.errors,[]);assert.deepEqual(k.errors,[]);assert.equal(g.receiverGeometry.receivers.length,2);assert.equal(k.receiverGeometry.receivers.length,2);assert.equal(g.leaves.length,2);assert.equal(k.leaves.length,1);near(g.materials[0].mm+k.materials[0].mm,all.materials[0].mm);assert.ok(!k.materials.some(m=>m.profile==='40x20x2'));
 assert.equal(swingFramePlan({...draft,wicketType:'builtIn'}).errors.length>0,true);assert.equal(swingFramePlan({...draft,fill:'sheet'}).errors.length>0,true);
 assert.equal(normalizeBasketDraft('frames',{}).gapMode,'sideClearance');assert.throws(()=>serialFrameParts(draft),/Тарифы/);
});

for(const profile of ['40x25x2','60x40x2'])test(profile+' all 64 independent serial supply options',()=>{
 const base={profile,gapMode:SWING_RECEIVER_MODE};
 const complete=swingFramePlan({...base,includeReceivers:true});
 for(let bits=0;bits<64;bits++){
  const [includeReceivers,hinges,lock,bolts,paint,includeRearClosure]=Array.from({length:6},(_,i)=>Boolean(bits&(1<<i)));
  const d=normalizeBasketDraft('frames',{...base,includeReceivers,hinges,lock,bolts,paint,includeRearClosure});
  const p=swingFramePlan(d);assert.deepEqual(p.errors,[]);
  const width=includeReceivers?(profile==='40x25x2'?1665:1650):1690,kw=includeReceivers?(profile==='40x25x2'?940:910):990;
  assert.deepEqual(p.leaves.map(l=>l.width),[width,width,kw]);
  assert.equal(p.receiverGeometry.receivers.length,includeReceivers?4:0);
  assert.equal(p.receiverGeometry.receiverTotalMm,includeReceivers?7200:0);
  const main=profile==='40x25x2'?6*1800+6*width+3*kw+2*Math.hypot(1800,width)+Math.hypot(1800,kw):6*1800+4*width+2*kw;
  near(p.materials[0].mm,main+(includeReceivers?7200:0));
  assert.equal(p.materials.some(m=>m.profile==='40x20x2'),includeRearClosure);
  if(includeRearClosure)near(p.materials.find(m=>m.profile==='40x20x2').mm,4200);
  assert.equal(p.accessories.hinges,hinges?6:0);assert.equal(p.accessories.lock,lock?1:0);assert.equal(p.accessories.bolts,bolts?1:0);assert.equal(p.paint,paint);assert.equal(p.quoteInput,null);
  const model=swingDimensionModel(d);assert.equal(model.receiverGeometry.includeReceivers,includeReceivers);
  const quantities=basketMaterialQuantities([{id:'qa-options',kind:'frames',draft:d}]);const line=quantities.lines[0];
  near(line.rows[0].used,p.materials[0].mm/1000);assert.equal(quantities.canReleaseProduction,false);
  for(const [key,on] of [['hinges',hinges],['lock',lock],['bolts',bolts]])assert.equal(line.rows.some(x=>x.key===key),on);
  assert.equal(line.missing.includes('Подтвердить покрытие и расход краски'),paint);
  assert.equal(line.rows.some(x=>/ответн/i.test(x.label)),false);
 }
 assert.throws(()=>swingReceiverDimensions({...standard,profile,includeReceivers:'false'}));
 assert.equal(swingFramePlan({...base,includeReceivers:'false'}).errors.length>0,true);
 for(const product of ['gate','wicket']){
  const a=swingFramePlan({...base,product,includeReceivers:true}),b=swingFramePlan({...base,product,includeReceivers:false});
  const p=profile==='40x25x2'?25:40;
  assert.equal(b.leaves[0].width-a.leaves[0].width,product==='gate'?p:2*p);
  assert.equal(b.receiverGeometry.receiverTotalMm,0);
 }
 assert.equal(swingFramePlan({...base,includeRearClosure:'false'}).errors.length>0,true);
 const old={profile,gapMode:'excel'};
 assert.deepEqual(swingFramePlan({...old,includeReceivers:true}).materials,swingFramePlan({...old,includeReceivers:false,includeRearClosure:false}).materials);
});


// The current owner-approved design is not the former receiverV1 topology.
import {serialSwingConstruction,serialSwingNominalGeometry} from '../surveyor-app/simple-gate-engine.js';
test('serial construction purpose matrix and explicit empty supply',()=>{
 for(const purpose of ['sheet','single','chess','louver'])for(const profile of ['40x25x2','60x40x2']){
  if(profile==='40x25x2'&&['chess','louver'].includes(purpose)){
   assert.throws(()=>serialSwingConstruction({purpose,profile,fill:'none'}),/60×40/);continue;
  }
  const a=serialSwingConstruction({purpose,profile,fill:'none'});
  assert.equal(a.outer.faceMm,profile==='40x25x2'?25:40);
  assert.equal(a.outer.depthMm,profile==='40x25x2'?40:60);
  assert.equal(a.outer.cornerJointDeg,45);
  assert.equal(a.canReleaseProduction,false);
  if(purpose==='louver'){assert.equal(a.inner,null);assert.throws(()=>serialSwingConstruction({purpose,profile,fill:'louver'}));}
  else{
   assert.equal(a.inner.profile,'20x20x1.5');assert.equal(a.inner.zFromFrontMm,20);assert.equal(a.inner.zToFrontMm,40);
   assert.equal(a.inner.rearRecessMm,profile==='40x25x2'?0:20);
   assert.equal(a.inner.alignment,profile==='40x25x2'?'rearFlush':'center');
   assert.deepEqual(serialSwingConstruction({purpose,profile,fill:purpose}).inner,a.inner);
  }
  assert.throws(()=>serialSwingConstruction({purpose,profile,fill:'horizontal'}));
 }
 for(const purpose of ['horizontal','unknown',undefined])assert.throws(()=>serialSwingConstruction({purpose,profile:'60x40x2'}));
 assert.throws(()=>serialSwingConstruction({purpose:'sheet',profile:'40x40x2'}));
});
test('new nominal topology counts both profiles and excludes obsolete diagonals',()=>{
 const a=serialSwingNominalGeometry({...standard,purpose:'sheet',profile:'40x25x2'});
 const b=serialSwingNominalGeometry({...standard,purpose:'single',profile:'40x25x2'});
 assert.deepEqual(a.leaves,b.leaves);
 assert.equal(a.outerNominalMm,26540);assert.equal(a.innerNominalMm,26360);
 assert.deepEqual(a.leaves.map(l=>[l.clearWidthMm,l.clearHeightMm,l.inner.extraVerticals]),[[1615,1750,1],[1615,1750,1],[890,1750,0]]);
 const c=serialSwingNominalGeometry({...standard,purpose:'chess',profile:'60x40x2'});
 assert.equal(c.outerNominalMm,26420);assert.equal(c.innerNominalMm,25670);
 const d=serialSwingNominalGeometry({...standard,purpose:'louver',profile:'60x40x2'});
 assert.equal(d.outerNominalMm,c.outerNominalMm);assert.equal(d.innerNominalMm,0);assert.ok(d.leaves.every(l=>l.inner===null));
 assert.equal(d.construction.louverInternalMembers,false);assert.ok(d.warnings.some(w=>w.includes('Ламели')));
 for(const g of [a,b,c,d]){assert.equal(g.canReleaseProduction,false);assert.equal(g.canQuote,false);assert.equal(g.fillCalculated,false);assert.equal(g.status,'preliminary')}
 const no=serialSwingNominalGeometry({...standard,purpose:'sheet',profile:'40x25x2',includeReceivers:false});
 assert.equal(no.outerNominalMm,19540);assert.equal(no.receiverGeometry.receiverTotalMm,0);
 const only=serialSwingNominalGeometry({purpose:'single',profile:'40x25x2',product:'wicket',wicketWidthMm:1000,wicketHeightMm:1800});
 assert.equal(only.leaves.length,1);assert.equal(only.outerNominalMm,9080);
 const wide=serialSwingNominalGeometry({...standard,purpose:'sheet',profile:'40x25x2',widthMm:4500});assert.ok(wide.warnings.some(w=>w.includes('более 4 м')));
});


test('current serial topology: optional rear supply and no internal louver members',()=>{
 for(const [purpose,profile] of [['sheet','40x25x2'],['single','40x25x2'],['sheet','60x40x2'],['single','60x40x2'],['chess','60x40x2'],['louver','60x40x2']]){
  const base={...standard,purpose,profile};
  const a=serialSwingNominalGeometry(base);
  assert.equal(a.rear.includeRearClosure,true);assert.equal(a.rear.bolts,true);assert.equal(a.rear.closureNominalMm,4040);assert.equal(a.rear.pinCount,null);
  for(const includeRearClosure of [false,true])for(const bolts of [false,true]){
   const b=serialSwingNominalGeometry({...base,includeRearClosure,bolts});
   assert.equal(b.rear.includeRearClosure,includeRearClosure);assert.equal(b.rear.bolts,bolts);assert.equal(b.rear.closureNominalMm,includeRearClosure?4040:0);
   assert.deepEqual(b.leaves,a.leaves);assert.equal(b.outerNominalMm,a.outerNominalMm);assert.equal(b.canQuote,false);
  }
  assert.throws(()=>serialSwingNominalGeometry({...base,bolts:'false'}));
  assert.throws(()=>serialSwingNominalGeometry({...base,includeRearClosure:'false'}));
 }
 const only=serialSwingNominalGeometry({purpose:'louver',profile:'60x40x2',product:'wicket',wicketWidthMm:1000,wicketHeightMm:1800});
 assert.equal(only.rear,null);assert.equal(only.innerNominalMm,0);assert.equal(only.construction.louverInternalMembers,false);assert.equal(only.canReleaseProduction,false);
});


test('universal 40x20 frame: gate and wicket, no receivers, nominal bracing only',()=>{
 const base={...standard,purpose:'universal',profile:'40x20x2'};
 const a=serialSwingNominalGeometry(base);
 assert.deepEqual(a.construction.outer,{faceMm:40,depthMm:20,wallMm:2,cornerJointDeg:45});
 assert.equal(a.construction.inner,null);assert.equal(a.innerNominalMm,0);
 assert.equal(a.receiverGeometry.includeReceivers,false);assert.equal(a.receiverGeometry.receiverTotalMm,0);
 assert.deepEqual(a.leaves.map(l=>[l.widthMm,l.clearWidthMm,l.clearHeightMm]),[[1690,1610,1720],[1690,1610,1720],[990,910,1720]]);
 assert.ok(a.leaves.every(l=>l.bracing.diagonalPieces===2&&l.bracing.middleHorizontalContinuous));
 assert.equal(a.outerNominalMm,19540);
 near(a.bracingNominalMm,2*(1610+Math.hypot(1610,1720))+910+Math.hypot(910,1720));
 near(a.mainNominalMm,a.outerNominalMm+a.bracingNominalMm);
 assert.equal(a.rear.closureNominalMm,4040);assert.equal(a.canQuote,false);assert.equal(a.canReleaseProduction,false);
 for(const product of ['gate','wicket']){
  const b=serialSwingNominalGeometry({...base,product});assert.equal(b.leaves.length,product==='gate'?2:1);assert.equal(b.receiverGeometry.receiverTotalMm,0);
 }
 for(const patch of [{includeReceivers:true},{includeReceivers:'false'},{purpose:'chess'},{purpose:'louver'},{purpose:'sheet'},{fill:'sheet'},{wicketType:'builtIn'}])assert.throws(()=>serialSwingNominalGeometry({...base,...patch}));
 assert.throws(()=>serialSwingNominalGeometry({...base,profile:'40x25x2'}));
 assert.throws(()=>simpleGateGeometry({...standard,profile:'40x20x2',gapMode:SWING_RECEIVER_MODE,includeReceivers:false}));
});


test('serial editor, basket and geometry share nominal quantities, not purchasing',()=>{
 for(const [purpose,profile] of [['sheet','40x25x2'],['single','40x25x2'],['sheet','60x40x2'],['single','60x40x2'],['chess','60x40x2'],['louver','60x40x2'],['universal','40x20x2']]){
  const draft=normalizeBasketDraft('frames',{gapMode:'serialConstructionV2',purpose,profile,includeReceivers:purpose!=='universal',bolts:true,hinges:true});
  const plan=swingFramePlan(draft);assert.deepEqual(plan.errors,[]);assert.equal(plan.quoteInput,null);assert.ok(plan.materials.every(m=>m.nominal&&m.stock===undefined));
  assert.equal(plan.serialGeometry.construction.purpose,purpose);assert.equal(plan.accessories.hinges,6);
  const model=swingDimensionModel(draft);assert.deepEqual(model.serialGeometry,plan.serialGeometry);
  const q=basketMaterialQuantities([{id:'qa-serial',kind:'frames',draft}]);assert.equal(q.canReleaseProduction,false);assert.equal(q.lines[0].rows[0].referenceOnly,true);assert.equal(q.lines[0].rows[0].buy,null);
  assert.equal(plan.materials.some(m=>m.role==='Внутренняя рамка'),!['louver','universal'].includes(purpose));
  assert.throws(()=>serialFrameParts(draft),/Тарифы/);
 }
 assert.ok(swingFramePlan({gapMode:'serialConstructionV2',purpose:'chess',profile:'40x25x2'}).errors.length);
 assert.ok(swingFramePlan({gapMode:'serialConstructionV2',purpose:'universal',profile:'40x20x2',includeReceivers:true}).errors.length);
 assert.equal(normalizeBasketDraft('frames',{}).gapMode,'sideClearance');
});


import {serialSwingOuterCutPreview} from '../surveyor-app/simple-gate-engine.js';
test('outer mitre preview uses actual face width and excludes rear, receivers and internal members',()=>{
 for(const [purpose,profile,face,w,k,total] of [
  ['universal','40x20x2',40,1690,990,19540],
  ['sheet','40x25x2',25,1665,940,19340],
  ['chess','60x40x2',40,1650,910,19220],
  ['louver','60x40x2',40,1650,910,19220]
 ]){
  const base={...standard,purpose,profile,includeReceivers:purpose!=='universal'};
  const a=serialSwingOuterCutPreview(base);
  assert.equal(a.groups.length,6);assert.equal(a.groups.reduce((n,x)=>n+x.count,0),12);
  assert.equal(a.totalLongMm,total);
  assert.deepEqual(a.groups.map(x=>[x.longMm,x.shortMm]),[[1800,1800-2*face],[w,w-2*face],[1800,1800-2*face],[w,w-2*face],[1800,1800-2*face],[k,k-2*face]]);
  assert.ok(a.groups.every(x=>x.endJointDeg===45&&x.profile===profile));
  assert.equal(a.receiverNominalMm,purpose==='universal'?0:7200);
  assert.equal(a.rearClosureNominalMm,4040);assert.equal(a.purchaseMm,null);assert.equal(a.kerfMm,null);assert.equal(a.allowanceMm,null);assert.equal(a.canReleaseProduction,false);
  const none=serialSwingOuterCutPreview({...base,includeReceivers:false,includeRearClosure:false});
  assert.equal(none.totalLongMm,19540);assert.equal(none.receiverNominalMm,0);assert.equal(none.rearClosureNominalMm,0);
  const wicket=serialSwingOuterCutPreview({...base,product:'wicket'});
  assert.equal(wicket.groups.length,2);assert.equal(wicket.totalLongMm,2*(1800+k));assert.equal(wicket.rearClosureNominalMm,0);
 }
 const odd=serialSwingOuterCutPreview({...standard,purpose:'universal',profile:'40x20x2',widthMm:3651});
 assert.equal(odd.groups[1].longMm,1815.5);assert.equal(odd.groups[1].shortMm,1735.5);
});


import {serialSwingInnerCutPreview} from '../surveyor-app/simple-gate-engine.js';
test('inner square joints: continuous sides and middle rail, split centred vertical',()=>{
 for(const [purpose,profile,h,w,k,v,total] of [
  ['sheet','40x25x2',1750,1575,850,845,25880],
  ['chess','60x40x2',1720,1530,790,830,25190]
 ]){
  const a=serialSwingInnerCutPreview({...standard,purpose,profile});
  assert.equal(a.groups.reduce((n,x)=>n+x.count,0),19);
  assert.deepEqual(a.groups.filter(x=>x.leafIndex===1).map(x=>[x.member,x.count,x.lengthMm]),[['sideVertical',2,h],['perimeterHorizontal',2,w],['middleHorizontal',1,w],['splitCentralVertical',2,v]]);
  assert.deepEqual(a.groups.filter(x=>x.leafIndex===3).map(x=>[x.member,x.count,x.lengthMm]),[['sideVertical',2,h],['perimeterHorizontal',2,k],['middleHorizontal',1,k]]);
  assert.ok(a.groups.every(x=>x.endJointDeg===90&&x.profile==='20x20x1.5'));
  assert.equal(a.totalMm,total);assert.equal(a.purchaseMm,null);assert.equal(a.canReleaseProduction,false);
 }
 for(const [purpose,profile] of [['louver','60x40x2'],['universal','40x20x2']]){
  const a=serialSwingInnerCutPreview({...standard,purpose,profile});assert.deepEqual(a.groups,[]);assert.equal(a.totalMm,0);
 }
 const wide=serialSwingInnerCutPreview({...standard,purpose:'sheet',profile:'40x25x2',widthMm:4500});assert.equal(wide.totalMm,null);assert.equal(wide.unconfirmed.length,2);
});


import {serialSwingInnerStockPreview} from '../surveyor-app/simple-gate-engine.js';
test('inner stock preview: explicit losses and conservation, minimum bar count',()=>{
 for(const [purpose,profile,finished] of [['sheet','40x25x2',25880],['chess','60x40x2',25190]]){
  const input={...standard,purpose,profile};
  for(const options of [{kerfMm:0,endTrimMm:0,pieceAllowanceMm:0},{kerfMm:3,endTrimMm:10,pieceAllowanceMm:1},{kerfMm:5,endTrimMm:20,pieceAllowanceMm:2}]){
   const a=serialSwingInnerStockPreview(input,options);
   assert.equal(a.count,5);assert.equal(a.lowerBound,5);assert.equal(a.minimumProven,true);assert.equal(a.finishedMm,finished);
   assert.equal(a.bars.flatMap(b=>b.parts).length,19);assert.equal(new Set(a.bars.flatMap(b=>b.parts.map(p=>p.id))).size,19);
   assert.ok(a.bars.every(b=>b.usedMm+b.trimMm<=6000+1e-7&&b.remainderMm>=0));
   near(a.stockTotalMm,a.finishedMm+a.kerfTotalMm+a.allowanceTotalMm+a.trimTotalMm+a.remainderTotalMm);
   assert.equal(a.canReleaseProduction,false);
  }
  for(const options of [{},{kerfMm:-1,endTrimMm:0,pieceAllowanceMm:0},{kerfMm:3,endTrimMm:6000,pieceAllowanceMm:0}])assert.throws(()=>serialSwingInnerStockPreview(input,options));
 }
 assert.throws(()=>serialSwingInnerStockPreview({...standard,purpose:'sheet',profile:'40x25x2',widthMm:4500},{kerfMm:3,endTrimMm:10,pieceAllowanceMm:0}));
});


import {SERIAL_SWING_KERF_MM} from '../surveyor-app/simple-gate-engine.js';
test('approved 3 mm kerf default; trim and allowance remain explicit',()=>{
 assert.equal(SERIAL_SWING_KERF_MM,3);
 for(const [purpose,profile,finished,remainder] of [['sheet','40x25x2',25880,4063],['chess','60x40x2',25190,4753]]){
  const input={...standard,purpose,profile};
  const a=serialSwingInnerStockPreview(input,{endTrimMm:0,pieceAllowanceMm:0});
  assert.equal(a.kerfMm,3);assert.equal(a.kerfTotalMm,57);assert.equal(a.count,5);assert.equal(a.finishedMm,finished);near(a.remainderTotalMm,remainder);
  assert.throws(()=>serialSwingInnerStockPreview(input,{endTrimMm:0}));
 }
});


import {serialSwingBracePreview} from '../surveyor-app/simple-gate-engine.js';
test('universal brace axes exclude continuous middle rail, not saw lengths',()=>{
 const base={...standard,purpose:'universal',profile:'40x20x2'};
 const a=serialSwingBracePreview(base);
 assert.equal(a.leaves.length,3);assert.equal(a.railTotalMm,4130);
 assert.deepEqual(a.leaves.map(l=>l.axisDirection),['ascending','descending','ascending']);
 for(const [i,l] of a.leaves.entries()){
  const w=i<2?1610:910;
  assert.equal(l.railLengthMm,w);assert.equal(l.diagonalRiseMm,840);
  near(l.diagonalRunMm,w*840/1720);
  near(l.diagonalAxisLengthEachMm,Math.hypot(w,1720)*840/1720);
  assert.equal(l.diagonalPieces,2);assert.equal(l.diagonalSawLengthMm,null);assert.equal(l.cornerTreatment,null);
 }
 assert.equal(a.canReleaseProduction,false);assert.equal(a.purchaseMm,null);
 assert.equal(serialSwingBracePreview({...base,product:'wicket'}).leaves.length,1);
 assert.throws(()=>serialSwingBracePreview({...base,purpose:'sheet',profile:'40x25x2'}));
});


import {serialSwingCutRegister} from '../surveyor-app/simple-gate-engine.js';
test('unified cut register keeps geometry, axis and nominal rows distinct',()=>{
 for(const [purpose,profile] of [['sheet','40x25x2'],['single','40x25x2'],['sheet','60x40x2'],['single','60x40x2'],['chess','60x40x2'],['louver','60x40x2'],['universal','40x20x2']]){
  const base={...standard,purpose,profile};
  const a=serialSwingCutRegister(base);
  const count=role=>a.rows.filter(x=>x.role.startsWith(role)).reduce((n,x)=>n+x.count,0);
  assert.equal(count('outer'),12);assert.equal(count('inner'),['louver','universal'].includes(purpose)?0:19);
  assert.equal(count('receiver'),purpose==='universal'?0:4);assert.equal(count('rear-closure'),1);
  assert.equal(count('brace-rail'),purpose==='universal'?3:0);assert.equal(count('brace-diagonal'),purpose==='universal'?6:0);
  assert.ok(a.rows.filter(x=>x.role==='brace-diagonal').every(x=>x.lengthBasis==='axisOnly'&&x.endJointDeg===null));
  assert.equal(a.kerfMm,3);assert.equal(a.endTrimMm,0);assert.equal(a.pieceAllowanceMm,0);assert.equal(a.cutPolicyVersion,'serialDirectCutV1');assert.equal(a.purchaseMm,null);assert.equal(a.canQuote,false);assert.equal(a.canReleaseProduction,false);
  if(count('inner')){assert.equal(a.innerStock.count,5);assert.equal(a.innerStock.kerfTotalMm,57);assert.equal(a.innerStock.minimumProven,true);assert.equal(a.innerStock.remainderTotalMm,profile==='40x25x2'?4063:4753)}else assert.equal(a.innerStock,null);
  const bare=serialSwingCutRegister({...base,includeReceivers:false,includeRearClosure:false,bolts:false});assert.ok(!bare.rows.some(x=>x.role==='receiver'||x.role==='rear-closure'));
  const k=serialSwingCutRegister({...base,product:'wicket'});assert.equal(k.rows.filter(x=>x.role.startsWith('outer')).reduce((n,x)=>n+x.count,0),4);assert.ok(!k.rows.some(x=>x.role==='rear-closure'));
 }
});


test('approved width-dependent rear kit includes closure once and does not invent pin lengths',()=>{
 const draft=normalizeBasketDraft('frames',{gapMode:'serialConstructionV2',purpose:'sheet',profile:'40x25x2',bolts:true,includeRearClosure:true});
 for(const product of ['gate','set'])for(const width of [3000,3399,3400,3401,4000,4500,5000])for(const includeRearClosure of [false,true])for(const bolts of [false,true]){
  const p=swingFramePlan({...draft,product,gateWidthMm:width,includeRearClosure,bolts});
  assert.deepEqual(p.errors,[]);
  const full=includeRearClosure&&bolts;
  assert.equal(p.cutRegister.rearFullKitNominalMm,full?width+640:null);
  const materials=p.materials.filter(m=>m.profile==='40x20x2');
  assert.equal(materials.length,includeRearClosure?1:0);
  if(includeRearClosure)assert.equal(materials[0].mm,width+640);
  const closure=p.cutRegister.rows.filter(r=>r.role==='rear-closure');
  assert.equal(closure.length,includeRearClosure?1:0);
  if(includeRearClosure)assert.equal(closure[0].lengthMm,width+640);
  assert.equal(p.cutRegister.rows.some(r=>r.role==='rear-pins'),false);
  assert.equal(p.cutRegister.purchaseMm,null);assert.equal(p.cutRegister.canQuote,false);assert.equal(p.cutRegister.canReleaseProduction,false);
 }
 const wicket=swingFramePlan({...draft,product:'wicket'});assert.equal(wicket.cutRegister.rearFullKitNominalMm,null);
 const built=swingFramePlan({...draft,profile:'60x40x2',wicketType:'builtIn',builtInGeometryVersion:'serialBuiltInFullHeight60V2'});assert.deepEqual(built.errors,[]);assert.equal(built.cutRegister.rearFullKitNominalMm,null);
});

test('serial drawings and material estimates use the same preliminary register',()=>{
 for(const [purpose,profile,total] of [['sheet','40x25x2',25880],['chess','60x40x2',25190],['universal','40x20x2',0],['louver','60x40x2',0]]){
  const draft=normalizeBasketDraft('frames',{gapMode:'serialConstructionV2',purpose,profile,includeReceivers:purpose!=='universal'});
  const plan=swingFramePlan(draft),model=swingDimensionModel(draft);
  assert.deepEqual(plan.errors,[]);assert.deepEqual(model.cutRegister,plan.cutRegister);
  assert.equal(model.cutRegister.canReleaseProduction,false);assert.equal(model.cutRegister.purchaseMm,null);
  assert.equal(plan.materials.find(m=>m.role==='Внутренняя рамка')?.mm??0,total);
  const inner=model.cutRegister.rows.filter(x=>x.role.startsWith('inner-')).reduce((n,x)=>n+x.count*x.lengthMm,0);assert.equal(inner,total);
 }
 assert.equal(swingDimensionModel({}).cutRegister,undefined);
 const incomplete=serialSwingCutRegister({...standard,purpose:'sheet',profile:'40x25x2',widthMm:4500});assert.equal(incomplete.innerStock,null);assert.equal(incomplete.purchaseMm,null);
});


import {serialBuiltInWicketPlacement} from '../surveyor-app/simple-gate-engine.js';
test('built-in placement selects either leaf, mirrors manual offset, and never adds separate receivers',()=>{
 for(const [purpose,profile,w] of [['sheet','40x25x2',1665],['chess','60x40x2',1650],['louver','60x40x2',1650],['universal','40x20x2',1690]]){
  const base={...standard,wicketType:'builtIn',purpose,profile,wicketWidthMm:1000,wicketHeightMm:1600,includeReceivers:purpose!=='universal'};
  const center=serialBuiltInWicketPlacement(base);
  assert.equal(center.leftMm,(w-1000)/2);assert.equal(center.leafWidthMm,w);
  const left=serialBuiltInWicketPlacement({...base,wicketPositionMode:'manual',wicketOffsetMm:100,wicketSide:'left'});
  const right=serialBuiltInWicketPlacement({...base,wicketPositionMode:'manual',wicketOffsetMm:100,wicketSide:'right'});
  assert.equal(left.leafIndex,1);assert.equal(right.leafIndex,2);assert.equal(left.leftMm,100);assert.equal(right.rightMm,100);assert.equal(right.leftMm,w-1100);
  assert.equal(left.gateReceiverCount,purpose==='universal'?0:2);assert.equal(left.canReleaseProduction,false);assert.equal(left.cutRegister,null);assert.equal(left.doorWidthMm,null);
  assert.throws(()=>serialBuiltInWicketPlacement({...base,wicketPositionMode:'manual',wicketOffsetMm:0}));
  assert.throws(()=>serialBuiltInWicketPlacement({...base,wicketPositionMode:'manual',wicketOffsetMm:1000}));
  assert.throws(()=>serialBuiltInWicketPlacement({...base,wicketWidthMm:w}));
 }
});


test('serial built-in draft keeps two gate leaves and blocks complete material and quote',()=>{
 for(const purpose of ['sheet','universal'])for(const wicketSide of ['left','right']){
 const draft=normalizeBasketDraft('frames',{gapMode:'serialConstructionV2',purpose,profile:purpose==='sheet'?'40x25x2':'40x20x2',includeReceivers:purpose==='sheet',wicketType:'builtIn',wicketSide,wicketPositionMode:'manual',wicketOffsetMm:100,wicketHeightMm:1600,hinges:true,lock:true});
 const plan=swingFramePlan(draft),model=swingDimensionModel(draft);
 assert.deepEqual(plan.errors,[]);assert.equal(plan.leaves.length,2);assert.equal(model.openings.length,1);assert.equal(model.openings[0].kind,'gate');assert.equal(plan.builtInPlacement.wicketSide,wicketSide);assert.equal(plan.builtInPlacement.offsetMm,100);assert.deepEqual(plan.materials,[]);assert.equal(plan.quoteInput,null);assert.equal(plan.accessories.hinges,6);assert.equal(plan.accessories.lock,1);assert.equal(model.canReleaseProduction,false);assert.equal(model.cutRegister.complete,false);assert.equal(model.cutRegister.innerStock,null);assert.equal(model.cutRegister.purchaseMm,null);assert.ok(model.cutRegister.rows.every(x=>x.leafIndex!==model.builtInPlacement.leafIndex||x.role.startsWith('outer-')));
 }
});


test('full height 60x40 built-in wicket retains existing top and threshold and three independent inner zones',()=>{
 for(const purpose of ['sheet','single','chess'])for(const wicketSide of ['left','right'])for(const includeReceivers of [false,true]){
  const draft=normalizeBasketDraft('frames',{gapMode:'serialConstructionV2',purpose,profile:'60x40x2',includeReceivers,wicketType:'builtIn',wicketSide,wicketHeightMm:1800,wicketWidthMm:1000});
  const p=swingFramePlan(draft),m=swingDimensionModel(draft),t=p.builtInPlacement.topology;
  assert.deepEqual(p.errors,[]);assert.equal(p.builtInPlacement.heightMode,'fullHeight');
  assert.equal(p.leaves.length,2);assert.equal(m.openings.length,1);
  assert.deepEqual(t,m.builtInPlacement.topology);
  assert.deepEqual(t.jambs,{profile:'60x40x2',count:2,lengthMm:null});
  assert.equal(t.door.profile,'60x40x2');assert.equal(t.door.heightMm,null);
  assert.equal(t.topBoundary,'existingGateOuterTop');assert.equal(t.bottomThreshold,'existingGateOuterBottom');
  assert.equal(t.extraTopMemberCount,0);assert.equal(t.extraThresholdCount,0);
  assert.deepEqual(t.zones.map(z=>z.id),['leftFixed','wicketDoor','rightFixed']);
  assert.ok(t.zones.every(z=>z.innerProfile==='20x20x1.5'&&z.separatePerimeter&&z.independentMiddleHorizontal&&z.lengthMm===null));
  assert.equal(t.fixedMiddleAcrossOpening,false);assert.equal(t.complete,false);
  assert.equal(p.builtInPlacement.doorHeightMm,null);assert.equal(p.builtInPlacement.clearOpeningMm,null);
  assert.equal(p.cutRegister.rows.filter(x=>x.role.startsWith('outer-')).reduce((n,x)=>n+x.count,0),8);
  assert.ok(p.cutRegister.rows.every(x=>x.leafIndex!==m.builtInPlacement.leafIndex||x.role.startsWith('outer-')));
  assert.equal(p.cutRegister.complete,false);assert.equal(p.cutRegister.purchaseMm,null);assert.equal(p.quoteInput,null);assert.equal(m.canReleaseProduction,false);
  const shorter=swingFramePlan({...draft,wicketHeightMm:1600});assert.deepEqual(shorter.errors,[]);assert.equal(shorter.builtInPlacement.topology,null);
  assert.ok(swingFramePlan({...draft,wicketHeightMm:1801}).errors.length);
 }
 for(const [purpose,profile] of [['sheet','40x25x2'],['universal','40x20x2'],['louver','60x40x2']]){
  const draft=normalizeBasketDraft('frames',{gapMode:'serialConstructionV2',purpose,profile,includeReceivers:purpose!=='universal',wicketType:'builtIn',wicketHeightMm:1800});
  assert.ok(swingFramePlan(draft).errors.length);
  const shorter=swingFramePlan({...draft,wicketHeightMm:1600});assert.deepEqual(shorter.errors,[]);assert.equal(shorter.builtInPlacement.topology,null);
 }
});


test('built-in dimensions return specific metre diagnostics without inventing production limits',()=>{
 const d=normalizeBasketDraft('frames',{gapMode:'serialConstructionV2',profile:'60x40x2',purpose:'sheet',wicketType:'builtIn',wicketHeightMm:1800});
 for(const [patch,key,pattern] of [
  [{wicketWidthMm:1700},'wicketWidthMm',/1,57 м/],
  [{wicketHeightMm:1801},'wicketHeightMm',/1,72 м.*1,8 м/],
  [{wicketPositionMode:'manual',wicketOffsetMm:700},'wicketOffsetMm',/0,04–0,61 м/],
  [{wicketWidthMm:'invalid'},'wicketWidthMm',/0,001 м/]
 ]){
  const p=swingFramePlan({...d,...patch});assert.ok(p.errors.length);assert.match(p.fieldErrors[key],pattern);assert.equal(p.total,null);
 }
 assert.deepEqual(swingFramePlan(d).errors,[]);
 const legacy=swingFramePlan({wicketType:'builtIn',wicketHeightMm:1900});
 assert.match(legacy.fieldErrors.wicketHeightMm,/1,8 м/);
});

// The basket imports the public canopy browser engines as side effects.
// Provide their expected namespace only while importing; do not mock any
// calculation, or alter the application to make a Node test pass.
test('frame basket distinguishes separate, legacy built-in and serial built-in placement',async()=>{
 const originalWindow=Object.getOwnPropertyDescriptor(globalThis,'window');
 let basketLine;
 try{
  Object.defineProperty(globalThis,'window',{value:{},configurable:true,writable:true});
  ({basketLine}=await import('../surveyor-app/v2-basket.js'));
 }finally{
  if(originalWindow)Object.defineProperty(globalThis,'window',originalWindow);
  else delete globalThis.window;
 }
 const separate=basketLine('frames',{});assert.match(separate.summary,/отдельная калитка/);
 const legacy=basketLine('frames',{wicketType:'builtIn'});assert.match(legacy.summary,/встроенная калитка/);assert.doesNotMatch(legacy.summary,/правая створка|левая створка/);
 const d={gapMode:'serialConstructionV2',purpose:'sheet',profile:'60x40x2',wicketType:'builtIn',wicketSide:'right',wicketPositionMode:'manual',wicketOffsetMm:150,wicketHeightMm:1800};
 const serial=basketLine('frames',d);
 assert.match(serial.summary,/встроенная калитка.*правая створка.*0,15 м.*на всю высоту/);assert.equal(serial.referenceRub,null);
 assert.match(basketLine('frames',{...d,wicketPositionMode:'center'}).summary,/по центру/);
});


import {serialBuiltInFullHeightGeometry} from '../surveyor-app/simple-gate-engine.js';
const fullHeight60={...standard,product:'set',wicketType:'builtIn',profile:'60x40x2',purpose:'sheet',includeReceivers:true,includeRearClosure:true,bolts:true};
test('approved full-height built-in geometry includes jambs and zero nominal hinge gap',()=>{
 for(const purpose of ['sheet','single','chess'])for(const wicketSide of ['left','right']){
  const input={...fullHeight60,purpose,wicketSide};
  const d=serialBuiltInFullHeightGeometry(input),p=serialBuiltInWicketPlacement(input);
  assert.equal(d.version,'serialBuiltInFullHeight60V2');
  assert.equal(d.widthBasis,'includingBothJambs');
  assert.deepEqual(d.gapsMm,{top:10,bottom:10,hinge:0,lock:10});
  assert.deepEqual(d.opening,{widthMm:920,heightMm:1720});
  assert.deepEqual(d.door,{profile:'60x40x2',widthMm:910,heightMm:1700});
  assert.deepEqual(d.jambs,{profile:'60x40x2',count:2,lengthMm:1720,endJointDeg:90});
  assert.deepEqual(d.zones.map(z=>[z.id,z.widthMm,z.heightMm]),[['leftFixed',285,1720],['wicketDoor',830,1620],['rightFixed',285,1720]]);
  assert.equal(d.extraTopMemberCount,0);assert.equal(d.extraThresholdCount,0);
  assert.deepEqual(d.register.nominalTotalsMm,{'60x40x2':26060,'20x20x1.5':23650,'40x20x2':4040});
  assert.equal(d.register.rows.filter(r=>r.profile==='60x40x2').reduce((n,r)=>n+r.count,0),16);
  assert.equal(d.register.rows.filter(r=>r.profile==='20x20x1.5').reduce((n,r)=>n+r.count,0),22);
  assert.equal(d.register.rows.filter(r=>r.role==='built-in-inner-middleHorizontal').length,3);
  assert.equal(d.register.rows.filter(r=>r.role==='receiver').length,2);
  assert.ok(d.register.rows.filter(r=>r.role.startsWith('built-in-')).every(r=>r.leafIndex===p.leafIndex));
  assert.equal(d.register.geometryComplete,true);assert.equal(d.register.complete,false);
  assert.equal(d.register.purchaseMm,null);assert.equal(d.canQuote,false);assert.equal(d.canReleaseProduction,false);
  assert.equal(p.doorWidthMm,null);assert.equal(p.topology.version,'serialBuiltInFullHeight60V1');
 }
});
test('approved built-in geometry mirrors offsets, respects optional receivers and refuses unapproved totals',()=>{
 const l=serialBuiltInFullHeightGeometry({...fullHeight60,wicketSide:'left',wicketPositionMode:'manual',wicketOffsetMm:100});
 const r=serialBuiltInFullHeightGeometry({...fullHeight60,wicketSide:'right',wicketPositionMode:'manual',wicketOffsetMm:100});
 assert.equal(l.zones[0].widthMm,r.zones[2].widthMm);assert.equal(l.zones[2].widthMm,r.zones[0].widthMm);
 assert.deepEqual(l.register.nominalTotalsMm,r.register.nominalTotalsMm);
 const bare=serialBuiltInFullHeightGeometry({...fullHeight60,includeReceivers:false,includeRearClosure:false});
 assert.ok(!bare.register.rows.some(x=>x.role==='receiver'||x.role==='rear-closure'));
 assert.equal(bare.register.nominalTotalsMm['40x20x2'],0);
 const odd=serialBuiltInFullHeightGeometry({...fullHeight60,widthMm:3651,wicketWidthMm:950,heightMm:1900,wicketHeightMm:1900});
 assert.deepEqual(odd.opening,{widthMm:870,heightMm:1820});
 assert.equal(odd.door.widthMm,860);assert.equal(odd.door.heightMm,1800);
 for(const patch of [{widthMm:4020},{wicketWidthMm:1200}]){
  const d=serialBuiltInFullHeightGeometry({...fullHeight60,...patch});
  assert.equal(d.register.geometryComplete,false);assert.equal(d.register.nominalTotalsMm,null);
 }
 for(const patch of [{wicketHeightMm:1600},{profile:'40x25x2'},{purpose:'louver'},{wicketWidthMm:210},{wicketPositionMode:'manual',wicketOffsetMm:80}]){
  assert.throws(()=>serialBuiltInFullHeightGeometry({...fullHeight60,...patch}));
 }
});

test('full-height V2 editor projection is opt-in and old saved drafts retain identity',async()=>{
 const {recoveryDraft}=await import('../surveyor-app/v2-basket-input.js');
 const legacy=normalizeBasketDraft('frames',{gapMode:'serialConstructionV2',profile:'60x40x2',purpose:'sheet',wicketType:'builtIn',wicketHeightMm:1800});
 assert.equal(Object.hasOwn(legacy,'builtInGeometryVersion'),false);
 assert.equal(Object.hasOwn(recoveryDraft('frames',legacy),'builtInGeometryVersion'),false);
 assert.equal(swingFramePlan(legacy).builtInGeometry,undefined);
 assert.deepEqual(swingFramePlan(legacy).materials,[]);
 const draft=normalizeBasketDraft('frames',{...legacy,builtInGeometryVersion:'serialBuiltInFullHeight60V2'});
 assert.equal(recoveryDraft('frames',draft).builtInGeometryVersion,draft.builtInGeometryVersion);
 const p=swingFramePlan(draft),model=swingDimensionModel(draft);
 assert.deepEqual(p.errors,[]);assert.deepEqual(p.builtInGeometry,model.builtInGeometry);
 assert.deepEqual(p.cutRegister,model.cutRegister);
 assert.deepEqual(p.materials.map(m=>[m.profile,m.mm,m.nominal]),[['60x40x2',26060,true],['20x20x1.5',23650,true],['40x20x2',4040,true]]);
 assert.equal(p.quoteInput,null);assert.equal(model.canReleaseProduction,false);
 const q=basketMaterialQuantities([{id:'qa-full-wicket',kind:'frames',draft}]);
 const tubes=q.lines[0].rows.filter(r=>r.key.startsWith('tube-'));
 assert.equal(tubes.length,3);assert.ok(tubes.every(r=>r.referenceOnly&&r.buy===null));assert.equal(q.canReleaseProduction,false);
 assert.equal(swingFramePlan({...draft,wicketHeightMm:1600}).builtInGeometry,undefined);
 assert.deepEqual(swingFramePlan({...draft,gateWidthMm:4020}).materials,[]);
 assert.throws(()=>normalizeBasketDraft('frames',{...draft,builtInGeometryVersion:'unsupported'}));
});

test('G-01 training order shares the editor geometry and keeps documents and operations preliminary',async()=>{
 const {createOrderDraft,orderDocumentDrafts,orderDrawingRequirements,changeOrderFulfillmentPlan,refreshOrderDraft,changeOrderPaymentPlan,draftFulfillmentQueue}=await import('../surveyor-app/v2-order-draft.js');
 const {preliminaryOrderDemand}=await import('../surveyor-app/v2-stock-training.js');
 const {draftFinanceQueue}=await import('../surveyor-app/v2-finance-training.js');
 const actor={id:'training-owner',role:'owner'},now='2026-12-06T10:00:00.000Z';
 const draft=normalizeBasketDraft('frames',{product:'set',gateWidthMm:3400,gateHeightMm:1800,wicketWidthMm:1000,wicketHeightMm:1800,gapMode:'serialConstructionV2',profile:'40x25x2',purpose:'sheet',includeReceivers:true,hinges:true,bolts:true,paint:true,fill:'none',installation:'none'});
 const lead={id:'training-g01-01',revision:1,createdBy:actor.id,clientId:'',surveyId:'training-survey',stage:'measurement',source:'',description:'Учебный каркас G-01',nextContactDate:null,nextAction:'',lostReason:'',createdAt:now,updatedAt:now};
 const survey={id:lead.surveyId,createdBy:actor.id,status:'draft',updatedAt:now,configuration:{basketDraft:{version:1,items:[{id:'frame',kind:'frames',draft}]}}};
 const order=createOrderDraft({lead,survey,actor,now});
 const plan=swingFramePlan(order.source.items[0].draft),drawing=swingDimensionModel(order.source.items[0].draft);
 assert.deepEqual(plan.errors,[]);
 assert.deepEqual(drawing.leaves.map(({widthMm,heightMm})=>[widthMm,heightMm]),[[1665,1800],[1665,1800],[940,1800]]);
 assert.deepEqual(plan.materials.map(({mm})=>mm),[26540,25880,4040]);
 assert.equal(plan.cutRegister.rearFullKitNominalMm,4040);
 assert.deepEqual(plan.cutRegister.rows.filter(r=>r.role==='rear-closure').map(r=>[r.count,r.lengthMm]),[[1,4040]]);
 const requirement=orderDrawingRequirements(order,actor).rows[0];
 assert.deepEqual(requirement.work.operations.map(({operation})=>operation),['fabrication','painting']);
 assert.equal(requirement.status,'geometryApprovalPending');
 assert.equal(requirement.drawingRevision,null);
 const demand=preliminaryOrderDemand([order],actor)[0];
 assert.equal(demand.orderId,order.id);
 assert.equal(demand.configurationRevision,order.configurationRevision);
 assert.deepEqual(demand.lines[0].rows.map(({rowKey,used,buy})=>[rowKey,used,buy]),requirement.materials.rows.filter(r=>!r.referenceOnly).map(r=>[r.key,r.used,r.buy]));
 assert.ok(requirement.materials.rows.filter(r=>r.unit==='м').every(r=>r.referenceOnly&&r.buy===null));
 assert.deepEqual(requirement.materials.rows.filter(r=>r.unit==='м').map(r=>r.used),[26.54,25.88,4.04]);
 assert.equal(demand.canReserve,false);assert.equal(demand.canPurchase,false);assert.equal(demand.canIssue,false);
 const documents=orderDocumentDrafts(order,actor);
 assert.equal(documents.canIssue,false);
 assert.equal(documents.canReleaseProduction,false);
 assert.equal(documents.documents[0].signedAt,null);
 assert.equal(documents.documents[0].totalKop,null);

 // A later configuration edit requires review of the handover plan.
 const planned=changeOrderPaymentPlan(order,{rows:[{id:'advance',label:'Аванс',dueDate:'2026-12-10',amountKop:10000}],expectedRevision:order.revision,actor,now});
 const pickup=changeOrderFulfillmentPlan(planned,{plan:{mode:'pickup',date:null,responsible:''},expectedRevision:planned.revision,actor,now});
 const finance=draftFinanceQueue([pickup],actor,'2026-12-06')[0];
 assert.equal(finance.knownPlanSubtotalKop,10000);
 assert.equal(finance.actualPaidKop,null);assert.equal(finance.profitKop,null);assert.equal(finance.canPostPayment,false);
 assert.equal(draftFulfillmentQueue([pickup],actor)[0].installationAvailable,false);
 const changed=structuredClone(survey);
 changed.configuration.basketDraft.items[0].draft.gateWidthMm=3500;
 const revised=refreshOrderDraft(pickup,{lead,survey:changed,expectedRevision:pickup.revision,actor,now});
 assert.equal(revised.configurationRevision,2);
 assert.equal(orderDocumentDrafts(revised,actor).documents[0].fulfillment.status,'outdated');
 const revisedMaterials=orderDrawingRequirements(revised,actor).rows[0].materials;
 assert.equal(revisedMaterials.configurationRevision,2);
 assert.notEqual(revisedMaterials.rows[0].used,requirement.materials.rows[0].used);
 const revisedPlan=swingFramePlan(revised.source.items[0].draft);
 assert.equal(revisedPlan.cutRegister.rearFullKitNominalMm,4140);
 assert.equal(revisedPlan.materials.filter(m=>m.profile==='40x20x2')[0].mm,4140);
 assert.equal(revisedMaterials.rows.filter(r=>r.unit==='м').at(-1).used,4.14);
 assert.ok(revisedMaterials.rows.filter(r=>r.unit==='м').every(r=>r.referenceOnly&&r.buy===null));
 assert.equal(preliminaryOrderDemand([revised],actor)[0].configurationRevision,2);
 assert.deepEqual(draftFinanceQueue([revised],actor,'2026-12-06')[0].plannedPayments,[]);
 assert.equal(draftFulfillmentQueue([revised],actor)[0].status,'outdated');
 assert.equal(revised.canReleaseProduction,false);
});
