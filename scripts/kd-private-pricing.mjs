// Private-runtime preparation only. Not a deployed endpoint, not auth.
// The caller is responsible for authorization, approved tariff storage and revision lookup.
// This module contains no real rates and must not receive them in a browser.
import {ART_GATE_CATALOG,artGateRequest,normalizeForgedFrame,normalizeForgedHardware,normalizeArtGatePaint,normalizePatternPosition} from '../surveyor-app/v2-art-gates.js';
import {purchaseScenarioCost,capacityCostScenario} from '../surveyor-app/v2-scenario-pricing.js';
import {normalizeSheetSpec,reviewedProfileSheetRows,finishedGateSheetPurchases,FINISHED_GATE_SHEET_POLICY} from '../surveyor-app/v2-sheet-spec.js';
import {packStock} from '../surveyor-app/simple-gate-engine.js';
import {swingFramePlan} from '../surveyor-app/v2-swing-frame.js';
import {makeSwingQuote} from '../surveyor-app/simple-gate-quote.js';
import {picketSiteQuote} from '../surveyor-app/v2-picket-quote.js';
export function fullSwingPricingInput(draft){
 const p=swingFramePlan(draft);
 if(p.errors.length)throw Error(p.errors.join(' '));
 const d=p.configuration;
 if(!p.quoteInput||d.product!=='set'||!p.workbookGeometry)throw Error('Отдельное изделие или другая диагональ: тарифная модель не утверждена');
 if(!d.hinges||!d.lock||!d.bolts)throw Error('Excel включает полный комплект фурнитуры: выберите петли, замок и засовы либо дождитесь отдельного расчёта');
 if(d.posts)throw Error('Для комплекта выберите столбы только в разделе услуг');
 if(p.rearNeedsJoin)throw Error('Требуется согласовать стыковку задней закрывашки');
 return p.quoteInput;
}
function revision(bundle,kind){
 if(!bundle||bundle.kind!==kind||bundle.approved!==true||typeof bundle.revision!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(bundle.revision)||!bundle.rates)throw Error('Нет утверждённого набора тарифов');
 return bundle.revision;
}
// Only the customer price crosses the adapter. The private rate bundle must be
// selected server-side, not submitted in an estimate request by a client.
export function calculatePrivateSwing(draft,bundle){
 const rev=revision(bundle,'frames'),input=fullSwingPricingInput(draft);
 const {customer}=makeSwingQuote(input,bundle.rates,{role:'surveyor',revision:rev});
 return {kind:'frames',status:'calculated',quote:customer,deliveryPending:true,canIssue:false,canReleaseProduction:false};
}
export function calculatePrivatePickets(draft,bundle){
 const rev=revision(bundle,'pickets');
 if(draft?.version!==2||!draft.sides||Array.isArray(draft.sides))throw Error('Требуется нормализованный черновик сторон');
 const q=picketSiteQuote(draft.sides,draft.corners||{},bundle.rates);
 // The existing formula does not price opening supports or opening hardware.
 // Do not misrepresent a partial fence as the full product price.
 if(q.quantities.openingPosts>0)throw Error('Опоры проёмов и проёмы требуют отдельного согласования');
 if(!Number.isSafeInteger(q.costs.total)||q.costs.total<=0)throw Error('Некорректная цена');
 return {kind:'pickets',status:'calculated',quote:{version:1,kind:'picketSite',tariffRevision:rev,total:q.costs.total},deliveryPending:true,canIssue:false,canReleaseProduction:false};
}


// Private source-card projection for both future forged-frame and complete-gate
// variants. No embedded business BOMs, tariffs, prices or wage defaults.
// Card lengths are blanks, not finished-surface dimensions. 3.5 mm is the
// forged transfer policy, not the simple-frame kerf. Reuse shared FFD packing.


// Standard forged hardware policy from transfer v1. Only quantitative and
// operation rules; actual rates are always looked up in the same private book.
function forgedHardwareParts(selection,quantity){
 const materials=[],operations=[];
 const rules=[
  ['gateHinges','forged-gate-hinge','Петли ворот',4,'forged-install-gate-hinges'],
  ['wicketHinges','forged-wicket-hinge','Петли калитки',2,'forged-install-wicket-hinges'],
  ['lock','forged-lock-set','Замок с ручками',1,'forged-install-lock'],
  ['closures','forged-closure-kit','Материалы закрывашек, включая трубу 40×20',1,'forged-install-closures']
 ];
 for(const [key,code,label,count,job] of rules){
  const mode=selection[key];if(mode==='none')continue;
  const n=count*quantity;
  materials.push({key:code,label,unit:'шт.',used:n,buy:n,referenceOnly:false});
  if(mode==='installed'||key==='closures'){
   operations.push({code:mode==='loose'?'forged-make-closures':job,group:'wages',unit:'job',quantity});
   // Explicit extra operation consumables, not an automatic wage percentage.
   operations.push({code:'forged-hardware-consumables-'+key+'-'+mode,group:'materials',unit:'job',quantity});
  }
 }
 return {materials,operations};
}

export function projectForgedCoreMaterials(card,request={}){return projectForgedCoreMaterialsWithKerf(card,request,3.5)}
function projectForgedCoreMaterialsWithKerf(card,request,kerf){
 const {product='set',quantity=1,hardware={}}=request;
 const code=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(v);
 const label=v=>typeof v==='string'&&v.trim().length>0&&v.length<=160;
 const positive=(v,max)=>Number.isSafeInteger(v)&&v>0&&v<=max;
 if(!card||card.version!==1||card.status!=='draft'||!code(card.revision)||!/^Арт\.[0-9]+(?:-[0-9]+|[А-ЯA-Z])?$/u.test(card.article)||!['standardReference','approximateVerticals'].includes(card.geometryStatus))throw Error('Нет проверяемой версии карточки');
 if(!['set','gate','wicket'].includes(product)||!positive(quantity,100)||Object.keys(request).some(k=>!['product','quantity','hardware'].includes(k)))throw Error('Проверьте изделие и количество; дополнительные операции пока не подключены');
 const selection=normalizeForgedHardware(product,hardware);
 const dimensions=Object.fromEntries(['leafMm','wicketMm','heightMm'].map(k=>[k,card.dimensions?.[k]]));
 if(!Object.values(dimensions).every(v=>positive(v,6000)))throw Error('Проверьте размеры заготовок');
 const groups=new Map(),decor=new Map(),selected=product==='set'?['gate','wicket']:[product];
 let forgeMm=0,pieceCount=0;
 for(const kind of selected){
  const part=card[kind];
  if(!part||!Array.isArray(part.parts)||!part.parts.length||part.parts.length>500||!Array.isArray(part.decor)||part.decor.length>500||!Number.isSafeInteger(part.forgeMm)||part.forgeMm<0)throw Error('Неполная спецификация');
  let forgeStockMm=0;
  for(const row of part.parts){
   if(!row||!code(row.code)||!label(row.label)||!positive(row.lengthMm,5996)||!positive(row.count,500))throw Error('Некорректная заготовка');
   const n=row.count*quantity;pieceCount+=n;
   if(pieceCount>20000)throw Error('Партия превышает предел предварительного раскроя');
   const group=groups.get(row.code)??{label:row.label,pieces:[]};
   if(group.label!==row.label)throw Error('Конфликт идентификатора материала');
   for(let i=0;i<n;i++)group.pieces.push(row.lengthMm);
   groups.set(row.code,group);
   if(row.code==='tube-15x15x1_5')forgeStockMm+=row.lengthMm*row.count;
  }
  if(part.forgeMm>forgeStockMm)throw Error('Метраж ковки превышает заготовки');
  forgeMm+=part.forgeMm*quantity;
  for(const row of part.decor){
   if(!row||!code(row.code)||!label(row.label)||!positive(row.count,10000))throw Error('Некорректный покупной элемент');
   const old=decor.get(row.code)??{label:row.label,count:0};
   if(old.label!==row.label)throw Error('Конфликт идентификатора декора');
   decor.set(row.code,{label:old.label,count:old.count+row.count*quantity});
  }
 }
 const installed=[selection.gateHinges,selection.wicketHinges].filter(mode=>mode==='installed').length;
 if(installed){
  if(dimensions.leafMm!==1665||dimensions.wicketMm!==940||dimensions.heightMm!==1800)throw Error('Ответные профили нестандартного изделия не согласованы');
  const g=groups.get('tube-40x25x2');if(!g)throw Error('Нет основного профиля для ответных частей');
  const n=installed*2*quantity;if(pieceCount+n>20000)throw Error('Партия превышает предел предварительного раскроя');
  for(let i=0;i<n;i++)g.pieces.push(dimensions.heightMm);
 }
 const rows=[],cuts=[];
 for(const [key,g] of groups){
  if(decor.has(key))throw Error('Один код для разных единиц');
  const packed=packStock(g.pieces.map(v=>v+kerf));
  const blankMm=g.pieces.reduce((n,v)=>n+v,0),kerfMm=g.pieces.length*kerf;
  rows.push({key,label:g.label,unit:'м',used:blankMm/1000,buy:packed.purchaseMm/1000,referenceOnly:false});
  cuts.push({key,stockCount:packed.count,blankMm,kerfMm,remainderMm:packed.purchaseMm-blankMm-kerfMm,bins:packed.bins.map(b=>({parts:b.parts.map(v=>v-kerf),remainingMm:6000-b.used}))});
 }
 for(const [key,d] of decor)rows.push({key,label:d.label,unit:'шт.',used:d.count,buy:d.count,referenceOnly:false});
 const extras=forgedHardwareParts(selection,quantity),keys=new Set(rows.map(r=>r.key));
 for(const row of extras.materials){if(keys.has(row.key))throw Error('Фурнитура уже присутствует в базовой спецификации');keys.add(row.key);rows.push(row)}
 return {version:1,kind:'artGate',status:'scenario',article:card.article,cardRevision:card.revision,geometryStatus:card.geometryStatus,product,quantity,dimensions,forgeMm,rows,cuts,hardware:selection,hardwareOperations:extras.operations,canQuote:false,canIssue:false,canReleaseProduction:false};
}


