// Optional customer-selected draft specifications. No inferred supplier norms.
export function sheetMaterialFor(kind,d){
 if(kind==='profileFence')return 'profileSheet';
 if(kind==='frames'||kind==='artFences'||kind==='artGates')return d?.fill==='sheet'?'profileSheet':null;
 if(kind==='sliding')return d?.fill===true&&d.frame==='prof'?'profileSheet':null;
 if(kind==='canopy')return d?.coverage==='Профнастил'?'profileSheet':d?.coverage==='Поликарбонат'?'polycarbonate':null;
 return null;
}
const names={profileSheet:'Профнастил',polycarbonate:'Поликарбонат'};
const keys=['color','thicknessMm','profile','coating','polyType'];
const applicable=m=>m==='profileSheet'?['color','thicknessMm','profile','coating']:['color','thicknessMm','polyType'];
export function normalizeSheetSpec(raw,material,{recovery=false}={}){
 if(raw===undefined||raw===null)return null;
 if(!Object.hasOwn(names,material)||raw.material!==material)return null;
 if(typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>k!=='material'&&!keys.includes(k)))throw Error('Проверьте параметры листов');
 const out={material};
 for(const k of applicable(material)){
  const v=raw[k];if(v===undefined||v===null||v==='')continue;
  if(k==='thicknessMm'){
   if(typeof v!=='number'&&typeof v!=='string')throw Error('Проверьте толщину листа');
   const s=String(v).trim().replace(',','.');
   if(!s)continue;
   if(recovery){if(s.length>20)throw Error('Проверьте толщину листа');out[k]=s;continue}
   if(!/^\d+(?:\.\d{1,3})?$/.test(s)||!Number.isFinite(Number(s))||Number(s)<=0)throw Error('Введите положительную толщину листа, мм');
   out[k]=Number(s);
  }else{
   if(typeof v!=='string'||v.length>80||/[\u0000-\u001f\u007f]/.test(v))throw Error('Проверьте характеристику листа');
   if(v.trim())out[k]=v.trim();
  }
 }
 return Object.keys(out).length>1?out:null;
}
// One small field group; keep separate from structural dimension controls.
export function mountSheetSpecFields(root,{kind,state,onChange}){
 const section=document.createElement('section');section.className='kd-v2-card';section.dataset.sheetSpecFields='';
 const selectors={canopy:'[data-canopy-errors]',profileFence:'[data-profile-errors]',frames:'[data-swing-errors]',sliding:'[data-product-errors]',artFences:'[data-art-fence-errors]',artGates:'[data-art-price]'};
 const anchor=root.querySelector(selectors[kind]);
 if(!anchor)throw Error('Раздел характеристик листов недоступен');
 anchor.before(section);
 const fields={color:'Цвет / код / образец',thicknessMm:'Толщина, мм',profile:'Профиль',coating:'Покрытие / сторонность',polyType:'Тип поликарбоната'};
 let active=null,inputs=new Map();
 function refresh(){
  const m=sheetMaterialFor(kind,state);if(m===active)return;
  active=m;section.hidden=!m;section.replaceChildren();inputs=new Map();
  if(!m)return;
  const title=document.createElement('h3');title.textContent='Характеристики листов';section.append(title);
  const note=document.createElement('small');note.textContent='По выбору клиента. Неизвестные параметры можно оставить пустыми.';section.append(note);
  const grid=document.createElement('div');grid.className='kd-product-grid';section.append(grid);
  const saved=state.sheetSpec?.material===m?state.sheetSpec:{};
  for(const k of applicable(m)){
   const l=document.createElement('label'),s=document.createElement('span'),i=document.createElement('input');
   s.textContent=fields[k];i.type='text';i.maxLength=k==='thicknessMm'?20:80;i.dataset.sheetSpecField=k;i.value=saved[k]??'';if(k==='thicknessMm')i.inputMode='decimal';l.append(s,i);grid.append(l);inputs.set(k,i);
   i.oninput=()=>{state.sheetSpec={material:m,...Object.fromEntries([...inputs].map(([key,el])=>[key,el.value]))};onChange()};
  }
 }
 refresh();return refresh;
}


