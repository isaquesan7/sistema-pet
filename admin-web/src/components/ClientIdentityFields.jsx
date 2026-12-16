import {useEffect,useRef,useState} from 'react';
import {IdCard,Phone,MapPin,NotebookPen,Search,LoaderCircle,CheckCircle2,AlertCircle} from 'lucide-react';
import FormField from './FormField.jsx';
import api from '../lib/api.js';
import {digits,phoneMask,documentMask,cepMask,registrationErrors,mergeCepAddress,validDocument} from '../lib/clientRegistrationRules.js';
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'});
export default function ClientIdentityFields({open,form,updateField,setForm,editingClient,pending,submitted}){
 const [touched,setTouched]=useState({}),[lookup,setLookup]=useState({status:'idle',message:''}),[retry,setRetry]=useState(0);
 const current=useRef(form);current.current=form;
 const changedCep=useRef(false);
 const cep=digits(form.cep),errors=registrationErrors(form),isCompany=digits(form.cpfCnpj).length===14;
 useEffect(()=>{if(!open){setTouched({});setLookup({status:'idle',message:''});changedCep.current=false;}},[open]);
 useEffect(()=>{
  if(!open)return;
  if(cep!==digits(editingClient?.cep))changedCep.current=true;
  if(cep.length!==8){setLookup({status:'idle',message:''});return;}
  // Existing address is kept until the CEP is edited or a lookup is explicitly requested.
  if(!retry&&!changedCep.current&&editingClient&&digits(editingClient.cep)===cep)return;
  const controller=new AbortController();let active=true;
  const initial={...current.current};setLookup({status:'loading',message:'Consultando CEP…'});
  const timer=setTimeout(async()=>{
   try{const {data}=await api.get(`/clientes/cep/${cep}`,{signal:controller.signal,timeout:6000});if(!active||digits(current.current.cep)!==cep)return;
    if(data?.dados?.cep!==cep)throw Error('CEP não confirmado.');
    setForm(prev=>mergeCepAddress(prev,initial,data.dados));setLookup({status:'success',message:'CEP localizado. Confira os dados e informe o número.'});
   }catch(error){if(!active||controller.signal.aborted)return;setLookup({status:'error',message:error.response?.data?.message||'Não foi possível consultar o CEP. Preencha manualmente ou tente novamente.'});}
  },350);
  return()=>{active=false;controller.abort();clearTimeout(timer);};
 },[cep,open,retry,editingClient,setForm]);
 const blur=k=>()=>setTouched(v=>({...v,[k]:true}));
 const error=k=>(submitted||touched[k])?errors[k]:undefined;
 const field=(k,label,props={},wide=false,hint)=> <FormField label={label} className={wide?'form-field--wide':''} error={error(k)} hint={hint}><input className="form-control" value={form[k]||''} onChange={e=>updateField(k,e.target.value)} onBlur={blur(k)} aria-invalid={Boolean(error(k))} disabled={pending} {...props}/></FormField>;
 const section=(Icon,title,subtitle,children,tone)=> <section className={`pv-registration-section pv-registration-section--${tone}`}><header><span className="pv-registration-icon"><Icon size={21}/></span><div><h3>{title}</h3><p>{subtitle}</p></div></header>{children}</section>;
 return <div className="pv-registration-stack">
  <p className="pv-required-note"><span>*</span> Campos obrigatórios</p>
  {section(IdCard,'Identificação','Dados do titular',<div className="form-grid form-grid--2">
   {field('nome','Nome completo *',{required:true,autoComplete:'name',minLength:2,maxLength:150,placeholder:'Nome e sobrenome'},true)}
   {field('cpfCnpj','CPF / CNPJ *',{required:true,inputMode:'numeric',maxLength:18,autoComplete:'off',placeholder:'000.000.000-00',value:documentMask(form.cpfCnpj),onChange:e=>updateField('cpfCnpj',digits(e.target.value).slice(0,14))},false,validDocument(form.cpfCnpj)?'Dígitos verificadores válidos; não confirma existência.':'CPF/CNPJ numérico.')}
   {field('dataNascimento',`Data de nascimento${isCompany?'':' *'}`,{type:'date',required:!isCompany,max:today(),min:'1900-01-01'})}
  </div>,'purple')}
  {section(Phone,'Contato','Canais para atendimento e comunicação',<div className="form-grid form-grid--2">
   {field('whatsapp','WhatsApp / celular *',{required:true,type:'tel',inputMode:'numeric',value:phoneMask(form.whatsapp),onChange:e=>updateField('whatsapp',digits(e.target.value).slice(0,11)),placeholder:'(00) 00000-0000',autoComplete:'tel'})}
   {field('telefone','Telefone adicional',{type:'tel',inputMode:'numeric',value:phoneMask(form.telefone),onChange:e=>updateField('telefone',digits(e.target.value).slice(0,11)),placeholder:'(00) 0000-0000'})}
   {field('email','E-mail *',{required:true,type:'email',autoComplete:'email',placeholder:'nome@exemplo.com'},true)}
  </div>,'teal')}
  {section(MapPin,'Endereço','Opcional. Digite o CEP para preencher o endereço.',<div className="form-grid form-grid--2">
   <div className="form-field form-field--wide"><span className="form-field__label">CEP</span><div className="pv-cep-row"><input aria-label="CEP" className="form-control" value={cepMask(form.cep)} inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" disabled={pending} onBlur={blur('cep')} onChange={e=>updateField('cep',digits(e.target.value).slice(0,8))}/><button type="button" className="secondary-button" disabled={pending||cep.length!==8||lookup.status==='loading'} onClick={()=>setRetry(n=>n+1)}>{lookup.status==='loading'?<LoaderCircle size={16} className="pv-cep-spin"/>:<Search size={16}/>} Buscar CEP</button></div>{error('cep')&&<small className="form-field__error">{error('cep')}</small>}{lookup.message&&<small role="status" className={`pv-cep-status pv-cep-status--${lookup.status}`}>{lookup.status==='success'?<CheckCircle2 size={15}/>:lookup.status==='error'?<AlertCircle size={15}/>:null}{lookup.message}</small>}</div>
   {field('logradouro','Logradouro',{autoComplete:'address-line1'},true)}{field('numero','Número',{placeholder:'Nº ou S/N'})}{field('complemento','Complemento',{autoComplete:'address-line2'})}{field('bairro','Bairro')}{field('cidade','Cidade',{autoComplete:'address-level2'})}{field('estado','UF',{maxLength:2,onChange:e=>updateField('estado',e.target.value.toUpperCase().replace(/[^A-Z]/g,'')),autoComplete:'address-level1'})}
  </div>,'blue')}
  {section(NotebookPen,'Observações','Informações adicionais',<FormField label="Observações"><textarea className="form-control form-control--textarea" rows={3} value={form.observacoes} disabled={pending} onChange={e=>updateField('observacoes',e.target.value)}/></FormField>,'slate')}
 </div>;
}
