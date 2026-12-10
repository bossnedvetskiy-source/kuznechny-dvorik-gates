import assert from 'node:assert/strict';
import {calculatePrivateSwing,calculatePrivatePickets,fullSwingPricingInput} from './kd-private-pricing.mjs';
// All monetary inputs here are synthetic. Never replace with the business workbook.
const frame=Object.fromEntries(['mainPrice','innerPrice','stripPrice','hingePrice','lockPrice','paintPrice','cutDisc','grindDisc','wire','gas','rent','rearPrice','rearPaintArea','pins','mainPaintArea','innerPaintArea','hingePlate','wageGate','wageWicket','wageRound','frameMarkup'].map(k=>[k,1]));
Object.assign(frame,{mainPrice:100,innerPrice:50,stripPrice:50,paintPrice:100,mainPaintArea:.2,innerPaintArea:.08,rearPaintArea:.12,wageGate:1000,wageWicket:500,wageRound:100,frameMarkup:1.5});
const rates={frame,fill:{sheetPrice:100,sheetScrewPrice:1,sheetGateLabor:100,sheetWicketLabor:100,fillMarkup:1.2},extras:{post80x80:1000,installset:1000}};
const bundle={kind:'frames',approved:true,revision:'test-fixture-1',rates};
const draft={hinges:true,lock:true,bolts:true,gapMode:'excel'};
const basic=calculatePrivateSwing(draft,bundle),filled=calculatePrivateSwing({...draft,fill:'sheet',postType:'80x80',installation:'set'},bundle);
assert(basic.quote.prices.total>0);
assert(filled.quote.prices.total>basic.quote.prices.total);
assert.equal(filled.quote.prices.posts,3000);
assert.equal(filled.quote.prices.installation,1000);
assert.equal(filled.canReleaseProduction,false);
assert.equal(filled.quote.prices.gateRetail+filled.quote.prices.wicketRetail,filled.quote.prices.productRetail);
for(const patch of [{product:'gate'},{product:'wicket'},{hinges:false},{lock:false},{bolts:false},{posts:true},{diagonal:'25x25x1.5'}])assert.throws(()=>fullSwingPricingInput({...draft,...patch}));
assert.throws(()=>calculatePrivateSwing(draft,{...bundle,approved:false}));
assert.throws(()=>calculatePrivateSwing(draft,{...bundle,rates:{frame:{}}}));
assert(!JSON.stringify(filled).match(/"owner"|"wage"|"productCost"|"profit"/));
const pr=Object.fromEntries(['picketSinglePrice','picketDoublePrice','tube40Price','post60Price','post80Price','post100Price','postMetalMarkupPercent','postPaintMarkupPercent','paintPrice','workVerticalSingle','workVerticalDouble','workHorizontalDouble','postInstallPrice','screwPrice','markupPercent','measurerPercent'].map(k=>[k,10]));
const pb={kind:'pickets',approved:true,revision:'test-fixture-2',rates:pr};
const side={fit:true,lengthMm:12000,heightMm:1800};
const fence={version:2,sides:{'А':side,'Б':side},corners:{'АБ':true}};
const p=calculatePrivatePickets(fence,pb);
assert(p.quote.total>0);
assert(calculatePrivatePickets({...fence,corners:{}},pb).quote.total>p.quote.total);
assert.throws(()=>calculatePrivatePickets({...fence,sides:{'А':{...side,fit:false}},corners:{}},pb));
assert.throws(()=>calculatePrivatePickets({...fence,sides:{'А':{...side,gateMm:3400,openingStartMm:1000}},corners:{}},pb));
assert.throws(()=>calculatePrivatePickets(fence,{...pb,rates:{}}));
assert(!JSON.stringify(p).match(/"costs"|"quantities"|"profit"|"owner"/));
assert.equal(p.canIssue,false);
assert.equal(p.canReleaseProduction,false);
console.log('Private swing and picket adapter: synthetic full kit, shared posts, incomplete rates/options and release locks passed');

const {serialFrameParts,serialFramePrivateQuote}=await import('./kd-private-serial-frame.mjs');
const sr={kind:'serialFrames',policy:'serial-40x25-v1',approved:true,revision:'synthetic-serial',rates:{...frame,post80x80:1000,hingePrice:200,hingePlate:20,lockPrice:1000,pins:500}};
const bare={gapMode:'excel'};
const gate=serialFrameParts({...bare,product:'gate'}),wicket=serialFrameParts({...bare,product:'wicket'}),kit=serialFrameParts(bare);
assert.equal(gate.main.count,4);
assert.equal(wicket.main.count,2);
assert.equal(kit.main.count,6);
assert.equal(wicket.rearStock,0);
assert.equal(wicket.gateMm,0);
assert.equal(gate.wicketMm,0);
assert(Math.abs(gate.gateMm+wicket.wicketMm-kit.main.actualMm)<1e-7);
const g=serialFramePrivateQuote({...bare,product:'gate'},sr);
const w=serialFramePrivateQuote({...bare,product:'wicket'},sr);
assert(g.prices.total>w.prices.total);
assert(serialFramePrivateQuote({...bare,product:'gate',hinges:true,bolts:true},sr).prices.total>g.prices.total);
assert(serialFramePrivateQuote({...bare,product:'wicket',lock:true},sr).prices.total>w.prices.total);
assert(serialFramePrivateQuote({...bare,product:'wicket',paint:true},sr).prices.total>w.prices.total);
const withPosts=serialFramePrivateQuote({...bare,product:'gate',posts:true,privateCost:1234},sr);
assert.equal(withPosts.prices.posts,2000);
assert.equal(withPosts.prices.total-g.prices.total,2000);
assert(!JSON.stringify(withPosts).includes('privateCost'));
assert.equal(withPosts.canIssue,false);
for(const patch of [{product:'gate',lock:true},{product:'wicket',bolts:true},{fill:'sheet'},{wicketType:'builtIn'},{profile:'60x40x2'},{gateWidthMm:5400},{link:true}])assert.throws(()=>serialFramePrivateQuote({...bare,...patch},sr));
assert.throws(()=>serialFramePrivateQuote(bare,{...sr,approved:false}));
assert.throws(()=>serialFramePrivateQuote(bare,{...sr,rates:{}}));
console.log('Proposed serial frame: separate procurement, optional hardware, paint, posts and approval gates passed');

const {privateCanopyQuote,CANOPY_RATE_KEYS}=await import('./kd-private-canopy.mjs');
const cr=Object.fromEntries(CANOPY_RATE_KEYS.map(k=>[k,100]));
Object.assign(cr,{markup:25,separateMarkup:40,ownerMount:0});
const cb={kind:'canopy',policy:'legacy-canopy-installed-v1',approved:true,revision:'synthetic-canopy',rates:cr};
const scope={installationScope:'included'};
const base=privateCanopyQuote({},cb,scope);
assert.equal(base.prices.product+base.prices.installation,base.prices.total);
assert(base.prices.total>0);
assert(base.prices.installation>0);
assert(privateCanopyQuote({paint:false},cb,scope).prices.total<base.prices.total);
assert(privateCanopyQuote({existingPosts:2},cb,scope).prices.total<base.prices.total);
assert(privateCanopyQuote({beamsExisting:true},cb,scope).prices.total<base.prices.total);
for(const coverage of ['Профнастил','Без покрытия'])assert(privateCanopyQuote({coverage},cb,scope).prices.total>0);
assert.throws(()=>privateCanopyQuote({},cb,{installationScope:'excluded'}));
assert.throws(()=>privateCanopyQuote({},cb));
assert.throws(()=>privateCanopyQuote({}, {...cb,rates:{...cr,poly:undefined}},scope));
assert.throws(()=>privateCanopyQuote({widthMm:7000},cb,scope));
assert.throws(()=>privateCanopyQuote({existingPosts:100},cb,scope));
assert.throws(()=>privateCanopyQuote({}, {...cb,approved:false},scope));
assert(!JSON.stringify(base).match(/"ownerMount"|"actualExpenses"|"profit"|"rates"/));
assert.equal(base.canIssue,false);
assert.equal(base.canReleaseProduction,false);
assert.equal(base.engineeringPending,true);
console.log('Private canopy: complete synthetic rates, mounting scope, roof options, missing rates and release locks passed');

const {privateProfileFenceQuote,privateArtFenceQuote}=await import('./kd-private-fences.mjs');
const {profileFenceCut}=await import('../surveyor-app/v2-profile-fence.js');
assert.equal(profileFenceCut(['2999','2999'],'3').stocks,2);
assert.equal(profileFenceCut(['2999','2999'],'3').usedMm,5998);
const fp={kind:'profileFence',approved:true,policy:'profile-fence-v1',revision:'synthetic-profile',technical:{sheetMode:'between',post:'80x80x3',fullMm:1200,workingMm:1140,rails:2,screwsPerSheet:18,kerfMm:3,minHeightMm:1000,maxHeightMm:2000},rates:{railPerM:100,sheetPerM2:100,screwEach:1,fabricationPerM:50,railFinishPerM:10,productMarkupPercent:20,finishedPostEach:1000,installPerM:200,postInstallEach:100}};
const included={installationScope:'included'},excluded={installationScope:'excluded'};
const pf=privateProfileFenceQuote({},fp,included);
assert.equal(pf.prices.posts,6000);
assert.equal(pf.prices.installation,3000);
assert.equal(pf.prices.total,pf.prices.product+9000);
assert.equal(privateProfileFenceQuote({},fp,excluded).prices.installation,0);
const continuous=privateProfileFenceQuote({sheetMode:'continuous'},{...fp,technical:{...fp.technical,sheetMode:'continuous'}},included);
assert(continuous.prices.total<pf.prices.total);
assert.throws(()=>privateProfileFenceQuote({sheetMode:'continuous'},fp,included));
assert.throws(()=>privateProfileFenceQuote({rails:3},fp,included));
assert.throws(()=>privateProfileFenceQuote({gateMm:3400,openingStartMm:1000},fp,included));
assert.throws(()=>privateProfileFenceQuote({includeNewPosts:false},fp,included));
assert.equal(privateProfileFenceQuote({includeNewPosts:false,existingPostsCount:6},fp,excluded).prices.posts,0);
assert.throws(()=>privateProfileFenceQuote({},fp));
assert.throws(()=>privateProfileFenceQuote({}, {...fp,rates:{...fp.rates,sheetPerM2:null}},included));
const af={kind:'artFences',approved:true,policy:'exact-section-sku-v1',revision:'synthetic-art-fence',models:[{article:'TEST-1',widthMm:1000,heightMm:1700,fill:'sheet',paint:true,approved:true,designRevision:'test-design-v1',retailEach:2000,installEach:500}],supports:[{approved:true,sizeMm:80,profile:'80x80x3',retailEach:1000}],postInstallEach:100};
const art={article:'TEST-1',count:3,supportMode:'new',install:true};
const aq=privateArtFenceQuote(art,af);
assert.deepEqual(aq.prices,{product:6000,posts:4000,installation:1900,total:11900});
assert.equal(aq.designRevision,'test-design-v1');
assert.equal(aq.postProfile,'80x80x3');
assert.equal(privateArtFenceQuote({...art,supportMode:'existing',install:false},af).prices.total,6000);
for(const patch of [{article:''},{article:'missing'},{sectionWidthMm:1100},{paint:false},{fill:'open'},{postSizeMm:100}])assert.throws(()=>privateArtFenceQuote({...art,...patch},af));
assert.throws(()=>privateArtFenceQuote(art,{...af,models:[...af.models,...af.models]}));
for(const x of [pf,aq]){
 assert.equal(x.canIssue,false);
 assert.equal(x.canReleaseProduction,false);
 assert(!JSON.stringify(x).match(/"rates"|"profit"|"costs"/));
}
console.log('Private fences: explicit technical policy, purchased material, exact SKU and support approval passed');

const {calculatePrivateEstimate}=await import('./kd-private-estimate.mjs');
const allItems=[
 {id:'serial',kind:'frames',draft:{product:'gate',gapMode:'excel',privateCost:1}},
 {id:'kit',kind:'frames',draft:{...draft,profile:'60x40x2'}},
 {id:'pickets',kind:'pickets',draft:fence},
 {id:'profile',kind:'profileFence',draft:{installationScope:'excluded'}},
 {id:'artFence',kind:'artFences',draft:art},
 {id:'canopy',kind:'canopy',draft:{installationScope:'included'}},
 {id:'artGate',kind:'artGates',draft:{article:'Арт.6',options:{installation:true,posts:true}}},
 {id:'sliding',kind:'sliding',draft:{}}
];
const ctx={principal:{role:'surveyor',id:'test-user'},tariffs:{serialFrames:sr,frames:bundle,pickets:pb,profileFence:fp,artFences:af,canopy:cb},artProvider:async req=>({importedAt:'2026-11-20T00:00:00Z',quote:{version:1,kind:'artGate',article:req.article,configuration:Object.fromEntries(Object.entries(req).filter(([key])=>key!=='article')),prices:{product:50000,installation:8000,posts:25000,total:83000},deliveryPending:true,tariffRevision:'a'.repeat(64),calculatedAt:'2026-11-28T00:00:00Z'}})};
const unified=await calculatePrivateEstimate({items:allItems,tariffs:ctx.tariffs,canIssue:true},ctx);
assert.equal(unified.estimate.rows.length,8);
assert.equal(unified.estimate.rows.filter(x=>x.status==='calculated').length,7);
assert.equal(unified.estimate.rows.find(x=>x.id==='sliding').reason,'tariff_not_approved');
assert.equal(unified.estimate.rows.find(x=>x.id==='profile').quote.prices.installation,0);
assert.equal(unified.estimate.rows.find(x=>x.id==='canopy').quote.engineeringPending,true);
assert.equal(unified.estimate.rows.find(x=>x.id==='serial').quote.model,'serialFrames');
assert.equal(unified.estimate.rows.find(x=>x.id==='kit').quote.model,'simpleSwing');
assert.equal(unified.estimate.totalRub,null);
assert.equal(unified.estimate.canIssue,false);
assert.equal(unified.estimate.canReleaseProduction,false);
assert(!JSON.stringify(unified).match(/privateCost|"rates"|"owner"|"profit"|"wage"/));
const unavailable=await calculatePrivateEstimate({items:allItems,tariffs:ctx.tariffs},{principal:ctx.principal});
assert(unavailable.estimate.rows.every(x=>x.status==='unavailable'&&x.quote===null));
const pending=await calculatePrivateEstimate({items:[{id:'x',kind:'canopy',draft:{}},{id:'y',kind:'profileFence',draft:{}},{id:'z',kind:'canopy',draft:{installationScope:'excluded'}}]},ctx);
assert.deepEqual(pending.estimate.rows.map(x=>x.reason),['scope_not_confirmed','scope_not_confirmed','configuration_not_priced']);
await assert.rejects(()=>calculatePrivateEstimate({items:allItems},{...ctx,principal:{role:'installer',id:'test'}}));
await assert.rejects(()=>calculatePrivateEstimate({items:[allItems[0],allItems[0]]},ctx));
await assert.rejects(()=>calculatePrivateEstimate({items:[{id:'bad',kind:'unknown',draft:{}}]},ctx));
// The private orchestrator must not bypass the public standard-kit guard.
{
 const {artGatePricingBasis}=await import('../surveyor-app/v2-art-gates.js');
 const draft={...allItems.find(x=>x.id==='artGate').draft,fill:'sheet',sheetSpec:{material:'profileSheet',profile:'С10',thicknessMm:0.5,color:'шоколад'},paintSpec:{mode:'lacquer',color:'чёрный'},hardwareSpec:'standard'};
 const line={id:'selected-art',kind:'artGates',draft};
 let calls=0;
 const provider=async(req,selection)=>{
  calls++;
  assert.equal(selection.sheetSpec.thicknessMm,0.5);
  return {...await ctx.artProvider(req),pricingBasis:artGatePricingBasis(selection),referenceOnly:false};
 };
 const run=(draft,artProvider=provider)=>calculatePrivateEstimate({items:[{...line,draft}]},{...ctx,artProvider});
 const result=await run(draft);
 assert.equal(result.estimate.rows[0].quote.prices.total,83000);
 assert.equal(result.estimate.rows[0].pricingBasis.policy,'art6-standard-v1');
 assert.equal(result.estimate.canIssue,false);
 for(const patch of [{fill:'open'},{article:'Арт.18'},{paintSpec:{mode:'paint'}},{sheetSpec:{...draft.sheetSpec,thicknessMm:0.4}},{forgedFrame:{version:1,product:'set',paint:false,hardware:{}}}]){
  const invalid={...draft,...patch};
  // A forged frame cannot carry finished-product coating/hardware.
  if(patch.forgedFrame){delete invalid.paintSpec;delete invalid.hardwareSpec;invalid.fill='open'}
  assert.equal((await run(invalid)).estimate.rows[0].reason,'configuration_not_priced');
 }
 assert.equal(calls,1);
 for(const modify of [r=>delete r.pricingBasis,r=>r.pricingBasis.sheetSpec.thicknessMm=0.4,r=>r.referenceOnly=true]){
  const rejected=await run(draft,async(req,d)=>{const reply=await provider(req,d);modify(reply);return reply});
  assert.equal(rejected.estimate.rows[0].reason,'calculation_unavailable');
 }
}
console.log('Unified estimate: seven priced test lines, sliding unavailable, scopes and permissions enforced; no final total');

