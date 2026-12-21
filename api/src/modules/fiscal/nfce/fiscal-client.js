import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadCredential } from "./certificate.service.js";
export const NATIVE_PROVIDER="POINTVET-NFCE";
export function pilotEnabled(env=process.env){return env.POINTVET_NFCE_HOMOLOGACAO_ENABLED==="1";}
function allowedScope(ctx,env){return ctx.ambiente==="HOMOLOGACAO"&&ctx.uf==="BA"&&Boolean(ctx.empresaId)&&String(env.POINTVET_NFCE_HOMOLOGACAO_EMPRESAS||"").split(",").includes(ctx.empresaId);}
export function pilotAvailable(ctx,env=process.env){return pilotEnabled(env)&&allowedScope(ctx,env);}
export function preparationAvailable(ctx,env=process.env){return (pilotEnabled(env)||env.POINTVET_NFCE_HOMOLOGACAO_PREPARACAO_ENABLED==="1")&&allowedScope(ctx,env);}
export function assertPilot(ctx,env=process.env){
  if(!pilotAvailable(ctx,env))throw new Error("NFCE_DESABILITADA");
}
export function assertPreparation(ctx,env=process.env){
  if(!preparationAvailable(ctx,env))throw new Error("NFCE_DESABILITADA");
}
export function contingencyEnabled(env=process.env){return pilotEnabled(env)&&env.POINTVET_NFCE_CONTINGENCIA_HOMOLOGACAO_ENABLED==="1";}
const childPath=fileURLToPath(new URL("./sdk-process.js",import.meta.url));
// No global SDK instance, logs, inherited database/storage credentials or secret command line arguments.
export async function runSdk(input,timeout=55000){
  const scope=createHash("sha256").update(JSON.stringify([input.ctx.organizacaoId,input.ctx.empresaId,input.ctx.ambiente])).digest("hex").slice(0,20);
  const tempDir=await mkdtemp(join(tmpdir(),"pointvet-nfce-"+scope+"-"));
  try {return await new Promise((resolve,reject)=>{
    const child=fork(childPath,[],{execArgv:[],stdio:["ignore","ignore","ignore","ipc"],env:{PATH:process.env.PATH,LANG:"C",NODE_ENV:"production",TZ:"America/Bahia"},serialization:"advanced"});
    let done=false;
    const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);child.kill();error?reject(error):resolve(value)};
    const timer=setTimeout(()=>finish(new Error("NFCE_CONSULTA_NECESSARIA")),timeout);
    child.once("error",()=>finish(new Error("NFCE_SDK_INDISPONIVEL")));
    child.once("exit",()=>finish(new Error("NFCE_CONSULTA_NECESSARIA")));
    child.once("message",result=>result?.ok?finish(null,result.data):finish(new Error(result?.code||"NFCE_CONSULTA_NECESSARIA")));
    child.send({...input,tempDir},err=>{if(err)finish(new Error("NFCE_SDK_INDISPONIVEL"))});
  });} finally {await rm(tempDir,{recursive:true,force:true});}
}
export async function createFiscalClient(db,ctx,{env=process.env,execute=runSdk}={}){
  assertPilot(ctx,env);
  const credential=await loadCredential(db,ctx,env);
  if(credential.uf!==ctx.uf)throw new Error("NFCE_CONTEXTO_INVALIDO");
  const run=(operation,params)=>execute({operation,credential,ctx:{uf:ctx.uf,ambiente:ctx.ambiente,cnpj:ctx.cnpj,organizacaoId:ctx.organizacaoId,empresaId:ctx.empresaId},params});
  return {prepare:payload=>run("prepare",{payload}),authorize:xml=>run("authorize",{xml}),consult:key=>run("consult",{key}),cancel:event=>run("cancel",{event}),danfe:xml=>run("danfe",{xml})};
}

// Separate capability: cannot prepare XML, authorize, consult a note or cancel.
export async function checkSefazStatus(db,ctx,{env=process.env,execute=runSdk,load=loadCredential}={}){
  assertPreparation(ctx,env);
  const credential=await load(db,ctx,env);
  if(credential.uf!==ctx.uf)throw Error("NFCE_CONTEXTO_INVALIDO");
  const result=await execute({operation:"status",credential,ctx:{uf:ctx.uf,ambiente:ctx.ambiente,cnpj:ctx.cnpj,organizacaoId:ctx.organizacaoId,empresaId:ctx.empresaId},params:{}});
  if(result.ambiente!=="HOMOLOGACAO"||result.uf!=="BA"||!Number.isInteger(result.cStat))throw Error("NFCE_STATUS_INVALIDO");
  return {ambiente:result.ambiente,uf:result.uf,cStat:result.cStat,disponivel:result.cStat===107,
    mensagem:result.cStat===107?"Serviço de homologação em operação.":result.cStat===108?"Serviço temporariamente paralisado.":result.cStat===109?"Serviço paralisado sem previsão.":"Resposta recebida; confira o código SEFAZ.",
    consultadoEm:new Date().toISOString()};
}
