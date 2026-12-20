import {useRef,useState} from "react";
import {Download,FileText,Image,Paperclip,X} from "lucide-react";
import api,{getApiErrorMessage} from "../lib/api.js";
import {getSelectedCompanyId,getStoredSession} from "../lib/storage.js";

const extensions={"image/jpeg":/\.jpe?g$/i,"image/png":/\.png$/i,"image/webp":/\.webp$/i,"application/pdf":/\.pdf$/i};
const mimeTypes=Object.keys(extensions);
const MB=1024*1024;
const idForFile=file=>JSON.stringify([file.name,file.size,file.lastModified,file.type]);
const sizeLabel=bytes=>bytes>=MB?(bytes/MB).toLocaleString("pt-BR",{maximumFractionDigits:1})+" MB":Math.max(1,Math.ceil(bytes/1024))+" KB";
function validFile(file){
 return mimeTypes.includes(file.type)&&extensions[file.type].test(file.name)&&file.name.length<=180&&file.size>0&&file.size<=10*MB;
}

export function assertSupportScope({identity,scope,platform}){
 const user=getStoredSession()?.usuario,company=user?.empresas?.find(c=>c.id===getSelectedCompanyId());
 if(!user||(user.id||user.email||"session")!==identity||
    (platform? !user.superAdmin : (company?.organizacaoId||company?.id)!==scope))throw Error("Confira a organização e a sessão selecionadas antes de enviar ou baixar arquivos.");
}
function readFile(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve({nomeOriginal:file.name,mimeType:file.type,base64:String(reader.result).split(",")[1]});
  reader.onerror=()=>reject(Error("Não foi possível ler o arquivo. Selecione-o novamente."));
  reader.onabort=reader.onerror;reader.readAsDataURL(file);
 });
}
export async function encodeSupportFiles(files,context){
 assertSupportScope(context);
 const attachments=await Promise.all(files.map(readFile));
 // FileReader is asynchronous. Do not send under a newly selected tenant.
 assertSupportScope(context);
 return attachments;
}
export function SupportAttachmentPicker({files,onChange,disabled=false,compact=false}){
 const input=useRef(null);
 const [error,setError]=useState("");
 function add(selected){
  if(disabled||!selected.length)return;
  const candidates=Array.from(selected);
  if(candidates.some(file=>!validFile(file))){setError("Use arquivos JPG, PNG, WEBP ou PDF de até 10 MB cada.");return;}
  const unique=Array.from(new Map([...files,...candidates].map(f=>[idForFile(f),f])).values());
  if(unique.length>5||unique.reduce((n,f)=>n+f.size,0)>15*MB){setError("Selecione até 5 arquivos, somando no máximo 15 MB.");return;}
  onChange(unique);setError("");
 }
 return <div className={"pv-support-attachment-picker"+(compact?" is-compact":"")}>
  <input ref={input} hidden type="file" multiple accept={mimeTypes.join(",")} aria-label={compact?"Selecionar anexos da resposta":"Selecionar anexos do chamado"}
    disabled={disabled} onChange={e=>{add(e.target.files);e.target.value="";}} />
  <div className="pv-support-attachment-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();add(e.dataTransfer.files);}}>
   <button type="button" className="secondary-button pv-support-attach-button" onClick={()=>input.current?.click()} disabled={disabled}><Paperclip size={17}/> Anexar arquivos</button>
   <span>{compact?"JPG, PNG, WEBP ou PDF":"Arraste arquivos aqui ou selecione · JPG, PNG, WEBP ou PDF"}<small>Até 5 arquivos · 10 MB cada · 15 MB no total</small></span>
  </div>
  {error&&<div className="pv-support-attachment-error" role="alert">{error}</div>}
  {!!files.length&&<div className="pv-support-pending-files" aria-label="Arquivos selecionados">
    {files.map(file=>{const Icon=file.type==="application/pdf"?FileText:Image;return <div key={idForFile(file)} className="pv-support-pending-file">
     <Icon size={18} aria-hidden="true"/><span><strong title={file.name}>{file.name}</strong><small>{sizeLabel(file.size)}</small></span>
     <button type="button" disabled={disabled} className="pv-support-file-remove" aria-label={"Remover "+file.name} onClick={()=>{onChange(files.filter(f=>idForFile(f)!==idForFile(file)));setError("");}}><X size={16}/></button>
    </div>;})}
  </div>}
 </div>;
}
export function SupportMessageAttachments({attachments,base,ticketId,context}){
 const [busy,setBusy]=useState(null),[error,setError]=useState("");
 async function download(file){
  if(busy)return;setBusy(file.id);setError("");
  try{
   assertSupportScope(context);
   const response=await api.get(base+"/"+ticketId+"/anexos/"+file.id,{responseType:"blob",timeout:45000});
   assertSupportScope(context);
   if(!(response.data instanceof Blob)||response.data.size!==Number(file.tamanhoBytes))throw Error("O arquivo recebido está incompleto. Tente novamente.");
   const url=URL.createObjectURL(new Blob([response.data],{type:"application/octet-stream"}));
   const link=document.createElement("a");link.href=url;link.download=file.nomeOriginal;document.body.appendChild(link);link.click();link.remove();
   setTimeout(()=>URL.revokeObjectURL(url),30000);
  }catch(e){setError(getApiErrorMessage(e,"Não foi possível baixar o anexo."));}
  finally{setBusy(null);}
 }
 if(!attachments?.length)return null;
 return <div className="pv-support-message-files" aria-label="Anexos da mensagem">
  {attachments.map(file=>{const Icon=file.mimeType==="application/pdf"?FileText:Image;return <button type="button" className="pv-support-message-file"
   key={file.id} onClick={()=>download(file)} disabled={!!busy} aria-label={"Baixar "+file.nomeOriginal}>
   <span className="pv-support-file-icon"><Icon size={20} aria-hidden="true"/></span>
   <span className="pv-support-file-name"><strong>{file.nomeOriginal}</strong><small>{busy===file.id?"Baixando...":sizeLabel(file.tamanhoBytes)}</small></span>
   <Download size={17} aria-hidden="true"/>
  </button>;})}
  {error&&<div className="pv-support-attachment-error" role="alert">{error}</div>}
 </div>;
}
