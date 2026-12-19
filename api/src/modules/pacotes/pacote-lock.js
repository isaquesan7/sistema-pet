// Serialize mutations of the entire package, including credits on different items.
// All callers must keep the lock until their transaction commits.
export async function lockPacote(tx,{pacoteId,organizacaoId,empresaId}){
 await tx.$queryRaw`SELECT "id" FROM "pacotes_clientes" WHERE "id"=${pacoteId} AND "organizacaoId"=${organizacaoId} AND "empresaId"=${empresaId} FOR UPDATE`;
}
export async function lockPacotePorItem(tx,{itemId,organizacaoId,empresaId}){
 await tx.$queryRaw`SELECT p."id" FROM "pacotes_clientes" p JOIN "pacote_cliente_itens" i ON i."pacoteClienteId"=p."id" WHERE i."id"=${itemId} AND p."organizacaoId"=${organizacaoId} AND p."empresaId"=${empresaId} FOR UPDATE OF p`;
}
