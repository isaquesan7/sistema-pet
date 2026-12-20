import StyledSelect from "../components/StyledSelect.jsx";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useLocation, Link } from "react-router-dom";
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
  Syringe, ArrowLeft, History, PawPrint, UserRound, Clock3, CheckCircle2, AlertCircle, ChevronLeft, ChevronRight, Eye, CalendarDays, Wallet, XCircle,
} from "lucide-react";
import api, { getApiErrorMessage } from "../lib/api.js";
import { formatCurrency, formatDateTime } from "../lib/formatters.js";
import { useAuth } from "../context/AuthContext.jsx";
import Modal from "../components/Modal.jsx";
import FormField from "../components/FormField.jsx";
import InlineNotice from "../components/InlineNotice.jsx";
import ServiceCommandSelector,{useServiceCommandOptions} from "../components/ServiceCommandSelector.jsx";
import QuickTutorPet from "../components/QuickTutorPet.jsx";
import {getSelectedCompanyId} from "../lib/storage.js";
import ClinicalRichEditor,{emptyClinicalRecord} from "../components/ClinicalRichEditor.jsx";
import ClinicalAttachments from "../components/ClinicalAttachments.jsx";
import ClinicalApplications from "../components/ClinicalApplications.jsx";
import ClinicalServices from "../components/ClinicalServices.jsx";
import ClinicalAgenda from "../components/ClinicalAgenda.jsx";
import ClinicalIssuance from "../components/ClinicalIssuance.jsx";
import {ClinicalReturnSummary,ClinicalReturnModal,canScheduleReturn,useClinicProfessionals} from "../components/ClinicalReturns.jsx";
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
  const location=useLocation();
  const { hasPermission,selectedCompany,selectedOrganization } = useAuth();
  const companyId=selectedCompany?.id;const orgId=selectedOrganization?.id;
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [listView,setListView]=useState("agenda");
  const [status, setStatus] = useState("");
  const [vetFilter,setVetFilter]=useState("");
  const [returnOpen,setReturnOpen]=useState(false);
  const [cancelOpen,setCancelOpen]=useState(false),[cancelError,setCancelError]=useState("");
  const [date, setDate] = useState(todayInput());
  const [createOpen, setCreateOpen] = useState(false);
  // A pet-hub launch is a one-time intent, validated against the current
  // company and the server before presenting the original creation dialog.
  const [prefill]=useState(()=>{
    const request=location.state?.clinicalPet;
    return !detailId&&request?.orgId===orgId&&request?.companyId===companyId&&request?.petId&&request?.clienteId?request:null;
  });
  const [prefillHandled,setPrefillHandled]=useState(false);
  const [attendanceForm, setAttendanceForm] = useState({ ...blankAttendance });
  const [issuanceDraft,setIssuanceDraft]=useState(false);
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

  const prefillQuery=useQuery({
    queryKey:["clinic-prefill-pet",orgId,companyId,prefill?.petId],
    enabled:Boolean(prefill&&hasPermission("consultorio.prontuario")&&!detailId),
    queryFn:async()=>(await api.get(`/pets/${prefill.petId}`)).data.pet,
    retry:false,
  });
  const prefillPet=prefillQuery.data;
  const validPrefill=Boolean(prefillPet&&prefillPet.id===prefill?.petId&&prefillPet.clienteId===prefill.clienteId&&prefillPet.cliente?.id===prefill.clienteId&&prefillPet.ativo!==false&&prefillPet.cliente.ativo!==false);

  const catalogQuery = useQuery({
    queryKey: ["clinic-catalog",orgId,companyId],
    queryFn: async () => (await api.get("/catalogo/itens", { params: { ativo: true } })).data.dados || [],
  });

  const summaryQuery = useQuery({
    queryKey: ["clinic-summary",orgId,companyId,range.inicio, range.fim],
    enabled: !detailId,
    queryFn: async () => (await api.get("/consultorio/resumo", { params: range })).data.dados,
  });

  const professionalsQuery=useClinicProfessionals({orgId,companyId,enabled:!detailId});
  const listQuery = useQuery({
    queryKey: ["clinic-list",orgId,companyId,deferredSearch, status, vetFilter, range.inicio, range.fim],
    enabled: !detailId,
    queryFn: async () => (await api.get("/consultorio/atendimentos", {
      params: { busca: deferredSearch || undefined, status: status || undefined, veterinarioId:vetFilter||undefined, ...range },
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
    if(!detailId||(!recordDirty&&!pending&&!attachmentBusy&&!issuanceDraft))return;
    function unload(e){e.preventDefault();e.returnValue="";}
    function leave(e){const link=e.target.closest?.("a[href]");if(!link||link.target==="_blank"||e.ctrlKey||e.metaKey)return;
      const url=new URL(link.href,location.href);
      if(url.origin===location.origin&&url.pathname.startsWith(`/consultorio/atendimentos/${detailId}/`))return;
      if(!window.confirm("Há operações ou alterações ainda não salvas. Deseja sair desta página?")){e.preventDefault();e.stopPropagation();}
    }
    window.addEventListener("beforeunload",unload);document.addEventListener("click",leave,true);
    return ()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",leave,true);};
  },[detailId,recordDirty,pending,attachmentBusy,issuanceDraft]);
  const services = useMemo(() => (catalogQuery.data || []).filter((item) => item.tipo === "SERVICO"), [catalogQuery.data]);
  const products = useMemo(() => (catalogQuery.data || []).filter((item) => item.tipo === "PRODUTO"), [catalogQuery.data]);
  const clients=useMemo(()=>{
    const list=clientsQuery.data||[];
    if(!validPrefill)return list;
    const old=list.find(c=>c.id===prefillPet.clienteId);
    const tutor={...prefillPet.cliente,...old,pets:[...(old?.pets||[]).filter(p=>p.id!==prefillPet.id),prefillPet]};
    return old?list.map(c=>c.id===tutor.id?tutor:c):[tutor,...list];
  },[clientsQuery.data,validPrefill,prefillPet]);

  const refreshClinic = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["clinic-summary"] }),
      queryClient.invalidateQueries({ queryKey: ["clinic-agenda"] }),
      queryClient.invalidateQueries({ queryKey: ["clinic-list"] }),
      queryClient.invalidateQueries({ queryKey: ["clinic-detail"] }),
      queryClient.invalidateQueries({ queryKey: ["clinic-pet-history"] }),
      queryClient.invalidateQueries({ queryKey: ["pet-service-hub"] }),
      queryClient.invalidateQueries({ queryKey: ["pet-hub"] }),
      queryClient.invalidateQueries({ queryKey: ["pets"] }),
      queryClient.invalidateQueries({ queryKey: ["pdv"] }),
      queryClient.invalidateQueries({ queryKey: ["pdv-commands"] }),
      queryClient.invalidateQueries({ queryKey: ["pdv-command-detail"] }),
      queryClient.invalidateQueries({ queryKey: ["pdv-summary"] }),
      queryClient.invalidateQueries({ queryKey: ["pdv-unified-order-list"] }),
      queryClient.invalidateQueries({ queryKey: ["pdv-resume-order"] }),
      queryClient.invalidateQueries({ queryKey: ["pdv-closed-command"] }),
      queryClient.invalidateQueries({ queryKey: ["clinic-history-detail"] }),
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
  useEffect(()=>{
    if(!prefill||prefillHandled||detailId||!canEdit||prefillQuery.isFetching||(!prefillQuery.isSuccess&&!prefillQuery.isError))return;
    setPrefillHandled(true);
    setAttendanceForm(validPrefill?{...blankAttendance,clienteId:prefill.clienteId,petId:prefill.petId}:{...blankAttendance});
    setError(validPrefill?"":"Não foi possível confirmar o tutor e o pet. Confira a seleção.");
    setCreateOpen(true);
    navigate(location.pathname,{replace:true,state:null});
  },[prefill,prefillHandled,detailId,canEdit,prefillQuery.isFetching,prefillQuery.isSuccess,prefillQuery.isError,validPrefill,navigate,location.pathname]);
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
  function setTab(value){if(value===tab)return;if(issuanceDraft&&!window.confirm("Sair da edição sem confirmar o registro?"))return;setIssuanceDraft(false);navigate(`/consultorio/atendimentos/${detailId}/${value}`,{replace:true});}
  function editForm(update){
    const next=typeof update==="function"?update(formRef.current):update;
    formRef.current=next;setRecordForm(next);
    const dirty=Object.keys(diffRecord(next,baselineRef.current)).length>0;
    dirtyRef.current=dirty;setRecordDirty(dirty);setSaveError("");
  }
  // Keep a single request in flight. Save deltas only: a new weight is appended once,
  // then reset locally while the latest measured weight remains visible.
  async function perform(action,actionData={}){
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
      else response=await api.post(path+"/"+action,actionData);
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
      void queryClient.invalidateQueries({queryKey:["pet-service-hub"]});
      void queryClient.invalidateQueries({queryKey:["clinic-list"]});
      if(action!=="save"){await refreshClinic();}
      else if(Object.hasOwn(delta,"peso")){void queryClient.invalidateQueries({queryKey:["pets"]});void queryClient.invalidateQueries({queryKey:["pet-hub"]});}
      return true;
    }catch(e){const message=getApiErrorMessage(e);if(action==="save"||action==="finalizar")setSaveError(message);else if(action==="cancelar")setCancelError(message);else setError(message);return false;}
    finally{pendingRef.current=false;setPending(false);setActiveAction(null);}
  }
  useEffect(()=>{
    if(!canWriteRecord||!recordDirty||pending||saveError||attachmentBusy||cancelOpen)return;
    const timer=setTimeout(()=>{void perform("save");},1800);
    return ()=>clearTimeout(timer);
  },[recordForm,recordDirty,canWriteRecord,pending,saveError,attachmentBusy,cancelOpen]);
  async function startRecord(){if(dirtyRef.current&&!(await perform("save")))return;await perform("iniciar");}
  async function finishRecord(){
    if(pending||attachmentBusy)return;
    if(issuanceDraft){window.alert("Conclua ou descarte o registro em edição antes de finalizar.");return;}
    if(!window.confirm("Finalizar o atendimento? As alterações do prontuário serão salvas, o registro ficará somente para leitura e o recebimento permanece no PDV."))return;
    if(await perform("finalizar"))setReturnOpen(true);
  }
  async function openCancellation(){
    if(pendingRef.current||attachmentBusy||!canWriteRecord)return;
    if(issuanceDraft){window.alert("Conclua ou descarte o registro em edição antes de cancelar.");return;}
    if(dirtyRef.current&&!(await perform("save")))return;
    setCancelError("");setCancelOpen(true);
  }
  async function confirmCancellation(dados){
    setCancelError("");
    if(await perform("cancelar",dados)){setCancelOpen(false);setReturnOpen(false);}
  }
  function closeDetail(){
    if(pending||attachmentBusy)return;
    if((dirtyRef.current||issuanceDraft)&&!window.confirm("Há alterações ou registros não confirmados. Deseja sair sem salvá-los?"))return;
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
    {detail.status==="CANCELADO"&&<div className="pv-clinical-cancelled" role="status"><XCircle size={23}/><div><strong>Atendimento cancelado</strong><p>{detail.canceladoEm?formatDateTime(detail.canceladoEm):"Registro preservado"}{detail.cancelamento?.usuario?" · "+detail.cancelamento.usuario:""}{detail.cancelamento?.motivo?" · "+detail.cancelamento.motivo:""}</p><small>Prontuário preservado no histórico, somente para consulta.{detail.cancelamento?.modo==="PARCIAL"?" Os demais itens da comanda foram mantidos.":detail.comanda?.status==="CANCELADA"?" Comanda cancelada.":""}</small></div></div>}
    <ClinicalReturnSummary detail={detail}/>
    {cancelOpen&&<ClinicalCancelModal detail={detail} orgId={orgId} companyId={companyId} busy={pending} error={cancelError} onClose={()=>{if(!pendingRef.current)setCancelOpen(false);}} onConfirm={confirmCancellation}/>}
    {returnOpen&&canScheduleReturn(detail)&&<ClinicalReturnModal detail={detail} orgId={orgId} companyId={companyId} onClose={()=>setReturnOpen(false)} onBusy={setAttachmentBusy} refresh={refreshClinic}/>}
    {detail.itemAgendado&&<InlineNotice tone="info">Serviço agendado: {detail.itemAgendado.nome}. {detail.status==="AGUARDANDO"?"O serviço será lançado ao iniciar, se ainda não registrado.":"Confira os procedimentos e a comanda."}</InlineNotice>}
    {error&&<InlineNotice tone="error">{error}</InlineNotice>}
    {saveError&&<InlineNotice tone="error">Alterações não confirmadas: {saveError} O texto permanece nesta página. <button type="button" className="secondary-button" disabled={pending||!canWriteRecord} onClick={()=>perform("save")}>Tentar salvar novamente</button></InlineNotice>}
    <nav className="pv-clinical-tabs" aria-label="Áreas do atendimento">{tabsClinic.map(([id,label,Icon])=><button key={id} type="button" aria-current={tab===id?"page":undefined} aria-pressed={tab===id} className={tab===id?"is-active":""} disabled={attachmentBusy||Boolean(activeAction&&activeAction!=="save")} onClick={()=>setTab(id)}><Icon size={17}/>{label}</button>)}</nav>
    <section className="pv-clinical-content">
      {tab==="prontuario"&&<><ProntuarioTab form={recordForm} setForm={editForm} detail={detail} readOnly={!canWriteRecord||Boolean(activeAction&&activeAction!=="save")}/><ClinicalAttachments key={detail.id} detail={detail} orgId={orgId} companyId={companyId} canEdit={canWriteRecord&&!pending} onBusy={setAttachmentBusy}/></>}
      {tab==="historico"&&<PetClinicalHistory petId={detail.pet?.id} currentId={detail.id}/>}
      {tab==="prescricoes"&&<ClinicalIssuance key="receita" kind="RECEITA" detail={detail} products={products} companyId={companyId} orgId={orgId} canEdit={canPrescribe} refresh={refreshClinic} onDraft={setIssuanceDraft} onBusy={setAttachmentBusy}/>}
      {tab==="vacinas"&&<ClinicalApplications key="VACINA" kind="VACINA" detail={detail} orgId={orgId} companyId={companyId} canEdit={canVaccinate} refresh={refreshClinic} onDraft={setIssuanceDraft} onBusy={setAttachmentBusy}/>}
      {tab==="vermifugos"&&<ClinicalApplications key="VERMIFUGO" kind="VERMIFUGO" detail={detail} orgId={orgId} companyId={companyId} canEdit={canVaccinate} refresh={refreshClinic} onDraft={setIssuanceDraft} onBusy={setAttachmentBusy}/>}
      {tab==="exames"&&<ClinicalServices key="EXAME" kind="EXAME" detail={detail} orgId={orgId} companyId={companyId} canEdit={canExams} refresh={refreshClinic} onDraft={setIssuanceDraft} onBusy={setAttachmentBusy}/>}
      {tab==="procedimentos"&&<ClinicalServices key="PROCEDIMENTO" kind="PROCEDIMENTO" detail={detail} orgId={orgId} companyId={companyId} canEdit={canEdit&&canWriteDetail} refresh={refreshClinic} onDraft={setIssuanceDraft} onBusy={setAttachmentBusy}/>}
      {tab==="documentos"&&<ClinicalIssuance key="documento" kind="DOCUMENTO" detail={detail} companyId={companyId} orgId={orgId} canEdit={canDocuments} refresh={refreshClinic} onDraft={setIssuanceDraft} onBusy={setAttachmentBusy}/>}
    </section>
    <footer className="pv-clinical-footer"><div className="pv-clinical-save-status" role="status">{pending?<><Clock3 size={17}/> Salvando...</>:saveError?<><AlertCircle size={17}/> Alterações não salvas</>:recordDirty?<><Clock3 size={17}/> Rascunho pendente</>:<><CheckCircle2 size={17}/> {detail.status==="CANCELADO"?"Prontuário cancelado":savedAt?"Alterações salvas":detail.status==="FINALIZADO"?"Prontuário finalizado":"Prontuário atualizado"}</>}</div><div className="pv-clinical-footer-actions"><DetailFooter detail={detail} canEdit={canEdit} pending={pending||attachmentBusy} onStart={startRecord} onFinish={finishRecord} onReturn={()=>setReturnOpen(true)} onSave={()=>perform("save")} onCancel={openCancellation}/></div></footer>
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

      <nav className="pv-clinical-list-tabs" aria-label="Consultório"><button type="button" className={listView==="agenda"?"is-active":""} aria-pressed={listView==="agenda"} onClick={()=>setListView("agenda")}><CalendarDays size={17}/> Agenda</button><button type="button" className={listView==="atendimentos"?"is-active":""} aria-pressed={listView==="atendimentos"} onClick={()=>setListView("atendimentos")}><ClipboardList size={17}/> Atendimentos</button></nav>
      {listView==="agenda"?<ClinicalAgenda orgId={orgId} companyId={companyId} clients={clients} services={services} professionals={professionalsQuery.data||[]} canEdit={canEdit} onOpenVisit={openDetail} refreshClinic={refreshClinic}/>:<section className="panel table-panel">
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
          <StyledSelect className="pv-clinic-vet-filter" aria-label="Filtrar por veterinário" value={vetFilter} onChange={e=>setVetFilter(e.target.value)} disabled={professionalsQuery.isLoading||professionalsQuery.isError}><option value="">Todos os veterinários</option>{professionalsQuery.data?.map(v=><option key={v.id} value={v.id}>{v.nome}</option>)}</StyledSelect>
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
                  <td>{item.retornoOrigemId?<span className="badge badge--success">Retorno sem custo</span>:item.queixaPrincipal || "Sem queixa registrada"}{item.itemAgendado&&<small>Agendado: {item.itemAgendado.nome}</small>}</td>
                  <td>{item.veterinario?.nome || "—"}</td>
                  <td>{formatDateTime(item.agendadoPara || item.createdAt)}</td>
                  <td><span className={`badge ${statusBadge[item.status] || "badge--muted"}`}>{statusLabels[item.status] || item.status}</span></td>
                  <td><span className="clinic-counts">{item._count?.prescricoes || 0} Rx · {item._count?.exames || 0} exames · {item._count?.vacinas || 0} vacinas</span></td>
                  <td className="table-actions-col"><button className="ghost-button" type="button" onClick={() => openDetail(item.id)}>Abrir</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>}
      </section>}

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

