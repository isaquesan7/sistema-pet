import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import {MemoryRouter} from "react-router-dom";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import ClinicalServices from "../../src/components/ClinicalServices.jsx";
import {AuthProvider} from "../../src/context/AuthContext.jsx";
import api from "../../src/lib/api.js";
import {setStoredSession,setSelectedCompanyId} from "../../src/lib/storage.js";
import "../../src/index.css";
import "../../src/care-redesign.css";
const company={id:"service-ci",organizacaoId:"ci-org",nomeFantasia:"Empresa CI",tipo:"LOJA_CONSULTORIO",permissoes:["consultorio.exames","consultorio.prontuario"]};
setStoredSession({accessToken:"synthetic-service",usuario:{id:"vet",empresas:[company],organizacoes:[{id:"ci-org"}]}},false);setSelectedCompanyId(company.id);
const now=new Date().toISOString();
const current={id:"visit-ci",status:"EM_ATENDIMENTO",pet:{nome:"Paciente CI"},exames:[],procedimentos:[{id:"consult",itemCatalogo:{nome:"Consulta CI"},quantidade:1,valorUnitario:80,realizadoEm:now}]};
const exam={id:"exam",nome:"Hemograma CI",precoVenda:40},proc={id:"proc",nome:"Curativo CI",precoVenda:25};
let updateDetail,writes=[],recorded=null,procedureReads=0;
api.defaults.adapter=async config=>{
 const p=config.url,m=config.method;let data;
 if(m==="get"&&p.endsWith("/contexto"))data={dados:{servicos:p.includes("/exames/")?[exam]:++procedureReads>=3?[proc]:[]}};
 else if(m==="post"){
  const body=JSON.parse(config.data);writes.push({p,body});
  const command={id:"command",numero:7,status:"ABERTA"};
  if(p.endsWith("/exames")){
   if(!recorded){
    const linked={id:"linked",itemCatalogo:{nome:exam.nome},quantidade:1,valorUnitario:40,comandaItemId:"line",comandaItem:{id:"line",status:"ATIVO",valorTotal:40},exameVinculado:{id:"exam-row"}};
    recorded={id:"exam-row",nome:exam.nome,status:"SOLICITADO",solicitadoEm:now,procedimento:linked};
    updateDetail(d=>({...d,comanda:command,exames:[recorded],procedimentos:[...d.procedimentos,linked]}));
    throw Error("simulated lost HTTP response");
   }
   data={exame:recorded};
  }else if(p.endsWith("/procedimentos")){
   const row={id:"proc-row",itemCatalogo:{nome:proc.nome},quantidade:body.quantidade,valorUnitario:25,comandaItemId:"line-2",comandaItem:{status:"ATIVO"},realizadoEm:now};
   updateDetail(d=>({...d,procedimentos:[...d.procedimentos,row]}));data={procedimento:row};
  }else throw Error("unexpected POST "+p);
 }else if(m==="patch"&&p.endsWith("/exames/exam-row")){
  const body=JSON.parse(config.data);writes.push({p,body});
  recorded={...recorded,...body};updateDetail(d=>({...d,exames:[recorded]}));data={exame:recorded};
 }else throw Error("unexpected "+m+" "+p);
 return {data,status:200,statusText:"OK",headers:{},config};
};
const qc=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});
function Fixture(){const[kind,setKind]=useState("EXAME"),[detail,setDetail]=useState(current);updateDetail=setDetail;return <main style={{padding:12}}><button onClick={()=>setKind("PROCEDIMENTO")}>Procedimentos</button><button onClick={()=>setDetail(d=>({...d,status:"FINALIZADO"}))}>Finalizar</button><ClinicalServices key={kind} kind={kind} detail={detail} companyId={company.id} orgId="ci-org" canEdit refresh={async()=>{}}/></main>}
createRoot(document.getElementById("root")).render(<MemoryRouter><QueryClientProvider client={qc}><AuthProvider><Fixture/></AuthProvider></QueryClientProvider></MemoryRouter>);
const assert=(v,m)=>{if(!v)throw Error(m)};
const until=async(fn,label)=>{for(let i=0;i<300;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,40))}throw Error("Timeout: "+label+" "+document.body.innerText.slice(0,1500))};
const button=label=>[...document.querySelectorAll("button")].find(b=>b.textContent.trim()===label);
const enabled=label=>{const b=button(label);return b&&!b.disabled&&b};
const field=label=>[...document.querySelectorAll(".form-field")].find(x=>x.querySelector(".form-field__label")?.textContent===label)?.querySelector("input,textarea");
const fill=(label,value)=>{const el=field(label);assert(el,"missing field "+label);const proto=el.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,"value").set.call(el,value);el.dispatchEvent(new Event("input",{bubbles:true}));};
const select=async(label,option)=>{const el=await until(()=>[...document.querySelectorAll("[role=combobox]")].find(x=>x.getAttribute("aria-label")===label&&!x.disabled),"select "+label);el.scrollIntoView({block:"center"});el.click();const target=await until(()=>[...document.querySelectorAll("[role=option]")].find(x=>x.textContent.includes(option)),"option "+option);target.click();};
const layout=()=>assert(document.documentElement.scrollWidth<=innerWidth+2,"horizontal overflow");
const fail=e=>{document.documentElement.dataset.serviceTest="fail";document.documentElement.dataset.serviceError=String(e?.stack||e)};
window.addEventListener("error",e=>fail(e.error||e.message));window.addEventListener("unhandledrejection",e=>fail(e.reason));
async function run(){
 (await until(()=>enabled("Solicitar exame"),"open exam")).click();
 await until(()=>button("Lançar na comanda"),"modal");
 assert(button("Lançar na comanda").disabled,"empty selection enabled");
 await select("Serviço · exame *","Hemograma CI");layout();
 (await until(()=>enabled("Lançar na comanda"),"selected")).click();
 await until(()=>document.body.innerText.includes("evitar duplicidade"),"ambiguous write");
 (await until(()=>enabled("Lançar na comanda"),"retry")).click();
 await until(()=>document.body.innerText.includes("Exame solicitado e lançado na comanda."),"exam recorded");
 assert(writes.length===2&&JSON.stringify(writes[0].body)===JSON.stringify(writes[1].body),"retry changed key/payload");
 assert(writes[0].body.precoEsperado===40&&!Object.hasOwn(writes[0].body,"quantidade"),"wrong exam contract");
 (await until(()=>enabled("Atualizar exame"),"edit exam")).click();
 await select("Status","Resultado disponível");fill("Resultado","Laudo CI");
 (await until(()=>enabled("Salvar resultado"),"save result")).click();
 await until(()=>document.body.innerText.includes("Resultado do exame atualizado."),"result saved");
 assert(writes[2].body.status==="RESULTADO_DISPONIVEL"&&writes[2].body.resultadoTexto==="Laudo CI","result payload");
 button("Procedimentos").click();await until(()=>enabled("Adicionar procedimento"),"procedure tab");
 assert(!document.body.innerText.includes("Hemograma CI")&&document.body.innerText.includes("Consulta CI"),"exam duplicated or consultation lost");
 button("Adicionar procedimento").click();await until(()=>document.body.innerText.includes("Nenhum serviço ativo da categoria procedimento"),"empty procedure category");
 assert(button("Lançar na comanda").disabled,"empty catalog write enabled");button("Atualizar lista").click();
 await select("Serviço · procedimento *","Curativo CI");fill("Quantidade *","0.5");await until(()=>button("Lançar na comanda")?.disabled,"fractional stopped");fill("Quantidade *","2");
 (await until(()=>enabled("Lançar na comanda"),"valid quantity")).click();
 await until(()=>document.body.innerText.includes("Procedimento registrado e lançado na comanda."),"procedure recorded");assert(writes[3].body.quantidade===2&&writes[3].body.precoEsperado===25,"procedure payload");layout();
 button("Finalizar").click();await until(()=>!button("Adicionar procedimento")&&document.body.innerText.includes("Atendimento encerrado"),"closed");
 document.documentElement.dataset.serviceTest="pass";
}run().catch(fail);
