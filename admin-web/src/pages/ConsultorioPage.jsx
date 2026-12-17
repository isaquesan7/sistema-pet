import StyledSelect from "../components/StyledSelect.jsx";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ClipboardList,
  FileText,
  FlaskConical,
  HeartPulse,
  Pill,
  Plus,
  Search,
  ShieldCheck,
  Stethoscope,
  Syringe, ArrowLeft, History, PawPrint, UserRound, Clock3, CheckCircle2, AlertCircle, ChevronLeft, ChevronRight, Eye, CalendarDays, Wallet,
} from "lucide-react";
import api, { getApiErrorMessage } from "../lib/api.js";
import { formatCurrency, formatDate, formatDateTime } from "../lib/formatters.js";
import { useAuth } from "../context/AuthContext.jsx";
import Modal from "../components/Modal.jsx";
import FormField from "../components/FormField.jsx";
import InlineNotice from "../components/InlineNotice.jsx";
import ServiceCommandSelector,{useServiceCommandOptions} from "../components/ServiceCommandSelector.jsx";
import QuickTutorPet from "../components/QuickTutorPet.jsx";
import {getSelectedCompanyId} from "../lib/storage.js";
import ClinicalRichEditor,{emptyClinicalRecord} from "../components/ClinicalRichEditor.jsx";
import ClinicalAttachments from "../components/ClinicalAttachments.jsx";
import "../operations-redesign.css";
import "../clinical-workspace.css";

const statusLabels = {
  AGUARDANDO: "Aguardando",
  EM_ATENDIMENTO: "Em atendimento",
  FINALIZADO: "Finalizado",
  CANCELADO: "Cancelado",
};

const statusBadge = {
  AGUARDANDO: "badge--warning",
  EM_ATENDIMENTO: "badge--success",
  FINALIZADO: "badge--muted",
  CANCELADO: "badge--danger",
};

const exameLabels = {
  SOLICITADO: "Solicitado",
  COLETADO: "Coletado",
  EM_PROCESSAMENTO: "Em processamento",
  RESULTADO_DISPONIVEL: "Resultado disponível",
  CANCELADO: "Cancelado",
};

