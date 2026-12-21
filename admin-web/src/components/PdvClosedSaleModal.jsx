import {Link} from "react-router-dom";
import {useRef,useState} from "react";
import {useMutation,useQuery} from "@tanstack/react-query";
import {ArrowLeft,Banknote,CalendarClock,CheckCircle2,ClipboardList,CreditCard,Package,PawPrint,ReceiptText,RotateCcw,Scissors,ShieldCheck,Stethoscope,Store,UserRound,WalletCards} from "lucide-react";
import Modal from "./Modal.jsx";
import api,{getApiErrorMessage} from "../lib/api.js";
import {getSelectedCompanyId} from "../lib/storage.js";
import {formatCurrency,formatDateTime} from "../lib/formatters.js";
import {pdvItemIconKind} from "../lib/pdvServiceIcon.js";

const labels={DINHEIRO:"Dinheiro",PIX:"Pix",CARTAO_DEBITO:"Cartão de débito",CARTAO_CREDITO:"Cartão de crédito",TRANSFERENCIA:"Transferência",CREDITO_CLIENTE:"Fiado",OUTRO:"Outro"};
const cents=value=>Math.round(Number(value)*100);
function ItemIcon({item,company}){
 const kind=pdvItemIconKind(item,company);
 const Icon=kind==="GROOMING"?Scissors:kind==="CLINICAL"?Stethoscope:kind==="PRODUCT"?Package:ClipboardList;
 return <span className={`pdv-command-line__type ${kind==="PRODUCT"?"":kind==="GROOMING"?"is-service is-grooming":"is-service"}`}><Icon size={18}/></span>;
}
function ItemRows({items,company,pets=[]}){
 return <div className="pdv-review-items">{items.map(item=><article key={item.id} className="pdv-modal-review-row">
  <ItemIcon item={item} company={company||{nomeFantasia:item.empresaNome}}/>
  <div className="pdv-review-item-copy"><strong>{item.descricao}</strong><div className="pdv-review-item-tags"><small><Store size={12}/>{item.empresa?.nomeFantasia||item.empresaNome||company?.nomeFantasia||"Empresa"}</small>{(item.pet?.nome||pets.find(p=>p.id===item.petId)?.nome)&&<small><PawPrint size={12}/>{item.pet?.nome||pets.find(p=>p.id===item.petId)?.nome}</small>}</div><small>{Number(item.quantidade)} × {formatCurrency(item.valorUnitario)}</small></div>
  <div className="pdv-review-item-price"><small>Total</small><b>{formatCurrency(item.valorTotal)}</b></div>
 </article>)}</div>;
}
function PaymentTags({payments}){
 return <div className="pdv-success-payment-tags">{payments.map((payment,i)=><span key={payment.id||i}>{payment.forma==="DINHEIRO"?<Banknote size={14}/>:<CreditCard size={14}/>} {labels[payment.forma]||payment.forma} · {formatCurrency(payment.valorCentavos===undefined?payment.valor:payment.valorCentavos/100)}{payment.parcelas>1?` · ${payment.parcelas}x`:""}</span>)}</div>;
}
function SaleHero({title,client,date,total,status}){
 return <section className="pdv-review-hero"><div className="pdv-review-hero__title"><span className="pdv-review-icon"><ReceiptText size={25}/></span><div><small>HISTÓRICO · DETALHES DA OPERAÇÃO</small><h3>{title}</h3></div><span className={`pdv-review-status ${status==="Estornada"?"pdv-closed-reversed":""}`}>{status}</span></div>
  <div className="pdv-review-metrics"><div><UserRound size={18}/><span>Tutor<strong>{client||"Consumidor não identificado"}</strong></span></div><div><CalendarClock size={18}/><span>Registro<strong>{formatDateTime(date)}</strong></span></div></div>
  <div className="pdv-modal-total"><span>Valor da operação</span><strong>{formatCurrency(total)}</strong></div>
 </section>;
}
export function PdvClosedSaleModal({sale,order,loading,error,companyId,onClose,onCancel,canCancel,canViewFiscal=false}){
 const items=order?.itens||sale?.itens||[];
 const sales=order?.vendas||(sale?[sale]:[]);
 const total=order?items.reduce((s,i)=>s+Number(i.valorTotal),0):Number(sale?.valorTotal||0);
 const reversed=["ESTORNADA","CANCELADA"].includes(sale?.status)||order?.status==="CANCELADA";
 const title=order?`Comanda #${order.numero}`:sale?`Venda #${sale.numero}`:"Detalhes da venda";
 const single=sales.length===1?sales[0]:null;
 return <Modal open title={title} size="lg" onClose={onClose}
  footer={<div className="pdv-polish-footer"><button className="ghost-button" type="button" onClick={onClose}><ArrowLeft size={17}/> Voltar</button>{canCancel&&!reversed&&single?.status==="FINALIZADA"&&(!order||single.empresaId===companyId)&&<button className="ghost-button pdv-delete-action pdv-reversal-button" type="button" onClick={()=>onCancel(single)}><RotateCcw size={17}/> Estornar venda</button>}</div>}>
  {loading?<div className="loading-state">Consultando venda...</div>:error?<p className="alert alert--error">{error}</p>:sale||order?<div className="pdv-review-polish">
   <SaleHero title={title} client={order?.cliente?.nome||sale?.cliente?.nome} date={order?.fechadaEm||sale?.createdAt||order?.createdAt} total={total} status={reversed?"Estornada":"Concluída"}/>
   <div className="pdv-review-section-heading"><ClipboardList size={18}/><h3>Itens registrados</h3></div><ItemRows items={items} company={sale?.empresa}/>
   <section className="pdv-success-breakdown"><h3><WalletCards size={19}/> Recebimentos registrados</h3>{sales.map(v=><article key={v.id} className="pdv-success-company"><header><span className="pdv-success-company-icon"><Store size={20}/></span><div><strong>{v.empresa?.nomeFantasia||"Empresa selecionada"}</strong><small>Venda #{v.numero}</small></div><b>{formatCurrency(v.valorTotal)}</b></header><PaymentTags payments={v.pagamentos||[]}/>{canViewFiscal&&v.empresaId===companyId&&v.status==="FINALIZADA"&&<Link className="secondary-button" to={"/fiscal?venda="+encodeURIComponent(v.id)}><ReceiptText size={16}/>Documentos fiscais</Link>}</article>)}</section>
   {!canCancel&&!reversed&&<p className="pdv-review-note"><ShieldCheck size={17}/> Estorno indisponível neste contexto. Consulte as permissões e a comanda original.</p>}
  </div>:<p>Venda indisponível.</p>}
 </Modal>;
}

export default function PdvUnifiedClosedSaleModal({order,companyId,organizationId,permissions,reversalEnabled,canCancel,pets=[],selectedSale,onClose,onReversed,canViewFiscal=false}){
 const [confirming,setConfirming]=useState(false);
 const [reason,setReason]=useState("");
 const [reference,setReference]=useState("");
 const [confirmed,setConfirmed]=useState(false);
 const lock=useRef(false);
 const base=`/pdv-unificado/rascunhos/${order.id}`,params={versao:order.versaoRascunho};
 function assertScope(){if(getSelectedCompanyId()!==companyId)throw Error("Empresa alterada. Consulte a central.");}
 const details=useQuery({queryKey:["pdv-closed-unified-modal",organizationId,companyId,order.id,order.versaoRascunho],retry:false,refetchOnMount:"always",staleTime:0,queryFn:async()=>{
  assertScope();
  const reservation=(await api.get(`${base}/reserva`,{params})).data.dados;
  assertScope();
  if(!reservation?.operacoes?.length||reservation.comandaId!==order.id||reservation.versao!==order.versaoRascunho)throw Error("Reserva da comanda indisponível.");
  if(selectedSale&&!reservation.operacoes.some(op=>op.vendaId===selectedSale.id))throw Error("Venda não corresponde à reserva.");
  const preparation=(await api.get(`${base}/preparacao-execucao`,{params})).data.dados;
  assertScope();
  const diagnosis=(await api.get(`${base}/diagnostico-recuperacao`,{params})).data.dados;
  assertScope();
  if(!preparation||preparation.reservaId!==reservation.id||preparation.versao!==order.versaoRascunho||preparation.operacoes?.length!==reservation.operacoes.length||
   reservation.operacoes.some(op=>!preparation.operacoes.some(prep=>prep.empresaId===op.empresaId&&cents(prep.total)===cents(op.valor))))throw Error("Preparação financeira divergente.");
  return {reservation,preparation,diagnosis};
 }});
 const data=details.data;
 const eligible=Boolean(data&&order.status==="FECHADA"&&!details.isFetching&&!details.isError&&
  reversalEnabled&&canCancel&&data.diagnosis?.exigeRevisaoManual===false&&data.reservation.operacoes.every(op=>op.status==="CONCLUIDA"&&op.vendaId&&permissions.some(p=>p.id===op.empresaId&&p.pdvAcessar&&p.pdvCancelarVenda))&&
  data.diagnosis.operacoes?.length===data.reservation.operacoes.length&&data.diagnosis.operacoes.every(op=>op.diagnostico==="VINCULO_CONFIRMADO"));
 const reversal=useMutation({retry:false,mutationFn:async()=>{
  if(!eligible||!confirmed||reason.trim().length<10||reason.trim().length>500||reference.trim().length>120)throw Error("Confira os dados do estorno.");
  assertScope();
  return (await api.post(`${base}/estornar-manual`,{versao:order.versaoRascunho,motivo:reason.trim(),referenciaExterna:reference.trim()||null,confirmouDevolucaoExterna:true})).data.dados;
 }});
 function reverse(){if(lock.current||!eligible||!confirmed||reason.trim().length<10||reversal.isError||reversal.isSuccess)return;lock.current=true;reversal.mutate();}
 function close(){if(reversal.isPending||lock.current&&!reversal.isError&&!reversal.isSuccess)return;if(reversal.isSuccess||reversal.isError)onReversed?.();onClose();}
 const total=data?Number(data.reservation.total):order.itens.reduce((sum,i)=>sum+Number(i.valorTotal),0);
 return <Modal open title={reversal.isSuccess?"Estorno concluído":confirming?"Confirmar estorno integral":`Comanda #${order.numero}`} size="lg" onClose={close}
  footer={<div className="pdv-polish-footer">
   <button type="button" className="ghost-button" disabled={reversal.isPending} onClick={confirming&&!lock.current?()=>setConfirming(false):close}><ArrowLeft size={17}/> {confirming&&!lock.current?"Voltar aos detalhes":"Fechar"}</button>
   {!confirming&&eligible&&!reversal.isSuccess&&<button type="button" className="ghost-button pdv-delete-action pdv-reversal-button" onClick={()=>setConfirming(true)}><RotateCcw size={17}/> Estorno integral</button>}
   {confirming&&!reversal.isSuccess&&!reversal.isError&&<button type="button" className="primary-button pdv-reversal-primary" disabled={!eligible||!confirmed||reason.trim().length<10||reversal.isPending} onClick={reverse}><RotateCcw size={17}/> {reversal.isPending?"Registrando...":"Confirmar estorno integral"}</button>}
  </div>}>
  {reversal.isSuccess?<section className="pdv-success-hero" role="status"><span className="pdv-success-icon"><CheckCircle2 size={38}/></span><div><h3>Estorno integral registrado</h3><p>Vendas, pagamentos, caixa e estoque atualizados conforme a operação original. A devolução externa foi declarada, não executada pelo PointVet.</p></div><div className="pdv-success-amount"><span>Total estornado</span><strong>{formatCurrency(total)}</strong></div></section>:
   <div className="pdv-review-polish">
    <SaleHero title={`Comanda #${order.numero}`} client={order.cliente?.nome} date={selectedSale?.createdAt||order.createdAt} total={total} status="Concluída"/>
    {details.isFetching?<div className="loading-state">Conferindo dados financeiros...</div>:details.isError?<p className="alert alert--error">{getApiErrorMessage(details.error)} Nenhum estorno pode ser iniciado.</p>:data&&<>
     {!confirming&&<><div className="pdv-review-section-heading"><ClipboardList size={18}/><h3>Itens de todas as empresas</h3></div><ItemRows items={order.itens} pets={pets}/>
     <section className="pdv-success-breakdown"><h3><WalletCards size={19}/> Recebimentos por empresa</h3>{data.reservation.operacoes.map(op=>{const prep=data.preparation.operacoes.find(a=>a.empresaId===op.empresaId);return <article className="pdv-success-company" key={op.empresaId}><header><span className="pdv-success-company-icon"><Store size={20}/></span><div><strong>{op.nome}</strong><small>CNPJ {op.cnpj}</small></div><b>{formatCurrency(op.valor)}</b></header><PaymentTags payments={selectedSale?.id===op.vendaId?selectedSale.pagamentos||[]:prep.pagamentos}/>{canViewFiscal&&op.empresaId===companyId&&op.vendaId&&op.status==="CONCLUIDA"&&<Link className="secondary-button" to={"/fiscal?venda="+encodeURIComponent(op.vendaId)}><ReceiptText size={16}/>Documentos fiscais</Link>}</article>;})}</section>
     {!eligible&&<p className="pdv-review-note"><ShieldCheck size={17}/> Estorno integral indisponível. Confira as permissões, autorizações e situação dos CNPJs.</p>}
     <p className="pdv-review-note"><ShieldCheck size={17}/> Operação conjunta. Não é permitido estornar vendas individuais desta comanda.</p></>}
     {confirming&&<section className="pdv-reversal-form">
      <h3><RotateCcw size={20}/> Estorno de todos os CNPJs</h3>
      {data.reservation.operacoes.map(op=><div className="pdv-review-company-total" key={op.empresaId}><span>{op.nome}</span><strong>{formatCurrency(op.valor)}</strong></div>)}
      <p className="alert">Devolva ou acerte os valores fora do PointVet antes de confirmar. O sistema não transfere dinheiro nem cancela documentos fiscais.</p>
      <label>Motivo obrigatório (10 a 500 caracteres)<textarea className="form-control" rows={3} maxLength={500} disabled={lock.current} value={reason} onChange={e=>setReason(e.target.value)}/></label>
      <label>Referência externa (opcional)<input className="form-control" maxLength={120} disabled={lock.current} value={reference} onChange={e=>setReference(e.target.value)}/></label>
      <label className="pdv-modal-confirm"><input type="checkbox" checked={confirmed} disabled={lock.current} onChange={e=>setConfirmed(e.target.checked)}/> Confirmo que a devolução ou acerto externo de todos os valores já foi realizado e conferido.</label>
      {reversal.isError&&<p className="alert alert--error" role="alert">{getApiErrorMessage(reversal.error)} Consulte o histórico antes de tentar novamente. Não repita a devolução.</p>}
     </section>}
    </>}
   </div>}
 </Modal>;
}

