// Local DEV sales draft contract; no customer data copied, no quote issuance.
// A request is not an order, and a draft is not a completed sale.
export const SALES_DRAFT_VERSION=1;
export const SALES_STAGES=Object.freeze(['new','contact','measurement','proposalDraft','followUp','lost']);
const fields=['id','revision','createdBy','clientId','surveyId','stage','source','description','nextContactDate','nextAction','lostReason','createdAt','updatedAt'];
const id=(v,required=false)=>typeof v==='string'&&(!required&&!v||/^[a-zA-Z0-9:_-]{1,160}$/.test(v));
const clean=(v,max)=>{if(typeof v!=='string'||v.trim().length>max)throw Error('Проверьте текст заявки');return v.trim()};
const date=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v};
const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
export function normalizeSalesDraft(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!fields.includes(k))||!id(raw.id,true)||!id(raw.createdBy,true)||!id(raw.clientId)||!id(raw.surveyId)||!Number.isSafeInteger(raw.revision)||raw.revision<1||!SALES_STAGES.includes(raw.stage)||!stamp(raw.createdAt)||!stamp(raw.updatedAt)||raw.updatedAt<raw.createdAt)throw Error('Проверьте заявку');
 const source=clean(raw.source,100),description=clean(raw.description,1000),nextAction=clean(raw.nextAction,250),lostReason=clean(raw.lostReason,250);
 if(raw.nextContactDate!==null&&!date(raw.nextContactDate)||Boolean(raw.nextContactDate)!==Boolean(nextAction))throw Error('Укажите дату и действие следующего контакта');
 if(!description&&!raw.clientId&&!raw.surveyId)throw Error('Укажите предмет обращения или клиента');
 if(['proposalDraft','followUp'].includes(raw.stage)&&!raw.surveyId)throw Error('Сначала привяжите замер');
 if(raw.stage==='lost'&&(!lostReason||raw.nextContactDate!==null)||raw.stage!=='lost'&&lostReason)throw Error('Проверьте причину отказа и следующий контакт');
 return {...raw,source,description,nextAction,lostReason};
}
export function visibleSalesDrafts(records,actor){
 if(!id(actor?.id,true)||!['owner','surveyor'].includes(actor.role))return [];
 if(!Array.isArray(records))throw Error('Проверьте список заявок');
 return records.filter(x=>actor.role==='owner'||x.createdBy===actor.id).map(normalizeSalesDraft);
}
export function changeSalesDraft(existing,patch,actor,expectedRevision,now){
 const old=normalizeSalesDraft(existing);
 if(!id(actor?.id,true)||!['owner','surveyor'].includes(actor.role)||actor.role!=='owner'&&actor.id!==old.createdBy)throw Error('Заявка недоступна');
 if(old.revision!==expectedRevision||old.revision===Number.MAX_SAFE_INTEGER)throw Error('Заявка изменилась. Обновите данные');
 if(!patch||typeof patch!=='object'||Array.isArray(patch)||Object.keys(patch).some(k=>!['clientId','surveyId','stage','source','description','nextContactDate','nextAction','lostReason'].includes(k))||!stamp(now)||now<old.updatedAt)throw Error('Проверьте изменение заявки');
 return normalizeSalesDraft({...old,...patch,revision:old.revision+1,updatedAt:now});
}
export function salesContactState(record,today){
 const r=normalizeSalesDraft(record);if(!date(today))throw Error('Проверьте дату');
 if(r.stage==='lost')return 'closed';
 if(!r.nextContactDate)return 'unscheduled';
 return r.nextContactDate<today?'overdue':r.nextContactDate===today?'today':'planned';
}
