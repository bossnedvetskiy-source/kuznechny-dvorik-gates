const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const businessDateFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Yekaterinburg',year:'numeric',month:'2-digit',day:'2-digit'});
export function financeBusinessDate(at){if(!stamp(at))throw Error('Проверьте дату');const parts=Object.fromEntries(businessDateFormatter.formatToParts(new Date(at)).map(p=>[p.type,p.value]));return parts.year+'-'+parts.month+'-'+parts.day}
