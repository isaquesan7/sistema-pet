import {useRef,useState} from "react";
import {useMutation} from "@tanstack/react-query";
import {WalletCards,Store,CreditCard,Plus,Trash2,CheckCircle2,ShieldCheck} from "lucide-react";
import Modal from "./Modal.jsx";
import api,{getApiErrorMessage} from "../lib/api.js";
import {getSelectedCompanyId} from "../lib/storage.js";
import {formatCurrency} from "../lib/formatters.js";
import {manualPaymentForms,defaultManualPayment,previewManualAllocation} from "../lib/unifiedManualAllocation.js";
import {receiptFromConfirmedAllocation,validModalPaymentMetadata} from "../lib/unifiedModalCheckout.js";

const names={PIX:"Pix",DINHEIRO:"Dinheiro",CARTAO_DEBITO:"Débito",CARTAO_CREDITO:"Crédito",TRANSFERENCIA:"Transferência"};
export default function UnifiedCommandCheckoutModal({checkout,onReturn,onFinished}){
 const {draft,reservation,sessions,companyId}=checkout;
 const [forms,setForms]=useState({});
 const [confirmed,setConfirmed]=useState(false);
 const lock=useRef(false);
 const counter=useRef(0);
 const allocation=previewManualAllocation(reservation.operacoes,sessions,forms);
 function change(id,patch){if(lock.current)return;setConfirmed(false);setForms(old=>({...old,[id]:{...old[id],...patch}}));}
 function rows(op){return forms[op.empresaId]?.pagamentos||[defaultManualPayment(op)];}
 function update(op,id,patch){change(op.empresaId,{pagamentos:rows(op).map(p=>p.id===id?{...p,...patch}:p)});}
 function assertScope(){if(getSelectedCompanyId()!==companyId)throw Error("Empresa alterada. Volte à central e confira a comanda.");}
 const ready=allocation.pronto&&validModalPaymentMetadata(forms)&&confirmed;
 const finish=useMutation({retry:false,mutationFn:async()=>{
  if(!ready)throw Error("Confira os recebimentos antes de finalizar.");
  const base=`/pdv-unificado/rascunhos/${draft.id}`,params={versao:draft.versao};
  const payload={...params,alocacoes:allocation.alocacoes};
  assertScope();
  const diagnosis=(await api.get(`${base}/diagnostico-recuperacao`,{params})).data.dados;
  if(diagnosis?.exigeRevisaoManual!==false||diagnosis.operacoes?.some(op=>op.vendaId))throw Error("Consulte o histórico antes de continuar.");
  assertScope();
  const review=(await api.post(`${base}/conferencia-alocacao`,payload)).data.dados;
  if(!review?.preConferenciaAprovada)throw Error("Pagamentos ou caixas não aprovados pelo servidor.");
  assertScope();
  const prep=(await api.post(`${base}/preparacao-execucao`,payload)).data.dados;
  const receipt=receiptFromConfirmedAllocation(prep,draft.versao,allocation,forms,confirmed);
  assertScope();
  return (await api.post(`${base}/fechar-manual`,receipt)).data.dados;
 },onSuccess:()=>onFinished?.()});
 const pending=finish.isPending,failed=finish.isError,done=finish.isSuccess;
 function finalize(){if(!ready||lock.current||failed||done)return;lock.current=true;finish.mutate();}
 return <Modal open title={done?"Venda concluída":"Pagamentos por empresa"} size="lg"
  onClose={()=>{if(!lock.current||failed||done)onReturn();}}
  footer={<><button className="ghost-button" type="button" disabled={pending} onClick={onReturn}>{done?"Voltar às comandas":failed?"Consultar central e histórico":"Sair e retomar depois"}</button>
  {!done&&!failed&&<button className="primary-button" type="button" disabled={!ready||pending} onClick={finalize}><CheckCircle2 size={18}/>{pending?"Registrando venda...":"Finalizar venda · "+formatCurrency(Number(reservation.total))}</button>}</>}>
  {done?<div className="pdv-modal-success" role="status"><CheckCircle2 size={42}/><h3>Venda registrada com sucesso</h3><strong>{formatCurrency(Number(reservation.total))}</strong>{reservation.operacoes.map(op=><div key={op.empresaId}><span>{op.nome}</span><b>{formatCurrency(Number(op.valor))}</b></div>)}<p>Estoque e caixa atualizados por empresa. Estorno integral disponível no histórico, conforme permissões.</p></div>:
   failed?<div role="alert" className="alert alert--error">{getApiErrorMessage(finish.error)} Não repita o recebimento. Consulte a comanda e o histórico antes de tentar novamente; a reserva ou preparação pode ter sido gravada.</div>:<>
  <p className="pdv-modal-intro"><WalletCards size={20}/> Informe como o cliente pagou cada empresa. O PointVet não realiza cobranças externas.</p>
  {reservation.operacoes.map(op=><section key={op.empresaId} className="pdv-modal-company">
   <header><Store size={20}/><div><strong>{op.nome}</strong><small>CNPJ {op.cnpj}</small></div><b>{formatCurrency(Number(op.valor))}</b></header>
   <label>Caixa<select className="form-control" disabled={pending} value={forms[op.empresaId]?.sessaoCaixaId||sessions.find(s=>s.empresaId===op.empresaId)?.sessaoCaixaId||""} onChange={e=>change(op.empresaId,{sessaoCaixaId:e.target.value})}>{!sessions.some(s=>s.empresaId===op.empresaId)&&<option value="">Nenhum caixa aberto</option>}{sessions.filter(s=>s.empresaId===op.empresaId).map(s=><option key={s.sessaoCaixaId} value={s.sessaoCaixaId}>{s.caixa}</option>)}</select></label>
   {rows(op).map((row,i)=><div className="pdv-modal-payment-row" key={row.id}><label><span><CreditCard size={14}/> Forma {i+1}</span><select className="form-control" disabled={pending} value={row.forma} onChange={e=>update(op,row.id,{forma:e.target.value,parcelas:"1"})}>{manualPaymentForms.map(f=><option key={f} value={f}>{names[f]}</option>)}</select></label>
   <label>Valor (R$)<input className="form-control" inputMode="decimal" disabled={pending} value={row.valor} onChange={e=>update(op,row.id,{valor:e.target.value})}/></label>
   {row.forma==="CARTAO_CREDITO"&&<label>Parcelas (1 a 24)<input className="form-control" inputMode="numeric" maxLength={2} disabled={pending} value={row.parcelas??"1"} onChange={e=>update(op,row.id,{parcelas:e.target.value})}/></label>}
   <button className="icon-button pdv-delete-action" type="button" aria-label="Remover forma de pagamento" disabled={pending||rows(op).length===1} onClick={()=>change(op.empresaId,{pagamentos:rows(op).filter(p=>p.id!==row.id)})}><Trash2 size={17}/></button>
   <label className="pdv-modal-reference">Referência externa (opcional)<input className="form-control" maxLength={120} disabled={pending} value={row.referencia||""} onChange={e=>update(op,row.id,{referencia:e.target.value})}/></label></div>)}
   <button type="button" className="ghost-button" disabled={pending||rows(op).length>=10} onClick={()=>change(op.empresaId,{pagamentos:[...rows(op),{id:`p:${++counter.current}`,forma:"PIX",valor:""}]})}><Plus size={16}/> Adicionar forma</button>
  </section>)}
  {!allocation.pronto&&<p className="alert alert--error">Confira os caixas e a soma dos pagamentos de cada empresa.</p>}
  {!validModalPaymentMetadata(forms)&&<p className="alert alert--error">Confira os valores e parcelas informados.</p>}
  <div className="pdv-modal-total"><span>Total da venda</span><strong>{formatCurrency(Number(reservation.total))}</strong></div>
  <label className="pdv-modal-confirm"><input type="checkbox" disabled={pending} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span><ShieldCheck size={18}/> Confirmo que todos os valores acima foram efetivamente recebidos fora do PointVet.</span></label>
  </>}
 </Modal>;
}
