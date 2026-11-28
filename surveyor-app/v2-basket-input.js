import {SLIDING_DEFAULTS,PRODUCT_TYPES} from './v2-product-editor.js';
import {SWING_DEFAULTS} from './v2-swing-frame.js';
import {ART_GATE_STANDARD,artGateRequest} from './v2-art-gates.js';
import {ART_FENCE_DEFAULTS} from './v2-art-fences.js';
import {PICKET_DEFAULTS,PICKET_SIDES,PICKET_CORNERS} from './v2-pickets.js';
import {PROFILE_FENCE_DEFAULTS} from './v2-profile-fence.js';
import {CANOPY_DEFAULTS} from './v2-canopy-input.js';
const defaults={sliding:SLIDING_DEFAULTS,frames:SWING_DEFAULTS,artFences:ART_FENCE_DEFAULTS,profileFence:PROFILE_FENCE_DEFAULTS,canopy:CANOPY_DEFAULTS};
export const BASKET_LIMIT=50;
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
function fields(source,schema){
 const out={...schema};
 if(!plain(source))return out;
 for(const key of Object.keys(schema)){
  if(!Object.hasOwn(source,key))continue;
  const v=source[key];
  if(typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)||typeof v==='string'&&v.length<=80)out[key]=v;
  else throw Error('Некорректное поле: '+key);
 }
 return out;
}
export function normalizeBasketDraft(kind,input){
 if(!PRODUCT_TYPES.some(p=>p.id===kind))throw Error('Неизвестный вид изделия');
 if(kind==='artGates'){
  if(!plain(input)||typeof input.article!=='string')throw Error('Выберите артикул');
  const {article,installation,posts,...dimensions}=artGateRequest(input.article,fields(input.dimensions,ART_GATE_STANDARD),fields(input.options,{installation:false,posts:false}));
  return {article,dimensions,options:{installation,posts}};
 }
 if(kind==='pickets'){
  const sides={},corners={};
  if(input?.version===2){
   for(const id of PICKET_SIDES)if(plain(input.sides?.[id]))sides[id]=fields(input.sides[id],PICKET_DEFAULTS);
   for(const [a,b] of PICKET_CORNERS)if(input.corners?.[a+b]===true)corners[a+b]=true;
  }else sides['А']=fields(input,PICKET_DEFAULTS);
  if(!Object.keys(sides).length)throw Error('Добавьте сторону');
  return {version:2,active:PICKET_SIDES.includes(input?.active)&&Object.hasOwn(sides,input.active)?input.active:Object.keys(sides)[0],sides,corners};
 }
 return fields(input,defaults[kind]);
}