const {privateSlidingQuote}=await import('./kd-private-sliding.mjs');
const {SLIDING_REFERENCE_RATES,validateSlidingRates,calculateSlidingQuote}=await import('../surveyor-app/sliding-gates/pricing.js');
const {slidingQuoteMm}=await import('../surveyor-app/v2-product-editor.js');
const slRates=Object.fromEntries(Object.keys(SLIDING_REFERENCE_RATES).map(k=>[k,100]));
Object.assign(slRates,{wicketStandardRetail:13000,rail6:1000,rail7:1200,installation:500});
const sb={kind:'sliding',approved:true,policy:'sliding-retail-v1',revision:'synthetic-sliding',rates:slRates};
for(const frame of ['prof','vertical','horizontal','jalousie'])for(const tail of ['square','triangle'])for(const widthMm of [3600,4500,5000])for(const paint of [false,true]){
 const input={frame,tail,widthMm,paint,fill:frame!=='jalousie'};
 const a=slidingQuoteMm(input),b=slidingQuoteMm(input,SLIDING_REFERENCE_RATES);
 assert.deepEqual(a,b);
 const q=privateSlidingQuote(input,sb);
 assert(q.prices.total>0);assert.equal(q.prices.installation,500);
 assert.equal(q.prices.product+q.prices.installation,q.prices.total);
 assert.equal(q.canIssue,false);
}
const built={heightMm:1800,builtInWicket:true,builtInWidthMm:1000};
for(const frame of ['prof','vertical','horizontal']){
 const q=slidingQuoteMm({...built,frame},slRates);
 assert.equal(q.rows[0][1],13000);
 assert(privateSlidingQuote({...built,frame},sb).prices.total>0);
}
assert.equal(privateSlidingQuote({install:false},sb).prices.installation,0);
for(const patch of [{distance:1},{discount:1},{frame:'jalousie',fill:true},{builtInWicket:true,auto:true},{widthMm:6000}])assert.throws(()=>privateSlidingQuote(patch,sb));
assert.throws(()=>validateSlidingRates({...slRates,rail6:undefined}));
assert.throws(()=>validateSlidingRates({...slRates,rail6:null}));
assert.throws(()=>privateSlidingQuote({}, {...sb,approved:false}));
assert.throws(()=>privateSlidingQuote({}, {...sb,rates:{}}));
assert(!JSON.stringify(privateSlidingQuote({},sb)).match(/"rates"|"profit"|"wage"/));
const allConnected=await calculatePrivateEstimate({items:allItems},{...ctx,tariffs:{...ctx.tariffs,sliding:sb}});
assert.equal(allConnected.estimate.rows.filter(x=>x.status==='calculated').length,8);
assert.equal(allConnected.estimate.rows.find(x=>x.id==='sliding').quote.model,'sliding');
assert.equal(allConnected.estimate.totalRub,null);
assert.equal(allConnected.estimate.canReleaseProduction,false);
console.log('Sliding: 48 legacy parity scenarios, strict rate inputs and complete seven-category dispatcher passed');


// Synthetic quantity fixture only. Real transfer cards and rates remain private.
const {projectForgedCoreMaterials}=await import('./kd-private-pricing.mjs');
const forgedCard={version:1,article:'Арт.999',revision:'synthetic-forged-v1',status:'draft',geometryStatus:'standardReference',dimensions:{leafMm:1500,wicketMm:900,heightMm:1700},
 gate:{parts:[{code:'tube-40x25x2',label:'Профиль A',lengthMm:2998,count:1},{code:'tube-15x15x1_5',label:'Профиль B',lengthMm:700,count:2}],decor:[{code:'decor-test',label:'Элемент',count:2}],forgeMm:1400},
 wicket:{parts:[{code:'tube-40x25x2',label:'Профиль A',lengthMm:2998,count:1},{code:'tube-15x15x1_5',label:'Профиль B',lengthMm:700,count:1}],decor:[{code:'decor-test',label:'Элемент',count:1}],forgeMm:700},
 historicalModel:{wageRub:123456,secretMarker:'DO_NOT_EXPORT'}};
const fg=projectForgedCoreMaterials(forgedCard),fo=projectForgedCoreMaterials(forgedCard,{product:'gate'}),fw=projectForgedCoreMaterials(forgedCard,{product:'wicket'});
assert.equal(fg.cuts.find(c=>c.key==='tube-40x25x2').stockCount,2); // 2*(2998+3.5)>6000.
assert.equal(fg.forgeMm,fo.forgeMm+fw.forgeMm);
assert.equal(fg.rows.find(r=>r.key==='decor-test').buy,3);
assert.equal(fg.rows.find(r=>r.key==='tube-15x15x1_5').buy,6);
assert.equal(projectForgedCoreMaterials(forgedCard,{quantity:5}).forgeMm,10500);
for(const c of fg.cuts){assert.equal(c.blankMm+c.kerfMm+c.remainderMm,c.stockCount*6000);assert(c.bins.every(b=>b.remainingMm>=0))}
assert(!JSON.stringify(fg).includes('DO_NOT_EXPORT'));assert(!JSON.stringify(fg).includes('wageRub'));
assert.equal(fg.canQuote,false);assert.equal(fg.canIssue,false);assert.equal(fg.canReleaseProduction,false);
for(const patch of [{quantity:0},{quantity:101},{product:'unknown'},{paint:true}])assert.throws(()=>projectForgedCoreMaterials(forgedCard,patch));
assert.throws(()=>projectForgedCoreMaterials({...forgedCard,status:'approved'}));
assert.throws(()=>projectForgedCoreMaterials({...forgedCard,gate:{...forgedCard.gate,forgeMm:1401}}));
assert.throws(()=>projectForgedCoreMaterials({...forgedCard,gate:{...forgedCard.gate,parts:[{code:'tube-40x25x2',label:'Профиль A',lengthMm:5998,count:1}]}}));
assert.throws(()=>projectForgedCoreMaterials({...forgedCard,wicket:{...forgedCard.wicket,decor:[{code:'tube-40x25x2',label:'Элемент',count:1}]}}));
console.log('Forged core: shared kerf-aware FFD, gate/wicket/set, series, no price or production release passed');


// Exercise the exact catalogue identity using invented source data only.
const {ART_GATE_CATALOG}=await import('../surveyor-app/v2-art-gates.js');
const {projectForgedImportedArticle}=await import('./kd-private-pricing.mjs');
const sourceRef={materialCandidates:[{candidateMaterialCode:'test-tube',unit:'metre',legacyQuantity:2.5,flags:['legacyGeometryNotApproved']},{candidateMaterialCode:'test-decor',unit:'piece',legacyQuantity:1.5,flags:['fractionalPieceCount']}],historicalCoreLineSubtotalRub:123456};
const transfer={schema:'kd-forged-private-transfer-v2',status:'privateDraft',articles:ART_GATE_CATALOG.map(({article})=>({version:1,article,revision:'synthetic-import-17С',status:'needsVerification',geometryStatus:'legacyWorkbookReference',gateReference:sourceRef,wicketReference:sourceRef}))};
transfer.articles[0]={...forgedCard,article:ART_GATE_CATALOG[0].article};
for(const {article} of ART_GATE_CATALOG){
 for(const product of ['set','gate','wicket']){
  const p=projectForgedImportedArticle(transfer,{article,product,quantity:2});
  assert.equal(p.article,article);assert.equal(p.canQuote,false);assert.equal(p.canReleaseProduction,false);
  if(p.status==='legacyReference'){
   assert.equal(p.cuts,null);assert.equal(p.forgeMm,null);
   assert.equal(p.rows.length,1);assert.equal(p.rows[0].used,product==='set'?10:5);
   assert.equal(p.rows[0].buy,null);assert.equal(p.rows[0].referenceOnly,true);
   assert(p.unresolved.some(x=>x.reason==='invalidOrFractionalQuantity'));
   assert(!JSON.stringify(p).includes('123456'));
  }
 }
}
assert.equal(projectForgedCoreMaterials({...forgedCard,article:'Арт.9-3'}).article,'Арт.9-3');
assert.equal(projectForgedCoreMaterials({...forgedCard,article:'Арт.22-2'}).article,'Арт.22-2');
assert.throws(()=>projectForgedImportedArticle({...transfer,articles:transfer.articles.slice(1)},{article:transfer.articles[1].article}));
assert.throws(()=>projectForgedImportedArticle({...transfer,articles:[...transfer.articles,transfer.articles[0]]},{article:transfer.articles[0].article}));
assert.throws(()=>projectForgedImportedArticle(transfer,{article:'Арт.999'}));
assert.throws(()=>projectForgedImportedArticle(transfer,{article:transfer.articles[0].article,paint:true}));
console.log('Full forged catalogue transfer: exact identity, 38 x 3 variants, incomplete reference locks passed');


// Synthetic reference counts, non-financial standard geometry from transfer.
// A review candidate never becomes a cutting or quote card.
const {reviewForgedMainCandidates}=await import('./kd-private-pricing.mjs');
const core='tube-40x25x2',upright='tube-40x40x2';
const part=(code,lengthMm,count)=>({code,lengthMm,count});
const src=(sourceLabel,lengthOrMultiplier,quantity,row)=>({sourceLabel,lengthOrMultiplier,quantity,row,classification:'coreCandidate',candidateMaterialCode:core});
function sideRows(side,horiz,arcs,height=1.8,width=side==='gate'?3.4:1){
 return {rows:[src('Проф. Труба 40*25 высота',height,4,2),src(side==='gate'?'ширина ворот':'ширина калитки',width,horiz,3),src(side==='gate'?'дуга ворот':'дуга калитки',side==='gate'?4.4:1.3,arcs,4)]};
}
function anchor(article,horiz,arcs,wh,wa){
 return {article,status:'draft',dimensions:{leafMm:1665,wicketMm:940,heightMm:1800},
  legacyComparison:{gate:sideRows('gate',horiz,arcs),wicket:sideRows('wicket',wh,wa)},
  gate:{parts:[part(core,1800,2),part(core,1960,2),part(core,1615,horiz*2),...(arcs?[part(core,2165,arcs*2)]:[])]},
  wicket:{parts:[part(upright,1800,2),part(core,860,wh),...(wa?[part(core,1440,wa)]:[])]}};
}
const anchors=[anchor('Арт.6',4,0,4,0),anchor('Арт.18',3,1,3,1),anchor('Арт.31',3,1,3,1),anchor('Арт.14',1,1,1,1),anchor('Арт.15',1,2,1,2)];
const reviewTransfer={schema:'kd-forged-private-transfer-v2',status:'privateDraft',articles:ART_GATE_CATALOG.map(({article})=>anchors.find(a=>a.article===article)??{article,status:'needsVerification',revision:'synthetic-review',gateReference:sideRows('gate',1,2),wicketReference:sideRows('wicket',1,2)})};
const unusual=reviewTransfer.articles.find(a=>a.article==='Арт.3');unusual.gateReference=sideRows('gate',3,1,2,5.7);
const fractional=reviewTransfer.articles.find(a=>a.article==='Арт.38');fractional.wicketReference=sideRows('wicket',2.5,0);
const before=JSON.stringify(reviewTransfer),review=reviewForgedMainCandidates(reviewTransfer);
assert.equal(JSON.stringify(reviewTransfer),before);
assert.equal(review.anchorChecks,10);assert.equal(review.reviews.length,33);
assert(review.reviews.every(a=>a.status==='reviewOnly'&&!a.canQuote&&!a.canReleaseProduction));
assert.equal(review.reviews.find(a=>a.article==='Арт.3').gate.candidate.length,0);
assert(review.reviews.find(a=>a.article==='Арт.38').wicket.issues.includes('fractionalMemberCount'));
assert(review.reviews.find(a=>a.article==='Арт.28').matchingAnchors.includes('Арт.15'));
assert.throws(()=>reviewForgedMainCandidates({...reviewTransfer,articles:reviewTransfer.articles.slice(1)}));
const wrong=JSON.parse(before);wrong.articles.find(a=>a.article==='Арт.31').gate.parts[0].count=3;
assert.throws(()=>reviewForgedMainCandidates(wrong));
// Reject changed geometry on every anchor, even when legacy member counts match.
for(const article of ['Арт.6','Арт.18','Арт.31','Арт.15','Арт.14']){
 for(const key of ['leafMm','wicketMm','heightMm']){
  const changed=JSON.parse(before);changed.articles.find(a=>a.article===article).dimensions[key]++;
  assert.throws(()=>reviewForgedMainCandidates(changed),/геометрия эталона/);
 }
}
// Five drafts are not sufficient: replacing a calibrated anchor with another
// article with the same member signature must fail this review algorithm.
const switched=JSON.parse(before);
const replaced=switched.articles.findIndex(a=>a.article==='Арт.15'),replacement=switched.articles.findIndex(a=>a.article==='Арт.28');
const original=switched.articles[replaced],candidate=switched.articles[replacement];
switched.articles[replaced]={...candidate,article:'Арт.15'};
switched.articles[replacement]={...original,article:'Арт.28'};
assert.throws(()=>reviewForgedMainCandidates(switched),/состав эталонных карточек/);
const unexpected=JSON.parse(before);unexpected.articles.find(a=>a.article==='Арт.38').status='approved';
assert.throws(()=>reviewForgedMainCandidates(unexpected),/состав эталонных карточек/);
console.log('Forged reference review: five anchors, group signatures, nonstandard and fractional blocks passed');


