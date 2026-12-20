/**
 * PointVet 18.4 support: tenant membership comes from selected and authenticated company.
 * No ticket lookup occurs without organization_id scope unless caller is superadmin.
 */
import prisma from "../../config/prisma.js";
import {parseSupportAttachments,uploadSupportObjects,insertSupportAttachments,compensateSupportObjects,readSupportObject,supportAttachmentError} from "./support-attachments.js";
const attachmentFailure=(error,res,next)=>{
 const mapped=supportAttachmentError(error);
 if(mapped)return res.status(mapped[0]).json({success:false,message:mapped[1]});
 return next(error);
};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validBody=x=>typeof x==="string"&&x.trim().length>=1&&x.trim().length<=4000;
const validSubject=x=>typeof x==="string"&&x.trim().length>=4&&x.trim().length<=160;
const statuses=new Set(["ABERTO","EM_ANALISE","AGUARDANDO_CLIENTE","RESOLVIDO"]);
const cats=new Set(["GERAL","ACESSO","FINANCEIRO","ERRO","SUGESTAO"]);
const rows=async (scope)=>scope
 ? prisma.$queryRaw`SELECT t.id::text,t.subject,t.category,t.status,t.created_at AS "createdAt",t.updated_at AS "updatedAt",o.nome AS "organizationName" FROM platform_support_tickets t JOIN organizacoes o ON o.id=t.organization_id WHERE t.organization_id=${scope} ORDER BY t.updated_at DESC LIMIT 100`
 : prisma.$queryRaw`SELECT t.id::text,t.subject,t.category,t.status,t.created_at AS "createdAt",t.updated_at AS "updatedAt",o.nome AS "organizationName" FROM platform_support_tickets t JOIN organizacoes o ON o.id=t.organization_id ORDER BY t.updated_at DESC LIMIT 100`;
export async function listSupport(req,res,next){
 try{res.set("Cache-Control","no-store");res.json({success:true,dados:await rows(req.organizacao?.id||null)});}catch(e){next(e);}
}
export async function openSupport(req,res,next){
 const {subject,category="GERAL",body}=req.body||{};
 if(!validSubject(subject)||!validBody(body)||!cats.has(category))return res.status(400).json({success:false,message:"Assunto, categoria ou mensagem inválidos"});
 let files=[];
 try{
  files=parseSupportAttachments(req.body.attachments);
  await uploadSupportObjects(files);
 }catch(e){return attachmentFailure(e,res,next);}
 try{
  const id=await prisma.$transaction(async tx=>{
   const created=await tx.$queryRaw`INSERT INTO platform_support_tickets(organization_id,subject,category,opened_by)
    VALUES(${req.organizacao.id},${subject.trim()},${category},${req.usuario.id}) RETURNING id::text`;
   const message=await tx.$queryRaw`INSERT INTO platform_support_messages(ticket_id,author_id,body,has_attachments) VALUES(${created[0].id}::uuid,${req.usuario.id},${body.trim()},${files.length>0}) RETURNING id::text`;
   await insertSupportAttachments(tx,message[0].id,files);
   return created[0].id;
  });
  return res.status(201).json({success:true,id});
 }catch(e){await compensateSupportObjects(prisma,files);return attachmentFailure(e,res,next);}
}
export async function supportThread(req,res,next){
 if(!uuid.test(req.params.id))return res.status(400).json({success:false,message:"ID inválido"});
 try{
  const id=req.params.id;
  const found=req.organizacao
   ? await prisma.$queryRaw`SELECT id::text,subject,status FROM platform_support_tickets WHERE id=${id}::uuid AND organization_id=${req.organizacao.id}`
   : await prisma.$queryRaw`SELECT id::text,subject,status FROM platform_support_tickets WHERE id=${id}::uuid`;
  if(!found.length)return res.status(404).json({success:false,message:"Chamado não encontrado"});
  const messages=await prisma.$queryRaw`SELECT m.id::text,m.body,m.is_staff AS "isStaff",m.created_at AS "createdAt",u.nome AS "authorName",
    COALESCE((SELECT jsonb_agg(jsonb_build_object('id',a.id::text,'nomeOriginal',a.original_name,'mimeType',a.mime_type,'tamanhoBytes',a.size_bytes) ORDER BY a.created_at,a.id)
     FROM platform_support_attachments a WHERE a.message_id=m.id),'[]'::jsonb) AS attachments
   FROM (SELECT * FROM platform_support_messages WHERE ticket_id=${id}::uuid ORDER BY created_at DESC,id DESC LIMIT 300) m
   JOIN usuarios u ON u.id=m.author_id ORDER BY m.created_at ASC,m.id ASC`;
  res.set("Cache-Control","no-store");return res.json({success:true,dados:{...found[0],messages}});
 }catch(e){next(e);}
}
export async function replySupport(req,res,next){
 const body=req.body?.body??"";
 if(!uuid.test(req.params.id)||typeof body!=="string"||body.trim().length>4000)return res.status(400).json({success:false,message:"Dados inválidos"});
 const id=req.params.id,staff=!req.organizacao;
 let files=[];
 try{
  files=parseSupportAttachments(req.body?.attachments);
  if(!body.trim()&&!files.length)return res.status(400).json({success:false,message:"Escreva uma resposta ou selecione um anexo."});
  // Check tenant access before contacting the storage provider.
  const found=staff
   ? await prisma.$queryRaw`SELECT id FROM platform_support_tickets WHERE id=${id}::uuid`
   : await prisma.$queryRaw`SELECT id FROM platform_support_tickets WHERE id=${id}::uuid AND organization_id=${req.organizacao.id}`;
  if(!found.length)return res.status(404).json({success:false,message:"Chamado não encontrado"});
  await uploadSupportObjects(files);
 }catch(e){return attachmentFailure(e,res,next);}
 try{
  const updated=await prisma.$transaction(async tx=>{
   const ticket=staff
    ? await tx.$queryRaw`SELECT id FROM platform_support_tickets WHERE id=${id}::uuid FOR UPDATE`
    : await tx.$queryRaw`SELECT id FROM platform_support_tickets WHERE id=${id}::uuid AND organization_id=${req.organizacao.id} FOR UPDATE`;
   if(!ticket.length)return false;
   const message=await tx.$queryRaw`INSERT INTO platform_support_messages(ticket_id,author_id,is_staff,body,has_attachments) VALUES(${id}::uuid,${req.usuario.id},${staff},${body.trim()},${files.length>0}) RETURNING id::text`;
   await insertSupportAttachments(tx,message[0].id,files);
   await tx.$executeRaw`UPDATE platform_support_tickets SET updated_at=now(),status=${staff?"AGUARDANDO_CLIENTE":"EM_ANALISE"} WHERE id=${id}::uuid`;
   return true;
  });
  if(!updated){await compensateSupportObjects(prisma,files);return res.status(404).json({success:false,message:"Chamado não encontrado"});}
  return res.json({success:true});
 }catch(e){await compensateSupportObjects(prisma,files);return attachmentFailure(e,res,next);}
}

