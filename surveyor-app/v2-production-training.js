import {wageScenario} from './v2-scenario-pricing.js';
// Training workflow only. No import from an order, no issue/release function,
// no commercial values, customer records, actual inventory or production events.
export const TRAINING_ACTORS=Object.freeze({
 owner:Object.freeze({id:'training-owner',role:'owner'}),
 welder:Object.freeze({id:'training-welder',role:'welder'}),
 painter:Object.freeze({id:'training-painter',role:'painter'}),
 installer:Object.freeze({id:'training-installer',role:'installer'})
});
const scenarios=Object.freeze({
 bare:Object.freeze(['welder']),
 painted:Object.freeze(['welder','painter']),
 installed:Object.freeze(['welder','installer']),
 complete:Object.freeze(['welder','painter','installer'])
});
const names={welder:'Изготовление',painter:'Покраска',installer:'Монтаж'};
const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
function actorOk(actor){return Object.hasOwn(TRAINING_ACTORS,actor?.role)&&TRAINING_ACTORS[actor.role].id===actor.id}
function owner(actor){if(!actorOk(actor)||actor.role!=='owner')throw Error('Доступно только учебному руководителю')}
function initial(scenario,createdAt){
 if(!Object.hasOwn(scenarios,scenario)||!stamp(createdAt))throw Error('Выберите учебный маршрут');
 return {version:1,kind:'trainingOnly',scenario,createdAt,updatedAt:createdAt,revision:0,canReleaseProduction:false,events:[],tasks:scenarios[scenario].map((role,i)=>({id:'training-'+scenario+'-'+role,role,title:names[role],dependsOn:i?'training-'+scenario+'-'+scenarios[scenario][i-1]:null,status:'waiting',assignee:null,dueDate:null,lastReason:null}))};
}
export function newTrainingRoute(scenario,actor,now){owner(actor);return initial(scenario,now)}
function apply(state,event){
 const {taskId,action,actor,at,assignee,dueDate,reason}=event;
 if(!actorOk(actor)||!stamp(at)||at<state.updatedAt||state.events.length>=500)throw Error('Проверьте учебное действие');
 const task=state.tasks.find(t=>t.id===taskId);
 if(!task)throw Error('Задание не найдено');
 const isOwner=actor.role==='owner',worker=actor.role===task.role&&actor.id===task.assignee;
 const ready=!task.dependsOn||state.tasks.find(t=>t.id===task.dependsOn)?.status==='accepted';
 const explanation=typeof reason==='string'?reason.trim():'';
 const simple=['start','complete','accept','return','block','resume'];
 if(!['assign',...simple].includes(action)||action!=='assign'&&(assignee!==undefined||dueDate!==undefined)||!['return','block'].includes(action)&&reason!==undefined||['return','block'].includes(action)&&(!explanation||explanation.length>250))throw Error('Проверьте параметры действия');
 switch(action){
 case 'assign':
  if(!isOwner||!['waiting','assigned'].includes(task.status)||assignee!==TRAINING_ACTORS[task.role].id||dueDate!==null&&!date(dueDate))throw Error('Назначение недоступно');
  task.assignee=assignee;task.dueDate=dueDate;task.status='assigned';break;
 case 'start':
  if(!(isOwner||worker)||task.status!=='assigned'||!ready)throw Error('Сначала назначьте и примите предыдущую работу');
  task.status='working';break;
 case 'complete':
  if(!(isOwner||worker)||task.status!=='working'||!ready)throw Error('Задание не в работе');
  task.status='completed';break;
 case 'accept':
  if(!isOwner||task.status!=='completed'||!ready)throw Error('Приёмка недоступна');
  task.status='accepted';task.lastReason=null;break;
 case 'return':
  if(!isOwner||task.status!=='completed')throw Error('Возврат недоступен');
  task.status='assigned';task.lastReason=explanation;break;
 case 'block':
  if(!(isOwner||worker)||task.status!=='working')throw Error('Остановка недоступна');
  task.status='blocked';task.lastReason=explanation;break;
 case 'resume':
  if(!(isOwner||worker)||task.status!=='blocked'||!ready)throw Error('Возобновление недоступно');
  task.status='working';task.lastReason=null;break;
 }
 const recorded={taskId,action,actor:{id:actor.id,role:actor.role},at};
 if(action==='assign'){recorded.assignee=assignee;recorded.dueDate=dueDate}
 if(['return','block'].includes(action))recorded.reason=explanation;
 state.events.push(recorded);state.updatedAt=at;state.revision++;
 return state;
}
// Reconstruct from an allowlisted training template and event log, never trust cached statuses.
export function restoreTrainingRoute(raw){
 if(raw?.kind!=='trainingOnly'||raw.version!==1||raw.canReleaseProduction!==false||!Array.isArray(raw.events)||raw.events.length>500||raw.revision!==raw.events.length)throw Error('Учебный маршрут повреждён');
 let state=initial(raw.scenario,raw.createdAt);
 for(const event of raw.events)state=apply(state,event);
 if(raw.updatedAt!==state.updatedAt)throw Error('Учебный маршрут повреждён');
 return state;
}
export function transitionTrainingRoute(raw,{actor,taskId,action,expectedRevision,now,assignee,dueDate,reason}){
 const state=restoreTrainingRoute(raw);
 if(state.revision!==expectedRevision)throw Error('Задание изменилось. Обновите данные');
 return apply(state,{actor,taskId,action,at:now,assignee,dueDate,reason});
}
export function visibleTrainingTasks(raw,actor){
 if(!actorOk(actor))return [];
 const state=restoreTrainingRoute(raw);
 return state.tasks.filter(t=>actor.role==='owner'||t.assignee===actor.id).map(t=>({...t,trainingOnly:true,ready:!t.dependsOn||state.tasks.find(p=>p.id===t.dependsOn)?.status==='accepted'}));
}
// History is projected only for the training supervisor, from replayed events.
export function trainingActionHistory(raw,actor){
 if(!actorOk(actor)||actor.role!=='owner')return [];
 const state=restoreTrainingRoute(raw),tasks=new Map(state.tasks.map(t=>[t.id,t]));
 return state.events.map((e,i)=>({sequence:i+1,taskTitle:tasks.get(e.taskId).title,taskRole:tasks.get(e.taskId).role,action:e.action,actorRole:e.actor.role,at:e.at,...(e.action==='assign'?{dueDate:e.dueDate}:{}),...(e.reason?{reason:e.reason}:{})})).reverse();
}
// Synthetic fixed training tariffs only. Never change this revision in place.
const TRAINING_PAY_REVISION='training-pay-v1';
const TRAINING_RATES=Object.freeze({welder:11100,painter:22200,installer:33300});
// One replayed acceptance = one accrual, not a payment or a real payroll ledger.
export function trainingWageSummary(raw,actor){
 if(!actorOk(actor))throw Error('Учебные начисления недоступны');
 const state=restoreTrainingRoute(raw),tasks=new Map(state.tasks.map(t=>[t.id,t]));
 const entries=state.events.flatMap((e,i)=>{
  if(e.action!=='accept')return [];
  const task=tasks.get(e.taskId);
  if(actor.role!=='owner'&&task.assignee!==actor.id)return [];
  const amountKop=wageScenario([{unit:'job',quantity100:100,rateKop:TRAINING_RATES[task.role]}]).totalKop;
  return [{id:task.id+':'+(i+1),taskId:task.id,taskTitle:task.title,employeeId:task.assignee,employeeRole:task.role,acceptedAt:e.at,tariffRevision:TRAINING_PAY_REVISION,amountKop,status:'accrued'}];
 });
 return {trainingOnly:true,tariffRevision:TRAINING_PAY_REVISION,entries,accruedKop:entries.reduce((sum,e)=>sum+e.amountKop,0),paidKop:null,canAffectRealPayroll:false};
}
// The current order API only returns drafts. Do not infer approved release even from
// forged flags. A future authenticated server gate must be implemented separately.
export function blockedOrderQueue(orders,actor){
 if(actor?.role!=='owner'||typeof actor.id!=='string'||!actor.id||!Array.isArray(orders))return [];
 return orders.filter(o=>typeof o?.id==='string'&&Number.isSafeInteger(o.configurationRevision)&&o.configurationRevision>0).map(o=>({orderId:o.id,configurationRevision:o.configurationRevision,itemCount:Array.isArray(o.source?.items)?o.source.items.length:null,status:'blocked',canReleaseProduction:false,reason:'Нет проверенного допуска по договору и техническим данным'}));
}