// Historical real rates never enter CI. Exact tariff units and null-vs-zero
// behavior are verified with invented costs on the existing synthetic card.
{
 const {calculateForgedCoreScenario}=await import('./kd-private-pricing.mjs');
 const article=transfer.articles[0].article,key=article.slice(4).replaceAll('С','C');
 const entry=(code,group,unit,rateKop=100)=>({code,group,unit,rateKop});
 const book={version:1,status:'draft',revision:7,entries:[
  entry('tube-40x25x2','materials','metre'),entry('tube-15x15x1_5','materials','metre'),
  entry('decor-test','materials','piece'),entry('forged-processing-per-m','wages','metre'),
  entry('forged-weld-'+key+'-set','wages','job'),entry('forged-consumables-'+key+'-set','materials','job')]};
 const q=calculateForgedCoreScenario(transfer,{article},book);
 assert.equal(q.directKop,2510);assert.equal(q.knownDirectKop,2510);
 assert.equal(q.materialKop,2200);assert.equal(q.wagesKop,310);
 assert.equal(q.tariffRevision,7);assert.equal(q.cardRevision,forgedCard.revision);
 assert.equal(q.canQuote,false);assert.equal(q.canIssue,false);assert.equal(q.canReleaseProduction,false);
 assert.equal(q.lines.find(x=>x.code==='forged-processing-per-m').quantity,2.1);
 assert(!JSON.stringify(q).includes('DO_NOT_EXPORT'));
 const incomplete=calculateForgedCoreScenario(transfer,{article},{...book,entries:book.entries.slice(0,-1)});
 assert.equal(incomplete.directKop,null);assert.equal(incomplete.knownDirectKop,2410);
 assert.equal(incomplete.materialKop,null);assert.equal(incomplete.wagesKop,310);
 assert(incomplete.missing.includes('forged-consumables-'+key+'-set'));
 const zero=calculateForgedCoreScenario(transfer,{article},{...book,entries:book.entries.map((e,i)=>i===5?{...e,rateKop:0}:e)});
 assert.equal(zero.directKop,2410);
 const separately=calculateForgedCoreScenario(transfer,{article,product:'gate'},book);
 assert.equal(separately.directKop,null);assert(separately.missing.includes('forged-weld-'+key+'-gate'));
 const legacy=calculateForgedCoreScenario(transfer,{article:transfer.articles[1].article},book);
 assert.equal(legacy.status,'needsVerification');assert.equal(legacy.directKop,null);assert.equal(legacy.canQuote,false);
 assert.throws(()=>calculateForgedCoreScenario(transfer,{article},{...book,status:'approved'}));
 assert.throws(()=>calculateForgedCoreScenario(transfer,{article},{...book,entries:[...book.entries,book.entries[0]]}));
 assert.throws(()=>calculateForgedCoreScenario(transfer,{article},{...book,entries:book.entries.map((e,i)=>i===0?{...e,unit:'piece'}:e)}));
 assert.throws(()=>calculateForgedCoreScenario(transfer,{article},{...book,entries:book.entries.map((e,i)=>i===4?{...e,group:'materials'}:e)}));
 assert.throws(()=>calculateForgedCoreScenario(transfer,{article},{...book,entries:book.entries.map((e,i)=>i===4?{...e,rateKop:-1}:e)}));
}
console.log('Forged direct-cost scenario: shared owner book, exact units, missing rates and release locks passed');


// Synthetic standard geometry, exact material and operation selection.
// Exhaust all 81 combinations plus separate products and quantity scaling.
{
 const {calculateForgedCoreScenario,projectForgedCoreMaterials,projectForgedImportedArticle}=await import('./kd-private-pricing.mjs');
 const card={...forgedCard,dimensions:{leafMm:1665,wicketMm:940,heightMm:1800}};
 const fullTransfer={...transfer,articles:transfer.articles.map((c,i)=>i===0?{...card,article:c.article}:c)};
 const article=fullTransfer.articles[0].article,key=article.slice(4).replaceAll('С','C');
 const keys=['gateHinges','wicketHinges','lock','closures'],modes=['none','loose','installed'];
 const base=projectForgedCoreMaterials(card);
 const find=(p,k)=>p.rows.find(r=>r.key===k);
 const metal=p=>p.cuts.find(c=>c.key==='tube-40x25x2');
 for(let i=0;i<81;i++){
  let n=i;const hardware={};for(const k of keys){hardware[k]=modes[n%3];n=Math.floor(n/3)}
  const p=projectForgedCoreMaterials(card,{hardware});
  const nr=[hardware.gateHinges,hardware.wicketHinges].filter(m=>m==='installed').length*2;
  assert.equal(metal(p).blankMm,metal(base).blankMm+nr*1800);
  assert.equal(metal(p).kerfMm,metal(base).kerfMm+nr*3.5);
  assert.equal(p.forgeMm,base.forgeMm);
  assert.equal(find(p,'forged-gate-hinge')?.buy??0,hardware.gateHinges==='none'?0:4);
  assert.equal(find(p,'forged-wicket-hinge')?.buy??0,hardware.wicketHinges==='none'?0:2);
  assert.equal(find(p,'forged-lock-set')?.buy??0,hardware.lock==='none'?0:1);
  assert.equal(find(p,'forged-closure-kit')?.buy??0,hardware.closures==='none'?0:1);
  assert(!find(p,'tube-40x20x2'));
  assert.equal(p.hardwareOperations.filter(o=>o.group==='wages').length,keys.filter(k=>hardware[k]==='installed'||k==='closures'&&hardware[k]==='loose').length);
  assert.equal(p.hardwareOperations.filter(o=>o.group==='materials').length,p.hardwareOperations.filter(o=>o.group==='wages').length);
  assert.equal(p.canQuote,false);assert.equal(p.canReleaseProduction,false);
  for(const c of p.cuts)assert.equal(c.blankMm+c.kerfMm+c.remainderMm,c.stockCount*6000);
 }
 const all=Object.fromEntries(keys.map(k=>[k,'installed']));
 const p=projectForgedCoreMaterials(card,{hardware:all,quantity:3});
 assert.equal(find(p,'forged-gate-hinge').buy,12);
 assert.equal(p.hardwareOperations.find(o=>o.code==='forged-install-closures').quantity,3);
 const loose=projectForgedCoreMaterials(card,{hardware:{closures:'loose'}});
 assert(loose.hardwareOperations.some(o=>o.code==='forged-make-closures'));
 assert(!loose.hardwareOperations.some(o=>o.code==='forged-install-closures'));
 assert.throws(()=>projectForgedCoreMaterials(card,{product:'gate',hardware:{lock:'loose'}}));
 assert.throws(()=>projectForgedCoreMaterials(card,{product:'wicket',hardware:{closures:'installed'}}));
 assert.throws(()=>projectForgedCoreMaterials(card,{hardware:{bad:'loose'}}));
 assert.throws(()=>projectForgedCoreMaterials(card,{hardware:{gateHinges:true}}));
 assert.throws(()=>projectForgedCoreMaterials(card,{hardware:null}));
 assert.throws(()=>projectForgedCoreMaterials({...card,dimensions:{...card.dimensions,leafMm:1700}},{hardware:{gateHinges:'installed'}}));
 assert.equal(projectForgedCoreMaterials(card,{product:'wicket',hardware:{wicketHinges:'installed'}}).cuts.find(c=>c.key==='tube-40x25x2').blankMm,2998+3600);
 const legacy=projectForgedImportedArticle(fullTransfer,{article:fullTransfer.articles[1].article,hardware:all});
 assert.equal(legacy.status,'legacyReference');assert.equal(legacy.cuts,null);assert.equal(legacy.canQuote,false);
 const unit=(u)=>u==='м'?'metre':'piece';
 const rate=(code,group,unit)=>({code,group,unit,rateKop:100});
 const proj=projectForgedCoreMaterials(card,{hardware:all});
 const book={version:1,status:'draft',revision:8,entries:[...proj.rows.map(r=>rate(r.key,'materials',unit(r.unit))),rate('forged-processing-per-m','wages','metre'),rate('forged-weld-'+key+'-set','wages','job'),rate('forged-consumables-'+key+'-set','materials','job'),...proj.hardwareOperations.map(r=>rate(r.code,r.group,r.unit))]};
 const q=calculateForgedCoreScenario(fullTransfer,{article,hardware:all},book);
 const independent=proj.rows.reduce((s,r)=>s+r.buy*100,0)+210+200+800;
 assert.equal(q.directKop,independent);assert.equal(q.canIssue,false);
 const missing=calculateForgedCoreScenario(fullTransfer,{article,hardware:all},{...book,entries:book.entries.filter(e=>e.code!=='forged-install-closures')});
 assert.equal(missing.directKop,null);assert(missing.missing.includes('forged-install-closures'));
 assert.equal(missing.knownDirectKop,independent-100);
 const zero=calculateForgedCoreScenario(fullTransfer,{article,hardware:all},{...book,entries:book.entries.map(e=>e.code==='forged-install-closures'?{...e,rateKop:0}:e)});
 assert.equal(zero.directKop,independent-100);
}
console.log('Forged hardware: 81 combinations, shared stock, separate products, tariff and release locks passed');


// Exact opening basis is explicit; never reuse an old card for different dimensions.
{
 const {calculateForgedDraftScenario,calculateForgedCoreScenario,projectForgedCoreMaterials}=await import('./kd-private-pricing.mjs');
 const card={...forgedCard,dimensions:{leafMm:1665,wicketMm:940,heightMm:1800}};
 const fullTransfer={...transfer,articles:transfer.articles.map((c,i)=>i===0?{...card,article:c.article}:c)};
 const article=fullTransfer.articles[0].article,key=article.slice(4).replaceAll('С','C');
 const settings={dimensionBasis:'opening',quantity:2};
 const modes=['none','loose','installed'];
 const blocked=(result,reason)=>{
  assert.equal(result.status,'needsVerification');assert.equal(result.reason,reason);
  assert.equal(result.directKop,null);assert.equal(result.knownDirectKop,null);
  assert.equal(result.canQuote,false);assert.equal(result.canIssue,false);assert.equal(result.canReleaseProduction,false);
  assert(!Object.hasOwn(result,'lines'));
 };
 let count=0;
 for(const product of ['set','gate','wicket']){
  for(const gh of product==='wicket'?['none']:modes)for(const wh of product==='gate'?['none']:modes){
   const hardware={gateHinges:gh,wicketHinges:wh};
   const dimensions={};
   if(product!=='wicket')Object.assign(dimensions,{gateWidthMm:gh==='installed'?3400:3350,gateHeightMm:1800});
   if(product!=='gate')Object.assign(dimensions,{wicketWidthMm:wh==='installed'?1000:950,wicketHeightMm:1800});
   const draft={article,dimensions,options:{installation:false,posts:false},fill:'open',forgedFrame:{version:1,product,hardware,paint:false}};
   const p=projectForgedCoreMaterials(card,{product,hardware,quantity:2});
   const rate=(code,group,unit)=>({code,group,unit,rateKop:100});
   const book={version:1,status:'draft',revision:9,entries:[...p.rows.map(r=>rate(r.key,'materials',r.unit==='м'?'metre':'piece')),rate('forged-processing-per-m','wages','metre'),rate('forged-weld-'+key+'-'+product,'wages','job'),rate('forged-consumables-'+key+'-'+product,'materials','job'),...p.hardwareOperations.map(r=>rate(r.code,r.group,r.unit))]};
   const before=JSON.stringify(draft);
   const q=calculateForgedDraftScenario(fullTransfer,draft,book,settings);
   const old=calculateForgedCoreScenario(fullTransfer,{article,product,hardware,quantity:2},book);
   assert.equal(q.status,'scenario');assert.equal(q.directKop,old.directKop);assert.equal(q.tariffRevision,old.tariffRevision);
   assert.deepEqual(q.lines,old.lines);assert.deepEqual(q.configuration.dimensions,dimensions);
   assert.equal(q.configuration.dimensionBasis,'opening');assert.equal(q.canQuote,false);assert.equal(q.canIssue,false);assert.equal(q.canReleaseProduction,false);
   assert.equal(JSON.stringify(draft),before);
   for(const k of Object.keys(dimensions)){
    blocked(calculateForgedDraftScenario(fullTransfer,{...draft,dimensions:{...dimensions,[k]:dimensions[k]+1}},book,settings),'nonstandardOpening');
    blocked(calculateForgedDraftScenario(fullTransfer,{...draft,dimensions:{...dimensions,[k]:dimensions[k]-1}},book,settings),'nonstandardOpening');
    const missing={...dimensions};delete missing[k];
    assert.throws(()=>calculateForgedDraftScenario(fullTransfer,{...draft,dimensions:missing},book,settings));
   }
   if(product!=='set'){
    const inactive=product==='gate'?'wicket':'gate';
    const extra={...draft,dimensions:{...dimensions,[inactive+'WidthMm']:7777,[inactive+'HeightMm']:9999}};
    assert.equal(calculateForgedDraftScenario(fullTransfer,extra,book,settings).directKop,q.directKop);
   }
   blocked(calculateForgedDraftScenario(fullTransfer,draft,book),'unverifiedDimensionBasis');
   blocked(calculateForgedDraftScenario(fullTransfer,draft,book,{dimensionBasis:'leaf'}),'unverifiedDimensionBasis');
   for(const change of [{fill:'sheet'},{forgedFrame:{...draft.forgedFrame,paint:true}},{options:{...draft.options,posts:true}},{options:{...draft.options,installation:true}}])
    blocked(calculateForgedDraftScenario(fullTransfer,{...draft,...change},book,settings),'unsupportedOperations');
   blocked(calculateForgedDraftScenario(fullTransfer,{...draft,article:fullTransfer.articles[1].article},book,settings),'unverifiedArticle');
   assert.throws(()=>calculateForgedDraftScenario(fullTransfer,draft,book,{...settings,quantity:0}));
   assert.throws(()=>calculateForgedDraftScenario(fullTransfer,{...draft,article:'Арт.999'},book,settings));
   assert.throws(()=>calculateForgedDraftScenario(fullTransfer,{...draft,forgedFrame:{...draft.forgedFrame,version:2}},book,settings));
   if(gh==='none'&&wh==='none'){
    const wrong={...fullTransfer,articles:fullTransfer.articles.map((c,i)=>i===0?{...c,dimensions:{...c.dimensions,heightMm:1810}}:c)};
    blocked(calculateForgedDraftScenario(wrong,draft,book,settings),'cardGeometryMismatch');
   }
   count++;
  }
 }
 assert.equal(count,15);
}
console.log('Forged draft bridge: 15 product/hinge cases, exact openings, unchanged core, missing basis and unsupported operation locks passed');


