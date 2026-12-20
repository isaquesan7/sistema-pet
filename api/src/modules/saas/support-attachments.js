import {randomUUID} from "node:crypto";
import {presignObject,storageConfigured} from "../../config/storage.js";
import {validateAttachmentContent,MAX_ATTACHMENT_BYTES} from "../banho-tosa/grooming-attachment.js";

export const MAX_SUPPORT_FILES=5;
export const MAX_SUPPORT_TOTAL_BYTES=15*1024*1024;
const EXTENSIONS={"image/jpeg":/\.jpe?g$/i,"image/png":/\.png$/i,"image/webp":/\.webp$/i,"application/pdf":/\.pdf$/i};

// The browser's MIME label is not trusted: validate canonical base64 and signature
// before making any database or object-storage writes.
export function parseSupportAttachments(value){
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.length>MAX_SUPPORT_FILES)throw Error("SUPPORT_ATTACHMENT_COUNT");
 let total=0;
 return value.map(file=>{
  if(!file||typeof file!=="object"||Array.isArray(file)||Object.keys(file).some(k=>!["nomeOriginal","mimeType","base64"].includes(k)))throw Error("SUPPORT_ATTACHMENT_INVALID");
  const {nomeOriginal,mimeType,base64}=file;
  if(typeof nomeOriginal!=="string"||!nomeOriginal.trim()||nomeOriginal.length>180||
     /[\u0000-\u001f\u007f/\\\u202a-\u202e\u2066-\u2069]/u.test(nomeOriginal)||
     typeof mimeType!=="string"||!Object.hasOwn(EXTENSIONS,mimeType)||!EXTENSIONS[mimeType].test(nomeOriginal))throw Error("SUPPORT_ATTACHMENT_INVALID");
  const size=validateAttachmentContent({base64,mimeType});
  total+=size;if(total>MAX_SUPPORT_TOTAL_BYTES)throw Error("SUPPORT_ATTACHMENT_TOTAL");
  const id=randomUUID();
  // No user-controlled filename or guessable ticket identifiers in storage paths.
  return {id,key:"support/private/"+id,nomeOriginal,mimeType,size,body:Buffer.from(base64,"base64")};
 });
}
async function objectRequest(file,method,body){
 if(!storageConfigured())throw Error("SUPPORT_STORAGE_UNAVAILABLE");
 try{
  const url=presignObject({key:file.key,method,expiresIn:60});
  const res=await fetch(url,{method,redirect:"error",signal:AbortSignal.timeout(20000),
   ...(body?{body,headers:{"Content-Type":"application/octet-stream"}}:{})});
  if(!res.ok&&!(method==="DELETE"&&res.status===404))throw Error("storage failure");
  return res;
 }catch{throw Error("SUPPORT_STORAGE_FAILED");}
}
async function removeObjects(files){
 const results=await Promise.allSettled(files.map(file=>objectRequest(file,"DELETE")));
 if(results.some(r=>r.status==="rejected"))console.error("PointVet support: private object compensation pending");
}

// Upload the objects first. The caller inserts the message and all references
// in one DB transaction. No partial message is created on storage failure.
export async function uploadSupportObjects(files){
 if(!files.length)return;
 if(!storageConfigured())throw Error("SUPPORT_STORAGE_UNAVAILABLE");
 const results=await Promise.allSettled(files.map(file=>objectRequest(file,"PUT",file.body)));
 if(results.some(r=>r.status==="rejected")){
  await removeObjects(files);
  throw Error("SUPPORT_STORAGE_FAILED");
 }
}
export async function insertSupportAttachments(tx,messageId,files){
 for(const f of files)await tx.$executeRaw`INSERT INTO platform_support_attachments(id,message_id,storage_key,original_name,mime_type,size_bytes)
  VALUES(${f.id}::uuid,${messageId}::uuid,${f.key},${f.nomeOriginal},${f.mimeType},${f.size})`;
}

// On a database error, never delete a file whose transaction may actually
// have committed. If the DB cannot confirm absence, leave the private object
// in storage for investigation rather than destroy a valid attachment.
export async function compensateSupportObjects(db,files){
 if(!files.length)return;
 try{
  const unlinked=[];
  for(const f of files){
   const rows=await db.$queryRaw`SELECT id FROM platform_support_attachments WHERE id=${f.id}::uuid`;
   if(!rows.length)unlinked.push(f);
  }
  await removeObjects(unlinked);
 }catch{console.error("PointVet support: could not verify unlinked private objects");}
}

export async function readSupportObject({key,size}){
 const res=await objectRequest({key},"GET");
 const expected=Number(size);
 if(!Number.isInteger(expected)||expected<1||expected>MAX_ATTACHMENT_BYTES||!res.body)throw Error("SUPPORT_STORAGE_FAILED");
 const reader=res.body.getReader(),chunks=[];let sum=0;
 try{
  while(true){
   const {value,done}=await reader.read();if(done)break;
   sum+=value.length;if(sum>expected)throw Error("SUPPORT_STORAGE_FAILED");chunks.push(value);
  }
  if(sum!==expected)throw Error("SUPPORT_STORAGE_FAILED");
  return Buffer.concat(chunks,sum);
 }catch{try{await reader.cancel();}catch{}throw Error("SUPPORT_STORAGE_FAILED");}
 finally{reader.releaseLock();}
}
export function supportAttachmentError(error){
 return {
  SUPPORT_ATTACHMENT_COUNT:[400,"Selecione até 5 anexos por mensagem."],
  SUPPORT_ATTACHMENT_INVALID:[400,"Arquivo inválido. Use JPG, PNG, WEBP ou PDF."],
  SUPPORT_ATTACHMENT_TOTAL:[400,"Os anexos juntos não podem ultrapassar 15 MB."],
  ARQUIVO_BASE64_INVALIDO:[400,"Conteúdo do arquivo inválido."],
  ARQUIVO_MUITO_GRANDE:[400,"Cada anexo pode ter até 10 MB."],
  TIPO_ARQUIVO_NAO_PERMITIDO:[400,"O conteúdo não corresponde ao tipo de arquivo permitido."],
  SUPPORT_STORAGE_UNAVAILABLE:[503,"Armazenamento de anexos indisponível no momento."],
  SUPPORT_STORAGE_FAILED:[502,"Não foi possível acessar o armazenamento de anexos. Tente novamente."],
 }[error?.message];
}
