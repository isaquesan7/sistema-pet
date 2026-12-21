/** Strictly disposable CI DB. All SEFAZ/storage operations are injected fakes. */
import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import prisma from "../src/config/prisma.js";
import {enqueueNative,processOne,requeueNative,reconcileNativeIntent,cancelNative,requestContingency} from "../src/modules/fiscal/nfce/fiscal.service.js";
import {cancelarVenda} from "../src/modules/pdv/pdv.service.js";
import {criarDocumentoAutomaticoVenda,criarDocumento,validarVendaParaDocumento,salvarConfiguracaoItem,salvarConfiguracao,processarDocumento,cancelarDocumento,listarVendas} from "../src/modules/fiscal/fiscal.service.js";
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
  // Setup-only release must never enqueue or transmit, even if a legacy config was active.
  process.env.POINTVET_NFCE_HOMOLOGACAO_ENABLED="0";
  process.env.POINTVET_NFCE_HOMOLOGACAO_PREPARACAO_ENABLED="1";
  assert.equal((await validarVendaParaDocumento({empresaId,vendaId:venda.id,tipo:"NFCE"})).ok,false);
  await assert.rejects(()=>enqueueNative(args),/NFCE_DESABILITADA/);
  assert.equal(await processOne({db:prisma,clientFactory:async()=>{throw Error("must not call fiscal client")}}),false);
  assert.equal(await reconcileNativeIntent(),false);
  assert.equal(await prisma.documentoFiscal.count({where:{vendaId:venda.id}}),0);
  delete process.env.POINTVET_NFCE_HOMOLOGACAO_PREPARACAO_ENABLED;
  process.env.POINTVET_NFCE_HOMOLOGACAO_ENABLED="1";
  const itemArgs={empresaId,organizacaoId:org,usuarioId:actor,itemId:item.id};
  const ordinary={ncm:"23091000",cfop:"5102",cstCsosn:"102",origemMercadoria:"0"};
  const st={...ordinary,cfop:"5405",cstCsosn:"500",cest:"2200100",nfceIcmsSt:{referencia:"CI entrada",baseUnit:"10.1250",aliquota:"18",substitutoUnit:"0.7",retidoUnit:"1.25",fcp:null}};
  await assert.rejects(()=>salvarConfiguracaoItem({...itemArgs,organizacaoId:otherOrg,empresaId:"other",dados:st}),/ITEM_NAO_ENCONTRADO/);
  await assert.rejects(()=>salvarConfiguracaoItem({...itemArgs,dados:{...st,cfop:"5102"}}),/NFCE_ST_CONFIG_INVALIDA/);
  const stored=await salvarConfiguracaoItem({...itemArgs,dados:st});
  assert.deepEqual(stored.fiscalConfig.nfceIcmsSt,st.nfceIcmsSt);
  const reset=await salvarConfiguracaoItem({...itemArgs,dados:{...ordinary,cest:null,nfceIcmsSt:null}});
  assert.equal(reset.fiscalConfig.nfceIcmsSt,null);
  assert.equal(reset.fiscalConfig.nfceRtcItem,null);
  const rtcItem={cAtivSN:"01",cst:"000",cClassTrib:"000001",referencia:"CI classificação",ncm:ordinary.ncm,cfop:ordinary.cfop,csosn:ordinary.cstCsosn,cest:null,origem:ordinary.origemMercadoria};
  await assert.rejects(()=>salvarConfiguracaoItem({...itemArgs,organizacaoId:otherOrg,dados:{...ordinary,nfceRtcItem:rtcItem}}),/ITEM_NAO_ENCONTRADO/);
  await assert.rejects(()=>salvarConfiguracaoItem({...itemArgs,dados:{...ordinary,nfceRtcItem:{...rtcItem,ncm:"23099000"}}}),/NFCE_RTC_ITEM_INVALIDO/);
  assert.deepEqual((await salvarConfiguracaoItem({...itemArgs,dados:{...ordinary,nfceRtcItem:rtcItem}})).fiscalConfig.nfceRtcItem,rtcItem);
  assert.equal((await salvarConfiguracaoItem({...itemArgs,dados:{...ordinary,nfceRtcItem:null}})).fiscalConfig.nfceRtcItem,null);
  assert.equal(venda.nfceAutoPendente,false,"MEI sob demanda does not create automatic intent");
  assert.equal(await criarDocumentoAutomaticoVenda(args),null,"MEI sob demanda");
  const validation=await validarVendaParaDocumento({empresaId,vendaId:venda.id,tipo:"NFCE"});
  assert.equal(validation.ok,true,JSON.stringify(validation.issues));
  assert.equal(validation.provedor,"POINTVET-NFCE");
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
  await assert.rejects(()=>cancelNative(args,a.id,"CI: retorno indefinido da autorização"),/DOCUMENTO_NAO_CANCELAVEL/);
  await assert.rejects(()=>cancelarVenda({empresaId,usuarioId:actor,id:venda.id,motivo:"CI fiscal"}),/VENDA_POSSUI_DOCUMENTO_FISCAL/);
  assert.equal((await prisma.venda.findUnique({where:{id:venda.id}})).status,"FINALIZADA");
  await prisma.documentoFiscal.update({where:{id:a.id},data:{nfceProximaTentativaEm:new Date(0)}});
  await processOne(opts);doc=await prisma.documentoFiscal.findUnique({where:{id:a.id}});
  assert.equal(doc.status,"AUTORIZADO");assert.equal(doc.nfceCStat,100);assert.ok(doc.nfceXmlSha256);
  assert.equal(sent,1);assert.equal(consulted,1);assert.equal((await prisma.serieNfceCaixa.findUnique({where:{id:serie.id}})).ultimoNumeroNfce,1);
  assert.equal((await prisma.venda.findUnique({where:{id:venda.id}})).status,"FINALIZADA");
  assert.equal((await prisma.pagamento.findFirst({where:{vendaId:venda.id}})).status,"APROVADO");
  await assert.rejects(()=>requeueNative({empresaId,organizacaoId:otherOrg},a.id));
  // Durable automatic intent: no backfill, no dependence on postcommit callback.
  const newSale=()=>prisma.venda.create({data:{empresaId,usuarioId:actor,status:"FINALIZADA",subtotal:10,valorTotal:10,finalizadaEm:new Date(),itens:{create:{itemCatalogoId:item.id,descricao:"Produto CI",quantidade:1,valorUnitario:10,valorTotal:10}},pagamentos:{create:{sessaoCaixaId:sessao.id,forma:"DINHEIRO",status:"APROVADO",valor:10}}}});
  // Failed before signing: retain the reserved number and cancel locally, never call SEFAZ.
  const abandonedSale=await newSale();
  const abandonArgs={...args,vendaId:abandonedSale.id};
  const abandonedDoc=await enqueueNative(abandonArgs);
  await processOne({...opts,clientFactory:async()=>({prepare:async()=>{throw Error("NFCE_XML_INVALIDO")}})});
  let stopped=await prisma.documentoFiscal.findUnique({where:{id:abandonedDoc.id}});
  assert.equal(stopped.status,"ERRO");assert.equal(stopped.nfceNumero,2);assert.equal(stopped.chave,null);
  await assert.rejects(()=>cancelNative({...abandonArgs,organizacaoId:otherOrg},stopped.id,"CI: falha antes da assinatura"));
  stopped=await cancelNative(abandonArgs,stopped.id,"CI: falha antes da assinatura");
  assert.equal(stopped.status,"CANCELADO");assert.equal(stopped.cancelamentoProtocolo,null);
  assert.equal(stopped.respostaProvedor.encerramento,"NAO_TRANSMITIDA");assert.equal(stopped.nfceNumero,2);
  assert.equal((await prisma.venda.findUnique({where:{id:abandonedSale.id}})).status,"FINALIZADA");
  assert.equal((await prisma.serieNfceCaixa.findUnique({where:{id:serie.id}})).ultimoNumeroNfce,2);
  await assert.rejects(()=>requeueNative(abandonArgs,stopped.id));
  await assert.rejects(()=>enqueueNative(abandonArgs),/DOCUMENTO_DUPLICADO/);
  const nextSale=await newSale();
  const nextDoc=await enqueueNative({...args,vendaId:nextSale.id});
  await processOne({...opts,clientFactory:async()=>({prepare:async()=>{throw Error("NFCE_XML_INVALIDO")}})});
  assert.equal((await prisma.documentoFiscal.findUnique({where:{id:nextDoc.id}})).nfceNumero,3);
  // Same-CNPJ mixed child sale of a multi-CNPJ command. A second CNPJ must
  // never be included in the first child's fiscal projection.
  const otherCompany=id("empresa");
  await prisma.empresa.create({data:{id:otherCompany,organizacaoId:org,tipo:"LOJA_CONSULTORIO",razaoSocial:"CI OUTRO CNPJ",nomeFantasia:"CI OUTRO",cnpj:"97"+String(Date.now()).slice(-12),estado:"BA",cidade:"Salvador"}});
  const otherItem=await prisma.itemCatalogo.create({data:{empresaId:otherCompany,tipo:"SERVICO",nome:"Serviço outro CNPJ",precoVenda:30,servico:{create:{}},fiscalConfig:{create:{codigoServicoMunicipal:"0501"}}}});
  const otherCash=await prisma.caixa.create({data:{empresaId:otherCompany,nome:"CI outro caixa"}});
  const otherSession=await prisma.sessaoCaixa.create({data:{caixaId:otherCash.id,usuarioAberturaId:actor}});
  const command=await prisma.comanda.create({data:{organizacaoId:org,empresaOrigemId:empresaId,status:"FECHADA",rascunhoUnificado:true,fechadaEm:new Date()}});
  const service=await prisma.itemCatalogo.create({data:{empresaId,tipo:"SERVICO",nome:"Consulta CI",precoVenda:80,servico:{create:{}},fiscalConfig:{create:{codigoServicoMunicipal:"0501"}}}});
  await prisma.configuracaoFiscalEmpresa.update({where:{empresaId},data:{provedorFiscal:"development"}});
  const mixed=await prisma.venda.create({data:{empresaId,comandaId:command.id,usuarioId:actor,status:"FINALIZADA",subtotal:210,valorTotal:210,finalizadaEm:new Date(),itens:{create:[
    {itemCatalogoId:item.id,descricao:"Ração CI",quantidade:5,valorUnitario:10,valorTotal:50},
    {itemCatalogoId:service.id,descricao:"Consulta CI",quantidade:2,valorUnitario:80,valorTotal:160}
  ]},pagamentos:{create:[{sessaoCaixaId:sessao.id,forma:"PIX",status:"APROVADO",valor:100},{sessaoCaixaId:sessao.id,forma:"DINHEIRO",status:"APROVADO",valor:110}]}}});
  const otherChild=await prisma.venda.create({data:{empresaId:otherCompany,comandaId:command.id,usuarioId:actor,status:"FINALIZADA",subtotal:30,valorTotal:30,finalizadaEm:new Date(),itens:{create:{itemCatalogoId:otherItem.id,descricao:"Outro serviço",quantidade:1,valorUnitario:30,valorTotal:30}},pagamentos:{create:{sessaoCaixaId:otherSession.id,forma:"PIX",status:"APROVADO",valor:30}}}});
  const mixedArgs={...args,vendaId:mixed.id};
  const beforeTender=await prisma.pagamento.findMany({where:{vendaId:{in:[mixed.id,otherChild.id]}},orderBy:{id:"asc"}});
  const goodsValidation=await validarVendaParaDocumento({empresaId,vendaId:mixed.id,tipo:"NFCE"});
  const serviceValidation=await validarVendaParaDocumento({empresaId,vendaId:mixed.id,tipo:"NFSE"});
  assert.equal(goodsValidation.ok,true,JSON.stringify(goodsValidation));assert.equal(goodsValidation.valorDocumento,50);assert.equal(goodsValidation.itensIgnorados,1);
  assert.equal(serviceValidation.ok,true,JSON.stringify(serviceValidation));assert.equal(serviceValidation.valorDocumento,160);
  assert.deepEqual(goodsValidation.particaoFiscal,serviceValidation.particaoFiscal);
  const view=(await listarVendas({empresaId,vendaId:mixed.id}))[0];
  assert.equal(view.particaoFiscal.totalVenda,210);assert.equal(view.particaoFiscal.mercadorias,50);assert.equal(view.particaoFiscal.servicos,160);
  assert.equal((await listarVendas({empresaId,vendaId:otherChild.id})).length,0);
  await assert.rejects(()=>validarVendaParaDocumento({empresaId,vendaId:otherChild.id,tipo:"NFSE"}),/VENDA_NAO_ENCONTRADA/);
  const goods=await criarDocumento({...mixedArgs,tipo:"NFCE"});
  assert.equal(Number(goods.valorTotal),50);
  const serviceDocs=await Promise.allSettled([criarDocumento({...mixedArgs,tipo:"NFSE"}),criarDocumento({...mixedArgs,tipo:"NFSE"})]);
  const svc=serviceDocs.find(x=>x.status==="fulfilled")?.value;
  assert.ok(svc);assert.equal(serviceDocs.filter(x=>x.status==="rejected"&&x.reason.message==="DOCUMENTO_DUPLICADO").length,1);
  assert.equal(Number(svc.valorTotal),160);assert.equal(svc.itensSnapshot.length,1);assert.equal(svc.itensSnapshot[0].tipo,"SERVICO");
  await assert.rejects(()=>criarDocumento({...mixedArgs,tipo:"NFE"}),/DOCUMENTO_DUPLICADO/);
  await assert.rejects(()=>processarDocumento({...mixedArgs,organizacaoId:otherOrg,id:svc.id}),/DOCUMENTO_NAO_ENCONTRADO/);
  const serviceIssued=await processarDocumento({...mixedArgs,id:svc.id});
  assert.equal(serviceIssued.simulado,true);assert.equal(serviceIssued.status,"AUTORIZADO");assert.equal(Number(serviceIssued.valorTotal),160);
  assert.equal(serviceIssued.pagamentosSnapshot.reduce((v,p)=>v+Math.round(p.valor*100),0),16000);
  let mixedPayload;
  await processOne({...opts,clientFactory:async()=>({prepare:async payload=>{mixedPayload=payload;throw Error("NFCE_XML_INVALIDO")}})});
  const goodsFrozen=await prisma.documentoFiscal.findUnique({where:{id:goods.id}});
  assert.equal(goodsFrozen.nfceNumero,4);assert.equal(Number(goodsFrozen.valorTotal),50);assert.equal(goodsFrozen.itensSnapshot.length,1);
  assert.equal(mixedPayload.NFe[0].infNFe.total.ICMSTot.vNF,"50.00");
  for(const payment of beforeTender.filter(p=>p.vendaId===mixed.id)){
    const productValue=goodsFrozen.pagamentosSnapshot.find(p=>p.id===payment.id)?.value||0;
    const serviceValue=Math.round((serviceIssued.pagamentosSnapshot.find(p=>p.id===payment.id)?.valor||0)*100);
    assert.equal(productValue+serviceValue,Math.round(Number(payment.valor)*100));
  }
  const receipt=await criarDocumento({...mixedArgs,tipo:"RECIBO"});
  const receiptIssued=await processarDocumento({...mixedArgs,id:receipt.id});
  assert.equal(Number(receiptIssued.valorTotal),210);assert.equal(receiptIssued.pagamentosSnapshot.reduce((v,p)=>v+p.valor,0),210);
  await cancelarDocumento({...mixedArgs,id:svc.id,motivo:"CI cancelar somente serviço"});
  assert.equal((await prisma.documentoFiscal.findUnique({where:{id:svc.id}})).status,"CANCELADO");
  assert.equal((await prisma.documentoFiscal.findUnique({where:{id:goods.id}})).status,"ERRO");
  assert.equal(await prisma.documentoFiscal.count({where:{vendaId:otherChild.id}}),0);
  assert.deepEqual(await prisma.pagamento.findMany({where:{vendaId:{in:[mixed.id,otherChild.id]}},orderBy:{id:"asc"}}),beforeTender);
  assert.equal((await prisma.venda.findUnique({where:{id:mixed.id}})).status,"FINALIZADA");
  assert.equal((await prisma.venda.findUnique({where:{id:otherChild.id}})).status,"FINALIZADA");
  // Explicit contingency is independently gated; prepare locally, then
  // consult and send identical bytes, never generate another identity.
  const contSale=await newSale(),contArgs={...args,vendaId:contSale.id};
  const reason="Falha de comunicação com SEFAZ em CI";
  await assert.rejects(()=>enqueueNative({...contArgs,motivoContingencia:reason}),/NFCE_CONTINGENCIA_DESABILITADA/);
  process.env.POINTVET_NFCE_CONTINGENCIA_HOMOLOGACAO_ENABLED="1";
  await assert.rejects(()=>requestContingency(args,a.id,reason),/NFCE_CONTINGENCIA_IDENTIDADE_RESERVADA/);
  await assert.rejects(()=>requestContingency(args,nextDoc.id,reason),/NFCE_CONTINGENCIA_IDENTIDADE_RESERVADA/);
  const contDoc=await enqueueNative(contArgs);
  await assert.rejects(()=>requestContingency({...contArgs,organizacaoId:otherOrg},contDoc.id,reason));
  await assert.rejects(()=>requestContingency(contArgs,contDoc.id,"curto"),/NFCE_CONTINGENCIA_MOTIVO_INVALIDO/);
  await requestContingency(contArgs,contDoc.id,reason);
  const contKey="29"+"2612"+cnpj+"65"+"003"+"000000005"+"9"+"12345678"+"0";
  const contXml='<enviNFe><NFe><infNFe Id="NFe'+contKey+'"/><Signature><DigestValue>'+digest+'</DigestValue></Signature></NFe></enviNFe>';
  let contSigned=0,contSent=0,contConsulted=0,contRendered=0,received=false;
  const contOpts={...opts,validateContingencyPrint:async(_ctx,xml,key)=>{assert.equal(xml,contXml);assert.equal(key,contKey);contRendered++},
    clientFactory:async()=>({
      prepare:async payload=>{contSigned++;assert.equal(payload.NFe[0].infNFe.ide.tpEmis,9);assert.equal(payload.NFe[0].infNFe.ide.xJust,reason);return {xml:contXml,key:contKey,sha256:createHash("sha256").update(contXml).digest("hex")}},
      consult:async key=>{assert.equal(key,contKey);contConsulted++;return received?{key,cStat:100,protocol:"123456789012345",digest,protocolXml:"<protNFe/>",raw:"<retConsSitNFe/>"}:{key,cStat:217}},
      authorize:async xml=>{assert.equal(xml,contXml);assert.ok([...objects.values()].includes(contXml));contSent++;received=true;throw Error("timeout")}
    })};
  await Promise.all([processOne(contOpts),processOne(contOpts)]);
  let currentCont=await prisma.documentoFiscal.findUnique({where:{id:contDoc.id}});
  assert.equal(currentCont.status,"CONTINGENCIA");assert.equal(currentCont.nfceTipoEmissao,9);assert.equal(currentCont.nfceNumero,5);assert.equal(currentCont.chave,contKey);
  assert.ok(currentCont.nfceContingenciaPreparadaEm);assert.equal(currentCont.protocolo,null);assert.equal(contSent,0);assert.equal(contSigned,1);assert.equal(contRendered,1);
  await assert.rejects(()=>prisma.documentoFiscal.update({where:{id:contDoc.id},data:{nfceTipoEmissao:1}}));
  await assert.rejects(()=>cancelNative(contArgs,contDoc.id,reason),/DOCUMENTO_NAO_CANCELAVEL/);
  await assert.rejects(()=>cancelarVenda({empresaId,usuarioId:actor,id:contSale.id,motivo:reason}),/VENDA_POSSUI_DOCUMENTO_FISCAL/);
  await prisma.documentoFiscal.update({where:{id:contDoc.id},data:{nfceProximaTentativaEm:new Date(0)}});
  delete process.env.POINTVET_NFCE_CONTINGENCIA_HOMOLOGACAO_ENABLED;
  assert.equal(await processOne(contOpts),false);
  process.env.POINTVET_NFCE_CONTINGENCIA_HOMOLOGACAO_ENABLED="1";
  await processOne(contOpts);currentCont=await prisma.documentoFiscal.findUnique({where:{id:contDoc.id}});
  assert.equal(currentCont.status,"CONTINGENCIA");assert.equal(contSent,1);assert.equal(contConsulted,1);
  await prisma.documentoFiscal.update({where:{id:contDoc.id},data:{nfceProximaTentativaEm:new Date(0)}});
  await processOne(contOpts);currentCont=await prisma.documentoFiscal.findUnique({where:{id:contDoc.id}});
  assert.equal(currentCont.status,"AUTORIZADO");assert.equal(currentCont.chave,contKey);assert.equal(contSigned,1);assert.equal(contSent,1);assert.equal(contConsulted,2);
  assert.equal((await prisma.serieNfceCaixa.findUnique({where:{id:serie.id}})).ultimoNumeroNfce,5);
  assert.equal((await prisma.pagamento.findFirst({where:{vendaId:contSale.id}})).status,"APROVADO");
  delete process.env.POINTVET_NFCE_CONTINGENCIA_HOMOLOGACAO_ENABLED;
  const before=await newSale();
  await prisma.configuracaoFiscalEmpresa.update({where:{empresaId},data:{nfceMeiSobDemanda:false,nfceAutoAtivacao:"ci-activation-one"}});
  const stale=await newSale();
  assert.equal(stale.nfceAutoPendente,true);
  await prisma.configuracaoFiscalEmpresa.update({where:{empresaId},data:{nfceAutoAtivacao:"ci-activation-two"}});
  const automatic=await newSale();
  assert.equal(automatic.nfceAutoPendente,true);
  assert.equal(automatic.nfceAutoAtivacao,"ci-activation-two");
  await Promise.all([reconcileNativeIntent(),reconcileNativeIntent()]);
  assert.equal(await prisma.documentoFiscal.count({where:{vendaId:automatic.id}}),1);
  assert.equal((await prisma.venda.findUnique({where:{id:automatic.id}})).nfceAutoPendente,false);
  assert.equal(await prisma.documentoFiscal.count({where:{vendaId:{in:[before.id,stale.id]}}}),0);
  assert.equal(await reconcileNativeIntent(),false);
  const mixedAuto=await prisma.venda.create({data:{empresaId,usuarioId:actor,status:"FINALIZADA",subtotal:90,valorTotal:90,finalizadaEm:new Date(),itens:{create:[{itemCatalogoId:item.id,descricao:"Produto",quantidade:1,valorUnitario:10,valorTotal:10},{itemCatalogoId:service.id,descricao:"Serviço",quantidade:1,valorUnitario:80,valorTotal:80}]},pagamentos:{create:{sessaoCaixaId:sessao.id,forma:"PIX",status:"APROVADO",valor:90}}}});
  assert.equal(mixedAuto.nfceAutoPendente,true);assert.equal(await reconcileNativeIntent(),true);
  const autoGoods=await prisma.documentoFiscal.findFirst({where:{vendaId:mixedAuto.id}});
  assert.equal(autoGoods.tipo,"NFCE");assert.equal(Number(autoGoods.valorTotal),10);assert.equal(await prisma.documentoFiscal.count({where:{vendaId:mixedAuto.id}}),1);
  const unknownAuto=await prisma.venda.create({data:{empresaId,usuarioId:actor,status:"FINALIZADA",subtotal:20,valorTotal:20,finalizadaEm:new Date(),itens:{create:[{itemCatalogoId:item.id,descricao:"Produto",quantidade:1,valorUnitario:10,valorTotal:10},{descricao:"Pacote legado",quantidade:1,valorUnitario:10,valorTotal:10}]},pagamentos:{create:{sessaoCaixaId:sessao.id,forma:"PIX",status:"APROVADO",valor:20}}}});
  assert.equal(await reconcileNativeIntent(),true);
  const unknownDoc=await prisma.documentoFiscal.findFirst({where:{vendaId:unknownAuto.id}});
  assert.equal(unknownDoc.status,"ERRO");assert.equal(unknownDoc.nfceNumero,null);assert.equal(unknownDoc.valorTotal,null);
  assert.equal((await prisma.venda.findUnique({where:{id:unknownAuto.id}})).nfceAutoPendente,false);
  assert.equal(await reconcileNativeIntent(),false);
  const rtcConfig={modo:"DAS",competencia:"2027-01",referencia:"CI PGDAS",aliquotaIbs:"0.1250",aliquotaCbs:"1.2345"};
  const configArgs={empresaId,organizacaoId:org,usuarioId:actor,dados:{regime:"SIMPLES_NACIONAL",ambiente:"HOMOLOGACAO",tipoDocumentoPadrao:"NFCE",emissaoAutomaticaVenda:true,codigoMunicipioIbge:"2927408",nfceRtcConfig:rtcConfig}};
  await assert.rejects(()=>salvarConfiguracao(configArgs),/NFCE_DESABILITE_ANTES_DE_CONFIGURAR/);
  await prisma.configuracaoFiscalEmpresa.update({where:{empresaId},data:{nfceHabilitada:false}});
  await assert.rejects(()=>salvarConfiguracao({...configArgs,organizacaoId:otherOrg}),/NFCE_EMPRESA_NAO_ENCONTRADA/);
  const saved=await salvarConfiguracao(configArgs);assert.equal(saved.crt,1);assert.deepEqual(saved.nfceRtcConfig,rtcConfig);
  const cleared=await salvarConfiguracao({...configArgs,dados:{...configArgs.dados,nfceRtcConfig:null}});assert.equal(cleared.nfceRtcConfig,null);

 }finally{delete process.env.POINTVET_NFCE_HOMOLOGACAO_PREPARACAO_ENABLED;delete process.env.POINTVET_NFCE_CONTINGENCIA_HOMOLOGACAO_ENABLED;delete process.env.POINTVET_NFCE_HOMOLOGACAO_ENABLED;delete process.env.POINTVET_NFCE_HOMOLOGACAO_EMPRESAS;await prisma.$disconnect();}
});