function parseLocaleNumber(value) {
  if (value === "" || value === null || value === undefined) return null;
  const parsed = Number(String(value).replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

function todayInput() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function dayRange(value) {
  const [y, m, d] = value.split("-").map(Number);
  const start = new Date(y, m - 1, d);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { inicio: start.toISOString(), fim: end.toISOString() };
}

const blankAttendance = {
  comandaId: "",
  clienteId: "",
  petId: "",
  queixaPrincipal: "",
  peso: "",
  itemConsultaId: "",
  lancarComanda: true,
};

const blankRecord = {
  registroClinico: emptyClinicalRecord(),
  queixaPrincipal: "",
  anamnese: "",
  exameFisico: "",
  diagnostico: "",
  conduta: "",
  observacoesInternas: "",
  temperatura: "",
  frequenciaCardiaca: "",
  frequenciaRespiratoria: "",
  hidratacao: "",
  mucosas: "",
  tpcSegundos: "",
  peso: "",
};

const blankPrescriptionItem = {
  itemCatalogoId: "",
  medicamento: "",
  concentracao: "",
  dose: "",
  via: "",
  frequencia: "",
  duracao: "",
  quantidade: "",
  orientacao: "",
};

function normalizeRecord(atendimento) {
  if (!atendimento) return { ...blankRecord };
  return {
    registroClinico: atendimento.registroClinico || emptyClinicalRecord(),
    queixaPrincipal: atendimento.queixaPrincipal || "",
    anamnese: atendimento.anamnese || "",
    exameFisico: atendimento.exameFisico || "",
    diagnostico: atendimento.diagnostico || "",
    conduta: atendimento.conduta || "",
    observacoesInternas: atendimento.observacoesInternas || "",
    temperatura: atendimento.temperatura == null ? "" : String(atendimento.temperatura),
    frequenciaCardiaca: atendimento.frequenciaCardiaca == null ? "" : String(atendimento.frequenciaCardiaca),
    frequenciaRespiratoria: atendimento.frequenciaRespiratoria == null ? "" : String(atendimento.frequenciaRespiratoria),
    hidratacao: atendimento.hidratacao || "",
    mucosas: atendimento.mucosas || "",
    tpcSegundos: atendimento.tpcSegundos == null ? "" : String(atendimento.tpcSegundos),
    peso: "",
  };
}

const tabsClinic = [["prontuario","Prontuário",Stethoscope],["historico","Histórico",History],["prescricoes","Prescrições",Pill],["vacinas","Vacinas",Syringe],["vermifugos","Vermífugos",ShieldCheck],["exames","Exames",FlaskConical],["procedimentos","Procedimentos",HeartPulse],["documentos","Documentos",FileText]];
export default function ConsultorioPage(){
 const {selectedCompany,selectedOrganization}=useAuth();
 const {atendimentoId,aba}=useParams();
 return <ConsultorioWorkspace key={`${selectedOrganization?.id}:${selectedCompany?.id}:${atendimentoId||"fila"}`} detailId={atendimentoId||null} tab={tabsClinic.some(t=>t[0]===aba)?aba:"prontuario"}/>;
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const numericFields=new Set(["temperatura","frequenciaCardiaca","frequenciaRespiratoria","tpcSegundos","peso"]);
function diffRecord(current,baseline){
 const delta={};
 for(const [key,value] of Object.entries(current)){
  if(same(value,baseline[key]))continue;
  if(numericFields.has(key)){
   if(key==="peso"&&value==="")continue;
   delta[key]=value===""?null:Number(value);
  }else delta[key]=key==="registroClinico"?value:value||null;
 }
 return delta;
}
function ConsultorioWorkspace({detailId,tab}) {
  const navigate=useNavigate();
  const { hasPermission,selectedCompany,selectedOrganization } = useAuth();
  const companyId=selectedCompany?.id;const orgId=selectedOrganization?.id;
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [date, setDate] = useState(todayInput());
  const [createOpen, setCreateOpen] = useState(false);
  const [attendanceForm, setAttendanceForm] = useState({ ...blankAttendance });
  const [pending,setPending]=useState(false),[activeAction,setActiveAction]=useState(null),[attachmentBusy,setAttachmentBusy]=useState(false);
  const [saveError,setSaveError]=useState(""),[savedAt,setSavedAt]=useState(null);
  const pendingRef=useRef(false),formRef=useRef({...blankRecord}),baselineRef=useRef({...blankRecord}),versionRef=useRef(null),dirtyRef=useRef(false);
  const [recordForm, setRecordForm] = useState({ ...blankRecord });
  const [recordDirty,setRecordDirty]=useState(false);
  const [error, setError] = useState("");
  const deferredSearch = useDeferredValue(search);
  const range = useMemo(() => dayRange(date), [date]);

  const clientsQuery = useQuery({
    queryKey: ["clinic-clients",orgId,companyId],
    enabled: !detailId,
    queryFn: async () => (await api.get("/clientes", { params: { limite: 100 } })).data.dados || [],
  });

  const catalogQuery = useQuery({
    queryKey: ["clinic-catalog",orgId,companyId],
    queryFn: async () => (await api.get("/catalogo/itens", { params: { ativo: true } })).data.dados || [],
  });

  const summaryQuery = useQuery({
    queryKey: ["clinic-summary",orgId,companyId,range.inicio, range.fim],
    enabled: !detailId,
    queryFn: async () => (await api.get("/consultorio/resumo", { params: range })).data.dados,
  });

  const listQuery = useQuery({
    queryKey: ["clinic-list",orgId,companyId,deferredSearch, status, range.inicio, range.fim],
    enabled: !detailId,
    queryFn: async () => (await api.get("/consultorio/atendimentos", {
      params: { busca: deferredSearch || undefined, status: status || undefined, ...range },
    })).data.dados || [],
  });

  const detailQuery = useQuery({
    queryKey: ["clinic-detail",orgId,companyId,detailId],
    enabled: Boolean(detailId),
    queryFn: async () => (await api.get(`/consultorio/atendimentos/${detailId}`)).data.atendimento,
  });

  useEffect(()=>{
    const data=detailQuery.data;
    if(!data||data.id!==detailId||dirtyRef.current||pendingRef.current)return;
    const record=normalizeRecord(data);baselineRef.current=record;formRef.current=record;versionRef.current=data.updatedAt;
    setRecordForm(record);
  },[detailId,detailQuery.data]);
  useEffect(()=>{
    if(!detailId||(!recordDirty&&!pending&&!attachmentBusy))return;
    function unload(e){e.preventDefault();e.returnValue="";}
    function leave(e){const link=e.target.closest?.("a[href]");if(!link||link.target==="_blank"||e.ctrlKey||e.metaKey)return;
      const url=new URL(link.href,location.href);
      if(url.origin===location.origin&&url.pathname.startsWith(`/consultorio/atendimentos/${detailId}/`))return;
      if(!window.confirm("Há operações ou alterações ainda não salvas. Deseja sair desta página?")){e.preventDefault();e.stopPropagation();}
    }
    window.addEventListener("beforeunload",unload);document.addEventListener("click",leave,true);
    return ()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",leave,true);};
  },[detailId,recordDirty,pending,attachmentBusy]);
  const services = useMemo(() => (catalogQuery.data || []).filter((item) => item.tipo === "SERVICO"), [catalogQuery.data]);
  const products = useMemo(() => (catalogQuery.data || []).filter((item) => item.tipo === "PRODUTO"), [catalogQuery.data]);
  const clients = clientsQuery.data || [];

  const refreshClinic = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["clinic-summary"] }),
      queryClient.invalidateQueries({ queryKey: ["clinic-list"] }),
      queryClient.invalidateQueries({ queryKey: ["clinic-detail"] }),
      queryClient.invalidateQueries({ queryKey: ["clinic-pet-history"] }),
      queryClient.invalidateQueries({ queryKey: ["pets"] }),
      queryClient.invalidateQueries({ queryKey: ["pdv"] }),
      queryClient.invalidateQueries({ queryKey: ["pdv-commands"] }),
      queryClient.invalidateQueries({ queryKey: ["pdv-command-detail"] }),
      queryClient.invalidateQueries({ queryKey: ["pdv-service-commands"] }),
    ]);
  };

  const commandOptions=useServiceCommandOptions({enabled:createOpen,clienteId:attendanceForm.clienteId,value:attendanceForm.comandaId});
  const createMutation = useMutation({
    retry:false,
    mutationFn: async () => {
      if(!companyId||getSelectedCompanyId()!==companyId)throw Error("Confira o CNPJ selecionado.");
      if(!attendanceForm.clienteId||!attendanceForm.petId)throw Error("Selecione o tutor e o pet.");
      if(!commandOptions.valid)throw Error("Confira a comanda selecionada.");
      return (await api.post("/consultorio/atendimentos", {
      ...attendanceForm,
      comandaId:attendanceForm.comandaId||null,
      peso: parseLocaleNumber(attendanceForm.peso),
      itemConsultaId: attendanceForm.itemConsultaId || null,
    })).data.atendimento;},
    onSuccess: async (atendimento) => {
      await refreshClinic();
      setCreateOpen(false);
      setAttendanceForm({ ...blankAttendance });
      navigate(`/consultorio/atendimentos/${atendimento.id}`);
    },
    onError: (e) => setError(getApiErrorMessage(e)),
  });

  const detail = detailQuery.data;
  const canEdit = hasPermission("consultorio.prontuario");
  const canWriteDetail=detail?.status!=="CANCELADO";
  const canWriteRecord=Boolean(detail&&canEdit&&!["CANCELADO","FINALIZADO"].includes(detail.status));
  const canPrescribe = canWriteDetail&&hasPermission("consultorio.prescrever");
  const canVaccinate = canWriteDetail&&hasPermission("consultorio.vacinas");
  const canExams = canWriteDetail&&hasPermission("consultorio.exames");
  const canDocuments = canWriteDetail&&hasPermission("consultorio.documentos");

  function openCreate() {
    setError("");
    setAttendanceForm({ ...blankAttendance });
    setCreateOpen(true);
  }

  function openDetail(id){navigate(`/consultorio/atendimentos/${id}`);}
  function setTab(value){navigate(`/consultorio/atendimentos/${detailId}/${value}`,{replace:true});}
  function editForm(update){
    const next=typeof update==="function"?update(formRef.current):update;
    formRef.current=next;setRecordForm(next);
    const dirty=Object.keys(diffRecord(next,baselineRef.current)).length>0;
    dirtyRef.current=dirty;setRecordDirty(dirty);setSaveError("");
  }
  // Keep a single request in flight. Save deltas only: a new weight is appended once,
  // then reset locally while the latest measured weight remains visible.
  async function perform(action){
    if(pendingRef.current||!detailId||!companyId||getSelectedCompanyId()!==companyId)return false;
    if(action==="save"&&!canWriteRecord)return false;
    const snapshot={...formRef.current};
    const delta=diffRecord(snapshot,baselineRef.current);
    if(action==="save"&&!Object.keys(delta).length)return true;
    pendingRef.current=true;setPending(true);setActiveAction(action);setSaveError("");setError("");
    try{
      const path=`/consultorio/atendimentos/${detailId}`;
      const payload={...delta,...(versionRef.current?{versaoProntuario:versionRef.current}:{})};
      let response;
      if(action==="save")response=await api.patch(path,payload);
      else if(action==="finalizar")response=await api.post(path+"/finalizar",payload);
      else response=await api.post(path+"/"+action,{});
      const updated=response.data.atendimento;
      if(!updated||updated.id!==detailId)throw Error("Não foi possível confirmar a gravação do prontuário.");
      const normalized=normalizeRecord(updated);
      const current=formRef.current;
      const next={...normalized};
      // Changes typed during saving remain in memory and are saved in the next cycle.
      for(const key of Object.keys(current))if(!same(current[key],snapshot[key]))next[key]=current[key];
      baselineRef.current=normalized;formRef.current=next;versionRef.current=updated.updatedAt;
      const dirty=Object.keys(diffRecord(next,normalized)).length>0;
      dirtyRef.current=dirty;setRecordDirty(dirty);setRecordForm(next);setSavedAt(new Date());queryClient.setQueryData(["clinic-detail",orgId,companyId,detailId],updated);
      // Avoid a refetch/reset cycle on every keystroke; update relevant lists on saves.
      void queryClient.invalidateQueries({queryKey:["clinic-pet-history"]});
      void queryClient.invalidateQueries({queryKey:["clinic-list"]});
      if(action!=="save"){await refreshClinic();}
      else if(Object.hasOwn(delta,"peso"))void queryClient.invalidateQueries({queryKey:["pets"]});
      return true;
    }catch(e){const message=getApiErrorMessage(e);if(action==="save"||action==="finalizar")setSaveError(message);else setError(message);return false;}
    finally{pendingRef.current=false;setPending(false);setActiveAction(null);}
  }
  useEffect(()=>{
    if(!canWriteRecord||!recordDirty||pending||saveError||attachmentBusy)return;
    const timer=setTimeout(()=>{void perform("save");},1800);
    return ()=>clearTimeout(timer);
  },[recordForm,recordDirty,canWriteRecord,pending,saveError,attachmentBusy]);
  async function startRecord(){if(dirtyRef.current&&!(await perform("save")))return;await perform("iniciar");}
  function finishRecord(){
    if(pending||attachmentBusy)return;
    if(!window.confirm("Finalizar o atendimento? As alterações do prontuário serão salvas, o registro ficará somente para leitura e o recebimento permanece no PDV."))return;
    void perform("finalizar");
  }
  function closeDetail(){
    if(pending||attachmentBusy)return;
    if(dirtyRef.current&&!window.confirm("Há alterações não salvas no prontuário. Deseja sair sem salvá-las?"))return;
    navigate("/consultorio");
  }
  if(detailId)return <div className="page-stack clinic-page pv-clinical-workspace pv-operation-page">
    <div className="pv-clinical-topbar"><button type="button" className="secondary-button" disabled={pending||attachmentBusy} onClick={closeDetail}><ArrowLeft size={17}/> Voltar ao consultório</button><span className="pv-clinical-company">{selectedCompany?.nomeFantasia||""}</span></div>
    {detailQuery.isLoading?<div className="panel loading-state">Carregando atendimento...</div>:detailQuery.isError||!detail?<section className="panel empty-state"><AlertCircle size={30}/><strong>Não foi possível abrir o atendimento</strong><p>{getApiErrorMessage(detailQuery.error,"Confira o CNPJ e o atendimento selecionado.")}</p><button className="secondary-button" onClick={()=>detailQuery.refetch()}>Tentar novamente</button></section>:<>
    <section className="pv-clinical-hero"><div className="pv-clinical-patient"><span className="pv-clinical-avatar"><PawPrint size={29}/></span><div><span className="pv-clinical-kicker">Atendimento clínico</span><h1>{detail.pet?.nome||"Paciente"}</h1><p>{[detail.pet?.especie?.nome,detail.pet?.raca?.nome,detail.pet?.sexo].filter(Boolean).join(" · ")||"Identificação do paciente"} <span>· Tutor: {detail.cliente?.nome}</span></p></div></div><span className={`badge pv-clinical-status ${statusBadge[detail.status]||"badge--muted"}`}>{statusLabels[detail.status]||detail.status}</span><div className="pv-clinical-meta">
     <div><UserRound size={19}/><span><small>Veterinário responsável</small><strong>{detail.veterinario?.nome||"Não definido"}</strong></span></div>
     <div><Wallet size={19}/><span><small>Comanda</small><strong>{detail.comanda?`#${detail.comanda.numero} · ${detail.comanda.status}`:"Ainda não aberta"}</strong></span></div>
     <div><Clock3 size={19}/><span><small>Entrada</small><strong>{formatDateTime(detail.agendadoPara||detail.createdAt)}</strong></span></div>
    </div></section>
    {detail.itemAgendado&&<InlineNotice tone="info">Serviço agendado: {detail.itemAgendado.nome}. {detail.status==="AGUARDANDO"?"O serviço será lançado ao iniciar, se ainda não registrado.":"Confira os procedimentos e a comanda."}</InlineNotice>}
    {error&&<InlineNotice tone="error">{error}</InlineNotice>}
    {saveError&&<InlineNotice tone="error">Alterações não confirmadas: {saveError} O texto permanece nesta página. <button type="button" className="secondary-button" disabled={pending||!canWriteRecord} onClick={()=>perform("save")}>Tentar salvar novamente</button></InlineNotice>}
    <nav className="pv-clinical-tabs" aria-label="Áreas do atendimento">{tabsClinic.map(([id,label,Icon])=><button key={id} type="button" aria-current={tab===id?"page":undefined} aria-pressed={tab===id} className={tab===id?"is-active":""} disabled={attachmentBusy||Boolean(activeAction&&activeAction!=="save")} onClick={()=>setTab(id)}><Icon size={17}/>{label}</button>)}</nav>
    <section className="pv-clinical-content">
      {tab==="prontuario"&&<><ProntuarioTab form={recordForm} setForm={editForm} detail={detail} readOnly={!canWriteRecord||Boolean(activeAction&&activeAction!=="save")}/><ClinicalAttachments key={detail.id} detail={detail} orgId={orgId} companyId={companyId} canEdit={canWriteRecord&&!pending} onBusy={setAttachmentBusy}/></>}
      {tab==="historico"&&<PetClinicalHistory petId={detail.pet?.id} currentId={detail.id}/>}
      {tab==="prescricoes"&&<PrescricoesTab detail={detail} products={products} canEdit={canPrescribe} refresh={refreshClinic}/>}
      {tab==="vacinas"&&<VacinasTab detail={detail} products={products} canEdit={canVaccinate} refresh={refreshClinic}/>}
      {tab==="vermifugos"&&<VermifugosTab detail={detail} products={products} canEdit={canVaccinate} refresh={refreshClinic}/>}
      {tab==="exames"&&<ExamesTab detail={detail} services={services} canEdit={canExams} refresh={refreshClinic}/>}
      {tab==="procedimentos"&&<ProcedimentosTab detail={detail} items={catalogQuery.data||[]} canEdit={canEdit&&canWriteDetail} refresh={refreshClinic}/>}
      {tab==="documentos"&&<DocumentosTab detail={detail} canEdit={canDocuments} refresh={refreshClinic}/>}
    </section>
    <footer className="pv-clinical-footer"><div className="pv-clinical-save-status" role="status">{pending?<><Clock3 size={17}/> Salvando...</>:saveError?<><AlertCircle size={17}/> Alterações não salvas</>:recordDirty?<><Clock3 size={17}/> Rascunho pendente</>:<><CheckCircle2 size={17}/> {savedAt?"Alterações salvas":detail.status==="FINALIZADO"?"Prontuário finalizado":"Prontuário atualizado"}</>}</div><div className="pv-clinical-footer-actions"><DetailFooter detail={detail} canEdit={canEdit} pending={pending||attachmentBusy} onStart={startRecord} onFinish={finishRecord} onSave={()=>perform("save")} onCancel={()=>{if(window.confirm("Cancelar este agendamento sem cobrança?"))void perform("cancelar");}}/></div></footer>
    </>}
  </div>;
  return (
    <div className="page-stack clinic-page pv-operation-page pv-clinical-list">
      <section className="page-heading pv-operation-hero">
        <div className="pv-care-title"><span className="pv-care-title-icon"><Stethoscope size={27}/></span><div>
          <h1>Consultório veterinário</h1>
          <p>Fila, prontuário, prescrições, vacinas, exames, documentos e lançamentos em comanda.</p>
        </div></div>
        <button className="primary-button" type="button" onClick={openCreate} disabled={!canEdit}>
          <Plus size={17} /> Novo atendimento
        </button>
      </section>

      <section className="clinic-summary-grid">
        <Summary icon={ClipboardList} label="Aguardando" value={summaryQuery.isLoading||summaryQuery.isError?"—":summaryQuery.data?.aguardando??0} />
        <Summary icon={Stethoscope} label="Em atendimento" value={summaryQuery.isLoading||summaryQuery.isError?"—":summaryQuery.data?.emAtendimento??0} />
        <Summary icon={ShieldCheck} label="Finalizados hoje" value={summaryQuery.isLoading||summaryQuery.isError?"—":summaryQuery.data?.finalizados??0} />
        <Summary icon={Activity} label="Total hoje" value={summaryQuery.isLoading||summaryQuery.isError?"—":summaryQuery.data?.total??0} />
      </section>

      <section className="panel table-panel">
        <div className="clinic-toolbar">
          <label className="search-box clinic-search">
            <Search size={17} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar tutor, pet ou queixa..." />
          </label>
          <input className="form-control clinic-date-filter" type="date" value={date} onChange={(e) => setDate(e.target.value||todayInput())} />
          <StyledSelect className="form-control clinic-status-filter" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Todos os status</option>
            <option value="AGUARDANDO">Aguardando</option>
            <option value="EM_ATENDIMENTO">Em atendimento</option>
            <option value="FINALIZADO">Finalizado</option>
            <option value="CANCELADO">Cancelado</option>
          </StyledSelect>
          <span className="toolbar__count">{listQuery.data?.length || 0} atendimentos</span>
        </div>

        {listQuery.isLoading ? <div className="loading-state">Carregando atendimentos...</div> :
          listQuery.isError ? <div className="empty-state"><Stethoscope size={30}/><strong>Não foi possível carregar o consultório</strong><p>{getApiErrorMessage(listQuery.error)}</p></div> :
          !listQuery.data?.length ? <div className="empty-state"><Stethoscope size={30}/><strong>Nenhum atendimento encontrado</strong><p>Crie um novo atendimento ou altere os filtros.</p></div> :
          <div className="table-scroll">
            <table className="data-table clinic-table">
              <thead><tr><th>Pet / Tutor</th><th>Queixa</th><th>Veterinário</th><th>Entrada</th><th>Status</th><th>Registros</th><th></th></tr></thead>
              <tbody>{listQuery.data.map((item) => (
                <tr key={item.id}>
                  <td><strong>{item.pet?.nome}</strong><small>{item.cliente?.nome} · {item.pet?.especie?.nome || "—"}{item.pet?.raca?.nome ? ` · ${item.pet.raca.nome}` : ""}</small></td>
                  <td>{item.queixaPrincipal || "Sem queixa registrada"}{item.itemAgendado&&<small>Agendado: {item.itemAgendado.nome}</small>}</td>
                  <td>{item.veterinario?.nome || "—"}</td>
                  <td>{formatDateTime(item.agendadoPara || item.createdAt)}</td>
                  <td><span className={`badge ${statusBadge[item.status] || "badge--muted"}`}>{statusLabels[item.status] || item.status}</span></td>
                  <td><span className="clinic-counts">{item._count?.prescricoes || 0} Rx · {item._count?.exames || 0} exames · {item._count?.vacinas || 0} vacinas</span></td>
                  <td className="table-actions-col"><button className="ghost-button" type="button" onClick={() => openDetail(item.id)}>Abrir</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>}
      </section>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Novo atendimento" subtitle="Abra a ficha e, se desejar, já lance a consulta na comanda." size="lg" footer={<><button className="secondary-button" onClick={() => setCreateOpen(false)}>Cancelar</button><button className="primary-button" disabled={createMutation.isPending||!attendanceForm.clienteId||!attendanceForm.petId||!commandOptions.valid} onClick={() => createMutation.mutate()}>{createMutation.isPending ? "Abrindo..." : "Abrir atendimento"}</button></>}>
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
        <div className="form-grid form-grid--2">
          <QuickTutorPet key={`clinic:${orgId}:${companyId}`} clients={clients} clienteId={attendanceForm.clienteId} petId={attendanceForm.petId} disabled={createMutation.isPending}
             onTutorChange={clienteId=>setAttendanceForm(f=>({...f,clienteId,petId:"",comandaId:""}))}
             onPetChange={petId=>setAttendanceForm(f=>({...f,petId}))}/>
          <FormField label="Peso atual (kg)"><input className="form-control" type="number" step="0.01" min="0" value={attendanceForm.peso} onChange={(e) => setAttendanceForm((f) => ({ ...f, peso: e.target.value }))}/></FormField>
          <FormField label="Serviço de consulta"><StyledSelect className="form-control" value={attendanceForm.itemConsultaId} onChange={(e) => setAttendanceForm((f) => ({ ...f, itemConsultaId: e.target.value }))}><option value="">Sem cobrança agora</option>{services.map((item) => <option key={item.id} value={item.id}>{item.nome} · {formatCurrency(item.precoVenda)}</option>)}</StyledSelect></FormField>
          <FormField label="Queixa principal" className="form-field--span-2"><textarea className="form-control" rows="4" value={attendanceForm.queixaPrincipal} onChange={(e) => setAttendanceForm((f) => ({ ...f, queixaPrincipal: e.target.value }))}/></FormField>
        </div>
        <ServiceCommandSelector clienteId={attendanceForm.clienteId} value={attendanceForm.comandaId} optionsState={commandOptions} disabled={createMutation.isPending} onChange={comandaId=>setAttendanceForm(f=>({...f,comandaId}))}/>
        <label className="check-card check-card--compact"><input type="checkbox" checked={attendanceForm.lancarComanda} onChange={(e) => setAttendanceForm((f) => ({ ...f, lancarComanda: e.target.checked }))}/><span><strong>Lançar consulta na comanda</strong><small>O PDV fará o recebimento posteriormente pelo CNPJ atual.</small></span></label>
      </Modal>

    </div>
  );
}

function Summary({ icon: Icon, label, value }) {
  return <div className="clinic-summary-card"><span><Icon size={18}/></span><div><small>{label}</small><strong>{value}</strong></div></div>;
}

function DetailFooter({ detail, canEdit, pending, onStart, onFinish, onSave,onCancel }) {
  return <>
    {detail.status === "AGUARDANDO" && canEdit && !detail.comandaId && !detail.registroClinico?.children?.length && !["procedimentos","vacinas","vermifugacoes","prescricoes","exames","documentos"].some(k=>detail[k]?.length) ? <button className="secondary-button" disabled={pending} onClick={onCancel}>Cancelar agendamento</button> : null}
    {detail.status === "AGUARDANDO" && canEdit ? <button className="secondary-button" disabled={pending} onClick={onStart}>Iniciar atendimento</button> : null}
    {detail.status === "EM_ATENDIMENTO" && canEdit ? <button className="secondary-button" disabled={pending} onClick={onFinish}>Finalizar atendimento</button> : null}
    {canEdit && !["CANCELADO","FINALIZADO"].includes(detail.status) ? <button className="primary-button" disabled={pending} onClick={onSave}>{pending ? "Salvando..." : "Salvar prontuário"}</button> : null}
  </>;
}

function ProntuarioTab({ form, setForm, detail,readOnly }) {
  const field = (name, value) => setForm((f) => ({ ...f, [name]: value }));
  const measured=detail.pesoAtendimento||detail.pet?.pesos?.find(p=>p.origem==="CONSULTORIO"&&p.observacao===`Atendimento ${detail.id}`);
  return <div className="clinic-tab-content pv-clinical-prontuario">
    <section className="pv-clinical-section"><header><span className="pv-clinical-section-icon" data-tone="green"><Activity size={22}/></span><div><h2>Parâmetros clínicos</h2><p>Sinais vitais e medidas do paciente.</p></div></header>
    <fieldset disabled={readOnly} style={{border:0,padding:0,margin:0,minWidth:0,display:"grid",gap:13}}>
    <div className="clinic-vitals-grid">
      <FormField label="Peso (kg)"><input className="form-control" type="number" step="0.01" value={form.peso} placeholder={measured?.peso?String(measured.peso):"—"} onChange={(e) => field("peso", e.target.value)}/></FormField>
      <FormField label="Temperatura °C"><input className="form-control" type="number" step="0.1" value={form.temperatura} onChange={(e) => field("temperatura", e.target.value)}/></FormField>
      <FormField label="FC (bpm)"><input className="form-control" type="number" value={form.frequenciaCardiaca} onChange={(e) => field("frequenciaCardiaca", e.target.value)}/></FormField>
      <FormField label="FR (mpm)"><input className="form-control" type="number" value={form.frequenciaRespiratoria} onChange={(e) => field("frequenciaRespiratoria", e.target.value)}/></FormField>
      <FormField label="TPC (s)"><input className="form-control" type="number" step="0.1" value={form.tpcSegundos} onChange={(e) => field("tpcSegundos", e.target.value)}/></FormField>
      <FormField label="Hidratação"><input className="form-control" value={form.hidratacao} onChange={(e) => field("hidratacao", e.target.value)}/></FormField>
      <FormField label="Mucosas"><input className="form-control" value={form.mucosas} onChange={(e) => field("mucosas", e.target.value)}/></FormField>
      <div className="clinic-last-weight"><span>Peso neste atendimento</span><strong>{measured?.peso ? `${measured.peso} kg` : "—"}</strong></div>
    </div>
    </fieldset></section>
    <section className="pv-clinical-section"><header><span className="pv-clinical-section-icon"><ClipboardList size={22}/></span><div><h2>Registro clínico</h2><p>Escreva a avaliação e evolução do atendimento.</p></div></header>
      <ClinicalRichEditor value={form.registroClinico} onChange={value=>field("registroClinico",value)} readOnly={readOnly}/>
      <details className="pv-clinical-legacy" open={readOnly&&["queixaPrincipal","anamnese","exameFisico","diagnostico","conduta","observacoesInternas"].some(k=>form[k])?true:undefined}><summary>Campos clínicos estruturados {["queixaPrincipal","anamnese","exameFisico","diagnostico","conduta","observacoesInternas"].some(k=>form[k])?"· registros existentes":""}</summary><fieldset disabled={readOnly} style={{border:0,padding:0,margin:0,minWidth:0}}>
    <div className="form-grid form-grid--2 clinic-record-grid">
      <FormField label="Queixa principal"><textarea className="form-control" rows="4" value={form.queixaPrincipal} onChange={(e) => field("queixaPrincipal", e.target.value)}/></FormField>
      <FormField label="Anamnese"><textarea className="form-control" rows="4" value={form.anamnese} onChange={(e) => field("anamnese", e.target.value)}/></FormField>
      <FormField label="Exame físico"><textarea className="form-control" rows="5" value={form.exameFisico} onChange={(e) => field("exameFisico", e.target.value)}/></FormField>
      <FormField label="Diagnóstico / hipóteses"><textarea className="form-control" rows="5" value={form.diagnostico} onChange={(e) => field("diagnostico", e.target.value)}/></FormField>
      <FormField label="Conduta"><textarea className="form-control" rows="5" value={form.conduta} onChange={(e) => field("conduta", e.target.value)}/></FormField>
      <FormField label="Observações internas"><textarea className="form-control" rows="5" value={form.observacoesInternas} onChange={(e) => field("observacoesInternas", e.target.value)}/></FormField>
    </div>
    </fieldset></details></section>
  </div>;
}

function PetClinicalHistory({petId,currentId}){
 const {selectedCompany,selectedOrganization}=useAuth();
 const [page,setPage]=useState(1),[search,setSearch]=useState(""),[filter,setFilter]=useState(""),[date,setDate]=useState(""),[selected,setSelected]=useState(null);
 const deferred=useDeferredValue(search);
 const query=useQuery({queryKey:["clinic-pet-history",selectedOrganization?.id,selectedCompany?.id,petId,page,deferred,filter,date],enabled:Boolean(petId),queryFn:async()=>(await api.get(`/consultorio/pets/${petId}/historico`,{params:{pagina:page,busca:deferred||undefined,status:filter||undefined,...(date?dayRange(date):{})}})).data});
 const rows=(query.data?.dados||[]).filter(i=>i.id!==currentId);
 const details=useQuery({queryKey:["clinic-history-detail",selectedOrganization?.id,selectedCompany?.id,selected],enabled:Boolean(selected),queryFn:async()=>(await api.get(`/consultorio/atendimentos/${selected}`)).data.atendimento});
 return <section className="pv-clinical-section pv-clinical-history"><header><span className="pv-clinical-section-icon"><History size={22}/></span><div><h2>Histórico clínico</h2><p>Atendimentos do paciente neste CNPJ.</p></div></header>
 <div className="pv-clinical-history-filter"><label className="search-box"><Search size={18}/><input aria-label="Buscar histórico" placeholder="Queixa, diagnóstico ou veterinário" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);setSelected(null);}}/></label><StyledSelect aria-label="Situação do histórico" value={filter} onChange={e=>{setFilter(e.target.value);setPage(1);setSelected(null);}}><option value="">Todas as situações</option>{Object.entries(statusLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</StyledSelect><label className="pv-clinical-date"><CalendarDays size={16}/><input type="date" aria-label="Data do histórico" value={date} onChange={e=>{setDate(e.target.value);setPage(1);setSelected(null);}}/></label></div>
 {query.isLoading?<div className="loading-state">Carregando histórico...</div>:query.isError?<InlineNotice tone="error">Não foi possível consultar o histórico. <button className="secondary-button" onClick={()=>query.refetch()}>Tentar novamente</button></InlineNotice>:!rows.length?<div className="empty-state"><History size={28}/><strong>Nenhum atendimento anterior nesta página</strong><p>Altere os filtros ou consulte as outras páginas.</p></div>:<div className="pv-clinical-timeline">{rows.map(item=><article key={item.id}><span className="pv-clinical-section-icon"><Stethoscope size={20}/></span><div className="pv-clinical-timeline-text"><strong>{formatDateTime(item.agendadoPara||item.createdAt)}</strong><small>{item.veterinario?.nome||"Veterinário não definido"}</small><p>{item.queixaPrincipal||"Sem queixa registrada"}</p>{item.diagnostico&&<p>{item.diagnostico}</p>}<div className="pv-clinical-history-counts">{[["prescricoes","receitas"],["vacinas","vacinas"],["exames","exames"],["procedimentos","procedimentos"],["documentos","documentos"]].filter(([key])=>item._count?.[key]).map(([key,label])=><span key={key}>{item._count[key]} {label}</span>)}</div></div><span className={`badge ${statusBadge[item.status]}`}>{statusLabels[item.status]}</span><button type="button" className="secondary-button" onClick={()=>setSelected(selected===item.id?null:item.id)}><Eye size={16}/>{selected===item.id?"Ocultar":"Consultar"}</button>
 {selected===item.id&&<div className="pv-clinical-history-detail">{details.isLoading?<p>Carregando prontuário...</p>:details.isError?<InlineNotice tone="error">Não foi possível carregar o registro.</InlineNotice>:details.data?.pet?.id===petId?<><ProntuarioTab form={normalizeRecord(details.data)} setForm={()=>{}} detail={details.data} readOnly/><ClinicalAttachments detail={details.data} orgId={selectedOrganization?.id} companyId={selectedCompany?.id} canEdit={false}/><Link className="secondary-button" target="_blank" rel="noopener noreferrer" to={`/consultorio/atendimentos/${item.id}`}>Abrir ficha completa em outra aba</Link></>:null}</div>}
 </article>)}</div>}
 {query.data&&<div className="pv-clinical-pagination"><span>Página {page} de {Math.max(1,Math.ceil(query.data.total/query.data.limite))}</span><button className="secondary-button" disabled={page<=1} onClick={()=>{setPage(p=>p-1);setSelected(null);}}><ChevronLeft size={16}/> Anterior</button><button className="secondary-button" disabled={page*query.data.limite>=query.data.total} onClick={()=>{setPage(p=>p+1);setSelected(null);}}>Próxima <ChevronRight size={16}/></button></div>}
 </section>;
}

function PrescricoesTab({ detail, products, canEdit, refresh }) {
  const [orientacoes, setOrientacoes] = useState("");
  const [itens, setItens] = useState([{ ...blankPrescriptionItem }]);
  const [error, setError] = useState("");
  const mutation = useMutation({
    mutationFn: async () => (await api.post(`/consultorio/atendimentos/${detail.id}/prescricoes`, { orientacoes: orientacoes || null, itens: itens.map((i) => ({ ...i, itemCatalogoId: i.itemCatalogoId || null })) })).data,
    onSuccess: async () => { setOrientacoes(""); setItens([{ ...blankPrescriptionItem }]); await refresh(); },
    onError: (e) => setError(getApiErrorMessage(e)),
  });
  const update = (index, patch) => setItens((all) => all.map((item, i) => i === index ? { ...item, ...patch } : item));
  return <div className="clinic-tab-content">
    {canEdit ? <section className="clinic-editor-card"><div className="clinic-editor-title"><strong>Nova prescrição</strong><span>Registre medicamentos e orientações.</span></div>{error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
      <div className="clinic-prescription-lines">{itens.map((item, index) => <div className="clinic-prescription-line" key={index}>
        <StyledSelect className="form-control" value={item.itemCatalogoId} onChange={(e) => { const selected = products.find((p) => p.id === e.target.value); update(index, { itemCatalogoId: e.target.value, medicamento: selected?.nome || item.medicamento }); }}><option value="">Catálogo (opcional)</option>{products.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</StyledSelect>
        <input className="form-control" placeholder="Medicamento" value={item.medicamento} onChange={(e) => update(index, { medicamento: e.target.value })}/>
        <input className="form-control" placeholder="Dose" value={item.dose} onChange={(e) => update(index, { dose: e.target.value })}/>
        <input className="form-control" placeholder="Via" value={item.via} onChange={(e) => update(index, { via: e.target.value })}/>
        <input className="form-control" placeholder="Frequência" value={item.frequencia} onChange={(e) => update(index, { frequencia: e.target.value })}/>
        <input className="form-control" placeholder="Duração" value={item.duracao} onChange={(e) => update(index, { duracao: e.target.value })}/>
        <button className="icon-button table-action" onClick={() => setItens((all) => all.filter((_, i) => i !== index))}>×</button>
      </div>)}</div>
      <button className="ghost-button" onClick={() => setItens((all) => [...all, { ...blankPrescriptionItem }])}><Plus size={14}/> Medicamento</button>
      <textarea className="form-control" rows="3" placeholder="Orientações gerais" value={orientacoes} onChange={(e) => setOrientacoes(e.target.value)}/>
      <div className="clinic-editor-actions"><button className="primary-button" disabled={mutation.isPending || !itens.some((i) => i.medicamento.trim())} onClick={() => mutation.mutate()}>Emitir prescrição</button></div>
    </section> : null}
    <div className="clinic-history-list">{detail.prescricoes?.length ? detail.prescricoes.map((rx) => <article className="clinic-history-card" key={rx.id}><header><strong>Prescrição · {formatDateTime(rx.emitidaEm)}</strong><span>{rx.veterinario?.nome || "Veterinário"}</span></header>{rx.itens.map((item) => <div className="clinic-history-line" key={item.id}><b>{item.medicamento}</b><span>{[item.dose, item.via, item.frequencia, item.duracao].filter(Boolean).join(" · ") || "Sem posologia detalhada"}</span></div>)}{rx.orientacoes ? <p>{rx.orientacoes}</p> : null}</article>) : <div className="mini-empty">Nenhuma prescrição registrada.</div>}</div>
  </div>;
}

function VacinasTab({ detail, products, canEdit, refresh }) {
  const [form, setForm] = useState({ itemCatalogoId: "", nomeVacina: "", fabricante: "", numeroLote: "", dataValidade: "", dose: "", via: "SC", local: "", proximaDose: "", observacoes: "", consumirEstoque: false, quantidadeEstoque: 1 });
  const [error, setError] = useState("");
  const mutation = useMutation({ mutationFn: async () => (await api.post(`/consultorio/atendimentos/${detail.id}/vacinas`, form)).data, onSuccess: async () => { setForm({ itemCatalogoId: "", nomeVacina: "", fabricante: "", numeroLote: "", dataValidade: "", dose: "", via: "SC", local: "", proximaDose: "", observacoes: "", consumirEstoque: false, quantidadeEstoque: 1 }); await refresh(); }, onError: (e) => setError(getApiErrorMessage(e)) });
  return <SimpleClinicalTab title="Registrar vacina" canEdit={canEdit} error={error} action={<button className="primary-button" disabled={mutation.isPending || !form.nomeVacina.trim()} onClick={() => mutation.mutate()}>Registrar aplicação</button>} editor={<div className="form-grid form-grid--3">
    <FormField label="Produto do estoque"><StyledSelect className="form-control" value={form.itemCatalogoId} onChange={(e) => { const p = products.find((i) => i.id === e.target.value); setForm((f) => ({ ...f, itemCatalogoId: e.target.value, nomeVacina: p?.nome || f.nomeVacina })); }}><option value="">Sem vínculo</option>{products.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</StyledSelect></FormField>
    <FormField label="Vacina"><input className="form-control" value={form.nomeVacina} onChange={(e) => setForm({ ...form, nomeVacina: e.target.value })}/></FormField>
    <FormField label="Fabricante"><input className="form-control" value={form.fabricante} onChange={(e) => setForm({ ...form, fabricante: e.target.value })}/></FormField>
    <FormField label="Lote"><input className="form-control" value={form.numeroLote} onChange={(e) => setForm({ ...form, numeroLote: e.target.value })}/></FormField>
    <FormField label="Validade"><input className="form-control" type="date" value={form.dataValidade} onChange={(e) => setForm({ ...form, dataValidade: e.target.value })}/></FormField>
    <FormField label="Dose"><input className="form-control" value={form.dose} onChange={(e) => setForm({ ...form, dose: e.target.value })}/></FormField>
    <FormField label="Via"><input className="form-control" value={form.via} onChange={(e) => setForm({ ...form, via: e.target.value })}/></FormField>
    <FormField label="Local"><input className="form-control" value={form.local} onChange={(e) => setForm({ ...form, local: e.target.value })}/></FormField>
    <FormField label="Próxima dose"><input className="form-control" type="date" value={form.proximaDose} onChange={(e) => setForm({ ...form, proximaDose: e.target.value })}/></FormField>
    <label className="check-card clinic-stock-check"><input type="checkbox" checked={form.consumirEstoque} onChange={(e) => setForm({ ...form, consumirEstoque: e.target.checked })}/><span><strong>Baixar estoque</strong><small>FEFO automático quando houver lote.</small></span></label>
  </div>} list={detail.vacinas?.length ? detail.vacinas.map((v) => <article className="clinic-history-card" key={v.id}><header><strong>{v.nomeVacina}</strong><span>{formatDateTime(v.aplicadaEm)}</span></header><div className="clinic-history-line"><b>Lote {v.numeroLote || "—"}</b><span>Val. {formatDate(v.dataValidade)} · Próxima {formatDate(v.proximaDose)}</span></div></article>) : <div className="mini-empty">Nenhuma vacina registrada.</div>} />;
}

function VermifugosTab({ detail, products, canEdit, refresh }) {
  const [form, setForm] = useState({ itemCatalogoId: "", produto: "", principioAtivo: "", dose: "", numeroLote: "", dataValidade: "", proximaDose: "", observacoes: "", consumirEstoque: false, quantidadeEstoque: 1 });
  const [error, setError] = useState("");
  const mutation = useMutation({ mutationFn: async () => (await api.post(`/consultorio/atendimentos/${detail.id}/vermifugacoes`, form)).data, onSuccess: async () => { setForm({ itemCatalogoId: "", produto: "", principioAtivo: "", dose: "", numeroLote: "", dataValidade: "", proximaDose: "", observacoes: "", consumirEstoque: false, quantidadeEstoque: 1 }); await refresh(); }, onError: (e) => setError(getApiErrorMessage(e)) });
  return <SimpleClinicalTab title="Registrar vermifugação" canEdit={canEdit} error={error} action={<button className="primary-button" disabled={mutation.isPending || !form.produto.trim()} onClick={() => mutation.mutate()}>Registrar</button>} editor={<div className="form-grid form-grid--3">
    <FormField label="Produto do estoque"><StyledSelect className="form-control" value={form.itemCatalogoId} onChange={(e) => { const p = products.find((i) => i.id === e.target.value); setForm((f) => ({ ...f, itemCatalogoId: e.target.value, produto: p?.nome || f.produto })); }}><option value="">Sem vínculo</option>{products.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</StyledSelect></FormField>
    <FormField label="Produto"><input className="form-control" value={form.produto} onChange={(e) => setForm({ ...form, produto: e.target.value })}/></FormField>
    <FormField label="Princípio ativo"><input className="form-control" value={form.principioAtivo} onChange={(e) => setForm({ ...form, principioAtivo: e.target.value })}/></FormField>
    <FormField label="Dose"><input className="form-control" value={form.dose} onChange={(e) => setForm({ ...form, dose: e.target.value })}/></FormField>
    <FormField label="Lote"><input className="form-control" value={form.numeroLote} onChange={(e) => setForm({ ...form, numeroLote: e.target.value })}/></FormField>
    <FormField label="Próxima dose"><input className="form-control" type="date" value={form.proximaDose} onChange={(e) => setForm({ ...form, proximaDose: e.target.value })}/></FormField>
    <label className="check-card clinic-stock-check"><input type="checkbox" checked={form.consumirEstoque} onChange={(e) => setForm({ ...form, consumirEstoque: e.target.checked })}/><span><strong>Baixar estoque</strong><small>Registra consumo interno.</small></span></label>
  </div>} list={detail.vermifugacoes?.length ? detail.vermifugacoes.map((v) => <article className="clinic-history-card" key={v.id}><header><strong>{v.produto}</strong><span>{formatDateTime(v.aplicadaEm)}</span></header><div className="clinic-history-line"><b>{v.dose || "Dose não informada"}</b><span>Próxima {formatDate(v.proximaDose)}</span></div></article>) : <div className="mini-empty">Nenhuma vermifugação registrada.</div>} />;
}

function ExamesTab({ detail, services, canEdit, refresh }) {
  const [form, setForm] = useState({ itemCatalogoId: "", nome: "", observacoes: "", lancarComanda: true });
  const [selected, setSelected] = useState(null);
  const [result, setResult] = useState({ status: "RESULTADO_DISPONIVEL", resultadoTexto: "", arquivoUrl: "" });
  const [error, setError] = useState("");
  const create = useMutation({ mutationFn: async () => (await api.post(`/consultorio/atendimentos/${detail.id}/exames`, form)).data, onSuccess: async () => { setForm({ itemCatalogoId: "", nome: "", observacoes: "", lancarComanda: true }); await refresh(); }, onError: (e) => setError(getApiErrorMessage(e)) });
  const update = useMutation({ mutationFn: async () => (await api.patch(`/consultorio/atendimentos/${detail.id}/exames/${selected.id}`, result)).data, onSuccess: async () => { setSelected(null); setResult({ status: "RESULTADO_DISPONIVEL", resultadoTexto: "", arquivoUrl: "" }); await refresh(); }, onError: (e) => setError(getApiErrorMessage(e)) });
  return <div className="clinic-tab-content">
    {canEdit ? <section className="clinic-editor-card"><div className="clinic-editor-title"><strong>Solicitar exame</strong><span>O serviço pode ser lançado automaticamente na comanda.</span></div>{error ? <InlineNotice tone="error">{error}</InlineNotice> : null}<div className="form-grid form-grid--2"><FormField label="Serviço do catálogo"><StyledSelect className="form-control" value={form.itemCatalogoId} onChange={(e) => { const item = services.find((s) => s.id === e.target.value); setForm((f) => ({ ...f, itemCatalogoId: e.target.value, nome: item?.nome || f.nome })); }}><option value="">Sem vínculo</option>{services.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</StyledSelect></FormField><FormField label="Exame"><input className="form-control" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })}/></FormField></div><label className="check-card check-card--compact"><input type="checkbox" checked={form.lancarComanda} onChange={(e) => setForm({ ...form, lancarComanda: e.target.checked })}/><span><strong>Lançar na comanda</strong><small>Usa o preço atual do serviço selecionado.</small></span></label><div className="clinic-editor-actions"><button className="primary-button" disabled={create.isPending || !form.nome.trim()} onClick={() => create.mutate()}>Solicitar exame</button></div></section> : null}
    {selected ? <section className="clinic-editor-card clinic-result-card"><div className="clinic-editor-title"><strong>Atualizar exame: {selected.nome}</strong><span>Registre andamento e resultado.</span></div><div className="form-grid form-grid--2"><FormField label="Status"><StyledSelect className="form-control" value={result.status} onChange={(e) => setResult({ ...result, status: e.target.value })}>{Object.entries(exameLabels).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</StyledSelect></FormField><FormField label="Arquivo / URL"><input className="form-control" value={result.arquivoUrl} onChange={(e) => setResult({ ...result, arquivoUrl: e.target.value })}/></FormField><FormField label="Resultado" className="form-field--span-2"><textarea className="form-control" rows="5" value={result.resultadoTexto} onChange={(e) => setResult({ ...result, resultadoTexto: e.target.value })}/></FormField></div><div className="clinic-editor-actions"><button className="secondary-button" onClick={() => setSelected(null)}>Cancelar</button><button className="primary-button" onClick={() => update.mutate()}>Salvar resultado</button></div></section> : null}
    <div className="clinic-history-list">{detail.exames?.length ? detail.exames.map((exam) => <article className="clinic-history-card" key={exam.id}><header><strong>{exam.nome}</strong><span>{exameLabels[exam.status] || exam.status}</span></header><div className="clinic-history-line"><b>{formatDateTime(exam.solicitadoEm)}</b><span>{exam.resultadoTexto || "Sem resultado informado"}</span></div>{canEdit ? <button className="ghost-button" onClick={() => { setSelected(exam); setResult({ status: exam.status, resultadoTexto: exam.resultadoTexto || "", arquivoUrl: exam.arquivoUrl || "" }); }}>Atualizar</button> : null}</article>) : <div className="mini-empty">Nenhum exame solicitado.</div>}</div>
  </div>;
}

function ProcedimentosTab({ detail, items, canEdit, refresh }) {
  const [form, setForm] = useState({ itemCatalogoId: "", quantidade: 1, observacoes: "", lancarComanda: true });
  const [error, setError] = useState("");
  const mutation = useMutation({ mutationFn: async () => (await api.post(`/consultorio/atendimentos/${detail.id}/procedimentos`, { ...form, quantidade: Number(form.quantidade) })).data, onSuccess: async () => { setForm({ itemCatalogoId: "", quantidade: 1, observacoes: "", lancarComanda: true }); await refresh(); }, onError: (e) => setError(getApiErrorMessage(e)) });
  const servico=items.find(i=>i.id===form.itemCatalogoId)?.tipo==="SERVICO";
  const qtd=Number(form.quantidade);
  const qtdValida=Number.isFinite(qtd)&&qtd>0&&(!servico||Number.isInteger(qtd));
  return <SimpleClinicalTab title="Adicionar procedimento" canEdit={canEdit} error={error} action={<button className="primary-button" disabled={mutation.isPending || !form.itemCatalogoId || !qtdValida} onClick={() => mutation.mutate()}>Adicionar</button>} editor={<div className="form-grid form-grid--2"><FormField label="Produto/serviço"><StyledSelect className="form-control" value={form.itemCatalogoId} onChange={(e) => {const id=e.target.value;setForm({...form,itemCatalogoId:id,quantidade:items.find(i=>i.id===id)?.tipo==="SERVICO"?1:form.quantidade});}}><option value="">Selecione...</option>{items.map((i) => <option key={i.id} value={i.id}>{i.nome} · {formatCurrency(i.precoVenda)}</option>)}</StyledSelect></FormField><FormField label="Quantidade"><input className="form-control" type="number" min={servico?1:0.001} step={servico?1:0.001} value={form.quantidade} onChange={(e) => setForm({ ...form, quantidade: e.target.value })}/></FormField><label className="check-card check-card--compact"><input type="checkbox" checked={form.lancarComanda} onChange={(e) => setForm({ ...form, lancarComanda: e.target.checked })}/><span><strong>Lançar na comanda</strong><small>Será cobrado no PDV depois.</small></span></label></div>} list={detail.procedimentos?.length ? detail.procedimentos.map((p) => <article className="clinic-history-card" key={p.id}><header><strong>{p.itemCatalogo?.nome}</strong><span>{formatDateTime(p.realizadoEm)}</span></header><div className="clinic-history-line"><b>{p.quantidade} × {formatCurrency(p.valorUnitario)}</b><span>{p.comandaItem?.status==="CANCELADO"?"Lançamento cancelado no PDV":p.comandaItemId ? "Lançado na comanda" : "Sem cobrança vinculada"}</span></div></article>) : <div className="mini-empty">Nenhum procedimento registrado.</div>} />;
}

function DocumentosTab({ detail, canEdit, refresh }) {
  const [form, setForm] = useState({ tipo: "ATESTADO", titulo: "", conteudo: "", visivelCliente: true });
  const [error, setError] = useState("");
  const mutation = useMutation({ mutationFn: async () => (await api.post(`/consultorio/atendimentos/${detail.id}/documentos`, form)).data, onSuccess: async () => { setForm({ tipo: "ATESTADO", titulo: "", conteudo: "", visivelCliente: true }); await refresh(); }, onError: (e) => setError(getApiErrorMessage(e)) });
  return <SimpleClinicalTab title="Emitir documento" canEdit={canEdit} error={error} action={<button className="primary-button" disabled={mutation.isPending || !form.titulo.trim() || !form.conteudo.trim()} onClick={() => mutation.mutate()}>Salvar documento</button>} editor={<div className="form-grid form-grid--2"><FormField label="Tipo"><StyledSelect className="form-control" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}><option value="ATESTADO">Atestado</option><option value="RECEITA">Receita</option><option value="RELATORIO">Relatório</option><option value="ORIENTACAO">Orientação</option><option value="OUTRO">Outro</option></StyledSelect></FormField><FormField label="Título"><input className="form-control" value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })}/></FormField><FormField label="Conteúdo" className="form-field--span-2"><textarea className="form-control" rows="8" value={form.conteudo} onChange={(e) => setForm({ ...form, conteudo: e.target.value })}/></FormField><label className="check-card check-card--compact"><input type="checkbox" checked={form.visivelCliente} onChange={(e) => setForm({ ...form, visivelCliente: e.target.checked })}/><span><strong>Visível ao cliente</strong><small>Preparado para o futuro portal/app.</small></span></label></div>} list={detail.documentos?.length ? detail.documentos.map((doc) => <article className="clinic-history-card" key={doc.id}><header><strong>{doc.titulo}</strong><span>{doc.tipo} · {formatDateTime(doc.emitidoEm)}</span></header><p>{doc.conteudo}</p></article>) : <div className="mini-empty">Nenhum documento emitido.</div>} />;
}

function SimpleClinicalTab({ title, canEdit, error, editor, action, list }) {
  return <div className="clinic-tab-content">{canEdit ? <section className="clinic-editor-card"><div className="clinic-editor-title"><strong>{title}</strong></div>{error ? <InlineNotice tone="error">{error}</InlineNotice> : null}{editor}<div className="clinic-editor-actions">{action}</div></section> : null}<div className="clinic-history-list">{list}</div></div>;
}

