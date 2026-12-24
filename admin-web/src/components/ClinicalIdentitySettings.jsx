import {useEffect,useState} from "react";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {Building2,Stethoscope,Save,UserRound,CheckCircle2,AlertCircle,RefreshCw} from "lucide-react";
import api,{getApiErrorMessage} from "../lib/api.js";
import {getSelectedCompanyId} from "../lib/storage.js";
import FormField from "./FormField.jsx";
import InlineNotice from "./InlineNotice.jsx";

const base="/consultorio/identificacao";
const scope=companyId=>{if(getSelectedCompanyId()!==companyId)throw Error("Confira o CNPJ selecionado.");};
const emptyCompany=e=>({registroCrmv:e?.registroCrmv||"",enderecoClinico:e?.enderecoClinico||"",telefoneClinico:e?.telefoneClinico||""});
function CompanyForm({empresa,save,busy}){
 const [form,setForm]=useState(()=>emptyCompany(empresa));
 useEffect(()=>setForm(emptyCompany(empresa)),[empresa.registroCrmv,empresa.enderecoClinico,empresa.telefoneClinico]);
 const update=(k,v)=>setForm(f=>({...f,[k]:v}));
 return <form className="form-stack" onSubmit={e=>{e.preventDefault();save(form);}}>
  <div className="form-grid form-grid--2">
   <FormField label="Registro CRMV do estabelecimento"><input className="form-control" value={form.registroCrmv} onChange={e=>update("registroCrmv",e.target.value)} maxLength={80} placeholder="Registro informado pelo estabelecimento" disabled={busy}/></FormField>
   <FormField label="Telefone da clínica (alternativo)"><input className="form-control" type="tel" maxLength={40} value={form.telefoneClinico} onChange={e=>update("telefoneClinico",e.target.value)} placeholder={empresa.telefoneCadastrado||"(00) 90000-0000"} disabled={busy}/></FormField>
   <FormField label="Endereço da clínica (alternativo)" className="form-field--span-2"><input className="form-control" maxLength={500} value={form.enderecoClinico} onChange={e=>update("enderecoClinico",e.target.value)} placeholder={empresa.enderecoCadastrado||"Logradouro, número, bairro, cidade, UF e CEP"} disabled={busy}/></FormField>
  </div>
  <FormField label="E-mail institucional do CNPJ"><input className="form-control" value={empresa.emailCadastrado||""} disabled placeholder="Cadastrar e-mail no cadastro da empresa"/></FormField>
  <p className="muted">Nas receitas, os contatos devem ser os canais profissionais da clínica. Se endereço ou telefone alternativos estiverem vazios, serão usados os dados do CNPJ. O e-mail institucional é obtido no cadastro da empresa. Não é usado o contato pessoal do veterinário. Esta configuração não altera os dados fiscais.</p>
  <div className="form-actions"><button type="submit" className="primary-button" disabled={busy}><Save size={16}/> Salvar dados do estabelecimento</button></div>
 </form>;
}
function ProfessionalRow({person,save,busy}){
 const [value,setValue]=useState(person.crmv||"");
 useEffect(()=>setValue(person.crmv||""),[person.crmv]);
 return <form className="panel form-stack" style={{padding:14}} onSubmit={e=>{e.preventDefault();save(person.id,value);}}>
  <div className="panel__heading"><div><h3><UserRound size={16}/> {person.nome}</h3><p>{person.email}</p></div><span className={"badge "+(person.crmv?"badge--success":"badge--muted")}>{person.crmv?<CheckCircle2 size={14}/>:<AlertCircle size={14}/>} {person.crmv?"Cadastrado":"Pendente"}</span></div>
  <div className="form-grid form-grid--2"><FormField label="CRMV do profissional"><input aria-label={"CRMV de "+person.nome} className="form-control" value={value} onChange={e=>setValue(e.target.value.toUpperCase())} placeholder="CRMV-BA 12345" maxLength={40} disabled={busy}/></FormField><div className="form-actions" style={{alignSelf:"end"}}><button type="submit" className="secondary-button" disabled={busy||value.trim()===(person.crmv||"")}><Save size={16}/> Salvar CRMV</button></div></div>
 </form>;
}
export default function ClinicalIdentitySettings({companyId,organizationId}){
 const qc=useQueryClient(),key=["clinical-identity-settings",organizationId,companyId];
 const [error,setError]=useState(""),[success,setSuccess]=useState("");
 const query=useQuery({queryKey:key,queryFn:async()=>{scope(companyId);return(await api.get(base+"/configuracao")).data.dados;},retry:false,refetchOnWindowFocus:false});
 const mutation=useMutation({mutationFn:async({path,body})=>{scope(companyId);return(await api.patch(base+path,body)).data.dados;},onSuccess:result=>{qc.setQueryData(key,result);qc.invalidateQueries({queryKey:["clinical-issuance-context",organizationId,companyId]});setSuccess("Identificação clínica salva.");setError("");},onError:e=>{setError(getApiErrorMessage(e));setSuccess("");}});
 const save=(path,body)=>{setError("");setSuccess("");mutation.mutate({path,body});};
 if(query.isLoading)return <section className="panel settings-section">Carregando identificação clínica...</section>;
 if(query.isError)return <section className="panel settings-section"><InlineNotice tone="error">{getApiErrorMessage(query.error)}</InlineNotice><button type="button" className="secondary-button" onClick={()=>query.refetch()}><RefreshCw size={16}/> Atualizar</button></section>;
 const data=query.data;if(!data)return null;
 return <div className="page-stack">
  <section className="panel settings-section"><div className="panel__heading"><div><h2><Building2 size={20}/> Dados do estabelecimento</h2><p>{data.empresa.nome} · CNPJ {data.empresa.cnpj}</p></div></div>
   <InlineNotice tone="info">Cadastre os dados usados automaticamente nas receitas e documentos clínicos deste CNPJ. As emissões anteriores permanecem inalteradas.</InlineNotice>
   {error&&<InlineNotice tone="error">{error}</InlineNotice>}{success&&<InlineNotice tone="success">{success}</InlineNotice>}
   <CompanyForm empresa={data.empresa} save={body=>save("/configuracao",body)} busy={mutation.isPending}/>
  </section>
  <section className="panel settings-section"><div className="panel__heading"><div><h2><Stethoscope size={20}/> CRMV dos profissionais</h2><p>Vincule o registro correto a cada conta autorizada a emitir documentos clínicos neste CNPJ. O preenchimento não verifica a situação cadastral no Conselho.</p></div></div>
   {!data.profissionais.length?<InlineNotice tone="info">Não há contas ativas com permissão de emissão clínica neste CNPJ.</InlineNotice>:<div className="form-stack">{data.profissionais.map(person=><ProfessionalRow key={person.id} person={person} save={(id,crmv)=>{if(crmv.trim()&&!/^CRMV-[A-Z]{2}\s+\d{1,12}(?:[-/][A-Z0-9]+)?$/.test(crmv.trim())){setError("Informe o CRMV no formato CRMV-UF 12345.");setSuccess("");return;}save("/profissionais/"+encodeURIComponent(id),{crmv});}} busy={mutation.isPending}/>)}</div>}
  </section>
 </div>;
}
