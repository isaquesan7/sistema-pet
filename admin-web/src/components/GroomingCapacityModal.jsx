import {useState} from "react";
import {useMutation} from "@tanstack/react-query";
import {Bath,Scissors,Users,Settings2} from "lucide-react";
import Modal from "./Modal.jsx";
import InlineNotice from "./InlineNotice.jsx";
import api,{getApiErrorMessage} from "../lib/api.js";
import "../grooming-capacity.css";

const resources=[["BANHO","Banho"],["TOSA","Tosa"],["OUTRO","Outros serviços"]];
export default function GroomingCapacityModal({data,onClose,onSaved}){
 const [form,setForm]=useState(()=>({banheiras:data.config?.banheiras??"",mesas:data.config?.mesas??"",equipe:(data.config?.equipe||[]).filter(e=>data.equipe.some(c=>c.id===e.id)),servicos:(data.config?.servicos||[]).filter(e=>data.servicos.some(c=>c.id===e.id))}));
 const [error,setError]=useState("");
 const toggle=(field,prop,id,value)=>setForm(f=>{const found=f[field].find(x=>x.id===id);const list=found?.[prop]||[];const next=list.includes(value)?list.filter(x=>x!==value):[...list,value];return {...f,[field]:[...f[field].filter(x=>x.id!==id),...(next.length?[{id,[prop]:next}]:[])]};});
 const mutation=useMutation({retry:false,mutationFn:async()=>{
  if(form.banheiras===""||form.mesas==="")throw Error("Informe a quantidade de banheiras e mesas, inclusive zero quando não houver.");
  if(!form.equipe.length||!form.servicos.length)throw Error("Selecione pelo menos um profissional e configure os serviços.");
  const dados={...form,banheiras:Number(form.banheiras),mesas:Number(form.mesas)};
  return (await api.put("/banho-tosa/capacidade",dados)).data;
 },onSuccess:onSaved,onError:e=>setError(getApiErrorMessage(e))});
 const group=(field,prop,rows)=>rows.map(row=><div className="pv-cap-row" key={row.id}><div><strong>{row.nome}</strong>{row.funcao?.nome&&<small>{row.funcao.nome}</small>}</div><div className="pv-cap-checks">{resources.map(([value,label])=><label key={value}><input type="checkbox" checked={Boolean(form[field].find(x=>x.id===row.id)?.[prop]?.includes(value))} disabled={mutation.isPending} onChange={()=>toggle(field,prop,row.id,value)}/>{label}</label>)}</div></div>);
 return <Modal icon={Settings2} open title="Capacidade de atendimento" subtitle="Defina a estrutura real e quem pode executar cada serviço neste CNPJ." size="lg" onClose={()=>{if(!mutation.isPending)onClose();}} footer={<><button type="button" className="secondary-button" disabled={mutation.isPending} onClick={onClose}>Cancelar</button><button type="button" className="primary-button" disabled={mutation.isPending} onClick={()=>mutation.mutate()}>Salvar capacidade</button></>}>
 <div className="pv-cap-form">{error&&<InlineNotice tone="error">{error}</InlineNotice>}
 <div className="pv-cap-intro"><Settings2 size={20}/><span>Não é possível ultrapassar a capacidade da equipe ou dos equipamentos. Agendamentos automáticos ocupam um profissional real.</span></div>
 <div className="form-grid form-grid--2 pv-care-equipment">{[["banheiras","Banheiras",Bath],["mesas","Mesas de tosa",Scissors]].map(([key,label,Icon])=><label className="form-field" key={key}><span><Icon size={16}/> {label}</span><input className="form-control" type="number" min="0" max="100" step="1" placeholder="Informe a quantidade" value={form[key]} disabled={mutation.isPending} onChange={e=>setForm(f=>({...f,[key]:e.target.value}))}/></label>)}</div>
 <section className="pv-cap-section"><h3><Users size={18}/> Equipe habilitada</h3><p>Marque apenas as atividades que cada funcionário ativo realmente realiza. Sem marcação, não ocupa vagas de agenda.</p>{group("equipe","habilidades",data.equipe)}{!data.equipe.length&&<InlineNotice tone="warning">Cadastre um funcionário ativo neste CNPJ antes de agendar.</InlineNotice>}</section>
 <section className="pv-cap-section"><h3><Scissors size={18}/> Recursos por serviço</h3><p>Marque banho, tosa ou ambos conforme o serviço. Outros serviços reservam profissional, sem exigir banheira ou mesa. Serviços não configurados ficam indisponíveis para agenda.</p>{group("servicos","recursos",data.servicos)}</section>
 <small>Por segurança, o agendamento reserva os recursos selecionados durante todo o seu intervalo. Agendamentos antigos são preservados.</small>
 </div></Modal>;
}

