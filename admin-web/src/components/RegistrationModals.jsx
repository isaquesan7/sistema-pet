import {PawPrint,UserRound,UserPlus,Scale,NotebookPen} from "lucide-react";
import TutorSearchSelect from "./TutorSearchSelect.jsx";
import "../clients.css";
import "../pets-redesign.css";
import "./quick-tutor-pet.css";
import StyledSelect from "./StyledSelect.jsx";
import Modal from "./Modal.jsx";
import FormField from "./FormField.jsx";
import InlineNotice from "./InlineNotice.jsx";
import ClientIdentityFields from "./ClientIdentityFields.jsx";
import { useState,useEffect } from "react";
import { registrationErrors } from "../lib/clientRegistrationRules.js";
export function ClientRegistrationModal({open,editingClient,form,updateField,setForm,submit,formError,pending,closeModal,formId="client-form"}){
 const [submitted,setSubmitted]=useState(false);
 useEffect(()=>{if(!open)setSubmitted(false);},[open]);
 const handleSubmit=e=>{e.preventDefault();e.stopPropagation();setSubmitted(true);if(Object.keys(registrationErrors(form)).length||pending)return;submit(e);};
 return <Modal open={open} title={editingClient?"Editar cliente":"Novo cliente"} subtitle={editingClient?"Atualize os dados do tutor preservando o histórico.":"Cadastre o tutor para iniciar o atendimento."} onClose={closeModal} size="lg" drawer footer={<><button type="button" className="ghost-button" onClick={closeModal} disabled={pending}>Cancelar</button><button type="submit" form={formId} className="primary-button" disabled={pending}>{pending?"Salvando...":editingClient?"Salvar alterações":"Cadastrar cliente"}</button></>}>
  <form id={formId} className="form-stack pv-registration-form" noValidate onSubmit={handleSubmit}>
    <InlineNotice tone="error">{formError}</InlineNotice>
    {submitted&&Object.keys(registrationErrors(form)).length>0&&<InlineNotice tone="error">Confira os campos destacados antes de salvar.</InlineNotice>}
    <ClientIdentityFields key={editingClient?.id||"new"} open={open} editingClient={editingClient} form={form} updateField={updateField} setForm={setForm} pending={pending} submitted={submitted}/>
  </form>
 </Modal>;
}
function PetSection({icon:Icon,tone,title,description,children}){
 return <section className={`pv-registration-section pv-registration-section--${tone}`}><header><span className="pv-registration-icon"><Icon size={20}/></span><div><h3>{title}</h3><p>{description}</p></div></header>{children}</section>;
}
export function PetRegistrationModal({open,editingPet,form,updateField,submit,formError,pending,closeModal,setForm,clients=[],species,breeds,lockedTutor=false,formId="pet-form",selectedTutor,onTutorSelect,onCreateTutor}){
 const locked=Boolean(editingPet)||lockedTutor;
 return <Modal open={open} title={editingPet?"Editar pet":"Novo pet"} subtitle={editingPet?"Atualize os dados do animal sem perder seu histórico.":"Vincule o animal ao tutor e complete o cadastro."} onClose={closeModal} size="lg" drawer icon={PawPrint}
 footer={<><button type="button" className="ghost-button" onClick={closeModal} disabled={pending}>Cancelar</button><button type="submit" form={formId} className="primary-button" disabled={pending}>{pending?"Salvando...":editingPet?"Salvar alterações":"Cadastrar pet"}</button></>}>
 <form id={formId} className="form-stack pv-registration-form pv-pet-registration" onSubmit={submit}>
  <InlineNotice tone="error">{formError}</InlineNotice>
  <p className="pv-required-note"><span>*</span> Campos obrigatórios</p>
  <PetSection icon={UserRound} tone="purple" title="Tutor" description="Responsável pelo animal.">
   <div className="form-field"><span className="form-field__label">Tutor *</span>
    {locked?<StyledSelect className="form-control" aria-label="Tutor" value={form.clienteId} disabled={Boolean(editingPet)||lockedTutor}><option value="">Tutor vinculado</option>{clients.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</StyledSelect>:
     <div className="pv-quick-select-row pv-pet-tutor-row">{onTutorSelect?<TutorSearchSelect selected={selectedTutor} onSelect={onTutorSelect} disabled={pending}/>:<StyledSelect className="form-control" aria-label="Tutor" value={form.clienteId} onChange={e=>updateField("clienteId",e.target.value)} required><option value="">Selecione o tutor</option>{clients.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</StyledSelect>}
      {onCreateTutor&&<button type="button" title="Cadastrar novo tutor" aria-label="Cadastrar novo tutor" className="pv-quick-select-button" disabled={pending} onClick={onCreateTutor}><UserPlus size={19}/></button>}
     </div>}
   </div>
  </PetSection>
  <PetSection icon={PawPrint} tone="teal" title="Identificação" description="Dados principais do animal.">
   <div className="form-grid form-grid--2">
    <FormField label="Nome *" className="form-field--wide"><input className="form-control" value={form.nome} onChange={e=>updateField("nome",e.target.value)} required/></FormField>
    <FormField label="Espécie *"><StyledSelect aria-label="Espécie" className="form-control" value={form.especieId} onChange={e=>setForm(current=>({...current,especieId:e.target.value,racaId:""}))} required><option value="">Selecione</option>{species.map(item=><option key={item.id} value={item.id}>{item.nome}</option>)}</StyledSelect></FormField>
    <FormField label="Raça"><StyledSelect className="form-control" value={form.racaId} onChange={e=>updateField("racaId",e.target.value)} disabled={!form.especieId}><option value="">Não informada / SRD</option>{form.racaId&&!breeds.some(b=>b.id===form.racaId)&&<option value={form.racaId}>{editingPet?.raca?.nome||"Raça cadastrada"}</option>}{breeds.map(item=><option key={item.id} value={item.id}>{item.nome}</option>)}</StyledSelect></FormField>
    <FormField label="Sexo"><StyledSelect className="form-control" value={form.sexo} onChange={e=>updateField("sexo",e.target.value)}><option value="NAO_INFORMADO">Não informado</option><option value="MACHO">Macho</option><option value="FEMEA">Fêmea</option></StyledSelect></FormField>
    <FormField label="Nascimento"><input className="form-control" type="date" value={form.dataNascimento} onChange={e=>updateField("dataNascimento",e.target.value)}/></FormField>
    <FormField label="Castrado"><StyledSelect className="form-control" value={form.castrado} onChange={e=>updateField("castrado",e.target.value)}><option value="">Não informado</option><option value="true">Sim</option><option value="false">Não</option></StyledSelect></FormField>
    <FormField label="Cor"><input className="form-control" value={form.cor} onChange={e=>updateField("cor",e.target.value)}/></FormField>
   </div>
  </PetSection>
  <PetSection icon={Scale} tone="blue" title="Informações complementares" description="Peso e identificação eletrônica, se disponíveis.">
   <div className="form-grid form-grid--2">
    <FormField label={editingPet?"Novo peso (kg)":"Peso inicial (kg)"} hint={editingPet?"Cria um registro no histórico.":"Opcional."}><input className="form-control" type="number" min="0.01" step="0.01" value={form.peso} onChange={e=>updateField("peso",e.target.value)}/></FormField>
    <FormField label="Microchip"><input className="form-control" value={form.microchip} onChange={e=>updateField("microchip",e.target.value)}/></FormField>
   </div>
  </PetSection>
  <PetSection icon={NotebookPen} tone="slate" title="Observações" description="Informações gerais do cadastro.">
   <textarea aria-label="Observações" className="form-control form-control--textarea" rows={3} value={form.observacoes} onChange={e=>updateField("observacoes",e.target.value)}/>
  </PetSection>
 </form>
 </Modal>;
}
