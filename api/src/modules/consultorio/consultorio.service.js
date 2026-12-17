import prisma from "../../config/prisma.js";
import { assertClinicalRevision } from "./clinical-record.js";
import { validarComandaServico } from "../pdv/pdv-comanda-vinculo-servico.js";
import {travarUnidadesProdutos} from "../catalogo/catalogo-unidade.service.js";
import {periodoAtendimento,fimHorarioClinico,reservarHorarioClinico} from "./consultorio-agenda.js";
import {validarQuantidadeClinica,exigirAtendimentoNaoCancelado,exigirLoteDoProduto} from "./consultorio-integridade.js";

function n(value) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

async function validarAtendimento(tx, { id, empresaId, organizacaoId, include = {},lock=false }) {
  if(lock)await tx.$queryRaw`SELECT "id" FROM "atendimentos_clinicos" WHERE "id"=${id} AND "empresaId"=${empresaId} FOR UPDATE`;
  const atendimento = await tx.atendimentoClinico.findFirst({
    where: {
      id,
      empresaId,
      empresa: { organizacaoId },
    },
    include,
  });
  if (!atendimento) throw new Error("ATENDIMENTO_NAO_ENCONTRADO");
  return atendimento;
}

async function validarClientePet(tx, { organizacaoId, clienteId, petId }) {
  const cliente = await tx.cliente.findFirst({
    where: { id: clienteId, organizacaoId, ativo: true },
    select: { id: true, nome: true },
  });
  if (!cliente) throw new Error("CLIENTE_NAO_ENCONTRADO");

  const pet = await tx.pet.findFirst({
    where: { id: petId, clienteId, ativo: true, cliente: { organizacaoId } },
    select: { id: true, nome: true },
  });
  if (!pet) throw new Error("PET_NAO_ENCONTRADO");
  return { cliente, pet };
}

async function validarItem(tx, { empresaId, organizacaoId, itemCatalogoId }) {
  if (!itemCatalogoId) return null;
  await travarUnidadesProdutos(tx, [itemCatalogoId]);
  const item = await tx.itemCatalogo.findFirst({
    where: { id: itemCatalogoId, empresaId, ativo: true, empresa: { organizacaoId } },
    include: { produto: { include: { estoque: true, lotes: true } }, servico: true },
  });
  if (!item) throw new Error("ITEM_NAO_ENCONTRADO");
  return item;
}

async function garantirComanda(tx, atendimento, { organizacaoId, usuarioId }) {
  if (atendimento.comandaId) {
    return validarComandaServico(tx, { comandaId: atendimento.comandaId, organizacaoId, clienteId: atendimento.clienteId, empresaId: atendimento.empresaId, usuarioId, exigirPdv: false });
  }

  const tutor=await tx.cliente.findUnique({where:{id:atendimento.clienteId},select:{organizacaoId:true}});
  if(!tutor)throw new Error("CLIENTE_NAO_ENCONTRADO");
  const comanda = await tx.comanda.create({
    data: {
      organizacaoId: tutor.organizacaoId,
      empresaOrigemId: atendimento.empresaId,
      clienteId: atendimento.clienteId,
      observacoes: `Comanda do atendimento clínico ${atendimento.id}`,
    },
  });
  await tx.atendimentoClinico.update({ where: { id: atendimento.id }, data: { comandaId: comanda.id } });
  atendimento.comandaId = comanda.id;
  return comanda;
}

