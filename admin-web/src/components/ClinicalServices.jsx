import {useEffect,useRef,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {FlaskConical,HeartPulse,Plus,Wallet,ClipboardList,CheckCircle2} from "lucide-react";
import api,{getApiErrorMessage} from "../lib/api.js";
import {getSelectedCompanyId} from "../lib/storage.js";
import {formatCurrency,formatDateTime} from "../lib/formatters.js";
import Modal from "./Modal.jsx";
import FormField from "./FormField.jsx";
import StyledSelect from "./StyledSelect.jsx";
import InlineNotice from "./InlineNotice.jsx";
import "../clinical-applications.css";
import "../clinical-services.css";

const statuses={SOLICITADO:["Solicitado","warning"],COLETADO:["Coletado","muted"],EM_PROCESSAMENTO:["Em processamento","warning"],RESULTADO_DISPONIVEL:["Resultado disponível","success"],CANCELADO:["Cancelado","danger"]};
function BillingStatus({record}){
 const status=record?.comandaItem?.status;
 const [text,tone]=status==="ATIVO"?["Na comanda","success"]:status==="FATURADO"?["Faturado no PDV","success"]:status==="CANCELADO"?["Cancelado no PDV","danger"]:record?.comandaItemId?["Confira no PDV","warning"]:["Sem cobrança vinculada","muted"];
 return <span className={"badge badge--"+tone}>{text}</span>;
}
export default function ClinicalServices({kind,detail,companyId,orgId,canEdit,refresh,onDraft,onBusy}){
 const exam=kind==="EXAME",singular=exam?"exame":"procedimento",title=exam?"Exames":"Procedimentos",path=exam?"exames":"procedimentos",Icon=exam?FlaskConical:HeartPulse;
 const canLaunch=canEdit&&["AGUARDANDO","EM_ATENDIMENTO"].includes(detail.status)&&(!detail.comanda||detail.comanda.status==="ABERTA");
 const records=exam?detail.exames||[]:(detail.procedimentos||[]).filter(p=>!p.exameVinculado);
 const query=useQuery({queryKey:["clinic-services",orgId,companyId,detail.id,kind],enabled:canLaunch,queryFn:async()=>(await api.get(`/consultorio/atendimentos/${detail.id}/${path}/contexto`)).data.dados});
 const items=query.data?.servicos||[];
 const [form,setForm]=useState(null),[result,setResult]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const request=useRef(null),lock=useRef(false);
 const selected=items.find(x=>x.id===form?.itemCatalogoId);
 const quantity=exam?1:Number(form?.quantidade);
 const total=Number(selected?.precoVenda||0)*quantity;
 const valid=Boolean(selected&&Number.isInteger(quantity)&&quantity>=1&&quantity<=999999&&total<=9999999999.99);
 const frozen=busy||Boolean(request.current);
 useEffect(()=>{onDraft?.(Boolean(form||result));return()=>onDraft?.(false)},[Boolean(form||result),onDraft]);
 useEffect(()=>{onBusy?.(busy);return()=>onBusy?.(false)},[busy,onBusy]);
 function open(){
  setError("");setNotice("");request.current=null;setForm({itemCatalogoId:"",quantidade:"1",observacoes:""});
  void query.refetch();
 }
 function close(){
  if(lock.current)return;
  if(request.current&&!window.confirm("O lançamento pode ter sido registrado. Confira a comanda e a lista antes de lançar novamente. Fechar?"))return;
  request.current=null;setForm(null);setResult(null);setError("");void refresh();
 }
 function change(k,v){if(!lock.current&&!request.current){setError("");setForm(f=>({...f,[k]:v}));}}
 async function launch(){
  if(lock.current||(!request.current&&(!valid||!canLaunch||query.isFetching)))return;
  if(!canEdit||getSelectedCompanyId()!==companyId){setError("Confira o CNPJ e a permissão.");return;}
  if(!request.current){request.current={chaveLancamento:crypto.randomUUID(),itemCatalogoId:selected.id,precoEsperado:Number(selected.precoVenda),observacoes:form.observacoes.trim()||null,...(exam?{}:{quantidade:quantity})};}
  lock.current=true;setBusy(true);setError("");
  try{
   const response=await api.post(`/consultorio/atendimentos/${detail.id}/${path}`,request.current);
   if(!response.data[singular]?.id)throw Error("Não foi possível confirmar o lançamento.");
   request.current=null;setForm(null);setNotice(exam?"Exame solicitado e lançado na comanda.":"Procedimento registrado e lançado na comanda.");
   await Promise.allSettled([refresh(),query.refetch()]);
  }catch(e){
   if(e.response?.status>=400&&e.response?.status<500&&e.response.status!==408){request.current=null;await query.refetch();}
   setError(getApiErrorMessage(e)+(request.current?" Tente novamente com os mesmos dados para evitar duplicidade.":""));
  }finally{lock.current=false;setBusy(false);}
 }
 function openResult(row){
  setNotice("");setError("");setResult({id:row.id,nome:row.nome,status:row.status,resultadoTexto:row.resultadoTexto||"",arquivoUrl:row.arquivoUrl||"",observacoes:row.observacoes||""});
 }
 async function saveResult(){
  if(lock.current||!canEdit||getSelectedCompanyId()!==companyId)return;
  lock.current=true;setBusy(true);setError("");
  try{const{id,nome,...data}=result;await api.patch(`/consultorio/atendimentos/${detail.id}/exames/${id}`,data);setResult(null);setNotice("Resultado do exame atualizado.");await refresh();}
  catch(e){setError(getApiErrorMessage(e));}finally{lock.current=false;setBusy(false);}
 }
 return <div className="pv-ca-root pv-cs-root">
  <section className="panel pv-ca-panel">
   <header className="pv-ca-panel-heading"><span className={"pv-ca-icon "+(!exam?"is-green":"")}><Icon size={22}/></span><div><h2>{title}</h2><p>{exam?"Solicitações, andamento e resultados deste atendimento.":"Serviços registrados neste atendimento."}</p></div>{canLaunch&&<button className="primary-button" type="button" onClick={open} disabled={query.isLoading||query.isError||busy}><Plus size={17}/>{exam?"Solicitar exame":"Adicionar procedimento"}</button>}</header>
   {notice&&<InlineNotice tone="success">{notice}</InlineNotice>}
   {canEdit&&!canLaunch&&<InlineNotice tone="info">{["FINALIZADO","CANCELADO"].includes(detail.status)?"Atendimento encerrado: não é possível lançar novos serviços.":"A comanda vinculada não está aberta para novos lançamentos."}</InlineNotice>}
   {query.isError&&canLaunch&&<InlineNotice tone="error">Não foi possível consultar os serviços. <button type="button" className="secondary-button" onClick={()=>query.refetch()}>Tentar novamente</button></InlineNotice>}
   {records.length?<div className="pv-ca-records">{records.map(row=>{
    const charge=exam?row.procedimento:row;
    return <article className="pv-ca-record pv-cs-record" key={row.id}><span className={"pv-ca-icon "+(!exam?"is-green":"")}><Icon size={20}/></span><div><div className="pv-ca-record-head"><strong>{exam?row.nome:row.itemCatalogo?.nome||"Serviço"}</strong>{exam&&<span className={"badge badge--"+(statuses[row.status]?.[1]||"muted")}>{statuses[row.status]?.[0]||row.status}</span>}<BillingStatus record={charge}/></div><p>{formatDateTime(exam?row.solicitadoEm:row.realizadoEm)}</p>
    {charge&&<div className="pv-ca-details"><span>Quantidade: <b>{Number(charge.quantidade)}</b></span><span>Valor registrado: <b>{formatCurrency(Number(charge.valorUnitario)*Number(charge.quantidade))}</b></span></div>}
    {row.observacoes&&<p className="pv-ca-notes">{row.observacoes}</p>}
    {exam&&<><p className="pv-ca-notes">{row.resultadoTexto||"Sem resultado informado"}</p>{row.arquivoUrl&&<p className="pv-ca-notes">Arquivo / URL: {row.arquivoUrl}</p>}</>}
    </div>{exam&&canEdit&&<button className="secondary-button" type="button" onClick={()=>openResult(row)}><ClipboardList size={16}/>Atualizar exame</button>}</article>;
   })}</div>:<div className="empty-state pv-ca-empty"><Icon size={30}/><strong>{exam?"Nenhum exame solicitado":"Nenhum procedimento registrado"}</strong><p>{canLaunch?"Selecione um serviço do catálogo para registrar neste atendimento.":"Os registros deste atendimento aparecerão aqui."}</p></div>}
  </section>
  {form&&<Modal open title={exam?"Solicitar exame":"Adicionar procedimento"} subtitle={detail.pet?.nome||"Paciente"} icon={Icon} size="md" onClose={close} footer={<><button type="button" className="secondary-button" disabled={busy} onClick={close}>Cancelar</button><button type="button" className="primary-button" disabled={busy||(!request.current&&(!valid||query.isFetching||query.isError||!canLaunch))} onClick={launch}><Wallet size={17}/>{busy?"Confirmando...":"Lançar na comanda"}</button></>}>
   {error&&<InlineNotice tone="error">{error}</InlineNotice>}
   <fieldset className="pv-ca-fieldset" disabled={frozen}>
    <FormField label={exam?"Serviço · exame *":"Serviço · procedimento *"}><StyledSelect disabled={frozen||query.isFetching||query.isError} className="form-control" value={form.itemCatalogoId} onChange={e=>change("itemCatalogoId",e.target.value)}><option value="">Selecione o serviço</option>{items.map(item=><option key={item.id} value={item.id}>{item.nome} · {formatCurrency(item.precoVenda)}</option>)}</StyledSelect></FormField>
    {query.isFetching?<p>Consultando catálogo...</p>:query.isError?<InlineNotice tone="error">O catálogo está indisponível.</InlineNotice>:!items.length?<InlineNotice tone="info">Nenhum serviço ativo da categoria {singular} neste CNPJ. Cadastre-o em Produtos e Serviços e atualize a lista. <button className="secondary-button" type="button" onClick={()=>query.refetch()}>Atualizar lista</button></InlineNotice>:null}
    {!exam&&<FormField label="Quantidade *"><input className="form-control" type="number" min="1" max="999999" step="1" value={form.quantidade} onChange={e=>change("quantidade",e.target.value)}/></FormField>}
    <FormField label="Observações"><textarea className="form-control" rows={3} maxLength={10000} value={form.observacoes} onChange={e=>change("observacoes",e.target.value)}/></FormField>
    <div className="pv-cs-price"><div><span>Valor unitário</span><strong>{selected?formatCurrency(selected.precoVenda):"—"}</strong></div><div><span>Total a lançar</span><strong>{valid?formatCurrency(total):"—"}</strong></div></div>
    <div className="pv-cs-payment"><Wallet size={20}/><span>{detail.comanda?`Comanda #${detail.comanda.numero}`:"Uma comanda será aberta para este atendimento."}<small>O pagamento será realizado no PDV.</small></span></div>
   </fieldset>
  </Modal>}
  {result&&<Modal open title="Atualizar exame" subtitle={result.nome} icon={ClipboardList} size="lg" onClose={close} footer={<><button type="button" className="secondary-button" disabled={busy} onClick={close}>Cancelar</button><button type="button" className="primary-button" disabled={busy} onClick={saveResult}><CheckCircle2 size={17}/>Salvar resultado</button></>}>
   {error&&<InlineNotice tone="error">{error}</InlineNotice>}
   <fieldset className="pv-ca-fieldset" disabled={busy}>
    <FormField label="Status"><StyledSelect disabled={busy} className="form-control" value={result.status} onChange={e=>setResult(r=>({...r,status:e.target.value}))}>{Object.entries(statuses).map(([k,[label]])=><option key={k} value={k}>{label}</option>)}</StyledSelect></FormField>
    {result.status==="CANCELADO"&&<InlineNotice tone="warning">O cancelamento clínico não cancela nem estorna a cobrança. Confira e ajuste a comanda pelo PDV.</InlineNotice>}
    <FormField label="Resultado"><textarea className="form-control" rows={5} value={result.resultadoTexto} onChange={e=>setResult(r=>({...r,resultadoTexto:e.target.value}))}/></FormField>
    <FormField label="Arquivo / URL"><input className="form-control" value={result.arquivoUrl} onChange={e=>setResult(r=>({...r,arquivoUrl:e.target.value}))}/></FormField>
    <FormField label="Observações"><textarea className="form-control" rows={3} value={result.observacoes} onChange={e=>setResult(r=>({...r,observacoes:e.target.value}))}/></FormField>
   </fieldset>
  </Modal>}
 </div>;
}
