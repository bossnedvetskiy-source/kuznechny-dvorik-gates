import {normalizeSalesDraft,changeSalesDraft,visibleSalesDrafts} from './v2-sales-draft.js';
// Uses the existing local DB's meta keyspace to avoid an unrelated schema upgrade.
// No sync or production authorization. Only mount from an isolated DEV session.
const PREFIX='kd-v2-sales-draft:';
const key=id=>PREFIX+id;
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9:_-]{1,160}$/.test(v);
const editable=['clientId','surveyId','stage','source','description','nextContactDate','nextAction','lostReason'];
export function createLocalSalesStore(db,actor,isActive){
 if(!validId(actor?.id)||!['owner','surveyor'].includes(actor.role)||typeof isActive!=='function')throw Error('Заявки недоступны');
 const user={id:actor.id,role:actor.role};
 const check=()=>{if(!isActive())throw Error('Войдите повторно')};
 function run(names,mode,work){
  return new Promise((resolve,reject)=>{
   let tx,result,problem;
   try{check();tx=db.transaction(names,mode)}catch(e){reject(e);return}
   const fail=e=>{problem=e instanceof Error?e:Error('Не удалось сохранить заявку');try{tx.abort()}catch{}};
   const guard=fn=>()=>{try{check();fn()}catch(e){fail(e)}};
   const request=(req,fn)=>{req.onsuccess=guard(()=>fn(req.result));req.onerror=()=>{problem=req.error||Error('Ошибка локальной базы')}};
   tx.oncomplete=()=>{try{check();resolve(result)}catch(e){reject(e)}};
   tx.onabort=()=>reject(problem||tx.error||Error('Транзакция прервана'));
   tx.onerror=()=>{problem=problem||tx.error};
   try{work(tx,request,v=>{result=v})}catch(e){fail(e)}
  });
 }
 function list(){
  return run(['meta'],'readonly',(tx,request,done)=>{
   const range=IDBKeyRange.bound(PREFIX,PREFIX+'\uffff');
   request(tx.objectStore('meta').getAll(range),rows=>{
    const visible=visibleSalesDrafts(rows.map(r=>r.value),user);
    done(visible.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id)));
   });
  });
 }
 function save({id,expectedRevision,patch,now,fromSurveyId=null}){
  if(!validId(id)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||!patch||typeof patch!=='object'||Array.isArray(patch)||Object.keys(patch).some(k=>!editable.includes(k)))return Promise.reject(Error('Проверьте данные заявки'));
  if(fromSurveyId!==null&&(!validId(fromSurveyId)||expectedRevision!==0||patch.surveyId!==fromSurveyId))return Promise.reject(Error('Проверьте исходный замер'));
  return run(['meta','clients','surveys'],'readwrite',(tx,request,done)=>{
   const meta=tx.objectStore('meta');
   request(meta.get(key(id)),entry=>{
    let next;
    if(entry){
     if(entry.value?.id!==id)throw Error('Повреждённая запись заявки');
     next=changeSalesDraft(entry.value,patch,user,expectedRevision,now);
    }else{
     if(expectedRevision!==0)throw Error('Заявка не найдена. Обновите данные');
     next=normalizeSalesDraft({id,revision:1,createdBy:user.id,clientId:'',surveyId:'',stage:'new',source:'',description:'',nextContactDate:null,nextAction:'',lostReason:'',...patch,createdAt:now,updatedAt:now});
    }
    const write=()=>{check();const put=()=>request(meta.put({key:key(id),value:next}),()=>done(structuredClone(next)));
     if(fromSurveyId===null){put();return}
     request(meta.getAll(IDBKeyRange.bound(PREFIX,PREFIX+'\uffff')),rows=>{if(rows.some(r=>r.value?.surveyId===fromSurveyId&&r.value.id!==id))throw Error('Заявка по замеру уже существует. Закройте форму и откройте её снова.');put()});
    };
    const client=()=>{if(!next.clientId){write();return}request(tx.objectStore('clients').get(next.clientId),c=>{if(!c||c.id!==next.clientId)throw Error('Клиент не найден');write()})};
    if(!next.surveyId){client();return}
    request(tx.objectStore('surveys').get(next.surveyId),s=>{
     if(!s||s.id!==next.surveyId||s.archived||(s.configuration?.testOnly===true||s.configuration?.calculations?.some?.(c=>c?.type==='simpleSwing'&&c?.payload?.test===true))||user.role!=='owner'&&s.createdBy!==user.id)throw Error('Замер недоступен');
     if(fromSurveyId!==null&&(s.status!=='draft'||s.configuration?.basketDraft?.version!==1||!Array.isArray(s.configuration.basketDraft.items)||!s.configuration.basketDraft.items.length))throw Error('Черновик сметы недоступен');
     if((s.clientId||'')!==next.clientId)throw Error('Выберите клиента из связанного замера');
     client();
    });
   });
  });
 }
 return {list,save};
}
