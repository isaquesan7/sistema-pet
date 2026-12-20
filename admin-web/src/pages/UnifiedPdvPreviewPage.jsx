import Modal from "../components/Modal.jsx";
import InlineNotice from "../components/InlineNotice.jsx";
import {getSelectedCompanyId} from "../lib/storage.js";
import StyledSelect from "../components/StyledSelect.jsx";
/** PDV Unificado: preparação e fechamento manual restrito por autorização do servidor. */
import {useEffect,useRef,useState} from "react";
import {sanitizePdvQuantity,stepPdvQuantity} from "../lib/pdvQuantity.js";
import {useQuery,useMutation,useQueryClient} from "@tanstack/react-query";
import {Plus,Minus,Trash2,ShieldCheck,Search} from "lucide-react";
import api,{getApiErrorMessage} from "../lib/api.js";
import {formatCurrency} from "../lib/formatters.js";
import {buildUnifiedDraftPayload,unifiedScopedQueryKey,visibleUnifiedClients,rehydrateUnifiedDraft,addUnifiedCatalogItem,initialPetForUnifiedService,updateUnifiedLine,removeUnifiedLine,unifiedPrecloseMessages} from "../lib/unifiedDraft.js";
import {isBulkWeightProduct,stockUnitLabel,bulkGrams,bulkTotalCents,bulkFromGrams,bulkFromAmount,bulkScaleCheck} from "../lib/unifiedBulk.js";
import {manualPaymentForms,defaultManualPayment,previewManualAllocation,previewManualReceipt} from "../lib/unifiedManualAllocation.js";
import {useAuth} from "../context/AuthContext.jsx";
import PdvSaleLayout,{PdvProductCard,PdvEmptyCart,PdvCustomerPicker,PdvTotals,PdvPaymentSection,PdvCheckoutButton} from "../components/PdvSaleLayout.jsx";
import "../clients.css";
export default function UnifiedPdvPreviewPage({openDraftId=null,initialClientId=null,initialPetId=null,onReturn}){
 const {selectedOrganization}=useAuth();
 return <UnifiedPdvWorkspace key={selectedOrganization?.id||"sem-organizacao"} openDraftId={openDraftId} initialClientId={initialClientId} initialPetId={initialPetId} onReturn={onReturn}/>;
}
function UnifiedPdvWorkspace({openDraftId,initialClientId,initialPetId,onReturn}){
 const {selectedOrganization,selectedCompany,hasPermission}=useAuth();
 const scopedKey=(name,...details)=>unifiedScopedQueryKey(name,selectedOrganization?.id,selectedCompany?.id,...details);
 const [motivoCancelar,setMotivoCancelar]=useState("Revisão da comanda");
 const queryClient=useQueryClient();
 const [draft,setDraft]=useState(null);
 const restoredId=useRef(null);
 const paymentSectionRef=useRef(null);
 const [savedNotice,setSavedNotice]=useState("");
 const [confirmExecution,setConfirmExecution]=useState(null);
 const [saleDone,setSaleDone]=useState(false);
 const [pilotScopeNotice,setPilotScopeNotice]=useState("");
 const [localChanges,setLocalChanges]=useState(false);
 const [clientSearch,setClientSearch]=useState(""),[clientId,setClientId]=useState("");
 const [selectedClient,setSelectedClient]=useState(null);
 const [search,setSearch]=useState(""),[lines,setLines]=useState([]);
 const hasBulkErrors=lines.some(row=>Boolean(row.erroEntradaGranel));
 // Apenas estimativa local para orientar o balcão; a conferência oficial continua na API.
 const estimatedCents=lines.reduce((total,row)=>total+(isBulkWeightProduct(row)?bulkTotalCents(row):Math.round(Number(row.preco)*Number(row.quantidade)*100)),0);
 const hasValidEstimate=lines.length>0&&!hasBulkErrors&&Number.isSafeInteger(estimatedCents)&&estimatedCents>=0;
 const nextLineId=useRef(0);
 const eligibility=useQuery({queryKey:scopedKey("unified-eligibility"),queryFn:async()=>(await api.get("/pdv-unificado/disponibilidade")).data.dados});
 const readiness=useQuery({
  queryKey:scopedKey("unified-pilot-readiness"),
  enabled:Boolean(selectedOrganization?.id&&selectedCompany?.id),
  queryFn:async()=>(await api.get("/pdv-unificado/prontidao-piloto")).data.dados,
  retry:false,
 });
 const messages={
  PREFERENCIA_UNIFICADA_DESATIVADA:"Ativar o PDV Unificado Inteligente na organização.",
  MENOS_DE_DOIS_CNPJS_ATIVOS:"São necessários dois CNPJs ativos nesta organização.",
  ACESSO_INCOMPLETO_AOS_CNPJS:"O usuário não possui acesso ao PDV em todos os CNPJs da organização.",
  CAIXA_NAO_ABERTO_EM_TODOS_CNPJS:"Abrir um caixa próprio para cada CNPJ.",
  SUPERVISOR_ESTORNO_AUSENTE:"Definir um supervisor ativo com permissão para estornar em cada CNPJ.",
  ALLOWLIST_EMPRESA_INCOMPLETA:"A autorização no Railway ainda não contempla todos os CNPJs necessários.",
  CHECKOUT_MANUAL_DESATIVADO:"O registro de vendas conjuntas continua bloqueado no servidor.",
 };
 const enabled=Boolean(eligibility.data?.preferenciaUnificado);
 const manualCheckoutEnabled=Boolean(eligibility.data?.checkoutUnificadoDisponivel);
 const manualReversalEnabled=Boolean(eligibility.data?.estornoUnificadoDisponivel);
 const clients=useQuery({queryKey:scopedKey("unified-clients",clientSearch),enabled,queryFn:async()=>(await api.get("/clientes",{params:{busca:clientSearch,limite:30}})).data.dados||[]});
 useEffect(()=>{if(initialClientId){setClientId(initialClientId);setClientSearch("");}},[initialClientId]);
 const clientDetails=useQuery({queryKey:scopedKey("unified-client-pets",clientId),enabled:enabled&&Boolean(clientId),queryFn:async()=>(await api.get(`/clientes/${clientId}`)).data.cliente});
 useEffect(()=>{if(clientDetails.data?.id===clientId)setSelectedClient(clientDetails.data);},[clientDetails.data,clientId]);
 const catalog=useQuery({queryKey:scopedKey("unified-catalog",search),enabled,queryFn:async()=>(await api.get("/pdv-unificado/catalogo",{params:{busca:search}})).data.dados||[]});
 const draftList=useQuery({queryKey:scopedKey("unified-drafts"),enabled,queryFn:async()=>(await api.get("/pdv-unificado/rascunhos")).data.dados||[]});
 const completedList=useQuery({queryKey:scopedKey("unified-completed"),enabled:manualReversalEnabled&&hasPermission("pdv.cancelar_venda"),queryFn:async()=>(await api.get("/pdv-unificado/rascunhos-concluidos")).data.dados||[]});
 const save=useMutation({mutationFn:async()=>{
   const dados=buildUnifiedDraftPayload(clientId,lines);
   const response=draft?await api.put(`/pdv-unificado/rascunhos/${draft.id}`,{...dados,versao:draft.versao}):await api.post("/pdv-unificado/rascunhos",dados);
   return response.data.dados;
 },onSuccess:async data=>{setLocalChanges(false);setDraft({id:data.id,versao:data.versao});setSavedNotice(`Rascunho #${data.numero} salvo. Sem venda ou cobrança.`);await queryClient.invalidateQueries({queryKey:["unified-drafts"]});}});
 const closingReview=useQuery({queryKey:scopedKey("unified-preclose",draft?.id,draft?.versao),enabled:enabled&&Boolean(draft?.id)&&draft?.status!=="FECHADA",queryFn:async()=>(await api.get(`/pdv-unificado/rascunhos/${draft.id}/pre-fechamento`,{params:{versao:draft.versao}})).data.dados});
 const closingPlan=useQuery({queryKey:scopedKey("unified-close-plan",draft?.id,draft?.versao),enabled:enabled&&Boolean(draft?.id)&&closingReview.data?.pendencias?.length===0,queryFn:async()=>(await api.get(`/pdv-unificado/rascunhos/${draft.id}/plano-fechamento`,{params:{versao:draft.versao}})).data.dados});
 const reservation=useQuery({queryKey:scopedKey("unified-reservation",draft?.id,draft?.versao),enabled:enabled&&Boolean(draft?.id),queryFn:async()=>(await api.get(`/pdv-unificado/rascunhos/${draft.id}/reserva`,{params:{versao:draft.versao}})).data.dados});
 const isReserved=draft?.status==="FECHADA"||reservation.data?.status==="RESERVADA"||Boolean(reservation.data?.operacoes?.some(op=>op.status==="CONCLUIDA"));
 const savedRows=(draftList.data||[]).find(d=>d.id===draft?.id)?.itens||[];
 const hasExecuted=savedRows.some(row=>row.insumos?.executado);
 const pendingExecutions=savedRows.filter(row=>row.insumos?.configurados&&!row.insumos.executado&&!row.insumos.origemOperacional&&!row.insumos.aplicacaoClinica);
 const editingLocked=isReserved||hasExecuted;
 const executionMutation=useMutation({retry:false,mutationFn:async()=>{
  if(!confirmExecution||draft?.id!==confirmExecution.draftId||getSelectedCompanyId()!==confirmExecution.companyId)throw Error("Confira a comanda e o CNPJ.");
  return (await api.post(`/pdv/comandas/${confirmExecution.draftId}/itens/${confirmExecution.row.id}/executar`,{confirmado:true})).data;
 },onSuccess:async()=>{setConfirmExecution(null);setSavedNotice("Execução confirmada. Os insumos foram baixados.");await draftList.refetch();await closingReview.refetch();await queryClient.invalidateQueries({queryKey:["unified-close-plan"]});}});

 const reserveMutation=useMutation({mutationFn:async()=>(await api.post(`/pdv-unificado/rascunhos/${draft.id}/reservar`,{versao:draft.versao})).data.dados,onSuccess:async()=>{setSavedNotice("Operações reservadas com segurança. Nenhuma cobrança foi realizada.");await queryClient.invalidateQueries({queryKey:["unified-reservation"]});}});
 const cancelReservation=useMutation({mutationFn:async()=>(await api.post(`/pdv-unificado/rascunhos/${draft.id}/cancelar-reserva`,{versao:draft.versao,motivo:motivoCancelar})).data.dados,onSuccess:async()=>{setSavedNotice("Reserva cancelada. Ajuste e salve uma nova versão da comanda.");await queryClient.invalidateQueries({queryKey:["unified-reservation"]});}});
 // A venda inteligente continua com gate na API: este botão apenas avança
 // pelas etapas já implementadas, nunca confirma recebimento diretamente.
 const invalidService=lines.some(row=>row.tipo==="SERVICO"&&(!clientId||!row.petId));
 const needsSave=!draft||localChanges;
 const canReserve=Boolean(draft&&!localChanges&&closingPlan.data&&!reservation.data&&!isReserved&&!closingReview.isFetching&&closingReview.data?.pendencias?.length===0);
 const canContinue=!saleDone&&!(draft&&!localChanges&&pendingExecutions.length)&&!executionMutation.isPending&&lines.length>0&&hasValidEstimate&&!invalidService&&!save.isPending&&!reserveMutation.isPending&&
   (isReserved||needsSave||canReserve);
 const checkoutStage=needsSave?"SALVAR":isReserved?"RECEBIMENTOS":canReserve?"RESERVAR":"VALIDAR";
 const checkoutActionLabel=checkoutStage==="SALVAR"?"Salvar e continuar para fechamento":
  checkoutStage==="RESERVAR"?"Reservar e continuar para recebimentos":
  checkoutStage==="RECEBIMENTOS"?"Conferir pagamentos por empresa":"Aguardando conferência da comanda";
 function continueCheckout(){
  if(!canContinue)return;
  if(checkoutStage==="SALVAR"){setSavedNotice("");save.mutate();return;}
  if(checkoutStage==="RESERVAR"){reserveMutation.mutate();return;}
  if(checkoutStage==="RECEBIMENTOS"){paymentSectionRef.current?.scrollIntoView({behavior:"smooth",block:"start"});}
 }
 function copyPilotScope(){
  // A API ja entrega estes IDs ao operador autenticado. Nenhuma chave secreta,
  // token, senha ou registro de clientes e incluido no texto.
  const context=eligibility.data?.contextoAcesso;
  if(!context?.organizacaoId)return;
  const payload={
   organizacaoId:context.organizacaoId,
   empresaSelecionadaId:context.empresaId,
   empresasAutorizadas:(eligibility.data?.permissoesEmpresas||[])
    .filter(empresa=>empresa.pdvAcessar)
    .map(empresa=>({id:empresa.id,nomeFantasia:empresa.nomeFantasia,cnpj:empresa.cnpj}))
  };
  if(!navigator.clipboard?.writeText){setPilotScopeNotice("A cópia não está disponível neste navegador.");return;}
  navigator.clipboard.writeText(JSON.stringify(payload,null,2))
   .then(()=>setPilotScopeNotice("Identificadores copiados. Compartilhe apenas com o responsável pela homologação."))
   .catch(()=>setPilotScopeNotice("Não foi possível copiar; verifique a permissão do navegador."));
 }
 const preview=useMutation({mutationFn:async()=>(await api.post("/pdv-unificado/simulacao",buildUnifiedDraftPayload(clientId,lines))).data.dados});
 function reopen(saved){
   setSaleDone(saved.status==="FECHADA");setLocalChanges(false);setClientId(saved.cliente?.id||"");setSelectedClient(saved.cliente||null);setClientSearch(saved.cliente?.nome||"");setDraft({id:saved.id,versao:saved.versaoRascunho,status:saved.status});setSavedNotice("");
   setLines(rehydrateUnifiedDraft(saved));preview.reset();save.reset();
 }
 useEffect(()=>{
  if(!openDraftId||restoredId.current===openDraftId)return;
  const saved=(draftList.data||[]).find(x=>x.id===openDraftId)||(completedList.data||[]).find(x=>x.id===openDraftId);
  if(!saved)return;
  restoredId.current=openDraftId;reopen(saved);
 },[openDraftId,draftList.data,completedList.data]);
 function add(item){
  if(item.servico?.insumos?.some(i=>i.aplicacaoClinica))return;
  const key=`nova:${++nextLineId.current}`;
  const petId=initialPetForUnifiedService(item,{
   clientId,initialClientId,initialPetId,
   pets:clientDetails.data?.id===clientId?clientDetails.data.pets:[]
  });
  setLocalChanges(true);setSavedNotice("");
  setLines(rows=>addUnifiedCatalogItem(rows,item,key).map(row=>row.lineKey===key?{...row,petId}:row));
  preview.reset();
 }
 function editBulk(row,raw){
  const parsed=row.modoGranel==="VALOR"?bulkFromAmount(raw,row.preco,row.unidade):bulkFromGrams(raw,row.unidade);
  const totalZero=!parsed.erro&&bulkTotalCents({...row,quantidade:parsed.quantidade})<1;
  setLines(ls=>updateUnifiedLine(ls,row.lineKey,{
   entradaGranel:raw,erroEntradaGranel:parsed.erro||(totalZero?"Esse peso gera total de R$ 0,00. Ajuste o peso ou o preço cadastrado.":null),
   ...(parsed.erro||totalZero?{}:{quantidade:parsed.quantidade})
  }));
  setLocalChanges(true);preview.reset();
 }
 function startNewDraft(){
  setSaleDone(false);setDraft(null);setClientId("");setSelectedClient(null);setClientSearch("");setLines([]);
  setLocalChanges(false);setSavedNotice("");preview.reset();save.reset();
 }
 return <div className="pv-unified-preview pv-unified-standard">
  {eligibility.isLoading?<section className="panel loading-state">Conferindo acesso ao catálogo inteligente...</section>:
   eligibility.isError?<p className="alert alert--error">{getApiErrorMessage(eligibility.error)}</p>:
   !enabled?<section className="panel"><h2>PDV por empresa</h2><p>O modo inteligente está desativado em Configurações → Módulos.</p></section>:<>
   <PdvSaleLayout
    searchControl={<label className="search-box pdv-search"><Search size={17}/><input
      aria-label="Buscar produto, SKU ou código de barras"
      placeholder="Nome do produto ou serviço..." value={search}
      onChange={event=>setSearch(event.target.value)}/></label>}
    catalogContent={<>
     {catalog.isError&&<p className="alert alert--error">{getApiErrorMessage(catalog.error)}</p>}
     {catalog.isLoading&&<div className="mini-empty pdv-grid-empty">Buscando produtos...</div>}
     {!catalog.isLoading&&!catalog.isError&&!(catalog.data||[]).length&&<div className="mini-empty pdv-grid-empty">Nenhum item encontrado. Experimente outro termo de busca.</div>}
     {(catalog.data||[]).map(item=><PdvProductCard key={item.id}
      item={{...item,valorFormatado:formatCurrency(item.precoVenda)}}
      subtitle={`${item.empresa?.nomeFantasia||"Empresa"} · ${item.categoria?.nome||"Sem categoria"}`}
      extra={item.servico?.insumos?.some(i=>i.aplicacaoClinica)?"Lançar pela comanda · confirmação no Consultório":`Unidade: ${stockUnitLabel(item.unidade)}`}
      disabled={editingLocked||item.servico?.insumos?.some(i=>i.aplicacaoClinica)} onAdd={add}/>)}
    </>}
    cartCount={lines.length}
    customerControl={<PdvCustomerPicker
     clients={visibleUnifiedClients(clients.data,selectedClient)}
     label="Cliente"
     emptyLabel="Consumidor não identificado"
     value={clientId} disabled={editingLocked}
     search={clientSearch} onSearch={value=>{
      setClientSearch(value);setClientId("");setSelectedClient(null);
      setLocalChanges(true);preview.reset();
     }}
     onChange={id=>{
      setClientId(id);setSelectedClient((clients.data||[]).find(c=>c.id===id)||(selectedClient?.id===id?selectedClient:null));
      setLocalChanges(true);preview.reset();
     }}
    />}
    cartContent={lines.length?lines.map(row=><div className="pdv-cart-line pdv-unified-line" key={row.lineKey}>
     <div className="pdv-cart-line__main">
      <strong>{row.nome}</strong>
      <span>{row.empresa} · {formatCurrency(row.preco)} / {stockUnitLabel(row.unidade)} {row.rascunhoItemId?"· valor salvo":""}</span>
     </div>
     {isBulkWeightProduct(row)?<div className="pdv-unified-line__extras">
      <div className="pv-unified-bulk">
       <label>Registrar por<StyledSelect className="form-control" value={row.modoGranel||"PESO"} disabled={editingLocked}
        onChange={e=>{setLines(ls=>updateUnifiedLine(ls,row.lineKey,{modoGranel:e.target.value,entradaGranel:null,erroEntradaGranel:null}));setLocalChanges(true);preview.reset();}}>
        <option value="PESO">Peso (gramas)</option><option value="VALOR">Valor (R$)</option>
       </StyledSelect></label>
       <label>{row.modoGranel==="VALOR"?"Valor desejado (R$)":"Peso na balança (g)"}
        <input className="form-control" type="text" inputMode={row.modoGranel==="VALOR"?"decimal":"numeric"}
         value={row.entradaGranel??(row.modoGranel==="VALOR"?(bulkTotalCents(row)/100).toFixed(2):String(bulkGrams(row)))} disabled={editingLocked}
         onChange={e=>editBulk(row,e.target.value)} aria-invalid={Boolean(row.erroEntradaGranel)}/>
       </label>
       <small>{bulkGrams(row)?.toLocaleString("pt-BR")} g · {formatCurrency(bulkTotalCents(row)/100)} (prévia, estoque em {stockUnitLabel(row.unidade)})</small>
       {row.erroEntradaGranel&&<small className="pv-unified-bulk-error" role="alert">{row.erroEntradaGranel}</small>}
       <UnifiedBulkScaleCheck row={row}/>
      </div>
     </div>:<div className="pdv-quantity">
      <button type="button" aria-label={`Diminuir quantidade de ${row.nome}`} disabled={editingLocked}
       onClick={()=>{setLines(ls=>updateUnifiedLine(ls,row.lineKey,{quantidade:stepPdvQuantity(row,row.quantidade,-1)}));setLocalChanges(true);preview.reset();}}><Minus size={13}/></button>
      <input type="number" min={row.tipo==="SERVICO"?"1":"0.001"} max="10000" step={row.tipo==="SERVICO"?"1":"0.001"} aria-label={`Quantidade de ${row.nome}`} value={row.quantidade} disabled={editingLocked}
       onChange={e=>{setLines(ls=>updateUnifiedLine(ls,row.lineKey,{quantidade:sanitizePdvQuantity(row,e.target.value,row.quantidade)}));setLocalChanges(true);preview.reset();}}/>
      <button type="button" aria-label={`Aumentar quantidade de ${row.nome}`} disabled={editingLocked}
       onClick={()=>{setLines(ls=>updateUnifiedLine(ls,row.lineKey,{quantidade:stepPdvQuantity(row,row.quantidade,1)}));setLocalChanges(true);preview.reset();}}><Plus size={13}/></button>
     </div>}
     {row.tipo==="SERVICO"&&<label className="pdv-unified-line__pet">
      <span>Pet obrigatório</span>
      <StyledSelect className="form-control pdv-line-pet" value={row.petId||""} disabled={editingLocked}
       onChange={e=>{setLines(ls=>updateUnifiedLine(ls,row.lineKey,{petId:e.target.value}));setLocalChanges(true);preview.reset();}}>
       <option value="">Selecione o pet</option>
       {(clientDetails.data?.pets||[]).map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}
      </StyledSelect>
     </label>}
     <strong className="pdv-line-total">{formatCurrency(isBulkWeightProduct(row)?bulkTotalCents(row)/100:Number(row.preco)*Number(row.quantidade))}</strong>
     <button type="button" className="icon-button table-action pdv-delete-action" title="Remover" aria-label={`Remover ${row.nome} da comanda`}
      disabled={editingLocked} onClick={()=>{setLines(ls=>removeUnifiedLine(ls,row.lineKey));setLocalChanges(true);preview.reset();}}>
      <Trash2 size={15}/>
     </button>
    </div>):<PdvEmptyCart description="Adicione produtos ou serviços à comanda. Tutor e pet são obrigatórios para serviços."/>}
    totalsContent={<PdvTotals subtotal={!lines.length?0:hasValidEstimate?estimatedCents/100:null}
     total={!lines.length?0:hasValidEstimate?estimatedCents/100:null} formatMoney={formatCurrency}
     discount={0} addition={0} canDiscount={false}
     description="Estimativa: desconto e acréscimo indisponíveis até o rateio autorizado por CNPJ. A conferência oficial ocorre antes de qualquer venda."
    />}
    paymentsContent={<div ref={paymentSectionRef} className="pv-unified-settlement"><PdvPaymentSection>
     {isReserved&&reservation.data?.status==="RESERVADA"
      ?<UnifiedAllocationConference
        draft={draft} reservation={reservation.data} dirty={localChanges}
        checkoutEnabled={manualCheckoutEnabled} reversalEnabled={manualReversalEnabled}
        onFinished={()=>{setSaleDone(true);setSavedNotice("");}}
        onReturn={onReturn||startNewDraft}
        onEstorno={()=>setSavedNotice("Estorno integral registrado; produtos vendidos foram devolvidos ao estoque. Insumos já utilizados permanecem consumidos. A devolução externa foi apenas declarada, não processada pelo PointVet.")}/>
      :<div className="pdv-payment-pending"><p className="pdv-payment-pending__notice">Para registrar os recebimentos, salve a comanda e reserve as operações por CNPJ. Nenhum valor é movimentado antes da confirmação manual e autorizada.</p></div>}
    </PdvPaymentSection></div>}
    noticesContent={<>
     {draft&&!localChanges&&pendingExecutions.length>0&&<section className="panel" style={{padding:12}}><strong>Confirmar execução dos serviços</strong><p>Registre somente os serviços já realizados; a baixa não depende do pagamento.</p>{pendingExecutions.map(row=><div key={row.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,marginTop:8}}><span>{row.descricao} · {row.quantidade}×</span><button className="secondary-button" type="button" disabled={executionMutation.isPending||draftList.isFetching} onClick={()=>{executionMutation.reset();setConfirmExecution({row,draftId:draft.id,companyId:selectedCompany?.id});}}><ShieldCheck size={16}/> Confirmar execução</button></div>)}</section>}
     {hasExecuted&&<InlineNotice tone="info">Há serviços executados nesta comanda. Seus materiais e itens permanecem registrados.</InlineNotice>}
     {save.isError&&<p className="alert alert--error">{getApiErrorMessage(save.error)}</p>}
     {savedNotice&&<p className="alert alert--success">{savedNotice}</p>}
     {preview.isError&&<p className="alert alert--error">{getApiErrorMessage(preview.error)}</p>}
    </>}
    actionsContent={!saleDone&&<div className="pdv-unified-actions">
     <PdvCheckoutButton total={!lines.length?0:hasValidEstimate?estimatedCents/100:null} formatMoney={formatCurrency}
      label={checkoutActionLabel}
      disabled={!canContinue} pending={save.isPending||reserveMutation.isPending} onClick={continueCheckout}
      reason={manualCheckoutEnabled
       ?"Para concluir a venda, confirme manualmente os recebimentos de cada CNPJ na próxima etapa. Nenhuma integração bancária ou fiscal será executada."
       :"O registro da venda inteligente está bloqueado na API para este contexto. Você pode salvar, reservar e conferir como teste, sem gerar venda ou movimentar estoque."}/>
     <button className="ghost-button" type="button"
      disabled={!lines.length||hasBulkErrors||preview.isPending||editingLocked||lines.some(r=>r.tipo==="SERVICO"&&(!clientId||!r.petId))}
      onClick={()=>preview.mutate()}><ShieldCheck size={17}/> Validar e calcular sem cobrar</button>
     <button className="ghost-button" type="button"
      disabled={!lines.length||hasBulkErrors||save.isPending||editingLocked||lines.some(r=>r.tipo==="SERVICO"&&(!clientId||!r.petId))}
      onClick={()=>{setSavedNotice("");save.mutate();}}>
      {save.isPending?"Salvando...":draft?"Atualizar rascunho":"Salvar rascunho"}
     </button>
     <button className="ghost-button" type="button" onClick={startNewDraft} disabled={isReserved}>
      <Plus size={16}/> Nova comanda
     </button>
    </div>}
    afterCartContent={!saleDone&&<details className="pv-unified-advanced"><summary>Detalhes avançados de planejamento e auditoria</summary><div className="pdv-unified-review">
     {readiness.data&&<div className="pv-unified-pilot-config" aria-label="Diagnóstico técnico do piloto do PDV unificado">
      <strong>Pré-requisitos do piloto — somente consulta</strong>
      <p>{readiness.data.condicoesTecnicasAtendidas?
       "Pré-requisitos técnicos presentes. A venda ainda exige autorização e conferência da operação.":
       "Existem requisitos técnicos pendentes antes da venda conjunta."}</p>
      <ul>
       {readiness.data.empresas.map(e=><li key={e.id}>
        <strong>{e.nomeFantasia}</strong> — {e.caixasAbertos} caixa(s) aberto(s);
        supervisor de estorno: {e.supervisorParaEstorno?"sim":"não"};
        autorização de checkout: {e.checkoutHabilitado?"sim":"não"}
       </li>)}
      </ul>
      {Boolean(readiness.data.pendencias.length)&&<ul>{readiness.data.pendencias.map(x=>
       <li key={x}>{messages[x]||"Conferir o requisito "+x}</li>
      )}</ul>}
      <small>Não executa venda, estorno, recebimento ou alteração de cadastro. A situação é conferida novamente no fechamento.</small>
      <button type="button" className="ghost-button" onClick={()=>readiness.refetch()}>Atualizar diagnóstico</button>
     </div>}
     {readiness.isError&&<p className="alert alert--error">Não foi possível consultar a prontidão do piloto. O fechamento permanece protegido.</p>}
     {!manualCheckoutEnabled&&eligibility.data?.contextoAcesso&&<div className="pv-unified-pilot-config">
      <strong>Habilitação restrita do teste de venda</strong>
      <p>O registro de vendas está bloqueado no servidor. O responsável pela homologação precisa autorizar esta organização e cada CNPJ no Railway. Nenhuma chave ou senha será copiada.</p>
      <button className="ghost-button" type="button" onClick={copyPilotScope}>Copiar IDs para configurar o piloto</button>
      {pilotScopeNotice&&<small role="status">{pilotScopeNotice}</small>}
     </div>}
     {draft&&<p className="pdv-unified-draft-label">Comanda em atendimento: {draft.id.slice(0,8)} · {editingLocked?"Edição bloqueada":localChanges?"Alterações não salvas":"Salva"}</p>}
         {save.isError&&<p className="alert alert--error">{getApiErrorMessage(save.error)}</p>}{savedNotice&&<p className="alert alert--success">{savedNotice}</p>}{closingReview.isError&&<p className="alert alert--error">{getApiErrorMessage(closingReview.error)}</p>}{closingPlan.isError&&<p className="alert alert--error">{getApiErrorMessage(closingPlan.error)}</p>}
    {closingPlan.data&&!localChanges&&<div className="pv-unified-total"><h3>Planejamento por empresa — sem executar</h3>{closingPlan.data.operacoes.map(op=><div key={op.empresaId}><span>{op.empresa} · {op.cnpj}</span><strong>{formatCurrency(Number(op.total))}</strong></div>)}<p>Operações apenas planejadas. O sistema não cria vendas, não movimenta caixa e não emite notas fiscais.</p></div>}{reservation.isError&&<p className="alert alert--error">{getApiErrorMessage(reservation.error)}</p>}
 {reserveMutation.isError&&<p className="alert alert--error">{getApiErrorMessage(reserveMutation.error)}</p>}
 {cancelReservation.isError&&<p className="alert alert--error">{getApiErrorMessage(cancelReservation.error)}</p>}
 {closingPlan.data&&!reservation.data&&<div className="pv-unified-total"><h3>Reserva do fechamento (sem cobrança)</h3><p>Esta etapa de planejamento não é uma cobrança. Use a ação principal acima para reservar as operações por empresa.</p></div>}
 {reservation.data&&<div className="pv-unified-total"><h3>Reserva #{reservation.data.id.slice(0,8)}</h3><p>Status: {reservation.data.status==="CANCELADA"?"Cancelada":reservation.data.operacoes.some(op=>op.status==="CONCLUIDA")?"Venda registrada — somente estorno integral":"Reservada — edição bloqueada"}. Nenhuma nota fiscal emitida pelo PDV Unificado.</p>{reservation.data.operacoes.map(op=><div key={op.id}><span>{op.nome} · {op.cnpj}</span><strong>{formatCurrency(Number(op.valor))}</strong></div>)}{isReserved&&reservation.data.status==="RESERVADA"&&!reservation.data.operacoes.some(op=>op.status==="CONCLUIDA")&&hasPermission("pdv.cancelar_venda")&&<><label>Motivo para cancelar a reserva<input className="form-control" value={motivoCancelar} onChange={e=>setMotivoCancelar(e.target.value)}/></label><button type="button" className="ghost-button" disabled={cancelReservation.isPending||motivoCancelar.trim().length<5} onClick={()=>cancelReservation.mutate()}>{cancelReservation.isPending?"Cancelando...":"Cancelar reserva e liberar edição"}</button></>}</div>}
 
 {localChanges&&draft&&<p className="alert">A comanda tem alterações não salvas. O pré-fechamento abaixo só será atualizado após salvar uma nova versão.</p>}
 {closingReview.data&&!localChanges&&<div className="pv-unified-total"><h3>Pré-fechamento (somente conferência)</h3>{closingReview.data.empresas.map(e=><div key={e.empresaId}><span>{e.nome} · {e.cnpj}</span><strong>{formatCurrency(Number(e.total))}</strong></div>)}<div><strong>Total por empresas</strong><strong>{formatCurrency(Number(closingReview.data.total))}</strong></div>{closingReview.data.pendencias.length?<div><strong>Revise antes de seguir:</strong>{closingReview.data.pendencias.map((p,i)=><p key={`${p.itemId}-${p.codigo}-${i}`}>{lines.find(l=>l.rascunhoItemId===p.itemId)?.nome||"Item da comanda"}: {unifiedPrecloseMessages[p.codigo]||p.codigo}</p>)}</div>:<p>{manualCheckoutEnabled?"Itens conferidos. Prossiga com os recebimentos manuais por CNPJ. A emissão fiscal continua externa.":"Itens conferidos para simulação. A API ainda bloqueia o registro de vendas neste CNPJ."}</p>}</div>}{preview.isError&&<p className="alert alert--error">{getApiErrorMessage(preview.error)}</p>}{preview.data&&<div className="pv-unified-total"><h3>Resumo por empresa</h3>{preview.data.empresas.map(e=><div key={e.empresaId}><strong>{e.empresa}</strong><span>{formatCurrency(Number(e.total))}</span></div>)}<div><strong>Total consolidado</strong><strong>{formatCurrency(Number(preview.data.total))}</strong></div><p>Prévia validada. Nenhuma venda, estoque ou documento fiscal foi movimentado.</p></div>}
    </div></details>}
   />
   <details className="panel pv-unified-history">
    <summary><span>Rascunhos recentes (opcional)</span><small>Recuperação de comandas antigas</small></summary>
    <div className="pv-unified-history-content">
   <section className="panel pv-detail-panel"><div className="pv-detail-section-actions"><h2>Rascunhos recentes</h2><button type="button" className="ghost-button" onClick={startNewDraft}>Nova comanda</button></div>{draftList.isError&&<p className="alert alert--error">{getApiErrorMessage(draftList.error)}</p>}{(draftList.data||[]).map(d=><button key={d.id} className="ghost-button" type="button" onClick={()=>reopen(d)}>#{d.numero} · {d.cliente?.nome||"Consumidor não identificado"} · versão {d.versaoRascunho}</button>)}</section>
    </div>
   </details>

  </>}
  <Modal open={Boolean(confirmExecution)} title="Confirmar execução do serviço" subtitle="Esta confirmação não registra pagamento." size="md" onClose={()=>{if(!executionMutation.isPending)setConfirmExecution(null);}} footer={<><button className="ghost-button" type="button" disabled={executionMutation.isPending} onClick={()=>setConfirmExecution(null)}>Cancelar</button><button className="primary-button" type="button" disabled={executionMutation.isPending} onClick={()=>executionMutation.mutate()}>{executionMutation.isPending?"Registrando...":"Confirmar execução"}</button></>}>
   {confirmExecution&&<><strong>{confirmExecution.row.descricao}</strong><InlineNotice tone="warning">Confirme apenas após a execução. Os insumos serão baixados fisicamente e não serão devolvidos pelo estorno financeiro.</InlineNotice>{executionMutation.isError&&<InlineNotice tone="error">{getApiErrorMessage(executionMutation.error)}</InlineNotice>}</>}
  </Modal>
 </div>;
}

/** Dupla leitura digitada pelo atendente: sem integração, gravação ou autorização. */
function UnifiedBulkScaleCheck({row}){
 const [reading,setReading]=useState("");
 const [labelAmount,setLabelAmount]=useState("");
 const check=bulkScaleCheck(row,reading,labelAmount);
 return <details className="pv-unified-scale-check">
  <summary>Conferir balança e etiqueta (assistido)</summary>
  <p>Digite o peso inteiro indicado na balança para comparar com a comanda. O valor da etiqueta é opcional. Esta conferência é local e não comprova uma pesagem física.</p>
  <div className="pv-unified-scale-fields">
   <label>Leitura da balança (g)<input className="form-control" type="text" inputMode="numeric" placeholder="Ex.: 333" value={reading} onChange={e=>setReading(e.target.value)}/></label>
   <label>Valor na etiqueta (R$), se houver<input className="form-control" type="text" inputMode="decimal" placeholder="Ex.: 5,00" value={labelAmount} onChange={e=>setLabelAmount(e.target.value)}/></label>
  </div>
  <p>Comanda: <strong>{check.expectedGrams?.toLocaleString("pt-BR")??"—"} g</strong> · <strong>{Number.isSafeInteger(check.expectedCents)?formatCurrency(check.expectedCents/100):"—"}</strong></p>
  {check.status==="PENDENTE"&&<p role="status">Aguardando leitura da balança, em gramas inteiros.</p>}
  {check.status==="INVALIDO"&&<p className="pv-unified-bulk-error" role="alert">{check.erro}</p>}
  {check.status==="CONFERIDO"&&<p className="pv-unified-scale-ok" role="status">Peso confere com a comanda{check.labelCents!==null?" e valor da etiqueta confere":""}. Verificação apenas informativa.</p>}
  {check.status==="DIVERGENTE"&&<div className="pv-unified-bulk-error" role="alert">
   <strong>Diferença encontrada — confira antes de atender.</strong>
   {check.gramsDifference!==0&&<p>Leitura: {check.measuredGrams.toLocaleString("pt-BR")} g ({check.gramsDifference>0?"+":""}{check.gramsDifference} g vs. comanda). Pelo peso lido: {formatCurrency(check.measuredCents/100)}.</p>}
   {check.labelDifferenceCents!==null&&check.labelDifferenceCents!==0&&<p>Etiqueta: {formatCurrency(check.labelCents/100)} ({check.labelDifferenceCents>0?"+":""}{check.labelDifferenceCents} centavo(s) vs. comanda).</p>}
   <p>Reconfira a pesagem, o preço ou a quantidade antes de salvar a comanda.</p>
  </div>}
  <small>Não salva a leitura, não altera o peso da comanda, o estoque, o caixa ou documentos fiscais; nenhuma conexão com a balança.</small>
 </details>;
}


/** Pure payment-allocation conference; absolutely no charges or finance writes. */
function UnifiedAllocationConference({draft,reservation,dirty,checkoutEnabled,reversalEnabled,onEstorno,onFinished,onReturn}){
 const {selectedOrganization,selectedCompany}=useAuth();
 const scopedKey=(name,...details)=>unifiedScopedQueryKey(name,selectedOrganization?.id,selectedCompany?.id,...details);
 const [forms,setForms]=useState({});
 const [finished,setFinished]=useState(false);
 const [allocationIssues,setAllocationIssues]=useState([]);
 const nextPaymentId=useRef(0);
 const completed=reservation.operacoes.length>0&&reservation.operacoes.every(op=>op.status==="CONCLUIDA"&&op.vendaId);
 const sessions=useQuery({
  queryKey:scopedKey("unified-cash-sessions",draft?.id,draft?.versao),
  enabled:!completed&&Boolean(draft?.id)&&reservation?.status==="RESERVADA",
  queryFn:async()=>(await api.get(`/pdv-unificado/rascunhos/${draft.id}/caixas-disponiveis`,{params:{versao:draft.versao}})).data.dados||[]
 });
 const diagnosis=useQuery({
  queryKey:scopedKey("unified-recovery-diagnosis",draft?.id,draft?.versao),
  enabled:!completed&&Boolean(draft?.id)&&reservation?.status==="RESERVADA",
  queryFn:async()=>(await api.get(`/pdv-unificado/rascunhos/${draft.id}/diagnostico-recuperacao`,{params:{versao:draft.versao}})).data.dados
 });
 const localCheck=previewManualAllocation(reservation.operacoes,sessions.data||[],forms);
 const payload=()=>({versao:draft.versao,alocacoes:localCheck.alocacoes});
 const preparation=useQuery({
  queryKey:scopedKey("unified-preparation",draft?.id,draft?.versao),
  enabled:Boolean(draft?.id)&&reservation?.status==="RESERVADA",
  queryFn:async()=>(await api.get(`/pdv-unificado/rascunhos/${draft.id}/preparacao-execucao`,{params:{versao:draft.versao}})).data.dados
 });
 const prepare=useMutation({
  mutationFn:async()=>{
   const dados=payload();
   const base=`/pdv-unificado/rascunhos/${draft.id}`;
   const review=(await api.post(`${base}/conferencia-alocacao`,dados)).data.dados;
   if(!review?.preConferenciaAprovada){
    setAllocationIssues(review?.pendencias||[]);
    throw new Error("A distribuição não foi aprovada pelo servidor. Revise os valores e caixas.");
   }
   return (await api.post(`${base}/preparacao-execucao`,dados)).data.dados;
  },
  onSettled:async()=>{await preparation.refetch();}
 });
 const prepared=preparation.data?.status==="PREPARADA";
 const canPrepare=!dirty&&localCheck.pronto&&!sessions.isLoading&&!sessions.isError&&
  !preparation.isLoading&&!preparation.isFetching&&!preparation.isError&&!diagnosis.isLoading&&!diagnosis.isError&&
  diagnosis.data?.exigeRevisaoManual===false&&!prepared&&!finished&&!prepare.isPending;
 function set(companyId,patch){
  if(prepare.isPending||prepared||finished)return;
  setForms(current=>({...current,[companyId]:{...current[companyId],...patch}}));setAllocationIssues([]);prepare.reset();
 }
 function paymentRows(op){return forms[op.empresaId]?.pagamentos??[defaultManualPayment(op)];}
 function changePayment(op,id,patch){set(op.empresaId,{pagamentos:paymentRows(op).map(p=>p.id===id?{...p,...patch}:p)});}
 function addPayment(op){set(op.empresaId,{pagamentos:[...paymentRows(op),{id:`novo:${++nextPaymentId.current}`,forma:"PIX",valor:""}]});}
 function removePayment(op,id){set(op.empresaId,{pagamentos:paymentRows(op).filter(p=>p.id!==id)});}
 if(completed)return <section className="panel pv-detail-panel"><h2>Venda concluída — estorno integral</h2>
  <p>Venda recuperada do histórico da organização. Nenhuma venda-filha poderá ser estornada isoladamente.</p>
  {preparation.isLoading&&<p>Recuperando preparação de recebimentos...</p>}
  {preparation.isError&&<p className="alert alert--error">{getApiErrorMessage(preparation.error)}</p>}
  {preparation.data?.status==="PREPARADA"&&<UnifiedManualReceiptPreview key={preparation.data.id} preparacao={preparation.data} versao={draft.versao} comandaId={draft.id} checkoutEnabled={checkoutEnabled} reversalEnabled={reversalEnabled} onEstorno={onEstorno} onFinished={onFinished} onReturn={onReturn} empresas={reservation.operacoes} caixas={sessions.data||[]} operacoesFechadas={reservation.operacoes}/>}
 </section>;
 return <section className="panel pv-detail-panel"><h2>{finished?"Venda concluída":prepared?"Confirme o recebimento":"Pagamentos por empresa"}</h2>
  {!prepared&&!finished&&<><p>Informe a distribuição MANUAL por empresa: dinheiro, Pix, cartões ou transferência, inclusive pagamentos mistos. A soma deve bater exatamente com a comanda. Esta tela apenas confere: não registra recebimento, parcela, caixa, estoque ou nota fiscal.</p>
  {sessions.isError&&<p className="alert alert--error">{getApiErrorMessage(sessions.error)}</p>}
  {reservation.operacoes.map(op=>{
   const opts=(sessions.data||[]).filter(x=>x.empresaId===op.empresaId);
   const current=forms[op.empresaId]||{};
   const rows=paymentRows(op);
   return <div key={op.empresaId} className="pv-unified-manual-company">
    <div className="pv-detail-section-actions"><strong>{op.nome} — {formatCurrency(Number(op.valor))}</strong><small>CNPJ: {op.cnpj}</small></div>
    <label>Caixa aberto desta empresa<StyledSelect className="form-control" disabled={prepare.isPending} value={current.sessaoCaixaId||opts[0]?.sessaoCaixaId||""} onChange={e=>set(op.empresaId,{sessaoCaixaId:e.target.value})}>
      {!opts.length&&<option value="">Nenhum caixa aberto</option>}
      {opts.map(x=><option key={x.sessaoCaixaId} value={x.sessaoCaixaId}>{x.caixa}</option>)}
     </StyledSelect></label>
    {rows.map((p,index)=><div className="pv-unified-manual-payment" key={p.id}>
     <label>Forma {index+1}<StyledSelect className="form-control" disabled={prepare.isPending} value={p.forma} onChange={e=>changePayment(op,p.id,{forma:e.target.value})}>
      {manualPaymentForms.map(forma=><option key={forma} value={forma}>{({DINHEIRO:"Dinheiro",PIX:"Pix",CARTAO_DEBITO:"Débito",CARTAO_CREDITO:"Crédito",TRANSFERENCIA:"Transferência"})[forma]}</option>)}
     </StyledSelect></label>
     <label>Valor (R$)<input className="form-control" type="text" inputMode="decimal" placeholder="Ex.: 5,00" disabled={prepare.isPending} value={p.valor} onChange={e=>changePayment(op,p.id,{valor:e.target.value})}/></label>
     <button type="button" className="ghost-button pdv-delete-action" disabled={prepare.isPending||rows.length===1} onClick={()=>removePayment(op,p.id)}>Remover forma</button>
    </div>)}
    <button className="ghost-button" type="button" disabled={prepare.isPending||rows.length>=10} onClick={()=>addPayment(op)}><Plus size={16}/> Adicionar forma</button>
   </div>;
  })}
  {!sessions.isLoading&&localCheck.pendencias.length>0&&<div className="alert alert--error" role="alert"><strong>Revise a divisão antes de conferir:</strong>
   {localCheck.pendencias.map((p,i)=><p key={`${p.empresaId}-${p.codigo}-${i}`}>{reservation.operacoes.find(op=>op.empresaId===p.empresaId)?.nome||"Comanda"}: {({CAIXA_INDISPONIVEL:"Selecione um caixa aberto desta empresa",TOTAL_INVALIDO:"Total da empresa inválido",PAGAMENTO_INVALIDO:"Forma ou valor inválido",SOMA_DIVERGENTE:"A soma dos pagamentos não corresponde ao total",QUANTIDADE_PAGAMENTOS_INVALIDA:"Informe de 1 a 10 formas de pagamento",EMPRESA_DUPLICADA:"Empresa repetida",SEM_OPERACOES:"Não há empresas para conferir"})[p.codigo]||p.codigo}{p.indice?` (forma ${p.indice})`:""}</p>)}
  </div>}
  <button className="primary-button" type="button" disabled={dirty||!localCheck.pronto||sessions.isLoading||!canPrepare}
   onClick={()=>prepare.mutate()}>{prepare.isPending?"Conferindo e preparando...":"Revisar pagamentos e continuar"}</button>
  {dirty&&<p>Salve as alterações locais antes de conferir os pagamentos.</p>}
  {prepare.isError&&<p className="alert alert--error" role="alert">{getApiErrorMessage(prepare.error)} Confira a situação antes de tentar novamente.</p>}
  {allocationIssues.map((issue,i)=><p key={i} role="alert">{reservation.operacoes.find(op=>op.empresaId===issue.empresaId)?.nome||"Comanda"}: {issue.codigo}</p>)}
  </>}
  {preparation.isError&&<p className="alert alert--error">{getApiErrorMessage(preparation.error)}</p>}
  {diagnosis.isError&&!finished&&<p className="alert alert--error">Não foi possível verificar a recuperação. Atualize a comanda antes de seguir.</p>}
  {preparation.data?.status==="PREPARADA"&&!dirty&&(finished||diagnosis.data?.exigeRevisaoManual===false)&&
   <UnifiedManualReceiptPreview key={preparation.data.id} preparacao={preparation.data} versao={draft.versao} comandaId={draft.id} checkoutEnabled={checkoutEnabled} reversalEnabled={reversalEnabled} onEstorno={onEstorno} onFinished={()=>{setFinished(true);onFinished?.();}} onReturn={onReturn} empresas={reservation.operacoes} caixas={sessions.data||[]} operacoesFechadas={reservation.operacoes.filter(op=>op.status==="CONCLUIDA"&&op.vendaId)}/>}
  {diagnosis.data?.exigeRevisaoManual&&<p className="alert alert--error">Diagnóstico de recuperação identificou divergência de estado. Não efetue cobranças; encaminhe para revisão.</p>}
 </section>;
}

/** A confirmação parte somente de linhas imutáveis do servidor; apenas o endpoint
 * autenticado/permitido pode registrar a venda ou consumir estoque.
 */
function UnifiedManualReceiptPreview({preparacao,versao,comandaId,checkoutEnabled,reversalEnabled,onEstorno,onFinished,onReturn,empresas=[],caixas=[],operacoesFechadas=[]}){
 const {hasPermission}=useAuth();
 const [conferencias,setConferencias]=useState({});
 const [mostrarResumo,setMostrarResumo]=useState(false);
 const [motivoEstorno,setMotivoEstorno]=useState("");
 const [referenciaEstorno,setReferenciaEstorno]=useState("");
 const [devolucaoConferida,setDevolucaoConferida]=useState(false);
 const resultado=previewManualReceipt(preparacao,versao,conferencias);
 const queryClient=useQueryClient();
 const fechar=useMutation({
  mutationFn:async()=>(await api.post(`/pdv-unificado/rascunhos/${comandaId}/fechar-manual`,resultado.dados)).data.dados,
  onSuccess:async()=>{onFinished?.();await Promise.all([queryClient.invalidateQueries({queryKey:["unified-drafts"]}),queryClient.invalidateQueries({queryKey:["unified-completed"]})]);}
 });
 const vendaRegistrada=fechar.isSuccess||operacoesFechadas.length===preparacao.operacoes.length;
 const estornar=useMutation({
  mutationFn:async()=>(await api.post(`/pdv-unificado/rascunhos/${comandaId}/estornar-manual`,{
   versao,motivo:motivoEstorno.trim(),referenciaExterna:referenciaEstorno.trim()||null,
   confirmouDevolucaoExterna:devolucaoConferida
  })).data.dados,
  onSuccess:async()=>{onEstorno();await Promise.all([
   queryClient.invalidateQueries({queryKey:["unified-drafts"]}),
   queryClient.invalidateQueries({queryKey:["unified-completed"]}),
   queryClient.invalidateQueries({queryKey:["unified-reversals"]}),
   queryClient.invalidateQueries({queryKey:["unified-reservation"]}),
   queryClient.invalidateQueries({queryKey:["unified-preparation"]})
  ]);}
 });
 function alterar(empresaId,indice,patch){
  if(vendaRegistrada||fechar.isPending)return;
  setConferencias(current=>({
   ...current,[empresaId]:{...current[empresaId],
    [indice]:{...current[empresaId]?.[indice],...patch}}
  }));
  setMostrarResumo(false);
 }
 const nomes={DINHEIRO:"Dinheiro",PIX:"Pix",CARTAO_DEBITO:"Cartão de débito",
  CARTAO_CREDITO:"Cartão de crédito",TRANSFERENCIA:"Transferência"};
 return <div className="pv-unified-total pv-unified-manual-receipt-preview">
  <h3>{estornar.isSuccess?"Comanda estornada":vendaRegistrada?"Venda concluída":"Confirmação do recebimento"}</h3>
  {!vendaRegistrada&&<>
  <p>Confira o recebimento <strong>fora do PointVet</strong> e marque cada forma individualmente. Os valores e caixas abaixo vêm da preparação salva no servidor e não podem ser alterados aqui. {checkoutEnabled?"Ao finalizar, serão registradas vendas e baixas de estoque, sem emissão fiscal pelo PointVet.":"A confirmação é somente prévia local: não grava declaração nem venda."}</p>
  {preparacao.operacoes.map(op=><div key={op.empresaId} className="pv-unified-manual-company">
   <strong>{empresas.find(e=>e.empresaId===op.empresaId)?.nome||`CNPJ ${op.cnpj}`} · {formatCurrency(Number(op.total))}</strong>
   <small>Caixa: {caixas.find(c=>c.empresaId===op.empresaId&&c.sessaoCaixaId===op.sessaoCaixaId)?.caixa||"Caixa selecionado na preparação"}</small>
   {op.pagamentos.map((pagamento,indice)=>{
    const atual=conferencias[op.empresaId]?.[indice]||{};
    return <div key={`${op.empresaId}:${indice}`} className="pv-unified-manual-payment">
     <div><strong>{nomes[pagamento.forma]||pagamento.forma}</strong><span>{formatCurrency(pagamento.valorCentavos/100)}</span></div>
     {pagamento.forma==="CARTAO_CREDITO"&&<label>Parcelas declaradas (1 a 24)
      <input className="form-control" type="text" inputMode="numeric" maxLength={2} disabled={fechar.isPending||fechar.isSuccess} value={atual.parcelas??"1"}
       onChange={e=>alterar(op.empresaId,indice,{parcelas:e.target.value})}/>
     </label>}
     <label>Referência externa (opcional, até 120 caracteres)
      <input className="form-control" type="text" maxLength={120} disabled={fechar.isPending||fechar.isSuccess} placeholder="Anotação do atendente" value={atual.referencia??""}
       onChange={e=>alterar(op.empresaId,indice,{referencia:e.target.value})}/>
     </label>
     <label><input type="checkbox" disabled={fechar.isPending||fechar.isSuccess} checked={atual.confirmadoPeloAtendente===true}
      onChange={e=>alterar(op.empresaId,indice,{confirmadoPeloAtendente:e.target.checked})}/>
      Conferi manualmente este recebimento externo{checkoutEnabled?"":" (simulação, sem registro)"}
     </label>
    </div>;
   })}
  </div>)}
  {checkoutEnabled&&<label className="pv-unified-manual-company"><input type="checkbox" disabled={fechar.isPending} checked={preparacao.operacoes.every(op=>op.pagamentos.every((_,i)=>conferencias[op.empresaId]?.[i]?.confirmadoPeloAtendente===true))} onChange={e=>{const checked=e.target.checked;setConferencias(current=>Object.fromEntries(preparacao.operacoes.map(op=>[op.empresaId,Object.fromEntries(op.pagamentos.map((_,i)=>[i,{...current[op.empresaId]?.[i],confirmadoPeloAtendente:checked}]))])));setMostrarResumo(false);}}/> Conferi todos os recebimentos acima, de todas as empresas, fora do PointVet.</label>}
  {resultado.pendencias.length>0&&<div className="alert" role="status">
   <strong>Prévia ainda incompleta:</strong>
   {resultado.pendencias.map((p,i)=><p key={`${p.empresaId}-${p.indice}-${p.codigo}-${i}`}>
    {empresas.find(e=>e.empresaId===p.empresaId)?.nome||"Preparação"}{p.indice?` · forma ${p.indice}`:""}: {({
     PREPARACAO_INDISPONIVEL:"Preparação ou versão indisponível",OPERACAO_INVALIDA:"Empresa ou caixa inválido",
     PREPARACAO_INVALIDA:"Pagamento salvo inválido",SOMA_DIVERGENTE:"Total divergente",
     RECEBIMENTO_NAO_CONFIRMADO:"Falta conferência do atendente",REFERENCIA_INVALIDA:"Referência inválida",
     PARCELAS_INVALIDAS:"Confira as parcelas do cartão"
    })[p.codigo]||p.codigo}
   </p>)}
  </div>}
  {!checkoutEnabled&&<button className="ghost-button" type="button" disabled={!resultado.pronto} onClick={()=>setMostrarResumo(true)}>
   Verificar declaração (sem registrar)
  </button>}
  {!checkoutEnabled&&mostrarResumo&&resultado.pronto&&<p className="alert alert--success" role="status">
   Prévia local consistente: {resultado.dados.alocacoes.reduce((total,op)=>total+op.pagamentos.length,0)} forma(s) conferida(s). <strong>Nada foi enviado ou registrado por esta conferência.</strong>
  </p>}
  </>}
  {checkoutEnabled&&<>
   {!vendaRegistrada&&<><p><strong>Antes de concluir:</strong> confirme que os valores foram efetivamente recebidos fora do sistema. A emissão fiscal, quando exigida, deverá ocorrer no processo externo aplicável.</p>
   <button type="button" className="primary-button" disabled={!resultado.pronto||fechar.isPending||vendaRegistrada} onClick={()=>fechar.mutate()}>
    {fechar.isPending?"Registrando venda...":"Finalizar venda"}
   </button></>}
   {fechar.isError&&<p className="alert alert--error" role="alert">{getApiErrorMessage(fechar.error)} Verifique a situação da comanda antes de tentar novamente.</p>}
  </>}
   {vendaRegistrada&&!estornar.isSuccess&&<div className="alert alert--success" role="status">
    <strong>Venda registrada com sucesso.</strong> Estoque e caixa atualizados por empresa.
    {preparacao.operacoes.map(op=><div key={op.empresaId}><span>{empresas.find(e=>e.empresaId===op.empresaId)?.nome||`CNPJ ${op.cnpj}`}</span><strong>{formatCurrency(Number(op.total))}</strong></div>)}
    <div><strong>Total registrado</strong><strong>{formatCurrency(preparacao.operacoes.reduce((sum,op)=>sum+Number(op.total),0))}</strong></div>
    <p>Sem emissão fiscal pelo PointVet. Consulte as vendas no histórico.</p>
    <button type="button" className="primary-button" onClick={onReturn}>Voltar às comandas</button>
   </div>}
   {vendaRegistrada&&!reversalEnabled&&<p className="alert" role="status">Estorno indisponível para o CNPJ atual. Confira a autorização do piloto com o administrador.</p>}
   {vendaRegistrada&&reversalEnabled&&!hasPermission("pdv.cancelar_venda")&&<p className="alert" role="status">O operador não possui permissão para estornar no CNPJ selecionado. Confira também a autorização nos demais CNPJs da comanda.</p>}
   {vendaRegistrada&&reversalEnabled&&hasPermission("pdv.cancelar_venda")&&<details className="pv-unified-manual-company">
    <summary>Estorno integral desta comanda</summary>
    {!checkoutEnabled&&<p className="alert" role="status">Contingência: novas vendas continuam bloqueadas. Apenas o estorno integral desta venda já concluída está autorizado.</p>}
    <p>Use somente após devolver ou acertar efetivamente os valores <strong>fora do PointVet</strong>. O sistema registra a declaração, estorna pagamentos e vendas e repõe o estoque por lote; não transfere dinheiro nem cancela documentos fiscais.</p>
    {!estornar.isSuccess?<>
     <label>Motivo obrigatório (10 a 500 caracteres)
      <textarea className="form-control" rows={2} maxLength={500} disabled={estornar.isPending}
       value={motivoEstorno} onChange={e=>setMotivoEstorno(e.target.value)}/>
     </label>
     <label>Referência da devolução externa (opcional)
      <input className="form-control" maxLength={120} disabled={estornar.isPending}
       value={referenciaEstorno} onChange={e=>setReferenciaEstorno(e.target.value)}/>
     </label>
     <label><input type="checkbox" disabled={estornar.isPending} checked={devolucaoConferida}
      onChange={e=>setDevolucaoConferida(e.target.checked)}/>
      Confirmo que a devolução ou o acerto externo dos valores de todos os CNPJs já foi realizado e conferido.
     </label>
     <button type="button" className="ghost-button" disabled={estornar.isPending||motivoEstorno.trim().length<10||!devolucaoConferida}
      onClick={()=>estornar.mutate()}>{estornar.isPending?"Estornando...":"Registrar estorno integral"}</button>
     {estornar.isError&&<p className="alert alert--error" role="alert">{getApiErrorMessage(estornar.error)} Nenhum estorno parcial foi confirmado. Solicite revisão se necessário.</p>}
    </>:<p className="alert alert--success" role="status"><strong>Estorno integral registrado.</strong> Estoque recomposto conforme os movimentos originais. A devolução externa foi declarada, não realizada pelo PointVet. Auditoria #{estornar.data.id}.</p>}
   </details>}
  <small>Sem comunicação com balança, maquininha, PSP, banco ou provedor fiscal. A referência digitada {checkoutEnabled?"será armazenada como declaração do atendente, sem comprovar liquidação bancária.":"não é armazenada nem comprova pagamento."}</small>
 </div>;
}

