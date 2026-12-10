import {readBasket,basketLine} from './v2-basket.js';
import {normalizeSitePlacements} from './v2-site-geometry.js';
import {normalizeSalesDraft} from './v2-sales-draft.js';
import {prepareProposal} from './v2-proposal-preparation.js';
import {basketMaterialQuantities,preliminarySheetProcurement} from './v2-material-quantities.js';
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
// Archive the customer-facing preliminary projection, not a signed agreement or
// production BOM. Keep only the existing safe fields (no price or internal costs).
function specificationSnapshot(source,configurationRevision){
 const lines=prepareProposal(source.items).lines.map(l=>({id:l.id,kind:l.kind,title:l.title,summary:l.summary,details:structuredClone(l.details),imageName:l.imageName??null,priceRub:null,warning:l.warning??''}));
 return {version:1,configurationRevision,lines};
}
function specificationView(order){
 const current=specificationSnapshot(order.source,order.configurationRevision),saved=order.specificationSnapshot;
 if(saved===undefined||saved===null)return {status:'notArchived',lines:current.lines};
 const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
 const str=v=>typeof v==='string';
 const valid=exact(saved,['version','configurationRevision','lines'])&&saved.version===1&&saved.configurationRevision===order.configurationRevision&&Array.isArray(saved.lines)&&saved.lines.length===current.lines.length&&saved.lines.every((l,i)=>exact(l,['id','kind','title','summary','details','imageName','priceRub','warning'])&&l.id===current.lines[i].id&&l.kind===current.lines[i].kind&&str(l.title)&&str(l.summary)&&str(l.warning)&&l.priceRub===null&&(l.imageName===null||str(l.imageName))&&Array.isArray(l.details)&&l.details.every(d=>Array.isArray(d)&&d.length===2&&str(d[0])&&(str(d[1])||Number.isFinite(d[1])||typeof d[1]==='boolean')));
 if(!valid)return {status:'invalid',lines:current.lines};
 return {status:same(canonical(saved),canonical(current))?'archived':'changed',lines:structuredClone(saved.lines)};
}
const blankFinance=()=>({totalKop:null,tariffRevision:null,plannedPayments:[],actualPaidKop:null,paymentStatus:'unknown'});
export function createOrderDraft({lead:raw,survey,actor,now}){
 const lead=normalizeSalesDraft(raw);
 if(!stamp(now)||now<lead.updatedAt||!stamp(survey?.updatedAt)||now<survey.updatedAt)throw Error('Проверьте дату заказа');
 const source=snapshot(survey,lead,actor);
 // The storage namespace is separate; one deterministic draft ID per request.
 return {version:ORDER_DRAFT_VERSION,id:lead.id,leadId:lead.id,leadRevision:lead.revision,createdBy:lead.createdBy,createdAt:now,updatedAt:now,revision:1,configurationRevision:1,source,specificationSnapshot:specificationSnapshot(source,1),contractStatus:'draft',productionStatus:'blocked',fulfillmentStatus:'notScheduled',finance:blankFinance(),canIssueContract:false,canReleaseProduction:false};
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
 const sourceChanged=!same(canonical(order.source),canonical(source));
 const status=sourceChanged?'changed':specificationView(order).status;
 const changed=sourceChanged||status==='changed'||status==='invalid';
 if(!changed&&status==='archived'&&order.leadRevision===lead.revision)return structuredClone(order);
 const configurationRevision=order.configurationRevision+(changed?1:0);
 return {...structuredClone(order),source,specificationSnapshot:specificationSnapshot(source,configurationRevision),leadRevision:lead.revision,updatedAt:now,revision:order.revision+1,configurationRevision,finance:changed?blankFinance():structuredClone(order.finance)};
}
export function orderDocumentDrafts(order,actor){
 permit(actor,order.createdBy);
 if(order.version!==1||order.contractStatus!=='draft'||order.canIssueContract!==false||order.canReleaseProduction!==false)throw Error('Черновик документов недоступен');
 const specification=specificationView(order);
 const payments=normalizePaymentPlan(order.finance.plannedPayments).payments;
 const n=order.numbering;
 const number=typeof n?.number==='string'&&/^№\d{3,6}-КД\d{2}$/u.test(n.number)&&paymentDate(n.date)&&n.number.slice(-2)===n.date.slice(2,4)?n.number:null;
 const date=number?n.date:null;
 const raw=order.fulfillmentPlan;
 const current=raw&&raw.configurationRevision===order.configurationRevision&&Object.hasOwn(FULFILLMENT_MODES,raw.mode);
 const fulfillment={status:!raw?'notPlanned':current?'draft':'outdated',mode:current?raw.mode:null,date:current&&paymentDate(raw.date)?raw.date:null};
 // This is a read-only preparation checklist, not a legal template or authority.
 // Keep personal details and real financial receipts outside this projection.
 const documentReadiness=[
  ...(!number?[{key:'number',label:'Назначить номер и предполагаемую дату договора'}]:[]),
  ...(!order.source.clientId?[{key:'client',label:'Привязать клиента к заказу'}]:[]),
  {key:'parties',label:'Проверить реквизиты сторон'},
  {key:'template',label:'Утвердить текст договора, приложения и акта'},
  {key:'price',label:'Подтвердить стоимость заказа'},
  {key:'payments',label:'Согласовать график платежей с подтверждённой стоимостью'},
  {key:'specification',label:'Утвердить размеры и комплектацию'},
  {key:'terms',label:'Согласовать сроки, гарантию и условия передачи'},
  ...(!current||!fulfillment.date?[{key:'fulfillment',label:raw&&!current?'Обновить устаревший план выдачи':'Уточнить способ и дату передачи'}]:[]),
  {key:'signature',label:'Подтвердить полномочия и порядок подписания'}
 ];
 return {version:1,orderId:order.id,orderRevision:order.revision,configurationRevision:order.configurationRevision,status:'internalDraft',watermark:'ЧЕРНОВИК · НЕ ДОГОВОР',specificationStatus:specification.status,documentReadiness,documents:[
  {type:'contract',title:'Договор · проект',number,date,totalKop:null,payments,fulfillment,clientLinked:Boolean(order.source.clientId),signedAt:null},
  {type:'appendix',title:'Приложение · комплектация',number,lines:specification.lines},
  {type:'acceptance',title:'Акт · проект',number,actualAt:null,signedAt:null,accepted:null}
 ],canIssue:false,canReleaseProduction:false};
}

