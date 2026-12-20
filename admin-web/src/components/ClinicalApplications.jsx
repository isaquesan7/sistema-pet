import {useEffect,useRef,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {Link} from "react-router-dom";
import {Syringe,ShieldCheck,CalendarDays,CalendarClock,Plus,CheckCircle2,Warehouse,Package,ArrowRight,FlaskConical} from "lucide-react";
import api,{getApiErrorMessage} from "../lib/api.js";
import {getSelectedCompanyId} from "../lib/storage.js";
import {formatCurrency,formatDateTime} from "../lib/formatters.js";
import {useAuth} from "../context/AuthContext.jsx";
import Modal from "./Modal.jsx";
import StyledSelect from "./StyledSelect.jsx";
import FormField from "./FormField.jsx";
import InlineNotice from "./InlineNotice.jsx";
import "../clinical-applications.css";

const names={VACINA:["Vacinas","vacina","vacinas"],VERMIFUGO:["Vermífugos","vermífugo","vermifugacoes"]};
const normal=s=>String(s||"").normalize("NFD").replace(/\p{Diacritic}/gu,"").trim().toLowerCase();
const match=(c,kind)=>c.ativo!==false&&c.tipo==="PRODUTO"&&(kind==="VACINA"?["vacina","vacinas"]:["vermifugo","vermifugos"]).includes(normal(c.nome));
const localDateTime=date=>new Date(+date-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
const calendarDate=value=>value?String(value).slice(0,10).split("-").reverse().join("/"):"—";
const rawDay=value=>value?String(value).slice(0,10):"";
const opt=(value,label)=> <option key={value} value={value}>{label}</option>;
const allUnits={UNIDADE:"unidade",QUILOGRAMA:"kg",GRAMA:"g",LITRO:"L",MILILITRO:"mL",PACOTE:"pacote",CAIXA:"caixa"};
const planStatus=p=>p.confirmadaEm?"Aplicada":p.atendimento.status==="CANCELADO"?"Cancelada":p.atendimento.status==="FINALIZADO"?"Encerrada sem aplicação":"Agendada";
const tone=p=>p.confirmadaEm?"badge--success":p.atendimento.status==="CANCELADO"?"badge--danger":p.atendimento.status==="FINALIZADO"?"badge--muted":"badge--warning";
const zeroForm=(user,mode="AGORA",plan=null)=>({modo:mode,itemCatalogoId:plan?.itemCatalogoId||"",comandaItemPendenteId:"",responsavelId:plan?.responsavelId||user||"",data:localDateTime(new Date(Date.now()+(mode==="AGENDAR"?3600000:0))),loteProdutoId:"",numeroLote:"",dataValidade:"",dose:"",via:"",local:"",fabricante:"",principioAtivo:"",proximaDose:"",observacoes:plan?.observacoes||"",consumirEstoque:false,quantidadeEstoque:"1"});
const uuid=()=>crypto.randomUUID();
function PanelHeading({icon:Icon,title,subtitle,action}){return <header className="pv-ca-panel-heading"><span className="pv-ca-icon"><Icon size={22}/></span><div><h2>{title}</h2><p>{subtitle}</p></div>{action}</header>;}

export default function ClinicalApplications({kind,detail,orgId,companyId,canEdit,refresh,onDraft,onBusy}){
 const {user,hasPermission}=useAuth(),qc=useQueryClient();
 const [title,singular,path]=names[kind],Icon=kind==="VACINA"?Syringe:ShieldCheck;
 const queryKey=["clinic-applications",orgId,companyId,detail.id,kind];
 const query=useQuery({queryKey,enabled:canEdit,queryFn:async()=>(await api.get(`/consultorio/atendimentos/${detail.id}/aplicacoes/${path}/contexto`)).data.dados});
 const context=query.data||{produtos:[],servicos:[],pendenciasPDV:[],responsaveis:[],agendamentos:[]};
 const options=[...(context.servicos||[]),...(context.produtos||[])];
 const [form,setForm]=useState(null),[confirmPlan,setConfirmPlan]=useState(false),[quick,setQuick]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[quickNotice,setQuickNotice]=useState("");
 const requestRef=useRef(null),lock=useRef(false);
 const plan=detail.aplicacaoAgendada?.tipo===kind?detail.aplicacaoAgendada:null;
 const canApply=canEdit&&["AGUARDANDO","EM_ATENDIMENTO"].includes(detail.status);
 const records=kind==="VACINA"?detail.vacinas||[]:detail.vermifugacoes||[];
 const selection=options.find(x=>x.id===form?.itemCatalogoId),product=selection?.produto;
 const linkedService=selection?.tipo==="SERVICO"?selection:null;
 const pending=(context.pendenciasPDV||[]).filter(x=>x.itemCatalogoId===linkedService?.id);
 const pendingElsewhere=!pending.length&&context.pendenciasOutrasComandas?.includes(linkedService?.id);
 const pendingId=form?.comandaItemPendenteId|| (pending.length===1?pending[0].id:"");
 const selectedPending=pending.find(x=>x.id===pendingId);
 const tracked=product?.controlaLote||product?.controlaValidade;
 const selectedLot=product?.lotes?.find(l=>l.id===form?.loteProdutoId);
 useEffect(()=>{onDraft?.(Boolean(form));return()=>onDraft?.(false)},[Boolean(form),onDraft]);
 useEffect(()=>{onBusy?.(busy);return()=>onBusy?.(false)},[busy,onBusy]);
 function change(key,value){if(lock.current||requestRef.current)return;setForm(f=>({...f,[key]:value}));setError("");}
 function open(isPlan=false){
  const f=zeroForm(user?.id,canApply?"AGORA":"AGENDAR",isPlan?plan:null);
  const chosen=options.find(p=>p.id===f.itemCatalogoId)||options.find(p=>p.tipo==="SERVICO"&&p.produtoId===f.itemCatalogoId);
  if(chosen){f.itemCatalogoId=chosen.id;f.consumirEstoque=chosen.tipo==="SERVICO";f.fabricante=chosen.produto.marca||"";f.quantidadeEstoque=String(chosen.quantidadeEstoque||1);}
  setConfirmPlan(isPlan);setForm(f);setError("");setNotice("");setQuickNotice("");requestRef.current=null;void query.refetch();
 }
 function close(){
  if(lock.current)return;
  if(requestRef.current&&!window.confirm("A operação pode ter sido gravada. Consulte a lista antes de iniciar outra. Deseja fechar?"))return;
  setForm(null);setQuick(false);setError("");requestRef.current=null;
 }
 function chooseProduct(id,source=options){
  if(requestRef.current)return;
  const chosen=source.find(p=>p.id===id);
  setQuickNotice("");setForm(f=>({...f,itemCatalogoId:id,comandaItemPendenteId:"",loteProdutoId:"",numeroLote:"",dataValidade:"",fabricante:chosen?.produto?.marca||"",consumirEstoque:chosen?.tipo==="SERVICO",quantidadeEstoque:String(chosen?.quantidadeEstoque||1)}));
 }
 function chooseLot(id){
  if(requestRef.current)return;
  const l=product?.lotes?.find(x=>x.id===id);
  setForm(f=>({...f,loteProdutoId:id,numeroLote:l?.numeroLote||"",dataValidade:rawDay(l?.dataValidade)}));
 }
 function switchMode(mode){
  if(requestRef.current)return;
  setForm(f=>({...f,modo:mode,data:localDateTime(new Date(Date.now()+(mode==="AGENDAR"?3600000:0))),loteProdutoId:"",numeroLote:"",dataValidade:""}));
 }
 const scheduling=form?.modo==="AGENDAR";
 const quantity=Number(form?.quantidadeEstoque);
 const hasValidLot=!form?.consumirEstoque||!tracked||Boolean(selectedLot);
 const valid=Boolean(form&&selection&&context.responsaveis.some(r=>r.id===form.responsavelId)&&form.data&&(scheduling||(!pendingElsewhere&&(!pending.length||selectedPending)&&(!form.consumirEstoque||(quantity>0&&Number.isFinite(quantity)))&&hasValidLot&&(!tracked||form.numeroLote)&&(!product?.controlaValidade||form.dataValidade))));
 async function submit(){
  if(lock.current||(!valid&&!requestRef.current))return;
  if(getSelectedCompanyId()!==companyId||!canEdit){setError("Confira o CNPJ e a permissão.");return;}
  if(!requestRef.current){
   const date=new Date(form.data);
   if(!Number.isFinite(+date)||(scheduling?date<=new Date():date>new Date(Date.now()+60000))){setError(scheduling?"Selecione uma data futura.":"A aplicação não pode ter data futura.");return;}
   const payload={chaveAplicacao:uuid(),itemCatalogoId:confirmPlan?plan.itemCatalogoId:form.itemCatalogoId,tipoSelecao:linkedService?"SERVICO":"PRODUTO",responsavelId:form.responsavelId,observacoes:form.observacoes||null};
   Object.assign(payload,scheduling?{tipo:kind,agendadoPara:date.toISOString()}:{aplicadaEm:date.toISOString(),comandaItemPendenteId:selectedPending?.id||null,loteProdutoId:form.loteProdutoId||null,numeroLote:form.numeroLote||null,dataValidade:form.dataValidade||null,dose:form.dose||null,proximaDose:form.proximaDose||null,consumirEstoque:Boolean(form.consumirEstoque),quantidadeEstoque:form.consumirEstoque?quantity:1,confirmarAgendamento:confirmPlan,...(kind==="VACINA"?{via:form.via||null,local:form.local||null,fabricante:form.fabricante||null}:{principioAtivo:form.principioAtivo||null})});
   requestRef.current={payload,scheduling};
  }
  const request=requestRef.current;
  lock.current=true;setBusy(true);setError("");
  try{
   const result=await api.post(`/consultorio/atendimentos/${detail.id}/${request.scheduling?"aplicacoes/agendar":path}`,request.payload);
   if(!(request.scheduling?result.data.agendamento?.id:result.data[kind==="VACINA"?"vacina":"vermifugacao"]?.id))throw Error("Não foi possível confirmar o registro.");
   requestRef.current=null;setForm(null);
   setNotice(request.scheduling?"Aplicação agendada. O estoque não foi movimentado.":"Aplicação registrada com sucesso.");
   await Promise.allSettled([refresh(),qc.invalidateQueries({queryKey:["clinic-applications"]}),qc.invalidateQueries({queryKey:["stock-products"]}),qc.invalidateQueries({queryKey:["stock-summary"]}),qc.invalidateQueries({queryKey:["pdv-command-detail"]}),qc.invalidateQueries({queryKey:["pdv-comandas"]})]);
  }catch(e){
   // Server validation errors reject the transaction. Transport/5xx is ambiguous: retain the exact key/payload for safe retry.
   if(e.response?.status>=400&&e.response?.status<500&&e.response.status!==408){requestRef.current=null;void query.refetch();}
   setError(getApiErrorMessage(e,"Não foi possível confirmar a operação.")+(requestRef.current?" Confira a lista ou tente confirmar novamente sem modificar os dados.":""));
  }finally{lock.current=false;setBusy(false);}
 }
 const frozen=busy||Boolean(requestRef.current);
 return <div className="pv-ca-root">
  <section className="panel pv-ca-panel"><PanelHeading icon={Icon} title={title} subtitle="Aplicações registradas neste atendimento." action={canEdit&&<button type="button" className="primary-button" onClick={()=>open()} disabled={query.isLoading||query.isError||busy}><Plus size={17}/>Nova aplicação</button>}/>
   {notice&&<InlineNotice tone="success">{notice}</InlineNotice>}
   {query.isError&&<InlineNotice tone="error">Não foi possível consultar as aplicações e responsáveis. <button type="button" className="secondary-button" onClick={()=>query.refetch()}>Tentar novamente</button></InlineNotice>}
   {plan&&!plan.confirmadaEm&&detail.status!=="CANCELADO"&&detail.status!=="FINALIZADO"&&<div className="pv-ca-planned"><CalendarClock size={23}/><div><strong>Aplicação programada: {plan.nomeProduto}</strong><small>{formatDateTime(detail.agendadoPara)} · {plan.responsavelNome}</small><small>{detail.status==="AGUARDANDO"?"Inicie o atendimento antes de confirmar a aplicação.":"Confirme somente depois de realizar a aplicação."}</small></div>{canApply&&detail.status==="EM_ATENDIMENTO"&&<button type="button" className="secondary-button" disabled={query.isLoading||query.isError} onClick={()=>open(true)}><CheckCircle2 size={16}/>Confirmar aplicação</button>}</div>}
   {records.length?<div className="pv-ca-records">{records.map(v=><article className="pv-ca-record" key={v.id}><span className="pv-ca-icon is-green"><Icon size={20}/></span><div><div className="pv-ca-record-head"><strong>{kind==="VACINA"?v.nomeVacina:v.produto}</strong><span className="badge badge--success">Aplicada</span></div><p>{formatDateTime(v.aplicadaEm)} · {v.registroAplicacao?.responsavelNome||"Responsável não registrado"}</p><div className="pv-ca-details"><span>Lote: <b>{v.numeroLote||"—"}</b></span><span>Validade: <b>{calendarDate(v.dataValidade)}</b></span><span>Dose: <b>{v.dose||"—"}</b></span><span>Próxima dose: <b>{calendarDate(v.proximaDose)}</b></span>{v.registroAplicacao&&<span>Estoque: <b>{v.registroAplicacao.consumirEstoque?"Baixado":"Sem movimentação"}</b></span>}</div>{v.observacoes&&<p className="pv-ca-notes">{v.observacoes}</p>}</div></article>)}</div>:<div className="empty-state pv-ca-empty"><Icon size={28}/><strong>Nenhuma aplicação registrada</strong><p>As aplicações realizadas aparecerão aqui.</p></div>}
  </section>
  {canEdit&&<section className="panel pv-ca-panel"><PanelHeading icon={CalendarDays} title="Aplicações programadas" subtitle="Últimos 50 agendamentos deste pet no CNPJ atual."/>
   {query.isLoading?<div className="loading-state">Carregando agenda...</div>:query.isError?<p>Agenda indisponível.</p>:context.agendamentos.length?<div className="pv-ca-records">{context.agendamentos.map(p=><article key={p.id} className="pv-ca-schedule"><span className="pv-ca-icon"><CalendarDays size={20}/></span><div><strong>{p.nomeProduto}</strong><p>{formatDateTime(p.atendimento.agendadoPara)} · {p.responsavelNome}</p></div><span className={"badge "+tone(p)}>{planStatus(p)}</span>{p.atendimento.id!==detail.id&&<Link className="secondary-button" to={`/consultorio/atendimentos/${p.atendimento.id}/${kind==="VACINA"?"vacinas":"vermifugos"}`}>Abrir atendimento <ArrowRight size={15}/></Link>}</article>)}</div>:<div className="mini-empty">Nenhuma aplicação programada.</div>}
  </section>}
  {form&&<Modal open title={confirmPlan?"Confirmar aplicação":"Nova aplicação"} subtitle={`${singular[0].toUpperCase()+singular.slice(1)} · ${detail.pet?.nome||"Paciente"}`} icon={Icon} size="lg" onClose={close} footer={<><button type="button" className="secondary-button" disabled={busy} onClick={close}>Cancelar</button><button type="button" className="primary-button" disabled={busy||(!valid&&!requestRef.current)||quick} onClick={submit}>{busy?"Confirmando...":scheduling?"Agendar aplicação":"Registrar aplicação"}</button></>}>
   {error&&<InlineNotice tone="error">{error}</InlineNotice>}
   <fieldset className="pv-ca-fieldset" disabled={frozen}>
    {!confirmPlan&&<div className="pv-ca-mode"><label className={form.modo==="AGORA"?"selected":""}><input type="radio" name="modo-aplicacao" checked={!scheduling} disabled={!canApply} onChange={()=>switchMode("AGORA")}/><Syringe size={20}/><span><strong>Aplicar agora</strong><small>Registrar dose realizada</small></span></label><label className={scheduling?"selected":""}><input type="radio" name="modo-aplicacao" checked={scheduling} onChange={()=>switchMode("AGENDAR")}/><CalendarClock size={20}/><span><strong>Agendar aplicação</strong><small>Reservar horário futuro</small></span></label></div>}
    <div className="pv-ca-product-row"><FormField label={`Aplicação · ${singular} *`}><StyledSelect className="form-control" disabled={confirmPlan} value={form.itemCatalogoId} onChange={e=>chooseProduct(e.target.value)}>{opt("","Selecione o serviço ou produto")}{Boolean(context.servicos?.length)&&<optgroup label="Serviços de aplicação">{context.servicos.map(p=>opt(p.id,`${p.nome} · ${formatCurrency(p.precoVenda)}`))}</optgroup>}{Boolean(context.produtos?.length)&&<optgroup label="Produtos de revenda">{context.produtos.map(p=>opt(p.id,p.nome))}</optgroup>}</StyledSelect></FormField>{hasPermission("catalogo.gerenciar")&&!confirmPlan&&<button type="button" className="secondary-button pv-ca-add" aria-label={"Cadastrar "+singular} title={"Cadastrar "+singular} onClick={()=>setQuick(true)}><Plus size={19}/></button>}</div>
    {hasPermission("catalogo.gerenciar")&&!confirmPlan&&<div className="pv-ca-catalog-link"><a href="/catalogo" target="_blank" rel="noopener noreferrer"><Plus size={14}/> Cadastrar ou vincular serviço</a><button type="button" className="ghost-button" onClick={()=>query.refetch()} disabled={query.isFetching}>Atualizar lista</button></div>}
    {quickNotice&&<InlineNotice tone="info">{quickNotice}</InlineNotice>}
    {!options.length&&!quickNotice&&<InlineNotice tone="info">Nenhum serviço de aplicação ou produto de revenda ativo para {singular}. Cadastre um serviço com um insumo de categoria {singular}, ou um produto de revenda.</InlineNotice>}
    <div className="form-grid form-grid--2"><FormField label={scheduling?"Data e hora agendadas *":"Data e hora da aplicação *"}><input className="form-control" type="datetime-local" value={form.data} onChange={e=>change("data",e.target.value)}/></FormField><FormField label="Responsável *"><StyledSelect className="form-control" value={form.responsavelId} onChange={e=>change("responsavelId",e.target.value)}>{opt("","Selecione o responsável")}{context.responsaveis.map(r=>opt(r.id,r.nome))}</StyledSelect></FormField></div>
    {linkedService&&<div className="pv-ca-service-choice"><span className="pv-ca-icon"><Syringe size={21}/></span><div><strong>{linkedService.nome}</strong><small>Insumo principal: {linkedService.nomeProduto}</small><small>{scheduling?"Cobrança e baixa somente na execução.":"A confirmação registra a aplicação e consome os insumos do serviço."}</small></div><strong>{formatCurrency(selectedPending?.valorTotal??linkedService.precoVenda)}</strong></div>}
    {linkedService&&!scheduling&&pending.length>0&&<div className="pv-ca-pending"><FormField label="Lançamento pendente no PDV *"><StyledSelect className="form-control" value={pendingId} onChange={e=>change("comandaItemPendenteId",e.target.value)}>{opt("","Selecione a comanda pendente")}{pending.map(p=>opt(p.id,`Comanda #${p.numero} · ${formatCurrency(p.valorTotal)}`))}</StyledSelect></FormField><small>O valor já lançado será reaproveitado. Nenhuma cobrança será duplicada.</small></div>}
    {linkedService&&!scheduling&&pendingElsewhere&&<InlineNotice tone="warning">Existe um lançamento pendente em outra comanda deste pet. Peça à recepção para cancelar ou relançar o serviço na comanda deste atendimento antes de confirmar.</InlineNotice>}
    {selection&&!linkedService&&<InlineNotice tone="info">Produto de revenda: este registro não lança cobrança nem movimenta estoque. Efetue a venda no PDV.</InlineNotice>}
    {scheduling?<InlineNotice tone="info">O horário será reservado na agenda do consultório (30 minutos). Nenhuma dose ou baixa de estoque será registrada antes da aplicação.</InlineNotice>:<>
    {product&&<div className="pv-ca-stock"><div className="pv-ca-stock-title"><Warehouse size={21}/><div><strong>{linkedService?"Insumo e estoque":"Produto e rastreabilidade"}</strong><small>{product.controlaEstoque?`Saldo atual: ${Number(product.estoque?.quantidade||0).toLocaleString("pt-BR")} ${allUnits[product.unidade]||product.unidade}`:"Produto sem controle de estoque"}</small></div></div>
     {linkedService&&<label className="check-card"><input type="checkbox" checked disabled/><span><strong>Baixar insumos na aplicação</strong><small>Consumo obrigatório. A cobrança não fará nova baixa.</small></span></label>}
     {form.consumirEstoque&&<FormField label="Quantidade de estoque *"><input className="form-control" type="number" min="0.001" step="0.001" readOnly={Boolean(linkedService)} value={form.quantidadeEstoque} onChange={e=>change("quantidadeEstoque",e.target.value)}/></FormField>}
     {Boolean(product.lotes?.length||tracked)&&<FormField label={form.consumirEstoque&&tracked?"Lote do estoque *":"Lote do estoque"}><StyledSelect className="form-control" value={form.loteProdutoId} onChange={e=>chooseLot(e.target.value)}>{opt("",form.consumirEstoque&&tracked?"Selecione o lote":"Informar lote manualmente")}{(product.lotes||[]).filter(l=>!form.consumirEstoque||Number(l.quantidadeAtual)>0&&(!l.dataValidade||rawDay(l.dataValidade)>=context.hoje)&&(!product.controlaValidade||l.dataValidade)).map(l=>opt(l.id,`${l.numeroLote} · ${calendarDate(l.dataValidade)} · saldo ${Number(l.quantidadeAtual)}`))}</StyledSelect></FormField>}
     {tracked&&form.consumirEstoque&&!product.lotes?.some(l=>Number(l.quantidadeAtual)>0&&(!l.dataValidade||rawDay(l.dataValidade)>=context.hoje)&&(!product.controlaValidade||l.dataValidade))&&<InlineNotice tone="warning">Não há lote disponível. Registre a entrada de mercadoria no Estoque antes de consumir.</InlineNotice>}
     <div className="form-grid form-grid--2"><FormField label={tracked?"Número do lote *":"Número do lote"}><input className="form-control" readOnly={Boolean(selectedLot)} value={form.numeroLote} onChange={e=>change("numeroLote",e.target.value)}/></FormField><FormField label={product.controlaValidade?"Validade *":"Validade"}><input className="form-control" type="date" readOnly={Boolean(selectedLot)} value={form.dataValidade} onChange={e=>change("dataValidade",e.target.value)}/></FormField></div></div>}
    <div className="form-grid form-grid--2"><FormField label="Dose administrada"><input className="form-control" value={form.dose} onChange={e=>change("dose",e.target.value)}/></FormField>{kind==="VACINA"?<><FormField label="Fabricante"><input className="form-control" value={form.fabricante} onChange={e=>change("fabricante",e.target.value)}/></FormField><FormField label="Via de administração"><input className="form-control" value={form.via} onChange={e=>change("via",e.target.value)}/></FormField><FormField label="Local de aplicação"><input className="form-control" value={form.local} onChange={e=>change("local",e.target.value)}/></FormField></>:<FormField label="Princípio ativo"><input className="form-control" value={form.principioAtivo} onChange={e=>change("principioAtivo",e.target.value)}/></FormField>}<FormField label="Próxima dose (lembrete no histórico)"><input className="form-control" type="date" value={form.proximaDose} onChange={e=>change("proximaDose",e.target.value)}/></FormField></div></>}
    <FormField label="Observações"><textarea className="form-control" rows={3} maxLength={10000} value={form.observacoes} onChange={e=>change("observacoes",e.target.value)}/></FormField>
   </fieldset>
  </Modal>}
  {quick&&<QuickApplicationProduct kind={kind} companyId={companyId} onClose={()=>setQuick(false)} onSaved={async (id,internal)=>{setQuick(false);const result=await query.refetch();const next=[...(result.data?.servicos||[]),...(result.data?.produtos||[])];if(internal){chooseProduct("",next);setQuickNotice("Insumo cadastrado. Vincule-o a um serviço no catálogo e atualize esta lista.");}else chooseProduct(id,next);void qc.invalidateQueries({queryKey:["clinic-catalog"]});void qc.invalidateQueries({queryKey:["catalog-items"]});}}/>}
 </div>;
}
function QuickApplicationProduct({kind,companyId,onClose,onSaved}){
 const singular=names[kind][1],qc=useQueryClient(),{hasPermission}=useAuth();
 const categories=useQuery({queryKey:["clinic-product-categories",companyId],queryFn:async()=>(await api.get("/catalogo/categorias",{params:{tipo:"PRODUTO"}})).data.dados||[]});
 const eligible=(categories.data||[]).filter(c=>match(c,kind));
 const [form,setForm]=useState({nome:"",categoriaId:"",marca:"",custo:"",preco:"",somenteInsumo:true,controlaEstoque:true,controlaLote:true,controlaValidade:true,unidade:"UNIDADE"});
 const [busy,setBusy]=useState(false),[error,setError]=useState("");const lock=useRef(false);
 const categoryId=eligible.some(c=>c.id===form.categoriaId)?form.categoriaId:eligible[0]?.id||"";
 const field=(k,v)=>setForm(f=>({...f,[k]:v}));
 const allowed=()=>hasPermission("catalogo.gerenciar")&&getSelectedCompanyId()===companyId;
 async function addCategory(){
  if(lock.current||!allowed())return;lock.current=true;setBusy(true);setError("");
  try{const r=await api.post("/catalogo/categorias",{tipo:"PRODUTO",nome:kind==="VACINA"?"Vacina":"Vermífugo"});await categories.refetch();field("categoriaId",r.data.categoria.id);void qc.invalidateQueries({queryKey:["categories"]});}
  catch(e){setError(getApiErrorMessage(e));}finally{lock.current=false;setBusy(false);}
 }
 async function save(){
  if(lock.current||!allowed()||!categoryId)return;lock.current=true;setBusy(true);setError("");
  try{const r=await api.post("/catalogo/itens",{tipo:"PRODUTO",nome:form.nome.trim(),categoriaId:categoryId,custoReferencia:Number(form.custo),...(form.somenteInsumo?{}:{precoVenda:Number(form.preco)}),produto:{marca:form.marca||null,unidade:form.unidade,somenteInsumo:form.somenteInsumo,controlaEstoque:form.controlaEstoque,controlaLote:form.controlaLote,controlaValidade:form.controlaValidade,estoqueMinimo:0}});if(!r.data.item?.id)throw Error("Cadastro não confirmado.");await onSaved(r.data.item.id,form.somenteInsumo);}
  catch(e){setError(getApiErrorMessage(e));}finally{lock.current=false;setBusy(false);}
 }
 const valid=Boolean(categoryId&&form.nome.trim().length>=2&&form.custo!==""&&Number(form.custo)>=0&&(form.somenteInsumo||(form.preco!==""&&Number(form.preco)>=0)));
 return <Modal open title={"Cadastrar "+singular} subtitle="Novo produto do catálogo · sem entrada inicial de estoque." size="md" icon={form.somenteInsumo?FlaskConical:Package} onClose={()=>{if(!busy)onClose()}} footer={<><button className="secondary-button" disabled={busy} onClick={onClose}>Cancelar</button><button className="primary-button" disabled={!valid||busy} onClick={save}>{busy?"Salvando...":"Cadastrar produto"}</button></>}>
  {error&&<InlineNotice tone="error">{error}</InlineNotice>}
  <fieldset className="pv-ca-fieldset" disabled={busy}>
   <FormField label="Nome do produto *"><input className="form-control" maxLength={180} value={form.nome} onChange={e=>field("nome",e.target.value)}/></FormField>
   <div className="pv-ca-product-row"><FormField label="Categoria *"><StyledSelect className="form-control" value={categoryId} onChange={e=>field("categoriaId",e.target.value)}>{opt("","Sem categoria disponível")}{eligible.map(c=>opt(c.id,c.nome))}</StyledSelect></FormField>{!categories.isLoading&&!categories.isError&&!eligible.length&&<button type="button" className="secondary-button" onClick={addCategory}><Plus size={17}/>Criar categoria</button>}</div>
   {categories.isError&&<InlineNotice tone="error">Não foi possível carregar categorias. <button type="button" onClick={()=>categories.refetch()}>Tentar novamente</button></InlineNotice>}
   <label className="check-card"><input type="checkbox" checked={form.somenteInsumo} onChange={e=>setForm(f=>({...f,somenteInsumo:e.target.checked,controlaEstoque:e.target.checked||f.controlaEstoque,preco:""}))}/><span><strong>Somente insumo</strong><small>Desmarque para cadastrar um produto de revenda.</small></span></label>
   <div className="form-grid form-grid--2"><FormField label="Custo (R$) *"><input className="form-control" type="number" min="0" step=".01" value={form.custo} onChange={e=>field("custo",e.target.value)}/></FormField>{!form.somenteInsumo&&<FormField label="Preço de venda (R$) *"><input className="form-control" type="number" min="0" step=".01" value={form.preco} onChange={e=>field("preco",e.target.value)}/></FormField>}<FormField label="Marca"><input className="form-control" value={form.marca} onChange={e=>field("marca",e.target.value)}/></FormField><FormField label="Unidade"><StyledSelect className="form-control" value={form.unidade} onChange={e=>field("unidade",e.target.value)}>{Object.entries(allUnits).map(([v,l])=>opt(v,l))}</StyledSelect></FormField></div>
   {form.somenteInsumo&&<InlineNotice tone="info">Insumo de uso interno. Informe apenas o custo; o preço de venda é definido no serviço de aplicação vinculado.</InlineNotice>}
   <label className="check-card"><input type="checkbox" checked={form.controlaEstoque} disabled={form.somenteInsumo} onChange={e=>setForm(f=>({...f,controlaEstoque:e.target.checked,controlaLote:e.target.checked&&f.controlaLote,controlaValidade:e.target.checked&&f.controlaValidade}))}/><span>Controlar estoque</span></label>
   <label className="check-card"><input type="checkbox" disabled={!form.controlaEstoque} checked={form.controlaLote} onChange={e=>setForm(f=>({...f,controlaLote:e.target.checked,controlaValidade:e.target.checked&&f.controlaValidade}))}/><span>Controlar lote</span></label>
   <label className="check-card"><input type="checkbox" disabled={!form.controlaLote} checked={form.controlaValidade} onChange={e=>field("controlaValidade",e.target.checked)}/><span>Controlar validade</span></label>
   <InlineNotice tone="info">O código interno será gerado pelo sistema. Para adicionar quantidade e lote ao estoque, registre uma entrada na página de Estoque.</InlineNotice>
  </fieldset>
 </Modal>;
}
