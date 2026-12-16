import React,{StrictMode} from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {AuthProvider} from "../../src/context/AuthContext.jsx";
import CatalogPage from "../../src/pages/CatalogPage.jsx";
import api from "../../src/lib/api.js";
import {setStoredSession,setSelectedCompanyId} from "../../src/lib/storage.js";
import "../../src/index.css";
setStoredSession({accessToken:"synthetic-catalog",usuario:{empresas:[{id:"ci-company",organizacaoId:"ci-org",permissoes:["catalogo.visualizar","catalogo.gerenciar"]}],organizacoes:[{id:"ci-org"}]}},false);
setSelectedCompanyId("ci-company");
const productCategory={id:"feed",nome:"Rações"},serviceCategory={id:"bath",nome:"Banho"};
const history={id:"history",precoVenda:18,custoReferencia:12,markupPercentual:50,margemBrutaPercentual:33.3333,createdAt:"2026-12-16T12:00:00Z",usuario:{nome:"Operador CI"}};
const originalProduct={id:"product",tipo:"PRODUTO",nome:"Ração CI",categoriaId:productCategory.id,categoria:productCategory,custoReferencia:12,precoVenda:18,markupPercentual:50,margemBrutaPercentual:33.3333,ativo:true,codigoInterno:"SKU-01",produto:{unidade:"QUILOGRAMA",marca:"Marca CI",estoqueMinimo:2.5,controlaEstoque:true,controlaLote:true,controlaValidade:true},historicosPreco:[history]};
const originalService={id:"service",tipo:"SERVICO",nome:"Banho CI",categoriaId:serviceCategory.id,categoria:serviceCategory,custoReferencia:0,precoVenda:50,markupPercentual:null,margemBrutaPercentual:100,ativo:true,servico:{duracaoMinutos:40,geraComissao:true,percentualComissao:20,permiteAgendamento:true,exigePet:true,exigeProfissional:true},historicosPreco:[{...history,id:"service-hist",precoVenda:50,custoReferencia:0,markupPercentual:null,margemBrutaPercentual:100}]};
let entries=[originalProduct,...Array.from({length:20},(_,i)=>({...originalProduct,id:"other-"+i,nome:"Produto "+i,categoriaId:null,categoria:null,historicosPreco:[]})),originalService];
const reads=[],writes=[];let failEdit=false;
api.defaults.adapter=async config=>{
 const path=config.url,method=config.method,params=config.params||{};let data;
 if(method==="get"){
  reads.push({path,params});
  if(path==="/catalogo/itens")data={dados:entries.filter(x=>x.tipo===params.tipo&&(params.ativo===undefined||x.ativo===params.ativo)&&(!params.busca||x.nome.toLowerCase().includes(params.busca.toLowerCase())||x.codigoInterno?.includes(params.busca)))};
  else if(path==="/catalogo/categorias")data={dados:params.tipo==="PRODUTO"?[productCategory]:[serviceCategory]};
  else if(path.startsWith("/catalogo/itens/")){if(failEdit)throw Error("Detalhe indisponível");data={item:entries.find(x=>x.id===path.split("/").at(-1))};}
  else throw Error("Unexpected read "+path);
 }else{
  const body=JSON.parse(config.data);writes.push({method,path,body});
  if(method==="post"){const item={id:"created-"+writes.length,...body,markupPercentual:50,margemBrutaPercentual:33.33};entries.push(item);data={item};}
  else if(method==="patch"){const id=path.split("/").at(-1);entries=entries.map(x=>x.id===id?{...x,...body}:x);data={item:entries.find(x=>x.id===id)};}
  else throw Error("Unexpected write "+path);
 }
 return{data,status:200,statusText:"OK",headers:{},config};
};
const qc=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false,staleTime:30000}}});
createRoot(document.getElementById("root")).render(<StrictMode><QueryClientProvider client={qc}><AuthProvider><CatalogPage/></AuthProvider></QueryClientProvider></StrictMode>);
const fail=e=>{document.documentElement.dataset.catalogTest="fail";document.documentElement.dataset.catalogError=String(e?.stack||e);};
window.addEventListener("error",e=>fail(e.error||e.message));window.addEventListener("unhandledrejection",e=>fail(e.reason));
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
const until=async(fn,label)=>{for(let i=0;i<400;i++){const x=fn();if(x)return x;await new Promise(r=>setTimeout(r,30));}throw Error("Timeout: "+label+" | "+document.body.innerText.slice(0,1700));};
const btn=(text,scope=document)=>[...scope.querySelectorAll("button")].find(b=>b.textContent.trim()===text);
const labelled=(label,scope=document)=>scope.querySelector('[aria-label="'+label+'"]');
const dialog=()=>[...document.querySelectorAll('[role="dialog"]')].at(-1);
const inputValue=(el,value)=>{const p=el.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,"value").set.call(el,value);el.dispatchEvent(new Event("input",{bubbles:true}));};
const field=(scope,label)=>[...scope.querySelectorAll("label")].find(x=>x.querySelector(".form-field__label")?.textContent===label)?.querySelector("input,textarea");
const select=(scope,label,value)=>{const el=scope.querySelector('select[aria-label="'+label+'"]');assert(el,"select "+label);el.value=value;el.dispatchEvent(new Event("change",{bubbles:true}));};
const checkbox=(scope,label)=>[...scope.querySelectorAll(".pv-catalog-check")].find(x=>x.querySelector("strong")?.textContent===label)?.querySelector("input");
function checkDrawer(d){
 const rect=d.getBoundingClientRect();assert(d.classList.contains("pv-drawer")&&Math.abs(rect.right-innerWidth)<2&&rect.left>=-1,"drawer anchored right");
 const body=d.querySelector(".modal-card__body");assert(body.scrollWidth<=body.clientWidth+2,"drawer has horizontal overflow");
 const footer=d.querySelector(".modal-card__footer").getBoundingClientRect();assert(footer.bottom<=innerHeight+2&&footer.top>=0,"footer outside viewport: "+JSON.stringify({bottom:footer.bottom,top:footer.top,innerHeight,drawerBottom:rect.bottom}));
}
async function run(){
 await until(()=>labelled("Editar Ração CI"),"product list");
 assert(document.querySelectorAll(".pv-directory-metric").length===3,"summary missing");
 assert(document.querySelectorAll("tbody tr").length===20,"first page");
 labelled("Próxima página").click();await until(()=>document.querySelectorAll("tbody tr").length===1,"second page");
 await until(()=>document.querySelector('select[aria-label="Filtrar categoria"] option[value="feed"]'),"product categories");select(document,"Filtrar categoria","feed");await until(()=>document.querySelectorAll("tbody tr").length===1&&labelled("Editar Ração CI"),"category filter");
 btn("Limpar filtros").click();await until(()=>document.querySelectorAll("tbody tr").length===20,"clear category");
 inputValue(labelled("Buscar no catálogo"),"SKU-01");await until(()=>reads.some(r=>r.path==="/catalogo/itens"&&r.params.busca==="SKU-01"),"server search");
 btn("Limpar filtros").click();await until(()=>labelled("Editar Ração CI"),"clear search");
 btn("Novo produto").click();let d=await until(()=>dialog()?.getAttribute("aria-label")==="Novo produto"&&dialog(),"new product drawer");checkDrawer(d);
 assert(d.textContent.includes("Produto e estoque")&&!d.textContent.includes("Configurações do serviço"),"wrong sections");
 inputValue(field(d,"Nome *"),"Produto novo CI");inputValue(field(d,"Custo (R$)"),"10");await until(()=>field(d,"Custo (R$)").value==="10","cost entered");
 inputValue(field(d,"Markup sobre custo (%)"),"50");await until(()=>Number(field(d,"Preço de venda (R$)").value)===15,"markup recalculates price");
 assert(d.querySelector(".pv-catalog-pricing").textContent.includes("33,33%"),"gross margin");
 inputValue(field(d,"Preço de venda (R$)"),"20");await until(()=>Number(field(d,"Markup sobre custo (%)").value)===100,"price recalculates markup");
 select(d,"Categoria","feed");select(d,"Unidade","QUILOGRAMA");inputValue(field(d,"Estoque mínimo"),"2.5");inputValue(field(d,"Marca"),"Marca nova");
 checkbox(d,"Controlar lote").click();checkbox(d,"Controlar validade").click();
 await until(()=>checkbox(d,"Controlar validade").checked,"stock flags");
 btn("Cadastrar produto",d).click();await until(()=>!dialog(),"product saved");
 const created=writes.find(x=>x.method==="post");assert(created?.body.tipo==="PRODUTO"&&created.body.precoVenda===20&&created.body.custoReferencia===10&&created.body.categoriaId==="feed"&&created.body.produto.unidade==="QUILOGRAMA"&&created.body.produto.estoqueMinimo===2.5&&created.body.produto.controlaLote&&created.body.produto.controlaValidade&&!Object.hasOwn(created.body,"servico"),"product payload");
 failEdit=true;labelled("Editar Ração CI").click();await until(()=>document.body.textContent.includes("Detalhe indisponível"),"edit failure");assert(!dialog(),"partial edit not prevented");failEdit=false;
 labelled("Editar Ração CI").click();d=await until(()=>dialog()?.getAttribute("aria-label")==="Editar produto"&&dialog(),"edit product");checkDrawer(d);
 assert(d.textContent.includes("Histórico de precificação")&&d.textContent.includes("Operador CI"),"price history missing");
 inputValue(field(d,"Nome *"),"Ração CI atualizada");btn("Salvar alterações",d).click();await until(()=>!dialog()&&labelled("Editar Ração CI atualizada"),"product updated");
 const patch=writes.find(x=>x.method==="patch");assert(!Object.hasOwn(patch.body,"tipo")&&patch.body.produto.unidade==="QUILOGRAMA"&&patch.body.produto.controlaValidade&&patch.body.precoVenda===18,"edit didn't preserve existing product");
 btn("Serviços").click();await until(()=>labelled("Editar Banho CI")&&btn("Novo serviço"),"service list");
 btn("Novo serviço").click();d=await until(()=>dialog()?.getAttribute("aria-label")==="Novo serviço"&&dialog(),"new service");checkDrawer(d);
 assert(d.textContent.includes("Configurações do serviço")&&!d.textContent.includes("Produto e estoque"),"wrong service sections");
 assert(field(d,"Comissão (%)").disabled,"commission should be disabled");
 inputValue(field(d,"Nome *"),"Serviço novo CI");inputValue(field(d,"Preço de venda (R$)"),"50");inputValue(field(d,"Duração estimada (min)"),"55");
 checkbox(d,"Gera comissão").click();await until(()=>!field(d,"Comissão (%)").disabled,"commission enabled");
 inputValue(field(d,"Comissão (%)"),"12.5");checkbox(d,"Exige profissional").click();checkbox(d,"Permite agendamento").click();checkbox(d,"Item ativo").click();
 await until(()=>!checkbox(d,"Item ativo").checked,"inactive chosen");
 await until(()=>d.querySelector('select[aria-label="Categoria"] option[value="bath"]'),"service categories");select(d,"Categoria","bath");btn("Cadastrar serviço",d).click();await until(()=>!dialog(),"service saved");
 const sc=writes.find(x=>x.body.tipo==="SERVICO");assert(sc.body.precoVenda===50&&sc.body.ativo===false&&sc.body.servico.duracaoMinutos===55&&sc.body.servico.percentualComissao===12.5&&sc.body.servico.exigeProfissional&&!sc.body.servico.permiteAgendamento&&!Object.hasOwn(sc.body,"produto"),"service payload");
 select(document,"Filtrar situação","INATIVOS");await until(()=>labelled("Editar Serviço novo CI"),"inactive filter");
 select(document,"Filtrar situação","ATIVOS");await until(()=>labelled("Editar Banho CI"),"active filter");
 labelled("Editar Banho CI").click();d=await until(()=>dialog()?.getAttribute("aria-label")==="Editar serviço"&&dialog(),"edit service");checkDrawer(d);
 assert(d.textContent.includes("Histórico de precificação")&&Number(field(d,"Comissão (%)").value)===20,"service history or commission lost");
 checkbox(d,"Gera comissão").click();await until(()=>field(d,"Comissão (%)").disabled,"commission disabled again");
 btn("Salvar alterações",d).click();await until(()=>!dialog(),"service updated");
 const sp=writes.find(x=>x.path==="/catalogo/itens/service");assert(sp.body.servico.percentualComissao===null&&sp.body.servico.duracaoMinutos===40&&sp.body.servico.exigeProfissional&&!Object.hasOwn(sp.body,"tipo"),"service edit payload");
 document.documentElement.dataset.catalogTest="pass";
}
run().catch(fail);
