import {useRef,useState} from "react";
import {useMutation,useQueryClient} from "@tanstack/react-query";
import {Banknote,IdCard,Tag,Truck,WalletCards,MapPin} from "lucide-react";
import {useAuth} from "../context/AuthContext.jsx";
import {getSelectedCompanyId} from "../lib/storage.js";
import api,{getApiErrorMessage} from "../lib/api.js";
import FormField from "./FormField.jsx";
import Modal from "./Modal.jsx";
import StyledSelect from "./StyledSelect.jsx";
import InlineNotice from "./InlineNotice.jsx";

export const categoryLabels={RECEITA:"Receita",DESPESA:"Despesa",AMBOS:"Receita e despesa"};
export const accountLabels={DINHEIRO:"Dinheiro",BANCO:"Banco",CARTEIRA_DIGITAL:"Carteira digital",OUTRO:"Outro"};
export const categoryForTitle=type=>type==="PAGAR"?"DESPESA":"RECEITA";
export function FinanceSection({icon:Icon,title,description,tone="violet",children}){
 return <section className={`pv-fin-form-section pv-fin-tone-${tone}`}><header><span className="pv-fin-metric-icon"><Icon size={21}/></span><div><h3>{title}</h3>{description&&<p>{description}</p>}</div></header>{children}</section>;
}
export function QuickField({label,children,action,actionLabel,icon:Icon,disabled=false,hint}){
 return <div className="form-field pv-fin-quick-field"><span className="form-field__label">{label}</span><div className="pv-fin-quick-row">{children}{action&&<button type="button" className="pv-fin-quick-button" aria-label={actionLabel} title={actionLabel} disabled={disabled} onClick={action}><Icon size={19}/></button>}</div>{hint&&<small className="form-field__hint">{hint}</small>}</div>;
}
const supplierBlank={nomeFantasia:"",razaoSocial:"",cpfCnpj:"",telefone:"",whatsapp:"",email:"",cep:"",logradouro:"",numero:"",complemento:"",bairro:"",cidade:"",estado:"",observacoes:"",ativo:true};
const supplierFields=[["nomeFantasia","Nome fantasia *"],["razaoSocial","Razão social"],["cpfCnpj","CPF / CNPJ"],["telefone","Telefone"],["whatsapp","WhatsApp"],["email","E-mail"],["cep","CEP"],["logradouro","Logradouro"],["numero","Número"],["complemento","Complemento"],["bairro","Bairro"],["cidade","Cidade"],["estado","UF"]];
export default function FinanceReferenceModal({kind,categoryType,onClose,onCreated}){
 const {selectedCompany,selectedOrganization,hasPermission}=useAuth(),qc=useQueryClient();
 const companyId=selectedCompany?.id,orgId=selectedOrganization?.id;
 const category=kind==="category",account=kind==="account";
 const [form,setForm]=useState(()=>category?{nome:"",tipo:categoryType||"AMBOS",ativo:true}:account?{nome:"",tipo:"BANCO",saldoInicial:"0",ativo:true}:{...supplierBlank});
 const [error,setError]=useState(""),lock=useRef(false);
 const allowed=hasPermission("financeiro.gerenciar")&&(category||account||(hasPermission("estoque.gerenciar")&&selectedOrganization?.modulos?.includes("ESTOQUE")));
 const valid=allowed&&(category||account?form.nome.trim().length>=2:form.nomeFantasia.trim().length>=2)&&(!account||Number.isFinite(Number(form.saldoInicial)));
 const endpoint=category?"/financeiro/categorias":account?"/financeiro/contas":"/estoque/fornecedores";
 const mutation=useMutation({retry:false,mutationFn:async()=>{
  if(!valid||!companyId||getSelectedCompanyId()!==companyId)throw Error("Confira os dados e o CNPJ selecionado.");
  const body=account?{...form,nome:form.nome.trim(),saldoInicial:Number(form.saldoInicial)}:category?{...form,nome:form.nome.trim()}:{...form,nomeFantasia:form.nomeFantasia.trim()};
  const data=(await api.post(endpoint,body)).data;
  const saved=category?data.categoria:account?data.conta:data.fornecedor;
  if(!saved?.id)throw Error("Cadastro não confirmado. Consulte a lista antes de repetir.");
  return saved;
 },onSuccess:saved=>{
  for(const key of ["finance-categories","finance-accounts","finance-refs","stock-suppliers"])void qc.invalidateQueries({queryKey:[key]});
  if(getSelectedCompanyId()===companyId){onCreated(saved);onClose();}
 },onError:e=>setError(getApiErrorMessage(e)),onSettled:()=>{lock.current=false;}});
 const update=(key,value)=>setForm(f=>({...f,[key]:value}));
 const close=()=>{if(!lock.current)onClose();};
 const save=()=>{if(!valid||lock.current)return;lock.current=true;setError("");mutation.mutate();};
 const label=category?"Nova categoria financeira":account?"Nova conta financeira":"Novo fornecedor";
 const Icon=category?Tag:account?WalletCards:Truck;
 return <Modal open title={label} subtitle={category?"Cadastro compartilhado pela organização.":account?"Conta financeira vinculada ao CNPJ atual.":"Cadastro de fornecedor da organização."} icon={Icon} size={kind==="supplier"?"lg":"md"} onClose={close} footer={<><button type="button" className="secondary-button" disabled={mutation.isPending} onClick={close}>Cancelar</button><button type="button" className="primary-button" disabled={!valid||mutation.isPending} onClick={save}>{mutation.isPending?"Salvando...":category?"Cadastrar categoria":account?"Cadastrar conta":"Cadastrar fornecedor"}</button></>}>
  <div className="pv-fin-modal-body">{error&&<InlineNotice tone="error">{error}</InlineNotice>}
  {category||account?<FinanceSection icon={Icon} title={category?"Identificação da categoria":"Identificação da conta"}><div className="pv-fin-form-grid"><FormField label="Nome *" className="pv-fin-wide"><input className="form-control" value={form.nome} maxLength={category?80:100} onChange={e=>update("nome",e.target.value)} placeholder={category?"Ex.: Consultas, aluguel":"Ex.: Banco principal"}/></FormField><FormField label="Tipo"><StyledSelect aria-label={category?"Tipo da categoria":"Tipo da conta"} className="form-control" value={form.tipo} onChange={e=>update("tipo",e.target.value)}>{Object.entries(category?categoryLabels:accountLabels).filter(([key])=>!categoryType||key===categoryType||key==="AMBOS").map(([key,value])=><option key={key} value={key}>{value}</option>)}</StyledSelect></FormField>{account&&<FormField label="Saldo inicial (R$)"><input type="number" step="0.01" className="form-control" value={form.saldoInicial} onChange={e=>update("saldoInicial",e.target.value)}/></FormField>}</div></FinanceSection>:<>
  <FinanceSection icon={IdCard} title="Identificação" tone="blue"><div className="pv-fin-form-grid">{supplierFields.slice(0,3).map(([key,label])=><FormField key={key} label={label}><input className="form-control" value={form[key]} onChange={e=>update(key,e.target.value)}/></FormField>)}</div></FinanceSection>
  <FinanceSection icon={MapPin} title="Contato e endereço" tone="green"><div className="pv-fin-form-grid">{supplierFields.slice(3).map(([key,label])=><FormField key={key} label={label}><input className="form-control" type={key==="email"?"email":"text"} value={form[key]} onChange={e=>update(key,e.target.value)}/></FormField>)}</div><FormField label="Observações"><textarea className="form-control" rows={3} value={form.observacoes} onChange={e=>update("observacoes",e.target.value)}/></FormField></FinanceSection></>}
  </div>
 </Modal>;
}
