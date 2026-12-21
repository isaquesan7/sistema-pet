import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {AuthProvider,useAuth} from "../../src/context/AuthContext.jsx";
import {setStoredSession,setSelectedCompanyId} from "../../src/lib/storage.js";
import api from "../../src/lib/api.js";
import Settings from "../../src/pages/SettingsPage.jsx";
import Fiscal from "../../src/pages/FiscalPage.jsx";
import "../../src/index.css";

const permissions=["organizacao.gerenciar","cadastros.gerenciar","catalogo.gerenciar","fiscal.gerenciar","fiscal.emitir","fiscal.cancelar"];
const a={id:"company-a",organizacaoId:"org-a",nomeFantasia:"Clínica Alfa",cnpj:"00000000000001",permissoes:permissions},b={id:"company-b",organizacaoId:"org-b",nomeFantasia:"Clínica Beta",permissoes:[]};
const org={id:"org-a",nome:"Clínica Alfa",configuracao:{nomeExibicao:"Clínica Alfa",logoUrl:"",corPrimaria:"#6553ce",corSecundaria:"#14b8a6",timezone:"America/Sao_Paulo",moeda:"BRL",whatsapp:"71912345678",telefone:"",email:""}};
setStoredSession({accessToken:"ci",usuario:{id:"user",empresas:[a,b],organizacoes:[org,{id:"org-b",nome:"Clínica Beta"}]}},false);setSelectedCompanyId(a.id);
const png="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4GQAAAAASUVORK5CYII=";
const calls=[];let failUpload=true,config={regime:"SIMPLES_NACIONAL",ambiente:"HOMOLOGACAO",empresa:a,provedorFiscal:"development",serieNfe:"1"};
let nfce={disponivel:true,emissaoDisponivel:true,emitenteCompleto:true,criptografiaConfigurada:true,armazenamentoConfigurado:true,habilitada:false,crt:4,ambiente:"HOMOLOGACAO",meiSobDemanda:true,emissaoAutomaticaVenda:false,credencial:null,series:[],caixas:[{id:"caixa-a",nome:"Caixa principal"}]};
let items=[{id:"item-a",nome:"Vacina V10",tipo:"PRODUTO",fiscalPronto:false,fiscalConfig:{ncm:"12345678"}},{id:"item-b",nome:"Consulta",tipo:"SERVICO",fiscalPronto:true,fiscalConfig:{codigoServicoMunicipal:"123",aliquotaIss:3}}];
let species=[{id:"s1",nome:"Cão"},{id:"s2",nome:"Gato"}],categories=[{id:"c1",nome:"Vacina",tipo:"PRODUTO",_count:{itens:1}},{id:"c2",nome:"Consulta",tipo:"SERVICO"}];
let mods=[{modulo:"PDV",habilitado:true,contratado:true},{modulo:"FISCAL",habilitado:false,contratado:false}];
api.defaults.adapter=async c=>{
 const method=c.method.toUpperCase(),path=c.url,body=typeof c.data==="string"?JSON.parse(c.data):c.data,company=c.headers["X-Empresa-Id"];
 calls.push({method,path,body,company,params:c.params});
 const ok=data=>({status:200,statusText:"OK",data,headers:{},config:c});
 if(path==="/organizacao/atual")return ok({organizacao:company===a.id?{...org,configuracao:{...org.configuracao}}:{id:"org-b",nome:"Clínica Beta",configuracao:{}}});
 if(path==="/organizacao/configuracao"&&method==="PATCH"){if(body.logoArquivo&&failUpload){failUpload=false;throw Error("Falha de upload CI");}const {logoArquivo,...rest}=body;org.configuracao={...org.configuracao,...rest,...(logoArquivo?{logoUrl:"data:image/png;base64,"+logoArquivo.base64}:{})};return ok({configuracao:org.configuracao});}
 if(path==="/pets/catalogos/especies"&&method==="GET")return ok({dados:species});
 if(path==="/pets/catalogos/especies"&&method==="POST"){species.push({id:"new",nome:body.nome});return ok({success:true});}
 if(path==="/pets/catalogos/racas")return ok({dados:[{id:"r1",nome:"Yorkshire",especie:{nome:"Cão"},especieId:"s1"}]});
 if(path==="/catalogo/categorias")return ok({dados:categories.filter(i=>i.tipo===c.params?.tipo)});
 if(path==="/organizacao/modulos")return ok({dados:mods.map(x=>({...x}))});
 if(path==="/organizacao/modulos/PDV"){mods[0].habilitado=body.habilitado;return ok({success:true});}
 if(path==="/fiscal/resumo")return ok({resumo:{configurado:true,provedor:"development",ambiente:"HOMOLOGACAO",documentos:{autorizados:1,pendentes:1,erros:0},itens:{total:2,configurados:1,pendentes:1}}});
 if(path==="/fiscal/configuracao") {if(method==="PUT"){config={...config,...body};return ok({success:true});}return ok({configuracao:config});}
 if(path.startsWith("/fiscal/nfce/")&&company!==a.id)throw Error("Wrong CNPJ");
 if(path==="/fiscal/nfce/configuracao"){if(method==="PUT"){nfce={...nfce,...body};config={...config,nfceHabilitada:body.habilitada,emissaoAutomaticaVenda:body.emissaoAutomaticaVenda};}return ok({...nfce});}
 if(path==="/fiscal/nfce/credencial"){nfce.credencial={idCsc:body.idCsc,certificadoValidoAte:"2035-01-01T00:00:00Z"};return ok({credencial:nfce.credencial});}
 if(path==="/fiscal/nfce/status-sefaz")return ok({status:{ambiente:"HOMOLOGACAO",uf:"BA",disponivel:true,cStat:107,mensagem:"Serviço de homologação em operação.",consultadoEm:"2026-12-21T14:00:00Z"}});
 if(path==="/fiscal/nfce/series"){nfce.series=[{id:"s-a",ativo:true,...body}];return ok({serie:nfce.series[0]});}
 if(path==="/fiscal/itens")return ok({dados:items.filter(i=>(!c.params?.pendente||!i.fiscalPronto)&&(!c.params?.busca||i.nome.toLowerCase().includes(c.params.busca.toLowerCase())))});
 if(path==="/fiscal/itens/item-a"){items[0].fiscalConfig={...body};items[0].fiscalPronto=true;return ok({success:true});}
 if(path==="/fiscal/vendas")return ok({dados:[{id:"sale",numero:17,valorTotal:210,cliente:{nome:"Cliente Teste"},tiposPossiveis:["RECIBO","NFCE","NFSE"],particaoFiscal:{totalVenda:210,mercadorias:50,servicos:160,itensNaoClassificados:0},documentosFiscais:[]}]});
 if(path==="/fiscal/vendas/sale/validacao")return ok({validacao:{ok:true,valorDocumento:c.params?.tipo==="NFCE"?50:c.params?.tipo==="NFSE"?160:210,particaoFiscal:{totalVenda:210,mercadorias:50,servicos:160,itensNaoClassificados:0}}});
 if(path==="/fiscal/documentos"&&method==="GET")return ok({dados:[]});
 throw Error("Unexpected "+method+" "+path);
};
function Harness(){const [fiscal,setFiscal]=useState(false);const {selectCompany}=useAuth();return <><button onClick={()=>setFiscal(x=>!x)}>Alternar área CI</button><button onClick={()=>selectCompany(b.id)}>Trocar organização CI</button>{fiscal?<Fiscal/>:<Settings/>}</>;}
const qc=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false,staleTime:0}}});
createRoot(document.getElementById("root")).render(<QueryClientProvider client={qc}><AuthProvider><Harness/></AuthProvider></QueryClientProvider>);
const assert=(v,m)=>{if(!v)throw Error(m);};
const until=async(fn,label)=>{for(let i=0;i<250;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,40));}throw Error("Timeout "+label);};
const byText=(s,root=document)=>[...root.querySelectorAll("button")].find(b=>b.textContent.trim()===s&&b.getClientRects().length);
const click=async(s,root=document)=>{const e=await until(()=>byText(s,root),s);assert(!e.disabled,s+" disabled");e.click();};
const input=(el,value)=>{Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,"value").set.call(el,value);el.dispatchEvent(new Event("input",{bubbles:true}));};
const field=text=>[...document.querySelectorAll(".form-field")].find(x=>x.querySelector(".form-field__label")?.textContent===text)?.querySelector("input,textarea");
const overflow=()=>assert(document.documentElement.scrollWidth<=innerWidth+1,"Horizontal overflow "+document.documentElement.scrollWidth+" / "+innerWidth);
const pick=file=>{const dt=new DataTransfer();dt.items.add(file);const el=document.querySelector('input[type="file"]');el.files=dt.files;el.dispatchEvent(new Event("change",{bubbles:true}));};
const pngFile=()=>new File([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],"marca.png",{type:"image/png"});
async function run(){
 await until(()=>field("Nome de exibição")?.value==="Clínica Alfa","brand");overflow();
 assert(field("WhatsApp").value==="(71) 91234-5678","existing contact mask");
 const patchCount=()=>calls.filter(c=>c.method==="PATCH"&&c.path==="/organizacao/configuracao").length;
 const beforeContacts=patchCount();
 input(field("WhatsApp"),"719123456789");input(field("E-mail"),"inválido");await click("Salvar identidade");
 await until(()=>document.body.textContent.includes("Revise os campos destacados"),"contact validation");
 assert(patchCount()===beforeContacts,"invalid contact sent");
 assert(field("WhatsApp").getAttribute("aria-invalid")==="true"&&field("E-mail").getAttribute("aria-invalid")==="true","missing field errors");
 input(field("WhatsApp"),"+55 (71) 99876-5432");input(field("Telefone"),"7134567890");input(field("E-mail"),"contato@example.com");
 await until(()=>field("WhatsApp").value==="(71) 99876-5432"&&field("Telefone").value==="(71) 3456-7890","contact masks");
 const timezoneTrigger=document.querySelector('[role="combobox"][aria-label="Fuso horário"]');timezoneTrigger.scrollIntoView({block:"center"});timezoneTrigger.click();
 const bahia=await until(()=>[...document.querySelectorAll('[role="option"]')].find(o=>o.textContent.includes("Salvador")),"timezone options");bahia.click();
 const currencyTrigger=document.querySelector('[role="combobox"][aria-label="Moeda"]');currencyTrigger.scrollIntoView({block:"center"});currencyTrigger.click();
 await until(()=>document.querySelector('[role="option"]')?.textContent.includes("Real brasileiro"),"currency options");assert(document.querySelectorAll('[role="option"]').length===1,"unsupported currency exposed");document.querySelector('[role="option"]').click();
 await click("Salvar identidade");await until(()=>document.body.textContent.includes("Identidade salva"),"contacts saved");
 const contactPatch=calls.filter(c=>c.method==="PATCH"&&c.path==="/organizacao/configuracao").at(-1).body;
 assert(contactPatch.whatsapp==="71998765432"&&contactPatch.telefone==="7134567890"&&contactPatch.email==="contato@example.com"&&contactPatch.timezone==="America/Bahia","normalized contact patch");
 await until(()=>field("WhatsApp").value==="(71) 99876-5432","saved contact mask");overflow();

 pick(new File(["bad"],"bad.svg",{type:"image/svg+xml"}));await until(()=>document.body.textContent.includes("Selecione uma imagem"),"invalid file");
 pick(pngFile());await until(()=>document.body.textContent.includes("marca.png"),"preview");
 assert(document.querySelector(".brand-preview img")?.src.startsWith("data:image/png"),"no preview");
 await click("Salvar identidade");await until(()=>document.body.textContent.includes("Falha de upload CI"),"failure");
 assert(document.body.textContent.includes("marca.png"),"lost draft");
 await click("Salvar identidade");await until(()=>document.body.textContent.includes("Identidade salva"),"save logo");
 assert(calls.some(c=>c.body?.logoArquivo?.base64===png),"upload missing");
 await click("Espécies");await until(()=>document.body.textContent.includes("Gato"),"species");
 input(document.querySelector(".admin-search input"),"cao");await until(()=>document.querySelectorAll(".settings-row").length===1,"accent search");
 await click("Nova espécie");let modal=await until(()=>document.querySelector('[role="dialog"]'),"species modal");overflow();input(modal.querySelector("input"),"Coelho");await click("Salvar",modal);await until(()=>!document.querySelector('[role="dialog"]'),"species saved");
 await click("Raças");await until(()=>document.body.textContent.includes("Yorkshire"),"breeds");overflow();
 await click("Categorias");await until(()=>document.body.textContent.includes("Vacina"),"categories");await click("Serviços");await until(()=>document.body.textContent.includes("Consulta"),"service categories");
 await click("Módulos");await until(()=>document.querySelector('[role="switch"][aria-label="Fiscal"]'),"modules");
 assert(document.querySelector('[role="switch"][aria-label="Fiscal"]').disabled,"uncontracted module");overflow();
 await click("Alternar área CI");await until(()=>document.body.textContent.includes("Checklist do CNPJ"),"fiscal overview");overflow();
 await click("Vendas");await until(()=>document.body.textContent.includes("Cliente Teste"),"sales");assert(document.body.textContent.includes("Mercadorias:")&&document.body.textContent.includes("Serviços:"),"fiscal shares visible");
 await click("Documento");modal=await until(()=>document.querySelector('[role="dialog"]'),"issue modal");await until(()=>byText("Adicionar à fila",modal)&&!byText("Adicionar à fila",modal).disabled,"validation");assert(modal.textContent.includes("Separação fiscal desta venda")&&modal.textContent.includes("Nenhuma nova cobrança"),"fiscal preview and no duplicate payment");overflow();await click("Cancelar",modal);
 await click("Tributação");await until(()=>document.body.textContent.includes("Vacina V10"),"tax items");document.querySelector('.fiscal-check-inline input').click();await until(()=>document.querySelectorAll(".fiscal-table tbody tr").length===1&&document.querySelector('[aria-label="Editar tributação de Vacina V10"]'),"pending filter");
 (await until(()=>document.querySelector('[aria-label="Editar tributação de Vacina V10"]'),"pending tax edit")).click();modal=await until(()=>document.querySelector('[role="dialog"]'),"tax modal");input(modal.querySelector('input[maxlength="8"]'),"87654321");await click("Salvar",modal);await until(()=>!document.querySelector('[role="dialog"]'),"fiscal save");assert(calls.some(c=>c.path==="/fiscal/itens/item-a"&&c.body.ncm==="87654321"),"tax payload");
 document.querySelector('.fiscal-check-inline input').click();
 (await until(()=>document.querySelector('[aria-label="Editar tributação de Vacina V10"]'),"ST item edit")).click();modal=await until(()=>document.querySelector('[role="dialog"]'),"ST modal");
 input(field("Origem"),"0");input(field("CEST"),"2200100");input(field("CFOP"),"5405");input(field("CST / CSOSN"),"500");
 await until(()=>modal.textContent.includes("Informar dados de retenção"),"ST fields");
 [...modal.querySelectorAll('.fiscal-auto')].find(x=>x.textContent.includes('Informar dados de retenção')).querySelector('input').click();
 await until(()=>field("Referência fiscal / documento de origem"),"ST reference");
 assert(byText("Salvar",modal).disabled,"incomplete ST blocks save");
 for(const [label,value] of [["Referência fiscal / documento de origem","CI origem"],["Base ST por unidade (R$)","9.1250"],["Alíquota ST (%)","18"],["ICMS do substituto por unidade (R$)","0.70"],["ICMS-ST retido por unidade (R$)","0.9225"]])input(field(label),value);
 const fcpTrigger=await until(()=>modal.querySelector('[role="combobox"][aria-label="FCP-ST retido"]'),"FCP chooser");fcpTrigger.scrollIntoView({block:"center"});fcpTrigger.click();
 (await until(()=>[...document.querySelectorAll('[role="option"]')].find(o=>o.textContent.includes("Não se aplica")),"FCP explicit absence")).click();
 [...modal.querySelectorAll('.fiscal-auto')].find(x=>x.textContent.includes('Confirmar perfil de varejo no DAS')).querySelector('input').click();
 await until(()=>field("Referência da classificação IBS/CBS"),"RTC item reference");assert(byText("Salvar",modal).disabled,"RTC reference mandatory");
 input(field("Referência da classificação IBS/CBS"),"CI contabilidade item");
 await until(()=>!byText("Salvar",modal).disabled,"ST ready");
 await click("Salvar",modal);await until(()=>!document.querySelector('[role="dialog"]'),"ST saved");
 assert(calls.some(c=>c.path==="/fiscal/itens/item-a"&&c.body.nfceIcmsSt?.baseUnit==="9.1250"&&c.body.nfceIcmsSt?.fcp===null),"ST exact values");
 assert(calls.some(c=>c.path==="/fiscal/itens/item-a"&&c.body?.nfceRtcItem?.cClassTrib==="000001"&&c.body.nfceRtcItem.cfop==="5405"),"RTC item fiscal binding");
 await click("Documentos");await until(()=>document.body.textContent.includes("Nenhum documento encontrado"),"documents empty");overflow();
 await click("Configuração");await until(()=>field("Série NF-e")?.value==="1","fiscal config");input(field("Série NF-e"),"9");await click("Salvar configuração");await until(()=>document.body.textContent.includes("Configuração fiscal salva"),"config saved");overflow();
 assert(calls.some(c=>c.method==="PUT"&&c.path==="/fiscal/configuracao"&&c.body.serieNfe==="9"),"config payload");
 const rtcTrigger=await until(()=>document.querySelector('[role="combobox"][aria-label="Regime de IBS/CBS"]'),"RTC company mode");rtcTrigger.scrollIntoView({block:"center"});rtcTrigger.click();
 (await until(()=>[...document.querySelectorAll('[role="option"]')].find(o=>o.textContent.includes("Dentro do DAS")),"RTC DAS option")).click();
 await until(()=>field("Competência IBS/CBS"),"RTC company fields");
 for(const [label,value] of [["Competência IBS/CBS","2027-01"],["Alíquota efetiva IBS (%)","0.1250"],["Alíquota efetiva CBS (%)","1.2345"],["Referência contábil IBS/CBS","CI PGDAS-D"]])input(field(label),value);
 await click("Salvar configuração");await until(()=>calls.some(c=>c.path==="/fiscal/configuracao"&&c.body?.nfceRtcConfig?.competencia==="2027-01"&&c.body.nfceRtcConfig.aliquotaCbs==="1.2345"),"RTC company persisted");overflow();
 await click("NFC-e nativa");await until(()=>byText("Habilitar homologação"),"native configuration");overflow();
 assert(byText("Habilitar homologação").disabled,"activation before certificate and series");
 pick(new File(["bad"],"invalid.txt"));await until(()=>document.body.textContent.includes("Selecione um arquivo .pfx"),"bad pfx");
 pick(new File(["synthetic test"],"test.pfx"));
 input(field("Senha do certificado"),"synthetic-password");input(field("Identificador CSC"),"1");input(field("Token CSC de homologação"),"synthetic-token");
 await until(()=>!byText("Salvar credenciais").disabled,"credential button ready");await click("Salvar credenciais");await until(()=>document.body.textContent.includes("Certificado cadastrado"),"saved certificate");
 assert(field("Senha do certificado").value===""&&field("Token CSC de homologação").value==="","secret fields must clear");
 const cscCall=calls.find(c=>c.path==="/fiscal/nfce/credencial");assert(cscCall.company===a.id&&cscCall.body.idCsc==="1"&&cscCall.body.pfxBase64===btoa("synthetic test"),"scoped pfx");
 const terminal=document.querySelector('[role="combobox"][aria-label="Terminal"]');terminal.scrollIntoView({block:"center"});terminal.click();
 (await until(()=>[...document.querySelectorAll('[role="option"]')].find(o=>o.textContent.includes("Caixa principal")),"cash option")).click();
 input(field("Série (0–889)"),"3");await until(()=>!byText("Cadastrar série").disabled,"series button ready");await click("Cadastrar série");await until(()=>!byText("Habilitar homologação").disabled,"series saved");
 assert(calls.find(c=>c.path==="/fiscal/nfce/series").body.serieNfce===3,"series payload");
 await click("Testar conexão SEFAZ");await until(()=>document.body.textContent.includes("Código 107"),"status check");
 assert(calls.some(c=>c.path==="/fiscal/nfce/status-sefaz"&&c.company===a.id),"scoped status check");
 await click("Habilitar homologação");await until(()=>byText("Desativar piloto"),"pilot enabled");
 assert(document.querySelector('.nfce-upload input').disabled,"credentials locked while active");
 assert(calls.find(c=>c.path==="/fiscal/nfce/configuracao"&&c.method==="PUT").body.meiSobDemanda===true,"MEI manual");
 await click("Desativar piloto");await until(()=>byText("Habilitar homologação"),"pilot disabled");overflow();
 // No request may cross the selected CNPJ when a file read or refresh completes late.
 setSelectedCompanyId(b.id);let rejected=false;
 try{await api.put("/fiscal/nfce/credencial",{synthetic:true},{expectedCompanyId:a.id});}catch{rejected=true;}
 assert(rejected&&!calls.some(c=>c.path==="/fiscal/nfce/credencial"&&c.company===b.id),"wrong CNPJ blocked");
 setSelectedCompanyId(a.id);
 await click("Alternar área CI");await until(()=>field("Nome de exibição"),"settings return");await click("Trocar organização CI");await until(()=>field("Nome de exibição")?.value==="Clínica Beta","organization reset");assert(byText("Salvar identidade").disabled,"permission");overflow();
 document.documentElement.dataset.adminTest="pass";
}
run().catch(e=>{document.documentElement.dataset.adminTest="fail";document.documentElement.dataset.adminError=e.stack||e.message;});


