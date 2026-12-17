import StyledSelect from "../components/StyledSelect.jsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getSelectedCompanyId } from "../lib/storage.js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  History,
  PackagePlus,
  Plus,
  Search,
  Truck,
  Warehouse,
  XCircle,
  Package, Barcode, CalendarClock, Calculator, SlidersHorizontal, FileText, ArrowDownLeft, ArrowUpRight, SearchX, X, Trash2,
} from "lucide-react";
import api, { getApiErrorMessage } from "../lib/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { formatCurrency, formatDateTime, formatDocument } from "../lib/formatters.js";
import Modal from "../components/Modal.jsx";
import FormField from "../components/FormField.jsx";
import InlineNotice from "../components/InlineNotice.jsx";
import "../clients.css";
import "../stock-redesign.css";

const emptySupplier = { nomeFantasia: "", razaoSocial: "", cpfCnpj: "", telefone: "", whatsapp: "", email: "", cidade: "", estado: "", observacoes: "", ativo: true };
const emptyEntry = { fornecedorId: "", numeroDocumento: "", dataEntrada: "", observacao: "", itens: [] };
const newEntry = () => ({ ...emptyEntry, dataEntrada: new Intl.DateTimeFormat("sv-SE").format(new Date()) });
const emptyAdjustment = { itemCatalogoId: "", tipo: "AJUSTE_POSITIVO", quantidade: "1", loteId: "", observacao: "" };

function entryLine(product) {
  return {itemCatalogoId:product?.id||"",quantidade:"1",custoUnitario:String(product?.produto?.custoMedio??product?.custoReferencia??""),numeroLote:"",dataFabricacao:"",dataValidade:""};
}
function validateEntry(lines,products){
  for(const line of lines){
    const product=products.find(p=>p.id===line.itemCatalogoId);
    if(!product?.produto?.controlaEstoque)return "Selecione um produto que controla estoque.";
    if(!Number.isFinite(Number(line.quantidade))||Number(line.quantidade)<=0)return "Informe uma quantidade maior que zero.";
    if(line.custoUnitario===""||!Number.isFinite(Number(line.custoUnitario))||Number(line.custoUnitario)<0)return "Informe um custo unitário válido.";
    if((product.produto.controlaLote||product.produto.controlaValidade||line.dataValidade)&&!line.numeroLote.trim())return "Informe o lote do produto.";
    if(product.produto.controlaValidade&&!line.dataValidade)return "Informe a validade do produto.";
  }
  return "";
}
const movementLabels = {
  ENTRADA: "Entrada",
  VENDA: "Venda",
  CONSUMO_INTERNO: "Consumo interno",
  AJUSTE_POSITIVO: "Ajuste +",
  AJUSTE_NEGATIVO: "Ajuste -",
  PERDA: "Perda",
  DEVOLUCAO_CLIENTE: "Devolução cliente",
  DEVOLUCAO_FORNECEDOR: "Devolução fornecedor",
  CANCELAMENTO: "Cancelamento",
};

// Lot expiry is a calendar date stored at UTC midnight, not a local timestamp.
const lotDate = value => value ? String(value).slice(0,10).split("-").reverse().join("/") : "Sem validade";
function num(value) { const n = Number(value); return Number.isFinite(n) ? n : 0; }
function stockTone(product) {
  if (!product?.produto?.controlaEstoque) return ["Sem controle", "muted"];
  const q = num(product?.produto?.estoque?.quantidade);
  const min = num(product?.produto?.estoqueMinimo);
  if (q <= 0) return ["Sem estoque", "danger"];
  if (min > 0 && q <= min) return ["Estoque baixo", "warning"];
  return ["Normal", "success"];
}

function StockIdentity({icon:Icon,title,subtitle}) {return <div className="pv-stock-identity"><span className="pv-stock-identity-icon"><Icon size={19}/></span><div><strong>{title}</strong>{subtitle&&<small>{subtitle}</small>}</div></div>;}
function Status({tone,children}) {return <span className={`badge badge--${tone} pv-stock-status`}>{children}</span>;}
function StockEmpty({icon:Icon,title,description,action}) {return <div className="empty-state pv-stock-empty"><span><Icon size={28}/></span><strong>{title}</strong>{description&&<p>{description}</p>}{action}</div>;}
function StockSection({icon:Icon,title,tone="purple",action,children}) {return <section className={`pv-registration-section pv-registration-section--${tone} pv-stock-section`}><header><span className="pv-registration-icon"><Icon size={21}/></span><h3>{title}</h3>{action&&<div className="pv-stock-section-action">{action}</div>}</header>{children}</section>;}

