import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {ART_GATE_CATALOG,ART_GATE_STANDARD,FORGED_FRAME_LABEL,FORGED_HARDWARE_LABELS,FORGED_MODE_LABELS} from '../surveyor-app/v2-art-gates.js';
import {recoveryDraft} from '../surveyor-app/v2-basket-input.js';
// Use the existing isolated Node namespace convention for the legacy canopy
// modules imported by basket/order code. No browser or application changes.
globalThis.window={};
const {basketLine,readBasket}=await import('../surveyor-app/v2-basket.js');
const {prepareProposal}=await import('../surveyor-app/v2-proposal-preparation.js');
const {orderDrawingRequirements}=await import('../surveyor-app/v2-order-draft.js');

const root = new URL('../', import.meta.url);
const read = name => readFile(new URL(name, root), 'utf8');

const [pricesJs, engineJs, ...chunks] = await Promise.all([
  read('gate-calc-prices.js'),
  read('gate-calc-engine.js'),
  read('gate-calc-models-chunk1.js'),
  read('gate-calc-models-chunk2.js'),
  read('gate-calc-models-chunk3.js'),
  read('gate-calc-models-chunk4.js'),
]);

const context = { console, Promise };
context.window = context;
context.globalThis = context;
vm.createContext(context);
vm.runInContext(pricesJs, context, { filename: 'gate-calc-prices.js' });
for (let i = 0; i < chunks.length; i += 1) vm.runInContext(chunks[i], context, { filename: `chunk-${i + 1}.js` });
const modelSource = gunzipSync(Buffer.from(context.__GATE_CALC_B64, 'base64')).toString('utf8');
vm.runInContext(modelSource, context, { filename: 'excel-derived-models.js' });
for (const article of ['39','40']) delete context.GATE_CALC_MODELS.models[article];
vm.runInContext(engineJs, context, { filename: 'gate-calc-engine.js' });
if (Object.keys(context.GATE_CALC_MODELS.models).length !== 38) {
  throw new Error(`Ожидалось 38 активных моделей, получено ${Object.keys(context.GATE_CALC_MODELS.models).length}`);
}
for (const article of ['39','40']) {
  if (context.GATE_CALC.hasArticle(article)) throw new Error(`Исключённая модель ${article} доступна в калькуляторе`);
}

const cases = [
  ['6','Стандарт',3.4,1.8,1,1.8,38211.31716666667,18422.558583333335,56600],
  ['6','Ширина ворот 3,8',3.8,1.8,1,1.8,42918.87783333333,18422.558583333335,61300],
  ['6','Высота 2,0',3.4,2,1,2,40026.21591666667,19270.969083333333,59300],
  ['6','Ширина калитки 1,1',3.4,1.8,1.1,1.8,38211.31716666667,18731.115666666665,56900],
  ['6','Все размеры',4,2,1.1,2,45822.22991666667,19579.526166666667,65400],

  ['17С','Стандарт',3.4,1.8,1,1.8,64838.90790277778,25124.758575,90000],
  ['17С','Ширина ворот 3,8',3.8,1.8,1,1.8,71576.04993055556,25124.758575,96700],
  ['17С','Высота 2,0',3.4,2,1,2,67683.97312499999,26216.12740833333,93900],
  ['17С','Ширина калитки 1,1',3.4,1.8,1.1,1.8,64838.90790277778,25429.0638875,90300],
  ['17С','Все размеры',4,2,1.1,2,76301.6705,26520.432720833338,102800],

  ['38','Стандарт',3.4,1.8,1,1.8,55073.3860125,21457.011301893937,76500],
  ['38','Ширина ворот 3,8',3.8,1.8,1,1.8,61094.13647083334,21457.011301893937,82600],
  ['38','Высота 2,0',3.4,2,1,2,58111.66095694444,22720.166401641414,80800],
  ['38','Ширина калитки 1,1',3.4,1.8,1.1,1.8,55073.3860125,21584.092090822072,76700],
  ['38','Все размеры',4,2,1.1,2,65637.41681111112,22844.46142753378,88500],
];

