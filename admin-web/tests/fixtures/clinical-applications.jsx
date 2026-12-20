import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import {MemoryRouter} from "react-router-dom";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import ClinicalApplications from "../../src/components/ClinicalApplications.jsx";
import {AuthProvider} from "../../src/context/AuthContext.jsx";
import api from "../../src/lib/api.js";
import {setStoredSession,setSelectedCompanyId} from "../../src/lib/storage.js";
import "../../src/index.css";
import "../../src/care-redesign.css";

const company={id:"app-ci",organizacaoId:"ci-org",nomeFantasia:"Empresa CI",tipo:"LOJA_CONSULTORIO",permissoes:["consultorio.vacinas","catalogo.gerenciar","catalogo.visualizar"]};
setStoredSession({accessToken:"synthetic-app",usuario:{id:"vet",empresas:[company],organizacoes:[{id:"ci-org"}]}},false);setSelectedCompanyId(company.id);
const current={id:"visit-ci",status:"EM_ATENDIMENTO",pet:{id:"pet-ci",nome:"Paciente CI"},vacinas:[],vermifugacoes:[]};
const plan={id:"plan",tipo:"VACINA",nomeProduto:"Aplicação de Vacina CI",itemCatalogoId:"svc-vac",responsavelNome:"Responsável CI",atendimento:{id:"later",status:"AGUARDANDO",agendadoPara:new Date(Date.now()+86400000).toISOString()}};
let plans=[],writes=[],wormProducts=[],categories=[{id:"vac",nome:"Vacinas",tipo:"PRODUTO",ativo:true}];
const vaccine={id:"vac-item",nome:"Vacina CI",produto:{unidade:"UNIDADE",marca:"Marca CI",controlaEstoque:true,controlaLote:true,controlaValidade:true,estoque:{quantidade:5},lotes:[{id:"lot-ci",numeroLote:"LOTE CI",dataValidade:"2099-12-31",quantidadeAtual:5},{id:"expired",numeroLote:"EXPIRADO",dataValidade:"2000-01-01",quantidadeAtual:1}]}};
const service={id:"svc-vac",nome:"Aplicação de Vacina CI",tipo:"SERVICO",precoVenda:80,produtoId:vaccine.id,nomeProduto:vaccine.nome,quantidadeEstoque:1,produto:{...vaccine.produto,somenteInsumo:true}};
const retail={id:"retail-ci",nome:"Vacina de revenda CI",tipo:"PRODUTO",produto:{unidade:"UNIDADE",controlaEstoque:true,controlaLote:false,controlaValidade:false,estoque:{quantidade:3},lotes:[]}};
let pending=[{id:"pending-ci",itemCatalogoId:service.id,numero:42,valorTotal:80}];
let updateDetail;
api.defaults.adapter=async config=>{
 const p=config.url,m=config.method;let data;
 if(m==="get"){
  if(p.includes("/aplicacoes/"))data={dados:{produtos:p.includes("/vacinas/")?[retail]:wormProducts,servicos:p.includes("/vacinas/")?[service]:[],pendenciasPDV:p.includes("/vacinas/")?pending:[],responsaveis:[{id:"vet",nome:"Responsável CI"}],agendamentos:p.includes("/vacinas/")?plans:[],hoje:"2026-12-17"}};
  else if(p==="/catalogo/categorias")data={dados:categories};
  else throw Error("unexpected GET "+p);
 }else if(m==="post"){
  const body=JSON.parse(config.data);writes.push({p,body});
  if(p.endsWith("/aplicacoes/agendar")){plans=[plan];data={agendamento:plan};}
  else if(p.endsWith("/vacinas")){pending=[];const v={id:"record-ci",nomeVacina:"Vacina CI",numeroLote:"LOTE CI",dataValidade:"2099-12-31",aplicadaEm:body.aplicadaEm,registroAplicacao:{responsavelNome:"Responsável CI",consumirEstoque:body.consumirEstoque}};updateDetail(x=>({...x,vacinas:[v]}));data={vacina:v};}
  else if(p==="/catalogo/categorias"){const c={id:"worm",nome:body.nome,tipo:"PRODUTO",ativo:true};categories=[...categories,c];data={categoria:c};}
  else if(p==="/catalogo/itens"){const item={id:"worm-ci",nome:body.nome,produto:{...body.produto,estoque:{quantidade:0},lotes:[]}};wormProducts=body.produto.somenteInsumo?[]:[{...item,tipo:"PRODUTO"}];data={item};}
  else throw Error("unexpected POST "+p);
 }else throw Error("unexpected "+m+" "+p);
 return {data,status:200,statusText:"OK",headers:{},config};
};
const qc=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});
function Fixture(){const[kind,setKind]=useState("VACINA"),[detail,setDetail]=useState(current);updateDetail=setDetail;return <main style={{padding:12}}><button onClick={()=>setKind("VERMIFUGO")}>Vermífugos</button><ClinicalApplications key={kind} kind={kind} detail={detail} companyId={company.id} orgId="ci-org" canEdit refresh={async()=>{}}/></main>}
createRoot(document.getElementById("root")).render(<MemoryRouter><QueryClientProvider client={qc}><AuthProvider><Fixture/></AuthProvider></QueryClientProvider></MemoryRouter>);
const assert=(v,m)=>{if(!v)throw Error(m)};
const until=async(fn,label)=>{for(let i=0;i<300;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,40))}throw Error("Timeout: "+label+" "+document.body.innerText.slice(0,1500))};
const button=(label,root=document)=>[...root.querySelectorAll("button")].find(b=>b.textContent.trim()===label);
const field=(label,root=document)=>[...root.querySelectorAll(".form-field")].find(x=>x.querySelector(".form-field__label")?.textContent===label)?.querySelector("input,textarea");
const fill=(label,value,root=document)=>{const el=field(label,root);assert(el,"missing field "+label);const prototype=el.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(prototype,"value").set.call(el,value);el.dispatchEvent(new Event("input",{bubbles:true}));};
const select=async(label,option)=>{const el=await until(()=>[...document.querySelectorAll("[role=combobox]")].find(x=>x.getAttribute("aria-label")===label),"select "+label);el.scrollIntoView({block:"center"});el.click();const target=await until(()=>[...document.querySelectorAll("[role=option]")].find(x=>x.textContent.includes(option)),"option "+option);target.click();};
const layout=()=>assert(document.documentElement.scrollWidth<=innerWidth+2,"horizontal overflow");
const fail=e=>{document.documentElement.dataset.applicationTest="fail";document.documentElement.dataset.applicationError=String(e?.stack||e)};
window.addEventListener("error",e=>fail(e.error||e.message));window.addEventListener("unhandledrejection",e=>fail(e.reason));
async function run(){
 (await until(()=>button("Nova aplicação")&&!button("Nova aplicação").disabled&&button("Nova aplicação"),"open")).click();
 await select("Aplicação · vacina *","Vacina de revenda CI");
 await until(()=>document.body.innerText.includes("Produto de revenda: este registro não lança cobrança nem movimenta estoque"),"retail mode");
 assert(!field("Quantidade de estoque *"),"retail must not consume stock");
 assert(!document.querySelector('option[value="vac-item"]'),"internal product exposed standalone");
 await select("Aplicação · vacina *","Aplicação de Vacina CI");await until(()=>field("Número do lote *"),"lot fields");layout();
 await until(()=>document.querySelector('[aria-label="Lançamento pendente no PDV *"]')?.textContent.includes("Comanda #42"),"pending command auto selected");
 assert(button("Registrar aplicação").disabled,"tracked product without lot enabled");
 await select("Lote do estoque *","LOTE CI");
 await until(()=>field("Número do lote *")?.value==="LOTE CI","lot filled");
 assert(field("Validade *").value==="2099-12-31"&&field("Validade *").readOnly,"lot validity not authoritative");
 assert(writes.length===0,"draft wrote data");button("Registrar aplicação").click();
 await until(()=>document.body.innerText.includes("Aplicação registrada com sucesso."),"applied");assert(writes[0].body.loteProdutoId==="lot-ci"&&writes[0].body.consumirEstoque&&writes[0].body.responsavelId==="vet"&&writes[0].body.itemCatalogoId==="svc-vac"&&writes[0].body.tipoSelecao==="SERVICO"&&writes[0].body.comandaItemPendenteId==="pending-ci","bad application payload");
 (await until(()=>button("Nova aplicação")&&!button("Nova aplicação").disabled&&button("Nova aplicação"),"reopen after refresh")).click();
 (await until(()=>document.querySelectorAll('input[name="modo-aplicacao"]')[1],"schedule mode")).click();
 await until(()=>button("Agendar aplicação"),"schedule editor");await select("Aplicação · vacina *","Aplicação de Vacina CI");assert(!field("Número do lote *"),"schedule requires stock lot");
 (await until(()=>button("Agendar aplicação")&&!button("Agendar aplicação").disabled&&button("Agendar aplicação"),"schedule ready")).click();
 await until(()=>document.body.innerText.includes("Aplicação agendada."),"scheduled");assert(writes[1].p.endsWith("/aplicacoes/agendar")&&writes[1].body.itemCatalogoId==="svc-vac"&&!("consumirEstoque" in writes[1].body),"schedule consumed stock");
 await until(()=>button("Nova aplicação")&&!button("Nova aplicação").disabled,"schedule refresh");button("Vermífugos").click();await until(()=>[...document.querySelectorAll(".pv-ca-panel-heading h2")].some(h=>h.textContent==="Vermífugos"),"worming tab mounted");(await until(()=>button("Nova aplicação")&&!button("Nova aplicação").disabled&&button("Nova aplicação"),"worming")).click();
 await until(()=>document.body.innerText.includes("Nenhum serviço de aplicação ou produto de revenda ativo para vermífugo"),"empty category");
 document.querySelector('[aria-label="Cadastrar vermífugo"]').click();await until(()=>button("Criar categoria"),"category shortcut");
 (await until(()=>button("Criar categoria")&&!button("Criar categoria").disabled&&button("Criar categoria"),"create category ready")).click();await until(()=>!button("Criar categoria")&&field("Nome do produto *")&&!field("Nome do produto *").disabled,"category created");
 fill("Nome do produto *","Vermífugo CI");fill("Custo (R$) *","10");assert(!field("Preço de venda (R$) *"),"internal supply must not have a sale price field");await until(()=>button("Cadastrar produto")&&!button("Cadastrar produto").disabled,"quick product ready");button("Cadastrar produto").click();
 await until(()=>document.body.innerText.includes("Insumo cadastrado. Vincule-o a um serviço"),"internal product registered but not selectable");assert(!document.querySelector('option[value="worm-ci"]'),"internal quick product appears in list");assert(writes[2].body.nome==="Vermífugo"&&writes[3].body.categoriaId==="worm"&&writes[3].body.produto.somenteInsumo===true&&writes[3].body.custoReferencia===10&&!Object.hasOwn(writes[3].body,"precoVenda"),"wrong quick category");layout();
 document.documentElement.dataset.applicationTest="pass";
}run().catch(fail);
