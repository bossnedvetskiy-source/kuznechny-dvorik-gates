// Unmounted account-bound transport for a separately provisioned origin.
// No shared legacy token, storage, cookies, alternate origin or arbitrary API.
const staffRoles=['welder','master','painter','sheather','contractor'];
const fail=(message,status)=>Object.assign(new Error(message),{status});
export function createProductionTransport(actor,token,isActive){
 const role=actor?.role,id=actor?.id;
 if(!(role==='owner'||staffRoles.includes(role))||
    !(typeof id==='string'&&(/^surveyor:[1-9]\d{0,9}$/.test(id)||role==='owner'&&/^admin:[1-9]\d{0,9}$/.test(id)))||
    typeof token!=='string'||!/^[A-Za-z0-9_-]{40,160}$/.test(token)||typeof isActive!=='function')
  throw fail('Требуется персональная авторизация',403);
 const origin=new URL(globalThis.location.origin);
 if(origin.protocol!=='https:'&&!(origin.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(origin.hostname)))
  throw fail('Нужен защищённый рабочий адрес',403);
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
  let response;
  try{
   response=await fetch(new URL('/api/surveyor'+path,origin),{
    method,headers:{authorization:'Bearer '+token,'content-type':'application/json'},
    ...(method==='POST'?{body}:{}),credentials:'omit',cache:'no-store',
    redirect:'error',mode:'same-origin',referrerPolicy:'no-referrer'
   });
  }catch(cause){active();throw Object.assign(new Error('Сервер недоступен'),{network:true,cause})}
  active();
  let data;
  try{data=await response.json()}catch{active();throw fail('Некорректный ответ сервера',response.ok?502:response.status)}
  active();
  if(!response.ok){
   if([401,403,503].includes(response.status))verified=false;
   throw fail(typeof data?.error==='string'?data.error:'Ошибка сервера',response.status);
  }
  if(identity){
   if(data?.user?.id!==id||data?.user?.role!==role)throw fail('Сеанс другого сотрудника',403);
   verified=true;
  }
  return data;
 };
}
