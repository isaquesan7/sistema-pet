import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import jwt from "jsonwebtoken";
import app from "../src/app.js";
import prisma from "../src/config/prisma.js";
import {parseSupportAttachments} from "../src/modules/saas/support-attachments.js";

const expectedDb="postgresql://pointvet_ci:pointvet_ci_only@localhost:5432/pointvet_unified_ci";
const file=(name="print.png",mimeType="image/png",body=Buffer.from("89504e470d0a1a0a11223344","hex"))=>({nomeOriginal:name,mimeType,base64:body.toString("base64")});
const png=file(),pdf=file("documento.pdf","application/pdf",Buffer.from("%PDF-1.4 synthetic"));
test("support attachment validation: canonical base64, exact MIME, name, 10MB individual and 15MB aggregate, max five",()=>{
 assert.equal(parseSupportAttachments([png,pdf]).length,2);
 assert.throws(()=>parseSupportAttachments(null),/SUPPORT_ATTACHMENT_COUNT/);
 assert.throws(()=>parseSupportAttachments(Array(6).fill(png)),/SUPPORT_ATTACHMENT_COUNT/);
 assert.throws(()=>parseSupportAttachments([{...png,base64:"!!=="}]),/ARQUIVO_BASE64_INVALIDO/);
 assert.throws(()=>parseSupportAttachments([{...png,nomeOriginal:"../print.png"}]),/SUPPORT_ATTACHMENT_INVALID/);
 assert.throws(()=>parseSupportAttachments([{...png,nomeOriginal:"print.exe"}]),/SUPPORT_ATTACHMENT_INVALID/);
 assert.throws(()=>parseSupportAttachments([file("print.png","image/png",Buffer.from("<html>fake</html>"))]),/TIPO_ARQUIVO_NAO_PERMITIDO/);
 const large=Buffer.alloc(8*1024*1024);Buffer.from("89504e470d0a1a0a","hex").copy(large);
 assert.throws(()=>parseSupportAttachments([file("big.png","image/png",large),file("big2.png","image/png",large)]),/SUPPORT_ATTACHMENT_TOTAL/);
 const over=Buffer.alloc(10*1024*1024+1);Buffer.from("89504e470d0a1a0a","hex").copy(over);
 assert.throws(()=>parseSupportAttachments([file("over.png","image/png",over)]),/ARQUIVO_MUITO_GRANDE/);
});
test("support attachments: HTTP opening and replies, atomic storage failures, role and tenant download isolation, legacy messages",async t=>{
 assert.equal(process.env.GITHUB_ACTIONS,"true");assert.equal(process.env.NODE_ENV,"test");assert.equal(process.env.DATABASE_URL,expectedDb);
 const actual=await prisma.$queryRaw`SELECT current_database() AS db,current_user AS actor`;
 assert.deepEqual(actual[0],{db:"pointvet_unified_ci",actor:"pointvet_ci"});
 const suffix=randomUUID().slice(0,8),a="support-a-"+suffix,b="support-b-"+suffix,ca="support-ca-"+suffix,cb="support-cb-"+suffix;
 const user="support-ua-"+suffix,other="support-ub-"+suffix,staff="support-staff-"+suffix,member="support-member-"+suffix;
 process.env.JWT_ACCESS_SECRET="support-ci-synthetic-only-never-production";
 const storageVars={STORAGE_ENDPOINT:"https://support-storage.example.test",STORAGE_BUCKET:"synthetic",STORAGE_ACCESS_KEY_ID:"test",STORAGE_SECRET_ACCESS_KEY:"test",STORAGE_URL_STYLE:"path"};
 Object.assign(process.env,storageVars);
 const originalFetch=globalThis.fetch,objects=new Map();let failure=false,puts=0,gets=0;
 globalThis.fetch=async (target,opts={})=>{
  const url=new URL(target);if(url.hostname!=="support-storage.example.test")return originalFetch(target,opts);
  assert.ok(url.pathname.startsWith("/synthetic/support/private/"));
  assert.ok(url.searchParams.has("X-Amz-Signature"));
  const key=url.pathname;
  if(opts.method==="PUT"){puts++;assert.equal(opts.headers["Content-Type"],"application/octet-stream");if(failure&&Buffer.from(opts.body).subarray(0,5).toString()==="%PDF-")return new Response(null,{status:500});objects.set(key,Buffer.from(opts.body));return new Response(null,{status:200});}
  if(opts.method==="DELETE"){objects.delete(key);return new Response(null,{status:204});}
  if(opts.method==="GET"){gets++;return objects.has(key)?new Response(objects.get(key),{status:200}):new Response(null,{status:404});}
  throw Error("Unexpected storage method");
 };
 t.after(()=>{globalThis.fetch=originalFetch;});
 await prisma.organizacao.createMany({data:[{id:a,slug:a,nome:"Support CI A"},{id:b,slug:b,nome:"Support CI B"}]});
 await prisma.empresa.createMany({data:[{id:ca,organizacaoId:a,nomeFantasia:"A",razaoSocial:"Support A",tipo:"LOJA_CONSULTORIO",cnpj:"82"+String(Date.now()).slice(-12)},{id:cb,organizacaoId:b,nomeFantasia:"B",razaoSocial:"Support B",tipo:"LOJA_CONSULTORIO",cnpj:"83"+String(Date.now()).slice(-12)}]});
 await prisma.usuario.createMany({data:[user,other,staff,member].map(id=>({id,nome:id,email:id+"@ci.invalid",senhaHash:"synthetic",superAdmin:id===staff}))});
 await prisma.usuarioOrganizacao.createMany({data:[{usuarioId:user,organizacaoId:a,papel:"ADMINISTRADOR"},{usuarioId:other,organizacaoId:b,papel:"ADMINISTRADOR"},{usuarioId:member,organizacaoId:a,papel:"MEMBRO"}]});
 await prisma.usuarioEmpresa.createMany({data:[{usuarioId:user,empresaId:ca},{usuarioId:other,empresaId:cb},{usuarioId:member,empresaId:ca}]});
 const server=await new Promise((resolve,reject)=>{const s=app.listen(0,"127.0.0.1",()=>resolve(s));s.once("error",reject);});
 t.after(()=>new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve())));
 const root="http://127.0.0.1:"+server.address().port+"/api/saas";
 const token=id=>jwt.sign({sub:id},process.env.JWT_ACCESS_SECRET,{expiresIn:"10m"});
 async function request(method,path,expected,body,who=user,company=ca){
  const res=await originalFetch(root+path,{method,signal:AbortSignal.timeout(30000),headers:{
    ...(who?{authorization:"Bearer "+token(who)}:{}),...(company?{"x-empresa-id":company}:{}),
    ...(body!==undefined?{"content-type":"application/json"}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
  assert.equal(res.status,expected,method+" "+path+" "+(res.status!==expected?await res.text():""));
  return res;
 }
 const count=async()=>Number((await prisma.$queryRaw`SELECT COUNT(*) AS count FROM platform_support_tickets WHERE organization_id=${a}`)[0].count);
 const base="/suporte",platform="/plataforma/suporte";
 const opened=await (await request("POST",base,201,{subject:"Chamado antigo CI",body:"Sem anexos",category:"GERAL"})).json();
 const oldThread=await (await request("GET",base+"/"+opened.id,200)).json();assert.deepEqual(oldThread.dados.messages[0].attachments,[]);
 const before=await count();
 failure=true;
 await request("POST",base,502,{subject:"Falha storage CI",body:"Não criar",category:"ERRO",attachments:[png,pdf]});
 assert.equal(await count(),before);assert.equal(objects.size,0);
 failure=false;
 const data=await (await request("POST",base,201,{subject:"Chamado com anexo CI",body:"Print da tela",category:"ERRO",attachments:[png,pdf]})).json();
 const path=base+"/"+data.id,staffPath=platform+"/"+data.id;
 let thread=(await (await request("GET",path,200)).json()).dados;
 assert.equal(thread.messages.length,1);
 const attachments=thread.messages[0].attachments;assert.equal(attachments.length,2);assert.ok(attachments.every(x=>!x.storage_key&&!x.key&&!x.base64));
 const first=attachments.find(f=>f.nomeOriginal==="print.png"),download=path+"/anexos/"+first.id;
 await request("GET",download,401,undefined,null,null);
 const readBefore=gets;
 await request("GET",download,404,undefined,other,cb);
 await request("GET",download,403,undefined,member,ca);
 await request("GET",base+"/"+opened.id+"/anexos/"+first.id,404);
 await request("GET",staffPath+"/anexos/"+first.id,403,undefined,user,ca);
 assert.equal(gets,readBefore);
 const received=await request("GET",download,200);
 assert.equal(received.headers.get("content-type"),"application/octet-stream");
 assert.equal(received.headers.get("cache-control"),"private, no-store");
 assert.match(received.headers.get("content-disposition"),/^attachment;/);
 assert.deepEqual(Buffer.from(await received.arrayBuffer()),Buffer.from(png.base64,"base64"));
 assert.deepEqual(Buffer.from(await (await request("GET",staffPath+"/anexos/"+first.id,200,undefined,staff,null)).arrayBuffer()),Buffer.from(png.base64,"base64"));
 const putsBefore=puts;
 await request("POST",path+"/respostas",404,{body:"Não permitido",attachments:[png]},other,cb);
 assert.equal(puts,putsBefore);
 failure=true;
 await request("POST",path+"/respostas",502,{body:"Não enviar",attachments:[png,pdf]});
 failure=false;
 thread=(await (await request("GET",path,200)).json()).dados;assert.equal(thread.messages.length,1);assert.equal(objects.size,2);
 await request("POST",path+"/respostas",400,{body:"",attachments:[]});
 await request("POST",path+"/respostas",200,{body:"",attachments:[png]});
 await request("POST",staffPath+"/respostas",200,{body:"Segue orientação",attachments:[pdf]},staff,null);
 thread=(await (await request("GET",path,200)).json()).dados;
 assert.equal(thread.messages.length,3);assert.equal(thread.status,"AGUARDANDO_CLIENTE");
 assert.equal(thread.messages[1].body,"");assert.equal(thread.messages[1].attachments.length,1);
 assert.equal(thread.messages[2].isStaff,true);assert.equal(thread.messages[2].attachments[0].nomeOriginal,"documento.pdf");
 assert.equal(objects.size,4);
 delete process.env.STORAGE_ENDPOINT;
 await request("POST",path+"/respostas",503,{body:"Anexo sem storage",attachments:[png]});
 await request("POST",path+"/respostas",200,{body:"Resposta textual sem storage"});
 Object.assign(process.env,storageVars);
 // Records are synthetic and belong exclusively to the disposable CI DB.
});
