/** Read-only, auditable prepaid client balance until confirmed-payment integration is available. */
import {Wallet,ArrowLeftRight,Info} from "lucide-react";
import {useQuery} from "@tanstack/react-query";
import api,{getApiErrorMessage} from "../lib/api.js";
import {formatCurrency} from "../lib/formatters.js";
export default function ClientCreditTab({clientId,companyId}){
 const q=useQuery({queryKey:["client-credit",companyId,clientId],queryFn:async()=>(await api.get(`/clientes-financeiro/${clientId}/credito`)).data.dados});
 return <div className="pv-client-credit pv-refined-tab"><div className="pv-client-finance-cards pv-refined-metrics"><div className="pv-tone-purple"><span className="pv-metric-icon"><Wallet size={21}/></span><span>Saldo contábil em conferência</span><strong>{q.data?.saldoConfiavel?formatCurrency(q.data.saldo):"—"}</strong></div><div className="pv-tone-blue"><span className="pv-metric-icon"><ArrowLeftRight size={21}/></span><span>Movimentações registradas</span><strong>{q.data?.movimentos?.length??"—"}</strong></div></div><div className="pv-context-note"><Info size={20}/><p>Consulta do crédito pré-pago, não de fiado ou contas a receber. O saldo depende da conferência dos lançamentos. Esta tela não realiza entradas, saques ou pagamentos.</p></div>{q.isLoading?<p>Consultando saldo...</p>:q.isError?<div className="alert alert--error">{getApiErrorMessage(q.error)}</div>:<div className="pv-detail-ledger">{q.data.movimentos.map(row=><div key={row.id}><strong>{({ENTRADA:"Crédito recebido",UTILIZACAO:"Crédito utilizado",ESTORNO:"Estorno"})[row.tipo]}</strong><span>{new Date(row.createdAt).toLocaleString("pt-BR")}</span><strong>{formatCurrency(row.valor)}</strong><small>{row.motivo||"Sem observações"}</small></div>)}{!q.data.movimentos.length&&<div className="pv-rich-empty"><Wallet size={30}/><strong>Nenhuma movimentação registrada</strong><span>As movimentações de crédito do cliente aparecerão aqui.</span></div>}</div>}</div>;
}

