import { useMemo, useState, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bath,
  CalendarDays,
  CalendarX,
  Camera,
  CheckCircle2,
  Clock3,
  Droplets,
  PackageCheck,
  Plus,
  Scissors,
  Sparkles,
  UserRound,
  PawPrint, Settings, ChevronRight, LogIn, Trash2, ClipboardList, AlertCircle, RefreshCw,
} from "lucide-react";
import api, { getApiErrorMessage } from "../lib/api.js";
import { formatCurrency, formatDateTime, formatTime } from "../lib/formatters.js";
import { useAuth } from "../context/AuthContext.jsx";
import Modal from "../components/Modal.jsx";
import FormField from "../components/FormField.jsx";
import InlineNotice from "../components/InlineNotice.jsx";
import ServiceCommandSelector,{useServiceCommandOptions} from "../components/ServiceCommandSelector.jsx";
import GroomingCapacityModal from "../components/GroomingCapacityModal.jsx";
import GroomingDatePicker from "../components/GroomingDatePicker.jsx";
import "../care-redesign.css";

const statusLabels = {
  AGUARDANDO: "Aguardando",
  EM_BANHO: "Em banho",
  EM_SECAGEM: "Secagem",
  EM_TOSA: "Tosa",
  FINALIZADO: "Finalizado",
  AGUARDANDO_RETIRADA: "Aguardando retirada",
  ENTREGUE: "Entregue",
  CANCELADO: "Cancelado",
};

const appointmentLabels = {
  AGUARDANDO_PAGAMENTO: "Aguardando pagamento",
  PENDENTE: "Pendente",
  CONFIRMADO: "Confirmado",
  CHECK_IN: "Check-in",
  EM_ATENDIMENTO: "Em atendimento",
  CONCLUIDO: "Concluído",
  CANCELADO: "Cancelado",
  FALTOU: "Faltou",
};

const columns = [
  { key: "AGUARDANDO", label: "Aguardando", icon: Clock3 },
  { key: "EM_BANHO", label: "Banho", icon: Bath },
  { key: "EM_SECAGEM", label: "Secagem", icon: Droplets },
  { key: "EM_TOSA", label: "Tosa", icon: Scissors },
  { key: "AGUARDANDO_RETIRADA", label: "Prontos", icon: CheckCircle2 },
];

const cancellableOrderStatuses=["AGUARDANDO","EM_BANHO","EM_SECAGEM","EM_TOSA"];
const nextStatus = {
  AGUARDANDO: "EM_BANHO",
  EM_BANHO: "EM_SECAGEM",
  EM_SECAGEM: "EM_TOSA",
  EM_TOSA: "AGUARDANDO_RETIRADA",
  FINALIZADO: "AGUARDANDO_RETIRADA",
  AGUARDANDO_RETIRADA: "ENTREGUE",
};

function localDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function toDateTimeLocal(date, time = "09:00") {
  return `${date}T${time}`;
}

function dayRange(value) {
  const [year, month, day] = value.split("-").map(Number);
  const start = new Date(year, month - 1, day, 0, 0, 0, 0);
  const end = new Date(year, month - 1, day + 1, 0, 0, 0, 0);
  return { inicio: start.toISOString(), fim: end.toISOString() };
}

const blankAppointment = {
  clienteId: "",
  petId: "",
  profissionalId: "",
  inicio: toDateTimeLocal(localDate(), "09:00"),
  origem: "INTERNO",
  observacoesCliente: "",
  observacoesInternas: "",
  itens: [{ itemCatalogoId: "", quantidade: 1, pacoteClienteItemId:"" }],
};

const blankFicha = {
  tipoPelagem: "",
  temperamento: "",
  aceitaSecador: "",
  aceitaMaquina: "",
  aceitaUnhas: "",
  alergiaProdutos: "",
  shampooPreferencial: "",
  restricoes: "",
  observacoes: "",
};

