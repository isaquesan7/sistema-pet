import StyledSelect from "./StyledSelect.jsx";
import {useQuery} from "@tanstack/react-query";
import {ClipboardList,RefreshCw} from "lucide-react";
import {useAuth} from "../context/AuthContext.jsx";
import api from "../lib/api.js";
import {formatCurrency,formatDateTime} from "../lib/formatters.js";
import "../service-command.css";

export function useServiceCommandOptions({enabled,clienteId,value}){
 const {selectedOrganization,selectedCompany,hasPermission}=useAuth();
 const allowed=Boolean(hasPermission("pdv.acessar"));
 const query=useQuery({queryKey:["pdv-service-commands",selectedOrganization?.id,selectedCompany?.id,clienteId],enabled:Boolean(enabled&&allowed&&clienteId&&selectedCompany?.id&&selectedOrganization?.id),queryFn:async()=>(await api.get("/pdv/comandas/central/vinculaveis",{params:{clienteId}})).data.dados||[],retry:false,staleTime:0,refetchOnMount:"always"});
 const options=query.data||[];
 return {allowed,options,query,valid:!value||Boolean(enabled&&allowed&&clienteId&&!query.isFetching&&!query.isError&&options.some(c=>c.id===value))};
}
export default function ServiceCommandSelector({clienteId,value,onChange,optionsState,disabled=false}){
 const {allowed,options,query,valid}=optionsState;
 if(!allowed)return null;
 const current=options.find(c=>c.id===value);
 return <section className="pv-service-command">
  <div className="pv-service-command-heading"><span><ClipboardList size={21}/></span><div><strong>Comanda do atendimento</strong><small>Escolha a visita correta. Nenhuma comanda será vinculada automaticamente.</small></div></div>
  <label className="form-field"><span>Vincular à comanda aberta</span><StyledSelect className="form-control" aria-label="Vincular à comanda aberta" value={value} disabled={disabled||!clienteId||query.isFetching||query.isError} onChange={e=>onChange(e.target.value)}>
   <option value="">Nova comanda (quando houver cobrança)</option>
   {value&&!current&&<option value={value} disabled>Comanda selecionada indisponível</option>}
   {options.map(c=><option key={c.id} value={c.id}>Comanda #{c.numero} · {formatDateTime(c.createdAt)} · {formatCurrency(c.totalCentavos/100)}</option>)}
  </StyledSelect></label>
  {!clienteId?<small>Selecione o tutor para consultar as comandas.</small>:query.isFetching?<small>Consultando comandas abertas...</small>:query.isError?<div role="alert" className="pv-service-command-note">Não foi possível consultar as comandas. <button type="button" className="ghost-button" disabled={disabled} onClick={()=>query.refetch()}><RefreshCw size={14}/> Tentar novamente</button></div>:!options.length?<small>Nenhuma comanda elegível encontrada.</small>:null}
  {value&&!valid&&<div role="alert" className="pv-service-command-note">A seleção não está confirmada. <button className="ghost-button" type="button" disabled={disabled} onClick={()=>onChange("")}>Limpar seleção</button></div>}
  {current&&<div className="pv-service-command-selected"><strong>Comanda #{current.numero} · {formatCurrency(current.totalCentavos/100)}</strong><small>{current.empresaOrigem||"Origem não informada"} · {current.quantidadeItens} item(ns)</small>{current.empresas.length>0&&<small>Empresas: {current.empresas.join(" · ")}</small>}{current.pets.length>0&&<small>Pets já lançados: {current.pets.join(", ")}</small>}</div>}
 </section>;
}