const tolerance = 1e-6;
let failures = 0;
const rows = [];
for (const [article, scenario, gateWidth, gateHeight, wicketWidth, wicketHeight, excelGate, excelWicket, excelTotal] of cases) {
  const actual = context.GATE_CALC.calculateGate({ article, gateWidth, gateHeight, wicketWidth, wicketHeight });
  const gateDiff = actual.gatePrice - excelGate;
  const wicketDiff = actual.wicketPrice - excelWicket;
  const totalDiff = actual.total - excelTotal;
  const ok = Math.abs(gateDiff) <= tolerance && Math.abs(wicketDiff) <= tolerance && totalDiff === 0;
  if (!ok) failures += 1;
  rows.push({ article, scenario, excelTotal, siteTotal: actual.total, diffRub: totalDiff, ok });
}

for (const [article, model] of Object.entries(context.GATE_CALC_MODELS.models)) {
  if (!model.standard) {
    failures += 1;
    console.error(`STANDARD MISSING ${article}: нет контрольных данных Excel`);
    continue;
  }
  const s = model.standard;
  const expected = Number(s.total_round100);
  const actual = context.GATE_CALC.calculateGate({
    article,
    gateWidth: Number(s.gate_width_m),
    gateHeight: Number(s.gate_height_m),
    wicketWidth: Number(s.wicket_width_m),
    wicketHeight: Number(s.wicket_height_m),
  });
  if (!Number.isFinite(expected) || actual.total !== expected) {
    failures += 1;
    console.error(`STANDARD FAIL ${article}: expected ${expected}, got ${actual.total}`);
  }
}

// Cover every available article, not just the three independently checked
// Excel families. These are arithmetic/contract invariants, not independent
// estimates for nonstandard dimensions or manufacturing approval.
let matrixChecks = 0;
const variants = [
  ['standard', {}],
  ['gate-width', { gateWidth: 3.8 }],
  ['gate-height', { gateHeight: 2 }],
  ['wicket-height', { wicketHeight: 2 }],
  ['height', { gateHeight: 2, wicketHeight: 2 }],
  ['wicket-width', { wicketWidth: 1.1 }],
  ['combined', { gateWidth: 4, gateHeight: 2, wicketWidth: 1.1, wicketHeight: 2 }],
];
for (const [article, model] of Object.entries(context.GATE_CALC_MODELS.models)) {
  const s = model.standard;
  if (!s) continue;
  const standard = {
    gateWidth: Number(s.gate_width_m), gateHeight: Number(s.gate_height_m),
    wicketWidth: Number(s.wicket_width_m), wicketHeight: Number(s.wicket_height_m),
  };
  for (const [scenario, patch] of variants) {
    matrixChecks++;
    try {
      const input = { article, ...standard, ...patch };
      const a = context.GATE_CALC.calculateGate(input);
      const b = context.GATE_CALC.calculateGate({ ...input, article: 'Арт.' + article });
      const sum = a.gatePrice + a.wicketPrice;
      // Independent positive-price rounding rule (nearest 100 rubles).
      const rounded = Math.floor(sum / 100 + 0.5) * 100;
      if (!(Number.isFinite(a.gatePrice) && a.gatePrice > 0 &&
            Number.isFinite(a.wicketPrice) && a.wicketPrice > 0 &&
            a.totalRaw === sum && a.total === rounded && a.article === article &&
            a.gatePrice === b.gatePrice && a.wicketPrice === b.wicketPrice && a.total === b.total)) {
        throw new Error('inconsistent prices, rounding or article alias');
      }
    } catch (error) {
      failures++;
      console.error('MATRIX FAIL', article, scenario, error.message);
    }
  }
  for (const field of Object.keys(standard)) {
    for (const invalid of [0, -1, NaN, Infinity]) {
      matrixChecks++;
      let rejected = false;
      try { context.GATE_CALC.calculateGate({ article, ...standard, [field]: invalid }); }
      catch { rejected = true; }
      if (!rejected) {
        failures++;
        console.error('INVALID SIZE ACCEPTED', article, field, invalid);
      }
    }
  }
}
console.log('Catalog matrix: ' + matrixChecks + ' scenarios across ' + Object.keys(context.GATE_CALC_MODELS.models).length + ' models; invariants, not new independent Excel price references.');

