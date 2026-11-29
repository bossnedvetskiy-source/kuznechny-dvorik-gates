
import {readBasket} from './v2-basket.js';

// Pure calculation contract. Never a permission boundary. Call only in the
// owner workflow; real private records must be authorized by the server.
// Money uses integer kopecks. Null = unknown, not zero.
export const ECONOMICS_VERSION=1;
export const COST_GROUPS=Object.freeze([
 ['materials','Материалы и комплектующие'],['wages','Зарплаты производства'],
 ['processing','Сторонняя обработка и услуги'],['overhead','Распределённые накладные'],
 ['installation','Монтаж'],['delivery','Доставка'],['other','Прочие прямые расходы']
].map(([key,label])=>Object.freeze({key,label})));
const keys=COST_GROUPS.map(g=>g.key);
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const amount=v=>v===null||Number.isSafeInteger(v)&&v>=0;
const revision=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
function sum(values){
 let n=0;for(const v of values){n+=v;if(!Number.isSafeInteger(n))throw Error('Сумма превышает допустимую точность')}
 return n;
}
function normalizePeriod(raw){
 if(raw===undefined)return {revenue:null,costs:Object.fromEntries(keys.map(k=>[k,null])),sourceRevision:null};
 if(!plain(raw)||Object.keys(raw).some(k=>!['revenue','costs','sourceRevision'].includes(k))||!plain(raw.costs)||Object.keys(raw.costs).some(k=>!keys.includes(k)))throw Error('Некорректная структура экономики');
 const revenue=Object.hasOwn(raw,'revenue')?raw.revenue:null;
 const costs=Object.fromEntries(keys.map(k=>[k,Object.hasOwn(raw.costs,k)?raw.costs[k]:null]));
 const sourceRevision=Object.hasOwn(raw,'sourceRevision')?raw.sourceRevision:null;
 if(!amount(revenue)||!Object.values(costs).every(amount)||!(sourceRevision===null||revision(sourceRevision)))throw Error('Некорректные суммы или версия');
 if([revenue,...Object.values(costs)].some(v=>v!==null)&&!sourceRevision)throw Error('Укажите версию источника сумм');
 return {revenue,costs,sourceRevision};
}
function totals(period){
 const missing=keys.filter(k=>period.costs[k]===null),known=Object.values(period.costs).filter(v=>v!==null);
 const knownCost=known.length?sum(known):null,cost=missing.length?null:knownCost;
 const result=cost!==null&&period.revenue!==null?period.revenue-cost:null;
 return {...period,knownCost,cost,result,marginPct:result!==null&&period.revenue>0?result/period.revenue*100:null,missing:[...(period.revenue===null?['revenue']:[]),...missing],complete:result!==null};
}
// Canonical normalized input identity, not a security token. A conservative
// mismatch invalidates the old scenario; presentation-only active side omitted.
function canonical(v){
 if(Array.isArray(v))return v.map(canonical);
 if(plain(v))return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));
 return v;
}
export function economicsConfigurationKey(item){
 const rows=readBasket([item]);if(rows.length!==1)throw Error('Некорректная конфигурация');
 const {kind,draft}=rows[0];
 if(kind==='pickets')delete draft.active;
 return JSON.stringify(canonical({version:1,kind,draft}));
}
export function calculateBasketEconomics(items,records=[]){
 const rows=readBasket(items);
 if(!Array.isArray(items)||!rows.length||rows.length!==items.length||!Array.isArray(records)||records.length>rows.length)throw Error('Проверьте состав сметы');
 const ids=new Set(rows.map(r=>r.id)),byId=new Map();
 for(const r of records){
  if(!plain(r)||!ids.has(r.id)||byId.has(r.id)||Object.keys(r).some(k=>!['id','kind','configurationKey','planned','actual'].includes(k))||rows.find(x=>x.id===r.id).kind!==r.kind)throw Error('Некорректная позиция экономики');
  if(r.configurationKey!==economicsConfigurationKey(rows.find(x=>x.id===r.id)))throw Error('Конфигурация изменилась: пересчитайте экономику');
  byId.set(r.id,r);
 }
 const lines=rows.map(row=>({id:row.id,kind:row.kind,planned:totals(normalizePeriod(byId.get(row.id)?.planned)),actual:totals(normalizePeriod(byId.get(row.id)?.actual))}));
 const aggregate=period=>{
  const completeCost=lines.every(r=>r[period].cost!==null),completeRevenue=lines.every(r=>r[period].revenue!==null);
  const cost=completeCost?sum(lines.map(r=>r[period].cost)):null,revenue=completeRevenue?sum(lines.map(r=>r[period].revenue)):null;
  const result=cost!==null&&revenue!==null?revenue-cost:null;
  return {cost,revenue,result,marginPct:result!==null&&revenue>0?result/revenue*100:null,complete:result!==null,missingLineIds:lines.filter(r=>!r[period].complete).map(r=>r.id)};
 };
 return {version:ECONOMICS_VERSION,unit:'kopeck',status:'preliminary',lines,planned:aggregate('planned'),actual:aggregate('actual'),canIssue:false,canReleaseProduction:false};
}
// Only calculated public prices belong to public estimate responses; never
// project private records or their cost/revision fields to a surveyor.
