import {useState} from "react";
import {useMutation,useQueryClient} from "@tanstack/react-query";
import {ClientRegistrationModal} from "./RegistrationModals.jsx";
import {clientFormFromRecord,clientRegistrationPayload,validateClientForm} from "../lib/registrationForms.js";
import api,{getApiErrorMessage} from "../lib/api.js";
export default function ClientEditDrawer({client,onClose,onSaved}){
 const qc=useQueryClient(),[form,setForm]=useState(()=>clientFormFromRecord(client)),[error,setError]=useState("");
 const mutation=useMutation({mutationFn:async()=>api.patch(`/clientes/${client.id}`,clientRegistrationPayload(form)),onSuccess:async()=>{await qc.invalidateQueries({queryKey:["client-detail",client.id]});await qc.invalidateQueries({queryKey:["clients"]});onSaved?.();},onError:e=>setError(getApiErrorMessage(e))});
 return <ClientRegistrationModal open editingClient={client} form={form} setForm={setForm} updateField={(k,v)=>setForm(f=>({...f,[k]:v}))} submit={e=>{e.preventDefault();if(mutation.isPending)return;const message=validateClientForm(form);setError(message);if(!message)mutation.mutate();}} formError={error} pending={mutation.isPending} closeModal={()=>{if(!mutation.isPending)onClose();}} formId="pv-edit-client-form"/>;
}