// The forged frame category shares the exact active article catalogue, but
// it does NOT inherit a finished gate price or an approved drawing.
const catalogueKeys=ART_GATE_CATALOG.map(r=>r.article.replace(/^Арт\./u,'')).sort();
assert.deepEqual(catalogueKeys,Object.keys(context.GATE_CALC_MODELS.models).sort(),'Active editor catalogue differs from calculation catalogue');
let frameChecks=0;
const owner={id:'training-owner',role:'owner'};
for(const entry of ART_GATE_CATALOG){
 for(const product of ['set','gate','wicket'])for(const paint of [false,true])for(const fill of ['open','sheet'])for(const hardwareMode of ['none','loose','installed']){
  frameChecks++;
  try{
   const hardware=Object.fromEntries(Object.keys(FORGED_HARDWARE_LABELS).map(k=>[k,
    product==='gate'&&['wicketHinges','lock'].includes(k)||product==='wicket'&&['gateHinges','closures'].includes(k)?'none':hardwareMode]));
   // Alternate standard and nonstandard dimensions without fabricating a
   // price/material reference for the forged ornament.
   const dimensions=fill==='open'?{...ART_GATE_STANDARD}:{gateWidthMm:3800,gateHeightMm:2000,wicketWidthMm:1100,wicketHeightMm:2000};
   const input={article:entry.article,dimensions,options:{posts:false,installation:false},fill,forgedFrame:{version:1,product,paint,hardware}};
   const line=basketLine('artGates',input),item={id:'frame',kind:'artGates',draft:line.draft};
   assert.equal(line.referenceRub,null);
   assert.equal(line.priceStatus,'unconfirmed');
   assert.deepEqual(line.draft.forgedFrame,input.forgedFrame);
   assert.deepEqual(recoveryDraft('artGates',line.draft),line.draft);
   assert.deepEqual(readBasket([item]),[item]);
   const proposal=prepareProposal([item]),p=proposal.lines[0];
   assert.equal(p.title,FORGED_FRAME_LABEL);
   assert.equal(p.imageName,entry.images[0]);
   assert.equal(p.priceRub,null);
   assert.equal(proposal.totalRub,null);
   assert.equal(proposal.canIssue,false);
   const detail=new Map(p.details);
   assert.equal(detail.get('Артикул'),entry.article);
   assert.equal(detail.has('Ворота'),product!=='wicket');
   assert.equal(detail.has('Калитка'),product!=='gate');
   for(const [key,mode] of Object.entries(hardware))assert.equal(detail.get(FORGED_HARDWARE_LABELS[key]),FORGED_MODE_LABELS[mode]);
   const order={id:'frame-matrix',version:1,configurationRevision:1,contractStatus:'draft',productionStatus:'blocked',canIssueContract:false,canReleaseProduction:false,source:{items:[item]}};
   const requirement=orderDrawingRequirements(order,owner).rows[0];
   assert.equal(requirement.category,'artFrames');
   assert.equal(requirement.article,entry.article);
   assert.equal(requirement.variant,product);
   assert.equal(requirement.source,'articleDrawing');
   assert.equal(requirement.drawingRevision,null);
   assert.equal(requirement.status,'drawingMissing');
   assert.equal(requirement.canReleaseProduction,false);
   assert.deepEqual(requirement.work.operations.map(x=>x.operation),['fabrication',...(paint?['painting']:[]),...(fill==='sheet'?['sheathing']:[])]);
   assert.ok(requirement.work.operations.every(x=>x.amountKop===null&&x.tariffRevision===null&&x.assigneeId===null));
   assert.equal(requirement.materials.canPurchase,false);
   assert.equal(requirement.materials.complete,false);
   assert.equal(requirement.materials.rows.length,0);
   assert.equal(requirement.materials.sheets.length,fill==='sheet'?1:0);
   if(fill==='sheet')assert.equal(requirement.materials.sheets[0].quantity,null);
   const finished=basketLine('artGates',{article:entry.article,dimensions,options:input.options});
   assert.equal(Object.hasOwn(finished.draft,'forgedFrame'),false);
  }catch(error){
   failures++;
   console.error('FORGED FRAME MATRIX FAIL',entry.article,product,paint,fill,hardwareMode,error.message);
  }
 }
}
console.log('Forged frame matrix: '+frameChecks+' scenarios across '+ART_GATE_CATALOG.length+' articles; category/options/source invariants, not approved fabrication prices.');


 // Exercise the same field across draft recovery, order drawing and proposal.
 {
 const {normalizePatternPosition,artGatePricingBasis}=await import('../surveyor-app/v2-art-gates.js');
 const {artGateDimensionModel}=await import('../surveyor-app/v2-art-dimensions.js');
 for(const article of ['Арт.6','Арт.18'])for(const product of ['finished','set','gate','wicket']){
  const base={article,dimensions:{...ART_GATE_STANDARD},options:{posts:false,installation:false},...(product==='finished'?{}:{fill:'open',forgedFrame:{version:1,product,paint:false,hardware:{}}})};
  const old=basketLine('artGates',base).draft;
  assert.deepEqual(basketLine('artGates',{...base,patternPosition:'standard'}).draft,old);
  const line=basketLine('artGates',{...base,patternPosition:'center-v1'});
  assert.equal(line.draft.patternPosition,'center-v1');assert.ok(line.summary.includes('узор по центру'));
  assert.equal(artGatePricingBasis(line.draft),null);
  const item={id:'center-pattern',kind:'artGates',draft:line.draft};
  assert.deepEqual(recoveryDraft('artGates',line.draft),line.draft);
  assert.deepEqual(readBasket([item]),[item]);
  const m=artGateDimensionModel(line.draft);
  assert.equal(m.patternPosition,'center-v1');assert.equal(m.canReleaseProduction,false);
  assert.equal(m.envelopes.length,product==='gate'||product==='wicket'?1:2);
  const proposal=prepareProposal([item]);assert.ok(new Map(proposal.lines[0].details).has('Расположение узора'));assert.equal(proposal.canIssue,false);
  const order={id:'center-pattern-order',version:1,configurationRevision:1,contractStatus:'draft',productionStatus:'blocked',canIssueContract:false,canReleaseProduction:false,source:{items:[item]}};
  const requirement=orderDrawingRequirements(order,owner).rows[0];assert.equal(requirement.patternPosition,'center-v1');assert.equal(requirement.canReleaseProduction,false);
  assert.equal(requirement.materials.canPurchase,false);
 }
 for(const article of ART_GATE_CATALOG.map(x=>x.article).filter(a=>!['Арт.6','Арт.18'].includes(a)))assert.throws(()=>normalizePatternPosition(article,'center-v1'));
 for(const value of [null,true,'center','bogus',{}])assert.throws(()=>normalizePatternPosition('Арт.6',value));
 // Approved finished Art.6: price parity, exact variant binding, no release.
 const {makeArtReferenceEstimate,requestEstimate,validateEstimateReply,createArtGateQuoteProvider}=await import('../surveyor-app/v2-estimate-quote.js');
 const kit={article:'Арт.6',dimensions:{...ART_GATE_STANDARD},options:{posts:false,installation:false},fill:'sheet',sheetSpec:{material:'profileSheet',profile:'С10',thicknessMm:0.5},paintSpec:{mode:'lacquer'},hardwareSpec:'standard'};
 for(const patch of [{},{gateWidthMm:3800},{wicketWidthMm:1100}]){
  const standard=basketLine('artGates',{...kit,dimensions:{...kit.dimensions,...patch}}).draft;
  const centered=basketLine('artGates',{...standard,patternPosition:'center-v1'}).draft;
  const row=draft=>({id:'art6-price',kind:'artGates',draft});
  const provider=async input=>makeArtReferenceEstimate(input);
  const old=await requestEstimate([row(standard)],provider,{referenceOnly:true});
  const next=await requestEstimate([row(centered)],provider,{referenceOnly:true});
  assert.equal(next.calculatedCount,1);assert.equal(next.lines[0].priceRub,old.lines[0].priceRub);
  assert.equal(next.lines[0].pricingBasis.patternPosition,'center-v1');
  assert.equal(next.canIssue,false);assert.equal(next.canReleaseProduction,false);
  const {article,dimensions,options}=centered;
  const editor=await createArtGateQuoteProvider(provider,{referenceOnly:true})({article,...dimensions,...options},centered);
  assert.equal(editor.quote.prices.total,next.lines[0].priceRub);
  const wrong=makeArtReferenceEstimate({items:[row(standard)]});
  assert.throws(()=>validateEstimateReply([row(centered)],wrong,{referenceOnly:true}));
  assert.equal(artGateDimensionModel(centered).canReleaseProduction,false);
  const order={id:'center-price-order',version:1,configurationRevision:1,contractStatus:'draft',productionStatus:'blocked',canIssueContract:false,canReleaseProduction:false,source:{items:[row(centered)]}};
  assert.equal(orderDrawingRequirements(order,owner).rows[0].materials.canPurchase,false);
  assert.equal(prepareProposal([row(centered)]).canIssue,false);
 }
 for(const change of [{article:'Арт.18'},{fill:'open'},{hardwareSpec:null},{patternPosition:'bogus'}]){
  assert.equal(artGatePricingBasis({...kit,patternPosition:'center-v1',...change}),null);
 }
 console.log('Centered ornament configuration: recovery, basket, drawing, proposal, legacy identity, Art.6 Excel parity and release locks');
 }

