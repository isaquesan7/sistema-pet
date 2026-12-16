import StyledSelect from "../components/StyledSelect.jsx";
/** Client details with the complete stored profile and related active pets. */
import {useState} from "react";
import {useParams,useNavigate} from "react-router-dom";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {ArrowLeft,Edit3,Plus,PawPrint,UserRound,Stethoscope,Scissors,Trash2,IdCard,Phone,MapPin,NotebookPen,CalendarDays,Wallet,FileText,ReceiptText,ShieldCheck,AlertCircle,Mail,Globe} from "lucide-react";
import api,{getApiErrorMessage} from "../lib/api.js";
import {formatCurrency} from "../lib/formatters.js";
import {registrationErrors,cepMask} from "../lib/clientRegistrationRules.js";
import {clientFormFromRecord} from "../lib/registrationForms.js";
import {formatDocument,formatPhone} from "../lib/formatters.js";
import {useAuth} from "../context/AuthContext.jsx";
import Modal from "../components/Modal.jsx";
import ClientEditDrawer from "../components/ClientEditDrawer.jsx";
import ClientFinanceTab from "../components/ClientFinanceTab.jsx";
import ClientAppointmentsTab from "../components/ClientAppointmentsTab.jsx";
import ClientQuotesTab from "../components/ClientQuotesTab.jsx";
import ClientCreditTab from "../components/ClientCreditTab.jsx";
import "../clients.css";
export default function ClientDetailPage(){
 const {id}=useParams(),navigate=useNavigate(),qc=useQueryClient();
 const {hasPermission,selectedCompany,selectedOrganization}=useAuth();
 const canDeletePet=hasPermission("pets.editar")&&["PROPRIETARIO","ADMINISTRADOR"].includes(selectedOrganization?.papel);
 const [editClientOpen,setEditClientOpen]=useState(false);
 const [petEdit,setPetEdit]=useState(null);
 const [petDelete,setPetDelete]=useState(null);
 const [petDeleteStage,setPetDeleteStage]=useState(1);
 const [petDeleteText,setPetDeleteText]=useState("");
 const [petDeleteError,setPetDeleteError]=useState("");
 const [petOpen,setPetOpen]=useState(false),[petError,setPetError]=useState(""),[pet,setPet]=useState({nome:"",especieId:"",racaId:"",sexo:"NAO_INFORMADO",dataNascimento:"",cor:"",observacoes:""});
 const [tab,setTab]=useState("dados");
 const query=useQuery({queryKey:["client-detail",id,selectedOrganization?.id,selectedCompany?.id],queryFn:async()=>(await api.get(`/clientes/${id}`)).data.cliente});
 const related=useQuery({queryKey:["client-related",id,selectedOrganization?.id,selectedCompany?.id],enabled:tab!=="dados",queryFn:async()=>(await api.get(`/clientes/${id}/relacionados`)).data});
 const species=useQuery({queryKey:["species"],queryFn:async()=>(await api.get("/pets/catalogos/especies")).data.dados||[]});
 const breeds=useQuery({queryKey:["breeds",pet.especieId],enabled:Boolean(pet.especieId),queryFn:async()=>(await api.get("/pets/catalogos/racas",{params:{especieId:pet.especieId}})).data.dados||[]});
 const editPetMutation=useMutation({mutationFn:async()=>api.patch(`/pets/${petEdit.id}`,{nome:petEdit.nome,cor:petEdit.cor||null,microchip:petEdit.microchip||null,observacoes:petEdit.observacoes||null,alergias:petEdit.alergias||null,doencasPreexistentes:petEdit.doencasPreexistentes||null,dataNascimento:petEdit.dataNascimento||null,sexo:petEdit.sexo,castrado:petEdit.castrado===""?null:petEdit.castrado==="true"}),onSuccess:async()=>{setPetEdit(null);await qc.invalidateQueries({queryKey:["client-detail",id]});},onError:e=>setPetError(getApiErrorMessage(e))});
 const removePetMutation=useMutation({mutationFn:async()=>api.delete(`/pets/${petDelete.id}`),onSuccess:async()=>{setPetDelete(null);setPetDeleteText("");await qc.invalidateQueries({queryKey:["client-detail",id]});await qc.invalidateQueries({queryKey:["pets"]});},onError:e=>setPetDeleteError(getApiErrorMessage(e))});
 const clinicalEnabled=selectedCompany?.tipo!=="BANHO_TOSA"&&(selectedOrganization?.modulos||[]).includes("CONSULTORIO")&&hasPermission("consultorio.acessar");
 const groomingEnabled=selectedCompany?.tipo!=="LOJA_CONSULTORIO"&&(selectedOrganization?.modulos||[]).includes("BANHO_TOSA")&&hasPermission("banho_tosa.acessar");
 const createPet=useMutation({mutationFn:async()=>api.post("/pets",{clienteId:id,nome:pet.nome.trim(),especieId:pet.especieId,racaId:pet.racaId||null,sexo:pet.sexo,dataNascimento:pet.dataNascimento||null,cor:pet.cor||null,observacoes:pet.observacoes||null}),onSuccess:async()=>{setPetOpen(false);await qc.invalidateQueries({queryKey:["client-detail",id]});await qc.invalidateQueries({queryKey:["pets"]});await qc.invalidateQueries({queryKey:["clients"]});},onError:e=>setPetError(getApiErrorMessage(e))});
 const c=query.data;
 const profileIssues=c?registrationErrors(clientFormFromRecord(c)):{};
 const profileGroups=c?[[IdCard,"Identificação","purple",[["Nome",c.nome],["Documento",formatDocument(c.cpfCnpj)],["Data de nascimento",c.dataNascimento?new Date(c.dataNascimento).toLocaleDateString("pt-BR",{timeZone:"UTC"}):"Não informado"]]],[Phone,"Contato","teal",[["WhatsApp / celular",formatPhone(c.whatsapp)],["Telefone adicional",formatPhone(c.telefone)],["E-mail",c.email]]],[MapPin,"Endereço","blue",[["Endereço",[c.logradouro,c.numero,c.complemento,c.bairro,c.cidade,c.estado].filter(Boolean).join(", ")],["CEP",cepMask(c.cep)]]],[NotebookPen,"Observações","slate",[["Observações",c.observacoes]]]]:[];
 return <div className="page-stack pv-client-details">
  <button type="button" className="ghost-button pv-back" onClick={()=>navigate("/clientes")}><ArrowLeft size={18}/> Voltar para clientes</button>
  {query.isError?<div className="alert alert--error">{getApiErrorMessage(query.error)}</div>:query.isLoading?<div className="loading-state">Carregando informações do cliente...</div>:<>
  <section className="pv-detail-head pv-tutor-hero"><div className="pv-tutor-identity"><span className="pv-tutor-avatar">{String(c.nome||"?").slice(0,1).toUpperCase()}</span><div><h1>{c.nome}</h1><div className="pv-tutor-meta"><span className={`badge ${c.ativo?"badge--success":"badge--muted"}`}>{c.ativo?"Ativo":"Inativo"}</span><span><CalendarDays size={15}/> Desde {new Date(c.createdAt).toLocaleDateString("pt-BR")}</span><span><PawPrint size={15}/> {c.pets?.length||0} pet(s)</span><span><Globe size={15}/> {c.conta?.status==="ATIVA"?"Portal ativo":c.conta?"Conta do portal":"Sem conta no portal"}</span></div></div></div><button type="button" className="primary-button" disabled={!hasPermission("clientes.editar")} onClick={()=>setEditClientOpen(true)}><Edit3 size={18}/> Editar cliente</button></section>
  <div className="pv-detail-tabs pv-tutor-tabs" role="tablist" aria-label="Informações do cliente">{[["dados","Dados pessoais",UserRound],["financeiro","Histórico financeiro",ReceiptText],["agenda","Agendamentos",CalendarDays],["orcamentos","Orçamentos",FileText],["credito","Crédito do cliente",Wallet]].map(([key,label,Icon])=><button type="button" role="tab" aria-selected={tab===key} key={key} className={tab===key?"selected":""} onClick={()=>setTab(key)}><Icon size={17}/>{label}</button>)}</div>
  {tab==="dados"?<div className="pv-detail-columns"><div className="pv-profile-groups">{Object.keys(profileIssues).length>0&&<div className="pv-profile-alert" role="status"><AlertCircle size={20}/><div><strong>Cadastro precisa de revisão</strong><p>Complete ou corrija os dados de identificação e contato na edição do cliente.</p></div></div>}{profileGroups.map(([Icon,label,tone,fields])=><section key={label} className={`panel pv-detail-panel pv-profile-section pv-tone-${tone}`}><h2><span className="pv-metric-icon"><Icon size={20}/></span>{label}</h2><dl>{fields.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value||"Não informado"}</dd></div>)}</dl></section>)}</div>
   <section className="panel pv-detail-panel"><div className="pv-detail-pets-head"><h2><span className="pv-metric-icon"><PawPrint size={20}/></span> Pets do cliente</h2><button type="button" className="ghost-button" disabled={!hasPermission("pets.criar")} onClick={()=>setPetOpen(true)}><Plus size={17}/> Novo pet</button></div>{c.pets?.length?<div className="pv-detail-pets">{c.pets.map(p=><div key={p.id} className="pv-pet-card"><span className="pv-pet-avatar"><PawPrint size={23}/></span><strong>{p.nome}</strong><small>{p.especie?.nome||"Espécie não informada"} · {p.raca?.nome||"Sem raça informada"}</small><div className="pv-pet-card-actions">
{clinicalEnabled&&<button className="ghost-button" type="button" onClick={()=>navigate(`/clientes/${id}/pets/${p.id}/clinica`)}><Stethoscope size={16}/> Área clínica</button>}
{groomingEnabled&&<button className="ghost-button" type="button" onClick={()=>navigate(`/clientes/${id}/pets/${p.id}/banho-tosa`)}><Scissors size={16}/> Banho e tosa</button>}
<button className="ghost-button" type="button" disabled={!hasPermission("pets.editar")} onClick={()=>{setPetError("");setPetEdit({...p,cor:p.cor||"",microchip:p.microchip||"",observacoes:p.observacoes||"",alergias:p.alergias||"",doencasPreexistentes:p.doencasPreexistentes||"",dataNascimento:p.dataNascimento?.slice(0,10)||"",sexo:p.sexo||"NAO_INFORMADO",castrado:p.castrado===null?"":String(p.castrado)});}}><Edit3 size={16}/> Editar dados</button>
<button className="ghost-button pv-danger-action" type="button" disabled={!canDeletePet} onClick={()=>{setPetDelete(p);setPetDeleteStage(1);setPetDeleteText("");setPetDeleteError("");}}><Trash2 size={16}/> Excluir</button>
</div></div>)}</div>:<p className="pv-empty">Nenhum pet cadastrado para este tutor.</p>}</section></div>:<section className="panel pv-detail-panel pv-tutor-tab-panel"><h2>{({financeiro:"Histórico financeiro",agenda:"Agendamentos",orcamentos:"Orçamentos",credito:"Crédito do cliente"})[tab]}</h2>
   {related.isLoading?<p>Carregando registros...</p>:related.isError?<div className="alert alert--error">{getApiErrorMessage(related.error)}</div>:tab==="financeiro"&&!related.data?.permissoes?.financeiro?<p className="pv-empty">Seu perfil não tem acesso ao histórico financeiro.</p>:tab==="financeiro"?<ClientFinanceTab sales={related.data?.dados?.vendas||[]} pets={c.pets||[]}/>:tab==="agenda"?<ClientAppointmentsTab grooming={related.data?.dados?.agendamentos||[]} clinical={related.data?.dados?.consultas||[]} pets={c.pets||[]}/>:tab==="credito"&&!related.data?.permissoes?.financeiro?<p className="pv-empty">Acesso financeiro necessário.</p>:tab==="credito"?<ClientCreditTab clientId={id} companyId={selectedCompany?.id}/>:!related.data?.permissoes?.financeiro?<p className="pv-empty">Acesso financeiro necessário para os orçamentos.</p>:<ClientQuotesTab clientId={id} companyId={selectedCompany?.id} pets={c.pets||[]} canCreate={hasPermission("financeiro.gerenciar")} canPreview={hasPermission("pdv.acessar")}/>}
  </section>}
  </>}
  {editClientOpen&&c&&<ClientEditDrawer client={c} onClose={()=>setEditClientOpen(false)} onSaved={()=>setEditClientOpen(false)}/>}
  <Modal drawer open={Boolean(petEdit)} title="Editar dados do pet" subtitle={petEdit?.nome} onClose={()=>!editPetMutation.isPending&&setPetEdit(null)} footer={<><button className="ghost-button" onClick={()=>setPetEdit(null)}>Cancelar</button><button type="submit" form="pv-edit-pet" className="primary-button" disabled={editPetMutation.isPending}>Salvar pet</button></>}>
   <form id="pv-edit-pet" className="pv-pet-form" onSubmit={e=>{e.preventDefault();editPetMutation.mutate();}}>{petError&&<div className="alert alert--error">{petError}</div>}
   {["nome","cor","microchip","alergias","doencasPreexistentes","observacoes"].map(k=><label key={k}>{({nome:"Nome",cor:"Pelagem/cor",microchip:"Microchip",alergias:"Alergias",doencasPreexistentes:"Doenças preexistentes",observacoes:"Observações"})[k]}<input className="form-control" required={k==="nome"} value={petEdit?.[k]||""} onChange={e=>setPetEdit(p=>({...p,[k]:e.target.value}))}/></label>)}
   <label>Data de nascimento<input className="form-control" type="date" value={petEdit?.dataNascimento||""} onChange={e=>setPetEdit(p=>({...p,dataNascimento:e.target.value}))}/></label>
   <label>Sexo<StyledSelect className="form-control" value={petEdit?.sexo||"NAO_INFORMADO"} onChange={e=>setPetEdit(p=>({...p,sexo:e.target.value}))}><option value="NAO_INFORMADO">Não informado</option><option value="MACHO">Macho</option><option value="FEMEA">Fêmea</option></StyledSelect></label>
   <label>Esterilizado<StyledSelect className="form-control" value={petEdit?.castrado??""} onChange={e=>setPetEdit(p=>({...p,castrado:e.target.value}))}><option value="">Não informado</option><option value="true">Sim</option><option value="false">Não</option></StyledSelect></label></form>
  </Modal>
  <Modal open={Boolean(petDelete)} title={petDeleteStage===1?"Excluir pet?":"Confirmação final"} subtitle={petDelete?.nome} onClose={()=>!removePetMutation.isPending&&setPetDelete(null)} footer={<><button className="ghost-button" onClick={()=>setPetDelete(null)}>Cancelar</button>{petDeleteStage===1?<button className="primary-button" onClick={()=>setPetDeleteStage(2)}>Continuar</button>:<button className="primary-button pv-delete-submit" disabled={petDeleteText!==petDelete?.nome||removePetMutation.isPending} onClick={()=>removePetMutation.mutate()}>Confirmar exclusão</button>}</>}>
  {petDeleteStage===1?<p>A exclusão de um pet com histórico clínico, banho e tosa ou financeiro será bloqueada para preservar os registros.</p>:<div className="pv-pet-form"><p>Digite <strong>{petDelete?.nome}</strong> para confirmar.</p><input className="form-control" value={petDeleteText} onChange={e=>setPetDeleteText(e.target.value)}/>{petDeleteError&&<div className="alert alert--error">{petDeleteError}</div>}</div>}
  </Modal>
  <Modal drawer open={petOpen} title="Cadastrar novo pet" subtitle={c?.nome||"Tutor selecionado"} onClose={()=>!createPet.isPending&&setPetOpen(false)} footer={<><button className="ghost-button" onClick={()=>setPetOpen(false)}>Cancelar</button><button type="submit" form="pv-new-pet" className="primary-button" disabled={createPet.isPending}>{createPet.isPending?"Salvando...":"Cadastrar pet"}</button></>}>
   <form id="pv-new-pet" className="pv-pet-form" onSubmit={e=>{e.preventDefault();setPetError("");createPet.mutate();}}>{petError&&<div className="alert alert--error">{petError}</div>}
    <label>Nome do pet *<input className="form-control" required value={pet.nome} onChange={e=>setPet(x=>({...x,nome:e.target.value}))}/></label>
    <label>Espécie *<StyledSelect className="form-control" required value={pet.especieId} onChange={e=>setPet(x=>({...x,especieId:e.target.value,racaId:""}))}><option value="">Selecione</option>{(species.data||[]).map(s=><option key={s.id} value={s.id}>{s.nome}</option>)}</StyledSelect></label>
    <label>Raça<StyledSelect className="form-control" value={pet.racaId} onChange={e=>setPet(x=>({...x,racaId:e.target.value}))}><option value="">Não informada</option>{(breeds.data||[]).map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</StyledSelect></label>
    <label>Sexo<StyledSelect className="form-control" value={pet.sexo} onChange={e=>setPet(x=>({...x,sexo:e.target.value}))}><option value="NAO_INFORMADO">Não informado</option><option value="MACHO">Macho</option><option value="FEMEA">Fêmea</option></StyledSelect></label>
    <label>Data de nascimento<input className="form-control" type="date" value={pet.dataNascimento} onChange={e=>setPet(x=>({...x,dataNascimento:e.target.value}))}/></label>
    <label>Cor ou pelagem<input className="form-control" value={pet.cor} onChange={e=>setPet(x=>({...x,cor:e.target.value}))}/></label>
    <label>Observações<textarea className="form-control" rows={4} value={pet.observacoes} onChange={e=>setPet(x=>({...x,observacoes:e.target.value}))}/></label>
   </form>
  </Modal>
 </div>;
}


