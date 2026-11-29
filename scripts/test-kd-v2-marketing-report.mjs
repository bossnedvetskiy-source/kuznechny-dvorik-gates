import test from 'node:test';
import assert from 'node:assert/strict';
import {draftSourceReport} from '../surveyor-app/v2-marketing-report.js';
const owner={id:'owner-1',role:'owner'}, range={from:'2026-11-29',to:'2026-11-29'};
const lead=(id,source,createdAt='2026-11-28T19:00:00.000Z')=>({id,revision:1,createdBy:owner.id,clientId:'',surveyId:'',stage:'new',source,description:'Синтетическая заявка',nextContactDate:null,nextAction:'',lostReason:'',createdAt,updatedAt:createdAt});
const order=l=>({id:l.id,leadId:l.id,createdBy:l.createdBy,version:1,contractStatus:'draft',canIssueContract:false,canReleaseProduction:false});
test('cohort in Meleuz, unknown source and draft not sale',()=>{
 const a=lead('a','Авито'),b=lead('b','Авито'),c=lead('c',''),d=lead('d','Авито','2026-11-28T18:59:59.000Z');
 const report=draftSourceReport([a,b,c,d],[order(a)],owner,range);
 assert.equal(report.leadCount,3);assert.equal(report.draftOrderCount,1);
 assert.equal(report.rows[0].source,'Авито');assert.equal(report.rows[0].leads,2);
 assert.equal(report.rows[1].source,null);assert.equal(report.confirmedSales,null);assert.equal(report.roi,null);assert.equal(report.rows[0].adSpendKop,null);
});
test('reject duplicate and untrusted links, invalid dates and non-owner',()=>{
 const a=lead('a','Авито');
 assert.throws(()=>draftSourceReport([a,a],[],owner,range));
 assert.throws(()=>draftSourceReport([a],[order(a),order(a)],owner,range));
 assert.throws(()=>draftSourceReport([a],[order(lead('b',''))],owner,range));
 assert.throws(()=>draftSourceReport([a],[{...order(a),contractStatus:'signed'}],owner,range));
 assert.throws(()=>draftSourceReport([a],[],{id:'x',role:'surveyor'},range));
 assert.throws(()=>draftSourceReport([a],[],owner,{from:'2026-02-30',to:'2026-11-29'}));
});
