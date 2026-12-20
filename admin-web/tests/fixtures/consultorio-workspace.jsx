import React from "react";
import {createRoot} from "react-dom/client";
import {MemoryRouter,Routes,Route} from "react-router-dom";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import ConsultorioPage from "../../src/pages/ConsultorioPage.jsx";
import {AuthProvider} from "../../src/context/AuthContext.jsx";
import api from "../../src/lib/api.js";
import {setStoredSession,setSelectedCompanyId} from "../../src/lib/storage.js";
import "../../src/index.css";
const company={id:"clinic-ci",organizacaoId:"ci-org",nomeFantasia:"Empresa CI",tipo:"LOJA_CONSULTORIO",permissoes:["consultorio.acessar","consultorio.prontuario"]};
setStoredSession({accessToken:"synthetic-clinic",usuario:{empresas:[company],organizacoes:[{id:"ci-org"}]}},false);setSelectedCompanyId(company.id);
const pet={id:"pet-ci",nome:"Paciente CI",especie:{nome:"Canina"},pesos:[]},client={id:"client-ci",nome:"Tutor CI",pets:[pet]};
const now=new Date().toISOString(),empty={procedimentos:[],vacinas:[],vermifugacoes:[],prescricoes:[],exames:[],documentos:[]};
let current={...empty,id:"current-ci",pet,cliente:client,status:"AGUARDANDO",createdAt:now,updatedAt:now,anamnese:"Registro legado",queixaPrincipal:"Avaliação"};
const old={...empty,id:"old-ci",pet,cliente:client,status:"FINALIZADO",createdAt:now,updatedAt:now,anamnese:"Consulta anterior",queixaPrincipal:"Retorno anterior"};
let cancelVisit={...empty,id:"cancel-ci",pet,cliente:client,status:"EM_ATENDIMENTO",createdAt:now,updatedAt:now,queixaPrincipal:"Atendimento de teste cancelável",comandaId:"command-ci",comanda:{id:"command-ci",numero:17,status:"ABERTA"}};
let writes=[],attachments=[];
api.defaults.adapter=async config=>{
 const p=config.url,m=config.method;let data;
 const base="/consultorio/atendimentos/current-ci";
 if(m==="get"){
  if(p==="/clientes")data={dados:[client]};
  else if(p==="/catalogo/itens")data={dados:[]};
  else if(p==="/consultorio/agenda")data={dados:{atendimentos:[],config:null,bloqueios:[],ocupacoesExternas:[]}};
  else if(p==="/consultorio/profissionais")data={dados:[{id:"vet-ci",nome:"Responsável CI"}]};
  else if(p==="/consultorio/resumo")data={dados:{total:1}};
  else if(p==="/consultorio/atendimentos")data={dados:[current,cancelVisit]};
  else if(p===base)data={atendimento:current};
  else if(p==="/consultorio/atendimentos/cancel-ci")data={atendimento:cancelVisit};
  else if(p==="/consultorio/atendimentos/cancel-ci/cancelamento")data={dados:{token:"a".repeat(64),modo:"INTEGRAL",comandaNumero:17,itens:[{id:"item-ci",descricao:"Consulta CI",valorTotal:80}],examesPendentes:0}};
  else if(p==="/consultorio/atendimentos/old-ci")data={atendimento:old};
  else if(p.endsWith("/historico"))data={dados:[old],total:1,pagina:1,limite:15};
  else if(p===base+"/anexos")data={dados:[...attachments]};
  else if(p.endsWith("/anexos"))data={dados:[]};
  else throw Error("unexpected get "+p);
 }else{
  const body=config.data?JSON.parse(config.data):{};writes.push({p,m,body});
  if(p===base+"/iniciar"){current={...current,status:"EM_ATENDIMENTO",veterinarioId:"vet-ci",veterinario:{id:"vet-ci",nome:"Responsável CI"},updatedAt:new Date().toISOString()};data={atendimento:current};}
  else if(p===base&&m==="patch"||p===base+"/finalizar"){const {versaoProntuario,peso,...fields}=body;current={...current,...fields,updatedAt:new Date().toISOString(),...(p.endsWith("/finalizar")?{status:"FINALIZADO"}:{})};if(peso)current.pet={...pet,pesos:[{peso,origem:"CONSULTORIO",observacao:"Atendimento current-ci"}]};data={atendimento:current};}
  else if(p==="/consultorio/atendimentos/cancel-ci/cancelar"){cancelVisit={...cancelVisit,status:"CANCELADO",canceladoEm:new Date().toISOString(),updatedAt:new Date().toISOString(),comanda:{...cancelVisit.comanda,status:"CANCELADA"},cancelamento:{motivo:body.motivo,modo:"INTEGRAL",usuario:"Vet CI"}};data={atendimento:cancelVisit};}
  else if(p===base+"/retornos"){const r={id:"return-ci",status:"AGUARDANDO",agendadoPara:body.agendadoPara,veterinario:{id:body.veterinarioId,nome:"Responsável CI"}};current={...current,retornos:[r]};data={retorno:r};}
  else if(p===base+"/anexos/upload"){attachments=[{id:"file-ci",nomeOriginal:body.nomeOriginal,mimeType:body.mimeType,tamanhoBytes:32,createdAt:now}];data={anexo:attachments[0]};}
  else if(p===base+"/anexos/file-ci"&&m==="delete"){attachments=[];data={success:true};}
  else if(p==="/consultorio/atendimentos"&&m==="post"){data={atendimento:current};}
  else throw Error("unexpected write "+p);
 }
 return {data,status:200,statusText:"OK",headers:{},config};
};
const qc=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});
createRoot(document.getElementById("root")).render(<MemoryRouter initialEntries={["/consultorio"]}><QueryClientProvider client={qc}><AuthProvider><Routes><Route path="/consultorio" element={<ConsultorioPage/>}/><Route path="/consultorio/atendimentos/:atendimentoId/:aba?" element={<ConsultorioPage/>}/></Routes></AuthProvider></QueryClientProvider></MemoryRouter>);
const assert=(v,m)=>{if(!v)throw Error(m)};
const until=async(fn,label)=>{for(let i=0;i<300;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,40))}throw Error("Timeout: "+label+" "+document.body.innerText.slice(0,1500))};
const button=(label,root=document)=>[...root.querySelectorAll("button")].find(b=>b.textContent.trim()===label);
const editor=()=>document.querySelector(".pv-clinical-editor-body");
const layout=()=>assert(document.documentElement.scrollWidth<=innerWidth+2,"horizontal overflow");
const fail=e=>{document.documentElement.dataset.clinicTest="fail";document.documentElement.dataset.clinicError=String(e?.stack||e)};
window.addEventListener("error",e=>fail(e.error||e.message));window.addEventListener("unhandledrejection",e=>fail(e.reason));window.confirm=()=>true;
async function run(){
 await until(()=>button("Atendimentos"),"tabs");button("Atendimentos").click();
 await until(()=>button("Abrir"),"attendance list");button("Abrir").click();
 await until(()=>editor()&&button("Iniciar atendimento"),"full page");assert(!document.querySelector('[role="dialog"]'),"attendance remained modal");layout();
 button("Iniciar atendimento").click();await until(()=>button("Finalizar atendimento")&&!button("Finalizar atendimento").disabled,"start");
 const el=editor();el.innerHTML="<p>Teste <strong>clínico</strong></p>";el.dispatchEvent(new Event("input",{bubbles:true}));
 await until(()=>writes.some(w=>w.m==="patch"&&w.body.registroClinico),"autosave");
 await until(()=>document.body.textContent.includes("Alterações salvas"),"save confirmed");
 const saved=writes.find(w=>w.m==="patch");assert(saved.body.registroClinico.children[0].c[1].t==="strong","format lost");assert(!("anamnese" in saved.body),"overwrites legacy note");
 const weight=document.querySelector(".clinic-vitals-grid input[type=number]");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(weight,"4.25");weight.dispatchEvent(new Event("input",{bubbles:true}));
 await until(()=>writes.some(w=>w.body.peso===4.25),"weight saved");await until(()=>document.body.textContent.includes("Alterações salvas"),"weight confirmed");
 editor().innerHTML="<p>Segundo registro</p>";editor().dispatchEvent(new Event("input",{bubbles:true}));await until(()=>writes.filter(w=>w.m==="patch").length===3,"second autosave");await until(()=>document.body.textContent.includes("Alterações salvas"),"second confirmed");assert(!("peso" in writes.at(-1).body),"duplicate weight");
 const input=document.querySelector('[aria-label="Selecionar anexos clínicos"]');const dt=new DataTransfer();dt.items.add(new File(["%PDF-1.4 synthetic"],"laudo.pdf",{type:"application/pdf"}));input.files=dt.files;input.dispatchEvent(new Event("change",{bubbles:true}));
 await until(()=>button("Abrir")&&document.body.textContent.includes("laudo.pdf"),"attachment listed");document.querySelector('[aria-label="Remover laudo.pdf"]').click();await until(()=>!document.body.textContent.includes("laudo.pdf"),"attachment removed");
 button("Histórico").click();await until(()=>button("Consultar"),"history");button("Consultar").click();await until(()=>document.querySelector(".pv-clinical-history-detail textarea")&&[...document.querySelectorAll(".pv-clinical-history-detail textarea")].some(t=>t.value==="Consulta anterior"),"old record");assert(editor().getAttribute("contenteditable")==="false","history editable");layout();
 button("Prontuário").click();await until(()=>editor()?.textContent.includes("Segundo registro"),"draft retained");button("Finalizar atendimento").click();await until(()=>editor()?.getAttribute("contenteditable")==="false","final record locked");assert(!button("Salvar prontuário"),"closed record save button");layout();
 await until(()=>document.querySelector('[role="dialog"][aria-label="Marcar retorno"]'),"return opens on finish");
 assert(document.body.textContent.includes("R$ 0,00"),"return not free");button("Agora não").click();
 await until(()=>!document.querySelector('[role="dialog"]'),"dismiss return");button("Marcar retorno").click();
 await until(()=>document.querySelector('[aria-label="Data e horário do retorno"]'),"reopen return");const field=document.querySelector('[aria-label="Data e horário do retorno"]');const future=new Date(Date.now()+86400000);const local=new Date(+future-future.getTimezoneOffset()*60000).toISOString().slice(0,16);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(field,local);field.dispatchEvent(new Event("input",{bubbles:true}));
 await until(()=>button("Confirmar retorno")&&!button("Confirmar retorno").disabled,"valid return");button("Confirmar retorno").click();
 await until(()=>document.body.textContent.includes("Retorno agendado")&&!document.querySelector('[role="dialog"]'),"return confirmed");const r=writes.find(w=>w.p.endsWith("/retornos"));assert(r.body.veterinarioId==="vet-ci"&&r.body.chaveRetorno&&r.body.agendadoPara,"return payload");assert(!button("Marcar retorno"),"duplicate return allowed");assert(current.status==="FINALIZADO","original reopened");layout();
 button("Voltar ao consultório").click();
 await until(()=>button("Atendimentos"),"return to clinic");button("Atendimentos").click();
 const cancelRow=await until(()=>[...document.querySelectorAll("tr")].find(row=>row.textContent.includes("Atendimento de teste cancelável")),"cancellable row");
 button("Abrir",cancelRow).click();await until(()=>button("Cancelar atendimento"),"cancel visit action").then(b=>b.click());
 const modal=await until(()=>document.querySelector('[role="dialog"][aria-label="Cancelar atendimento"]'),"cancel dialog");
 await until(()=>modal.textContent.includes("Comanda #17")&&modal.textContent.includes("Consulta CI"),"preview");
 assert(button("Confirmar cancelamento",modal).disabled,"unsafe initial confirmation");
 const reason=[...modal.querySelectorAll("textarea")][0];Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value").set.call(reason,"Atendimento criado por engano");reason.dispatchEvent(new Event("input",{bubbles:true}));
 modal.querySelector('input[type="checkbox"]').click();
 await until(()=>!button("Confirmar cancelamento",modal).disabled,"cancel valid");
 button("Confirmar cancelamento",modal).click();
 await until(()=>document.body.textContent.includes("Atendimento cancelado")&&!document.querySelector('[role="dialog"]'),"cancel shown");
 assert(!button("Cancelar atendimento")&&!button("Salvar prontuário"),"canceled record still editable");
 assert(document.body.textContent.includes("Comanda cancelada")&&document.body.textContent.includes("Atendimento criado por engano"),"cancellation result not shown");
 const cancelled=writes.find(w=>w.p.endsWith("/cancelar"));assert(cancelled.body.token==="a".repeat(64)&&cancelled.body.confirmouSemExecucao&&cancelled.body.motivo==="Atendimento criado por engano","cancel payload");layout();
 document.documentElement.dataset.clinicTest="pass";
}run().catch(fail);

