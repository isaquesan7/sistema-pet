// Issue #42: explicit service linkage; never select a visit by tutor alone.
export async function bloquearComandaServico(tx, { comandaId, organizacaoId, clienteId }) {
  await tx.$queryRaw`SELECT "id" FROM "comandas" WHERE "id"=${comandaId} AND "organizacaoId"=${organizacaoId} FOR UPDATE`;
  const comanda = await tx.comanda.findFirst({
    where: { id: comandaId, organizacaoId, clienteId },
    include: { itens: { where: { status: "ATIVO" }, select: { empresaId: true } }, vendas: { select: { id: true } }, atendimentosClinicos:{select:{empresaId:true}}, ordensBanhoTosa:{select:{empresaId:true}} },
  });
  if (!comanda) throw new Error("COMANDA_VINCULO_SEM_ACESSO");
  if (comanda.status !== "ABERTA" || comanda.rascunhoUnificado || comanda.vendas.length)
    throw new Error("COMANDA_VINCULO_INDISPONIVEL");
  return comanda;
}

export async function validarComandaServico(tx, { comandaId, organizacaoId, clienteId, empresaId, usuarioId, exigirPdv = true }) {
  const comanda = await bloquearComandaServico(tx, { comandaId, organizacaoId, clienteId });
  const empresas = [...new Set([empresaId, comanda.empresaOrigemId, ...comanda.itens.map(i => i.empresaId), ...(comanda.atendimentosClinicos||[]).map(i=>i.empresaId), ...(comanda.ordensBanhoTosa||[]).map(i=>i.empresaId)].filter(Boolean))];
  if (!comanda.empresaOrigemId && !comanda.itens.length) throw new Error("COMANDA_VINCULO_SEM_ACESSO");
  if (empresas.length > 1) {
    const org = await tx.organizacao.findUnique({ where: { id: organizacaoId }, select: { configuracao: { select: { pdvUnificadoHabilitado: true } } } });
    if (!org?.configuracao?.pdvUnificadoHabilitado) throw new Error("COMANDA_VINCULO_SEM_ACESSO");
  }
  if (exigirPdv || empresas.length > 1) {
    if (!usuarioId) throw new Error("COMANDA_VINCULO_SEM_ACESSO");
    const vinculos = await tx.usuarioEmpresa.findMany({
      where: { usuarioId, ativo: true, empresaId: { in: empresas }, empresa: { organizacaoId, ativo: true }, cargo: { ativo: true, permissoes: { some: { permissao: { codigo: "pdv.acessar" } } } } },
      select: { empresaId: true },
    });
    const permitidas = new Set(vinculos.map(v => v.empresaId));
    if (empresas.some(id => !permitidas.has(id))) throw new Error("COMANDA_VINCULO_SEM_ACESSO");
  }
  return comanda;
}

/** Read-only candidates. Filter in the database before limiting results:
 * the central's partially visible rows are not safe for explicit selection.
 * All participant companies must be authorized, even without billed items.
 * The write path revalidates under lock; listing is not a reservation. */
export async function listarComandasVinculaveis(db,{organizacaoId,usuarioId,empresaId,clienteId}){
 if(!clienteId||!usuarioId||!empresaId)return [];
 const org=await db.organizacao.findUnique({where:{id:organizacaoId},select:{configuracao:{select:{pdvUnificadoHabilitado:true}}}});
 const links=await db.usuarioEmpresa.findMany({where:{usuarioId,ativo:true,empresa:{organizacaoId,ativo:true},cargo:{ativo:true,permissoes:{some:{permissao:{codigo:"pdv.acessar"}}}}},select:{empresaId:true}});
 const ids=links.map(x=>x.empresaId);
 if(!ids.includes(empresaId))return [];
 const permitted=org?.configuracao?.pdvUnificadoHabilitado?ids:[empresaId];
 const result=await db.comanda.findMany({where:{
  organizacaoId,clienteId,status:"ABERTA",rascunhoUnificado:false,vendas:{none:{}},
  AND:[{OR:[{empresaOrigemId:{in:permitted}},{empresaOrigemId:null,itens:{some:{status:"ATIVO",empresaId:{in:permitted}}}}]},
   {itens:{none:{status:"ATIVO",empresaId:{notIn:permitted}}}},
   {atendimentosClinicos:{none:{empresaId:{notIn:permitted}}}},
   {ordensBanhoTosa:{none:{empresaId:{notIn:permitted}}}}]
 },orderBy:[{updatedAt:"desc"},{id:"asc"}],take:100,select:{id:true,numero:true,createdAt:true,empresaOrigem:{select:{nomeFantasia:true}},itens:{where:{status:"ATIVO"},select:{valorTotal:true,empresa:{select:{nomeFantasia:true}},pet:{select:{nome:true}}}}}});
 return result.map(c=>({id:c.id,numero:c.numero,createdAt:c.createdAt,empresaOrigem:c.empresaOrigem?.nomeFantasia||null,totalCentavos:c.itens.reduce((sum,i)=>sum+Math.round(Number(i.valorTotal)*100),0),quantidadeItens:c.itens.length,empresas:[...new Set(c.itens.map(i=>i.empresa.nomeFantasia))],pets:[...new Set(c.itens.map(i=>i.pet?.nome).filter(Boolean))]}));
}
