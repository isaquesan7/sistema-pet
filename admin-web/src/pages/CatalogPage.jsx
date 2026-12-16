import {useDeferredValue,useEffect,useMemo,useRef,useState} from "react";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {Boxes,Edit3,Package,Plus,Search,Stethoscope,TrendingUp,CheckCircle2,Tag,SlidersHorizontal,Calculator,Warehouse,CalendarClock,Clock,History,Power,Barcode,ChevronLeft,ChevronRight,X} from "lucide-react";
import api,{getApiErrorMessage} from "../lib/api.js";
import {useAuth} from "../context/AuthContext.jsx";
import {getSelectedCompanyId} from "../lib/storage.js";
import Modal from "../components/Modal.jsx";
import FormField from "../components/FormField.jsx";
import InlineNotice from "../components/InlineNotice.jsx";
import StyledSelect from "../components/StyledSelect.jsx";
import {formatCurrency,formatDateTime,formatPercent} from "../lib/formatters.js";
import {unitOptions,n,calculateFromPrice,calculateFromMarkup,normalizeItem,catalogPayload,catalogSummary} from "../lib/catalogRegistration.js";
import "../clients.css";
import "../catalog-redesign.css";

const PAGE_SIZE=20;
const typeName=type=>type==="PRODUTO"?"produto":"serviço";
const categoryName=c=>c.pai?`${c.pai.nome} › ${c.nome}`:c.nome;
async function loadItems({type,search,active,signal}){
 const {data}=await api.get("/catalogo/itens",{signal,params:{tipo:type,busca:search||undefined,ativo:active==="TODOS"?undefined:active==="ATIVOS"}});
 return data.dados||[];
}
async function loadCategories(type,signal){
 const {data}=await api.get("/catalogo/categorias",{signal,params:{tipo:type}});
 return data.dados||[];
}
function Metric({icon:Icon,label,value,description,tone}){
 return <article className="pv-directory-metric" data-tone={tone}><span className="pv-metric-icon"><Icon size={22}/></span><div><small>{label}</small><strong>{value}</strong><span className="pv-catalog-metric-note">{description}</span></div></article>;
}
function Section({icon:Icon,tone,title,description,children}){
 return <section className={`pv-registration-section pv-registration-section--${tone} pv-catalog-section`}><header><span className="pv-registration-icon"><Icon size={21}/></span><div><h3>{title}</h3><p>{description}</p></div></header>{children}</section>;
}
function CheckCard({label,description,checked,onChange,icon:Icon,disabled}){
 return <label className="check-card pv-catalog-check" data-checked={checked}><input type="checkbox" checked={checked} disabled={disabled} onChange={e=>onChange(e.target.checked)}/><span className="pv-catalog-check-text"><strong>{label}</strong><small>{description}</small></span>{Icon&&<Icon size={18} aria-hidden="true" className="pv-catalog-check-icon"/>}</label>;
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
 const {hasPermission,selectedCompany,selectedOrganization}=useAuth(),qc=useQueryClient();
 const companyId=selectedCompany?.id,orgId=selectedOrganization?.id,canManage=hasPermission("catalogo.gerenciar");
 const [type,setType]=useState("PRODUTO"),[statusFilter,setStatusFilter]=useState("ATIVOS"),[categoryFilter,setCategoryFilter]=useState(""),[search,setSearch]=useState(""),[page,setPage]=useState(1);
 const deferredSearch=useDeferredValue(search);
 const [modalOpen,setModalOpen]=useState(false),[editing,setEditing]=useState(null),[form,setForm]=useState(()=>normalizeItem(null)),[pricingBasis,setPricingBasis]=useState("price"),[formError,setFormError]=useState(""),[pageError,setPageError]=useState(""),[opening,setOpening]=useState(false);
 const editRequest=useRef(0),lock=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;editRequest.current++;};},[]);
 const itemsQuery=useQuery({queryKey:["catalog-items",companyId,type,deferredSearch,statusFilter,orgId],enabled:Boolean(companyId),queryFn:({signal})=>loadItems({type,search:deferredSearch,active:statusFilter,signal})});
 const categoriesQuery=useQuery({queryKey:["categories",orgId,companyId,type],enabled:Boolean(companyId),queryFn:({signal})=>loadCategories(type,signal)});
 const categories=categoriesQuery.data||[];
 const items=useMemo(()=>(itemsQuery.data||[]).filter(item=>{const id=item.categoriaId||item.categoria?.id;return !categoryFilter||(categoryFilter==="NONE"?!id:id===categoryFilter);}),[itemsQuery.data,categoryFilter]);
 const summary=catalogSummary(items),pages=Math.max(1,Math.ceil(items.length/PAGE_SIZE)),currentPage=Math.min(page,pages),visible=items.slice((currentPage-1)*PAGE_SIZE,currentPage*PAGE_SIZE);
 const pricing=useMemo(()=>pricingBasis==="markup"?calculateFromMarkup(form.custoReferencia,form.markupPercentual):calculateFromPrice(form.custoReferencia,form.precoVenda),[form.custoReferencia,form.precoVenda,form.markupPercentual,pricingBasis]);
 const Icon=type==="PRODUTO"?Package:Stethoscope,kind=typeName(type);
 const resetModal=()=>{setModalOpen(false);setEditing(null);setFormError("");};
 const mutation=useMutation({retry:false,mutationFn:async({id,payload})=>{
  if(!companyId||getSelectedCompanyId()!==companyId||!canManage)throw Error("O CNPJ ou a permissão mudou. Abra novamente o cadastro.");
  return (await (id?api.patch(`/catalogo/itens/${id}`,payload):api.post("/catalogo/itens",payload))).data;
 },onSuccess:()=>{void qc.invalidateQueries({queryKey:["catalog-items"]});if(mounted.current&&getSelectedCompanyId()===companyId)resetModal();},onError:e=>{if(mounted.current)setFormError(getApiErrorMessage(e,"Não foi possível salvar o item."));},onSettled:()=>{lock.current=false;}});
 function switchType(next){if(next===type)return;editRequest.current++;setOpening(false);setType(next);setSearch("");setCategoryFilter("");setPage(1);setPageError("");}
 function openCreate(){if(!canManage||lock.current)return;editRequest.current++;setOpening(false);setEditing(null);setForm({...normalizeItem(null),tipo:type});setPricingBasis("price");setFormError("");setModalOpen(true);}
 async function openEdit(item){
  if(!canManage||lock.current)return;const request=++editRequest.current;setPageError("");setOpening(true);
  try{const {data}=await api.get(`/catalogo/itens/${item.id}`);if(!mounted.current||request!==editRequest.current||getSelectedCompanyId()!==companyId)return;
   if(!data.item?.id||data.item.id!==item.id||data.item.tipo!==item.tipo||(data.item.tipo==="PRODUTO"&&!data.item.produto)||(data.item.tipo==="SERVICO"&&!data.item.servico))throw Error("Não foi possível obter o cadastro completo.");
   setEditing(data.item);setForm(normalizeItem(data.item));setPricingBasis("price");setFormError("");setModalOpen(true);
  }catch(e){if(mounted.current&&request===editRequest.current&&getSelectedCompanyId()===companyId)setPageError(getApiErrorMessage(e,"Não foi possível abrir o item."));}
  finally{if(mounted.current&&request===editRequest.current)setOpening(false);}
 }
 function closeModal(){if(!lock.current&&!mutation.isPending)resetModal();}
 function updateField(name,value){setForm(f=>({...f,[name]:value}));}
 function updateNested(section,name,value){setForm(f=>({...f,[section]:{...f[section],[name]:value}}));}
 function handleCost(value){setForm(f=>{const next={...f,custoReferencia:value},calc=pricingBasis==="markup"?calculateFromMarkup(value,f.markupPercentual):calculateFromPrice(value,f.precoVenda);if(pricingBasis==="markup")next.precoVenda=String(calc.preco);else next.markupPercentual=String(calc.markup);return next;});}
 function handlePrice(value){setPricingBasis("price");setForm(f=>({...f,precoVenda:value,markupPercentual:String(calculateFromPrice(f.custoReferencia,value).markup)}));}
 function handleMarkup(value){setPricingBasis("markup");setForm(f=>({...f,markupPercentual:value,precoVenda:String(calculateFromMarkup(f.custoReferencia,value).preco)}));}
 function submit(e){e.preventDefault();if(lock.current||mutation.isPending||!canManage)return;setFormError("");
  if(form.nome.trim().length<2){setFormError("Informe o nome do produto ou serviço.");return;}
  if(n(form.precoVenda)<0||n(form.custoReferencia)<0){setFormError("Custo e preço não podem ser negativos.");return;}
  lock.current=true;mutation.mutate({id:editing?.id,payload:catalogPayload(form,Boolean(editing))});
 }
 const hasFilters=Boolean(search||categoryFilter||statusFilter!=="ATIVOS");
 const clearFilters=()=>{setSearch("");setStatusFilter("ATIVOS");setCategoryFilter("");setPage(1);};
 const itemIcon=form.tipo==="PRODUTO"?Package:Stethoscope;
 return <div className="page-stack pv-catalog-page" data-catalog-type={type}>
  <section className="page-heading pv-client-hero"><div><span className="pv-client-hero-icon"><Boxes size={27}/></span><h1>Produtos e serviços</h1><p>Gerencie o catálogo, preços e disponibilidade por empresa.</p></div><button className="primary-button" type="button" onClick={openCreate} disabled={!canManage||!companyId}><Plus size={18}/> Novo {kind}</button></section>
  <section className="pv-catalog-tabs" aria-label="Tipo de catálogo">
   <button type="button" className={type==="PRODUTO"?"is-active":""} aria-pressed={type==="PRODUTO"} onClick={()=>switchType("PRODUTO")}><Package size={20}/><span>Produtos</span></button>
   <button type="button" className={type==="SERVICO"?"is-active":""} aria-pressed={type==="SERVICO"} onClick={()=>switchType("SERVICO")}><Stethoscope size={20}/><span>Serviços</span></button>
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
     {hasFilters&&<button type="button" className="ghost-button" onClick={clearFilters}><X size={15}/> Limpar filtros</button>}
    </div>
    {categoriesQuery.isError&&<InlineNotice tone="error">Não foi possível consultar as categorias. <button className="ghost-button" type="button" onClick={()=>categoriesQuery.refetch()}>Tentar novamente</button></InlineNotice>}
   </div>
   {itemsQuery.isLoading?<div className="loading-state">Carregando catálogo...</div>:itemsQuery.isError?<div className="empty-state"><Boxes size={32}/><strong>Não foi possível carregar o catálogo</strong><p>{getApiErrorMessage(itemsQuery.error)}</p><button type="button" className="ghost-button" onClick={()=>itemsQuery.refetch()}>Tentar novamente</button></div>:!items.length?<div className="empty-state pv-catalog-empty"><span><Icon size={30}/></span><strong>Nenhum {kind} encontrado</strong><p>{hasFilters?"Altere os filtros para encontrar outros itens.":`Cadastre o primeiro ${kind} neste CNPJ.`}</p>{hasFilters?<button type="button" className="secondary-button" onClick={clearFilters}>Limpar filtros</button>:canManage&&<button type="button" className="secondary-button" onClick={openCreate}><Plus size={16}/> Novo {kind}</button>}</div>:
    <div className="table-scroll"><table className="pv-catalog-table"><thead><tr><th>Item</th><th>Categoria</th><th>Custo</th><th>Venda</th><th>Markup</th><th>Margem</th><th>{type==="PRODUTO"?"Controle":"Duração"}</th><th>Situação</th><th className="table-actions-col">Ações</th></tr></thead><tbody>
     {visible.map(item=><tr key={item.id}><td><div className="catalog-item-cell"><span className="catalog-item-icon"><Icon size={20}/></span><div><strong>{item.nome}</strong><small><Barcode size={13}/>{item.codigoInterno||item.codigoBarras||"Sem código"}</small></div></div></td><td>{item.categoria?.nome?<span className="pv-catalog-category">{item.categoria.nome}</span>:<span className="muted-inline">Sem categoria</span>}</td><td>{formatCurrency(item.custoReferencia)}</td><td><strong className="pv-catalog-price">{formatCurrency(item.precoVenda)}</strong></td><td>{formatPercent(item.markupPercentual)}</td><td><Ratio value={item.margemBrutaPercentual}/></td><td>{item.tipo==="PRODUTO"?<span className="pv-catalog-control"><Warehouse size={14}/>{item.produto?.controlaEstoque?"Estoque":"Sem estoque"}</span>:item.servico?.duracaoMinutos?<span className="pv-catalog-control"><Clock size={14}/>{item.servico.duracaoMinutos} min</span>:"—"}</td><td><span className={`badge ${item.ativo?"badge--success":"badge--muted"}`}>{item.ativo?"Ativo":"Inativo"}</span></td><td className="table-actions-col"><button className="icon-button table-action" type="button" onClick={()=>openEdit(item)} disabled={!canManage||opening} title="Editar item" aria-label={`Editar ${item.nome}`}><Edit3 size={17}/></button></td></tr>)}
    </tbody></table></div>}
   {itemsQuery.isSuccess&&items.length>0&&<div className="pv-list-pagination"><span>Página {currentPage} de {pages} · {items.length} itens</span><div><button type="button" className="icon-button" aria-label="Página anterior" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}><ChevronLeft size={18}/></button><button type="button" className="icon-button" aria-label="Próxima página" disabled={currentPage>=pages} onClick={()=>setPage(currentPage+1)}><ChevronRight size={18}/></button></div></div>}
  </section>
  <Modal open={modalOpen} title={`${editing?"Editar":"Novo"} ${typeName(form.tipo)}`} subtitle={editing?"Atualize o cadastro e consulte o histórico de precificação.":"Defina os dados comerciais e operacionais do item."} onClose={closeModal} size="lg" drawer icon={itemIcon}
   footer={<><button className="ghost-button" type="button" onClick={closeModal} disabled={mutation.isPending}>Cancelar</button><button className="primary-button" type="submit" form="catalog-item-form" disabled={mutation.isPending||!canManage}>{mutation.isPending?"Salvando...":editing?"Salvar alterações":`Cadastrar ${typeName(form.tipo)}`}</button></>}>
   <form id="catalog-item-form" className="form-stack pv-registration-form pv-catalog-form" onSubmit={submit}>
    <InlineNotice tone="error">{formError}</InlineNotice>
    <p className="pv-required-note"><span>*</span> Campo obrigatório</p>
    <Section icon={Tag} tone="purple" title="Identificação" description="Dados que aparecem no catálogo e no PDV.">
     <div className="form-grid form-grid--2">
      <FormField label="Nome *" className="form-field--wide"><input className="form-control" value={form.nome} onChange={e=>updateField("nome",e.target.value)} required minLength={2} maxLength={180}/></FormField>
      <FormField label="Tipo"><StyledSelect className="form-control" aria-label="Tipo" value={form.tipo} disabled onChange={()=>{}}><option value="PRODUTO">Produto</option><option value="SERVICO">Serviço</option></StyledSelect></FormField>
      <FormField label="Categoria" hint={categoriesQuery.isError?"Não foi possível consultar as categorias.":!categories.length&&!categoriesQuery.isLoading?"Crie categorias em Configurações → Categorias.":undefined}><StyledSelect className="form-control" aria-label="Categoria" value={form.categoriaId} disabled={categoriesQuery.isLoading||categoriesQuery.isError} onChange={e=>updateField("categoriaId",e.target.value)}><option value="">Sem categoria</option>{form.categoriaId&&!categories.some(c=>c.id===form.categoriaId)&&<option value={form.categoriaId}>{editing?.categoria?.nome||"Categoria cadastrada"}</option>}{categories.map(c=><option key={c.id} value={c.id}>{categoryName(c)}</option>)}</StyledSelect></FormField>
      <FormField label="Código interno / SKU"><input className="form-control" value={form.codigoInterno} onChange={e=>updateField("codigoInterno",e.target.value)}/></FormField>
      <FormField label="Código de barras"><input className="form-control" value={form.codigoBarras} onChange={e=>updateField("codigoBarras",e.target.value)}/></FormField>
      <FormField label="Descrição" className="form-field--wide"><textarea className="form-control form-control--textarea" rows={3} value={form.descricao} onChange={e=>updateField("descricao",e.target.value)}/></FormField>
     </div>
    </Section>
    <Section icon={Calculator} tone="teal" title="Precificação" description="Preço e markup se atualizam entre si. Margem bruta sobre o preço de venda.">
     <div className="form-grid form-grid--2">
      <FormField label="Custo (R$)"><input className="form-control" type="number" min="0" step="0.01" value={form.custoReferencia} onChange={e=>handleCost(e.target.value)}/></FormField>
      <FormField label="Markup sobre custo (%)" hint="Ex.: custo 10 + markup 50% = venda 15."><input className="form-control" type="number" step="any" value={form.markupPercentual} onChange={e=>handleMarkup(e.target.value)}/></FormField>
      <FormField label="Preço de venda (R$)" className="form-field--wide"><input className="form-control pv-catalog-sale-input" type="number" min="0" step="0.01" value={form.precoVenda} onChange={e=>handlePrice(e.target.value)}/></FormField>
     </div>
     <div className="pv-catalog-pricing" aria-label="Resumo de precificação" aria-live="polite"><div data-tone={pricing.lucro<0?"negative":"success"}><span>Lucro bruto unitário</span><strong>{formatCurrency(pricing.lucro)}</strong></div><div data-tone="purple"><span>Markup</span><strong>{formatPercent(pricing.custo>0?pricing.markup:null)}</strong></div><div data-tone={pricing.margem<0?"negative":"blue"}><span>Margem bruta</span><strong>{formatPercent(pricing.preco>0?pricing.margem:null)}</strong></div></div>
     {pricing.lucro<0&&<div className="pv-catalog-price-warning">O preço de venda está abaixo do custo informado.</div>}
    </Section>
    {form.tipo==="PRODUTO"?<Section icon={Warehouse} tone="blue" title="Produto e estoque" description="Unidade de venda e controles de estoque.">
     <div className="form-grid form-grid--2">
      <FormField label="Unidade" className="form-field--wide" hint={editing?"Após saldo, lote ou histórico de venda, a unidade não pode ser alterada. Para ração a granel, o preço por quilograma exige unidade Quilograma.":"Para ração a granel vendida a R$/kg, selecione Quilograma."}><StyledSelect className="form-control" aria-label="Unidade" value={form.produto.unidade} onChange={e=>updateNested("produto","unidade",e.target.value)}>{unitOptions.map(([v,l])=><option key={v} value={v}>{l}</option>)}</StyledSelect></FormField>
      <FormField label="Marca"><input className="form-control" value={form.produto.marca} onChange={e=>updateNested("produto","marca",e.target.value)}/></FormField>
      <FormField label="Estoque mínimo"><input className="form-control" type="number" min="0" step="0.001" value={form.produto.estoqueMinimo} onChange={e=>updateNested("produto","estoqueMinimo",e.target.value)}/></FormField>
     </div>
     <div className="pv-catalog-checks">
      <CheckCard label="Controlar estoque" description="Baixar saldo quando houver venda." icon={Warehouse} checked={form.produto.controlaEstoque} onChange={v=>updateNested("produto","controlaEstoque",v)}/>
      <CheckCard label="Controlar lote" description="Indicado para medicamentos e vacinas." icon={Barcode} checked={form.produto.controlaLote} onChange={v=>updateNested("produto","controlaLote",v)}/>
      <CheckCard label="Controlar validade" description="Acompanhar vencimento de lotes." icon={CalendarClock} checked={form.produto.controlaValidade} onChange={v=>updateNested("produto","controlaValidade",v)}/>
     </div>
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
    {editing&&<Section icon={History} tone="slate" title="Histórico de precificação" description="Últimas alterações registradas pelo PointVet.">
     {editing.historicosPreco?.length?<div className="pv-catalog-history">{editing.historicosPreco.map(entry=><article key={entry.id}><div className="pv-catalog-history-head"><div><small>Preço de venda</small><strong>{formatCurrency(entry.precoVenda)}</strong></div><span>{formatDateTime(entry.createdAt)}</span></div><dl><div><dt>Custo</dt><dd>{formatCurrency(entry.custoReferencia)}</dd></div><div><dt>Markup</dt><dd>{formatPercent(entry.markupPercentual)}</dd></div><div><dt>Margem</dt><dd><Ratio value={entry.margemBrutaPercentual}/></dd></div><div><dt>Alterado por</dt><dd>{entry.usuario?.nome||"Sistema"}</dd></div></dl></article>)}</div>:<p className="pv-catalog-history-empty">Nenhuma alteração registrada.</p>}
    </Section>}
   </form>
  </Modal>
 </div>;
}
