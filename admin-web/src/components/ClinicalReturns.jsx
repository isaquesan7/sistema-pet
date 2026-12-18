import {useRef,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {CalendarClock,CalendarDays,CheckCircle2,ArrowUpRight} from "lucide-react";
import {Link} from "react-router-dom";
import api,{getApiErrorMessage} from "../lib/api.js";
import {getSelectedCompanyId} from "../lib/storage.js";
import {formatDateTime} from "../lib/formatters.js";
import Modal from "./Modal.jsx";
import FormField from "./FormField.jsx";
import StyledSelect from "./StyledSelect.jsx";
import InlineNotice from "./InlineNotice.jsx";
import "../clinical-returns.css";

const labels={AGUARDANDO:"Agendado",EM_ATENDIMENTO:"Em atendimento",FINALIZADO:"Realizado",CANCELADO:"Cancelado"};
export const canScheduleReturn=(detail)=>detail?.status==="FINALIZADO"&&!detail.retornos?.some(r=>r.status!=="CANCELADO");
export function useClinicProfessionals({orgId,companyId,enabled=true}){
 return useQuery({queryKey:["clinic-professionals",orgId,companyId],enabled:Boolean(orgId&&companyId&&enabled),queryFn:async()=>(await api.get("/consultorio/profissionais")).data.dados||[]});
}
function VisitLink({id,children}){return <Link className="pv-return-link" to={`/consultorio/atendimentos/${id}`} target="_blank" rel="noopener noreferrer">{children}<ArrowUpRight size={15}/></Link>;}
export function ClinicalReturnSummary({detail}){
 if(!detail.retornoOrigem&&!detail.retornos?.length)return null;
 return <section className="pv-return-summary">
  {detail.retornoOrigem&&<div className="pv-return-row"><span className="pv-return-icon"><CalendarClock size={21}/></span><div><strong>Retorno veterinário · consulta sem custo</strong><small>Vinculado à consulta de {formatDateTime(detail.retornoOrigem.finalizadoEm||detail.retornoOrigem.createdAt)}.</small></div><VisitLink id={detail.retornoOrigem.id}>Consulta original</VisitLink></div>}
  {detail.retornos?.map(r=><div className="pv-return-row" key={r.id}><span className="pv-return-icon"><CalendarDays size={21}/></span><div><strong>Retorno {labels[r.status]?.toLowerCase()||r.status}</strong><small>{formatDateTime(r.agendadoPara)} · {r.veterinario?.nome||"Veterinário"}</small></div><VisitLink id={r.id}>Ver atendimento</VisitLink></div>)}
 </section>;
}
export function ClinicalReturnModal({detail,companyId,orgId,onClose,onBusy,refresh}){
 const professionals=useClinicProfessionals({orgId,companyId});
 const [date,setDate]=useState(""),[vet,setVet]=useState(null),[error,setError]=useState(""),[waiting,setWaiting]=useState(false),[retry,setRetry]=useState(null);
 const lock=useRef(false);
 const selected=vet??(professionals.data?.some(v=>v.id===detail.veterinarioId)?detail.veterinarioId:"");
 const valid=selected&&date&&Number.isFinite(+new Date(date))&&new Date(date)>new Date();
 function close(){if(lock.current)return;if(retry&&!window.confirm("A confirmação pode ter sido registrada. Confira o vínculo no prontuário antes de marcar novamente."))return;void refresh();onClose();}
 async function submit(){
  if(lock.current||getSelectedCompanyId()!==companyId||(!retry&&!valid))return;
  const body=retry||{chaveRetorno:crypto.randomUUID(),agendadoPara:new Date(date).toISOString(),veterinarioId:selected};
  lock.current=true;setWaiting(true);onBusy(true);setError("");
  try{
   await api.post(`/consultorio/atendimentos/${detail.id}/retornos`,body);
   await refresh();onClose();
  }catch(e){
   const status=e.response?.status;
   if(!status||status>=500){setRetry(body);setError("Não foi possível confirmar o agendamento. Tente novamente com os mesmos dados para evitar duplicidade.");}
   else{setRetry(null);setError(getApiErrorMessage(e));if(status===409)void refresh();}
  }finally{lock.current=false;setWaiting(false);onBusy(false);}
 }
 return <Modal open title="Marcar retorno" subtitle="Agende a próxima consulta sem custo, vinculada ao atendimento finalizado." icon={CalendarClock} onClose={close}
 footer={<><button type="button" className="secondary-button" disabled={waiting} onClick={close}>Agora não</button><button type="button" className="primary-button" disabled={waiting||(!retry&&(!valid||professionals.isLoading||professionals.isError))} onClick={submit}><CalendarDays size={17}/>{waiting?"Agendando...":retry?"Tentar novamente":"Confirmar retorno"}</button></>}>
  <div className="pv-return-cost"><CheckCircle2 size={24}/><div><strong>Consulta finalizada</strong><small>{detail.pet?.nome} · {detail.cliente?.nome}</small></div><div><small>Consulta de retorno</small><strong>R$ 0,00</strong></div></div>
  <div className="form-grid form-grid--2">
   <FormField label="Data e horário *" hint="Duração prevista: 30 minutos."><input aria-label="Data e horário do retorno" className="form-control" type="datetime-local" required value={date} disabled={waiting||Boolean(retry)} onChange={e=>setDate(e.target.value)}/></FormField>
   <FormField label="Veterinário responsável *"><StyledSelect aria-label="Veterinário responsável pelo retorno" value={selected} disabled={waiting||Boolean(retry)||professionals.isLoading||professionals.isError} onChange={e=>setVet(e.target.value)}><option value="">Selecione o profissional</option>{professionals.data?.map(v=><option key={v.id} value={v.id}>{v.nome}</option>)}</StyledSelect></FormField>
  </div>
  {professionals.isError?<InlineNotice tone="error">Não foi possível carregar os profissionais. <button className="secondary-button" onClick={()=>professionals.refetch()}>Tentar novamente</button></InlineNotice>:!professionals.isLoading&&!professionals.data?.length?<InlineNotice tone="warning">Nenhum profissional autorizado neste CNPJ.</InlineNotice>:null}
  <InlineNotice tone="info">O retorno aparecerá na agenda do consultório e do tutor. Exames ou procedimentos realizados à parte podem ser lançados na comanda normalmente.</InlineNotice>
  {error&&<InlineNotice tone="error">{error}</InlineNotice>}
 </Modal>;
}
