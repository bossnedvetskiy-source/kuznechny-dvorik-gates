import assert from 'node:assert/strict';
import * as THREE from 'three';
import {getSlidingGatePlan,getSlidingTravelPlan,getSlidingParkingWarning} from '../surveyor-app/3d-sliding-frame.js';
import {getSiteLayout,createDefaultSides,normalizeOpenings} from '../surveyor-app/3d-layout.js';
import {normalizeSlidingObstacles,getSlidingInstallationPlan,getSlidingInstallationWarnings}
  from '../surveyor-app/3d-sliding-installation.js';
import {buildSlidingSketchSvg} from '../surveyor-app/3d-drawing.js';
import {readFile} from 'node:fs/promises';

for(const width of [2,3.4,4,4.5,5]){
  for(const shape of ['square','triangle']){
    for(const direction of ['left','right']){
      for(const centerPost of [false,true]){
        const gate={kind:'gate',type:'sliding',width,tailShape:shape,
          slideDirection:direction,centerPost};
        const plan=getSlidingGatePlan(gate,.08,1.8);
        const beam=width>=4.5?7:6;
        const tail=Math.min(width/2,beam-width);
        assert.equal(plan.beam,beam,'beam length follows the existing KD slide calculator');
        assert(Math.abs(plan.tail-tail)<1e-8);
        assert(Math.abs(plan.gateLength-width-tail)<1e-8);
        assert.equal(plan.tailShape,shape);
        assert.equal(plan.direction,direction);
        assert.equal(plan.centerPost,centerPost);
        assert(plan.left>=.08/2&&plan.right<=width-.08/2);
        assert.equal(plan.tailFrom<plan.left,direction==='left');
        assert.equal(plan.tailTo>plan.right,direction==='right');
        const svg=buildSlidingSketchSvg(plan,{sideId:'A',opening:gate,postSize:80,fillName:'Профнастил'});
        assert(svg.includes('ОТКАТНЫЕ ВОРОТА'));
        assert(svg.includes('Хвост'));
        assert(svg.includes(centerPost?'со средней стойкой':'без средней стойки'));
        assert(!svg.includes('₽'));
      }
    }
  }
}
assert.throws(()=>getSlidingGatePlan({width:5.5},.08,1.8));
const sides=createDefaultSides({length:12});
sides.B.enabled=true;sides.V.enabled=true;sides.G.enabled=true;
const options=normalizeOpenings(sides,{
  A:{gate:{enabled:true,type:'sliding',width:4,offset:6,
    slideDirection:'left',tailShape:'square',centerPost:false},
    wicket:{enabled:true,width:1,offset:11}},
  B:{gate:{enabled:true,type:'sliding',width:3.4,offset:1.4,
    slideDirection:'right',tailShape:'triangle',centerPost:true}}
});
const layout=getSiteLayout(sides,options);
assert.equal(layout.edges.length,4);
assert.equal(layout.openings.filter(o=>o.type==='sliding').length,2);
assert.equal(layout.edges.find(e=>e.id==='A').gate.tailShape,'square');
assert.equal(layout.edges.find(e=>e.id==='B').gate.slideDirection,'right');
assert.equal(layout.edges.find(e=>e.id==='A').gate.centerPost,false);
assert.equal(layout.edges.find(e=>e.id==='B').gate.centerPost,true);
assert.equal(getSlidingParkingWarning(layout.edges[0].gate,12,layout.edges[0].openings),null);
assert.equal(layout.posts.filter(p=>p.gateSupport).length>0,true);
assert.equal(layout.warnings.length,0,'full parking zones must fit on both sides');
const constrained=getSiteLayout(createDefaultSides({length:6}),{
  A:{gate:{enabled:true,type:'sliding',width:4,offset:1,
    slideDirection:'left'}}
});
assert(constrained.warnings.some(w=>w.includes('Недостаточно места')),
  'insufficient parking needs a warning, not silent geometry clipping');
const overlap=getSiteLayout(createDefaultSides({length:12}),{
  A:{gate:{enabled:true,type:'sliding',width:4,offset:3,
    slideDirection:'right'},wicket:{enabled:true,width:1,offset:7.5}}
});
assert(overlap.warnings.some(w=>w.includes('пересекает проём')));
const migrated=normalizeOpenings(createDefaultSides({length:12}),null,
  {enabled:true,width:3.4,offset:2});
