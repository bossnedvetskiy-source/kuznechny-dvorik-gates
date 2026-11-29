import {draftSourceReport} from './v2-marketing-report.js';
import {trainingQualitySummary} from './v2-quality-training.js';
import {financeBusinessDate} from './v2-business-date.js';
const cases={'training-gate-1':'Учебные ворота','training-fence-1':'Учебный забор'};
const categories={geometry:'Геометрия',coating:'Покрытие',hardware:'Фурнитура',installation:'Монтаж',other:'Прочее'};
const states={open:'Открыта',inProgress:'В работе',resolved:'Устранена'};
const actions={open:'Регистрация',assign:'Назначение',resolve:'Устранение',reopen:'Повторное открытие',prepareReview:'Черновик отзыва',cancelReview:'Отмена черновика'};
export function mountMarketingBoard(dialog,{actor,store,readSources,initialTab='sources'}){
 if(actor?.role!=='owner')throw Error('Раздел недоступен');
 const add=(p,t,s)=>{const e=document.createElement(t);if(s!==undefined)e.textContent=s;p.append(e);return e};
 const button=(p,s,key,fn)=>{const e=add(p,'button',s);e.type='button';e.className='kd-v2-action';e.dataset[key]='';e.onclick=fn;return e};
 const now=()=>new Date().toISOString(),today=()=>financeBusinessDate(now());
 let from=today().slice(0,7)+'-01',to=today(),tab=initialTab,state=null,sourceData=null,sourceError='',busy=false,dirty=false,epoch=0,selected=null;
 const root=add(dialog,'div');root.className='sheet kd-v2-sales';root.dataset.marketingBoard='';
 const head=add(root,'header');head.className='sheet-head';add(head,'h2','Маркетинг и качество');
 const leave=()=>!busy&&(!dirty||confirm('Отбросить несохранённые изменения?'));
 const close=()=>{if(leave())dialog.close()};
 button(head,'Закрыть','marketingClose',close);
 dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
 add(root,'p','DEV · локальные черновики и учебные данные. Ничего не отправляется клиентам.').className='kd-v2-note';
 const status=add(root,'p');status.dataset.marketingStatus='';status.setAttribute('role','status');
 const body=add(root,'div');
 const field=(p,label,key,type,value='',max=500)=>{const l=add(p,'label');l.className='field';add(l,'span',label);const e=add(l,'input');e.type=type;e.value=value;e.dataset[key]='';if(type==='text')e.maxLength=max;e.oninput=()=>dirty=true;return e};
 const select=(p,label,key,options,value)=>{const l=add(p,'label');l.className='field';add(l,'span',label);const e=add(l,'select');e.dataset[key]='';for(const [k,s] of Object.entries(options))e.add(new Option(s,k));if(value!==undefined)e.value=value;e.onchange=()=>dirty=true;return e};
 const primary=(p,s,key,fn)=>{const e=button(p,s,key,fn);e.classList.add('primary');return e};
 function changeTab(t){if(!leave())return;tab=t;selected=null;dirty=false;status.textContent='';render()}
 async function load(){
  const token=++epoch;busy=true;dirty=false;selected=null;body.replaceChildren();status.textContent='Загрузка…';
  const [quality,sources]=await Promise.allSettled([store.load(),readSources()]);
  if(!dialog.isConnected||token!==epoch)return;
  busy=false;
  if(quality.status==='rejected'){status.textContent=quality.reason.message;button(body,'Повторить','marketingRetry',load);return}
  state=quality.value;sourceData=sources.status==='fulfilled'?sources.value:null;sourceError=sources.status==='rejected'?sources.reason.message:'';
  render();status.textContent='';
 }
 async function commit(fn){
  if(busy)return;busy=true;status.textContent='Сохранение…';
  const controls=[...body.querySelectorAll('input,select,button')],disabled=controls.map(x=>x.disabled);controls.forEach(x=>x.disabled=true);
  try{const result=await fn();if(!dialog.isConnected)return;state=result;selected=null;dirty=false;busy=false;render();status.textContent='Сохранено'}
  catch(e){if(dialog.isConnected){busy=false;status.textContent=e.message;controls.forEach((x,i)=>x.disabled=disabled[i]);if(!body.querySelector('[data-marketing-retry]'))button(body,'Обновить данные','marketingRetry',()=>{if(leave())load()})}}
  finally{busy=false}
 }
 const post=(caseId,action,extra={})=>commit(()=>store.post({instanceId:state.instanceId,expectedRevision:state.revision,event:{id:crypto.randomUUID(),at:now(),caseId,action,...extra}}));
 function render(){
  body.replaceChildren();const tabs=add(body,'div');tabs.className='kd-v2-grid two';
  for(const [k,s] of [['sources','Источники'],['quality','Рекламации'],['reviews','Отзывы']]){
   const e=button(tabs,s,'marketingTab',()=>changeTab(k));e.dataset.marketingTab=k;e.setAttribute('aria-pressed',String(k===tab));if(k===tab)e.classList.add('primary');
  }
  if(tab==='sources'){
   add(body,'h3','Источники обращений');add(body,'p','По дате создания заявки и её текущему источнику. Черновик заказа не является продажей.');
   const dates=add(body,'div');dates.className='kd-v2-grid two';
   const a=field(dates,'С','marketingFrom','date',from),b=field(dates,'По','marketingTo','date',to);
   a.oninput=()=>{};b.oninput=()=>{};
   const results=add(body,'section');results.dataset.marketingResults='';
   const show=()=>{results.replaceChildren();try{
    if(!sourceData)throw Error(sourceError||'Нет данных');
    const report=draftSourceReport(sourceData.leads,sourceData.orders,actor,{from:a.value,to:b.value});from=a.value;to=b.value;
    add(results,'p','Обращения: '+report.leadCount+' · Черновики заказов: '+report.draftOrderCount).dataset.marketingTotals='';
    for(const row of report.rows){const c=add(results,'div');c.className='kd-v2-card';c.dataset.marketingSource='';add(c,'b',row.source??'Источник не указан');add(c,'p','Обращения: '+row.leads+' · Черновики заказов: '+row.orderDrafts+' · Отказы: '+row.lost)}
    if(!report.rows.length)add(results,'p','За выбранный период обращений нет.');
    add(results,'p','Подтверждённые продажи, рекламные расходы, выручка, стоимость привлечения и окупаемость: нет данных.').dataset.marketingUnknown='';
   }catch(e){add(results,'p',e.message)}};
   primary(body,'Показать','marketingApply',show);button(body,'Обновить из CRM','marketingRetry',()=>{if(leave())load()});show();return;
  }
  add(body,'h3',tab==='quality'?'Учебные рекламации':'Учебные отзывы');
  add(body,'p','Только два условных выполненных заказа. Реальные гарантийные обращения и отправка отзывов недоступны.');
  if(!state){primary(body,'Создать учебный журнал','marketingCreate',()=>commit(()=>store.create(now())));return}
  const summary=trainingQualitySummary(state,actor,today());
  if(tab==='reviews'){
   for(const row of summary.reviews){const c=add(body,'section');c.className='kd-v2-card';c.dataset.reviewCase=row.caseId;add(c,'b',cases[row.caseId]);add(c,'p',({notPrepared:'Не подготовлен',prepared:'Черновик подготовлен',cancelled:'Черновик отменён'})[row.status]);add(c,'p',row.text);
    button(c,row.status==='prepared'?'Отменить черновик':'Подготовить черновик','reviewAction',()=>post(row.caseId,row.status==='prepared'?'cancelReview':'prepareReview'));add(c,'small','Отправка отключена.');
   }
  }else{
   add(body,'p','Открытые: '+summary.openCount+' · Просроченные: '+summary.overdueCount).dataset.qualityCounts='';
   primary(body,'Новая рекламация','qualityNew',()=>{if(leave()){selected='new';dirty=false;render()}});
   if(selected==='new'){
    const c=add(body,'section');c.className='kd-v2-card';const job=select(c,'Учебный заказ','qualityCase',cases),category=select(c,'Категория','qualityCategory',categories),description=field(c,'Описание дефекта','qualityDescription','text');
    primary(c,'Сохранить рекламацию','qualitySave',()=>post(job.value,'open',{ticketId:crypto.randomUUID(),category:category.value,description:description.value}));
   }
   for(const t of summary.tickets){
    const c=add(body,'section');c.className='kd-v2-card';c.dataset.qualityTicket=t.id;
    add(c,'b',categories[t.category]+' · '+states[t.status]+(t.overdue?' · Просрочена':''));
    add(c,'p',cases[t.caseId]+' · '+t.description);if(t.responsible)add(c,'p',t.responsible+' · '+t.dueDate);if(t.resolution)add(c,'p',t.resolution);
    button(c,selected===t.id?'Закрыть карточку':'Открыть карточку','qualityEdit',()=>{if(leave()){selected=selected===t.id?null:t.id;dirty=false;render()}});
    if(selected!==t.id)continue;
    if(t.status!=='resolved'){
     const responsible=field(c,'Ответственный (учебный)','qualityResponsible','text',t.responsible||'',120),due=field(c,'Срок','qualityDue','date',t.dueDate||today());due.min=today();
     primary(c,'Назначить','qualityAssign',()=>{if(t.status==='inProgress'&&c.querySelector('[data-quality-resolution]').value.trim()&&!confirm('Сохранить назначение без текста устранения?'))return;post(t.caseId,'assign',{ticketId:t.id,responsible:responsible.value,dueDate:due.value})});
     if(t.status==='inProgress'){const resolution=field(c,'Что исправлено','qualityResolution','text');primary(c,'Устранена','qualityResolve',()=>{if((responsible.value!==t.responsible||due.value!==t.dueDate)&&!confirm('Закрыть рекламацию без изменения назначения?'))return;post(t.caseId,'resolve',{ticketId:t.id,resolution:resolution.value})})}
    }else{const reason=field(c,'Причина повторного открытия','qualityReason','text','',250);primary(c,'Открыть повторно','qualityReopen',()=>post(t.caseId,'reopen',{ticketId:t.id,reason:reason.value}))}
   }
  }
  const history=add(body,'details');history.dataset.qualityHistory='';add(history,'summary','История · '+state.events.length);
  for(const e of state.events.slice().reverse())add(history,'p',financeBusinessDate(e.at)+' · '+cases[e.caseId]+' · '+actions[e.action]+(e.reason?' · '+e.reason:'')+(e.resolution?' · '+e.resolution:''));
 }
 dialog.addEventListener('close',()=>{++epoch;dialog.remove()},{once:true});load();
}
