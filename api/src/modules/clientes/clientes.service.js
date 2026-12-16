import prisma from "../../config/prisma.js";
import { registrationErrors } from "./clientes.validacao.js";
function validarCadastro(data){const errors=registrationErrors(data);if(Object.keys(errors).length){const e=new Error("CADASTRO_INVALIDO");e.fields=errors;throw e;}}

function somenteNumeros(valor) {
  if (!valor) return null;
  const numeros = String(valor).replace(/\D/g, "");
  return numeros || null;
}

function limparTexto(valor) {
  if (valor === undefined) return undefined;
  if (valor === null) return null;
  const texto = String(valor).trim();
  return texto === "" ? null : texto;
}

function prepararDados(dados) {
  const resultado = {};

  if ("nome" in dados) resultado.nome = dados.nome.trim();
  if ("cpfCnpj" in dados) resultado.cpfCnpj = somenteNumeros(dados.cpfCnpj);
  if ("telefone" in dados) resultado.telefone = somenteNumeros(dados.telefone);
  if ("whatsapp" in dados) resultado.whatsapp = somenteNumeros(dados.whatsapp);
  if ("email" in dados) {
    resultado.email = dados.email ? dados.email.trim().toLowerCase() : null;
  }
  if ("dataNascimento" in dados) {
    resultado.dataNascimento = dados.dataNascimento
      ? new Date(`${dados.dataNascimento}T00:00:00.000Z`)
      : null;
  }

  for (const campo of [
    "cep",
    "logradouro",
    "numero",
    "complemento",
    "bairro",
    "cidade",
    "estado",
    "observacoes",
  ]) {
    if (campo in dados) resultado[campo] = campo==="cep" ? somenteNumeros(dados[campo]) : limparTexto(dados[campo]);
  }

  return resultado;
}

export async function criarCliente(organizacaoId, dados) {
  validarCadastro(dados);
  const data = prepararDados(dados);

  if (data.cpfCnpj) {
    const existente = await prisma.cliente.findFirst({
      where: { organizacaoId, cpfCnpj: data.cpfCnpj },
    });
    if (existente) throw new Error("DOCUMENTO_JA_CADASTRADO");
  }

  return prisma.cliente.create({
    data: { ...data, organizacaoId },
    include: {
      pets: true,
      conta: {
        select: {
          id: true,
          status: true,
          emailVerificado: true,
          telefoneVerificado: true,
        },
      },
    },
  });
}

export async function listarClientes({
  organizacaoId,
  busca,
  tipoBusca = "TODOS",
  situacao = "ATIVOS",
  pagina = 1,
  limite = 20,
}) {
  const skip = (pagina - 1) * limite;
  const buscaNumerica = busca ? somenteNumeros(busca) : null;

  const where = {
    organizacaoId,
    ...(situacao === "INATIVOS" ? {ativo:false} : situacao === "TODOS" ? {} : {ativo:true}),
    ...(busca
      ? {
          OR: [
            ...(tipoBusca === "TODOS" || tipoBusca === "NOME" ? [{ nome: { contains: busca, mode: "insensitive" } }] : []),
            ...(tipoBusca === "TODOS" || tipoBusca === "EMAIL" ? [{ email: { contains: busca, mode: "insensitive" } }] : []),
            ...(tipoBusca === "TODOS" || tipoBusca === "TELEFONE" ? [{ telefone: { contains: buscaNumerica || busca } }] : []),
            ...(tipoBusca === "TODOS" || tipoBusca === "TELEFONE" ? [{ whatsapp: { contains: buscaNumerica || busca } }] : []),
            ...(tipoBusca === "TODOS" || tipoBusca === "DOCUMENTO" ? [{ cpfCnpj: { contains: buscaNumerica || busca } }] : []),
            ...(tipoBusca === "TODOS" || tipoBusca === "PET" ? [{pets:{some:{nome:{contains:busca,mode:"insensitive"}}}}] : []),
          ],
        }
      : {}),
  };

  const [clientes, total] = await prisma.$transaction([
    prisma.cliente.findMany({
      where,
      skip,
      take: limite,
      orderBy: { nome: "asc" },
      select: {
        id: true,
        nome: true,
        cpfCnpj: true,
        telefone: true,
        whatsapp: true,
        email: true,
        ativo: true,
        pets: {
          where: { ativo: true },
          select: {
            id: true,
            nome: true,
            fotoUrl: true,
            especie: { select: { id: true, nome: true } },
            raca: { select: { id: true, nome: true } },
          },
        },
        conta: { select: { id: true, status: true } },
      },
    }),
    prisma.cliente.count({ where }),
  ]);

  return {
    dados: clientes,
    paginacao: {
      pagina,
      limite,
      total,
      paginas: Math.ceil(total / limite),
    },
  };
}

