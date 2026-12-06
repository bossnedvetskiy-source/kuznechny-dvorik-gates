// Keep the full suite definition in one place. Every discovered old-scope
// file belongs to exactly one group. Compare actual Playwright test identities,
// not just file counts, before accepting a complete run.
import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const all=readdirSync('tests').filter(f=>/^surveyor-.*\.spec\.js$/.test(f)||f==='dev-pwa.spec.js').sort().map(f=>'tests/'+f);
const groups={
 integration:all.filter(f=>f==='tests/surveyor-v2-home-integration.spec.js'),
 phone:all.filter(f=>f==='tests/surveyor-v2-phone.spec.js'),
 other:all.filter(f=>!['tests/surveyor-v2-home-integration.spec.js','tests/surveyor-v2-phone.spec.js'].includes(f))
};
const workers={integration:1,phone:1,other:2};
function assert(ok,msg){if(!ok)throw Error(msg)}
assert(all.length>0&&Object.values(groups).every(g=>g.length>0),'Empty regression scope');
const union=Object.values(groups).flat().sort();
assert(JSON.stringify(union)===JSON.stringify(all),'Browser file scope differs');
// Playwright positional file filters are regular expressions, not literal paths.
function fileFilter(file){return '(?:^|[/\\\\])'+file.split('/').map(part=>part.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&')).join('[/\\\\]')+'$'}
function invoke(files,extra,capture=false){
 const r=spawnSync('npx',['--no-install','playwright','test',...files.map(fileFilter),...extra],{encoding:'utf8',stdio:capture?['ignore','pipe','inherit']:'inherit',maxBuffer:32*1024*1024});
 if(r.error)throw r.error;
 if(r.status!==0)throw Error('Playwright exited '+(r.status??r.signal));
 return r.stdout;
}
function identities(files){
 const report=JSON.parse(invoke(files,['--list','--reporter=json'],true));
 assert(!(report.errors?.length),'Playwright listing has errors');
 const keys=[],allowed=new Set(files);
 function visit(s,parents=[]){
  const path=[...parents,s.title];
  for(const spec of s.specs??[]){
   for(const test of spec.tests??[]){
    const file=spec.file.replace(/\\/g,'/');
    const relative=file.startsWith('tests/')?file:'tests/'+file;
    assert(allowed.has(relative),'Unexpected file in listing: '+relative);
    // Source line/column can shift between Playwright's full and filtered JSON listings;
    // stable identity is file + suite path + title + project + repeat index.
    keys.push(JSON.stringify([relative,path,spec.title,test.projectName??'',test.repeatEachIndex??0]));
   }
  }
  for(const child of s.suites??[])visit(child,path);
 }
 for(const s of report.suites??[])visit(s);
 assert(keys.length>0,'No tests collected');
 assert(new Set(keys).size===keys.length,'Duplicate Playwright identity in listing');
 return keys.sort();
}
const [cmd,group]=process.argv.slice(2);
if(cmd==='verify'){
 const expected=identities(all),actual=[];
 for(const [name,files] of Object.entries(groups)){
  const keys=identities(files);
  actual.push(...keys);
  console.log(name+': '+files.length+' files, '+keys.length+' tests');
 }
 actual.sort();
 const expectedSet=new Set(expected),seen=new Set(),duplicates=[];
 for(const k of actual){if(seen.has(k))duplicates.push(k);seen.add(k)}
 const missing=expected.filter(k=>!seen.has(k)),unexpected=actual.filter(k=>!expectedSet.has(k));
 console.log('Full listing: '+expected.length+' tests; distributed: '+actual.length);
 if(missing.length||unexpected.length||duplicates.length){
  for(const [label,keys] of [['Missing',missing],['Unexpected',unexpected],['Duplicate',duplicates]])for(const key of keys.slice(0,20))console.error(label+': '+key);
 }
 assert(!missing.length&&!unexpected.length&&!duplicates.length&&JSON.stringify(expected)===JSON.stringify(actual),'Distributed Playwright scope differs from complete scope');
 console.log('Exact test identity coverage: '+actual.length+'/'+expected.length+' (no overlap or omissions)');
}else if(cmd==='run'){
 assert(Object.hasOwn(groups,group),'Unknown browser test group');
 invoke(groups[group],['--workers='+workers[group]]);
}else throw Error('Usage: kd-v2-ci-scope.mjs verify | run integration|phone|other');
