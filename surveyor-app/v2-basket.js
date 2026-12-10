import {measuredMetres,measuredSize} from './v2-dimension-units.js';
import {SLIDING_DEFAULTS,slidingQuoteMm,PRODUCT_TYPES,SLIDING_ROLLBACK_LABELS,slidingRollbackNote} from './v2-product-editor.js';
import {SWING_DEFAULTS,swingFramePlan,SERIAL_PURPOSE_LABELS} from './v2-swing-frame.js';
import {ART_GATE_STANDARD,artGateRequest,FORGED_FRAME_LABEL,FORGED_PRODUCT_LABELS,artGatePaintLabel} from './v2-art-gates.js';
import {ART_FENCE_DEFAULTS,artFencePlan} from './v2-art-fences.js';
import {PICKET_DEFAULTS,PICKET_SIDES,PICKET_CORNERS,picketSitePlan} from './v2-pickets.js';
import {PROFILE_FENCE_DEFAULTS,profileFencePlan} from './v2-profile-fence.js';
import {CANOPY_DEFAULTS,canopyPlan} from './v2-canopy.js';
import {normalizeBasketDraft,BASKET_LIMIT} from './v2-basket-input.js';
export {normalizeBasketDraft,BASKET_LIMIT};
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const dims=measuredSize;
export function basketLine(kind,input){
 const draft=normalizeBasketDraft(kind,input);
 let q,summary='',referenceRub=null,warning='';
 switch(kind){
  case 'sliding':
   q=slidingQuoteMm(draft);
   if(q.total===null||!q.configuration)throw Error(q.errors?.join(' ')||'Проверьте параметры ворот');
   if(Number.isSafeInteger(q.total)&&q.total>0)referenceRub=q.total;
   summary=dims(draft.widthMm,draft.heightMm)+(draft.builtInWicket?' · встроенная калитка':'');
   if(q.siteMeasurement.side!=='unknown'){summary+=' · откат '+SLIDING_ROLLBACK_LABELS[q.siteMeasurement.side].toLowerCase();if(q.siteMeasurement.freeMm!==null)summary+=' · свободно '+measuredMetres(q.siteMeasurement.freeMm)+' м';warning=slidingRollbackNote(q.siteMeasurement)}
   break;
  case 'frames':
   q=swingFramePlan(draft);
   summary=[draft.product!=='wicket'?'Ворота '+dims(draft.gateWidthMm,draft.gateHeightMm):'',draft.product!=='gate'?(draft.product==='wicket'?'Калитка ':draft.wicketType==='builtIn'?'встроенная калитка ':'отдельная калитка ')+dims(draft.wicketWidthMm,draft.wicketHeightMm):''].filter(Boolean).join(' · ');
   if(q.builtInPlacement){
    const p=q.builtInPlacement;
    summary+=' · '+(p.wicketSide==='left'?'левая':'правая')+' створка · '+(p.wicketPositionMode==='center'?'по центру':'отступ '+measuredMetres(p.offsetMm)+' м от края со стороны петель');
    if(p.heightMode==='fullHeight')summary+=' · на всю высоту';
    summary+=' · '+SERIAL_PURPOSE_LABELS[draft.purpose]+' · '+draft.profile.replaceAll('x','×');
    if(q.builtInGeometry)summary+=' · зона со стойками';
    warning=q.builtInGeometry&&q.cutRegister.geometryComplete?'Геометрический метраж; раскрой и цена не утверждены':'Предварительно: материал и цена не рассчитаны';
   }else if(q.serialGeometry){
    summary+=' · '+SERIAL_PURPOSE_LABELS[draft.purpose]+' · '+draft.profile.replaceAll('x','×');
    warning='Предварительная конструкция: раскрой и цена не подтверждены';
   }else if(q.builtIn){warning='Прежняя схема встроенной калитки: конструкция и цена не подтверждены';}
   break;
  case 'artGates':{
   const f=draft.forgedFrame;
   summary=f?[draft.article,FORGED_PRODUCT_LABELS[f.product],...(f.product!=='wicket'?[dims(draft.dimensions.gateWidthMm,draft.dimensions.gateHeightMm)]:[]),...(f.product!=='gate'?['калитка '+dims(draft.dimensions.wicketWidthMm,draft.dimensions.wicketHeightMm)]:[]),f.paint?'С покраской':'Без покраски',draft.fill==='sheet'?'Профнастил':'Без заполнения'].join(' · '):draft.article+' · '+dims(draft.dimensions.gateWidthMm,draft.dimensions.gateHeightMm)+' · калитка '+dims(draft.dimensions.wicketWidthMm,draft.dimensions.wicketHeightMm);
   if(draft.paintSpec)summary+=' · '+artGatePaintLabel(draft.paintSpec);
   if(draft.hardwareSpec==='standard')summary+=' · стандартная фурнитура';
   if(f)warning='Каркас: цена и производственная спецификация не подтверждены';
   if(draft.patternPosition==='center-v1'){summary+=' · узор по центру';warning=[warning,'Индивидуальный чертёж и цена требуют проверки'].filter(Boolean).join(' · ')}break;
  }
  case 'artFences':q=artFencePlan(draft);summary=Number(draft.count)+' секц. · '+dims(draft.sectionWidthMm,draft.heightMm)+(draft.article?' · '+draft.article:'');if(!draft.article.trim())warning='Уточнить модель секции';break;
  case 'pickets':q=picketSitePlan(draft.sides,draft.corners);summary=Object.keys(draft.sides).length+' сторон · '+measuredMetres(Object.values(draft.sides).reduce((n,s)=>n+Number(s.lengthMm),0))+' м';if(q.summary&&!q.summary.approved)warning='Подтвердить раскладку без подрезки';break;
  case 'profileFence':q=profileFencePlan(draft);summary=dims(draft.lengthMm,draft.heightMm);break;
  case 'canopy':q=canopyPlan(draft);summary=dims(draft.widthMm,draft.lengthMm)+' · '+draft.coverage;break;
 }
 if(q?.errors?.length)throw Error(q.errors.join(' '));
 return {kind,draft,summary,referenceRub,warning,priceStatus:'unconfirmed'};
}
// Persist inputs only. Rebuild summaries and indicative prices, never restore a cached total.
export function readBasket(raw){
 if(!Array.isArray(raw))return [];
 const result=[],ids=new Set();
 for(const row of raw.slice(0,BASKET_LIMIT)){
  try{
   if(!plain(row)||typeof row.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(row.id)||ids.has(row.id))continue;
   const {kind,draft}=basketLine(row.kind,row.draft);ids.add(row.id);result.push({id:row.id,kind,draft});
  }catch{}
 }
 return result;
}
export function basketSummary(items){
 const lines=items.map(row=>{try{return {id:row.id,...basketLine(row.kind,row.draft)}}catch(e){return {id:row.id,kind:row.kind,error:e.message,referenceRub:null,priceStatus:'unconfirmed'}}});
 return {lines,count:lines.length,unpriced:lines.filter(r=>r.referenceRub===null).length,unconfirmed:lines.length,referenceSubtotal:lines.reduce((n,r)=>n+(r.referenceRub??0),0),total:null};
}
export function mountBasket(root,items,{onBack,onEdit,onRemove,onClear}={}){
 const q=basketSummary(items),money=n=>new Intl.NumberFormat('ru-RU').format(n)+' ₽';
 root.innerHTML='<section class="kd-product-editor"><button type="button" class="kd-v2-action" data-basket-back>+ Добавить изделие</button><h3>Черновик сметы</h3><p class="kd-v2-note">Тестовый черновик · без подтверждённых цен</p><div data-basket-lines></div><div class="kd-v2-card" data-basket-total role="status"></div></section>';
 const list=root.querySelector('[data-basket-lines]');
 for(const row of q.lines){
  const card=document.createElement('div');card.className='kd-v2-card';card.dataset.basketLine=row.id;
  const title=document.createElement('b');title.textContent=row.draft?.forgedFrame?FORGED_FRAME_LABEL:PRODUCT_TYPES.find(p=>p.id===row.kind)?.label||'Изделие';
  const description=document.createElement('p');description.textContent=row.error||row.summary;
  const price=document.createElement('small');price.textContent=row.referenceRub===null?'Цена не рассчитана':'Ориентир: '+money(row.referenceRub)+' · не подтверждён';
  card.append(title,description,price);
  if(row.warning){const w=document.createElement('p');w.textContent=row.warning;card.append(w)}
  const buttons=document.createElement('div');buttons.className='kd-v2-grid two';
  for(const [action,label,callback] of [['edit','Изменить',onEdit],['remove','Удалить',onRemove]]){
   const b=document.createElement('button');b.type='button';b.className='kd-v2-action';b.dataset['basket'+(action==='edit'?'Edit':'Remove')]=row.id;b.textContent=label;b.onclick=()=>callback?.(row.id);buttons.append(b);
  }
  card.append(buttons);list.append(card);
 }
 if(!q.count)list.textContent='Пока нет изделий. Добавьте первое из каталога.';
 const total=root.querySelector('[data-basket-total]');
 total.textContent='Позиций: '+q.count+' · Без цены: '+q.unpriced+'. '+(q.referenceSubtotal?'Ориентир: '+money(q.referenceSubtotal)+'. ':'')+'Итог сметы не рассчитан.';
 root.querySelector('[data-basket-back]').onclick=()=>onBack?.();
 if(q.count&&onClear){const clear=document.createElement('button');clear.type='button';clear.className='kd-v2-action kd-v2-clear';clear.dataset.basketClear='';clear.textContent='Очистить смету';clear.onclick=onClear;root.querySelector('section').append(clear)}
}
