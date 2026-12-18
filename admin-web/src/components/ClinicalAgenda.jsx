import {useMemo,useRef,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {CalendarDays,CalendarClock,ChevronLeft,ChevronRight,Clock3,Plus,Settings2,LockKeyhole,Stethoscope,CheckCircle2,Syringe,FlaskConical,HeartPulse,Pill,UserRound,ArrowUpRight} from "lucide-react";
import api,{getApiErrorMessage} from "../lib/api.js";
import {getSelectedCompanyId} from "../lib/storage.js";
import {formatCurrency} from "../lib/formatters.js";
import StyledSelect from "./StyledSelect.jsx";
import Modal from "./Modal.jsx";
import FormField from "./FormField.jsx";
import InlineNotice from "./InlineNotice.jsx";
import QuickTutorPet from "./QuickTutorPet.jsx";
import {today,isoAt,addDays,weekday,formatDay,daysFor,navigateDate,clock,hourLabel,minuteOf,endAt,overlaps,active,types,statusText,configuredHours,localDateTime} from "./clinical-agenda-utils.js";
import "../clinical-agenda.css";
const modes=[["day","Diária"],["week","Semanal"],["month","Mensal"]];
const icons={CONSULTA:Stethoscope,RETORNO:CalendarClock,VACINA:Syringe,VERMIFUGO:Pill,EXAME:FlaskConical,PROCEDIMENTO:HeartPulse};
const emptyData={atendimentos:[],bloqueios:[],ocupacoesExternas:[],config:null};
const weekdays=["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"];
function vetName(id,professionals){return professionals.find(v=>v.id===id)?.nome||"Profissional";}
function labelDate(date){return formatDay(date,{weekday:"short",day:"2-digit",month:"short"});}
function EventCard({a,onClick,muted=false}){
 const Icon=icons[a.tipo]||Stethoscope;
 return <button type="button" className={`pv-agenda-event tone-${a.tipo?.toLowerCase()||"consulta"} ${muted?"is-other":""} ${a.status==="CANCELADO"?"is-cancelled":""}`} onClick={onClick} aria-label={`${a.pet?.nome} · ${a.titulo} · ${clock(a.agendadoPara)}`}><Icon size={16}/><div><strong>{a.pet?.nome||"Paciente"}</strong><small>{a.titulo} · {clock(a.agendadoPara)}–{clock(endAt(a))}</small><small>{a.veterinario?.nome||"A definir"} · {statusText(a)}</small></div><span className="pv-agenda-state">{a.confirmadoEm&&a.status==="AGUARDANDO"?<CheckCircle2 size={15}/>:null}</span></button>;
}
function isOpen(config,day,time,end){return !config||config.horarios?.some(h=>h.dia===weekday(day)&&minuteOf(h.inicio)<=time&&minuteOf(h.fim)>=end);}
export default function ClinicalAgenda({orgId,companyId,clients,services,professionals,canEdit,onOpenVisit,refreshClinic}){
 const [date,setDate]=useState(today),[mode,setMode]=useState("day"),[vet,setVet]=useState(""),[dialog,setDialog]=useState(null),[notice,setNotice]=useState("");
 const days=useMemo(()=>daysFor(date,mode),[date,mode]),range={inicio:isoAt(days[0]),fim:isoAt(addDays(days.at(-1),1))};
 const q=useQuery({queryKey:["clinic-agenda",orgId,companyId,range.inicio,range.fim,vet],enabled:Boolean(orgId&&companyId),queryFn:async()=>(await api.get("/consultorio/agenda",{params:{...range,veterinarioId:vet||undefined}})).data.dados});
 const data=q.data||emptyData,events=data.atendimentos,blocks=data.bloqueios,external=data.ocupacoesExternas;
 const minTime=Math.max(0,Math.min(8*60,...(data.config?.horarios||[]).map(h=>minuteOf(h.inicio)),...events.map(a=>minuteOf(clock(a.agendadoPara)))));
 const maxTime=Math.min(1440,Math.max(18*60,...(data.config?.horarios||[]).map(h=>minuteOf(h.fim)),...events.map(a=>minuteOf(clock(endAt(a)))||1440)));
 const slots=Array.from({length:Math.max(1,Math.ceil((maxTime-Math.floor(minTime/30)*30)/30))},(_,i)=>Math.floor(minTime/30)*30+i*30);
 const openEvent=a=>setDialog({kind:"event",a});
 const openSlot=(day,time)=>{setNotice("");setDialog({kind:"create",when:day+"T"+time,vet});};
 const refresh=async()=>{await Promise.all([q.refetch(),refreshClinic()]);};
 const onSuccess=async(message)=>{setDialog(null);setNotice(message);await refresh();};
 const eventsDay=day=>events.filter(a=>overlaps(a.agendadoPara,endAt(a),isoAt(day),isoAt(addDays(day,1))));
 const relevantBlock=b=>!b.veterinarioId||!vet||b.veterinarioId===vet;
 function cell(day,min){
  const interval=isoAt(day,hourLabel(min)),end=new Date(+new Date(interval)+1800000).toISOString();
  const occupying=events.filter(a=>overlaps(a.agendadoPara,endAt(a),interval,end));
  const starting=occupying.filter(a=>+new Date(a.agendadoPara)>=+new Date(interval)||min===slots[0]&&+new Date(a.agendadoPara)<+new Date(interval));
  const bs=blocks.filter(b=>overlaps(b.inicio,b.fim,interval,end)&&relevantBlock(b));
  const busyExt=external.some(b=>overlaps(b.inicio,b.fim,interval,end));
  const closed=!isOpen(data.config,day,min,min+30),past=+new Date(interval)<=Date.now();
  const blocked=occupying.some(active)||bs.length||busyExt||closed;
  const startingBlocks=bs.filter(b=>+new Date(b.inicio)>=+new Date(interval)||min===slots[0]&&+new Date(b.inicio)<+new Date(interval));
  return <div key={day} className={`pv-agenda-cell ${blocked?"is-busy":""} ${closed?"is-closed":""}`}>
   {starting.filter(a=>!vet||a.veterinarioId===vet||!a.veterinarioId||active(a)).map(a=><EventCard key={a.id} a={a} muted={Boolean(vet&&a.veterinarioId&&a.veterinarioId!==vet)} onClick={()=>openEvent(a)}/>)}
   {startingBlocks.map(b=><button type="button" key={b.id} className="pv-agenda-block" onClick={()=>setDialog({kind:"blockDetail",b})}><LockKeyhole size={15}/><span><strong>{b.motivo}</strong><small>{b.veterinarioId?vetName(b.veterinarioId,professionals):"Todo o consultório"} · {clock(b.inicio)}–{clock(b.fim)}</small></span></button>)}
   {!starting.length&&!startingBlocks.length&&(busyExt?<span className="pv-agenda-slot-text"><LockKeyhole size={14}/> Ocupado em outro CNPJ</span>:blocked?<span className="pv-agenda-slot-text">{closed?"Fora do horário":bs.length?"Bloqueado":"Ocupado"}</span>:<button type="button" className="pv-agenda-free" aria-label={`Agendar ${day} às ${hourLabel(min)}`} disabled={past||!canEdit} onClick={()=>openSlot(day,hourLabel(min))}><Plus size={15}/> {past?"Horário passado":"Disponível"}</button>)}
   {starting.length>0&&!blocked&&!past&&canEdit&&<button className="pv-agenda-free" onClick={()=>openSlot(day,hourLabel(min))}><Plus size={14}/> Disponível</button>}
  </div>;
 }
 const caption=mode==="month"?formatDay(date,{month:"long",year:"numeric"}):mode==="week"?`${formatDay(days[0],{day:"numeric",month:"short"})} – ${formatDay(days.at(-1),{day:"numeric",month:"short",year:"numeric"})}`:formatDay(date,{weekday:"long",day:"numeric",month:"long",year:"numeric"});
 return <section className="pv-agenda panel">
  <header className="pv-agenda-heading"><div className="pv-agenda-title"><span className="pv-agenda-icon"><CalendarDays size={23}/></span><div><h2>Agenda veterinária</h2><p>Horários, consultas e retornos do CNPJ atual.</p></div></div><div className="pv-agenda-actions"><button type="button" className="secondary-button" disabled={!canEdit||q.isLoading||q.isError} onClick={()=>setDialog({kind:"config"})}><Settings2 size={17}/> Horários</button><button type="button" className="secondary-button" disabled={!canEdit||q.isLoading||q.isError} onClick={()=>setDialog({kind:"block",when:date+"T09:00",vet})}><LockKeyhole size={17}/> Bloquear horário</button><button type="button" className="primary-button" disabled={!canEdit||q.isLoading||q.isError} onClick={()=>openSlot(date,"09:00")}><Plus size={17}/> Novo agendamento</button></div></header>
  <div className="pv-agenda-controls"><div className="pv-agenda-period"><button type="button" className="icon-button" aria-label="Período anterior" onClick={()=>setDate(navigateDate(date,mode,-1))}><ChevronLeft size={19}/></button><div className="pv-agenda-period-label"><strong>{caption}</strong><input aria-label="Data da agenda" type="date" value={date} onChange={e=>e.target.value&&setDate(e.target.value)}/></div><button type="button" className="icon-button" aria-label="Próximo período" onClick={()=>setDate(navigateDate(date,mode,1))}><ChevronRight size={19}/></button><button type="button" className="secondary-button" onClick={()=>setDate(today())}>Hoje</button></div><div className="pv-agenda-filters"><StyledSelect aria-label="Veterinário da agenda" value={vet} onChange={e=>setVet(e.target.value)}><option value="">Todos os veterinários</option>{professionals.map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}</StyledSelect><nav className="pv-agenda-modes" aria-label="Período de visualização">{modes.map(([id,label])=><button type="button" key={id} className={mode===id?"is-active":""} aria-pressed={mode===id} onClick={()=>setMode(id)}>{label}</button>)}</nav></div></div>
  {notice&&<InlineNotice tone="success">{notice}</InlineNotice>}
  {!q.isLoading&&!q.isError&&<div className="pv-agenda-legend">{Object.entries(types).map(([key,name])=><span key={key} className={`tone-${key.toLowerCase()}`}><i/>{name}</span>)}<small><Clock3 size={14}/> Horário de Brasília · 1 atendimento por CNPJ</small></div>}
  {q.isLoading?<div className="loading-state">Carregando agenda...</div>:q.isError?<InlineNotice tone="error">{getApiErrorMessage(q.error)} <button type="button" className="secondary-button" onClick={()=>q.refetch()}>Tentar novamente</button></InlineNotice>:mode==="month"?
   <div className="pv-agenda-month">{[1,2,3,4,5,6,0].map(d=><strong className="pv-agenda-weekday" key={d}>{weekdays[d].slice(0,3)}</strong>)}{days.map(day=>{const all=eventsDay(day).filter(a=>!vet||a.veterinarioId===vet||!a.veterinarioId);const num=blocks.filter(b=>relevantBlock(b)&&overlaps(b.inicio,b.fim,isoAt(day),isoAt(addDays(day,1)))).length;return <button type="button" key={day} className={`pv-agenda-month-day ${day===today()?"is-today":""} ${day.slice(0,7)!==date.slice(0,7)?"is-outside":""}`} onClick={()=>{setDate(day);setMode("day");}}><strong>{Number(day.slice(-2))}</strong><small>{all.length?all.length+" atendimento(s)":" "}</small>{all.slice(0,3).map(a=><span key={a.id} className={`pv-agenda-month-event tone-${a.tipo?.toLowerCase()||"consulta"}`}><i/>{clock(a.agendadoPara)} {a.pet?.nome}</span>)}{num>0&&<small><LockKeyhole size={12}/> {num} bloqueio(s)</small>}{all.length>3&&<small>+{all.length-3}</small>}</button>})}</div>:
   <div className="pv-agenda-grid-scroll"><div className={`pv-agenda-grid ${mode==="week"?"is-week":""}`} style={{gridTemplateColumns:`68px repeat(${days.length}, minmax(${mode==="week"?"150px":"0"},1fr))`}}><div className="pv-agenda-colhead">Hora</div>{days.map(day=><div key={day} className={`pv-agenda-colhead ${day===today()?"is-today":""}`}>{labelDate(day)}</div>)}{slots.map(min=><AgendaRow key={min} min={min}>{days.map(day=>cell(day,min))}</AgendaRow>)}</div></div>}
  {dialog&&!q.isError&&<AgendaDialog key={dialog.kind+":"+(dialog.a?.id||dialog.b?.id||"new")} dialog={dialog} data={data} clients={clients} services={services} professionals={professionals} canEdit={canEdit} companyId={companyId} orgId={orgId} onClose={()=>setDialog(null)} setDialog={setDialog} onSuccess={onSuccess} onOpenVisit={onOpenVisit}/>}
 </section>;
}
function AgendaRow({min,children}){return <><div className="pv-agenda-time">{hourLabel(min)}</div>{children}</>;}
function AgendaDialog({dialog,data,clients,services,professionals,canEdit,companyId,orgId,onClose,setDialog,onSuccess,onOpenVisit}){
 const a=dialog.a,b=dialog.b,kind=dialog.kind;
 const [form,setForm]=useState(()=>({clienteId:"",petId:"",itemCatalogoId:"",queixaPrincipal:"",vet:a?.veterinarioId||dialog.vet||"",when:a?localDateTime(a.agendadoPara):dialog.when||today()+"T09:00",end:dialog.when?localDateTime(new Date(+new Date(dialog.when+":00-03:00")+1800000)):today()+"T10:00",motivo:""}));
 const [hours,setHours]=useState(()=>data.config?.horarios??configuredHours());
 const [error,setError]=useState(""),[waiting,setWaiting]=useState(false),[uncertain,setUncertain]=useState(false);
 const lock=useRef(false),key=useRef(crypto.randomUUID());
 const field=(name,value)=>setForm(f=>({...f,[name]:value}));
 const dateIso=v=>new Date(v+":00-03:00").toISOString();
 const service=services.find(x=>x.id===form.itemCatalogoId);
 const enabled=kind==="create"?form.clienteId&&form.petId&&service&&form.vet&&form.when:kind==="move"?form.vet&&form.when:kind==="block"?form.when&&form.end&&form.motivo.trim()&&form.end>form.when: true;
 async function act(action){
  if(lock.current||!canEdit||getSelectedCompanyId()!==companyId)return;
  lock.current=true;setWaiting(true);setError("");
  try{
   if(action==="create")await api.post("/consultorio/agenda/agendamentos",{chaveAgenda:key.current,clienteId:form.clienteId,petId:form.petId,itemCatalogoId:form.itemCatalogoId,veterinarioId:form.vet,agendadoPara:dateIso(form.when),queixaPrincipal:form.queixaPrincipal||null});
   if(action==="move")await api.patch(`/consultorio/agenda/agendamentos/${a.id}`,{agendadoPara:dateIso(form.when),veterinarioId:form.vet,versao:a.updatedAt});
   if(action==="confirm")await api.post(`/consultorio/agenda/agendamentos/${a.id}/confirmar`,{versao:a.updatedAt});
   if(action==="cancel")await api.post(`/consultorio/atendimentos/${a.id}/cancelar`,{});
   if(action==="start"){await api.post(`/consultorio/atendimentos/${a.id}/iniciar`,{});await onSuccess("Atendimento iniciado.");onOpenVisit(a.id);return;}
   if(action==="config")await api.put("/consultorio/agenda/configuracao",{horarios:hours,versao:data.config?.updatedAt||null});
   if(action==="block")await api.post("/consultorio/agenda/bloqueios",{inicio:dateIso(form.when),fim:dateIso(form.end),veterinarioId:form.vet||null,motivo:form.motivo.trim()});
   if(action==="unblock")await api.delete(`/consultorio/agenda/bloqueios/${b.id}`);
   await onSuccess({create:"Agendamento registrado.",move:"Horário atualizado.",confirm:"Agendamento confirmado.",cancel:"Agendamento cancelado.",config:"Horários salvos.",block:"Horário bloqueado.",unblock:"Horário liberado."}[action]);
  }catch(e){if(action==="create"&&(!e.response||e.response.status>=500))setUncertain(true);setError(getApiErrorMessage(e));}finally{lock.current=false;setWaiting(false);}
 }
 function close(){if(!lock.current&&(!uncertain||window.confirm("O agendamento pode ter sido salvo. Confira a agenda antes de criar novamente.")))onClose();}
 const title={create:"Novo agendamento",move:"Reagendar atendimento",event:"Detalhes do agendamento",config:"Horários do consultório",block:"Bloquear horário",blockDetail:"Horário bloqueado"}[kind];
 const vetOptions=<StyledSelect aria-label="Veterinário" value={form.vet} disabled={waiting||uncertain||(kind==="move"&&Boolean(a.aplicacaoAgendada))} onChange={e=>field("vet",e.target.value)}><option value="">{kind==="block"?"Todo o consultório":"Selecione"}</option>{a?.veterinarioId&&!professionals.some(v=>v.id===a.veterinarioId)&&<option value={a.veterinarioId}>{a.veterinario?.nome||"Profissional atual"}</option>}{professionals.map(v=><option key={v.id} value={v.id}>{v.nome}</option>)}</StyledSelect>;
 const button=(action,label,cls="secondary-button",disabled=false)=><button type="button" className={cls} disabled={waiting||disabled} onClick={()=>act(action)}>{label}</button>;
 return <Modal open title={title} subtitle={kind==="config"?"Defina os períodos de atendimento do CNPJ.":kind==="create"?"Reserve um horário sem gerar cobrança antecipada.":undefined} icon={kind==="config"?Settings2:kind==="block"?LockKeyhole:CalendarClock} size={kind==="config"?"lg":"md"} onClose={close}
 footer={<><button className="secondary-button" type="button" disabled={waiting} onClick={close}>{kind==="event"||kind==="blockDetail"?"Fechar":"Cancelar"}</button>{kind==="event"?<button type="button" className="primary-button" disabled={waiting} onClick={()=>onOpenVisit(a.id)}>Abrir prontuário <ArrowUpRight size={16}/></button>:kind==="blockDetail"?canEdit&&button("unblock","Liberar horário","primary-button"):button(kind,waiting?"Salvando...":kind==="create"?(uncertain?"Tentar novamente":"Agendar"):kind==="move"?"Salvar horário":kind==="config"?"Salvar horários":"Bloquear horário","primary-button",!enabled||!canEdit)}</>}>
  {error&&<InlineNotice tone="error">{error}{uncertain?" Confira a agenda ou tente novamente com os mesmos dados.":""}</InlineNotice>}
  {kind==="event"&&<><div className="pv-agenda-event-detail"><span className={`pv-agenda-type-pill tone-${a.tipo?.toLowerCase()||"consulta"}`}>{types[a.tipo]}</span><h3>{a.pet?.nome}</h3><p>{a.titulo} · {a.cliente?.nome}</p><div><CalendarDays size={17}/> {formatDay(localDateTime(a.agendadoPara).slice(0,10),{day:"numeric",month:"long",year:"numeric"})}, {clock(a.agendadoPara)}–{clock(endAt(a))}</div><div><UserRound size={17}/> {a.veterinario?.nome||"Profissional a definir"}</div><div><CheckCircle2 size={17}/> {statusText(a)} · {a.origem==="APP"?"Portal do tutor":"Interno"}</div></div>{canEdit&&a.status==="AGUARDANDO"&&<div className="pv-agenda-detail-actions">{!a.confirmadoEm&&button("confirm","Confirmar agendamento")}{button("start","Iniciar atendimento","primary-button")}<button className="secondary-button" disabled={waiting} onClick={()=>setDialog({kind:"move",a})}>Reagendar</button><button className="secondary-button" disabled={waiting} onClick={()=>{if(window.confirm("Cancelar este agendamento? Não será feito estorno automático."))void act("cancel");}}>Cancelar agendamento</button></div>}</>}
  {["create","move","block"].includes(kind)&&<div className="form-grid form-grid--2">
   {kind==="create"&&<QuickTutorPet key={`agenda:${orgId}:${companyId}`} clients={clients} clienteId={form.clienteId} petId={form.petId} disabled={waiting||uncertain} onTutorChange={id=>setForm(f=>({...f,clienteId:id,petId:""}))} onPetChange={id=>field("petId",id)}/>}
   {kind==="create"&&<FormField label="Serviço *" className="form-field--span-2"><StyledSelect aria-label="Serviço do agendamento" value={form.itemCatalogoId} disabled={waiting||uncertain} onChange={e=>field("itemCatalogoId",e.target.value)}><option value="">Selecione</option>{services.map(s=><option key={s.id} value={s.id}>{s.nome} · {formatCurrency(s.precoVenda)}</option>)}</StyledSelect></FormField>}
   <FormField label={kind==="block"?"Profissional (opcional)":"Veterinário *"}>{vetOptions}</FormField>
   <FormField label={kind==="block"?"Início *":"Data e horário *"}><input aria-label="Data e horário" className="form-control" type="datetime-local" value={form.when} disabled={waiting||uncertain} onChange={e=>field("when",e.target.value)}/></FormField>
   {kind==="block"&&<><FormField label="Fim *"><input aria-label="Fim do bloqueio" className="form-control" type="datetime-local" value={form.end} disabled={waiting} onChange={e=>field("end",e.target.value)}/></FormField><FormField label="Motivo *"><input aria-label="Motivo do bloqueio" className="form-control" maxLength={200} value={form.motivo} disabled={waiting} onChange={e=>field("motivo",e.target.value)}/></FormField></>}
   {kind==="create"&&<FormField label="Motivo do atendimento" className="form-field--span-2"><textarea className="form-control" value={form.queixaPrincipal} disabled={waiting||uncertain} onChange={e=>field("queixaPrincipal",e.target.value)}/></FormField>}
   {kind==="create"&&service&&<InlineNotice tone="info">Duração: {Math.max(15,Number(service.servico?.duracaoMinutos)||30)} min. O serviço será lançado na comanda apenas ao iniciar o atendimento.</InlineNotice>}
   {kind==="move"&&<InlineNotice tone="info">Mantém o mesmo atendimento e seu vínculo. A confirmação anterior será removida. {a.aplicacaoAgendada?"O responsável da aplicação é preservado.":""}</InlineNotice>}
  </div>}
  {kind==="config"&&<><InlineNotice tone="info">{data.config?"Os agendamentos existentes são preservados. Os horários serão aplicados a novas reservas e reagendamentos.":"Ainda não há restrição de horário configurada. Revise a sugestão abaixo antes de salvar."}</InlineNotice><div className="pv-agenda-hours">{weekdays.map((day,index)=>{const dayId=(index+1)%7;const rows=hours.filter(h=>h.dia===dayId);return <div className="pv-agenda-hours-row" key={dayId}><label><input type="checkbox" checked={rows.length>0} disabled={waiting} onChange={e=>setHours(h=>e.target.checked?[...h,{dia:dayId,inicio:"09:00",fim:"17:00"}]:h.filter(v=>v.dia!==dayId))}/><strong>{weekdays[dayId]}</strong></label><div>{rows.length?rows.map((h,i)=><div className="pv-agenda-hours-times" key={i}><input aria-label={weekdays[dayId]+" início "+(i+1)} className="form-control" type="time" value={h.inicio} disabled={waiting} onChange={e=>setHours(v=>v.map(x=>x===h?{...x,inicio:e.target.value}:x))}/><span>às</span><input aria-label={weekdays[dayId]+" fim "+(i+1)} className="form-control" type="time" value={h.fim} disabled={waiting} onChange={e=>setHours(v=>v.map(x=>x===h?{...x,fim:e.target.value}:x))}/>{rows.length>1&&<button type="button" className="icon-button" aria-label="Remover período" onClick={()=>setHours(v=>v.filter(x=>x!==h))}>×</button>}</div>):<small>Fechado</small>}{rows.length===1&&<button className="ghost-button" type="button" disabled={waiting} onClick={()=>setHours(v=>[...v,{dia:dayId,inicio:"18:00",fim:"19:00"}])}>+ Período</button>}</div></div>})}</div></>}
  {kind==="blockDetail"&&<div className="pv-agenda-event-detail"><h3>{b.motivo}</h3><p>{b.veterinarioId?vetName(b.veterinarioId,professionals):"Todo o consultório"}</p><p>{localDateTime(b.inicio).replace("T"," ")} até {localDateTime(b.fim).replace("T"," ")}</p></div>}
 </Modal>;
}
