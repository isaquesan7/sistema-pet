// This subprocess is one operation only. The parent does not capture SDK stdout/stderr.
// NFeWizard 1.2.0 exposes NFE_LoadEnvironment, not the README's NFCE_LoadEnvironment.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request } from "node:https";
import { createHash } from "node:crypto";
import { parseStringPromise, processors, Builder } from "xml2js";
import { NFCEWizard, NFCEAutorizacaoService } from "@nfewizard/nfce";
import {STATUS_XML,parseStatusResponse} from "./status-service.js";
import { SignedXml } from "xml-crypto";
import { renderContingencyDanfe } from "./contingency-danfe.js";
import { NFCE_GerarDanfe } from "@nfewizard/danfe";
const ns="http://www.portalfiscal.inf.br/nfe";
const fail=code=>{throw new Error(code)};
const safeXml=xml=>{if(typeof xml!=="string"||xml.length>4_000_000||/<!DOCTYPE|<!ENTITY/i.test(xml))fail("NFCE_XML_INVALIDO");return xml};
const parse=xml=>parseStringPromise(safeXml(xml),{explicitArray:false,tagNameProcessors:[processors.stripPrefix]});
const node=(obj,name)=>{if(!obj||typeof obj!=="object")return null;if(Object.hasOwn(obj,name))return obj[name];for(const val of Object.values(obj)){const n=node(val,name);if(n)return n;}return null};
const first=v=>Array.isArray(v)?v[0]:v;
function validKey(key,cnpj){return /^\d{44}$/.test(key)&&key.slice(0,2)==="29"&&key.slice(6,20)===cnpj&&key.slice(20,22)==="65";}
async function wizard(input,dir){
  const {credential:c,ctx}=input;
  if(ctx.ambiente!=="HOMOLOGACAO"||ctx.uf!=="BA"||!/^\d{14}$/.test(ctx.cnpj)||c.uf!==ctx.uf)fail("NFCE_DESABILITADA");
  const cert=Buffer.from(c.pfx,"base64");
  const sdk=new NFCEWizard();
  await sdk.NFE_LoadEnvironment({config:{dfe:{pathCertificado:cert,senhaCertificado:c.password,UF:ctx.uf,CPFCNPJ:ctx.cnpj,
    armazenarXMLAutorizacao:false,armazenarXMLRetorno:false,armazenarXMLConsulta:false,pathXMLAutorizacao:dir,pathXMLConsulta:dir,pathXMLRetorno:dir},
    nfe:{ambiente:2,versaoDF:"4.00",idCSC:Number(c.idCsc),tokenCSC:c.token},lib:{useOpenSSL:false,useForSchemaValidation:"validateSchemaJsBased",connection:{timeout:25000},log:{exibirLogNoConsole:false,armazenarLogs:false,pathLogs:dir}}}});
  // Some SDK builds loosen TLS in homologation if bundled CAs are missing. Never allow this.
  const agent=sdk.environment.getHttpAgent();
  agent.options.rejectUnauthorized=true;
  return sdk;
}
function post({xmlFormated,agent,webServiceUrl,action}){
  const url=new URL(webServiceUrl);
  if(url.protocol!=="https:"||url.hostname!=="nfce-homologacao.svrs.rs.gov.br"||url.username||url.password||!agent?.options||agent.options.rejectUnauthorized===false)fail("NFCE_ENDPOINT_INSEGURO");
  return new Promise((resolve,reject)=>{
    const req=request(url,{method:"POST",agent,rejectUnauthorized:true,headers:{"Content-Type":'application/soap+xml; charset=utf-8; action="'+action+'"',"SOAPAction":action,"Content-Length":Buffer.byteLength(xmlFormated)}},res=>{
      let length=0;const chunks=[];
      res.on("data",c=>{length+=c.length;if(length>4_000_000)req.destroy();else chunks.push(c)});
      res.on("error",()=>reject(new Error("NFCE_CONSULTA_NECESSARIA")));
      res.on("end",()=>res.statusCode===200?resolve(Buffer.concat(chunks).toString()):reject(new Error("NFCE_CONSULTA_NECESSARIA")));
    });
    req.setTimeout(25000,()=>req.destroy());
    req.on("error",()=>reject(new Error("NFCE_CONSULTA_NECESSARIA")));req.end(xmlFormated);
  });
}
async function soap(sdk,xml,method){return post(await sdk.gerarConsulta.gerarConsulta(xml,method,false,"4.00","NFCe"));}
async function signedInfo(xml,ctx){
  const obj=await parse(xml), nfe=obj.enviNFe?.NFe;
  if(!nfe||Array.isArray(nfe)||!nfe.Signature||!nfe.infNFeSupl?.qrCode||String(nfe.infNFe.ide.tpAmb)!=="2"||String(nfe.infNFe.ide.mod)!=="65")fail("NFCE_XML_INVALIDO");
  const key=String(nfe.infNFe.$?.Id||"").replace(/^NFe/,"");
  if(!validKey(key,ctx.cnpj))fail("NFCE_XML_INVALIDO");
  const digest=node(nfe.Signature,"DigestValue");
  if(!digest)fail("NFCE_XML_INVALIDO");
  if(String(nfe.infNFe.ide.tpEmis)==="9"){
    if(key[34]!=="9"||!nfe.infNFe.ide.dhCont||String(nfe.infNFe.ide.xJust||"").length<15)fail("NFCE_XML_INVALIDO");
    const qr=nfe.infNFeSupl.qrCode, params=new URL(qr).searchParams.get("p")?.split("|");
    if(!params||params.length!==8||params[0]!==key||params[1]!=="2"||params[2]!=="2"||params[3]!==nfe.infNFe.ide.dhEmi.slice(8,10)||params[4]!==nfe.infNFe.total.ICMSTot.vNF||params[5].toLowerCase()!==Buffer.from(digest).toString("hex")||!/^\d{1,6}$/.test(params[6])||! /^[0-9A-F]{40}$/.test(params[7]))fail("NFCE_XML_INVALIDO");
    // The SDK rewrites the supplemental QR after signing. Verify that the
    // signed infNFe still passes XMLDSig verification after that rewrite.
    const signature=xml.match(/<Signature(?:\s[^>]*)?>[\s\S]*?<\/Signature>/)?.[0];
    const cert=node(nfe.Signature,"X509Certificate");
    if(!signature||!cert)fail("NFCE_XML_INVALIDO");
    const sig=new SignedXml({publicCert:"-----BEGIN CERTIFICATE-----\n"+cert+"\n-----END CERTIFICATE-----"});
    sig.loadSignature(signature);
    if(!sig.checkSignature(xml))fail("NFCE_XML_INVALIDO");
  }
  return {key,digest,nfe};
}
async function resultFromSoap(raw,root,key){
  const parsed=await parse(raw), result=first(node(parsed,root));
  if(!result||String(result.tpAmb)!=="2")fail("NFCE_CONSULTA_NECESSARIA");
  const prot=first(result.protNFe), p=prot?.infProt;
  if(p && (String(p.chNFe)!==key||String(p.tpAmb)!=="2"))fail("NFCE_CONSULTA_NECESSARIA");
  const status=Number(root==="retConsSitNFe"&&String(result.cStat)==="101"?result.cStat:p?.cStat||result.cStat);
  if(!Number.isInteger(status))fail("NFCE_CONSULTA_NECESSARIA");
  const events=result.procEventoNFe?(Array.isArray(result.procEventoNFe)?result.procEventoNFe:[result.procEventoNFe]):[];
  const cancellation=events.map(e=>e.retEvento?.infEvento).find(e=>e&&String(e.tpAmb)==="2"&&e.chNFe===key&&String(e.tpEvento)==="110111"&&Number(e.cStat)===135&&/^\d{15}$/.test(e.nProt||""));
  return {cStat:status,reason:String(p?.xMotivo||result.xMotivo||"").slice(0,500),key,protocol:p?.nProt||null,digest:p?.digVal||null,receiptDate:p?.dhRecbto||null,protocolXml:prot?new Builder({headless:true,renderOpts:{pretty:false}}).buildObject({protNFe:prot}):null,cancellation:cancellation||null,raw};
}
async function execute(input,dir){
  const {ctx,operation,params}=input;
  if(operation==="danfe-contingencia"){
    if(ctx.ambiente!=="HOMOLOGACAO"||ctx.uf!=="BA")fail("NFCE_DESABILITADA");
    const {key,nfe}=await signedInfo(params.xml,ctx);
    if(key!==params.key||nfe.infNFe.ide.tpEmis!=="9")fail("NFCE_XML_INVALIDO");
    return {pdf:(await renderContingencyDanfe(nfe,key)).toString("base64")};
  }
  if(operation==="danfe"){
    const xml=safeXml(params.xml);const doc=(await parse(xml)).nfeProc;
    if(!doc||String(doc.protNFe?.infProt?.cStat)!=="100"||String(doc.protNFe?.infProt?.tpAmb)!=="2"||!validKey(doc.protNFe.infProt.chNFe,ctx.cnpj))fail("NFCE_XML_INVALIDO");
    const path=join(dir,"danfe.pdf");await NFCE_GerarDanfe({data:xml,outputPath:path,pageWidth:226.772});
    // v1.2.0 returns before the PDFKit stream emits finish.
    for(let i=0;i<100;i++){
      const buffer=await readFile(path).catch(()=>null);
      if(buffer?.subarray(0,4).toString()==="%PDF"&&buffer.subarray(-128).toString().includes("%%EOF"))return {pdf:buffer.toString("base64")};
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    fail("NFCE_PDF_INDISPONIVEL");
  }
  const sdk=await wizard(input,dir);
  if(operation==="status"||operation==="status-prepare"){
    const req=await sdk.gerarConsulta.gerarConsulta(STATUS_XML,"NFEStatusServico",false,"4.00","NFCe");
    const expected="https://nfce-homologacao.svrs.rs.gov.br/ws/NfeStatusServico/NfeStatusServico4.asmx";
    if(req.webServiceUrl.toLowerCase()!==expected.toLowerCase())fail("NFCE_ENDPOINT_INSEGURO");
    // Offline test operation returns only the pinned address, never credentials.
    if(operation==="status-prepare")return {endpoint:req.webServiceUrl};
    return parseStatusResponse(await post(req));
  }
  if(operation==="prepare"){
    const service=new NFCEAutorizacaoService(sdk.environment,sdk.utility,sdk.xmlBuilder,sdk.axios,sdk.saveFiles,sdk.gerarConsulta);
    const xml=service.gerarXml(params.payload);
    const {key,digest,nfe}=await signedInfo(xml,ctx);
    if(nfe.infNFe.ide.tpEmis==="9"){
      const params=new URL(nfe.infNFeSupl.qrCode).searchParams.get("p").split("|");
      if(params[6]!==String(Number(input.credential.idCsc))||createHash("sha1").update(params.slice(0,-1).join("|")+input.credential.token).digest("hex").toUpperCase()!==params[7])fail("NFCE_XML_INVALIDO");
    }
    // Validate against XSD before reserving a transmission attempt. No POST here.
    await sdk.gerarConsulta.gerarConsulta(xml,"NFEAutorizacao",false,"4.00","NFCe");
    return {key,digest,xml,sha256:createHash("sha256").update(xml).digest("hex")};
  }
  if(operation==="authorize"){
    const info=await signedInfo(params.xml,ctx);
    const raw=await soap(sdk,params.xml,"NFEAutorizacao");
    return resultFromSoap(raw,"retEnviNFe",info.key);
  }
  if(operation==="consult"){
    if(!validKey(params.key,ctx.cnpj))fail("NFCE_XML_INVALIDO");
    const xml='<consSitNFe xmlns="'+ns+'" versao="4.00"><tpAmb>2</tpAmb><xServ>CONSULTAR</xServ><chNFe>'+params.key+'</chNFe></consSitNFe>';
    const raw=await soap(sdk,xml,"NFEConsultaProtocolo");
    return resultFromSoap(raw,"retConsSitNFe",params.key);
  }
  if(operation==="cancel"){
    const e=params.event;
    if(!validKey(e?.chNFe,ctx.cnpj)||e.CNPJ!==ctx.cnpj||e.tpAmb!==2||e.cOrgao!==29||e.tpEvento!=="110111"||e.nSeqEvento!==1||!/^\d{15}$/.test(e.detEvento?.nProt||"")||e.detEvento.xJust.length<15)fail("NFCE_XML_INVALIDO");
    // Use SDK event processing; override HTTP call to the same pinned, non-redirecting mTLS transport.
    let eventRaw;
    sdk.axios={post:async(url,xml,options)=>{eventRaw=await post({webServiceUrl:url,xmlFormated:xml,agent:options.httpsAgent,action:options.headers.SOAPAction});return {data:eventRaw};}};
    const data=await sdk.NFCE_Cancelamento({idLote:Date.now(),evento:[e]});
    const info=first(node(data.response,"retEvento"))?.infEvento;
    if(!info||String(info.tpAmb)!=="2"||info.chNFe!==e.chNFe||String(info.tpEvento)!=="110111")fail("NFCE_CONSULTA_NECESSARIA");
    return {cStat:Number(info.cStat),protocol:info.nProt||null,key:info.chNFe,response:info,raw:eventRaw};
  }
  fail("NFCE_OPERACAO_INVALIDA");
}
process.once("message",async input=>{
  let dir;try{
    const scope=createHash("sha256").update(JSON.stringify([input.ctx.organizacaoId,input.ctx.empresaId,input.ctx.ambiente])).digest("hex").slice(0,20);
    dir=input.tempDir; if(typeof dir!=="string"||!dir.startsWith(join(tmpdir(),"pointvet-nfce-"+scope+"-")))fail("NFCE_CONTEXTO_INVALIDO");
    const data=await execute(input,dir);
    await rm(dir,{recursive:true,force:true});dir=null;
    process.send({ok:true,data});
  }catch(e){
    // Never serialize library exceptions that may contain secrets, certificate or XML.
    const code=/^NFCE_[A-Z_]+$/.test(e?.message)?e.message:input.operation==="prepare"?"NFCE_XML_INVALIDO":"NFCE_CONSULTA_NECESSARIA";
    if(dir){await rm(dir,{recursive:true,force:true});dir=null;}
    process.send({ok:false,code});
  }finally{if(dir)await rm(dir,{recursive:true,force:true});}
});
