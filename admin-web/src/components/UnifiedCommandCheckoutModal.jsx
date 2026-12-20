import StyledSelect from "./StyledSelect.jsx";
import {useRef,useState} from "react";
import {useMutation} from "@tanstack/react-query";
import {WalletCards,Store,CreditCard,Plus,Trash2,CheckCircle2,ShieldCheck,ReceiptText,ClipboardList,History,PackageCheck,Banknote,ArrowLeft,Building2} from "lucide-react";
import Modal from "./Modal.jsx";
import api,{getApiErrorMessage} from "../lib/api.js";
import {getSelectedCompanyId} from "../lib/storage.js";
import {formatCurrency} from "../lib/formatters.js";
import {manualPaymentForms,defaultManualPayment,previewManualAllocation} from "../lib/unifiedManualAllocation.js";
import {receiptFromConfirmedAllocation,validModalPaymentMetadata,formsFromSavedPreparation} from "../lib/unifiedModalCheckout.js";

const names={PIX:"Pix",DINHEIRO:"Dinheiro",CARTAO_DEBITO:"Débito",CARTAO_CREDITO:"Crédito",TRANSFERENCIA:"Transferência"};
export default function UnifiedCommandCheckoutModal({checkout,onReturn,onFinished,onHistory,onNewSale}){
 const {draft,reservation,sessions,companyId,preparation}=checkout;
 const immutable=Boolean(preparation);
 const [restored]=useState(()=>{try{return {forms:formsFromSavedPreparation(preparation,reservation,draft.versao),error:""};}catch(error){return {forms:{},error:error.message};}});
 const [forms,setForms]=useState(restored.forms);
 const [confirmed,setConfirmed]=useState(false);
 const lock=useRef(false);
 const counter=useRef(0);
 const allocation=previewManualAllocation(reservation.operacoes,sessions,forms);
 function change(id,patch){if(lock.current)return;setConfirmed(false);setForms(old=>({...old,[id]:{...old[id],...patch}}));}
 function rows(op){return forms[op.empresaId]?.pagamentos||[defaultManualPayment(op)];}
 function update(op,id,patch){change(op.empresaId,{pagamentos:rows(op).map(p=>p.id===id?{...p,...patch}:p)});}
 function assertScope(){if(getSelectedCompanyId()!==companyId)throw Error("Empresa alterada. Volte à central e confira a comanda.");}
 const ready=!restored.error&&allocation.pronto&&validModalPaymentMetadata(forms)&&confirmed;
 const finish=useMutation({retry:false,mutationFn:async()=>{
  if(!ready)throw Error("Confira os recebimentos antes de finalizar.");
  const base=`/pdv-unificado/rascunhos/${draft.id}`,params={versao:draft.versao};
  const payload={...params,alocacoes:allocation.alocacoes};
  assertScope();
  const diagnosis=(await api.get(`${base}/diagnostico-recuperacao`,{params})).data.dados;
  if(diagnosis?.exigeRevisaoManual!==false||diagnosis.operacoes?.some(op=>op.vendaId))throw Error("Consulte o histórico antes de continuar.");
  assertScope();
  let prep;
  if(immutable){
   prep=(await api.get(`${base}/preparacao-execucao`,{params})).data.dados;
   if(!prep||prep.id!==preparation.id||prep.fingerprint!==preparation.fingerprint)throw Error("A preparação mudou. Confira a central.");
  }else{
   const review=(await api.post(`${base}/conferencia-alocacao`,payload)).data.dados;
   if(!review?.preConferenciaAprovada)throw Error("Pagamentos ou caixas não aprovados pelo servidor.");
   assertScope();
   prep=(await api.post(`${base}/preparacao-execucao`,payload)).data.dados;
  }
  const receipt=receiptFromConfirmedAllocation(prep,draft.versao,allocation,forms,confirmed);
  assertScope();
  return (await api.post(`${base}/fechar-manual`,receipt)).data.dados;
 },onSuccess:()=>onFinished?.()});
 const pending=finish.isPending,failed=finish.isError,done=finish.isSuccess;
 const paymentCount=allocation.alocacoes.reduce((count,a)=>count+a.pagamentos.length,0);
 function finalize(){if(!ready||lock.current||failed||done)return;lock.current=true;finish.mutate();}
 return <Modal open title={done?"Venda concluída":"Pagamentos por empresa"} size="lg"
  onClose={()=>{if(!lock.current||failed||done)onReturn();}}
  footer={done?<div className="pdv-polish-footer pdv-polish-footer--success"><button className="ghost-button" type="button" onClick={onReturn}><ArrowLeft size={17}/> Voltar às comandas</button>{onHistory&&<button className="ghost-button" type="button" onClick={onHistory}><History size={17}/> Ver histórico</button>}{onNewSale&&<button className="primary-button" type="button" onClick={onNewSale}><Plus size={18}/> Nova venda</button>}</div>:<><button className="ghost-button" type="button" disabled={pending} onClick={onReturn}>{failed?"Consultar central e histórico":"Sair e retomar depois"}</button>
  {!failed&&<button className="primary-button" type="button" disabled={!ready||pending} onClick={finalize}><CheckCircle2 size={18}/>{pending?"Registrando venda...":"Finalizar venda · "+formatCurrency(Number(reservation.total))}</button>}</>}>
  {done?<div className="pdv-sale-success-polish" role="status">
   <section className="pdv-success-hero"><span className="pdv-success-icon"><CheckCircle2 size={40}/></span><div><span className="pdv-success-kicker">COMANDA #{draft.numero} · CONCLUÍDA</span><h3>Venda registrada com sucesso</h3><p>Recebimentos registrados no PointVet.</p></div><div className="pdv-success-amount"><span>Total recebido</span><strong>{formatCurrency(Number(reservation.total))}</strong></div></section>
   <div className="pdv-success-metrics"><div><Building2 size={20}/><span>Empresas participantes<strong>{reservation.operacoes.length}</strong></span></div><div><WalletCards size={20}/><span>Pagamentos registrados<strong>{paymentCount}</strong></span></div></div>
   <section className="pdv-success-breakdown"><h3><ReceiptText size={19}/> Resumo dos recebimentos</h3>{reservation.operacoes.map(op=>{const a=allocation.alocacoes.find(x=>x.empresaId===op.empresaId);return <article key={op.empresaId} className="pdv-success-company"><header><span className="pdv-success-company-icon"><Store size={20}/></span><div><strong>{op.nome}</strong><small>{sessions.find(s=>s.empresaId===op.empresaId&&s.sessaoCaixaId===a?.sessaoCaixaId)?.caixa||"Caixa selecionado"}</small></div><b>{formatCurrency(Number(op.valor))}</b></header><div className="pdv-success-payment-tags">{(a?.pagamentos||[]).map((payment,i)=><span key={i}>{payment.forma==="DINHEIRO"?<Banknote size={14}/>:<CreditCard size={14}/>} {names[payment.forma]||payment.forma} · {formatCurrency(payment.valorCentavos/100)}</span>)}</div></article>;})}</section>
   <div className="pdv-success-checks"><span><PackageCheck size={18}/> Estoque atualizado</span><span><CheckCircle2 size={18}/> Caixa atualizado por empresa</span></div>
   <p className="pdv-success-note"><ShieldCheck size={16}/> Estorno integral disponível no histórico, conforme permissões. Sem emissão fiscal ou cobrança externa pelo PointVet.</p>
  </div>:
   failed?<div role="alert" className="alert alert--error">{getApiErrorMessage(finish.error)} Não repita o recebimento. Consulte a comanda e o histórico antes de tentar novamente; a reserva ou preparação pode ter sido gravada.</div>:<>
  <p className="pdv-modal-intro"><WalletCards size={20}/> Informe como o cliente pagou cada empresa. O PointVet não realiza cobranças externas.</p>
  {immutable&&<p className="pdv-review-note"><ShieldCheck size={17}/> Preparação recuperada. Formas, valores e caixas estão bloqueados; confira os recebimentos e informe parcelas ou referências quando necessário.</p>}
  {restored.error&&<p role="alert" className="alert alert--error">{restored.error}</p>}
  {reservation.operacoes.map(op=><section key={op.empresaId} className="pdv-modal-company">
   <header><Store size={20}/><div><strong>{op.nome}</strong><small>CNPJ {op.cnpj}</small></div><b>{formatCurrency(Number(op.valor))}</b></header>
   <label>Caixa<StyledSelect className="form-control" disabled={pending||immutable} value={forms[op.empresaId]?.sessaoCaixaId||sessions.find(s=>s.empresaId===op.empresaId)?.sessaoCaixaId||""} onChange={e=>change(op.empresaId,{sessaoCaixaId:e.target.value})}>{!sessions.some(s=>s.empresaId===op.empresaId)&&<option value="">Nenhum caixa aberto</option>}{sessions.filter(s=>s.empresaId===op.empresaId).map(s=><option key={s.sessaoCaixaId} value={s.sessaoCaixaId}>{s.caixa}</option>)}</StyledSelect></label>
   {rows(op).map((row,i)=><div className="pdv-modal-payment-row" key={row.id}><label><span><CreditCard size={14}/> Forma {i+1}</span><StyledSelect className="form-control" disabled={pending||immutable} value={row.forma} onChange={e=>update(op,row.id,{forma:e.target.value,parcelas:"1"})}>{manualPaymentForms.map(f=><option key={f} value={f}>{names[f]}</option>)}</StyledSelect></label>
   <label>Valor (R$)<input className="form-control" inputMode="decimal" disabled={pending||immutable} value={row.valor} onChange={e=>update(op,row.id,{valor:e.target.value})}/></label>
   {row.forma==="CARTAO_CREDITO"&&<label>Parcelas (1 a 24)<input className="form-control" inputMode="numeric" maxLength={2} disabled={pending} value={row.parcelas??"1"} onChange={e=>update(op,row.id,{parcelas:e.target.value})}/></label>}
   <button className="icon-button pdv-delete-action" type="button" aria-label="Remover forma de pagamento" disabled={pending||immutable||rows(op).length===1} onClick={()=>change(op.empresaId,{pagamentos:rows(op).filter(p=>p.id!==row.id)})}><Trash2 size={17}/></button>
   <label className="pdv-modal-reference">Referência externa (opcional)<input className="form-control" maxLength={120} disabled={pending} value={row.referencia||""} onChange={e=>update(op,row.id,{referencia:e.target.value})}/></label></div>)}
   <button type="button" className="ghost-button" disabled={pending||immutable||rows(op).length>=10} onClick={()=>change(op.empresaId,{pagamentos:[...rows(op),{id:`p:${++counter.current}`,forma:"PIX",valor:""}]})}><Plus size={16}/> Adicionar forma</button>
  </section>)}
  {!allocation.pronto&&<p className="alert alert--error">Confira os caixas e a soma dos pagamentos de cada empresa.</p>}
  {!validModalPaymentMetadata(forms)&&<p className="alert alert--error">Confira os valores e parcelas informados.</p>}
  <div className="pdv-modal-total"><span>Total da venda</span><strong>{formatCurrency(Number(reservation.total))}</strong></div>
  <label className="pdv-modal-confirm"><input type="checkbox" disabled={pending} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span><ShieldCheck size={18}/> Confirmo que todos os valores acima foram efetivamente recebidos fora do PointVet.</span></label>
  </>}
 </Modal>;
}