// Private powder/lacquer material-only scenario: no area inferred from openings,
// no repeat multiplication of a measured whole-lot area, no complete paint price.
{
 const {calculateForgedDraftScenario}=await import('./kd-private-pricing.mjs');
 const {purchaseScenarioCost}=await import('../surveyor-app/v2-scenario-pricing.js');
 assert.equal(purchaseScenarioCost({unit:'кг',buy:1.1618},10000),11618);
 assert.equal(purchaseScenarioCost({unit:'кг',buy:0.0002},2500),1);
 assert.equal(purchaseScenarioCost({unit:'кг',buy:1.1618},null),null);
 assert.equal(purchaseScenarioCost({unit:'кг',buy:1.1618},0),0);
 assert.equal(purchaseScenarioCost({unit:'кг',buy:0.0000001},100),null);
 assert.equal(purchaseScenarioCost({unit:'кг',buy:1.1618,referenceOnly:true},100),null);
 assert.equal(purchaseScenarioCost({unit:'шт.',buy:1.5},100),null);
 assert.equal(purchaseScenarioCost({unit:'м',buy:1.001},1000),1001);
 const card={...forgedCard,dimensions:{leafMm:1665,wicketMm:940,heightMm:1800}};
 const fullTransfer={...transfer,articles:transfer.articles.map((c,i)=>i===0?{...card,article:c.article}:c)};
 const article=fullTransfer.articles[0].article;
 const draft={article,dimensions:{gateWidthMm:3350,gateHeightMm:1800,wicketWidthMm:950,wicketHeightMm:1800},options:{installation:false,posts:false},fill:'open',forgedFrame:{version:1,product:'set',hardware:{},paint:true}};
 const plan={version:1,sourceRevision:'synthetic-surface-r1',cardRevision:card.revision,article,product:'set',quantity:2,hardware:{},areaMilliM2:11618,finish:'powderAndLacquer'};
 const settings={dimensionBasis:'opening',quantity:2,paintPlan:plan};
 const book={version:1,status:'draft',revision:10,entries:[{code:'paint-powder',group:'materials',unit:'kg',rateKop:10000},{code:'paint-lacquer',group:'materials',unit:'kg',rateKop:20000}]};
 const before=JSON.stringify([draft,settings,book]);
 const q=calculateForgedDraftScenario(fullTransfer,draft,book,settings);
 assert.equal(q.status,'needsVerification');assert.equal(q.reason,'paintAllocationMissing');
 assert.equal(q.directKop,null);assert.equal(q.knownDirectKop,null);assert.equal(q.canQuote,false);assert.equal(q.canIssue,false);assert.equal(q.canReleaseProduction,false);
 const p=q.paintConsumables;
 assert.equal(p.status,'partialScenario');assert.equal(p.quantity,2);assert.equal(p.sourceRevision,plan.sourceRevision);
 assert.deepEqual(p.lines.map(x=>[x.code,x.quantityKg,x.costKop]),[['paint-powder',2.3236,23236],['paint-lacquer',2.3236,46472]]);
 assert.equal(p.coatingMaterialKop,69708);assert.equal(p.paintTotalKop,null);assert.equal(p.surfaceReview.minimumKnownSurfaceMilliM2,1811);
 assert.deepEqual(p.missingOperations,['gasAllocation','prepAllocation','laborAllocation']);
 assert.equal(JSON.stringify([draft,settings,book]),before);
 const run=(changes={},b=book,d=draft)=>calculateForgedDraftScenario(fullTransfer,d,b,{...settings,paintPlan:{...plan,...changes}});
 assert.equal(run({finish:'powder'}).paintConsumables.coatingMaterialKop,23236);assert.throws(()=>run({areaMilliM2:1810}));
 const absent=run({}, {...book,entries:book.entries.slice(0,1)}).paintConsumables;
 assert.equal(absent.coatingMaterialKop,null);assert.deepEqual(absent.missing,['paint-lacquer']);assert.equal(absent.lines[0].costKop,23236);
 assert.equal(run({}, {...book,entries:book.entries.map(x=>({...x,rateKop:0}))}).paintConsumables.coatingMaterialKop,0);
 for(const change of [{article:'Арт.999'},{cardRevision:'stale'},{quantity:1},{product:'gate'},{hardware:{lock:'loose'}},{areaMilliM2:0},{areaMilliM2:1.1},{finish:'unknown'},{sourceRevision:''},{version:2},{extra:true}])assert.throws(()=>run(change));
 assert.throws(()=>run({}, {...book,entries:book.entries.map(x=>({...x,unit:'piece'}))}));
 assert.throws(()=>run({}, {...book,entries:[...book.entries,book.entries[0]]}));
 assert.throws(()=>run({},book,{...draft,forgedFrame:{...draft.forgedFrame,paint:false}}));
 assert.equal(run({},book,{...draft,fill:'sheet'}).reason,'unsupportedOperations');
 assert.equal(run({},book,{...draft,dimensions:{...draft.dimensions,gateWidthMm:3351}}).reason,'nonstandardOpening');
 assert.equal(run({},book,{...draft,article:fullTransfer.articles[1].article}).reason,'unverifiedArticle');
 assert.equal(calculateForgedDraftScenario(fullTransfer,draft,book,{dimensionBasis:'opening',quantity:2}).reason,'unsupportedOperations');
}
console.log('Forged paint: exact lot surface, two coating modes, shared kg arithmetic, stale plan guards and partial-only costing passed');


// Normal-capacity scenarios are not postings. Each input pool needs its own
// comparable-unit capacity and actual expenditure allocated to this lot.
{
 const {capacityCostScenario}=await import('../surveyor-app/v2-scenario-pricing.js');
 let count=0;
 for(const capacity of [2,3,4,15,30])for(let loaded=1;loaded<=capacity;loaded++)for(const normalPoolKop of [0,1,2,3,100,100001,100000000000]){
  const p=capacityCostScenario({capacity,loaded,normalPoolKop,actualLotKop:normalPoolKop});
  assert.equal(p.plannedKop+p.remainingPoolKop,normalPoolKop);
  assert.equal(p.plannedKop+p.varianceKop,normalPoolKop);
  assert(p.plannedKop>=0&&p.remainingPoolKop>=0);assert.equal(p.canPost,false);
  if(loaded===capacity)assert.equal(p.plannedKop,normalPoolKop);
  assert.equal(capacityCostScenario({capacity,loaded,normalPoolKop}).varianceKop,null);
  count++;
 }
 assert.equal(count,378);
 assert.deepEqual(capacityCostScenario({capacity:3,loaded:1,normalPoolKop:100000,actualLotKop:100000}),{plannedKop:33333,remainingPoolKop:66667,actualLotKop:100000,varianceKop:66667,canPost:false});
 assert.equal(capacityCostScenario({capacity:3,loaded:2,normalPoolKop:100000,actualLotKop:10000}).varianceKop,-56667);
 assert.equal(capacityCostScenario({capacity:3,loaded:2,normalPoolKop:null,actualLotKop:0}).plannedKop,null);
 assert.equal(capacityCostScenario({capacity:3,loaded:2,normalPoolKop:0}).plannedKop,0);
 for(const patch of [{capacity:0},{loaded:0},{loaded:4},{normalPoolKop:-1},{actualLotKop:-1},{normalPoolKop:1.1},{normalPoolKop:undefined},{capacity:1.5}])assert.throws(()=>capacityCostScenario({capacity:3,loaded:1,normalPoolKop:100,...patch}));
 const {calculateForgedDraftScenario}=await import('./kd-private-pricing.mjs');
 const card={...forgedCard,dimensions:{leafMm:1665,wicketMm:940,heightMm:1800}};
 const fullTransfer={...transfer,articles:transfer.articles.map((c,i)=>i===0?{...card,article:c.article}:c)};
 const article=fullTransfer.articles[0].article;
 const draft={article,dimensions:{gateWidthMm:3350,gateHeightMm:1800,wicketWidthMm:950,wicketHeightMm:1800},options:{installation:false,posts:false},fill:'open',forgedFrame:{version:1,product:'set',hardware:{},paint:true}};
 const pool=(poolId,capacity,normalPoolKop,actualLotKop)=>({poolId,sourceRevision:'synthetic-pool-r1',capacity,normalPoolKop,actualLotKop});
 const allocation={gasAllocation:pool('gas-1',3,100000,100000),prepAllocation:pool('prep-1',6,60000,20000),laborAllocation:pool('labor-1',30,300000,15000)};
 const plan={version:1,sourceRevision:'synthetic-surface-r1',cardRevision:card.revision,article,product:'set',quantity:1,hardware:{},areaMilliM2:5809,finish:'powder',allocation};
 const book={version:1,status:'draft',revision:11,entries:[{code:'paint-powder',group:'materials',unit:'kg',rateKop:10000}]};
 const run=(a=allocation,b=book)=>calculateForgedDraftScenario(fullTransfer,draft,b,{dimensionBasis:'opening',quantity:1,paintPlan:{...plan,allocation:a}});
 const before=JSON.stringify(allocation),q=run(),p=q.paintConsumables;
 assert.equal(q.reason,'coreRatesMissing');assert.equal(q.directKop,null);assert.equal(q.canQuote,false);assert.equal(q.canIssue,false);assert.equal(q.canReleaseProduction,false);
 assert.equal(p.status,'plannedScenario');assert.equal(p.coatingMaterialKop,11618);assert.equal(p.surfaceReview.minimumKnownSurfaceMilliM2,906);
 assert.equal(p.allocation.plannedKop,53333);assert.equal(p.allocation.actualKop,135000);assert.equal(p.allocation.varianceKop,81667);
 assert.equal(p.paintTotalKop,64951);assert.equal(p.allocation.canPost,false);assert.deepEqual(p.missingOperations,[]);
 assert.equal(JSON.stringify(allocation),before);
 const partial=run({gasAllocation:allocation.gasAllocation}).paintConsumables;
 assert.equal(partial.paintTotalKop,null);assert.equal(partial.allocation.plannedKop,null);assert.deepEqual(partial.missingOperations,['prepAllocation','laborAllocation']);
 const unknownActual=run({...allocation,laborAllocation:{...allocation.laborAllocation,actualLotKop:null}}).paintConsumables;
 assert.equal(unknownActual.paintTotalKop,64951);assert.equal(unknownActual.allocation.actualKop,null);assert.equal(unknownActual.allocation.varianceKop,null);
 assert.equal(run({...allocation,gasAllocation:{...allocation.gasAllocation,normalPoolKop:null}}).paintConsumables.paintTotalKop,null);
 assert.equal(run(allocation,{...book,entries:[]}).paintConsumables.paintTotalKop,null);
 for(const a of [null,{...allocation,extra:{}},{...allocation,laborAllocation:{...allocation.laborAllocation,poolId:'gas-1'}},{...allocation,gasAllocation:{...allocation.gasAllocation,capacity:0}},{...allocation,gasAllocation:{...allocation.gasAllocation,sourceRevision:''}},{...allocation,gasAllocation:{...allocation.gasAllocation,actualLotKop:-1}}])assert.throws(()=>run(a));
}
console.log('Paint capacity: 378 normal-capacity cases, actual variance, separate pools and no financial posting passed');


