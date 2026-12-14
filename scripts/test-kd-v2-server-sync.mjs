import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,readFile,rm,realpath} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {once} from 'node:events';
import {chromium,expect} from '@playwright/test';

// This harness has no option for a remote database or real credentials.
// It runs only in the dedicated ephemeral CI MySQL service.
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.KD_CI_MYSQL_PORT,'33079');
assert.ok(process.env.RUNNER_TEMP);
const dist=await realpath(resolve('timeweb-dist'));
const home=await mkdtemp(join(await realpath(process.env.RUNNER_TEMP),'kd-ci-home-'));
const password=randomBytes(24).toString('hex');
const env={...process.env,HOME:home,KD_CI_TEST_PASSWORD:password};
const port=18765,origin='http://127.0.0.1:'+port;
let server=null,serverLog='',checks=0;
const router=join(home,'ci-router.php');
function check(value,label){assert.ok(value,label);checks++}
function eq(actual,expected,label){assert.deepEqual(actual,expected,label);checks++}
async function request(route,token,body,status=200,extraHeaders={}){
 const response=await fetch(origin+'/local-api.php?__route='+encodeURIComponent(route),{
  method:body===undefined?'GET':'POST',
  headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...extraHeaders},
  ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)
 });
 eq(response.status,status,route+' HTTP status');
 return response.json();
}
async function stopServer(){
 if(server&&server.exitCode===null&&server.signalCode===null){const exited=once(server,'exit');server.kill();await exited}
 server=null;
}
async function startServer(serverEnv){
 if(server)throw Error('Stop the previous isolated PHP server first');
 server=spawn('php',['-S','127.0.0.1:'+port,'-t',dist,router],{env:serverEnv,stdio:['ignore','ignore','pipe']});
 server.stderr.on('data',d=>{serverLog=(serverLog+String(d)).slice(-6000)});
 let ready=false;
 for(let i=0;i<80;i++){
  if(server.exitCode!==null||server.signalCode!==null)break;
  try{const response=await fetch(origin+'/local-api.php?__route=health',{signal:AbortSignal.timeout(1000)});const h=await response.json();if(response.ok&&h.configured===true&&h.db===true){ready=true;break}}catch{}
  await delay(250);
 }
 check(ready,'isolated PHP/MySQL service ready');
}
const at='2026-12-05T05:30:00.000Z',later='2026-12-05T05:31:00.000Z';
const client=(id,name,serverRevision=0,updatedAt=at)=>({id,name,phone:'0000000000',address:'Synthetic object',serverRevision,updatedAt});
const survey=(id,clientId,serverRevision=0,updatedAt=at)=>({id,clientId,clientName:'Synthetic',clientPhone:'0000000000',address:'Synthetic object',workTypes:['gates'],configuration:{ownerCosts:{private:1},widthMm:3400},status:'draft',serverRevision,updatedAt,createdByName:'FORGED_CLIENT_NAME'});
const sync=(token,clients=[],surveys=[],status=200)=>request('surveyor/sync',token,{clients,surveys,since:'1970-01-01 00:00:00'},status);
const ids=rows=>rows.map(x=>x.id).sort();
const noDisclosure=(response,label)=>check(Object.keys(response).length===1&&typeof response.error==='string',label);
try{
 await mkdir(join(home,'.kuzdvor'),{mode:0o700});
 await writeFile(join(home,'.kuzdvor','config.php'),"<?php return ['db_host'=>'127.0.0.1','db_port'=>33079,'db_name'=>'kd_ci_synthetic','db_user'=>'kd_ci_only','db_password'=>'kd-ci-disposable-only','kd_v2_production_enabled'=>true,'kd_v2_release_enabled'=>true];\n",{mode:0o600,flag:'wx'});
 const seed=String.raw`
require $argv[1].'/backend/bootstrap.php';
require $argv[1].'/backend/surveyor.php';
$db=kd_db();
if ($db->query('SELECT DATABASE()')->fetchColumn()!=='kd_ci_synthetic' ||
    (int)$db->query('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()')->fetchColumn()!==0) throw new RuntimeException('Not an empty synthetic database');
// These repository migrations contain plain DDL, not stored procedures or
// string literals containing semicolons. Remove standalone SQL comments first.
function applyFixtureDDL(PDO $db,string $path): void {
 $source=file_get_contents($path);
 if($source===false)throw new RuntimeException('Fixture schema unavailable');
 $source=preg_replace('/^[ \t]*--[^\r\n]*/m','',$source);
 if($source===null)throw new RuntimeException('Fixture schema comment parsing failed');
 foreach(explode(';',$source) as $sql)if(trim($sql)!=='')$db->exec($sql);
}
applyFixtureDDL($db,$argv[1].'/backend/schema.mysql.sql');
kd_surveyor_ensure_schema();
$stmt=$db->prepare('INSERT INTO surveyor_users (name,username,password_hash,role,active) VALUES (?,?,?,?,1)');
foreach (['owner'=>'owner','first'=>'surveyor','second'=>'surveyor','worker'=>'welder','other'=>'welder','painter'=>'painter','contractor'=>'contractor','master'=>'master','sheather'=>'sheather','unknown'=>'unknown'] as $login=>$role) {
 $stmt->execute(['Synthetic '.$login,$login,password_hash(getenv('KD_CI_TEST_PASSWORD'),PASSWORD_DEFAULT),$role]);

}
// Explicit migration and pre-approved synthetic fixture, no HTTP issue route.
applyFixtureDDL($db,$argv[2]);
$insert=$db->prepare("INSERT INTO kd_v2_tasks (id,order_id,configuration_revision,contract_revision,item_id,operation,eligible_role,order_number,title,drawing_revision,depends_on,active,tariff_revision,amount_kop) VALUES (?,?,2,1,'item-1',?,?,'SYN-001',?,'synthetic-drawing-1',?,?,?,?)");
$insert->execute(['task-fab','synthetic-order','fabrication','welder','Synthetic fabrication',null,1,'synthetic-rate-1',12300]);
$insert->execute(['task-paint','synthetic-order','painting','painter','Synthetic painting','task-fab',1,null,null]);
$insert->execute(['task-install','synthetic-order','installation','contractor','Synthetic installation','task-paint',1,'synthetic-rate-2',45600]);
$insert->execute(['task-old','synthetic-old','fabrication','welder','Superseded task',null,0,null,null]);
// Trusted basis fixtures only; no real approvals, documents, drawings or tariffs.
$basis=$db->prepare("INSERT INTO kd_v2_release_basis (order_id,configuration_revision,contract_revision,order_number,signed_contract_ref,approved_by,approved_at,operations_json) VALUES (?,2,1,'SYN-002','synthetic-contract','synthetic-approver',UTC_TIMESTAMP(6),?)");
$op=['itemId'=>'item-1','operation'=>'fabrication','eligibleRole'=>'welder','title'=>'Synthetic frame','drawingRevision'=>'synthetic-drawing-2','dependsOn'=>null,'tariffRevision'=>'synthetic-rate-2','amountKop'=>23400];
$paint=['itemId'=>'item-1','operation'=>'painting','eligibleRole'=>'painter','title'=>'Synthetic finish','drawingRevision'=>'synthetic-drawing-2','dependsOn'=>'fabrication','tariffRevision'=>null,'amountKop'=>null];
foreach(['approved-order'=>[$op,$paint],'approved-sheathing'=>[array_replace($op,['operation'=>'sheathing','eligibleRole'=>'sheather','title'=>'Synthetic sheathing service','tariffRevision'=>'synthetic-service-v1','amountKop'=>7200])],'bad-drawing'=>[array_replace($op,['drawingRevision'=>null])],'bad-order'=>[$paint,$op],'duplicate-operation'=>[$op,$op],'synthetic-old'=>[$op]] as $id=>$ops)$basis->execute([$id,json_encode($ops,JSON_THROW_ON_ERROR)]);
`;
 execFileSync('php',['-r',seed,dist,resolve('timeweb/migrations/kd-v2-production.sql')],{env,stdio:['ignore','pipe','pipe'],timeout:30000});
 // CI only: same-origin routing to the existing PHP API. Never part of a build.
 await writeFile(router,String.raw`<?php
 $path=parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH);
 if($path==='/__kd-ci-production.html'){
  header('Content-Type: text/html; charset=utf-8');
  header('Cache-Control: no-store');
  echo '<!doctype html><meta charset="utf-8"><title>Synthetic production CI</title>';
  return true;
 }
 if($path==='/surveyor-app/__kd-ci-production-workspace.html'){
  header('Content-Type: text/html; charset=utf-8');
  echo <<<'HTML'
<!doctype html>
<html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Цех · учебная проверка</title><link rel="stylesheet" href="./styles.css">
<main class="content" id="production-workspace"></main>
<script type="module">
 import {mountProductionAccess} from './v2-production-access.js';
 const db=await new Promise((resolve,reject)=>{
  const q=indexedDB.open('synthetic-encrypted-workspace-ci',1);
  q.onupgradeneeded=()=>q.result.createObjectStore('meta',{keyPath:'key'});
  q.onsuccess=()=>resolve(q.result);
  q.onerror=()=>reject(q.error);
 });
 await mountProductionAccess(document.querySelector('main'),{db});
</script>
HTML;
  return true;
 }
 if(in_array($path,['/api/surveyor/me','/api/surveyor/production-login-v2','/api/surveyor/logout','/api/surveyor/production-tasks-v2','/api/surveyor/production-assignees-v2'],true)){
  $_GET['__route']=substr($path,5);
  require $_SERVER['DOCUMENT_ROOT'].'/local-api.php';
  return true;
 }
 return false;
 `,{mode:0o600,flag:'wx'});
 await startServer(env);
 const login=async username=>(await request('surveyor/login',null,{username,password})).token;
 const owner=await login('owner'),first=await login('first'),second=await login('second');
 const workerToken=await login('worker'),otherToken=await login('other'),painterToken=await login('painter'),contractorToken=await login('contractor'),masterToken=await login('master'),sheatherToken=await login('sheather');
 check([owner,first,second].every(t=>typeof t==='string'&&t.length>=40)&&new Set([owner,first,second]).size===3,'distinct authenticated sessions');
 eq((await request('surveyor/me',first)).user.name,'Synthetic first','authenticated identity');
 // Exercise the real read-only Excel HTTP route with the disposable database.
 const dimensions={gateWidthMm:3800,gateHeightMm:1800,wicketWidthMm:1000,wicketHeightMm:1800};
 const artItem={id:'article-ci',kind:'artGates',draft:{article:'Арт.6',dimensions,options:{installation:false,posts:false}}};
 const estimate=items=>({items});
 const priceRoute='surveyor/estimate-quote';
 const assertBlocked=(reply,reason)=>{
  eq(reply.estimate.rows[0].reason,reason,'strict estimate unavailable reason');
  eq(reply.estimate.rows[0].quote,null,'no fallback quote');
  check(reply.estimate.totalRub===null&&!reply.estimate.canIssue&&!reply.estimate.canReleaseProduction,'no commercial authority');
 };
 noDisclosure(await request(priceRoute,null,estimate([artItem]),401),'anonymous estimate denied');
 assertBlocked(await request(priceRoute,first,estimate([artItem])),'excel_not_verified');
 const seedQuote=String.raw`
require $argv[1].'/backend/bootstrap.php';
require $argv[1].'/backend/excel-quote-validation.php';
if(kd_db()->query('SELECT DATABASE()')->fetchColumn()!=='kd_ci_synthetic')throw new RuntimeException('Wrong database');
if(kd_setting_get('gate_excel_prices',null)!==null)throw new RuntimeException('Unexpected prior fixture');
$prices=kd_gate_normalize_price_inputs(kd_defaults()['gateCalcPrices'],true);
$standards=kd_gate_standard_prices($prices);
kd_setting_set('gate_excel_prices',['version'=>2,'prices'=>$prices,'standardPrices'=>$standards,'meta'=>['importedAt'=>'2026-09-01T00:00:00Z']],'synthetic-ci');
`;
 execFileSync('php',['-r',seedQuote,dist],{env,stdio:['ignore','pipe','pipe'],timeout:30000});
 const sale=await request(priceRoute,first,estimate([artItem]));
 const q=sale.estimate.rows[0].quote;
 eq(q.prices,{product:61300,installation:0,posts:0,total:61300},'exact historical Excel control via authenticated HTTP');
 eq(Object.keys(q).sort(),['article','calculatedAt','configuration','deliveryPending','kind','prices','tariffRevision','version'].sort(),'customer-only quote fields');
 eq(q.configuration,{...dimensions,installation:false,posts:false},'exact requested dimensions');
 eq(sale.estimate.rows[0].importedAt,'2026-09-01T00:00:00Z','quote source revision date');
 check(sale.estimate.totalRub===null&&!sale.estimate.canIssue&&!sale.estimate.canReleaseProduction,'successful quote is still internal');
 const ownerQuote=await request(priceRoute,owner,estimate([artItem]));
 eq(ownerQuote.estimate.rows[0].quote.prices,q.prices,'owner and surveyor same retail price');
 assertBlocked(await request(priceRoute,first,estimate([{...artItem,draft:{...artItem.draft,options:{installation:true,posts:false}}}])),'service_rate_missing');
 assertBlocked(await request(priceRoute,first,estimate([{...artItem,draft:{...artItem.draft,fill:'open'}}])),'configuration_not_priced');
 noDisclosure(await request(priceRoute,first,estimate([{...artItem,draft:{...artItem.draft,dimensions:{...dimensions,gateWidthMm:799}}}]),400),'invalid dimensions denied');
 // Exercise the actual browser adapter against the same PHP route, not a mock.
 const quoteBrowser=await chromium.launch();
 try{
  const page=await quoteBrowser.newPage({serviceWorkers:'block',viewport:{width:390,height:844}});
  await page.goto(origin+'/__kd-ci-production.html');
  const customer=await page.evaluate(async({token,dimensions})=>{
   const {createArtGateQuoteProvider}=await import('/surveyor-app/v2-estimate-quote.js');
   const {artGateRequest}=await import('/surveyor-app/v2-art-gates.js');
   const provider=createArtGateQuoteProvider(async input=>{
    const response=await fetch('/local-api.php?__route=surveyor%2Festimate-quote',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(input)});
    if(!response.ok)throw Error('HTTP '+response.status);
    return response.json();
   });
   return provider(artGateRequest('Арт.6',dimensions));
  },{token:first,dimensions});
  eq(customer.quote.prices,q.prices,'browser strict adapter and authenticated PHP agree');
  eq(customer.referenceOnly,false,'real server quote not a reference demo');
 }finally{await quoteBrowser.close()}
 // Remove the test import so unrelated backup and role tests retain the
 // original fixture. This command can only access the disposable CI schema.
 execFileSync('php',['-r',"require $argv[1].'/backend/bootstrap.php';if(kd_db()->query('SELECT DATABASE()')->fetchColumn()!=='kd_ci_synthetic')throw new RuntimeException('Wrong database');kd_db()->exec(\"DELETE FROM site_settings WHERE \`key\`='gate_excel_prices'\");",dist],{env,stdio:['ignore','pipe','pipe'],timeout:10000});
 assertBlocked(await request(priceRoute,first,estimate([artItem])),'excel_not_verified');
 console.log('Authenticated strict Excel HTTP and browser adapter: historical sale reference, roles, absent import, services, rejected configuration and dimensions verified.');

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
 eq((await request('surveyor/me',workerToken)).user.role,'welder','real login has actual production role');
 for(const [route,body] of [['surveyor/sync',{}],['surveyor/art-quote',{}],['surveyor/estimate-quote',{}],['surveyor/owner-costs',undefined],['surveyor/owner-tariffs-v2',undefined],['surveyor/users',undefined]]){
  noDisclosure(await request(route,workerToken,body,403),'worker cannot access '+route);
 }
 noDisclosure(await request('surveyor/owner-costs',first,undefined,403),'surveyor cannot read costs');
 noDisclosure(await request('surveyor/users',first,undefined,403),'surveyor cannot administer users');
 await request('surveyor/logout',second,{});
 noDisclosure(await request('surveyor/me',second,undefined,401),'logout revokes session');
 console.log('Isolated PHP/MySQL sync: '+checks+' assertions passed; two surveyors, owner, production role, real HTTP, transactions; synthetic data only.');

 const tasks=token=>request('surveyor/production-tasks-v2',token,undefined);
 const directory=await request('surveyor/production-assignees-v2',owner,undefined);
 eq(directory.assignees.length,6,'active production staff only');
 check(directory.assignees.every(r=>Object.keys(r).sort().join(',')==='id,name,role'&&r.id.startsWith('surveyor:')),'minimum assignment projection');
 eq(directory.assignees.map(r=>r.role).sort(),['contractor','master','painter','sheather','welder','welder'],'actual production qualifications');
 for(const token of [null,workerToken,first])noDisclosure(await request('surveyor/production-assignees-v2',token,undefined,token?403:401),'directory owner only');
 noDisclosure(await request('surveyor/production-assignees-v2',owner,{},405),'directory read only');
 const action=(token,taskId,expectedRevision,action,requestId,extra={},status=200)=>request('surveyor/production-tasks-v2',token,{taskId,expectedRevision,action,requestId,...extra},status);
 const workerId=(await request('surveyor/me',workerToken)).user.id,otherId=(await request('surveyor/me',otherToken)).user.id,painterId=(await request('surveyor/me',painterToken)).user.id,contractorId=(await request('surveyor/me',contractorToken)).user.id;
 noDisclosure(await request('surveyor/production-tasks-v2',first,undefined,403),'surveyor has no production access');
 const ownerTasks=(await tasks(owner)).tasks;
 eq(ids(ownerTasks),['task-fab','task-install','task-old','task-paint'],'owner sees persisted tasks');
 eq(ownerTasks.find(t=>t.id==='task-fab').eligibleRole,'welder','actual required qualification');
 eq((await tasks(workerToken)).tasks,[],'unassigned staff has no tasks');
 noDisclosure(await action(owner,'task-fab',0,'assign','wrong-role',{assigneeId:painterId,dueDate:null},400),'role mismatch');
 noDisclosure(await action(owner,'task-old',0,'assign','old-version',{assigneeId:workerId,dueDate:null},409),'superseded version cannot be edited');
 noDisclosure(await action(owner,'task-fab',0,'assign','bad-price',{assigneeId:workerId,dueDate:null,amountKop:1},400),'client cannot set rate');
 // Exercise the existing owner screen with a separate browser context and
 // actual authenticated PHP requests. Do not mount the legacy shell.
 // Real restricted sessions, using the same login/password and session table.
 const productionLogin=async username=>(await request('surveyor/production-login-v2',null,{username,password})).token;
 const scopedOwner=await productionLogin('owner'),scopedWorker=await productionLogin('worker'),scopedOther=await productionLogin('other');
 check(/^p2_[A-Za-z0-9_-]{64}$/.test(scopedOwner)&&/^p2_[A-Za-z0-9_-]{64}$/.test(scopedWorker),'distinct restricted token format');
 eq((await request('surveyor/me',scopedOwner)).user,(await request('surveyor/me',owner)).user,'restricted owner identity');
 eq((await request('surveyor/me',scopedWorker)).user,(await request('surveyor/me',workerToken)).user,'restricted worker identity');
 noDisclosure(await request('surveyor/production-login-v2',null,{username:'first',password},401),'surveyor cannot obtain restricted production session');
 noDisclosure(await request('surveyor/production-login-v2',null,{username:'owner',password},403,{Origin:'https://bossnedvetskiy-source.github.io'}),'public origin cannot obtain production session');
 noDisclosure(await request('surveyor/me',scopedOwner,undefined,403,{Origin:'https://bossnedvetskiy-source.github.io'}),'public origin cannot use production session');
 noDisclosure(await request('surveyor/me',scopedOwner.slice(3),undefined,401),'removing scope prefix cannot elevate token');
 for(const [route,body] of [['surveyor/sync',{}],['surveyor/art-quote',{}],['surveyor/estimate-quote',{}],['surveyor/owner-costs',undefined],['surveyor/owner-tariffs-v2',undefined],['surveyor/users',undefined],['surveyor/production-release-v2',{}]]){
  noDisclosure(await request(route,scopedOwner,body,403),'restricted owner denied '+route);
 }
 noDisclosure(await request('surveyor/production-assignees-v2',scopedWorker,undefined,403),'restricted worker cannot list staff');
 const disposableScoped=await productionLogin('owner');
 await request('surveyor/logout',disposableScoped,{});
 noDisclosure(await request('surveyor/me',disposableScoped,undefined,401),'restricted logout revokes server token');
  async function withOwnerScreen(fn){
  const browser=await chromium.launch();
  try{
   const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844},isMobile:true,hasTouch:true});
   const page=await ctx.newPage();
   await page.goto(origin+'/__kd-ci-production.html');
   await page.evaluate(async({password})=>{
    const {openProductionSession}=await import('/surveyor-app/v2-production-transport.js');
    const session=await openProductionSession('owner',password);
    const {actor,request,isActive}=session;
    const {createProductionSyncStore}=await import('/surveyor-app/v2-production-sync.js');
    const {mountPersonalProductionQueue}=await import('/surveyor-app/v2-production-ui.js');
    const db=await new Promise((resolve,reject)=>{
     const q=indexedDB.open('synthetic-owner-e2e',1);
     q.onupgradeneeded=()=>q.result.createObjectStore('meta',{keyPath:'key'});
     q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);
    });
    const store=createProductionSyncStore(db,actor,{isActive,request});
    const root=document.createElement('main');root.id='owner-ci-root';document.body.append(root);
    const view=mountPersonalProductionQueue(root,{store,actor,isActive});
    window.__ownerCI={load:()=>store.load(),async close(){view.destroy();db.close();return session.close()}};
   },{password});
   const root=page.locator('#owner-ci-root');
   await expect(root.getByRole('heading',{name:'Производственные задания'})).toBeVisible();
   await fn(page,ctx,root);
   // A previous owner scenario intentionally finishes offline. Restore the
   // network before asserting an actual server-side logout confirmation.
   await ctx.setOffline(false);
   const logoutRequest=page.waitForRequest(r=>r.method()==='POST'&&new URL(r.url()).pathname==='/api/surveyor/logout');
   const closed=await page.evaluate(()=>window.__ownerCI.close());
   eq(closed.revoked,true,'owner browser logout confirmed');
   const logoutToken=(await logoutRequest).headers().authorization.slice(7);
   noDisclosure(await request('surveyor/me',logoutToken,undefined,401),'owner browser token revoked');
   await expect(root.locator('[data-personal-production-queue]')).toHaveCount(0);
   await ctx.close();
  }finally{await browser.close()}
 }
 await withOwnerScreen(async(page,ctx,root)=>{
  const task=root.locator('[data-personal-task="task-fab"]');
  const select=task.locator('[data-owner-assignee="task-fab"]');
  await expect(select.locator('option')).toHaveCount(3);
  eq((await select.locator('option').evaluateAll(rows=>rows.map(r=>r.value))).filter(Boolean).sort(),[workerId,otherId].sort(),'owner UI lists exact qualification');
  await select.selectOption(workerId);
  await task.locator('[data-owner-due="task-fab"]').fill('2026-12-10');
  await task.locator('[data-owner-action="assign"]').click();
  await expect(task).toContainText('Срок: 2026-12-10');
  await expect(task).toContainText('Исполнитель: Synthetic worker');
  const stored=await page.evaluate(()=>window.__ownerCI.load());
  eq(stored.tasks.find(t=>t.id==='task-fab').revision,1,'assignment UI committed on PHP');
  eq(stored.pendingCount,0,'assignment UI confirmed');
  check(true,'owner mobile assignment with real directory and PHP');
 });
 await action(owner,'task-paint',0,'assign','assign-paint',{assigneeId:painterId,dueDate:null});
 await action(owner,'task-install',0,'assign','assign-install',{assigneeId:contractorId,dueDate:null});
 eq(ids((await tasks(workerToken)).tasks),['task-fab'],'worker sees only own assignment');
 eq((await tasks(otherToken)).tasks,[],'same role different principal sees none');
 noDisclosure(await action(otherToken,'task-fab',1,'start','foreign-start',{},404),'foreign action denied');
 noDisclosure(await action(painterToken,'task-paint',1,'start','early-paint',{},409),'predecessor not accepted');
 // Browser -> real transport -> real PHP -> disposable MySQL, with the
 // same IndexedDB adapter that will be used in the production workspace.
 const browser=await chromium.launch();
 let browserCommands;
 try{
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const page=await context.newPage();
  await page.goto(origin+'/__kd-ci-production.html');
  const initial=await page.evaluate(async({workerId,workerToken,otherId,otherToken,legacyToken,password})=>{
   const {createProductionTransport,openProductionSession}=await import('/surveyor-app/v2-production-transport.js');
   const {createProductionSyncStore}=await import('/surveyor-app/v2-production-sync.js');
   const {mountPersonalProductionQueue}=await import('/surveyor-app/v2-production-ui.js');
   const actor={id:workerId,role:'welder'},other={id:otherId,role:'welder'};
   const session=await openProductionSession('worker',password);
   const {isActive,request:worker}=session;
   if(session.actor.id!==actor.id||session.actor.role!==actor.role)throw Error('Incorrect browser login identity');
   const unverifiedTransport=createProductionTransport(actor,workerToken,isActive);
   let legacyDenied=false;try{createProductionTransport(actor,legacyToken,isActive)}catch(e){legacyDenied=e.status===403}
   const otherRequest=createProductionTransport(other,otherToken,()=>true);
   const wrong=createProductionTransport(actor,otherToken,()=>true);
   const denied=async(fn,status)=>{try{await fn();return false}catch(e){return e.status===status}};
   const unverified=await denied(()=>unverifiedTransport('/production-tasks-v2',{method:'GET'}),403);
   const mismatch=await denied(()=>wrong('/me',{method:'GET'}),403);
   const mismatchedTask=await denied(()=>wrong('/production-tasks-v2',{method:'GET'}),403);
   const arbitraryRoute=await denied(()=>worker('/owner-costs',{method:'GET'}),403);
   const open=()=>new Promise((resolve,reject)=>{
    const q=indexedDB.open('synthetic-production-e2e',1);
    q.onupgradeneeded=()=>q.result.createObjectStore('meta',{keyPath:'key'});
    q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);
   });
   let db=await open();
   const make=()=>createProductionSyncStore(db,actor,{isActive,request:worker});
   const store=make(),first=await store.refresh();
   const otherStore=createProductionSyncStore(db,other,{isActive:()=>true,request:otherRequest});
   const second=await otherStore.refresh();
   const root=document.createElement('main');root.id='production-ci-root';document.body.append(root);
   let mounted=null;
   const mount=store=>mountPersonalProductionQueue(root,{store,actor,isActive});
   window.__productionCI={store,mount(){mounted=mount(this.store)},async reopen(){
    mounted?.destroy();db.close();db=await open();this.store=make();
    const snapshot=await this.store.load();mounted=mount(this.store);return snapshot;
   },async commands(){
    return new Promise((resolve,reject)=>{
     const q=db.transaction('meta').objectStore('meta').get('kd-v2-server-production:welder:'+workerId);
     q.onsuccess=()=>resolve(q.result.value.pending);q.onerror=()=>reject(q.error);
    });
   },async close(){mounted?.destroy();db.close();const closed=await session.close();const stopped=await denied(()=>worker('/me',{method:'GET'}),401);return {stopped,revoked:closed.revoked}}};
   return {first,second,unverified,mismatch,mismatchedTask,arbitraryRoute,legacyDenied,credentialsNotExposed:!Object.hasOwn(session,'token')&&!Object.hasOwn(session,'password')&&localStorage.length===0&&sessionStorage.length===0};
  },{workerId,workerToken:scopedWorker,otherId,otherToken:scopedOther,legacyToken:workerToken,password});
  eq(ids(initial.first.tasks),['task-fab'],'real browser reads personal tasks');
  eq(initial.second.tasks,[],'real browser same role account isolated');
  check(initial.unverified&&initial.mismatch&&initial.mismatchedTask&&initial.arbitraryRoute&&initial.legacyDenied,'transport rejects wrong account, broad token and legacy route');
  check(initial.credentialsNotExposed,'client login does not expose or persist credentials');
  await context.setOffline(true);
  await page.evaluate(()=>window.__productionCI.mount());
  const personal=page.locator('#production-ci-root');
  const task=personal.locator('[data-personal-task="task-fab"]');
  await expect(task).toBeVisible();
  await expect(personal.locator('[data-personal-task]')).toHaveCount(1);
  await expect(personal.locator('[data-personal-confirmed-accrual]')).toHaveCount(0);
  await task.locator('[data-personal-action="start"]').click();
  await expect(task.locator('[data-personal-action="complete"]')).toBeVisible();
  await expect(task).toContainText('На телефоне: В работе · не подтверждено');
  await task.locator('[data-personal-action="complete"]').click();
  await expect(task).toContainText('На телефоне: На приёмке · не подтверждено');
  await expect(personal.locator('[data-personal-confirmed-accrual]')).toHaveCount(0);
  const local=await page.evaluate(async()=>{
   const p=window.__productionCI;
   const pending=await p.store.load();
   const reopened=await p.reopen();
   return {pending,reopened,commands:await p.commands()};
  });
  await expect(task).toContainText('На телефоне: На приёмке · не подтверждено');
  // Wait for the newly mounted view to finish its local read before probing
  // a direct network error; do not overlap an exchange with UI initialization.
  await expect(personal.getByRole('button',{name:'Обновить',exact:true})).toBeEnabled();
  local.offline=await page.evaluate(async()=>{
   try{await window.__productionCI.store.flush();return false}catch(e){return e.network===true}
  });
  eq(local.pending.tasks[0].status,'assigned','offline does not pretend server completion');
  eq(local.pending.tasks[0].localStatus,'completed','offline local work saved');
  eq(local.reopened.pendingCount,2,'offline reopen retains commands');
  check(local.offline,'actual browser network failure reported');
  browserCommands=local.commands;
  eq(browserCommands.length,2,'two stable command IDs');
  // Reconnection alone must flush a worker's queue; no manual button press.
  const posted=page.waitForRequest(r=>r.method()==='POST'&&new URL(r.url()).pathname==='/api/surveyor/production-tasks-v2');
  await context.setOffline(false);
  eq((await posted).postDataJSON().requestId,browserCommands[0].requestId,'worker automatic reconnect reuses pending request ID');
  await expect(personal.getByRole('button',{name:'Обновить',exact:true})).toBeEnabled();
  await expect(task).toContainText('На приёмке');
  await expect(task).not.toContainText('не подтверждено');
  await expect(personal.locator('[data-personal-confirmed-accrual]')).toHaveCount(0);
  const completed=await page.evaluate(()=>window.__productionCI.store.load());
  eq(completed.pendingCount,0,'real PHP confirms queued commands');
  eq(completed.tasks[0].status,'completed','real browser server status');
  eq(completed.tasks[0].revision,3,'real browser server revision');
  eq(completed.tasks[0].accrual,null,'no accrual before acceptance');
  const logoutRequest=page.waitForRequest(r=>r.method()==='POST'&&new URL(r.url()).pathname==='/api/surveyor/logout');
  eq(await page.evaluate(()=>window.__productionCI.close()),{stopped:true,revoked:true},'worker client logout confirmed');
  const logoutToken=(await logoutRequest).headers().authorization.slice(7);
  noDisclosure(await request('surveyor/me',logoutToken,undefined,401),'worker browser token revoked');
  await expect(personal.locator('[data-personal-production-queue]')).toHaveCount(0);
  check(true,'real mobile viewport UI offline actions, reopen, sync and logout verified');
  // Local logout must also terminate the in-memory session if the server
  // cannot be reached. Do not claim server revocation in this case.
  await page.evaluate(async password=>{
   const {openProductionSession}=await import('/surveyor-app/v2-production-transport.js');
   window.__offlineExitCI=await openProductionSession('other',password);
  },password);
  await context.setOffline(true);
  eq(await page.evaluate(async()=>{
   const session=window.__offlineExitCI;
   const result=await session.close();
   let stopped=false;try{await session.request('/me',{method:'GET'})}catch(e){stopped=e.status===401}
   return {revoked:result.revoked,active:session.isActive(),stopped};
  }),{revoked:false,active:false,stopped:true},'offline logout stops local session without claiming revocation');
  await context.close();
 }finally{await browser.close()}
 // Preserve the original HTTP checks, now as exact replay after the browser
 // applied the same two operations; no duplicate transitions are allowed.
 eq((await action(workerToken,'task-fab',1,'start',browserCommands[0].requestId)).replayed,true,'browser start replay');
 eq((await action(workerToken,'task-fab',2,'complete',browserCommands[1].requestId)).replayed,true,'browser completion replay');
 noDisclosure(await action(workerToken,'task-fab',3,'accept','self-accept',{},403),'worker cannot accept own work');
 await action(owner,'task-fab',3,'return','fab-return',{reason:'Synthetic rework'});
 await action(workerToken,'task-fab',4,'start','fab-restart');
 await action(workerToken,'task-fab',5,'block','fab-block',{reason:'Synthetic pause'});
 await action(workerToken,'task-fab',6,'resume','fab-resume');
 await action(workerToken,'task-fab',7,'complete','fab-recomplete');
 let acceptance,acceptCommand;
 await withOwnerScreen(async(page,ctx,root)=>{
  const task=root.locator('[data-personal-task="task-fab"]');
  await expect(task.locator('[data-owner-action="accept"]')).toBeVisible();
  await expect(root.locator('[data-personal-confirmed-accrual="task-fab"]')).toHaveCount(0);
  // Capture the real request ID for exact replay of the confirmed acceptance.
  await ctx.setOffline(true);
  await expect(root).toContainText('Без интернета: действия сохраняются на телефоне');
  await task.locator('[data-owner-action="accept"]').click();
  await expect(task).toContainText('На телефоне: Принято · не подтверждено');
  await expect(root.locator('[data-personal-confirmed-accrual="task-fab"]')).toHaveCount(0);
  const local=await page.evaluate(()=>window.__ownerCI.load());
  eq(local.pendingCount,1,'owner offline acceptance retained');
  eq(local.tasks.find(t=>t.id==='task-fab').accrual,null,'owner offline acceptance not an accrual');
  const posted=page.waitForRequest(r=>r.method()==='POST'&&new URL(r.url()).pathname==='/api/surveyor/production-tasks-v2');
  await ctx.setOffline(false);
  acceptCommand=(await posted).postDataJSON();
  await expect(task).toHaveCount(0);
  await root.locator('summary').filter({hasText:'Подтверждённые начисления'}).click();
  await expect(root.locator('[data-personal-confirmed-accrual="task-fab"]')).toContainText('123');
  const stored=await page.evaluate(()=>window.__ownerCI.load());
  acceptance={task:stored.tasks.find(t=>t.id==='task-fab')};
  eq(acceptance.task.revision,9,'owner acceptance UI confirmed on PHP');
  eq(stored.pendingCount,0,'acceptance UI no pending commands');
  await ctx.setOffline(true);
  await expect(root).toContainText('Без интернета: действия сохраняются на телефоне');
  check(true,'owner mobile offline acceptance and server confirmation verified');
 });
 eq(acceptance.task.accrual,{costGroup:'wages',amountKop:12300,tariffRevision:'synthetic-rate-1',status:'accrued'},'accepted snapshot');
 const retry=await action(owner,'task-fab',8,'accept',acceptCommand.requestId);
 eq(retry.replayed,true,'same operation retry');
 eq(retry.appliedRevision,9,'same accepted revision');
 eq(retry.task.acceptedAt,acceptance.task.acceptedAt,'acceptance not duplicated');
 noDisclosure(await action(owner,'task-fab',9,'accept',acceptCommand.requestId,{},409),'changed payload with same request rejected');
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

 // Actual production logins use the existing server authentication. Legacy
 // administrator UI must not silently convert a production employee to surveyor.
 eq((await request('surveyor/me',masterToken)).user.role,'master','master authenticated');
 eq((await request('surveyor/me',sheatherToken)).user.role,'sheather','sheather authenticated');
 noDisclosure(await request('surveyor/login',null,{username:'unknown',password},401),'unknown role fails closed');
 noDisclosure(await request('surveyor/users',owner,{numericId:Number(workerId.split(':')[1]),name:'Synthetic worker',login:'worker',role:'surveyor'},409),'legacy role editor cannot downgrade worker');
 noDisclosure(await request('surveyor/users',owner,{name:'Synthetic new',login:'new-worker',role:'welder',password},400),'legacy provisioning cannot enable production role');
 const release=(token,orderId,configurationRevision=2,contractRevision=1,extra={},status=200)=>request('surveyor/production-release-v2',token,{orderId,configurationRevision,contractRevision,...extra},status);
 noDisclosure(await release(workerToken,'approved-order',2,1,{},403),'only owner can issue');
 noDisclosure(await release(owner,'unapproved-order',2,1,{},409),'draft lacks trusted basis');
 noDisclosure(await release(owner,'approved-order',2,1,{operations:[]},400),'client cannot supply scope');
 noDisclosure(await release(owner,'approved-order',1,1,{},409),'stale configuration');
 noDisclosure(await release(owner,'approved-order',2,2,{},409),'stale contract');
 for(const id of ['bad-drawing','bad-order','duplicate-operation','synthetic-old'])noDisclosure(await release(owner,id,2,1,{},409),'invalid or previous scope blocked');
 eq((await tasks(owner)).tasks.length,4,'failed releases write no tasks');
 const issued=await release(owner,'approved-order');
 eq(issued.replayed,false,'first release');
 eq(issued.taskIds.length,2,'only approved operations');
 const released=await release(owner,'approved-order');
 eq(released.replayed,true,'release retry');
 eq(released.taskIds,issued.taskIds,'stable task identities');
 const issuedRows=(await tasks(owner)).tasks.filter(x=>x.orderId==='approved-order');
 eq(issuedRows.map(x=>x.operation).sort(),['fabrication','painting'],'no unapproved sheathing or installation');
 check(issuedRows.every(x=>x.configurationRevision===2&&x.contractRevision===1&&x.drawingRevision==='synthetic-drawing-2'&&x.accrual===null),'approved revisions and no early accrual');
 const fab=issuedRows.find(x=>x.operation==='fabrication');
 await action(owner,fab.id,0,'assign','release-assign',{assigneeId:workerId,dueDate:null});
 // Use the newly issued synthetic job for the encrypted controller E2E,
 // instead of repeating an already completed job or creating more fixtures.
 // The existing owner acceptance below verifies the resulting real accrual.
 const encryptedBrowser=await chromium.launch();
 try{
  const ctx=await encryptedBrowser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const page=await ctx.newPage();
  const workspaceRoute=origin+'/surveyor-app/__kd-ci-production-workspace.html';
  await page.goto(workspaceRoute);
  await page.evaluate(async()=>{
   await navigator.serviceWorker.register('./sw.js');
   await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(()=>navigator.serviceWorker.controller);
  await page.reload(); // load the static fixture shell under the existing SW
  const root=page.locator('#production-workspace'),task=root.locator('[data-personal-task="'+fab.id+'"]');
  const passphrase='synthetic local unlock phrase';
  const login=async(form,username)=>{
   await form.getByLabel('Логин',{exact:true}).fill(username);
   await form.getByLabel('Пароль',{exact:true}).fill(password);
  };
  const phraseLabel='Фраза для офлайн-доступа';
  const enroll=root.getByRole('form',{name:'Войти онлайн',exact:true});
  await login(enroll,'worker');
  await enroll.getByLabel(phraseLabel).fill(passphrase);
  await enroll.getByRole('button',{name:'Войти онлайн',exact:true}).click();
  await expect(task.locator('[data-personal-action="start"]')).toBeEnabled();
  for(const width of [320,390,430,768,1280]){
   await page.setViewportSize({width,height:844});
   check(await task.evaluate(el=>el.getBoundingClientRect().right<=innerWidth),'workspace task fits viewport '+width);
  }
  await page.setViewportSize({width:390,height:844});
  await expect.poll(()=>page.evaluate(async()=>Boolean(await caches.match(location.href)))).toBe(true);
  await ctx.setOffline(true);
  await task.locator('[data-personal-action="start"]').click();
  await expect(task).toContainText('На телефоне: В работе · не подтверждено');
  await page.reload();
  await expect(task).toHaveCount(0);
  const unlock=root.getByRole('form',{name:'Открыть офлайн'});
  const enterPhrase=async value=>{
   await unlock.getByLabel(phraseLabel).fill(value);
   await unlock.getByRole('button',{name:'Открыть офлайн'}).click();
  };
  await enterPhrase('wrong local unlock phrase');
  await expect(root.getByRole('status')).toContainText('Не удалось открыть защищённую очередь');
  await expect(task).toHaveCount(0);
  await enterPhrase(passphrase);
  await expect(task).toContainText('На телефоне: В работе · не подтверждено');
  await expect(task.locator('[data-personal-action="complete"]')).toBeEnabled();
  await task.locator('[data-personal-action="complete"]').click();
  await expect(task).toContainText('На телефоне: На приёмке · не подтверждено');
  await ctx.setOffline(false);
  await expect(root.getByText('Сохранено на телефоне. Ожидают подтверждения сервера: 2',{exact:true})).toBeVisible();
  await root.getByText('Войти для синхронизации',{exact:true}).click();
  const reconnect=root.getByRole('form',{name:'Подключить синхронизацию'});
  await login(reconnect,'other');
  await reconnect.getByRole('button',{name:'Подключить синхронизацию'}).click();
  await expect(root.getByRole('status').first()).toContainText('Войдите под той же учётной записью');
  await expect(root.getByText('Сохранено на телефоне. Ожидают подтверждения сервера: 2',{exact:true})).toBeVisible();
  const pendingRequests=[];
  const onRequest=r=>{if(r.method()==='POST'&&new URL(r.url()).pathname==='/api/surveyor/production-tasks-v2')pendingRequests.push(r.postDataJSON())};
  page.on('request',onRequest);
  await login(reconnect,'worker');
  await reconnect.getByRole('button',{name:'Подключить синхронизацию'}).click();
  await expect(root.getByText('Войти для синхронизации',{exact:true})).toBeHidden();
  page.off('request',onRequest);
  const sameAccount=(await tasks(workerToken)).tasks.find(x=>x.id===fab.id);
  eq(sameAccount.status,'completed','server confirms restored offline work');
  eq(sameAccount.revision,3,'no duplicate revisions');
  eq(sameAccount.accrual,null,'no accrual before owner acceptance');
  eq(pendingRequests.map(c=>c.action),['start','complete'],'only two expected operations transmitted');
  for(const c of pendingRequests)eq((await action(workerToken,fab.id,c.expectedRevision,c.action,c.requestId)).replayed,true,'encrypted offline operation idempotent');
  await expect(task).not.toContainText('не подтверждено');
  const logout=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/surveyor/logout'&&r.request().method()==='POST');
  await root.getByRole('button',{name:'Выйти',exact:true}).click();
  check((await logout).ok(),'explicit logout revokes the connected restricted session');
  await expect(root.getByRole('status')).toContainText('Вы вышли из кабинета');
  eq(await page.evaluate(async()=>{
   const keys=(await Promise.all((await caches.keys()).map(async key=>(await caches.open(key)).keys()))).flat();
   return {local:localStorage.length,session:sessionStorage.length,api:keys.filter(r=>new URL(r.url).pathname.startsWith('/api/surveyor')).length};
  }),{local:0,session:0,api:0},'no credentials or private API responses in web storage or CacheStorage');
  await ctx.setOffline(true);
  await page.reload();
  await enterPhrase(passphrase);
  await expect(root.getByText('Подтвердите личность онлайн, чтобы открыть задания.')).toBeVisible();
  await expect(task).toHaveCount(0);
  await ctx.close();

  const ownerPage=await encryptedBrowser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await ownerPage.goto(workspaceRoute);
  const ownerForm=ownerPage.getByRole('form',{name:'Войти онлайн',exact:true});
  await login(ownerForm,'owner');
  await ownerForm.getByLabel(phraseLabel).fill(passphrase);
  await ownerForm.getByRole('button',{name:'Войти онлайн',exact:true}).click();
  const acceptFromBoard=async id=>{
   const card=ownerPage.locator('[data-personal-task="'+id+'"]');
   await card.locator('[data-owner-action="accept"]').click();
   await expect(card).toHaveCount(0);
  };
  await acceptFromBoard(fab.id);
  const done=(await tasks(owner)).tasks.find(x=>x.id===fab.id);
  eq(done.accrual.amountKop,23400,'approved release snapshot survives owner acceptance in the workspace');
  const orderAccrual=ownerPage.locator('[data-order-accrual="approved-order"]');
  await expect(orderAccrual).toContainText('234');
  await expect(orderAccrual).toContainText('Ещё не принято: 1');
  // Another device starts the authorized painting job while the first is
  // offline. Reconcile only the unsent action, keeping the server revision.
  const paint=issuedRows.find(x=>x.operation==='painting');
  await action(owner,paint.id,0,'assign','release-paint-assign',{assigneeId:painterId,dueDate:null});
  const painterContext=await encryptedBrowser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const painterPage=await painterContext.newPage();
  await painterPage.goto(workspaceRoute);
  const painterForm=painterPage.getByRole('form',{name:'Войти онлайн',exact:true});
  await login(painterForm,'painter');
  await painterForm.getByLabel(phraseLabel).fill(passphrase);
  await painterForm.getByRole('button',{name:'Войти онлайн',exact:true}).click();
  const paintTask=painterPage.locator('[data-personal-task="'+paint.id+'"]');
  await expect(paintTask.locator('[data-personal-action="start"]')).toBeEnabled();
  await painterContext.setOffline(true);
  await paintTask.locator('[data-personal-action="start"]').click();
  await expect(paintTask).toContainText('На телефоне: В работе · не подтверждено');
  await action(painterToken,paint.id,1,'start','release-paint-other-device');
  await painterContext.setOffline(false);
  const discard=painterPage.getByRole('button',{name:'Отменить неподтверждённые действия'});
  await expect(discard).toBeEnabled();
  for(const confirm of [false,true]){
   painterPage.once('dialog',dialog=>confirm?dialog.accept():dialog.dismiss());
   await discard.click();
   if(!confirm)await expect(discard).toBeEnabled();
  }
  await expect(discard).toHaveCount(0);
  await expect(paintTask.locator('[data-personal-action="complete"]')).toBeEnabled();
  const paintingAfterConflict=(await tasks(painterToken)).tasks.find(x=>x.id===paint.id);
  eq([paintingAfterConflict.status,paintingAfterConflict.revision,paintingAfterConflict.accrual],['working',2,null],'conflict resolution keeps server revision and accrual');
  await paintTask.locator('[data-personal-action="complete"]').click();
  await expect(paintTask).toContainText('На приёмке');
  await expect(paintTask).not.toContainText('не подтверждено');
  await expect(painterPage.locator('[data-personal-confirmed-accrual="'+paint.id+'"]')).toHaveCount(0);
  await ownerPage.getByRole('button',{name:'Обновить',exact:true}).click();
  await acceptFromBoard(paint.id);
  const painted=(await tasks(painterToken)).tasks.find(x=>x.id===paint.id);
  eq([painted.status,painted.revision,painted.accrual],['accepted',4,{
   costGroup:'wages',amountKop:null,tariffRevision:null,status:'awaitingRate'
  }],'both pilot operations accepted with missing painting rate preserved');
  await expect(orderAccrual).toContainText('Без расценки: 1');
  await expect(orderAccrual).toContainText('234');
  await expect(orderAccrual).not.toContainText('Ещё не принято:');
  await ownerPage.getByText(/^Подтверждённые начисления · /).click();
  await expect(orderAccrual).toBeVisible();
  for(const width of [320,390,430,768,1280]){
   await ownerPage.setViewportSize({width,height:844});
   check(await orderAccrual.evaluate(el=>{
    const rect=el.getBoundingClientRect();
    return rect.left>=-1&&rect.right<=innerWidth+1&&el.scrollWidth<=el.clientWidth+1;
   }),'owner accrual summary fits viewport '+width);
  }
  await ownerPage.setViewportSize({width:390,height:844});
  const ownerSnapshot=await tasks(owner);
  const projection=await ownerPage.evaluate(async response=>{
   const {productionOrderAccruals,productionMonthlyAccruals,productionWeeklyInstallationAccruals,productionAcceptanceDate,createProductionSyncStore}=await import('/surveyor-app/v2-production-sync.js');
   const actor={id:'admin:1',role:'owner'};
   const groups=productionOrderAccruals(response,actor);
   const rejects=(input,who)=>{try{productionOrderAccruals(input,who);return false}catch{return true}};
   const accepted=response.tasks.find(t=>t.status==='accepted'&&t.accrual.amountKop!==null);
   const duplicate={...response,tasks:[...response.tasks,{...accepted,id:accepted.id+'-duplicate'}]};
   // Isolate a corrupted POST response; keep the original durable command for an idempotent retry.
   const pendingTask={...accepted,id:'ci-response-integrity',itemId:'ci-distinct-item',revision:3,status:'completed',active:true,acceptedAt:null,accrual:null};
   const initial={tasks:[accepted,pendingTask],canReleaseProduction:false};
   const validReply={...pendingTask,revision:4,status:'accepted',acceptedAt:accepted.acceptedAt,accrual:accepted.accrual};
   const db=await new Promise((resolve,reject)=>{
    const q=indexedDB.open('synthetic-post-integrity-ci',1);
    q.onupgradeneeded=()=>q.result.createObjectStore('meta',{keyPath:'key'});
    q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);
   });
   let invalid=true,postIds=[],rejectedPost=false,postIntegrity=false;
   try{
    const request=async(path,options)=>{
     if(path==='/me')return {user:actor};
     if(path==='/production-assignees-v2')return {assignees:[]};
     if(options.method==='GET')return initial;
     const cmd=JSON.parse(options.body);postIds.push(cmd.requestId);
     return {appliedRevision:4,replayed:!invalid,task:invalid?{...validReply,itemId:accepted.itemId}:validReply};
    };
    const store=createProductionSyncStore(db,actor,{isActive:()=>true,request});
    await store.refresh();await store.enqueue(pendingTask.id,'accept');
    try{await store.flush()}catch{rejectedPost=true}
    const retained=await store.load();
    invalid=false;
    const retried=await store.flush();
    postIntegrity=rejectedPost&&retained.pendingCount===1&&retained.tasks.find(t=>t.id===pendingTask.id)?.status==='completed'&&retained.orderAccruals[0].acceptedCount===1&&retried.pendingCount===0&&retried.orderAccruals[0].acceptedCount===2&&postIds.length===2&&postIds[0]===postIds[1];
   }finally{db.close()}
   const invalidDateRejected=['2026-02-30 12:00:00.000000','2026-12-01 25:00:00.000000','not-a-date'].every(acceptedAt=>{
    const invalid={...response,tasks:response.tasks.map(t=>t.id===accepted.id?{...t,acceptedAt}:t)};
    let monthlyRejected=false;try{productionMonthlyAccruals(invalid,actor)}catch{monthlyRejected=true}
    return rejects(invalid,actor)&&monthlyRejected;
   });
   const pilot=response.tasks.find(t=>t.orderId==='approved-order'&&t.accrual?.amountKop!==null&&t.accrual);
   const {projectReleasedOrderEconomics,economicsConfigurationKey}=await import('/surveyor-app/v2-economics.js');
   const {readBasket}=await import('/surveyor-app/v2-basket.js');
   // This is the existing disposable DB's approved-order fixture, not a live contract.
   const items=readBasket([{id:'item-1',kind:'frames',draft:{paint:true}}]);
   const scope={orderId:'approved-order',configurationRevision:2,contractRevision:1,items,operations:[{itemId:'item-1',operation:'fabrication',eligibleRole:'welder',drawingRevision:'synthetic-drawing-2'},{itemId:'item-1',operation:'painting',eligibleRole:'painter',drawingRevision:'synthetic-drawing-2'}]};
   const {items:ignoredItems,operations:ignoredOps,...identity}=scope;
   const actual={revenue:300000,costs:{processing:0,overhead:10000,delivery:0,other:0},sourceRevision:'synthetic-other-costs-v1'};
   const sourceRecord={id:'item-1',kind:'frames',configurationKey:economicsConfigurationKey(items[0]),actual};
   const allocation={...identity,eventId:'synthetic-consume-1',itemId:'item-1',batchId:'synthetic-batch',materialId:'synthetic-tube',offset:0,quantity:4};
   const batch={batchId:'synthetic-batch',materialId:'synthetic-tube',receivedQuantity:10,receivedCostKop:250000};
   const materialConsumption={...identity,sourceRevision:'synthetic-consumed-materials-v1',completeItemIds:['item-1'],batches:[batch],allocations:[allocation,{...allocation,eventId:'synthetic-other-consume',orderId:'synthetic-order',offset:4,quantity:2}]};
   const facts={...identity,records:[sourceRecord],materialConsumption};
   const joined=projectReleasedOrderEconomics(scope,response,facts,actor);
   const noFacts=projectReleasedOrderEconomics(scope,response,null,actor);
   const rejectsJoin=(s,r,f,a=actor)=>{try{projectReleasedOrderEconomics(s,r,f,a);return false}catch{return true}};
   // In-memory synthetic priced variant, not a change to the server's wage history.
   const rated={...response,tasks:response.tasks.map(t=>t.orderId===scope.orderId&&t.operation==='painting'?{...t,accrual:{...t.accrual,amountKop:6600,tariffRevision:'synthetic-rate-3',status:'accrued'}}:t)};
   const completed=projectReleasedOrderEconomics(scope,rated,facts,actor);
   const incomplete=projectReleasedOrderEconomics(scope,{...rated,tasks:rated.tasks.filter(t=>t.orderId!==scope.orderId||t.operation!=='painting')},facts,actor);
   const materialVariant=patch=>projectReleasedOrderEconomics(scope,rated,{...facts,materialConsumption:{...materialConsumption,...patch}},actor);
   const materialChecks=[materialVariant({completeItemIds:[]}),materialVariant({batches:[{...batch,receivedCostKop:null}]}),materialVariant({completeItemIds:[],allocations:[]}),materialVariant({allocations:[{...allocation,quantity:3}]})];
   const {approximateMaterialBalance}=await import('/surveyor-app/v2-stock-training.js');
   const approvedUsage={...scope,operations:scope.operations.map(op=>({...op,materialUsage:op.operation==='fabrication'?[{materialId:'synthetic-tube',quantity:4000}]:[]}))};
   const auto=projectReleasedOrderEconomics(approvedUsage,rated,null,actor);
   const waiting=projectReleasedOrderEconomics(approvedUsage,{...rated,tasks:rated.tasks.map(t=>t.id===pilot.id?{...t,status:'completed',acceptedAt:null,accrual:null}:t)},null,actor);
   const unknown=projectReleasedOrderEconomics(scope,rated,null,actor);
   const uncertain=projectReleasedOrderEconomics({...approvedUsage,operations:approvedUsage.operations.map(op=>op.operation==='fabrication'?{...op,materialUsage:[{materialId:'synthetic-tube',quantity:null}]}:op)},rated,null,actor);
   const closedWithoutUse=projectReleasedOrderEconomics(approvedUsage,rated,{...facts,materialConsumption:{...materialConsumption,allocations:[]}},actor);
   const otherSku=projectReleasedOrderEconomics(approvedUsage,rated,{...facts,materialConsumption:{...materialConsumption,batches:[{...batch,materialId:'other-tube'}],allocations:[{...allocation,materialId:'other-tube'}]}},actor);
   const matchedUse=projectReleasedOrderEconomics(approvedUsage,rated,facts,actor);
   const reconciliation={empty:closedWithoutUse.consumption[0],other:otherSku.consumption[0],matched:matchedUse.consumption[0],emptyResult:closedWithoutUse.calculation.actual.result,otherResult:otherSku.calculation.actual.result,matchedResult:matchedUse.calculation.actual.result};
   const events=[{id:'synthetic-count',materialId:'synthetic-tube',kind:'count',quantity:10000,reason:'synthetic count',at:'2020-01-01T00:00:00.000Z'},...auto.estimatedUsage.events];
   const balance=approximateMaterialBalance({materialId:'synthetic-tube',events,demand:null},actor);
   let repeatedDenied=false;try{approximateMaterialBalance({materialId:'synthetic-tube',events:[...events,...auto.estimatedUsage.events],demand:null},actor)}catch{repeatedDenied=true}
   const automaticUsage={auto:auto.estimatedUsage,waiting:waiting.estimatedUsage,unknown:unknown.estimatedUsage,uncertain:uncertain.estimatedUsage,balance,repeatedDenied,actualCost:auto.calculation.actual.cost,profit:auto.calculation.actual.result,replay:JSON.stringify(auto.estimatedUsage)===JSON.stringify(projectReleasedOrderEconomics(approvedUsage,rated,null,actor).estimatedUsage)};
   const materialRejects=[{allocations:[allocation,allocation]},{allocations:[allocation,{...allocation,eventId:'overlap',orderId:'another-order',offset:2}]},{allocations:[{...allocation,quantity:11}]},{configurationRevision:1},{allocations:[{...allocation,itemId:'foreign'}]}].map(p=>rejectsJoin(scope,rated,{...facts,materialConsumption:{...materialConsumption,...p}}));
   materialRejects.push(rejectsJoin(scope,rated,{...facts,records:[{...sourceRecord,actual:{...actual,costs:{...actual.costs,materials:250000}}}]}));
   const joinChecks=[rejectsJoin(scope,response,{...facts,orderId:'synthetic-order'}),rejectsJoin(scope,response,{...facts,configurationRevision:1}),rejectsJoin(scope,response,{...facts,contractRevision:2}),rejectsJoin(scope,response,{...facts,records:[{...sourceRecord,actual:{...actual,costs:{...actual.costs,wages:1}}}]}),rejectsJoin(scope,response,{...facts,records:[{...sourceRecord,configurationKey:'stale'}]}),rejectsJoin(scope,{...response,tasks:response.tasks.map(t=>t.id===pilot.id?{...t,itemId:'other-item'}:t)},facts),rejectsJoin(scope,response,facts,{id:'surveyor:71',role:'welder'}),rejectsJoin(scope,{...response,tasks:[...response.tasks,{...pilot,id:'ci-duplicate-operation'}]},facts)];
   const historical={...pilot,id:'synthetic-previous-approved',configurationRevision:1,active:false};
   const versions=productionOrderAccruals({...response,tasks:[...response.tasks,historical]},actor).filter(g=>g.orderId==='approved-order');
   // Only the disposable CI data are copied into an explicitly training-only
   // account. Never import authenticated live tasks into a training ledger.
   const {newTrainingPayrollAccount,changeTrainingPayrollAccount,trainingPayrollAccountMonth,trainingPayrollAccountSettlement}=await import('/surveyor-app/v2-finance-training.js');
   const month='2026-11',owner={id:'training-owner',role:'owner'};
   const worker={...pilot,acceptedAt:'2026-11-20 09:00:00.000000'};
   const paint=response.tasks.find(t=>t.orderId==='approved-order'&&t.operation==='painting');
   const contractor=response.tasks.find(t=>t.operation==='installation'&&t.status==='accepted');
   const source=[worker,{...paint,acceptedAt:'2026-11-20 10:00:00.000000'},{...contractor,acceptedAt:'2026-11-21 10:00:00.000000'}];
   const synthetic={...response,tasks:source};
   const monthly=productionMonthlyAccruals(synthetic,actor);
   const install=(id,acceptedAt,unknown=false)=>({...contractor,id,itemId:id,acceptedAt,...(unknown?{accrual:{costGroup:'installation',amountKop:null,tariffRevision:null,status:'awaitingRate'}}:{})});
   const sunday=install('synthetic-week-sun','2026-11-29 18:59:59.999999');
   const monday=install('synthetic-week-mon','2026-11-29 19:00:00.000000');
   const unknownWeek=install('synthetic-week-unknown','2026-12-01 10:00:00.000000',true);
   const year=install('synthetic-week-year','2026-12-31 19:00:00.000000');
   const unfinished={...install('synthetic-week-wait','2026-12-01 10:00:00.000000'),status:'completed',acceptedAt:null,accrual:null};
   const installTasks=[sunday,monday,unknownWeek,year,unfinished];
   const weekly=productionWeeklyInstallationAccruals({...synthetic,tasks:[worker,...installTasks]},actor);
   const ownWeek=productionWeeklyInstallationAccruals({...synthetic,tasks:installTasks},{id:contractor.assigneeId,role:'contractor'});
   let duplicateWeekDenied=false,foreignWeekDenied=false;
   try{productionWeeklyInstallationAccruals({...synthetic,tasks:[sunday,{...sunday,id:'synthetic-week-duplicate'}]},actor)}catch{duplicateWeekDenied=true}
   try{productionWeeklyInstallationAccruals({...synthetic,tasks:[sunday]},{id:worker.assigneeId,role:worker.eligibleRole})}catch{foreignWeekDenied=true}
   const weekChecks={weekly,ownWeek,duplicateWeekDenied,foreignWeekDenied,replay:JSON.stringify(weekly)===JSON.stringify(productionWeeklyInstallationAccruals({...synthetic,tasks:[worker,...installTasks]},actor))};
   const own=productionMonthlyAccruals({...synthetic,tasks:[worker]},{id:worker.assigneeId,role:worker.eligibleRole});
   const boundary=[productionAcceptanceDate('2026-11-30 18:59:59.999999'),productionAcceptanceDate('2026-11-30 19:00:00.000000'),productionAcceptanceDate('2026-12-31 19:00:00.000000')];
   const snapshots=source.map(t=>({trainingOnly:true,instanceId:'ci-production-bridge',operationId:t.id,payeeId:t.operation==='installation'?'training-contractor':t.operation==='painting'?'training-painter':'training-welder',targetId:t.orderId,costGroup:t.accrual.costGroup,costTarget:'product',acceptedAt:t.acceptedAt.replace(' ','T').slice(0,23)+'Z',tariffRevision:t.accrual.tariffRevision,amountKop:t.accrual.amountKop}));
   let account=newTrainingPayrollAccount();
   const apply=(action,event)=>{account=changeTrainingPayrollAccount(account,{expectedRevision:account.revision,action,event},owner)};
   apply('accrue',snapshots);apply('accrue',snapshots);
   const w=snapshots[0],p=snapshots[1];
   apply('advanceCredit',{id:'ci-advance',month,payeeId:w.payeeId,paidAt:'2026-11-25T10:00:00.000Z',amountKop:10000});
   const afterAdvance=trainingPayrollAccountMonth(account,owner,month,'2026-11-25');
   const payment=(a,amountKop,id)=>({trainingOnly:true,id,instanceId:a.instanceId,operationId:a.operationId,payeeId:a.payeeId,paidAt:'2026-12-10T10:00:00.000Z',amountKop});
   let unknownDenied=false,overpayDenied=false;
   try{apply('operationPayment',payment(p,1,'ci-unknown'))}catch{unknownDenied=true}
   try{apply('operationPayment',payment(w,13401,'ci-overpay'))}catch{overpayDenied=true}
   apply('operationPayment',payment(w,13400,'ci-balance'));
   const final=trainingPayrollAccountMonth(account,owner,month,'2026-12-10');
   const settlement=trainingPayrollAccountSettlement(account,owner).summary;
   const weekView=()=>trainingPayrollAccountSettlement(account,owner);
   const beforeInstallPay=weekView();
   const c=snapshots[2];
   apply('operationPayment',payment(c,20000,'ci-install-part'));
   const partInstallPay=weekView();
   apply('operationPayment',payment(c,25600,'ci-install-final'));
   const finalInstallPay=weekView();
   let extraInstallDenied=false;try{apply('operationPayment',payment(c,1,'ci-install-extra'))}catch{extraInstallDenied=true}
   const installPayments={views:[beforeInstallPay,partInstallPay,finalInstallPay].map(v=>({cost:v.summary.knownInstallationKop,week:v.groups.find(g=>g.costGroup==='installation').weeks[0]})),extraInstallDenied};
   return {groups,versions,monthly,own,weekChecks,boundary,afterAdvance,final,settlement,installPayments,unknownDenied,overpayDenied,invalidDateRejected,postIntegrity,joined,noFacts,completed,incomplete,joinChecks,materialChecks,materialRejects,automaticUsage,reconciliation,duplicate:rejects(duplicate,actor),staff:rejects(response,{id:'surveyor:71',role:'welder'})};
  },ownerSnapshot);
  const pilot=projection.groups.find(g=>g.orderId==='approved-order');
  eq([pilot.knownAccruedKop,pilot.acceptedCount,pilot.unknownCount,pilot.unacceptedCount,pilot.acceptedAccruedKop,pilot.paidKop,pilot.actualCostKop,pilot.profitKop,pilot.canPostPayment],[23400,2,1,0,null,null,null,null,false],'pilot accounting source: no invented rate, payment or profit');
  eq([projection.joined.orderId,projection.joined.configurationRevision,projection.joined.contractRevision],['approved-order',2,1],'same order and approved versions in economics');
  eq([projection.joined.production[0].itemId,projection.joined.production[0].knownWagesKop,projection.joined.production[0].materialCostKop,projection.joined.calculation.actual.result],['item-1',23400,100000,null],'accepted work plus consumed material, unknown painter rate blocks profit');
  eq([projection.noFacts.production[0].materialCostKop,projection.noFacts.calculation.actual.result],[null,null],'no purchase or consumption is invented');
  eq([projection.completed.calculation.actual.cost,projection.completed.calculation.actual.result,projection.completed.canPost,projection.completed.canReleaseProduction],[140000,160000,false,false],'synthetic complete source joins existing calculation without double cost');
  eq(projection.incomplete.calculation.actual.result,null,'missing task blocks profit');
  eq(projection.materialChecks.map(x=>[x.consumption[0].knownCostKop,x.consumption[0].costKop,x.calculation.actual.result]),[[100000,null,null],[null,null,null],[null,null,null],[75000,75000,185000]],'partial, unknown price, unused lot, reduced net consumption');
  check(projection.materialRejects.every(Boolean),'reject duplicate or overlapping consumption even across orders, overdraw, stale source, unknown item and manual duplicate cost');
  const autoUsage=projection.automaticUsage;
  eq([autoUsage.auto.complete,autoUsage.auto.events.length,autoUsage.auto.events[0].quantity,autoUsage.balance.estimatedBalance,autoUsage.waiting.events.length],[true,1,4000,6000,0],'accepted operation consumes approved quantity once in existing balance projection');
  eq([autoUsage.unknown.complete,autoUsage.unknown.missing.length,autoUsage.uncertain.complete,autoUsage.uncertain.events[0].quantity,autoUsage.actualCost,autoUsage.profit],[false,2,false,null,null,null],'missing norms stay unknown; estimated consumption never implies actual cost');
  check(autoUsage.replay&&autoUsage.repeatedDenied,'automatic consumption deterministic replay and duplicate detection');
  const reconciled=projection.reconciliation;
  eq([reconciled.empty.complete,reconciled.empty.costKop,reconciled.empty.missingExpectedMaterialIds,reconciled.emptyResult],[false,null,['synthetic-tube'],null],'declared closure without allocation of expected material cannot create zero cost');
  eq([reconciled.other.complete,reconciled.other.knownCostKop,reconciled.other.costKop,reconciled.other.missingExpectedMaterialIds,reconciled.otherResult],[false,100000,null,['synthetic-tube'],null],'other SKU remains a known partial cost, not verified closure');
  eq([reconciled.matched.complete,reconciled.matched.costKop,reconciled.matchedResult],[true,100000,160000],'matching confirmed allocation preserves actual quantity and price, not the estimate');
  check(projection.joinChecks.every(Boolean),'reject foreign order, stale revision, duplicate operation, manual wages and employee access');
  const previous=projection.groups.find(g=>g.orderId==='synthetic-order');
  eq([previous.wages.knownKop,previous.installation.knownKop,previous.knownAccruedKop,previous.unknownCount],[12300,45600,57900,1],'contractor and wages kept separate');
  check(projection.duplicate&&projection.staff,'duplicate operation and employee finance projection denied');
  check(projection.invalidDateRejected,'invalid acceptance dates denied in both order and monthly accrual projections');
  check(projection.postIntegrity,'malformed POST snapshot keeps durable command and confirmed accruals until valid idempotent reply');
  eq(projection.versions.map(g=>[g.configurationRevision,g.activeCount,g.knownAccruedKop,g.acceptedAccruedKop]).sort((a,b)=>a[0]-b[0]),[[1,0,23400,23400],[2,2,23400,null]],'historical accepted accrual remains in separate revision');
  const monthRows=projection.monthly[0].payees;
  eq(projection.monthly[0].month,'2026-11','accepted work grouped by enterprise business month');
  eq(projection.boundary,['2026-11-30','2026-12-01','2027-01-01'],'UTC acceptance near local month and year boundaries');
  eq(monthRows.filter(g=>g.costGroup==='wages').map(g=>[g.advanceDate,g.finalDate]),[['2026-11-25','2026-12-10'],['2026-11-25','2026-12-10']],'one wage calendar');
  eq(monthRows.find(g=>g.costGroup==='installation').finalDate,null,'contractor excluded from wage calendar');
  eq(projection.own[0].payees.length,1,'personal month contains only assigned employee');
  const weeks=projection.weekChecks;
  eq(weeks.weekly.map(w=>[w.weekStart,w.weekEnd,w.payees[0].acceptedCount,w.payees[0].unknownCount,w.payees[0].knownAccruedKop,w.payees[0].totalAccruedKop]),[['2026-12-28','2027-01-03',1,0,45600,45600],['2026-11-30','2026-12-06',2,1,45600,null],['2026-11-23','2026-11-29',1,0,45600,45600]],'installation accruals grouped by business weeks across month and year boundaries');
  eq(weeks.ownWeek,weeks.weekly,'contractor sees only own accepted installation');
  check(weeks.weekly.every(w=>w.payees.every(g=>g.costGroup==='installation'&&g.advanceDate===null&&g.finalDate===null&&g.paidKop===null&&g.remainingKop===null&&!g.canPostPayment)),'weekly accruals are not payments or due dates');
  check(weeks.duplicateWeekDenied&&weeks.foreignWeekDenied&&weeks.replay,'weekly projection denies duplicates and foreign access; deterministic replay');
  eq(projection.own[0].payees[0].paidKop,null,'unconnected payments are unknown');
  const advance=projection.afterAdvance.payees.find(x=>x.payeeId==='training-welder');
  eq([advance.knownAccruedKop,advance.remainingKop],[23400,13400],'synthetic accepted work minus advance');
  const final=projection.final.payees.find(x=>x.payeeId==='training-welder');
  eq([final.knownAccruedKop,final.remainingKop],[23400,0],'synthetic settlement without changing accrual');
  eq(projection.settlement.knownProductWagesKop,23400,'payment does not repeat production cost');
  eq(projection.settlement.knownInstallationKop,45600,'separate installation cost');
  eq(projection.installPayments.views.map(v=>[v.cost,v.week.weekStart,v.week.weekEnd,v.week.totalAccruedKop,v.week.paidKop,v.week.totalRemainingKop]),[[45600,'2026-11-16','2026-11-22',45600,0,45600],[45600,'2026-11-16','2026-11-22',45600,20000,25600],[45600,'2026-11-16','2026-11-22',45600,45600,0]],'weekly installation settlement uses original accepted work and later payments without changing cost');
  check(projection.installPayments.extraInstallDenied,'weekly payment cannot exceed existing accepted operation balance');
  check(projection.unknownDenied&&projection.overpayDenied,'unknown rate and excess payment denied');
  await painterPage.getByRole('button',{name:'Обновить',exact:true}).click();
  await expect(paintTask).toHaveCount(0);
  await expect(painterPage.locator('[data-order-accrual]')).toHaveCount(0);
  await painterPage.getByText(/^Мои начисления · /).click();
  await expect(painterPage.locator('[data-personal-confirmed-accrual="'+paint.id+'"]')).toHaveText('Ожидает расценки');
  await expect(painterPage.locator('[data-personal-confirmed-accrual="'+fab.id+'"]')).toHaveCount(0);
  const personalMonth=painterPage.locator('[data-accrual-month]').first();
  await personalMonth.locator('summary').click();
  await expect(personalMonth).toContainText('Без расценки:');
  await expect(personalMonth).toContainText('Выплачено и остаток: не подтверждены');
  await expect(painterPage.locator('[data-monthly-payee="'+workerId+'"]')).toHaveCount(0);
  await painterContext.close();
  await ownerPage.close();
 }finally{await encryptedBrowser.close()}
 eq((await release(owner,'approved-order')).taskIds,issued.taskIds,'release retry after acceptance keeps same tasks');
 eq((await tasks(owner)).tasks.filter(x=>x.orderId==='approved-order').length,2,'no duplicate tasks');
 eq((await tasks(owner)).tasks.find(x=>x.id===fab.id).revision,4,'retry does not reset acceptance');
 const workerNumericId=Number(workerId.split(':')[1]);
 await request('surveyor/users/'+workerNumericId+'/toggle',owner,{});
 noDisclosure(await request('surveyor/production-tasks-v2',workerToken,undefined,401),'deactivation revokes worker session');
 noDisclosure(await request('surveyor/production-tasks-v2',scopedWorker,undefined,401),'deactivation revokes scoped worker session');
 check(!(await request('surveyor/production-assignees-v2',owner,undefined)).assignees.some(r=>r.id===workerId),'disabled staff absent from assignment directory');
 // Existing disposable server: contractor sheathing is accepted once, not payroll.
 const serviceRelease=await release(owner,'approved-sheathing');
 const serviceIdTask=serviceRelease.taskIds[0],sheatherId=(await request('surveyor/me',sheatherToken)).user.id;
 await action(owner,serviceIdTask,0,'assign','sheet-service-assign',{assigneeId:sheatherId,dueDate:null});
 await action(sheatherToken,serviceIdTask,1,'start','sheet-service-start');
 const serviceDone=await action(sheatherToken,serviceIdTask,2,'complete','sheet-service-complete');
 eq(serviceDone.task.accrual,null,'no contractor accrual before acceptance');
 const serviceAccepted=await action(owner,serviceIdTask,3,'accept','sheet-service-accept');
 eq(serviceAccepted.task.accrual,{costGroup:'processing',amountKop:7200,tariffRevision:'synthetic-service-v1',status:'accrued'},'accepted contractor sheathing is processing');
 eq((await action(owner,serviceIdTask,3,'accept','sheet-service-accept')).replayed,true,'idempotent service acceptance');
 eq((await tasks(sheatherToken)).tasks.map(t=>t.id),[serviceIdTask],'contractor sees only own task');
 const serviceBrowser=await chromium.launch();
 try{const p=await serviceBrowser.newPage();await p.goto(origin+'/surveyor-app/__kd-ci-production-workspace.html');
  const serviceProjection=await p.evaluate(async response=>{
   const {productionOrderAccruals,productionMonthlyAccruals}=await import('/surveyor-app/v2-production-sync.js');
   const {projectReleasedOrderEconomics,economicsConfigurationKey}=await import('/surveyor-app/v2-economics.js');
   const {readBasket}=await import('/surveyor-app/v2-basket.js');
   const actor={id:'admin:1',role:'owner'},tasks=response.tasks.filter(t=>t.orderId==='approved-sheathing'),own={...response,tasks};
   const t=tasks[0],items=readBasket([{id:t.itemId,kind:'frames',draft:{}}]);
   const scope={orderId:t.orderId,configurationRevision:t.configurationRevision,contractRevision:t.contractRevision,items,operations:[{itemId:t.itemId,operation:t.operation,eligibleRole:t.eligibleRole,drawingRevision:t.drawingRevision}]};
   const {items:unusedItems,operations:unusedOps,...identity}=scope;
   const record={id:t.itemId,kind:'frames',configurationKey:economicsConfigurationKey(items[0]),actual:{revenue:50000,costs:{overhead:1000,delivery:0,other:0},sourceRevision:'synthetic-service-material-v1'}};
   const materialConsumption={...identity,sourceRevision:'synthetic-service-material-v1',completeItemIds:[t.itemId],batches:[{batchId:'service-batch',materialId:'service-material',receivedQuantity:2,receivedCostKop:20000}],allocations:[{...identity,eventId:'service-use',batchId:'service-batch',materialId:'service-material',itemId:t.itemId,offset:0,quantity:1}]};
   const facts={...identity,records:[record],materialConsumption},projection=projectReleasedOrderEconomics(scope,response,facts,actor);
   let duplicateDenied=false;try{projectReleasedOrderEconomics(scope,response,{...facts,records:[{...record,actual:{...record.actual,costs:{...record.actual.costs,processing:7200}}}]},actor)}catch{duplicateDenied=true}
   return {group:productionOrderAccruals(own,actor)[0],month:productionMonthlyAccruals(own,{id:t.assigneeId,role:'sheather'})[0].payees[0],projection,duplicateDenied};
  },await tasks(owner));
  eq([serviceProjection.group.wages.knownKop,serviceProjection.group.processing.knownKop,serviceProjection.month.advanceDate,serviceProjection.month.finalDate],[0,7200,null,null],'service is not payroll and has no wage dates');
  eq([serviceProjection.projection.calculation.actual.cost,serviceProjection.projection.calculation.actual.result,serviceProjection.duplicateDenied],[18200,31800,true],'service counted once in same order economics');
 }finally{await serviceBrowser.close()}
 // A real logical backup/restore rehearsal on the existing disposable CI
 // MySQL service, never on a remote database or the original schema.
 const expectedTasks=(await tasks(owner)).tasks;
 const expectedFirst=(await sync(first)).pull;
 const expectedPainter=(await tasks(painterToken)).tasks;
 await stopServer();
 // Find the ONE existing GitHub Actions service with the exact fixture
 // image, loopback port and synthetic credentials. Refuse all other hosts.
 const serviceIds=execFileSync('docker',['ps','--filter','ancestor=mysql:8.0','--format','{{.ID}}'],{encoding:'utf8',timeout:10000}).trim().split(/\s+/).filter(Boolean);
 const services=serviceIds.filter(id=>/^[a-f0-9]{12,64}$/.test(id)).map(id=>JSON.parse(execFileSync('docker',['inspect',id],{encoding:'utf8',timeout:10000}))[0]).filter(c=>{
  const e=c.Config?.Env??[],p=c.NetworkSettings?.Ports?.['3306/tcp'];
  return c.Config?.Image==='mysql:8.0'&&c.State?.Running===true&&Array.isArray(p)&&p.length===1&&p[0].HostIp==='127.0.0.1'&&p[0].HostPort==='33079'&&['MYSQL_DATABASE=kd_ci_synthetic','MYSQL_USER=kd_ci_only','MYSQL_PASSWORD=kd-ci-disposable-only','MYSQL_ROOT_PASSWORD=kd-ci-disposable-root-only','GITHUB_ACTIONS=true','CI=true'].every(v=>e.includes(v));
 });
 eq(services.length,1,'backup service must be exactly the disposable CI fixture');
 const serviceId=services[0].Id;
 function mysqlFixture(user,secret,program,args,input){
  try{return execFileSync('docker',['exec','-i','-e','MYSQL_PWD='+secret,serviceId,program,'--user='+user,...args],{input,stdio:['pipe','pipe','pipe'],timeout:60000,maxBuffer:16*1024*1024})}
  catch{throw Error('Isolated backup/restore command failed: '+program)}
 }
 const rootQuery=sql=>mysqlFixture('root','kd-ci-disposable-root-only','mysql',['--batch','--skip-column-names','--execute='+sql]);
 const sourceName='kd_ci_synthetic',restoreName='kd_ci_restored',restoreUser='kd_ci_restore_only',restorePassword='kd-ci-restore-disposable-only';
 const dump=(name,user,secret)=>mysqlFixture(user,secret,'mysqldump',['--single-transaction','--no-tablespaces','--set-gtid-purged=OFF','--skip-lock-tables','--skip-add-locks','--skip-add-drop-table','--skip-comments','--skip-dump-date','--order-by-primary',name]);
 const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
 // mysqldump embeds the selected database name in its informational header.
 // Normalize only that header field; table DDL and every data row stay exact.
 const canonicalDump=(bytes,name)=>Buffer.from(bytes.toString('utf8').replaceAll('Database: '+name,'Database: <schema>').replace(/ CHARACTER SET ([A-Za-z0-9_]+) COLLATE ([A-Za-z0-9_]+)/g,' COLLATE $2'));
 const backup=dump(sourceName,'kd_ci_only','kd-ci-disposable-only');
 check(backup.length>1000,'nonempty logical backup');
 const backupFile=join(home,'synthetic-restore.sql');
 await writeFile(backupFile,backup,{mode:0o600,flag:'wx'});
 const savedBackup=await readFile(backupFile);
 const backupHash=sha256(canonicalDump(savedBackup,sourceName));
 eq(sha256(savedBackup),sha256(backup),'backup file SHA256 matches source bytes');
 // Fail on a preexisting destination. No DROP, no restore over source.
 rootQuery("CREATE DATABASE kd_ci_restored CHARACTER SET utf8mb4; CREATE USER 'kd_ci_restore_only'@'%' IDENTIFIED BY 'kd-ci-restore-disposable-only'; GRANT ALL PRIVILEGES ON kd_ci_restored.* TO 'kd_ci_restore_only'@'%'");
 mysqlFixture(restoreUser,restorePassword,'mysql',[restoreName],savedBackup);
 const restoredDump=dump(restoreName,restoreUser,restorePassword);
 const normalizedRestored=canonicalDump(restoredDump,restoreName);
 if(sha256(normalizedRestored)!==backupHash){
  const before=canonicalDump(savedBackup,sourceName).toString('utf8').split('\n');
  const after=normalizedRestored.toString('utf8').split('\n');
  const diff=[];
  for(let i=0;i<Math.max(before.length,after.length)&&diff.length<8;i++){
   if(before[i]===after[i])continue;
   const table=/INSERT INTO `([^`]+)`/.exec(before[i]??'')?.[1]??/INSERT INTO `([^`]+)`/.exec(after[i]??'')?.[1];
   const safeLine=line=>{
    if(!line)return '<blank>';
    const row=/INSERT INTO `([^`]+)`/.exec(line);
    if(row)return 'INSERT row in '+row[1];
    return line.slice(0,180);
   };
   diff.push(table?'Data rows differ in table '+table:'Line '+(i+1)+' source=['+safeLine(before[i])+'] restored=['+safeLine(after[i])+']');
  }
  console.error('Synthetic restore comparison diagnostics:',diff.join('; ')||'different dump bytes');
 }
 eq(sha256(normalizedRestored),backupHash,'restored schema and data match ordered logical backup');
 // Invalidate sessions in the restored copy before permitting fresh login.
 // The original schema is not changed. No dump or tokens are uploaded.
 mysqlFixture(restoreUser,restorePassword,'mysql',[restoreName,'--execute=DELETE FROM surveyor_sessions; DELETE FROM admin_sessions;']);
 const restoreHome=join(home,'restored');
 await mkdir(join(restoreHome,'.kuzdvor'),{recursive:true,mode:0o700});
 await writeFile(join(restoreHome,'.kuzdvor','config.php'),"<?php return ['db_host'=>'127.0.0.1','db_port'=>33079,'db_name'=>'kd_ci_restored','db_user'=>'kd_ci_restore_only','db_password'=>'kd-ci-restore-disposable-only','kd_v2_production_enabled'=>true,'kd_v2_release_enabled'=>true];\n",{mode:0o600,flag:'wx'});
 const restoreEnv={...env,HOME:restoreHome};
 const restoreProbe="require $argv[1].'/backend/bootstrap.php'; if(kd_db()->query('SELECT DATABASE()')->fetchColumn()!=='kd_ci_restored')throw new RuntimeException('Unexpected restore database');";
 execFileSync('php',['-r',restoreProbe,dist],{env:restoreEnv,stdio:['ignore','pipe','pipe'],timeout:10000});
 await startServer(restoreEnv);
 noDisclosure(await request('surveyor/me',owner,undefined,401),'restored sessions revoked');
 const restoredOwner=await login('owner'),restoredFirst=await login('first'),restoredPainter=await login('painter');
 const ordered=rows=>[...rows].sort((a,b)=>a.id.localeCompare(b.id));
 eq(ordered((await tasks(restoredOwner)).tasks),ordered(expectedTasks),'restored production tasks and accruals exactly preserved');
 eq(ordered((await tasks(restoredPainter)).tasks),ordered(expectedPainter),'restored personal task scope');
 const restoredFirstPull=(await sync(restoredFirst)).pull;
 eq(ordered(restoredFirstPull.clients),ordered(expectedFirst.clients),'restored client scope and records');
 eq(ordered(restoredFirstPull.surveys),ordered(expectedFirst.surveys),'restored surveys, configuration and revisions');
 noDisclosure(await request('surveyor/login',null,{username:'worker',password},401),'restored inactive worker cannot log in');
 eq((await release(restoredOwner,'approved-order')).taskIds,issued.taskIds,'restored release replay does not duplicate tasks');
 eq((await action(restoredOwner,'task-fab',8,'accept',acceptCommand.requestId)).replayed,true,'restored acceptance replay remains idempotent');
 eq(ordered((await tasks(restoredOwner)).tasks),ordered(expectedTasks),'replay after restore does not change accepted amounts or revisions');
 await stopServer();
 eq(sha256(canonicalDump(dump(sourceName,'kd_ci_only','kd-ci-disposable-only'),sourceName)),backupHash,'original synthetic database unchanged by restore rehearsal');
 console.log('Isolated MySQL backup/restore: exact logical backup SHA256, fresh scoped sessions, task history, accepted accruals, client scope and idempotent replay verified.');
 // Test a cold server with no feature flags, not a hot configuration
 // reload (which may be delayed by PHP opcode caching). Keep the same
 // disposable DB and existing session tokens to test the actual deny gates.
 await stopServer();
 const disabledHome=join(home,'disabled');
 await mkdir(join(disabledHome,'.kuzdvor'),{recursive:true,mode:0o700});
 await writeFile(join(disabledHome,'.kuzdvor','config.php'),"<?php return ['db_host'=>'127.0.0.1','db_port'=>33079,'db_name'=>'kd_ci_synthetic','db_user'=>'kd_ci_only','db_password'=>'kd-ci-disposable-only'];\n",{mode:0o600,flag:'wx'});
 const disabledEnv={...env,HOME:disabledHome};
 const configProbe=String.raw`require $argv[1].'/backend/bootstrap.php';$c=kd_config();if(array_key_exists('kd_v2_production_enabled',$c)||array_key_exists('kd_v2_release_enabled',$c)||$c['db_name']!=='kd_ci_synthetic')throw new RuntimeException('Unexpected disabled fixture configuration');`;
 execFileSync('php',['-r',configProbe,dist],{env:disabledEnv,stdio:['ignore','pipe','pipe'],timeout:10000});
 await startServer(disabledEnv);
 noDisclosure(await request('surveyor/production-tasks-v2',owner,undefined,503),'tasks disabled by default');
 noDisclosure(await request('surveyor/production-assignees-v2',owner,undefined,503),'directory disabled by default');
 noDisclosure(await release(owner,'approved-order',2,1,{},503),'release disabled by default');
 noDisclosure(await request('surveyor/me',painterToken,undefined,401),'production session disabled with feature');
 noDisclosure(await request('surveyor/login',null,{username:'painter',password},401),'production login disabled by default');
 noDisclosure(await request('surveyor/production-login-v2',null,{username:'owner',password},503),'scoped login disabled by default');
 noDisclosure(await request('surveyor/production-tasks-v2',scopedOwner,undefined,503),'scoped owner tasks disabled by default');
 console.log('Production release and real role login: '+checks+' assertions passed, trusted synthetic basis only.');
}catch(error){
 console.error('Isolated sync test failed. Local PHP log (synthetic only):',serverLog);
 throw error;
}finally{
 await stopServer();
 await rm(home,{recursive:true,force:true});
}
