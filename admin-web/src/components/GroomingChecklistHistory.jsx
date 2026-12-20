import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ClipboardCheck, ChevronLeft, ChevronRight, ChevronDown } from "lucide-react";
import api,{getApiErrorMessage} from "../lib/api.js";
import { formatDateTime } from "../lib/formatters.js";
import GroomingChecklist from "./GroomingChecklist.jsx";

export default function GroomingChecklistHistory({petId,companyId,orgId}){
 const [page,setPage]=useState(1),[expanded,setExpanded]=useState(null);
 const q=useQuery({queryKey:["grooming-checklists",orgId,companyId,petId,page],enabled:Boolean(petId&&companyId),queryFn:async()=>(await api.get(`/banho-tosa/pets/${petId}/checklists`,{params:{pagina:page}})).data});
 const total=q.data?.total||0, pages=Math.max(1,Math.ceil(total/(q.data?.limite||15)));
 return <section className="panel pv-detail-panel pv-intake-history"><h2><ClipboardCheck size={22}/> Histórico de checklists de entrada</h2>
  {q.isLoading?<p>Carregando checklists...</p>:q.isError?<div role="alert" className="alert alert--error">{getApiErrorMessage(q.error)}</div>:!total?<p className="pv-empty">Nenhum checklist de entrada registrado para este pet neste CNPJ.</p>:<>
    <div className="pv-intake-history-total">{total} registro(s) · histórico permanente por atendimento</div>
    <div className="pv-intake-history-list">{q.data.dados.map(order=><article key={order.id} className="pv-intake-history-item"><button type="button" className="pv-intake-history-trigger" aria-expanded={expanded===order.id} onClick={()=>setExpanded(expanded===order.id?null:order.id)}><span><strong>OS #{order.numero}</strong><small>{formatDateTime(order.checklistEntrada?.registradoEm||order.entrada)}{order.checklistEntrada?.usuarioNome?" · "+order.checklistEntrada.usuarioNome:""}</small></span><ChevronDown size={18}/></button>{expanded===order.id&&<GroomingChecklist value={order.checklistEntrada} readOnly/>}</article>)}</div>
    <div className="pv-intake-history-pages"><button type="button" className="secondary-button" disabled={page<=1||q.isFetching} onClick={()=>{setExpanded(null);setPage(v=>v-1);}}><ChevronLeft size={16}/> Anterior</button><span>Página {page} de {pages}</span><button type="button" className="secondary-button" disabled={page>=pages||q.isFetching} onClick={()=>{setExpanded(null);setPage(v=>v+1);}}>Próxima <ChevronRight size={16}/></button></div>
  </>}
 </section>;
}
