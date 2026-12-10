import {financeBusinessDate} from './v2-business-date.js';
import {orderDocumentDrafts,FULFILLMENT_MODES,orderIdentityLabels} from './v2-order-draft.js';
const format=n=>n===null?'Не определено':new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(n/100);
function amount(v){
 const s=v.trim().replace(',','.');
 if(!s)return null;
 if(!/^\d+(\.\d{1,2})?$/.test(s))throw Error('Введите сумму в рублях, не более двух знаков после запятой');
 const [whole,fraction='']=s.split('.'),n=Number(whole)*100+Number(fraction.padEnd(2,'0'));
 if(!Number.isSafeInteger(n)||n<=0)throw Error('Проверьте сумму платежа');
 return n;
}
export function mountOrderBoard(dialog,{store,actor,initialId=null,openSection}){
 const add=(p,t,s)=>{const e=document.createElement(t);if(s!==undefined)e.textContent=s;p.append(e);return e};
 const button=(p,s,key,fn)=>{const e=add(p,'button',s);e.type='button';e.className='kd-v2-action';e.dataset[key]='';e.onclick=fn;return e};
 const root=add(dialog,'div');root.className='sheet kd-v2-sales';root.dataset.orderBoard='';
 const head=add(root,'header');head.className='sheet-head';add(head,'h2','Заказы');
 let dirty=false,busy=false,epoch=0,identities=new Map();
 const close=()=>{if(busy||dirty&&!confirm('Закрыть без сохранения изменений?'))return;dialog.close()};
 button(head,'Закрыть','orderClose',close);dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
 add(root,'p','DEV · внутренние черновики. Договор и производство заблокированы.').className='kd-v2-note';
 const status=add(root,'p');status.dataset.orderStatus='';status.setAttribute('role','status');const body=add(root,'div');
 const current=t=>dialog.isConnected&&t===epoch;
 async function load(id=null){
  const t=++epoch;dirty=false;body.replaceChildren();status.textContent='Загрузка…';
  try{const orders=await store.list();if(!current(t))return;identities=orderIdentityLabels(orders);status.textContent='';const o=orders.find(x=>x.id===id);if(id&&!o)throw Error('Заказ недоступен');if(o){detail(o);return}
   if(!orders.length)add(body,'p','Заказов пока нет. Создайте черновик из заявки с сохранённой сметой.');
   for(const order of orders){const card=add(body,'section');card.className='kd-v2-card';card.dataset.orderRecord=order.id;
    add(card,'b',identities.get(order.id)||'Заказ '+order.id).dataset.orderIdentity='';add(card,'p','Изделий: '+order.source.items.length+' · версия комплектации '+order.configurationRevision);
    add(card,'small','Цена не согласована');button(card,'Открыть заказ','orderEdit',()=>detail(order))}
  }catch(e){if(current(t)){status.textContent=e.message;button(body,'К списку','orderRetry',()=>load())}}
 }
 function detail(order){
  const t=++epoch;dirty=false;body.replaceChildren();status.textContent='';
  const back=button(body,'← К заказам','orderBack',()=>{if(!busy&&(!dirty||confirm('Вернуться без сохранения изменений?')))load()});
  const documents=orderDocumentDrafts(order,actor);
  add(body,'h3',(identities.get(order.id)||'Заказ '+order.id)+' · версия '+order.configurationRevision).dataset.orderIdentity='';
  const identity=add(body,'details');add(identity,'summary','Идентификатор заказа');const full=add(identity,'p',order.id);full.style.overflowWrap='anywhere';
  let numberingDirty=false,paymentDirty=false;
  const summary=add(body,'section');summary.className='kd-v2-card';
  for(const s of ['Договор: не согласован','Производство: заблокировано',order.fulfillmentPlan?'Выдача: '+FULFILLMENT_MODES[order.fulfillmentPlan.mode]+' · '+(order.fulfillmentPlan.date||'без даты')+(order.fulfillmentPlan.configurationRevision!==order.configurationRevision?' · уточнить':' · предварительно'):'Выдача: не назначена','Стоимость: '+format(order.finance.totalKop),'Фактически оплачено: нет данных'])add(summary,'p',s);
  const sourceNotice=add(summary,'p','Проверяем исходный замер…');sourceNotice.dataset.orderSourceStatus='';sourceNotice.setAttribute('role','status');
  if(typeof store.sourceStatus==='function')store.sourceStatus(order.id,order.revision).then(result=>{
   if(!current(t))return;
   sourceNotice.textContent=({current:'На момент проверки исходный замер соответствует комплектации.',sourceChanged:'Исходный замер изменён. Обновите комплектацию; показана предыдущая версия.',orderChanged:'Заказ изменён. Откройте его заново.'})[result]||'Актуальность исходного замера не подтверждена.';
  }).catch(()=>{if(current(t))sourceNotice.textContent='Исходный замер недоступен. Актуальность комплектации не подтверждена.'});
  else sourceNotice.textContent='Актуальность исходного замера не проверена.';
  if(actor.role==='owner'&&typeof openSection==='function'){
   const section=add(body,'section');section.className='kd-v2-card';section.dataset.orderWorkflow=order.id;
   add(section,'h4','Работа по этому заказу');
   const links=add(section,'div');links.className='kd-v2-grid two';
   for(const [key,label] of [['production','Цех и ТЗ'],['stock','Материалы'],['sheets','Заказные листы'],['delivery','Выдача и монтаж'],['plans','Платежи']]){
    const b=button(links,label,'orderOpenSection',()=>{if(!busy&&(!dirty||confirm('Перейти без сохранения изменений?')))openSection(key,order.id)});b.dataset.orderOpenSection=key;
   }
   add(section,'small','По сохранённой комплектации. Фактические начисления, закупки, оплаты и прибыль по заказу пока не подтверждены.');
  }
  const numbering=add(body,'details');numbering.className='kd-v2-card';numbering.dataset.orderNumbering='';numbering.open=actor.role==='owner'&&!order.numbering;add(numbering,'summary','Номер договора · '+(order.numbering?.number||'не назначен')+(actor.role==='owner'&&order.numbering?' · Изменить':''));
  add(numbering,'p','Предварительный номер заказа и договора. Дата не подтверждает подписание.');
  if(actor.role==='owner'){
   const field=(caption,key,type,value)=>{const l=add(numbering,'label');l.className='field';add(l,'span',caption);const input=add(l,'input');input.type=type;input.dataset[key]='';input.value=value;input.oninput=()=>{dirty=true;numberingDirty=true};return input};
   const date=field('Предполагаемая дата договора','orderContractDate','date',order.numbering?.date||financeBusinessDate(new Date().toISOString()));
   const number=field('Номер договора','orderContractNumber','text',order.numbering?.number||'');number.placeholder='№001-КД26';number.maxLength=12;
   add(numbering,'small','Оставьте номер пустым для автоматического назначения следующего по выбранному году.');
   button(numbering,'Сохранить номер','orderSaveNumber',()=>{if(paymentDirty&&!confirm('Сохранить номер и отбросить несохранённый график платежей?'))return;save('numbering',{date:date.value,number:number.value})}).classList.add('primary');
  }else{if(order.numbering)add(numbering,'p',order.numbering.date+' · предварительно');add(numbering,'p','Назначение и изменение номера — в рабочем пространстве собственника.');}
  const spec=add(body,'details');add(spec,'summary','Комплектация · '+order.source.items.length+' изделий');
  const specNotices={archived:'Сохранённая предварительная спецификация. Не утверждена.',notArchived:'Прежний заказ без сохранённого снимка. Показан текущий предварительный расчёт; обновите из замера для сохранения.',changed:'Расчётное представление изменилось. Показан сохранённый снимок; обновите из замера после сверки.',invalid:'Снимок не подтверждён. Показан текущий предварительный расчёт; обновите из замера.'};
  add(spec,'small',specNotices[documents.specificationStatus]).dataset.orderSpecificationStatus=documents.specificationStatus;
  for(const row of documents.documents[1].lines){
   const card=add(spec,'section');card.className='kd-v2-card';card.dataset.orderSpecification=row.id;
   add(card,'b',row.title);add(card,'p',row.summary);
   for(const [name,value] of row.details)add(card,'p',name+': '+value);
   if(row.warning)add(card,'p',row.warning).className='kd-v2-note';
  }
  const docs=add(body,'details');docs.dataset.orderDocuments='';add(docs,'summary','Документы · черновики');add(docs,'p',documents.watermark).className='kd-v2-note';
  add(docs,'small','Сохранённая версия заказа '+documents.orderRevision+' · комплектация '+documents.configurationRevision+'. Несохранённые изменения не включены.');
  const contract=documents.documents[0],contractCard=add(docs,'section');contractCard.className='kd-v2-card';contractCard.dataset.orderDocument='contract';
  add(contractCard,'b',contract.title+' · не выпущен');
  add(contractCard,'p','Номер: '+(contract.number||'не назначен'));
  add(contractCard,'p','Предполагаемая дата: '+(contract.date||'не назначена'));
  add(contractCard,'p','Клиент: '+(contract.clientLinked?'привязан · реквизиты проверить':'не привязан'));
  add(contractCard,'p','Стоимость: не подтверждена');
  add(contractCard,'p','График платежей · предварительно');
  if(!contract.payments.length)add(contractCard,'small','Не задан');
  for(const p of contract.payments)add(contractCard,'p',p.label+' · '+(p.dueDate||'без даты')+' · '+format(p.amountKop));
  add(contractCard,'p','Передача: '+(contract.fulfillment.status==='outdated'?'план устарел, уточнить':contract.fulfillment.mode?FULFILLMENT_MODES[contract.fulfillment.mode]+' · '+(contract.fulfillment.date||'без даты'):'не назначена'));
  const appendix=add(docs,'section');appendix.className='kd-v2-card';appendix.dataset.orderDocument='appendix';
  add(appendix,'b',documents.documents[1].title+' · не выпущено');
  add(appendix,'p','Изделий: '+documents.documents[1].lines.length);
  button(appendix,'Посмотреть комплектацию','orderDocumentSpecification',()=>{spec.open=true;spec.querySelector('summary').focus();spec.scrollIntoView({block:'start'})});
  const acceptance=add(docs,'section');acceptance.className='kd-v2-card';acceptance.dataset.orderDocument='acceptance';
  add(acceptance,'b',documents.documents[2].title+' · не выпущен');add(acceptance,'p','Факт передачи и подписи не подтверждены');
  const checks=add(docs,'details');add(checks,'summary','Что требуется для выпуска · '+documents.documentReadiness.length);
  for(const check of documents.documentReadiness){const p=add(checks,'p',check.label);p.dataset.documentRequirement=check.key;}
  const hist=add(body,'details');add(hist,'summary','История версий');const historyBody=add(hist,'div');hist.ontoggle=async()=>{if(!hist.open)return;try{const rows=await store.history(order.id);if(!hist.isConnected)return;historyBody.replaceChildren();for(const h of rows)add(historyBody,'p','Версия '+h.revision+' · комплектация '+h.configurationRevision+' · '+h.updatedAt.slice(0,10)+(h.numbering?' · '+h.numbering.number:''))}catch(e){historyBody.textContent=e.message}};
  async function save(operation,rows){
   if(busy)return;busy=true;status.textContent='Сохранение…';
   const controls=[...body.querySelectorAll('button,input')];const oldDisabled=controls.map(c=>c.disabled);controls.forEach(c=>c.disabled=true);
   try{const result=await store.save({id:order.id,expectedRevision:order.revision,now:new Date().toISOString(),operation,...(operation==='numbering'?rows:{rows})});dirty=false;if(operation==='numbering'){await load(result.id)}else detail(result);status.textContent='Сохранено'}
   catch(e){status.textContent=e.message}
   finally{busy=false;controls.forEach((c,i)=>c.disabled=oldDisabled[i])}
  }
  button(body,'Обновить из замера','orderRefresh',()=>{
   if(busy)return;
   const unsaved=[...(numberingDirty?['номер договора']:[]),...(paymentDirty?['график платежей']:[])];
   const warning=unsaved.length?' Несохранённые изменения ('+unsaved.join(', ')+') будут отброшены.':'';
   if(confirm('Обновить комплектацию и предварительную спецификацию? При изменении сохранённый график будет сброшен, прежняя версия останется в истории.'+warning))save('refresh');
  });
  add(body,'h3','План платежей');
  add(body,'small','Условные суммы и даты. Не подтверждают оплату и стоимость заказа.');
  const list=add(body,'div');let rows=structuredClone(order.finance.plannedPayments);
  function renderRows(){
   list.replaceChildren();
   for(const r of rows){
    const card=add(list,'section');card.className='kd-v2-card';card.dataset.orderPayment=r.id;
    for(const [key,title,type] of [['label','Назначение','text'],['dueDate','Дата','date'],['amountKop','Плановая сумма, ₽','text']]){
     const l=add(card,'label');l.className='field';add(l,'span',title);const e=add(l,'input');e.type=type;e.dataset.orderField=key;
     if(key==='amountKop'){e.inputMode='decimal';e.value=r.amountText??(r.amountKop===null?'':String(r.amountKop/100))}
     else e.value=r[key]??'';
     e.oninput=()=>{dirty=true;paymentDirty=true;if(key==='amountKop')r.amountText=e.value;else r[key]=e.value};
    }
    button(card,'Удалить платёж','orderRemovePayment',()=>{if(busy)return;rows=rows.filter(x=>x.id!==r.id);dirty=true;paymentDirty=true;renderRows()});
   }
  }
  renderRows();
  button(body,'+ Добавить платёж','orderAddPayment',()=>{if(busy||rows.length>=24)return;rows.push({id:crypto.randomUUID(),label:'',dueDate:null,amountKop:null});dirty=true;paymentDirty=true;renderRows()});
  button(body,'Сохранить график','orderSavePayments',()=>{if(numberingDirty&&!confirm('Сохранить график и отбросить несохранённый номер?'))return;try{const clean=rows.map(r=>({id:r.id,label:r.label,dueDate:r.dueDate||null,amountKop:r.amountText===undefined?r.amountKop:amount(r.amountText)}));save('payments',clean)}catch(e){status.textContent=e.message}}).classList.add('primary');
 }
 dialog.addEventListener('close',()=>{++epoch;dialog.remove()},{once:true});load(initialId);
}
