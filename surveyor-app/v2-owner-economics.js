import {calculateBasketEconomics,COST_GROUPS} from './v2-economics.js';
import {basketMaterialQuantities} from './v2-material-quantities.js';
import {basketLine} from './v2-basket.js';
import {PRODUCT_TYPES} from './v2-product-editor.js';
// Local owner-only what-if view. No storage, network or authorization claims.
export function parseScenarioRub(value){
 const s=String(value).trim().replace(',','.');
 if(!s)return null;
 if(!/^\d{1,13}(\.\d{1,2})?$/.test(s))throw Error('Введите неотрицательную сумму, до двух знаков после запятой');
 const [whole,fraction='']=s.split('.'),n=Number(whole)*100+Number(fraction.padEnd(2,'0'));
 if(!Number.isSafeInteger(n))throw Error('Сумма слишком велика');return n;
}
// Scenario convention: round each line to nearest kopeck, halves up.
// Only known purchase quantities in pieces or exact millimetre-resolution metres.
export function purchaseScenarioCost(material,rateKop){
 if(!material||material.referenceOnly||material.buy===null||!['шт.','м'].includes(material.unit)||!Number.isFinite(material.buy)||material.buy<0)return null;
 const factor=material.unit==='м'?1000:1,scaled=Math.round(material.buy*factor);
 if(!Number.isSafeInteger(scaled)||Math.abs(material.buy*factor-scaled)>1e-7)return null;
 if(rateKop===null)return null;
 if(!Number.isSafeInteger(rateKop)||rateKop<0)throw Error('Некорректная ставка');
 const den=BigInt(factor),result=(BigInt(scaled)*BigInt(rateKop)+den/2n)/den;
 if(result>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Сумма слишком велика');return Number(result);
}
const money=n=>n===null?'—':new Intl.NumberFormat('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n/100)+' ₽';
const qty=n=>n===null?'—':new Intl.NumberFormat('ru-RU',{maximumFractionDigits:3}).format(n);
export function mountOwnerEconomics(root,items,{role,onEdit}={}){
 root.replaceChildren();
 if(role!=='owner')return;
 const add=(parent,tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;parent.append(e);return e};
 const view=basketMaterialQuantities(items),records=new Map(),outputs=new Map();
 add(root,'h3','Экономика изделий · сценарий');
 add(root,'p','Ручные суммы для проверки вариантов, не утверждённые тарифы. Не записываются в заказ, браузерное хранилище или сервер. При выходе/изменении размеров суммы сбрасываются. Пусто — неизвестно; 0 — явно нет расхода.').className='kd-v2-note';
 const total=add(root,'div');total.dataset.economicsTotal='';total.className='kd-v2-card';
 const error=add(root,'p');error.setAttribute('role','status');error.dataset.economicsError='';
 function display(parent,period){
  parent.replaceChildren();
  for(const [key,label] of [['revenue','Выручка'],['cost','Себестоимость'],['result','Результат до налогов']]){
   const line=add(parent,'div');line.className='kd-product-row';add(line,'span',label);const value=add(line,'b',money(period[key]));value.dataset.economicsMetric=key;
  }
  const line=add(parent,'div');line.className='kd-product-row';add(line,'span','Маржа от выручки');const value=add(line,'b',period.marginPct===null?'—':qty(period.marginPct)+' %');value.dataset.economicsMetric='margin';
  if(!period.complete)add(parent,'small','Недостаточно данных для полного результата');
 }
 function update(){
  try{
   const rows=items.map(item=>{
    const fields=records.get(item.id),costs=Object.fromEntries(COST_GROUPS.map(g=>[g.key,parseScenarioRub(fields[g.key].value)]));
    return {id:item.id,kind:item.kind,planned:{revenue:parseScenarioRub(fields.revenue.value),costs,sourceRevision:'manual-scenario-v1'}};
   });
   const calc=calculateBasketEconomics(items,rows);display(total,calc.planned);
   for(const l of calc.lines)display(outputs.get(l.id),l.planned);error.textContent='';
  }catch(e){error.textContent=e.message;display(total,{revenue:null,cost:null,result:null,marginPct:null,complete:false});for(const out of outputs.values())display(out,{revenue:null,cost:null,result:null,marginPct:null,complete:false})}
 }
 for(const [i,item] of items.entries()){
  const section=add(root,'details');section.className='kd-v2-card';section.dataset.economicsItem=item.id;
  add(section,'summary',(i+1)+'. '+PRODUCT_TYPES.find(p=>p.id===item.kind).label);
  add(section,'p',basketLine(item.kind,item.draft).summary);
  if(onEdit){const b=add(section,'button','Изменить размеры');b.type='button';b.className='kd-v2-action';b.onclick=()=>onEdit(item.id)}
  const material=add(section,'details');add(material,'summary','Материалы · расход / закупка');
  const data=view.lines.find(l=>l.id===item.id);
  const rateFields=[];
  for(const m of data.rows){
   const line=add(material,'div');line.className='kd-product-row';add(line,'span',m.label);add(line,'b',qty(m.used)+' / '+qty(m.buy)+' '+m.unit);
   if(purchaseScenarioCost(m,0)===null)continue;
   const label=add(material,'label');add(label,'span','Сценарная ставка, ₽/'+m.unit);const input=add(label,'input');input.type='text';input.inputMode='decimal';input.autocomplete='off';input.placeholder='Не задана';input.dataset.materialScenarioRate=m.key;
   const result=add(material,'p','Сумма: —');result.dataset.materialScenarioCost=m.key;rateFields.push({m,input,result});
  }
  const subtotal=add(material,'p','Известная часть закупки: —');subtotal.dataset.materialScenarioSubtotal='';
  add(material,'small','Ставки временные. Справочные строки не тарифицируются. Сумма только введённых позиций, округление строки до копейки; не переносится автоматически в полную себестоимость.');
  function updateMaterial(){
   let sum=0,count=0,invalid=false;
   for(const {m,input,result} of rateFields){
    try{const value=purchaseScenarioCost(m,parseScenarioRub(input.value));result.textContent='Сумма: '+money(value);if(value!==null){sum+=value;count++}if(!Number.isSafeInteger(sum))invalid=true;input.removeAttribute('aria-invalid')}
    catch(e){invalid=true;result.textContent=e.message;input.setAttribute('aria-invalid','true')}
   }
   subtotal.textContent='Известная часть закупки: '+(invalid||!count?'—':money(sum))+' · '+count+'/'+rateFields.length+' позиций';
  }
  for(const {input} of rateFields)input.oninput=updateMaterial;
  updateMaterial();
  for(const issue of data.missing)add(material,'p',issue).className='kd-v2-note';
  const fields=Object.create(null);records.set(item.id,fields);
  const grid=add(section,'div');grid.className='kd-product-grid';
  for(const [key,label] of [['revenue','Выручка'],...COST_GROUPS.map(g=>[g.key,g.label])]){
   const l=add(grid,'label');add(l,'span',label+' · ₽');const input=add(l,'input');input.type='text';input.inputMode='decimal';input.autocomplete='off';input.placeholder='Не задано';input.dataset.economicsField=key;input.oninput=update;fields[key]=input;
  }
  const output=add(section,'div');output.dataset.economicsLineResult='';outputs.set(item.id,output);
 }
 update();
}