assert.equal(migrated.A.gate.type,'swing','old gate projects stay swing');
assert.equal(normalizeOpenings(sides,{
  A:{gate:{enabled:true,type:'sliding',width:6,tailShape:'broken',slideDirection:'bad'}}
}).A.gate.width,5,'sliding gate width is capped at the supported 5m');
const source=await readFile('surveyor-app/3d-sliding-render.js','utf8');
const hardwareSource=await readFile('surveyor-app/3d-sliding-hardware.js','utf8');
const renderHardware=new Function('THREE',hardwareSource.replace(/^import .*$/gm,'')
  .replace(/^export /gm,'')+'\nreturn renderSlidingHardware;')(THREE);
const renderFactory=new Function('THREE','getSlidingInstallationPlan','renderSlidingHardware',
  source.replace(/^import .*$/gm,'').replace(/^export /gm,'')+
  '\nreturn renderSlidingGate;');
const render=renderFactory(THREE,getSlidingInstallationPlan,renderHardware);

const travelStart=8,sideLength=20;
for(const direction of ['left','right']){
  for(const slideOpen of [false,true]){
    const g={type:'sliding',kind:'gate',width:4,slideDirection:direction,
      tailShape:'triangle',slideOpen,showSlideZone:true,start:travelStart};
    const travel=getSlidingTravelPlan(g,sideLength,[]);
    assert.equal(travel.required,6);
    assert.equal(travel.available,8);
    assert.equal(travel.valid,true);
    assert.equal(travel.shortage,0);
    assert.equal(travel.shift,slideOpen?(direction==='left'?-4:4):0);
    assert.equal(travel.from,direction==='left'?2:12);
    assert.equal(travel.to,direction==='left'?8:18);
    assert.equal(getSlidingParkingWarning(g,sideLength,[]),null);
    assert.equal(getSlidingTravelPlan({...g,showSlideZone:false},sideLength,[]).showZone,false);
  }
}
const shortPlan=getSlidingTravelPlan({type:'sliding',kind:'gate',width:4,
  start:3,slideDirection:'left'},12,[]);
assert.equal(shortPlan.shortage,3);
assert.equal(shortPlan.available,3);
assert(getSlidingParkingWarning({type:'sliding',kind:'gate',width:4,
  start:3,slideDirection:'left'},12,[]).includes('не хватает 3,00 м'));
const wicketBlock={kind:'wicket',start:6.5,end:7.5};
const clashing=getSlidingTravelPlan({type:'sliding',kind:'gate',width:4,
  start:3,slideDirection:'right'},12,[wicketBlock]);
assert.equal(clashing.wicketCollisions.length,1);
assert.equal(clashing.valid,false);

// Full-body clearance: the default 22 cm inward track misses 80 mm posts.
const gateForCheck={type:'sliding',kind:'gate',width:4,start:2,
  slideDirection:'right',trackOffset:.22};
const sourcePosts=[2,6,8.5,11];
const noCollisions=getSlidingInstallationPlan(gateForCheck,12,[],{
  postWidth:.08,sideHeight:1.8,postMode:'visible',posts:sourcePosts,
  sections:[{from:6,to:12}]
});
assert.equal(noCollisions.collisions.length,0);
assert.equal(noCollisions.valid,true);
assert.equal(noCollisions.rollerPositions.length,2);
assert.equal(noCollisions.receiverX,2);
assert.equal(noCollisions.siteSurveyRequired,true);
const hitsPost=getSlidingInstallationPlan({...gateForCheck,trackOffset:.10},12,[],{
  postWidth:.08,posts:sourcePosts,sections:[{from:6,to:12}]
});
assert(hitsPost.collisions.some(c=>c.kind==='post'));
const hitsRearFence=getSlidingInstallationPlan({...gateForCheck,trackOffset:.14},12,[],{
  postWidth:.08,postMode:'behind',posts:[],sections:[{from:6,to:12}]
});
assert(hitsRearFence.collisions.some(c=>c.kind==='fence'));
const measured={id:'tree-1',type:'tree',offset:8,width:.8,
  distance:.22,depth:.5,height:2};
