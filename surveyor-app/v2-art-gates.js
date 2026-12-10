import {mountSheetSpecFields,normalizeSheetSpec} from './v2-sheet-spec.js';
import {formatMetres,parseMetres,dimensionInputAttrs,displayDimension,readDimension,measuredMetres,measuredSize} from './v2-dimension-units.js';
const METRE_FIELDS=["gateWidthMm","gateHeightMm","wicketWidthMm","wicketHeightMm"];
// Read-only snapshot of the active repository catalog (prices.js 18b0bf225ae115e0c77f7a5b9d77c9a900b4c054).
// Standard prices are historical UI fallback values, never authoritative live quotes.
// No raw costs or formula inputs are copied. Gallery order synchronized with catalog-images.js on 03.12.2026.
export const ART_GATE_SOURCE_DATE='2026-09-01';
export const ART_GATE_STANDARD=Object.freeze({gateWidthMm:3400,gateHeightMm:1800,wicketWidthMm:1000,wicketHeightMm:1800});
export const ART_GATE_CATALOG=Object.freeze([
  {
    "article": "Арт.6",
    "standardSnapshotRub": 56600,
    "images": [
      "art-6-1.webp",
      "art-6-2.webp",
      "art-6-3.webp"
    ]
  },
  {
    "article": "Арт.18",
    "standardSnapshotRub": 59800,
    "images": [
      "art-18-2.webp",
      "art-18-1.webp",
      "art-18-3.webp"
    ]
  },
  {
    "article": "Арт.31",
    "standardSnapshotRub": 65200,
    "images": [
      "art-31-1.webp",
      "art-31-2.webp",
      "art-31-3.webp"
    ]
  },
  {
    "article": "Арт.28",
    "standardSnapshotRub": 74400,
    "images": [
      "art-28-1.webp",
      "art-28-2.webp",
      "art-28-3.webp"
    ]
  },
  {
    "article": "Арт.15",
    "standardSnapshotRub": 75400,
    "images": [
      "art-15-2.webp",
      "art-15-1.webp",
      "art-15-3.webp"
    ]
  },
  {
    "article": "Арт.30",
    "standardSnapshotRub": 76300,
    "images": [
      "art-30-1.webp",
      "art-30-2.webp",
      "art-30-3.webp"
    ]
  },
  {
    "article": "Арт.38",
    "standardSnapshotRub": 76500,
    "images": [
      "art-38-2.webp",
      "art-38-3.webp"
    ]
  },
  {
    "article": "Арт.9",
    "standardSnapshotRub": 80000,
    "images": [
      "art-9-1.webp",
      "art-9-2.webp",
      "art-9-3.webp"
    ]
  },
  {
    "article": "Арт.22-2",
    "standardSnapshotRub": 80400,
    "images": [
      "art-22-2-3.webp",
      "art-22-2-2.webp"
    ]
  },
  {
    "article": "Арт.21",
    "standardSnapshotRub": 81600,
    "images": [
      "art-21-2.webp",
      "art-21-3.webp",
      "art-21-1.webp"
    ]
  },
  {
    "article": "Арт.29",
    "standardSnapshotRub": 82400,
    "images": [
      "art-29-1.webp",
      "art-29-2.webp"
    ]
  },
  {
    "article": "Арт.14",
    "standardSnapshotRub": 82500,
    "images": [
      "art-14-2.webp",
      "art-14-1.webp",
      "art-14-3.webp"
    ]
  },
  {
    "article": "Арт.36",
    "standardSnapshotRub": 85200,
    "images": [
      "art-36-1.webp",
      "art-36-2.webp",
      "art-36-3.webp"
    ]
  },
  {
    "article": "Арт.24",
    "standardSnapshotRub": 86000,
    "images": [
      "art-24-1.webp",
      "art-24-2.webp",
      "art-24-3.webp"
    ]
  },
  {
    "article": "Арт.1",
    "standardSnapshotRub": 87200,
    "images": [
      "art-1-3.webp",
      "art-1-1.webp",
      "art-1-2.webp"
    ]
  },
  {
    "article": "Арт.12",
    "standardSnapshotRub": 88400,
    "images": [
      "art-12-2.webp",
      "art-12-1.webp",
      "art-12-3.webp"
    ]
  },
  {
    "article": "Арт.32",
    "standardSnapshotRub": 89700,
    "images": [
      "art-32-2.webp",
      "art-32-1.webp",
      "art-32-3.webp"
    ]
  },
  {
    "article": "Арт.17С",
    "standardSnapshotRub": 90000,
    "images": [
      "art-17s-3.webp",
      "art-17s-1.webp",
      "art-17s-2.webp"
    ]
  },
  {
    "article": "Арт.4",
    "standardSnapshotRub": 90100,
    "images": [
      "art-4-1.webp"
    ]
  },
  {
    "article": "Арт.33",
    "standardSnapshotRub": 90500,
    "images": [
      "art-33-1.webp",
      "art-33-2.webp",
      "art-33-3.webp"
    ]
  },
  {
    "article": "Арт.46",
    "standardSnapshotRub": 90800,
    "images": [
      "art-46-3.webp",
      "art-46-1.webp",
      "art-46-2.webp"
    ]
  },
  {
    "article": "Арт.27",
    "standardSnapshotRub": 91500,
    "images": [
      "art-27-3.webp",
      "art-27-1.webp",
      "art-27-2.webp"
    ]
  },
  {
    "article": "Арт.8",
    "standardSnapshotRub": 92600,
    "images": [
      "art-8-3.webp",
      "art-8-1.webp",
      "art-8-2.webp"
    ]
  },
  {
    "article": "Арт.16",
    "standardSnapshotRub": 93400,
    "images": [
      "art-16-1.webp",
      "art-16-2.webp",
      "art-16-3.webp"
    ]
  },
  {
    "article": "Арт.7",
    "standardSnapshotRub": 138500,
    "images": [
      "art-7-1.webp"
    ]
  },
  {
    "article": "Арт.34",
    "standardSnapshotRub": 95100,
    "images": [
      "art-34-1.webp"
    ]
  },
  {
    "article": "Арт.23С",
    "standardSnapshotRub": 95300,
    "images": [
      "art-23s-1.webp",
      "art-23s-2.webp",
      "art-23s-3.webp"
    ]
  },
  {
    "article": "Арт.25",
    "standardSnapshotRub": 97500,
    "images": [
      "art-25-1.webp",
      "art-25-2.webp"
    ]
  },
  {
    "article": "Арт.10",
    "standardSnapshotRub": 97600,
    "images": [
      "art-10-2.webp",
      "art-10-1.webp",
      "art-10-3.webp"
    ]
  },
  {
    "article": "Арт.35",
    "standardSnapshotRub": 98000,
    "images": [
      "art-35-3.webp",
      "art-35-1.webp",
      "art-35-2.webp"
    ]
  },
  {
    "article": "Арт.37",
    "standardSnapshotRub": 99500,
    "images": [
      "art-37-1.webp"
    ]
  },
  {
    "article": "Арт.9-3",
    "standardSnapshotRub": 102200,
    "images": [
      "art-9-3-1.webp",
      "art-9-3-2.webp",
      "art-9-3-3.webp"
    ]
  },
  {
    "article": "Арт.13",
    "standardSnapshotRub": 106100,
    "images": [
      "art-13-1.webp",
      "art-13-2.webp"
    ]
  },
  {
    "article": "Арт.11",
    "standardSnapshotRub": 107000,
    "images": [
      "art-11-1.webp"
    ]
  },
  {
    "article": "Арт.20",
    "standardSnapshotRub": 110200,
    "images": [
      "art-20-1.webp",
      "art-20-2.webp",
      "art-20-3.webp"
    ]
  },
  {
    "article": "Арт.2",
    "standardSnapshotRub": 121000,
    "images": [
      "art-2-1.webp",
      "art-2-2.webp",
      "art-2-3.webp"
    ]
  },
  {
    "article": "Арт.3",
    "standardSnapshotRub": 143900,
    "images": [
      "art-3-1.webp",
      "art-3-2.webp",
      "art-3-3.webp"
    ]
  },
  {
    "article": "Арт.5",
    "standardSnapshotRub": 155500,
    "images": [
      "art-5-3.webp",
      "art-5-2.webp",
      "art-5-1.webp"
    ]
  }
].map(r=>Object.freeze({...r,images:Object.freeze(r.images)})));