// Private source index. Legacy quantities are references, never a quote or cut list.
export function projectForgedImportedArticle(transfer,request={}){return projectForgedImportedArticleWithKerf(transfer,request,3.5)}
function projectForgedImportedArticleWithKerf(transfer,request,kerf){
 const {article,product='set',quantity=1,hardware={}}=request;
 if(!transfer||transfer.schema!=='kd-forged-private-transfer-v2'||transfer.status!=='privateDraft'||!Array.isArray(transfer.articles)||!['set','gate','wicket'].includes(product)||!Number.isSafeInteger(quantity)||quantity<1||quantity>100||Object.keys(request).some(k=>!['article','product','quantity','hardware'].includes(k)))throw Error('Проверьте источник и параметры');
 const expected=new Set(ART_GATE_CATALOG.map(a=>a.article));
 const index=new Map();
 for(const card of transfer.articles){
  if(!card||!expected.has(card.article)||index.has(card.article)||!['draft','needsVerification'].includes(card.status))throw Error('Несовпадение базы артикулов');
  index.set(card.article,card);
 }
 if(index.size!==expected.size||!index.has(article))throw Error('Неполная база артикулов');
 const card=index.get(article);
 const selection=normalizeForgedHardware(product,hardware);
 if(card.status==='draft')return projectForgedCoreMaterialsWithKerf(card,{product,quantity,hardware:selection},kerf);
 if(card.version!==1||card.geometryStatus!=='legacyWorkbookReference'||typeof card.revision!=='string'||!/^[a-zA-Z0-9_А-Я-]{1,100}$/u.test(card.revision))throw Error('Неизвестный источник исходной карточки');
 const selected=product==='set'?['gate','wicket']:[product],groups=new Map(),unresolved=[];
 for(const side of selected){
  const ref=card[side+'Reference'];
  if(!ref||!Array.isArray(ref.materialCandidates)||ref.materialCandidates.length>500)throw Error('Нет исходных данных изделия');
  const seen=new Set();
  for(const row of ref.materialCandidates){
   if(!row||typeof row.candidateMaterialCode!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(row.candidateMaterialCode)||!['metre','piece'].includes(row.unit)||!Array.isArray(row.flags)||!row.flags.every(f=>typeof f==='string'&&/^[a-zA-Z]{1,80}$/.test(f)))throw Error('Некорректная исходная строка');
   const key=row.candidateMaterialCode+'-'+row.unit;
   if(seen.has(key))throw Error('Дублирование исходной строки');
   seen.add(key);
   const v=row.legacyQuantity;
   if(!Number.isFinite(v)||v<0||row.unit==='piece'&&!Number.isSafeInteger(v)||v*quantity>100000000){unresolved.push({side,key,reason:'invalidOrFractionalQuantity'});continue}
   if(v===0)continue;
   const g=groups.get(key)??{key,label:row.candidateMaterialCode+' · исходная ведомость',unit:row.unit==='metre'?'м':'шт.',used:0,buy:null,referenceOnly:true};
   g.used+=v*quantity;groups.set(key,g);
   if(row.flags.length)unresolved.push({side,key,reason:'sourceRequiresVerification'});
  }
 }
 return {version:1,kind:'artGate',status:'legacyReference',article,cardRevision:card.revision,geometryStatus:card.geometryStatus,product,quantity,hardware:selection,rows:[...groups.values()],unresolved,forgeMm:null,cuts:null,canQuote:false,canIssue:false,canReleaseProduction:false};
}


// Group exact legacy outer-profile signatures and propose standard main members.
// This is a review projection only: never a cutting card or pricing input.
// The five private transfer anchors must reproduce their existing main members.
export function reviewForgedMainCandidates(transfer){
 if(transfer?.schema!=='kd-forged-private-transfer-v2'||transfer.status!=='privateDraft'||!Array.isArray(transfer.articles)||transfer.articles.length!==ART_GATE_CATALOG.length)throw Error('Неполная база');
 const index=new Map(transfer.articles.map(c=>[c.article,c]));
 if(index.size!==ART_GATE_CATALOG.length||ART_GATE_CATALOG.some(c=>!index.has(c.article)))throw Error('Несовпадение базы артикулов');
 // This review algorithm is calibrated to these five specific standard source cards.
 // A different draft or geometry requires a new review calibration, not silent substitution.
 const anchorIds=new Set(['Арт.6','Арт.18','Арт.31','Арт.15','Арт.14']);
 for(const c of transfer.articles){
  if(c.status!==(anchorIds.has(c.article)?'draft':'needsVerification'))throw Error('Изменился состав эталонных карточек');
  if(anchorIds.has(c.article)&&(c.dimensions?.leafMm!==1665||c.dimensions?.wicketMm!==940||c.dimensions?.heightMm!==1800))throw Error('Изменилась геометрия эталона');
 }
 const a=index.get('Арт.6'),b=index.get('Арт.18'),d=a.dimensions;
 const code='tube-40x25x2',vertical='tube-40x40x2';
 const read=(c,side)=>{const s=c.status==='draft'?c.legacyComparison?.[side]:c[side+'Reference'];if(!Array.isArray(s?.rows))throw Error('Нет исходных строк');return s.rows.filter(r=>r.classification==='coreCandidate'&&r.candidateMaterialCode===code)};
 const get=(rows,label)=>{const matches=rows.filter(r=>r.sourceLabel===label);if(matches.length>1)throw Error('Повтор исходной строки');return matches[0]};
 const main=(parts)=>parts.filter(p=>[code,vertical].includes(p.code)).map(({code,lengthMm,count})=>({code,lengthMm,count})).sort((x,y)=>x.code.localeCompare(y.code)||x.lengthMm-y.lengthMm||x.count-y.count);
 const same=(x,y)=>JSON.stringify(main(x))===JSON.stringify(main(y));
 const h=(side)=>side==='gate'?a.gate.parts.find(p=>p.code===code&&p.count===8):a.wicket.parts.find(p=>p.code===code&&p.count===4);
 const arc=(side)=>side==='gate'?b.gate.parts.find(p=>p.code===code&&p.lengthMm===d.leafMm+500):b.wicket.parts.find(p=>p.code===code&&p.lengthMm===d.wicketMm+500);
 const uprights={gate:a.gate.parts.filter(p=>p.code===code&&[d.heightMm,1960].includes(p.lengthMm)),wicket:a.wicket.parts.filter(p=>p.code===vertical)};
 function derive(c,side){
  const rows=read(c,side),height=get(rows,'Проф. Труба 40*25 высота'),width=get(rows,side==='gate'?'ширина ворот':'ширина калитки'),curve=get(rows,side==='gate'?'дуга ворот':'дуга калитки'),centre=get(rows,'вертикальная');
  const issues=[],candidate=[];
  if(height?.lengthOrMultiplier!==1.8||width?.lengthOrMultiplier!==(side==='gate'?3.4:1))return {candidate,issues:['nonstandardOrUnknownSourceDimensions'],sourceRows:rows.map(r=>r.row)};
  const add=(p,count)=>{if(!p)throw Error('Нет эталонной детали');if(!Number.isSafeInteger(count)||count<0||count>500){issues.push('fractionalMemberCount');return}if(count)candidate.push({code:p.code,lengthMm:p.lengthMm,count})};
  for(const p of uprights[side])add(p,p.count);
  add(h(side),width.quantity*(side==='gate'?2:1));
  if(curve)add(arc(side),curve.quantity*(side==='gate'?2:1));
  if(side==='gate'&&Number.isSafeInteger(width.quantity*2)&&width.quantity*2%2)issues.push('oddGateHorizontalCount');
  if(rows.some(r=>!r.sourceLabel))issues.push('unlabelledAdditionalMembers');
  // Historical vertical counts may include receivers or other members.
  if(height.quantity!==4||centre&&centre.lengthOrMultiplier!==1.96)issues.push('legacyUprightsNeedAllocation');
  if(curve?.quantity>0)issues.push('confirmActualTopContour');
  return {candidate:main(candidate),issues,sourceRows:rows.map(r=>r.row)};
 }
 const anchors=transfer.articles.filter(c=>c.status==='draft');
 if(anchors.length!==5||anchors.some(c=>['gate','wicket'].some(s=>!same(derive(c,s).candidate,c[s].parts))))throw Error('Гипотеза не воспроизводит пять эталонов');
 const groups=new Map(),reviews=[];
 for(const c of transfer.articles){
  const signature=JSON.stringify(['gate','wicket'].map(s=>read(c,s).filter(r=>r.quantity!==0).map(r=>[r.sourceLabel,r.lengthOrMultiplier,r.quantity])));
  const g=groups.get(signature)??{articles:[],anchors:[]};g.articles.push(c.article);if(c.status==='draft')g.anchors.push(c.article);groups.set(signature,g);
  if(c.status==='draft')continue;
  const gate=derive(c,'gate'),wicket=derive(c,'wicket');
  reviews.push({article:c.article,sourceRevision:c.revision,gate,wicket,status:'reviewOnly',canQuote:false,canReleaseProduction:false});
 }
 const groupsOut=[...groups.values()];
 return {version:1,status:'reviewOnly',anchorChecks:anchors.length*2,groups:groupsOut,reviews:reviews.map(v=>({...v,matchingAnchors:groupsOut.find(g=>g.articles.includes(v.article)).anchors})),canQuote:false,canReleaseProduction:false};
}


