import {measuredMetres,measuredSize} from './v2-dimension-units.js';

import {artGateRequest,ART_GATE_CATALOG,normalizeForgedFrame,normalizePatternPosition} from './v2-art-gates.js';
import {artFencePlan} from './v2-art-fences.js';

// Coordinates in mm. These are nominal envelopes, not manufacturing outlines.
export function artGateDimensionModel(draft={}){
 const q=artGateRequest(draft.article,draft.dimensions,draft.options);
 const entry=ART_GATE_CATALOG.find(x=>x.article===q.article);
 const product=draft.forgedFrame===undefined?'set':normalizeForgedFrame(draft.forgedFrame).product;
 const patternPosition=normalizePatternPosition(q.article,draft.patternPosition);
 return {version:1,unit:'mm',status:'preliminary',kind:'artGates',article:q.article,imageName:entry.images[0],canReleaseProduction:false,installationVerified:false,ornamentVerified:false,...(patternPosition?{patternPosition}:{}),
  envelopes:[{kind:'gate',widthMm:q.gateWidthMm,heightMm:q.gateHeightMm},{kind:'wicket',widthMm:q.wicketWidthMm,heightMm:q.wicketHeightMm}].filter(e=>product==='set'||e.kind===product)};
}
export function artFenceDimensionModel(draft={}){
 const q=artFencePlan(draft);
 if(q.errors.length||!q.plan)throw Error(q.errors.join(' ')||'Проверьте размеры');
 const p=q.plan,size=p.configuration.postSizeMm,w=p.sectionWidthMm,known=p.outerLengthMm!==null;
 const sections=Array.from({length:p.count},(_,i)=>({index:i+1,widthMm:w,heightMm:p.heightMm,fromMm:known?size+i*(w+size):null,toMm:known?size+i*(w+size)+w:null}));
 const posts=known?Array.from({length:p.supports},(_,i)=>({index:i+1,fromMm:i*(w+size),toMm:i*(w+size)+size})):null;
 return {version:1,unit:'mm',status:'preliminary',kind:'artFences',article:p.configuration.article,canReleaseProduction:false,installationVerified:false,ornamentVerified:false,
  sectionWidthMm:w,heightMm:p.heightMm,count:p.count,openingSumMm:p.openingSumMm,outerLengthMm:p.outerLengthMm,postCount:p.supports,newPosts:p.newPosts,existingPosts:p.existingPosts,sections,posts};
}
const fmt=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:3}).format(n);
function element(parent,tag,text,cls){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;parent.append(el);return el}
function row(root,key,label,value){const el=element(root,'div',undefined,'kd-product-row');el.dataset.artDimension=key;element(el,'span',label);element(el,'b',value)}
function svg(root,label){
 const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 420 250');s.setAttribute('role','img');s.setAttribute('aria-label',label);s.style.cssText='width:100%;height:auto;display:block;background:white;max-width:640px';root.append(s);
 const node=(tag,attrs,text)=>{const e=document.createElementNS(s.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;s.append(e);return e};
 return node;
}
function drawEnvelope(root,title,w,h){
 const fig=element(root,'figure');fig.style.cssText='margin:8px 0 12px';fig.dataset.artEnvelope=title;element(fig,'figcaption',title+' · '+measuredSize(w,h));
 const node=svg(fig,title+' — номинальные габариты');
 const scale=Math.min(282/w,148/h),a=(420-w*scale)/2-10,b=202,c=a+w*scale,d=b-h*scale,dx=c+20;
 node('rect',{x:a,y:d,width:c-a,height:b-d,fill:'#f8fafc',stroke:'#64748b','stroke-dasharray':'5 4','stroke-width':1.7});
 node('path',{d:'M'+a+' '+(d-3)+'V'+(d-22)+' M'+c+' '+(d-3)+'V'+(d-22)+' M'+a+' '+(d-16)+'H'+c+' M'+(c+3)+' '+d+'H'+(dx+5)+' M'+(c+3)+' '+b+'H'+(dx+5)+' M'+dx+' '+d+'V'+b,stroke:'#000','stroke-width':1,fill:'none'});
 node('text',{x:(a+c)/2,y:d-21,'text-anchor':'middle','font-size':13,fill:'#000'},measuredMetres(w)+' м');
 const cy=(d+b)/2;node('text',{x:dx+14,y:cy,'text-anchor':'middle','font-size':13,fill:'#000',transform:'rotate(-90 '+(dx+14)+' '+cy+')'},measuredMetres(h)+' м');
 node('text',{x:210,y:235,'text-anchor':'middle','font-size':12,fill:'#475569'},'Габарит, не контур ковки');
}
export function mountArtDimensionSheet(root,kind,draft,{live=false}={}){
 root.replaceChildren();
 try{
  const m=kind==='artGates'?artGateDimensionModel(draft):kind==='artFences'?artFenceDimensionModel(draft):null;
  if(!m)throw Error('Неизвестный вид изделия');
  element(root,'h4',m.article||'Модель секции не указана');
  const drawing=element(root,'p','Чертёж артикула для цеха: утверждённый файл не подключён. ТЗ заблокировано.','kd-v2-note');drawing.dataset.artProductionDrawing='missing';
  element(root,'p',(live?'Предварительные габариты по текущим размерам, м. ':'Предварительные габариты по сохранённому замеру, м. ')+'Рисунок ковки, раскрой и монтажные зазоры не утверждены. Не для производства.','kd-v2-note');
  if(kind==='artGates'){
   // The catalogue reference is separate from the drawing and never resized
   // to represent the requested dimensions. Missing offline photo is nonfatal.
   if(!live){
   const photo=element(root,'figure');photo.style.cssText='margin:8px 0';
   const img=element(photo,'img');img.alt='Фото образца '+m.article;img.style.cssText='display:block;width:100%;max-width:320px;max-height:180px;object-fit:contain';
   const caption=element(photo,'figcaption','Фото образца, не масштабный чертёж');
   img.onerror=()=>{img.onerror=null;img.hidden=true;caption.textContent='Фото образца отсутствует в локальном кеше. Размеры доступны.'};
   img.src='../catalog/'+m.imageName;
   }
   if(m.patternPosition==='center-v1')row(root,'pattern-position','Расположение узора','По центру внутренней высоты у петель · на каждом полотне. Точные координаты требуют проверки.');
   for(const e of m.envelopes)drawEnvelope(root,e.kind==='gate'?'Ворота':'Калитка',e.widthMm,e.heightMm);
  }else{
   drawEnvelope(root,'Секция',m.sectionWidthMm,m.heightMm);
   row(root,'count','Количество секций',String(m.count));row(root,'opening-sum','Сумма световых проёмов',measuredMetres(m.openingSumMm)+' м');row(root,'posts','Всего опор',String(m.postCount));
   row(root,'new-posts','Новые / готовые опоры',m.newPosts+' / '+m.existingPosts);
   row(root,'outer','Наружная длина',m.outerLengthMm===null?'Нужны размеры готовых опор':measuredMetres(m.outerLengthMm)+' м');
   if(m.posts){
    const n=Math.min(m.count,3),last=m.posts[n].toMm,scale=Math.min(340/last,125/m.heightMm),node=svg(root,'Фрагмент прямого участка с новыми одинаковыми опорами');
    const h=m.heightMm*scale,a=(420-last*scale)/2,b=a+last*scale,x=v=>a+v*scale,y=185-h;
    for(const p of m.posts.slice(0,n+1))node('rect',{x:x(p.fromMm),y,width:(p.toMm-p.fromMm)*scale,height:h,fill:'#64748b'});
    for(const p of m.sections.slice(0,n))node('rect',{x:x(p.fromMm),y,width:p.widthMm*scale,height:h,fill:'none',stroke:'#64748b','stroke-dasharray':'4 3'});
    node('path',{d:'M'+a+' 190V218 M'+b+' 190V218 M'+a+' 210H'+b,stroke:'#000',fill:'none'});
    node('text',{x:210,y:204,'text-anchor':'middle','font-size':12,fill:'#000'},measuredMetres(last)+' м');
    node('text',{x:210,y:236,'text-anchor':'middle','font-size':12,fill:'#475569'},'Показано '+n+' из '+m.count+' секций');
    element(root,'p','Прямой участок с одинаковыми новыми опорами. Положение по высоте и глубина столбов не определены.','kd-v2-note');
   }else element(root,'p','Для готовых или смешанных опор общая раскладка не строится без их фактических размеров.','kd-v2-note');
  }
 }catch(error){const p=element(root,'p','Эскиз недоступен: '+error.message);p.setAttribute('role','status')}
}
