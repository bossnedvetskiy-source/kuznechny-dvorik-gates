// Production server adapter. Not the training store. Do not mount until a
// separate authenticated origin and account-bound transport are available.
// A pending transition is NOT an accepted task, an accrual or a payment.
import {financeBusinessDate,payrollScheduleDates} from './v2-business-date.js';
const roles=['owner','welder','master','painter','sheather','contractor'];
const ops={fabrication:['welder','master'],painting:['painter'],sheathing:['sheather'],installation:['contractor']};
const operationCostGroup=op=>op==='installation'?'installation':op==='sheathing'?'processing':'wages';
const states=['waiting','assigned','working','completed','accepted','blocked'];
const actions={assign:['waiting','assigned'],start:['assigned'],complete:['working'],accept:['completed'],return:['completed'],block:['working'],resume:['blocked']};
const next={assign:'assigned',start:'working',complete:'completed',accept:'accepted',return:'assigned',block:'blocked',resume:'working'};
const ownerOnly=['assign','accept','return'];
const leaseMs=7*24*60*60*1000;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9:_-]{1,80}$/.test(x);
const staffId=x=>typeof x==='string'&&/^surveyor:[1-9]\d{0,9}$/.test(x);
const rev=x=>Number.isSafeInteger(x)&&x>=0&&x<=2147483647;
const date=x=>x===null||typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const err=message=>Error(message);
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const network=e=>e?.network===true||e?.offline===true;
function cleanTask(raw,actor){
 const keys=['id','orderId','orderNumber','configurationRevision','contractRevision','itemId','operation','eligibleRole','title','drawingRevision','revision','status','active','dueDate','assigneeId','lastReason','acceptedAt','accrual'];
 if(!exact(raw,keys)||!id(raw.id)||!id(raw.orderId)||!id(raw.itemId)||!id(raw.drawingRevision)||!rev(raw.revision)||!rev(raw.configurationRevision)||!raw.configurationRevision||!rev(raw.contractRevision)||!raw.contractRevision||
    !Object.hasOwn(ops,raw.operation)||!ops[raw.operation].includes(raw.eligibleRole)||!states.includes(raw.status)||typeof raw.active!=='boolean'||!date(raw.dueDate)||
    typeof raw.title!=='string'||raw.title.length>180||typeof raw.orderNumber!=='string'||raw.orderNumber.length>80||
    raw.assigneeId!==null&&!staffId(raw.assigneeId)||raw.lastReason!==null&&(typeof raw.lastReason!=='string'||raw.lastReason.length>250)||
    raw.acceptedAt!==null&&(typeof raw.acceptedAt!=='string'||raw.acceptedAt.length>40))throw err('Некорректное серверное задание');
 if(actor.role!=='owner'&&(raw.assigneeId!==actor.id||raw.eligibleRole!==actor.role))throw err('Чужое серверное задание');
 const a=raw.accrual;
 if(raw.status==='accepted'){
  if(!raw.acceptedAt||!exact(a,['costGroup','amountKop','tariffRevision','status'])||a.costGroup!==operationCostGroup(raw.operation)||
    (a.amountKop===null?(a.tariffRevision!==null||a.status!=='awaitingRate'):(!Number.isSafeInteger(a.amountKop)||a.amountKop<0||!id(a.tariffRevision)||a.status!=='accrued')))throw err('Некорректное начисление');
  // The order and monthly projections must reject the same invalid acceptance date.
  productionAcceptanceDate(raw.acceptedAt);
 }else if(a!==null||raw.acceptedAt!==null)throw err('Начисление до приёмки');
 return structuredClone(raw);
}
function cleanList(response,actor){
 if(!exact(response,['tasks','canReleaseProduction'])||response.canReleaseProduction!==false||!Array.isArray(response.tasks)||response.tasks.length>500)throw err('Некорректная очередь сервера');
 const tasks=response.tasks.map(t=>cleanTask(t,actor));
 if(new Set(tasks.map(t=>t.id)).size!==tasks.length)throw err('Повтор задания');
 return tasks;
}
function cleanAssignees(response){
 if(!exact(response,['assignees'])||!Array.isArray(response.assignees)||response.assignees.length>500||
    response.assignees.some(r=>!exact(r,['id','name','role'])||!staffId(r.id)||typeof r.name!=='string'||!r.name.trim()||r.name.length>120||!roles.slice(1).includes(r.role))||
    new Set(response.assignees.map(r=>r.id)).size!==response.assignees.length)throw err('Список исполнителей не подтверждён');
 return structuredClone(response.assignees);
}
// Read-only owner projection from the same authoritative task snapshot.
 // Never infer a payment, complete cost, or profit from accepted work alone.
