import test from 'node:test';
import assert from 'node:assert/strict';
import {buildOwnerAgenda} from '../surveyor-app/v2-owner-agenda.js';
const actor={id:'owner-1',role:'owner'},asOf='2026-11-28T19:00:00.000Z';
const lead=(id,nextContactDate,extra={})=>({id,revision:1,createdBy:actor.id,clientId:'',surveyId:'',stage:'new',source:'Авито',description:'Учебная заявка',nextContactDate,nextAction:nextContactDate?'Позвонить':'',lostReason:'',createdAt:asOf,updatedAt:asOf,...extra});
const f=(orderId,status,plan)=>({orderId,status,plan,actualAt:null,canConfirmHandover:false});
const plan=(date,responsible='Учебный исполнитель')=>({mode:'pickup',date,responsible});
const payment=(orderId,plannedPayments)=>({orderId,status:'draft',canPostPayment:false,debtKop:null,overdueKop:null,plannedPayments,error:null});
const build=(patch={})=>buildOwnerAgenda({actor,asOf,leads:[],fulfillment:[],production:[],finance:[],...patch});
test('source-linked tasks, Meleuz date, no duplicate plan alert or false debt',()=>{
 const a=build({leads:[lead('a','2026-11-28'),lead('b','2026-11-29'),lead('c','2026-11-30'),lead('d',null),lead('e',null,{stage:'lost',lostReason:'Учебный отказ'})],fulfillment:[f('a','outdated',plan('2026-11-28','')),f('b','draft',plan('2026-11-29')),f('c','notPlanned',null)],production:[{orderId:'a',status:'blocked',canReleaseProduction:false}],finance:[payment('a',[{id:'p1',dueDate:'2026-11-28',scheduleState:'pastPlanDate'},{id:'p2',dueDate:'2026-12-01',scheduleState:'planned'}])]});
 assert.equal(a.today,'2026-11-29');assert.equal(a.complete,true);assert.equal(a.totalTasks,8);
 assert.equal(a.tasks[0].recordId,'a');assert.equal(a.tasks[0].group,'overdueContact');
 assert.equal(a.tasks.filter(t=>t.source==='fulfillment'&&t.recordId==='a').length,1);
 assert.equal(a.tasks.filter(t=>t.source==='sales').length,3);assert.equal(a.confirmedDebtKop,null);
 assert.equal(new Set(a.tasks.map(t=>t.key)).size,a.tasks.length);
 assert.equal(a.tasks.find(t=>t.type==='paymentPlan').group,'clarify');
});
test('one damaged source does not hide working sources or fabricate totals',()=>{
 const a=build({leads:[lead('a','2026-11-29'),lead('a',null)],fulfillment:null,production:[{orderId:'b',status:'blocked',canReleaseProduction:false}],finance:[payment('x',[{id:'p',dueDate:'2026-11-28',scheduleState:'today'}])]});
 assert.equal(a.complete,false);assert.equal(a.totalTasks,null);assert.equal(a.knownTasks,1);
 assert.equal(a.sources.sales.taskCount,null);assert.equal(a.sources.fulfillment.status,'unavailable');assert.equal(a.sources.finance.status,'unavailable');
 assert.equal(a.tasks[0].source,'production');
});
test('read only refresh, empty and access denied',()=>{
 const l=lead('a','2026-11-29');const before=JSON.stringify(l);
 const a=build({leads:[l]});assert.equal(a.totalTasks,1);assert.equal(JSON.stringify(l),before);
 const b=build({leads:[{...l,nextContactDate:'2026-11-30'}]});assert.equal(b.totalTasks,0);
 assert.equal(build().totalTasks,0);
 assert.throws(()=>build({actor:{id:'s',role:'surveyor'}}));
});