async function criarProcedimentoNoTx(tx, { atendimento, empresaId, organizacaoId, usuarioId, itemCatalogoId, quantidade = 1, observacoes, lancarComanda = true }) {
  exigirAtendimentoNaoCancelado(atendimento);
  const comanda = lancarComanda ? await garantirComanda(tx, atendimento, { organizacaoId, usuarioId }) : null;
  const item = await validarItem(tx, { empresaId, organizacaoId, itemCatalogoId });
  const qtd = validarQuantidadeClinica(item, quantidade);

  const procedimento = await tx.procedimentoClinico.create({
    data: {
      atendimentoId: atendimento.id,
      itemCatalogoId: item.id,
      quantidade: qtd,
      valorUnitario: item.precoVenda,
      observacoes: observacoes || null,
    },
  });

  if (!lancarComanda) return procedimento;

  const valorTotal = Math.round((n(item.precoVenda) * qtd + Number.EPSILON) * 100) / 100;
  const comandaItem = await tx.comandaItem.create({
    data: {
      comandaId: comanda.id,
      empresaId,
      itemCatalogoId: item.id,
      petId: atendimento.petId,
      descricao: item.nome,
      quantidade: qtd,
      valorUnitario: item.precoVenda,
      desconto: 0,
      valorTotal,
      origemTipo: "PROCEDIMENTO_CLINICO",
      origemId: procedimento.id,
    },
  });

  return tx.procedimentoClinico.update({
    where: { id: procedimento.id },
    data: { comandaItemId: comandaItem.id },
  });
}

async function consumirEstoqueClinico(tx, { empresaId, usuarioId, item, loteProdutoId, quantidade, origemTipo, origemId }) {
  if (!item?.produto?.controlaEstoque) throw new Error("ITEM_NAO_CONTROLA_ESTOQUE");
  const produto = item.produto;
  const qtd = validarQuantidadeClinica(item, quantidade);
  // Saldo e lote são lidos sob lock antes de calcular o lançamento auditado.
  await tx.$queryRaw`SELECT "id" FROM "estoque_saldos" WHERE "produtoId"=${produto.id} FOR UPDATE`;
  await tx.$queryRaw`SELECT "id" FROM "lotes_produtos" WHERE "produtoId"=${produto.id} ORDER BY "id" FOR UPDATE`;

  let lote = null;
  if (produto.controlaLote) {
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    if (loteProdutoId) {
      lote = await tx.loteProduto.findFirst({
        where: { id: loteProdutoId, produtoId: produto.id, OR: [{dataValidade:null},{dataValidade:{gte:hoje}}] },
      });
    } else {
      lote = await tx.loteProduto.findFirst({
        where: {
          produtoId: produto.id,
          quantidadeAtual: { gte: qtd },
          OR: [{ dataValidade: null }, { dataValidade: { gte: hoje } }],
        },
        orderBy: [{ dataValidade: "asc" }, { createdAt: "asc" }],
      });
    }
    if (!lote || n(lote.quantidadeAtual) + 0.0001 < qtd) throw new Error("ESTOQUE_INSUFICIENTE");
  }

  const saldo = await tx.estoqueSaldo.findUnique({ where: { produtoId: produto.id } });
  const saldoAnterior = n(saldo?.quantidade);
  const saldoPosterior = saldoAnterior - qtd;
  if (saldoPosterior < -0.0001) throw new Error("ESTOQUE_INSUFICIENTE");

  await tx.estoqueSaldo.upsert({
    where: { produtoId: produto.id },
    update: { quantidade: saldoPosterior },
    create: { produtoId: produto.id, quantidade: saldoPosterior },
  });

  if (lote) {
    await tx.loteProduto.update({
      where: { id: lote.id },
      data: { quantidadeAtual: n(lote.quantidadeAtual) - qtd },
    });
  }

  await tx.movimentacaoEstoque.create({
    data: {
      empresaId,
      produtoId: produto.id,
      loteId: lote?.id || null,
      usuarioId,
      tipo: "CONSUMO_INTERNO",
      quantidade: qtd,
      saldoAnterior,
      saldoPosterior,
      custoUnitario: produto.custoMedio,
      origemTipo,
      origemId,
      observacao: `Consumo clínico: ${item.nome}`,
    },
  });

  return lote;
}

