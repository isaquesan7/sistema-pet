import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import jwt from "jsonwebtoken";
import app from "../src/app.js";
import prisma from "../src/config/prisma.js";
import {parseLogo,MAX_LOGO_BYTES} from "../src/modules/organizacoes/organization-logo.js";

const png={mimeType:"image/png",base64:"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4GQAAAAASUVORK5CYII="};
test("organization logo: raster signature, canonical base64, size and strict payload",()=>{
 assert.match(parseLogo(png).id,/\.png$/);
 for(const file of [null,{...png,mimeType:"image/svg+xml"},{...png,base64:"AAAA"},{...png,base64:"!!=="},{...png,key:"support/private/test"}])assert.throws(()=>parseLogo(file),/LOGO_INVALIDA/);
 const large=Buffer.alloc(MAX_LOGO_BYTES+1);Buffer.from("89504e470d0a1a0a","hex").copy(large);
 assert.throws(()=>parseLogo({...png,base64:large.toString("base64")}),/LOGO_GRANDE/);
});
test("organization logo: HTTP permission, scoped writes, stable public raster, storage failure and legacy URL",async t=>{
 assert.equal(process.env.GITHUB_ACTIONS,"true");assert.equal(process.env.NODE_ENV,"test");assert.equal(process.env.DATABASE_URL,"postgresql://pointvet_ci:pointvet_ci_only@localhost:5432/pointvet_unified_ci");
 assert.deepEqual((await prisma.$queryRaw`SELECT current_database() AS db,current_user AS actor`)[0],{db:"pointvet_unified_ci",actor:"pointvet_ci"});
 const suffix=randomUUID().slice(0,8),a="logo-a-"+suffix,b="logo-b-"+suffix,ca="logo-ca-"+suffix,cb="logo-cb-"+suffix,user="logo-user-"+suffix,member="logo-member-"+suffix;
 Object.assign(process.env,{JWT_ACCESS_SECRET:"logo-ci-synthetic-only",POINTVET_PUBLIC_API_ORIGIN:"https://public-api.example.test",STORAGE_ENDPOINT:"https://brand-storage.example.test",STORAGE_BUCKET:"synthetic",STORAGE_ACCESS_KEY_ID:"test",STORAGE_SECRET_ACCESS_KEY:"test",STORAGE_URL_STYLE:"path"});
 const fetchOriginal=globalThis.fetch,objects=new Map();let fail=false,puts=0,gets=0;
 globalThis.fetch=async(target,opts={})=>{
  const url=new URL(target);if(url.hostname!=="brand-storage.example.test")return fetchOriginal(target,opts);
  assert.ok(url.pathname.startsWith("/synthetic/organizations/brand/"));assert.ok(url.searchParams.has("X-Amz-Signature"));
  if(opts.method==="PUT"){puts++;if(fail)return new Response(null,{status:500});objects.set(url.pathname,Buffer.from(opts.body));return new Response(null,{status:200});}
  if(opts.method==="DELETE"){objects.delete(url.pathname);return new Response(null,{status:204});}
  if(opts.method==="GET"){gets++;return objects.has(url.pathname)?new Response(objects.get(url.pathname),{status:200}):new Response(null,{status:404});}
  throw Error("Unexpected storage call");
 };
 t.after(()=>{globalThis.fetch=fetchOriginal;});
 await prisma.organizacao.createMany({data:[{id:a,slug:a,nome:"Brand CI A"},{id:b,slug:b,nome:"Brand CI B"}]});
 const plan=await prisma.planoSaaS.create({data:{slug:"logo-ci-"+suffix,nome:"Logo CI"}});
 await prisma.assinaturaSaaS.createMany({data:[{organizacaoId:a,planoId:plan.id,status:"ATIVA"},{organizacaoId:b,planoId:plan.id,status:"ATIVA"}]});
 await prisma.empresa.createMany({data:[{id:ca,organizacaoId:a,nomeFantasia:"A",razaoSocial:"Brand A",tipo:"LOJA_CONSULTORIO",cnpj:"86"+String(Date.now()).slice(-12)},{id:cb,organizacaoId:b,nomeFantasia:"B",razaoSocial:"Brand B",tipo:"LOJA_CONSULTORIO",cnpj:"87"+String(Date.now()).slice(-12)}]});
 await prisma.usuario.createMany({data:[user,member].map(id=>({id,nome:id,email:id+"@ci.invalid",senhaHash:"synthetic"}))});
 await prisma.usuarioOrganizacao.createMany({data:[{usuarioId:user,organizacaoId:a,papel:"ADMINISTRADOR"},{usuarioId:member,organizacaoId:a,papel:"MEMBRO"}]});
 const permission=await prisma.permissao.upsert({where:{codigo:"organizacao.gerenciar"},update:{},create:{codigo:"organizacao.gerenciar",nome:"Gerenciar organização"}});
 const cargo=await prisma.cargo.create({data:{empresaId:ca,nome:"Brand CI",permissoes:{create:{permissaoId:permission.id}}}});
 await prisma.usuarioEmpresa.createMany({data:[{usuarioId:user,empresaId:ca,cargoId:cargo.id},{usuarioId:member,empresaId:ca}]});
 await prisma.configuracaoOrganizacao.createMany({data:[{organizacaoId:a,logoUrl:"https://old.example.test/brand.png",nomeExibicao:"A antiga"},{organizacaoId:b,logoUrl:"https://beta.example.test/brand.png"}]});
 const server=await new Promise((resolve,reject)=>{const s=app.listen(0,"127.0.0.1",()=>resolve(s));s.once("error",reject);});
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const root="http://127.0.0.1:"+server.address().port+"/api/organizacao";
 const token=id=>jwt.sign({sub:id},process.env.JWT_ACCESS_SECRET,{expiresIn:"10m"});
 async function request(method,path,status,body,who=user,company=ca){
  const res=await fetchOriginal(root+path,{method,signal:AbortSignal.timeout(20000),headers:{...(who?{authorization:"Bearer "+token(who)}:{}),...(company?{"x-empresa-id":company}:{}),...(body?{"content-type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
  assert.equal(res.status,status,method+" "+path+" "+(res.status!==status?await res.text():""));return res;
 }
 const getConfig=()=>prisma.configuracaoOrganizacao.findUnique({where:{organizacaoId:a}});
 await request("PATCH","/configuracao",401,{logoArquivo:png},null,null);
 await request("PATCH","/configuracao",403,{logoArquivo:png},member,ca);
 await request("PATCH","/configuracao",403,{logoArquivo:png},user,cb);
 await request("PATCH","/configuracao",400,{logoArquivo:{...png,mimeType:"image/svg+xml"}});
 assert.equal(puts,0);
 fail=true;await request("PATCH","/configuracao",503,{logoArquivo:png,nomeExibicao:"Não salvar"});
 assert.equal((await getConfig()).nomeExibicao,"A antiga");assert.equal(objects.size,0);
 fail=false;
 let data=(await (await request("PATCH","/configuracao",200,{logoArquivo:png,nomeExibicao:"A nova"})).json()).configuracao;
 assert.match(data.logoUrl,/^https:\/\/public-api\.example\.test\/api\/organizacao\/logomarca\//);
 assert.equal((await getConfig()).logoUrl,data.logoUrl);
 assert.equal((await prisma.configuracaoOrganizacao.findUnique({where:{organizacaoId:b}})).logoUrl,"https://beta.example.test/brand.png");
 const path=new URL(data.logoUrl).pathname.replace("/api/organizacao","");
 const image=await request("GET",path,200,undefined,null,null);
 assert.equal(image.headers.get("content-type"),"image/png");
 assert.equal(image.headers.get("cross-origin-resource-policy"),"cross-origin");
 assert.deepEqual(Buffer.from(await image.arrayBuffer()),Buffer.from(png.base64,"base64"));
 const before=gets;
 await request("GET","/logomarca/"+randomUUID()+".png",404,undefined,null,null);assert.equal(gets,before);
 await request("PATCH","/configuracao",200,{logoUrl:"https://new.example.test/logo.jpg"});
 assert.equal((await getConfig()).logoUrl,"https://new.example.test/logo.jpg");
 await request("GET",path,404,undefined,null,null);
 delete process.env.STORAGE_ENDPOINT;
 await request("PATCH","/configuracao",200,{nomeExibicao:"Sem storage"});
 await request("PATCH","/configuracao",503,{logoArquivo:png});
 assert.equal((await getConfig()).logoUrl,"https://new.example.test/logo.jpg");
});
