import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm,realpath} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {once} from 'node:events';

// This harness has no option for a remote database or real credentials.
// It runs only in the dedicated ephemeral CI MySQL service.
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.KD_CI_MYSQL_PORT,'33079');
assert.ok(process.env.RUNNER_TEMP);
const dist=await realpath(resolve('timeweb-dist'));
const home=await mkdtemp(join(await realpath(process.env.RUNNER_TEMP),'kd-ci-home-'));
const password=randomBytes(24).toString('hex'),workerToken=randomBytes(48).toString('base64url'),otherToken=randomBytes(48).toString('base64url'),painterToken=randomBytes(48).toString('base64url'),contractorToken=randomBytes(48).toString('base64url');
const env={...process.env,HOME:home,KD_CI_TEST_PASSWORD:password,KD_CI_WORKER_TOKEN:workerToken,KD_CI_OTHER_TOKEN:otherToken,KD_CI_PAINTER_TOKEN:painterToken,KD_CI_CONTRACTOR_TOKEN:contractorToken};
const port=18765,origin='http://127.0.0.1:'+port;
let server=null,serverLog='',checks=0;
function check(value,label){assert.ok(value,label);checks++}
function eq(actual,expected,label){assert.deepEqual(actual,expected,label);checks++}
async function request(route,token,body,status=200){
 const response=await fetch(origin+'/local-api.php?__route='+encodeURIComponent(route),{
  method:body===undefined?'GET':'POST',
  headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},
  ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)
 });
 eq(response.status,status,route+' HTTP status');
 return response.json();
}
const at='2026-12-05T05:30:00.000Z',later='2026-12-05T05:31:00.000Z';
const client=(id,name,serverRevision=0,updatedAt=at)=>({id,name,phone:'0000000000',address:'Synthetic object',serverRevision,updatedAt});
const survey=(id,clientId,serverRevision=0,updatedAt=at)=>({id,clientId,clientName:'Synthetic',clientPhone:'0000000000',address:'Synthetic object',workTypes:['gates'],configuration:{ownerCosts:{private:1},widthMm:3400},status:'draft',serverRevision,updatedAt,createdByName:'FORGED_CLIENT_NAME'});
const sync=(token,clients=[],surveys=[],status=200)=>request('surveyor/sync',token,{clients,surveys,since:'1970-01-01 00:00:00'},status);
const ids=rows=>rows.map(x=>x.id).sort();
const noDisclosure=(response,label)=>check(Object.keys(response).length===1&&typeof response.error==='string',label);
try{
 await mkdir(join(home,'.kuzdvor'),{mode:0o700});
 await writeFile(join(home,'.kuzdvor','config.php'),"<?php return ['db_host'=>'127.0.0.1','db_port'=>33079,'db_name'=>'kd_ci_synthetic','db_user'=>'kd_ci_only','db_password'=>'kd-ci-disposable-only','kd_v2_production_enabled'=>true];\n",{mode:0o600,flag:'wx'});
 const seed=String.raw`
require $argv[1].'/backend/bootstrap.php';
require $argv[1].'/backend/surveyor.php';
$db=kd_db();
if ($db->query('SELECT DATABASE()')->fetchColumn()!=='kd_ci_synthetic' ||
    (int)$db->query('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()')->fetchColumn()!==0) throw new RuntimeException('Not an empty synthetic database');
foreach (explode(';',file_get_contents($argv[1].'/backend/schema.mysql.sql')) as $sql) if(trim($sql)!=='') $db->exec($sql);
kd_surveyor_ensure_schema();
$stmt=$db->prepare('INSERT INTO surveyor_users (name,username,password_hash,role,active) VALUES (?,?,?,?,1)');
$staff=[];
foreach (['owner'=>'owner','first'=>'surveyor','second'=>'surveyor','worker'=>'welder','other'=>'welder','painter'=>'painter','contractor'=>'contractor'] as $login=>$role) {
 $stmt->execute(['Synthetic '.$login,$login,password_hash(getenv('KD_CI_TEST_PASSWORD'),PASSWORD_DEFAULT),$role]);
 $id=(int)$db->lastInsertId();$staff[$login]=$id;
 if(isset(['worker'=>1,'other'=>1,'painter'=>1,'contractor'=>1][$login])){
  // Fixture only: the production role is not exposed by the legacy login/UI.
  $db->prepare("INSERT INTO surveyor_sessions (token_hash,principal_type,principal_id,role,display_name,expires_at,created_at) VALUES (?,'surveyor',?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY),UTC_TIMESTAMP())")->execute([hash('sha256',getenv('KD_CI_'.strtoupper($login).'_TOKEN')),$id,$role,'Synthetic '.$login]);
 }
}
// Explicit migration and pre-approved synthetic fixture, no HTTP issue route.
foreach(explode(';',file_get_contents($argv[2])) as $sql)if(trim($sql)!=='')$db->exec($sql);
$insert=$db->prepare("INSERT INTO kd_v2_tasks (id,order_id,configuration_revision,contract_revision,item_id,operation,eligible_role,order_number,title,drawing_revision,depends_on,active,tariff_revision,amount_kop) VALUES (?,?,2,1,'item-1',?,?,'SYN-001',?,'synthetic-drawing-1',?,?,?,?)");
$insert->execute(['task-fab','synthetic-order','fabrication','welder','Synthetic fabrication',null,1,'synthetic-rate-1',12300]);
$insert->execute(['task-paint','synthetic-order','painting','painter','Synthetic painting','task-fab',1,null,null]);
$insert->execute(['task-install','synthetic-order','installation','contractor','Synthetic installation','task-paint',1,'synthetic-rate-2',45600]);
$insert->execute(['task-old','synthetic-old','fabrication','welder','Superseded task',null,0,null,null]);
`;
 execFileSync('php',['-r',seed,dist,resolve('timeweb/migrations/kd-v2-production.sql')],{env,stdio:['ignore','pipe','pipe'],timeout:30000});
 server=spawn('php',['-S','127.0.0.1:'+port,'-t',dist],{env,stdio:['ignore','ignore','pipe']});
 server.stderr.on('data',d=>{serverLog=(serverLog+String(d)).slice(-6000)});
 let ready=false;
 for(let i=0;i<80;i++){
  if(server.exitCode!==null)break;
  try{const response=await fetch(origin+'/local-api.php?__route=health',{signal:AbortSignal.timeout(1000)});const h=await response.json();if(response.ok&&h.configured===true&&h.db===true){ready=true;break}}catch{}
  await delay(250);
 }
 check(ready,'isolated PHP/MySQL service ready');
 const login=async username=>(await request('surveyor/login',null,{username,password})).token;
 const owner=await login('owner'),first=await login('first'),second=await login('second');
 check([owner,first,second].every(t=>typeof t==='string'&&t.length>=40)&&new Set([owner,first,second]).size===3,'distinct authenticated sessions');
 eq((await request('surveyor/me',first)).user.name,'Synthetic first','authenticated identity');
 noDisclosure(await sync(null,[],[],401),'anonymous denied');
 const A=client('client-a-0001','SYNTHETIC_A'),B=client('client-b-0001','SYNTHETIC_B');
 const SA=survey('survey-a-0001',A.id),SB=survey('survey-b-0001',B.id);
 let result=await sync(first,[A],[SA]);
 eq(ids(result.acks.clients),[A.id],'create client A');
 eq(ids(result.acks.surveys),[SA.id],'create survey A');
 eq(result.acks.surveys[0].createdByName,'Synthetic first','identity not from body');
 check(!Object.hasOwn(result.acks.surveys[0].configuration,'ownerCosts'),'private owner costs stripped');
 const originalNumber=result.acks.surveys[0].number;
 check(typeof originalNumber==='string'&&originalNumber.length>0,'stable server number');
 result=await sync(first,[A],[SA]);
 eq(result.acks.clients[0].serverRevision,1,'create client retry');
 eq(result.acks.surveys[0].serverRevision,1,'create survey retry');
 eq(result.acks.surveys[0].number,originalNumber,'retry keeps number');
 await sync(second,[B],[SB]);
 result=await sync(first);
 eq(ids(result.pull.clients),[A.id],'A cannot pull B client');
 eq(ids(result.pull.surveys),[SA.id],'A cannot pull B survey');
 result=await sync(second);
 eq(ids(result.pull.clients),[B.id],'B cannot pull A client');
 eq(ids(result.pull.surveys),[SB.id],'B cannot pull A survey');
 result=await sync(owner);
 eq(ids(result.pull.clients),[A.id,B.id].sort(),'owner reads both clients');
 eq(ids(result.pull.surveys),[SA.id,SB.id].sort(),'owner reads both surveys');
 for(const revision of [0,1,77]){
  noDisclosure(await sync(first,[{...B,serverRevision:revision,name:'UNAUTHORIZED_CHANGE'}],[],403),'foreign update/conflict denied without record');
  noDisclosure(await sync(first,[],[{...SB,serverRevision:revision,clientId:''}],403),'foreign survey denied without record');
 }
 noDisclosure(await sync(first,[],[survey('survey-forged-1',B.id)],403),'foreign client reference denied');
 noDisclosure(await sync(first,[],[survey('survey-missing-1','client-missing-1')],409),'unknown linked client denied');
 noDisclosure(await sync(first,[client('client-rollback-1','Rollback'),B],[],403),'mixed client batch rejected');
 noDisclosure(await sync(first,[],[survey('survey-rollback-1',A.id),survey('survey-forged-2',B.id)],403),'mixed survey batch rejected');
 result=await sync(owner);
 eq(ids(result.pull.clients),[A.id,B.id].sort(),'client batch rolled back');
 eq(ids(result.pull.surveys),[SA.id,SB.id].sort(),'survey batch rolled back');
 eq(result.pull.clients.find(x=>x.id===B.id).name,'SYNTHETIC_B','foreign client unchanged');
 result=await sync(first,[{...A,serverRevision:1,updatedAt:later,name:'SYNTHETIC_A_NEW'}]);
 eq(result.acks.clients[0].serverRevision,2,'valid update');
 result=await sync(first,[{...A,serverRevision:1,updatedAt:later,name:'SYNTHETIC_STALE'}]);
 eq(result.conflicts.length,1,'stale same-client update conflict');
 eq(result.conflicts[0].server.name,'SYNTHETIC_A_NEW','authorized conflict retains current version');
 // Owner edits the client; the linked survey still authorizes the original surveyor.
 await sync(owner,[{...A,serverRevision:2,updatedAt:later,name:'SYNTHETIC_OWNER_EDIT'}]);
 result=await sync(first);
 eq(result.pull.clients[0].name,'SYNTHETIC_OWNER_EDIT','existing linked survey retains access');
 result=await sync(first,[{...A,serverRevision:3,updatedAt:later,name:'SYNTHETIC_LINKED_EDIT'}]);
 eq(result.acks.clients[0].serverRevision,4,'linked client editable under existing pull policy');
 result=await sync(first,[],[survey('survey-quick-0001','')]);
 eq(result.acks.surveys.length,1,'quick measurement without client remains valid');
 eq((await request('surveyor/me',workerToken)).user.role,'welder','server fixture has actual production role');
 for(const [route,body] of [['surveyor/sync',{}],['surveyor/art-quote',{}],['surveyor/estimate-quote',{}],['surveyor/owner-costs',undefined],['surveyor/owner-tariffs-v2',undefined],['surveyor/users',undefined]]){
  noDisclosure(await request(route,workerToken,body,403),'worker cannot access '+route);
 }
 noDisclosure(await request('surveyor/owner-costs',first,undefined,403),'surveyor cannot read costs');
 noDisclosure(await request('surveyor/users',first,undefined,403),'surveyor cannot administer users');
 await request('surveyor/logout',second,{});
 noDisclosure(await request('surveyor/me',second,undefined,401),'logout revokes session');
 console.log('Isolated PHP/MySQL sync: '+checks+' assertions passed; two surveyors, owner, production role, real HTTP, transactions; synthetic data only.');

 const tasks=token=>request('surveyor/production-tasks-v2',token,undefined);
 const action=(token,taskId,expectedRevision,action,requestId,extra={},status=200)=>request('surveyor/production-tasks-v2',token,{taskId,expectedRevision,action,requestId,...extra},status);
 const workerId=(await request('surveyor/me',workerToken)).user.id,otherId=(await request('surveyor/me',otherToken)).user.id,painterId=(await request('surveyor/me',painterToken)).user.id,contractorId=(await request('surveyor/me',contractorToken)).user.id;
 noDisclosure(await request('surveyor/production-tasks-v2',first,undefined,403),'surveyor has no production access');
 eq(ids((await tasks(owner)).tasks),['task-fab','task-install','task-old','task-paint'],'owner sees persisted tasks');
 eq((await tasks(workerToken)).tasks,[],'unassigned staff has no tasks');
 noDisclosure(await action(owner,'task-fab',0,'assign','wrong-role',{assigneeId:painterId,dueDate:null},400),'role mismatch');
 noDisclosure(await action(owner,'task-old',0,'assign','old-version',{assigneeId:workerId,dueDate:null},409),'superseded version cannot be edited');
 noDisclosure(await action(owner,'task-fab',0,'assign','bad-price',{assigneeId:workerId,dueDate:null,amountKop:1},400),'client cannot set rate');
 await action(owner,'task-fab',0,'assign','assign-fab',{assigneeId:workerId,dueDate:null});
 await action(owner,'task-paint',0,'assign','assign-paint',{assigneeId:painterId,dueDate:null});
 await action(owner,'task-install',0,'assign','assign-install',{assigneeId:contractorId,dueDate:null});
 eq(ids((await tasks(workerToken)).tasks),['task-fab'],'worker sees only own assignment');
 eq((await tasks(otherToken)).tasks,[],'same role different principal sees none');
 noDisclosure(await action(otherToken,'task-fab',1,'start','foreign-start',{},404),'foreign action denied');
 noDisclosure(await action(painterToken,'task-paint',1,'start','early-paint',{},409),'predecessor not accepted');
 await action(workerToken,'task-fab',1,'start','fab-start');
 await action(workerToken,'task-fab',2,'complete','fab-complete');
 noDisclosure(await action(workerToken,'task-fab',3,'accept','self-accept',{},403),'worker cannot accept own work');
 await action(owner,'task-fab',3,'return','fab-return',{reason:'Synthetic rework'});
 await action(workerToken,'task-fab',4,'start','fab-restart');
 await action(workerToken,'task-fab',5,'block','fab-block',{reason:'Synthetic pause'});
 await action(workerToken,'task-fab',6,'resume','fab-resume');
 await action(workerToken,'task-fab',7,'complete','fab-recomplete');
 const acceptance=await action(owner,'task-fab',8,'accept','fab-accept');
 eq(acceptance.task.accrual,{costGroup:'wages',amountKop:12300,tariffRevision:'synthetic-rate-1',status:'accrued'},'accepted snapshot');
 const retry=await action(owner,'task-fab',8,'accept','fab-accept');
 eq(retry.replayed,true,'same operation retry');
 eq(retry.appliedRevision,9,'same accepted revision');
 eq(retry.task.acceptedAt,acceptance.task.acceptedAt,'acceptance not duplicated');
 noDisclosure(await action(owner,'task-fab',9,'accept','fab-accept',{},409),'changed payload with same request rejected');
 noDisclosure(await action(owner,'task-fab',9,'accept','fab-accept-again',{},409),'new duplicate acceptance rejected');
 await action(painterToken,'task-paint',1,'start','paint-start');
 await action(painterToken,'task-paint',2,'complete','paint-complete');
 const painting=await action(owner,'task-paint',3,'accept','paint-accept');
 eq(painting.task.accrual,{costGroup:'wages',amountKop:null,tariffRevision:null,status:'awaitingRate'},'unknown tariff stays unknown');
 await action(contractorToken,'task-install',1,'start','install-start');
 await action(contractorToken,'task-install',2,'complete','install-complete');
 const installed=await action(owner,'task-install',3,'accept','install-accept');
 eq(installed.task.accrual.costGroup,'installation','contractor separated from wages');
 eq((await tasks(workerToken)).tasks[0].accrual.amountKop,12300,'own accepted amount persisted');
 eq((await tasks(painterToken)).tasks[0].accrual.amountKop,null,'unknown persisted');
 noDisclosure(await action(owner,'task-fab',9,'release','forged-release',{},400),'no release through task API');
 console.log('Production task contract and prior sync checks: '+checks+' assertions passed, no actual release.');
}catch(error){
 console.error('Isolated sync test failed. Local PHP log (synthetic only):',serverLog);
 throw error;
}finally{
 if(server&&server.exitCode===null){const exited=once(server,'exit');server.kill();await exited}
 await rm(home,{recursive:true,force:true});
}