const withTree=getSlidingInstallationPlan({...gateForCheck,obstacles:[measured]},12,[],{
  postWidth:.08,posts:[],sections:[]});
assert.equal(withTree.collisions.filter(c=>c.kind==='obstacle').length,1);
assert.equal(withTree.valid,false);
assert(getSlidingInstallationWarnings(withTree).join(' ').includes('препятствие'));
const withTreeOpened=getSlidingInstallationPlan({...gateForCheck,slideOpen:true,
  obstacles:[measured]},12,[],{postWidth:.08,posts:[],sections:[]});
assert.deepEqual(withTreeOpened.swept,withTree.swept,
  'the entire travel path must be checked even in the closed preview state');
assert.equal(withTreeOpened.collisions.filter(c=>c.kind==='obstacle').length,1);
const outside=getSlidingInstallationPlan({...gateForCheck,
  obstacles:[{...measured,distance:1.2}]},12,[],{postWidth:.08});
assert.equal(outside.collisions.length,0);
assert.equal(normalizeSlidingObstacles([{type:'bad',width:99,distance:99}],12)[0].width,3);
assert.equal(normalizeSlidingObstacles(new Array(11).fill(measured)).length,8);
const converted=normalizeOpenings(sides,{A:{gate:{enabled:true,type:'sliding',
  width:4,offset:2,trackOffset:.35,obstacles:[measured]}}});
