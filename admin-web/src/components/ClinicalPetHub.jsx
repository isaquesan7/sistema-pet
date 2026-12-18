import {useDeferredValue,useRef,useState} from "react";
import {useNavigate} from "react-router-dom";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {Activity,AlertTriangle,ArrowUpRight,CalendarDays,ChevronLeft,ChevronRight,ClipboardList,FileText,FlaskConical,History,HeartPulse,IdCard,NotebookPen,PawPrint,Pill,Plus,Scale,Scissors,Search,ShieldCheck,Stethoscope,Syringe,UserRound} from "lucide-react";
import {useAuth} from "../context/AuthContext.jsx";
import api,{getApiErrorMessage} from "../lib/api.js";
import {getSelectedCompanyId} from "../lib/storage.js";
import Modal from "./Modal.jsx";
import FormField from "./FormField.jsx";
import StyledSelect from "./StyledSelect.jsx";
import "../clinical-pet-hub.css";

const statusLabels={AGUARDANDO:"Aguardando",EM_ATENDIMENTO:"Em atendimento",FINALIZADO:"Finalizado",CANCELADO:"Cancelado"};
const statusStyles={AGUARDANDO:"badge--warning",EM_ATENDIMENTO:"badge--success",FINALIZADO:"badge--muted",CANCELADO:"badge--danger"};
const sexLabels={MACHO:"Macho",FEMEA:"Fêmea",NAO_INFORMADO:"Não informado"};
const actions=[
 {key:"historico",label:"Histórico",description:"Atendimentos anteriores",icon:History,tone:"purple"},
 {key:"novo",label:"Atendimento clínico",description:"Abrir nova ficha",icon:Stethoscope,tone:"purple"},
 {key:"vacinas",label:"Vacinas",description:"Aplicações e doses",icon:Syringe,tone:"teal",tab:"vacinas"},
 {key:"vermifugos",label:"Vermífugos",description:"Controle de aplicações",icon:ShieldCheck,tone:"teal",tab:"vermifugos"},
 {key:"exames",label:"Exames",description:"Solicitações e resultados",icon:FlaskConical,tone:"blue",tab:"exames"},
 {key:"prescricoes",label:"Receitas",description:"Prescrições e emissões",icon:Pill,tone:"purple",tab:"prescricoes"},
 {key:"peso",label:"Peso",description:"Histórico e pesagem",icon:Scale,tone:"green"},
 {key:"documentos",label:"Documentos",description:"Emissões do paciente",icon:FileText,tone:"blue",tab:"documentos"},
 {key:"diagnostico",label:"Diagnósticos",description:"Consultar prontuários",icon:Activity,tone:"amber",tab:"prontuario"},
 {key:"procedimentos",label:"Procedimentos",description:"Serviços clínicos",icon:HeartPulse,tone:"rose",tab:"procedimentos"},
 {key:"observacoes",label:"Observações",description:"Notas do cadastro",icon:NotebookPen,tone:"amber"},
 {key:"grooming",label:"Banho e tosa",description:"Histórico de serviços",icon:Scissors,tone:"blue"},
];
function dateLabel(value,withTime=false){
 if(!value)return "Não informado";
 const d=new Date(value);if(Number.isNaN(d.getTime()))return "Não informado";
 return withTime?d.toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"}):d.toLocaleDateString("pt-BR",{timeZone:"UTC"});
}
const kg=value=>value==null?"Não informado":Number(value).toLocaleString("pt-BR",{maximumFractionDigits:3})+" kg";
function useHistory(petId,page,search,allowed=true){
 const {selectedOrganization,selectedCompany}=useAuth();
 return useQuery({queryKey:["pet-service-hub",selectedOrganization?.id,selectedCompany?.id,petId,"clinica",page,search],enabled:allowed,
  queryFn:async()=> (await api.get(`/consultorio/pets/${petId}/historico`,{params:{pagina:page,busca:search||undefined}})).data});
}
function IconTile({icon:Icon,tone="purple"}){return <span className={`pv-ph-icon pv-ph-icon--${tone}`}><Icon size={21} strokeWidth={1.85}/></span>;}
function PanelHeading({icon,title,subtitle,extra,tone}){return <header className="pv-ph-panel-head"><IconTile icon={icon} tone={tone}/><div><h2>{title}</h2>{subtitle&&<p>{subtitle}</p>}</div>{extra}</header>;}
function Empty({icon:Icon=History,title,description}){return <div className="pv-ph-empty"><IconTile icon={Icon}/><strong>{title}</strong>{description&&<p>{description}</p>}</div>;}
function HistoryRows({query,petId,page,onPage,onOpen,diagnosis=false}){
 const rows=(query.data?.dados||[]).filter(row=>row.petId===petId);
 const total=query.data?.total||0,limit=query.data?.limite||15,last=Math.max(1,Math.ceil(total/limit));
 return <>
  {query.isLoading?<p className="pv-ph-loading" role="status">Carregando histórico...</p>:query.isError?<div className="pv-ph-error" role="alert">{getApiErrorMessage(query.error)} <button className="secondary-button" type="button" onClick={()=>query.refetch()}>Tentar novamente</button></div>:!rows.length?<Empty title="Nenhum atendimento encontrado" description="Os atendimentos deste pet aparecerão aqui."/>:
   <div className="pv-ph-timeline">{rows.map(row=><button type="button" className="pv-ph-visit" key={row.id} onClick={()=>onOpen(row.id)}>
    <IconTile icon={Stethoscope} tone={row.status==="EM_ATENDIMENTO"?"teal":"purple"}/><div className="pv-ph-visit-body"><div className="pv-ph-visit-meta"><strong>{dateLabel(row.agendadoPara||row.createdAt,true)}</strong><span className={`badge ${statusStyles[row.status]||"badge--muted"}`}>{statusLabels[row.status]||"Atendimento"}</span></div><small>{row.veterinario?.nome||"Veterinário não definido"}</small><p>{diagnosis?(row.diagnostico||"Consulte o prontuário para ver o registro clínico."):(row.queixaPrincipal||row.diagnostico||"Consultar ficha clínica")}</p>
    <div className="pv-ph-counts">{[["prescricoes","receita(s)"],["vacinas","vacina(s)"],["exames","exame(s)"],["procedimentos","procedimento(s)"]].filter(([key])=>row._count?.[key]>0).map(([key,label])=><span key={key}>{row._count[key]} {label}</span>)}</div></div><ChevronRight size={17} className="pv-ph-visit-arrow"/></button>)}</div>}
  {query.data&&last>1&&<footer className="pv-ph-pagination"><span>Página {page} de {last} · {total} atendimentos</span><div><button type="button" className="icon-button" aria-label="Página anterior" disabled={page<=1} onClick={()=>onPage(page-1)}><ChevronLeft size={17}/></button><button type="button" className="icon-button" aria-label="Próxima página" disabled={page>=last} onClick={()=>onPage(page+1)}><ChevronRight size={17}/></button></div></footer>}
 </>;
}
function VisitPicker({action,pet,onClose,onOpen,onCreate,canCreate}){
 const [page,setPage]=useState(1),[search,setSearch]=useState("");
 const result=useHistory(pet.id,page,useDeferredValue(search.trim()));
 return <Modal open title={action.label+" — "+pet.nome} subtitle="Selecione o atendimento para acessar esta seção da ficha clínica." icon={action.icon} size="lg" onClose={onClose} footer={<><button type="button" className="secondary-button" onClick={onClose}>Fechar</button>{canCreate&&<button type="button" className="primary-button" onClick={onCreate}><Plus size={17}/> Novo atendimento</button>}</>}>
  <div className="pv-ph-modal"><label className="pv-ph-search"><Search size={17}/><input aria-label="Buscar atendimento" placeholder="Buscar queixa, diagnóstico ou veterinário" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label><HistoryRows query={result} petId={pet.id} page={page} onPage={setPage} onOpen={id=>onOpen(id,action.tab)} diagnosis={action.key==="diagnostico"}/></div>
 </Modal>;
}
function PetRecordModal({kind,pet,canEdit,scope,onClose}){
 const qc=useQueryClient(),isWeight=kind==="peso";
 const [value,setValue]=useState(isWeight?"":pet.observacoes||""),[note,setNote]=useState(""),[error,setError]=useState("");
 const lock=useRef(false);
 const weight=Number(value.replace(",","."));
 const valid=isWeight?value.trim()!==""&&Number.isFinite(weight)&&weight>0:value.trim()!==(pet.observacoes||"").trim();
 const mutation=useMutation({retry:false,mutationFn:async()=>{
  if(!canEdit||getSelectedCompanyId()!==scope.companyId||!valid)throw Error("Confira os dados e a empresa selecionada.");
  return isWeight?api.post(`/pets/${pet.id}/pesos`,{peso:weight,observacao:note.trim()||undefined}):api.patch(`/pets/${pet.id}`,{observacoes:value.trim()||null});
 },onSuccess:async()=>{await Promise.all(["pet-hub","pets","client-detail","clinic-detail","clinic-history-detail"].map(key=>qc.invalidateQueries({queryKey:[key]})));onClose();},onError:e=>setError(getApiErrorMessage(e)),onSettled:()=>{lock.current=false;}});
 const save=()=>{if(lock.current||!valid)return;lock.current=true;setError("");mutation.mutate();};
 const close=()=>{if(!lock.current)onClose();};
 return <Modal open title={(isWeight?"Peso":"Observações")+" — "+pet.nome} subtitle={isWeight?"Acompanhe a evolução do peso e registre uma nova pesagem.":"Notas gerais do cadastro do paciente, separadas do prontuário."} icon={isWeight?Scale:NotebookPen} size="md" onClose={close}
  footer={<><button type="button" className="secondary-button" disabled={mutation.isPending} onClick={close}>{canEdit?"Cancelar":"Fechar"}</button>{canEdit&&<button type="button" className="primary-button" disabled={!valid||mutation.isPending} onClick={save}>{mutation.isPending?"Salvando...":isWeight?"Registrar peso":"Salvar observações"}</button>}</>}>
  <div className="pv-ph-modal">{error&&<div className="pv-ph-error" role="alert">{error}</div>}
  {isWeight?<>{canEdit&&<div className="pv-ph-form"><FormField label="Peso atual (kg)"><input className="form-control" inputMode="decimal" placeholder="Ex.: 12,5" value={value} disabled={mutation.isPending} onChange={e=>setValue(e.target.value)}/></FormField><FormField label="Observação (opcional)"><input className="form-control" value={note} disabled={mutation.isPending} onChange={e=>setNote(e.target.value)}/></FormField></div>}<h3 className="pv-ph-subhead">Histórico de peso</h3>{pet.pesos?.length?<div className="pv-ph-weight-list">{pet.pesos.map((item,index)=><div key={item.id||index}><IconTile icon={Scale} tone="green"/><div><strong>{kg(item.peso)}</strong><small>{dateLabel(item.data,true)}{item.observacao?" · "+item.observacao:""}</small></div></div>)}</div>:<Empty icon={Scale} title="Nenhuma pesagem registrada"/>}</>:<FormField label="Observações"><textarea className="form-control" rows={6} readOnly={!canEdit} disabled={mutation.isPending} value={value} onChange={e=>setValue(e.target.value)} placeholder="Nenhuma observação informada"/></FormField>}
  </div>
 </Modal>;
}
export default function ClinicalPetHub({pet}){
 const navigate=useNavigate(),{selectedCompany,selectedOrganization,user,hasPermission,selectCompany}=useAuth();
 const companyId=selectedCompany?.id,orgId=selectedOrganization?.id;
 const [page,setPage]=useState(1),[search,setSearch]=useState(""),[selected,setSelected]=useState(null),[groomCompany,setGroomCompany]=useState("");
 const timeline=useRef(null),history=useHistory(pet.id,page,useDeferredValue(search.trim()));
 const canCreate=pet.ativo!==false&&pet.cliente?.ativo!==false&&hasPermission("consultorio.prontuario");
 const canEdit=pet.ativo!==false&&hasPermission("pets.editar");
 const groomingCompanies=selectedOrganization?.modulos?.includes("BANHO_TOSA")?(user?.empresas||[]).filter(c=>c.organizacaoId===orgId&&c.tipo!=="LOJA_CONSULTORIO"&&c.permissoes?.includes("banho_tosa.acessar")&&c.permissoes?.includes("pets.visualizar")):[];
 const available=actions.filter(action=>action.key!=="grooming"||groomingCompanies.length);
 const close=()=>setSelected(null);
 const openVisit=(id,tab="prontuario")=>navigate(`/consultorio/atendimentos/${id}/${tab}`);
 const openCreate=()=>navigate("/consultorio",{state:{clinicalPet:{petId:pet.id,clienteId:pet.clienteId,orgId,companyId}}});
 const groomingPath=`/clientes/${pet.clienteId}/pets/${pet.id}/banho-tosa`;
 function choose(action){
  if(action.key==="historico"){timeline.current?.scrollIntoView({block:"start",behavior:"smooth"});timeline.current?.focus({preventScroll:true});return;}
  if(action.key==="novo"){if(canCreate)openCreate();return;}
  if(action.key==="grooming"){
   if(groomingCompanies.some(c=>c.id===companyId)){navigate(groomingPath);return;}
   setGroomCompany(groomingCompanies[0]?.id||"");
  }
  setSelected(action);
 }
 const identity=[[UserRound,"Tutor",pet.cliente?.nome],[CalendarDays,"Nascimento",dateLabel(pet.dataNascimento)],[Scale,"Peso recente",kg(pet.pesos?.[0]?.peso)],[IdCard,"Microchip",pet.microchip],[PawPrint,"Sexo",sexLabels[pet.sexo]||"Não informado"]];
 return <div className="pv-ph">
  <header className="pv-ph-hero"><div className="pv-ph-title"><span className="pv-ph-avatar"><PawPrint size={32}/></span><div><span className="page-kicker">Área clínica do pet</span><div className="pv-ph-title-line"><h1>{pet.nome}</h1>{pet.ativo===false&&<span className="badge badge--muted">Inativo</span>}</div><p>{[pet.especie?.nome,pet.raca?.nome,pet.cor].filter(Boolean).join(" · ")||"Espécie não informada"}</p></div></div><button type="button" className="primary-button" disabled={!canCreate} onClick={openCreate}><Plus size={18}/> Novo atendimento</button></header>
  <section className="panel pv-ph-identity" aria-label="Informações do pet">{identity.map(([Icon,label,val])=><div key={label}><IconTile icon={Icon} tone={label==="Peso recente"?"green":"purple"}/><div><small>{label}</small><strong>{val||"Não informado"}</strong></div></div>)}</section>
  <section className="panel pv-ph-notes"><div className={pet.alergias?"pv-ph-allergy":""}><IconTile icon={AlertTriangle} tone={pet.alergias?"amber":"slate"}/><div><h3>Alergias</h3><p>{pet.alergias||"Não informadas"}</p></div></div><div><IconTile icon={HeartPulse} tone="rose"/><div><h3>Doenças preexistentes</h3><p>{pet.doencasPreexistentes||"Não informadas"}</p></div></div><div><IconTile icon={NotebookPen} tone="blue"/><div><h3>Observações</h3><p>{pet.observacoes||"Nenhuma observação informada"}</p></div><button type="button" className="icon-button" title="Consultar observações" aria-label="Consultar observações" onClick={()=>choose(actions.find(a=>a.key==="observacoes"))}><ArrowUpRight size={17}/></button></div></section>
  <div className="pv-ph-content">
   <section ref={timeline} tabIndex={-1} className="panel pv-ph-history"><PanelHeading icon={History} title="Histórico clínico" subtitle="Atendimentos neste CNPJ" extra={history.data&&<span className="pv-ph-total">{history.data.total} registro(s)</span>}/><label className="pv-ph-search"><Search size={17}/><input aria-label="Buscar histórico clínico" placeholder="Buscar no histórico..." value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label><HistoryRows query={history} petId={pet.id} page={page} onPage={setPage} onOpen={openVisit}/></section>
   <section className="panel pv-ph-actions"><PanelHeading icon={ClipboardList} title="Atalhos clínicos" subtitle={"Acesse as informações e ações de "+pet.nome}/><div className="pv-ph-action-grid">{available.map(action=><button key={action.key} className="pv-ph-action" type="button" disabled={action.key==="novo"&&!canCreate} onClick={()=>choose(action)}><IconTile icon={action.icon} tone={action.tone}/><strong>{action.label}</strong><small>{action.description}</small><ArrowUpRight size={14} className="pv-ph-action-arrow"/></button>)}</div></section>
  </div>
  {selected?.tab&&<VisitPicker key={selected.key} action={selected} pet={pet} onClose={close} onOpen={openVisit} onCreate={openCreate} canCreate={canCreate}/>}
  {["peso","observacoes"].includes(selected?.key)&&<PetRecordModal key={selected.key} kind={selected.key} pet={pet} canEdit={canEdit} scope={{companyId,orgId}} onClose={close}/>}
  {selected?.key==="grooming"&&<Modal open title="Banho e tosa" subtitle="Escolha o CNPJ para consultar os serviços deste pet." icon={Scissors} onClose={close} footer={<><button type="button" className="secondary-button" onClick={close}>Cancelar</button><button type="button" className="primary-button" disabled={!groomingCompanies.some(c=>c.id===groomCompany)} onClick={()=>{if(!groomingCompanies.some(c=>c.id===groomCompany))return;selectCompany(groomCompany);navigate(groomingPath);}}>Trocar CNPJ e abrir</button></>}><FormField label="Empresa"><StyledSelect value={groomCompany} onChange={e=>setGroomCompany(e.target.value)}>{groomingCompanies.map(c=><option value={c.id} key={c.id}>{c.nomeFantasia||c.razaoSocial||c.id}</option>)}</StyledSelect></FormField></Modal>}
 </div>;
}
