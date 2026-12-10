import {measuredMetres,measuredSize} from './v2-dimension-units.js';
import {requestEstimate} from './v2-estimate-quote.js';
import {basketLine,readBasket} from './v2-basket.js';
import {PRODUCT_TYPES,SLIDING_ROLLBACK_LABELS} from './v2-product-editor.js';
import {SERIAL_PURPOSE_LABELS,swingFramePlan} from './v2-swing-frame.js';
import {ART_GATE_CATALOG,FORGED_FRAME_LABEL,FORGED_PRODUCT_LABELS,FORGED_HARDWARE_LABELS,FORGED_MODE_LABELS,artGatePaintLabel,artGatePricingBasis} from './v2-art-gates.js';
import {finishedGateSheetPurchases} from './v2-sheet-spec.js';
// Internal preparation only. Contract approval and release are NOT implemented here.
const yn=v=>v?'Да':'Нет';
const scope=v=>v==='included'?'С монтажом':v==='excluded'?'Без монтажа':'Уточнить';
const size=measuredSize;
const opening=(g,w)=>'Ворота '+measuredMetres(g)+' м; калитка '+measuredMetres(w)+' м (0 — нет)';
const openingDetails=(d,suffix='')=>{
 const gate=Number(d.gateMm)>0,wicket=Number(d.wicketMm)>0;
 if(!gate&&!wicket)return [];
 const rows=[['Начало группы проёмов'+suffix,measuredMetres(d.openingStartMm)+' м'],['Профиль опор проёмов'+suffix,d.openingPost]];
 if(gate&&wicket)rows.push(['Порядок от начала'+suffix,({gateFirst:'Ворота, затем калитка',wicketFirst:'Калитка, затем ворота'})[d.openingOrder]||'Не подтверждён'],['Общий столб проёмов'+suffix,yn(d.shareOpeningPost)],...(!d.shareOpeningPost?[['Между проёмами'+suffix,measuredMetres(d.betweenMm)+' м']]:[]));
 return rows;
};
const supportDetails=(d,suffix='')=>[['Предусмотреть новые опоры забора'+suffix,yn(d.includeNewPosts)],['Готовые опоры забора (ввод)'+suffix,String(d.existingPostsCount)]];
const fillNames={none:'Без заполнения',sheet:'Профнастил',single:'Односторонний штакетник',chess:'Штакетник шахматка',vertical:'Вертикальный штакетник',horizontal:'Горизонтальный штакетник',prof:'Профнастил',jalousie:'Жалюзи'};
const fill=v=>fillNames[v]||v;
function finishedArticleDetails(d){
 const rows=[['Артикул',d.article],['Ворота',size(d.dimensions.gateWidthMm,d.dimensions.gateHeightMm)],['Калитка',size(d.dimensions.wicketWidthMm,d.dimensions.wicketHeightMm)]];
 if(d.patternPosition==='center-v1')rows.push(['Расположение узора','По центру внутренней высоты у петель']);
 rows.push(['Заполнение',({sheet:'Профнастил',open:'Без заполнения',other:'Другое заполнение'})[d.fill]||'Уточнить']);
 if(d.fill==='sheet'){
  const s=d.sheetSpec||{};
  rows.push(['Профиль листа',s.profile||'Уточнить'],['Толщина листа',s.thicknessMm===undefined?'Уточнить':String(s.thicknessMm).replace('.',',')+' мм'],['Цвет листа',s.color||'Уточнить'],['Покрытие листа',s.coating||'Уточнить']);
  const sheets=finishedGateSheetPurchases(d);
  if(sheets.length)rows.push(['Предварительная потребность в листах',sheets.map(r=>r.quantity+' шт. × '+measuredMetres(r.lengthMm)+' м').join('; ')+' · не заказ поставщику']);
 }
 rows.push(['Покраска металла',artGatePaintLabel(d.paintSpec)||'Уточнить'],['Фурнитура',d.hardwareSpec==='standard'?'Стандартный комплект':'Уточнить']);
 if(artGatePricingBasis(d)?.policy==='art6-standard-v1')rows.push(['Расчётная комплектация',d.patternPosition==='center-v1'?'Стандартная цена Excel · чертёж требует проверки':'Стандартный комплект Excel']);
 rows.push(['Новые усиленные столбы',yn(d.options.posts)],['Монтаж',yn(d.options.installation)]);
 return rows;
}
function specs(kind,d){
 switch(kind){
 case 'artGates':if(d.forgedFrame){const f=d.forgedFrame;return [['Артикул',d.article],['Изделие',FORGED_PRODUCT_LABELS[f.product]],...(f.product!=='wicket'?[['Ворота',size(d.dimensions.gateWidthMm,d.dimensions.gateHeightMm)]]:[]),...(f.product!=='gate'?[['Калитка',size(d.dimensions.wicketWidthMm,d.dimensions.wicketHeightMm)]]:[]),...(d.patternPosition==='center-v1'?[['Расположение узора','По центру внутренней высоты у петель']]:[]),['Покраска',yn(f.paint)],['Заполнение',d.fill==='sheet'?'Профнастил':'Без заполнения'],...Object.entries(f.hardware).map(([k,v])=>[FORGED_HARDWARE_LABELS[k],FORGED_MODE_LABELS[v]]),['Новые усиленные столбы',yn(d.options.posts)],['Монтаж',yn(d.options.installation)]]}return finishedArticleDetails(d);
 case 'artFences':return [['Модель',d.article||'Не выбрана'],['Секции',d.count+' × '+size(d.sectionWidthMm,d.heightMm)],['Заполнение',d.fill==='sheet'?'Профнастил':'Открытая ковка'],['Опоры',({existing:'Готовые',new:'Новые',mixed:'Смешанные'})[d.supportMode]],...(d.supportMode!=='existing'?[['Сечение новых опор',d.postSizeMm+' × '+d.postSizeMm+' мм']]:[]),...(d.supportMode==='mixed'?[['Новые опоры (ввод)',String(d.manualNewPosts)]]:[]),['Покраска',yn(d.paint)],['Монтаж',yn(d.install)]];
 case 'frames':{
  const built=d.wicketType==='builtIn';
  const plan=built&&d.gapMode==='serialConstructionV2'?swingFramePlan(d):null,p=plan?.builtInPlacement??null,g=plan?.builtInGeometry??null;
  if(built&&d.gapMode==='serialConstructionV2'&&!p)throw Error('Проверьте положение встроенной калитки');
  return [['Изделие',({set:'Комплект',gate:'Ворота',wicket:'Калитка'})[d.product]],...(d.product!=='wicket'?[['Ворота',size(d.gateWidthMm,d.gateHeightMm)]]:[]),...(d.product!=='gate'?[[built?(g?'Зона калитки со стойками':'Запрошенная зона калитки'):'Калитка',p?size(p.requestedWidthMm,p.requestedHeightMm):size(d.wicketWidthMm,d.wicketHeightMm)],['Тип калитки',d.wicketType==='builtIn'?'Встроенная':'Отдельная'],...(p?[['Створка',p.wicketSide==='left'?'Левая':'Правая'],['Положение',p.wicketPositionMode==='center'?'По центру':'Отступ '+measuredMetres(p.offsetMm)+' м от края со стороны петель'],['Конструктив',p.heightMode==='fullHeight'?'На всю высоту створки':'Предварительная схема'],...(g?[['Чистый проём',size(g.opening.widthMm,g.opening.heightMm)],['Полотно калитки',size(g.door.widthMm,g.door.heightMm)],['Номинальные зазоры','Верх 10, низ 10, петли 0, замок 10 мм; раскрой и петли проверить']]:[['Размеры полотна и технологические зазоры','Не утверждены']])]:built?[['Конструктив','Прежняя схема, размеры полотна не утверждены']]:[])]:[]),['Профиль каркаса',d.profile],...(d.gapMode==='serialConstructionV2'?[['Назначение',SERIAL_PURPOSE_LABELS[d.purpose]],['Ответные профили',yn(d.includeReceivers)],...(d.product!=='wicket'?[['Задняя закрывашка',yn(d.includeRearClosure)]]:[])]:[]),['Заполнение',fill(d.fill)],['Покраска',yn(d.paint)],['Петли / замок / засовы (выбор)',[d.hinges,d.lock,d.bolts].map(yn).join(' / ')],['Монтаж',({none:'Без монтажа',set:'Ворота и калитка',gate:'Только ворота',wicket:'Только калитка',builtIn:'Встроенная калитка'})[d.installation]||'Уточнить']];
 }
 case 'sliding':return [['Проём',size(d.widthMm,d.heightMm)],['Хвостовик',d.tail==='square'?'Квадратный':'Треугольный'],['Откат (вид спереди)',SLIDING_ROLLBACK_LABELS[d.rollbackSide??'unknown']],['Свободно от края проёма',d.rollbackFreeMm===undefined?'Не измерено':measuredMetres(d.rollbackFreeMm)+' м'],['Тип каркаса',fill(d.frame)],['Заполнение',yn(d.fill&&d.frame!=='jalousie')],['Встроенная калитка',d.builtInWicket?measuredMetres(d.builtInWidthMm)+' м':'Нет'],['Покраска',yn(d.paint)],['Автоматика',yn(d.auto)],['Монтаж',yn(d.install)]];
 case 'pickets':return Object.entries(d.sides).flatMap(([id,s])=>[['Сторона '+id,size(s.lengthMm,s.heightMm)],['Заполнение '+id,({'vertical-single':'Вертикальный односторонний','vertical-double':'Вертикальная шахматка','horizontal-double':'Горизонтальная шахматка'})[s.type]],['Опоры '+id,s.post],...supportDetails(s,' '+id),['Проёмы '+id,opening(s.gateMm,s.wicketMm)],...openingDetails(s,' '+id),['Запрошенный зазор '+id,s.gapMm+' мм'],['Подгонка зазора '+id,yn(s.fit)]]);
 case 'profileFence':return [['Участок',size(d.lengthMm,d.heightMm)],['Укладка',d.sheetMode==='continuous'?'Столбы сзади':'Между столбами'],['Лист, полная / рабочая ширина',d.fullMm+' / '+d.workingMm+' мм'],['Столбы',d.post],...supportDetails(d),['Прожилины на пролёт',d.rails],['Проёмы',opening(d.gateMm,d.wicketMm)],...openingDetails(d),['Монтаж',scope(d.installationScope)]];
 case 'canopy':return [['Размер по опорам',size(d.widthMm,d.lengthMm)],['Высота столбов над землёй',measuredMetres(d.visibleHeightMm)+' м'],['Кровля',d.coverage],['Ферма',d.trussType],['Профиль',d.materialMode],['Покраска',yn(d.paint)],['Столбы',yn(d.postsNeeded)],...(d.postsNeeded?[['Готовые столбы (ввод)',String(d.existingPosts)],['Установка опор',d.installType]]:[]),['Балки уже имеются',yn(d.beamsExisting)],['Подъём дуги',d.riseMm+' мм'],['Высота фермы',d.trussHeightMm+' мм'],['Свес фермы',d.overhangMm+' мм'],['Монтаж',scope(d.installationScope)]];
 }
 return [];
}
export function prepareProposal(items){
 const rows=readBasket(items);
 if(!Array.isArray(items)||!rows.length||rows.length!==items.length)throw Error('Проверьте все изделия черновика');
 const lines=rows.map(row=>{
  const q=basketLine(row.kind,row.draft);
  const imageName=row.kind==='artGates'?ART_GATE_CATALOG.find(r=>r.article===q.draft.article)?.images[0]||null:null;
  return {id:row.id,kind:row.kind,title:q.draft.forgedFrame?FORGED_FRAME_LABEL:PRODUCT_TYPES.find(p=>p.id===row.kind).label,summary:q.summary,details:specs(row.kind,q.draft),imageName,priceRub:null,warning:q.warning};
 });
 return {version:1,status:'internalDraft',lines,totalRub:null,canIssue:false,canReleaseProduction:false,checks:['Подтвердить цену каждого изделия по действующим тарифам','Уточнить цвет, покрытие и направление открывания, где применимо','Проверить общие опоры, монтаж и доставку','Согласовать размеры и комплектацию с клиентом','Заключить договор и зафиксировать его версию перед выпуском ТЗ']};
}
export function mountProposalPreparation(root,items,{quoteProvider,referenceOnly=false}={}){
 root.replaceChildren();
 let p;try{p=prepareProposal(items)}catch(e){root.textContent=e.message;return}
 const intro=document.createElement('p');intro.textContent='Внутренняя комплектация';root.append(intro);
 for(const line of p.lines){
  const section=document.createElement('section');section.className='kd-v2-card';section.dataset.proposalLine=line.id;
  const title=document.createElement('h3');title.textContent=line.title;section.append(title);
  if(line.imageName){const image=document.createElement('img');image.src='../catalog/'+line.imageName;image.onerror=()=>{image.onerror=null;image.src='../assets/catalog/'+line.imageName};image.alt=line.summary;image.loading='lazy';image.style.cssText='display:block;max-width:100%;max-height:180px;object-fit:contain';section.append(image)}
  for(const [name,value] of line.details){const row=document.createElement('p');row.textContent=name+': '+value;section.append(row)}
  if(line.warning){const w=document.createElement('p');w.textContent=line.warning;section.append(w)}
  const price=document.createElement('p');price.dataset.proposalPrice=line.id;price.textContent='Цена не подтверждена';section.append(price);root.append(section)
 }
 const summary=document.createElement('details');summary.dataset.proposalChecks='';const heading=document.createElement('summary');heading.textContent='Перед оформлением';summary.append(heading);
 for(const check of p.checks){const row=document.createElement('p');row.textContent='• '+check;summary.append(row)}
 const status=document.createElement('p');status.dataset.proposalStatus='';status.textContent='Выпуск КП и ТЗ заблокирован.';summary.append(status);root.append(summary);
 const controls=document.createElement('div'),button=document.createElement('button'),message=document.createElement('p');
 button.type='button';button.className='kd-v2-action';button.dataset.proposalQuote='';button.textContent=referenceOnly?'Проверить учебные эталоны':'Проверить цены по тарифам';button.disabled=typeof quoteProvider!=='function';
 message.dataset.proposalQuoteStatus='';message.setAttribute('role','status');message.textContent=button.disabled?'Серверный расчёт пока не подключён.':referenceOnly?'Учебные эталоны · не коммерческое предложение. Цены не сохраняются.':'Цена пересчитывается по сохранённой комплектации.';
 controls.append(button,message);root.append(controls);
 const snapshot=structuredClone(items),prices=new Map([...root.querySelectorAll('[data-proposal-price]')].map(el=>[el.dataset.proposalPrice,el]));
 const money=n=>new Intl.NumberFormat('ru-RU').format(n)+' ₽';
 button.onclick=async()=>{
  if(button.disabled)return;
  button.disabled=true;message.textContent=referenceOnly?'Проверка учебных эталонов…':'Проверка тарифов…';
  for(const el of prices.values())el.textContent='Цена не подтверждена';
  try{
   const q=await requestEstimate(snapshot,quoteProvider,{referenceOnly});
   if(!button.isConnected)return;
   for(const line of q.lines){
    const el=prices.get(line.id);
    if(!el)continue;
    el.textContent=line.status==='calculated'?(referenceOnly?'Учебный эталон: ':'Расчёт по импортированным тарифам: ')+money(line.priceRub)+(referenceOnly?' · не коммерческое предложение':' (без доставки; требуется утверждение)'+(line.importedAt?' · импорт '+line.importedAt.slice(0,10):'')+(line.engineeringPending?' · требуется инженерная проверка':'')):line.message;
   }
   message.textContent=(referenceOnly?'Учебный режим. ':'')+'Рассчитано '+q.calculatedCount+' из '+q.lines.length+'. '+(q.calculatedSubtotalRub===null?'Нет рассчитанных цен.':(referenceOnly?'Сумма учебных эталонов: ':'Сумма рассчитанных позиций: ')+money(q.calculatedSubtotalRub)+'. ')+'Общий итог не утверждён.';
  }catch(e){if(button.isConnected)message.textContent=e.message||'Расчёт недоступен'}
  finally{if(button.isConnected)button.disabled=false}
 };

}
