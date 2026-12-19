import {useEffect,useRef} from "react";
import {Bold,Italic,Underline,Strikethrough,List,ListOrdered,Undo2,Redo2,Heading2,Heading3,Table,Link2,Quote,RemoveFormatting} from "lucide-react";

export const emptyClinicalRecord=()=>({version:1,children:[]});
const allowed=new Set(["p","div","h2","h3","h4","strong","em","u","s","ul","ol","li","blockquote","br","table","thead","tbody","tr","th","td","a"]);
const escape=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function safeUrl(value){try{const u=new URL(value);return ["http:","https:"].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}
export function recordHtml(doc){
 const render=(n,depth=0)=>{
  if(!n||depth>16)return "";
  if(n.t==="text")return escape(n.v);
  if(!allowed.has(n.t))return "";
  const children=Array.isArray(n.c)?n.c.map(x=>render(x,depth+1)).join(""):"";
  if(n.t==="br")return "<br>";
  if(n.t==="a"){const href=safeUrl(n.href);return href?`<a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${children}</a>`:children;}
  return `<${n.t}>${children}</${n.t}>`;
 };
 return doc?.version===1&&Array.isArray(doc.children)?doc.children.map(x=>render(x)).join(""):"";
}
export function serializeClinicalEditor(root){
 const walk=(n,depth=0)=>{
  if(depth>16)return [];
  if(n.nodeType===3)return n.nodeValue?[{t:"text",v:n.nodeValue}]:[];
  if(n.nodeType!==1)return [];
  const name=n.tagName.toLowerCase();
  if(["script","style","iframe","object","img","svg","video","audio","input","button"].includes(name))return [];
  const tag=({b:"strong",i:"em",strike:"s",h1:"h2",h5:"h4",h6:"h4"})[name]||name;
  const c=Array.from(n.childNodes).flatMap(x=>walk(x,depth+1));
  if(!allowed.has(tag))return c;
  if(tag==="a"){const href=safeUrl(n.getAttribute("href"));return href?[{t:tag,c,href}]:c;}
  return [{t:tag,c:tag==="br"?[]:c}];
 };
 if(!root.textContent.trim()&&!root.querySelector("table"))return emptyClinicalRecord();
 return {version:1,children:Array.from(root.childNodes).flatMap(n=>walk(n))};
}
const commands=[
 ["undo","Desfazer",Undo2],["redo","Refazer",Redo2],["formatBlock","Título",Heading2,"h2"],["formatBlock","Subtítulo",Heading3,"h3"],["bold","Negrito",Bold],["italic","Itálico",Italic],["underline","Sublinhado",Underline],["strikeThrough","Tachado",Strikethrough],["insertUnorderedList","Lista com marcadores",List],["insertOrderedList","Lista numerada",ListOrdered],["formatBlock","Citação",Quote,"blockquote"],["removeFormat","Limpar formatação",RemoveFormatting]
];
export default function ClinicalRichEditor({value,onChange,readOnly=false,label="Registro clínico",placeholder,showSoap=true}){
 const editor=useRef(null),last=useRef(null),range=useRef(null);
 useEffect(()=>{
  const serialized=JSON.stringify(value||emptyClinicalRecord());
  if(editor.current&&last.current!==serialized){editor.current.innerHTML=recordHtml(value);last.current=serialized;}
 },[value]);
 function remember(){const selection=window.getSelection();if(selection?.rangeCount&&editor.current?.contains(selection.anchorNode)&&editor.current.contains(selection.focusNode))range.current=selection.getRangeAt(0).cloneRange();}
 function emit(){const next=serializeClinicalEditor(editor.current);last.current=JSON.stringify(next);onChange(next);remember();}
 function execute(command,arg){
  if(readOnly||!editor.current)return;
  editor.current.focus();
  if(range.current&&editor.current.contains(range.current.commonAncestorContainer)){const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range.current);}
  document.execCommand("styleWithCSS",false,false);
  document.execCommand(command,false,arg);
  emit();
 }
 function link(){const href=window.prompt("Endereço do link (https://)");if(!href)return;const url=safeUrl(href);if(url)execute("createLink",url);else window.alert("Informe um endereço HTTP ou HTTPS válido.");}
 function table(){execute("insertHTML","<table><tbody><tr><th>Campo</th><th>Valor</th></tr><tr><td><br></td><td><br></td></tr><tr><td><br></td><td><br></td></tr></tbody></table><p><br></p>");}
 return <div className="pv-clinical-editor">
 {!readOnly&&<div className="pv-clinical-editor-toolbar" role="toolbar" aria-label="Formatação do registro clínico">
 {commands.map(([cmd,label,Icon,arg])=><button key={label} aria-label={label} title={label} type="button" onMouseDown={e=>e.preventDefault()} onClick={()=>execute(cmd,arg)}><Icon size={17}/></button>)}
 <button type="button" aria-label="Inserir tabela" title="Inserir tabela" onMouseDown={e=>e.preventDefault()} onClick={table}><Table size={17}/></button>
 <button type="button" aria-label="Inserir link" title="Inserir link" onMouseDown={e=>e.preventDefault()} onClick={link}><Link2 size={17}/></button>
 <button type="button" aria-label="Parágrafo" title="Parágrafo" onMouseDown={e=>e.preventDefault()} onClick={()=>execute("formatBlock","p")}>¶</button>
 {showSoap&&<button type="button" className="pv-clinical-template" title="Inserir estrutura SOAP" onMouseDown={e=>e.preventDefault()} onClick={()=>execute("insertHTML","<h3>Subjetivo / Anamnese</h3><p><br></p><h3>Objetivo / Exame físico</h3><p><br></p><h3>Avaliação / Diagnóstico</h3><p><br></p><h3>Plano / Conduta</h3><p><br></p>")}>Modelo SOAP</button>}
 </div>}
 <div ref={editor} className="pv-clinical-editor-body" role="textbox" aria-label={label} aria-multiline="true" aria-readonly={readOnly} contentEditable={!readOnly} suppressContentEditableWarning data-placeholder={readOnly?"Nenhum registro neste editor.":placeholder||"Descreva o atendimento, a anamnese, o exame físico, o diagnóstico e a conduta..."} onInput={emit} onKeyUp={remember} onMouseUp={remember} onBlur={remember} onClick={e=>{if(!readOnly&&e.target.closest("a"))e.preventDefault();}} onPaste={e=>{if(readOnly)return;e.preventDefault();execute("insertText",e.clipboardData.getData("text/plain"));}} onDrop={e=>e.preventDefault()}/>
 </div>;
}
