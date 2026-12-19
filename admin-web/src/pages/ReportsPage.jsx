import "../operations-redesign.css";
import "../reports-redesign.css";
import StyledSelect from "../components/StyledSelect.jsx";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Download,
  FileCheck2,
  HeartPulse,
  PackageSearch,
  PawPrint,
  ReceiptText,
  RefreshCw,
  Scissors,
  Search,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  Activity,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  UsersRound,
  WalletCards,
  Warehouse,
} from "lucide-react";
import api, { getApiErrorMessage } from "../lib/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { formatCurrency, formatDate } from "../lib/formatters.js";

const paymentLabels = {
  DINHEIRO: "Dinheiro",
  PIX: "PIX",
  CARTAO_DEBITO: "Cartão de débito",
  CARTAO_CREDITO: "Cartão de crédito",
  TRANSFERENCIA: "Transferência",
  CREDITO_CLIENTE: "Fiado",
  OUTRO: "Outro",
};
const typeLabels = { PRODUTO: "Produtos", SERVICO: "Serviços", OUTRO: "Outros" };
const fiscalTypeLabels = { NFCE: "NFC-e", NFE: "NF-e", NFSE: "NFS-e", RECIBO: "Recibo" };
const statusLabels = {
  AGUARDANDO: "Aguardando", EM_ATENDIMENTO: "Em atendimento", FINALIZADO: "Finalizado", CANCELADO: "Cancelado",
  AGUARDANDO_PAGAMENTO: "Aguardando pagamento", PENDENTE: "Pendente", CONFIRMADO: "Confirmado", CHECK_IN: "Check-in",
  CONCLUIDO: "Concluído", FALTOU: "Faltou", PROCESSANDO: "Processando", AUTORIZADO: "Autorizado", REJEITADO: "Rejeitado", ERRO: "Erro",
  FIXO: "Fixo", TEMPORARIO: "Temporário", PERSONALIZADO: "Personalizado", ATIVO: "Ativo", ESGOTADO: "Esgotado", EXPIRADO: "Expirado",
};
const movementLabels = {
  ENTRADA: "Entradas", VENDA: "Vendas", CONSUMO_INTERNO: "Consumo interno", AJUSTE_POSITIVO: "Ajuste +", AJUSTE_NEGATIVO: "Ajuste -",
  PERDA: "Perdas", DEVOLUCAO_CLIENTE: "Devolução cliente", DEVOLUCAO_FORNECEDOR: "Devolução fornecedor", CANCELAMENTO: "Cancelamentos",
  TRANSFERENCIA_ENTRADA: "Transferência +", TRANSFERENCIA_SAIDA: "Transferência -",
};

