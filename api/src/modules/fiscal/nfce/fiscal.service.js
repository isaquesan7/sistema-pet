import { createHash } from "node:crypto";
import { parseStringPromise } from "xml2js";
import prisma from "../../../config/prisma.js";
import { presignObject, storageConfigured } from "../../../config/storage.js";
import { buildSnapshot, makeNfcePayload, localIso, assertRtcTransportAllowed, assertRtcPayloadTransport } from "./nfce-payload.js";
import { createFiscalClient, runSdk, pilotEnabled, contingencyEnabled, assertPilot, NATIVE_PROVIDER } from "./fiscal-client.js";
import { partitionFiscalSale, selectFiscalPartition, partitionSummary } from "../fiscal-partition.js";
import { mapSefaz, friendlyLocal } from "./sefaz-error-mapper.js";
const now=()=>new Date();
const fail=code=>{throw new Error(code)};
const leaseMs=4*60*1000;
const sha=xml=>createHash("sha256").update(xml).digest("hex");
const scope=(e,ambiente)=>({organizacaoId:e.organizacaoId,empresaId:e.id,ambiente,uf:e.estado,cnpj:e.cnpj.replace(/\D/g,"")});
const prefix=(ctx,id)=>"fiscal/nfce/"+sha(JSON.stringify([ctx.organizacaoId,ctx.empresaId,ctx.ambiente,id]));
const saleInclude={empresa:{include:{configuracaoFiscal:true}},cliente:true,itens:{include:{itemCatalogo:{include:{produto:true,servico:true,fiscalConfig:true}}},orderBy:{id:"asc"}},pagamentos:{include:{sessaoCaixa:{include:{caixa:true}}},orderBy:{id:"asc"}}};
export const isNative=d=>d?.tipo==="NFCE"&&d.provedorReferencia===NATIVE_PROVIDER&&!d.simulado;
export async function lockSale(tx,empresaId,vendaId){
  const rows=await tx.$queryRaw`SELECT "id" FROM "vendas" WHERE "id"=${vendaId} AND "empresaId"=${empresaId} FOR UPDATE`;
  if(!rows.length)fail("VENDA_NAO_ENCONTRADA");
}
export async function validateNative({empresaId,vendaId},db=prisma){
  const sale=await db.venda.findFirst({where:{id:vendaId,empresaId},include:saleInclude});
  if(!sale)fail("VENDA_NAO_ENCONTRADA");
  const cfg=sale.empresa.configuracaoFiscal;
  const issues=[];
  let snapshot,particaoFiscal,parcela;
  try{
    const part=partitionFiscalSale(sale);particaoFiscal=partitionSummary(part);parcela=selectFiscalPartition(part,"NFCE");
    if(!cfg?.nfceHabilitada||cfg.ambiente!=="HOMOLOGACAO")fail("NFCE_DESABILITADA");
    const ctx=scope(sale.empresa,cfg.ambiente); assertPilot(ctx);
    if(!storageConfigured())fail("NFCE_STORAGE_INDISPONIVEL");
    const fiscalDate=now();
    snapshot=buildSnapshot(sale,cfg,fiscalDate);
    assertRtcTransportAllowed(snapshot,fiscalDate);
    const [series,credential]=await Promise.all([
      db.serieNfceCaixa.findFirst({where:{empresaId,organizacaoId:ctx.organizacaoId,ambiente:ctx.ambiente,caixaId:snapshot.caixaId,ativo:true,caixa:{ativo:true}}}),
      db.credencialNfce.findFirst({where:{empresaId,organizacaoId:ctx.organizacaoId,ambiente:ctx.ambiente,certificadoValidoAte:{gt:now()}},select:{id:true}})
    ]);
    if(!series)issues.push(friendlyLocal("NFCE_SERIE_NAO_CONFIGURADA"));
    else if(series.ultimoNumeroNfce>=999999999)issues.push(friendlyLocal("NFCE_SERIE_ESGOTADA"));
    if(!credential)issues.push(friendlyLocal("NFCE_CREDENCIAL_AUSENTE_OU_VENCIDA"));
  }catch(e){issues.push(friendlyLocal(e.message));}
  return {ok:!issues.length,tipo:"NFCE",issues,warnings:["NFC-e de homologação, sem valor fiscal. A autorização depende da SEFAZ.",...(particaoFiscal?.servicos>0?["Serviços ficam fora da NFC-e e devem ser tratados separadamente na NFS-e."]:[])],
    itensCompativeis:parcela?.lines.length||0,itensIgnorados:parcela?sale.itens.length-parcela.lines.length:0,valorDocumento:parcela?parcela.total/100:null,particaoFiscal,contingenciaDisponivel:!issues.length&&contingencyEnabled(),ambiente:"HOMOLOGACAO",provedor:NATIVE_PROVIDER};
}
export async function enqueueNative({empresaId,organizacaoId,usuarioId,vendaId,automatico=false,motivoContingencia=null},db=prisma){
  return db.$transaction(async tx=>{
    await lockSale(tx,empresaId,vendaId);
    const venda=await tx.venda.findFirst({where:{id:vendaId,empresaId,empresa:{organizacaoId}},include:saleInclude});
    if(!venda||venda.status!=="FINALIZADA")fail("VENDA_NAO_FINALIZADA");
    const cfg=venda.empresa.configuracaoFiscal;
    if(!cfg?.nfceHabilitada||cfg.ambiente!=="HOMOLOGACAO")fail("NFCE_DESABILITADA");
    if(automatico&&(!venda.nfceAutoPendente||!cfg.nfceAutoAtivacao||venda.nfceAutoAtivacao!==cfg.nfceAutoAtivacao))return null;
    if(automatico&&(!cfg.emissaoAutomaticaVenda||(cfg.crt===4&&cfg.nfceMeiSobDemanda)||!venda.itens.some(i=>i.itemCatalogo?.tipo==="PRODUTO"))){
      await tx.venda.update({where:{id:vendaId},data:{nfceAutoPendente:false}});return null;
    }
    const ctx=scope(venda.empresa,cfg.ambiente);assertPilot(ctx);
    if(motivoContingencia!==null){
      if(automatico||!contingencyEnabled())fail("NFCE_CONTINGENCIA_DESABILITADA");
      if(typeof motivoContingencia!=="string"||motivoContingencia.trim().length<15||motivoContingencia.trim().length>255)fail("NFCE_CONTINGENCIA_MOTIVO_INVALIDO");
      motivoContingencia=motivoContingencia.trim();
    }
    const existing=await tx.documentoFiscal.findFirst({where:{empresaId,vendaId,tipo:{in:["NFE","NFCE"]},OR:[{status:{not:"CANCELADO"}},{provedorReferencia:NATIVE_PROVIDER}]}});
    if(existing){
      if(automatico){
        await tx.venda.update({where:{id:vendaId},data:{nfceAutoPendente:false}});
        if(!isNative(existing))await tx.auditoria.create({data:{empresaId,organizacaoId,usuarioId,acao:"CONFERIR",entidade:"NFC_E_NATIVA",entidadeId:existing.id,dadosNovos:{vendaId,automatico,conflitoDocumento:true}}});
        return isNative(existing)?existing:null;
      }
      if(motivoContingencia){
        if(isNative(existing)&&existing.nfceContingenciaMotivo===motivoContingencia&&existing.status!=="CANCELADO")return existing;
        fail("NFCE_CONTINGENCIA_IDENTIDADE_RESERVADA");
      }
      if(isNative(existing)&&existing.status!=="CANCELADO")return existing;
      fail("DOCUMENTO_DUPLICADO");
    }
    let parcela,partitionError;
    try{parcela=selectFiscalPartition(partitionFiscalSale(venda),"NFCE");}
    catch(error){if(!automatico)throw error;partitionError=error.message;}
    const doc=await tx.documentoFiscal.create({data:{empresaId,vendaId,usuarioId,tipo:"NFCE",ambiente:cfg.ambiente,provedorReferencia:NATIVE_PROVIDER,valorTotal:parcela?parcela.total/100:null,nfceContingenciaMotivo:motivoContingencia,status:partitionError?"ERRO":"PENDENTE",nfceProximaTentativaEm:partitionError?null:now(),mensagemErro:partitionError?friendlyLocal(partitionError):null}});
    await tx.venda.update({where:{id:vendaId},data:{nfceAutoPendente:false}});
    await tx.auditoria.create({data:{empresaId,organizacaoId,usuarioId,acao:"CRIAR",entidade:"NFC_E_NATIVA",entidadeId:doc.id,dadosNovos:{ambiente:cfg.ambiente,vendaId,automatico,motivoContingencia}}});
    return doc;
  });
}
async function getDoc(db,ctx,id){
  const doc=await db.documentoFiscal.findFirst({where:{id,empresaId:ctx.empresaId,empresa:{organizacaoId:ctx.organizacaoId}},include:{empresa:{include:{configuracaoFiscal:true}},venda:{select:{status:true}}}});
  if(!isNative(doc))fail("DOCUMENTO_NAO_ENCONTRADO");
  return doc;
}
async function storageRead(key){
  const res=await fetch(presignObject({key,method:"GET",expiresIn:60}),{redirect:"error",signal:AbortSignal.timeout(15000)});
  if(!res.ok)fail("NFCE_XML_INDISPONIVEL");
  const bytes=Buffer.from(await res.arrayBuffer());if(bytes.length>4_000_000)fail("NFCE_XML_INVALIDO");return bytes.toString();
}
const storeXml=async(key,xml)=>{
  const r=await fetch(presignObject({key,method:"PUT",expiresIn:60}),{method:"PUT",body:xml,headers:{"Content-Type":"application/xml"},redirect:"error",signal:AbortSignal.timeout(15000)});
  if(!r.ok)fail("NFCE_XML_INDISPONIVEL");
};
async function claim(db){
  // Row lock + bounded lease. No transaction held during signing/SEFAZ request.
  return db.$transaction(async tx=>{
    const rows=await tx.$queryRaw`SELECT d."id" FROM "documentos_fiscais" d
      JOIN "configuracoes_fiscais_empresas" f ON f."empresaId"=d."empresaId"
      JOIN "empresas" e ON e."id"=d."empresaId"
      JOIN "vendas" v ON v."id"=d."vendaId" AND v."empresaId"=d."empresaId"
      WHERE d."provedorReferencia"=${NATIVE_PROVIDER} AND d."tipo"='NFCE' AND NOT d."simulado"
        AND d."ambiente"='HOMOLOGACAO' AND f."nfceHabilitada" AND f."ambiente"='HOMOLOGACAO' AND e."estado"='BA' AND e."ativo"
        AND e."id"=ANY(string_to_array(${process.env.POINTVET_NFCE_HOMOLOGACAO_EMPRESAS||""},','))
        AND v."status"='FINALIZADA' AND d."status" IN ('PENDENTE','PROCESSANDO','CONTINGENCIA')
        AND (d."nfceContingenciaMotivo" IS NULL OR ${contingencyEnabled()}) AND d."nfceProximaTentativaEm" <= CURRENT_TIMESTAMP
      ORDER BY d."nfceProximaTentativaEm",d."createdAt" LIMIT 1 FOR UPDATE OF v,d SKIP LOCKED`;
    if(!rows.length)return null;
    let doc=await tx.documentoFiscal.findUnique({where:{id:rows[0].id},include:{empresa:{include:{configuracaoFiscal:true}}}});
    const ctx=scope(doc.empresa,doc.ambiente);
    try{
      if(!doc.nfceSerieId){
        const sale=await tx.venda.findFirst({where:{id:doc.vendaId,empresaId:doc.empresaId},include:saleInclude});
        if(!sale)fail("VENDA_NAO_ENCONTRADA");
        const fiscalDate=now();
        const snapshot=buildSnapshot(sale,doc.empresa.configuracaoFiscal,fiscalDate);
        assertRtcTransportAllowed(snapshot,fiscalDate);
        const series=await tx.serieNfceCaixa.findFirst({where:{organizacaoId:ctx.organizacaoId,empresaId:ctx.empresaId,caixaId:snapshot.caixaId,ambiente:ctx.ambiente,ativo:true,caixa:{ativo:true}}});
        if(!series)fail("NFCE_SERIE_NAO_CONFIGURADA");
        const rowsSerie=await tx.$queryRaw`SELECT "ultimoNumeroNfce","ativo" FROM "series_nfce_caixas" WHERE "id"=${series.id} FOR UPDATE`;
        if(!rowsSerie.length||!rowsSerie[0].ativo)fail("NFCE_SERIE_NAO_CONFIGURADA");
        if(rowsSerie[0].ultimoNumeroNfce>=999999999)fail("NFCE_SERIE_ESGOTADA");
        const next=rowsSerie[0].ultimoNumeroNfce+1;
        if(await tx.inutilizacaoNfce.count({where:{serieNfceId:series.id,numeroInicial:{lte:next},numeroFinal:{gte:next},status:{not:"REJEITADO"}}}))fail("NFCE_NUMERO_EM_INUTILIZACAO");
        const cred=await tx.credencialNfce.findFirst({where:{organizacaoId:ctx.organizacaoId,empresaId:ctx.empresaId,ambiente:ctx.ambiente,certificadoValidoAte:{gt:now()}},select:{id:true}});
        if(!cred)fail("NFCE_CREDENCIAL_AUSENTE_OU_VENCIDA");
        // Reserve while status is PENDENTE, exactly once, and freeze payload in the same transaction.
        const rows=await tx.$queryRaw`SELECT pointvet_nfce_reservar_numero(${ctx.organizacaoId},${ctx.empresaId},${snapshot.caixaId},${doc.id}) AS numero`;
        const payload=makeNfcePayload(snapshot,series.serieNfce,rows[0].numero,fiscalDate,undefined,doc.nfceContingenciaMotivo);
        await tx.documentoFiscal.update({where:{id:doc.id},data:{payloadEnvio:payload,itensSnapshot:snapshot.items,pagamentosSnapshot:snapshot.payments,valorTotal:snapshot.total/100}});
      }
    }catch(e){
      // SQL exception aborts the transaction; outer loop will record a sanitized failure.
      if(e.code)throw e;
      await tx.documentoFiscal.update({where:{id:doc.id},data:{status:"ERRO",mensagemErro:friendlyLocal(e.message),nfceProximaTentativaEm:null}});
      return null;
    }
    doc=await tx.documentoFiscal.update({where:{id:doc.id},data:{status:"PROCESSANDO",tentativas:{increment:1},ultimaTentativaEm:now(),nfceProximaTentativaEm:new Date(Date.now()+leaseMs)},include:{empresa:{include:{configuracaoFiscal:true}}}});
    return {doc,ctx};
  });
}
async function change(db,doc,data){
  const result=await db.documentoFiscal.updateMany({where:{id:doc.id,empresaId:doc.empresaId,status:"PROCESSANDO",tentativas:doc.tentativas,provedorReferencia:NATIVE_PROVIDER},data});
  if(result.count!==1)fail("NFCE_LEASE_PERDIDA");
}
function signedNfe(envelope){
  const found=envelope.match(/<NFe(?:\s[^>]*)?>[\s\S]*?<\/NFe>/);
  if(!found)fail("NFCE_XML_INVALIDO");return found[0];
}
async function authorizedXml(envelope,result){
  const signed=signedNfe(envelope);
  const parsed=await parseStringPromise(signed,{explicitArray:false});
  if(result.cStat!==100||!/^\d{15}$/.test(result.protocol||"")||parsed.NFe?.infNFe?.$?.Id!=="NFe"+result.key||!result.digest||!result.protocolXml||!signed.includes("<DigestValue>"+result.digest+"</DigestValue>"))fail("NFCE_CONSULTA_NECESSARIA");
  return '<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">'+signed+result.protocolXml+"</nfeProc>";
}
export async function processOne({db=prisma,clientFactory=createFiscalClient,read=storageRead,write=storeXml,validateContingencyPrint=async(ctx,xml,key)=>runSdk({operation:"danfe-contingencia",ctx,params:{xml,key}})}={}){
  if(!pilotEnabled()||!storageConfigured())return false;
  const claimed=await claim(db);if(!claimed)return false;
  let {doc,ctx}=claimed;
  let hasSigned=Boolean(doc.nfceXmlAssinadoRef);
  const contingency=doc.nfceTipoEmissao===9;
  const nextRetry=()=>doc.tentativas<10?new Date(Date.now()+Math.min(900000,60000*2**Math.min(doc.tentativas,4))):null;
  try{
    const cfg=await db.configuracaoFiscalEmpresa.findUnique({where:{empresaId:doc.empresaId}});
    if(!cfg?.nfceHabilitada||cfg.ambiente!==doc.ambiente)fail("NFCE_DESABILITADA");
    if(contingency&&!contingencyEnabled())fail("NFCE_CONTINGENCIA_DESABILITADA");
    const client=await clientFactory(db,ctx);
    const root=prefix(ctx,doc.id),signedRef=root+"/assinado.xml";
    let envelope,result;
    if(hasSigned){
      if(doc.nfceXmlAssinadoRef!==signedRef||!doc.chave||!doc.respostaProvedor?.signedSha256)fail("NFCE_XML_INVALIDO");
      envelope=await read(signedRef);
      if(sha(envelope)!==doc.respostaProvedor.signedSha256)fail("NFCE_XML_INVALIDO");
      // All previous claims with signed XML are potentially transmitted, even if the
      // process crashed before recording a reply. Query first; never automatically resend.
      result=await client.consult(doc.chave);
      // A contingency already has its own immutable identity. Only an explicit
      // not-found reply permits transmission of the identical stored bytes.
      if(contingency&&result.cStat===217&&result.key===doc.chave&&doc.nfceCStat!==539){
        assertRtcPayloadTransport(doc.payloadEnvio,new Date(doc.payloadEnvio.NFe[0].infNFe.ide.dhEmi),ctx.uf);
        const current=await db.venda.findFirst({where:{id:doc.vendaId,empresaId:doc.empresaId},select:{status:true}});
        if(current?.status!=="FINALIZADA")fail("NFCE_CONSULTA_NECESSARIA");
        result=await client.authorize(envelope);
      }
    }else{
      const sale=await db.venda.findFirst({where:{id:doc.vendaId,empresaId:doc.empresaId},select:{status:true}});
      if(sale?.status!=="FINALIZADA")fail("VENDA_NAO_FINALIZADA");
      assertRtcPayloadTransport(doc.payloadEnvio,now(),ctx.uf);
      const prepared=await client.prepare(doc.payloadEnvio);
      envelope=prepared.xml;
      if(sha(envelope)!==prepared.sha256)fail("NFCE_XML_INVALIDO");
      await write(signedRef,envelope);
      if(contingency){
        // Validate the actual signed QR/key/layout, and ability to render both
        // test-print copies, before presenting a prepared document.
        await validateContingencyPrint(ctx,envelope,prepared.key);
        await change(db,doc,{status:"CONTINGENCIA",nfceXmlAssinadoRef:signedRef,chave:prepared.key,respostaProvedor:{signedSha256:prepared.sha256},nfceContingenciaPreparadaEm:now(),nfceProximaTentativaEm:new Date(Date.now()+60000),mensagemErro:null});
        return true;
      }
      await change(db,doc,{nfceXmlAssinadoRef:signedRef,chave:prepared.key,respostaProvedor:{signedSha256:prepared.sha256}});
      doc={...doc,chave:prepared.key,nfceXmlAssinadoRef:signedRef,respostaProvedor:{signedSha256:prepared.sha256}};
      hasSigned=true;
      // If the commercial sale was reversed during preparation, do not send.
      const current=await db.venda.findFirst({where:{id:doc.vendaId,empresaId:doc.empresaId},select:{status:true}});
      if(current?.status!=="FINALIZADA")fail("NFCE_CONSULTA_NECESSARIA");
      assertRtcPayloadTransport(doc.payloadEnvio,now(),ctx.uf);
      result=await client.authorize(envelope);
    }
    if(result.key!==doc.chave)fail("NFCE_CONSULTA_NECESSARIA");
    const retornoRef=root+"/retorno-"+doc.tentativas+".xml";
    if(result.raw)await write(retornoRef,result.raw);
    const meta={signedSha256:doc.respostaProvedor.signedSha256,cStat:result.cStat,responseRef:result.raw?retornoRef:null};
    if(result.cStat===100){
      const xml=await authorizedXml(envelope,result),ref=root+"/autorizado.xml";
      await write(ref,xml);
      await change(db,doc,{status:"AUTORIZADO",protocolo:result.protocol,nfceCStat:100,xmlUrl:ref,nfceXmlSha256:sha(xml),respostaProvedor:meta,emitidoEm:now(),mensagemErro:null,nfceProximaTentativaEm:null});
    }else{
      const mapped=mapSefaz(result.cStat);
      const uncertain=(mapped.uncertain||result.cStat===101||result.cStat===217)&&!(contingency&&result.cStat===539);
      await change(db,doc,{status:uncertain?(contingency?"CONTINGENCIA":"PENDENTE"):"REJEITADO",nfceCStat:mapped.cStat,mensagemErro:mapped.message,respostaProvedor:meta,nfceProximaTentativaEm:uncertain?(contingency?nextRetry():doc.tentativas<10?new Date(Date.now()+Math.min(3600000,60000*2**Math.min(doc.tentativas,6))):null):null});
    }
  }catch(e){
    // Never propagate SDK/DB exceptions or raw credentials to PDV, logs or JSON.
    await change(db,doc,{status:hasSigned?(contingency?"CONTINGENCIA":"PENDENTE"):"ERRO",mensagemErro:friendlyLocal(hasSigned?"NFCE_CONSULTA_NECESSARIA":e.message),nfceProximaTentativaEm:hasSigned?(contingency?nextRetry():doc.tentativas<10?new Date(Date.now()+Math.min(3600000,60000*2**Math.min(doc.tentativas,6))):null):null}).catch(()=>{});
  }
  return true;
}
export async function requestContingency(ctx,id,motivo,db=prisma){
  if(!contingencyEnabled())fail("NFCE_CONTINGENCIA_DESABILITADA");
  if(typeof motivo!=="string"||motivo.trim().length<15||motivo.trim().length>255)fail("NFCE_CONTINGENCIA_MOTIVO_INVALIDO");
  return db.$transaction(async tx=>{
    const d=await getDoc(tx,ctx,id);
    await lockSale(tx,ctx.empresaId,d.vendaId);
    const current=await getDoc(tx,ctx,id);
    assertPilot(scope(current.empresa,current.ambiente));
    if(current.venda?.status!=="FINALIZADA"||!current.empresa.configuracaoFiscal?.nfceHabilitada||current.empresa.configuracaoFiscal.ambiente!==current.ambiente)fail("NFCE_DESABILITADA");
    if(current.nfceContingenciaMotivo===motivo.trim()&&current.status!=="CANCELADO")return current;
    if(!canAbandonNative(current)||current.nfceSerieId||current.nfceContingenciaMotivo)fail("NFCE_CONTINGENCIA_IDENTIDADE_RESERVADA");
    const changed=await tx.documentoFiscal.updateMany({where:{id,empresaId:ctx.empresaId,status:current.status,nfceSerieId:null,nfceContingenciaMotivo:null},data:{nfceContingenciaMotivo:motivo.trim(),status:"PENDENTE",nfceProximaTentativaEm:now(),mensagemErro:null}});
    if(changed.count!==1)fail("NFCE_CONTINGENCIA_IDENTIDADE_RESERVADA");
    await tx.auditoria.create({data:{empresaId:ctx.empresaId,organizacaoId:ctx.organizacaoId,usuarioId:ctx.usuarioId,acao:"CONFIGURAR",entidade:"NFC_E_NATIVA",entidadeId:id,dadosNovos:{motivoContingencia:motivo.trim()}}});
    return tx.documentoFiscal.findUnique({where:{id}});
  });
}
export async function requeueNative(ctx,id,db=prisma){
  const d=await getDoc(db,ctx,id);
  assertPilot(scope(d.empresa,d.ambiente));
  // Reserved/rejected notes need correction or inutilization review; do not replace the key.
  if(d.status==="AUTORIZADO"||d.status==="CANCELADO"||d.status==="PROCESSANDO"||(d.status==="REJEITADO"&&d.nfceSerieId))fail("DOCUMENTO_NAO_PROCESSAVEL");
  if(d.nfceContingenciaMotivo&&!contingencyEnabled())fail("NFCE_CONTINGENCIA_DESABILITADA");
  if(["PENDENTE","CONTINGENCIA"].includes(d.status)&&d.nfceProximaTentativaEm)return d;
  const changed=await db.documentoFiscal.updateMany({where:{id,empresaId:ctx.empresaId,status:d.status},data:{status:d.nfceContingenciaPreparadaEm?"CONTINGENCIA":"PENDENTE",nfceProximaTentativaEm:now(),mensagemErro:null}});
  if(!changed.count)fail("DOCUMENTO_NAO_PROCESSAVEL");
  return db.documentoFiscal.findUnique({where:{id}});
}
export async function consultarNative(ctx,id,db=prisma){
  const d=await getDoc(db,ctx,id);
  if(!d.chave)fail("DOCUMENTO_NAO_PROCESSAVEL");
  const fiscalCtx=scope(d.empresa,d.ambiente);
  const client=await createFiscalClient(db,fiscalCtx);
  if(["PENDENTE","ERRO","CONTINGENCIA"].includes(d.status)&&d.nfceXmlAssinadoRef){
    const result=await requeueNative(ctx,id,db);
    return {statusLocal:result.status,message:"Consulta agendada. O histórico será atualizado após o retorno da SEFAZ.",cStat:null};
  }
  const result=await client.consult(d.chave);
  if(result.key!==d.chave)fail("NFCE_CONSULTA_NECESSARIA");
  if(result.cStat===101&&result.cancellation&&d.status==="AUTORIZADO"&&d.motivoCancelamento){
    const ref=prefix(fiscalCtx,d.id)+"/cancelamento-consulta.xml";
    await storeXml(ref,result.raw);
    await db.$transaction(async tx=>{
      const changed=await tx.documentoFiscal.updateMany({where:{id,empresaId:ctx.empresaId,status:"AUTORIZADO"},data:{status:"CANCELADO",canceladoEm:now(),cancelamentoProtocolo:result.cancellation.nProt,nfceProximaTentativaEm:null,mensagemErro:null,respostaProvedor:{...d.respostaProvedor,cancelamento:result.cancellation,cancelamentoRef:ref}}});
      if(changed.count)await tx.auditoria.create({data:{empresaId:ctx.empresaId,organizacaoId:ctx.organizacaoId,usuarioId:ctx.usuarioId,acao:"CANCELAR",entidade:"NFC_E_NATIVA",entidadeId:id,dadosNovos:{cStat:101,protocolo:result.cancellation.nProt,reconciliado:true}}});
    });
  }
  const updated=await db.documentoFiscal.findUnique({where:{id},select:{status:true}});
  return {...mapSefaz(result.cStat),protocolo:result.protocol||null,statusLocal:updated.status};
}
export async function downloadNative(ctx,id,format,db=prisma){
  const d=await getDoc(db,ctx,id);
  const fiscalCtx=scope(d.empresa,d.ambiente);
  if(format==="pdf-contingencia"){
    if(d.status!=="CONTINGENCIA"||d.nfceTipoEmissao!==9||!d.nfceContingenciaPreparadaEm||d.nfceXmlAssinadoRef!==prefix(fiscalCtx,d.id)+"/assinado.xml")fail("DOCUMENTO_NAO_PROCESSAVEL");
    const xml=await storageRead(d.nfceXmlAssinadoRef);
    if(sha(xml)!==d.respostaProvedor?.signedSha256)fail("NFCE_XML_INVALIDO");
    const pdf=await runSdk({operation:"danfe-contingencia",ctx:fiscalCtx,params:{xml,key:d.chave}});
    // A concurrent authorization/rejection must not produce a stale pending print.
    const current=await getDoc(db,ctx,id);
    if(current.status!=="CONTINGENCIA"||current.chave!==d.chave)fail("DOCUMENTO_NAO_PROCESSAVEL");
    return Buffer.from(pdf.pdf,"base64");
  }
  if(!["AUTORIZADO","CANCELADO"].includes(d.status)||!d.xmlUrl||!d.nfceXmlSha256)fail("DOCUMENTO_NAO_PROCESSAVEL");
  if(d.xmlUrl!==prefix(fiscalCtx,d.id)+"/autorizado.xml")fail("NFCE_XML_INVALIDO");
  const xml=await storageRead(d.xmlUrl);if(sha(xml)!==d.nfceXmlSha256)fail("NFCE_XML_INVALIDO");
  if(format==="xml")return Buffer.from(xml);
  if(d.status!=="AUTORIZADO")fail("DOCUMENTO_NAO_PROCESSAVEL");
  const pdf=await runSdk({operation:"danfe",ctx:fiscalCtx,params:{xml}});
  return Buffer.from(pdf.pdf,"base64");
}
// Local retirement is not a SEFAZ cancellation. Only a document provably never
// transmitted may be retired; signed/uncertain/authorized records remain protected.
export function canAbandonNative(d){
  return isNative(d)&&Boolean(d.vendaId)&&["PENDENTE","ERRO"].includes(d.status)
    && !d.nfceXmlAssinadoRef&&!d.chave&&!d.protocolo&&!d.xmlUrl&&!d.nfceXmlSha256
    && d.nfceCStat==null&&!d.respostaProvedor&&!d.emitidoEm&&!d.cancelamentoProtocolo&&!d.motivoCancelamento;
}
async function abandonNative(ctx,id,motivo,db){
  return db.$transaction(async tx=>{
    const d=await getDoc(tx,ctx,id);
    await lockSale(tx,ctx.empresaId,d.vendaId);
    const current=await getDoc(tx,ctx,id);
    if(!canAbandonNative(current))fail("DOCUMENTO_NAO_CANCELAVEL");
    const meta={encerramento:"NAO_TRANSMITIDA",numeroReservado:current.nfceNumero??null};
    const changed=await tx.documentoFiscal.updateMany({where:{id,empresaId:ctx.empresaId,status:current.status,nfceXmlAssinadoRef:null,chave:null,protocolo:null,xmlUrl:null,nfceXmlSha256:null,nfceCStat:null,emitidoEm:null,cancelamentoProtocolo:null,motivoCancelamento:null},data:{status:"CANCELADO",canceladoEm:now(),motivoCancelamento:motivo.trim(),nfceProximaTentativaEm:null,mensagemErro:null,respostaProvedor:meta}});
    if(changed.count!==1)fail("DOCUMENTO_NAO_CANCELAVEL");
    await tx.auditoria.create({data:{empresaId:ctx.empresaId,organizacaoId:ctx.organizacaoId,usuarioId:ctx.usuarioId,acao:"CANCELAR",entidade:"NFC_E_NATIVA",entidadeId:id,dadosNovos:{...meta,motivo:motivo.trim(),serie:current.serie}}});
    return tx.documentoFiscal.findUnique({where:{id}});
  });
}
export async function cancelNative(ctx,id,motivo,db=prisma){
  const d=await getDoc(db,ctx,id);
  if(motivo.trim().length<15||motivo.trim().length>255)fail("DOCUMENTO_NAO_CANCELAVEL");
  if(canAbandonNative(d))return abandonNative(ctx,id,motivo,db);
  if(d.status!=="AUTORIZADO"||!d.chave||!d.protocolo||motivo.trim().length<15||motivo.trim().length>255)fail("DOCUMENTO_NAO_CANCELAVEL");
  // Permanent uncertainty lock on ambiguous outcome; no repeated cancellation or local false success.
  if(d.nfceProximaTentativaEm||d.motivoCancelamento)fail("DOCUMENTO_NAO_CANCELAVEL");
  const fiscalCtx=scope(d.empresa,d.ambiente);assertPilot(fiscalCtx);
  const client=await createFiscalClient(db,fiscalCtx);
  const locked=await db.documentoFiscal.updateMany({where:{id,empresaId:ctx.empresaId,status:"AUTORIZADO",nfceProximaTentativaEm:null,motivoCancelamento:null},data:{motivoCancelamento:motivo.trim(),nfceProximaTentativaEm:now()}});
  if(!locked.count)fail("DOCUMENTO_NAO_CANCELAVEL");
  try{
    const result=await client.cancel({cOrgao:29,tpAmb:2,CNPJ:fiscalCtx.cnpj,chNFe:d.chave,dhEvento:localIso(now(),fiscalCtx.uf),tpEvento:"110111",nSeqEvento:1,verEvento:"1.00",detEvento:{descEvento:"Cancelamento",nProt:d.protocolo,xJust:motivo.trim()}});
    if(result.cStat===135&&result.key===d.chave&&/^\d{15}$/.test(result.protocol||"")){
      const ref=prefix(fiscalCtx,d.id)+"/cancelamento.xml";
      if(!result.raw)fail("NFCE_CONSULTA_NECESSARIA");
      await storeXml(ref,result.raw);
      return db.$transaction(async tx=>{
        const updated=await tx.documentoFiscal.update({where:{id},data:{status:"CANCELADO",canceladoEm:now(),cancelamentoProtocolo:result.protocol,nfceProximaTentativaEm:null,mensagemErro:null,respostaProvedor:{...d.respostaProvedor,cancelamento:result.response,cancelamentoRef:ref}}});
        await tx.auditoria.create({data:{empresaId:ctx.empresaId,organizacaoId:ctx.organizacaoId,usuarioId:ctx.usuarioId,acao:"CANCELAR",entidade:"NFC_E_NATIVA",entidadeId:id,dadosNovos:{cStat:135,protocolo:result.protocol}}});
        return updated;
      });
    }
    const mapped=mapSefaz(result.cStat);
    await db.documentoFiscal.update({where:{id},data:{mensagemErro:mapped.message,...(!mapped.uncertain?{nfceProximaTentativaEm:null,motivoCancelamento:null}:{})}});
  }catch{
    await db.documentoFiscal.update({where:{id},data:{mensagemErro:friendlyLocal("NFCE_CONSULTA_NECESSARIA")}});
  }
  return db.documentoFiscal.findUnique({where:{id}});
}
export async function reconcileNativeIntent(db=prisma){
  if(!pilotEnabled()||!storageConfigured())return false;
  const ids=String(process.env.POINTVET_NFCE_HOMOLOGACAO_EMPRESAS||"").split(",").filter(Boolean);
  if(!ids.length)return false;
  const rows=await db.$queryRaw`SELECT v."id",v."empresaId",v."usuarioId",e."organizacaoId" FROM "vendas" v JOIN "empresas" e ON e."id"=v."empresaId"
    JOIN "configuracoes_fiscais_empresas" f ON f."empresaId"=v."empresaId"
    WHERE v."nfceAutoPendente" AND v."status"='FINALIZADA' AND v."nfceAutoAtivacao"=f."nfceAutoAtivacao"
      AND e."ativo" AND e."estado"='BA' AND e."id"=ANY(string_to_array(${ids.join(",")},','))
      AND f."nfceHabilitada" AND f."ambiente"='HOMOLOGACAO' AND f."emissaoAutomaticaVenda" AND f."tipoDocumentoPadrao"='NFCE'
    ORDER BY v."finalizadaEm",v."id" LIMIT 1`;
  const sale=rows[0];
  if(!sale)return false;
  await enqueueNative({empresaId:sale.empresaId,organizacaoId:sale.organizacaoId,usuarioId:sale.usuarioId,vendaId:sale.id,automatico:true},db);
  return true;
}
export function startFiscalWorker(){
  if(!pilotEnabled())return ()=>{};
  let busy=false;
  const tick=async()=>{if(busy)return;busy=true;try{await reconcileNativeIntent().catch(()=>console.warn("NFC-e: intenção automática requer conferência."));await processOne();}catch{console.warn("NFC-e: fila requer conferência.");}finally{busy=false;}};
  const timer=setInterval(tick,15000);timer.unref();return ()=>clearInterval(timer);
}
