import {executarServicoComInsumos} from "../estoque/execucao-servico.service.js";
import prisma from "../../config/prisma.js";
import { createChecklistSnapshot } from "./grooming-checklist.js";
import { presignObject } from "../../config/storage.js";
import { uploadArquivo, excluirArquivo } from "../seguranca/seguranca.service.js";
import { PRIVATE_ATTACHMENT_PREFIX, privateAttachmentId, validateAttachmentContent } from "./grooming-attachment.js";
import { validarComandaServico } from "../pdv/pdv-comanda-vinculo-servico.js";
import {lockPacotePorItem} from "../pacotes/pacote-lock.js";
import {travarPacotesDeCreditos, quantidadeReservada, comSaldoDisponivel, validarReservas} from "../pacotes/pacote-reserva.js";
import {reservarCapacidade,lockAgenda} from "./capacidade-agenda.js";

const bookingPending=["AGUARDANDO_PAGAMENTO","PENDENTE","CONFIRMADO"];
const waitingBookingFilter={NOT:{agendamento:{is:{status:{in:bookingPending}}}}};
const ordemInclude = {
  cliente: { select: { id: true, nome: true, telefone: true, whatsapp: true } },
  pet: {
    include: {
      especie: { select: { id: true, nome: true } },
      raca: { select: { id: true, nome: true } },
      fichaBanhoTosa: true,
    },
  },
  profissional: { select: { id: true, nome: true, funcao: { select: { id: true, nome: true } } } },
  agendamento: { select: { id: true, inicio: true, fim: true, origem: true, status:true } },
  comanda: { select: { id: true, numero: true, status: true } },
  itens: {
    include: {
      itemCatalogo: { select: { id: true, nome: true, precoVenda: true, categoria: { select: { id: true, nome: true } } } },
      pacoteClienteItem: {
        include: { pacoteCliente: { select: { id: true, nome: true, status: true } } },
      },
    },
  },
  anexos: { orderBy: { createdAt: "desc" } },
};

const agendamentoInclude = {
  cliente: { select: { id: true, nome: true, telefone: true, whatsapp: true } },
  pet: { include: { especie: true, raca: true, fichaBanhoTosa: true } },
  profissional: { select: { id: true, nome: true, funcao: { select: { id: true, nome: true } } } },
  itens: { include: { itemCatalogo: { select: { id: true, nome: true, precoVenda: true, servico: true } }, pacoteClienteItem:{include:{pacoteCliente:{select:{id:true,nome:true,status:true}}}} } },
  ordem: { select: { id: true, numero: true, status: true, comandaId:true, comanda:{select:{id:true,numero:true,status:true}} } },
};

