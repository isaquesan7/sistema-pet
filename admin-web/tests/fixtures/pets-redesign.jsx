import React,{StrictMode} from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {AuthProvider} from "../../src/context/AuthContext.jsx";
import PetsPage from "../../src/pages/PetsPage.jsx";
import api from "../../src/lib/api.js";
import {setStoredSession,setSelectedCompanyId} from "../../src/lib/storage.js";
import "../../src/index.css";

const permissions=["pets.visualizar","pets.criar","pets.editar","clientes.visualizar","clientes.criar"];
setStoredSession({accessToken:"synthetic-pets",usuario:{empresas:[{id:"ci-company",organizacaoId:"ci-org",permissoes:permissions}],organizacoes:[{id:"ci-org"}]}},false);
setSelectedCompanyId("ci-company");
const tutor={id:"tutor",nome:"Tutor inicial",whatsapp:"71999999999"},farTutor={id:"far",nome:"Tutor remoto",whatsapp:"71988888888"};
const species={id:"dog",nome:"Cão"};
let pet={id:"pet",nome:"Thor",clienteId:tutor.id,cliente:tutor,especieId:species.id,especie:species,sexo:"MACHO",pesos:[{peso:5.7}],alergias:"Preserve me",doencasPreexistentes:"Preserve illness",observacoes:"Original"};
const writes=[],reads=[];
api.defaults.adapter=async config=>{
 const path=config.url,method=config.method,params=config.params||{};let data;
 if(method==="get"){
  reads.push({path,params});
  if(path==="/pets")data={dados:[pet],paginacao:{total:21,paginas:2,pagina:params.pagina}};
  else if(path==="/pets/pet")data={pet};
  else if(path==="/pets/catalogos/especies")data={dados:[species]};
  else if(path==="/pets/catalogos/racas")data={dados:[]};
  else if(path==="/clientes"){
   const found=params.busca==="Tutor remoto"?[farTutor]:params.busca?[]:params.pagina===2?[farTutor]:[tutor];
   data={dados:found,paginacao:{total:params.busca?found.length:101,paginas:params.busca?Math.ceil(found.length/30):4}};
  }else throw Error("Unexpected read "+path);
 }else{
  const body=JSON.parse(config.data);writes.push({path,method,body});
  if(path==="/clientes")data={cliente:{id:"new-tutor",nome:body.nome,pets:[]}};
  else if(path==="/pets")data={pet:{id:"new-pet",...body}};
  else if(path==="/pets/pet"&&method==="patch"){pet={...pet,...body};data={pet};}
  else if(path==="/pets/pet/pesos")data={peso:{id:"weight",...body}};
  else throw Error("Unexpected write "+path);
 }
 return {data,status:200,statusText:"OK",headers:{},config};
};
const qc=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false,staleTime:30000}}});
createRoot(document.getElementById("root")).render(<StrictMode><QueryClientProvider client={qc}><AuthProvider><PetsPage/></AuthProvider></QueryClientProvider></StrictMode>);
const fail=e=>{document.documentElement.dataset.petsTest="fail";document.documentElement.dataset.petsError=String(e?.stack||e);};
window.addEventListener("error",e=>fail(e.error||e.message));window.addEventListener("unhandledrejection",e=>fail(e.reason));
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
const until=async(fn,label)=>{for(let i=0;i<400;i++){const x=fn();if(x)return x;await new Promise(r=>setTimeout(r,30));}throw Error("Timeout: "+label+" | "+document.body.innerText.slice(0,1500));};
const btn=(text,scope=document)=>[...scope.querySelectorAll("button")].find(b=>b.textContent.trim()===text);
const labelled=(label,scope=document)=>scope.querySelector('[aria-label="'+label+'"]');
const dialog=()=>[...document.querySelectorAll('[role="dialog"]')].at(-1);
const inputValue=(el,value)=>{const p=el.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,"value").set.call(el,value);el.dispatchEvent(new Event("input",{bubbles:true}));};
const keyboard=(el,key)=>el.dispatchEvent(new KeyboardEvent("keydown",{key,bubbles:true,cancelable:true}));
const field=(scope,label)=>[...scope.querySelectorAll("label")].find(x=>x.querySelector(".form-field__label")?.textContent===label)?.querySelector("input");
async function run(){
 await until(()=>labelled("Editar Thor"),"pet list");
 assert(document.querySelectorAll(".pv-directory-metric").length===3,"directory metrics");
 labelled("Próxima página").click();await until(()=>reads.some(r=>r.path==="/pets"&&r.params.pagina===2),"server pet pagination");
 btn("Novo pet").click();const parent=await until(()=>dialog()?.getAttribute("aria-label")==="Novo pet"&&dialog(),"pet drawer");
 const rect=parent.getBoundingClientRect();assert(parent.classList.contains("pv-drawer")&&Math.abs(rect.right-innerWidth)<2&&rect.left>=-1,"drawer anchored to right");
 assert(!parent.textContent.includes("Saúde e manejo")&&!parent.textContent.includes("Alergias"),"clinical sections removed");
 const tutorInput=labelled("Tutor",parent);await until(()=>document.activeElement===parent||parent.contains(document.activeElement),"drawer focus established");tutorInput.focus();tutorInput.click();await until(()=>tutorInput.getAttribute("aria-expanded")==="true","tutor dropdown opened");await until(()=>parent.querySelector('[role="option"]')?.textContent.includes("Tutor inicial"),"initial tutor list");
 labelled("Próximos tutores",parent).click();await until(()=>parent.querySelector('[role="option"]')?.textContent.includes("Tutor remoto"),"tutor pagination");
 inputValue(tutorInput,"Tutor remoto");await until(()=>reads.some(r=>r.path==="/clientes"&&r.params.busca==="Tutor remoto")&&parent.querySelector('[role="option"]')?.textContent.includes("Tutor remoto"),"search beyond first page");
 keyboard(tutorInput,"ArrowDown");await until(()=>tutorInput.getAttribute("aria-activedescendant"),"active result");keyboard(tutorInput,"Enter");await until(()=>parent.textContent.includes("Tutor vinculado")&&tutorInput.value==="Tutor remoto","keyboard selection");
 inputValue(tutorInput,"No match");await until(()=>parent.textContent.includes("Nenhum tutor encontrado"),"no match");
 assert(!parent.textContent.includes("Tutor vinculado"),"stale selection cleared");
 const name=field(parent,"Nome *");inputValue(name,"Pet CI");
 const select=await until(()=>[...parent.querySelectorAll("select")].find(s=>[...s.options].some(o=>o.value==="dog")),"species");
 select.value="dog";select.dispatchEvent(new Event("change",{bubbles:true}));
 inputValue(labelled("Observações",parent),"Note preserved");
 btn("Cadastrar pet",parent).click();await until(()=>parent.textContent.includes("Selecione um tutor da lista"),"tutor must be selected");
 assert(!writes.some(w=>w.path==="/pets"),"unselected tutor saved");
 labelled("Cadastrar novo tutor",parent).click();const nested=await until(()=>dialog()?.getAttribute("aria-label")==="Novo cliente"&&dialog(),"quick tutor dialog");
 const fields=[...nested.querySelectorAll("input")];inputValue(fields[0],"Novo tutor CI");inputValue(fields[1],"52998224725");inputValue(fields[2],"1990-04-02");inputValue(fields[3],"71988624423");inputValue(fields[5],"ci@example.invalid");
 btn("Cadastrar cliente",nested).click();await until(()=>dialog()===parent&&tutorInput.value==="Novo tutor CI","new tutor selected");
 assert(name.value==="Pet CI"&&select.value==="dog"&&labelled("Observações",parent).value==="Note preserved","pet draft lost");
 btn("Cadastrar pet",parent).click();await until(()=>!dialog(),"pet created");
 const created=writes.find(w=>w.path==="/pets");assert(created.body.clienteId==="new-tutor"&&created.body.nome==="Pet CI"&&created.body.observacoes==="Note preserved"&&!Object.hasOwn(created.body,"alergias"),"create payload");
 labelled("Editar Thor").click();const edit=await until(()=>dialog()?.getAttribute("aria-label")==="Editar pet"&&dialog(),"edit drawer");
 assert(!labelled("Cadastrar novo tutor",edit)&&labelled("Tutor",edit).disabled,"existing tutor locked");
 inputValue(field(edit,"Nome *"),"Thor atualizado");
 btn("Salvar alterações",edit).click();await until(()=>!dialog()&&labelled("Editar Thor atualizado"),"pet updated");
 const patched=writes.find(w=>w.method==="patch");assert(!Object.hasOwn(patched.body,"clienteId")&&!Object.hasOwn(patched.body,"alergias")&&!Object.hasOwn(patched.body,"doencasPreexistentes")&&pet.alergias==="Preserve me","clinical data lost");
 labelled("Registrar peso de Thor atualizado").click();const weight=await until(()=>dialog()?.getAttribute("aria-label").startsWith("Registrar peso")&&dialog(),"weight modal");
 assert(weight.textContent.includes("5,7 kg"),"previous weight missing");
 inputValue(field(weight,"Peso (kg) *"),"6.2");btn("Registrar peso",weight).click();await until(()=>!dialog(),"weight saved");
 assert(writes.find(w=>w.path==="/pets/pet/pesos")?.body.peso===6.2,"weight payload");
 document.documentElement.dataset.petsTest="pass";
}
run().catch(fail);