function groupOrderAccruals(tasks){
 const groups=new Map(),operations=new Set();
 const costGroup=()=>({knownKop:0,knownCount:0,unknownCount:0,acceptedCount:0,unacceptedCount:0});
 for(const t of tasks){
  const key=JSON.stringify([t.orderId,t.configurationRevision,t.contractRevision]);
  const operationKey=JSON.stringify([key,t.itemId,t.operation]);
  if(operations.has(operationKey))throw err('Повтор производственной операции');
  operations.add(operationKey);
  if(!groups.has(key))groups.set(key,{
   orderId:t.orderId,orderNumber:t.orderNumber,configurationRevision:t.configurationRevision,contractRevision:t.contractRevision,
   activeCount:0,acceptedCount:0,unacceptedCount:0,unknownCount:0,knownCount:0,knownAccruedKop:0,
   wages:costGroup(),installation:costGroup(),processing:costGroup(),acceptedAccruedKop:null,paidKop:null,actualCostKop:null,profitKop:null,canPostPayment:false
  });
  const g=groups.get(key);
  if(g.orderNumber!==t.orderNumber)throw err('Номер заказа не соответствует версии');
  if(t.active)g.activeCount++;
  const cost=g[operationCostGroup(t.operation)];
  if(t.status!=='accepted'){if(t.active){g.unacceptedCount++;cost.unacceptedCount++}continue}
  if(!t.assigneeId||!t.accrual||t.accrual.costGroup!==operationCostGroup(t.operation))throw err('Начисление без основания');
  g.acceptedCount++;cost.acceptedCount++;
  if(t.accrual.amountKop===null){g.unknownCount++;cost.unknownCount++;continue}
  g.knownCount++;cost.knownCount++;
  g.knownAccruedKop+=t.accrual.amountKop;cost.knownKop+=t.accrual.amountKop;
  if(!Number.isSafeInteger(g.knownAccruedKop)||!Number.isSafeInteger(cost.knownKop))throw err('Сумма превышает допустимую точность');
 }
 return [...groups.values()].map(g=>({...g,acceptedAccruedKop:g.acceptedCount&&!g.unknownCount?g.knownAccruedKop:null}));
}
export function productionOrderAccruals(response,actor){
 if(actor?.role!=='owner'||!validActor(actor))throw err('Расчёты недоступны');
 return groupOrderAccruals(cleanList(response,actor));
}
// MySQL stores accepted_at in UTC with microseconds. Convert explicitly,
// never use the browser's timezone or confuse acceptance and payment dates.
export function productionAcceptanceDate(at){
 if(typeof at!=='string')throw err('Дата приёмки не подтверждена');
 const sql=/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})\.(\d{6})$/.exec(at);
 const iso=sql?sql[1]+'T'+sql[2]+'.'+sql[3].slice(0,3)+'Z':at;
 return financeBusinessDate(iso);
}
// Monday–Sunday is a reporting interval only, not an agreed payment due date.
function installationWeek(date){
 const start=new Date(date+'T00:00:00.000Z');
 start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7);
 const end=new Date(start);end.setUTCDate(end.getUTCDate()+6);
 return {weekStart:start.toISOString().slice(0,10),weekEnd:end.toISOString().slice(0,10)};
}
function groupMonthlyAccruals(tasks,weeklyInstallation=false){
 // Reuse the order projection's integrity checks, including operation identity.
 groupOrderAccruals(tasks);
 const months=new Map();
 for(const t of tasks){
  if(t.status!=='accepted')continue;
  const costGroup=t.accrual.costGroup;
  if(weeklyInstallation&&costGroup!=='installation')continue;
  const date=productionAcceptanceDate(t.acceptedAt);
  const month=weeklyInstallation?installationWeek(date).weekStart:date.slice(0,7);
  if(!months.has(month))months.set(month,new Map());
  const groups=months.get(month),key=JSON.stringify([t.assigneeId,costGroup]);
  if(!groups.has(key))groups.set(key,{payeeId:t.assigneeId,costGroup,acceptedCount:0,knownCount:0,unknownCount:0,knownAccruedKop:0,...(costGroup==='wages'?payrollScheduleDates(month):{advanceDate:null,finalDate:null}),paidKop:null,remainingKop:null,canPostPayment:false});
  const g=groups.get(key);g.acceptedCount++;
  const amount=t.accrual.amountKop;
  if(amount===null)g.unknownCount++;
  else{g.knownCount++;g.knownAccruedKop+=amount;if(!Number.isSafeInteger(g.knownAccruedKop))throw err('Сумма превышает допустимую точность')}
 }
 return [...months.entries()].sort(([a],[b])=>b.localeCompare(a)).map(([month,groups])=>({...(weeklyInstallation?installationWeek(month):{month}),payees:[...groups.values()].map(g=>({...g,totalAccruedKop:g.unknownCount?null:g.knownAccruedKop}))}));
}
export function productionMonthlyAccruals(response,actor){
 if(!validActor(actor))throw err('Расчёты недоступны');
 return groupMonthlyAccruals(cleanList(response,actor));
}
export function productionWeeklyInstallationAccruals(response,actor){
 if(!validActor(actor))throw err('Расчёты недоступны');
 return groupMonthlyAccruals(cleanList(response,actor),true);
}
function empty(){return {version:1,serial:0,verifiedAt:null,lastClock:null,locked:false,tasks:[],assignees:[],pending:[],conflict:null}}
function usable(s,now){return !s.locked&&Number.isSafeInteger(s.verifiedAt)&&now>=s.verifiedAt&&now>=s.lastClock&&now-s.verifiedAt<=leaseMs}
function project(s,actor,now){
 const allowed=usable(s,now);
 const tasks=allowed?s.tasks.map(t=>{
  const pending=s.pending.filter(p=>p.taskId===t.id);
  let localStatus=t.status,localRevision=t.revision,localAssigneeId=t.assigneeId;
  // Never invent an accepted amount or a server revision. This is just an
  // optimistic state label and the expected revision of the next command.
  for(const p of pending){
   if(p.expectedRevision!==localRevision||!actions[p.action]?.includes(localStatus))break;
   localStatus=next[p.action];localRevision++;
   if(p.action==='assign')localAssigneeId=p.assigneeId;
  }
  return {...t,localStatus,localRevision,localAssigneeId,pendingCount:pending.length,hasConflict:s.conflict?.taskId===t.id};
 }):[];
 return {tasks,assignees:allowed&&actor.role==='owner'?structuredClone(s.assignees??[]):[],...(actor.role==='owner'?{orderAccruals:allowed?groupOrderAccruals(s.tasks):[]}:{}),monthlyAccruals:allowed?groupMonthlyAccruals(s.tasks):[],weeklyInstallationAccruals:allowed?groupMonthlyAccruals(s.tasks,true):[],pendingCount:s.pending.length,conflict:allowed?structuredClone(s.conflict):null,locked:!allowed,verifiedAt:allowed?s.verifiedAt:null};
}
// Optional encrypted persistence for the future separately authenticated
// workspace. This protects stored bytes, NOT a server login or trusted clock.
// Do not mount on a shared/public origin. No server bearer is persisted.
const queueKey=actor=>'kd-v2-server-production:'+actor.role+':'+actor.id;
const validActor=a=>roles.includes(a?.role)&&(staffId(a.id)||a.role==='owner'&&/^admin:[1-9]\d{0,9}$/.test(a.id));
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const bytes=(v,n)=>v instanceof Uint8Array&&v.length===n;
const vaultError=()=>err('Не удалось открыть защищённую очередь');
function readRecord(db,key){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(['meta'],'readonly'),q=tx.objectStore('meta').get(key);
  tx.oncomplete=()=>resolve(q.result?.value??null);
  tx.onabort=()=>reject(tx.error||vaultError());
  tx.onerror=()=>reject(tx.error||vaultError());
 });
}
function compareAndWrite(db,key,previous,value,check){
 return new Promise((resolve,reject)=>{
  check();
  const tx=db.transaction(['meta'],'readwrite'),meta=tx.objectStore('meta'),q=meta.get(key);
  let problem;
  q.onsuccess=()=>{try{
   check();
   const current=q.result?.value??null;
   if(previous===null?current!==null:current?.format!==previous.format||current?.revision!==previous.revision||
      !bytes(current?.salt,16)||current.salt.some((b,i)=>b!==previous.salt[i]))
    throw err('Очередь изменилась в другой вкладке. Обновите данные');
   meta.put({key,value});
  }catch(e){problem=e;tx.abort()}};
  tx.oncomplete=()=>resolve();
  tx.onabort=()=>reject(problem||tx.error||vaultError());
  tx.onerror=()=>{problem=problem||tx.error};
 });
}
export async function openProductionVault(db,actor,passphrase,{initialize=false}={}){
 if(!validActor(actor)||typeof passphrase!=='string'||passphrase.length<12||passphrase.length>256||!globalThis.crypto?.subtle)
  throw vaultError();
 const key=queueKey(actor),existing=await readRecord(db,key);
 // Never overwrite or silently migrate a plaintext queue or a damaged record.
 const valid=v=>v?.format===1&&typeof v.revision==='string'&&/^[a-f0-9-]{36}$/.test(v.revision)&&
  bytes(v.salt,16)&&bytes(v.iv,12)&&v.ciphertext instanceof Uint8Array&&v.ciphertext.length>=16&&v.ciphertext.length<=4194320;
 if(existing===null?!initialize:!valid(existing))throw vaultError();
 const salt=existing?.salt??crypto.getRandomValues(new Uint8Array(16));
 const material=await crypto.subtle.importKey('raw',encoder.encode(passphrase),'PBKDF2',false,['deriveKey']);
 passphrase='';
 let secret=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const check=()=>{if(!secret)throw err('Защищённая очередь закрыта')};
 const aad=revision=>encoder.encode(JSON.stringify(['kd-v2-queue-vault',1,key,revision]));
 async function seal(state){
  check();
  const plaintext=encoder.encode(JSON.stringify(state));
  if(plaintext.length>4194304)throw err('Очередь слишком велика');
  const revision=crypto.randomUUID(),iv=crypto.getRandomValues(new Uint8Array(12));
  try{
   const ciphertext=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(revision)},secret,plaintext));
   check();return {format:1,revision,salt,iv,ciphertext};
  }finally{plaintext.fill(0)}
 }
 async function unseal(record){
  check();
  if(!valid(record)||record.salt.some((b,i)=>b!==salt[i]))throw vaultError();
  let plaintext;
  try{
   plaintext=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData:aad(record.revision)},secret,record.ciphertext));
   check();return JSON.parse(decoder.decode(plaintext));
  }catch{throw vaultError()}finally{plaintext?.fill(0)}
 }
 try{
  if(existing===null)await compareAndWrite(db,key,null,await seal(empty()),check);
  else await unseal(existing);
 }catch(e){secret=null;throw e}
 const run=async(write,mutate,active)=>{
  const guard=()=>{check();active()};
  guard();
  const record=await readRecord(db,key),state=await unseal(record);
  guard();
  const result=mutate(state);
  if(write){
   state.serial++;
   // Crypto is asynchronous; use a short compare-and-swap IDB transaction.
   // Snapshot and pending commands remain one atomic encrypted record.
   const encrypted=await seal(state);guard();
   await compareAndWrite(db,key,record,encrypted,guard);
  }
  guard();return structuredClone(result);
 };
 return Object.freeze({key,run,close(){secret=null}});
}

