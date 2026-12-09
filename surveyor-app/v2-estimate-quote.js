import {readBasket} from './v2-basket.js';
import {artGateRequest,artGateVerifiedQuote,artGatePricingBasis} from './v2-art-gates.js';
// Read-only transport boundary. The caller must supply an authenticated provider.
// No live transport, prices or permissions are stored in this module.
const reasons={
 pricing_not_connected:'Расчёт этой категории ещё не подключён',
 excel_not_verified:'Нет проверенного импорта Excel',
 service_rate_missing:'Не задан тариф выбранной услуги',
 calculation_unavailable:'Расчёт временно недоступен',
 scope_not_confirmed:'Уточните, входит ли монтаж',
 tariff_not_approved:'Нет утверждённого тарифа',
 configuration_not_priced:'Комплектация пока не поддерживается расчётом',
 reference_not_available:'Для этих размеров нет учебного эталона. Цена не подставляется.'
};
export function estimateRequest(items){
 const rows=readBasket(items);
 if(!Array.isArray(items)||!rows.length||rows.length!==items.length)throw Error('Проверьте все позиции сметы');
 return {items:rows};
}
// Complete versioned pilot only; never discard unsupported explicit options.
const unpricedArt=item=>item.kind==='artGates'&&artGatePricingBasis(item.draft)===null;
const models={sliding:['sliding'],frames:['serialFrames','simpleSwing'],pickets:['picketSite'],profileFence:['profileFence'],artFences:['artSection'],canopy:['canopy']};
function same(a,b){
 if(a===b)return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)||Array.isArray(b))return false;
 const keys=Object.keys(a);
 return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
}
function validateLine(item,row){
 const q=row.quote;
 if(q?.version!==1||q.kind!=='estimateLine'||!models[item.kind]?.includes(q.model)||q.deliveryPending!==true||!same(q.configuration,item.draft)||typeof q.tariffRevision!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(q.tariffRevision))throw Error('Некорректная модель или комплектация');
 const total=q.prices?.total;
 if(!Number.isSafeInteger(total)||total<=0)throw Error('Некорректная цена');
 const prices={total};
 if(q.model!=='picketSite'){
  for(const k of ['product','posts','installation','link']){
   const v=q.prices?.[k];if(!Number.isSafeInteger(v)||v<0)throw Error('Некорректная сумма');prices[k]=v;
  }
  if(prices.product+prices.posts+prices.installation+prices.link!==total)throw Error('Не сходится цена');
  if(item.kind==='sliding'&&(Number(item.draft.distance)!==0||Number(item.draft.discount)!==0||!item.draft.install&&prices.installation!==0||prices.posts!==0||prices.link!==0))throw Error('Проверьте услуги откатных ворот');
  if(item.kind==='profileFence'&&item.draft.installationScope==='excluded'&&prices.installation!==0)throw Error('Монтаж не входит в комплектацию');
  if(item.kind==='artFences'&&!item.draft.install&&prices.installation!==0)throw Error('Монтаж не входит в комплектацию');
 }
 if(['profileFence','canopy'].includes(item.kind)&&!item.draft.installationScope)throw Error('Монтаж не согласован');
 if(item.kind==='canopy'&&(item.draft.installationScope!=='included'||q.engineeringPending!==true))throw Error('Навес требует инженерной проверки');
 const out={id:item.id,kind:item.kind,status:'calculated',model:q.model,priceRub:total,prices,tariffRevision:q.tariffRevision,engineeringPending:item.kind==='canopy'};
 if(item.kind==='artFences'){
  if(typeof q.designRevision!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(q.designRevision))throw Error('Нет версии дизайна');
  out.designRevision=q.designRevision;
 }
 return out;
}
export function validateEstimateReply(items,reply,{referenceOnly=false}={}){
 const request=estimateRequest(items),data=reply?.estimate;
 if(typeof referenceOnly!=='boolean'||(referenceOnly?data?.referenceOnly!==true:data?.referenceOnly!==undefined&&data.referenceOnly!==false))throw Error('Источник расчёта не соответствует режиму');
 if(data?.version!==1||!Array.isArray(data.rows)||data.rows.length!==request.items.length||
    data.totalRub!==null||data.deliveryPending!==true||data.canIssue!==false||data.canReleaseProduction!==false)throw Error('Некорректный ответ расчёта сметы');
 const byId=new Map();
 for(const row of data.rows){
  if(!row||typeof row.id!=='string'||byId.has(row.id))throw Error('Некорректный состав ответа');
  byId.set(row.id,row);
 }
 const lines=request.items.map(item=>{
  const row=byId.get(item.id);
  if(!row||row.kind!==item.kind)throw Error('Состав сметы изменился');
  if(row.status==='unavailable'){
   if(row.quote!==null||!Object.hasOwn(reasons,row.reason))throw Error('Некорректное состояние цены');
   return {id:item.id,kind:item.kind,status:'unavailable',message:reasons[row.reason],priceRub:null};
  }
  if(row.status!=='calculated'||row.reason!==null)throw Error('Неизвестный расчётный модуль');
  if(item.kind!=='artGates')return validateLine(item,row);
  if(unpricedArt(item))throw Error('Комплектация пока не поддерживается расчётом');
  const basis=artGatePricingBasis(item.draft);
  if(!same(row.pricingBasis,basis))throw Error('Комплектация ответа не совпадает с запросом');
  const request=artGateRequest(item.draft.article,item.draft.dimensions,item.draft.options);
  const q=artGateVerifiedQuote(request,{quote:row.quote});
  if(typeof row.importedAt!=='string'||!Number.isFinite(Date.parse(row.importedAt)))throw Error('Нет даты импорта');
  return {id:item.id,kind:item.kind,status:'calculated',priceRub:q.prices.total,prices:q.prices,tariffRevision:q.tariffRevision,importedAt:row.importedAt,calculatedAt:q.calculatedAt,...(basis?{pricingBasis:basis}:{})};
 });
 const known=lines.filter(x=>x.status==='calculated');
 const subtotal=known.reduce((n,x)=>n+x.priceRub,0);
 if(!Number.isSafeInteger(subtotal))throw Error('Слишком большая сумма');
 return {version:1,lines,calculatedCount:known.length,unavailableCount:lines.length-known.length,calculatedSubtotalRub:known.length?subtotal:null,totalRub:null,deliveryPending:true,canIssue:false,canReleaseProduction:false,...(referenceOnly?{referenceOnly:true}:{})};
}
export async function requestEstimate(items,provider,{referenceOnly=false}={}){
 if(typeof provider!=='function')throw Error('Серверный расчёт пока не подключён');
 const request=estimateRequest(items);
 // Do not send unsupported article configurations to an older price provider.
 const eligible=request.items.filter(item=>!unpricedArt(item));
 if(eligible.length===request.items.length)return validateEstimateReply(request.items,await provider(request),{referenceOnly});
 const reply=eligible.length?await provider({items:eligible}):{estimate:{version:1,rows:[],totalRub:null,deliveryPending:true,canIssue:false,canReleaseProduction:false,...(referenceOnly?{referenceOnly:true}:{})}};
 if(eligible.length)validateEstimateReply(eligible,reply,{referenceOnly});
 const blocked=request.items.filter(unpricedArt).map(item=>({id:item.id,kind:item.kind,status:'unavailable',reason:'configuration_not_priced',quote:null}));
 return validateEstimateReply(request.items,{estimate:{...reply.estimate,rows:[...reply.estimate.rows,...blocked]}},{referenceOnly});
}

