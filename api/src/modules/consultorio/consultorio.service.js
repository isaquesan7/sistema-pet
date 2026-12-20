import {loadCancellationPlan,publicCancellationPlan} from "./clinical-cancellation.js";
import {agendaOverlap,agendaRange,validWeeklyWindows,serviceAgendaKind} from "./agenda-clinica-contract.js";
import {executarServicoComInsumos} from "../estoque/execucao-servico.service.js";
import prisma from "../../config/prisma.js";
import {matchesApplicationCategory,applicationHash,brazilDay,validateAppliedDates} from "./clinical-application.contract.js";
import {matchesClinicalService,clinicalLaunchHash,assertClinicalLaunch} from "./clinical-service.contract.js";
import { assertClinicalRevision } from "./clinical-record.js";
import {clinicalPendingOrigin} from "../pdv/pdv-insumos.service.js";
import { validarComandaServico, listarComandasVinculaveis } from "../pdv/pdv-comanda-vinculo-servico.js";
import {travarUnidadesProdutos} from "../catalogo/catalogo-unidade.service.js";
import {periodoAtendimento,fimHorarioClinico,reservarHorarioClinico,lockClinicAgenda} from "./consultorio-agenda.js";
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
    include: { produto: { include: { estoque: true, lotes: true } }, servico: true, categoria:true },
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