export function findArtGates(query=''){
 const normalize=s=>String(s).toLowerCase().replace(/c/g,'с').replace(/^\s*арт\.?\s*/u,'').trim();
 const q=normalize(query);
 return ART_GATE_CATALOG.filter(row=>normalize(row.article).includes(q));
}
const ART_LIMITS=Object.freeze({gateWidthMm:[800,8000],gateHeightMm:[1000,3000],wicketWidthMm:[700,2500],wicketHeightMm:[1000,3000]});
export function artGateRequest(article,dimensions={},options={}){
 if(!ART_GATE_CATALOG.some(x=>x.article===article))throw Error('Артикул отсутствует в каталоге');
 const request={article};
 for(const [key,[min,max]] of Object.entries(ART_LIMITS)){
  const raw=dimensions[key]??ART_GATE_STANDARD[key],v=Number(raw);
  if((typeof raw!=='string'&&typeof raw!=='number')||String(raw).trim()===''||!Number.isSafeInteger(v)||v<min||v>max)throw Error('Проверьте размеры: '+measuredMetres(min)+'–'+measuredMetres(max)+' м');
  request[key]=v;
 }
 for(const key of ['installation','posts']){
  const value=options[key]??false;
  if(typeof value!=='boolean')throw Error('Некорректная комплектация');
  request[key]=value;
 }
 return request;
}
// Validate a server reply against the exact request, copy only customer-safe fields.
export function artGateVerifiedQuote(request,reply){
 const expected=artGateRequest(request.article,request,request),q=reply?.quote;
 if(q?.version!==1||q.kind!=='artGate'||q.article!==expected.article||q.deliveryPending!==true||typeof q.tariffRevision!=='string'||!/^[a-f0-9]{64}$/.test(q.tariffRevision)||typeof q.calculatedAt!=='string'||!Number.isFinite(Date.parse(q.calculatedAt)))throw Error('Некорректный ответ сервера');
 for(const key of Object.keys(expected).filter(k=>k!=='article'))if(q.configuration?.[key]!==expected[key])throw Error('Параметры ответа не совпадают с запросом');
 const prices={};
 for(const key of ['product','installation','posts','total']){
  const v=q.prices?.[key];if(!Number.isSafeInteger(v)||v<0)throw Error('Некорректная сумма');prices[key]=v;
 }
 if(prices.product<=0||prices.total!==prices.product+prices.installation+prices.posts||!expected.installation&&prices.installation!==0||!expected.posts&&prices.posts!==0)throw Error('Некорректная комплектация цены');
 return {version:1,kind:'artGate',article:expected.article,configuration:Object.fromEntries(Object.entries(expected).filter(([k])=>k!=='article')),prices,deliveryPending:true,tariffRevision:q.tariffRevision,calculatedAt:q.calculatedAt};
}

