import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
const url=new URL(process.env.DATABASE_URL||"postgresql://invalid/invalid");
assert.equal(process.env.NODE_ENV,"test");
assert.ok(["localhost","127.0.0.1"].includes(url.hostname)&&url.pathname==="/pointvet_unified_ci","Disposable CI database required");
const {default:prisma}=await import("../src/config/prisma.js");
const clinic=await import("../src/modules/consultorio/consultorio.service.js");
const {listAppointments,cancelAppointment}=await import("../src/modules/portal-cliente/portal-cliente.service.js");
test("linked free return: atomic, permission and CNPJ isolation, conflict, cancellation, portal, no duplicate charge",async()=>{
 const org="clinic-return-ci-"+Date.now().toString(36),empresaId=org+"-co",other=org+"-other",usuarioId=org+"-vet",clienteId=org+"-client",petId=org+"-pet",secondVet=org+"-vet2";
 const ctx={empresaId,organizacaoId:org,usuarioId};
 try{
  await prisma.organizacao.create({data:{id:org,slug:org,nome:"Clínica retorno CI"}});
  await prisma.empresa.createMany({data:[{id:empresaId,organizacaoId:org,tipo:"LOJA_CONSULTORIO",razaoSocial:"Retorno CI",nomeFantasia:"Retorno CI",cnpj:"98765436000001"},{id:other,organizacaoId:org,tipo:"LOJA_CONSULTORIO",razaoSocial:"Outra CI",nomeFantasia:"Outra CI",cnpj:"98765436000002"}]});
  for(const id of [usuarioId,secondVet]){await prisma.usuario.create({data:{id,nome:id===usuarioId?"Vet CI":"Outro vet CI",email:id+"@example.test",senhaHash:"synthetic"}});await prisma.usuarioOrganizacao.create({data:{usuarioId:id,organizacaoId:org}});}
  const perm=await prisma.permissao.upsert({where:{codigo:"consultorio.prontuario"},create:{codigo:"consultorio.prontuario",nome:"Prontuário"},update:{}});
  for(const co of [empresaId,other]){
   const role=await prisma.cargo.create({data:{empresaId:co,nome:"Veterinário CI",permissoes:{create:{permissaoId:perm.id}}}});
   await prisma.usuarioEmpresa.create({data:{usuarioId,empresaId:co,cargoId:role.id}});
   if(co===empresaId)await prisma.usuarioEmpresa.create({data:{usuarioId:secondVet,empresaId:co,cargoId:role.id}});
  }
  await prisma.cliente.create({data:{id:clienteId,organizacaoId:org,nome:"Tutor CI"}});
  const species=await prisma.especie.create({data:{organizacaoId:org,nome:"Canina retorno CI"}});
  await prisma.pet.create({data:{id:petId,clienteId,especieId:species.id,nome:"Paciente CI"}});
  const cat=await prisma.categoriaItem.create({data:{organizacaoId:org,tipo:"SERVICO",nome:"Consulta"}});
  const item=await prisma.itemCatalogo.create({data:{empresaId,categoriaId:cat.id,tipo:"SERVICO",nome:"Consulta CI",precoVenda:80,servico:{create:{}}}});
  const original=await clinic.criarAtendimento({...ctx,dados:{clienteId,petId,itemConsultaId:item.id}});
  assert.ok(original.comandaId);
  const future=new Date(Date.now()+86400000),data={chaveRetorno:randomUUID(),agendadoPara:future.toISOString(),veterinarioId:usuarioId};
  const request={...ctx,id:original.id,dados:data};
  await assert.rejects(clinic.agendarRetorno(request),/RETORNO_ATENDIMENTO_NAO_FINALIZADO/);
  await clinic.iniciarAtendimento({...ctx,id:original.id});
  await clinic.finalizarAtendimento({...ctx,id:original.id});
  await assert.rejects(clinic.agendarRetorno({...request,dados:{...data,veterinarioId:"unlisted"}}),/RETORNO_PROFISSIONAL_INVALIDO/);
  await assert.rejects(clinic.agendarRetorno({...request,dados:{...data,agendadoPara:new Date(0).toISOString()}}),/RETORNO_DATA_INVALIDA/);
  await assert.rejects(clinic.agendarRetorno({...request,empresaId:other}),/ATENDIMENTO_NAO_ENCONTRADO/);
  assert.equal((await clinic.listarProfissionaisClinicos(ctx)).length,2);
  const [r,s]=await Promise.all([clinic.agendarRetorno(request),clinic.agendarRetorno(request)]);
  assert.equal(r.id,s.id);assert.equal(r.status,"AGUARDANDO");assert.equal(+r.agendamentoFim-+r.agendadoPara,1800000);
  await assert.rejects(clinic.agendarRetorno({...request,dados:{...data,veterinarioId:secondVet}}),/RETORNO_CHAVE_CONFLITO/);
  await assert.rejects(clinic.agendarRetorno({...request,dados:{...data,chaveRetorno:randomUUID()}}),/RETORNO_JA_AGENDADO/);
  const row=await clinic.buscarAtendimento({...ctx,id:r.id});
  assert.equal(row.retornoOrigem.id,original.id);assert.equal(row.clienteId,clienteId);assert.equal(row.petId,petId);assert.equal(row.comandaId,null);assert.equal(row.itemAgendadoId,null);
  assert.equal((await clinic.buscarAtendimento({...ctx,id:original.id})).retornos[0].id,r.id);
  const list=await clinic.listarAtendimentos({...ctx,veterinarioId:usuarioId,inicio:new Date(+future-1000),fim:new Date(+future+1000)});assert.deepEqual(list.map(a=>a.id),[r.id]);
  for(const co of [empresaId,other]){
   const c={...ctx,empresaId:co};
   const a=await clinic.criarAtendimento({...c,dados:{clienteId,petId}});
   await clinic.iniciarAtendimento({...c,id:a.id});await clinic.finalizarAtendimento({...c,id:a.id});
   await assert.rejects(clinic.agendarRetorno({...c,id:a.id,dados:{...data,chaveRetorno:randomUUID()}}),/HORARIO_INDISPONIVEL/);
  }
  const account={clienteId,organizacaoId:org};
  const publicRow=(await listAppointments({account})).consultorio.find(a=>a.id===r.id);
  assert.equal(publicRow.retorno,true);assert.equal(publicRow.veterinario.nome,"Vet CI");assert.equal(publicRow.pet.nome,"Paciente CI");
  for(const key of ["retornoOrigemId","chaveRetorno","registroClinico","anamnese","diagnostico"])assert.ok(!(key in publicRow));
  assert.equal((await listAppointments({account:{...account,clienteId:"another"}})).consultorio.length,0);
  await assert.rejects(cancelAppointment({account,type:"CONSULTORIO",id:r.id}),/AGENDAMENTO_NAO_ENCONTRADO/);
  const cancellationPlan=await clinic.contextoCancelamento({...ctx,id:r.id});
  await clinic.cancelarAtendimento({...ctx,id:r.id,dados:{token:cancellationPlan.token,motivo:"Cancelamento de teste",confirmouSemExecucao:true}});
  const otherTime=new Date(+future+3600000).toISOString();
  const rr=await clinic.agendarRetorno({...request,dados:{...data,chaveRetorno:randomUUID(),agendadoPara:otherTime}});
  await assert.rejects(clinic.iniciarAtendimento({...ctx,id:rr.id,usuarioId:secondVet}),/RETORNO_PROFISSIONAL_DIVERGENTE/);
  await clinic.iniciarAtendimento({...ctx,id:rr.id});await clinic.finalizarAtendimento({...ctx,id:rr.id});
  const completed=await clinic.buscarAtendimento({...ctx,id:rr.id});assert.equal(completed.comandaId,null);assert.equal(completed.procedimentos.length,0);assert.equal(completed.status,"FINALIZADO");
  const before=await clinic.buscarAtendimento({...ctx,id:original.id});assert.equal(before.status,"FINALIZADO");assert.equal(before.comandaId,original.comandaId);assert.equal(await prisma.comandaItem.count({where:{comandaId:original.comandaId}}),1);
 }finally{await prisma.$disconnect();}
});

