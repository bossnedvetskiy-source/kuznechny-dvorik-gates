import test from 'node:test';
import assert from 'node:assert/strict';
import {changeManualTask,manualTaskList} from '../surveyor-app/v2-manual-tasks.js';
const actor={id:'owner-1',role:'owner'},now='2026-11-29T10:00:00.000Z',later='2026-11-30T10:00:00.000Z';
const create=(patch={})=>changeManualTask(null,{actor,taskId:'t1',expectedRevision:0,action:'create',now,patch:{title:'  Проверить инструмент  ',dueDate:'2026-11-29',...patch}});
const step=(t,action,patch)=>changeManualTask(t,{actor,taskId:t.id,expectedRevision:t.revision,action,now:later,patch});
test('create edit complete reopen archive, due state and no reuse',()=>{
 const t=create();assert.equal(t.title,'Проверить инструмент');
 assert.equal(manualTaskList([t],actor,'2026-11-30')[0].dueState,'overdue');
 const edit=step(t,'edit',{dueDate:null});assert.equal(edit.revision,2);
 const done=step(edit,'complete');assert.equal(done.completedAt,later);
 const open=step(done,'reopen');assert.equal(open.completedAt,null);
 const archived=step(open,'archive');assert.equal(archived.status,'archived');
 assert.throws(()=>step(archived,'reopen'));
 assert.throws(()=>changeManualTask(archived,{actor,taskId:t.id,expectedRevision:0,action:'create',now:later,patch:{title:'x'}}));
});
test('reject wrong role, invalid date, stale revision, duplicates and foreign data',()=>{
 const t=create();
 assert.throws(()=>create({dueDate:'2026-02-30'}));
 assert.throws(()=>create({sourceId:'order-1'}));
 assert.throws(()=>changeManualTask(t,{actor,taskId:t.id,expectedRevision:0,action:'complete',now:later}));
 assert.throws(()=>manualTaskList([t,t],actor,'2026-11-29'));
 assert.throws(()=>manualTaskList([t],{id:'other',role:'owner'},'2026-11-29'));
 assert.throws(()=>manualTaskList([],{id:'s',role:'surveyor'},'2026-11-29'));
});