// Private direct-cost scenario, using the existing owner's versioned draft
// tariff book and shared integer-kopeck arithmetic. Not an approved quote,
// complete order economics, authorization boundary or production cut list.
// Rates are supplied by the trusted private caller; no workbook defaults.
export function calculateForgedCoreScenario(transfer,request,book){
 return costForgedProjection(projectForgedImportedArticle(transfer,request),book);
}

function forgedRateIndex(book){
 if(book?.version!==1||book.status!=='draft'||!Number.isSafeInteger(book.revision)||book.revision<1||!Array.isArray(book.entries)||book.entries.length>500)throw Error('Нужна версия справочника ставок собственника');
 const index=new Map();
 for(const e of book.entries){
  if(!e||typeof e.code!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(e.code)||index.has(e.code)||!Number.isSafeInteger(e.rateKop)||e.rateKop<0||e.rateKop>100000000000)throw Error('Некорректная или повторная ставка');
  index.set(e.code,e);
 }
 return index;
}

// Shared private rate lookup and purchase arithmetic. A missing rate never
// becomes a zero expense, and group/unit mismatch is a data error.
function priceForgedLine(index,code,group,unit,quantity){
 const rate=index.get(code);
 if(rate&&(rate.unit!==unit||rate.group!==group))throw Error('Единица или группа ставки не совпадает: '+code);
 const costKop=quantity===0?0:purchaseScenarioCost({referenceOnly:false,buy:quantity,unit:unit==='metre'?'м':'шт.'},rate?.rateKop??null);
 return {code,group,unit,quantity,costKop};
}
function costForgedProjection(p,book){
 const identity={article:p.article,product:p.product,quantity:p.quantity,cardRevision:p.cardRevision,geometryStatus:p.geometryStatus,hardware:p.hardware};
 const blocked={canQuote:false,canIssue:false,canReleaseProduction:false};
 if(p.status!=='scenario')return {...identity,status:'needsVerification',directKop:null,knownDirectKop:null,...blocked};
 const index=forgedRateIndex(book);
 const articleKey=p.article.slice(4).replaceAll('С','C');
 const lines=[],missing=[];
 function add(code,group,unit,quantity){
  const line=priceForgedLine(index,code,group,unit,quantity);
  if(line.costKop===null)missing.push(code);
  lines.push(line);
 }
 for(const row of p.rows)add(row.key,'materials',row.unit==='м'?'metre':'piece',row.buy);
 add('forged-processing-per-m','wages','metre',p.forgeMm/1000);
 // Separate job rates for gate, wicket and set. Never infer one from another.
 add('forged-weld-'+articleKey+'-'+p.product,'wages','job',p.quantity);
 // Explicit consumables per job; no implicit percentage of welding wages.
 add('forged-consumables-'+articleKey+'-'+p.product,'materials','job',p.quantity);
 for(const op of p.hardwareOperations)add(op.code,op.group,op.unit,op.quantity);
 const sum=(rows)=>{let n=0;for(const row of rows){n+=row.costKop;if(!Number.isSafeInteger(n))throw Error('Сумма превышает допустимую точность')}return n};
 const known=lines.filter(x=>x.costKop!==null),knownDirectKop=known.length?sum(known):null;
 const groupTotal=group=>{const groupLines=lines.filter(x=>x.group===group);return groupLines.every(x=>x.costKop!==null)?sum(groupLines):null};
 return {...identity,status:'scenario',tariffRevision:book.revision,lines,missing,knownDirectKop,directKop:missing.length?null:knownDirectKop,materialKop:groupTotal('materials'),wagesKop:groupTotal('wages'),...blocked};
}

// Private bridge from a normalized estimate draft to the existing core scenario.
// MASTER sections 3/6: exact standard OPENINGS only, not a resizing formula.
// Old UI labels do not establish dimension semantics; the trusted caller must
// establish opening basis explicitly. Do not expose this adapter as an endpoint.
export function calculateForgedDraftScenario(transfer,draft,book,settings={}){
 const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 if(!plain(settings)||Object.keys(settings).some(k=>!['dimensionBasis','quantity','paintPlan','fillPlan'].includes(k)))throw Error('Проверьте параметры расчёта');
 const {dimensionBasis,quantity=1}=settings;
 const hasPaintPlan=Object.hasOwn(settings,'paintPlan'),hasFillPlan=Object.hasOwn(settings,'fillPlan');
 if(!Number.isSafeInteger(quantity)||quantity<1||quantity>100)throw Error('Проверьте количество');
 if(!plain(draft)||Object.keys(draft).some(k=>!['article','dimensions','options','forgedFrame','fill','sheetSpec','patternPosition'].includes(k))||!plain(draft.dimensions)||!plain(draft.options)||Object.keys(draft.options).some(k=>!['installation','posts'].includes(k))||typeof draft.options.installation!=='boolean'||typeof draft.options.posts!=='boolean'||!['open','sheet'].includes(draft.fill))throw Error('Требуется нормализованный черновик каркаса');
 const frame=normalizeForgedFrame(draft.forgedFrame),{product,hardware,paint}=frame;
 const active=product==='set'?['gate','wicket']:[product];
 const dimensions={};
 for(const side of active)for(const suffix of ['WidthMm','HeightMm']){
  const key=side+suffix,v=draft.dimensions[key];
  if(!Object.hasOwn(draft.dimensions,key)||!Number.isSafeInteger(v))throw Error('Требуются явные размеры изделия в мм');
  dimensions[key]=v;
 }
 const validated=artGateRequest(draft.article,dimensions,draft.options);
 const patternPosition=normalizePatternPosition(validated.article,draft.patternPosition);
 const configuration={dimensionBasis:dimensionBasis==='opening'?'opening':null,dimensions,...(patternPosition?{patternPosition}:{}),forgedFrame:frame,fill:draft.fill,options:{installation:validated.installation,posts:validated.posts}};
 const blocked={canQuote:false,canIssue:false,canReleaseProduction:false};
 const unavailable=(reason,identity={})=>({...identity,article:validated.article,product,quantity,configuration,status:'needsVerification',reason,directKop:null,knownDirectKop:null,...blocked});
 if(patternPosition)return unavailable('centeredPatternGeometryPending');
 if(dimensionBasis!=='opening')return unavailable('unverifiedDimensionBasis');
 // Installed hinges add two 25 mm receivers to the applicable opening.
 // Loose hinges do not add receivers. These are fixed MASTER reference values.
 const reference={gate:{bareWidthMm:3350,installedWidthMm:3400},wicket:{bareWidthMm:950,installedWidthMm:1000}};
 for(const side of active){
  const expected=hardware[side+'Hinges']==='installed'?reference[side].installedWidthMm:reference[side].bareWidthMm;
  if(dimensions[side+'WidthMm']!==expected||dimensions[side+'HeightMm']!==1800)return unavailable('nonstandardOpening');
 }
 if(hasPaintPlan&&!paint)throw Error('Покраска не выбрана');
 if(hasFillPlan&&draft.fill!=='sheet')throw Error('Заполнение не выбрано');
 if(paint&&!hasPaintPlan||draft.fill==='sheet'&&!hasFillPlan||draft.fill==='open'&&draft.sheetSpec!=null||validated.installation||validated.posts)return unavailable('unsupportedOperations');
 const p=projectForgedImportedArticle(transfer,{article:validated.article,product,quantity,hardware});
 const source={cardRevision:p.cardRevision,geometryStatus:p.geometryStatus};
 if(p.status!=='scenario')return unavailable('unverifiedArticle',source);
 // A different card with the same catalogue identity is not interchangeable.
 if(p.dimensions.heightMm!==1800||active.includes('gate')&&p.dimensions.leafMm!==1665||active.includes('wicket')&&p.dimensions.wicketMm!==940)return unavailable('cardGeometryMismatch',source);
 const core=costForgedProjection(p,book);
 if(!paint&&draft.fill==='open')return {...core,configuration,...blocked};
 const fillScenario=draft.fill==='sheet'?forgedFillScenario(p,draft,settings.fillPlan,book):null;
 const paintConsumables=paint?forgedPaintConsumables(p,settings.paintPlan,book):null;
 // Planned costs only. Never include actual expenses or pool remainders.
 const seen=new Set();
 for(const line of [...core.lines,...(fillScenario?.lines??[]),...(paintConsumables?.lines??[])]){
  if(seen.has(line.code))throw Error('Повторная позиция материала или операции');
  seen.add(line.code);
 }
 const plannedComponentsKop={core:core.directKop,fill:fillScenario?fillScenario.fillTotalKop:0,paint:paintConsumables?paintConsumables.paintTotalKop:0};
 let directKop=null;
 if(Object.values(plannedComponentsKop).every(v=>v!==null)){
  directKop=Object.values(plannedComponentsKop).reduce((n,v)=>n+v,0);
  if(!Number.isSafeInteger(directKop))throw Error('Сумма превышает допустимую точность');
 }
 const reasons=[];
 if(paintConsumables?.paintTotalKop===null)reasons.push('paintAllocationMissing');
 if(fillScenario?.fillTotalKop===null)reasons.push('fillSpecificationOrRatesMissing');
 if(core.directKop===null)reasons.push('coreRatesMissing');
 return {...source,article:validated.article,product,quantity,configuration:{...configuration,...(fillScenario?{sheetSpec:fillScenario.sheetSpec}:{})},
  status:directKop===null?'needsVerification':'scenario',tariffRevision:book.revision,plannedComponentsKop,coreScenario:core,
  directKop,knownDirectKop:directKop,missing:[...new Set([...core.missing,...(fillScenario?.missing??[]),...(paintConsumables?.missing??[]),...(paintConsumables?.missingOperations??[])])],
  ...(reasons.length?{reason:reasons[0],reasons}:{}),...(fillScenario?{fillScenario}:{}),...(paintConsumables?{paintConsumables}:{}),
  canPurchase:false,canPost:false,...blocked};
}