// Scope preview only: roles are candidate qualifications, not assignees.
 // Omit unselected operations; explicitly identify unspecified legacy options.
function draftWorkScope(kind,d){
 const operations=[],needsReview=[];
 const include=(operation,eligibleRoles,scope=null)=>operations.push({operation,eligibleRoles,scope,assigneeId:null,tariffRevision:null,amountKop:null});
 const flag=(selected,operation,eligibleRoles,scope=null)=>{
  if(selected===true)include(operation,eligibleRoles,scope);
  else if(selected!==false)needsReview.push(operation);
 };
 const filling=v=>v==='open'||v==='none'?false:['sheet','single','chess','horizontal'].includes(v)?true:null;
 const mount=v=>v==='included'?true:v==='excluded'?false:null;
 const fabrication=(roles,scope=null)=>include('fabrication',roles,scope);
 switch(kind){
 case 'artGates':
  fabrication(['welder','master'],d.forgedFrame?.product??'set');
  if(d.hardwareSpec==='standard')operations[operations.length-1].hardwareSpec='standard';
  flag(d.forgedFrame?d.forgedFrame.paint:d.paintSpec?d.paintSpec.mode!=='none':null,'painting',['painter']);
  if(d.paintSpec&&d.paintSpec.mode!=='none'){operations.find(op=>op.operation==='painting').paintSpec={...d.paintSpec};if(!d.paintSpec.color)needsReview.push('painting');}
  flag(filling(d.fill),'sheathing',['sheather'],d.fill??null);
  flag(d.options.installation,'installation',['contractor']);
  break;
 case 'artFences':
  fabrication(['welder'],'section');
  flag(d.paint,'painting',['painter']);
  flag(filling(d.fill),'sheathing',['sheather'],d.fill);
  flag(d.install,'installation',['contractor']);
  break;
 case 'frames':
  fabrication(['welder','master'],d.product);
  flag(d.paint,'painting',['painter']);
  flag(filling(d.fill),'sheathing',['sheather'],d.fill);
  flag(['set','gate','wicket','builtIn'].includes(d.installation)?true:d.installation==='none'?false:null,'installation',['contractor'],d.installation);
  break;
 case 'sliding':
  fabrication(['welder','master'],'sliding');
  flag(d.paint,'painting',['painter']);
  flag(d.frame==='jalousie'?false:d.fill,'sheathing',['sheather'],d.frame);
  flag(d.install,'installation',['contractor']);
  if(d.auto===true)needsReview.push('automation');
  break;
 case 'canopy':
  fabrication(['master'],'trusses');
  flag(d.paint,'painting',['painter']);
  if(d.coverage!=='Без покрытия')needsReview.push('roofing');
  flag(mount(d.installationScope),'installation',['contractor']);
  break;
 case 'profileFence':
  needsReview.push('fabrication','painting','sheathing');
  flag(mount(d.installationScope),'installation',['contractor']);
  break;
 case 'pickets':
  needsReview.push('fabrication','painting','sheathing','installation');
  break;
 }
 // No inferred sequence for painting/filling or automatic assignment,
 // acceptance, payroll, stock movement or dispatch.
 return {operations,needsReview,sequenceConfirmed:false,canAssign:false,canAccrue:false};
}