// Build an allowlisted customer-only draft from an exact, validated server reply.
// Not an authorization token: the future persistence endpoint must recheck it server-side.
export function buildArtGateCalculation(request,reply,id,now=new Date().toISOString()){
 if(reply?.referenceOnly!==undefined&&reply.referenceOnly!==false)throw Error('Учебный эталон нельзя сохранить как расчёт');
 if(Object.hasOwn(reply??{},'pricingBasis'))throw Error('Для выбранной комплектации требуется сохранение полной спецификации');
 const q=artGateVerifiedQuote(request,reply),c=q.configuration;
 return {id,type:'artGate',title:'Кованые ворота · '+q.article,total:q.prices.total,
   summary:q.article+' · ворота '+measuredSize(c.gateWidthMm,c.gateHeightMm)+' · калитка '+measuredSize(c.wicketWidthMm,c.wicketHeightMm),
   createdAt:now,updatedAt:now,payload:{category:'artGate',article:q.article,configuration:c,prices:q.prices,deliveryPending:true,tariffRevision:q.tariffRevision,calculatedAt:q.calculatedAt}};
}

export function artGateSnapshot(article,dimensions={}){
 const model=ART_GATE_CATALOG.find(x=>x.article===article);
 const {article:unused,installation,posts,...configuration}=artGateRequest(article,dimensions);
 if(!model)throw Error('Артикул отсутствует в каталоге');
 const standard=Object.keys(ART_GATE_STANDARD).every(k=>configuration[k]===ART_GATE_STANDARD[k]);
 return {article,configuration,standard,referenceRub:standard?model.standardSnapshotRub:null,verified:false};
}

// Optional, explicitly selected coating for finished article gates. This is
// configuration only; it is not a tariff or approval of a drawing.
export function normalizeArtGatePaint(value){
 if(value===undefined||value===null)return null;
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['mode','color'].includes(k))||!['none','paint','lacquer'].includes(value.mode))throw Error('Проверьте покраску');
 if(value.color!==undefined&&(typeof value.color!=='string'||value.color.length>80))throw Error('Проверьте цвет металла');
 if(value.mode==='none'){if(value.color?.trim())throw Error('Цвет без покраски');return {mode:'none'}}
 const color=value.color?.trim();
 return {mode:value.mode,...(color?{color}:{})};
}
// Opt-in for the finished product. Never infer legacy configuration or rates.
export function normalizeArtGateHardware(value){
 if(value===undefined||value===null)return null;
 if(value!=='standard')throw Error('Проверьте фурнитуру готовых ворот');
 return value;
}
// Versioned Art.6 pilot. Only the complete matching standard kit shares
// the existing dimension-only Excel price; no alternate formula is introduced.
export function supportsPatternPosition(article){return ['Арт.6','Арт.18'].includes(article)}
export function normalizePatternPosition(article,value){
 if(value===undefined||value==='standard')return undefined;
 if(value==='center-v1'&&supportsPatternPosition(article))return value;
 throw Error('Расположение узора не подходит артикулу');
}

