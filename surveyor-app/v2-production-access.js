import {enrollProductionWorkspace,unlockProductionWorkspace} from './v2-production-transport.js';
import {mountPersonalProductionQueue} from './v2-production-ui.js';

const savedActorKey='kd-v2-production-device-account';
function deviceAccount(db,actor){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('meta',actor?'readwrite':'readonly');
  const meta=tx.objectStore('meta');
  // Keep only the selector for the encrypted record, never login or name.
  const request=actor?meta.put({key:savedActorKey,value:{id:actor.id,role:actor.role}}):meta.get(savedActorKey);
  tx.oncomplete=()=>resolve(actor??request.result?.value??null);
  tx.onabort=()=>reject(tx.error??Error('Хранилище недоступно'));
 });
}

// Host provides its isolated database and account-bound origin. This component
// has no entry point in the public preview or in the legacy login.
export async function mountProductionAccess(root,{db,confirmDiscard=()=>window.confirm(
 'Удалить неподтверждённые действия по этому заданию с устройства? Версия на сервере сохранится.'
)}){
 let actor=await deviceAccount(db),workspace=null,board=null,busy=false,closed=false;
 root.classList.add('kd-v2-sales','kd-v2-production-access');
 root.replaceChildren();
 const add=(parent,tag,label)=>{
  const node=document.createElement(tag);
  if(label)node.textContent=label;
  parent.append(node);return node;
 };
 const focus=node=>{node.tabIndex=-1;node.focus()};
 const heading=add(root,'h1','Цех');
 const status=add(root,'p');
 status.setAttribute('role','status');
 const access=add(root,'div');
 const tasks=add(root,'div');
 const button=(parent,label,action)=>{
  const node=add(parent,'button',label);
  node.className='kd-v2-action';node.type=action?'button':'submit';
  if(action)node.onclick=action;
  return node;
 };
 const online=()=>navigator.onLine;
 function updateControls(){
  const needsOnline=!online();
  for(const node of access.querySelectorAll('button,input'))node.disabled=busy||needsOnline&&node.dataset.requiresOnline!==undefined;
  const reconnect=access.querySelector('[data-reconnect]');
  if(reconnect&&workspace?.hasOnlineSession())reconnect.hidden=true;
  else if(reconnect)reconnect.hidden=false;
 }
 async function run(action){
  if(closed||busy)return;
  busy=true;status.textContent='';updateControls();
  try{await action()}catch(error){if(!closed)status.textContent=error.message||'Не удалось открыть кабинет'}
  finally{busy=false;if(!closed)updateControls()}
 }
 function form(parent,label,fields,submit,requiresOnline){
  const element=add(parent,'form');
  element.dataset.salesForm='';
  element.setAttribute('aria-label',label);
  const inputs=fields.map(([title,type,autocomplete,minLength,maxLength])=>{
   const field=add(element,'label',title);
   field.className='field';
   const input=add(field,'input');
   Object.assign(input,{type,autocomplete,minLength,maxLength,required:true});
   if(requiresOnline)input.dataset.requiresOnline='';
   return input;
  });
  const submitButton=button(element,label);
  submitButton.classList.add('primary');
  if(requiresOnline)submitButton.dataset.requiresOnline='';
  element.onsubmit=event=>{
   event.preventDefault();
   if(busy||requiresOnline&&!online())return;
   const values=inputs.map(input=>input.value);
   element.reset();
   void run(()=>submit(...values));
  };
 }
 const credentials=[['Логин','text','username',1,120],['Пароль','password','current-password',1,512]];
 const phrase=['Фраза для офлайн-доступа','password','off',12,256];
 function showAccess(){
  access.replaceChildren();
  if(actor)form(access,'Открыть офлайн',[phrase],async passphrase=>{
   await activate(await unlockProductionWorkspace(db,actor,passphrase));
  },false);
  const details=actor?add(access,'details'):access;
  if(actor)add(details,'summary','Войти онлайн');
  add(details,'p',actor?'Для сохранённого кабинета используйте прежнюю фразу.':'Задайте отдельную фразу от 12 символов для входа без интернета.');
  form(details,actor?'Открыть кабинет':'Войти онлайн',[...credentials,phrase],async(username,password,passphrase)=>{
   const candidate=await enrollProductionWorkspace(db,username,password,passphrase);
   try{actor=await deviceAccount(db,candidate.actor)}catch(error){await candidate.close();throw error}
   void navigator.storage?.persist?.().catch(()=>{});
   await activate(candidate);
  },true);
  updateControls();
 }
 function showBoard(initialView){
  board?.destroy();
  board=mountPersonalProductionQueue(tasks,{
   store:workspace.store,actor:workspace.actor,isActive:workspace.isActive,
   online:()=>online()&&workspace.hasOnlineSession(),confirmDiscard,onUpdate:updateControls,initialView
  });
 }
 async function activate(candidate){
  if(closed){await candidate.close();return}
  workspace=candidate;
  access.replaceChildren();
  const details=add(access,'details');
  details.dataset.reconnect='';
  add(details,'summary','Войти для синхронизации');
  form(details,'Подключить синхронизацию',credentials,async(username,password)=>{
   board.destroy();
   let snapshot;
   try{snapshot=await workspace.reconnect(username,password)}
   finally{if(!closed){details.open=!workspace.hasOnlineSession();showBoard(snapshot);if(!details.open)focus(heading)}}
  },true);
  button(access,'Выйти',()=>void run(async()=>{
   const current=workspace;
   workspace=null;board.destroy();access.replaceChildren();
   try{
    const result=await current.close({logout:true});
    status.textContent=result.revoked?'Вы вышли из кабинета.':'Локальный сеанс закрыт. Серверный выход не подтверждён.';
   }finally{if(!closed){showAccess();focus(heading)}}
  }));
  updateControls();showBoard(candidate.snapshot);focus(heading);
 }
 window.addEventListener('online',updateControls);
 window.addEventListener('offline',updateControls);
 showAccess();
 return {destroy(){
  closed=true;board?.destroy();root.replaceChildren();
  window.removeEventListener('online',updateControls);
  window.removeEventListener('offline',updateControls);
  return workspace?.close();
 }};
}
