import React,{StrictMode} from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import TimeClockPage from "../../src/pages/TimeClockPage.jsx";
import {AuthProvider} from "../../src/context/AuthContext.jsx";
import api from "../../src/lib/api.js";
import {setStoredSession,setSelectedCompanyId} from "../../src/lib/storage.js";
import "../../src/index.css";
const company={id:"point-ci",organizacaoId:"point-org",nomeFantasia:"Empresa CI",tipo:"LOJA_CONSULTORIO",permissoes:["ponto.gerenciar","ponto.registrar","ponto.aprovar_ajustes","ponto.fechamento"]};
setStoredSession({accessToken:"point-synthetic",usuario:{empresas:[company],organizacoes:[{id:"point-org",modulos:["PONTO"]}]}},false);setSelectedCompanyId(company.id);
const employee={id:"person-ci",nome:"Equipe CI",status:"ATIVO",funcao:{nome:"Recepção"},empresas:[{empresaId:company.id,ativo:true}]};
const registered=new Date().toISOString();
const record={id:"record-ci",tipo:"ENTRADA",registradoEm:registered,origem:"WEB",ajustes:[]};
let records=[],adjustments=[],writes=[];
api.defaults.adapter=async config=>{
 const p=config.url,method=config.method;let data;
 if(method==="get"){
  if(p==="/funcionarios")data={dados:[employee]};
  else if(p.endsWith("/ponto/status"))data={tiposPermitidos:records.length?["INICIO_PAUSA","SAIDA"]:["ENTRADA"],ultimoRegistro:records.at(-1)};
  else if(p.endsWith("/ponto/registros"))data={dados:[...records]};
  else if(p==="/funcionarios/ponto/fechamento")data={competencia:config.params.competencia,competenciaAtual:new Date().toISOString().slice(0,7),resumo:{funcionarios:1,fechados:0,minutosTrabalhados:120,minutosPrevistos:480,saldoBancoCompetencia:-360,divergencias:1,ajustesPendentes:0},funcionarios:[{funcionario:employee,statusFechamento:"ABERTO",minutosPrevistos:480,minutosTrabalhados:120,minutosExtras:0,minutosAtraso:0,faltas:0,saldoBancoCompetencia:-360,saldoBancoAcumulado:-360,divergencias:[],ajustesPendentes:0,prontoParaFechar:false,dias:[]}]};
  else if(p==="/funcionarios/ponto/ajustes")data={dados:[...adjustments]};
  else throw Error("unexpected "+p);
 }else{
  const body=JSON.parse(config.data);writes.push({p,body});
  if(p.endsWith("/ponto/bater")){records=[record];data={};}
  else if(p.endsWith("/registros/record-ci/ajustes")){adjustments=[{id:"adjust-ci",registro:{funcionario:employee,tipo:"ENTRADA"},horarioAnterior:registered,horarioNovo:body.horarioNovo,motivo:body.motivo}];data={};}
  else if(p.endsWith("/ajustes/adjust-ci/analisar")){adjustments=[];data={};}
  else throw Error("unexpected write "+p);
 }
 return {data,status:200,statusText:"OK",headers:{},config};
};
const qc=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});
createRoot(document.getElementById("root")).render(<StrictMode><QueryClientProvider client={qc}><AuthProvider><TimeClockPage/></AuthProvider></QueryClientProvider></StrictMode>);
const assert=(v,m)=>{if(!v)throw Error(m)};
const until=async(fn,label)=>{for(let i=0;i<300;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,40))}throw Error("Timeout: "+label+" "+document.body.innerText.slice(0,1500))};
const button=(label,root=document)=>[...root.querySelectorAll("button")].find(b=>b.textContent.trim()===label);
const dialog=()=>document.querySelector('[role="dialog"]');
const fail=e=>{document.documentElement.dataset.pointTest="fail";document.documentElement.dataset.pointError=String(e?.stack||e)};
window.addEventListener("error",e=>fail(e.error||e.message));window.addEventListener("unhandledrejection",e=>fail(e.reason));
const layout=()=>{assert(document.documentElement.scrollWidth<=innerWidth+2,"page horizontal overflow");assert(parseFloat(getComputedStyle(document.querySelector(".pv-operation-hero h1")).fontSize)>=25,"small hero")};
async function run(){
 await until(()=>button("Registrar entrada")&&!button("Registrar entrada").disabled,"entry enabled");
 layout();assert(button("Registrar saída").disabled,"illegal initial punch");assert(document.querySelector(".point-heading-clock strong").textContent.includes(":"),"clock missing");
 button("Registrar entrada").click();await until(()=>document.querySelector(".point-timeline-row"),"entry record");assert(writes[0].body.tipo==="ENTRADA","entry payload");
 document.querySelector('[title="Solicitar ajuste"]').click();let d=await until(dialog,"request dialog");
 assert(d.querySelector(".modal-card__footer"),"fixed dialog footer");
 const reason=d.querySelector("textarea");Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value").set.call(reason,"Teste de ajuste isolado");reason.dispatchEvent(new Event("input",{bubbles:true}));
 button("Enviar para aprovação",d).click();await until(()=>!dialog(),"request saved");
 button("Fechamento mensal").click();await until(()=>document.querySelector(".point-month-table tbody tr"),"monthly data");layout();
 assert(button("Fechar competência").disabled,"current month closure allowed");
 document.querySelector('[title="Ver espelho mensal"]').click();d=await until(dialog,"monthly details");assert(d.querySelector(".point-month-detail-summary"),"detail summary");button("Fechar",d).click();await until(()=>!dialog(),"close detail");
 button("Ajustes pendentes").click();await until(()=>button("Aprovar"),"pending adjustment");layout();button("Aprovar").click();d=await until(dialog,"approve dialog");button("Aprovar ajuste",d).click();await until(()=>!dialog()&&document.body.textContent.includes("Nenhum ajuste pendente"),"approved adjustment");
 assert(writes.at(-1).body.decisao==="APROVAR","approval payload");document.documentElement.dataset.pointTest="pass";
}run().catch(fail);
