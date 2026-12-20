import React, {useState} from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {AuthProvider,useAuth} from "../../src/context/AuthContext.jsx";
import {setStoredSession,setSelectedCompanyId} from "../../src/lib/storage.js";
import api from "../../src/lib/api.js";
import SupportPage from "../../src/pages/SupportPage.jsx";
import "../../src/index.css";

const alpha = {id:"support-a",organizacaoId:"org-a",nomeFantasia:"Empresa A"};
const beta = {id:"support-b",organizacaoId:"org-b",nomeFantasia:"Empresa B"};
setStoredSession({accessToken:"ci",usuario:{id:"gestor-ci",superAdmin:true,empresas:[alpha,beta],organizacoes:[{id:"org-a"},{id:"org-b"}]}},false);
setSelectedCompanyId(alpha.id);
const tickets = [
 {id:"ticket-a",org:"support-a",organizationName:"Organização Alpha",subject:"Acesso ao sistema",category:"ACESSO",status:"AGUARDANDO_CLIENTE",createdAt:"2026-12-18T12:00:00Z",updatedAt:"2026-12-19T12:00:00Z",messages:[{id:"m1",isStaff:false,authorName:"Gestor CI",body:"Não consegui entrar.",createdAt:"2026-12-18T12:00:00Z"},{id:"m2",isStaff:true,authorName:"Analista CI",body:"Pode tentar novamente?\n"+"X".repeat(240),createdAt:"2026-12-19T12:00:00Z"}]},
 {id:"ticket-b",org:"support-a",organizationName:"Organização Alpha",subject:"Relatório financeiro",category:"FINANCEIRO",status:"RESOLVIDO",createdAt:"2026-12-17T12:00:00Z",updatedAt:"2026-12-18T12:00:00Z",messages:[]},
 {id:"ticket-c",org:"support-b",organizationName:"Organização Beta",subject:"Chamado confidencial Beta",category:"GERAL",status:"ABERTO",createdAt:"2026-12-19T12:00:00Z",updatedAt:"2026-12-19T12:00:00Z",messages:[]}
];
let failReply = true, failOpen = false;
const calls = [];
api.defaults.adapter = async config => {
 const method=config.method.toUpperCase(), platform=config.url.startsWith("/saas/plataforma/suporte"), base=platform?"/saas/plataforma/suporte":"/saas/suporte";
 const org=config.headers["X-Empresa-Id"], body=typeof config.data==="string"?JSON.parse(config.data):config.data;
 const path=config.url.slice(base.length).split("/").filter(Boolean);
 calls.push({method,url:config.url,body,org});
 const visible=tickets.filter(t=>platform||t.org===org);
 const response=data=>({data,status:200,statusText:"OK",headers:{},config});
 if(!path.length&&method==="GET")return response({dados:visible.map(({messages:_messages,org:_org,...t})=>t)});
 if(!path.length&&method==="POST"&&!platform){
  if(failOpen)throw Error("Falha de abertura CI");
  const id="new-ticket";
  tickets.unshift({id,org,organizationName:"Organização Alpha",subject:body.subject,category:body.category,status:"ABERTO",createdAt:"2026-12-20T12:00:00Z",updatedAt:"2026-12-20T12:00:00Z",messages:[{id:"mnew",isStaff:false,authorName:"Gestor CI",body:body.body,createdAt:"2026-12-20T12:00:00Z"}]});
  return response({id});
 }
 const ticket=visible.find(t=>t.id===path[0]);if(!ticket)throw Error("Fora do escopo");
 if(path.length===1&&method==="GET")return response({dados:{id:ticket.id,subject:ticket.subject,status:ticket.status,messages:ticket.messages.map(m=>({...m}))}});
 if(path[1]==="respostas"&&method==="POST"){
  if(failReply){failReply=false;throw Error("Falha de resposta CI");}
  ticket.messages.push({id:"r"+ticket.messages.length,isStaff:platform,authorName:platform?"Analista CI":"Gestor CI",body:body.body,createdAt:"2026-12-20T13:00:00Z"});
  ticket.status=platform?"AGUARDANDO_CLIENTE":"EM_ANALISE";return response({success:true});
 }
 if(platform&&path[1]==="status"&&method==="PATCH"){ticket.status=body.status;return response({success:true});}
 throw Error("Unexpected "+method+" "+config.url);
};
function Harness(){const {selectCompany}=useAuth();const [platform,setPlatform]=useState(false);return <><div><button onClick={()=>selectCompany(beta.id)}>Trocar organização CI</button><button onClick={()=>selectCompany(alpha.id)}>Voltar organização CI</button><button onClick={()=>setPlatform(x=>!x)}>Alternar console CI</button></div><SupportPage platform={platform}/></>}
const qc=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false,staleTime:0}}});
createRoot(document.getElementById("root")).render(<QueryClientProvider client={qc}><AuthProvider><Harness/></AuthProvider></QueryClientProvider>);
const assert=(v,msg)=>{if(!v)throw Error(msg);};
const until=async(fn,label)=>{for(let i=0;i<250;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,40));}throw Error("Timeout "+label);};
const byText=(text,root=document)=>[...root.querySelectorAll("button")].find(x=>x.textContent.trim()===text&&x.getClientRects().length);
const visible=sel=>[...document.querySelectorAll(sel)].find(x=>x.getClientRects().length);
const click=async(text,root=document)=>{const b=await until(()=>byText(text,root),text);assert(!b.disabled,text+" disabled");b.click();};
const ticket=async(text)=>await until(()=>[...document.querySelectorAll(".pv-support-ticket")].find(x=>x.textContent.includes(text)&&x.getClientRects().length),text);
const input=(el,value)=>{const setter=Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,"value").set;setter.call(el,value);el.dispatchEvent(new Event("input",{bubbles:true}));};
const overflow=()=>assert(document.documentElement.scrollWidth<=innerWidth+1,"Horizontal overflow "+document.documentElement.scrollWidth+" / "+innerWidth);
const back=()=>{const button=visible(".pv-support-back")||visible(".pv-support-close");assert(button,"missing back");button.click();};
const choose=async (label,option)=>{const trigger=await until(()=>document.querySelector('[aria-label="'+label+'"][role="combobox"]'),label);trigger.click();
 const el=await until(()=>[...document.querySelectorAll('[role="option"]')].find(x=>x.textContent.trim()===option),option);el.click();};
