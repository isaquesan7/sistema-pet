import { validarQuantidadeNaUnidade } from "../catalogo/catalogo-unidade.service.js";

export function validarQuantidadeClinica(item, valor) {
  const qtd = Number(valor);
  if (!Number.isFinite(qtd) || qtd <= 0 || Math.abs(Math.round(qtd*1000)/1000-qtd)>0.0000001)
    throw Error("QUANTIDADE_INVALIDA");
  if (item.tipo === "SERVICO" && (!Number.isInteger(qtd) || qtd < 1))
    throw Error("QUANTIDADE_SERVICO_INTEIRA");
  if (item.produto?.unidade) validarQuantidadeNaUnidade(item.produto.unidade,qtd);
  return qtd;
}

export function exigirAtendimentoNaoCancelado(atendimento) {
  if (atendimento.status === "CANCELADO") throw Error("ATENDIMENTO_ENCERRADO");
}

export function exigirLoteDoProduto(item, loteProdutoId) {
  if (loteProdutoId && !item?.produto?.lotes?.some(lote=>lote.id===loteProdutoId))
    throw Error("LOTE_INVALIDO");
}
