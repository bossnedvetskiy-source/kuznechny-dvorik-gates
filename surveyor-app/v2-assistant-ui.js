import {financeBusinessDate} from './v2-business-date.js';
const groups={overdueContact:'Просроченные контакты',today:'На сегодня',clarify:'Уточнить планы',unscheduled:'Без следующего действия'};
const sources={sales:'Заявки',fulfillment:'Выдача',production:'Цех',finance:'Платежи'};
const states={overdue:'Просрочена',today:'Сегодня',planned:'Запланирована',unscheduled:'Без даты',closed:'Завершена'};
export function mountAssistantBoard(dialog,{actor,readAgenda,manualStore,initialTab='agenda',openSource,openSection}){
 if(actor?.role!=='owner')throw Error('Раздел недоступен');
 const add=(p,t,s)=>{const e=document.createElement(t);if(s!==undefined)e.textContent=s;p.append(e);return e};
 const btn=(p,s,key,fn,primary=false)=>{const e=add(p,'button',s);e.type='button';e.dataset[key]='';e.className='kd-v2-action'+(primary?' primary':'');e.onclick=fn;return e};
 const now=()=>new Date().toISOString();
 const root=add(dialog,'div');root.className='sheet kd-v2-sales';root.dataset.assistantBoard='';
 const head=add(root,'header');head.className='sheet-head';add(head,'h2','КД — Умный помощник');
 let tab=initialTab,agenda=null,manual=null,editing=null,busy=false,dirty=false,epoch=0;
 const leave=()=>!busy&&(!dirty||confirm('Отбросить несохранённые изменения?'));
 const close=()=>{if(leave())dialog.close()};btn(head,'Закрыть','assistantClose',close);
 dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
 add(root,'p','DEV · подсказки по локальным черновикам, не данные рабочего сервера.').className='kd-v2-note';
 const status=add(root,'p');status.dataset.assistantStatus='';status.setAttribute('role','status');
 const body=add(root,'div');
 async function load(){
  const token=++epoch;busy=true;dirty=false;editing=null;body.replaceChildren();status.textContent='Загрузка…';
  const at=now(),results=await Promise.allSettled([readAgenda(at),manualStore.list(at)]);
  if(!dialog.isConnected||token!==epoch)return;
  agenda=results[0].status==='fulfilled'?results[0].value:null;manual=results[1].status==='fulfilled'?results[1].value:null;
  busy=false;status.textContent=results.some(r=>r.status==='rejected')?'Часть данных недоступна':'';render();
 }
 async function save(taskId,expectedRevision,action,patch){
  if(busy)return;busy=true;status.textContent='Сохранение…';
  const controls=[...body.querySelectorAll('button,input')],old=controls.map(x=>x.disabled);controls.forEach(x=>x.disabled=true);
  try{
   await manualStore.save({taskId,expectedRevision,action,now:now(),...(patch===undefined?{}:{patch})});
   if(!dialog.isConnected)return;
   editing=null;dirty=false;
   try{manual=await manualStore.list(now())}catch{manual=null}
   if(!dialog.isConnected)return;busy=false;render();status.textContent=manual===null?'Сохранено, но список недоступен. Обновите.':'Сохранено';
  }catch(e){if(dialog.isConnected){busy=false;status.textContent=e.message;controls.forEach((x,i)=>x.disabled=old[i])}}
  finally{busy=false}
 }
 function field(p,label,key,type,value=''){
  const l=add(p,'label');l.className='field';add(l,'span',label);const e=add(l,'input');e.type=type;e.value=value;e.dataset[key]='';e.oninput=()=>dirty=true;return e;
 }
 const go=(source,id)=>{if(leave()){dialog.close();openSource(source,id)}};
 const section=key=>{if(leave()){dialog.close();openSection(key)}};
 function render(){
  body.replaceChildren();const tabs=add(body,'div');tabs.className='kd-v2-grid two';
  for(const [key,label] of [['agenda','Сегодня'],['personal','Мои задачи'],['analytics','Аналитика'],['integrations','Интеграции']]){
   const e=btn(tabs,label,'assistantTab',()=>{if(leave()){tab=key;editing=null;dirty=false;render()}});e.dataset.assistantTab=key;e.setAttribute('aria-pressed',String(tab===key));if(tab===key)e.classList.add('primary');
  }
  btn(body,'Обновить данные','assistantRefresh',()=>{if(leave())load()});
  if(tab==='agenda'){
   add(body,'h3','Что сделать сегодня?');
   if(!agenda){add(body,'p','Очередь недоступна. Обновите данные.');return}
   add(body,'p','Дата Мелеуза: '+agenda.today);
   add(body,'p',agenda.complete?'Подсказок: '+agenda.totalTasks:'Известных подсказок: '+agenda.knownTasks+' · часть данных недоступна').dataset.assistantCount='';
   for(const [key,s] of Object.entries(agenda.sources))if(s.status!=='available')add(body,'p',sources[key]+': нет данных');
   for(const [key,label] of Object.entries(groups)){
    const rows=agenda.tasks.filter(t=>t.group===key);if(!rows.length)continue;add(body,'h3',label);
    for(const t of rows){const c=add(body,'section');c.className='kd-v2-card';c.dataset.assistantTask=t.key;add(c,'b',t.label);add(c,'p',sources[t.source]+(t.dueDate?' · '+t.dueDate:''));add(c,'p',t.detail);btn(c,'Открыть источник','assistantOpenSource',()=>go(t.source,t.recordId))}
   }
   if(agenda.complete&&!agenda.tasks.length)add(body,'p','Нет подсказок по имеющимся локальным черновикам.');
   return;
  }
  if(tab==='personal'){
   add(body,'h3','Личные задачи');
   if(manual===null){add(body,'p','Личные задачи недоступны. Обновите данные.');return}
   btn(body,'+ Новая задача','manualNew',()=>{if(leave()){editing='new';dirty=false;render()}},true);
   const editor=(p,t)=>{const title=field(p,'Задача','manualTitle','text',t?.title||'');title.maxLength=250;const due=field(p,'Дата','manualDue','date',t?.dueDate||'');const id=t?.id||crypto.randomUUID();btn(p,'Сохранить','manualSave',()=>save(id,t?.revision||0,t?'edit':'create',{title:title.value,dueDate:due.value||null}),true);btn(p,'Отмена','manualCancel',()=>{if(leave()){editing=null;dirty=false;render()}})};
   if(editing==='new')editor(body,null);
   for(const t of manual.filter(t=>t.status!=='archived')){
    const c=add(body,'section');c.className='kd-v2-card';c.dataset.manualTask=t.id;add(c,'b',t.title);add(c,'p',states[t.dueState]+(t.dueDate?' · '+t.dueDate:''));
    if(editing===t.id){editor(c,t);continue}
    if(t.status==='open')btn(c,'Изменить','manualEdit',()=>{if(leave()){editing=t.id;dirty=false;render()}});
    btn(c,t.status==='open'?'Выполнено':'Открыть повторно','manualToggle',()=>{if(leave())save(t.id,t.revision,t.status==='open'?'complete':'reopen')});
    btn(c,'В архив','manualArchive',()=>{if(leave()&&confirm('Переместить задачу в архив?'))save(t.id,t.revision,'archive')});
   }
   if(!manual.some(t=>t.status!=='archived')&&editing!=='new')add(body,'p','Личных задач пока нет.');
   const archive=add(body,'details');add(archive,'summary','Архив · '+manual.filter(t=>t.status==='archived').length);for(const t of manual.filter(t=>t.status==='archived'))add(archive,'p',t.title);
   return;
  }
  if(tab==='analytics'){
   add(body,'h3','Локальная управленческая сводка');
   const metrics=[['Заявки (включая закрытые)',agenda?.sources.sales.recordCount??null],['Черновики заказов',agenda?.sources.fulfillment.recordCount??null],['Заказы без допуска',agenda?.sources.production.recordCount??null],['Личные открытые задачи',manual===null?null:manual.filter(t=>t.status==='open').length],['Фактическая выручка',null],['Подтверждённая задолженность',null],['Чистая прибыль',null]];
   for(const [label,value] of metrics){const c=add(body,'div');c.className='kd-v2-card';add(c,'small',label);add(c,'b',value===null?'Нет данных':String(value))}
   btn(body,'Источники обращений','assistantMarketing',()=>section('marketing'));btn(body,'Планы платежей','assistantFinance',()=>section('finance'));btn(body,'Потребность в материалах','assistantStock',()=>section('stock'));
   return;
  }
  add(body,'h3','Интеграции');for(const label of ['Google Calendar','Google Sheets','Авито']){const c=add(body,'div');c.className='kd-v2-card';add(c,'b',label);add(c,'p','Не подключено к новой системе. Рабочие данные не читаются и не изменяются.')}
  add(body,'p','Подключение только после проверки прав, резервного копирования, дублей и отдельного согласования.');
 }
 dialog.addEventListener('close',()=>{++epoch;dialog.remove()},{once:true});load();
}
