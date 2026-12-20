import {useDeferredValue,useEffect,useMemo,useRef,useState} from "react";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {useNavigate} from "react-router-dom";
import {Boxes,Edit3,Package,Plus,Search,Stethoscope,Scissors,PawPrint,PackagePlus,TrendingUp,CheckCircle2,Tag,SlidersHorizontal,Calculator,Warehouse,CalendarClock,Clock,History,Power,Barcode,ChevronLeft,ChevronRight,X,FlaskConical,Trash2,LockKeyhole} from "lucide-react";
import api,{getApiErrorMessage} from "../lib/api.js";
import {useAuth} from "../context/AuthContext.jsx";
import {getSelectedCompanyId} from "../lib/storage.js";
import Modal from "../components/Modal.jsx";
import FormField from "../components/FormField.jsx";
import InlineNotice from "../components/InlineNotice.jsx";
import StyledSelect from "../components/StyledSelect.jsx";
import {formatCurrency,formatDateTime,formatPercent} from "../lib/formatters.js";
import {unitOptions,n,calculateFromPrice,calculateFromMarkup,normalizeItem,catalogPayload,catalogSummary,isInternalSupply} from "../lib/catalogRegistration.js";
import "../clients.css";
import "../catalog-redesign.css";

const PAGE_SIZE=20;
const typeName=type=>type==="PRODUTO"?"produto":"serviço";
// Company type is authoritative; category/name also distinguishes grooming services
// offered by a mixed/other company without changing any service payload.
const serviceTone=(companyType,item={})=>{
 const words=(item.categoria?.nome+" "+item.nome).normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase();
 if(companyType==="BANHO_TOSA"||/\b(banho|tosa|estetica|grooming|hidrata)/.test(words))return "grooming";
 if(companyType==="LOJA_CONSULTORIO"||/\b(consulta|vacina|exame|clinica|cirurgia|atestado|internamento)/.test(words))return "clinical";
 return "other";
};
const serviceIcon=tone=>tone==="grooming"?Scissors:tone==="clinical"?Stethoscope:PawPrint;
const lotDate=value=>value?String(value).slice(0,10).split("-").reverse().join("/"):"Sem validade";
const categoryName=c=>c.pai?`${c.pai.nome} › ${c.nome}`:c.nome;
async function loadItems({type,search,active,signal}){
 const {data}=await api.get("/catalogo/itens",{signal,params:{tipo:type,busca:search||undefined,ativo:active==="TODOS"?undefined:active==="ATIVOS"}});
 return data.dados||[];
}
async function loadCategories(type,signal){
 const {data}=await api.get("/catalogo/categorias",{signal,params:{tipo:type}});
 return data.dados||[];
}
function IconForServices({companyType}){const I=serviceIcon(serviceTone(companyType));return <I size={20}/>;}
function QuickLookup({label,children,onAdd,disabled,hint}){
 return <div className="form-field"><span className="form-field__label">{label}</span><div className="pv-catalog-lookup">{children}<button type="button" disabled={disabled} className="pv-catalog-add-lookup" aria-label={"Nova "+label.toLowerCase()} title={"Nova "+label.toLowerCase()} onClick={onAdd}><Plus size={19}/></button></div>{hint&&<small className="form-field__hint">{hint}</small>}</div>;
}
function Metric({icon:Icon,label,value,description,tone}){
 return <article className="pv-directory-metric" data-tone={tone}><span className="pv-metric-icon"><Icon size={22}/></span><div><small>{label}</small><strong>{value}</strong><span className="pv-catalog-metric-note">{description}</span></div></article>;
}
function Section({icon:Icon,tone,title,description,children}){
 return <section className={`pv-registration-section pv-registration-section--${tone} pv-catalog-section`}><header><span className="pv-registration-icon"><Icon size={21}/></span><div><h3>{title}</h3><p>{description}</p></div></header>{children}</section>;
}
function CheckCard({label,description,checked,onChange,icon:Icon,disabled,tone}){
 return <label className="check-card pv-catalog-check" data-checked={checked} data-tone={tone}><input type="checkbox" checked={checked} disabled={disabled} onChange={e=>onChange(e.target.checked)}/><span className="pv-catalog-check-text"><strong>{label}</strong><small>{description}</small></span>{Icon&&<Icon size={18} aria-hidden="true" className="pv-catalog-check-icon"/>}</label>;
}
function Ratio({value}){
 const negative=value!=null&&Number(value)<0;
 return <span className={`pv-catalog-ratio ${negative?"is-negative":value!=null&&Number(value)>0?"is-positive":""}`}>{formatPercent(value)}</span>;
}
export default function CatalogPage(){
 const {selectedCompany,selectedOrganization}=useAuth();
 // Remount the catalogue on a CNPJ or organization change, clearing any old draft.
 return <CatalogWorkspace key={`${selectedOrganization?.id}:${selectedCompany?.id}`}/>;
}
function CatalogWorkspace(){
 const {hasPermission,selectedCompany,selectedOrganization}=useAuth(),qc=useQueryClient(),navigate=useNavigate();
 const companyId=selectedCompany?.id,orgId=selectedOrganization?.id,canManage=hasPermission("catalogo.gerenciar");
 const canViewStock=hasPermission("estoque.visualizar")&&selectedOrganization?.modulos?.includes("ESTOQUE"),canEnterStock=canViewStock&&hasPermission("estoque.gerenciar");
 const [type,setType]=useState("PRODUTO"),[statusFilter,setStatusFilter]=useState("ATIVOS"),[categoryFilter,setCategoryFilter]=useState(""),[usageFilter,setUsageFilter]=useState(""),[search,setSearch]=useState(""),[page,setPage]=useState(1);
 const deferredSearch=useDeferredValue(search);
 const [modalOpen,setModalOpen]=useState(false),[editing,setEditing]=useState(null),[form,setForm]=useState(()=>normalizeItem(null)),[pricingBasis,setPricingBasis]=useState("price"),[formError,setFormError]=useState(""),[pageError,setPageError]=useState(""),[opening,setOpening]=useState(false);
 const [lookup,setLookup]=useState(null),[lookupName,setLookupName]=useState(""),[lookupError,setLookupError]=useState(""),[draftBrands,setDraftBrands]=useState([]);
 const formRef=useRef(null),editRequest=useRef(0),lock=useRef(false),lookupLock=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;editRequest.current++;};},[]);
 const itemsQuery=useQuery({queryKey:["catalog-items",companyId,type,deferredSearch,statusFilter,orgId],enabled:Boolean(companyId),queryFn:({signal})=>loadItems({type,search:deferredSearch,active:statusFilter,signal})});
 const categoriesQuery=useQuery({queryKey:["categories",orgId,companyId,type],enabled:Boolean(companyId),queryFn:({signal})=>loadCategories(type,signal)});
 const categories=categoriesQuery.data||[];
 const brandsQuery=useQuery({queryKey:["catalog-brands",orgId,companyId],enabled:Boolean(companyId&&type==="PRODUTO"),queryFn:async({signal})=>(await api.get("/catalogo/marcas",{signal})).data.dados||[]});
 const brands=[...new Set([...(brandsQuery.data||[]),...draftBrands,form.produto.marca].filter(Boolean))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
 const stockQuery=useQuery({queryKey:["stock-products",companyId,"catalog-detail",editing?.id],enabled:Boolean(modalOpen&&editing?.tipo==="PRODUTO"&&canViewStock),queryFn:async({signal})=>(await api.get("/estoque/produtos",{signal,params:{itemCatalogoId:editing.id}})).data.dados?.find(item=>item.id===editing.id)?.produto||null});
 const lots=stockQuery.data?.lotes||[];
 const suppliesQuery=useQuery({queryKey:["catalog-supplies",orgId,companyId],enabled:Boolean(companyId&&modalOpen&&form.tipo==="SERVICO"),queryFn:({signal})=>loadItems({type:"PRODUTO",search:"",active:"ATIVOS",signal})});
 const supplyProducts=(suppliesQuery.data||[]).filter(i=>i.produto?.controlaEstoque);
 const supplies=form.servico.insumos||[],isSupply=isInternalSupply(form);
 const supplyProduct=id=>{const current=supplyProducts.find(i=>i.produto.id===id);if(current)return current;const saved=editing?.servico?.insumos?.find(i=>i.produtoId===id)?.produto;return saved?{...saved.item,produto:saved}:null;};
 const supplyCost=supplies.reduce((sum,line)=>sum+n(line.quantidade)*n(supplyProduct(line.produtoId)?.produto?.custoMedio),0);
 const costTotal=n(form.custoReferencia)+(form.tipo==="SERVICO"?Math.round(supplyCost*100)/100:0);
 const changeSupply=(index,patch)=>{setPricingBasis("price");setForm(f=>({...f,servico:{...f.servico,insumos:f.servico.insumos.map((row,i)=>i===index?{...row,...patch}:row)}}));};
 const addSupply=()=>{setPricingBasis("price");setForm(f=>({...f,servico:{...f.servico,insumos:[...f.servico.insumos,{produtoId:"",quantidade:"1",aplicacaoClinica:false}]}}));};
 const removeSupply=index=>{setPricingBasis("price");setForm(f=>({...f,servico:{...f.servico,insumos:f.servico.insumos.filter((_,i)=>i!==index)}}));};

 const items=useMemo(()=>(itemsQuery.data||[]).filter(item=>{const id=item.categoriaId||item.categoria?.id;return (!categoryFilter||(categoryFilter==="NONE"?!id:id===categoryFilter))&&(!usageFilter||(usageFilter==="SUPPLY"?isInternalSupply(item):!isInternalSupply(item)));}),[itemsQuery.data,categoryFilter,usageFilter]);
 const summary=catalogSummary(items),pages=Math.max(1,Math.ceil(items.length/PAGE_SIZE)),currentPage=Math.min(page,pages),visible=items.slice((currentPage-1)*PAGE_SIZE,currentPage*PAGE_SIZE);
 const pricing=calculateFromPrice(costTotal,form.precoVenda);
 const tone=serviceTone(selectedCompany?.tipo),Icon=type==="PRODUTO"?(usageFilter==="SUPPLY"?FlaskConical:Package):serviceIcon(tone),kind=type==="PRODUTO"&&usageFilter==="SUPPLY"?"insumo":typeName(type);
 const resetModal=()=>{setModalOpen(false);setEditing(null);setFormError("");setLookup(null);setDraftBrands([]);};
 const mutation=useMutation({retry:false,mutationFn:async({id,payload})=>{
  if(!companyId||getSelectedCompanyId()!==companyId||!canManage)throw Error("O CNPJ ou a permissão mudou. Abra novamente o cadastro.");
  return (await (id?api.patch(`/catalogo/itens/${id}`,payload):api.post("/catalogo/itens",payload))).data;
 },onSuccess:(data,variables)=>{
  void qc.invalidateQueries({queryKey:["catalog-supplies"]});void qc.invalidateQueries({queryKey:["catalog-items"]});void qc.invalidateQueries({queryKey:["catalog-brands"]});void qc.invalidateQueries({queryKey:["stock-products"]});
  if(mounted.current&&getSelectedCompanyId()===companyId){resetModal();if(variables.openStock&&data.item?.id)navigate("/estoque?entradaProduto="+encodeURIComponent(data.item.id)+"&empresa="+encodeURIComponent(companyId));}
 },onError:e=>{if(mounted.current)setFormError(getApiErrorMessage(e,"Não foi possível salvar o item."));},onSettled:()=>{lock.current=false;}});
 const categoryMutation=useMutation({retry:false,mutationFn:async({nome,tipo})=>{
  if(!canManage||getSelectedCompanyId()!==companyId)throw Error("O CNPJ ou a permissão mudou.");
  return (await api.post("/catalogo/categorias",{nome,tipo})).data.categoria;
 },onSuccess:category=>{
  if(!mounted.current||getSelectedCompanyId()!==companyId)return;
  if(!category?.id){setLookupError("Não foi possível confirmar a categoria.");return;}
  qc.setQueryData(["categories",orgId,companyId,type],old=>[...(old||[]).filter(c=>c.id!==category.id),category]);
  void qc.invalidateQueries({queryKey:["categories"]});updateField("categoriaId",category.id);setLookup(null);
 },onError:e=>setLookupError(getApiErrorMessage(e)),onSettled:()=>{lookupLock.current=false;}});
 function openLookup(kind){setLookupError("");setLookupName("");setLookup(kind);}
 function addLookup(e){
  e.preventDefault();if(lookupLock.current||!canManage||getSelectedCompanyId()!==companyId)return;
  const name=lookupName.trim();if(name.length<2||name.length>120){setLookupError("Informe um nome entre 2 e 120 caracteres.");return;}
  if(lookup==="categoria"){lookupLock.current=true;categoryMutation.mutate({nome:name,tipo:form.tipo});}
  else if(lookup==="marca"){
   // A brand is stored on the product itself; the draft does not write anything.
   const existing=brands.find(b=>b.toLocaleLowerCase("pt-BR")===name.toLocaleLowerCase("pt-BR")),selected=existing||name;
   if(!existing)setDraftBrands(values=>[...values,selected]);
   updateNested("produto","marca",selected);setLookup(null);
  }
 }
 function switchType(next){if(next===type)return;editRequest.current++;setOpening(false);setType(next);setSearch("");setCategoryFilter("");setUsageFilter("");setPage(1);setPageError("");}
 function openCreate(){if(!canManage||lock.current)return;editRequest.current++;setOpening(false);setEditing(null);setDraftBrands([]);const draft={...normalizeItem(null),tipo:type};if(type==="PRODUTO"&&usageFilter==="SUPPLY")draft.produto.somenteInsumo=true;setForm(draft);setPricingBasis("price");setFormError("");setModalOpen(true);}
 async function openEdit(item){
  if(!canManage||lock.current)return;const request=++editRequest.current;setPageError("");setOpening(true);
  try{const {data}=await api.get(`/catalogo/itens/${item.id}`);if(!mounted.current||request!==editRequest.current||getSelectedCompanyId()!==companyId)return;
   if(!data.item?.id||data.item.id!==item.id||data.item.tipo!==item.tipo||(data.item.tipo==="PRODUTO"&&!data.item.produto)||(data.item.tipo==="SERVICO"&&!data.item.servico))throw Error("Não foi possível obter o cadastro completo.");
   setDraftBrands([]);setEditing(data.item);setForm(normalizeItem(data.item));setPricingBasis("price");setFormError("");setModalOpen(true);
  }catch(e){if(mounted.current&&request===editRequest.current&&getSelectedCompanyId()===companyId)setPageError(getApiErrorMessage(e,"Não foi possível abrir o item."));}
  finally{if(mounted.current&&request===editRequest.current)setOpening(false);}
 }
 function closeModal(){if(!lock.current&&!mutation.isPending&&!lookupLock.current)resetModal();}
 function updateStockControl(name,value){
  setForm(f=>{const produto={...f.produto,[name]:value};
   if(name==="controlaValidade"&&value)produto.controlaLote=true;
   if(name==="controlaLote"&&!value)produto.controlaValidade=false;
   return {...f,produto};
  });
 }
 function updateField(name,value){setForm(f=>({...f,[name]:value}));}
 function updateNested(section,name,value){setForm(f=>({...f,[section]:{...f[section],[name]:value}}));}
 function toggleSupply(value){setPricingBasis("price");setForm(f=>({...f,precoVenda:"0.00",markupPercentual:"0.00",produto:{...f.produto,somenteInsumo:value,controlaEstoque:value?true:f.produto.controlaEstoque}}));}
 function handleCost(value){setForm(f=>{const next={...f,custoReferencia:value};if(isInternalSupply(f))return next;const total=n(value)+(f.tipo==="SERVICO"?supplyCost:0),calc=pricingBasis==="markup"?calculateFromMarkup(total,f.markupPercentual):calculateFromPrice(total,f.precoVenda);if(pricingBasis==="markup")next.precoVenda=String(calc.preco);else next.markupPercentual=String(calc.markup);return next;});}
 function handlePrice(value){setPricingBasis("price");setForm(f=>({...f,precoVenda:value,markupPercentual:String(calculateFromPrice(costTotal,value).markup)}));}
 function handleMarkup(value){setPricingBasis("markup");setForm(f=>({...f,markupPercentual:value,precoVenda:String(calculateFromMarkup(costTotal,value).preco)}));}
 function submit(e){e.preventDefault();saveItem(false);}
 function saveItem(requestStock){if(lock.current||mutation.isPending||!canManage)return;setFormError("");
  if(form.nome.trim().length<2){setFormError("Informe o nome do produto ou serviço.");return;}
  if(form.tipo==="SERVICO"&&supplies.some(i=>!i.produtoId||!Number.isFinite(Number(i.quantidade))||Number(i.quantidade)<=0)){setFormError("Selecione o produto e informe a quantidade de cada insumo.");return;}
  if(n(form.precoVenda)<0||n(form.custoReferencia)<0){setFormError("Custo e preço não podem ser negativos.");return;}
  const openStock=requestStock&&!!canEnterStock&&form.tipo==="PRODUTO"&&form.produto.controlaEstoque;
  lock.current=true;mutation.mutate({id:editing?.id,payload:catalogPayload(form,Boolean(editing)),openStock});
 }
 const hasFilters=Boolean(search||categoryFilter||usageFilter||statusFilter!=="ATIVOS");
 const clearFilters=()=>{setSearch("");setStatusFilter("ATIVOS");setCategoryFilter("");setUsageFilter("");setPage(1);};
 const itemKind=isSupply?"insumo":typeName(form.tipo),itemIcon=isSupply?FlaskConical:form.tipo==="PRODUTO"?Package:serviceIcon(serviceTone(selectedCompany?.tipo,{nome:form.nome,categoria:categories.find(c=>c.id===form.categoriaId)}));
 return <div className="page-stack pv-catalog-page" data-catalog-type={type} data-service-tone={tone}>
  <section className="page-heading pv-client-hero"><div><span className="pv-client-hero-icon"><Boxes size={27}/></span><h1>Produtos e serviços</h1><p>Gerencie o catálogo, preços e disponibilidade por empresa.</p></div><button className="primary-button pv-catalog-new-button" type="button" onClick={openCreate} disabled={!canManage||!companyId}><Plus size={18}/> Novo {kind}</button></section>
  <section className="pv-catalog-tabs" aria-label="Tipo de catálogo">
   <button type="button" className={type==="PRODUTO"?"is-active":""} aria-pressed={type==="PRODUTO"} onClick={()=>switchType("PRODUTO")}><Package size={20}/><span>Produtos</span></button>
   <button type="button" className={type==="SERVICO"?"is-active":""} aria-pressed={type==="SERVICO"} onClick={()=>switchType("SERVICO")}><IconForServices companyType={selectedCompany?.tipo}/><span>Serviços</span></button>
  </section>
  <section className="pv-directory-metrics pv-catalog-metrics" aria-label="Indicadores do catálogo">
   <Metric icon={Icon} tone="type" label={type==="PRODUTO"?"Produtos encontrados":"Serviços encontrados"} value={itemsQuery.isSuccess?summary.total:"—"} description="Nos filtros atuais"/>
   <Metric icon={CheckCircle2} tone="success" label="Ativos" value={itemsQuery.isSuccess?summary.active:"—"} description="Disponíveis entre os encontrados"/>
   <Metric icon={TrendingUp} tone={summary.avgMargin<0?"negative":"blue"} label="Margem bruta média" value={itemsQuery.isSuccess?formatPercent(summary.avgMargin):"—"} description="Itens filtrados com margem informada"/>
  </section>
  <InlineNotice tone="error">{pageError}</InlineNotice>
  <section className="panel table-panel pv-directory-table">
   <div className="pv-directory-toolbar">
    <div className="pv-directory-toolbar-head"><h2><Icon size={19}/>{type==="PRODUTO"?"Produtos cadastrados":"Serviços cadastrados"}</h2><span>{itemsQuery.isSuccess?summary.total:"—"} {type==="PRODUTO"?"produtos":"serviços"}</span></div>
    <div className="pv-directory-search">
     <label className="search-box"><Search size={18}/><input aria-label="Buscar no catálogo" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} placeholder="Buscar por nome, código ou código de barras..."/></label>
     <label className="pv-directory-filter"><span><Tag size={14}/> Categoria</span><StyledSelect className="form-control" aria-label="Filtrar categoria" value={categoryFilter} onChange={e=>{setCategoryFilter(e.target.value);setPage(1);}}><option value="">Todas</option><option value="NONE">Sem categoria</option>{categories.map(c=><option key={c.id} value={c.id}>{categoryName(c)}</option>)}</StyledSelect></label>
     <label className="pv-directory-filter"><span><SlidersHorizontal size={14}/> Situação</span><StyledSelect className="form-control" aria-label="Filtrar situação" value={statusFilter} onChange={e=>{setStatusFilter(e.target.value);setPage(1);}}><option value="ATIVOS">Ativos</option><option value="INATIVOS">Inativos</option><option value="TODOS">Todos</option></StyledSelect></label>
     {type==="PRODUTO"&&<label className="pv-directory-filter"><span><FlaskConical size={14}/> Uso</span><StyledSelect className="form-control" aria-label="Filtrar uso do produto" value={usageFilter} onChange={e=>{setUsageFilter(e.target.value);setPage(1);}}><option value="">Todos</option><option value="RETAIL">Revenda</option><option value="SUPPLY">Insumos</option></StyledSelect></label>}
     {hasFilters&&<button type="button" className="ghost-button" onClick={clearFilters}><X size={15}/> Limpar filtros</button>}
    </div>
    {categoriesQuery.isError&&<InlineNotice tone="error">Não foi possível consultar as categorias. <button className="ghost-button" type="button" onClick={()=>categoriesQuery.refetch()}>Tentar novamente</button></InlineNotice>}
   </div>
   {itemsQuery.isLoading?<div className="loading-state">Carregando catálogo...</div>:itemsQuery.isError?<div className="empty-state"><Boxes size={32}/><strong>Não foi possível carregar o catálogo</strong><p>{getApiErrorMessage(itemsQuery.error)}</p><button type="button" className="ghost-button" onClick={()=>itemsQuery.refetch()}>Tentar novamente</button></div>:!items.length?<div className="empty-state pv-catalog-empty"><span><Icon size={30}/></span><strong>Nenhum {kind} encontrado</strong><p>{hasFilters?"Altere os filtros para encontrar outros itens.":`Cadastre o primeiro ${kind} neste CNPJ.`}</p>{hasFilters?<button type="button" className="secondary-button" onClick={clearFilters}>Limpar filtros</button>:canManage&&<button type="button" className="primary-button pv-catalog-new-button" onClick={openCreate}><Plus size={16}/> Novo {kind}</button>}</div>:
    <div className="table-scroll"><table className="pv-catalog-table"><thead><tr><th>Item</th><th>Categoria</th><th>Custo</th><th>Venda</th><th>Markup</th><th>Margem</th><th>{type==="PRODUTO"?"Controle":"Duração"}</th><th>Situação</th><th className="table-actions-col">Ações</th></tr></thead><tbody>
     {visible.map(item=>{const internal=isInternalSupply(item),rowTone=internal?"supply":item.tipo==="PRODUTO"?"product":serviceTone(selectedCompany?.tipo,item),RowIcon=internal?FlaskConical:item.tipo==="PRODUTO"?Package:serviceIcon(rowTone);return <tr key={item.id}><td><div className="catalog-item-cell"><span className="catalog-item-icon" data-service-tone={rowTone}><RowIcon size={20}/></span><div><strong>{item.nome}</strong>{internal&&<span className="pv-supply-badge"><FlaskConical size={12}/> Insumo</span>}<small><Barcode size={13}/>{item.codigoInterno||item.codigoBarras||"Sem código"}</small></div></div></td><td>{item.categoria?.nome?<span className="pv-catalog-category">{item.categoria.nome}</span>:<span className="muted-inline">Sem categoria</span>}</td><td>{formatCurrency(item.custoTotalEstimado??item.custoReferencia)}</td><td>{internal?<span className="pv-supply-internal"><LockKeyhole size={13}/> Uso interno</span>:<strong className="pv-catalog-price">{formatCurrency(item.precoVenda)}</strong>}</td><td>{internal?"—":formatPercent(item.markupPercentual)}</td><td>{internal?"—":<Ratio value={item.custoTotalEstimado!=null?calculateFromPrice(item.custoTotalEstimado,item.precoVenda).margem:item.margemBrutaPercentual}/>}</td><td>{item.tipo==="PRODUTO"?<span className="pv-catalog-control"><Warehouse size={14}/>{item.produto?.controlaEstoque?"Estoque":"Sem estoque"}</span>:item.servico?.duracaoMinutos?<span className="pv-catalog-control"><Clock size={14}/>{item.servico.duracaoMinutos} min</span>:"—"}</td><td><span className={`badge ${item.ativo?"badge--success":"badge--muted"}`}>{item.ativo?"Ativo":"Inativo"}</span></td><td className="table-actions-col"><button className="icon-button table-action" type="button" onClick={()=>openEdit(item)} disabled={!canManage||opening} title="Editar item" aria-label={`Editar ${item.nome}`}><Edit3 size={17}/></button></td></tr>;})}
    </tbody></table></div>}
   {itemsQuery.isSuccess&&items.length>0&&<div className="pv-list-pagination"><span>Página {currentPage} de {pages} · {items.length} itens</span><div><button type="button" className="icon-button" aria-label="Página anterior" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}><ChevronLeft size={18}/></button><button type="button" className="icon-button" aria-label="Próxima página" disabled={currentPage>=pages} onClick={()=>setPage(currentPage+1)}><ChevronRight size={18}/></button></div></div>}
  </section>
  <Modal open={modalOpen} title={`${editing?"Editar":"Novo"} ${itemKind}`} subtitle={isSupply?"Material de uso interno, com custo e estoque.":editing?"Atualize o cadastro e consulte o histórico de precificação.":"Defina os dados comerciais e operacionais do item."} onClose={closeModal} size="lg" drawer icon={itemIcon}
   footer={<><button className="ghost-button" type="button" onClick={closeModal} disabled={mutation.isPending}>Cancelar</button><button className="primary-button" type="submit" form="catalog-item-form" disabled={mutation.isPending||!canManage}>{mutation.isPending?"Salvando...":editing?"Salvar alterações":`Cadastrar ${itemKind}`}</button></>}>
   <form ref={formRef} id="catalog-item-form" className="form-stack pv-registration-form pv-catalog-form" onSubmit={submit}>
    <InlineNotice tone="error">{formError}</InlineNotice>
    <p className="pv-required-note"><span>*</span> Campo obrigatório</p>
    <Section icon={Tag} tone="purple" title="Identificação" description={isSupply?"Dados do material de uso interno.":"Dados que aparecem no catálogo e no PDV."}>
     {form.tipo==="PRODUTO"&&<CheckCard label="Somente insumo" description="Material utilizado nos serviços, sem preço de venda ou cobrança avulsa." tone="supply" icon={FlaskConical} checked={isSupply} onChange={toggleSupply}/>}
     <div className="form-grid form-grid--2">
      <FormField label="Nome *" className="form-field--wide"><input className="form-control" value={form.nome} onChange={e=>updateField("nome",e.target.value)} required minLength={2} maxLength={180}/></FormField>
      <FormField label="Tipo"><StyledSelect className="form-control" aria-label="Tipo" value={form.tipo} disabled onChange={()=>{}}><option value="PRODUTO">{isSupply?"Insumo":"Produto"}</option><option value="SERVICO">Serviço</option></StyledSelect></FormField>
      <QuickLookup label="Categoria" disabled={!canManage||categoriesQuery.isLoading||categoriesQuery.isError} onAdd={()=>openLookup("categoria")} hint={categoriesQuery.isError?"Não foi possível consultar as categorias.":undefined}><StyledSelect className="form-control" aria-label="Categoria" value={form.categoriaId} disabled={categoriesQuery.isLoading||categoriesQuery.isError} onChange={e=>updateField("categoriaId",e.target.value)}><option value="">Sem categoria</option>{form.categoriaId&&!categories.some(c=>c.id===form.categoriaId)&&<option value={form.categoriaId}>{editing?.categoria?.nome||"Categoria cadastrada"}</option>}{categories.filter(c=>c.ativo!==false||c.id===form.categoriaId).map(c=><option key={c.id} value={c.id}>{categoryName(c)}</option>)}</StyledSelect></QuickLookup>
      {form.tipo==="PRODUTO"&&<QuickLookup label="Marca" disabled={!canManage} onAdd={()=>openLookup("marca")} hint={brandsQuery.isError?"Não foi possível consultar marcas cadastradas.":undefined}><StyledSelect className="form-control" aria-label="Marca" value={form.produto.marca} onChange={e=>updateNested("produto","marca",e.target.value)}><option value="">Sem marca</option>{brands.map(marca=><option key={marca} value={marca}>{marca}</option>)}</StyledSelect></QuickLookup>}
      <FormField label="Código interno / SKU" hint="Se ficar em branco, o sistema gera o código ao salvar."><input className="form-control" placeholder="Gerado automaticamente" value={form.codigoInterno} onChange={e=>updateField("codigoInterno",e.target.value)}/></FormField>
      <FormField label="Código de barras"><input className="form-control" value={form.codigoBarras} onChange={e=>updateField("codigoBarras",e.target.value)}/></FormField>
      <FormField label="Descrição" className="form-field--wide"><textarea className="form-control form-control--textarea" rows={3} value={form.descricao} onChange={e=>updateField("descricao",e.target.value)}/></FormField>
     </div>
    </Section>
    {form.tipo==="SERVICO"&&<Section icon={FlaskConical} tone="supply" title="Insumos utilizados" description="Materiais consumidos por execução, sem cobrança separada ao cliente.">
      {suppliesQuery.isLoading?<p>Consultando os produtos de estoque...</p>:suppliesQuery.isError?<InlineNotice tone="error">Não foi possível consultar os insumos. <button type="button" className="ghost-button" onClick={()=>suppliesQuery.refetch()}>Tentar novamente</button></InlineNotice>:null}
      {!supplies.length&&<div className="pv-supply-empty"><FlaskConical size={26}/><strong>Nenhum insumo vinculado</strong><span>Adicione os materiais consumidos em cada execução.</span></div>}
      {supplies.map((line,index)=>{const selected=supplyProduct(line.produtoId),category=String(selected?.categoria?.nome||"").normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().trim(),clinical=["vacina","vacinas","vermifugo","vermifugos"].includes(category);return <article className="pv-supply-row" key={index}><div className="pv-supply-row-head"><span><FlaskConical size={17}/> {selected?.nome||"Novo insumo"}</span><button className="pv-supply-remove" type="button" aria-label={`Remover insumo ${index+1}`} onClick={()=>removeSupply(index)}><Trash2 size={16}/> Remover</button></div><div className="form-grid form-grid--2">
        <FormField label="Produto / insumo" className="form-field--wide"><StyledSelect className="form-control" aria-label={"Insumo "+(index+1)} value={line.produtoId} onChange={e=>{const chosen=supplyProduct(e.target.value),name=String(chosen?.categoria?.nome||"").normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().trim();changeSupply(index,{produtoId:e.target.value,aplicacaoClinica:["vacina","vacinas","vermifugo","vermifugos"].includes(name)});}}><option value="">Selecione um produto de estoque</option>{line.produtoId&&!supplyProducts.some(i=>i.produto.id===line.produtoId)&&<option value={line.produtoId}>{selected?.nome||"Produto vinculado"}</option>}{supplyProducts.filter(i=>i.produto.id===line.produtoId||!supplies.some(row=>row.produtoId===i.produto.id)).map(i=><option key={i.id} value={i.produto.id}>{i.nome}</option>)}</StyledSelect></FormField>
        <FormField label={"Quantidade por serviço ("+(unitOptions.find(([u])=>u===selected?.produto?.unidade)?.[1]||"unidade")+")"}><input className="form-control" type="number" min="0.001" step="0.001" value={line.quantidade} onChange={e=>changeSupply(index,{quantidade:e.target.value})}/></FormField>
        <div className="pv-supply-cost"><small>Custo estimado</small><strong>{formatCurrency(n(line.quantidade)*n(selected?.produto?.custoMedio))}</strong></div></div>
        {(clinical||line.aplicacaoClinica)&&<CheckCard tone="supply" label="Aplicação clínica vinculada" description="Exibe este serviço nas aplicações clínicas. Ao confirmar, o sistema consome os insumos e lança ou reaproveita a cobrança." checked={line.aplicacaoClinica} disabled={supplies.some((row,i)=>i!==index&&row.aplicacaoClinica)} onChange={v=>changeSupply(index,{aplicacaoClinica:v})}/>}
      </article>;})}
      <button className="pv-supply-add" type="button" disabled={suppliesQuery.isLoading||suppliesQuery.isError} onClick={addSupply}><Plus size={18}/> Adicionar insumo</button>
      <div className="pv-supply-total" aria-live="polite"><div><FlaskConical size={21}/><span>Custo dos insumos por serviço<small>{supplies.filter(i=>i.produtoId).length} materiais vinculados</small></span></div><strong>{formatCurrency(supplyCost)}</strong></div>
    </Section>}
    {isSupply?<Section icon={FlaskConical} tone="supply" title="Custo do insumo" description="Valor de aquisição por unidade de estoque.">
      <FormField label="Custo unitário (R$)"><input className="form-control" type="number" min="0" step="0.01" value={form.custoReferencia} onChange={e=>handleCost(e.target.value)}/></FormField>
      <div className="pv-supply-notice"><LockKeyhole size={18}/><div><strong>Uso interno · sem preço de venda</strong><small>O custo será considerado na composição dos serviços. O preço e a margem são definidos no serviço.</small></div></div>
    </Section>:<Section icon={Calculator} tone="teal" title="Precificação" description="Preço e markup se atualizam entre si. Margem bruta sobre o preço de venda.">
     <div className="form-grid form-grid--2">
      <FormField label={form.tipo==="SERVICO"?"Custo adicional direto (R$)":"Custo (R$)"} hint={form.tipo==="SERVICO"?"Não repita o custo dos insumos.":undefined}><input className="form-control" type="number" min="0" step="0.01" value={form.custoReferencia} onChange={e=>handleCost(e.target.value)}/></FormField>
      <FormField label="Markup sobre custo (%)" hint="Ex.: custo 10 + markup 50% = venda 15."><input className="form-control" type="number" step="any" value={pricingBasis==="markup"?form.markupPercentual:pricing.markup} onChange={e=>handleMarkup(e.target.value)}/></FormField>
      <FormField label="Preço de venda (R$)" className="form-field--wide"><input className="form-control pv-catalog-sale-input" type="number" min="0" step="0.01" value={form.precoVenda} onChange={e=>handlePrice(e.target.value)}/></FormField>
     </div>
     <div className="pv-catalog-pricing" aria-label="Resumo de precificação" aria-live="polite"><div data-tone={pricing.lucro<0?"negative":"success"}><span>Lucro bruto unitário</span><strong>{formatCurrency(pricing.lucro)}</strong></div><div data-tone="purple"><span>Markup</span><strong>{formatPercent(pricing.custo>0?pricing.markup:null)}</strong></div><div data-tone={pricing.margem<0?"negative":"blue"}><span>Margem bruta</span><strong>{formatPercent(pricing.preco>0?pricing.margem:null)}</strong></div></div>
     {pricing.lucro<0&&<div className="pv-catalog-price-warning">O preço de venda está abaixo do custo informado.</div>}
    </Section>}
    {form.tipo==="PRODUTO"?<Section icon={Warehouse} tone={isSupply?"supply":"blue"} title={isSupply?"Insumo e estoque":"Produto e estoque"} description={isSupply?"Unidade de consumo, saldo, lotes e validade.":"Unidade de venda e controles de estoque."}>
     <div className="form-grid form-grid--2">
      <FormField label="Unidade" className="form-field--wide" hint={editing?"Após saldo, lote ou histórico de venda, a unidade não pode ser alterada. Para ração a granel, o preço por quilograma exige unidade Quilograma.":"Para ração a granel vendida a R$/kg, selecione Quilograma."}><StyledSelect className="form-control" aria-label="Unidade" value={form.produto.unidade} onChange={e=>updateNested("produto","unidade",e.target.value)}>{unitOptions.map(([v,l])=><option key={v} value={v}>{l}</option>)}</StyledSelect></FormField>
      <FormField label="Estoque mínimo"><input className="form-control" type="number" min="0" step="0.001" value={form.produto.estoqueMinimo} onChange={e=>updateNested("produto","estoqueMinimo",e.target.value)}/></FormField>
     </div>
     <div className="pv-catalog-checks">
      <CheckCard label="Controlar estoque" disabled={form.produto.somenteInsumo} description={isSupply?"Baixar automaticamente ao executar o serviço.":"Baixar quando for vendido ou consumido em serviço."} icon={Warehouse} checked={form.produto.controlaEstoque} onChange={v=>updateNested("produto","controlaEstoque",v)}/>
      <CheckCard label="Controlar lote" description="Indicado para medicamentos e vacinas." icon={Barcode} checked={form.produto.controlaLote} onChange={v=>updateStockControl("controlaLote",v)}/>
      <CheckCard label="Controlar validade" description="Acompanhar vencimento dos lotes (ativa o controle por lote)." icon={CalendarClock} checked={form.produto.controlaValidade} onChange={v=>updateStockControl("controlaValidade",v)}/>
     </div>
     {(form.produto.controlaLote||form.produto.controlaValidade||lots.length>0)&&<div className="pv-catalog-lots">
      <div className="pv-catalog-lots-heading"><CalendarClock size={20}/><div><strong>Lotes e validade</strong><small>Cadastre cada lote por entrada de mercadoria, com quantidade e validade próprias.</small></div></div>
      {editing&&canViewStock&&(stockQuery.isLoading?<p>Consultando lotes...</p>:stockQuery.isError?<InlineNotice tone="error">Não foi possível carregar os lotes.</InlineNotice>:lots.length?<div className="pv-catalog-lot-list">{lots.map(l=> <div key={l.id}><strong>{l.numeroLote}</strong><span>Validade: {lotDate(l.dataValidade)}</span><span>Saldo: {Number(l.quantidadeAtual).toLocaleString("pt-BR")}</span></div>)}</div>:<p>Nenhum lote com saldo disponível.</p>)}
      {canEnterStock&&form.produto.controlaEstoque?<button type="button" className="pv-catalog-add-stock" disabled={mutation.isPending||!canManage} onClick={()=>{if(formRef.current?.reportValidity())saveItem(true);}}><PackagePlus size={18}/> Salvar e registrar entrada</button>:<small>{!form.produto.controlaEstoque?"Ative o controle de estoque para registrar recebimentos.":"O registro de entradas exige acesso ao módulo Estoque."}</small>}
     </div>}
    </Section>:<Section icon={CalendarClock} tone="blue" title="Configurações do serviço" description="Duração, agendamento, vínculo e comissão.">
     <div className="form-grid form-grid--2">
      <FormField label="Duração estimada (min)"><input className="form-control" type="number" min="1" step="1" value={form.servico.duracaoMinutos} onChange={e=>updateNested("servico","duracaoMinutos",e.target.value)}/></FormField>
      <FormField label="Comissão (%)" hint={!form.servico.geraComissao?"Ative a comissão para utilizar este campo.":undefined}><input className="form-control" type="number" min="0" step="0.01" disabled={!form.servico.geraComissao} value={form.servico.percentualComissao} onChange={e=>updateNested("servico","percentualComissao",e.target.value)}/></FormField>
     </div>
     <div className="pv-catalog-checks">
      <CheckCard label="Permite agendamento" description="Disponibilizar na agenda." checked={form.servico.permiteAgendamento} onChange={v=>updateNested("servico","permiteAgendamento",v)}/>
      <CheckCard label="Exige pet" description="Obrigar vínculo com um animal." checked={form.servico.exigePet} onChange={v=>updateNested("servico","exigePet",v)}/>
      <CheckCard label="Exige profissional" description="Associar responsável pela execução." checked={form.servico.exigeProfissional} onChange={v=>updateNested("servico","exigeProfissional",v)}/>
      <CheckCard label="Gera comissão" description="Usar percentual de comissão." checked={form.servico.geraComissao} onChange={v=>updateNested("servico","geraComissao",v)}/>
     </div>
    </Section>}
    <Section icon={Power} tone="slate" title="Disponibilidade" description="Itens inativos permanecem no histórico, mas deixam de ser ofertados.">
     <CheckCard label="Item ativo" description={form.ativo?"Disponível para uso operacional.":"Indisponível no catálogo operacional."} checked={form.ativo} onChange={v=>updateField("ativo",v)}/>
    </Section>
    {editing&&<Section icon={History} tone="slate" title={isSupply?"Histórico de custos":"Histórico de precificação"} description="Últimas alterações registradas pelo PointVet.">
     {editing.historicosPreco?.length?<div className="pv-catalog-history">{editing.historicosPreco.map(entry=><article key={entry.id}><div className="pv-catalog-history-head"><div><small>{isSupply?"Custo unitário":"Preço de venda"}</small><strong>{formatCurrency(isSupply?entry.custoReferencia:entry.precoVenda)}</strong></div><span>{formatDateTime(entry.createdAt)}</span></div><dl>{!isSupply&&<><div><dt>Custo</dt><dd>{formatCurrency(entry.custoReferencia)}</dd></div><div><dt>Markup</dt><dd>{formatPercent(entry.markupPercentual)}</dd></div><div><dt>Margem</dt><dd><Ratio value={entry.margemBrutaPercentual}/></dd></div></>}<div><dt>Alterado por</dt><dd>{entry.usuario?.nome||"Sistema"}</dd></div></dl></article>)}</div>:<p className="pv-catalog-history-empty">Nenhuma alteração registrada.</p>}
    </Section>}
   </form>
  </Modal>
  <Modal open={!!lookup} title={lookup==="categoria"?"Nova categoria":"Nova marca"} subtitle={lookup==="categoria"?`Categoria de ${typeName(form.tipo)}s`:"A marca será salva junto com o cadastro do produto."} onClose={()=>{if(!lookupLock.current)setLookup(null);}} icon={Tag} footer={<><button type="button" className="ghost-button" onClick={()=>setLookup(null)} disabled={categoryMutation.isPending}>Cancelar</button><button type="submit" form="catalog-lookup-form" className="primary-button" disabled={categoryMutation.isPending}>{categoryMutation.isPending?"Salvando...":"Adicionar"}</button></>}>
   <form className="form-stack" id="catalog-lookup-form" onSubmit={addLookup}><InlineNotice tone="error">{lookupError}</InlineNotice><FormField label="Nome *"><input className="form-control" value={lookupName} onChange={e=>setLookupName(e.target.value)} minLength={2} maxLength={120} required/></FormField></form>
  </Modal>
 </div>;
}
