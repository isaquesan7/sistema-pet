import test from "node:test";
import assert from "node:assert/strict";
const url=new URL(process.env.DATABASE_URL||"postgresql://invalid/invalid");
assert.equal(process.env.NODE_ENV,"test");
assert.ok(["localhost","127.0.0.1"].includes(url.hostname)&&url.pathname==="/pointvet_unified_ci","Disposable CI database required");
const {default:prisma}=await import("../src/config/prisma.js");
const {criarFuncionario,atualizarFuncionario}=await import("../src/modules/funcionarios/funcionarios.service.js");
test("automatic employee registration is stored, tenant-scoped and stable on edit",async()=>{
 const org="rh-ci-"+Date.now().toString(36),other=org+"-other";
 try{
  await prisma.organizacao.createMany({data:[{id:org,slug:org,nome:"RH CI"},{id:other,slug:other,nome:"RH CI 2"}]});
  const employees=await Promise.all([criarFuncionario(org,{nome:"Pessoa A"}),criarFuncionario(org,{nome:"Pessoa B",matricula:" "})]);
  assert.ok(employees.every(e=>/^MAT-[0-9A-F]{12}$/.test(e.matricula)));
  assert.notEqual(employees[0].matricula,employees[1].matricula);
  const manual=await criarFuncionario(org,{nome:"Pessoa C",matricula:"01024"});
  assert.equal(manual.matricula,"01024");
  assert.equal((await atualizarFuncionario(org,manual.id,{matricula:null,nome:"Pessoa C editada"})).matricula,"01024");
  assert.equal((await atualizarFuncionario(org,employees[0].id,{nome:"Pessoa A editada"})).matricula,employees[0].matricula);
  await assert.rejects(criarFuncionario(org,{nome:"Pessoa D",matricula:"01024"}),/MATRICULA_JA_CADASTRADA/);
  assert.equal((await criarFuncionario(other,{nome:"Pessoa E",matricula:"01024"})).matricula,"01024");
  const legacy=await prisma.funcionario.create({data:{organizacaoId:org,nome:"Pessoa antiga"}});
  assert.match((await atualizarFuncionario(org,legacy.id,{nome:"Pessoa antiga editada"})).matricula,/^MAT-/);
  assert.equal((await prisma.funcionario.findUnique({where:{id:manual.id}})).matricula,"01024");
 }finally{await prisma.$disconnect();}
});
