const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const businessDateFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Yekaterinburg',year:'numeric',month:'2-digit',day:'2-digit'});
export function financeBusinessDate(at){if(!stamp(at))throw Error('Проверьте дату');const parts=Object.fromEntries(businessDateFormatter.formatToParts(new Date(at)).map(p=>[p.type,p.value]));return parts.year+'-'+parts.month+'-'+parts.day}

// Single calendar rule shared by training and authenticated accrual views.
export function payrollScheduleDates(month){
 if(typeof month!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('Проверьте расчётный месяц');
 const [year,m]=month.split('-').map(Number);
 if(year<1000||year>=9999)throw Error('Месяц вне диапазона');
 const next=m===12?String(year+1)+'-01':String(year)+'-'+String(m+1).padStart(2,'0');
 return {advanceDate:month+'-25',finalDate:next+'-10'};
}

// Monday–Sunday is a reporting interval only, not an agreed payment due date.
export function installationWeek(date){
 const start=new Date(date+'T00:00:00.000Z');
 start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7);
 const end=new Date(start);end.setUTCDate(end.getUTCDate()+6);
 return {weekStart:start.toISOString().slice(0,10),weekEnd:end.toISOString().slice(0,10)};
}
