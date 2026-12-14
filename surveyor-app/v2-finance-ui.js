import {draftFinanceQueue,trainingFinanceSummary,financeBusinessDate,trainingSettlementPayees,draftFinanceOverview,draftFinanceByPeriod,trainingPayrollMonth,trainingPayrollAccountSettlement,trainingPayrollAccountOwnerMonth,trainingFinancePeriodSources} from './v2-finance-training.js';
import {draftFulfillmentQueue,FULFILLMENT_MODES,orderIdentityLabels} from './v2-order-draft.js';
import {trainingOperationTitle} from './v2-production-training.js';
const money=n=>n===null?'Не определено':new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(n/100);
const actions={receipt:'Поступление',expense:'Расход',refund:'Возврат клиенту',expenseReturn:'Возврат расхода'};
const categories={materials:'Материалы',wages:'Зарплата',processing:'Обработка',overhead:'Накладные',installation:'Монтаж',delivery:'Доставка',other:'Прочее'};
const methods={cash:'Наличные',bank:'Банк',card:'Карта'};
const amount=v=>{const s=v.trim().replace(',','.');if(!/^\d+(\.\d{1,2})?$/.test(s))throw Error('Введите сумму в рублях');const [w,f='']=s.split('.'),n=Number(w)*100+Number(f.padEnd(2,'0'));if(!Number.isSafeInteger(n)||n<=0)throw Error('Проверьте сумму');return n};
export function mountFinanceDeliveryBoard(dialog,{store,orderStore,actor,openOrder,openSheetPurchase,initialTab='delivery',orderId=null}){
 if(actor?.role!=='owner')throw Error('Раздел недоступен');
 const add=(p,t,s)=>{const e=document.createElement(t);if(s!==undefined)e.textContent=s;p.append(e);return e};
 const button=(p,s,key,fn)=>{const e=add(p,'button',s);e.type='button';e.className='kd-v2-action';e.dataset[key]='';e.onclick=fn;return e};
 const root=add(dialog,'div');root.className='sheet kd-v2-sales';root.dataset.financeBoard='';
 const head=add(root,'header');head.className='sheet-head';add(head,'h2','Доставка и финансы');
 let tab=orderId&&initialTab!=='plans'?'delivery':initialTab,orders=[],allOrders=[],state=null,settlement=null,settlementAccount=null,economics=null,payrollCalendar=null,busy=false,dirty=false,epoch=0;const changedRows=new Set();
 const close=()=>{if(!busy&&(!dirty||confirm('Закрыть без сохранения?'))){if(orderId&&openOrder)openOrder(orderId);else dialog.close()}};
 button(head,orderId?'К заказу':'Закрыть','financeClose',close);dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
 add(root,'p','DEV · планы предварительные. Фактическая выдача и реальные деньги не подтверждаются.').className='kd-v2-note';
 const status=add(root,'p');status.dataset.financeStatus='';status.setAttribute('role','status');
 const body=add(root,'div');
 const today=()=>financeBusinessDate(new Date().toISOString());
 let planPeriod=null,payrollMonth=null,calendarMonth=null,calendarPayee='training-master';
 async function load(){
  const t=++epoch;busy=true;dirty=false;body.replaceChildren();status.textContent='Загрузка…';
  try{const [o,s]=await Promise.all([orderStore.list(),orderId?null:store.load()]);if(!dialog.isConnected||t!==epoch)return;allOrders=o;orders=orderId?o.filter(x=>x.id===orderId):o;if(orderId&&orders.length!==1)throw Error('Заказ недоступен');state=s;settlement=null;busy=false;if(tab==='settlement')await loadSettlement();else if(tab==='economics')await loadEconomics();else if(tab==='payroll')await loadPayrollCalendar();else{render();status.textContent=''}}
  catch(e){if(dialog.isConnected&&t===epoch){busy=false;status.textContent=e.message;button(body,'Повторить','financeRetry',load)}}
 }
 async function commit(fn,kind){
  if(busy)return;busy=true;status.textContent='Сохранение…';
  const controls=[...body.querySelectorAll('input,select,button')],disabled=controls.map(x=>x.disabled);controls.forEach(x=>x.disabled=true);
  try{const result=await fn();if(!dialog.isConnected)return;if(kind==='order'){orders=orders.map(o=>o.id===result.id?result:o);allOrders=allOrders.map(o=>o.id===result.id?result:o)}else if(kind==='settlement'){settlement=result;if(typeof store.loadSettlementAccount==='function'){settlementAccount=await store.loadSettlementAccount();settlement=settlementAccount.settlement}}else if(kind==='economics')economics=result;else if(kind==='payroll')payrollCalendar=result;else state=result;dirty=false;busy=false;render();status.textContent='Сохранено'}
  catch(e){if(dialog.isConnected){busy=false;status.textContent=e.message;controls.forEach((x,i)=>x.disabled=disabled[i]);if(!body.querySelector('[data-finance-retry]'))button(body,'Обновить данные','financeRetry',()=>{if(!dirty||confirm('Обновить без сохранения?'))load()})}}
  finally{busy=false}
 }
 function field(p,label,key,type,value=''){const l=add(p,'label');l.className='field';add(l,'span',label);const e=add(l,'input');e.type=type;e.value=value;e.dataset[key]='';e.oninput=()=>{dirty=true};return e}
 function select(p,label,key,opts,value){const l=add(p,'label');l.className='field';add(l,'span',label);const e=add(l,'select');e.dataset[key]='';for(const [k,v] of opts)e.add(new Option(v,k));if(value!==undefined)e.value=value;e.onchange=()=>{dirty=true};return e}
 async function loadSettlement(){
  const t=++epoch;busy=true;dirty=false;settlement=null;settlementAccount=null;body.replaceChildren();status.textContent='Загрузка начислений…';
  try{const account=typeof store.loadSettlementAccount==='function'?await store.loadSettlementAccount():null,saved=account?account.settlement:await store.loadSettlement();if(!dialog.isConnected||t!==epoch)return;settlementAccount=account;settlement=saved;busy=false;render();status.textContent=''}
  catch(e){if(dialog.isConnected&&t===epoch){busy=false;status.textContent=e.message;button(body,'Повторить','financeRetry',load)}}
 }

 function renderPlanPeriod(parent,queue,day){
  const c=add(parent,'section');c.className='kd-v2-card';c.dataset.financePeriod='';
  add(c,'h4','Планы по периодам');
  add(c,'small','Текущая версия графиков по выбранным датам. Исторический план на ту дату ещё не сохраняется.');
  const current=planPeriod??{from:day.slice(0,7)+'-01',to:monthEnd(day.slice(0,7))};
  const mode=select(c,'Период','financePeriodMode',[['month','Месяц'],['quarter','Квартал'],['year','Год'],['custom','Произвольный период']],current.mode??'month');
  mode.onchange=()=>{showFields()};
  const fields=add(c,'div'),result=add(c,'div');let periodRequest=0;
  function monthEnd(m){const [y,n]=m.split('-').map(Number);return m+'-'+String(new Date(Date.UTC(y,n,0)).getUTCDate()).padStart(2,'0')}
  function cleanField(p,label,key,type,value){const i=field(p,label,key,type,value);i.oninput=null;return i}
  function showFields(){
   fields.replaceChildren();const m=mode.value;
   let a,b;
   if(m==='custom'){
    a=cleanField(fields,'С','financePeriodFrom','date',current.from);b=cleanField(fields,'По','financePeriodTo','date',current.to);
   }else if(m==='month'){
    a=cleanField(fields,'Месяц','financePeriodMonth','month',current.from.slice(0,7));
   }else{
    a=cleanField(fields,'Год','financePeriodYear','number',current.from.slice(0,4));a.min='1000';a.max='9998';
    if(m==='quarter'){b=select(fields,'Квартал','financePeriodQuarter',[['1','I'],['2','II'],['3','III'],['4','IV']],String(Math.ceil(Number(current.from.slice(5,7))/3)));b.onchange=null}
   }
   button(fields,'Показать','financePeriodApply',()=>{
    try{
     let from,to;
     if(m==='custom'){from=a.value;to=b.value}
     else if(m==='month'){if(!/^\d{4}-\d{2}$/.test(a.value))throw Error('Выберите месяц');from=a.value+'-01';to=monthEnd(a.value)}
     else{
      if(!/^\d{4}$/.test(a.value)||Number(a.value)<1000||Number(a.value)>9998)throw Error('Проверьте год');
      if(m==='year'){from=a.value+'-01-01';to=a.value+'-12-31'}
      else{const q=Number(b.value);from=a.value+'-'+String((q-1)*3+1).padStart(2,'0')+'-01';to=monthEnd(a.value+'-'+String(q*3).padStart(2,'0'))}
     }
     const v=draftFinanceByPeriod(queue,actor,day,{from,to});planPeriod={from,to,mode:m};display(v);
    }catch(e){status.textContent=e.message}
   }).classList.add('primary');
  }
  function display(v){
   result.replaceChildren();add(result,'p',v.from+' — '+v.to);
   const line=(key,label,value)=>{const r=add(result,'div');r.className='kd-product-row';add(r,'span',label);add(r,'b',String(value)).dataset.financePeriodMetric=key};
   line('known','Известная сумма планов',money(v.knownPlanKop));
   line('unknown','Платежи без суммы в периоде',v.unknownAmountCount??'Нет данных');
   line('undated','Без даты (вне периода)',money(v.undatedKnownKop));
   if(v.invalidOrderCount)add(result,'p','Недоступных графиков: '+v.invalidOrderCount);
   for(const m of v.months){const row=add(result,'div');row.className='kd-product-row';row.dataset.financePeriodMonthRow=m.month;add(row,'span',m.month);add(row,'b',money(m.knownPlanKop));if(m.unknownAmountCount)add(row,'small','Без суммы: '+m.unknownAmountCount)}
   if(!v.months.length)add(result,'p','Нет датированных планов в выбранном периоде.');
   status.textContent='';
   if(typeof store.loadPeriodSources==='function'){
    const token=++periodRequest,section=add(result,'section');section.dataset.financePeriodSources='';
    add(section,'h4','Фактические данные · учебные источники');add(section,'small','Реальная выручка, полная себестоимость и прибыль не определены. Независимые учебные источники не суммируются.');
    const content=add(section,'div');add(content,'p','Загрузка…');
    const load=async()=>{
     try{
      const data=await store.loadPeriodSources();if(!section.isConnected||token!==periodRequest)return;
      const p=trainingFinancePeriodSources(data,actor,{from:v.from,to:v.to},day);content.replaceChildren();
      const metric=(parent,key,label,n)=>{const row=add(parent,'div');row.className='kd-product-row';add(row,'span',label);add(row,'b',money(n)).dataset.periodSourceMetric=key};
      if(!p.actualThrough)add(content,'p','Будущий период: только планы, фактические данные ещё отсутствуют.');
      else{
       add(content,'small','Данные по состоянию на '+p.actualThrough);
       add(content,'h4','Учебный денежный журнал');
       metric(content,'receipts','Поступления за вычетом возвратов',p.cashJournal?.netReceiptsKop??null);
       metric(content,'expenses','Расходы за вычетом возвратов',p.cashJournal?.netExpensesKop??null);
       metric(content,'materials','Материалы (денежные расходы)',p.cashJournal?.netMaterialExpensesKop??null);
       add(content,'h4','Учебный архив исполнителей');
       metric(content,'wagesAccrued','Зарплата начислена',p.payroll.wagesAccruedKop);
       metric(content,'wagesPaid','Зарплата выплачена',p.payroll.wagesPaidKop);
       metric(content,'installationAccrued','Монтаж подрядчика начислен',p.payroll.installationAccruedKop);
       metric(content,'installationPaid','Монтаж подрядчика оплачен',p.payroll.installationPaidKop);
       if(p.payroll.knownProcessingAccruedKop||p.payroll.processingPaidKop||p.payroll.unknownProcessing){metric(content,'processingAccrued','Подрядная зашивка начислена',p.payroll.processingAccruedKop);metric(content,'processingPaid','Подрядная зашивка оплачена',p.payroll.processingPaidKop);}
       if(p.payroll.unknownWages||p.payroll.unknownInstallation||p.payroll.unknownProcessing)add(content,'small','Начисления без расценки: '+(p.payroll.unknownWages+p.payroll.unknownInstallation+p.payroll.unknownProcessing));
       if(p.months.length>1){
        const d=add(content,'details');add(d,'summary','Разбивка фактических учебных записей по месяцам');
        for(const m of p.months){
         const row=add(d,'section');row.dataset.periodSourceMonth=m.month;add(row,'b',m.month);
         metric(row,'receipts','Поступления журнала',m.cashJournal?.netReceiptsKop??null);metric(row,'expenses','Расходы журнала',m.cashJournal?.netExpensesKop??null);
         metric(row,'wagesAccrued','Зарплата начислена',m.payroll.wagesAccruedKop);metric(row,'wagesPaid','Зарплата выплачена',m.payroll.wagesPaidKop);
         metric(row,'installationAccrued','Монтаж начислен',m.payroll.installationAccruedKop);metric(row,'installationPaid','Монтаж оплачен',m.payroll.installationPaidKop);
         if(m.payroll.knownProcessingAccruedKop||m.payroll.processingPaidKop||m.payroll.unknownProcessing){metric(row,'processingAccrued','Подрядная зашивка начислена',m.payroll.processingAccruedKop);metric(row,'processingPaid','Подрядная зашивка оплачена',m.payroll.processingPaidKop);}
        }
       }
      }
      const d=add(content,'details');add(d,'summary','Закупки листовых материалов — вне периода');
      metric(d,'undatedSheetCosts','Известная стоимость заказанных партий',data.undatedSheetCosts?.knownKop??null);
      if(data.undatedSheetCosts?.unknownBatches)add(d,'small','Партий без цены: '+data.undatedSheetCosts.unknownBatches);
      add(d,'small','В учебных закупках нет дат расходов. Суммы не включены в выбранный период и не подтверждают оплату.');
      metric(content,'profit','Чистая прибыль предприятия',null);
     }catch(e){if(section.isConnected&&token===periodRequest){content.replaceChildren();add(content,'p','Источники недоступны: '+e.message);button(content,'Повторить','periodSourcesRetry',load)}}
    };
    load();
   }
  }
  showFields();display(draftFinanceByPeriod(queue,actor,day,current));
 }
 function renderPayrollMonth(parent,ledger,names){
  const c=add(parent,'section');c.className='kd-v2-card';c.dataset.payrollMonthBoard='';
  add(c,'h4','Зарплата по месяцам · учебная ведомость');
  const day=today(),m=field(c,'Расчётный месяц','payrollMonth','month',payrollMonth??day.slice(0,7));m.oninput=null;
  const output=add(c,'div');
  function display(){
   try{
    const v=settlementAccount?trainingPayrollAccountOwnerMonth(settlementAccount,actor,m.value,day):trainingPayrollMonth(ledger,actor,m.value,day);payrollMonth=m.value;output.replaceChildren();
    add(output,'p','Аванс: '+v.advanceDate).dataset.payrollAdvanceDate='';
    add(output,'p','Окончательный расчёт: '+v.finalDate).dataset.payrollFinalDate='';
    add(output,'small','Суммы будущих выплат не назначены. Выплаты за расчётный месяц учитываются по состоянию на '+day+'. Подрядчик — отдельно.');
    const metric=(p,k,label,value)=>{const r=add(p,'div');r.className='kd-product-row';add(r,'span',label);add(r,'b',money(value)).dataset.payrollMonthMetric=k};
    metric(output,'accrued','Известные начисления за месяц',v.payees.length?v.knownAccruedKop:null);
    metric(output,'paid','Выплачено за этот месяц',v.payees.length?v.paidForMonthKop:null);
    metric(output,'cash','Выплаты в этом календарном месяце',m.value>day.slice(0,7)?null:v.cashPaidInMonthKop);
    if(v.unknownCount)add(output,'p','Неизвестных начислений: '+v.unknownCount);
    if(!v.payees.length)add(output,'p','Нет зарегистрированных начислений за выбранный месяц.');
    for(const g of v.payees){const p=add(output,'section');p.dataset.payrollPayee=g.payeeId;add(p,'b',names[g.payeeId]??g.payeeId);metric(p,'employeeAccrued','Начислено',g.totalAccruedKop);metric(p,'employeePaid','Выплачено за месяц',g.paidForMonthKop);metric(p,'employeeRemaining','Остаток по принятым работам',g.remainingKop)}
    status.textContent='';
   }catch(e){status.textContent=e.message}
  }
  button(c,'Показать месяц','payrollMonthApply',display);display();
 }
 function renderSettlement(){
  add(body,'h3','Расчёты с исполнителями');
  add(body,'p','Учебные начисления и выплаты. Не зарплатная ведомость, не банковский перевод. Суммы не входят повторно в денежный журнал.');
  if(!settlement){add(body,'p','Реестр недоступен');return}
  const view=settlementAccount?trainingPayrollAccountSettlement(settlementAccount,actor):trainingSettlementPayees(settlement,actor),s=view.summary;
  const counts=add(body,'div');counts.className='kd-v2-grid two';
  for(const [k,label] of [['totalAccruedKop','Начислено'],['paidKop','Учебно выплачено'],['totalRemainingKop','К выплате']]){
   const c=add(counts,'div');c.className='kd-v2-card';add(c,'small',label);add(c,'strong',money(s[k])).dataset.settlementMetric=k;
  }
  if(view.hasAdvanceCredits)add(body,'p','Учтены денежные авансы. Незачтённый аванс: '+money(s.unappliedAdvanceKop));
  if(s.unknownCount)add(body,'p','Неизвестных начислений: '+s.unknownCount+' · известный остаток '+money(s.knownRemainingKop));
  const names={'training-master':'Универсальный мастер','training-painter':'Маляр','training-sheather':'Зашивщик','training-contractor':'Монтажная организация','training-welder':'Сварщик'};
  renderPayrollMonth(body,settlement,names);
  const name=r=>names[r.payeeId]||r.payeeId;
  const title=r=>trainingOperationTitle(r.operationId);
  const label=r=>name(r)+' · '+title(r)+' · '+r.instanceId.slice(0,8);
  if(!view.groups.length)add(body,'p','Нет начислений в учебном архиве. Они появятся после приёмки в цехе.');
  for(const g of view.groups){
   const c=add(body,'section');c.className='kd-v2-card';c.dataset.settlementPayee=g.payeeId;add(c,'h4',name(g));add(c,'small',g.costGroup==='installation'?'Услуги монтажа':g.costGroup==='processing'?'Подрядная зашивка с крепежом':'Зарплата');
   for(const [k,l] of [['totalAccruedKop','Начислено'],['paidKop','Выплачено'],['totalRemainingKop','Осталось']])add(c,'p',l+': '+money(g[k])).dataset.settlementPayeeMetric=k;
   const periods=g.costGroup==='installation'?g.weeks:[{rows:g.rows}];
   for(const period of periods??[]){
    const d=add(c,'details');
    if(period.weekStart){
     d.dataset.settlementWeek=period.weekStart;
     add(d,'summary',period.weekStart+' — '+period.weekEnd+' · осталось '+money(period.totalRemainingKop));
     add(d,'p','Начислено: '+money(period.totalAccruedKop)+' · выплачено: '+money(period.paidKop));
     if(period.unknownCount)add(d,'small','Без расценки: '+period.unknownCount+' · известный остаток '+money(period.knownRemainingKop));
    }else add(d,'summary','Наряды · '+period.rows.length);
    for(const r of period.rows){
     const row=add(d,'div');row.dataset.settlementOperation=r.operationId;
     add(row,'b',title(r)+(r.costTarget==='stockBatch'?' · на запас':''));
     add(row,'p',r.acceptedAt.slice(0,10)+' · экземпляр '+r.instanceId.slice(0,8)+' · начислено '+money(r.amountKop)+' · остаток '+money(r.remainingKop));
    }
   }
  }
  const eligible=s.rows.filter(r=>r.remainingKop!==null&&r.remainingKop>0);
  if(eligible.length){
   const form=add(body,'section');form.className='kd-v2-card';add(form,'h4','Зарегистрировать учебную выплату');
   const related=select(form,'Принятый наряд','settlementRelated',eligible.map((r,i)=>[String(i),label(r)+' · '+money(r.remainingKop)]),'0');
   const value=field(form,'Сумма, ₽','settlementAmount','text');value.inputMode='decimal';
   const balance=add(form,'p');balance.dataset.settlementBalance='';
   const selected=()=>eligible[Number(related.value)];
   const refresh=()=>{balance.textContent='Остаток: '+money(selected().remainingKop)};
   related.onchange=()=>{dirty=true;value.value='';refresh()};refresh();
   button(form,'Весь остаток','settlementFull',()=>{value.value=(selected().remainingKop/100).toFixed(2);dirty=true});
   button(form,'Сохранить учебную выплату','settlementSubmit',()=>{try{
    const r=selected(),n=amount(value.value);if(!r||n>r.remainingKop)throw Error('Выплата превышает остаток');
    const payment={trainingOnly:true,id:crypto.randomUUID(),instanceId:r.instanceId,operationId:r.operationId,payeeId:r.payeeId,paidAt:new Date().toISOString(),amountKop:n};
    commit(()=>store.paySettlement({expectedRevision:view.revision,expectedAccountRevision:view.accountRevision,payment}),'settlement');
   }catch(e){status.textContent=e.message}}).classList.add('primary');
  }
  const history=add(body,'details');history.dataset.settlementHistory='';add(history,'summary','История выплат · '+view.paymentHistory.length);
  for(const p of view.paymentHistory.slice().reverse()){
   const c=add(history,'details');c.dataset.settlementPaymentGroup=p.id;
   const kind=p.kind==='advance'||p.kind==='advanceCredit'?'Аванс':p.kind==='final'?'Окончательный расчёт':'Выплата по наряду';
   add(c,'summary',financeBusinessDate(p.paidAt)+' · '+name(p)+' · '+kind+' · '+p.month+' · '+money(p.amountKop));
   for(const a of p.allocations)add(c,'p',title(a)+' · '+a.instanceId.slice(0,8)+' · '+money(a.amountKop));
  }
  button(body,'Обновить начисления','settlementRefresh',()=>{if(!dirty||confirm('Обновить без сохранения?'))loadSettlement()});
 }

 async function loadEconomics(){
  const t=++epoch;busy=true;dirty=false;economics=null;body.replaceChildren();status.textContent='Загрузка экономики…';
  try{const saved=await store.loadEconomics();if(!dialog.isConnected||t!==epoch)return;economics=saved;busy=false;render();status.textContent=''}
  catch(e){if(dialog.isConnected&&t===epoch){busy=false;status.textContent=e.message;button(body,'Повторить','financeRetry',loadEconomics)}}
 }
 function renderEconomicsAmounts(c,p,archived=false){
   const table=add(c,'table'),header=add(table,'tr');
   for(const name of ['Статья','План','Факт'])add(header,'th',name);
   for(const [key,label] of [['revenue','Выручка'],...Object.entries(categories),['cost','Себестоимость'],['result','Результат до налогов']]){
    const row=add(table,'tr');if(!archived)row.dataset.linkedEconomicsRow=key;
    add(row,'th',label);
    for(const period of ['planned','actual']){
     const value=Object.hasOwn(categories,key)?p[period].costs[key]:p[period][key];
     const cell=add(row,'td',money(value));if(!archived)cell.dataset.linkedEconomicsPeriod=period;
    }
   }
   if(!archived)add(c,'p','Отклонение себестоимости: '+money(p.varianceCostKop)).dataset.linkedEconomicsVariance='';
   add(c,'p','Закуплено листов на: '+money(p.knownSheetPurchaseKop)+' · Отнесено на изделие: '+money(p.usedSheetCostKop));
   add(c,'p','Принятые начисления: '+money(p.knownWagesKop)+' · Монтаж: '+money(p.knownInstallationKop));
   if(Object.hasOwn(p,'knownProcessingKop'))add(c,'p','Подрядная зашивка: '+money(p.knownProcessingKop));
 }
 function renderEconomics(){
  add(body,'h3','Экономика заказа · учебный пример');
  add(body,'p','Не реальные тарифы или прибыль. Связь создаётся только между учебной закупкой профнастила и текущим учебным маршрутом с подрядчиком.').className='kd-v2-note';
  if(!economics){add(body,'p','Данные недоступны');return}
  const v=economics,p=v.projection;
  if(v.status==='missingSources')add(body,'p','Сначала создайте учебную закупку листов и маршрут «Распашные ворота с заполнением и подрядчиком».');
  const sourceCard=(parent,source,link)=>{
   add(parent,'p',source?source.orderNumber+' · '+source.address:'УЧ-001 · Учебный объект 1');
   add(parent,'p','Комплектация: версия '+(source?.configurationRevision??link.configurationRevision));
   add(parent,'p','Маршрут: '+(source?.routeInstanceId??link.routeInstanceId));
   add(parent,'p','Закупка: '+(source?.sheetInstanceId??link.sheetInstanceId));
   if(source?.spec)add(parent,'p',source.spec.color+' · '+source.spec.lengthMm/1000+' × '+source.spec.widthMm/1000+' м · '+source.spec.quantity+' шт.');
   if(source)add(parent,'p','Партии: '+(source.batchIds.join(', ')||'нет'));
  };
  const oldCard=(parent,record)=>{
   const d=add(parent,'details');d.dataset.economicsPreviousLink='';add(d,'summary','Прежняя связь · ревизия '+record.revision+' (только просмотр)');
   sourceCard(d,record.source,record.link);
   add(d,'p',record.sheetUse?'Ранее подтверждённое использование: '+record.sheetUse.usedQuantity+' шт.; партии: '+record.sheetUse.batchIds.join(', '):'Использование листов не подтверждалось.');
   for(const [k,l] of [['revenue','Выручка'],['otherMaterials','Прочие материалы'],['processing','Прочая обработка (без подрядной зашивки)'],['overhead','Накладные'],['delivery','Доставка'],['other','Прочее']])add(d,'p',l+': '+money(record.actualInputs[k]??null));
   const snapshot=record.snapshot;
   if(snapshot?.version===1){
    const archived=add(d,'section');archived.dataset.economicsSnapshot='';
    const savedAt=new Date(snapshot.savedAt);
    add(archived,'h5','Последнее подтверждённое сохранение · '+new Intl.DateTimeFormat('ru-RU',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Moscow'}).format(savedAt)+' МСК');
    renderEconomicsAmounts(archived,snapshot,true);
   }else add(d,'p','Исторические суммы не определены: подтверждённый снимок отсутствует.').dataset.economicsSnapshotMissing='';
   add(d,'small','Архив исключён из текущих итогов.');
  };
  if(v.status==='stale'){
   add(body,'p','Связанный маршрут или комплектация изменились. Старая карточка сохранена; новая привязка требует сверки.').dataset.economicsLinkStale='';
   if(v.previousLink)oldCard(body,v.previousLink);
   if(v.source){
    const c=add(body,'section');c.className='kd-v2-card';add(c,'h4','Текущие источники');sourceCard(c,v.source);
    add(c,'p','Новая привязка заменит только учебную карточку экономики. Старые суммы и подтверждение использования листов не переносятся.');
    if(v.canRelink)button(c,'Пересверить и связать заново','linkedEconomicsRelink',()=>{
     if(!confirm('Подтверждаете, что текущий маршрут и закупка относятся к одной новой версии учебной карточки УЧ-001? Прежняя связь останется в истории, фактические данные будут пустыми.'))return;
     commit(()=>store.saveEconomics({action:'relink',expected:v.versions,confirmRelink:true}),'economics');
    }).classList.add('primary');
    else add(c,'p','Сначала сверка текущей комплектации на складе.');
    if(openSheetPurchase&&!v.canRelink)button(c,'Открыть закупку УЧ-001','linkedEconomicsPurchase',()=>openSheetPurchase(loadEconomics));
   }else add(body,'p','Для новой привязки нужны учебная закупка и маршрут с подрядчиком.');
  }
  if(v.history?.length){const h=add(body,'details');h.dataset.economicsLinkHistory='';add(h,'summary','История связей · '+v.history.length);for(const previous of v.history.slice().reverse())oldCard(h,previous);}
  if(v.status==='unlinked')add(body,'p','Источники готовы. Явно подтвердите связь, только если они относятся к одному учебному заказу.');
  if(p){
   const c=add(body,'section');c.className='kd-v2-card';c.dataset.linkedEconomics='';
   add(c,'h4','УЧ-001 · Учебный объект 1');
   renderEconomicsAmounts(c,p);
   if(!p.actual.complete)add(c,'p','Фактический результат не определён: не все расходы или выручка подтверждены.').dataset.linkedEconomicsMissing='';
  }
  if(['linked','unlinked'].includes(v.status)){
   const form=add(body,'details');form.className='kd-v2-card';form.open=!p;add(form,'summary',p?'Уточнить фактические данные':'Связать учебные источники');
   add(form,'p','Пусто — неизвестно. Ноль — подтверждённое отсутствие затрат. Зарплата, подрядная зашивка, монтаж и использованные листы берутся из связанных источников.');
   const fields={};
   for(const [key,label] of [['revenue','Выручка'],['otherMaterials','Прочие материалы (без заказных листов)'],['processing','Прочая обработка (без подрядной зашивки)'],['overhead','Накладные'],['delivery','Доставка'],['other','Прочее']]){
    const n=v.actualInputs[key];const i=field(form,label+', ₽','linkedEconomicsInput','text',n===null?'':String(n/100));i.inputMode='decimal';i.dataset.linkedEconomicsInput=key;fields[key]=i;
   }
   const l=add(form,'label'),use=add(l,'input');use.type='checkbox';use.checked=v.confirmedUse;use.disabled=!v.canConfirmUse;use.dataset.linkedEconomicsUse='';use.onchange=()=>{dirty=true};add(l,'span',' Все полученные листы использованы в этом изделии');
   if(!v.canConfirmUse&&v.sheetProgress){
    const {received,required,reviewed}=v.sheetProgress;
    const message=reviewed?'Получено '+received+' из '+required+' листов, не хватает '+(required-received)+'.':'Сверьте текущую комплектацию УЧ-001 на складе.';
    add(form,'p',message).dataset.linkedEconomicsSheetWarning='';
    if(openSheetPurchase)button(form,'Открыть закупку УЧ-001','linkedEconomicsPurchase',()=>openSheetPurchase(async()=>{
     if(!dialog.open)return;
     // Keep the draft in the underlying dialog while procurement is open.
     const draft=Object.fromEntries(Object.entries(fields).map(([k,i])=>[k,i.value]));
     const wasDirty=dirty;
     try{
      const latest=await store.loadEconomics();
      if(!dialog.open||economics!==v||busy)return;
      if(latest.status!==v.status||Object.keys(v.versions).some(k=>k!=='sheetRevision'&&latest.versions[k]!==v.versions[k])){
       status.textContent='Связь или другие источники изменились. Обновите экономику перед сохранением.';
       return;
      }
      economics=latest;render();
      const nextForm=body.querySelector('[data-linked-economics-save]').closest('details');
      nextForm.open=true;
      for(const [key,value] of Object.entries(draft))nextForm.querySelector('[data-linked-economics-input="'+key+'"]').value=value;
      dirty=wasDirty;
      status.textContent='';
     }catch(e){if(dialog.open)status.textContent=e.message}
    }));
   }
   button(form,p?'Сохранить данные':'Связать и сохранить','linkedEconomicsSave',()=>{
    try{
     if(!p&&!confirm('Связать текущую учебную закупку и производственный маршрут с одним учебным заказом?'))return;
     const actualInputs=Object.fromEntries(Object.entries(fields).map(([k,i])=>{const s=i.value.trim().replace(',','.');if(!s)return [k,null];if(!/^\d+(?:\.\d{1,2})?$/.test(s))throw Error('Введите неотрицательную сумму');const [w,f='']=s.split('.'),n=Number(w)*100+Number(f.padEnd(2,'0'));if(!Number.isSafeInteger(n))throw Error('Сумма вне диапазона');return [k,n]}));
     commit(()=>store.saveEconomics({expected:v.versions,actualInputs,confirmUse:use.checked}),'economics');
    }catch(e){status.textContent=e.message}
   }).classList.add('primary');
  }
  button(body,'Обновить экономику','linkedEconomicsRefresh',()=>{if(!dirty||confirm('Обновить без сохранения?'))loadEconomics()});
 }

 async function loadPayrollCalendar(month=calendarMonth??today().slice(0,7)){
  const t=++epoch;busy=true;dirty=false;body.replaceChildren();status.textContent='Загрузка календаря…';
  try{
   const saved=await store.loadPayrollCalendar(month,today());if(!dialog.isConnected||t!==epoch)return;
   payrollCalendar=saved;calendarMonth=month;busy=false;render();status.textContent='';
  }catch(e){if(dialog.isConnected&&t===epoch){busy=false;status.textContent=e.message;button(body,'Повторить','financeRetry',()=>loadPayrollCalendar(month))}}
 }
 function renderPayrollCalendar(){
  add(body,'h3','Календарь выплат · учебный');
  add(body,'p','10-го — расчёт за предыдущий месяц, 25-го — аванс за текущий. Это план, не платёжная ведомость. Подрядчик учитывается отдельно.').className='kd-v2-note';
  if(!payrollCalendar){add(body,'p','Календарь недоступен');return}
  const v=payrollCalendar,day=today(),names={'training-master':'Универсальный мастер','training-welder':'Сварщик','training-painter':'Маляр','training-sheather':'Зашивщик','training-installer':'Монтажник (старый учебный маршрут)'};
  if(v.hasAdvanceCredits)add(body,'p','В остатках учтены выданные денежные авансы.');
  const month=field(body,'Календарный месяц','payrollCalendarMonth','month',v.month);month.oninput=null;
  button(body,'Показать месяц','payrollCalendarApply',()=>{if(!busy&&(!dirty||confirm('Перейти без сохранения?')))loadPayrollCalendar(month.value)});
  const metric=(p,k,label,value)=>{const row=add(p,'div');row.className='kd-product-row';add(row,'span',label);add(row,'b',money(value)).dataset.payrollCalendarMetric=k};
  for(const entry of v.entries){
   const c=add(body,'section');c.className='kd-v2-card';c.dataset.payrollCalendarEntry=entry.kind;
   add(c,'h4',(entry.kind==='final'?'Окончательный расчёт':'Аванс')+' · '+entry.dueDate);
   add(c,'small','Расчётный месяц: '+entry.workMonth);
   if(entry.kind==='final'){
    metric(c,'remaining','Известный остаток принятых работ',entry.knownRemainingAcceptedKop);
    metric(c,'approved','Утверждено к выплате',entry.approvedDueKop);
    const closeStatus=entry.closureStatus??'open';
    add(c,'p',closeStatus==='closed'?'Месяц закрыт':closeStatus==='requiresReview'?'Требуется повторная сверка: состав начислений изменился.':'Месяц не закрыт').dataset.payrollClosureStatus=closeStatus;
    if(entry.closedAt)add(c,'small','Закрытие: '+financeBusinessDate(entry.closedAt));
    if(closeStatus==='open'&&(entry.unappliedAdvanceKop??0)===0&&entry.workMonth<day.slice(0,7)&&entry.knownRemainingAcceptedKop!==null&&entry.unknownRemainingCount===0&&typeof store.closePayrollMonth==='function'){
     const details=add(c,'details');add(details,'summary','Закрыть расчётный месяц');
     add(details,'small','Сверьте все принятые работы и ранее зарегистрированные выплаты. Закрытие фиксирует начисления и не переводит деньги.');
     const reason=field(details,'Основание сверки','payrollCloseReason','text');reason.maxLength=250;
     const l=add(details,'label'),confirmed=add(l,'input');confirmed.type='checkbox';confirmed.dataset.payrollCloseConfirmed='';confirmed.onchange=()=>{dirty=true};add(l,'span',' Все начисления и выплаты за месяц сверены');
     button(details,'Утвердить учебные начисления','payrollCloseSubmit',()=>{
      try{
       if(!confirmed.checked||!reason.value.trim())throw Error('Подтвердите сверку и укажите основание');
       const at=new Date().toISOString(),asOf=financeBusinessDate(at);
       if(!confirm('Зафиксировать учебные начисления за '+entry.workMonth+'?'))return;
       commit(()=>store.closePayrollMonth(v.month,asOf,{expectedAccountRevision:v.accountRevision,expectedRevision:v.closureRevision,expectedPlanRevision:v.planRevision,expectedSettlementRevision:v.settlementRevision,event:{id:crypto.randomUUID(),month:entry.workMonth,at,reason:reason.value,confirmed:true}}),'payroll');
      }catch(e){status.textContent=e.message}
     }).classList.add('primary');
    }
   }else{
    metric(c,'advance','Известная сумма назначенных авансов',entry.knownAdvanceTargetKop);
    add(c,'small','Целевые суммы, не факт выплаты и не остаток аванса.');
   }
   if(!entry.payees.length)add(c,'p','Нет записей за расчётный месяц.');
   for(const p of entry.payees){
    const row=add(c,'section');row.dataset.payrollCalendarPayee=p.payeeId;
    add(row,'b',names[p.payeeId]??p.payeeId);
    if(entry.kind==='advance')metric(row,'target','План аванса',p.advanceTargetKop);
    else{metric(row,'remainingAccepted','Остаток принятых работ',p.remainingAcceptedKop);if(entry.closureStatus==='closed')metric(row,'approvedEmployee','Утверждённый остаток',p.finalApprovedKop)}
    metric(row,'paidForMonth','Уже выплачено за расчётный месяц',p.paidForMonthKop);
    if(p.advanceCreditKop)metric(row,'cashAdvance','Выданный денежный аванс',p.advanceCreditKop);
    if(p.unappliedAdvanceKop>0)metric(row,'unappliedAdvance','Незачтённый аванс',p.unappliedAdvanceKop);
    if(p.unknownAccrualCount)add(row,'small','Неизвестных начислений: '+p.unknownAccrualCount);
    const available=entry.kind==='final'?p.finalApprovedKop:p.remainingAcceptedKop;
    const permitted=entry.kind==='final'?entry.closureStatus==='closed':entry.workMonth===day.slice(0,7)&&entry.closureStatus==='open';
    if(permitted&&available>0&&typeof store.payPayrollMonth==='function'){
     const d=add(row,'details');d.dataset.payrollMonthlyPayment='';add(d,'summary','Зарегистрировать учебную выплату');
     const value=field(d,'Выплачено, ₽','payrollMonthlyAmount','text');value.inputMode='decimal';
     add(d,'small','Распределение по принятым работам от ранних к поздним. Не банковский перевод.');
     button(d,'Весь остаток','payrollMonthlyFull',()=>{value.value=(available/100).toFixed(2);dirty=true});
     button(d,'Сохранить выплату','payrollMonthlySubmit',()=>{
      try{
       const n=amount(value.value);if(n>available)throw Error('Выплата превышает остаток');
       if(!confirm('Зарегистрировать учебную выплату '+money(n)+' сотруднику '+(names[p.payeeId]??p.payeeId)+' за '+entry.workMonth+'?'))return;
       const paidAt=new Date().toISOString();
       commit(()=>store.payPayrollMonth(v.month,financeBusinessDate(paidAt),{expectedAccountRevision:v.accountRevision,expectedRevision:v.settlementRevision,expectedClosureRevision:v.closureRevision,expectedPlanRevision:v.planRevision,event:{id:crypto.randomUUID(),month:entry.workMonth,payeeId:p.payeeId,kind:entry.kind,paidAt,amountKop:n}}),'payroll');
      }catch(e){status.textContent=e.message}
     }).classList.add('primary');
    }
   }
  }
  if(v.month<day.slice(0,7)){add(body,'p','Планы авансов за прошедшие месяцы доступны только для просмотра.');button(body,'Обновить календарь','payrollCalendarRefresh',()=>{if(!dirty||confirm('Обновить без сохранения?'))loadPayrollCalendar(v.month)});return}
  const advance=v.entries.find(e=>e.kind==='advance');
  const form=add(body,'section');form.className='kd-v2-card';form.dataset.payrollAdvanceForm='';
  add(form,'h4','Назначить или изменить аванс');
  const payee=select(form,'Учебный сотрудник','payrollAdvancePayee',Object.entries(names),calendarPayee);
  const target=field(form,'Целевая сумма, ₽','payrollAdvanceAmount','text');target.inputMode='decimal';
  const reason=field(form,'Основание изменения','payrollAdvanceReason','text');reason.maxLength=250;
  const refresh=()=>{const p=advance.payees.find(x=>x.payeeId===payee.value);target.value=p?.advanceTargetKop==null?'':String(p.advanceTargetKop/100);reason.value='';calendarPayee=payee.value};
  payee.onchange=()=>{if(dirty&&!confirm('Отбросить несохранённые изменения?')){payee.value=calendarPayee;return}dirty=false;refresh()};refresh();
  add(form,'small','Пустое поле снимает план, 0 ₽ — явно назначенный нулевой аванс. Не создаёт начисление или выплату.');
  button(form,'Сохранить план','payrollAdvanceSave',()=>{
   try{
    const s=target.value.trim().replace(',','.'),n=s===''?null:amountOrZero(s);
    if(!reason.value.trim())throw Error('Укажите основание');
    const at=new Date().toISOString(),asOf=financeBusinessDate(at);
    commit(()=>store.savePayrollAdvance(v.month,asOf,{expectedAccountRevision:v.accountRevision,expectedRevision:v.planRevision,expectedSettlementRevision:v.settlementRevision,event:{id:crypto.randomUUID(),month:v.month,payeeId:payee.value,amountKop:n,reason:reason.value,at}}),'payroll');
   }catch(e){status.textContent=e.message}
  }).classList.add('primary');
  if(v.month===day.slice(0,7)&&advance.closureStatus==='open'&&typeof store.recordPayrollCredit==='function'){
   const d=add(body,'details');d.className='kd-v2-card';d.dataset.payrollCreditForm='';add(d,'summary','Выданный аванс (в том числе до начислений)');
   const recipient=select(d,'Сотрудник','payrollCreditPayee',Object.entries(names),calendarPayee);
   const cash=field(d,'Выдано, ₽','payrollCreditAmount','text');cash.inputMode='decimal';
   add(d,'small','Записывает одну учебную денежную выплату. Не создаёт начисление. Незачтённый остаток не переносится автоматически.');
   button(d,'Зарегистрировать аванс','payrollCreditSubmit',()=>{
    try{
     const n=amount(cash.value),paidAt=new Date().toISOString();
     if(!confirm('Подтвердить учебный аванс '+money(n)+' сотруднику '+names[recipient.value]+' за '+v.month+'?'))return;
     commit(()=>store.recordPayrollCredit(v.month,financeBusinessDate(paidAt),{expectedAccountRevision:v.accountRevision,expectedPlanRevision:v.planRevision,event:{id:crypto.randomUUID(),month:v.month,payeeId:recipient.value,paidAt,amountKop:n}}),'payroll');
    }catch(e){status.textContent=e.message}
   }).classList.add('primary');
  }
  function amountOrZero(s){if(/^0+(?:\.0{1,2})?$/.test(s))return 0;return amount(s)}
  button(body,'Обновить календарь','payrollCalendarRefresh',()=>{if(!dirty||confirm('Обновить без сохранения?'))loadPayrollCalendar(v.month)});
 }
 function render(){
  body.replaceChildren();changedRows.clear();const identities=orderIdentityLabels(allOrders);
  const tabs=add(body,'div');tabs.className='kd-v2-grid two';
  for(const [key,label] of [['delivery','Календарь выдачи'],['plans','Платежи по заказам'],...(!orderId?[['settlement','Расчёты с исполнителями'],['training','Учебные финансы'],...(typeof store.loadEconomics==='function'?[['economics','Экономика заказа · учебная']]:[]),...(typeof store.loadPayrollCalendar==='function'?[['payroll','Календарь выплат · учебный']]:[])]:[])]){
   const b=button(tabs,label,'financeTab',()=>{if(!busy&&(!dirty||confirm('Перейти без сохранения?'))){dirty=false;tab=key;if(tab==='settlement')loadSettlement();else if(tab==='economics')loadEconomics();else if(tab==='payroll')loadPayrollCalendar();else{render();status.textContent=''}}});b.dataset.financeTab=key;b.setAttribute('aria-pressed',String(tab===key));if(tab===key)b.classList.add('primary');
  }
  if(tab==='settlement'){renderSettlement();return}
  if(tab==='economics'){renderEconomics();return}
  if(tab==='payroll'){renderPayrollCalendar();return}
  if(tab==='delivery'){
   add(body,'h3','План выдачи · по датам');add(body,'p','Дата не является подтверждением готовности или передачи заказа.');
   const queue=draftFulfillmentQueue(orders,actor);if(!queue.length)add(body,'p','Нет сохранённых заказов.');
   for(const row of queue){
    const c=add(body,'details');c.className='kd-v2-card';c.dataset.deliveryOrder=row.orderId;c.open=Boolean(orderId);
    add(c,'summary',(identities.get(row.orderId)||'Заказ '+row.orderId)+' · '+(row.plan?.date||'Дата не назначена')+' · '+(row.plan?FULFILLMENT_MODES[row.plan.mode]:'Без плана')+' · версия '+row.configurationRevision).dataset.orderIdentity='';
    if(row.status==='outdated')add(c,'p','Комплектация изменилась. Требуется обновить план.');
    add(c,'p','Фактическая выдача заблокирована.');
    const modes=Object.entries(FULFILLMENT_MODES).filter(([k])=>k!=='installation'||row.installationAvailable);
    const mode=select(c,'Способ исполнения','deliveryMode',modes,modes.some(([k])=>k===row.plan?.mode)?row.plan.mode:'pickup');
    const date=field(c,'Предварительная дата','deliveryDate','date',row.plan?.date||'');
    const responsible=field(c,'Ответственный (черновик)','deliveryResponsible','text',row.plan?.responsible||'');responsible.maxLength=120;
    c.addEventListener('input',()=>changedRows.add(row.orderId));c.addEventListener('change',()=>changedRows.add(row.orderId));
    const save=plan=>{if([...changedRows].some(id=>id!==row.orderId)&&!confirm('В других карточках есть несохранённые изменения. Сохранить только этот заказ и отбросить остальные изменения?'))return;commit(()=>orderStore.save({id:row.orderId,expectedRevision:row.revision,now:new Date().toISOString(),operation:'fulfillment',plan}),'order')};
    button(c,'Сохранить план','deliverySave',()=>save({mode:mode.value,date:date.value||null,responsible:responsible.value})).classList.add('primary');
    if(row.plan)button(c,'Снять план','deliveryClear',()=>{if(confirm('Снять предварительный план?'))save(null)});
    if(!orderId&&openOrder)button(c,'Открыть заказ','financeOpenOrder',()=>{if(!dirty||confirm('Перейти без сохранения?'))openOrder(row.orderId)});
   }return;
  }
  if(tab==='plans'){
   add(body,'h3','Планы платежей');add(body,'p','Сумма договора, фактические оплаты, долг и прибыль не определены. Дата в прошлом не означает просроченную задолженность.');
   const date=today(),queue=draftFinanceQueue(orders,actor,date),overview=draftFinanceOverview(queue,actor,date);
   const card=add(body,'section');card.className='kd-v2-card';card.dataset.draftFinanceOverview='';
   add(card,'h4','Сводка черновых графиков');
   for(const [key,label,value] of [['knownPlan','Известная сумма планов',money(overview.knownPlanKop)],['today','План на сегодня',money(overview.knownTodayKop)],['past','Прошедшие плановые даты',money(overview.knownPastPlanKop)],['future','Будущие плановые даты',money(overview.knownFutureKop)],['undated','Без даты',money(overview.knownUndatedKop)],['review','Заказов требуют уточнения',overview.ordersToReview],['invalid','Недоступных графиков',overview.invalidOrderCount]]){const line=add(card,'div');line.className='kd-product-row';add(line,'span',label);add(line,'b',String(value)).dataset.draftFinanceMetric=key}
   add(card,'small','Известная часть черновиков, без подтверждения договора. Не задолженность и не выручка.');
   if(!orderId)renderPlanPeriod(body,queue,date);
   if(!queue.length)add(body,'p','Нет сохранённых заказов.');
   for(const row of queue){const c=add(body,'details');c.className='kd-v2-card';c.dataset.financeOrder=row.orderId;c.open=Boolean(orderId);add(c,'summary',(identities.get(row.orderId)||'Заказ '+row.orderId)+' · версия '+row.configurationRevision).dataset.orderIdentity='';add(c,'p','Известная часть плана: '+money(row.knownPlanSubtotalKop));if(row.error)add(c,'p',row.error);
    for(const p of row.plannedPayments)add(c,'p',p.label+' · '+money(p.amountKop)+' · '+(p.dueDate||'Без даты')+(p.scheduleState==='pastPlanDate'?' · Уточнить дату':''));
    if(!orderId&&openOrder)button(c,'Открыть заказ','financeOpenOrder',()=>openOrder(row.orderId));
   }return;
  }
  add(body,'h3','Учебный финансовый журнал');add(body,'p','Фиксированный условный счёт. Никаких реальных оплат, чеков или переводов.');
  if(!state){button(body,'Создать учебный журнал','financeCreate',()=>commit(()=>store.create(new Date().toISOString()),'training'));return}
  const s=trainingFinanceSummary(state,today());
  const counts=add(body,'div');counts.className='kd-v2-grid two';
  for(const [k,label] of [['totalKop','Учебный счёт'],['netPaidKop','Оплачено'],['debtKop','Долг'],['overdueKop','Просрочено'],['netCashExpensesKop','Денежные расходы'],['cashFlowKop','Денежный поток'],['profitKop','Прибыль']]){const c=add(counts,'div');c.className='kd-v2-card';add(c,'small',label);const v=add(c,'strong',money(s[k]));v.dataset.financeMetric=k}
  const form=add(body,'section');form.className='kd-v2-card';
  const action=select(form,'Операция','financeAction',Object.entries(actions),'receipt');
  const fields=add(form,'div');
  function renderFields(){
   fields.replaceChildren();const a=action.value;
   const value=field(fields,'Сумма, ₽','financeAmount','text');value.inputMode='decimal';
   const date=field(fields,'Дата операции (Мелеуз)','financeDate','date',today());date.max=today();
   const method=select(fields,'Способ','financeMethod',Object.entries(methods),'bank');
   let related,reason;
   if(a==='receipt')related=select(fields,'Платёж','financeRelated',s.installments.filter(p=>p.remainingKop>0).map(p=>[p.id,p.label+' · '+money(p.remainingKop)]));
   else if(a==='expense')related=select(fields,'Статья','financeRelated',Object.entries(categories));
   else{
    const originals=state.events.filter(e=>e.action===(a==='refund'?'receipt':'expense')).map(e=>({e,remaining:e.amountKop-state.events.filter(x=>x.reference===e.id).reduce((n,x)=>n+x.amountKop,0)})).filter(x=>x.remaining>0);
    related=select(fields,'Исходная операция','financeRelated',originals.map(x=>[x.e.id,x.e.occurredDate+' · '+money(x.remaining)]));
    reason=field(fields,'Причина возврата','financeReason','text');reason.maxLength=250;
   }
   const submit=button(fields,'Сохранить учебную операцию','financeSubmit',()=>{try{
    const event={id:crypto.randomUUID(),action:a,amountKop:amount(value.value),at:new Date().toISOString(),occurredDate:date.value,method:method.value};
    if(a==='receipt')event.installmentId=related.value;else if(a==='expense')event.category=related.value;else{event.reference=related.value;event.reason=reason.value}
    commit(()=>store.post({instanceId:state.instanceId,expectedRevision:state.revision,event}),'training');
   }catch(e){status.textContent=e.message}});submit.classList.add('primary');if(!related.value)submit.disabled=true;
  }
  action.onchange=()=>{dirty=true;renderFields()};renderFields();
  const history=add(body,'details');history.dataset.financeHistory='';add(history,'summary','Журнал · '+state.events.length);for(const e of state.events.slice().reverse())add(history,'p',e.occurredDate+' · '+actions[e.action]+' · '+money(e.amountKop)+(e.reason?' · '+e.reason:''));
 }
 dialog.addEventListener('close',()=>{++epoch;dialog.remove()},{once:true});load();
}
