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
