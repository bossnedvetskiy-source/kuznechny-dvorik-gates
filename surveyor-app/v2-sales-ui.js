import {financeBusinessDate} from './v2-business-date.js';
import {SALES_STAGES,salesContactState} from './v2-sales-draft.js';
const stages={new:'Новая',contact:'Контакт',measurement:'Замер',proposalDraft:'Черновик КП',followUp:'Следующий контакт',lost:'Отказ'};
const contact={overdue:'Просрочено',today:'Сегодня',planned:'Запланировано',unscheduled:'Без даты',closed:'Закрыта'};
const priority={overdue:0,today:1,planned:2,unscheduled:3,closed:4};
function localDate(){return financeBusinessDate(new Date().toISOString())}
export function mountSalesBoard(dialog,{store,listLinks,openSurvey,createOrder,initialId=null,initialView='all',initialSurveyId=null}){
 const add=(p,t,s)=>{const e=document.createElement(t);if(s!==undefined)e.textContent=s;p.append(e);return e};
 const button=(p,s,key,fn)=>{const e=add(p,'button',s);e.type='button';e.className='kd-v2-action';e.dataset[key]='';e.onclick=fn;return e};
 const root=add(dialog,'div');root.className='sheet kd-v2-sales';root.dataset.salesBoard='';
 const head=add(root,'header');head.className='sheet-head';add(head,'h2',initialView==='calendar'?'Календарь контактов':initialView==='proposals'?'Предложения · черновики':'Заявки');
 let editing=false,dirty=false,busy=false,epoch=0,calendarFilter='all';
 const close=()=>{if(busy)return;if(dirty&&!window.confirm('Закрыть без сохранения заявки?'))return;dialog.close()};
 button(head,'Закрыть','salesClose',close);
 dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
 const status=add(root,'p');status.setAttribute('role','status');status.dataset.salesStatus='';
 add(root,'p','DEV · локальные тестовые заявки. Не отправляет КП и не создаёт договор.').className='kd-v2-note';
 const body=add(root,'div');let records=[],links={clients:[],surveys:[]};
 const current=token=>dialog.isConnected&&token===epoch;
 const label=(id,rows)=>rows.find(r=>r.id===id)?.label||(id?'Связь недоступна':'Без клиента');
 async function load(id=null,focusSurvey=false){
  const token=++epoch;editing=false;dirty=false;body.replaceChildren();status.textContent='Загрузка…';
  try{
   const [items,options]=await Promise.all([store.list(),listLinks()]);
   if(!current(token))return;
   records=items;links=options;status.textContent='';
   if(initialSurveyId){const linked=links.surveys.find(s=>s.id===initialSurveyId&&s.proposalAvailable);if(!linked)throw Error('Замер недоступен');records=records.filter(r=>r.surveyId===initialSurveyId);if(focusSurvey&&records.length===1){edit(records[0]);return}if(!records.length&&!id){edit(null,linked);return}}
   const target=id?records.find(r=>r.id===id):null;if(target){edit(target);return}renderList();if(id)status.textContent='Заявка недоступна';
  }catch(e){if(current(token)){status.textContent=e.message;button(body,'Повторить','salesRetry',load)}}
 }
 function renderList(){
  body.replaceChildren();if(initialSurveyId)add(body,'p','Заявки по сохранённому замеру. Выберите существующую.');else if(initialView==='all')button(body,'+ Новая заявка','salesNew',()=>edit(null)).classList.add('primary');else if(initialView==='proposals')add(body,'p','Заявки со связанным черновиком сметы. Выпуск КП не согласован.');else{add(body,'p','Следующие контакты из ваших локальных заявок. Внешний календарь не подключён.');const l=add(body,'label');l.className='field';add(l,'span','Показать');const e=add(l,'select');e.dataset.salesCalendarFilter='';for(const [k,t] of [['all','Все открытые'],['overdue','Просроченные'],['today','Сегодня'],['planned','Предстоящие'],['unscheduled','Без даты']])e.add(new Option(t,k));e.value=calendarFilter;e.onchange=()=>{calendarFilter=e.value;renderList()}}
  const today=localDate();
  const sorted=records.filter(r=>initialView==='calendar'?r.stage!=='lost'&&(calendarFilter==='all'||salesContactState(r,today)===calendarFilter):initialView!=='proposals'||r.stage!=='lost'&&links.surveys.some(s=>s.id===r.surveyId&&s.proposalAvailable)).sort((a,b)=>priority[salesContactState(a,today)]-priority[salesContactState(b,today)]||(a.nextContactDate||'9999').localeCompare(b.nextContactDate||'9999')||b.updatedAt.localeCompare(a.updatedAt));
  if(!sorted.length)add(body,'p',initialView==='calendar'?'Нет контактов в выбранной группе.':initialView==='proposals'?'Нет связанных черновиков предложений. Создайте смету и свяжите её с заявкой.':'Заявок пока нет. Создайте первое обращение.');
  let lastGroup=null;
  for(const r of sorted){
   if(initialView==='calendar'){const group=salesContactState(r,today);if(group!==lastGroup){add(body,'h3',contact[group]);lastGroup=group}}
   const card=add(body,'section');card.className='kd-v2-card';card.dataset.salesRecord=r.id;
   add(card,'b',r.description||label(r.clientId,links.clients));
   add(card,'p',label(r.clientId,links.clients)+' · '+stages[r.stage]);
   const state=add(card,'p',contact[salesContactState(r,today)]+(r.nextContactDate?' · '+r.nextContactDate+' · '+r.nextAction:''));state.dataset.salesContactState=salesContactState(r,today);
   button(card,'Открыть заявку','salesEdit',()=>edit(r));
  }
 }
 function edit(record,fromSurvey=null){
  ++epoch;editing=true;dirty=false;body.replaceChildren();status.textContent='';
  const form=add(body,'form');form.noValidate=true;form.dataset.salesForm='';
  add(form,'h3',record?'Обращение':'Новая заявка');
  const field=(title,key,type='text')=>{const l=add(form,'label');l.className='field';add(l,'span',title);const e=add(l,type==='textarea'?'textarea':type==='select'?'select':'input');if(type!=='textarea'&&type!=='select')e.type=type;e.dataset.salesField=key;return e};
  const textField=(title,key,max,type='text')=>{const e=field(title,key,type);e.maxLength=max;e.value=record?.[key]||'';return e};
  const description=textField('Что нужно клиенту','description',1000,'textarea'),source=textField('Источник обращения','source',100);
  const client=field('Клиент','clientId','select'),survey=field('Замер','surveyId','select'),stage=field('Этап','stage','select');
  function options(el,rows,value,empty){el.replaceChildren(new Option(empty,''));for(const r of rows)el.add(new Option(r.label,r.id));if(value&&!rows.some(r=>r.id===value))el.add(new Option('Связь недоступна',value));el.value=value||''}
  options(client,links.clients,record?.clientId??fromSurvey?.clientId,'Без клиента');
  function fillSurveys(value){options(survey,links.surveys.filter(r=>r.clientId===client.value),value,'Без замера')}
  fillSurveys(record?.surveyId??fromSurvey?.id);
  if(fromSurvey){client.disabled=true;survey.disabled=true;add(form,'small','Клиент и замер перенесены из сохранённой сметы.');}
  client.onchange=()=>fillSurveys('');
  for(const s of SALES_STAGES)stage.add(new Option(stages[s],s));
  stage.value=record?.stage||(fromSurvey?'measurement':'new');
  const date=field('Следующий контакт · дата','nextContactDate','date');date.value=record?.nextContactDate||'';
  const action=textField('Что сделать','nextAction',250),reason=textField('Причина отказа','lostReason',250);
  const contactHelp=add(action.parentElement,'small','Для следующего контакта укажите и дату, и действие. Если контакт не запланирован, оба поля можно оставить пустыми.');
  contactHelp.id='kd-sales-contact-help';
  const errors=new Map();
  for(const field of [date,action]){
   const message=add(field.parentElement,'small');message.dataset.salesFieldError=field.dataset.salesField;message.id='kd-sales-error-'+field.dataset.salesField;message.hidden=true;message.setAttribute('role','alert');errors.set(field,message);
  }
  function contactRequirements(){
   const active=stage.value!=='lost';date.required=active&&Boolean(action.value.trim());action.required=active&&Boolean(date.value);
   date.parentElement.querySelector('span').textContent='Следующий контакт · дата'+(date.required?' *':'');
   action.parentElement.querySelector('span').textContent='Что сделать'+(action.required?' *':'');
   for(const [field,message] of errors){message.hidden=true;message.textContent='';field.removeAttribute('aria-invalid');field.setAttribute('aria-describedby',field===action?contactHelp.id:contactHelp.id)}
  }
  function contactError(){
   contactRequirements();const field=date.required&&!date.value?date:action.required&&!action.value.trim()?action:null;if(!field)return false;
   const message=errors.get(field);message.hidden=false;message.textContent=field===date?'Укажите дату следующего контакта.':'Укажите действие следующего контакта.';
   field.setAttribute('aria-invalid','true');field.setAttribute('aria-describedby',message.id+' '+contactHelp.id);status.textContent=message.textContent;field.focus();field.scrollIntoView({block:'nearest'});return true;
  }
  const syncStage=()=>{reason.parentElement.hidden=stage.value!=='lost';if(stage.value==='lost'){date.value='';action.value='';date.disabled=true;action.disabled=true}else{reason.value='';date.disabled=false;action.disabled=false}};
  stage.onchange=()=>{syncStage();contactRequirements()};syncStage();contactRequirements();
  form.oninput=()=>{dirty=true;contactRequirements()};form.onchange=()=>{dirty=true;contactRequirements()};
  const id=record?.id||crypto.randomUUID(),revision=record?.revision||0;
  const save=add(form,'button','Сохранить заявку');save.type='submit';save.className='kd-v2-action primary';save.dataset.salesSave='';
  const back=button(form,fromSurvey?'Закрыть без сохранения':'К списку','salesBack',()=>{if(busy||dirty&&!window.confirm('Вернуться без сохранения заявки?'))return;if(fromSurvey){dialog.close();return}load()});
  const linked=links.surveys.find(s=>s.id===record?.surveyId);
  const openLinked=async proposal=>{if(busy||dirty&&!window.confirm('Открыть сохранённый замер без несохранённых изменений?'))return;busy=true;try{await openSurvey(record.surveyId,{proposal});dialog.close()}catch(e){status.textContent=e.message}finally{busy=false}};
  if(linked){button(form,'Открыть связанный замер','salesOpenSurvey',()=>openLinked(false));if(linked.proposalAvailable)button(form,'Открыть черновик комплектации КП','salesOpenProposal',()=>openLinked(true));}
  if(linked?.proposalAvailable&&record.stage!=='lost'&&createOrder)button(form,'Создать / открыть черновик заказа','salesCreateOrder',async()=>{if(busy||dirty){status.textContent='Сначала сохраните заявку';return}busy=true;try{await createOrder(record.id)}catch(e){status.textContent=e.message}finally{busy=false}});
  if(linked?.proposalAvailable)add(form,'small','Предложение использует сохранённую смету. Цена и выпуск КП не утверждены.');
  form.onsubmit=async e=>{
   e.preventDefault();if(busy||contactError())return;busy=true;save.disabled=true;back.disabled=true;status.textContent='Сохранение…';
   try{
    await store.save({id,expectedRevision:revision,now:new Date().toISOString(),...(fromSurvey?{fromSurveyId:fromSurvey.id}:{}),patch:{description:description.value,source:source.value,clientId:client.value,surveyId:survey.value,stage:stage.value,nextContactDate:date.value||null,nextAction:action.value,lostReason:reason.value}});
    dirty=false;busy=false;await load(initialSurveyId?id:null);
   }catch(e){status.textContent=e.message;busy=false;save.disabled=false;back.disabled=false}
  };
 }
 dialog.addEventListener('close',()=>{++epoch;dialog.remove()},{once:true});
 load(initialId,true);
}
