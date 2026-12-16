import StyledSelect from "../components/StyledSelect.jsx";
import { useDeferredValue, useEffect, useMemo, useState,useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit3, Eye, Trash2, ChevronLeft, ChevronRight, Plus, Search, UsersRound, UserPlus, Phone, PawPrint, ContactRound, Filter, X, AlertCircle, Globe, UserRound } from "lucide-react";
import api, { getApiErrorMessage } from "../lib/api.js";
import { validDocument, validPhone } from "../lib/clientRegistrationRules.js";
import { formatDocument, formatPhone } from "../lib/formatters.js";
import { useAuth } from "../context/AuthContext.jsx";
import Modal from "../components/Modal.jsx";
import {ClientRegistrationModal} from "../components/RegistrationModals.jsx";
import {emptyClientForm as emptyForm,clientRegistrationPayload,validateClientForm} from "../lib/registrationForms.js";
import {useNavigate,useLocation} from "react-router-dom";
import "../clients.css";
import FormField from "../components/FormField.jsx";
import InlineNotice from "../components/InlineNotice.jsx";



async function loadClients(search,page=1,tipoBusca="TODOS",situacao="ATIVOS") {
  const { data } = await api.get("/clientes", {
    params: { busca: search || undefined, limite: 20, pagina: page,tipoBusca,situacao },
  });
  return data;
}

function normalizeForm(client) {
  if (!client) return { ...emptyForm };
  return {
    nome: client.nome || "",
    cpfCnpj: client.cpfCnpj || "",
    telefone: client.telefone || "",
    whatsapp: client.whatsapp || "",
    email: client.email || "",
    dataNascimento: client.dataNascimento ? String(client.dataNascimento).slice(0, 10) : "",
    cep: client.cep || "",
    logradouro: client.logradouro || "",
    numero: client.numero || "",
    complemento: client.complemento || "",
    bairro: client.bairro || "",
    cidade: client.cidade || "",
    estado: client.estado || "",
    observacoes: client.observacoes || "",
  };
}