assert.equal(converted.A.gate.trackOffset,.35);
assert.equal(converted.A.gate.obstacles[0].id,'tree-1');
const grounded=getSiteLayout(createDefaultSides({length:12}),{
  A:{gate:{enabled:true,type:'sliding',width:4,offset:2,
    slideDirection:'right',obstacles:[measured]}}
});
assert(grounded.warnings.some(w=>w.includes('препятствие')));
const material=new THREE.MeshStandardMaterial({color:0x565d65});
for(const shape of ['square','triangle']){
  for(const centerPost of [false,true]){
    for(const direction of ['left','right']){
      for(const slideOpen of [false,true]){
        for(const showSlideZone of [false,true]){
          const group=new THREE.Group(),base=new THREE.BoxGeometry(1,1,1);
          const geometries=[],materials=[];
          const frameGeometry=(g,b,w,h,d,x,y,z,mat)=>{
            const mesh=new THREE.Mesh(b,mat);
            mesh.scale.set(w,h,d);mesh.position.set(x,y,z);g.add(mesh);return mesh;
          };
          const opening={kind:'gate',type:'sliding',sideId:'V',start:8,
            width:4,tailShape:shape,slideDirection:direction,slideOpen,
            showSlideZone,centerPost,frameProfile:'40x25',fill:'sheet'};
          const plan=render({group,base,opening,openingStart:-2,postWidth:.08,
            sideLength:20,otherOpenings:[],side:{height:1.8,fill:'sheet'},
            postMat:material,fillMat:material,gap:.05,frameGeometry,
            buildC10Geometry:(w,h)=>new THREE.PlaneGeometry(w,h),
            buildPicketGeometry:(w,h)=>new THREE.PlaneGeometry(w,h),
            instancePickets:()=>{},horizontalPicketRows:()=>({front:[],rear:[]}),
            verticalPicketPlan:()=>({strips:[]}),
            ownedGeometries:geometries,ownedMaterials:materials
          });
          let leaves=0,tail=0,beams=0,centers=0,movers=0,zoneBands=0,arrows=0;
          let carriages=0,rollers=0,footings=0,receivers=0,upperGuides=0;
          let upperGuideBrackets=0,upperGuideRollers=0,upperGuideUprights=0;
          let channels=0,channelWebs=0,channelFlanges=0;
          let guideWebs=0,guideLips=0;
          let carriageBases=0,carriageBrackets=0,carriageAxles=0;
          const tailMembers=[];
          group.traverse(o=>{
            if(o.userData.kdSlidingLeaf)leaves++;
            if(o.userData.kdSlidingTail)tail++;
            if(o.userData.kdSlidingBeam)beams++;
            if(o.userData.kdSlidingCenterPost)centers++;
            if(o.userData.kdSlidingMoving){
              movers++;
              assert(Math.abs(o.position.x-
                (slideOpen?(direction==='left'?-4:4):0))<1e-8,
                'entire physical model must translate horizontally');
              assert(o.children.length>6,'all parts of movable frame must share one parent');
            }
            if(o.userData.kdSlidingParkingZone){
              zoneBands++;
              assert(Math.abs(o.position.x-(direction==='left'?-5:5))<1e-8,
                'parking zone must use side-local coordinates, without adding the gate offset twice');
            }
            if(o.userData.kdSlidingTravelArrow)arrows++;
            if(o.userData.kdSlidingCarriage)carriages++;
            if(o.userData.kdSlidingRoller)rollers++;
            if(o.userData.kdSlidingFoundation)footings++;
            if(o.userData.kdSlidingReceiver)receivers++;
            if(o.userData.kdSlidingUpperGuide)upperGuides++;
            if(o.userData.kdSlidingUpperGuideBracket)upperGuideBrackets++;
            if(o.userData.kdSlidingUpperRoller)upperGuideRollers++;
            if(o.userData.kdSlidingUpperGuideUpright)upperGuideUprights++;
            if(o.userData.kdSlidingTailMember)tailMembers.push(o);
            if(o.userData.kdSlidingChannel){
              channels++;
              assert.equal(o.userData.kdSlidingChannelOrientation,
                'horizontal-open-up');
            }
            if(o.userData.kdSlidingGuideWeb){
              guideWebs++;
              assert(o.scale.x>o.scale.z*3,'cantilever guide lies along X');
              assert(Math.abs(o.position.z-plan.trackOffset)+o.scale.z/2<=.091,
                'moving guide web must stay INSIDE checked sliding sweep corridor');
            }
            if(o.userData.kdSlidingGuideLip){
              guideLips++;
              assert(o.scale.y>o.scale.z*2,'guide lips retain the wheel carriages');
              assert(Math.abs(o.position.z-plan.trackOffset)+o.scale.z/2<=.091,
                'moving guide lips must stay INSIDE checked sliding sweep corridor');
            }
            if(o.userData.kdSlidingChannelWeb){
              channelWebs++;
              assert(o.scale.x>o.scale.z*2,'channel must lie LONGITUDINALLY, not stand up');
              assert(o.scale.y<o.scale.z,'U channel web must lie FLAT');
            }
            if(o.userData.kdSlidingChannelFlange){
              channelFlanges++;
              assert(o.scale.x>o.scale.y*3,'channel flange must run along X');
              assert(o.scale.y>o.scale.z*2,'channel flange must stand on horizontal web');
            }
            if(o.userData.kdSlidingCarriageBase)carriageBases++;
            if(o.userData.kdSlidingCarriageBracket)carriageBrackets++;
            if(o.userData.kdSlidingCarriageAxle)carriageAxles++;
          });
          assert.deepEqual([leaves,tail,beams,centers,movers],
            [1,1,1,centerPost?1:0,1]);
          assert.deepEqual([carriages,rollers,footings,receivers,upperGuides],
            [2,8,1,1,0],'retain base, 8 carriage wheels and receiver, but no detached upper guide');
          assert.deepEqual([upperGuideBrackets,upperGuideRollers,upperGuideUprights],
            [0,0,0],
            'remove ALL visible loose side-guide parts from sliding gate 3D');
          assert.deepEqual([channels,channelWebs,channelFlanges],[1,1,2],
            'fixed horizontal mounting channel is a U section with one web and two lips');
          assert.deepEqual([guideWebs,guideLips],[1,2],
            'moving cantilever guide has a horizontal web and two wheel-capturing lips');
          assert.deepEqual([carriageBases,carriageBrackets,carriageAxles],[2,4,4],
            'each of the two 4-roller carriages has a base, cheeks and axle shafts');

          const member=kind=>tailMembers.find(o=>o.userData.kdSlidingTailMember===kind);
          const expected=shape==='square'
            ?['end-post','top-chord','cross-a','cross-b']
            :['primary-diagonal','half-diagonal'];
          assert.deepEqual(tailMembers.map(o=>o.userData.kdSlidingTailMember).sort(),
            expected.slice().sort(),'both tail modes must have the correct internal bracing');
          for(const o of tailMembers){
            assert.equal(o.userData.kdSlidingTailTube,'60x40');
            assert.equal(o.scale.y,.06,'tail diagonal and chords use 60 mm tube face');
            assert.equal(o.scale.z,.04,'tail diagonal and chords use 40 mm tube depth');
            assert.equal(o.userData.kdSlidingTailEndpoints.length,4);
          }
          if(shape==='square'){
            const a=member('cross-a').userData.kdSlidingTailEndpoints;
            const b=member('cross-b').userData.kdSlidingTailEndpoints;
            assert.equal(a[0],b[0],'X starts at the same outer end of the tail');
            assert.equal(a[2],b[2],'X ends at the same frame junction');
            assert.equal(a[1],b[3],'X braces have opposite Y endpoints');
            assert.equal(a[3],b[1],'X braces meet in the middle');
          }else{
            const a=member('primary-diagonal').userData.kdSlidingTailEndpoints;
            const b=member('half-diagonal').userData.kdSlidingTailEndpoints;
            assert(Math.abs(b[2]-(a[0]+a[2])/2)<1e-9,
              'triangle brace joins main diagonal at its X midpoint');
            assert(Math.abs(b[3]-(a[1]+a[3])/2)<1e-9,
              'triangle brace joins main diagonal at its Y midpoint');
            assert.equal(b[0],a[0],'triangle small brace starts at gate junction');
            assert(b[1]<a[1],'triangle small brace starts at bottom of gate');
          }
          assert.equal(zoneBands,showSlideZone?1:0,'valid parking strip stays fixed on ground');
          assert.equal(arrows,showSlideZone?1:0);
          assert.equal(plan.tailShape,shape);
          assert.equal(plan.shift,slideOpen?(direction==='left'?-4:4):0);
          assert.equal(group.children.some(o=>o.userData.kdGateLeaf),false);
          geometries.forEach(g=>g.dispose());
          materials.forEach(m=>m.dispose());
          base.dispose();
        }
      }
    }
  }
}
material.dispose();
console.log('Sliding gates 3D: both states/directions/shapes, full parking envelope, ground zones, SVG and collision warnings OK');


