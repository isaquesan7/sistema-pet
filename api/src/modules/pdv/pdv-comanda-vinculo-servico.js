// Issue #42: explicit service linkage; never select a visit by tutor alone.
export async function bloquearComandaServico(tx, { comandaId, organizacaoId, clienteId }) {
  await tx.$queryRaw`SELECT "id" FROM "comandas" WHERE "id"=${comandaId} AND "organizacaoId"=${organizacaoId} FOR UPDATE`;
  const comanda = await tx.comanda.findFirst({
    where: { id: comandaId, organizacaoId, clienteId },
    include: { itens: { where: { status: "ATIVO" }, select: { empresaId: true } }, vendas: { select: { id: true } } },
  });
  if (!comanda) throw new Error("COMANDA_VINCULO_SEM_ACESSO");
  if (comanda.status !== "ABERTA" || comanda.rascunhoUnificado || comanda.vendas.length)
    throw new Error("COMANDA_VINCULO_INDISPONIVEL");
  return comanda;
}

export async function validarComandaServico(tx, { comandaId, organizacaoId, clienteId, empresaId, usuarioId, exigirPdv = true }) {
  const comanda = await bloquearComandaServico(tx, { comandaId, organizacaoId, clienteId });
  const empresas = [...new Set([empresaId, comanda.empresaOrigemId, ...comanda.itens.map(i => i.empresaId)].filter(Boolean))];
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