// Trusted private surface evidence for the entire selected lot, not opening
// area, blank length or purchased stock. The caller must review actual finished
// contours, decor, joints and painted hardware before supplying this plan.
// MASTER §7: 0.2 kg/m² for each selected layer, losses already included.
// Coat consumption and optional explicitly sourced normal-capacity pools.
// Never infer a production cycle count, a mixed load or a monthly wage tariff.
const FORGED_PROFILE_PERIMETER_MM=Object.freeze({'tube-40x25x2':130,'tube-40x40x2':160,'tube-15x15x1_5':60,'strip-40x4':88,'strip-20x4':48,'tube-40x20x2':120});
function forgedPaintSurfaceReview(p,areaMilliM2){
 let profileSurfaceMilliM2=0;const unresolvedProfileCodes=new Set(),nonProfileRows=[];
 for(const row of p.rows){
  if(row.unit!=='м'){nonProfileRows.push({key:row.key,label:row.label,quantity:row.used});continue}
  const perimeter=FORGED_PROFILE_PERIMETER_MM[row.key];
  if(!perimeter){unresolvedProfileCodes.add(row.key);continue}
  profileSurfaceMilliM2+=row.used*perimeter;
 }
 const minimumKnownSurfaceMilliM2=Math.ceil(profileSurfaceMilliM2);
 if(areaMilliM2<minimumKnownSurfaceMilliM2)throw Error('Площадь покраски меньше уже известной площади профилей');
 return {basis:'knownExternalProfileSurface',minimumKnownSurfaceMilliM2,profileSurfaceMilliM2:minimumKnownSurfaceMilliM2,providedAreaMilliM2:areaMilliM2,areaAboveKnownMinimumMilliM2:areaMilliM2-minimumKnownSurfaceMilliM2,unresolvedProfileCodes:[...unresolvedProfileCodes].sort(),nonProfileRows,requiresManualReview:true};
}
function forgedPaintConsumables(p,plan,book){
 const keys=['version','sourceRevision','cardRevision','article','product','quantity','hardware','areaMilliM2','finish','allocation'];
 if(!plan||typeof plan!=='object'||Array.isArray(plan)||Object.keys(plan).some(k=>!keys.includes(k))||plan.version!==1||typeof plan.sourceRevision!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(plan.sourceRevision)||plan.cardRevision!==p.cardRevision||plan.article!==p.article||plan.product!==p.product||plan.quantity!==p.quantity||!plan.hardware||JSON.stringify(normalizeForgedHardware(p.product,plan.hardware))!==JSON.stringify(p.hardware)||!Number.isSafeInteger(plan.areaMilliM2)||plan.areaMilliM2<=0||plan.areaMilliM2>100000000||!['powder','powderAndLacquer'].includes(plan.finish))throw Error('Нет проверяемой площади для выбранной комплектации');
 const surfaceReview=forgedPaintSurfaceReview(p,plan.areaMilliM2);
 const index=forgedRateIndex(book);
 const quantityKg=plan.areaMilliM2/5000;
 const codes=plan.finish==='powder'?['paint-powder']:['paint-powder','paint-lacquer'];
 const lines=codes.map(code=>{
  const rate=index.get(code);
  if(rate&&(rate.group!=='materials'||rate.unit!=='kg'))throw Error('Единица или группа ставки не совпадает: '+code);
  return {code,group:'materials',unit:'kg',quantityKg,costKop:purchaseScenarioCost({referenceOnly:false,unit:'кг',buy:quantityKg},rate?.rateKop??null)};
 });
 const missing=lines.filter(x=>x.costKop===null).map(x=>x.code);
 const coatingMaterialKop=missing.length?null:lines.reduce((n,x)=>n+x.costKop,0);
 if(coatingMaterialKop!==null&&!Number.isSafeInteger(coatingMaterialKop))throw Error('Сумма превышает допустимую точность');
 const {pools,missingOperations,plannedKop,actualKop,varianceKop}=forgedPaintAllocation(p,plan.allocation);
 const paintTotalKop=coatingMaterialKop===null||plannedKop===null?null:coatingMaterialKop+plannedKop;
 if(paintTotalKop!==null&&!Number.isSafeInteger(paintTotalKop))throw Error('Сумма превышает допустимую точность');
 return {version:1,status:paintTotalKop===null?'partialScenario':'plannedScenario',sourceRevision:plan.sourceRevision,tariffRevision:book.revision,finish:plan.finish,areaMilliM2:plan.areaMilliM2,quantity:p.quantity,surfaceReview,lines,missing,coatingMaterialKop,paintTotalKop,missingOperations,allocation:{pools,plannedKop,actualKop,varianceKop,canPost:false},canQuote:false,canIssue:false,canReleaseProduction:false};
}

// Each supplied pool has the selected lot as numerator and a separately
// established comparable-unit denominator. Gas, prep and labor may have
// different periods. actualLotKop is a verified allocation to THIS lot,
// not an entire monthly payroll. Never infer any pool from another.
function forgedPaintAllocation(p,allocation){
 const names=['gasAllocation','prepAllocation','laborAllocation'];
 if(allocation!==undefined&&(!allocation||typeof allocation!=='object'||Array.isArray(allocation)||Object.keys(allocation).some(k=>!names.includes(k))))throw Error('Проверьте источники затрат покраски');
 const pools=[],missingOperations=[];
 const sumOrNull=(rows,key)=>{
  if(rows.some(r=>r[key]===null))return null;
  let n=0;for(const r of rows){n+=r[key];if(!Number.isSafeInteger(n))throw Error('Сумма превышает допустимую точность')}return n;
 };
 const ids=new Set();
 for(const name of names){
  const row=allocation?.[name];
  if(row===undefined){missingOperations.push(name);pools.push({name,sourceRevision:null,poolId:null,plannedKop:null,remainingPoolKop:null,actualLotKop:null,varianceKop:null,canPost:false});continue}
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).some(k=>!['poolId','sourceRevision','capacity','normalPoolKop','actualLotKop'].includes(k))||typeof row.poolId!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(row.poolId)||ids.has(row.poolId)||typeof row.sourceRevision!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(row.sourceRevision))throw Error('Нет отдельного источника распределения');
  ids.add(row.poolId);
  const a=capacityCostScenario({capacity:row.capacity,loaded:p.quantity,normalPoolKop:row.normalPoolKop,actualLotKop:row.actualLotKop});
  if(a.plannedKop===null)missingOperations.push(name);
  pools.push({name,poolId:row.poolId,sourceRevision:row.sourceRevision,capacity:row.capacity,...a});
 }
 return {pools,missingOperations,plannedKop:sumOrNull(pools,'plannedKop'),actualKop:sumOrNull(pools,'actualLotKop'),varianceKop:sumOrNull(pools,'varianceKop')};
}

