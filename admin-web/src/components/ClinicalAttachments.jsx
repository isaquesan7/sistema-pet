import {useRef,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {Paperclip,UploadCloud,FileText,Image,ExternalLink,Trash2,RefreshCw} from "lucide-react";
import api,{getApiErrorMessage} from "../lib/api.js";
import {getSelectedCompanyId} from "../lib/storage.js";
import {formatDateTime} from "../lib/formatters.js";
import InlineNotice from "./InlineNotice.jsx";
const allowed=["image/jpeg","image/png","image/webp","application/pdf"];
const limit=10*1024*1024;
function readFile(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.onerror=()=>reject(Error("Não foi possível ler o arquivo."));reader.readAsDataURL(file);});}
export default function ClinicalAttachments({detail,orgId,companyId,canEdit,onBusy}){
 const qc=useQueryClient(),input=useRef(null),busyRef=useRef(false);
 const [busy,setBusy]=useState(false),[err,setErr]=useState(""),[notice,setNotice]=useState("");
 const key=["clinic-attachments",orgId,companyId,detail.id],path=`/consultorio/atendimentos/${detail.id}/anexos`;
 const query=useQuery({queryKey:key,queryFn:async()=>(await api.get(path)).data.dados||[],retry:1});
 function checkCompany(){if(getSelectedCompanyId()!==companyId)throw Error("Confira o CNPJ selecionado.");}
 function setWorking(v){busyRef.current=v;setBusy(v);onBusy?.(v);}
 async function add(files){
  if(!canEdit||busyRef.current||!files?.length)return;const candidates=[...files];
  if(candidates.some(f=>!allowed.includes(f.type)||!f.size||f.size>limit||f.name.length>180)){setErr("Selecione JPG, PNG, WEBP ou PDF válidos, de até 10 MB por arquivo.");return;}
  setErr("");setNotice("");setWorking(true);let uploaded=0;
  try{for(const file of candidates){checkCompany();const base64=await readFile(file);checkCompany();await api.post(path+"/upload",{nomeOriginal:file.name,mimeType:file.type,base64},{timeout:90000});uploaded++;}setNotice(uploaded===1?"Arquivo anexado.":`${uploaded} arquivos anexados.`);}
  catch(e){setErr((uploaded?`${uploaded} arquivo(s) enviado(s). `:"")+getApiErrorMessage(e));}
  finally{if(input.current)input.current.value="";await qc.invalidateQueries({queryKey:key});setWorking(false);}
 }
 async function open(a){
  const tab=window.open("","_blank");if(!tab){setErr("Permita a abertura de novas abas e tente novamente.");return;}tab.opener=null;setErr("");
  try{checkCompany();const {data}=await api.get(path+"/"+a.id+"/url");if(!/^https?:\/\//i.test(data.url))throw Error("Link inválido.");tab.location.replace(data.url);}
  catch(e){tab.close();setErr(getApiErrorMessage(e));}
 }
 async function remove(a){
  if(!canEdit||busyRef.current||!window.confirm("Remover este anexo do prontuário?"))return;
  setWorking(true);setErr("");setNotice("");
  try{checkCompany();await api.delete(path+"/"+a.id);await qc.invalidateQueries({queryKey:key});setNotice("Anexo removido do prontuário.");}
  catch(e){setErr(getApiErrorMessage(e));}finally{setWorking(false);}
 }
 return <section className="pv-clinical-section">
  <header><span className="pv-clinical-section-icon" data-tone="blue"><Paperclip size={21}/></span><div><h2>Anexos</h2><p>Imagens, laudos e documentos deste atendimento.</p></div></header>
  {canEdit&&<><input ref={input} type="file" accept={allowed.join(",")} multiple hidden aria-label="Selecionar anexos clínicos" onChange={e=>add(e.target.files)} disabled={busy}/>
  <button type="button" className="pv-clinical-drop" disabled={busy} onClick={()=>input.current?.click()} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();add(e.dataTransfer.files);}}><UploadCloud size={28}/><strong>{busy?"Enviando arquivos…":"Arraste arquivos aqui ou selecione"}</strong><small>JPG, PNG, WEBP ou PDF · até 10 MB por arquivo</small></button></>}
  {err&&<InlineNotice tone="error">{err}</InlineNotice>}{notice&&<InlineNotice tone="success">{notice}</InlineNotice>}
  {query.isLoading?<div className="mini-empty">Carregando anexos...</div>:query.isError?<InlineNotice tone="error">Não foi possível consultar os anexos. <button type="button" className="secondary-button" onClick={()=>query.refetch()}><RefreshCw size={15}/> Tentar novamente</button></InlineNotice>:!query.data?.length?<div className="mini-empty">Nenhum arquivo anexado.</div>:<div className="pv-clinical-files">{query.data.map(a=>{const Icon=a.mimeType==="application/pdf"?FileText:Image;return <article key={a.id}><span className="pv-clinical-section-icon" data-tone="blue"><Icon size={20}/></span><div><strong>{a.nomeOriginal}</strong><small>{Math.ceil(a.tamanhoBytes/1024)} KB · {formatDateTime(a.createdAt)}</small></div><button className="secondary-button" type="button" onClick={()=>open(a)} aria-label={"Abrir "+a.nomeOriginal}><ExternalLink size={16}/> Abrir</button>{canEdit&&<button type="button" className="table-action pv-clinical-danger" disabled={busy} aria-label={"Remover "+a.nomeOriginal} onClick={()=>remove(a)}><Trash2 size={17}/></button>}</article>})}</div>}
 </section>;
}
