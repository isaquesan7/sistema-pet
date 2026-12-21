/** Strictly disposable CI DB. All SEFAZ/storage operations are injected fakes. */
import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import prisma from "../src/config/prisma.js";
import {enqueueNative,processOne,requeueNative} from "../src/modules/fiscal/nfce/fiscal.service.js";
import {criarDocumentoAutomaticoVenda,criarDocumento} from "../src/modules/fiscal/fiscal.service.js";
test("NFC-e native queue: durable claim, one number, commercial sale unaffected, uncertain response queries only",async()=>{
 assert.equal(process.env.GITHUB_ACTIONS,"true");assert.equal(process.env.NODE_ENV,"test");
 assert.equal(process.env.DATABASE_URL,"postgresql://pointvet_ci:pointvet_ci_only@localhost:5432/pointvet_unified_ci");
 assert.deepEqual((await prisma.$queryRaw`SELECT current_database() AS db,current_user AS actor`)[0],{db:"pointvet_unified_ci",actor:"pointvet_ci"});
 const id=prefix=>prefix+"-"+randomUUID();
 const org=id("org"),otherOrg=id("org"),empresaId=id("empresa"),actor=id("actor");
 await prisma.organizacao.createMany({data:[{id:org,slug:org,nome:"CI"},{id:otherOrg,slug:otherOrg,nome:"Other CI"}]});
 await prisma.usuario.create({data:{id:actor,nome:"CI",email:actor+"@ci.invalid",senhaHash:"synthetic"}});
 const cnpj="96"+String(Date.now()).slice(-12);
 await prisma.empresa.create({data:{id:empresaId,organizacaoId:org,tipo:"LOJA_CONSULTORIO",razaoSocial:"EMPRESA CI",nomeFantasia:"CI",cnpj,estado:"BA",cidade:"Salvador",logradouro:"Rua CI",bairro:"Centro",numero:"1",cep:"40000000",inscricaoEstadual:"123456789"}});
 await prisma.configuracaoFiscalEmpresa.create({data:{empresaId,regime:"MEI",ambiente:"HOMOLOGACAO",nfceHabilitada:true,nfceMeiSobDemanda:true,emissaoAutomaticaVenda:true,tipoDocumentoPadrao:"NFCE",codigoMunicipioIbge:"2927408"}});
 const caixa=await prisma.caixa.create({data:{empresaId,nome:"CI caixa"}});
 const sessao=await prisma.sessaoCaixa.create({data:{caixaId:caixa.id,usuarioAberturaId:actor}});
 const serie=await prisma.serieNfceCaixa.create({data:{empresaId,organizacaoId:org,caixaId:caixa.id,ambiente:"HOMOLOGACAO",serieNfce:3}});
 const secret=new Uint8Array(40).fill(42);
 await prisma.credencialNfce.create({data:{empresaId,organizacaoId:org,ambiente:"HOMOLOGACAO",uf:"BA",idCsc:"1",certificadoA1Cifrado:secret,senhaA1Cifrada:secret,tokenCscCifrado:secret,versaoChave:"ci",certificadoFingerprint:"a".repeat(64),certificadoValidoAte:new Date("2030-01-01")}});
 const item=await prisma.itemCatalogo.create({data:{empresaId,tipo:"PRODUTO",nome:"Produto CI",precoVenda:10,produto:{create:{}},fiscalConfig:{create:{ncm:"23091000",cfop:"5102",cstCsosn:"102",origemMercadoria:"0"}}}});
 const venda=await prisma.venda.create({data:{empresaId,usuarioId:actor,status:"FINALIZADA",subtotal:10,valorTotal:10,finalizadaEm:new Date(),itens:{create:{itemCatalogoId:item.id,descricao:"Produto CI",quantidade:1,valorUnitario:10,valorTotal:10}},pagamentos:{create:{sessaoCaixaId:sessao.id,forma:"DINHEIRO",status:"APROVADO",valor:10}}}});
 const args={empresaId,organizacaoId:org,usuarioId:actor,vendaId:venda.id};
 process.env.POINTVET_NFCE_HOMOLOGACAO_ENABLED="1";process.env.POINTVET_NFCE_HOMOLOGACAO_EMPRESAS=empresaId;
 for(const k of ["STORAGE_ENDPOINT","STORAGE_BUCKET","STORAGE_ACCESS_KEY_ID","STORAGE_SECRET_ACCESS_KEY"])process.env[k]="synthetic-injected-only";
 try{
  assert.equal(await criarDocumentoAutomaticoVenda(args),null,"MEI sob demanda");
  await assert.rejects(()=>enqueueNative({...args,organizacaoId:otherOrg}));
  const [a,b]=await Promise.all([criarDocumento({...args,tipo:"NFCE"}),criarDocumento({...args,tipo:"NFCE"})]);
  assert.equal(a.id,b.id);assert.equal(a.status,"PENDENTE");
  assert.equal(await prisma.documentoFiscal.count({where:{vendaId:venda.id}}),1);
  await assert.rejects(()=>criarDocumento({...args,tipo:"NFE"}),/DOCUMENTO_DUPLICADO/);
  const key="29"+"2612"+cnpj+"65"+"003"+"000000001"+"1"+"12345678"+"0";
  const digest="dGVzdA==";
  const xml='<enviNFe><NFe><infNFe Id="NFe'+key+'"/><Signature><DigestValue>'+digest+'</DigestValue></Signature></NFe></enviNFe>';
  const sha256=createHash("sha256").update(xml).digest("hex");
  const objects=new Map();let prepared=0,sent=0,consulted=0;
  const opts={db:prisma,clientFactory:async(_db,ctx)=>{
    assert.equal(ctx.empresaId,empresaId);assert.equal(ctx.organizacaoId,org);
    return {prepare:async()=>{prepared++;return {xml,key,sha256}},authorize:async envelope=>{sent++;assert.equal(envelope,xml);assert.ok([...objects.values()].includes(xml));throw Error("timeout");},consult:async k=>{consulted++;assert.equal(k,key);return {key,cStat:100,protocol:"123456789012345",digest,protocolXml:"<protNFe/>",raw:"<retConsSitNFe/>"}}};
  },write:async(ref,body)=>objects.set(ref,body),read:async ref=>objects.get(ref)};
  await Promise.all([processOne(opts),processOne(opts)]);
  let doc=await prisma.documentoFiscal.findUnique({where:{id:a.id}});
  assert.equal(prepared,1);assert.equal(sent,1);assert.equal(doc.nfceNumero,1);assert.equal(doc.status,"PENDENTE");
  assert.equal(doc.chave,key);assert.equal(consulted,0);
  await prisma.documentoFiscal.update({where:{id:a.id},data:{nfceProximaTentativaEm:new Date(0)}});
  await processOne(opts);doc=await prisma.documentoFiscal.findUnique({where:{id:a.id}});
  assert.equal(doc.status,"AUTORIZADO");assert.equal(doc.nfceCStat,100);assert.ok(doc.nfceXmlSha256);
  assert.equal(sent,1);assert.equal(consulted,1);assert.equal((await prisma.serieNfceCaixa.findUnique({where:{id:serie.id}})).ultimoNumeroNfce,1);
  assert.equal((await prisma.venda.findUnique({where:{id:venda.id}})).status,"FINALIZADA");
  assert.equal((await prisma.pagamento.findFirst({where:{vendaId:venda.id}})).status,"APROVADO");
  await assert.rejects(()=>requeueNative({empresaId,organizacaoId:otherOrg},a.id));
 }finally{delete process.env.POINTVET_NFCE_HOMOLOGACAO_ENABLED;delete process.env.POINTVET_NFCE_HOMOLOGACAO_EMPRESAS;await prisma.$disconnect();}
});
