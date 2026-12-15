import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "../../src/context/AuthContext.jsx";
import PackagesPage from "../../src/pages/PackagesPage.jsx";
import api from "../../src/lib/api.js";
import { setStoredSession, setSelectedCompanyId } from "../../src/lib/storage.js";
import "../../src/index.css";

const model = (id, nome, valorPacote, quantidade, ativo = true) => ({
 id, nome, valorPacote, ativo, tipo:"FIXO", validadeDias:30, itens:[{
  id:id+"-item", itemCatalogoId:"bath", quantidade,
  itemCatalogo:{id:"bath", nome:"Banho", tipo:"SERVICO", precoVenda:"50"}
 }], _count:{compras:0}
});
const models=[model("first","Pacote A","90.00",2),model("second","Pacote B","180.00",4),model("third","Modelo inativo","50",1,false)];
const clients=[{id:"tutor",nome:"Cliente Teste",pets:[{id:"pet",nome:"Pet Teste"}]}];
setStoredSession({accessToken:"synthetic-browser-test",usuario:{empresas:[{id:"ci-company",organizacaoId:"ci-org",permissoes:["pacotes.gerenciar"]}],organizacoes:[{id:"ci-org"}]}},false);
setSelectedCompanyId("ci-company");
const writes=[];
api.defaults.adapter=async config=>{
 const path=config.url;
 if(config.method==="post"){
  writes.push({path,body:JSON.parse(config.data)});
  if(path!=="/pacotes/clientes")throw Error("Unexpected write "+path);
  return {data:{success:true,pacote:{id:"synthetic-package"}},status:201,statusText:"Created",headers:{},config};
 }
 const data={"/pacotes/modelos":models,"/pacotes/clientes":[],"/catalogo/itens":[{id:"bath",nome:"Banho",tipo:"SERVICO",precoVenda:"50"}],"/clientes":clients};
 if(!(path in data))throw Error("Unexpected request "+path);
 return {data:{success:true,dados:data[path]},status:200,statusText:"OK",headers:{},config};
};
const fail=error=>{document.documentElement.dataset.packagePickerTest="fail";document.documentElement.dataset.packagePickerError=String(error?.stack||error);};
window.addEventListener("error",event=>fail(event.error||event.message));
window.addEventListener("unhandledrejection",event=>fail(event.reason));
const queryClient=new QueryClient({defaultOptions:{queries:{retry:false,staleTime:30000,refetchOnWindowFocus:false}}});
// Seed the real query cache with the same disposable API responses. This
// regression exercises the modal interaction, not network initialization.
queryClient.setQueryData(["package-models","ci-company"],models);
queryClient.setQueryData(["package-clients","ci-org"],clients);
queryClient.setQueryData(["client-packages","ci-company"],[]);
queryClient.setQueryData(["package-catalog","ci-company"],[{id:"bath",nome:"Banho",tipo:"SERVICO",precoVenda:"50"}]);
createRoot(document.getElementById("root")).render(<StrictMode><QueryClientProvider client={queryClient}><AuthProvider><PackagesPage/></AuthProvider></QueryClientProvider></StrictMode>);
const until=async (fn, label)=>{
 for(let i=0;i<400;i++){const value=fn();if(value)return value;await new Promise(r=>setTimeout(r,30));}
 throw Error("Timeout: "+label+"; "+JSON.stringify({buttons:[...document.querySelectorAll("button")].map(b=>({text:b.textContent.trim(),disabled:b.disabled})).slice(0,12),modal:!!form(),picker:!!picker(),queries:queryClient.getQueryCache().getAll().map(q=>({key:q.queryKey,status:q.state.status,error:q.state.error?.message}))}));
};
function assert(condition,label){if(!condition)throw Error(label);}
const form=()=>document.getElementById("package-sale-form");
const button=(scope, text)=>[...scope.querySelectorAll("button")].find(b=>b.textContent.trim()===text);
const picker=()=>form()?.querySelector('[aria-controls="package-model-options"]');
const option=id=>form()?.querySelector('[data-model-id="'+id+'"]');
function setSelect(el,value){el.value=value;el.dispatchEvent(new Event("change",{bubbles:true}));}
async function selectModel(id, expectedName, expectedPrice, quantity){
 picker().click();
 await until(()=>picker().getAttribute("aria-expanded")==="true","options opened");
 assert(option(id)?.getClientRects().length>0,"option not visible");
 assert(!option("third"),"inactive model selectable");
 option(id).click();
 await until(()=>picker()?.textContent.includes(expectedName)&&picker().getAttribute("aria-expanded")==="false","selection changed");
 assert(form().querySelector(".package-model-preview").textContent.includes(quantity+"× Banho"),"credits not refreshed");
 assert(Number(form().querySelector('input[type=number]').value)===expectedPrice,"price not refreshed");
 assert(form().querySelectorAll("select")[0].value==="tutor","client lost");
 assert(form().querySelectorAll("select")[1].value==="pet","pet lost");
 assert(form().querySelector('input[type=date]').value===window.testInitialDate,"start date lost");
 assert(writes.length===0,"selection triggered write");
 assert(document.documentElement.dataset.packagePickerTest!=="fail","browser error");
}
async function run(){
 await until(()=>{const btn=button(document,"Novo pacote de cliente");return btn&&!btn.disabled&&queryClient.getQueryData(["package-models","ci-company"])?.length===3&&queryClient.getQueryData(["package-clients","ci-org"])?.length===1;},"initial queries and enabled new-package button");
 // Wait for initial model query by using the modal and its loaded options.
 button(document,"Novo pacote de cliente").click();
 await until(()=>picker()&&!picker().disabled&&form()?.querySelectorAll("select")[0]?.options.length>1,"modal picker and client options rendered");
 setSelect(form().querySelectorAll("select")[0],"tutor");
 await until(()=>form().querySelectorAll("select")[1]?.options.length===2,"pet available");
 setSelect(form().querySelectorAll("select")[1],"pet");
 await until(()=>form().querySelectorAll("select")[1].value==="pet","pet selected");
 window.testInitialDate=form().querySelector('input[type=date]').value;
 await selectModel("second","Pacote B",180,4);
 await selectModel("first","Pacote A",90,2);
 await selectModel("second","Pacote B",180,4);
 form().requestSubmit();
 await until(()=>writes.length===1,"package submitted");
 const body=writes[0].body;
 assert(body.modeloId==="second"&&body.clienteId==="tutor"&&body.petId==="pet"&&body.valorPacote===180,"wrong submitted model/customer/price");
 await until(()=>!form(),"modal closed");
 assert(document.documentElement.dataset.packagePickerTest!=="fail","browser error");
 document.documentElement.dataset.packagePickerTest="pass";
}
run().catch(fail);
