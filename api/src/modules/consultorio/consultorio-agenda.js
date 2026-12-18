import {withinClinicHours} from "./agenda-clinica-contract.js";
// Fila do consultório: visitas agendadas pertencem ao dia do horário,
// atendimentos espontâneos ao dia em que foram registrados.
export function periodoAtendimento(inicio, fim) {
  if (!inicio && !fim) return {};
  const intervalo = {};
  if (inicio) intervalo.gte = new Date(inicio);
  if (fim) intervalo.lt = new Date(fim);
  if (Object.values(intervalo).some(d => !Number.isFinite(d.getTime())) ||
      (intervalo.gte && intervalo.lt && intervalo.gte >= intervalo.lt)) throw Error("PERIODO_INVALIDO");
  return { OR: [
    { agendadoPara: intervalo },
    { agendadoPara: null, createdAt: intervalo },
  ] };
}

export function fimHorarioClinico(inicio, duracaoMinutos) {
  const start = new Date(inicio);
  if (!Number.isFinite(start.getTime())) throw Error("HORARIO_INVALIDO");
  return new Date(start.getTime() + Math.max(15, Number(duracaoMinutos) || 30) * 60_000);
}

// Capacidade atual do consultório no portal é um horário por CNPJ.
// Serializa todos os agendamentos (portal/admin) antes de conferir sobreposição.
export async function lockClinicAgenda(tx,{empresaId,organizacaoId,veterinarioId}){
 await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"pointvet-clinic-agenda:"+empresaId},0))::text`;
 if(veterinarioId&&organizacaoId)await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"pointvet-clinic-vet:"+organizacaoId+":"+veterinarioId},0))::text`;
}
export function clinicBlockWhere({empresaId,organizacaoId,veterinarioId,inicio,fim}){
 return {canceladoEm:null,inicio:{lt:fim},fim:{gt:inicio},OR:veterinarioId?[{empresaId,veterinarioId:null},{empresaId,veterinarioId},...(organizacaoId?[{veterinarioId,empresa:{organizacaoId}}]:[])]:[{empresaId}]};
}
export async function reservarHorarioClinico(tx, { empresaId, inicio, fim, ignorarId, veterinarioId, organizacaoId }) {
  if (!Number.isFinite(inicio?.getTime()) || !Number.isFinite(fim?.getTime()) || fim <= inicio)
    throw Error("HORARIO_INVALIDO");
  await lockClinicAgenda(tx,{empresaId,organizacaoId,veterinarioId});
  const config=await tx.agendaClinicaConfiguracao.findUnique({where:{empresaId},select:{horarios:true}});
  if(!withinClinicHours(config?.horarios,inicio,fim))throw Error("HORARIO_INDISPONIVEL");
  if(await tx.agendaClinicaBloqueio.findFirst({where:clinicBlockWhere({empresaId,organizacaoId,veterinarioId,inicio,fim}),select:{id:true}}))throw Error("HORARIO_INDISPONIVEL");
  const conflito = await tx.atendimentoClinico.findFirst({
    where: {
      ...(veterinarioId&&organizacaoId?{AND:[{OR:[{empresaId},{veterinarioId,empresa:{organizacaoId}}]}]}:{empresaId}),
      ...(ignorarId ? { id: { not: ignorarId } } : {}),
      status: { in: ["AGUARDANDO", "EM_ATENDIMENTO"] },
      agendadoPara: { lt: fim },
      OR: [
        { agendamentoFim: { gt: inicio } },
        // Registros legados sem fim: janela conservadora de 30 min.
        { agendamentoFim: null, agendadoPara: { gt: new Date(inicio.getTime() - 30 * 60_000) } },
      ],
    },
    select: { id: true },
  });
  if (conflito) throw Error("HORARIO_INDISPONIVEL");
}

