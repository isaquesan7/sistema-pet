export const unitOptions = [
  ["UNIDADE", "Unidade"],
  ["QUILOGRAMA", "Quilograma (kg)"],
  ["GRAMA", "Grama (g)"],
  ["LITRO", "Litro (L)"],
  ["MILILITRO", "Mililitro (mL)"],
  ["PACOTE", "Pacote"],
  ["CAIXA", "Caixa"],
];

const emptyForm = {
  tipo: "PRODUTO",
  categoriaId: "",
  nome: "",
  descricao: "",
  codigoInterno: "",
  codigoBarras: "",
  custoReferencia: "0.00",
  precoVenda: "0.00",
  markupPercentual: "0.00",
  ativo: true,
  produto: {
    unidade: "UNIDADE",
    marca: "",
    estoqueMinimo: "0",
    somenteInsumo: false,
    controlaEstoque: true,
    controlaLote: false,
    controlaValidade: false,
  },
  servico: {
    insumos: [],
    duracaoMinutos: "",
    geraComissao: false,
    percentualComissao: "",
    permiteAgendamento: true,
    exigePet: true,
    exigeProfissional: false,
  },
};

export function n(value) {
  if (value === "" || value === null || value === undefined) return 0;
  const parsed = Number(String(value).replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}

export function calculateFromPrice(costValue, priceValue) {
  const custo = n(costValue);
  const preco = n(priceValue);
  const lucro = preco - custo;
  return {
    custo,
    preco,
    lucro: round(lucro),
    markup: custo > 0 ? round((lucro / custo) * 100, 4) : 0,
    margem: preco > 0 ? round((lucro / preco) * 100, 4) : 0,
  };
}

export function calculateFromMarkup(costValue, markupValue) {
  const custo = n(costValue);
  const markup = n(markupValue);
  const preco = custo * (1 + markup / 100);
  return calculateFromPrice(custo, round(preco));
}

export const isInternalSupply = item => item?.tipo === "PRODUTO" && item.produto?.somenteInsumo === true;

export function normalizeItem(item) {
  if (!item) return { ...emptyForm, produto: { ...emptyForm.produto }, servico: { ...emptyForm.servico } };
  return {
    tipo: item.tipo || "PRODUTO",
    categoriaId: item.categoriaId || "",
    nome: item.nome || "",
    descricao: item.descricao || "",
    codigoInterno: item.codigoInterno || "",
    codigoBarras: item.codigoBarras || "",
    custoReferencia: String(item.custoReferencia ?? 0),
    precoVenda: String(isInternalSupply(item)?0:item.precoVenda ?? 0),
    markupPercentual: String(isInternalSupply(item)?0:item.markupPercentual ?? 0),
    ativo: item.ativo !== false,
    produto: {
      unidade: item.produto?.unidade || "UNIDADE",
      marca: item.produto?.marca || "",
      estoqueMinimo: String(item.produto?.estoqueMinimo ?? 0),
      somenteInsumo: item.produto?.somenteInsumo ?? false,
      controlaEstoque: item.produto?.controlaEstoque ?? true,
      controlaLote: item.produto?.controlaLote ?? false,
      controlaValidade: item.produto?.controlaValidade ?? false,
    },
    servico: {
      insumos: (item.servico?.insumos||[]).map(i=>({produtoId:i.produtoId,quantidade:String(i.quantidade),aplicacaoClinica:Boolean(i.aplicacaoClinica)})),
      duracaoMinutos: item.servico?.duracaoMinutos ? String(item.servico.duracaoMinutos) : "",
      geraComissao: item.servico?.geraComissao ?? false,
      percentualComissao: item.servico?.percentualComissao !== null && item.servico?.percentualComissao !== undefined
        ? String(item.servico.percentualComissao)
        : "",
      permiteAgendamento: item.servico?.permiteAgendamento ?? true,
      exigePet: item.servico?.exigePet ?? true,
      exigeProfissional: item.servico?.exigeProfissional ?? false,
    },
  };
}

export function catalogPayload(form, editing = false) {
    const payload = {
      categoriaId: form.categoriaId || null,
      nome: form.nome.trim(),
      descricao: form.descricao || null,
      codigoInterno: form.codigoInterno || null,
      codigoBarras: form.codigoBarras || null,
      custoReferencia: n(form.custoReferencia),
      ...(isInternalSupply(form)?{}:{precoVenda:n(form.precoVenda)}),
      ativo: Boolean(form.ativo),
    };

    if (!editing) payload.tipo = form.tipo;

    if (form.tipo === "PRODUTO") {
      payload.produto = {
        unidade: form.produto.unidade,
        marca: form.produto.marca || null,
        estoqueMinimo: n(form.produto.estoqueMinimo),
        somenteInsumo: Boolean(form.produto.somenteInsumo),
        controlaEstoque: Boolean(form.produto.controlaEstoque),
        controlaLote: Boolean(form.produto.controlaLote),
        controlaValidade: Boolean(form.produto.controlaValidade),
      };
    } else {
      payload.servico = {
        insumos: (form.servico.insumos||[]).map(i=>({...i,quantidade:n(i.quantidade)})),
        duracaoMinutos: form.servico.duracaoMinutos ? Number(form.servico.duracaoMinutos) : null,
        geraComissao: Boolean(form.servico.geraComissao),
        percentualComissao:
          form.servico.geraComissao && form.servico.percentualComissao !== ""
            ? n(form.servico.percentualComissao)
            : null,
        permiteAgendamento: Boolean(form.servico.permiteAgendamento),
        exigePet: Boolean(form.servico.exigePet),
        exigeProfissional: Boolean(form.servico.exigeProfissional),
      };
    }

  return payload;
}

export function catalogSummary(items) {
  const margins = items.filter(item=>!isInternalSupply(item)).map(item => item.margemBrutaPercentual).filter(value => value !== null && value !== undefined && value !== "").map(Number).filter(Number.isFinite);
  return {total:items.length,active:items.filter(item=>item.ativo).length,avgMargin:margins.length?margins.reduce((a,b)=>a+b,0)/margins.length:null};
}