// The editor and estimate share the same strict, read-only transport.
// No local price table, fallback quote or extra configuration is allowed.
export function createArtGateQuoteProvider(estimateProvider,{referenceOnly=false}={}){
 if(typeof estimateProvider!=='function')return null;
 return async (input,selection)=>{
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Некорректный запрос');
  const canonical=artGateRequest(input.article,input,input);
  if(!same(input,canonical))throw Error('Проверьте комплектацию и размеры');
  const {article,installation,posts,...dimensions}=canonical;
  const base={article,dimensions,options:{installation,posts}};
  const item={id:'art-editor',kind:'artGates',draft:base};
  if(selection!==undefined){
   if(!artGatePricingBasis(selection)||!same(selection.article,article)||!same(selection.dimensions,dimensions)||!same(selection.options,base.options))throw Error('Проверьте комплектацию и размеры');
   const normalized=estimateRequest([{...item,draft:selection}]).items[0].draft;
   if(!same(normalized,selection))throw Error('Проверьте комплектацию и размеры');
   item.draft=normalized;
  }
  const result=await requestEstimate([item],estimateProvider,{referenceOnly});
  const line=result.lines[0];
  if(line.status!=='calculated')throw Error(line.message||'Расчёт недоступен');
  return {quote:artGateVerifiedQuote(canonical,{quote:{
   version:1,kind:'artGate',article,configuration:{...dimensions,installation,posts},
   prices:line.prices,deliveryPending:true,tariffRevision:line.tariffRevision,calculatedAt:line.calculatedAt
  }}),importedAt:line.importedAt,referenceOnly,...(line.pricingBasis?{pricingBasis:line.pricingBasis}:{})};
 };
}

