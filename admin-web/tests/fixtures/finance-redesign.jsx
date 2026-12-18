import React from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {AuthProvider,useAuth} from "../../src/context/AuthContext.jsx";
import {setStoredSession,setSelectedCompanyId} from "../../src/lib/storage.js";
import api from "../../src/lib/api.js";
import FinancePage from "../../src/pages/FinancePage.jsx";
import "../../src/index.css";

const permissions=["financeiro.visualizar","financeiro.gerenciar","relatorios.visualizar","estoque.gerenciar","clientes.criar","pdv.acessar"];
const company={id:"finance-ci",organizacaoId:"org-ci",nomeFantasia:"Clínica CI",tipo:"LOJA_CONSULTORIO",permissoes:permissions},other={id:"groom-ci",organizacaoId:"org-ci",nomeFantasia:"Estética CI",tipo:"BANHO_TOSA",permissoes:["financeiro.visualizar"]};
setStoredSession({accessToken:"synthetic",usuario:{empresas:[company,other],organizacoes:[{id:"org-ci",modulos:["FINANCEIRO","ESTOQUE"]}]}},false);setSelectedCompanyId(company.id);
let cats=[{id:"rec",nome:"Consultas",tipo:"RECEITA",ativo:true},{id:"pay",nome:"Aluguel",tipo:"DESPESA",ativo:true},{id:"both",nome:"Outros",tipo:"AMBOS",ativo:true}];
let accounts=[{id:"bank",nome:"Banco CI",tipo:"BANCO",saldoInicial:0,saldoConciliado:100,ativo:true}];
const currentDate="2026-12-18";
let titles=[{id:"r1",tipo:"RECEBER",descricao:"Consulta antiga",valorOriginal:100,valorPago:0,saldoAberto:100,status:"PENDENTE",origem:"MANUAL",vencimentoEm:currentDate,competencia:currentDate,categoriaId:"rec",categoria:cats[0],baixas:[]},{id:"p1",tipo:"PAGAR",descricao:"Aluguel anterior",valorOriginal:80,valorPago:0,saldoAberto:80,status:"PENDENTE",origem:"MANUAL",vencimentoEm:currentDate,baixas:[]}];
let clients=[],suppliers=[],pending=[{origem:"BAIXA_TITULO",origemId:"move1",direcao:"ENTRADA",descricao:"Recebimento anterior",valor:100,data:currentDate}],reconciled=[];
const reads=[],writes=[];
api.defaults.adapter=async config=>{
 const p=config.url,m=config.method;let data;reads.push({p,m,params:config.params});
 const body=config.data?JSON.parse(config.data):{};
 if(m==="get"){
  if(p==="/financeiro/resumo")data={resumo:{faturamento:100,receitasRealizadas:50,despesasPagas:20,saldoPeriodo:30,receberAberto:100,pagarAberto:80,receberVencido:0,pagarVencido:0,formasPagamento:[],empresas:[]}};
  else if(p==="/financeiro/relatorio")data={relatorio:{categorias:[]}};
  else if(p==="/financeiro/fluxo")data={dados:[]};
  else if(p==="/financeiro/categorias")data={dados:cats};
  else if(p==="/financeiro/contas")data={dados:accounts};
  else if(p==="/financeiro/referencias")data={dados:{clientes:[],fornecedores:[],entradas:[],sessaoCaixa:{caixa:{nome:"Caixa CI"}}}};
  else if(p==="/financeiro/titulos")data={dados:titles.filter(t=>t.tipo===config.params.tipo&&(!config.params.status||t.status===config.params.status)&&(!config.params.busca||t.descricao.toLowerCase().includes(config.params.busca.toLowerCase())))};
  else if(p.startsWith("/financeiro/titulos/"))data={titulo:titles.find(t=>t.id===p.split("/").at(-1))};
  else if(p==="/financeiro/fiado")data={dados:[]};
  else if(p==="/financeiro/conciliacao/pendentes")data={dados:pending};
  else if(p==="/financeiro/conciliacoes")data={dados:reconciled};
  else if(p==="/pdv-unificado/disponibilidade")data={dados:{preferenciaUnificado:false}};
  else throw Error("unexpected GET "+p);
 }else{
  writes.push({p,m,body});
  if(p==="/financeiro/categorias"&&m==="post"){const categoria={id:"cat"+cats.length,...body};cats=[...cats,categoria];data={categoria};}
  else if(p==="/financeiro/contas"&&m==="post"){const conta={id:"account"+accounts.length,...body,saldoConciliado:body.saldoInicial};accounts=[...accounts,conta];data={conta};}
  else if(p==="/clientes"&&m==="post"){const cliente={id:"new-client",nome:body.nome};clients.push(cliente);data={cliente};}
  else if(p==="/estoque/fornecedores"&&m==="post"){const fornecedor={id:"new-supplier",nomeFantasia:body.nomeFantasia};suppliers.push(fornecedor);data={fornecedor};}
  else if(p==="/financeiro/titulos"&&m==="post"){const title={id:"created"+titles.length,...body,status:"PENDENTE",origem:"MANUAL",saldoAberto:body.valorOriginal,valorPago:0,baixas:[],cliente:clients.find(c=>c.id===body.clienteId),fornecedor:suppliers.find(c=>c.id===body.fornecedorId),categoria:cats.find(c=>c.id===body.categoriaId)};titles=[...titles,title];data={titulos:[title]};}
  else if(p==="/financeiro/titulos/r1/baixas/b1/estornar"){titles=titles.map(t=>t.id==="r1"?{...t,status:"PENDENTE",saldoAberto:100,valorPago:0,baixas:t.baixas.map(b=>({...b,estornadoEm:currentDate,estornadoPor:{nome:"Operador CI"},motivoEstorno:body.motivo}))}:t);data={success:true};}
  else if(p==="/financeiro/titulos/r1/baixar"){titles=titles.map(t=>t.id==="r1"?{...t,status:"PAGO",saldoAberto:0,valorPago:100,baixas:[{id:"b1",valor:body.valor,pagoEm:currentDate,forma:body.forma,desconto:body.desconto,juros:body.juros}]}:t);data={success:true};}
  else if(p==="/financeiro/titulos/p1/cancelar"){titles=titles.map(t=>t.id==="p1"?{...t,status:"CANCELADO"}:t);data={success:true};}
  else if(p==="/financeiro/conciliacoes"&&m==="post"){reconciled=[{id:"reconcile1",descricao:pending[0].descricao,direcao:pending[0].direcao,valor:pending[0].valor,contaFinanceira:accounts.find(a=>a.id===body.contaFinanceiraId),conciliadoEm:currentDate}];pending=[];data={conciliacao:reconciled[0]};}
  else if(p==="/financeiro/conciliacoes/reconcile1"&&m==="delete"){reconciled=[];data={success:true};}
  else throw Error("unexpected write "+p);
 }
 return {data,status:200,statusText:"OK",headers:{},config};
};
function Switch(){const {selectCompany}=useAuth();return <button type="button" onClick={()=>selectCompany(other.id)}>Teste de CNPJ</button>;}
const qc=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});
createRoot(document.getElementById("root")).render(<QueryClientProvider client={qc}><AuthProvider><Switch/><FinancePage/></AuthProvider></QueryClientProvider>);
const assert=(v,m)=>{if(!v)throw Error(m)};
const until=async(fn,label)=>{for(let i=0;i<300;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,40));}throw Error("Timeout: "+label+" "+document.body.innerText.slice(0,1800));};
const dialogs=()=>[...document.querySelectorAll('[role="dialog"]')],dialog=()=>dialogs().at(-1),button=(label,root=document)=>[...(root?.querySelectorAll("button")||[])].find(b=>b.textContent.trim()===label);
const field=(label,root=dialog())=>[...(root?.querySelectorAll("label")||[])].find(l=>l.querySelector(".form-field__label")?.textContent===label)?.querySelector("input,textarea");
function input(el,val){Object.getOwnPropertyDescriptor(el.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,"value").set.call(el,val);el.dispatchEvent(new Event("input",{bubbles:true}));}
const selectValue=(label,root=dialog())=>root?.querySelector(`select[aria-label="${label}"]`)?.value;
const options=(label,root=dialog())=>[...(root?.querySelector(`select[aria-label="${label}"]`)?.options||[])].map(x=>x.value);
const click=async(label,root=document)=>{const b=await until(()=>{const el=button(label,root);return el&&!el.disabled?el:null;},label);b.click();};
const open=async(label)=>{await click(label);await until(()=>dialog(),"dialog "+label);};
const layout=()=>assert(document.documentElement.scrollWidth<=innerWidth+2,"horizontal overflow");
const fail=e=>{document.documentElement.dataset.financeTest="fail";document.documentElement.dataset.financeError=String(e?.stack||e);};window.addEventListener("error",e=>fail(e.error||e.message));window.addEventListener("unhandledrejection",e=>fail(e.reason));
async function run(){
 await until(()=>document.body.innerText.includes("Faturamento"),"overview");layout();
 const hero=document.querySelector(".finance-page .pv-operation-hero");assert(hero?.closest(".pv-operation-page")&&hero.querySelector(".pv-care-title-icon svg"),"shared clinic hero and icon");assert(!hero.querySelector(".page-kicker"),"no redundant kicker");
 const hs=getComputedStyle(hero);assert(hs.borderRadius==="18px"&&hs.backgroundImage.includes("linear-gradient"),"shared rounded gradient hero");
 assert(getComputedStyle(hero.querySelector("h1")).fontSize===(innerWidth<=760?"25px":"29px"),"shared title hierarchy");
 for(const label of ["Nova despesa","Nova conta a receber"]){const b=button(label,hero);assert(b&&getComputedStyle(b).minHeight==="42px","shared hero action "+label);const hr=hero.getBoundingClientRect(),br=b.getBoundingClientRect();assert(br.left>=hr.left&&br.right<=hr.right+1,"action remains inside hero "+label);}
 await open("Nova despesa");assert(dialog().getAttribute("aria-label")==="Nova conta a pagar","header expense modal");await click("Cancelar",dialog());await until(()=>!dialog(),"close expense draft");
 await open("Nova conta a receber");assert(dialog().getAttribute("aria-label")==="Nova conta a receber","header revenue modal");await click("Cancelar",dialog());await until(()=>!dialog(),"close revenue draft");
 await click("Consolidado");await until(()=>reads.some(r=>r.p==="/financeiro/resumo"&&r.params.escopo==="organizacao"),"consolidated");
 await click("A receber");await until(()=>document.body.innerText.includes("Consulta antiga"),"receivables");layout();
 await open("Novo lançamento");assert(options("Categoria").includes("rec")&&options("Categoria").includes("both")&&!options("Categoria").includes("pay"),"revenue category filter");
 input(field("Descrição *"),"Receita nova");input(field("Valor total (R$) *"),"120");
 dialog().querySelector('[aria-label="Cadastrar nova categoria"]').click();await until(()=>dialogs().length===2&&field("Nome *"),"new category");layout();input(field("Nome *"),"Categoria nova");assert(selectValue("Tipo da categoria")==="RECEITA","default category");await click("Cadastrar categoria",dialog());
 await until(()=>dialogs().length===1&&selectValue("Categoria")==="cat3","category selected");assert(field("Descrição *").value==="Receita nova","draft preserved");
 dialog().querySelector('[aria-label="Cadastrar novo cliente"]').click();await until(()=>dialogs().length===2&&field("Nome completo *"),"client modal");input(field("Nome completo *"),"Cliente de teste");input(field("CPF / CNPJ *"),"52998224725");input(field("Data de nascimento *"),"1990-01-01");input(field("WhatsApp / celular *"),"71999999999");input(field("E-mail *"),"teste@example.com");layout();
 await click("Cadastrar cliente",dialog());await until(()=>dialogs().length===1&&selectValue("Cliente")==="new-client","client selected outside reference list");assert(field("Valor total (R$) *").value==="120","amount preserved");
 await click("Salvar lançamento",dialog());await until(()=>!dialog()&&document.body.innerText.includes("Receita nova"),"saved receivable");const receive=writes.find(w=>w.p==="/financeiro/titulos"&&w.body.tipo==="RECEBER");assert(receive.body.clienteId==="new-client"&&receive.body.categoriaId==="cat3"&&receive.body.valorOriginal===120,"receivable payload");
 await click("A pagar");await until(()=>document.body.innerText.includes("Aluguel anterior"),"payables");await open("Novo lançamento");assert(options("Categoria").includes("pay")&&!options("Categoria").includes("rec"),"expense category filter");input(field("Descrição *"),"Compra CI");input(field("Valor total (R$) *"),"40");
 dialog().querySelector('[aria-label="Cadastrar novo fornecedor"]').click();await until(()=>dialogs().length===2&&field("Nome fantasia *"),"supplier modal");input(field("Nome fantasia *"),"Fornecedor CI");layout();await click("Cadastrar fornecedor",dialog());await until(()=>dialogs().length===1&&selectValue("Fornecedor")==="new-supplier","supplier selected");await click("Salvar lançamento",dialog());await until(()=>!dialog()&&document.body.innerText.includes("Compra CI"),"saved payable");assert(writes.find(w=>w.p==="/financeiro/titulos"&&w.body.tipo==="PAGAR").body.fornecedorId==="new-supplier","supplier payload");
 const payable=[...document.querySelectorAll("tr")].find(r=>r.textContent.includes("Aluguel anterior"));payable.querySelector('[aria-label="Detalhes do lançamento"]').click();await until(()=>dialog()?.textContent.includes("Aluguel anterior"),"details");await click("Cancelar lançamento",dialog());await until(()=>dialogs().length===2&&field("Motivo *"),"cancel reason");input(field("Motivo *"),"Teste do cancelamento");await click("Confirmar cancelamento",dialog());await until(()=>dialogs().length===1&&dialog().textContent.includes("Cancelado"),"cancelled");await click("Fechar",dialog());
 await click("A receber");await until(()=>document.body.innerText.includes("Consulta antiga"),"settlement rows");const row=[...document.querySelectorAll("tr")].find(r=>r.textContent.includes("Consulta antiga"));button("Receber",row).click();await until(()=>field("Valor movimentado (R$) *"),"settlement modal");input(field("Valor movimentado (R$) *"),"90");input(field("Desconto (R$)"),"10");
 dialog().querySelector('[aria-label="Cadastrar conta financeira"]').click();await until(()=>dialogs().length===2&&field("Nome *"),"new account");input(field("Nome *"),"Conta CI");await click("Cadastrar conta",dialog());await until(()=>dialogs().length===1&&selectValue("Conta financeira")==="account1","account selected");layout();await click("Confirmar baixa",dialog());await until(()=>!dialog()&&writes.some(w=>w.p.endsWith("/baixar")),"settled");assert(writes.find(w=>w.p.endsWith("/baixar")).body.desconto===10&&writes.find(w=>w.p.endsWith("/baixar")).body.contaFinanceiraId==="account1","settlement preserved");
 const sent=writes.find(w=>w.p.endsWith("/baixar")).body;assert(sent.chaveOperacao&&sent.saldoEsperado===100,"settlement idempotency and stale balance");
 await until(()=>[...document.querySelectorAll("tr")].find(r=>r.textContent.includes("Consulta antiga")&&r.textContent.includes("Pago")),"paid row refreshed");
 [...document.querySelectorAll("tr")].find(r=>r.textContent.includes("Consulta antiga")).querySelector('[aria-label="Detalhes do lançamento"]').click();
 await until(()=>dialog()?.querySelector('[aria-label="Estornar baixa"]'),"reversal action");dialog().querySelector('[aria-label="Estornar baixa"]').click();
 await until(()=>dialogs().length===2&&field("Motivo *"),"reverse modal");assert(button("Confirmar estorno",dialog()).disabled,"reason required");layout();input(field("Motivo *"),"Baixa registrada incorretamente");await click("Confirmar estorno",dialog());
 await until(()=>dialogs().length===1&&dialog().textContent.includes("Estornada"),"history preserved");assert(dialog().textContent.includes("Baixa registrada incorretamente")&&!dialog().querySelector('[aria-label="Estornar baixa"]'),"reversal reason and no duplicate");await click("Fechar",dialog());
 await click("Conciliação");await until(()=>button("Conciliar"),"reconciliation");layout();await click("Conciliar");await until(()=>document.querySelector('[aria-label="Desfazer conciliação"]'),"reconciled");document.querySelector('[aria-label="Desfazer conciliação"]').click();await until(()=>dialog()?.getAttribute("aria-label")==="Desfazer conciliação","undo modal");await click("Desfazer conciliação",dialog());await until(()=>!dialog()&&writes.some(w=>w.m==="delete"),"undo");
 await click("Cadastros");await until(()=>document.body.innerText.includes("Categorias financeiras"),"registrations");input(document.querySelector('[aria-label="Buscar categoria"]'),"Categoria nova");await until(()=>document.body.innerText.includes("Categoria nova")&&!document.body.innerText.includes("Aluguel"),"search category");layout();
 await click("Fiado");await until(()=>document.body.innerText.includes("Nenhum fiado registrado"),"credit");await click("Repasses cartão");await until(()=>document.body.innerText.includes("PDV Unificado é opcional"),"card read-only");assert(!writes.some(w=>w.p.startsWith("/pdv-unificado")),"card mutation");
 await click("Teste de CNPJ");await until(()=>!button("Nova conta a receber")&&document.body.innerText.includes("Visão geral"),"scope reset");assert(!button("Repasses cartão"),"permission leak");layout();
 document.documentElement.dataset.financeTest="pass";
}
run().catch(fail);
