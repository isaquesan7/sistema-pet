import StyledSelect from "./StyledSelect.jsx";
/** Permission-gated read-only client sales, payments and purchases. */
import {useMemo,useState} from "react";
import {Printer,ReceiptText,Wallet,CheckCircle2,Coins,CreditCard,Package,CalendarDays} from "lucide-react";
import {formatCurrency} from "../lib/formatters.js";
import {saleSummary,validSale} from "../lib/clientFinanceSummary.js";
const num=v=>Number(v)||0;
export default function ClientFinanceTab({sales=[],pets=[]}){
 const [status,setStatus]=useState("TODOS"),[payment,setPayment]=useState("TODOS"),[pet,setPet]=useState("TODOS"),[subtab,setSubtab]=useState("vendas");
 const filtered=useMemo(()=>sales.filter(v=>{
  if(status!=="TODOS"&&v.status!==status)return false;
  const paid=num(v.valorPago),total=num(v.valorTotal);
  if(payment!=="TODOS"&&!validSale(v))return false;
  if(payment==="PAGAS"&&paid<total)return false;
  if(payment==="DEBITO"&&paid>=total)return false;
  if(pet!=="TODOS"&&!v.itens?.some(item=>item.petId===pet))return false;
  return true;
 }),[sales,status,payment,pet]);
 const {total,paid,open}=saleSummary(filtered);
 const purchased=filtered.flatMap(v=>(v.itens||[]).map(item=>({...item,venda:v.numero,data:v.createdAt,vendaStatus:v.status})));
 const receipts=filtered.flatMap(v=>(v.pagamentos||[]).filter(p=>p.status==="APROVADO").map(p=>({...p,venda:v.numero,vendaStatus:v.status})));
 return <div className="pv-client-financial pv-refined-tab">
  <div className="pv-client-filters">
   <label>Situação da venda<StyledSelect className="form-control" value={status} onChange={e=>setStatus(e.target.value)}><option value="TODOS">Todas</option><option value="ABERTA">Abertas</option><option value="FINALIZADA">Finalizadas</option><option value="CANCELADA">Canceladas</option><option value="ESTORNADA">Estornadas</option></StyledSelect></label>
   <label>Situação do pagamento<StyledSelect className="form-control" value={payment} onChange={e=>setPayment(e.target.value)}><option value="TODOS">Todos</option><option value="PAGAS">Pagas</option><option value="DEBITO">Em débito ou parcial</option></StyledSelect></label>
   <label>Pet<StyledSelect className="form-control" value={pet} onChange={e=>setPet(e.target.value)}><option value="TODOS">Todos os pets</option>{pets.map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}</StyledSelect></label>
  </div>
  <div className="pv-client-finance-cards pv-refined-metrics">
   {[[ReceiptText,"Registros encontrados",filtered.length,"purple"],[Wallet,"Total de vendas válidas",formatCurrency(total),"blue"],[CheckCircle2,"Valor pago",formatCurrency(paid),"teal"],[Coins,"Saldo não recebido",formatCurrency(open),"orange"]].map(([Icon,label,value,tone])=><div key={label} className={`pv-tone-${tone}`}><span className="pv-metric-icon"><Icon size={21}/></span><span>{label}</span><strong>{value}</strong></div>)}
  </div>
  <div className="pv-detail-tabs pv-tutor-tabs">{[["vendas","Histórico de vendas",ReceiptText],["recebimentos","Recebimentos",CreditCard],["produtos","Produtos e serviços",Package]].map(([key,label,Icon])=><button type="button" key={key} className={subtab===key?"selected":""} onClick={()=>setSubtab(key)}><Icon size={16}/>{label}</button>)}</div>
  <div className="pv-detail-section-actions"><h3>{subtab==="vendas"?"Vendas e ordens":subtab==="recebimentos"?"Recebimentos":"Itens adquiridos"}</h3><button className="ghost-button" onClick={()=>window.print()}><Printer size={16}/> Imprimir</button></div>
  <div className="pv-detail-ledger">
   {subtab==="vendas"?filtered.map(v=><div key={v.id}><div className="pv-ledger-title"><span className="pv-ledger-icon pv-tone-purple"><ReceiptText size={19}/></span><div><strong>Venda #{v.numero}</strong><small>Pago: {formatCurrency(v.valorPago)}</small></div></div><div className="pv-ledger-meta"><span className="pv-ledger-date"><CalendarDays size={15}/>{new Date(v.createdAt).toLocaleDateString("pt-BR")}</span><span className={`pv-status-label pv-status-${v.status?.toLowerCase()}`}>{v.status}</span></div><strong className={!validSale(v)?"pv-invalid-sale":""}>{formatCurrency(v.valorTotal)}</strong></div>):subtab==="recebimentos"?receipts.map((r,i)=><div key={i}><div><strong>Venda #{r.venda}</strong>{!validSale({status:r.vendaStatus})&&<small className={`pv-status-label pv-status-${r.vendaStatus?.toLowerCase()}`}>{r.vendaStatus}</small>}</div><span>{r.forma?.replaceAll("_"," ")} · {r.pagoEm?new Date(r.pagoEm).toLocaleDateString("pt-BR"):"Sem data de pagamento"}</span><strong>{formatCurrency(num(r.valor))}</strong></div>):purchased.map((item,i)=><div key={i}><div><strong>{item.descricao}</strong>{!validSale({status:item.vendaStatus})&&<small className={`pv-status-label pv-status-${item.vendaStatus?.toLowerCase()}`}>{item.vendaStatus}</small>}</div><span>Venda #{item.venda} · {num(item.quantidade).toLocaleString("pt-BR")} itens</span><strong>{formatCurrency(num(item.valorTotal))}</strong></div>)}
   {((subtab==="vendas"&&!filtered.length)||(subtab==="recebimentos"&&!receipts.length)||(subtab==="produtos"&&!purchased.length))&&<p className="pv-empty">Nenhum registro encontrado com os filtros selecionados.</p>}
  </div>
  <p className="pv-dashboard-note">Resumo das vendas exibidas: canceladas e estornadas continuam no histórico, mas não compõem o total, o recebido ou o saldo não recebido. O saldo não representa contas a receber de outras fontes.</p>
 </div>;
}