// Owner-only DEV readiness preview. A requirement is not an approved drawing,
// and cannot release an order. Use the saved normalized configuration only.
export function orderDrawingRequirements(order,actor){
 if(actor?.role!=='owner'||!validId(actor.id)||order?.version!==1||!validId(order.id)||!Number.isSafeInteger(order.configurationRevision)||order.configurationRevision<1||order.contractStatus!=='draft'||order.productionStatus!=='blocked'||order.canReleaseProduction!==false||order.canIssueContract!==false)throw Error('Проверка чертежей недоступна');
 const raw=order.source?.items,items=readBasket(raw);
 if(!Array.isArray(raw)||!items.length||items.length!==raw.length)throw Error('Проверьте сохранённую комплектацию');
 const quantities=basketMaterialQuantities(items),sheets=preliminarySheetProcurement(items);
 const byId=new Map(quantities.lines.map(line=>[line.id,line]));
 const rows=items.map(({id,kind,draft:d})=>{
  const summary=basketLine(kind,d).summary;
  let source='unconfirmed',category=kind,article=null,variant=null,status='sourcePolicyPending';
  if(kind==='artGates'||kind==='artFences'){
   source='articleDrawing';category=d.forgedFrame?'artFrames':kind;
   article=d.article.trim()||null;
   variant=kind==='artFences'?'section':d.forgedFrame?.product??'set';
   status=article?'drawingMissing':'articleMissing';
  }else if(['frames','sliding','canopy'].includes(kind)){
   source='generated2D';variant=kind==='frames'?d.product:kind==='sliding'?'sliding':'trusses';
   status='geometryApprovalPending';
  }
  const work=draftWorkScope(kind,d);
  // Structured identity avoids concatenation collisions and binds the prospective
  // task to exactly one order configuration. Not an issued task or payroll key.
  for(const op of work.operations){op.operationRef={orderId:order.id,configurationRevision:order.configurationRevision,itemId:id,operation:op.operation};op.costGroup=op.operation==='installation'?'installation':op.operation==='sheathing'?'processing':'wages';}
  const material=byId.get(id);
  if(!material||material.kind!==kind)throw Error('Ведомость не соответствует позиции заказа');
  const materials={configurationRevision:order.configurationRevision,itemId:id,status:'preliminary',rows:material.rows,missing:material.missing,sheets:sheets.rows.filter(r=>r.itemId===id),complete:false,canPurchase:false};
  return {itemId:id,category,article,variant,summary,source,status,...(kind==='artGates'&&d.patternPosition==='center-v1'?{patternPosition:d.patternPosition}:{}),drawingId:null,drawingRevision:null,work,materials,canReleaseProduction:false};
 });
 return {version:1,orderId:order.id,configurationRevision:order.configurationRevision,rows,canReleaseProduction:false};
}

const paymentDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
export function normalizePaymentPlan(rows,totalKop=null){
 if(!Array.isArray(rows)||rows.length>24||totalKop!==null&&(!Number.isSafeInteger(totalKop)||totalKop<=0))throw Error('Проверьте график платежей');
 let sum=0;const ids=new Set();
 const payments=rows.map(r=>{
  if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).some(k=>!['id','label','dueDate','amountKop'].includes(k))||!validId(r.id)||ids.has(r.id)||typeof r.label!=='string'||!r.label.trim()||r.label.trim().length>120||r.dueDate!==null&&!paymentDate(r.dueDate)||r.amountKop!==null&&(!Number.isSafeInteger(r.amountKop)||r.amountKop<=0))throw Error('Проверьте платёж');
  ids.add(r.id);sum+=r.amountKop??0;if(!Number.isSafeInteger(sum))throw Error('Сумма слишком велика');
  return {id:r.id,label:r.label.trim(),dueDate:r.dueDate,amountKop:r.amountKop};
 });
 if(totalKop!==null&&sum>totalKop)throw Error('План превышает сумму заказа');
 const complete=totalKop!==null&&payments.length>0&&payments.every(r=>r.amountKop!==null&&r.dueDate!==null)&&sum===totalKop;
 return {payments,knownSubtotalKop:payments.some(r=>r.amountKop!==null)?sum:null,complete};
}
export function changeOrderPaymentPlan(order,{rows,actor,expectedRevision,now}){
 permit(actor,order.createdBy);
 if(order.version!==1||order.contractStatus!=='draft'||order.canIssueContract!==false||order.canReleaseProduction!==false||order.revision!==expectedRevision||!Number.isSafeInteger(expectedRevision)||expectedRevision<1||expectedRevision>=Number.MAX_SAFE_INTEGER||!stamp(now)||now<order.updatedAt||order.finance.totalKop!==null||order.finance.actualPaidKop!==null)throw Error('Черновой график недоступен');
 const plan=normalizePaymentPlan(rows);
 if(same(canonical(plan.payments),canonical(order.finance.plannedPayments)))return structuredClone(order);
 return {...structuredClone(order),revision:order.revision+1,updatedAt:now,finance:{...order.finance,plannedPayments:plan.payments}};
}

export const FULFILLMENT_MODES=Object.freeze({pickup:'Самовывоз',delivery:'Доставка',installation:'Монтаж'});
function installationRequested(items){
 return items.some(({kind,draft:d})=>kind==='frames'?['set','gate','wicket','builtIn'].includes(d.installation):kind==='artGates'?d.options?.installation===true:['artFences','sliding'].includes(kind)?d.install===true:['profileFence','canopy'].includes(kind)?d.installationScope==='included':false);
}
export function changeOrderFulfillmentPlan(order,{plan,actor,expectedRevision,now}){
 permit(actor,order.createdBy);
 if(actor.role!=='owner'||order.version!==1||order.contractStatus!=='draft'||order.productionStatus!=='blocked'||order.canIssueContract!==false||order.canReleaseProduction!==false||order.revision!==expectedRevision||!Number.isSafeInteger(expectedRevision)||expectedRevision<1||expectedRevision>=Number.MAX_SAFE_INTEGER||!stamp(now)||now<order.updatedAt)throw Error('Черновой план выдачи недоступен');
 let next=null;
 if(plan!==null){
  if(!plan||typeof plan!=='object'||Array.isArray(plan)||Object.keys(plan).some(k=>!['mode','date','responsible'].includes(k))||!Object.hasOwn(FULFILLMENT_MODES,plan.mode)||plan.date!==null&&!paymentDate(plan.date)||typeof plan.responsible!=='string'||plan.responsible.trim().length>120)throw Error('Проверьте план выдачи');
  if(plan.mode==='installation'&&!installationRequested(order.source.items))throw Error('Монтаж не выбран в комплектации. Уточните состав заказа');
  next={mode:plan.mode,date:plan.date,responsible:plan.responsible.trim(),configurationRevision:order.configurationRevision};
 }
 if(same(canonical(next),canonical(order.fulfillmentPlan??null)))return structuredClone(order);
 return {...structuredClone(order),fulfillmentPlan:next,revision:order.revision+1,updatedAt:now};
}
export function draftFulfillmentQueue(orders,actor){
 if(actor?.role!=='owner'||!validId(actor.id)||!Array.isArray(orders))return [];
 const seen=new Set();
 return orders.map(o=>{
  if(!validId(o?.id)||seen.has(o.id)||!Number.isSafeInteger(o.configurationRevision)||o.configurationRevision<1)throw Error('Проверьте версии заказов');
  seen.add(o.id);
  const p=o.fulfillmentPlan??null;
  if(p&&(!Object.hasOwn(FULFILLMENT_MODES,p.mode)||p.date!==null&&!paymentDate(p.date)||typeof p.responsible!=='string'||p.responsible.length>120||!Number.isSafeInteger(p.configurationRevision)||p.configurationRevision<1))throw Error('Проверьте сохранённый план выдачи');
  const plan=p?{mode:p.mode,date:p.date,responsible:p.responsible,configurationRevision:p.configurationRevision}:null;
  return {orderId:o.id,configurationRevision:o.configurationRevision,revision:o.revision,plan,status:!plan?'notPlanned':plan.configurationRevision!==o.configurationRevision?'outdated':'draft',installationAvailable:Array.isArray(o.source?.items)&&installationRequested(o.source.items),actualAt:null,canConfirmHandover:false};
 }).sort((a,b)=>(a.status==='outdated'?1:0)-(b.status==='outdated'?1:0)||(a.plan?.date??'9999-12-31').localeCompare(b.plan?.date??'9999-12-31')||a.orderId.localeCompare(b.orderId));
}