// Exact supplied layout, not a fictional sheet count from the opening.
{
 const {calculateForgedDraftScenario}=await import('./kd-private-pricing.mjs');
 const {reviewedProfileSheetRows}=await import('../surveyor-app/v2-sheet-spec.js');
 const card={...forgedCard,dimensions:{leafMm:1665,wicketMm:940,heightMm:1800}};
 const fullTransfer={...transfer,articles:transfer.articles.map((c,i)=>i===0?{...card,article:c.article}:c)};
 const article=fullTransfer.articles[0].article,key=article.slice(4).replaceAll('С','C');
 const sheetSpec={material:'profileSheet',color:'RAL 7024',thicknessMm:0.5,profile:'C-test',coating:'test'};
 const layout=[{lengthMm:1500,widthMm:1100,workingWidthMm:1050,quantity:4},{lengthMm:1400,widthMm:1100,workingWidthMm:1050,quantity:2}];
 const rows=reviewedProfileSheetRows(sheetSpec,layout);
 const draft={article,dimensions:{gateWidthMm:3350,gateHeightMm:1800,wicketWidthMm:950,wicketHeightMm:1800},options:{installation:false,posts:false},fill:'sheet',sheetSpec,forgedFrame:{version:1,product:'set',hardware:{},paint:false}};
 const plan={version:1,sourceRevision:'synthetic-fill-r1',cardRevision:card.revision,article,product:'set',quantity:1,hardware:{},paint:false,sheetSpec,layout,sheetRateCodes:{[rows[0].lineKey]:'test-sheet-1500',[rows[1].lineKey]:'test-sheet-1400'},fasteners:[{code:'test-screw',quantity:24}]};
 const rate=(code,group,unit,rateKop)=>({code,group,unit,rateKop});
 const book={version:1,status:'draft',revision:12,entries:[rate('test-sheet-1500','materials','piece',10000),rate('test-sheet-1400','materials','piece',9000),rate('test-screw','materials','piece',100),rate('forged-fill-'+key+'-set','wages','job',5000)]};
 const run=(patch={},b=book,d=draft)=>calculateForgedDraftScenario(fullTransfer,d,b,{dimensionBasis:'opening',quantity:1,fillPlan:{...plan,...patch}});
 const before=JSON.stringify([draft,plan,book]),q=run(),p=q.fillScenario;
 assert.equal(q.reason,'coreRatesMissing');assert.equal(q.directKop,null);assert.equal(q.canQuote,false);assert.equal(q.canIssue,false);assert.equal(q.canReleaseProduction,false);
 assert.equal(p.status,'plannedScenario');assert.deepEqual(p.rows,rows);assert.equal(p.fillTotalKop,65400);assert.equal(p.canPurchase,false);assert.equal(p.canPost,false);assert.equal(p.canReleaseProduction,false);
 assert.equal(p.lines.find(l=>l.group==='wages').quantity,1);
 assert.equal(JSON.stringify([draft,plan,book]),before);
 assert.equal(run({fasteners:[]}).fillScenario.fillTotalKop,null);
 assert(run({fasteners:[]}).fillScenario.missing.includes('fastenerSpecification'));
 const noWage=run({}, {...book,entries:book.entries.slice(0,-1)}).fillScenario;
 assert.equal(noWage.fillTotalKop,null);assert(noWage.missing.includes('forged-fill-'+key+'-set'));
 assert.equal(run({}, {...book,entries:book.entries.map(r=>({...r,rateKop:0}))}).fillScenario.fillTotalKop,0);
 for(const patch of [{quantity:2},{cardRevision:'stale'},{paint:true},{hardware:{lock:'loose'}},{product:'gate'},{sourceRevision:''},{sheetSpec:{...sheetSpec,color:'RAL 9005'}},{layout:[...layout,layout[0]]},{layout:[{...layout[0],workingWidthMm:1200}]},{layout:[]},{sheetRateCodes:{}},{fasteners:[{code:'test-sheet-1500',quantity:24}]},{fasteners:[{code:'test-screw',quantity:1.5}]}])assert.throws(()=>run(patch));
 assert.throws(()=>run({}, {...book,entries:book.entries.map((r,i)=>i===0?{...r,unit:'squareMetre'}:r)}));
 assert.throws(()=>run({},book,{...draft,sheetSpec:{...sheetSpec,color:'RAL 9005'}}));
 assert.throws(()=>reviewedProfileSheetRows({...sheetSpec,color:''},layout));
 assert.equal(run({},book,{...draft,dimensions:{...draft.dimensions,gateWidthMm:3351}}).reason,'nonstandardOpening');
 assert.equal(run({},book,{...draft,article:fullTransfer.articles[1].article}).reason,'unverifiedArticle');
 assert.equal(calculateForgedDraftScenario(fullTransfer,draft,book,{dimensionBasis:'opening'}).reason,'unsupportedOperations');
}
console.log('Forged fill: exact sheet layout, private tariffs, fasteners, separate labor and no purchase/release passed');


// Complete private planning scenario: all selected operations costed once,
// no actual payroll or cost pool remainder and no commercial authorization.
{
 const {calculateForgedDraftScenario,calculateForgedCoreScenario}=await import('./kd-private-pricing.mjs');
 const {reviewedProfileSheetRows}=await import('../surveyor-app/v2-sheet-spec.js');
 const card={...forgedCard,dimensions:{leafMm:1665,wicketMm:940,heightMm:1800}};
 const fullTransfer={...transfer,articles:transfer.articles.map((c,i)=>i===0?{...card,article:c.article}:c)};
 const article=fullTransfer.articles[0].article,key=article.slice(4).replaceAll('С','C');
 const sheetSpec={material:'profileSheet',color:'RAL 7024',thicknessMm:0.5,profile:'C-test',coating:'test'};
 const layout=[{lengthMm:1500,widthMm:1100,workingWidthMm:1050,quantity:4}];
 const rows=reviewedProfileSheetRows(sheetSpec,layout);
 const pool=(poolId,capacity,normalPoolKop)=>({poolId,sourceRevision:'fixture-pool',capacity,normalPoolKop,actualLotKop:99999});
 const paintPlan={version:1,sourceRevision:'fixture-surface',cardRevision:card.revision,article,product:'set',quantity:1,hardware:{},areaMilliM2:5809,finish:'powderAndLacquer',allocation:{gasAllocation:pool('gas-1',3,30000),prepAllocation:pool('prep-1',6,6000),laborAllocation:pool('labor-1',30,300000)}};
 const fillPlan={version:1,sourceRevision:'fixture-layout',cardRevision:card.revision,article,product:'set',quantity:1,hardware:{},paint:true,sheetSpec,layout,sheetRateCodes:{[rows[0].lineKey]:'test-sheet'},fasteners:[{code:'test-screw',quantity:24}]};
 const draft={article,dimensions:{gateWidthMm:3350,gateHeightMm:1800,wicketWidthMm:950,wicketHeightMm:1800},options:{installation:false,posts:false},fill:'sheet',sheetSpec,forgedFrame:{version:1,product:'set',hardware:{},paint:true}};
 const rate=(code,group,unit,rateKop=100)=>({code,group,unit,rateKop});
 const book={version:1,status:'draft',revision:13,entries:[rate('tube-40x25x2','materials','metre'),rate('tube-15x15x1_5','materials','metre'),rate('decor-test','materials','piece'),rate('forged-processing-per-m','wages','metre'),rate('forged-weld-'+key+'-set','wages','job'),rate('forged-consumables-'+key+'-set','materials','job'),rate('paint-powder','materials','kg',10000),rate('paint-lacquer','materials','kg',20000),rate('test-sheet','materials','piece',10000),rate('test-screw','materials','piece',100),rate('forged-fill-'+key+'-set','wages','job',5000)]};
 const settings={dimensionBasis:'opening',paintPlan,fillPlan};
 const before=JSON.stringify([draft,settings,book]);
 const q=calculateForgedDraftScenario(fullTransfer,draft,book,settings);
 const core=calculateForgedCoreScenario(fullTransfer,{article},book);
 assert.equal(core.directKop,2510);
 assert.deepEqual(q.plannedComponentsKop,{core:2510,fill:47400,paint:55854});
 assert.equal(q.directKop,105764);assert.equal(q.knownDirectKop,q.directKop);assert.equal(q.status,'scenario');
 assert.equal(q.tariffRevision,13);assert.equal(q.paintConsumables.allocation.actualKop,299997);
 assert.equal(q.canQuote,false);assert.equal(q.canIssue,false);assert.equal(q.canReleaseProduction,false);assert.equal(q.canPurchase,false);assert.equal(q.canPost,false);
 assert.equal(JSON.stringify([draft,settings,book]),before);
 const run=(d=draft,b=book,s=settings)=>calculateForgedDraftScenario(fullTransfer,d,b,s);
 assert.equal(run({...draft,fill:'open',sheetSpec:undefined},book,{dimensionBasis:'opening',paintPlan}).directKop,58364);
 const unpainted={...draft,forgedFrame:{...draft.forgedFrame,paint:false}};
 assert.equal(run(unpainted,book,{dimensionBasis:'opening',fillPlan:{...fillPlan,paint:false}}).directKop,49910);
 for(const code of ['tube-40x25x2','paint-powder','test-sheet','forged-fill-'+key+'-set']){
  const partial=run(draft,{...book,entries:book.entries.filter(e=>e.code!==code)});
  assert.equal(partial.directKop,null);assert.equal(partial.status,'needsVerification');assert(partial.missing.includes(code));assert.equal(partial.canPost,false);
 }
 assert.equal(run(draft,book,{...settings,paintPlan:{...paintPlan,allocation:undefined}}).directKop,null);
 assert.equal(run(draft,book,{...settings,fillPlan:{...fillPlan,fasteners:[]}}).directKop,null);
 assert.throws(()=>run(draft,book,{...settings,fillPlan:{...fillPlan,fasteners:[{code:'decor-test',quantity:1}]}}));
 assert.throws(()=>run(draft,book,{...settings,fillPlan:{...fillPlan,fasteners:[{code:'forged-consumables-'+key+'-set',quantity:1}]}}));
 assert.equal(run(draft,{...book,entries:book.entries.map(e=>({...e,rateKop:0}))}).directKop,21000);
}
console.log('Complete forged planning: core/fill/paint, exact sum, missing components and release locks passed');

{
 const {projectFinishedArticleMaterials}=await import('./kd-private-pricing.mjs');
 const card={...forgedCard,article:'Арт.6',dimensions:{leafMm:1665,wicketMm:940,heightMm:1800}};
 const data={...transfer,articles:transfer.articles.map(c=>c.article==='Арт.6'?card:c)};
 const d={article:'Арт.6',dimensions:{gateWidthMm:3400,gateHeightMm:1800,wicketWidthMm:1000,wicketHeightMm:1800},options:{installation:true,posts:false},hardwareSpec:'standard',fill:'sheet',sheetSpec:{material:'profileSheet',color:'synthetic',profile:'С10',thicknessMm:0.5}};
 const p=projectFinishedArticleMaterials(data,d);
 assert.equal(p.status,'preliminary');
 assert.equal(p.rows.find(r=>r.key==='forged-gate-hinge').buy,4);
 assert.equal(p.rows.find(r=>r.key==='forged-wicket-hinge').buy,2);
 assert.equal(p.rows.find(r=>r.key==='forged-lock-set').buy,1);
 assert.equal(p.rows.find(r=>r.key==='forged-closure-kit').buy,1);
 assert.equal(p.cuts.find(r=>r.key==='tube-40x25x2').blankMm,2998*2+7200);
 for(const cut of p.cuts){
  assert.equal(cut.kerfMm,cut.bins.reduce((n,b)=>n+b.parts.length,0)*3);
  assert.equal(cut.blankMm+cut.kerfMm+cut.remainderMm,cut.stockCount*6000);
 }
 assert.equal(projectForgedCoreMaterials(card,{hardware:{gateHinges:'installed'}}).cuts[0].kerfMm,4*3.5);
 assert.equal(p.sheets.length,1);assert.equal(p.sheets[0].quantity,4);assert.equal(p.sheets[0].lengthMm,1800);
 assert.equal(p.sheets[0].cutLengthMm,null);assert.equal(p.canPurchase,false);assert.equal(p.canReleaseProduction,false);
 assert.equal(p.fillSupplyPolicy,'subcontractor-fasteners-included-v1');assert(!p.missing.includes('fillFasteners'));
 assert(!JSON.stringify(p).includes('DO_NOT_EXPORT'));
 for(const patch of [{hardwareSpec:undefined},{forgedFrame:{}},{options:{posts:true}},{dimensions:{...d.dimensions,gateWidthMm:3500}}])assert.equal(projectFinishedArticleMaterials(data,{...d,...patch}).status,'needsVerification');
 for(const thicknessMm of [0.4,0.6,1]){
  const incompatible={...d,sheetSpec:{...d.sheetSpec,thicknessMm}};
  const no=projectFinishedArticleMaterials(data,incompatible);
  assert.equal(no.reason,'unsupportedSheetThickness');assert.deepEqual(no.rows,[]);assert(!no.canPurchase&&!no.canReleaseProduction);
 }
 const {thicknessMm,...unknownSpec}=d.sheetSpec;
 assert.equal(projectFinishedArticleMaterials(data,{...d,sheetSpec:unknownSpec}).reason,'sheetSpecificationMissing');
 assert.equal(projectFinishedArticleMaterials(null,d).reason,'privateSourceMissing');
 const one={schema:'kd-forged-private-card-v1',status:'privateDraft',card};
 const recovered=projectFinishedArticleMaterials(one,d);
 assert.deepEqual(recovered.rows,p.rows);assert.deepEqual(recovered.cuts,p.cuts);
 assert.deepEqual(recovered.sheets,p.sheets);assert.equal(recovered.forgeMm,p.forgeMm);
 assert(recovered.missing.includes('materialCatalogBinding'));assert.equal(recovered.canPurchase,false);
 assert.equal(projectFinishedArticleMaterials({...one,card:{...card,article:'Арт.18'}},d).reason,'unverifiedArticle');
 assert.equal(projectFinishedArticleMaterials({...one,status:'approved'},d).reason,'unverifiedArticle');
 assert.throws(()=>projectFinishedArticleMaterials({...data,articles:data.articles.map(c=>c.article==='Арт.6'?{...c,dimensions:{...c.dimensions,leafMm:1700}}:c)},d));
}
console.log('Finished Art.6 material projection: shared core, distinct kerf, C10 rows and release locks passed');

