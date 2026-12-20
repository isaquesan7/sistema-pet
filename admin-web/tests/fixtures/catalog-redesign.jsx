import React,{StrictMode} from "react";
import {createRoot} from "react-dom/client";
import {MemoryRouter,Routes,Route} from "react-router-dom";
import StockPage from "../../src/pages/StockPage.jsx";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {AuthProvider} from "../../src/context/AuthContext.jsx";
import CatalogPage from "../../src/pages/CatalogPage.jsx";
import api from "../../src/lib/api.js";
import {setStoredSession,setSelectedCompanyId} from "../../src/lib/storage.js";
import "../../src/index.css";
setStoredSession({accessToken:"synthetic-catalog",usuario:{empresas:[{id:"ci-company",organizacaoId:"ci-org",tipo:"LOJA_CONSULTORIO",permissoes:["catalogo.visualizar","catalogo.gerenciar","estoque.visualizar","estoque.gerenciar"]}],organizacoes:[{id:"ci-org",modulos:["ESTOQUE"]}]}},false);
setSelectedCompanyId("ci-company");
const productCategory={id:"feed",nome:"Rações"},serviceCategory={id:"bath",nome:"Banho"};
const history={id:"history",precoVenda:18,custoReferencia:12,markupPercentual:50,margemBrutaPercentual:33.3333,createdAt:"2026-12-16T12:00:00Z",usuario:{nome:"Operador CI"}};
const originalProduct={id:"product",tipo:"PRODUTO",nome:"Ração CI",categoriaId:productCategory.id,categoria:productCategory,custoReferencia:12,precoVenda:18,markupPercentual:50,margemBrutaPercentual:33.3333,ativo:true,codigoInterno:"SKU-01",produto:{unidade:"QUILOGRAMA",marca:"Marca CI",estoqueMinimo:2.5,controlaEstoque:true,controlaLote:true,controlaValidade:true},historicosPreco:[history]};
const originalService={id:"service",tipo:"SERVICO",nome:"Banho CI",categoriaId:serviceCategory.id,categoria:serviceCategory,custoReferencia:0,precoVenda:50,markupPercentual:null,margemBrutaPercentual:100,ativo:true,servico:{duracaoMinutos:40,geraComissao:true,percentualComissao:20,permiteAgendamento:true,exigePet:true,exigeProfissional:true},historicosPreco:[{...history,id:"service-hist",precoVenda:50,custoReferencia:0,markupPercentual:null,margemBrutaPercentual:100}]};
const clinicalService={...originalService,id:"clinical",nome:"Consulta CI",categoriaId:null,categoria:null};
let categories=[{...productCategory,tipo:"PRODUTO"},{...serviceCategory,tipo:"SERVICO"}];
let entries=[originalProduct,...Array.from({length:20},(_,i)=>({...originalProduct,id:"other-"+i,nome:"Produto "+i,categoriaId:null,categoria:null,historicosPreco:[]})),originalService,clinicalService];
const reads=[],writes=[];let failEdit=false;
api.defaults.adapter=async config=>{
 const path=config.url,method=config.method,params=config.params||{};let data;
 if(method==="get"){
  reads.push({path,params});
  if(path==="/catalogo/itens")data={dados:entries.filter(x=>x.tipo===params.tipo&&(params.ativo===undefined||x.ativo===params.ativo)&&(!params.busca||x.nome.toLowerCase().includes(params.busca.toLowerCase())||x.codigoInterno?.includes(params.busca)))};
  else if(path==="/catalogo/categorias")data={dados:categories.filter(c=>c.tipo===params.tipo)};
  else if(path==="/catalogo/marcas")data={dados:[...new Set(entries.map(x=>x.produto?.marca).filter(Boolean))]};
  else if(path==="/estoque/produtos")data={dados:entries.filter(x=>x.tipo==="PRODUTO"&&(!params.itemCatalogoId||params.itemCatalogoId===x.id)).map(x=>({...x,produto:{...x.produto,estoque:{quantidade:4},lotes:x.id==="product"?[{id:"lot",numeroLote:"LOTE-CI",dataValidade:"2027-06-30T00:00:00.000Z",quantidadeAtual:4}]:[]}}))};
  else if(path==="/estoque/resumo")data={resumo:{}};
  else if(path.startsWith("/estoque/"))data={dados:[]};
  else if(path.startsWith("/catalogo/itens/")){if(failEdit)throw Error("Detalhe indisponível");data={item:entries.find(x=>x.id===path.split("/").at(-1))};}
  else throw Error("Unexpected read "+path);
 }else{
  const body=JSON.parse(config.data);writes.push({method,path,body});
  if(method==="post"&&path==="/catalogo/categorias"){const categoria={id:"new-cat-"+writes.length,...body,ativo:true};categories.push(categoria);data={categoria};}
  else if(method==="post"&&path==="/estoque/entradas"){data={entrada:{id:"entry-ci"}};}
  else if(method==="post"){const item={id:"created-"+writes.length,...body,codigoInterno:body.codigoInterno||"AUTO-CI-"+writes.length,markupPercentual:50,margemBrutaPercentual:33.33};if(body.produto){item.produto={...body.produto,id:"stock-"+writes.length,custoMedio:body.custoReferencia};if(body.produto.somenteInsumo){item.precoVenda=0;item.markupPercentual=null;item.margemBrutaPercentual=null;}}entries.push(item);data={item};}
  else if(method==="patch"){const id=path.split("/").at(-1);entries=entries.map(x=>x.id===id?{...x,...body}:x);data={item:entries.find(x=>x.id===id)};}
  else throw Error("Unexpected write "+path);
 }
 return{data,status:200,statusText:"OK",headers:{},config};
};
const qc=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false,staleTime:30000}}});
createRoot(document.getElementById("root")).render(<StrictMode><QueryClientProvider client={qc}><AuthProvider><MemoryRouter initialEntries={["/catalogo"]}><Routes><Route path="/catalogo" element={<CatalogPage/>}/><Route path="/estoque" element={<StockPage/>}/></Routes></MemoryRouter></AuthProvider></QueryClientProvider></StrictMode>);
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
const choose=async(scope,label,optionText,clickLabel=false)=>{
 const trigger=scope.querySelector('button[role="combobox"][aria-label="'+label+'"]');assert(trigger,"visible select "+label);
 trigger.scrollIntoView({block:"nearest"});trigger.focus();
 const wrap=trigger.closest("label");
 if(clickLabel){assert(wrap?.control===trigger,"native select intercepts label click");wrap.querySelector("span").click();}
 else trigger.click();
 await until(()=>trigger.getAttribute("aria-expanded")==="true"&&document.querySelector('[role="listbox"]'),"styled select opens "+label);
 const option=[...document.querySelectorAll('[role="option"]')].find(x=>x.textContent.trim()===optionText);
 assert(option,"option "+optionText);option.click();await until(()=>trigger.getAttribute("aria-expanded")==="false","styled select closes");
};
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
 await until(()=>document.querySelector('select[aria-label="Filtrar categoria"] option[value="feed"]'),"product categories");await choose(document,"Filtrar categoria","Rações",true);await until(()=>document.querySelectorAll("tbody tr").length===1&&labelled("Editar Ração CI"),"category filter");
 btn("Limpar filtros").click();await until(()=>document.querySelectorAll("tbody tr").length===20,"clear category");
 inputValue(labelled("Buscar no catálogo"),"SKU-01");await until(()=>reads.some(r=>r.path==="/catalogo/itens"&&r.params.busca==="SKU-01"),"server search");
 btn("Limpar filtros").click();await until(()=>labelled("Editar Ração CI"),"clear search");
 btn("Novo produto").click();let d=await until(()=>dialog()?.getAttribute("aria-label")==="Novo produto"&&dialog(),"new product drawer");checkDrawer(d);
 assert(d.textContent.includes("Produto e estoque")&&!d.textContent.includes("Configurações do serviço"),"wrong sections");
 inputValue(field(d,"Nome *"),"Produto novo CI");inputValue(field(d,"Custo (R$)"),"10");await until(()=>field(d,"Custo (R$)").value==="10","cost entered");
 inputValue(field(d,"Markup sobre custo (%)"),"50");await until(()=>Number(field(d,"Preço de venda (R$)").value)===15,"markup recalculates price");
 assert(d.querySelector(".pv-catalog-pricing").textContent.includes("33,33%"),"gross margin");
 inputValue(field(d,"Preço de venda (R$)"),"20");await until(()=>Number(field(d,"Markup sobre custo (%)").value)===100,"price recalculates markup");
 labelled("Nova categoria",d).click();let nested=await until(()=>dialog()?.getAttribute("aria-label")==="Nova categoria"&&dialog(),"category quick add");
 inputValue(field(nested,"Nome *"),"Categoria nova CI");btn("Adicionar",nested).click();await until(()=>dialog()===d,"category registered");
 assert(d.querySelector('button[aria-label="Categoria"]').textContent.includes("Categoria nova CI"),"category auto-selected");
 labelled("Nova marca",d).click();nested=await until(()=>dialog()?.getAttribute("aria-label")==="Nova marca"&&dialog(),"brand quick add");
 inputValue(field(nested,"Nome *"),"Marca nova");btn("Adicionar",nested).click();await until(()=>dialog()===d,"brand selected");
 assert(d.querySelector('button[aria-label="Marca"]').textContent.includes("Marca nova")&&field(d,"Nome *").value==="Produto novo CI","brand or draft lost");
 assert(d.querySelector('button[aria-label="Marca"]').closest("section").textContent.includes("Identificação"),"brand not in identification");
 await choose(d,"Unidade","Quilograma (kg)",true);inputValue(field(d,"Estoque mínimo"),"2.5");
 checkbox(d,"Controlar validade").click();assert(checkbox(d,"Controlar lote").checked,"validity needs lot");
 await until(()=>checkbox(d,"Controlar validade").checked,"stock flags");
 btn("Cadastrar produto",d).click();await until(()=>!dialog(),"product saved");
 const created=writes.find(x=>x.method==="post"&&x.path==="/catalogo/itens");assert(created?.body.tipo==="PRODUTO"&&created.body.precoVenda===20&&created.body.custoReferencia===10&&created.body.categoriaId.startsWith("new-cat-")&&created.body.produto.marca==="Marca nova"&&created.body.codigoInterno===null&&created.body.produto.unidade==="QUILOGRAMA"&&created.body.produto.estoqueMinimo===2.5&&created.body.produto.controlaLote&&created.body.produto.controlaValidade&&!Object.hasOwn(created.body,"servico"),"product payload");
 failEdit=true;labelled("Editar Ração CI").click();await until(()=>document.body.textContent.includes("Detalhe indisponível"),"edit failure");assert(!dialog(),"partial edit not prevented");failEdit=false;
 labelled("Editar Ração CI").click();d=await until(()=>dialog()?.getAttribute("aria-label")==="Editar produto"&&dialog(),"edit product");checkDrawer(d);
 assert(d.textContent.includes("Histórico de precificação")&&d.textContent.includes("Operador CI"),"price history missing");
 await until(()=>d.textContent.includes("LOTE-CI")&&d.textContent.includes("30/06/2027"),"existing lot and expiry visible");
 inputValue(field(d,"Nome *"),"Ração CI atualizada");btn("Salvar alterações",d).click();await until(()=>!dialog()&&labelled("Editar Ração CI atualizada"),"product updated");
 const patch=writes.find(x=>x.method==="patch");assert(!Object.hasOwn(patch.body,"tipo")&&patch.body.produto.unidade==="QUILOGRAMA"&&patch.body.produto.controlaValidade&&patch.body.precoVenda===18,"edit didn't preserve existing product");
 // New supply-only controls and list presentation, before changing to service.
 btn("Novo produto").click();d=await until(()=>dialog()?.getAttribute("aria-label")==="Novo produto"&&dialog(),"new internal product");
 checkbox(d,"Somente insumo").click();await until(()=>dialog()?.getAttribute("aria-label")==="Novo insumo","internal type");
 assert(!field(d,"Preço de venda (R$)")&&!field(d,"Markup sobre custo (%)")&&field(d,"Custo unitário (R$)"),"sale fields must be absent");
 assert(checkbox(d,"Controlar estoque").checked&&checkbox(d,"Controlar estoque").disabled,"stock mandatory");
 inputValue(field(d,"Nome *"),"Seringa CI");inputValue(field(d,"Custo unitário (R$)"),"2.5");checkDrawer(d);
 btn("Cadastrar insumo",d).click();await until(()=>!dialog(),"internal saved");
 const insumo=writes.find(x=>x.body?.nome==="Seringa CI");assert(insumo.body.produto.somenteInsumo&&!Object.hasOwn(insumo.body,"precoVenda")&&insumo.body.custoReferencia===2.5,"internal payload");
 await choose(document,"Filtrar uso do produto","Insumos");await until(()=>labelled("Editar Seringa CI"),"internal filter");
 const row=labelled("Editar Seringa CI").closest("tr");assert(row.querySelector(".catalog-item-icon").dataset.serviceTone==="supply"&&row.textContent.includes("Uso interno")&&!row.textContent.includes("33,33%"),"internal row");
 btn("Limpar filtros").click();await until(()=>labelled("Editar Ração CI atualizada"),"clear use filter");
 btn("Serviços").click();await until(()=>labelled("Editar Banho CI")&&btn("Novo serviço"),"service list");
 assert(labelled("Editar Banho CI").closest("tr").querySelector(".catalog-item-icon").dataset.serviceTone==="grooming","grooming icon");
 assert(labelled("Editar Consulta CI").closest("tr").querySelector(".catalog-item-icon").dataset.serviceTone==="clinical","clinical icon");
 btn("Novo serviço").click();d=await until(()=>dialog()?.getAttribute("aria-label")==="Novo serviço"&&dialog(),"new service");checkDrawer(d);
 assert(d.textContent.includes("Configurações do serviço")&&!d.textContent.includes("Produto e estoque"),"wrong service sections");
 assert(field(d,"Comissão (%)").disabled,"commission should be disabled");
 await until(()=>btn("Adicionar insumo",d)&&!btn("Adicionar insumo",d).disabled,"supplies available");btn("Adicionar insumo",d).click();
 await until(()=>d.querySelector(".pv-supply-row"),"supply composition row");
 await choose(d,"Insumo 1","Seringa CI");
 await until(()=>d.querySelector(".pv-supply-total").textContent.includes("2,50"),"supply cost total");
 assert(d.querySelector(".pv-supply-row-head").textContent.includes("Seringa CI"),"supply identification");
 labelled("Remover insumo 1",d).click();await until(()=>!d.querySelector(".pv-supply-row"),"remove supply");checkDrawer(d);
 inputValue(field(d,"Nome *"),"Serviço novo CI");inputValue(field(d,"Preço de venda (R$)"),"50");inputValue(field(d,"Duração estimada (min)"),"55");
 checkbox(d,"Gera comissão").click();await until(()=>!field(d,"Comissão (%)").disabled,"commission enabled");
 inputValue(field(d,"Comissão (%)"),"12.5");checkbox(d,"Exige profissional").click();checkbox(d,"Permite agendamento").click();checkbox(d,"Item ativo").click();
 await until(()=>!checkbox(d,"Item ativo").checked,"inactive chosen");
 await until(()=>d.querySelector('select[aria-label="Categoria"] option[value="bath"]'),"service categories");
 labelled("Nova categoria",d).click();nested=await until(()=>dialog()?.getAttribute("aria-label")==="Nova categoria"&&dialog(),"service category");
 inputValue(field(nested,"Nome *"),"Serviços CI");btn("Adicionar",nested).click();await until(()=>dialog()===d,"service category selected");
 assert(d.querySelector('button[aria-label="Categoria"]').textContent.includes("Serviços CI"),"service category not selected");
 btn("Cadastrar serviço",d).click();await until(()=>!dialog(),"service saved");
 const sc=writes.find(x=>x.path==="/catalogo/itens"&&x.body.tipo==="SERVICO");assert(sc.body.precoVenda===50&&sc.body.ativo===false&&sc.body.servico.duracaoMinutos===55&&sc.body.servico.percentualComissao===12.5&&sc.body.servico.exigeProfissional&&!sc.body.servico.permiteAgendamento&&!Object.hasOwn(sc.body,"produto"),"service payload");
 select(document,"Filtrar situação","INATIVOS");await until(()=>labelled("Editar Serviço novo CI"),"inactive filter");
 select(document,"Filtrar situação","ATIVOS");await until(()=>labelled("Editar Banho CI"),"active filter");
 labelled("Editar Banho CI").click();d=await until(()=>dialog()?.getAttribute("aria-label")==="Editar serviço"&&dialog(),"edit service");checkDrawer(d);
 assert(d.textContent.includes("Histórico de precificação")&&Number(field(d,"Comissão (%)").value)===20,"service history or commission lost");
 checkbox(d,"Gera comissão").click();await until(()=>field(d,"Comissão (%)").disabled,"commission disabled again");
 btn("Salvar alterações",d).click();await until(()=>!dialog(),"service updated");
 const sp=writes.find(x=>x.path==="/catalogo/itens/service");assert(sp.body.servico.percentualComissao===null&&sp.body.servico.duracaoMinutos===40&&sp.body.servico.exigeProfissional&&!Object.hasOwn(sp.body,"tipo"),"service edit payload");
 btn("Produtos").click();await until(()=>labelled("Editar Ração CI atualizada"),"return product list");
 labelled("Editar Ração CI atualizada").click();d=await until(()=>dialog()?.getAttribute("aria-label")==="Editar produto"&&dialog(),"edit for stock");
 btn("Salvar e registrar entrada",d).click();d=await until(()=>dialog()?.getAttribute("aria-label")==="Registrar entrada de mercadoria"&&dialog(),"stock entry shortcut");
 const line=d.querySelector(".stock-entry-line");assert(line?.querySelector("select")?.value==="product","stock must preselect saved product");
 assert(!writes.some(x=>x.path==="/estoque/entradas"),"stock was mutated without confirmation");
 inputValue(labelled("Número do lote",d),"ABC-2027");inputValue(labelled("Validade do lote",d),"2027-09-30");
 await until(()=>labelled("Validade do lote",d).value==="2027-09-30","expiry entered");
 [...d.querySelectorAll("button")].find(b=>b.textContent.trim().startsWith("Registrar R$")).click();
 await until(()=>!dialog(),"stock entry saved");
 const entry=writes.find(x=>x.path==="/estoque/entradas");assert(entry.body.itens[0].itemCatalogoId==="product"&&entry.body.itens[0].numeroLote==="ABC-2027"&&entry.body.itens[0].dataValidade==="2027-09-30","lot payload");
 document.documentElement.dataset.catalogTest="pass";
}
run().catch(fail);
