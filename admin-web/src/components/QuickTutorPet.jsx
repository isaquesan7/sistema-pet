import { useState } from "react";
import { createPortal } from "react-dom";
import { UserPlus, PawPrint, Plus } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../context/AuthContext.jsx";
import PdvQuickRegistration from "./PdvQuickRegistration.jsx";
import StyledSelect from "./StyledSelect.jsx";
import "./quick-tutor-pet.css";

/** Exactly the existing PDV registration modals, with selection returning to the
 * parent form and a local overlay for newly created records beyond page 1. */
export default function QuickTutorPet({clients,clienteId,petId,onTutorChange,onPetChange,optionalPet=false,disabled=false,tutorLabel="Tutor"}){
 const {hasPermission,selectedCompany,selectedOrganization}=useAuth(),qc=useQueryClient();
 const [kind,setKind]=useState(null),[newClients,setNewClients]=useState([]),[newPets,setNewPets]=useState([]);
 const all=[...clients,...newClients.filter(c=>!clients.some(x=>x.id===c.id))];
 const tutor=all.find(c=>c.id===clienteId);
 const pets=[...(tutor?.pets||[]).filter(p=>p.ativo!==false),...newPets.filter(p=>p.clienteId===clienteId&&!tutor?.pets?.some(x=>x.id===p.id))];
 const created=saved=>{
  if(kind==="CLIENTE"){
   setNewClients(items=>[...items.filter(c=>c.id!==saved.id),{...saved,pets:saved.pets||[]}]);
   onTutorChange(saved.id);
  }else{
   setNewPets(items=>[...items.filter(p=>p.id!==saved.id),{...saved,clienteId:saved.clienteId||tutor.id}]);
   onPetChange(saved.id);
  }
  for(const key of ["grooming-clients","package-clients","pet-hub","pet-service-hub","grooming-checklists","clinic-clients"])void qc.invalidateQueries({queryKey:[key]});
 };
 const scope=`${selectedOrganization?.id}:${selectedCompany?.id}`;
 return <>
  <div className="form-field"><span className="form-field__label">{tutorLabel}</span><div className="pv-quick-select-row"><StyledSelect aria-label={tutorLabel} value={clienteId} disabled={disabled} onChange={e=>onTutorChange(e.target.value)}><option value="">Selecione</option>{all.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</StyledSelect>{hasPermission("clientes.criar")&&<button type="button" title="Cadastrar novo tutor" aria-label="Cadastrar novo tutor" className="pv-quick-select-button" disabled={disabled} onClick={()=>setKind("CLIENTE")}><UserPlus size={19}/></button>}</div></div>
  <div className="form-field"><span className="form-field__label">Pet</span><div className="pv-quick-select-row"><StyledSelect aria-label="Pet" value={petId} disabled={disabled||!clienteId} onChange={e=>onPetChange(e.target.value)}><option value="">{optionalPet?"Qualquer pet do cliente":"Selecione"}</option>{pets.map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}</StyledSelect>{hasPermission("pets.criar")&&<button type="button" title="Cadastrar novo pet" aria-label="Cadastrar novo pet" className="pv-quick-select-button" disabled={disabled||!tutor||!hasPermission("pets.visualizar")} onClick={()=>setKind("PET")}><PawPrint size={17}/><Plus size={12} className="pv-quick-plus"/></button>}</div>{optionalPet&&<small className="form-field__hint">Opcional</small>}</div>
  {kind&&createPortal(<PdvQuickRegistration key={scope+":"+kind} kind={kind} tutor={tutor} onClose={()=>setKind(null)} onCreated={created}/>,document.getElementById("root"))}
 </>;
}