function numero(valor) {
  const n = Number(valor ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function inicioDia(valor) {
  const data = valor ? new Date(`${valor}T00:00:00.000`) : new Date();
  data.setHours(0, 0, 0, 0);
  return data;
}

function fimDia(valor) {
  const data = inicioDia(valor);
  data.setHours(23, 59, 59, 999);
  return data;
}

function intervalo({ data, inicio, fim }) {
  if (inicio && fim) {
    const de = new Date(inicio);
    const ate = new Date(fim);
    if (!Number.isNaN(de.getTime()) && !Number.isNaN(ate.getTime()) && ate > de) return { inicio: de, fim: ate };
  }
  return { inicio: inicioDia(data), fim: fimDia(data) };
}

async function validarClientePet(tx, { organizacaoId, clienteId, petId }) {
  const cliente = await tx.cliente.findFirst({ where: { id: clienteId, organizacaoId, ativo: true } });
  if (!cliente) throw new Error("CLIENTE_NAO_ENCONTRADO");
  const pet = await tx.pet.findFirst({ where: { id: petId, clienteId, ativo: true } });
  if (!pet) throw new Error("PET_NAO_ENCONTRADO");
  return { cliente, pet };
}

async function validarProfissional(tx, { empresaId, organizacaoId, profissionalId }) {
  if (!profissionalId) return null;
  const profissional = await tx.funcionario.findFirst({
    where: {
      id: profissionalId,
      organizacaoId,
      status: { not: "DESLIGADO" },
      empresas: { some: { empresaId, ativo: true } },
    },
  });
  if (!profissional) throw new Error("PROFISSIONAL_NAO_ENCONTRADO");
  return profissional;
}

async function validarItensServico(tx, { empresaId, organizacaoId, itens }) {
  const ids = [...new Set(itens.map((i) => i.itemCatalogoId))];
  const encontrados = await tx.itemCatalogo.findMany({
    where: {
      id: { in: ids },
      empresaId,
      tipo: "SERVICO",
      OR:[{servico:{is:null}},{servico:{is:{insumos:{none:{aplicacaoClinica:true}}}}}],
      ativo: true,
      empresa: { organizacaoId },
    },
    include: { servico: true },
  });
  if (encontrados.length !== ids.length) throw new Error("SERVICO_NAO_ENCONTRADO");
  const mapa = new Map(encontrados.map((i) => [i.id, i]));
  if(itens.some(linha=>!Number.isSafeInteger(Number(linha.quantidade))||Number(linha.quantidade)<1))throw Error("QUANTIDADE_SERVICO_INTEIRA");
  return itens.map((linha) => ({
    item: mapa.get(linha.itemCatalogoId),
    quantidade: numero(linha.quantidade),
    pacoteClienteItemId: linha.pacoteClienteItemId || null,
  }));
}

function calcularFim(inicio, itens) {
  const minutos = itens.reduce((soma, linha) => {
    const duracao = Number(linha.item.servico?.duracaoMinutos || 30);
    return soma + duracao * linha.quantidade;
  }, 0);
  return new Date(inicio.getTime() + Math.max(minutos, 30) * 60000);
}


async function obterOuCriarComanda(tx, clienteId, empresaId) {
  // Sem escolha explícita, cada visita recebe sua própria comanda.
  const tutor=await tx.cliente.findUnique({where:{id:clienteId},select:{organizacaoId:true}});
  if(!tutor)throw new Error("CLIENTE_NAO_ENCONTRADO");
  return tx.comanda.create({ data: { organizacaoId:tutor.organizacaoId,empresaOrigemId:empresaId,clienteId, observacoes: "Comanda aberta pelo Banho e Tosa" } });
}

// Bookings own a pending OS and a visible command. Billable lines are posted only at check-in.
export async function criarVinculosAgendamentoNoTx(tx,{agendamento,organizacaoId}){
 const ordem=await tx.ordemServicoBanhoTosa.create({data:{empresaId:agendamento.empresaId,agendamentoId:agendamento.id,clienteId:agendamento.clienteId,petId:agendamento.petId,profissionalId:agendamento.profissionalId,entrada:agendamento.inicio,previsaoSaida:agendamento.fim}});
 const comanda=await obterOuCriarComanda(tx,agendamento.clienteId,agendamento.empresaId);
 await tx.ordemServicoBanhoTosa.update({where:{id:ordem.id},data:{comandaId:comanda.id}});
 await tx.ordemServicoBanhoTosaItem.createMany({data:agendamento.itens.map(i=>({ordemId:ordem.id,itemCatalogoId:i.itemCatalogoId,pacoteClienteItemId:i.pacoteClienteItemId||null,quantidade:i.quantidade,valorUnitario:i.valorUnitario,viaPacote:Boolean(i.pacoteClienteItemId),creditoPendente:Boolean(i.pacoteClienteItemId)}))});
 return ordem.id;
}

// Close a purely operational command only when no billable or unrelated records remain.
async function encerrarComandaOperacional(tx,{comandaId,organizacaoId}){
 if(!comandaId)return;
 await tx.$queryRaw`SELECT "id" FROM "comandas" WHERE "id"=${comandaId} AND "organizacaoId"=${organizacaoId} FOR UPDATE`;
 const c=await tx.comanda.findFirst({where:{id:comandaId,organizacaoId,status:"ABERTA",rascunhoUnificado:false},include:{itens:{select:{status:true}},vendas:{select:{id:true}},atendimentosClinicos:{where:{status:{not:"CANCELADO"}},select:{id:true}},conversaoOrcamentoPdv:{select:{id:true}},ordensBanhoTosa:{select:{status:true}}}});
 if(!c||c.vendas.length||c.atendimentosClinicos.length||c.conversaoOrcamentoPdv||c.itens.some(i=>i.status!=="CANCELADO")||!c.ordensBanhoTosa.length||c.ordensBanhoTosa.some(o=>!["ENTREGUE","CANCELADO"].includes(o.status)))return;
 await tx.comanda.update({where:{id:comandaId},data:{status:c.ordensBanhoTosa.some(o=>o.status==="ENTREGUE")?"FECHADA":"CANCELADA",fechadaEm:new Date()}});
}

export async function cancelarVinculosAgendamentoNoTx(tx,{agendamento,organizacaoId}){
 const ordem=await tx.ordemServicoBanhoTosa.findUnique({where:{agendamentoId:agendamento.id},include:{itens:true}});
 if(!ordem)return;
 if(ordem.status!=="AGUARDANDO"||!bookingPending.includes(agendamento.status))throw Error("AGENDAMENTO_JA_CHECKIN");
 if(ordem.comandaId){
  await tx.$queryRaw`SELECT "id" FROM "comandas" WHERE "id"=${ordem.comandaId} AND "organizacaoId"=${organizacaoId} FOR UPDATE`;
  const c=await tx.comanda.findFirst({where:{id:ordem.comandaId,organizacaoId},include:{vendas:{select:{id:true}}}});
  if(!c||c.status!=="ABERTA"||c.rascunhoUnificado||c.vendas.length||ordem.itens.some(i=>i.comandaItemId))throw Error("COMANDA_VINCULO_INDISPONIVEL");
 }
 await travarPacotesDeCreditos(tx,{organizacaoId,empresaId:agendamento.empresaId,itemIds:ordem.itens.map(i=>i.pacoteClienteItemId)});
 await tx.ordemServicoBanhoTosaItem.updateMany({where:{ordemId:ordem.id,creditoPendente:true},data:{creditoPendente:false}});
 await tx.ordemServicoBanhoTosa.update({where:{id:ordem.id},data:{status:"CANCELADO"}});
 await encerrarComandaOperacional(tx,{comandaId:ordem.comandaId,organizacaoId});
}

async function consumirCreditoNoTx(tx, { empresaId, organizacaoId, usuarioId, clienteId, petId, itemCatalogoId, pacoteClienteItemId, quantidade, ordemItemId, ignorarOrdemId }) {
  await lockPacotePorItem(tx,{itemId:pacoteClienteItemId,organizacaoId,empresaId});
  const credito = await tx.pacoteClienteItem.findFirst({
    where: {
      id: pacoteClienteItemId,
      itemCatalogoId,
      pacoteCliente: {
        organizacaoId,
        empresaId,
        clienteId,
        status: "ATIVO",
        OR: [{ petId: null }, { petId }],
      },
    },
    include: { pacoteCliente: true },
  });
  if (!credito) throw new Error("CREDITO_PACOTE_INVALIDO");

  const agora = new Date();
  const inicio = new Date(`${credito.pacoteCliente.inicioValidade.toISOString().slice(0, 10)}T00:00:00.000Z`);
  const fim = credito.pacoteCliente.fimValidade
    ? new Date(`${credito.pacoteCliente.fimValidade.toISOString().slice(0, 10)}T23:59:59.999Z`)
    : null;
  if (agora < inicio || (fim && agora > fim)) throw new Error("PACOTE_FORA_VIGENCIA");

  const restante = numero(credito.quantidadeTotal) - numero(credito.quantidadeConsumida) - await quantidadeReservada(tx,credito.id,{ignorarOrdemId});
  if (restante + 0.0001 < quantidade) throw new Error("SALDO_PACOTE_INSUFICIENTE");

  await tx.pacoteClienteItem.update({
    where: { id: credito.id },
    data: { quantidadeConsumida: { increment: quantidade } },
  });

  await tx.consumoPacote.create({
    data: {
      pacoteClienteItemId: credito.id,
      usuarioId,
      petId,
      quantidade,
      origemTipo: "BANHO_TOSA_OS_ITEM",
      origemId: ordemItemId,
      observacao: "Crédito consumido pelo Banho e Tosa",
    },
  });

  const saldos = await tx.pacoteClienteItem.findMany({ where: { pacoteClienteId: credito.pacoteClienteId } });
  const esgotado = saldos.every((s) => numero(s.quantidadeConsumida) >= numero(s.quantidadeTotal));
  if (esgotado) {
    await tx.pacoteCliente.update({ where: { id: credito.pacoteClienteId }, data: { status: "ESGOTADO" } });
  }
}

async function criarItensOrdem(tx, { ordem, empresaId, organizacaoId, usuarioId, clienteId, petId, itens, diferirCredito = false }) {
  const preparados = await validarItensServico(tx, { empresaId, organizacaoId, itens });
  let comanda = ordem.comandaId ? await tx.comanda.findFirst({where:{id:ordem.comandaId,organizacaoId,clienteId,status:"ABERTA",rascunhoUnificado:false}}) : null;
  if(ordem.comandaId&&!comanda)throw Error("COMANDA_VINCULO_INDISPONIVEL");
  if(!comanda){comanda=await obterOuCriarComanda(tx,clienteId,empresaId);await tx.ordemServicoBanhoTosa.update({where:{id:ordem.id},data:{comandaId:comanda.id}});}

  await travarPacotesDeCreditos(tx,{empresaId,organizacaoId,itemIds:preparados.map(i=>i.pacoteClienteItemId)});
  if(diferirCredito)await validarReservas(tx,{empresaId,organizacaoId,clienteId,petId,itens:preparados,referencia:new Date()});
  for (const linha of preparados) {
    const viaPacote = Boolean(linha.pacoteClienteItemId);

    const osItem = await tx.ordemServicoBanhoTosaItem.create({
      data: {
        ordemId: ordem.id,
        itemCatalogoId: linha.item.id,
        pacoteClienteItemId: linha.pacoteClienteItemId,
        quantidade: linha.quantidade,
        valorUnitario: linha.item.precoVenda,
        viaPacote,
        creditoPendente: viaPacote && diferirCredito,
      },
    });

    if (viaPacote) {
      if(diferirCredito)continue;
      await consumirCreditoNoTx(tx, {
        empresaId,
        organizacaoId,
        usuarioId,
        clienteId,
        petId,
        itemCatalogoId: linha.item.id,
        pacoteClienteItemId: linha.pacoteClienteItemId,
        quantidade: linha.quantidade,
        ordemItemId: osItem.id,
      });
    } else {
      const total = numero(linha.item.precoVenda) * linha.quantidade;
      const comandaItem = await tx.comandaItem.create({
        data: {
          comandaId: comanda.id,
          empresaId,
          itemCatalogoId: linha.item.id,
          petId,
          descricao: linha.item.nome,
          quantidade: linha.quantidade,
          valorUnitario: linha.item.precoVenda,
          valorTotal: total,
          origemTipo: "BANHO_TOSA_OS",
          origemId: ordem.id,
        },
      });
      await tx.ordemServicoBanhoTosaItem.update({
        where: { id: osItem.id },
        data: { comandaItemId: comandaItem.id },
      });
    }
  }
}

export async function resumo({ empresaId, data, inicio: inicioParam, fim: fimParam }) {
  const { inicio, fim } = intervalo({ data, inicio: inicioParam, fim: fimParam });
  const [agendados, aguardando, emProducao, prontos] = await Promise.all([
    prisma.agendamentoBanhoTosa.count({
      where: { empresaId, inicio: { gte: inicio, lte: fim }, status: { notIn: ["CANCELADO", "FALTOU"] } },
    }),
    prisma.ordemServicoBanhoTosa.count({ where: { empresaId, entrada: { gte: inicio, lte: fim }, status: "AGUARDANDO", ...waitingBookingFilter } }),
    prisma.ordemServicoBanhoTosa.count({
      where: { empresaId, entrada: { gte: inicio, lte: fim }, status: { in: ["EM_BANHO", "EM_SECAGEM", "EM_TOSA"] } },
    }),
    prisma.ordemServicoBanhoTosa.count({
      where: { empresaId, entrada: { gte: inicio, lte: fim }, status: { in: ["FINALIZADO", "AGUARDANDO_RETIRADA"] } },
    }),
  ]);
  return { agendados, aguardando, emProducao, prontos };
}

export async function listarProfissionais({ organizacaoId, empresaId }) {
  return prisma.funcionario.findMany({
    where: { organizacaoId, status: "ATIVO", empresas: { some: { empresaId, ativo: true } } },
    orderBy: { nome: "asc" },
    select: { id: true, nome: true, funcao: { select: { id: true, nome: true } } },
  });
}

export async function listarAgendamentos({ empresaId, organizacaoId, data, inicio: inicioParam, fim: fimParam, status, profissionalId }) {
  const { inicio, fim } = intervalo({ data, inicio: inicioParam, fim: fimParam });
  return prisma.agendamentoBanhoTosa.findMany({
    where: {
      empresaId,
      empresa: { organizacaoId },
      inicio: { gte: inicio, lte: fim },
      ...(status ? { status } : {}),
      ...(profissionalId ? { profissionalId } : {}),
    },
    orderBy: { inicio: "asc" },
    include: agendamentoInclude,
  });
}

export async function criarAgendamento({ empresaId, organizacaoId, dados }) {
  return prisma.$transaction(async (tx) => {
    await validarClientePet(tx, { organizacaoId, clienteId: dados.clienteId, petId: dados.petId });
    await validarProfissional(tx, { empresaId, organizacaoId, profissionalId: dados.profissionalId });
    const itens = await validarItensServico(tx, { empresaId, organizacaoId, itens: dados.itens });
    const inicio = new Date(dados.inicio);
    if (Number.isNaN(inicio.getTime())) throw new Error("PERIODO_INVALIDO");
    const fim = dados.fim ? new Date(dados.fim) : calcularFim(inicio, itens);
    if (Number.isNaN(fim.getTime()) || fim <= inicio) throw new Error("PERIODO_INVALIDO");
    const profissionalId=await reservarCapacidade(tx,{organizacaoId,empresaId,petId:dados.petId,profissionalId:dados.profissionalId,inicio,fim,itemIds:itens.map(i=>i.item.id)});

    await validarReservas(tx,{empresaId,organizacaoId,clienteId:dados.clienteId,petId:dados.petId,itens,referencia:inicio});
    const agendamento=await tx.agendamentoBanhoTosa.create({
      data: {
        empresaId,
        clienteId: dados.clienteId,
        petId: dados.petId,
        profissionalId,
        inicio,
        fim,
        origem: dados.origem || "INTERNO",
        status: dados.status || "CONFIRMADO",
        observacoesCliente: dados.observacoesCliente || null,
        observacoesInternas: dados.observacoesInternas || null,
        itens: {
          create: itens.map((linha) => ({
            itemCatalogoId: linha.item.id,
            pacoteClienteItemId: linha.pacoteClienteItemId,
            quantidade: linha.quantidade,
            valorUnitario: linha.item.precoVenda,
          })),
        },
      },
      include: agendamentoInclude,
    });
    await criarVinculosAgendamentoNoTx(tx,{agendamento,organizacaoId});
    return tx.agendamentoBanhoTosa.findUnique({where:{id:agendamento.id},include:agendamentoInclude});
  }, { maxWait: 10_000, timeout: 30_000 });
}

export async function atualizarAgendamento({ empresaId, organizacaoId, id, dados }) {
  return prisma.$transaction(async (tx) => {
    await lockAgenda(tx,organizacaoId);
    await tx.$queryRaw`SELECT "id" FROM "agendamentos_banho_tosa" WHERE "id"=${id} AND "empresaId"=${empresaId} FOR UPDATE`;
    const atual = await tx.agendamentoBanhoTosa.findFirst({
      where: { id, empresaId, empresa: { organizacaoId } },
      include: { itens: { include: { itemCatalogo: { include: { servico: true } } } }, ordem: true },
    });
    if (!atual) throw new Error("AGENDAMENTO_NAO_ENCONTRADO");
    if (atual.ordem && (!bookingPending.includes(atual.status)||atual.ordem.status!=="AGUARDANDO")) throw new Error("AGENDAMENTO_JA_CHECKIN");
    if(!["AGUARDANDO_PAGAMENTO","PENDENTE","CONFIRMADO"].includes(atual.status))throw Error("AGENDAMENTO_ENCERRADO");
    if(["CANCELADO","FALTOU"].includes(dados.status)){
      await travarPacotesDeCreditos(tx,{empresaId,organizacaoId,itemIds:atual.itens.map(i=>i.pacoteClienteItemId)});
      if(atual.pagamentoConfirmadoEm||await tx.transacaoOnline.count({where:{agendamentoBanhoTosaId:id,status:{in:["APROVADO","PROCESSANDO"]}}}))throw Error("CANCELAMENTO_EXIGE_REEMBOLSO");
      await cancelarVinculosAgendamentoNoTx(tx,{agendamento:atual,organizacaoId});
      // Keep the appointment and all original details. Cancel only unpaid reservations.
      await tx.transacaoOnline.updateMany({where:{agendamentoBanhoTosaId:id,status:"PENDENTE"},data:{status:"CANCELADO",canceladoEm:new Date()}});
      return tx.agendamentoBanhoTosa.update({where:{id},data:{status:dados.status,reservaExpiraEm:null},include:agendamentoInclude});
    }

    if(!["CANCELADO","FALTOU","CONCLUIDO"].includes(dados.status||atual.status))await validarProfissional(tx, { empresaId, organizacaoId, profissionalId: Object.prototype.hasOwnProperty.call(dados,"profissionalId")?dados.profissionalId:atual.profissionalId });
    let itens = atual.itens.map((i) => ({ item: i.itemCatalogo, quantidade: numero(i.quantidade), pacoteClienteItemId:i.pacoteClienteItemId }));
    if (dados.itens) itens = await validarItensServico(tx, { empresaId, organizacaoId, itens: dados.itens });

    const inicio = dados.inicio ? new Date(dados.inicio) : atual.inicio;
    const fim = dados.fim ? new Date(dados.fim) : (dados.inicio || dados.itens ? calcularFim(inicio, itens) : atual.fim);
    if (!Number.isFinite(inicio.getTime())||!Number.isFinite(fim.getTime())||fim <= inicio) throw new Error("PERIODO_INVALIDO");
    let profissionalId = Object.prototype.hasOwnProperty.call(dados, "profissionalId") ? dados.profissionalId || null : atual.profissionalId;
    if(!["CANCELADO","FALTOU","CONCLUIDO"].includes(dados.status||atual.status))profissionalId=await reservarCapacidade(tx,{organizacaoId,empresaId,petId:atual.petId,profissionalId,inicio,fim,itemIds:itens.map(i=>i.item.id),ignorarId:id});

    await travarPacotesDeCreditos(tx,{empresaId,organizacaoId,itemIds:[...atual.itens,...itens].map(i=>i.pacoteClienteItemId)});
    await validarReservas(tx,{empresaId,organizacaoId,clienteId:atual.clienteId,petId:atual.petId,itens,referencia:inicio,ignorarAgendamentoId:id,ignorarOrdemId:atual.ordem?.id});
    await tx.agendamentoBanhoTosa.update({
      where: { id },
      data: {
        profissionalId,
        inicio,
        fim,
        ...(dados.status ? { status: dados.status } : {}),
        ...(Object.prototype.hasOwnProperty.call(dados, "observacoesCliente") ? { observacoesCliente: dados.observacoesCliente || null } : {}),
        ...(Object.prototype.hasOwnProperty.call(dados, "observacoesInternas") ? { observacoesInternas: dados.observacoesInternas || null } : {}),
      },
    });
    if (dados.itens) {
      await tx.agendamentoBanhoTosaItem.deleteMany({ where: { agendamentoId: id } });
      await tx.agendamentoBanhoTosaItem.createMany({
        data: itens.map((linha) => ({ agendamentoId: id, itemCatalogoId: linha.item.id, pacoteClienteItemId:linha.pacoteClienteItemId, quantidade: linha.quantidade, valorUnitario: linha.item.precoVenda })),
      });
    }
    if(atual.ordem){
      await tx.ordemServicoBanhoTosa.update({where:{id:atual.ordem.id},data:{profissionalId,entrada:inicio,previsaoSaida:fim}});
      if(dados.itens){
        await tx.ordemServicoBanhoTosaItem.deleteMany({where:{ordemId:atual.ordem.id}});
        await tx.ordemServicoBanhoTosaItem.createMany({data:itens.map(i=>({ordemId:atual.ordem.id,itemCatalogoId:i.item.id,pacoteClienteItemId:i.pacoteClienteItemId,quantidade:i.quantidade,valorUnitario:i.item.precoVenda,viaPacote:Boolean(i.pacoteClienteItemId),creditoPendente:Boolean(i.pacoteClienteItemId)}))});
      }
    }
    return tx.agendamentoBanhoTosa.findUnique({ where: { id }, include: agendamentoInclude });
  }, { maxWait: 10_000, timeout: 30_000 });
}

export async function listarCreditos({ organizacaoId, empresaId, clienteId, petId, referencia }) {
  if(!clienteId||!petId)return [];
  await validarClientePet(prisma,{organizacaoId,clienteId,petId});
  const agora = referencia ? new Date(referencia) : new Date();
  if(!Number.isFinite(agora.getTime()))throw Error("PERIODO_INVALIDO");
  const dia=new Date(agora);dia.setUTCHours(0,0,0,0);
  const itens=await prisma.pacoteClienteItem.findMany({
    where: {
      pacoteCliente: {
        organizacaoId,
        empresaId,
        clienteId,
        status: "ATIVO",
        inicioValidade: { lte: agora },
        OR: [
          { fimValidade: null },
          { fimValidade: { gte: dia } },
        ],
        AND: [{ OR: [{ petId: null }, { petId }] }],
      },
    },
    include: {
      itemCatalogo: { select: { id: true, nome: true, precoVenda: true } },
      pacoteCliente: { select: { id: true, nome: true, fimValidade: true } },
    },
  });
  return (await Promise.all(itens.map(i=>comSaldoDisponivel(prisma,i)))).filter(i=>i.saldoDisponivel>0);
}

async function criarOrdemNoTx(tx, { empresaId, organizacaoId, usuarioId, dados, agendamento = null }) {
  await validarClientePet(tx, { organizacaoId, clienteId: dados.clienteId, petId: dados.petId });
  await validarProfissional(tx, { empresaId, organizacaoId, profissionalId: dados.profissionalId });

  const anterior=agendamento?.ordem;
  if(anterior&&await tx.checklistEntradaBanhoTosa.findUnique({where:{ordemId:anterior.id},select:{ordemId:true}}))throw Error("AGENDAMENTO_JA_CHECKIN");
  const operador=await tx.usuario.findUnique({where:{id:usuarioId},select:{nome:true}});
  const checklistEntrada=createChecklistSnapshot(dados.checklist,{usuarioId,usuarioNome:operador?.nome});
  let comandaId=dados.comandaId||anterior?.comandaId||null;
  if(dados.comandaId&&dados.comandaId!==anterior?.comandaId)await validarComandaServico(tx,{comandaId:dados.comandaId,organizacaoId,clienteId:dados.clienteId,empresaId,usuarioId});
  if(anterior?.comandaId){
    await tx.$queryRaw`SELECT "id" FROM "comandas" WHERE "id"=${anterior.comandaId} AND "organizacaoId"=${organizacaoId} FOR UPDATE`;
    const old=await tx.comanda.findFirst({where:{id:anterior.comandaId,organizacaoId,clienteId:dados.clienteId,status:"ABERTA",rascunhoUnificado:false},include:{itens:{select:{id:true}},vendas:{select:{id:true}},atendimentosClinicos:{select:{id:true}},ordensBanhoTosa:{select:{id:true}},conversaoOrcamentoPdv:{select:{id:true}}}});
    if(!old||old.vendas.length)throw Error("COMANDA_VINCULO_INDISPONIVEL");
    if(comandaId!==anterior.comandaId){
      if(old.itens.length||old.atendimentosClinicos.length||old.ordensBanhoTosa.length!==1||old.conversaoOrcamentoPdv)throw Error("COMANDA_VINCULO_INDISPONIVEL");
      await tx.comanda.update({where:{id:old.id},data:{status:"CANCELADA",fechadaEm:new Date()}});
    }
    await tx.ordemServicoBanhoTosaItem.deleteMany({where:{ordemId:anterior.id}});
  }
  const dataOrdem={comandaId,profissionalId:dados.profissionalId||null,entrada:new Date(),previsaoSaida:dados.previsaoSaida?new Date(dados.previsaoSaida):(agendamento?.fim||null),observacoesEntrada:dados.observacoesEntrada||null};
  const ordem = anterior?await tx.ordemServicoBanhoTosa.update({where:{id:anterior.id},data:dataOrdem}):await tx.ordemServicoBanhoTosa.create({
    data: {
      empresaId,
      agendamentoId: agendamento?.id || null,
      clienteId: dados.clienteId,
      petId: dados.petId,
      ...dataOrdem,
    },
  });

  await tx.checklistEntradaBanhoTosa.create({data:{ordemId:ordem.id,dados:checklistEntrada}});

  await criarItensOrdem(tx, {
    ordem,
    empresaId,
    organizacaoId,
    usuarioId,
    clienteId: dados.clienteId,
    petId: dados.petId,
    itens: dados.itens,
    diferirCredito: true,
  });

  if (agendamento) {
    await tx.agendamentoBanhoTosa.update({ where: { id: agendamento.id }, data: { status: "EM_ATENDIMENTO" } });
  }
  return ordem.id;
}

export async function checkinAgendamento({ empresaId, organizacaoId, usuarioId, id, dados }) {
  const ordemId = await prisma.$transaction(async (tx) => {
    await lockAgenda(tx,organizacaoId);
    await tx.$queryRaw`SELECT "id" FROM "agendamentos_banho_tosa" WHERE "id"=${id} AND "empresaId"=${empresaId} FOR UPDATE`;
    const agendamento = await tx.agendamentoBanhoTosa.findFirst({
      where: { id, empresaId, empresa: { organizacaoId } },
      include: { itens: true, ordem: true },
    });
    if (!agendamento) throw new Error("AGENDAMENTO_NAO_ENCONTRADO");
    if (agendamento.ordem && (!bookingPending.includes(agendamento.status)||agendamento.ordem.status!=="AGUARDANDO")) throw new Error("AGENDAMENTO_JA_CHECKIN");
    if (["CANCELADO", "FALTOU", "CONCLUIDO"].includes(agendamento.status)) throw new Error("AGENDAMENTO_ENCERRADO");

    const itens = dados.itens?.length
      ? dados.itens
      : agendamento.itens.map((i) => ({ itemCatalogoId: i.itemCatalogoId, quantidade: numero(i.quantidade), pacoteClienteItemId:i.pacoteClienteItemId }));
    // A saved reservation cannot silently become a payable item at check-in.
    for(const reservado of agendamento.itens.filter(i=>i.pacoteClienteItemId)){
      const correspondentes=itens.filter(i=>i.itemCatalogoId===reservado.itemCatalogoId);
      if(correspondentes.length!==1||correspondentes[0].pacoteClienteItemId!==reservado.pacoteClienteItemId||numero(correspondentes[0].quantidade)!==numero(reservado.quantidade))throw Error("RESERVA_PACOTE_DIVERGENTE");
    }
    await travarPacotesDeCreditos(tx,{empresaId,organizacaoId,itemIds:[...agendamento.itens,...itens].map(i=>i.pacoteClienteItemId)});

    return criarOrdemNoTx(tx, {
      empresaId,
      organizacaoId,
      usuarioId,
      agendamento,
      dados: {
        clienteId: agendamento.clienteId,
        comandaId: dados.comandaId || null,
        petId: agendamento.petId,
        profissionalId: dados.profissionalId || agendamento.profissionalId,
        previsaoSaida: dados.previsaoSaida,
        observacoesEntrada: dados.observacoesEntrada,
        checklist: dados.checklist,
        itens,
      },
    });
  }, { maxWait: 10_000, timeout: 30_000 });
  return buscarOrdem({ empresaId, organizacaoId, id: ordemId });
}

export async function criarOrdemDireta({ empresaId, organizacaoId, usuarioId, dados }) {
  const ordemId=await prisma.$transaction(async tx=>{
    await lockAgenda(tx,organizacaoId);
    await validarClientePet(tx,{organizacaoId,clienteId:dados.clienteId,petId:dados.petId});
    // Check explicit linkage before capacity; do not bypass existing CNPJ ACL.
    if(dados.comandaId)await validarComandaServico(tx,{comandaId:dados.comandaId,organizacaoId,clienteId:dados.clienteId,empresaId,usuarioId});
    const itens=await validarItensServico(tx,{empresaId,organizacaoId,itens:dados.itens});
    const inicio=new Date(),fim=calcularFim(inicio,itens);
    const profissionalId=await reservarCapacidade(tx,{organizacaoId,empresaId,petId:dados.petId,profissionalId:dados.profissionalId,inicio,fim,itemIds:itens.map(i=>i.item.id)});
    await validarReservas(tx,{empresaId,organizacaoId,clienteId:dados.clienteId,petId:dados.petId,itens,referencia:inicio});
    const agendamento=await tx.agendamentoBanhoTosa.create({data:{empresaId,clienteId:dados.clienteId,petId:dados.petId,profissionalId,inicio,fim,origem:"BALCAO",status:"CONFIRMADO",itens:{create:itens.map(i=>({itemCatalogoId:i.item.id,pacoteClienteItemId:i.pacoteClienteItemId,quantidade:i.quantidade,valorUnitario:i.item.precoVenda}))}}});
    return criarOrdemNoTx(tx,{empresaId,organizacaoId,usuarioId,dados:{...dados,profissionalId},agendamento});
  },{maxWait:10000,timeout:30000});
  return buscarOrdem({ empresaId, organizacaoId, id: ordemId });
}

export async function listarOrdens({ empresaId, organizacaoId, data, inicio: inicioParam, fim: fimParam, status }) {
  const { inicio, fim } = intervalo({ data, inicio: inicioParam, fim: fimParam });
  return prisma.ordemServicoBanhoTosa.findMany({
    where: {
      empresaId,
      empresa: { organizacaoId },
      entrada: { gte: inicio, lte: fim },
      ...waitingBookingFilter,
      ...(status ? { status } : {}),
    },
    orderBy: { entrada: "asc" },
    include: ordemInclude,
  });
}

export async function buscarOrdem({ empresaId, organizacaoId, id }) {
  const ordem = await prisma.ordemServicoBanhoTosa.findFirst({
    where: { id, empresaId, empresa: { organizacaoId } },
    include: { ...ordemInclude, checklistRegistro:{select:{dados:true}} },
  });
  if (!ordem) throw new Error("ORDEM_NAO_ENCONTRADA");
  const {checklistRegistro,...resto}=ordem;
  const ordemComChecklist={...resto,checklistEntrada:checklistRegistro?.dados||null};
  const ids = ordem.anexos.map(a => privateAttachmentId(a.url)).filter(Boolean);
  if (!ids.length) return ordemComChecklist;
  const arquivos = await prisma.arquivoPetRise.findMany({
    where: { ...attachmentScope(ordem, organizacaoId), id: { in: ids } },
    select: { id: true, nomeOriginal: true, mimeType: true, tamanhoBytes: true },
  });
  const byId = new Map(arquivos.map(a => [a.id, a]));
  return { ...ordemComChecklist, anexos: ordem.anexos.map(a => {
    const id = privateAttachmentId(a.url);
    if (!id) return a;
    const arquivo = byId.get(id);
    return { ...a, url: null, privado: true, arquivo: arquivo ? attachmentInfo(arquivo) : null };
  }) };
}

function attachmentScope(ordem, organizacaoId) {
  return { organizacaoId, empresaId: ordem.empresaId, clienteId: ordem.clienteId, petId: ordem.petId,
    tipo: "BANHO_TOSA", status: "ATIVO", privado: true,
    metadata: { path: ["ordemId"], equals: ordem.id } };
}
function attachmentInfo(a) {
  return { nomeOriginal: a.nomeOriginal, mimeType: a.mimeType, tamanhoBytes: String(a.tamanhoBytes ?? 0) };
}

const transicoes = {
  AGUARDANDO: ["EM_BANHO", "EM_TOSA", "FINALIZADO", "AGUARDANDO_RETIRADA", "CANCELADO"],
  EM_BANHO: ["EM_SECAGEM", "EM_TOSA", "FINALIZADO", "AGUARDANDO_RETIRADA", "CANCELADO"],
  EM_SECAGEM: ["EM_TOSA", "FINALIZADO", "AGUARDANDO_RETIRADA", "CANCELADO"],
  EM_TOSA: ["FINALIZADO", "AGUARDANDO_RETIRADA", "CANCELADO"],
  FINALIZADO: ["AGUARDANDO_RETIRADA", "ENTREGUE"],
  AGUARDANDO_RETIRADA: ["ENTREGUE"],
  ENTREGUE: [],
  CANCELADO: [],
};

export async function atualizarStatusOrdem({ empresaId, organizacaoId, usuarioId, id, dados }) {
  return prisma.$transaction(async (tx) => {
    await lockAgenda(tx,organizacaoId);
    await tx.$queryRaw`SELECT "id" FROM "ordens_servico_banho_tosa" WHERE "id"=${id} AND "empresaId"=${empresaId} FOR UPDATE`;
    const atual = await tx.ordemServicoBanhoTosa.findFirst({
      where: { id, empresaId, empresa: { organizacaoId } },
      include: { agendamento: true },
    });
    if (!atual) throw new Error("ORDEM_NAO_ENCONTRADA");
    if(atual.agendamento&&bookingPending.includes(atual.agendamento.status))throw Error("CHECKIN_OBRIGATORIO");
    if (dados.status !== atual.status && !transicoes[atual.status]?.includes(dados.status)) throw new Error("TRANSICAO_STATUS_INVALIDA");

    if(dados.status==="CANCELADO"&&atual.status==="CANCELADO")return atual;
    if (dados.status === "CANCELADO" && atual.status !== "CANCELADO") {
      // Never undo a paid/processing portal reservation through the operational OS.
      if(atual.agendamentoId&&(atual.agendamento?.pagamentoConfirmadoEm||await tx.transacaoOnline.count({where:{agendamentoBanhoTosaId:atual.agendamentoId,status:{in:["APROVADO","PROCESSANDO"]}}})))throw Error("CANCELAMENTO_EXIGE_REEMBOLSO");
      // Same command lock as checkout/conversion; do not mutate its snapshot.
      if(atual.comandaId){
        await tx.$queryRaw`SELECT "id" FROM "comandas" WHERE "id"=${atual.comandaId} AND "organizacaoId"=${organizacaoId} FOR UPDATE`;
        const comanda=await tx.comanda.findFirst({where:{id:atual.comandaId,organizacaoId},select:{status:true,rascunhoUnificado:true,vendas:{select:{id:true}},reservasFechamento:{where:{status:"RESERVADA"},select:{id:true}}}});
        if(!comanda||comanda.rascunhoUnificado||comanda.status!=="ABERTA"||comanda.reservasFechamento.length)throw Error("COMANDA_VINCULO_INDISPONIVEL");
        if(comanda.vendas.length)throw Error("ORDEM_JA_FATURADA");
      }
      const itens = await tx.ordemServicoBanhoTosaItem.findMany({
        where: { ordemId: id },
        include: { comandaItem: true, pacoteClienteItem: { include: { pacoteCliente: true } } },
      });

      const faturado = itens.some((item) => item.comandaItem?.status === "FATURADO");
      if (faturado) throw new Error("ORDEM_JA_FATURADA");

      await travarPacotesDeCreditos(tx,{empresaId,organizacaoId,itemIds:itens.map(i=>i.pacoteClienteItemId)});
      for (const item of itens) {
        if(item.creditoPendente)await tx.ordemServicoBanhoTosaItem.update({where:{id:item.id},data:{creditoPendente:false}});
        if (item.comandaItemId && item.comandaItem?.status === "ATIVO") {
          await tx.comandaItem.update({ where: { id: item.comandaItemId }, data: { status: "CANCELADO" } });
        }

        if (item.viaPacote && item.pacoteClienteItemId) {
          await lockPacotePorItem(tx,{itemId:item.pacoteClienteItemId,organizacaoId,empresaId});
          const consumo = await tx.consumoPacote.findFirst({
            where: { origemTipo: "BANHO_TOSA_OS_ITEM", origemId: item.id, pacoteClienteItemId: item.pacoteClienteItemId },
          });
          if (consumo) {
            await tx.pacoteClienteItem.update({
              where: { id: item.pacoteClienteItemId },
              data: { quantidadeConsumida: { decrement: consumo.quantidade } },
            });
            await tx.consumoPacote.delete({ where: { id: consumo.id } });

            const pacote = await tx.pacoteCliente.findUnique({where:{id:item.pacoteClienteItem.pacoteClienteId}});
            if (pacote?.status === "ESGOTADO") {
              const hoje = new Date();
              const fim = pacote.fimValidade
                ? new Date(`${pacote.fimValidade.toISOString().slice(0, 10)}T23:59:59.999Z`)
                : null;
              await tx.pacoteCliente.update({
                where: { id: pacote.id },
                data: { status: fim && hoje > fim ? "EXPIRADO" : "ATIVO" },
              });
            }
          }
        }
      }
    }

    if(["FINALIZADO","AGUARDANDO_RETIRADA","ENTREGUE"].includes(dados.status)){
      // Os insumos são baixados somente na primeira conclusão. Se houver uso de
      // pacote, registrar a parte contratada da receita e manter a baixa física.
      if(!["FINALIZADO","AGUARDANDO_RETIRADA","ENTREGUE"].includes(atual.status)){
        const servicos=await tx.ordemServicoBanhoTosaItem.findMany({where:{ordemId:id,itemCatalogo:{servico:{insumos:{some:{}}}}},include:{comandaItem:true,pacoteClienteItem:{include:{pacoteCliente:{include:{itens:true}}}}}});
        for(const linha of servicos){
          const pacote=linha.pacoteClienteItem?.pacoteCliente;
          const creditos=pacote?.itens.reduce((sum,credit)=>sum+numero(credit.quantidadeTotal),0)||0;
          const previsto=pacote&&creditos>0?numero(pacote.valorPacote)*numero(linha.quantidade)/creditos:linha.comandaItem?numero(linha.comandaItem.valorTotal):0;
          await executarServicoComInsumos(tx,{empresaId,usuarioId,itemCatalogoId:linha.itemCatalogoId,quantidade:numero(linha.quantidade),origemTipo:"BANHO_TOSA_OS_ITEM",origemId:linha.id,comandaItemId:linha.comandaItemId,pacoteClienteId:pacote?.id||null,valorPrevisto:previsto});
        }
      }
      const pendentes=await tx.ordemServicoBanhoTosaItem.findMany({where:{ordemId:id,creditoPendente:true}});
      await validarReservas(tx,{empresaId,organizacaoId,clienteId:atual.clienteId,petId:atual.petId,itens:pendentes,referencia:new Date(),ignorarOrdemId:id});
      for(const item of pendentes){
        await consumirCreditoNoTx(tx,{empresaId,organizacaoId,usuarioId,clienteId:atual.clienteId,petId:atual.petId,itemCatalogoId:item.itemCatalogoId,pacoteClienteItemId:item.pacoteClienteItemId,quantidade:numero(item.quantidade),ordemItemId:item.id,ignorarOrdemId:id});
        await tx.ordemServicoBanhoTosaItem.update({where:{id:item.id},data:{creditoPendente:false}});
      }
    }
    const ordem = await tx.ordemServicoBanhoTosa.update({
      where: { id },
      data: {
        status: dados.status,
        ...(Object.prototype.hasOwnProperty.call(dados, "observacoesSaida") ? { observacoesSaida: dados.observacoesSaida || null } : {}),
        ...(dados.status === "ENTREGUE" ? { saida: new Date() } : {}),
      },
    });

    if (atual.agendamentoId && dados.status === "ENTREGUE") {
      await tx.agendamentoBanhoTosa.update({ where: { id: atual.agendamentoId }, data: { status: "CONCLUIDO" } });
    }
    if (atual.agendamentoId && dados.status === "CANCELADO") {
      await tx.transacaoOnline.updateMany({where:{agendamentoBanhoTosaId:atual.agendamentoId,status:"PENDENTE"},data:{status:"CANCELADO",canceladoEm:new Date()}});
      await tx.agendamentoBanhoTosa.update({ where: { id: atual.agendamentoId }, data: { status: "CANCELADO",reservaExpiraEm:null } });
    }
    if(["ENTREGUE","CANCELADO"].includes(dados.status))await encerrarComandaOperacional(tx,{comandaId:atual.comandaId,organizacaoId});
    return ordem;
  }).then(() => buscarOrdem({ empresaId, organizacaoId, id }));
}

export async function buscarFicha({ organizacaoId, petId }) {
  const pet = await prisma.pet.findFirst({ where: { id: petId, cliente: { organizacaoId }, ativo: true } });
  if (!pet) throw new Error("PET_NAO_ENCONTRADO");
  return prisma.fichaBanhoTosaPet.findUnique({ where: { petId } });
}

export async function salvarFicha({ organizacaoId, petId, dados }) {
  const pet = await prisma.pet.findFirst({ where: { id: petId, cliente: { organizacaoId }, ativo: true } });
  if (!pet) throw new Error("PET_NAO_ENCONTRADO");
  return prisma.fichaBanhoTosaPet.upsert({
    where: { petId },
    update: dados,
    create: { petId, ...dados },
  });
}

export async function adicionarAnexo({ empresaId, organizacaoId, ordemId, dados }) {
  await buscarOrdem({ empresaId, organizacaoId, id: ordemId });
  return prisma.anexoBanhoTosa.create({ data: { ordemId, tipo: dados.tipo, url: dados.url, legenda: dados.legenda || null } });
}

export async function uploadAnexo({ empresaId, organizacaoId, usuarioId, ordemId, dados }) {
  const ordem = await buscarOrdem({ empresaId, organizacaoId, id: ordemId });
  validateAttachmentContent(dados);
  const arquivo = await uploadArquivo({ organizacaoId, empresaId, usuarioId, data: {
    tipo: "BANHO_TOSA", nomeOriginal: dados.nomeOriginal, mimeType: dados.mimeType, base64: dados.base64,
    clienteId: ordem.clienteId, petId: ordem.petId, metadata: { origem: "OS_BANHO_TOSA", ordemId },
  } });
  try {
    const anexo = await prisma.anexoBanhoTosa.create({ data: { ordemId, tipo: dados.tipo,
      url: PRIVATE_ATTACHMENT_PREFIX + arquivo.id, legenda: dados.legenda || null } });
    return { ...anexo, url: null, privado: true, arquivo: attachmentInfo(arquivo) };
  } catch (error) {
    try { await excluirArquivo({ organizacaoId, id: arquivo.id, internoOS: true }); }
    catch { console.error("Falha na compensação de anexo da OS", arquivo.id); }
    throw error;
  }
}

export async function urlAnexo({ empresaId, organizacaoId, ordemId, anexoId }) {
  const anexo = await prisma.anexoBanhoTosa.findFirst({
    where: { id: anexoId, ordemId, ordem: { empresaId, empresa: { organizacaoId } } },
    include: { ordem: true },
  });
  const id = privateAttachmentId(anexo?.url);
  if (!id) throw new Error("ANEXO_NAO_ENCONTRADO");
  const arquivo = await prisma.arquivoPetRise.findFirst({ where: { ...attachmentScope(anexo.ordem, organizacaoId), id } });
  if (!arquivo) throw new Error("ANEXO_NAO_ENCONTRADO");
  return presignObject({ key: arquivo.chave, method: "GET", expiresIn: 300 });
}

export async function removerAnexo({ empresaId, organizacaoId, ordemId, anexoId }) {
  return prisma.$transaction(async tx => {
    const anexo = await tx.anexoBanhoTosa.findFirst({
      where: { id: anexoId, ordemId, ordem: { empresaId, empresa: { organizacaoId } } },
      include: { ordem: true },
    });
    if (!anexo) throw new Error("ANEXO_NAO_ENCONTRADO");
    const id = privateAttachmentId(anexo.url);
    if (id) await tx.arquivoPetRise.updateMany({ where: { ...attachmentScope(anexo.ordem, organizacaoId), id },
      data: { status: "EXCLUIDO", excluidoEm: new Date() } });
    await tx.anexoBanhoTosa.delete({ where: { id: anexoId } });
    return true;
  });
}

/** Per-pet grooming records scoped to the selected establishment. */
export async function resumoPet({empresaId,organizacaoId,petId}){
 const pet=await prisma.pet.findFirst({where:{id:petId,cliente:{organizacaoId},ativo:true},select:{id:true}});
 if(!pet)throw new Error("PET_NAO_ENCONTRADO");
 const [ordens,pacotes,agendamentos]=await Promise.all([
  prisma.ordemServicoBanhoTosa.findMany({where:{petId,empresaId},orderBy:{entrada:"desc"},take:30,select:{id:true,numero:true,status:true,entrada:true,saida:true,itens:{select:{itemCatalogo:{select:{nome:true}}}}}}),
  prisma.pacoteCliente.findMany({where:{petId,empresaId,status:"ATIVO"},orderBy:{createdAt:"desc"},take:30,select:{id:true,nome:true,status:true,inicioValidade:true,fimValidade:true,itens:{select:{quantidadeTotal:true,quantidadeConsumida:true,itemCatalogo:{select:{nome:true}}}}}}),
  prisma.agendamentoBanhoTosa.findMany({where:{petId,empresaId},orderBy:{inicio:"desc"},take:40,select:{id:true,inicio:true,fim:true,status:true}}),
 ]);
 return {ordens,pacotes:pacotes.map(p=>({...p,itens:p.itens.map(i=>({nome:i.itemCatalogo.nome,total:Number(i.quantidadeTotal),consumida:Number(i.quantidadeConsumida)}))})),agendamentos};
}



/** Permanent per-order snapshots, paginated rather than limited to recent services. */
export async function historicoChecklists({empresaId,organizacaoId,petId,pagina=1}){
 const pet=await prisma.pet.findFirst({where:{id:petId,cliente:{organizacaoId}},select:{id:true}});
 if(!pet)throw Error("PET_NAO_ENCONTRADO");
 const where={petId,empresaId,empresa:{organizacaoId},checklistRegistro:{isNot:null}};
 const limit=15;
 const page=Math.min(Math.max(Number.isSafeInteger(pagina)?pagina:1,1),100000);
 const [dados,total]=await Promise.all([
  prisma.ordemServicoBanhoTosa.findMany({where,orderBy:[{entrada:"desc"},{id:"desc"}],skip:(page-1)*limit,take:limit,select:{id:true,numero:true,entrada:true,status:true,checklistRegistro:{select:{dados:true}}}}),
  prisma.ordemServicoBanhoTosa.count({where}),
 ]);
 return {dados:dados.map(({checklistRegistro,...ordem})=>({...ordem,checklistEntrada:checklistRegistro.dados})),total,pagina:page,limite:limit};
}

