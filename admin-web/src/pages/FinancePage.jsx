import StyledSelect from "../components/StyledSelect.jsx";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  BadgeDollarSign,
  Banknote,
  Building2,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  Eye,
  Landmark,
  Plus,
  ReceiptText,
  Search,
  Settings2,
  UsersRound,
  WalletCards,
  XCircle,
} from "lucide-react";
import api, { getApiErrorMessage } from "../lib/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { formatCurrency, formatDate, formatDateTime } from "../lib/formatters.js";
import Modal from "../components/Modal.jsx";
import FormField from "../components/FormField.jsx";
import InlineNotice from "../components/InlineNotice.jsx";
import UnifiedCardReceivablesPanel from "../components/UnifiedCardReceivablesPanel.jsx";
import FinanceOverview,{FinanceMetrics} from "../components/FinanceOverview.jsx";
import "../finance-redesign.css";

const paymentLabels = {
  DINHEIRO: "Dinheiro", PIX: "PIX", CARTAO_DEBITO: "Cartão de débito", CARTAO_CREDITO: "Cartão de crédito",
  TRANSFERENCIA: "Transferência", CREDITO_CLIENTE: "Fiado", OUTRO: "Outro", CARTAO: "Cartão",
};
const accountTypeLabels = { DINHEIRO: "Dinheiro", BANCO: "Banco", CARTEIRA_DIGITAL: "Carteira digital", OUTRO: "Outro" };
const categoryTypeLabels = { RECEITA: "Receita", DESPESA: "Despesa", AMBOS: "Receita e despesa" };

