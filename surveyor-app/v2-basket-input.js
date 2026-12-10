import {SLIDING_DEFAULTS,PRODUCT_TYPES} from './v2-product-editor.js';
import {SWING_DEFAULTS,BUILT_IN_GEOMETRY_VERSION} from './v2-swing-frame.js';
import {ART_GATE_STANDARD,ART_GATE_CATALOG,artGateRequest,normalizeForgedFrame,normalizeArtGatePaint,normalizeArtGateHardware,normalizePatternPosition} from './v2-art-gates.js';
import {ART_FENCE_DEFAULTS} from './v2-art-fences.js';
import {PICKET_DEFAULTS,PICKET_SIDES,PICKET_CORNERS} from './v2-pickets.js';
import {PROFILE_FENCE_DEFAULTS} from './v2-profile-fence.js';
import {CANOPY_DEFAULTS} from './v2-canopy-input.js';
import {sheetMaterialFor,normalizeSheetSpec} from './v2-sheet-spec.js';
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
// Omit the unselected version marker to preserve exact legacy draft identity.
function frameVersion(kind,out){if(kind==='frames'){if(out.builtInGeometryVersion==='')delete out.builtInGeometryVersion;else if(out.builtInGeometryVersion!==BUILT_IN_GEOMETRY_VERSION)throw Error('Неизвестная версия узла калитки');}return out}
// Optional order is omitted for unknown legacy records, retaining prior identity.
function fenceFields(source,schema){const out=fields(source,schema);if(out.openingOrder==='unknown')delete out.openingOrder;return out;}
export function normalizeBasketDraft(kind,input){
 if(!PRODUCT_TYPES.some(p=>p.id===kind))throw Error('Неизвестный вид изделия');
 if(kind==='artGates'){
  if(!plain(input)||typeof input.article!=='string')throw Error('Выберите артикул');
  const {article,installation,posts,...dimensions}=artGateRequest(input.article,fields(input.dimensions,ART_GATE_STANDARD),fields(input.options,{installation:false,posts:false}));
  const out={article,dimensions,options:{installation,posts}};
  const pattern=normalizePatternPosition(article,input.patternPosition);if(pattern)out.patternPosition=pattern;
  if(Object.hasOwn(input,'forgedFrame')){out.forgedFrame=normalizeForgedFrame(input.forgedFrame);if(!['open','sheet'].includes(input.fill))throw Error('Уточните заполнение каркаса')}
  if(input.fill!==undefined&&input.fill!=='unknown'){if(!['sheet','open','other'].includes(input.fill))throw Error('Уточните заполнение');out.fill=input.fill}
  const paint=normalizeArtGatePaint(input.paintSpec);if(paint){if(out.forgedFrame)throw Error('Покраска готового изделия не относится к каркасу');out.paintSpec=paint;}
  const hardware=normalizeArtGateHardware(input.hardwareSpec);if(hardware){if(out.forgedFrame)throw Error('Фурнитура готового изделия не относится к каркасу');out.hardwareSpec=hardware;}
  const spec=normalizeSheetSpec(input.sheetSpec,sheetMaterialFor(kind,out));if(spec)out.sheetSpec=spec;
  return out;
 }
 if(kind==='pickets'){
  const sides={},corners={};
  if(input?.version===2){
   for(const id of PICKET_SIDES)if(plain(input.sides?.[id]))sides[id]=fenceFields(input.sides[id],PICKET_DEFAULTS);
   for(const [a,b] of PICKET_CORNERS)if(input.corners?.[a+b]===true)corners[a+b]=true;
  }else sides['А']=fenceFields(input,PICKET_DEFAULTS);
  if(!Object.keys(sides).length)throw Error('Добавьте сторону');
  return {version:2,active:PICKET_SIDES.includes(input?.active)&&Object.hasOwn(sides,input.active)?input.active:Object.keys(sides)[0],sides,corners};
 }
 const out=frameVersion(kind,kind==='profileFence'?fenceFields(input,defaults[kind]):fields(input,defaults[kind]));
 // Keep exact legacy input identity when no site facts were recorded.
 if(kind==='sliding'){if(out.rollbackFreeMm==='')delete out.rollbackFreeMm;if(out.rollbackSide==='unknown'&&!Object.hasOwn(out,'rollbackFreeMm'))delete out.rollbackSide;}
 const spec=normalizeSheetSpec(input?.sheetSpec,sheetMaterialFor(kind,out));if(spec)out.sheetSpec=spec;
 return out;
}

// Recovery input is NOT an accepted basket line. Preserve unfinished numeric
// strings (including empty strings), never a quote, customer or owner costs.
export function recoveryDraft(kind,source){
 if(!plain(source)||!PRODUCT_TYPES.some(p=>p.id===kind))throw Error('Некорректный черновик');
 if(kind==='artGates'){
  if(!ART_GATE_CATALOG.some(x=>x.article===source.article))throw Error('Выберите артикул');
  const out={article:source.article,dimensions:fields(source.dimensions,ART_GATE_STANDARD),options:fields(source.options,{installation:false,posts:false})};
  const pattern=normalizePatternPosition(source.article,source.patternPosition);if(pattern)out.patternPosition=pattern;
  if(Object.hasOwn(source,'forgedFrame')){out.forgedFrame=normalizeForgedFrame(source.forgedFrame);if(!['open','sheet'].includes(source.fill))throw Error('Уточните заполнение каркаса')}
  if(['sheet','open','other'].includes(source.fill))out.fill=source.fill;
  const paint=normalizeArtGatePaint(source.paintSpec);if(paint){if(out.forgedFrame)throw Error('Покраска готового изделия не относится к каркасу');out.paintSpec=paint;}
  const hardware=normalizeArtGateHardware(source.hardwareSpec);if(hardware){if(out.forgedFrame)throw Error('Фурнитура готового изделия не относится к каркасу');out.hardwareSpec=hardware;}
  const spec=normalizeSheetSpec(source.sheetSpec,sheetMaterialFor(kind,out),{recovery:true});if(spec)out.sheetSpec=spec;return out;
 }
 // Picket normalization only filters known sides/fields; no geometry is approved.
 if(kind==='pickets')return normalizeBasketDraft(kind,source);
 const out=frameVersion(kind,fields(source,defaults[kind]));const spec=normalizeSheetSpec(source.sheetSpec,sheetMaterialFor(kind,out),{recovery:true});if(spec)out.sheetSpec=spec;return out;
}
