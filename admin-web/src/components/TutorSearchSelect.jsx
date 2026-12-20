import {useEffect,useId,useRef,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {Check,ChevronLeft,ChevronRight,Search,X} from "lucide-react";
import {useAuth} from "../context/AuthContext.jsx";
import api from "../lib/api.js";
import {formatDocument,formatPhone} from "../lib/formatters.js";

/** Search the organization on demand, not just the first directory page. */
export default function TutorSearchSelect({selected,onSelect,disabled=false}){
 const {selectedOrganization,selectedCompany,hasPermission}=useAuth();
 const [text,setText]=useState(selected?.nome||""),[term,setTerm]=useState(""),[open,setOpen]=useState(false),[page,setPage]=useState(1),[active,setActive]=useState(-1);
 const root=useRef(null),input=useRef(null),id=useId(),listId=id+"-options";
 const canRead=hasPermission("clientes.visualizar");
 useEffect(()=>{if(selected){setText(selected.nome);setTerm("");setOpen(false);}},[selected?.id,selected?.nome]);
 const searchText=selected?"":text.trim();
 useEffect(()=>{const timer=setTimeout(()=>{setTerm(searchText);setPage(1);setActive(-1);},250);return()=>clearTimeout(timer);},[searchText]);
 useEffect(()=>{
  if(!open)return;
  const outside=e=>{if(!root.current?.contains(e.target))setOpen(false);};
  document.addEventListener("pointerdown",outside,true);
  return()=>document.removeEventListener("pointerdown",outside,true);
 },[open]);
 const query=useQuery({queryKey:["clients","pet-tutor-search",selectedOrganization?.id,selectedCompany?.id,term,page],enabled:open&&canRead&&!disabled&&term===searchText,retry:false,queryFn:async({signal})=>(await api.get("/clientes",{signal,params:{busca:term||undefined,tipoBusca:"TODOS",situacao:"ATIVOS",pagina:page,limite:30}})).data});
 const waiting=term!==searchText||query.isFetching||query.isPending;
 const results=waiting||query.isError?[]:query.data?.dados||[];
 const pages=query.data?.paginacao?.paginas||1;
 const pick=client=>{onSelect(client);setText(client.nome);setOpen(false);setActive(-1);};
 function change(e){setText(e.target.value);if(selected)onSelect(null);setOpen(true);setActive(-1);}
 function keyDown(e){
  if(e.key==="Escape"&&open){e.preventDefault();e.stopPropagation();setOpen(false);}
  else if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();setOpen(true);setActive(i=>results.length?Math.max(0,Math.min(results.length-1,i+(e.key==="ArrowDown"?1:-1))):-1);}
  else if(e.key==="Enter"&&open){e.preventDefault();if(results[active])pick(results[active]);}
  else if(e.key==="Tab")setOpen(false);
 }
 useEffect(()=>{if(open&&active>=0)document.getElementById(listId+"-"+active)?.scrollIntoView({block:"nearest"});},[active,open,listId]);
 return <div className="pv-tutor-search" ref={root}>
  <div className="pv-tutor-search-input"><Search size={17}/><input ref={input} className="form-control" role="combobox" aria-label="Tutor" aria-required="true" aria-autocomplete="list" aria-expanded={open} aria-controls={listId} aria-activedescendant={open&&results[active]?listId+"-"+active:undefined} autoComplete="off" placeholder="Digite nome, CPF ou telefone" value={text} disabled={disabled} onChange={change} onFocus={()=>setOpen(true)} onClick={()=>setOpen(true)} onKeyDown={keyDown}/>{text&&<button type="button" className="icon-button" aria-label="Limpar tutor" disabled={disabled} onClick={()=>{onSelect(null);setText("");setTerm("");setPage(1);input.current?.focus();}}><X size={16}/></button>}</div>
  {selected&&<small className="pv-tutor-selected"><Check size={13}/> Tutor vinculado</small>}
  {open&&<div className="pv-tutor-results">
   {!canRead?<p role="status">Sem permissão para consultar tutores.</p>:waiting?<p role="status">Buscando tutores...</p>:query.isError?<div className="pv-tutor-result-message"><p role="alert">Não foi possível buscar tutores.</p><button type="button" className="ghost-button" onClick={()=>query.refetch()}>Tentar novamente</button></div>:!results.length?<p role="status">Nenhum tutor encontrado. Confira a busca ou cadastre um novo tutor.</p>:null}
   <div role="listbox" aria-label="Tutores encontrados" id={listId}>
    {results.map((client,i)=><div role="option" id={listId+"-"+i} aria-selected={selected?.id===client.id} key={client.id} className={active===i?"is-active":""} onMouseDown={e=>e.preventDefault()} onClick={()=>pick(client)}><span><strong>{client.nome}</strong><small>{[client.cpfCnpj&&formatDocument(client.cpfCnpj),(client.whatsapp||client.telefone)&&formatPhone(client.whatsapp||client.telefone)].filter(Boolean).join(" · ")||"Sem contato informado"}</small></span>{selected?.id===client.id&&<Check size={16}/>}</div>)}
   </div>
   {!waiting&&!query.isError&&results.length>0&&pages>1&&<div className="pv-tutor-pagination"><button type="button" className="icon-button" aria-label="Tutores anteriores" disabled={page<=1} onClick={()=>{setPage(p=>p-1);setActive(-1);}}><ChevronLeft size={15}/></button><small>Página {page} de {pages}</small><button type="button" className="icon-button" aria-label="Próximos tutores" disabled={page>=pages} onClick={()=>{setPage(p=>p+1);setActive(-1);}}><ChevronRight size={15}/></button></div>}
  </div>}
 </div>;
}