const correctedRegressions = [
  ['9-3','Ворота 3,8; калитка 0,9',3.8,1.8,0.9,1.8,109400],
];
for (const [article, scenario, gateWidth, gateHeight, wicketWidth, wicketHeight, expectedTotal] of correctedRegressions) {
  const actual = context.GATE_CALC.calculateGate({article, gateWidth, gateHeight, wicketWidth, wicketHeight});
  const ok = actual.total === expectedTotal;
  if (!ok) failures += 1;
  rows.push({article, scenario, excelTotal: expectedTotal, siteTotal: actual.total, diffRub: actual.total - expectedTotal, ok});
}

// Even if stale/manual catalog data contains another number, it must never affect Excel-derived formulas.
context.PRICE_DATA = {catalog:[{art:'Арт.6',price:999999}]};
const protectedStandard = context.GATE_CALC.calculateGate({article:'Арт.6',gateWidth:3.4,gateHeight:1.8,wicketWidth:1,wicketHeight:1.8});
const protectedCustom = context.GATE_CALC.calculateGate({article:'Арт.6',gateWidth:3.8,gateHeight:1.8,wicketWidth:1,wicketHeight:1.8});
const standardInfo = context.GATE_CALC.standardForArticle('Арт.6');
if (protectedStandard.total !== 56600 || protectedCustom.total !== 61300 || standardInfo?.price !== 56600) {
  failures += 1;
  console.error(`EXCEL SOURCE FAIL: expected 56600 / 61300 / 56600, got ${protectedStandard.total} / ${protectedCustom.total} / ${standardInfo?.price}`);
}

console.table(rows);
console.log(`Control cases: ${cases.length + correctedRegressions.length}; failures: ${failures}`);
console.log(`Imported article models: ${Object.keys(context.GATE_CALC_MODELS.models).length}`);
if (failures) process.exit(1);
