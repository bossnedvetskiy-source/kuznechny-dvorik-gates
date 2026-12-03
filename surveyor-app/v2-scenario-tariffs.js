import {economicsConfigurationKey} from './v2-economics.js';
// Temporary versioned tariff contract, scoped to exact item, configuration and material rows.
// No persistence, no real tariff values, no access-control claim.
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

const validRevision=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
// Positional keys are not catalogue identifiers. Invalidate rates if the derived
// material set changes, even when the saved product inputs remain identical.
// This is an identity check, not an authorization token.
function materialConfigurationKey(materials){
 if(!Array.isArray(materials))throw Error('Проверьте ведомость материалов');
 const seen=new Set(),rows=[];
 const quantity=v=>v===undefined||v===null||typeof v==='number'&&Number.isFinite(v)&&v>=0;
 for(const m of materials){
  if(!m||typeof m!=='object'||Array.isArray(m)||typeof m.key!=='string'||!m.key.trim()||seen.has(m.key)||typeof m.unit!=='string'||!m.unit.trim()||m.label!==undefined&&typeof m.label!=='string'||m.referenceOnly!==undefined&&typeof m.referenceOnly!=='boolean'||!quantity(m.buy)||!quantity(m.used))throw Error('Некорректная или повторяющаяся строка материалов');
  seen.add(m.key);rows.push([m.key,m.unit,m.label??null,m.used??null,m.buy??null,m.referenceOnly===true]);
 }
 rows.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
 return JSON.stringify(rows);
}
export function scenarioTariffBook(item,materials,rates,revision){
 if(!validRevision(revision)||!Array.isArray(materials)||!Array.isArray(rates)||rates.length>materials.length)throw Error('Некорректный справочник ставок');
 const materialKey=materialConfigurationKey(materials);
 const available=new Map(materials.filter(m=>purchaseScenarioCost(m,0)!==null).map(m=>[m.key,m]));
 const seen=new Set(),entries=[];
 for(const r of rates){
  if(!r||typeof r!=='object'||Object.keys(r).some(k=>!['key','unit','rateKop'].includes(k))||seen.has(r.key)||!available.has(r.key)||available.get(r.key).unit!==r.unit||!(r.rateKop===null||Number.isSafeInteger(r.rateKop)&&r.rateKop>=0))throw Error('Проверьте ставки и единицы закупки');
  seen.add(r.key);entries.push({key:r.key,unit:r.unit,rateKop:r.rateKop});
 }
 return {version:2,status:'scenario',revision,itemId:item.id,configurationKey:economicsConfigurationKey(item),materialKey,entries};
}
export function applyScenarioTariffBook(item,materials,book){
 if(book?.version!==2||book.status!=='scenario'||book.itemId!==item.id||book.configurationKey!==economicsConfigurationKey(item))throw Error('Конфигурация изменилась: пересчитайте ставки');
 if(book.materialKey!==materialConfigurationKey(materials))throw Error('Ведомость материалов изменилась: пересчитайте ставки');
 const validated=scenarioTariffBook(item,materials,book.entries,book.revision),rates=new Map(validated.entries.map(r=>[r.key,r.rateKop]));
 let sum=0,count=0;
 const lines=materials.filter(m=>purchaseScenarioCost(m,0)!==null).map(m=>{
  const costKop=purchaseScenarioCost(m,rates.get(m.key)??null);
  if(costKop!==null){sum+=costKop;count++;if(!Number.isSafeInteger(sum))throw Error('Сумма слишком велика')}
  return {key:m.key,unit:m.unit,rateKop:rates.get(m.key)??null,costKop};
 });
 return {version:1,status:'scenario',revision:book.revision,lines,ratedCount:count,knownCostKop:count?sum:null,complete:false,totalCostKop:null};
}