// Finished Art.6: price known rows using the same private core arithmetic;
// do not substitute the historical frame wage or multiply hardware twice.
{
 const {calculateFinishedArticlePartialScenario,projectFinishedArticleMaterials}=await import('./kd-private-pricing.mjs');
 const card={...forgedCard,article:'Арт.6',dimensions:{leafMm:1665,wicketMm:940,heightMm:1800}};
 const one={schema:'kd-forged-private-card-v1',status:'privateDraft',card};
 const d={article:'Арт.6',dimensions:{gateWidthMm:3400,gateHeightMm:1800,wicketWidthMm:1000,wicketHeightMm:1800},options:{installation:true,posts:false},hardwareSpec:'standard',fill:'sheet',sheetSpec:{material:'profileSheet',profile:'С10',thicknessMm:0.5,color:'test'}};
 const p=projectFinishedArticleMaterials(one,d),rate=(code,group,unit,rateKop=100)=>({code,group,unit,rateKop});
 const book={version:1,status:'draft',revision:14,entries:[...p.rows.map(r=>rate(r.key,'materials',r.unit==='м'?'metre':'piece')),rate('forged-processing-per-m','wages','metre'),rate('forged-weld-6-set','wages','job',500000),...p.hardwareOperations.map(r=>rate(r.code,r.group,r.unit,100000))]};
 const q=calculateFinishedArticlePartialScenario(one,d,book);
 assert.equal(q.status,'partialScenario');assert.equal(q.knownDirectKop,q.lines.reduce((n,r)=>n+r.costKop,0));
 assert.equal(q.lines.length,p.rows.length+3);assert.equal(q.weldPayKop,null);assert.equal(q.fillPayKop,null);assert.equal(q.directKop,null);assert.equal(q.profitKop,null);
 assert(!q.lines.some(r=>r.code==='forged-weld-6-set'||r.code.startsWith('forged-install-')));
 assert(q.missing.includes('finishedWageBasis'));assert(q.missing.includes('sheetRateBinding'));assert(q.missing.includes('installationRate'));assert(!q.canQuote&&!q.canPost&&!q.canReleaseProduction);
 assert(q.missing.includes('installationSpecification'));
 for(const installation of [false,undefined,null,'false',0]){
  const draft={...d,options:{posts:false,installation}};
  const projection=projectFinishedArticleMaterials(one,draft);
  const result=calculateFinishedArticlePartialScenario(one,draft,book);
  assert.equal(projection.status,'preliminary');
  assert.deepEqual(projection.rows,p.rows);assert.deepEqual(projection.sheets,p.sheets);
  assert(!projection.missing.includes('installationSpecification'));
  assert(!result.missing.includes('installationSpecification')&&!result.missing.includes('installationRate'));
  assert.equal(result.missing.includes('installationSelection'),installation!==false);
  assert.deepEqual(result.lines,q.lines);assert.equal(result.knownDirectKop,q.knownDirectKop);
  assert(result.missing.includes('approvedDrawing')&&result.missing.includes('sheetRateBinding'));
  assert.equal(result.directKop,null);assert.equal(result.profitKop,null);
  for(const key of ['canPurchase','canPost','canQuote','canIssue','canReleaseProduction'])assert.equal(result[key],false);
 }
 const empty=calculateFinishedArticlePartialScenario(one,d,{...book,entries:[]});assert.equal(empty.knownDirectKop,null);assert.equal(empty.directKop,null);
 const zero=calculateFinishedArticlePartialScenario(one,d,{...book,entries:book.entries.map(r=>({...r,rateKop:0}))});assert.equal(zero.knownDirectKop,0);assert.equal(zero.directKop,null);
 assert.throws(()=>calculateFinishedArticlePartialScenario(one,d,{...book,entries:book.entries.map((r,i)=>i===0?{...r,unit:'job'}:r)}));
 assert.equal(calculateFinishedArticlePartialScenario(null,d,book).status,'needsVerification');
 const wageEntries=[rate('finished-work-base-6-gate','wages','job',100010),rate('finished-work-base-6-wicket','wages','job',50000),rate('finished-fill-6-set','processing','job',23000)];
 const full={...book,entries:[...book.entries,...wageEntries]};
 const w=calculateFinishedArticlePartialScenario(one,d,full);
 assert.equal(w.wagePolicy,'finished-weld-85-separate-fixed-fill-v2');assert.equal(w.fillSupplyPolicy,'subcontractor-fasteners-included-v1');
 assert.equal(w.fillServiceKop,23000);assert.equal(w.lines.find(x=>x.code==='finished-fill-6-set').group,'processing');assert(!w.missing.includes('fillFasteners'));
 assert.throws(()=>calculateFinishedArticlePartialScenario(one,d,{...full,entries:full.entries.map(x=>x.code==='finished-fill-6-set'?{...x,group:'wages'}:x)}));
 assert.equal(w.weldingBasisKop,150010);assert.equal(w.weldPayKop,127509);assert.equal(w.fillPayKop,23000);
 assert.equal(w.knownDirectKop,q.knownDirectKop+127509+23000);
 assert(!w.lines.some(x=>x.code.startsWith('finished-work-base-')));
 assert(!w.missing.includes('finishedWageBasis'));assert(!w.missing.includes('finished-fill-6-set'));
 assert.equal(w.wagesKop,null);assert.equal(w.profitKop,null);assert(!w.canPost&&!w.canReleaseProduction);
 for(const entry of wageEntries){
  const v=calculateFinishedArticlePartialScenario(one,d,{...full,entries:full.entries.filter(x=>x.code!==entry.code)});
  if(entry.code==='finished-fill-6-set'){assert.equal(v.fillPayKop,null);assert.equal(v.weldPayKop,w.weldPayKop)}
  else{assert.equal(v.weldPayKop,null);assert.equal(v.fillPayKop,23000)}
  assert(v.missing.includes(entry.code));
  assert.throws(()=>calculateFinishedArticlePartialScenario(one,d,{...full,entries:full.entries.map(x=>x.code===entry.code?{...x,unit:'piece'}:x)}));
 }
 const zeroWages=calculateFinishedArticlePartialScenario(one,d,{...full,entries:full.entries.map(x=>wageEntries.some(e=>e.code===x.code)?{...x,rateKop:0}:x)});
 assert.equal(zeroWages.weldPayKop,0);assert.equal(zeroWages.fillPayKop,0);assert.equal(zeroWages.directKop,null);
 const unsupported=calculateFinishedArticlePartialScenario(one,{...d,sheetSpec:{...d.sheetSpec,thicknessMm:0.4}},full);
 assert.equal(unsupported.status,'needsVerification');assert.equal(unsupported.reason,'unsupportedSheetThickness');assert.equal(unsupported.knownDirectKop,null);assert.deepEqual(unsupported.lines,[]);assert(!unsupported.canPost&&!unsupported.canReleaseProduction);
 const changedFill=calculateFinishedArticlePartialScenario(one,d,{...full,entries:full.entries.map(x=>x.code==='finished-fill-6-set'?{...x,rateKop:90000}:x)});
 assert.equal(changedFill.weldPayKop,w.weldPayKop);assert.equal(changedFill.fillPayKop,90000);
}
console.log('Finished Art.6 economics: 85% work basis, independent fixed filling wage, missing rates, rounding and release locks passed');

 
// Finished Art.6: supplier billing identity, full width vs payable width,
// subcontractor supplies fasteners, no separate materials cost or employee wage.
{
 const {calculateFinishedArticlePartialScenario,projectFinishedArticleMaterials}=await import('./kd-private-pricing.mjs');
 const card={...forgedCard,article:'Арт.6',dimensions:{leafMm:1665,wicketMm:940,heightMm:1800}};
 const one={schema:'kd-forged-private-card-v1',status:'privateDraft',card};
 const d={article:'Арт.6',dimensions:{gateWidthMm:3400,gateHeightMm:1800,wicketWidthMm:1000,wicketHeightMm:1800},options:{installation:true,posts:false},hardwareSpec:'standard',fill:'sheet',sheetSpec:{material:'profileSheet',profile:'С10',thicknessMm:0.5,color:'synthetic',coating:'synthetic'}};
 const p=projectFinishedArticleMaterials(one,d),rate=(code,group,unit,rateKop)=>({code,group,unit,rateKop});
 const plan={version:1,sourceRevision:'synthetic-1',cardRevision:p.cardRevision,sheetPolicy:p.sheetPolicy,sheetSpec:d.sheetSpec,sheetRates:{'gate-fill':{code:'test-sheet',unit:'squareMetre',billingWidthMm:1200}}};
 const book={version:1,status:'draft',revision:15,entries:[rate('test-sheet','materials','squareMetre',10000),rate('test-fastener','materials','piece',500),rate('finished-fill-6-set','processing','job',50000)]};
 const run=(fillPlan=plan,b=book,draft=d)=>calculateFinishedArticlePartialScenario(one,draft,b,{fillPlan});
 const q=run(),line=q.lines.find(x=>x.code==='test-sheet');
 assert.equal(line.quantity,8.64);assert.equal(line.costKop,86400);assert.equal(line.widthMm,1190);assert.equal(line.billingWidthMm,1200);assert.equal(line.sheetQuantity,4);
 assert.equal(q.knownDirectKop,136400);assert.equal(q.fillPayKop,50000);assert.equal(q.fillServiceKop,50000);assert(!q.lines.some(x=>x.code==='test-fastener'));assert.equal(q.lines.filter(x=>x.code==='finished-fill-6-set').length,1);assert.equal(q.fillMaterialSourceRevision,'synthetic-1');
 assert(!q.missing.includes('sheetRateBinding'));assert(!q.missing.includes('fillFasteners'));assert(!q.canPurchase&&!q.canPost&&!q.canReleaseProduction);assert.equal(q.directKop,null);
 const fullWidth=run({...plan,sheetRates:{'gate-fill':{code:'test-sheet',unit:'squareMetre',billingWidthMm:1190}}});
 assert.equal(fullWidth.lines.find(x=>x.code==='test-sheet').quantity,8.568);assert.equal(fullWidth.lines.find(x=>x.code==='test-sheet').costKop,85680);
 for(const [unit,quantity,costKop] of [['piece',4,40000],['metre',7.2,72000]]){
  const alt=run({...plan,sheetRates:{'gate-fill':{code:'test-sheet',unit}}},{...book,entries:book.entries.map(x=>x.code==='test-sheet'?{...x,unit}:x)});
  assert.equal(alt.lines.find(x=>x.code==='test-sheet').quantity,quantity);assert.equal(alt.lines.find(x=>x.code==='test-sheet').costKop,costKop);
 }
 assert.throws(()=>run({...plan,fasteners:[]}));assert.throws(()=>run({...plan,fasteners:[{code:'test-fastener',quantity:50}]}));
 const noService=run(plan,{...book,entries:book.entries.filter(x=>x.code!=='finished-fill-6-set')});assert.equal(noService.fillServiceKop,null);assert(noService.missing.includes('finished-fill-6-set'));assert(!noService.missing.includes('fillFasteners'));
 const noRate=run(plan,{...book,entries:book.entries.filter(x=>x.code!=='test-sheet')});assert.equal(noRate.lines.find(x=>x.code==='test-sheet').costKop,null);assert(noRate.missing.includes('test-sheet'));
 for(const invalid of [{...plan,cardRevision:'wrong'},{...plan,sheetPolicy:'wrong'},{...plan,sheetSpec:{...d.sheetSpec,color:'changed'}},{...plan,sheetRates:{'gate-fill':{code:'test-sheet',unit:'squareMetre'}}},{...plan,fasteners:[{code:'test-sheet',quantity:1}]},{...plan,fasteners:[{code:'finished-work-base-6-gate',quantity:1}]}])assert.throws(()=>run(invalid));
 assert.throws(()=>run(plan,{...book,entries:book.entries.map(x=>x.code==='test-sheet'?{...x,unit:'piece'}:x)}));
}
console.log('Finished Art.6 sheet economics: explicit billing units, subcontracted filling includes fasteners, no duplicate cost passed');

 
// Finished Art.6: reuse the existing lot surface and capacity allocation
// rather than estimating metal area from the opening or purchased stock.
{
 const {calculateFinishedArticlePartialScenario,projectFinishedArticleMaterials}=await import('./kd-private-pricing.mjs');
 const card={...forgedCard,article:'Арт.6',dimensions:{leafMm:1665,wicketMm:940,heightMm:1800}};
 const one={schema:'kd-forged-private-card-v1',status:'privateDraft',card};
 const d={article:'Арт.6',dimensions:{gateWidthMm:3400,gateHeightMm:1800,wicketWidthMm:1000,wicketHeightMm:1800},options:{installation:true,posts:false},hardwareSpec:'standard',fill:'sheet',sheetSpec:{material:'profileSheet',profile:'С10',thicknessMm:0.5,color:'synthetic',coating:'synthetic'},paintSpec:{mode:'lacquer',color:'synthetic'}};
 const p=projectFinishedArticleMaterials(one,d),rate=(code,group,unit,rateKop)=>({code,group,unit,rateKop});
 const book={version:1,status:'draft',revision:16,entries:[rate('paint-powder','materials','kg',10000),rate('paint-lacquer','materials','kg',20000)]};
 const pool=(poolId,normalPoolKop,capacity,actualLotKop)=>({poolId,sourceRevision:'synthetic-pool',normalPoolKop,capacity,actualLotKop});
 const plan={version:1,sourceRevision:'synthetic-area',cardRevision:p.cardRevision,article:p.article,product:p.product,quantity:p.quantity,hardware:p.hardware,areaMilliM2:8000,finish:'powderAndLacquer',paintSpec:d.paintSpec,allocation:{gasAllocation:pool('gas',20000,2,17000),prepAllocation:pool('prep',30000,3,20000),laborAllocation:pool('labor',120000,4,50000)}};
 const run=(paintPlan=plan,b=book,draft=d)=>calculateFinishedArticlePartialScenario(one,draft,b,{paintPlan});
 const q=run();
 assert.equal(q.paintScenario.coatingMaterialKop,48000);assert.equal(q.paintScenario.surfaceReview.minimumKnownSurfaceMilliM2,1842);assert.equal(q.paintScenario.surfaceReview.profileSurfaceMilliM2,1842);assert.equal(q.paintScenario.surfaceReview.areaAboveKnownMinimumMilliM2,6158);assert(q.paintScenario.surfaceReview.requiresManualReview);assert(q.paintScenario.surfaceReview.nonProfileRows.some(x=>x.key==='decor-test'));assert(q.paintScenario.surfaceReview.nonProfileRows.some(x=>x.key==='forged-closure-kit'));assert.equal(q.paintScenario.allocation.plannedKop,50000);assert.equal(q.paintScenario.paintTotalKop,98000);assert.equal(q.knownDirectKop,98000);
 assert.equal(q.lines.find(x=>x.code==='finished-paint-laborAllocation').group,'wages');assert.equal(q.lines.find(x=>x.code==='finished-paint-laborAllocation').costKop,30000);
 assert(!q.missing.includes('paintAllocation'));assert(!q.missing.includes('paintSurfaceAndConsumables'));assert.equal(q.directKop,null);assert(!q.canPost&&!q.canQuote&&!q.canReleaseProduction);
 const incomplete=run({...plan,allocation:undefined});assert.equal(incomplete.paintScenario.paintTotalKop,null);assert.equal(incomplete.knownDirectKop,48000);assert(incomplete.missing.includes('laborAllocation'));
 const paintOnly={mode:'paint',color:'synthetic'};const single=run({...plan,finish:'powder',paintSpec:paintOnly},book,{...d,paintSpec:paintOnly});assert.equal(single.paintScenario.coatingMaterialKop,16000);assert(!single.lines.some(x=>x.code==='paint-lacquer'));
 const none=calculateFinishedArticlePartialScenario(one,{...d,paintSpec:{mode:'none'}},book);assert.equal(none.paintScenario,null);assert(!none.missing.includes('paintAllocation'));assert(!none.missing.includes('paintSurfaceAndConsumables'));assert.throws(()=>run(plan,book,{...d,paintSpec:{mode:'none'}}));
 for(const invalid of [{...plan,cardRevision:'wrong'},{...plan,areaMilliM2:1841},{...plan,areaMilliM2:0},{...plan,finish:'powder'},{...plan,paintSpec:{mode:'lacquer',color:'changed'}},{...plan,hardware:{...p.hardware,lock:'loose'}}])assert.throws(()=>run(invalid));
 const noRate=run(plan,{...book,entries:book.entries.filter(x=>x.code!=='paint-lacquer')});assert.equal(noRate.paintScenario.paintTotalKop,null);assert(noRate.missing.includes('paint-lacquer'));
}
console.log('Finished Art.6 paint costing: explicit area, separate coats and allocations, plan vs actual, no quote/release passed');