// Existing pricing geometry is authoritative for these product views.
const {slidingDimensionModel,slidingQuoteMm}=await import('../surveyor-app/v2-product-editor.js');
for(const [widthMm,tailMm,frameLengthMm,beamLengthMm] of [[3351,1675.5,5026.5,6000],[4000,2000,6000,6000],[4499,1501,6000,6000],[4500,2250,6750,7000],[5000,2000,7000,7000]]){
 for(const tail of ['square','triangle']){
  const input={widthMm,heightMm:1800,tail},model=slidingDimensionModel(input),q=slidingQuoteMm(input);
  assert.equal(model.openingMm,widthMm);assert.equal(model.tailMm,tailMm);
  assert.equal(model.frameLengthMm,frameLengthMm);assert.equal(model.beamLengthMm,beamLengthMm);
  assert.equal(model.frameHeightMm,1740);assert.equal(model.inputHeightMm,1800);
  assert.equal(model.tailTopMm,tail==='square'?tailMm:300);
  assert.equal(model.innerSegmentsMm.length,q.geometry.innerSegments.length);
  assert.equal(model.installationVerified,false);assert.equal(model.canReleaseProduction,false);
  assert(!JSON.stringify(model).includes('"total"'));
 }
}
for(const [builtInMode,builtInOffsetMm,leftMm,rightMm] of [['center',0,1500,1500],['left',300,300,2700],['right',300,2700,300]]){
 const model=slidingDimensionModel({widthMm:4000,heightMm:1800,builtInWicket:true,builtInMode,builtInOffsetMm});
 assert.deepEqual(model.wicket,{widthMm:1000,leftMm,rightMm,clearHeightMm:1620});
}
assert.throws(()=>slidingDimensionModel({widthMm:0}),/Ширина/);
assert.throws(()=>slidingDimensionModel({builtInWicket:true,builtInMode:'left',builtInOffsetMm:0}),/не помещается/);
console.log('KD v2 sliding calculated dimension views: passed');
