import {createHash} from "node:crypto";
import {clinicalPendingOrigin} from "../pdv/pdv-insumos.service.js";

const liveVisit=status=>status!=="CANCELADO";
const activeLine=line=>line.status==="ATIVO";
const financialHistory=reservation=>Boolean(reservation.recebimentoManual||reservation.estornoManual||
 reservation.operacoes.some(o=>o.vendaId||!["RESERVADA","CANCELADA"].includes(o.status)||o.intencoesAutorizacao.length||o.recebimentosManuais.length));
const digest=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");

// The clinical operator may cancel only clinical work belonging to this CNPJ
// and visit. Independent POS items and other operational links are never removed.
export async function loadCancellationPlan(db,{atendimento:a,organizacaoId,lock=false}){
 if(!["AGUARDANDO","EM_ATENDIMENTO"].includes(a.status))throw Error("CANCELAMENTO_CLINICO_ENCERRADO");
 const [procedures,exams,applied,vermifuged]=await Promise.all([
  db.procedimentoClinico.findMany({where:{atendimentoId:a.id},select:{id:true,comandaItemId:true},orderBy:{id:"asc"}}),
  db.exameClinico.findMany({where:{atendimentoId:a.id},select:{id:true,status:true,coletadoEm:true,resultadoEm:true,resultadoTexto:true,arquivoUrl:true},orderBy:{id:"asc"}}),
  db.vacinaAplicacao.count({where:{atendimentoId:a.id}}),
  db.vermifugacaoAplicacao.count({where:{atendimentoId:a.id}})
 ]);
 if(applied||vermifuged||exams.some(e=>!["SOLICITADO","CANCELADO"].includes(e.status)||e.coletadoEm||e.resultadoEm||e.resultadoTexto||e.arquivoUrl))
  throw Error("CANCELAMENTO_CLINICO_EXECUTADO");
 const ownedIds=new Set(procedures.map(p=>p.comandaItemId).filter(Boolean));
 const ids=procedures.map(p=>p.id),examIds=exams.map(e=>e.id);
 let command=null,owned=[],remaining=[],mode="SEM_COMANDA";
 if(a.comandaId){
  if(lock)await db.$queryRaw`SELECT "id" FROM "comandas" WHERE "id"=${a.comandaId} AND "organizacaoId"=${organizacaoId} FOR UPDATE`;
  command=await db.comanda.findFirst({where:{id:a.comandaId,organizacaoId,clienteId:a.clienteId},select:{
   id:true,numero:true,status:true,empresaOrigemId:true,rascunhoUnificado:true,versaoRascunho:true,updatedAt:true,
   itens:{select:{id:true,status:true,empresaId:true,petId:true,origemTipo:true,origemId:true,descricao:true,valorTotal:true},orderBy:{id:"asc"}},
   vendas:{select:{id:true}},atendimentosClinicos:{select:{id:true,status:true,empresaId:true,petId:true},orderBy:{id:"asc"}},
   ordensBanhoTosa:{select:{id:true,status:true,empresaId:true},orderBy:{id:"asc"}},
   conversaoOrcamentoPdv:{select:{id:true}},
   reservasFechamento:{orderBy:{id:"asc"},select:{id:true,status:true,recebimentoManual:{select:{id:true}},estornoManual:{select:{id:true}},operacoes:{orderBy:{id:"asc"},select:{status:true,vendaId:true,intencoesAutorizacao:{select:{id:true},take:1},recebimentosManuais:{select:{id:true},take:1}}}}}
  }});
  if(!command)throw Error("COMANDA_VINCULO_SEM_ACESSO");
  if([...ownedIds].some(id=>!command.itens.some(i=>i.id===id&&i.empresaId===a.empresaId&&i.petId===a.petId)))throw Error("CANCELAMENTO_CLINICO_REQUER_CONFERENCIA");
  if(command.vendas.length||command.itens.some(i=>i.status==="FATURADO")||command.reservasFechamento.some(financialHistory)||!["ABERTA","CANCELADA"].includes(command.status))
   throw Error("CANCELAMENTO_CLINICO_RECEBIMENTO");
  if(command.reservasFechamento.some(r=>r.status==="RESERVADA"))throw Error("CANCELAMENTO_CLINICO_FECHAMENTO");
  const otherVisits=command.atendimentosClinicos.filter(v=>v.id!==a.id&&liveVisit(v.status));
  const otherSamePet=otherVisits.some(v=>v.empresaId===a.empresaId&&v.petId===a.petId);
  // A pending vaccination entered by reception is attributable only when this
  // is the sole non-cancelled visit of that pet in the linked command.
  owned=command.itens.filter(i=>activeLine(i)&&i.empresaId===a.empresaId&&i.petId===a.petId&&
   (ownedIds.has(i.id)||i.origemTipo==="PROCEDIMENTO_CLINICO"&&ids.includes(i.origemId)||
    i.origemTipo===clinicalPendingOrigin&&!otherSamePet));
  const selected=new Set(owned.map(i=>i.id));
  remaining=command.itens.filter(i=>activeLine(i)&&!selected.has(i.id));
  if(command.status==="CANCELADA"){
   if(owned.length||remaining.length)throw Error("CANCELAMENTO_CLINICO_REQUER_CONFERENCIA");
   mode="JA_CANCELADA";
  }else{
   // Never close a command originating in another CNPJ or one retaining
   // another appointment, grooming order, quote or an unidentified item.
   const otherOperations=otherVisits.length>0||command.ordensBanhoTosa.some(o=>o.status!=="CANCELADO")||Boolean(command.conversaoOrcamentoPdv);
   mode=!remaining.length&&!otherOperations&&(!command.empresaOrigemId||command.empresaOrigemId===a.empresaId)?"INTEGRAL":"PARCIAL";
  }
 }
 if(!command&&ownedIds.size)throw Error("CANCELAMENTO_CLINICO_REQUER_CONFERENCIA");
 const execution=await db.execucaoServico.findFirst({where:{empresaId:a.empresaId,OR:[
  {comandaItemId:{in:[...new Set([...ownedIds,...owned.map(i=>i.id)])]}},
  {origemTipo:"PROCEDIMENTO_CLINICO",origemId:{in:ids}},
  {origemTipo:"EXAME_CLINICO",origemId:{in:examIds}}
 ]},select:{id:true}});
 if(execution)throw Error("CANCELAMENTO_CLINICO_EXECUTADO");
 // Closing the entire command is not allowed even when execution was recorded
 // for a historical canceled line, without changing any material or money.
 if(mode==="INTEGRAL"&&await db.execucaoServico.count({where:{comandaItemId:{in:command.itens.map(i=>i.id)}}}))throw Error("CANCELAMENTO_CLINICO_EXECUTADO");
 const token=digest({id:a.id,version:a.updatedAt,status:a.status,command,procedures,exams,mode});
 return {token,mode,command,owned,remaining,exams:exams.filter(e=>e.status==="SOLICITADO")};
}
export function publicCancellationPlan(plan){
 return {token:plan.token,modo:plan.mode,comandaNumero:plan.command?.numero??null,
  itens:plan.owned.map(i=>({id:i.id,descricao:i.descricao,valorTotal:Number(i.valorTotal)})),
  outrosItensPreservados:plan.remaining.length>0,examesPendentes:plan.exams.length};
}
