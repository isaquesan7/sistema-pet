import StyledSelect from "../components/StyledSelect.jsx";
import { useDeferredValue, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BriefcaseBusiness,
  CalendarClock,
  Edit3,
  Plus,
  Search,
  UserRound,
  UsersRound,
  BadgeCheck, Building2, CalendarDays, ChevronLeft, ChevronRight, FileText, IdCard, Mail, SlidersHorizontal, X,
} from "lucide-react";
import api, { getApiErrorMessage } from "../lib/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import Modal from "../components/Modal.jsx";
import FormField from "../components/FormField.jsx";
import InlineNotice from "../components/InlineNotice.jsx";
import { companyTypeLabel, formatDocument, formatPhone } from "../lib/formatters.js";
import "../clients.css";
import "../employees-redesign.css";

const DAYS = [
  [0, "Domingo"],
  [1, "Segunda"],
  [2, "Terça"],
  [3, "Quarta"],
  [4, "Quinta"],
  [5, "Sexta"],
  [6, "Sábado"],
];

const emptyEmployee = {
  nome: "",
  cpf: "",
  email: "",
  telefone: "",
  matricula: "",
  funcaoId: "",
  dataAdmissao: "",
  dataDemissao: "",
  salarioBase: "",
  status: "ATIVO",
  observacoes: "",
  empresas: [],
};

const emptyFunction = { nome: "", descricao: "", ativo: true };

function normalizeEmployee(employee) {
  if (!employee) return { ...emptyEmployee, empresas: [] };
  return {
    nome: employee.nome || "",
    cpf: employee.cpf || "",
    email: employee.email || "",
    telefone: employee.telefone || "",
    matricula: employee.matricula || "",
    funcaoId: employee.funcaoId || employee.funcao?.id || "",
    dataAdmissao: employee.dataAdmissao ? String(employee.dataAdmissao).slice(0, 10) : "",
    dataDemissao: employee.dataDemissao ? String(employee.dataDemissao).slice(0, 10) : "",
    salarioBase: employee.salarioBase ?? "",
    status: employee.status || "ATIVO",
    observacoes: employee.observacoes || "",
    empresas: (employee.empresas || []).map((link) => ({
      empresaId: link.empresaId || link.empresa?.id,
      principal: Boolean(link.principal),
    })),
  };
}

function normalizeJourney(employee, companyId) {
  const existing = new Map(
    (employee?.jornadas || [])
      .filter((journey) => journey.empresaId === companyId)
      .map((journey) => [journey.diaSemana, journey])
  );

  return DAYS.map(([diaSemana]) => {
    const item = existing.get(diaSemana);
    return {
      empresaId: companyId,
      diaSemana,
      entradaPrevista: item?.entradaPrevista || "09:00",
      saidaPrevista: item?.saidaPrevista || "18:00",
      inicioIntervalo: item ? item.inicioIntervalo || "" : "12:00",
      fimIntervalo: item ? item.fimIntervalo || "" : "13:00",
      toleranciaMinutos: item?.toleranciaMinutos ?? 10,
      ativo: item?.ativo ?? (diaSemana >= 1 && diaSemana <= 6),
    };
  });
}

async function loadEmployees(search) {
  const { data } = await api.get("/funcionarios", { params: { busca: search || undefined } });
  return data.dados || [];
}

async function loadFunctions() {
  const { data } = await api.get("/funcionarios/funcoes");
  return data.dados || [];
}

const dateOnly = value => value ? String(value).slice(0,10).split("-").reverse().join("/") : "—";
const initials = name => String(name||"").trim().split(/\s+/).slice(0,2).map(part=>part[0]?.toUpperCase()).join("") || "—";
function Section({icon:Icon,title,description,tone="purple",children}) {
  return <section className={`pv-registration-section pv-registration-section--${tone} pv-employee-section`}><header><span className="pv-registration-icon"><Icon size={22}/></span><div><h3>{title}</h3>{description&&<p>{description}</p>}</div></header>{children}</section>;
}
function Empty({icon:Icon=UsersRound,title,description,action}) {
  return <div className="empty-state pv-employee-empty"><span><Icon size={29}/></span><strong>{title}</strong>{description&&<p>{description}</p>}{action}</div>;
}

