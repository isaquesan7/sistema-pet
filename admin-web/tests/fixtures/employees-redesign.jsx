import React,{StrictMode} from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import EmployeesPage from "../../src/pages/EmployeesPage.jsx";
import {AuthProvider,useAuth} from "../../src/context/AuthContext.jsx";
import api from "../../src/lib/api.js";
import {setStoredSession,setSelectedCompanyId} from "../../src/lib/storage.js";
import "../../src/index.css";
const org="employees-ci",c1={id:"company-one",organizacaoId:org,nomeFantasia:"Empresa CI A",tipo:"LOJA_CONSULTORIO",permissoes:["funcionarios.visualizar","funcionarios.gerenciar"]},c2={id:"company-two",organizacaoId:org,nomeFantasia:"Empresa CI B",tipo:"BANHO_TOSA",permissoes:["funcionarios.visualizar","funcionarios.gerenciar"]},readonly={id:"read-only",organizacaoId:org,nomeFantasia:"Empresa leitura",tipo:"LOJA_CONSULTORIO",permissoes:["funcionarios.visualizar"]};
setStoredSession({accessToken:"employees-synthetic",usuario:{empresas:[c1,c2,readonly],organizacoes:[{id:org,modulos:["PONTO"]}]}},false);setSelectedCompanyId(c1.id);
let roles=[{id:"role-1",nome:"Atendimento",descricao:"Atendimento ao público",ativo:true},{id:"role-2",nome:"Função antiga",descricao:"Histórico",ativo:false}];
const links=(companies)=>companies.map(item=>({...item,ativo:true,empresa:[c1,c2,readonly].find(c=>c.id===item.empresaId)}));
let employees=[{id:"emp1",nome:"Pessoa CI",cpf:"12345678900",telefone:"71987654321",matricula:"M001",funcaoId:"role-2",funcao:roles[1],status:"ATIVO",email:"ci@example.test",dataAdmissao:"2026-12-01T00:00:00.000Z",dataDemissao:null,salarioBase:"900",observacoes:"Histórico CI",usuario:{email:"login@example.test"},empresas:links([{empresaId:c1.id,principal:true},{empresaId:c2.id,principal:false}]),jornadas:[{empresaId:c1.id,diaSemana:1,entradaPrevista:"09:00",saidaPrevista:"16:00",inicioIntervalo:"12:00",fimIntervalo:"13:00",toleranciaMinutos:10,ativo:true},{empresaId:c2.id,diaSemana:1,entradaPrevista:"13:00",saidaPrevista:"17:00",inicioIntervalo:null,fimIntervalo:null,toleranciaMinutos:5,ativo:true}]},{id:"emp2",nome:"Outra pessoa CI",status:"FERIAS",matricula:"M002",funcaoId:"role-1",funcao:roles[0],empresas:links([{empresaId:c2.id,principal:true}]),jornadas:[]}];
const writes=[],reads=[];
function recordEmployee(body,old={}){return {...old,...body,funcao:roles.find(r=>r.id===body.funcaoId)||null,empresas:links(body.empresas)};}
api.defaults.adapter=async config=>{
 const path=config.url,method=config.method,params=config.params||{};let data;
 if(method==="get"){
  reads.push({path,params});
  if(path==="/funcionarios"){const q=String(params.busca||"").toLowerCase();data={dados:employees.filter(x=>!q||[x.nome,x.cpf,x.matricula].some(v=>String(v||"").toLowerCase().includes(q)))};}
  else if(path==="/funcionarios/funcoes")data={dados:roles};
  else throw Error("Unexpected read "+path);
 }else{
  const body=JSON.parse(config.data);writes.push({method,path,body});
  if(path==="/funcionarios"&&method==="post"){const employee=recordEmployee({...body,matricula:body.matricula||"MAT-TEST00000001"},{id:"emp3",jornadas:[]});employees=[...employees,employee];data={funcionario:employee};}
  else if(path==="/funcionarios/emp1"&&method==="patch"){employees=employees.map(e=>e.id==="emp1"?recordEmployee(body,e):e);data={funcionario:employees[0]};}
  else if(path==="/funcionarios/funcoes"&&method==="post"){roles=[...roles,{id:"role-3",...body}];data={funcao:roles.at(-1)};}
  else if(path==="/funcionarios/funcoes/role-1"&&method==="patch"){roles=roles.map(r=>r.id==="role-1"?{...r,...body}:r);data={funcao:roles[0]};}
  else if(path==="/funcionarios/emp1/jornadas"&&method==="put"){employees=employees.map(e=>e.id==="emp1"?{...e,jornadas:[...e.jornadas.filter(j=>!body.jornadas.some(x=>x.empresaId===j.empresaId&&x.diaSemana===j.diaSemana)),...body.jornadas]}:e);data={jornadas:employees[0].jornadas};}
  else throw Error("Unexpected write "+path);
 }
 return{data,status:200,statusText:"OK",headers:{},config};
};
function Fixture(){const {selectCompany}=useAuth();return <><button type="button" aria-label="Alternar para somente leitura" onClick={()=>selectCompany(readonly.id)}>Somente leitura</button><EmployeesPage/></>;}
const qc=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});
createRoot(document.getElementById("root")).render(<StrictMode><QueryClientProvider client={qc}><AuthProvider><Fixture/></AuthProvider></QueryClientProvider></StrictMode>);
const fail=e=>{document.documentElement.dataset.employeeTest="fail";document.documentElement.dataset.employeeError=String(e?.stack||e);};
window.addEventListener("error",e=>fail(e.error||e.message));window.addEventListener("unhandledrejection",e=>fail(e.reason));
const assert=(v,m)=>{if(!v)throw Error(m);};
const until=async(fn,label)=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,30));}throw Error("Timeout: "+label+" | "+document.body.innerText.slice(0,1800));};
const byLabel=(label,d=document)=>d.querySelector('[aria-label="'+label+'"]');
const btn=(txt,d=document)=>[...d.querySelectorAll("button")].find(b=>b.textContent.trim()===txt);
const dlg=()=>document.querySelector('[role="dialog"]');
const open=title=>until(()=>dlg()?.getAttribute("aria-label")===title&&dlg(),title);
const field=(d,label)=>[...d.querySelectorAll("label")].find(x=>x.querySelector(".form-field__label")?.textContent===label)?.querySelector("input,textarea");
function set(el,v){assert(el,"missing input");const proto=el.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,"value").set.call(el,v);el.dispatchEvent(new Event("input",{bubbles:true}));}
async function choose(d,label,text){const trigger=d.querySelector('button[role="combobox"][aria-label="'+label+'"]');assert(trigger,"styled select "+label);trigger.scrollIntoView({block:"nearest"});const wrap=trigger.closest("label");assert(wrap?.control===trigger,"native select intercepts label");wrap.querySelector("span").click();await until(()=>trigger.getAttribute("aria-expanded")==="true","open "+label);const opt=[...document.querySelectorAll('[role="option"]')].find(e=>e.textContent.trim()===text);assert(opt,"option "+text);opt.click();await until(()=>trigger.getAttribute("aria-expanded")==="false","close "+label);}
function layout(d,drawer=false){const body=d.querySelector(".modal-card__body"),footer=d.querySelector(".modal-card__footer").getBoundingClientRect();assert(body.scrollWidth<=body.clientWidth+2,"modal overflow "+body.scrollWidth+"/"+body.clientWidth);assert(footer.bottom<=innerHeight+2&&footer.top>=0,"footer not visible");if(drawer){const rect=d.getBoundingClientRect();assert(d.classList.contains("pv-drawer")&&Math.abs(rect.right-innerWidth)<2,"drawer not anchored");}}
async function run(){
 await until(()=>byLabel("Editar Pessoa CI"),"employee list");
 assert(document.querySelectorAll(".pv-directory-metric").length===4,"four metrics");
 assert(document.documentElement.scrollWidth<=innerWidth+2,"page overflow");
 assert(document.querySelector("tbody").textContent.includes("01/12/2026"),"admission date shifted");
 set(byLabel("Buscar funcionário"),"M001");await until(()=>reads.some(r=>r.params.busca==="M001")&&document.querySelectorAll("tbody tr").length===1,"server search");
 btn("Limpar filtros").click();await until(()=>document.querySelectorAll("tbody tr").length===2,"clear search");
 await choose(document,"Filtrar situação","Férias");await until(()=>document.querySelectorAll("tbody tr").length===1&&byLabel("Editar Outra pessoa CI"),"status filter");
 await choose(document,"Filtrar empresa","Empresa CI A");await until(()=>document.body.textContent.includes("Nenhum funcionário encontrado"),"combined filters");
 btn("Limpar filtros").click();await until(()=>byLabel("Editar Pessoa CI"),"clear filters");
 btn("Funções").click();let d=await open("Funções da equipe");layout(d,true);byLabel("Editar função Atendimento",d).click();d=await open("Editar função");layout(d,true);
 set(field(d,"Descrição"),"Descrição revisada");btn("Salvar alterações",d).click();await until(()=>!dlg(),"role edit saved");assert(writes.some(w=>w.path==="/funcionarios/funcoes/role-1"&&w.body.descricao==="Descrição revisada"&&w.body.ativo===true),"role edit payload");
 btn("Funções").click();d=await open("Funções da equipe");set(field(d,"Nome da função *"),"Nova função CI");btn("Cadastrar função",d).click();await until(()=>!dlg(),"role create saved");assert(writes.some(w=>w.method==="post"&&w.path==="/funcionarios/funcoes"&&w.body.nome==="Nova função CI"),"role create payload");
 btn("Novo funcionário").click();d=await open("Novo funcionário");layout(d,true);set(field(d,"Nome *"),"Novo funcionário CI");assert(field(d,"Matrícula").placeholder==="Gerada automaticamente"&&field(d,"Matrícula").value==="","automatic registration hint");
 await choose(d,"Função","Nova função CI");await choose(d,"Status","Ativo");set(field(d,"Salário base (R$)"),"1250");set(field(d,"Admissão"),"2026-12-17");
 btn("Cadastrar funcionário",d).click();await until(()=>d.textContent.includes("Selecione pelo menos uma empresa"),"required company");assert(!writes.some(w=>w.path==="/funcionarios"),"sent without company");
 byLabel("Vincular Empresa CI A",d).click();await until(()=>byLabel("Principal Empresa CI A",d)?.checked,"first company principal");
 byLabel("Vincular Empresa CI B",d).click();await until(()=>byLabel("Principal Empresa CI B",d),"second company linked");byLabel("Principal Empresa CI B",d).click();
 await until(()=>byLabel("Principal Empresa CI B",d).checked,"principal selected");layout(d,true);btn("Cadastrar funcionário",d).click();await until(()=>!dlg()&&byLabel("Editar Novo funcionário CI"),"new employee saved");
 const created=writes.find(w=>w.path==="/funcionarios"&&w.method==="post");assert(created.body.matricula===null&&document.body.textContent.includes("MAT-TEST00000001")&&created.body.nome==="Novo funcionário CI"&&created.body.funcaoId==="role-3"&&created.body.salarioBase===1250&&created.body.dataAdmissao==="2026-12-17"&&created.body.empresas.length===2&&created.body.empresas.find(x=>x.empresaId===c2.id).principal,"registration payload");
 byLabel("Editar Pessoa CI").click();d=await open("Editar funcionário");layout(d,true);assert(field(d,"Nome *").value==="Pessoa CI"&&Number(field(d,"Salário base (R$)").value)===900&&field(d,"Admissão").value==="2026-12-01","edit values");assert(d.querySelector('select[aria-label="Função"]').value==="role-2","inactive role preserved");assert(d.textContent.includes("login@example.test"),"login notice");
 set(field(d,"Observações"),"Observação revisada");btn("Salvar alterações",d).click();await until(()=>!dlg(),"employee edited");
 const edited=writes.find(w=>w.path==="/funcionarios/emp1"&&w.method==="patch");assert(edited.body.funcaoId==="role-2"&&edited.body.empresas.length===2&&edited.body.empresas[0].principal&&edited.body.salarioBase===900&&edited.body.observacoes==="Observação revisada"&&!Object.hasOwn(edited.body,"usuarioId"),"edit lost existing data");
 byLabel("Jornada de Pessoa CI").click();d=await open("Jornada — Pessoa CI");layout(d);assert(d.querySelectorAll(".pv-employee-journey-day").length===7,"week count");assert(byLabel("Entrada Segunda",d).value==="09:00","company A schedule");
 await choose(d,"Empresa da jornada","Empresa CI B");assert(byLabel("Entrada Segunda",d).value==="13:00"&&byLabel("Início pausa Segunda",d).value===""&&byLabel("Fim pausa Segunda",d).value==="","preserve no break");
 set(byLabel("Entrada Segunda",d),"14:00");await until(()=>d.querySelector('button[aria-label="Empresa da jornada"]').disabled,"dirty company switch protected");
 btn("Reverter alterações",d).click();await until(()=>byLabel("Entrada Segunda",d).value==="13:00"&&!d.querySelector('button[aria-label="Empresa da jornada"]').disabled,"revert schedule");
 set(byLabel("Entrada Segunda",d),"14:00");await until(()=>byLabel("Entrada Segunda",d).value==="14:00","change time");
 byLabel("Ativar Domingo",d).click();await until(()=>!byLabel("Entrada Domingo",d).disabled,"enable day");
 btn("Salvar jornada",d).click();await until(()=>!dlg(),"journey saved");
 const journey=writes.find(w=>w.path==="/funcionarios/emp1/jornadas");assert(journey.body.jornadas.length===7&&journey.body.jornadas.every(j=>j.empresaId===c2.id),"wrong company saved");const monday=journey.body.jornadas.find(j=>j.diaSemana===1);assert(monday.entradaPrevista==="14:00"&&monday.inicioIntervalo===null&&monday.fimIntervalo===null&&monday.toleranciaMinutos===5,"journey payload");assert(employees[0].jornadas.find(j=>j.empresaId===c1.id&&j.diaSemana===1).entradaPrevista==="09:00","other company modified");
 byLabel("Alternar para somente leitura").click();await until(()=>btn("Novo funcionário").disabled&&byLabel("Editar Pessoa CI")?.disabled&&byLabel("Jornada de Pessoa CI")?.disabled&&btn("Funções").disabled,"read-only action permissions");
 assert(document.documentElement.scrollWidth<=innerWidth+2,"final layout overflow");document.documentElement.dataset.employeeTest="pass";
}
run().catch(fail);