function n(value) { const parsed = Number(value ?? 0); return Number.isFinite(parsed) ? parsed : 0; }
function inputDate(value) { return value ? String(value).slice(0, 10) : ""; }
function today() { return new Date().toISOString().slice(0, 10); }
function monthStart() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-01`; }
function monthEnd() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth()+1, 0).toISOString().slice(0,10); }
function statusLabel(item) { if (item?.vencido) return "Vencido"; return { PENDENTE:"Pendente",PARCIAL:"Parcial",PAGO:"Pago",CANCELADO:"Cancelado" }[item?.status] || item?.status || "—"; }
function statusTone(item) { if (item?.vencido) return "danger"; if (item?.status === "PAGO") return "success"; if (item?.status === "PARCIAL") return "warning"; if (item?.status === "CANCELADO") return "muted"; return "info"; }
function partyName(item) { return item?.cliente?.nome || item?.fornecedor?.nomeFantasia || "—"; }

const blankTitle = (type="RECEBER") => ({
  tipo:type,categoriaId:"",clienteId:"",fornecedorId:"",entradaEstoqueId:"",descricao:"",documento:"",competencia:today(),vencimentoEm:today(),valorOriginal:"",parcelas:"1",observacoes:"",
});
const blankSettlement = { valor:"", desconto:"0", juros:"0", forma:"PIX", contaFinanceiraId:"", pagoEm:today(), usarCaixaAberto:true, observacoes:"" };
const blankCategory = { nome:"",tipo:"AMBOS",ativo:true };
const blankAccount = { nome:"",tipo:"BANCO",saldoInicial:"0",ativo:true };

export default function FinancePage() {
  const { selectedCompany, selectedOrganization, user, hasPermission } = useAuth();
  const qc = useQueryClient();
  const canManage = hasPermission("financeiro.gerenciar");
  const canReports = hasPermission("relatorios.visualizar");
  const [tab,setTab]=useState("RESUMO");
  const [scope,setScope]=useState("empresa");
  const [period,setPeriod]=useState({dataInicio:monthStart(),dataFim:monthEnd()});
  const [search,setSearch]=useState("");
  const [statusFilter,setStatusFilter]=useState("");
  const validPeriod=Boolean(period.dataInicio&&period.dataFim&&period.dataInicio<=period.dataFim);
  const [titleModal,setTitleModal]=useState(null);
  const [titleForm,setTitleForm]=useState(blankTitle());
  const [titleDetailId,setTitleDetailId]=useState(null);
  const [settlementTitle,setSettlementTitle]=useState(null);
  const [settlementForm,setSettlementForm]=useState(blankSettlement);
  const [categoryForm,setCategoryForm]=useState(blankCategory);
  const [accountForm,setAccountForm]=useState(blankAccount);
  const [conciliationAccount,setConciliationAccount]=useState({});
  const [error,setError]=useState("");

  const companiesInOrg=(user?.empresas||[]).filter((c)=>!selectedOrganization?.id || c.organizacaoId===selectedOrganization.id || c.organizacao?.id===selectedOrganization.id);
  const canConsolidate=companiesInOrg.length>1;
  const effectiveScope=canConsolidate?scope:"empresa";
  const commonParams={escopo:effectiveScope,dataInicio:period.dataInicio,dataFim:period.dataFim};

  const summaryQuery=useQuery({queryKey:["finance-summary",selectedOrganization?.id,selectedCompany?.id,effectiveScope,period],enabled:validPeriod,queryFn:async()=>(await api.get("/financeiro/resumo",{params:commonParams})).data.resumo});
  const reportQuery=useQuery({queryKey:["finance-report",selectedOrganization?.id,selectedCompany?.id,effectiveScope,period],enabled:canReports&&validPeriod,queryFn:async()=>(await api.get("/financeiro/relatorio",{params:commonParams})).data.relatorio});
  const flowQuery=useQuery({queryKey:["finance-flow",selectedOrganization?.id,selectedCompany?.id,effectiveScope,period],enabled:validPeriod,queryFn:async()=>(await api.get("/financeiro/fluxo",{params:commonParams})).data.dados||[]});
  const categoriesQuery=useQuery({queryKey:["finance-categories",selectedOrganization?.id],queryFn:async()=>(await api.get("/financeiro/categorias")).data.dados||[]});
  const accountsQuery=useQuery({queryKey:["finance-accounts",selectedCompany?.id],queryFn:async()=>(await api.get("/financeiro/contas")).data.dados||[]});
  const refsQuery=useQuery({queryKey:["finance-refs",selectedCompany?.id],queryFn:async()=>(await api.get("/financeiro/referencias")).data.dados||{}});
  const titleType=tab==="PAGAR"?"PAGAR":"RECEBER";
  const titlesQuery=useQuery({queryKey:["finance-titles",selectedCompany?.id,titleType,statusFilter,search],enabled:["RECEBER","PAGAR"].includes(tab),queryFn:async()=>(await api.get("/financeiro/titulos",{params:{tipo:titleType,status:statusFilter||undefined,busca:search||undefined}})).data.dados||[]});
  const fiadoQuery=useQuery({queryKey:["finance-credit",selectedCompany?.id,search],enabled:tab==="FIADO",queryFn:async()=>(await api.get("/financeiro/fiado",{params:{busca:search||undefined}})).data.dados||[]});
  const pendingReconciliationQuery=useQuery({queryKey:["finance-reconciliation-pending",selectedCompany?.id],enabled:tab==="CONCILIACAO",queryFn:async()=>(await api.get("/financeiro/conciliacao/pendentes")).data.dados||[]});
  const reconciliationsQuery=useQuery({queryKey:["finance-reconciliations",selectedCompany?.id],enabled:tab==="CONCILIACAO",queryFn:async()=>(await api.get("/financeiro/conciliacoes")).data.dados||[]});
  const titleDetailQuery=useQuery({queryKey:["finance-title-detail",titleDetailId],enabled:Boolean(titleDetailId),queryFn:async()=>(await api.get(`/financeiro/titulos/${titleDetailId}`)).data.titulo});

  const summary=summaryQuery.data||{}; const report=reportQuery.data||summary; const categories=categoriesQuery.data||[]; const accounts=accountsQuery.data||[]; const refs=refsQuery.data||{};
  const applicableCategories=useMemo(()=>categories.filter((c)=>c.ativo!==false&&(c.tipo==="AMBOS"||c.tipo===titleForm.tipo)),[categories,titleForm.tipo]);

  function invalidate(){
    ["finance-summary","finance-report","finance-flow","finance-titles","finance-credit","finance-reconciliation-pending","finance-reconciliations","finance-accounts","finance-refs","pdv-sales"].forEach((key)=>qc.invalidateQueries({queryKey:[key]}));
  }
  function openTitle(type,item=null){
    setError(""); setTitleModal(item||type);
    setTitleForm(item?{tipo:item.tipo,categoriaId:item.categoriaId||"",clienteId:item.clienteId||"",fornecedorId:item.fornecedorId||"",entradaEstoqueId:item.entradaEstoqueId||"",descricao:item.descricao||"",documento:item.documento||"",competencia:inputDate(item.competencia),vencimentoEm:inputDate(item.vencimentoEm),valorOriginal:String(item.valorOriginal??""),parcelas:"1",observacoes:item.observacoes||""}:blankTitle(type));
  }
  function openSettlement(item){ setSettlementTitle(item); setSettlementForm({...blankSettlement,valor:String(item.saldoAberto??Math.max(0,n(item.valorOriginal)-n(item.valorPago))),contaFinanceiraId:accounts[0]?.id||""}); setError(""); }

  const titleMutation=useMutation({mutationFn:async()=>{
    const payload={...titleForm,categoriaId:titleForm.categoriaId||null,clienteId:titleForm.clienteId||null,fornecedorId:titleForm.fornecedorId||null,entradaEstoqueId:titleForm.entradaEstoqueId||null,documento:titleForm.documento||null,competencia:titleForm.competencia||null,vencimentoEm:titleForm.vencimentoEm||null,valorOriginal:n(titleForm.valorOriginal),parcelas:Number(titleForm.parcelas)||1};
    if(typeof titleModal==="object"&&titleModal?.id){delete payload.tipo;delete payload.entradaEstoqueId;delete payload.parcelas;return (await api.patch(`/financeiro/titulos/${titleModal.id}`,payload)).data;}
    return (await api.post("/financeiro/titulos",payload)).data;
  },onSuccess:()=>{setTitleModal(null);setError("");invalidate();},onError:(e)=>setError(getApiErrorMessage(e))});
  const settlementMutation=useMutation({mutationFn:async()=> (await api.post(`/financeiro/titulos/${settlementTitle.id}/baixar`,{...settlementForm,valor:n(settlementForm.valor),desconto:n(settlementForm.desconto),juros:n(settlementForm.juros),contaFinanceiraId:settlementForm.contaFinanceiraId||null,pagoEm:settlementForm.pagoEm||null})).data,onSuccess:()=>{setSettlementTitle(null);setError("");invalidate();if(titleDetailId)qc.invalidateQueries({queryKey:["finance-title-detail",titleDetailId]});},onError:(e)=>setError(getApiErrorMessage(e))});
  const categoryMutation=useMutation({mutationFn:async()=> (await api.post("/financeiro/categorias",categoryForm)).data,onSuccess:()=>{setCategoryForm(blankCategory);setError("");qc.invalidateQueries({queryKey:["finance-categories"]});},onError:(e)=>setError(getApiErrorMessage(e))});
  const accountMutation=useMutation({mutationFn:async()=> (await api.post("/financeiro/contas",{...accountForm,saldoInicial:n(accountForm.saldoInicial)})).data,onSuccess:()=>{setAccountForm(blankAccount);setError("");qc.invalidateQueries({queryKey:["finance-accounts"]});},onError:(e)=>setError(getApiErrorMessage(e))});
  const reconciliationMutation=useMutation({mutationFn:async(item)=>{const key=`${item.origem}:${item.origemId}`;const contaFinanceiraId=conciliationAccount[key]||item.contaFinanceira?.id||accounts[0]?.id;if(!contaFinanceiraId)throw new Error("Cadastre uma conta financeira antes de conciliar.");return (await api.post("/financeiro/conciliacoes",{origem:item.origem,origemId:item.origemId,contaFinanceiraId})).data;},onSuccess:()=>{setError("");invalidate();},onError:(e)=>setError(getApiErrorMessage(e))});
  const unreconcileMutation=useMutation({mutationFn:async(id)=>(await api.delete(`/financeiro/conciliacoes/${id}`)).data,onSuccess:invalidate,onError:(e)=>setError(getApiErrorMessage(e))});

  async function cancelTitle(item){const motivo=window.prompt("Motivo do cancelamento:");if(!motivo)return;try{await api.post(`/financeiro/titulos/${item.id}/cancelar`,{motivo});invalidate();}catch(e){setError(getApiErrorMessage(e));}}
  async function toggleCategory(item){try{await api.patch(`/financeiro/categorias/${item.id}`,{ativo:!item.ativo});qc.invalidateQueries({queryKey:["finance-categories"]});}catch(e){setError(getApiErrorMessage(e));}}
  async function toggleAccount(item){try{await api.patch(`/financeiro/contas/${item.id}`,{ativo:!item.ativo});qc.invalidateQueries({queryKey:["finance-accounts"]});}catch(e){setError(getApiErrorMessage(e));}}

  const tabs=[
    ["RESUMO","Visão geral",CircleDollarSign],["RECEBER","A receber",ArrowDownCircle],["PAGAR","A pagar",ArrowUpCircle],["FIADO","Fiado",UsersRound],["CONCILIACAO","Conciliação",CheckCircle2],...(canManage&&hasPermission("pdv.acessar")?[["REPASSES_CARTAO","Repasses cartão",WalletCards]]:[]),["CADASTROS","Cadastros",Settings2],
  ];

  return <div className="page-stack finance-page">
    <div className="page-heading pv-fin-heading">
      <div className="pv-fin-title"><span className="pv-fin-title-icon"><WalletCards size={26}/></span><div><span className="page-kicker">Gestão financeira</span><h1>Financeiro</h1><p>Receitas, despesas e resultados em um só lugar.</p></div></div>
      {canManage?<div className="page-actions"><button className="secondary-button" onClick={()=>openTitle("PAGAR")}><ArrowUpCircle size={15}/> Nova despesa</button><button className="primary-button" onClick={()=>openTitle("RECEBER")}><Plus size={15}/> Nova conta a receber</button></div>:null}
    </div>
    {error?<InlineNotice tone="error">{error}</InlineNotice>:null}

    <nav className="settings-tabs finance-tabs" aria-label="Seções financeiras">{tabs.map(([value,label,Icon])=><button type="button" key={value} aria-pressed={tab===value} className={`settings-tab ${tab===value?"settings-tab--active":""}`} onClick={()=>{setTab(value);setSearch("");setError("");}}><Icon size={17}/>{label}</button>)}</nav>
    {tab==="RESUMO"?<>
      <section className="panel finance-filterbar">
        <div className="pv-fin-filter-group"><span className="pv-fin-filter-label"><Building2 size={15}/> Abrangência</span><div className="finance-scope"><button type="button" aria-pressed={effectiveScope==="empresa"} className={effectiveScope==="empresa"?"is-active":""} onClick={()=>setScope("empresa")}><Building2 size={16}/>{selectedCompany?.nomeFantasia||"CNPJ atual"}</button>{canConsolidate?<button type="button" aria-pressed={effectiveScope==="organizacao"} className={effectiveScope==="organizacao"?"is-active":""} onClick={()=>setScope("organizacao")}><Landmark size={16}/>Consolidado</button>:null}</div></div>
        <div className="pv-fin-filter-group"><span className="pv-fin-filter-label"><CalendarDays size={15}/> Período de análise</span><div className="finance-period"><FormField label="De"><input className="form-control" type="date" value={period.dataInicio} onChange={(e)=>setPeriod((p)=>({...p,dataInicio:e.target.value}))}/></FormField><FormField label="Até"><input className="form-control" type="date" value={period.dataFim} onChange={(e)=>setPeriod((p)=>({...p,dataFim:e.target.value}))}/></FormField><button type="button" className="secondary-button" onClick={()=>setPeriod({dataInicio:monthStart(),dataFim:monthEnd()})}>Este mês</button></div></div>
      </section>
      {!validPeriod?<InlineNotice tone="warning">Informe um período válido para consultar os valores.</InlineNotice>:<>
        <FinanceMetrics query={summaryQuery}/>
        <FinanceOverview summaryQuery={summaryQuery} reportQuery={reportQuery} flowQuery={flowQuery} canReports={canReports} paymentLabels={paymentLabels} scopeKey={`${selectedOrganization?.id}:${selectedCompany?.id}:${effectiveScope}:${period.dataInicio}:${period.dataFim}`} />
      </>}
    </>:<div className="pv-fin-scope-notice"><Building2 size={17}/><div><strong>{selectedCompany?.nomeFantasia||"CNPJ atual"}</strong><span>Os lançamentos e ações desta aba pertencem exclusivamente ao CNPJ selecionado.</span></div></div>}

    {["RECEBER","PAGAR"].includes(tab)?<section className="panel"><div className="panel__heading"><div><h2>{tab==="RECEBER"?"Contas a receber":"Contas a pagar"}</h2><p>{tab==="RECEBER"?"Recebíveis manuais e fiado gerado pelo PDV.":"Despesas, fornecedores e compras de estoque."}</p></div>{canManage?<button className="primary-button" onClick={()=>openTitle(tab)}><Plus size={14}/> Novo lançamento</button>:null}</div><div className="finance-toolbar"><div className="search-input"><Search size={15}/><input placeholder="Buscar descrição, documento ou pessoa..." value={search} onChange={(e)=>setSearch(e.target.value)}/></div><StyledSelect className="form-control" value={statusFilter} onChange={(e)=>setStatusFilter(e.target.value)}><option value="">Todos os status</option><option value="PENDENTE">Pendentes</option><option value="PARCIAL">Parciais</option><option value="PAGO">Pagos</option><option value="VENCIDO">Vencidos</option><option value="CANCELADO">Cancelados</option></StyledSelect></div><div className="table-scroll"><table className="data-table finance-title-table"><thead><tr><th>Vencimento</th><th>Descrição</th><th>{tab==="RECEBER"?"Cliente":"Fornecedor"}</th><th>Categoria</th><th>Valor</th><th>Saldo</th><th>Status</th><th></th></tr></thead><tbody>{(titlesQuery.data||[]).map((item)=><tr key={item.id}><td>{formatDate(item.vencimentoEm)}</td><td><strong>{item.descricao}</strong><small>{item.origem==="VENDA_FIADO"?`Venda #${item.venda?.numero||"—"}`:item.documento||"Manual"}</small></td><td>{partyName(item)}</td><td>{item.categoria?.nome||"—"}</td><td>{formatCurrency(item.valorOriginal)}</td><td><b>{formatCurrency(item.saldoAberto)}</b></td><td><span className={`badge badge--${statusTone(item)}`}>{statusLabel(item)}</span></td><td><div className="table-actions"><button className="icon-button table-action" title="Detalhes" onClick={()=>setTitleDetailId(item.id)}><Eye size={15}/></button>{canManage&&["PENDENTE","PARCIAL"].includes(item.status)?<button className="secondary-button finance-mini-button" onClick={()=>openSettlement(item)}>{tab==="RECEBER"?"Receber":"Pagar"}</button>:null}</div></td></tr>)}{!(titlesQuery.data||[]).length?<tr><td colSpan="8"><div className="mini-empty">{titlesQuery.isError?"Não foi possível carregar os dados.":titlesQuery.isPending?"Carregando...":"Nenhum lançamento encontrado."}</div></td></tr>:null}</tbody></table></div></section>:null}

    {tab==="FIADO"?<section className="panel"><div className="panel__heading"><div><h2>Conta-corrente dos clientes</h2><p>Fiado gerado automaticamente no PDV e histórico de recebimentos.</p></div></div><div className="finance-toolbar"><div className="search-input"><Search size={15}/><input placeholder="Buscar cliente..." value={search} onChange={(e)=>setSearch(e.target.value)}/></div></div><div className="finance-credit-list">{(fiadoQuery.data||[]).map((group)=><article key={group.cliente?.id||group.titulos?.[0]?.id||"sem-cliente"} className="finance-credit-card"><header><div><strong>{group.cliente?.nome||"Cliente"}</strong><span>{group.cliente?.whatsapp||group.cliente?.telefone||"Sem telefone"}</span></div><div><small>EM ABERTO</small><b>{formatCurrency(group.emAberto)}</b>{group.vencido>0?<em>{formatCurrency(group.vencido)} vencidos</em>:null}</div></header><div className="finance-credit-titles">{group.titulos.map((item)=><div key={item.id}><div><span>{item.descricao}</span><small>{formatDate(item.vencimentoEm)} · Venda #{item.venda?.numero||"—"}</small></div><div><b>{formatCurrency(item.saldoAberto)}</b><span className={`badge badge--${statusTone(item)}`}>{statusLabel(item)}</span>{canManage&&["PENDENTE","PARCIAL"].includes(item.status)?<button className="secondary-button finance-mini-button" onClick={()=>openSettlement(item)}>Receber</button>:null}</div></div>)}</div></article>)}{!(fiadoQuery.data||[]).length?<div className="mini-empty">{fiadoQuery.isError?"Não foi possível carregar os dados.":fiadoQuery.isPending?"Carregando...":"Nenhum fiado registrado neste CNPJ."}</div>:null}</div></section>:null}

    {tab==="REPASSES_CARTAO"?<UnifiedCardReceivablesPanel/>:null}

    {tab==="CONCILIACAO"?<div className="finance-reconcile-grid"><section className="panel"><div className="panel__heading"><div><h2>Pendentes de conciliação</h2><p>Associe recebimentos e pagamentos às contas financeiras reais.</p></div></div>{!accounts.length?<InlineNotice tone="warning">Cadastre ao menos uma conta financeira na aba Cadastros antes de conciliar.</InlineNotice>:null}<div className="finance-reconcile-list">{(pendingReconciliationQuery.data||[]).map((item)=>{const key=`${item.origem}:${item.origemId}`;return <div key={key}><span className={`finance-direction finance-direction--${item.direcao.toLowerCase()}`}>{item.direcao==="ENTRADA"?<ArrowDownCircle size={14}/>:<ArrowUpCircle size={14}/>}</span><div><strong>{item.descricao}</strong><small>{formatDateTime(item.data)} · {item.origem.replaceAll("_"," ")}</small></div><b>{formatCurrency(item.valor)}</b><StyledSelect className="form-control" value={conciliationAccount[key]||item.contaFinanceira?.id||accounts[0]?.id||""} onChange={(e)=>setConciliationAccount((m)=>({...m,[key]:e.target.value}))}><option value="">Conta...</option>{accounts.filter(a=>a.ativo).map((a)=><option key={a.id} value={a.id}>{a.nome}</option>)}</StyledSelect>{canManage?<button className="secondary-button finance-mini-button" disabled={!accounts.length||reconciliationMutation.isPending} onClick={()=>reconciliationMutation.mutate(item)}>Conciliar</button>:null}</div>;})}{!(pendingReconciliationQuery.data||[]).length?<div className="mini-empty">{pendingReconciliationQuery.isError?"Não foi possível carregar os dados.":pendingReconciliationQuery.isPending?"Carregando...":"Tudo conciliado por aqui."}</div>:null}</div></section><section className="panel"><div className="panel__heading"><div><h2>Últimas conciliações</h2><p>Histórico vinculado às contas financeiras.</p></div></div><div className="finance-reconciled-list">{(reconciliationsQuery.data||[]).map((item)=><div key={item.id}><div><strong>{item.descricao||item.origem}</strong><span>{item.contaFinanceira?.nome} · {formatDateTime(item.conciliadoEm)}</span></div><b className={item.direcao==="ENTRADA"?"finance-positive":"finance-negative"}>{item.direcao==="ENTRADA"?"+":"−"} {formatCurrency(item.valor)}</b>{canManage?<button className="icon-button table-action" title="Desfazer conciliação" onClick={()=>unreconcileMutation.mutate(item.id)}><XCircle size={14}/></button>:null}</div>)}</div></section></div>:null}

    {tab==="CADASTROS"?<div className="finance-register-grid"><section className="panel"><div className="panel__heading"><div><h2>Categorias financeiras</h2><p>Classifique receitas e despesas da organização.</p></div></div>{canManage?<div className="finance-inline-form"><input className="form-control" placeholder="Ex.: Aluguel, medicamentos..." value={categoryForm.nome} onChange={(e)=>setCategoryForm((f)=>({...f,nome:e.target.value}))}/><StyledSelect className="form-control" value={categoryForm.tipo} onChange={(e)=>setCategoryForm((f)=>({...f,tipo:e.target.value}))}>{Object.entries(categoryTypeLabels).map(([v,l])=><option value={v} key={v}>{l}</option>)}</StyledSelect><button className="primary-button" disabled={!categoryForm.nome.trim()||categoryMutation.isPending} onClick={()=>categoryMutation.mutate()}><Plus size={14}/>Adicionar</button></div>:null}<div className="finance-register-list">{categories.map((item)=><div key={item.id}><span><strong>{item.nome}</strong><small>{categoryTypeLabels[item.tipo]}</small></span><button className={`badge badge--${item.ativo?"success":"muted"}`} disabled={!canManage} onClick={()=>toggleCategory(item)}>{item.ativo?"Ativa":"Inativa"}</button></div>)}</div></section><section className="panel"><div className="panel__heading"><div><h2>Contas financeiras</h2><p>Banco, dinheiro e carteiras do CNPJ atual.</p></div></div>{canManage?<div className="finance-account-form"><input className="form-control" placeholder="Nome da conta" value={accountForm.nome} onChange={(e)=>setAccountForm((f)=>({...f,nome:e.target.value}))}/><StyledSelect className="form-control" value={accountForm.tipo} onChange={(e)=>setAccountForm((f)=>({...f,tipo:e.target.value}))}>{Object.entries(accountTypeLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</StyledSelect><input className="form-control" type="number" step="0.01" placeholder="Saldo inicial" value={accountForm.saldoInicial} onChange={(e)=>setAccountForm((f)=>({...f,saldoInicial:e.target.value}))}/><button className="primary-button" disabled={!accountForm.nome.trim()||accountMutation.isPending} onClick={()=>accountMutation.mutate()}><Plus size={14}/>Adicionar</button></div>:null}<div className="finance-account-list">{accounts.map((item)=><div key={item.id}><span className="finance-account-icon"><Banknote size={16}/></span><div><strong>{item.nome}</strong><small>{accountTypeLabels[item.tipo]} · saldo conciliado</small></div><b>{formatCurrency(item.saldoConciliado)}</b><button className={`badge badge--${item.ativo?"success":"muted"}`} disabled={!canManage} onClick={()=>toggleAccount(item)}>{item.ativo?"Ativa":"Inativa"}</button></div>)}{!accounts.length?<div className="mini-empty">Cadastre sua primeira conta financeira.</div>:null}</div></section></div>:null}

    <Modal open={Boolean(titleModal)} title={typeof titleModal==="object"?"Editar lançamento":titleForm.tipo==="RECEBER"?"Nova conta a receber":"Nova conta a pagar"} subtitle="O financeiro é sempre separado pelo CNPJ atualmente selecionado." onClose={()=>setTitleModal(null)} size="lg" footer={<><button className="secondary-button" onClick={()=>setTitleModal(null)}>Cancelar</button><button className="primary-button" onClick={()=>titleMutation.mutate()} disabled={titleMutation.isPending}>{titleMutation.isPending?"Salvando...":"Salvar lançamento"}</button></>}>
      {error?<InlineNotice tone="error">{error}</InlineNotice>:null}<div className="finance-form-grid"><FormField label="Descrição"><input className="form-control" value={titleForm.descricao} onChange={(e)=>setTitleForm((f)=>({...f,descricao:e.target.value}))}/></FormField><FormField label="Categoria"><StyledSelect className="form-control" value={titleForm.categoriaId} onChange={(e)=>setTitleForm((f)=>({...f,categoriaId:e.target.value}))}><option value="">Sem categoria</option>{applicableCategories.map((c)=><option key={c.id} value={c.id}>{c.nome}</option>)}</StyledSelect></FormField>{titleForm.tipo==="RECEBER"?<FormField label="Cliente"><StyledSelect className="form-control" value={titleForm.clienteId} onChange={(e)=>setTitleForm((f)=>({...f,clienteId:e.target.value}))}><option value="">Sem cliente</option>{(refs.clientes||[]).map((c)=><option key={c.id} value={c.id}>{c.nome}</option>)}</StyledSelect></FormField>:<FormField label="Fornecedor"><StyledSelect className="form-control" value={titleForm.fornecedorId} onChange={(e)=>setTitleForm((f)=>({...f,fornecedorId:e.target.value}))}><option value="">Sem fornecedor</option>{(refs.fornecedores||[]).map((c)=><option key={c.id} value={c.id}>{c.nomeFantasia}</option>)}</StyledSelect></FormField>}{titleForm.tipo==="PAGAR"&&!(typeof titleModal==="object")?<FormField label="Entrada de estoque" hint="Opcional: vincule esta despesa a uma compra já registrada."><StyledSelect className="form-control" value={titleForm.entradaEstoqueId} onChange={(e)=>{const id=e.target.value;const entry=(refs.entradas||[]).find((x)=>x.id===id);setTitleForm((f)=>({...f,entradaEstoqueId:id,fornecedorId:entry?.fornecedorId||f.fornecedorId,valorOriginal:entry&&entry.saldoSemTitulo>0?String(entry.saldoSemTitulo):f.valorOriginal,descricao:entry?`Compra de estoque${entry.numeroDocumento?` · ${entry.numeroDocumento}`:""}`:f.descricao}));}}><option value="">Não vincular</option>{(refs.entradas||[]).filter((e)=>e.saldoSemTitulo>0).map((e)=><option key={e.id} value={e.id}>{formatDate(e.dataEntrada)} · {e.numeroDocumento||"Sem documento"} · saldo {formatCurrency(e.saldoSemTitulo)}</option>)}</StyledSelect></FormField>:null}<FormField label="Documento"><input className="form-control" value={titleForm.documento} onChange={(e)=>setTitleForm((f)=>({...f,documento:e.target.value}))}/></FormField><FormField label="Competência"><input className="form-control" type="date" value={titleForm.competencia} onChange={(e)=>setTitleForm((f)=>({...f,competencia:e.target.value}))}/></FormField><FormField label="Vencimento"><input className="form-control" type="date" value={titleForm.vencimentoEm} onChange={(e)=>setTitleForm((f)=>({...f,vencimentoEm:e.target.value}))}/></FormField><FormField label="Valor"><input className="form-control" type="number" min="0.01" step="0.01" value={titleForm.valorOriginal} onChange={(e)=>setTitleForm((f)=>({...f,valorOriginal:e.target.value}))}/></FormField>{!(typeof titleModal==="object")?<FormField label="Parcelas" hint="O valor total será dividido em vencimentos mensais."><input className="form-control" type="number" min="1" max="60" value={titleForm.parcelas} onChange={(e)=>setTitleForm((f)=>({...f,parcelas:e.target.value}))}/></FormField>:null}<FormField label="Observações" className="finance-form-wide"><textarea className="form-control" rows="3" value={titleForm.observacoes} onChange={(e)=>setTitleForm((f)=>({...f,observacoes:e.target.value}))}/></FormField></div>
    </Modal>

    <Modal open={Boolean(settlementTitle)} title={settlementTitle?.tipo==="RECEBER"?"Registrar recebimento":"Registrar pagamento"} subtitle={settlementTitle?.descricao} onClose={()=>setSettlementTitle(null)} footer={<><button className="secondary-button" onClick={()=>setSettlementTitle(null)}>Cancelar</button><button className="primary-button" onClick={()=>settlementMutation.mutate()} disabled={settlementMutation.isPending}>Confirmar baixa</button></>}>
      {error?<InlineNotice tone="error">{error}</InlineNotice>:null}<div className="finance-settlement-summary"><span>Saldo em aberto</span><strong>{formatCurrency(settlementTitle?.saldoAberto||0)}</strong></div><div className="form-grid form-grid--2"><FormField label="Valor movimentado"><input className="form-control" type="number" min="0.01" step="0.01" value={settlementForm.valor} onChange={(e)=>setSettlementForm((f)=>({...f,valor:e.target.value}))}/></FormField><FormField label="Forma"><StyledSelect className="form-control" value={settlementForm.forma} onChange={(e)=>setSettlementForm((f)=>({...f,forma:e.target.value}))}>{["DINHEIRO","PIX","CARTAO_DEBITO","CARTAO_CREDITO","TRANSFERENCIA","OUTRO"].map((v)=><option key={v} value={v}>{paymentLabels[v]}</option>)}</StyledSelect></FormField><FormField label="Desconto"><input className="form-control" type="number" min="0" step="0.01" value={settlementForm.desconto} onChange={(e)=>setSettlementForm((f)=>({...f,desconto:e.target.value}))}/></FormField><FormField label="Juros"><input className="form-control" type="number" min="0" step="0.01" value={settlementForm.juros} onChange={(e)=>setSettlementForm((f)=>({...f,juros:e.target.value}))}/></FormField><FormField label="Conta financeira"><StyledSelect className="form-control" value={settlementForm.contaFinanceiraId} onChange={(e)=>setSettlementForm((f)=>({...f,contaFinanceiraId:e.target.value}))}><option value="">Conciliar depois</option>{accounts.filter(a=>a.ativo).map((a)=><option key={a.id} value={a.id}>{a.nome}</option>)}</StyledSelect></FormField><FormField label="Data"><input className="form-control" type="date" value={settlementForm.pagoEm} onChange={(e)=>setSettlementForm((f)=>({...f,pagoEm:e.target.value}))}/></FormField></div>{settlementForm.forma==="DINHEIRO"&&refs.sessaoCaixa?<label className="finance-check"><input type="checkbox" checked={settlementForm.usarCaixaAberto} onChange={(e)=>setSettlementForm((f)=>({...f,usarCaixaAberto:e.target.checked}))}/><span>Movimentar também o caixa aberto <strong>{refs.sessaoCaixa.caixa?.nome}</strong></span></label>:null}<FormField label="Observações"><textarea className="form-control" rows="3" value={settlementForm.observacoes} onChange={(e)=>setSettlementForm((f)=>({...f,observacoes:e.target.value}))}/></FormField>
    </Modal>

    <Modal open={Boolean(titleDetailId)} title="Detalhes do lançamento" subtitle={titleDetailQuery.data?.descricao} onClose={()=>setTitleDetailId(null)} size="lg" footer={titleDetailQuery.data?<>{canManage&&titleDetailQuery.data.origem!=="VENDA_FIADO"&&["PENDENTE","PARCIAL"].includes(titleDetailQuery.data.status)?<button className="secondary-button" onClick={()=>openTitle(titleDetailQuery.data.tipo,titleDetailQuery.data)}>Editar</button>:null}{canManage&&["PENDENTE","PARCIAL"].includes(titleDetailQuery.data.status)?<button className="primary-button" onClick={()=>openSettlement(titleDecorateForModal(titleDetailQuery.data))}>{titleDetailQuery.data.tipo==="RECEBER"?"Receber":"Pagar"}</button>:null}{canManage&&titleDetailQuery.data.origem!=="VENDA_FIADO"&&titleDetailQuery.data.status==="PENDENTE"?<button className="text-button finance-danger-button" onClick={()=>cancelTitle(titleDetailQuery.data)}>Cancelar lançamento</button>:null}</>:null}>
      {titleDetailQuery.data?<TitleDetail item={titleDetailQuery.data}/>:<div className="mini-empty">Carregando...</div>}
    </Modal>
  </div>;
}

function titleDecorateForModal(item){return {...item,saldoAberto:item.saldoAberto??Math.max(0,n(item.valorOriginal)-n(item.valorPago))};}
function TitleDetail({item}){return <div className="finance-detail"><div className="finance-detail-grid"><div><span>Tipo</span><strong>{item.tipo==="RECEBER"?"Conta a receber":"Conta a pagar"}</strong></div><div><span>Status</span><strong>{statusLabel(item)}</strong></div><div><span>Valor original</span><strong>{formatCurrency(item.valorOriginal)}</strong></div><div><span>Saldo aberto</span><strong>{formatCurrency(item.saldoAberto)}</strong></div><div><span>Vencimento</span><strong>{formatDate(item.vencimentoEm)}</strong></div><div><span>Pessoa</span><strong>{partyName(item)}</strong></div><div><span>Categoria</span><strong>{item.categoria?.nome||"—"}</strong></div><div><span>Origem</span><strong>{item.origem?.replaceAll("_"," ")||"—"}</strong></div></div><section><h3>Baixas</h3>{(item.baixas||[]).map((b)=><div className="finance-detail-payment" key={b.id}><div><strong>{formatDateTime(b.pagoEm)}</strong><span>{paymentLabels[b.forma]||b.forma||"—"} · {b.usuario?.nome||"Usuário"}{b.contaFinanceira?.nome?` · ${b.contaFinanceira.nome}`:""}</span></div><b>{formatCurrency(b.valor)}</b></div>)}{!(item.baixas||[]).length?<div className="mini-empty">Nenhuma baixa registrada.</div>:null}</section></div>}

