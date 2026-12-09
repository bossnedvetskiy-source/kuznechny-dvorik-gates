import {privateSlidingQuote} from './kd-private-sliding.mjs';
// Private Node orchestration, not an HTTP endpoint. The caller must establish
// server-side authorization and supply a trusted approved revision snapshot.
// The public app must never send or receive the rate bundles.
import {normalizeBasketDraft,BASKET_LIMIT} from '../surveyor-app/v2-basket-input.js';
import {artGateRequest,artGateVerifiedQuote,artGatePricingBasis} from '../surveyor-app/v2-art-gates.js';
import {calculatePrivateSwing,calculatePrivatePickets} from './kd-private-pricing.mjs';
import {serialFramePrivateQuote} from './kd-private-serial-frame.mjs';
import {privateCanopyQuote} from './kd-private-canopy.mjs';
import {privateProfileFenceQuote,privateArtFenceQuote} from './kd-private-fences.mjs';
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function same(a,b){if(a===b)return true;if(!plain(a)||!plain(b))return false;const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]))}
const unavailable=(item,reason)=>({id:item.id,kind:item.kind,status:'unavailable',reason,quote:null});
function normalizeRequest(body){
 if(!plain(body)||!Array.isArray(body.items)||body.items.length<1||body.items.length>BASKET_LIMIT)throw Error('Нужно от 1 до 50 изделий');
 const ids=new Set();
 return body.items.map(item=>{
  if(!plain(item)||typeof item.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(item.id)||ids.has(item.id)||!plain(item.draft))throw Error('Некорректная позиция');
  ids.add(item.id);
  return {id:item.id,kind:item.kind,draft:normalizeBasketDraft(item.kind,item.draft)};
 });
}
function customerLine(item,q,model){
 const prices=q.prices||{total:q.total},total=prices.total;
 if(!Number.isSafeInteger(total)||total<=0||typeof q.tariffRevision!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(q.tariffRevision))throw Error('Некорректная сумма');
 const safe={total};
 // All-or-nothing component breakdown; picket formula currently only exposes total.
 if(model!=='picketSite'){
  const product=prices.product??prices.productRetail,posts=prices.posts??0,installation=prices.installation??0,link=prices.link??0;
  if(![product,posts,installation,link].every(v=>Number.isSafeInteger(v)&&v>=0)||product+posts+installation+link!==total)throw Error('Не сходится цена');
  Object.assign(safe,{product,posts,installation,link});
 }
 const quote={version:1,kind:'estimateLine',model,configuration:item.draft,tariffRevision:q.tariffRevision,prices:safe,deliveryPending:true};
 if(model==='artSection'){
  if(typeof q.designRevision!=='string'||!q.designRevision)throw Error('Нет версии дизайна');
  quote.designRevision=q.designRevision;quote.postProfile=q.postProfile??null;
 }
 if(model==='canopy')quote.engineeringPending=true;
 return {id:item.id,kind:item.kind,status:'calculated',reason:null,quote};
}
export async function calculatePrivateEstimate(body,{principal,tariffs,artProvider}={}){
 if(!['owner','surveyor'].includes(principal?.role)||typeof principal?.id!=='string'||!principal.id)throw Error('Нет доступа к расчёту');
 const items=normalizeRequest(body),rows=[];
 // A coherent snapshot is supplied by the trusted caller. Do not look up
 // rates again while awaiting an Art provider, or accept any client revision.
 const bundles=structuredClone(tariffs??{});
 for(const item of items){
  const d=item.draft;
  if(['canopy','profileFence'].includes(item.kind)&&!d.installationScope){rows.push(unavailable(item,'scope_not_confirmed'));continue}
  if(item.kind==='artGates'){
   const basis=artGatePricingBasis(d);
   if(basis===null){rows.push(unavailable(item,'configuration_not_priced'));continue}
   if(typeof artProvider!=='function'){rows.push(unavailable(item,'pricing_not_connected'));continue}
   try{
    const request=artGateRequest(d.article,d.dimensions,d.options),reply=await artProvider(request,basis?structuredClone(d):undefined);
    if((reply?.referenceOnly!==undefined&&reply.referenceOnly!==false)||!same(reply?.pricingBasis,basis))throw Error('Источник или комплектация расчёта не подтверждены');
    const q=artGateVerifiedQuote(request,reply);
    if(typeof reply.importedAt!=='string'||!Number.isFinite(Date.parse(reply.importedAt)))throw Error('Нет даты импорта');
    rows.push({id:item.id,kind:item.kind,status:'calculated',reason:null,quote:q,importedAt:reply.importedAt,...(basis?{pricingBasis:basis}:{})});
   }catch{rows.push(unavailable(item,'calculation_unavailable'))}
   continue;
  }
  // Choose by requested construction, never by lower price or after a failed
  // quote. Complete workbook kits and serial products use different policies.
  const serial=item.kind==='frames'&&d.profile==='40x25x2'&&d.wicketType==='separate'&&d.fill==='none'&&d.installation==='none'&&!d.link&&d.postType==='none'&&d.diagonal==='40x25x2';
  const key=serial?'serialFrames':item.kind,bundle=Object.hasOwn(bundles,key)?bundles[key]:null;
  if(bundle?.approved!==true){rows.push(unavailable(item,'tariff_not_approved'));continue}
  try{
   let q,model;
   switch(item.kind){
    case 'sliding':q=privateSlidingQuote(d,bundle);model='sliding';break;
    case 'frames':q=serial?serialFramePrivateQuote(d,bundle):calculatePrivateSwing(d,bundle).quote;model=serial?'serialFrames':'simpleSwing';break;
    case 'pickets':q=calculatePrivatePickets(d,bundle).quote;model='picketSite';break;
    case 'profileFence':q=privateProfileFenceQuote(d,bundle,{installationScope:d.installationScope});model='profileFence';break;
    case 'artFences':q=privateArtFenceQuote(d,bundle);model='artSection';break;
    case 'canopy':q=privateCanopyQuote(d,bundle,{installationScope:d.installationScope});model='canopy';break;
    default:throw Error('Неизвестная модель');
   }
   rows.push(customerLine(item,q,model));
  }catch{rows.push(unavailable(item,'configuration_not_priced'))}
 }
 // A sum of individually calculated positions can still double-count shared
 // supports or services. Do not issue an offer or release production here.
 return {estimate:{version:1,rows,totalRub:null,deliveryPending:true,canIssue:false,canReleaseProduction:false}};
}
