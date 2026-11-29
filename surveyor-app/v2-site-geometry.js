import {objectGeometryManifest} from './v2-geometry.js';
// Site axes: +X right, +Y up in plan; 0 degrees +X, CCW positive.
// All local lengths are derived; placements never override them.
// Explicit surveyed reference point and direction required for each side.
// No inferred corners, post footprints, closed perimeter or placement of other products.
const finite=n=>typeof n==='number'&&Number.isFinite(n);
function placementFor(p){
 if(!p||typeof p.itemId!=='string'||!['А','Б','В','Г'].includes(p.sideId)||![p.xMm,p.yMm,p.angleDeg].every(finite)||Math.abs(p.xMm)>1e8||Math.abs(p.yMm)>1e8||p.angleDeg<0||p.angleDeg>=360)throw Error('Укажите начало и измеренное направление стороны');
 return {itemId:p.itemId,sideId:p.sideId,xMm:p.xMm,yMm:p.yMm,angleDeg:p.angleDeg};
}
export function siteGeometryView(items,placements=[]){
 const manifest=objectGeometryManifest(items);
 if(!Array.isArray(placements)||placements.length>200)throw Error('Некорректные привязки');
 const available=new Map(),unplacedProducts=[];
 for(const e of manifest.entries){
  if(e.geometry?.scope!=='independent-side-lines'){unplacedProducts.push({itemId:e.itemId,kind:e.kind,reason:e.error||'Нет утверждённого правила пространственной привязки изделия'});continue}
  for(const s of e.geometry.model.sides)available.set(e.itemId+':'+s.sideId,{entry:e,side:s});
 }
 const placed=[],seen=new Set();
 for(const raw of placements){
  const p=placementFor(raw),key=p.itemId+':'+p.sideId,source=available.get(key);
  if(seen.has(key))throw Error('Повторная привязка стороны');
  if(!source)throw Error('Сторона отсутствует в текущем расчёте');
  seen.add(key);
  const s=source.side,radians=p.angleDeg*Math.PI/180,cos=Math.cos(radians),sin=Math.sin(radians);
  const point=t=>({xMm:p.xMm+t*cos,yMm:p.yMm+t*sin});
  const project=(values,role)=>values.map((v,i)=>({elementId:key+':'+role+':'+i,role:v.role||role,from:point(v.fromMm),to:point(v.toMm),widthMm:v.widthMm}));
  placed.push({itemId:p.itemId,sideId:p.sideId,kind:source.entry.kind,lengthMm:s.lengthMm,start:point(0),end:point(s.lengthMm),angleDeg:p.angleDeg,
    spans:project(s.spans,'span'),posts:project(s.posts,'post'),openings:project(s.openings,'opening'),openingOrderVerified:s.openingOrderVerified});
 }
 return {version:1,unit:'mm',status:'preliminary',coordinateSystem:'site-local-xy',canReleaseProduction:false,siteLayoutVerified:false,placed,
   unplacedSides:[...available].filter(([key])=>!seen.has(key)).map(([,v])=>({itemId:v.entry.itemId,sideId:v.side.sideId,lengthMm:v.side.lengthMm})),unplacedProducts};
}
