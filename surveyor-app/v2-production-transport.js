// Unmounted account-bound transport for a separately provisioned origin.
// No shared legacy token, storage, cookies, alternate origin or arbitrary API.
import {createProductionSyncStore,openProductionVault} from './v2-production-sync.js';
const staffRoles=['welder','master','painter','sheather','contractor'];
const fail=(message,status)=>Object.assign(new Error(message),{status});
const scopedToken=token=>typeof token==='string'&&/^p2_[A-Za-z0-9_-]{64}$/.test(token);
function productionOrigin(){
 const origin=new URL(globalThis.location.origin);
 const loopback=['127.0.0.1','localhost','[::1]'].includes(origin.hostname);
 if((origin.protocol!=='https:'&&!(origin.protocol==='http:'&&loopback))||origin.hostname.endsWith('.github.io'))
  throw fail('Нужен защищённый рабочий адрес',403);
 return origin;
}
async function exchange(origin,path,method,body,token){
 let response;
 try{
  response=await fetch(new URL('/api/surveyor'+path,origin),{
   method,headers:{...(token?{authorization:'Bearer '+token}:{}),'content-type':'application/json'},
   ...(body!==undefined?{body}:{}),credentials:'omit',cache:'no-store',
   redirect:'error',mode:'same-origin',referrerPolicy:'no-referrer'
  });
 }catch(cause){throw Object.assign(new Error('Сервер недоступен'),{network:true,cause})}
 let data;
 try{data=await response.json()}catch{throw fail('Некорректный ответ сервера',response.ok?502:response.status)}
 if(!response.ok)throw fail(typeof data?.error==='string'?data.error:'Ошибка сервера',response.status);
 return data;
}
// Online bootstrap for a separately provisioned workspace. No persistent
// credentials or public/legacy fallback. Offline restart requires a separate
// protected device unlock, not a bypass of this function.
export async function openProductionSession(username,password){
 const origin=productionOrigin();
 if(typeof username!=='string'||!username.trim()||username.length>120||typeof password!=='string'||!password||password.length>512)
  throw fail('Введите логин и пароль',400);
 const data=await exchange(origin,'/production-login-v2','POST',JSON.stringify({username:username.trim(),password}));
 password='';
 const token=data?.token,user=data?.user;
 if(data?.ok!==true||!scopedToken(token)||typeof user?.name!=='string'||!user.name.trim())throw fail('Некорректный сеанс',403);
 const actor=Object.freeze({id:user.id,role:user.role,name:user.name});
 let active=true;
 const isActive=()=>active;
 try{
  const request=createProductionTransport(actor,token,isActive);
  const me=await request('/me',{method:'GET'});
  if(me?.user?.name!==actor.name)throw fail('Учётная запись изменилась',403);
  let closing;
  const close=()=>{
   if(closing)return closing;
   active=false; // immediately prevent further work, even without network
   closing=(async()=>{
    try{const reply=await exchange(origin,'/logout','POST','{}',token);return {revoked:reply?.ok===true}}
    catch(e){return {revoked:e?.status===401}}
   })();
   return closing;
  };
  return Object.freeze({actor,request,isActive,close});
 }catch(e){
  active=false;
  try{await exchange(origin,'/logout','POST','{}',token)}catch{}
  throw e;
 }
}
export function createProductionTransport(actor,token,isActive){
 const role=actor?.role,id=actor?.id;
 if(!(role==='owner'||staffRoles.includes(role))||
    !(typeof id==='string'&&(/^surveyor:[1-9]\d{0,9}$/.test(id)||role==='owner'&&/^admin:[1-9]\d{0,9}$/.test(id)))||
    !scopedToken(token)||typeof isActive!=='function')
  throw fail('Требуется персональная авторизация',403);
 const origin=productionOrigin();
 let verified=false;
 const active=()=>{if(!isActive())throw fail('Войдите повторно',401)};
 return async function request(path,options){
  active();
  const method=options?.method,body=options?.body;
  const identity=path==='/me'&&method==='GET';
  const tasks=path==='/production-tasks-v2'&&(method==='GET'||method==='POST');
  const assignees=role==='owner'&&path==='/production-assignees-v2'&&method==='GET';
  if((!identity&&!tasks&&!assignees)||Object.keys(options??{}).some(k=>!['method','body'].includes(k))||
    (method==='GET'&&body!==undefined)||(method==='POST'&&(typeof body!=='string'||body.length>65536)))
   throw fail('Маршрут недоступен',403);
  if(identity)verified=false;
  else if(!verified)throw fail('Подтвердите личность сотрудника',403);
  let data;
  try{data=await exchange(origin,path,method,body,token)}
  catch(e){active();if([401,403,503].includes(e?.status))verified=false;throw e}
  active();
  if(identity){
   if(data?.user?.id!==id||data?.user?.role!==role)throw fail('Сеанс другого сотрудника',403);
   verified=true;
  }
  return data;
 };
}

