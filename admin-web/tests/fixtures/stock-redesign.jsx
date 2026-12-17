import React,{StrictMode} from "react";
import {createRoot} from "react-dom/client";
import {MemoryRouter} from "react-router-dom";
import StockPage from "../../src/pages/StockPage.jsx";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {AuthProvider} from "../../src/context/AuthContext.jsx";
import api from "../../src/lib/api.js";
import {setStoredSession,setSelectedCompanyId} from "../../src/lib/storage.js";
import "../../src/index.css";
const company="stock-ci-company";
setStoredSession({accessToken:"synthetic-stock",usuario:{empresas:[{id:company,organizacaoId:"stock-org",tipo:"LOJA_CONSULTORIO",permissoes:["estoque.visualizar","estoque.gerenciar"]}],organizacoes:[{id:"stock-org",modulos:["ESTOQUE"]}]}},false);
setSelectedCompanyId(company);
const lot={id:"lot",numeroLote:"L-001",dataValidade:"2027-12-30T00:00:00Z",quantidadeAtual:6};
const product={id:"p1",nome:"Medicamento CI",codigoInterno:"SKU-MED",categoria:{nome:"Medicamento"},produto:{controlaEstoque:true,controlaLote:true,controlaValidade:true,unidade:"UNIDADE",estoqueMinimo:2,custoMedio:10,estoque:{quantidade:6},lotes:[lot]}};
const feed={id:"p2",nome:"Ração CI",codigoInterno:"SKU-RAC",categoria:{nome:"Ração"},produto:{controlaEstoque:true,unidade:"QUILOGRAMA",estoqueMinimo:2,custoMedio:12,estoque:{quantidade:1},lotes:[]}};
const supplier={id:"f1",nomeFantasia:"Fornecedor CI",razaoSocial:"Fornecedor de teste",cpfCnpj:"12345678000100",ativo:true,cidade:"Salvador"};
let suppliers=[supplier],entries=[],inventories=[],detail=null;
const writes=[];const createdAt="2026-12-17T12:00:00Z";
api.defaults.adapter=async config=>{
 const p=config.url,m=config.method;let data;
 if(m==="get"){
  if(p==="/estoque/resumo")data={resumo:{produtos:2,estoqueBaixo:1,semEstoque:0,lotesVencendo:0,lotesVencidos:0,valorEstoque:72}};
  else if(p==="/estoque/produtos")data={dados:[product,feed]};
  else if(p==="/estoque/fornecedores")data={dados:suppliers};
  else if(p==="/estoque/entradas")data={dados:entries};
  else if(p==="/estoque/inventarios")data={dados:inventories};
  else if(p==="/estoque/inventarios/inv")data={inventario:detail};
  else if(p==="/estoque/movimentacoes")data={dados:[{id:"move",createdAt,produto:{item:product},tipo:"ENTRADA",quantidade:6,saldoAnterior:0,saldoPosterior:6,lote:lot,usuario:{nome:"Operador CI"}}]};
  else throw Error("Unexpected read "+p);
 }else{
  const body=config.data?JSON.parse(config.data):{};writes.push({path:p,method:m,body});
  if(p==="/estoque/entradas"){entries=[{id:"e1",dataEntrada:createdAt,numeroDocumento:body.numeroDocumento,fornecedor:supplier,itens:body.itens,valorTotal:20,status:"CONCLUIDA"}];data={entrada:entries[0]};}
  else if(p==="/estoque/entradas/e1/cancelar"){entries=entries.map(e=>({...e,status:"CANCELADA"}));data={};}
  else if(p==="/estoque/ajustes")data={};
  else if(p==="/estoque/fornecedores"){suppliers=[...suppliers,{...body,id:"f2",ativo:true}];data={fornecedor:suppliers.at(-1)};}
  else if(p==="/estoque/fornecedores/f1"){suppliers=suppliers.map(f=>f.id==="f1"?{...f,...body}:f);data={fornecedor:suppliers[0]};}
  else if(p==="/estoque/inventarios"){detail={id:"inv",descricao:body.descricao,iniciadoEm:createdAt,status:"ABERTO",itens:[{id:"i1",produto:{item:product},lote:lot,saldoSistema:6,quantidadeContada:null,diferenca:null}]};inventories=[{...detail,_count:{itens:1}}];data={inventario:detail};}
  else if(p==="/estoque/inventarios/inv/itens/i1"){detail={...detail,itens:[{...detail.itens[0],quantidadeContada:body.quantidadeContada,diferenca:body.quantidadeContada-6}]};data={};}
  else if(p==="/estoque/inventarios/inv/concluir"){inventories=inventories.map(i=>({...i,status:"CONCLUIDO"}));data={};}
  else throw Error("Unexpected write "+p);
 }
 return{data,status:200,statusText:"OK",headers:{},config};
};
const qc=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});
createRoot(document.getElementById("root")).render(<StrictMode><QueryClientProvider client={qc}><AuthProvider><MemoryRouter><StockPage/></MemoryRouter></AuthProvider></QueryClientProvider></StrictMode>);
const fail=e=>{document.documentElement.dataset.stockTest="fail";document.documentElement.dataset.stockError=String(e?.stack||e);};
window.addEventListener("error",e=>fail(e.error||e.message));window.addEventListener("unhandledrejection",e=>fail(e.reason));
const assert=(v,m)=>{if(!v)throw Error(m);};
const until=async(fn,label)=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,30));}throw Error("Timeout: "+label+" | "+document.body.innerText.slice(0,1800));};
const byLabel=(label,d=document)=>d.querySelector('[aria-label="'+label+'"]');
const btn=(text,d=document)=>[...d.querySelectorAll("button")].find(b=>b.textContent.trim()===text);
const dlg=()=>document.querySelector('[role="dialog"]');
const open=async title=>until(()=>dlg()?.getAttribute("aria-label")===title&&dlg(),title);
const field=(d,label)=>[...d.querySelectorAll("label")].find(x=>x.querySelector(".form-field__label")?.textContent===label)?.querySelector("input,textarea");
function set(el,v){assert(el,"field unavailable");const proto=el.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,"value").set.call(el,v);el.dispatchEvent(new Event("input",{bubbles:true}));}
async function choose(d,label,text){const trigger=d.querySelector('button[role="combobox"][aria-label="'+label+'"]');assert(trigger,"styled select "+label);trigger.scrollIntoView({block:"nearest"});const wrap=trigger.closest("label");assert(wrap?.control===trigger,"native select intercepts the label");wrap.querySelector("span").click();await until(()=>trigger.getAttribute("aria-expanded")==="true","open "+label);const opt=[...document.querySelectorAll('[role="option"]')].find(e=>e.textContent.trim()===text);assert(opt,"option "+text);opt.click();await until(()=>trigger.getAttribute("aria-expanded")==="false","close "+label);}
function layout(d){const body=d.querySelector(".modal-card__body"),footer=d.querySelector(".modal-card__footer").getBoundingClientRect();assert(body.scrollWidth<=body.clientWidth+2,"modal content overflow "+body.scrollWidth+"/"+body.clientWidth);assert(footer.bottom<=innerHeight+2&&footer.top>=0,"modal footer out of viewport");}
async function run(){
 await until(()=>byLabel("Consultar lotes de Medicamento CI"),"stock list");
 assert(document.querySelectorAll(".pv-directory-metric").length===4,"4 stock indicators");
 assert(document.documentElement.scrollWidth<=innerWidth+2,"page horizontal overflow");
 byLabel("Consultar lotes de Medicamento CI").click();let d=await open("Lotes e validade");layout(d);assert(d.textContent.includes("L-001")&&d.textContent.includes("30/12/2027"),"lot info");btn("Fechar",d).click();
 set(byLabel("Buscar produto no estoque"),"SKU-RAC");await until(()=>document.querySelectorAll("tbody tr").length===1&&document.querySelector("tbody").textContent.includes("Ração CI"),"SKU search");
 await choose(document,"Filtrar situação do estoque","Normal");await until(()=>document.body.textContent.includes("Nenhum produto encontrado"),"combined filter");
 // Entry must have all controlled products despite current table search/filter.
 btn("Nova entrada").click();d=await open("Registrar entrada de mercadoria");layout(d);
 await choose(d,"Fornecedor","Fornecedor CI");set(field(d,"Documento / NF"),"NF-CI");btn("Adicionar item",d).click();
 await until(()=>d.querySelector(".stock-entry-line"),"line added");
 assert(d.querySelector(".stock-entry-line select").value==="p1","search filter must not constrain the entry");
 const line=d.querySelector(".stock-entry-line");set(field(line,"Quantidade *"),"2");
 assert(field(line,"Lote *")&&field(line,"Validade *"),"lot and expiry labels");
 await until(()=>[...d.querySelectorAll("button")].find(b=>b.textContent.includes("Registrar")&&b.textContent.includes("20,00")),"entry total");
 const submit=()=>[...d.querySelectorAll("button")].find(b=>b.textContent.trim().startsWith("Registrar R$"));
 submit().click();await until(()=>d.textContent.includes("Informe o lote"),"required lot");assert(!writes.length,"invalid entry sent");
 set(byLabel("Número do lote",d),"L-002");set(byLabel("Validade do lote",d),"2027-09-30");await until(()=>byLabel("Validade do lote",d).value==="2027-09-30","expiry");
 layout(d);submit().click();await until(()=>!dlg(),"entry saved");const entry=writes.find(w=>w.path==="/estoque/entradas");assert(entry.body.fornecedorId==="f1"&&entry.body.numeroDocumento==="NF-CI"&&entry.body.itens[0].itemCatalogoId==="p1"&&entry.body.itens[0].quantidade==="2"&&entry.body.itens[0].numeroLote==="L-002"&&entry.body.itens[0].dataValidade==="2027-09-30","entry payload preserved");
 btn("Entradas").click();await until(()=>byLabel("Cancelar entrada"),"entry list");byLabel("Cancelar entrada").click();d=await open("Cancelar entrada");layout(d);btn("Voltar",d).click();assert(!writes.some(w=>w.path.endsWith("/cancelar")),"cancel without confirmation");byLabel("Cancelar entrada").click();d=await open("Cancelar entrada");btn("Confirmar cancelamento",d).click();await until(()=>!dlg()&&document.body.textContent.includes("Cancelada"),"confirmed cancel");assert(writes.some(w=>w.path==="/estoque/entradas/e1/cancelar"),"cancel API");
 btn("Ajuste").click();d=await open("Ajuste de estoque");layout(d);await choose(d,"Produto","Medicamento CI");await choose(d,"Tipo","Perda");await choose(d,"Lote","L-001 · 6 · val. 30/12/2027");set(field(d,"Quantidade"),"1");set(field(d,"Motivo"),"Quebra CI");btn("Registrar ajuste",d).click();await until(()=>!dlg(),"adjustment");const adj=writes.find(w=>w.path==="/estoque/ajustes");assert(adj.body.itemCatalogoId==="p1"&&adj.body.tipo==="PERDA"&&adj.body.loteId==="lot"&&adj.body.observacao==="Quebra CI","adjustment payload");
 btn("Fornecedores").click();await until(()=>byLabel("Editar fornecedor Fornecedor CI"),"supplier");byLabel("Editar fornecedor Fornecedor CI").click();d=await open("Editar fornecedor");layout(d);assert(field(d,"Nome fantasia").value==="Fornecedor CI","supplier edit data");set(field(d,"Cidade"),"Salvador CI");btn("Salvar",d).click();await until(()=>!dlg(),"edit saved");assert(writes.some(w=>w.path==="/estoque/fornecedores/f1"&&w.body.cidade==="Salvador CI"),"supplier edit payload");
 btn("Novo fornecedor").click();d=await open("Novo fornecedor");set(field(d,"Nome fantasia"),"Novo fornecedor CI");btn("Salvar",d).click();await until(()=>!dlg()&&document.body.textContent.includes("Novo fornecedor CI"),"supplier created");
 btn("Inventário").click();await until(()=>document.body.textContent.includes("Nenhum inventário registrado"),"inventory empty state");btn("Novo inventário").click();d=await open("Novo inventário");layout(d);set(field(d,"Descrição"),"Inventário CI");btn("Iniciar inventário",d).click();d=await open("Inventário CI");await until(()=>byLabel("Quantidade contada de Medicamento CI",d),"inventory count");layout(d);const count=byLabel("Quantidade contada de Medicamento CI",d);set(count,"7");const save=byLabel("Salvar contagem de Medicamento CI",d);await until(()=>!save.disabled&&btn("Concluir inventário",d).disabled,"unsaved count guard");save.click();await until(()=>writes.some(w=>w.path==="/estoque/inventarios/inv/itens/i1"&&w.body.quantidadeContada===7)&&!btn("Concluir inventário",d).disabled,"count saved");btn("Concluir inventário",d).click();await until(()=>!dlg()&&document.body.textContent.includes("Concluído"),"inventory complete");
 btn("Movimentações").click();await until(()=>document.body.textContent.includes("Operador CI"),"movement list");assert(document.querySelector("tbody").textContent.includes("L-001"),"movement lot");
 assert(document.documentElement.scrollWidth<=innerWidth+2,"final page overflow");
 document.documentElement.dataset.stockTest="pass";
}
run().catch(fail);