export default function StockPage() {
  const {selectedCompany,selectedOrganization}=useAuth();
  return <StockWorkspace key={selectedOrganization?.id+":"+selectedCompany?.id}/>;
}
function StockWorkspace() {
  const { selectedCompany, hasPermission } = useAuth();
  const [params,setParams]=useSearchParams();
  const qc = useQueryClient();
  const [tab, setTab] = useState("ESTOQUE");
  const [search, setSearch] = useState("");
  const [stockFilter, setStockFilter] = useState("");
  const [lotsItemId, setLotsItemId] = useState(null);
  const [cancelEntryItem, setCancelEntryItem] = useState(null);
  const [supplierModal, setSupplierModal] = useState(false);
  const [supplierEditing, setSupplierEditing] = useState(null);
  const [supplierForm, setSupplierForm] = useState(emptySupplier);
  const [entryModal, setEntryModal] = useState(false);
  const [entryForm, setEntryForm] = useState(emptyEntry);
  const [adjustModal, setAdjustModal] = useState(false);
  const [adjustForm, setAdjustForm] = useState(emptyAdjustment);
  const [inventoryModal, setInventoryModal] = useState(false);
  const [inventoryForm, setInventoryForm] = useState({ descricao: "", observacao: "" });
  const [inventoryDetailId, setInventoryDetailId] = useState(null);
  const [countDrafts, setCountDrafts] = useState({});
  const countLock = useRef(false);
  const [error, setError] = useState("");
  const canManage = hasPermission("estoque.gerenciar");

  const invalidate = () => Promise.all([
    qc.invalidateQueries({ queryKey: ["stock-summary"] }),
    qc.invalidateQueries({ queryKey: ["stock-products"] }),
    qc.invalidateQueries({ queryKey: ["stock-entries"] }),
    qc.invalidateQueries({ queryKey: ["stock-movements"] }),
    qc.invalidateQueries({ queryKey: ["stock-inventories"] }),
    qc.invalidateQueries({ queryKey: ["catalog-items"] }),
  ]);

  const summaryQuery = useQuery({ queryKey: ["stock-summary", selectedCompany?.id], queryFn: async () => (await api.get("/estoque/resumo")).data.resumo });
  const productsQuery = useQuery({ queryKey: ["stock-products", selectedCompany?.id], queryFn: async () => (await api.get("/estoque/produtos")).data.dados || [] });
  const suppliersQuery = useQuery({ queryKey: ["stock-suppliers", selectedCompany?.id], queryFn: async () => (await api.get("/estoque/fornecedores")).data.dados || [] });
  const entriesQuery = useQuery({ queryKey: ["stock-entries", selectedCompany?.id], queryFn: async () => (await api.get("/estoque/entradas")).data.dados || [] });
  const movementsQuery = useQuery({ queryKey: ["stock-movements", selectedCompany?.id], queryFn: async () => (await api.get("/estoque/movimentacoes", { params: { limite: 150 } })).data.dados || [] });
  const inventoriesQuery = useQuery({ queryKey: ["stock-inventories", selectedCompany?.id], queryFn: async () => (await api.get("/estoque/inventarios")).data.dados || [] });
  const inventoryQuery = useQuery({ queryKey: ["stock-inventory", inventoryDetailId], enabled: Boolean(inventoryDetailId), queryFn: async () => (await api.get(`/estoque/inventarios/${inventoryDetailId}`)).data.inventario });

  const products = productsQuery.data || [];
  const summary = summaryQuery.data || {};
  const normalizedSearch = search.trim().toLocaleLowerCase("pt-BR");
  const visibleProducts = products.filter(item => (!normalizedSearch || [item.nome,item.codigoInterno,item.codigoBarras].some(v => String(v||"").toLocaleLowerCase("pt-BR").includes(normalizedSearch))) && (!stockFilter || stockTone(item)[1]===stockFilter));
  const lotItem = products.find(p=>p.id===lotsItemId);
  const activeQuery = {ESTOQUE:productsQuery,ENTRADAS:entriesQuery,FORNECEDORES:suppliersQuery,INVENTARIO:inventoriesQuery,MOVIMENTACOES:movementsQuery}[tab];
  // Catalogue shortcut is explicitly bound to the CNPJ and preselects one
  // product. No stock is changed until the user confirms the normal entry.
  const requestedItem=params.get("entradaProduto"),requestedCompany=params.get("empresa");
  useEffect(()=>{
    if(!requestedItem)return;
    if(requestedCompany!==selectedCompany?.id||!canManage){
      setError("O atalho de entrada pertence a outro CNPJ ou você não tem permissão.");
    }else if(productsQuery.isSuccess){
      const product=products.find(p=>p.id===requestedItem&&p.produto?.controlaEstoque);
      if(product){
        setEntryForm({...newEntry(),itens:[entryLine(product)]});
        setTab("ENTRADAS");setEntryModal(true);setError("");
      }else setError("O produto não está disponível para entrada neste CNPJ.");
    }else if(productsQuery.isError)setError("Não foi possível carregar o produto para a entrada.");
    else return;
    setParams(previous=>{const next=new URLSearchParams(previous);next.delete("entradaProduto");next.delete("empresa");return next;},{replace:true});
  },[requestedItem,requestedCompany,selectedCompany?.id,canManage,productsQuery.isSuccess,productsQuery.isError,products,setParams]);

  const supplierMutation = useMutation({
    mutationFn: async () => supplierEditing ? (await api.patch(`/estoque/fornecedores/${supplierEditing.id}`, supplierForm)).data : (await api.post("/estoque/fornecedores", supplierForm)).data,
    onSuccess: async () => { setSupplierModal(false); setSupplierEditing(null); setSupplierForm(emptySupplier); setError(""); await qc.invalidateQueries({ queryKey: ["stock-suppliers"] }); },
    onError: (e) => setError(getApiErrorMessage(e)),
  });

  const entryMutation = useMutation({
    retry:false,
    mutationFn: async () => {
      if(!canManage||getSelectedCompanyId()!==selectedCompany?.id)throw Error("O CNPJ ou a permissão mudou.");
      const problem=validateEntry(entryForm.itens,products);if(problem)throw Error(problem);
      return (await api.post("/estoque/entradas", { ...entryForm, fornecedorId: entryForm.fornecedorId || null })).data;
    },
    onSuccess: async () => { setEntryModal(false); setEntryForm(emptyEntry); setError(""); await invalidate(); },
    onError: (e) => setError(getApiErrorMessage(e)),
  });

  const adjustmentMutation = useMutation({
    mutationFn: async () => (await api.post("/estoque/ajustes", { ...adjustForm, loteId: adjustForm.loteId || null })).data,
    onSuccess: async () => { setAdjustModal(false); setAdjustForm(emptyAdjustment); setError(""); await invalidate(); },
    onError: (e) => setError(getApiErrorMessage(e)),
  });

  const inventoryCreate = useMutation({
    mutationFn: async () => (await api.post("/estoque/inventarios", inventoryForm)).data.inventario,
    onSuccess: async (inv) => { setInventoryModal(false); setInventoryForm({ descricao: "", observacao: "" }); setCountDrafts({}); setInventoryDetailId(inv.id); await qc.invalidateQueries({ queryKey: ["stock-inventories"] }); },
    onError: (e) => setError(getApiErrorMessage(e)),
  });

  const inventoryCount = useMutation({
    mutationFn: async ({ inventoryId, itemId, quantidadeContada }) => (await api.patch(`/estoque/inventarios/${inventoryId}/itens/${itemId}`, { quantidadeContada })).data,
    onSuccess: async (_,variables) => {
      setError("");
      await qc.invalidateQueries({ queryKey: ["stock-inventory", variables.inventoryId] });
      setCountDrafts(previous=>{const next={...previous};delete next[variables.itemId];return next;});
    },
    onError: (e) => setError(getApiErrorMessage(e)),
    onSettled: () => {countLock.current=false;},
  });

  function updateCount(item,value) {
    setCountDrafts(previous=>{const next={...previous};if(value===String(item.quantidadeContada??""))delete next[item.id];else next[item.id]=value;return next;});
  }
  function saveCount(item,value) {
    if(!canManage||countLock.current||inventoryFinish.isPending)return;
    if(value===""||value===String(item.quantidadeContada??"")){
      setCountDrafts(previous=>{const next={...previous};delete next[item.id];return next;});return;
    }
    const quantity=Number(value);
    if(!Number.isFinite(quantity)||quantity<0){setError("Informe uma quantidade contada válida.");return;}
    countLock.current=true;
    inventoryCount.mutate({inventoryId:inventoryDetailId,itemId:item.id,quantidadeContada:quantity});
  }
  const inventoryFinish = useMutation({
    mutationFn: async (id) => (await api.post(`/estoque/inventarios/${id}/concluir`)).data,
    onSuccess: async () => { setInventoryDetailId(null); setError(""); await invalidate(); },
    onError: (e) => setError(getApiErrorMessage(e)),
  });

  const cancelEntry = useMutation({
    mutationFn: async (id) => (await api.post(`/estoque/entradas/${id}/cancelar`, { motivo: "Entrada cancelada pelo usuário." })).data,
    onSuccess: async () => { setCancelEntryItem(null); setError(""); await invalidate(); },
    onError: (e) => setError(getApiErrorMessage(e)),
  });

  function openSupplier(supplier = null) {
    setSupplierEditing(supplier); setSupplierForm(supplier ? { ...emptySupplier, ...supplier, cpfCnpj: supplier.cpfCnpj || "", email: supplier.email || "" } : emptySupplier); setError(""); setSupplierModal(true);
  }
  function addEntryLine() {
    const first = products.find((p) => p.produto?.controlaEstoque && !entryForm.itens.some((i) => i.itemCatalogoId === p.id));
    setEntryForm((f) => ({ ...f, itens: [...f.itens, entryLine(first)] }));
  }
  function updateEntryLine(index, patch) { setEntryForm((f) => ({ ...f, itens: f.itens.map((i, n) => n === index ? { ...i, ...patch } : i) })); }
  function removeEntryLine(index) { setEntryForm((f) => ({ ...f, itens: f.itens.filter((_, n) => n !== index) })); }
  const entryTotal = useMemo(() => entryForm.itens.reduce((s, i) => s + num(i.quantidade) * num(i.custoUnitario), 0), [entryForm.itens]);
  const selectedAdjustmentProduct = products.find((p) => p.id === adjustForm.itemCatalogoId);

  const openEntry = () => {setError("");setEntryForm(newEntry());setEntryModal(true);};
  const openAdjustment = () => {setError("");setAdjustForm(emptyAdjustment);setAdjustModal(true);};
  const openInventory = () => {setError("");setInventoryForm({descricao:"",observacao:""});setInventoryModal(true);};
  const closeModal = setter => () => {setError("");setter(false);};
  const tabs = [
    ["ESTOQUE", "Estoque", Warehouse], ["ENTRADAS", "Entradas", PackagePlus], ["FORNECEDORES", "Fornecedores", Truck], ["INVENTARIO", "Inventário", ClipboardCheck], ["MOVIMENTACOES", "Movimentações", History],
  ];

  const options = products.filter(p=>p.produto?.controlaEstoque).map(p=><option key={p.id} value={p.id}>{p.nome}</option>);
  const modalVisible = entryModal||adjustModal||supplierModal||inventoryModal||inventoryDetailId||lotsItemId||cancelEntryItem;
  const pendingOrEmpty = (query, icon, title, description, action) => query.isLoading ? <div className="loading-state">Carregando...</div> : query.isError ? <StockEmpty icon={AlertTriangle} title="Não foi possível carregar os dados" description={getApiErrorMessage(query.error)} action={<button className="pv-stock-secondary" onClick={()=>query.refetch()}>Tentar novamente</button>}/> : <StockEmpty icon={icon} title={title} description={description} action={action}/>;
  const rowCount = tab==="ESTOQUE" ? visibleProducts.length : (activeQuery.data||[]).length;
  const metric = (label, value, description, Icon, tone) => <article className="pv-directory-metric" data-tone={tone}><span className="pv-metric-icon"><Icon size={22}/></span><div><small>{label}</small><strong>{summaryQuery.isSuccess?value:"—"}</strong><span className="pv-stock-metric-note">{description}</span></div></article>;
  const header = (Icon, title, description, action) => <div className="pv-directory-toolbar"><div className="pv-stock-panel-heading"><div><h2><Icon size={20}/>{title}</h2><p>{description}</p></div><div className="pv-stock-panel-actions">{action}<span className="pv-count-pill">{activeQuery.isSuccess?rowCount:"—"} registros</span></div></div>{tab==="ESTOQUE"&&<div className="pv-directory-search"><label className="search-box"><Search size={18}/><input aria-label="Buscar produto no estoque" placeholder="Buscar produto, SKU ou código de barras..." value={search} onChange={e=>setSearch(e.target.value)}/></label><label className="pv-directory-filter"><span><SlidersHorizontal size={14}/> Situação do saldo</span><StyledSelect aria-label="Filtrar situação do estoque" className="form-control" value={stockFilter} onChange={e=>setStockFilter(e.target.value)}><option value="">Todas</option><option value="success">Normal</option><option value="warning">Estoque baixo</option><option value="danger">Sem estoque</option><option value="muted">Sem controle</option></StyledSelect></label>{(search||stockFilter)&&<button className="pv-stock-secondary" type="button" onClick={()=>{setSearch("");setStockFilter("");}}><X size={15}/> Limpar filtros</button>}</div>}</div>;
  const primary = (label,onClick,Icon=Plus) => canManage&&<button type="button" className="pv-stock-primary" onClick={onClick}><Icon size={17}/>{label}</button>;
  const notice = error&&<InlineNotice tone="error">{error}</InlineNotice>;
  return (
    <div className="page-stack pv-stock-page">
      <section className="page-heading pv-client-hero"><div><span className="pv-client-hero-icon"><Warehouse size={27}/></span><h1>Estoque</h1><p>Controle de saldo, lotes, validade, entradas e inventário do CNPJ atual.</p></div>{canManage&&<div className="pv-stock-hero-actions"><button type="button" className="pv-stock-secondary" onClick={openAdjustment}><SlidersHorizontal size={17}/> Ajuste</button>{primary("Nova entrada",openEntry,PackagePlus)}</div>}</section>
      {!modalVisible&&notice}
      <section className="pv-directory-metrics pv-stock-metrics" aria-label="Indicadores de estoque">
        {metric("Produtos controlados",summary.produtos??0,"No CNPJ atual",Boxes,"blue")}
        {metric("Estoque baixo",summary.estoqueBaixo??0,summaryQuery.isSuccess?`${summary.semEstoque??0} sem estoque`:"Saldo mínimo",AlertTriangle,"amber")}
        {metric("Lotes a vencer",summary.lotesVencendo??0,summaryQuery.isSuccess?`${summary.lotesVencidos??0} vencidos · próximos 30 dias`:"Próximos 30 dias",CalendarClock,"purple")}
        {metric("Valor em estoque",formatCurrency(summary.valorEstoque??0),"Pelo custo médio",Calculator,"teal")}
      </section>
      {summaryQuery.isError&&<InlineNotice tone="error">Não foi possível consultar os indicadores. <button className="pv-stock-secondary" onClick={()=>summaryQuery.refetch()}>Tentar novamente</button></InlineNotice>}
      <nav className="pv-stock-tabs" aria-label="Áreas de estoque">{tabs.map(([value,label,Icon])=><button type="button" key={value} className={tab===value?"is-active":""} aria-pressed={tab===value} onClick={()=>setTab(value)}><Icon size={18}/>{label}</button>)}</nav>

      {tab==="ESTOQUE"&&<section className="panel table-panel pv-directory-table">
        {header(Warehouse,"Produtos em estoque","Consulte saldos, custos e lotes por produto.")}
        {productsQuery.isSuccess&&visibleProducts.length?<div className="table-scroll"><table className="pv-stock-table"><thead><tr><th>Produto</th><th>Categoria</th><th>Saldo</th><th>Mínimo</th><th>Custo médio</th><th>Lotes</th><th>Status</th></tr></thead><tbody>{visibleProducts.map(item=>{const [label,tone]=stockTone(item);const lots=item.produto?.lotes||[];return <tr key={item.id}><td><StockIdentity icon={Package} title={item.nome} subtitle={<><Barcode size={13}/>{item.codigoInterno||item.codigoBarras||"Sem código"}</>}/></td><td>{item.categoria?.nome?<span className="pv-stock-chip">{item.categoria.nome}</span>:"—"}</td><td><strong className={`pv-stock-balance pv-stock-balance--${tone}`}>{num(item.produto?.estoque?.quantidade).toLocaleString("pt-BR")}</strong><small className="pv-stock-unit">{item.produto?.unidade}</small></td><td>{num(item.produto?.estoqueMinimo).toLocaleString("pt-BR")}</td><td className="pv-stock-money">{formatCurrency(item.produto?.custoMedio||0)}</td><td>{lots.length?<button type="button" className="pv-stock-lot-link" aria-label={`Consultar lotes de ${item.nome}`} onClick={()=>setLotsItemId(item.id)}><CalendarClock size={15}/>{lots.length}</button>:"—"}</td><td><Status tone={tone}>{label}</Status></td></tr>})}</tbody></table></div>:pendingOrEmpty(productsQuery,search||stockFilter?SearchX:Boxes,"Nenhum produto encontrado",search||stockFilter?"Altere os filtros para localizar outros produtos.":"Os produtos cadastrados neste CNPJ aparecerão aqui.",(search||stockFilter)&&<button className="pv-stock-secondary" onClick={()=>{setSearch("");setStockFilter("");}}>Limpar filtros</button>)}
      </section>}

      {tab==="ENTRADAS"&&<section className="panel table-panel pv-directory-table">{header(PackagePlus,"Entradas de mercadoria","Histórico de compras e reposições registradas.",primary("Registrar entrada",openEntry))}
        {entriesQuery.isSuccess&&rowCount?<div className="table-scroll"><table className="pv-stock-table"><thead><tr><th>Data</th><th>Documento</th><th>Fornecedor</th><th>Itens</th><th>Total</th><th>Status</th><th>Ações</th></tr></thead><tbody>{entriesQuery.data.map(e=><tr key={e.id}><td>{formatDateTime(e.dataEntrada)}</td><td>{e.numeroDocumento||"—"}</td><td><StockIdentity icon={Truck} title={e.fornecedor?.nomeFantasia||"Sem fornecedor"}/></td><td>{e.itens?.length||0}</td><td className="pv-stock-money">{formatCurrency(e.valorTotal)}</td><td><Status tone={e.status==="CONCLUIDA"?"success":"muted"}>{e.status==="CONCLUIDA"?"Concluída":e.status==="CANCELADA"?"Cancelada":e.status}</Status></td><td>{canManage&&e.status==="CONCLUIDA"&&<button type="button" className="pv-stock-action pv-stock-danger-action" title="Cancelar entrada" aria-label="Cancelar entrada" onClick={()=>{setError("");setCancelEntryItem(e);}}><XCircle size={17}/></button>}</td></tr>)}</tbody></table></div>:pendingOrEmpty(entriesQuery,PackagePlus,"Nenhuma entrada registrada","Registre a primeira compra ou reposição.",primary("Registrar entrada",openEntry))}
      </section>}

      {tab==="FORNECEDORES"&&<section className="panel table-panel pv-directory-table">{header(Truck,"Fornecedores","Cadastro compartilhado pela organização e vínculo com este CNPJ.",primary("Novo fornecedor",()=>openSupplier()))}
        {suppliersQuery.isSuccess&&rowCount?<div className="table-scroll"><table className="pv-stock-table"><thead><tr><th>Nome</th><th>Documento</th><th>Contato</th><th>Cidade</th><th>Status</th><th>Ações</th></tr></thead><tbody>{suppliersQuery.data.map(f=><tr key={f.id}><td><StockIdentity icon={Truck} title={f.nomeFantasia} subtitle={f.razaoSocial}/></td><td>{formatDocument(f.cpfCnpj)}</td><td>{f.whatsapp||f.telefone||f.email||"—"}</td><td>{[f.cidade,f.estado].filter(Boolean).join(" / ")||"—"}</td><td><Status tone={f.ativo?"success":"muted"}>{f.ativo?"Ativo":"Inativo"}</Status></td><td>{canManage&&<button type="button" className="pv-stock-action" aria-label={`Editar fornecedor ${f.nomeFantasia}`} title="Editar fornecedor" onClick={()=>openSupplier(f)}><Eye size={17}/></button>}</td></tr>)}</tbody></table></div>:pendingOrEmpty(suppliersQuery,Truck,"Nenhum fornecedor cadastrado","Cadastre um fornecedor para vincular às entradas.",primary("Novo fornecedor",()=>openSupplier()))}
      </section>}

      {tab==="INVENTARIO"&&<section className="panel table-panel pv-directory-table">{header(ClipboardCheck,"Inventários","Contagem física e ajuste automático das diferenças.",primary("Novo inventário",openInventory))}
        {inventoriesQuery.isSuccess&&rowCount?<div className="table-scroll"><table className="pv-stock-table"><thead><tr><th>Início</th><th>Descrição</th><th>Responsável</th><th>Itens</th><th>Status</th><th>Ações</th></tr></thead><tbody>{inventoriesQuery.data.map(i=><tr key={i.id}><td>{formatDateTime(i.iniciadoEm)}</td><td><StockIdentity icon={ClipboardCheck} title={i.descricao||"Inventário geral"}/></td><td>{i.usuario?.nome||"—"}</td><td>{i._count?.itens||0}</td><td><Status tone={i.status==="ABERTO"?"warning":i.status==="CONCLUIDO"?"success":"muted"}>{i.status==="ABERTO"?"Aberto":i.status==="CONCLUIDO"?"Concluído":i.status}</Status></td><td><button type="button" className="pv-stock-action" aria-label={`Consultar inventário ${i.descricao||"geral"}`} onClick={()=>{setError("");setCountDrafts({});setInventoryDetailId(i.id);}}><Eye size={17}/></button></td></tr>)}</tbody></table></div>:pendingOrEmpty(inventoriesQuery,ClipboardCheck,"Nenhum inventário registrado","Inicie uma contagem física para conferir o estoque.",primary("Novo inventário",openInventory))}
      </section>}

      {tab==="MOVIMENTACOES"&&<section className="panel table-panel pv-directory-table">{header(History,"Movimentações","Histórico de entradas, vendas, ajustes, perdas e cancelamentos.")}
        {movementsQuery.isSuccess&&rowCount?<div className="table-scroll"><table className="pv-stock-table pv-stock-movements"><thead><tr><th>Data</th><th>Produto</th><th>Tipo</th><th>Qtd.</th><th>Saldo anterior</th><th>Saldo posterior</th><th>Lote</th><th>Usuário</th></tr></thead><tbody>{movementsQuery.data.map(m=>{const delta=num(m.saldoPosterior)-num(m.saldoAnterior);return <tr key={m.id}><td>{formatDateTime(m.createdAt)}</td><td><StockIdentity icon={Package} title={m.produto?.item?.nome||"—"}/></td><td><Status tone={delta>0?"success":delta<0?"danger":"muted"}>{delta>0?<ArrowDownLeft size={14}/>:delta<0?<ArrowUpRight size={14}/>:null}{movementLabels[m.tipo]||m.tipo}</Status></td><td>{num(m.quantidade).toLocaleString("pt-BR")}</td><td>{num(m.saldoAnterior).toLocaleString("pt-BR")}</td><td><strong className="pv-stock-money">{num(m.saldoPosterior).toLocaleString("pt-BR")}</strong></td><td>{m.lote?.numeroLote||"—"}</td><td>{m.usuario?.nome||"Sistema"}</td></tr>})}</tbody></table></div>:pendingOrEmpty(movementsQuery,History,"Nenhuma movimentação registrada","As entradas, vendas e ajustes serão exibidos aqui.")}
      </section>}

      <Modal open={supplierModal} onClose={supplierMutation.isPending?()=>{}:closeModal(setSupplierModal)} title={supplierEditing?"Editar fornecedor":"Novo fornecedor"} subtitle="Dados do fornecedor da organização." drawer icon={Truck} footer={<><button className="pv-stock-secondary" disabled={supplierMutation.isPending} onClick={closeModal(setSupplierModal)}>Cancelar</button><button className="pv-stock-primary" disabled={supplierMutation.isPending} onClick={()=>supplierMutation.mutate()}>{supplierMutation.isPending?"Salvando...":"Salvar"}</button></>}>
        <div className="pv-stock-form">{notice}<StockSection icon={Truck} title="Identificação" tone="blue"><div className="form-grid form-grid--2"><FormField label="Nome fantasia"><input className="form-control" value={supplierForm.nomeFantasia} onChange={e=>setSupplierForm({...supplierForm,nomeFantasia:e.target.value})}/></FormField><FormField label="Razão social"><input className="form-control" value={supplierForm.razaoSocial||""} onChange={e=>setSupplierForm({...supplierForm,razaoSocial:e.target.value})}/></FormField><FormField label="CPF/CNPJ" className="form-field--wide"><input className="form-control" value={supplierForm.cpfCnpj||""} onChange={e=>setSupplierForm({...supplierForm,cpfCnpj:e.target.value})}/></FormField></div></StockSection><StockSection icon={FileText} title="Contato e localização" tone="teal"><div className="form-grid form-grid--2"><FormField label="WhatsApp"><input className="form-control" value={supplierForm.whatsapp||""} onChange={e=>setSupplierForm({...supplierForm,whatsapp:e.target.value})}/></FormField><FormField label="E-mail"><input className="form-control" value={supplierForm.email||""} onChange={e=>setSupplierForm({...supplierForm,email:e.target.value})}/></FormField><FormField label="Cidade"><input className="form-control" value={supplierForm.cidade||""} onChange={e=>setSupplierForm({...supplierForm,cidade:e.target.value})}/></FormField></div></StockSection></div>
      </Modal>

      <Modal open={entryModal} onClose={entryMutation.isPending?()=>{}:closeModal(setEntryModal)} title="Registrar entrada de mercadoria" subtitle="Atualiza saldo, lote, validade e custo médio dos produtos." size="lg" icon={PackagePlus} footer={<><button className="pv-stock-secondary" disabled={entryMutation.isPending} onClick={closeModal(setEntryModal)}>Cancelar</button><button className="pv-stock-primary" disabled={entryMutation.isPending||!entryForm.itens.length} onClick={()=>entryMutation.mutate()}>{entryMutation.isPending?"Registrando...":`Registrar ${formatCurrency(entryTotal)}`}</button></>}>
        <div className="pv-stock-form pv-stock-entry-form">{notice}<StockSection icon={FileText} title="Dados da entrada" tone="blue"><div className="form-grid form-grid--3"><FormField label="Fornecedor"><StyledSelect className="form-control" aria-label="Fornecedor" value={entryForm.fornecedorId} onChange={e=>setEntryForm({...entryForm,fornecedorId:e.target.value})}><option value="">Sem fornecedor</option>{(suppliersQuery.data||[]).filter(f=>f.ativo).map(f=><option key={f.id} value={f.id}>{f.nomeFantasia}</option>)}</StyledSelect></FormField><FormField label="Documento / NF"><input className="form-control" value={entryForm.numeroDocumento} onChange={e=>setEntryForm({...entryForm,numeroDocumento:e.target.value})}/></FormField><FormField label="Data"><input className="form-control" type="date" value={entryForm.dataEntrada} onChange={e=>setEntryForm({...entryForm,dataEntrada:e.target.value})}/></FormField></div></StockSection>
        <StockSection icon={Package} title="Itens da entrada" tone="purple" action={<button className="pv-stock-secondary" type="button" disabled={entryMutation.isPending||productsQuery.isLoading||productsQuery.isError} onClick={addEntryLine}><Plus size={16}/> Adicionar item</button>}>
          {!entryForm.itens.length?<StockEmpty icon={Boxes} title="Nenhum item adicionado" description="Adicione os produtos recebidos para registrar a entrada."/>:<div className="pv-stock-entry-lines">{entryForm.itens.map((line,index)=>{const product=products.find(p=>p.id===line.itemCatalogoId);return <article className="stock-entry-line pv-stock-entry-line" key={index}><div className="pv-stock-entry-line-head"><strong>Item {index+1}</strong><button className="pv-stock-action pv-stock-danger-action" type="button" aria-label={`Remover item ${index+1}`} onClick={()=>removeEntryLine(index)} disabled={entryMutation.isPending}><Trash2 size={16}/></button></div><div className="pv-stock-entry-fields"><FormField label="Produto *" className="pv-stock-entry-product"><StyledSelect className="form-control" aria-label={`Produto do item ${index+1}`} value={line.itemCatalogoId} onChange={e=>updateEntryLine(index,entryLine(products.find(p=>p.id===e.target.value)))}><option value="">Selecione um produto</option>{options}</StyledSelect></FormField><FormField label="Quantidade *"><input className="form-control" type="number" step="0.001" min="0.001" value={line.quantidade} onChange={e=>updateEntryLine(index,{quantidade:e.target.value})}/></FormField><FormField label="Custo unitário (R$) *"><input className="form-control" type="number" step="0.01" min="0" value={line.custoUnitario} onChange={e=>updateEntryLine(index,{custoUnitario:e.target.value})}/></FormField><FormField label={product?.produto?.controlaLote||product?.produto?.controlaValidade?"Lote *":"Lote"}><input className="form-control" placeholder="Nº do lote" aria-label="Número do lote" value={line.numeroLote} onChange={e=>updateEntryLine(index,{numeroLote:e.target.value})}/></FormField><FormField label={product?.produto?.controlaValidade?"Validade *":"Validade"}><input className="form-control" type="date" aria-label="Validade do lote" value={line.dataValidade} onChange={e=>updateEntryLine(index,{dataValidade:e.target.value})}/></FormField><div className="pv-stock-item-total"><small>Subtotal</small><strong>{formatCurrency(num(line.quantidade)*num(line.custoUnitario))}</strong></div></div></article>})}</div>}
        </StockSection><div className="pv-stock-entry-total"><div><Calculator size={20}/><span>{entryForm.itens.length} {entryForm.itens.length===1?"item":"itens"}</span></div><div><small>Total da entrada</small><strong>{formatCurrency(entryTotal)}</strong></div></div></div>
      </Modal>

      <Modal open={adjustModal} onClose={adjustmentMutation.isPending?()=>{}:closeModal(setAdjustModal)} title="Ajuste de estoque" subtitle="Perdas, consumo interno, devoluções ou correções manuais." drawer icon={SlidersHorizontal} footer={<><button className="pv-stock-secondary" disabled={adjustmentMutation.isPending} onClick={closeModal(setAdjustModal)}>Cancelar</button><button className="pv-stock-primary" disabled={adjustmentMutation.isPending} onClick={()=>adjustmentMutation.mutate()}>{adjustmentMutation.isPending?"Registrando...":"Registrar ajuste"}</button></>}>
        <div className="pv-stock-form">{notice}<StockSection icon={Package} title="Produto e quantidade" tone="blue"><div className="form-grid"><FormField label="Produto"><StyledSelect className="form-control" aria-label="Produto" value={adjustForm.itemCatalogoId} onChange={e=>setAdjustForm({...adjustForm,itemCatalogoId:e.target.value,loteId:""})}><option value="">Selecione...</option>{options}</StyledSelect></FormField>{selectedAdjustmentProduct&&<div className="pv-stock-current"><span>Saldo atual</span><strong>{num(selectedAdjustmentProduct.produto?.estoque?.quantidade).toLocaleString("pt-BR")} {selectedAdjustmentProduct.produto?.unidade}</strong></div>}<div className="form-grid form-grid--2"><FormField label="Tipo"><StyledSelect className="form-control" aria-label="Tipo" value={adjustForm.tipo} onChange={e=>setAdjustForm({...adjustForm,tipo:e.target.value})}><option value="AJUSTE_POSITIVO">Ajuste positivo</option><option value="AJUSTE_NEGATIVO">Ajuste negativo</option><option value="PERDA">Perda</option><option value="CONSUMO_INTERNO">Consumo interno</option><option value="DEVOLUCAO_CLIENTE">Devolução cliente</option><option value="DEVOLUCAO_FORNECEDOR">Devolução fornecedor</option></StyledSelect></FormField><FormField label="Quantidade"><input className="form-control" type="number" min="0.001" step="0.001" value={adjustForm.quantidade} onChange={e=>setAdjustForm({...adjustForm,quantidade:e.target.value})}/></FormField></div>{selectedAdjustmentProduct?.produto?.controlaLote&&<FormField label="Lote"><StyledSelect className="form-control" aria-label="Lote" value={adjustForm.loteId} onChange={e=>setAdjustForm({...adjustForm,loteId:e.target.value})}><option value="">Selecione...</option>{(selectedAdjustmentProduct.produto.lotes||[]).map(l=><option key={l.id} value={l.id}>{l.numeroLote} · {num(l.quantidadeAtual)} · val. {lotDate(l.dataValidade)}</option>)}</StyledSelect></FormField>}</div></StockSection><StockSection icon={FileText} title="Motivo do ajuste" tone="slate"><FormField label="Motivo"><textarea className="form-control form-control--textarea" rows="3" value={adjustForm.observacao} onChange={e=>setAdjustForm({...adjustForm,observacao:e.target.value})}/></FormField></StockSection></div>
      </Modal>

      <Modal open={inventoryModal} onClose={inventoryCreate.isPending?()=>{}:closeModal(setInventoryModal)} title="Novo inventário" subtitle="O PointVet captura o saldo atual para iniciar a contagem física." drawer icon={ClipboardCheck} footer={<><button className="pv-stock-secondary" disabled={inventoryCreate.isPending} onClick={closeModal(setInventoryModal)}>Cancelar</button><button className="pv-stock-primary" disabled={inventoryCreate.isPending} onClick={()=>inventoryCreate.mutate()}>{inventoryCreate.isPending?"Iniciando...":"Iniciar inventário"}</button></>}>
        <div className="pv-stock-form">{notice}<StockSection icon={ClipboardCheck} title="Identificação" tone="purple"><FormField label="Descrição"><input className="form-control" placeholder="Ex.: Inventário mensal" value={inventoryForm.descricao} onChange={e=>setInventoryForm({...inventoryForm,descricao:e.target.value})}/></FormField></StockSection></div>
      </Modal>

      <Modal open={Boolean(inventoryDetailId)} onClose={()=>{if(!inventoryFinish.isPending&&!inventoryCount.isPending){setInventoryDetailId(null);setCountDrafts({});setError("");}}} title={inventoryQuery.data?.descricao||"Inventário de estoque"} subtitle={inventoryQuery.data?`Iniciado em ${formatDateTime(inventoryQuery.data.iniciadoEm)}`:"Contagem física"} size="lg" icon={ClipboardCheck} footer={inventoryQuery.data?.status==="ABERTO"&&canManage?<><button className="pv-stock-secondary" disabled={inventoryCount.isPending||inventoryFinish.isPending} onClick={()=>{setInventoryDetailId(null);setCountDrafts({});setError("");}}>Fechar</button><button className="pv-stock-primary" disabled={inventoryFinish.isPending||inventoryCount.isPending||Object.keys(countDrafts).length>0} onClick={()=>{if(!countLock.current&&Object.keys(countDrafts).length===0)inventoryFinish.mutate(inventoryDetailId);}}><CheckCircle2 size={17}/> Concluir inventário</button></>:<button className="pv-stock-secondary" onClick={()=>{setInventoryDetailId(null);setCountDrafts({});setError("");}}>Fechar</button>}>
        <div className="pv-stock-form">{notice}<StockSection icon={ClipboardCheck} title="Contagem de produtos" tone="purple">{Object.keys(countDrafts).length>0&&<InlineNotice tone="info">Salve as quantidades alteradas antes de concluir.</InlineNotice>}{inventoryQuery.isSuccess?<div className="table-scroll"><table className="pv-stock-table pv-stock-inventory-table"><thead><tr><th>Produto / lote</th><th>Sistema</th><th>Contado</th><th>Diferença</th></tr></thead><tbody>{(inventoryQuery.data?.itens||[]).map(i=><tr key={i.id}><td><StockIdentity icon={Package} title={i.produto?.item?.nome||"—"} subtitle={i.lote?`Lote ${i.lote.numeroLote} · Val. ${lotDate(i.lote.dataValidade)}`:"Sem lote"}/></td><td>{num(i.saldoSistema).toLocaleString("pt-BR")}</td><td>{inventoryQuery.data.status==="ABERTO"&&canManage?<div className="pv-stock-count-field"><input className="form-control inventory-count-input" aria-label={`Quantidade contada de ${i.produto?.item?.nome||"produto"}`} type="number" min="0" step="0.001" disabled={inventoryCount.isPending||inventoryFinish.isPending} value={countDrafts[i.id]??i.quantidadeContada??""} onChange={e=>updateCount(i,e.target.value)} onBlur={e=>saveCount(i,e.target.value)}/><button type="button" className="pv-stock-action" aria-label={`Salvar contagem de ${i.produto?.item?.nome||"produto"}`} title="Salvar contagem" disabled={inventoryCount.isPending||inventoryFinish.isPending||!Object.hasOwn(countDrafts,i.id)||countDrafts[i.id]===""} onMouseDown={e=>e.preventDefault()} onClick={()=>saveCount(i,countDrafts[i.id]??"")}><CheckCircle2 size={17}/></button></div>:(i.quantidadeContada??"—")}</td><td><strong className={num(i.diferenca)<0?"pv-stock-balance--danger":num(i.diferenca)>0?"pv-stock-balance--success":""}>{i.diferenca===null?"—":num(i.diferenca).toLocaleString("pt-BR")}</strong></td></tr>)}</tbody></table>{!inventoryQuery.data?.itens?.length&&<StockEmpty icon={Package} title="Nenhum item para contar"/>}</div>:pendingOrEmpty(inventoryQuery,ClipboardCheck,"Inventário indisponível")}</StockSection></div>
      </Modal>

      <Modal open={Boolean(lotItem)} onClose={()=>setLotsItemId(null)} title="Lotes e validade" subtitle={lotItem?.nome} drawer icon={CalendarClock} footer={<button className="pv-stock-secondary" onClick={()=>setLotsItemId(null)}>Fechar</button>}>
        <div className="pv-stock-form"><StockSection icon={CalendarClock} title="Lotes com saldo" tone="blue">{(lotItem?.produto?.lotes||[]).map(l=><article className="pv-stock-lot-card" key={l.id}><div><strong>{l.numeroLote}</strong><small>Validade: {lotDate(l.dataValidade)}</small></div><div><small>Saldo atual</small><strong>{num(l.quantidadeAtual).toLocaleString("pt-BR")}</strong></div></article>)}</StockSection></div>
      </Modal>

      <Modal open={Boolean(cancelEntryItem)} onClose={()=>{if(!cancelEntry.isPending){setCancelEntryItem(null);setError("");}}} title="Cancelar entrada" subtitle="Confirme antes de reverter as quantidades do estoque." icon={AlertTriangle} footer={<><button className="pv-stock-secondary" disabled={cancelEntry.isPending} onClick={()=>{setCancelEntryItem(null);setError("");}}>Voltar</button><button className="pv-stock-primary pv-stock-danger" disabled={cancelEntry.isPending} onClick={()=>cancelEntry.mutate(cancelEntryItem.id)}>{cancelEntry.isPending?"Cancelando...":"Confirmar cancelamento"}</button></>}>
        <div className="pv-stock-form">{notice}<div className="pv-stock-cancel-summary"><strong>{cancelEntryItem?.fornecedor?.nomeFantasia||"Sem fornecedor"}</strong><span>{formatDateTime(cancelEntryItem?.dataEntrada)} · {formatCurrency(cancelEntryItem?.valorTotal)}</span><p>O saldo será revertido pelo fluxo de cancelamento de entrada existente. Esta ação será registrada nas movimentações.</p></div></div>
      </Modal>
    </div>
  );
}
