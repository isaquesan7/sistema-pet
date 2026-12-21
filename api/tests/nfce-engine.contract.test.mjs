import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {seal,unseal,inspectAndNormalizePfx,encryptionReady} from "../src/modules/fiscal/nfce/certificate.service.js";
import {buildSnapshot,makeNfcePayload,localIso,assertTaxProfileDate,assertRtcTransportAllowed,assertRtcPayloadTransport} from "../src/modules/fiscal/nfce/nfce-payload.js";
import {assertPilot,runSdk,pilotEnabled,preparationAvailable,pilotAvailable,checkSefazStatus,createFiscalClient} from "../src/modules/fiscal/nfce/fiscal-client.js";
import {parseStatusResponse} from "../src/modules/fiscal/nfce/status-service.js";
import {mapSefaz} from "../src/modules/fiscal/nfce/sefaz-error-mapper.js";
const ctx={organizacaoId:"org-synthetic",empresaId:"empresa-synthetic",ambiente:"HOMOLOGACAO",uf:"BA",cnpj:"11222333000181"};
const env={POINTVET_NFCE_KEYS:JSON.stringify({v1:randomBytes(32).toString("base64")}),POINTVET_NFCE_KEY_VERSION:"v1",POINTVET_NFCE_HOMOLOGACAO_ENABLED:"1",POINTVET_NFCE_HOMOLOGACAO_EMPRESAS:ctx.empresaId};
const cfg={crt:4,ambiente:"HOMOLOGACAO",codigoMunicipioIbge:"2927408"};
test("preparation-only gate and SEFAZ status are scoped and never authorize",async()=>{
 const prep={...env,POINTVET_NFCE_HOMOLOGACAO_ENABLED:"0",POINTVET_NFCE_HOMOLOGACAO_PREPARACAO_ENABLED:"1"};
 assert.equal(preparationAvailable(ctx,prep),true);
 assert.equal(pilotAvailable(ctx,prep),false);
 assert.equal(encryptionReady(prep),true);assert.equal(encryptionReady({}),false);
 assert.throws(()=>assertPilot(ctx,prep));
 await assert.rejects(()=>createFiscalClient({},ctx,{env:prep}),/NFCE_DESABILITADA/);
 let called=0;
 const opts={env:prep,load:async()=>({uf:"BA",pfx:"synthetic"}),execute:async input=>{called++;assert.equal(input.operation,"status");assert.deepEqual(input.params,{});return {ambiente:"HOMOLOGACAO",uf:"BA",cStat:107,raw:"not returned"}}};
 const status=await checkSefazStatus({},ctx,opts);assert.equal(status.disponivel,true);assert.equal(status.cStat,107);assert.equal(status.raw,undefined);
 for(const other of [{...ctx,ambiente:"PRODUCAO"},{...ctx,uf:"SP"},{...ctx,empresaId:"other"}])await assert.rejects(()=>checkSefazStatus({},other,opts),/NFCE_DESABILITADA/);
 assert.equal(called,1);
 const soap='<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><nfeResultMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeStatusServico4"><retConsStatServ xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><tpAmb>2</tpAmb><cUF>29</cUF><cStat>107</cStat></retConsStatServ></nfeResultMsg></soap:Body></soap:Envelope>';
 assert.deepEqual(await parseStatusResponse(soap),{ambiente:"HOMOLOGACAO",uf:"BA",cStat:107});
 for(const bad of [soap.replace("<tpAmb>2","<tpAmb>1"),soap.replace("<cUF>29","<cUF>43"),soap.replace("<cStat>107","<cStat>abc"),"<!DOCTYPE test>"])await assert.rejects(()=>parseStatusResponse(bad),/NFCE_STATUS_INVALIDO/);
});
function sale(){
 const empresa={id:ctx.empresaId,ativo:true,cnpj:ctx.cnpj,estado:"BA",inscricaoEstadual:"123456789",cep:"40000000",razaoSocial:"EMPRESA SINTETICA",nomeFantasia:"CI",logradouro:"Rua Teste",numero:"1",bairro:"Centro",cidade:"Salvador"};
 const i={empresaId:empresa.id,tipo:"PRODUTO",codigoInterno:"CI-1",nome:"Mercadoria sintética",produto:{unidade:"UNIDADE",somenteInsumo:false},fiscalConfig:{ncm:"23091000",cfop:"5102",cstCsosn:"102",origemMercadoria:"0"}};
 return {status:"FINALIZADA",empresaId:empresa.id,empresa,cliente:null,itens:[{id:"a",quantidade:2,valorUnitario:10,desconto:1,valorTotal:19,itemCatalogo:i},{id:"b",quantidade:1,valorUnitario:10,desconto:0,valorTotal:10,itemCatalogo:i}],subtotal:29,desconto:2,acrescimo:0,valorTotal:27,pagamentos:[{id:"p",forma:"DINHEIRO",status:"APROVADO",valor:27,sessaoCaixa:{caixaId:"cx",caixa:{empresaId:empresa.id}}}]};
}
test("AES GCM: per tenant, company, environment, field and key version authenticated",()=>{
 const value=Buffer.from("synthetic-secret");const a=seal(value,ctx,"senhaA1Cifrada","v1",env),b=seal(value,ctx,"senhaA1Cifrada","v1",env);
 assert.notDeepEqual(a,b);assert.deepEqual(unseal(a,ctx,"senhaA1Cifrada","v1",env),value);
 for(const change of [{organizacaoId:"other"},{empresaId:"other"},{ambiente:"PRODUCAO"}])assert.throws(()=>unseal(a,{...ctx,...change},"senhaA1Cifrada","v1",env));
 assert.throws(()=>unseal(a,ctx,"tokenCscCifrado","v1",env));a[20]^=1;assert.throws(()=>unseal(a,ctx,"senhaA1Cifrada","v1",env));
 assert.throws(()=>seal(value,ctx,"senhaA1Cifrada","missing",env));assert.equal(pilotEnabled({}),false);
 assert.throws(()=>assertPilot({...ctx,ambiente:"PRODUCAO"},env));assert.throws(()=>assertPilot({...ctx,uf:"SP"},env));
});
test("MEI and Simples internal retail payload with exact monetary totals and no guessed classification",()=>{
 const snapshot=buildSnapshot(sale(),cfg);
 const payload=makeNfcePayload(snapshot,3,42,new Date("2026-12-20T20:00:00Z"),"12345678");
 const n=payload.NFe[0].infNFe;
 assert.equal(n.emit.CRT,4);assert.equal(n.ide.mod,65);assert.equal(n.ide.tpAmb,2);assert.equal(n.ide.dhEmi,"2026-12-20T17:00:00-03:00");
 assert.equal(n.total.ICMSTot.vProd,"30.00");assert.equal(n.total.ICMSTot.vDesc,"3.00");assert.equal(n.total.ICMSTot.vNF,"27.00");
 assert.equal(n.pag.detPag[0].vPag,"27.00");assert.equal(n.det[0].imposto.ICMS.ICMSSN102.CSOSN,"102");
 assert.equal(makeNfcePayload(buildSnapshot(sale(),{...cfg,crt:1},new Date("2026-12-20T20:00:00Z")),1,1,new Date("2026-12-20T20:00:00Z")).NFe[0].infNFe.emit.CRT,1);
 assert.throws(()=>buildSnapshot(sale(),{...cfg,crt:3}));
 for(const mutate of [s=>s.itens[0].itemCatalogo.produto.somenteInsumo=true,s=>s.itens[0].itemCatalogo.tipo="SERVICO",s=>s.itens[0].itemCatalogo.fiscalConfig.cstCsosn="500",s=>s.itens[0].itemCatalogo.empresaId="other",s=>s.pagamentos[0].valor=20,s=>s.pagamentos[0].forma="CREDITO_CLIENTE",s=>s.status="ESTORNADA",s=>s.cliente={cpfCnpj:"11222333000181"}]){const s=sale();mutate(s);assert.throws(()=>buildSnapshot(s,cfg));}
 assert.equal(mapSefaz(204).uncertain,true);assert.equal(mapSefaz(217).uncertain,true);assert.equal(mapSefaz(656).uncertain,true);assert.equal(mapSefaz(782).uncertain,false);assert.equal(mapSefaz(1275).uncertain,false);assert.equal(mapSefaz(1275).cStat,1275);assert.equal(mapSefaz(1999).uncertain,true);
});
test("BA: consumer identification boundary and CPF checksum",()=>{
 const s=sale();s.itens=[{...s.itens[0],quantidade:1,valorUnitario:500,desconto:0,valorTotal:500}];s.subtotal=500;s.desconto=0;s.valorTotal=500;s.pagamentos[0].valor=500;
 assert.throws(()=>buildSnapshot(s,cfg),/NFCE_DESTINATARIO_OBRIGATORIO_BA/);
 s.cliente={cpfCnpj:"11111111111"};assert.throws(()=>buildSnapshot(s,cfg),/NFCE_DESTINATARIO_NAO_SUPORTADO/);
 s.cliente={cpfCnpj:"529.982.247-25"};assert.equal(buildSnapshot(s,cfg).recipient,"52998224725");
 s.itens[0].valorUnitario=499.99;s.itens[0].valorTotal=499.99;s.subtotal=499.99;s.valorTotal=499.99;s.pagamentos[0].valor=499.99;s.cliente=null;
 assert.equal(buildSnapshot(s,cfg).recipient,null);
});
const stSale=()=>{
 const s=sale();
 const item={...s.itens[0].itemCatalogo};
 item.fiscalConfig={...item.fiscalConfig,cfop:"5405",cstCsosn:"500",cest:"2200100",nfceIcmsSt:{referencia:"CI XML de entrada",baseUnit:"9.1250",aliquota:"18.0000",substitutoUnit:"0.7000",retidoUnit:"0.9225",fcp:{baseUnit:"9.1250",aliquota:"2.0000",retidoUnit:"0.1825"}}};
 s.itens[0].itemCatalogo=item;
 return s;
};
test("ST only CRT 1, complete retained values, explicit FCP, exact cents and no double taxation",()=>{
 const date=new Date("2026-12-20T20:00:00Z"), simple={...cfg,crt:1};
 const n=makeNfcePayload(buildSnapshot(stSale(),simple,date),3,42,date).NFe[0].infNFe;
 assert.deepEqual(n.det[0].imposto.ICMS.ICMSSN500,{orig:"0",CSOSN:"500",vBCSTRet:"18.25",pST:"18.0000",vICMSSubstituto:"1.40",vICMSSTRet:"1.85",vBCFCPSTRet:"18.25",pFCPSTRet:"2.0000",vFCPSTRet:"0.37"});
 assert.equal(n.det[1].imposto.ICMS.ICMSSN102.CSOSN,"102");
 assert.equal(n.total.ICMSTot.vFCPSTRet,"0.37");
 assert.equal(n.total.ICMSTot.vST,"0.00");assert.equal(n.total.ICMSTot.vNF,"27.00");
 assert.throws(()=>buildSnapshot(stSale(),cfg),/NFCE_TRIBUTACAO_NAO_SUPORTADA/);
 for(const mutate of [f=>delete f.nfceIcmsSt,f=>delete f.nfceIcmsSt.fcp,f=>f.nfceIcmsSt.retidoUnit="",f=>f.cest=null,f=>f.nfceIcmsSt.aliquota="101",f=>f.nfceIcmsSt.fcp.retidoUnit="-1"]){
   const s=stSale();mutate(s.itens[0].itemCatalogo.fiscalConfig);assert.throws(()=>buildSnapshot(s,simple,date),/NFCE_ST_CONFIG_INVALIDA/);
 }
 const s=stSale();s.itens[0].itemCatalogo.fiscalConfig.nfceIcmsSt.fcp=null;
 assert.equal(makeNfcePayload(buildSnapshot(s,simple,date),3,42,date).NFe[0].infNFe.total.ICMSTot.vFCPSTRet,"0.00");
 assert.doesNotThrow(()=>assertTaxProfileDate(1,new Date("2027-01-01T02:59:59Z"),"BA"));
 assert.throws(()=>assertTaxProfileDate(1,new Date("2027-01-01T03:00:00Z"),"BA"),/NFCE_RTC_PENDENTE/);
 assert.doesNotThrow(()=>assertTaxProfileDate(4,new Date("2027-01-01T03:00:00Z"),"BA"));
});
const rtcDate=new Date("2027-01-15T15:00:00Z");
const rtcCfg={...cfg,crt:1,nfceRtcConfig:{modo:"DAS",competencia:"2027-01",referencia:"CI PGDAS-D (sintético)",aliquotaIbs:"0.1250",aliquotaCbs:"1.2345"}};
function rtcSale(){
 const s=stSale();s.finalizadaEm=rtcDate;
 for(const l of s.itens){const f=l.itemCatalogo.fiscalConfig;f.nfceRtcItem={cAtivSN:"01",cst:"000",cClassTrib:"000001",referencia:"CI classificação",ncm:f.ncm,cfop:f.cfop,csosn:f.cstCsosn,cest:f.cest||null,origem:f.origemMercadoria};}
 return s;
}
test("2027 Simples within DAS: explicit fiscal classifications, per-line rounding, unchanged total and independent offline gate",()=>{
 const s=buildSnapshot(rtcSale(),rtcCfg,rtcDate);
 const payload=makeNfcePayload(s,3,45,rtcDate,"12345678"),n=payload.NFe[0].infNFe;
 assert.deepEqual(s.items.map(l=>[l.rtc.base,l.rtc.ibs,l.rtc.cbs]),[[1769,2,22],[931,1,11]]);
 assert.equal(n.det[0].prod.cAtivSN,"01");assert.equal(n.det[0].imposto.IBSCBS.CST,"000");
 assert.deepEqual(n.det[0].imposto.IBSCBS.gTribSN,{gIBSSN:{pIBSSN:"0.1250",vIBSSN:"0.02"},gCBSSN:{pCBSSN:"1.2345",vCBSSN:"0.22"}});
 assert.deepEqual(n.total.IBSCBSTot,{vBCIBSCBS:"0.00",gTribSN:{vIBSSN:"0.03",vCBSSN:"0.33"}});
 assert.equal(n.total.ICMSTot.vNF,"27.00");assert.equal(n.total.vNFTot,"27.00");assert.equal(n.pag.detPag[0].vPag,"27.00");
 assert.equal(n.emit.tpRegimeIBSCBS,undefined);assert.equal(n.det[0].imposto.IBSCBS.gIBSCBS,undefined);
 assert.throws(()=>assertRtcTransportAllowed(s,rtcDate,{}),/NFCE_RTC_HOMOLOGACAO_BLOQUEADA/);
 assert.throws(()=>assertRtcPayloadTransport(payload,rtcDate,"BA",{}),/NFCE_RTC_HOMOLOGACAO_BLOQUEADA/);
 const gate={POINTVET_NFCE_RTC_HOMOLOGACAO_ENABLED:"1"};
 assert.doesNotThrow(()=>assertRtcTransportAllowed(s,rtcDate,gate));
 assert.doesNotThrow(()=>assertRtcPayloadTransport(payload,rtcDate,"BA",gate));
 assert.throws(()=>assertRtcPayloadTransport(payload,new Date("2027-02-01T12:00:00Z"),"BA",gate),/NFCE_RTC_COMPETENCIA_INVALIDA/);
 const old=makeNfcePayload(buildSnapshot(sale(),{...cfg,crt:1},new Date("2026-12-20T20:00:00Z")),3,46,new Date("2026-12-20T20:00:00Z"));
 assert.throws(()=>assertRtcPayloadTransport(old,rtcDate,"BA",gate),/NFCE_RTC_COMPETENCIA_INVALIDA/);
 const mei=makeNfcePayload(buildSnapshot(sale(),cfg,rtcDate),3,47,rtcDate).NFe[0].infNFe;
 assert.equal(mei.total.IBSCBSTot,undefined);assert.equal(mei.det[0].imposto.IBSCBS,undefined);
});
test("2027 unsupported or unconfirmed RTC profile fails closed",()=>{
 for(const cfg of [{...rtcCfg,nfceRtcConfig:null},{...rtcCfg,nfceRtcConfig:{...rtcCfg.nfceRtcConfig,aliquotaIbs:"0"}},{...rtcCfg,nfceRtcConfig:{...rtcCfg.nfceRtcConfig,aliquotaCbs:"99.9999"}},{...rtcCfg,nfceRtcConfig:{...rtcCfg.nfceRtcConfig,competencia:"2027-02"}},{...rtcCfg,nfceRtcConfig:{modo:"REGULAR",referencia:"CI fiscal"}}])assert.throws(()=>buildSnapshot(rtcSale(),cfg,rtcDate),/NFCE_RTC_/);
 for(const mutate of [s=>s.finalizadaEm=new Date("2026-12-31T12:00:00Z"),s=>delete s.itens[1].itemCatalogo.fiscalConfig.nfceRtcItem,s=>s.itens[1].itemCatalogo.fiscalConfig.nfceRtcItem.cClassTrib="200001",s=>s.itens[1].itemCatalogo.fiscalConfig.ncm="23099000"]) {const s=rtcSale();mutate(s);assert.throws(()=>buildSnapshot(s,rtcCfg,rtcDate),/NFCE_RTC_/);}
});
const mixedSale=()=>{
 const s=sale();const service={empresaId:ctx.empresaId,tipo:"SERVICO",id:"svc",nome:"Consulta",servico:{},fiscalConfig:{codigoServicoMunicipal:"0501"}};
 s.itens.push({id:"c",quantidade:1,valorUnitario:80,desconto:0,valorTotal:80,itemCatalogo:service});
 s.subtotal=109;s.valorTotal=107;s.pagamentos[0].valor=67;s.pagamentos.push({...s.pagamentos[0],id:"pix",forma:"PIX",valor:40});
 return s;
};
test("mixed sale: NFCE XML only merchandise and allocated tender, no service cost or new payment",()=>{
 const date=new Date("2026-12-21T16:00:00Z"),s=mixedSale(),snapshot=buildSnapshot(s,cfg,date);
 const n=makeNfcePayload(snapshot,3,48,date,"12345678").NFe[0].infNFe;
 assert.equal(snapshot.commercialTotal,10700);assert.equal(snapshot.items.length,2);assert.equal(snapshot.ignoredItems,1);
 assert.equal(n.total.ICMSTot.vNF,"28.47");assert.equal(n.total.ICMSTot.vDesc,"1.53");
 assert.equal(n.det.length,2);assert.equal(n.pag.detPag.reduce((v,p)=>v+Math.round(Number(p.vPag)*100),0),2847);
 assert.ok(snapshot.payments.every(p=>p.value<=p.originalValue));assert.equal(s.pagamentos[0].valor,67);
 const invalid=mixedSale();invalid.pagamentos[1].forma="CREDITO_CLIENTE";invalid.pagamentos[1].status="PENDENTE";
 assert.throws(()=>buildSnapshot(invalid,cfg,date),/NFCE_PAGAMENTO_NAO_SUPORTADO/);
 const unknown=mixedSale();unknown.itens[2].itemCatalogo=null;assert.throws(()=>buildSnapshot(unknown,cfg,date),/FISCAL_ITEM_NAO_CLASSIFICADO/);
 const rtcMixed=rtcSale();rtcMixed.itens.push(mixedSale().itens[2]);rtcMixed.subtotal=109;rtcMixed.valorTotal=107;rtcMixed.pagamentos[0].valor=107;
 const rtc=makeNfcePayload(buildSnapshot(rtcMixed,rtcCfg,rtcDate),3,49,rtcDate,"12345678").NFe[0].infNFe;
 assert.equal(rtc.det.length,2);assert.equal(rtc.total.vNFTot,"28.47");assert.equal(rtc.total.ICMSTot.vNF,"28.47");assert.equal(rtc.total.IBSCBSTot.gTribSN.vCBSSN,"0.35");
 const surcharge=mixedSale();surcharge.acrescimo=1;surcharge.valorTotal=108;surcharge.pagamentos[1].valor=41;assert.throws(()=>buildSnapshot(surcharge,cfg,date),/NFCE_ACRESCIMO_NAO_SUPORTADO/);
});
test("real NFeWizard SDK offline: validate synthetic A1, sign XSD-checked model 65, isolate tenant and generate real PDF", {timeout:90000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),"pointvet-test-nfce-"));
 try{
  const key=join(dir,"key.pem"),cert=join(dir,"cert.pem"),pfx=join(dir,"test.pfx");
  execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","2","-subj","/CN=CI synthetic","-addext","subjectAltName=otherName:2.16.76.1.3.3;UTF8:"+ctx.cnpj,"-keyout",key,"-out",cert],{stdio:"ignore"});
  execFileSync("openssl",["pkcs12","-export","-in",cert,"-inkey",key,"-out",pfx,"-passout","pass:synthetic-ci"],{stdio:"ignore"});
  const bytes=await readFile(pfx);
  await assert.rejects(()=>inspectAndNormalizePfx(bytes,"wrong",ctx.cnpj),/NFCE_CERTIFICADO_INVALIDO/);
  await assert.rejects(()=>inspectAndNormalizePfx(bytes,"synthetic-ci","00000000000000"),/NFCE_CERTIFICADO_CNPJ_DIVERGENTE/);
  const validated=await inspectAndNormalizePfx(bytes,"synthetic-ci",ctx.cnpj);
  const credential={uf:"BA",pfx:validated.pfx.toString("base64"),password:validated.password,idCsc:"1",token:"SYNTHETIC-LOCAL-ONLY"};
  const payload=makeNfcePayload(buildSnapshot(sale(),cfg),3,42,new Date(),"12345678");
  const statusPrepared=await runSdk({operation:"status-prepare",ctx,credential,params:{}});
  assert.match(statusPrepared.endpoint,/^https:\/\/nfce-homologacao\.svrs\.rs\.gov\.br\/ws\/NfeStatusServico\/NfeStatusServico4\.asmx$/i);
  const result=await runSdk({operation:"prepare",ctx,credential,params:{payload}});
  assert.match(result.key,/^29\d{42}$/);assert.match(result.xml,/<Signature/);assert.match(result.xml,/<qrCode>/);assert.match(result.xml,/<CRT>4<\/CRT>/);
  assert.equal(result.key.slice(6,20),ctx.cnpj);
  const st=await runSdk({operation:"prepare",ctx,credential,params:{payload:makeNfcePayload(buildSnapshot(stSale(),{...cfg,crt:1},new Date("2026-12-20T20:00:00Z")),3,43,new Date("2026-12-20T20:00:00Z"),"12345678")}});
  assert.match(st.xml,/<ICMSSN500>/);assert.match(st.xml,/<vICMSSTRet>1.85<\/vICMSSTRet>/);assert.match(st.xml,/<vFCPSTRet>0.37<\/vFCPSTRet>/);
  const rtc=await runSdk({operation:"prepare",ctx,credential,params:{payload:makeNfcePayload(buildSnapshot(rtcSale(),rtcCfg,rtcDate),3,45,rtcDate,"12345678")}});
  assert.match(rtc.xml,/<cAtivSN>01<\/cAtivSN>/);assert.match(rtc.xml,/<gTribSN>/);assert.match(rtc.xml,/<vIBSSN>0.03<\/vIBSSN>/);assert.match(rtc.xml,/<vCBSSN>0.33<\/vCBSSN>/);
  const mixed=await runSdk({operation:"prepare",ctx,credential,params:{payload:makeNfcePayload(buildSnapshot(mixedSale(),cfg,new Date("2026-12-21T16:00:00Z")),3,48,new Date("2026-12-21T16:00:00Z"),"12345678")}});
  assert.match(mixed.xml,/<vNF>28.47<\/vNF>/);assert.doesNotMatch(mixed.xml,/<xProd>Consulta<\/xProd>/);
  const contingency=await runSdk({operation:"prepare",ctx,credential,params:{payload:makeNfcePayload(buildSnapshot(sale(),cfg),3,49,new Date(),"12345678","Indisponibilidade de comunicação no teste CI")}});
  assert.equal(contingency.key[34],"9");assert.match(contingency.xml,/<tpEmis>9<\/tpEmis>/);assert.match(contingency.xml,/<dhCont>/);
  const offlinePdf=await runSdk({operation:"danfe-contingencia",ctx,params:{xml:contingency.xml,key:contingency.key}});
  assert.equal(Buffer.from(offlinePdf.pdf,"base64").subarray(0,4).toString(),"%PDF");
  await assert.rejects(()=>runSdk({operation:"danfe-contingencia",ctx,params:{xml:result.xml,key:result.key}}));
  await assert.rejects(()=>runSdk({operation:"danfe-contingencia",ctx,params:{xml:contingency.xml.replace("Indisponibilidade de comunicação","Alteracao de justificativa"),key:contingency.key}}));
  const signed=result.xml.match(/<NFe(?:\s[^>]*)?>[\s\S]*?<\/NFe>/)[0];
  const authorized='<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">'+signed+'<protNFe versao="4.00"><infProt><tpAmb>2</tpAmb><verAplic>CI</verAplic><chNFe>'+result.key+'</chNFe><dhRecbto>'+localIso(new Date(),"BA")+'</dhRecbto><nProt>123456789012345</nProt><digVal>'+result.digest+'</digVal><cStat>100</cStat><xMotivo>CI SIMULADO</xMotivo></infProt></protNFe></nfeProc>';
  const pdf=await runSdk({operation:"danfe",ctx,credential,params:{xml:authorized}});
  assert.equal(Buffer.from(pdf.pdf,"base64").subarray(0,4).toString(),"%PDF");
  await assert.rejects(()=>runSdk({operation:"prepare",ctx:{...ctx,ambiente:"PRODUCAO"},credential,params:{payload}}));
 }finally{await rm(dir,{recursive:true,force:true});}
});
