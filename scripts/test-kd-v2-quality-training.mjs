import test from 'node:test';
import assert from 'node:assert/strict';
import {newTrainingQuality,changeTrainingQuality,trainingQualitySummary,restoreTrainingQuality} from '../surveyor-app/v2-quality-training.js';
const actor={id:'owner-1',role:'owner'},at='2026-11-29T10:00:00.000Z',caseId='training-gate-1';
const make=(s,event)=>changeTrainingQuality(s,{actor,expectedRevision:s.revision,event:{at,caseId,...event}});
test('assign, overdue, resolve, reopen and replay',()=>{
 let s=newTrainingQuality(at);
 s=make(s,{id:'e1',action:'open',ticketId:'t1',category:'coating',description:'Учебный дефект'});
 assert.throws(()=>make(s,{id:'e2',action:'resolve',ticketId:'t1',resolution:'Готово'}));
 s=make(s,{id:'e2',action:'assign',ticketId:'t1',responsible:'Учебный маляр',dueDate:'2026-11-29'});
 assert.equal(trainingQualitySummary(s,actor,'2026-11-30').overdueCount,1);
 s=make(s,{id:'e3',action:'resolve',ticketId:'t1',resolution:'Учебное устранение'});
 assert.equal(trainingQualitySummary(s,actor,'2026-11-30').openCount,0);
 s=make(s,{id:'e4',action:'reopen',ticketId:'t1',reason:'Повторная проверка'});
 assert.equal(trainingQualitySummary(s,actor,'2026-11-30').tickets[0].dueDate,null);
 assert.deepEqual(restoreTrainingQuality(s,actor),s);
});
test('owner, fixed training cases, stale revision, duplicate review and neutral request',()=>{
 let s=newTrainingQuality(at);
 assert.throws(()=>make(s,{id:'e1',action:'prepareReview',caseId:'real-order'}));
 s=make(s,{id:'e1',action:'prepareReview'});
 assert.throws(()=>make(s,{id:'e2',action:'prepareReview'}));
 assert.throws(()=>changeTrainingQuality(s,{actor,expectedRevision:0,event:{id:'e2',at,caseId,action:'cancelReview'}}));
 assert.throws(()=>trainingQualitySummary(s,{id:'s',role:'surveyor'},'2026-11-29'));
 assert.equal(trainingQualitySummary(s,actor,'2026-11-29').reviews[0].canSend,false);
 s=make(s,{id:'e2',action:'cancelReview'});
 assert.equal(trainingQualitySummary(s,actor,'2026-11-29').reviews[0].status,'cancelled');
});