export async function downloadSupportAttachment(req,res,next){
 const {id,anexoId}=req.params;
 if(!uuid.test(id)||!uuid.test(anexoId))return res.status(400).json({success:false,message:"ID inválido"});
 try{
  const rows=req.organizacao
   ? await prisma.$queryRaw`SELECT a.storage_key AS key,a.size_bytes AS size,a.original_name AS name FROM platform_support_attachments a
      JOIN platform_support_messages m ON m.id=a.message_id JOIN platform_support_tickets t ON t.id=m.ticket_id
      WHERE a.id=${anexoId}::uuid AND t.id=${id}::uuid AND t.organization_id=${req.organizacao.id}`
   : await prisma.$queryRaw`SELECT a.storage_key AS key,a.size_bytes AS size,a.original_name AS name FROM platform_support_attachments a
      JOIN platform_support_messages m ON m.id=a.message_id JOIN platform_support_tickets t ON t.id=m.ticket_id
      WHERE a.id=${anexoId}::uuid AND t.id=${id}::uuid`;
  if(!rows.length)return res.status(404).json({success:false,message:"Anexo não encontrado"});
  const file=rows[0],bytes=await readSupportObject(file);
  const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
  const encoded=encodeURIComponent(file.name).replace(/['()*]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase());
  return res.set({"Cache-Control":"private, no-store","Content-Type":"application/octet-stream","X-Content-Type-Options":"nosniff",
   "Content-Disposition":`attachment; filename="${safeName}"; filename*=UTF-8''${encoded}`}).send(bytes);
 }catch(e){return attachmentFailure(e,res,next);}
}
export async function changeSupportStatus(req,res,next){
 if(!uuid.test(req.params.id)||!statuses.has(req.body?.status))return res.status(400).json({success:false,message:"Status inválido"});
 try{
  const result=await prisma.$queryRaw`UPDATE platform_support_tickets SET status=${req.body.status},updated_at=now()
   WHERE id=${req.params.id}::uuid RETURNING id::text`;
  return result.length?res.json({success:true}):res.status(404).json({success:false,message:"Chamado não encontrado"});
 }catch(e){next(e);}
}
