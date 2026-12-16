import {useEffect,useRef,useState} from "react";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {ClientRegistrationModal,PetRegistrationModal} from "./RegistrationModals.jsx";
import {emptyClientForm,emptyPetForm,clientRegistrationPayload,petRegistrationPayload,validateClientForm} from "../lib/registrationForms.js";
import {useAuth} from "../context/AuthContext.jsx";
import {getSelectedCompanyId} from "../lib/storage.js";
import api,{getApiErrorMessage} from "../lib/api.js";
import "../clients.css";
export default function PdvQuickRegistration({kind,tutor,onClose,onCreated}){
 const {selectedOrganization,selectedCompany,hasPermission}=useAuth(),qc=useQueryClient();
 const companyId=selectedCompany?.id,orgId=selectedOrganization?.id,isPet=kind==="PET";
 const [form,setForm]=useState(()=>isPet?{...emptyPetForm,clienteId:tutor?.id||""}:{...emptyClientForm});
 const [error,setError]=useState("");
 const lock=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const speciesQuery=useQuery({queryKey:["pdv-registration-species",orgId,companyId],enabled:isPet&&hasPermission("pets.visualizar"),queryFn:async()=>(await api.get("/pets/catalogos/especies")).data.dados||[],retry:false});
 const breedsQuery=useQuery({queryKey:["pdv-registration-breeds",orgId,companyId,form.especieId],enabled:isPet&&Boolean(form.especieId)&&hasPermission("pets.visualizar"),queryFn:async()=>(await api.get("/pets/catalogos/racas",{params:{especieId:form.especieId}})).data.dados||[],retry:false});
 const mutation=useMutation({retry:false,mutationFn:async()=>{
  if(!companyId||getSelectedCompanyId()!==companyId||!hasPermission(isPet?"pets.criar":"clientes.criar"))throw Error("Cadastro indisponível para o CNPJ atual.");
  if(isPet&&(!tutor?.id||form.clienteId!==tutor.id||!form.especieId||!form.nome.trim()))throw Error("Preencha tutor, espécie e nome do pet.");
  if(!isPet&&validateClientForm(form))throw Error(validateClientForm(form));
  const data=(await api.post(isPet?"/pets":"/clientes",isPet?petRegistrationPayload(form):clientRegistrationPayload(form))).data;
  const saved=isPet?data.pet:data.cliente;
  if(!saved?.id||isPet&&(saved.clienteId||saved.cliente?.id)!==tutor.id)throw Error("Cadastro não confirmado. Consulte os cadastros antes de repetir.");
  return saved;
 },onSuccess:saved=>{
  for(const key of ["clients","pets","pdv-clients","pdv-command-detail","client-detail"])void qc.invalidateQueries({queryKey:[key]});
  if(mounted.current&&getSelectedCompanyId()===companyId){onCreated(saved);onClose();}
 },onError:e=>{if(mounted.current)setError(getApiErrorMessage(e));},onSettled:()=>{lock.current=false;}});
 const close=()=>{if(!lock.current&&!mutation.isPending)onClose();};
 const updateField=(name,value)=>setForm(current=>({...current,[name]:value}));
 const submit=e=>{e.preventDefault();e.stopPropagation();if(lock.current||mutation.isPending)return;setError("");lock.current=true;mutation.mutate();};
 const common={open:true,form,setForm,updateField,submit,formError:error||(speciesQuery.isError?"Não foi possível consultar as espécies.":breedsQuery.isError?"Não foi possível consultar as raças.":""),pending:mutation.isPending,closeModal:close};
 return isPet?<PetRegistrationModal {...common} formId="pdv-quick-pet-form" setForm={setForm} clients={tutor?[tutor]:[]} species={speciesQuery.data||[]} breeds={breedsQuery.data||[]} lockedTutor/>:<ClientRegistrationModal {...common} formId="pdv-quick-client-form"/>;
}