export function artGatePricingBasis(draft){
 const markers=['forgedFrame','fill','sheetSpec','paintSpec','hardwareSpec'];
 if(!draft||typeof draft!=='object'||Array.isArray(draft))return null;
 // A centered ornament changes the drawing, not the approved Art.6 Excel price.
 // Require the complete matching kit; never fall back to dimension-only pricing.
 const centered=draft.patternPosition==='center-v1'&&draft.article==='Арт.6';
 if(draft.patternPosition!==undefined&&draft.patternPosition!=='standard'&&!centered)return null;
 if(!markers.some(k=>Object.hasOwn(draft,k)))return centered?null:undefined;
 if(draft.article!=='Арт.6'||Object.hasOwn(draft,'forgedFrame')||draft.fill!=='sheet'||draft.hardwareSpec!=='standard')return null;
 const s=draft.sheetSpec,p=draft.paintSpec,object=v=>v&&typeof v==='object'&&!Array.isArray(v);
 if(!object(s)||Object.keys(s).some(k=>!['material','profile','thicknessMm','color'].includes(k))||s.material!=='profileSheet'||typeof s.profile!=='string'||!/^[СC]10$/iu.test(s.profile)||s.thicknessMm!==0.5)return null;
 if(Object.hasOwn(s,'color')&&(typeof s.color!=='string'||!/^шоколад$/iu.test(s.color)))return null;
 if(!object(p)||Object.keys(p).some(k=>!['mode','color'].includes(k))||p.mode!=='lacquer')return null;
 if(Object.hasOwn(p,'color')&&(typeof p.color!=='string'||!/^(?:ч[её]рный|шоколад)$/iu.test(p.color)))return null;
 return {policy:'art6-standard-v1',fill:'sheet',sheetSpec:{material:s.material,profile:s.profile,thicknessMm:s.thicknessMm,...(Object.hasOwn(s,'color')?{color:s.color}:{})},paintSpec:{mode:p.mode,...(Object.hasOwn(p,'color')?{color:p.color}:{})},hardwareSpec:'standard',...(centered?{patternPosition:'center-v1'}:{})};
}
export function artGatePaintLabel(value){
 const p=normalizeArtGatePaint(value);
 if(!p)return '';
 if(p.mode==='none')return 'Без покраски';
 return (p.color||'Цвет уточнить')+' · '+(p.mode==='lacquer'?'с лаком':'без лака');
}
export const FORGED_FRAME_LABEL='Каркасы кованых ворот';
export const FORGED_PRODUCT_LABELS=Object.freeze({set:'Ворота с калиткой',gate:'Только ворота',wicket:'Только калитка'});
export const FORGED_HARDWARE_LABELS=Object.freeze({gateHinges:'Петли ворот',wicketHinges:'Петли калитки',lock:'Замок',closures:'Задние закрывашки'});
export const FORGED_MODE_LABELS=Object.freeze({none:'Нет',loose:'Отдельно',installed:'Установлено'});
export function normalizeForgedHardware(product,selection={}){
 const keys=['gateHinges','wicketHinges','lock','closures'];
 if(!selection||typeof selection!=='object'||Array.isArray(selection)||Object.keys(selection).some(k=>!keys.includes(k)))throw Error('Неизвестная опция фурнитуры');
 const out={};
 for(const k of keys){
  const mode=Object.hasOwn(selection,k)?selection[k]:'none';
  if(!['none','loose','installed'].includes(mode))throw Error('Некорректный режим фурнитуры');
  if(mode!=='none'&&(product==='gate'&&['wicketHinges','lock'].includes(k)||product==='wicket'&&['gateHinges','closures'].includes(k)))throw Error('Фурнитура не подходит изделию');
  out[k]=mode;
 }
 return out;
}

export function normalizeForgedFrame(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['version','product','hardware','paint'].includes(k))||value.version!==1||!Object.hasOwn(FORGED_PRODUCT_LABELS,value.product)||typeof value.paint!=='boolean'||!value.hardware)throw Error('Проверьте комплектацию кованого каркаса');
 return {version:1,product:value.product,paint:value.paint,hardware:normalizeForgedHardware(value.product,value.hardware)};
}