function DetailFooter({ detail, canEdit, pending, onStart, onFinish, onSave,onCancel,onReturn }) {
  return <>
    {["AGUARDANDO","EM_ATENDIMENTO"].includes(detail.status)&&canEdit&&<button className="secondary-button pv-clinical-cancel-button" type="button" disabled={pending} onClick={onCancel}><XCircle size={17}/> Cancelar atendimento</button>}
    {detail.status === "AGUARDANDO" && canEdit ? <button className="secondary-button" disabled={pending} onClick={onStart}>Iniciar atendimento</button> : null}
    {detail.status === "EM_ATENDIMENTO" && canEdit ? <button className="secondary-button" disabled={pending} onClick={onFinish}>Finalizar atendimento</button> : null}
    {canEdit&&canScheduleReturn(detail)&&<button className="primary-button" disabled={pending} onClick={onReturn}><CalendarDays size={17}/> Marcar retorno</button>}
    {canEdit && !["CANCELADO","FINALIZADO"].includes(detail.status) ? <button className="primary-button" disabled={pending} onClick={onSave}>{pending ? "Salvando..." : "Salvar prontuário"}</button> : null}
  </>;
}

function ClinicalCancelModal({detail,orgId,companyId,busy,error,onClose,onConfirm}){
 const [reason,setReason]=useState(""),[confirmed,setConfirmed]=useState(false);
 const query=useQuery({queryKey:["clinic-cancellation",orgId,companyId,detail.id],queryFn:async()=>(await api.get(`/consultorio/atendimentos/${detail.id}/cancelamento`)).data.dados,retry:false,staleTime:0,refetchOnMount:"always"});
 const plan=query.data;
 const valid=Boolean(plan&&!query.isFetching&&!query.isError&&confirmed&&reason.trim().length>=5&&reason.trim().length<=250);
 const description=plan?.modo==="INTEGRAL"?"A comanda e os itens deste atendimento serão cancelados.":plan?.modo==="PARCIAL"?"Somente os itens identificados como deste atendimento serão cancelados. A comanda permanecerá aberta para as demais operações.":plan?.modo==="JA_CANCELADA"?"A comanda já está cancelada. O atendimento será registrado como cancelado.":"O atendimento será cancelado sem movimentar nenhuma comanda.";
 return <Modal open title="Cancelar atendimento" subtitle={`${detail.pet?.nome||"Paciente"} · ${detail.cliente?.nome||"Tutor"}`} onClose={busy?()=>{}:onClose} footer={<><button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Voltar</button><button type="button" className="pv-clinical-cancel-confirm" disabled={busy||!valid} onClick={()=>{if(valid)void onConfirm({motivo:reason.trim(),token:plan.token,confirmouSemExecucao:true});}}><XCircle size={17}/>{busy?"Cancelando...":"Confirmar cancelamento"}</button></>}>
  {query.isFetching?<div className="loading-state">Conferindo atendimento, comanda e estoque...</div>:query.isError?<InlineNotice tone="error">{getApiErrorMessage(query.error)} <button type="button" className="secondary-button" disabled={busy} onClick={()=>{setConfirmed(false);void query.refetch();}}>Atualizar conferência</button></InlineNotice>:plan&&<>
   <div className="pv-clinical-cancel-summary"><span><XCircle size={23}/></span><div><strong>{plan.comandaNumero?`Comanda #${plan.comandaNumero}`:"Sem comanda vinculada"}</strong><p>{description}</p>{plan.examesPendentes>0&&<small>{plan.examesPendentes} exame(s) solicitado(s) também serão marcados como cancelados.</small>}</div></div>
   {Boolean(plan.itens?.length)&&<div className="pv-clinical-cancel-items"><strong>Itens a cancelar</strong>{plan.itens.map(i=><div key={i.id}><span>{i.descricao}</span><b>{formatCurrency(i.valorTotal)}</b></div>)}</div>}
   <InlineNotice tone="info">O histórico, o prontuário e os documentos já salvos serão preservados. Nenhum estorno ou reposição de estoque será realizado.</InlineNotice>
   <FormField label="Motivo do cancelamento *"><textarea className="form-control" rows={3} maxLength={250} disabled={busy} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Ex.: desistência do tutor ou atendimento aberto por engano"/></FormField>
   <label className="check-card"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/><span><strong>Confirmo que os serviços deste atendimento não foram executados nem recebidos.</strong><small>Se já houve execução ou pagamento, retorne para conferência.</small></span></label>
  </>}
  {error&&<InlineNotice tone="error">{error} <button type="button" className="secondary-button" disabled={busy} onClick={()=>{setConfirmed(false);void query.refetch();}}>Atualizar conferência</button></InlineNotice>}
 </Modal>;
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