export async function buscarClientePorId(organizacaoId, id) {
  const cliente = await prisma.cliente.findFirst({
    where: { id, organizacaoId },
    include: {
      pets: {
        where: { ativo: true },
        include: {
          especie: true,
          raca: true,
          pesos: { orderBy: { data: "desc" }, take: 5 },
        },
      },
      conta: {
        select: {
          id: true,
          email: true,
          telefone: true,
          status: true,
          emailVerificado: true,
          telefoneVerificado: true,
          ultimoAcesso: true,
        },
      },
    },
  });

  if (!cliente) throw new Error("CLIENTE_NAO_ENCONTRADO");
  return cliente;
}

export async function atualizarCliente(organizacaoId, id, dados) {
  const atual = await prisma.cliente.findFirst({
    where: { id, organizacaoId },
  });
  if (!atual) throw new Error("CLIENTE_NAO_ENCONTRADO");

  validarCadastro({...atual,dataNascimento:atual.dataNascimento?.toISOString().slice(0,10),...dados});
  const data = prepararDados(dados);

  if (data.cpfCnpj && data.cpfCnpj !== atual.cpfCnpj) {
    const documentoExistente = await prisma.cliente.findFirst({
      where: {
        organizacaoId,
        cpfCnpj: data.cpfCnpj,
        NOT: { id },
      },
    });
    if (documentoExistente) throw new Error("DOCUMENTO_JA_CADASTRADO");
  }

  return prisma.cliente.update({
    where: { id },
    data,
    include: { pets: { where: { ativo: true } } },
  });
}

/**
 * Explicit hard deletion for empty records only. Prisma referential constraints protect
 * transactional and clinical records, and the tenant scope prevents cross-organization access.
 */
export async function excluirCliente(organizacaoId,id){
 const cliente=await prisma.cliente.findFirst({where:{id,organizacaoId},select:{id:true,pets:{select:{id:true},take:1}}});
 if(!cliente)throw new Error("CLIENTE_NAO_ENCONTRADO");
 if(cliente.pets.length)throw new Error("CLIENTE_COM_VINCULOS");
 try{
   return await prisma.cliente.delete({where:{id,organizacaoId}});
 }catch(error){
   if(error.code==="P2003"||error.code==="P2014")throw new Error("CLIENTE_COM_VINCULOS");
   throw error;
 }
}

/** Read-only tenant-scoped recent financial and appointment activity for a client. */
export async function detalhesRelacionados(organizacaoId,id){
 const cliente=await prisma.cliente.findFirst({where:{id,organizacaoId},select:{id:true}});
 if(!cliente)throw new Error("CLIENTE_NAO_ENCONTRADO");
 const [vendas,titulos,agendamentos,consultas]=await Promise.all([
  prisma.venda.findMany({where:{clienteId:id,empresa:{organizacaoId}},select:{id:true,numero:true,status:true,createdAt:true,finalizadaEm:true,valorTotal:true,pagamentos:{select:{valor:true,status:true,forma:true,pagoEm:true}},itens:{select:{descricao:true,quantidade:true,petId:true,valorTotal:true}}},orderBy:{createdAt:"desc"},take:50}),
  prisma.tituloFinanceiro.findMany({where:{clienteId:id,organizacaoId},select:{id:true,descricao:true,status:true,tipo:true,valorOriginal:true,valorPago:true,vencimentoEm:true,createdAt:true},orderBy:{createdAt:"desc"},take:50}),
  prisma.agendamentoBanhoTosa.findMany({where:{clienteId:id,empresa:{organizacaoId}},select:{id:true,status:true,inicio:true,fim:true,pet:{select:{id:true,nome:true}}},orderBy:{inicio:"desc"},take:50}),
  prisma.atendimentoClinico.findMany({where:{clienteId:id,empresa:{organizacaoId},agendadoPara:{not:null}},select:{id:true,status:true,agendadoPara:true,agendamentoFim:true,pet:{select:{id:true,nome:true}}},orderBy:{agendadoPara:"desc"},take:50}),
 ]);
 return {vendas:vendas.map(v=>({...v,valorTotal:Number(v.valorTotal),valorPago:v.pagamentos.filter(p=>p.status==="APROVADO").reduce((sum,p)=>sum+Number(p.valor),0)})),titulos:titulos.map(t=>({...t,valorOriginal:Number(t.valorOriginal),valorPago:Number(t.valorPago)})),agendamentos,consultas};
}

