import {readBasket} from './v2-basket.js';
import {normalizeSitePlacements} from './v2-site-geometry.js';
import {normalizeSalesDraft} from './v2-sales-draft.js';
import {prepareProposal} from './v2-proposal-preparation.js';
// First pass: internal DEV order draft, not an accepted contract or production release.
export const ORDER_DRAFT_VERSION=1;
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9:_-]{1,160}$/.test(v);
const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
function permit(actor,createdBy){
 if(!validId(actor?.id)||!['owner','surveyor'].includes(actor.role)||actor.role!=='owner'&&actor.id!==createdBy)throw Error('Заказ недоступен');
}
function snapshot(survey,lead,actor){
 permit(actor,lead.createdBy);permit(actor,survey?.createdBy);
 if(lead.stage==='lost'||!validId(lead.surveyId)||survey?.id!==lead.surveyId||survey.archived||survey.status!=='draft'||survey.configuration?.testOnly===true||!stamp(survey.updatedAt)||(survey.clientId||'')!==lead.clientId)throw Error('Проверьте заявку и исходный замер');
 const draft=survey.configuration?.basketDraft;
 if(draft?.version!==1||!Array.isArray(draft.items))throw Error('Нужна сохранённая смета КД 2.0');
 const items=readBasket(draft.items);
 if(!items.length||items.length!==draft.items.length)throw Error('Проверьте состав сметы');
 return {surveyId:survey.id,surveyUpdatedAt:survey.updatedAt,clientId:lead.clientId,items,sitePlacements:normalizeSitePlacements(items,draft.sitePlacements??[])};
}
const blankFinance=()=>({totalKop:null,tariffRevision:null,plannedPayments:[],actualPaidKop:null,paymentStatus:'unknown'});
export function createOrderDraft({lead:raw,survey,actor,now}){
 const lead=normalizeSalesDraft(raw);
 if(!stamp(now)||now<lead.updatedAt||!stamp(survey?.updatedAt)||now<survey.updatedAt)throw Error('Проверьте дату заказа');
 const source=snapshot(survey,lead,actor);
 // The storage namespace is separate; one deterministic draft ID per request.
 return {version:ORDER_DRAFT_VERSION,id:lead.id,leadId:lead.id,leadRevision:lead.revision,createdBy:lead.createdBy,createdAt:now,updatedAt:now,revision:1,configurationRevision:1,source,contractStatus:'draft',productionStatus:'blocked',fulfillmentStatus:'notScheduled',finance:blankFinance(),canIssueContract:false,canReleaseProduction:false};
}
export function orderSourceChanged(order,{lead:raw,survey,actor}){
 permit(actor,order.createdBy);
 const lead=normalizeSalesDraft(raw);
 if(order.version!==1||order.leadId!==lead.id||order.createdBy!==lead.createdBy)return true;
 try{return !same(canonical(order.source),canonical(snapshot(survey,lead,actor)))}catch{return true}
}
export function refreshOrderDraft(order,{lead:raw,survey,actor,expectedRevision,now}){
 permit(actor,order.createdBy);
 if(order.version!==1||order.contractStatus!=='draft'||order.canIssueContract!==false||order.canReleaseProduction!==false||order.productionStatus!=='blocked'||order.revision!==expectedRevision||!Number.isSafeInteger(expectedRevision)||expectedRevision<1||expectedRevision>=Number.MAX_SAFE_INTEGER||!Number.isSafeInteger(order.configurationRevision)||order.configurationRevision>=Number.MAX_SAFE_INTEGER||!stamp(now)||now<order.updatedAt)throw Error('Заказ изменился или закрыт для редактирования');
 const lead=normalizeSalesDraft(raw);
 if(order.leadId!==lead.id||order.createdBy!==lead.createdBy||now<lead.updatedAt||!stamp(survey?.updatedAt)||now<survey.updatedAt)throw Error('Проверьте исходную заявку');
 const source=snapshot(survey,lead,actor);
 const changed=!same(canonical(order.source),canonical(source));
 if(!changed&&order.leadRevision===lead.revision)return structuredClone(order);
 return {...structuredClone(order),source,leadRevision:lead.revision,updatedAt:now,revision:order.revision+1,configurationRevision:order.configurationRevision+(changed?1:0),finance:changed?blankFinance():structuredClone(order.finance)};
}
export function orderDocumentDrafts(order,actor){
 permit(actor,order.createdBy);
 if(order.version!==1||order.contractStatus!=='draft'||order.canIssueContract!==false||order.canReleaseProduction!==false)throw Error('Черновик документов недоступен');
 const p=prepareProposal(order.source.items);
 return {version:1,orderId:order.id,configurationRevision:order.configurationRevision,status:'internalDraft',watermark:'ЧЕРНОВИК · НЕ ДОГОВОР',documents:[{type:'contract',title:'Договор · проект',number:null,totalKop:null},{type:'appendix',title:'Приложение · комплектация',lines:p.lines},{type:'acceptance',title:'Акт · проект',signedAt:null}],canIssue:false,canReleaseProduction:false};
}
