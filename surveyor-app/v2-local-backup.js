const STORE_NAMES=['employees','clients','surveys','meta'];
const SECRET_META_KEYS=new Set(['serverToken','serverUser','persistentSession']);
const FORMAT='kd-surveyor-local-backup';
const ITERATIONS=600000;
const MAX_PLAINTEXT_BYTES=48*1024*1024;
const MAX_CIPHER_BYTES=52*1024*1024;
const MAX_FILE_CHARS=72*1024*1024;
const encoder=new TextEncoder();
const decoder=new TextDecoder('utf-8',{fatal:true});
const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
function assertJsonSafe(value,seen=new WeakSet()){
 if(value===null||typeof value==='string'||typeof value==='boolean')return;
 if(typeof value==='number'){if(Number.isFinite(value))return;throw Error('В данных есть неподдерживаемое число')}
 if(typeof value!=='object'||value instanceof Date||value instanceof ArrayBuffer||ArrayBuffer.isView(value)||(typeof Blob!=='undefined'&&value instanceof Blob))throw Error('В данных есть неподдерживаемый тип. Обратитесь к собственнику');
 if(seen.has(value))throw Error('В данных обнаружена циклическая ссылка');
 const array=Array.isArray(value),prototype=Object.getPrototypeOf(value);
 if(!array&&prototype!==Object.prototype&&prototype!==null)throw Error('В данных есть неподдерживаемый объект');
 seen.add(value);
 if(array){for(const item of value){if(item===undefined)throw Error('В массиве есть неподдерживаемое пустое значение');assertJsonSafe(item,seen)}}
 else{for(const item of Object.values(value))if(item!==undefined)assertJsonSafe(item,seen)}
 seen.delete(value);
}
function toBase64(value){
 let binary='';
 for(let i=0;i<value.length;i+=0x8000)binary+=String.fromCharCode(...value.subarray(i,i+0x8000));
 return btoa(binary);
}
function fromBase64(value,{length=null,max=MAX_CIPHER_BYTES}={}){
 if(typeof value!=='string'||value.length>Math.ceil(max/3)*4+8||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value))throw Error('Некорректный файл резервной копии');
 let binary;
 try{binary=atob(value)}catch{throw Error('Некорректный файл резервной копии')}
 if(binary.length>max||btoa(binary)!==value||length!==null&&binary.length!==length)throw Error('Некорректный файл резервной копии');
 const out=new Uint8Array(binary.length);
 for(let i=0;i<binary.length;i++)out[i]=binary.charCodeAt(i);
 return out;
}
function readSnapshot(db){
 return new Promise((resolve,reject)=>{
  let tx;
  try{tx=db.transaction(STORE_NAMES,'readonly')}catch(error){reject(error);return}
  const result=Object.create(null);let problem=null;
  for(const name of STORE_NAMES){
   const request=tx.objectStore(name).getAll();
   request.onsuccess=()=>{result[name]=request.result||[]};
   request.onerror=()=>{problem=request.error||Error('Не удалось прочитать локальные данные');try{tx.abort()}catch{}};
  }
  tx.oncomplete=()=>resolve(result);
  tx.onabort=()=>reject(problem||tx.error||Error('Локальное хранилище недоступно'));
  tx.onerror=()=>{problem=problem||tx.error};
 });
}
function validatePayload(payload,databaseName,databaseVersion){
 if(typeof databaseName!=='string'||!databaseName||!Number.isSafeInteger(databaseVersion)||databaseVersion<1||!exact(payload,['format','version','database','databaseVersion','exportedAt','stores'])||payload.format!==FORMAT||payload.version!==1||payload.database!==databaseName||payload.databaseVersion!==databaseVersion||
    typeof payload.exportedAt!=='string'||!Number.isFinite(Date.parse(payload.exportedAt))||new Date(payload.exportedAt).toISOString()!==payload.exportedAt||
    !exact(payload.stores,STORE_NAMES))throw Error('Некорректная структура резервной копии');
 const stores=payload.stores;
 const limits={employees:500,clients:50000,surveys:50000,meta:5000};
 for(const name of STORE_NAMES){
  const rows=stores[name],limit=limits[name];
  if(!Array.isArray(rows)||rows.length>limit)throw Error('Некорректный состав резервной копии');
  const seen=new Set();
  for(const row of rows){
   if(!plain(row))throw Error('Некорректная запись в резервной копии');
   const key=name==='meta'?row.key:row.id;
   if(name==='meta'){
    if(!exact(row,['key','value'])||typeof key!=='string'||!key.trim()||SECRET_META_KEYS.has(key))throw Error('Резервная копия содержит запрещённые данные сеанса');
   }else if(!(typeof key==='string'&&key.length>0&&key.length<=160||name==='employees'&&Number.isSafeInteger(key)&&key>0))throw Error('Некорректный идентификатор записи');
   const normalized=String(key);
   if(seen.has(normalized))throw Error('В резервной копии есть повторяющиеся записи');
   seen.add(normalized);
   if(name==='employees'&&(!['owner','surveyor'].includes(row.role)||typeof row.active!=='boolean'||row.login!==undefined&&typeof row.login!=='string'))throw Error('Некорректная учётная запись в резервной копии');
   assertJsonSafe(row);
  }
 }
 if(!stores.employees.some(row=>row.role==='owner'&&row.active===true))throw Error('В резервной копии нет активной учётной записи собственника');
 const logins=stores.employees.map(row=>String(row.login||'').trim().toLowerCase()).filter(Boolean);
 if(new Set(logins).size!==logins.length)throw Error('В резервной копии повторяются логины сотрудников');
 return stores;
}
function isPristine(snapshot){
 const demoEmployees=snapshot.employees.length===0||snapshot.employees.every(row=>row.previewOnly===true&&['emp_owner','emp_surveyor'].includes(String(row.id))&&['owner','surveyor'].includes(row.role));
 const defaultMeta=snapshot.meta.every(row=>row.key==='nextSurveyNumber'&&row.value===1);
 return snapshot.clients.length===0&&snapshot.surveys.length===0&&demoEmployees&&defaultMeta;
}
function replaceOnlyIfPristine(db,stores){
 return new Promise((resolve,reject)=>{
  let tx;
  try{tx=db.transaction(STORE_NAMES,'readwrite')}catch(error){reject(error);return}
  const current=Object.create(null);let remaining=STORE_NAMES.length,problem=null,writing=false;
  const abort=error=>{problem=error;try{tx.abort()}catch{}};
  for(const name of STORE_NAMES){
   const request=tx.objectStore(name).getAll();
   request.onsuccess=()=>{
    current[name]=request.result||[];
    remaining--;
    if(remaining!==0||writing)return;
    writing=true;
    if(!isPristine(current)){abort(Error('На устройстве уже есть данные. Восстановление не перезаписывает существующие записи')) ;return}
    try{
     for(const storeName of STORE_NAMES){
      const store=tx.objectStore(storeName);
      store.clear();
      for(const row of stores[storeName])store.put(row);
     }
     tx.objectStore('meta').put({key:'restoreOwnerRequired',value:true});
    }catch(error){abort(error)}
   };
   request.onerror=()=>abort(request.error||Error('Не удалось проверить локальное хранилище'));
  }
  tx.oncomplete=()=>resolve();
  tx.onabort=()=>reject(problem||tx.error||Error('Восстановление отменено. Данные не изменены'));
  tx.onerror=()=>{problem=problem||tx.error};
 });
}
async function derive(passphrase,salt){
 if(typeof passphrase!=='string'||passphrase.length<12||passphrase.length>256||!globalThis.crypto?.subtle)throw Error('Фраза резервной копии должна содержать от 12 до 256 символов');
 const raw=encoder.encode(passphrase);
 let material;
 try{material=await crypto.subtle.importKey('raw',raw,'PBKDF2',false,['deriveKey'])}
 finally{raw.fill(0);passphrase=''}
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:ITERATIONS},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
function backupAad(databaseName){return encoder.encode(FORMAT+'|1|'+databaseName)}
export async function createLocalBackup(db,actor,passphrase){
 if(actor?.role!=='owner'||!(typeof actor.id==='string'&&actor.id.length>0||Number.isSafeInteger(actor.id)))throw Error('Создать полную резервную копию может только собственник');
 const snapshot=await readSnapshot(db);
 if(!snapshot.employees.some(row=>String(row.id)===String(actor.id)&&row.role==='owner'&&row.active===true))throw Error('Учётная запись собственника не подтверждена в локальной базе');
 const stores={
  employees:snapshot.employees,
  clients:snapshot.clients,
  surveys:snapshot.surveys,
  meta:snapshot.meta.filter(row=>!SECRET_META_KEYS.has(row.key))
 };
 const payload={format:FORMAT,version:1,database:db.name,databaseVersion:db.version,exportedAt:new Date().toISOString(),stores};
 validatePayload(payload,db.name,db.version);
 const plaintext=encoder.encode(JSON.stringify(payload));
 if(plaintext.length>MAX_PLAINTEXT_BYTES){plaintext.fill(0);throw Error('Резервная копия слишком велика для безопасного экспорта')}
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 try{
  const key=await derive(passphrase,salt);
  const ciphertext=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:backupAad(db.name)},key,plaintext));
  if(ciphertext.length>MAX_CIPHER_BYTES)throw Error('Резервная копия превышает допустимый размер');
  return JSON.stringify({format:FORMAT,version:1,kdf:'PBKDF2-SHA-256',iterations:ITERATIONS,cipher:'AES-256-GCM',salt:toBase64(salt),iv:toBase64(iv),ciphertext:toBase64(ciphertext)});
 }finally{plaintext.fill(0)}
}
export async function restoreLocalBackup(db,raw,passphrase){
 if(typeof raw!=='string'||raw.length>MAX_FILE_CHARS)throw Error('Файл резервной копии слишком велик');
 let stores,plaintext;
 try{
  const envelope=JSON.parse(raw);
  if(!exact(envelope,['format','version','kdf','iterations','cipher','salt','iv','ciphertext'])||envelope.format!==FORMAT||envelope.version!==1||
     envelope.kdf!=='PBKDF2-SHA-256'||envelope.iterations!==ITERATIONS||envelope.cipher!=='AES-256-GCM')throw Error('Unsupported backup format');
  const salt=fromBase64(envelope.salt,{length:16,max:16}),iv=fromBase64(envelope.iv,{length:12,max:12}),ciphertext=fromBase64(envelope.ciphertext,{max:MAX_CIPHER_BYTES});
  if(ciphertext.length<16)throw Error('Short encrypted backup');
  const key=await derive(passphrase,salt);
  plaintext=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:backupAad(db.name)},key,ciphertext));
  if(plaintext.length>MAX_PLAINTEXT_BYTES)throw Error('Backup payload too large');
  stores=validatePayload(JSON.parse(decoder.decode(plaintext)),db.name,db.version);
 }catch{
  throw Error('Не удалось открыть резервную копию. Проверьте файл и фразу восстановления');
 }finally{plaintext?.fill(0)}
 await replaceOnlyIfPristine(db,stores);
 return Object.fromEntries(STORE_NAMES.map(name=>[name,stores[name].length+(name==='meta'&&!stores.meta.some(row=>row.key==='restoreOwnerRequired')?1:0)]));
}
export async function inspectLocalStorage({requestPersistent=false}={}){
 const storage=globalThis.navigator?.storage;
 if(!storage)return {supported:false,persistent:false,usage:null,quota:null,available:null,low:false};
 let persistent=false;
 try{persistent=await storage.persisted?.()===true}catch{}
 if(requestPersistent&&!persistent&&typeof storage.persist==='function'){
  try{persistent=await storage.persist()}catch{}
 }
 let usage=null,quota=null;
 try{
  const estimate=await storage.estimate?.();
  if(Number.isFinite(estimate?.usage))usage=estimate.usage;
  if(Number.isFinite(estimate?.quota))quota=estimate.quota;
 }catch{}
 const available=usage!==null&&quota!==null?Math.max(0,quota-usage):null;
 const low=available!==null&&(available<5*1024*1024||quota>0&&usage/quota>=0.9);
 return {supported:true,persistent,usage,quota,available,low};
}
