
import {picketSitePlan,PICKET_SIDES,PICKET_DEFAULTS} from './v2-pickets.js';
import {profileFencePlan} from './v2-profile-fence.js';

// Nominal one-dimensional coordinates derived from the approved calculation
// groups, not from a second span-division formula. No inferred site angles,
// individual existing post positions, or welding/mounting clearances.
export function fenceSideDimensionModel(p,kind,sideId='А',type=''){
 const d=p?.dimensionSource;
 if(!d||!Array.isArray(p.segments))throw Error('Нет исходной геометрии');
 const eps=1e-5,close=(a,b)=>Math.abs(a-b)<=eps;
 const spans=[],posts=[],openings=[],groups=[];
 let cursor=0;
 const addPost=(role,width)=>{const fromMm=cursor;cursor+=width;posts.push({role,fromMm,toMm:cursor,widthMm:width})};
 const addOpening=(role,width)=>{const fromMm=cursor;cursor+=width;openings.push({role,fromMm,toMm:cursor,widthMm:width})};
 const group=key=>{
  const g=p.segments.find(v=>v.key===key);if(!g)return;
  const fromMm=cursor,oldPosts=posts.length;
  // before: external post before each span; after: external post after
  // each span. bridge: only interior normal posts. main: both endpoints.
  if(key==='main'||key==='before-opening')addPost('fence',d.postMm);
  for(let i=0;i<g.spans;i++){
   const start=cursor;cursor+=g.clearSpanMm;
   spans.push({key,index:i+1,fromMm:start,toMm:cursor,widthMm:g.clearSpanMm});
   if(key==='main'||key==='after-opening'||i<g.spans-1)addPost('fence',d.postMm);
  }
  if(!close(cursor-fromMm,g.footprintMm)||posts.length-oldPosts!==g.normalPosts)throw Error('Группа пролётов не соответствует расчёту');
  groups.push({key,fromMm,toMm:cursor,spans:g.spans,clearSpanMm:g.clearSpanMm,
   frontPerSpan:g.frontPerSpan??null,backPerSpan:g.backPerSpan??null,gapMm:g.gapMm??null,edgeMarginMm:g.edgeMarginMm??null,approved:g.approved??null,
   frontStrips:g.frontStrips??null,sheets:g.sheets??null,coveredWidthMm:g.coveredWidthMm??null});
 };
 if(!d.openingPosts)group('main');
 else{
  group('before-opening');const nodeStart=cursor;
  addPost('opening',d.openingPostMm);
  const both=d.gateMm>0&&d.wicketMm>0;
  if(both){
   const wicketFirst=d.openingOrder==='wicketFirst';
   addOpening(wicketFirst?'wicket':'gate',wicketFirst?d.wicketMm:d.gateMm);
   addPost('opening',d.openingPostMm);
   if(!d.shareOpeningPost){group('between-openings');addPost('opening',d.openingPostMm)}
   addOpening(wicketFirst?'gate':'wicket',wicketFirst?d.gateMm:d.wicketMm);
  }else if(d.gateMm>0)addOpening('gate',d.gateMm);
  else if(d.wicketMm>0)addOpening('wicket',d.wicketMm);
  addPost('opening',d.openingPostMm);
  if(!close(nodeStart,d.openingBeforeMm)||!close(cursor-nodeStart,d.openingNodeMm))throw Error('Узел проёмов не соответствует расчёту');
  group('after-opening');
 }
 if(!close(cursor,d.lengthMm)||spans.length!==p.spans||posts.filter(x=>x.role==='fence').length!==p.posts||posts.filter(x=>x.role==='opening').length!==d.openingPosts)throw Error('Длина или количество элементов не соответствует расчёту');
 return {version:1,unit:'mm',status:'preliminary',canReleaseProduction:false,installationVerified:false,sideId,kind,type,lengthMm:d.lengthMm,heightMm:d.heightMm,spans,posts,openings,groups,openingOrderVerified:!(d.gateMm>0&&d.wicketMm>0)||['gateFirst','wicketFirst'].includes(d.openingOrder),existingPostLocationsVerified:false,sheetMode:p.sheetMode??null,front:p.front??null,back:p.back??null,sheets:p.sheets??null,approved:p.approved??null};
}
export function fenceDimensionModel(kind,draft={}){
 if(kind==='pickets'){
  const q=picketSitePlan(draft.sides,draft.corners);
  if(q.errors.length||!q.summary)throw Error(q.errors.join(' '));
  return {version:1,unit:'mm',kind,status:'preliminary',canReleaseProduction:false,sides:q.rows.map(row=>fenceSideDimensionModel(row.plan,kind,row.id,draft.sides[row.id].type||PICKET_DEFAULTS.type)),sharedCorners:q.summary.sharedCorners,normalPosts:q.summary.posts,openingPosts:q.summary.openingPosts,front:q.summary.front,back:q.summary.back};
 }
 if(kind==='profileFence'){
  const q=profileFencePlan(draft);
  if(q.errors.length||!q.plan)throw Error(q.errors.join(' '));
  return {version:1,unit:'mm',kind,status:'preliminary',canReleaseProduction:false,sides:[fenceSideDimensionModel(q.plan,kind)],sharedCorners:0,normalPosts:q.plan.posts,openingPosts:q.plan.openingPosts,sheets:q.plan.sheets};
 }
 throw Error('Неизвестный вид забора');
}
const fmt=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(n);
const metres=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:3}).format(n/1000);
const labels={'А':'фасад','Б':'правая','В':'задняя','Г':'левая'};
const groupLabels={'main':'Основной','before-opening':'До проёмов','between-openings':'Между проёмами','after-opening':'После проёмов'};
function text(root,tag,value){const e=document.createElement(tag);e.textContent=value;root.append(e);return e}
export function mountFenceDimensionSheet(root,kind,draft){
 root.replaceChildren();
 try{
  const m=fenceDimensionModel(kind,draft);
  text(root,'p','Предварительные схемы отдельных сторон, м. Углы и фактические координаты готовых столбов не заданы. Не для производства.').className='kd-v2-note';
  for(const side of m.sides){
   const section=document.createElement('section');section.dataset.fenceDimensionSide=side.sideId;root.append(section);
   text(section,'h4',kind==='profileFence'?'Прямой участок':'Сторона '+side.sideId+' · '+labels[side.sideId]);
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 440 200');svg.setAttribute('role','img');svg.setAttribute('aria-label',kind==='profileFence'?'Номинальный вид прямого участка':'Номинальный вид стороны '+side.sideId);svg.style.cssText='display:block;width:100%;height:auto;background:white';section.append(svg);
   const node=(tag,attrs,value)=>{const e=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(value!==undefined)e.textContent=value;svg.append(e);return e};
   const scale=Math.min(350/side.lengthMm,95/side.heightMm),a=(440-side.lengthMm*scale)/2-6,b=a+side.lengthMm*scale,y=127-side.heightMm*scale,x=v=>a+v*scale,h=side.heightMm*scale;
   const rect=(e,fill,extra={})=>node('rect',{x:x(e.fromMm),y,width:(e.toMm-e.fromMm)*scale,height:h,fill,...extra});
   for(const span of side.spans)rect(span,'#e2e8f0',{stroke:'#64748b','stroke-width':.6,'data-fence-edit':'main'});
   for(const post of side.posts)rect(post,post.role==='opening'?'#475569':'#64748b',{'data-fence-edit':post.role==='opening'?'openingPost':'post'});
   if(side.sheetMode==='continuous')for(const g of side.groups)rect(g,'#e2e8f0',{'fill-opacity':.95,stroke:'#64748b','stroke-width':.5,'data-fence-edit':'main'});
   for(const o of side.openings)rect(o,'#fff',{stroke:'#334155','stroke-dasharray':'4 3','stroke-width':1,'data-fence-edit':o.role});
   const black={stroke:'#000','stroke-width':.8,fill:'none'};
   node('path',{d:'M'+a+' 132V158 M'+b+' 132V158 M'+a+' 150H'+b,...black});
   node('text',{x:(a+b)/2,y:145,fill:'#000','font-size':12,'text-anchor':'middle'},metres(side.lengthMm)+' м');
   node('text',{x:220,y:176,fill:'#000','font-size':11,'text-anchor':'middle'},'Высота '+metres(side.heightMm)+' м');
   text(section,'p',side.spans.length+' прол. · '+side.posts.filter(p=>p.role==='fence').length+' опор забора · '+side.posts.filter(p=>p.role==='opening').length+' опор проёмов');
   for(const o of side.openings)text(section,'p',(o.role==='gate'?'Ворота':'Калитка')+' '+metres(o.widthMm)+' м · от начала до светового проёма '+metres(o.fromMm)+' м');
   if(!side.openingOrderVerified)text(section,'p','Ворота показаны первыми условно: порядок проёмов необходимо подтвердить.').className='kd-v2-note';
   else if(side.openings.length===2)text(section,'p','Порядок от начала стороны: '+(side.openings[0].role==='gate'?'ворота, затем калитка':'калитка, затем ворота')+'.').className='kd-v2-note';
   for(const g of side.groups){
    const el=document.createElement('div');el.dataset.fenceDimensionGroup=g.key;el.className='kd-v2-card';section.append(el);
    text(el,'b',(groupLabels[g.key]||g.key)+' · '+g.spans+' × '+metres(g.clearSpanMm)+' м');
    if(kind==='pickets'){
     text(el,'p','На пролёт: спереди '+g.frontPerSpan+', сзади '+g.backPerSpan+' · зазор '+fmt(g.gapMm)+' мм · край '+fmt(g.edgeMarginMm)+' мм');
     text(el,'small',g.approved?'Раскладка без подрезки':'Раскладка требует подтверждения; крайние планки не подрезать');
    }else text(el,'p','Листов '+g.sheets+' · обшиваемая длина '+metres(g.coveredWidthMm)+' м');
   }
  }
  text(root,'p','Всего опор забора '+m.normalPosts+' · общих углов вычтено '+m.sharedCorners+' · опор проёмов отдельно '+m.openingPosts);
  if(kind==='pickets')text(root,'p','Планки спереди '+m.front+' · сзади '+m.back+' (без закупочного запаса)');
  else text(root,'p','Листов к закупке '+m.sheets);
 }catch(error){const e=text(root,'p','Эскиз недоступен: '+error.message);e.setAttribute('role','status')}
}
