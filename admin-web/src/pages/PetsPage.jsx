import {useDeferredValue,useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {Edit3,PawPrint,Plus,Scale,Search,UserRound,Phone,ChevronLeft,ChevronRight,Filter,X,ClipboardList} from "lucide-react";
import api,{getApiErrorMessage} from "../lib/api.js";
import {formatPhone} from "../lib/formatters.js";
import {getSelectedCompanyId} from "../lib/storage.js";
import {useAuth} from "../context/AuthContext.jsx";
import Modal from "../components/Modal.jsx";
import StyledSelect from "../components/StyledSelect.jsx";
import {PetRegistrationModal} from "../components/RegistrationModals.jsx";
import PdvQuickRegistration from "../components/PdvQuickRegistration.jsx";
import {emptyPetForm,petRegistrationPayload} from "../lib/registrationForms.js";
import FormField from "../components/FormField.jsx";
import InlineNotice from "../components/InlineNotice.jsx";
import "../pets-redesign.css";

const weightText=pet=>pet?.pesos?.[0]?.peso!=null?`${Number(pet.pesos[0].peso).toLocaleString("pt-BR")} kg`:"—";
const sexText=pet=>pet.sexo==="MACHO"?"Macho":pet.sexo==="FEMEA"?"Fêmea":"Sexo não informado";
function normalizePet(pet){
 return {...emptyPetForm,clienteId:pet.clienteId||pet.cliente?.id||"",especieId:pet.especieId||pet.especie?.id||"",racaId:pet.racaId||pet.raca?.id||"",nome:pet.nome||"",sexo:pet.sexo||"NAO_INFORMADO",dataNascimento:String(pet.dataNascimento||"").slice(0,10),castrado:pet.castrado===true?"true":pet.castrado===false?"false":"",cor:pet.cor||"",microchip:pet.microchip||"",fotoUrl:pet.fotoUrl||"",observacoes:pet.observacoes||""};
}
const emptyWeight={peso:"",data:"",origem:"MANUAL",observacao:""};
function Metric({icon:Icon,label,value,color,tint}){
 return <div className="pv-directory-metric"><span className="pv-metric-icon" style={{"--pv-accent":color,"--pv-tint":tint}}><Icon size={22}/></span><div><small>{label}</small><strong>{value}</strong></div></div>;
}

export default function PetsPage(){
 const {selectedOrganization,selectedCompany,hasPermission}=useAuth(),qc=useQueryClient();
 const scope=`${selectedOrganization?.id}:${selectedCompany?.id}`,scopeRef=useRef(scope);scopeRef.current=scope;
 const companyId=selectedCompany?.id;
 const [search,setSearch]=useState(""),deferredSearch=useDeferredValue(search),[speciesFilter,setSpeciesFilter]=useState(""),[page,setPage]=useState(1);
 const [modalOpen,setModalOpen]=useState(false),[quickTutorOpen,setQuickTutorOpen]=useState(false),[editingPet,setEditingPet]=useState(null),[selectedTutor,setSelectedTutor]=useState(null);
 const [form,setForm]=useState({...emptyPetForm}),[formError,setFormError]=useState(""),[pageError,setPageError]=useState(""),[opening,setOpening]=useState(false);
 const [weightPet,setWeightPet]=useState(null),[weightForm,setWeightForm]=useState(emptyWeight),[weightError,setWeightError]=useState("");
 const editRequest=useRef(0),saveLock=useRef(false),weightLock=useRef(false);
 const canCreate=hasPermission("pets.criar"),canEdit=hasPermission("pets.editar");
 const query=useQuery({queryKey:["pets",scope,deferredSearch,speciesFilter,page],queryFn:async({signal})=>(await api.get("/pets",{signal,params:{busca:deferredSearch||undefined,especieId:speciesFilter||undefined,pagina:page,limite:20}})).data});
 const speciesQuery=useQuery({queryKey:["species",scope],queryFn:async()=>(await api.get("/pets/catalogos/especies")).data.dados||[],retry:false});
 const breedsQuery=useQuery({queryKey:["breeds",scope,form.especieId],queryFn:async()=>(await api.get("/pets/catalogos/racas",{params:{especieId:form.especieId}})).data.dados||[],enabled:modalOpen&&Boolean(form.especieId),retry:false});
 const pets=query.data?.dados||[],total=query.data?.paginacao?.total||0,pages=Math.max(1,query.data?.paginacao?.paginas||1);
 const weighted=pets.filter(p=>p.pesos?.[0]?.peso!=null).length;
 useEffect(()=>{setModalOpen(false);setQuickTutorOpen(false);setEditingPet(null);setSelectedTutor(null);setForm({...emptyPetForm});setWeightPet(null);setPage(1);setSpeciesFilter("");setPageError("");setOpening(false);editRequest.current++;},[scope]);
 useEffect(()=>{if(query.isSuccess&&page>pages)setPage(pages);},[query.isSuccess,page,pages]);
 function checkScope(expectedScope){if(!companyId||getSelectedCompanyId()!==companyId||scopeRef.current!==expectedScope)throw Error("O CNPJ foi alterado. Abra novamente o cadastro.");}
 function resetForm(){setModalOpen(false);setQuickTutorOpen(false);setSelectedTutor(null);setEditingPet(null);setForm({...emptyPetForm});setFormError("");}
 function refresh(){for(const key of ["pets","clients","client-detail","pdv-clients","grooming-clients","package-clients","pet-hub","pet-service-hub","clinic-clients"])void qc.invalidateQueries({queryKey:[key]});}
 const mutation=useMutation({retry:false,mutationFn:async({payload,id,scope:targetScope})=>{checkScope(targetScope);if(!hasPermission(id?"pets.editar":"pets.criar"))throw Error("Sem permissão para salvar o pet.");return (await (id?api.patch(`/pets/${id}`,payload):api.post("/pets",payload))).data;},onSuccess:(_,vars)=>{refresh();if(scopeRef.current===vars.scope)resetForm();},onError:(e,vars)=>{if(scopeRef.current===vars.scope)setFormError(getApiErrorMessage(e,"Não foi possível salvar o pet."));},onSettled:()=>{saveLock.current=false;}});
 const weightMutation=useMutation({retry:false,mutationFn:async({payload,id,scope:targetScope})=>{checkScope(targetScope);if(!hasPermission("pets.editar"))throw Error("Sem permissão para registrar peso.");return (await api.post(`/pets/${id}/pesos`,payload)).data;},onSuccess:(_,vars)=>{refresh();if(scopeRef.current===vars.scope)setWeightPet(null);},onError:(e,vars)=>{if(scopeRef.current===vars.scope)setWeightError(getApiErrorMessage(e,"Não foi possível registrar o peso."));},onSettled:()=>{weightLock.current=false;}});
 function openCreate(){if(!canCreate||saveLock.current)return;editRequest.current++;setOpening(false);resetForm();setModalOpen(true);}
 async function openEdit(pet){
  if(!canEdit||saveLock.current)return;
  const request=++editRequest.current;setPageError("");setOpening(true);
  try{const {data}=await api.get(`/pets/${pet.id}`);if(scopeRef.current!==scope||request!==editRequest.current)return;if(!data.pet?.id)throw Error("Cadastro completo não encontrado.");setEditingPet(data.pet);setSelectedTutor(data.pet.cliente||pet.cliente);setForm(normalizePet(data.pet));setFormError("");setModalOpen(true);}
  catch(e){if(scopeRef.current===scope&&request===editRequest.current)setPageError(getApiErrorMessage(e,"Não foi possível abrir o cadastro completo do pet."));}
  finally{if(scopeRef.current===scope&&request===editRequest.current)setOpening(false);}
 }
 function selectTutor(tutor){setSelectedTutor(tutor);setForm(f=>({...f,clienteId:tutor?.id||""}));}
 function submit(e){e.preventDefault();if(saveLock.current||mutation.isPending||quickTutorOpen)return;setFormError("");
  if(!form.nome.trim()||!form.especieId||(!editingPet&&(!selectedTutor?.id||selectedTutor.id!==form.clienteId))){setFormError("Preencha tutor, espécie e nome do pet. Selecione um tutor da lista.");return;}
  saveLock.current=true;mutation.mutate({payload:petRegistrationPayload(form,editingPet),id:editingPet?.id,scope});
 }
 function openWeight(pet){if(!canEdit||weightLock.current)return;setWeightPet(pet);setWeightError("");setWeightForm({...emptyWeight,data:new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())});}
 function submitWeight(e){e.preventDefault();if(weightLock.current||weightMutation.isPending)return;setWeightError("");const peso=Number(weightForm.peso);if(!Number.isFinite(peso)||peso<=0){setWeightError("Informe um peso válido.");return;}weightLock.current=true;weightMutation.mutate({id:weightPet.id,scope,payload:{peso,data:weightForm.data||null,origem:weightForm.origem||"MANUAL",observacao:weightForm.observacao||null}});}
 const updateField=(name,value)=>setForm(f=>({...f,[name]:value}));
 const catalogError=speciesQuery.isError?"Não foi possível consultar as espécies.":breedsQuery.isError?"Não foi possível consultar as raças. Tente novamente.":"";
 return <div className="page-stack pv-pet-directory">
  <section className="page-heading pv-client-hero"><div><span className="pv-client-hero-icon"><PawPrint size={27}/></span><h1>Pets</h1><p>Gerencie os animais cadastrados e acompanhe seu peso.</p></div><button type="button" className="primary-button" onClick={openCreate} disabled={!canCreate}><Plus size={18}/> Novo pet</button></section>
  <section className="pv-directory-metrics" aria-label="Resumo dos pets">
   <Metric icon={PawPrint} label="Pets encontrados" value={query.isSuccess?total:"—"} color="#087d63" tint="#e7f8f2"/>
   <Metric icon={Scale} label="Com peso nesta página" value={query.isSuccess?weighted:"—"} color="#2869bb" tint="#eaf3ff"/>
   <Metric icon={ClipboardList} label="Sem peso nesta página" value={query.isSuccess?pets.length-weighted:"—"} color="#8e5a10" tint="#fff3dc"/>
  </section>
  <InlineNotice tone="error">{pageError}</InlineNotice>
  <section className="panel table-panel pv-directory-table">
   <div className="pv-directory-toolbar"><div className="pv-directory-toolbar-head"><h2><PawPrint size={19}/> Animais cadastrados</h2><span>{query.isSuccess?total:"—"} pets</span></div>
    <div className="pv-directory-search"><label className="search-box"><Search size={18}/><input aria-label="Buscar pets" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} placeholder="Buscar pet, tutor, telefone ou microchip..."/></label><label className="pv-directory-filter"><span><Filter size={14}/> Espécie</span><StyledSelect className="form-control" aria-label="Filtrar espécie" value={speciesFilter} onChange={e=>{setSpeciesFilter(e.target.value);setPage(1);}}><option value="">Todas as espécies</option>{(speciesQuery.data||[]).map(s=><option value={s.id} key={s.id}>{s.nome}</option>)}</StyledSelect></label>{(search||speciesFilter)&&<button type="button" className="ghost-button" onClick={()=>{setSearch("");setSpeciesFilter("");setPage(1);}}><X size={15}/> Limpar filtros</button>}</div>
   </div>
   {query.isLoading?<div className="loading-state">Carregando pets...</div>:query.isError?<div className="empty-state"><PawPrint size={30}/><strong>Não foi possível carregar os pets</strong><p>{getApiErrorMessage(query.error)}</p><button className="ghost-button" onClick={()=>query.refetch()}>Tentar novamente</button></div>:!pets.length?<div className="empty-state"><PawPrint size={32}/><strong>Nenhum pet encontrado</strong><p>Altere os filtros ou cadastre um novo animal.</p></div>:<div className="table-scroll"><table><thead><tr><th>Pet</th><th>Espécie / raça</th><th>Tutor</th><th>Contato</th><th>Peso recente</th><th className="table-actions-col">Ações</th></tr></thead><tbody>
    {pets.map(pet=><tr key={pet.id}><td><div className="person-cell"><span className="avatar-soft avatar-soft--pet"><PawPrint size={19}/></span><div><strong>{pet.nome}</strong><small>{sexText(pet)}</small></div></div></td><td><span className="pv-pet-species">{pet.especie?.nome||"—"}</span><div className="table-subtext">{pet.raca?.nome||"Raça não informada"}</div></td><td><span className="pv-pet-contact"><UserRound size={15}/>{pet.cliente?.nome||"—"}</span></td><td><span className="pv-pet-contact"><Phone size={14}/>{formatPhone(pet.cliente?.whatsapp||pet.cliente?.telefone)}</span></td><td><span className="pv-pet-weight"><Scale size={15}/><strong>{weightText(pet)}</strong></span></td><td className="table-actions-col"><div className="table-actions"><button type="button" className="icon-button table-action table-action--weight" onClick={()=>openWeight(pet)} disabled={!canEdit} title="Registrar peso" aria-label={`Registrar peso de ${pet.nome}`}><Scale size={17}/></button><button type="button" className="icon-button table-action table-action--edit" onClick={()=>openEdit(pet)} disabled={!canEdit||opening} title="Editar pet" aria-label={`Editar ${pet.nome}`}><Edit3 size={17}/></button></div></td></tr>)}
   </tbody></table></div>}
   {query.isSuccess&&<div className="pv-list-pagination"><span>Página {page} de {pages} · {total} pets</span><div><button type="button" className="icon-button" aria-label="Página anterior" disabled={page<=1} onClick={()=>setPage(p=>p-1)}><ChevronLeft size={18}/></button><button type="button" className="icon-button" aria-label="Próxima página" disabled={page>=pages} onClick={()=>setPage(p=>p+1)}><ChevronRight size={18}/></button></div></div>}
  </section>
  <PetRegistrationModal open={modalOpen} editingPet={editingPet} form={form} setForm={setForm} clients={selectedTutor?[selectedTutor]:[]} selectedTutor={selectedTutor} onTutorSelect={selectTutor} onCreateTutor={canCreate&&hasPermission("clientes.criar")?()=>setQuickTutorOpen(true):undefined} species={speciesQuery.data||[]} breeds={breedsQuery.data||[]} updateField={updateField} submit={submit} formError={formError||catalogError} pending={mutation.isPending} closeModal={()=>{if(!saveLock.current&&!quickTutorOpen)resetForm();}}/>
  {quickTutorOpen&&createPortal(<PdvQuickRegistration key={scope} kind="CLIENTE" onCreated={selectTutor} onClose={()=>setQuickTutorOpen(false)}/>,document.getElementById("root"))}
  <Modal open={Boolean(weightPet)} title={`Registrar peso${weightPet?" — "+weightPet.nome:""}`} subtitle="O lançamento fica preservado no histórico do pet." icon={Scale} onClose={()=>{if(!weightLock.current)setWeightPet(null);}} footer={<><button className="ghost-button" type="button" onClick={()=>setWeightPet(null)} disabled={weightMutation.isPending}>Cancelar</button><button className="primary-button" type="submit" form="weight-form" disabled={weightMutation.isPending}>{weightMutation.isPending?"Registrando...":"Registrar peso"}</button></>}>
   <form id="weight-form" className="form-stack" onSubmit={submitWeight}><InlineNotice tone="error">{weightError}</InlineNotice><div className="pv-weight-context"><Scale size={28}/><div><small>Último peso registrado</small><strong>{weightText(weightPet)}</strong></div></div><div className="form-grid form-grid--2">
    <FormField label="Peso (kg) *"><input className="form-control" type="number" min="0.01" step="0.01" required value={weightForm.peso} onChange={e=>setWeightForm(f=>({...f,peso:e.target.value}))} autoFocus/></FormField>
    <FormField label="Data"><input className="form-control" type="date" value={weightForm.data} onChange={e=>setWeightForm(f=>({...f,data:e.target.value}))}/></FormField>
    <FormField label="Origem"><StyledSelect className="form-control" value={weightForm.origem} onChange={e=>setWeightForm(f=>({...f,origem:e.target.value}))}><option value="MANUAL">Manual</option><option value="CONSULTORIO">Consultório</option><option value="BANHO_TOSA">Banho e Tosa</option><option value="CADASTRO">Cadastro</option></StyledSelect></FormField>
    <FormField label="Observação"><input className="form-control" value={weightForm.observacao} onChange={e=>setWeightForm(f=>({...f,observacao:e.target.value}))}/></FormField>
   </div></form>
  </Modal>
 </div>;
}
