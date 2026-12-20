import React from "react";
import {createRoot} from "react-dom/client";
import {MemoryRouter,Routes,Route,useLocation,useNavigate} from "react-router-dom";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import PetServiceHubPage from "../../src/pages/PetServiceHubPage.jsx";
import ConsultorioPage from "../../src/pages/ConsultorioPage.jsx";
import {AuthProvider} from "../../src/context/AuthContext.jsx";
import api from "../../src/lib/api.js";
import {setStoredSession,setSelectedCompanyId,getSelectedCompanyId} from "../../src/lib/storage.js";
import "../../src/index.css";
const company={id:"clinic-ci",organizacaoId:"org-ci",nomeFantasia:"Clínica CI",tipo:"LOJA_CONSULTORIO",permissoes:["consultorio.acessar","consultorio.prontuario","pets.visualizar","pets.editar"]};
const grooming={id:"groom-ci",organizacaoId:"org-ci",nomeFantasia:"Estética CI",tipo:"BANHO_TOSA",permissoes:["banho_tosa.acessar","pets.visualizar"]};
setStoredSession({accessToken:"synthetic",usuario:{empresas:[company,grooming],organizacoes:[{id:"org-ci",modulos:["CONSULTORIO","BANHO_TOSA"]}]}},false);setSelectedCompanyId(company.id);
const now=new Date().toISOString(),client={id:"client-ci",nome:"Tutor fora da primeira página",ativo:true};
let pet={id:"pet-ci",clienteId:client.id,cliente:client,nome:"Paciente CI",ativo:true,especie:{nome:"Canino"},raca:{nome:"SRD"},sexo:"MACHO",alergias:"Alergia CI",observacoes:"Nota inicial",pesos:[{id:"old-weight",peso:10,data:now}]};
const row={id:"old-ci",petId:pet.id,status:"FINALIZADO",createdAt:now,queixaPrincipal:"Avaliação de rotina",veterinario:{nome:"Veterinário CI"},_count:{prescricoes:1}},second={...row,id:"second-ci",queixaPrincipal:"Atendimento anterior"};
const writes=[],reads=[];
api.defaults.adapter=async config=>{
 const path=config.url,method=config.method;let data;reads.push({path,method,params:config.params});
 if(method==="get"){
  if(path==="/pets/pet-ci")data={pet};
  else if(path==="/consultorio/pets/pet-ci/historico")data={dados:[config.params?.pagina===2?second:row],total:16,pagina:config.params?.pagina||1,limite:15};
  else if(path==="/clientes")data={dados:[]};
  else if(path==="/catalogo/itens")data={dados:[]};
  else if(path==="/consultorio/resumo")data={dados:{total:1}};
  else if(path==="/consultorio/profissionais")data={dados:[]};
  else if(path==="/consultorio/atendimentos")data={dados:[]};
  else if(path==="/consultorio/agenda")data={dados:{atendimentos:[],config:null,bloqueios:[],ocupacoesExternas:[]}};
  else if(path==="/banho-tosa/pets/pet-ci/resumo")data={dados:{agendamentos:[],ordens:[],pacotes:[]}};
  else if(path.includes("/checklist"))data={dados:[],total:0};
  else throw Error("unexpected GET "+path);
 }else{
  const body=JSON.parse(config.data||"{}");writes.push({path,method,body});
  if(path==="/pets/pet-ci/pesos"&&method==="post"){pet={...pet,pesos:[{id:"new-weight",peso:body.peso,data:now,observacao:body.observacao},...pet.pesos]};data={peso:pet.pesos[0]};}
  else if(path==="/pets/pet-ci"&&method==="patch"){pet={...pet,...body};data={pet};}
  else throw Error("unexpected write "+path);
 }
 return {data,status:200,statusText:"OK",headers:{},config};
};
const hub="/clientes/client-ci/pets/pet-ci/clinica";
function FixtureNavigation(){const nav=useNavigate(),location=useLocation();return <div><button onClick={()=>nav(hub)}>Teste: retornar</button><button onClick={()=>nav("/clientes/wrong/pets/pet-ci/clinica")}>Teste: tutor incorreto</button><span id="route">{location.pathname}</span></div>;}
function DetailRoute(){return <p>Ficha de teste</p>;}
const qc=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});
createRoot(document.getElementById("root")).render(<MemoryRouter initialEntries={[hub]}><QueryClientProvider client={qc}><AuthProvider><FixtureNavigation/><Routes><Route path="/clientes/:id/pets/:petId/:area" element={<PetServiceHubPage/>}/><Route path="/consultorio" element={<ConsultorioPage/>}/><Route path="/consultorio/atendimentos/:atendimentoId/:aba?" element={<DetailRoute/>}/></Routes></AuthProvider></QueryClientProvider></MemoryRouter>);
const assert=(v,m)=>{if(!v)throw Error(m)};
const until=async(fn,label)=>{for(let i=0;i<300;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,40));}throw Error("Timeout: "+label+" "+document.body.innerText.slice(0,1200));};
const button=(label,root=document)=>[...(root?.querySelectorAll("button")||[])].find(b=>b.textContent.trim()===label);
const tile=label=>[...document.querySelectorAll(".pv-ph-action")].find(b=>b.querySelector("strong")?.textContent===label);
const dialog=()=>document.querySelector('[role="dialog"]');
const field=(label,root=dialog())=>[...(root?.querySelectorAll("label")||[])].find(l=>l.textContent.includes(label))?.querySelector("input,textarea");
function input(el,val){Object.getOwnPropertyDescriptor(el.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,"value").set.call(el,val);el.dispatchEvent(new Event("input",{bubbles:true}));}
const layout=()=>assert(document.documentElement.scrollWidth<=innerWidth+2,"horizontal overflow");
const fail=e=>{document.documentElement.dataset.petHubTest="fail";document.documentElement.dataset.petHubError=String(e?.stack||e);};
window.addEventListener("error",e=>fail(e.error||e.message));window.addEventListener("unhandledrejection",e=>fail(e.reason));
async function run(){
 await until(()=>document.querySelector(".pv-ph-visit"),"history");assert(document.body.innerText.includes("Alergia CI"),"allergy missing");assert(document.querySelectorAll(".pv-ph-action").length===12,"shortcuts missing");layout();
 const initialHistoryReads=reads.filter(r=>r.path.includes("/historico")).length;
 button("Teste: tutor incorreto").click();await until(()=>document.body.innerText.includes("Pet não pertence"),"ownership denied");assert(!document.querySelector(".pv-ph"),"wrong tutor revealed pet");assert(reads.filter(r=>r.path.includes("/historico")).length===initialHistoryReads,"history queried for wrong tutor");
 button("Teste: retornar").click();await until(()=>tile("Receitas"),"return hub");
 document.querySelector('[aria-label="Próxima página"]').click();await until(()=>document.querySelector(".pv-ph-visit")?.textContent.includes("Atendimento anterior"),"page 2");
 tile("Receitas").click();await until(()=>dialog()?.querySelector(".pv-ph-visit"),"prescription picker");layout();dialog().querySelector(".pv-ph-visit").click();
 await until(()=>document.querySelector("#route").textContent==="/consultorio/atendimentos/old-ci/prescricoes","correct route");button("Teste: retornar").click();await until(()=>tile("Peso"),"return weight");
 tile("Peso").click();await until(()=>field("Peso atual"),"weight field");input(field("Peso atual"),"12,5");input(field("Observação"),"Pesagem");await until(()=>button("Registrar peso",dialog())?.disabled===false,"weight valid");button("Registrar peso",dialog()).click();await until(()=>!dialog()&&document.body.innerText.includes("12,5 kg"),"saved weight");assert(writes[0].path==="/pets/pet-ci/pesos"&&writes[0].body.peso===12.5,"weight payload");
 tile("Observações").click();await until(()=>field("Observações"),"note field");input(field("Observações"),"Nota atualizada");await until(()=>button("Salvar observações",dialog())?.disabled===false,"note valid");button("Salvar observações",dialog()).click();await until(()=>!dialog()&&document.body.innerText.includes("Nota atualizada"),"saved note");assert(JSON.stringify(writes[1].body)===JSON.stringify({observacoes:"Nota atualizada"}),"unsafe note payload");
 tile("Atendimento clínico").click();await until(()=>dialog()?.getAttribute("aria-label")==="Novo atendimento","prefilled modal");await until(()=>dialog().querySelector('select[aria-label="Tutor"]')?.value===client.id&&dialog().querySelector('select[aria-label="Pet"]')?.value===pet.id,"verified prefill");layout();assert(writes.length===2,"prefill wrote prematurely");
 button("Cancelar",dialog()).click();button("Teste: retornar").click();await until(()=>tile("Banho e tosa"),"grooming shortcut");tile("Banho e tosa").click();await until(()=>dialog(),"company switch modal");assert(getSelectedCompanyId()===company.id,"company switched without confirmation");button("Trocar CNPJ e abrir",dialog()).click();await until(()=>document.querySelector("#route").textContent.endsWith("/banho-tosa")&&getSelectedCompanyId()===grooming.id,"grooming route");
 await until(()=>document.body.innerText.includes("Próximos agendamentos"),"grooming hub");layout();document.documentElement.dataset.petHubTest="pass";
}
run().catch(fail);