const money=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:0}).format(n)+' ₽';
const img=name=>'../catalog/'+name;
// Built site publishes /catalog; repository-only test server may expose /assets/catalog.
function setArtPhoto(picture,name){picture.onerror=()=>{picture.onerror=null;picture.src='../assets/catalog/'+name};picture.src=img(name);}
export function mountArtGateCatalog(root,{onBack,onLegacy,draft,onDraft,onQuote,renderDimensions,frameMode=false,referenceQuote=false}={}){
 const forged=frameMode||draft?.forgedFrame!==undefined;
 let frame=forged?normalizeForgedFrame(draft?.forgedFrame??{version:1,product:'set',paint:false,hardware:{}}):null;
 if(forged)onQuote=null;
 const currentFrame=()=>forged?{forgedFrame:normalizeForgedFrame(frame)}:{};
 const showGate=()=>!forged||frame.product!=='wicket',showWicket=()=>!forged||frame.product!=='gate';
 let selected=ART_GATE_CATALOG.find(x=>x.article===draft?.article)||null;
 let dimensions={...ART_GATE_STANDARD,...draft?.dimensions};
 let patternPosition=selected?normalizePatternPosition(selected.article,draft?.patternPosition):undefined;
 const currentPattern=()=>patternPosition?{patternPosition}:{};
 const fillState={fill:forged?(draft?.fill==='sheet'?'sheet':'open'):['sheet','open','other'].includes(draft?.fill)?draft.fill:'unknown',sheetSpec:draft?.sheetSpec};
 let paintSpec=forged?null:normalizeArtGatePaint(draft?.paintSpec);
 let hardwareSpec=forged?null:normalizeArtGateHardware(draft?.hardwareSpec);
 let query='',options={installation:draft?.options?.installation===true,posts:draft?.options?.posts===true},revision=0;
 root.innerHTML='<section class="kd-product-editor" aria-label="Каталог кованых ворот"><button type="button" class="kd-v2-action" data-art-back>← К каталогу</button><h3>Кованые ворота и калитки</h3><p class="kd-v2-note">38 активных артикулов из каталога сайта. Справочные цены стандартного комплекта — снимок от 01.09.2026, без монтажа, столбов и доставки. Не актуальная смета.</p><div class="kd-v2-card" data-art-selection hidden></div><label><span>Поиск артикула</span><input data-art-search type="search" placeholder="Например, 6 или 17С" autocomplete="off"></label><div data-art-count class="kd-v2-note"></div><div class="kd-v2-grid two" data-art-list></div><div role="status"><button class="kd-v2-action" type="button" data-v2-action="measure">Перейти к действующему замеру</button><small>Старый калькулятор доступен в обычном приложении; в изолированной телефонной копии внешние калькуляторы отключены.</small></div></section>';
 if(forged){
  const section=root.querySelector('section');section.setAttribute('aria-label',FORGED_FRAME_LABEL);
  section.querySelector('h3').textContent=FORGED_FRAME_LABEL;
  section.querySelector('.kd-v2-note').textContent='38 дизайнов из общего каталога. Фото готового образца. Цена каркаса и производственная спецификация пока не подтверждены.';
  section.querySelector('[data-v2-action="measure"]')?.parentElement.remove();
 }
 if(referenceQuote&&!forged){
  const notice=document.createElement('p');notice.className='kd-v2-note';notice.dataset.artReferenceNotice='';notice.textContent='Учебный режим: только 16 контрольных размеров, без монтажа, столбов и доставки. Не коммерческое предложение.';root.querySelector('[data-art-selection]').before(notice);
 }
 const list=root.querySelector('[data-art-list]'),detail=root.querySelector('[data-art-selection]');
 function renderList(){
  const rows=findArtGates(query);
  root.querySelector('[data-art-count]').textContent='Найдено: '+rows.length;
  list.replaceChildren();
  for(const row of rows){
   const b=document.createElement('button');b.type='button';b.className='kd-v2-card';b.dataset.artArticle=row.article;b.setAttribute('aria-pressed',String(row.article===selected?.article));b.style.cssText='padding:8px;text-align:left;display:grid;gap:5px;align-content:start';
   const picture=document.createElement('img');setArtPhoto(picture,row.images[0]);picture.alt=row.article;picture.loading='lazy';picture.style.cssText='width:100%;aspect-ratio:4/3;object-fit:contain;border-radius:6px;background:#eee';
   const title=document.createElement('b');title.textContent=row.article;
   const price=document.createElement('small');price.textContent=forged?'Каркас · цена не подтверждена':money(row.standardSnapshotRub)+' · справочно';
   b.append(picture,title,price);list.append(b);
  }
 }
 function pricingDraft(){
  const request=artGateRequest(selected.article,dimensions,options),{article,installation,posts,...size}=request;
  const out={article,dimensions:size,options:{installation,posts},...currentFrame(),...currentPattern(),...(paintSpec?{paintSpec:{...paintSpec}}:{}),...(hardwareSpec?{hardwareSpec}:{}),...(fillState.fill==='unknown'?{}:{fill:fillState.fill})};
  if(fillState.fill==='sheet'&&fillState.sheetSpec){const spec=normalizeSheetSpec(fillState.sheetSpec,'profileSheet');if(spec)out.sheetSpec=spec;}
  return out;
 }
 function quoteAllowed(){try{return !forged&&!!onQuote&&artGatePricingBasis(pricingDraft())!==null}catch{return false}}
 function renderPrice(){
  revision++;
  const price=detail.querySelector('[data-art-price]');
  try{const q=artGateSnapshot(selected.article,dimensions);price.textContent=forged?'Цена каркаса не рассчитана: требуется утверждённая спецификация и тарифы.':q.standard?'Справочная цена: '+money(q.referenceRub)+' · не подтверждена на текущую дату':'Нестандартный размер: нужна актуальная формула расчёта. Цена не подставляется.';}
  catch(e){price.textContent=e.message;}
  if(patternPosition==='center-v1')price.textContent+=forged?' · Узор по центру: чертёж и себестоимость требуют проверки.':quoteAllowed()?' · Узор по центру: цена по Excel без доплаты. Чертёж требует проверки.':' · Узор по центру: подтвердите комплектацию для расчёта цены. Чертёж требует проверки.';
  const button=detail.querySelector('[data-art-calculate]');
  if(button)button.disabled=!quoteAllowed();
  detail.querySelector('[data-art-result]')?.replaceChildren();
  const live=detail.querySelector('[data-art-live-details]');
  if(live?.open)renderDimensions(live.querySelector('[data-art-live-sheet]'),{article:selected.article,dimensions,options,...currentFrame(),...currentPattern()});
  onDraft?.({article:selected.article,dimensions:{...dimensions},options:{...options},...currentFrame(),...currentPattern(),...(paintSpec?{paintSpec:{...paintSpec}}:{}),...(hardwareSpec?{hardwareSpec}:{}),...(fillState.fill==='unknown'?{}:{fill:fillState.fill}),...(fillState.fill==='sheet'&&fillState.sheetSpec?{sheetSpec:{...fillState.sheetSpec}}:{})});
 }
 function renderSelection(){
  detail.hidden=!selected;if(!selected)return;
  detail.replaceChildren();
  const heading=document.createElement('h3');heading.textContent=selected.article;detail.append(heading);
  const gallery=document.createElement('div');gallery.className='kd-v2-grid two';
  for(const name of selected.images){const picture=document.createElement('img');setArtPhoto(picture,name);picture.alt=selected.article;picture.style.cssText='width:100%;aspect-ratio:4/3;object-fit:contain;background:#eee;border-radius:6px';gallery.append(picture);}
  detail.append(gallery);
  if(forged){
   const label=document.createElement('label'),caption=document.createElement('span'),select=document.createElement('select');
   caption.textContent='Изделие';select.dataset.forgedProduct='';
   for(const [key,name] of Object.entries(FORGED_PRODUCT_LABELS))select.add(new Option(name,key));
   select.value=frame.product;label.append(caption,select);detail.append(label);
   select.onchange=()=>{
    const product=select.value,hardware={...frame.hardware};
    if(product==='gate'){hardware.wicketHinges=hardware.lock='none';dimensions.wicketWidthMm=ART_GATE_STANDARD.wicketWidthMm;dimensions.wicketHeightMm=ART_GATE_STANDARD.wicketHeightMm}
    if(product==='wicket'){hardware.gateHinges=hardware.closures='none';dimensions.gateWidthMm=ART_GATE_STANDARD.gateWidthMm;dimensions.gateHeightMm=ART_GATE_STANDARD.gateHeightMm}
    frame=normalizeForgedFrame({...frame,product,hardware});renderSelection();
   };
  }
  const grid=document.createElement('div');grid.className='kd-product-grid';
  for(const [key,label] of [['gateWidthMm','Ширина ворот, мм'],['gateHeightMm','Высота ворот, мм'],['wicketWidthMm','Ширина калитки, мм'],['wicketHeightMm','Высота калитки, мм']]){
   if(key.startsWith('gate')&&!showGate()||key.startsWith('wicket')&&!showWicket())continue;
   const l=document.createElement('label'),s=document.createElement('span'),i=document.createElement('input');s.textContent=label.replace('мм','м');i.type='text';i.maxLength=18;i.inputMode='decimal';i.dataset.dimensionUnit='m';i.dataset.artField=key;i.value=formatMetres(dimensions[key]);l.append(s,i);grid.append(l);
  }
  detail.append(grid);
  if(supportsPatternPosition(selected.article)){
   const label=document.createElement('label'),caption=document.createElement('span'),select=document.createElement('select');
   caption.textContent='Расположение узора';select.dataset.artPatternPosition='';
   select.add(new Option('Стандартное','standard'));select.add(new Option('По центру','center-v1'));
   select.value=patternPosition??'standard';label.append(caption,select);detail.append(label);
   const note=document.createElement('small');note.dataset.artPatternNote='';
   note.textContent='По внутренней высоте у петель, на воротах и калитке. Чертёж варианта требует проверки.';detail.append(note);
   select.onchange=()=>{patternPosition=normalizePatternPosition(selected.article,select.value);renderPrice()};
  }
  if(renderDimensions){
   const live=document.createElement('details');live.dataset.artLiveDetails='';
   const summary=document.createElement('summary');summary.textContent='Размерный чертёж';
   const sheet=document.createElement('div');sheet.dataset.artLiveSheet='';live.append(summary,sheet);detail.append(live);
   live.addEventListener('toggle',()=>{if(live.open)renderDimensions(sheet,{article:selected.article,dimensions,options,...currentFrame(),...currentPattern()});else sheet.replaceChildren()});
  }
  const price=document.createElement('p');price.dataset.artPrice='';price.setAttribute('aria-live','polite');detail.append(price);
  if(forged){
   const extra=document.createElement('details'),title=document.createElement('summary');title.textContent='Дополнительная комплектация';extra.append(title);
   extra.open=frame.paint||Object.values(frame.hardware).some(m=>m!=='none');
   for(const [key,name] of Object.entries(FORGED_HARDWARE_LABELS)){
    if(!showGate()&&['gateHinges','closures'].includes(key)||!showWicket()&&['wicketHinges','lock'].includes(key))continue;
    const label=document.createElement('label'),span=document.createElement('span'),select=document.createElement('select');
    span.textContent=name;select.dataset.forgedHardware=key;
    for(const [mode,label] of Object.entries(FORGED_MODE_LABELS))select.add(new Option(label,mode));
    select.value=frame.hardware[key];label.append(span,select);extra.append(label);
    select.onchange=()=>{frame=normalizeForgedFrame({...frame,hardware:{...frame.hardware,[key]:select.value}});renderPrice()};
   }
   const label=document.createElement('label'),check=document.createElement('input'),span=document.createElement('span');
   label.className='kd-product-check';check.type='checkbox';check.dataset.forgedPaint='';check.checked=frame.paint;span.textContent='Покраска';label.append(check,span);extra.append(label);detail.append(extra);
   check.onchange=()=>{frame=normalizeForgedFrame({...frame,paint:check.checked});renderPrice()};
  }
  for(const [key,label] of [['installation','Монтаж'],['posts','Новые усиленные столбы']]){
   const l=document.createElement('label'),i=document.createElement('input'),s=document.createElement('span');l.className='kd-product-check';i.type='checkbox';i.dataset.artOption=key;i.checked=options[key];s.textContent=label;l.append(i,s);detail.append(l);
  }
  if(!forged){
   if(selected.article==='Арт.6'){
    const preset=document.createElement('button');preset.type='button';preset.className='kd-v2-action';preset.dataset.artStandardKit='';preset.textContent='Стандартный комплект Excel · С10 0,5 мм, с лаком';detail.append(preset);
    const explanation=document.createElement('small');explanation.textContent='Заменяет заполнение, покраску и фурнитуру на стандартные; совместимые цвета сохраняются. Размеры и услуги не меняются.';detail.append(explanation);
    preset.onclick=()=>{
     const sheetColor=typeof fillState.sheetSpec?.color==='string'&&/^шоколад$/iu.test(fillState.sheetSpec.color)?fillState.sheetSpec.color:null;
     const metalColor=typeof paintSpec?.color==='string'&&/^(?:ч[её]рный|шоколад)$/iu.test(paintSpec.color)?paintSpec.color:null;
     fillState.fill='sheet';fillState.sheetSpec={material:'profileSheet',profile:'С10',thicknessMm:0.5,...(sheetColor?{color:sheetColor}:{})};
     paintSpec={mode:'lacquer',...(metalColor?{color:metalColor}:{})};hardwareSpec='standard';renderSelection();
    };
   }
   const hardwareLabel=document.createElement('label'),hardwareCaption=document.createElement('span'),hardware=document.createElement('select');
   hardwareCaption.textContent='Фурнитура';hardware.dataset.artHardwareSpec='';
   hardware.add(new Option('Уточнить','unknown'));hardware.add(new Option('Стандартный комплект','standard'));
   hardware.value=hardwareSpec??'unknown';hardwareLabel.append(hardwareCaption,hardware);detail.append(hardwareLabel);
   hardware.onchange=()=>{hardwareSpec=hardware.value==='unknown'?null:normalizeArtGateHardware(hardware.value);renderPrice()};
   const label=document.createElement('label'),caption=document.createElement('span'),select=document.createElement('select');
   caption.textContent='Покраска металла';select.dataset.artPaintMode='';
   for(const [key,name] of [['unknown','Уточнить'],['none','Без покраски'],['paint','Без лака'],['lacquer','С лаком']])select.add(new Option(name,key));
   select.value=paintSpec?.mode??'unknown';label.append(caption,select);detail.append(label);
   const colorLabel=document.createElement('label'),colorCaption=document.createElement('span'),color=document.createElement('input');
   colorCaption.textContent='Цвет металла';color.type='text';color.maxLength=80;color.dataset.artPaintColor='';color.value=paintSpec?.color??'';
   colorLabel.hidden=!paintSpec||paintSpec.mode==='none';colorLabel.append(colorCaption,color);detail.append(colorLabel);
   select.onchange=()=>{paintSpec=select.value==='unknown'?null:normalizeArtGatePaint({mode:select.value,...(select.value==='none'?{}:{color:color.value})});if(!paintSpec||paintSpec.mode==='none')color.value='';colorLabel.hidden=!paintSpec||paintSpec.mode==='none';renderPrice()};
   color.oninput=()=>{if(paintSpec&&paintSpec.mode!=='none'){paintSpec=normalizeArtGatePaint({mode:paintSpec.mode,color:color.value});renderPrice()}};
  }
  const label=document.createElement('label'),caption=document.createElement('span'),fill=document.createElement('select');caption.textContent='Заполнение · для комплектации';fill.dataset.artFill='';
  for(const [v,t] of (forged?[['open','Без заполнения']]:[['unknown','Уточнить'],['sheet','Профнастил'],['open','Без заполнения'],['other','Другое заполнение']]))fill.add(new Option(t,v));
   // Preserve the saved value for review, but do not offer it for new forged frames.
   if(forged&&fillState.fill==='sheet'){const legacy=new Option('Профнастил · прежняя комплектация','sheet');legacy.disabled=true;fill.add(legacy);}
   fill.value=fillState.fill;label.append(caption,fill);detail.append(label);
  const note=document.createElement('small');note.textContent=!forged&&selected.article==='Арт.6'?'Цена Excel доступна для стандартного комплекта. Другие характеристики сохраняются, но требуют отдельной проверки цены.':'Заполнение, покраска и фурнитура сохраняются в черновике. Формула цены по этим параметрам пока не подтверждена.';detail.append(note);
  const refreshSheetSpec=mountSheetSpecFields(detail,{kind:'artGates',state:fillState,onChange:renderPrice});
  fill.onchange=()=>{if(forged&&fill.value!=='open'){fill.value=fillState.fill;return}fillState.fill=fill.value;if(fillState.fill!=='sheet')delete fillState.sheetSpec;if(forged)fill.querySelector('option[value="sheet"]')?.remove();refreshSheetSpec();renderPrice()};
  const button=document.createElement('button');button.type='button';button.className='kd-v2-action primary';button.dataset.artCalculate='';button.textContent=forged?'Цена каркаса пока не подтверждена':onQuote?(referenceQuote?'Проверить учебный эталон':'Рассчитать по формуле'):'Сервер расчёта не подключён';detail.append(button);
  const result=document.createElement('div');result.dataset.artResult='';result.setAttribute('role','status');detail.append(result);
  button.onclick=async()=>{
   if(!quoteAllowed())return;
   const id=++revision;
   try{
    const request=artGateRequest(selected.article,dimensions,options),draft=pricingDraft(),basis=artGatePricingBasis(draft);button.disabled=true;result.textContent='Расчёт…';
    const reply=await onQuote(request,basis?draft:undefined);
    if(JSON.stringify(reply?.pricingBasis)!==JSON.stringify(basis))throw Error('Комплектация ответа не совпадает с запросом');
    if((reply?.referenceOnly===true)!==referenceQuote)throw Error('Источник расчёта не соответствует режиму');
    const q=artGateVerifiedQuote(request,reply);
    if(id!==revision||!root.isConnected)return;
    result.textContent=(referenceQuote?'Учебный эталон · не коммерческое предложение. ':'')+'Изделие: '+money(q.prices.product)+' · Монтаж: '+money(q.prices.installation)+' · Столбы: '+money(q.prices.posts)+' · Итого без доставки: '+money(q.prices.total);
   }catch(e){if(id===revision)result.textContent=e.message||'Расчёт недоступен'}
   finally{if(id===revision)button.disabled=!quoteAllowed()}
  };
  renderPrice();
 }
 root.querySelector('[data-art-search]').oninput=e=>{query=e.target.value;renderList()};
 list.onclick=e=>{const button=e.target.closest('[data-art-article]');if(!button)return;if(selected?.article!==button.dataset.artArticle){fillState.fill=forged?'open':'unknown';delete fillState.sheetSpec;paintSpec=null;hardwareSpec=null;patternPosition=undefined}selected=ART_GATE_CATALOG.find(x=>x.article===button.dataset.artArticle);renderSelection();renderList();detail.scrollIntoView({block:'nearest'});};
 detail.oninput=e=>{const option=e.target.dataset.artOption;if(Object.hasOwn(options,option)){options[option]=e.target.checked;renderPrice();return}const key=e.target.dataset.artField;if(!Object.hasOwn(ART_GATE_STANDARD,key))return;dimensions[key]=parseMetres(e.target.value);renderPrice();};
 root.querySelector('[data-art-back]').onclick=()=>onBack?.();
 renderSelection();renderList();
}
