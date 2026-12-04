// Private-runtime preparation only. Not a deployed endpoint, not auth.
// The caller is responsible for authorization, approved tariff storage and revision lookup.
// This module contains no real rates and must not receive them in a browser.
import {packStock} from '../surveyor-app/simple-gate-engine.js';
import {swingFramePlan} from '../surveyor-app/v2-swing-frame.js';
import {makeSwingQuote} from '../surveyor-app/simple-gate-quote.js';
import {picketSiteQuote} from '../surveyor-app/v2-picket-quote.js';
export function fullSwingPricingInput(draft){
 const p=swingFramePlan(draft);
 if(p.errors.length)throw Error(p.errors.join(' '));
 const d=p.configuration;
 if(!p.quoteInput||d.product!=='set'||!p.workbookGeometry)throw Error('Отдельное изделие или другая диагональ: тарифная модель не утверждена');
 if(!d.hinges||!d.lock||!d.bolts)throw Error('Excel включает полный комплект фурнитуры: выберите петли, замок и засовы либо дождитесь отдельного расчёта');
 if(d.posts)throw Error('Для комплекта выберите столбы только в разделе услуг');
 if(p.rearNeedsJoin)throw Error('Требуется согласовать стыковку задней закрывашки');
 return p.quoteInput;
}
function revision(bundle,kind){
 if(!bundle||bundle.kind!==kind||bundle.approved!==true||typeof bundle.revision!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(bundle.revision)||!bundle.rates)throw Error('Нет утверждённого набора тарифов');
 return bundle.revision;
}
// Only the customer price crosses the adapter. The private rate bundle must be
// selected server-side, not submitted in an estimate request by a client.
export function calculatePrivateSwing(draft,bundle){
 const rev=revision(bundle,'frames'),input=fullSwingPricingInput(draft);
 const {customer}=makeSwingQuote(input,bundle.rates,{role:'surveyor',revision:rev});
 return {kind:'frames',status:'calculated',quote:customer,deliveryPending:true,canIssue:false,canReleaseProduction:false};
}
export function calculatePrivatePickets(draft,bundle){
 const rev=revision(bundle,'pickets');
 if(draft?.version!==2||!draft.sides||Array.isArray(draft.sides))throw Error('Требуется нормализованный черновик сторон');
 const q=picketSiteQuote(draft.sides,draft.corners||{},bundle.rates);
 // The existing formula does not price opening supports or opening hardware.
 // Do not misrepresent a partial fence as the full product price.
 if(q.quantities.openingPosts>0)throw Error('Опоры проёмов и проёмы требуют отдельного согласования');
 if(!Number.isSafeInteger(q.costs.total)||q.costs.total<=0)throw Error('Некорректная цена');
 return {kind:'pickets',status:'calculated',quote:{version:1,kind:'picketSite',tariffRevision:rev,total:q.costs.total},deliveryPending:true,canIssue:false,canReleaseProduction:false};
}


// Private source-card projection for both future forged-frame and complete-gate
// variants. No embedded business BOMs, tariffs, prices or wage defaults.
// Card lengths are blanks, not finished-surface dimensions. 3.5 mm is the
// forged transfer policy, not the simple-frame kerf. Reuse shared FFD packing.
export function projectForgedCoreMaterials(card,request={}){
 const {product='set',quantity=1}=request;
 const code=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(v);
 const label=v=>typeof v==='string'&&v.trim().length>0&&v.length<=160;
 const positive=(v,max)=>Number.isSafeInteger(v)&&v>0&&v<=max;
 if(!card||card.version!==1||card.status!=='draft'||!code(card.revision)||!/^Арт\.[0-9]+[А-ЯA-Z]?$/u.test(card.article)||!['standardReference','approximateVerticals'].includes(card.geometryStatus))throw Error('Нет проверяемой версии карточки');
 if(!['set','gate','wicket'].includes(product)||!positive(quantity,100)||Object.keys(request).some(k=>!['product','quantity'].includes(k)))throw Error('Проверьте изделие и количество; дополнительные операции пока не подключены');
 const dimensions=Object.fromEntries(['leafMm','wicketMm','heightMm'].map(k=>[k,card.dimensions?.[k]]));
 if(!Object.values(dimensions).every(v=>positive(v,6000)))throw Error('Проверьте размеры заготовок');
 const groups=new Map(),decor=new Map(),selected=product==='set'?['gate','wicket']:[product];
 let forgeMm=0,pieceCount=0;
 for(const kind of selected){
  const part=card[kind];
  if(!part||!Array.isArray(part.parts)||!part.parts.length||part.parts.length>500||!Array.isArray(part.decor)||part.decor.length>500||!Number.isSafeInteger(part.forgeMm)||part.forgeMm<0)throw Error('Неполная спецификация');
  let forgeStockMm=0;
  for(const row of part.parts){
   if(!row||!code(row.code)||!label(row.label)||!positive(row.lengthMm,5996)||!positive(row.count,500))throw Error('Некорректная заготовка');
   const n=row.count*quantity;pieceCount+=n;
   if(pieceCount>20000)throw Error('Партия превышает предел предварительного раскроя');
   const group=groups.get(row.code)??{label:row.label,pieces:[]};
   if(group.label!==row.label)throw Error('Конфликт идентификатора материала');
   for(let i=0;i<n;i++)group.pieces.push(row.lengthMm);
   groups.set(row.code,group);
   if(row.code==='tube-15x15x1_5')forgeStockMm+=row.lengthMm*row.count;
  }
  if(part.forgeMm>forgeStockMm)throw Error('Метраж ковки превышает заготовки');
  forgeMm+=part.forgeMm*quantity;
  for(const row of part.decor){
   if(!row||!code(row.code)||!label(row.label)||!positive(row.count,10000))throw Error('Некорректный покупной элемент');
   const old=decor.get(row.code)??{label:row.label,count:0};
   if(old.label!==row.label)throw Error('Конфликт идентификатора декора');
   decor.set(row.code,{label:old.label,count:old.count+row.count*quantity});
  }
 }
 const rows=[],cuts=[];
 for(const [key,g] of groups){
  if(decor.has(key))throw Error('Один код для разных единиц');
  const packed=packStock(g.pieces.map(v=>v+3.5));
  const blankMm=g.pieces.reduce((n,v)=>n+v,0),kerfMm=g.pieces.length*3.5;
  rows.push({key,label:g.label,unit:'м',used:blankMm/1000,buy:packed.purchaseMm/1000,referenceOnly:false});
  cuts.push({key,stockCount:packed.count,blankMm,kerfMm,remainderMm:packed.purchaseMm-blankMm-kerfMm,bins:packed.bins.map(b=>({parts:b.parts.map(v=>v-3.5),remainingMm:6000-b.used}))});
 }
 for(const [key,d] of decor)rows.push({key,label:d.label,unit:'шт.',used:d.count,buy:d.count,referenceOnly:false});
 return {version:1,kind:'artGate',status:'scenario',article:card.article,cardRevision:card.revision,geometryStatus:card.geometryStatus,product,quantity,dimensions,forgeMm,rows,cuts,canQuote:false,canIssue:false,canReleaseProduction:false};
}
