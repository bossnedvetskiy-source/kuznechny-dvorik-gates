import {mountSheetSpecFields,sheetMaterialFor} from './v2-sheet-spec.js';
import {formatMetres,parseMetres,dimensionInputAttrs,displayDimension,readDimension,measuredMetres,measuredSize} from './v2-dimension-units.js';
const METRE_FIELDS=["widthMm","heightMm","builtInWidthMm","builtInOffsetMm","rollbackFreeMm"];
// Stage 2 foundation: local customer quote only. No owner cost or wage data.
import {calculateSlidingQuote} from './sliding-gates/pricing.js';

export const PRODUCT_TYPES=Object.freeze([
  {id:'artGates',label:'Кованые ворота Арт.'},
  {id:'artFences',label:'Кованые заборы Арт.'},
  {id:'frames',label:'Каркасы ворот и калиток'},
  {id:'sliding',label:'Откатные ворота'},
  {id:'pickets',label:'Евроштакетник'},
  {id:'profileFence',label:'Забор из профнастила'},
  {id:'canopy',label:'Навесы'}
].map(Object.freeze));
// Explicit defaults match the existing sliding owner quick editor.
// No new prices or production assumptions.
export const SLIDING_DEFAULTS=Object.freeze({
  widthMm:4000,heightMm:2000,frame:'prof',tail:'square',picket:'single',centerPost:'auto',
  fill:true,paint:true,auto:false,install:true,stand:true,bolts:true,
  distance:0,discount:0,builtInWicket:false,builtInWidthMm:1000,
  builtInMode:'center',builtInOffsetMm:0,rollbackSide:'unknown',rollbackFreeMm:''
});
const enums={frame:['prof','vertical','horizontal','jalousie'],tail:['square','triangle'],picket:['single','double'],centerPost:['auto','yes','no'],builtInMode:['center','left','right']};
const bools=['fill','paint','auto','install','stand','bolts','builtInWicket'];
const mmFields=['widthMm','heightMm','builtInWidthMm','builtInOffsetMm'];
const numberFields=['distance','discount'];
const finiteNumber=v=>v!==''&&v!==null&&typeof v!=='boolean'&&Number.isFinite(Number(v));
export const SLIDING_ROLLBACK_LABELS=Object.freeze({unknown:'Не определён',left:'Влево',right:'Вправо'});
// Measured facts only. Unknown distance is not zero.
export function slidingRollbackMeasurement(input={},nominalMm=null){
 const side=Object.hasOwn(input,'rollbackSide')?input.rollbackSide:'unknown',raw=Object.hasOwn(input,'rollbackFreeMm')?input.rollbackFreeMm:'';
 if(typeof side!=='string'||!Object.hasOwn(SLIDING_ROLLBACK_LABELS,side))throw Error('Выберите сторону отката');
 if(raw!==''&&(!['string','number'].includes(typeof raw)||!finiteNumber(raw)||typeof raw==='string'&&!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)<0))throw Error('Укажите свободное место с точностью до 0,001 м');
 if(side==='unknown'&&raw!=='')throw Error('Укажите сторону измеренного отката');
 const freeMm=raw===''?null:Number(raw);
 const status=side==='unknown'?'directionUnknown':freeMm===null?'distanceUnknown':nominalMm===null?'geometryUnknown':freeMm<nominalMm?'short':'nominalFits';
 return {side,freeMm,nominalMm,status,installationVerified:false};
}
export function slidingRollbackNote(m){
 if(m.status==='directionUnknown')return 'Сторона отката не определена';
 if(m.status==='distanceUnknown')return 'Свободное место не измерено';
 if(m.status==='geometryUnknown')return 'Габарит полотна не рассчитан';
 if(m.status==='short')return 'Свободного места меньше габарита полотна на '+measuredMetres(m.nominalMm-m.freeMm)+' м';
 return 'Номинальный габарит помещается; монтажные запасы и препятствия требуют проверки';
}
export function slidingQuoteMm(input={},explicitRates){
  const state={...SLIDING_DEFAULTS,...input},errors=[];
  for(const key of mmFields){
    if(!finiteNumber(state[key])||!Number.isSafeInteger(Number(state[key]))||Number(state[key])<0)errors.push('Укажите размеры с точностью до 0,001 м.');
  }
  for(const key of numberFields)if(!finiteNumber(state[key])||Number(state[key])<0)errors.push('Доставка и скидка должны быть неотрицательными числами.');
  for(const [key,values] of Object.entries(enums))if(!values.includes(state[key]))errors.push('Некорректный вариант комплектации.');
  for(const key of bools)if(typeof state[key]!=='boolean')errors.push('Некорректный параметр комплектации.');
  try{slidingRollbackMeasurement(state)}catch(e){errors.push(e.message)}
  if(errors.length)return {errors:[...new Set(errors)],total:null,rows:[],geometry:null,configuration:null};
  const config={
    width:Number(state.widthMm)/1000,height:Number(state.heightMm)/1000,
    frame:state.frame,tail:state.tail,picket:state.picket,
    centerPost:state.centerPost==='auto'?null:state.centerPost==='yes',
    fill:state.fill,paint:state.paint,auto:state.auto,install:state.install,stand:state.stand,bolts:state.bolts,
    distance:Number(state.distance),discount:Number(state.discount),builtInWicket:state.builtInWicket,
    builtInWidth:Number(state.builtInWidthMm)/1000,builtInMode:state.builtInMode,builtInOffset:Number(state.builtInOffsetMm)/1000
  };
  // Geometry and retail pricing stay in the existing verified engine.
  const quote=calculateSlidingQuote(config,explicitRates);
  return {...quote,configuration:config,rows:quote.rows||[],siteMeasurement:slidingRollbackMeasurement(state,quote.geometry?Math.round(quote.geometry.full*1e9)/1e6:null)};
}
// Rebuild a customer-only snapshot from validated inputs, never trust a displayed total.
export function buildSlidingCalculation(input,id,now=new Date().toISOString()){
  const q=slidingQuoteMm(input);
  if(q.total===null||!q.configuration)throw new Error(q.errors.join(' ')||'Проверьте размеры');
  const config={...q.configuration};
  if(config.frame==='jalousie')config.fill=false;
  config.builtInFrameProfile=config.builtInWicket?'60x40x2':null;
  config.builtInThreshold=config.builtInWicket?'step-over':null;
  config.deliveryCost=config.distance*90;
  if(q.siteMeasurement.side!=='unknown'){config.rollbackSide=q.siteMeasurement.side;if(q.siteMeasurement.freeMm!==null)config.rollbackFreeMm=q.siteMeasurement.freeMm;}
  const names={prof:'Профнастил',vertical:'Вертикальный евроштакетник',horizontal:'Горизонтальный евроштакетник',jalousie:'Каркас под жалюзи'};
  return {id,type:'sliding',title:'Откатные ворота',total:q.total,
    summary:(config.builtInWicket?'Встроенная калитка '+config.builtInWidth+' м · ':'')+names[config.frame]+' · '+config.width+' × '+config.height+' м · '+(config.tail==='square'?'квадратный':'треугольный')+' хвостовик'+(q.siteMeasurement.side==='unknown'?'':' · откат '+SLIDING_ROLLBACK_LABELS[q.siteMeasurement.side].toLowerCase()+(q.siteMeasurement.freeMm===null?'':' · свободно '+measuredMetres(q.siteMeasurement.freeMm)+' м')),
    createdAt:now,updatedAt:now,payload:{category:'sliding-gates',productTitle:'Откатные ворота',total:q.total,deliveryPending:false,configuration:config}};
}
// Customer-safe quantities from the same geometry used by the retail engine.
// Stock counts follow the current engine's aggregate rounding, not a cutting plan.
export function slidingMaterialSummary(q){
  if(!q?.geometry||q.total===null)return null;
  const g=q.geometry,w=q.wicketQuote;
  const stock60=Math.ceil(g.tube60/6),stock20=Math.ceil(g.tube20/6);
  return {openingMm:Math.round(q.configuration.width*1000),heightMm:Math.round(q.configuration.height*1000),
    tailMm:Math.round(g.tail*1000),fullMm:Math.round(g.full*1000),beamMm:g.beam*1000,
    tube60:g.tube60,tube20:g.tube20,stock60,stock20,centerPost:g.centerPost,
    wicket:w?{widthMm:Math.round(q.wicket.width*1000),leftMm:Math.round(q.wicket.left*1000),rightMm:Math.round(q.wicket.right*1000),clearHeightMm:Math.round(w.clearHeight*1000),tube60:w.tube60Length,tube20:w.inner20Length,hinges:w.hinges,locks:w.locks}:null,
    fillDescription:q.fillDescription||''};
}
// Derived geometry only: no second set of editable dimensions or tariffs.
export function slidingDimensionModel(input={}){
 return slidingDimensionModelFromQuote(slidingQuoteMm(input));
}
function slidingDimensionModelFromQuote(q){
 if(q.errors?.length||!q.geometry||!q.configuration||q.total===null)throw Error(q.errors?.join(' ')||'Проверьте размеры');
 const g=q.geometry,c=q.configuration,mm=n=>Math.round(n*1e9)/1e6;
 const m={version:1,unit:'mm',status:'preliminary',canReleaseProduction:false,installationVerified:false,openingMm:mm(c.width),inputHeightMm:mm(c.height),frameHeightMm:mm(g.hf),frameLengthMm:mm(g.full),tailMm:mm(g.tail),tailTopMm:mm(g.tailTop),beamLengthMm:mm(g.beam),tailShape:c.tail,centerPost:g.centerPost,innerSegmentsMm:g.innerSegments.map(s=>({x1:mm(s.x1),y1:mm(s.y1),x2:mm(s.x2),y2:mm(s.y2)})),wicket:q.wicket?.valid&&q.wicketQuote?{widthMm:mm(q.wicket.width),leftMm:mm(q.wicket.left),rightMm:mm(q.wicket.right),clearHeightMm:mm(q.wicketQuote.clearHeight)}:null};
 // Separate the nominal frame envelope from the purchased stock beam.
 m.beamHeightMm=m.inputHeightMm-m.frameHeightMm;
 m.beamStockSurplusMm=m.beamLengthMm-m.frameLengthMm;
 m.rollbackEnvelopeMm=m.frameLengthMm; // Geometric reference only, no site allowances.
 if(Math.abs(m.beamHeightMm-60)>1e-6||m.beamStockSurplusMm<-1e-6)throw Error('Размеры направляющей не согласованы');
 if(![m.openingMm,m.inputHeightMm,m.frameHeightMm,m.frameLengthMm,m.tailMm,m.tailTopMm,m.beamLengthMm].every(n=>Number.isFinite(n)&&n>0)||Math.abs(m.openingMm+m.tailMm-m.frameLengthMm)>1e-6)throw Error('Габариты не согласованы');
 m.siteMeasurement=q.siteMeasurement;
 return m;
}
export function mountSlidingDimensionSheet(root,input){
 renderSlidingDimensionSheet(root,()=>slidingDimensionModel(input));
}
// The frontal frame is the pricing reference, not a mirrored physical
// installation; the measured rollback side is displayed on a separate plan.
function appendRollbackPlan(root,m){
 const r=m.siteMeasurement,known=r.side!=='unknown',metres=n=>measuredMetres(n)+' м';
 const status=document.createElement('p');status.className='kd-v2-note';status.dataset.slidingRollbackStatus=r.status;
 status.textContent=(known?SLIDING_ROLLBACK_LABELS[r.side]+' · ':'')+slidingRollbackNote(r);root.append(status);
 if(!known)return;
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 440 118');svg.setAttribute('role','img');svg.setAttribute('aria-label','План зоны отката');svg.dataset.slidingRollbackPlan=r.side;svg.style.cssText='display:block;width:100%;height:auto;background:white;max-width:720px';
 const w=m.openingMm,f=m.frameLengthMm,a=r.freeMm??0,scale=340/(w+Math.max(f,a)),left=r.side==='left',edge=left?50+Math.max(f,a)*scale:50+w*scale;
 const x=d=>edge+(left?-1:1)*d*scale;
 const add=(tag,attrs,text)=>{const el=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(text!==undefined)el.textContent=text;svg.append(el);return el};
 const segment=(d1,d2,y,color,key)=>add('line',{x1:x(d1),x2:x(d2),y1:y,y2:y,stroke:color,'stroke-width':5,'stroke-linecap':'butt',[key]:''});
 segment(-w,0,29,'#64748b','data-sliding-plan-opening');segment(0,f,61,'#2563eb','data-sliding-plan-frame');
 const arrow=x(f),sign=left?-1:1;
 add('path',{d:'M'+(arrow-sign*8)+' 54 L'+arrow+' 61 L'+(arrow-sign*8)+' 68',stroke:'#2563eb',fill:'none','stroke-width':2});
 add('text',{x:(x(-w)+x(0))/2,y:18,'font-size':11,'text-anchor':'middle',fill:'#111827'},'Проём '+metres(w));
 add('text',{x:(x(0)+x(f))/2,y:50,'font-size':11,'text-anchor':'middle',fill:'#111827'},'Полотно '+metres(f));
 add('line',{x1:x(0),x2:x(0),y1:20,y2:102,stroke:'#111827','stroke-dasharray':'3 3'});
 if(r.freeMm!==null){segment(0,a,94,r.status==='short'?'#dc2626':'#15803d','data-sliding-plan-measured');if(a===0)add('circle',{cx:x(0),cy:94,r:3,fill:'#dc2626'});add('text',{x:220,y:113,'font-size':11,'text-anchor':'middle',fill:'#111827'},'Измерено '+metres(a));}
 root.append(svg);
}
function renderSlidingDimensionSheet(root,modelSource,compact=false){
 root.replaceChildren();
 try{
  const m=modelSource(),metres=n=>measuredMetres(n)+' м';
  const note=document.createElement('p');note.className='kd-v2-note';note.textContent='Предварительный эскиз, габариты в м. Хвостовик условно слева. Направляющая показана по габариту рамы, без монтажных узлов. Не для производства.';if(!compact)root.append(note);
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox',compact?'0 0 440 164':'0 0 440 280');svg.setAttribute('role','img');svg.setAttribute('aria-label','Размерный эскиз откатных ворот');svg.dataset.slidingDimensionSvg='';svg.style.cssText='display:block;width:100%;height:auto;background:white;max-width:720px';
  const scale=Math.min(326/m.frameLengthMm,(compact?90:160)/m.inputHeightMm),x0=(440-m.frameLengthMm*scale)/2-10,y0=compact?128:214,x=n=>x0+n*scale,y=n=>y0-n*scale;
  const node=(tag,attrs,content)=>{const el=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(content!==undefined)el.textContent=content;svg.append(el);return el};
  const line=(a,b,c,d,attrs={})=>node('line',{x1:x(a),y1:y(b),x2:x(c),y2:y(d),stroke:'#20262d','stroke-width':1.8,...attrs});
  const h=m.frameHeightMm,t=m.tailMm,f=m.frameLengthMm;
  node('polygon',{points:[[0,0],[t-m.tailTopMm,h],[f,h],[f,0]].map(([a,b])=>x(a)+','+y(b)).join(' '),fill:'#f5f7fa',stroke:'#20262d','stroke-width':2});
  if(m.wicket)node('rect',{x:x(t+m.wicket.leftMm),y:y(h),width:m.wicket.widthMm*scale,height:h*scale,fill:'#dbeafe','fill-opacity':.65,stroke:'#2563eb','stroke-dasharray':'4 3'});
  line(t,0,t,h);
  if(m.tailShape==='square'){line(0,0,t,h);line(0,h,t,0)}
  if(m.centerPost)line(t+m.openingMm/2,0,t+m.openingMm/2,h);
  for(const s of m.innerSegmentsMm)line(t+s.x1,s.y1,t+s.x2,s.y2,{stroke:'#64748b','stroke-width':.9});
  node('rect',{x:x(0),y:y(0),width:f*scale,height:m.beamHeightMm*scale,fill:'#64748b',stroke:'#20262d','stroke-width':.7,'data-sliding-beam-envelope':'','data-height-mm':m.beamHeightMm,'data-length-mm':f});
  const black={stroke:'#000','stroke-width':.85,fill:'none'};
  function dim(a,b,py,edge,label){const xa=x(a),xb=x(b);node('path',{d:'M'+xa+' '+edge+'V'+(py+5)+' M'+xb+' '+edge+'V'+(py+5)+' M'+xa+' '+py+'H'+xb+' M'+(xa-3)+' '+(py+3)+'l6 -6 M'+(xb-3)+' '+(py+3)+'l6 -6',...black});node('text',{x:(xa+xb)/2,y:py-6,'text-anchor':'middle','font-size':12,fill:'#000'},label)}
  dim(t,f,y(h)-15,y(h)-2,metres(m.openingMm));dim(0,f,y0+(compact?22:26),y(-m.beamHeightMm)+3,metres(f));
  const dx=x(f)+20,ty=y(h),bottom=y(-m.beamHeightMm),cy=(ty+bottom)/2;
  node('path',{d:'M'+(x(f)+3)+' '+ty+'H'+(dx+5)+' M'+(x(f)+3)+' '+bottom+'H'+(dx+5)+' M'+dx+' '+ty+'V'+bottom,...black});
  node('text',{x:dx+13,y:cy,'text-anchor':'middle','font-size':12,fill:'#000',transform:'rotate(-90 '+(dx+13)+' '+cy+')'},metres(m.inputHeightMm));root.append(svg);
  if(compact){
   const label=document.createElement('small');label.style.color='#475569';label.textContent='Проём '+metres(m.openingMm)+' · рама '+measuredSize(f,h)+' · хвост '+metres(t)+' · общая высота '+metres(m.inputHeightMm)+'. Хвост слева условно. Не монтажный чертёж.'+(m.wicket?' Синяя зона — границы калитки по ширине.':'');root.append(label);if(m.siteMeasurement.side!=='unknown'){const info=document.createElement('p');info.className='kd-v2-note';info.dataset.slidingRollbackSummary=m.siteMeasurement.status;info.textContent=SLIDING_ROLLBACK_LABELS[m.siteMeasurement.side]+' · '+slidingRollbackNote(m.siteMeasurement);root.append(info)}return;
  }
  const rows=[['opening','Проём по расчёту',m.openingMm],['input-height','Общая высота с балкой',m.inputHeightMm],['frame-height','Высота рамы без балки',h],['beam-height','Высота направляющей',m.beamHeightMm],['tail','Хвостовик',t],['full','Полная длина рамы',f],['beam','Направляющая к закупке',m.beamLengthMm],['rollback-envelope','Габарит полотна при откате (без запаса)',m.rollbackEnvelopeMm]];
  if(m.beamStockSurplusMm>1e-6)rows.push(['beam-surplus','Разница длины балки и рамы (не раскрой)',m.beamStockSurplusMm]);
  if(m.tailShape==='triangle')rows.push(['tail-top','Верх хвостовика по формуле',m.tailTopMm]);
  if(m.wicket)rows.push(['wicket-width','Калитка · запрошенная ширина',m.wicket.widthMm],['wicket-height','Калитка · высота по прежней формуле',m.wicket.clearHeightMm],['wicket-left','От левого края полотна',m.wicket.leftMm],['wicket-right','До правого края полотна',m.wicket.rightMm]);
  for(const [key,label,value] of rows){const row=document.createElement('div');row.className='kd-product-row';row.dataset.slidingDimension=key;const name=document.createElement('span'),number=document.createElement('b');name.textContent=label;number.textContent=key==='beam-height'?String(value)+' мм':metres(value);row.append(name,number);root.append(row)}
  appendRollbackPlan(root,m);
  const limits=document.createElement('p');limits.className='kd-v2-note';limits.textContent='Направляющая на схеме условно под рамой; закупочная длина может отличаться. Габарит при откате не подтверждает наличие свободного места. Вид рамы условный; направление и свободное место показаны отдельно по замеру. Перекрытие проёма, монтажные зазоры, каретки и улавливатели требуют проверки. Внутренние линии не являются сварочными стыками.'+(m.tailShape==='triangle'?' Внутренний подкос треугольного хвостовика не показан.':'')+(m.wicket?' Синяя зона — только горизонтальные границы калитки. Размеры полотна, порог, стойки и зазоры не утверждены.':'');root.append(limits);
 }catch(error){const p=document.createElement('p');p.setAttribute('role','status');p.textContent='Эскиз недоступен: '+error.message;root.append(p)}
}
const money=n=>Number.isFinite(n)?new Intl.NumberFormat('ru-RU',{maximumFractionDigits:0}).format(n)+' ₽':'—';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=(key,label,min=0,step=1)=>'<label><span>'+(METRE_FIELDS.includes(key)?label.replace('мм','м'):label)+'</span><input '+dimensionInputAttrs(METRE_FIELDS.includes(key),'type="number" inputmode="'+(step===1?'numeric':'decimal')+'" min="'+min+'" step="'+step+'"')+' data-product-field="'+key+'"></label>';
const select=(key,label,options)=>'<label><span>'+label+'</span><select data-product-field="'+key+'">'+options.map(([v,t])=>'<option value="'+v+'">'+t+'</option>').join('')+'</select></label>';
const check=(key,label)=>'<label class="kd-product-check"><input type="checkbox" data-product-field="'+key+'"><span>'+label+'</span></label>';
export function mountProductEditor(root,{onBack,onLegacy,draft,onDraft,onReset,listTargets,onSave}={}){
  let state={...SLIDING_DEFAULTS,...draft};
  root.innerHTML='<section class="kd-product-editor" aria-label="Быстрый расчёт откатных ворот">'+
    '<button type="button" class="kd-v2-action" data-product-back>← К каталогу</button><h3>Откатные ворота</h3><p class="kd-v2-note">Расчёт по прежнему калькулятору · без заказа и контактов. Тарифы КД 2.0 не подтверждены. Габариты предварительные.</p>'+
    '<div class="kd-v2-card"><div class="kd-product-sketch" data-product-sketch></div><div class="kd-product-grid">'+
    number('widthMm','Ширина проёма, мм',500)+number('heightMm','Высота, мм',500)+
    select('frame','Тип каркаса',[['prof','Под профнастил'],['vertical','Вертикальный штакетник'],['horizontal','Горизонтальный штакетник'],['jalousie','Под жалюзи']])+
    select('tail','Хвостовик',[['square','Квадратный'],['triangle','Треугольный']])+
    select('rollbackSide','Откат (вид спереди)',[['unknown','Не определён'],['left','Влево'],['right','Вправо']])+number('rollbackFreeMm','Свободно от края проёма, м')+
    '</div><details data-sliding-live-details><summary>Размерный чертёж</summary><div data-sliding-live-sheet></div></details></div><div class="kd-v2-card"><h3>Комплектация</h3><div class="kd-product-checks">'+check('fill','Заполнение')+check('paint','Покраска')+check('stand','Станина')+check('bolts','Болты')+check('install','Монтаж')+check('auto','Автоматика')+check('builtInWicket','Встроенная калитка')+'</div>'+
    '<div class="kd-product-grid" data-product-wicket hidden>'+number('builtInWidthMm','Ширина калитки, мм',700)+select('builtInMode','Расположение',[['center','По центру'],['left','Слева'],['right','Справа']])+number('builtInOffsetMm','Отступ от края, мм')+'</div>'+
    '<details><summary>Дополнительные параметры</summary><div class="kd-product-grid">'+select('picket','Штакетник',[['single','Односторонний'],['double','Двусторонний']])+select('centerPost','Центральная стойка',[['auto','По типу каркаса'],['yes','Да'],['no','Нет']])+number('distance','Доставка, км',0,.1)+number('discount','Скидка, ₽')+'</div></details></div>'+
    '<div data-product-errors role="status"></div><details class="kd-v2-card"><summary>Материалы и габариты</summary><div data-product-materials></div><p class="kd-v2-note">Метраж по действующему расчёту. Хлысты — округление суммарного метража, не карта раскроя. Материалы калитки показаны отдельно.</p></details><details class="kd-v2-card"><summary>Состав цены</summary><div data-product-rows></div></details>'+
    '<button type="button" class="kd-v2-action primary" data-product-add>Добавить в замер</button>'+
    '<div class="kd-v2-card" data-product-targets hidden><label><span>Куда сохранить расчёт</span><select data-product-target></select></label><button type="button" class="kd-v2-action primary" data-product-confirm>Сохранить расчёт</button><button type="button" class="kd-v2-action" data-product-cancel>Отмена</button><p data-product-save-status role="status"></p></div>'+
    '<button type="button" class="kd-v2-action" data-product-legacy>Открыть действующий замер отдельно</button>'+
    '<button type="button" class="kd-v2-action" data-product-reset>Новый расчёт · сбросить параметры</button>'+
    '<div class="kd-product-total kd-v2-card"><small>Ориентировочная стоимость · не цена заказа</small><strong data-product-total aria-live="polite">—</strong></div></section>';
  const fields=[...root.querySelectorAll('[data-product-field]')];
  for(const el of fields){const k=el.dataset.productField;if(el.type==='checkbox')el.checked=state[k];else el.value=displayDimension(k,state[k],METRE_FIELDS);}
  let saving=false,currentQuote=null;
  const sketch=root.querySelector('[data-product-sketch]'),liveDetails=root.querySelector('[data-sliding-live-details]'),liveSheet=root.querySelector('[data-sliding-live-sheet]');
  function renderLiveSheet(){if(currentQuote&&liveDetails.open)renderSlidingDimensionSheet(liveSheet,()=>slidingDimensionModelFromQuote(currentQuote));else liveSheet.replaceChildren()}
  liveDetails.addEventListener('toggle',renderLiveSheet);
  function render(){
    const q=slidingQuoteMm(state);currentQuote=q;
    root.querySelector('[data-product-wicket]').hidden=!state.builtInWicket;
    renderSlidingDimensionSheet(sketch,()=>slidingDimensionModelFromQuote(q),true);
    renderLiveSheet();
    const m=slidingMaterialSummary(q),format=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(n);
    const list=m?[['Ширина проёма, м',measuredMetres(m.openingMm)],['Хвостовик, м',measuredMetres(m.tailMm)],['Общая длина, м',measuredMetres(m.fullMm)],['Балка, м',measuredMetres(m.beamMm)],['Труба 60×40, м',format(m.tube60)],['60×40, хлысты по 6 м',m.stock60],['Труба 20×20, м',format(m.tube20)],['20×20, хлысты по 6 м',m.stock20],['Центральная стойка',m.centerPost?'Да':'Нет'],...(m.fillDescription?[['Заполнение',m.fillDescription]]:[]),...(m.wicket?[['Калитка, ширина, м',measuredMetres(m.wicket.widthMm)],['Калитка, отступ слева, м',measuredMetres(m.wicket.leftMm)],['Калитка, отступ справа, м',measuredMetres(m.wicket.rightMm)],['Высота калитки по прежней формуле, м',measuredMetres(m.wicket.clearHeightMm)],['Калитка: труба 60×40, м',format(m.wicket.tube60)],['Калитка: труба 20×20, м',format(m.wicket.tube20)],['Калитка: петли, шт',m.wicket.hinges],['Калитка: замки, шт',m.wicket.locks]]:[])]:[];
    root.querySelector('[data-product-materials]').innerHTML=list.map(([label,value])=>'<div class="kd-product-row"><span>'+esc(label)+'</span><b>'+esc(value)+'</b></div>').join('');
    root.querySelector('[data-product-field="rollbackFreeMm"]').closest('label').hidden=state.rollbackSide==='unknown';
    root.querySelector('[data-product-field="builtInOffsetMm"]').closest('label').hidden=state.builtInMode==='center';
    root.querySelector('[data-product-field="picket"]').closest('label').hidden=state.frame!=='vertical';
    root.querySelector('[data-product-field="fill"]').disabled=state.frame==='jalousie';
    root.querySelector('[data-product-field="fill"]').checked=state.frame!=='jalousie'&&state.fill;
    root.querySelector('[data-product-errors]').textContent=q.errors.join(' ');
    root.querySelector('[data-product-total]').textContent=money(q.total);
    root.querySelector('[data-product-add]').disabled=q.total===null||!onSave;
    root.querySelector('[data-product-confirm]').disabled=q.total===null||saving;
    root.querySelector('[data-product-rows]').innerHTML=q.rows.map(([name,v])=>'<div class="kd-product-row"><span>'+esc(name)+'</span><b>'+money(v)+'</b></div>').join('');
  }
 const refreshSheetSpec=mountSheetSpecFields(root,{kind:'sliding',state,onChange:()=>onDraft?.({...state})});
  root.addEventListener('input',e=>{
    const el=e.target,key=el.dataset.productField;if(!Object.hasOwn(SLIDING_DEFAULTS,key))return;
    const next=el.type==='checkbox'?el.checked:readDimension(key,el.value,METRE_FIELDS);
    if(key==='rollbackSide'&&next!==state.rollbackSide){state.rollbackFreeMm='';root.querySelector('[data-product-field="rollbackFreeMm"]').value=''}
    state[key]=next;
    if(key==='frame'&&state.frame==='jalousie')state.fill=false;
if(state.sheetSpec&&state.sheetSpec.material!==sheetMaterialFor('sliding',state))delete state.sheetSpec;refreshSheetSpec();    onDraft?.({...state});
    render();
  });
  const targets=root.querySelector('[data-product-targets]'),target=root.querySelector('[data-product-target]'),status=root.querySelector('[data-product-save-status]');
  root.querySelector('[data-product-add]').addEventListener('click',async()=>{
    if(saving)return;
    targets.hidden=false;status.textContent='Загрузка замеров…';target.replaceChildren(new Option('Создать новый замер без контактов',''));
    try{for(const row of await listTargets?.()||[])target.add(new Option(row.label,row.id));status.textContent='';}catch{status.textContent='Не удалось загрузить список. Попробуйте снова.';}
  });
  root.querySelector('[data-product-cancel]').addEventListener('click',()=>{if(!saving)targets.hidden=true});
  root.querySelector('[data-product-confirm]').addEventListener('click',async()=>{
    if(saving||!onSave||slidingQuoteMm(state).total===null)return;
    saving=true;render();status.textContent='Сохраняем…';
    try{await onSave({...state},target.value);}
    catch(error){status.textContent=error?.message||'Не удалось сохранить расчёт';}
    finally{saving=false;render();}
  });
  root.querySelector('[data-product-back]').addEventListener('click',()=>onBack?.());
  root.querySelector('[data-product-legacy]').addEventListener('click',()=>onLegacy?.());
  root.querySelector('[data-product-reset]').addEventListener('click',()=>{if(window.confirm('Начать новый расчёт? Текущие параметры будут сброшены.'))onReset?.()});
  render();
}
