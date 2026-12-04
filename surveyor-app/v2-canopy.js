import {mountSheetSpecFields,sheetMaterialFor} from './v2-sheet-spec.js';
import {measuredMetres,dimensionInputAttrs,displayDimension,readDimension} from './v2-dimension-units.js';
const METRE_FIELDS=["widthMm","lengthMm","visibleHeightMm"];
import '../naves/geometry.js';
import '../naves/pricing.js';
// Existing public canopy engine, without adding tariff constants or changing legacy calculator.
import {CANOPY_DEFAULTS,normalizeCanopyInput} from './v2-canopy-input.js';
export {CANOPY_DEFAULTS};
export function canopyPlan(input={}){
 const invalid=reason=>({errors:[reason],plan:null,total:null});
 let s,raw;
 try{({configuration:s,raw}=normalizeCanopyInput(input))}catch(error){return invalid(error.message)}
 const G=window.TrussGeometry,C=window.CanopyPricing;
 if(!G||!C)return invalid('Расчётный модуль недоступен');
 raw.trussCount=C.autoTrussCount(raw.lengthM);
 const g=G.compute(raw);
 if(!g.ok)return {errors:g.errors,plan:null,total:null};
 const c=C.compute(raw,g,{});
 if(raw.existingPosts>c.totalPosts)return invalid('Готовых столбов больше, чем предусмотрено схемой.');
 if(c.warnings.length)return {errors:c.warnings,plan:null,total:null};
 if(c.postLen>6)return invalid('Столб длиннее стандартного хлыста — отдельный расчёт.');
 const spec=G.productionSpec(g,c.trussCount),roof=c.coverageData;
 const rows=c.materialRows.map(({name,used,sticks,buy,note})=>({name,used,sticks,buy,note}));
 const p={dimensionSource:{visibleHeightMm:G.mm(c.visibleHeightM),postWidthMm:G.mm(c.p.postWidth),postsPerSide:c.postsPerSide,clearPostStepMm:c.clearPostStep*1000,roofWidthMm:G.mm(g.widthM+2*c.p.polyOverhang),coverage:c.coverage,installType:c.installType,beamsExisting:c.beamsExisting},widthMm:G.mm(g.widthM),postSpanMm:G.mm(g.widthPostsM),lengthMm:Number(s.lengthMm),areaM2:c.area,trusses:c.trussCount,posts:c.totalPosts,newPosts:c.newPosts,existingPosts:c.existingPosts,postLengthMm:G.mm(c.postLen),postStepMm:G.mm(c.clearPostStep),beams:c.beamCount,lagLines:c.lagLines,lagStepMm:G.mm(c.lagStep),profile:g.chordProfile,webProfile:g.webProfile,roof:{type:s.coverage,arcMm:G.mm(roof.coverArcM),lengthMm:G.mm(roof.coverLengthM)},materials:rows,spec};
 if(s.coverage==='Поликарбонат')Object.assign(p.roof,{fullWidthMm:G.mm(c.p.polyWidth),strips:roof.strips,buyMeters:roof.buyMeters,buyCounts:{...roof.buyCounts},connectors:roof.connectors,endProfiles:roof.endProfiles,areaM2:roof.polyArea});
 if(s.coverage==='Профнастил')Object.assign(p.roof,{fullWidthMm:G.mm(c.p.profFullWidth),workingWidthMm:G.mm(c.p.profWorkWidth),sheetsAcross:roof.sheetsAcross,parts:roof.parts,partLengthMm:G.mm(roof.partLength),totalParts:roof.totalParts,areaM2:roof.buyArea});
 // No cost or private economics from legacy engine escape this boundary.
 return {errors:[],plan:p,total:null};
}
// A derived dimension view only. Neither load calculations nor tube cut angles
// are established by the legacy geometric/pricing engine.
export function canopyDimensionModel(input={}){
 return canopyDimensionModelFromPlan(canopyPlan(input));
}
function canopyDimensionModelFromPlan(q){
 if(q.errors.length||!q.plan)throw Error(q.errors.join(' ')||'Проверьте геометрию');
 const p=q.plan,d=p.spec.geometry,s=p.dimensionSource,G=window.TrussGeometry;
 const arc=(chord,rise,offset)=>Array.from({length:65},(_,i)=>{
  const local=chord*i/64;return {xMm:local+offset,yMm:G.arcY((local-chord/2)/1000,chord/1000,rise/1000)*1000};
 });
 const upper=arc(d.widthMm,d.riseMm,0),lower=[{xMm:0,yMm:0},...arc(d.innerChordMm,d.lowerRiseMm,d.endFlatMm),{xMm:d.widthMm,yMm:0}];
 const members=p.spec.rows.filter(r=>!r.id.startsWith('P')).flatMap(r=>r.placements.map(v=>({id:r.id,profile:r.profile,from:v.from,to:v.to,axisLengthMm:r.lengthMm})));
 const posts=[];
 // Existing/mixed supports have unknown measured positions. Do not assign
 // a new/existing status by index or silently assume their actual spacing.
 const known=s.postsPerSide>0&&p.newPosts===p.posts;
 if(known){
  for(let i=0;i<s.postsPerSide;i++){
   const fromMm=i*(s.postWidthMm+s.clearPostStepMm);
   posts.push({fromMm,toMm:fromMm+s.postWidthMm});
  }
  if(Math.abs(posts.at(-1).toMm-p.lengthMm)>1e-5)throw Error('Длина ряда опор не совпадает с расчётом');
 }
 return {version:1,unit:'mm',status:'preliminary',canReleaseProduction:false,structuralVerified:false,installationVerified:false,
  truss:{widthMm:d.widthMm,postSpanMm:d.postSpanMm,riseMm:d.riseMm,depthMm:d.heightMm,overhangMm:d.trussOverhangMm,upperRadiusMm:d.upperRadiusMm,lowerRadiusMm:d.lowerRadiusMm,upperArcMm:d.upperArcMm,lowerArcMm:d.lowerArcMm,upper,lower,members,count:p.trusses,type:p.spec.type},
  lengthMm:p.lengthMm,visibleHeightMm:s.visibleHeightMm,postLengthMm:p.postLengthMm,postWidthMm:s.postWidthMm,postsPerSide:s.postsPerSide,posts:p.posts,newPosts:p.newPosts,existingPosts:p.existingPosts,clearPostStepMm:s.clearPostStepMm,nominalPostRow:known?posts:null,beamsToSupply:p.beams,beamsExisting:s.beamsExisting,lagLines:p.lagLines,lagArcStepMm:p.lagStepMm,
  roof:s.coverage==='Без покрытия'?null:{type:s.coverage,widthMm:s.roofWidthMm,lengthMm:p.roof.lengthMm,arcMm:p.roof.arcMm}};
}
export function mountCanopyDimensionSheet(root,input){
 renderCanopyDimensionSheet(root,()=>canopyDimensionModel(input));
}
function renderCanopyDimensionSheet(root,modelSource){
 root.replaceChildren();
 const text=(parent,tag,value)=>{const e=document.createElement(tag);e.textContent=value;parent.append(e);return e};
 try{
  const m=modelSource(),t=m.truss;
  text(root,'p','Предварительные размерные виды: габариты в м, параметры фермы и технологические размеры в мм. Геометрические оси профилей, не торцевые резы. Несущая способность, фундамент и монтаж не подтверждены. Не для производства.').className='kd-v2-note';
  const row=(key,label,value)=>{const e=document.createElement('div');e.dataset.canopyDimension=key;e.className='kd-product-row';root.append(e);text(e,'span',label);text(e,'b',typeof value==='number'?fmt(value)+' мм':value)};
  const metres=(key,label,value)=>row(key,label,measuredMetres(value)+' м');
  const makeSvg=(label,key)=>{
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.dataset.canopyDimensionView=key;svg.setAttribute('viewBox','0 0 440 270');svg.setAttribute('role','img');svg.setAttribute('aria-label',label);svg.style.cssText='width:100%;height:auto;display:block;background:white';root.append(svg);
   return (tag,attrs,value)=>{const e=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(value!==undefined)e.textContent=value;svg.append(e);return e};
  };
  text(root,'h4','Ферма · вид спереди');
  const node=makeSvg('Ферма по осям профилей','front'),scale=Math.min(340/t.widthMm,145/t.riseMm),a=(440-t.widthMm*scale)/2-8,y0=207,x=v=>a+v*scale,y=v=>y0-v*scale;
  const line=(p,q)=>node('line',{x1:x(p.xMm),y1:y(p.yMm),x2:x(q.xMm),y2:y(q.yMm),stroke:'#334155','stroke-width':1.6});
  for(const arc of [t.upper,t.lower])node('polyline',{points:arc.map(p=>x(p.xMm)+','+y(p.yMm)).join(' '),fill:'none',stroke:'#334155','stroke-width':2});
  for(const v of t.members)line(v.from,v.to);
  const black={stroke:'#000','stroke-width':.9,fill:'none'};
  const dim=(l,r,py,edge,label)=>{const xa=x(l),xb=x(r);node('path',{d:'M'+xa+' '+edge+'V'+(py+5)+' M'+xb+' '+edge+'V'+(py+5)+' M'+xa+' '+py+'H'+xb,...black});node('text',{x:(xa+xb)/2,y:py-5,'text-anchor':'middle','font-size':12,fill:'#000'},label)};
  dim(t.overhangMm,t.overhangMm+t.postSpanMm,228,y0+3,measuredMetres(t.postSpanMm)+' м');dim(0,t.widthMm,254,y0+3,measuredMetres(t.widthMm)+' м');
  const dx=x(t.widthMm)+18,ty=y(t.riseMm);
  node('path',{d:'M'+dx+' '+ty+'V'+y0+' M'+(dx-5)+' '+ty+'H'+(dx+5)+' M'+(dx-5)+' '+y0+'H'+(dx+5),...black});
  node('text',{x:dx+12,y:(ty+y0)/2,'text-anchor':'middle','font-size':12,fill:'#000',transform:'rotate(-90 '+(dx+12)+' '+((ty+y0)/2)+')'},fmt(t.riseMm)+' мм');
  text(root,'h4','Продольный габарит');
  const side=makeSvg('Продольный номинальный габарит, не монтажная раскладка ферм','side'),ss=Math.min(340/(m.roof?.lengthMm??m.lengthMm),145/m.visibleHeightMm),l=(440-m.lengthMm*ss)/2,b=l+m.lengthMm*ss,ground=205,top=ground-m.visibleHeightMm*ss;
  side('rect',{x:l,y:top,width:b-l,height:ground-top,fill:'none',stroke:'#64748b','stroke-dasharray':'4 3'});
  if(m.nominalPostRow)for(const p of m.nominalPostRow)side('rect',{x:l+p.fromMm*ss,y:top,width:(p.toMm-p.fromMm)*ss,height:ground-top,fill:'#64748b'});
  side('path',{d:'M'+l+' 212V243 M'+b+' 212V243 M'+l+' 235H'+b,...black});
  side('text',{x:220,y:229,'text-anchor':'middle',fill:'#000','font-size':12},measuredMetres(m.lengthMm)+' м');
  if(m.roof){const roofLeft=(440-m.roof.lengthMm*ss)/2,roofRight=440-roofLeft;side('path',{d:'M'+roofLeft+' '+(top-15)+'H'+roofRight,stroke:'#334155','stroke-width':2,fill:'none'});side('text',{x:220,y:top-22,'text-anchor':'middle','font-size':11,fill:'#000'},'Кровля '+measuredMetres(m.roof.lengthMm)+' м')}
  text(root,'p',m.nominalPostRow?'Номинальный ряд новых одинаковых опор, два ряда. Положение ферм вдоль навеса не задано.':m.posts?'Фактические координаты готовых опор не заданы; опоры не расставлены.':'Столбы не предусмотрены комплектацией. Фактическое опирание не задано.').className='kd-v2-note';
  metres('post-span','Ширина по опорам',t.postSpanMm);metres('truss-width','Ширина фермы',t.widthMm);row('rise','Подъём дуги',t.riseMm);row('truss-depth','Высота фермы',t.depthMm);row('radius','Радиус верхнего пояса по оси',t.upperRadiusMm);row('arc','Длина верхней дуги по оси',t.upperArcMm);
  metres('length','Длина навеса',m.lengthMm);metres('visible-height','Видимая высота опор',m.visibleHeightMm);row('post-length','Длина столба по расчёту',m.posts?measuredMetres(m.postLengthMm)+' м':'Опоры не предусмотрены');
  row('trusses','Ферм',String(t.count));row('posts','Опоры всего / новые / готовые',m.posts+' / '+m.newPosts+' / '+m.existingPosts);
  if(m.posts)row('post-clear','Номинальный шаг в свету',m.clearPostStepMm);
  row('beams','Балки к комплектации',String(m.beamsToSupply));row('lag-lines','Рядов лаг',String(m.lagLines));row('lag-step','Шаг лаг по дуге',m.lagArcStepMm);
  if(m.roof){metres('roof-width','Кровля · хорда',m.roof.widthMm);metres('roof-length','Кровля · длина',m.roof.lengthMm);row('roof-arc','Кровля · длина по дуге',m.roof.arcMm)}else row('roof','Кровля','Без покрытия');
  text(root,'p','Свесы, форма дуги и закупочные размеры из текущего расчёта. Проверка снеговой и ветровой нагрузки, сечений, узлов крепления и основания обязательна отдельно.').className='kd-v2-note';
 }catch(error){text(root,'p','Эскиз недоступен: '+error.message).setAttribute('role','status')}
}
const fmt=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:3}).format(n);
const num=(k,l)=>'<label><span>'+(METRE_FIELDS.includes(k)?l.replace('мм','м'):l)+'</span><input '+dimensionInputAttrs(METRE_FIELDS.includes(k),'type="number" step="1" inputmode="numeric"')+' data-canopy-field="'+k+'"></label>';
const sel=(k,l,a)=>'<label><span>'+l+'</span><select data-canopy-field="'+k+'">'+a.map(v=>'<option>'+v+'</option>').join('')+'</select></label>';
const chk=(k,l)=>'<label class="kd-product-check"><input type="checkbox" data-canopy-field="'+k+'"><span>'+l+'</span></label>';
function drawing(m){
 if(!m)return '';
 const t=m.truss,w=t.widthMm,h=t.riseMm,scale=Math.min(300/w,100/h),left=(340-w*scale)/2,y=118;
 const at=(p)=>[left+p.xMm*scale,y-p.yMm*scale];
 let lines='';
 for(const arc of [t.upper,t.lower])lines+='<polyline points="'+arc.map(p=>at(p).join(',')).join(' ')+'" fill="none" stroke="#516678" stroke-width="2"/>';
 for(const v of t.members){const a=at(v.from),b=at(v.to);lines+='<line x1="'+a[0]+'" y1="'+a[1]+'" x2="'+b[0]+'" y2="'+b[1]+'" stroke="#516678" stroke-width="1.5"/>';}
 return '<svg viewBox="0 0 340 144" role="img" aria-label="Условная схема фермы по осям">'+lines+'<text x="170" y="137" text-anchor="middle" font-size="11" fill="#516678">'+measuredMetres(w)+' м · подъём '+fmt(h)+' мм</text></svg>';
}
export function mountCanopyEditor(root,{draft,onDraft,onBack,onReset}={}){
 const state={...CANOPY_DEFAULTS,...draft};
 root.innerHTML='<section class="kd-product-editor"><button type="button" class="kd-v2-action" data-canopy-back>← К каталогу</button><h3>Арочный навес</h3><p class="kd-v2-note">Действующая геометрия и закупочная модель навесов. Ширина по опорам, не по краям кровли. Не расчёт снеговой/ветровой нагрузки.</p><div class="kd-v2-card"><div class="kd-product-sketch" data-canopy-sketch></div><div class="kd-product-grid">'+num('widthMm','Ширина по опорам, мм')+num('lengthMm','Длина, мм')+num('visibleHeightMm','Высота столба над землёй, мм')+sel('coverage','Кровля',['Поликарбонат','Профнастил','Без покрытия'])+'</div></div><details class="kd-v2-card"><summary>Фермы и дуга</summary><div class="kd-product-grid">'+sel('trussType','Решётка',['Треугольная','Вертикальная','Усиленная'])+sel('materialMode','Профиль',['30×30×2','40×20×2','Авто'])+num('riseMm','Подъём дуги, мм')+num('trussHeightMm','Высота фермы, мм')+num('overhangMm','Свес фермы, мм')+num('endFlatMm','Прямой край, мм')+num('cellStepMm','Шаг ячейки, мм')+sel('lagMode','Прожилины',['Стандарт','Эконом'])+'</div></details><details class="kd-v2-card"><summary>Столбы и комплектация</summary>'+chk('postsNeeded','Предусмотреть столбы')+num('existingPosts','Готовые столбы, шт.')+sel('installType','Установка опор',['Бетонирование','Закладные'])+chk('beamsExisting','Балки уже имеются')+chk('paint','Покраска')+'<label><span>Монтаж навеса</span><select data-canopy-field="installationScope"><option value="">Уточнить</option><option value="included">С монтажом</option><option value="excluded">Без монтажа</option></select></label></details><div data-canopy-errors role="status"></div><div class="kd-v2-card"><h3>Комплектация и материалы</h3><div data-canopy-plan></div><details><summary>Покупка трубы и деталей</summary><div data-canopy-materials></div></details><details><summary>Детали фермы по осям</summary><div data-canopy-spec></div></details></div><p class="kd-v2-note">Размеры по осям, не углы реза и не готовое производственное ТЗ. Существующий расчёт закупки без гарантии оптимального раскроя. Параметры можно сохранить в черновик сметы. Стоимость требует утверждённых тарифов.</p><button type="button" class="kd-v2-action" data-canopy-reset>Сбросить параметры</button></section>';
 const live=document.createElement('details');live.className='kd-v2-card';live.dataset.canopyLiveDetails='';
 const heading=document.createElement('summary');heading.textContent='Размерные виды';const sheet=document.createElement('div');sheet.dataset.canopyLiveSheet='';live.append(heading,sheet);
 root.querySelector('[data-canopy-errors]').after(live);
 let model=null,geometryError='Проверьте геометрию';
 const refreshDimensions=()=>{if(live.open)renderCanopyDimensionSheet(sheet,()=>{if(!model)throw Error(geometryError);return model})};
 live.addEventListener('toggle',()=>{if(live.open)refreshDimensions();else sheet.replaceChildren()});
 for(const e of root.querySelectorAll('[data-canopy-field]')){const k=e.dataset.canopyField;if(e.type==='checkbox')e.checked=state[k];else e.value=displayDimension(k,state[k],METRE_FIELDS)}
 const output=(selector,rows)=>{const el=root.querySelector(selector);el.replaceChildren();for(const [label,value] of rows){const row=document.createElement('div'),a=document.createElement('span'),b=document.createElement('b');row.className='kd-product-row';a.textContent=label;b.textContent=String(value);row.append(a,b);el.append(row)}};
 function render(){
  const q=canopyPlan(state),p=q.plan;
  root.querySelector('[data-canopy-errors]').textContent=q.errors.join(' ');
  model=null;
  try{model=canopyDimensionModelFromPlan(q)}catch(error){geometryError=error.message}
  root.querySelector('[data-canopy-sketch]').innerHTML=drawing(model);
  refreshDimensions();
  root.querySelector('[data-canopy-field="existingPosts"]').closest('label').hidden=!state.postsNeeded;
  const roof=p?.roof;
  output('[data-canopy-plan]',p?[['Ширина фермы, м',measuredMetres(p.widthMm)],['Площадь по опорам, м²',fmt(p.areaM2)],['Фермы, шт.',p.trusses],['Опоры, шт.',p.posts],['Новые столбы, шт.',p.newPosts],['Длина столба, м',p.posts?measuredMetres(p.postLengthMm):'Не предусмотрены'],['Балки, шт.',p.beams],['Ряды лаг',p.lagLines],['Шаг лаг, мм',p.lagStepMm],['Кровля',roof.type],...(roof.type==='Поликарбонат'?[['Полосы',roof.strips],['Поликарбонат к закупке, м',roof.buyMeters],['Соединители',roof.connectors],['Торцевой профиль, шт.',roof.endProfiles]]:roof.type==='Профнастил'?[['Листы, шт.',roof.totalParts],['Длина листа, мм',roof.partLengthMm],['Площадь закупки, м²',fmt(roof.areaM2)]]:[])]:[]);
  output('[data-canopy-materials]',p?p.materials.map(r=>[r.name,fmt(r.used)+' м · '+r.sticks+' хлыстов']):[]);
  output('[data-canopy-spec]',p?p.spec.rows.map(r=>[r.id+' '+r.name+' · '+r.profile,r.lengthMm+' мм × '+r.total+' шт.']):[]);
 }
 const refreshSheetSpec=mountSheetSpecFields(root,{kind:'canopy',state,onChange:()=>onDraft?.({...state})});
 root.oninput=e=>{const el=e.target,k=el.dataset.canopyField;if(!Object.hasOwn(CANOPY_DEFAULTS,k))return;state[k]=el.type==='checkbox'?el.checked:readDimension(k,el.value,METRE_FIELDS);if(state.sheetSpec&&state.sheetSpec.material!==sheetMaterialFor('canopy',state))delete state.sheetSpec;refreshSheetSpec();onDraft?.({...state});render()};
 root.querySelector('[data-canopy-back]').onclick=()=>onBack?.();
 root.querySelector('[data-canopy-reset]').onclick=()=>{if(window.confirm('Сбросить параметры навеса?'))onReset?.()};
 render();
}