// Trusted lot-specific fill evidence, never accepted as an authorization or
// fabricated from the envelope. Same sheet rows for procurement and costing.
// Per-size sheet tariff by piece only; do not charge area a second time.
function forgedFillScenario(p,draft,plan,book){
 const keys=['version','sourceRevision','cardRevision','article','product','quantity','hardware','paint','sheetSpec','layout','sheetRateCodes','fasteners'];
 const code=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(v);
 if(!plan||typeof plan!=='object'||Array.isArray(plan)||Object.keys(plan).some(k=>!keys.includes(k))||plan.version!==1||!code(plan.sourceRevision)||plan.cardRevision!==p.cardRevision||plan.article!==p.article||plan.product!==p.product||plan.quantity!==p.quantity||plan.paint!==draft.forgedFrame.paint||!plan.hardware||JSON.stringify(normalizeForgedHardware(p.product,plan.hardware))!==JSON.stringify(p.hardware))throw Error('Нет проверенной раскладки для выбранного изделия');
 const sheetSpec=normalizeSheetSpec(draft.sheetSpec,'profileSheet'),reviewed=normalizeSheetSpec(plan.sheetSpec,'profileSheet');
 if(JSON.stringify(sheetSpec)!==JSON.stringify(reviewed))throw Error('Характеристики листов изменились');
 const rows=reviewedProfileSheetRows(sheetSpec,plan.layout),mapping=plan.sheetRateCodes;
 if(!mapping||typeof mapping!=='object'||Array.isArray(mapping)||Object.keys(mapping).length!==rows.length||rows.some(r=>!Object.hasOwn(mapping,r.lineKey)||!code(mapping[r.lineKey])))throw Error('Свяжите каждый типоразмер с тарифом листа');
 const index=forgedRateIndex(book),lines=[],missing=[],seen=new Set(p.rows.map(r=>r.key));
 function add(rateCode,group,unit,quantity,lineKey){
  if(seen.has(rateCode))throw Error('Повторная позиция материала или операции');
  seen.add(rateCode);
  const rate=index.get(rateCode);
  if(rate&&(rate.group!==group||rate.unit!==unit))throw Error('Единица или группа ставки не совпадает: '+rateCode);
  const costKop=quantity===null?null:quantity===0?0:purchaseScenarioCost({referenceOnly:false,unit:'шт.',buy:quantity},rate?.rateKop??null);
  if(costKop===null)missing.push(rateCode);
  lines.push({code:rateCode,group,unit,quantity,costKop,...(lineKey?{lineKey}:{})});
 }
 for(const r of rows)add(mapping[r.lineKey],'materials','piece',r.quantity,r.lineKey);
 if(!Array.isArray(plan.fasteners)||plan.fasteners.length>50)throw Error('Уточните крепёж заполнения');
 if(!plan.fasteners.length)missing.push('fastenerSpecification');
 for(const r of plan.fasteners){
  if(!r||Object.keys(r).some(k=>!['code','quantity'].includes(k))||!code(r.code)||!Number.isSafeInteger(r.quantity)||r.quantity<=0||r.quantity>1000000)throw Error('Проверьте крепёж');
  add(r.code,'materials','piece',r.quantity);
 }
 add('forged-fill-'+p.article.slice(4).replaceAll('С','C')+'-'+p.product,'wages','job',p.quantity);
 const sum=(rows)=>{let n=0;for(const r of rows){n+=r.costKop;if(!Number.isSafeInteger(n))throw Error('Сумма превышает допустимую точность')}return n};
 return {version:1,status:missing.length?'partialScenario':'plannedScenario',sourceRevision:plan.sourceRevision,tariffRevision:book.revision,sheetSpec,rows,lines,missing,fillTotalKop:missing.length?null:sum(lines),canPurchase:false,canPost:false,canQuote:false,canIssue:false,canReleaseProduction:false};
}

// Private quantity projection for the approved standard finished Art.6 pilot.
// Reuses the same source card, stock packing and hardware identities as frames.
// Never accepts a client-supplied BOM, rate or release approval.
export function projectFinishedArticleMaterials(transfer,draft){
 const blocked={version:1,article:draft?.article??null,status:'needsVerification',canQuote:false,canPurchase:false,canIssue:false,canReleaseProduction:false};
 const unavailable=reason=>({...blocked,reason,rows:[],sheets:[],cuts:null});
 if(!draft||draft.patternPosition!==undefined&&draft.patternPosition!=='standard'||draft.forgedFrame||draft.article!=='Арт.6'||draft.hardwareSpec!=='standard'||draft.fill!=='sheet'||draft.options?.posts!==false)return unavailable('unsupportedConfiguration');
 const x=draft.dimensions;
 if(x?.gateWidthMm!==3400||x.gateHeightMm!==1800||x.wicketWidthMm!==1000||x.wicketHeightMm!==1800)return unavailable('nonstandardOpening');
 const spec=normalizeSheetSpec(draft.sheetSpec,'profileSheet'),purchases=finishedGateSheetPurchases(draft);
 if(!spec||!purchases.length||spec.thicknessMm===undefined)return unavailable('sheetSpecificationMissing');
 // The private finished-kit card and fixed subcontracted service are scoped
 // to the confirmed C10 0.5 mm standard product, not another sheet thickness.
 if(spec.thicknessMm!==0.5)return unavailable('unsupportedSheetThickness');
 const hardware={gateHinges:'installed',wicketHinges:'installed',lock:'installed',closures:'installed'};
 if(!transfer)return unavailable('privateSourceMissing');
 // A trusted private caller may supply one recovered reference card without
 // pretending that the remaining 37-card transfer has been restored.
 const single=transfer.schema==='kd-forged-private-card-v1';
 if(single&&(transfer.status!=='privateDraft'||transfer.card?.article!==draft.article))return unavailable('unverifiedArticle');
 const p=single?projectForgedCoreMaterialsWithKerf(transfer.card,{product:'set',quantity:1,hardware},3):projectForgedImportedArticleWithKerf(transfer,{article:draft.article,product:'set',quantity:1,hardware},3);
 if(p.status!=='scenario'||p.geometryStatus!=='standardReference')return unavailable('unverifiedArticle');
 if(p.dimensions.leafMm!==1665||p.dimensions.wicketMm!==940||p.dimensions.heightMm!==1800)return unavailable('cardGeometryMismatch');
 const sheets=purchases.map(r=>({...r,material:'profileSheet',...spec,cutLengthMm:null,status:'preliminary',canPurchase:false}));
 const missing=['approvedDrawing','paintSurfaceAndConsumables',...(draft.options?.installation===false?[]:draft.options?.installation===true?['installationSpecification']:['installationSelection']),...(single?['materialCatalogBinding']:[]),...(!spec.color?['sheetColor']:[]),...(!spec.thicknessMm?['sheetThickness']:[]),...(!spec.coating?['sheetCoating']:[])];
 return {...blocked,status:'preliminary',cardRevision:p.cardRevision,sheetPolicy:FINISHED_GATE_SHEET_POLICY,fillSupplyPolicy:'subcontractor-fasteners-included-v1',metalKerfMm:3,product:p.product,quantity:p.quantity,hardware:p.hardware,forgeMm:p.forgeMm,hardwareOperations:p.hardwareOperations,rows:p.rows,cuts:p.cuts,sheets,missing};
}

