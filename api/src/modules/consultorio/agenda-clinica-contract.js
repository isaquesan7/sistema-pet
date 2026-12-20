// Agenda follows the Brazilian civil time used by the clinic and portal.
const tz="America/Sao_Paulo";
const fmt = new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
export function clinicParts(date){
 const parts=Object.fromEntries(fmt.formatToParts(new Date(date)).map(p=>[p.type,p.value]));
 const day=Number(parts.day),month=Number(parts.month),year=Number(parts.year);
 return {date:`${parts.year}-${parts.month}-${parts.day}`,dia:new Date(Date.UTC(year,month-1,day)).getUTCDay(),minutes:Number(parts.hour)*60+Number(parts.minute)+Number(parts.second)/60};
}
export function minutes(value){return Number(value.slice(0,2))*60+Number(value.slice(3,5));}
export function validWeeklyWindows(rows){
 if(!Array.isArray(rows)||rows.length>14)return false;
 if(rows.some(x=>!Number.isInteger(x.dia)||x.dia<0||x.dia>6||!/^([01]\d|2[0-3]):[0-5]\d$/.test(x.inicio)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(x.fim)||x.inicio>=x.fim))return false;
 return rows.every((a,i)=>!rows.some((b,j)=>i!==j&&a.dia===b.dia&&a.inicio<b.fim&&b.inicio<a.fim));
}
export function withinClinicHours(horarios,inicio,fim){
 if(horarios===null||horarios===undefined)return true; // legacy: only enforce after deliberate configuration
 const start=clinicParts(inicio),end=clinicParts(fim);
 return start.date===end.date&&horarios.some(h=>h.dia===start.dia&&start.minutes>=minutes(h.inicio)&&end.minutes<=minutes(h.fim));
}
export function agendaRange(inicio,fim){
 const from=new Date(inicio),to=new Date(fim);
 if(!Number.isFinite(+from)||!Number.isFinite(+to)||to<=from||to-from>43*86400000)throw Error("PERIODO_INVALIDO");
 return {from,to};
}
export function agendaOverlap(inicio,fim){
 return {status:{in:["AGUARDANDO","EM_ATENDIMENTO"]},agendadoPara:{lt:fim},OR:[{agendamentoFim:{gt:inicio}},{agendamentoFim:null,agendadoPara:{gt:new Date(+inicio-1800000)}}]};
}
export function serviceAgendaKind(item){
 const n=(item?.categoria?.nome||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
 if(/^exames?$/.test(n))return "EXAME";
 if(/^procedimentos?$/.test(n))return "PROCEDIMENTO";
 if(/^vacinas?$/.test(n))return "VACINA";
 if(/^vermifugos?$/.test(n))return "VERMIFUGO";
 return "CONSULTA";
}