// Display only: reuse order identity and allowlisted product kinds, never create a new number.
const orderKindLabels={frames:'Каркас',sliding:'Откатные ворота',artGates:'Кованые ворота',artFences:'Кованый забор',pickets:'Евроштакетник',profileFence:'Профнастил',canopy:'Навес'};
const compactOrderId=id=>id.length>16?id.slice(0,8)+'…'+id.slice(-4):id;
export function orderIdentityLabels(orders){
 const counts=new Map(),valid=(Array.isArray(orders)?orders:[]).filter(o=>validId(o?.id));
 for(const o of valid){const key=compactOrderId(o.id);counts.set(key,(counts.get(key)||0)+1)}
 return new Map(valid.map(o=>{
  const short=compactOrderId(o.id),key=o.numbering?.number|| (counts.get(short)>1?o.id:short);
  const items=Array.isArray(o.source?.items)?o.source.items:[];
  const first=items[0]?.kind,name=Object.hasOwn(orderKindLabels,first)?orderKindLabels[first]:'Изделие';
  return [o.id,'Заказ '+key+(items.length?' · '+name+(items.length>1?' + '+(items.length-1):''):'')];
 }));
}

 // Draft numbering is a reservation, never a signed contract or a legal release.
export function changeOrderNumber(order,{date,number='',existing,actor,expectedRevision,now}){
 permit(actor,order.createdBy);
 if(actor.role!=='owner'||order.version!==1||order.contractStatus!=='draft'||order.canIssueContract!==false||order.canReleaseProduction!==false||order.productionStatus!=='blocked'||order.revision!==expectedRevision||!Number.isSafeInteger(expectedRevision)||expectedRevision<1||expectedRevision>=Number.MAX_SAFE_INTEGER||!stamp(now)||now<order.updatedAt)throw Error('Изменение номера недоступно');
 if(!paymentDate(date)||!/^20\d{2}-/.test(date)||typeof number!=='string'||!Array.isArray(existing))throw Error('Укажите предполагаемую дату договора');
 const year=date.slice(0,4),suffix=year.slice(-2),pattern=/^№(\d{3,6})-КД(\d{2})$/u;
 const used=new Map();let highest=0;
 for(const o of existing){
  const n=o?.numbering;if(!n)continue;
  const m=pattern.exec(n.number);
  if(!paymentDate(n.date)||!m||m[2]!==n.date.slice(2,4)||Number(m[1])<1||m[1]!==String(Number(m[1])).padStart(3,'0')||!validId(o.id))throw Error('Проверьте реестр номеров');
  const key=n.number,prior=used.get(key);
  if(prior&&prior!==o.id)throw Error('В реестре обнаружены повторные номера');
  used.set(key,o.id);
  if(n.date.slice(0,4)===year)highest=Math.max(highest,Number(m[1]));
 }
 let value=number.trim().toUpperCase();
 if(!value){if(highest>=999999)throw Error('Достигнут предел нумерации');value='№'+String(highest+1).padStart(3,'0')+'-КД'+suffix}
 const m=pattern.exec(value);
 if(!m||m[2]!==suffix||Number(m[1])<1||m[1]!==String(Number(m[1])).padStart(3,'0'))throw Error('Формат №001-КД'+suffix+'; год должен совпадать с датой договора');
 if(used.has(value)&&used.get(value)!==order.id)throw Error('Этот номер уже использован другим заказом');
 const next={number:value,date};
 if(same(next,order.numbering))return structuredClone(order);
 return {...structuredClone(order),numbering:next,revision:order.revision+1,updatedAt:now};
}