// The shop pools use the existing allocation arithmetic, with explicit period
// and workload. Neither actual expenditure nor the unused pool is added twice.
{
 const {calculateFinishedArticlePartialScenario,projectFinishedArticleMaterials}=await import('./kd-private-pricing.mjs');
 const card={...forgedCard,article:'Арт.6',dimensions:{leafMm:1665,wicketMm:940,heightMm:1800}};
 const one={schema:'kd-forged-private-card-v1',status:'privateDraft',card};
 const d={article:'Арт.6',dimensions:{gateWidthMm:3400,gateHeightMm:1800,wicketWidthMm:1000,wicketHeightMm:1800},options:{installation:false,posts:false},hardwareSpec:'standard',fill:'sheet',sheetSpec:{material:'profileSheet',profile:'С10',thicknessMm:0.5,color:'synthetic'},paintSpec:{mode:'lacquer',color:'synthetic'}};
 const p=projectFinishedArticleMaterials(one,d),book={version:1,status:'draft',revision:17,entries:[]};
 const weld={poolId:'wire-gas-abrasives',sourceRevision:'fixture-weld-month',period:'2026-11',workloadUnit:'weldingMinutes',capacity:900,loaded:100,normalPoolKop:100000,actualLotKop:13000};
 const overhead={poolId:'shop-electric-maintenance',sourceRevision:'fixture-shop-month',period:'2026-11',workloadUnit:'comparableWorkUnits',capacity:7,loaded:2,normalPoolKop:30000};
 const plan={version:1,cardRevision:card.revision,article:p.article,quantity:1,scope:'exclusive-of-item-and-paint-costs',weldingConsumables:weld,shopOverhead:overhead};
 const run=(shopPlan=plan,settings={})=>calculateFinishedArticlePartialScenario(one,d,book,{...settings,shopPlan});
 const result=run();
 assert.equal(result.knownDirectKop,19682);
 assert.equal(result.shopScenario.pools[0].plannedKop,11111);assert.equal(result.shopScenario.pools[0].remainingPoolKop,88889);assert.equal(result.shopScenario.pools[0].varianceKop,1889);
 assert.equal(result.shopScenario.pools[1].plannedKop,8571);assert.equal(result.shopScenario.pools[1].remainingPoolKop,21429);
 assert.equal(result.lines.find(x=>x.code==='finished-shop-weldingConsumables').group,'materials');
 assert.equal(result.lines.find(x=>x.code==='finished-shop-shopOverhead').group,'overhead');
 assert(!result.missing.includes('weldingConsumables')&&!result.missing.includes('shopOverheadAllocation'));
 assert.equal(result.directKop,null);assert.equal(result.profitKop,null);assert(!result.canPost&&!result.canQuote&&!result.canReleaseProduction);
 const {shopOverhead,...partial}=plan;
 assert.equal(run(partial).knownDirectKop,11111);assert(run(partial).missing.includes('shopOverheadAllocation'));
 const unknown=run({...plan,weldingConsumables:{...weld,normalPoolKop:null}});
 assert.equal(unknown.knownDirectKop,8571);assert(unknown.missing.includes('weldingConsumables'));
 assert.equal(run({...plan,weldingConsumables:{...weld,normalPoolKop:0},shopOverhead:{...overhead,normalPoolKop:0}}).knownDirectKop,0);
 for(const patch of [{quantity:2},{cardRevision:'wrong'},{scope:'whole-shop-including-paint'}, {weldingConsumables:{...weld,period:'2026-13'}},{weldingConsumables:{...weld,workloadUnit:'pieces'}},{weldingConsumables:{...weld,loaded:901}},{weldingConsumables:{...weld,poolId:overhead.poolId}},{weldingConsumables:{...weld,normalPoolKop:-1}}])assert.throws(()=>run({...plan,...patch}));
 const paintPlan={version:1,sourceRevision:'fixture-area',cardRevision:p.cardRevision,article:p.article,product:p.product,quantity:p.quantity,hardware:p.hardware,areaMilliM2:8000,finish:'powderAndLacquer',paintSpec:d.paintSpec,allocation:{gasAllocation:{poolId:weld.poolId,sourceRevision:'fixture-paint-gas',normalPoolKop:1000,capacity:2}}};
 assert.throws(()=>run(plan,{paintPlan}),/отдельного источника/);
 assert.equal(calculateFinishedArticlePartialScenario(one,d,book).knownDirectKop,null);
}
console.log('Finished Art.6 shop costing: comparable workload, exact separate pool allocations, missing/zero, duplicate source and release locks passed');



// Parameterized arc/infill review, using synthetic geometry only.
function runArcTests(project,assert){
 const input={article:'Арт.15',side:'gate',outerWidthMm:1500,innerWidthMm:1450,edgeHeightMm:1700};
 const rule={article:input.article,side:'gate',revision:'synthetic-arc-1',arcType:'double',termination:'upper',referenceWidthMm:1500,referenceRiseMm:200,barMm:20,gapMm:140,firstGapMm:140,direction:'centreToHinge',arcClearGapMm:150};
 const q=project(input,rule);
 assert.equal(q.status,'reviewOnly');assert.equal(q.maxOuterHeightMm,1900);
 assert.equal(q.layout.countPerLeaf,9);assert.equal(q.layout.remainderMm,10);
 assert.deepEqual(q.layout.startEdgesMm,[140,300,460,620,780,940,1100,1260,1420]);
 assert.deepEqual(q.blankGroups.map(g=>[g.kind,g.count,g.lengthMm]),[['main',18,null],['insert',18,null]]);
 assert.equal(project(input,{...rule,termination:'lower'}).blankGroups.length,1);
 assert.equal(project(input,{...rule,arcType:'top'}).blankGroups[0].termination,'upper');
 assert.equal(project({...input,outerWidthMm:1800,innerWidthMm:1740},rule).maxOuterHeightMm,1940);
 assert.equal(project({...input,edgeHeightMm:1800},rule).maxOuterHeightMm,2000);
 for(const [patch,reason] of [[{firstGapMm:null},'spacingRuleMissing'],[{termination:null},'verticalTerminationMissing'],[{direction:null},'layoutDirectionMissing'],[{arcType:'lowered'},'arcContourNeedsReview'],[{arcClearGapMm:null},'arcClearGapMissing'],[{article:'Арт.28'},'articleRuleMissing'],[{referenceWidthMm:0},'riseReferenceMissing']]){
  const v=project(input,{...rule,...patch});assert.equal(v.reason,reason);assert.equal(v.blankGroups,null);assert.equal(v.layout,null);
 }
 assert.equal(project({...input,innerWidthMm:1440},rule).reason,'edgeGapNeedsReview');
 assert.equal(project({...input,innerWidthMm:1439},rule).reason,'edgeGapNeedsReview');
 for(const patch of [{innerWidthMm:0},{outerWidthMm:1},{innerWidthMm:1500},{edgeHeightMm:NaN},{innerWidthMm:'1450'},{side:'unknown'}])assert.throws(()=>project({...input,...patch},rule));
 const wicket={...input,side:'wicket'};
 assert.equal(project(wicket,{...rule,side:'wicket'}).reason,'layoutDirectionMissing');
 const wk=project(wicket,{...rule,side:'wicket',direction:'lockToHinge'});
 assert.equal(wk.layout.totalCount,9);assert.equal(wk.layout.leaves,null);
 assert.equal(project(wicket,{...rule,side:'wicket',direction:'hingeToLock'}).layout.remainderSide,'lock');
 let cases=0,accepted=0;
 for(let width=1;width<6000;width++){
  const v=project({...input,outerWidthMm:width+1,innerWidthMm:width},rule);
  const n=Math.floor(width/160),rem=width-n*160;
  const valid=n>=1&&rem>0&&rem<=140;
  assert.equal(v.status,valid?'reviewOnly':'needsVerification');
  for(const key of ['canPurchase','canQuote','canIssue','canReleaseProduction'])assert.equal(v[key],false);
  if(valid){
   accepted++;
   const l=v.layout;assert.equal(l.countPerLeaf,n);assert.equal(l.remainderMm,rem);
   assert.equal(l.firstGapMm+n*l.barMm+(n-1)*l.gapMm+l.remainderMm,width);
   for(let i=1;i<n;i++)assert.equal(l.startEdgesMm[i]-l.startEdgesMm[i-1],160);
   assert.deepEqual(l.leaves[0].leftEdgesMm,l.leaves[1].leftEdgesMm.map(x=>width-x-20).reverse());
   assert.equal(v.blankGroups[0].lengthMm,null);
  }
  cases++;
 }
 return {cases,accepted,blocked:cases-accepted};
}
const {projectForgedArcInfillLayout}=await import('./kd-private-pricing.mjs');
console.log('Arc infill review:',runArcTests(projectForgedArcInfillLayout,assert));


// Symmetric infill and narrow-gap decoration review, synthetic dimensions.
function runSymmetricArcTests(project,assert){
 const input={article:'Арт.15',side:'wicket',outerWidthMm:840,innerWidthMm:780,edgeHeightMm:1600};
 const rule={article:input.article,side:input.side,revision:'synthetic-symmetric-v1',arcType:'double',termination:'upper',referenceWidthMm:840,referenceRiseMm:120,barMm:20,gapMm:140,direction:'symmetric',arcClearGapMm:150,narrowGapDecor:'omit'};
 const q=project(input,rule);
 assert.equal(q.status,'reviewOnly');
 assert.equal(q.layout.countPerLeaf,5);
 assert.equal(q.layout.remainderMm,120);
 assert.equal(q.layout.remainderSide,'both');
 assert.deepEqual(q.layout.edgeGapsMm,{startMm:60,endMm:60});
 assert.deepEqual(q.layout.startEdgesMm,[60,220,380,540,700]);
 assert.deepEqual(q.layout.donutGapReview.map(x=>x.status),['omitNarrow','fullGapCandidate','fullGapCandidate','fullGapCandidate','fullGapCandidate','omitNarrow']);
 assert.deepEqual(q.blankGroups.map(x=>[x.kind,x.count,x.lengthMm]),[['main',5,null],['insert',5,null]]);
 assert.equal(project({...input,innerWidthMm:781},rule).layout.edgeGapsMm.startMm,60.5);
 assert.equal(project(input,{...rule,firstGapMm:140}).reason,'spacingRuleMissing');
 assert.equal(project(input,{...rule,narrowGapDecor:'invented'}).reason,'decorRuleNeedsReview');
 assert.equal(project(input,{...rule,termination:'lower'}).layout.donutGapReview,null);
 assert.equal(project(input,{...rule,narrowGapDecor:null}).layout.donutGapReview,null);
 const gate={...input,side:'gate'};
 assert.equal(project(gate,{...rule,side:'gate',firstGapMm:140}).reason,'layoutDirectionMissing');
 const gr={...rule,side:'gate',direction:'centreToHinge',firstGapMm:140};
 const g=project({...gate,innerWidthMm:770},gr);
 assert.equal(g.layout.countPerLeaf,4);
 assert.equal(g.layout.donutGapReview.filter(x=>x.status==='omitNarrow').length,1);
 assert.equal(project(gate,gr).layout.donutGapReview.filter(x=>x.status==='omitNarrow').length,0);
 let cases=0,accepted=0;
 for(let width=1;width<6000;width++){
  const result=project({...input,outerWidthMm:width+1,innerWidthMm:width},rule);
  let n=0,occupied=0;
  while(occupied+(n?rule.gapMm:0)+rule.barMm<width){occupied+=(n?rule.gapMm:0)+rule.barMm;n++;}
  const edge=(width-occupied)/2,valid=n>0&&edge>0&&edge<=rule.gapMm;
  assert.equal(result.status,valid?'reviewOnly':'needsVerification');
  for(const key of ['canPurchase','canQuote','canIssue','canReleaseProduction'])assert.equal(result[key],false);
  if(valid){
   accepted++;
   const l=result.layout;
   assert.equal(l.countPerLeaf,n);
   assert.equal(l.edgeGapsMm.startMm,edge);
   assert.equal(l.edgeGapsMm.endMm,edge);
   assert.equal(l.startEdgesMm[0],edge);
   assert.equal(l.startEdgesMm[n-1]+rule.barMm+edge,width);
   for(let i=0;i<n;i++)assert.equal(l.startEdgesMm[i]+l.startEdgesMm[n-1-i]+rule.barMm,width);
   for(let i=1;i<n;i++)assert.equal(l.startEdgesMm[i]-l.startEdgesMm[i-1],rule.barMm+rule.gapMm);
   assert.equal(l.donutGapReview.reduce((s,x)=>s+x.widthMm,0)+n*rule.barMm,width);
   assert.equal(l.donutGapReview.filter(x=>x.status==='omitNarrow').length,edge<rule.gapMm?2:0);
   assert.equal(result.blankGroups[0].lengthMm,null);
  }
  cases++;
 }
 return {cases,accepted,blocked:cases-accepted};
}
console.log('Symmetric arc infill review:',runSymmetricArcTests(projectForgedArcInfillLayout,assert));


// Lowered arc and equal maximum-gap infill review; synthetic dimensions.
function runLoweredArcTests(project,assert){
 const i={article:'Арт.14',side:'gate',outerWidthMm:1500,innerWidthMm:1450,edgeHeightMm:1700};
 const r={article:i.article,side:i.side,revision:'synthetic-lowered-1',arcType:'lowered',termination:'lower',arcStartOffsetMm:120,referenceWidthMm:1500,referenceRiseMm:200,barMm:20,gapMm:140,direction:'even',standardInnerWidthMm:1450,standardCount:9};
 const q=project(i,r);assert.equal(q.status,'reviewOnly');assert.equal(q.arcStartHeightMm,1580);assert.equal(q.maxOuterHeightMm,1780);
 assert.equal(q.layout.countPerLeaf,9);assert.equal(q.layout.gapMm,127);
 assert.deepEqual(q.layout.edgeGapsMm,{startMm:127,endMm:127});
 assert.deepEqual(q.blankGroups.map(x=>[x.kind,x.termination,x.count,x.lengthMm]),[['main','lower',18,null]]);
 assert.equal(project(i,{...r,arcStartOffsetMm:null}).reason,'arcContourNeedsReview');
 assert.equal(project(i,{...r,termination:'upper'}).reason,'verticalTerminationMissing');
 assert.equal(project(i,{...r,firstGapMm:140}).reason,'spacingRuleMissing');
 assert.equal(project(i,{...r,standardCount:1}).reason,'edgeGapNeedsReview');
 assert.equal(project(i,{...r,standardCount:null}).reason,'standardCountNeedsReview');
 assert.equal(project({...i,edgeHeightMm:100},r).reason,'heightNeedsReview');
 assert.equal(project({...i,outerWidthMm:1800,innerWidthMm:1750},r).maxOuterHeightMm,1820);
 assert.equal(project({...i,side:'wicket'},{...r,side:'wicket'}).blankGroups[0].count,9);
 let count=0,accepted=0;
 for(let w=1;w<6000;w++){
  const result=project({...i,outerWidthMm:w+1,innerWidthMm:w},r);
  let n=1;
  while((w-n*r.barMm)/(n+1)>r.gapMm)n++;
  if(w===r.standardInnerWidthMm)n=r.standardCount;
  const g=(w-n*r.barMm)/(n+1);
  const valid=g>0&&g<=r.gapMm;
  assert.equal(result.status,valid?'reviewOnly':'needsVerification');
  for(const key of ['canPurchase','canQuote','canIssue','canReleaseProduction'])assert.equal(result[key],false);
  if(valid){
   accepted++;
   const l=result.layout;
   assert.equal(l.countPerLeaf,n);assert.equal(l.gapMm,g);assert.equal(l.edgeGapsMm.startMm,g);
   if(Math.abs(l.startEdgesMm[n-1]+r.barMm+g-w)>1e-8)throw Error('width balance');
   for(let j=0;j<n;j++)if(Math.abs(l.startEdgesMm[j]+l.startEdgesMm[n-1-j]+r.barMm-w)>1e-8)throw Error('symmetry');
   assert.equal(result.blankGroups[0].lengthMm,null);
  }
  count++;
 }
 return {cases:count,accepted,blocked:count-accepted};
}
console.log('Lowered arc infill review:',runLoweredArcTests(projectForgedArcInfillLayout,assert));


