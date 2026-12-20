/** NFC-e foundation: disposable CI only; no real credential, service or SEFAZ request. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import prisma from "../src/config/prisma.js";
import {obterConfiguracao} from "../src/modules/fiscal/fiscal.service.js";

test("NFC-e DB: inactive defaults, CRT source, credential scope, concurrent numbering and immutable history",async()=>{
  assert.equal(process.env.GITHUB_ACTIONS,"true");
  assert.equal(process.env.NODE_ENV,"test");
  assert.equal(process.env.DATABASE_URL,"postgresql://pointvet_ci:pointvet_ci_only@localhost:5432/pointvet_unified_ci");
  assert.deepEqual((await prisma.$queryRaw`SELECT current_database() AS db,current_user AS actor`)[0],{db:"pointvet_unified_ci",actor:"pointvet_ci"});
  const suffix=randomUUID(), id=prefix=>prefix+"-"+suffix;
  const org=id("org"), otherOrg=id("other"), a=id("a"), b=id("b"), c=id("c"), actor=id("actor");
  await prisma.organizacao.createMany({data:[{id:org,slug:org,nome:"CI A"},{id:otherOrg,slug:otherOrg,nome:"CI B"}]});
  await prisma.usuario.create({data:{id:actor,nome:"CI",email:actor+"@ci.invalid",senhaHash:"synthetic-no-login"}});
  const base=String(Date.now()).slice(-12);
  await prisma.empresa.createMany({data:[a,b,c].map((empresaId,i)=>({
    id:empresaId,organizacaoId:i===2?otherOrg:org,tipo:"LOJA_CONSULTORIO",razaoSocial:"NFC-e "+i,nomeFantasia:"CI "+i,cnpj:String(91+i)+base,estado:"BA"
  }))});
  const config=await prisma.configuracaoFiscalEmpresa.create({data:{empresaId:a,regime:"MEI",crt:1}});
  assert.equal(config.crt,4);assert.equal(config.nfceHabilitada,false);assert.equal(config.nfceMeiSobDemanda,true);
  assert.equal((await prisma.configuracaoFiscalEmpresa.update({where:{empresaId:a},data:{regime:"SIMPLES_NACIONAL"}})).crt,1);
  assert.equal((await prisma.configuracaoFiscalEmpresa.update({where:{empresaId:a},data:{regime:"LUCRO_REAL"}})).crt,3);
  await assert.rejects(()=>prisma.configuracaoFiscalEmpresa.update({where:{empresaId:a},data:{nfceHabilitada:true}}));
  await prisma.configuracaoFiscalEmpresa.update({where:{empresaId:a},data:{regime:"MEI"}});
  const item=await prisma.itemCatalogo.create({data:{empresaId:a,tipo:"PRODUTO",nome:"Mercadoria sintética",precoVenda:10}});
  const fiscal=await prisma.configuracaoFiscalItem.create({data:{itemCatalogoId:item.id,ncm:"12345678",cfop:"5102",cstCsosn:"102",cest:"1234567",origemMercadoria:"0"}});
  assert.equal(fiscal.cstCsosn,"102");assert.equal(fiscal.cest,"1234567");
  const envelope=new Uint8Array(50).fill(42); // dummy bytes, NOT a valid encrypted credential
  const credential={empresaId:a,organizacaoId:org,ambiente:"HOMOLOGACAO",uf:"BA",idCsc:"000001",
    certificadoA1Cifrado:envelope,senhaA1Cifrada:envelope,tokenCscCifrado:envelope,versaoChave:"synthetic-key-only",
    certificadoFingerprint:"a".repeat(64),certificadoValidoAte:new Date("2030-01-01T00:00:00Z")};
  await prisma.credencialNfce.create({data:credential});
  await prisma.credencialNfce.create({data:{...credential,ambiente:"PRODUCAO"}});
  await assert.rejects(()=>prisma.credencialNfce.create({data:{...credential,empresaId:c,organizacaoId:org}}));
  await assert.rejects(()=>prisma.credencialNfce.create({data:{...credential,empresaId:b,senhaA1Cifrada:new Uint8Array(5)}}));
  await assert.rejects(()=>prisma.credencialNfce.create({data:credential}));
  const publicConfig=await obterConfiguracao(a);
  assert.equal(publicConfig.crt,4);assert.equal(publicConfig.nfceHabilitada,false);
  for(const secret of ["certificadoA1Cifrado","senhaA1Cifrada","tokenCscCifrado","credenciaisNfce"]) assert.equal(Object.hasOwn(publicConfig,secret),false);
  const caixas=[await prisma.caixa.create({data:{empresaId:a,nome:"A1"}}),await prisma.caixa.create({data:{empresaId:a,nome:"A2"}}),
    await prisma.caixa.create({data:{empresaId:b,nome:"B1"}})];
  const [cx1,cx2,cxB]=caixas;
  const createSeries=(empresaId,caixaId,serieNfce,extra={})=>prisma.serieNfceCaixa.create({data:{organizacaoId:org,empresaId,caixaId,serieNfce,ambiente:"HOMOLOGACAO",...extra}});
  const s1=await createSeries(a,cx1.id,1,{ultimoNumeroNfce:100});
  const s2=await createSeries(a,cx2.id,2);
  const sb=await createSeries(b,cxB.id,1);
  const prod=await createSeries(a,cx1.id,1,{ambiente:"PRODUCAO"});
  await assert.rejects(()=>createSeries(a,cx2.id,1));
  await assert.rejects(()=>createSeries(a,cx1.id,3));
  await assert.rejects(()=>createSeries(a,cxB.id,3));
  await assert.rejects(()=>createSeries(a,cx1.id,900,{ativo:false}));
  await assert.rejects(()=>createSeries(c,cx1.id,3));
  const sale=async(empresaId=a,status="FINALIZADA")=>prisma.venda.create({data:{empresaId,usuarioId:actor,status,subtotal:10,valorTotal:10,finalizadaEm:status==="FINALIZADA"?new Date():null}});
  const doc=async(empresaId=a,ambiente="HOMOLOGACAO",vendaId,extra={})=>prisma.documentoFiscal.create({data:{
    empresaId,vendaId:vendaId??(await sale(empresaId)).id,tipo:"NFCE",ambiente,valorTotal:10,...extra
  }});
  const reserve=async(d,caixaId=cx1.id,empresaId=a,organizacaoId=org)=>{
    const result=await prisma.$queryRaw`SELECT pointvet_nfce_reservar_numero(${organizacaoId},${empresaId},${caixaId},${d.id}) AS numero`;
    return result[0].numero;
  };
  const counter=async s=>(await prisma.serieNfceCaixa.findUnique({where:{id:s.id}})).ultimoNumeroNfce;
  const initial=await doc();
  await assert.rejects(()=>reserve(initial),/NFCE_DESABILITADA/);
  assert.equal(await counter(s1),100);
  await prisma.configuracaoFiscalEmpresa.update({where:{empresaId:a},data:{nfceHabilitada:true}});
  await assert.rejects(()=>reserve(initial,cx1.id,a,otherOrg),/NFCE_DOCUMENTO_INVALIDO/);
  await assert.rejects(()=>reserve(initial,cxB.id),/NFCE_SERIE_NAO_CONFIGURADA/);
  const legacy=await doc(a,"HOMOLOGACAO",undefined,{simulado:true,numero:"HOM-1",serie:"1",status:"AUTORIZADO",protocolo:"SIM-1"});
  await assert.rejects(()=>reserve(legacy),/NFCE_DOCUMENTO_INVALIDO/);
  const open=await doc(a,"HOMOLOGACAO",(await sale(a,"ABERTA")).id);
  const foreignSale=await doc(a,"HOMOLOGACAO",(await sale(b)).id);
  await assert.rejects(()=>reserve(open),/NFCE_DOCUMENTO_NAO_RESERVAVEL/);
  await assert.rejects(()=>reserve(foreignSale),/NFCE_DOCUMENTO_NAO_RESERVAVEL/);
  const docs=[initial,...await Promise.all(Array.from({length:7},()=>doc()))];
  const numbers=await Promise.all(docs.map(d=>reserve(d)));
  assert.deepEqual([...numbers].sort((x,y)=>x-y),[101,102,103,104,105,106,107,108]);
  assert.equal(await counter(s1),108);
  const retries=await Promise.all(Array.from({length:4},()=>reserve(initial)));
  assert.deepEqual(retries,Array(4).fill(numbers[0]));assert.equal(await counter(s1),108);
  await assert.rejects(()=>reserve(initial,cx2.id),/NFCE_CAIXA_DIVERGENTE/);
  const duplicate=await doc(a,"HOMOLOGACAO",initial.vendaId);
  await assert.rejects(()=>reserve(duplicate));
  assert.equal(await counter(s1),108,"failed reservation must roll back counter");
  // Scope includes different caixa, company, and production environment.
  assert.equal(await reserve(await doc(),cx2.id),1);
  assert.equal(await counter(sb),0);assert.equal(await counter(prod),0);
  const productionDoc=await doc(a,"PRODUCAO");
  await assert.rejects(()=>reserve(productionDoc),/NFCE_DESABILITADA/);
  await prisma.configuracaoFiscalEmpresa.update({where:{empresaId:a},data:{ambiente:"PRODUCAO"}});
  assert.equal(await reserve(productionDoc),1);assert.equal(await counter(prod),1);assert.equal(await counter(s1),108);
  const saved=await prisma.documentoFiscal.findUnique({where:{id:initial.id}});
  assert.equal(saved.nfceSerieId,s1.id);assert.equal(saved.numero,String(numbers[0]));assert.equal(saved.serie,"1");
  assert.equal(saved.status,"PENDENTE");assert.equal(saved.chave,null);
  await assert.rejects(()=>prisma.documentoFiscal.update({where:{id:initial.id},data:{status:"AUTORIZADO"}}));
  await assert.rejects(()=>prisma.documentoFiscal.update({where:{id:initial.id},data:{nfceNumero:1,numero:"1"}}));
  await assert.rejects(()=>prisma.documentoFiscal.delete({where:{id:initial.id}}));
  await assert.rejects(()=>prisma.serieNfceCaixa.update({where:{id:s1.id},data:{ultimoNumeroNfce:0}}));
  await assert.rejects(()=>prisma.serieNfceCaixa.update({where:{id:s1.id},data:{serieNfce:4}}));
  await prisma.documentoFiscal.update({where:{id:initial.id},data:{status:"REJEITADO"}});
  assert.equal(await reserve(initial),numbers[0]);assert.equal(await counter(s1),108);
  const afterLegacy=await prisma.documentoFiscal.findUnique({where:{id:legacy.id}});
  assert.equal(afterLegacy.numero,"HOM-1");assert.equal(afterLegacy.simulado,true);assert.equal(afterLegacy.nfceNumero,null);
  assert.equal((await prisma.venda.findUnique({where:{id:initial.vendaId}})).status,"FINALIZADA");
  // Retire historical series without ever reusing its identity/number.
  await prisma.serieNfceCaixa.update({where:{id:s1.id},data:{ativo:false}});
  await createSeries(a,cx1.id,3);
  await assert.rejects(()=>prisma.serieNfceCaixa.delete({where:{id:s1.id}}));
  const inutilizacao=await prisma.inutilizacaoNfce.create({data:{empresaId:a,ambiente:"HOMOLOGACAO",serieNfceId:s1.id,ano:2026,numeroInicial:10,numeroFinal:12,motivo:"Intervalo sintético para CI"}});
  assert.equal(inutilizacao.status,"PENDENTE");
  await assert.rejects(()=>prisma.inutilizacaoNfce.create({data:{empresaId:b,ambiente:"HOMOLOGACAO",serieNfceId:s1.id,ano:2026,numeroInicial:10,numeroFinal:12,motivo:"Intervalo sintético para CI"}}));
  await assert.rejects(()=>prisma.inutilizacaoNfce.create({data:{empresaId:a,ambiente:"HOMOLOGACAO",serieNfceId:s1.id,ano:2026,numeroInicial:15,numeroFinal:14,motivo:"Intervalo sintético para CI"}}));
  // The original checkout stayed untouched throughout the native DB-only test.
  assert.equal(await prisma.pagamento.count({where:{vendaId:initial.vendaId}}),0);
});