// Historical sales-only control cases already in test-gate-calculator.mjs.
// This is an exact-match acceptance fixture, not a current tariff or formula.
const ART_REFERENCE_CASES=Object.freeze([
 ['Арт.6',3400,1800,1000,1800,56600],['Арт.6',3800,1800,1000,1800,61300],
 ['Арт.6',3400,2000,1000,2000,59300],['Арт.6',3400,1800,1100,1800,56900],
 ['Арт.6',4000,2000,1100,2000,65400],
 ['Арт.17С',3400,1800,1000,1800,90000],['Арт.17С',3800,1800,1000,1800,96700],
 ['Арт.17С',3400,2000,1000,2000,93900],['Арт.17С',3400,1800,1100,1800,90300],
 ['Арт.17С',4000,2000,1100,2000,102800],
 ['Арт.38',3400,1800,1000,1800,76500],['Арт.38',3800,1800,1000,1800,82600],
 ['Арт.38',3400,2000,1000,2000,80800],['Арт.38',3400,1800,1100,1800,76700],
 ['Арт.38',4000,2000,1100,2000,88500],['Арт.9-3',3800,1800,900,1800,109400]
].map(Object.freeze));
export function makeArtReferenceEstimate(input){
 const {items}=estimateRequest(input?.items);
 const rows=items.map(item=>{
  const base={id:item.id,kind:item.kind,status:'unavailable',reason:'pricing_not_connected',quote:null};
  if(item.kind!=='artGates')return base;
  if(unpricedArt(item))return {...base,reason:'configuration_not_priced'};
  const d=item.draft,request=artGateRequest(d.article,d.dimensions,d.options);
  if(request.installation||request.posts)return {...base,reason:'service_rate_missing'};
  const match=ART_REFERENCE_CASES.find(([article,gw,gh,ww,wh])=>article===request.article&&gw===request.gateWidthMm&&gh===request.gateHeightMm&&ww===request.wicketWidthMm&&wh===request.wicketHeightMm);
  if(!match)return {...base,reason:'reference_not_available'};
  const {article,...configuration}=request,product=match[5],basis=artGatePricingBasis(d);
  // Fixed fixture metadata, never a claim of a live import or verified tariff.
  return {...base,status:'calculated',reason:null,importedAt:'2026-09-01T00:00:00Z',...(basis?{pricingBasis:basis}:{}),quote:{
   version:1,kind:'artGate',article,configuration,prices:{product,installation:0,posts:0,total:product},
   deliveryPending:true,tariffRevision:'f'.repeat(64),calculatedAt:'2026-09-01T00:00:00Z'
  }};
 });
 return {estimate:{version:1,rows,totalRub:null,deliveryPending:true,canIssue:false,canReleaseProduction:false,referenceOnly:true}};
}
