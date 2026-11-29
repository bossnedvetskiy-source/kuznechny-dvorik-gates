// Local DEV personal tasks only; no assignment to real employees or modification of source records.
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const fields=['version','id','ownerId','revision','title','dueDate','status','createdAt','updatedAt','completedAt','archivedAt'];
export function checkManualTaskActor(actor){
 if(actor?.role!=='owner'||!id(actor.id))throw Error('Личные задачи недоступны');
}
function title(v){if(typeof v!=='string'||!v.trim()||v.trim().length>250)throw Error('Укажите задачу');return v.trim()}
export function normalizeManualTask(raw,actor){
 checkManualTaskActor(actor);
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!fields.includes(k))||raw.version!==1||!id(raw.id)||raw.ownerId!==actor.id||!Number.isSafeInteger(raw.revision)||raw.revision<1||!['open','done','archived'].includes(raw.status)||!stamp(raw.createdAt)||!stamp(raw.updatedAt)||raw.updatedAt<raw.createdAt||raw.dueDate!==null&&!date(raw.dueDate))throw Error('Проверьте личную задачу');
 const within=t=>stamp(t)&&t>=raw.createdAt&&t<=raw.updatedAt;
 if(raw.status==='open'&&(raw.completedAt!==null||raw.archivedAt!==null)||raw.status==='done'&&(!within(raw.completedAt)||raw.archivedAt!==null)||raw.status==='archived'&&(!within(raw.archivedAt)||raw.completedAt!==null&&(!within(raw.completedAt)||raw.completedAt>raw.archivedAt)))throw Error('Проверьте состояние задачи');
 return {...raw,title:title(raw.title)};
}
export function changeManualTask(existing,{actor,taskId,expectedRevision,action,patch,now}){
 checkManualTaskActor(actor);
 if(!id(taskId)||!stamp(now)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error('Проверьте операцию');
 const editable=()=>{if(!patch||typeof patch!=='object'||Array.isArray(patch)||Object.keys(patch).some(k=>!['title','dueDate'].includes(k)))throw Error('Проверьте поля задачи');return patch};
 if(existing===null){
  if(action!=='create'||expectedRevision!==0)throw Error('Задача не найдена');
  return normalizeManualTask({version:1,id:taskId,ownerId:actor.id,revision:1,title:'',dueDate:null,status:'open',createdAt:now,updatedAt:now,completedAt:null,archivedAt:null,...editable()},actor);
 }
 const old=normalizeManualTask(existing,actor);
 if(old.id!==taskId||old.revision!==expectedRevision||old.revision>=Number.MAX_SAFE_INTEGER||now<old.updatedAt)throw Error('Задача изменилась. Обновите данные');
 if(action!=='edit'&&patch!==undefined)throw Error('Лишние параметры операции');
 let next={...old,revision:old.revision+1,updatedAt:now};
 if(action==='edit'&&old.status==='open')next={...next,...editable()};
 else if(action==='complete'&&old.status==='open')next={...next,status:'done',completedAt:now};
 else if(action==='reopen'&&old.status==='done')next={...next,status:'open',completedAt:null};
 else if(action==='archive'&&old.status!=='archived')next={...next,status:'archived',archivedAt:now};
 else throw Error('Действие недоступно');
 return normalizeManualTask(next,actor);
}
export function manualTaskList(records,actor,today){
 checkManualTaskActor(actor);
 if(!Array.isArray(records)||!date(today))throw Error('Проверьте список задач');
 const seen=new Set();
 const rows=records.map(raw=>{const t=normalizeManualTask(raw,actor);if(seen.has(t.id))throw Error('Дубли задач');seen.add(t.id);return {...t,dueState:t.status!=='open'?'closed':t.dueDate===null?'unscheduled':t.dueDate<today?'overdue':t.dueDate===today?'today':'planned'}});
 return rows.sort((a,b)=>Number(a.status!=='open')-Number(b.status!=='open')||(a.dueDate??'9999-12-31').localeCompare(b.dueDate??'9999-12-31')||a.id.localeCompare(b.id));
}