// A supplied cutting/purchase layout is evidence, not a geometry algorithm.
// Share the exact normalized sheet identity and quantities between procurement
// and private cost scenarios. No inference from opening dimensions.
export function reviewedProfileSheetRows(spec,layout){
 const normalized=normalizeSheetSpec(spec,'profileSheet');
 if(!normalized||['color','profile','coating','thicknessMm'].some(k=>!Object.hasOwn(normalized,k)))throw Error('Уточните цвет, толщину, профиль и покрытие листов');
 if(!Array.isArray(layout)||!layout.length||layout.length>100)throw Error('Нет проверенной раскладки листов');
 const seen=new Set(),positive=(v,max)=>Number.isSafeInteger(v)&&v>0&&v<=max;
 return layout.map(r=>{
  if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).some(k=>!['lengthMm','widthMm','workingWidthMm','quantity'].includes(k))||!positive(r.lengthMm,20000)||!positive(r.widthMm,5000)||!positive(r.workingWidthMm,r.widthMm)||!positive(r.quantity,10000))throw Error('Проверьте размеры и количество листов');
  const lineKey='gate-fill-'+r.lengthMm+'-'+r.widthMm+'-'+r.workingWidthMm;
  if(seen.has(lineKey))throw Error('Объедините одинаковые листы в одну строку');
  seen.add(lineKey);
  return {lineKey,material:'profileSheet',color:normalized.color,thicknessMm:normalized.thicknessMm,profile:normalized.profile,coating:normalized.coating,polyType:null,lengthMm:r.lengthMm,widthMm:r.widthMm,workingWidthMm:r.workingWidthMm,quantity:r.quantity,cutLengthMm:null,status:'preliminary',needsDetails:false,missing:[],canPurchase:false};
 });
}

// Supplier quantities only. One complete sheet covers 1190 mm; each
// additional overlapping sheet adds 1100 mm. The last sheet may be shared
// by the two leaves when their combined requirements fit its full width.
// No cutting instructions, prices, or production approval are generated.
export const FINISHED_GATE_SHEET_POLICY='c10-shared-leaves-v1';
const C10_FULL=1190,C10_WORK=1100;
export function finishedGateSheetCounts(leftMm,rightMm,wicketMm){
 if(![leftMm,rightMm,wicketMm].every(v=>Number.isSafeInteger(v)&&v>0&&v<=8000))throw Error('Проверьте ширину створок без ответок');
 const count=w=>Math.max(1,Math.ceil((w-(C10_FULL-C10_WORK))/C10_WORK));
 const left=count(leftMm),right=count(rightMm);
 const leftLast=leftMm-(left-1)*C10_WORK,rightLast=rightMm-(right-1)*C10_WORK;
 return {gate:left+right-(leftLast+rightLast<=C10_FULL?1:0),wicket:count(wicketMm)};
}
export function finishedGateSheetPurchases(d){
 if(d.forgedFrame||d.fill!=='sheet'||!['С10','C10'].includes(String(d.sheetSpec?.profile??'').trim().toUpperCase()))return [];
 const x=d.dimensions;
 if(!x||![x.gateWidthMm,x.wicketWidthMm,x.gateHeightMm,x.wicketHeightMm].every(v=>Number.isSafeInteger(v)&&v>0))return [];
 // Standard finished kit: two 25 mm receivers, 20 mm central
 // gate gap, 10 mm wicket gap. No post/installation dimension inference.
 // Legacy standard envelope retains its previously confirmed 3+1 count;
 // nonstandard widths require explicitly selected standard hardware.
 if(d.hardwareSpec!=='standard'&&(x.gateWidthMm!==3400||x.wicketWidthMm!==1000))return [];
 const gateClear=x.gateWidthMm-50-20,wicketClear=x.wicketWidthMm-50-10;
 const count=finishedGateSheetCounts(Math.floor(gateClear/2),Math.ceil(gateClear/2),wicketClear);
 const length=h=>h+(d.article==='Арт.6'?0:300);
 const gateLength=length(x.gateHeightMm),wicketLength=length(x.wicketHeightMm);
 const fields={widthMm:C10_FULL,workingWidthMm:C10_WORK};
 if(gateLength===wicketLength)return [{lineKey:'gate-fill',...fields,lengthMm:gateLength,quantity:count.gate+count.wicket}];
 return [{lineKey:'gate-fill-gate',...fields,lengthMm:gateLength,quantity:count.gate},{lineKey:'gate-fill-wicket',...fields,lengthMm:wicketLength,quantity:count.wicket}];
}
