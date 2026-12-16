import {financeBusinessDate} from './v2-business-date.js';
import {orderIdentityLabels,orderDrawingRequirements} from './v2-order-draft.js';
import {TRAINING_ACTORS,visibleTrainingTasks,blockedOrderQueue,trainingActionHistory,trainingWageSummary,trainingOperationTitle} from './v2-production-training.js';
const eventTime=new Intl.DateTimeFormat('ru-RU',{timeZone:'Asia/Yekaterinburg',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const roles={owner:'Руководитель',welder:'Сварщик',painter:'Маляр',installer:'Монтажник (старый учебный маршрут)',master:'Универсальный мастер',sheather:'Зашивщик',contractor:'Директор монтажной организации'};
const states={waiting:'Ожидает назначения',assigned:'Назначено',working:'В работе',completed:'На приёмке',accepted:'Принято',blocked:'Остановлено'};
const scenarios={bare:'Каркас без покраски и монтажа',painted:'Каркас с покраской',installed:'Каркас с монтажом',complete:'Каркас с покраской и монтажом (старый учебный маршрут)',masterBatch:'Мастер: элементы, фермы и ворота',filledContractor:'Ворота с покраской, зашивкой и подрядным монтажом',unpricedSheathing:'Ворота · зашивка без установленной расценки (учебный)',filledSheathingService:'Ворота · подрядная зашивка с крепежом и монтаж'};
const actions={assign:'Назначить',start:'Начать',complete:'Передать на приёмку',accept:'Принять',return:'Вернуть на доработку',block:'Остановить',resume:'Продолжить'};
export function mountProductionBoard(dialog,{store,orderStore,actor,openOrder,orderId=null}){
 if(actor?.role!=='owner')throw Error('Цех недоступен');
 const add=(p,t,s)=>{const e=document.createElement(t);if(s!==undefined)e.textContent=s;p.append(e);return e};
 const button=(p,s,key,fn)=>{const e=add(p,'button',s);e.type='button';e.className='kd-v2-action';e.dataset[key]='';e.onclick=fn;return e};
 const root=add(dialog,'div');root.className='sheet kd-v2-sales';root.dataset.productionBoard='';
 const head=add(root,'header');head.className='sheet-head';add(head,'h2','Цех');
 let state=null,role='owner',busy=false,epoch=0,renderVersion=0,personalMonth=null,queue=[],identities=new Map(),savedOrders=new Map();
 const close=()=>{if(!busy){if(orderId&&openOrder)openOrder(orderId);else dialog.close()}};
 button(head,orderId?'К заказу':'Закрыть','productionClose',close);dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
 const note=add(root,'p','DEV · реальные задания заблокированы. Учебные действия не учитываются в производстве, оплате или складе.');note.className='kd-v2-note';
 const status=add(root,'p');status.dataset.productionStatus='';status.setAttribute('role','status');
 const body=add(root,'div');
 const current=t=>dialog.isConnected&&t===epoch;
 async function load(){
  const t=++epoch;busy=true;body.replaceChildren();status.textContent='Загрузка…';
  try{const [saved,all]=await Promise.all([orderId?null:store.load(),orderStore.list()]);if(!current(t))return;const orders=orderId?all.filter(o=>o.id===orderId):all;if(orderId&&orders.length!==1)throw Error('Заказ недоступен');state=saved;queue=blockedOrderQueue(orders,actor);savedOrders=new Map(orders.map(o=>[o.id,o]));identities=orderIdentityLabels(all);status.textContent='';busy=false;render()}
  catch(e){if(current(t)){busy=false;status.textContent=e.message;button(body,'Повторить','productionRetry',load)}}
 }
 async function commit(fn){
  if(busy)return;busy=true;status.textContent='Сохранение…';
  const controls=[...body.querySelectorAll('button,input,select')],disabled=controls.map(e=>e.disabled);controls.forEach(e=>e.disabled=true);
  try{const saved=await fn();if(!dialog.isConnected)return;state=saved;busy=false;render();status.textContent='Сохранено'}
  catch(e){busy=false;status.textContent=e.message;controls.forEach((el,i)=>el.disabled=disabled[i]);button(body,'Обновить данные','productionRetry',load)}
  finally{busy=false}
 }
 function select(p,label,key,options,value){
  const l=add(p,'label');l.className='field';add(l,'span',label);const e=add(l,'select');e.dataset[key]='';
  for(const [id,name] of Object.entries(options))e.add(new Option(name,id));e.value=value;return e;
 }
 function renderPersonal(){
  const selected=role,version=renderVersion,card=add(body,'section');card.className='kd-v2-card';card.dataset.productionPersonalSettlement='';
  add(card,'h3',selected==='contractor'?'Мои расчёты · учебные':'Мои выплаты · учебные');
  add(card,'small',selected==='installer'?'Старый учебный монтаж: начисления этого маршрута не включаются в финансовый архив. Для расчётов с монтажной организацией выберите роль директора подрядчика.':'Все сохранённые учебные начисления и выплаты по вашим работам, включая предыдущие маршруты. Не реальные деньги.');
  const content=add(card,'div');content.setAttribute('role','status');
  const currentView=()=>dialog.isConnected&&card.isConnected&&version===renderVersion&&role===selected;
  const money=n=>n===null?'Не определено':new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(n/100);
  const title=r=>trainingOperationTitle(r.operationId);
  async function refresh(){
   content.replaceChildren();add(content,'p','Загрузка…');
   try{
    const s=await store.loadPersonalSettlement(TRAINING_ACTORS[selected]);if(!currentView())return;content.replaceChildren();
    for(const [k,l] of [['totalAccruedKop','Начислено'],['paidKop','Выплачено'],['totalRemainingKop','Осталось получить']]){const row=add(content,'p',l+': ');add(row,'b',money(s[k])).dataset.personalMetric=k}
    if(s.unappliedAdvanceKop>0)add(content,'p','Незачтённый аванс: '+money(s.unappliedAdvanceKop));
    if(!s.rows.length)add(content,'p','Нет начислений в архиве.');
    if(s.unknownCount)add(content,'p','Есть начисления с неизвестной суммой: '+s.unknownCount);
    const history=add(content,'details');history.dataset.personalAccruals='';add(history,'summary','Начисления · '+s.rows.length);
    for(const r of s.rows){const row=add(history,'p',title(r)+' · '+eventTime.format(new Date(r.acceptedAt))+' · '+money(r.amountKop)+' · остаток '+money(r.remainingKop));row.dataset.personalAccrual=r.operationId}
    const paid=add(content,'details');paid.dataset.personalPayments='';const paymentEntries=s.paymentHistory??s.payments.map(p=>({...p,kind:'operation',allocations:[p]}));add(paid,'summary','Выплаты · '+paymentEntries.length);
    for(const p of paymentEntries.slice().reverse()){
     const d=add(paid,'details');d.dataset.personalPaymentGroup=p.id;
     add(d,'summary',(p.kind==='advance'||p.kind==='advanceCredit'?'Аванс':p.kind==='final'?'Окончательный расчёт':'Выплата по наряду')+(p.month?' · '+p.month:'')+' · '+eventTime.format(new Date(p.paidAt))+' · '+money(p.amountKop));
     for(const a of p.allocations)add(d,'p',title(a)+' · '+money(a.amountKop));
    }
   }catch(e){if(currentView()){content.replaceChildren();add(content,'p','Не удалось получить историю. Обновите данные.')}} 
  }

  if(selected!=='contractor'&&!(selected==='sheather'&&state?.scenario==='filledSheathingService')&&typeof store.loadPersonalPayrollMonth==='function'){
   const monthly=add(card,'section');monthly.dataset.personalPayrollMonth='';
   add(monthly,'h4','Зарплата за месяц');
   const label=add(monthly,'label');label.className='field';add(label,'span','Расчётный месяц');
   const input=add(label,'input');input.type='month';input.dataset.personalPayrollSelect='';input.value=personalMonth??financeBusinessDate(new Date().toISOString()).slice(0,7);
   const output=add(monthly,'div');let serial=0;
   async function loadMonth(){
    const token=++serial,month=input.value;output.replaceChildren();add(output,'p','Загрузка…');
    try{
     const s=await store.loadPersonalPayrollMonth(TRAINING_ACTORS[selected],month,financeBusinessDate(new Date().toISOString()));
     if(!currentView()||token!==serial)return;personalMonth=month;output.replaceChildren();
     add(output,'p','Аванс: '+s.advanceDate).dataset.personalPayrollAdvance='';
     add(output,'p','Окончательный расчёт: '+s.finalDate).dataset.personalPayrollFinal='';
     for(const [k,l] of [['totalAccruedKop','Начислено'],['paidForMonthKop','Выплачено за этот месяц'],['remainingKop','Остаток по принятым работам'],['cashPaidInMonthKop','Получено в календарном месяце']]){
      const row=add(output,'p',l+': ');add(row,'b',money(s[k])).dataset.personalPayrollMetric=k;
     }
     if(s.advanceCreditKop){const row=add(output,'p','Выданный денежный аванс: ');add(row,'b',money(s.advanceCreditKop)).dataset.personalPayrollMetric='advanceCreditKop'}
     if(s.unappliedAdvanceKop>0){const row=add(output,'p','Незачтённый аванс: ');add(row,'b',money(s.unappliedAdvanceKop)).dataset.personalPayrollMetric='unappliedAdvanceKop'}
     const closure=s.closureStatus??'open';
     add(output,'p',closure==='closed'?'Месяц закрыт':closure==='requiresReview'?'Требуется сверка начислений':'Месяц не закрыт').dataset.personalPayrollClosure=closure;
     for(const [k,l] of [['advancePlanKop','План аванса'],['approvedAccruedKop','Утверждено начислений'],['finalPlanKop','Утверждённый остаток']]){const row=add(output,'p',l+': ');add(row,'b',money(s[k]??null)).dataset.personalPayrollMetric=k}
     add(output,'small','План аванса не подтверждает выплату. Окончательный остаток доступен после закрытия и сверки.');
     if(s.unknownCount)add(output,'p','Есть неизвестные начисления: '+s.unknownCount);
     const d=add(output,'details');add(d,'summary','Наряды за месяц · '+s.rows.length);
     for(const row of s.rows)add(d,'p',title(row)+' · '+eventTime.format(new Date(row.acceptedAt))+' · '+money(row.amountKop)+' · остаток '+money(row.remainingKop));
    }catch{if(currentView()&&token===serial){output.replaceChildren();add(output,'p','Не удалось получить ведомость. Проверьте месяц и обновите.')}} 
   }
   button(monthly,'Показать месяц','personalPayrollApply',loadMonth);loadMonth();
  }
  button(card,'Обновить','personalRefresh',()=>{refresh();card.querySelector('[data-personal-payroll-apply]')?.click()});refresh();
 }
 function drawingCheck(card,row){
  const check=add(card,'details');check.dataset.productionDrawingCheck='';add(check,'summary','Дизайн и состав задания');
  const content=add(check,'div');
  check.ontoggle=()=>{
   if(!check.open)return;
   content.replaceChildren();
   try{
    const order=savedOrders.get(row.orderId),p=orderDrawingRequirements(order,actor);
    add(content,'small','Сохранённая комплектация · версия '+p.configurationRevision+'. Не производственное ТЗ.');
    const source=add(content,'p','Проверяем исходный замер…');source.dataset.productionSourceStatus='';source.setAttribute('role','status');
    const messages={current:'На момент проверки замер соответствует комплектации.',sourceChanged:'Исходный замер изменён. Ниже предыдущая версия. Обновите комплектацию в заказе.',orderChanged:'Заказ изменён. Ниже предыдущая версия. Откройте заказ заново.'};
    const unavailable='Актуальность замера не подтверждена. Ниже сохранённая версия.';
    if(typeof orderStore.sourceStatus==='function')Promise.resolve().then(()=>orderStore.sourceStatus(order.id,order.revision)).then(value=>{
     if(source.isConnected&&check.open&&role==='owner')source.textContent=messages[value]??unavailable;
    }).catch(()=>{if(source.isConnected&&check.open&&role==='owner')source.textContent=unavailable});
    else source.textContent=unavailable;
    const labels={articleDrawing:'Чертёж из базы по артикулу · дизайн',generated2D:'2D из расчётного ядра',unconfirmed:'Источник ещё не согласован'};
    const states={drawingMissing:'Загрузите чертёж дизайна в базу',articleMissing:'Укажите артикул в заказе',geometryApprovalPending:'Требуется проверенный производственный 2D-макет',sourcePolicyPending:'Требуется согласовать источник чертежа'};
    const workLabels={fabrication:'Изготовление',painting:'Покраска',sheathing:'Зашивка',installation:'Монтаж',automation:'Автоматика',roofing:'Кровля'};
    const qualifications={welder:'сварщик',master:'универсальный мастер',painter:'маляр',sheather:'зашивщик',contractor:'монтажная организация'};
    const installationScope={set:'ворота и калитка',gate:'ворота',wicket:'калитка',builtIn:'встроенная калитка'};
    for(const line of p.rows){
     const item=add(content,'section');item.dataset.productionDrawingItem=line.itemId;
     add(item,'b',line.summary);
     add(item,'p',labels[line.source]+(line.variant==='trusses'?' · фермы':''));
     add(item,'p',states[line.status]);
     if(line.source==='articleDrawing')add(item,'small','Сварщику: дизайн из базы, размеры и комплектация заказа, индивидуальные пожелания и срок. Отдельная деталировка не нужна.');
     const work=add(item,'div');work.dataset.productionWork=line.itemId;
     for(const op of line.work.operations){const row=add(work,'p',workLabels[op.operation]+(op.operation==='installation'&&installationScope[op.scope]?' ('+installationScope[op.scope]+')':'')+' · '+op.eligibleRoles.map(r=>qualifications[r]).join(' / ')+(op.paintSpec?' · '+(op.paintSpec.color||'Цвет уточнить')+' · '+(op.paintSpec.mode==='lacquer'?'с лаком':'без лака'):''));row.dataset.productionWorkOperation=op.operation;if(op.hardwareSpec==='standard')add(work,'small','Стандартная фурнитура · состав по утверждённой спецификации');}
     if(line.work.needsReview.length)add(work,'small','Уточнить: '+line.work.needsReview.map(k=>workLabels[k]).join(', ')).dataset.productionWorkReview='';
     add(work,'small','Без назначения и начисления. Порядок операций требует подтверждения.');
     const material=add(item,'details');material.dataset.productionMaterials=line.itemId;
     add(material,'summary','Материалы · предварительно');
     const fmt=(n,unit)=>n===null?'Не определено':new Intl.NumberFormat('ru-RU',{maximumFractionDigits:3}).format(n)+' '+unit;
     for(const r of line.materials.rows){
      const m=add(material,'div');m.dataset.productionMaterialRow=r.key;add(m,'b',r.label);
      if(r.referenceOnly){
       if(r.used!==null)add(m,'p','Справочный / номинальный расход: '+fmt(r.used,r.unit));
       if(r.buy!==null)add(m,'p','Справочный размер / количество: '+fmt(r.buy,r.unit));
       add(m,'small','Не включено в закупку');
      }else{
       add(m,'p','Чистый расход: '+fmt(r.used,r.unit));add(m,'p','Закупка: '+fmt(r.buy,r.unit));
      }
     }
     for(const r of line.materials.sheets){const m=add(material,'div');m.dataset.productionSheetRow=r.lineKey;add(m,'b',r.material==='profileSheet'?'Профнастил':r.material==='polycarbonate'?'Поликарбонат':'Заполнение');add(m,'p','Цвет: '+(r.color??'не определён')+(r.profile?' · '+r.profile:'')+(r.thicknessMm!==null&&r.thicknessMm!==undefined?' · '+fmt(r.thicknessMm,'мм'):'')+' · длина: '+fmt(r.lengthMm===null?null:r.lengthMm/1000,'м')+' · количество: '+fmt(r.quantity,'шт.'));}
     for(const reason of line.materials.missing)add(material,'p',reason);
     add(material,'small',line.source==='articleDrawing'?'Для расчёта расхода и закупки, не обязательное приложение к заданию сварщику. Не заказ поставщику.':'Не складской остаток и не заказ поставщику. Закупочные листы не суммировать повторно с общей ведомостью.');
    }
    add(content,'p','Выпуск ТЗ заблокирован: нужен согласованный заказ и рабочий допуск. Для изделий Арт. используем загруженный дизайн, для остальных — согласованный источник схемы.').className='kd-v2-note';
   }catch{add(content,'p','Не удалось проверить сохранённую комплектацию. Выпуск ТЗ заблокирован.')}
  };
 }
 function render(){
  renderVersion++;body.replaceChildren();
  if(role==='owner'){
   const orders=add(body,'details');orders.dataset.productionBlockedOrders='';orders.open=Boolean(orderId);add(orders,'summary',orderId?'Заказ без допуска':'Заказы без допуска · '+queue.length);
   if(!queue.length)add(orders,'p','Нет сохранённых заказов.');
   for(const row of queue){const c=add(orders,'section');c.className='kd-v2-card';c.dataset.productionBlockedOrder=row.orderId;add(c,'b',(identities.get(row.orderId)||'Заказ '+row.orderId)+' · версия '+row.configurationRevision).dataset.orderIdentity='';add(c,'p','Изделий: '+(row.itemCount??'Не определено'));add(c,'p',row.reason);drawingCheck(c,row);if(orderId)c.querySelector('[data-production-drawing-check]').open=true;if(!orderId&&typeof openOrder==='function'){const b=button(c,'Открыть заказ','productionOpenOrder',()=>{if(!busy)openOrder(row.orderId)});b.dataset.productionOrderId=row.orderId}}
  }
  if(orderId){add(body,'small','Начисления и задания не создаются до утверждения договора и производственного ТЗ. Независимые учебные маршруты не относятся к этому заказу.');return}
  add(body,'h3','Учебный маршрут');
  const roleSelect=select(body,'Учебная роль (не вход сотрудника)','productionRole',roles,role);
  roleSelect.onchange=()=>{role=roleSelect.value;render()};
  if(role==='owner'){
   const scenario=select(body,'Учебный сценарий','productionScenario',scenarios,state?.scenario||'bare');
   const reset=button(body,state?'Начать новый учебный маршрут':'Создать учебный маршрут','productionCreate',()=>{
    if(state&&!confirm('Сбросить только учебный маршрут и его историю?'))return;
    const now=new Date().toISOString();commit(()=>state?store.reset(state.instanceId,state.revision,scenario.value,now):store.create(scenario.value,now))
   });if(!state)reset.classList.add('primary');
  }
  if(role!=='owner')renderPersonal();
  if(!state){add(body,'p','Учебных заданий пока нет.');return}
  add(body,'p',scenarios[state.scenario]);
  const tasks=visibleTrainingTasks(state,TRAINING_ACTORS[role]);
  const pay=trainingWageSummary(state,TRAINING_ACTORS[role]),wages=add(body,'section');wages.className='kd-v2-card';wages.dataset.productionWages='';
  const money=n=>n===null?'Ожидает расценки':new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(n/100);
  add(wages,'h3',role==='owner'?'Начисления · учебные':role==='contractor'||role==='sheather'&&state.scenario==='filledSheathingService'?'Расчёты с подрядчиком · учебные':'Моя зарплата · учебная');
  add(wages,'small','Только текущий учебный маршрут. Вымышленные расценки, не реальные зарплаты и не выплаты.');
  add(wages,'strong',money(pay.accruedKop)).dataset.productionWageTotal='';
  if(role==='owner'&&pay.wagesKop!==undefined){add(wages,'p','Зарплата: '+money(pay.wagesKop));add(wages,'p','Услуги монтажа: '+money(pay.installationKop));if(pay.processingKop!==undefined)add(wages,'p','Подрядная зашивка с крепежом: '+money(pay.processingKop));}
  if(pay.unknownCount)add(wages,'p','Работ без расценки: '+pay.unknownCount+' · известные начисления '+money(pay.knownAccruedKop));
  if(!pay.entries.length)add(wages,'p','Нет принятых операций для начисления.');
  for(const entry of pay.entries){const line=add(wages,'p',entry.taskTitle+(entry.acceptedQuantity!==undefined?' · '+entry.acceptedQuantity+' шт.':'')+(role==='owner'?' · '+roles[entry.payeeRole??entry.employeeRole]:'')+' · '+money(entry.amountKop)+' · '+eventTime.format(new Date(entry.acceptedAt)));line.dataset.productionWageEntry=entry.taskId}
  add(wages,'p',role==='installer'?'Старый учебный монтаж не переносится в финансовый архив.':role==='owner'?'Общие начисления, выплаты и остатки — в разделе «Расчёты с исполнителями».':'Общий остаток и история учебных выплат — в карточке выше.');
  if(!tasks.length)add(body,'p','Нет назначенных вам учебных заданий.');
  if(role==='owner'){
   const counts=add(body,'div');counts.className='kd-v2-grid two';
   for(const [label,filter] of [['Ожидают',t=>['waiting','assigned'].includes(t.status)],['В работе',t=>t.status==='working'],['На приёмке',t=>t.status==='completed'],['Принято',t=>t.status==='accepted'],['Остановлено',t=>t.status==='blocked']]){const c=add(counts,'div');c.className='kd-v2-card';add(c,'small',label);add(c,'strong',String(tasks.filter(filter).length))}
  }
  for(const t of tasks){
   const card=add(body,'section');card.className='kd-v2-card';card.dataset.productionTask=t.role;card.dataset.productionState=t.status;
   add(card,'h3',t.title);if(t.role==='sheather'&&state.scenario==='filledSheathingService')add(card,'small','Крепёж предоставляет подрядчик. Профнастил выдаёт предприятие.');add(card,'p',states[t.status]);add(card,'small',t.assignee?roles[t.eligibleActorRole]+' · учебный исполнитель':'Исполнитель не назначен');
   if(t.plannedQuantity!==undefined)add(card,'p','Учебная партия: '+t.plannedQuantity+' шт.'+(t.acceptedQuantity!==null?' · принято '+t.acceptedQuantity+' шт.':''));
   add(card,'p',t.dueDate?'Срок: '+t.dueDate:'Срок не назначен');
   if(!t.ready)add(card,'p','Ожидает приёмки предыдущей операции');
   if(t.lastReason)add(card,'p','Причина: '+t.lastReason);
   const run=(action,extra={})=>commit(()=>store.transition({instanceId:state.instanceId,actor:TRAINING_ACTORS[role],taskId:t.id,action,expectedRevision:state.revision,now:new Date().toISOString(),...extra}));
   const actionButton=(action,fn)=>{const b=button(card,actions[action],'productionAction',fn);b.dataset.productionAction=action;return b};
   const isOwner=role==='owner';
   if(isOwner&&['waiting','assigned'].includes(t.status)){
    const l=add(card,'label');l.className='field';add(l,'span','Плановый срок');const due=add(l,'input');due.type='date';due.value=t.dueDate||'';due.dataset.productionDue='';
    actionButton('assign',()=>run('assign',{assignee:TRAINING_ACTORS[t.eligibleActorRole].id,dueDate:due.value||null}));
   }
   if(t.status==='assigned')actionButton('start',()=>run('start')).disabled=!t.ready;
   if(t.status==='working')actionButton('complete',()=>run('complete'));
   if(t.status==='blocked')actionButton('resume',()=>run('resume')).disabled=!t.ready;
   if(t.status==='completed'&&isOwner){
    if(t.plannedQuantity!==undefined){const l=add(card,'label');l.className='field';add(l,'span','Принято, шт. (вся учебная партия)');const qty=add(l,'input');qty.type='number';qty.inputMode='numeric';qty.min='1';qty.max=String(t.plannedQuantity);qty.step='1';qty.dataset.productionAcceptedQuantity='';actionButton('accept',()=>run('accept',{acceptedQuantity:qty.value===''?null:Number(qty.value)}));}
    else actionButton('accept',()=>run('accept'));
   }
   const reasonAction=t.status==='working'?'block':t.status==='completed'&&isOwner?'return':null;
   if(reasonAction){const l=add(card,'label');l.className='field';add(l,'span','Причина остановки / доработки');const reason=add(l,'input');reason.maxLength=250;reason.dataset.productionReason='';actionButton(reasonAction,()=>run(reasonAction,{reason:reason.value}))}
  }
  if(role==='owner'){
   const history=add(body,'details');history.dataset.productionHistory='';add(history,'summary','История действий · '+state.events.length);
   add(history,'small','Время предприятия (Мелеуз, UTC+5).');
   for(const e of trainingActionHistory(state,TRAINING_ACTORS.owner)){
    const line=add(history,'p');line.dataset.productionHistoryEvent=String(e.sequence);
    add(line,'b',e.taskTitle+' · '+actions[e.action]);
    add(line,'span',' · '+roles[e.actorRole]+' · '+eventTime.format(new Date(e.at))+(e.action==='assign'?' · Срок: '+(e.dueDate??'не назначен'):'')+(e.reason?' · Причина: '+e.reason:''));
   }
  }
 }
 dialog.addEventListener('close',()=>{++epoch;dialog.remove()},{once:true});load();
}


// Personal server queue: the caller must supply an authenticated, isolated
// device session and destroy this view on logout. Never mount in the legacy
// surveyor shell or use the training role selector as authentication.
// The server is authoritative for prerequisites, acceptance and money.
export function mountPersonalProductionQueue(root,{store,actor,isActive,online=()=>navigator.onLine,confirmDiscard=()=>false,onUpdate,initialView=null}){
 const staff=['welder','master','painter','sheather','contractor'];
 const owner=actor?.role==='owner';
 if((!owner&&!staff.includes(actor?.role))||typeof actor.id!=='string'||typeof isActive!=='function'||!isActive())throw Error('Персональный кабинет недоступен');
 const add=(parent,tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;parent.append(e);return e};
 const button=(parent,label,fn,primary=false)=>{const e=add(parent,'button',label);e.type='button';e.className='kd-v2-action'+(primary?' primary':'');e.onclick=fn;return e};
 const money=n=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(n/100);
 let closed=false,busy=false,view=initialView,obscured=false,needsCheck=false,directory=initialView?.assignees??[];
 const directoryById=()=>new Map(directory.map(r=>[r.id,r]));
 const allowed=()=>!closed&&root.isConnected&&isActive();
 root.replaceChildren();
 const section=add(root,'section');section.className='kd-v2-sales';section.dataset.personalProductionQueue='';
 add(section,'h2',owner?'Производственные задания':'Мои задания');
 add(section,'small',roles[actor.role]);
 const syncButton=button(section,'Обновить',()=>update(true));
 const status=add(section,'p');status.setAttribute('role','status');
 const body=add(section,'div');
 const leaseMs=7*24*60*60*1000;
 let leaseTimer=null;
 const destroy=()=>{closed=true;directory=[];clearTimeout(leaseTimer);window.removeEventListener('offline',onNetwork);window.removeEventListener('online',onNetwork);document.removeEventListener('visibilitychange',onVisibility);window.removeEventListener('focus',onFocus);window.removeEventListener('pagehide',onHide);window.removeEventListener('pageshow',onFocus);section.remove()};
 const obscure=()=>{obscured=true;directory=[];body.replaceChildren();syncButton.disabled=true};
 const onHide=()=>{if(!closed)obscure()};
 function recheck(){
  if(!allowed()){destroy();return}
  obscure();
  if(document.hidden)return;
  if(busy){needsCheck=true;return}
  // Every role revalidates the session and sends its queue when back online.
  void update(online());
 }
 function onNetwork(){recheck()}
 function onVisibility(){if(document.hidden)onHide();else recheck()}
 function onFocus(){if(obscured||!allowed()||view?.verifiedAt!=null&&(Date.now()<view.verifiedAt||Date.now()-view.verifiedAt>leaseMs))recheck()}
 function render(){
  if(!allowed()){destroy();return}
  clearTimeout(leaseTimer);
  body.replaceChildren();
  if(document.hidden){obscure();return}
  obscured=false;syncButton.disabled=false;
  onUpdate?.();
  if(view&&!view.locked&&Number.isSafeInteger(view.verifiedAt)){
   const remaining=view.verifiedAt+leaseMs-Date.now();
   if(remaining<0||Date.now()<view.verifiedAt){view={...view,locked:true,tasks:[],assignees:[],conflict:null};directory=[]}
   else leaseTimer=setTimeout(recheck,remaining+1);
  }
  syncButton.textContent=view?.pendingCount&&online()?'Синхронизировать · '+view.pendingCount:'Обновить';
  if(!view||view.locked){
   add(body,'p','Подтвердите личность онлайн, чтобы открыть задания.');
   if(view?.pendingCount)add(body,'p','Сохранено действий к отправке: '+view.pendingCount);
   return;
  }
  if(view.pendingCount)add(body,'p','Сохранено на телефоне. Ожидают подтверждения сервера: '+view.pendingCount).className='kd-v2-note';
  if(view.conflict){
   const c=add(body,'section');c.className='kd-v2-card';
   add(c,'p','Действие не подтверждено. Требуется сверка с руководителем.');
   add(c,'small','Задание: '+view.conflict.taskId+'. Остальные данные сохранены.');
   button(c,'Отменить неподтверждённые действия',async()=>{
    if(!allowed()||busy)return;
    const requestId=view.conflict.requestId;
    if(!await confirmDiscard(view.conflict)||!allowed()||busy)return;
    await perform(()=>store.discardConflict(requestId),false);
   });
  }
  // Defence in depth, not an authorization boundary. Never render a foreign
  // row even if a future adapter accidentally passes it to this view.
  const permitted={welder:'fabrication',master:'fabrication',painter:'painting',sheather:'sheathing',contractor:'installation'};
  const rows=owner?view.tasks:view.tasks.filter(t=>t.assigneeId===actor.id&&t.operation===permitted[actor.role]&&t.eligibleRole===actor.role);
  const activeRows=rows.filter(t=>t.active&&t.status!=='accepted');
  const history=rows.filter(t=>t.status==='accepted');
  const historySection=add(body,'details');
  add(historySection,'summary',owner?'Подтверждённые начисления · '+history.length:actor.role==='contractor'?'Начисления за монтаж · '+history.length:'Мои начисления · '+history.length);
  add(historySection,'small','Только подтверждённые наряды в доступной очереди. Не ведомость выплат и не общий остаток.');
  const periods=[...(view.weeklyInstallationAccruals??[]),...(view.monthlyAccruals??[])];
  for(const period of periods){
   const weekly=typeof period.weekStart==='string';
   // Show installation only in its weekly view; monthly reports remain
   // available to the calculation layer but are not a second payment list.
   const payees=period.payees.filter(g=>(weekly?g.costGroup==='installation':g.costGroup!=='installation')&&(owner||g.payeeId===actor.id&&g.costGroup===(actor.role==='contractor'?'installation':actor.role==='sheather'?'processing':'wages')));
   if(!payees.length)continue;
   const group=add(historySection,'details');group.className='kd-v2-card';
   if(weekly)group.dataset.accrualWeek=period.weekStart;else group.dataset.accrualMonth=period.month;
   add(group,'summary',weekly?'Монтаж за '+period.weekStart+' — '+period.weekEnd:'Начисления за '+period.month);
   for(const g of payees){
    const row=add(group,'div');if(weekly)row.dataset.weeklyPayee=g.payeeId;else row.dataset.monthlyPayee=g.payeeId;
    if(owner)add(row,'b',directoryById().get(g.payeeId)?.name||g.payeeId);
    add(row,'p',(g.costGroup==='installation'?'Услуги монтажа: ':g.costGroup==='processing'?'Подрядная зашивка: ':'Зарплата: ')+(g.knownCount?money(g.knownAccruedKop):'не определена'));
    if(g.unknownCount)add(row,'small','Без расценки: '+g.unknownCount);
    if(g.costGroup==='wages'){
     add(row,'small','Аванс: '+g.advanceDate+' · расчёт: '+g.finalDate);
    }
    if(g.costGroup==='processing'||g.costGroup==='installation')add(row,'small',g.costGroup==='processing'?'Расчёт ежемесячно за принятые работы':'Расчёт раз в неделю за принятые работы');
    add(row,'p','Выплачено и остаток: не подтверждены');
   }
  }
  if(owner)for(const g of view.orderAccruals??[]){
   if(!g.acceptedCount)continue;
   const group=add(historySection,'section');group.className='kd-v2-card';
   group.dataset.orderAccrual=g.orderId;group.dataset.configurationRevision=String(g.configurationRevision);group.dataset.contractRevision=String(g.contractRevision);
   add(group,'b',g.orderNumber+' · версия '+g.configurationRevision+(g.activeCount?'':' · архив'));
   add(group,'p','Известные начисления: '+(g.knownCount?money(g.knownAccruedKop):'не определены'));
   if(g.unknownCount)add(group,'small','Без расценки: '+g.unknownCount);
   if(g.unacceptedCount)add(group,'small','Ещё не принято: '+g.unacceptedCount);
   if(g.wages.knownCount)add(group,'small','Зарплата: '+money(g.wages.knownKop));
   if(g.installation.knownCount)add(group,'small','Монтаж: '+money(g.installation.knownKop));
   if(g.processing?.knownCount)add(group,'small','Подрядная зашивка: '+money(g.processing.knownKop));
   add(group,'small','Выплаты и полная себестоимость не подтверждены.');
  }
  for(const t of history){
   const line=add(historySection,'section');line.className='kd-v2-card';
   add(line,'b',t.orderNumber+' · '+t.title);
   const value=t.accrual?.amountKop;
   if(owner)add(line,'small',(directoryById().get(t.assigneeId)?.name||t.assigneeId||'Исполнитель не назначен')+' · '+(t.accrual?.costGroup==='installation'?'Услуги монтажа':t.accrual?.costGroup==='processing'?'Подрядная зашивка':'Зарплата'));
   add(line,'p',Number.isSafeInteger(value)&&value>=0?money(value):'Ожидает расценки').dataset.personalConfirmedAccrual=t.id;
  }
  if(owner&&!online())add(body,'p','Без интернета: действия сохраняются на телефоне. Начисления только после подтверждения сервера.');
  if(!activeRows.length)add(body,'p',owner?'Нет активных заданий.':'Нет активных назначенных заданий.');
  const ordered=owner?[...activeRows].sort((a,b)=>Number(b.status==='completed')-Number(a.status==='completed')||Number(b.status==='waiting')-Number(a.status==='waiting')):activeRows;
  for(const t of ordered){
   const c=add(body,'section');c.className='kd-v2-card';c.dataset.personalTask=t.id;
   add(c,'small',t.orderNumber);
   add(c,'h3',t.title);
   add(c,'p',states[t.status]||'Уточнить статус');
   if(t.pendingCount)add(c,'p','На телефоне: '+(states[t.localStatus]||'Уточнить')+' · не подтверждено');
   add(c,'p',t.dueDate?'Срок: '+t.dueDate:'Срок не назначен');
   if(t.lastReason)add(c,'p','Причина: '+t.lastReason);
   add(c,'small','Чертёж: ревизия '+t.drawingRevision+'. Файл ещё не подключён.');
   if(t.hasConflict||view.conflict||t.pendingCount&&t.localRevision!==t.revision+t.pendingCount)continue;
   if(owner){
    add(c,'p','Профессия: '+(roles[t.eligibleRole]||'Уточнить'));
    add(c,'p','Исполнитель: '+(directoryById().get(t.assigneeId)?.name||t.assigneeId||'Не назначен'));
    if(t.pendingCount)continue;
    const run=(action,extra={})=>void perform(()=>store.enqueue(t.id,action,extra));
    if(['waiting','assigned'].includes(t.status)){
     const candidates=directory.filter(r=>r.role===t.eligibleRole);
     if(!candidates.length){add(c,'small','Нет доступных исполнителей этой профессии. Обновите список.');continue}
     const l=add(c,'label');l.className='field';add(l,'span','Исполнитель');
     const select=add(l,'select');select.dataset.ownerAssignee=t.id;
     select.add(new Option('Выберите сотрудника',''));
     for(const r of candidates)select.add(new Option(r.name,r.id));
     select.value=candidates.some(r=>r.id===t.assigneeId)?t.assigneeId:'';
     const dateLabel=add(c,'label');dateLabel.className='field';add(dateLabel,'span','Плановый срок');
     const due=add(dateLabel,'input');due.type='date';due.value=t.dueDate||'';due.dataset.ownerDue=t.id;
     const assign=button(c,'Назначить',()=>{if(candidates.some(r=>r.id===select.value))run('assign',{assigneeId:select.value,dueDate:due.value||null})},true);
     assign.dataset.ownerAction='assign';assign.disabled=!select.value;select.onchange=()=>{assign.disabled=!select.value};
    }
    if(t.status==='completed'){
     button(c,'Принять работу',()=>run('accept'),true).dataset.ownerAction='accept';
     const details=add(c,'details');add(details,'summary','Вернуть на доработку');
     const label=add(details,'label');label.className='field';add(label,'span','Причина');
     const reason=add(label,'input');reason.maxLength=250;
     const back=button(details,'Вернуть',()=>{if(reason.value.trim())run('return',{reason:reason.value.trim()})});
     back.dataset.ownerAction='return';back.disabled=true;reason.oninput=()=>{back.disabled=!reason.value.trim()};
    }
    continue;
   }
   const nextAction={assigned:'start',working:'complete',blocked:'resume'}[t.localStatus];
   if(nextAction)button(c,actions[nextAction],()=>perform(()=>store.enqueue(t.id,nextAction)),true).dataset.personalAction=nextAction;
   if(t.localStatus==='working'){
    const details=add(c,'details');add(details,'summary','Остановить работу');
    const label=add(details,'label');label.className='field';add(label,'span','Причина');
    const reason=add(label,'input');reason.maxLength=250;
    button(details,'Остановить',()=>perform(()=>store.enqueue(t.id,'block',{reason:reason.value}))).dataset.personalAction='block';
   }
  }
 }
 async function perform(fn,send=true){
  if(!allowed()||busy)return;
  busy=true;syncButton.disabled=true;const controls=[...body.querySelectorAll('button,input,select')];controls.forEach(e=>e.disabled=true);
  status.textContent='Сохранение…';
  try{
   view=await fn();if(!allowed())return;
   if(send&&online())view=await store.flush();
   if(!allowed())return;
   if(owner)directory=view.locked?[]:view.assignees??[];
   status.textContent=view.conflict?'Требуется сверка':view.pendingCount?'Действия сохранены на телефоне':'Данные обновлены';
  }catch(e){
   if(!allowed())return;
   directory=[];
   if([401,403,503].includes(e?.status)){try{await store.lock()}catch{}view=null}
   else try{view=await store.load();if(owner&&!view.locked)directory=view.assignees??[]}catch{view=null}
   if(!allowed())return;
   status.textContent=e?.network?'Нет связи с сервером. Проверьте очередь.':(e?.message||'Не удалось выполнить действие');
  }finally{
   busy=false;
   if(!allowed())destroy();
   else if(needsCheck){needsCheck=false;recheck()}
   else render();
  }
 }
 const update=(send)=>perform(()=>send&&online()?store.flush():store.load(),false);
 document.addEventListener('visibilitychange',onVisibility);
 window.addEventListener('focus',onFocus);
 window.addEventListener('pagehide',onHide);
 window.addEventListener('pageshow',onFocus);
 window.addEventListener('online',onNetwork);window.addEventListener('offline',onNetwork);
 if(view)render();else void update(true);
 return {refresh:()=>update(true),destroy};
}