const atendimentoInclude = empresaId => ({
  cliente: { select: { id: true, nome: true, telefone: true, whatsapp: true } },
  pet: {
    include: {
      especie: { select: { id: true, nome: true } },
      raca: { select: { id: true, nome: true } },
      pesos: { orderBy: { data: "desc" }, take: 5 },
    },
  },
  veterinario: { select: { id: true, nome: true, email: true } },
  // O prontuário não concede acesso a dados financeiros de outro CNPJ.
  itemAgendado: { select: { id:true,nome:true,precoVenda:true,ativo:true } },
  comanda: {
    select: {
      id:true,numero:true,status:true,
      itens: { where: { empresaId, status: { not: "CANCELADO" } }, include: { itemCatalogo: true } },
      vendas: { where: { empresaId }, select: { id: true, numero: true, status: true, valorTotal: true } },
    },
  },
  prescricoes: { include: { veterinario: { select: { id: true, nome: true } }, itens: { include: { itemCatalogo: { select: { id: true, nome: true } } } } }, orderBy: { emitidaEm: "desc" } },
  vacinas: { include: { itemCatalogo: { select: { id: true, nome: true } }, loteProduto: true }, orderBy: { aplicadaEm: "desc" } },
  vermifugacoes: { include: { itemCatalogo: { select: { id: true, nome: true } }, loteProduto: true }, orderBy: { aplicadaEm: "desc" } },
  exames: { include: { itemCatalogo: { select: { id: true, nome: true } } }, orderBy: { solicitadoEm: "desc" } },
  procedimentos: { include: { itemCatalogo: { select: { id: true, nome: true, tipo: true } }, comandaItem: true }, orderBy: { realizadoEm: "desc" } },
  documentos: { orderBy: { emitidoEm: "desc" } },
});

export async function resumo({ empresaId, inicio, fim }) {
  const periodo = periodoAtendimento(inicio, fim);
  const base = { empresaId, ...periodo };
  const [aguardando, emAtendimento, finalizados, cancelados, total] = await Promise.all([
    prisma.atendimentoClinico.count({ where: { ...base, status: "AGUARDANDO" } }),
    prisma.atendimentoClinico.count({ where: { ...base, status: "EM_ATENDIMENTO" } }),
    prisma.atendimentoClinico.count({ where: { ...base, status: "FINALIZADO" } }),
    prisma.atendimentoClinico.count({ where: { ...base, status: "CANCELADO" } }),
    prisma.atendimentoClinico.count({ where: base }),
  ]);
  return { aguardando, emAtendimento, finalizados, cancelados, total };
}