// Preliminary costing for finished Art.6. Use the existing quantity projection
// and private draft rate book, not the historical complete-gate selling quote.
// The wage rule is approved; the underlying private rates must be verified.
// Never include the frame wage or separate standard hardware jobs in the
// finished-gate wage. Filling is a distinct subcontracted service including
// its fasteners; it is neither employee payroll nor a separate purchase.
// Optional owner-private evidence for shop expenses. Only mutually exclusive
// cost pools and explicitly measured comparable workload, never a count of
// arbitrary finished products. The source must be reconciled by the owner;
// this is not an approved allocation policy or an accounting posting.
function finishedShopAllocation(p,plan,paintScenario){
 const names=['weldingConsumables','shopOverhead'];
 const missing=[],pools=[];
 if(plan===undefined)return {pools,missing:['weldingConsumables','shopOverheadAllocation'],canPost:false};
 const validCode=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
 const keys=['version','cardRevision','article','quantity','scope','weldingConsumables','shopOverhead'];
 if(!plan||typeof plan!=='object'||Array.isArray(plan)||Object.keys(plan).some(k=>!keys.includes(k))||plan.version!==1||plan.cardRevision!==p.cardRevision||plan.article!==p.article||plan.quantity!==p.quantity||plan.scope!=='exclusive-of-item-and-paint-costs')throw Error('Проверьте источник распределения цеховых расходов');
 const ids=new Set((paintScenario?.allocation?.pools??[]).map(row=>row.poolId).filter(Boolean));
 for(const name of names){
  const row=plan[name],missingKey=name==='shopOverhead'?'shopOverheadAllocation':name;
  if(row===undefined){missing.push(missingKey);continue}
  const keys=['poolId','sourceRevision','period','workloadUnit','capacity','loaded','normalPoolKop','actualLotKop'];
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).some(k=>!keys.includes(k))||!validCode(row.poolId)||ids.has(row.poolId)||!validCode(row.sourceRevision)||typeof row.period!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(row.period)||!['weldingMinutes','comparableWorkUnits'].includes(row.workloadUnit))throw Error('Нет отдельного источника и сопоставимой нагрузки');
  ids.add(row.poolId);
  const a=capacityCostScenario({capacity:row.capacity,loaded:row.loaded,normalPoolKop:row.normalPoolKop,actualLotKop:row.actualLotKop});
  if(a.plannedKop===null)missing.push(missingKey);
  pools.push({name,poolId:row.poolId,sourceRevision:row.sourceRevision,period:row.period,workloadUnit:row.workloadUnit,capacity:row.capacity,loaded:row.loaded,...a});
 }
 return {pools,missing,canPost:false};
}
export function calculateFinishedArticlePartialScenario(transfer,draft,book,settings={}){
 if(!settings||typeof settings!=='object'||Array.isArray(settings)||Object.keys(settings).some(k=>!['fillPlan','paintPlan','shopPlan'].includes(k)))throw Error('Проверьте параметры расчёта');
 const p=projectFinishedArticleMaterials(transfer,draft);
 const blocked={canPurchase:false,canPost:false,canQuote:false,canIssue:false,canReleaseProduction:false};
 const identity={article:p.article,cardRevision:p.cardRevision??null,sheetPolicy:p.sheetPolicy??null,configuration:structuredClone(draft)};
 if(p.status!=='preliminary')return {...identity,status:'needsVerification',reason:p.reason,lines:[],knownDirectKop:null,directKop:null,...blocked};
 const index=forgedRateIndex(book),lines=[],seen=new Set();
 const add=(code,group,unit,quantity)=>{
  if(seen.has(code))throw Error('Повторная позиция материала или операции');
  seen.add(code);lines.push(priceForgedLine(index,code,group,unit,quantity));
 };
 for(const row of p.rows){
  // This reconstructed placeholder is not a supplier/material identity.
  if(row.key==='decor-pike-unverified'){lines.push({code:row.key,group:'materials',unit:'piece',quantity:row.buy,costKop:null});seen.add(row.key);continue}
  add(row.key,'materials',row.unit==='м'?'metre':'piece',row.buy);
 }
 add('forged-processing-per-m','wages','metre',p.forgeMm/1000);
 // These two inputs are reference work amounts, not payable cost rows.
 const gateBase=priceForgedLine(index,'finished-work-base-6-gate','wages','job',1);
 const wicketBase=priceForgedLine(index,'finished-work-base-6-wicket','wages','job',1);
 const baseMissing=[gateBase,wicketBase].filter(x=>x.costKop===null).map(x=>x.code);
 const weldingBasisKop=baseMissing.length?null:gateBase.costKop+wicketBase.costKop;
 // Integer kopecks, round half up for the preliminary calculation only.
 const weldPayKop=weldingBasisKop===null?null:Math.floor((weldingBasisKop*85+50)/100);
 lines.push({code:'finished-weld-6-set',group:'wages',unit:'job',quantity:1,costKop:weldPayKop});
 add('finished-fill-6-set','processing','job',1);
 const fillPayKop=lines.at(-1).costKop;
 const fillPlan=settings.fillPlan;
 let fillMaterialSourceRevision=null;
 const unresolved=p.missing.slice();
 if(fillPlan!==undefined){
  const code=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(v);
  const keys=['version','sourceRevision','cardRevision','sheetPolicy','sheetSpec','sheetRates'];
  const sheetSpec=normalizeSheetSpec(draft.sheetSpec,'profileSheet'),reviewed=normalizeSheetSpec(fillPlan?.sheetSpec,'profileSheet');
  if(!fillPlan||typeof fillPlan!=='object'||Array.isArray(fillPlan)||Object.keys(fillPlan).some(k=>!keys.includes(k))||fillPlan.version!==1||!code(fillPlan.sourceRevision)||fillPlan.cardRevision!==p.cardRevision||fillPlan.sheetPolicy!==p.sheetPolicy||!sheetSpec||['color','profile','thicknessMm','coating'].some(k=>!Object.hasOwn(sheetSpec,k))||JSON.stringify(sheetSpec)!==JSON.stringify(reviewed))throw Error('Нет проверенной привязки тарифа листов');
  const mapping=fillPlan.sheetRates;
  if(!mapping||typeof mapping!=='object'||Array.isArray(mapping)||Object.keys(mapping).length!==p.sheets.length||p.sheets.some(row=>!Object.hasOwn(mapping,row.lineKey)))throw Error('Свяжите каждый типоразмер листа со ставкой');
  for(const reserved of ['finished-work-base-6-gate','finished-work-base-6-wicket','finished-weld-6-set'])seen.add(reserved);
  for(const row of p.sheets){
   const bind=mapping[row.lineKey];
   if(!bind||typeof bind!=='object'||Array.isArray(bind)||Object.keys(bind).some(k=>!['code','unit','billingWidthMm'].includes(k))||!code(bind.code)||!['piece','metre','squareMetre'].includes(bind.unit)||bind.unit==='squareMetre'&&(!Number.isSafeInteger(bind.billingWidthMm)||bind.billingWidthMm<=0||bind.billingWidthMm>5000)||bind.unit!=='squareMetre'&&Object.hasOwn(bind,'billingWidthMm'))throw Error('Уточните единицу ставки и расчётную ширину поставщика');
   if(seen.has(bind.code))throw Error('Повторная позиция материала или операции');
   seen.add(bind.code);
   const rate=index.get(bind.code);
   if(rate&&(rate.group!=='materials'||rate.unit!==bind.unit))throw Error('Единица или группа ставки не совпадает: '+bind.code);
   // Billing area is explicit supplier evidence, independent of physical and working widths.
   const scaled=BigInt(row.quantity)*(bind.unit==='piece'?1n:BigInt(row.lengthMm))*(bind.unit==='squareMetre'?BigInt(bind.billingWidthMm):1n);
   const den=bind.unit==='piece'?1n:bind.unit==='metre'?1000n:1000000n;
   const total=rate?(scaled*BigInt(rate.rateKop)+den/2n)/den:null;
   if(total!==null&&total>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Сумма превышает допустимую точность');
   lines.push({code:bind.code,group:'materials',unit:bind.unit,quantity:Number(scaled)/Number(den),costKop:total===null?null:Number(total),lineKey:row.lineKey,sheetQuantity:row.quantity,lengthMm:row.lengthMm,widthMm:row.widthMm,workingWidthMm:row.workingWidthMm,...(bind.unit==='squareMetre'?{billingWidthMm:bind.billingWidthMm}:{})});
  }
  fillMaterialSourceRevision=fillPlan.sourceRevision;
 }
 const paint=normalizeArtGatePaint(draft.paintSpec);
 let paintScenario=null;
 const paintMissing=[];
 if(paint?.mode==='none'){
  if(settings.paintPlan!==undefined)throw Error('Покраска не выбрана');
  unresolved.splice(unresolved.indexOf('paintSurfaceAndConsumables'),1);
 }else if(settings.paintPlan!==undefined){
  const plan=settings.paintPlan;
  if(!paint||!paint.color||!plan||typeof plan!=='object'||Array.isArray(plan))throw Error('Уточните выбранную покраску');
  const {paintSpec,...source}=plan;
  if(JSON.stringify(normalizeArtGatePaint(paintSpec))!==JSON.stringify(paint)||source.finish!==(paint.mode==='lacquer'?'powderAndLacquer':'powder'))throw Error('Параметры покраски изменились');
  paintScenario=forgedPaintConsumables(p,source,book);
  unresolved.splice(unresolved.indexOf('paintSurfaceAndConsumables'),1);
  function paintLine(line){
   if(seen.has(line.code))throw Error('Повторная позиция материала или операции');
   seen.add(line.code);lines.push(line);
  }
  for(const line of paintScenario.lines)paintLine(line);
  for(const pool of paintScenario.allocation.pools)paintLine({code:'finished-paint-'+pool.name,group:pool.name==='laborAllocation'?'wages':'overhead',unit:'job',quantity:1,costKop:pool.plannedKop,sourceRevision:pool.sourceRevision});
  paintMissing.push(...paintScenario.missing,...paintScenario.missingOperations);
 }else{
  paintMissing.push('paintAllocation');
  if(!paint)paintMissing.push('paintSelection');
  else if(!paint.color)paintMissing.push('paintColor');
 }
 const shopScenario=finishedShopAllocation(p,settings.shopPlan,paintScenario);
 for(const pool of shopScenario.pools){
  const code='finished-shop-'+pool.name;
  if(seen.has(code))throw Error('Повторная позиция материала или операции');
  seen.add(code);lines.push({code,group:pool.name==='weldingConsumables'?'materials':'overhead',unit:'job',quantity:1,costKop:pool.plannedKop,sourceRevision:pool.sourceRevision});
 }
 const known=lines.filter(x=>x.costKop!==null);
 let knownDirectKop=known.length?0:null;
 for(const line of known){knownDirectKop+=line.costKop;if(!Number.isSafeInteger(knownDirectKop))throw Error('Сумма превышает допустимую точность')}
 const missing=[...new Set([...unresolved,...lines.filter(x=>x.costKop===null).map(x=>x.code),...(fillPlan===undefined?['sheetRateBinding']:[]),...baseMissing,...(baseMissing.length?['finishedWageBasis']:[]),...shopScenario.missing,...paintMissing,...(draft.options?.installation===true?['installationRate']:[])])];
 return {...identity,status:'partialScenario',tariffRevision:book.revision,wagePolicy:'finished-weld-85-separate-fixed-fill-v2',fillSupplyPolicy:p.fillSupplyPolicy,weldingBasisKop,weldPayKop,fillPayKop,fillServiceKop:fillPayKop,fillMaterialSourceRevision,paintScenario,shopScenario,lines,missing,knownDirectKop,directKop:null,materialKop:null,wagesKop:null,profitKop:null,...blocked};
}


// Private review only: explicit per-article geometry rules from trusted private
// source. No embedded business dimensions, no cutting/price/release clearance.
export function projectForgedArcInfillLayout(input,rule){
 const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
 const identity={article:input?.article??null,side:input?.side??null,ruleRevision:rule?.revision??null};
 const locks={canPurchase:false,canQuote:false,canIssue:false,canReleaseProduction:false};
 const blocked=reason=>({version:1,...identity,status:'needsVerification',reason,layout:null,blankGroups:null,...locks});
 if(!plain(input)||!/^Арт\.[0-9]+(?:-[0-9]+|[А-ЯA-Z])?$/u.test(input.article)||!['gate','wicket'].includes(input.side)||Object.keys(input).some(k=>!['article','side','outerWidthMm','innerWidthMm','edgeHeightMm'].includes(k))||!integer(input.outerWidthMm,1,6000)||!integer(input.innerWidthMm,1,input.outerWidthMm-1)||!integer(input.edgeHeightMm,1,6000))throw Error('Проверьте габариты полотна');
 if(!plain(rule)||rule.article!==input.article||rule.side!==input.side||typeof rule.revision!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(rule.revision))return blocked('articleRuleMissing');
 if(!['top','double','lowered'].includes(rule.arcType)||rule.arcType==='lowered'&&!integer(rule.arcStartOffsetMm,1,1000))return blocked('arcContourNeedsReview');
 const noInfill=rule.infillMode==='none';
 if(rule.infillMode!=null&&!['none','verticals'].includes(rule.infillMode))return blocked('infillModeNeedsReview');
 if(noInfill?rule.termination!=null:(!['upper','lower'].includes(rule.termination)||rule.arcType==='top'&&rule.termination!=='upper'||rule.arcType==='lowered'&&rule.termination!=='lower'))return blocked('verticalTerminationMissing');
 if(!integer(rule.referenceWidthMm,1,6000)||!integer(rule.referenceRiseMm,1,6000))return blocked('riseReferenceMissing');
 const riseMm=Math.floor((2*input.outerWidthMm*rule.referenceRiseMm+rule.referenceWidthMm)/(2*rule.referenceWidthMm));
 const arcStartHeightMm=input.edgeHeightMm-(rule.arcType==='lowered'?rule.arcStartOffsetMm:0);
 const maxOuterHeightMm=arcStartHeightMm+riseMm;
 // Optional bottom-up horizontal stack. Review only: the arc start minus a
 // supplied vertical envelope is a screening bound, not an approved contour.
 let horizontalReview=null;
 if(rule.horizontalStack!=null){
  if(!noInfill||rule.arcType!=='lowered')return blocked('horizontalCombinationNeedsReview');
  const s=rule.horizontalStack;
  if(!plain(s)||Object.keys(s).some(k=>!['faceMm','clearGapsMm','decorGapIndex','arcVerticalEnvelopeMm'].includes(k))||!integer(s.faceMm,1,100)||!Array.isArray(s.clearGapsMm)||s.clearGapsMm.length<1||s.clearGapsMm.length>12||!s.clearGapsMm.every(g=>integer(g,1,3000))||!integer(s.decorGapIndex,0,s.clearGapsMm.length-1)||!integer(s.arcVerticalEnvelopeMm,1,1000))return blocked('horizontalRuleNeedsReview');
  const levels=[{index:0,bottomMm:0,topMm:s.faceMm}];
  const gaps=[];
  for(const [index,clearMm] of s.clearGapsMm.entries()){
   const fromMm=levels[index].topMm,toMm=fromMm+clearMm;
   gaps.push({index,fromMm,toMm,clearMm,decorCandidate:index===s.decorGapIndex});
   levels.push({index:index+1,bottomMm:toMm,topMm:toMm+s.faceMm});
  }
  const screenLimitMm=arcStartHeightMm-s.arcVerticalEnvelopeMm;
  const clearanceMm=screenLimitMm-levels[levels.length-1].topMm;
  if(clearanceMm<=0)return blocked('horizontalArcClearanceNeedsReview');
  horizontalReview={levels,gaps,screenLimitMm,clearanceMm,screenOnly:true,memberLengthCandidateMm:input.innerWidthMm,memberCount:levels.length*(input.side==='gate'?2:1)};
 }
 // Geometry-only designs must explicitly opt out of infill. Reject mixed rules.
 if(noInfill){
  if(['barMm','gapMm','firstGapMm','direction','standardInnerWidthMm','standardCount','narrowGapDecor'].some(k=>rule[k]!=null))return blocked('infillRuleConflict');
  if(rule.arcType==='double'&&!integer(rule.arcClearGapMm,1,1000))return blocked('arcClearGapMissing');
  if(riseMm<=0||arcStartHeightMm<=0||maxOuterHeightMm>6000)return blocked('heightNeedsReview');
  return {version:1,...identity,status:'reviewOnly',riseMm,maxOuterHeightMm,arcStartHeightMm,arcType:rule.arcType,arcClearGapMm:rule.arcType==='double'?rule.arcClearGapMm:null,layout:{direction:'none',innerWidthMm:input.innerWidthMm,countPerLeaf:0,totalCount:0,startEdgesMm:[],leaves:input.side==='gate'?[{position:'left',leftEdgesMm:[]},{position:'right',leftEdgesMm:[]}]:null,donutGapReview:null},blankGroups:[],horizontalReview,missing:['verifiedFrameMemberLengths','approvedDrawing','decorLayout',...(horizontalReview?['verifiedArcClearance']:['horizontalStack'])],...locks};
 }
 const even=rule.direction==='even';
 const symmetric=input.side==='wicket'&&rule.direction==='symmetric';
 if(!integer(rule.barMm,1,100)||!integer(rule.gapMm,1,1000)||(!symmetric&&!even&&!integer(rule.firstGapMm,1,rule.gapMm))||((symmetric||even)&&rule.firstGapMm!=null))return blocked('spacingRuleMissing');
 if(!even&&(input.side==='gate'?rule.direction!=='centreToHinge':!['lockToHinge','hingeToLock','symmetric'].includes(rule.direction)))return blocked('layoutDirectionMissing');
 if(rule.arcType==='double'&&!integer(rule.arcClearGapMm,1,1000))return blocked('arcClearGapMissing');
 if(rule.narrowGapDecor!=null&&rule.narrowGapDecor!=='omit')return blocked('decorRuleNeedsReview');
 if(even&&((rule.standardInnerWidthMm!=null||rule.standardCount!=null)&&(!integer(rule.standardInnerWidthMm,1,5999)||!integer(rule.standardCount,1,500))))return blocked('standardCountNeedsReview');
 const minimumCount=Math.ceil((input.innerWidthMm-rule.gapMm)/(rule.barMm+rule.gapMm));
 const evenCount=input.innerWidthMm===rule.standardInnerWidthMm?rule.standardCount:Math.max(1,minimumCount);
 const evenGap=even?(input.innerWidthMm-evenCount*rule.barMm)/(evenCount+1):null;
 const pitchMm=rule.barMm+(even?evenGap:rule.gapMm);
 // Symmetric candidate: maximize bars with positive equal end clearances.
 // Preserve half-mm positions; do not silently round one edge.
 const count=even?evenCount:symmetric?Math.floor((input.innerWidthMm+rule.gapMm-1)/pitchMm):Math.floor((input.innerWidthMm-rule.firstGapMm+rule.gapMm)/pitchMm);
 const unfilledMm=even?2*evenGap:input.innerWidthMm-count*rule.barMm-(count-1)*rule.gapMm;
 const firstGapMm=even?evenGap:symmetric?unfilledMm/2:rule.firstGapMm;
 const endGapMm=unfilledMm-firstGapMm;
 if(count<1||firstGapMm<=0||endGapMm<=0||firstGapMm>rule.gapMm||endGapMm>rule.gapMm)return blocked('edgeGapNeedsReview');
 if(riseMm<=0||arcStartHeightMm<=0||maxOuterHeightMm>6000)return blocked('heightNeedsReview');
 const startEdgesMm=Array.from({length:count},(_,i)=>firstGapMm+i*pitchMm);
 // Gate coordinates measured from left inner face of each leaf.
 const leaves=input.side==='gate'?[{position:'left',leftEdgesMm:startEdgesMm.map(x=>input.innerWidthMm-x-rule.barMm).reverse()},{position:'right',leftEdgesMm:startEdgesMm.slice()}]:null;
 const total=count*(input.side==='gate'?2:1);
 const blankGroups=[{kind:'main',termination:rule.arcType==='top'?'upper':'lower',count:total,lengthMm:null}];
 if(rule.arcType==='double'&&rule.termination==='upper')blankGroups.push({kind:'insert',termination:'upper',count:total,lengthMm:null});
 // Gap review is not a decorative BOM. Full gaps are only candidates.
 let donutGapReview=null;
 if(!even&&rule.narrowGapDecor==='omit'&&rule.arcType==='double'&&rule.termination==='upper'){
  const intervals=startEdgesMm.map((x,i)=>({fromMm:i?startEdgesMm[i-1]+rule.barMm:0,toMm:x}));
  intervals.push({fromMm:startEdgesMm[count-1]+rule.barMm,toMm:input.innerWidthMm});
  donutGapReview=intervals.map(v=>({...v,widthMm:v.toMm-v.fromMm,status:v.toMm-v.fromMm===rule.gapMm?'fullGapCandidate':'omitNarrow'}));
 }
 return {version:1,...identity,status:'reviewOnly',riseMm,maxOuterHeightMm,arcStartHeightMm,arcType:rule.arcType,arcClearGapMm:rule.arcType==='double'?rule.arcClearGapMm:null,layout:{direction:rule.direction,innerWidthMm:input.innerWidthMm,barMm:rule.barMm,gapMm:even?evenGap:rule.gapMm,maxGapMm:rule.gapMm,firstGapMm,pitchMm,countPerLeaf:count,totalCount:total,remainderMm:symmetric||even?unfilledMm:endGapMm,remainderSide:symmetric||even?'both':rule.direction==='hingeToLock'?'lock':'hinge',edgeGapsMm:{startMm:firstGapMm,endMm:endGapMm},startEdgesMm,leaves,donutGapReview},blankGroups,missing:['verifiedBlankLengths','approvedDrawing','decorLayout'],...locks};
}


// Private geometric review using explicit inside-face datums. No real business norms.
export function projectCenteredPatternBand(input){
 const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
 const locks={canPurchase:false,canQuote:false,canIssue:false,canReleaseProduction:false};
 const blocked=reason=>({version:1,status:'needsVerification',reason,band:null,...locks});
 if(!input||typeof input!=='object'||Array.isArray(input)||!['gate','wicket'].includes(input.side)||typeof input.article!=='string'||!/^Арт\.[0-9]+(?:-[0-9]+|[А-ЯA-Z])?$/u.test(input.article)||typeof input.ruleRevision!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(input.ruleRevision)||Object.keys(input).some(k=>!['article','side','ruleRevision','bottomInnerMm','hingeTopInnerMm','clearGapMm','lowerFaceMm','upperFaceMm'].includes(k)))throw Error('Проверьте параметры орнамента');
 if(!integer(input.bottomInnerMm,0,6000)||!integer(input.hingeTopInnerMm,1,6000)||!integer(input.clearGapMm,1,3000)||!integer(input.lowerFaceMm,1,100)||!integer(input.upperFaceMm,1,100))return blocked('patternSurfacesNeedReview');
 const centreMm=(input.bottomInnerMm+input.hingeTopInnerMm)/2;
 const fromMm=centreMm-input.clearGapMm/2,toMm=centreMm+input.clearGapMm/2;
 const lower={bottomMm:fromMm-input.lowerFaceMm,topMm:fromMm},upper={bottomMm:toMm,topMm:toMm+input.upperFaceMm};
 if(lower.bottomMm<=input.bottomInnerMm||upper.topMm>=input.hingeTopInnerMm)return blocked('patternClearanceNeedsReview');
 return {version:1,status:'reviewOnly',article:input.article,side:input.side,ruleRevision:input.ruleRevision,centreMm,band:{fromMm,toMm,clearGapMm:input.clearGapMm,lower,upper},missing:['verifiedHingeSurfaces','articleMemberMapping','hardwareClearance','approvedDrawing'],...locks};
}


// Bind geometry evidence to the exact construction scope, not dimensions alone.
// The key is an identity check, not a signature or authorization.
export function centeredPatternConstructionKey(draft){
 const frame=Object.hasOwn(draft,'forgedFrame')?normalizeForgedFrame(draft.forgedFrame):null;
 if(!frame&&draft.hardwareSpec!==undefined&&draft.hardwareSpec!=='standard')throw Error('Проверьте фурнитуру');
 const q=artGateRequest(draft.article,draft.dimensions,draft.options);
 return JSON.stringify([1,frame?'forgedFrame':'finished',frame?.product??'set',frame?.hardware??draft.hardwareSpec??null,q.installation,q.posts]);
}

// Private adapter: bind independently reviewed hinge-side surfaces to the exact
// selected opening and panel. Never derive them from catalogue photos or a
// nominal height; never use the standard cut list for an alternate ornament.
export function projectCenteredPatternDraft(draft,evidence){
 const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 const locks={canPurchase:false,canQuote:false,canIssue:false,canReleaseProduction:false};
 const unavailable=reason=>({version:1,status:'needsVerification',reason,panels:[],...locks});
 if(!plain(draft)||!plain(draft.dimensions)||!plain(draft.options))throw Error('Требуется черновик изделия');
 const pattern=normalizePatternPosition(draft.article,draft.patternPosition);
 if(pattern!=='center-v1')return unavailable('centeredPatternNotSelected');
 const product=Object.hasOwn(draft,'forgedFrame')?normalizeForgedFrame(draft.forgedFrame).product:'set';
 const sides=product==='set'?['gate','wicket']:[product];
 const dimensions={};
 for(const side of sides)for(const suffix of ['WidthMm','HeightMm']){
  const key=side+suffix;
  if(!Number.isSafeInteger(draft.dimensions[key]))throw Error('Требуются явные размеры изделия');
  dimensions[key]=draft.dimensions[key];
 }
 artGateRequest(draft.article,dimensions,draft.options);
 const ids=product==='set'?['gateLeft','gateRight','wicket']:product==='gate'?['gateLeft','gateRight']:['wicket'];
 const constructionKey=centeredPatternConstructionKey(draft);
 if(evidence===undefined||evidence===null)return unavailable('patternPanelEvidenceMissing');
 const code=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
 if(!plain(evidence)||Object.keys(evidence).some(k=>!['version','article','product','dimensions','sourceRevision','ruleRevision','clearGapMm','panels','constructionKey'].includes(k))||evidence.version!==1||!code(evidence.sourceRevision)||!code(evidence.ruleRevision)||!plain(evidence.dimensions)||!plain(evidence.panels))throw Error('Проверьте источник геометрии');
 if(evidence.constructionKey!==constructionKey||evidence.article!==draft.article||evidence.product!==product||Object.keys(evidence.dimensions).length!==Object.keys(dimensions).length||Object.keys(dimensions).some(k=>evidence.dimensions[k]!==dimensions[k]))return unavailable('patternEvidenceMismatch');
 if(Object.keys(evidence.panels).some(k=>!ids.includes(k)))throw Error('Лишнее полотно');
 if(ids.some(id=>!Object.hasOwn(evidence.panels,id)))return unavailable('patternPanelEvidenceMissing');
 const panels=[];
 for(const id of ids){
  const side=id==='wicket'?'wicket':'gate',p=evidence.panels[id];
  if(!plain(p)||Object.keys(p).some(k=>!['bottomInnerMm','hingeTopInnerMm','lowerFaceMm','upperFaceMm'].includes(k)))throw Error('Проверьте поверхности полотна');
  // Coordinates use the bottom outer face as zero; the hinge-side inner
  // surface cannot be outside the selected nominal envelope.
  if(p.hingeTopInnerMm>=dimensions[side+'HeightMm']||p.bottomInnerMm<=0)return unavailable('patternPanelOutsideEnvelope');
  const q=projectCenteredPatternBand({article:draft.article,side,ruleRevision:evidence.ruleRevision,clearGapMm:evidence.clearGapMm,...p});
  if(q.status!=='reviewOnly')return unavailable(q.reason);
  panels.push({id,side,...q});
 }
 return {version:1,status:'reviewOnly',article:draft.article,product,patternPosition:pattern,dimensions,constructionKey,sourceRevision:evidence.sourceRevision,ruleRevision:evidence.ruleRevision,panels,missing:['articleMemberMapping','hardwareClearance','approvedDrawing','verifiedBlankLengths'],...locks};
}
