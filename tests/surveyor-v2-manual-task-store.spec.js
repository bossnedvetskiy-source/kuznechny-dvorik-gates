import {test,expect} from '@playwright/test';
test('personal tasks isolate owners, serialize edits and survive database reopen',async({page})=>{
 await page.goto('/surveyor-app/index.html');
 const result=await page.evaluate(async()=>{
  const {createManualTaskStore}=await import('/surveyor-app/v2-manual-task-store.js');
  const name='kd-personal-task-test-'+crypto.randomUUID();
  const open=()=>new Promise((resolve,reject)=>{const q=indexedDB.open(name,1);q.onupgradeneeded=()=>q.result.createObjectStore('meta',{keyPath:'key'});q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
  let db=await open(),active=true;
  const actor={id:'owner-1',role:'owner'},now='2026-11-29T10:00:00.000Z',later='2026-11-30T10:00:00.000Z';
  let store=createManualTaskStore(db,actor,()=>active);
  const task=await store.save({taskId:'t1',expectedRevision:0,action:'create',now,patch:{title:'Учебная задача',dueDate:'2026-11-29'}});
  const input={taskId:task.id,expectedRevision:1,action:'edit',now:later,patch:{title:'Изменение'}};
  const writes=await Promise.allSettled([store.save(input),store.save(input)]);
  const other=await createManualTaskStore(db,{id:'owner-2',role:'owner'},()=>true).list(later);
  active=false;const denied=(await Promise.allSettled([store.list(later)]))[0].status;
  db.close();db=await open();store=createManualTaskStore(db,actor,()=>true);
  const rows=await store.list(later);await store.save({taskId:'t1',expectedRevision:2,action:'archive',now:later});
  const reused=(await Promise.allSettled([store.save({taskId:'t1',expectedRevision:0,action:'create',now:later,patch:{title:'Повтор'}})]))[0].status;
  const archived=await store.list(later);db.close();indexedDB.deleteDatabase(name);
  return {writes:writes.map(x=>x.status).sort(),other:other.length,denied,rows:rows.map(t=>[t.title,t.revision,t.dueState]),reused,archived:archived[0].status};
 });
 expect(result).toEqual({writes:['fulfilled','rejected'],other:0,denied:'rejected',rows:[['Изменение',2,'overdue']],reused:'rejected',archived:'archived'});
});