export default function ClientsPage() {
  const { hasPermission,selectedOrganization,selectedCompany } = useAuth();
  const navigate=useNavigate();
  const scopeKey=`${selectedOrganization?.id}:${selectedCompany?.id}`,scopeRef=useRef(scopeKey);scopeRef.current=scopeKey;
  const location=useLocation();
  const [page,setPage]=useState(1);
  const [deletion,setDeletion]=useState(null);
  const [deleteStep,setDeleteStep]=useState(1);
  const [deletePhrase,setDeletePhrase]=useState("");
  const [deleteError,setDeleteError]=useState("");
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [tipoBusca,setTipoBusca]=useState("TODOS");
  const [situacao,setSituacao]=useState("ATIVOS");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const deferredSearch = useDeferredValue(search);

  const query = useQuery({
    queryKey: ["clients", deferredSearch,page,tipoBusca,situacao,selectedOrganization?.id,selectedCompany?.id],
    queryFn: () => loadClients(deferredSearch,page,tipoBusca,situacao),
  });

  const deleteMutation=useMutation({
    mutationFn:async id=>(await api.delete(`/clientes/${id}`)).data,
    onSuccess:async()=>{setDeletion(null);setDeletePhrase("");setDeleteError("");setPage(1);await queryClient.invalidateQueries({queryKey:["clients"]});await queryClient.invalidateQueries({queryKey:["pets"]});},
    onError:e=>setDeleteError(getApiErrorMessage(e,"Não foi possível excluir este cadastro."))
  });
  const mutation = useMutation({
    mutationFn: async (payload) => {
      if (editingClient) {
        return (await api.patch(`/clientes/${editingClient.id}`, payload)).data;
      }
      return (await api.post("/clientes", payload)).data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["clients"] });
      await queryClient.invalidateQueries({ queryKey: ["pets"] });
      closeModal();
    },
    onError: (error) => setFormError(getApiErrorMessage(error, "Não foi possível salvar o cliente.")),
  });

  const clients = query.data?.dados || [];
  const canCreate = hasPermission("clientes.criar");
  const canEdit = hasPermission("clientes.editar");
  const canDelete = hasPermission("clientes.editar") && ["PROPRIETARIO","ADMINISTRADOR"].includes(selectedOrganization?.papel);

  useEffect(()=>{
    const target=location.state?.editClientId;
    if(!target||!canEdit)return;
    api.get(`/clientes/${target}`).then(({data})=>{if(scopeRef.current!==scopeKey)return;setEditingClient(data.cliente);setForm(normalizeForm(data.cliente));setFormError("");setModalOpen(true);}).catch(e=>setFormError(getApiErrorMessage(e)));
    navigate(location.pathname,{replace:true,state:null});
  },[location.state?.editClientId]);
  const modalTitle = useMemo(
    () => (editingClient ? "Editar cliente" : "Novo cliente"),
    [editingClient]
  );

  function openCreate() {
    setEditingClient(null);
    setForm({ ...emptyForm });
    setFormError("");
    setModalOpen(true);
  }

  async function openEdit(client) {
    if (!canEdit) return;
    setFormError("");
    try {
      const { data } = await api.get(`/clientes/${client.id}`);
      if(scopeRef.current!==scopeKey)return;
      setEditingClient(data.cliente);
      setForm(normalizeForm(data.cliente));
      setModalOpen(true);
    } catch (error) {
      setFormError(getApiErrorMessage(error, "Não foi possível abrir o cadastro."));
      // Do not edit a partial table row when the full record failed to load.
    }
  }

  function closeModal() {
    if (mutation.isPending) return;
    setModalOpen(false);
    setEditingClient(null);
    setForm({ ...emptyForm });
    setFormError("");
  }

  function updateField(name, value) {
    setForm((current) => ({ ...current, [name]: value }));
  }

  function submit(event) {
    event.preventDefault();
    setFormError("");

    if (validateClientForm(form)) {
      setFormError(validateClientForm(form));
      return;
    }

    mutation.mutate(clientRegistrationPayload(form));
  }

  const total=query.data?.paginacao?.total??0;
  const active=clients.filter(c=>c.ativo).length,petsCount=clients.reduce((sum,c)=>sum+(c.pets?.length||0),0),portalCount=clients.filter(c=>c.conta?.status==="ATIVA").length;
  return (
    <div className="page-stack pv-client-directory">
      <section className="page-heading pv-client-hero">
        <div>
          <span className="pv-client-hero-icon"><UsersRound size={25}/></span><h1>Clientes</h1><p>Encontre tutores e pets, gerencie contatos e acesse o histórico de atendimento.</p>
        </div>
        <button className="primary-button" type="button" onClick={openCreate} disabled={!canCreate}>
          <UserPlus size={19} /> Novo cliente
        </button>
      </section>

      {!modalOpen&&formError&&<InlineNotice tone="error">{formError}</InlineNotice>}
      <div className="pv-directory-metrics" aria-label="Resumo da busca">
        {[[UsersRound,"Clientes encontrados",query.isLoading?"—":total,"purple"],[UserRound,"Ativos nesta página",query.isLoading?"—":active,"teal"],[PawPrint,"Pets nesta página",query.isLoading?"—":petsCount,"blue"],[Globe,"Portais ativos nesta página",query.isLoading?"—":portalCount,"orange"]].map(([Icon,label,value,tone])=><div className={`pv-directory-metric pv-tone-${tone}`} key={label}><span className="pv-metric-icon"><Icon size={21}/></span><div><small>{label}</small><strong>{value}</strong></div></div>)}
      </div>
      <section className="panel table-panel pv-directory-table">
        <div className="pv-directory-toolbar">
          <div className="pv-directory-toolbar-head"><h2><ContactRound size={20}/> Lista de clientes</h2><span>{total} {total===1?"resultado":"resultados"}</span></div>
          <div className="pv-directory-search"><label className="search-box"><Search size={19}/><input aria-label="Pesquisar clientes" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} placeholder="Buscar nome, CPF, telefone, e-mail ou pet…"/></label>
           <label className="pv-directory-filter"><span><Filter size={14}/> Pesquisar por</span><StyledSelect value={tipoBusca} onChange={e=>{setTipoBusca(e.target.value);setPage(1);}}><option value="TODOS">Todos os campos</option><option value="NOME">Nome do cliente</option><option value="DOCUMENTO">CPF/CNPJ</option><option value="TELEFONE">Telefone/WhatsApp</option><option value="EMAIL">E-mail</option><option value="PET">Nome do pet</option></StyledSelect></label>
           <label className="pv-directory-filter"><span>Situação</span><StyledSelect value={situacao} onChange={e=>{setSituacao(e.target.value);setPage(1);}}><option value="ATIVOS">Ativos</option><option value="INATIVOS">Inativos</option><option value="TODOS">Todos</option></StyledSelect></label>
           {(search||tipoBusca!=="TODOS"||situacao!=="ATIVOS")&&<button type="button" className="ghost-button" onClick={()=>{setSearch("");setTipoBusca("TODOS");setSituacao("ATIVOS");setPage(1);}}><X size={15}/> Limpar filtros</button>}
          </div>
        </div>
        {query.isLoading ? (
          <div className="loading-state">Carregando clientes...</div>
        ) : query.isError ? (
          <div className="empty-state">
            <UsersRound size={30} />
            <strong>Não foi possível carregar os clientes</strong>
            <p>{getApiErrorMessage(query.error)}</p>
          </div>
        ) : clients.length === 0 ? (
          <div className="empty-state">
            <UsersRound size={30} />
            <strong>Nenhum cliente encontrado</strong>
            <p>Altere a busca ou cadastre um novo tutor.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Documento</th>
                  <th>Contato</th>
                  <th>Pets</th>
                  <th>Situação</th>
                  <th>Conta</th>
                  <th className="table-actions-col">Ações</th>
                </tr>
              </thead>
              <tbody>
                {clients.map((client) => (
                  <tr key={client.id}>
                    <td>
                      <div className="person-cell">
                        <span className="avatar-soft">{client.nome.slice(0, 1).toUpperCase()}</span>
                        <div>
                          <button type="button" className="pv-client-name" onClick={()=>navigate(`/clientes/${client.id}`)}>{client.nome}</button>
                          <small>{client.email || "Sem e-mail"}</small>
                        </div>
                      </div>
                    </td>
                    <td><div className="pv-client-doc"><span>{formatDocument(client.cpfCnpj)}</span>{!validDocument(client.cpfCnpj)&&<small className="pv-profile-warning"><AlertCircle size={13}/> Revisar documento</small>}</div></td>
                    <td><div className="pv-client-contact"><Phone size={15}/><span>{formatPhone(client.whatsapp || client.telefone)}</span></div>{!validPhone(client.whatsapp||client.telefone)&&<small className="pv-profile-warning">Revisar contato</small>}</td>
                    <td>
                      <div className="pet-tags">
                        {client.pets?.length ? client.pets.map((pet) => <span key={pet.id}><PawPrint size={12}/>{pet.nome}</span>) : <em>Sem pets</em>}
                      </div>
                    </td>
                    <td><span className={`badge ${client.ativo ? "badge--success" : "badge--muted"}`}>{client.ativo ? "Ativo" : "Inativo"}</span></td>
                    <td>
                      <span className={`badge ${client.conta?.status==="ATIVA" ? "badge--success" : "badge--muted"}`}>
                        {client.conta?.status==="ATIVA" ? "Portal ativo" : client.conta ? ({PENDENTE:"Pendente",BLOQUEADA:"Bloqueada",INATIVA:"Inativa"}[client.conta.status]||"Conta cadastrada") : "Sem conta"}
                      </span>
                    </td>
                    <td className="table-actions-col">
                      <div className="pv-client-actions">
                        <button type="button" className="icon-button table-action" onClick={()=>navigate(`/clientes/${client.id}`)} title="Ver detalhes" aria-label={`Detalhes de ${client.nome}`}><Eye size={18}/></button>
                        <button type="button" className="icon-button table-action" onClick={()=>openEdit(client)} disabled={!canEdit} title="Editar cliente" aria-label={`Editar ${client.nome}`}><Edit3 size={18}/></button>
                        {canDelete&&<button type="button" className="icon-button table-action pv-danger-action" onClick={()=>{setDeletion(client);setDeleteStep(1);setDeletePhrase("");setDeleteError("");}} title="Excluir cliente" aria-label={`Excluir ${client.nome}`}><Trash2 size={18}/></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="pv-list-pagination"><span>Página {page} de {Math.max(query.data?.paginacao?.paginas||1,1)} · {query.data?.paginacao?.total??0} clientes</span><div><button type="button" className="ghost-button" disabled={page<=1} onClick={()=>setPage(p=>Math.max(1,p-1))} aria-label="Página anterior"><ChevronLeft size={18}/></button><button type="button" className="ghost-button" disabled={page>=(query.data?.paginacao?.paginas||1)} onClick={()=>setPage(p=>p+1)} aria-label="Próxima página"><ChevronRight size={18}/></button></div></div>
      </section>

      <ClientRegistrationModal open={modalOpen} editingClient={editingClient} form={form} setForm={setForm} updateField={updateField} submit={submit} formError={formError} pending={mutation.isPending} closeModal={closeModal}/>

      <Modal open={Boolean(deletion)} title={deleteStep===1?"Excluir cliente?":"Confirmação final"} subtitle={deletion?.nome} onClose={()=>{if(!deleteMutation.isPending)setDeletion(null);}} footer={<><button className="ghost-button" disabled={deleteMutation.isPending} onClick={()=>setDeletion(null)}>Cancelar</button>{deleteStep===1?<button className="primary-button" onClick={()=>setDeleteStep(2)}>Continuar</button>:<button className="primary-button pv-delete-submit" disabled={deletePhrase!==deletion?.nome||deleteMutation.isPending} onClick={()=>deleteMutation.mutate(deletion.id)}>{deleteMutation.isPending?"Excluindo...":"Excluir definitivamente"}</button>}</>}>
        {deleteStep===1?<p>Esta ação é irreversível. Clientes com pets, vendas ou documentos vinculados não serão apagados automaticamente.</p>:<div className="form-stack"><p>Digite exatamente <strong>{deletion?.nome}</strong> para confirmar a exclusão.</p><input className="form-control" value={deletePhrase} onChange={e=>setDeletePhrase(e.target.value)} autoComplete="off" aria-label="Confirmação por nome"/>{deleteError&&<div className="alert alert--error" role="alert">{deleteError}</div>}</div>}
      </Modal>
    </div>
  );
}


