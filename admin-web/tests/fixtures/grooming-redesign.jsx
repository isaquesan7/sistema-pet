import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "../../src/context/AuthContext.jsx";
import BanhoTosaPage from "../../src/pages/BanhoTosaPage.jsx";
import PackagesPage from "../../src/pages/PackagesPage.jsx";
import { dateKey, shiftDay } from "../../src/components/GroomingDatePicker.jsx";
import api from "../../src/lib/api.js";
import { setStoredSession, setSelectedCompanyId } from "../../src/lib/storage.js";
import "../../src/index.css";

const permissions=["banho_tosa.gerenciar","agenda.gerenciar","organizacao.gerenciar","pdv.acessar","pacotes.gerenciar","clientes.criar","pets.criar","pets.visualizar"];
setStoredSession({accessToken:"synthetic-grooming",usuario:{empresas:[{id:"ci-company",organizacaoId:"ci-org",permissoes:permissions}],organizacoes:[{id:"ci-org"}]}},false);
setSelectedCompanyId("ci-company");
const today=dateKey(new Date());
const service={id:"bath",nome:"Banho para pequeno porte",tipo:"SERVICO",precoVenda:50};
const pet={id:"pet",nome:"Thor"};
const client={id:"tutor",nome:"Cliente Teste",pets:[pet]};
const professional={id:"worker",nome:"Profissional Teste",funcao:{nome:"Banhista"}};
const line={id:"line",itemCatalogoId:"bath",itemCatalogo:service,quantidade:1,valorUnitario:50};
const arrival=new Date(today+"T10:00:00").toISOString();
const appointment={id:"booking",pet,cliente:client,clienteId:client.id,petId:pet.id,profissional:professional,profissionalId:professional.id,inicio:arrival,fim:new Date(today+"T11:00:00").toISOString(),status:"CONFIRMADO",itens:[line],ordem:{id:"pending",numero:11,status:"AGUARDANDO",comanda:{numero:12,status:"ABERTA"}}};
const order={id:"order",numero:25,pet,cliente:client,petId:pet.id,profissional:professional,entrada:arrival,itens:[line],anexos:[],status:"EM_BANHO",comanda:{numero:14,status:"ABERTA"},agendamento:{status:"EM_ATENDIMENTO",inicio:arrival}};
let capacity={config:{banheiras:1,mesas:1,equipe:[{id:"worker",habilidades:["BANHO"]}],servicos:[{id:"bath",recursos:["BANHO"]}]},equipe:[professional],servicos:[service]};
const model={id:"model",nome:"Pacote mensal",valorPacote:180,ativo:true,tipo:"FIXO",validadeDias:30,itens:[{id:"mi",itemCatalogoId:"bath",itemCatalogo:service,quantidade:4}],_count:{compras:1}};
const pack={id:"pack",nome:model.nome,cliente:client,pet,tipo:"FIXO",status:"ATIVO",valorPacote:180,inicioValidade:today,fimValidade:shiftDay(today,30),itens:[{id:"credit",itemCatalogoId:"bath",itemCatalogo:service,quantidadeTotal:4,quantidadeConsumida:2,quantidadeReservada:0,saldoDisponivel:2,consumos:[]}]};
let writes=[];
const newClients=[];
api.defaults.adapter=async config=>{
 const path=config.url, method=config.method;
 let data;
 if(method!=="get"){
  const body=JSON.parse(config.data);writes.push({path,body});
  if(path==="/clientes"&&method==="post"){
   const saved={id:"quick-client-"+newClients.length,nome:body.nome,pets:[]};newClients.push(saved);
   return {data:{cliente:saved},status:201,statusText:"Created",headers:{},config};
  }
  if(path==="/pets"&&method==="post"){
   const saved={id:"quick-pet-"+writes.length,clienteId:body.clienteId,nome:body.nome,ativo:true};
   newClients.find(c=>c.id===body.clienteId)?.pets.push(saved);
   return {data:{pet:saved},status:201,statusText:"Created",headers:{},config};
  }
  if(path==="/banho-tosa/agenda/booking/checkin"&&method==="post"){
   order.checklistEntrada={...body.checklist,versao:1,registradoEm:arrival,usuarioNome:"Operador CI"};
   return {data:{ordem:order},status:201,statusText:"Created",headers:{},config};
  }
  if(path==="/banho-tosa/ordens/order/anexos/upload"&&method==="post"){
   const anexo={id:"attachment-ci",tipo:body.tipo,legenda:body.legenda,privado:true,arquivo:{nomeOriginal:body.nomeOriginal,mimeType:body.mimeType,tamanhoBytes:"8"},createdAt:arrival};
   order.anexos=[anexo];return {data:{anexo},status:201,statusText:"Created",headers:{},config};
  }
  throw Error("Unexpected write "+path);
 }
 const routes={"/banho-tosa/capacidade":capacity,"/clientes":[client,...newClients],"/pets/catalogos/especies":[{id:"dog",nome:"Canina"}],"/pets/catalogos/racas":[],"/catalogo/itens":[service],"/banho-tosa/profissionais":[professional],"/banho-tosa/resumo":{agendados:1,aguardando:0,emProducao:1,prontos:0},"/banho-tosa/agenda":[appointment],"/banho-tosa/ordens":[order],"/banho-tosa/creditos":[],"/pdv/comandas/central/vinculaveis":[],"/pacotes/modelos":[model],"/pacotes/clientes":[pack]};
 if(path==="/clientes/cep/40010000")data={dados:{cep:"40010000",logradouro:"Rua CI",bairro:"Centro",cidade:"Salvador",estado:"BA"}};
 else if(path==="/banho-tosa/ordens/order")data={ordem:order};
 else if(path==="/banho-tosa/ordens/order/anexos/attachment-ci/url")data={url:"https://files.example.invalid/file?signature=ci"};
 else if(path==="/pacotes/clientes/pack")data={pacote:pack};
 else if(path in routes)data={dados:routes[path]};
 else throw Error("Unexpected request "+path);
 return {data,status:200,statusText:"OK",headers:{},config};
};
const queryClient=new QueryClient({defaultOptions:{queries:{retry:false,staleTime:30000,refetchOnWindowFocus:false}}});
const root=createRoot(document.getElementById("root"));
function render(Page){root.render(<StrictMode><QueryClientProvider client={queryClient}><AuthProvider><Page/></AuthProvider></QueryClientProvider></StrictMode>);}
const fail=error=>{document.documentElement.dataset.careTest="fail";document.documentElement.dataset.careError=String(error?.stack||error);};
window.addEventListener("error",event=>fail(event.error||event.message));
window.addEventListener("unhandledrejection",event=>fail(event.reason));
const sleep=()=>new Promise(resolve=>setTimeout(resolve,35));
const until=async(fn,label)=>{for(let i=0;i<400;i++){const result=fn();if(result)return result;await sleep();}throw Error("Timeout: "+label+" | "+document.body.innerText.slice(0,700));};
function assert(condition,message){if(!condition)throw Error(message);}
const button=(text,scope=document)=>[...scope.querySelectorAll("button")].find(b=>b.textContent.trim()===text);
const dialog=()=>[...document.querySelectorAll('[role="dialog"]')].at(-1);
const labelled=(label,scope=document)=>scope.querySelector('[aria-label="'+label+'"]');
async function open(name,title){
 const control=await until(()=>{const b=button(name);return b&&!b.disabled&&b;},"enabled "+name);
 control.click();
 return until(()=>dialog()?.getAttribute("aria-label")===title&&dialog(),title);
}
async function close(){labelled("Fechar",dialog()).click();await until(()=>!dialog(),"dialog closed");}
function setSelect(el,val){el.value=val;el.dispatchEvent(new Event("change",{bubbles:true}));}
async function chooseCombo(el,label){
 assert(el?.getAttribute("role")==="combobox","custom combobox not present");
 el.focus();el.click();
 const items=await until(()=>document.querySelector(".pv-select-list")?.querySelectorAll('[role="option"]').length&&[...document.querySelectorAll(".pv-select-list [role='option']")],"visual options opened");
 const normalize=text=>text.replace(/\s+/g," ").trim();
 const opt=items.find(o=>normalize(o.textContent)===normalize(label));
 assert(opt&&opt.getBoundingClientRect().height>=35,"option not styled");
 opt.click();
 await until(()=>!document.querySelector(".pv-select-list")&&normalize(el.textContent).includes(normalize(label)),"custom option selected");
}
function inputValue(el,value){
 const proto=el.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
 Object.getOwnPropertyDescriptor(proto,"value").set.call(el,value);
 el.dispatchEvent(new Event("input",{bubbles:true}));
}
async function quickRegister(parent){
 labelled("Cadastrar novo tutor",parent).click();
 const tutorDialog=await until(()=>dialog()?.getAttribute("aria-label")==="Novo cliente"&&dialog(),"quick tutor opened");
 const fields=[...tutorDialog.querySelectorAll("input")];
 const previousClientWrites=writes.filter(w=>w.path==="/clientes").length;
 const document=previousClientWrites===0?"52998224725":"11144477735";
 inputValue(fields[0],"Tutor Rápido CI");
 button("Cadastrar cliente",tutorDialog).click();
 await until(()=>tutorDialog.textContent.includes("Confira os campos destacados"),"mandatory identity and contact validation");
 assert(writes.filter(w=>w.path==="/clientes").length===previousClientWrites,"incomplete customer was submitted");
 inputValue(fields[1],document);inputValue(fields[2],"1990-04-02");
 inputValue(fields[3],"abc71988624423");inputValue(fields[5],`ci-${previousClientWrites}@example.invalid`);
 inputValue(labelled("CEP",tutorDialog),"40010000");
 await until(()=>tutorDialog.textContent.includes("CEP localizado")&&[...tutorDialog.querySelectorAll("input")].some(x=>x.value==="Rua CI"),"automatic CEP lookup filled address");
 assert(fields[1].value.replace(/\D/g,"")===document&&fields[3].value==="(71) 98862-4423","document/phone mask missing");
 button("Cadastrar cliente",tutorDialog).click();
 await until(()=>dialog()===parent&&parent.querySelector('[role="combobox"][aria-label="Tutor"],[role="combobox"][aria-label="Cliente"]')?.textContent.includes("Tutor Rápido CI"),"new tutor auto-selected");
 labelled("Cadastrar novo pet",parent).click();
 const petDialog=await until(()=>dialog()?.getAttribute("aria-label")==="Novo pet"&&dialog(),"quick pet opened");
 inputValue(petDialog.querySelector("input"),"Pet Rápido CI");
 const species=await until(()=>[...petDialog.querySelectorAll("select")].find(x=>[...x.options].some(o=>o.value==="dog")),"species loaded");
 setSelect(species,"dog");
 button("Cadastrar pet",petDialog).click();
 await until(()=>dialog()===parent&&parent.querySelector('[role="combobox"][aria-label="Pet"]')?.textContent.includes("Pet Rápido CI"),"new pet auto-selected");
}
function fillChecklist(scope){
 const rows=[...scope.querySelectorAll(".pv-intake-question")];
 assert(rows.length===9,"nine checklist questions required");
 for(const [i,row] of rows.entries())row.querySelector(`input[value="${i===0?"sim":"nao"}"]`).click();
}
function checkModal(){
 const body=dialog().querySelector(".modal-card__body"), header=dialog().querySelector(".modal-card__header");
 assert(header.querySelector(".pv-care-modal-icon"),"modal icon absent");
 const field=body.querySelector('.pv-select-trigger,input:not([type=checkbox]):not([type=radio]):not([type=file]),textarea');
 if(field)assert(parseFloat(getComputedStyle(field).fontSize)>=13&&field.getBoundingClientRect().height>=40,"unstyled form control");
 const rect=dialog().getBoundingClientRect();
 assert(rect.left>=-1&&rect.right<=innerWidth+1,"dialog horizontal overflow");
}
async function run(){
 render(BanhoTosaPage);
 await until(()=>labelled("Configurar capacidade")&&!labelled("Configurar capacidade").disabled&&button("Novo agendamento")&&!button("Novo agendamento").disabled&&document.querySelector(".grooming-appointment-card"),"agenda loaded");
 assert(document.querySelector(".pv-operation-hero")&&getComputedStyle(document.querySelector(".grooming-summary-card")).backgroundImage==="none","standard operations header and white KPI cards");
 assert(!document.querySelector(".pv-cap-summary"),"capacity summary still visible");
 assert(button("Novo agendamento").nextElementSibling===labelled("Configurar capacidade"),"gear not adjacent to new appointment");
 assert(document.querySelectorAll(".grooming-summary-card[data-tone]").length===4,"missing KPI tones");
 labelled("Configurar capacidade").click();
 await until(()=>dialog()?.getAttribute("aria-label")==="Capacidade de atendimento","capacity");
 checkModal();
 assert(dialog().querySelectorAll('input[type="checkbox"]').length===6,"capacity switches missing");
 await close();
 document.querySelector(".pv-care-date-trigger").click();
 await until(()=>document.querySelector(".pv-care-calendar"),"calendar opened");
 assert(document.querySelectorAll("[data-day]").length===42,"incomplete calendar");
 document.querySelector('[data-day="'+shiftDay(today,1)+'"]').click();
 await until(()=>!document.querySelector(".pv-care-calendar")&&document.querySelector(".pv-care-date-trigger").textContent.includes(new Date(shiftDay(today,1)+"T12:00:00").toLocaleDateString("pt-BR")),"date changed");
 labelled("Dia anterior").click();
 await until(()=>document.querySelector(".pv-care-date-trigger").textContent.includes(new Date(today+"T12:00:00").toLocaleDateString("pt-BR")),"previous day");
 const modal=await open("Novo agendamento","Novo agendamento");
 checkModal();
 assert(labelled("Cadastrar novo pet",modal).disabled,"pet registration enabled without tutor");
 await quickRegister(modal);
 const tutorCombo=modal.querySelector('[role="combobox"][aria-label="Tutor"]');
 await chooseCombo(tutorCombo,"Cliente Teste");
 const petCombo=modal.querySelector('[role="combobox"][aria-label="Pet"]');
 petCombo.focus();petCombo.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowDown",bubbles:true}));
 await until(()=>document.querySelector(".pv-select-list"),"keyboard opens list");
 petCombo.dispatchEvent(new KeyboardEvent("keydown",{key:"End",bubbles:true}));
 await sleep();
 petCombo.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));
 await until(()=>petCombo.textContent.includes("Thor")&&!document.querySelector(".pv-select-list"),"keyboard selects pet");
 await chooseCombo(modal.querySelector('[role="combobox"][aria-label="Serviço"]'),"Banho para pequeno porte — R$ 50,00");
 button("Adicionar",modal).click();
 await until(()=>modal.querySelectorAll(".pv-direct-service-row").length===2,"added service");
 labelled("Remover serviço",modal).click();
 await until(()=>modal.querySelectorAll(".pv-direct-service-row").length===1,"removed service");
 await close();
 const direct=await open("Atendimento imediato","Nova ordem de serviço");
 checkModal();assert(direct.querySelector(".pv-service-command"),"command selector missing");
 assert(labelled("Cadastrar novo tutor",direct)&&labelled("Cadastrar novo pet",direct),"quick registration missing on immediate service");
 assert(!direct.querySelector(".pv-intake"),"checklist visible before pet selection");
 await chooseCombo(direct.querySelector('[role="combobox"][aria-label="Tutor"]'),"Cliente Teste");
 await chooseCombo(direct.querySelector('[role="combobox"][aria-label="Pet"]'),"Thor");
 await until(()=>direct.querySelector(".pv-intake"),"immediate checklist visible");
 assert(button("Abrir ordem de serviço",direct).disabled,"immediate accepted missing checklist");
 await chooseCombo(direct.querySelector('[role="combobox"][aria-label="Serviço"]'),"Banho para pequeno porte — R$ 50,00");
 fillChecklist(direct);await until(()=>direct.querySelector(".pv-intake-description-field textarea"),"conditional allergy description");
 assert(button("Abrir ordem de serviço",direct).disabled,"affirmative description not required");
 inputValue(direct.querySelector(".pv-intake-question textarea"),"Alergia CI");
 await until(()=>!button("Abrir ordem de serviço",direct).disabled,"immediate checklist accepted");
 await close();
 const checkin=await open("Check-in","Fazer check-in");checkModal();
 assert(button("Confirmar entrada",checkin).disabled,"missing checklist accepted");
 fillChecklist(checkin);
 await until(()=>checkin.querySelector(".pv-intake-question textarea"),"checkin condition");
 assert(button("Confirmar entrada",checkin).disabled,"empty affirmative detail accepted");
 inputValue(checkin.querySelector(".pv-intake-question textarea"),"Alergia CI");
 await until(()=>!button("Confirmar entrada",checkin).disabled,"valid checklist");
 button("Confirmar entrada",checkin).click();
 await until(()=>dialog()?.getAttribute("aria-label")?.includes("OS #25"),"registered checkin");
 assert(writes.some(w=>w.path.endsWith("/checkin")&&w.body.checklist.alergico===true&&w.body.checklist.alergiaDescricao==="Alergia CI"),"checkin payload missing");
 assert(dialog().textContent.includes("Alergia CI")&&!dialog().querySelector('.pv-intake input[type="radio"]'),"OS must show read-only registered checklist");
 await close();
 button("Produção").click();
 await until(()=>document.querySelectorAll(".grooming-column").length===5&&document.querySelector(".pv-care-order-link"),"production columns");
 document.querySelector(".pv-care-order-link").click();
 await until(()=>dialog()?.getAttribute("aria-label")?.includes("OS #25"),"OS detail");checkModal();
 const os=dialog();
 assert(os.querySelector(".pv-os-summary")?.children.length===4,"OS summary");
 if(innerWidth>=1000)assert(os.getBoundingClientRect().width>=900,"OS is still narrow");
 const fileInput=labelled("Selecionar arquivo da OS",os);
 const dt=new DataTransfer();dt.items.add(new File([new Uint8Array([137,80,78,71,13,10,26,10])],"entrada.png",{type:"image/png"}));
 fileInput.files=dt.files;fileInput.dispatchEvent(new Event("change",{bubbles:true}));
 await until(()=>button("Adicionar anexo",os)&&!button("Adicionar anexo",os).disabled,"attachment selected");
 button("Adicionar anexo",os).click();
 await until(()=>labelled("Abrir entrada.png",os),"attachment persisted");
 assert(writes.some(w=>w.path.endsWith("/anexos/upload")&&w.body.base64==="iVBORw0KGgo="&&w.body.nomeOriginal==="entrada.png"),"invalid upload payload");
 let opened="";const originalOpen=window.open;
 window.open=()=>({opener:window,location:{replace:url=>{opened=url;}},close(){}});
 try{labelled("Abrir entrada.png",os).click();await until(()=>opened.includes("signature=ci"),"signed link opened");}finally{window.open=originalOpen;}
 assert(os.querySelector(".pv-select-trigger"),"attachment type uses shared visual control");
 await close();
 button("Cancelar atendimento").click();
 await until(()=>dialog()?.getAttribute("aria-label")==="Cancelar atendimento","cancel after checkin");
 assert(button("Confirmar cancelamento",dialog()).disabled,"reason not required");checkModal();await close();
 // Synthetic fixtures exercise appearance and existing interaction only.
 render(PackagesPage);
 await until(()=>document.querySelector(".package-table--clients")&&button("Novo pacote de cliente"),"client packages");
 assert(document.querySelectorAll(".package-summary-card[data-tone]").length===4,"package KPI tones");
 const packageModal=await open("Novo pacote de cliente","Novo pacote de cliente");checkModal();assert(packageModal.querySelector('[aria-controls="package-model-options"]'),"model selector missing");
 assert(labelled("Cadastrar novo tutor",packageModal)&&labelled("Cadastrar novo pet",packageModal),"quick controls missing in package modal");
 await quickRegister(packageModal);await close();
 labelled("Detalhes")?.click(); // older markup uses title
 if(!dialog())document.querySelector('button[title="Detalhes"]').click();
 await until(()=>dialog()?.getAttribute("aria-label")==="Pacote mensal","package detail");checkModal();
 await until(()=>button("Consumir crédito",dialog()),"detail actions");
 button("Consumir crédito",dialog()).click();
 await until(()=>dialog()?.getAttribute("aria-label")==="Consumir crédito","consume modal");checkModal();await close();
 button("Modelos").click();await until(()=>button("Novo modelo")&&document.querySelector(".package-table"),"models");
 await open("Novo modelo","Novo modelo de pacote");checkModal();button("Adicionar item",dialog()).click();
 await until(()=>dialog().querySelector(".package-item-edit-row"),"model item editor");await close();
 assert(writes.length===6&&writes.every(w=>["/clientes","/pets","/banho-tosa/agenda/booking/checkin","/banho-tosa/ordens/order/anexos/upload"].includes(w.path)),"unexpected financial write");
 assert(document.documentElement.dataset.careTest!=="fail","browser error");
 document.documentElement.dataset.careTest="pass";
}
run().catch(fail);

