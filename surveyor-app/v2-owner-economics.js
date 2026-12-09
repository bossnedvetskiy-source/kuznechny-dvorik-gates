import {calculateBasketEconomics,COST_GROUPS,economicsConfigurationKey} from './v2-economics.js';
import {purchaseScenarioCost,scenarioTariffBook,applyScenarioTariffBook} from './v2-scenario-tariffs.js';
export {purchaseScenarioCost};
import {basketMaterialQuantities} from './v2-material-quantities.js';
import {wageScenario,priceScenario} from './v2-scenario-pricing.js';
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
const money=n=>n===null?'—':new Intl.NumberFormat('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n/100)+' ₽';
const qty=n=>n===null?'—':new Intl.NumberFormat('ru-RU',{maximumFractionDigits:3}).format(n);
export function mountOwnerEconomics(root,items,{role,onEdit,tariffBook=null}={}){
 root.replaceChildren();
 if(role!=='owner')return;
 const add=(parent,tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;parent.append(e);return e};
 const view=basketMaterialQuantities(items),records=new Map(),outputs=new Map(),scenarios=new Map();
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
    const s=scenarios.get(item.id);
    const excelOnly=item.kind==='artGates'&&!item.draft.forgedFrame;
    const wages=wageScenario(s.wages.map(w=>({unit:w.unit.value,quantity100:parseScenarioRub(w.qty.value),rateKop:parseScenarioRub(w.rate.value)})));
    s.wageOutput.textContent='Зарплата по работам: '+money(wages.totalKop);
    fields.wages.disabled=!excelOnly&&s.useWages.checked;if(!excelOnly&&s.useWages.checked)costs.wages=wages.totalKop;
    const values=Object.values(costs),sum=values.every(v=>v!==null)?values.reduce((a,b)=>a+b,0):null;
    const p=excelOnly?null:priceScenario(sum,parseScenarioRub(s.markup.value),parseScenarioRub(s.discount.value),s.rounding.value===''?null:Number(s.rounding.value));
    s.priceOutput.textContent=excelOnly?'Цена готового комплекта — только по Excel.':('До скидки: '+money(p.beforeDiscountKop)+' · После округления: '+money(p.priceKop));
    fields.revenue.disabled=!excelOnly&&s.usePrice.checked;
    return {id:item.id,kind:item.kind,configurationKey:economicsConfigurationKey(item),planned:{revenue:!excelOnly&&s.usePrice.checked?p.priceKop:parseScenarioRub(fields.revenue.value),costs,sourceRevision:'manual-scenario-v1'}};
   });
   const calc=calculateBasketEconomics(items,rows);display(total,calc.planned);
   for(const l of calc.lines)display(outputs.get(l.id),l.planned);error.textContent='';
  }catch(e){error.textContent=e.message;for(const s of scenarios.values()){s.wageOutput.textContent='Зарплата по работам: —';s.priceOutput.textContent='Сценарная цена: —'}display(total,{revenue:null,cost:null,result:null,marginPct:null,complete:false});for(const out of outputs.values())display(out,{revenue:null,cost:null,result:null,marginPct:null,complete:false})}
 }
 for(const [i,item] of items.entries()){
  const section=add(root,'details');section.className='kd-v2-card';section.dataset.economicsItem=item.id;
  add(section,'summary',(i+1)+'. '+PRODUCT_TYPES.find(p=>p.id===item.kind).label);
  add(section,'p',basketLine(item.kind,item.draft).summary);
  const excelOnly=item.kind==='artGates'&&!item.draft.forgedFrame;
  if(excelOnly){const note=add(section,'p','Продажная цена готовых кованых ворот — по утверждённому Excel. Введите её для сценария вручную; затраты не изменяют цену. Для утверждённого стандартного Арт.6 зашивку с крепежом учитывайте в сторонних услугах, не в зарплатах; другие комплектации требуют проверки.');note.className='kd-v2-note';note.dataset.excelPricePolicy='';}
  if(onEdit){const b=add(section,'button','Изменить размеры');b.type='button';b.className='kd-v2-action';b.onclick=()=>onEdit(item.id)}
  const material=add(section,'details');add(material,'summary','Материалы · расход / закупка');
  const data=view.lines.find(l=>l.id===item.id);
  const rateFields=[];
  // A row key is positional, not a material catalogue code. Require an explicit choice.
  const compatible=m=>tariffBook?.status==='draft'&&Number.isSafeInteger(tariffBook.revision)&&tariffBook.revision>0&&Array.isArray(tariffBook.entries)?tariffBook.entries.filter(e=>e.group==='materials'&&e.unit===({'м':'metre','шт.':'piece'})[m.unit]&&Number.isSafeInteger(e.rateKop)&&e.rateKop>=0):[];
  for(const m of data.rows){
   const line=add(material,'div');line.className='kd-product-row';add(line,'span',m.label);add(line,'b',qty(m.used)+' / '+qty(m.buy)+' '+m.unit);
   if(purchaseScenarioCost(m,0)===null)continue;
   const label=add(material,'label');add(label,'span','Сценарная ставка, ₽/'+m.unit);const input=add(label,'input');input.type='text';input.inputMode='decimal';input.autocomplete='off';input.placeholder='Не задана';input.dataset.materialScenarioRate=m.key;
   const choices=compatible(m);let picker=null;
   if(choices.length){
    const l=add(material,'label');add(l,'span','Черновая ставка · версия № '+tariffBook.revision);
    picker=add(l,'select');picker.dataset.materialTariffChoice=m.key;
    const blank=add(picker,'option','Вручную / не выбрана');blank.value='';
    for(const e of choices){const option=add(picker,'option',e.code+' · '+money(e.rateKop));option.value=e.code}
    picker.onchange=()=>{const e=choices.find(x=>x.code===picker.value);input.value=e?String(e.rateKop/100):'';input.readOnly=Boolean(e);updateMaterial()};
   }
   const result=add(material,'p','Сумма: —');result.dataset.materialScenarioCost=m.key;rateFields.push({m,input,result,picker});
  }
  const subtotal=add(material,'p','Известная часть закупки: —');subtotal.dataset.materialScenarioSubtotal='';
  add(material,'small','Ставки временные. Сверьте код с материалом вручную; одинаковая единица не доказывает совпадение материала. Справочные строки не тарифицируются. Сумма только введённых позиций, округление строки до копейки; не переносится автоматически в полную себестоимость.');
  function updateMaterial(){
   try{
    const rates=rateFields.map(({m,input})=>({key:m.key,unit:m.unit,rateKop:parseScenarioRub(input.value)}));
    const revision=rateFields.some(r=>r.picker?.value)?'mixed-draft-'+tariffBook.revision:'manual-scenario-v1';
    const book=scenarioTariffBook(item,data.rows,rates,revision);
    const calc=applyScenarioTariffBook(item,data.rows,book);
    for(const {m,input,result} of rateFields){result.textContent='Сумма: '+money(calc.lines.find(l=>l.key===m.key).costKop);input.removeAttribute('aria-invalid')}
    subtotal.textContent='Известная часть закупки: '+money(calc.knownCostKop)+' · '+calc.ratedCount+'/'+rateFields.length+' позиций'+(revision==='manual-scenario-v1'?'':' · черновая версия № '+tariffBook.revision);
   }catch(e){for(const {result} of rateFields)result.textContent='Сумма: —';subtotal.textContent=e.message}
  }
  for(const {input} of rateFields)input.oninput=updateMaterial;
  updateMaterial();
  for(const issue of data.missing)add(material,'p',issue).className='kd-v2-note';
  const fields=Object.create(null);records.set(item.id,fields);
  const grid=add(section,'div');grid.className='kd-product-grid';
  for(const [key,label] of [['revenue','Выручка'],...COST_GROUPS.map(g=>[g.key,g.label])]){
   const l=add(grid,'label');add(l,'span',label+' · ₽');const input=add(l,'input');input.type='text';input.inputMode='decimal';input.autocomplete='off';input.placeholder='Не задано';input.dataset.economicsField=key;input.oninput=update;fields[key]=input;
  }
  const helpers=add(section,'details');add(helpers,'summary','Зарплата, наценка и скидка');
  add(helpers,'p','Сценарные правила, не утверждённые нормы. 0 работ — нет расхода, ставка не нужна; пустое количество — неизвестно. Наценка на полную себестоимость, скидка от полученной цены, затем выбранное округление вверх.').className='kd-v2-note';
  const number=(parent,label,key)=>{const l=add(parent,'label');add(l,'span',label);const e=add(l,'input');e.type='text';e.inputMode='decimal';e.autocomplete='off';e.dataset[key]='';e.oninput=update;return e};
  const check=(label,key)=>{const l=add(helpers,'label');const e=add(l,'input');e.type='checkbox';e.dataset[key]='';e.onchange=update;add(l,'span',label);return e};
  const wages=[];
  for(const name of ['Сварка','Покраска','Заполнение / прочие работы']){
   const w=add(helpers,'div');add(w,'b',name);
   const label=add(w,'label');add(label,'span','Единица работы');const unit=add(label,'select');
   for(const [v,t] of [['hour','Часы'],['job','Работа']]){const o=add(unit,'option',t);o.value=v}unit.onchange=update;
   wages.push({unit,qty:number(w,'Количество (0 если не требуется)','wageQty'),rate:number(w,'Ставка, ₽','wageRate')});
  }
  const wageOutput=add(helpers,'p');wageOutput.dataset.wageScenarioTotal='';
  const useWages=check('Использовать расчёт зарплат в сценарии','useWageScenario');
  const markup=number(helpers,'Наценка, %','scenarioMarkup'),discount=number(helpers,'Скидка, %','scenarioDiscount');
  const label=add(helpers,'label');add(label,'span','Округление вверх');const rounding=add(label,'select');rounding.dataset.scenarioRounding='';
  for(const [v,t] of [['','Выберите'],['1','До копейки'],['100','До рубля'],['10000','До 100 ₽']]){const o=add(rounding,'option',t);o.value=v}rounding.onchange=update;
  const priceOutput=add(helpers,'p');priceOutput.dataset.priceScenarioTotal='';
  const usePrice=check('Использовать сценарную цену как выручку','usePriceScenario');
  // Finished-gate wage and selling policies have separate verified private
  // inputs; do not offer the generic cost-plus or mixed wage calculator.
  if(excelOnly){helpers.hidden=true;useWages.disabled=true;usePrice.disabled=true;}
  scenarios.set(item.id,{wages,wageOutput,useWages,markup,discount,rounding,priceOutput,usePrice});
  const output=add(section,'div');output.dataset.economicsLineResult='';outputs.set(item.id,output);
 }
 update();
}