export default function BanhoTosaPage() {
  const { hasPermission,selectedCompany,selectedOrganization } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState("agenda");
  const [date, setDate] = useState(localDate());
  const [appointmentOpen, setAppointmentOpen] = useState(false);
  const [capacityOpen,setCapacityOpen]=useState(false);
  const [cancelAppointment,setCancelAppointment]=useState(null);
  const [cancelError,setCancelError]=useState("");
  const [cancelReason,setCancelReason]=useState("");
  const [cancelResult,setCancelResult]=useState("");
  const cancelLock=useRef(false);
  const [appointmentForm, setAppointmentForm] = useState({ ...blankAppointment });
  const [detailId, setDetailId] = useState(null);
  const [checkinAppointment, setCheckinAppointment] = useState(null);
  const [checkinItems, setCheckinItems] = useState([]);
  const [checkinComandaId,setCheckinComandaId]=useState("");
  const [directOpen,setDirectOpen]=useState(false);
  const [directForm,setDirectForm]=useState({clienteId:"",petId:"",comandaId:"",profissionalId:"",itens:[{itemCatalogoId:"",quantidade:1,pacoteClienteItemId:""}]});
  const [fichaForm, setFichaForm] = useState({ ...blankFicha });
  const [attachment, setAttachment] = useState({ tipo: "ENTRADA", url: "", legenda: "" });
  const [error, setError] = useState("");
  const range = useMemo(() => dayRange(date), [date]);

  const canManage = hasPermission("banho_tosa.gerenciar");
  const canSchedule = hasPermission("agenda.gerenciar");
  const canConfigure=hasPermission("organizacao.gerenciar");
  const capacityQuery=useQuery({queryKey:["grooming-capacity",selectedOrganization?.id,selectedCompany?.id],enabled:Boolean(selectedCompany?.id),queryFn:async()=>(await api.get("/banho-tosa/capacidade")).data.dados,retry:false});
  const capacity=capacityQuery.data?.config;
  const ready=Boolean(capacity&&!capacityQuery.isError);

  const clientsQuery = useQuery({
    queryKey: ["grooming-clients"],
    queryFn: async () => (await api.get("/clientes", { params: { limite: 100 } })).data.dados || [],
  });
  const catalogQuery = useQuery({
    queryKey: ["grooming-catalog"],
    queryFn: async () => (await api.get("/catalogo/itens", { params: { tipo: "SERVICO", ativo: true } })).data.dados || [],
  });
  const professionalsQuery = useQuery({
    queryKey: ["grooming-professionals"],
    queryFn: async () => (await api.get("/banho-tosa/profissionais")).data.dados || [],
  });
  const summaryQuery = useQuery({
    queryKey: ["grooming-summary", date],
    queryFn: async () => (await api.get("/banho-tosa/resumo", { params: range })).data.dados,
  });
  const agendaQuery = useQuery({
    queryKey: ["grooming-agenda", date],
    queryFn: async () => (await api.get("/banho-tosa/agenda", { params: range })).data.dados || [],
  });
  const ordersQuery = useQuery({
    queryKey: ["grooming-orders", date],
    queryFn: async () => (await api.get("/banho-tosa/ordens", { params: range })).data.dados || [],
  });
  const detailQuery = useQuery({
    queryKey: ["grooming-order", detailId],
    enabled: Boolean(detailId),
    queryFn: async () => (await api.get(`/banho-tosa/ordens/${detailId}`)).data.ordem,
  });
  const creditsQuery = useQuery({
    queryKey: ["grooming-credits", selectedCompany?.id, checkinAppointment?.clienteId, checkinAppointment?.petId],
    enabled: Boolean(checkinAppointment),
    queryFn: async () => (await api.get("/banho-tosa/creditos", { params: { clienteId: checkinAppointment.clienteId, petId: checkinAppointment.petId } })).data.dados || [],
  });

  const appointmentCredits=useQuery({queryKey:["grooming-credits",selectedCompany?.id,appointmentForm.clienteId,appointmentForm.petId,appointmentForm.inicio],enabled:appointmentOpen&&Boolean(selectedCompany?.id&&appointmentForm.clienteId&&appointmentForm.petId&&appointmentForm.inicio),queryFn:async()=>(await api.get("/banho-tosa/creditos",{params:{clienteId:appointmentForm.clienteId,petId:appointmentForm.petId,referencia:new Date(appointmentForm.inicio).toISOString()}})).data.dados||[],retry:false});
  const clearAppointmentCredits=itens=>itens.map(i=>({...i,pacoteClienteItemId:""}));
  const refresh = async () => Promise.all([
    qc.invalidateQueries({ queryKey: ["grooming-summary"] }),
    qc.invalidateQueries({ queryKey: ["grooming-agenda"] }),
    qc.invalidateQueries({ queryKey: ["grooming-orders"] }),
    qc.invalidateQueries({ queryKey: ["grooming-order"] }),
    qc.invalidateQueries({ queryKey: ["pdv"] }),
    qc.invalidateQueries({ queryKey: ["pdv-commands"] }),
    qc.invalidateQueries({ queryKey: ["pdv-command-detail"] }),
    qc.invalidateQueries({ queryKey: ["pdv-service-commands"] }),
    qc.invalidateQueries({ queryKey: ["packages"] }),
    qc.invalidateQueries({ queryKey: ["client-packages"] }),
    qc.invalidateQueries({ queryKey: ["client-package-detail"] }),
    qc.invalidateQueries({ queryKey: ["grooming-credits"] }),
  ]);

  const createAppointmentMutation = useMutation({
    mutationFn: async () => {if(!appointmentForm.clienteId||!appointmentForm.petId||!appointmentForm.itens.length||appointmentForm.itens.some(i=>!i.itemCatalogoId||!Number.isSafeInteger(Number(i.quantidade))||Number(i.quantidade)<1))throw Error("Confira tutor, pet e serviços.");return (await api.post("/banho-tosa/agenda", {
      ...appointmentForm,
      inicio: new Date(appointmentForm.inicio).toISOString(),
      profissionalId: appointmentForm.profissionalId || null,
      itens: appointmentForm.itens.map(i=>({...i,quantidade:Number(i.quantidade),pacoteClienteItemId:i.pacoteClienteItemId||null})),
    })).data.agendamento;},
    onSuccess: async () => {
      await refresh();
      setAppointmentOpen(false);
      setAppointmentForm({ ...blankAppointment, inicio: toDateTimeLocal(date, "09:00") });
      setError("");
    },
    onError: (e) => setError(getApiErrorMessage(e)),
  });

  const agendaActionMutation = useMutation({
    retry:false,
    mutationFn: async ({ id, payload }) => (await api.patch(`/banho-tosa/agenda/${id}`, payload)).data,
    onSuccess: async()=>{await refresh();setError("");},
    onError: (e) => setError(getApiErrorMessage(e)),
  });
  const cancelIsOrder=cancelAppointment?.kind==="OS";
  const cancelAllowed=cancelIsOrder?canManage:canSchedule;
  const cancelMutation=useMutation({retry:false,mutationFn:async target=>{
    const isOrder=target.kind==="OS";
    if(!(isOrder?canManage:canSchedule)||target.companyId!==selectedCompany?.id||target.orgId!==selectedOrganization?.id)throw Error("Confira a empresa selecionada antes de cancelar.");
    if(isOrder){
      if(target.reason.trim().length<5)throw Error("Informe o motivo do cancelamento.");
      return (await api.patch(`/banho-tosa/ordens/${target.id}/status`,{status:"CANCELADO",motivoCancelamento:target.reason.trim()})).data.ordem;
    }
    return (await api.patch(`/banho-tosa/agenda/${target.id}`,{status:"CANCELADO"})).data.agendamento;
  },onSuccess:async(result,target)=>{
    await refresh();setCancelAppointment(null);setCancelError("");setError("");
    if(target.kind==="OS")setCancelResult(result.comanda?.status==="CANCELADA"?"Atendimento, OS e comanda cancelados.":result.comanda?.status==="ABERTA"?"Atendimento e OS cancelados. A comanda permanece aberta para os demais itens ou atendimentos.":"Atendimento e OS cancelados.");
  },onError:e=>setCancelError(getApiErrorMessage(e)),onSettled:()=>{cancelLock.current=false;}});
  function confirmCancel(){if(cancelLock.current||!cancelAppointment||!cancelAllowed||(cancelIsOrder&&cancelReason.trim().length<5))return;cancelLock.current=true;cancelMutation.mutate({...cancelAppointment,reason:cancelReason});}
  function canCancelOrder(o){return Boolean(canManage&&o&&cancellableOrderStatuses.includes(o.status)&&(!o.agendamento||o.agendamento.status==="EM_ATENDIMENTO"||o.agendamento.status==="CHECK_IN")&&(!o.comanda||o.comanda.status==="ABERTA"));}
  function openCancelOrder(o){
    if(!canCancelOrder(o)||cancelLock.current||statusMutation.isPending)return;
    setDetailId(null);setCancelError("");setCancelResult("");setCancelReason("");
    setCancelAppointment({kind:"OS",id:o.id,numero:o.numero,pet:o.pet.nome,tutor:o.cliente.nome,inicio:o.entrada||o.agendamento?.inicio,comandaNumero:o.comanda?.numero,companyId:selectedCompany?.id,orgId:selectedOrganization?.id});
  }
  const canCancelBooking=a=>["AGUARDANDO_PAGAMENTO","PENDENTE","CONFIRMADO"].includes(a.status)&&(!a.ordem||a.ordem.status==="AGUARDANDO");

  const checkinBillable=checkinItems.some(i=>!i.pacoteClienteItemId);
  const checkinOptions=useServiceCommandOptions({enabled:Boolean(checkinAppointment&&checkinBillable),clienteId:checkinAppointment?.clienteId,value:checkinBillable?checkinComandaId:""});
  const directBillable=directForm.itens.some(i=>!i.pacoteClienteItemId);
  const directOptions=useServiceCommandOptions({enabled:directOpen&&directBillable,clienteId:directForm.clienteId,value:directBillable?directForm.comandaId:""});
  const directCredits=useQuery({queryKey:["grooming-credits",selectedCompany?.id,directForm.clienteId,directForm.petId],enabled:directOpen&&Boolean(selectedCompany?.id&&directForm.clienteId&&directForm.petId),queryFn:async()=>(await api.get("/banho-tosa/creditos",{params:{clienteId:directForm.clienteId,petId:directForm.petId}})).data.dados||[],retry:false});
  const checkinMutation = useMutation({
    retry:false,
    mutationFn: async () => {if(!checkinOptions.valid)throw Error("Confira a comanda selecionada.");return (await api.post(`/banho-tosa/agenda/${checkinAppointment.id}/checkin`, {
      comandaId:checkinBillable?checkinComandaId||null:null,
      profissionalId: checkinAppointment.profissionalId || null,
      itens: checkinItems.map((i) => ({ itemCatalogoId: i.itemCatalogoId, quantidade: Number(i.quantidade) || 1, pacoteClienteItemId: i.pacoteClienteItemId || null })),
    })).data.ordem;},
    onSuccess: async (ordem) => {
      await refresh();
      setCheckinAppointment(null);
      setCheckinItems([]);setCheckinComandaId("");
      setTab("producao");
      setDetailId(ordem.id);
      hydrateFicha(ordem.pet?.fichaBanhoTosa);
    },
    onError: (e) => setError(getApiErrorMessage(e)),
  });

  const directMutation=useMutation({retry:false,mutationFn:async()=>{
   if(!directOptions.valid||!directForm.clienteId||!directForm.petId||!directForm.itens.length||directForm.itens.some(i=>!i.itemCatalogoId||!Number.isSafeInteger(Number(i.quantidade))||Number(i.quantidade)<1))throw Error("Confira tutor, pet e serviços.");
   return (await api.post("/banho-tosa/ordens",{...directForm,comandaId:directBillable?directForm.comandaId||null:null,profissionalId:directForm.profissionalId||null,itens:directForm.itens.map(i=>({...i,quantidade:Number(i.quantidade),pacoteClienteItemId:i.pacoteClienteItemId||null}))})).data.ordem;
  },onSuccess:async ordem=>{await refresh();setDirectOpen(false);setTab("producao");setDetailId(ordem.id);hydrateFicha(ordem.pet?.fichaBanhoTosa);setError("");},onError:e=>setError(getApiErrorMessage(e))});
  const statusMutation = useMutation({
    mutationFn: async ({ id, status }) => (await api.patch(`/banho-tosa/ordens/${id}/status`, { status })).data.ordem,
    onSuccess: async()=>{await refresh();setError("");},
    onError: (e) => setError(getApiErrorMessage(e)),
  });

  const fichaMutation = useMutation({
    mutationFn: async () => (await api.put(`/banho-tosa/pets/${detailQuery.data.petId}/ficha`, normalizeFicha(fichaForm))).data.ficha,
    onSuccess: async () => { await refresh(); setError(""); },
    onError: (e) => setError(getApiErrorMessage(e)),
  });

  const attachmentMutation = useMutation({
    mutationFn: async () => (await api.post(`/banho-tosa/ordens/${detailId}/anexos`, attachment)).data.anexo,
    onSuccess: async () => { await refresh(); setAttachment({ tipo: "ENTRADA", url: "", legenda: "" }); },
    onError: (e) => setError(getApiErrorMessage(e)),
  });

  const clients = clientsQuery.data || [];
  const services = catalogQuery.data || [];
  const professionals = professionalsQuery.data || [];
  const selectedClient = clients.find((c) => c.id === appointmentForm.clienteId);
  const pets = selectedClient?.pets || [];
  const orders = ordersQuery.data || [];
  const credits = creditsQuery.data || [];

  function hydrateFicha(ficha) {
    setFichaForm({
      ...blankFicha,
      ...(ficha || {}),
      aceitaSecador: ficha?.aceitaSecador === null || ficha?.aceitaSecador === undefined ? "" : String(ficha.aceitaSecador),
      aceitaMaquina: ficha?.aceitaMaquina === null || ficha?.aceitaMaquina === undefined ? "" : String(ficha.aceitaMaquina),
      aceitaUnhas: ficha?.aceitaUnhas === null || ficha?.aceitaUnhas === undefined ? "" : String(ficha.aceitaUnhas),
    });
  }

  function openDetail(ordem) {
    setError("");
    setDetailId(ordem.id);
    hydrateFicha(ordem.pet?.fichaBanhoTosa);
  }

  function openCheckin(agendamento) {
    setError("");
    setCheckinAppointment(agendamento);setCheckinComandaId("");
    setCheckinItems(agendamento.itens.map((i) => ({ itemCatalogoId: i.itemCatalogoId, quantidade: Number(i.quantidade), pacoteClienteItemId: i.pacoteClienteItemId || "" })));
  }

  const detail = detailQuery.data;

  return (
    <div className="page-stack grooming-page pv-care">
      <section className="page-heading">
        <div className="pv-care-title"><span className="pv-care-title-icon"><PawPrint size={27}/></span><div>
          <span className="page-kicker">Operação estética</span>
          <h1>Banho e Tosa</h1>
          <p>Agenda, check-in, ficha técnica, produção em tempo real, pacotes e comanda integrados.</p>
        </div></div>
        <div className="pv-grooming-heading-actions"><button className="secondary-button" type="button" disabled={!canManage||!ready} onClick={()=>{setDirectForm({clienteId:"",petId:"",comandaId:"",profissionalId:"",itens:[{itemCatalogoId:"",quantidade:1,pacoteClienteItemId:""}]});setError("");setDirectOpen(true);}}><Scissors size={17}/> Atendimento imediato</button>
        <button className="primary-button" type="button" onClick={() => { setAppointmentForm({ ...blankAppointment, inicio: toDateTimeLocal(date, "09:00") }); setError(""); setAppointmentOpen(true); }} disabled={!canSchedule||!ready}>
          <Plus size={17} /> Novo agendamento
        </button>{canConfigure&&<button className="pv-care-icon-button pv-care-settings" type="button" aria-label="Configurar capacidade" title="Configurar capacidade" disabled={!capacityQuery.data||capacityQuery.isFetching} onClick={()=>setCapacityOpen(true)}><Settings size={21}/></button>}</div>
      </section>

      {!ready&&<div className="pv-care-capacity-alert" role="status"><AlertCircle size={20}/><span>{capacityQuery.isFetching?"Consultando capacidade...":capacityQuery.isError?"Não foi possível consultar a capacidade.":canConfigure?"Configure a equipe e os equipamentos na engrenagem para liberar novos agendamentos.":"Solicite ao administrador a configuração da capacidade para liberar novos agendamentos."}</span>{capacityQuery.isError&&<button className="secondary-button" type="button" onClick={()=>capacityQuery.refetch()}><RefreshCw size={15}/> Tentar novamente</button>}</div>}
      {capacityOpen&&capacityQuery.data&&<GroomingCapacityModal key={selectedCompany?.id} data={capacityQuery.data} onClose={()=>setCapacityOpen(false)} onSaved={async()=>{await capacityQuery.refetch();setCapacityOpen(false);}}/>}
      <section className="grooming-summary-grid">
        <Summary tone="purple" icon={CalendarDays} label="Agendados" value={summaryQuery.isError||summaryQuery.isLoading?"—":summaryQuery.data?.agendados || 0} />
        <Summary tone="amber" icon={Clock3} label="Aguardando" value={summaryQuery.isError||summaryQuery.isLoading?"—":summaryQuery.data?.aguardando || 0} />
        <Summary tone="blue" icon={Sparkles} label="Em produção" value={summaryQuery.isError||summaryQuery.isLoading?"—":summaryQuery.data?.emProducao || 0} />
        <Summary tone="green" icon={CheckCircle2} label="Prontos" value={summaryQuery.isError||summaryQuery.isLoading?"—":summaryQuery.data?.prontos || 0} />
      </section>

      <section className="panel-card grooming-main-panel">
        <div className="panel-tabs grooming-tabs">
          <button type="button" className={tab === "agenda" ? "is-active" : ""} aria-pressed={tab==="agenda"} onClick={() => setTab("agenda")}><CalendarDays size={15} /> Agenda</button>
          <button type="button" className={tab === "producao" ? "is-active" : ""} aria-pressed={tab==="producao"} onClick={() => setTab("producao")}><Sparkles size={15} /> Produção</button>
        </div>
        <div className="grooming-toolbar">
          <GroomingDatePicker value={date} onChange={setDate}/>
          <span className="pv-care-result-count">{tab === "agenda" ? (agendaQuery.isLoading?"Carregando…":agendaQuery.isError?"Agenda indisponível":`${agendaQuery.data?.length || 0} agendamento(s)`) : (ordersQuery.isLoading?"Carregando…":ordersQuery.isError?"Produção indisponível":`${orders.length} ordem(ns) de serviço`)}</span>
        </div>

        {error ? <div className="grooming-inline-error"><InlineNotice tone="error">{error}</InlineNotice></div> : null}
        {cancelResult&&<div className="grooming-inline-error"><InlineNotice>{cancelResult}</InlineNotice></div>}

        {(tab==="agenda"?agendaQuery:ordersQuery).isError?<div className="grooming-inline-error"><InlineNotice tone="error">Não foi possível carregar os atendimentos. <button type="button" className="text-button" onClick={()=>(tab==="agenda"?agendaQuery:ordersQuery).refetch()}>Tentar novamente</button></InlineNotice></div>:(tab==="agenda"?agendaQuery:ordersQuery).isLoading?<div className="loading-state">Carregando atendimentos...</div>:tab === "agenda" ? (
          <div className="grooming-agenda-list">
            {(agendaQuery.data || []).map((a) => (
              <article key={a.id} className="grooming-appointment-card" data-status={a.status}>
                <div className="grooming-time"><strong>{formatTime(a.inicio)}</strong><span>{formatTime(a.fim)}</span></div>
                <div className="grooming-appointment-main">
                  <div className="pv-care-pet"><span className="pv-care-pet-icon"><PawPrint size={17}/></span><div><strong>{a.pet.nome}</strong><span>{a.cliente.nome}</span></div></div>
                  {a.ordem&&<div className="grooming-service-tags"><span>OS #{a.ordem.numero}</span>{a.ordem.comanda&&<span>Comanda #{a.ordem.comanda.numero}</span>}</div>}
                   <div className="grooming-service-tags">{a.itens.map((i) => <span key={i.id}>{i.itemCatalogo.nome}{i.pacoteClienteItemId?` · Pacote: ${i.pacoteClienteItem?.pacoteCliente?.nome||"vinculado"}`:""}</span>)}</div>
                </div>
                <div className="grooming-professional"><UserRound size={14} /><span>{a.profissional?.nome || "Sem profissional"}</span></div>
                <span className="badge pv-care-status" data-status={a.status}>{appointmentLabels[a.status] || a.status}</span>
                <div className="grooming-row-actions">
                  {canCancelBooking(a) ? <button className="secondary-button" type="button" onClick={() => openCheckin(a)} disabled={!canManage}><LogIn size={15}/> Check-in</button> : null}
                  {a.ordem&&a.status==="EM_ATENDIMENTO"&&cancellableOrderStatuses.includes(a.ordem.status)&&canManage&&(!a.ordem.comanda||a.ordem.comanda.status==="ABERTA")&&<button className="pv-cancel-booking" type="button" disabled={cancelMutation.isPending||statusMutation.isPending} onClick={()=>openCancelOrder({...a.ordem,pet:a.pet,cliente:a.cliente,agendamento:a,entrada:a.inicio})}><CalendarX size={15}/> Cancelar atendimento</button>}
                  {canCancelBooking(a)&&canSchedule?<><button className="text-button" type="button" disabled={agendaActionMutation.isPending||cancelMutation.isPending} onClick={() => agendaActionMutation.mutate({ id: a.id, payload: { status: "FALTOU" } })}>Faltou</button><button className="pv-cancel-booking" type="button" disabled={agendaActionMutation.isPending||cancelMutation.isPending} onClick={()=>{setCancelError("");setCancelResult("");setCancelReason("");setCancelAppointment({kind:"AGENDA",id:a.id,pet:a.pet.nome,tutor:a.cliente.nome,inicio:a.inicio,fim:a.fim,companyId:selectedCompany?.id,orgId:selectedOrganization?.id});}}><CalendarX size={15}/> Cancelar</button></>:null}
                </div>
              </article>
            ))}
            {!agendaQuery.isLoading && !(agendaQuery.data || []).length ? <div className="empty-state"><CalendarDays size={24} /><strong>Nenhum agendamento nesta data</strong><span>Crie um horário para começar a agenda do dia.</span></div> : null}
          </div>
        ) : (
          <div className="grooming-kanban">
            {columns.map(({ key, label, icon: Icon }) => {
              const itens = orders.filter((o) => o.status === key || (key === "AGUARDANDO_RETIRADA" && o.status === "FINALIZADO"));
              return <section className="grooming-column" data-stage={key} key={key}>
                <header><span><Icon size={15} /> {label}</span><b>{itens.length}</b></header>
                <div className="grooming-column-body">
                  {itens.map((o) => <article key={o.id} className="grooming-order-card" onClick={()=>openDetail(o)}>
                    <button type="button" className="grooming-order-top pv-care-order-link" onClick={event=>{event.stopPropagation();openDetail(o);}}><strong><PawPrint size={16}/> {o.pet.nome}</strong><span>OS #{o.numero} <ChevronRight size={15}/></span></button>
                    <p>{o.itens.map((i) => i.itemCatalogo.nome).join(" • ")}</p>
                    <small>{o.profissional?.nome || "Sem profissional"} · entrada {formatTime(o.entrada)}</small>
                    {o.comanda&&<span className="grooming-command-tag">Comanda #{o.comanda.numero}</span>}{o.itens.some(i=>i.viaPacote)&&<span className="grooming-package-tag"><PackageCheck size={12}/> Pacote</span>}
                    {nextStatus[o.status] ? <button className="secondary-button grooming-next" type="button" disabled={!canManage||statusMutation.isPending||cancelMutation.isPending} onClick={(e) => { e.stopPropagation(); statusMutation.mutate({ id: o.id, status: nextStatus[o.status] }); }}>{nextStatus[o.status] === "ENTREGUE" ? "Entregar" : "Avançar"} <ChevronRight size={15}/></button> : null}
                    {canCancelOrder(o)&&<button className="pv-cancel-booking" style={{width:"100%",marginTop:6}} type="button" disabled={cancelMutation.isPending||statusMutation.isPending} onClick={e=>{e.stopPropagation();openCancelOrder(o);}}><CalendarX size={14}/> Cancelar atendimento</button>}
                  </article>)}
                  {!itens.length ? <span className="grooming-column-empty"><PawPrint size={22}/> Nenhum pet nesta etapa</span> : null}
                </div>
              </section>;
            })}
          </div>
        )}
      </section>

      <Modal icon={CalendarX} open={Boolean(cancelAppointment)} title={cancelIsOrder?"Cancelar atendimento":"Cancelar agendamento"} subtitle={cancelIsOrder?"Confirme a desistência após a entrada do pet.":"Confirme o cancelamento antes de liberar o horário."} onClose={()=>{if(!cancelMutation.isPending){setCancelAppointment(null);setCancelError("");}}} footer={<><button type="button" className="secondary-button" disabled={cancelMutation.isPending} onClick={()=>setCancelAppointment(null)}>Voltar</button><button type="button" className="pv-cancel-booking pv-cancel-booking--confirm" disabled={cancelMutation.isPending||!cancelAllowed||(cancelIsOrder&&cancelReason.trim().length<5)} onClick={confirmCancel}>{cancelMutation.isPending?"Cancelando...":"Confirmar cancelamento"}</button></>}>
        {cancelError&&<InlineNotice tone="error">{cancelError}</InlineNotice>}
        {cancelAppointment&&<div className="pv-cancel-booking-summary"><CalendarX size={22}/><div><strong>{cancelAppointment.pet}</strong><span>{cancelAppointment.tutor}</span><span>{formatDateTime(cancelAppointment.inicio)}{cancelAppointment.fim?` · até ${formatTime(cancelAppointment.fim)}`:""}</span>{cancelIsOrder&&<span>OS #{cancelAppointment.numero}{cancelAppointment.comandaNumero?` · Comanda #${cancelAppointment.comandaNumero}`:""}</span>}</div></div>}
        {cancelIsOrder?<><p>A OS e o agendamento serão cancelados, os créditos reservados liberados e os serviços pendentes removidos da cobrança. A comanda será cancelada se não houver outros itens ou atendimentos vinculados.</p><FormField label="Motivo do cancelamento"><textarea rows={3} maxLength={250} value={cancelReason} disabled={cancelMutation.isPending} onChange={e=>setCancelReason(e.currentTarget.value)} placeholder="Ex.: Cliente desistiu após o check-in."/></FormField><small>Atendimentos faturados ou pagamentos confirmados exigem análise financeira. Nenhum estorno automático.</small></>:<p>O agendamento ficará no histórico como Cancelado e a vaga será liberada. Nenhum estorno financeiro será executado automaticamente.</p>}
      </Modal>
      <Modal icon={CalendarDays} open={appointmentOpen} title="Novo agendamento" subtitle="Reserve o horário do pet e os serviços previstos." size="lg" onClose={() => setAppointmentOpen(false)} footer={<><button className="secondary-button" type="button" onClick={() => setAppointmentOpen(false)}>Cancelar</button><button className="primary-button" type="button" onClick={() => createAppointmentMutation.mutate()} disabled={createAppointmentMutation.isPending||!ready||appointmentCredits.isFetching||appointmentCredits.isError||!appointmentForm.clienteId||!appointmentForm.petId||!appointmentForm.itens.length||appointmentForm.itens.some(i=>!i.itemCatalogoId)}>Salvar agendamento</button></>}>
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
        <div className="pv-care-section"><h3><UserRound size={18}/> Dados do agendamento</h3><div className="form-grid form-grid--2">
          <FormField label="Tutor"><select value={appointmentForm.clienteId} onChange={(e) => {const clienteId=e.currentTarget.value;setAppointmentForm(f=>({...f,clienteId,petId:"",itens:clearAppointmentCredits(f.itens)}));}}><option value="">Selecione</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></FormField>
          <FormField label="Pet"><select disabled={!appointmentForm.clienteId} value={appointmentForm.petId} onChange={(e) => {const petId=e.currentTarget.value;setAppointmentForm(f=>({...f,petId,itens:clearAppointmentCredits(f.itens)}));}}><option value="">Selecione</option>{pets.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></FormField>
          <FormField label="Profissional"><select value={appointmentForm.profissionalId} onChange={e=>{const value=e.currentTarget.value;setAppointmentForm(f=>({...f,profissionalId:value}));}}><option value="">Automático — profissional disponível</option>{professionals.filter(p=>capacity?.equipe.some(e=>e.id===p.id)).map((p) => <option key={p.id} value={p.id}>{p.nome}{p.funcao?.nome ? ` — ${p.funcao.nome}` : ""}</option>)}</select></FormField>
          <FormField label="Data e hora"><input type="datetime-local" value={appointmentForm.inicio} onChange={(e) => {const inicio=e.currentTarget.value;setAppointmentForm(f=>({...f,inicio,itens:clearAppointmentCredits(f.itens)}));}} /></FormField>
          <FormField label="Origem"><select value={appointmentForm.origem} onChange={e=>{const value=e.currentTarget.value;setAppointmentForm(f=>({...f,origem:value}));}}><option value="INTERNO">Interno</option><option value="BALCAO">Balcão</option><option value="WHATSAPP">WhatsApp</option><option value="TELEFONE">Telefone</option><option value="APP">App</option></select></FormField>
        </div></div>
        <div className="grooming-service-editor">
          <div className="section-title"><strong><Scissors size={17}/> Serviços</strong><button className="text-button" type="button" onClick={() => setAppointmentForm((f) => ({ ...f, itens: [...f.itens, { itemCatalogoId: "", quantidade: 1,pacoteClienteItemId:"" }] }))}><Plus size={16}/> Adicionar</button></div>
          {appointmentForm.itens.map((line,index)=><div key={index} className="pv-direct-service-row">
            <div className="grooming-service-line">
              <select aria-label="Serviço" className="form-control" value={line.itemCatalogoId} onChange={e=>{const itemCatalogoId=e.currentTarget.value;setAppointmentForm(f=>({...f,itens:f.itens.map((i,ix)=>ix===index?{...i,itemCatalogoId,pacoteClienteItemId:""}:i)}));}}><option value="">Selecione o serviço</option>{services.filter(s=>capacity?.servicos.some(c=>c.id===s.id)).map(s=><option key={s.id} value={s.id}>{s.nome} — {formatCurrency(s.precoVenda)}</option>)}</select>
              <input className="form-control" aria-label="Quantidade" type="number" min="1" step="1" value={line.quantidade} onChange={e=>{const quantidade=e.currentTarget.value;setAppointmentForm(f=>({...f,itens:f.itens.map((i,ix)=>ix===index?{...i,quantidade,pacoteClienteItemId:""}:i)}));}}/>
              <button className="table-action" type="button" aria-label="Remover serviço" onClick={()=>setAppointmentForm(f=>({...f,itens:f.itens.filter((_,ix)=>ix!==index)}))}><Trash2 size={16}/></button>
            </div>
            <FormField label="Cobrança do serviço" hint={line.pacoteClienteItemId?"Crédito reservado agora; consumo automático quando o pet ficar pronto.":"Escolha um pacote disponível ou mantenha a cobrança avulsa."}>
              <select className="form-control" value={line.pacoteClienteItemId||""} disabled={!appointmentForm.petId||!line.itemCatalogoId||appointmentCredits.isFetching} onChange={e=>{const pacoteClienteItemId=e.currentTarget.value;setAppointmentForm(f=>({...f,itens:f.itens.map((i,ix)=>ix===index?{...i,pacoteClienteItemId}:i)}));}}>
                <option value="">Cobrar na comanda</option>
                {(appointmentCredits.data||[]).filter(c=>c.itemCatalogoId===line.itemCatalogoId&&c.saldoDisponivel>=Number(line.quantidade)).map(c=><option key={c.id} value={c.id}>{c.pacoteCliente.nome} — {c.saldoDisponivel} disponível(is)</option>)}
              </select>
            </FormField>
          </div>)}
          {appointmentCredits.isFetching&&<small>Consultando pacotes do pet...</small>}
          {appointmentCredits.isError&&<InlineNotice tone="error">Não foi possível consultar os pacotes. Confira antes de agendar.</InlineNotice>}
        </div>
        <div className="pv-care-section"><h3><ClipboardList size={18}/> Observações</h3><div className="form-grid form-grid--2">
          <FormField label="Observações do cliente"><textarea rows="3" value={appointmentForm.observacoesCliente} onChange={e=>{const value=e.currentTarget.value;setAppointmentForm(f=>({...f,observacoesCliente:value}));}} /></FormField>
          <FormField label="Observações internas"><textarea rows="3" value={appointmentForm.observacoesInternas} onChange={e=>{const value=e.currentTarget.value;setAppointmentForm(f=>({...f,observacoesInternas:value}));}} /></FormField>
        </div></div>
      </Modal>

      <Modal icon={Scissors} open={directOpen} title="Nova ordem de serviço" subtitle="Atendimento imediato: cria o agendamento, a OS e a comanda em conjunto." size="lg" onClose={()=>{if(!directMutation.isPending)setDirectOpen(false);}} footer={<><button className="secondary-button" disabled={directMutation.isPending} onClick={()=>setDirectOpen(false)}>Cancelar</button><button className="primary-button" disabled={directMutation.isPending||directCredits.isFetching||directCredits.isError||!directOptions.valid||!directForm.clienteId||!directForm.petId||!directForm.itens.length||directForm.itens.some(i=>!i.itemCatalogoId)} onClick={()=>directMutation.mutate()}>Abrir ordem de serviço</button></>}>
       {error&&<InlineNotice tone="error">{error}</InlineNotice>}
       <div className="pv-care-section"><h3><UserRound size={18}/> Dados do atendimento</h3><div className="form-grid form-grid--2">
        <FormField label="Tutor"><select value={directForm.clienteId} disabled={directMutation.isPending} onChange={e=>{const value=e.currentTarget.value;setDirectForm(f=>({...f,clienteId:value,petId:"",comandaId:"",itens:f.itens.map(i=>({...i,pacoteClienteItemId:""}))}));}}><option value="">Selecione</option>{clients.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</select></FormField>
        <FormField label="Pet"><select value={directForm.petId} disabled={directMutation.isPending||!directForm.clienteId} onChange={e=>{const value=e.currentTarget.value;setDirectForm(f=>({...f,petId:value,itens:f.itens.map(i=>({...i,pacoteClienteItemId:""}))}));}}><option value="">Selecione</option>{(clients.find(c=>c.id===directForm.clienteId)?.pets||[]).filter(p=>p.ativo!==false).map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}</select></FormField>
        <FormField label="Profissional"><select value={directForm.profissionalId} disabled={directMutation.isPending} onChange={e=>{const value=e.currentTarget.value;setDirectForm(f=>({...f,profissionalId:value}));}}><option value="">Automático — profissional disponível</option>{professionals.filter(p=>capacity?.equipe.some(e=>e.id===p.id)).map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}</select></FormField>
       </div></div>
       <div className="grooming-service-editor"><div className="section-title"><strong><Scissors size={17}/> Serviços</strong><button type="button" className="text-button" disabled={directMutation.isPending} onClick={()=>setDirectForm(f=>({...f,itens:[...f.itens,{itemCatalogoId:"",quantidade:1,pacoteClienteItemId:""}]}))}><Plus size={16}/> Adicionar</button></div>
       {directForm.itens.map((line,index)=><div key={index} className="pv-direct-service-row"><div className="grooming-service-line"><select aria-label="Serviço" value={line.itemCatalogoId} disabled={directMutation.isPending} onChange={e=>{const value=e.currentTarget.value;setDirectForm(f=>({...f,itens:f.itens.map((i,ix)=>ix===index?{...i,itemCatalogoId:value,pacoteClienteItemId:""}:i)}));}}><option value="">Selecione o serviço</option>{services.map(s=><option key={s.id} value={s.id}>{s.nome} — {formatCurrency(s.precoVenda)}</option>)}</select><input aria-label="Quantidade" type="number" min="1" step="1" value={line.quantidade} disabled={directMutation.isPending} onChange={e=>{const value=e.currentTarget.value;setDirectForm(f=>({...f,itens:f.itens.map((i,ix)=>ix===index?{...i,quantidade:value}:i)}));}}/><button aria-label="Remover serviço" className="table-action" type="button" disabled={directMutation.isPending} onClick={()=>setDirectForm(f=>({...f,itens:f.itens.filter((_,ix)=>ix!==index)}))}><Trash2 size={16}/></button></div>
        <select className="form-control" aria-label="Cobrança do serviço" value={line.pacoteClienteItemId} disabled={directMutation.isPending||directCredits.isFetching||!line.itemCatalogoId||!directForm.petId} onChange={e=>{const value=e.currentTarget.value;setDirectForm(f=>({...f,itens:f.itens.map((i,ix)=>ix===index?{...i,pacoteClienteItemId:value}:i)}));}}><option value="">Cobrar na comanda</option>{(directCredits.data||[]).filter(c=>c.itemCatalogoId===line.itemCatalogoId&&c.saldoDisponivel>=Number(line.quantidade)).map(c=><option key={c.id} value={c.id}>{c.pacoteCliente.nome} — saldo {c.saldoDisponivel}</option>)}</select></div>)}
       {directCredits.isFetching&&<small>Consultando pacotes do pet...</small>}{directForm.petId&&!directCredits.isFetching&&!directCredits.isError&&!(directCredits.data||[]).length&&<InlineNotice>Nenhum crédito disponível para este pet e CNPJ. Confira saldo, validade e reservas.</InlineNotice>}{directCredits.isError&&<InlineNotice tone="error">Não foi possível consultar os créditos. Confira o pacote antes de cobrar.</InlineNotice>}<small>Créditos selecionados ficam reservados até o pet ficar pronto.</small>
       </div>
       {directBillable&&<ServiceCommandSelector clienteId={directForm.clienteId} value={directForm.comandaId} optionsState={directOptions} disabled={directMutation.isPending} onChange={comandaId=>setDirectForm(f=>({...f,comandaId}))}/>}
      </Modal>
      <Modal icon={LogIn} open={Boolean(checkinAppointment)} title="Fazer check-in" subtitle={checkinAppointment ? `${checkinAppointment.pet.nome} • ${checkinAppointment.cliente.nome}` : ""} size="lg" onClose={() => setCheckinAppointment(null)} footer={<><button className="secondary-button" type="button" onClick={() => setCheckinAppointment(null)}>Cancelar</button><button className="primary-button" type="button" onClick={() => checkinMutation.mutate()} disabled={checkinMutation.isPending||!checkinOptions.valid||creditsQuery.isFetching||creditsQuery.isError}>Confirmar entrada</button></>}>
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
        {checkinAppointment?.ordem&&<InlineNotice>OS #{checkinAppointment.ordem.numero} e comanda #{checkinAppointment.ordem.comanda?.numero||"—"} já abertas. O check-in reaproveita esses registros, salvo escolha explícita de outra comanda.</InlineNotice>}
        <p className="modal-help">Créditos vinculados ao agendamento serão mantidos. O consumo ocorre automaticamente quando o pet ficar pronto; serviços avulsos são lançados na comanda.</p>
        {checkinBillable&&<ServiceCommandSelector clienteId={checkinAppointment?.clienteId} value={checkinComandaId} optionsState={checkinOptions} disabled={checkinMutation.isPending} onChange={setCheckinComandaId}/>}
        <div className="grooming-checkin-lines">
          {checkinItems.map((line, index) => {
            const service = services.find((s) => s.id === line.itemCatalogoId);
            const reserved=checkinAppointment?.itens.find(i=>i.itemCatalogoId===line.itemCatalogoId&&i.pacoteClienteItemId);
            const available = credits.filter(c=>c.itemCatalogoId===line.itemCatalogoId&&c.saldoDisponivel>=Number(line.quantidade)&&c.id!==reserved?.pacoteClienteItemId);
            return <div className="grooming-checkin-line" key={`${line.itemCatalogoId}-${index}`}><div><strong>{service?.nome || "Serviço"}</strong><span>{formatCurrency(service?.precoVenda || 0)} · qtd. {line.quantidade}</span></div><select className="form-control" aria-label="Cobrança do serviço" value={line.pacoteClienteItemId} disabled={Boolean(reserved)||creditsQuery.isFetching||checkinMutation.isPending} onChange={e=>{const pacoteClienteItemId=e.currentTarget.value;setCheckinItems(items=>items.map((i,ix)=>ix===index?{...i,pacoteClienteItemId}:i));}}><option value="">Cobrar na comanda</option>{reserved&&<option value={reserved.pacoteClienteItemId}>{reserved.pacoteClienteItem?.pacoteCliente?.nome||"Pacote"} — reservado</option>}{available.map(c=><option key={c.id} value={c.id}>{c.pacoteCliente.nome} — {c.saldoDisponivel} disponível(is)</option>)}</select></div>;
          })}
        </div>
      </Modal>

      <Modal icon={ClipboardList} open={Boolean(detailId)} title={detail ? `OS #${detail.numero} — ${detail.pet.nome}` : "Ordem de serviço"} subtitle={detail ? `${detail.cliente.nome} • ${statusLabels[detail.status] || detail.status}` : ""} size="xl" onClose={() => setDetailId(null)} footer={detail ? <><button className="secondary-button" type="button" onClick={() => setDetailId(null)}>Fechar</button>{canCancelOrder(detail)&&<button className="pv-cancel-booking" type="button" disabled={statusMutation.isPending||cancelMutation.isPending} onClick={()=>openCancelOrder(detail)}><CalendarX size={15}/> Cancelar atendimento</button>}{nextStatus[detail.status] ? <button className="primary-button" type="button" disabled={!canManage||statusMutation.isPending||cancelMutation.isPending} onClick={() => statusMutation.mutate({ id: detail.id, status: nextStatus[detail.status] })}>{nextStatus[detail.status] === "ENTREGUE" ? "Marcar como entregue" : "Avançar etapa"}</button> : null}</> : null}>
        {error&&<InlineNotice tone="error">{error}</InlineNotice>}
        {detail ? <div className="grooming-detail-grid">
          <section className="grooming-detail-main">
            <div className="grooming-detail-banner"><div><span>Pet</span><strong>{detail.pet.nome}</strong></div><div><span>Tutor</span><strong>{detail.cliente.nome}</strong></div><div><span>Profissional</span><strong>{detail.profissional?.nome || "Não definido"}</strong></div><div><span>Previsão</span><strong>{detail.previsaoSaida ? formatDateTime(detail.previsaoSaida) : "—"}</strong></div></div>
            <div className="grooming-detail-section"><div className="section-title"><strong><Scissors size={17}/> Serviços</strong></div><div className="grooming-detail-services">{detail.itens.map((i) => <div key={i.id}><span>{i.itemCatalogo.nome}</span><strong>{i.viaPacote ? `Pacote: ${i.pacoteClienteItem?.pacoteCliente?.nome || "crédito"} · ${detail.status==="CANCELADO"?"cancelado":i.creditoPendente?"reservado":"consumido"}` : formatCurrency(Number(i.valorUnitario) * Number(i.quantidade))}</strong></div>)}</div></div>
            <div className="grooming-detail-section"><div className="section-title"><strong><Camera size={17}/> Fotos e anexos</strong></div><div className="form-grid form-grid--3"><FormField label="Tipo"><select value={attachment.tipo} onChange={(e) => setAttachment((a) => ({ ...a, tipo: e.target.value }))}><option value="ENTRADA">Entrada</option><option value="ANTES">Antes</option><option value="DEPOIS">Depois</option><option value="LESAO">Lesão</option><option value="OBSERVACAO">Observação</option></select></FormField><FormField label="URL da imagem"><input value={attachment.url} onChange={(e) => setAttachment((a) => ({ ...a, url: e.target.value }))} placeholder="https://..." /></FormField><FormField label="Legenda"><input value={attachment.legenda} onChange={(e) => setAttachment((a) => ({ ...a, legenda: e.target.value }))} /></FormField></div><button className="secondary-button" type="button" disabled={!attachment.url || !canManage} onClick={() => attachmentMutation.mutate()}><Camera size={14} /> Adicionar anexo</button><div className="grooming-photo-grid">{detail.anexos.map((a) => <a key={a.id} href={a.url} target="_blank" rel="noreferrer"><img src={a.url} alt={a.legenda || a.tipo} /><span>{a.legenda || a.tipo}</span></a>)}</div></div>
          </section>
          <aside className="grooming-ficha"><div className="section-title"><strong><ClipboardList size={17}/> Ficha técnica do pet</strong></div><FormField label="Tipo de pelagem"><input value={fichaForm.tipoPelagem} onChange={(e) => setFichaForm((f) => ({ ...f, tipoPelagem: e.target.value }))} /></FormField><FormField label="Temperamento"><input value={fichaForm.temperamento} onChange={(e) => setFichaForm((f) => ({ ...f, temperamento: e.target.value }))} /></FormField><div className="form-grid form-grid--3"><BooleanSelect label="Aceita secador" value={fichaForm.aceitaSecador} onChange={(v) => setFichaForm((f) => ({ ...f, aceitaSecador: v }))} /><BooleanSelect label="Aceita máquina" value={fichaForm.aceitaMaquina} onChange={(v) => setFichaForm((f) => ({ ...f, aceitaMaquina: v }))} /><BooleanSelect label="Aceita unhas" value={fichaForm.aceitaUnhas} onChange={(v) => setFichaForm((f) => ({ ...f, aceitaUnhas: v }))} /></div><FormField label="Shampoo preferencial"><input value={fichaForm.shampooPreferencial} onChange={(e) => setFichaForm((f) => ({ ...f, shampooPreferencial: e.target.value }))} /></FormField><FormField label="Alergias a produtos"><textarea rows="2" value={fichaForm.alergiaProdutos} onChange={(e) => setFichaForm((f) => ({ ...f, alergiaProdutos: e.target.value }))} /></FormField><FormField label="Restrições"><textarea rows="3" value={fichaForm.restricoes} onChange={(e) => setFichaForm((f) => ({ ...f, restricoes: e.target.value }))} /></FormField><FormField label="Observações"><textarea rows="3" value={fichaForm.observacoes} onChange={(e) => setFichaForm((f) => ({ ...f, observacoes: e.target.value }))} /></FormField><button className="primary-button" type="button" disabled={!canManage || fichaMutation.isPending} onClick={() => fichaMutation.mutate()}>Salvar ficha</button></aside>
        </div> : <div className="empty-state">Carregando...</div>}
      </Modal>
    </div>
  );
}

function Summary({ icon: Icon, label, value, tone }) {
  return <article className="grooming-summary-card" data-tone={tone}><span><Icon size={23} /></span><div><small>{label}</small><strong>{value}</strong></div></article>;
}

function BooleanSelect({ label, value, onChange }) {
  return <FormField label={label}><select value={value} onChange={(e) => onChange(e.target.value)}><option value="">Não informado</option><option value="true">Sim</option><option value="false">Não</option></select></FormField>;
}

function normalizeFicha(form) {
  const bool = (v) => v === "" ? null : v === true || v === "true";
  return {
    tipoPelagem: form.tipoPelagem || null,
    temperamento: form.temperamento || null,
    aceitaSecador: bool(form.aceitaSecador),
    aceitaMaquina: bool(form.aceitaMaquina),
    aceitaUnhas: bool(form.aceitaUnhas),
    alergiaProdutos: form.alergiaProdutos || null,
    shampooPreferencial: form.shampooPreferencial || null,
    restricoes: form.restricoes || null,
    observacoes: form.observacoes || null,
  };
}

