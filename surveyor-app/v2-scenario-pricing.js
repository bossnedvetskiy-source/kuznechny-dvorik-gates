// Explicit hypothetical rules, not approved production norms or selling prices.
// integer kopecks, hundredths of hours or percent, half-up per operation.
const int=(v,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
function mul(a,b,den){const result=(BigInt(a)*BigInt(b)+BigInt(den)/2n)/BigInt(den);if(result>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Сумма слишком велика');return Number(result)}
function sum(values){let n=0;for(const v of values){n+=v;if(!Number.isSafeInteger(n))throw Error('Сумма слишком велика')}return n}
export function wageScenario(rows){
 if(!Array.isArray(rows)||rows.length>50)throw Error('Проверьте работы');
 const lines=rows.map(r=>{
  if(!r||!['hour','job'].includes(r.unit)||!(r.quantity100===null||int(r.quantity100,1000000))||!(r.rateKop===null||int(r.rateKop))||r.unit==='job'&&r.quantity100!==null&&r.quantity100%100!==0)throw Error('Проверьте количество работ и ставку');
  // An explicitly absent operation requires no tariff; an unknown quantity
  // never becomes zero merely because the rate happens to be zero.
  return r.quantity100===0?0:r.quantity100===null||r.rateKop===null?null:mul(r.quantity100,r.rateKop,100);
 });
 return {lines,totalKop:lines.length&&lines.every(v=>v!==null)?sum(lines):null};
}
export function priceScenario(costKop,markupBp,discountBp,roundingKop){
 if(!(costKop===null||int(costKop))||!(markupBp===null||int(markupBp,1000000))||!(discountBp===null||int(discountBp,10000))||!(roundingKop===null||[1,100,10000].includes(roundingKop)))throw Error('Проверьте наценку, скидку и округление');
 if([costKop,markupBp,discountBp,roundingKop].some(v=>v===null))return {beforeDiscountKop:null,afterDiscountKop:null,priceKop:null,resultKop:null,canIssue:false};
 const beforeDiscountKop=mul(costKop,10000+markupBp,10000),afterDiscountKop=mul(beforeDiscountKop,10000-discountBp,10000);
 const price=(BigInt(afterDiscountKop)+BigInt(roundingKop)-1n)/BigInt(roundingKop)*BigInt(roundingKop);
 if(price>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Сумма слишком велика');
 const priceKop=Number(price);return {beforeDiscountKop,afterDiscountKop,priceKop,resultKop:priceKop-costKop,canIssue:false};
}

// Shared purchase-line arithmetic, independent of browser and basket modules.
export function purchaseScenarioCost(material,rateKop){
 if(!material||material.referenceOnly||material.buy===null||!['шт.','м','кг'].includes(material.unit)||!Number.isFinite(material.buy)||material.buy<0)return null;
 const factor=material.unit==='кг'?1000000:material.unit==='м'?1000:1,scaled=Math.round(material.buy*factor);
 if(!Number.isSafeInteger(scaled)||Math.abs(material.buy*factor-scaled)>1e-7)return null;
 if(rateKop===null)return null;
 if(!Number.isSafeInteger(rateKop)||rateKop<0)throw Error('Некорректная ставка');
 const den=BigInt(factor),result=(BigInt(scaled)*BigInt(rateKop)+den/2n)/den;
 if(result>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Сумма слишком велика');return Number(result);
}


// Allocate an explicitly supplied normal-capacity pool, not a selling tariff.
// Only comparable units; actual lot expenditure is a separate observation.
// Half-up for the selected lot; the complement preserves the exact pool.
export function capacityCostScenario({capacity,loaded,normalPoolKop,actualLotKop=null}={}){
 if(!int(capacity,1000000)||capacity===0||!int(loaded,capacity)||loaded===0||!(normalPoolKop===null||int(normalPoolKop))||!(actualLotKop===null||int(actualLotKop)))throw Error('Проверьте загрузку и затраты');
 const plannedKop=normalPoolKop===null?null:mul(normalPoolKop,loaded,capacity);
 return {plannedKop,remainingPoolKop:plannedKop===null?null:normalPoolKop-plannedKop,actualLotKop,varianceKop:plannedKop===null||actualLotKop===null?null:actualLotKop-plannedKop,canPost:false};
}