// The controller deliberately has no persistent bearer, password, or
// automatic account substitution. The local passphrase protects queue bytes;
// a server login is still necessary to transmit them after a cold restart.
async function productionWorkspace(db,actor,vault,session){
 const identity=Object.freeze({id:actor.id,role:actor.role});
 let active=true,exiting=false,onlineSession=session,authenticating=false;
 const isActive=()=>active;
 const check=()=>{if(!active||exiting)throw fail('Кабинет закрыт',401)};
 const request=async(path,options)=>{
  check();
  const current=onlineSession;
  if(!current?.isActive())throw fail('Войдите онлайн для синхронизации',428);
  try{
   const result=await current.request(path,options);check();return result;
  }catch(e){
   if([401,403,503].includes(e?.status)&&onlineSession===current){
    onlineSession=null;await current.close();
   }
   throw e;
  }
 };
 const store=createProductionSyncStore(db,identity,{isActive,request,vault});
 async function reconnect(username,password){
  check();
  if(authenticating)throw fail('Вход уже выполняется',409);
  authenticating=true;
  let candidate;
  try{
   candidate=await openProductionSession(username,password);
   check();
   if(candidate.actor.id!==identity.id||candidate.actor.role!==identity.role)
    throw fail('Войдите под той же учётной записью',403);
   const previous=onlineSession;onlineSession=candidate;candidate=null;
   if(previous)await previous.close();
   check();
   return await store.flush();
  }finally{authenticating=false;if(candidate)await candidate.close()}
 }
 let closing;
 function close({logout=false}={}){
  if(closing)return closing;
  exiting=true;
  closing=(async()=>{
   let localLocked=false;
   try{
    // Explicit logout revokes the locally cached lease but keeps pending
    // commands encrypted for the next legitimate online login.
    if(logout){await store.lock();localLocked=true}
   }finally{
    active=false;vault.close();
    const previous=onlineSession;onlineSession=null;
    const remote=previous?await previous.close():{revoked:false};
    if(logout&&!localLocked)throw fail('Не удалось подтвердить локальный выход. Требуется проверка',409);
    return {localLocked,revoked:remote.revoked};
   }
  })();
  return closing;
 }
 try{
  const snapshot=session?await store.flush():await store.load();
  return Object.freeze({actor:identity,store,isActive,hasOnlineSession:()=>active&&!!onlineSession?.isActive(),reconnect,close,snapshot});
 }catch(e){
  active=false;vault.close();if(session)await session.close();throw e;
 }
}
export async function enrollProductionWorkspace(db,username,password,passphrase){
 const session=await openProductionSession(username,password);
 let vault;
 try{
  vault=await openProductionVault(db,session.actor,passphrase,{initialize:true});
  return await productionWorkspace(db,session.actor,vault,session);
 }catch(e){vault?.close();await session.close();throw e}
}
export async function unlockProductionWorkspace(db,actor,passphrase){
 productionOrigin();
 const vault=await openProductionVault(db,actor,passphrase);
 return productionWorkspace(db,actor,vault,null);
}