export async function listarAtendimentos({ empresaId, organizacaoId, busca, status, inicio, fim }) {
  return prisma.atendimentoClinico.findMany({
    where: {
      empresaId,
      empresa: { organizacaoId },
      ...(status ? { status } : {}),
      AND: [periodoAtendimento(inicio, fim), ...(busca ? [{
        OR: [
          { cliente: { nome: { contains: busca, mode: "insensitive" } } },
          { pet: { nome: { contains: busca, mode: "insensitive" } } },
          { queixaPrincipal: { contains: busca, mode: "insensitive" } },
        ],
      }] : [])],
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 150,
    include: {
      cliente: { select: { id: true, nome: true, telefone: true } },
      pet: { include: { especie: { select: { nome: true } }, raca: { select: { nome: true } } } },
      veterinario: { select: { id: true, nome: true } },
      comanda: { select: { id: true, numero: true, status: true } },
      itemAgendado: { select: { id:true,nome:true } },
      _count: { select: { prescricoes: true, exames: true, vacinas: true, procedimentos: true } },
    },
  });
}

export async function criarAtendimento({ empresaId, organizacaoId, usuarioId, dados }) {
  // Mantemos dentro da transação apenas as escritas que precisam ser atômicas.
  // A leitura completa do prontuário fica fora dela para reduzir o tempo de lock
  // e evitar expiração da transação em bancos remotos (ex.: Railway).
  const atendimentoId = await prisma.$transaction(
    async (tx) => {
      await validarClientePet(tx, { organizacaoId, clienteId: dados.clienteId, petId: dados.petId });

      if (dados.comandaId) await validarComandaServico(tx, { comandaId: dados.comandaId, organizacaoId, clienteId: dados.clienteId, empresaId, usuarioId });
      const agendadoPara = dados.agendadoPara ? new Date(dados.agendadoPara) : null;
      const itemConsulta = dados.itemConsultaId ? await validarItem(tx,{empresaId,organizacaoId,itemCatalogoId:dados.itemConsultaId}) : null;
      if(itemConsulta && itemConsulta.tipo!=="SERVICO") throw Error("ITEM_DEVE_SER_SERVICO");
      const agendamentoFim = agendadoPara ? fimHorarioClinico(agendadoPara,itemConsulta?.servico?.duracaoMinutos) : null;
      if(agendadoPara) await reservarHorarioClinico(tx,{empresaId,inicio:agendadoPara,fim:agendamentoFim});

      const atendimento = await tx.atendimentoClinico.create({
        data: {
          empresaId,
          clienteId: dados.clienteId,
          comandaId: dados.comandaId || null,
          petId: dados.petId,
          queixaPrincipal: dados.queixaPrincipal || null,
          agendadoPara,
          agendamentoFim,
        },
      });

      if (dados.peso) {
        await tx.petPeso.create({
          data: {
            petId: dados.petId,
            peso: dados.peso,
            origem: "CONSULTORIO",
            observacao: `Atendimento ${atendimento.id}`,
          },
        });
      }

      if (dados.itemConsultaId) {
        await criarProcedimentoNoTx(tx, {
          atendimento,
          empresaId,
          organizacaoId,
          usuarioId,
          itemCatalogoId: dados.itemConsultaId,
          quantidade: 1,
          observacoes: "Consulta veterinária",
          lancarComanda: dados.lancarComanda !== false,
        });
      }

      return atendimento.id;
    },
    { maxWait: 10_000, timeout: 30_000 }
  );

  return prisma.atendimentoClinico.findUnique({
    where: { id: atendimentoId },
    include: atendimentoInclude(empresaId),
  });
}

export async function buscarAtendimento({ empresaId, organizacaoId, id }) {
  const atendimento=await validarAtendimento(prisma, { id, empresaId, organizacaoId, include: atendimentoInclude(empresaId) });
  const pesoAtendimento=await prisma.petPeso.findFirst({where:{petId:atendimento.petId,origem:"CONSULTORIO",observacao:`Atendimento ${id}`},orderBy:[{data:"desc"},{id:"desc"}],select:{peso:true,data:true}});
  return {...atendimento,pesoAtendimento};
}

async function atualizarProntuarioNoTx(tx, atual, dados) {
  const { peso, agendadoPara, versaoProntuario, ...campos } = dados;
  assertClinicalRevision(atual, versaoProntuario);
  const update = {};
  for (const [chave, valor] of Object.entries(campos)) if (valor !== undefined) update[chave] = valor;
  if(agendadoPara !== undefined) {
    if(atual.status!=="AGUARDANDO")throw Error("ATENDIMENTO_ENCERRADO");
    const inicio=agendadoPara?new Date(agendadoPara):null;
    const duracao=atual.agendamentoFim&&atual.agendadoPara?(atual.agendamentoFim-atual.agendadoPara)/60_000:30;
    const fim=inicio?fimHorarioClinico(inicio,duracao):null;
    if(inicio)await reservarHorarioClinico(tx,{empresaId:atual.empresaId,inicio,fim,ignorarId:atual.id});
    update.agendadoPara=inicio;update.agendamentoFim=fim;
  }
  if (Object.keys(update).length || peso) await tx.atendimentoClinico.update({ where: { id:atual.id }, data: {...update,updatedAt:new Date(Math.max(Date.now(),atual.updatedAt.getTime()+1))} });
  if (peso) await tx.petPeso.create({ data: { petId: atual.petId, peso, origem: "CONSULTORIO", observacao: `Atendimento ${atual.id}` } });
}

export async function atualizarAtendimento({ empresaId, organizacaoId, id, dados }) {
  return prisma.$transaction(async (tx) => {
    const atual = await validarAtendimento(tx, { id, empresaId, organizacaoId, lock:true });
    await atualizarProntuarioNoTx(tx,atual,dados);
    return tx.atendimentoClinico.findUnique({ where: { id }, include: atendimentoInclude(empresaId) });
  });
}

export async function iniciarAtendimento({ empresaId, organizacaoId, usuarioId, id }) {
  return prisma.$transaction(async (tx) => {
    const atendimento = await validarAtendimento(tx, { id, empresaId, organizacaoId, lock:true });
    if (atendimento.status === "EM_ATENDIMENTO")
      return tx.atendimentoClinico.findUnique({where:{id},include:atendimentoInclude(empresaId)});
    if (atendimento.status !== "AGUARDANDO") throw Error("ATENDIMENTO_ENCERRADO");
    // Portal registra apenas a reserva. Na primeira entrada, materializar o
    // serviço agendado, sem cobrar duas vezes se o operador já o registrou.
    if(atendimento.itemAgendadoId){
      const existente=await tx.procedimentoClinico.findFirst({where:{atendimentoId:id,itemCatalogoId:atendimento.itemAgendadoId},select:{id:true}});
      if(!existente){
        const agendado=await validarItem(tx,{empresaId,organizacaoId,itemCatalogoId:atendimento.itemAgendadoId});
        if(agendado.tipo!=="SERVICO")throw Error("ITEM_DEVE_SER_SERVICO");
        await criarProcedimentoNoTx(tx,{atendimento,empresaId,organizacaoId,usuarioId,itemCatalogoId:atendimento.itemAgendadoId,quantidade:1,observacoes:"Serviço agendado pelo portal",lancarComanda:true});
      }
    }
    return tx.atendimentoClinico.update({
      where: { id },
      data: { status: "EM_ATENDIMENTO", veterinarioId: usuarioId, iniciadoEm: atendimento.iniciadoEm || new Date() },
      include: atendimentoInclude(empresaId),
    });
  },{maxWait:10000,timeout:30000});
}

export async function finalizarAtendimento({ empresaId, organizacaoId, usuarioId, id, dados = {} }) {
  return prisma.$transaction(async (tx) => {
    const atendimento = await validarAtendimento(tx, { id, empresaId, organizacaoId, lock:true });
    if(atendimento.status==="FINALIZADO")return tx.atendimentoClinico.findUnique({where:{id},include:atendimentoInclude(empresaId)});
    exigirAtendimentoNaoCancelado(atendimento);
    if (atendimento.status !== "EM_ATENDIMENTO") throw Error("ATENDIMENTO_NAO_INICIADO");
    // Salvar as alterações da ficha e encerrá-la na MESMA transação.
    await atualizarProntuarioNoTx(tx,atendimento,dados);
    return tx.atendimentoClinico.update({
      where: { id },
      data: { status: "FINALIZADO", veterinarioId: atendimento.veterinarioId || usuarioId, iniciadoEm: atendimento.iniciadoEm || new Date(), finalizadoEm: new Date() },
      include: atendimentoInclude(empresaId),
    });
  });
}

export async function cancelarAtendimento({ empresaId, organizacaoId, id }) {
  return prisma.$transaction(async tx=>{
    const atendimento=await validarAtendimento(tx,{id,empresaId,organizacaoId,lock:true});
    if(atendimento.status==="CANCELADO")return tx.atendimentoClinico.findUnique({where:{id},include:atendimentoInclude(empresaId)});
    // Desistência simples apenas antes de iniciar e sem cobrança/atividade clínica.
    // Não apagar uma consulta executada, consumir/repor estoque ou estornar dinheiro.
    if(atendimento.status!=="AGUARDANDO"||atendimento.comandaId||atendimento.registroClinico?.children?.length)throw Error("CANCELAMENTO_CLINICO_REQUER_CONFERENCIA");
    if(await tx.arquivoPetRise.count({where:{organizacaoId,empresaId,petId:atendimento.petId,clienteId:atendimento.clienteId,tipo:"CLINICO",status:"ATIVO",AND:[{metadata:{path:["origem"],equals:"ATENDIMENTO_CLINICO"}},{metadata:{path:["atendimentoId"],equals:id}}]}}))throw Error("CANCELAMENTO_CLINICO_REQUER_CONFERENCIA");
    const registros=await tx.atendimentoClinico.findUnique({where:{id},select:{_count:{select:{procedimentos:true,vacinas:true,vermifugacoes:true,prescricoes:true,exames:true,documentos:true}}}});
    if(Object.values(registros._count).some(q=>q>0))throw Error("CANCELAMENTO_CLINICO_REQUER_CONFERENCIA");
    return tx.atendimentoClinico.update({where:{id},data:{status:"CANCELADO",canceladoEm:new Date()},include:atendimentoInclude(empresaId)});
  });
}

export async function criarPrescricao({ empresaId, organizacaoId, usuarioId, atendimentoId, dados }) {
  return prisma.$transaction(async (tx) => {
    exigirAtendimentoNaoCancelado(await validarAtendimento(tx, { id: atendimentoId, empresaId, organizacaoId, lock:true }));
    for (const item of dados.itens) {
      if (item.itemCatalogoId) {
        const catalogo = await validarItem(tx, { empresaId, organizacaoId, itemCatalogoId: item.itemCatalogoId });
        if (catalogo.tipo !== "PRODUTO") throw new Error("ITEM_DEVE_SER_PRODUTO");
      }
    }
    return tx.prescricaoClinica.create({
      data: {
        atendimentoId,
        veterinarioId: usuarioId,
        orientacoes: dados.orientacoes || null,
        itens: { create: dados.itens.map((item) => ({
          itemCatalogoId: item.itemCatalogoId || null,
          medicamento: item.medicamento,
          concentracao: item.concentracao || null,
          dose: item.dose || null,
          via: item.via || null,
          frequencia: item.frequencia || null,
          duracao: item.duracao || null,
          quantidade: item.quantidade || null,
          orientacao: item.orientacao || null,
        })) },
      },
      include: { veterinario: { select: { id: true, nome: true } }, itens: { include: { itemCatalogo: true } } },
    });
  });
}

export async function aplicarVacina({ empresaId, organizacaoId, usuarioId, atendimentoId, dados }) {
  return prisma.$transaction(async (tx) => {
    const atendimento = await validarAtendimento(tx, { id: atendimentoId, empresaId, organizacaoId, lock:true });
    exigirAtendimentoNaoCancelado(atendimento);
    const item = dados.itemCatalogoId ? await validarItem(tx, { empresaId, organizacaoId, itemCatalogoId: dados.itemCatalogoId }) : null;
    if (item && item.tipo !== "PRODUTO") throw new Error("ITEM_DEVE_SER_PRODUTO");
    exigirLoteDoProduto(item,dados.loteProdutoId);
    const aplicacao = await tx.vacinaAplicacao.create({
      data: {
        atendimentoId,
        petId: atendimento.petId,
        itemCatalogoId: dados.itemCatalogoId || null,
        loteProdutoId: dados.loteProdutoId || null,
        nomeVacina: dados.nomeVacina,
        fabricante: dados.fabricante || null,
        numeroLote: dados.numeroLote || null,
        dataValidade: dados.dataValidade ? new Date(`${dados.dataValidade}T00:00:00.000Z`) : null,
        dose: dados.dose || null,
        via: dados.via || null,
        local: dados.local || null,
        aplicadaEm: dados.aplicadaEm ? new Date(dados.aplicadaEm) : new Date(),
        proximaDose: dados.proximaDose ? new Date(`${dados.proximaDose}T00:00:00.000Z`) : null,
        observacoes: dados.observacoes || null,
      },
    });
    if (dados.consumirEstoque) {
      if (!item) throw new Error("ITEM_ESTOQUE_OBRIGATORIO");
      const lote = await consumirEstoqueClinico(tx, { empresaId, usuarioId, item, loteProdutoId: dados.loteProdutoId, quantidade: dados.quantidadeEstoque, origemTipo: "VACINA_APLICACAO", origemId: aplicacao.id });
      if (lote) {
        await tx.vacinaAplicacao.update({
          where: { id: aplicacao.id },
          data: { loteProdutoId: lote.id, numeroLote: aplicacao.numeroLote || lote.numeroLote, dataValidade: aplicacao.dataValidade || lote.dataValidade },
        });
      }
    }
    return tx.vacinaAplicacao.findUnique({ where: { id: aplicacao.id }, include: { itemCatalogo: true, loteProduto: true } });
  });
}

export async function aplicarVermifugo({ empresaId, organizacaoId, usuarioId, atendimentoId, dados }) {
  return prisma.$transaction(async (tx) => {
    const atendimento = await validarAtendimento(tx, { id: atendimentoId, empresaId, organizacaoId, lock:true });
    exigirAtendimentoNaoCancelado(atendimento);
    const item = dados.itemCatalogoId ? await validarItem(tx, { empresaId, organizacaoId, itemCatalogoId: dados.itemCatalogoId }) : null;
    if (item && item.tipo !== "PRODUTO") throw new Error("ITEM_DEVE_SER_PRODUTO");
    exigirLoteDoProduto(item,dados.loteProdutoId);
    const aplicacao = await tx.vermifugacaoAplicacao.create({
      data: {
        atendimentoId,
        petId: atendimento.petId,
        itemCatalogoId: dados.itemCatalogoId || null,
        loteProdutoId: dados.loteProdutoId || null,
        produto: dados.produto,
        principioAtivo: dados.principioAtivo || null,
        dose: dados.dose || null,
        numeroLote: dados.numeroLote || null,
        dataValidade: dados.dataValidade ? new Date(`${dados.dataValidade}T00:00:00.000Z`) : null,
        aplicadaEm: dados.aplicadaEm ? new Date(dados.aplicadaEm) : new Date(),
        proximaDose: dados.proximaDose ? new Date(`${dados.proximaDose}T00:00:00.000Z`) : null,
        observacoes: dados.observacoes || null,
      },
    });
    if (dados.consumirEstoque) {
      if (!item) throw new Error("ITEM_ESTOQUE_OBRIGATORIO");
      const lote = await consumirEstoqueClinico(tx, { empresaId, usuarioId, item, loteProdutoId: dados.loteProdutoId, quantidade: dados.quantidadeEstoque, origemTipo: "VERMIFUGACAO_APLICACAO", origemId: aplicacao.id });
      if (lote) {
        await tx.vermifugacaoAplicacao.update({
          where: { id: aplicacao.id },
          data: { loteProdutoId: lote.id, numeroLote: aplicacao.numeroLote || lote.numeroLote, dataValidade: aplicacao.dataValidade || lote.dataValidade },
        });
      }
    }
    return tx.vermifugacaoAplicacao.findUnique({ where: { id: aplicacao.id }, include: { itemCatalogo: true, loteProduto: true } });
  });
}

export async function solicitarExame({ empresaId, organizacaoId, usuarioId, atendimentoId, dados }) {
  return prisma.$transaction(async (tx) => {
    const atendimento = await validarAtendimento(tx, { id: atendimentoId, empresaId, organizacaoId,lock:true });
    exigirAtendimentoNaoCancelado(atendimento);
    const item = dados.itemCatalogoId ? await validarItem(tx, { empresaId, organizacaoId, itemCatalogoId: dados.itemCatalogoId }) : null;
    if (item && item.tipo !== "SERVICO") throw new Error("ITEM_DEVE_SER_SERVICO");
    const exame = await tx.exameClinico.create({ data: { atendimentoId, itemCatalogoId: item?.id || null, nome: dados.nome, observacoes: dados.observacoes || null } });
    if (item && dados.lancarComanda !== false) {
      await criarProcedimentoNoTx(tx, { atendimento, empresaId, organizacaoId, usuarioId, itemCatalogoId: item.id, quantidade: 1, observacoes: `Exame solicitado: ${dados.nome}`, lancarComanda: true });
    }
    return exame;
  });
}

export async function atualizarExame({ empresaId, organizacaoId, atendimentoId, exameId, dados }) {
  return prisma.$transaction(async (tx) => {
    exigirAtendimentoNaoCancelado(await validarAtendimento(tx, { id: atendimentoId, empresaId, organizacaoId, lock:true }));
    const exame = await tx.exameClinico.findFirst({ where: { id: exameId, atendimentoId } });
    if (!exame) throw new Error("EXAME_NAO_ENCONTRADO");
    const update = { ...dados };
    if (dados.status === "COLETADO" && !exame.coletadoEm) update.coletadoEm = new Date();
    if (dados.status === "RESULTADO_DISPONIVEL" && !exame.resultadoEm) update.resultadoEm = new Date();
    return tx.exameClinico.update({ where: { id: exameId }, data: update, include: { itemCatalogo: true } });
  });
}

export async function adicionarProcedimento({ empresaId, organizacaoId, usuarioId, atendimentoId, dados }) {
  return prisma.$transaction(async (tx) => {
    const atendimento = await validarAtendimento(tx, { id: atendimentoId, empresaId, organizacaoId,lock:true });
    return criarProcedimentoNoTx(tx, { atendimento, empresaId, organizacaoId, usuarioId, ...dados });
  });
}

export async function criarDocumento({ empresaId, organizacaoId, atendimentoId, dados }) {
  return prisma.$transaction(async (tx) => {
    exigirAtendimentoNaoCancelado(await validarAtendimento(tx, { id: atendimentoId, empresaId, organizacaoId, lock:true }));
    return tx.documentoClinico.create({
      data: {
        atendimentoId,
        tipo: dados.tipo,
        titulo: dados.titulo,
        conteudo: dados.conteudo,
        arquivoUrl: dados.arquivoUrl || null,
        visivelCliente: dados.visivelCliente ?? true,
      },
    });
  });
}

export async function historicoPet({ empresaId, organizacaoId, petId, pagina, busca, status, inicio, fim }) {
  const pet = await prisma.pet.findFirst({ where: { id: petId, ativo: true, cliente: { organizacaoId } }, select: { id: true } });
  if (!pet) throw new Error("PET_NAO_ENCONTRADO");
  const where = { empresaId, petId, empresa:{organizacaoId}, ...(status?{status}:{}), AND:[periodoAtendimento(inicio,fim),...(busca?[{OR:[{queixaPrincipal:{contains:busca,mode:"insensitive"}},{diagnostico:{contains:busca,mode:"insensitive"}},{veterinario:{nome:{contains:busca,mode:"insensitive"}}}]}]:[])] };
  const page = Math.min(Math.max(Number.isSafeInteger(pagina)?pagina:1,1),100000);
  const query = {where,orderBy:[{createdAt:"desc"},{id:"desc"}],take:pagina===undefined?50:15,...(pagina===undefined?{}:{skip:(page-1)*15}),
     select:{id:true,petId:true,createdAt:true,agendadoPara:true,status:true,queixaPrincipal:true,diagnostico:true,veterinario:{select:{id:true,nome:true}},_count:{select:{prescricoes:true,vacinas:true,exames:true,procedimentos:true,documentos:true}}}};
  // Keep the old API response shape and fields for existing pet-hub clients.
  if(pagina===undefined)return prisma.atendimentoClinico.findMany({where,orderBy:{createdAt:"desc"},take:50,include:{veterinario:{select:{id:true,nome:true}},_count:query.select._count}});
  const [dados,total]=await Promise.all([prisma.atendimentoClinico.findMany(query),prisma.atendimentoClinico.count({where})]);
  return {dados,total,pagina:page,limite:15};
}
