import {randomUUID} from "node:crypto";
import {Router} from "express";
import {z} from "zod";
import prisma from "../../../config/prisma.js";
import {storageConfigured} from "../../../config/storage.js";
import {exigirPermissao} from "../../../middlewares/auth.middleware.js";
import {saveCredential,publicCredentialSelect,encryptionReady} from "./certificate.service.js";
import {downloadNative,consultarNative,requestContingency} from "./fiscal.service.js";
import {assertPilot,assertPreparation,preparationAvailable,pilotAvailable,checkSefazStatus} from "./fiscal-client.js";
import {friendlyLocal} from "./sefaz-error-mapper.js";
import {assertIssuerReady} from "./nfce-payload.js";
import rateLimit from "express-rate-limit";
const router=Router();
const ctx=req=>({empresaId:req.empresa.id,organizacaoId:req.organizacao.id,usuarioId:req.usuario.id,ambiente:"HOMOLOGACAO"});
const wrapper=fn=>async(req,res)=>{try{await fn(req,res)}catch(e){const code=/^NFCE_[A-Z_]+$/.test(e.message)?e.message:"NFCE_OPERACAO_INVALIDA";res.status(409).json({success:false,code,message:friendlyLocal(code)});}};
const credentialSchema=z.object({uf:z.literal("BA"),pfxBase64:z.string().min(8).max(2800000).regex(/^[A-Za-z0-9+/]+={0,2}$/),senha:z.string().max(256),idCsc:z.string().regex(/^\d{1,6}$/),tokenCsc:z.string().min(1).max(100)});
const seriesSchema=z.object({caixaId:z.string().min(1).max(100),serieNfce:z.number().int().min(0).max(889),ultimoNumeroNfce:z.number().int().min(0).max(999999999).default(0)});
const configSchema=z.object({habilitada:z.boolean(),meiSobDemanda:z.boolean(),emissaoAutomaticaVenda:z.boolean()});
function parse(schema,req,res){const parsed=schema.safeParse(req.body);if(!parsed.success){res.status(400).json({success:false,message:"Dados fiscais inválidos."});return null;}return parsed.data}
async function company(c,db=prisma){const e=await db.empresa.findFirst({where:{id:c.empresaId,organizacaoId:c.organizacaoId,ativo:true},include:{configuracaoFiscal:true}});if(!e)throw Error("NFCE_CONTEXTO_INVALIDO");return e;}
router.get("/configuracao",exigirPermissao("fiscal.gerenciar"),wrapper(async(req,res)=>{
 const c=ctx(req),e=await company(c),cfg=e.configuracaoFiscal;
 const [credential,series,caixas]=await Promise.all([
 prisma.credencialNfce.findFirst({where:{empresaId:c.empresaId,organizacaoId:c.organizacaoId,ambiente:c.ambiente},select:publicCredentialSelect}),
 prisma.serieNfceCaixa.findMany({where:{empresaId:c.empresaId,organizacaoId:c.organizacaoId,ambiente:c.ambiente},orderBy:{serieNfce:"asc"}}),
 prisma.caixa.findMany({where:{empresaId:c.empresaId,ativo:true},select:{id:true,nome:true}})
 ]);
 let emitenteCompleto=false;try{assertIssuerReady(e,cfg);emitenteCompleto=true;}catch{}
 const sc={...c,uf:e.estado};
 res.json({success:true,disponivel:preparationAvailable(sc),emissaoDisponivel:pilotAvailable(sc),emitenteCompleto,armazenamentoConfigurado:storageConfigured(),criptografiaConfigurada:encryptionReady(),habilitada:cfg?.nfceHabilitada||false,crt:cfg?.crt||null,ambiente:cfg?.ambiente||null,meiSobDemanda:cfg?.nfceMeiSobDemanda??true,emissaoAutomaticaVenda:cfg?.emissaoAutomaticaVenda||false,credencial:credential,series,caixas});
}));
router.put("/credencial",exigirPermissao("fiscal.gerenciar"),wrapper(async(req,res)=>{
 const dados=parse(credentialSchema,req,res);if(!dados)return;const c=ctx(req);
 const credencial=await prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT "id" FROM "empresas" WHERE "id"=${c.empresaId} AND "organizacaoId"=${c.organizacaoId} FOR UPDATE`;
  const e=await company(c,tx);assertPreparation({...c,uf:e.estado});
  if(e.configuracaoFiscal?.nfceHabilitada)throw Error("NFCE_DESABILITE_ANTES_DE_CONFIGURAR");
  const result=await saveCredential(tx,c,dados);
  await tx.auditoria.create({data:{organizacaoId:c.organizacaoId,empresaId:c.empresaId,usuarioId:c.usuarioId,acao:"CONFIGURAR",entidade:"CREDENCIAL_NFCE",entidadeId:result.id,dadosNovos:{ambiente:c.ambiente,certificadoValidoAte:result.certificadoValidoAte.toISOString()}}});
  return result;
 },{timeout:60000});
 res.json({success:true,credencial});
}));
router.post("/series",exigirPermissao("fiscal.gerenciar"),wrapper(async(req,res)=>{
 const dados=parse(seriesSchema,req,res);if(!dados)return;const c=ctx(req);
 const serie=await prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT "id" FROM "empresas" WHERE "id"=${c.empresaId} AND "organizacaoId"=${c.organizacaoId} FOR UPDATE`;
  const e=await company(c,tx);assertPreparation({...c,uf:e.estado});
  if(e.configuracaoFiscal?.nfceHabilitada)throw Error("NFCE_DESABILITE_ANTES_DE_CONFIGURAR");
  const caixa=await tx.caixa.findFirst({where:{id:dados.caixaId,empresaId:c.empresaId,ativo:true}});
  if(!caixa)throw Error("NFCE_CAIXA_INDEFINIDO");
  const result=await tx.serieNfceCaixa.create({data:{organizacaoId:c.organizacaoId,empresaId:c.empresaId,ambiente:c.ambiente,...dados}});
  await tx.auditoria.create({data:{organizacaoId:c.organizacaoId,empresaId:c.empresaId,usuarioId:c.usuarioId,acao:"CONFIGURAR",entidade:"SERIE_NFCE",entidadeId:result.id,dadosNovos:{caixaId:dados.caixaId,serieNfce:dados.serieNfce,ultimoNumeroNfce:dados.ultimoNumeroNfce,ambiente:c.ambiente}}});
  return result;
 });
 res.status(201).json({success:true,serie});
}));
router.put("/configuracao",exigirPermissao("fiscal.gerenciar"),wrapper(async(req,res)=>{
 const dados=parse(configSchema,req,res);if(!dados)return;const c=ctx(req);
 const updated=await prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT "id" FROM "empresas" WHERE "id"=${c.empresaId} AND "organizacaoId"=${c.organizacaoId} FOR UPDATE`;
  const e=await company(c,tx),cfg=e.configuracaoFiscal;
  if(!cfg||cfg.ambiente!=="HOMOLOGACAO"||![1,4].includes(cfg.crt))throw Error("NFCE_EMITENTE_INCOMPLETO");
  if(dados.habilitada){
   if(dados.emissaoAutomaticaVenda&&cfg.crt===4&&dados.meiSobDemanda)throw Error("NFCE_PREF_INVALIDA");
   assertPilot({...c,uf:e.estado});
   assertIssuerReady(e,cfg);
   if(!encryptionReady())throw Error("NFCE_CHAVE_INDISPONIVEL");
   if(!storageConfigured())throw Error("NFCE_STORAGE_INDISPONIVEL");
   const cred=await tx.credencialNfce.findFirst({where:{empresaId:c.empresaId,organizacaoId:c.organizacaoId,ambiente:c.ambiente,certificadoValidoAte:{gt:new Date()}},select:{id:true}});
   const series=await tx.serieNfceCaixa.count({where:{empresaId:c.empresaId,organizacaoId:c.organizacaoId,ambiente:c.ambiente,ativo:true,ultimoNumeroNfce:{lt:999999999},caixa:{ativo:true}}});
   if(!cred||!series)throw Error("NFCE_CREDENCIAL_AUSENTE_OU_VENCIDA");
  }
  const result=await tx.configuracaoFiscalEmpresa.update({where:{empresaId:c.empresaId},data:{nfceHabilitada:dados.habilitada,nfceAutoAtivacao:dados.habilitada&&dados.emissaoAutomaticaVenda&&!(cfg.crt===4&&dados.meiSobDemanda)?(cfg.nfceHabilitada&&cfg.emissaoAutomaticaVenda&&!(cfg.crt===4&&cfg.nfceMeiSobDemanda)&&cfg.nfceAutoAtivacao||randomUUID()):null,nfceMeiSobDemanda:dados.meiSobDemanda,emissaoAutomaticaVenda:dados.habilitada&&dados.emissaoAutomaticaVenda,...(dados.habilitada?{tipoDocumentoPadrao:"NFCE"}:{tipoDocumentoPadrao:null})}});
  // Old intents remain auditable; a new activation never replays a previous activation.
  await tx.auditoria.create({data:{organizacaoId:c.organizacaoId,empresaId:c.empresaId,usuarioId:c.usuarioId,acao:"CONFIGURAR",entidade:"CONFIGURACAO_NFCE",entidadeId:result.id,dadosNovos:{habilitada:result.nfceHabilitada,meiSobDemanda:result.nfceMeiSobDemanda,emissaoAutomaticaVenda:result.emissaoAutomaticaVenda,ambiente:c.ambiente}}});
  return {habilitada:result.nfceHabilitada,meiSobDemanda:result.nfceMeiSobDemanda,emissaoAutomaticaVenda:result.emissaoAutomaticaVenda};
 });
 res.json({success:true,configuracao:updated});
}));
router.post("/status-sefaz",exigirPermissao("fiscal.gerenciar"),
 rateLimit({windowMs:60_000,limit:3,keyGenerator:req=>req.organizacao.id+":"+req.empresa.id,standardHeaders:"draft-7",legacyHeaders:false,message:{success:false,message:"Aguarde um minuto antes de consultar novamente."}}),
 wrapper(async(req,res)=>{
  const c=ctx(req),e=await company(c);
  // Intentionally works before nfceHabilitada; no sale, no number or mutation.
  const result=await checkSefazStatus(prisma,{...c,uf:e.estado,cnpj:e.cnpj.replace(/\D/g,"")});
  res.set("Cache-Control","private, no-store").json({success:true,status:result});
 }));
router.post("/documentos/:id/consultar",exigirPermissao("fiscal.emitir"),wrapper(async(req,res)=>res.json({success:true,consulta:await consultarNative(ctx(req),req.params.id)})));
router.post("/documentos/:id/contingencia",exigirPermissao("fiscal.emitir"),wrapper(async(req,res)=>{
 const dados=parse(z.object({motivo:z.string().trim().min(15).max(255)}),req,res);if(!dados)return;
 res.json({success:true,documento:await requestContingency(ctx(req),req.params.id,dados.motivo)});
}));
router.get("/documentos/:id/:format",exigirPermissao("fiscal.visualizar"),wrapper(async(req,res)=>{
 if(!["xml","pdf","pdf-contingencia"].includes(req.params.format))return res.status(404).json({success:false});
 const data=await downloadNative(ctx(req),req.params.id,req.params.format);
 res.set("Cache-Control","private, no-store");res.type(req.params.format==="xml"?"application/xml":"application/pdf");
 res.attachment(req.params.format==="pdf-contingencia"?"nfce-contingencia-homologacao.pdf":"nfce-homologacao."+req.params.format);res.send(data);
}));
export default router;
