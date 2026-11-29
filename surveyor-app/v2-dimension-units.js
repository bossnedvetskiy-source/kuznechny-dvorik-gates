// Display adapter only; all persisted dimensions and engine contracts remain in mm.
// Accept Russian decimal comma and dot, with exact whole-millimetre resolution.
export function formatMetres(mm){
 if(mm===''||mm===null||mm===undefined)return '';
 const n=Number(mm);return Number.isFinite(n)?String(n/1000):'';
}
export function parseMetres(raw){
 const text=String(raw).trim();
 if(!text)return '';
 const match=/^(-?)(\d+)(?:[.,](\d{0,3}))?$/.exec(text);
 if(!match)return 'invalid';
 const mm=Number(match[2])*1000+Number((match[3]??'').padEnd(3,'0'));
 return Number.isSafeInteger(mm)?String(match[1]==='-'?-mm:mm):'invalid';
}
export function dimensionInputAttrs(inMetres,defaultAttrs){
 return inMetres?'type="text" inputmode="decimal" data-dimension-unit="m" maxlength="18"':defaultAttrs;
}
export const displayDimension=(key,value,keys)=>keys.includes(key)?formatMetres(value):value;
export const readDimension=(key,value,keys)=>keys.includes(key)?parseMetres(value):value;

// Human-facing measured dimensions, not fabrication dimensions or engine values.
export const measuredMetres=mm=>formatMetres(mm).replace('.',',');
export const measuredSize=(widthMm,heightMm)=>measuredMetres(widthMm)+' × '+measuredMetres(heightMm)+' м';