function localDate(d) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
function today() { return localDate(new Date()); }
function monthStart() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`; }
function monthEnd() { const d = new Date(); return localDate(new Date(d.getFullYear(), d.getMonth() + 1, 0)); }
function compactNumber(value) { return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(Number(value || 0)); }
function percent(value) { return `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(Number(value || 0))}%`; }
function duration(minutes) { const value = Number(minutes || 0); if (value < 60) return `${Math.round(value)} min`; const h = Math.floor(value / 60); const m = Math.round(value % 60); return `${h}h${m ? ` ${m}min` : ""}`; }
function label(value) { return statusLabels[value] || String(value || "—").replaceAll("_", " "); }

function Variation({ value }) {
  const n = Number(value || 0);
  const Icon = n >= 0 ? TrendingUp : TrendingDown;
  if (value===null) return null;
  return <span className={`report-variation ${n >= 0 ? "is-positive" : "is-negative"}`}><Icon size={12}/>{Math.abs(n).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</span>;
}

function MetricCard({ icon: Icon, label: title, value, hint, variation: change, tone = "default" }) {
  return <article className={`report-metric report-metric--${tone}`}>
    <span className="report-metric__icon"><Icon size={19}/></span>
    <div><small>{title}</small><strong>{value}</strong><span>{hint}</span>{change !== undefined ? <Variation value={change}/> : null}</div>
  </article>;
}

function Bars({ rows, valueKey = "valor", labelKey = "nome", formatter = formatCurrency, empty = "Sem dados no período." }) {
  const max = Math.max(0, ...rows.map((row) => Math.abs(Number(row[valueKey] || 0))));
  if (!rows.length) return <Empty message={empty}/>;
  return <div className="report-bars">{rows.map((row, index) => {
    const value = Number(row[valueKey] || 0);
    const width = max > 0 ? Math.abs(value) / max * 100 : 0;
    return <div className="report-bar" key={`${row[labelKey] || row.chave || row.forma || index}-${index}`}>
      <div className="report-bar__label"><span>{row[labelKey] || row.chave || row.forma || "—"}</span><strong>{formatter(value)}</strong></div>
      <div className="report-bar__track"><span className={value < 0 ? "is-negative" : ""} style={{ width: `${width}%` }}/></div>
    </div>;
  })}</div>;
}

function Empty({message}) {
  return <div className="report-empty"><BarChart3 size={23}/><strong>{message}</strong></div>;
}
function SalesChart({ rows }) {
  if (!rows.length) return <Empty message="Nenhuma venda finalizada no período."/>;
  const monthly = rows.length > 31;
  const grouped = new Map();
  for (const row of rows) {
    const key = monthly ? row.data.slice(0,7) : row.data;
    const item = grouped.get(key) || {data:key, faturamento:0, vendas:0};
    item.faturamento += Number(row.faturamento || 0); item.vendas += Number(row.vendas || 0);
    grouped.set(key,item);
  }
  const visible = [...grouped.values()];
  const max = Math.max(0, ...visible.map(row => row.faturamento));
  return <div className="report-sales-chart" aria-label="Evolução do faturamento">
    <p className="report-chart-caption">{monthly ? "Totais por mês" : "Dias com vendas"} · {formatCurrency(visible.reduce((sum,row)=>sum+row.faturamento,0))}</p>
    <div className="report-chart-scroll"><div className="report-chart-grid" style={{minWidth: Math.max(visible.length*65, 240)}}>
      {visible.map((row) => <div className="report-chart-column" key={row.data} title={`${row.data} · ${formatCurrency(row.faturamento)} · ${row.vendas} venda(s)`}>
        <span className="report-chart-value">{compactNumber(row.vendas)}</span>
        <div className="report-chart-bar"><span style={{height:`${max ? Math.max(0,row.faturamento/max*100) : 0}%`}}/></div>
        <small>{monthly ? row.data.slice(5)+"/"+row.data.slice(2,4) : row.data.slice(8,10)+"/"+row.data.slice(5,7)}</small>
      </div>)}
    </div></div>
    <p className="report-chart-caption">Altura: faturamento · número: vendas finalizadas</p>
  </div>;
}

function Table({ columns, rows, empty = "Sem dados no período." }) {
  const [search, setSearch] = useState(""); const [page, setPage] = useState(1);
  const normalize = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const filtered = rows.filter(row=>columns.some(c=>normalize(row[c.key]).includes(normalize(search))));
  const pages = Math.max(1, Math.ceil(filtered.length/10)); const current = Math.min(page,pages);
  return <><div className="report-table-toolbar"><label className="report-search"><Search size={18}/><input aria-label="Buscar no relatório" placeholder="Buscar no relatório..." value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label><span>{filtered.length} de {rows.length} itens</span></div>
    <div className="table-scroll"><table className="data-table report-table"><thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead><tbody>{filtered.length ? filtered.slice((current-1)*10,current*10).map((row, index) => <tr key={row.id || `${index}-${row.nome || row.produto || row.status || "row"}`}>{columns.map((c) => <td key={c.key}>{c.render ? c.render(row) : row[c.key] ?? "—"}</td>)}</tr>) : <tr><td colSpan={columns.length} className="empty-cell"><Empty message={search ? "Nenhum resultado encontrado." : empty}/></td></tr>}</tbody></table></div>
    <div className="report-table-footer"><span>Página {current} de {pages}</span><button className="secondary-button" aria-label="Página anterior" disabled={current<=1} onClick={()=>setPage(current-1)}><ChevronLeft size={16}/></button><button className="secondary-button" aria-label="Próxima página" disabled={current>=pages} onClick={()=>setPage(current+1)}><ChevronRight size={16}/></button></div></>;
}

export default function ReportsPage() {
  const { selectedCompany, selectedOrganization } = useAuth();
  return <ReportsWorkspace key={`${selectedOrganization?.id}:${selectedCompany?.id}`}/>;
}
function ReportsWorkspace() {
  const { selectedCompany, selectedOrganization, user } = useAuth();
  const [tab, setTab] = useState("GERAL");
  const [scope, setScope] = useState("empresa");
  const [activePreset,setActivePreset] = useState("MES");
  const [period, setPeriod] = useState({ dataInicio: monthStart(), dataFim: monthEnd() });
  const [downloading, setDownloading] = useState("");
  const [downloadError, setDownloadError] = useState("");

  const orgCompanies = (user?.empresas || []).filter((company) => !selectedOrganization?.id || company.organizacaoId === selectedOrganization.id || company.organizacao?.id === selectedOrganization.id);
  const canConsolidate = orgCompanies.length > 1;
  const params = { escopo: scope, dataInicio: period.dataInicio, dataFim: period.dataFim };
  const validPeriod = Boolean(period.dataInicio && period.dataFim && period.dataInicio <= period.dataFim);
  const query = useQuery({
    enabled: validPeriod && Boolean(selectedCompany?.id),
    queryKey: ["reports-panel", selectedOrganization?.id, selectedCompany?.id, scope, period.dataInicio, period.dataFim],
    queryFn: async () => (await api.get("/relatorios/painel", { params })).data.dados,
    staleTime: 60000,
  });
  const data = query.data || {};
  const sales = data.vendas || {};
  const executions=data.servicosExecutados||{};
  const clients = data.clientes || {};
  const operation = data.operacao || {};
  const stock = data.estoque || {};
  const finance = data.financeiro || {};
  const fiscal = data.fiscal || {};
  const compare = data.comparativo || {};
  const warnings = data.avisos || [];
  const section = {SERVICOS:["Serviços e insumos"],VENDAS:["Vendas","Vendas canceladas"], CLIENTES:["Clientes","Vendas"], OPERACAO:["Operação"], ESTOQUE:["Estoque"], FINANCEIRO:["Financeiro"], FISCAL:["Fiscal"]};
  const unavailable = warnings.some(w => tab === "GERAL" ? w.secao !== "Comparativo" && w.secao !== "Vendas canceladas" && w.secao !== "Serviços e insumos" : section[tab]?.includes(w.secao));
  const ready = validPeriod && query.isSuccess && !unavailable;


  const paymentRows = useMemo(() => (sales.pagamentos || []).map((row) => ({ ...row, nome: paymentLabels[row.forma] || row.forma })), [sales.pagamentos]);
  const typeRows = useMemo(() => (sales.porTipo || []).map((row) => ({ ...row, nome: typeLabels[row.tipo] || row.tipo })), [sales.porTipo]);

  function preset(name) {
    setActivePreset(name);
    const now = new Date();
    if (name === "HOJE") setPeriod({ dataInicio: today(), dataFim: today() });
    if (name === "MES") setPeriod({ dataInicio: monthStart(), dataFim: monthEnd() });
    if (name === "30D") {
      const start = new Date(now); start.setDate(start.getDate() - 29);
      setPeriod({ dataInicio: localDate(start), dataFim: today() });
    }
    if (name === "ANO") setPeriod({ dataInicio: `${now.getFullYear()}-01-01`, dataFim: `${now.getFullYear()}-12-31` });
  }

  async function download(type) {
    if (!ready || downloading) return;
    try {
      setDownloading(type); setDownloadError("");
      const response = await api.get("/relatorios/exportar", { params: { ...params, tipo: type }, responseType: "blob" });
      const disposition = response.headers["content-disposition"] || "";
      const match = disposition.match(/filename="?([^";]+)"?/i);
      const filename = match?.[1] || `pointvet-relatorio-${type}.csv`;
      const url = URL.createObjectURL(response.data);
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; document.body.appendChild(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setDownloadError(getApiErrorMessage(error, "Não foi possível exportar o relatório.")); }
    finally { setDownloading(""); }
  }

  const tabs = [
    ["GERAL", "Visão geral", LayoutDashboard], ["VENDAS", "Vendas", ShoppingCart], ["SERVICOS","Serviços e insumos",ClipboardList], ["CLIENTES", "Clientes", UsersRound], ["OPERACAO", "Operação", Activity], ["ESTOQUE", "Estoque", Warehouse], ["FINANCEIRO", "Financeiro", WalletCards], ["FISCAL", "Fiscal", FileCheck2],
  ];

  return <div className="page-stack reports-page pv-operation-page pv-reports">
    <section className="page-heading pv-operation-hero reports-heading">
      <div className="pv-care-title"><span className="pv-care-title-icon"><BarChart3 size={27}/></span><div><h1>Relatórios e indicadores</h1><p>Acompanhe vendas, clientes, operação, estoque, financeiro e fiscal.</p></div></div>
      <div className="reports-heading__badge"><Building2 size={21}/><div><strong>{scope === "organizacao" ? "Organização consolidada" : selectedCompany?.nomeFantasia}</strong><span>{validPeriod ? `${formatDate(period.dataInicio+"T12:00:00")} a ${formatDate(period.dataFim+"T12:00:00")}` : "Selecione um período válido"}</span></div></div>
    </section>

    <nav aria-label="Seções dos relatórios" className="panel report-tabs grooming-tabs">{tabs.map(([key,text,Icon])=><button key={key} aria-pressed={tab===key} onClick={()=>{setTab(key);setDownloadError("");}}><Icon size={17}/>{text}</button>)}</nav>
    <section className="panel reports-filter-panel">
      <div className="reports-filter-heading"><div><CalendarDays size={18}/><strong>Período de análise</strong></div><div className="reports-filter-presets">{[["HOJE","Hoje"],["MES","Este mês"],["30D","Últimos 30 dias"],["ANO","Este ano"]].map(([key,name])=><button key={key} aria-pressed={activePreset===key} onClick={()=>preset(key)}>{name}</button>)}</div></div>
      <div className="reports-filter-fields">
        <label><span>Data inicial</span><input aria-label="Data inicial" type="date" value={period.dataInicio} onChange={e=>{setActivePreset("");setPeriod(p=>({...p,dataInicio:e.target.value}));}}/></label>
        <label><span>Data final</span><input aria-label="Data final" type="date" value={period.dataFim} onChange={e=>{setActivePreset("");setPeriod(p=>({...p,dataFim:e.target.value}));}}/></label>
        {canConsolidate ? <label className="reports-scope"><span>Escopo</span><StyledSelect aria-label="Escopo dos relatórios" value={scope} onChange={e=>setScope(e.target.value)}><option value="empresa">CNPJ atual</option><option value="organizacao">Organização consolidada</option></StyledSelect></label> : null}
        <button className="secondary-button reports-refresh" onClick={()=>query.refetch()} disabled={!validPeriod||query.isFetching}><RefreshCw size={16} className={query.isFetching?"spin":""}/>{query.isFetching?"Atualizando...":"Atualizar"}</button>
      </div>
      {!validPeriod ? <div role="alert" className="report-filter-error"><AlertTriangle size={16}/>Informe um período válido: a data inicial não pode ser posterior à final.</div> : null}
    </section>

    {validPeriod && query.isLoading ? <section className="panel report-loading"><RefreshCw size={25} className="spin"/><strong>Calculando indicadores...</strong><span>Consultando os dados do período selecionado.</span></section> : null}
    {validPeriod && query.isError ? <div className="alert alert--error">{getApiErrorMessage(query.error,"Não foi possível carregar os relatórios.")}</div> : null}
    {validPeriod && query.isSuccess && warnings.length ? <div className="alert alert--warning"><strong>Alguns indicadores estão indisponíveis.</strong> {warnings.map(warning=>`${warning.secao}: ${warning.mensagem}`).join(" ")}</div> : null}
    {validPeriod && query.isSuccess && unavailable ? <section className="panel"><Empty message="Dados desta seção indisponíveis. Atualize para tentar novamente."/></section> : null}
    {downloadError ? <div className="alert alert--error">{downloadError}</div> : null}

    {ready && tab === "GERAL" ? <>
      <section className="report-metric-grid">
        <MetricCard icon={ShoppingCart} label="Faturamento" value={formatCurrency(sales.faturamento || 0)} hint={`${sales.vendas || 0} vendas finalizadas`} variation={warnings.some(w=>w.secao==="Comparativo")?undefined:compare.faturamento}/>
        <MetricCard icon={ReceiptText} label="Ticket médio" value={formatCurrency(sales.ticketMedio || 0)} hint="por venda" variation={warnings.some(w=>w.secao==="Comparativo")?undefined:compare.ticketMedio}/>
        <MetricCard icon={UsersRound} label="Clientes atendidos" value={sales.clientesAtendidos || 0} hint={`${clients.taxaRecorrencia || 0}% recorrentes`} variation={warnings.some(w=>w.secao==="Comparativo")?undefined:compare.clientesAtendidos}/>
        <MetricCard icon={WalletCards} label="Saldo financeiro" value={formatCurrency(finance.resultado || 0)} hint={`${formatCurrency(finance.recebimentos || 0)} recebidos · ${formatCurrency(finance.pagamentos || 0)} pagos`} tone={Number(finance.resultado || 0) < 0 ? "danger" : "success"}/>
      </section>
      <section className="reports-main-grid">
        <article className="panel report-chart-panel"><div className="panel__heading"><div className="report-panel-title"><i><BarChart3 size={20}/></i><div><h2>Evolução no período</h2></div></div><span className="report-period-count">{data.periodo?.dias || 0} dias</span></div><SalesChart rows={sales.evolucao || []}/></article>
        <article className="panel"><div className="panel__heading"><div className="report-panel-title"><i><ShoppingCart size={20}/></i><div><h2>Produtos x serviços</h2></div></div></div><Bars rows={typeRows} labelKey="nome"/></article>
      </section>
      <section className="reports-health-grid">
        <article className="panel report-health-card"><span className="report-health-card__icon"><Warehouse size={18}/></span><div><small>Estoque</small><strong>{formatCurrency(stock.valorEstoque || 0)}</strong><span>{stock.itensEstoqueBaixo || 0} abaixo do mínimo · {stock.lotesVencidos || 0} lotes vencidos</span></div></article>
        <article className="panel report-health-card"><span className="report-health-card__icon"><HeartPulse size={18}/></span><div><small>Consultório</small><strong>{operation.consultorio?.finalizados || 0} atendimentos</strong><span>{duration(operation.consultorio?.tempoMedioMinutos)} de duração média</span></div></article>
        <article className="panel report-health-card"><span className="report-health-card__icon"><Scissors size={18}/></span><div><small>Banho e Tosa</small><strong>{operation.banhoTosa?.agendamentos || 0} agendamentos</strong><span>{percent(operation.banhoTosa?.taxaComparecimento)} de comparecimento</span></div></article>
        <article className="panel report-health-card"><span className="report-health-card__icon"><FileCheck2 size={18}/></span><div><small>Fiscal</small><strong>{fiscal.autorizados || 0} autorizados não simulados</strong><span>{percent(fiscal.taxaAutorizacao)} de autorização · {fiscal.erros || 0} erro(s)</span></div></article>
      </section>
      {scope === "organizacao" && (sales.empresas || []).length > 0 ? <section className="panel"><div className="panel__heading"><div className="report-panel-title"><i><Building2 size={20}/></i><div><h2>Faturamento por empresa</h2></div></div></div><div className="report-panel-body"><Bars rows={(sales.empresas || []).map((x) => ({ ...x, nome: x.empresa }))} labelKey="nome" valueKey="faturamento"/></div></section> : null}
    </> : null}

    {ready && tab === "VENDAS" ? <>
      <section className="report-metric-grid report-metric-grid--5">
        <MetricCard icon={ShoppingCart} label="Vendas" value={sales.vendas || 0} hint="finalizadas" variation={warnings.some(w=>w.secao==="Comparativo")?undefined:compare.vendas}/>
        <MetricCard icon={ReceiptText} label="Faturamento" value={formatCurrency(sales.faturamento || 0)} hint="total das vendas finalizadas" variation={warnings.some(w=>w.secao==="Comparativo")?undefined:compare.faturamento}/>
        <MetricCard icon={CreditCard} label="Ticket médio" value={formatCurrency(sales.ticketMedio || 0)} hint="por venda" variation={warnings.some(w=>w.secao==="Comparativo")?undefined:compare.ticketMedio}/>
        <MetricCard icon={PackageSearch} label="Itens vendidos" value={compactNumber(sales.unidades || 0)} hint="unidades/serviços"/>
        <MetricCard icon={AlertTriangle} label="Canceladas" value={sales.canceladas || 0} hint="cancelamentos e estornos no período" tone={(sales.canceladas || 0) ? "warning" : "default"}/>
      </section>
      <section className="reports-main-grid"><article className="panel"><div className="panel__heading"><div className="report-panel-title"><i><CreditCard size={20}/></i><div><h2>Formas de pagamento</h2></div></div></div><div className="report-panel-body"><Bars rows={paymentRows} labelKey="nome"/></div></article><article className="panel"><div className="panel__heading"><div className="report-panel-title"><i><BarChart3 size={20}/></i><div><h2>Por categoria</h2></div></div></div><div className="report-panel-body"><Bars rows={(sales.categorias || []).slice(0, 10).map((x) => ({ ...x, nome: x.categoria }))} labelKey="nome"/></div></article></section>
      <section className="panel report-table-panel"><div className="panel__heading"><div className="report-panel-title"><i><ShoppingCart size={20}/></i><div><h2>Produtos e serviços mais vendidos</h2></div></div><button className="secondary-button" onClick={() => download("vendas")} disabled={Boolean(downloading)}><Download size={14}/>{downloading === "vendas" ? "Exportando..." : "Exportar CSV"}</button></div><Table rows={sales.topItens || []} columns={[{key:"nome",label:"Item"},{key:"tipo",label:"Tipo",render:(r)=>typeLabels[r.tipo]||r.tipo},{key:"categoria",label:"Categoria"},{key:"quantidade",label:"Quantidade",render:(r)=>compactNumber(r.quantidade)},{key:"valor",label:"Faturamento",render:(r)=><strong>{formatCurrency(r.valor)}</strong>}]} /></section>
    </> : null}

    {ready && tab === "SERVICOS" ? <>
      <section className="report-metric-grid">
        <MetricCard icon={ClipboardList} label="Serviços executados" value={compactNumber(executions.quantidade||0)} hint="com composição registrada"/>
        <MetricCard icon={ReceiptText} label="Receita atribuída" value={formatCurrency(executions.receita||0)} hint="faturamento confirmado e rateio de pacotes"/>
        <MetricCard icon={Warehouse} label="Custo direto" value={formatCurrency(executions.custoTotal||0)} hint="insumos e custos adicionais históricos"/>
        <MetricCard icon={TrendingUp} label="Resultado bruto direto" value={formatCurrency(executions.resultado||0)} hint="receita atribuída menos custo direto" tone={executions.resultado<0?"warning":"default"}/>
      </section>
      <section className="panel report-table-panel"><div className="panel__heading"><div className="report-panel-title"><i><ClipboardList size={20}/></i><div><h2>Rentabilidade por serviço</h2><p>Período pela data da execução. Estornos mantêm custos; pacotes usam rateio por crédito contratado.</p></div></div><button className="secondary-button" onClick={()=>download("servicos")} disabled={Boolean(downloading)}><Download size={14}/>Exportar CSV detalhado</button></div>
      <Table rows={executions.resumo||[]} columns={[{key:"nome",label:"Serviço"},{key:"empresa",label:"Empresa"},{key:"quantidade",label:"Execuções"},{key:"receita",label:"Receita atribuída",render:r=>formatCurrency(r.receita)},{key:"custoInsumos",label:"Insumos",render:r=>formatCurrency(r.custoInsumos)},{key:"custoAdicional",label:"Custo adicional",render:r=>formatCurrency(r.custoAdicional)},{key:"resultado",label:"Resultado bruto",render:r=><strong>{formatCurrency(r.resultado)}</strong>},{key:"margem",label:"Margem direta",render:r=>r.margem==null?"—":percent(r.margem)},{key:"pendentes",label:"Sem faturamento"}]}/></section>
      <section className="panel report-table-panel"><div className="panel__heading"><div className="report-panel-title"><i><Warehouse size={20}/></i><div><h2>Histórico de consumo</h2><p>Os valores de custo não são recalculados após alterações no catálogo.</p></div></div></div>
      <Table rows={(executions.detalhes||[]).map(row=>({...row,insumos:(row.materiais||[]).map(m=>m.nome+" · "+m.quantidade+" "+m.unidade+(m.lote?" · lote "+m.lote:"")+" · "+formatCurrency(m.custoUnitario)+"/un.").join(" | ")}))} columns={[{key:"executadoEm",label:"Execução",render:r=>new Date(r.executadoEm).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})},{key:"nomeServico",label:"Serviço"},{key:"empresa",label:"Empresa"},{key:"insumos",label:"Insumos e lotes"},{key:"custoTotal",label:"Custo direto",render:r=>formatCurrency(r.custoTotal)},{key:"situacao",label:"Faturamento",render:r=>({FATURADO:"Faturado",PENDENTE:"Pendente",ESTORNADO:"Estornado",RATEIO_PACOTE:"Rateio de pacote",REVISAR:"Revisar"})[r.situacao]||r.situacao}]}/></section>
      <p className="report-chart-caption">Resultado bruto direto não inclui impostos, comissões, taxas ou despesas fixas que não tenham sido registradas como custo adicional. Serviços anteriores à composição não recebem custos retroativos.</p>
    </> : null}

    {ready && tab === "CLIENTES" ? <>
      <section className="report-metric-grid report-metric-grid--5"><MetricCard icon={UsersRound} label="Clientes ativos" value={clients.clientesAtivos || 0} hint="na organização"/><MetricCard icon={UsersRound} label="Novos clientes" value={clients.novosClientes || 0} hint="na organização, no período"/><MetricCard icon={ShoppingCart} label="Compradores" value={clients.compradoresPeriodo || 0} hint="com venda no período"/><MetricCard icon={RefreshCw} label="Recorrentes" value={clients.clientesRecorrentes || 0} hint={`${percent(clients.taxaRecorrencia)} dos compradores`}/><MetricCard icon={PawPrint} label="Pets ativos" value={clients.petsAtivos || 0} hint="na organização"/></section>
      <section className="reports-main-grid"><article className="panel"><div className="panel__heading"><div className="report-panel-title"><i><PawPrint size={20}/></i><div><h2>Distribuição por espécie</h2></div></div></div><div className="report-panel-body"><Bars rows={(clients.especies || []).map((x)=>({...x,nome:x.especie}))} labelKey="nome" valueKey="quantidade" formatter={(v)=>`${v} pet(s)`}/></div></article><article className="panel report-highlight"><div className="report-highlight__icon"><UsersRound size={24}/></div><div><span>Fidelização</span><strong>{percent(clients.taxaRecorrencia)}</strong><p>dos clientes que compraram neste período já tinham histórico de compras anterior.</p></div></article></section>
      <section className="panel report-table-panel"><div className="panel__heading"><div className="report-panel-title"><i><UsersRound size={20}/></i><div><h2>Clientes por faturamento</h2></div></div><button className="secondary-button" onClick={() => download("clientes")} disabled={Boolean(downloading)}><Download size={14}/>Exportar CSV</button></div><Table rows={clients.ranking || []} columns={[{key:"nome",label:"Cliente"},{key:"compras",label:"Compras"},{key:"recorrente",label:"Perfil",render:(r)=><span className={`badge badge--${r.recorrente?"success":"info"}`}>{r.recorrente?"Recorrente":"Novo comprador"}</span>},{key:"faturamento",label:"Faturamento",render:(r)=><strong>{formatCurrency(r.faturamento)}</strong>}]} /></section>
    </> : null}

    {ready && tab === "OPERACAO" ? <>
      <section className="reports-operation-grid">
        <article className="panel"><div className="panel__heading"><div className="report-panel-title"><i><HeartPulse size={20}/></i><div><h2>Atendimento veterinário</h2></div></div></div><div className="report-operation-kpis"><div><span>Atendimentos</span><strong>{operation.consultorio?.atendimentos || 0}</strong></div><div><span>Finalizados</span><strong>{operation.consultorio?.finalizados || 0}</strong></div><div><span>Cancelados</span><strong>{operation.consultorio?.cancelados || 0}</strong></div><div><span>Tempo médio</span><strong>{duration(operation.consultorio?.tempoMedioMinutos)}</strong></div></div><Bars rows={(operation.consultorio?.status || []).map((x)=>({...x,nome:label(x.chave)}))} labelKey="nome" valueKey="quantidade" formatter={(v)=>`${v}`}/></article>
        <article className="panel"><div className="panel__heading"><div className="report-panel-title"><i><Scissors size={20}/></i><div><h2>Agenda e produção</h2></div></div></div><div className="report-operation-kpis"><div><span>Agendamentos</span><strong>{operation.banhoTosa?.agendamentos || 0}</strong></div><div><span>Concluídos</span><strong>{operation.banhoTosa?.concluidos || 0}</strong></div><div><span>Faltas</span><strong>{operation.banhoTosa?.faltas || 0}</strong></div><div><span>Comparecimento</span><strong>{percent(operation.banhoTosa?.taxaComparecimento)}</strong></div></div><Bars rows={(operation.banhoTosa?.status || []).map((x)=>({...x,nome:label(x.chave)}))} labelKey="nome" valueKey="quantidade" formatter={(v)=>`${v}`}/></article>
      </section>
      <section className="reports-main-grid"><article className="panel"><div className="panel__heading"><div className="report-panel-title"><i><UsersRound size={20}/></i><div><h2>Agendamentos por profissional</h2></div></div></div><div className="report-panel-body"><Bars rows={(operation.banhoTosa?.profissionais || []).map((x)=>({...x,nome:x.profissional}))} labelKey="nome" valueKey="agendamentos" formatter={(v)=>`${v} agendamento(s)`}/></div></article><article className="panel"><div className="panel__heading"><div className="report-panel-title"><i><PackageSearch size={20}/></i><div><h2>Créditos e contratos</h2></div></div></div><div className="report-package-summary"><div><span>Consumos no período</span><strong>{operation.pacotes?.consumosPeriodo || 0}</strong></div>{(operation.pacotes?.porStatus || []).map((x)=><div key={x.status}><span>{label(x.status)}</span><strong>{x.quantidade}</strong></div>)}</div></article></section>
    </> : null}

    {ready && tab === "ESTOQUE" ? <>
      <section className="report-metric-grid report-metric-grid--5"><MetricCard icon={Warehouse} label="Valor em estoque" value={formatCurrency(stock.valorEstoque || 0)} hint="saldo atual · custo médio"/><MetricCard icon={PackageSearch} label="Produtos controlados" value={stock.produtosControlados || 0} hint="cadastro atual · controle de saldo"/><MetricCard icon={AlertTriangle} label="Saldo baixo ou zerado" value={stock.itensEstoqueBaixo || 0} hint="precisam atenção" tone={(stock.itensEstoqueBaixo||0)>0?"warning":"default"}/><MetricCard icon={AlertTriangle} label="Zerados" value={stock.itensZerados || 0} hint="sem saldo" tone={(stock.itensZerados||0)>0?"danger":"default"}/><MetricCard icon={CalendarDays} label="Validade" value={stock.lotesVencendo30Dias || 0} hint={`${stock.lotesVencidos || 0} vencidos · próximos 30 dias`} tone={(stock.lotesVencidos||0)>0?"danger":"default"}/></section>
      <section className="reports-main-grid"><article className="panel"><div className="panel__heading"><div className="report-panel-title"><i><Warehouse size={20}/></i><div><h2>Movimentos do período</h2></div></div></div><div className="report-panel-body"><Bars rows={(stock.movimentos || []).map((x)=>({...x,nome:movementLabels[x.tipo]||label(x.tipo)}))} labelKey="nome" valueKey="quantidade" formatter={(v)=>compactNumber(v)}/></div></article><article className="panel"><div className="panel__heading"><div className="report-panel-title"><i><AlertTriangle size={20}/></i><div><h2>Próximas validades</h2></div></div></div><div className="report-alert-list">{(stock.validade || []).slice(0,8).map((row)=><div key={row.id}><span className={`report-alert-dot ${row.situacao==="VENCIDO"?"is-danger":"is-warning"}`}/><div><strong>{row.produto}</strong><small>{row.empresa} · lote {row.lote}</small></div><b>{formatDate(String(row.validade).slice(0,10)+"T12:00:00")}</b></div>)}{!(stock.validade||[]).length?<div className="mini-empty">Nenhum lote vencido ou próximo da validade.</div>:null}</div></article></section>
      <section className="panel report-table-panel"><div className="panel__heading"><div className="report-panel-title"><i><PackageSearch size={20}/></i><div><h2>Itens com saldo baixo ou zerado</h2></div></div><button className="secondary-button" onClick={() => download("estoque")} disabled={Boolean(downloading)}><Download size={14}/>Exportar CSV</button></div><Table rows={stock.estoqueBaixo || []} columns={[{key:"produto",label:"Produto"},{key:"empresa",label:"Empresa"},{key:"quantidade",label:"Saldo",render:(r)=><strong>{compactNumber(r.quantidade)}</strong>},{key:"minimo",label:"Mínimo",render:(r)=>compactNumber(r.minimo)}]} empty="Nenhum item com saldo baixo ou zerado."/></section>
    </> : null}

    {ready && tab === "FINANCEIRO" ? <>
      <section className="report-metric-grid report-metric-grid--5"><MetricCard icon={TrendingUp} label="Recebimentos" value={formatCurrency(finance.recebimentos || 0)} hint="PDV, online e baixas líquidas" tone="success"/><MetricCard icon={TrendingDown} label="Pagamentos" value={formatCurrency(finance.pagamentos || 0)} hint="baixas líquidas de estornos"/><MetricCard icon={WalletCards} label="Saldo do período" value={formatCurrency(finance.resultado || 0)} hint="recebimentos − pagamentos" tone={Number(finance.resultado||0)<0?"danger":"success"}/><MetricCard icon={ReceiptText} label="A receber" value={formatCurrency(finance.receberAberto || 0)} hint={`saldo atual · ${formatCurrency(finance.receberVencido || 0)} vencido`} tone={Number(finance.receberVencido||0)>0?"warning":"default"}/><MetricCard icon={ClipboardList} label="A pagar" value={formatCurrency(finance.pagarAberto || 0)} hint={`saldo atual · ${formatCurrency(finance.pagarVencido || 0)} vencido`} tone={Number(finance.pagarVencido||0)>0?"warning":"default"}/></section>
      <section className="reports-main-grid"><article className="panel"><div className="panel__heading"><div className="report-panel-title"><i><WalletCards size={20}/></i><div><h2>Movimento por categoria</h2></div></div></div><div className="report-panel-body"><Bars rows={(finance.categorias || []).slice(0,12).map((x)=>({...x,nome:`${x.tipo==="RECEBER"?"Receita":"Despesa"} · ${x.categoria}`}))} labelKey="nome"/></div></article><article className="panel"><div className="panel__heading"><div className="report-panel-title"><i><CreditCard size={20}/></i><div><h2>Saldo por forma de pagamento</h2></div></div></div><div className="report-panel-body"><Bars rows={(finance.formas || []).map((x)=>({...x,nome:paymentLabels[x.forma]||x.forma}))} labelKey="nome"/></div></article></section>
      <section className="panel report-export-strip"><div><strong>Relatório financeiro</strong><span>Exporte a composição por categorias para análise externa ou contabilidade.</span></div><button className="primary-button" onClick={() => download("financeiro")} disabled={Boolean(downloading)}><Download size={14}/>Exportar CSV</button></section>
    </> : null}

    {ready && tab === "FISCAL" ? <>
      <section className="report-metric-grid report-metric-grid--5"><MetricCard icon={ReceiptText} label="Documentos" value={fiscal.documentos || 0} hint="criados no período"/><MetricCard icon={CheckCircle2} label="Autorizados não simulados" value={fiscal.autorizados || 0} hint={`${percent(fiscal.taxaAutorizacao)} de autorização`} tone="success"/><MetricCard icon={RefreshCw} label="Pendentes" value={fiscal.pendentes || 0} hint="aguardando processamento"/><MetricCard icon={AlertTriangle} label="Erros/Rejeitados" value={fiscal.erros || 0} hint="exigem revisão" tone={(fiscal.erros||0)>0?"danger":"default"}/><MetricCard icon={FileCheck2} label="Valor não simulado" value={formatCurrency(fiscal.valorAutorizado || 0)} hint={`${fiscal.simulados || 0} documento(s) simulado(s)`}/></section>
      <section className="reports-main-grid"><article className="panel"><div className="panel__heading"><div className="report-panel-title"><i><FileCheck2 size={20}/></i><div><h2>Status fiscal (inclui simulados)</h2></div></div></div><div className="report-panel-body"><Bars rows={(fiscal.porStatus || []).map((x)=>({...x,nome:label(x.status)}))} labelKey="nome" valueKey="quantidade" formatter={(v)=>`${v}`}/></div></article><article className="panel"><div className="panel__heading"><div className="report-panel-title"><i><ReceiptText size={20}/></i><div><h2>Documentos por tipo</h2></div></div></div><div className="report-panel-body"><Bars rows={(fiscal.porTipo || []).map((x)=>({...x,nome:fiscalTypeLabels[x.tipo]||x.tipo}))} labelKey="nome" valueKey="quantidade" formatter={(v)=>`${v}`}/></div></article></section>
      <section className="panel report-export-strip"><div><strong>Resumo fiscal</strong><span>Exporte a distribuição por status do período selecionado.</span></div><button className="primary-button" onClick={() => download("fiscal")} disabled={Boolean(downloading)}><Download size={14}/>Exportar CSV</button></section>
    </> : null}
  </div>;
}

