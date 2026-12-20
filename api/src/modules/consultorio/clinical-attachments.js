import prisma from "../../config/prisma.js";
import {presignObject, storageConfigured} from "../../config/storage.js";
import {uploadArquivo, excluirArquivo} from "../seguranca/seguranca.service.js";
import {validateAttachmentContent} from "../banho-tosa/grooming-attachment.js";

const origin="ATENDIMENTO_CLINICO";
const pending="ATENDIMENTO_CLINICO_PENDENTE";
async function attendance(db,{empresaId,organizacaoId,atendimentoId},lock=false){
 if(lock)await db.$queryRaw`SELECT "id" FROM "atendimentos_clinicos" WHERE "id"=${atendimentoId} AND "empresaId"=${empresaId} FOR UPDATE`;
 const a=await db.atendimentoClinico.findFirst({where:{id:atendimentoId,empresaId,empresa:{organizacaoId}},select:{id:true,clienteId:true,petId:true,status:true}});
 if(!a)throw Error("ATENDIMENTO_NAO_ENCONTRADO");return a;
}
function writable(a){if(["FINALIZADO","CANCELADO"].includes(a.status))throw Error("ATENDIMENTO_ENCERRADO");}
function scope(context,a){
 return {empresaId:context.empresaId,organizacaoId:context.organizacaoId,clienteId:a.clienteId,petId:a.petId,tipo:"CLINICO",status:"ATIVO",privado:true,AND:[{metadata:{path:["origem"],equals:origin}},{metadata:{path:["atendimentoId"],equals:a.id}}]};
}
const publicFields={id:true,nomeOriginal:true,mimeType:true,tamanhoBytes:true,createdAt:true};
function publicInfo(a){return {id:a.id,nomeOriginal:a.nomeOriginal,mimeType:a.mimeType,tamanhoBytes:Number(a.tamanhoBytes||0),createdAt:a.createdAt};}
export async function listarAnexosClinicos(context){
 const a=await attendance(prisma,context);
 return (await prisma.arquivoPetRise.findMany({where:scope(context,a),orderBy:[{createdAt:"desc"},{id:"desc"}],select:publicFields})).map(publicInfo);
}
export async function uploadAnexoClinico(context,dados){
 const a=await attendance(prisma,context);writable(a);
 validateAttachmentContent(dados);
 const arquivo=await uploadArquivo({organizacaoId:context.organizacaoId,empresaId:context.empresaId,usuarioId:context.usuarioId,internoClinico:true,data:{tipo:"CLINICO",nomeOriginal:dados.nomeOriginal,mimeType:dados.mimeType,base64:dados.base64,clienteId:a.clienteId,petId:a.petId,metadata:{origem:pending,atendimentoId:a.id}}});
 try{
  return await prisma.$transaction(async tx=>{
   const current=await attendance(tx,context,true);writable(current);
   const updated=await tx.arquivoPetRise.update({where:{id:arquivo.id},data:{metadata:{origem:origin,atendimentoId:a.id}},select:publicFields});
   return publicInfo(updated);
  });
 }catch(error){
  try{await excluirArquivo({organizacaoId:context.organizacaoId,id:arquivo.id,internoClinico:true});}catch{console.error("Falha na compensação de anexo clínico",arquivo.id);}
  throw error;
 }
}
export async function urlAnexoClinico(context,anexoId){
 const a=await attendance(prisma,context);
 const file=await prisma.arquivoPetRise.findFirst({where:{...scope(context,a),id:anexoId},select:{chave:true}});
 if(!file)throw Error("ANEXO_NAO_ENCONTRADO");
 if(!storageConfigured())throw Error("STORAGE_NAO_CONFIGURADO");
 return presignObject({key:file.chave,method:"GET",expiresIn:300});
}
export async function removerAnexoClinico(context,anexoId){
 return prisma.$transaction(async tx=>{
  const a=await attendance(tx,context,true);writable(a);
  const result=await tx.arquivoPetRise.updateMany({where:{...scope(context,a),id:anexoId},data:{status:"EXCLUIDO",excluidoEm:new Date()}});
  if(!result.count)throw Error("ANEXO_NAO_ENCONTRADO");return true;
 });
}
