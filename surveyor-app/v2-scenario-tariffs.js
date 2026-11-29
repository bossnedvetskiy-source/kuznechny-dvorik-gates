import {economicsConfigurationKey} from './v2-economics.js';
// Temporary versioned tariff contract, scoped to exact item and configuration.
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
export function scenarioTariffBook(item,materials,rates,revision){
 if(!validRevision(revision)||!Array.isArray(materials)||!Array.isArray(rates)||rates.length>materials.length)throw Error('Некорректный справочник ставок');
 const available=new Map(materials.filter(m=>purchaseScenarioCost(m,0)!==null).map(m=>[m.key,m]));
 const seen=new Set(),entries=[];
 for(const r of rates){
  if(!r||typeof r!=='object'||Object.keys(r).some(k=>!['key','unit','rateKop'].includes(k))||seen.has(r.key)||!available.has(r.key)||available.get(r.key).unit!==r.unit||!(r.rateKop===null||Number.isSafeInteger(r.rateKop)&&r.rateKop>=0))throw Error('Проверьте ставки и единицы закупки');
  seen.add(r.key);entries.push({key:r.key,unit:r.unit,rateKop:r.rateKop});
 }
 return {version:1,status:'scenario',revision,itemId:item.id,configurationKey:economicsConfigurationKey(item),entries};
}
export function applyScenarioTariffBook(item,materials,book){
 if(book?.version!==1||book.status!=='scenario'||book.itemId!==item.id||book.configurationKey!==economicsConfigurationKey(item))throw Error('Конфигурация изменилась: пересчитайте ставки');
 const validated=scenarioTariffBook(item,materials,book.entries,book.revision),rates=new Map(validated.entries.map(r=>[r.key,r.rateKop]));
 let sum=0,count=0;
 const lines=materials.filter(m=>purchaseScenarioCost(m,0)!==null).map(m=>{
  const costKop=purchaseScenarioCost(m,rates.get(m.key)??null);
  if(costKop!==null){sum+=costKop;count++;if(!Number.isSafeInteger(sum))throw Error('Сумма слишком велика')}
  return {key:m.key,unit:m.unit,rateKop:rates.get(m.key)??null,costKop};
 });
 return {version:1,status:'scenario',revision:book.revision,lines,ratedCount:count,knownCostKop:count?sum:null,complete:false,totalCostKop:null};
}
