import React from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {AuthProvider,useAuth} from "../../src/context/AuthContext.jsx";
import {setStoredSession,setSelectedCompanyId} from "../../src/lib/storage.js";
import api from "../../src/lib/api.js";
import ReportsPage from "../../src/pages/ReportsPage.jsx";
import "../../src/index.css";

const company={id:"reports-a",organizacaoId:"reports-org",nomeFantasia:"Clínica CI",tipo:"LOJA_CONSULTORIO",permissoes:["relatorios.visualizar"]},other={id:"reports-b",organizacaoId:"reports-org",nomeFantasia:"Estética CI",tipo:"BANHO_TOSA",permissoes:["relatorios.visualizar"]};
setStoredSession({accessToken:"synthetic",usuario:{empresas:[company,other],organizacoes:[{id:"reports-org",modulos:["RELATORIOS"]}]}},false);setSelectedCompanyId(company.id);
const calls=[];let fail=false,partial=false;
const sales={faturamento:300,vendas:2,ticketMedio:150,clientesAtendidos:1,unidades:12,canceladas:1,empresas:[{empresa:"Clínica CI",faturamento:200},{empresa:"Estética CI",faturamento:100}],evolucao:[{data:"2026-12-01",faturamento:200,vendas:1},{data:"2026-12-02",faturamento:100,vendas:1}],topItens:Array.from({length:12},(_,i)=>({id:String(i),nome:"Item "+String(i+1).padStart(2,"0"),tipo:"PRODUTO",categoria:"Ração",quantidade:1,valor:25})),pagamentos:[{forma:"PIX",valor:300}],porTipo:[{tipo:"PRODUTO",valor:300}],categorias:[]};
api.defaults.adapter=async config=>{
 calls.push({url:config.url,params:config.params});
 if(config.url==="/relatorios/exportar") return {data:new Blob(["a;b"]),status:200,statusText:"OK",headers:{"content-disposition":"attachment; filename=teste.csv"},config};
 if(config.url!=="/relatorios/painel")throw Error("unexpected "+config.url);
 if(fail)throw Error("Consulta indisponível CI");
 return {data:{dados:{periodo:{dias:31},vendas:sales,clientes:{ranking:[{nome:"Cliente CI",compras:1,faturamento:300,recorrente:true}]},operacao:{consultorio:{finalizados:1},banhoTosa:{agendamentos:2},pacotes:{}},estoque:{estoqueBaixo:[{produto:"Produto CI",empresa:"Clínica CI",quantidade:0,minimo:1}]},financeiro:{recebimentos:200,pagamentos:300,resultado:-100,categorias:[{tipo:"RECEBER",categoria:"Estorno",valor:-100}],formas:[{forma:"PIX",valor:-100}]},fiscal:{documentos:1,simulados:1},comparativo:{faturamento:10},avisos:partial?[{secao:"Financeiro",mensagem:"Erro CI"}]:[]}},status:200,statusText:"OK",headers:{},config};
};
function Switch(){const {selectCompany}=useAuth();return <button onClick={()=>selectCompany(other.id)}>Trocar CNPJ CI</button>;}
const qc=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});
createRoot(document.getElementById("root")).render(<QueryClientProvider client={qc}><AuthProvider><Switch/><ReportsPage/></AuthProvider></QueryClientProvider>);
const assert=(v,m)=>{if(!v)throw Error(m);};
const until=async(fn,label)=>{for(let i=0;i<250;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,35));}throw Error("Timeout "+label+" "+document.body.innerText.slice(0,1800));};
const button=label=>[...document.querySelectorAll("button")].find(b=>b.textContent.trim()===label||b.getAttribute("aria-label")===label);
const click=async label=>(await until(()=>{const b=button(label);return b&&!b.disabled&&b;},label)).click();
const has=str=>document.body.innerText.toLocaleLowerCase("pt-BR").includes(str.toLocaleLowerCase("pt-BR"));
const layout=()=>assert(document.documentElement.scrollWidth<=innerWidth+2,"horizontal overflow "+document.documentElement.scrollWidth+" vs "+innerWidth);
const periodLayout=()=>{
 const panel=document.querySelector(".reports-filter-panel"), heading=panel.querySelector(".reports-filter-heading"), fields=panel.querySelector(".reports-filter-fields");
 const style=getComputedStyle(panel), p=panel.getBoundingClientRect(), h=heading.getBoundingClientRect(), f=fields.getBoundingClientRect();
 const left=p.left+parseFloat(style.borderLeftWidth)+parseFloat(style.paddingLeft),right=p.right-parseFloat(style.borderRightWidth)-parseFloat(style.paddingRight);
 assert(Math.abs(h.left-left)<3&&Math.abs(h.right-right)<3,"period heading must fill the panel");
 assert(Math.abs(f.left-left)<3&&Math.abs(f.right-right)<3,"period fields must fill the panel");
 const presets=heading.querySelector(".reports-filter-presets").getBoundingClientRect(), refresh=fields.querySelector(".reports-refresh").getBoundingClientRect();
 assert(Math.abs(presets.right-right)<3,"presets align to right padding");
 assert(Math.abs(refresh.right-right)<3,"refresh aligns to right padding");
 const columns=getComputedStyle(fields).gridTemplateColumns.split(" ").filter(Boolean).length;
 const expected=f.width<=420?1:f.width<=690?2:4;
 assert(columns===expected,"period grid columns "+columns+" expected "+expected);
 const controls=[...fields.querySelectorAll('input[type="date"],.pv-select-trigger,.reports-refresh')].map(el=>el.getBoundingClientRect());
 assert(controls.every(c=>c.width>0&&c.right<=right+2&&c.left>=left-2),"period controls fit");
 if(expected===4)assert(controls.every(c=>Math.abs(c.bottom-controls[0].bottom)<3),"period controls align vertically");
};
const input=(el,value)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(el,value);el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}));};
const error=e=>{document.documentElement.dataset.reportTest="fail";document.documentElement.dataset.reportError=String(e?.stack||e);};
window.addEventListener("error",e=>error(e.error||e.message));window.addEventListener("unhandledrejection",e=>error(e.reason));
(async()=>{
 await until(()=>has("Evolução no período"),"overview");assert(document.querySelector(".pv-operation-hero .pv-care-title-icon"),"shared header");layout();periodLayout();
 const reportPage=document.querySelector(".pv-reports");if(reportPage.getBoundingClientRect().width>740){reportPage.style.maxWidth="640px";periodLayout();reportPage.style.maxWidth="";periodLayout();}
 const scope=document.querySelector('[role="combobox"]');scope.click();(await until(()=>[...document.querySelectorAll('[role="option"]')].find(e=>e.textContent.includes("Organização consolidada")),"consolidated option")).click();
 await until(()=>has("Faturamento por empresa"),"consolidated chart");assert([...document.querySelectorAll(".report-bar__label strong")].some(el=>el.textContent.includes("200,00")),"correct company revenue");
 await click("Vendas");await until(()=>has("Item 01"),"sales");layout();assert(!has("Item 12"),"pagination");await click("Próxima página");await until(()=>has("Item 12"),"second page");
 input(document.querySelector('input[aria-label="Buscar no relatório"]'),"item 03");await until(()=>has("Item 03")&&!has("Item 12"),"search");
 await click("Exportar CSV");await until(()=>calls.some(c=>c.url==="/relatorios/exportar"&&c.params.tipo==="vendas"&&c.params.escopo==="organizacao"),"CSV params");
 for(const [tab,expected] of [["Clientes","Clientes por faturamento"],["Operação","Atendimento veterinário"],["Estoque","Produto CI"],["Financeiro","Saldo do período"],["Fiscal","Status fiscal"]]){await click(tab);await until(()=>has(expected),tab);layout();}
 await click("Financeiro");assert(document.querySelector(".report-bar__track>span.is-negative"),"negative bar");
 partial=true;await click("Hoje");await until(()=>has("Dados desta seção indisponíveis"),"partial failure");assert(!has("Saldo do período"),"false financial zero omitted");
 partial=false;fail=true;await click("Últimos 30 dias");await until(()=>document.querySelector(".alert--error"),"load error");assert(!has("Saldo do período"),"error hides metrics");
 fail=false;await click("Atualizar");await until(()=>has("Saldo do período"),"reload");
 input(document.querySelector('input[aria-label="Data inicial"]'),"2099-01-01");await until(()=>has("Informe um período válido"),"invalid date");assert(!has("Saldo do período"),"invalid filter hides report");
 await click("Trocar CNPJ CI");await until(()=>has("Estética CI")&&has("Evolução no período"),"company reset");assert(calls.at(-1).params.escopo==="empresa","scope reset");
 layout();document.documentElement.dataset.reportTest="pass";
})().catch(error);
