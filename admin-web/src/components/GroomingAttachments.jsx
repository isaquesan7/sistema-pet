import StyledSelect from "./StyledSelect.jsx";
import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Camera, FileText, Image, UploadCloud, ExternalLink, X } from "lucide-react";
import api, { getApiErrorMessage } from "../lib/api.js";
import { getSelectedCompanyId } from "../lib/storage.js";
import { formatDateTime } from "../lib/formatters.js";
import FormField from "./FormField.jsx";
import InlineNotice from "./InlineNotice.jsx";

const types = { ENTRADA: "Entrada", ANTES: "Antes do serviço", DEPOIS: "Depois do serviço", LESAO: "Lesão", OBSERVACAO: "Observação" };
const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const limit = 10 * 1024 * 1024;
function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
    reader.readAsDataURL(file);
  });
}

export default function GroomingAttachments({ order, companyId, canManage, onSaved }) {
  const [type, setType] = useState("ENTRADA");
  const [caption, setCaption] = useState("");
  const [file, setFile] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [opening, setOpening] = useState(null);
  const input = useRef(null);
  function choose(candidate) {
    setError(""); setNotice("");
    if (!candidate) return;
    if (!allowed.includes(candidate.type) || !candidate.size || candidate.size > limit || candidate.name.length > 200) {
      setError("Selecione um arquivo JPG, PNG, WEBP ou PDF válido, de até 10 MB.");
      setFile(null); if (input.current) input.current.value = ""; return;
    }
    setFile(candidate);
  }
  const upload = useMutation({
    mutationFn: async () => {
      const base64 = await readFile(file);
      if (getSelectedCompanyId() !== companyId) throw new Error("Confira o CNPJ selecionado antes de anexar.");
      return (await api.post(`/banho-tosa/ordens/${order.id}/anexos/upload`, {
        tipo: type, legenda: caption.trim(), nomeOriginal: file.name, mimeType: file.type, base64,
      }, { timeout: 90000 })).data.anexo;
    },
    onSuccess: async () => {
      setFile(null); setCaption(""); setError(""); setNotice("Arquivo anexado à ordem de serviço.");
      if (input.current) input.current.value = "";
      await onSaved();
    },
    onError: e => { setNotice(""); setError(getApiErrorMessage(e)); },
  });
  async function openAttachment(a) {
    // Open synchronously to avoid blocking the tab after the authenticated request.
    const tab = window.open("", "_blank");
    if (!tab) { setError("Permita a abertura de novas abas neste site e tente novamente."); return; }
    tab.opener = null;
    setOpening(a.id); setError("");
    try {
      if (getSelectedCompanyId() !== companyId) throw new Error("Confira o CNPJ selecionado.");
      const { data } = await api.get(`/banho-tosa/ordens/${order.id}/anexos/${a.id}/url`);
      if (!/^https?:\/\//i.test(data.url)) throw new Error("Link de arquivo inválido.");
      tab.location.replace(data.url);
    } catch (e) { tab.close(); setError(getApiErrorMessage(e)); }
    finally { setOpening(null); }
  }
  return <section className="grooming-detail-section pv-os-attachments">
    <div className="section-title"><strong><Camera size={19}/> Fotos e anexos</strong><span className="pv-os-count">{order.anexos?.length || 0}</span></div>
    {canManage && <>
      <div className="pv-os-attach-fields">
        <FormField label="Tipo de registro"><StyledSelect value={type} disabled={upload.isPending} onChange={e=>setType(e.target.value)}>{Object.entries(types).map(([value,label])=><option key={value} value={value}>{label}</option>)}</StyledSelect></FormField>
        <FormField label="Legenda (opcional)"><input value={caption} maxLength={300} disabled={upload.isPending} onChange={e=>setCaption(e.target.value)} placeholder="Ex.: condição na chegada"/></FormField>
      </div>
      <input ref={input} className="pv-os-file-input" hidden tabIndex={-1} type="file" accept={allowed.join(",")} aria-label="Selecionar arquivo da OS" disabled={upload.isPending} onChange={e=>choose(e.target.files?.[0])}/>
      {file ? <div className="pv-os-file-selected"><FileText size={22}/><div><strong>{file.name}</strong><small>{(file.size/1024).toFixed(1)} KB</small></div><button className="icon-button" type="button" aria-label="Limpar arquivo" disabled={upload.isPending} onClick={()=>{setFile(null);input.current.value="";}}><X size={17}/></button></div> :
      <button type="button" className="pv-os-upload-area" disabled={upload.isPending} onClick={()=>input.current?.click()}><UploadCloud size={27}/><strong>Selecionar arquivo</strong><span>JPG, PNG, WEBP ou PDF • até 10 MB</span></button>}
      <button className="primary-button pv-os-upload-button" type="button" disabled={!file||upload.isPending} onClick={()=>upload.mutate()}><UploadCloud size={16}/>{upload.isPending?"Enviando arquivo…":"Adicionar anexo"}</button>
    </>}
    {error&&<InlineNotice tone="error">{error}</InlineNotice>}
    {notice&&<div className="pv-os-upload-success" role="status">{notice}</div>}
    <div className="pv-os-attachment-list">
      {!order.anexos?.length && <div className="pv-os-empty">Nenhum arquivo anexado.</div>}
      {(order.anexos||[]).map(a=>{
        const Icon=a.arquivo?.mimeType==="application/pdf"?FileText:Image;
        const name=a.arquivo?.nomeOriginal||a.legenda||types[a.tipo]||"Anexo";
        return <article key={a.id} className="pv-os-attachment-row"><span className="pv-os-attachment-icon"><Icon size={18}/></span><div><strong>{name}</strong><small>{types[a.tipo]||a.tipo}{a.createdAt?" · "+formatDateTime(a.createdAt):""}</small>{a.legenda&&a.legenda!==name&&<p>{a.legenda}</p>}</div>{a.privado?<button type="button" className="secondary-button" disabled={!a.arquivo||opening!==null} onClick={()=>openAttachment(a)} aria-label={"Abrir "+name}><ExternalLink size={15}/>{a.arquivo?"Abrir":"Indisponível"}</button>:/^https?:\/\//i.test(a.url||"")?<a className="secondary-button" href={a.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={15}/> Abrir</a>:<small>Indisponível</small>}</article>;
      })}
    </div>
  </section>;
}

