import React from "react";
import {createRoot} from "react-dom/client";
import {MemoryRouter,Routes,Route} from "react-router-dom";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import ConsultorioPage from "../../src/pages/ConsultorioPage.jsx";
import ClinicalIdentitySettings from "../../src/components/ClinicalIdentitySettings.jsx";
import {AuthProvider} from "../../src/context/AuthContext.jsx";
import api from "../../src/lib/api.js";
import {setStoredSession,setSelectedCompanyId} from "../../src/lib/storage.js";
import "../../src/index.css";
const company={id:"issue-ci",organizacaoId:"ci-org",nomeFantasia:"Empresa CI",tipo:"LOJA_CONSULTORIO",permissoes:["consultorio.acessar","consultorio.prontuario","consultorio.prescrever","consultorio.documentos"]};
setStoredSession({accessToken:"synthetic-issuance",usuario:{empresas:[company],organizacoes:[{id:"ci-org"}]}},false);setSelectedCompanyId(company.id);
const pet={id:"pet-ci",nome:"Paciente CI",especie:{nome:"Canina"},pesos:[]},client={id:"client-ci",nome:"Tutor CI",pets:[pet]},now=new Date().toISOString();
let current={id:"current-ci",pet,cliente:client,status:"EM_ATENDIMENTO",createdAt:now,updatedAt:now,procedimentos:[],vacinas:[],vermifugacoes:[],exames:[],prescricoes:[],documentos:[]};
const context={empresa:{nome:"Clínica CI",razaoSocial:"Clínica CI LTDA",cnpj:"12345678900001",telefone:"71999999999",email:"empresa@example.test",endereco:"Rua CI, 1",enderecoCompleto:true,registroCrmv:"Registro CI",marca:{logoUrl:"https://example.test/brand.png",corPrimaria:"#6551c8"}},tutor:{nome:"Tutor CI",cpf:"12345678901",endereco:"Rua CI, 2",enderecoCompleto:true},pet:{nome:"Paciente CI",sexo:"MACHO",especie:"Canina",raca:"SRD",nascimento:"2020-01-01",peso:"4.20"},profissional:{id:"vet",nome:"Veterinário CI",email:"vet@example.test",telefone:"71911111111",crmv:"CRMV-BA 123",endereco:"Rua CI, 1"}};
let clinicalConfig={empresa:{id:company.id,nome:"Clínica CI",cnpj:"12345678900001",registroCrmv:null,enderecoClinico:null,telefoneClinico:null,enderecoCadastrado:null,telefoneCadastrado:null},profissionais:[{id:"vet",nome:"Veterinário CI",email:"vet@example.test",crmv:null}]};
let types=[{id:"ATESTADO",nome:"Atestado"},{id:"RELATORIO",nome:"Relatório"},{id:"ORIENTACAO",nome:"Orientação"},{id:"OUTRO",nome:"Outro"}],writes=[],printed="";
window.open=()=>({opener:null,document:{open(){},write(s){printed=s},close(){}},focus(){},print(){},close(){}});
window.confirm=()=>true;
api.defaults.adapter=async config=>{
 const p=config.url,m=config.method;let data;
 if(m==="get"){
  if(p==="/consultorio/identificacao/configuracao")data={dados:clinicalConfig};
  else if(p==="/catalogo/itens")data={dados:[{id:"catalog-ci",nome:"Produto sintético",tipo:"PRODUTO"}]};
  else if(p.endsWith("/current-ci"))data={atendimento:{...current}};
  else if(p.endsWith("/contexto"))data={success:true,dados:context,contextoHash:"a".repeat(64),dataPrevia:now,tipos:[...types]};
  else if(p.endsWith("/anexos"))data={dados:[]};
  else throw Error("unexpected get "+p);
 }else if(m==="post"){
  const body=JSON.parse(config.data);writes.push({p,body});
  if(p.endsWith("/tipos-documento")){const type={id:"custom-ci",nome:body.nome};types.push(type);data={tipo:type};}
  else if(p.endsWith("/emitir")){const rx=p.includes("prescricoes"),titulo=rx?"Receituário simples":body.tipoId==="OUTRO"?body.tituloOutro:types.find(t=>t.id===body.tipoId).nome;
   const id={empresa:context.empresa,tutor:context.tutor,pet:context.pet,profissional:context.profissional};
   const record={id:"record-"+writes.length,titulo,emitidoEm:now,emitidaEm:now,itens:body.itens,emissao:{version:1,tipo:rx?"RECEITA":"DOCUMENTO",titulo,identificacao:id,emitidoEm:now,...(rx?{itens:body.itens,orientacoes:body.orientacoes}:{conteudo:body.conteudo})}};
   if(rx)current={...current,prescricoes:[record,...current.prescricoes]};else current={...current,documentos:[record,...current.documentos]};data={registro:record};
  }else throw Error("unexpected post "+p);
 }else if(m==="patch"&&p.startsWith("/consultorio/identificacao/")){
  const body=JSON.parse(config.data);writes.push({p,body});if(p.endsWith("/configuracao"))clinicalConfig={...clinicalConfig,empresa:{...clinicalConfig.empresa,...body}};else if(p.endsWith("/profissionais/vet"))clinicalConfig={...clinicalConfig,profissionais:[{...clinicalConfig.profissionais[0],...body}]};else throw Error("unexpected configuration patch");data={dados:clinicalConfig};
 }else throw Error("unexpected "+m+" "+p);
 return {data,status:200,statusText:"OK",headers:{},config};
};
const qc=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});
createRoot(document.getElementById("root")).render(<MemoryRouter initialEntries={["/consultorio/atendimentos/current-ci/prescricoes"]}><QueryClientProvider client={qc}><AuthProvider><Routes><Route path="/consultorio/atendimentos/:atendimentoId/:aba?" element={<ConsultorioPage/>}/></Routes></AuthProvider></QueryClientProvider></MemoryRouter>);
const assert=(v,m)=>{if(!v)throw Error(m)};
const until=async(fn,label)=>{for(let i=0;i<300;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,40))}throw Error("Timeout: "+label+" "+document.body.innerText.slice(0,1500))};
const button=(label,root=document)=>[...root.querySelectorAll("button")].find(b=>b.textContent.trim()===label);
const field=(label,root=document)=>[...root.querySelectorAll(".form-field")].find(x=>x.querySelector(".form-field__label")?.textContent===label)?.querySelector("input,textarea");
const fill=(label,value,root=document)=>{const el=field(label,root);assert(el,"missing field "+label);const proto=el.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,"value").set.call(el,value);el.dispatchEvent(new Event("input",{bubbles:true}));};
const choose=async(label,value)=>{const trigger=document.querySelector('button[role="combobox"][aria-label="'+label+'"]');assert(trigger,"missing select "+label);trigger.scrollIntoView({block:"center",behavior:"instant"});trigger.click();const option=await until(()=>[...document.querySelectorAll('[role="option"]')].find(x=>x.textContent.trim()===value),"option "+value);option.click();};
const rich=(label,html)=>{const el=document.querySelector('[aria-label="'+label+'"]');assert(el,"missing editor");el.innerHTML=html;el.dispatchEvent(new Event("input",{bubbles:true}));};
const layout=()=>assert(document.documentElement.scrollWidth<=innerWidth+2,"horizontal overflow");
const compactLayout=()=>{
 const paper=document.querySelector(".pv-paper.paper-rx-v2"),med=paper.querySelector(".rx-med"),facts=med.querySelector(".rx-facts"),items=[...facts.querySelectorAll(".rx-fact")];
 assert(items.length===5,"quantity, concentration, dose, frequency and duration must all be present");
 assert(getComputedStyle(facts).display==="flex"&&getComputedStyle(facts).flexWrap==="wrap","dosage facts must flow inline and wrap when needed");
 assert(items.every(x=>getComputedStyle(x.querySelector("small")).display==="inline"&&getComputedStyle(x.querySelector("strong")).display==="inline"),"labels and values must share a line");
 assert(items.every(x=>x.getBoundingClientRect().right<=facts.getBoundingClientRect().right+2),"dosage facts overflow the paper");
 // Exercise the same live stylesheet at A4 content width (180 mm).
 const sample=paper.cloneNode(true);sample.style.cssText+=";position:absolute;left:-10000px;top:0;width:680px;max-width:none;padding:0;box-sizing:border-box";
 document.body.append(sample);
 try {
  const original=sample.querySelector(".rx-med"),row=original.querySelector(".rx-facts"),first=[...row.querySelectorAll(".rx-fact")];
  assert(first.every(x=>Math.abs(x.getBoundingClientRect().top-first[0].getBoundingClientRect().top)<2),"standard five facts must fit one line at A4 width");
  assert(original.getBoundingClientRect().height<105,"short medication takes too much vertical space");
  assert(getComputedStyle(original).breakInside==="avoid","ordinary medication should stay together when paginated");
  for(let i=1;i<5;i++){const item=original.cloneNode(true);item.querySelector(".rx-med-top strong").textContent="Medicamento sintético "+(i+1);original.parentNode.insertBefore(item,sample.querySelector(".rx-sign"));}
  const all=[...sample.querySelectorAll(".rx-med")];assert(all.length===5,"multiple medications absent");
  const long=all.at(-1);long.querySelector(".rx-fact:last-child strong").textContent="Orientação personalizada ".repeat(12)+"FINAL";
  long.querySelector(".rx-instructions p").textContent="Instrução clínica extensa ".repeat(20)+"FIM";
  assert(long.querySelector(".rx-instructions").textContent.endsWith("FIM")&&long.querySelector(".rx-facts").textContent.includes("FINAL"),"long clinical text must be preserved");
  assert(long.scrollWidth<=long.clientWidth+2,"long clinical text must wrap without clipping");
  assert(all.slice(0,4).reduce((n,x)=>n+x.getBoundingClientRect().height,0)<420,"four standard medications should remain compact");
 }finally{sample.remove();}
};
const fail=e=>{document.documentElement.dataset.issueTest="fail";document.documentElement.dataset.issueError=String(e?.stack||e)};
window.addEventListener("error",e=>fail(e.error||e.message));window.addEventListener("unhandledrejection",e=>fail(e.reason));
async function identity(){await until(()=>field("CRMV do profissional *"),"identity");assert(field("CRMV do profissional *").disabled&&field("CRMV do profissional *").value==="CRMV-BA 123","CRMV must come from registration and be read only");assert(!field("Registro CRMV do estabelecimento *")&&!field("Endereço profissional completo *")&&!field("E-mail profissional"),"repetitive professional fields should not render");document.querySelector(".pv-issuance-ident input[type=checkbox]").click();}
async function run(){
 (await until(()=>button("Nova receita"),"new prescription")).click();await identity();layout();
 await choose("Tipo de fórmula 1","Fórmula manipulada");await choose("Tipo de fórmula 1","Farmácia humana");await choose("Tipo de fórmula 1","Farmácia veterinária");fill("Medicamento / fórmula *","Produto CI");fill("Quantidade *","1");await choose("Unidade de quantidade","unidade(s)");await choose("Via de uso / administração *","Outro (especificar)");fill("Via personalizada","Via informada");fill("Concentração","2,5");await choose("Unidade de concentração","mg/mL");fill("Dose","0,5");await choose("Unidade de dose","mL");await choose("Frequência","A cada");fill("Intervalo","12");await choose("Unidade de frequência","hora(s)");fill("Duração","3");await choose("Período","dia(s)");fill("Posologia e instruções de uso *","Texto sintético");
 rich("Informações complementares","<p>Observação <strong>formatada</strong></p>");await new Promise(r=>setTimeout(r,50));
 button("Visualizar prévia").click();await until(()=>button("Confirmar emissão"),"preview");assert(writes.length===0,"draft persisted before confirmation");assert(document.querySelector(".pv-paper").textContent.includes("Tutor CI"),"identity missing");assert(document.querySelector(".pv-paper strong")&&document.querySelector(".pv-paper .paper-rich strong")?.textContent==="formatada","rich formatting lost: "+document.querySelector(".pv-paper").innerHTML.slice(0,2200));assert(document.querySelector(".rx-watermark")?.getAttribute("src")==="https://example.test/brand.png","brand missing");assert(document.querySelector(".rx-facts").textContent.includes("2,5 mg/mL"),"concentration missing");assert(document.querySelector(".rx-stamp-area")&&document.querySelector(".rx-credit")?.textContent==="Gerado pelo sistema PointVet","stamp reserve or system credit missing");assert(!document.querySelector(".pv-paper").textContent.includes("vet@example.test")&&!document.querySelector(".pv-paper").textContent.includes("71911111111")&&document.querySelector(".rx-brand").textContent.includes("71999999999"),"private contacts must not appear in the preview");assert(!document.querySelector(".rx-title").textContent.includes("℞"),"Rx symbol must not appear");compactLayout();layout();
 button("Voltar para editar").click();await until(()=>field("Quantidade *")?.value==="1","edit retained");fill("Quantidade *","2");button("Visualizar prévia").click();await until(()=>button("Confirmar emissão")&&!button("Confirmar emissão").disabled,"ready");button("Confirmar emissão").click();
 await until(()=>button("Imprimir duas vias")&&!button("Imprimir duas vias").disabled,"issued result");assert(writes.length===1&&writes[0].body.itens[0].quantidade==="2 unidades","edit before emission");assert(writes[0].body.itens[0].dose==="0,5 mL"&&writes[0].body.itens[0].frequencia==="A cada 12 horas"&&writes[0].body.itens[0].duracao==="3 dias","structured fields not emitted");assert(writes[0].body.itens[0].formula==="FARMACIA_VETERINARIA","pharmacy type must be submitted");assert(!("crmv" in writes[0].body.identificacao)&&!("registroEstabelecimento" in writes[0].body.identificacao),"issuer identity must not be sent by editor");assert(writes[0].body.contextoHash==="a".repeat(64),"context revision absent");
 button("Imprimir duas vias").click();assert(printed.includes("1ª via")&&printed.includes("2ª via")&&printed.includes("CRMV-BA 123")&&printed.includes("Farmácia veterinária")&&printed.includes("Registro CI")&&printed.includes("rx-watermark")&&printed.includes("brand.png"),"print copies or identity missing");const printDoc=new DOMParser().parseFromString(printed,"text/html");assert(printDoc.querySelectorAll(".rx-fact").length===10&&printDoc.querySelectorAll(".rx-instructions").length===2,"compact layout must appear on both printed copies");
 button("Voltar à lista").click();await until(()=>button("Consultar"),"history");button("Consultar").click();await until(()=>button("Imprimir duas vias"),"reprint");button("Voltar à lista").click();
 button("Documentos").click();(await until(()=>button("Novo documento"),"docs")).click();await identity();
 document.querySelector('[aria-label="Cadastrar tipo de documento"]').click();await until(()=>field("Nome do tipo *"),"type modal");fill("Nome do tipo *","Declaração CI");button("Cadastrar tipo").click();await until(()=>field("Título do documento")?.value==="Declaração CI","custom title");assert(field("Título do documento").disabled,"canonical title editable");
 rich("Conteúdo do documento","<p>Declaração <strong>formatada</strong></p>");await new Promise(r=>setTimeout(r,50));button("Visualizar prévia").click();await until(()=>button("Confirmar emissão")&&!button("Confirmar emissão").disabled,"document ready");assert(document.querySelector(".pv-paper h1").textContent==="Declaração CI","title wrong");button("Confirmar emissão").click();await until(()=>button("Imprimir duas vias"),"document issued");assert(writes.at(-1).body.tipoId==="custom-ci","custom type not emitted");layout();
 const host=document.createElement("div");document.getElementById("root").style.display="none";document.body.append(host);
 createRoot(host).render(<QueryClientProvider client={qc}><ClinicalIdentitySettings companyId={company.id} organizationId="ci-org"/></QueryClientProvider>);
 await until(()=>field("Registro CRMV do estabelecimento",host),"clinical configuration");
 fill("Registro CRMV do estabelecimento","Registro CI",host);fill("Endereço da clínica (alternativo)","Endereço clínico CI",host);fill("Telefone da clínica (alternativo)","71999999999",host);
 button("Salvar dados do estabelecimento",host).click();await until(()=>clinicalConfig.empresa.registroCrmv==="Registro CI","save establishment");
 fill("CRMV do profissional","CRMV-BA 123",host);await until(()=>button("Salvar CRMV",host)&&!button("Salvar CRMV",host).disabled,"enable professional");button("Salvar CRMV",host).click();await until(()=>clinicalConfig.profissionais[0].crmv==="CRMV-BA 123","save registration");layout();
 document.documentElement.dataset.issueTest="pass";
}run().catch(fail);
