export const TZ="America/Sao_Paulo";
const dateFmt=new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
export function localDateTime(date){const p=Object.fromEntries(dateFmt.formatToParts(new Date(date)).map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;}
export const today=()=>localDateTime(new Date()).slice(0,10);
export const isoAt=(date,time="00:00")=>new Date(date+"T"+time+":00-03:00").toISOString();
export const addDays=(date,n)=>{const d=new Date(date+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
export const weekday=date=>new Date(date+"T00:00:00Z").getUTCDay();
export const formatDay=(date,options)=>new Intl.DateTimeFormat("pt-BR",{timeZone:"UTC",...options}).format(new Date(date+"T12:00:00Z"));
export function daysFor(date,mode){
 if(mode==="day")return [date];
 const first=mode==="month"?date.slice(0,7)+"-01":date;
 const start=addDays(first,-((weekday(first)+6)%7));
 const days=mode==="week"?7:Math.ceil((((weekday(first)+6)%7)+new Date(Date.UTC(Number(date.slice(0,4)),Number(date.slice(5,7)),0)).getUTCDate())/7)*7;
 return Array.from({length:days},(_,i)=>addDays(start,i));
}
export function navigateDate(date,mode,delta){
 if(mode!=="month")return addDays(date,delta*(mode==="week"?7:1));
 const d=new Date(date.slice(0,7)+"-01T00:00:00Z");d.setUTCMonth(d.getUTCMonth()+delta);return d.toISOString().slice(0,10);
}
export const clock=v=>localDateTime(v).slice(11);
export const hourLabel=minute=>String(Math.floor(minute/60)).padStart(2,"0")+":"+String(minute%60).padStart(2,"0");
export const minuteOf=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
export const endAt=a=>a.agendamentoFim||new Date(+new Date(a.agendadoPara)+1800000).toISOString();
export const overlaps=(start,end,from,to)=>+new Date(start)<+new Date(to)&&+new Date(end)>+new Date(from);
export const active=a=>["AGUARDANDO","EM_ATENDIMENTO"].includes(a.status);
export const types={CONSULTA:"Consulta",RETORNO:"Retorno",VACINA:"Vacina",VERMIFUGO:"Vermífugo",EXAME:"Exame",PROCEDIMENTO:"Procedimento"};
export const statusText=a=>a.status==="AGUARDANDO"?(a.confirmadoEm?"Confirmado":"Agendado"):({EM_ATENDIMENTO:"Em atendimento",FINALIZADO:"Finalizado",CANCELADO:"Cancelado"}[a.status]||a.status);
export const configuredHours=()=>Array.from({length:6},(_,i)=>({dia:i+1,inicio:"09:00",fim:"17:00"}));