export default function EmployeesPage() {
  const {selectedOrganization,selectedCompany}=useAuth();
  return <EmployeeWorkspace key={selectedOrganization?.id+":"+selectedCompany?.id}/>;
}
function EmployeeWorkspace() {
  const { hasPermission, user, selectedOrganization, selectedCompany } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter,setStatusFilter]=useState("");
  const [companyFilter,setCompanyFilter]=useState("");
  const [page,setPage]=useState(1);
  const deferredSearch = useDeferredValue(search);
  const [employeeModal, setEmployeeModal] = useState(false);
  const [functionModal, setFunctionModal] = useState(false);
  const [journeyModal, setJourneyModal] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [editingFunction, setEditingFunction] = useState(null);
  const [form, setForm] = useState(() => normalizeEmployee(null));
  const [functionForm, setFunctionForm] = useState(emptyFunction);
  const [journeyEmployee, setJourneyEmployee] = useState(null);
  const [journeyCompanyId, setJourneyCompanyId] = useState("");
  const [journeys, setJourneys] = useState([]);
  const [formError, setFormError] = useState("");
  const [functionError, setFunctionError] = useState("");
  const [journeyError, setJourneyError] = useState("");

  const employeesQuery = useQuery({
    queryKey: ["employees", selectedOrganization?.id, selectedCompany?.id, deferredSearch],
    queryFn: () => loadEmployees(deferredSearch),
  });

  const functionsQuery = useQuery({
    queryKey: ["employee-functions", selectedOrganization?.id, selectedCompany?.id],
    queryFn: loadFunctions,
  });

  const employees = employeesQuery.data || [];
  const functions = functionsQuery.data || [];
  const canManage = hasPermission("funcionarios.gerenciar");
  const companies = useMemo(
    () => (user?.empresas || []).filter((company) => company.organizacaoId === selectedOrganization?.id),
    [user, selectedOrganization?.id]
  );

  const summary = useMemo(() => ({
    total: employees.length,
    active: employees.filter((employee) => employee.status === "ATIVO").length,
    away: employees.filter((employee) => ["AFASTADO", "FERIAS"].includes(employee.status)).length,
    functions: functions.filter((item) => item.ativo !== false).length,
  }), [employees, functions]);

  const visible = employees.filter(employee=>(!statusFilter||employee.status===statusFilter)&&(!companyFilter||(employee.empresas||[]).some(link=>(link.empresaId||link.empresa?.id)===companyFilter&&link.ativo!==false)));
  const pageSize=20,pages=Math.max(1,Math.ceil(visible.length/pageSize)),currentPage=Math.min(page,pages);
  const rows=visible.slice((currentPage-1)*pageSize,currentPage*pageSize);
  const filters=Boolean(search||statusFilter||companyFilter);
  const clearFilters=()=>{setSearch("");setStatusFilter("");setCompanyFilter("");setPage(1);};
  const employeeMutation = useMutation({
    mutationFn: async (payload) => {
      if (editingEmployee?.id) return (await api.patch(`/funcionarios/${editingEmployee.id}`, payload)).data;
      return (await api.post("/funcionarios", payload)).data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["employees"] });
      resetEmployee();
    },
    onError: (error) => setFormError(getApiErrorMessage(error, "Não foi possível salvar o funcionário.")),
  });

  const functionMutation = useMutation({
    mutationFn: async (payload) => {
      if (editingFunction?.id) return (await api.patch(`/funcionarios/funcoes/${editingFunction.id}`, payload)).data;
      return (await api.post("/funcionarios/funcoes", payload)).data;
    },
    onSuccess: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["employee-functions"] }),queryClient.invalidateQueries({ queryKey: ["employees"] })]);
      resetFunction();
    },
    onError: (error) => setFunctionError(getApiErrorMessage(error, "Não foi possível salvar a função.")),
  });

  const journeyMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        jornadas: journeys.map((journey) => ({
          ...journey,
          inicioIntervalo: journey.inicioIntervalo || null,
          fimIntervalo: journey.fimIntervalo || null,
          toleranciaMinutos: Number(journey.toleranciaMinutos || 0),
        })),
      };
      return (await api.put(`/funcionarios/${journeyEmployee.id}/jornadas`, payload)).data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["employees"] });
      setJourneyModal(false);
      setJourneyEmployee(null);
      setJourneys([]);
    },
    onError: (error) => setJourneyError(getApiErrorMessage(error, "Não foi possível salvar a jornada.")),
  });

  function openCreate() {
    setEditingEmployee(null);
    setForm(normalizeEmployee(null));
    setFormError("");
    setEmployeeModal(true);
  }

  function openEdit(employee) {
    if (!canManage) return;
    setEditingEmployee(employee);
    setForm(normalizeEmployee(employee));
    setFormError("");
    setEmployeeModal(true);
  }

  function closeEmployee() {
    if (employeeMutation.isPending) return;
    resetEmployee();
  }
  function resetEmployee() {
    setEmployeeModal(false);
    setEditingEmployee(null);
    setForm(normalizeEmployee(null));
    setFormError("");
  }

  function updateField(name, value) {
    setForm((current) => ({ ...current, [name]: value }));
  }

  function toggleCompany(companyId, checked) {
    setForm((current) => {
      const existing = current.empresas || [];
      if (!checked) {
        const next = existing.filter((item) => item.empresaId !== companyId);
        if (next.length && !next.some((item) => item.principal)) next[0] = { ...next[0], principal: true };
        return { ...current, empresas: next };
      }
      if (existing.some((item) => item.empresaId === companyId)) return current;
      return {
        ...current,
        empresas: [...existing, { empresaId: companyId, principal: existing.length === 0 }],
      };
    });
  }

  function setPrincipal(companyId) {
    setForm((current) => ({
      ...current,
      empresas: (current.empresas || []).map((item) => ({ ...item, principal: item.empresaId === companyId })),
    }));
  }

  function submitEmployee(event) {
    event.preventDefault();
    if (!canManage||employeeMutation.isPending) return;
    setFormError("");
    if (!form.nome.trim()) return setFormError("Informe o nome do funcionário.");
    if (!form.empresas.length) return setFormError("Selecione pelo menos uma empresa/CNPJ para o funcionário.");

    employeeMutation.mutate({
      nome: form.nome.trim(),
      cpf: form.cpf || null,
      email: form.email || null,
      telefone: form.telefone || null,
      matricula: form.matricula || null,
      funcaoId: form.funcaoId || null,
      dataAdmissao: form.dataAdmissao || null,
      dataDemissao: form.dataDemissao || null,
      salarioBase: form.salarioBase === "" ? null : Number(form.salarioBase),
      status: form.status,
      observacoes: form.observacoes || null,
      empresas: form.empresas,
    });
  }

  function openFunctions(item = null) {
    setEditingFunction(item);
    setFunctionForm(item ? { nome: item.nome || "", descricao: item.descricao || "", ativo: item.ativo !== false } : { ...emptyFunction });
    setFunctionError("");
    setFunctionModal(true);
  }

  function closeFunction() {
    if (functionMutation.isPending) return;
    resetFunction();
  }
  function resetFunction() {
    setFunctionModal(false);
    setEditingFunction(null);
    setFunctionForm({ ...emptyFunction });
    setFunctionError("");
  }

  function submitFunction(event) {
    event.preventDefault();
    if (!canManage||functionMutation.isPending) return;
    setFunctionError("");
    if (!functionForm.nome.trim()) return setFunctionError("Informe o nome da função.");
    functionMutation.mutate({
      nome: functionForm.nome.trim(),
      descricao: functionForm.descricao || null,
      ativo: functionForm.ativo,
    });
  }

  function openJourney(employee) {
    const employeeCompanies = (employee.empresas || []).filter((link) => link.ativo !== false);
    const firstCompanyId = employeeCompanies[0]?.empresaId || employeeCompanies[0]?.empresa?.id || "";
    setJourneyEmployee(employee);
    setJourneyCompanyId(firstCompanyId);
    setJourneys(firstCompanyId ? normalizeJourney(employee, firstCompanyId) : []);
    setJourneyError("");
    setJourneyModal(true);
  }

  function changeJourneyCompany(companyId) {
    if(journeyMutation.isPending)return;
    setJourneyCompanyId(companyId);
    setJourneys(normalizeJourney(journeyEmployee, companyId));
  }

  function updateJourney(dayIndex, field, value) {
    setJourneys((current) => current.map((item, index) => index === dayIndex ? { ...item, [field]: value } : item));
  }

  const linkedJourneyCompanies=(journeyEmployee?.empresas||[]).filter(link=>link.ativo!==false);
  const initialJourney=journeyCompanyId?normalizeJourney(journeyEmployee,journeyCompanyId):[];
  const journeyDirty=JSON.stringify(journeys)!==JSON.stringify(initialJourney);
  function closeJourney(){
    if(journeyMutation.isPending)return;
    setJourneyModal(false);setJourneyEmployee(null);setJourneyCompanyId("");setJourneys([]);setJourneyError("");
  }
  function submitJourney(event){
    event.preventDefault();
    if(!canManage||journeyMutation.isPending||!journeyCompanyId||!journeys.length)return;
    setJourneyError("");
    journeyMutation.mutate();
  }

  function statusLabel(status) {
    return { ATIVO: "Ativo", AFASTADO: "Afastado", FERIAS: "Férias", DESLIGADO: "Desligado" }[status] || status;
  }

  function statusClass(status) {
    return status === "ATIVO" ? "badge--success" : status === "DESLIGADO" ? "badge--muted" : "badge--warning";
  }

  const primary=(text,onClick,Icon=Plus)=><button className="pv-employee-primary" type="button" onClick={onClick} disabled={!canManage}><Icon size={17}/>{text}</button>;
  const metric=(Icon,label,value,detail,tone)=><article className="pv-directory-metric" data-tone={tone}><span className="pv-metric-icon"><Icon size={22}/></span><div><small>{label}</small><strong>{value}</strong><span className="pv-employee-metric-note">{detail}</span></div></article>;
  const roleOptions=functions.filter(item=>item.ativo!==false||item.id===form.funcaoId);
  const activeDays=journeys.filter(item=>item.ativo).length;
  return (
    <div className="page-stack pv-employee-page">
      <section className="page-heading pv-client-hero"><div><span className="pv-client-hero-icon"><UsersRound size={27}/></span><h1>Funcionários</h1><p>Organize sua equipe, funções, empresas e jornadas de trabalho.</p></div><div className="pv-employee-header-actions"><button className="pv-employee-secondary" type="button" onClick={()=>openFunctions()} disabled={!canManage}><BriefcaseBusiness size={17}/> Funções</button>{primary("Novo funcionário",openCreate)}</div></section>
      <section className="pv-directory-metrics pv-employee-metrics" aria-label="Indicadores da equipe">
        {metric(UsersRound,"Equipe cadastrada",employeesQuery.isSuccess?summary.total:"—",deferredSearch?"Na busca atual":"Na organização","purple")}
        {metric(BadgeCheck,"Ativos",employeesQuery.isSuccess?summary.active:"—",deferredSearch?"Na busca atual":"Em atividade","teal")}
        {metric(CalendarClock,"Afastados / férias",employeesQuery.isSuccess?summary.away:"—",deferredSearch?"Na busca atual":"Temporariamente","amber")}
        {metric(BriefcaseBusiness,"Funções",functionsQuery.isSuccess?summary.functions:"—","Funções ativas","blue")}
      </section>
      <section className="panel table-panel pv-directory-table">
        <div className="pv-directory-toolbar">
          <div className="pv-directory-toolbar-head"><h2><UsersRound size={20}/> Equipe cadastrada</h2><span>{employeesQuery.isSuccess?visible.length:"—"} {visible.length===1?"funcionário":"funcionários"}</span></div>
          <div className="pv-directory-search">
            <label className="search-box"><Search size={18}/><input aria-label="Buscar funcionário" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} placeholder="Buscar por nome, CPF ou matrícula..."/></label>
            <label className="pv-directory-filter"><span><SlidersHorizontal size={14}/> Situação</span><StyledSelect className="form-control" aria-label="Filtrar situação" value={statusFilter} onChange={e=>{setStatusFilter(e.target.value);setPage(1);}}><option value="">Todas</option><option value="ATIVO">Ativo</option><option value="AFASTADO">Afastado</option><option value="FERIAS">Férias</option><option value="DESLIGADO">Desligado</option></StyledSelect></label>
            <label className="pv-directory-filter"><span><Building2 size={14}/> Empresa</span><StyledSelect className="form-control" aria-label="Filtrar empresa" value={companyFilter} onChange={e=>{setCompanyFilter(e.target.value);setPage(1);}}><option value="">Todas</option>{companies.map(company=><option key={company.id} value={company.id}>{company.nomeFantasia}</option>)}</StyledSelect></label>
            {filters&&<button type="button" className="pv-employee-secondary" onClick={clearFilters}><X size={15}/> Limpar filtros</button>}
          </div>
        </div>
        {employeesQuery.isLoading?<div className="loading-state">Carregando equipe...</div>:employeesQuery.isError?<Empty title="Não foi possível carregar os funcionários" description={getApiErrorMessage(employeesQuery.error)} action={<button className="pv-employee-secondary" onClick={()=>employeesQuery.refetch()}>Tentar novamente</button>}/>:!rows.length?<Empty title="Nenhum funcionário encontrado" description={filters?"Altere os filtros para procurar outros funcionários.":"Cadastre sua equipe para começar a usar jornadas e ponto."} action={filters?<button className="pv-employee-secondary" onClick={clearFilters}>Limpar filtros</button>:canManage&&primary("Novo funcionário",openCreate)}/>:<>
          <div className="table-scroll"><table className="pv-employee-table"><thead><tr><th>Funcionário</th><th>Função</th><th>Empresa(s)</th><th>Admissão</th><th>Status</th><th className="table-actions-col">Ações</th></tr></thead><tbody>
            {rows.map(employee=><tr key={employee.id}>
              <td><div className="pv-employee-identity"><span className="pv-employee-avatar">{initials(employee.nome)}</span><div><strong>{employee.nome}</strong><small><IdCard size={13}/>{employee.matricula?`Matrícula ${employee.matricula}`:employee.cpf?formatDocument(employee.cpf):"Sem matrícula"}</small></div></div></td>
              <td><div className="pv-employee-cell"><strong>{employee.funcao?.nome||"Sem função"}</strong><small>{employee.usuario?`Login: ${employee.usuario.email}`:"Sem acesso ao sistema"}</small></div></td>
              <td><div className="pv-employee-chips">{(employee.empresas||[]).map(link=><span key={link.empresaId||link.empresa?.id} data-principal={Boolean(link.principal)}><Building2 size={13}/>{link.empresa?.nomeFantasia||"Empresa"}{link.principal&&<em>Principal</em>}{link.ativo===false&&<em>Inativa</em>}</span>)}</div></td>
              <td><div className="pv-employee-cell"><strong>{dateOnly(employee.dataAdmissao)}</strong><small>{employee.telefone?formatPhone(employee.telefone):"Sem telefone"}</small></div></td>
              <td><span className={`badge pv-employee-status ${statusClass(employee.status)}`}>{statusLabel(employee.status)}</span></td>
              <td className="table-actions-col"><div className="table-actions"><button type="button" className="pv-employee-action" onClick={()=>openJourney(employee)} title="Jornada" aria-label={`Jornada de ${employee.nome}`} disabled={!canManage}><CalendarClock size={17}/></button><button type="button" className="pv-employee-action" onClick={()=>openEdit(employee)} title="Editar" aria-label={`Editar ${employee.nome}`} disabled={!canManage}><Edit3 size={17}/></button></div></td>
            </tr>)}
          </tbody></table></div>
          <div className="pv-list-pagination"><span>Página {currentPage} de {pages} · {visible.length} registros</span><div><button type="button" className="pv-employee-action" aria-label="Página anterior" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}><ChevronLeft size={18}/></button><button type="button" className="pv-employee-action" aria-label="Próxima página" disabled={currentPage>=pages} onClick={()=>setPage(currentPage+1)}><ChevronRight size={18}/></button></div></div>
        </>}
      </section>

      <Modal open={employeeModal} title={editingEmployee?"Editar funcionário":"Novo funcionário"} subtitle="Dados cadastrais, vínculo e informações trabalhistas." onClose={closeEmployee} drawer icon={UserRound} footer={<><button type="button" className="pv-employee-secondary" disabled={employeeMutation.isPending} onClick={closeEmployee}>Cancelar</button><button type="submit" form="employee-registration" className="pv-employee-primary" disabled={!canManage||employeeMutation.isPending}>{employeeMutation.isPending?"Salvando...":editingEmployee?"Salvar alterações":"Cadastrar funcionário"}</button></>}>
        <form id="employee-registration" className="pv-employee-form" onSubmit={submitEmployee}>
          <InlineNotice tone="error">{formError}</InlineNotice>
          <Section title="Identificação" icon={IdCard} tone="purple">
            <div className="form-grid form-grid--2">
              <FormField label="Nome *" className="form-field--wide"><input className="form-control" value={form.nome} onChange={e=>updateField("nome",e.target.value)} required maxLength={150}/></FormField>
              <FormField label="CPF"><input className="form-control" value={form.cpf} onChange={e=>updateField("cpf",e.target.value)} inputMode="numeric" placeholder="000.000.000-00"/></FormField>
              <FormField label="Matrícula" hint="Se não informar, o PointVet gera automaticamente ao salvar."><input className="form-control" placeholder="Gerada automaticamente" value={form.matricula} onChange={e=>updateField("matricula",e.target.value)}/></FormField>
              <FormField label="Função"><StyledSelect className="form-control" aria-label="Função" value={form.funcaoId} onChange={e=>updateField("funcaoId",e.target.value)}><option value="">Sem função</option>{form.funcaoId&&!roleOptions.some(item=>item.id===form.funcaoId)&&<option value={form.funcaoId}>{editingEmployee?.funcao?.nome||"Função cadastrada"}</option>}{roleOptions.map(item=><option key={item.id} value={item.id}>{item.nome}{item.ativo===false?" (inativa)":""}</option>)}</StyledSelect></FormField>
              <FormField label="Status"><StyledSelect className="form-control" aria-label="Status" value={form.status} onChange={e=>updateField("status",e.target.value)}><option value="ATIVO">Ativo</option><option value="AFASTADO">Afastado</option><option value="FERIAS">Férias</option><option value="DESLIGADO">Desligado</option></StyledSelect></FormField>
            </div>
            {functionsQuery.isError&&<InlineNotice tone="error">Não foi possível consultar as funções. <button type="button" className="pv-employee-secondary" onClick={()=>functionsQuery.refetch()}>Tentar novamente</button></InlineNotice>}
          </Section>
          <Section title="Contato" icon={Mail} tone="blue"><div className="form-grid form-grid--2">
            <FormField label="E-mail"><input className="form-control" type="email" value={form.email} onChange={e=>updateField("email",e.target.value)}/></FormField>
            <FormField label="Telefone"><input className="form-control" type="tel" value={form.telefone} onChange={e=>updateField("telefone",e.target.value)}/></FormField>
          </div></Section>
          <Section title="Vínculo trabalhista" icon={BriefcaseBusiness} tone="teal"><div className="form-grid form-grid--2">
            <FormField label="Salário base (R$)" className="form-field--wide"><input className="form-control" type="number" min="0" step="0.01" value={form.salarioBase} onChange={e=>updateField("salarioBase",e.target.value)}/></FormField>
            <FormField label="Admissão"><input className="form-control" type="date" value={form.dataAdmissao} onChange={e=>updateField("dataAdmissao",e.target.value)}/></FormField>
            <FormField label="Demissão"><input className="form-control" type="date" value={form.dataDemissao} onChange={e=>updateField("dataDemissao",e.target.value)}/></FormField>
          </div></Section>
          <Section title="Empresas / CNPJs" icon={Building2} tone="blue" description="Selecione as empresas e indique o vínculo principal.">
            <div className="pv-employee-company-grid">{companies.map(company=>{
              const selected=form.empresas.some(item=>item.empresaId===company.id),principal=form.empresas.some(item=>item.empresaId===company.id&&item.principal);
              return <article key={company.id} className="pv-employee-company" data-selected={selected}>
                <label className="pv-employee-company-select"><input type="checkbox" aria-label={`Vincular ${company.nomeFantasia}`} checked={selected} onChange={e=>toggleCompany(company.id,e.target.checked)}/><span className="pv-employee-company-icon"><Building2 size={19}/></span><span><strong>{company.nomeFantasia}</strong><small>{companyTypeLabel(company.tipo)}</small></span></label>
                {selected&&<label className="pv-employee-principal"><input type="radio" name="empresaPrincipal" aria-label={`Principal ${company.nomeFantasia}`} checked={principal} onChange={()=>setPrincipal(company.id)}/> Principal</label>}
              </article>;
            })}{!companies.length&&<p className="pv-employee-note">Nenhuma empresa disponível nesta organização.</p>}</div>
          </Section>
          <Section title="Observações" icon={FileText} tone="slate"><FormField label="Observações"><textarea className="form-control form-control--textarea" rows={3} value={form.observacoes} onChange={e=>updateField("observacoes",e.target.value)}/></FormField></Section>
          {editingEmployee?.usuario&&<InlineNotice tone="info">Este funcionário possui acesso ao PointVet com {editingEmployee.usuario.email}. O vínculo de login é administrado separadamente.</InlineNotice>}
        </form>
      </Modal>

      <Modal open={functionModal} title={editingFunction?"Editar função":"Funções da equipe"} subtitle={editingFunction?"Atualize a função cadastrada.":"Consulte e cadastre as funções da organização."} onClose={closeFunction} drawer icon={BriefcaseBusiness} footer={<>{editingFunction&&<button className="pv-employee-secondary" type="button" disabled={functionMutation.isPending} onClick={()=>openFunctions()}>Voltar à lista</button>}<button className="pv-employee-secondary" type="button" disabled={functionMutation.isPending} onClick={closeFunction}>Cancelar</button><button className="pv-employee-primary" type="submit" form="employee-function" disabled={!canManage||functionMutation.isPending}>{functionMutation.isPending?"Salvando...":editingFunction?"Salvar alterações":"Cadastrar função"}</button></>}>
        <form id="employee-function" className="pv-employee-form" onSubmit={submitFunction}>
          <InlineNotice tone="error">{functionError}</InlineNotice>
          {!editingFunction&&<Section title="Funções cadastradas" icon={BriefcaseBusiness} tone="blue">
            {functionsQuery.isLoading?<div className="loading-state">Carregando funções...</div>:functionsQuery.isError?<InlineNotice tone="error">Não foi possível carregar as funções. <button type="button" className="pv-employee-secondary" onClick={()=>functionsQuery.refetch()}>Tentar novamente</button></InlineNotice>:functions.length?<div className="pv-employee-function-list">{functions.map(item=><button className="pv-employee-function-row" key={item.id} type="button" aria-label={`Editar função ${item.nome}`} onClick={()=>openFunctions(item)}><span className="pv-employee-function-icon"><BriefcaseBusiness size={19}/></span><span className="pv-employee-function-text"><strong>{item.nome}</strong><small>{item.descricao||"Sem descrição"}</small></span><span className={`badge pv-employee-status ${item.ativo!==false?"badge--success":"badge--muted"}`}>{item.ativo!==false?"Ativa":"Inativa"}</span><Edit3 size={16}/></button>)}</div>:<p className="pv-employee-note">Nenhuma função cadastrada.</p>}
          </Section>}
          <Section title={editingFunction?"Dados da função":"Nova função"} icon={IdCard} tone="purple">
            <FormField label="Nome da função *"><input className="form-control" value={functionForm.nome} onChange={e=>setFunctionForm(current=>({...current,nome:e.target.value}))} required maxLength={100}/></FormField>
            <FormField label="Descrição"><textarea className="form-control form-control--textarea" rows={3} value={functionForm.descricao} onChange={e=>setFunctionForm(current=>({...current,descricao:e.target.value}))}/></FormField>
            <label className="pv-employee-check" data-selected={functionForm.ativo}><input type="checkbox" checked={functionForm.ativo} onChange={e=>setFunctionForm(current=>({...current,ativo:e.target.checked}))}/><span><strong>Função ativa</strong><small>Disponível para novos funcionários.</small></span><BadgeCheck size={20}/></label>
          </Section>
        </form>
      </Modal>

      <Modal open={journeyModal} title={journeyEmployee?`Jornada — ${journeyEmployee.nome}`:"Jornada"} subtitle="Defina a escala semanal por empresa." onClose={closeJourney} size="lg" icon={CalendarClock} footer={<><button className="pv-employee-secondary" type="button" disabled={journeyMutation.isPending} onClick={closeJourney}>Cancelar</button><button className="pv-employee-primary" type="submit" form="employee-journey" disabled={!canManage||!journeys.length||journeyMutation.isPending}>{journeyMutation.isPending?"Salvando...":"Salvar jornada"}</button></>}>
        <form id="employee-journey" className="pv-employee-form pv-employee-journey" onSubmit={submitJourney}>
          <InlineNotice tone="error">{journeyError}</InlineNotice>
          <Section title="Escala semanal" icon={Building2} tone="blue" description="A jornada é registrada apenas para a empresa selecionada.">
            <FormField label="Empresa / CNPJ"><StyledSelect className="form-control" aria-label="Empresa da jornada" value={journeyCompanyId} disabled={journeyMutation.isPending||journeyDirty} onChange={e=>changeJourneyCompany(e.target.value)}>{linkedJourneyCompanies.map(link=><option key={link.empresaId||link.empresa?.id} value={link.empresaId||link.empresa?.id}>{link.empresa?.nomeFantasia||"Empresa"}</option>)}</StyledSelect></FormField>
            {journeyDirty&&<div className="pv-employee-journey-notice"><span>Salve ou reverta as alterações antes de trocar de empresa.</span><button className="pv-employee-secondary" type="button" disabled={journeyMutation.isPending} onClick={()=>{setJourneys(initialJourney);setJourneyError("");}}>Reverter alterações</button></div>}
            {journeys.length>0&&<div className="pv-employee-days-summary"><CalendarDays size={18}/><strong>{activeDays} {activeDays===1?"dia":"dias"} de trabalho</strong><span>{7-activeDays} {7-activeDays===1?"folga":"folgas"}</span></div>}
          </Section>
          {journeys.length?<div className="pv-employee-journey-list">{journeys.map((journey,index)=>{
            const day=DAYS.find(([value])=>value===journey.diaSemana)?.[1]||"Dia";
            return <article className="pv-employee-journey-day" key={journey.diaSemana} data-active={journey.ativo}>
              <div className="pv-employee-day-heading"><label><input type="checkbox" checked={journey.ativo} aria-label={`Ativar ${day}`} onChange={e=>updateJourney(index,"ativo",e.target.checked)}/><strong>{day}</strong></label><span className={`badge pv-employee-status ${journey.ativo?"badge--success":"badge--muted"}`}>{journey.ativo?"Dia de trabalho":"Folga"}</span></div>
              <div className="pv-employee-journey-fields">
                <FormField label="Entrada"><input className="form-control" type="time" aria-label={`Entrada ${day}`} value={journey.entradaPrevista} disabled={!journey.ativo||journeyMutation.isPending} onChange={e=>updateJourney(index,"entradaPrevista",e.target.value)}/></FormField>
                <FormField label="Início pausa"><input className="form-control" type="time" aria-label={`Início pausa ${day}`} value={journey.inicioIntervalo||""} disabled={!journey.ativo||journeyMutation.isPending} onChange={e=>updateJourney(index,"inicioIntervalo",e.target.value)}/></FormField>
                <FormField label="Fim pausa"><input className="form-control" type="time" aria-label={`Fim pausa ${day}`} value={journey.fimIntervalo||""} disabled={!journey.ativo||journeyMutation.isPending} onChange={e=>updateJourney(index,"fimIntervalo",e.target.value)}/></FormField>
                <FormField label="Saída"><input className="form-control" type="time" aria-label={`Saída ${day}`} value={journey.saidaPrevista} disabled={!journey.ativo||journeyMutation.isPending} onChange={e=>updateJourney(index,"saidaPrevista",e.target.value)}/></FormField>
                <FormField label="Tolerância (min)"><input className="form-control" type="number" min="0" max="120" aria-label={`Tolerância ${day}`} value={journey.toleranciaMinutos} disabled={!journey.ativo||journeyMutation.isPending} onChange={e=>updateJourney(index,"toleranciaMinutos",e.target.value)}/></FormField>
              </div>
            </article>;
          })}</div>:<InlineNotice tone="info">Vincule o funcionário a uma empresa antes de cadastrar a jornada.</InlineNotice>}
        </form>
      </Modal>
    </div>
  );
}
