import {orderIdentityLabels} from './v2-order-draft.js';
import {preliminaryOrderDemand,trainingStockSummary,TRAINING_MATERIALS,approximateMaterialBalance} from './v2-stock-training.js';
import {preliminarySheetProcurement} from './v2-material-quantities.js';
import {PRODUCT_TYPES} from './v2-product-editor.js';
const actions={count:'Инвентаризация',plan:'Запланировать закупку',receive:'Принять поставку',reserve:'Создать резерв',release:'Снять резерв',issue:'Выдать в цех',return:'Вернуть на склад'};
const quantity=(n,unit)=>n===null?'Не определено':new Intl.NumberFormat('ru-RU',{maximumFractionDigits:6}).format(n)+' '+unit;
export function mountStockBoard(dialog,{store,orderStore,actor,openOrder,initialTab='demand',orderId=null}){
 if(actor?.role!=='owner')throw Error('Склад недоступен');
 const add=(p,t,s)=>{const e=document.createElement(t);if(s!==undefined)e.textContent=s;p.append(e);return e};
 const button=(p,s,key,fn)=>{const e=add(p,'button',s);e.type='button';e.className='kd-v2-action';e.dataset[key]='';e.onclick=fn;return e};
 const root=add(dialog,'div');root.className='sheet kd-v2-sales';root.dataset.stockBoard='';
 const head=add(root,'header');head.className='sheet-head';add(head,'h2','Склад и закупки');
 let state=null,inputs=null,sheetTraining=null,demand=[],orders=[],sheetOrders=null,sheetQuery='',sheetFilter='all',busy=false,epoch=0,identities=new Map(),materialId=TRAINING_MATERIALS[0].id,tab=orderId&&initialTab!=='sheets'?'demand':initialTab;
 const close=()=>{if(!busy){if(orderId&&openOrder)openOrder(orderId);else dialog.close()}};
 button(head,orderId?'К заказу':'Закрыть','stockClose',close);dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
 add(root,'p','DEV · предварительная потребность и отдельный учебный склад. Реальные остатки и движения не подтверждены.').className='kd-v2-note';
 const status=add(root,'p');status.dataset.stockStatus='';status.setAttribute('role','status');
 const body=add(root,'div');
 const current=t=>dialog.isConnected&&t===epoch;
 async function load(){
  const t=++epoch;busy=true;body.replaceChildren();status.textContent='Загрузка…';
  try{const [saved,currentOrders,savedInputs]=await Promise.all([orderId?null:store.load(),orderStore.list(),orderId?null:store.loadInputs()]);if(!current(t))return;state=saved;inputs=savedInputs;orders=orderId?currentOrders.filter(o=>o.id===orderId):currentOrders;if(orderId&&orders.length!==1)throw Error('Заказ недоступен');sheetOrders=null;demand=preliminaryOrderDemand(orders,actor);identities=orderIdentityLabels(currentOrders);busy=false;if(tab==='sheets')await loadSheets();else if(tab==='sheetTraining')await loadSheetTraining();else{render();status.textContent=''}}
  catch(e){if(current(t)){busy=false;status.textContent=e.message;button(body,'Повторить','stockRetry',load)}}
 }
 async function commit(fn,target='legacy'){
  if(busy)return;busy=true;status.textContent='Сохранение…';
  const controls=[...body.querySelectorAll('button,input,select')],disabled=controls.map(e=>e.disabled);controls.forEach(e=>e.disabled=true);
  try{const saved=await fn();if(!dialog.isConnected)return;if(target==='inputs')inputs=saved;else if(target==='sheetTraining')sheetTraining=saved;else state=saved;busy=false;render();status.textContent='Сохранено'}
  catch(e){if(!dialog.isConnected)return;busy=false;status.textContent=e.message;controls.forEach((el,i)=>el.disabled=disabled[i]);if(!body.querySelector('[data-stock-retry]'))button(body,'Обновить данные','stockRetry',load)}
  finally{busy=false}
 }
 function select(p,label,key,options,value){
  const l=add(p,'label');l.className='field';add(l,'span',label);const e=add(l,'select');e.dataset[key]='';
  for(const [id,name] of options)e.add(new Option(name,id));if(value!==undefined)e.value=value;return e;
 }
 function renderSimple(){
  add(body,'h3','Материалы и закупки');
  add(body,'p','Учебная труба 40×25×2 · целые хлысты 6 м. Только пример ввода, не остаток предприятия.');
  const events=inputs?.events||[],s=approximateMaterialBalance({materialId:'training-bar',events,demand:null},actor);
  const c=add(body,'section');c.className='kd-v2-card';
  add(c,'p','После сверки и закупок (без производственного расхода)');
  add(c,'strong',quantity(s.estimatedBalance,'шт.')).dataset.simpleBalance='';
  add(c,'p','Расход производства пока не подключён. Доступный остаток и дефицит не определены.').dataset.simpleWarning='';
  add(c,'p','Всего внесено закупок: '+quantity(s.purchased,'шт.')).dataset.simplePurchased='';
  const form=add(body,'section');form.className='kd-v2-card';
  const action=select(form,'Действие','simpleAction',[['purchase','Внести закупку'],['count','Сверить количество']],'purchase');
  const fields=add(form,'div');
  function formFields(){
   fields.replaceChildren();
   const a=action.value,l=add(fields,'label');l.className='field';
   add(l,'span',a==='purchase'?'Количество хлыстов в партии · шт.':'Количество при сверке · шт.');
   const q=add(l,'input');q.type='text';q.inputMode='numeric';q.dataset.simpleQuantity='';
   const note=add(fields,'label');note.className='field';
   add(note,'span',a==='purchase'?'Уникальный номер учебной партии (латиница, цифры, дефис)':'Причина сверки');
   const ref=add(note,'input');ref.dataset.simpleReference='';ref.maxLength=a==='purchase'?100:250;
   button(fields,'Сохранить','simpleSubmit',()=>{
    const n=q.value.trim();
    if(!/^\d+$/.test(n)||!Number.isSafeInteger(Number(n))){status.textContent='Введите целое количество';return}
    const e={id:crypto.randomUUID(),materialId:'training-bar',kind:a,quantity:Number(n),at:new Date().toISOString(),...(a==='count'?{reason:ref.value.trim()}:{sourceId:ref.value.trim()})};
    commit(()=>store.saveInput({instanceId:inputs?.instanceId||null,expectedRevision:inputs?.revision||0,event:e}),'inputs');
   }).classList.add('primary');
  }
  action.onchange=formFields;formFields();
  const history=add(body,'details');history.dataset.simpleHistory='';add(history,'summary','История · '+events.length);
  for(const e of [...events].reverse())add(history,'p',(e.kind==='count'?'Сверка':'Закупка')+' · '+e.quantity+' шт. · '+e.at.slice(0,10)+' · '+(e.reason||e.sourceId));
 }
 async function loadSheets(){
  const t=++epoch;busy=true;sheetOrders=null;body.replaceChildren();status.textContent='Проверка комплектаций…';
  const collected=[];
  try{
   for(const order of orders){
    let rows=null,error=null,context=null;
    try{rows=preliminarySheetProcurement(order.source?.items).rows}catch(e){error=e.message}
    if(rows&&!rows.length)continue;
    try{context=await orderStore.sheetProcurementContext(order.id,order.revision)}catch(e){error=error||'Не удалось проверить исходный замер'}
    if(!current(t))return;
    if(context?.sourceStatus!=='current'||context.configurationRevision!==order.configurationRevision||context.revision!==order.revision){rows=null;error=error||'Комплектация изменилась. Обновите заказ.'}
    collected.push({orderId:order.id,configurationRevision:order.configurationRevision,context,rows,error});
   }
   if(!current(t))return;sheetOrders=collected;busy=false;render();status.textContent='';
  }catch(e){if(current(t)){busy=false;status.textContent=e.message;button(body,'Повторить','stockRetry',load)}}
 }
 function renderSheets(){
  add(body,'h3','Заказные листы');
  add(body,'p','Предварительный список по сохранённым черновикам. Оформление закупок заблокировано.');
  const controls=add(body,'div');controls.className='kd-v2-card';
  const label=add(controls,'label');label.className='field';add(label,'span','Номер заказа или адрес');
  const search=add(label,'input');search.type='search';search.value=sheetQuery;search.dataset.sheetSearch='';
  const filter=select(controls,'Материал','sheetFilter',[['all','Все'],['profileSheet','Профнастил'],['polycarbonate','Поликарбонат'],['unknown','Требует уточнения']],sheetFilter);
  button(controls,'Обновить','sheetRefresh',load);
  const list=add(body,'div');list.dataset.sheetList='';
  const metres=n=>n===null?'Уточнить':quantity(n/1000,'м');
  const names={profileSheet:'Профнастил',polycarbonate:'Поликарбонат'};
  function show(){
   list.replaceChildren();let visible=0;
   for(const item of sheetOrders||[]){
    const ctx=item.context,number=ctx?.orderNumber||null,address=ctx?.sourceStatus==='current'?ctx.address:null;
    const label=number||identities.get(item.orderId)||item.orderId;
    if(sheetQuery.trim()&&![label,address||''].join(' ').toLocaleLowerCase('ru').includes(sheetQuery.trim().toLocaleLowerCase('ru')))continue;
    const rows=(item.rows||[]).filter(r=>sheetFilter==='all'||sheetFilter==='unknown'&&(r.needsDetails||!number||!address)||r.material===sheetFilter);
    if(!rows.length&&!(item.error&&['all','unknown'].includes(sheetFilter)))continue;
    visible++;
    const card=add(list,'section');card.className='kd-v2-card';card.dataset.sheetOrder=item.orderId;
    add(card,'h4',label).dataset.sheetOrderNumber='';
    add(card,'p',address||'Адрес: уточнить').dataset.sheetAddress='';
    add(card,'small','Версия '+item.configurationRevision+' · '+(number?'Номер черновика':'Номер не назначен'));
    if(item.error)add(card,'p',item.error).dataset.sheetError='';
    for(const r of rows){
     const line=add(card,'section');line.dataset.sheetRow=r.lineKey;line.dataset.sheetItem=r.itemId;
     add(line,'h4',names[r.material]||'Уточнить заполнение');
     add(line,'small',PRODUCT_TYPES.find(x=>x.id===r.kind)?.label||'Изделие');
     add(line,'p','Цвет: '+(r.color||'Уточнить')).dataset.sheetColor='';
     add(line,'p','Длина: '+metres(r.lengthMm)).dataset.sheetLength='';
     add(line,'p','Ширина: '+metres(r.widthMm)).dataset.sheetWidth='';
     if(r.workingWidthMm!==null)add(line,'p','Рабочая ширина: '+metres(r.workingWidthMm));
     add(line,'p','Количество: '+(r.quantity===null?'Уточнить':quantity(r.quantity,'шт.'))).dataset.sheetQuantity='';
     if(r.cutLengthMm!==null)add(line,'p','Длина реза: '+metres(r.cutLengthMm));
     add(line,'p','Толщина: '+(r.thicknessMm===null?'Уточнить':quantity(r.thicknessMm,'мм')));
     if(r.material==='profileSheet'){add(line,'p','Профиль: '+(r.profile||'Уточнить'));add(line,'p','Покрытие: '+(r.coating||'Уточнить'))}
     if(r.material==='polycarbonate')add(line,'p','Тип: '+(r.polyType||'Уточнить'));
     for(const m of r.missing)add(line,'small',m);
    }
    if(!orderId&&typeof openOrder==='function')button(card,'Открыть заказ','sheetOpenOrder',()=>{if(!busy)openOrder(item.orderId)});
   }
   if(!visible)add(list,'p','Нет позиций по выбранным условиям');
  }
  search.oninput=()=>{sheetQuery=search.value;show()};filter.onchange=()=>{sheetFilter=filter.value;show()};show();
 }

 async function loadSheetTraining(){
  const t=++epoch;busy=true;body.replaceChildren();status.textContent='Загрузка учебных закупок…';
  try{const saved=await store.loadSheetTraining();if(!current(t))return;sheetTraining=saved;busy=false;render();status.textContent=''}
  catch(e){if(current(t)){busy=false;status.textContent=e.message;button(body,'Повторить','stockRetry',loadSheetTraining)}}
 }
 function renderSheetTraining(){
  add(body,'h3','Заказные листы · учебный пример');
  add(body,'p','Условные позиции, цены и закупки. Не влияет на реальные заказы, склад, деньги или себестоимость.').className='kd-v2-note';
  if(!sheetTraining){button(body,'Загрузить','sheetTrainingRefresh',loadSheetTraining);return}
  const rub=n=>n===null?'Не указано':new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(n/100);
  const parseMoney=v=>{
   const s=v.trim().replace(',','.');
   if(!/^\d+(?:\.\d{1,2})?$/.test(s))throw Error('Введите неотрицательную сумму с точностью до копейки');
   const [whole,fraction='']=s.split('.'),n=Number(whole)*100+Number(fraction.padEnd(2,'0'));
   if(!Number.isSafeInteger(n))throw Error('Сумма вне допустимого диапазона');return n;
  };
  const labels={draft:'Черновик',ready:'Сверено',ordered:'Заказано',partiallyReceived:'Частично получено',received:'Получено',needsReview:'Требует сверки'};
  const specLabel=s=>(s.material==='profileSheet'?'Профнастил':'Поликарбонат')+' · '+s.color+' · '+quantity(s.lengthMm/1000,'м')+' × '+quantity(s.widthMm/1000,'м');
  function send(r,action,fields={},revision=r.configurationRevision){
   const event={id:crypto.randomUUID(),lineId:r.id,action,configurationRevision:revision,...fields};
   commit(()=>store.saveSheetTraining({instanceId:sheetTraining.instanceId,expectedRevision:sheetTraining.revision,event}),'sheetTraining');
  }
  function field(p,label,key,mode,value=''){
   const l=add(p,'label');l.className='field';add(l,'span',label);
   const i=add(l,'input');i.type='text';i.inputMode=mode;i.value=value;i.dataset[key]='';return i;
  }
  function amountAction(p,r,action,label,max){
   if(!(max>0))return;
   const q=field(p,label,'sheetTrainingQuantity','numeric',String(max));
   button(p,action==='order'?'Зафиксировать учебный заказ':'Зафиксировать учебный приход',action==='order'?'sheetTrainingOrder':'sheetTrainingReceive',()=>{
    try{if(!/^\d+$/.test(q.value.trim())||!Number.isSafeInteger(Number(q.value))||Number(q.value)<1||Number(q.value)>max)throw Error('Введите количество от 1 до '+max);send(r,action,{quantity:Number(q.value)})}catch(e){status.textContent=e.message}
   });
  }
  for(const r of sheetTraining.rows){
   const c=add(body,'section');c.className='kd-v2-card';c.dataset.sheetTrainingLine=r.id;
   add(c,'h4',r.orderNumber+' · '+r.address);
   add(c,'p',specLabel(r.spec)+' · '+r.spec.quantity+' шт.');
   add(c,'strong',labels[r.status]).dataset.sheetTrainingStatus='';
   add(c,'small','Версия комплектации '+r.configurationRevision);
   for(const [key,label,value] of [
    ['estimate','Расчётная потребность',r.estimatedCurrentNeedKop],
    ['planned','План закупленных партий',r.plannedOrderedKop],
    ['actual','Фактическая стоимость партий',r.actualOrderedKop],
    ['variance','Отклонение факт − план',r.varianceOrderedKop]]){
     const line=add(c,'div');line.className='kd-product-row';add(line,'span',label);add(line,'b',rub(value)).dataset.sheetTrainingMetric=key;
   }
   if(r.unknownActualBatches)add(c,'small','Известная фактическая сумма: '+rub(r.knownActualKop)+' · без цены: '+r.unknownActualBatches+' партий');
   add(c,'p','Заказано '+r.ordered+' · получено '+r.received+' · ожидается '+r.remainingToReceive+' шт.').dataset.sheetTrainingCounts='';
   if(r.estimateRevision!==r.configurationRevision&&!r.batches.some(b=>b.configurationRevision===r.configurationRevision)){
    const rate=field(c,'Учебная расчётная цена за лист, ₽','sheetTrainingRate','decimal');
    button(c,'Зафиксировать расчётную цену','sheetTrainingEstimate',()=>{try{send(r,'estimate',{unitKop:parseMoney(rate.value)})}catch(e){status.textContent=e.message}});
   }
   if(r.reviewedRevision!==r.configurationRevision){
    const same=(a,b)=>a.material===b.material&&a.color===b.color&&a.lengthMm===b.lengthMm&&a.widthMm===b.widthMm;
    if(r.ordered>r.spec.quantity||r.purchasedSpec&&!same(r.purchasedSpec,r.spec))add(c,'p','Прежняя закупка не соответствует новой комплектации. Новая закупка заблокирована; требуется ручное урегулирование.').dataset.sheetTrainingConflict='';
    else button(c,'Сверить учебную комплектацию','sheetTrainingReview',()=>send(r,'review'));
   }
   if(r.remainingToOrder!==null)amountAction(c,r,'order','Заказать, листов',r.remainingToOrder);
   amountAction(c,r,'receive','Получено, листов (по прежней закупке)',r.remainingToReceive);
   for(const b of r.batches){
    const d=add(c,'details');d.dataset.sheetTrainingBatch=b.id;
    add(d,'summary','Партия · '+b.quantity+' шт. · '+rub(b.actualTotalKop));
    add(d,'p',specLabel(b.spec)+' · версия '+b.configurationRevision);
    add(d,'p','План партии: '+rub(b.estimatedTotalKop));
    const mode=select(d,'Ввести фактическую цену','sheetTrainingPriceMode',[['total','За всю партию'],['unit','За лист']],'total');
    const price=field(d,'Сумма, ₽','sheetTrainingPrice','decimal',b.actualTotalKop===null?'':String(b.actualTotalKop/100));
    mode.onchange=()=>{price.value=''};
    const reason=field(d,'Счёт / основание корректировки','sheetTrainingReason','text');reason.maxLength=250;
    button(d,'Сохранить фактическую цену','sheetTrainingActual',()=>{
     try{const amount=parseMoney(price.value),total=mode.value==='unit'?amount*b.quantity:amount;if(!Number.isSafeInteger(total))throw Error('Сумма вне допустимого диапазона');if(!reason.value.trim())throw Error('Укажите основание');send(r,'actualCost',{batchId:b.id,totalKop:total,reason:reason.value.trim()})}catch(e){status.textContent=e.message}
    });
    const h=add(d,'details');add(h,'summary','История цены · '+b.costHistory.length);
    for(const entry of b.costHistory.slice().reverse())add(h,'p',rub(entry.totalKop)+' · '+entry.reason);
   }
   const maxRev=r.id==='training-profile'?3:2;
   if(r.configurationRevision<maxRev)button(c,'Учебное изменение комплектации','sheetTrainingRevise',()=>send(r,'revise',{},r.configurationRevision+1));
  }
  button(body,'Обновить учебные закупки','sheetTrainingRefresh',loadSheetTraining);
 }
 function render(){
  body.replaceChildren();
  const tabs=add(body,'div');tabs.className='kd-v2-grid two';
  for(const [key,label] of [['demand','Потребность'],...(!orderId?[['simple','Материалы и закупки']]:[]),['sheets','Заказные листы']]){
   const b=button(tabs,label,'stockTab',()=>{if(!busy){tab=key;status.textContent='';if(tab==='sheets')loadSheets();else render()}});b.dataset.stockTab=key;b.setAttribute('aria-pressed',String(tab===key));if(tab===key)b.classList.add('primary');
  }
  if(!orderId&&typeof store.loadSheetTraining==='function'){const b=button(tabs,'Стоимость партий · учебная','stockTab',()=>{if(!busy){tab='sheetTraining';loadSheetTraining()}});b.dataset.stockTab='sheetTraining';b.setAttribute('aria-pressed',String(tab==='sheetTraining'));if(tab==='sheetTraining')b.classList.add('primary')}
  if(!orderId){const advanced=add(body,'details');add(advanced,'summary','Дополнительный учебный сценарий');
  const legacy=button(advanced,'Учебный склад','stockTab',()=>{if(!busy){tab='training';status.textContent='';render()}});legacy.dataset.stockTab='training';legacy.setAttribute('aria-pressed',String(tab==='training'));if(tab==='training')advanced.open=true;}

  if(tab==='sheetTraining'){renderSheetTraining();return}
  if(tab==='sheets'){renderSheets();return}
  if(tab==='simple'){renderSimple();return}
  if(tab==='demand'){
   add(body,'h3','Потребность по заказам');
   add(body,'p','Расход и закупочное количество — предварительные. Номенклатура не сопоставлена, резерв и закупка заблокированы.');
   if(!demand.length)add(body,'p','Нет сохранённых заказов. Создайте черновик в CRM.');
   for(const order of demand){
    const c=add(body,'details');c.className='kd-v2-card';c.dataset.stockDemandOrder=order.orderId;c.open=Boolean(orderId);
    add(c,'summary',(identities.get(order.orderId)||'Заказ '+order.orderId)+' · версия '+order.configurationRevision+' · '+order.lines.length+' изделий').dataset.orderIdentity='';
    if(order.error)add(c,'p',order.error);
    for(const line of order.lines){
     const item=add(c,'section');item.dataset.stockDemandLine=line.itemId;
     add(item,'h4',PRODUCT_TYPES.find(x=>x.id===line.kind)?.label||'Изделие');
     if(!line.rows.length)add(item,'p','Спецификация не определена.');
     for(const r of line.rows){const row=add(item,'div');row.dataset.stockDemandRow=r.rowKey;add(row,'b',r.label);add(row,'p','Чистый расход: '+quantity(r.used,r.unit));add(row,'p','Закупка: '+quantity(r.buy,r.unit))}
     for(const missing of line.missing)add(item,'small',missing);
    }
    if(!orderId&&typeof openOrder==='function')button(c,'Открыть заказ','stockOpenOrder',()=>{if(!busy)openOrder(order.orderId)});
   }
   return;
  }
  add(body,'h3','Учебные остатки');
  add(body,'p','Только условные материалы. Хлысты учитываются целиком, отрезки не заменяют хлыст.');
  if(!state){button(body,'Создать учебный склад','stockCreate',()=>commit(()=>store.create(new Date().toISOString()))).classList.add('primary');return}
  const material=select(body,'Материал','stockMaterial',TRAINING_MATERIALS.map(m=>[m.id,m.label]),materialId);
  material.onchange=()=>{materialId=material.value;render()};
  const m=state.materials.find(x=>x.id===materialId),s=trainingStockSummary(state).find(x=>x.id===materialId);
  const counts=add(body,'div');counts.className='kd-v2-grid two';
  for(const [key,label,n] of [['onHand','В наличии',s.onHand],['reserved','В резерве',s.reserved],['free','Свободно',s.free],['incoming','Ожидается',s.incoming],['forecast','Прогноз свободного остатка',s.forecast]]){
   const c=add(counts,'div');c.className='kd-v2-card';add(c,'small',label);const value=add(c,'strong',quantity(n,s.unit));value.dataset.stockMetric=key;
  }
  const form=add(body,'section');form.className='kd-v2-card';
  const action=select(form,'Операция','stockAction',Object.entries(actions),'count');
  const fields=add(form,'div');
  function renderFields(){
   fields.replaceChildren();
   const a=action.value,l=add(fields,'label');l.className='field';add(l,'span',a==='count'?'Фактическое количество · шт.':'Количество · шт.');
   const q=add(l,'input');q.type='text';q.inputMode='numeric';q.dataset.stockQuantity='';
   let ref=null,reason=null;
   if(a==='count'){
    const l=add(fields,'label');l.className='field';add(l,'span','Причина пересчёта');reason=add(l,'input');reason.maxLength=250;reason.dataset.stockReason='';
   }else if(['receive','release','issue','return'].includes(a)){
    const options=a==='receive'?m.purchases.filter(p=>p.planned>p.received).map(p=>[p.id,'Поставка '+p.id.slice(0,8)+' · ожидается '+(p.planned-p.received)+' шт.']):m.reservations.filter(r=>a==='return'?r.issued>r.returned:r.held>0).map(r=>[r.id,'Резерв '+r.id.slice(0,8)+' · '+(a==='return'?r.issued-r.returned:r.held)+' шт.']);
    ref=select(fields,a==='receive'?'Учебная закупка':'Учебный резерв','stockReference',options.length?options:[['','Нет доступного основания']]);
   }else add(fields,'small','Будет создано новое учебное основание.');
   const submit=button(fields,'Сохранить операцию','stockSubmit',()=>{
    if(!/^\d+$/.test(q.value.trim())||!Number.isSafeInteger(Number(q.value.trim()))){status.textContent='Введите целое количество';return}
    const event={id:crypto.randomUUID(),materialId,action:a,quantity:Number(q.value.trim()),at:new Date().toISOString()};
    if(a==='count')event.reason=reason.value;
    else event.reference=ref?ref.value:crypto.randomUUID();
    commit(()=>store.move({instanceId:state.instanceId,expectedRevision:state.revision,event}));
   });
   submit.classList.add('primary');if(ref&&!ref.value)submit.disabled=true;
  }
  action.onchange=renderFields;renderFields();
  const history=add(body,'details');history.dataset.stockHistory='';add(history,'summary','Журнал движений · '+state.events.filter(e=>e.materialId===materialId).length);
  for(const e of state.events.filter(e=>e.materialId===materialId).slice().reverse())add(history,'p',actions[e.action]+' · '+e.quantity+' шт. · '+e.at.slice(0,10)+(e.reason?' · '+e.reason:''));
  button(body,'Сбросить только учебный склад','stockReset',()=>{if(confirm('Удалить учебные движения? Реальные данные не затрагиваются.'))commit(()=>store.reset(state.instanceId,state.revision,new Date().toISOString()))});
 }
 dialog.addEventListener('close',()=>{++epoch;dialog.remove()},{once:true});load();
}