async function run(){
 await ticket("Acesso ao sistema"); overflow();
 assert(!document.body.textContent.includes("Chamado confidencial Beta"),"organization leaked");
 const search=document.querySelector('[aria-label="Buscar chamados"]');input(search,"relatorio");
 await until(()=>document.querySelectorAll(".pv-support-ticket").length===1,"accent-insensitive search");
 document.querySelector('[aria-label="Limpar busca"]')?.click();
 await until(()=>document.querySelectorAll(".pv-support-ticket").length===2,"clear search");
 await choose("Filtrar categoria","Acesso");
 await until(()=>document.querySelectorAll(".pv-support-ticket").length===1,"category filter");
 await choose("Filtrar categoria","Categorias");
 await choose("Filtrar situação","Resolvido");await ticket("Relatório financeiro");
 assert(document.querySelectorAll(".pv-support-ticket").length===1,"status filter");
 await choose("Filtrar situação","Todos os status");
 document.querySelectorAll(".pv-support-metric")[2].click();
 await until(()=>document.querySelectorAll(".pv-support-ticket").length===1,"metric status filter");
 document.querySelectorAll(".pv-support-metric")[2].click();
 (await ticket("Acesso ao sistema")).click();
 await until(()=>document.querySelectorAll(".pv-support-message").length===2,"messages");
 assert(document.querySelector('[data-author-role="client"]').classList.contains("is-own"),"client alignment");
 assert(document.querySelector('[data-author-role="staff"]').classList.contains("is-other"),"staff alignment");
 assert(document.querySelectorAll(".pv-support-day").length===2,"date grouping");
 assert(!document.querySelector(".pv-support-status-editor"),"customer must not manage status");
 overflow();
 const reply=document.querySelector("#pv-support-reply");input(reply,"Obrigado pela resposta");
 await click("Enviar resposta");await until(()=>document.body.textContent.includes("Falha de resposta CI"),"failed reply");
 assert(reply.value==="Obrigado pela resposta","draft lost on failure");
 await click("Enviar resposta");await until(()=>document.querySelectorAll(".pv-support-message").length===3,"reply");
 assert(reply.value==="","reply not cleared");
 back();await ticket("Acesso ao sistema");
 await click("Novo chamado");
 const modal=await until(()=>document.querySelector('[role="dialog"][aria-label="Novo chamado"]'),"new modal");
 assert(byText("Abrir chamado",modal).disabled,"empty form allowed");
 input(modal.querySelector("input"),"Problema técnico CI");input(modal.querySelector("textarea"),"Descrição detalhada CI");
 await choose("Categoria do chamado","Problema técnico");
 failOpen=true;await click("Abrir chamado",modal);await until(()=>modal.textContent.includes("Falha de abertura CI"),"open failure");
 assert(modal.querySelector("textarea").value==="Descrição detalhada CI","lost description");
 failOpen=false;await click("Abrir chamado",modal);
 await until(()=>document.querySelector(".pv-support-thread-title h2")?.textContent==="Problema técnico CI","open ticket");
 await until(()=>document.querySelector(".pv-support-bubble")?.textContent.includes("Descrição detalhada CI"),"initial message");
 assert(calls.some(c=>c.method==="POST"&&c.url==="/saas/suporte"&&c.body.category==="ERRO"),"create category");
 overflow();
 await click("Trocar organização CI");
 await ticket("Chamado confidencial Beta");
 assert(!document.querySelector(".pv-support-thread-title")&&!document.body.textContent.includes("Problema técnico CI"),"stale selected ticket after scope change");
 await click("Alternar console CI");
 await ticket("Problema técnico CI");
 assert(!byText("Novo chamado"),"platform should not open tenant ticket");
 (await ticket("Problema técnico CI")).click();
 await until(()=>document.querySelector(".pv-support-status-editor"),"staff status controls");
 assert(document.querySelector('[data-author-role="client"]').classList.contains("is-other"),"platform client alignment");
 await choose("Situação do chamado","Resolvido");
 await click("Salvar status");
 await until(()=>document.querySelector(".pv-support-thread-actions")?.textContent.includes("Resolvido"),"status change");
 input(document.querySelector("#pv-support-reply"),"Resposta da equipe CI");
 await click("Enviar resposta");
 await until(()=>document.querySelector('[data-author-role="staff"]')?.classList.contains("is-own"),"platform staff alignment");
 assert(calls.some(c=>c.method==="PATCH"&&c.url==="/saas/plataforma/suporte/new-ticket/status"&&c.body.status==="RESOLVIDO"),"platform status request");
 overflow();
}
run().then(()=>document.documentElement.dataset.supportTest="pass").catch(e=>{document.documentElement.dataset.supportError=e.stack||String(e);document.documentElement.dataset.supportTest="fail";});