export function createProductionSyncStore(db,actor,{isActive,request,clock=()=>Date.now(),vault=null}){
 if(!roles.includes(actor?.role)||!(staffId(actor.id)||actor.role==='owner'&&/^admin:[1-9]\d{0,9}$/.test(actor.id))||typeof isActive!=='function'||typeof request!=='function')throw err('Персональная очередь недоступна');
 actor=Object.freeze({id:actor.id,role:actor.role});
 const key=queueKey(actor);
 if(vault!==null&&(vault.key!==key||typeof vault.run!=='function'))throw err('Защищённая очередь другого сотрудника');
 const check=()=>{if(!isActive())throw err('Войдите повторно')};
 const now=()=>{const t=clock();if(!Number.isSafeInteger(t)||t<0)throw err('Проверьте время устройства');return t};
 let onlineBusy=false;
 function run(write,mutate){
  if(vault)return vault.run(write,s=>{
   if(s.version!==1||!Number.isSafeInteger(s.serial)||!Array.isArray(s.tasks)||!Array.isArray(s.pending))throw err('Очередь повреждена');
   return mutate(s);
  },check);
  return new Promise((resolve,reject)=>{
   let tx,result,problem;
   try{check();tx=db.transaction(['meta'],write?'readwrite':'readonly')}catch(e){reject(e);return}
   tx.oncomplete=()=>{try{check();resolve(structuredClone(result))}catch(e){reject(e)}};
   tx.onabort=()=>reject(problem||tx.error||err('Хранилище недоступно'));
   tx.onerror=()=>{problem=problem||tx.error};
   try{
    const meta=tx.objectStore('meta'),q=meta.get(key);
    q.onsuccess=()=>{try{
     check();const s=q.result?.value??empty();
     if(s.version!==1||!Number.isSafeInteger(s.serial)||!Array.isArray(s.tasks)||!Array.isArray(s.pending))throw err('Очередь повреждена');
     result=mutate(s);
     if(write){s.serial++;meta.put({key,value:s})}
    }catch(e){problem=e;tx.abort()}};
   }catch(e){problem=e;tx.abort()}
  });
 }
 // Persist the highest observed device time even when the offline lease has
 // expired. Reopening after a wall-clock rollback must not revive stale access.
 // This is a local guard, not a trusted clock or device security boundary.
 const load=()=>run(true,s=>{
  const t=now();
  s.lastClock=Math.max(s.lastClock??0,t);
  return project(s,actor,t);
 });
 const lock=()=>run(true,s=>{s.tasks=[];s.assignees=[];s.locked=true;s.verifiedAt=null;s.conflict=null;return project(s,actor,now())});
 async function identity(){
  check();
  const me=await request('/me',{method:'GET'});check();
  if(me?.user?.id!==actor.id||me?.user?.role!==actor.role)throw Object.assign(err('Сеанс другого сотрудника'),{status:403});
 }
 async function pull(){
  const serial=await run(false,s=>s.serial);
  await identity();
  const tasks=cleanList(await request('/production-tasks-v2',{method:'GET'}),actor);check();
  const assignees=actor.role==='owner'?cleanAssignees(await request('/production-assignees-v2',{method:'GET'})):[];check();
  return run(true,s=>{
   if(s.serial!==serial)throw err('Очередь изменилась в другой вкладке. Обновите данные');
   const t=now();s.tasks=tasks;s.assignees=assignees;s.verifiedAt=t;s.lastClock=t;s.locked=false;
   return project(s,actor,t);
  });
 }
 async function handleFailure(e){
  if([401,403,503].includes(e?.status))await lock();
  throw e;
 }
 async function refresh(){
  if(onlineBusy)throw err('Обмен уже выполняется');
  onlineBusy=true;
  try{return await pull()}catch(e){return handleFailure(e)}finally{onlineBusy=false}
 }
 function enqueue(taskId,action,extra={}){
  return run(true,s=>{
   const t=now();if(!usable(s,t))throw err('Требуется подтверждение доступа онлайн');
   if(!Object.hasOwn(actions,action)||!extra||typeof extra!=='object'||Array.isArray(extra)||actor.role!=='owner'&&ownerOnly.includes(action))throw err('Действие недоступно');
   const task=project(s,actor,t).tasks.find(x=>x.id===taskId);
   if(!task||!task.active||task.hasConflict||!actions[action].includes(task.localStatus)||task.localRevision>=2147483647)throw err('Задание изменилось или действие недоступно');
   // A stale local projection cannot produce further commands until reconciled.
   if(task.pendingCount&&task.localRevision!==task.revision+task.pendingCount)throw err('Сначала синхронизируйте прежние действия');
   if(action==='assign'){
    if(!exact(extra,['assigneeId','dueDate'])||!staffId(extra.assigneeId)||!date(extra.dueDate)||!(s.assignees??[]).some(r=>r.id===extra.assigneeId&&r.role===task.eligibleRole))throw err('Проверьте исполнителя и срок');
   }else if(['return','block'].includes(action)){
    if(!exact(extra,['reason'])||typeof extra.reason!=='string'||!extra.reason.trim()||extra.reason.trim().length>250)throw err('Укажите причину');
    extra={reason:extra.reason.trim()};
   }else if(!exact(extra,[]))throw err('Лишние параметры');
   if(s.pending.length>=500)throw err('Сначала синхронизируйте очередь');
   const command={taskId,requestId:crypto.randomUUID(),expectedRevision:task.localRevision,action,...extra};
   s.pending.push(command);s.lastClock=t;
   return project(s,actor,t);
  });
 }
 async function flush(){
  if(onlineBusy)throw err('Обмен уже выполняется');
  onlineBusy=true;
  try{
   await identity();
   // Check access again and refresh before replay, including after a long gap.
   await pull();
   for(let i=0;i<500;i++){
    const snapshot=await run(false,s=>({command:s.pending[0]??null,conflict:s.conflict,locked:s.locked}));
    if(snapshot.locked||snapshot.conflict||!snapshot.command)break;
    const c=snapshot.command;
    let answer;
    try{answer=await request('/production-tasks-v2',{method:'POST',body:JSON.stringify(c)});check()}
    catch(e){
     if(network(e))return load(); // committed locally, retain identical requestId
     if([400,404,409].includes(e?.status)){
      await run(true,s=>{if(s.pending[0]?.requestId===c.requestId)s.conflict={taskId:c.taskId,requestId:c.requestId,status:e.status};return null});
      return load();
     }
     throw e;
    }
    const task=cleanTask(answer?.task,actor);
    if(answer?.appliedRevision!==c.expectedRevision+1||typeof answer?.replayed!=='boolean'||task.id!==c.taskId||task.revision<answer.appliedRevision)throw err('Подтверждение сервера не соответствует действию');
    await run(true,s=>{
     // Another tab may already have processed this same idempotent request.
     if(s.pending[0]?.requestId!==c.requestId)return null;
     const existing=s.tasks.find(t=>t.id===task.id);
     if(!existing||existing.revision<=task.revision)s.tasks=[...s.tasks.filter(t=>t.id!==task.id),task];
     // Validate the entire candidate snapshot before consuming the durable command.
     // A malformed POST reply must not poison the cache or lose its requestId.
     groupMonthlyAccruals(s.tasks);
     s.pending.shift();s.conflict=null;s.lastClock=now();return null;
    });
   }
   return load();
  }catch(e){return handleFailure(e)}finally{onlineBusy=false}
 }
 // No auto-rebase. The caller must explicitly confirm discarding commands
 // for the conflicting task after inspecting the authoritative state.
 function discardConflict(requestId){
  if(onlineBusy)throw err('Обмен уже выполняется');
  return run(true,s=>{
   const t=now();
   if(!usable(s,t)||!s.conflict||s.conflict.requestId!==requestId)throw err('Конфликт изменился');
   s.pending=s.pending.filter(p=>p.taskId!==s.conflict.taskId);s.conflict=null;s.lastClock=t;
   return project(s,actor,t);
  });
 }
 return {load,refresh,enqueue,flush,discardConflict,lock};
}
