import {COST_GROUPS} from './v2-economics.js';
import {parseScenarioRub} from './v2-owner-economics.js';
const units=[['piece','шт.'],['metre','м'],['squareMetre','м²'],['hour','ч'],['job','работа'],['kilometre','км'],['kg','кг']];
const validDate=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||s<'1000-01-01')return false;const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s};
export function tariffEditorPayload(expectedRevision,effectiveDate,source,rows){
 if(!Number.isInteger(expectedRevision)||expectedRevision<0||expectedRevision>2147483646||!validDate(effectiveDate)||typeof source!=='string'||!source.trim()||new TextEncoder().encode(source.trim()).length>200||!Array.isArray(rows)||rows.length>500)throw Error('Проверьте дату, источник и состав ставок');
 const seen=new Set(),entries=[];
 for(const row of rows){
  const code=row.code.trim(),rateKop=parseScenarioRub(row.rate);
  if(!/^[a-zA-Z0-9_-]{1,80}$/.test(code)||seen.has(code)||!COST_GROUPS.some(g=>g.key===row.group)||!units.some(([key])=>key===row.unit)||rateKop===null||rateKop>100000000000)throw Error('Проверьте код, единицу и ставку: '+(code||'без кода'));
  seen.add(code);entries.push({code,group:row.group,unit:row.unit,rateKop});
 }
 return {expectedRevision,effectiveDate,source:source.trim(),entries};
}
// Local demo only: retains versions in the mounted workspace's memory.
// Does not write a browser cache, customer quote, real server or database.
export function createScenarioTariffStore(){
 let versions=[];
 return {
  latest(){return versions.length?structuredClone(versions.at(-1)):null},
  save(payload){
   const expected=versions.length?versions.at(-1).revision:0;
   if(payload.expectedRevision!==expected)throw Error('Справочник изменился. Обновите данные');
   const clean=tariffEditorPayload(expected,payload.effectiveDate,payload.source,payload.entries.map(e=>({code:e.code,group:e.group,unit:e.unit,rate:String(e.rateKop/100)})));
   const book={version:1,status:'draft',revision:expected+1,effectiveDate:clean.effectiveDate,source:clean.source,entries:clean.entries};
   versions.push(structuredClone(book));return structuredClone(book);
  }
 };
}
export function mountTariffEditor(root,{role,store}={}){
 root.replaceChildren();if(role!=='owner'||!store)return;
 const add=(p,t,s)=>{const e=document.createElement(t);if(s!==undefined)e.textContent=s;p.append(e);return e};
 const btn=(p,s,key,fn)=>{const b=add(p,'button',s);b.type='button';b.className='kd-v2-action';b.dataset[key]='';b.onclick=fn;return b};
 add(root,'h3','Справочник тарифов');
 add(root,'p','Демонстрационный режим: только черновые ставки в памяти до выхода из аккаунта или перезагрузки. Не вводите рабочие цены. Не влияет на сметы и коммерческие предложения.').className='kd-v2-note';
 const status=add(root,'p');status.dataset.tariffStatus='';status.setAttribute('role','status');
 let revision=0,rows=[];
 const field=(p,label,key,type='text')=>{const l=add(p,'label');add(l,'span',label);const input=add(l,'input');input.type=type;input.autocomplete='off';input.dataset.tariffField=key;return input};
 const date=field(root,'Дата действия','date','date'),source=field(root,'Источник / примечание','source');
 source.maxLength=200;
 const list=add(root,'div');list.dataset.tariffRows='';
 const select=(p,label,values,key)=>{const l=add(p,'label');add(l,'span',label);const s=add(l,'select');s.dataset.tariffField=key;for(const [v,t] of values){const o=add(s,'option',t);o.value=v}return s};
 function addRow(e={code:'',group:'materials',unit:'piece',rateKop:null}){
  if(rows.length>=500){status.textContent='Не более 500 ставок';return}
  const section=add(list,'section');section.className='kd-v2-card';section.dataset.tariffRow='';
  const code=field(section,'Код материала или работы','code');code.maxLength=80;code.value=e.code;
  const group=select(section,'Группа',COST_GROUPS.map(g=>[g.key,g.label]),'group');group.value=e.group;
  const unit=select(section,'Единица',units,'unit');unit.value=e.unit;
  const rate=field(section,'Ставка, ₽','rate');rate.inputMode='decimal';rate.value=e.rateKop===null?'':String(e.rateKop/100);
  const row={code,group,unit,rate};rows.push(row);
  btn(section,'Удалить строку','tariffRemove',()=>{rows=rows.filter(x=>x!==row);section.remove()});
 }
 function load(){const b=store.latest();revision=b?.revision??0;date.value=b?.effectiveDate??'';source.value=b?.source??'';rows=[];list.replaceChildren();for(const e of b?.entries??[])addRow(e);status.textContent=revision?'Черновая версия № '+revision:'Ставки ещё не заданы'}
 btn(root,'Добавить ставку','tariffAdd',()=>addRow());
 btn(root,'Сохранить черновую версию','tariffSave',()=>{try{const payload=tariffEditorPayload(revision,date.value,source.value,rows.map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,v.value]))));store.save(payload);load()}catch(e){status.textContent=e.message}});
 btn(root,'Восстановить последнюю версию','tariffReload',()=>{if(window.confirm('Отменить несохранённые изменения?'))load()});
 load();
}