async function criarProcedimentoNoTx(tx, { atendimento, empresaId, organizacaoId, usuarioId, itemCatalogoId, quantidade = 1, observacoes, lancarComanda = true, categoriaClinica, precoEsperado, chaveLancamento, hashLancamento }) {
  exigirAtendimentoNaoCancelado(atendimento);
  const comanda = lancarComanda ? await garantirComanda(tx, atendimento, { organizacaoId, usuarioId }) : null;
  const item = await validarItem(tx, { empresaId, organizacaoId, itemCatalogoId });
  const qtd = validarQuantidadeClinica(item, quantidade);
  if(item?.servico&&await tx.servicoInsumo.count({where:{servicoId:item.servico.id,aplicacaoClinica:true}}))throw Error("APLICACAO_SERVICO_EXIGE_CONSULTORIO");
  if(categoriaClinica)assertClinicalLaunch(item,categoriaClinica,organizacaoId,qtd,precoEsperado);

  const procedimento = await tx.procedimentoClinico.create({
    data: {
      atendimentoId: atendimento.id,
      itemCatalogoId: item.id,
      quantidade: qtd,
      valorUnitario: item.precoVenda,
      observacoes: observacoes || null,
      ...(chaveLancamento?{chaveLancamento,hashLancamento}:{}),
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

const retornoSelect={id:true,status:true,agendadoPara:true,agendamentoFim:true,createdAt:true,finalizadoEm:true,veterinarioId:true,veterinario:{select:{id:true,nome:true}}};
const atendimentoInclude = empresaId => ({
  retornoOrigem:{select:retornoSelect},
  retornos:{select:retornoSelect,orderBy:{createdAt:"desc"}},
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
  aplicacaoAgendada: true,
  prescricoes: { include: { veterinario: { select: { id: true, nome: true } }, itens: { include: { itemCatalogo: { select: { id: true, nome: true } } } } }, orderBy: { emitidaEm: "desc" } },
  vacinas: { include: { itemCatalogo: { select: { id: true, nome: true } }, loteProduto: true }, orderBy: { aplicadaEm: "desc" } },
  vermifugacoes: { include: { itemCatalogo: { select: { id: true, nome: true } }, loteProduto: true }, orderBy: { aplicadaEm: "desc" } },
  exames: { include: { itemCatalogo: { select: { id: true, nome: true } }, procedimento:{select:{id:true,quantidade:true,valorUnitario:true,comandaItemId:true,comandaItem:{select:{id:true,status:true,valorTotal:true}}}} }, orderBy: { solicitadoEm: "desc" } },
  procedimentos: { select: { id:true,atendimentoId:true,createdAt:true,itemCatalogoId:true,quantidade:true,valorUnitario:true,observacoes:true,realizadoEm:true,comandaItemId:true,itemCatalogo: { select: { id: true, nome: true, tipo: true } }, comandaItem: true, exameVinculado:{select:{id:true}} }, orderBy: { realizadoEm: "desc" } },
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

export async function listarAtendimentos({ empresaId, organizacaoId, busca, status, inicio, fim, veterinarioId }) {
  return prisma.atendimentoClinico.findMany({
    where: {
      empresaId,
      empresa: { organizacaoId },
      ...(status ? { status } : {}),
      ...(veterinarioId?{veterinarioId}:{}),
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
      _count: { select: { prescricoes: true, exames: true, vacinas: true, procedimentos: {where:{exameVinculado:null}} } },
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
  const log=atendimento.status==="CANCELADO"?await prisma.auditoria.findFirst({where:{organizacaoId,empresaId,entidade:"AtendimentoClinico",entidadeId:id,acao:"CANCELAR_ATENDIMENTO"},orderBy:{createdAt:"desc"},select:{dadosNovos:true,createdAt:true,usuario:{select:{nome:true}}}}):null;
  const cancelamento=log?{motivo:log.dadosNovos?.motivo||null,modo:log.dadosNovos?.modo||null,usuario:log.usuario?.nome||null,data:log.createdAt}:null;
  return {...atendimento,pesoAtendimento,cancelamento};
}

async function atualizarProntuarioNoTx(tx, atual, dados) {
  const { peso, agendadoPara, versaoProntuario, ...campos } = dados;
  assertClinicalRevision(atual, versaoProntuario);
  const update = {};
  for (const [chave, valor] of Object.entries(campos)) if (valor !== undefined) update[chave] = valor;
  if(agendadoPara !== undefined) {
    if(atual.status!=="AGUARDANDO")throw Error("ATENDIMENTO_ENCERRADO");
    if(atual.retornoOrigemId)throw Error("RETORNO_REAGENDAMENTO_CANCELAR");
    const inicio=agendadoPara?new Date(agendadoPara):null;
    const duracao=atual.agendamentoFim&&atual.agendadoPara?(atual.agendamentoFim-atual.agendadoPara)/60_000:30;
    const fim=inicio?fimHorarioClinico(inicio,duracao):null;
    if(inicio){const company=atual.veterinarioId?await tx.empresa.findUnique({where:{id:atual.empresaId},select:{organizacaoId:true}}):null;await reservarHorarioClinico(tx,{empresaId:atual.empresaId,organizacaoId:company?.organizacaoId,veterinarioId:atual.veterinarioId,inicio,fim,ignorarId:atual.id});}
    update.agendadoPara=inicio;update.agendamentoFim=fim;update.confirmadoEm=null;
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
    if(atendimento.retornoOrigemId&&atendimento.veterinarioId!==usuarioId)throw Error("RETORNO_PROFISSIONAL_DIVERGENTE");
    if(atendimento.agendadoPara&&atendimento.veterinarioId&&atendimento.itemAgendadoId&&atendimento.veterinarioId!==usuarioId)throw Error("RETORNO_PROFISSIONAL_DIVERGENTE");
    // Portal registra apenas a reserva. Na primeira entrada, materializar o
    // serviço agendado, sem cobrar duas vezes se o operador já o registrou.
    if(atendimento.itemAgendadoId&&!atendimento.retornoOrigemId){
      const existente=await tx.procedimentoClinico.findFirst({where:{atendimentoId:id,itemCatalogoId:atendimento.itemAgendadoId},select:{id:true}});
      const agendado=existente?await tx.itemCatalogo.findFirst({where:{id:atendimento.itemAgendadoId,empresaId},include:{categoria:true}}):await validarItem(tx,{empresaId,organizacaoId,itemCatalogoId:atendimento.itemAgendadoId});
      if(!existente&&agendado.tipo!=="SERVICO")throw Error("ITEM_DEVE_SER_SERVICO");
      // Applied products are charged only by the actual application event.
      const primary=await tx.servicoInsumo.findFirst({where:{aplicacaoClinica:true,servico:{itemId:agendado.id}},select:{id:true}});
      if(!primary){
        const proc=existente||await criarProcedimentoNoTx(tx,{atendimento,empresaId,organizacaoId,usuarioId,itemCatalogoId:atendimento.itemAgendadoId,quantidade:1,observacoes:"Serviço agendado",lancarComanda:true});
        if(matchesClinicalService(agendado,"EXAME",organizacaoId)&&!await tx.exameClinico.findFirst({where:{procedimentoId:proc.id},select:{id:true}})){
          await tx.exameClinico.create({data:{atendimentoId:id,itemCatalogoId:agendado.id,procedimentoId:proc.id,nome:agendado.nome,observacoes:"Exame agendado"}});
        }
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
    // Encerrar o atendimento confirma as consultas e procedimentos executados.
    // Exames têm seu próprio evento de coleta/resultado; aplicações já baixaram.
    const procedimentos=await tx.procedimentoClinico.findMany({where:{atendimentoId:id,exameVinculado:null,itemCatalogo:{tipo:"SERVICO",servico:{insumos:{some:{}}}}},include:{comandaItem:true}});
    for(const proc of procedimentos){
      await executarServicoComInsumos(tx,{empresaId,usuarioId,itemCatalogoId:proc.itemCatalogoId,quantidade:Number(proc.quantidade),origemTipo:"PROCEDIMENTO_CLINICO",origemId:proc.id,comandaItemId:proc.comandaItemId,valorPrevisto:proc.comandaItem?Number(proc.comandaItem.valorTotal):0});
    }

    return tx.atendimentoClinico.update({
      where: { id },
      data: { status: "FINALIZADO", veterinarioId: atendimento.veterinarioId || usuarioId, iniciadoEm: atendimento.iniciadoEm || new Date(), finalizadoEm: new Date() },
      include: atendimentoInclude(empresaId),
    });
  });
}

// A return is its own clinical record. The original attendance remains closed,
 // and no item, payment, stock movement or command is created here.
const professionalWhere=({empresaId,organizacaoId})=>({
  empresaId,ativo:true,empresa:{organizacaoId,ativo:true},
  cargo:{ativo:true,permissoes:{some:{permissao:{codigo:"consultorio.prontuario"}}}},
  usuario:{status:"ATIVO",organizacoes:{some:{organizacaoId,ativo:true}}}
});
export async function listarProfissionaisClinicos(ctx){
  const rows=await prisma.usuarioEmpresa.findMany({where:professionalWhere(ctx),select:{usuario:{select:{id:true,nome:true}}},orderBy:{usuario:{nome:"asc"}}});
  return rows.map(x=>x.usuario);
}
const agendaSelect={id:true,status:true,origem:true,agendadoPara:true,agendamentoFim:true,confirmadoEm:true,updatedAt:true,retornoOrigemId:true,
 veterinarioId:true,veterinario:{select:{id:true,nome:true}},pet:{select:{id:true,nome:true}},cliente:{select:{id:true,nome:true}},
 itemAgendado:{select:{id:true,nome:true,categoria:{select:{nome:true}}}},aplicacaoAgendada:{select:{tipo:true,nomeProduto:true}}};
const agendaPublic=row=>({
 ...row,tipo:row.retornoOrigemId?"RETORNO":row.aplicacaoAgendada?.tipo||serviceAgendaKind(row.itemAgendado),
 titulo:row.retornoOrigemId?"Retorno sem custo":row.aplicacaoAgendada?.nomeProduto||row.itemAgendado?.nome||"Consulta veterinária"
});
export async function consultarAgenda({empresaId,organizacaoId,inicio,fim,veterinarioId}){
 const {from,to}=agendaRange(inicio,fim);
 const overlap={agendadoPara:{lt:to},OR:[{agendamentoFim:{gt:from}},{agendamentoFim:null,agendadoPara:{gt:new Date(+from-1800000)}}]};
 const [rows,config,blocks,remote]=await Promise.all([
  prisma.atendimentoClinico.findMany({where:{empresaId,empresa:{organizacaoId},...overlap},select:agendaSelect,orderBy:{agendadoPara:"asc"},take:1501}),
  prisma.agendaClinicaConfiguracao.findUnique({where:{empresaId}}),
  prisma.agendaClinicaBloqueio.findMany({where:{empresaId,empresa:{organizacaoId},canceladoEm:null,inicio:{lt:to},fim:{gt:from}},orderBy:{inicio:"asc"}}),
  veterinarioId?prisma.atendimentoClinico.findMany({where:{empresaId:{not:empresaId},empresa:{organizacaoId},veterinarioId,...agendaOverlap(from,to)},select:{agendadoPara:true,agendamentoFim:true}}):[],
 ]);
 if(rows.length>1500)throw Error("AGENDA_PERIODO_EXTENSO");
 const remBlocks=veterinarioId?await prisma.agendaClinicaBloqueio.findMany({where:{empresaId:{not:empresaId},empresa:{organizacaoId},veterinarioId,canceladoEm:null,inicio:{lt:to},fim:{gt:from}},select:{inicio:true,fim:true}}):[];
 return {atendimentos:rows.map(agendaPublic),config, bloqueios:blocks,
  ocupacoesExternas:[...remote.map(x=>({inicio:x.agendadoPara,fim:x.agendamentoFim||fimHorarioClinico(x.agendadoPara,30)})),...remBlocks]};
}
async function validarAgendaProfissional(tx,ctx,veterinarioId){
 const professional=await tx.usuarioEmpresa.findFirst({where:{...professionalWhere(ctx),usuarioId:veterinarioId},select:{usuarioId:true}});
 if(!professional)throw Error("RETORNO_PROFISSIONAL_INVALIDO");
}
export async function novoAgendamentoClinico(ctx,dados){
 return prisma.$transaction(async tx=>{
  await lockClinicAgenda(tx,{...ctx,veterinarioId:dados.veterinarioId});
  const previous=await tx.atendimentoClinico.findUnique({where:{empresaId_chaveAgenda:{empresaId:ctx.empresaId,chaveAgenda:dados.chaveAgenda}},select:{...agendaSelect,clienteId:true,petId:true,itemAgendadoId:true,queixaPrincipal:true}});
  const start=new Date(dados.agendadoPara);
  if(previous){
   if(previous.clienteId!==dados.clienteId||previous.petId!==dados.petId||previous.veterinarioId!==dados.veterinarioId||previous.itemAgendadoId!==dados.itemCatalogoId||+previous.agendadoPara!==+start||(previous.queixaPrincipal||null)!==(dados.queixaPrincipal||null))throw Error("AGENDA_CHAVE_CONFLITO");
   return agendaPublic(previous);
  }
  if(start<=new Date())throw Error("HORARIO_INVALIDO");
  await validarClientePet(tx,{...ctx,clienteId:dados.clienteId,petId:dados.petId});
  await validarAgendaProfissional(tx,ctx,dados.veterinarioId);
  // Just reserve the service; no comanda/charge until the appointment starts.
  const item=await tx.itemCatalogo.findFirst({where:{id:dados.itemCatalogoId,empresaId:ctx.empresaId,empresa:{organizacaoId:ctx.organizacaoId},ativo:true,tipo:"SERVICO"},include:{servico:true,categoria:true}});
  if(!item?.servico)throw Error("ITEM_NAO_ENCONTRADO");
  const end=fimHorarioClinico(start,item.servico.duracaoMinutos);
  await reservarHorarioClinico(tx,{...ctx,veterinarioId:dados.veterinarioId,inicio:start,fim:end});
  const row=await tx.atendimentoClinico.create({data:{empresaId:ctx.empresaId,clienteId:dados.clienteId,petId:dados.petId,itemAgendadoId:item.id,veterinarioId:dados.veterinarioId,agendadoPara:start,agendamentoFim:end,queixaPrincipal:dados.queixaPrincipal||null,chaveAgenda:dados.chaveAgenda},select:agendaSelect});
  return agendaPublic(row);
 },{maxWait:10000,timeout:30000});
}
export async function confirmarAgendamentoClinico(ctx,dados){
 return prisma.$transaction(async tx=>{
  const a=await validarAtendimento(tx,{...ctx,lock:true});
  if(a.status!=="AGUARDANDO"||!a.agendadoPara)throw Error("ATENDIMENTO_ENCERRADO");
  if(a.confirmadoEm)return agendaPublic(await tx.atendimentoClinico.findUnique({where:{id:a.id},select:agendaSelect}));
  assertClinicalRevision(a,dados.versao);
  return agendaPublic(await tx.atendimentoClinico.update({where:{id:a.id},data:{confirmadoEm:new Date(),updatedAt:new Date(Math.max(Date.now(),+a.updatedAt+1))},select:agendaSelect}));
 });
}
export async function reagendarClinico(ctx,dados){
 return prisma.$transaction(async tx=>{
  const a=await validarAtendimento(tx,{...ctx,lock:true});
  if(a.status!=="AGUARDANDO"||!a.agendadoPara)throw Error("ATENDIMENTO_ENCERRADO");
  assertClinicalRevision(a,dados.versao);
  const start=new Date(dados.agendadoPara);
  if(start<=new Date())throw Error("HORARIO_INVALIDO");
  // Keep a vaccine/worming plan's responsible person intact.
  const plan=await tx.agendamentoAplicacaoClinica.findUnique({where:{atendimentoId:a.id},select:{responsavelId:true}});
  if(plan&&plan.responsavelId!==dados.veterinarioId)throw Error("AGENDA_APLICACAO_RESPONSAVEL");
  if(!plan)await validarAgendaProfissional(tx,ctx,dados.veterinarioId);
  const duration=a.agendamentoFim?(a.agendamentoFim-a.agendadoPara)/60000:30;
  const end=fimHorarioClinico(start,duration);
  await reservarHorarioClinico(tx,{...ctx,veterinarioId:dados.veterinarioId,inicio:start,fim:end,ignorarId:a.id});
  return agendaPublic(await tx.atendimentoClinico.update({where:{id:a.id},data:{agendadoPara:start,agendamentoFim:end,veterinarioId:dados.veterinarioId,confirmadoEm:null,updatedAt:new Date(Math.max(Date.now(),+a.updatedAt+1))},select:agendaSelect}));
 },{maxWait:10000,timeout:30000});
}
export async function configurarAgendaClinica(ctx,dados){
 if(!validWeeklyWindows(dados.horarios))throw Error("AGENDA_HORARIOS_INVALIDOS");
 return prisma.$transaction(async tx=>{
  await lockClinicAgenda(tx,ctx);
  const current=await tx.agendaClinicaConfiguracao.findUnique({where:{empresaId:ctx.empresaId}});
  if((current?.updatedAt.toISOString()||null)!==dados.versao)throw Error("AGENDA_CONFIG_DESATUALIZADA");
  return tx.agendaClinicaConfiguracao.upsert({where:{empresaId:ctx.empresaId},create:{empresaId:ctx.empresaId,horarios:dados.horarios},update:{horarios:dados.horarios,updatedAt:new Date(Math.max(Date.now(),+(current?.updatedAt||0)+1))}});
 });
}
export async function bloquearAgendaClinica(ctx,dados){
 const {from,to}=agendaRange(dados.inicio,dados.fim);
 if(to<=new Date())throw Error("HORARIO_INVALIDO");
 return prisma.$transaction(async tx=>{
  const vet=dados.veterinarioId||null;
  await lockClinicAgenda(tx,{...ctx,veterinarioId:vet});
  if(vet)await validarAgendaProfissional(tx,ctx,vet);
  const same=await tx.agendaClinicaBloqueio.findFirst({where:{empresaId:ctx.empresaId,veterinarioId:vet,inicio:from,fim:to,motivo:dados.motivo,canceladoEm:null}});
  if(same)return same;
  const scope=vet?{AND:[{OR:[{empresaId:ctx.empresaId,OR:[{veterinarioId:vet},{veterinarioId:null}]},{veterinarioId:vet,empresa:{organizacaoId:ctx.organizacaoId}}]}]}:{empresaId:ctx.empresaId};
  if(await tx.atendimentoClinico.findFirst({where:{...scope,...agendaOverlap(from,to)},select:{id:true}}))throw Error("AGENDA_BLOQUEIO_OCUPADO");
  return tx.agendaClinicaBloqueio.create({data:{empresaId:ctx.empresaId,veterinarioId:vet,inicio:from,fim:to,motivo:dados.motivo}});
 },{maxWait:10000,timeout:30000});
}
export async function desbloquearAgendaClinica(ctx){
 return prisma.$transaction(async tx=>{
  const b=await tx.agendaClinicaBloqueio.findFirst({where:{id:ctx.id,empresaId:ctx.empresaId,empresa:{organizacaoId:ctx.organizacaoId}}});
  if(!b)throw Error("AGENDA_BLOQUEIO_NAO_ENCONTRADO");
  await lockClinicAgenda(tx,{...ctx,veterinarioId:b.veterinarioId});
  return tx.agendaClinicaBloqueio.update({where:{id:b.id},data:{canceladoEm:b.canceladoEm||new Date()}});
 });
}
export async function agendarRetorno({empresaId,organizacaoId,usuarioId,id,dados}){
  return prisma.$transaction(async tx=>{
    const original=await validarAtendimento(tx,{id,empresaId,organizacaoId,lock:true});
    const previous=await tx.atendimentoClinico.findUnique({where:{retornoOrigemId_chaveRetorno:{retornoOrigemId:id,chaveRetorno:dados.chaveRetorno}},select:retornoSelect});
    const start=new Date(dados.agendadoPara);
    if(previous){
      if(+previous.agendadoPara!==+start||previous.veterinarioId!==dados.veterinarioId)throw Error("RETORNO_CHAVE_CONFLITO");
      return previous;
    }
    if(original.status!=="FINALIZADO")throw Error("RETORNO_ATENDIMENTO_NAO_FINALIZADO");
    if(!Number.isFinite(+start)||start<=new Date())throw Error("RETORNO_DATA_INVALIDA");
    if(await tx.atendimentoClinico.findFirst({where:{retornoOrigemId:id,status:{not:"CANCELADO"}},select:{id:true}}))throw Error("RETORNO_JA_AGENDADO");
    await validarClientePet(tx,{organizacaoId,clienteId:original.clienteId,petId:original.petId});
    const professional=await tx.usuarioEmpresa.findFirst({where:{...professionalWhere({empresaId,organizacaoId}),usuarioId:dados.veterinarioId},select:{usuarioId:true}});
    if(!professional)throw Error("RETORNO_PROFISSIONAL_INVALIDO");
    const end=fimHorarioClinico(start,30);
    await reservarHorarioClinico(tx,{empresaId,organizacaoId,veterinarioId:professional.usuarioId,inicio:start,fim:end});
    return tx.atendimentoClinico.create({
      data:{empresaId,clienteId:original.clienteId,petId:original.petId,veterinarioId:professional.usuarioId,
        retornoOrigemId:id,chaveRetorno:dados.chaveRetorno,agendadoPara:start,agendamentoFim:end,origem:"INTERNO"},
      select:retornoSelect
    });
  },{maxWait:10000,timeout:30000});
}

export async function contextoCancelamento({empresaId,organizacaoId,id}){
 const a=await validarAtendimento(prisma,{id,empresaId,organizacaoId});
 return publicCancellationPlan(await loadCancellationPlan(prisma,{atendimento:a,organizacaoId}));
}

export async function cancelarAtendimento({empresaId,organizacaoId,usuarioId,id,dados,ip=null}){
 await prisma.$transaction(async tx=>{
  const a=await validarAtendimento(tx,{id,empresaId,organizacaoId,lock:true});
  if(a.status==="CANCELADO")return;
  const reason=String(dados?.motivo||"").trim();
  if(!usuarioId||reason.length<5||reason.length>250||dados?.confirmouSemExecucao!==true||!dados.token)throw Error("CANCELAMENTO_CLINICO_INVALIDO");
  const plan=await loadCancellationPlan(tx,{atendimento:a,organizacaoId,lock:true});
  if(plan.token!==dados.token)throw Error("CANCELAMENTO_CLINICO_DESATUALIZADO");
  const now=new Date();
  const ids=plan.owned.map(i=>i.id);
  if(ids.length){
   const changed=await tx.comandaItem.updateMany({where:{id:{in:ids},empresaId,comandaId:a.comandaId,status:"ATIVO"},data:{status:"CANCELADO"}});
   if(changed.count!==ids.length)throw Error("CANCELAMENTO_CLINICO_DESATUALIZADO");
  }
  if(plan.exams.length)await tx.exameClinico.updateMany({where:{id:{in:plan.exams.map(e=>e.id)},atendimentoId:id,status:"SOLICITADO"},data:{status:"CANCELADO"}});
  if(plan.command&&plan.command.status==="ABERTA"&&(plan.mode==="INTEGRAL"||ids.length)){
   const entire=plan.mode==="INTEGRAL";
   const changed=await tx.comanda.updateMany({where:{id:plan.command.id,organizacaoId,status:"ABERTA",versaoRascunho:plan.command.versaoRascunho},
    data:{updatedAt:now,...(entire?{status:"CANCELADA",fechadaEm:now}:{}),...(plan.command.rascunhoUnificado?{versaoRascunho:{increment:1}}:{})}});
   if(changed.count!==1)throw Error("CANCELAMENTO_CLINICO_DESATUALIZADO");
   await tx.auditoria.create({data:{organizacaoId,empresaId,usuarioId,ip,acao:entire?"PDV_COMANDA_CANCELADA_SEM_PAGAMENTO":"PDV_ITENS_CANCELADOS_ATENDIMENTO",entidade:"Comanda",entidadeId:plan.command.id,
    dadosAnteriores:{status:"ABERTA"},dadosNovos:{status:entire?"CANCELADA":"ABERTA",motivo:reason,confirmouSemPagamento:true,atendimentoId:id,itensCancelados:ids}}});
  }
  await tx.atendimentoClinico.update({where:{id},data:{status:"CANCELADO",canceladoEm:now}});
  await tx.auditoria.create({data:{organizacaoId,empresaId,usuarioId,ip,acao:"CANCELAR_ATENDIMENTO",entidade:"AtendimentoClinico",entidadeId:id,dadosAnteriores:{status:a.status},
   dadosNovos:{status:"CANCELADO",motivo:reason,modo:plan.mode,comandaId:a.comandaId,itensCancelados:ids,examesCancelados:plan.exams.map(e=>e.id),confirmouSemExecucao:true}}});
 },{maxWait:10000,timeout:30000});
 return buscarAtendimento({empresaId,organizacaoId,id});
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

// Clinical application permissions are independent of general catalogue and HR access.
const responsibleWhere = ({empresaId,organizacaoId}) => ({
 empresaId,ativo:true,cargo:{ativo:true,permissoes:{some:{permissao:{codigo:"consultorio.vacinas"}}}},
 usuario:{status:"ATIVO",organizacoes:{some:{organizacaoId,ativo:true}}}
});
async function applicationResponsible(tx,ctx,id) {
 const link=await tx.usuarioEmpresa.findFirst({where:{...responsibleWhere(ctx),usuarioId:id},select:{usuario:{select:{id:true,nome:true}}}});
 if(!link)throw Error("RESPONSAVEL_APLICACAO_INVALIDO");
 return link.usuario;
}
async function applicationProduct(tx,ctx,id,kind) {
 const item=await validarItem(tx,{...ctx,itemCatalogoId:id});
 const category=await tx.categoriaItem.findFirst({where:{id:item.categoriaId||"",organizacaoId:ctx.organizacaoId}});
 if(!item?.produto||item.tipo!=="PRODUTO"||!matchesApplicationCategory(category,kind))throw Error("CATEGORIA_APLICACAO_INVALIDA");
 return item;
}
// A service is selected by its own catalog ID. The vaccine/vermifuge remains
// the actual administered product in the clinical record and stock ledger.
async function applicationSelection(tx,ctx,id,kind,tipoSelecao) {
 const selected=await validarItem(tx,{...ctx,itemCatalogoId:id});
 if(selected.tipo==="SERVICO"){
  if(tipoSelecao==="PRODUTO"||!selected.servico)throw Error("CATEGORIA_APLICACAO_INVALIDA");
  const linked=await tx.servicoInsumo.findFirst({where:{servicoId:selected.servico.id,aplicacaoClinica:true},include:{produto:{select:{itemId:true}},servico:{include:{item:true}}}});
  if(!linked)throw Error("INSUMO_APLICACAO_SEM_SERVICO");
  const item=await applicationProduct(tx,ctx,linked.produto.itemId,kind);
  if(!item.produto.controlaEstoque)throw Error("INSUMO_PRODUTO_INVALIDO");
  return {item,linked,selection:selected};
 }
 const item=await applicationProduct(tx,ctx,id,kind);
 // Explicit retail selection is a clinical record only. The product's sale
 // and stock decrement belong to the POS, not this physical record.
 if(tipoSelecao==="PRODUTO"){
  if(item.produto.somenteInsumo)throw Error("INSUMO_APLICACAO_SEM_SERVICO");
  return {item,linked:null,selection:item};
 }
 // Old scheduled applications and integrations stored the product ID.
 // Retain their identity and resolve the service if it is still linked.
 const linked=await tx.servicoInsumo.findFirst({where:{produtoId:item.produto.id,aplicacaoClinica:true},include:{servico:{include:{item:true}}}});
 if((item.produto.somenteInsumo||tipoSelecao==="SERVICO")&&!linked)throw Error("INSUMO_APLICACAO_SEM_SERVICO");
 if(linked&&(!linked.servico.item.ativo||linked.servico.item.empresaId!==ctx.empresaId))throw Error("INSUMO_APLICACAO_SEM_SERVICO");
 return {item,linked,selection:linked?.servico.item||item};
}

async function pendingClinicalCharges(db,ctx,a,serviceIds){
 if(!serviceIds.length)return [];
 // A user may confirm an already-linked visit without POS permission.
 // For a new association, only the same CNPJ or individually permitted
 // multi-company commands are selectable. Never select by tutor alone.
 const allowed=await listarComandasVinculaveis(db,{...ctx,clienteId:a.clienteId});
 const permitted=[...new Set([...allowed.map(c=>c.id),...(a.comandaId?[a.comandaId]:[])])];
 const sameCompany={empresaOrigemId:ctx.empresaId,itens:{none:{status:"ATIVO",empresaId:{not:ctx.empresaId}}},atendimentosClinicos:{none:{empresaId:{not:ctx.empresaId}}},ordensBanhoTosa:{none:{empresaId:{not:ctx.empresaId}}}};
 const rows=await db.comandaItem.findMany({where:{
  empresaId:ctx.empresaId,petId:a.petId,itemCatalogoId:{in:serviceIds},status:"ATIVO",origemTipo:clinicalPendingOrigin,quantidade:1,
  comanda:{organizacaoId:ctx.organizacaoId,clienteId:a.clienteId,status:"ABERTA",rascunhoUnificado:false,vendas:{none:{}},OR:[{id:{in:permitted}},sameCompany]}
 },select:{id:true,comandaId:true,itemCatalogoId:true,valorUnitario:true,valorTotal:true,descricao:true,comanda:{select:{numero:true}}},orderBy:[{createdAt:"desc"},{id:"asc"}],take:100});
 return rows.map(r=>({...r,numero:r.comanda.numero}));
}

async function clinicalChargeForExecution(tx,ctx,a,service,pendingId,explicitSelection){
 const all=await pendingClinicalCharges(tx,ctx,a,[service.id]);
 const eligible=all.filter(i=>!a.comandaId||i.comandaId===a.comandaId);
 if(!eligible.length&&all.length)throw Error("APLICACAO_PENDENCIA_OUTRA_COMANDA");
 let selected=pendingId?eligible.find(i=>i.id===pendingId):null;
 if(pendingId&&!selected)throw Error("APLICACAO_PENDENCIA_INVALIDA");
 if(!selected&&eligible.length){
  // Preserve old clients when exactly one line is already on this visit's command.
  if(!explicitSelection&&eligible.length===1&&eligible[0].comandaId===a.comandaId)selected=eligible[0];
  else throw Error("APLICACAO_PENDENCIA_ESCOLHER");
 }
 if(!selected)return {comanda:await garantirComanda(tx,a,ctx),pending:null};
 const comanda=await validarComandaServico(tx,{comandaId:selected.comandaId,organizacaoId:ctx.organizacaoId,clienteId:a.clienteId,empresaId:ctx.empresaId,usuarioId:ctx.usuarioId,exigirPdv:false});
 // Validate again under the command lock. Another visit may have consumed it.
 const pending=await tx.comandaItem.findFirst({where:{id:selected.id,comandaId:comanda.id,empresaId:ctx.empresaId,petId:a.petId,itemCatalogoId:service.id,status:"ATIVO",origemTipo:clinicalPendingOrigin,quantidade:1}});
 if(!pending||await tx.execucaoServico.findUnique({where:{comandaItemId:pending.id},select:{id:true}}))throw Error("APLICACAO_PENDENCIA_INVALIDA");
 if(a.comandaId&&a.comandaId!==comanda.id)throw Error("APLICACAO_PENDENCIA_INVALIDA");
 if(!a.comandaId){
  await tx.atendimentoClinico.update({where:{id:a.id},data:{comandaId:comanda.id}});
  a.comandaId=comanda.id;
 }
 return {comanda,pending};
}
export async function contextoAplicacoes(ctx,kind) {
 const a=await validarAtendimento(prisma,{...ctx,id:ctx.atendimentoId});
 const[items,links,plans]=await Promise.all([
  prisma.itemCatalogo.findMany({where:{empresaId:ctx.empresaId,empresa:{organizacaoId:ctx.organizacaoId},ativo:true,tipo:"PRODUTO",categoria:{organizacaoId:ctx.organizacaoId,ativo:true,tipo:"PRODUTO"}},select:{id:true,nome:true,codigoInterno:true,precoVenda:true,categoria:{select:{id:true,nome:true,tipo:true,ativo:true}},produto:{select:{unidade:true,marca:true,somenteInsumo:true,insumosServico:{where:{aplicacaoClinica:true,servico:{item:{empresaId:ctx.empresaId,ativo:true,tipo:"SERVICO"}}},select:{quantidade:true,servico:{select:{item:{select:{id:true,nome:true,precoVenda:true}}}}}},controlaEstoque:true,controlaLote:true,controlaValidade:true,estoque:{select:{quantidade:true}},lotes:{select:{id:true,numeroLote:true,dataValidade:true,quantidadeAtual:true},orderBy:[{dataValidade:"asc"},{createdAt:"asc"}]}}}},orderBy:{nome:"asc"}}),
  prisma.usuarioEmpresa.findMany({where:responsibleWhere(ctx),select:{usuario:{select:{id:true,nome:true}}},orderBy:{usuario:{nome:"asc"}}}),
  prisma.agendamentoAplicacaoClinica.findMany({where:{tipo:kind,atendimento:{empresaId:ctx.empresaId,empresa:{organizacaoId:ctx.organizacaoId},petId:a.petId}},select:{id:true,tipo:true,nomeProduto:true,responsavelNome:true,confirmadaEm:true,atendimento:{select:{id:true,status:true,agendadoPara:true}}},orderBy:{createdAt:"desc"},take:50})
 ]);
 const candidates=items.filter(i=>i.produto&&matchesApplicationCategory(i.categoria,kind));
 const produtos=candidates.filter(i=>!i.produto.somenteInsumo).map(i=>({...i,tipo:"PRODUTO",produtoId:i.id,nomeProduto:i.nome,produto:{...i.produto,insumosServico:[]}}));
 const servicos=candidates.flatMap(i=>i.produto.controlaEstoque?i.produto.insumosServico.map(link=>({...link.servico.item,tipo:"SERVICO",produtoId:i.id,nomeProduto:i.nome,quantidadeEstoque:link.quantidade,produto:i.produto})):[]).sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR"));
 const pending=await pendingClinicalCharges(prisma,ctx,a,servicos.map(x=>x.id));
 const pendenciasPDV=pending.filter(i=>!a.comandaId||i.comandaId===a.comandaId);
 const pendenciasOutrasComandas=[...new Set(pending.filter(i=>a.comandaId&&i.comandaId!==a.comandaId).map(i=>i.itemCatalogoId))];
 return {produtos,servicos,pendenciasPDV,pendenciasOutrasComandas,responsaveis:links.map(l=>l.usuario),agendamentos:plans,hoje:brazilDay()};
}
export async function agendarAplicacao(ctx,dados) {
 return prisma.$transaction(async tx=>{
  const a=await validarAtendimento(tx,{...ctx,id:ctx.atendimentoId,lock:true});
  const hash=applicationHash(dados);
  const previous=await tx.agendamentoAplicacaoClinica.findUnique({where:{chave:dados.chaveAplicacao},include:{atendimento:{select:{id:true,agendadoPara:true,status:true}}}});
  if(previous){
   if(previous.origemId!==a.id||previous.hash!==hash)throw Error("APLICACAO_CHAVE_CONFLITO");
   return previous;
  }
  exigirAtendimentoNaoCancelado(a);
  const start=new Date(dados.agendadoPara);
  if(!Number.isFinite(+start)||start<=new Date())throw Error("DATA_APLICACAO_INVALIDA");
  const {selection:item}=await applicationSelection(tx,ctx,dados.itemCatalogoId,dados.tipo,dados.tipoSelecao);
  const responsible=await applicationResponsible(tx,ctx,dados.responsavelId);
  const end=fimHorarioClinico(start,30);
  await reservarHorarioClinico(tx,{empresaId:ctx.empresaId,organizacaoId:ctx.organizacaoId,veterinarioId:responsible.id,inicio:start,fim:end});
  const appointment=await tx.atendimentoClinico.create({data:{empresaId:a.empresaId,clienteId:a.clienteId,petId:a.petId,veterinarioId:responsible.id,agendadoPara:start,agendamentoFim:end,queixaPrincipal:"Aplicação programada: "+item.nome}});
  return tx.agendamentoAplicacaoClinica.create({data:{chave:dados.chaveAplicacao,hash,origemId:a.id,atendimentoId:appointment.id,itemCatalogoId:dados.itemCatalogoId,tipo:dados.tipo,nomeProduto:item.nome,responsavelId:responsible.id,responsavelNome:responsible.nome,observacoes:dados.observacoes||null},include:{atendimento:{select:{id:true,agendadoPara:true,status:true}}}});
 },{maxWait:10000,timeout:30000});
}
async function registrarAplicacao(ctx,dados,kind) {
 return prisma.$transaction(async tx=>{
  const a=await validarAtendimento(tx,{...ctx,id:ctx.atendimentoId,lock:true});
  const model=kind==="VACINA"?tx.vacinaAplicacao:tx.vermifugacaoAplicacao;
  const hash=applicationHash(dados);
  const previous=await model.findUnique({where:{chaveAplicacao:dados.chaveAplicacao}});
  if(previous){
   if(previous.atendimentoId!==a.id||previous.registroAplicacao?.hash!==hash)throw Error("APLICACAO_CHAVE_CONFLITO");
   return previous;
  }
  if(!["AGUARDANDO","EM_ATENDIMENTO"].includes(a.status))throw Error("ATENDIMENTO_ENCERRADO");
  const plan=await tx.agendamentoAplicacaoClinica.findUnique({where:{atendimentoId:a.id}});
  if(dados.confirmarAgendamento&&(!plan||plan.confirmadaEm||plan.tipo!==kind||plan.itemCatalogoId!==dados.itemCatalogoId||a.status!=="EM_ATENDIMENTO"))throw Error("AGENDAMENTO_APLICACAO_INVALIDO");
  if(plan&&!plan.confirmadaEm&&plan.tipo===kind&&plan.itemCatalogoId===dados.itemCatalogoId&&!dados.confirmarAgendamento)throw Error("AGENDAMENTO_APLICACAO_INVALIDO");
  const {item,linked}=await applicationSelection(tx,ctx,dados.itemCatalogoId,kind,dados.tipoSelecao),produto=item.produto;
  if(!linked&&dados.consumirEstoque)throw Error("APLICACAO_PRODUTO_BAIXA_PDV");
  if(dados.comandaItemPendenteId&&!linked)throw Error("APLICACAO_PENDENCIA_INVALIDA");
  if(linked&&!dados.consumirEstoque)throw Error("INSUMO_APLICACAO_CONSUMO_OBRIGATORIO");
  const responsible=await applicationResponsible(tx,ctx,dados.responsavelId);
  const {at,validity,next}=validateAppliedDates(dados);
  const qtd=validarQuantidadeClinica(item,dados.quantidadeEstoque);
  exigirLoteDoProduto(item,dados.loteProdutoId);
  const chosen=produto.lotes.find(l=>l.id===dados.loteProdutoId);
  const tracked=produto.controlaLote||produto.controlaValidade;
  if(dados.consumirEstoque&&!produto.controlaEstoque)throw Error("ITEM_NAO_CONTROLA_ESTOQUE");
  if(dados.consumirEstoque&&tracked&&!chosen)throw Error("LOTE_APLICACAO_OBRIGATORIO");
  const lotNumber=chosen?.numeroLote||dados.numeroLote||null;
  const expiration=chosen?chosen.dataValidade:validity;
  if(tracked&&!lotNumber)throw Error("LOTE_APLICACAO_OBRIGATORIO");
  if(produto.controlaValidade&&!expiration)throw Error("VALIDADE_APLICACAO_OBRIGATORIA");
  if(expiration&&(expiration.toISOString().slice(0,10)<brazilDay(at)||(dados.consumirEstoque&&expiration.toISOString().slice(0,10)<brazilDay())))throw Error("LOTE_VENCIDO");
  if(chosen&&((dados.numeroLote&&dados.numeroLote!==chosen.numeroLote)||(dados.dataValidade&&dados.dataValidade!==chosen.dataValidade?.toISOString().slice(0,10))))throw Error("LOTE_INVALIDO");
  const row=await model.create({data:{
   atendimentoId:a.id,petId:a.petId,itemCatalogoId:item.id,loteProdutoId:chosen?.id||null,chaveAplicacao:dados.chaveAplicacao,
   registroAplicacao:{version:1,hash,responsavelId:responsible.id,responsavelNome:responsible.nome,registradoPor:ctx.usuarioId,consumirEstoque:dados.consumirEstoque,quantidadeEstoque:dados.consumirEstoque?qtd:null,unidade:produto.unidade},
   ...(kind==="VACINA"?{nomeVacina:item.nome,fabricante:dados.fabricante||produto.marca||null,via:dados.via||null,local:dados.local||null}:{produto:item.nome,principioAtivo:dados.principioAtivo||null}),
   numeroLote:lotNumber,dataValidade:expiration,dose:dados.dose||null,aplicadaEm:at,proximaDose:next,observacoes:dados.observacoes||null
  }});
  if(linked){
   const service=linked.servico.item;
   const {comanda,pending}=await clinicalChargeForExecution(tx,ctx,a,service,dados.comandaItemPendenteId,Boolean(dados.tipoSelecao));
   const origemTipo=kind==="VACINA"?"VACINA_APLICACAO":"VERMIFUGACAO_APLICACAO";
   const charge=pending
    ? await tx.comandaItem.update({where:{id:pending.id},data:{origemTipo,origemId:row.id}})
    : await tx.comandaItem.create({data:{comandaId:comanda.id,empresaId:ctx.empresaId,itemCatalogoId:service.id,petId:a.petId,descricao:service.nome,quantidade:1,valorUnitario:service.precoVenda,desconto:0,valorTotal:service.precoVenda,origemTipo,origemId:row.id}});
   const execution=await executarServicoComInsumos(tx,{empresaId:ctx.empresaId,usuarioId:ctx.usuarioId,itemCatalogoId:service.id,quantidade:1,origemTipo:charge.origemTipo,origemId:row.id,comandaItemId:charge.id,valorPrevisto:Number(charge.valorTotal),aplicacao:{produtoId:produto.id,loteId:chosen?.id,quantidade:qtd}});
   if(!execution)throw Error("INSUMO_APLICACAO_SEM_SERVICO");
   const log={...row.registroAplicacao,comandaItemId:charge.id,execucaoServicoId:execution.id,servico:{id:service.id,nome:service.nome,valor:Number(charge.valorTotal)}};
   row.registroAplicacao=log;
   await model.update({where:{id:row.id},data:{registroAplicacao:log}});
  }
  if(dados.confirmarAgendamento)await tx.agendamentoAplicacaoClinica.update({where:{id:plan.id},data:{confirmadaEm:new Date(),aplicacaoId:row.id}});
  return row;
 },{maxWait:10000,timeout:30000});
}
export const aplicarVacina=ctx=>registrarAplicacao(ctx,ctx.dados,"VACINA");
export const aplicarVermifugo=ctx=>registrarAplicacao(ctx,ctx.dados,"VERMIFUGO");

export async function contextoServicosClinicos(ctx,kind) {
  await validarAtendimento(prisma,{...ctx,id:ctx.atendimentoId});
  const items=await prisma.itemCatalogo.findMany({
    where:{empresaId:ctx.empresaId,empresa:{organizacaoId:ctx.organizacaoId},tipo:"SERVICO",ativo:true,OR:[{servico:{is:null}},{servico:{is:{insumos:{none:{aplicacaoClinica:true}}}}}],categoria:{organizacaoId:ctx.organizacaoId,tipo:"SERVICO",ativo:true}},
    select:{id:true,nome:true,tipo:true,ativo:true,codigoInterno:true,precoVenda:true,categoria:{select:{organizacaoId:true,tipo:true,ativo:true,nome:true}}},
    orderBy:[{nome:"asc"},{id:"asc"}]
  });
  return {servicos:items.filter(i=>matchesClinicalService(i,kind,ctx.organizacaoId)).map(({categoria,tipo,ativo,...i})=>({...i,categoria:categoria.nome}))};
}

async function lancarServicoClinico(ctx,kind) {
  const {empresaId,organizacaoId,usuarioId,atendimentoId,dados}=ctx;
  const quantidade=kind==="EXAME"?1:Number(dados.quantidade??1);
  if(!Number.isInteger(quantidade)||quantidade<1)throw Error("QUANTIDADE_SERVICO_INTEIRA");
  if(!dados.chaveLancamento||dados.lancarComanda===false)throw Error("LANCAMENTO_CLINICO_OBRIGATORIO");
  const hashLancamento=clinicalLaunchHash(kind,dados,quantidade);
  return prisma.$transaction(async tx=>{
    const atendimento=await validarAtendimento(tx,{id:atendimentoId,empresaId,organizacaoId,lock:true});
    const anterior=await tx.procedimentoClinico.findUnique({
      where:{atendimentoId_chaveLancamento:{atendimentoId,chaveLancamento:dados.chaveLancamento}},
      include:{exameVinculado:true}
    });
    if(anterior){
      if(anterior.hashLancamento!==hashLancamento)throw Error("LANCAMENTO_CLINICO_CHAVE_CONFLITO");
      return kind==="EXAME"?anterior.exameVinculado:anterior;
    }
    if(!["AGUARDANDO","EM_ATENDIMENTO"].includes(atendimento.status))throw Error("ATENDIMENTO_ENCERRADO");
    if(dados.lancarComanda===false)throw Error("LANCAMENTO_CLINICO_OBRIGATORIO");
    const procedimento=await criarProcedimentoNoTx(tx,{
      atendimento,empresaId,organizacaoId,usuarioId,itemCatalogoId:dados.itemCatalogoId,quantidade,
      observacoes:dados.observacoes,lancarComanda:true,categoriaClinica:kind,precoEsperado:dados.precoEsperado,
      chaveLancamento:dados.chaveLancamento,hashLancamento
    });
    if(kind==="PROCEDIMENTO")return procedimento;
    const item=await tx.itemCatalogo.findUniqueOrThrow({where:{id:procedimento.itemCatalogoId},select:{nome:true}});
    return tx.exameClinico.create({data:{atendimentoId,itemCatalogoId:procedimento.itemCatalogoId,procedimentoId:procedimento.id,nome:item.nome,observacoes:dados.observacoes||null}});
  },{maxWait:10000,timeout:30000});
}
export const solicitarExame=ctx=>lancarServicoClinico(ctx,"EXAME");

export async function atualizarExame({ empresaId, organizacaoId, usuarioId, atendimentoId, exameId, dados }) {
  return prisma.$transaction(async (tx) => {
    exigirAtendimentoNaoCancelado(await validarAtendimento(tx, { id: atendimentoId, empresaId, organizacaoId, lock:true }));
    const exame = await tx.exameClinico.findFirst({ where: { id: exameId, atendimentoId },include:{procedimento:{include:{comandaItem:true}}} });
    if (!exame) throw new Error("EXAME_NAO_ENCONTRADO");
    const update = { ...dados };
    if(["COLETADO","EM_PROCESSAMENTO","RESULTADO_DISPONIVEL"].includes(dados.status)&&exame.procedimento&&await tx.servicoInsumo.count({where:{servico:{itemId:exame.itemCatalogoId}}})){
      const proc=exame.procedimento;
      await executarServicoComInsumos(tx,{empresaId,usuarioId,itemCatalogoId:exame.itemCatalogoId,quantidade:Number(proc.quantidade),origemTipo:"EXAME_CLINICO",origemId:exame.id,comandaItemId:proc.comandaItemId,valorPrevisto:proc.comandaItem?Number(proc.comandaItem.valorTotal):0});
    }
    if (dados.status === "COLETADO" && !exame.coletadoEm) update.coletadoEm = new Date();
    if (dados.status === "RESULTADO_DISPONIVEL" && !exame.resultadoEm) update.resultadoEm = new Date();
    return tx.exameClinico.update({ where: { id: exameId }, data: update, include: { itemCatalogo: true } });
  });
}

export const adicionarProcedimento=ctx=>lancarServicoClinico(ctx,"PROCEDIMENTO");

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
     select:{id:true,petId:true,createdAt:true,agendadoPara:true,status:true,queixaPrincipal:true,diagnostico:true,veterinario:{select:{id:true,nome:true}},_count:{select:{prescricoes:true,vacinas:true,exames:true,procedimentos:{where:{exameVinculado:null}},documentos:true}}}};
  // Keep the old API response shape and fields for existing pet-hub clients.
  if(pagina===undefined)return prisma.atendimentoClinico.findMany({where,orderBy:{createdAt:"desc"},take:50,include:{veterinario:{select:{id:true,nome:true}},_count:query.select._count}});
  const [dados,total]=await Promise.all([prisma.atendimentoClinico.findMany(query),prisma.atendimentoClinico.count({where})]);
  return {dados,total,pagina:page,limite:15};
}

