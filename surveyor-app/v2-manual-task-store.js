import {checkManualTaskActor,normalizeManualTask,changeManualTask,manualTaskList} from './v2-manual-tasks.js';
import {financeBusinessDate} from './v2-business-date.js';
// Separate local owner namespace; archive is a tombstone, never physically delete.
export function createManualTaskStore(db,actor,isActive){
 checkManualTaskActor(actor);if(typeof isActive!=='function')throw Error('Проверьте сессию');
 const user={id:actor.id,role:actor.role},prefix='kd-v2-personal-task:'+user.id+':';
 const check=()=>{if(!isActive())throw Error('Войдите повторно')};
 function run(mode,work){
  return new Promise((resolve,reject)=>{
   let tx,result,error;
   try{check();tx=db.transaction(['meta'],mode)}catch(e){reject(e);return}
   const fail=e=>{error=e;try{tx.abort()}catch{}};
   const request=(req,fn)=>{req.onsuccess=()=>{try{check();fn(req.result)}catch(e){fail(e)}};req.onerror=()=>{error=req.error}};
   tx.oncomplete=()=>{try{check();resolve(result)}catch(e){reject(e)}};
   tx.onabort=()=>reject(error||tx.error||Error('Транзакция прервана'));tx.onerror=()=>{error=error||tx.error};
   try{work(tx.objectStore('meta'),request,v=>{result=structuredClone(v)})}catch(e){fail(e)}
  });
 }
 return {
  list:now=>run('readonly',(meta,request,done)=>request(meta.getAll(IDBKeyRange.bound(prefix,prefix+'\uffff')),rows=>{
   const tasks=rows.map(row=>{const t=normalizeManualTask(row.value,user);if(row.key!==prefix+t.id)throw Error('Повреждённая задача');return t});
   done(manualTaskList(tasks,user,financeBusinessDate(now)));
  })),
  save:input=>{
   if(!input||typeof input.taskId!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(input.taskId))return Promise.reject(Error('Проверьте задачу'));
   const key=prefix+input.taskId;
   return run('readwrite',(meta,request,done)=>request(meta.get(key),row=>{
    if(row&&(!row.value||row.key!==key))throw Error('Повреждённая задача');
    const next=changeManualTask(row?row.value:null,{...input,actor:user});
    request(meta.put({key,value:next}),()=>done(next));
   }));
  }
 };
}