// Geometry-only designs: explicit no-infill, never inferred from missing data.
function runNoInfillArcTests(project,assert){
 const i={article:'Арт.18',side:'gate',outerWidthMm:1500,innerWidthMm:1450,edgeHeightMm:1700};
 const r={article:i.article,side:i.side,revision:'synthetic-no-infill-1',arcType:'lowered',infillMode:'none',arcStartOffsetMm:120,referenceWidthMm:1500,referenceRiseMm:200};
 const q=project(i,r);
 assert.equal(q.status,'reviewOnly');assert.equal(q.arcStartHeightMm,1580);assert.equal(q.maxOuterHeightMm,1780);
 assert.equal(q.layout.totalCount,0);assert.deepEqual(q.blankGroups,[]);assert.deepEqual(q.layout.leaves,[{position:'left',leftEdgesMm:[]},{position:'right',leftEdgesMm:[]}]);
 assert.equal(project(i,{...r,infillMode:null}).reason,'verticalTerminationMissing');
 assert.equal(project(i,{...r,infillMode:'unknown'}).reason,'infillModeNeedsReview');
 assert.equal(project(i,{...r,termination:'lower'}).reason,'verticalTerminationMissing');
 assert.equal(project(i,{...r,gapMm:140}).reason,'infillRuleConflict');
 assert.equal(project(i,{...r,direction:'even'}).reason,'infillRuleConflict');
 assert.equal(project(i,{...r,arcType:'double'}).reason,'arcClearGapMissing');
 assert.equal(project(i,{...r,arcStartOffsetMm:null}).reason,'arcContourNeedsReview');
 assert.equal(project({...i,edgeHeightMm:120},r).reason,'heightNeedsReview');
 assert.equal(project({...i,article:'Арт.31'},r).reason,'articleRuleMissing');
 assert.equal(project({...i,side:'wicket'},r).reason,'articleRuleMissing');
 let cases=0;
 for(const article of ['Арт.18','Арт.31'])for(const side of ['gate','wicket'])for(const width of [600,601,840,1200,1500,1900,2400,3000,3500])for(const height of [1300,1700,2200,2700]){
  const referenceWidthMm=side==='gate'?1500:840,referenceRiseMm=side==='gate'?200:110;
  const v=project({article,side,outerWidthMm:width,innerWidthMm:width-50,edgeHeightMm:height},{...r,article,side,referenceWidthMm,referenceRiseMm});
  assert.equal(v.status,'reviewOnly');assert.equal(v.maxOuterHeightMm,height-120+Math.round(width*referenceRiseMm/referenceWidthMm));
  assert.equal(v.layout.totalCount,0);assert.deepEqual(v.blankGroups,[]);
  for(const key of ['canPurchase','canQuote','canIssue','canReleaseProduction'])assert.equal(v[key],false);
  cases++;
 }
 return {cases};
}
console.log('No-infill arc review:',runNoInfillArcTests(projectForgedArcInfillLayout,assert));


// Horizontal clear-gap review, synthetic dimensions only.
function runHorizontalStackTests(project,assert){
 const i={article:'Арт.18',side:'gate',outerWidthMm:1500,innerWidthMm:1450,edgeHeightMm:1700};
 const s={faceMm:20,clearGapsMm:[260,210],decorGapIndex:1,arcVerticalEnvelopeMm:40};
 const r={article:i.article,side:i.side,revision:'synthetic-horizontal-1',arcType:'lowered',infillMode:'none',arcStartOffsetMm:120,referenceWidthMm:1500,referenceRiseMm:200,horizontalStack:s};
 const q=project(i,r);assert.equal(q.status,'reviewOnly');
 assert.deepEqual(q.horizontalReview.levels,[{index:0,bottomMm:0,topMm:20},{index:1,bottomMm:280,topMm:300},{index:2,bottomMm:510,topMm:530}]);
 assert.deepEqual(q.horizontalReview.gaps,[{index:0,fromMm:20,toMm:280,clearMm:260,decorCandidate:false},{index:1,fromMm:300,toMm:510,clearMm:210,decorCandidate:true}]);
 assert.equal(q.horizontalReview.memberCount,6);assert.equal(q.horizontalReview.memberLengthCandidateMm,1450);
 assert.equal(q.horizontalReview.screenOnly,true);assert.equal(q.horizontalReview.clearanceMm,1010);
 assert.equal(project({...i,edgeHeightMm:690},r).reason,'horizontalArcClearanceNeedsReview');
 assert.equal(project({...i,edgeHeightMm:691},r).horizontalReview.clearanceMm,1);
 assert.equal(project(i,{...r,horizontalStack:null}).horizontalReview,null);
 assert.equal(project(i,{...r,arcType:'top'}).reason,'horizontalCombinationNeedsReview');
 assert.equal(project(i,{...r,infillMode:'verticals',termination:'lower'}).reason,'horizontalCombinationNeedsReview');
 for(const patch of [{faceMm:0},{clearGapsMm:[0,210]},{clearGapsMm:[]},{clearGapsMm:[260,'210']},{decorGapIndex:2},{arcVerticalEnvelopeMm:null},{unknown:true}])assert.equal(project(i,{...r,horizontalStack:{...s,...patch}}).reason,'horizontalRuleNeedsReview');
 let cases=0,accepted=0;
 for(const article of ['Арт.18','Арт.31'])for(const side of ['gate','wicket'])for(const face of [15,20,30])for(const w of [600,1100,1800,2500])for(const height of [500,690,691,800,1200,1800,2500]){
  const stack={...s,faceMm:face,decorGapIndex:article==='Арт.18'?1:0};
  const v=project({article,side,outerWidthMm:w,innerWidthMm:w-50,edgeHeightMm:height},{...r,article,side,horizontalStack:stack});
  const total=3*face+470,clearance=height-120-40-total,valid=clearance>0;
  assert.equal(v.status,valid?'reviewOnly':'needsVerification');
  for(const key of ['canPurchase','canQuote','canIssue','canReleaseProduction'])assert.equal(v[key],false);
  if(valid){accepted++;const h=v.horizontalReview;
   assert.equal(h.levels[2].topMm,total);assert.equal(h.clearanceMm,clearance);
   assert.equal(h.memberCount,side==='gate'?6:3);assert.equal(h.memberLengthCandidateMm,w-50);
   assert.equal(h.gaps.find(g=>g.decorCandidate).index,stack.decorGapIndex);
   assert.equal(h.screenOnly,true);assert.deepEqual(v.blankGroups,[]);
  }
  cases++;
 }
 return {cases,accepted,blocked:cases-accepted};
}
console.log('Horizontal stack review:',runHorizontalStackTests(projectForgedArcInfillLayout,assert));


// Centred decorative band, synthetic rules only.
function runCenteredPatternTests(project,assert){
 const base={article:'Арт.6',side:'gate',ruleRevision:'synthetic-centre-1',bottomInnerMm:20,hingeTopInnerMm:1580,clearGapMm:220,lowerFaceMm:20,upperFaceMm:20};
 const q=project(base);assert.equal(q.status,'reviewOnly');assert.equal(q.centreMm,800);assert.deepEqual(q.band,{fromMm:690,toMm:910,clearGapMm:220,lower:{bottomMm:670,topMm:690},upper:{bottomMm:910,topMm:930}});
 assert.equal(project({...base,hingeTopInnerMm:1581}).centreMm,800.5);
 assert.equal(project({...base,hingeTopInnerMm:280}).reason,'patternClearanceNeedsReview');
 assert.equal(project({...base,hingeTopInnerMm:282}).status,'reviewOnly');
 assert.equal(project({...base,hingeTopInnerMm:null}).reason,'patternSurfacesNeedReview');
 assert.equal(project({...base,clearGapMm:0}).reason,'patternSurfacesNeedReview');
 assert.throws(()=>project({...base,side:'other'}));
 let count=0,accepted=0;
 for(const article of ['Арт.6','Арт.18'])for(const side of ['gate','wicket'])for(const height of [200,260,261,262,600,1000,1300,1700,2200,2700,3001])for(const face of [15,20,30])for(const gap of [180,220,280]){
  const i={...base,article,side,bottomInnerMm:face,hingeTopInnerMm:height-face,lowerFaceMm:face,upperFaceMm:face,clearGapMm:gap};
  const v=project(i),valid=height>gap+4*face;
  assert.equal(v.status,valid?'reviewOnly':'needsVerification');
  for(const k of ['canPurchase','canQuote','canIssue','canReleaseProduction'])assert.equal(v[k],false);
  if(valid){accepted++;assert.equal(v.centreMm,height/2);assert.equal(v.band.toMm-v.band.fromMm,gap);assert.equal(v.band.fromMm-i.bottomInnerMm,i.hingeTopInnerMm-v.band.toMm);assert.equal(v.band.lower.topMm-v.band.lower.bottomMm,face);assert.equal(v.band.upper.topMm-v.band.upper.bottomMm,face);}
  count++;
 }
 return {cases:count,accepted,blocked:count-accepted};
}
const {projectCenteredPatternBand}=await import('./kd-private-pricing.mjs');
console.log('Centred pattern band review:',runCenteredPatternTests(projectCenteredPatternBand,assert));


// Same draft and geometry source, three independent panels, no inferred symmetry.
{
 const {projectCenteredPatternDraft:project,calculateForgedDraftScenario:cost,centeredPatternConstructionKey:key}=await import('./kd-private-pricing.mjs');
 let count=0;
 const dim={gateWidthMm:3300,gateHeightMm:1700,wicketWidthMm:900,wicketHeightMm:1600};
 for(const article of ['Арт.6','Арт.18'])for(const product of ['set','gate','wicket'])for(const finished of product==='set'?[true,false]:[false]){
  const draft={article,dimensions:{...dim},options:{installation:false,posts:false},patternPosition:'center-v1',...(finished?{}:{fill:'open',forgedFrame:{version:1,product,hardware:{},paint:false}})};
  const keys=product==='set'?Object.keys(dim):Object.keys(dim).filter(k=>k.startsWith(product));
  const dimensions=Object.fromEntries(keys.map(k=>[k,dim[k]]));
  const ids=product==='set'?['gateLeft','gateRight','wicket']:product==='gate'?['gateLeft','gateRight']:['wicket'];
  const panels=Object.fromEntries(ids.map((id,i)=>[id,{bottomInnerMm:25,hingeTopInnerMm:(id==='wicket'?1500:1600)-i*11,lowerFaceMm:20,upperFaceMm:30}]));
  const e={version:1,article,product,dimensions,sourceRevision:'synthetic-source',ruleRevision:'synthetic-rule',clearGapMm:220,panels,constructionKey:key(draft)};
  const before=JSON.stringify([draft,e]),q=project(draft,e);
  assert.equal(q.status,'reviewOnly');assert.deepEqual(q.panels.map(p=>p.id),ids);
  for(const p of q.panels){
   const source=panels[p.id];assert.equal(p.centreMm,(source.bottomInnerMm+source.hingeTopInnerMm)/2);
   assert.equal(p.band.toMm-p.band.fromMm,e.clearGapMm);assert.equal(p.band.lower.topMm,p.band.fromMm);assert.equal(p.band.upper.bottomMm,p.band.toMm);
  }
  assert.equal(JSON.stringify([draft,e]),before);
  for(const key of ['canPurchase','canQuote','canIssue','canReleaseProduction'])assert.equal(q[key],false);
  assert.equal(project(draft).reason,'patternPanelEvidenceMissing');
  assert.equal(project(draft,{...e,constructionKey:undefined}).reason,'patternEvidenceMismatch');
  assert.equal(project({...draft,options:{...draft.options,posts:true}},e).reason,'patternEvidenceMismatch');
  assert.equal(project({...draft,options:{...draft.options,installation:true}},e).reason,'patternEvidenceMismatch');
  if(finished)assert.equal(project({...draft,hardwareSpec:'standard'},e).reason,'patternEvidenceMismatch');
  else{
   const hinge=product==='wicket'?'wicketHinges':'gateHinges';
   assert.equal(project({...draft,forgedFrame:{...draft.forgedFrame,hardware:{[hinge]:'installed'}}},e).reason,'patternEvidenceMismatch');
   if(product==='set'){const other={...draft};delete other.forgedFrame;delete other.fill;assert.equal(project(other,e).reason,'patternEvidenceMismatch');}
  }
  assert.equal(project({...draft,patternPosition:'standard'},e).reason,'centeredPatternNotSelected');
  for(const k of keys)assert.equal(project({...draft,dimensions:{...dim,[k]:dim[k]+1}},e).reason,'patternEvidenceMismatch');
  const missing={...panels};delete missing[ids[0]];
  assert.deepEqual(project(draft,{...e,panels:missing}).panels,[]);
  assert.equal(project(draft,{...e,panels:{...panels,[ids[0]]:{...panels[ids[0]],hingeTopInnerMm:3000}}}).reason,'patternPanelOutsideEnvelope');
  assert.equal(project(draft,{...e,panels:{...panels,[ids[0]]:{...panels[ids[0]],hingeTopInnerMm:100}}}).reason,'patternClearanceNeedsReview');
  assert.throws(()=>project(draft,{...e,panels:{...panels,unknown:panels[ids[0]]}}));
  if(!finished){
   const blocked=cost(null,draft,null,{dimensionBasis:'opening'});
   assert.equal(blocked.reason,'centeredPatternGeometryPending');assert.equal(blocked.directKop,null);assert.equal(blocked.configuration.patternPosition,'center-v1');assert.equal(blocked.canReleaseProduction,false);
  }
  count++;
 }
 assert.equal(count,8);
 console.log('Centered draft geometry: 8 product/article variants, exact dimension binding, individual panel evidence and no standard-cost fallback');
}
