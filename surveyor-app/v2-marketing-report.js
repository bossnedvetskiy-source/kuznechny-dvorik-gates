import {normalizeSalesDraft} from './v2-sales-draft.js';
import {financeBusinessDate} from './v2-finance-training.js';

// Current-source cohort of internal drafts; never recognized sales or ROI.
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9:_-]{1,160}$/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
export function draftSourceReport(leads,orders,actor,{from,to}={}){
 if(actor?.role!=='owner'||!validId(actor.id))throw Error('Отчёт недоступен');
 if(!date(from)||!date(to)||from>to||!Array.isArray(leads)||!Array.isArray(orders))throw Error('Проверьте период и данные');
 const all=new Map();
 for(const raw of leads){
  const lead=normalizeSalesDraft(raw);
  if(all.has(lead.id))throw Error('Дубли заявок');
  all.set(lead.id,lead);
 }
 const linked=new Set(),orderIds=new Set();
 for(const o of orders){
  const l=all.get(o?.leadId);
  if(!validId(o?.id)||!validId(o?.leadId)||o.id!==o.leadId||orderIds.has(o.id)||!l||o.createdBy!==l.createdBy||o.version!==1||o.contractStatus!=='draft'||o.canIssueContract!==false||o.canReleaseProduction!==false)throw Error('Проверьте связь черновика заказа');
  orderIds.add(o.id);linked.add(o.leadId);
 }
 const rows=new Map();
 for(const l of all.values()){
  const created=financeBusinessDate(l.createdAt);
  if(created<from||created>to)continue;
  const key=l.source||null;
  if(!rows.has(key))rows.set(key,{source:key,leads:0,lost:0,orderDrafts:0,confirmedSales:null,paidRevenueKop:null,adSpendKop:null,cplKop:null,cacKop:null,roi:null});
  const row=rows.get(key);
  row.leads++;if(l.stage==='lost')row.lost++;if(linked.has(l.id))row.orderDrafts++;
 }
 const result=[...rows.values()].sort((a,b)=>b.leads-a.leads||String(a.source??'').localeCompare(String(b.source??''),'ru'));
 return {version:1,basis:'currentSourceLeadCreationCohort',from,to,rows:result,leadCount:result.reduce((n,r)=>n+r.leads,0),draftOrderCount:result.reduce((n,r)=>n+r.orderDrafts,0),confirmedSales:null,paidRevenueKop:null,adSpendKop:null,roi:null};
}
