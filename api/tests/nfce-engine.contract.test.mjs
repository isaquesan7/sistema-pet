import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {seal,unseal,inspectAndNormalizePfx} from "../src/modules/fiscal/nfce/certificate.service.js";
import {buildSnapshot,makeNfcePayload,localIso,assertTaxProfileDate} from "../src/modules/fiscal/nfce/nfce-payload.js";
import {assertPilot,runSdk,pilotEnabled} from "../src/modules/fiscal/nfce/fiscal-client.js";
import {mapSefaz} from "../src/modules/fiscal/nfce/sefaz-error-mapper.js";
const ctx={organizacaoId:"org-synthetic",empresaId:"empresa-synthetic",ambiente:"HOMOLOGACAO",uf:"BA",cnpj:"11222333000181"};
const env={POINTVET_NFCE_KEYS:JSON.stringify({v1:randomBytes(32).toString("base64")}),POINTVET_NFCE_KEY_VERSION:"v1",POINTVET_NFCE_HOMOLOGACAO_ENABLED:"1",POINTVET_NFCE_HOMOLOGACAO_EMPRESAS:ctx.empresaId};
const cfg={crt:4,ambiente:"HOMOLOGACAO",codigoMunicipioIbge:"2927408"};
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
 assert.equal(makeNfcePayload(buildSnapshot(sale(),{...cfg,crt:1}),1,1,new Date("2026-12-20T20:00:00Z")).NFe[0].infNFe.emit.CRT,1);
 assert.throws(()=>buildSnapshot(sale(),{...cfg,crt:3}));
 for(const mutate of [s=>s.itens[0].itemCatalogo.produto.somenteInsumo=true,s=>s.itens[0].itemCatalogo.tipo="SERVICO",s=>s.itens[0].itemCatalogo.fiscalConfig.cstCsosn="500",s=>s.itens[0].itemCatalogo.empresaId="other",s=>s.pagamentos[0].valor=20,s=>s.pagamentos[0].forma="CREDITO_CLIENTE",s=>s.status="ESTORNADA",s=>s.cliente={cpfCnpj:"11222333000181"}]){const s=sale();mutate(s);assert.throws(()=>buildSnapshot(s,cfg));}
 assert.equal(mapSefaz(204).uncertain,true);assert.equal(mapSefaz(217).uncertain,true);assert.equal(mapSefaz(656).uncertain,true);assert.equal(mapSefaz(782).uncertain,false);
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
 const n=makeNfcePayload(buildSnapshot(stSale(),simple),3,42,date).NFe[0].infNFe;
 assert.deepEqual(n.det[0].imposto.ICMS.ICMSSN500,{orig:"0",CSOSN:"500",vBCSTRet:"18.25",pST:"18.0000",vICMSSubstituto:"1.40",vICMSSTRet:"1.85",vBCFCPSTRet:"18.25",pFCPSTRet:"2.0000",vFCPSTRet:"0.37"});
 assert.equal(n.det[1].imposto.ICMS.ICMSSN102.CSOSN,"102");
 assert.equal(n.total.ICMSTot.vFCPSTRet,"0.37");
 assert.equal(n.total.ICMSTot.vST,"0.00");assert.equal(n.total.ICMSTot.vNF,"27.00");
 assert.throws(()=>buildSnapshot(stSale(),cfg),/NFCE_TRIBUTACAO_NAO_SUPORTADA/);
 for(const mutate of [f=>delete f.nfceIcmsSt,f=>delete f.nfceIcmsSt.fcp,f=>f.nfceIcmsSt.retidoUnit="",f=>f.cest=null,f=>f.nfceIcmsSt.aliquota="101",f=>f.nfceIcmsSt.fcp.retidoUnit="-1"]){
   const s=stSale();mutate(s.itens[0].itemCatalogo.fiscalConfig);assert.throws(()=>buildSnapshot(s,simple),/NFCE_ST_CONFIG_INVALIDA/);
 }
 const s=stSale();s.itens[0].itemCatalogo.fiscalConfig.nfceIcmsSt.fcp=null;
 assert.equal(makeNfcePayload(buildSnapshot(s,simple),3,42,date).NFe[0].infNFe.total.ICMSTot.vFCPSTRet,"0.00");
 assert.doesNotThrow(()=>assertTaxProfileDate(1,new Date("2027-01-01T02:59:59Z"),"BA"));
 assert.throws(()=>assertTaxProfileDate(1,new Date("2027-01-01T03:00:00Z"),"BA"),/NFCE_RTC_PENDENTE/);
 assert.doesNotThrow(()=>assertTaxProfileDate(4,new Date("2027-01-01T03:00:00Z"),"BA"));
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
  const result=await runSdk({operation:"prepare",ctx,credential,params:{payload}});
  assert.match(result.key,/^29\d{42}$/);assert.match(result.xml,/<Signature/);assert.match(result.xml,/<qrCode>/);assert.match(result.xml,/<CRT>4<\/CRT>/);
  assert.equal(result.key.slice(6,20),ctx.cnpj);
  const st=await runSdk({operation:"prepare",ctx,credential,params:{payload:makeNfcePayload(buildSnapshot(stSale(),{...cfg,crt:1}),3,43,new Date("2026-12-20T20:00:00Z"),"12345678")}});
  assert.match(st.xml,/<ICMSSN500>/);assert.match(st.xml,/<vICMSSTRet>1.85<\/vICMSSTRet>/);assert.match(st.xml,/<vFCPSTRet>0.37<\/vFCPSTRet>/);
  const signed=result.xml.match(/<NFe(?:\s[^>]*)?>[\s\S]*?<\/NFe>/)[0];
  const authorized='<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">'+signed+'<protNFe versao="4.00"><infProt><tpAmb>2</tpAmb><verAplic>CI</verAplic><chNFe>'+result.key+'</chNFe><dhRecbto>'+localIso(new Date(),"BA")+'</dhRecbto><nProt>123456789012345</nProt><digVal>'+result.digest+'</digVal><cStat>100</cStat><xMotivo>CI SIMULADO</xMotivo></infProt></protNFe></nfeProc>';
  const pdf=await runSdk({operation:"danfe",ctx,credential,params:{xml:authorized}});
  assert.equal(Buffer.from(pdf.pdf,"base64").subarray(0,4).toString(),"%PDF");
  await assert.rejects(()=>runSdk({operation:"prepare",ctx:{...ctx,ambiente:"PRODUCAO"},credential,params:{payload}}));
 }finally{await rm(dir,{recursive:true,force:true});}
});
